//! Copies to other machines: SFTP with the system's OpenSSH client, or an S3 bucket.
//! Only encrypted files ever leave the server.

use std::path::Path;
use std::process::Command;

use super::shell::{restrict, tail, Docker, Scratch};
use super::types::{Destination, DestinationKind};
use crate::docker::AgentResult;

/// Official MinIO images are no longer published: the same client the agent uses for buckets.
const MC_IMAGE: &str = "bitnamilegacy/minio-client:latest";

/// `folder/name` under the destination.
pub fn upload(
    docker: &Docker,
    destination: &Destination,
    file: &Path,
    folder: &str,
    name: &str,
) -> AgentResult<()> {
    let folder = clean(folder);
    let name = clean(name);
    match destination.kind {
        DestinationKind::Sftp => sftp_upload(destination, file, &folder, &name),
        DestinationKind::S3 => {
            let dir = file.parent().ok_or("backup file has no folder")?;
            let local = file
                .file_name()
                .ok_or("backup file has no name")?
                .to_string_lossy();
            mc(
                docker,
                destination,
                Some(dir),
                &[
                    "cp",
                    &format!("/data/{local}"),
                    &s3_path(destination, &folder, &name),
                ],
            )
        }
    }
}

pub fn delete(
    docker: &Docker,
    destination: &Destination,
    folder: &str,
    name: &str,
) -> AgentResult<()> {
    let folder = clean(folder);
    let name = clean(name);
    match destination.kind {
        DestinationKind::Sftp => {
            let session = Sftp::open(destination)?;
            session.batch(&format!(
                "-rm {}\n",
                quote(&format!("{}/{folder}/{name}", base(destination)))
            ))?;
            Ok(())
        }
        DestinationKind::S3 => mc(
            docker,
            destination,
            None,
            &["rm", &s3_path(destination, &folder, &name)],
        ),
    }
}

/// Signs in and writes a small file, then removes it.
pub fn test(docker: &Docker, destination: &Destination) -> AgentResult<()> {
    let probe = Scratch::dir(&std::env::temp_dir(), "probe")?;
    let file = probe.path().join("berth-test");
    std::fs::write(&file, b"berth")?;
    upload(docker, destination, &file, "berth-test", "berth-test")?;
    delete(docker, destination, "berth-test", "berth-test")
}

/// The server's host key as a `known_hosts` line, to be shown and accepted before anything is sent.
pub fn host_key(destination: &Destination) -> AgentResult<String> {
    check_host(destination)?;
    let output = Command::new("ssh-keyscan")
        .args([
            "-T",
            "10",
            "-t",
            "ed25519,ecdsa,rsa",
            "-p",
            &destination.port.to_string(),
            "--",
            &destination.host,
        ])
        .output()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let mut lines: Vec<&str> = text
        .lines()
        .filter(|line| !line.starts_with('#') && !line.is_empty())
        .collect();
    lines.sort_by_key(|line| !line.contains("ssh-ed25519"));
    lines.first().map(|line| line.to_string()).ok_or_else(|| {
        format!(
            "no SSH server answered on {}:{}",
            destination.host, destination.port
        )
        .into()
    })
}

fn base(destination: &Destination) -> String {
    let path = destination.path.trim().trim_end_matches('/');
    if path.is_empty() {
        "berth-backups".to_string()
    } else {
        path.to_string()
    }
}

/// Folder and file names come from service names; nothing in them may reach a shell or a path.
fn clean(part: &str) -> String {
    let cleaned: String = part
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    cleaned.trim_start_matches('.').to_string()
}

