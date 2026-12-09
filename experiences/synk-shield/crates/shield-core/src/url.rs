//! 1단계 URL 기본 안전 규칙(`provides.checkUrls`, Rust·JS 공통). 외부 조회 0회, 순수 문자열 판정.
//! 판정 순서: `block`(위험 스킴·주소 속 자격 증명·사설망·숫자 위장 IP·혼합 문자 동형·유사 브랜드·서브도메인 위장),
//! 그다음 `caution`(http·특이 포트·공인 IP 직접·퓨니코드·비ASCII 주소·단축 주소·위험 TLD·관련 없는 도메인 속 브랜드명), 그 밖은 `safe`.
//! JS 폴백 `experiences/synk-shield/js/shield-pii-fallback.mjs`의 `checkUrls`와 같은 표·같은 순서로 판정한다.
use serde_json::{json, Value};

pub const SHORTENERS: &[&str] = &[
    "bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "ow.ly", "buly.kr", "me2.do", "vo.la", "han.gl", "url.kr", "t.ly", "cutt.ly", "rebrand.ly", "shorturl.at", "rb.gy", "tiny.cc",
];
pub const RISKY_TLDS: &[&str] = &["zip", "mov", "xyz", "top", "click", "country", "gq", "tk", "ml", "cf", "ga", "work", "support", "rest", "cam", "icu", "buzz", "monster", "cyou", "sbs"];
pub const TWO_LEVEL: &[&str] = &["co.kr", "or.kr", "go.kr", "ac.kr", "ne.kr", "re.kr", "pe.kr", "mil.kr", "co.uk", "org.uk", "com.au", "co.jp", "com.cn", "com.br"];
/// (브랜드 낱말, 공식 등록 도메인들)
pub const BRANDS: &[(&str, &[&str])] = &[
    ("naver", &["naver.com", "naver.net", "navercorp.com"]),
    ("kakao", &["kakao.com", "kakaocorp.com", "kakaobank.com", "kakaopay.com", "daum.net"]),
    ("kakaopay", &["kakaopay.com"]),
    ("kakaobank", &["kakaobank.com"]),
    ("google", &["google.com", "google.co.kr", "googleapis.com", "gstatic.com", "youtube.com"]),
    ("apple", &["apple.com", "icloud.com"]),
    ("microsoft", &["microsoft.com", "live.com", "office.com", "microsoftonline.com", "outlook.com"]),
    ("paypal", &["paypal.com"]),
    ("amazon", &["amazon.com", "amazon.co.jp", "amazonaws.com"]),
    ("coupang", &["coupang.com"]),
    ("tossbank", &["tossbank.com"]),
    ("toss", &["toss.im", "tossbank.com", "tosspayments.com"]),
    ("kbstar", &["kbstar.com", "kbcard.com"]),
    ("shinhan", &["shinhan.com", "shinhancard.com"]),
    ("wooribank", &["wooribank.com", "wooricard.com"]),
    ("hanabank", &["hanabank.com", "hanacard.co.kr"]),
    ("nonghyup", &["nonghyup.com", "nhbank.com"]),
    ("samsung", &["samsung.com", "samsungcard.com"]),
    ("hometax", &["hometax.go.kr"]),
    ("epost", &["epost.go.kr", "epost.kr"]),
    ("police", &["police.go.kr"]),
    ("instagram", &["instagram.com"]),
    ("facebook", &["facebook.com", "fb.com"]),
    ("netflix", &["netflix.com"]),
];

#[derive(Debug, Default)]
pub struct Parsed {
    pub scheme: String,
    pub userinfo: bool,
    pub host: String,
    pub port: Option<String>,
}

/// `://` 없이도 스킴으로 보는 이름(위험·특수 스킴). 그 밖은 `이름://`일 때만 스킴이다.
/// 그래서 `localhost:3000`, `192.168.0.1:8080/admin`, `nav3r.com:443/login`은 host:port로 읽힌다.
pub const KNOWN_SCHEMES: &[&str] = &[
    "javascript", "data", "vbscript", "file", "blob", "about", "intent", "jar", "view-source", "mailto", "tel", "sms", "ms-msdt", "search-ms",
    "ms-search", "ms-officecmd", "ms-excel", "ms-word", "ms-powerpoint", "ms-settings", "ms-appinstaller", "shell", "res", "mhtml", "livescript",
    "chrome", "chrome-extension", "edge", "filesystem", "http", "https", "ftp", "ws", "wss",
];

/// 한 번에 판정하는 URL 수 상한. 넘으면 조용히 자르지 않고 `TOO_MANY_URLS`.
pub const MAX_URLS: usize = 500;

const HIER_SCHEMES: &[&str] = &["http", "https", "ftp", "ws", "wss"];
/// 호스트와 상관없이 막는 위험 스킴.
const DANGEROUS_SCHEMES: &[&str] = &["javascript", "data", "vbscript", "file"];

/// 첫 글자가 ASCII 영문이고, 알려진 스킴이거나 뒤에 `//`가 올 때만 스킴으로 본다.
fn scheme_of(t: &str) -> Option<(String, &str)> {
    let i = t.find(':')?;
    let cand = &t[..i];
    let first = cand.chars().next()?;
    if !first.is_ascii_alphabetic() || !cand.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)) {
        return None;
    }
    let lower = cand.to_ascii_lowercase();
    let rest = &t[i + 1..];
    if KNOWN_SCHEMES.contains(&lower.as_str()) || rest.starts_with("//") {
        Some((lower, rest))
    } else {
        None
    }
}

/// WHATWG URL 전처리: 앞뒤 C0 제어 문자·공백(`<= 0x20`)을 걷어 내고, 안쪽 `\t` `\n` `\r`은 모두 지운다.
/// 브라우저가 `https://na\tver.com`을 `https://naver.com`으로 여는 것과 같이 읽어야 위장을 놓치지 않는다.
pub fn normalize_input(raw: &str) -> String {
    raw.trim_matches(|c: char| c <= ' ').chars().filter(|c| !matches!(c, '\t' | '\n' | '\r')).collect()
}

