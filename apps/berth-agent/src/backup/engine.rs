//! Dumping, restoring and restore-testing each kind of database. Passwords are never sent by the
//! panel: every script reads them from the environment the database container already has.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::Path;
use std::time::{Duration, Instant};

use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;

use super::shell::{exec, restrict, tail, Docker, Inspected, Scratch};
use super::types::{Engine, Format};
use crate::docker::AgentResult;

const HELPER_IMAGE: &str = "alpine:3";
const PANEL_CONTAINER_ENV: &str = "BERTH_REPO_DIR";

/// Where Postgres answers and as whom.
pub fn pg_user() -> &'static str {
    "\"${POSTGRES_USER:-postgres}\""
}

const MONGO_AUTH: &str = "${MONGO_INITDB_ROOT_USERNAME:+-u \"$MONGO_INITDB_ROOT_USERNAME\" -p \"$MONGO_INITDB_ROOT_PASSWORD\" --authenticationDatabase admin}";
const REDIS_CLI: &str = "cli=$(command -v redis-cli || command -v valkey-cli || command -v keydb-cli); export REDISCLI_AUTH=\"${REDISCLI_AUTH:-$REDIS_PASSWORD}\"; [ -n \"$REDISCLI_AUTH\" ] || unset REDISCLI_AUTH;";

pub fn default_port(engine: Engine) -> u16 {
    match engine {
        Engine::Postgres => 5432,
        Engine::Mysql | Engine::Mariadb => 3306,
        Engine::Mongo => 27017,
        Engine::Redis => 6379,
        Engine::Volume | Engine::Panel => 0,
    }
}

/// A password given as `--requirepass` on the command line rather than in the environment.
pub fn redis_password(inspected: &Inspected) -> String {
    let words: Vec<&str> = inspected
        .cmd
        .iter()
        .flat_map(|w| w.split_whitespace())
        .collect();
    words
        .iter()
        .position(|w| *w == "--requirepass")
        .and_then(|at| words.get(at + 1))
        .map(|value| value.trim_matches(['"', '\'']).to_string())
        // `$REDIS_PASSWORD` is expanded inside the container, not here.
        .filter(|value| !value.starts_with('$'))
        .unwrap_or_default()
}

fn gzip_to(path: &Path) -> AgentResult<GzEncoder<File>> {
    let file = File::create(path)?;
    restrict(path, 0o600);
    Ok(GzEncoder::new(file, Compression::default()))
}

fn gunzip(path: &Path) -> AgentResult<GzDecoder<BufReader<File>>> {
    Ok(GzDecoder::new(BufReader::new(File::open(path)?)))
}

/// Writes a gzipped dump of `container` to `out`.
pub fn dump(
    docker: &Docker,
    engine: Engine,
    container: &str,
    port: u16,
    out: &Path,
) -> AgentResult<()> {
    let port = if port == 0 {
        default_port(engine)
    } else {
        port
    };
    let mut gz = gzip_to(out)?;
    let script = match engine {
        Engine::Postgres => format!(
            "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec pg_dumpall -U {} -p {port} --clean --if-exists",
            pg_user()
        ),
        Engine::Mysql => "MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" exec mysqldump -uroot --all-databases --single-transaction --routines --triggers --events".to_string(),
        Engine::Mariadb => "MYSQL_PWD=\"${MARIADB_ROOT_PASSWORD:-$MYSQL_ROOT_PASSWORD}\" exec mariadb-dump -uroot --all-databases --single-transaction --routines --triggers --events".to_string(),
        Engine::Mongo => format!("exec mongodump --quiet --port {port} {MONGO_AUTH} --archive"),
        Engine::Redis => format!(
            "{REDIS_CLI} f=/tmp/berth-$$.rdb; \"$cli\" -p {port} --rdb \"$f\" >&2 && cat \"$f\"; code=$?; rm -f \"$f\"; exit $code"
        ),
        Engine::Volume => {
            dump_volumes(docker, container, &mut gz)?;
            gz.finish()?.sync_all()?;
            return Ok(());
        }
        Engine::Panel => {
            dump_panel(docker, container, &mut gz)?;
            gz.finish()?.sync_all()?;
            return Ok(());
        }
    };
    let password = match engine {
        Engine::Redis => redis_password(&docker.inspect(container)?),
        _ => String::new(),
    };
    let env = [("REDISCLI_AUTH", password.as_str())];
    let (pass, env): (&[&str], &[(&str, &str)]) = if password.is_empty() {
        (&[], &[])
    } else {
        (&["REDISCLI_AUTH"], &env)
    };
    let written = docker.stream_out(&exec(container, &script, pass, false), env, &mut gz)?;
    gz.finish()?.sync_all()?;
    if written == 0 {
        return Err("the database returned an empty dump".into());
    }
    Ok(())
}

