//! 게이트웨이·클립보드 공용 가림 엔진.
//! - 탐지: 9종 패리티(anonymize) → 신규 체크섬 규칙 → 비밀키 20종 순서, 앞이 잡은 자리와 겹치면 뒤를 버린다.
//!   여러 조각(segments)은 한 번에 이어 찾아, 앞 조각에서 잡은 이름이 뒤 조각에 꾸밈말 없이 다시 나와도 잡는다.
//! - 센티넬: `⟪PII_<nonce>:종류:번호⟫`. 호출마다 새 넌스. 입력에 이미 있는 활성 넌스 센티넬은 보존하고,
//!   모르는 `⟪PII` 리터럴은 `\u{E000}PII`로, 입력에 원래 있던 `\u{E000}`은 `\u{E000}\u{E000}`로 바꿔 내보낸다.
//!   치환은 자리(바이트 위치) 기반이라 입력에 미리 넣어 둔 `\u{E000}`·`\u{E001}`로 보존 센티넬 차례를 흔들 수 없다.
//! - 대응표: 네이티브 RAM 전용, `Zeroizing<String>` 값. 게이트웨이 풀과 클립보드 풀((memberHash, compartmentId)별)을 물리 분리.
//!   만료는 접근할 때뿐 아니라 백그라운드 만료 청소 스레드(네트워크 API 없음)가 1초마다 지운다.
//! - strict: mask 호출마다 `callId`를 돌려주고, 복원은 그 호출에 묶인다(같은 handle의 다른 문서와 섞이지 않는다).
use crate::anonymize;
use crate::checksum;
use crate::secrets;
use regex::Regex;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use zeroize::Zeroizing;

pub const ESC: char = '\u{E000}';
pub const KEEP: char = '\u{E001}';
pub const CLIPBOARD_TTL: Duration = Duration::from_secs(15 * 60);
pub const EXTEND_WINDOW: Duration = Duration::from_secs(2 * 60);
pub const GATEWAY_TTL: Duration = Duration::from_secs(15 * 60);
const SWEEP_EVERY: Duration = Duration::from_secs(1);
const MAX_TEXT_BYTES: usize = 1_048_576;
const FAIL: &str = "EGRESS_UNMASK_FAILED";

#[derive(Debug, Clone)]
pub struct Found {
    pub kind: &'static str,
    pub start: usize,
    pub end: usize,
    /// 같은 값 판정 키. 원문이 아니라 `종류\u{1}정규화값`의 SHA-256 16진(원문을 키로 들고 다니지 않는다).
    pub key: String,
}

fn hash_key(material: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(material.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn label(kind: &str) -> &'static str {
    match kind {
        "frn" => "외국인번호",
        "corpno" => "법인번호",
        "card" => "카드",
        "secret" => "비밀키",
        k => anonymize::label_of(k),
    }
}

/// 마스터 3-2절·4-2절 민감도 꼬리표.
pub fn sensitivity(kind: &str) -> &'static str {
    match kind {
        "rrn" | "frn" => "sensitive_raw",
        "account" | "card" | "secret" => "always_mask",
        _ => "pii",
    }
}

/// 글 하나에서 가릴 자리를 찾는다. 정규식 엔진 오류가 나면 Err(닫힌 실패).
pub fn detect(text: &str) -> Result<Vec<Found>, &'static str> {
    let mut v = detect_many(&[text])?;
    Ok(v.pop().unwrap_or_default())
}

/// 여러 조각에서 한 번에 찾는다. 9종 규칙은 조각을 SEP로 이어 한 번 돌려(앞 조각의 이름을 뒤 조각에서도 찾는다)
/// 원래 좌표로 되돌린 뒤 조각별로 나눈다. 체크섬·비밀키 규칙은 조각별로 돈다.
pub fn detect_many(texts: &[&str]) -> Result<Vec<Vec<Found>>, &'static str> {
    let d = anonymize::detect_parts(texts);
    if d.engine_error {
        return Err("EGRESS_GUARD_DOWN");
    }
    let mut bases = Vec::with_capacity(texts.len());
    let mut b = 0usize;
    for t in texts {
        bases.push(b);
        b += t.len() + anonymize::SEP.len();
    }
    let mut out: Vec<Vec<Found>> = vec![Vec::new(); texts.len()];
    for s in &d.spans {
        let (os, oe) = d.to_original(s.start, s.end);
        let e = &d.entities[s.ent];
        for (i, t) in texts.iter().enumerate() {
            let (bs, be) = (bases[i], bases[i] + t.len());
            let (cs, ce) = (os.max(bs), oe.min(be));
            if cs >= ce {
                continue;
            }
            let (ls, le) = (cs - bs, ce - bs);
            if !t.is_char_boundary(ls) || !t.is_char_boundary(le) {
                // 좌표가 어긋나면 가림을 믿을 수 없다(닫힌 실패).
                return Err("EGRESS_GUARD_DOWN");
            }
            let mut kind = e.kind;
            if kind == "rrn" {
                let dg = checksum::digits_of(&t[ls..le]);
                if dg.len() == 13 {
                    if matches!(dg[6], 5..=8) && checksum::birth_gender_ok(&dg) {
                        kind = "frn";
                    } else if !checksum::birth_gender_ok(&dg) && checksum::corpno(&dg) {
                        kind = "corpno";
                    }
                }
            }
            let material = Zeroizing::new(format!("{}\u{1}{}", e.kind, e.key.as_str()));
            out[i].push(Found { kind, start: ls, end: le, key: hash_key(&material) });
        }
    }
    let overlaps = |v: &Vec<Found>, s: usize, e: usize| v.iter().any(|x| s < x.end && e > x.start);
    for (i, text) in texts.iter().enumerate() {
        let v = &mut out[i];
        for h in checksum::find(text) {
            if !overlaps(v, h.start, h.end) {
                let digits: Zeroizing<String> = Zeroizing::new(checksum::digits_of(&text[h.start..h.end]).iter().map(|d| (b'0' + d) as char).collect());
                let material = Zeroizing::new(format!("{}\u{1}{}", h.kind, digits.as_str()));
                v.push(Found { kind: h.kind, start: h.start, end: h.end, key: hash_key(&material) });
            }
        }
        for h in secrets::find(text) {
            // 더 넓은 비밀 자리(PEM 개인 키 블록 · 웹훅 · 봇 토큰)가 안쪽의 메일 · 번호 같은 작은 자리와 겹치면
            // 큰 자리를 버리지 않고 작은 자리들을 흡수해 블록 전체를 가린다. 같거나 더 큰 자리와 겹치면 버린다.
            let ov: Vec<usize> = (0..v.len()).filter(|&j| h.start < v[j].end && h.end > v[j].start).collect();
            if ov.iter().any(|&j| v[j].end - v[j].start >= h.end - h.start) {
                continue;
            }
            let start = ov.iter().map(|&j| v[j].start).fold(h.start, usize::min);
            let end = ov.iter().map(|&j| v[j].end).fold(h.end, usize::max);
            for &j in ov.iter().rev() {
                v.remove(j);
            }
            let material = Zeroizing::new(format!("secret\u{1}{}", &text[start..end]));
            v.push(Found { kind: "secret", start, end, key: hash_key(&material) });
        }
        v.sort_by_key(|f| f.start);
    }
    Ok(out)
}

