#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

use std::env;
use std::ffi::OsString;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const DEFAULT_LIMIT_SECS: u64 = 280;
const DEFAULT_WIN_NODE: &str = r"C:\Program Files\nodejs\node.exe";

#[cfg(windows)]
mod win_job {
    use std::ffi::c_void;
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use std::time::Duration;

    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;
    const WAIT_OBJECT_0: u32 = 0x0000_0000;
    const WAIT_TIMEOUT: u32 = 0x0000_0102;
    pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectBasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectExtendedLimitInformation {
        basic_limit_information: JobObjectBasicLimitInformation,
        io_info: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(attrs: *mut c_void, name: *const u16) -> *mut c_void;
        fn SetInformationJobObject(
            job: *mut c_void,
            class: u32,
            info: *const c_void,
            len: u32,
        ) -> i32;
        fn AssignProcessToJobObject(job: *mut c_void, process: *mut c_void) -> i32;
        fn TerminateJobObject(job: *mut c_void, exit_code: u32) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
        fn WaitForSingleObject(handle: *mut c_void, ms: u32) -> u32;
    }

    pub struct JobObject {
        handle: *mut c_void,
    }

    impl JobObject {
        pub fn new_kill_on_close() -> Option<Self> {
            let handle = unsafe { CreateJobObjectW(std::ptr::null_mut(), std::ptr::null()) };
            if handle.is_null() {
                return None;
            }
            let mut info = JobObjectExtendedLimitInformation::default();
            info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = unsafe {
                SetInformationJobObject(
                    handle,
                    JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                    (&info as *const JobObjectExtendedLimitInformation).cast(),
                    std::mem::size_of::<JobObjectExtendedLimitInformation>() as u32,
                )
            };
            if ok == 0 {
                unsafe { CloseHandle(handle) };
                return None;
            }
            Some(Self { handle })
        }

        pub fn assign(&self, child: &Child) -> bool {
            unsafe { AssignProcessToJobObject(self.handle, child.as_raw_handle()) != 0 }
        }

        pub fn terminate(&self, exit_code: u32) {
            unsafe {
                let _ = TerminateJobObject(self.handle, exit_code);
            }
        }
    }

    impl Drop for JobObject {
        fn drop(&mut self) {
            if !self.handle.is_null() {
                unsafe {
                    let _ = CloseHandle(self.handle);
                }
                self.handle = std::ptr::null_mut();
            }
        }
    }

    pub fn wait_process(child: &Child, timeout: Duration) -> std::io::Result<bool> {
        let mut remaining_ms = timeout.as_millis();
        loop {
            let slice = remaining_ms.min(u32::MAX as u128 - 1) as u32;
            let rc = unsafe { WaitForSingleObject(child.as_raw_handle(), slice) };
            if rc == WAIT_OBJECT_0 {
                return Ok(true);
            }
            if rc == WAIT_TIMEOUT {
                remaining_ms -= slice as u128;
                if remaining_ms == 0 {
                    return Ok(false);
                }
                continue;
            }
            return Err(std::io::Error::last_os_error());
        }
    }

    #[cfg(test)]
    pub fn struct_size() -> usize {
        std::mem::size_of::<JobObjectExtendedLimitInformation>()
    }
}

#[derive(Debug, PartialEq, Eq)]
struct Cli {
    limit_secs: u64,
    root: Option<PathBuf>,
    node: PathBuf,
    env_vars: Vec<(OsString, OsString)>,
    script: PathBuf,
    script_args: Vec<OsString>,
}

fn default_node() -> PathBuf {
    let win = PathBuf::from(DEFAULT_WIN_NODE);
    if win.exists() {
        win
    } else {
        PathBuf::from("node")
    }
}

#[cfg(windows)]
fn parse_env_pair(raw: &std::ffi::OsStr) -> Result<(OsString, OsString), i32> {
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    let wide: Vec<u16> = raw.encode_wide().collect();
    let eq = wide.iter().position(|&c| c == b'=' as u16).ok_or(2)?;
    let key = &wide[..eq];
    let val = &wide[eq + 1..];
    if key.is_empty() || key.contains(&0) || val.contains(&0) {
        return Err(2);
    }
    Ok((OsString::from_wide(key), OsString::from_wide(val)))
}