fn volume_paths(docker: &Docker, container: &str) -> AgentResult<Vec<String>> {
    let mounts = docker.inspect(container)?.mounts;
    if mounts.is_empty() {
        return Err("this service has no volume to back up".into());
    }
    Ok(mounts
        .iter()
        .map(|m| m.trim_start_matches('/').to_string())
        .collect())
}

fn dump_volumes(docker: &Docker, container: &str, out: &mut dyn Write) -> AgentResult<()> {
    let mut args: Vec<String> = [
        "run",
        "--rm",
        "--network",
        "none",
        "--volumes-from",
        &format!("{container}:ro"),
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    args.extend(
        [HELPER_IMAGE, "tar", "-C", "/", "-cf", "-"]
            .iter()
            .map(|s| s.to_string()),
    );
    args.extend(volume_paths(docker, container)?);
    docker.stream_out(&args, &[], out)?;
    Ok(())
}

/// The same layout `scripts/panel-backup.sh` writes, so `berth-backup restore` reads it.
fn dump_panel(docker: &Docker, container: &str, out: &mut dyn Write) -> AgentResult<()> {
    let root = std::env::var(PANEL_CONTAINER_ENV)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/opt/berth".to_string());
    let work = Scratch::dir(&std::env::temp_dir(), "panel")?;
    let mut db = File::create(work.path().join("db.dump"))?;
    let script = "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec pg_dump -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\" --format=custom --no-owner";
    docker.stream_out(&exec(container, script, &[], false), &[], &mut db)?;
    drop(db);
    std::fs::copy(Path::new(&root).join(".env"), work.path().join("env"))
        .map_err(|error| format!("could not read the panel's settings: {error}"))?;
    let mut tar = tar::Builder::new(out);
    tar.append_path_with_name(work.path().join("db.dump"), "./db.dump")?;
    tar.append_path_with_name(work.path().join("env"), "./env")?;
    let certs = Path::new(&root).join("panel-certs");
    if certs.is_dir() {
        tar.append_dir_all("./panel-certs", certs)?;
    }
    tar.finish()?;
    Ok(())
}

/// Loads a gzipped dump into a running container, replacing what is there.
pub fn restore(
    docker: &Docker,
    engine: Engine,
    format: Format,
    container: &str,
    port: u16,
    dump: &Path,
) -> AgentResult<()> {
    let port = if port == 0 {
        default_port(engine)
    } else {
        port
    };
    match engine {
        Engine::Postgres if format == Format::Custom => {
            let script = format!(
                "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec pg_restore -U {} -p {port} -d \"${{POSTGRES_DB:-${{POSTGRES_USER:-postgres}}}}\" --clean --if-exists --no-owner --exit-on-error",
                pg_user()
            );
            pipe(docker, container, &script, &[], &mut gunzip(dump)?)
        }
        Engine::Postgres => restore_postgres(docker, container, port, dump),
        Engine::Mysql => {
            // A dump of one database names none, so it goes into the service's own.
            let database = if names_database(dump, b"USE `")? {
                ""
            } else {
                "\"${MYSQL_DATABASE}\""
            };
            let script = format!("MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" exec mysql -uroot {database}");
            pipe(docker, container, &script, &[], &mut gunzip(dump)?)
        }
        Engine::Mariadb => {
            // A dump of one database names none, so it goes into the service's own.
            let database = if names_database(dump, b"USE `")? {
                ""
            } else {
                "\"${MARIADB_DATABASE:-$MYSQL_DATABASE}\""
            };
            let script = format!("MYSQL_PWD=\"${{MARIADB_ROOT_PASSWORD:-$MYSQL_ROOT_PASSWORD}}\" exec mariadb -uroot {database}");
            pipe(docker, container, &script, &[], &mut gunzip(dump)?)
        }
        Engine::Mongo => {
            let script =
                format!("exec mongorestore --quiet --port {port} {MONGO_AUTH} --archive --drop");
            pipe(docker, container, &script, &[], &mut gunzip(dump)?)
        }
        Engine::Redis => restore_redis(docker, container, port, dump),
        Engine::Volume => restore_volumes(docker, container, dump),
        Engine::Panel => {
            Err("Berth itself is restored on the server with `berth-backup restore`".into())
        }
    }
}

fn pipe(
    docker: &Docker,
    container: &str,
    script: &str,
    env: &[(&str, &str)],
    input: &mut dyn Read,
) -> AgentResult<()> {
    let (ok, errors) = docker.stream_in(&exec(container, script, &[], true), env, input)?;
    if !ok {
        return Err(tail(&errors).into());
    }
    Ok(())
}

/// Connections held by the application would block `DROP DATABASE`, so the drop forces them off.
struct ForceDrop<R: BufRead> {
    inner: R,
    pending: Vec<u8>,
    at: usize,
}

impl<R: BufRead> Read for ForceDrop<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.at == self.pending.len() {
            self.pending.clear();
            self.at = 0;
            if self.inner.read_until(b'\n', &mut self.pending)? == 0 {
                return Ok(0);
            }
            if self.pending.starts_with(b"DROP DATABASE ") {
                if let Some(end) = self.pending.iter().rposition(|byte| *byte == b';') {
                    self.pending
                        .splice(end..end, b" WITH (FORCE)".iter().copied());
                }
            }
        }
        let n = buf.len().min(self.pending.len() - self.at);
        buf[..n].copy_from_slice(&self.pending[self.at..self.at + n]);
        self.at += n;
        Ok(n)
    }
}

