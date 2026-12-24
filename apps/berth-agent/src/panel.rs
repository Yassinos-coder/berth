use std::time::Duration;

use futures_util::stream::SplitSink;
use futures_util::{SinkExt, StreamExt};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::{
    connect_async_tls_with_config, tungstenite::Message, Connector, MaybeTlsStream, WebSocketStream,
};

use crate::backup::{self, types::Command as BackupCommand, Backups};
use crate::cache_cleanup;
use crate::config::AgentConfig;
use crate::docker::{AgentResult, DockerReconciler};
use crate::enroll;
use crate::exec::ExecManager;
use crate::host::collect_server_specs;
use crate::protocol::{AgentToPanel, PanelSites, PanelToAgent};
use crate::reconcile_queue::ReconcileQueue;
use crate::telemetry::Telemetry;
use crate::tls;

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;
type WsSink = SplitSink<Socket, Message>;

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
    // Both outlive a panel connection: a build keeps running through a
    // reconnect and its result is delivered afterwards.
    let (events_tx, mut events) = mpsc::unbounded_channel::<AgentToPanel>();
    let queue = ReconcileQueue::new(reconciler.clone(), events_tx.clone());
    cache_cleanup::start(reconciler.clone());
    let backups = Backups::start(
        config.docker_bin.clone(),
        std::env::var("BERTH_BACKUP_ROOT")
            .unwrap_or_else(|_| "/var/lib/berth/backups".to_string())
            .into(),
        events_tx.clone(),
    );
    let shutdown = shutdown_signal();
    tokio::pin!(shutdown);
    let mut backoff = INITIAL_BACKOFF;

    loop {
        tokio::select! {
            _ = &mut shutdown => {
                eprintln!("[berth-agent] shutdown signal received");
                return Ok(());
            }
            result = session_cycle(&base, &config, &reconciler, &queue, &backups, &events_tx, &mut events) => {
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
    queue: &ReconcileQueue,
    backups: &Backups,
    events_tx: &mpsc::UnboundedSender<AgentToPanel>,
    events: &mut mpsc::UnboundedReceiver<AgentToPanel>,
) -> AgentResult<()> {
    if !enroll::is_enrolled(config) {
        eprintln!("[berth-agent] no client certificate — enrolling with the panel");
        enroll::enroll(config).await?;
        eprintln!("[berth-agent] enrolled successfully");
    }
    connect_and_serve(base, config, reconciler, queue, backups, events_tx, events).await
}

async fn connect_and_serve(
    base: &str,
    config: &AgentConfig,
    reconciler: &DockerReconciler,
    queue: &ReconcileQueue,
    backups: &Backups,
    events_tx: &mpsc::UnboundedSender<AgentToPanel>,
    events: &mut mpsc::UnboundedReceiver<AgentToPanel>,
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
    backups.report_all();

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
                if let Err(error) = handle_message(
                    inbound,
                    config,
                    &mut sink,
                    queue,
                    backups,
                    &exec_manager,
                )
                .await
                {
                    eprintln!("[berth-agent] handler error (continuing): {error}");
                }
            }
            Some(outbound) = rx.recv() => {
                if let Err(error) = send_json(&mut sink, &outbound).await {
                    eprintln!("[berth-agent] telemetry send failed: {error}");
                    break;
                }
            }
            Some(event) = events.recv() => {
                if let Err(error) = send_json(&mut sink, &event).await {
                    eprintln!("[berth-agent] deploy report send failed: {error}");
                    // Kept for the next connection.
                    let _ = events_tx.send(event);
                    break;
                }
                if matches!(event, AgentToPanel::ReconcileResult { .. }) {
                    match reconciler.running_service_ids().await {
                        Ok(running) => telemetry.sync_logs(&running),
                        Err(error) => eprintln!("[berth-agent] log sync failed: {error}"),
                    }
                }
            }
        }
    }

    Ok(())
}

async fn handle_message(
    inbound: PanelToAgent,
    config: &AgentConfig,
    sink: &mut WsSink,
    queue: &ReconcileQueue,
    backups: &Backups,
    exec_manager: &ExecManager,
) -> AgentResult<()> {
    match inbound {
        PanelToAgent::Reconcile {
            services,
            proxies,
            panel,
            status_domains,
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
            queue
                .submit(
                    services,
                    proxies,
                    PanelSites {
                        panel,
                        status_domains,
                    },
                    force_service_ids,
                )
                .await;
        }
        PanelToAgent::RemoveService { service_id } => queue.remove(&service_id),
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
            eprintln!(
                "[berth-agent] client certificate renewed; it is used from the next reconnect"
            );
        }
        PanelToAgent::Backup {
            request_id,
            command,
        } => {
            start_backup_command(config.clone(), backups.clone(), request_id, command);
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
        PanelToAgent::ExecResize {
            session_id,
            cols,
            rows,
        } => {
            exec_manager.resize(&session_id, cols, rows).await;
        }
    }

    Ok(())
}

/// Backups run beside the connection: a long restore must not stall the heartbeat.
fn start_backup_command(
    config: AgentConfig,
    backups: Backups,
    request_id: Option<String>,
    command: BackupCommand,
) {
    tokio::spawn(async move {
        let result = match command {
            BackupCommand::Send { backup_id, ticket } => {
                send_backup(&config, &backups, &backup_id, &ticket).await
            }
            BackupCommand::Receive {
                ticket,
                backup_id,
                job,
                file_name,
            } => receive_backup(&config, &backups, &ticket, backup_id, *job, file_name).await,
            other => {
                let worker = backups.clone();
                tokio::task::spawn_blocking(move || worker.handle(other))
                    .await
                    .unwrap_or_else(|error| Err(error.to_string().into()))
            }
        };
        backups.reply(request_id, result);
    });
}

async fn send_backup(
    config: &AgentConfig,
    backups: &Backups,
    backup_id: &str,
    ticket: &str,
) -> AgentResult<serde_json::Value> {
    let base = config.panel_url.as_deref().ok_or("no panel address")?;
    let (_, path) = backups.file_of(backup_id)?;
    backup::transfer::send(base, config, ticket, &path).await?;
    Ok(serde_json::Value::Null)
}

async fn receive_backup(
    config: &AgentConfig,
    backups: &Backups,
    ticket: &str,
    backup_id: String,
    job: backup::types::Job,
    file_name: String,
) -> AgentResult<serde_json::Value> {
    let base = config.panel_url.clone().ok_or("no panel address")?;
    let work = backups.upload_path()?;
    let upload = work.path().join("upload");
    backup::transfer::receive(&base, config, ticket, &upload).await?;
    let worker = backups.clone();
    tokio::task::spawn_blocking(move || {
        let result = worker.import(&job, &backup_id, &file_name, &upload);
        drop(work);
        result
    })
    .await
    .unwrap_or_else(|error| Err(error.to_string().into()))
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
