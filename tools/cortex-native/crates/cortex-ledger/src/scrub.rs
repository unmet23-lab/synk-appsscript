//! Read c20 slots directly. Neither JSON keys nor the bytes hashed for the RPC
//! may be lost to object construction, normalization or reserialization.
use super::*;
use icu_normalizer::ComposingNormalizer;
use regex::Regex;
use sha2::{Digest, Sha256};
use std::{borrow::Cow, sync::LazyLock};

macro_rules! re {
    ($pattern:expr) => {{
        static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new($pattern).unwrap());
        &*RE
    }};
}

fn normalize(raw: &str) -> Cow<'_, str> {
    if raw.bytes().all(|b| matches!(b, 9..=13 | 32..=126)) {
        return Cow::Borrowed(raw);
    }
    let filtered = re!(r"[\p{Cf}\uFE00-\uFE0F]").replace_all(raw, "");
    let normalized = ComposingNormalizer::new_nfkc().normalize(&filtered);
    let stripped = re!(r"[\p{Mn}\p{Me}\x00-\x08\x0E-\x1F\x7F-\u009F]").replace_all(&normalized, "");
    Cow::Owned(
        stripped
            .chars()
            .map(|c| match c {
                '\u{2010}'..='\u{2015}' | '−' | '﹘' | '﹣' | '－' | 'ㅡ' | 'ᅳ' | 'ー' | '⁃' => {
                    '-'
                }
                '·' | 'ㆍ' | 'ᆞ' | '・' | '･' | '‧' | '⋅' | '•' | '∙' => '.',
                _ => c,
            })
            .collect(),
    )
}

fn direct(s: &str) -> bool {
    (s.contains('@') && re!(r"[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+").is_match(s))
        || (s.len() >= 23 && re!(concat!(
            r"sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|sb_secret_[A-Za-z0-9_-]{16,}|sbp_[A-Za-z0-9_-]{20,}|",
            r"(?i:Bearer)\s+[A-Za-z0-9._~+/=-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\."
        )).is_match(s))
}

fn mask_identifiers(s: &str, uuid: bool) -> Cow<'_, str> {
    let pattern = if uuid {
        re!(r"[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}")
    } else {
        re!(r"[0-9A-Fa-f]{24,128}")
    };
    let mut out = String::new();
    let mut prev = 0;
    for m in pattern.find_iter(s) {
        let left = &s[..m.start()];
        if left
            .as_bytes()
            .last()
            .is_some_and(u8::is_ascii_alphanumeric)
            || s.as_bytes()
                .get(m.end())
                .is_some_and(u8::is_ascii_alphanumeric)
        {
            continue;
        }
        if uuid {
            let before = left.trim_end_matches(|c: char| c.is_whitespace() || "._~()-".contains(c));
            if before.ends_with('+') || before.as_bytes().last().is_some_and(u8::is_ascii_digit) {
                continue;
            }
        } else if !m.as_str().bytes().any(|b| b.is_ascii_alphabetic()) {
            continue;
        }
        out.push_str(&s[prev..m.start()]);
        out.push_str(" | ");
        prev = m.end();
    }
    if prev == 0 {
        return Cow::Borrowed(s);
    }
    out.push_str(&s[prev..]);
    Cow::Owned(out)
}

fn safe_float(s: &str) -> bool {
    let Some((whole, frac)) = s.split_once('.') else {
        return false;
    };
    if whole.is_empty()
        || whole.len() > 5
        || frac.len() < 5
        || !whole
            .bytes()
            .chain(frac.bytes())
            .all(|b| b.is_ascii_digit())
    {
        return false;
    }
    whole == "0" || (!whole.starts_with('0') && frac.len() >= 9 && !re!(concat!(
        r"^(?:0[0-9]{7,10}|82(?:1[016789]|2|[3-6][1-5]|70|80|50[2-8])[0-9]{7,8}|976[0-9]{8}|",
        r"[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])[1-8][0-9]{6})$"
    )).is_match(frac))
}

macro_rules! datetime {
    () => { concat!(
        r"(?i:(?:19|20)[0-9]{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])[T ](?:[01][0-9]|2[0-3]):[0-5][0-9]",
        r"(?::[0-5][0-9](?:\.[0-9]{1,9})?)?(?:Z| ?[+-](?:[01][0-9]|2[0-3]):?[0-5][0-9])?)"
    ) };
}
fn iso_date(s: &str) -> bool {
    s.len() == 10
        && s.as_bytes()[4] == s.as_bytes()[7]
        && re!(r"^(?:19|20)[0-9]{2}[-.](?:0[1-9]|1[0-2])[-.](?:0[1-9]|[12][0-9]|3[01])$")
            .is_match(s)
}

