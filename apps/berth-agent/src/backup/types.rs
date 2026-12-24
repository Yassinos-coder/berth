//! What the panel and the agent say to each other about backups. Mirrors `@berth/protocol`.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Postgres,
    Mysql,
    Mariadb,
    Mongo,
    Redis,
    /// Every file in the service's volumes.
    Volume,
    /// Berth's own database, settings and certificates.
    Panel,
}

/// How the bytes inside a backup are laid out, which decides how they are restored.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    /// What the engine's own dump tool writes here: SQL, a mongo archive, an RDB or a tar.
    #[default]
    Native,
    /// `pg_dump -Fc`, as people upload from elsewhere.
    Custom,
    /// A physical Postgres copy, the starting point of a point-in-time restore.
    Basebackup,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Trigger {
    Manual,
    Schedule,
    /// Taken on its own just before a restore overwrites data.
    Safety,
    Base,
    Import,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Running,
    Success,
    Failed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Every {
    Hourly,
    Daily,
    Weekly,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub every: Every,
    #[serde(default)]
    pub hour: u32,
    #[serde(default)]
    pub minute: u32,
    /// 0 is Sunday.
    #[serde(default)]
    pub weekday: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Keep {
    pub daily: u32,
    pub weekly: u32,
    pub monthly: u32,
}

#[derive(Default, Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Destination {
    pub id: String,
    pub name: String,
    pub kind: DestinationKind,
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub private_key: String,
    /// The `known_hosts` line accepted when the destination was added.
    #[serde(default)]
    pub host_key: String,
    #[serde(default)]
    pub endpoint: String,
    #[serde(default)]
    pub bucket: String,
    #[serde(default)]
    pub access_key_id: String,
    #[serde(default)]
    pub secret_access_key: String,
}

#[derive(Default, Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DestinationKind {
    #[default]
    Sftp,
    S3,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub policy_id: String,
    pub service_id: String,
    pub service_name: String,
    pub engine: Engine,
    #[serde(default)]
    pub port: u16,
    pub container_name: String,
    #[serde(default)]
    pub schedule: Option<Schedule>,
    pub keep: Keep,
    #[serde(default)]
    pub verify: bool,
    #[serde(default)]
    pub continuous: bool,
    /// The age public key backups are encrypted to.
    pub recipient: String,
    /// The matching private key, locked with the backup password. It travels inside every file.
    pub locked_key: String,
    #[serde(default)]
    pub destinations: Vec<Destination>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Copy_ {
    pub destination_id: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub policy_id: Option<String>,
    pub service_id: String,
    pub service_name: String,
    pub engine: Engine,
    #[serde(default)]
    pub format: Format,
    pub trigger: Trigger,
    pub status: Status,
    pub started_at: String,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub finished_at: Option<String>,
    #[serde(default)]
    pub size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub sha256: Option<String>,
    /// None when no restore test was asked for.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub verified: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub error: Option<String>,
    #[serde(default)]
    pub copies: Vec<Copy_>,
    pub file_name: String,
    pub locked_key: String,
}

/// Where a restore goes.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreTarget {
    pub service_id: String,
    pub service_name: String,
    pub container_name: String,
    pub engine: Engine,
    #[serde(default)]
    pub port: u16,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
pub enum Query {
    /// The databases and their tables (or collections, or the key space).
    Tables {
        #[serde(default)]
        database: String,
    },
    Rows {
        #[serde(default)]
        database: String,
        #[serde(default)]
        schema: String,
        table: String,
        #[serde(default)]
        offset: u64,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Command {
    Plan {
        jobs: Vec<Job>,
    },
    Run {
        job: Box<Job>,
        backup_id: String,
    },
    Restore {
        backup_id: String,
        /// The unlocked private key. Held in memory for this restore only.
        identity: String,
        target: RestoreTarget,
        /// Settings for the safety backup taken first.
        safety: Box<Option<Job>>,
        /// RFC 3339; restores the database as it was then, from continuous backup.
        #[serde(default)]
        point_in_time: Option<String>,
    },
    Delete {
        backup_id: String,
    },
    Send {
        backup_id: String,
        ticket: String,
    },
    Receive {
        ticket: String,
        backup_id: String,
        /// Used when the upload is not already a Berth backup file.
        job: Box<Job>,
        file_name: String,
    },
    TestDestination {
        destination: Box<Destination>,
    },
    Query {
        container_name: String,
        engine: Engine,
        #[serde(default)]
        port: u16,
        query: Query,
    },
}
