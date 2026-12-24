#![forbid(unsafe_code)]

mod backup;
mod build_engine;
mod cache_cleanup;
mod config;
mod crash_watch;
mod docker;
mod edge_stats;
mod enroll;
mod exec;
mod host;
mod initdb;
mod lanes;
mod panel;
mod protocol;
mod railpack;
mod reconcile_queue;
mod sftpgo;
mod telemetry;
mod tls;
mod validators;
mod volumes;

use config::AgentConfig;
use docker::{AgentResult, DockerReconciler};
use host::collect_server_specs;
use protocol::{AgentToPanel, PanelSites, PanelToAgent, ProxyRoute, ServiceSpec};
use reconcile_queue::ReconcileQueue;

#[tokio::main]
async fn main() -> AgentResult<()> {
    let config = AgentConfig::from_env();
    let args: Vec<String> = std::env::args().skip(1).collect();

    match args.first().map(String::as_str) {
        None | Some("run") => panel::run(config).await,
        Some("server-specs") => {
            println!("{}", serde_json::to_string_pretty(&collect_server_specs())?);
            Ok(())
        }
        Some("reconcile-file") => {
            let Some(path) = args.get(1) else {
                return Err("usage: berth-agent reconcile-file <path-to-json>".into());
            };

            let (desired, proxies) = load_desired_state(path).await?;
            let (events_tx, mut events) = tokio::sync::mpsc::unbounded_channel();
            let queue = ReconcileQueue::new(DockerReconciler::new(config.docker_bin), events_tx);
            queue
                .submit(desired, proxies, PanelSites::default(), Vec::new())
                .await;
            queue.idle().await;

            while let Ok(event) = events.try_recv() {
                if matches!(event, AgentToPanel::ReconcileResult { .. }) {
                    println!("{}", serde_json::to_string_pretty(&event)?);
                }
            }
            Ok(())
        }
        Some("help") | Some("--help") | Some("-h") => {
            print_help();
            Ok(())
        }
        Some(other) => Err(format!("unknown command `{other}`").into()),
    }
}

async fn load_desired_state(path: &str) -> AgentResult<(Vec<ServiceSpec>, Vec<ProxyRoute>)> {
    let raw = tokio::fs::read_to_string(path).await?;

    if let Ok(message) = serde_json::from_str::<PanelToAgent>(&raw) {
        return match message {
            PanelToAgent::Reconcile {
                services, proxies, ..
            } => Ok((services, proxies)),
            _ => Err("expected a Reconcile message in the JSON file".into()),
        };
    }

    Ok((serde_json::from_str::<Vec<ServiceSpec>>(&raw)?, Vec::new()))
}

fn print_help() {
    println!("berth-agent");
    println!();
    println!("Commands:");
    println!("  run                 Connect to the panel and reconcile incoming messages");
    println!("  server-specs        Print the detected host specs as JSON");
    println!("  reconcile-file      Reconcile a local JSON file containing ServiceSpec[]");
}