fn safe_cluster(core: &str, left: &str, right: &str) -> bool {
    if left.ends_with("migrations/") && re!(r"^_[A-Za-z]").is_match(right) &&
        re!(r"^20[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])(?:[01][0-9]|2[0-3])[0-5][0-9][0-5][0-9]$").is_match(core) {
        return true;
    }
    let no_label = !re!(r"(?i)(?:(?:^|[^A-Za-z])(?:tel|phone|call|fax|mob|cell|hp|sms|contact|rrn|ssn)|전화|연락|휴대|핸드|번호|팩스|문자|주민|외국인|폰)[^A-Za-z가-힣0-9]{0,6}$").is_match(left);
    let compact =
        |s: &str| re!(r"^20[23][0-9](?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])$").is_match(s);
    let date =
        |s: &str| (no_label && iso_date(s)) || re!(concat!("^", datetime!(), "$")).is_match(s);
    if date(core) || safe_float(core) {
        return true;
    }
    if no_label {
        if compact(core) && re!(r"(?:^|[^A-Za-z가-힣0-9])[A-Za-z가-힣]{2,}[/_-]$").is_match(left)
        {
            return true;
        }
        if let Some((a, b)) = core.split_once('-') {
            if a != "02" && re!(r"^[0-9]{1,2}$").is_match(a) && compact(b) &&
                re!(r"(?i)(?:^|[^A-Za-z가-힣0-9])(?:r|v|c|wave|batch|phase|step|part|core|track|tier)$").is_match(left) {
                return true;
            }
            if re!(r"^20[0-9]{2}-20[0-9]{2}$").is_match(core) {
                let delta = b.parse::<i32>().unwrap() - a.parse::<i32>().unwrap();
                if (1..=5).contains(&delta) {
                    return true;
                }
            }
        }
    }
    let parts = || re!(r"\s+~\s+|\s+").split(core).filter(|s| !s.is_empty());
    parts().nth(1).is_some() && (parts().all(date) || parts().all(safe_float))
}

fn separator(c: char) -> bool {
    c.is_whitespace() || "._~():+-".contains(c)
}

// Remove only standalone datetimes. Keeping the delimiters in the input lets
// adjacent timestamps share whitespace without swallowing a phone suffix.
fn strip_dates(s: &str) -> Cow<'_, str> {
    if !s.contains(':') {
        return Cow::Borrowed(s);
    }
    let mut out = String::new();
    let mut prev = 0;
    for m in re!(datetime!()).find_iter(s) {
        if (m.start() == 0 || s[..m.start()].ends_with(char::is_whitespace))
            && (m.end() == s.len() || s[m.end()..].starts_with(char::is_whitespace))
        {
            out.push_str(&s[prev..m.start()]);
            out.push(' ');
            prev = m.end();
        }
    }
    if prev == 0 {
        return Cow::Borrowed(s);
    }
    out.push_str(&s[prev..]);
    Cow::Owned(out)
}

fn sensitive(raw: &str) -> bool {
    let normalized = normalize(raw);
    if direct(&normalized) {
        return true;
    }
    if normalized
        .bytes()
        .filter(u8::is_ascii_digit)
        .nth(7)
        .is_none()
    {
        return false;
    }
    let masked = mask_identifiers(&normalized, true);
    let s = mask_identifiers(&masked, false);
    let bytes = s.as_bytes();
    let mut pos = 0;
    while pos < s.len() {
        let Some(offset) = bytes[pos..].iter().position(u8::is_ascii_digit) else {
            break;
        };
        let start = pos + offset;
        let mut lead = start;
        while lead > pos
            && (bytes[lead - 1] == b'('
                || (bytes[lead - 1] == b'+'
                    && (lead < 2 || !matches!(bytes[lead - 2], b'0'..=b'9' | b'e' | b'E'))))
        {
            lead -= 1;
        }
        while lead < start && bytes[lead] == b'(' {
            lead += 1;
        }
        pos = start;
        for c in s[start..].chars() {
            if !(c.is_ascii_digit()
                || separator(c)
                || (matches!(c, 'T' | 't')
                    && matches!(
                        bytes.get(pos + 1..pos + 4),
                        Some([b'0'..=b'9', b'0'..=b'9', b':'])
                    ))
                || (matches!(c, 'Z' | 'z')
                    && !bytes.get(pos + 1).is_some_and(u8::is_ascii_alphanumeric)))
            {
                break;
            }
            pos += c.len_utf8();
        }
        let core = s[lead..pos].trim_end_matches(separator);
        if core.bytes().filter(u8::is_ascii_digit).nth(7).is_none() {
            continue;
        }
        let mut units = 0;
        let left = &s[..lead];
        let cut = left
            .char_indices()
            .rev()
            .find_map(|(i, c)| {
                units += c.len_utf16();
                (units > 32).then_some(i + c.len_utf8())
            })
            .unwrap_or(0);
        if safe_cluster(core, &left[cut..], &s[lead + core.len()..]) {
            continue;
        }
        let rest = strip_dates(core);
        let rest = rest.trim_matches(separator);
        let digits = rest.bytes().filter(u8::is_ascii_digit).count();
        if digits >= 8 && (digits <= 15 || digits != rest.len()) {
            return true;
        }
    }
    false
}

