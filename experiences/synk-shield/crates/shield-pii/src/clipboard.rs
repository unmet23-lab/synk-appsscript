//! Windows 클립보드 개인정보 방패(Opt-in, 기본 꺼짐). 원문은 이 모듈 안에서 완결하며 렌더러·IPC로 0바이트만 넘긴다.
//! - 감지: 단일 `OpenClipboard` 잠금 안에서 비밀번호 관리자 제외 포맷(`ExcludeClipboardContentFromMonitorProcessing`,
//!   `Clipboard Viewer Ignore`)이면 건너뛰고, `CanIncludeInClipboardHistory`·`CanUploadToCloudClipboard`는 DWORD 값이 0일 때만
//!   건너뛴다(1이면 정상 검사). 건수와 seqNo만 남기고 원문은 풀에 적재하지 않는다.
//! - 가리고 붙여넣기(Ctrl+Alt+Shift+V): 쓰기 직전 같은 잠금 안에서 seqNo 재확인 → 다르면 취소. 가린 글에는 기록·클라우드 제외 표식을 붙인다.
//! - 클립보드 직접 복원(Ctrl+Alt+Shift+R): 클립보드 풀에서 현재 칸 센티넬을 복원해 제외 표식과 함께 쓴다.
use crate::engine::{self, Scope};
use std::collections::VecDeque;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::{GlobalFree, HWND};
use windows_sys::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardOwner, GetClipboardSequenceNumber,
    IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW, RemoveClipboardFormatListener, SetClipboardData,
};
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::System::Ole::CF_UNICODETEXT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, RegisterHotKey, SendInput, UnregisterHotKey, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
    MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, VK_CONTROL, VK_MENU, VK_SHIFT,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, GetForegroundWindow, GetMessageW, PostThreadMessageW, TranslateMessage,
    HWND_MESSAGE, MSG, WM_CLIPBOARDUPDATE, WM_HOTKEY, WM_QUIT,
};
use zeroize::Zeroizing;

fn fmt(name: &str) -> u32 {
    let w: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe { RegisterClipboardFormatW(w.as_ptr()) }
}

struct Formats {
    exclude_monitor: u32,
    viewer_ignore: u32,
    history: u32,
    cloud: u32,
    /// 이 프로세스가 직접 쓴 내용임을 표시하는 사설 포맷(값은 프로세스별 무작위 토큰).
    own: u32,
}

fn formats() -> &'static Formats {
    static F: OnceLock<Formats> = OnceLock::new();
    F.get_or_init(|| Formats {
        exclude_monitor: fmt("ExcludeClipboardContentFromMonitorProcessing"),
        viewer_ignore: fmt("Clipboard Viewer Ignore"),
        history: fmt("CanIncludeInClipboardHistory"),
        cloud: fmt("CanUploadToCloudClipboard"),
        own: fmt("SYNK.Shield.SelfWritten"),
    })
}

/// 프로세스별 자체 기록 토큰. 난수원이 실패하면 None(자체 기록 판정을 하지 않고 늘 제외 검사를 거친다).
fn own_token() -> Option<&'static [u8; 16]> {
    static T: OnceLock<Option<[u8; 16]>> = OnceLock::new();
    T.get_or_init(|| {
        let h = crate::rand_hex(16).ok()?;
        let mut t = [0u8; 16];
        for (i, b) in t.iter_mut().enumerate() {
            *b = u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).ok()?;
        }
        Some(t)
    })
    .as_ref()
}

/// 이 프로세스가 마지막으로 직접 쓴 클립보드 seqNo(없으면 `NO_SEQ`). 다른 프로그램이 표식 포맷을 통째로 베껴 다시 써도
/// seqNo가 달라지므로 자체 기록으로 오인하지 않는다.
const NO_SEQ: u64 = u64::MAX;
static LAST_WRITTEN_SEQ: AtomicU64 = AtomicU64::new(NO_SEQ);

/// 자체 기록 직후 확정된 seqNo를 적어 둔다.
fn note_written(seq: u32) {
    LAST_WRITTEN_SEQ.store(seq as u64, Ordering::SeqCst);
}