/// `pg_dumpall --clean` always complains about the account doing the restore; anything else is real.
fn real_errors(stderr: &str) -> Vec<&str> {
    const EXPECTED: [&str; 3] = [
        "current user cannot be dropped",
        "already exists",
        "cannot drop the currently open database",
    ];
    stderr
        .lines()
        .filter(|line| line.contains("ERROR:"))
        .filter(|line| !EXPECTED.iter().any(|known| line.contains(known)))
        .collect()
}

fn restore_postgres(docker: &Docker, container: &str, port: u16, dump: &Path) -> AgentResult<()> {
    // A whole-server dump connects where it needs to, starting somewhere it can drop from. A dump
    // of one database says nothing, so it goes into the service's own.
    let database = if names_database(dump, b"\\connect ")? {
        "template1"
    } else {
        "\"${POSTGRES_DB:-${POSTGRES_USER:-postgres}}\""
    };
    let script = format!(
        "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec psql -q -X -U {} -p {port} -d {database}",
        pg_user()
    );
    let mut input = ForceDrop {
        inner: BufReader::new(gunzip(dump)?),
        pending: Vec::new(),
        at: 0,
    };
    let (ok, stderr) = docker.stream_in(&exec(container, &script, &[], true), &[], &mut input)?;
    let errors = real_errors(&stderr);
    if !ok || !errors.is_empty() {
        let shown = errors
            .iter()
            .take(3)
            .copied()
            .collect::<Vec<_>>()
            .join(" | ");
        return Err(if shown.is_empty() {
            tail(&stderr)
        } else {
            shown
        }
        .into());
    }
    Ok(())
}

/// Whether any line of the dump chooses a database itself.
fn names_database(dump: &Path, marker: &[u8]) -> AgentResult<bool> {
    let mut reader = BufReader::new(gunzip(dump)?);
    let mut line = Vec::new();
    loop {
        line.clear();
        if reader.read_until(b'\n', &mut line)? == 0 {
            return Ok(false);
        }
        if line.starts_with(marker) {
            return Ok(true);
        }
    }
}

