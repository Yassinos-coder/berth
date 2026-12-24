//! Backups. The agent owns them: it keeps the schedule and the files, so backups keep running
//! while the panel is down, and tells the panel about every change.
//!
//! All the work is blocking (docker, files, sftp) and runs on ordinary threads.

mod bundle;
#[cfg(test)]
mod docker_tests;
mod engine;
mod offsite;
mod query;
mod retention;
mod shell;
pub mod transfer;
pub mod types;
mod wal;

use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use chrono::{DateTime, Datelike, Local, SecondsFormat, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::mpsc::UnboundedSender;

use crate::docker::AgentResult;
use crate::protocol::AgentToPanel;
use bundle::Manifest;
use shell::{restrict, Docker, Scratch};
use types::*;

const TICK: Duration = Duration::from_secs(30);
const SHIP_EVERY: Duration = Duration::from_secs(300);
const REPORT_BATCH: usize = 40;

#[derive(Default, Serialize, Deserialize)]
struct State {
    jobs: Vec<Job>,
    records: Vec<Record>,
    /// When each policy was first seen: nothing scheduled before that is owed.
    since: BTreeMap<String, String>,
}

struct Inner {
    docker: Docker,
    root: PathBuf,
    events: UnboundedSender<AgentToPanel>,
    state: Mutex<State>,
    /// One dump, restore or replay at a time: they are heavy.
    busy: Mutex<()>,
}

#[derive(Clone)]
pub struct Backups(Arc<Inner>);

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Service ids and backup ids become path segments.
fn safe_id(id: &str) -> AgentResult<&str> {
    if id.is_empty()
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("malformed identifier".into());
    }
    Ok(id)
}

fn file_name(service: &str, id: &str) -> String {
    let service: String = service
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .take(60)
        .collect();
    // Long enough that two backups taken in the same minute never share a file.
    let short = &id[id.len().saturating_sub(12)..];
    format!(
        "{service}_{}Z_{short}.berth.tar",
        Utc::now().format("%Y-%m-%d_%H%M")
    )
}

/// The latest moment at or before `now` at which the schedule asks for a run.
fn last_due<Tz: TimeZone>(schedule: &Schedule, now: DateTime<Tz>) -> DateTime<Utc> {
    let zone = now.timezone();
    let at = |day: chrono::NaiveDate, hour: u32| {
        day.and_hms_opt(hour.min(23), schedule.minute.min(59), 0)
            .and_then(|naive| zone.from_local_datetime(&naive).earliest())
    };
    let mut day = now.date_naive();
    if schedule.every == Every::Hourly {
        let mut moment = now.naive_local().date().and_hms_opt(
            chrono::Timelike::hour(&now.naive_local()),
            schedule.minute.min(59),
            0,
        );
        if moment.is_some_and(|m| m > now.naive_local()) {
            moment = moment.map(|m| m - chrono::Duration::hours(1));
        }
        return moment
            .and_then(|m| zone.from_local_datetime(&m).earliest())
            .map_or_else(|| now.with_timezone(&Utc), |m| m.with_timezone(&Utc));
    }
    for _ in 0..15 {
        let weekday_matches = schedule.every != Every::Weekly
            || day.weekday().num_days_from_sunday() == schedule.weekday;
        if let Some(moment) = at(day, schedule.hour) {
            if weekday_matches && moment <= now {
                return moment.with_timezone(&Utc);
            }
        }
        day = day.pred_opt().unwrap_or(day);
    }
    now.with_timezone(&Utc)
}

impl Backups {
    pub fn start(docker_bin: String, root: PathBuf, events: UnboundedSender<AgentToPanel>) -> Self {
        let _ = fs::create_dir_all(&root);
        restrict(&root, 0o700);
        let mut state: State = fs::read_to_string(root.join("state.json"))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        for record in &mut state.records {
            if record.status == Status::Running {
                record.status = Status::Failed;
                record.finished_at = Some(now());
                record.error = Some("the agent restarted while this backup was running".into());
            }
        }
        let backups = Self(Arc::new(Inner {
            docker: Docker { bin: docker_bin },
            root,
            events,
            state: Mutex::new(state),
            busy: Mutex::new(()),
        }));
        let scheduler = backups.clone();
        std::thread::spawn(move || scheduler.schedule_loop());
        backups
    }