fn decimal_rrn(s: &str) -> bool {
    let Some((whole, fraction)) = s.split_once('.') else {
        return false;
    };
    if whole.is_empty() || whole.len() > 6 || fraction.len() != 7 {
        return false;
    }
    re!(r"^[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])\.[1-8][0-9]{6}$")
        .is_match(&format!("{whole:0>6}.{fraction}"))
}

fn safe_number(token: &str, key: Option<&str>, latest: f64) -> bool {
    let Ok(num) = token.parse::<f64>() else {
        return false;
    };
    let abs = num.abs();
    if !abs.is_finite() || abs > SAFE as f64 {
        return false;
    }
    if token.bytes().all(|b| b.is_ascii_digit()) &&
        ((1_700_000_000_000.0..=latest).contains(&num) || (1_700_000_000.0..=(latest/1000.).floor()).contains(&num))
        && key.is_some_and(|s| re!(concat!(
            r"^(?:ts|iat|exp|now|nowMs|now_ms|epoch|timestamps?|times?|created|updated|recorded|started|ended|expires|",
            r"(?:.*[A-Za-z0-9_])?(?:At|AtMs|Ts|Time|Timestamp|Epoch)|(?:.*_)?(?:ts|time|timestamp|at|at_ms|ms|epoch))$"
        )).is_match(s)) {
        return true;
    }
    if (10_000_000.0..1_000_000_000_000_000.0).contains(&abs) {
        return false;
    }
    let unsigned = token.trim_start_matches('-');
    if !unsigned.contains(['.', 'e', 'E']) {
        return true;
    }
    if decimal_rrn(unsigned) || decimal_rrn(&abs.to_string()) {
        return false;
    }
    let (mantissa, exponent) = unsigned.split_once(['e', 'E']).unwrap_or((unsigned, "0"));
    let scale = mantissa.split_once('.').map_or(0, |(_, s)| s.len()) as f64
        - exponent.parse::<f64>().unwrap_or(f64::INFINITY);
    let fixed = format!("{abs:.7}");
    !((scale == 7. || fixed.parse::<f64>() == Ok(abs)) && decimal_rrn(&fixed))
}

struct Slots<'a> {
    input: &'a str,
    latest: f64,
}

impl<'a> Slots<'a> {
    fn space(&mut self) {
        self.input = self.input.trim_start_matches([' ', '\t', '\r', '\n']);
    }

    fn take(&mut self, token: &str) -> bool {
        if let Some(rest) = self.input.strip_prefix(token) {
            self.input = rest;
            return true;
        }
        false
    }

