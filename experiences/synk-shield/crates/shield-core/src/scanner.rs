//! 파일·폴더 시그니처 스캐너.
//! - 역공격 4대 상한: 단일 파일 64 MiB(초과는 PE 앞 1 MiB + 뒤 1 MiB 검사, SIZE_LIMIT), `.zip` 압축비 100:1·중첩 2·누적 64 MiB,
//!   파일당 5,000 ms(SCAN_TIMEOUT), 스캔 핸들 1회 열기로 fileIdentity·SHA-256과 규칙 검사를 함께 한다.
//! - 공유 위반은 500ms → 1s → 2s → 4s 백오프(총 7.5초) 뒤에도 잠겨 있으면 ACCESS_UNAVAILABLE.
//! - 폴더 재귀 중 링크(심볼릭·정션)와 클라우드 자리표시는 핸들을 열지 않고 건너뛰어 「확인하지 못함」에 더한다.
use crate::pathsafe::{self, EntryInfo};
use crate::util::{hex, sha256_hex};
use crate::yara::{Hit, RuleSet};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant};

pub const MAX_FILE_BYTES: u64 = 64 * 1024 * 1024;
pub const EDGE_BYTES: u64 = 1024 * 1024;
pub const MID_BYTES: u64 = 64 * 1024;
pub const ZIP_RATIO_LIMIT: u64 = 100;
pub const ZIP_DEPTH_LIMIT: u32 = 2;
pub const ZIP_TOTAL_LIMIT: u64 = 64 * 1024 * 1024;
pub const FILE_TIMEOUT: Duration = Duration::from_millis(5000);
/// 폴더 재귀 깊이 상한. 넘는 하위 폴더는 `DEPTH_LIMIT` 「확인하지 못함」 항목이 된다.
pub const MAX_DIR_DEPTH: u32 = 32;
pub const DEFAULT_BACKOFF_MS: [u64; 4] = [500, 1000, 2000, 4000];
/// 호출부가 줄 수 있는 잠금 재시도 대기 한 번의 상한.
pub const MAX_BACKOFF_MS: u64 = 60_000;

pub const SCAN_EXT: &[&str] = &["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "hta", "lnk", "scr", "dll", "zip"];
pub const UNSUPPORTED_EXT: &[&str] = &["iso", "img", "7z", "rar", "docm", "xlsm", "pptm", "url", "wsf", "chm", "cab", "vhd", "vhdx", "jar", "gz", "tar"];
pub const SKIP_EXT: &[&str] = &["crdownload", "part", "tmp", "opdownload", "partial", "download"];

// ───────────── 규칙 저장소 ─────────────

fn rules_cell() -> &'static RwLock<Arc<RuleSet>> {
    static R: OnceLock<RwLock<Arc<RuleSet>>> = OnceLock::new();
    R.get_or_init(|| RwLock::new(Arc::new(crate::yara::compile(crate::yara::BUILTIN_RULES).expect("builtin rules compile"))))
}

pub fn rules() -> Arc<RuleSet> {
    rules_cell().read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// 새 규칙 원문을 컴파일해 성공할 때만 교체한다. 실패하면 기존 규칙을 그대로 둔다(BUNDLE_COMPILE_FAILED).
pub fn set_rules(src: &str, include_builtin: bool) -> Result<(usize, String), String> {
    let text = if include_builtin { format!("{}\n{}", crate::yara::BUILTIN_RULES, src) } else { src.to_string() };
    let rs = crate::yara::compile(&text)?;
    let out = (rs.count(), rs.source_sha256.clone());
    *rules_cell().write().unwrap_or_else(|e| e.into_inner()) = Arc::new(rs);
    Ok(out)
}

pub fn reset_rules() {
    *rules_cell().write().unwrap_or_else(|e| e.into_inner()) = Arc::new(crate::yara::compile(crate::yara::BUILTIN_RULES).expect("builtin"));
}

// ───────────── 취소 ─────────────

/// scanId → 실행 중인 등록들(실행 토큰, 취소 깃발). 같은 scanId가 겹쳐 등록돼도 서로의 등록을 지우지 않는다.
type CancelMap = HashMap<String, Vec<(u64, Arc<AtomicBool>)>>;

fn cancels() -> &'static Mutex<CancelMap> {
    static C: OnceLock<Mutex<CancelMap>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 취소 깃발을 등록하고 (실행 토큰, 깃발)을 돌려준다. 해제는 이 토큰으로 자기 등록만 지운다.
pub fn register_cancel(id: &str) -> (u64, Arc<AtomicBool>) {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let token = NEXT.fetch_add(1, Ordering::SeqCst);
    let f = Arc::new(AtomicBool::new(false));
    cancels().lock().unwrap_or_else(|e| e.into_inner()).entry(id.to_string()).or_default().push((token, f.clone()));
    (token, f)
}

/// 그 scanId로 실행 중인 모든 등록을 취소한다. 하나라도 있었으면 true.
pub fn cancel(id: &str) -> bool {
    match cancels().lock().unwrap_or_else(|e| e.into_inner()).get(id) {
        Some(runs) if !runs.is_empty() => {
            for (_, f) in runs {
                f.store(true, Ordering::SeqCst);
            }
            true
        }
        _ => false,
    }
}

/// 자기 실행 토큰의 등록만 지운다(같은 scanId로 뒤에 시작한 실행의 등록은 남긴다).
pub fn unregister_cancel(id: &str, token: u64) {
    let mut m = cancels().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(runs) = m.get_mut(id) {
        runs.retain(|(t, _)| *t != token);
        if runs.is_empty() {
            m.remove(id);
        }
    }
}

// ───────────── 열기 ─────────────

#[derive(Clone, Debug)]
pub struct Opts {
    pub backoff_ms: Vec<u64>,
    pub timeout: Duration,
    pub max_files: usize,
    pub recursive: bool,
}

impl Default for Opts {
    fn default() -> Self {
        Opts { backoff_ms: DEFAULT_BACKOFF_MS.to_vec(), timeout: FILE_TIMEOUT, max_files: 20_000, recursive: true }
    }
}

/// 읽기 공유로 연다(쓰는 중이면 공유 위반). 공유 위반·접근 거부는 백오프 재시도.
#[cfg(windows)]
pub fn open_read(path: &Path, backoff: &[u64], extra_access: u32, cancel: Option<&AtomicBool>) -> Result<std::fs::File, &'static str> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
    let mut attempt = 0;
    loop {
        if is_cancelled(cancel) {
            return Err("CANCELLED");
        }
        let mut o = std::fs::OpenOptions::new();
        o.read(true).share_mode(FILE_SHARE_READ);
        if extra_access != 0 {
            o.access_mode(0x8000_0000 | extra_access);
        }
        match o.open(path) {
            Ok(f) => return Ok(f),
            Err(e) => match e.raw_os_error() {
                Some(2) | Some(3) => return Err("FILE_MISSING_OR_REMOVED"),
                Some(32) | Some(33) | Some(5) if attempt < backoff.len() => {
                    // 잠금 재시도 대기 중에도 취소를 50ms 단위로 확인한다
                    let wait = Duration::from_millis(backoff[attempt].min(MAX_BACKOFF_MS));
                    let Some(until) = Instant::now().checked_add(wait) else { return Err("ACCESS_UNAVAILABLE") };
                    loop {
                        let left = until.saturating_duration_since(Instant::now());
                        if left.is_zero() {
                            break;
                        }
                        if is_cancelled(cancel) {
                            return Err("CANCELLED");
                        }
                        std::thread::sleep(left.min(Duration::from_millis(50)));
                    }
                    attempt += 1;
                }
                _ => return Err("ACCESS_UNAVAILABLE"),
            },
        }
    }
}

