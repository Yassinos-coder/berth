//! Turns each pushed desired state into one job per service, so a long build
//! only ever delays the service being built.

use std::collections::{BTreeMap, HashSet};
use std::sync::Arc;

use tokio::sync::{mpsc, Mutex};

use crate::docker::{redact_credentials, DockerReconciler};
use crate::lanes::Lanes;
use crate::protocol::{
    AgentToPanel, FailedApply, PanelRoute, ProxyRoute, ServiceSpec, ServiceState,
};

enum Job {
    Apply { spec: Box<ServiceSpec>, force: bool },
    Remove,
}

/// What concerns the whole server rather than one service. Held while touching
/// the proxy or SFTP gateway, which every service shares.
#[derive(Default)]
struct HostState {
    services: Vec<ServiceSpec>,
}

pub struct ReconcileQueue {
    reconciler: DockerReconciler,
    lanes: Lanes<Job>,
    host: Arc<Mutex<HostState>>,
    events: mpsc::UnboundedSender<AgentToPanel>,
}

impl ReconcileQueue {
    /// Everything the panel needs to hear arrives on `events`, which outlives
    /// a panel connection so a reconnect does not lose a finished build.
    pub fn new(reconciler: DockerReconciler, events: mpsc::UnboundedSender<AgentToPanel>) -> Self {
        let host = Arc::new(Mutex::new(HostState::default()));
        let lanes = {
            let (reconciler, host, events) = (reconciler.clone(), host.clone(), events.clone());
            Lanes::new(move |service_id, job| {
                run_job(
                    reconciler.clone(),
                    host.clone(),
                    events.clone(),
                    service_id,
                    job,
                )
            })
        };
        Self {
            reconciler,
            lanes,
            host,
            events,
        }
    }

    pub async fn submit(
        &self,
        services: Vec<ServiceSpec>,
        proxies: Vec<ProxyRoute>,
        panel: Option<PanelRoute>,
        force_service_ids: Vec<String>,
    ) {
        let desired: HashSet<String> = services.iter().map(|spec| spec.id.clone()).collect();
        let prepared = {
            let mut host = self.host.lock().await;
            host.services = services.clone();
            let prepared = self
                .reconciler
                .prepare_host(&proxies, panel.as_ref(), &self.lanes.busy_keys())
                .await;
            if let Err(error) = self.reconciler.ensure_sftpgo(&services).await {
                eprintln!("[berth-agent] sftpgo reconcile failed: {error}");
            }
            prepared
        };

        let orphaned = match prepared {
            Ok(managed) => managed,
            Err(error) => {
                self.report_all_failed(&services, &redact_credentials(&error.to_string()));
                return;
            }
        };

        let removed: HashSet<String> = orphaned
            .into_iter()
            .chain(self.lanes.busy_keys())
            .filter(|service_id| !desired.contains(service_id))
            .collect();
        for service_id in removed {
            self.remove(&service_id);
        }

        for spec in services {
            let service_id = spec.id.clone();
            let force = force_service_ids.contains(&service_id);
            let job = Job::Apply {
                spec: Box::new(spec),
                force,
            };
            self.lanes.submit(&service_id, job, newest_job);
        }
    }

    pub fn remove(&self, service_id: &str) {
        self.lanes.submit(service_id, Job::Remove, newest_job);
    }

    /// Resolves once every queued service is done.
    pub async fn idle(&self) {
        self.lanes.idle().await;
    }

    fn report_all_failed(&self, services: &[ServiceSpec], reason: &str) {
        let failed = services
            .iter()
            .map(|service| FailedApply {
                service_id: service.id.clone(),
                reason: reason.to_string(),
            })
            .collect();
        let _ = self.events.send(AgentToPanel::ReconcileResult {
            applied: Vec::new(),
            failed,
            revisions: revisions_of(services),
        });
    }
}

/// The newer state wins, but a clean rebuild someone asked for is not lost.
fn newest_job(older: Job, newer: Job) -> Job {
    match (older, newer) {
        (Job::Apply { force: earlier, .. }, Job::Apply { spec, force }) => Job::Apply {
            spec,
            force: force || earlier,
        },
        (_, newer) => newer,
    }
}

fn revisions_of(services: &[ServiceSpec]) -> BTreeMap<String, String> {
    services
        .iter()
        .filter_map(|spec| spec.revision().map(|revision| (spec.id.clone(), revision)))
        .collect()
}

async fn run_job(
    reconciler: DockerReconciler,
    host: Arc<Mutex<HostState>>,
    events: mpsc::UnboundedSender<AgentToPanel>,
    service_id: String,
    job: Job,
) {
    let (spec, force) = match job {
        Job::Apply { spec, force } => (spec, force),
        Job::Remove => {
            match reconciler.remove_service(&service_id).await {
                Ok(true) => {
                    let _ = events.send(AgentToPanel::ServiceStatus {
                        service_id,
                        state: ServiceState::Stopped,
                        container_id: None,
                        deployed: false,
                        revision: None,
                    });
                }
                Ok(false) => {}
                Err(error) => eprintln!("[berth-agent] failed to remove {service_id}: {error}"),
            }
            return;
        }
    };

    // Captured with the spec: the panel can change a service's commit while
    // this builds, and must hear which one this run built.
    let revisions = revisions_of(std::slice::from_ref(&spec));
    let (log_tx, mut log_rx) = mpsc::unbounded_channel::<(String, String)>();
    let outcome = {
        let apply = reconciler.apply_service(&spec, force, Some(&log_tx));
        tokio::pin!(apply);
        loop {
            tokio::select! {
                outcome = &mut apply => break outcome,
                Some((service_id, log_chunk)) = log_rx.recv() => {
                    send_build_progress(&events, service_id, log_chunk);
                }
            }
        }
    };
    while let Ok((service_id, log_chunk)) = log_rx.try_recv() {
        send_build_progress(&events, service_id, log_chunk);
    }

    for status in outcome.statuses {
        let revision = revisions.get(&status.service_id).cloned();
        let _ = events.send(AgentToPanel::ServiceStatus {
            service_id: status.service_id,
            state: status.state,
            container_id: status.container_id,
            deployed: status.deployed,
            revision,
        });
    }
    let applied_bucket =
        spec.template_kind.as_deref() == Some("minio") && !outcome.applied.is_empty();
    let _ = events.send(AgentToPanel::ReconcileResult {
        applied: outcome.applied,
        failed: outcome.failed,
        revisions,
    });

    // A new bucket needs its container running before its SFTP user can exist.
    if applied_bucket {
        let host = host.lock().await;
        if let Err(error) = reconciler.ensure_sftpgo(&host.services).await {
            eprintln!("[berth-agent] sftpgo reconcile failed: {error}");
        }
    }
}

fn send_build_progress(
    events: &mpsc::UnboundedSender<AgentToPanel>,
    service_id: String,
    log_chunk: String,
) {
    let _ = events.send(AgentToPanel::BuildProgress {
        service_id,
        stage: "build".to_string(),
        log_chunk,
    });
}
