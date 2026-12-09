//! Gitleaks(MIT) 규칙 체계를 옮긴 API 키·비밀키 규칙 20종 + 문맥 일반 규칙.
//! Rust `regex`(선형 시간) + 앞뒤 경계 직접 검사 + Shannon 엔트로피로 `sk-telecom`, `mask-icon`, `task-list` 오탐을 막는다.
use regex::Regex;
use std::sync::OnceLock;

pub struct Rule {
    pub id: &'static str,
    pub label: &'static str,
    pattern: &'static str,
    /// 값 그룹 번호(0이면 전체).
    group: usize,
    /// 값의 최소 Shannon 엔트로피(비트/글자). 0이면 검사 안 함.
    min_entropy: f64,
    /// 값이 무작위 토큰다워야 하는지(숫자 또는 대소문자 섞임). 고유 접두가 강한 규칙은 끈다.
    need_digit: bool,
}

pub const RULES: &[Rule] = &[
    Rule { id: "openai-project-key", label: "OpenAI 키", pattern: r"sk-(?:proj|svcacct|admin)-[A-Za-z0-9_\-]{20,}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "openai-legacy-key", label: "OpenAI 키", pattern: r"sk-[A-Za-z0-9]{32,64}", group: 0, min_entropy: 3.5, need_digit: true },
    Rule { id: "anthropic-api-key", label: "Anthropic 키", pattern: r"sk-ant-(?:api|admin|sid)\d{2}-[A-Za-z0-9_\-]{20,}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "aws-access-key-id", label: "AWS 키", pattern: r"(?:AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}", group: 0, min_entropy: 2.5, need_digit: false },
    Rule { id: "aws-secret-access-key", label: "AWS 비밀키", pattern: r#"(?i)aws_?secret_?access_?key["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})"#, group: 1, min_entropy: 3.5, need_digit: false },
    Rule { id: "github-pat", label: "GitHub 토큰", pattern: r"gh[pousr]_[A-Za-z0-9]{36,255}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "github-fine-grained-pat", label: "GitHub 토큰", pattern: r"github_pat_[A-Za-z0-9_]{60,255}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "gitlab-pat", label: "GitLab 토큰", pattern: r"glpat-[A-Za-z0-9_\-]{20,}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "slack-token", label: "Slack 토큰", pattern: r"xox[baprse]-[0-9]{8,13}-[A-Za-z0-9\-]{8,}", group: 0, min_entropy: 2.8, need_digit: true },
    Rule { id: "slack-webhook", label: "Slack 웹훅", pattern: r"https://hooks\.slack\.com/(?:services|workflows)/T[A-Z0-9]{6,}/[A-Z0-9]{6,}/[A-Za-z0-9]{16,}", group: 0, min_entropy: 0.0, need_digit: false },
    Rule { id: "stripe-key", label: "Stripe 키", pattern: r"(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,99}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "gcp-api-key", label: "Google 키", pattern: r"AIza[0-9A-Za-z_\-]{35}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "huggingface-token", label: "Hugging Face 토큰", pattern: r"hf_[A-Za-z0-9]{34,40}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "npm-token", label: "npm 토큰", pattern: r"npm_[A-Za-z0-9]{36}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "sendgrid-key", label: "SendGrid 키", pattern: r"SG\.[A-Za-z0-9_\-]{22}\.[A-Za-z0-9_\-]{43}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "twilio-key", label: "Twilio 키", pattern: r"SK[0-9a-f]{32}", group: 0, min_entropy: 3.0, need_digit: true },
    Rule { id: "telegram-bot-token", label: "텔레그램 봇 토큰", pattern: r"[0-9]{8,10}:AA[A-Za-z0-9_\-]{33}", group: 0, min_entropy: 3.0, need_digit: true },
    Rule { id: "discord-webhook", label: "Discord 웹훅", pattern: r"https://(?:canary\.|ptb\.)?discord(?:app)?\.com/api/webhooks/[0-9]{6,}/[A-Za-z0-9_\-]{40,}", group: 0, min_entropy: 0.0, need_digit: false },
    Rule { id: "private-key", label: "개인 키", pattern: r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----", group: 0, min_entropy: 0.0, need_digit: false },
    Rule { id: "jwt", label: "JWT 토큰", pattern: r"eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}", group: 0, min_entropy: 3.0, need_digit: false },
    Rule { id: "generic-api-key", label: "비밀키", pattern: r#"(?i)(?:api[_\-]?key|apikey|secret[_\-]?key|client[_\-]?secret|access[_\-]?token|auth[_\-]?token|private[_\-]?token)["']?\s*[:=]\s*["']?([A-Za-z0-9_\-+/=.]{20,128})"#, group: 1, min_entropy: 3.6, need_digit: true },
];

fn compiled() -> &'static Vec<Regex> {
    static C: OnceLock<Vec<Regex>> = OnceLock::new();
    C.get_or_init(|| RULES.iter().map(|r| Regex::new(r.pattern).expect("secret rule")).collect())
}

/// 개인 키 블록 끝 줄.
fn pem_end() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"\A-----END (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----").expect("pem end"))
}

/// 개인 키 본문을 살펴볼 최대 길이.
const MAX_PEM_BODY: usize = 64 * 1024;

/// PEM 머리 줄(`Proc-Type: 4,ENCRYPTED`, `DEK-Info: ...`, `Comment: ...`, `Version: ...`)인지.
fn pem_header_line(t: &str) -> bool {
    ["Proc-Type:", "DEK-Info:", "Comment:", "Version:", "Hash:", "Charset:"].iter().any(|h| t.starts_with(h))
}

fn base64_token(t: &str) -> bool {
    !t.is_empty() && t.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/' | b'=' | b'-' | b'_'))
}

/// `-----BEGIN ... PRIVATE KEY-----` 머리 뒤로 키 블록의 끝을 찾는다.
/// 짝 `-----END ...-----`가 있으면 그 끝까지, 없으면 뒤따르는 Base64 본문 줄들의 끝까지 넓혀 키 본문이 평문으로 남지 않게 한다.
/// 줄 구분은 실제 줄바꿈과 JSON 안의 글자 그대로 `\n`·`\r`를 모두 받는다.
fn private_key_block_end(text: &str, header_end: usize) -> usize {
    let b = text.as_bytes();
    // 한글 등 여러 바이트 글자 한가운데서 자르면 `text[pos..le]`가 터지므로 글자 경계로 내린다(floor_char_boundary 같은 뜻).
    let mut limit = header_end.saturating_add(MAX_PEM_BODY).min(b.len());
    while limit > header_end && !text.is_char_boundary(limit) {
        limit -= 1;
    }
    let is_break = |i: usize| b[i] == b'\n' || b[i] == b'\r' || (b[i] == b'\\' && matches!(b.get(i + 1), Some(b'n' | b'r')));
    let mut end = header_end;
    let mut pos = header_end;
    let mut blank = 0usize;
    while pos < limit {
        let mut le = pos;
        while le < limit && !is_break(le) {
            le += 1;
        }
        // CRLF(실제 또는 글자 그대로 `\r\n`)는 줄바꿈 하나로 센다.
        let next = if le >= limit {
            limit
        } else if b[le] == b'\\' {
            if b.get(le + 1) == Some(&b'r') && b.get(le + 2) == Some(&b'\\') && b.get(le + 3) == Some(&b'n') {
                le + 4
            } else {
                le + 2
            }
        } else if b[le] == b'\r' && b.get(le + 1) == Some(&b'\n') {
            le + 2
        } else {
            le + 1
        };
        let line = &text[pos..le];
        let t = line.trim();
        if t.is_empty() {
            blank += 1;
            if blank > 2 {
                break;
            }
            pos = next;
            continue;
        }
        blank = 0;
        if pem_header_line(t) {
            end = pos + line.trim_end().len();
            pos = next;
            continue;
        }
        // 줄 안의 낱말(빈칸·탭 구분)을 차례로 본다.
        let mut tokens: Vec<(usize, &str)> = Vec::new();
        let mut at = 0usize;
        for part in line.split([' ', '\t']) {
            if !part.is_empty() {
                tokens.push((pos + at, part));
            }
            at += part.len() + 1;
        }
        let mut line_end = None;
        let mut long = false;
        for &(off, tok) in &tokens {
            if tok.starts_with("-----END") {
                return match pem_end().find(&text[off..]) {
                    Some(m) => off + m.end(),
                    // 짝이 맞지 않는 END 줄: 그 앞까지 넓힌 끝을 쓴다
                    None => line_end.unwrap_or(end),
                };
            }
            if !base64_token(tok) {
                return line_end.unwrap_or(end);
            }
            long |= tok.len() >= 40;
            line_end = Some(off + tok.len());
        }
        // 낱말이 여럿인데 모두 짧으면 보통 문장이다(본문 줄이 아니다).
        if tokens.len() > 1 && !long {
            break;
        }
        if let Some(e) = line_end {
            end = e;
        }
        pos = next;
    }
    end
}

#[derive(Debug, Clone)]
pub struct SecretHit {
    pub rule: &'static str,
    pub label: &'static str,
    pub start: usize,
    pub end: usize,
}

pub fn shannon_entropy(s: &str) -> f64 {
    let mut counts = std::collections::HashMap::new();
    let mut n = 0usize;
    for c in s.chars() {
        *counts.entry(c).or_insert(0usize) += 1;
        n += 1;
    }
    if n == 0 {
        return 0.0;
    }
    counts.values().fold(0.0, |acc, &c| {
        let p = c as f64 / n as f64;
        acc - p * p.log2()
    })
}

fn is_word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// `at` 바로 앞이 글자 그대로의 탈출 문자(`\n`·`\r`·`\t`, 앞 역슬래시가 홀수 개)인지. JSON 안 `"...\nsk-..."`는 낱말 경계다.
fn after_escape(b: &[u8], at: usize) -> bool {
    if at < 2 || !matches!(b[at - 1], b'n' | b'r' | b't') {
        return false;
    }
    let slashes = b[..at - 1].iter().rev().take_while(|&&c| c == b'\\').count();
    slashes % 2 == 1
}

/// 자리표시자(예: `YOUR_API_KEY`, `xxxx`, `<token>`)인지.
fn placeholder(v: &str) -> bool {
    let l = v.to_ascii_lowercase();
    ["your", "example", "xxxx", "placeholder", "changeme", "dummy", "sample", "redacted", "<", "${", "{{"]
        .iter()
        .any(|p| l.contains(p))
        || v.chars().collect::<std::collections::HashSet<_>>().len() <= 3
}

/// 글 안의 비밀키 자리를 찾는다(겹치면 앞 규칙 우선).
pub fn find(text: &str) -> Vec<SecretHit> {
    let bytes = text.as_bytes();
    let mut hits: Vec<SecretHit> = Vec::new();
    for (rule, re) in RULES.iter().zip(compiled().iter()) {
        for caps in re.captures_iter(text) {
            let Some(m) = caps.get(rule.group) else { continue };
            let whole = caps.get(0).unwrap();
            // 앞뒤 경계: 값 바로 앞뒤가 낱말 글자이면 더 긴 낱말의 일부다.
            if rule.group == 0 {
                // 낱말 글자로 시작하지 않는 규칙(`-----BEGIN ...`)은 앞 글자가 낱말이어도 경계로 본다.
                let starts_word = whole.as_str().as_bytes().first().is_some_and(|&c| is_word(c));
                if starts_word && whole.start() > 0 && is_word(bytes[whole.start() - 1]) && !after_escape(bytes, whole.start()) {
                    continue;
                }
                if whole.end() < bytes.len() && is_word(bytes[whole.end()]) && !rule.pattern.ends_with("-----") {
                    continue;
                }
            }
            let v = m.as_str();
            // 무작위 토큰다움: 숫자가 있거나 대소문자가 섞여 있어야 한다(보통 낱말 오탐 방지). 일반 규칙은 숫자 필수.
            let digit = v.bytes().any(|b| b.is_ascii_digit());
            let mixed = v.bytes().any(|b| b.is_ascii_uppercase()) && v.bytes().any(|b| b.is_ascii_lowercase());
            if rule.need_digit && !(digit || (mixed && rule.id != "generic-api-key")) {
                continue;
            }
            if rule.min_entropy > 0.0 && shannon_entropy(v) < rule.min_entropy {
                continue;
            }
            if rule.id == "generic-api-key" && placeholder(v) {
                continue;
            }
            let end = if rule.id == "private-key" { private_key_block_end(text, m.end()) } else { m.end() };
            // 겹침: 앞 규칙 우선이되, 더 넓은 자리(개인 키 블록 · 웹훅 등)는 안쪽의 작은 자리를 흡수한다.
            let ov: Vec<usize> = (0..hits.len()).filter(|&j| m.start() < hits[j].end && end > hits[j].start).collect();
            if ov.iter().any(|&j| hits[j].end - hits[j].start >= end - m.start()) {
                continue;
            }
            let start = ov.iter().map(|&j| hits[j].start).fold(m.start(), usize::min);
            let end = ov.iter().map(|&j| hits[j].end).fold(end, usize::max);
            for &j in ov.iter().rev() {
                hits.remove(j);
            }
            hits.push(SecretHit { rule: rule.id, label: rule.label, start, end });
        }
    }
    hits.sort_by_key(|h| h.start);
    hits
}

/// 화면용 마스킹: 앞 4자와 뒤 2자만 남긴다(`sk-pr••••9a`).
pub fn mask_preview(v: &str) -> String {
    let chars: Vec<char> = v.chars().collect();
    if chars.len() <= 8 {
        return "••••".into();
    }
    let head: String = chars[..5].iter().collect();
    let tail: String = chars[chars.len() - 2..].iter().collect();
    format!("{head}••••{tail}")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn guards() {
        for fp in ["sk-telecom-2024-plan", "mask-icon", "task-list", "sk-telecom-mobile-app-store-account", "<link rel=\"mask-icon\" href=\"x.svg\">", "- [ ] task-list item"] {
            assert!(find(fp).is_empty(), "false positive: {fp}");
        }
        let k = format!("key: {}proj-{}", "sk-", "Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z");
        assert_eq!(find(&k).len(), 1);
        assert_eq!(mask_preview("sk-proj-abc123xyz9a"), "sk-pr••••9a");
    }

    const BODY1: &str = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj";
    const BODY2: &str = "MIIEowIBAAKCAQEAyZx3mN8pQ2rT5vW7yB9cD1eF3gH5iJ7kL9mN1oP3qR5sT7u";

    /// 시험용 PEM 머리·꼬리 줄을 실행 중에 조립한다(소스에 통짜 머리 줄을 남기지 않는다).
    fn pem_begin(kind: &str) -> String {
        let sp = if kind.is_empty() { "" } else { " " };
        format!("-----BEG{}{sp}{kind} PRIV{} KEY-----", "IN", "ATE")
    }
    fn pem_end(kind: &str) -> String {
        let sp = if kind.is_empty() { "" } else { " " };
        format!("-----EN{}{sp}{kind} PRIV{} KEY-----", "D", "ATE")
    }

    fn only_key(t: &str) -> &str {
        let h = find(t);
        assert_eq!(h.len(), 1, "{t}");
        assert_eq!(h[0].rule, "private-key");
        &t[h[0].start..h[0].end]
    }

    #[test]
    fn private_key_block_covers_body_to_end_line() {
        let (b, e) = (pem_begin("RSA"), pem_end("RSA"));
        let key = format!("{b}\n{BODY1}\n{BODY2}\nAbC=\n{e}");
        let t = format!("설정:\n{key}\n다음 줄 문장");
        assert_eq!(only_key(&t), key);
        // CRLF + 암호화 머리 줄
        let enc = format!("{b}\r\nProc-Type: 4,ENCRYPTED\r\nDEK-Info: AES-128-CBC,0A1B2C3D\r\n\r\n{BODY1}\r\n{e}");
        assert_eq!(only_key(&format!("{enc}\r\n끝")), enc);
        // JSON 안의 글자 그대로 \n
        let js = format!("{}\\n{BODY1}\\n{BODY2}\\n{}", pem_begin(""), pem_end(""));
        let t = format!("{{\"private_key\": \"{js}\\n\", \"client\": \"x\"}}");
        assert_eq!(only_key(&t), js);
        // 줄바꿈이 빈칸으로 바뀐 한 줄 형태
        let one = format!("{} {BODY1} {BODY2} {}", pem_begin("OPENSSH"), pem_end("OPENSSH"));
        assert_eq!(only_key(&format!("키: {one} 끝")), one);
        // 키 두 개는 각각 따로 잡히고 서로를 넘지 않는다
        let two = format!("{key}\n중간 문장입니다.\n{key}");
        let h = find(&two);
        assert_eq!(h.len(), 2);
        assert_eq!(&two[h[0].start..h[0].end], key);
    }

    #[test]
    fn private_key_without_end_covers_following_base64_lines() {
        let t = format!("{}\n{BODY1}\n{BODY2}\nthanks for the help", pem_begin("EC"));
        let k = only_key(&t);
        assert!(k.ends_with(BODY2), "{k}");
        assert!(!t[t.find(k).unwrap() + k.len()..].contains("MII"));
        // 머리 줄만 있으면 머리 줄만
        let head = pem_begin("");
        assert_eq!(only_key(&head), head);
    }

    #[test]
    fn korean_text_near_body_limit_does_not_panic() {
        // 본문 상한(64KiB)이 한글 글자 한가운데 걸려도 터지지 않는다
        for pad in 0..3 {
            let mut t = format!("{}\n", pem_begin(""));
            t.push_str(&"A".repeat(pad));
            while t.len() < MAX_PEM_BODY + 200 {
                t.push('가');
            }
            let h = find(&t);
            assert_eq!(h.len(), 1);
            assert_eq!(h[0].rule, "private-key");
        }
    }

    #[test]
    fn escaped_newline_is_word_boundary() {
        let owned = format!("{}proj-{}", "sk-", "Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z");
        let key = owned.as_str();
        // 글자 그대로의 `\n`·`\r`·`\t`, 역슬래시 3개(홀수) + n
        for pre in ["\\n", "\\r", "\\t", "x\\\\\\n"] {
            let t = format!("{{\"v\": \"first{pre}{key}\"}}");
            let h = find(&t);
            assert_eq!(h.len(), 1, "{t}");
            assert_eq!(&t[h[0].start..h[0].end], key);
        }
        // 역슬래시가 짝수면 탈출 문자가 아니다(`\\` 뒤 낱말 글자 n)
        assert!(find(&format!("x\\\\n{key}")).is_empty());
        // 그냥 낱말 글자 뒤는 여전히 경계가 아니다
        assert!(find(&format!("abc{key}")).is_empty());
    }

    #[test]
    fn private_key_after_word_char_and_absorbs_inner_hits() {
        let (b, e) = (pem_begin(""), pem_end(""));
        let key = format!("{b}\n{BODY1}\n{e}");
        // `-`로 시작하는 머리 줄은 앞이 낱말 글자여도 잡는다
        assert_eq!(only_key(&format!("value{key}")), key);
        // 본문 안에 다른 규칙(Twilio 꼴) 값이 있어도 블록 전체 하나로 잡는다
        let inner = format!("{}{}", "SK", "0123456789abcdef0123456789abcdef");
        let k2 = format!("{b}\n{inner}\n{BODY1}\n{e}");
        assert_eq!(only_key(&format!("키 {k2} 끝")), k2);
    }
}
