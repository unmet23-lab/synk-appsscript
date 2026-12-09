//! `synk-shield-cli mcp-wrap-stdio --host <hostId> --server <serverName> -- <원래 명령>`의 본체.
//! 자식은 Job Object(KILL_ON_JOB_CLOSE) 안에서 일시 정지 상태로 시작해 작업에 넣은 뒤 깨우므로
//! 손자 프로세스까지 래퍼와 함께 정리된다. stderr는 그대로 통과하고, stdio는 줄 단위 JSON-RPC다.
//! JSON으로 읽지 못한 줄은 어느 방향이든 상대편에 원문 그대로 넘기지 않는다(닫힌 실패):
//! 클라이언트 → 서버 방향은 JSON-RPC -32700(Parse error)으로 답하고, 서버 → 클라이언트 방향은 버린다.
use crate::{ledger::Ledger, proxy::{Out, Proxy}};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

pub const MAX_MESSAGE: usize = 16 * 1024 * 1024;
/// 클라이언트 입력이 끝난 뒤 붙잡아 둔 호출을 풀어 줄 때까지 기다리는 최대 시간.
pub const DEFER_DRAIN: std::time::Duration = std::time::Duration::from_secs(30);

/// 클라이언트가 끝나 자식 stdin을 닫은 뒤, 기다리는 응답이 없을 때 자식이 스스로 끝나기를 기다리는 시간.
/// 넘으면 작업(Job)을 닫아 정리한다(자체 타이머로 계속 사는 자식이 래퍼를 붙잡지 못하게).
pub const EXIT_GRACE: std::time::Duration = std::time::Duration::from_secs(2);

/// 한 줄을 읽는다. 상한을 넘으면 그 줄 나머지를 버리고 `Some(true)`(넘침), 끝이면 None.
pub fn read_line_limited<R: BufRead>(r: &mut R, buf: &mut Vec<u8>, limit: usize) -> std::io::Result<Option<bool>> {
    buf.clear();
    let mut overflow = false;
    let mut any = false;
    loop {
        let avail = r.fill_buf()?;
        if avail.is_empty() {
            return Ok(if any { Some(overflow) } else { None });
        }
        any = true;
        let (chunk, done) = match avail.iter().position(|&b| b == b'\n') {
            Some(i) => (&avail[..i], Some(i + 1)),
            None => (avail, None),
        };
        if !overflow {
            if buf.len() + chunk.len() > limit {
                overflow = true;
                buf.clear();
            } else {
                buf.extend_from_slice(chunk);
            }
        }
        let n = done.unwrap_or(avail.len());
        r.consume(n);
        if done.is_some() {
            if buf.last() == Some(&b'\r') {
                buf.pop();
            }
            return Ok(Some(overflow));
        }
    }
}

fn too_large() -> Value {
    json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32600, "message": "메시지가 너무 커서 전달하지 않았습니다.", "data": {"code": "MCP_MESSAGE_TOO_LARGE"}}})
}

fn write_line<W: Write>(w: &Mutex<W>, v: &Value) {
    let mut g = w.lock().unwrap_or_else(|e| e.into_inner());
    let _ = serde_json::to_writer(&mut *g, v);
    let _ = g.write_all(b"\n");
    let _ = g.flush();
}

fn parse_error() -> Value {
    json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": "Parse error", "data": {"code": "MCP_PARSE_ERROR"}}})
}

fn write_child<W: Write>(w: &Mutex<Option<W>>, v: &Value) {
    if let Some(w) = w.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        let mut line = serde_json::to_vec(v).unwrap_or_default();
        line.push(b'\n');
        let _ = w.write_all(&line).and_then(|_| w.flush());
    }
}

/// 클라이언트에서 온 한 줄을 처리해 내보낼 것을 돌려준다(시험 가능하게 분리).
pub fn client_line(proxy: &mut Proxy, buf: &[u8]) -> Vec<Out> {
    if buf.iter().all(u8::is_ascii_whitespace) {
        return vec![];
    }
    match serde_json::from_slice::<Value>(buf) {
        Ok(v) => proxy.on_client(v),
        Err(_) => vec![Out::ToClient(parse_error())],
    }
}

/// 서버에서 온 한 줄을 처리한다. 읽지 못한 줄은 버리고, 그 줄을 기다리던 붙잡힌 호출은 풀어 다시 판정한다.
pub fn server_line(proxy: &mut Proxy, buf: &[u8]) -> Vec<Out> {
    if buf.iter().all(u8::is_ascii_whitespace) {
        return vec![];
    }
    match serde_json::from_slice::<Value>(buf) {
        Ok(v) => proxy.on_server(v),
        Err(_) => {
            eprintln!("synk-shield: AI 도구가 보낸 읽을 수 없는 메시지를 버렸습니다.");
            proxy.on_server_dropped()
        }
    }
}