/// 열린 핸들의 (볼륨 일련번호 + 128비트 FileId) 문자열과 링크 수.
#[cfg(windows)]
pub fn file_id(f: &std::fs::File) -> Option<(String, u32)> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        FileIdInfo, GetFileInformationByHandle, GetFileInformationByHandleEx, BY_HANDLE_FILE_INFORMATION, FILE_ID_INFO,
    };
    unsafe {
        let h = f.as_raw_handle() as _;
        let mut info: FILE_ID_INFO = std::mem::zeroed();
        let mut bh: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
        if GetFileInformationByHandle(h, &mut bh) == 0 {
            return None;
        }
        let id = if GetFileInformationByHandleEx(h, FileIdInfo, &mut info as *mut _ as *mut _, std::mem::size_of::<FILE_ID_INFO>() as u32) != 0 {
            format!("{:016x}-{}", info.VolumeSerialNumber, hex(&info.FileId.Identifier))
        } else {
            format!("{:016x}-{:08x}{:08x}", bh.dwVolumeSerialNumber, bh.nFileIndexHigh, bh.nFileIndexLow)
        };
        Some((id, bh.nNumberOfLinks))
    }
}

/// 마지막 쓰기 시각(1601-01-01부터 나노초).
#[cfg(windows)]
pub fn mtime_ns(f: &std::fs::File) -> u64 {
    use std::os::windows::fs::MetadataExt;
    f.metadata().map(|m| m.last_write_time().saturating_mul(100)).unwrap_or(0)
}

// ───────────── 파일 식별자 ─────────────

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Identity {
    pub size: u64,
    pub mtime_ns: u64,
    pub full_sha256: Option<String>,
    pub partial: Option<[String; 5]>,
}

impl Identity {
    pub fn to_json(&self) -> Value {
        match (&self.full_sha256, &self.partial) {
            (Some(h), _) => json!({ "size": self.size, "mtimeNs": self.mtime_ns.to_string(), "fullSha256": h }),
            (None, Some(p)) => json!({
                "size": self.size, "mtimeNs": self.mtime_ns.to_string(),
                "headSha256": p[0], "mid25Sha256": p[1], "mid50Sha256": p[2], "mid75Sha256": p[3], "tailSha256": p[4],
            }),
            _ => json!({ "size": self.size, "mtimeNs": self.mtime_ns.to_string() }),
        }
    }

    pub fn from_json(v: &Value) -> Option<Self> {
        let size = v.get("size")?.as_u64()?;
        let mtime_ns = v.get("mtimeNs").and_then(|x| x.as_str().and_then(|s| s.parse().ok()).or_else(|| x.as_u64()))?;
        if let Some(h) = v.get("fullSha256").and_then(Value::as_str) {
            return Some(Identity { size, mtime_ns, full_sha256: Some(h.to_string()), partial: None });
        }
        let g = |k: &str| v.get(k).and_then(Value::as_str).map(String::from);
        Some(Identity {
            size,
            mtime_ns,
            full_sha256: None,
            partial: Some([g("headSha256")?, g("mid25Sha256")?, g("mid50Sha256")?, g("mid75Sha256")?, g("tailSha256")?]),
        })
    }
}

fn read_at(f: &mut std::fs::File, off: u64, len: u64) -> std::io::Result<Vec<u8>> {
    f.seek(SeekFrom::Start(off))?;
    let mut buf = vec![0u8; len as usize];
    f.read_exact(&mut buf)?;
    Ok(buf)
}

/// 64 MiB 초과 파일의 부분 식별자와 앞·뒤 검사 버퍼.
pub fn partial_identity(f: &mut std::fs::File, size: u64, mtime: u64) -> std::io::Result<(Identity, Vec<u8>, Vec<u8>)> {
    let head = read_at(f, 0, EDGE_BYTES.min(size))?;
    let tail = read_at(f, size - EDGE_BYTES.min(size), EDGE_BYTES.min(size))?;
    let mut mids = Vec::new();
    for pct in [25u64, 50, 75] {
        let off = (size / 100 * pct).min(size.saturating_sub(MID_BYTES));
        mids.push(sha256_hex(&read_at(f, off, MID_BYTES.min(size))?));
    }
    let id = Identity {
        size,
        mtime_ns: mtime,
        full_sha256: None,
        partial: Some([sha256_hex(&head), mids[0].clone(), mids[1].clone(), mids[2].clone(), sha256_hex(&tail)]),
    };
    Ok((id, head, tail))
}

// ───────────── zip ─────────────

#[derive(Debug, Default)]
struct ZipVerdict {
    hits: Vec<(String, Hit)>,
    bomb: bool,
    limit: bool,
    encrypted: bool,
    unsupported: bool,
    /// 규칙·압축 검사 도중 기한을 넘겼다(이미 찾은 위험은 `hits`에 남긴다).
    timed_out: bool,
    /// 일치 상한 등으로 규칙을 정확히 평가하지 못했다.
    incomplete: bool,
    cancelled: bool,
}

fn le16(b: &[u8], o: usize) -> Option<u64> {
    b.get(o..o.checked_add(2)?).map(|x| u16::from_le_bytes([x[0], x[1]]) as u64)
}
fn le32(b: &[u8], o: usize) -> Option<u64> {
    b.get(o..o.checked_add(4)?).map(|x| u32::from_le_bytes([x[0], x[1], x[2], x[3]]) as u64)
}

/// CRC-32(IEEE 802.3, ZIP·PNG와 같은 다항식) 표.
const CRC32_TABLE: [u32; 256] = {
    let mut t = [0u32; 256];
    let mut i = 0;
    while i < 256 {
        let mut c = i as u32;
        let mut k = 0;
        while k < 8 {
            c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
            k += 1;
        }
        t[i] = c;
        i += 1;
    }
    t
};

fn crc32(data: &[u8]) -> u32 {
    !data.iter().fold(!0u32, |c, &b| CRC32_TABLE[((c ^ b as u32) & 0xFF) as usize] ^ (c >> 8))
}

fn inflate_capped(data: &[u8], cap: usize) -> Result<Vec<u8>, bool> {
    // Err(true) = 상한 초과, Err(false) = 손상
    match miniz_oxide::inflate::decompress_to_vec_with_limit(data, cap) {
        Ok(v) => Ok(v),
        Err(e) => Err(matches!(e.status, miniz_oxide::inflate::TINFLStatus::HasMoreOutput)),
    }
}

/// 끝 중앙 디렉터리 레코드(EOCD) 위치. 주석 길이가 정확히 파일 끝과 맞고
/// 중앙 디렉터리가 EOCD 앞에 들어가는 레코드만 채택한다(본문 속 가짜 서명 무시).
fn find_eocd(data: &[u8]) -> Option<usize> {
    if data.len() < 22 {
        return None;
    }
    let min = data.len().saturating_sub(22 + 0xFFFF);
    (min..=data.len() - 22).rev().find(|&i| {
        if data[i..i + 4] != [0x50, 0x4B, 0x05, 0x06] {
            return false;
        }
        let (Some(clen), Some(cd_size), Some(cd_off)) = (le16(data, i + 20), le32(data, i + 12), le32(data, i + 16)) else { return false };
        i + 22 + clen as usize == data.len() && cd_off.checked_add(cd_size).is_some_and(|end| end <= i as u64)
    })
}

/// 압축비 100:1 초과(크기 무관, 오버플로 없는 u128 비교).
fn ratio_exceeded(usize_: u64, csize: u64) -> bool {
    usize_ as u128 > csize.max(1) as u128 * ZIP_RATIO_LIMIT as u128
}

