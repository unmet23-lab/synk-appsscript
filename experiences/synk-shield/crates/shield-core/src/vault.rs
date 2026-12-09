//! 청크 스트리밍 ChaCha20-Poly1305 격리 금고(.synkq).
//! 목적: 우발적 실행 방지 + 오프라인·다른 OS 사용자 평문 탈취 방지 + 무결성 검증(같은 OS 사용자 악성 프로세스는 설계 0절 경계 밖).
//!
//! 자리: `<root>\quarantine\m-<memberHash>\<compartmentId>\<uuid>.synkq`, 단계 저널 `journal\<작업 ID>.json`,
//! 복원 저널 `restore-journal\<시도 ID>.json`, 열쇠 `vault.key.dpapi`(없거나 깨지면 VAULT_KEY_UNAVAILABLE, 절대 새로 덮어쓰지 않음).
//! 금고 루트와 내부 폴더는 `pathsafe` 검사(로컬 드라이브·UNC/매핑 네트워크 드라이브·링크 차단)를 통과해야 한다.
//!
//! 잠금(`quarantine.lock`): 격리·복원은 `quarantine.ops\<uuid>.op` 표식(공유)을 먼저 만들고 `quarantine.lock`이 없음을 확인한다.
//! 메인 JS의 wipeMember·wipeCompartment는 `quarantine.lock`을 배타 생성한 뒤 표식이 모두 사라질 때까지 기다려 지운다(두 깃발 규약).
//!
//! 컨테이너: `SYNKQ` + 판 1 + uuid(16) 다음에 흐름(본문 1, ADS 2.., 메타 0)이 차례로 온다. 흐름마다 [종류 u8][흐름 번호 u32],
//! 조각마다 [최종 u8][길이 u32][암호문+태그]. AAD = 판·uuid·종류·흐름 번호·조각 번호·최종 여부(평문 메타 0). nonce = 흐름 번호‖조각 번호.
//! 원래 경로·DACL(SDDL)·FileId·fullSha256·ADS 매니페스트·memberHash·compartmentId·uuid·탐지 룰·격리 시각은 암호화 메타 흐름에만 있다.
//!
//! 저널: 평문에는 판·상태·무작위 작업 ID만 남기고, 경로·회원·칸·FileId·해시는 금고 열쇠에서 나눈 저널 열쇠로 AEAD 봉인한다.
use crate::scanner::{self, Identity};
use crate::util::{hex, hmac_sha256, now_ms, random_bytes, sha256_hex, unhex, uuid_v4, wide};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use zeroize::Zeroizing;

const MAGIC: &[u8; 5] = b"SYNKQ";
const VERSION: u8 = 1;
const CHUNK: usize = 64 * 1024;
const HEADER_LEN: usize = 22;
const ADS_TOTAL_LIMIT: u64 = 16 * 1024 * 1024;
const META_LIMIT: usize = 4 * 1024 * 1024;
const KIND_META: u8 = 0;
const KIND_BODY: u8 = 1;
const KIND_ADS: u8 = 2;
const EXCLUDE_TTL: Duration = Duration::from_secs(30);
const JOURNAL_VERSION: u64 = 1;
const JOURNAL_LIMIT: u64 = 1024 * 1024;
/// 회수가 금고 잠금·진행 중 표식을 기다리는 최대 시간.
const RECOVER_LOCK_WAIT: Duration = if cfg!(test) { Duration::from_millis(300) } else { Duration::from_secs(5) };
/// 복원 임시 파일의 임시 DACL: 보호(P) + 소유자(OW)·SYSTEM만 전체 권한. 공개 직전에 원본 DACL로 바꾼다.
const TEMP_RESTORE_SDDL: &str = "D:P(A;;FA;;;OW)(A;;FA;;;SY)";

type R<T> = Result<T, &'static str>;
/// 복원 중 모아 둔 ADS: (이름, 평문, SHA-256)
type AdsData = Vec<(String, Zeroizing<Vec<u8>>, String)>;

pub struct Vault {
    pub root: PathBuf,
}

fn valid_segment(s: &str) -> bool {
    !s.is_empty() && s.len() <= 80 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn valid_ads_name(s: &str) -> bool {
    !s.is_empty() && s.len() <= 255 && !s.contains(['\\', '/', ':', '\0'])
}

fn fsync_dir_file(path: &Path, v: &Value) -> R<()> {
    let tmp = path.with_extension("json.tmp");
    let mut f = File::create(&tmp).map_err(|_| "JOURNAL_WRITE_FAILED")?;
    f.write_all(v.to_string().as_bytes()).map_err(|_| "JOURNAL_WRITE_FAILED")?;
    f.sync_all().map_err(|_| "JOURNAL_WRITE_FAILED")?;
    drop(f);
    move_replace(&tmp, path)
}

#[cfg(windows)]
fn move_replace(from: &Path, to: &Path) -> R<()> {
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH};
    let (a, b) = (wide(&from.to_string_lossy()), wide(&to.to_string_lossy()));
    if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH) } == 0 {
        return Err("RENAME_FAILED");
    }
    Ok(())
}

#[cfg(windows)]
fn move_no_replace(from: &Path, to: &Path) -> R<()> {
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};
    let (a, b) = (wide(&from.to_string_lossy()), wide(&to.to_string_lossy()));
    if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), MOVEFILE_WRITE_THROUGH) } == 0 {
        return Err("RENAME_FAILED");
    }
    Ok(())
}

fn uuid_string(b: &[u8; 16]) -> String {
    let h = hex(b);
    format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32])
}

/// 시험 전용 고장 주입 지점(`testCrashAt`). 배포 빌드에는 이 함수와 호출이 아예 없다.
#[cfg(any(test, feature = "test-hooks"))]
fn crash_hook(req: &Value, at: &str) -> bool {
    req.get("testCrashAt").and_then(Value::as_str) == Some(at)
}

/// 작업·시도 ID 형식(`uuid_v4` 출력: 소문자 16진 8-4-4-4-12)인지.
fn is_job_id(s: &str) -> bool {
    s.len() == 36
        && s.char_indices().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == '-' } else { c.is_ascii_digit() || ('a'..='f').contains(&c) })
}

/// 폴더 항목 전부. 폴더가 없으면(NotFound) None, 권한·열거 오류는 숨기지 않고 ACCESS_UNAVAILABLE.
fn read_dir_opt(d: &Path) -> R<Option<Vec<fs::DirEntry>>> {
    match fs::read_dir(d) {
        Ok(rd) => rd.map(|e| e.map_err(|_| "ACCESS_UNAVAILABLE")).collect::<R<Vec<_>>>().map(Some),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("ACCESS_UNAVAILABLE"),
    }
}

// ───────────── 다운로드 감시 1회 제외 표(정규화 경로, FileId, fullSha256) 30초 ─────────────

/// (정규화 경로, FileId, fullSha256, 등록 시각)
type Exclusion = (String, String, String, Instant);

fn exclusions() -> &'static Mutex<Vec<Exclusion>> {
    static E: OnceLock<Mutex<Vec<Exclusion>>> = OnceLock::new();
    E.get_or_init(|| Mutex::new(Vec::new()))
}

