//! Continuous Postgres backup: a sidecar streams the write-ahead log as it is written, a daily
//! physical copy gives it a starting point, and a restore replays one onto the other in a
//! throwaway server. The log itself is never touched on the live database's disk.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};

use super::engine::{self, default_port};
use super::shell::{exec, restrict, tail, Docker, Scratch};
use super::types::{Engine, Job};
use crate::docker::AgentResult;

const SLOT: &str = "berth_wal";

pub fn sidecar_name(service_id: &str) -> String {
    format!("berth-wal-{service_id}")
}

/// Segments still in clear text, written by the sidecar.
pub fn live_dir(service_dir: &Path) -> PathBuf {
    service_dir.join("wal")
}

/// Encrypted, finished segments.
pub fn archive_dir(service_dir: &Path) -> PathBuf {
    service_dir.join("wal-archive")
}

fn env_of(env: &[String], key: &str) -> Option<String> {
    env.iter()
        .find_map(|line| line.strip_prefix(&format!("{key}=")).map(str::to_string))
}

fn port_of(job: &Job) -> u16 {
    if job.port == 0 {
        default_port(Engine::Postgres)
    } else {
        job.port
    }
}

/// Starts the sidecar, or replaces it after the database container was recreated.
pub fn ensure(docker: &Docker, job: &Job, service_dir: &Path) -> AgentResult<()> {
    let source = docker.inspect(&job.container_name)?;
    let name = sidecar_name(&job.service_id);
    let state = docker
        .run(&[
            "inspect",
            "-f",
            "{{index .Config.Labels \"berth.wal.target\"}} {{.State.Running}} {{if .Config.Healthcheck}}{{index .Config.Healthcheck.Test 0}}{{end}}",
            &name,
        ])
        .unwrap_or_default();
    if state.trim() == format!("{} true NONE", source.id) {
        return Ok(());
    }
    docker.remove(&name);

    let live = live_dir(service_dir);
    fs::create_dir_all(&live)?;
    restrict(&live, 0o700);
    let user = env_of(&source.env, "POSTGRES_USER").unwrap_or_else(|| "postgres".to_string());
    let env_file = Scratch::new("env")?;
    fs::write(
        env_file.path(),
        format!(
            "PGPASSWORD={}\nBERTH_USER={user}\n",
            env_of(&source.env, "POSTGRES_PASSWORD").unwrap_or_default()
        ),
    )?;
    restrict(env_file.path(), 0o600);
    let connect = format!("-h 127.0.0.1 -p {} -U \"$BERTH_USER\"", port_of(job));
    let script = format!(
        "pg_receivewal {connect} --slot={SLOT} --create-slot --if-not-exists && exec pg_receivewal {connect} --slot={SLOT} -D /wal --synchronous"
    );
    docker.run(&[
        "run",
        "-d",
        "--name",
        &name,
        // The database image's health check looks for a server this container does not run.
        "--no-healthcheck",
        "--restart",
        "unless-stopped",
        "--label",
        &format!("berth.wal.target={}", source.id),
        "--network",
        &format!("container:{}", job.container_name),
        "--env-file",
        &env_file.path().to_string_lossy(),
        "--user",
        "root",
        "-v",
        &format!("{}:/wal", live.display()),
        "--entrypoint",
        "sh",
        &source.image,
        "-c",
        &script,
    ])?;
    Ok(())
}

/// Stops streaming and drops the slot, so the database stops holding log for it.
pub fn disable(docker: &Docker, service_id: &str, container: Option<(&str, u16)>) {
    let name = sidecar_name(service_id);
    if docker.run(&["inspect", "-f", "{{.Id}}", &name]).is_err() {
        return;
    }
    docker.remove(&name);
    if let Some((container, port)) = container {
        let script = format!(
            "PGPASSWORD=\"$POSTGRES_PASSWORD\" psql -q -X -U {} -p {port} -d template1 -c \"select pg_drop_replication_slot(slot_name) from pg_replication_slots where slot_name = '{SLOT}' and not active\"",
            engine::pg_user()
        );
        // The server needs a moment to notice the reader left.
        std::thread::sleep(Duration::from_secs(2));
        let _ = docker.stream_out(
            &exec(container, &script, &[], false),
            &[],
            &mut std::io::sink(),
        );
    }
}