fn quote(path: &str) -> String {
    format!("\"{}\"", path.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Refuses values that OpenSSH would read as options or that would break out of a batch line.
fn check_host(destination: &Destination) -> AgentResult<()> {
    let plain = |value: &str| {
        !value.is_empty()
            && !value.starts_with('-')
            && value
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || ".-_:".contains(c))
    };
    if !plain(&destination.host)
        || (!destination.username.is_empty() && !plain(&destination.username))
    {
        return Err("the server address or user name has characters that are not allowed".into());
    }
    if destination.path.contains(['\n', '\r']) {
        return Err("the folder name has characters that are not allowed".into());
    }
    Ok(())
}

struct Sftp {
    dir: Scratch,
    port: u16,
    login: String,
}

impl Sftp {
    fn open(destination: &Destination) -> AgentResult<Self> {
        check_host(destination)?;
        if destination.host_key.is_empty() {
            return Err(
                "the server's identity has not been accepted yet: test the connection first".into(),
            );
        }
        let dir = Scratch::dir(&std::env::temp_dir(), "sftp")?;
        let key = dir.path().join("key");
        std::fs::write(&key, format!("{}\n", destination.private_key.trim_end()))?;
        restrict(&key, 0o600);
        std::fs::write(
            dir.path().join("known_hosts"),
            format!("{}\n", destination.host_key),
        )?;
        Ok(Self {
            dir,
            port: destination.port,
            login: format!("{}@{}", destination.username, destination.host),
        })
    }

    fn batch(&self, commands: &str) -> AgentResult<String> {
        let batch = self.dir.path().join("batch");
        std::fs::write(&batch, commands)?;
        let option =
            |name: &str, file: &str| format!("{name}={}", self.dir.path().join(file).display());
        let output = Command::new("sftp")
            .arg("-b")
            .arg(&batch)
            .arg("-i")
            .arg(self.dir.path().join("key"))
            .args([
                "-o",
                "BatchMode=yes",
                "-o",
                "IdentitiesOnly=yes",
                "-o",
                "StrictHostKeyChecking=yes",
                "-o",
                "ConnectTimeout=20",
            ])
            .args([
                "-o",
                &option("UserKnownHostsFile", "known_hosts"),
                "-o",
                "GlobalKnownHostsFile=none",
            ])
            .args(["-P", &self.port.to_string(), "--", &self.login])
            .output()?;
        if !output.status.success() {
            return Err(format!(
                "SFTP failed: {}",
                tail(&String::from_utf8_lossy(&output.stderr))
            )
            .into());
        }
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    }
}

fn sftp_upload(
    destination: &Destination,
    file: &Path,
    folder: &str,
    name: &str,
) -> AgentResult<()> {
    let session = Sftp::open(destination)?;
    let root = base(destination);
    let target = format!("{root}/{folder}/{name}");
    let partial = format!("{target}.part");
    let listing = session.batch(&format!(
        "-mkdir {}\n-mkdir {}\nput {} {}\n-rm {}\nrename {} {}\nls -ln {}\n",
        quote(&root),
        quote(&format!("{root}/{folder}")),
        quote(&file.to_string_lossy()),
        quote(&partial),
        quote(&target),
        quote(&partial),
        quote(&target),
        quote(&target),
    ))?;
    let size = std::fs::metadata(file)?.len().to_string();
    let arrived = listing.lines().any(|line| {
        !line.starts_with("sftp>") && line.split_whitespace().any(|field| field == size)
    });
    if !arrived {
        return Err("the copy on the other server does not have the same size".into());
    }
    Ok(())
}

fn s3_path(destination: &Destination, folder: &str, name: &str) -> String {
    let prefix = destination.path.trim_matches('/');
    let prefix = if prefix.is_empty() {
        String::new()
    } else {
        format!("{}/", clean_path(prefix))
    };
    format!("target/{}/{prefix}{folder}/{name}", destination.bucket)
}

fn clean_path(path: &str) -> String {
    path.split('/')
        .map(clean)
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("/")
}

/// The credentials go through a config file only root can read, so they never appear in an
/// argument list. `MC_HOST_*` cannot carry them: it takes the value literally and splits on `:` and `@`.
fn mc(
    docker: &Docker,
    destination: &Destination,
    mount: Option<&Path>,
    args: &[&str],
) -> AgentResult<()> {
    let config = Scratch::dir(&std::env::temp_dir(), "mc")?;
    let file = config.path().join("config.json");
    std::fs::write(&file, mc_config(destination))?;
    restrict(&file, 0o600);

    let mut command = vec![
        "run".to_string(),
        "--rm".to_string(),
        // Backup files are readable by root alone, and the image would run as another user.
        "--user".to_string(),
        "0:0".to_string(),
        "-e".to_string(),
        "MC_CONFIG_DIR=/config".to_string(),
        "-v".to_string(),
        format!("{}:/config", config.path().display()),
    ];
    if let Some(dir) = mount {
        command.extend(["-v".to_string(), format!("{}:/data:ro", dir.display())]);
    }
    // The image's own entrypoint prints a banner that would crowd the real error out.
    command.extend(["--entrypoint".to_string(), "mc".to_string()]);
    command.push(MC_IMAGE.to_string());
    command.extend(args.iter().map(|s| s.to_string()));
    docker.stream_out(&command, &[], &mut std::io::sink())?;
    Ok(())
}

fn mc_config(destination: &Destination) -> String {
    let endpoint = destination.endpoint.trim_end_matches('/');
    let url = if endpoint.contains("://") {
        endpoint.to_string()
    } else {
        format!("https://{endpoint}")
    };
    serde_json::json!({
        "version": "10",
        "aliases": {
            "target": {
                "url": url,
                "accessKey": destination.access_key_id,
                "secretKey": destination.secret_access_key,
                "api": "S3v4",
                "path": "auto",
            }
        }
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_escape_the_backup_folder() {
        assert_eq!(clean("../../etc"), "_.._etc");
        assert_eq!(clean("my db; rm -rf"), "my_db__rm_-rf");
        assert_eq!(clean_path("a/../b"), "a/b");
    }

    #[test]
    fn refuses_addresses_that_look_like_options() {
        let destination = |host: &str, username: &str| Destination {
            id: "d".into(),
            name: "d".into(),
            kind: DestinationKind::Sftp,
            host: host.into(),
            port: 22,
            username: username.into(),
            path: String::new(),
            private_key: String::new(),
            host_key: String::new(),
            endpoint: String::new(),
            bucket: String::new(),
            access_key_id: String::new(),
            secret_access_key: String::new(),
        };
        assert!(check_host(&destination("10.0.0.2", "backup")).is_ok());
        assert!(check_host(&destination("-oProxyCommand=x", "backup")).is_err());
        assert!(check_host(&destination("host", "a b")).is_err());
    }
}