/// 방금 우리가 쓴 내용의 확정된 seqNo. 쓰기 잠금을 닫은 뒤에 부른다.
/// Windows는 `CloseClipboard`가 합성 포맷을 만들면서 번호를 더 올리므로 쓰기 잠금 안에서 읽은 번호는 최종값이 아니고,
/// 닫은 뒤 잠금 없이 읽으면 그사이 다른 프로그램이 복사한 내용의 번호를 우리 것으로 적게 된다.
/// 그래서 다시 잠근 채로 소유 창이 우리 창인지(다른 프로그램이 새로 복사했으면 바뀐다) 확인한 뒤 같은 잠금 안에서 읽는다.
/// 확인하지 못하면 `None`(자체 기록으로 적지 않는다).
fn confirm_written(win: &MsgWindow) -> Option<u32> {
    let _open = Open::new(win.0).ok()?;
    if unsafe { GetClipboardOwner() } != win.0 {
        return None;
    }
    Some(unsafe { GetClipboardSequenceNumber() })
}

/// 자체 기록 판정: 사설 포맷 토큰 일치 + 지금 seqNo가 이 프로세스가 마지막으로 쓴 seqNo와 같음.
fn own_seq_matches(seq: u32) -> bool {
    LAST_WRITTEN_SEQ.load(Ordering::SeqCst) == seq as u64
}

/// 잠금 안에서: 지금 내용(`seq`)이 이 프로세스가 직접 쓴 것인가(사설 포맷의 토큰 16바이트 일치 + 기록 seqNo 일치).
fn self_written(seq: u32) -> bool {
    if !own_seq_matches(seq) {
        return false;
    }
    let Some(tok) = own_token() else { return false };
    let f = formats();
    unsafe {
        if IsClipboardFormatAvailable(f.own) == 0 {
            return false;
        }
        let h = GetClipboardData(f.own);
        if h.is_null() {
            return false;
        }
        let p = GlobalLock(h) as *const u8;
        if p.is_null() {
            return false;
        }
        let ok = GlobalSize(h) >= 16 && std::slice::from_raw_parts(p, 16) == tok;
        GlobalUnlock(h);
        ok
    }
}

/// 메시지 전용 숨은 창(클립보드 소유자). EmptyClipboard 뒤 SetClipboardData가 성공하려면 소유 창이 있어야 한다.
struct MsgWindow(HWND);
impl MsgWindow {
    fn new() -> Option<Self> {
        let class: Vec<u16> = "STATIC".encode_utf16().chain(std::iter::once(0)).collect();
        let h = unsafe { CreateWindowExW(0, class.as_ptr(), ptr::null(), 0, 0, 0, 0, 0, HWND_MESSAGE, ptr::null_mut(), ptr::null_mut(), ptr::null()) };
        if h.is_null() {
            None
        } else {
            Some(MsgWindow(h))
        }
    }
}
impl Drop for MsgWindow {
    fn drop(&mut self) {
        unsafe { DestroyWindow(self.0) };
    }
}

/// 단일 OpenClipboard 잠금 구간.
struct Open;
impl Open {
    fn new(owner: HWND) -> Result<Self, &'static str> {
        for _ in 0..25 {
            if unsafe { OpenClipboard(owner) } != 0 {
                return Ok(Open);
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        Err("CLIPBOARD_BUSY")
    }
}
impl Drop for Open {
    fn drop(&mut self) {
        unsafe { CloseClipboard() };
    }
}

/// 잠금 안에서: 제외 포맷이면 이유를 돌려준다.
fn excluded() -> Option<&'static str> {
    let f = formats();
    unsafe {
        if IsClipboardFormatAvailable(f.exclude_monitor) != 0 || IsClipboardFormatAvailable(f.viewer_ignore) != 0 {
            return Some("password-manager");
        }
        for id in [f.history, f.cloud] {
            if IsClipboardFormatAvailable(id) != 0 {
                // 표식이 있는데 DWORD 4바이트를 온전히 못 읽으면 닫힌 실패(원문을 읽지 않는다).
                let h = GetClipboardData(id);
                if h.is_null() {
                    return Some("marker-unreadable");
                }
                let p = GlobalLock(h) as *const u8;
                if p.is_null() {
                    return Some("marker-unreadable");
                }
                let size = GlobalSize(h);
                let v = if size >= 4 { Some(u32::from_le_bytes([*p, *p.add(1), *p.add(2), *p.add(3)])) } else { None };
                GlobalUnlock(h);
                match v {
                    None => return Some("marker-unreadable"),
                    Some(0) => return Some("password-manager"),
                    Some(_) => {}
                }
            }
        }
    }
    None
}

/// 잠금 안에서 CF_UNICODETEXT를 읽는다(지울 수 있는 버퍼).
fn read_text() -> Option<Zeroizing<String>> {
    unsafe {
        if IsClipboardFormatAvailable(CF_UNICODETEXT as u32) == 0 {
            return None;
        }
        let h = GetClipboardData(CF_UNICODETEXT as u32);
        if h.is_null() {
            return None;
        }
        let p = GlobalLock(h) as *const u16;
        if p.is_null() {
            return None;
        }
        let max = GlobalSize(h) / 2;
        let mut n = 0;
        while n < max && *p.add(n) != 0 {
            n += 1;
        }
        let s = Zeroizing::new(String::from_utf16_lossy(std::slice::from_raw_parts(p, n)));
        GlobalUnlock(h);
        Some(s)
    }
}