    /// Everything known, for a panel that just connected.
    pub fn report_all(&self) {
        let records = lock(&self.0.state).records.clone();
        for batch in records.chunks(REPORT_BATCH) {
            let _ = self.0.events.send(AgentToPanel::BackupRecords {
                records: batch.to_vec(),
            });
        }
    }

    pub fn reply(&self, request_id: Option<String>, result: AgentResult<Value>) {
        let Some(request_id) = request_id else {
            if let Err(error) = result {
                eprintln!("[berth-agent] backup command failed: {error}");
            }
            return;
        };
        let (ok, data, error) = match result {
            Ok(data) => (true, Some(data), None),
            Err(error) => (false, None, Some(error.to_string())),
        };
        let _ = self.0.events.send(AgentToPanel::AgentReply {
            request_id,
            ok,
            data,
            error,
        });
    }

    /// Every command except the two file transfers, which need the panel connection settings.
    pub fn handle(&self, command: Command) -> AgentResult<Value> {
        match command {
            Command::Plan { jobs } => self.plan(jobs).map(|_| Value::Null),
            Command::Run { job, backup_id } => {
                let record = self.back_up(&job, &backup_id, Trigger::Manual, Format::Native)?;
                Ok(json!({ "status": record.status }))
            }
            Command::Restore {
                backup_id,
                identity,
                target,
                safety,
                point_in_time,
            } => {
                self.restore(
                    &backup_id,
                    &identity,
                    &target,
                    safety.as_ref().as_ref(),
                    point_in_time,
                )?;
                Ok(Value::Null)
            }
            Command::Delete { backup_id } => self.delete(&[backup_id]).map(|_| Value::Null),
            Command::TestDestination { mut destination } => {
                if destination.kind == DestinationKind::Sftp && destination.host_key.is_empty() {
                    destination.host_key = offsite::host_key(&destination)?;
                }
                let failure = offsite::test(&self.0.docker, &destination)
                    .err()
                    .map(|e| e.to_string());
                // The key is returned either way, so it can be accepted and the public key installed.
                Ok(json!({ "hostKey": destination.host_key, "error": failure }))
            }
            Command::Query {
                container_name,
                engine,
                port,
                query,
            } => query::run(&self.0.docker, &container_name, engine, port, &query),
            Command::Send { .. } | Command::Receive { .. } => {
                Err("transfers are handled by the connection".into())
            }
        }
    }

    fn save(&self, state: &State) {
        let path = self.0.root.join("state.json");
        let partial = self.0.root.join("state.json.tmp");
        let write = || -> AgentResult<()> {
            fs::write(&partial, serde_json::to_vec(state)?)?;
            // Holds the credentials of the off-server destinations.
            restrict(&partial, 0o600);
            fs::rename(&partial, &path)?;
            Ok(())
        };
        if let Err(error) = write() {
            eprintln!("[berth-agent] could not save the backup catalog: {error}");
        }
    }

    fn put(&self, record: &Record) {
        let mut state = lock(&self.0.state);
        match state.records.iter_mut().find(|r| r.id == record.id) {
            Some(existing) => *existing = record.clone(),
            None => state.records.push(record.clone()),
        }
        self.save(&state);
        let _ = self.0.events.send(AgentToPanel::BackupRecords {
            records: vec![record.clone()],
        });
    }

    fn service_dir(&self, service_id: &str) -> AgentResult<PathBuf> {
        let dir = self.0.root.join(safe_id(service_id)?);
        fs::create_dir_all(&dir)?;
        restrict(&dir, 0o700);
        Ok(dir)
    }

    pub fn file_of(&self, backup_id: &str) -> AgentResult<(Record, PathBuf)> {
        let record = lock(&self.0.state)
            .records
            .iter()
            .find(|r| r.id == backup_id)
            .cloned()
            .ok_or("that backup is no longer on this server")?;
        let path = self
            .service_dir(&record.service_id)?
            .join(&record.file_name);
        if !path.is_file() {
            return Err("the backup file is missing from the server".into());
        }
        Ok((record, path))
    }