    fn string(&mut self) -> Option<Cow<'a, str>> {
        let quoted = self.input;
        if !self.take("\"") {
            return None;
        }
        let s = self.input;
        let mut escaped = false;
        for (i, b) in s.bytes().enumerate() {
            match b {
                b'"' => {
                    self.input = &s[i + 1..];
                    let text = &s[..i];
                    return (!sensitive(text)).then_some(Cow::Borrowed(text));
                }
                b'\\' => {
                    escaped = true;
                    break;
                }
                0..=31 => return None,
                _ => {}
            }
        }
        if !escaped {
            return None;
        }
        // serde_json validates and unescapes just this one string, including escaped keys.
        let mut it = serde_json::Deserializer::from_str(quoted).into_iter::<String>();
        let decoded = it.next()?.ok()?;
        self.input = &s[it.byte_offset() - 1..];
        (!sensitive(&decoded)).then_some(Cow::Owned(decoded))
    }

    fn value(&mut self, depth: usize, key: Option<&str>, in_object: bool) -> bool {
        match self.input.as_bytes().first() {
            Some(b'"') => self.string().is_some(),
            Some(b'{' | b'[') => self.container(depth + 1, if in_object { key } else { None }),
            Some(b't') => self.take("true"),
            Some(b'f') => self.take("false"),
            Some(b'n') => self.take("null"),
            Some(b'0'..=b'9' | b'-') => {
                let Some(m) =
                    re!(r"^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?").find(self.input)
                else {
                    return false;
                };
                self.input = &self.input[m.end()..];
                safe_number(m.as_str(), key, self.latest)
            }
            _ => false,
        }
    }

    fn container(&mut self, depth: usize, array_key: Option<&str>) -> bool {
        if depth > 64 {
            return false;
        }
        let object = self.take("{");
        if !object && !self.take("[") {
            return false;
        }
        let close = if object { "}" } else { "]" };
        self.space();
        if self.take(close) {
            return true;
        }
        loop {
            self.space();
            let key = if object {
                let Some(k) = self.string() else { return false };
                self.space();
                if !self.take(":") {
                    return false;
                }
                self.space();
                Some(k)
            } else {
                None
            };
            if !self.value(depth, key.as_deref().or(array_key), object) {
                return false;
            }
            self.space();
            if self.take(close) {
                return true;
            }
            if !self.take(",") {
                return false;
            }
        }
    }

    fn slot(&mut self, open: char) -> bool {
        self.space();
        if !self.input.starts_with(open) || !self.container(1, None) {
            return false;
        }
        self.space();
        true
    }

    fn valid(&mut self, kind: &str) -> bool {
        match kind {
            "TRACE" => {
                self.slot('{')
                    && self.take(":")
                    && self.slot('[')
                    && self.take(":")
                    && self.slot('{')
                    && self.take(":")
                    && !sensitive(self.input)
            }
            "DIFF" => {
                self.slot('{')
                    && self.take(":")
                    && self.slot('{')
                    && self.take(":")
                    && self.slot('[')
                    && self.take(":")
                    && self.slot('[')
                    && self.input.is_empty()
            }
            "SIGNAL" => {
                let Some((tag, rest)) = self.input.split_once(':') else {
                    return false;
                };
                self.input = rest;
                re!(r"^[\p{ID_Start}_]\p{ID_Continue}*$").is_match(tag)
                    && !sensitive(tag)
                    && self.slot('{')
                    && self.input.is_empty()
            }
            _ => false,
        }
    }
}

fn verdict(input: &str, kind: &str, now_ms: f64) -> &'static str {
    let mut slots = Slots {
        input,
        latest: now_ms + 400. * 86_400_000.,
    };
    if input.encode_utf16().take(262_145).count() <= 262_144 && slots.valid(kind) {
        "SCRUBBED_VERIFIED"
    } else {
        "EXCLUDED_SENSITIVE"
    }
}

pub(super) fn run(p: &Value, d: Deadline) -> Result<Value> {
    if let Some(text) = p.get("rawText") {
        let verdict = if sensitive(text.as_str().ok_or(INVALID)?) {
            "EXCLUDED_SENSITIVE"
        } else {
            "SCRUBBED_VERIFIED"
        };
        return Ok(json!({ "verdict": verdict }));
    }
    let now = p["nowMs"].as_f64().ok_or("INVALID_SPOOL_TIMESTAMP")?;
    let rows = p["rows"].as_array().ok_or(INVALID)?;
    let mut output = Vec::with_capacity(rows.len());
    for row in rows {
        d.check()?;
        let text = row["canonical_payload"].as_str().ok_or(INVALID)?;
        let kind = row["kind"].as_str().ok_or("INVALID_KIND")?;
        if !matches!(kind, "TRACE" | "SIGNAL" | "DIFF") {
            return Err("INVALID_KIND".into());
        }
        output.push(json!({
            "id": row["id"], "kind": kind, "verdict": verdict(text, kind, now),
            "sha256": format!("{:x}", Sha256::digest(text.as_bytes()))
        }));
    }
    Ok(json!({"rows":output}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn slots_and_identifiers() {
        let now = 1_800_000_000_000.;
        for (kind, s) in [
            ("SIGNAL", r#"TEXT:{"ts":[[1801151234567]]}"#),
            ("SIGNAL", r#"TEXT:{"x":5.03153123456e4}"#),
            ("TRACE", r#"{"x":"a\u0040example.com","x":1}:[]:{}:"#),
            ("TRACE", "{}:[]:{}:０１０ー２３４５ㆍ６７８９"),
            ("DIFF", "{}:{}:[]:[\"010-2345-6789 2026-12-14\"]"),
        ] {
            assert_eq!(verdict(s, kind, now), "EXCLUDED_SENSITIVE", "{s}");
        }
        for (kind, s) in [
            ("SIGNAL", r#"TEXT:{"\u0074s":[1801151234567]}"#),
            (
                "TRACE",
                "{}:[]:{}:supabase/migrations/20261213184500_example.sql",
            ),
            ("TRACE", "{}:[]:{}:2026-12-14T12:34:56Z 3건"),
            (
                "DIFF",
                r#"{}:{}:["00000000-0000-4000-8000-000000000000"]:[]"#,
            ),
        ] {
            assert_eq!(verdict(s, kind, now), "SCRUBBED_VERIFIED", "{s}");
        }
    }
}