const LFH_SIG: [u8; 4] = [0x50, 0x4B, 0x03, 0x04];
const CDH_SIG: [u8; 4] = [0x50, 0x4B, 0x01, 0x02];

fn has_sig(b: &[u8], sig: &[u8; 4]) -> bool {
    b.windows(4).any(|w| w == sig)
}

/// 중앙 디렉터리(CDH)와 로컬 헤더(LFH)가 서로 맞는지 본다(닫힌 실패용 구조 검사).
/// - 항목마다 LFH의 플래그·압축 방식·파일 이름이 CDH와 같아야 한다.
/// - 데이터 기술자(플래그 비트 3)를 쓰지 않으면 LFH의 CRC-32·압축 크기·원본 크기도 CDH와 같아야 한다.
/// - CDH 레코드는 EOCD 개수만큼 정확히 `cd_size`를 다 써야 한다(남는·모자란 CDH 없음).
/// - CDH가 가리키지 않는 숨은 LFH가 항목 사이·앞·뒤 빈틈에 없어야 하고, 항목끼리 겹치지 않아야 한다.
fn zip_structure_ok(data: &[u8], eocd: usize) -> bool {
    let (Some(disk_count), Some(count), Some(cd_size), Some(cd_off)) = (le16(data, eocd + 8), le16(data, eocd + 10), le32(data, eocd + 12), le32(data, eocd + 16)) else {
        return false;
    };
    if disk_count != count {
        return false;
    }
    let (cd_off, cd_end) = (cd_off as usize, (cd_off + cd_size) as usize);
    let mut p = cd_off;
    let mut spans: Vec<(usize, usize)> = Vec::with_capacity(count as usize);
    for _ in 0..count {
        if data.get(p..p + 4) != Some(&CDH_SIG) {
            return false;
        }
        let (Some(flags), Some(method), Some(csize), Some(nlen), Some(elen), Some(clen), Some(loff)) =
            (le16(data, p + 8), le16(data, p + 10), le32(data, p + 20), le16(data, p + 28), le16(data, p + 30), le16(data, p + 32), le32(data, p + 42))
        else {
            return false;
        };
        let (nlen, loff) = (nlen as usize, loff as usize);
        let Some(name) = data.get(p + 46..p + 46 + nlen) else { return false };
        if data.get(loff..loff + 4) != Some(&LFH_SIG) {
            return false;
        }
        let (Some(lflags), Some(lmethod), Some(ln), Some(le)) = (le16(data, loff + 6), le16(data, loff + 8), le16(data, loff + 26), le16(data, loff + 28)) else {
            return false;
        };
        if lflags != flags || lmethod != method || data.get(loff + 30..loff + 30 + ln as usize) != Some(name) {
            return false;
        }
        // 압축 프로그램마다 LFH와 CDH 가운데 믿는 쪽이 달라, 크기가 다르면 우리가 본 내용과 풀리는 내용이 달라진다
        let sizes = |at: usize| data.get(at..at + 12);
        if flags & 8 == 0 && sizes(loff + 14) != sizes(p + 16) {
            return false;
        }
        let mut end = loff + 30 + ln as usize + le as usize + csize as usize;
        if flags & 8 != 0 {
            // 데이터 기술자: 선택 서명(4) + CRC·두 크기(12)
            end += if data.get(end..end + 4) == Some(&[0x50, 0x4B, 0x07, 0x08]) { 16 } else { 12 };
        }
        if end > cd_off {
            return false;
        }
        spans.push((loff, end));
        p += 46 + nlen + elen as usize + clen as usize;
    }
    if p != cd_end || cd_end > eocd || has_sig(&data[cd_end..eocd], &CDH_SIG) || has_sig(&data[cd_end..eocd], &LFH_SIG) {
        return false;
    }
    spans.sort_unstable();
    let mut cur = 0usize;
    for (s, e) in spans {
        if s < cur || has_sig(&data[cur..s], &LFH_SIG) {
            return false;
        }
        cur = e;
    }
    !has_sig(&data[cur..cd_off], &LFH_SIG)
}

fn deadline_passed(deadline: Instant) -> bool {
    Instant::now() > deadline
}

struct ZipCtx<'a> {
    rs: &'a RuleSet,
    deadline: Instant,
    cancel: Option<&'a AtomicBool>,
}

fn scan_zip(data: &[u8], depth: u32, budget: &mut u64, cx: &ZipCtx, v: &mut ZipVerdict, prefix: &str) {
    if depth > ZIP_DEPTH_LIMIT {
        v.limit = true;
        return;
    }
    let Some(eocd) = find_eocd(data) else {
        v.unsupported = true;
        return;
    };
    let (Some(count), Some(cd_off)) = (le16(data, eocd + 10), le32(data, eocd + 16)) else {
        v.unsupported = true;
        return;
    };
    if cd_off == 0xFFFF_FFFF || count == 0xFFFF {
        v.unsupported = true; // ZIP64는 1단계 미지원
        return;
    }
    if count == 0 && data.windows(4).any(|w| w == [0x50, 0x4B, 0x03, 0x04]) {
        // 로컬 헤더는 있는데 중앙 디렉터리가 비었다: 내용을 열어보지 못한 것으로 본다
        v.unsupported = true;
        return;
    }
    if !zip_structure_ok(data, eocd) {
        // CDH·LFH 불일치·숨은 LFH·남는 CDH: 보이는 항목은 계속 검사하되 결과는 「확인하지 못함」으로 닫는다
        v.unsupported = true;
    }
    let mut p = cd_off as usize;
    for _ in 0..count {
        if deadline_passed(cx.deadline) {
            v.timed_out = true;
            return;
        }
        if cx.cancel.is_some_and(|c| c.load(Ordering::SeqCst)) {
            v.cancelled = true;
            return;
        }
        if data.get(p..p + 4) != Some(&[0x50, 0x4B, 0x01, 0x02]) {
            v.unsupported = true;
            return;
        }
        let (Some(flags), Some(method), Some(crc), Some(csize), Some(usize_), Some(nlen), Some(elen), Some(clen), Some(loff)) = (
            le16(data, p + 8),
            le16(data, p + 10),
            le32(data, p + 16),
            le32(data, p + 20),
            le32(data, p + 24),
            le16(data, p + 28),
            le16(data, p + 30),
            le16(data, p + 32),
            le32(data, p + 42),
        ) else {
            v.unsupported = true;
            return;
        };
        let (nlen, elen, clen, loff) = (nlen as usize, elen as usize, clen as usize, loff as usize);
        let Some(name_bytes) = data.get(p + 46..p + 46 + nlen) else {
            v.unsupported = true;
            return;
        };
        let name = String::from_utf8_lossy(name_bytes).to_string();
        p += 46 + nlen + elen + clen;
        if name.ends_with('/') {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        let inner_ext = Path::new(&lower).extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
        if UNSUPPORTED_EXT.contains(&inner_ext.as_str()) {
            // 안쪽 .7z·.rar 등은 열어보지 못한다: 바깥 ZIP도 「확인하지 못함」
            v.unsupported = true;
        }
        if flags & 1 != 0 {
            v.encrypted = true;
            continue;
        }
        if ratio_exceeded(usize_, csize) {
            v.bomb = true;
            return;
        }
        if method == 0 && csize != usize_ {
            // 저장(무압축) 항목인데 두 크기가 다르면 크기를 속인 항목
            v.unsupported = true;
            continue;
        }
        let real = if method == 0 { csize } else { usize_ };
        if real > *budget {
            v.limit = true;
            return;
        }
        // 로컬 헤더 뒤 압축 자료
        if data.get(loff..loff + 4) != Some(&[0x50, 0x4B, 0x03, 0x04]) {
            v.unsupported = true;
            continue;
        }
        let (Some(ln), Some(le)) = (le16(data, loff + 26), le16(data, loff + 28)) else {
            v.unsupported = true;
            continue;
        };
        let start = loff + 30 + ln as usize + le as usize;
        let Some(comp) = data.get(start..start + csize as usize) else {
            v.unsupported = true;
            continue;
        };
        let content = match method {
            0 => comp.to_vec(),
            8 => match inflate_capped(comp, usize_ as usize) {
                Ok(c) if c.len() as u64 == usize_ => c,
                Ok(_) => {
                    // 적힌 크기보다 덜 풀린다: 크기 정보가 맞지 않음
                    v.unsupported = true;
                    continue;
                }
                Err(true) => {
                    // 적힌 크기보다 더 풀린다 = 크기를 속인 압축 폭탄
                    v.bomb = true;
                    return;
                }
                Err(false) => {
                    v.unsupported = true;
                    continue;
                }
            },
            _ => {
                v.unsupported = true;
                continue;
            }
        };
        *budget = budget.saturating_sub(content.len() as u64);
        if crc32(&content) as u64 != crc {
            // 적힌 CRC-32와 다르다 = 손상됐거나 고친 항목. 내용은 계속 검사하되 「확인하지 못함」으로 닫는다
            v.unsupported = true;
        }
        let inner = format!("{prefix}{name}");
        let o = cx.rs.scan_with(&content, content.len() as u64, Some(cx.deadline));
        for h in o.hits {
            v.hits.push((inner.clone(), h));
        }
        v.incomplete |= o.incomplete;
        if o.timed_out {
            v.timed_out = true;
            return;
        }
        // 규칙 일치 직후 취소를 다시 본다
        if is_cancelled(cx.cancel) {
            v.cancelled = true;
            return;
        }
        if lower.ends_with(".zip") || content.starts_with(b"PK\x03\x04") {
            scan_zip(&content, depth + 1, budget, cx, v, &format!("{inner}/"));
            if v.bomb || v.limit || v.timed_out || v.cancelled {
                return;
            }
        }
    }
}

// ───────────── 한 파일 ─────────────

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

fn item(path: &Path, status: &str, code: Option<&str>) -> Value {
    json!({ "path": path.to_string_lossy(), "name": path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), "status": status, "code": code, "rules": [] })
}