pub fn norm_path(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

pub fn add_exclusion(path: &str, file_id: &str, sha: &str) {
    let mut e = exclusions().lock().unwrap_or_else(|e| e.into_inner());
    e.retain(|x| x.3.elapsed() < EXCLUDE_TTL);
    e.push((norm_path(path), file_id.to_string(), sha.to_string(), Instant::now()));
}

/// 공개에 실패했을 때 미리 등록한 제외를 되돌린다.
pub fn remove_exclusion(path: &str, file_id: &str) {
    let mut e = exclusions().lock().unwrap_or_else(|e| e.into_inner());
    let n = norm_path(path);
    e.retain(|x| !(x.0 == n && x.1 == file_id));
}

/// 3중 키가 모두 맞으면 1회 소비하고 true.
pub fn take_exclusion(path: &str, file_id: &str, sha: &str) -> bool {
    let mut e = exclusions().lock().unwrap_or_else(|e| e.into_inner());
    e.retain(|x| x.3.elapsed() < EXCLUDE_TTL);
    let n = norm_path(path);
    if let Some(i) = e.iter().position(|x| x.0 == n && x.1 == file_id && x.2 == sha) {
        e.remove(i);
        return true;
    }
    false
}

// ───────────── 암호 ─────────────

struct Sealer {
    cipher: ChaCha20Poly1305,
    uuid: [u8; 16],
}

impl Sealer {
    fn new(master: &[u8], uuid: [u8; 16]) -> Self {
        let mut info = b"synkq-file-key-v1".to_vec();
        info.extend_from_slice(&uuid);
        let k = Zeroizing::new(hmac_sha256(master, &info));
        Sealer { cipher: ChaCha20Poly1305::new(Key::from_slice(&k[..])), uuid }
    }
    fn aad(&self, kind: u8, stream: u32, chunk: u64, last: bool) -> Vec<u8> {
        let mut a = Vec::with_capacity(41);
        a.extend_from_slice(MAGIC);
        a.push(VERSION);
        a.extend_from_slice(&self.uuid);
        a.push(kind);
        a.extend_from_slice(&stream.to_le_bytes());
        a.extend_from_slice(&chunk.to_le_bytes());
        a.push(last as u8);
        a
    }
    fn nonce(stream: u32, chunk: u64) -> [u8; 12] {
        let mut n = [0u8; 12];
        n[..4].copy_from_slice(&stream.to_le_bytes());
        n[4..].copy_from_slice(&chunk.to_le_bytes());
        n
    }
    fn seal(&self, kind: u8, stream: u32, chunk: u64, last: bool, data: &[u8]) -> R<Vec<u8>> {
        let n = Self::nonce(stream, chunk);
        self.cipher.encrypt(Nonce::from_slice(&n), Payload { msg: data, aad: &self.aad(kind, stream, chunk, last) }).map_err(|_| "ENCRYPT_FAILED")
    }
    fn open(&self, kind: u8, stream: u32, chunk: u64, last: bool, data: &[u8]) -> R<Zeroizing<Vec<u8>>> {
        let n = Self::nonce(stream, chunk);
        self.cipher
            .decrypt(Nonce::from_slice(&n), Payload { msg: data, aad: &self.aad(kind, stream, chunk, last) })
            .map(Zeroizing::new)
            .map_err(|_| "VAULT_INTEGRITY_FAILED")
    }
}

/// 흐름 번호와 종류의 짝: 0 = 메타, 1 = 본문, 2 이상 = ADS.
fn kind_matches(kind: u8, stream: u32) -> bool {
    matches!((stream, kind), (0, KIND_META) | (1, KIND_BODY)) || (stream >= 2 && kind == KIND_ADS)
}

/// 한 흐름을 조각으로 봉인해 쓴다. 평문 SHA-256을 돌려준다.
fn write_stream(out: &mut File, s: &Sealer, kind: u8, stream: u32, src: &mut dyn Read, limit: Option<u64>) -> R<(String, u64)> {
    out.write_all(&[kind]).map_err(|_| "VAULT_WRITE_FAILED")?;
    out.write_all(&stream.to_le_bytes()).map_err(|_| "VAULT_WRITE_FAILED")?;
    let mut h = Sha256::new();
    let mut total = 0u64;
    let mut cur = Zeroizing::new(vec![0u8; CHUNK]);
    let mut cur_len = read_full(src, &mut cur)?;
    let mut idx = 0u64;
    loop {
        let mut next = Zeroizing::new(vec![0u8; CHUNK]);
        let next_len = if cur_len == CHUNK { read_full(src, &mut next)? } else { 0 };
        let last = next_len == 0;
        h.update(&cur[..cur_len]);
        total += cur_len as u64;
        if limit.is_some_and(|l| total > l) {
            return Err("ADS_LIMIT");
        }
        let ct = s.seal(kind, stream, idx, last, &cur[..cur_len])?;
        out.write_all(&[last as u8]).map_err(|_| "VAULT_WRITE_FAILED")?;
        out.write_all(&(ct.len() as u32).to_le_bytes()).map_err(|_| "VAULT_WRITE_FAILED")?;
        out.write_all(&ct).map_err(|_| "VAULT_WRITE_FAILED")?;
        if last {
            break;
        }
        cur = next;
        cur_len = next_len;
        idx += 1;
    }
    Ok((hex(&h.finalize()), total))
}

fn read_full(src: &mut dyn Read, buf: &mut [u8]) -> R<usize> {
    let mut n = 0;
    while n < buf.len() {
        match src.read(&mut buf[n..]) {
            Ok(0) => break,
            Ok(k) => n += k,
            Err(_) => return Err("ACCESS_UNAVAILABLE"),
        }
    }
    Ok(n)
}

/// 흐름 하나를 읽으며 조각마다 검증·복호화해 `sink`에 넘긴다. 종류와 흐름 번호가 맞지 않으면 거부.
fn read_stream(inp: &mut File, s: &Sealer, sink: &mut dyn FnMut(u8, &[u8]) -> R<()>) -> R<Option<(u8, u32, String, u64)>> {
    let mut head = [0u8; 5];
    match inp.read(&mut head[..1]) {
        Ok(0) => return Ok(None),
        Ok(_) => {}
        Err(_) => return Err("VAULT_INTEGRITY_FAILED"),
    }
    inp.read_exact(&mut head[1..]).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
    let kind = head[0];
    let stream = u32::from_le_bytes([head[1], head[2], head[3], head[4]]);
    if !kind_matches(kind, stream) {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    let mut h = Sha256::new();
    let mut total = 0u64;
    let mut idx = 0u64;
    loop {
        let mut ch = [0u8; 5];
        inp.read_exact(&mut ch).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
        let last = ch[0] == 1;
        let len = u32::from_le_bytes([ch[1], ch[2], ch[3], ch[4]]) as usize;
        if len > CHUNK + 16 || ch[0] > 1 {
            return Err("VAULT_INTEGRITY_FAILED");
        }
        let mut ct = vec![0u8; len];
        inp.read_exact(&mut ct).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
        let pt = s.open(kind, stream, idx, last, &ct)?;
        h.update(&pt[..]);
        total += pt.len() as u64;
        sink(kind, &pt)?;
        if last {
            break;
        }
        idx += 1;
    }
    Ok(Some((kind, stream, hex(&h.finalize()), total)))
}

/// 인증된 메타가 맞아야 하는 값(요청한 회원·칸과 저장 위치의 컨테이너 ID).
struct Expect<'a> {
    member: &'a str,
    comp: &'a str,
    id: &'a str,
}

/// 헤더를 읽어 uuid를 돌려준다.
fn read_header(f: &mut File) -> R<[u8; 16]> {
    f.seek(SeekFrom::Start(0)).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
    let mut head = [0u8; HEADER_LEN];
    f.read_exact(&mut head).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
    if &head[..5] != MAGIC || head[5] != VERSION {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    head[6..22].try_into().map_err(|_| "VAULT_INTEGRITY_FAILED")
}

/// 복호화한 흐름들의 (종류, 해시, 길이) 표가 인증된 메타와 정확히 맞는지.
fn check_streams(meta: &Value, streams: &BTreeMap<u32, (u8, String, u64)>) -> R<()> {
    let body = streams.get(&1).ok_or("VAULT_INTEGRITY_FAILED")?;
    if body.1 != meta["fullSha256"].as_str().unwrap_or("") || Some(body.2) != meta["size"].as_u64() {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    if !streams.contains_key(&0) {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    let ads = meta["ads"].as_array().ok_or("VAULT_INTEGRITY_FAILED")?;
    // 흐름 수 = 메타 1 + 본문 1 + ADS n (빠지거나 남는 흐름 거부)
    if streams.len() != 2 + ads.len() {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    let mut names = HashSet::new();
    for (i, a) in ads.iter().enumerate() {
        let got = streams.get(&(2 + i as u32)).ok_or("VAULT_INTEGRITY_FAILED")?;
        let name = a["name"].as_str().unwrap_or("");
        if !valid_ads_name(name) || !names.insert(name.to_ascii_lowercase()) {
            return Err("VAULT_INTEGRITY_FAILED");
        }
        if got.1 != a["sha256"].as_str().unwrap_or("") || Some(got.2) != a["size"].as_u64() {
            return Err("VAULT_INTEGRITY_FAILED");
        }
    }
    if sha256_hex(crate::jcs::canonical(&json!(ads)).as_bytes()) != meta["adsManifestSha256"].as_str().unwrap_or("") {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    Ok(())
}

/// 전 조각 검증 + 메타 복호화(본문 평문은 해시만 하고 버린다). 같은 핸들로 이어서 복원할 수 있게 위치는 바꿔 둔다.
fn verify_container(f: &mut File, key: &[u8], expect: Option<&Expect>) -> R<Value> {
    let uuid = read_header(f)?;
    let s = Sealer::new(key, uuid);
    let mut meta_bytes = Zeroizing::new(Vec::new());
    let mut streams: BTreeMap<u32, (u8, String, u64)> = BTreeMap::new();
    loop {
        let mut buf = Zeroizing::new(Vec::new());
        let r = read_stream(f, &s, &mut |kind, pt| {
            if kind == KIND_META {
                if buf.len() + pt.len() > META_LIMIT {
                    return Err("VAULT_INTEGRITY_FAILED");
                }
                buf.extend_from_slice(pt);
            }
            Ok(())
        })?;
        let Some((kind, stream, h, n)) = r else { break };
        if kind == KIND_META {
            meta_bytes = buf;
        }
        if streams.insert(stream, (kind, h, n)).is_some() {
            return Err("VAULT_INTEGRITY_FAILED");
        }
    }
    let meta: Value = serde_json::from_slice(&meta_bytes).map_err(|_| "VAULT_INTEGRITY_FAILED")?;
    if meta["uuid"].as_str() != Some(uuid_string(&uuid).as_str()) {
        return Err("VAULT_INTEGRITY_FAILED");
    }
    check_streams(&meta, &streams)?;
    if let Some(e) = expect {
        if meta["memberHash"].as_str() != Some(e.member) || meta["compartmentId"].as_str() != Some(e.comp) || uuid_string(&uuid) != e.id {
            return Err("VAULT_INTEGRITY_FAILED");
        }
    }
    Ok(meta)
}

// ───────────── 저널 봉인 ─────────────

fn journal_cipher(master: &[u8]) -> ChaCha20Poly1305 {
    let k = Zeroizing::new(hmac_sha256(master, b"synkq-journal-key-v1"));
    ChaCha20Poly1305::new(Key::from_slice(&k[..]))
}

fn journal_aad(op: &str) -> Vec<u8> {
    let mut a = b"synkq-journal-v1:".to_vec();
    a.extend_from_slice(op.as_bytes());
    a
}

/// 상태와 작업 ID만 평문으로, 나머지(경로·회원·칸·FileId·해시)는 봉인해 기록한다.
fn write_journal(path: &Path, master: &[u8], op: &str, state: &str, payload: &Value) -> R<()> {
    let mut body = payload.clone();
    body["state"] = json!(state);
    body["op"] = json!(op);
    let nonce = random_bytes(12);
    let pt = Zeroizing::new(body.to_string().into_bytes());
    let ct = journal_cipher(master).encrypt(Nonce::from_slice(&nonce), Payload { msg: &pt, aad: &journal_aad(op) }).map_err(|_| "JOURNAL_WRITE_FAILED")?;
    fsync_dir_file(path, &json!({ "v": JOURNAL_VERSION, "op": op, "state": state, "nonce": hex(&nonce), "sealed": hex(&ct) }))
}

/// 봉인된 저널을 열어 인증된 내용을 돌려준다. 파일 이름의 작업 ID와 봉인 안 작업 ID가 같아야 한다.
/// 링크(리파스 지점)는 따라가지 않고, 크기 상한을 넘으면 거부한다.
fn read_journal(path: &Path, master: &[u8]) -> R<Value> {
    let mut raw = Vec::new();
    let f = open_read_nofollow(path).map_err(|_| "JOURNAL_UNREADABLE")?;
    f.take(JOURNAL_LIMIT + 1).read_to_end(&mut raw).map_err(|_| "JOURNAL_UNREADABLE")?;
    if raw.len() as u64 > JOURNAL_LIMIT {
        return Err("JOURNAL_UNREADABLE");
    }
    let j: Value = serde_json::from_slice(&raw).map_err(|_| "JOURNAL_UNREADABLE")?;
    let op = j["op"].as_str().ok_or("JOURNAL_UNREADABLE")?;
    if path.file_stem().and_then(|s| s.to_str()) != Some(op) || j["v"].as_u64() != Some(JOURNAL_VERSION) {
        return Err("JOURNAL_UNREADABLE");
    }
    let nonce = unhex(j["nonce"].as_str().unwrap_or("")).filter(|n| n.len() == 12).ok_or("JOURNAL_UNREADABLE")?;
    let ct = unhex(j["sealed"].as_str().unwrap_or("")).ok_or("JOURNAL_UNREADABLE")?;
    let pt = Zeroizing::new(journal_cipher(master).decrypt(Nonce::from_slice(&nonce), Payload { msg: &ct, aad: &journal_aad(op) }).map_err(|_| "JOURNAL_UNREADABLE")?);
    let body: Value = serde_json::from_slice(&pt).map_err(|_| "JOURNAL_UNREADABLE")?;
    if body["op"].as_str() != Some(op) {
        return Err("JOURNAL_UNREADABLE");
    }
    Ok(body)
}

// ───────────── Windows 보조 ─────────────

#[cfg(windows)]
fn dacl_sddl(f: &File) -> Option<String> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Authorization::{ConvertSecurityDescriptorToStringSecurityDescriptorW, GetSecurityInfo, SDDL_REVISION_1, SE_FILE_OBJECT};
    use windows_sys::Win32::Security::DACL_SECURITY_INFORMATION;
    unsafe {
        let mut sd: *mut core::ffi::c_void = std::ptr::null_mut();
        let rc = GetSecurityInfo(f.as_raw_handle() as _, SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), &mut sd);
        if rc != 0 || sd.is_null() {
            return None;
        }
        let mut s: *mut u16 = std::ptr::null_mut();
        let ok = ConvertSecurityDescriptorToStringSecurityDescriptorW(sd, SDDL_REVISION_1, DACL_SECURITY_INFORMATION, &mut s, std::ptr::null_mut());
        LocalFree(sd as _);
        if ok == 0 || s.is_null() {
            return None;
        }
        let mut n = 0;
        while *s.add(n) != 0 {
            n += 1;
        }
        let out = String::from_utf16_lossy(std::slice::from_raw_parts(s, n));
        LocalFree(s as _);
        if out.is_empty() {
            return None;
        }
        Some(out)
    }
}

/// 열린 핸들에 SDDL의 DACL을 적용하고 다시 읽어 확인한다. 실패하면 ACCESS_UNAVAILABLE.
#[cfg(windows)]
fn apply_sddl(f: &File, sddl: &str) -> R<()> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Authorization::{ConvertStringSecurityDescriptorToSecurityDescriptorW, SetSecurityInfo, SDDL_REVISION_1, SE_FILE_OBJECT};
    use windows_sys::Win32::Security::{
        GetSecurityDescriptorControl, GetSecurityDescriptorDacl, ACL, DACL_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION, SE_DACL_PROTECTED,
        UNPROTECTED_DACL_SECURITY_INFORMATION,
    };
    unsafe {
        let mut sd: *mut core::ffi::c_void = std::ptr::null_mut();
        let w = wide(sddl);
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(w.as_ptr(), SDDL_REVISION_1, &mut sd, std::ptr::null_mut()) == 0 || sd.is_null() {
            return Err("ACCESS_UNAVAILABLE");
        }
        let mut present = 0;
        let mut defaulted = 0;
        let mut dacl: *mut ACL = std::ptr::null_mut();
        let mut control: u16 = 0;
        let mut rev: u32 = 0;
        let ok = GetSecurityDescriptorDacl(sd, &mut present, &mut dacl, &mut defaulted) != 0
            && present != 0
            && GetSecurityDescriptorControl(sd, &mut control, &mut rev) != 0;
        let rc = if ok {
            let flag = if control & SE_DACL_PROTECTED != 0 { PROTECTED_DACL_SECURITY_INFORMATION } else { UNPROTECTED_DACL_SECURITY_INFORMATION };
            SetSecurityInfo(f.as_raw_handle() as _, SE_FILE_OBJECT, DACL_SECURITY_INFORMATION | flag, std::ptr::null_mut(), std::ptr::null_mut(), dacl, std::ptr::null())
        } else {
            1
        };
        LocalFree(sd as _);
        if rc != 0 {
            return Err("ACCESS_UNAVAILABLE");
        }
    }
    dacl_sddl(f).map(|_| ()).ok_or("ACCESS_UNAVAILABLE")
}

/// 이름 있는 NTFS 대체 데이터 스트림 목록(`::$DATA` 본문 제외).
/// 스트림이 없으면(ERROR_HANDLE_EOF) 빈 목록, 그 밖의 열거 오류는 숨기지 않고 실패로 돌려준다.
#[cfg(windows)]
pub fn list_ads(path: &Path) -> R<Vec<(String, u64)>> {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_HANDLE_EOF, ERROR_NOT_SUPPORTED, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{FindClose, FindFirstStreamW, FindNextStreamW, FindStreamInfoStandard, WIN32_FIND_STREAM_DATA};
    let w = wide(&path.to_string_lossy());
    let mut out = Vec::new();
    unsafe {
        let mut d: WIN32_FIND_STREAM_DATA = std::mem::zeroed();
        let h = FindFirstStreamW(w.as_ptr(), FindStreamInfoStandard, &mut d as *mut _ as *mut _, 0);
        if h == INVALID_HANDLE_VALUE {
            let e = GetLastError();
            // 스트림 없음(EOF), 스트림을 지원하지 않는 파일 시스템(비NTFS)
            return if e == ERROR_HANDLE_EOF || e == ERROR_NOT_SUPPORTED { Ok(out) } else { Err("ACCESS_UNAVAILABLE") };
        }
        let res = loop {
            let name = crate::util::from_wide(&d.cStreamName);
            if name != "::$DATA" {
                let bare = name.trim_start_matches(':').trim_end_matches(":$DATA").to_string();
                out.push((bare, d.StreamSize as u64));
            }
            if FindNextStreamW(h, &mut d as *mut _ as *mut _) == 0 {
                break if GetLastError() == ERROR_HANDLE_EOF { Ok(()) } else { Err("ACCESS_UNAVAILABLE") };
            }
        };
        FindClose(h);
        res?;
    }
    Ok(out)
}

#[cfg(windows)]
fn delete_by_handle(f: &File) -> bool {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        FileDispositionInfo, FileDispositionInfoEx, SetFileInformationByHandle, FILE_DISPOSITION_FLAG_DELETE, FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE,
        FILE_DISPOSITION_FLAG_POSIX_SEMANTICS, FILE_DISPOSITION_INFO, FILE_DISPOSITION_INFO_EX,
    };
    unsafe {
        let h = f.as_raw_handle() as _;
        let ex = FILE_DISPOSITION_INFO_EX { Flags: FILE_DISPOSITION_FLAG_DELETE | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS | FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE };
        if SetFileInformationByHandle(h, FileDispositionInfoEx, &ex as *const _ as *const _, std::mem::size_of::<FILE_DISPOSITION_INFO_EX>() as u32) != 0 {
            return true;
        }
        let d = FILE_DISPOSITION_INFO { DeleteFile: true };
        SetFileInformationByHandle(h, FileDispositionInfo, &d as *const _ as *const _, std::mem::size_of::<FILE_DISPOSITION_INFO>() as u32) != 0
    }
}

/// 지정한 SDDL DACL로 새 파일을 만든다(CREATE_NEW). 읽기·쓰기·삭제·DACL 쓰기 권한, 읽기 공유만.
#[cfg(windows)]
fn create_with_dacl(path: &Path, sddl: &str) -> R<File> {
    use std::os::windows::io::FromRawHandle;
    use windows_sys::Win32::Foundation::{LocalFree, GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Security::Authorization::{ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1};
    use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
    use windows_sys::Win32::Storage::FileSystem::{CreateFileW, CREATE_NEW, DELETE, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_READ, WRITE_DAC};
    unsafe {
        let mut sd: *mut core::ffi::c_void = std::ptr::null_mut();
        let w = wide(sddl);
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(w.as_ptr(), SDDL_REVISION_1, &mut sd, std::ptr::null_mut()) == 0 || sd.is_null() {
            return Err("ACCESS_UNAVAILABLE");
        }
        let sa = SECURITY_ATTRIBUTES { nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32, lpSecurityDescriptor: sd, bInheritHandle: 0 };
        let w = wide(&path.to_string_lossy());
        let h = CreateFileW(w.as_ptr(), GENERIC_READ | GENERIC_WRITE | DELETE | WRITE_DAC, FILE_SHARE_READ, &sa, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, std::ptr::null_mut());
        let e = std::io::Error::last_os_error().raw_os_error();
        LocalFree(sd as _);
        if h == INVALID_HANDLE_VALUE {
            return Err(if e == Some(80) || e == Some(183) { "RESTORE_CONFLICT" } else { "ACCESS_UNAVAILABLE" });
        }
        Ok(File::from_raw_handle(h as _))
    }
}

/// 핸들로 이름을 바꾼다(ReplaceIfExists = false).
#[cfg(windows)]
fn rename_by_handle(f: &File, target: &Path) -> R<()> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{FileRenameInfo, SetFileInformationByHandle, FILE_RENAME_INFO};
    let name: Vec<u16> = target.to_string_lossy().encode_utf16().collect();
    let base = std::mem::size_of::<FILE_RENAME_INFO>();
    let size = base + name.len() * 2;
    let mut buf = vec![0u64; size.div_ceil(8) + 1];
    unsafe {
        let info = buf.as_mut_ptr() as *mut FILE_RENAME_INFO;
        (*info).Anonymous.ReplaceIfExists = false;
        (*info).RootDirectory = std::ptr::null_mut();
        (*info).FileNameLength = (name.len() * 2) as u32;
        let dst = std::ptr::addr_of_mut!((*info).FileName) as *mut u16;
        std::ptr::copy_nonoverlapping(name.as_ptr(), dst, name.len());
        if SetFileInformationByHandle(f.as_raw_handle() as _, FileRenameInfo, info as *const _, size as u32) == 0 {
            let e = std::io::Error::last_os_error().raw_os_error();
            return Err(if e == Some(183) || e == Some(80) || e == Some(5) { "RESTORE_CONFLICT" } else { "RENAME_FAILED" });
        }
    }
    Ok(())
}

/// 읽기 + 삭제 권한, 공유 없음(쓰기·교체·삭제·다른 읽기 모두 차단)으로 연다. 복원·삭제 대상 컨테이너용.
/// 링크(리파스 지점)는 따라가지 않는다. 연 항목이 리파스 지점이거나 폴더면 UNSAFE_PATH.
#[cfg(windows)]
fn open_exclusive(path: &Path) -> R<File> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Foundation::GENERIC_READ;
    use windows_sys::Win32::Storage::FileSystem::{DELETE, FILE_FLAG_OPEN_REPARSE_POINT};
    match OpenOptions::new().access_mode(GENERIC_READ | DELETE).share_mode(0).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(path) {
        Ok(f) => plain_file(f),
        Err(e) => Err(match e.raw_os_error() {
            Some(2) | Some(3) => "FILE_MISSING_OR_REMOVED",
            Some(32) | Some(33) => "RESTORE_IN_PROGRESS",
            _ => "ACCESS_UNAVAILABLE",
        }),
    }
}

/// 링크를 따라가지 않고 읽기 전용으로 연다(쓰기 공유 없음). 저널·복원 대상 확인용.
#[cfg(windows)]
fn open_read_nofollow(path: &Path) -> R<File> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE, FILE_SHARE_READ};
    match OpenOptions::new().read(true).share_mode(FILE_SHARE_READ | FILE_SHARE_DELETE).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(path) {
        Ok(f) => plain_file(f),
        Err(e) => Err(match e.raw_os_error() {
            Some(2) | Some(3) => "FILE_MISSING_OR_REMOVED",
            _ => "ACCESS_UNAVAILABLE",
        }),
    }
}

