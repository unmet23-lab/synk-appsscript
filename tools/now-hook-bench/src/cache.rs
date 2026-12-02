//! Process-local scratch files are always optional. Verify both their name and contents.
use git2::{ObjectType, Oid};
use serde::{de::DeserializeOwned, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

pub fn digest(bytes: &[u8]) -> Oid {
    Oid::hash_object(ObjectType::Blob, bytes).expect("hashing an in-memory blob")
}

pub fn read<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let data = fs::read(path).ok()?;
    let (header, body) = data.split_at_checked(20)?;
    if digest(body).as_bytes() != header {
        return None;
    }
    let (name, value): (String, T) = serde_json::from_slice(body).ok()?;
    (Some(name.as_str()) == path.file_name()?.to_str()).then_some(value)
}

pub fn write<T: Serialize>(path: &Path, data: &T) {
    static SERIAL: AtomicU64 = AtomicU64::new(0);
    let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
        return;
    };
    let Ok(body) = serde_json::to_vec(&(name, data)) else {
        return;
    };
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let sequence = SERIAL.fetch_add(1, Ordering::Relaxed);
    let tmp = path.with_file_name(format!(
        ".{name}.{}-{stamp}-{sequence}.tmp",
        std::process::id()
    ));
    let mut opts = OpenOptions::new();
    opts.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let Ok(mut file) = opts.open(&tmp) else {
        return;
    };
    let result = (|| -> io::Result<()> {
        file.write_all(digest(&body).as_bytes())?;
        file.write_all(&body)?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
}
