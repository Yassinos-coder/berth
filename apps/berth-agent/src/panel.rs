use std::time::Duration;

use futures_util::stream::{SplitSink, SplitStream};
use futures_util::{SinkExt, StreamExt};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::{
    connect_async_tls_with_config, tungstenite::Message, Connector, MaybeTlsStream,
    WebSocketStream,
};

use crate::backup;
use crate::config::AgentConfig;
use crate::docker::{redact_credentials, AgentResult, DockerReconciler};
use crate::enroll;
use crate::exec::ExecManager;
use crate::host::collect_server_specs;
use crate::protocol::{AgentToPanel, FailedApply, PanelToAgent, ServiceState};
use crate::telemetry::Telemetry;
use crate::tls;

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;
type WsSink = SplitSink<Socket, Message>;
type WsStream = SplitStream<Socket>;

const MAX_MESSAGE_BYTES: usize = 1 << 20;
const INITIAL_BACKOFF: Duration = Duration::from_secs(1);
const MAX_BACKOFF: Duration = Duration::from_secs(60);

pub async fn run(config: AgentConfig) -> AgentResult<()> {
    tls::install_crypto_provider();

    let base = config
        .panel_url
        .clone()
        .ok_or("BERTH_PANEL_URL is required for `berth-agent run`")?;

    let reconciler = DockerReconciler::new(config.docker_bin.clone());
    let shutdown = shutdown_signal();
    tokio::pin!(shutdown);
    let mut backoff = INITIAL_BACKOFF;

    loop {
        tokio::select! {
            _ = &mut shutdown => {
                eprintln!("[berth-agent] shutdown signal received");
                return Ok(());
            }
            result = session_cycle(&base, &config, &reconciler) => {
                match result {
                    Ok(()) => backoff = INITIAL_BACKOFF,
                    Err(error) => eprintln!("[berth-agent] session ended: {error}"),
                }
            }
        }

        let jitter = Duration::from_millis(rand::random::<u64>() % 1_000);
        tokio::select! {
            _ = &mut shutdown => return Ok(()),
            _ = tokio::time::sleep(backoff + jitter) => {}
        }
        backoff = (backoff * 2).min(MAX_BACKOFF);
    }
}

async fn session_cycle(
    base: &str,
    config: &AgentConfig,
    reconciler: &DockerReconciler,
) -> AgentResult<()> {
    if !enroll::is_enrolled(config) {
        eprintln!("[berth-agent] no client certificate — enrolling with the panel");
        enroll::enroll(config).await?;
        eprintln!("[berth-agent] enrolled successfully");
    }
    connect_and_serve(base, config, reconciler).await
}

async fn connect_and_serve(
    base: &str,
    config: &AgentConfig,
    reconciler: &DockerReconciler,
) -> AgentResult<()> {
    let connector = Connector::Rustls(tls::mtls_config(
        &config.ca_cert_path,
        &config.client_cert_path,
        &config.client_key_path,
    )?);
    let url = format!(
        "{}/agent?protocol={}",
        base.trim_end_matches('/'),
        crate::protocol::PROTOCOL_VERSION
    );

    let ws_config = WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES));

    let (socket, _) =
        connect_async_tls_with_config(url, Some(ws_config), false, Some(connector)).await?;
    let (mut sink, mut stream) = socket.split();

    let enrolled = AgentToPanel::Enrolled {
        agent_id: config.agent_id.clone(),
        server_specs: collect_server_specs(),
    };
    send_json(&mut sink, &enrolled).await?;

    let (tx, mut rx) = mpsc::channel::<AgentToPanel>(1024);
    let telemetry = Telemetry::new(config.docker_bin.clone(), tx.clone());
    telemetry.start_metrics();
    telemetry.start_crash_watch();
    telemetry.start_host_usage();
    telemetry.start_volume_usage();
    telemetry.start_edge_stats();
    let exec_manager = ExecManager::new(config.docker_bin.clone(), tx);

    loop {
        tokio::select! {
            inbound = stream.next() => {
                let Some(message) = inbound else { break };
                let message = match message {
                    Ok(message) => message,
                    Err(error) => {
                        eprintln!("[berth-agent] websocket error: {error}");
                        break;
                    }
                };
                if !message.is_text() {
                    continue;
                }
                let text = match message.to_text() {
                    Ok(text) => text,
                    Err(_) => continue,
                };
                let inbound = match serde_json::from_str::<PanelToAgent>(text) {
                    Ok(inbound) => inbound,
                    Err(error) => {
                        eprintln!("[berth-agent] ignoring malformed message: {error}");
                        continue;
                    }
                };
                let mut queue = vec![inbound];
                while !queue.is_empty() {
                    let next = queue.remove(0);
                    if let Err(error) = handle_message(
                        next,
                        config,
                        reconciler,
                        &mut sink,
                        &mut stream,
                        &mut rx,
                        &mut queue,
                        &telemetry,
                        &exec_manager,
                    )
                    .await
                    {
                        eprintln!("[berth-agent] handler error (continuing): {error}");
                    }
                }
            }
            Some(outbound) = rx.recv() => {
                if let Err(error) = send_json(&mut sink, &outbound).await {
                    eprintln!("[berth-agent] telemetry send failed: {error}");
                    break;
                }
            }
        }
    }

    Ok(())
}