/// Closes the current segment, so what was written in the last few minutes can be shipped.
pub fn switch(docker: &Docker, job: &Job) -> AgentResult<()> {
    let script = format!(
        "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec psql -q -X -At -U {} -p {} -d template1 -c 'select pg_switch_wal()'",
        engine::pg_user(),
        port_of(job)
    );
    docker.stream_out(
        &exec(&job.container_name, &script, &[], false),
        &[],
        &mut std::io::sink(),
    )?;
    Ok(())
}

fn is_segment(name: &str) -> bool {
    name.len() == 24 && name.chars().all(|c| c.is_ascii_hexdigit())
}

/// Finished segments in clear text that have no encrypted twin yet, then tidies the older ones.
pub fn unshipped(service_dir: &Path) -> AgentResult<Vec<(PathBuf, PathBuf)>> {
    let archive = archive_dir(service_dir);
    fs::create_dir_all(&archive)?;
    restrict(&archive, 0o700);
    let mut segments: Vec<PathBuf> = fs::read_dir(live_dir(service_dir))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .is_some_and(|n| is_segment(&n.to_string_lossy()))
        })
        .collect();
    segments.sort();
    let newest = segments.last().cloned();
    let mut pending = Vec::new();
    for segment in segments {
        let name = segment
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let sealed = archive.join(format!("{name}.age"));
        if !sealed.exists() {
            pending.push((segment, sealed));
        } else if Some(&segment) != newest.as_ref() {
            // The newest stays so the reader knows where to resume.
            let _ = fs::remove_file(&segment);
        }
    }
    Ok(pending)
}

/// Log older than the oldest physical copy can no longer be used.
pub fn prune(service_dir: &Path, oldest_base: DateTime<Utc>) -> Vec<String> {
    let cutoff: std::time::SystemTime = (oldest_base - chrono::Duration::hours(1)).into();
    let Ok(entries) = fs::read_dir(archive_dir(service_dir)) else {
        return Vec::new();
    };
    entries
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .metadata()
                .and_then(|m| m.modified())
                .is_ok_and(|at| at < cutoff)
        })
        .filter_map(|entry| {
            fs::remove_file(entry.path()).ok()?;
            Some(entry.file_name().to_string_lossy().into_owned())
        })
        .collect()
}