#[cfg(not(windows))]
fn open_read_nofollow(path: &Path) -> R<File> {
    let m = fs::symlink_metadata(path).map_err(|_| "FILE_MISSING_OR_REMOVED")?;
    if !m.file_type().is_file() {
        return Err("UNSAFE_PATH");
    }
    File::open(path).map_err(|_| "ACCESS_UNAVAILABLE")
}

/// 연 핸들이 리파스 지점·폴더가 아닌 일반 파일인지(핸들 기준이라 열고 난 뒤 바꿔치기할 틈이 없다).
#[cfg(windows)]
fn plain_file(f: File) -> R<File> {
    use std::os::windows::fs::MetadataExt;
    let attrs = f.metadata().map_err(|_| "ACCESS_UNAVAILABLE")?.file_attributes();
    if attrs & (crate::pathsafe::FILE_ATTRIBUTE_REPARSE_POINT | crate::pathsafe::FILE_ATTRIBUTE_DIRECTORY) != 0 {
        return Err("UNSAFE_PATH");
    }
    Ok(f)
}

/// 원본을 GENERIC_READ | DELETE + 읽기 공유로 한 번 연다(재시도 없음). 실패하면 Win32 오류 번호.
#[cfg(windows)]
fn open_original_for_delete(path: &Path) -> Result<File, Option<i32>> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Foundation::GENERIC_READ;
    use windows_sys::Win32::Storage::FileSystem::{DELETE, FILE_SHARE_READ};
    OpenOptions::new().access_mode(GENERIC_READ | DELETE).share_mode(FILE_SHARE_READ).open(path).map_err(|e| e.raw_os_error())
}

/// 프로세스가 살아 있는지(접근 거부는 살아 있는 것으로 본다).
#[cfg(windows)]
fn pid_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ACCESS_DENIED, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return GetLastError() == ERROR_ACCESS_DENIED;
        }
        let mut code = 0u32;
        let ok = GetExitCodeProcess(h, &mut code) != 0;
        CloseHandle(h);
        !ok || code == STILL_ACTIVE as u32
    }
}

/// 쓰기 공유 없이 연다(다른 프로세스의 쓰기를 막는다). 같은 파일의 본문 핸들이 DELETE 권한을 쥐고 있어도
/// 열 수 있도록 삭제 공유는 허용한다. ADS·컨테이너 읽기용.
#[cfg(windows)]
fn open_read_deny_write(path: &Path) -> R<File> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_DELETE, FILE_SHARE_READ};
    OpenOptions::new().read(true).share_mode(FILE_SHARE_READ | FILE_SHARE_DELETE).open(path).map_err(|e| match e.raw_os_error() {
        Some(2) | Some(3) => "FILE_MISSING_OR_REMOVED",
        _ => "ACCESS_UNAVAILABLE",
    })
}

/// 원본 경로와 모든 조상 중 클라우드 자리표시가 있으면(열면 내려받기가 일어남) ONEDRIVE_PLACEHOLDER.
#[cfg(windows)]
fn placeholder_in_chain(p: &Path) -> R<()> {
    let s = p.to_string_lossy().to_string();
    let mut cur = PathBuf::from(&s[..3]);
    for comp in s[3..].split('\\').filter(|c| !c.is_empty()) {
        cur.push(comp);
        match crate::pathsafe::entry_info(&cur) {
            Some(i) if crate::pathsafe::is_placeholder(i.attrs) => return Err("ONEDRIVE_PLACEHOLDER"),
            Some(_) => {}
            None => return Err("FILE_MISSING_OR_REMOVED"),
        }
    }
    Ok(())
}

/// 열린 핸들 내용을 처음부터 해시한다.
fn hash_handle(f: &mut File) -> R<(String, u64)> {
    f.seek(SeekFrom::Start(0)).map_err(|_| "ACCESS_UNAVAILABLE")?;
    let mut h = Sha256::new();
    let n = std::io::copy(f, &mut HashWriter(&mut h)).map_err(|_| "ACCESS_UNAVAILABLE")?;
    Ok((hex(&h.finalize()), n))
}

// ───────────── 잠금 표식 ─────────────

struct OpMarker(PathBuf);
impl Drop for OpMarker {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// 같은 파일(볼륨 + FileId)인지 경로 대소문자와 무관하게 비교하기 위한 정규 접두.
fn inside(path: &str, root: &str) -> bool {
    let (p, r) = (norm_path(path), norm_path(root));
    p == r || p.starts_with(&format!("{r}\\"))
}

impl Vault {
    /// 금고 루트는 로컬 드라이브의 링크 없는 절대 경로여야 한다(UNC·매핑 네트워크 드라이브·정션 차단).
    pub fn new(root: &str) -> R<Self> {
        #[cfg(windows)]
        let root = match crate::pathsafe::check_root(root) {
            Ok(p) => p,
            Err("FILE_MISSING_OR_REMOVED") => match crate::pathsafe::check_parent_chain(root) {
                Ok(p) => p,
                Err("PARENT_MISSING") => return Err("INVALID_ARGUMENT"),
                Err(e) => return Err(e),
            },
            Err("UNSAFE_PATH") => return Err("UNSAFE_PATH"),
            Err(_) => return Err("INVALID_ARGUMENT"),
        };
        #[cfg(not(windows))]
        let root = PathBuf::from(root);
        if !root.is_absolute() {
            return Err("INVALID_ARGUMENT");
        }
        Ok(Vault { root })
    }
    fn q(&self) -> PathBuf {
        self.root.join("quarantine")
    }
    fn key_path(&self) -> PathBuf {
        self.q().join("vault.key.dpapi")
    }
    fn journal_dir(&self) -> PathBuf {
        self.q().join("journal")
    }
    fn restore_dir(&self) -> PathBuf {
        self.q().join("restore-journal")
    }
    fn dir(&self, member: &str, comp: &str) -> R<PathBuf> {
        if !valid_segment(member) || !valid_segment(comp) {
            return Err("INVALID_ARGUMENT");
        }
        Ok(self.q().join(format!("m-{member}")).join(comp))
    }

    /// 금고 안 폴더를 만들고, 만든 폴더와 조상 전체가 링크·네트워크 경로가 아닌지 다시 확인한다.
    fn ensure_dir(&self, p: &Path) -> R<()> {
        fs::create_dir_all(p).map_err(|_| "VAULT_WRITE_FAILED")?;
        self.check_dir(p)
    }

    /// 이미 있는 금고 안 폴더 검사(없으면 통과).
    fn check_dir(&self, p: &Path) -> R<()> {
        #[cfg(windows)]
        match crate::pathsafe::check_root(&p.to_string_lossy()) {
            Ok(_) | Err("FILE_MISSING_OR_REMOVED") => {}
            Err(e) => return Err(e),
        }
        #[cfg(not(windows))]
        let _ = p;
        Ok(())
    }

