// Runs only inside the Rust unit-test binary. Every process handle below is the
// handle returned by spawn for this fixture's own, isolated Electron child.
use std::{
    fs,
    io::Write,
    os::windows::io::AsRawHandle,
    path::Path,
    process::{Child, Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{ERROR_SHARING_VIOLATION, HANDLE, HWND},
    UI::WindowsAndMessaging::{
        GetLayeredWindowAttributes, GetWindowLongW, GetWindowThreadProcessId, IsIconic, IsWindow,
        IsWindowVisible, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED,
    },
};

#[link(name = "ntdll")]
extern "system" {
    fn NtSuspendProcess(process: HANDLE) -> i32;
    fn NtResumeProcess(process: HANDLE) -> i32;
}

struct Receiver(Child);

impl Receiver {
    fn start(runtime: &std::ffi::OsStr, mode: &str, dir: &Path) -> Self {
        if let Some(output) = std::env::var_os("SWB_SCREEN_EVIDENCE") {
            fs::create_dir_all(output).expect("create screen capture directory");
        }
        let fixture =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/screen-handoff.test.cjs");
        Self(
            Command::new(runtime)
                .arg(fixture)
                .arg(mode)
                .arg(dir)
                .env("APPDATA", dir)
                .env("LOCALAPPDATA", dir)
                .env_remove("ELECTRON_RUN_AS_NODE")
                .stdin(Stdio::piped())
                .spawn()
                .expect("start isolated screen fixture"),
        )
    }

    fn send_uri(&mut self, uri: &str) {
        self.0
            .stdin
            .take()
            .expect("fixture stdin")
            .write_all(uri.as_bytes())
            .unwrap();
    }

    fn suspend(&self) {
        assert_eq!(
            unsafe { NtSuspendProcess(self.0.as_raw_handle()) },
            0,
            "suspend fixture process"
        );
    }

    fn resume(&self) {
        assert_eq!(
            unsafe { NtResumeProcess(self.0.as_raw_handle()) },
            0,
            "resume fixture process"
        );
    }

    fn wait_for(&mut self, file: &Path, limit: Duration) {
        let end = Instant::now() + limit;
        while !file.is_file() {
            assert!(
                self.0.try_wait().unwrap().is_none(),
                "receiver exited before {}",
                file.display()
            );
            assert!(
                Instant::now() < end,
                "fixture did not reach {}",
                file.display()
            );
            thread::sleep(Duration::from_millis(5));
        }
    }

    fn hwnd(&self, file: &Path) -> HWND {
        let hwnd = fs::read_to_string(file)
            .unwrap()
            .trim()
            .parse::<usize>()
            .unwrap() as HWND;
        let mut owner = 0;
        assert_ne!(unsafe { IsWindow(hwnd) }, 0, "fixture HWND is live");
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut owner);
        }
        assert_eq!(owner, self.0.id(), "HWND belongs to this exact fixture");
        hwnd
    }
}

impl Drop for Receiver {
    fn drop(&mut self) {
        if self.0.try_wait().ok().flatten().is_none() {
            let _ = self.0.kill();
        }
        let _ = self.0.wait();
    }
}

#[derive(serde::Serialize)]
struct WindowState {
    shown: bool,
    minimized: bool,
    layered: bool,
    alpha: Option<u8>,
    layer_flags: u32,
}

impl WindowState {
    fn read(hwnd: HWND) -> Self {
        let shown = unsafe { IsWindowVisible(hwnd) != 0 };
        let minimized = unsafe { IsIconic(hwnd) != 0 };
        let layered = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_LAYERED != 0 };
        let (mut value, mut flags) = (255u8, 0u32);
        let alpha = if layered
            && unsafe {
                GetLayeredWindowAttributes(hwnd, std::ptr::null_mut(), &mut value, &mut flags)
            } != 0
            && flags & LWA_ALPHA != 0
        {
            Some(value)
        } else {
            None
        };
        Self {
            shown,
            minimized,
            layered,
            alpha,
            layer_flags: flags,
        }
    }
    fn visible(&self) -> bool {
        self.shown && !self.minimized && self.alpha != Some(0)
    }
}