fn hits_json(hits: &[(String, Hit)]) -> Vec<Value> {
    hits.iter().map(|(inner, h)| json!({ "rule": h.rule, "severity": h.severity, "description": h.description, "inner": if inner.is_empty() { Value::Null } else { json!(inner) } })).collect()
}

fn is_cancelled(cancel: Option<&AtomicBool>) -> bool {
    cancel.is_some_and(|c| c.load(Ordering::SeqCst))
}

/// 검사 버퍼 하나의 규칙·압축 검사 결과(파일·버퍼 공용).
#[derive(Default)]
struct BufVerdict {
    hits: Vec<(String, Hit)>,
    code: Option<&'static str>,
    cancelled: bool,
    /// 일치 상한·기한 때문에 정확히 평가하지 못한 규칙이 있다(다른 사유 코드에 가려져도 결과의 `incomplete`로 알린다).
    incomplete: bool,
}

/// 버퍼를 규칙과 ZIP 내부까지 검사한다. 기한을 넘기면 이미 찾은 위험은 남기고 `SCAN_TIMEOUT`을 단다.
fn scan_bytes(data: &[u8], filesize: u64, zip_like: bool, deadline: Instant, cancel: Option<&AtomicBool>) -> BufVerdict {
    let rs = rules();
    let mut out = BufVerdict::default();
    let o = rs.scan_with(data, filesize, Some(deadline));
    out.hits.extend(o.hits.into_iter().map(|h| (String::new(), h)));
    out.incomplete = o.incomplete;
    if o.timed_out {
        out.code = Some("SCAN_TIMEOUT");
        return out;
    }
    // 규칙 일치 직후 취소를 다시 본다(찾은 위험은 남긴다)
    if is_cancelled(cancel) {
        out.cancelled = true;
        out.code = Some("CANCELLED");
        return out;
    }
    if zip_like {
        let mut v = ZipVerdict::default();
        let mut budget = ZIP_TOTAL_LIMIT;
        scan_zip(data, 1, &mut budget, &ZipCtx { rs: &rs, deadline, cancel }, &mut v, "");
        out.hits.extend(v.hits);
        out.incomplete |= v.incomplete || v.timed_out;
        out.cancelled = v.cancelled;
        out.code = if v.bomb {
            Some("ZIP_BOMB_SUSPECT")
        } else if v.timed_out {
            Some("SCAN_TIMEOUT")
        } else if v.cancelled {
            Some("CANCELLED")
        } else if v.limit {
            Some("ARCHIVE_LIMIT")
        } else if v.encrypted || v.unsupported {
            Some("UNSUPPORTED_FORMAT")
        } else {
            None
        };
    }
    if out.code.is_none() && out.incomplete {
        out.code = Some("SCAN_INCOMPLETE");
    }
    out
}

/// 위험 규칙은 시간 초과·미확인이어도 버리지 않는다. 규칙이 없고 코드가 있으면 「확인하지 못함」.
fn verdict(hits: &[(String, Hit)], code: Option<&'static str>) -> (&'static str, Option<&'static str>) {
    let status = if hits.iter().any(|(_, h)| h.severity == "danger") {
        "danger"
    } else if code == Some("ZIP_BOMB_SUSPECT") || !hits.is_empty() {
        "caution"
    } else if code.is_some() {
        "unknown"
    } else {
        "ok"
    };
    (status, code.or(if hits.is_empty() { None } else { Some("MALWARE_SUSPECT") }))
}