    /// 금고에 이미 컨테이너나 저널이 있는지(열쇠가 사라졌을 때 새 열쇠를 만들지 않기 위해).
    /// 폴더가 없는 것(NotFound)만 "없음"으로 보고, 권한·열거 오류는 ACCESS_UNAVAILABLE로 올린다.
    /// 회원·칸 자리에 폴더가 아닌 항목(링크 포함)이 있으면 판단할 수 없으므로 자료가 있는 것으로 본다.
    fn has_existing_data(&self) -> R<bool> {
        for d in [self.journal_dir(), self.restore_dir()] {
            if read_dir_opt(&d)?.is_some_and(|v| !v.is_empty()) {
                return Ok(true);
            }
        }
        let Some(members) = read_dir_opt(&self.q())? else { return Ok(false) };
        for m in members {
            if !m.file_name().to_string_lossy().starts_with("m-") {
                continue;
            }
            if !m.file_type().map_err(|_| "ACCESS_UNAVAILABLE")?.is_dir() {
                return Ok(true);
            }
            for c in read_dir_opt(&m.path())?.unwrap_or_default() {
                if !c.file_type().map_err(|_| "ACCESS_UNAVAILABLE")?.is_dir() {
                    return Ok(true);
                }
                let files = read_dir_opt(&c.path())?.unwrap_or_default();
                if files.iter().any(|f| {
                    let n = f.file_name().to_string_lossy().to_ascii_lowercase();
                    n.ends_with(".synkq") || n.ends_with(".synkq.tmp")
                }) {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }

    /// 열쇠 읽기. `create`면 없을 때 만들되, 기존 컨테이너·저널이 있는데 열쇠가 없으면 새로 만들지 않는다.
    /// 기존 자료 여부를 확인하지 못하면(권한·열거 오류) 새 열쇠를 만들지 않고 그 오류를 돌려준다.
    fn key(&self, create: bool) -> R<Zeroizing<Vec<u8>>> {
        self.check_dir(&self.q())?;
        let missing = !self.key_path().exists();
        if missing && (!create || self.has_existing_data()?) {
            return Err("VAULT_KEY_UNAVAILABLE");
        }
        if create {
            self.ensure_dir(&self.q())?;
        }
        crate::dpapi::load_or_create_key(&self.key_path(), create).map_err(|_| "VAULT_KEY_UNAVAILABLE")
    }

    /// 격리 대상이 금고 열쇠 파일 자체(하드 링크 등)인지 FileId로 확인한다.
    /// 열쇠 파일의 FileId를 확인하지 못하면 안전을 보장할 수 없으므로 격리를 중단한다(ACCESS_UNAVAILABLE).
    #[cfg(windows)]
    fn guard_not_key_file(&self, file_id: &str) -> R<()> {
        let kf = File::open(self.key_path()).map_err(|_| "ACCESS_UNAVAILABLE")?;
        let (kid, _) = scanner::file_id(&kf).ok_or("ACCESS_UNAVAILABLE")?;
        if kid == file_id {
            return Err("UNSAFE_PATH");
        }
        Ok(())
    }

    /// 공유 표식 → 배타 잠금 확인(두 깃발 규약).
    fn begin_op(&self) -> R<OpMarker> {
        let ops = self.q().join("quarantine.ops");
        self.ensure_dir(&ops)?;
        let m = ops.join(format!("{}.op", uuid_v4()));
        fs::write(&m, format!("{{\"pid\":{}}}", std::process::id())).map_err(|_| "VAULT_WRITE_FAILED")?;
        let marker = OpMarker(m);
        if self.q().join("quarantine.lock").exists() {
            return Err("QUARANTINE_LOCKED");
        }
        Ok(marker)
    }

    fn container_path(&self, member: &str, comp: &str, id: &str) -> R<PathBuf> {
        if !valid_segment(id) {
            return Err("INVALID_ARGUMENT");
        }
        Ok(self.dir(member, comp)?.join(format!("{id}.synkq")))
    }

    /// 격리 7단계.
    #[cfg(windows)]
    pub fn quarantine(&self, req: &Value) -> Value {
        match self.quarantine_inner(req) {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "error": e }),
        }
    }

    #[cfg(windows)]
    fn quarantine_inner(&self, req: &Value) -> R<Value> {
        let s = |k: &str| req.get(k).and_then(Value::as_str);
        let (member, comp) = (s("member").ok_or("INVALID_ARGUMENT")?, s("compartment").ok_or("INVALID_ARGUMENT")?);
        let src = crate::pathsafe::check_root(s("path").ok_or("INVALID_ARGUMENT")?)?;
        // 금고 자신(열쇠·컨테이너·저널)은 격리 대상이 될 수 없다
        if inside(&src.to_string_lossy(), &self.root.to_string_lossy()) {
            return Err("UNSAFE_PATH");
        }
        // 열기 전에 대상과 조상의 클라우드 자리표시를 확인한다(열면 내려받기가 일어남)
        placeholder_in_chain(&src)?;
        let dir = self.dir(member, comp)?;
        let key = self.key(true)?;
        let _op = self.begin_op()?;
        // 1) GENERIC_READ | DELETE + FILE_SHARE_READ로 연다
        let backoff: Vec<u64> = req.get("backoffMs").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_u64).collect()).unwrap_or_else(|| scanner::DEFAULT_BACKOFF_MS.to_vec());
        let mut f = scanner::open_read(&src, &backoff, 0x0001_0000, None)?;
        let (file_id, links) = scanner::file_id(&f).ok_or("ACCESS_UNAVAILABLE")?;
        // 하드 링크 등으로 금고 열쇠 파일 자체를 가리키면 거부(열쇠 FileId를 확인하지 못해도 중단)
        self.guard_not_key_file(&file_id)?;
        if links > 1 && req.get("ackHardLink").and_then(Value::as_bool) != Some(true) {
            return Ok(json!({ "ok": false, "error": "HARD_LINK_WARNING", "links": links }));
        }
        // DACL을 읽지 못하면 복원 때 권한을 되살릴 수 없으므로 원본을 건드리지 않는다
        let sddl = dacl_sddl(&f).ok_or("ACCESS_UNAVAILABLE")?;
        let uuid = uuid_v4();
        let uuid_bytes: [u8; 16] = unhex(&uuid.replace('-', "")).ok_or("INTERNAL")?.try_into().map_err(|_| "INTERNAL")?;
        self.ensure_dir(&dir)?;
        let jdir = self.journal_dir();
        self.ensure_dir(&jdir)?;
        let op = uuid_v4();
        let jpath = jdir.join(format!("{op}.json"));
        let tmp = dir.join(format!("{uuid}.synkq.tmp"));
        let fin = dir.join(format!("{uuid}.synkq"));
        let mut journal = json!({ "uuid": uuid, "tmp": tmp.to_string_lossy(), "final": fin.to_string_lossy(), "originalPath": src.to_string_lossy(), "member": member, "compartment": comp });
        write_journal(&jpath, &key, &op, "opening", &journal)?;
        let cleanup = |also: &[&Path]| {
            for p in also {
                let _ = fs::remove_file(p);
            }
            let _ = fs::remove_file(&jpath);
        };
        // 2) 스캔 시점 식별자 대조
        let size = f.metadata().map(|m| m.len()).map_err(|_| "ACCESS_UNAVAILABLE")?;
        let mtime = scanner::mtime_ns(&f);
        if let Some(exp) = req.get("expectIdentity").filter(|v| !v.is_null()) {
            let exp = Identity::from_json(exp).ok_or("INVALID_ARGUMENT")?;
            let now = if size > scanner::MAX_FILE_BYTES {
                scanner::partial_identity(&mut f, size, mtime).map_err(|_| "ACCESS_UNAVAILABLE")?.0
            } else {
                Identity { size, mtime_ns: mtime, full_sha256: Some(hash_handle(&mut f)?.0), partial: None }
            };
            if now != exp {
                cleanup(&[]);
                return Ok(json!({ "ok": false, "error": "FILE_CHANGED" }));
            }
        }
        // 3) ADS 열거(오류는 숨기지 않는다) + 쓰기를 막은 핸들로 모두 연다
        let ads = match list_ads(&src) {
            Ok(a) => a,
            Err(e) => {
                cleanup(&[]);
                return Ok(json!({ "ok": false, "error": e }));
            }
        };
        if ads.iter().map(|a| a.1).sum::<u64>() > ADS_TOTAL_LIMIT {
            cleanup(&[]);
            return Ok(json!({ "ok": false, "error": "ADS_LIMIT" }));
        }
        let mut ads_handles: Vec<(String, File)> = Vec::with_capacity(ads.len());
        for (name, _) in &ads {
            if !valid_ads_name(name) {
                cleanup(&[]);
                return Ok(json!({ "ok": false, "error": "ACCESS_UNAVAILABLE" }));
            }
            match open_read_deny_write(Path::new(&format!("{}:{}", src.to_string_lossy(), name))) {
                Ok(h) => ads_handles.push((name.clone(), h)),
                Err(e) => {
                    cleanup(&[]);
                    return Ok(json!({ "ok": false, "error": e }));
                }
            }
        }
        // 4) 임시 컨테이너에 본문·ADS·메타 봉인
        let sealer = Sealer::new(&key, uuid_bytes);
        let mut out = OpenOptions::new().write(true).create_new(true).open(&tmp).map_err(|_| "VAULT_WRITE_FAILED")?;
        let res = (|| -> R<(String, Vec<Value>, String)> {
            out.write_all(MAGIC).map_err(|_| "VAULT_WRITE_FAILED")?;
            out.write_all(&[VERSION]).map_err(|_| "VAULT_WRITE_FAILED")?;
            out.write_all(&uuid_bytes).map_err(|_| "VAULT_WRITE_FAILED")?;
            f.seek(SeekFrom::Start(0)).map_err(|_| "ACCESS_UNAVAILABLE")?;
            let (full, total) = write_stream(&mut out, &sealer, KIND_BODY, 1, &mut f, None)?;
            if total != size {
                return Err("FILE_CHANGED");
            }
            let mut manifest = Vec::new();
            for (i, (name, a)) in ads_handles.iter_mut().enumerate() {
                a.seek(SeekFrom::Start(0)).map_err(|_| "ACCESS_UNAVAILABLE")?;
                let (h, n) = write_stream(&mut out, &sealer, KIND_ADS, 2 + i as u32, a, Some(ADS_TOTAL_LIMIT))?;
                manifest.push(json!({ "name": name, "size": n, "sha256": h }));
            }
            let ads_sha = sha256_hex(crate::jcs::canonical(&json!(manifest)).as_bytes());
            Ok((full, manifest, ads_sha))
        })();
        let (full, manifest, ads_sha) = match res {
            Ok(x) => x,
            Err(e) => {
                drop(out);
                cleanup(&[&tmp]);
                return Ok(json!({ "ok": false, "error": e }));
            }
        };
        let meta = json!({
            "v": 1, "uuid": uuid, "originalPath": src.to_string_lossy(), "sddl": sddl, "fileId": file_id, "fullSha256": full, "size": size,
            "mtimeNs": mtime.to_string(), "ads": manifest, "adsManifestSha256": ads_sha, "memberHash": member, "compartmentId": comp,
            "rule": req.get("rule").cloned().unwrap_or(Value::Null), "quarantinedAt": now_ms(), "links": links,
        });
        let meta_bytes = Zeroizing::new(meta.to_string().into_bytes());
        let w = write_stream(&mut out, &sealer, KIND_META, 0, &mut &meta_bytes[..], None);
        if w.is_err() || out.sync_all().is_err() {
            drop(out);
            cleanup(&[&tmp]);
            return Ok(json!({ "ok": false, "error": "VAULT_WRITE_FAILED" }));
        }
        drop(out);
        // 5) 되읽어 모든 태그·해시·흐름 짝 검증
        let verified = File::open(&tmp)
            .map_err(|_| "VAULT_INTEGRITY_FAILED")
            .and_then(|mut t| verify_container(&mut t, &key, Some(&Expect { member, comp, id: &uuid })));
        match verified {
            Ok(m) if m["fullSha256"] == full && m["adsManifestSha256"] == ads_sha => {}
            _ => {
                cleanup(&[&tmp]);
                return Ok(json!({ "ok": false, "error": "VAULT_INTEGRITY_FAILED" }));
            }
        }
        // 6) renaming → rename → committed
        write_journal(&jpath, &key, &op, "renaming", &journal)?;
        // 고장 주입은 cargo test·test-hooks 빌드에만 있다. 배포 빌드에서는 testCrashAt을 무시하고 그대로 진행한다
        #[cfg(any(test, feature = "test-hooks"))]
        if crash_hook(req, "renaming") {
            return Ok(json!({ "ok": false, "error": "TEST_CRASH", "uuid": uuid }));
        }
        if move_no_replace(&tmp, &fin).is_err() {
            cleanup(&[&tmp]);
            return Ok(json!({ "ok": false, "error": "VAULT_WRITE_FAILED" }));
        }
        journal["fileId"] = json!(file_id);
        journal["fullSha256"] = json!(full);
        journal["adsManifestSha256"] = json!(ads_sha);
        write_journal(&jpath, &key, &op, "committed", &journal)?;
        #[cfg(any(test, feature = "test-hooks"))]
        if crash_hook(req, "committed") {
            return Ok(json!({ "ok": false, "error": "TEST_CRASH", "uuid": uuid }));
        }
        // 7) 삭제 직전: 스트림 집합이 그대로이고 잡아 둔 ADS 내용이 봉인한 것과 같은지 확인
        let same_streams = (|| -> R<bool> {
            let now: Vec<(String, u64)> = list_ads(&src)?;
            if now.len() != manifest.len() {
                return Ok(false);
            }
            for ((name, a), m) in ads_handles.iter_mut().zip(manifest.iter()) {
                let (h, n) = hash_handle(a)?;
                let listed = now.iter().any(|(nn, sz)| nn == name && *sz == n);
                if !listed || m["sha256"].as_str() != Some(h.as_str()) || m["size"].as_u64() != Some(n) {
                    return Ok(false);
                }
            }
            Ok(true)
        })();
        drop(ads_handles);
        if same_streams != Ok(true) {
            // 원본은 그대로 두고 방금 만든 컨테이너를 거둔다
            cleanup(&[&fin]);
            return Ok(json!({ "ok": false, "error": "FILE_CHANGED" }));
        }
        // 열린 핸들로 원본 삭제
        if !delete_by_handle(&f) {
            drop(f);
            cleanup(&[&fin]);
            return Ok(json!({ "ok": false, "error": "QUARANTINE_DELETE_FAILED" }));
        }
        drop(f);
        let _ = fs::remove_file(&jpath);
        Ok(json!({ "ok": true, "id": uuid, "fullSha256": full, "adsCount": ads.len(), "links": links }))
    }