/// 클립보드에 넘길 메모리 핸들(넘기기 전까지 우리가 소유, 실패하면 Drop에서 해제).
struct HMem(*mut core::ffi::c_void);
impl HMem {
    unsafe fn new(bytes: &[u8]) -> Option<Self> {
        let h = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1));
        if h.is_null() {
            return None;
        }
        let p = GlobalLock(h) as *mut u8;
        if p.is_null() {
            GlobalFree(h);
            return None;
        }
        ptr::copy_nonoverlapping(bytes.as_ptr(), p, bytes.len());
        GlobalUnlock(h);
        Some(HMem(h))
    }
    /// 클립보드에 넘긴다. 성공하면 소유권이 시스템으로 넘어간다.
    unsafe fn set(mut self, format: u32) -> bool {
        if SetClipboardData(format, self.0 as _).is_null() {
            return false;
        }
        self.0 = ptr::null_mut();
        true
    }
}
impl Drop for HMem {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // 글 핸들은 원문을 담을 수 있으니 지우고 놓는다.
            unsafe {
                let p = GlobalLock(self.0) as *mut u8;
                if !p.is_null() {
                    ptr::write_bytes(p, 0, GlobalSize(self.0));
                    GlobalUnlock(self.0);
                }
                GlobalFree(self.0);
            }
        }
    }
}

#[cfg(any(test, feature = "test-hooks"))]
unsafe fn put(format: u32, bytes: &[u8]) -> bool {
    match HMem::new(bytes) {
        Some(h) => h.set(format),
        None => false,
    }
}

/// 잠금 안에서 글을 쓴다. `protect`이면 기록·클라우드 제외(DWORD 0)·감시 제외 표식 3종과 자체 기록 표식을 붙인다.
/// 모든 메모리 핸들을 `EmptyClipboard` 전에 준비하고, 보호 표식 하나라도 실패하면 클립보드를 비워 보호 안 된 글을 남기지 않는다.
fn write_text(text: &str, protect: bool) -> bool {
    let w: Zeroizing<Vec<u16>> = Zeroizing::new(text.encode_utf16().chain(std::iter::once(0)).collect());
    let bytes: &[u8] = unsafe { std::slice::from_raw_parts(w.as_ptr() as *const u8, w.len() * 2) };
    let f = formats();
    unsafe {
        let Some(body) = HMem::new(bytes) else { return false };
        let mut marks: Vec<(u32, HMem)> = Vec::new();
        if protect {
            for id in [f.history, f.cloud, f.exclude_monitor] {
                let Some(h) = HMem::new(&0u32.to_le_bytes()) else { return false };
                marks.push((id, h));
            }
            if let Some(tok) = own_token() {
                let Some(h) = HMem::new(tok) else { return false };
                marks.push((f.own, h));
            }
        }
        if EmptyClipboard() == 0 {
            return false;
        }
        // 표식을 먼저 걸고 글을 마지막에 올린다.
        for (id, h) in marks {
            if !h.set(id) {
                EmptyClipboard();
                return false;
            }
        }
        if !body.set(CF_UNICODETEXT as u32) {
            EmptyClipboard();
            return false;
        }
        if protect && (IsClipboardFormatAvailable(f.history) == 0 || IsClipboardFormatAvailable(f.cloud) == 0 || IsClipboardFormatAvailable(f.exclude_monitor) == 0) {
            EmptyClipboard();
            return false;
        }
    }
    true
}

#[derive(Debug, Clone)]
pub struct Inspect {
    pub skip: Option<&'static str>,
    pub count: usize,
    pub seq: u32,
}

/// 감지: 건수와 seqNo만. 원문은 이 함수 안에서 지운다.
pub fn inspect() -> Result<Inspect, &'static str> {
    let win = MsgWindow::new().ok_or("CLIPBOARD_WINDOW_FAILED")?;
    let _open = Open::new(win.0)?;
    let seq = unsafe { GetClipboardSequenceNumber() };
    // 방금 이 프로세스가 쓴 가린 글·복원 글은 다시 검사하지 않는다(보호 표식 때문에 비밀번호 관리자로 오인 알림이 나지 않게).
    if self_written(seq) {
        return Ok(Inspect { skip: Some("self-written"), count: 0, seq });
    }
    if let Some(r) = excluded() {
        return Ok(Inspect { skip: Some(r), count: 0, seq });
    }
    let Some(text) = read_text() else {
        return Ok(Inspect { skip: Some("not-text"), count: 0, seq });
    };
    let count = crate::count_pii(&text);
    Ok(Inspect { skip: None, count, seq })
}

