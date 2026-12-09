//! OS 사용자 공용 MCP 장부. 핀·보류·DLP 정책 세 문서를 세대 번호와 함께 **단일 활성 상태 파일**
//! (`mcp-pins.json`, schema 2)에 담아 한 번에 인증·원자 교체한다(부분 커밋·이전 정책 롤백 차단).
//! - 쓰기: `mcp.lock` 배타 `LockFileEx`(5초) 안에서 최신 읽기 → 병합 → 임시 파일 `FlushFileBuffers` →
//!   `MoveFileExW(REPLACE_EXISTING | WRITE_THROUGH)`.
//! - 읽기: 같은 잠금 파일의 공유 `LockFileEx`를 잡아 쓰기 중간 상태를 보지 않는다.
//! - 봉인: DPAPI 보호 열쇠의 HMAC-SHA256(세대 번호 포함). 맞지 않으면 `MCP_PIN_TAMPERED`.
//! - 사용 이력 표식(`mcp-usage.json`): 마지막으로 확정한 세대를 봉인해 두어, 상태 파일이 통째로 사라지면
//!   `MCP_LEDGER_LOST`, 더 낮은 세대로 되돌아가면 `MCP_PIN_TAMPERED`로 막는다. 복구는 `mcp-reset-pins {all:true}`로만.
use serde_json::{json, Value};
use shield_core::{dpapi, jcs::canonical, util};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// 단일 활성 상태 파일(schema 2: generation + body(pins) + pending + policy).
pub const STATE_FILE: &str = "mcp-pins.json";
/// schema 1 시절 따로 있던 두 문서(이관 뒤 지운다).
pub const LEGACY_DOCS: &[&str] = &["mcp-pending.json", "mcp-policy.json"];
pub const MARKER_FILE: &str = "mcp-usage.json";
pub const KEY_FILE: &str = "mcp-pins.key.dpapi";
pub const EVENTS_FILE: &str = "mcp-events.json";
pub const LOCK_TIMEOUT: Duration = Duration::from_secs(5);
/// 장부 파일 읽기 상한이자 쓰기 상한(넘게 쓰면 다음 읽기부터 장부 전체가 막힌다). 시험에서는 작게 둔다.
const MAX_STATE_BYTES: u64 = if cfg!(test) { 1024 * 1024 } else { 64 * 1024 * 1024 };

pub const E_TAMPERED: &str = "MCP_PIN_TAMPERED";
pub const E_LOST: &str = "MCP_LEDGER_LOST";
pub const E_UNAVAILABLE: &str = "MCP_STATE_UNAVAILABLE";
pub const E_LOCK_TIMEOUT: &str = "MCP_LOCK_TIMEOUT";
/// 새 상태가 읽기 상한을 넘어 저장하지 않았다(기존 장부는 그대로).
pub const E_TOO_LARGE: &str = "MCP_LEDGER_TOO_LARGE";
/// DLP 사건 기록 파일을 해석하지 못했다(원본은 지우지 않는다).
pub const E_EVENTS_CORRUPT: &str = "MCP_EVENTS_CORRUPT";

pub fn default_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    base.join("SYNK").join("Shield").join("mcp")
}

pub struct Ledger {
    pub dir: PathBuf,
}

/// 읽은 장부 상태.
#[derive(Debug, Clone)]
pub struct State {
    pub pins: Value,
    pub pending: Value,
    pub policy: Value,
    /// 마지막으로 확정된 세대(처음 쓰는 PC는 0).
    pub generation: u64,
    /// 무결성 실패(변조·유실·읽기 불가). 모든 보호 메서드를 막는다.
    pub tampered: bool,
    /// 막힌 까닭 코드(`MCP_PIN_TAMPERED`·`MCP_LEDGER_LOST`·`MCP_STATE_UNAVAILABLE`·`MCP_LOCK_TIMEOUT`).
    pub error: Option<&'static str>,
    /// 정책 문서가 봉인 검증을 통과했는지(전체 초기화 때 보존 여부).
    pub policy_verified: bool,
}

impl State {
    fn empty() -> Self {
        // 정책 봉인을 실제로 확인하기 전에는 검증되지 않은 것으로 본다(전체 초기화 때 보존하지 않음).
        Self { pins: json!({}), pending: json!({}), policy: json!({}), generation: 0, tampered: false, error: None, policy_verified: false }
    }
    fn fail(&mut self, code: &'static str) {
        self.error = Some(code);
        self.tampered = code != E_LOCK_TIMEOUT;
    }
    /// 막힘 코드(있으면).
    pub fn blocked(&self) -> Option<&'static str> {
        self.error
    }
    /// 명시적 복구(전체 초기화)에서만 부른다.
    pub fn clear_error(&mut self) {
        self.error = None;
        self.tampered = false;
    }
}