/// 특수 스킴 호스트의 `%xx` 퍼센트 인코딩을 푼다. `%` 뒤가 16진 두 자리가 아니거나 UTF-8이 깨지면 None(닫힌 실패).
fn percent_decode_host(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let (Some(&h), Some(&l)) = (b.get(i + 1), b.get(i + 2)) else { return None };
            if !h.is_ascii_hexdigit() || !l.is_ascii_hexdigit() {
                return None;
            }
            out.push(((h as char).to_digit(16)? * 16 + (l as char).to_digit(16)?) as u8);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// 브라우저가 호스트를 읽기 전에 하는 폭 정규화(UTS 46): 전각 ASCII(U+FF01~FF5E)는 ASCII로, 한중일 점(`。`·`｡`)은 `.`으로 바꾼다.
/// 이걸 빼면 `ｌｏｃａｌｈｏｓｔ`·`127。0。0。1`·`ｎaver`가 사설망·사칭 검사를 비켜 간다.
fn normalize_host_width(h: &str) -> String {
    h.chars()
        .map(|c| match c {
            '\u{3002}' | '\u{ff61}' => '.',
            '\u{ff01}'..='\u{ff5e}' => char::from_u32(c as u32 - 0xFEE0).unwrap_or(c),
            _ => c,
        })
        .collect()
}

/// WHATWG 금지 도메인 문자(C0 제어·공백·`#%/:<>?@[\]^|`·DEL). 하나라도 있으면 정상 호스트가 아니다.
fn forbidden_host_char(c: char) -> bool {
    c <= ' ' || c == '\u{7f}' || "#%/:<>?@[\\]^|".contains(c)
}

/// 포트는 비었거나 0~65535 10진수만 허용한다.
fn valid_port(p: &str) -> bool {
    p.is_empty() || (p.len() <= 5 && p.chars().all(|c| c.is_ascii_digit()) && p.parse::<u32>().is_ok_and(|n| n <= 65535))
}

/// 주소를 읽는다. 호스트가 비었거나(`https://`), 금지 문자·공백이 있거나, `]` 뒤에 `:포트` 말고 다른 것이 붙었거나,
/// `]`가 닫히지 않았거나, 포트가 숫자가 아니면 None — `check`는 이를 `block`(URL_UNPARSEABLE)으로 닫는다.
pub fn parse(raw: &str) -> Option<Parsed> {
    let norm = normalize_input(raw);
    let t = norm.as_str();
    let (scheme, rest) = match scheme_of(t) {
        Some((s, r)) => (s, r),
        None => ("https".to_string(), t),
    };
    let special = HIER_SCHEMES.contains(&scheme.as_str());
    // `postgres://`·`sftp://`·`smb://`처럼 `//` 권한 부분이 있는 비웹 스킴도 자격 증명·사설망·숨긴 IP를 웹 스킴과 같게 본다.
    // 위험 스킴(javascript·data·vbscript·file)은 호스트와 상관없이 막으므로 권한 부분을 읽지 않는다.
    let authority = !special && !DANGEROUS_SCHEMES.contains(&scheme.as_str()) && rest.starts_with("//");
    if !special && !authority {
        return Some(Parsed { scheme, ..Default::default() });
    }
    // 브라우저는 특수 스킴에서 `\`를 `/`와 같이 다룬다(권한 부분 끝 포함). 비웹 스킴은 `//` 하나만 걷고 `\`는 구분자가 아니다
    let (rest, auth_end) = if special {
        let r = rest.trim_start_matches(['/', '\\']);
        (r, r.find(['/', '\\', '?', '#']).unwrap_or(r.len()))
    } else {
        let r = &rest[2..];
        (r, r.find(['/', '?', '#']).unwrap_or(r.len()))
    };
    let auth = &rest[..auth_end];
    let (userinfo, hostport) = match auth.rfind('@') {
        Some(i) => (true, &auth[i + 1..]),
        None => (false, auth),
    };
    // 비웹 스킴은 빈 호스트(`foo:///path`)를 허용한다(자격 증명이 있으면 그대로 알린다)
    if !special && hostport.is_empty() {
        return Some(Parsed { scheme, userinfo, ..Default::default() });
    }
    let (host, port) = if let Some(h) = hostport.strip_prefix('[') {
        let end = h.find(']')?;
        let after = &h[end + 1..];
        // `]` 뒤에는 아무것도 없거나 `:포트`만 온다
        let p = if after.is_empty() { None } else { Some(after.strip_prefix(':')?.to_string()) };
        (format!("[{}]", &h[..end]), p)
    } else {
        let (h, p) = match hostport.rfind(':') {
            Some(i) => (&hostport[..i], Some(hostport[i + 1..].to_string())),
            None => (hostport, None),
        };
        // 특수 스킴 호스트는 퍼센트 인코딩을 먼저 푼 뒤 금지 문자를 검사한다(`%2e`·`%20` 위장)
        let d = normalize_host_width(&percent_decode_host(h)?);
        if d.chars().any(forbidden_host_char) {
            return None;
        }
        (d, p)
    };
    if port.as_deref().is_some_and(|p| !valid_port(p)) {
        return None;
    }
    let host = host.trim_end_matches('.').to_lowercase();
    if host.is_empty() || host == "[]" {
        return None;
    }
    Some(Parsed { scheme, userinfo, host, port: port.filter(|p| !p.is_empty()) })
}

/// 자격 증명을 가린 자리에 쓰는 표시.
pub const CREDENTIAL_MASK: &str = "***";

/// `from`부터 구분자(`/`·`\`)를 건너뛴 권한 부분에서 자격 증명이 차지하는 바이트 범위(`@` 앞까지).
/// 비밀번호에 `/`·`?`·`#`을 그대로 쓴 주소는 권한 부분이 일찍 끝나 `@`가 뒤로 밀린다. 이때 `:` 뒤가 포트가 아니면
/// 자격 증명이 잘린 것으로 보고 마지막 `@`까지 모두 가린다.
fn userinfo_span(t: &str, from: usize) -> Option<(usize, usize)> {
    const AT: [char; 2] = ['@', '\u{ff20}'];
    let start = from + (t.len() - from - t[from..].trim_start_matches(['/', '\\']).len());
    let after = &t[start..];
    let auth = &after[..after.find(['/', '\\', '?', '#']).unwrap_or(after.len())];
    if let Some(i) = auth.rfind(AT) {
        return Some((start, start + i));
    }
    let broken = !auth.starts_with('[') && auth.rfind(':').is_some_and(|i| !valid_port(&auth[i + 1..]));
    if broken { after.rfind(AT).map(|i| (start, start + i)) } else { None }
}

/// `user:pass@` 자격 증명 부분을 `***@`로 바꾼 주소(결과 JSON에 원문 비밀번호를 남기지 않는다).
/// 해석에 실패한 주소, `postgresql://` 같은 비웹 스킴, 다른 주소 안에 든 `://user:pass@`까지 모두 가린다.
/// 자격 증명이 없으면 전처리한 주소를 그대로 돌려준다.
pub fn redact_userinfo(raw: &str) -> String {
    let t = normalize_input(raw);
    let mut spans: Vec<(usize, usize)> = Vec::new();
    // 스킴을 생략했거나 `https:\\`처럼 `://`가 아닌 웹 주소의 권한 부분
    let lead = match scheme_of(&t) {
        Some((s, r)) => HIER_SCHEMES.contains(&s.as_str()).then(|| t.len() - r.len()),
        None => (!t.contains("://")).then_some(0),
    };
    spans.extend(lead.and_then(|from| userinfo_span(&t, from)));
    spans.extend(t.match_indices("://").filter_map(|(i, _)| userinfo_span(&t, i + 3)));
    spans.sort_unstable();
    spans.dedup();
    let mut out = String::with_capacity(t.len());
    let mut cur = 0;
    for (s, e) in spans {
        if s >= cur {
            out.push_str(&t[cur..s]);
            out.push_str(CREDENTIAL_MASK);
        }
        cur = cur.max(e);
    }
    out.push_str(&t[cur..]);
    out
}

/// WHATWG URL 규칙의 IPv4 숫자 부분 하나(10진·`0` 시작 8진·`0x` 16진). 숫자가 아니면 None.
/// u32를 넘는 값은 `u64::MAX`로 묶는다(오버플로 없음).
fn ipv4_number(p: &str) -> Option<u64> {
    let (digits, radix) = if let Some(h) = p.strip_prefix("0x").or_else(|| p.strip_prefix("0X")) {
        (h, 16u32)
    } else if p.len() > 1 && p.starts_with('0') {
        (&p[1..], 8u32)
    } else {
        (p, 10u32)
    };
    if digits.is_empty() {
        return if radix == 10 { None } else { Some(0) };
    }
    if !digits.chars().all(|c| c.is_digit(radix)) {
        return None;
    }
    let mut v: u64 = 0;
    for c in digits.chars() {
        v = v * radix as u64 + c.to_digit(radix)? as u64;
        if v > u32::MAX as u64 {
            return Some(u64::MAX);
        }
    }
    Some(v)
}

/// 호스트를 IPv4로 해석한다(네트워크 조회 없음). 도메인이면 None.
/// 숫자 꼴이면 `Some(Ok((정규 바이트, 표준 점 4개 10진이 아니었는지)))`, 숫자 꼴인데 범위를 넘으면 `Some(Err(()))`.
pub fn parse_ipv4(host: &str) -> Option<Result<([u8; 4], bool), ()>> {
    let mut parts: Vec<&str> = host.split('.').collect();
    if parts.len() > 1 && parts.last() == Some(&"") {
        parts.pop();
    }
    // WHATWG: 마지막 부분이 숫자 꼴일 때만 IPv4로 해석한다. 아니면 도메인.
    // `192.168.1.09`처럼 숫자로만 됐지만 8진수로 읽히지 않는 것도 도메인이 아니라 잘못된 IPv4다.
    let last_numeric = parts.last().is_some_and(|l| !l.is_empty() && (l.chars().all(|c| c.is_ascii_digit()) || ipv4_number(l).is_some()));
    if !last_numeric {
        return None;
    }
    if parts.len() > 4 || parts.iter().any(|p| p.is_empty()) {
        return Some(Err(()));
    }
    let mut nums = Vec::with_capacity(parts.len());
    for p in &parts {
        match ipv4_number(p) {
            Some(n) => nums.push(n),
            None => return Some(Err(())),
        }
    }
    let n = nums.len();
    if nums[..n - 1].iter().any(|&x| x > 255) {
        return Some(Err(()));
    }
    let last_max: u64 = 1u64 << (8 * (5 - n as u32));
    if nums[n - 1] >= last_max {
        return Some(Err(()));
    }
    let mut v: u64 = nums[n - 1];
    for (i, x) in nums[..n - 1].iter().enumerate() {
        v += x << (8 * (3 - i as u32));
    }
    let b = (v as u32).to_be_bytes();
    let standard = n == 4 && parts.iter().all(|p| p.len() <= 3 && p.chars().all(|c| c.is_ascii_digit()) && (p.len() == 1 || !p.starts_with('0')));
    Some(Ok((b, !standard)))
}

/// 대괄호 IPv6(`::` 축약, 끝 IPv4 내장, 앞 0 생략)를 16비트 8개로 바꾼다. 존 ID(`%`)·잘못된 꼴은 None.
pub fn parse_ipv6(host: &str) -> Option<[u16; 8]> {
    let x = host.strip_prefix('[')?.strip_suffix(']')?;
    if x.is_empty() || x.contains('%') {
        return None;
    }
    let (head, tail, compressed) = match x.find("::") {
        Some(i) => {
            if x[i + 2..].contains("::") {
                return None;
            }
            (&x[..i], &x[i + 2..], true)
        }
        None => (x, "", false),
    };
    let h = v6_groups(head)?;
    let t = v6_groups(tail)?;
    if !compressed {
        return h.try_into().ok();
    }
    if h.len() + t.len() > 7 {
        return None;
    }
    let mut out = [0u16; 8];
    out[..h.len()].copy_from_slice(&h);
    out[8 - t.len()..].copy_from_slice(&t);
    Some(out)
}

fn v6_groups(s: &str) -> Option<Vec<u16>> {
    if s.is_empty() {
        return Some(Vec::new());
    }
    let parts: Vec<&str> = s.split(':').collect();
    let mut out = Vec::new();
    for (i, p) in parts.iter().enumerate() {
        if p.contains('.') {
            if i != parts.len() - 1 {
                return None;
            }
            let segs: Vec<&str> = p.split('.').collect();
            if segs.len() != 4 {
                return None;
            }
            let mut b = [0u8; 4];
            for (j, sg) in segs.iter().enumerate() {
                if sg.is_empty() || sg.len() > 3 || !sg.chars().all(|c| c.is_ascii_digit()) || (sg.len() > 1 && sg.starts_with('0')) {
                    return None;
                }
                b[j] = u8::try_from(sg.parse::<u16>().ok()?).ok()?;
            }
            out.push(u16::from_be_bytes([b[0], b[1]]));
            out.push(u16::from_be_bytes([b[2], b[3]]));
        } else {
            if p.is_empty() || p.len() > 4 || !p.chars().all(|c| c.is_ascii_hexdigit()) {
                return None;
            }
            out.push(u16::from_str_radix(p, 16).ok()?);
        }
    }
    Some(out)
}

fn private_v4(ip: [u8; 4]) -> bool {
    matches!(ip, [10, ..] | [127, ..] | [0, ..] | [169, 254, ..] | [192, 168, ..])
        || (ip[0] == 172 && (16..=31).contains(&ip[1]))
        || (ip[0] == 100 && (64..=127).contains(&ip[1]))
        || (ip[0] == 198 && (ip[1] == 18 || ip[1] == 19))
        || ip[0] >= 224
}

enum V6Class {
    /// 루프백·미지정·ULA·링크/사이트 로컬·멀티캐스트·사설 IPv4 내장
    Private,
    Public,
    /// 공인 IPv4를 IPv6 꼴로 감싼 주소(위장)
    EmbeddedPublicV4,
    /// 사설·루프백 IPv4를 IPv6 꼴로 감싼 주소(위장 + 사설망)
    EmbeddedPrivateV4,
}

fn classify_v6(g: [u16; 8]) -> V6Class {
    let v4 = |a: u16, b: u16| -> [u8; 4] {
        let (x, y) = (a.to_be_bytes(), b.to_be_bytes());
        [x[0], x[1], y[0], y[1]]
    };
    if g[..7].iter().all(|&x| x == 0) && g[7] <= 1 {
        return V6Class::Private;
    }
    // ::ffff:a.b.c.d(매핑), ::a.b.c.d(호환), ::ffff:0:a.b.c.d(변환), 64:ff9b::a.b.c.d(NAT64)
    let mapped = g[..5].iter().all(|&x| x == 0) && (g[5] == 0xffff || g[5] == 0);
    let translated = g[..4].iter().all(|&x| x == 0) && g[4] == 0xffff && g[5] == 0;
    let nat64 = g[0] == 0x64 && g[1] == 0xff9b && g[2..6].iter().all(|&x| x == 0);
    if mapped || translated || nat64 {
        return if private_v4(v4(g[6], g[7])) { V6Class::EmbeddedPrivateV4 } else { V6Class::EmbeddedPublicV4 };
    }
    let first = g[0];
    if (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80 || (first & 0xffc0) == 0xfec0 || (first & 0xff00) == 0xff00 {
        return V6Class::Private;
    }
    V6Class::Public
}

/// RFC 5952 정규 표기(소문자, 앞 0 생략, 가장 긴 0 묶음(2개 이상) 하나를 `::`로).
pub fn canonical_v6(g: [u16; 8]) -> String {
    let (mut best, mut best_len, mut i) = (usize::MAX, 0usize, 0usize);
    while i < 8 {
        if g[i] == 0 {
            let s = i;
            while i < 8 && g[i] == 0 {
                i += 1;
            }
            if i - s > best_len && i - s >= 2 {
                best = s;
                best_len = i - s;
            }
        } else {
            i += 1;
        }
    }
    let hexs = |r: &[u16]| r.iter().map(|x| format!("{x:x}")).collect::<Vec<_>>().join(":");
    if best == usize::MAX {
        return hexs(&g);
    }
    format!("{}::{}", hexs(&g[..best]), hexs(&g[best + best_len..]))
}

pub fn registrable(host: &str) -> String {
    let labels: Vec<&str> = host.split('.').collect();
    if labels.len() >= 3 {
        let two = labels[labels.len() - 2..].join(".");
        if TWO_LEVEL.contains(&two.as_str()) {
            return labels[labels.len() - 3..].join(".");
        }
    }
    if labels.len() >= 2 {
        labels[labels.len() - 2..].join(".")
    } else {
        host.to_string()
    }
}

fn skeleton(s: &str) -> String {
    s.replace("rn", "m").replace("vv", "w").chars().map(|c| match c {
        '0' => 'o',
        '1' | 'i' | '|' => 'l',
        '3' => 'e',
        '4' => 'a',
        '5' => 's',
        '7' => 't',
        '8' => 'b',
        c => c,
    }).collect()
}

pub fn edit_distance(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + usize::from(a[i - 1] != b[j - 1]));
        }
        prev = cur;
    }
    prev[b.len()]
}