/// 가리고 클립보드에 쓴다. 돌려주는 값은 (건수, 우리가 쓴 내용의 seqNo). 쓴 직후 다른 내용이 복사되어 확인하지 못하면 seqNo는 None.
/// `expected_seq`가 지금 seqNo와 다르면(그사이 다른 내용 복사) 즉시 취소.
pub fn mask_to_clipboard(expected_seq: Option<u32>, member: &str, compartment: &str) -> Result<(usize, Option<u32>), &'static str> {
    let win = MsgWindow::new().ok_or("CLIPBOARD_WINDOW_FAILED")?;
    let _open = Open::new(win.0)?;
    let seq = unsafe { GetClipboardSequenceNumber() };
    if let Some(e) = expected_seq {
        if e != seq {
            return Err("CLIPBOARD_CHANGED");
        }
    }
    // 복원 직후처럼 이 프로세스가 보호 표식을 붙여 쓴 내용은 다시 가릴 수 있어야 한다(자체 기록이 아니면 제외 표식을 먼저 본다).
    if !self_written(seq) && excluded().is_some() {
        return Err("CLIPBOARD_EXCLUDED");
    }
    let text = read_text().ok_or("CLIPBOARD_NOT_TEXT")?;
    let m = engine::mask_native(std::slice::from_ref(&*text), Scope::Clipboard { member: member.into(), compartment: compartment.into() })?;
    let masked = Zeroizing::new(m.texts.into_iter().next().unwrap_or_default());
    // 실제로 바뀐 글자가 없으면(0건) 클립보드를 건드리지 않아 원래 서식을 보존한다.
    if *masked == *text {
        return Ok((0, Some(seq)));
    }
    if !write_text(&masked, true) {
        return Err("CLIPBOARD_WRITE_FAILED");
    }
    drop(_open);
    let written = confirm_written(&win);
    if let Some(w) = written {
        note_written(w);
    }
    Ok((m.found.len(), written))
}

/// 클립보드의 센티넬을 현재 칸 클립보드 풀로 복원해 다시 쓴다.
pub fn restore_to_clipboard(member: &str, compartment: &str) -> Result<(usize, usize), &'static str> {
    let win = MsgWindow::new().ok_or("CLIPBOARD_WINDOW_FAILED")?;
    let _open = Open::new(win.0)?;
    let seq = unsafe { GetClipboardSequenceNumber() };
    // 자체 기록한 내용이 아니면 비밀번호 관리자 등 제외 표식을 원문 읽기 전에 먼저 본다.
    if !self_written(seq) && excluded().is_some() {
        return Err("CLIPBOARD_EXCLUDED");
    }
    let text = read_text().ok_or("CLIPBOARD_NOT_TEXT")?;
    let mut u = engine::unmask_native(std::slice::from_ref(&*text), Scope::Clipboard { member: member.into(), compartment: compartment.into() })?;
    let restored = if u.texts.is_empty() { Zeroizing::new(String::new()) } else { u.texts.swap_remove(0) };
    // 복원한 토큰이 0건이어도 이스케이프(만료된 가짜 센티넬 등)가 풀려 글이 달라졌으면 그 결과를 쓴다.
    if u.restored > 0 || *restored != *text {
        if !write_text(&restored, true) {
            return Err("CLIPBOARD_WRITE_FAILED");
        }
        drop(_open);
        if let Some(w) = confirm_written(&win) {
            note_written(w);
        }
    }
    Ok((u.restored, u.unknown))
}

/// 시험용: 글과 표식을 쓴다. marker: none | monitor | history0 | history1 | historyShort
#[cfg(any(test, feature = "test-hooks"))]
pub fn test_set(text: &str, marker: &str) -> Result<u32, &'static str> {
    let win = MsgWindow::new().ok_or("CLIPBOARD_WINDOW_FAILED")?;
    {
        let _open = Open::new(win.0)?;
        if !write_text(text, false) {
            return Err("CLIPBOARD_WRITE_FAILED");
        }
        let f = formats();
        unsafe {
            match marker {
                "monitor" => {
                    put(f.exclude_monitor, &0u32.to_le_bytes());
                }
                "history0" => {
                    put(f.history, &0u32.to_le_bytes());
                }
                "history1" => {
                    put(f.history, &1u32.to_le_bytes());
                }
                "historyShort" => {
                    put(f.history, &[0u8, 0u8]);
                }
                _ => {}
            }
        }
    }
    // 내용 변경 번호는 잠금을 닫은 뒤에 확정된다
    Ok(unsafe { GetClipboardSequenceNumber() })
}

