//! The sender grants one presentation for each click. Solio stages its window and
//! claims one exclusive receipt; it may dispatch only after the sender presents that HWND.
use std::{
    fs, io::{self, Read}, os::windows::{ffi::OsStrExt, fs::{MetadataExt, OpenOptionsExt}, io::{AsRawHandle, FromRawHandle, OwnedHandle}},
    path::{Path, PathBuf}, ptr, sync::mpsc, thread, time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{ERROR_SHARING_VIOLATION, GENERIC_READ, GENERIC_WRITE, HANDLE, HWND, INVALID_HANDLE_VALUE, WAIT_OBJECT_0, WAIT_TIMEOUT},
    Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG},
    Storage::FileSystem::{FindCloseChangeNotification, FindFirstChangeNotificationW, FindNextChangeNotification, GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, DELETE, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_DELETE_ON_CLOSE, FILE_FLAG_OPEN_REPARSE_POINT, FILE_NOTIFY_CHANGE_FILE_NAME},
    System::Threading::{OpenProcess, QueryFullProcessImageNameW, WaitForMultipleObjects, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE},
    UI::WindowsAndMessaging::{GetAncestor, GetClassNameW, GetLayeredWindowAttributes, GetWindowThreadProcessId,
        IsIconic, IsWindowVisible, SetLayeredWindowAttributes, GA_ROOT, LWA_ALPHA},
};

pub const ACK_WAIT: Duration = Duration::from_secs(15);
const POLL: Duration = Duration::from_millis(20);
// A receiver may close its sibling handle without being able to write a marker.
const RECEIPT_RECHECK: Duration = Duration::from_millis(250);

struct ScreenRequest {
    pending: PathBuf,
    id: String,
    // Orphan cleanup may run while Solio is suspended, including after a full day.
    lease: Option<fs::File>,
    receiver_file: ReceiverFile,
}

#[derive(Debug, PartialEq, Eq)]
enum Presentation { Pending, Fallback, Shown }