    /// 현재 회원·칸 목록(경로는 파일 이름만 보인다). 인증된 회원·칸·컨테이너 ID가 요청·저장 위치와 맞을 때만 보인다.
    /// 칸 폴더가 없으면 빈 목록, 권한·열거 오류는 빈 목록으로 숨기지 않고 실패로 돌려준다.
    pub fn list(&self, member: &str, comp: &str) -> Value {
        match self.list_inner(member, comp) {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "error": e }),
        }
    }

    fn list_inner(&self, member: &str, comp: &str) -> R<Value> {
        let dir = self.dir(member, comp)?;
        self.check_dir(&dir)?;
        let key = match self.key(false) {
            Ok(k) => k,
            // 열쇠도 없고 금고에 남은 자료도 없으면 빈 금고(자료 여부를 확인하지 못하면 그 오류)
            Err(e) => {
                if !self.key_path().exists() && !self.has_existing_data()? {
                    return Ok(json!({ "ok": true, "items": [], "otherCompartments": self.count_others(member, comp)? }));
                }
                return Err(e);
            }
        };
        let mut items = Vec::new();
        for e in read_dir_opt(&dir)?.unwrap_or_default() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("synkq") {
                continue;
            }
            let id = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let r = Self::open_for_read(&p).and_then(|mut f| verify_container(&mut f, &key, Some(&Expect { member, comp, id: &id })));
            match r {
                Ok(m) => {
                    let orig = m["originalPath"].as_str().unwrap_or("");
                    items.push(json!({
                        "id": id, "name": Path::new(orig).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                        "size": m["size"], "rule": m["rule"], "quarantinedAt": m["quarantinedAt"], "adsCount": m["ads"].as_array().map(|a| a.len()).unwrap_or(0),
                        // 시간 초과로 끝난 격리가 실제로 들어갔는지 메인이 원본과 견줄 때 쓴다(화면으로는 내보내지 않는다)
                        "originalSha256": m["fullSha256"],
                    }))
                }
                Err(e) => items.push(json!({ "id": id, "error": e })),
            }
        }
        Ok(json!({ "ok": true, "items": items, "otherCompartments": self.count_others(member, comp)? }))
    }

    fn open_for_read(p: &Path) -> R<File> {
        #[cfg(windows)]
        let r = open_read_deny_write(p);
        #[cfg(not(windows))]
        let r = File::open(p).map_err(|_| "ACCESS_UNAVAILABLE");
        r.map_err(|_| "VAULT_INTEGRITY_FAILED")
    }

    /// 같은 회원의 다른 칸 컨테이너 수. 폴더가 없으면 0, 권한·열거 오류는 실패.
    fn count_others(&self, member: &str, comp: &str) -> R<usize> {
        let mdir = self.q().join(format!("m-{member}"));
        let mut n = 0;
        for c in read_dir_opt(&mdir)?.unwrap_or_default() {
            if c.file_name().to_string_lossy() == comp || !c.file_type().map_err(|_| "ACCESS_UNAVAILABLE")?.is_dir() {
                continue;
            }
            n += read_dir_opt(&c.path())?.unwrap_or_default().iter().filter(|f| f.path().extension().and_then(|x| x.to_str()) == Some("synkq")).count();
        }
        Ok(n)
    }

    /// 영구 삭제(호스트 확인은 브리지가 먼저 받는다). 링크를 따라가지 않고 공유 없이 연 컨테이너를
    /// 전 조각 검증해 인증된 회원·칸·ID가 요청과 맞을 때만 같은 핸들로 지운다.
    pub fn delete(&self, member: &str, comp: &str, id: &str) -> Value {
        let r = (|| -> R<()> {
            let p = self.container_path(member, comp, id)?;
            self.check_dir(p.parent().ok_or("INVALID_ARGUMENT")?)?;
            let key = self.key(false)?;
            let _op = self.begin_op()?;
            remove_container(&p, &key, &Expect { member, comp, id })
        })();
        match r {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e }),
        }
    }

    /// 복원. `conflictMode: 'rename-copy'`면 사본 이름, `targetDir`(pickId로 고른 폴더)이면 그 폴더로.
    #[cfg(windows)]
    pub fn restore(&self, req: &Value) -> Value {
        match self.restore_inner(req) {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "error": e }),
        }
    }

    #[cfg(windows)]
    fn restore_inner(&self, req: &Value) -> R<Value> {
        let s = |k: &str| req.get(k).and_then(Value::as_str);
        let (member, comp, id) = (s("member").ok_or("INVALID_ARGUMENT")?, s("compartment").ok_or("INVALID_ARGUMENT")?, s("id").ok_or("INVALID_ARGUMENT")?);
        let cpath = self.container_path(member, comp, id)?;
        self.check_dir(cpath.parent().ok_or("INVALID_ARGUMENT")?)?;
        let key = self.key(false)?;
        let _op = self.begin_op()?;
        // 1) 쓰기·교체·다른 복원을 막은 단일 컨테이너 핸들로 전 조각 검증(항목별 복원 배타 시작)
        let mut cf = open_exclusive(&cpath)?;
        let meta = verify_container(&mut cf, &key, Some(&Expect { member, comp, id }))?;
        let orig = PathBuf::from(meta["originalPath"].as_str().ok_or("VAULT_INTEGRITY_FAILED")?);
        let file_name = orig.file_name().ok_or("VAULT_INTEGRITY_FAILED")?.to_string_lossy().to_string();
        let sddl = meta["sddl"].as_str().filter(|x| !x.is_empty()).ok_or("ACCESS_UNAVAILABLE")?.to_string();
        // 2) 대상 경로와 조상 재검증
        let dir = match s("targetDir") {
            Some(d) => PathBuf::from(d),
            None => orig.parent().ok_or("VAULT_INTEGRITY_FAILED")?.to_path_buf(),
        };
        let mut target = dir.join(&file_name);
        let dir = match crate::pathsafe::check_parent_chain(&target.to_string_lossy()) {
            Ok(t) => {
                target = t;
                target.parent().ok_or("UNSAFE_PATH")?.to_path_buf()
            }
            Err("PARENT_MISSING") | Err("FILE_MISSING_OR_REMOVED") => return Ok(json!({ "ok": false, "error": "RESTORE_CONFLICT", "reason": "parent-missing" })),
            Err(e) => return Err(e),
        };
        if inside(&target.to_string_lossy(), &self.root.to_string_lossy()) {
            return Err("UNSAFE_PATH");
        }
        if target.exists() {
            if s("conflictMode") != Some("rename-copy") {
                return Ok(json!({ "ok": false, "error": "RESTORE_CONFLICT", "reason": "exists" }));
            }
            let stem = Path::new(&file_name).file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
            let ext = Path::new(&file_name).extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default();
            let mut n = 1;
            loop {
                let cand = dir.join(format!("{stem} (복원됨{}){ext}", if n == 1 { String::new() } else { format!(" {n}") }));
                if !cand.exists() {
                    target = cand;
                    break;
                }
                n += 1;
                if n > 999 {
                    return Ok(json!({ "ok": false, "error": "RESTORE_CONFLICT" }));
                }
            }
        }
        // 3) 고유 시도 ID 저널 → 같은 폴더 고유 임시 파일(현재 사용자 전용 임시 DACL) → 본문
        let rj = self.restore_dir();
        self.ensure_dir(&rj)?;
        let attempt = uuid_v4();
        let rjp = rj.join(format!("{attempt}.json"));
        let tmp = dir.join(format!(".synk-restore-{attempt}.tmp"));
        let mut journal = json!({ "id": id, "member": member, "compartment": comp, "tmp": tmp.to_string_lossy(), "target": target.to_string_lossy() });
        write_journal(&rjp, &key, &attempt, "creating", &journal)?;
        let out = match create_with_dacl(&tmp, TEMP_RESTORE_SDDL) {
            Ok(f) => f,
            Err(e) => {
                let _ = fs::remove_file(&rjp);
                return Ok(json!({ "ok": false, "error": e }));
            }
        };
        let Some((tmp_fid, _)) = scanner::file_id(&out) else {
            let ok = delete_by_handle(&out);
            drop(out);
            if ok {
                let _ = fs::remove_file(&rjp);
            }
            return Ok(json!({ "ok": false, "error": "ACCESS_UNAVAILABLE" }));
        };
        journal["tmpFileId"] = json!(tmp_fid);
        if let Err(e) = write_journal(&rjp, &key, &attempt, "writing", &journal) {
            let ok = delete_by_handle(&out);
            drop(out);
            if ok {
                let _ = fs::remove_file(&rjp);
            }
            return Ok(json!({ "ok": false, "error": e }));
        }
        // 실패 정리: 핸들로 임시 파일 삭제를 먼저 확정하고(닫은 뒤) 그때만 저널을 지운다
        let fail = |e: &'static str, out: File| -> R<Value> {
            let deleted = delete_by_handle(&out);
            drop(out);
            if deleted && !tmp.exists() {
                let _ = fs::remove_file(&rjp);
            }
            Ok(json!({ "ok": false, "error": e }))
        };
        let mut out = out;
        let written = (|| -> R<(String, AdsData)> {
            let uuid = read_header(&mut cf)?;
            let sealer = Sealer::new(&key, uuid);
            let mut streams: BTreeMap<u32, (u8, String, u64)> = BTreeMap::new();
            let mut ads_data: AdsData = Vec::new();
            let ads_meta = meta["ads"].as_array().cloned().unwrap_or_default();
            loop {
                let mut buf = Zeroizing::new(Vec::new());
                let r = {
                    let out_ref = &mut out;
                    read_stream(&mut cf, &sealer, &mut |kind, pt| {
                        // 본문은 바로 쓰고, ADS는 모았다가 공개 전에 쓴다(메타는 버린다)
                        if kind == KIND_META {
                            return Ok(());
                        }
                        buf.extend_from_slice(pt);
                        if kind == KIND_BODY && buf.len() >= CHUNK * 16 {
                            out_ref.write_all(&buf).map_err(|_| "VAULT_WRITE_FAILED")?;
                            buf.clear();
                        }
                        Ok(())
                    })?
                };
                let Some((kind, stream, h, n)) = r else { break };
                if streams.insert(stream, (kind, h.clone(), n)).is_some() {
                    return Err("VAULT_INTEGRITY_FAILED");
                }
                match kind {
                    KIND_BODY => out.write_all(&buf).map_err(|_| "VAULT_WRITE_FAILED")?,
                    KIND_ADS => {
                        let name = ads_meta.get((stream - 2) as usize).and_then(|a| a["name"].as_str()).ok_or("VAULT_INTEGRITY_FAILED")?.to_string();
                        ads_data.push((name, buf, h));
                    }
                    _ => {}
                }
            }
            // 실제로 꺼낸 흐름 전체(본문 길이·해시, ADS 개수·해시)가 인증된 매니페스트와 같은지
            check_streams(&meta, &streams)?;
            Ok((streams.get(&1).map(|b| b.1.clone()).unwrap_or_default(), ads_data))
        })();
        let (body_sha, ads_data) = match written {
            Ok(x) => x,
            Err(e) => return fail(e, out),
        };
        if out.sync_all().is_err() {
            return fail("VAULT_WRITE_FAILED", out);
        }
        // 4) 공개 전에 모든 ADS(Zone.Identifier 포함) 선기록
        for (name, data, sha) in &ads_data {
            if !valid_ads_name(name) || sha256_hex(data) != *sha {
                return fail("VAULT_INTEGRITY_FAILED", out);
            }
            let sp = PathBuf::from(format!("{}:{}", tmp.to_string_lossy(), name));
            let ok = OpenOptions::new().write(true).create_new(true).open(&sp).and_then(|mut a| {
                a.write_all(data)?;
                a.sync_all()
            });
            if ok.is_err() {
                return fail("ADS_WRITE_FAILED", out);
            }
        }
        match list_ads(&tmp) {
            Ok(now) if now.len() == ads_data.len() => {}
            _ => return fail("ADS_WRITE_FAILED", out),
        }
        // 5) 공개 직전 원본 DACL 적용·확인(실패하면 공개하지 않는다)
        if let Err(e) = apply_sddl(&out, &sddl) {
            return fail(e, out);
        }
        if let Err(e) = write_journal(&rjp, &key, &attempt, "publishing", &journal) {
            return fail(e, out);
        }
        // 6) 감시 1회 제외를 먼저 등록한 뒤 ReplaceIfExists = false 원자 공개
        let target_s = target.to_string_lossy().to_string();
        add_exclusion(&target_s, &tmp_fid, &body_sha);
        if let Err(e) = rename_by_handle(&out, &target) {
            remove_exclusion(&target_s, &tmp_fid);
            return fail(e, out);
        }
        drop(out);
        // 7) 공개 완료와 대상 FileId를 기록한 뒤 같은 핸들로 컨테이너 삭제
        journal["targetFileId"] = json!(tmp_fid);
        let _ = write_journal(&rjp, &key, &attempt, "published", &journal);
        let container_removed = delete_by_handle(&cf);
        drop(cf);
        if container_removed {
            let _ = fs::remove_file(&rjp);
        }
        Ok(json!({
            "ok": true, "restoredTo": target_s, "renamed": target.file_name().map(|n| n.to_string_lossy() != file_name).unwrap_or(false),
            "adsCount": ads_data.len(), "fileId": tmp_fid, "fullSha256": body_sha, "containerPending": !container_removed,
        }))
    }

    /// 비정상 종료 뒤 재시작 회수. 열쇠가 없거나 저널·컨테이너를 검증하지 못하면 아무것도 지우지 않고 보류한다.
    /// 순서: 저널 폴더 링크 검사 → 열쇠(없으면 남은 저널·컨테이너가 있을 때 VAULT_KEY_UNAVAILABLE) → 금고 배타 잠금
    /// (`quarantine.lock` + 진행 중 표식 소진 대기) → 작업 ID 형식 임시 저널만 정리 → 저널별 마무리.
    #[cfg(windows)]
    pub fn recover(&self) -> Value {
        match self.recover_inner() {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "error": e }),
        }
    }

    #[cfg(windows)]
    fn recover_inner(&self) -> R<Value> {
        let jdirs = [self.journal_dir(), self.restore_dir()];
        // 저널 폴더와 조상 전체가 링크·네트워크 경로가 아닌지(링크를 따라가지 않는다)
        self.check_dir(&self.q())?;
        for d in &jdirs {
            self.check_dir(d)?;
        }
        let key = match self.key(false) {
            Ok(k) => k,
            Err(e) => {
                // 열쇠가 없고 저널·컨테이너도 없으면 빈 금고. 남은 자료가 있으면(또는 확인하지 못하면) 보류
                if !self.key_path().exists() && !self.has_existing_data()? {
                    return Ok(json!({ "ok": true, "journals": [], "restores": [], "held": 0 }));
                }
                let mut held = 0;
                for d in &jdirs {
                    held += read_dir_opt(d)?.map_or(0, |v| v.len());
                }
                return Ok(json!({ "ok": false, "error": e, "held": held }));
            }
        };
        let _lock = self.lock_exclusive(RECOVER_LOCK_WAIT)?;
        // fsync 도중 남은 저널 임시 파일 정리: `<작업 ID>.json.tmp` 형식의 일반 파일만 지운다
        for d in &jdirs {
            for e in read_dir_opt(d)?.unwrap_or_default() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.strip_suffix(".json.tmp").is_some_and(is_job_id) && plain_entry(&e) {
                    let _ = fs::remove_file(e.path());
                }
            }
        }
        let mut report = Vec::new();
        for e in read_dir_opt(&self.journal_dir())?.unwrap_or_default() {
            let jp = e.path();
            if jp.extension().and_then(|x| x.to_str()) != Some("json") {
                continue;
            }
            let op = jp.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let (state, action) = match read_journal(&jp, &key) {
                Ok(j) => {
                    let st = j["state"].as_str().unwrap_or("").to_string();
                    let a = self.recover_quarantine(&j, &key);
                    if !a.starts_with("held") {
                        let _ = fs::remove_file(&jp);
                    }
                    (st, a)
                }
                Err(_) => (String::new(), "held-journal-unverifiable"),
            };
            report.push(json!({ "op": op, "state": state, "action": action }));
        }
        let mut restores = Vec::new();
        let mut removed = 0;
        for e in read_dir_opt(&self.restore_dir())?.unwrap_or_default() {
            let jp = e.path();
            if jp.extension().and_then(|x| x.to_str()) != Some("json") {
                continue;
            }
            let op = jp.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let (state, action) = match read_journal(&jp, &key) {
                Ok(j) => {
                    let st = j["state"].as_str().unwrap_or("").to_string();
                    let a = self.recover_restore(&j, &key);
                    if a == "tmp-removed" {
                        removed += 1;
                    }
                    if !a.starts_with("held") {
                        let _ = fs::remove_file(&jp);
                    }
                    (st, a)
                }
                Err(_) => (String::new(), "held-journal-unverifiable"),
            };
            restores.push(json!({ "op": op, "state": state, "action": action }));
        }
        Ok(json!({ "ok": true, "journals": report, "restores": restores, "restoreTmpRemoved": removed }))
    }

    /// 금고 배타 잠금. JS `withExclusiveLock`과 같은 형식(`{pid, token, at}`)으로 임시 파일을 하드 링크해
    /// `quarantine.lock`을 원자적으로 만들고(이미 있으면 죽은 PID의 잠금만 회수), 진행 중 격리·복원 표식이
    /// 모두 사라질 때까지 기다린다. `wait` 안에 못 잡으면 QUARANTINE_LOCKED(잡은 잠금은 놓는다).
    #[cfg(windows)]
    fn lock_exclusive(&self, wait: Duration) -> R<VaultLock> {
        let q = self.q();
        self.ensure_dir(&q)?;
        let lock = q.join("quarantine.lock");
        let pid = std::process::id();
        let token = crate::util::random_hex(12);
        let body = json!({ "pid": pid, "token": token, "at": now_ms() }).to_string();
        let started = Instant::now();
        loop {
            let tmp = q.join(format!("quarantine.lock.{pid}.{token}.tmp"));
            let wrote = OpenOptions::new().write(true).create_new(true).open(&tmp).and_then(|mut f| f.write_all(body.as_bytes()).and_then(|_| f.sync_all()));
            if wrote.is_err() {
                let _ = fs::remove_file(&tmp);
                return Err("VAULT_WRITE_FAILED");
            }
            let linked = fs::hard_link(&tmp, &lock);
            let _ = fs::remove_file(&tmp);
            match linked {
                Ok(()) => break,
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(_) => return Err("VAULT_WRITE_FAILED"),
            }
            if let Some(info) = read_small_json(&lock) {
                if info["pid"].as_u64().and_then(|p| u32::try_from(p).ok()).is_some_and(|p| !pid_alive(p)) {
                    remove_lock_if_same(&lock, info["token"].as_str().unwrap_or(""));
                    continue;
                }
            }
            if started.elapsed() > wait {
                return Err("QUARANTINE_LOCKED");
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let guard = VaultLock { path: lock, token };
        loop {
            if self.live_ops()? == 0 {
                return Ok(guard);
            }
            if started.elapsed() > wait {
                return Err("QUARANTINE_LOCKED");
            }
            std::thread::sleep(Duration::from_millis(25));
        }
    }

    /// 진행 중 격리·복원 표식 수. 없어진 표식은 끝난 것, 죽은 PID 표식은 회수, 판독 불가 표식은 진행 중으로 센다.
    #[cfg(windows)]
    fn live_ops(&self) -> R<usize> {
        let mut live = 0;
        for e in read_dir_opt(&self.q().join("quarantine.ops"))?.unwrap_or_default() {
            let p = e.path();
            match read_small_json(&p) {
                Some(info) if info["pid"].as_u64().and_then(|x| u32::try_from(x).ok()).is_some_and(|x| !pid_alive(x)) => match fs::remove_file(&p) {
                    Ok(()) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(_) => live += 1,
                },
                None if !p.exists() => {}
                _ => live += 1,
            }
        }
        Ok(live)
    }

    /// 격리 저널 하나를 마무리한다. "held…"를 돌려주면 저널을 남긴다.
    #[cfg(windows)]
    fn recover_quarantine(&self, j: &Value, key: &[u8]) -> &'static str {
        let (Some(member), Some(comp), Some(uuid)) = (j["member"].as_str(), j["compartment"].as_str(), j["uuid"].as_str()) else { return "held-journal-unverifiable" };
        let (Ok(fin), Ok(dir)) = (self.container_path(member, comp, uuid), self.dir(member, comp)) else { return "held-journal-unverifiable" };
        let tmp = dir.join(format!("{uuid}.synkq.tmp"));
        let orig_exists = j["originalPath"].as_str().map(|o| crate::pathsafe::entry_info(Path::new(o)).is_some()).unwrap_or(true);
        let expect = Expect { member, comp, id: uuid };
        let mut state = j["state"].as_str().unwrap_or("");
        match state {
            "opening" => {
                let _ = fs::remove_file(&tmp);
                return "tmp-removed";
            }
            "renaming" => {
                let _ = fs::remove_file(&tmp);
                if !fin.exists() {
                    return "rolled-back-original-kept";
                }
                let ok = open_read_deny_write(&fin).and_then(|mut f| verify_container(&mut f, key, Some(&expect))).is_ok();
                if ok {
                    state = "committed";
                } else if orig_exists {
                    // 원본이 남아 있으니 검증되지 않은 컨테이너만 거둔다
                    let _ = fs::remove_file(&fin);
                    return "rolled-back-original-kept";
                } else {
                    return "held-container-unverifiable";
                }
            }
            _ => {}
        }
        if state != "committed" {
            return "held-journal-unverifiable";
        }
        // 컨테이너를 먼저 복호화·검증하고, 인증된 원래 경로로만 원본을 찾는다
        let meta = match open_read_deny_write(&fin).and_then(|mut f| verify_container(&mut f, key, Some(&expect))) {
            Ok(m) => m,
            Err(_) => return "held-container-unverifiable",
        };
        let Some(orig) = meta["originalPath"].as_str() else { return "held-container-unverifiable" };
        let orig = match crate::pathsafe::check_root(orig) {
            Ok(p) => p,
            Err("FILE_MISSING_OR_REMOVED") => return "already-removed",
            Err(_) => return "original-kept",
        };
        // 처음부터 DELETE 권한을 포함한 하나의 핸들로 열어 검증하고 바로 그 핸들로 삭제한다
        let mut f = match open_original_for_delete(&orig) {
            Ok(f) => f,
            Err(Some(2)) | Err(Some(3)) => return "already-removed",
            // 다른 프로세스가 잠시 잠근 경우: 저널을 남겨 다음 회수에서 다시 시도한다
            Err(Some(32)) | Err(Some(33)) => return "held-original-locked",
            Err(_) => return "original-kept",
        };
        if !same_four(&mut f, &orig, &meta) {
            return "original-kept";
        }
        if delete_by_handle(&f) {
            "original-removed"
        } else {
            "original-kept"
        }
    }

    /// 복원 저널 하나를 마무리한다. 임시 파일은 FileId가 저널과 같을 때만 지운다.
    #[cfg(windows)]
    fn recover_restore(&self, j: &Value, key: &[u8]) -> &'static str {
        let state = j["state"].as_str().unwrap_or("");
        let tmp = PathBuf::from(j["tmp"].as_str().unwrap_or(""));
        let tmp_fid = j["tmpFileId"].as_str().unwrap_or("");
        let remove_owned_tmp = || -> Option<bool> {
            // Some(true) = 지움, Some(false) = 없음, None = 남의 파일이거나 열지 못함
            if crate::pathsafe::lexical_check(&tmp.to_string_lossy()).is_err() {
                return None;
            }
            match open_exclusive(&tmp) {
                Ok(f) => {
                    let mine = !tmp_fid.is_empty() && scanner::file_id(&f).is_some_and(|(x, _)| x == tmp_fid);
                    (mine && delete_by_handle(&f)).then_some(true)
                }
                Err("FILE_MISSING_OR_REMOVED") => Some(false),
                Err(_) => None,
            }
        };
        match state {
            "creating" => match remove_owned_tmp() {
                Some(false) => "nothing-to-do",
                _ => "held-tmp-unverified",
            },
            "writing" => match remove_owned_tmp() {
                Some(true) => "tmp-removed",
                Some(false) => "nothing-to-do",
                None => "held-tmp-unverified",
            },
            "publishing" | "published" => {
                let target = PathBuf::from(j["target"].as_str().unwrap_or(""));
                if state == "publishing" {
                    match remove_owned_tmp() {
                        Some(true) => return "tmp-removed",
                        None => return "held-tmp-unverified",
                        Some(false) => {}
                    }
                    // 임시 파일이 없으면 공개가 끝났는지 대상 FileId로 확인한다
                    if !target_is(&target, tmp_fid) {
                        return "nothing-to-do";
                    }
                } else if !target_is(&target, j["targetFileId"].as_str().unwrap_or("")) {
                    // 복원된 파일이 있고 기록한 targetFileId와 같은지 확인하지 못하면 컨테이너와 저널을 남긴다
                    return "held-target-unconfirmed";
                }
                let (Some(member), Some(comp), Some(id)) = (j["member"].as_str(), j["compartment"].as_str(), j["id"].as_str()) else { return "held-journal-unverifiable" };
                let Ok(cpath) = self.container_path(member, comp, id) else { return "held-journal-unverifiable" };
                match open_exclusive(&cpath) {
                    Ok(mut cf) => {
                        if verify_container(&mut cf, key, Some(&Expect { member, comp, id })).is_err() {
                            return "held-container-unverifiable";
                        }
                        if delete_by_handle(&cf) {
                            "restore-finalized"
                        } else {
                            "held-container-delete-failed"
                        }
                    }
                    Err("FILE_MISSING_OR_REMOVED") => "restore-finalized",
                    Err(_) => "held-container-delete-failed",
                }
            }
            _ => "held-journal-unverifiable",
        }
    }
}