/// 시험용: 지금 클립보드 글과 제외 표식 상태.
#[cfg(any(test, feature = "test-hooks"))]
pub fn test_read() -> Result<(String, bool, bool), &'static str> {
    let win = MsgWindow::new().ok_or("CLIPBOARD_WINDOW_FAILED")?;
    let _open = Open::new(win.0)?;
    let f = formats();
    let protected = unsafe { IsClipboardFormatAvailable(f.history) != 0 && IsClipboardFormatAvailable(f.cloud) != 0 };
    let excluded_now = excluded().is_some();
    Ok((read_text().map(|s| s.to_string()).unwrap_or_default(), protected, excluded_now))
}

// ───────────── 상시 감시 스레드(Opt-in) ─────────────

struct Guard {
    thread_id: u32,
    /// 시작 중 취소(시작 직후 바로 stop하면 뒤늦게 감시가 켜지지 않게 한다).
    cancel: Arc<AtomicBool>,
    member: String,
    compartment: String,
    last_seq: Option<u32>,
}

fn guard() -> &'static Mutex<Option<Guard>> {
    static G: OnceLock<Mutex<Option<Guard>>> = OnceLock::new();
    G.get_or_init(|| Mutex::new(None))
}

fn events() -> &'static Mutex<VecDeque<serde_json::Value>> {
    static E: OnceLock<Mutex<VecDeque<serde_json::Value>>> = OnceLock::new();
    E.get_or_init(|| Mutex::new(VecDeque::new()))
}

fn push(ev: serde_json::Value) {
    let mut q = events().lock().unwrap_or_else(|e| e.into_inner());
    if q.len() > 64 {
        q.pop_front();
    }
    q.push_back(ev);
}

pub fn poll() -> Vec<serde_json::Value> {
    events().lock().unwrap_or_else(|e| e.into_inner()).drain(..).collect()
}

const HK_MASK: i32 = 0x5301;
const HK_RESTORE: i32 = 0x5302;

fn modifiers_down() -> bool {
    unsafe {
        [VK_CONTROL, VK_MENU, VK_SHIFT, b'V' as u16, b'R' as u16].iter().any(|&k| (GetAsyncKeyState(k as i32) as u16 & 0x8000) != 0)
    }
}

/// Ctrl+V 네 입력이 모두 들어가면 true.
fn send_ctrl_v() -> bool {
    let key = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { 0 }, time: 0, dwExtraInfo: 0 } },
    };
    let inputs = [key(VK_CONTROL, false), key(b'V' as u16, false), key(b'V' as u16, true), key(VK_CONTROL, true)];
    let sent = unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32) };
    sent as usize == inputs.len()
}

/// 단축키를 누른 순간의 감시 상태.
#[derive(Clone)]
struct Active {
    cancel: Arc<AtomicBool>,
    member: String,
    compartment: String,
    last_seq: Option<u32>,
}

fn scope_now() -> Option<Active> {
    guard().lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|g| Active { cancel: g.cancel.clone(), member: g.member.clone(), compartment: g.compartment.clone(), last_seq: g.last_seq })
}

/// 누른 뒤 기다리는 사이 감시가 꺼지거나(`stop`) 다른 회원 · 칸으로 바뀌지 않았는지.
fn still_active(a: &Active) -> bool {
    !a.cancel.load(Ordering::SeqCst)
        && guard().lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|g| Arc::ptr_eq(&g.cancel, &a.cancel) && g.member == a.member && g.compartment == a.compartment)
}

