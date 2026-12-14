//! `마지막압축시각` · `세션상태경로` · `세션상태읽기` · `세션상태쓰기` · `발동기록쓰기`.

use crate::js::{date_parse, or_empty_string, to_js_string, truthy};
use serde_json::{Map, Value};
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const TAIL_BYTES: u64 = 2 * 1024 * 1024;

/// `마지막압축시각(transcript_path)`: 파일 끝 2MiB에서 가장 늦은 compact_boundary 시각.
pub fn last_compact_ms(path: &str) -> f64 {
    if path.is_empty() {
        return 0.0;
    }
    let read = || -> std::io::Result<Vec<u8>> {
        let mut f = fs::File::open(path)?;
        let size = f.metadata()?.len();
        let n = size.min(TAIL_BYTES);
        f.seek(SeekFrom::Start(size - n))?;
        let mut buf = vec![0u8; n as usize];
        f.read_exact(&mut buf)?;
        Ok(buf)
    };
    let bytes = match read() {
        Ok(b) => b,
        Err(_) => return 0.0,
    };
    let text = String::from_utf8_lossy(&bytes);
    let mut latest = 0.0f64;
    for raw in text.split('\n') {
        if raw.is_empty() || !raw.contains("compact_boundary") {
            continue;
        }
        let o: Value = match serde_json::from_str(raw) {
            Ok(v) => v,
            Err(_) => continue,
        };
        if !o.is_object()
            || o.get("type").and_then(|v| v.as_str()) != Some("system")
            || o.get("subtype").and_then(|v| v.as_str()) != Some("compact_boundary")
        {
            continue;
        }
        match date_parse(&or_empty_string(o.get("timestamp"))) {
            Some(t) if t > latest => latest = t,
            _ if latest == 0.0 => latest = 1.0,
            _ => {}
        }
    }
    latest
}

/// `세션상태경로(sessionId, 폴더)`: UTF-16 코드 단위마다 `[^A-Za-z0-9._-]` → `_`, 80자.
pub fn state_file_name(session: Option<&Value>) -> String {
    let s = if truthy(session) { to_js_string(session) } else { "default".into() };
    let safe: String = s
        .encode_utf16()
        .take(80)
        .map(|u| match u {
            0x30..=0x39 | 0x41..=0x5A | 0x61..=0x7A | 0x2E | 0x5F | 0x2D => u as u8 as char,
            _ => '_',
        })
        .collect();
    format!("{}.json", safe)
}

/// 세션 상태. JS 객체 의미를 따라 `주입됨`이 직렬화되는 자리와 아닌 자리를 나눠 둔다.
pub enum State {
    /// 보통 꼴: 최상위 객체.
    Object(Map<String, Value>),
    /// 최상위가 배열: JS에서 붙인 속성은 JSON.stringify에 나오지 않으므로 원래 배열 그대로 다시 쓴다.
    Array(Vec<Value>, Map<String, Value>),
}

pub enum ReadState {
    Ok(State),
    /// null이나 원시값 — JS 엄격 모드에서 속성 읽기·쓰기가 TypeError로 훅을 끝낸다.
    /// 또는 파일이 있는데 끝내 읽지 못함(공유 위반·접근 거부) — 빈 상태로 덮어쓰지 않으려고 멈춘다.
    Abort,
}

fn empty_state() -> State {
    let mut m = Map::new();
    m.insert("압축시각".into(), Value::from(0));
    m.insert("주입됨".into(), Value::Object(Map::new()));
    State::Object(m)
}

/// 파일 없음만 빈 상태로 본다. 그 밖의 I/O 오류는 10~30ms 간격으로 4번까지 다시 읽고, 끝내 안 되면 Abort.
/// 깨진 JSON은 Node 판처럼 빈 상태로 되살린다.
pub fn read_state(file: &Path) -> ReadState {
    read_state_with(file, |p| fs::read(p))
}