/// 파일 하나를 검사한다(이미 경로 안전 검사를 통과했다고 본다).
#[cfg(windows)]
pub fn scan_file(path: &Path, info: Option<EntryInfo>, opts: &Opts, cancel: Option<&AtomicBool>) -> Value {
    let start = Instant::now();
    if let Some(i) = info {
        if pathsafe::is_placeholder(i.attrs) {
            return item(path, "unknown", Some("ONEDRIVE_PLACEHOLDER"));
        }
    }
    let ext = ext_of(path);
    if UNSUPPORTED_EXT.contains(&ext.as_str()) {
        return item(path, "unknown", Some("UNSUPPORTED_FORMAT"));
    }
    if is_cancelled(cancel) {
        return item(path, "unknown", Some("CANCELLED"));
    }
    let mut f = match open_read(path, &opts.backoff_ms, 0, cancel) {
        Ok(f) => f,
        Err(code) => return item(path, "unknown", Some(code)),
    };
    // 내용 검사 기한은 핸들을 얻은 바로 뒤부터 센다(잠금 재시도 백오프 7.5초와 분리)
    let deadline = Instant::now() + opts.timeout;
    let size = match f.metadata() {
        Ok(m) => m.len(),
        Err(_) => return item(path, "unknown", Some("ACCESS_UNAVAILABLE")),
    };
    let mtime = mtime_ns(&f);
    let mut hits: Vec<(String, Hit)> = Vec::new();
    let mut code: Option<&'static str>;
    let mut incomplete = false;
    let identity;
    if size > MAX_FILE_BYTES {
        match partial_identity(&mut f, size, mtime) {
            Ok((id, head, tail)) => {
                identity = id;
                code = Some("SIZE_LIMIT");
                for part in [&head, &tail] {
                    let v = scan_bytes(part, size, false, deadline, cancel);
                    incomplete |= v.incomplete;
                    for (inner, h) in v.hits {
                        if !hits.iter().any(|(_, x)| x.rule == h.rule) {
                            hits.push((inner, h));
                        }
                    }
                    if v.code.is_some_and(|c| c != "SCAN_INCOMPLETE") {
                        code = v.code;
                        break;
                    }
                }
            }
            Err(_) => return item(path, "unknown", Some("ACCESS_UNAVAILABLE")),
        }
    } else {
        let mut data = Vec::with_capacity(size as usize);
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 1 << 20];
        loop {
            if is_cancelled(cancel) {
                return item(path, "unknown", Some("CANCELLED"));
            }
            if Instant::now() > deadline {
                return item(path, "unknown", Some("SCAN_TIMEOUT"));
            }
            match f.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    hasher.update(&buf[..n]);
                    data.extend_from_slice(&buf[..n]);
                    if data.len() as u64 > MAX_FILE_BYTES {
                        return item(path, "unknown", Some("FILE_CHANGED"));
                    }
                }
                Err(_) => return item(path, "unknown", Some("ACCESS_UNAVAILABLE")),
            }
        }
        identity = Identity { size: data.len() as u64, mtime_ns: mtime, full_sha256: Some(hex(&hasher.finalize())), partial: None };
        let v = scan_bytes(&data, data.len() as u64, ext == "zip" || data.starts_with(b"PK\x03\x04"), deadline, cancel);
        hits = v.hits;
        code = v.code;
        incomplete = v.incomplete;
    }
    if code.is_none() && Instant::now() > deadline {
        code = Some("SCAN_TIMEOUT");
    }
    let (fid, links) = file_id(&f).unwrap_or_default();
    let (status, code) = verdict(&hits, code);
    let mut out = item(path, status, code);
    out["rules"] = json!(hits_json(&hits));
    out["incomplete"] = json!(incomplete);
    out["identity"] = identity.to_json();
    out["fileId"] = json!(fid);
    out["links"] = json!(links);
    out["size"] = json!(size);
    out["elapsedMs"] = json!(start.elapsed().as_millis() as u64);
    out
}

/// 메모리 버퍼를 검사한다(EICAR 메모리 조립 시험 등). 파일 검사와 같은 5초 기한·64 MiB 상한.
pub fn scan_buffer(data: &[u8], name: &str) -> Value {
    scan_buffer_with(data, name, FILE_TIMEOUT, None)
}

/// 기한·취소를 지정한 버퍼 검사. 64 MiB를 넘으면 큰 파일처럼 앞·뒤 1 MiB만 검사하고 `SIZE_LIMIT`.
pub fn scan_buffer_with(data: &[u8], name: &str, timeout: Duration, cancel: Option<&AtomicBool>) -> Value {
    let deadline = Instant::now() + timeout;
    let size = data.len() as u64;
    // 파일 검사와 같은 미지원 확장자 판정(.7z·.rar 등은 열어보지 못하므로 「확인하지 못함」)
    if UNSUPPORTED_EXT.contains(&ext_of(Path::new(name)).as_str()) {
        return json!({ "name": name, "status": "unknown", "code": "UNSUPPORTED_FORMAT", "rules": [], "sha256": sha256_hex(data) });
    }
    let (hits, code, incomplete) = if size > MAX_FILE_BYTES {
        let edge = EDGE_BYTES as usize;
        let mut incomplete = false;
        let mut hits: Vec<(String, Hit)> = Vec::new();
        let mut code = Some("SIZE_LIMIT");
        for part in [&data[..edge], &data[data.len() - edge..]] {
            let v = scan_bytes(part, size, false, deadline, cancel);
            incomplete |= v.incomplete;
            for (inner, h) in v.hits {
                if !hits.iter().any(|(_, x)| x.rule == h.rule) {
                    hits.push((inner, h));
                }
            }
            if v.code.is_some_and(|c| c != "SCAN_INCOMPLETE") {
                code = v.code;
                break;
            }
        }
        (hits, code, incomplete)
    } else {
        let v = scan_bytes(data, size, data.starts_with(b"PK\x03\x04") || name.to_ascii_lowercase().ends_with(".zip"), deadline, cancel);
        (v.hits, v.code, v.incomplete)
    };
    let (status, code) = verdict(&hits, code);
    json!({ "name": name, "status": status, "code": code, "rules": hits_json(&hits), "incomplete": incomplete, "sha256": sha256_hex(data) })
}

// ───────────── 폴더 ─────────────

#[cfg(windows)]
fn list_dir(dir: &Path) -> Option<Vec<(String, EntryInfo)>> {
    use windows_sys::Win32::Storage::FileSystem::{FindClose, FindExInfoBasic, FindExSearchNameMatch, FindFirstFileExW, FindNextFileW, FIND_FIRST_EX_LARGE_FETCH, WIN32_FIND_DATAW};
    let pat = crate::util::wide(&format!("{}\\*", dir.to_string_lossy().trim_end_matches('\\')));
    let mut out = Vec::new();
    unsafe {
        let mut fd: WIN32_FIND_DATAW = std::mem::zeroed();
        let h = FindFirstFileExW(pat.as_ptr(), FindExInfoBasic, &mut fd as *mut _ as *mut _, FindExSearchNameMatch, std::ptr::null(), FIND_FIRST_EX_LARGE_FETCH);
        if h == windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE {
            return None;
        }
        loop {
            let name = crate::util::from_wide(&fd.cFileName);
            if name != "." && name != ".." {
                let tag = if fd.dwFileAttributes & pathsafe::FILE_ATTRIBUTE_REPARSE_POINT != 0 { fd.dwReserved0 } else { 0 };
                out.push((name, EntryInfo { attrs: fd.dwFileAttributes, reparse_tag: tag, size: (fd.nFileSizeHigh as u64) << 32 | fd.nFileSizeLow as u64 }));
            }
            if FindNextFileW(h, &mut fd) == 0 {
                break;
            }
        }
        FindClose(h);
    }
    Some(out)
}

pub fn is_scan_target(name: &str) -> bool {
    let e = Path::new(name).extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    SCAN_EXT.contains(&e.as_str()) || UNSUPPORTED_EXT.contains(&e.as_str())
}

pub fn is_temp_download(name: &str) -> bool {
    let l = name.to_ascii_lowercase();
    let e = Path::new(&l).extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
    SKIP_EXT.contains(&e.as_str()) || (l.starts_with(".synk-restore-") && l.ends_with(".tmp"))
}