/// 컨테이너를 링크를 따라가지 않는 공유 없는 핸들로 열어 검증한 뒤 그 핸들로 지운다.
#[cfg(windows)]
fn remove_container(p: &Path, key: &[u8], expect: &Expect) -> R<()> {
    let mut f = open_exclusive(p)?;
    verify_container(&mut f, key, Some(expect))?;
    if delete_by_handle(&f) {
        Ok(())
    } else {
        Err("ACCESS_UNAVAILABLE")
    }
}

#[cfg(not(windows))]
fn remove_container(p: &Path, key: &[u8], expect: &Expect) -> R<()> {
    let mut f = open_read_nofollow(p)?;
    verify_container(&mut f, key, Some(expect))?;
    drop(f);
    fs::remove_file(p).map_err(|_| "FILE_MISSING_OR_REMOVED")
}

/// 회수가 잡은 `quarantine.lock`. 놓을 때 본인 token이 적힌 잠금만 지운다(죽은 PID 잠금은 JS·Rust 모두 회수).
#[cfg(windows)]
struct VaultLock {
    path: PathBuf,
    token: String,
}

#[cfg(windows)]
impl Drop for VaultLock {
    fn drop(&mut self) {
        remove_lock_if_same(&self.path, &self.token);
    }
}

#[cfg(windows)]
fn remove_lock_if_same(path: &Path, token: &str) {
    if !token.is_empty() && read_small_json(path).is_some_and(|i| i["token"].as_str() == Some(token)) {
        let _ = fs::remove_file(path);
    }
}

/// 링크를 따라가지 않고 4 KiB 이하 JSON 파일을 읽는다(잠금·표식용). 읽지 못하면 None.
#[cfg(windows)]
fn read_small_json(path: &Path) -> Option<Value> {
    let mut raw = Vec::new();
    open_read_nofollow(path).ok()?.take(4097).read_to_end(&mut raw).ok()?;
    if raw.len() > 4096 {
        return None;
    }
    serde_json::from_slice(&raw).ok()
}

/// 공개된 복원 파일이 있고 그 FileId가 기록한 값과 같은지(링크를 따라가지 않는다).
#[cfg(windows)]
fn target_is(target: &Path, fid: &str) -> bool {
    if fid.is_empty() || crate::pathsafe::lexical_check(&target.to_string_lossy()).is_err() {
        return false;
    }
    open_read_nofollow(target).ok().and_then(|f| scanner::file_id(&f)).is_some_and(|(x, _)| x == fid)
}

/// 폴더 항목이 리파스 지점이 아닌 일반 파일인지(열거 정보 기준, 따라가지 않는다).
#[cfg(windows)]
fn plain_entry(e: &fs::DirEntry) -> bool {
    use std::os::windows::fs::MetadataExt;
    e.metadata().is_ok_and(|m| m.file_attributes() & (crate::pathsafe::FILE_ATTRIBUTE_REPARSE_POINT | crate::pathsafe::FILE_ATTRIBUTE_DIRECTORY) == 0)
}

/// 인증된 원래 경로·FileId·fullSha256·ADS 매니페스트 4중 일치(같은 핸들 기준).
#[cfg(windows)]
fn same_four(f: &mut File, orig: &Path, meta: &Value) -> bool {
    if norm_path(&orig.to_string_lossy()) != norm_path(meta["originalPath"].as_str().unwrap_or("")) {
        return false;
    }
    let Some((fid, _)) = scanner::file_id(f) else { return false };
    if fid != meta["fileId"].as_str().unwrap_or("") {
        return false;
    }
    match hash_handle(f) {
        Ok((h, _)) if h == meta["fullSha256"].as_str().unwrap_or("") => {}
        _ => return false,
    }
    let Ok(streams) = list_ads(orig) else { return false };
    let mut manifest = Vec::new();
    for (name, _) in streams {
        let Ok(mut a) = open_read_deny_write(Path::new(&format!("{}:{}", orig.to_string_lossy(), name))) else { return false };
        // 같은 파일의 스트림인지(경로가 바뀌어 다른 파일을 가리키지 않는지)
        if scanner::file_id(&a).map(|x| x.0) != Some(fid.clone()) {
            return false;
        }
        let Ok((h, n)) = hash_handle(&mut a) else { return false };
        manifest.push(json!({ "name": name, "size": n, "sha256": h }));
    }
    sha256_hex(crate::jcs::canonical(&json!(manifest)).as_bytes()) == meta["adsManifestSha256"].as_str().unwrap_or("")
}

