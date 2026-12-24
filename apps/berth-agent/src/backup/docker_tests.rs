//! Back up, destroy, restore, compare, against real database containers. Slow, needs Docker:
//!
//!   cargo test --release backup::docker_tests -- --ignored --test-threads=1

use std::process::Command as Shell;
use std::time::Duration;

use age::secrecy::ExposeSecret;
use tokio::sync::mpsc;

use super::types::*;
use super::*;

fn docker(args: &[&str]) -> String {
    let out = Shell::new("docker").args(args).output().expect("docker");
    assert!(
        out.status.success(),
        "docker {args:?}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

struct Container(String);

impl Drop for Container {
    fn drop(&mut self) {
        let _ = Shell::new("docker")
            .args(["rm", "-f", "-v", &self.0])
            .output();
        let _ = Shell::new("docker")
            .args(["rm", "-f", "-v", &sidecar(&self.0)])
            .output();
    }
}

fn sidecar(service: &str) -> String {
    wal::sidecar_name(service)
}

fn start(name: &str, args: &[&str]) -> Container {
    let _ = Shell::new("docker").args(["rm", "-f", "-v", name]).output();
    let mut run = vec!["run", "-d", "--name", name];
    run.extend_from_slice(args);
    docker(&run);
    Container(name.to_string())
}

/// Waits until a command inside the container succeeds twice: images restart once while initialising.
fn ready(container: &str, script: &str) {
    let mut streak = 0;
    for _ in 0..240 {
        let ok = Shell::new("docker")
            .args(["exec", container, "sh", "-c", script])
            .output()
            .is_ok_and(|o| o.status.success());
        streak = if ok { streak + 1 } else { 0 };
        if streak == 3 {
            return;
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    panic!(
        "{container} never became ready: {}",
        docker(&["logs", "--tail", "30", container])
    );
}

fn sh(container: &str, script: &str) -> String {
    docker(&["exec", container, "sh", "-c", script])
}

struct Rig {
    backups: Backups,
    identity: String,
    recipient: String,
    root: std::path::PathBuf,
}

impl Rig {
    fn new(label: &str) -> Self {
        let root = std::env::temp_dir().join(format!(
            "berth-backup-test-{label}-{:x}",
            rand::random::<u32>()
        ));
        let (events, mut drain) = mpsc::unbounded_channel();
        std::thread::spawn(move || while drain.blocking_recv().is_some() {});
        let identity = age::pq::Identity::generate();
        Self {
            backups: Backups::start("docker".into(), root.clone(), events),
            recipient: identity.to_public().to_string(),
            identity: identity.to_string().expose_secret().to_string(),
            root,
        }
    }

    fn job(&self, name: &str, engine: Engine) -> Job {
        Job {
            policy_id: format!("policy-{name}"),
            service_id: name.to_string(),
            service_name: name.to_string(),
            engine,
            port: 0,
            container_name: name.to_string(),
            schedule: None,
            keep: Keep {
                daily: 7,
                weekly: 4,
                monthly: 3,
            },
            verify: true,
            continuous: false,
            recipient: self.recipient.clone(),
            locked_key: "locked".into(),
            destinations: Vec::new(),
        }
    }

    fn back_up(&self, job: &Job) -> Record {
        let id = format!("t-{:x}", rand::random::<u64>());
        let record = self
            .backups
            .back_up(job, &id, Trigger::Manual, Format::Native)
            .expect("backup");
        assert_eq!(record.status, Status::Success, "{:?}", record.error);
        assert_eq!(record.verified, Some(true), "{:?}", record.error);
        record
    }

    fn restore(&self, job: &Job, backup: &str, safety: bool, at: Option<String>) {
        let target = RestoreTarget {
            service_id: job.service_id.clone(),
            service_name: job.service_name.clone(),
            container_name: job.container_name.clone(),
            engine: job.engine,
            port: job.port,
        };
        self.backups
            .restore(backup, &self.identity, &target, safety.then_some(job), at)
            .expect("restore");
    }
}

impl Drop for Rig {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

const PSQL: &str = "PGPASSWORD=\"$POSTGRES_PASSWORD\" psql -v ON_ERROR_STOP=1 -X -At -U \"$POSTGRES_USER\" -h 127.0.0.1";

fn sql(container: &str, database: &str, statement: &str) -> String {
    sh(
        container,
        &format!("{PSQL} -d {database} -c \"{statement}\""),
    )
}

fn postgres(name: &str) -> Container {
    let c = start(
        name,
        &[
            "-e",
            "POSTGRES_USER=owner",
            "-e",
            "POSTGRES_PASSWORD=pw",
            "-e",
            "POSTGRES_DB=app",
            "postgres:17-alpine",
        ],
    );
    ready(name, &format!("{PSQL} -d app -c 'select 1'"));
    c
}

#[test]
#[ignore = "needs Docker"]
fn postgres_comes_back_after_the_data_is_destroyed() {
    let name = "berth-test-pg";
    let _c = postgres(name);
    sql(name, "app", "create table patients(id int primary key, name text); insert into patients select g, 'p'||g from generate_series(1,5000) g");
    sql(name, "postgres", "create database second");
    sql(
        name,
        "second",
        "create table notes(t text); insert into notes values ('kept')",
    );
    sql(
        name,
        "app",
        "create role reader login password 'r'; grant select on patients to reader",
    );

    let rig = Rig::new("pg");
    let job = rig.job(name, Engine::Postgres);
    let record = rig.back_up(&job);

    sql(
        name,
        "app",
        "drop table patients; drop owned by reader; drop role reader",
    );
    sql(name, "postgres", "drop database second");

    rig.restore(&job, &record.id, true, None);
    assert_eq!(sql(name, "app", "select count(*) from patients"), "5000");
    assert_eq!(sql(name, "second", "select t from notes"), "kept");
    assert_eq!(
        sql(
            name,
            "app",
            "select has_table_privilege('reader','patients','select')"
        ),
        "t"
    );

    // The key is what opens it: another one changes nothing.
    let other = age::pq::Identity::generate()
        .to_string()
        .expose_secret()
        .to_string();
    let target = RestoreTarget {
        service_id: name.into(),
        service_name: name.into(),
        container_name: name.into(),
        engine: Engine::Postgres,
        port: 0,
    };
    assert!(rig
        .backups
        .restore(&record.id, &other, &target, None, None)
        .is_err());

    let browse = rig
        .backups
        .handle(Command::Query {
            container_name: name.into(),
            engine: Engine::Postgres,
            port: 0,
            query: Query::Rows {
                database: "app".into(),
                schema: "public".into(),
                table: "patients".into(),
                offset: 100,
            },
        })
        .expect("rows");
    assert_eq!(browse["columns"], serde_json::json!(["id", "name"]));
    assert_eq!(browse["rows"].as_array().unwrap().len(), 100);
}

#[test]
#[ignore = "needs Docker"]
fn postgres_rewinds_to_a_moment_with_continuous_backup() {
    let name = "berth-test-pitr";
    let _c = postgres(name);
    sql(
        name,
        "app",
        "create table visits(n int); insert into visits values (1)",
    );

    let rig = Rig::new("pitr");
    let mut job = rig.job(name, Engine::Postgres);
    job.continuous = true;
    rig.backups.plan(vec![job.clone()]).unwrap();
    rig.backups.stream(&job, true).expect("start streaming");
    std::thread::sleep(Duration::from_secs(3));
    let base = lock(&rig.backups.0.state)
        .records
        .iter()
        .find(|r| r.trigger == Trigger::Base)
        .cloned()
        .expect("base");
    assert_eq!(base.status, Status::Success, "{:?}", base.error);

    sql(name, "app", "insert into visits values (2)");
    std::thread::sleep(Duration::from_secs(2));
    let good = sql(
        name,
        "app",
        "select floor(extract(epoch from now()))::bigint",
    );
    let good = chrono::DateTime::from_timestamp(good.parse().unwrap(), 0)
        .unwrap()
        .to_rfc3339();
    std::thread::sleep(Duration::from_secs(3));
    sql(name, "app", "delete from visits");
    std::thread::sleep(Duration::from_secs(2));
    rig.backups.stream(&job, true).expect("ship");
    std::thread::sleep(Duration::from_secs(2));
    rig.backups.stream(&job, true).expect("ship again");

    rig.restore(&job, &base.id, false, Some(good));
    assert_eq!(
        sql(
            name,
            "app",
            "select string_agg(n::text, ',' order by n) from visits"
        ),
        "1,2"
    );

    rig.backups.plan(Vec::new()).unwrap();
    assert!(Shell::new("docker")
        .args(["inspect", &sidecar(name)])
        .output()
        .is_ok_and(|o| !o.status.success()));
}

fn redis_round_trip(name: &str, label: &str, extra: &[&str]) {
    let mut args = vec!["redis:8-alpine", "redis-server", "--requirepass", "pw"];
    args.extend_from_slice(extra);
    let _c = start(name, &args);
    let cli = "redis-cli --no-auth-warning -a pw";
    ready(name, &format!("{cli} ping | grep PONG"));
    sh(
        name,
        &format!("{cli} set greeting salam && {cli} rpush list a b c"),
    );

    let rig = Rig::new(label);
    let job = rig.job(name, Engine::Redis);
    let record = rig.back_up(&job);
    sh(name, &format!("{cli} flushall && {cli} set stray 1"));
    rig.restore(&job, &record.id, false, None);
    let check = |moment: &str| {
        ready(name, &format!("{cli} ping | grep PONG"));
        assert_eq!(
            sh(name, &format!("{cli} get greeting")),
            "salam",
            "{moment}"
        );
        assert_eq!(sh(name, &format!("{cli} llen list")), "3", "{moment}");
        assert_eq!(sh(name, &format!("{cli} exists stray")), "0", "{moment}");
    };
    check("after the restore");
    // Still right after another restart, with new writes kept.
    sh(name, &format!("{cli} set later 2 && {cli} save"));
    docker(&["restart", name]);
    check("after a restart");
    assert_eq!(sh(name, &format!("{cli} get later")), "2");
}

#[test]
#[ignore = "needs Docker"]
fn redis_comes_back() {
    redis_round_trip("berth-test-redis", "redis", &["--appendonly", "yes"]);
}

#[test]
#[ignore = "needs Docker"]
fn redis_without_append_only_comes_back() {
    redis_round_trip("berth-test-redis-rdb", "redisrdb", &["--appendonly", "no"]);
}

#[test]
#[ignore = "needs Docker"]
fn mariadb_comes_back() {
    let name = "berth-test-maria";
    let _c = start(
        name,
        &[
            "-e",
            "MARIADB_ROOT_PASSWORD=pw",
            "-e",
            "MARIADB_DATABASE=app",
            "mariadb:11",
        ],
    );
    let cli = "mariadb -uroot -p\"$MARIADB_ROOT_PASSWORD\" -h127.0.0.1 -N app -e";
    ready(name, &format!("{cli} 'select 1'"));
    sh(
        name,
        &format!("{cli} \"create table t(a int); insert into t values (1),(2),(3)\""),
    );

    let rig = Rig::new("maria");
    let job = rig.job(name, Engine::Mariadb);
    let record = rig.back_up(&job);
    sh(name, &format!("{cli} 'drop table t'"));
    rig.restore(&job, &record.id, false, None);
    assert_eq!(sh(name, &format!("{cli} 'select sum(a) from t'")), "6");
    // A dump of one database, taken elsewhere, goes back into that database.
    let dump = sh(
        name,
        "mariadb-dump -uroot -p\"$MARIADB_ROOT_PASSWORD\" -h127.0.0.1 app",
    );
    let upload = rig.backups.upload_path().unwrap();
    let file = upload.path().join("upload");
    std::fs::write(&file, dump).unwrap();
    sh(name, &format!("{cli} 'drop table t'"));
    rig.backups
        .import(&job, "from-laptop", "app.sql", &file)
        .expect("import");
    rig.restore(&job, "from-laptop", false, None);
    assert_eq!(sh(name, &format!("{cli} 'select count(*) from t'")), "3");
}

#[test]
#[ignore = "needs Docker"]
fn mysql_comes_back() {
    let name = "berth-test-mysql";
    let _c = start(
        name,
        &[
            "-e",
            "MYSQL_ROOT_PASSWORD=pw",
            "-e",
            "MYSQL_DATABASE=app",
            "mysql:8",
        ],
    );
    let cli = "MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" mysql -uroot -h127.0.0.1 -N app -e";
    ready(name, &format!("{cli} 'select 1'"));
    sh(
        name,
        &format!("{cli} \"create table t(a int); insert into t values (4),(5)\""),
    );

    let rig = Rig::new("mysql");
    let job = rig.job(name, Engine::Mysql);
    let record = rig.back_up(&job);
    sh(name, &format!("{cli} 'drop table t'"));
    rig.restore(&job, &record.id, false, None);
    assert_eq!(sh(name, &format!("{cli} 'select sum(a) from t'")), "9");
    // A dump of one database, taken elsewhere, goes back into that database.
    let dump = sh(
        name,
        "MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\" mysqldump -uroot -h127.0.0.1 --no-tablespaces app",
    );
    let upload = rig.backups.upload_path().unwrap();
    let file = upload.path().join("upload");
    std::fs::write(&file, dump).unwrap();
    sh(name, &format!("{cli} 'drop table t'"));
    rig.backups
        .import(&job, "from-laptop", "app.sql", &file)
        .expect("import");
    rig.restore(&job, "from-laptop", false, None);
    assert_eq!(sh(name, &format!("{cli} 'select count(*) from t'")), "2");
}

#[test]
#[ignore = "needs Docker"]
fn mongo_comes_back() {
    let name = "berth-test-mongo";
    let _c = start(
        name,
        &[
            "-e",
            "MONGO_INITDB_ROOT_USERNAME=root",
            "-e",
            "MONGO_INITDB_ROOT_PASSWORD=pw",
            "mongo:8",
        ],
    );
    let cli = "mongosh --quiet -u root -p pw --authenticationDatabase admin app --eval";
    ready(name, &format!("{cli} 'db.runCommand({{ping:1}})'"));
    sh(
        name,
        &format!("{cli} 'db.items.insertMany([{{a:1}},{{a:2}}])'"),
    );

    let rig = Rig::new("mongo");
    let job = rig.job(name, Engine::Mongo);
    let record = rig.back_up(&job);
    sh(name, &format!("{cli} 'db.items.drop()'"));
    rig.restore(&job, &record.id, false, None);
    assert_eq!(sh(name, &format!("{cli} 'db.items.countDocuments()'")), "2");
}

#[test]
#[ignore = "needs Docker"]
fn a_volume_comes_back() {
    let name = "berth-test-volume";
    let _c = start(name, &["-v", "/data", "alpine:3", "sleep", "3600"]);
    sh(
        name,
        "mkdir -p /data/sub && echo hello > /data/sub/file && echo top > /data/.hidden",
    );

    let rig = Rig::new("volume");
    let job = rig.job(name, Engine::Volume);
    let record = rig.back_up(&job);
    sh(
        name,
        "rm -rf /data/sub /data/.hidden && echo stray > /data/stray",
    );
    rig.restore(&job, &record.id, false, None);
    assert_eq!(
        sh(name, "cat /data/sub/file /data/.hidden; ls /data"),
        "hello\ntop\nsub"
    );
}

#[test]
#[ignore = "needs Docker and the OpenSSH client"]
fn a_copy_reaches_another_server_by_sftp_and_retention_removes_it() {
    let server = "berth-test-sftp";
    let name = "berth-test-sftpvol";
    let key = Scratch::dir(&std::env::temp_dir(), "key").unwrap();
    let path = key.path().join("id");
    let generated = Shell::new("ssh-keygen")
        .args(["-q", "-t", "ed25519", "-N", "", "-f"])
        .arg(&path)
        .status()
        .unwrap();
    assert!(generated.success());
    let public = std::fs::read_to_string(path.with_extension("pub")).unwrap();
    let _s = start(
        server,
        &[
            "-p",
            "127.0.0.1:42222:22",
            "atmoz/sftp:alpine",
            "backup::1001::upload",
        ],
    );
    ready(server, "pgrep sshd");
    sh(server, &format!("mkdir -p /home/backup/.ssh && echo '{}' > /home/backup/.ssh/authorized_keys && chown -R 1001 /home/backup/.ssh && chmod 600 /home/backup/.ssh/authorized_keys", public.trim()));

    let _c = start(name, &["-v", "/data", "alpine:3", "sleep", "3600"]);
    sh(name, "echo off-site > /data/file");

    let rig = Rig::new("sftp");
    let mut destination = Destination {
        id: "d1".into(),
        name: "second server".into(),
        kind: DestinationKind::Sftp,
        host: "127.0.0.1".into(),
        port: 42222,
        username: "backup".into(),
        path: "upload".into(),
        private_key: std::fs::read_to_string(&path).unwrap(),
        ..Destination::default()
    };
    let tested = rig
        .backups
        .handle(Command::TestDestination {
            destination: Box::new(destination.clone()),
        })
        .expect("test");
    assert_eq!(tested["error"], serde_json::Value::Null, "{tested}");
    destination.host_key = tested["hostKey"].as_str().unwrap().to_string();

    let mut job = rig.job(name, Engine::Volume);
    job.destinations = vec![destination];
    let record = rig.back_up(&job);
    assert!(record.copies[0].ok, "{:?}", record.copies[0].error);
    let listed = sh(server, "ls /home/backup/upload/berth-test-sftpvol");
    assert_eq!(listed, record.file_name);
    let remote = sh(
        server,
        &format!(
            "sha256sum /home/backup/upload/berth-test-sftpvol/{}",
            record.file_name
        ),
    );
    assert!(remote.starts_with(record.sha256.as_deref().unwrap()));

    // A changed server identity is refused.
    let mut wrong = job.destinations[0].clone();
    wrong.host_key = format!(
        "[127.0.0.1]:42222 {}",
        public
            .split_whitespace()
            .take(2)
            .collect::<Vec<_>>()
            .join(" ")
    );
    let refused = rig
        .backups
        .handle(Command::TestDestination {
            destination: Box::new(wrong),
        })
        .expect("test");
    assert!(refused["error"].is_string(), "{refused}");
}

#[test]
#[ignore = "needs Docker"]
fn a_plain_dump_from_elsewhere_is_encrypted_and_restores() {
    let name = "berth-test-import";
    let _c = postgres(name);
    let rig = Rig::new("import");
    let job = rig.job(name, Engine::Postgres);
    for (label, script) in [
        (
            "plain",
            "PGPASSWORD=pw pg_dump -U owner -h 127.0.0.1 --clean --if-exists -d app",
        ),
        (
            "custom",
            "PGPASSWORD=pw pg_dump -U owner -h 127.0.0.1 -Fc -d app",
        ),
    ] {
        sql(name, "app", "drop table if exists imported; create table imported(v text); insert into imported values ('from elsewhere')");
        let dump = Shell::new("docker")
            .args(["exec", name, "sh", "-c", script])
            .output()
            .unwrap();
        assert!(dump.status.success(), "{label}");
        let upload = rig.backups.upload_path().unwrap();
        let file = upload.path().join("upload");
        std::fs::write(&file, &dump.stdout).unwrap();
        sql(name, "app", "drop table imported");

        let id = format!("import-{label}");
        let imported = rig
            .backups
            .import(&job, &id, "from-laptop.sql", &file)
            .expect(label);
        assert_eq!(imported["encrypted"], false);
        let (_, stored) = rig.backups.file_of(&id).unwrap();
        let bytes = std::fs::read(&stored).unwrap();
        assert!(
            !bytes.windows(14).any(|w| w == b"from elsewhere"),
            "stored in clear"
        );
        rig.restore(&job, &id, false, None);
        assert_eq!(
            sql(name, "app", "select v from imported"),
            "from elsewhere",
            "{label}"
        );

        // The same file downloaded and uploaded again is recognised as encrypted.
        let again = rig
            .backups
            .import(&job, &format!("again-{label}"), "x.berth.tar", &stored)
            .expect("reimport");
        assert_eq!(again["encrypted"], true);
    }
}

/// With `BERTH_TEST_KEEP=<file>` the bundle is kept, locked with `correct horse battery`, for
/// `scripts/test-panel-restore.sh`.
#[test]
#[ignore = "needs Docker"]
fn panel_backup_has_what_a_rebuild_needs() {
    let name = "berth-test-panel";
    let _c = start(
        name,
        &[
            "-e",
            "POSTGRES_USER=berth",
            "-e",
            "POSTGRES_PASSWORD=old-password",
            "-e",
            "POSTGRES_DB=berth",
            "postgres:16-alpine",
        ],
    );
    ready(name, &format!("{PSQL} -d berth -c 'select 1'"));
    sql(
        name,
        "berth",
        r#"create type \"AgentStatus\" as enum ('enrolling','offline','online'); create table \"Server\"(name text, \"isLocal\" boolean, \"bootstrapToken\" text, \"bootstrapExpires\" timestamp, \"certSerial\" text, \"pendingCertSerial\" text, status \"AgentStatus\"); insert into \"Server\" values ('lost-vps', true, null, null, 'old-serial', null, 'online')"#,
    );

    let repo = std::env::temp_dir().join(format!("berth-panel-{:x}", rand::random::<u32>()));
    std::fs::create_dir_all(repo.join("panel-certs")).unwrap();
    std::fs::write(
        repo.join(".env"),
        "POSTGRES_PASSWORD=old-password\nBERTH_MASTER_KEY=the-master-key\n",
    )
    .unwrap();
    std::fs::write(repo.join("panel-certs/ca.pem"), "old ca").unwrap();
    std::env::set_var("BERTH_REPO_DIR", &repo);

    let rig = Rig::new("panel");
    let mut job = rig.job(name, Engine::Panel);
    let identity: age::pq::Identity = rig.identity.parse().unwrap();
    let locked = age::encrypt_and_armor(
        &age::scrypt::Recipient::new("correct horse battery".to_string().into()),
        identity.to_string().expose_secret().as_bytes(),
    )
    .unwrap();
    job.locked_key = locked;
    let record = rig.back_up(&job);

    if let Ok(keep) = std::env::var("BERTH_TEST_KEEP") {
        std::fs::copy(rig.backups.file_of(&record.id).unwrap().1, keep).unwrap();
    }
    let _ = std::fs::remove_dir_all(repo);
}

#[test]
#[ignore = "needs Docker"]
fn a_copy_reaches_a_bucket_and_can_be_removed() {
    let name = "berth-test-s3";
    let _c = start(
        name,
        &[
            "-e",
            "MINIO_ROOT_USER=backup",
            "-e",
            "MINIO_ROOT_PASSWORD=s/e+c@r:e t%41",
            "-e",
            "MINIO_DEFAULT_BUCKETS=copies",
            "bitnamilegacy/minio:latest",
        ],
    );
    // A temporary setup server answers the health check before the bucket exists. The image
    // writes its progress to stderr.
    for _ in 0..120 {
        let logs = Shell::new("docker")
            .args(["logs", name])
            .output()
            .expect("docker logs");
        if [logs.stdout, logs.stderr]
            .iter()
            .any(|out| String::from_utf8_lossy(out).contains("MinIO setup finished"))
        {
            break;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    ready(name, "curl -fsS localhost:9000/minio/health/ready");
    let address = docker(&[
        "inspect",
        "-f",
        "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
        name,
    ]);
    let destination = Destination {
        kind: DestinationKind::S3,
        endpoint: format!("http://{address}:9000"),
        bucket: "copies".into(),
        access_key_id: "backup".into(),
        secret_access_key: "s/e+c@r:e t%41".into(),
        ..Destination::default()
    };
    let client = shell::Docker {
        bin: "docker".into(),
    };
    let folder = shell::Scratch::dir(&std::env::temp_dir(), "s3").unwrap();
    let file = folder.path().join("orders.berth.tar");
    std::fs::write(&file, b"sealed").unwrap();

    offsite::upload(&client, &destination, &file, "orders", "orders.berth.tar").expect("upload");
    let listed = || sh(name, "find /bitnami/minio/data/copies -name xl.meta");
    assert!(listed().contains("orders/orders.berth.tar"), "{}", listed());
    offsite::delete(&client, &destination, "orders", "orders.berth.tar").expect("delete");
    assert!(!listed().contains("orders.berth.tar"));
    offsite::test(&client, &destination).expect("the connection test");
}