fn script_of(c: char) -> u8 {
    match c as u32 {
        0x41..=0x5A | 0x61..=0x7A | 0xC0..=0x24F => 1,
        0x370..=0x3FF => 2,
        0x400..=0x4FF => 3,
        0xAC00..=0xD7A3 | 0x1100..=0x11FF | 0x3130..=0x318F => 4,
        _ => 0,
    }
}

pub fn check(raw: &str) -> (String, Vec<&'static str>) {
    let mut block: Vec<&'static str> = Vec::new();
    let mut caution: Vec<&'static str> = Vec::new();
    // 읽을 수 없는 주소(빈 호스트·금지 문자·잘못된 대괄호·포트)는 닫힌 실패로 막는다
    let Some(p) = parse(raw) else { return ("block".into(), vec!["URL_UNPARSEABLE"]) };
    match p.scheme.as_str() {
        s if DANGEROUS_SCHEMES.contains(&s) => block.push("DANGEROUS_SCHEME"),
        "http" | "ws" => caution.push("INSECURE_HTTP"),
        "https" | "wss" => {}
        _ => caution.push("UNUSUAL_SCHEME"),
    }
    // 자격 증명은 호스트가 비어 있어도(`redis://user:pw@/0`) 알린다
    if block.is_empty() && p.userinfo {
        block.push("CREDENTIALS_IN_URL");
    }
    if block.contains(&"DANGEROUS_SCHEME") || p.host.is_empty() {
        let v = if block.is_empty() { "caution" } else { "block" };
        let mut r = block;
        r.extend(caution);
        return (v.into(), r);
    }
    if let Some(port) = &p.port {
        if !matches!(port.as_str(), "80" | "443") {
            caution.push("UNUSUAL_PORT");
        }
    }
    let host = p.host.as_str();
    let v4 = if host.starts_with('[') { None } else { parse_ipv4(host) };
    if let Some(r) = v4 {
        match r {
            Ok((ip, obfuscated)) => {
                if obfuscated {
                    block.push("OBFUSCATED_IP");
                }
                if private_v4(ip) {
                    block.push("PRIVATE_NETWORK");
                } else if !obfuscated {
                    caution.push("IP_LITERAL_HOST");
                }
            }
            // 숫자 꼴인데 범위를 넘거나 진법이 깨진 주소: 브라우저는 거절하지만 위장 시도로 막는다
            Err(()) => block.extend(["OBFUSCATED_IP", "URL_UNPARSEABLE"]),
        }
    } else if host.starts_with('[') {
        match parse_ipv6(host) {
            Some(g) => {
                let written = host.trim_start_matches('[').trim_end_matches(']');
                match classify_v6(g) {
                    V6Class::Private => {
                        if canonical_v6(g) != written {
                            block.push("OBFUSCATED_IP");
                        }
                        block.push("PRIVATE_NETWORK");
                    }
                    V6Class::EmbeddedPrivateV4 => {
                        block.push("OBFUSCATED_IP");
                        block.push("PRIVATE_NETWORK");
                    }
                    V6Class::EmbeddedPublicV4 => block.push("OBFUSCATED_IP"),
                    V6Class::Public => caution.push("IP_LITERAL_HOST"),
                }
            }
            // 대괄호 안이 IPv6가 아니면 정상 호스트가 아니다(닫힌 실패)
            None => block.push("URL_UNPARSEABLE"),
        }
    } else if host == "localhost" || [".localhost", ".local", ".internal", ".lan", ".home.arpa", ".corp"].iter().any(|s| host.ends_with(s)) {
        block.push("PRIVATE_NETWORK");
    } else {
        let non_ascii = !host.is_ascii();
        if non_ascii {
            let scripts: std::collections::HashSet<u8> = host.chars().map(script_of).filter(|&s| s != 0).collect();
            if scripts.len() > 1 && (scripts.contains(&2) || scripts.contains(&3)) {
                block.push("MIXED_SCRIPT_HOMOGRAPH");
            } else {
                caution.push("IDN_HOMOGRAPH");
            }
        }
        if host.split('.').any(|l| l.starts_with("xn--")) {
            caution.push("PUNYCODE");
        }
        let reg = registrable(host);
        let tld = host.rsplit('.').next().unwrap_or("");
        if SHORTENERS.contains(&reg.as_str()) || SHORTENERS.contains(&host) {
            caution.push("URL_SHORTENER");
        }
        if RISKY_TLDS.contains(&tld) {
            caution.push("RISKY_TLD");
        }
        let official = |doms: &[&str]| doms.iter().any(|d| reg == *d || host == *d || host.ends_with(&format!(".{d}")));
        let label = reg.split('.').next().unwrap_or("");
        let parts: Vec<&str> = label.split('-').collect();
        let mut lookalike = false;
        let mut contained = false;
        let mut trick = false;
        for (brand, doms) in BRANDS {
            if official(doms) {
                continue;
            }
            // 서브도메인 위장: naver.com.secure-login.xyz
            if doms.iter().any(|d| host.starts_with(&format!("{d}.")) || host.contains(&format!(".{d}."))) {
                trick = true;
            }
            // 양쪽을 같은 골격으로 맞춰 비교한다(`i`가 든 브랜드: sh1nh4n·n3tfl1x·p0l1ce·m1cr0s0ft)
            let sk = skeleton(label);
            let bsk = skeleton(brand);
            let near = |s: &str| {
                let d = edit_distance(s, brand);
                (brand.len() >= 8 && (1..=2).contains(&d)) || ((5..8).contains(&brand.len()) && d == 1)
            };
            if label != *brand && (sk == bsk || near(label) || parts.iter().any(|x| *x != *brand && (skeleton(x) == bsk || near(x)))) {
                lookalike = true;
            } else if label == *brand || parts.contains(brand) || (brand.len() >= 5 && label.contains(brand)) {
                contained = true;
            }
        }
        if trick {
            block.push("BRAND_SUBDOMAIN_TRICK");
        }
        if lookalike {
            block.push("LOOKALIKE_BRAND");
        } else if contained {
            caution.push("BRAND_IN_UNRELATED_DOMAIN");
        }
    }
    let verdict = if !block.is_empty() {
        "block"
    } else if !caution.is_empty() {
        "caution"
    } else {
        "safe"
    };
    let mut reasons = block;
    reasons.extend(caution);
    (verdict.into(), reasons)
}