impl ScreenRequest {
    fn new(root: &Path, topic: &str) -> io::Result<Self> {
        let mut random = [0u8; 16];
        let status = unsafe { BCryptGenRandom(ptr::null_mut(), random.as_mut_ptr(), 16, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
        if status != 0 { return Err(io::Error::other("screen request id")); }
        let id = format!("{:032x}", u128::from_be_bytes(random));
        let pending = root.join(format!("screen2-{topic}-{id}.pending"));
        fs::create_dir(&pending)?;
        // The kernel removes this file even on TerminateProcess. A receiver that
        // accepted before WorkBackup died can then release its invisible window.
        let create_files = || -> io::Result<_> {
            let owner = fs::OpenOptions::new().write(true).create_new(true)
                .access_mode(GENERIC_READ | GENERIC_WRITE | DELETE)
                .custom_flags(FILE_FLAG_DELETE_ON_CLOSE).open(pending.join("owner"))?;
            fs2::FileExt::try_lock_exclusive(&owner)?;
            // A read handle to this sibling cannot block retirement of the request directory.
            let receiver_file = ReceiverFile::identify(&fs::File::create_new(pending.with_extension("receiver"))?)?;
            fs::File::create_new(pending.join("open"))?;
            Ok((owner, receiver_file))
        };
        let (owner, receiver_file) = create_files().inspect_err(|_| retire(&pending))?;
        Ok(Self { pending, id, lease: Some(owner), receiver_file })
    }

    fn expire(&self) -> bool {
        // CREATE_NEW at the same name has one winner. Moving the same source to
        // two different names can race on Windows when both callers open it.
        let closed_to_offers = fs::File::create_new(self.pending.join("accepted")).is_ok();
        let _ = fs::File::create_new(self.pending.join("expired"));
        closed_to_offers
    }

    fn decide_presentation(&self, deadline: Instant, now: impl FnOnce() -> Instant, present: impl FnOnce() -> bool) -> Presentation {
        // A receipt alone authorizes nothing. Sample the monotonic clock *after*
        // reading it, so even a winning CREATE_NEW while the sender was paused
        // cannot reveal a window after the presentation deadline.
        let accepted = self.pending.join("accepted").is_file();
        if now() >= deadline {
            self.expire();
            Presentation::Fallback
        } else if !accepted {
            Presentation::Pending
        } else if present() {
            Presentation::Shown
        } else {
            Presentation::Fallback
        }
    }
}

impl Drop for ScreenRequest {
    fn drop(&mut self) {
        drop(self.lease.take());
        retire(&self.pending);
    }
}

#[cfg(test)]
thread_local! { static SHARING_RETRIES: std::cell::Cell<u32> = const { std::cell::Cell::new(0) }; }

fn retry_sharing(mut action: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    let end = Instant::now() + Duration::from_millis(250);
    loop {
        match action() {
            Err(e) if matches!(e.raw_os_error(), Some(5 | 32)) && Instant::now() < end => {
                #[cfg(test)]
                SHARING_RETRIES.set(SHARING_RETRIES.get() + 1);
                thread::sleep(Duration::from_millis(5));
            }
            result => return result,
        }
    }
}

// Mark only the handle we actually inspected. The receiver is an empty, normal
// file; a substituted junction, symlink, directory or nonempty file is unrelated.
fn unlink_receiver(path: &Path) -> io::Result<()> {
    use windows_sys::Win32::Storage::FileSystem::{SetFileInformationByHandle, FileDispositionInfo,
        FILE_DISPOSITION_INFO, FILE_FLAG_BACKUP_SEMANTICS, FILE_READ_ATTRIBUTES};
    let handle = match fs::OpenOptions::new().read(true).access_mode(DELETE | FILE_READ_ATTRIBUTES)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS).open(path) {
        Ok(handle) => handle,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    let meta = handle.metadata()?;
    if !meta.is_file() || meta.len() != 0 || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 { return Ok(()); }
    let disposition = FILE_DISPOSITION_INFO { DeleteFile: 1 };
    let result = unsafe { SetFileInformationByHandle(handle.as_raw_handle(), FileDispositionInfo,
        (&disposition as *const FILE_DISPOSITION_INFO).cast(), std::mem::size_of_val(&disposition) as u32) };
    if result != 0 { Ok(()) } else { Err(io::Error::last_os_error()) }
}

fn absent(path: &Path) -> bool {
    matches!(fs::symlink_metadata(path), Err(error) if error.kind() == io::ErrorKind::NotFound)
}

fn retire(pending: &Path) {
    let closed = pending.with_extension("closed");
    if pending == closed || retry_sharing(|| fs::rename(pending, &closed)).is_ok() {
        if !fs::symlink_metadata(&closed).is_ok_and(|m| m.is_dir() && m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0) { return; }
        if closed.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("screen-")) {
            // Old pending requests used empty subdirectories for both receipts.
            let _ = retry_sharing(|| fs::remove_dir(closed.join("ack")));
            let _ = retry_sharing(|| fs::remove_dir(closed.join("claim")));
            let _ = retry_sharing(|| fs::remove_dir(&closed));
            return;
        }
        if let Ok(entries) = fs::read_dir(&closed) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let Some(name) = name.to_str() else { continue };
                let temp = name.strip_prefix("offer-").and_then(|n| n.strip_suffix(".tmp")).is_some_and(|pid| pid.parse::<u32>().is_ok());
                if temp || matches!(name, "offer.tmp" | "owner" | "open" | "ready" | "accepted" | "expired" | "offer" | "shown" | "ack" | "failed") {
                    // The rename already retired the request. A locked marker keeps the
                    // closed directory discoverable for the next sweep.
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        // A third party can deny delete sharing. Keep the empty closed directory
        // as a retry marker; this click does not wait for the other process.
        if unlink_receiver(&closed.with_extension("receiver")).is_ok() {
            let _ = fs::remove_dir(&closed);
        }
    }
}

pub fn clean_interrupted(root: &Path) {
    if !fs::symlink_metadata(root).is_ok_and(|m| m.is_dir() && m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0) { return; }
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let v2 = name.starts_with("screen2-");
        let Some(stem) = name.strip_prefix("screen2-").or_else(|| name.strip_prefix("screen-")) else { continue };
        let Some((stem, extension)) = stem.rsplit_once('.') else { continue };
        let Some((topic, id)) = stem.split_once('-') else { continue };
        if !crate::notify::TOPICS.contains(&topic) || id.len() != 32 ||
            !id.bytes().all(|c| c.is_ascii_hexdigit() && (!v2 || !c.is_ascii_uppercase())) { continue; }
        if v2 && extension == "receiver" {
            // Older versions could remove both directory names after unlink
            // failed. A live sender always creates pending before the sibling.
            let path = entry.path();
            if absent(&path.with_extension("pending")) && absent(&path.with_extension("closed")) {
                let _ = unlink_receiver(&path);
            }
            continue;
        }
        if !matches!(extension, "pending" | "closed") { continue; }
        if extension == "closed" && !absent(&entry.path().with_extension("pending")) { continue; }
        let Ok(meta) = fs::symlink_metadata(entry.path()) else { continue };
        if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 { continue; }
        let old = meta.modified().ok().and_then(|at| at.elapsed().ok()).is_some_and(|age| age > Duration::from_secs(86400));
        if !old {
            // A new sender briefly has no owner file while creating its request.
            // Only reclaim a fresh v2 request with an explicit terminal outcome.
            if !v2 || !(extension == "closed" ||
                ["expired", "failed", "ack"].iter().any(|marker| fs::symlink_metadata(entry.path().join(marker))
                    .is_ok_and(|m| m.is_file() && m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0))) { continue; }
        }
        let path = entry.path();
        match fs::OpenOptions::new().read(true).write(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(path.join("owner")) {
            Ok(owner) if fs2::FileExt::try_lock_exclusive(&owner).is_ok() => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            _ => continue,
        }
        if v2 && extension == "pending" {
            // A locked child can also block the directory rename. Leave this orphan
            // visible to the next sweep instead of making a new click wait for it.
            let closed = path.with_extension("closed");
            if fs::rename(&path, &closed).is_ok() { retire(&closed); }
        } else {
            retire(&path);
        }
    }
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Offer { pid: u32, hwnd: String, staged: bool }

#[derive(PartialEq, Eq)]
struct ReceiverFile { volume: u32, index: u64 }

impl ReceiverFile {
    fn identify(file: &fs::File) -> io::Result<Self> {
        let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
        if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(Self { volume: info.dwVolumeSerialNumber, index: (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow) })
    }

    fn released(&self, pending: &Path) -> io::Result<bool> {
        let file = match fs::OpenOptions::new().read(true).share_mode(0).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(pending.with_extension("receiver")) {
            Ok(file) => file,
            Err(error) if error.raw_os_error() == Some(ERROR_SHARING_VIOLATION as i32) => return Ok(false),
            Err(error) => return Err(error),
        };
        if Self::identify(&file)? != *self { return Err(io::Error::other("screen receiver file replaced")); }
        Ok(true)
    }

    fn completion_after_release(&self, pending: &Path) -> Option<bool> {
        // A vanished/replaced receiver file or a failed ACK read cannot prove release
        // without delivery. Only an exclusive open of the verified file can.
        if !matches!(self.released(pending), Ok(true)) { return None; }
        acknowledged(pending).ok()
    }
}

fn acknowledged(pending: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(pending.join("ack")) {
        Ok(meta) if meta.is_file() && meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0 => Ok(true),
        Ok(_) => Err(io::Error::other("invalid screen receipt")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

struct Recipient { process: OwnedHandle, pid: u32, hwnd: HWND, staged: bool }

impl Recipient {
    fn read(pending: &Path, expected_exe: &Path, receiver_file: &ReceiverFile) -> Option<Self> {
        let file = fs::OpenOptions::new().read(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(pending.join("offer")).ok()?;
        let meta = file.metadata().ok()?;
        if !meta.is_file() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 || meta.len() > 512 { return None; }
        let offer: Offer = serde_json::from_reader(file.take(513)).ok()?;
        if !matches!(receiver_file.released(pending), Ok(false)) { return None; }
        if offer.pid == 0 || !offer.hwnd.bytes().all(|v| v.is_ascii_digit()) { return None; }
        let hwnd = offer.hwnd.parse::<usize>().ok()? as HWND;
        if hwnd.is_null() { return None; }
        let raw = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, 0, offer.pid) };
        if raw.is_null() { return None; }
        let process = unsafe { OwnedHandle::from_raw_handle(raw) };
        let mut image = vec![0u16; 32768];
        let mut count = image.len() as u32;
        if unsafe { QueryFullProcessImageNameW(raw, 0, image.as_mut_ptr(), &mut count) } == 0 { return None; }
        let image = String::from_utf16(&image[..count as usize]).ok()?;
        if crate::platform::key_path(Path::new(&image)) != crate::platform::key_path(expected_exe) { return None; }
        let recipient = Self { process, pid: offer.pid, hwnd, staged: offer.staged };
        recipient.prepared().then_some(recipient)
    }

    fn owns_window(&self) -> bool {
        let mut owner = 0;
        let mut class = [0u16; 64];
        unsafe {
            if WaitForSingleObject(self.process.as_raw_handle(), 0) != WAIT_TIMEOUT ||
                GetWindowThreadProcessId(self.hwnd, &mut owner) == 0 || owner != self.pid || GetAncestor(self.hwnd, GA_ROOT) != self.hwnd { return false; }
            let size = GetClassNameW(self.hwnd, class.as_mut_ptr(), class.len() as i32);
            size > 0 && class[..size as usize].iter().copied().eq("Chrome_WidgetWin_1".encode_utf16())
        }
    }

    fn alpha(&self) -> Option<u8> {
        let mut flags = 0;
        let mut alpha = 0;
        let ok = unsafe { GetLayeredWindowAttributes(self.hwnd, ptr::null_mut(), &mut alpha, &mut flags) };
        (ok != 0 && flags & LWA_ALPHA != 0).then_some(alpha)
    }

    fn shown(&self) -> bool {
        unsafe { IsWindowVisible(self.hwnd) != 0 && IsIconic(self.hwnd) == 0 }
    }

    fn prepared(&self) -> bool {
        self.owns_window() && self.shown() &&
            if self.staged { self.alpha() == Some(0) } else { self.alpha().is_none_or(|alpha| alpha == 255) }
    }

    fn present(&self, request: &ScreenRequest) -> bool {
        matches!(request.receiver_file.released(&request.pending), Ok(false)) && self.prepared() &&
            (!self.staged || unsafe { SetLayeredWindowAttributes(self.hwnd, 0, 255, LWA_ALPHA) } != 0)
    }

    fn withdraw(&self) -> bool {
        // Main may already have hidden the window and removed WS_EX_LAYERED,
        // in which case no native opacity change is needed to grant fallback.
        !self.staged || !self.owns_window() || !self.shown() || self.alpha() == Some(0) ||
            unsafe { SetLayeredWindowAttributes(self.hwnd, 0, 0, LWA_ALPHA) } != 0
    }
}

// A notification only wakes the state checks. It never grants a window or extends its deadline.
struct RequestChanges(HANDLE);

impl RequestChanges {
    fn watch(directory: &Path) -> Self {
        let path: Vec<_> = directory.as_os_str().encode_wide().chain(Some(0)).collect();
        Self(unsafe { FindFirstChangeNotificationW(path.as_ptr(), 0, FILE_NOTIFY_CHANGE_FILE_NAME) })
    }

    fn wait(&mut self, timeout: Duration, process: Option<&OwnedHandle>) {
        if self.0 != INVALID_HANDLE_VALUE {
            let handles = [self.0, process.map_or(ptr::null_mut(), |p| p.as_raw_handle())];
            let count = if process.is_some() { 2 } else { 1 };
            let millis = timeout.as_nanos().div_ceil(1_000_000) as u32;
            let result = unsafe { WaitForMultipleObjects(count, handles.as_ptr(), 0, millis) };
            if result == WAIT_TIMEOUT || result == WAIT_OBJECT_0 + 1 { return; }
            if result == WAIT_OBJECT_0 && unsafe { FindNextChangeNotification(self.0) } != 0 { return; }
            // Revert to polling if the filesystem stops providing notifications.
            self.close();
        }
        let fallback = if process.is_some() { Duration::from_millis(50) } else { POLL };
        thread::sleep(timeout.min(fallback));
    }

    fn close(&mut self) {
        if self.0 != INVALID_HANDLE_VALUE {
            unsafe { FindCloseChangeNotification(self.0) };
            self.0 = INVALID_HANDLE_VALUE;
        }
    }
}

impl Drop for RequestChanges {
    fn drop(&mut self) { self.close(); }
}

pub fn deliver(root: &Path, topic: &str, wait: Duration, expected_exe: &Path,
    open: impl FnOnce(String) -> Result<(), String> + Send + 'static) -> bool {
    let Some(address) = crate::host::solio_address(topic) else { return false };
    let Ok(request) = ScreenRequest::new(root, topic) else { return false };
    let address = format!("{address}&ack={}", request.id);
    let deadline = Instant::now() + wait;
    // Arm before launching Solio. Drop the watch before retiring the request directory.
    let mut changes = RequestChanges::watch(&request.pending);
    let (tx, rx) = mpsc::sync_channel(1);
    if thread::Builder::new().spawn(move || { let _ = tx.send(open(address)); }).is_err() { return false; }
    let mut recipient: Option<Recipient> = None;
    let mut launch_finished = false;
    loop {
        if request.pending.join("failed").is_file() { return false; }
        if !launch_finished {
            match rx.try_recv() {
                Ok(Err(_)) => return false,
                Err(mpsc::TryRecvError::Empty) => {}
                _ => launch_finished = true,
            }
        }
        match request.decide_presentation(deadline, Instant::now, || recipient.as_ref().is_some_and(|window| window.present(&request))) {
            Presentation::Fallback => return false,
            Presentation::Shown => break,
            Presentation::Pending => {}
        }
        if recipient.is_none() {
            if let Some(window) = Recipient::read(&request.pending, expected_exe, &request.receiver_file) {
                if fs::File::create_new(request.pending.join("ready")).is_err() { return false; }
                recipient = Some(window);
            }
        }
        let interval = if launch_finished { RECEIPT_RECHECK } else { POLL };
        changes.wait(interval.min(deadline.saturating_duration_since(Instant::now())), None);
    }
    let Some(window) = recipient else { return false };
    if fs::File::create_new(request.pending.join("shown")).is_err() { return !window.withdraw(); }
    // After presentation, a suspended process is still the owner of a real visible
    // window. Reassigning on time alone would create the very duplicate we prevent.
    loop {
        if matches!(acknowledged(&request.pending), Ok(true)) { return true; }
        // Main publishes failed only after rolling its staged window back before
        // IPC. Its normal opacity must remain intact for a subsequent tray open.
        if request.pending.join("failed").is_file() { return false; }
        // A receiver closes this FD only after ACK, or after restoring the
        // window when IPC failed. This signal still works on a full volume.
        // Re-read ACK after obtaining an exclusive handle: it may have been
        // recorded between this iteration's first check and the close.
        if let Some(received) = request.receiver_file.completion_after_release(&request.pending) { return received; }
        if !window.owns_window() { return matches!(acknowledged(&request.pending), Ok(true)); }
        changes.wait(RECEIPT_RECHECK, Some(&window.process));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};
    mod process {
        include!(concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/screen-handoff-process.rs"));
        include!(concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/screen-handoff-deadline.rs"));
    }

    #[test]
    fn file_notifications_rearm_for_the_next_receipt_and_release_the_directory() {
        let request = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let directory = request.pending.clone();
        let mut changes = RequestChanges::watch(&directory);
        assert_ne!(changes.0, INVALID_HANDLE_VALUE);
        for marker in ["ready", "ack"] {
            fs::File::create_new(directory.join(marker)).unwrap();
            assert_eq!(unsafe { WaitForSingleObject(changes.0, 1000) }, WAIT_OBJECT_0, "{marker}");
            changes.wait(Duration::ZERO, None);
        }
        drop(changes);
        drop(request);
        assert!(!directory.exists());
        let mut missing = RequestChanges::watch(&directory);
        assert_eq!(missing.0, INVALID_HANDLE_VALUE);
        missing.wait(Duration::ZERO, None);
    }

    #[test]
    fn a_sweep_never_waits_on_locked_terminal_markers_and_reaps_them_later() {
        use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE};

        let fixture = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let root = &fixture.pending;
        let pending = root.join("screen2-restore-00000000000000000000000000000001.pending");
        let closed = pending.with_extension("closed");
        for (request, has_owner) in [(&closed, false), (&pending, false), (&pending, true)] {
            fs::create_dir(request).unwrap();
            if has_owner { fs::File::create_new(request.join("owner")).unwrap(); }
            let ack = request.join("ack");
            fs::File::create_new(&ack).unwrap();
            fs::File::create_new(request.join("shown")).unwrap();
            let held = fs::OpenOptions::new().read(true)
                .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE).open(&ack).unwrap();

            SHARING_RETRIES.set(0);
            clean_interrupted(root);
            let locked_retries = SHARING_RETRIES.get();
            assert!(ack.is_file());
            if request == &closed { assert!(!closed.join("shown").exists()); }
            drop(held);
            clean_interrupted(root);
            assert!(!pending.exists() && !closed.exists());
            assert_eq!(locked_retries, 0, "locked {request:?}, owner file present: {has_owner}");
        }
    }

    #[test]
    fn a_later_sweep_reaps_a_receiver_locked_by_an_unrelated_process() {
        const LOCK_PATH: &str = "SWB_TEST_NO_DELETE_SHARE_RECEIVER";
        const RESTART: &str = "SWB_TEST_RESTART_SCREEN_CLEANUP";
        if let Some(root) = std::env::var_os(RESTART) {
            let root = PathBuf::from(root);
            let before = Instant::now();
            clean_interrupted(&root);
            fs::write(root.join("shown"), format!("{:?}", before.elapsed())).unwrap();
            return;
        }
        if let Some(path) = std::env::var_os(LOCK_PATH) {
            use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE};
            let path = PathBuf::from(path);
            let _holder = fs::OpenOptions::new().read(true).share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE).open(&path).unwrap();
            fs::File::create_new(path.parent().unwrap().join("ready")).unwrap();
            io::stdin().read_to_end(&mut Vec::new()).unwrap();
            return;
        }
        let fixture = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let root = &fixture.pending;
        let request = ScreenRequest::new(root, "restore").unwrap();
        let pending = request.pending.clone();
        let sibling = pending.with_extension("receiver");
        let closed = pending.with_extension("closed");
        let mut child = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "screen_handoff::tests::a_later_sweep_reaps_a_receiver_locked_by_an_unrelated_process"])
            .env(LOCK_PATH, &sibling).stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::null()).spawn().unwrap();
        let limit = Instant::now() + Duration::from_secs(8);
        while !root.join("ready").is_file() {
            assert!(Instant::now() < limit && child.try_wait().unwrap().is_none());
            thread::sleep(POLL);
        }
        let start = Instant::now();
        drop(request);
        let retirement = start.elapsed();
        assert!(!pending.exists() && sibling.is_file());
        let sweep = Instant::now();
        clean_interrupted(root);
        let locked_sweep = sweep.elapsed();
        let kept_tombstone = closed.is_dir();
        drop(child.stdin.take());
        assert!(child.wait().unwrap().success());
        // Old builds could leave only the zero-length sibling. Recover both
        // generations in a fresh process with no memory of either request.
        let older = root.join("screen2-status-000000000000000000000000000000ff.receiver");
        fs::File::create_new(&older).unwrap();
        assert!(std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "screen_handoff::tests::a_later_sweep_reaps_a_receiver_locked_by_an_unrelated_process"])
            .env(RESTART, root).stdout(std::process::Stdio::null()).status().unwrap().success());
        let restarted = fs::read_to_string(root.join("shown")).unwrap();
        eprintln!("non-delete-sharing holder: retire={retirement:?}, locked sweep={locked_sweep:?}, restarted sweep={restarted}, kept tombstone={kept_tombstone}, leftover={}", sibling.exists());
        assert!(!sibling.exists() && !closed.exists(), "released receiver survived the next cleanup");
        assert!(!older.exists(), "standalone receiver from a previous build survived restart");
        assert!(kept_tombstone, "a locked retirement remains discoverable");
    }

    #[test]
    fn legacy_orphan_recovery_preserves_live_requests_and_unrelated_entries() {
        let fixture = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let root = &fixture.pending;
        let orphan = root.join("screen2-status-00000000000000000000000000000001.receiver");
        fs::File::create_new(&orphan).unwrap();
        let live = ScreenRequest::new(root, "move").unwrap();
        fs::File::create_new(live.pending.join("expired")).unwrap();
        // Neither an old closed marker nor a competing cleanup may steal from a live sender.
        let competing = live.pending.with_extension("closed");
        fs::create_dir(&competing).unwrap();
        let starting = root.join("screen2-restore-00000000000000000000000000000002.pending");
        fs::create_dir(&starting).unwrap();
        fs::File::create_new(starting.with_extension("receiver")).unwrap();
        let keep = [
            ("screen2-status-00000000000000000000000000000003.receiver", "other data"),
            ("screen2-status-0000000000000000000000000000000A.receiver", ""),
            ("screen2-unknown-00000000000000000000000000000004.receiver", ""),
            ("screen-status-00000000000000000000000000000005.receiver", ""),
            ("screen2-status-00000000000000000000000000000006.receiver.tmp", ""),
        ];
        for (name, contents) in keep { fs::write(root.join(name), contents).unwrap(); }
        let junction = root.join("screen2-status-00000000000000000000000000000007.receiver");
        let target = root.join("elsewhere");
        fs::create_dir(&target).unwrap();
        let outside = target.join("screen2-status-00000000000000000000000000000008.receiver");
        fs::File::create_new(&outside).unwrap();
        assert!(std::process::Command::new("cmd").args(["/d", "/c", "mklink", "/J"])
            .arg(&junction).arg(&target).output().unwrap().status.success());
        clean_interrupted(&junction);
        clean_interrupted(root);
        assert!(absent(&orphan));
        assert!(live.pending.with_extension("receiver").is_file() && competing.is_dir());
        assert!(starting.with_extension("receiver").is_file() && starting.is_dir());
        assert!(junction.is_dir() && outside.is_file(), "never traverse or remove a junction");
        for (name, contents) in keep {
            assert_eq!(fs::read_to_string(root.join(name)).unwrap(), contents);
            fs::remove_file(root.join(name)).unwrap();
        }
        fs::remove_dir(junction).unwrap();
        fs::remove_file(outside).unwrap();
        fs::remove_dir(target).unwrap();
        fs::remove_dir(competing).unwrap();
        fs::remove_file(starting.with_extension("receiver")).unwrap();
        fs::remove_dir(starting).unwrap();
    }

    #[test]
    fn a_suspended_receivers_sibling_handle_does_not_block_request_cleanup() {
        let fixture = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let root = &fixture.pending;
        let starting = root.join("screen2-status-00000000000000000000000000000000.pending");
        fs::create_dir(&starting).unwrap();
        let mut request = ScreenRequest::new(root, "restore").unwrap();
        fs::File::create_new(request.pending.join("expired")).unwrap();
        clean_interrupted(root);
        assert!(request.pending.exists(), "live sender still owns the request");
        let sibling = request.pending.with_extension("receiver");
        let held = fs::File::open(&sibling).unwrap();
        drop(request.lease.take());
        clean_interrupted(root);
        assert!(!request.pending.exists() && !request.pending.with_extension("closed").exists());
        drop(held);
        assert!(!sibling.exists());
        assert!(starting.exists(), "a fresh directory without a decision is still starting");
        fs::remove_dir(starting).unwrap();
    }

    #[test]
    fn cross_process_offer_release_distinguishes_failed_ipc_from_an_ack() {
        const CHILD: &str = "SWB_TEST_SCREEN_OFFER_DIR";
        const SUCCESS: &str = "SWB_TEST_SCREEN_OFFER_SUCCESS";
        let wait_for = |marker: &Path| {
            let limit = Instant::now() + Duration::from_secs(8);
            while !marker.is_file() {
                assert!(Instant::now() < limit, "missing {}", marker.display());
                thread::sleep(POLL);
            }
        };
        if let Some(directory) = std::env::var_os(CHILD) {
            let folder = PathBuf::from(directory);
            let lease = fs::File::open(folder.with_extension("receiver")).unwrap();
            fs::File::create_new(folder.join("offer")).unwrap();
            wait_for(&folder.join("ready"));
            if std::env::var_os(SUCCESS).is_some() {
                fs::File::create_new(folder.join("ack")).unwrap();
            }
            // Even an ACK can become visible before the holder closes its FD.
            fs::File::create_new(folder.join("accepted")).unwrap();
            wait_for(&folder.join("shown"));
            drop(lease);
            return;
        }
        for delivered in [false, true] {
            let request = ScreenRequest::new(&std::env::temp_dir(), "move").unwrap();
            let dir = &request.pending;
            let mut command = std::process::Command::new(std::env::current_exe().unwrap());
            command.args(["--exact", "screen_handoff::tests::cross_process_offer_release_distinguishes_failed_ipc_from_an_ack"])
                .env(CHILD, dir).env_remove(SUCCESS).stdout(std::process::Stdio::null());
            if delivered { command.env(SUCCESS, "1"); }
            let mut child = command.spawn().unwrap();
            wait_for(&dir.join("offer"));
            let verified = &request.receiver_file;
            assert!(!verified.released(dir).unwrap(), "the other process still owns the offer");
            assert!(!acknowledged(dir).unwrap());
            fs::File::create_new(dir.join("ready")).unwrap();
            wait_for(&dir.join("accepted"));
            assert_eq!(acknowledged(dir).unwrap(), delivered);
            assert_eq!(verified.completion_after_release(dir), None);
            fs::File::create_new(dir.join("shown")).unwrap();
            assert!(child.wait().unwrap().success());
            assert_eq!(verified.completion_after_release(dir), Some(delivered));
            let sibling = dir.with_extension("receiver");
            fs::rename(&sibling, dir.join("offer.tmp")).unwrap();
            assert_eq!(verified.released(dir).unwrap_err().kind(), io::ErrorKind::NotFound);
            fs::File::create_new(sibling).unwrap();
            assert_eq!(verified.completion_after_release(dir), None, "a replacement is not the issued receiver file");
        }
    }

    #[test]
    fn killing_the_sender_releases_its_lease() {
        const CHILD_ROOT: &str = "SWB_TEST_SCREEN_OWNER_ROOT";
        if let Some(root) = std::env::var_os(CHILD_ROOT) {
            let root = PathBuf::from(root);
            let request = ScreenRequest::new(&root, "move").unwrap();
            fs::write(root.join("offer.tmp"), &request.id).unwrap();
            fs::rename(root.join("offer.tmp"), root.join("ready")).unwrap();
            thread::sleep(Duration::from_secs(30));
            return;
        }
        let fixture = ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
        let mut child = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "screen_handoff::tests::killing_the_sender_releases_its_lease"])
            .env(CHILD_ROOT, &fixture.pending).stdout(std::process::Stdio::null()).spawn().unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        let ready = fixture.pending.join("ready");
        while !ready.is_file() && Instant::now() < deadline { thread::sleep(POLL); }
        let pending = fs::read_to_string(ready).ok().map(|id| fixture.pending.join(format!("screen2-move-{id}.pending")));
        let alive = pending.as_ref().is_some_and(|p| p.join("owner").is_file());
        child.kill().unwrap();
        child.wait().unwrap();
        let pending = pending.expect("sender created a request");
        assert!(alive && !pending.join("owner").exists(), "the kernel must release the sender lease on process exit");
        retire(&pending);
    }

    #[test]
    fn ack_and_timeout_compete_for_exactly_one_click() {
        let root = std::env::temp_dir();
        for _ in 0..128 {
            let request = ScreenRequest::new(&root, "restore").unwrap();
            let marker = request.pending.clone();
            let receiver_path = marker.clone();
            let barrier = Arc::new(Barrier::new(2));
            let other = barrier.clone();
            let receiver = thread::spawn(move || {
                other.wait();
                fs::File::create_new(receiver_path.join("accepted")).is_ok()
            });
            barrier.wait();
            let expiry_claimed = request.expire();
            assert_ne!(expiry_claimed, receiver.join().unwrap());
            assert!(marker.join("accepted").is_file());
            assert!(marker.join("expired").is_file());
            let end = Instant::now();
            assert_eq!(request.decide_presentation(end, || end, || panic!("late presentation")), Presentation::Fallback);
            drop(request);
            assert!(!marker.exists());
            assert!(!marker.with_extension("closed").exists());
            assert!(fs::File::create_new(marker.join("accepted")).is_err());
        }
    }

    #[test]
    fn a_receipt_must_be_observed_before_the_deadline_to_present() {
        let root = std::env::temp_dir();
        let deadline = Instant::now();
        let tick = Duration::from_nanos(1);
        for late in [deadline, deadline + tick] {
            let request = ScreenRequest::new(&root, "move").unwrap();
            fs::File::create_new(request.pending.join("accepted")).unwrap();
            let decision = request.decide_presentation(deadline, || late, || panic!("late HWND reveal"));
            assert_eq!(decision, Presentation::Fallback);
            assert!(request.pending.join("expired").is_file());
        }
        let racing = ScreenRequest::new(&root, "move").unwrap();
        let decision = racing.decide_presentation(deadline, || {
            // Electron finishes CREATE_NEW while the sender has not yet recorded
            // expiration. Reaching that path first must not call native present.
            fs::File::create_new(racing.pending.join("accepted")).unwrap();
            deadline + tick
        }, || panic!("racing HWND reveal"));
        assert_eq!(decision, Presentation::Fallback);
        assert!(racing.pending.join("expired").is_file());

        let timely = ScreenRequest::new(&root, "move").unwrap();
        fs::File::create_new(timely.pending.join("accepted")).unwrap();
        let clock = std::cell::Cell::new(deadline - tick);
        let decision = timely.decide_presentation(deadline, || clock.get(), || {
            // The grant happened in time. Completing presentation after a pause
            // cannot revoke that grant or authorize an emergency window.
            clock.set(deadline + tick);
            true
        });
        assert_eq!(decision, Presentation::Shown);
        assert!(clock.get() > deadline);
        assert!(!timely.pending.join("expired").exists());
    }

    #[test]
    fn a_visible_receiver_acknowledges_only_its_topic_and_late_replies_expire() {
        let root = std::env::temp_dir();
        let executable = std::env::current_exe().unwrap();
        let target = root.clone();
        let (tx, rx) = mpsc::channel();
        let delivered = deliver(&root, "move", Duration::from_millis(300), &executable, move |url| {
            let id = url.strip_prefix("synk-solio:backup?topic=move&ack=").unwrap();
            assert_eq!(id.len(), 32);
            assert!(id.bytes().all(|c| c.is_ascii_hexdigit()));
            let pending = target.join(format!("screen2-move-{id}.pending"));
            assert!(pending.join("open").is_file());
            assert!(!target.join(format!("screen2-restore-{id}.pending")).exists());
            assert!(!target.join(format!("screen-move-{id}.pending")).exists());
            let invalid = serde_json::json!({"pid":std::process::id(),"hwnd":"0","staged":true});
            fs::write(pending.join("offer"), invalid.to_string()).unwrap();
            fs::write(pending.join("ack"), b"").unwrap();
            tx.send(pending).unwrap();
            Ok(())
        });
        assert!(!delivered, "an unverified HWND or unsolicited ACK may not suppress fallback");
        let stale = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(fs::File::create_new(stale.join("accepted")).is_err());
        let (opened, attempted) = mpsc::channel();
        assert!(!deliver(&root, "other", Duration::from_millis(30), &executable, move |_| {
            let _ = opened.send(());
            Ok(())
        }));
        assert_eq!(attempted.recv_timeout(Duration::from_secs(1)), Err(mpsc::RecvTimeoutError::Disconnected));
        assert!(!deliver(&root, "restore", ACK_WAIT, &executable, |_| Err("OPEN_FAILED".into())));
    }

}