    pub fn upload_path(&self) -> AgentResult<Scratch> {
        Scratch::dir(&self.0.root, "upload")
    }

    fn plan(&self, jobs: Vec<Job>) -> AgentResult<()> {
        let removed: Vec<Job> = {
            let mut state = lock(&self.0.state);
            let removed = state
                .jobs
                .iter()
                .filter(|old| {
                    old.continuous
                        && !jobs
                            .iter()
                            .any(|j| j.service_id == old.service_id && j.continuous)
                })
                .cloned()
                .collect();
            let stamp = now();
            for job in &jobs {
                state
                    .since
                    .entry(job.policy_id.clone())
                    .or_insert_with(|| stamp.clone());
            }
            state
                .since
                .retain(|id, _| jobs.iter().any(|j| &j.policy_id == id));
            state.jobs = jobs;
            self.save(&state);
            removed
        };
        for job in removed {
            wal::disable(
                &self.0.docker,
                &job.service_id,
                Some((&job.container_name, job.port.max(1))),
            );
        }
        Ok(())
    }

    fn back_up(
        &self,
        job: &Job,
        id: &str,
        trigger: Trigger,
        format: Format,
    ) -> AgentResult<Record> {
        let _busy = lock(&self.0.busy);
        self.back_up_locked(job, id, trigger, format)
    }

    fn back_up_locked(
        &self,
        job: &Job,
        id: &str,
        trigger: Trigger,
        format: Format,
    ) -> AgentResult<Record> {
        let dir = self.service_dir(&job.service_id)?;
        let mut record = Record {
            id: safe_id(id)?.to_string(),
            policy_id: Some(job.policy_id.clone()),
            service_id: job.service_id.clone(),
            service_name: job.service_name.clone(),
            engine: job.engine,
            format,
            trigger,
            status: Status::Running,
            started_at: now(),
            finished_at: None,
            size_bytes: 0,
            sha256: None,
            verified: None,
            error: None,
            copies: Vec::new(),
            file_name: file_name(&job.service_name, id),
            locked_key: job.locked_key.clone(),
        };
        self.put(&record);
        let out = dir.join(&record.file_name);
        match self.write_backup(job, &mut record, &dir, &out) {
            Ok(()) => record.status = Status::Success,
            Err(error) => {
                let _ = fs::remove_file(&out);
                record.status = Status::Failed;
                record.error = Some(error.to_string());
            }
        }
        if record.status == Status::Success {
            record.copies = job
                .destinations
                .iter()
                .map(|destination| {
                    let sent = offsite::upload(
                        &self.0.docker,
                        destination,
                        &out,
                        &job.service_name,
                        &record.file_name,
                    );
                    Copy_ {
                        destination_id: destination.id.clone(),
                        ok: sent.is_ok(),
                        error: sent.err().map(|e| e.to_string()),
                        at: now(),
                    }
                })
                .collect();
        }
        record.finished_at = Some(now());
        self.put(&record);
        self.apply_retention(job);
        Ok(record)
    }

    fn write_backup(
        &self,
        job: &Job,
        record: &mut Record,
        dir: &Path,
        out: &Path,
    ) -> AgentResult<()> {
        let docker = &self.0.docker;
        let work = Scratch::dir(dir, "work")?;
        let plain = work.path().join("plain.gz");
        let sealed = work.path().join("data.age");
        if record.format == Format::Basebackup {
            engine::base_backup(docker, &job.container_name, job.port, &plain)?;
        } else {
            engine::dump(docker, job.engine, &job.container_name, job.port, &plain)?;
            if job.verify {
                match engine::verify(
                    docker,
                    job.engine,
                    record.format,
                    &job.container_name,
                    job.port,
                    &plain,
                ) {
                    Ok(()) => record.verified = Some(true),
                    Err(error) => {
                        record.verified = Some(false);
                        record.error = Some(format!("the restore test failed: {error}"));
                    }
                }
            }
        }
        bundle::seal(&plain, &sealed, &job.recipient)?;
        let manifest = Manifest {
            berth: 1,
            service_name: job.service_name.clone(),
            engine: job.engine,
            format: record.format,
            created_at: record.started_at.clone(),
        };
        bundle::pack(out, &manifest, &job.locked_key, &sealed)?;
        record.size_bytes = fs::metadata(out)?.len();
        record.sha256 = Some(bundle::sha256(out)?);
        Ok(())
    }

