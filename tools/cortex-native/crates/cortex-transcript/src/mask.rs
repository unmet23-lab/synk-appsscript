use super::INVALID;
use rayon::prelude::*;
use regex::{Regex, RegexSet};
use serde_json::Value;
use std::{collections::HashSet, sync::LazyLock};

const HIDE: &str = "[지움]";
const PHONE: &str = "[전화]";
const MAIL: &str = "[메일]";
type Span = (usize, usize, &'static str);

// ECMAScript \s includes BOM but not NEL. Restrict case folding to ASCII.
fn re(pattern: &str) -> Regex {
    Regex::new(
        &pattern
            .replace(
                "@H",
                r"[\t\x0B\x0C \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]",
            )
            .replace(
                "@S",
                r"\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
            ),
    )
    .unwrap()
}
macro_rules! rx {
    ($s:expr) => {{
        static R: LazyLock<Regex> = LazyLock::new(|| re($s));
        &*R
    }};
}

// Supersets only. Every key assignment contains ':' or '=', every number
// has a consecutive triple, and long mixed tokens have a 32-byte run.
static CANDIDATE: LazyLock<RegexSet> = LazyLock::new(|| {
    RegexSet::new([
        r"@|[0-9]{3}|[A-Za-z0-9+_=-]{32}",
        r"(?i-u:key|token|secret|passwd|pwd)|(?i-u:api)키|토큰|[?&#]",
        r"-----BEGIN |[spr]k-|gh[pousr]_|github_pat_|xox[abprs]-|AIza|AKIA|ya29\.|glpat-|hf_|eyJ",
        r"(?i-u:bearer|basic|password)|비밀번호|비번|암호",
    ])
    .unwrap()
});

pub fn batch(p: &Value) -> Result<Value, String> {
    let texts = p["texts"].as_array().ok_or(INVALID)?;
    let one = |v: &Value| {
        v.as_str()
            .map(|s| Value::String(mask(s)))
            .ok_or_else(|| INVALID.to_owned())
    };
    let values = if texts.len() < 2 {
        texts.iter().map(one).collect::<Result<Vec<_>, _>>()?
    } else {
        texts.par_iter().map(one).collect::<Result<Vec<_>, _>>()?
    };
    Ok(Value::Array(values))
}

fn mask(s: &str) -> String {
    if !CANDIDATE.is_match(s) {
        return s.to_owned();
    }
    let limit = (8_000_000 / (s.encode_utf16().count() + 1)).clamp(8, 64);
    let mut text = s.to_owned();
    for _ in 0..limit {
        let spans = ranges(&text);
        if spans.is_empty() {
            break;
        }
        let next = replace(&text, &spans);
        if text == next {
            break;
        }
        text = next;
    }
    text
}

fn sort(spans: &mut [Span]) {
    spans.sort_by_key(|&(a, b, _)| (a, std::cmp::Reverse(b)));
}

fn union(spans: &[Span], touch: bool) -> Vec<Span> {
    let mut out: Vec<Span> = Vec::new();
    for &(a, b, label) in spans {
        if let Some(last) = out.last_mut() {
            if a < last.1 || (touch && a == last.1) {
                last.1 = last.1.max(b);
                continue;
            }
        }
        out.push((a, b, label));
    }
    out
}

fn replace(s: &str, spans: &[Span]) -> String {
    let mut out = String::with_capacity(s.len());
    let mut pos = 0;
    let mut iter = spans.iter().copied().peekable();
    while let Some((start, first, label)) = iter.next() {
        let mut end = first;
        let (mut mixed, mut tie) = (false, false);
        while let Some((a, b, c)) = iter.next_if(|x| x.0 < end) {
            mixed |= c != label;
            tie |= c != label && a == start && b == first;
            end = end.max(b);
        }
        out.push_str(&s[pos..start]);
        out.push_str(if mixed && (first != end || tie) {
            HIDE
        } else {
            label
        });
        pos = end;
    }
    out.push_str(&s[pos..]);
    out
}

// A failed lookbehind must allow a later match inside the rejected run.
fn bounded(
    s: &str,
    r: &Regex,
    label: &'static str,
    before: fn(u8) -> bool,
    after: fn(u8) -> bool,
    out: &mut Vec<Span>,
) {
    let mut at = 0;
    while let Some(m) = r.find_at(s, at) {
        let a = m.start();
        let b = m.end();
        if (a > 0 && before(s.as_bytes()[a - 1])) || s.as_bytes().get(b).is_some_and(|c| after(*c))
        {
            at = a + 1;
            // Token alternatives start with ASCII. Skip consecutive
            // impossible starts inside a very long alphanumeric run.
            while at < s.len() && before(s.as_bytes()[at - 1]) {
                at += 1;
            }
            continue;
        }
        out.push((a, b, label));
        at = b;
    }
}

fn pem(s: &str, out: &mut Vec<Span>) {
    let begin = rx!(r"-----BEGIN [A-Z ]+-----");
    let end = rx!(r"-----END [A-Z ]+-----");
    let chunk = rx!(r"^(?:[@S>]|\\+[rn])*([A-Za-z0-9+/]+)(=*)");
    for m in begin.find_iter(s) {
        let tail = &s[m.end()..];
        let until = tail.find("-----BEGIN ").unwrap_or(tail.len());
        if let Some(e) = end.find(&tail[..until]) {
            out.push((m.start(), m.end() + e.end(), HIDE));
        }
        let mut at = m.end();
        while let Some(c) = chunk.captures(&s[at..]) {
            let n = c[1].len();
            let pad = c[2].len();
            // The JS negative lookahead also rejects a letter immediately
            // after '=' padding. It is not a separate base64 block.
            if pad > 2
                || s.as_bytes()
                    .get(at + c[0].len())
                    .is_some_and(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
            {
                break;
            }
            if n < 20 {
                if at > m.end() && n >= 2 && pad >= 1 {
                    at += c[0].len();
                }
                break;
            }
            at += c[0].len();
        }
        out.push((m.start(), at, HIDE));
    }
}

fn ranges(s: &str) -> Vec<Span> {
    let mut spans = Vec::new();
    let alpha = |c: u8| c.is_ascii_alphanumeric();
    let never = |_: u8| false;
    if s.contains("-----BEGIN ") {
        pem(s, &mut spans);
    }
    for r in [
        rx!(r"(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}"),
        rx!(
            r"gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[abprs]-[A-Za-z0-9-]{8,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,}|ya29\.[0-9A-Za-z_-]{10,}|glpat-[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{20,}"
        ),
        rx!(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{4,})?"),
    ] {
        bounded(s, r, HIDE, alpha, never, &mut spans);
    }
    let bearer = rx!(r"(?i-u:bearer|basic)@H+([A-Za-z0-9._~+/=-]{8,})");
    let mut at = 0;
    while let Some(c) = bearer.captures_at(s, at) {
        let a = c.get(0).unwrap().start();
        if a != 0 && alpha(s.as_bytes()[a - 1]) {
            at = a + 1;
            continue;
        }
        let m = c.get(1).unwrap();
        spans.push((m.start(), m.end(), HIDE));
        at = m.end();
    }
    sort(&mut spans);
    let starts: HashSet<_> = union(&spans, false).iter().map(|x| x.0).collect();
    if s.contains('@') {
        for m in rx!(r"(?-u:[\w.+-]+(?:@[\w-]+(?:\.[\w-]+)+)?)").find_iter(s) {
            if m.as_str().contains('@') {
                spans.push((m.start(), m.end(), MAIL));
            }
        }
    }
    let digit = |c: u8| c.is_ascii_digit();
    let dot = |c: u8| c.is_ascii_digit() || c == b'.';
    bounded(
        s,
        rx!(r"(?:\+82(?:[-.]|@H)?|0)1[016789](?:[-.]|@H)?[0-9]{3,4}(?:[-.]|@H)?[0-9]{4}"),
        PHONE,
        dot,
        dot,
        &mut spans,
    );
    bounded(
        s,
        rx!(r"0[0-9]{1,2}-[0-9]{3,4}-[0-9]{4}"),
        PHONE,
        |c| c.is_ascii_digit() || matches!(c, b'.' | b'-'),
        |c| c.is_ascii_digit() || c == b'-',
        &mut spans,
    );
    bounded(
        s,
        rx!(r"[0-9]{6}-?[1-4][0-9]{6}"),
        HIDE,
        digit,
        digit,
        &mut spans,
    );
    sort(&mut spans);
    let edges = union(&spans, false);
    keys(s, &starts, &edges, &mut spans);
    for c in rx!(r#"(?i-u:[?&#](?:token|key|api_key|apikey|access_token|auth|sig|signature|code|secret|password|pw)=)([^&@S#"'<>]+)"#).captures_iter(s) {
        let m=c.get(1).unwrap();
        spans.push((m.start(),m.end(),HIDE));
    }
    sort(&mut spans);
    let covered = union(&spans, true);
    let mut pos = 0;
    for (a, b, _) in covered {
        long(&s[pos..a], pos, &mut spans);
        pos = b;
    }
    long(&s[pos..], pos, &mut spans);
    sort(&mut spans);
    spans
}

fn long(s: &str, base: usize, out: &mut Vec<Span>) {
    fn mixed(s: &str) -> bool {
        let (mut upper, mut lower, mut digits) = (0, 0, 0);
        for c in s.bytes() {
            upper += c.is_ascii_uppercase() as usize;
            lower += c.is_ascii_lowercase() as usize;
            digits += c.is_ascii_digit() as usize;
        }
        upper >= 3 && lower >= 3 && digits >= 3
    }
    if s.len() < 32 {
        return;
    }
    for m in rx!(r"[A-Za-z0-9+_=-]{32,}").find_iter(s) {
        let a = base + m.start();
        if mixed(m.as_str()) && m.as_str().matches(['-', '_']).count() <= 3 {
            out.push((a, base + m.end(), HIDE));
        } else {
            for part in rx!(r"[A-Za-z0-9+=]{32,}").find_iter(m.as_str()) {
                if mixed(part.as_str()) {
                    out.push((a + part.start(), a + part.end(), HIDE));
                }
            }
        }
    }
}

// JS has two lookbehind rules. Match the maximal English run once, then
// check the character before it. Also try the ends of independent matches.
fn key_positions(s: &str, edges: &[Span]) -> Vec<(usize, usize)> {
    let english = rx!(
        r#"(?i-u:([a-z_]*)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|token))["']?@H*[:=]@H*"#
    );
    let other = rx!(r#"(?:(?i-u:pwd)|비밀번호|비번|암호|토큰|(?i-u:api)키)["']?@H*[:=]@H*"#);
    let mut positions = Vec::new();
    for c in english.captures_iter(s) {
        let m = c.get(0).unwrap();
        let prev = s[..m.start()].chars().next_back();
        if !matches!(prev, Some('가'..='힣')) || c[1].contains('_') {
            positions.push((m.start(), m.end()));
        }
    }
    for m in other.find_iter(s) {
        if !matches!(
            s[..m.start()].chars().next_back(),
            Some('가'..='힣' | 'A'..='Z' | 'a'..='z')
        ) {
            positions.push((m.start(), m.end()));
        }
    }
    let mut seen: HashSet<usize> = positions.iter().map(|x| x.1).collect();
    let mut until = 0;
    let sticky = rx!(
        r#"^(?i-u:[a-z_]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|token))["']?@H*[:=]@H*"#
    );
    let short = rx!(r#"^(?:(?i-u:pwd)|비밀번호|비번|암호|토큰|(?i-u:api)키)["']?@H*[:=]@H*"#);
    for &(_, a, _) in edges {
        let tail = &s[a..];
        let mut found = short.find(tail);
        if a >= until {
            until = a + tail
                .bytes()
                .take_while(|b| b.is_ascii_alphabetic() || *b == b'_')
                .count();
            found = found.or_else(|| sticky.find(tail));
        }
        if let Some(m) = found {
            if seen.insert(a + m.end()) {
                positions.push((a, a + m.end()));
            }
        }
    }
    positions.sort_by_key(|x| x.1);
    positions
}

fn keys(s: &str, starts: &HashSet<usize>, edges: &[Span], out: &mut Vec<Span>) {
    let mut read = Vec::new();
    let mut values = Vec::new();
    let mut until = 0;
    for (a, v) in key_positions(s, edges) {
        let tail = &s[v..];
        if tail.starts_with(HIDE) {
            continue;
        }
        if starts.contains(&v) {
            read.push((a, v));
            continue;
        }
        let quote = match tail.as_bytes().first() {
            Some(b'"') => rx!(
                r#"^"([^"\\\r\n\u2028\u2029]|\\[^\r\n\u2028\u2029])*"|^"[^"\r\n\u2028\u2029]*""#
            )
            .find(tail),
            Some(b'\'') => {
                rx!(r"^'([^'\\\r\n\u2028\u2029]|\\[^\r\n\u2028\u2029])*'|^'[^'\r\n\u2028\u2029]*'")
                    .find(tail)
            }
            _ => None,
        };
        let end = if let Some(q) = quote {
            v + q.end()
        } else {
            if v < until {
                continue;
            }
            let Some(chunk) = rx!(r"^(?:\[[^\[\]@S,;)}]*\]?|[^@S,;)}\[\]])+").find(tail) else {
                continue;
            };
            until = v + chunk.end();
            until
        };
        values.push((v, end, HIDE));
        read.push((a, v));
    }
    let values = union(&values, true);
    out.extend_from_slice(&values);
    let spoken = rx!(
        r"((?:비밀번호|비번|암호|(?i-u:password))(?:@H+(?:[은는이가:]@H+)?|[은는이가:]@H+))(?:[^@S가-힣\[\]]|\[[^@S가-힣\[\]]*\])*[A-Za-z0-9](?:[^@S가-힣\[\]]|\[[^@S가-힣\[\]]*\])*"
    );
    let (mut at, mut k, mut j) = (0, 0, 0);
    while let Some(c) = spoken.captures_at(s, at) {
        let m = c.get(0).unwrap();
        at = c.get(1).unwrap().end();
        while k < read.len() && read[k].1 <= m.start() {
            k += 1;
        }
        if (k < read.len() && read[k].0 < at) || starts.contains(&at) {
            continue;
        }
        while j < values.len() && values[j].1 <= at {
            j += 1;
        }
        let mut end = m.end();
        if j < values.len()
            && values[j].0 <= at
            && s[at..values[j].1].encode_utf16().take(2).count() > 1
        {
            let edge = values[j].1;
            if end <= edge {
                continue;
            }
            if let Some(n) = s[edge..end].find([',', ';', ')', '}']) {
                end = edge + n;
            }
            if end <= edge {
                continue;
            }
        }
        out.push((at, end, HIDE));
    }
}

#[test]
fn overlapping() {
    for (input, expected) in [
        ("token=abc", "token=[지움]"),
        ("비밀번호는 hello", "비밀번호는 [지움]"),
        ("01012345678@example.com", "[메일]"),
        ("LAB_sk-123456789abc", "LAB_[지움]"),
        ("+82 10 1234 5678+82 10 1234 5678", "[전화][전화]"),
    ] {
        assert_eq!(mask(input), expected);
    }
}
