//! Compatible with the JS lock names and two-phase _spoolHold journal.
//! Lines stay byte strings throughout a move. Only headers are regenerated.
use super::*;
use cortex_core::{replace_atomic_with_mode, sha256_reader};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use std::{
    io::{Read, Seek, SeekFrom, Write},
    path::PathBuf,
    time::{Duration, Instant},
};

const TTL: u64 = 14 * 86400000;
const BUSY: &str = "SPOOL_BUSY";
const FULL: &str = "SPOOL_CAPACITY_EXCEEDED";
const TOO_BIG: &str = "SPOOL_LINE_TOO_LARGE";
const FOLDERS: [&str; 3] = ["", "deferred", "quarantine"];

#[cfg(any(unix, test))]
fn shared(mode: u32) -> bool {
    mode & 0o077 == 0o070
}

#[cfg(any(unix, test))]
fn directory_change(current: u32, inherit: bool) -> Option<u32> {
    let wanted = if inherit || shared(current) {
        0o770
    } else {
        0o700
    };
    (current & 0o777 != wanted).then_some(if inherit {
        wanted | (current & 0o2000)
    } else {
        wanted
    })
}

#[cfg(unix)]
fn mode(path: &Path) -> io::Result<u32> {
    use std::os::unix::fs::PermissionsExt;
    Ok(fs::metadata(path)?.permissions().mode())
}

fn file_mode(_dir: &Path) -> io::Result<u32> {
    #[cfg(unix)]
    if shared(mode(_dir)?) {
        return Ok(0o660);
    }
    Ok(0o600)
}

fn replace_atomic(root: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    replace_atomic_with_mode(root, path, bytes, file_mode(dir)?)
}