pub struct LockGuard {
    file: File,
}

#[cfg(windows)]
impl Drop for LockGuard {
    fn drop(&mut self) {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::UnlockFileEx;
        use windows_sys::Win32::System::IO::OVERLAPPED;
        unsafe {
            let mut ov: OVERLAPPED = std::mem::zeroed();
            UnlockFileEx(self.file.as_raw_handle() as _, 0, u32::MAX, u32::MAX, &mut ov);
        }
    }
}

/// 있는지 확인한다. 없음이 아닌 I/O 오류는 그대로 오류(닫힌 실패).
fn present(p: &Path) -> Result<bool, &'static str> {
    match std::fs::symlink_metadata(p) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err(E_UNAVAILABLE),
    }
}

fn read_limited(p: &Path) -> Result<Vec<u8>, &'static str> {
    let f = File::open(p).map_err(|_| E_UNAVAILABLE)?;
    let mut buf = Vec::new();
    f.take(MAX_STATE_BYTES + 1).read_to_end(&mut buf).map_err(|_| E_UNAVAILABLE)?;
    if buf.len() as u64 > MAX_STATE_BYTES {
        return Err(E_TAMPERED);
    }
    Ok(buf)
}

impl Ledger {
    pub fn new(dir: Option<PathBuf>) -> Self {
        Self { dir: dir.unwrap_or_else(default_dir) }
    }

    /// 요청의 `stateDir`(열쇠 자체가 없을 때만 기본 위치). 빈 문자열·문자열이 아닌 값·UNC·원격 드라이브·상대 경로·
    /// 링크가 낀 경로는 `INVALID_ARGUMENT`이고, 어느 경우에도 기본 사용자 장부로 떨어지지 않는다.
    pub fn from_req(req: &Value) -> Result<Self, String> {
        let dir = match req.get("stateDir") {
            None => None,
            Some(Value::String(s)) if !s.is_empty() => Some(PathBuf::from(s)),
            Some(_) => return Err("INVALID_ARGUMENT".into()),
        };
        if let Some(d) = &dir {
            check_state_dir(d)?;
        }
        Ok(Self::new(dir))
    }

    fn path(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }

    #[cfg(windows)]
    fn lock_mode(&self, exclusive: bool) -> Result<LockGuard, String> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::{LockFileEx, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY};
        use windows_sys::Win32::System::IO::OVERLAPPED;
        // 기본 위치를 포함한 모든 장부 폴더: 링크·UNC를 거치면 만들지도 열지도 않는다. 만든 뒤 한 번 더 본다.
        check_dir_links(&self.dir).map_err(|_| E_UNAVAILABLE.to_string())?;
        std::fs::create_dir_all(&self.dir).map_err(|_| E_UNAVAILABLE.to_string())?;
        check_dir_links(&self.dir).map_err(|_| E_UNAVAILABLE.to_string())?;
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(self.path("mcp.lock"))
            .map_err(|_| E_UNAVAILABLE.to_string())?;
        let flags = LOCKFILE_FAIL_IMMEDIATELY | if exclusive { LOCKFILE_EXCLUSIVE_LOCK } else { 0 };
        let start = Instant::now();
        loop {
            let ok = unsafe {
                let mut ov: OVERLAPPED = std::mem::zeroed();
                LockFileEx(file.as_raw_handle() as _, flags, 0, u32::MAX, u32::MAX, &mut ov)
            };
            if ok != 0 {
                return Ok(LockGuard { file });
            }
            if start.elapsed() >= LOCK_TIMEOUT {
                return Err(E_LOCK_TIMEOUT.into());
            }
            std::thread::sleep(Duration::from_millis(15));
        }
    }

    /// 배타 잠금. 5초 안에 못 잡으면 MCP_LOCK_TIMEOUT.
    #[cfg(windows)]
    pub fn lock(&self) -> Result<LockGuard, String> {
        self.lock_mode(true)
    }

    /// 공유(읽기) 잠금.
    #[cfg(windows)]
    pub fn lock_shared(&self) -> Result<LockGuard, String> {
        self.lock_mode(false)
    }

    fn state_mac(key: &[u8], generation: u64, pins: &Value, pending: &Value, policy: &Value) -> String {
        let body = json!({ "pins": pins, "pending": pending, "policy": policy });
        let msg = format!("mcp-state\u{0}{generation}\u{0}{}", canonical(&body));
        util::hex(&util::hmac_sha256(key, msg.as_bytes()))
    }

    fn section_mac(key: &[u8], name: &str, generation: u64, body: &Value) -> String {
        let msg = format!("mcp-section\u{0}{name}\u{0}{generation}\u{0}{}", canonical(body));
        util::hex(&util::hmac_sha256(key, msg.as_bytes()))
    }

    fn marker_mac(key: &[u8], generation: u64) -> String {
        util::hex(&util::hmac_sha256(key, format!("mcp-usage\u{0}{generation}").as_bytes()))
    }

    /// schema 1(문서 3개) 봉인.
    fn legacy_mac(key: &[u8], name: &str, body: &Value) -> String {
        let msg = format!("{name}\u{0}{}", canonical(body));
        util::hex(&util::hmac_sha256(key, msg.as_bytes()))
    }

    /// 공유 잠금을 잡고 읽는다. 잠금을 못 잡으면 `MCP_LOCK_TIMEOUT`(닫힌 실패).
    pub fn read(&self) -> State {
        match self.lock_shared() {
            Ok(_g) => self.read_unlocked(),
            Err(e) => {
                let mut st = State::empty();
                st.fail(if e == E_LOCK_TIMEOUT { E_LOCK_TIMEOUT } else { E_UNAVAILABLE });
                st
            }
        }
    }

    /// 잠금을 쥔 쪽에서만 부른다.
    fn read_unlocked(&self) -> State {
        let mut st = State::empty();
        if let Err(code) = self.read_into(&mut st) {
            st.fail(code);
        }
        st
    }

    fn read_into(&self, st: &mut State) -> Result<(), &'static str> {
        let state_exists = present(&self.path(STATE_FILE))?;
        let key_exists = present(&self.path(KEY_FILE))?;
        let marker_exists = present(&self.path(MARKER_FILE))?;
        let mut legacy_exists = false;
        for d in LEGACY_DOCS {
            legacy_exists |= present(&self.path(d))?;
        }
        if !state_exists {
            if marker_exists {
                // 복구 뒤에도 세대가 뒤로 가지 않게 확인 가능한 표식 세대를 이어 쓴다.
                if let Ok(key) = dpapi::load_or_create_key(&self.path(KEY_FILE), false) {
                    st.generation = self.read_marker(&key).unwrap_or(0);
                }
                return Err(E_LOST); // 사용 이력이 있는데 장부가 통째로 사라졌다.
            }
            if key_exists || legacy_exists {
                return Err(E_TAMPERED);
            }
            return Ok(()); // 처음 쓰는 PC.
        }
        if !key_exists {
            return Err(E_TAMPERED);
        }
        let key = dpapi::load_or_create_key(&self.path(KEY_FILE), false).map_err(|_| E_TAMPERED)?;
        let marker_gen = if marker_exists { Some(self.read_marker(&key)?) } else { None };
        st.generation = marker_gen.unwrap_or(0);
        let doc: Value = serde_json::from_slice(&read_limited(&self.path(STATE_FILE))?).map_err(|_| E_TAMPERED)?;
        match doc.get("schema").and_then(Value::as_u64) {
            Some(2) => {}
            Some(1) if marker_gen.is_none() => return self.read_legacy(&key, doc, st),
            _ => return Err(E_TAMPERED),
        }
        let generation = doc.get("generation").and_then(Value::as_u64).ok_or(E_TAMPERED)?;
        let pins = doc.get("body").cloned().unwrap_or(Value::Null);
        let pending = doc.get("pending").cloned().unwrap_or(Value::Null);
        let policy = doc.get("policy").cloned().unwrap_or(Value::Null);
        // schema 2 상태 파일은 언제나 사용 이력 표식과 함께 쓴다. 표식이 없으면 표식을 지우고 옛 세대 파일을
        // 되돌려 놓은 롤백일 수 있으니 닫힌 실패로 막는다(정책 구획도 검증하지 않은 것으로 본다).
        let not_rolled_back = marker_gen.is_some_and(|m| generation >= m);
        // 정책 구획은 따로도 봉인해 두어, 전체가 깨져도 검증된 정책만은 초기화 뒤 보존한다.
        let pmac = doc.pointer("/macs/policy").and_then(Value::as_str).unwrap_or("");
        let policy_sealed = policy.is_object() && pmac == Self::section_mac(&key, "policy", generation, &policy);
        let mac = doc.get("mac").and_then(Value::as_str).unwrap_or("");
        let sealed = pins.is_object() && pending.is_object() && policy.is_object() && mac == Self::state_mac(&key, generation, &pins, &pending, &policy);
        // 파일에 적힌 세대는 봉인(세대 번호 포함)이 맞을 때만 이어 쓴다. 손으로 고친 세대(예: u64::MAX)가
        // 복구 상태에 들어가면 다음 세대를 더 올릴 수 없어 복구한 장부가 다시 막힌다.
        if policy_sealed || sealed {
            st.generation = generation.max(marker_gen.unwrap_or(0));
        }
        st.policy_verified = policy_sealed && not_rolled_back;
        if st.policy_verified {
            st.policy = policy.clone();
        }
        if !not_rolled_back || !sealed {
            return Err(E_TAMPERED);
        }
        st.pins = pins;
        st.pending = pending;
        st.policy = policy;
        Ok(())
    }

    fn read_marker(&self, key: &[u8]) -> Result<u64, &'static str> {
        let m: Value = serde_json::from_slice(&read_limited(&self.path(MARKER_FILE))?).map_err(|_| E_TAMPERED)?;
        let g = m.get("generation").and_then(Value::as_u64).ok_or(E_TAMPERED)?;
        if m.get("mac").and_then(Value::as_str) != Some(Self::marker_mac(key, g).as_str()) {
            return Err(E_TAMPERED);
        }
        Ok(g)
    }

    /// schema 1 이관(사용 이력 표식이 없을 때만): 세 문서가 모두 봉인과 맞아야 한다.
    fn read_legacy(&self, key: &[u8], pins_doc: Value, st: &mut State) -> Result<(), &'static str> {
        let mut docs = vec![pins_doc];
        for d in LEGACY_DOCS {
            docs.push(serde_json::from_slice(&read_limited(&self.path(d)).map_err(|_| E_TAMPERED)?).map_err(|_| E_TAMPERED)?);
        }
        let names = ["mcp-pins.json", "mcp-pending.json", "mcp-policy.json"];
        let mut bodies = Vec::new();
        for (doc, name) in docs.iter().zip(names) {
            let body = doc.get("body").cloned().unwrap_or(Value::Null);
            if !body.is_object() || doc.get("mac").and_then(Value::as_str) != Some(Self::legacy_mac(key, name, &body).as_str()) {
                return Err(E_TAMPERED);
            }
            bodies.push(body);
        }
        st.policy = bodies.pop().unwrap_or_else(|| json!({}));
        st.policy_verified = true; // schema 1 정책 문서도 봉인을 확인했다.
        st.pending = bodies.pop().unwrap_or_else(|| json!({}));
        st.pins = bodies.pop().unwrap_or_else(|| json!({}));
        Ok(())
    }

    fn atomic_write(&self, name: &str, bytes: &[u8]) -> Result<(), String> {
        let dst = self.path(name);
        let tmp = self.path(&format!("{name}.{}.tmp", util::random_hex(6)));
        let res = (|| -> std::io::Result<()> {
            let mut f = OpenOptions::new().write(true).create_new(true).open(&tmp)?;
            f.write_all(bytes)?;
            f.sync_all()?; // FlushFileBuffers
            drop(f);
            move_replace(&tmp, &dst)
        })();
        if res.is_err() {
            let _ = std::fs::remove_file(&tmp);
            return Err(E_UNAVAILABLE.into());
        }
        Ok(())
    }

    /// 잠금을 쥔 상태에서 세 문서를 새 세대 하나로 봉인해 원자 교체한다.
    /// 열쇠가 없으면 만들고, 있는데 못 열면 `recover`일 때만 새로 만든다.
    pub fn write_all(&self, _guard: &LockGuard, st: &mut State, recover: bool) -> Result<(), String> {
        let kp = self.path(KEY_FILE);
        let key = match dpapi::load_or_create_key(&kp, true) {
            Ok(k) => k,
            Err(_) if recover => {
                let _ = std::fs::remove_file(&kp);
                dpapi::load_or_create_key(&kp, true).map_err(|_| E_UNAVAILABLE.to_string())?
            }
            Err(_) => return Err(E_TAMPERED.into()),
        };
        // 세대가 끝까지 찼으면 같은 세대로 다시 쓰지 않는다(롤백 탐지가 무력해진다). 명시적 복구만 처음부터 센다.
        let generation = match st.generation.checked_add(1) {
            Some(g) => g,
            None if recover => 1,
            None => return Err(E_TAMPERED.into()),
        };
        let doc = json!({
            "schema": 2, "generation": generation,
            "body": st.pins, "pending": st.pending, "policy": st.policy,
            "macs": { "policy": Self::section_mac(&key, "policy", generation, &st.policy) },
            "mac": Self::state_mac(&key, generation, &st.pins, &st.pending, &st.policy),
        });
        let bytes = serde_json::to_vec_pretty(&doc).map_err(|_| E_UNAVAILABLE.to_string())?;
        if bytes.len() as u64 > MAX_STATE_BYTES {
            return Err(E_TOO_LARGE.into()); // 읽지 못할 크기로 기존 장부를 바꾸지 않는다.
        }
        self.atomic_write(STATE_FILE, &bytes)?;
        st.generation = generation;
        let marker = json!({ "generation": generation, "mac": Self::marker_mac(&key, generation) });
        self.atomic_write(MARKER_FILE, serde_json::to_string(&marker).unwrap_or_default().as_bytes())?;
        for d in LEGACY_DOCS {
            let _ = std::fs::remove_file(self.path(d));
        }
        Ok(())
    }

    /// 잠금 안에서 최신 읽기 → 수정 → 봉인 쓰기. 막힌 상태면 `f`가 판단하고,
    /// `f`가 명시적으로 `clear_error()`하지 않으면 막힘 코드를 그대로 돌려준다.
    pub fn update<T>(&self, f: impl FnOnce(&mut State) -> Result<T, String>) -> Result<T, String> {
        let guard = self.lock()?;
        let mut st = self.read_unlocked();
        let was_blocked = st.error.is_some();
        let out = f(&mut st)?;
        if let Some(code) = st.error {
            return Err(code.into());
        }
        self.write_all(&guard, &mut st, was_blocked)?;
        Ok(out)
    }

    /// 사건 기록(원문 0, 코드와 건수만). 최근 500건.
    /// 기존 기록이 깨져 있으면 원본을 `mcp-events.json.corrupt-…`로 옮겨 보존한 뒤 새로 시작하고,
    /// 읽지 못하거나 옮기지 못하면 덮어쓰지 않는다.
    pub fn record_event(&self, ev: Value) {
        let Ok(_g) = self.lock() else { return };
        let p = self.path(EVENTS_FILE);
        let mut arr = match self.read_events() {
            Ok(a) => a,
            Err(E_EVENTS_CORRUPT) => {
                let keep = self.path(&format!("{EVENTS_FILE}.corrupt-{}-{}", util::now_ms(), util::random_hex(4)));
                if std::fs::rename(&p, &keep).is_err() {
                    return;
                }
                Vec::new()
            }
            Err(_) => return,
        };
        arr.push(ev);
        let n = arr.len();
        if n > 500 {
            arr.drain(..n - 500);
        }
        if let Ok(b) = serde_json::to_vec(&arr) {
            let _ = self.atomic_write(EVENTS_FILE, &b);
        }
    }

    /// 사건 기록 파일(없으면 빈 이력). 해석하지 못하면 `MCP_EVENTS_CORRUPT`, 열지 못하면 `MCP_STATE_UNAVAILABLE`.
    fn read_events(&self) -> Result<Vec<Value>, &'static str> {
        let p = self.path(EVENTS_FILE);
        if !present(&p)? {
            return Ok(Vec::new());
        }
        let bytes = read_limited(&p).map_err(|e| if e == E_TAMPERED { E_EVENTS_CORRUPT } else { e })?;
        serde_json::from_slice(&bytes).map_err(|_| E_EVENTS_CORRUPT)
    }

    /// 사건 기록. 깨진 기록을 빈 이력으로 꾸미지 않고 오류로 알린다.
    pub fn events(&self) -> Result<Vec<Value>, String> {
        let _g = self.lock_shared()?;
        self.read_events().map_err(str::to_string)
    }

    pub fn key_path(&self) -> PathBuf {
        self.path(KEY_FILE)
    }
}

