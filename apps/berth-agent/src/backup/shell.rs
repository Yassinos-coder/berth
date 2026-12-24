//! Running things inside containers, streaming bytes in and out.

use std::fs::File;
use std::io::{self, BufReader, Read, Write};
use std::process::{Command, Stdio};

use serde_json::Value;

use crate::docker::AgentResult;

#[derive(Clone)]
pub struct Docker {
    pub bin: String,
}

/// What a backup needs to know about the container it reads from or writes to.
pub struct Inspected {
    pub id: String,
    pub image: String,
    pub env: Vec<String>,
    pub cmd: Vec<String>,
    /// Where each volume or bind mount appears inside the container.
    pub mounts: Vec<String>,
}

impl Docker {
    pub fn run(&self, args: &[&str]) -> AgentResult<String> {
        let output = Command::new(&self.bin).args(args).output()?;
        if !output.status.success() {
            return Err(format!(
                "docker {} failed: {}",
                args.first().unwrap_or(&""),
                tail(&String::from_utf8_lossy(&output.stderr))
            )
            .into());
        }
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    }

    /// Removes a throwaway container and its anonymous volumes; absent is fine.
    pub fn remove(&self, name: &str) {
        let _ = Command::new(&self.bin)
            .args(["rm", "-f", "-v", name])
            .output();
    }

    pub fn inspect(&self, container: &str) -> AgentResult<Inspected> {
        let raw = self.run(&["inspect", "--type", "container", container])?;
        let value: Value = serde_json::from_str(&raw)?;
        let item = &value[0];
        let strings = |value: &Value| -> Vec<String> {
            value
                .as_array()
                .map(|list| {
                    list.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default()
        };
        Ok(Inspected {
            id: item["Id"].as_str().unwrap_or_default().to_string(),
            image: item["Image"].as_str().unwrap_or_default().to_string(),
            env: strings(&item["Config"]["Env"]),
            cmd: strings(&item["Config"]["Cmd"]),
            mounts: item["Mounts"]
                .as_array()
                .map(|list| {
                    list.iter()
                        .filter_map(|m| m["Destination"].as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default(),
        })
    }

    /// Runs `docker <args>` and streams its output into `out`.
    pub fn stream_out(
        &self,
        args: &[String],
        env: &[(&str, &str)],
        out: &mut dyn Write,
    ) -> AgentResult<u64> {
        let errors = Scratch::new("stderr")?;
        let mut child = Command::new(&self.bin)
            .args(args)
            .envs(env.iter().copied())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(File::create(errors.path())?)
            .spawn()?;
        let mut stdout = child.stdout.take().ok_or("no output pipe")?;
        let copied = io::copy(&mut stdout, out);
        drop(stdout);
        let status = child.wait()?;
        if !status.success() {
            return Err(tail(&errors.read()).into());
        }
        Ok(copied?)
    }

    /// Runs `docker <args>` with `input` on its stdin. Returns the exit flag and what went to stderr,
    /// so callers can tell harmless complaints from real ones.
    pub fn stream_in(
        &self,
        args: &[String],
        env: &[(&str, &str)],
        input: &mut dyn Read,
    ) -> AgentResult<(bool, String)> {
        let errors = Scratch::new("stderr")?;
        let mut child = Command::new(&self.bin)
            .args(args)
            .envs(env.iter().copied())
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(File::create(errors.path())?)
            .spawn()?;
        let mut stdin = child.stdin.take().ok_or("no input pipe")?;
        let copied = io::copy(&mut BufReader::new(input), &mut stdin);
        drop(stdin);
        let status = child.wait()?;
        let stderr = errors.read();
        match copied {
            // The tool may stop reading early; its own message says why.
            Err(error) if status.success() => Err(error.into()),
            _ => Ok((status.success(), stderr)),
        }
    }
}

/// `exec` arguments for a shell script inside a container. Names listed in `pass` are
/// forwarded from the agent's environment, which keeps their values out of the argument list.
pub fn exec(container: &str, script: &str, pass: &[&str], interactive: bool) -> Vec<String> {
    let mut args = vec!["exec".to_string()];
    if interactive {
        args.push("-i".to_string());
    }
    for name in pass {
        args.push("-e".to_string());
        args.push((*name).to_string());
    }
    args.extend([
        container.to_string(),
        "sh".to_string(),
        "-c".to_string(),
        script.to_string(),
    ]);
    args
}

pub fn tail(text: &str) -> String {
    let lines: Vec<&str> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    let from = lines.len().saturating_sub(4);
    let joined = lines[from..].join(" | ");
    joined.chars().take(600).collect()
}

/// A temporary file or folder that removes itself.
pub struct Scratch(std::path::PathBuf);

impl Scratch {
    pub fn new(label: &str) -> AgentResult<Self> {
        Ok(Self(std::env::temp_dir().join(format!(
            "berth-{label}-{:016x}",
            rand::random::<u64>()
        ))))
    }

    pub fn dir(parent: &std::path::Path, label: &str) -> AgentResult<Self> {
        let path = parent.join(format!(".{label}-{:016x}", rand::random::<u64>()));
        std::fs::create_dir_all(&path)?;
        restrict(&path, 0o700);
        Ok(Self(path))
    }

    pub fn path(&self) -> &std::path::Path {
        &self.0
    }

    pub fn read(&self) -> String {
        std::fs::read_to_string(&self.0).unwrap_or_default()
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = if self.0.is_dir() {
            std::fs::remove_dir_all(&self.0)
        } else {
            std::fs::remove_file(&self.0)
        };
    }
}

#[cfg(unix)]
pub fn restrict(path: &std::path::Path, mode: u32) {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode));
}

#[cfg(not(unix))]
pub fn restrict(_path: &std::path::Path, _mode: u32) {}