    fn apply_retention(&self, job: &Job) {
        let expired: Vec<Record> = {
            let state = lock(&self.0.state);
            let of_service: Vec<Record> = state
                .records
                .iter()
                .filter(|r| r.service_id == job.service_id)
                .cloned()
                .collect();
            let ids = retention::expired(&of_service, &job.keep);
            of_service
                .into_iter()
                .filter(|r| ids.contains(&r.id))
                .collect()
        };
        for record in &expired {
            for copy in record.copies.iter().filter(|c| c.ok) {
                if let Some(destination) = job
                    .destinations
                    .iter()
                    .find(|d| d.id == copy.destination_id)
                {
                    let _ = offsite::delete(
                        &self.0.docker,
                        destination,
                        &record.service_name,
                        &record.file_name,
                    );
                }
            }
        }
        if !expired.is_empty() {
            let ids: Vec<String> = expired.into_iter().map(|r| r.id).collect();
            let _ = self.delete(&ids);
        }
    }

    /// Removes local files. Copies on other servers are left, unless retention removed them first.
    fn delete(&self, ids: &[String]) -> AgentResult<()> {
        let mut state = lock(&self.0.state);
        for record in state.records.iter().filter(|r| ids.contains(&r.id)) {
            if let Ok(service) = safe_id(&record.service_id) {
                let _ = fs::remove_file(self.0.root.join(service).join(&record.file_name));
            }
        }
        state.records.retain(|r| !ids.contains(&r.id));
        self.save(&state);
        let _ = self
            .0
            .events
            .send(AgentToPanel::BackupRemoved { ids: ids.to_vec() });
        Ok(())
    }

    fn restore(
        &self,
        backup_id: &str,
        identity: &str,
        target: &RestoreTarget,
        safety: Option<&Job>,
        point_in_time: Option<String>,
    ) -> AgentResult<()> {
        let _busy = lock(&self.0.busy);
        let (record, path) = self.file_of(backup_id)?;
        if record.engine != target.engine {
            return Err("this backup is for a different kind of database".into());
        }
        if record
            .sha256
            .as_deref()
            .is_some_and(|expected| bundle::sha256(&path).map_or(true, |actual| actual != expected))
        {
            return Err("the backup file is damaged: its checksum does not match".into());
        }
        let dir = self.service_dir(&record.service_id)?;
        let work = Scratch::dir(&dir, "restore")?;
        let plain = work.path().join("plain.gz");
        let mut format = record.format;
        // Opened before anything is touched, so a wrong key changes nothing.
        bundle::open(&path, identity, &plain)?;
        if format == Format::Basebackup {
            let job = {
                let state = lock(&self.0.state);
                state
                    .jobs
                    .iter()
                    .find(|j| j.service_id == record.service_id)
                    .cloned()
            }
            .ok_or("continuous backup is no longer set up for this service")?;
            let at = point_in_time
                .as_deref()
                .map(DateTime::parse_from_rfc3339)
                .transpose()
                .map_err(|_| "that is not a valid date and time")?
                .map(|at| at.with_timezone(&Utc));
            let rebuilt = work.path().join("rebuilt.gz");
            wal::materialise(&self.0.docker, &job, &plain, identity, &dir, at, &rebuilt)?;
            fs::rename(&rebuilt, &plain)?;
            format = Format::Native;
        }
        if let Some(job) = safety {
            let id = format!("safety-{:016x}", rand::random::<u64>());
            let taken = self.back_up_locked(job, &id, Trigger::Safety, Format::Native)?;
            if taken.status != Status::Success {
                return Err(format!(
                    "nothing was changed: the safety backup failed ({})",
                    taken.error.unwrap_or_default()
                )
                .into());
            }
        }
        engine::restore(
            &self.0.docker,
            target.engine,
            format,
            &target.container_name,
            target.port,
            &plain,
        )
    }

