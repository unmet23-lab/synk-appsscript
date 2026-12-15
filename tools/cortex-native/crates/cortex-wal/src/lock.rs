use super::*;
use std::time::{Duration, UNIX_EPOCH};

pub struct Lock {
    path: PathBuf,
    token: String,
}

impl Drop for Lock {
    fn drop(&mut self) {
        if let Ok(file) = os::read(&self.path) {
            if serde_json::from_reader::<_, Value>(file).is_ok_and(|v| v["token"] == self.token) {
                let _ = fs::remove_file(&self.path);
            }
        }
    }
}

pub fn remnants(dir: &Path) -> io::Result<Vec<String>> {
    let mut files = Vec::new();
    for entry in fs::read_dir(dir)? {
        let name = entry?.file_name().to_string_lossy().into_owned();
        if !name.starts_with("wal.lock") {
            files.push(name);
        }
    }
    files.sort();
    Ok(files)
}

pub fn acquire(dir: &Path) -> io::Result<Option<Lock>> {
    let path = dir.join("wal.lock");
    let token = token()?;
    let at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let data = json!({"pid":std::process::id(), "at":at, "token":token}).to_string();
    for _ in 0..3 {
        // Live-process exclusion only. Recovery reads the durable manifest and journal.
        match new_file(&path).and_then(|mut file| file.write_all(data.as_bytes())) {
            Ok(()) => return Ok(Some(Lock { path, token })),
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
        let Ok(file) = os::read(&path) else { continue };
        let mut bytes = Vec::new();
        io::Read::read_to_end(&mut &file, &mut bytes)?;
        let owner = serde_json::from_slice::<Value>(&bytes).unwrap_or_default();
        let pid = owner["pid"]
            .as_u64()
            .and_then(|pid| u32::try_from(pid).ok());
        let at = owner["at"].as_u64().or_else(|| {
            let modified = file.metadata().ok()?.modified().ok()?;
            u64::try_from(modified.duration_since(UNIX_EPOCH).ok()?.as_millis()).ok()
        });
        if pid.map(|p| os::alive(p, at)).unwrap_or_else(|| {
            file.metadata()
                .and_then(|m| m.modified())
                .ok()
                .and_then(|m| m.elapsed().ok())
                .is_none_or(|age| age < Duration::from_secs(10))
        }) {
            return Ok(None);
        }
        // Never unlink a replacement lock. The platform-specific move is
        // bound to the file identity just read, including after a stale PID.
        let id = os::file_id(&file)?;
        let digest = sha256_reader(bytes.as_slice())?;
        drop(file);
        let grave = dir.join(format!("wal.lock.stale-{token}"));
        if os::isolate(&path, &grave, Some(&digest), Some(&id), None).is_err() {
            return Ok(None);
        }
        if os::id(&grave)? != id || hash(&grave)? != digest {
            os::move_new(&grave, &path)?;
            return Ok(None);
        }
        os::unlink(&grave)?;
    }
    Ok(None)
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lock_owner_and_replacement_are_preserved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("wal.lock");
        let held = acquire(dir.path()).unwrap().unwrap();
        assert!(acquire(dir.path()).unwrap().is_none());
        fs::remove_file(&path).unwrap();
        let replacement = acquire(dir.path()).unwrap().unwrap();
        drop(held);
        assert!(path.is_file());
        drop(replacement);
        assert!(!path.exists());
    }

    #[cfg(any(windows, target_os = "linux"))]
    #[test]
    fn a_reused_pid_does_not_own_an_older_lock() {
        let dir = tempfile::tempdir().unwrap();
        let owner = json!({"pid":std::process::id(), "at":1, "token":"stale"});
        fs::write(dir.path().join("wal.lock"), owner.to_string()).unwrap();
        assert!(acquire(dir.path()).unwrap().is_some());
    }
}