pub fn read_state_with(file: &Path, mut read: impl FnMut(&Path) -> std::io::Result<Vec<u8>>) -> ReadState {
    let mut attempt = 0u64;
    let bytes = loop {
        match read(file) {
            Ok(b) => break b,
            Err(e) if e.kind() == ErrorKind::NotFound => return ReadState::Ok(empty_state()),
            Err(_) if attempt < 4 => {
                std::thread::sleep(Duration::from_millis(10 + (attempt * 7 + jitter(0)) % 21));
                attempt += 1;
            }
            Err(_) => return ReadState::Abort,
        }
    };
    match serde_json::from_str::<Value>(&String::from_utf8_lossy(&bytes)) {
        Err(_) => ReadState::Ok(empty_state()),
        Ok(Value::Object(m)) => ReadState::Ok(State::Object(m)),
        Ok(Value::Array(a)) => ReadState::Ok(State::Array(a, Map::new())),
        Ok(_) => ReadState::Abort,
    }
}

fn jitter(salt: u64) -> u64 {
    let n = nanos() as u64 ^ (std::process::id() as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ salt;
    n ^ (n >> 29)
}

pub const LOCK_WAIT_MS: u64 = 400;

/// 세션 상태 파일의 읽기부터 쓰기까지를 감싸는 OS 배타 잠금(`<state_file>.lock`에 건 Windows `LockFileEx` /
/// Unix `flock`). 열린 핸들만 들고 있다가 떨어지거나 프로세스가 죽으면 커널이 풀어 준다. 잠금 파일은 지우지 않는다
/// (지우면 다른 프로세스가 연 옛 파일과 새 파일에 서로 다른 잠금이 걸린다).
pub struct StateLock {
    _file: fs::File,
}

pub fn lock_path(state_file: &Path) -> PathBuf {
    let mut s = state_file.as_os_str().to_os_string();
    s.push(".lock");
    PathBuf::from(s)
}

/// 5~25ms 지터로 최대 약 400ms 동안 배타 잠금을 시도한다. 못 잡으면 None.
pub fn acquire_lock(state_file: &Path) -> Option<StateLock> {
    let dir = state_file.parent()?;
    fs::create_dir_all(dir).ok()?;
    let path = lock_path(state_file);
    let deadline = std::time::Instant::now() + Duration::from_millis(LOCK_WAIT_MS);
    let mut salt = 0u64;
    // 다른 프로세스가 막 만드는 중이면 Windows가 공유 위반·접근 거부를 낼 수 있어 열기도 같이 기다린다.
    let file = loop {
        match OpenOptions::new().create(true).read(true).write(true).truncate(false).open(&path) {
            Ok(f) => break f,
            Err(e) if e.kind() == ErrorKind::PermissionDenied || e.raw_os_error() == Some(32) => {}
            Err(_) => return None,
        }
        if std::time::Instant::now() >= deadline {
            return None;
        }
        salt += 1;
        std::thread::sleep(Duration::from_millis(5 + jitter(salt) % 21));
    };
    loop {
        match file.try_lock() {
            Ok(()) => return Some(StateLock { _file: file }),
            Err(fs::TryLockError::WouldBlock) => {}
            Err(fs::TryLockError::Error(_)) => return None,
        }
        if std::time::Instant::now() >= deadline {
            return None;
        }
        salt += 1;
        std::thread::sleep(Duration::from_millis(5 + jitter(salt) % 21));
    }
}

fn array_index(key: &str) -> Option<usize> {
    if key.is_empty() || (key.len() > 1 && key.starts_with('0')) || !key.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    key.parse::<usize>().ok().filter(|i| *i < u32::MAX as usize)
}

impl State {
    /// 압축 경계 처리 + `주입됨` 정리(`훅처리`의 해당 줄들).
    pub fn apply_compact(&mut self, compact: f64) -> Result<(), ()> {
        match self {
            State::Object(m) => {
                let prev = m.get("압축시각");
                let prev_n = if truthy(prev) { crate::js::to_number(prev) } else { 0.0 };
                if compact > prev_n {
                    m.insert("압축시각".into(), crate::js::number_value(compact));
                    m.insert("주입됨".into(), Value::Object(Map::new()));
                }
                let inj = m.get("주입됨");
                if !truthy(inj) || !matches!(inj, Some(Value::Object(_)) | Some(Value::Array(_))) {
                    m.insert("주입됨".into(), Value::Object(Map::new()));
                }
                Ok(())
            }
            State::Array(_, _) => Ok(()),
        }
    }

    pub fn injected_at(&self, key: &str) -> Option<&Value> {
        match self {
            State::Object(m) => match m.get("주입됨") {
                Some(Value::Object(inj)) => inj.get(key),
                Some(Value::Array(a)) => array_index(key).and_then(|i| a.get(i)),
                _ => None,
            },
            State::Array(_, inj) => inj.get(key),
        }
    }

    pub fn set_injected(&mut self, key: &str, v: Value) {
        match self {
            State::Object(m) => match m.get_mut("주입됨") {
                Some(Value::Object(inj)) => {
                    inj.insert(key.to_string(), v);
                }
                Some(Value::Array(a)) => {
                    if let Some(i) = array_index(key) {
                        if i >= a.len() {
                            a.resize(i + 1, Value::Null);
                        }
                        a[i] = v;
                    }
                }
                _ => {}
            },
            State::Array(_, inj) => {
                inj.insert(key.to_string(), v);
            }
        }
    }

    pub fn to_json(&self) -> String {
        match self {
            State::Object(m) => {
                // Node 쪽 첫 키 순서(압축시각, 주입됨)를 앞에 두고 나머지는 뒤에.
                let mut parts = Vec::with_capacity(m.len());
                for k in ["압축시각", "주입됨"] {
                    if let Some(v) = m.get(k) {
                        parts.push(format!("{}:{}", Value::from(k), v));
                    }
                }
                for (k, v) in m {
                    if k != "압축시각" && k != "주입됨" {
                        parts.push(format!("{}:{}", Value::from(k.as_str()), v));
                    }
                }
                format!("{{{}}}", parts.join(","))
            }
            State::Array(a, _) => Value::Array(a.clone()).to_string(),
        }
    }
}

fn nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

/// 같은 폴더의 임시 파일에 쓰고 rename. Windows 공유 위반(EBUSY/EACCES)이면 10~40ms 간격으로 최대 5번 다시 한다.
pub fn atomic_write(file: &Path, body: &str) -> bool {
    // Unix rename can replace a read-only file in a writable directory.
    // In that case leave the hook's previous state and log untouched.
    #[cfg(unix)]
    match fs::metadata(file) {
        Ok(meta) if meta.permissions().readonly() => return false,
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return false,
        _ => {}
    }
    let dir = match file.parent() {
        Some(d) => d,
        None => return false,
    };
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let tmp: PathBuf = dir.join(format!(".{}.{}.tmp", std::process::id(), nanos()));
    if fs::write(&tmp, body.as_bytes()).is_err() {
        let _ = fs::remove_file(&tmp);
        return false;
    }
    for attempt in 0..=5u64 {
        match fs::rename(&tmp, file) {
            Ok(()) => return true,
            Err(_) if attempt < 5 => std::thread::sleep(Duration::from_millis(10 * (1 + attempt % 4))),
            Err(_) => {}
        }
    }
    let _ = fs::remove_file(&tmp);
    false
}

/// `발동기록쓰기`: 기록.jsonl에 한 줄을 한 번의 쓰기로 덧붙인다.
pub fn append_log(dir: &Path, line: &str) {
    if fs::create_dir_all(dir).is_err() {
        return;
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(dir.join("기록.jsonl")) {
        let mut buf = String::with_capacity(line.len() + 1);
        buf.push_str(line);
        buf.push('\n');
        let _ = f.write_all(buf.as_bytes());
    }
}