struct HashWriter<'a>(&'a mut Sha256);
impl Write for HashWriter<'_> {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0.update(b);
        Ok(b.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aad_binds_stream_kind() {
        let s = Sealer::new(&[7u8; 32], [1u8; 16]);
        let ct = s.seal(KIND_ADS, 2, 0, true, b"data").unwrap();
        assert!(s.open(KIND_ADS, 2, 0, true, &ct).is_ok());
        assert!(s.open(KIND_BODY, 2, 0, true, &ct).is_err());
        assert!(kind_matches(KIND_META, 0) && kind_matches(KIND_BODY, 1) && kind_matches(KIND_ADS, 2) && kind_matches(KIND_ADS, 9));
        assert!(!kind_matches(KIND_BODY, 0) && !kind_matches(KIND_ADS, 1) && !kind_matches(KIND_META, 2) && !kind_matches(KIND_BODY, 3));
    }

    #[test]
    fn journal_is_sealed_and_bound_to_op_id() {
        let d = std::env::temp_dir().join(format!("shield-core-jr-{}", crate::util::random_hex(8)));
        fs::create_dir_all(&d).unwrap();
        let key = [9u8; 32];
        let op = uuid_v4();
        let p = d.join(format!("{op}.json"));
        let payload = json!({ "originalPath": "C:\\Users\\x\\secret-name.exe", "member": "memberhash1", "fileId": "abc-123", "fullSha256": "f00d" });
        write_journal(&p, &key, &op, "committed", &payload).unwrap();
        let raw = fs::read_to_string(&p).unwrap();
        for leak in ["secret-name", "memberhash1", "abc-123", "f00d", "originalPath"] {
            assert!(!raw.contains(leak), "journal leaks {leak}: {raw}");
        }
        let plain: Value = serde_json::from_str(&raw).unwrap();
        let mut keys: Vec<&String> = plain.as_object().unwrap().keys().collect();
        keys.sort();
        assert_eq!(keys, vec!["nonce", "op", "sealed", "state", "v"]);
        let back = read_journal(&p, &key).unwrap();
        assert_eq!(back["originalPath"], payload["originalPath"]);
        assert_eq!(back["state"], "committed");
        assert!(read_journal(&p, &[8u8; 32]).is_err());
        // 다른 작업 ID 이름으로 옮기면 거부
        let q = d.join(format!("{}.json", uuid_v4()));
        fs::copy(&p, &q).unwrap();
        assert!(read_journal(&q, &key).is_err());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn job_id_format_is_strict() {
        assert!(is_job_id(&uuid_v4()));
        for bad in ["dead", "", "00000000-0000-4000-8000-00000000000", "00000000-0000-4000-8000-0000000000000", "00000000_0000-4000-8000-000000000000", "ABCDEF00-0000-4000-8000-000000000000", "../../00-0000-4000-8000-000000000000"] {
            assert!(!is_job_id(bad), "{bad}");
        }
    }

    #[test]
    fn crash_hook_is_test_only_feature() {
        // cargo test에서는 cfg(test)로 켜진다
        assert!(crash_hook(&json!({ "testCrashAt": "committed" }), "committed"));
        assert!(!crash_hook(&json!({}), "committed"));
        // 배포 빌드가 켜지 않도록 기본 기능에 test-hooks가 들어가면 안 된다
        let manifest = include_str!("../Cargo.toml");
        assert!(manifest.contains("test-hooks = []"));
        assert!(!manifest.lines().any(|l| l.trim_start().starts_with("default") && l.contains("test-hooks")), "test-hooks must not be a default feature");
    }

    #[cfg(windows)]
    mod win {
        use super::*;

        struct T {
            dir: PathBuf,
            vault: Vault,
        }

        impl Drop for T {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.dir);
            }
        }

        fn setup() -> T {
            let dir = std::env::temp_dir().join(format!("shield-core-vault-{}", crate::util::random_hex(8)));
            fs::create_dir_all(dir.join("files")).unwrap();
            fs::create_dir_all(dir.join("v")).unwrap();
            let vault = Vault::new(&dir.join("v").to_string_lossy()).unwrap();
            T { dir, vault }
        }

        fn file(t: &T, name: &str, body: &[u8], zone: Option<&str>) -> PathBuf {
            let p = t.dir.join("files").join(name);
            fs::write(&p, body).unwrap();
            if let Some(z) = zone {
                fs::write(format!("{}:Zone.Identifier", p.to_string_lossy()), z).unwrap();
            }
            p
        }

        fn q(t: &T, p: &Path, extra: Value) -> Value {
            let mut r = json!({ "member": "m1", "compartment": "c1", "path": p.to_string_lossy(), "backoffMs": [] });
            for (k, v) in extra.as_object().unwrap() {
                r[k] = v.clone();
            }
            t.vault.quarantine(&r)
        }

        fn files_in(d: &Path) -> Vec<String> {
            fs::read_dir(d).map(|rd| rd.flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect()).unwrap_or_default()
        }

        #[test]
        fn quarantine_list_restore_roundtrip_with_ads() {
            let t = setup();
            let p = file(&t, "a.txt", b"hello vault", Some("[ZoneTransfer]\r\nZoneId=3\r\n"));
            let r = q(&t, &p, json!({}));
            assert_eq!(r["ok"], true, "{r}");
            assert_eq!(r["adsCount"], 1);
            assert!(!p.exists());
            assert!(files_in(&t.vault.journal_dir()).is_empty());
            let id = r["id"].as_str().unwrap().to_string();
            let l = t.vault.list("m1", "c1");
            assert_eq!(l["items"][0]["name"], "a.txt", "{l}");
            assert_eq!(l["items"][0]["id"], id.as_str());
            // 다른 칸으로 옮겨진 컨테이너는 인증된 칸과 맞지 않아 보이지 않는다
            assert_eq!(t.vault.list("m1", "c2")["items"].as_array().unwrap().len(), 0);
            let r = t.vault.restore(&json!({ "member": "m1", "compartment": "c1", "id": id }));
            assert_eq!(r["ok"], true, "{r}");
            assert_eq!(r["adsCount"], 1);
            assert_eq!(fs::read(&p).unwrap(), b"hello vault");
            assert_eq!(fs::read_to_string(format!("{}:Zone.Identifier", p.to_string_lossy())).unwrap(), "[ZoneTransfer]\r\nZoneId=3\r\n");
            assert!(!t.vault.container_path("m1", "c1", &id).unwrap().exists());
            assert!(files_in(&t.vault.restore_dir()).is_empty());
            // 공개 전 임시 파일이 남지 않는다
            assert!(files_in(&t.dir.join("files")).iter().all(|n| !n.starts_with(".synk-restore-")));
            let f = File::open(&p).unwrap();
            assert!(dacl_sddl(&f).is_some());
            // 복원 직후 감시 1회 제외가 등록되어 있다
            assert!(take_exclusion(&p.to_string_lossy(), r["fileId"].as_str().unwrap(), r["fullSha256"].as_str().unwrap()));
        }

        #[test]
        fn container_moved_to_other_compartment_is_rejected() {
            let t = setup();
            let p = file(&t, "b.txt", b"bbb", None);
            let r = q(&t, &p, json!({}));
            let id = r["id"].as_str().unwrap().to_string();
            let from = t.vault.container_path("m1", "c1", &id).unwrap();
            let to_dir = t.vault.dir("m1", "c2").unwrap();
            fs::create_dir_all(&to_dir).unwrap();
            fs::rename(&from, to_dir.join(format!("{id}.synkq"))).unwrap();
            let l = t.vault.list("m1", "c2");
            assert_eq!(l["items"][0]["error"], "VAULT_INTEGRITY_FAILED", "{l}");
            let r = t.vault.restore(&json!({ "member": "m1", "compartment": "c2", "id": id }));
            assert_eq!(r["error"], "VAULT_INTEGRITY_FAILED");
            assert!(!p.exists());
        }

        #[test]
        fn tampered_stream_kind_fails_verification() {
            let t = setup();
            let p = file(&t, "c.txt", b"ccc", None);
            let id = q(&t, &p, json!({}))["id"].as_str().unwrap().to_string();
            let cp = t.vault.container_path("m1", "c1", &id).unwrap();
            let mut b = fs::read(&cp).unwrap();
            assert_eq!(b[HEADER_LEN], KIND_BODY);
            b[HEADER_LEN] = KIND_ADS;
            fs::write(&cp, &b).unwrap();
            assert_eq!(t.vault.list("m1", "c1")["items"][0]["error"], "VAULT_INTEGRITY_FAILED");
        }

        #[test]
        fn vault_contents_and_key_file_cannot_be_quarantined() {
            let t = setup();
            let p = file(&t, "d.txt", b"ddd", None);
            assert_eq!(q(&t, &p, json!({}))["ok"], true);
            let kp = t.vault.key_path();
            assert!(kp.exists());
            assert_eq!(q(&t, &kp, json!({}))["error"], "UNSAFE_PATH");
            let inner = t.vault.root.join("x.exe");
            fs::write(&inner, b"MZ").unwrap();
            assert_eq!(q(&t, &inner, json!({}))["error"], "UNSAFE_PATH");
            // 금고 밖 하드 링크로 열쇠 파일을 가리켜도 FileId로 거부
            let link = t.dir.join("files").join("k.bin");
            fs::hard_link(&kp, &link).unwrap();
            assert_eq!(q(&t, &link, json!({ "ackHardLink": true }))["error"], "UNSAFE_PATH");
            assert!(kp.exists());
        }

        #[test]
        fn missing_key_with_existing_data_is_protected() {
            let t = setup();
            let p = file(&t, "e.txt", b"eee", None);
            assert_eq!(q(&t, &p, json!({}))["ok"], true);
            fs::remove_file(t.vault.key_path()).unwrap();
            assert_eq!(t.vault.list("m1", "c1")["error"], "VAULT_KEY_UNAVAILABLE");
            let p2 = file(&t, "f.txt", b"fff", None);
            assert_eq!(q(&t, &p2, json!({}))["error"], "VAULT_KEY_UNAVAILABLE");
            assert!(!t.vault.key_path().exists(), "must not mint a new key over existing containers");
            assert!(p2.exists());
            // 빈 금고는 빈 목록
            let t2 = setup();
            assert_eq!(t2.vault.list("m1", "c1")["ok"], true);
        }

        #[test]
        fn crash_after_commit_is_finished_by_recover() {
            let t = setup();
            let p = file(&t, "g.txt", b"ggg", Some("zone"));
            let r = q(&t, &p, json!({ "testCrashAt": "committed" }));
            assert_eq!(r["error"], "TEST_CRASH");
            assert!(p.exists());
            let js = files_in(&t.vault.journal_dir());
            assert_eq!(js.len(), 1);
            let raw = fs::read_to_string(t.vault.journal_dir().join(&js[0])).unwrap();
            assert!(!raw.contains("g.txt") && !raw.contains("originalPath") && !raw.contains("member"), "{raw}");
            // fsync 중 남은 임시 저널(작업 ID 형식)만 회수 때 지우고, 형식이 다른 파일은 남긴다
            fs::write(t.vault.journal_dir().join(format!("{}.json.tmp", uuid_v4())), b"{}").unwrap();
            fs::create_dir_all(t.vault.restore_dir()).unwrap();
            fs::write(t.vault.restore_dir().join(format!("{}.json.tmp", uuid_v4())), b"{}").unwrap();
            fs::write(t.vault.restore_dir().join("notes.json.tmp"), b"{}").unwrap();
            let rc = t.vault.recover();
            assert_eq!(rc["ok"], true, "{rc}");
            assert_eq!(rc["journals"][0]["action"], "original-removed", "{rc}");
            assert!(!p.exists());
            assert!(files_in(&t.vault.journal_dir()).is_empty());
            assert_eq!(files_in(&t.vault.restore_dir()), vec!["notes.json.tmp".to_string()]);
            // 회수가 잡은 금고 잠금은 끝나면 놓는다
            assert!(!t.vault.q().join("quarantine.lock").exists());
            assert_eq!(t.vault.list("m1", "c1")["items"].as_array().unwrap().len(), 1);
        }

        #[test]
        fn crash_while_renaming_keeps_original() {
            let t = setup();
            let p = file(&t, "h.txt", b"hhh", None);
            assert_eq!(q(&t, &p, json!({ "testCrashAt": "renaming" }))["error"], "TEST_CRASH");
            let rc = t.vault.recover();
            assert_eq!(rc["journals"][0]["action"], "rolled-back-original-kept", "{rc}");
            assert!(p.exists());
            assert!(files_in(&t.vault.dir("m1", "c1").unwrap()).is_empty());
        }

        #[test]
        fn recover_holds_when_key_or_journal_unusable() {
            let t = setup();
            let p = file(&t, "i.txt", b"iii", None);
            assert_eq!(q(&t, &p, json!({ "testCrashAt": "committed" }))["error"], "TEST_CRASH");
            // 알아볼 수 없는 저널은 지우지 않는다
            let junk = t.vault.journal_dir().join(format!("{}.json", uuid_v4()));
            fs::write(&junk, b"not json").unwrap();
            let key = fs::read(t.vault.key_path()).unwrap();
            fs::remove_file(t.vault.key_path()).unwrap();
            let rc = t.vault.recover();
            assert_eq!(rc["ok"], false);
            assert_eq!(rc["error"], "VAULT_KEY_UNAVAILABLE");
            assert_eq!(files_in(&t.vault.journal_dir()).len(), 2);
            assert!(p.exists());
            fs::write(t.vault.key_path(), key).unwrap();
            let rc = t.vault.recover();
            assert!(rc["journals"].as_array().unwrap().iter().any(|j| j["action"] == "held-journal-unverifiable"), "{rc}");
            assert!(junk.exists());
            assert!(!p.exists());
        }

        #[test]
        fn restore_journal_removes_only_owned_tmp() {
            let t = setup();
            let p = file(&t, "j.txt", b"jjj", None);
            assert_eq!(q(&t, &p, json!({}))["ok"], true);
            let key = t.vault.key(false).unwrap();
            fs::create_dir_all(t.vault.restore_dir()).unwrap();
            let mk = |name: &str, fid: &str| {
                let tmp = t.dir.join("files").join(name);
                fs::write(&tmp, b"partial").unwrap();
                let op = uuid_v4();
                let real = scanner::file_id(&File::open(&tmp).unwrap()).unwrap().0;
                let j = json!({ "id": "x", "member": "m1", "compartment": "c1", "tmp": tmp.to_string_lossy(), "target": t.dir.join("files").join("j2.txt").to_string_lossy(), "tmpFileId": if fid.is_empty() { real } else { fid.to_string() } });
                write_journal(&t.vault.restore_dir().join(format!("{op}.json")), &key, &op, "writing", &j).unwrap();
                tmp
            };
            let mine = mk(".synk-restore-a.tmp", "");
            let other = mk(".synk-restore-b.tmp", "0000-ffff");
            let rc = t.vault.recover();
            assert_eq!(rc["restoreTmpRemoved"], 1, "{rc}");
            assert!(!mine.exists());
            assert!(other.exists(), "a file whose FileId differs must not be deleted");
        }

        #[test]
        fn unsafe_vault_roots_are_rejected() {
            assert_eq!(Vault::new(r"\\server\share\vault").err(), Some("UNSAFE_PATH"));
            assert!(Vault::new("relative\\vault").is_err());
            let r = crate::ops::dispatch("vault-list", &json!({ "vaultRoot": r"\\server\share\v", "member": "m1", "compartment": "c1" })).unwrap();
            assert_eq!(r["error"], "UNSAFE_PATH");
        }

        /// 살아 있지 않은 PID(Windows PID는 4의 배수이고 이 값까지 쓰이지 않는다).
        fn dead_pid() -> u32 {
            let pid = 0x7FFF_FFF0;
            assert!(!pid_alive(pid));
            pid
        }

        /// 자식 프로세스 없이 `link` 폴더를 `target`을 가리키는 정션으로 만든다(FSCTL_SET_REPARSE_POINT).
        fn make_junction(link: &Path, target: &Path) {
            use std::os::windows::fs::OpenOptionsExt;
            use std::os::windows::io::AsRawHandle;
            use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT};
            use windows_sys::Win32::System::IO::DeviceIoControl;
            const FSCTL_SET_REPARSE_POINT: u32 = 0x0009_00A4;
            fs::create_dir_all(link).unwrap();
            let sub: Vec<u16> = format!(r"\??\{}", target.to_string_lossy()).encode_utf16().collect();
            let print: Vec<u16> = target.to_string_lossy().encode_utf16().collect();
            let mut names = sub.clone();
            names.push(0);
            names.extend_from_slice(&print);
            names.push(0);
            let mut b: Vec<u8> = Vec::new();
            b.extend_from_slice(&crate::pathsafe::IO_REPARSE_TAG_MOUNT_POINT.to_le_bytes());
            b.extend_from_slice(&((8 + names.len() * 2) as u16).to_le_bytes());
            b.extend_from_slice(&0u16.to_le_bytes());
            for v in [0, sub.len() * 2, (sub.len() + 1) * 2, print.len() * 2] {
                b.extend_from_slice(&(v as u16).to_le_bytes());
            }
            for w in &names {
                b.extend_from_slice(&w.to_le_bytes());
            }
            let d = OpenOptions::new().write(true).custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT).open(link).unwrap();
            let mut ret = 0u32;
            let ok = unsafe { DeviceIoControl(d.as_raw_handle() as _, FSCTL_SET_REPARSE_POINT, b.as_ptr() as _, b.len() as u32, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) };
            assert_ne!(ok, 0, "FSCTL_SET_REPARSE_POINT failed: {:?}", std::io::Error::last_os_error());
        }

        #[test]
        fn delete_verifies_container_identity_before_removing() {
            let t = setup();
            let p = file(&t, "del.txt", b"del", None);
            let id = q(&t, &p, json!({}))["id"].as_str().unwrap().to_string();
            let cp = t.vault.container_path("m1", "c1", &id).unwrap();
            // 다른 칸으로 옮긴 컨테이너는 인증된 칸과 맞지 않아 지우지 않는다
            let moved = t.vault.container_path("m1", "c2", &id).unwrap();
            fs::create_dir_all(moved.parent().unwrap()).unwrap();
            fs::copy(&cp, &moved).unwrap();
            assert_eq!(t.vault.delete("m1", "c2", &id)["error"], "VAULT_INTEGRITY_FAILED");
            assert!(moved.exists());
            // 다른 ID 이름으로 바꾼 컨테이너도 거부
            let renamed = t.vault.container_path("m1", "c1", &uuid_v4()).unwrap();
            fs::copy(&cp, &renamed).unwrap();
            let rid = renamed.file_stem().unwrap().to_string_lossy().to_string();
            assert_eq!(t.vault.delete("m1", "c1", &rid)["error"], "VAULT_INTEGRITY_FAILED");
            assert!(renamed.exists());
            // 폴더(리파스·폴더 항목)는 일반 파일이 아니므로 열지 않는다
            let dir_id = uuid_v4();
            fs::create_dir_all(t.vault.container_path("m1", "c1", &dir_id).unwrap()).unwrap();
            assert_eq!(t.vault.delete("m1", "c1", &dir_id)["ok"], false);
            assert!(t.vault.container_path("m1", "c1", &dir_id).unwrap().is_dir());
            // 열쇠가 없으면 검증할 수 없으므로 지우지 않는다
            let key = fs::read(t.vault.key_path()).unwrap();
            fs::remove_file(t.vault.key_path()).unwrap();
            assert_eq!(t.vault.delete("m1", "c1", &id)["error"], "VAULT_KEY_UNAVAILABLE");
            assert!(cp.exists());
            fs::write(t.vault.key_path(), key).unwrap();
            assert_eq!(t.vault.delete("m1", "c1", &id)["ok"], true);
            assert!(!cp.exists());
        }

        #[test]
        fn enumeration_errors_are_not_reported_as_empty() {
            assert!(read_dir_opt(&std::env::temp_dir().join(format!("synk-missing-{}", crate::util::random_hex(8))).join("x")).unwrap().is_none());
            let t = setup();
            let p = file(&t, "en.txt", b"en", None);
            assert!(read_dir_opt(&p).is_err(), "a file is not an empty folder");
            assert_eq!(q(&t, &p, json!({ "compartment": "c2" }))["ok"], true);
            // 칸 폴더 자리에 열거할 수 없는 항목이 있으면 빈 목록이 아니라 실패
            fs::write(t.vault.dir("m1", "c1").unwrap(), b"x").unwrap();
            assert_eq!(t.vault.list("m1", "c1")["error"], "ACCESS_UNAVAILABLE");
            // 열쇠가 없을 때 기존 자료 여부를 확인하지 못하면 새 열쇠를 만들지 않는다
            let t2 = setup();
            fs::create_dir_all(t2.vault.q()).unwrap();
            fs::write(t2.vault.journal_dir(), b"not a dir").unwrap();
            let p2 = file(&t2, "en2.txt", b"en2", None);
            assert_eq!(q(&t2, &p2, json!({}))["error"], "ACCESS_UNAVAILABLE");
            assert!(!t2.vault.key_path().exists());
            assert!(p2.exists());
            assert_eq!(t2.vault.has_existing_data(), Err("ACCESS_UNAVAILABLE"));
        }

        #[test]
        fn recover_without_key_reports_existing_containers() {
            let t = setup();
            let p = file(&t, "rk.txt", b"rk", None);
            let id = q(&t, &p, json!({}))["id"].as_str().unwrap().to_string();
            assert!(files_in(&t.vault.journal_dir()).is_empty());
            fs::remove_file(t.vault.key_path()).unwrap();
            let rc = t.vault.recover();
            assert_eq!(rc["ok"], false, "{rc}");
            assert_eq!(rc["error"], "VAULT_KEY_UNAVAILABLE");
            assert!(t.vault.container_path("m1", "c1", &id).unwrap().exists());
            // 아무 자료도 없는 금고는 정상
            assert_eq!(setup().vault.recover()["ok"], true);
        }

        #[test]
        fn recover_takes_vault_lock_and_waits_for_live_ops() {
            let t = setup();
            let p = file(&t, "lk.txt", b"lk", None);
            assert_eq!(q(&t, &p, json!({ "testCrashAt": "committed" }))["error"], "TEST_CRASH");
            let lock = t.vault.q().join("quarantine.lock");
            // 살아 있는 프로세스의 잠금이 있으면 아무것도 하지 않는다
            fs::write(&lock, json!({ "pid": std::process::id(), "token": "other", "at": 0 }).to_string()).unwrap();
            assert_eq!(t.vault.recover()["error"], "QUARANTINE_LOCKED");
            assert!(p.exists());
            assert!(lock.exists(), "must not remove someone else's lock");
            // 죽은 PID의 잠금은 회수한다
            fs::write(&lock, json!({ "pid": dead_pid(), "token": "dead", "at": 0 }).to_string()).unwrap();
            // 진행 중 표식(살아 있는 PID)이 있으면 기다리다 QUARANTINE_LOCKED, 잠금은 놓는다
            let ops = t.vault.q().join("quarantine.ops");
            fs::create_dir_all(&ops).unwrap();
            let live = ops.join("live.op");
            fs::write(&live, json!({ "pid": std::process::id() }).to_string()).unwrap();
            assert_eq!(t.vault.recover()["error"], "QUARANTINE_LOCKED");
            assert!(!lock.exists());
            assert!(p.exists());
            // 죽은 PID 표식만 남으면 회수하고 진행한다
            fs::write(&live, json!({ "pid": dead_pid() }).to_string()).unwrap();
            let rc = t.vault.recover();
            assert_eq!(rc["journals"][0]["action"], "original-removed", "{rc}");
            assert!(!live.exists());
            assert!(!lock.exists());
            assert!(!p.exists());
        }

        #[test]
        fn recover_rejects_linked_journal_dir_and_holds_odd_entries() {
            let t = setup();
            let p = file(&t, "jl.txt", b"jl", None);
            assert_eq!(q(&t, &p, json!({ "testCrashAt": "committed" }))["error"], "TEST_CRASH");
            // 저널 이름 자리에 폴더가 있으면 읽지 않고 보류
            let odd = t.vault.journal_dir().join(format!("{}.json", uuid_v4()));
            fs::create_dir_all(&odd).unwrap();
            // 정션으로 바꿔친 복원 저널 폴더는 따라가지 않고 거부
            let elsewhere = t.dir.join("elsewhere");
            fs::create_dir_all(&elsewhere).unwrap();
            let bait = elsewhere.join(format!("{}.json.tmp", uuid_v4()));
            fs::write(&bait, b"{}").unwrap();
            make_junction(&t.vault.restore_dir(), &elsewhere);
            assert!(crate::pathsafe::entry_info(&t.vault.restore_dir()).is_some_and(|i| i.reparse_tag == crate::pathsafe::IO_REPARSE_TAG_MOUNT_POINT));
            assert_eq!(t.vault.recover()["error"], "UNSAFE_PATH");
            assert!(bait.exists());
            assert!(p.exists());
            fs::remove_dir(t.vault.restore_dir()).unwrap();
            let rc = t.vault.recover();
            assert!(rc["journals"].as_array().unwrap().iter().any(|j| j["action"] == "held-journal-unverifiable"), "{rc}");
            assert!(odd.is_dir());
            assert!(!p.exists());
        }

        #[test]
        fn recover_holds_committed_journal_while_original_is_locked() {
            let t = setup();
            let p = file(&t, "ol.txt", b"ol", None);
            assert_eq!(q(&t, &p, json!({ "testCrashAt": "committed" }))["error"], "TEST_CRASH");
            {
                use std::os::windows::fs::OpenOptionsExt;
                let _busy = OpenOptions::new().read(true).share_mode(0).open(&p).unwrap();
                let rc = t.vault.recover();
                assert_eq!(rc["journals"][0]["action"], "held-original-locked", "{rc}");
                assert_eq!(files_in(&t.vault.journal_dir()).len(), 1, "retryable: journal must stay");
            }
            let rc = t.vault.recover();
            assert_eq!(rc["journals"][0]["action"], "original-removed", "{rc}");
            assert!(!p.exists());
            assert!(files_in(&t.vault.journal_dir()).is_empty());
        }

        #[test]
        fn published_restore_journal_needs_confirmed_target() {
            let t = setup();
            let p = file(&t, "pb.txt", b"pb", None);
            let id = q(&t, &p, json!({}))["id"].as_str().unwrap().to_string();
            let cp = t.vault.container_path("m1", "c1", &id).unwrap();
            let key = t.vault.key(false).unwrap();
            fs::create_dir_all(t.vault.restore_dir()).unwrap();
            let target = t.dir.join("files").join("pb-restored.txt");
            fs::write(&target, b"pb").unwrap();
            let real = scanner::file_id(&File::open(&target).unwrap()).unwrap().0;
            let op = uuid_v4();
            let jp = t.vault.restore_dir().join(format!("{op}.json"));
            let mk = |fid: &str| {
                let j = json!({ "id": id, "member": "m1", "compartment": "c1", "tmp": t.dir.join("files").join(".synk-restore-x.tmp").to_string_lossy(),
                    "target": target.to_string_lossy(), "tmpFileId": fid, "targetFileId": fid });
                write_journal(&jp, &key, &op, "published", &j).unwrap();
            };
            // 대상 FileId가 다르면 컨테이너와 저널을 남긴다
            mk("0000-ffff");
            assert_eq!(t.vault.recover()["restores"][0]["action"], "held-target-unconfirmed");
            assert!(cp.exists() && jp.exists());
            // 대상 파일이 없어도 남긴다
            mk(&real);
            fs::rename(&target, t.dir.join("files").join("moved.txt")).unwrap();
            assert_eq!(t.vault.recover()["restores"][0]["action"], "held-target-unconfirmed");
            assert!(cp.exists() && jp.exists());
            // 확인되면 컨테이너를 지우고 저널을 닫는다
            fs::rename(t.dir.join("files").join("moved.txt"), &target).unwrap();
            assert_eq!(t.vault.recover()["restores"][0]["action"], "restore-finalized");
            assert!(!cp.exists() && !jp.exists());
        }

        #[test]
        fn unconfirmable_key_file_id_aborts_quarantine() {
            use std::os::windows::fs::OpenOptionsExt;
            let t = setup();
            let p = file(&t, "kf.txt", b"kf", None);
            assert_eq!(q(&t, &p, json!({}))["ok"], true);
            let fid = scanner::file_id(&File::open(t.vault.key_path()).unwrap()).unwrap().0;
            assert_eq!(t.vault.guard_not_key_file(&fid), Err("UNSAFE_PATH"));
            assert_eq!(t.vault.guard_not_key_file("0000-ffff"), Ok(()));
            let _busy = OpenOptions::new().read(true).share_mode(0).open(t.vault.key_path()).unwrap();
            assert_eq!(t.vault.guard_not_key_file("0000-ffff"), Err("ACCESS_UNAVAILABLE"));
        }

        #[test]
        fn list_ads_on_plain_file_is_empty_ok() {
            let t = setup();
            let p = file(&t, "k.txt", b"k", None);
            assert_eq!(list_ads(&p).unwrap(), vec![]);
            let p = file(&t, "l.txt", b"l", Some("z"));
            assert_eq!(list_ads(&p).unwrap(), vec![("Zone.Identifier".to_string(), 1)]);
        }
    }
}