fn on_mask_hotkey() {
    let Some(active) = scope_now() else { return };
    let fg = unsafe { GetForegroundWindow() };
    let t0 = Instant::now();
    while modifiers_down() && t0.elapsed() < Duration::from_millis(800) {
        std::thread::sleep(Duration::from_millis(10));
    }
    let timed_out = modifiers_down();
    // 키를 떼기를 기다리는 동안(최대 800ms) 로그아웃 · 칸 전환이 있었으면 이전 칸 이름으로 가리거나 붙여 넣지 않는다.
    if !still_active(&active) {
        push(serde_json::json!({ "type": "clipboard-mask-cancelled", "error": "CLIPBOARD_GUARD_CANCELLED" }));
        return;
    }
    let same_window = unsafe { GetForegroundWindow() } == fg;
    // 감지 시점 seqNo가 있으면 그것과, 없으면 지금 내용 그대로를 대상으로 한다.
    let expected = active.last_seq.or_else(|| inspect().ok().map(|i| i.seq));
    match mask_to_clipboard(expected, &active.member, &active.compartment) {
        Ok((count, written_seq)) => {
            // 붙여넣기 직전: 대상 창과 자체 기록 seqNo를 다시 확인한다(그사이 바뀌면 수동 붙여넣기).
            let still = !timed_out && still_active(&active) && unsafe { GetForegroundWindow() } == fg && written_seq == Some(unsafe { GetClipboardSequenceNumber() });
            if same_window && still && send_ctrl_v() {
                push(serde_json::json!({ "type": "clipboard-masked", "count": count, "pasted": true }));
            } else {
                push(serde_json::json!({ "type": "clipboard-masked", "count": count, "pasted": false, "notice": "manual-paste" }));
            }
        }
        Err(code) => push(serde_json::json!({ "type": "clipboard-mask-cancelled", "error": code })),
    }
    if still_active(&active) {
        if let Some(g) = guard().lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            g.last_seq = None;
        }
    }
}

fn on_restore_hotkey() {
    let Some(active) = scope_now().filter(still_active) else { return };
    match restore_to_clipboard(&active.member, &active.compartment) {
        Ok((restored, unknown)) => push(serde_json::json!({ "type": "clipboard-restored", "restored": restored, "unknown": unknown })),
        Err(code) => push(serde_json::json!({ "type": "clipboard-restore-failed", "error": code })),
    }
}

fn on_update() {
    match inspect() {
        Ok(i) => {
            if let Some(g) = guard().lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
                g.last_seq = if i.count > 0 { Some(i.seq) } else { None };
            }
            if let Some(r) = i.skip {
                if r == "password-manager" {
                    push(serde_json::json!({ "type": "clipboard-skipped", "reason": r }));
                }
            } else if i.count > 0 {
                push(serde_json::json!({ "type": "clipboard-pii", "count": i.count, "seq": i.seq }));
            }
        }
        Err(code) => push(serde_json::json!({ "type": "clipboard-inspect-failed", "error": code })),
    }
}

/// 상시 감시 켜기(사용자가 켤 때만). 단축키 Ctrl+Alt+Shift+V / R.
pub fn start(member: &str, compartment: &str) -> Result<bool, &'static str> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut g = guard().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(g) = g.as_mut() {
            g.member = member.into();
            g.compartment = compartment.into();
            return Ok(false);
        }
        *g = Some(Guard { thread_id: 0, cancel: cancel.clone(), member: member.into(), compartment: compartment.into(), last_seq: None });
    }
    // 이 시작 시도의 guard만 되돌린다(그사이 다른 시도가 들어섰으면 건드리지 않는다).
    let reset = |cancel: &Arc<AtomicBool>| {
        let mut g = guard().lock().unwrap_or_else(|e| e.into_inner());
        if g.as_ref().is_some_and(|x| Arc::ptr_eq(&x.cancel, cancel)) {
            *g = None;
        }
    };
    let (tx, rx) = std::sync::mpsc::channel::<Result<(u32, bool), &'static str>>();
    let thread_cancel = cancel.clone();
    let spawned = std::thread::Builder::new().name("synk-shield-clipboard".into()).spawn(move || unsafe {
        let Some(win) = MsgWindow::new() else {
            let _ = tx.send(Err("CLIPBOARD_WINDOW_FAILED"));
            return;
        };
        let tid = windows_sys::Win32::System::Threading::GetCurrentThreadId();
        let mods = MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT;
        let hk1 = RegisterHotKey(win.0, HK_MASK, mods, b'V' as u32) != 0;
        let hk2 = RegisterHotKey(win.0, HK_RESTORE, mods, b'R' as u32) != 0;
        let listen = AddClipboardFormatListener(win.0) != 0;
        let cleanup = |win: MsgWindow| {
            RemoveClipboardFormatListener(win.0);
            UnregisterHotKey(win.0, HK_MASK);
            UnregisterHotKey(win.0, HK_RESTORE);
            drop(win);
        };
        if !listen {
            cleanup(win);
            let _ = tx.send(Err("CLIPBOARD_LISTENER_FAILED"));
            return;
        }
        if thread_cancel.load(Ordering::SeqCst) {
            cleanup(win);
            let _ = tx.send(Err("CLIPBOARD_GUARD_CANCELLED"));
            return;
        }
        // 시작을 기다리던 쪽이 이미 시간 초과로 떠났으면 감시를 켜지 않는다.
        if tx.send(Ok((tid, hk1 && hk2))).is_err() {
            cleanup(win);
            return;
        }
        let mut msg: MSG = std::mem::zeroed();
        while !thread_cancel.load(Ordering::SeqCst) && GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
            // 기다리는 동안 취소되었으면 받은 메시지를 처리하지 않고 끝낸다.
            if thread_cancel.load(Ordering::SeqCst) {
                break;
            }
            match msg.message {
                WM_CLIPBOARDUPDATE => on_update(),
                WM_HOTKEY if msg.wParam as i32 == HK_MASK => on_mask_hotkey(),
                WM_HOTKEY if msg.wParam as i32 == HK_RESTORE => on_restore_hotkey(),
                _ => {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
        cleanup(win);
    });
    if spawned.is_err() {
        reset(&cancel);
        return Err("THREAD_SPAWN_FAILED");
    }
    match rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok((tid, hotkeys))) => {
            let mut g = guard().lock().unwrap_or_else(|e| e.into_inner());
            match g.as_mut() {
                Some(x) if Arc::ptr_eq(&x.cancel, &cancel) && !cancel.load(Ordering::SeqCst) => {
                    x.thread_id = tid;
                    drop(g);
                    push(serde_json::json!({ "type": "clipboard-guard", "on": true, "hotkeys": hotkeys }));
                    Ok(true)
                }
                _ => {
                    // 시작 중에 stop이 들어왔다: 뒤늦게 켜진 감시를 바로 끈다.
                    drop(g);
                    cancel.store(true, Ordering::SeqCst);
                    unsafe { PostThreadMessageW(tid, WM_QUIT, 0, 0) };
                    Err("CLIPBOARD_GUARD_CANCELLED")
                }
            }
        }
        Ok(Err(e)) => {
            reset(&cancel);
            Err(e)
        }
        Err(_) => {
            cancel.store(true, Ordering::SeqCst);
            reset(&cancel);
            Err("CLIPBOARD_GUARD_TIMEOUT")
        }
    }
}

