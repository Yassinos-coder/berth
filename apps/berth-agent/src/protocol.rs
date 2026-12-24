use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 2;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceSpec {
    pub id: String,
    pub name: String,
    pub server_id: String,
    pub source: ServiceSource,
    pub env: Vec<EnvVar>,
    pub ports: Vec<PortMapping>,
    pub volumes: Vec<VolumeMount>,
    #[serde(default)]
    pub command: Vec<String>,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub resources: ResourceLimits,
    pub health_check: Option<HealthCheck>,
    pub restart_policy: RestartPolicy,
    pub replicas: u32,
    #[serde(default)]
    pub replica_policy: Option<ReplicaPolicy>,
    #[serde(rename = "deployStrategy", default)]
    pub deploy_strategy: DeployStrategy,
    /// Seconds a stopped or replaced container gets to finish its work (a call in progress, a queue job)
    /// before it is killed. 0 keeps the default: replaced containers are removed at once.
    #[serde(rename = "stopGracePeriodSeconds", default)]
    pub stop_grace_period_seconds: u32,
    #[serde(rename = "templateKind")]
    pub template_kind: Option<String>,
    #[serde(default)]
    pub registry_auth: Option<RegistryAuth>,
    #[serde(default)]
    pub target_platform: Option<String>,
    #[serde(default)]
    pub release_command: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplicaPolicy {
    pub min_replicas: u32,
    pub max_replicas: u32,
    pub target_cpu_pct: u32,
    pub target_memory_pct: u32,
    pub strategy: ReplicaStrategy,
    pub cooldown_seconds: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReplicaStrategy {
    Manual,
    Cpu,
    Memory,
    Balanced,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryAuth {
    pub server: String,
    pub username: String,
    pub password: String,
}

impl ServiceSpec {
    /// The git revision this spec asks for, if it builds from git at a known commit.
    pub fn revision(&self) -> Option<String> {
        match &self.source {
            ServiceSource::Git { build, .. } => build.revision.clone(),
            ServiceSource::Image { .. } => None,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ServiceSource {
    Image {
        image: String,
        tag: String,
    },
    Git {
        repo: String,
        branch: String,
        build: BuildConfig,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildConfig {
    pub builder: BuilderKind,
    pub dockerfile_path: Option<String>,
    // BTreeMap, not HashMap: this field feeds spec_hash() below, and
    // HashMap's per-instance randomized iteration order would make the
    // serialized (and therefore hashed) byte sequence differ across
    // deserializations of the *same* build args -- making a service with
    // 2+ VITE_ vars rebuild on every single reconcile forever, spec
    // unchanged or not.
    pub build_args: Option<std::collections::BTreeMap<String, String>>,
    pub root_directory: Option<String>,
    pub build_command: Option<String>,
    pub start_command: Option<String>,
    pub revision: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub pinned: bool,
}

fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BuilderKind {
    Auto,
    Railpack,
    Nixpacks,
    Dockerfile,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceLimits {
    pub cpu_cores: f64,
    pub memory_mb: u64,
    pub cpu_shares: Option<i64>,
    pub pids_limit: Option<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortMapping {
    pub container_port: u16,
    pub domain: Option<String>,
    pub public: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeMount {
    pub name: String,
    pub mount_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_gb: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeUsageEntry {
    pub name: String,
    pub used_mb: u64,
    pub total_mb: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EdgeStatEntry {
    pub domain: String,
    pub requests: u64,
    pub status_4xx: u64,
    pub status_5xx: u64,
    pub p95_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvVar {
    pub key: String,
    pub value: String,
    pub is_secret: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheck {
    pub path: Option<String>,
    pub port: Option<u16>,
    pub interval_seconds: u64,
    pub timeout_seconds: u64,
    pub retries: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DeployStrategy {
    #[default]
    Rolling,
    Recreate,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum RestartPolicy {
    #[serde(rename = "no")]
    No,
    #[serde(rename = "on-failure")]
    OnFailure,
    #[serde(rename = "always")]
    Always,
    #[serde(rename = "unless-stopped")]
    UnlessStopped,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ServiceState {
    Building,
    Starting,
    Running,
    Unhealthy,
    Stopped,
    Crashed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSpecs {
    pub hostname: String,
    pub cpu_cores: u32,
    pub memory_mb: u64,
    pub disk_gb: u64,
    pub os: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FailedApply {
    pub service_id: String,
    pub reason: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyRoute {
    pub domain: String,
    // Always normalized by the panel: "/" (no restriction) or a leading-slash,
    // no-trailing-slash prefix like "/api".
    pub path: String,
    pub service_id: String,
    pub target_port: u16,
    pub tls: bool,
    pub force_https: bool,
    // Set on every request forwarded to the service, replacing what the client sent.
    #[serde(default)]
    pub request_headers: std::collections::BTreeMap<String, String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PanelRoute {
    pub domain: String,
}

/// The panel's own addresses the edge answers on, apart from the application routes.
#[derive(Clone, Debug, Default)]
pub struct PanelSites {
    pub panel: Option<PanelRoute>,
    pub status_domains: Vec<String>,
}

impl PanelSites {
    pub fn is_empty(&self) -> bool {
        self.panel.is_none() && self.status_domains.is_empty()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum PanelToAgent {
    Reconcile {
        services: Vec<ServiceSpec>,
        #[serde(default)]
        proxies: Vec<ProxyRoute>,
        #[serde(default)]
        panel: Option<PanelRoute>,
        /// Domains that serve only a public status page.
        #[serde(rename = "statusDomains", default)]
        status_domains: Vec<String>,
        #[serde(rename = "forceServiceIds", default)]
        force_service_ids: Vec<String>,
        #[serde(rename = "correlationId", default)]
        correlation_id: Option<String>,
    },
    RemoveService {
        #[serde(rename = "serviceId")]
        service_id: String,
    },
    StreamLogs {
        #[serde(rename = "serviceId")]
        service_id: String,
        follow: bool,
    },
    GetMetrics {
        #[serde(rename = "serviceId")]
        service_id: Option<String>,
    },
    SelfUpdate,
    RenewCertificate,
    CertificateIssued {
        #[serde(rename = "certPem")]
        cert_pem: String,
    },
    RunBackup {
        #[serde(rename = "serviceId")]
        service_id: String,
        #[serde(rename = "backupId")]
        backup_id: String,
        #[serde(rename = "containerName")]
        container_name: String,
        #[serde(rename = "dumpCommand")]
        dump_command: String,
        target: BackupTarget,
        #[serde(rename = "objectKey")]
        object_key: String,
    },
    RunRestore {
        #[serde(rename = "serviceId")]
        service_id: String,
        #[serde(rename = "containerName")]
        container_name: String,
        #[serde(rename = "restoreCommand")]
        restore_command: String,
        target: BackupTarget,
        #[serde(rename = "objectKey")]
        object_key: String,
    },
    ExecStart {
        #[serde(rename = "sessionId")]
        session_id: String,
        #[serde(rename = "containerName")]
        container_name: String,
    },
    ExecInput {
        #[serde(rename = "sessionId")]
        session_id: String,
        data: String,
    },
    ExecStop {
        #[serde(rename = "sessionId")]
        session_id: String,
    },
    ExecResize {
        #[serde(rename = "sessionId")]
        session_id: String,
        cols: u16,
        rows: u16,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupTarget {
    pub endpoint: String,
    pub bucket: String,
    #[serde(default)]
    pub region: Option<String>,
    pub access_key_id: String,
    pub secret_access_key: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum AgentToPanel {
    CertificateRenewal {
        csr: String,
    },
    Enrolled {
        #[serde(rename = "agentId")]
        agent_id: String,
        #[serde(rename = "serverSpecs")]
        server_specs: ServerSpecs,
    },
    ServiceStatus {
        #[serde(rename = "serviceId")]
        service_id: String,
        state: ServiceState,
        #[serde(rename = "containerId")]
        container_id: Option<String>,
        deployed: bool,
        /// The git revision the reconcile applied, so the panel settles the
        /// deployment for that commit rather than whichever one is newest.
        #[serde(skip_serializing_if = "Option::is_none")]
        revision: Option<String>,
    },
    BuildProgress {
        #[serde(rename = "serviceId")]
        service_id: String,
        stage: String,
        #[serde(rename = "logChunk")]
        log_chunk: String,
    },
    LogChunk {
        #[serde(rename = "serviceId")]
        service_id: String,
        line: String,
        ts: i64,
    },
    Metrics {
        #[serde(rename = "serviceId")]
        service_id: String,
        #[serde(rename = "cpuPct")]
        cpu_pct: f64,
        #[serde(rename = "memMb")]
        mem_mb: f64,
        #[serde(rename = "netRxMb")]
        net_rx_mb: f64,
        #[serde(rename = "netTxMb")]
        net_tx_mb: f64,
    },
    VolumeUsage {
        volumes: Vec<VolumeUsageEntry>,
    },
    EdgeStats {
        entries: Vec<EdgeStatEntry>,
    },
    HostUsage {
        #[serde(rename = "diskUsedGb")]
        disk_used_gb: f64,
        #[serde(rename = "diskTotalGb")]
        disk_total_gb: f64,
    },
    ReconcileResult {
        applied: Vec<String>,
        failed: Vec<FailedApply>,
        /// Service id -> git revision this reconcile worked from.
        #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
        revisions: std::collections::BTreeMap<String, String>,
    },
    BackupResult {
        #[serde(rename = "backupId")]
        backup_id: String,
        success: bool,
        #[serde(rename = "sizeBytes")]
        size_bytes: Option<u64>,
        error: Option<String>,
    },
    RestoreResult {
        #[serde(rename = "serviceId")]
        service_id: String,
        success: bool,
        error: Option<String>,
    },
    ExecOutput {
        #[serde(rename = "sessionId")]
        session_id: String,
        data: String,
    },
    ExecExit {
        #[serde(rename = "sessionId")]
        session_id: String,
        #[serde(rename = "exitCode")]
        exit_code: Option<i32>,
    },
}

#[cfg(test)]
mod protocol_version_tests {
    use super::PROTOCOL_VERSION;

    #[test]
    fn matches_the_typescript_protocol_package() {
        let source = include_str!("../../../packages/protocol/src/index.ts");
        let declared = source
            .lines()
            .find_map(|line| line.strip_prefix("export const PROTOCOL_VERSION = "))
            .and_then(|rest| rest.trim_end_matches(';').trim().parse::<u32>().ok())
            .expect("PROTOCOL_VERSION declared in packages/protocol");
        assert_eq!(declared, PROTOCOL_VERSION);
    }
}