/// Rebuilds the database as it was at `target` (or as late as the log goes) and dumps it to `out`.
pub fn materialise(
    docker: &Docker,
    job: &Job,
    base: &Path,
    identity: &str,
    service_dir: &Path,
    target: Option<DateTime<Utc>>,
    out: &Path,
) -> AgentResult<()> {
    let source = docker.inspect(&job.container_name)?;
    let port = port_of(job);
    let work = Scratch::dir(service_dir, "replay")?;
    let wal = work.path().join("wal");
    fs::create_dir_all(&wal)?;
    collect_segments(service_dir, identity, &wal)?;

    let tag = format!("{:016x}", rand::random::<u64>());
    let volume = format!("berth-replay-{tag}");
    let name = format!("berth-replay-{tag}");
    docker.run(&["volume", "create", &volume])?;
    let result = (|| -> AgentResult<()> {
        let mount = format!("{volume}:/replay");
        let loader = |script: &str| -> Vec<String> {
            [
                "run",
                "-i",
                "--rm",
                "--network",
                "none",
                "--user",
                "root",
                "-v",
                &mount,
                "--entrypoint",
                "sh",
                &source.image,
                "-c",
                script,
            ]
            .iter()
            .map(|s| s.to_string())
            .collect()
        };
        let mut data = flate2::read::GzDecoder::new(fs::File::open(base)?);
        let (ok, errors) = docker.stream_in(
            &loader("mkdir -p /replay/pg /replay/wal && tar -xf - -C /replay/pg"),
            &[],
            &mut data,
        )?;
        if !ok {
            return Err(tail(&errors).into());
        }
        let segments = work.path().join("wal.tar");
        let mut builder = tar::Builder::new(fs::File::create(&segments)?);
        builder.append_dir_all(".", &wal)?;
        builder.into_inner()?.flush()?;
        let mut settings =
            "restore_command = 'cp /replay/wal/%f %p'\nrecovery_target_action = 'promote'\n"
                .to_string();
        if let Some(target) = target {
            settings.push_str(&format!(
                "recovery_target_time = '{}'\n",
                target.format("%Y-%m-%d %H:%M:%S+00")
            ));
        }
        let configure = format!(
            "tar -xf - -C /replay/wal && printf '%s' \"{settings}\" >> /replay/pg/postgresql.auto.conf && touch /replay/pg/recovery.signal && chown -R postgres:postgres /replay && chmod 700 /replay/pg"
        );
        let (ok, errors) =
            docker.stream_in(&loader(&configure), &[], &mut fs::File::open(&segments)?)?;
        if !ok {
            return Err(tail(&errors).into());
        }

        let env_file = Scratch::new("env")?;
        let env: Vec<&String> = source
            .env
            .iter()
            .filter(|line| !line.starts_with("PGDATA="))
            .collect();
        fs::write(
            env_file.path(),
            env.iter()
                .map(|s| s.as_str())
                .collect::<Vec<_>>()
                .join("\n"),
        )?;
        restrict(env_file.path(), 0o600);
        let env_path = env_file.path().to_string_lossy().into_owned();
        let mut args: Vec<&str> = vec![
            "run",
            "-d",
            "--name",
            &name,
            "--network",
            "none",
            "--env-file",
            &env_path,
            "-e",
            "PGDATA=/replay/pg",
            "-v",
            &mount,
            &source.image,
        ];
        args.extend(source.cmd.iter().map(String::as_str));
        docker.run(&args)?;
        wait_promoted(docker, &name, port)?;
        engine::dump(docker, Engine::Postgres, &name, port, out)
    })();
    docker.remove(&name);
    let _ = docker.run(&["volume", "rm", "-f", &volume]);
    result
}

fn wait_promoted(docker: &Docker, name: &str, port: u16) -> AgentResult<()> {
    let probe = format!(
        "PGPASSWORD=\"$POSTGRES_PASSWORD\" psql -q -X -At -h 127.0.0.1 -p {port} -U {} -d template1 -c 'select pg_is_in_recovery()'",
        engine::pg_user()
    );
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(900) {
        match docker.run(&["exec", name, "sh", "-c", &probe]) {
            Ok(answer) if answer.trim() == "f" => return Ok(()),
            _ => {}
        }
        let running = docker.run(&["inspect", "-f", "{{.State.Running}}", name])?;
        if running.trim() != "true" {
            break;
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    let logs = docker
        .run(&["logs", "--tail", "20", name])
        .unwrap_or_default();
    Err(format!("could not replay up to that moment: {}", tail(&logs)).into())
}

/// Decrypts the archive into `into`, then adds what has not been shipped yet, including the
/// segment being written right now.
fn collect_segments(service_dir: &Path, identity: &str, into: &Path) -> AgentResult<()> {
    if let Ok(entries) = fs::read_dir(archive_dir(service_dir)) {
        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Some(segment) = name.strip_suffix(".age") else {
                continue;
            };
            open_file(&entry.path(), identity, &into.join(segment))?;
        }
    }
    if let Ok(entries) = fs::read_dir(live_dir(service_dir)) {
        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().into_owned();
            let segment = name.strip_suffix(".partial").unwrap_or(&name);
            if is_segment(segment) {
                fs::copy(entry.path(), into.join(segment))?;
            }
        }
    }
    Ok(())
}

fn open_file(sealed: &Path, identity: &str, out: &Path) -> AgentResult<()> {
    let identity: age::pq::Identity = identity
        .parse()
        .map_err(|_| "that key does not open this backup")?;
    let decryptor = age::Decryptor::new_buffered(std::io::BufReader::new(fs::File::open(sealed)?))?;
    let mut reader = decryptor
        .decrypt(std::iter::once(&identity as &dyn age::Identity))
        .map_err(|_| "that key does not open this backup")?;
    std::io::copy(&mut reader, &mut fs::File::create(out)?)?;
    restrict(out, 0o600);
    Ok(())
}