#[cfg(not(windows))]
fn parse_env_pair(raw: &std::ffi::OsStr) -> Result<(OsString, OsString), i32> {
    use std::os::unix::ffi::{OsStrExt, OsStringExt};
    let bytes = raw.as_bytes();
    let eq = bytes.iter().position(|&b| b == b'=').ok_or(2)?;
    let key = &bytes[..eq];
    let val = &bytes[eq + 1..];
    if key.is_empty() || key.contains(&0) || val.contains(&0) {
        return Err(2);
    }
    Ok((
        OsString::from_vec(key.to_vec()),
        OsString::from_vec(val.to_vec()),
    ))
}

fn parse_args(args: &[OsString]) -> Result<Cli, i32> {
    let mut limit_secs = DEFAULT_LIMIT_SECS;
    let mut root = None;
    let mut node = None;
    let mut env_vars = Vec::new();
    let mut i = 0;

    while i < args.len() {
        match args[i].to_str() {
            Some("--한도") => {
                let Some(val) = args.get(i + 1).and_then(|s| s.to_str()) else {
                    return Err(2);
                };
                if val.is_empty() || !val.bytes().all(|b| b.is_ascii_digit()) {
                    return Err(2);
                }
                limit_secs = val.parse::<u64>().map_err(|_| 2)?;
                i += 2;
            }
            Some("--뿌리") => {
                let Some(val) = args.get(i + 1) else {
                    return Err(2);
                };
                root = Some(PathBuf::from(val));
                i += 2;
            }
            Some("--노드") => {
                let Some(val) = args.get(i + 1) else {
                    return Err(2);
                };
                node = Some(PathBuf::from(val));
                i += 2;
            }
            Some("--환경") => {
                let Some(val) = args.get(i + 1) else {
                    return Err(2);
                };
                env_vars.push(parse_env_pair(val.as_os_str())?);
                i += 2;
            }
            _ => break,
        }
    }

    let Some(script) = args.get(i) else {
        return Err(2);
    };
    let script_args = args[i + 1..].to_vec();

    Ok(Cli {
        limit_secs,
        root,
        node: node.unwrap_or_else(default_node),
        env_vars,
        script: PathBuf::from(script),
        script_args,
    })
}

fn normalize_lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push(comp);
                }
            }
            other => out.push(other),
        }
    }
    out
}

fn resolve_path(base: &Path, target: &Path) -> PathBuf {
    let joined = if target.is_absolute() {
        target.to_path_buf()
    } else {
        base.join(target)
    };
    normalize_lexical(&joined)
}

/// 메인 작업본이면 .git 폴더, 연결 워크트리면 .git 파일 -> 워크트리 git 폴더 -> commondir. 못 찾으면 None.
fn common_git(root: &Path) -> Option<PathBuf> {
    let git = root.join(".git");
    if git.is_dir() {
        return Some(git);
    }
    let text = fs::read_to_string(&git).ok()?;
    let first_line = text.trim().lines().next()?;
    let rest = first_line.strip_prefix("gitdir:")?.trim();
    if rest.is_empty() {
        return None;
    }
    let own = resolve_path(root, Path::new(rest));
    let commondir_raw = fs::read_to_string(own.join("commondir")).ok()?;
    let commondir_str = commondir_raw.trim();
    if commondir_str.is_empty() {
        return None;
    }
    let common = resolve_path(&own, Path::new(commondir_str));
    if common.is_dir() {
        Some(common)
    } else {
        None
    }
}

/// 기록 이름. tools 바로 아래 도구는 그 이름, 폴더 안 도구는 폴더까지 붙인다.
fn log_name(script: &Path) -> String {
    let folder = script
        .parent()
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy())
        .unwrap_or_default();
    let stem = script
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "unknown".to_owned());
    if folder.is_empty() || folder == "tools" {
        stem
    } else {
        format!("{folder}-{stem}")
    }
}

fn find_git_ancestor(start: &Path) -> Option<PathBuf> {
    for dir in start.ancestors() {
        if common_git(dir).is_some() {
            return Some(dir.to_path_buf());
        }
    }
    None
}

fn resolve_root(root_opt: Option<&Path>, script: &Path, cwd: &Path) -> PathBuf {
    if let Some(explicit) = root_opt {
        return resolve_path(cwd, explicit);
    }
    if common_git(cwd).is_some() {
        return cwd.to_path_buf();
    }
    let abs_script = resolve_path(cwd, script);
    if let Some(parent) = abs_script.parent() {
        if let Some(found) = find_git_ancestor(parent) {
            return found;
        }
    }
    if let Some(found) = find_git_ancestor(cwd) {
        return found;
    }
    cwd.to_path_buf()
}