fn directory(_root: &Path, path: &Path) -> Result<()> {
    #[cfg(unix)]
    let inherit = path != _root && shared(mode(_root).map_err(err)?);
    chain(path)?;
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(if inherit { 0o770 } else { 0o700 });
    }
    builder.recursive(true).create(path).map_err(err)?;
    chain(path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let current = mode(path).map_err(err)?;
        if let Some(wanted) = directory_change(current, inherit) {
            let chmod = |bits| fs::set_permissions(path, fs::Permissions::from_mode(bits));
            // PermissionDenied also covers EACCES. Only EPERM can be a setgid restriction.
            const EPERM: i32 = 1;
            match chmod(wanted) {
                Err(e)
                    if wanted == 0o2770
                        && e.kind() == io::ErrorKind::PermissionDenied
                        && e.raw_os_error() == Some(EPERM) =>
                {
                    chmod(0o770)
                }
                result => result,
            }
            .map_err(err)?;
        }
    }
    Ok(())
}
fn remove(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(()),
    }
}
struct Lock(PathBuf, String);
impl Drop for Lock {
    fn drop(&mut self) {
        if single(&self.0)
            .and_then(|f| cortex_wal::file_id(&f).map_err(err))
            .ok()
            .as_ref()
            == Some(&self.1)
        {
            let _ = remove(&self.0);
        }
    }
}
fn lock(root: &Path, drain: bool) -> Result<Lock> {
    let path = root.join(if drain {
        ".drain.lock"
    } else {
        ".storage.lock"
    });
    let mut options = File::options();
    options.write(true).create_new(true);
    #[cfg(unix)]
    let wanted = {
        use std::os::unix::fs::OpenOptionsExt;
        let wanted = file_mode(root).map_err(err)?;
        options.mode(wanted);
        wanted
    };
    let start = Instant::now();
    loop {
        chain(&path)?;
        match options.open(&path) {
            Ok(mut file) => {
                let guard = Lock(path, cortex_wal::file_id(&file).map_err(err)?);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    if file.metadata().map_err(err)?.permissions().mode() & 0o777 != wanted {
                        file.set_permissions(fs::Permissions::from_mode(wanted))
                            .map_err(err)?;
                    }
                }
                write!(file, "{}", std::process::id()).map_err(err)?;
                return Ok(guard);
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                let opened = single(&path);
                if matches!(&opened, Err(code) if code == "ENOENT") {
                    continue;
                }
                if let Ok(mut f) = opened {
                    let mut text = String::new();
                    let _ = Read::by_ref(&mut f).take(32).read_to_string(&mut text);
                    let stale = match text.trim().parse::<u32>() {
                        Ok(pid) if pid > 0 => !cortex_wal::alive(pid, None),
                        _ => f
                            .metadata()
                            .and_then(|m| m.modified())
                            .ok()
                            .and_then(|t| t.elapsed().ok())
                            .is_some_and(|age| age.as_secs() > 60),
                    };
                    if stale {
                        // Serialize reclaimers on the observed file, then check
                        // that another owner has not already replaced the name.
                        match f.try_lock() {
                            Ok(()) => {}
                            Err(std::fs::TryLockError::WouldBlock) => continue,
                            Err(std::fs::TryLockError::Error(e)) => return Err(err(e)),
                        }
                        let current = match single(&path) {
                            Err(code) if code == "ENOENT" => continue,
                            other => other?,
                        };
                        if cortex_wal::file_id(&f).map_err(err)?
                            != cortex_wal::file_id(&current).map_err(err)?
                        {
                            continue;
                        }
                        drop(current);
                        let retired = tempfile::Builder::new()
                            .prefix(".stale-")
                            .tempfile_in(root)
                            .map_err(err)?
                            .into_temp_path();
                        match fs::rename(&path, &retired) {
                            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
                            other => other.map_err(err)?,
                        }
                        drop(f);
                        if let Err(e) = retired.close()
                            && e.kind() != io::ErrorKind::NotFound
                        {
                            return Err(err(e));
                        }
                        continue;
                    }
                }
                if drain || start.elapsed() >= Duration::from_millis(400) {
                    return Err(BUSY.into());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(e) => return Err(err(e)),
        }
    }
}
struct Segment {
    path: PathBuf,
    folder: &'static str,
    at: u64,
    size: u64,
}
fn segments(root: &Path) -> Result<Vec<Segment>> {
    let mut out = Vec::new();
    for folder in FOLDERS {
        let dir = root.join(folder);
        chain(&dir)?;
        if !dir.try_exists().map_err(err)? {
            continue;
        }
        let start = out.len();
        for entry in fs::read_dir(dir).map_err(err)? {
            let entry = entry.map_err(err)?;
            if let Some(at) = segment_time(&entry.file_name().to_string_lossy()) {
                let path = entry.path();
                let size = single(&path)?.metadata().map_err(err)?.len();
                out.push(Segment {
                    path,
                    folder,
                    at,
                    size,
                });
            }
        }
        out[start..].sort_by(|a, b| (a.at, &a.path).cmp(&(b.at, &b.path)));
    }
    Ok(out)
}
fn fresh(root: &Path, folder: &str, mut at: u64) -> Result<PathBuf> {
    let dir = root.join(folder);
    directory(root, &dir)?;
    loop {
        let p = dir.join(format!("seg-{at}-{}.jsonl", std::process::id()));
        if !p.try_exists().map_err(err)? {
            chain(&p)?;
            return Ok(p);
        }
        single(&p)?;
        at += 1;
    }
}

#[derive(Serialize, Deserialize)]
struct Move {
    folder: String,
    name: String,
    index: usize,
    hold: Value,
}
#[derive(Default, Serialize, Deserialize)]
struct Header {
    #[serde(rename = "_spoolHold")]
    hold: Value,
    #[serde(rename = "move", skip_serializing_if = "Option::is_none")]
    pending: Option<Move>,
}
struct Contents {
    header: Header,
    lines: Vec<String>,
}
impl Contents {
    fn load(seg: &Segment) -> Result<Self> {
        if seg.size > MAX {
            return Err(CORRUPT.into());
        }
        let mut body = String::new();
        single(&seg.path)?
            .take(MAX + 1)
            .read_to_string(&mut body)
            .map_err(|_| CORRUPT)?;
        let mut parts = body
            .trim_start_matches('\u{feff}')
            .trim_end()
            .split('\n')
            .peekable();
        let header = if parts
            .peek()
            .is_some_and(|s| s.starts_with("{\"_spoolHold\":"))
        {
            serde_json::from_str(parts.next().unwrap()).map_err(|_| CORRUPT)?
        } else {
            Header::default()
        };
        let mut lines = Vec::new();
        for line in parts {
            if line.len() as u64 > LINE {
                return Err(TOO_BIG.into());
            }
            serde_json::from_str::<&RawValue>(line).map_err(|_| CORRUPT)?;
            lines.push(line.to_owned());
        }
        Ok(Self { header, lines })
    }
    fn expired(&self, seg: &Segment, now: u64) -> bool {
        let h = &self.header.hold;
        now.saturating_sub(
            h["deferredAt"]
                .as_u64()
                .or(h["quarantinedAt"].as_u64())
                .unwrap_or(seg.at),
        ) > TTL
    }
    fn disposable(&self, seg: &Segment, now: u64) -> bool {
        if self.header.pending.is_some() {
            return false;
        }
        if !seg.folder.is_empty() {
            return self.expired(seg, now);
        }
        self.lines.iter().all(|row| {
            let Ok(r) = serde_json::from_str::<Value>(row) else {
                return false;
            };
            let exp = &r["expiresAt"];
            r["critical"] == false
                || r["nonCritical"] == true
                || exp.as_f64().is_some_and(|n| n <= now as f64)
                || exp
                    .as_str()
                    .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                    .is_some_and(|dt| dt.timestamp_millis() <= now as i64)
        })
    }
    fn bytes(&self) -> Vec<u8> {
        let mut out = Vec::new();
        if !self.header.hold.is_null() || self.header.pending.is_some() {
            serde_json::to_writer(&mut out, &self.header).unwrap();
            out.push(b'\n');
        }
        for line in &self.lines {
            out.extend_from_slice(line.as_bytes());
            out.push(b'\n')
        }
        out
    }
    fn delete(&mut self, root: &Path, seg: &Segment, index: usize) -> Result<()> {
        self.lines.remove(index);
        self.header.pending = None;
        if self.lines.is_empty() {
            remove(&seg.path)
        } else {
            replace_atomic(root, &seg.path, &self.bytes()).map_err(err)
        }
    }
    fn complete(&mut self, root: &Path, seg: &Segment, now: u64, recovery: bool) -> Result<()> {
        let mv = self.header.pending.as_ref().ok_or(CORRUPT)?;
        let key = match mv.folder.as_str() {
            "deferred" => "deferredAt",
            "quarantine" => "quarantinedAt",
            _ => return Err(CORRUPT.into()),
        };
        if segment_time(&mv.name).is_none() || !mv.hold[key].as_u64().is_some_and(|n| n <= SAFE) {
            return Err(CORRUPT.into());
        }
        let line = self.lines.get(mv.index).ok_or(CORRUPT)?;
        let target = format!("{{\"_spoolHold\":{}}}\n{line}\n", mv.hold);
        let dir = root.join(&mv.folder);
        directory(root, &dir)?;
        let dst = dir.join(&mv.name);
        chain(&dst)?;
        if dst == seg.path {
            return Err(CORRUPT.into());
        }
        if dst.try_exists().map_err(err)? {
            let mut data = Vec::new();
            single(&dst)?
                .take(target.len() as u64 + 1)
                .read_to_end(&mut data)
                .map_err(err)?;
            if data != target.as_bytes() {
                return Err(CORRUPT.into());
            }
        } else {
            let staged = self.bytes();
            let growth = if recovery {
                0
            } else {
                (staged.len() as u64)
                    .saturating_sub(single(&seg.path)?.metadata().map_err(err)?.len())
            };
            reserve(root, growth + target.len() as u64, now, Some(&seg.path))?;
            if !recovery {
                replace_atomic(root, &seg.path, &staged).map_err(err)?
            }
            replace_atomic(root, &dst, target.as_bytes()).map_err(err)?;
        }
        self.delete(root, seg, mv.index)
    }
}
fn reserve(root: &Path, need: u64, now: u64, keep: Option<&Path>) -> Result<()> {
    let mut all = segments(root)?;
    let mut total = all.iter().map(|s| s.size).sum::<u64>();
    if total + need <= MAX {
        return Ok(());
    }
    let draining = root.join(".drain.lock").try_exists().map_err(err)?;
    all.sort_by_key(|s| s.at);
    for seg in all {
        if (draining && seg.folder != "quarantine") || keep == Some(&seg.path) {
            continue;
        }
        if Contents::load(&seg).is_ok_and(|data| data.disposable(&seg, now)) {
            remove(&seg.path)?;
            total -= seg.size;
            if total + need <= MAX {
                return Ok(());
            }
        }
    }
    Err(FULL.into())
}
fn time(p: &Value) -> Result<u64> {
    p["nowMs"]
        .as_u64()
        .filter(|n| *n <= SAFE)
        .ok_or_else(|| "INVALID_SPOOL_TIMESTAMP".into())
}
pub fn append(root: &Path, p: &Value, d: Deadline) -> Result<()> {
    let now = time(p)?;
    let mut src = single(Path::new(p["inputPath"].as_str().ok_or(INVALID)?))?;
    let offset = p["offset"].as_u64().unwrap_or_default();
    src.seek(SeekFrom::Start(offset)).map_err(err)?;
    let len = p["length"].as_u64().unwrap_or_else(|| {
        src.metadata()
            .map(|m| m.len().saturating_sub(offset))
            .unwrap_or(0)
    });
    if len > LINE + 2 {
        return Err(TOO_BIG.into());
    }
    let mut buf = vec![0u8; len as usize];
    src.read_exact(&mut buf).map_err(err)?;
    if let Some(hash) = p["sha256"].as_str()
        && sha256_reader(buf.as_slice()).map_err(err)? != hash
    {
        return Err("SPOOL_INPUT_CHANGED".into());
    }
    let text = std::str::from_utf8(&buf)
        .map_err(|_| INVALID)?
        .trim_start_matches('\u{feff}');
    let raw = serde_json::from_str::<&RawValue>(text)
        .map_err(|_| INVALID)?
        .get();
    if raw.len() as u64 > LINE {
        return Err(TOO_BIG.into());
    }
    let fields: std::collections::HashMap<String, &RawValue> =
        serde_json::from_str(raw).map_err(|_| INVALID)?;
    if fields.contains_key("_spoolHold") || raw.contains(['\r', '\n']) {
        return Err(INVALID.into());
    }
    directory(root, root)?;
    // An existing JS producer already owns the storage lock and fsynced
    // its .spool-tmp file. It publishes by rename before releasing the lock.
    if let Some(pid) = p["producerPid"].as_u64() {
        let path = Path::new(p["inputPath"].as_str().ok_or(INVALID)?);
        if path.parent() != Some(root)
            || !path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .starts_with(&format!(".spool-tmp-{pid}-"))
            || fs::read_to_string(root.join(".storage.lock")).map_err(err)? != pid.to_string()
            || text != format!("{raw}\n")
        {
            return Err(INVALID.into());
        }
        d.check()?;
        return reserve(root, raw.len() as u64 + 1, now, None);
    }
    let _guard = lock(root, false)?;
    d.check()?;
    reserve(root, raw.len() as u64 + 1, now, None)?;
    replace_atomic(root, &fresh(root, "", now)?, format!("{raw}\n").as_bytes()).map_err(err)
}

#[derive(PartialEq, Eq, Clone, Copy)]
pub enum Disposition {
    Sent,
    Dropped,
    Deferred,
    Quarantine,
    Retry,
}
fn bump(out: &mut Value, key: &str, count: usize) {
    out[key] = json!(out[key].as_u64().unwrap_or_default() + count as u64)
}

pub fn drain(
    root: &Path,
    p: &Value,
    d: Deadline,
    mut send: impl FnMut(&RawValue) -> Disposition,
) -> Value {
    let mut out = json!({"ok":true,"sent":0,"dropped":0,"deferred":0,"quarantined":0,"expired":0,"retained":0});
    let outcome = (|| -> Result<()> {
        let now = time(p)?;
        chain(root)?;
        if !root.try_exists().map_err(err)? {
            return Ok(());
        }
        directory(root, root)?;
        let _drain = lock(root, true)?;
        let entries = {
            let _guard = lock(root, false)?;
            segments(root)?
        };
        // Finish all interrupted moves before contacting the server.
        let mut ready = Vec::new();
        for seg in entries {
            d.check()?;
            let loaded = Contents::load(&seg).and_then(|mut c| {
                if c.header.pending.is_some() {
                    let _guard = lock(root, false)?;
                    c.complete(root, &seg, now, true)?;
                }
                Ok(c)
            });
            match loaded {
                Ok(c) => ready.push((seg, c)),
                Err(_) if !seg.folder.is_empty() && now.saturating_sub(seg.at) > TTL => {
                    let _guard = lock(root, false)?;
                    remove(&seg.path)?;
                    bump(&mut out, "expired", 1);
                }
                Err(reason) => {
                    out["ok"] = json!(false);
                    if out["reason"].is_null() {
                        out["reason"] = json!(reason)
                    }
                }
            }
        }
        for (seg, mut c) in ready {
            if !seg.folder.is_empty() && c.expired(&seg, now) {
                let _guard = lock(root, false)?;
                remove(&seg.path)?;
                bump(&mut out, "expired", c.lines.len());
                continue;
            }
            if seg.folder == "quarantine" {
                continue;
            }
            let mut i = 0;
            while i < c.lines.len() {
                d.check()?;
                let status = if seg.folder.is_empty() && now.saturating_sub(seg.at) > TTL {
                    Disposition::Quarantine
                } else {
                    send(serde_json::from_str(&c.lines[i]).map_err(|_| CORRUPT)?)
                };
                let key = match status {
                    Disposition::Retry => {
                        i += 1;
                        "retained"
                    }
                    Disposition::Deferred if seg.folder == "deferred" => {
                        i += 1;
                        "deferred"
                    }
                    Disposition::Dropped | Disposition::Sent => {
                        let _guard = lock(root, false)?;
                        c.delete(root, &seg, i)?;
                        if status == Disposition::Sent {
                            "sent"
                        } else {
                            "dropped"
                        }
                    }
                    Disposition::Quarantine | Disposition::Deferred => {
                        let _guard = lock(root, false)?;
                        let (folder, hold, key) = if status == Disposition::Deferred {
                            ("deferred", json!({"deferredAt":now}), "deferred")
                        } else {
                            ("quarantine", json!({"quarantinedAt":now}), "quarantined")
                        };
                        let name = fresh(root, folder, now)?
                            .file_name()
                            .unwrap()
                            .to_string_lossy()
                            .into_owned();
                        c.header.pending = Some(Move {
                            folder: folder.into(),
                            name,
                            index: i,
                            hold,
                        });
                        match c.complete(root, &seg, now, false) {
                            Err(e) if e == FULL => {
                                c.header.pending = None;
                                bump(&mut out, "backpressure", 1);
                                i += 1;
                                "retained"
                            }
                            Err(e) => return Err(e),
                            Ok(()) => key,
                        }
                    }
                };
                bump(&mut out, key, 1);
            }
        }
        Ok(())
    })();
    if let Err(e) = outcome {
        out["ok"] = json!(false);
        out["reason"] = json!(e)
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normal_dropboxes_never_need_chmod() {
        for current in [0o2770, 0o770, 0o700, 0o2700] {
            assert_eq!(directory_change(current, false), None);
        }
        assert!(!shared(0o2700));
        for current in [0o755, 0o777, 0o750, 0o2777, 0o2755] {
            assert!(!shared(current));
            assert_eq!(directory_change(current, false), Some(0o700));
        }
        assert_eq!(directory_change(0o2700, true), Some(0o2770));
        assert_eq!(directory_change(0o700, true), Some(0o770));
    }

    #[cfg(unix)]
    #[test]
    fn permissions_survive_append_drain_and_move() {
        use std::os::unix::fs::PermissionsExt;
        let d = Deadline::new(Instant::now(), 30_000);
        for initial in [
            0o700, 0o2700, 0o750, 0o755, 0o777, 0o770, 0o2770, 0o2777, 0o2755,
        ] {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            fs::set_permissions(root, fs::Permissions::from_mode(initial)).unwrap();
            let (dir_mode, file_mode) = if matches!(initial, 0o770 | 0o2770) {
                (0o770, 0o660)
            } else {
                (0o700, 0o600)
            };
            let src = root.join("input");
            fs::write(&src, "{}").unwrap();
            let p = json!({"nowMs":123, "inputPath":src});
            append(root, &p, d).unwrap();
            append(root, &p, d).unwrap();
            let perms = |p: &Path| mode(p).unwrap() & 0o777;
            assert_eq!(perms(root), dir_mode);
            if initial == 0o2770 {
                assert_ne!(mode(root).unwrap() & 0o2000, 0);
            }
            for seg in segments(root).unwrap() {
                assert_eq!(perms(&seg.path), file_mode);
            }
            {
                let _lock = lock(root, false).unwrap();
                assert_eq!(perms(&root.join(".storage.lock")), file_mode);
            }
            let mut states = [Disposition::Deferred, Disposition::Quarantine].into_iter();
            let result = drain(root, &p, d, |_| {
                assert_eq!(perms(&root.join(".drain.lock")), file_mode);
                states.next().unwrap()
            });
            assert_eq!(result["deferred"], 1);
            assert_eq!(result["quarantined"], 1);
            if initial == 0o2770 {
                for folder in ["deferred", "quarantine"] {
                    assert_eq!(mode(&root.join(folder)).unwrap() & 0o2777, 0o2770);
                }
            }
            for seg in segments(root).unwrap() {
                assert_eq!(perms(&seg.path), file_mode);
                assert_eq!(perms(seg.path.parent().unwrap()), dir_mode);
                assert!(!Contents::load(&seg).unwrap().header.hold.is_null());
            }
        }
    }

    #[test]
    fn only_one_reclaimer_owns_a_stale_lock() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join(".drain.lock"), "4294967294").unwrap();
        let owner = lock(root, true).unwrap();
        assert!(matches!(lock(root,true), Err(code) if code == BUSY));
        assert_eq!(fs::read_dir(root).unwrap().count(), 1);
        drop(owner);
        assert_eq!(fs::read_dir(root).unwrap().count(), 0);
    }
}