/// 종류별 건수(원문 없음).
pub fn summarize(found: &[Found]) -> Vec<serde_json::Value> {
    let mut v: Vec<(&'static str, usize)> = Vec::new();
    for f in found {
        match v.iter_mut().find(|x| x.0 == f.kind) {
            Some(x) => x.1 += 1,
            None => v.push((f.kind, 1)),
        }
    }
    v.into_iter()
        .map(|(k, n)| serde_json::json!({ "kind": k, "label": label(k), "count": n, "sensitivity": sensitivity(k) }))
        .collect()
}

fn sentinel_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"⟪PII_([0-9a-f]{8}):([^:⟫\s]{1,12}):([0-9]{1,6})⟫").unwrap())
}

/// strict 모드 조각 하나: 출력 차례대로의 기대 토큰(보존 센티넬 포함), 자리별 원래 표기, 원문 조각.
struct StrictSeg {
    expected: Vec<String>,
    /// `expected`와 같은 길이. 이번 호출이 만든 토큰은 그 자리의 원래 표기, 보존 센티넬은 None(풀에서 찾는다).
    surfaces: Vec<Option<Zeroizing<String>>>,
    original: Zeroizing<String>,
}

/// 한 번의 mask 호출이 만든 대응.
struct Call {
    /// OS 클립보드를 네이티브 안에서 가려 만든 대응인지. 이 원문은 클립보드 복원(네이티브 안 왕복)에만 쓰고
    /// JSON 응답(`pii-unmask`)으로는 절대 내보내지 않는다.
    native: bool,
    id: String,
    nonce: String,
    map: HashMap<String, Zeroizing<String>>,
    strict: Vec<StrictSeg>,
}

struct Entry {
    calls: Vec<Call>,
    expires: Instant,
    extended: bool,
}

impl Entry {
    fn new(ttl: Duration) -> Self {
        Entry { calls: Vec::new(), expires: Instant::now() + ttl, extended: false }
    }
    fn nonces(&self) -> Vec<String> {
        self.calls.iter().map(|c| c.nonce.clone()).collect()
    }
    /// 이 풀에 정확히 등록된 토큰 전부.
    fn tokens(&self) -> HashSet<String> {
        self.calls.iter().flat_map(|c| c.map.keys().cloned()).collect()
    }
    fn lookup(&self, token: &str) -> Option<&Zeroizing<String>> {
        self.calls.iter().find_map(|c| c.map.get(token))
    }
    /// 복원에 쓸 원문. `native_ok`가 아니면 네이티브 전용 대응은 모르는 토큰으로 본다.
    fn reveal(&self, token: &str, native_ok: bool) -> Option<&Zeroizing<String>> {
        self.calls.iter().filter(|c| native_ok || !c.native).find_map(|c| c.map.get(token))
    }
}

#[derive(Default)]
struct Pools {
    gateway: HashMap<String, Entry>,
    clipboard: HashMap<(String, String), Entry>,
    /// 전체 비우기(`clear_all`) 세대. 잠금 밖 탐지 중에 비우기가 끼어들면 결과를 적재하지 않는다.
    gen_all: u64,
    /// 칸별 클립보드 비우기 세대(`clear_all` 때 함께 비운다. 비교는 `gen_all`과 짝으로 한다).
    gen_clip: HashMap<(String, String), u64>,
    /// 회원 전체 비우기 세대(아직 풀이 없는 칸에서 탐지 중인 호출까지 막는다).
    gen_member: HashMap<String, u64>,
}

impl Pools {
    /// 지금 범위의 (전체, 칸) 비우기 세대.
    fn generation(&self, scope: &Scope) -> (u64, u64) {
        let part = match scope {
            // 두 세대 모두 늘기만 하므로 합이 같으면 둘 다 그대로다.
            Scope::Clipboard { member, compartment } => {
                self.gen_clip.get(&(member.clone(), compartment.clone())).copied().unwrap_or(0).wrapping_add(self.gen_member.get(member).copied().unwrap_or(0))
            }
            Scope::Gateway(_) => 0,
        };
        (self.gen_all, part)
    }

    fn entry(&self, scope: &Scope) -> Option<&Entry> {
        match scope {
            Scope::Gateway(Some(h)) => self.gateway.get(h),
            Scope::Gateway(None) => None,
            Scope::Clipboard { member, compartment } => self.clipboard.get(&(member.clone(), compartment.clone())),
        }
    }
}

/// 잠금 밖 탐지 중에 풀이 비워졌다(닫힌 실패, 결과를 적재하지 않는다).
pub const POOL_CLEARED: &str = "POOL_CLEARED";

fn pools() -> &'static Mutex<Pools> {
    static P: OnceLock<Mutex<Pools>> = OnceLock::new();
    P.get_or_init(|| Mutex::new(Pools::default()))
}

fn lock() -> std::sync::MutexGuard<'static, Pools> {
    pools().lock().unwrap_or_else(|e| e.into_inner())
}

fn purge(p: &mut Pools) {
    let now = Instant::now();
    p.gateway.retain(|_, e| e.expires > now);
    p.clipboard.retain(|_, e| e.expires > now);
}

/// 쉬는 동안에도 만료된 대응표를 지우는 청소 스레드(하나만 띄운다). 네트워크·IPC 없이 잠자고 깨어 지우기만 한다.
fn ensure_sweeper() {
    static RUNNING: AtomicBool = AtomicBool::new(false);
    start_once(&RUNNING, || {
        std::thread::Builder::new()
            .name("synk-shield-pii-expiry".into())
            .spawn(|| loop {
                std::thread::sleep(SWEEP_EVERY);
                let mut p = lock();
                purge(&mut p);
            })
            .is_ok()
    });
}

/// 아직 안 떴으면 `spawn`을 한 번 부른다. 실패하면 표식을 되돌려 다음 호출에서 다시 시도한다
/// (일시적인 스레드 부족 한 번으로 프로세스가 끝날 때까지 만료 청소가 꺼지지 않게).
fn start_once(running: &AtomicBool, spawn: impl FnOnce() -> bool) {
    if running.swap(true, Ordering::SeqCst) {
        return;
    }
    if !spawn() {
        running.store(false, Ordering::SeqCst);
    }
}

/// 풀 선택.
#[derive(Clone, Debug)]
pub enum Scope {
    Gateway(Option<String>),
    Clipboard { member: String, compartment: String },
}

pub struct Masked {
    pub texts: Vec<String>,
    pub handle: String,
    pub nonce: String,
    /// 이 mask 호출의 식별자(strict 복원을 이 호출에 묶는다).
    pub call_id: String,
    pub found: Vec<Found>,
    pub escaped: usize,
    pub preserved: usize,
}

/// 가림 전 작업 글의 특수 자리.
enum Sub {
    /// 활성 넌스 센티넬(작업 글에는 KEEP 한 글자).
    Keep(String),
    /// 모르는 `⟪PII` 리터럴의 `⟪`(작업 글에는 ESC).
    EscLiteral,
    /// 입력에 원래 있던 ESC.
    UserEsc,
}

struct Prepared {
    work: Zeroizing<String>,
    subs: Vec<(usize, Sub)>,
    escaped: usize,
    preserved: usize,
}

const MARK_LEN: usize = 3; // ESC·KEEP 모두 UTF-8 3바이트

