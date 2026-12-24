//! Startup scripts of a database service. Official images run the files mounted at
//! `/docker-entrypoint-initdb.d` once, when their data directory is empty.

use std::io;
use std::path::{Path, PathBuf};

use crate::protocol::InitScript;

pub const MOUNT_PATH: &str = "/docker-entrypoint-initdb.d";

pub struct InitScripts;

impl InitScripts {
    pub fn root() -> PathBuf {
        std::env::var_os("BERTH_INITDB_ROOT")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("/var/lib/berth/initdb"))
    }

    /// Writes the scripts afresh and returns the directory to mount. Names and ids come from the
    /// panel and end up in a path written by root, so both are checked here as well.
    pub fn write(root: &Path, service_id: &str, scripts: &[InitScript]) -> io::Result<PathBuf> {
        if !is_plain(service_id) || scripts.iter().any(|script| !is_plain(&script.name)) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "startup script has an unsafe name",
            ));
        }
        let folder = root.join(service_id);
        Self::remove(root, service_id)?;
        std::fs::create_dir_all(&folder)?;
        // The database reads the mounted folder as its own user. The parent stays private on the host.
        restrict(root, 0o700)?;
        restrict(&folder, 0o755)?;
        for script in scripts {
            let file = folder.join(&script.name);
            std::fs::write(&file, &script.content)?;
            restrict(&file, 0o644)?;
        }
        Ok(folder)
    }

    pub fn remove(root: &Path, service_id: &str) -> io::Result<()> {
        if !is_plain(service_id) {
            return Ok(());
        }
        match std::fs::remove_dir_all(root.join(service_id)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }
}

fn is_plain(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

#[cfg(unix)]
fn restrict(path: &Path, mode: u32) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode))
}

#[cfg(not(unix))]
fn restrict(_path: &Path, _mode: u32) -> io::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn script(name: &str) -> InitScript {
        InitScript {
            name: name.into(),
            content: "SELECT 1;".into(),
        }
    }

    #[test]
    fn replaces_what_was_there_and_refuses_paths() {
        let root = std::env::temp_dir().join(format!("berth-initdb-{}", std::process::id()));
        InitScripts::write(&root, "svc1", &[script("old.sql")]).unwrap();
        let folder = InitScripts::write(&root, "svc1", &[script("01-roles.sql")]).unwrap();

        assert!(!folder.join("old.sql").exists());
        assert_eq!(
            std::fs::read_to_string(folder.join("01-roles.sql")).unwrap(),
            "SELECT 1;"
        );
        for name in ["../escape.sql", "a/b.sql", "..", ".hidden", ""] {
            assert!(
                InitScripts::write(&root, "svc1", &[script(name)]).is_err(),
                "{name:?}"
            );
        }
        assert!(InitScripts::write(&root, "../svc", &[script("a.sql")]).is_err());

        InitScripts::remove(&root, "svc1").unwrap();
        assert!(!folder.exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