fn evidence(mode: &str, value: serde_json::Value) {
    eprintln!("screen handoff {mode}: {value}");
    if let Some(dir) = std::env::var_os("SWB_SCREEN_EVIDENCE") {
        fs::write(
            Path::new(&dir).join(format!("{mode}.json")),
            serde_json::to_vec_pretty(&value).unwrap(),
        )
        .unwrap();
    }
}

// Chromium can hold its private profile open briefly after the Electron fixture exits.
fn remove_finished_profiles(root: &Path, timeout: Duration) -> std::io::Result<()> {
    let deadline = Instant::now() + timeout;
    loop {
        match fs::remove_dir_all(root) {
            Err(error) if error.raw_os_error() == Some(ERROR_SHARING_VIOLATION as i32) => {
                let remaining = deadline.saturating_duration_since(Instant::now());
                if remaining.is_zero() {
                    return Err(error);
                }
                thread::sleep(remaining.min(Duration::from_millis(100)));
            }
            result => return result,
        }
    }
}

#[test]
fn profile_cleanup_waits_for_delete_sharing_and_reports_a_persistent_lock() {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE};

    let fixture = super::ScreenRequest::new(&std::env::temp_dir(), "restore").unwrap();
    let root = fixture.pending.join("cleanup-test");
    fs::create_dir(&root).unwrap();
    let file = root.join("profile");
    fs::write(&file, b"").unwrap();
    let handle = fs::OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .open(file)
        .unwrap();
    let sharing_violation = Some(ERROR_SHARING_VIOLATION as i32);
    assert_eq!(
        fs::remove_dir_all(&root).unwrap_err().raw_os_error(),
        sharing_violation
    );
    assert_eq!(
        remove_finished_profiles(&root, Duration::ZERO).unwrap_err().raw_os_error(),
        sharing_violation
    );
    let release = thread::spawn(move || {
        thread::sleep(Duration::from_millis(200));
        drop(handle);
    });
    remove_finished_profiles(&root, Duration::from_secs(5)).unwrap();
    release.join().unwrap();
    assert!(!root.exists());
}