fn spawn_pipe_reader<R: Read + Send + 'static>(
    mut reader: R,
) -> (Arc<Mutex<Vec<u8>>>, mpsc::Receiver<()>) {
    let buf = Arc::new(Mutex::new(Vec::new()));
    let buf_clone = Arc::clone(&buf);
    let (tx, rx) = mpsc::channel();
    let _ = thread::Builder::new()
        .name("hidden-run-pipe".into())
        .spawn(move || {
            let mut chunk = [0u8; 8192];
            loop {
                match reader.read(&mut chunk) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if let Ok(mut guard) = buf_clone.lock() {
                            guard.extend_from_slice(&chunk[..n]);
                        }
                    }
                }
            }
            let _ = tx.send(());
        });
    (buf, rx)
}

fn write_log(git: &Path, script: &Path, out: &[u8], err: &[u8], code: i32) {
    let log_dir = git.join("synk-숨김실행");
    if fs::create_dir_all(&log_dir).is_err() {
        return;
    }
    let log_path = log_dir.join(format!("{}.log", log_name(script)));
    let footer = format!("\n--- 종료 {code} ---\n");
    let mut payload = Vec::with_capacity(out.len() + err.len() + 16 + footer.len());
    payload.extend_from_slice(out);
    payload.extend_from_slice(b"\n--- stderr ---\n");
    payload.extend_from_slice(err);
    payload.extend_from_slice(footer.as_bytes());
    let _ = fs::write(&log_path, &payload);
}

#[cfg(not(windows))]
fn wait_process_portable(child: &mut std::process::Child, timeout: Duration) -> std::io::Result<bool> {
    let deadline = Instant::now() + timeout;
    loop {
        if child.try_wait()?.is_some() {
            return Ok(true);
        }
        if Instant::now() >= deadline {
            return Ok(false);
        }
        thread::sleep(Duration::from_millis(10));
    }
}

fn run_cli(cli: &Cli, cwd: &Path) -> i32 {
    let root = resolve_root(cli.root.as_deref(), &cli.script, cwd);
    let limit = Duration::from_secs(cli.limit_secs);
    let deadline = Instant::now() + limit;

    let mut cmd = Command::new(&cli.node);
    cmd.arg(&cli.script)
        .args(&cli.script_args)
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in &cli.env_vars {
        cmd.env(k, v);
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(win_job::CREATE_NO_WINDOW);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            if let Some(git) = common_git(&root) {
                let err_msg = format!("자식 프로세스 실행 실패: {e}");
                write_log(&git, &cli.script, b"", err_msg.as_bytes(), 1);
            }
            return 1;
        }
    };

    #[cfg(windows)]
    let job = win_job::JobObject::new_kill_on_close();
    #[cfg(windows)]
    if let Some(ref j) = job {
        let _ = j.assign(&child);
    }

    let stdout_pipe = child.stdout.take().map(spawn_pipe_reader);
    let stderr_pipe = child.stderr.take().map(spawn_pipe_reader);

    #[cfg(windows)]
    let finished_in_time = win_job::wait_process(&child, limit).unwrap_or(false);
    #[cfg(not(windows))]
    let finished_in_time = wait_process_portable(&mut child, limit).unwrap_or(false);

    let mut timed_out = !finished_in_time;
    let mut code = if finished_in_time {
        child.wait().ok().and_then(|s| s.code()).unwrap_or(1)
    } else {
        124
    };

    if !timed_out {
        // 자식이 정상 종료했더라도 손자가 파이프를 물고 한도를 넘기면 타임아웃으로 처리한다.
        for pipe in [&stdout_pipe, &stderr_pipe] {
            if let Some((_, rx)) = pipe {
                let remain = deadline.saturating_duration_since(Instant::now());
                if rx.recv_timeout(remain).is_err() {
                    timed_out = true;
                    break;
                }
            }
        }
    }

    if timed_out {
        code = 124;
        #[cfg(windows)]
        if let Some(ref j) = job {
            j.terminate(124);
        }
        let _ = child.kill();
        let _ = child.wait();
        for pipe in [&stdout_pipe, &stderr_pipe] {
            if let Some((_, rx)) = pipe {
                let _ = rx.recv_timeout(Duration::from_secs(2));
            }
        }
    }

    // Job Object 핸들을 닫아 고아 손자 프로세스 잔류를 차단한다.
    #[cfg(windows)]
    drop(job);

    let out = stdout_pipe
        .map(|(buf, _)| buf.lock().map(|g| g.clone()).unwrap_or_default())
        .unwrap_or_default();
    let mut err = stderr_pipe
        .map(|(buf, _)| buf.lock().map(|g| g.clone()).unwrap_or_default())
        .unwrap_or_default();
    if timed_out {
        err.extend_from_slice(format!("\n{}초 안에 끝나지 않아 멈췄다", cli.limit_secs).as_bytes());
    }

    if let Some(git) = common_git(&root) {
        write_log(&git, &cli.script, &out, &err, code);
    }
    code
}