/// 장부 폴더로 쓸 수 있는 경로: 드라이브 문자로 시작하는 로컬 절대 경로만(UNC·장치 경로·상대 경로·
/// 상위 이동·원격(네트워크) 드라이브 거절). 위반이면 `INVALID_ARGUMENT`.
pub fn check_state_dir(p: &Path) -> Result<(), String> {
    if !local_drive_path(p) {
        return Err("INVALID_ARGUMENT".into());
    }
    check_dir_links(p)
}

/// 루트부터 있는 데까지의 모든 구성 요소가 링크(심볼릭·정션)·UNC·장치 경로가 아닌지 본다.
/// 아직 없는 하위 폴더는 괜찮다(`check_root`는 없는 구성 요소를 만나기 전까지의 조상을 이미 모두 확인했다).
pub fn check_dir_links(p: &Path) -> Result<(), String> {
    match shield_core::pathsafe::check_root(&p.to_string_lossy()) {
        Ok(_) | Err("FILE_MISSING_OR_REMOVED") => Ok(()),
        Err(_) => Err("INVALID_ARGUMENT".into()),
    }
}

/// 링크 여부는 따지지 않고, 이 PC의 로컬 드라이브 절대 경로인지만 본다(UNC · 장치 · 네트워크 드라이브 · 상위 이동이면 false).
pub fn local_drive_path(p: &Path) -> bool {
    use std::path::{Component, Prefix};
    let mut comps = p.components();
    let Some(Component::Prefix(px)) = comps.next() else { return false };
    let (Prefix::Disk(d) | Prefix::VerbatimDisk(d)) = px.kind() else { return false };
    comps.next() == Some(Component::RootDir) && !comps.any(|c| c == Component::ParentDir) && !drive_remote(d)
}