fn push_plain(seg: &str, work: &mut String, subs: &mut Vec<(usize, Sub)>, escaped: &mut usize) {
    for (i, ch) in seg.char_indices() {
        if ch == '⟪' && seg[i..].starts_with("⟪PII") {
            subs.push((work.len(), Sub::EscLiteral));
            work.push(ESC);
            *escaped += 1;
        } else if ch == ESC {
            subs.push((work.len(), Sub::UserEsc));
            work.push(ESC);
        } else {
            work.push(ch);
        }
    }
}

fn prepare(t: &str, registered: &HashSet<String>) -> Prepared {
    let mut work = Zeroizing::new(String::with_capacity(t.len()));
    let mut subs = Vec::new();
    let (mut escaped, mut preserved) = (0usize, 0usize);
    let mut at = 0;
    for caps in sentinel_re().captures_iter(t) {
        let m = caps.get(0).unwrap();
        if registered.contains(m.as_str()) {
            push_plain(&t[at..m.start()], &mut work, &mut subs, &mut escaped);
            subs.push((work.len(), Sub::Keep(m.as_str().to_string())));
            work.push(KEEP);
            preserved += 1;
            at = m.end();
        }
    }
    push_plain(&t[at..], &mut work, &mut subs, &mut escaped);
    Prepared { work, subs, escaped, preserved }
}

/// 작업 글 [from, to)를 내보낸다. `as_original`이면 원문 표기로, 아니면 바깥으로 나갈 표기로 바꾼다.
/// 보존 센티넬은 `seq`에 차례대로 적는다.
fn emit(p: &Prepared, from: usize, to: usize, si: &mut usize, out: &mut String, as_original: bool, seq: &mut Vec<(String, Option<Zeroizing<String>>)>) {
    let mut at = from;
    while *si < p.subs.len() && p.subs[*si].0 < to {
        let (pos, sub) = (&p.subs[*si].0, &p.subs[*si].1);
        let pos = *pos;
        *si += 1;
        if pos < at {
            continue;
        }
        out.push_str(&p.work[at..pos]);
        match sub {
            Sub::Keep(s) => {
                out.push_str(s);
                if !as_original {
                    seq.push((s.clone(), None));
                }
            }
            Sub::EscLiteral => out.push(if as_original { '⟪' } else { ESC }),
            Sub::UserEsc => {
                out.push(ESC);
                if !as_original {
                    out.push(ESC);
                }
            }
        }
        at = pos + MARK_LEN;
    }
    out.push_str(&p.work[at..to]);
}

/// 입력 조각을 가린다. strict 모드면 조각별 기대 토큰을 함께 보관한다.
/// 탐지는 전역 풀 잠금 밖에서 하고, 잠금은 활성 넌스 확인과 결과 적재에만 짧게 잡는다.
pub fn mask(texts: &[String], scope: Scope, strict: bool) -> Result<Masked, &'static str> {
    mask_with(texts, scope, strict, false)
}

/// OS 클립보드 글을 네이티브 안에서 가린다. 만든 대응은 [`unmask_native`]로만 되돌릴 수 있다.
pub fn mask_native(texts: &[String], scope: Scope) -> Result<Masked, &'static str> {
    mask_with(texts, scope, false, true)
}

fn mask_with(texts: &[String], scope: Scope, strict: bool, native: bool) -> Result<Masked, &'static str> {
    if texts.iter().map(String::len).sum::<usize>() > MAX_TEXT_BYTES {
        return Err("TEXT_TOO_LARGE");
    }
    // 보존은 현재 풀에 정확히 등록된 토큰만 한다(넌스만 맞는 위조 · 없는 번호 토큰은 이스케이프된다).
    let (active, registered, generation): (Vec<String>, HashSet<String>, (u64, u64)) = {
        let mut p = lock();
        purge(&mut p);
        if let Scope::Gateway(Some(h)) = &scope {
            if !p.gateway.contains_key(h) {
                return Err("UNKNOWN_HANDLE");
            }
        }
        let (a, r) = p.entry(&scope).map(|e| (e.nonces(), e.tokens())).unwrap_or_default();
        (a, r, p.generation(&scope))
    };
    let prepared: Vec<Prepared> = texts.iter().map(|t| prepare(t, &registered)).collect();
    let works: Vec<&str> = prepared.iter().map(|p| p.work.as_str()).collect();
    let founds = detect_many(&works)?;
    #[cfg(test)]
    tests::AFTER_DETECT.with(|f| {
        if let Some(f) = f.borrow().as_ref() {
            f();
        }
    });
    let call_id = crate::rand_hex(8)?;

    let mut p = lock();
    purge(&mut p);
    // 탐지 동안 전체 · 이 칸 비우기가 있었으면 원문 대응을 비워진 뒤의 풀에 되살리지 않는다.
    if p.generation(&scope) != generation {
        return Err(POOL_CLEARED);
    }
    let (handle, now_active): (String, Vec<String>) = match &scope {
        Scope::Gateway(Some(h)) => match p.gateway.get(h) {
            Some(e) => (h.clone(), e.nonces()),
            None => return Err("UNKNOWN_HANDLE"),
        },
        Scope::Gateway(None) => loop {
            let h = format!("g-{}", crate::rand_hex(12)?);
            if !p.gateway.contains_key(&h) {
                break (h, Vec::new());
            }
        },
        Scope::Clipboard { member, compartment } => (
            format!("c-{}", crate::short_hash(&format!("{member}\u{0}{compartment}"))),
            p.clipboard.get(&(member.clone(), compartment.clone())).map(Entry::nonces).unwrap_or_default(),
        ),
    };
    // 보존한 토큰은 적재 시점의 풀에도 그대로 있어야 한다(그사이 만료되었으면 닫힌 실패).
    let still = prepared.iter().flat_map(|pr| pr.subs.iter()).all(|(_, sub)| match sub {
        Sub::Keep(tok) => p.entry(&scope).is_some_and(|e| e.lookup(tok).is_some()),
        _ => true,
    });
    if !still {
        return Err(POOL_CLEARED);
    }
    let nonce = loop {
        let n = crate::rand_hex(4)?;
        if !now_active.contains(&n) && !active.contains(&n) {
            break n;
        }
    };
    let mut call = Call { native, id: call_id.clone(), nonce: nonce.clone(), map: HashMap::new(), strict: Vec::new() };
    let mut by_key: HashMap<String, String> = HashMap::new();
    let mut counters: HashMap<&'static str, usize> = HashMap::new();
    let mut all_found = Vec::new();
    let mut outs = Vec::new();
    let (mut escaped, mut preserved) = (0usize, 0usize);
    for ((t, pr), found) in texts.iter().zip(&prepared).zip(founds) {
        escaped += pr.escaped;
        preserved += pr.preserved;
        let mut out = String::with_capacity(pr.work.len());
        let mut seq: Vec<(String, Option<Zeroizing<String>>)> = Vec::new();
        let mut scratch: Vec<(String, Option<Zeroizing<String>>)> = Vec::new();
        let (mut si, mut at) = (0usize, 0usize);
        for f in &found {
            if f.start < at {
                continue;
            }
            emit(pr, at, f.start, &mut si, &mut out, false, &mut seq);
            let mut orig = Zeroizing::new(String::with_capacity(f.end - f.start));
            emit(pr, f.start, f.end, &mut si, &mut orig, true, &mut scratch);
            let tok = match by_key.get(&f.key) {
                Some(t) => t.clone(),
                None => {
                    let n = counters.entry(f.kind).or_insert(0);
                    *n += 1;
                    let tok = format!("⟪PII_{nonce}:{}:{}⟫", label(f.kind), n);
                    call.map.insert(tok.clone(), orig.clone());
                    by_key.insert(f.key.clone(), tok.clone());
                    tok
                }
            };
            out.push_str(&tok);
            seq.push((tok, Some(orig)));
            at = f.end;
        }
        emit(pr, at, pr.work.len(), &mut si, &mut out, false, &mut seq);
        if strict {
            let (expected, surfaces): (Vec<String>, Vec<Option<Zeroizing<String>>>) = seq.into_iter().unzip();
            call.strict.push(StrictSeg { expected, surfaces, original: Zeroizing::new(t.clone()) });
        }
        all_found.extend(found);
        outs.push(out);
    }
    match scope {
        Scope::Gateway(_) => {
            let e = p.gateway.entry(handle.clone()).or_insert_with(|| Entry::new(GATEWAY_TTL));
            e.calls.push(call);
        }
        Scope::Clipboard { member, compartment } => {
            let e = p.clipboard.entry((member, compartment)).or_insert_with(|| Entry::new(CLIPBOARD_TTL));
            e.calls.push(call);
        }
    }
    drop(p);
    ensure_sweeper();
    Ok(Masked { texts: outs, handle, nonce, call_id, found: all_found, escaped, preserved })
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    Strict,
    Gateway,
    Clipboard,
}