pub fn check_urls(urls: &[String]) -> Value {
    if urls.len() > MAX_URLS {
        return json!({ "ok": false, "error": "TOO_MANY_URLS", "limit": MAX_URLS, "count": urls.len() });
    }
    let results: Vec<Value> = urls
        .iter()
        .map(|u| {
            let (v, r) = check(u);
            // 판정 사유와 상관없이(해석 실패·비웹 스킴 포함) 자격 증명이 든 주소는 결과에 원문을 남기지 않는다
            let red = redact_userinfo(u);
            let url = if red == normalize_input(u) { u.clone() } else { red };
            json!({ "url": url, "verdict": v, "reasons": r })
        })
        .collect();
    json!({ "ok": true, "results": results })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn verdicts() {
        let v = |u: &str| check(u).0;
        assert_eq!(v("https://www.naver.com/news"), "safe");
        assert_eq!(v("https://m.kakaobank.com"), "safe");
        assert_eq!(v("javascript:alert(1)"), "block");
        assert_eq!(v("https://user:pw@example.com"), "block");
        assert_eq!(v("http://192.168.0.1/admin"), "block");
        assert_eq!(v("http://2130706433/"), "block");
        assert_eq!(v("https://nav3r.com/login"), "block");
        assert_eq!(v("https://naver.com.secure-login.xyz/"), "block");
        assert_eq!(v("https://bit.ly/abc"), "caution");
        assert_eq!(v("https://xn--80ak6aa92e.com"), "caution");
        assert_eq!(v("https://example.com:8443/"), "caution");
        assert_eq!(v("https://kakao-help.top/"), "caution");
        assert_eq!(v("https://gooogle.com"), "block");
        assert_eq!(v("https://paypa1.com"), "block");
        assert_eq!(v("https://github.com/synk"), "safe");
    }

    fn reasons(u: &str) -> Vec<&'static str> {
        check(u).1
    }

    #[test]
    fn host_port_without_scheme_is_not_a_scheme() {
        for u in ["192.168.0.1:8080/admin", "localhost:3000", "10.0.0.1:22"] {
            assert_eq!(check(u).0, "block", "{u}");
            assert!(reasons(u).contains(&"PRIVATE_NETWORK"), "{u}");
        }
        assert_eq!(check("nav3r.com:443/login").0, "block");
        assert!(reasons("nav3r.com:443/login").contains(&"LOOKALIKE_BRAND"));
        let p = parse("localhost:3000").unwrap();
        assert_eq!((p.scheme.as_str(), p.host.as_str(), p.port.as_deref()), ("https", "localhost", Some("3000")));
        // 알려진 위험 스킴은 `//` 없이도 스킴
        assert_eq!(check("JavaScript:alert(1)").0, "block");
        assert_eq!(check("data:text/html,x").0, "block");
        assert_eq!(parse("blob:https://x").unwrap().scheme, "blob");
        assert_eq!(parse("intent:foo").unwrap().scheme, "intent");
        // 숫자로 시작하면 스킴 아님
        assert_eq!(parse("1abc://x").unwrap().scheme, "https");
        // 모르는 이름도 `://`이 붙으면 스킴
        assert_eq!(check("foo://example.com").0, "caution");
        assert!(reasons("foo://example.com").contains(&"UNUSUAL_SCHEME"));
    }

    #[test]
    fn backslash_terminates_authority() {
        let p = parse(r"https://evil.example\@naver.com/").unwrap();
        assert_eq!(p.host, "evil.example");
        assert!(!p.userinfo);
        let p = parse(r"http://127.0.0.1\.naver.com").unwrap();
        assert_eq!(p.host, "127.0.0.1");
        assert_eq!(check(r"http://127.0.0.1\.naver.com").0, "block");
        assert_eq!(parse(r"wss:\\10.0.0.1\x").unwrap().host, "10.0.0.1");
    }

    #[test]
    fn ipv4_normalization() {
        let ok = |h: &str| parse_ipv4(h).unwrap().unwrap();
        assert_eq!(ok("127.1"), ([127, 0, 0, 1], true));
        assert_eq!(ok("192.168.1"), ([192, 168, 0, 1], true));
        assert_eq!(ok("0"), ([0, 0, 0, 0], true));
        assert_eq!(ok("2130706433"), ([127, 0, 0, 1], true));
        assert_eq!(ok("0x7f.1"), ([127, 0, 0, 1], true));
        assert_eq!(ok("0177.0.0.1"), ([127, 0, 0, 1], true));
        assert_eq!(ok("0x7F000001"), ([127, 0, 0, 1], true));
        assert_eq!(ok("8.8.8.8"), ([8, 8, 8, 8], false));
        assert_eq!(ok("8.8.8.8."), ([8, 8, 8, 8], false));
        assert!(parse_ipv4("256.1.1.1").unwrap().is_err());
        assert!(parse_ipv4("1.2.3.4.5").unwrap().is_err());
        assert!(parse_ipv4("4294967296").unwrap().is_err());
        assert!(parse_ipv4("99999999999999999999999").unwrap().is_err());
        assert!(parse_ipv4("example.com").is_none());
        assert!(parse_ipv4("123.com").is_none());
        for u in ["http://127.1/", "http://0/", "http://192.168.1/", "http://0x7f.0.0.1/", "http://017700000001/", "http://2130706433/"] {
            assert_eq!(check(u).0, "block", "{u}");
            let r = reasons(u);
            assert!(r.contains(&"OBFUSCATED_IP") && r.contains(&"PRIVATE_NETWORK"), "{u} {r:?}");
        }
        assert_eq!(check("http://134744072/").0, "block");
        assert_eq!(reasons("http://134744072/"), vec!["OBFUSCATED_IP", "INSECURE_HTTP"]);
        assert_eq!(check("https://8.8.8.8/").0, "caution");
        assert_eq!(check("https://224.0.0.1/").0, "block");
    }

    #[test]
    fn ipv6_normalization() {
        assert_eq!(parse_ipv6("[0:0:0:0:0:0:0:1]"), Some([0, 0, 0, 0, 0, 0, 0, 1]));
        assert_eq!(parse_ipv6("[0::1]"), Some([0, 0, 0, 0, 0, 0, 0, 1]));
        assert_eq!(parse_ipv6("[::ffff:127.0.0.1]"), Some([0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]));
        assert_eq!(parse_ipv6("[1:2:3:4:5:6:7]"), None);
        assert_eq!(parse_ipv6("[1::2::3]"), None);
        assert_eq!(parse_ipv6("[fe80::1%25eth0]"), None);
        assert_eq!(canonical_v6([0, 0, 0, 0, 0, 0, 0, 1]), "::1");
        assert_eq!(canonical_v6([0x2001, 0xdb8, 0, 0, 1, 0, 0, 1]), "2001:db8::1:0:0:1");
        for u in ["http://[0:0:0:0:0:0:0:1]/", "http://[0::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:7f00:1]/", "http://[0000::0001]:8080/"] {
            assert_eq!(check(u).0, "block", "{u}");
            assert!(reasons(u).contains(&"PRIVATE_NETWORK"), "{u}");
            assert!(reasons(u).contains(&"OBFUSCATED_IP"), "{u}");
        }
        assert_eq!(reasons("http://[::1]/"), vec!["PRIVATE_NETWORK", "INSECURE_HTTP"]);
        assert_eq!(check("https://[fd00::1]/").0, "block");
        assert_eq!(check("https://[::ffff:8.8.8.8]/").0, "block");
        assert_eq!(check("https://[2001:4860:4860::8888]/").0, "caution");
    }

    #[test]
    fn too_many_urls_is_explicit_error() {
        let urls: Vec<String> = (0..501).map(|i| format!("https://example.com/{i}")).collect();
        let v = check_urls(&urls);
        assert_eq!(v["ok"], false);
        assert_eq!(v["error"], "TOO_MANY_URLS");
        let v = check_urls(&urls[..500]);
        assert_eq!(v["ok"], true);
        assert_eq!(v["results"].as_array().unwrap().len(), 500);
    }

    #[test]
    fn whatwg_preprocess_and_percent_host() {
        // 앞뒤 C0·공백은 걷고, 안쪽 탭·줄바꿈은 지운 뒤 판정한다
        assert_eq!(normalize_input("\u{0} \t https://na\tv\ne\rr.com/x \u{1f}"), "https://naver.com/x");
        assert_eq!(check("  https://na\tver.com/ ").0, "safe");
        assert_eq!(check("https://nav\n3r.com").0, "block");
        assert_eq!(check("ht\ttps://192.168.0.1/").0, "block");
        // 특수 스킴 호스트의 %xx는 풀어서 본다
        assert_eq!(parse("https://%6eav3r.com/").unwrap().host, "nav3r.com");
        assert!(reasons("https://%6eav3r.com/").contains(&"LOOKALIKE_BRAND"));
        assert!(reasons("http://127%2e0%2e0%2e1/").contains(&"PRIVATE_NETWORK"));
        assert_eq!(check("http://127%2e0%2e0%2e1/").0, "block");
    }

    #[test]
    fn malformed_hosts_fail_closed() {
        for u in [
            "https://",
            "https:///",
            "https://exa mple.com/",
            "https://exa%20mple.com/",
            "https://a%2fb.com/",
            "https://bad%zz.com/",
            "https://bad%.com/",
            "https://%ff%fe.com/",
            "https://a<b.com/",
            "https://a^b.com/",
            "https://a|b.com/",
            "https://[::1]x/",
            "https://[::1]:80x/",
            "https://[::1]abc:80/",
            "https://[::1/",
            "https://[]/",
            "https://[not-ip]/",
            "https://example.com:abc/",
            "https://example.com:99999/",
            "not a url at all",
            "",
        ] {
            assert_eq!(check(u).0, "block", "{u:?}");
            assert!(reasons(u).contains(&"URL_UNPARSEABLE"), "{u:?} {:?}", reasons(u));
        }
        // 정상 포트·빈 포트는 그대로
        assert_eq!(check("https://[2001:4860:4860::8888]:443/").0, "caution");
        assert_eq!(parse("https://example.com:/").unwrap().port, None);
        assert_eq!(check("https://example.com:443/").0, "safe");
    }

    #[test]
    fn lookalike_skeleton_both_sides() {
        for u in ["https://sh1nh4n.com", "https://n3tfl1x.com", "https://p0l1ce.com", "https://m1cr0s0ft.com", "https://login-n3tfl1x.com", "https://appie.com"] {
            assert_eq!(check(u).0, "block", "{u}");
            assert!(reasons(u).contains(&"LOOKALIKE_BRAND"), "{u} {:?}", reasons(u));
        }
        assert_eq!(check("https://www.shinhan.com").0, "safe");
        assert_eq!(check("https://www.netflix.com").0, "safe");
    }

    #[test]
    fn public_ipv6_non_canonical_same_verdict() {
        let a = check("https://[2001:4860:4860:0:0:0:0:8888]/");
        let b = check("https://[2001:4860:4860::8888]/");
        assert_eq!(a, b);
        assert_eq!(a.0, "caution");
        assert_eq!(check("https://[2001:4860:4860:0000:0000:0000:0000:8888]/"), b);
        assert_eq!(check("https://[2001:4860:4860:0:0:0:0:8888]:443/"), b);
    }

    #[test]
    fn credentials_are_redacted_in_results() {
        let urls: Vec<String> = ["https://user:pa55w0rd@example.com/x", "https://naver.com@evil.example", "http://a:b@c:d@192.168.0.1/?q=@x", " https://us\ter:se\tcret@example.com ", "https://example.com/@x"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let v = check_urls(&urls);
        let r = v["results"].as_array().unwrap();
        assert_eq!(r[0]["url"], "https://***@example.com/x");
        assert_eq!(r[0]["verdict"], "block");
        assert_eq!(r[1]["url"], "https://***@evil.example");
        assert_eq!(r[2]["url"], "http://***@192.168.0.1/?q=@x");
        assert_eq!(r[3]["url"], "https://***@example.com");
        for x in r {
            let s = x["url"].as_str().unwrap();
            assert!(!s.contains("pa55w0rd") && !s.contains("secret") && !s.contains("se\tcret"), "{s}");
        }
        // 자격 증명이 없으면 원문 그대로
        assert_eq!(r[4]["url"], "https://example.com/@x");
        assert_eq!(redact_userinfo(r"https:\u:p@host\x"), r"https:\***@host\x");
    }

    #[test]
    fn credentials_are_redacted_even_when_unparseable_or_non_web() {
        let shown = |u: &str| check_urls(&[u.to_string()])["results"][0]["url"].as_str().unwrap().to_string();
        for (u, want) in [
            ("postgresql://admin:S3cret@db.example:5432/app", "postgresql://***@db.example:5432/app"),
            ("jdbc:mysql://root:S3cret@db.example/x", "jdbc:mysql://***@db.example/x"),
            ("https://user:S3cret@exa mple.com/", "https://***@exa mple.com/"),
            ("https://user:S3cret@host:99999/", "https://***@host:99999/"),
            ("https://user:S3/cr?et#x@example.com/", "https://***@example.com/"),
            ("redis://:S3/cret@cache.example", "redis://***@cache.example"),
            ("user:S3cret@example.com/x", "***@example.com/x"),
            ("view-source:https://user:S3cret@example.com", "view-source:https://***@example.com"),
            ("https://example.com/?next=https://user:S3cret@evil.example/", "https://example.com/?next=https://***@evil.example/"),
            ("https://user:S3cret＠example.com/", "https://***＠example.com/"),
        ] {
            assert_eq!(shown(u), want);
        }
        for same in ["mailto:help@example.com", "https://[::1]/@x", "https://example.com:8443/@x", "https://example.com/a@b", " https://example.com "] {
            assert_eq!(shown(same), same);
        }
    }

    #[test]
    fn full_width_and_cjk_dots_are_normalized() {
        assert_eq!(parse("https://ｌｏｃａｌｈｏｓｔ/").unwrap().host, "localhost");
        assert_eq!(parse("https://ＮＡＶＥＲ．ｃｏｍ/").unwrap().host, "naver.com");
        assert_eq!(parse("https://ａ－１.com/").unwrap().host, "a-1.com");
        for u in ["http://ｌｏｃａｌｈｏｓｔ/", "http://127。0。0。1/", "http://127．0．0．1/", "http://127｡0｡0｡1/", "http://１９２.１６８.０.１/", "http://127%E3%80%820.0.1/"] {
            assert_eq!(check(u).0, "block", "{u}");
            assert!(reasons(u).contains(&"PRIVATE_NETWORK"), "{u} {:?}", reasons(u));
        }
        assert!(reasons("https://ｎav3r.com/").contains(&"LOOKALIKE_BRAND"));
        assert!(reasons("https://naver。com。evil.xyz/").contains(&"BRAND_SUBDOMAIN_TRICK"));
        assert_eq!(check("https://www。naver。com/").0, "safe");
        // 정규화 뒤 금지 문자가 되면 닫힌 실패
        assert_eq!(reasons("https://a／b.com/"), vec!["URL_UNPARSEABLE"]);
    }

    #[test]
    fn non_web_authority_schemes_get_same_host_checks() {
        let pw = ["p", "w"].concat();
        // 자격 증명 + 사설망
        for u in [format!("postgres://user:{pw}@10.0.0.1/db"), format!("sftp://user:{pw}@192.168.0.5/x"), format!("redis://:{pw}@127.0.0.1:6379/0")] {
            let r = reasons(&u);
            assert_eq!(check(&u).0, "block", "{u}");
            for want in ["CREDENTIALS_IN_URL", "PRIVATE_NETWORK", "UNUSUAL_SCHEME"] {
                assert!(r.contains(&want), "{u} {r:?}");
            }
        }
        // 숨긴 IP·잘못된 8진 옥텟·로컬 이름
        assert!(reasons("ssh://0x7f.1/").contains(&"OBFUSCATED_IP"));
        assert!(reasons("smb://127.0.0.08/share").contains(&"URL_UNPARSEABLE"));
        assert!(reasons("mongodb://db.internal/app").contains(&"PRIVATE_NETWORK"));
        assert!(reasons("ssh://[::1]/").contains(&"PRIVATE_NETWORK"));
        // 호스트가 비어도 자격 증명은 알린다, 빈 호스트만이면 caution
        assert_eq!(check(&format!("redis://user:{pw}@/0")).0, "block");
        assert_eq!(check("foo:///path"), ("caution".to_string(), vec!["UNUSUAL_SCHEME"]));
        // 공개 호스트면 caution(UNUSUAL_SCHEME)만, 비웹 스킴의 `\`는 구분자가 아니므로 호스트에 남으면 닫힌 실패
        assert_eq!(check("sftp://files.example.com/x"), ("caution".to_string(), vec!["UNUSUAL_SCHEME"]));
        assert_eq!(check(r"ssh://evil.example\@10.0.0.1/").0, "block");
        // 위험 스킴은 권한 부분을 읽지 않는다
        assert_eq!(reasons("file://server/share"), vec!["DANGEROUS_SCHEME"]);
        let p = parse("postgres://u@db.example:5432/app").unwrap();
        assert_eq!((p.userinfo, p.host.as_str(), p.port.as_deref()), (true, "db.example", Some("5432")));
    }

    #[test]
    fn broken_numeric_ipv4_fails_closed() {
        for h in ["192.168.1.09", "1.2.3.08", "08", "0.0.0.0999", "1.2.3.256", "example.09"] {
            assert!(parse_ipv4(h).is_some_and(|r| r.is_err()), "{h}");
            let u = format!("https://{h}/");
            assert_eq!(check(&u).0, "block", "{u}");
            assert!(reasons(&u).contains(&"URL_UNPARSEABLE"), "{u}");
        }
        assert!(parse_ipv4("09a.com").is_none());
        assert!(parse_ipv4("1.2.3.example").is_none());
    }
}
