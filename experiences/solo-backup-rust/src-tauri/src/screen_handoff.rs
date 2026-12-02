//! Per-click acknowledgement of a visible Solio window. No listener or UI lock is held.
use std::{
    fs, io, os::windows::fs::MetadataExt,
    path::{Path, PathBuf}, sync::mpsc, thread, time::{Duration, Instant},
};
use windows_sys::Win32::{Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG},
    Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT};

pub const ACK_WAIT: Duration = Duration::from_secs(15);

struct ScreenRequest {
    pending: PathBuf,
    ack: PathBuf,
    id: String,
}

impl ScreenRequest {
    fn new(root: &Path, topic: &str) -> io::Result<Self> {
        let mut random = [0u8; 16];
        let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), random.as_mut_ptr(), 16, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
        if status != 0 { return Err(io::Error::other("screen request id")); }
        let id = format!("{:032x}", u128::from_be_bytes(random));
        let pending = root.join(format!("screen-{topic}-{id}.pending"));
        let ack = pending.join("ack");
        fs::create_dir(&pending)?;
        Ok(Self { pending, ack, id })
    }

    fn finish(self) -> bool {
        // Removing an EMPTY directory races atomically with creating a child in that
        // directory. Two renames of the same open file can both succeed on Windows.
        fs::remove_dir(&self.pending).is_err() && self.ack.is_dir()
    }
}
impl Drop for ScreenRequest {
    fn drop(&mut self) {
        let _ = fs::remove_dir(&self.ack);
        let _ = fs::remove_dir(&self.pending);
    }
}

// A killed sender cannot run Drop. Remove only our own old empty directories and their
// single empty ACK child. Never traverse a reparse point or recursively delete anything.
pub fn clean_interrupted(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some((topic, id)) = name.to_str().and_then(|s| s.strip_prefix("screen-"))
            .and_then(|s| s.strip_suffix(".pending")).and_then(|s| s.split_once('-')) else { continue };
        if !crate::notify::TOPICS.contains(&topic) || id.len() != 32 || !id.bytes().all(|c| c.is_ascii_hexdigit()) { continue; }
        let Ok(meta) = fs::symlink_metadata(entry.path()) else { continue };
        if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
            !meta.modified().ok().and_then(|at| at.elapsed().ok()).is_some_and(|age| age > Duration::from_secs(86400)) { continue; }
        let _ = fs::remove_dir(entry.path().join("ack"));
        let _ = fs::remove_dir(entry.path());
    }
}

pub fn deliver(root: &Path, topic: &str, wait: Duration, open: impl FnOnce(String) -> Result<(), String> + Send + 'static) -> bool {
    let Some(address) = crate::host::solio_address(topic) else { return false };
    let Ok(request) = ScreenRequest::new(root, topic) else { return false };
    let address = format!("{address}&ack={}", request.id);
    let deadline = Instant::now() + wait;
    let (tx, rx) = mpsc::sync_channel(1);
    // ShellExecute can itself wait on the handler. Count that time against the same deadline.
    if thread::Builder::new().spawn(move || { let _ = tx.send(open(address)); }).is_err() { return false; }
    loop {
        if request.ack.is_dir() { return true; }
        if matches!(rx.try_recv(), Ok(Err(_))) || Instant::now() >= deadline { return request.finish(); }
        thread::sleep(Duration::from_millis(40).min(deadline.saturating_duration_since(Instant::now())));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};

    #[test]
    fn ack_and_timeout_compete_for_exactly_one_click() {
        let root = std::env::temp_dir();
        for _ in 0..128 {
            let request = ScreenRequest::new(&root, "restore").unwrap();
            let pending = request.pending.clone();
            let ack = request.ack.clone();
            let marker = pending.clone();
            let barrier = Arc::new(Barrier::new(2));
            let other = barrier.clone();
            let receiver = thread::spawn(move || {
                other.wait();
                fs::create_dir(ack).is_ok()
            });
            barrier.wait();
            let received = request.finish();
            assert_eq!(received, receiver.join().unwrap());
            assert!(!marker.exists());
        }
    }

    #[test]
    fn a_visible_receiver_acknowledges_only_its_topic_and_late_replies_expire() {
        let root = std::env::temp_dir();
        let target = root.clone();
        assert!(deliver(&root, "move", Duration::from_secs(5), move |url| {
            let id = url.strip_prefix("synk-solio:backup?topic=move&ack=").unwrap();
            assert_eq!(id.len(), 32);
            assert!(id.bytes().all(|c| c.is_ascii_hexdigit()));
            let pending = target.join(format!("screen-move-{id}.pending"));
            assert!(!pending.with_file_name(format!("screen-restore-{id}.pending")).exists());
            fs::create_dir(pending.join("ack")).unwrap();
            Ok(())
        }));
        let (tx, rx) = mpsc::channel();
        let target = root.clone();
        assert!(!deliver(&root, "status", Duration::from_millis(60), move |url| {
            let (_, id) = url.split_once("&ack=").unwrap();
            tx.send(target.join(format!("screen-status-{id}.pending"))).unwrap();
            Ok(()) // URI launch alone (also an older Solio) never acknowledges the screen.
        }));
        let stale = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(fs::create_dir(stale.join("ack")).is_err());
        assert!(!deliver(&root, "other", ACK_WAIT, |_| panic!("invalid topic")));
        assert!(!deliver(&root, "restore", ACK_WAIT, |_| Err("OPEN_FAILED".into())));
    }
}