/// 서버에서 온 줄이 크기 상한을 넘어 버려졌다: 클라이언트에 알리고 붙잡힌 호출을 풀어 다시 판정한다.
pub fn server_overflow(proxy: &mut Proxy) -> Vec<Out> {
    let mut out = vec![Out::ToClient(too_large())];
    out.extend(proxy.on_server_dropped());
    out
}

/// 붙잡힌 호출 점검 주기.
pub const TICK: std::time::Duration = std::time::Duration::from_millis(200);

/// PATH · PATHEXT로 실행 파일을 찾는다(`npx` → `npx.cmd`).
pub fn resolve(cmd: &str) -> PathBuf {
    let p = Path::new(cmd);
    if p.extension().is_some() && (p.is_absolute() || cmd.contains(['/', '\\'])) {
        return p.to_path_buf();
    }
    let exts: Vec<String> = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into()).split(';').filter(|e| !e.is_empty()).map(str::to_string).collect();
    let candidates = |base: &Path| -> Option<PathBuf> {
        if base.extension().is_some() && base.is_file() {
            return Some(base.to_path_buf());
        }
        exts.iter().map(|e| PathBuf::from(format!("{}{}", base.display(), e.to_ascii_lowercase()))).find(|c| c.is_file())
    };
    if p.is_absolute() || cmd.contains(['/', '\\']) {
        return candidates(p).unwrap_or_else(|| p.to_path_buf());
    }
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        if let Some(c) = candidates(&dir.join(cmd)) {
            return c;
        }
    }
    p.to_path_buf()
}