#[allow(clippy::too_many_arguments)]
async fn handle_message(
    inbound: PanelToAgent,
    config: &AgentConfig,
    reconciler: &DockerReconciler,
    sink: &mut WsSink,
    stream: &mut WsStream,
    outbound: &mut mpsc::Receiver<AgentToPanel>,
    deferred: &mut Vec<PanelToAgent>,
    telemetry: &Telemetry,
    exec_manager: &ExecManager,
) -> AgentResult<()> {
    match inbound {
        PanelToAgent::Reconcile {
            services,
            proxies,
            panel,
            force_service_ids,
            correlation_id,
        } => {
            eprintln!(
                "[berth-agent] reconcile requested ({} services){}",
                services.len(),
                correlation_id
                    .as_deref()
                    .map(|id| format!(" [request {id}]"))
                    .unwrap_or_default()
            );
            // Captured before the reconcile runs: the panel can change a
            // service's commit meanwhile, and must hear which one this run built.
            let revisions: std::collections::BTreeMap<String, String> = services
                .iter()
                .filter_map(|spec| spec.revision().map(|revision| (spec.id.clone(), revision)))
                .collect();
            let (log_tx, mut log_rx) = mpsc::unbounded_channel::<(String, String)>();
            let reconcile = reconciler.reconcile(
                &services,
                &proxies,
                panel.as_ref(),
                &force_service_ids,
                Some(&log_tx),
            );
            tokio::pin!(reconcile);
            let outcome = loop {
                tokio::select! {
                    result = &mut reconcile => break result,
                    Some((service_id, log_chunk)) = log_rx.recv() => {
                        send_build_progress(sink, service_id, log_chunk).await?;
                    }
                    Some(message) = outbound.recv() => {
                        send_json(sink, &message).await?;
                    }
                    frame = stream.next() => {
                        match frame {
                            Some(Ok(message)) => {
                                if let Ok(text) = message.to_text() {
                                    if let Ok(panel_message) = serde_json::from_str::<PanelToAgent>(text) {
                                        deferred.push(panel_message);
                                    }
                                }
                                sink.flush().await?;
                            }
                            Some(Err(error)) => return Err(error.into()),
                            None => return Err("panel closed the connection during a reconcile".into()),
                        }
                    }
                }
            };
            while let Ok((service_id, log_chunk)) = log_rx.try_recv() {
                send_build_progress(sink, service_id, log_chunk).await?;
            }

            let outcome = match outcome {
                Ok(outcome) => outcome,
                Err(error) => {
                    let reason = redact_credentials(&error.to_string());
                    let failed = services
                        .iter()
                        .map(|service| FailedApply {
                            service_id: service.id.clone(),
                            reason: reason.clone(),
                        })
                        .collect();
                    let result = AgentToPanel::ReconcileResult {
                        applied: Vec::new(),
                        failed,
                        revisions: revisions.clone(),
                    };
                    send_json(sink, &result).await?;
                    return Err(error);
                }
            };

            let running: Vec<String> = outcome
                .statuses
                .iter()
                .filter(|status| matches!(status.state, ServiceState::Running))
                .map(|status| status.service_id.clone())
                .collect();
            telemetry.sync_logs(&running);

            for status in outcome.statuses {
                let revision = revisions.get(&status.service_id).cloned();
                let event = AgentToPanel::ServiceStatus {
                    service_id: status.service_id,
                    state: status.state,
                    container_id: status.container_id,
                    deployed: status.deployed,
                    revision,
                };
                send_json(sink, &event).await?;
            }

            let result = AgentToPanel::ReconcileResult {
                applied: outcome.applied,
                failed: outcome.failed,
                revisions,
            };
            send_json(sink, &result).await?;
        }
        PanelToAgent::RemoveService { service_id } => {
            let removed = reconciler.remove_service(&service_id).await?;
            if removed {
                let event = AgentToPanel::ServiceStatus {
                    service_id,
                    state: ServiceState::Stopped,
                    container_id: None,
                    deployed: false,
                    revision: None,
                };
                send_json(sink, &event).await?;
            }
        }
        PanelToAgent::StreamLogs { service_id, .. } => {
            eprintln!("[berth-agent] log streaming not implemented for {service_id}");
        }
        PanelToAgent::GetMetrics { service_id } => {
            eprintln!("[berth-agent] metrics not implemented: {service_id:?}");
        }
        PanelToAgent::SelfUpdate => {
            launch_self_update();
        }
        PanelToAgent::RenewCertificate => {
            let csr = enroll::prepare_renewal(config).await?;
            send_json(sink, &AgentToPanel::CertificateRenewal { csr }).await?;
        }
        PanelToAgent::CertificateIssued { cert_pem } => {
            enroll::install_renewed_certificate(config, &cert_pem)?;
            eprintln!("[berth-agent] client certificate renewed; it is used from the next reconnect");
        }
        PanelToAgent::RunBackup {
            backup_id,
            container_name,
            dump_command,
            target,
            object_key,
            ..
        } => {
            let result =
                backup::run_backup(reconciler.docker_bin(), &container_name, &dump_command, &target, &object_key)
                    .await;
            let event = match result {
                Ok(size_bytes) => AgentToPanel::BackupResult {
                    backup_id,
                    success: true,
                    size_bytes: Some(size_bytes),
                    error: None,
                },
                Err(error) => AgentToPanel::BackupResult {
                    backup_id,
                    success: false,
                    size_bytes: None,
                    error: Some(error.to_string()),
                },
            };
            send_json(sink, &event).await?;
        }
        PanelToAgent::RunRestore {
            service_id,
            container_name,
            restore_command,
            target,
            object_key,
        } => {
            let result = backup::run_restore(
                reconciler.docker_bin(),
                &container_name,
                &restore_command,
                &target,
                &object_key,
            )
            .await;
            let event = match result {
                Ok(()) => AgentToPanel::RestoreResult {
                    service_id,
                    success: true,
                    error: None,
                },
                Err(error) => AgentToPanel::RestoreResult {
                    service_id,
                    success: false,
                    error: Some(error.to_string()),
                },
            };
            send_json(sink, &event).await?;
        }
        PanelToAgent::ExecStart {
            session_id,
            container_name,
        } => {
            exec_manager.start(session_id, container_name).await;
        }
        PanelToAgent::ExecInput { session_id, data } => {
            exec_manager.input(&session_id, &data).await;
        }
        PanelToAgent::ExecStop { session_id } => {
            exec_manager.stop(&session_id).await;
        }
        PanelToAgent::ExecResize { session_id, cols, rows } => {
            exec_manager.resize(&session_id, cols, rows).await;
        }
    }

    Ok(())
}