fn redis_setting(
    docker: &Docker,
    container: &str,
    port: u16,
    password: &str,
    name: &str,
) -> Option<String> {
    let script = format!("{REDIS_CLI} exec \"$cli\" -p {port} --raw config get {name}");
    let env = [("REDISCLI_AUTH", password)];
    let (pass, env): (&[&str], &[(&str, &str)]) = if password.is_empty() {
        (&[], &[])
    } else {
        (&["REDISCLI_AUTH"], &env)
    };
    let mut out = Vec::new();
    docker
        .stream_out(&exec(container, &script, pass, false), env, &mut out)
        .ok()?;
    String::from_utf8(out)
        .ok()?
        .lines()
        .nth(1)
        .map(str::to_string)
        .filter(|v| !v.is_empty())
}

/// Redis with append-only on ignores `dump.rdb`, so the data is offered every way a server
/// might look for it: the snapshot, the pre-7 single log, and a manifest naming it as the base.
fn restore_redis(docker: &Docker, container: &str, port: u16, dump: &Path) -> AgentResult<()> {
    let password = redis_password(&docker.inspect(container)?);
    let data = redis_setting(docker, container, port, &password, "dir")
        .unwrap_or_else(|| "/data".to_string());
    let log = redis_setting(docker, container, port, &password, "appendfilename")
        .unwrap_or_else(|| "appendonly.aof".to_string());
    if log.contains(['/', '\\']) {
        return Err("unexpected append-only file name".into());
    }

    // The files have to belong to whoever the server runs as, or it cannot append to them.
    let mut owner = Vec::new();
    let _ = docker.stream_out(
        &exec(container, "stat -c '%u %g' /proc/1", &[], false),
        &[],
        &mut owner,
    );
    let owner = String::from_utf8_lossy(&owner);
    let mut ids = owner
        .split_whitespace()
        .map_while(|id| id.parse::<u64>().ok());
    let (uid, gid) = (ids.next().unwrap_or(999), ids.next().unwrap_or(999));

    let work = Scratch::dir(&std::env::temp_dir(), "redis")?;
    let snapshot = work.path().join("dump.rdb");
    std::io::copy(&mut gunzip(dump)?, &mut File::create(&snapshot)?)?;
    let bundle = work.path().join("data.tar");
    write_redis_files(&bundle, &snapshot, &log, (uid, gid))?;

    // Killed, not stopped: a clean stop saves the old data over what is being restored.
    let _ = docker.run(&["kill", container]);
    let copied = docker.stream_in(
        &[
            "cp".into(),
            "-a".into(),
            "-".into(),
            format!("{container}:{data}"),
        ],
        &[],
        &mut File::open(&bundle)?,
    );
    // In case something started it again in between.
    let _ = docker.run(&["kill", container]);
    docker.run(&["start", container])?;
    let (ok, errors) = copied?;
    if !ok {
        return Err(tail(&errors).into());
    }
    Ok(())
}

/// A tar of the snapshot under each name a server may load it from.
fn write_redis_files(
    out: &Path,
    snapshot: &Path,
    log: &str,
    (uid, gid): (u64, u64),
) -> AgentResult<()> {
    // A sequence number no earlier log used, so nothing stale is ever appended to or replayed.
    let seq = chrono::Utc::now().timestamp();
    let parts = "appendonlydir";
    let manifest = format!(
        "file {log}.{seq}.base.rdb seq {seq} type b\nfile {log}.{seq}.incr.aof seq {seq} type i\n"
    );
    let mut tar = tar::Builder::new(File::create(out)?);
    let header = |kind: tar::EntryType, mode: u32, size: u64| {
        let mut header = tar::Header::new_gnu();
        header.set_entry_type(kind);
        header.set_mode(mode);
        header.set_size(size);
        header.set_uid(uid);
        header.set_gid(gid);
        header.set_mtime(seq.max(0) as u64);
        header
    };
    let size = std::fs::metadata(snapshot)?.len();
    let mut dir = header(tar::EntryType::Directory, 0o755, 0);
    tar.append_data(&mut dir, parts, std::io::empty())?;
    for name in [
        "dump.rdb".to_string(),
        log.to_string(),
        format!("{parts}/{log}.{seq}.base.rdb"),
    ] {
        let mut file = header(tar::EntryType::Regular, 0o644, size);
        tar.append_data(&mut file, name, File::open(snapshot)?)?;
    }
    let mut incr = header(tar::EntryType::Regular, 0o644, 0);
    tar.append_data(
        &mut incr,
        format!("{parts}/{log}.{seq}.incr.aof"),
        std::io::empty(),
    )?;
    let mut list = header(tar::EntryType::Regular, 0o644, manifest.len() as u64);
    tar.append_data(
        &mut list,
        format!("{parts}/{log}.manifest"),
        manifest.as_bytes(),
    )?;
    tar.into_inner()?.sync_all()?;
    Ok(())
}