#[cfg(windows)]
struct Job(windows_sys::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for Job {
    fn drop(&mut self) {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

#[cfg(windows)]
fn make_job() -> Option<Job> {
    use windows_sys::Win32::System::JobObjects::*;
    unsafe {
        let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if h.is_null() {
            return None;
        }
        let job = Job(h);
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(job.0, JobObjectExtendedLimitInformation, &info as *const _ as _, std::mem::size_of_val(&info) as u32) == 0 {
            return None; // 종료 정책 없는 작업은 쓰지 않는다(drop으로 닫힘).
        }
        Some(job)
    }
}

/// 일시 정지로 만든 자식의 스레드를 깨운다. 하나도 깨우지 못하면 false.
#[cfg(windows)]
fn resume_process(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::*;
    use windows_sys::Win32::System::Threading::{OpenThread, ResumeThread, THREAD_SUSPEND_RESUME};
    let mut resumed = false;
    let mut failed = false;
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if snap == INVALID_HANDLE_VALUE {
            return false;
        }
        let mut te: THREADENTRY32 = std::mem::zeroed();
        te.dwSize = std::mem::size_of::<THREADENTRY32>() as u32;
        let mut ok = Thread32First(snap, &mut te);
        while ok != 0 {
            if te.th32OwnerProcessID == pid {
                let t = OpenThread(THREAD_SUSPEND_RESUME, 0, te.th32ThreadID);
                if t.is_null() {
                    failed = true;
                } else {
                    if ResumeThread(t) == u32::MAX {
                        failed = true;
                    } else {
                        resumed = true;
                    }
                    CloseHandle(t);
                }
            }
            ok = Thread32Next(snap, &mut te);
        }
        CloseHandle(snap);
    }
    resumed && !failed
}

/// 자식 실행은 이 함수 1곳뿐이다(clippy 예외).
#[allow(clippy::disallowed_types, clippy::disallowed_methods)]
fn spawn_child(cmd: &[String]) -> std::io::Result<std::process::Child> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    const CREATE_SUSPENDED: u32 = 0x0000_0004;
    // .cmd/.bat(npx.cmd 등)는 std가 cmd.exe /d /c 와 안전 인용(CVE-2024-24576 수정판)으로 실행하고
    // 위험한 인자는 거부한다.
    let exe = resolve(&cmd[0]);
    Command::new(exe)
        .args(&cmd[1..])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .creation_flags(CREATE_SUSPENDED)
        .spawn()
}

pub fn wrap_stdio(host: &str, server: &str, cmd: &[String], state_dir: Option<PathBuf>) -> i32 {
    if cmd.is_empty() || host.is_empty() || server.is_empty() {
        eprintln!("synk-shield: mcp-wrap-stdio --host <hostId> --server <serverName> -- <명령>");
        return 2;
    }
    // UNC·원격 드라이브·상대 경로 장부는 쓰지 않는다(다른 PC와 공유되는 장부로 핀을 우회하지 못하게).
    if state_dir.as_deref().is_some_and(|d| crate::ledger::check_state_dir(d).is_err()) {
        eprintln!("synk-shield: --state-dir는 이 PC의 로컬 드라이브 절대 경로여야 합니다.");
        return 2;
    }
    let ledger = Ledger::new(state_dir);
    if crate::ledger::check_dir_links(&ledger.dir).is_err() {
        eprintln!("synk-shield: AI 도구 보호 목록 폴더가 다른 위치로 연결되어 있어 실행하지 않았습니다.");
        return 2;
    }
    let proxy = Arc::new(Mutex::new(Proxy::new(host, server, &cmd[0], &cmd[1..], ledger)));
    // 작업(Job)을 만들고 종료 정책을 걸지 못하면 자식을 시작하지 않는다.
    let Some(job) = make_job() else {
        eprintln!("synk-shield: 자식 프로세스 정리 작업을 만들지 못해 실행하지 않았습니다.");
        return 126;
    };
    let mut child = match spawn_child(cmd) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("synk-shield: 자식 실행 실패: {e}");
            return 127;
        }
    };
    {
        use std::os::windows::io::AsRawHandle;
        let assigned = unsafe { windows_sys::Win32::System::JobObjects::AssignProcessToJobObject(job.0, child.as_raw_handle() as _) } != 0;
        if !assigned || !resume_process(child.id()) {
            // 일시 정지된 자식을 남기지 않는다.
            let _ = child.kill();
            let _ = child.wait();
            drop(job);
            eprintln!("synk-shield: 자식 프로세스를 정리 작업에 넣거나 깨우지 못해 종료했습니다.");
            return 126;
        }
    }
    let child_in = Arc::new(Mutex::new(child.stdin.take()));
    let child_out = child.stdout.take();
    let out = Arc::new(Mutex::new(std::io::stdout()));
    // 서버 스레드가 풀어 준 호출을 아직 자식에 쓰는 중인 수(프록시 잠금 안에서 올린다).
    let releasing = Arc::new(AtomicUsize::new(0));

    // 자식 stdin을 닫은 시각(클라이언트가 끝난 뒤에만 채워진다).
    let closed_at: Arc<Mutex<Option<std::time::Instant>>> = Arc::new(Mutex::new(None));

    // 클라이언트 → 서버
    {
        let (proxy, child_in, out, releasing, closed_at) = (proxy.clone(), child_in.clone(), out.clone(), releasing.clone(), closed_at.clone());
        std::thread::spawn(move || {
            let stdin = std::io::stdin();
            let mut r = BufReader::with_capacity(1 << 16, stdin.lock());
            let mut buf = Vec::new();
            while let Ok(Some(overflow)) = read_line_limited(&mut r, &mut buf, MAX_MESSAGE) {
                if overflow {
                    write_line(&out, &too_large());
                    continue;
                }
                let outs = client_line(&mut proxy.lock().unwrap_or_else(|e| e.into_inner()), &buf);
                for o in outs {
                    match o {
                        Out::ToServer(v) => write_child(&child_in, &v),
                        Out::ToClient(v) => write_line(&out, &v),
                    }
                }
            }
            // 클라이언트가 닫으면 목록 확인을 기다리던 호출이 자식에 전달될 때까지(최대 DEFER_DRAIN) 기다린 뒤 자식 stdin도 닫는다.
            let start = std::time::Instant::now();
            while (proxy.lock().unwrap_or_else(|e| e.into_inner()).deferred_len() > 0 || releasing.load(Ordering::SeqCst) > 0) && start.elapsed() < DEFER_DRAIN {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            child_in.lock().unwrap_or_else(|e| e.into_inner()).take();
            *closed_at.lock().unwrap_or_else(|e| e.into_inner()) = Some(std::time::Instant::now());
        });
    }

    // 서버 → 클라이언트(목록 확인 뒤 풀려난 호출은 자식으로)
    let t2 = child_out.map(|so| {
        let (proxy, out, child_in, releasing) = (proxy.clone(), out.clone(), child_in.clone(), releasing.clone());
        std::thread::spawn(move || {
            let mut r = BufReader::with_capacity(1 << 16, so);
            let mut buf = Vec::new();
            while let Ok(Some(overflow)) = read_line_limited(&mut r, &mut buf, MAX_MESSAGE) {
                let (outs, to_child) = {
                    let mut g = proxy.lock().unwrap_or_else(|e| e.into_inner());
                    let outs = if overflow { server_overflow(&mut g) } else { server_line(&mut g, &buf) };
                    let to_child = outs.iter().any(|o| matches!(o, Out::ToServer(_)));
                    if to_child {
                        releasing.fetch_add(1, Ordering::SeqCst);
                    }
                    (outs, to_child)
                };
                for o in outs {
                    match o {
                        Out::ToServer(v) => write_child(&child_in, &v),
                        Out::ToClient(v) => write_line(&out, &v),
                    }
                }
                if to_child {
                    releasing.fetch_sub(1, Ordering::SeqCst);
                }
            }
            let mut sink = Vec::new();
            let _ = r.read_to_end(&mut sink);
        })
    });
    // 목록 대기 시간 제한을 넘긴 붙잡힌 호출을 주기적으로 풀어 준다(서버가 목록에 끝내 답하지 않아도 멈추지 않게).
    let done = Arc::new(std::sync::atomic::AtomicBool::new(false));
    {
        let (proxy, out, child_in, releasing, done) = (proxy.clone(), out.clone(), child_in.clone(), releasing.clone(), done.clone());
        std::thread::spawn(move || {
            while !done.load(Ordering::SeqCst) {
                std::thread::sleep(TICK);
                let (outs, to_child) = {
                    let mut g = proxy.lock().unwrap_or_else(|e| e.into_inner());
                    let outs = g.tick();
                    let to_child = outs.iter().any(|o| matches!(o, Out::ToServer(_)));
                    if to_child {
                        releasing.fetch_add(1, Ordering::SeqCst);
                    }
                    (outs, to_child)
                };
                for o in outs {
                    match o {
                        Out::ToServer(v) => write_child(&child_in, &v),
                        Out::ToClient(v) => write_line(&out, &v),
                    }
                }
                if to_child {
                    releasing.fetch_sub(1, Ordering::SeqCst);
                }
            }
        });
    }
    let mut idle_since: Option<std::time::Instant> = None;
    let code = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s.code().unwrap_or(1),
            Ok(None) => {}
            Err(_) => break 1,
        }
        if let Some(at) = *closed_at.lock().unwrap_or_else(|e| e.into_inner()) {
            // 마지막 요청의 응답이 남아 있으면 그 응답까지(최대 DEFER_DRAIN), 없으면 EXIT_GRACE만 기다린다.
            let busy = proxy.lock().unwrap_or_else(|e| e.into_inner()).awaiting_reply();
            if busy {
                idle_since = None;
            }
            let idle = !busy && idle_since.get_or_insert_with(std::time::Instant::now).elapsed() >= EXIT_GRACE;
            if idle || at.elapsed() >= DEFER_DRAIN {
                eprintln!("synk-shield: 연결이 끝난 뒤에도 남아 있는 AI 도구를 종료했습니다.");
                break 0;
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    };
    done.store(true, Ordering::SeqCst);
    // 직접 자식이 끝나면 작업을 닫아 자손(stdout을 쥔 손자 포함)을 먼저 정리한 뒤 stdout 스레드를 기다린다.
    drop(job);
    let _ = child.wait();
    if let Some(t) = t2 {
        let _ = t.join();
    }
    code
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn line_limit() {
        let data = b"{\"a\":1}\r\nxxxxxxxxxxxxxxxxxxxx\n{\"b\":2}".to_vec();
        let mut r = BufReader::with_capacity(4, &data[..]);
        let mut buf = Vec::new();
        assert_eq!(read_line_limited(&mut r, &mut buf, 10).unwrap(), Some(false));
        assert_eq!(buf, b"{\"a\":1}");
        assert_eq!(read_line_limited(&mut r, &mut buf, 10).unwrap(), Some(true));
        assert_eq!(read_line_limited(&mut r, &mut buf, 10).unwrap(), Some(false));
        assert_eq!(buf, b"{\"b\":2}");
        assert_eq!(read_line_limited(&mut r, &mut buf, 10).unwrap(), None);
    }

    #[test]
    fn remote_state_dir_rejected_before_spawn() {
        // 자식을 실행하기 전에 거절한다(존재하지 않는 명령이어도 127이 아니라 2).
        let cmd = vec!["synk-shield-no-such-cmd".to_string()];
        assert_eq!(wrap_stdio("h", "s", &cmd, Some(PathBuf::from("\\\\server\\share\\mcp"))), 2);
        assert_eq!(wrap_stdio("h", "s", &cmd, Some(PathBuf::from("relative\\mcp"))), 2);
    }

    #[test]
    fn parse_failure_fail_closed() {
        let d = crate::ledger::tests::tmpdir();
        let mut p = Proxy::new("h", "s", "npx", &["-y".into(), "x@1".into()], Ledger::new(Some(d)));
        // 클라이언트 쪽 깨진 줄: 자식에 넘기지 않고 -32700으로 답한다.
        let o = client_line(&mut p, b"{\"method\":\"tools/call\",");
        assert_eq!(o.len(), 1);
        assert!(matches!(&o[0], Out::ToClient(v) if v.pointer("/error/code") == Some(&json!(-32700))));
        // 서버 쪽 깨진 줄은 버린다.
        assert!(server_line(&mut p, b"not json {").is_empty());
        assert!(client_line(&mut p, b"  ").is_empty());
    }
}