fn main() {
    let args: Vec<OsString> = env::args_os().skip(1).collect();
    let cli = match parse_args(&args) {
        Ok(c) => c,
        Err(code) => std::process::exit(code),
    };
    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let code = run_cli(&cli, &cwd);
    std::process::exit(code);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn tmp_dir(prefix: &str) -> PathBuf {
        use std::sync::atomic::{AtomicU64, Ordering};
        static SEQ: AtomicU64 = AtomicU64::new(0);
        let seq = SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = env::temp_dir().join(format!(
            "{prefix}-{}-{}-{seq}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn parse_args_handles_flags_and_preserves_script_args() {
        let raw: Vec<OsString> = vec![
            "--한도",
            "900",
            "--뿌리",
            r"C:\repo",
            "--노드",
            "node",
            "--환경",
            r"SYNK_PYTHON=C:\Python\python.exe",
            "--환경",
            "COMPLEX=a=b=c",
            "--환경",
            "EMPTY=",
            "tools/운영사본.js",
            "갱신",
            "--한도",
            "123",
            "--환경",
            "NOT_FOR_LAUNCHER",
        ]
        .into_iter()
        .map(OsString::from)
        .collect();
        let cli = parse_args(&raw).unwrap();
        assert_eq!(cli.limit_secs, 900);
        assert_eq!(cli.root, Some(PathBuf::from(r"C:\repo")));
        assert_eq!(cli.node, PathBuf::from("node"));
        assert_eq!(
            cli.env_vars,
            vec![
                (
                    OsString::from("SYNK_PYTHON"),
                    OsString::from(r"C:\Python\python.exe")
                ),
                (OsString::from("COMPLEX"), OsString::from("a=b=c")),
                (OsString::from("EMPTY"), OsString::from("")),
            ]
        );
        assert_eq!(cli.script, PathBuf::from("tools/운영사본.js"));
        assert_eq!(
            cli.script_args,
            vec![
                OsString::from("갱신"),
                OsString::from("--한도"),
                OsString::from("123"),
                OsString::from("--환경"),
                OsString::from("NOT_FOR_LAUNCHER"),
            ]
        );
    }

    #[test]
    fn parse_args_rejects_missing_script_or_bad_limit() {
        assert_eq!(parse_args(&[]), Err(2));
        let bad: Vec<OsString> = vec!["--한도", "abc", "tools/a.js"]
            .into_iter()
            .map(OsString::from)
            .collect();
        assert_eq!(parse_args(&bad), Err(2));
    }

    #[test]
    fn parse_args_rejects_invalid_env_option() {
        for case in [
            vec!["--환경"],
            vec!["--환경", "NO_EQUALS", "tools/a.js"],
            vec!["--환경", "=only_value", "tools/a.js"],
            vec!["--환경", "=", "tools/a.js"],
            vec!["--환경", "BAD\0KEY=val", "tools/a.js"],
            vec!["--환경", "KEY=a\0b", "tools/a.js"],
        ] {
            let raw: Vec<OsString> = case.into_iter().map(OsString::from).collect();
            assert_eq!(parse_args(&raw), Err(2), "should reject {raw:?}");
        }
    }

    #[test]
    fn log_name_matches_python_rules() {
        assert_eq!(log_name(Path::new("tools/ci빨간불.js")), "ci빨간불");
        assert_eq!(log_name(Path::new("ci빨간불.js")), "ci빨간불");
        assert_eq!(log_name(Path::new("tools/아침/받기.js")), "아침-받기");
        assert_eq!(
            log_name(Path::new(r"C:\repo\tools\ci빨간불.js")),
            "ci빨간불"
        );
        assert_eq!(
            log_name(Path::new(r"C:\repo\tools\sub\foo.test.js")),
            "sub-foo.test"
        );
    }

    #[test]
    fn common_git_resolves_main_repo_and_linked_worktree() {
        let base = tmp_dir("hidden-run-git");
        let main_repo = base.join("main");
        let main_git = main_repo.join(".git");
        let wt_git = main_git.join("worktrees").join("ops");
        let wt_dir = base.join("ops");
        fs::create_dir_all(&wt_git).unwrap();
        fs::create_dir_all(&wt_dir).unwrap();
        fs::write(wt_git.join("commondir"), "../..\n").unwrap();
        fs::write(
            wt_dir.join(".git"),
            format!("gitdir: {}\n", wt_git.to_string_lossy()),
        )
        .unwrap();

        assert_eq!(common_git(&main_repo), Some(main_git.clone()));
        assert_eq!(common_git(&wt_dir), Some(main_git));
        assert_eq!(common_git(&base), None);
        let _ = fs::remove_dir_all(&base);
    }

    #[cfg(all(windows, target_pointer_width = "64"))]
    #[test]
    fn win32_job_object_struct_size_is_144_bytes() {
        assert_eq!(win_job::struct_size(), 144);
    }

    #[test]
    fn runs_node_script_writes_log_and_enforces_timeout() {
        let base = tmp_dir("hidden-run-e2e");
        fs::create_dir_all(base.join(".git")).unwrap();
        fs::create_dir_all(base.join("tools")).unwrap();
        let ok_script = base.join("tools").join("hello.js");
        fs::write(
            &ok_script,
            "process.stdout.write('안녕'); process.stderr.write('경고'); process.exit(3);\n",
        )
        .unwrap();
        let cli = Cli {
            limit_secs: 10,
            root: Some(base.clone()),
            node: default_node(),
            env_vars: vec![],
            script: PathBuf::from("tools/hello.js"),
            script_args: vec![],
        };
        assert_eq!(run_cli(&cli, &base), 3);
        let log = fs::read_to_string(base.join(".git").join("synk-숨김실행").join("hello.log"))
            .unwrap();
        assert_eq!(log, "안녕\n--- stderr ---\n경고\n--- 종료 3 ---\n");

        let slow_script = base.join("tools").join("slow.js");
        fs::write(
            &slow_script,
            "process.stdout.write('partial-out'); process.stderr.write('partial-err'); setTimeout(() => {}, 15000);\n",
        )
        .unwrap();
        let cli_slow = Cli {
            limit_secs: 1,
            root: Some(base.clone()),
            node: default_node(),
            env_vars: vec![],
            script: PathBuf::from("tools/slow.js"),
            script_args: vec![],
        };
        assert_eq!(run_cli(&cli_slow, &base), 124);
        let slow_log =
            fs::read_to_string(base.join(".git").join("synk-숨김실행").join("slow.log")).unwrap();
        assert_eq!(
            slow_log,
            "partial-out\n--- stderr ---\npartial-err\n1초 안에 끝나지 않아 멈췄다\n--- 종료 124 ---\n"
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn run_cli_forwards_multiple_env_vars_to_child() {
        let base = tmp_dir("hidden-run-env");
        fs::create_dir_all(base.join(".git")).unwrap();
        fs::create_dir_all(base.join("tools")).unwrap();
        let script = base.join("tools").join("echo_env.js");
        fs::write(
            &script,
            "process.stdout.write(JSON.stringify({ py: process.env.SYNK_PYTHON, eq: process.env.SYNK_EQ, hasEmpty: 'SYNK_EMPTY' in process.env, empty: process.env.SYNK_EMPTY, args: process.argv.slice(2) }));\n",
        )
        .unwrap();
        let cli = Cli {
            limit_secs: 10,
            root: Some(base.clone()),
            node: default_node(),
            env_vars: vec![
                (
                    OsString::from("SYNK_PYTHON"),
                    OsString::from(r"C:\Python\python.exe"),
                ),
                (OsString::from("SYNK_EQ"), OsString::from("k=v=2")),
                (OsString::from("SYNK_EMPTY"), OsString::from("")),
            ],
            script: PathBuf::from("tools/echo_env.js"),
            script_args: vec![OsString::from("--환경"), OsString::from("passthrough")],
        };
        assert_eq!(run_cli(&cli, &base), 0);
        let log = fs::read_to_string(
            base.join(".git")
                .join("synk-숨김실행")
                .join("echo_env.log"),
        )
        .unwrap();
        assert_eq!(
            log,
            "{\"py\":\"C:\\\\Python\\\\python.exe\",\"eq\":\"k=v=2\",\"hasEmpty\":true,\"empty\":\"\",\"args\":[\"--환경\",\"passthrough\"]}\n--- stderr ---\n\n--- 종료 0 ---\n"
        );
        let _ = fs::remove_dir_all(&base);
    }
}