pub struct Unmasked {
    pub texts: Vec<Zeroizing<String>>,
    pub restored: usize,
    pub unknown: usize,
    /// strict 모드에서 원문으로 되돌린 조각 번호.
    pub fallback: Vec<usize>,
}

fn broken_literal(s: &str) -> bool {
    // 완전한 센티넬을 지운 뒤에도 `⟪PII`가 남아 있으면 깨진 토큰이다.
    sentinel_re().replace_all(s, "").contains("⟪PII")
}

/// 바깥 표기 → 원래 표기: `ESC ESC` → ESC, `ESC PII` → `⟪PII`, 그 밖의 ESC는 그대로. 왼쪽부터 한 번만 읽는다.
fn unescape_into(s: &str, out: &mut String) {
    let mut i = 0;
    while i < s.len() {
        let ch = s[i..].chars().next().unwrap_or('\u{0}');
        if ch == ESC {
            let rest = &s[i + MARK_LEN..];
            if rest.starts_with(ESC) {
                out.push(ESC);
                i += 2 * MARK_LEN;
                continue;
            }
            if rest.starts_with("PII") {
                out.push('⟪');
                i += MARK_LEN;
                continue;
            }
        }
        out.push(ch);
        i += ch.len_utf8();
    }
}

/// 센티넬 사이 글은 되돌려 풀고, 센티넬은 `value`가 주는 값으로 바꾼다(값은 그대로 넣는다).
fn restore_with(t: &str, mut value: impl FnMut(&str) -> Option<Zeroizing<String>>) -> (Zeroizing<String>, usize, usize) {
    let mut out = Zeroizing::new(String::with_capacity(t.len()));
    let (mut restored, mut unknown, mut at) = (0usize, 0usize, 0usize);
    for m in sentinel_re().find_iter(t) {
        unescape_into(&t[at..m.start()], &mut out);
        match value(m.as_str()) {
            Some(v) => {
                restored += 1;
                out.push_str(&v);
            }
            None => {
                unknown += 1;
                out.push_str(m.as_str());
            }
        }
        at = m.end();
    }
    unescape_into(&t[at..], &mut out);
    (out, restored, unknown)
}

/// 복원. strict·gateway는 게이트웨이 handle, clipboard는 (member, compartment) 풀 전체를 쓴다.
/// strict는 `call_id`로 mask 호출 하나에 묶는다. 없으면 그 handle의 strict 호출이 하나뿐일 때만 그것을 쓴다(여럿이면 실패).
/// `call_id`가 strict로 가린 호출을 가리키면 요청 모드가 gateway(또는 생략)여도 strict 규칙을 그대로 건다.
pub fn unmask(texts: &[String], mode: Mode, scope: Scope, segment: Option<usize>, call_id: Option<&str>) -> Result<Unmasked, &'static str> {
    unmask_with(texts, mode, scope, segment, call_id, false)
}

/// 클립보드 복원(네이티브 안 왕복) 전용: OS 클립보드에서 가린 대응까지 되돌린다. 결과를 JSON으로 내보내지 않는다.
pub fn unmask_native(texts: &[String], scope: Scope) -> Result<Unmasked, &'static str> {
    unmask_with(texts, Mode::Clipboard, scope, None, None, true)
}

/// 이 복원 요청에 실제로 적용되는 모드(strict 호출의 `call_id`면 strict).
pub fn effective_mode(mode: Mode, scope: &Scope, call_id: Option<&str>) -> Mode {
    let mut p = lock();
    purge(&mut p);
    strict_if_bound(mode, p.entry(scope), call_id)
}

fn strict_if_bound(mode: Mode, entry: Option<&Entry>, call_id: Option<&str>) -> Mode {
    let strict = mode == Mode::Gateway && entry.zip(call_id).is_some_and(|(e, id)| e.calls.iter().any(|c| c.id == id && !c.strict.is_empty()));
    if strict {
        Mode::Strict
    } else {
        mode
    }
}

fn unmask_with(texts: &[String], mode: Mode, scope: Scope, segment: Option<usize>, call_id: Option<&str>, native_ok: bool) -> Result<Unmasked, &'static str> {
    let mut p = lock();
    purge(&mut p);
    let entry = match &scope {
        Scope::Gateway(Some(h)) => p.gateway.get(h),
        Scope::Gateway(None) => None,
        Scope::Clipboard { member, compartment } => p.clipboard.get(&(member.clone(), compartment.clone())),
    };
    let Some(entry) = entry else {
        return match mode {
            Mode::Clipboard => {
                let mut out = Vec::new();
                let mut unknown = 0;
                for t in texts {
                    let (s, _, u) = restore_with(t, |_| None);
                    unknown += u;
                    out.push(s);
                }
                Ok(Unmasked { texts: out, restored: 0, unknown, fallback: vec![] })
            }
            _ => Err(FAIL),
        };
    };
    let mode = strict_if_bound(mode, Some(entry), call_id);
    let bound: Option<&Call> = if mode == Mode::Strict {
        Some(match call_id {
            Some(id) => entry.calls.iter().find(|c| c.id == id).ok_or(FAIL)?,
            None => {
                let mut it = entry.calls.iter().filter(|c| !c.strict.is_empty());
                let c = it.next().ok_or(FAIL)?;
                if it.next().is_some() {
                    return Err(FAIL);
                }
                c
            }
        })
    } else {
        None
    };
    // strict: 조각 수와 `segment` 번호가 묶인 호출과 맞아야 한다(하나만 복원하면 조각 1개 + 범위 안 번호).
    if let Some(call) = bound {
        let ok = match segment {
            Some(idx) => texts.len() == 1 && idx < call.strict.len(),
            None => texts.len() == call.strict.len(),
        };
        if !ok {
            return Err(FAIL);
        }
    }
    let nonces = entry.nonces();
    let mut out = Vec::new();
    let (mut restored, mut unknown) = (0usize, 0usize);
    let mut fallback = Vec::new();
    for (i, t) in texts.iter().enumerate() {
        if mode != Mode::Clipboard && broken_literal(t) {
            return Err(FAIL);
        }
        let toks: Vec<&str> = sentinel_re().find_iter(t).map(|m| m.as_str()).collect();
        if mode != Mode::Clipboard {
            for tok in &toks {
                let caps = sentinel_re().captures(tok).ok_or(FAIL)?;
                let known_nonce = nonces.iter().any(|n| n == &caps[1]);
                if !known_nonce || entry.reveal(tok, native_ok).is_none() {
                    return Err(FAIL);
                }
            }
        }
        if let Some(call) = bound {
            let idx = segment.unwrap_or(i);
            let Some(seg) = call.strict.get(idx) else { return Err(FAIL) };
            let same = toks.len() == seg.expected.len() && toks.iter().zip(&seg.expected).all(|(a, b)| *a == b.as_str());
            if !same {
                fallback.push(i);
                out.push(Zeroizing::new(seg.original.to_string()));
                continue;
            }
            // 같은 정규화 키라도 자리마다 원래 표기(하이픈 유무·약칭)를 되돌린다.
            let mut k = 0usize;
            let (s, r, u) = restore_with(t, |tok| {
                let v = seg.surfaces.get(k).and_then(|x| x.clone()).or_else(|| entry.reveal(tok, native_ok).cloned());
                k += 1;
                v
            });
            restored += r;
            unknown += u;
            out.push(s);
            continue;
        }
        let (s, r, u) = restore_with(t, |tok| entry.reveal(tok, native_ok).cloned());
        restored += r;
        unknown += u;
        out.push(s);
    }
    Ok(Unmasked { texts: out, restored, unknown, fallback })
}