/// 네트워크 드라이브로 연결된 드라이브 문자인지.
#[cfg(windows)]
fn drive_remote(drive: u8) -> bool {
    use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
    const DRIVE_REMOTE: u32 = 4;
    let root = util::wide(&format!("{}:\\", drive as char));
    unsafe { GetDriveTypeW(root.as_ptr()) == DRIVE_REMOTE }
}

#[cfg(windows)]
fn move_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH};
    let f = util::wide(&from.to_string_lossy());
    let t = util::wide(&to.to_string_lossy());
    if unsafe { MoveFileExW(f.as_ptr(), t.as_ptr(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) } == 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;
    pub fn tmpdir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("shield-mcp-test-{}", util::random_hex(8)));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// 정션(IO_REPARSE_TAG_MOUNT_POINT)을 만든다(관리자 권한 불필요).
    pub fn make_junction(link: &Path, target: &Path) {
        use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
        use windows_sys::Win32::System::IO::DeviceIoControl;
        const FSCTL_SET_REPARSE_POINT: u32 = 0x0009_00A4;
        const FILE_FLAG_OPEN_REPARSE_POINT_BACKUP: u32 = 0x0220_0000;
        std::fs::create_dir(link).unwrap();
        let sub: Vec<u16> = format!("\\??\\{}", target.display()).encode_utf16().collect();
        let print: Vec<u16> = target.to_string_lossy().encode_utf16().collect();
        let (sl, pl) = ((sub.len() * 2) as u16, (print.len() * 2) as u16);
        let mut b: Vec<u8> = Vec::new();
        b.extend(0xA000_0003u32.to_le_bytes());
        b.extend((8 + sl + 2 + pl + 2).to_le_bytes());
        b.extend(0u16.to_le_bytes());
        for v in [0, sl, sl + 2, pl] {
            b.extend(v.to_le_bytes());
        }
        for w in sub.iter().chain(&[0]).chain(&print).chain(&[0]) {
            b.extend(w.to_le_bytes());
        }
        let f = OpenOptions::new().write(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT_BACKUP).open(link).unwrap();
        let mut got = 0u32;
        let ok = unsafe { DeviceIoControl(f.as_raw_handle() as _, FSCTL_SET_REPARSE_POINT, b.as_ptr() as _, b.len() as u32, std::ptr::null_mut(), 0, &mut got, std::ptr::null_mut()) };
        assert_ne!(ok, 0, "{}", std::io::Error::last_os_error());
    }

    fn recover(l: &Ledger) {
        l.update(|st| {
            st.clear_error();
            st.pins = json!({});
            st.pending = json!({});
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn seal_and_tamper() {
        let l = Ledger::new(Some(tmpdir()));
        assert!(!l.read().tampered);
        l.update(|st| {
            st.pins["k"] = json!({"host": "h"});
            Ok(())
        })
        .unwrap();
        let st = l.read();
        assert!(!st.tampered);
        assert_eq!(st.pins["k"]["host"], "h");
        assert_eq!(st.generation, 1);
        // 손으로 고치면 변조.
        let p = l.dir.join(STATE_FILE);
        let t = std::fs::read_to_string(&p).unwrap().replace("\"h\"", "\"x\"");
        std::fs::write(&p, t).unwrap();
        assert!(l.read().tampered);
        assert_eq!(l.update(|_| Ok(())).unwrap_err(), E_TAMPERED);
        // f가 막힘을 풀지 않으면 그대로 실패.
        assert_eq!(l.update(|st| {
            st.pins = json!({});
            Ok(())
        })
        .unwrap_err(), E_TAMPERED);
        recover(&l);
        assert!(!l.read().tampered);
    }

    #[test]
    fn generation_rollback_and_loss_detected() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|st| {
            st.policy["a"] = json!("block");
            Ok(())
        })
        .unwrap();
        let old = std::fs::read(l.dir.join(STATE_FILE)).unwrap();
        l.update(|st| {
            st.policy["a"] = json!("alert");
            Ok(())
        })
        .unwrap();
        assert_eq!(l.read().generation, 2);
        // 이전 세대 파일(봉인은 맞음)로 되돌리면 롤백으로 막는다.
        std::fs::write(l.dir.join(STATE_FILE), &old).unwrap();
        let st = l.read();
        assert_eq!(st.error, Some(E_TAMPERED));
        assert!(!st.policy_verified);
        // 상태 파일을 통째로 지우면 유실(명시적 복구 필요).
        std::fs::remove_file(l.dir.join(STATE_FILE)).unwrap();
        assert_eq!(l.read().error, Some(E_LOST));
        assert_eq!(l.update(|_| Ok(())).unwrap_err(), E_LOST);
        recover(&l);
        let st = l.read();
        assert!(st.error.is_none());
        assert!(st.generation >= 3);
    }

    #[test]
    fn missing_marker_with_schema2_is_tampered() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|st| {
            st.policy["a"] = json!("block");
            Ok(())
        })
        .unwrap();
        let old = std::fs::read(l.dir.join(STATE_FILE)).unwrap();
        l.update(|st| {
            st.policy["a"] = json!("alert");
            Ok(())
        })
        .unwrap();
        // 표식을 지우고 옛 세대(봉인은 맞음) 파일을 되돌려 놓아도 통과하지 못한다.
        std::fs::remove_file(l.dir.join(MARKER_FILE)).unwrap();
        std::fs::write(l.dir.join(STATE_FILE), &old).unwrap();
        let st = l.read();
        assert_eq!(st.error, Some(E_TAMPERED));
        assert!(!st.policy_verified, "롤백된 정책을 검증된 것으로 보면 전체 초기화 때 옛 정책이 살아난다");
        // 최신 파일이어도 표식이 없으면 막는다.
        let l2 = Ledger::new(Some(tmpdir()));
        l2.update(|_| Ok(())).unwrap();
        std::fs::remove_file(l2.dir.join(MARKER_FILE)).unwrap();
        assert_eq!(l2.read().error, Some(E_TAMPERED));
        recover(&l2);
        assert!(l2.read().error.is_none());
    }

    #[test]
    fn policy_unverified_by_default() {
        let l = Ledger::new(Some(tmpdir()));
        let st = l.read();
        assert!(st.error.is_none());
        assert!(!st.policy_verified);
        assert!(!State::empty().policy_verified);
    }

    #[test]
    fn state_dir_must_be_local() {
        for bad in ["\\\\server\\share\\mcp", "\\\\?\\UNC\\server\\share\\mcp", "\\\\.\\pipe\\x", "relative\\mcp", "C:relative", "C:\\a\\..\\b", "/tmp/x"] {
            assert_eq!(check_state_dir(Path::new(bad)).unwrap_err(), "INVALID_ARGUMENT", "{bad}");
            assert!(Ledger::from_req(&json!({"stateDir": bad})).is_err(), "{bad}");
        }
        let t = tmpdir();
        assert!(check_state_dir(&t).is_ok());
        assert!(Ledger::from_req(&json!({"stateDir": t.to_string_lossy()})).is_ok());
        assert!(Ledger::from_req(&json!({})).is_ok());
    }

    #[test]
    fn explicit_state_dir_never_falls_back_to_default() {
        for bad in [json!(""), json!(null), json!(5), json!(["C:\\x"]), json!({})] {
            assert_eq!(Ledger::from_req(&json!({"stateDir": bad})).err().as_deref(), Some("INVALID_ARGUMENT"), "{bad}");
        }
        assert_eq!(Ledger::from_req(&json!({})).unwrap().dir, default_dir());
    }

    #[test]
    fn linked_ledger_dir_rejected() {
        let base = tmpdir();
        let real = base.join("real");
        std::fs::create_dir_all(real.join("mcp")).unwrap();
        let link = base.join("link");
        // 심볼릭 링크를 만들 권한이 없는 PC에서도 시험되도록 정션을 쓴다.
        make_junction(&link, &real);
        for p in [link.clone(), link.join("mcp"), link.join("new")] {
            assert_eq!(check_state_dir(&p).unwrap_err(), "INVALID_ARGUMENT", "{p:?}");
            // 요청 검사를 거치지 않는 기본 위치처럼 직접 만든 장부도 열지 않는다(닫힌 실패).
            let l = Ledger::new(Some(p.clone()));
            assert_eq!(l.read().error, Some(E_UNAVAILABLE), "{p:?}");
            assert_eq!(l.update(|_| Ok(())).unwrap_err(), E_UNAVAILABLE);
        }
        assert!(!real.join("new").exists() && !real.join("mcp.lock").exists());
        assert!(check_state_dir(&real.join("mcp").join("later")).is_ok());
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn unsealed_generation_is_not_adopted() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|st| {
            st.policy["a"] = json!("block");
            Ok(())
        })
        .unwrap();
        let p = l.dir.join(STATE_FILE);
        let mut doc: Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        doc["generation"] = json!(u64::MAX);
        std::fs::write(&p, serde_json::to_vec(&doc).unwrap()).unwrap();
        let st = l.read();
        assert_eq!((st.error, st.generation, st.policy_verified), (Some(E_TAMPERED), 1, false));
        // 복구한 뒤에도 세대가 정상으로 이어지고 계속 쓸 수 있다.
        recover(&l);
        assert_eq!(l.read().generation, 2);
        l.update(|_| Ok(())).unwrap();
        assert_eq!(l.read().generation, 3);
        // 세대가 끝까지 찬 상태는 같은 세대로 덮지 않고 거절한다.
        let g = l.lock().unwrap();
        let mut full = State::empty();
        full.generation = u64::MAX;
        assert_eq!(l.write_all(&g, &mut full, false).unwrap_err(), E_TAMPERED);
        drop(g);
        assert_eq!(l.read().generation, 3);
    }

    #[test]
    fn oversized_state_is_not_written() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|st| {
            st.pins["k"] = json!({"host": "h"});
            Ok(())
        })
        .unwrap();
        let before = std::fs::read(l.dir.join(STATE_FILE)).unwrap();
        let big = "x".repeat(MAX_STATE_BYTES as usize);
        assert_eq!(l.update(|st| {
            st.pins["big"] = json!(big);
            Ok(())
        })
        .unwrap_err(), E_TOO_LARGE);
        assert_eq!(std::fs::read(l.dir.join(STATE_FILE)).unwrap(), before);
        let st = l.read();
        assert!(st.error.is_none() && st.pins["k"]["host"] == "h");
    }

    #[test]
    fn corrupt_events_preserved() {
        let l = Ledger::new(Some(tmpdir()));
        assert_eq!(l.events().unwrap().len(), 0);
        l.record_event(json!({"code": "A"}));
        assert_eq!(l.events().unwrap().len(), 1);
        let p = l.dir.join(EVENTS_FILE);
        std::fs::write(&p, b"[{\"code\":\"A\"},{broken").unwrap();
        assert_eq!(l.events().unwrap_err(), E_EVENTS_CORRUPT);
        l.record_event(json!({"code": "B"}));
        assert_eq!(l.events().unwrap(), vec![json!({"code": "B"})]);
        let kept: Vec<_> = std::fs::read_dir(&l.dir).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains(".corrupt-")).collect();
        assert_eq!(kept.len(), 1);
        assert_eq!(std::fs::read(kept[0].path()).unwrap(), b"[{\"code\":\"A\"},{broken");
        // 파일로 읽을 수 없는 상태(폴더)면 아무것도 바꾸지 않는다.
        std::fs::remove_file(&p).unwrap();
        std::fs::create_dir(&p).unwrap();
        l.record_event(json!({"code": "C"}));
        assert!(p.is_dir());
        assert_eq!(l.events().unwrap_err(), E_UNAVAILABLE);
    }

    #[test]
    fn policy_survives_pins_tamper() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|st| {
            st.pins["k"] = json!({"host": "h"});
            st.policy["k"] = json!("block");
            Ok(())
        })
        .unwrap();
        let p = l.dir.join(STATE_FILE);
        let t = std::fs::read_to_string(&p).unwrap().replace("\"h\"", "\"x\"");
        std::fs::write(&p, t).unwrap();
        let st = l.read();
        assert!(st.tampered && st.policy_verified);
        assert_eq!(st.policy["k"], "block");
    }

    #[test]
    fn unreadable_state_blocks() {
        let l = Ledger::new(Some(tmpdir()));
        l.update(|_| Ok(())).unwrap();
        std::fs::remove_file(l.dir.join(STATE_FILE)).unwrap();
        std::fs::create_dir(l.dir.join(STATE_FILE)).unwrap();
        assert!(l.read().error.is_some());
        assert_eq!(present(&l.dir.join("missing")), Ok(false));
    }

    #[test]
    fn read_waits_for_writer() {
        let l = Ledger::new(Some(tmpdir()));
        let g = l.lock().unwrap();
        let l2 = Ledger::new(Some(l.dir.clone()));
        let t = std::thread::spawn(move || l2.read().error);
        std::thread::sleep(Duration::from_millis(100));
        drop(g);
        assert_eq!(t.join().unwrap(), None);
    }

    #[test]
    fn lock_timeout() {
        let l = Ledger::new(Some(tmpdir()));
        let g = l.lock().unwrap();
        let l2 = Ledger::new(Some(l.dir.clone()));
        let t = std::thread::spawn(move || l2.lock().err());
        assert_eq!(t.join().unwrap().as_deref(), Some(E_LOCK_TIMEOUT));
        let l3 = Ledger::new(Some(l.dir.clone()));
        assert_eq!(std::thread::spawn(move || l3.read().error).join().unwrap(), Some(E_LOCK_TIMEOUT));
        drop(g);
        assert!(l.lock().is_ok());
    }
}