fn restore_volumes(docker: &Docker, container: &str, dump: &Path) -> AgentResult<()> {
    let paths = volume_paths(docker, container)?;
    let clear: Vec<String> = paths
        .iter()
        .map(|p| format!("find '/{p}' -mindepth 1 -delete"))
        .collect();
    let script = format!("{} && tar -C / -xf -", clear.join(" && "));
    let args: Vec<String> = [
        "run",
        "-i",
        "--rm",
        "--network",
        "none",
        "--volumes-from",
        container,
        HELPER_IMAGE,
        "sh",
        "-c",
        &script,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    docker.run(&["pause", container])?;
    let result = docker.stream_in(&args, &[], &mut gunzip(dump)?);
    let _ = docker.run(&["unpause", container]);
    let (ok, errors) = result?;
    if !ok {
        return Err(tail(&errors).into());
    }
    docker.run(&["restart", container])?;
    Ok(())
}

/// Proves a dump can be restored by restoring it into a throwaway copy of the database
/// that has no network and is removed afterwards.
pub fn verify(
    docker: &Docker,
    engine: Engine,
    format: Format,
    container: &str,
    port: u16,
    dump: &Path,
) -> AgentResult<()> {
    match engine {
        Engine::Volume | Engine::Panel => return verify_archive(dump),
        _ => {}
    }
    let source = docker.inspect(container)?;
    let port = if port == 0 {
        default_port(engine)
    } else {
        port
    };
    let name = format!("berth-verify-{:016x}", rand::random::<u64>());
    let env_file = Scratch::new("env")?;
    std::fs::write(env_file.path(), source.env.join("\n"))?;
    restrict(env_file.path(), 0o600);

    let env_path = env_file.path().to_string_lossy().into_owned();
    let mut args: Vec<String> = vec![
        "run".into(),
        "-d".into(),
        "--name".into(),
        name.clone(),
        // A restore test must never take the processor from the services being served.
        "--cpu-shares".into(),
        "128".into(),
        "--network".into(),
        "none".into(),
        "--env-file".into(),
        env_path,
        // The image's own first-start scripts would recreate what the dump is about to restore.
        "--tmpfs".into(),
        "/docker-entrypoint-initdb.d".into(),
    ];
    if engine == Engine::Redis {
        args.extend(["--entrypoint".into(), "sh".into()]);
        args.push(source.image.clone());
        args.extend(["-c".into(), "sleep 600".into()]);
    } else {
        args.push(source.image.clone());
        args.extend(source.cmd.iter().cloned());
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let result = docker.run(&refs).and_then(|_| match engine {
        Engine::Redis => verify_redis(docker, &name, dump),
        _ => {
            wait_ready(docker, engine, &name, port)?;
            restore(docker, engine, format, &name, port, dump)
        }
    });
    docker.remove(&name);
    result
}

fn verify_redis(docker: &Docker, name: &str, dump: &Path) -> AgentResult<()> {
    let script = "cat > /tmp/dump.rdb && checker=$(command -v redis-check-rdb || command -v valkey-check-rdb || command -v keydb-check-rdb) && \"$checker\" /tmp/dump.rdb >&2";
    pipe(docker, name, script, &[], &mut gunzip(dump)?)
}

fn verify_archive(dump: &Path) -> AgentResult<()> {
    let mut archive = tar::Archive::new(gunzip(dump)?);
    for entry in archive.entries()? {
        io::copy(&mut entry?, &mut io::sink())?;
    }
    Ok(())
}

/// Waits for the server itself, not the temporary one the image runs while initialising:
/// that one does not listen on TCP.
pub fn wait_ready(docker: &Docker, engine: Engine, name: &str, port: u16) -> AgentResult<()> {
    let probe = match engine {
        Engine::Postgres => format!("pg_isready -q -h 127.0.0.1 -p {port}"),
        Engine::Mysql => "MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" mysqladmin ping -h127.0.0.1 --protocol=tcp --silent".to_string(),
        Engine::Mariadb => "MYSQL_PWD=\"${MARIADB_ROOT_PASSWORD:-$MYSQL_ROOT_PASSWORD}\" mariadb-admin ping -h127.0.0.1 --protocol=tcp --silent".to_string(),
        Engine::Mongo => format!("mongosh --quiet --host 127.0.0.1 --port {port} --eval 'db.runCommand({{ping:1}})'"),
        _ => return Ok(()),
    };
    let started = Instant::now();
    let mut ready = 0;
    while started.elapsed() < Duration::from_secs(180) {
        if docker.run(&["exec", name, "sh", "-c", &probe]).is_ok() {
            ready += 1;
            if ready == 3 {
                return Ok(());
            }
        } else {
            ready = 0;
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    let logs = docker
        .run(&["logs", "--tail", "15", name])
        .unwrap_or_default();
    Err(format!("the test database did not start: {}", tail(&logs)).into())
}

/// A physical copy of the whole cluster, the starting point for replaying the log.
pub fn base_backup(docker: &Docker, container: &str, port: u16, out: &Path) -> AgentResult<()> {
    let port = if port == 0 {
        default_port(Engine::Postgres)
    } else {
        port
    };
    let script = format!(
        "PGPASSWORD=\"$POSTGRES_PASSWORD\" exec pg_basebackup -h 127.0.0.1 -p {port} -U {} -D - -Ft -X fetch -c fast",
        pg_user()
    );
    let mut gz = gzip_to(out)?;
    docker.stream_out(&exec(container, &script, &[], false), &[], &mut gz)?;
    gz.finish()?.sync_all()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn database_drops_are_forced_and_other_lines_untouched() {
        let sql =
            "DROP DATABASE IF EXISTS app;\nCREATE TABLE t (a text default 'DROP DATABASE x;');\n";
        let mut out = String::new();
        ForceDrop {
            inner: sql.as_bytes(),
            pending: Vec::new(),
            at: 0,
        }
        .read_to_string(&mut out)
        .unwrap();
        assert_eq!(
            out,
            "DROP DATABASE IF EXISTS app WITH (FORCE);\nCREATE TABLE t (a text default 'DROP DATABASE x;');\n"
        );
    }

    #[test]
    fn only_unexpected_restore_errors_count() {
        let stderr = "ERROR:  current user cannot be dropped\nERROR:  role \"postgres\" already exists\nERROR:  syntax error at end\nNOTICE: x";
        assert_eq!(real_errors(stderr), vec!["ERROR:  syntax error at end"]);
    }

    #[test]
    fn reads_a_redis_password_from_the_command_line() {
        let inspected = |cmd: &[&str]| Inspected {
            id: String::new(),
            image: String::new(),
            env: Vec::new(),
            cmd: cmd.iter().map(|s| s.to_string()).collect(),
            mounts: Vec::new(),
        };
        assert_eq!(
            redis_password(&inspected(&["redis-server", "--requirepass", "s3cret"])),
            "s3cret"
        );
        assert_eq!(
            redis_password(&inspected(&[
                "sh",
                "-c",
                "redis-server --requirepass \"$REDIS_PASSWORD\""
            ])),
            ""
        );
        assert_eq!(redis_password(&inspected(&["redis-server"])), "");
    }
}
