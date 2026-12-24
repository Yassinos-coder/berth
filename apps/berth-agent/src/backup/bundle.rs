//! The backup file: a tar holding `manifest.json`, the locked private key (`key.age`) and the
//! encrypted data (`data.age`). It opens with the backup password anywhere, Berth or not.

use std::fs::File;
use std::io::{self, BufReader, Read, Write};
use std::path::Path;
use std::str::FromStr;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::shell::{restrict, Scratch};
use super::types::{Engine, Format};
use crate::docker::AgentResult;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub berth: u32,
    pub service_name: String,
    pub engine: Engine,
    #[serde(default)]
    pub format: Format,
    pub created_at: String,
}

/// Encrypts `plain` (already gzipped) to `recipient`.
pub fn seal(plain: &Path, sealed: &Path, recipient: &str) -> AgentResult<()> {
    let recipient = age::pq::Recipient::from_str(recipient)
        .map_err(|error| format!("bad encryption key: {error}"))?;
    let encryptor =
        age::Encryptor::with_recipients(std::iter::once(&recipient as &dyn age::Recipient))?;
    let output = File::create(sealed)?;
    restrict(sealed, 0o600);
    let mut writer = encryptor.wrap_output(output)?;
    io::copy(&mut File::open(plain)?, &mut writer)?;
    writer.finish()?.sync_all()?;
    Ok(())
}

/// Writes the bundle next to its final name first, so a half-written file is never listed.
pub fn pack(out: &Path, manifest: &Manifest, locked_key: &str, sealed: &Path) -> AgentResult<()> {
    let partial = out.with_extension("partial");
    let file = File::create(&partial)?;
    restrict(&partial, 0o600);
    let mut tar = tar::Builder::new(file);
    let mut add = |name: &str, bytes: &[u8]| -> io::Result<()> {
        let mut header = tar::Header::new_ustar();
        header.set_size(bytes.len() as u64);
        header.set_mode(0o600);
        header.set_cksum();
        tar.append_data(&mut header, name, bytes)
    };
    add("manifest.json", &serde_json::to_vec_pretty(manifest)?)?;
    add("key.age", locked_key.as_bytes())?;
    let mut data = File::open(sealed)?;
    let mut header = tar::Header::new_ustar();
    header.set_size(data.metadata()?.len());
    header.set_mode(0o600);
    header.set_cksum();
    tar.append_data(&mut header, "data.age", &mut data)?;
    tar.into_inner()?.sync_all()?;
    std::fs::rename(&partial, out)?;
    Ok(())
}

/// The manifest and locked key of a bundle; an error when the file is not one.
pub fn describe(path: &Path) -> AgentResult<(Manifest, String)> {
    let mut archive = tar::Archive::new(BufReader::new(File::open(path)?));
    let mut manifest = None;
    let mut key = None;
    let mut has_data = false;
    for entry in archive.entries()? {
        let mut entry = entry?;
        let name = entry.path()?.to_string_lossy().into_owned();
        match name.as_str() {
            "manifest.json" | "key.age" => {
                let mut text = String::new();
                (&mut entry).take(64 * 1024).read_to_string(&mut text)?;
                if name == "key.age" {
                    key = Some(text);
                } else {
                    manifest = Some(serde_json::from_str::<Manifest>(&text)?);
                }
            }
            "data.age" => has_data = true,
            _ => {}
        }
    }
    match (manifest, key, has_data) {
        (Some(manifest), Some(key), true) => Ok((manifest, key)),
        _ => Err("this is not a complete Berth backup file".into()),
    }
}

/// Decrypts the data of a bundle into `out`.
pub fn open(path: &Path, identity: &str, out: &Path) -> AgentResult<()> {
    let identity =
        age::pq::Identity::from_str(identity).map_err(|_| "that key does not open this backup")?;
    let mut archive = tar::Archive::new(BufReader::new(File::open(path)?));
    for entry in archive.entries()? {
        let entry = entry?;
        if entry.path()?.to_string_lossy() != "data.age" {
            continue;
        }
        let decryptor = age::Decryptor::new_buffered(BufReader::new(entry))?;
        let mut reader = decryptor
            .decrypt(std::iter::once(&identity as &dyn age::Identity))
            .map_err(|_| "that key does not open this backup")?;
        let mut file = File::create(out)?;
        restrict(out, 0o600);
        io::copy(&mut reader, &mut file)?;
        file.flush()?;
        return Ok(());
    }
    Err("the backup file holds no data".into())
}

pub fn sha256(path: &Path) -> AgentResult<String> {
    let mut hasher = Sha256::new();
    let mut file = File::open(path)?;
    let mut buffer = vec![0u8; 1 << 16];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

/// Encrypts one file on its own, for continuous-backup segments.
pub fn seal_file(plain: &Path, sealed: &Path, recipient: &str) -> AgentResult<()> {
    let partial = Scratch::new("seal")?;
    seal(plain, partial.path(), recipient)?;
    std::fs::copy(partial.path(), sealed)?;
    restrict(sealed, 0o600);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use age::secrecy::ExposeSecret;

    #[test]
    fn a_sealed_bundle_opens_with_its_key_and_no_other() {
        let identity = age::pq::Identity::generate();
        let dir = Scratch::dir(&std::env::temp_dir(), "bundle-test").unwrap();
        let plain = dir.path().join("plain");
        let sealed = dir.path().join("sealed");
        let bundle = dir.path().join("out.berth.tar");
        std::fs::write(&plain, b"hello harbour").unwrap();
        seal(&plain, &sealed, &identity.to_public().to_string()).unwrap();
        let manifest = Manifest {
            berth: 1,
            service_name: "db".into(),
            engine: Engine::Postgres,
            format: Format::Native,
            created_at: "2026-12-24T00:00:00Z".into(),
        };
        pack(&bundle, &manifest, "locked", &sealed).unwrap();

        let (read, key) = describe(&bundle).unwrap();
        assert_eq!((read.service_name.as_str(), key.as_str()), ("db", "locked"));
        let out = dir.path().join("opened");
        open(&bundle, identity.to_string().expose_secret(), &out).unwrap();
        assert_eq!(std::fs::read(&out).unwrap(), b"hello harbour");

        let other = age::pq::Identity::generate();
        assert!(open(&bundle, other.to_string().expose_secret(), &out).is_err());
        assert!(!std::fs::read(&sealed)
            .unwrap()
            .windows(5)
            .any(|w| w == b"hello"));
    }
}

#[cfg(test)]
mod interop_tests {
    use std::io::Read;
    use std::str::FromStr;

    /// A throwaway key pair and file made by `age-encryption`, the library the panel uses.
    #[test]
    fn reads_the_keys_and_files_the_panel_writes() {
        let mut lines = include_str!("../../testdata/from-panel-test-key.txt").lines();
        let recipient = lines.next().unwrap();
        let identity = lines.next().unwrap();
        assert!(age::pq::Recipient::from_str(recipient).is_ok());
        let identity = age::pq::Identity::from_str(identity).unwrap();
        assert_eq!(identity.to_public().to_string(), recipient);

        let file: &[u8] = include_bytes!("../../testdata/from-panel.age");
        let mut reader = age::Decryptor::new_buffered(file)
            .unwrap()
            .decrypt(std::iter::once(&identity as &dyn age::Identity))
            .unwrap();
        let mut text = String::new();
        reader.read_to_string(&mut text).unwrap();
        assert_eq!(text, "made in node");
    }
}