pub fn stop() -> bool {
    let g = guard().lock().unwrap_or_else(|e| e.into_inner()).take();
    match g {
        Some(g) => {
            g.cancel.store(true, Ordering::SeqCst);
            if g.thread_id != 0 {
                unsafe { PostThreadMessageW(g.thread_id, WM_QUIT, 0, 0) };
            }
            true
        }
        None => false,
    }
}

pub fn running() -> bool {
    guard().lock().unwrap_or_else(|e| e.into_inner()).is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 실제 사용자 클립보드를 건드리지 않게 이 시험 프로세스만의 창 스테이션(클립보드가 따로 있다)으로 옮긴다.
    /// 전역 상태(LAST_WRITTEN_SEQ · guard)를 쓰는 시험끼리는 차례로 돈다.
    fn isolated() -> std::sync::MutexGuard<'static, ()> {
        use std::ffi::c_void;
        #[link(name = "user32")]
        extern "system" {
            fn CreateWindowStationW(name: *const u16, flags: u32, access: u32, sa: *const c_void) -> *mut c_void;
            fn SetProcessWindowStation(h: *mut c_void) -> i32;
            fn CreateDesktopW(name: *const u16, device: *const u16, mode: *const c_void, flags: u32, access: u32, sa: *const c_void) -> *mut c_void;
            fn SetThreadDesktop(h: *mut c_void) -> i32;
        }
        static STATION: OnceLock<bool> = OnceLock::new();
        static SERIAL: Mutex<()> = Mutex::new(());
        let g = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
        let ok = *STATION.get_or_init(|| unsafe {
            let ws = CreateWindowStationW(ptr::null(), 0, 0x37f, ptr::null());
            !ws.is_null() && SetProcessWindowStation(ws) != 0
        });
        assert!(ok, "시험용 창 스테이션을 만들지 못함");
        let name: Vec<u16> = format!("t{:?}", std::thread::current().id()).encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let d = CreateDesktopW(name.as_ptr(), ptr::null(), ptr::null(), 0, 0x1ff, ptr::null());
            assert!(!d.is_null() && SetThreadDesktop(d) != 0, "시험용 데스크톱을 만들지 못함");
        }
        g
    }

    fn set_guard(member: &str, compartment: &str) -> Arc<AtomicBool> {
        let cancel = Arc::new(AtomicBool::new(false));
        *guard().lock().unwrap() = Some(Guard { thread_id: 0, cancel: cancel.clone(), member: member.into(), compartment: compartment.into(), last_seq: None });
        cancel
    }

    #[test]
    fn self_written_requires_matching_in_process_seq() {
        let _g = isolated();
        // 기록 seqNo가 없거나 다르면 토큰 포맷이 있어도 자체 기록이 아니다(클립보드를 열지 않고 판정이 끝난다)
        LAST_WRITTEN_SEQ.store(NO_SEQ, Ordering::SeqCst);
        assert!(!own_seq_matches(7));
        assert!(!self_written(7));
        note_written(42);
        assert!(own_seq_matches(42));
        assert!(!own_seq_matches(43));
        assert!(!self_written(43));
        LAST_WRITTEN_SEQ.store(NO_SEQ, Ordering::SeqCst);
    }

    #[test]
    fn written_seq_is_confirmed_under_lock() {
        let _s = crate::engine::tests::serial();
        let _g = isolated();
        test_set("연락처 010-1234-5678", "none").unwrap();
        let (n, seq) = mask_to_clipboard(None, "mw", "cw").unwrap();
        assert_eq!(n, 1);
        // 확정한 번호가 지금 번호와 같아야 자체 기록으로 알아보고 자동 붙여넣기가 된다.
        assert_eq!(seq, Some(unsafe { GetClipboardSequenceNumber() }));
        assert_eq!(inspect().unwrap().skip, Some("self-written"));
        // 우리가 쓴 뒤 다른 창이 복사했으면 그 번호를 우리 것으로 적지 않는다.
        let win = MsgWindow::new().unwrap();
        {
            let _o = Open::new(win.0).unwrap();
            assert!(write_text("가린 글", true));
        }
        assert!(confirm_written(&win).is_some());
        test_set("다른 프로그램 글", "none").unwrap();
        assert_eq!(confirm_written(&win), None);
        crate::engine::clear_all();
    }

    #[test]
    fn restore_writes_unescaped_text_without_tokens() {
        let _s = crate::engine::tests::serial();
        let _g = isolated();
        let sc = || Scope::Clipboard { member: "mu".into(), compartment: "cu".into() };
        // 입력에 있던 가짜 센티넬은 이스케이프되어 나간다. 되돌릴 토큰이 없어도 원래 글로 돌아와야 한다.
        let raw = "메모 ⟪PII_00000000:연락처:1⟫ 끝".to_string();
        let m = engine::mask(std::slice::from_ref(&raw), sc(), false).unwrap();
        assert_ne!(m.texts[0], raw);
        test_set(&m.texts[0], "none").unwrap();
        assert_eq!(restore_to_clipboard("mu", "cu").unwrap().0, 0);
        assert_eq!(test_read().unwrap().0, raw);
        // 바뀔 것이 없으면 원래 서식을 보존하려고 쓰지 않는다.
        let seq = test_set("그냥 글", "none").unwrap();
        restore_to_clipboard("mu", "cu").unwrap();
        assert_eq!(unsafe { GetClipboardSequenceNumber() }, seq);
        crate::engine::clear_all();
    }

    #[test]
    fn native_mask_round_trip_stays_in_clipboard() {
        let _s = crate::engine::tests::serial();
        let _g = isolated();
        test_set("연락처 010-1234-5678", "none").unwrap();
        mask_to_clipboard(None, "mj", "cj").unwrap();
        let masked = test_read().unwrap().0;
        let r = crate::ops::dispatch("pii-unmask", &serde_json::json!({ "mode": "preview", "member": "mj", "compartment": "cj", "text": masked })).unwrap();
        assert_eq!((r["restoredCount"].as_u64(), r["unknownCount"].as_u64()), (Some(0), Some(1)));
        assert!(!r.to_string().contains("5678"));
        assert_eq!(restore_to_clipboard("mj", "cj").unwrap().0, 1);
        assert_eq!(test_read().unwrap().0, "연락처 010-1234-5678");
        crate::engine::clear_all();
    }

    #[test]
    fn hotkey_state_rechecked_after_key_release_wait() {
        let _g = isolated();
        let cancel = set_guard("m1", "c1");
        let a = scope_now().unwrap();
        assert!(still_active(&a));
        // 기다리는 사이 다른 칸으로 바뀜(start가 감시 대상만 갈아 끼운다)
        guard().lock().unwrap().as_mut().unwrap().compartment = "c2".into();
        assert!(!still_active(&a));
        guard().lock().unwrap().as_mut().unwrap().compartment = "c1".into();
        assert!(still_active(&a));
        // stop
        cancel.store(true, Ordering::SeqCst);
        assert!(!still_active(&a));
        // 껐다 다시 켜도 앞선 누름은 무효다.
        set_guard("m1", "c1");
        assert!(!still_active(&a));
        *guard().lock().unwrap() = None;
        assert!(!still_active(&a) && scope_now().is_none());
    }
}
