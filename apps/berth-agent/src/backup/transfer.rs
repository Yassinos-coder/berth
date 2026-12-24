//! Moving a backup file between the agent and the panel: a second connection with the same
//! client certificate, opened only for a ticket the panel just issued.

use std::path::Path;

use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async_tls_with_config, Connector};

use crate::config::AgentConfig;
use crate::docker::AgentResult;
use crate::tls;

const CHUNK: usize = 256 * 1024;
const END: &str = "end";

async fn connect(
    base: &str,
    config: &AgentConfig,
    ticket: &str,
) -> AgentResult<
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>,
> {
    if !ticket
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("malformed transfer ticket".into());
    }
    let connector = Connector::Rustls(tls::mtls_config(
        &config.ca_cert_path,
        &config.client_cert_path,
        &config.client_key_path,
    )?);
    let url = format!("{}/transfer?ticket={ticket}", base.trim_end_matches('/'));
    let (socket, _) = connect_async_tls_with_config(url, None, false, Some(connector)).await?;
    Ok(socket)
}

pub async fn send(base: &str, config: &AgentConfig, ticket: &str, file: &Path) -> AgentResult<()> {
    let mut socket = connect(base, config, ticket).await?;
    let mut input = tokio::fs::File::open(file).await?;
    let mut buffer = vec![0u8; CHUNK];
    loop {
        let read = input.read(&mut buffer).await?;
        if read == 0 {
            break;
        }
        socket
            .send(Message::Binary(buffer[..read].to_vec().into()))
            .await?;
    }
    socket.send(Message::Text(END.into())).await?;
    let _ = socket.close(None).await;
    // Wait for the other side to finish reading before the connection goes.
    while let Some(Ok(_)) = socket.next().await {}
    Ok(())
}

pub async fn receive(
    base: &str,
    config: &AgentConfig,
    ticket: &str,
    file: &Path,
) -> AgentResult<()> {
    let mut socket = connect(base, config, ticket).await?;
    let mut output = tokio::fs::File::create(file).await?;
    super::shell::restrict(file, 0o600);
    while let Some(message) = socket.next().await {
        match message? {
            Message::Binary(bytes) => output.write_all(&bytes).await?,
            Message::Text(text) if text.as_str() == END => {
                output.flush().await?;
                let _ = socket.close(None).await;
                return Ok(());
            }
            _ => {}
        }
    }
    Err("the upload was cut off".into())
}