fn launch_self_update() {
    let repo_dir = std::env::var("BERTH_REPO_DIR")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "/opt/berth".to_string());
    let script = format!("{}/scripts/self-update.sh", repo_dir.trim_end_matches('/'));
    eprintln!("[berth-agent] self-update requested — launching {script}");

    // Run in a separate systemd scope so it survives `systemctl restart berth-agent`
    // (the agent's own cgroup is torn down on restart).
    let result = std::process::Command::new("systemd-run")
        .args([
            "--collect",
            "--unit=berth-self-update",
            &format!("--setenv=BERTH_REPO_DIR={repo_dir}"),
            "bash",
            &script,
        ])
        .spawn();

    if let Err(error) = result {
        eprintln!("[berth-agent] failed to launch self-update: {error}");
    }
}

async fn send_build_progress(
    sink: &mut WsSink,
    service_id: String,
    log_chunk: String,
) -> AgentResult<()> {
    let event = AgentToPanel::BuildProgress {
        service_id,
        stage: "build".to_string(),
        log_chunk,
    };
    send_json(sink, &event).await
}

async fn send_json(sink: &mut WsSink, message: &AgentToPanel) -> AgentResult<()> {
    let payload = serde_json::to_string(message)?;
    sink.send(Message::Text(payload.into())).await?;
    Ok(())
}

async fn shutdown_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut term = match signal(SignalKind::terminate()) {
            Ok(term) => term,
            Err(_) => return std::future::pending::<()>().await,
        };
        let mut interrupt = match signal(SignalKind::interrupt()) {
            Ok(interrupt) => interrupt,
            Err(_) => return std::future::pending::<()>().await,
        };
        tokio::select! {
            _ = term.recv() => {}
            _ = interrupt.recv() => {}
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