/// 경로(파일 또는 폴더)를 검사한다. 루트가 위험하면 UNSAFE_PATH로 중단.
#[cfg(windows)]
pub fn scan_path(root: &str, opts: &Opts, cancel: Option<&AtomicBool>, all_files: bool) -> Value {
    let started = Instant::now();
    let path = match pathsafe::check_root(root) {
        Ok(p) => p,
        Err(code) => return json!({ "ok": false, "error": code }),
    };
    let Some(info) = pathsafe::entry_info(&path) else { return json!({ "ok": false, "error": "FILE_MISSING_OR_REMOVED" }) };
    if pathsafe::is_placeholder(info.attrs) {
        return json!({ "ok": true, "items": [item(&path, "unknown", Some("ONEDRIVE_PLACEHOLDER"))], "summary": summarize(&[item(&path, "unknown", Some("ONEDRIVE_PLACEHOLDER"))], 0), "skipped": 0 });
    }
    let mut items = Vec::new();
    let mut skipped_links = 0usize;
    let mut cancelled = false;
    if info.attrs & pathsafe::FILE_ATTRIBUTE_DIRECTORY == 0 {
        let it = scan_file(&path, Some(info), opts, cancel);
        cancelled = it["code"] == "CANCELLED" || is_cancelled(cancel);
        items.push(it);
    } else {
        let mut stack: Vec<(PathBuf, u32)> = vec![(path.clone(), 0)];
        let mut files = 0usize;
        'walk: while let Some((dir, depth)) = stack.pop() {
            let Some(entries) = list_dir(&dir) else {
                items.push(item(&dir, "unknown", Some("ACCESS_UNAVAILABLE")));
                continue;
            };
            for (name, e) in entries {
                if cancel.is_some_and(|c| c.load(Ordering::SeqCst)) {
                    cancelled = true;
                    break 'walk;
                }
                let p = dir.join(&name);
                if e.attrs & pathsafe::FILE_ATTRIBUTE_REPARSE_POINT != 0 && pathsafe::is_link_tag(e.reparse_tag) {
                    skipped_links += 1;
                    items.push(item(&p, "unknown", Some("REPARSE_SKIPPED")));
                    continue;
                }
                if pathsafe::is_placeholder(e.attrs) {
                    items.push(item(&p, "unknown", Some("ONEDRIVE_PLACEHOLDER")));
                    continue;
                }
                if e.attrs & pathsafe::FILE_ATTRIBUTE_DIRECTORY != 0 {
                    if opts.recursive {
                        if depth < MAX_DIR_DEPTH {
                            stack.push((p, depth + 1));
                        } else {
                            // 깊이 상한을 넘는 폴더는 열지 않고 「확인하지 못함」으로 남긴다
                            items.push(item(&p, "unknown", Some("DEPTH_LIMIT")));
                        }
                    }
                    continue;
                }
                if is_temp_download(&name) || (!all_files && !is_scan_target(&name)) {
                    continue;
                }
                files += 1;
                if files > opts.max_files {
                    items.push(item(&dir, "unknown", Some("ARCHIVE_LIMIT")));
                    break 'walk;
                }
                let it = scan_file(&p, Some(e), opts, cancel);
                let stop = it["code"] == "CANCELLED";
                items.push(it);
                if stop {
                    cancelled = true;
                    break 'walk;
                }
            }
        }
    }
    // 응답 직전에 취소를 다시 본다(마지막 항목 뒤에 들어온 취소도 반영)
    if is_cancelled(cancel) {
        cancelled = true;
    }
    let summary = summarize(&items, skipped_links);
    json!({ "ok": true, "cancelled": cancelled, "items": items, "summary": summary, "elapsedMs": started.elapsed().as_millis() as u64 })
}

fn summarize(items: &[Value], skipped_links: usize) -> Value {
    let count = |s: &str| items.iter().filter(|i| i["status"] == s).count();
    json!({ "scanned": items.len(), "ok": count("ok"), "danger": count("danger"), "caution": count("caution"), "unknown": count("unknown"), "skippedLinks": skipped_links })
}

#[cfg(test)]
mod tests {
    use super::*;