    /// Turns an uploaded file into a backup. A Berth file is kept as it is; anything else is encrypted first.
    pub fn import(&self, job: &Job, id: &str, original: &str, upload: &Path) -> AgentResult<Value> {
        let dir = self.service_dir(&job.service_id)?;
        let name = file_name(&job.service_name, id);
        let out = dir.join(&name);
        let (engine, format, locked_key, encrypted) = match bundle::describe(upload) {
            Ok((manifest, key)) => {
                fs::copy(upload, &out)?;
                restrict(&out, 0o600);
                (manifest.engine, manifest.format, key, true)
            }
            Err(_) => {
                if original.ends_with(".berth.tar") || original.ends_with(".age") {
                    return Err("this file is encrypted but is not a complete Berth backup".into());
                }
                let work = Scratch::dir(&dir, "work")?;
                let plain = work.path().join("plain.gz");
                let format = normalise(upload, &plain)?;
                let sealed = work.path().join("data.age");
                bundle::seal(&plain, &sealed, &job.recipient)?;
                let manifest = Manifest {
                    berth: 1,
                    service_name: job.service_name.clone(),
                    engine: job.engine,
                    format,
                    created_at: now(),
                };
                bundle::pack(&out, &manifest, &job.locked_key, &sealed)?;
                (job.engine, format, job.locked_key.clone(), false)
            }
        };
        let record = Record {
            id: safe_id(id)?.to_string(),
            policy_id: None,
            service_id: job.service_id.clone(),
            service_name: job.service_name.clone(),
            engine,
            format,
            trigger: Trigger::Import,
            status: Status::Success,
            started_at: now(),
            finished_at: Some(now()),
            size_bytes: fs::metadata(&out)?.len(),
            sha256: Some(bundle::sha256(&out)?),
            verified: None,
            error: None,
            copies: Vec::new(),
            file_name: name,
            locked_key,
        };
        self.put(&record);
        Ok(json!({ "encrypted": encrypted, "backupId": record.id, "lockedKey": record.locked_key }))
    }

    fn schedule_loop(&self) {
        let mut shipped = Instant::now() - SHIP_EVERY;
        loop {
            std::thread::sleep(TICK);
            let (jobs, records, since) = {
                let state = lock(&self.0.state);
                (
                    state.jobs.clone(),
                    state.records.clone(),
                    state.since.clone(),
                )
            };
            for job in &jobs {
                let Some(schedule) = &job.schedule else {
                    continue;
                };
                let due =
                    last_due(schedule, Local::now()).to_rfc3339_opts(SecondsFormat::Secs, true);
                let owed = since.get(&job.policy_id).is_some_and(|seen| *seen <= due)
                    && !records.iter().any(|r| {
                        r.policy_id.as_deref() == Some(&job.policy_id)
                            && r.trigger == Trigger::Schedule
                            && r.started_at >= due
                    });
                if owed {
                    let id = format!("run-{:016x}", rand::random::<u64>());
                    if let Err(error) = self.back_up(job, &id, Trigger::Schedule, Format::Native) {
                        eprintln!(
                            "[berth-agent] scheduled backup of {} failed: {error}",
                            job.service_name
                        );
                    }
                }
            }
            let ship = shipped.elapsed() >= SHIP_EVERY;
            if ship {
                shipped = Instant::now();
            }
            for job in jobs
                .iter()
                .filter(|j| j.continuous && j.engine == Engine::Postgres)
            {
                if let Err(error) = self.stream(job, ship) {
                    eprintln!(
                        "[berth-agent] continuous backup of {}: {error}",
                        job.service_name
                    );
                }
            }
        }
    }

