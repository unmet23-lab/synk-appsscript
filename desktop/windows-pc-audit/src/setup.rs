//! Preserve the backup installer's UAC prompt, argument allowlist and wait.
use crate::win_util::to_wide_null;
use std::{
    mem::size_of,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    path::Path,
    ptr,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{GetLastError, ERROR_CANCELLED, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::{
        Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
        Threading::{GetExitCodeProcess, WaitForSingleObject},
    },
    UI::{
        Shell::{
            ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS,
            SHELLEXECUTEINFOW,
        },
        WindowsAndMessaging::SW_SHOWNORMAL,
    },
};
fn setup_name(path: &str) -> bool {
    let Some(version) = Path::new(path)
        .file_name()
        .and_then(|v| v.to_str())
        .and_then(|s| s.strip_prefix("SynkWorkBackup-"))
        .and_then(|s| s.strip_suffix("-setup.exe"))
    else {
        return false;
    };
    version.split('.').count() == 3
        && version.split('.').all(|s| {
            (1..=6).contains(&s.len())
                && (s == "0" || !s.starts_with('0'))
                && s.bytes().all(|b| b.is_ascii_digit())
        })
}
pub fn start(path: &str, quiet: bool) -> Result<Option<OwnedHandle>, String> {
    if !setup_name(path) {
        return Err("EINVAL".into());
    }
    let verb = to_wide_null("runas");
    let name = to_wide_null(path);
    let args = to_wide_null(if quiet { "/S" } else { "/P /R" });
    let mut exec = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        // The app explains a failed start itself. Without NO_UI, Windows adds its own
        // error box and this worker waits until somebody closes it.
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: verb.as_ptr(),
        lpFile: name.as_ptr(),
        lpParameters: args.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..Default::default()
    };
    unsafe {
        if CoInitializeEx(ptr::null(), COINIT_APARTMENTTHREADED as u32) < 0 {
            return Err("EIO".into());
        }
        let started = ShellExecuteExW(&mut exec);
        let err = GetLastError();
        CoUninitialize();
        if started == 0 {
            return if err == ERROR_CANCELLED {
                Ok(None)
            } else {
                Err(format!("setup-launch-failed:{err}"))
            };
        }
        if exec.hProcess.is_null() {
            return Err("EIO".into());
        }
        Ok(Some(OwnedHandle::from_raw_handle(exec.hProcess)))
    }
}
pub fn wait(
    process: &OwnedHandle,
    deadline: Option<Instant>,
    cancelled: impl Fn() -> bool,
) -> Result<i32, &'static str> {
    const POLL: Duration = Duration::from_millis(50);
    loop {
        if cancelled() {
            return Err("cancelled");
        }
        let remaining = deadline.map_or(POLL, |end| end.saturating_duration_since(Instant::now()));
        if remaining.is_zero() {
            return Err("timeout");
        }
        let ms = remaining.min(POLL).as_millis().max(1) as u32;
        match unsafe { WaitForSingleObject(process.as_raw_handle(), ms) } {
            WAIT_TIMEOUT => continue,
            WAIT_OBJECT_0 => break,
            _ => return Err("EIO"),
        }
    }
    let mut code = 0;
    if unsafe { GetExitCodeProcess(process.as_raw_handle(), &mut code) } == 0 {
        return Err("EIO");
    }
    Ok(code as i32)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_release_names() {
        assert!(setup_name(r"C:\temp\SynkWorkBackup-0.8.7-setup.exe"));
        assert!(!setup_name(r"C:\temp\SynkWorkBackup-0.8.7.exe"));
        assert!(!setup_name(r"C:\temp\SynkWorkBackup-0.8.a-setup.exe"));
    }
}