    struct E<'a> {
        name: &'a str,
        data: Vec<u8>,
        method: u16,
        csize: u32,
        usize_: u32,
        flags: u16,
        crc: u32,
    }

    fn stored<'a>(name: &'a str, data: &[u8]) -> E<'a> {
        E { name, data: data.to_vec(), method: 0, csize: data.len() as u32, usize_: data.len() as u32, flags: 0, crc: crc32(data) }
    }

    fn deflated<'a>(name: &'a str, data: &[u8]) -> E<'a> {
        let c = miniz_oxide::deflate::compress_to_vec(data, 6);
        E { name, csize: c.len() as u32, data: c, method: 8, usize_: data.len() as u32, flags: 0, crc: crc32(data) }
    }

    fn zip(entries: &[E], comment: &[u8]) -> Vec<u8> {
        zip_listed(entries, comment, entries.len())
    }

    /// 앞 `listed`개 항목만 중앙 디렉터리에 올린다(나머지는 숨은 LFH).
    fn zip_listed(entries: &[E], comment: &[u8], listed: usize) -> Vec<u8> {
        let mut out = Vec::new();
        let mut cd = Vec::new();
        for (i, e) in entries.iter().enumerate() {
            let off = out.len() as u32;
            out.extend_from_slice(&[0x50, 0x4B, 0x03, 0x04, 20, 0]);
            out.extend_from_slice(&e.flags.to_le_bytes());
            out.extend_from_slice(&e.method.to_le_bytes());
            out.extend_from_slice(&[0; 4]);
            out.extend_from_slice(&e.crc.to_le_bytes());
            out.extend_from_slice(&e.csize.to_le_bytes());
            out.extend_from_slice(&e.usize_.to_le_bytes());
            out.extend_from_slice(&(e.name.len() as u16).to_le_bytes());
            out.extend_from_slice(&[0, 0]);
            out.extend_from_slice(e.name.as_bytes());
            out.extend_from_slice(&e.data);
            if i >= listed {
                continue;
            }
            cd.extend_from_slice(&[0x50, 0x4B, 0x01, 0x02, 20, 0, 20, 0]);
            cd.extend_from_slice(&e.flags.to_le_bytes());
            cd.extend_from_slice(&e.method.to_le_bytes());
            cd.extend_from_slice(&[0; 4]);
            cd.extend_from_slice(&e.crc.to_le_bytes());
            cd.extend_from_slice(&e.csize.to_le_bytes());
            cd.extend_from_slice(&e.usize_.to_le_bytes());
            cd.extend_from_slice(&(e.name.len() as u16).to_le_bytes());
            cd.extend_from_slice(&[0; 12]);
            cd.extend_from_slice(&off.to_le_bytes());
            cd.extend_from_slice(e.name.as_bytes());
        }
        let cd_off = out.len() as u32;
        out.extend_from_slice(&cd);
        out.extend_from_slice(&[0x50, 0x4B, 0x05, 0x06, 0, 0, 0, 0]);
        out.extend_from_slice(&(listed as u16).to_le_bytes());
        out.extend_from_slice(&(listed as u16).to_le_bytes());
        out.extend_from_slice(&(cd.len() as u32).to_le_bytes());
        out.extend_from_slice(&cd_off.to_le_bytes());
        out.extend_from_slice(&(comment.len() as u16).to_le_bytes());
        out.extend_from_slice(comment);
        out
    }

    /// 시험 파일 문자열은 소스에 원문으로 두지 않고 내장 규칙의 16진수에서 만든다.
    fn eicar() -> Vec<u8> {
        let src = crate::yara::BUILTIN_RULES;
        let start = src.find("$eicar = {").unwrap() + "$eicar = {".len();
        let end = start + src[start..].find('}').unwrap();
        src[start..end].split_whitespace().map(|h| u8::from_str_radix(h, 16).unwrap()).collect()
    }

    fn buf(data: &[u8]) -> Value {
        scan_buffer(data, "t.zip")
    }

    #[test]
    fn plain_zip_ok_and_inner_eicar_danger() {
        let z = zip(&[stored("a.txt", b"hello"), deflated("b.txt", &[b'x'; 300])], b"");
        let v = buf(&z);
        assert_eq!(v["status"], "ok", "{v}");
        let z = zip(&[stored("e.com", &eicar())], b"note");
        let v = buf(&z);
        assert_eq!(v["status"], "danger", "{v}");
        assert!(v["rules"].as_array().unwrap().iter().any(|r| r["inner"] == "e.com"), "{v}");
    }

    #[test]
    fn eocd_must_match_file_end_and_directory_bounds() {
        // 주석 속 가짜 EOCD 서명은 무시하고 진짜 레코드를 찾는다
        let mut fake = vec![0x50, 0x4B, 0x05, 0x06];
        fake.extend_from_slice(&[0; 18]);
        fake.extend_from_slice(b"abc");
        let z = zip(&[stored("a.txt", b"hello")], &fake);
        assert_eq!(buf(&z)["status"], "ok");
        let z = zip(&[stored("a.txt", b"hello")], b"");
        assert_eq!(find_eocd(&z), Some(z.len() - 22));
        // 주석 길이가 파일 끝과 맞지 않으면 채택하지 않는다
        let mut bad = z.clone();
        bad.push(0);
        assert_eq!(find_eocd(&bad), None);
        assert_eq!(buf(&bad)["code"], "UNSUPPORTED_FORMAT");
        // 중앙 디렉터리가 EOCD를 넘으면 채택하지 않는다
        let mut over = z.clone();
        let n = over.len();
        over[n - 10..n - 6].copy_from_slice(&1000u32.to_le_bytes());
        assert_eq!(find_eocd(&over), None);
    }

    #[test]
    fn local_header_with_empty_directory_is_unknown() {
        let mut z = zip(&[stored("a.exe", b"MZ")], b"");
        // 중앙 디렉터리를 0개로 위조(로컬 헤더는 남김)
        let n = z.len();
        z[n - 14..n - 12].copy_from_slice(&0u16.to_le_bytes());
        z[n - 12..n - 10].copy_from_slice(&0u16.to_le_bytes());
        z[n - 10..n - 6].copy_from_slice(&0u32.to_le_bytes());
        let v = buf(&z);
        assert_eq!(v["status"], "unknown");
        assert_eq!(v["code"], "UNSUPPORTED_FORMAT");
    }

    #[test]
    fn stored_size_mismatch_and_ratio_for_every_entry() {
        let mut e = stored("a.txt", b"hello world");
        e.usize_ = 5;
        let v = buf(&zip(&[e], b""));
        assert_eq!(v["code"], "UNSUPPORTED_FORMAT", "{v}");
        // 1 MiB 미만 작은 항목도 100:1을 넘으면 압축 폭탄 의심
        let v = buf(&zip(&[deflated("z.bin", &vec![0u8; 200_000])], b""));
        assert_eq!(v["code"], "ZIP_BOMB_SUSPECT", "{v}");
        assert_eq!(v["status"], "caution");
        assert!(ratio_exceeded(u32::MAX as u64, 0));
        assert!(!ratio_exceeded(100, 1));
        assert!(ratio_exceeded(101, 1));
        assert!(!ratio_exceeded(0, 0));
    }

    #[test]
    fn unsupported_inner_items_propagate() {
        for inner in ["x.7z", "x.rar", "y.ISO"] {
            let v = buf(&zip(&[stored("ok.txt", b"hi"), stored(inner, b"data")], b""));
            assert_eq!(v["status"], "unknown", "{inner} {v}");
            assert_eq!(v["code"], "UNSUPPORTED_FORMAT");
        }
        let mut enc = stored("secret.txt", b"xxxx");
        enc.flags = 1;
        assert_eq!(buf(&zip(&[enc], b""))["code"], "UNSUPPORTED_FORMAT");
    }

    #[test]
    fn timeout_keeps_found_risks() {
        let rs = rules();
        let z = zip(&[stored("e.com", &eicar())], b"");
        let mut v = ZipVerdict::default();
        let mut budget = ZIP_TOTAL_LIMIT;
        let past = Instant::now() - Duration::from_secs(1);
        scan_zip(&z, 1, &mut budget, &ZipCtx { rs: &rs, deadline: past, cancel: None }, &mut v, "");
        assert!(v.timed_out);
        let h = Hit { rule: "R".into(), severity: "danger".into(), description: String::new() };
        assert_eq!(verdict(&[(String::new(), h.clone())], Some("SCAN_TIMEOUT")), ("danger", Some("SCAN_TIMEOUT")));
        let c = Hit { severity: "caution".into(), ..h };
        assert_eq!(verdict(&[(String::new(), c)], Some("SCAN_TIMEOUT")), ("caution", Some("SCAN_TIMEOUT")));
        assert_eq!(verdict(&[], Some("SCAN_TIMEOUT")), ("unknown", Some("SCAN_TIMEOUT")));
        let v = scan_buffer_with(&eicar(), "x", Duration::ZERO, None);
        assert_eq!(v["code"], "SCAN_TIMEOUT");
        assert_ne!(v["status"], "ok");
    }

    #[test]
    fn cancel_flag_stops_zip_scan() {
        let rs = rules();
        let z = zip(&[stored("a.txt", b"hello")], b"");
        let flag = AtomicBool::new(true);
        let mut v = ZipVerdict::default();
        let mut budget = ZIP_TOTAL_LIMIT;
        scan_zip(&z, 1, &mut budget, &ZipCtx { rs: &rs, deadline: Instant::now() + FILE_TIMEOUT, cancel: Some(&flag) }, &mut v, "");
        assert!(v.cancelled);
        let r = scan_buffer_with(&z, "t.zip", FILE_TIMEOUT, Some(&flag));
        assert_eq!(r["code"], "CANCELLED");
        assert_eq!(r["status"], "unknown");
    }

    #[test]
    fn local_and_central_headers_must_agree() {
        let base = zip(&[stored("a.txt", b"hello"), stored("b.txt", b"world")], b"");
        assert_eq!(buf(&base)["status"], "ok");
        assert!(zip_structure_ok(&base, find_eocd(&base).unwrap()));
        // LFH 압축 방식만 다름
        let mut m = base.clone();
        m[8] = 8;
        // LFH 플래그만 다름(UTF-8 이름 비트)
        let mut f = base.clone();
        f[7] = 0x08;
        // LFH 이름만 다름(CDH a.txt, LFH a.exe)
        let mut n = base.clone();
        n[32..35].copy_from_slice(b"exe");
        // EOCD 개수를 1로 줄여 CDH 하나가 남음
        let mut c = base.clone();
        let e = find_eocd(&c).unwrap();
        c[e + 8..e + 10].copy_from_slice(&1u16.to_le_bytes());
        c[e + 10..e + 12].copy_from_slice(&1u16.to_le_bytes());
        // 디스크 개수와 전체 개수가 다름
        let mut d = base.clone();
        d[e + 8..e + 10].copy_from_slice(&1u16.to_le_bytes());
        // CDH가 가리키지 않는 숨은 LFH
        let h = zip_listed(&[stored("a.txt", b"hello"), stored("x.exe", b"MZ hidden")], b"", 1);
        for (label, z) in [("method", m), ("flags", f), ("name", n), ("extra-cdh", c), ("disk-count", d), ("hidden-lfh", h)] {
            assert!(!zip_structure_ok(&z, find_eocd(&z).unwrap()), "{label}");
            let v = buf(&z);
            assert_eq!(v["status"], "unknown", "{label} {v}");
            assert_eq!(v["code"], "UNSUPPORTED_FORMAT", "{label}");
        }
        // 중첩 ZIP(저장 항목 안의 LFH 서명)은 항목 범위 안이므로 숨은 LFH가 아니다
        let inner = zip(&[stored("in.txt", b"x")], b"");
        let outer = zip(&[stored("in.zip", &inner)], b"");
        assert_eq!(buf(&outer)["status"], "ok", "{}", buf(&outer));
    }

    #[test]
    fn crc32_mismatch_is_unknown_but_still_scanned() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
        assert_eq!(crc32(b""), 0);
        for packed in [false, true] {
            let mk = |name: &'static str, data: &[u8]| if packed { deflated(name, data) } else { stored(name, data) };
            let mut e = mk("a.txt", b"hello hello hello");
            e.crc ^= 1;
            let v = buf(&zip(&[e], b""));
            assert_eq!(v["status"], "unknown", "{v}");
            assert_eq!(v["code"], "UNSUPPORTED_FORMAT", "{v}");
            // CRC를 일부러 깨도 안쪽 위험은 놓치지 않는다
            let mut e = mk("e.com", &eicar());
            e.crc = 0;
            assert_eq!(buf(&zip(&[e], b""))["status"], "danger");
        }
    }

    #[test]
    fn local_sizes_must_match_unless_data_descriptor() {
        let base = zip(&[stored("a.txt", b"hello")], b"");
        let ok = |z: &[u8]| zip_structure_ok(z, find_eocd(z).unwrap());
        assert!(ok(&base));
        // LFH 14: CRC-32, 18: 압축 크기, 22: 원본 크기
        for at in [14, 18, 22] {
            let mut z = base.clone();
            z[at] ^= 1;
            assert!(!ok(&z), "LFH {at}");
            assert_eq!(buf(&z)["status"], "unknown", "LFH {at}");
        }
        // 데이터 기술자를 쓰면 LFH의 크기·CRC가 0이어도 정상이다
        let data = b"hello";
        let mut e = stored("a.txt", data);
        e.flags = 8;
        e.data.extend_from_slice(&[0x50, 0x4B, 0x07, 0x08]);
        e.data.extend_from_slice(&crc32(data).to_le_bytes());
        e.data.extend_from_slice(&5u32.to_le_bytes());
        e.data.extend_from_slice(&5u32.to_le_bytes());
        let mut z = zip(&[e], b"");
        z[14..26].fill(0);
        assert!(ok(&z));
        assert_eq!(buf(&z)["status"], "ok", "{}", buf(&z));
    }

    #[cfg(windows)]
    #[test]
    fn huge_backoff_does_not_panic() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = tdir();
        let p = d.join("locked.exe");
        std::fs::write(&p, b"MZ").unwrap();
        let lock = std::fs::OpenOptions::new().read(true).write(true).share_mode(0).open(&p).unwrap();
        let flag = Arc::new(AtomicBool::new(false));
        let f2 = flag.clone();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            f2.store(true, Ordering::SeqCst);
        });
        assert_eq!(open_read(&p, &[u64::MAX], 0, Some(&flag)).err(), Some("CANCELLED"));
        t.join().unwrap();
        drop(lock);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn buffer_unsupported_extension_matches_files() {
        for name in ["x.7z", "X.RAR", "a.iso", "b.cab"] {
            let v = scan_buffer(b"hello", name);
            assert_eq!(v["status"], "unknown", "{name}");
            assert_eq!(v["code"], "UNSUPPORTED_FORMAT", "{name}");
            assert!(v["sha256"].is_string());
        }
        assert_eq!(scan_buffer(b"hello", "x.txt")["status"], "ok");
    }

    #[test]
    fn duplicate_scan_id_runs_keep_own_registration() {
        let (t1, f1) = register_cancel("dup-scan");
        let (t2, f2) = register_cancel("dup-scan");
        assert_ne!(t1, t2);
        // 먼저 끝난 실행이 해제해도 뒤 실행의 등록은 남는다
        unregister_cancel("dup-scan", t1);
        assert!(cancel("dup-scan"));
        assert!(f2.load(Ordering::SeqCst));
        assert!(!f1.load(Ordering::SeqCst));
        unregister_cancel("dup-scan", t2);
        assert!(!cancel("dup-scan"));
        // 겹친 두 실행 모두 취소된다
        let (a, fa) = register_cancel("dup-scan2");
        let (b, fb) = register_cancel("dup-scan2");
        assert!(cancel("dup-scan2"));
        assert!(fa.load(Ordering::SeqCst) && fb.load(Ordering::SeqCst));
        unregister_cancel("dup-scan2", b);
        unregister_cancel("dup-scan2", a);
        assert!(!cancel("dup-scan2"));
    }

    #[test]
    fn cancel_rechecked_after_rule_matching() {
        let flag = AtomicBool::new(true);
        let v = scan_bytes(&eicar(), eicar().len() as u64, false, Instant::now() + FILE_TIMEOUT, Some(&flag));
        assert!(v.cancelled);
        assert_eq!(v.code, Some("CANCELLED"));
        // 찾은 위험은 버리지 않는다
        assert!(!v.hits.is_empty());
        assert_eq!(verdict(&v.hits, v.code).0, "danger");
    }

    #[cfg(windows)]
    #[test]
    fn content_deadline_starts_after_handle_acquired() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = tdir();
        let p = d.join("late.exe");
        std::fs::write(&p, b"MZ hello").unwrap();
        let lock = std::fs::OpenOptions::new().read(true).write(true).share_mode(0).open(&p).unwrap();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            drop(lock);
        });
        // 백오프(400ms)가 내용 검사 기한(150ms)보다 길어도 핸들을 얻은 뒤부터 기한을 센다
        let o = Opts { backoff_ms: vec![400], timeout: Duration::from_millis(150), ..Opts::default() };
        let v = scan_file(&p, None, &o, None);
        t.join().unwrap();
        assert_eq!(v["status"], "ok", "{v}");
        assert!(v["elapsedMs"].as_u64().unwrap() >= 300, "{v}");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[cfg(windows)]
    #[test]
    fn folder_response_rechecks_cancel() {
        let d = tdir();
        let flag = AtomicBool::new(true);
        let r = scan_path(&d.to_string_lossy(), &Opts::default(), Some(&flag), false);
        assert_eq!(r["cancelled"], true, "{r}");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[cfg(windows)]
    fn tdir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("shield-core-scan-{}", crate::util::random_hex(8)));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[cfg(windows)]
    #[test]
    fn single_file_and_lock_retry_honour_cancel() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = tdir();
        let p = d.join("a.exe");
        std::fs::write(&p, b"MZ hello").unwrap();
        let flag = Arc::new(AtomicBool::new(true));
        let v = scan_file(&p, None, &Opts::default(), Some(&flag));
        assert_eq!(v["code"], "CANCELLED");
        // 잠긴 파일의 백오프 대기 중 취소되면 바로 멈춘다
        let lock = std::fs::OpenOptions::new().read(true).write(true).share_mode(0).open(&p).unwrap();
        let flag = Arc::new(AtomicBool::new(false));
        let f2 = flag.clone();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            f2.store(true, Ordering::SeqCst);
        });
        let started = Instant::now();
        let r = open_read(&p, &[10_000], 0, Some(&flag));
        assert_eq!(r.err(), Some("CANCELLED"));
        assert!(started.elapsed() < Duration::from_secs(3));
        t.join().unwrap();
        // scan_path 단일 파일도 최종 cancelled를 반영한다
        let o = Opts { backoff_ms: vec![10_000], ..Opts::default() };
        let flag = AtomicBool::new(true);
        let r = scan_path(&p.to_string_lossy(), &o, Some(&flag), false);
        assert_eq!(r["cancelled"], true);
        drop(lock);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[cfg(windows)]
    #[test]
    fn deep_directories_are_reported_unknown() {
        let d = tdir();
        let mut p = d.clone();
        for _ in 0..(MAX_DIR_DEPTH + 2) {
            p.push("d");
        }
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(p.join("x.exe"), b"MZ").unwrap();
        let r = scan_path(&d.to_string_lossy(), &Opts::default(), None, false);
        let items = r["items"].as_array().unwrap();
        assert!(items.iter().any(|i| i["code"] == "DEPTH_LIMIT" && i["status"] == "unknown"), "{r}");
        assert!(r["summary"]["unknown"].as_u64().unwrap() >= 1);
        let _ = std::fs::remove_dir_all(&d);
    }
}