/// 게이트웨이 handle 하나를 지운다(finally에서 즉시 호출).
pub fn clear_handle(handle: &str) -> bool {
    lock().gateway.remove(handle).is_some()
}

/// 현재 칸의 클립보드 풀만 지운다(화면 잠금·가명 기록 즉시 비우기). 게이트웨이 풀 불간섭.
pub fn clear_clipboard(member: &str, compartment: &str) -> bool {
    let mut p = lock();
    let key = (member.to_string(), compartment.to_string());
    let g = p.gen_clip.entry(key.clone()).or_insert(0);
    *g = g.wrapping_add(1);
    p.clipboard.remove(&key).is_some()
}

/// 한 회원의 모든 칸 클립보드 풀만 지운다(다른 회원 · 게이트웨이 풀 불간섭). 지운 칸 수를 돌려준다.
pub fn clear_member(member: &str) -> usize {
    let mut p = lock();
    let g = p.gen_member.entry(member.to_string()).or_insert(0);
    *g = g.wrapping_add(1);
    let before = p.clipboard.len();
    p.clipboard.retain(|(m, _), _| m != member);
    before - p.clipboard.len()
}

/// AUTH_CHANGED·로그아웃·종료: 두 풀 모두 즉시 0 덮어쓰기.
pub fn clear_all() -> (usize, usize) {
    let mut p = lock();
    let n = (p.gateway.len(), p.clipboard.len());
    p.gateway.clear();
    p.clipboard.clear();
    p.gen_all = p.gen_all.wrapping_add(1);
    p.gen_clip.clear();
    p.gen_member.clear();
    n
}

/// 클립보드 풀 TTL 남은 밀리초(없으면 None).
pub fn clipboard_ttl(member: &str, compartment: &str) -> Option<(u64, bool)> {
    let mut p = lock();
    purge(&mut p);
    p.clipboard.get(&(member.to_string(), compartment.to_string())).map(|e| {
        (e.expires.saturating_duration_since(Instant::now()).as_millis() as u64, e.extended)
    })
}

/// 만료 2분 전 1회 15분 연장.
pub fn extend_clipboard(member: &str, compartment: &str) -> Result<u64, &'static str> {
    let mut p = lock();
    purge(&mut p);
    let e = p.clipboard.get_mut(&(member.to_string(), compartment.to_string())).ok_or("NO_ACTIVE_POOL")?;
    let left = e.expires.saturating_duration_since(Instant::now());
    if e.extended {
        return Err("ALREADY_EXTENDED");
    }
    if left > EXTEND_WINDOW {
        return Err("TOO_EARLY_TO_EXTEND");
    }
    e.expires += CLIPBOARD_TTL;
    e.extended = true;
    Ok(e.expires.saturating_duration_since(Instant::now()).as_millis() as u64)
}

/// 시험용: 클립보드 풀 만료를 앞당긴다(기본 릴리스 빌드에는 없다).
#[cfg(any(test, feature = "test-hooks"))]
pub fn test_set_clipboard_left(member: &str, compartment: &str, left_ms: u64) -> bool {
    let mut p = lock();
    match p.clipboard.get_mut(&(member.to_string(), compartment.to_string())) {
        Some(e) => {
            e.expires = Instant::now() + Duration::from_millis(left_ms);
            true
        }
        None => false,
    }
}