    fn stream(&self, job: &Job, ship: bool) -> AgentResult<()> {
        let docker = &self.0.docker;
        let dir = self.service_dir(&job.service_id)?;
        wal::ensure(docker, job, &dir)?;

        let day_ago =
            (Utc::now() - chrono::Duration::hours(24)).to_rfc3339_opts(SecondsFormat::Secs, true);
        let recent = lock(&self.0.state).records.iter().any(|r| {
            r.service_id == job.service_id
                && r.trigger == Trigger::Base
                && r.started_at >= day_ago
                && r.status != Status::Failed
        });
        if !recent {
            let id = format!("base-{:016x}", rand::random::<u64>());
            self.back_up(job, &id, Trigger::Base, Format::Basebackup)?;
        }
        if !ship {
            return Ok(());
        }
        wal::switch(docker, job)?;
        let folder = format!("{}.wal", job.service_name);
        for (segment, sealed) in wal::unshipped(&dir)? {
            bundle::seal_file(&segment, &sealed, &job.recipient)?;
            let name = sealed
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            for destination in &job.destinations {
                if let Err(error) = offsite::upload(docker, destination, &sealed, &folder, &name) {
                    eprintln!(
                        "[berth-agent] could not copy log to {}: {error}",
                        destination.name
                    );
                }
            }
        }
        let oldest = lock(&self.0.state)
            .records
            .iter()
            .filter(|r| {
                r.service_id == job.service_id
                    && r.trigger == Trigger::Base
                    && r.status == Status::Success
            })
            .filter_map(|r| DateTime::parse_from_rfc3339(&r.started_at).ok())
            .map(|at| at.with_timezone(&Utc))
            .min();
        if let Some(oldest) = oldest {
            for name in wal::prune(&dir, oldest) {
                for destination in &job.destinations {
                    let _ = offsite::delete(docker, destination, &folder, &name);
                }
            }
        }
        Ok(())
    }
}

/// Gzips a plain upload and recognises Postgres's custom dump format.
fn normalise(upload: &Path, out: &Path) -> AgentResult<Format> {
    let mut head = [0u8; 5];
    let read = fs::File::open(upload)?.read(&mut head)?;
    let gzipped = read >= 2 && head[0] == 0x1f && head[1] == 0x8b;
    if gzipped {
        fs::copy(upload, out)?;
        head = [0u8; 5];
        flate2::read::GzDecoder::new(fs::File::open(out)?).read_exact(&mut head)?;
    } else {
        let mut gz =
            flate2::write::GzEncoder::new(fs::File::create(out)?, flate2::Compression::default());
        std::io::copy(&mut fs::File::open(upload)?, &mut gz)?;
        gz.finish()?;
    }
    restrict(out, 0o600);
    Ok(if &head == b"PGDMP" {
        Format::Custom
    } else {
        Format::Native
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    fn at(text: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(text).unwrap()
    }

    fn schedule(every: Every, hour: u32, minute: u32, weekday: u32) -> Schedule {
        Schedule {
            every,
            hour,
            minute,
            weekday,
        }
    }

    #[test]
    fn finds_the_last_run_that_was_due() {
        let now = at("2026-12-24T14:30:00+01:00");
        let due = |s: Schedule| last_due(&s, now).to_rfc3339_opts(SecondsFormat::Secs, true);
        assert_eq!(
            due(schedule(Every::Hourly, 0, 45, 0)),
            "2026-12-24T12:45:00Z"
        );
        assert_eq!(due(schedule(Every::Daily, 3, 0, 0)), "2026-12-24T02:00:00Z");
        assert_eq!(
            due(schedule(Every::Daily, 23, 0, 0)),
            "2026-12-23T22:00:00Z"
        );
        // 2026-12-24 is a Thursday; Sunday was the 20th.
        assert_eq!(
            due(schedule(Every::Weekly, 3, 0, 0)),
            "2026-12-20T02:00:00Z"
        );
    }

    #[test]
    fn backups_taken_in_the_same_minute_get_their_own_files() {
        let one = file_name("my db", "import-custom");
        assert!(
            one.starts_with("my_db_") && one.ends_with("Z_mport-custom.berth.tar"),
            "{one}"
        );
        assert_ne!(one, file_name("my db", "again-custom"));
    }

    #[test]
    fn identifiers_cannot_walk_out_of_the_backup_folder() {
        assert!(safe_id("cmxyz-1_a").is_ok());
        assert!(safe_id("../etc").is_err());
        assert!(safe_id("").is_err());
    }
}