// The receiver and emergency window live in separate real Electron processes.
// The latter displays only on the fallback result of the production Rust sender.
#[test]
#[ignore = "requires a real Windows desktop; set SWB_SCREEN_ELECTRON and run with --ignored"]
fn a_suspended_electron_receiver_and_fallback_do_not_open_the_same_screen() {
    let runtime = std::env::var_os("SWB_SCREEN_ELECTRON")
        .expect("SWB_SCREEN_ELECTRON must be the Electron executable");
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("swb-suspend-{}-{nonce}", std::process::id()));
    fs::create_dir(&root).unwrap();
    for mode in [
        "--cold-receive",
        "--failed-refusal-next",
        "--close-before-show",
        "--die-after-owner",
        "--pause-before-owner",
        "--pause-cold-before-ready",
        "--failed-send-reopen",
        "--pause-visible-before-owner",
        "--pause-minimized-before-owner",
        "--pause-after-owner",
        "--pause-after-dispatch",
    ] {
        let dir = root.join(mode);
        let requests = dir.join("SynkWorkBackup");
        fs::create_dir_all(&requests).unwrap();
        let mut fallback = Receiver::start(&runtime, "--emergency-fixture", &dir);
        fallback.wait_for(&dir.join("fallback-hwnd"), Duration::from_secs(40));
        let standby = fallback.hwnd(&dir.join("fallback-hwnd"));
        assert!(!WindowState::read(standby).visible());
        let cold = mode == "--cold-receive";
        let killed = mode == "--die-after-owner";
        let closed = mode == "--close-before-show";
        let was_visible = mode == "--pause-visible-before-owner";
        let won = cold || matches!(mode, "--pause-after-owner" | "--pause-after-dispatch");
        let paused = mode.starts_with("--pause-");
        // Warm the crash/boundary fixtures so their pause is deterministic even
        // on a busy PC. The successful cold start includes startup in ACK_WAIT.
        let mut warm = (!cold).then(|| Receiver::start(&runtime, mode, &dir));
        if let Some(child) = warm.as_mut() {
            child.wait_for(&dir.join("receiver-hwnd"), Duration::from_secs(40));
        }
        let wait = if cold {
            super::super::ACK_WAIT
        } else {
            Duration::from_secs(2)
        };
        let (open, uri) = std::sync::mpsc::channel();
        let (done, decision) = std::sync::mpsc::channel();
        thread::scope(|scope| {
            scope.spawn(|| {
                let value = super::super::deliver(
                    &requests,
                    "restore",
                    wait,
                    Path::new(&runtime),
                    move |uri| open.send(uri).map_err(|e| e.to_string()),
                );
                let _ = done.send(value);
            });
            let uri = uri.recv_timeout(wait).expect("sender opened URI");
            let mut receiver = warm
                .take()
                .unwrap_or_else(|| Receiver::start(&runtime, mode, &dir));
            if cold {
                receiver.wait_for(&dir.join("receiver-hwnd"), wait);
            }
            let main = receiver.hwnd(&dir.join("receiver-hwnd"));
            let initial = WindowState::read(main);
            assert_eq!(
                initial.visible(),
                was_visible,
                "{mode}: initial native presentation"
            );
            if mode == "--pause-minimized-before-owner" {
                assert!(initial.minimized);
            }
            receiver.send_uri(&uri);
            let mut suspended = None;
            let mut early = None;
            if paused || killed {
                receiver.wait_for(&dir.join("at-boundary"), Duration::from_secs(8));
                if killed {
                    receiver
                        .0
                        .kill()
                        .expect("terminate the actual owner before dispatch");
                    assert!(!receiver.0.wait().unwrap().success());
                } else {
                    receiver.suspend();
                    fs::write(dir.join("continue"), b"").unwrap();
                    if won {
                        // Let the original deadline and grace pass while the main
                        // process is still frozen. An exposed owner is the only
                        // presentation, whether it has already ACKed or not.
                        thread::sleep(wait + Duration::from_millis(500));
                        early = decision.try_recv().ok();
                        assert_ne!(
                            early,
                            Some(false),
                            "{mode}: no fallback for a committed live window"
                        );
                    } else {
                        early = Some(
                            decision
                                .recv_timeout(wait + Duration::from_secs(4))
                                .expect("fallback deadline"),
                        );
                        assert_eq!(early, Some(false), "{mode}: expired before ownership");
                        fs::write(dir.join("show-fallback"), b"").unwrap();
                        fallback.wait_for(&dir.join("fallback-shown"), Duration::from_secs(10));
                    }
                    let seen = (WindowState::read(main), WindowState::read(standby));
                    assert_eq!(
                        (seen.0.visible(), seen.1.visible()),
                        (was_visible || won, !won),
                        "{mode}: native window visibility during process suspension"
                    );
                    suspended = Some(seen);
                    receiver.resume();
                }
            }
            let accepted = early.unwrap_or_else(|| {
                decision
                    .recv_timeout(wait + Duration::from_secs(8))
                    .expect("sender completion")
            });
            assert_eq!(accepted, won, "{mode}: selected window");
            if !won && !dir.join("fallback-shown").is_file() {
                fs::write(dir.join("show-fallback"), b"").unwrap();
                fallback.wait_for(&dir.join("fallback-shown"), Duration::from_secs(10));
            }
            let cold_quit = mode == "--pause-cold-before-ready";
            let result = if killed || closed || cold_quit {
                if cold_quit {
                    receiver.wait_for(&dir.join("cold-quit.json"), Duration::from_secs(10));
                    assert_eq!(
                        serde_json::from_slice::<serde_json::Value>(
                            &fs::read(dir.join("cold-quit.json")).unwrap()
                        )
                        .unwrap(),
                        serde_json::json!({"quiet":true, "attemptedDispatches":0})
                    );
                    assert!(receiver.0.wait().unwrap().success());
                }
                if closed {
                    assert!(receiver.0.wait().unwrap().success());
                }
                assert_eq!(
                    unsafe { IsWindow(main) },
                    0,
                    "{mode}: receiver no longer has its window"
                );
                serde_json::Value::Null
            } else {
                fs::write(dir.join("inspect-receiver"), b"").unwrap();
                receiver.wait_for(&dir.join("result.json"), Duration::from_secs(12));
                serde_json::from_slice(&fs::read(dir.join("result.json")).unwrap()).unwrap()
            };
            let resumed = (WindowState::read(main), WindowState::read(standby));
            let mut reopened = None;
            if mode == "--failed-send-reopen" {
                assert!(dir.join("send-failed-after-shown").is_file());
                assert!(
                    !resumed.0.visible() && resumed.1.visible(),
                    "only fallback before manual tray open"
                );
                fs::write(dir.join("manual-open"), b"").unwrap();
                receiver.wait_for(&dir.join("reopened.json"), Duration::from_secs(10));
                let receipt: serde_json::Value =
                    serde_json::from_slice(&fs::read(dir.join("reopened.json")).unwrap()).unwrap();
                assert_eq!(receipt["body"], "Solio");
                assert_eq!(receipt["actions"], serde_json::json!([]));
                assert_eq!(main, receiver.hwnd(&dir.join("receiver-hwnd")));
                let reopened_window = WindowState::read(main);
                assert!(
                    reopened_window.visible() && reopened_window.alpha.unwrap_or(255) == 255,
                    "manual reopen is opaque"
                );
                reopened = Some(reopened_window);
            }
            let mut next_click = None;
            if mode == "--failed-refusal-next" {
                assert!(dir.join("send-failed-after-shown").is_file());
                assert!(dir.join("refusal-denied").is_file());
                assert!(!resumed.0.visible() && resumed.1.visible());
                let folder = dir.clone();
                let delivered = super::super::deliver(
                    &requests,
                    "status",
                    wait,
                    Path::new(&runtime),
                    move |uri| {
                        let tmp = folder.join("next-uri.writing");
                        fs::write(&tmp, uri)
                            .and_then(|_| fs::rename(tmp, folder.join("next-uri")))
                            .map_err(|e| e.to_string())
                    },
                );
                assert!(
                    delivered,
                    "the same receiver can take a distinct click after losing its refusal receipt"
                );
                receiver.wait_for(&dir.join("second-result.json"), Duration::from_secs(10));
                let receipt: serde_json::Value =
                    serde_json::from_slice(&fs::read(dir.join("second-result.json")).unwrap())
                        .unwrap();
                assert_eq!(
                    receipt["actions"],
                    serde_json::json!([{"type":"open-backup","topic":"status"}])
                );
                assert_eq!(receipt["body"], "Backup: status");
                let displayed = WindowState::read(main);
                assert!(displayed.visible() && displayed.alpha.unwrap_or(255) == 255);
                next_click = Some(serde_json::json!({"solioWindow":displayed, "renderer":receipt}));
            }
            evidence(
                mode,
                serde_json::json!({
                    "receiverPid": receiver.0.id(), "fallbackPid": fallback.0.id(),
                    "receiverHwnd": main as usize, "fallbackHwnd": standby as usize,
                    "suspendedByOs": paused, "killedByParent": killed, "solioSelected": accepted,
                    "initialReceiver": initial, "suspendedWindows": suspended,
                    "finalReceiver": resumed.0, "finalFallback": resumed.1, "renderer": result,
                    "afterSeparateManualOpen": reopened, "expiredColdInstanceQuit":cold_quit, "secondClick":next_click,
                    "refusalReceiptDenied": dir.join("refusal-denied").is_file()
                }),
            );
            assert_eq!(
                (resumed.0.visible(), resumed.1.visible()),
                (was_visible || won, !won),
                "{mode}: final native windows"
            );
            if !result.is_null() {
                let expected = if won {
                    serde_json::json!([{"type":"open-backup","topic":"restore"}])
                } else {
                    serde_json::json!([])
                };
                assert_eq!(
                    result["actions"], expected,
                    "{mode}: exact renderer IPC after barrier"
                );
                assert_eq!(
                    result["body"],
                    if won { "Backup: restore" } else { "Solio" },
                    "{mode}: actual displayed topic"
                );
                fs::write(dir.join("finish-receiver"), b"").unwrap();
                assert!(receiver.0.wait().unwrap().success());
            }
            assert!(
                fs::read_dir(&requests).unwrap().next().is_none(),
                "{mode}: request directory and sibling receiver file both retired"
            );
        });
        fs::write(dir.join("finish-fallback"), b"").unwrap();
        assert!(fallback.0.wait().unwrap().success());
    }
    remove_finished_profiles(&root, Duration::from_secs(15)).unwrap();
}