/// 풀 크기. 만료분을 먼저 지운다.
pub fn pool_counts() -> (usize, usize) {
    let mut p = lock();
    purge(&mut p);
    (p.gateway.len(), p.clipboard.len())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::cell::RefCell;
    static SERIAL: Mutex<()> = Mutex::new(());

    thread_local! {
        /// 시험용: 잠금 밖 탐지 직후(적재 잠금 전)에 끼워 넣을 동작.
        pub(crate) static AFTER_DETECT: RefCell<Option<Box<dyn Fn()>>> = const { RefCell::new(None) };
    }

    fn with_after_detect<R>(f: impl Fn() + 'static, body: impl FnOnce() -> R) -> R {
        AFTER_DETECT.with(|h| *h.borrow_mut() = Some(Box::new(f)));
        let r = body();
        AFTER_DETECT.with(|h| *h.borrow_mut() = None);
        r
    }

    #[test]
    fn clear_during_detection_blocks_store() {
        let _g = serial();
        clear_all();
        let t = vec!["연락처 010-2020-3030".to_string()];  // 공개허용: PII 시험용 가상 번호
        // 전체 비우기가 끼어들면 적재하지 않는다
        let r = with_after_detect(|| {
            clear_all();
        }, || mask(&t, Scope::Gateway(None), false));
        assert_eq!(r.err(), Some(POOL_CLEARED));
        assert_eq!(pool_counts(), (0, 0));
        // 같은 칸 비우기
        let sc = || Scope::Clipboard { member: "mr".into(), compartment: "cr".into() };
        let r = with_after_detect(|| {
            clear_clipboard("mr", "cr");
        }, || mask(&t, sc(), false));
        assert_eq!(r.err(), Some(POOL_CLEARED));
        assert_eq!(pool_counts().1, 0);
        // 다른 칸 비우기는 상관없다
        let r = with_after_detect(|| {
            clear_clipboard("mr", "other");
        }, || mask(&t, sc(), false));
        assert!(r.is_ok());
        // 보존할 토큰이 들어 있는 풀이 그사이 만료되면 닫힌 실패
        let tk = toks(&r.unwrap().texts[0]);
        let again = vec![format!("앞 {} 뒤", tk[0])];
        let r = with_after_detect(|| {
            test_set_clipboard_left("mr", "cr", 0);
        }, || mask(&again, sc(), false));
        assert_eq!(r.err(), Some(POOL_CLEARED));
        clear_all();
    }

    #[test]
    fn only_exactly_registered_tokens_are_preserved() {
        let _g = serial();
        let m = mask(&["연락처 010-1212-3434".to_string()], Scope::Gateway(None), false).unwrap();  // 공개허용: PII 시험용 가상 번호
        let tk = toks(&m.texts[0]);
        // 넌스는 맞지만 등록되지 않은 번호 · 종류는 보존하지 않고 이스케이프한다
        let forged = format!("⟪PII_{}:연락처:9⟫", m.nonce);
        let m2 = mask(&[format!("{} {forged}", tk[0])], gw(&m.handle), false).unwrap();
        assert_eq!(m2.preserved, 1);
        assert_eq!(m2.escaped, 1);
        assert_eq!(toks(&m2.texts[0]), vec![tk[0].clone()]);
        let u = unmask(&m2.texts, Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert_eq!(u.texts[0].as_str(), format!("010-1212-3434 {forged}"));  // 공개허용: PII 시험용 가상 번호
        clear_all();
    }

    #[test]
    fn strict_validates_segment_count_and_index() {
        let _g = serial();
        let segs = vec!["연락처 010-1111-2222".to_string(), "메일 x@y.example.com".to_string()];
        let m = mask(&segs, Scope::Gateway(None), true).unwrap();
        let h = gw(&m.handle);
        let id = Some(m.call_id.as_str());
        // 조각 수가 다르면 실패
        assert_eq!(unmask(&m.texts[..1], Mode::Strict, h.clone(), None, id).err(), Some(FAIL));
        let three = vec![m.texts[0].clone(), m.texts[1].clone(), "x".to_string()];
        assert_eq!(unmask(&three, Mode::Strict, h.clone(), None, id).err(), Some(FAIL));
        // segment 지정은 조각 1개 + 범위 안 번호만
        assert_eq!(unmask(&m.texts, Mode::Strict, h.clone(), Some(1), id).err(), Some(FAIL));
        assert_eq!(unmask(&m.texts[1..], Mode::Strict, h.clone(), Some(2), id).err(), Some(FAIL));
        let one = unmask(&m.texts[1..], Mode::Strict, h.clone(), Some(1), id).unwrap();
        assert_eq!(one.texts[0].as_str(), segs[1]);
        // 다른 번호 조각에 넣으면 기대 토큰이 달라 원문 폴백
        let wrong = unmask(&m.texts[1..], Mode::Strict, h.clone(), Some(0), id).unwrap();
        assert_eq!(wrong.fallback, vec![0]);
        assert_eq!(wrong.texts[0].as_str(), segs[0]);
        let all = unmask(&m.texts, Mode::Strict, h, None, id).unwrap();
        assert!(all.fallback.is_empty());
        clear_all();
    }

    #[test]
    fn wide_secret_absorbs_smaller_spans() {
        let _g = serial();
        let body = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj";
        let begin = ["-----BEG", "IN RSA PRIV", "ATE KEY-----"].concat();
        let end = ["-----EN", "D RSA PRIV", "ATE KEY-----"].concat();
        let key = format!("{begin}\nComment: owner kim@example.com\n{body}\n{end}");
        let t = format!("설정:\n{key}\n끝");
        let f = detect(&t).unwrap();
        assert_eq!(f.len(), 1, "{f:?}");
        assert_eq!(f[0].kind, "secret");
        assert_eq!(&t[f[0].start..f[0].end], key);
        let m = mask(std::slice::from_ref(&t), Scope::Gateway(None), false).unwrap();
        assert!(!m.texts[0].contains("kim@example.com") && !m.texts[0].contains(body), "{}", m.texts[0]);
        let u = unmask(&m.texts, Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert_eq!(u.texts[0].as_str(), t);
        clear_all();
    }

    pub(crate) fn serial() -> std::sync::MutexGuard<'static, ()> {
        SERIAL.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn gw(h: &str) -> Scope {
        Scope::Gateway(Some(h.to_string()))
    }

    fn toks(s: &str) -> Vec<String> {
        sentinel_re().find_iter(s).map(|x| x.as_str().to_string()).collect()
    }

    #[test]
    fn three_modes_and_nonce() {
        let _g = serial();
        let t = vec!["대표자: 홍길동, 연락처 010-1234-5678, 카드 4111-1111-1111-1111".to_string()];
        let m = mask(&t, Scope::Gateway(None), false).unwrap();
        assert!(!m.texts[0].contains("010-1234-5678"));
        assert!(!m.texts[0].contains("4111"));
        let tk = toks(&m.texts[0]);
        assert_eq!(tk.len(), 3);
        // gateway: 순서 바뀜·반복 허용
        let answer = format!("{} 그리고 {} {}", tk[2], tk[0], tk[0]);
        let u = unmask(&[answer], Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert!(u.texts[0].contains("홍길동") && u.texts[0].contains("4111-1111-1111-1111"));
        // 모르는 넌스
        let fake = "⟪PII_deadbeef:연락처:1⟫".to_string();
        assert_eq!(unmask(&[fake], Mode::Gateway, gw(&m.handle), None, None).err(), Some(FAIL));
        // 깨진 토큰
        let broken = format!("{} ⟪PII_{}:연락", tk[0], m.nonce);
        assert_eq!(unmask(&[broken], Mode::Gateway, gw(&m.handle), None, None).err(), Some(FAIL));
        // 다중 턴: 1회차 센티넬 보존 + 2회차 새 넌스
        let turn2 = vec![format!("{} 에게 메일 a@b.example.com 보내", tk[0])];
        let m2 = mask(&turn2, gw(&m.handle), false).unwrap();
        assert!(m2.texts[0].contains(&tk[0]));
        assert_eq!(m2.preserved, 1);
        let u2 = unmask(&m2.texts, Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert!(u2.texts[0].contains("홍길동") && u2.texts[0].contains("a@b.example.com"));
        assert!(clear_handle(&m.handle));
        // strict
        let segs = vec!["연락처 010-1111-2222".to_string(), "메일 x@y.example.com 와 010-3333-4444".to_string()];
        let ms = mask(&segs, Scope::Gateway(None), true).unwrap();
        let back = vec![ms.texts[0].clone(), "순서 바꿈".to_string()];
        let us = unmask(&back, Mode::Strict, gw(&ms.handle), None, Some(&ms.call_id)).unwrap();
        assert_eq!(us.texts[0].as_str(), "연락처 010-1111-2222");
        assert_eq!(us.fallback, vec![1]);
        assert_eq!(us.texts[1].as_str(), segs[1]);
        clear_handle(&ms.handle);
        // 위조 센티넬 이스케이프
        let spoof = vec!["⟪PII_00000000:연락처:1⟫ 가짜".to_string()];
        let mx = mask(&spoof, Scope::Gateway(None), false).unwrap();
        assert_eq!(mx.escaped, 1);
        let ux = unmask(&mx.texts, Mode::Gateway, gw(&mx.handle), None, None).unwrap();
        assert_eq!(ux.texts[0].as_str(), spoof[0]);
        clear_handle(&mx.handle);
    }

    #[test]
    fn pools_are_separate() {
        let _g = serial();
        let t = vec!["연락처 010-5555-6666".to_string()];
        let g = mask(&t, Scope::Gateway(None), false).unwrap();
        let c = mask(&t, Scope::Clipboard { member: "m1".into(), compartment: "c1".into() }, false).unwrap();
        let c2 = mask(&t, Scope::Clipboard { member: "m1".into(), compartment: "c2".into() }, false).unwrap();
        // 다른 칸 풀로는 복원되지 않는다
        let x = unmask(&c.texts, Mode::Clipboard, Scope::Clipboard { member: "m1".into(), compartment: "c2".into() }, None, None).unwrap();
        assert_eq!(x.restored, 0);
        assert_eq!(x.unknown, 1);
        assert!(clear_clipboard("m1", "c1"));
        // 게이트웨이 풀은 그대로
        assert!(unmask(&g.texts, Mode::Gateway, gw(&g.handle), None, None).is_ok());
        let _ = c2;
        clear_all();
        assert!(unmask(&g.texts, Mode::Gateway, gw(&g.handle), None, None).is_err());
    }

    #[test]
    fn found_key_is_hash_not_raw_value() {
        let f = detect(&format!("연락처 010-1234-5678 키 {}proj-{}", "sk-", "Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z")).unwrap();
        assert!(f.len() >= 2);
        for x in &f {
            assert_eq!(x.key.len(), 64);
            assert!(x.key.bytes().all(|b| b.is_ascii_hexdigit()));
            assert!(!x.key.contains("010") && !x.key.contains("sk-proj"));
        }
    }

    #[test]
    fn nul_in_korean_text_does_not_panic_or_leak_tail() {
        let _g = serial();
        let t = vec!["\u{0}\u{0}가나다 대표자: 홍길동 연락처 010-9876-5432 끝말 비밀".to_string()];
        let m = mask(&t, Scope::Gateway(None), false).unwrap();
        assert!(!m.texts[0].contains("010-9876-5432"));
        assert!(!m.texts[0].contains("홍길동"));
        assert!(m.texts[0].ends_with("끝말 비밀"), "{}", m.texts[0]);
        let u = unmask(&m.texts, Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert_eq!(u.texts[0].as_str(), t[0]);
        // 숫자 사이 NUL
        let t2 = vec!["연락처 010-1234\u{0}-5678 한글 꼬리".to_string()];
        let m2 = mask(&t2, Scope::Gateway(None), false).unwrap();
        assert!(!m2.texts[0].contains("5678"), "{}", m2.texts[0]);
        assert!(m2.texts[0].ends_with("한글 꼬리"));
        let u2 = unmask(&m2.texts, Mode::Gateway, gw(&m2.handle), None, None).unwrap();
        assert_eq!(u2.texts[0].as_str(), t2[0]);
        clear_all();
    }

    #[test]
    fn preexisting_pua_chars_round_trip_and_cannot_hijack_keep() {
        let _g = serial();
        let m1 = mask(&["연락처 010-1111-2222".to_string()], Scope::Gateway(None), false).unwrap();
        let t1 = toks(&m1.texts[0]);
        // 2회차: 사용자가 KEEP·ESC 문자를 미리 넣어 두어도 보존 센티넬 자리는 바뀌지 않는다
        let turn2 = format!("\u{E001}앞 {} 뒤 \u{E000}PII 와 \u{E000}\u{E000} 그리고 ⟪PII_deadbeef:연락처:9⟫", t1[0]);
        let m2 = mask(std::slice::from_ref(&turn2), gw(&m1.handle), false).unwrap();
        assert_eq!(m2.preserved, 1);
        assert!(m2.texts[0].starts_with('\u{E001}'), "{}", m2.texts[0]);
        let pos_tok = m2.texts[0].find(&t1[0]).unwrap();
        assert!(m2.texts[0][..pos_tok].ends_with("앞 "));
        let u = unmask(&m2.texts, Mode::Gateway, gw(&m1.handle), None, None).unwrap();
        assert_eq!(u.texts[0].as_str(), turn2.replace(&t1[0], "010-1111-2222"));
        // 바깥으로 나간 글에는 활성 형태의 위조 센티넬이 없다
        assert_eq!(toks(&m2.texts[0]).len(), 1);
        clear_all();
    }

    #[test]
    fn strict_binds_call_and_includes_preserved_sentinels() {
        let _g = serial();
        let a = mask(&["문서A 연락처 010-1000-2000".to_string()], Scope::Gateway(None), true).unwrap();  // 공개허용: PII 시험용 가상 번호
        let b = mask(&["문서B 연락처 010-3000-4000".to_string()], gw(&a.handle), true).unwrap();  // 공개허용: PII 시험용 가상 번호
        // B의 답을 A의 callId로 복원하면 실패(원문 폴백), 섞이지 않는다
        let ub = unmask(&b.texts, Mode::Strict, gw(&a.handle), None, Some(&a.call_id)).unwrap();
        assert_eq!(ub.fallback, vec![0]);
        assert_eq!(ub.texts[0].as_str(), "문서A 연락처 010-1000-2000");  // 공개허용: PII 시험용 가상 번호
        assert!(!ub.texts[0].contains("3000-4000"));
        // 자기 callId로는 정상
        let ok = unmask(&b.texts, Mode::Strict, gw(&a.handle), None, Some(&b.call_id)).unwrap();
        assert_eq!(ok.texts[0].as_str(), "문서B 연락처 010-3000-4000");  // 공개허용: PII 시험용 가상 번호
        // callId 없이 strict 호출이 둘이면 실패
        assert_eq!(unmask(&b.texts, Mode::Strict, gw(&a.handle), None, None).err(), Some(FAIL));
        // 모르는 callId
        assert_eq!(unmask(&b.texts, Mode::Strict, gw(&a.handle), None, Some("nope")).err(), Some(FAIL));
        // 보존 센티넬이 기대 토큰에 출력 차례대로 들어간다
        let ta = toks(&a.texts[0]);
        let c = mask(&[format!("{} 와 메일 q@w.example.com", ta[0])], gw(&a.handle), true).unwrap();
        let tc = toks(&c.texts[0]);
        assert_eq!(tc.len(), 2);
        assert_eq!(tc[0], ta[0]);
        let uc = unmask(&c.texts, Mode::Strict, gw(&a.handle), None, Some(&c.call_id)).unwrap();
        assert!(uc.fallback.is_empty());
        assert_eq!(uc.texts[0].as_str(), "010-1000-2000 와 메일 q@w.example.com");  // 공개허용: PII 시험용 가상 번호
        clear_all();
    }

    #[test]
    fn clear_member_leaves_other_members_and_gateway() {
        let _g = serial();
        clear_all();
        let sc = |m: &str, c: &str| Scope::Clipboard { member: m.into(), compartment: c.into() };
        let t = vec!["연락처 010-1234-5678".to_string()];
        for (m, c) in [("ma", "c1"), ("ma", "c2"), ("mb", "c1")] {
            mask(&t, sc(m, c), false).unwrap();
        }
        mask(&t, Scope::Gateway(None), false).unwrap();
        assert_eq!(clear_member("ma"), 2);
        assert_eq!(pool_counts(), (1, 1));
        assert!(clipboard_ttl("mb", "c1").is_some());
        // 비우는 동안 탐지 중이던 그 회원의 새 칸 가림은 적재되지 않는다.
        let r = with_after_detect(|| {
            clear_member("ma");
        }, || mask(&t, sc("ma", "c9"), false));
        assert_eq!(r.err(), Some(POOL_CLEARED));
        clear_all();
    }

    #[test]
    fn native_clipboard_originals_never_leave_as_json() {
        let _g = serial();
        clear_all();
        let sc = || Scope::Clipboard { member: "mn".into(), compartment: "cn".into() };
        let t = "연락처 010-1234-5678".to_string();
        let m = mask_native(std::slice::from_ref(&t), sc()).unwrap();
        // 같은 회원 · 칸의 미리보기 복원으로도 원문이 나오지 않는다.
        let u = unmask(&m.texts, Mode::Clipboard, sc(), None, None).unwrap();
        assert_eq!((u.restored, u.unknown), (0, 1));
        assert_eq!(u.texts[0].as_str(), m.texts[0]);
        // 미리보기로 다시 가려도(토큰 보존) 우회되지 않는다.
        let again = mask(&m.texts, sc(), false).unwrap();
        assert_eq!(again.preserved, 1);
        assert!(!unmask(&again.texts, Mode::Clipboard, sc(), None, None).unwrap().texts[0].contains("5678"));
        // 클립보드 안 왕복은 두 출처를 모두 되돌린다.
        assert_eq!(unmask_native(&m.texts, sc()).unwrap().texts[0].as_str(), t);
        let pv = mask(std::slice::from_ref(&t), sc(), false).unwrap();
        assert_eq!(unmask(&pv.texts, Mode::Clipboard, sc(), None, None).unwrap().texts[0].as_str(), t);
        assert_eq!(unmask_native(&pv.texts, sc()).unwrap().texts[0].as_str(), t);
        clear_all();
    }

    #[test]
    fn strict_call_id_forces_strict_even_without_mode() {
        let _g = serial();
        let a = mask(&["문서A 연락처 010-1111-2222".to_string()], Scope::Gateway(None), true).unwrap();
        let b = mask(&["문서B 연락처 010-3333-4444".to_string()], gw(&a.handle), true).unwrap();
        // 모드가 gateway(생략 때 기본값)여도 strict 호출의 callId면 다른 문서 토큰을 풀지 않는다.
        let u = unmask(&b.texts, Mode::Gateway, gw(&a.handle), None, Some(&a.call_id)).unwrap();
        assert_eq!(u.fallback, vec![0]);
        assert!(!u.texts[0].contains("3333-4444"));
        assert_eq!(effective_mode(Mode::Gateway, &gw(&a.handle), Some(&a.call_id)), Mode::Strict);
        // strict가 아닌 호출의 callId는 그대로 gateway다.
        let g = mask(&["연락처 010-5555-6666".to_string()], gw(&a.handle), false).unwrap();
        assert_eq!(effective_mode(Mode::Gateway, &gw(&a.handle), Some(&g.call_id)), Mode::Gateway);
        assert!(unmask(&g.texts, Mode::Gateway, gw(&a.handle), None, Some(&g.call_id)).unwrap().fallback.is_empty());
        clear_all();
    }

    #[test]
    fn sweeper_start_is_retried_after_failure() {
        let flag = AtomicBool::new(false);
        let n = std::cell::Cell::new(0);
        let go = |ok: bool| start_once(&flag, || {
            n.set(n.get() + 1);
            ok
        });
        go(false);
        go(false);
        go(true);
        go(true);
        assert_eq!(n.get(), 3);
        assert!(flag.load(Ordering::SeqCst));
    }

    #[test]
    fn strict_restores_surface_form_per_occurrence() {
        let _g = serial();
        let t = "연락처 010-1234-5678 또는 01012345678".to_string();
        let m = mask(std::slice::from_ref(&t), Scope::Gateway(None), true).unwrap();
        let tk = toks(&m.texts[0]);
        assert_eq!(tk.len(), 2);
        assert_eq!(tk[0], tk[1], "같은 번호는 같은 토큰");
        let u = unmask(&m.texts, Mode::Strict, gw(&m.handle), None, Some(&m.call_id)).unwrap();
        assert_eq!(u.texts[0].as_str(), t);
        clear_all();
    }

    #[test]
    fn segments_detect_repeated_name_in_later_segment() {
        let _g = serial();
        let segs = vec!["대표자: 홍길동".to_string(), "다음 주에 홍길동 님과 미팅".to_string()];
        let m = mask(&segs, Scope::Gateway(None), false).unwrap();
        assert!(!m.texts[1].contains("홍길동"), "{}", m.texts[1]);
        assert_eq!(toks(&m.texts[0])[0], toks(&m.texts[1])[0]);
        let u = unmask(&m.texts, Mode::Gateway, gw(&m.handle), None, None).unwrap();
        assert_eq!(u.texts[1].as_str(), segs[1]);
        clear_all();
    }

    #[test]
    fn idle_expiry_is_swept_and_pool_counts_purges() {
        let _g = serial();
        clear_all();
        let _ = mask(&["연락처 010-4444-5555".to_string()], Scope::Clipboard { member: "mx".into(), compartment: "cx".into() }, false).unwrap();
        assert!(test_set_clipboard_left("mx", "cx", 10));
        std::thread::sleep(Duration::from_millis(30));
        // pool_counts는 만료분을 지우고 센다
        assert_eq!(pool_counts().1, 0);
        // 청소 스레드: 아무도 부르지 않아도 지워진다
        let _ = mask(&["연락처 010-4444-6666".to_string()], Scope::Clipboard { member: "my".into(), compartment: "cy".into() }, false).unwrap();
        assert!(test_set_clipboard_left("my", "cy", 10));
        std::thread::sleep(SWEEP_EVERY * 2 + Duration::from_millis(300));
        assert_eq!(lock().clipboard.len(), 0, "sweeper must purge while idle");
        clear_all();
    }

    #[test]
    fn unknown_handle_and_unescape_rules() {
        let _g = serial();
        assert_eq!(mask(&["x".to_string()], gw("g-none"), false).err(), Some("UNKNOWN_HANDLE"));
        let mut o = String::new();
        unescape_into("\u{E000}\u{E000}PII \u{E000}PII \u{E000}x", &mut o);
        assert_eq!(o, "\u{E000}PII ⟪PII \u{E000}x");
    }

    #[test]
    fn detection_runs_outside_pool_lock() {
        let _g = serial();
        // 다른 스레드가 풀 잠금을 쥔 동안에도 탐지는 진행된다(잠금 밖)
        let held = lock();
        let h = std::thread::spawn(|| detect_many(&["연락처 010-2222-3333"]).map(|v| v[0].len()));
        let r = h.join().unwrap();
        drop(held);
        assert_eq!(r, Ok(1));
    }

    #[test]
    fn perf_4kb() {
        let _g = serial();
        let unit = "대표자: 홍길동 연락처 010-1234-5678 주소: 서울특별시 강남구 테헤란로 123 메일 kim@example.com 오늘 회의는 3시에 시작합니다. ";
        let mut t = String::new();
        while t.len() < 4096 {
            t.push_str(unit);
        }
        let t: String = t.chars().take(1400).collect();
        let _ = detect(&t);
        let n = 20;
        let s = std::time::Instant::now();
        for _ in 0..n {
            let _ = mask(std::slice::from_ref(&t), Scope::Gateway(None), false).unwrap();
        }
        let per = s.elapsed().as_secs_f64() * 1000.0 / n as f64;
        eprintln!("4KB mask {per:.3} ms ({} bytes)", t.len());
        clear_all();
    }
}
