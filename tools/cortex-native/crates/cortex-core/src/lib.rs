use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, BufReader, Read, Write},
    path::{Component, Path},
    time::{Duration, Instant},
};

pub const EXIT_VIOLATION: i32 = 2;
pub const PROTOCOL_VERSION: u32 = 1;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestFrame {
    pub request_id: String,
    pub workspace_root: String,
    pub cmd: String,
    pub timeout_ms: u64,
    pub payload: Value,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponseMeta {
    pub engine: String,
    pub protocol_version: u32,
    pub elapsed_ms: f64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponseFrame {
    pub request_id: String,
    pub ok: bool,
    pub exit_code: i32,
    pub meta: ResponseMeta,
    pub result: Value,
    pub error: Option<String>,
}

impl ResponseFrame {
    pub fn new(id: String, start: Instant, outcome: Result<Value, String>) -> Self {
        let (result, error) = match outcome {
            Ok(value) => (value, None),
            Err(error) => (Value::Null, Some(error)),
        };
        let code = result["code"]
            .as_i64()
            .and_then(|n| i32::try_from(n).ok())
            .unwrap_or(0);
        let ok = code == 0 && error.is_none() && result["ok"] != false;
        Self {
            request_id: id,
            ok,
            exit_code: if !ok && code == 0 {
                EXIT_VIOLATION
            } else {
                code
            },
            meta: ResponseMeta {
                engine: "rust".into(),
                protocol_version: PROTOCOL_VERSION,
                elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
            },
            result,
            error,
        }
    }
}

#[derive(Clone, Copy)]
pub struct Deadline {
    start: Instant,
    budget: Duration,
}
impl Deadline {
    pub fn new(start: Instant, timeout_ms: u64) -> Self {
        Self {
            start,
            budget: Duration::from_millis(timeout_ms),
        }
    }

    pub fn remaining(self) -> Duration {
        self.budget.saturating_sub(self.start.elapsed())
    }

    pub fn check(self) -> Result<(), String> {
        if self.remaining().is_zero() {
            Err("CORTEX_NATIVE_TIMEOUT".into())
        } else {
            Ok(())
        }
    }
}

pub fn sha256_reader(mut reader: impl Read) -> io::Result<String> {
    let mut hash = Sha256::new();
    io::copy(&mut reader, &mut hash)?;
    Ok(format!("{:x}", hash.finalize()))
}

pub fn sha256_file(path: &Path) -> io::Result<String> {
    sha256_reader(BufReader::new(File::open(path)?))
}

pub fn is_link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        meta.is_symlink()
    }
}

pub fn check_chain(root: &Path, target: &Path) -> io::Result<()> {
    let rel = target
        .strip_prefix(root)
        .map_err(|_| io::Error::other("PATH_OUTSIDE_ROOT"))?;
    if rel.components().any(|p| !matches!(p, Component::Normal(_))) {
        return Err(io::Error::other("PATH_OUTSIDE_ROOT"));
    }
    let mut at = root.to_owned();
    for part in std::iter::once(Path::new("")).chain(rel.iter().map(Path::new)) {
        if !part.as_os_str().is_empty() {
            at.push(part);
        }
        match fs::symlink_metadata(&at) {
            Ok(meta) if is_link(&meta) => return Err(io::Error::other("SYMLINK_REJECTED")),
            Ok(meta) if at != target && !meta.is_dir() => {
                return Err(io::ErrorKind::NotADirectory.into());
            }
            Ok(_) => (),
            Err(e) if e.kind() == io::ErrorKind::NotFound => break,
            Err(e) => return Err(e),
        }
    }
    Ok(())
}

pub fn replace_atomic(root: &Path, target: &Path, bytes: &[u8]) -> io::Result<()> {
    replace_atomic_with_mode(root, target, bytes, 0o600)
}

pub fn replace_atomic_with_mode(
    root: &Path,
    target: &Path,
    bytes: &[u8],
    _mode: u32,
) -> io::Result<()> {
    check_chain(root, target)?;
    let parent = target.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if file.as_file().metadata()?.permissions().mode() & 0o777 != _mode {
            file.as_file()
                .set_permissions(fs::Permissions::from_mode(_mode))?;
        }
    }
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    check_chain(root, target)?;
    file.persist(target).map_err(|e| e.error)?;
    #[cfg(unix)]
    File::open(parent)?.sync_all()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_and_digest() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let dest = root.join("data");
        replace_atomic(root, &dest, b"old").unwrap();
        replace_atomic(root, &dest, b"abc").unwrap();
        assert_eq!(
            sha256_file(&dest).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert!(check_chain(root, &root.join("missing/../bad")).is_err());
        assert!(Deadline::new(Instant::now(), 0).check().is_err());
    }
}
