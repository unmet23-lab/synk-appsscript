//! JavaScript(V8) 의미를 그대로 따르는 작은 도우미들.
//! tools/현장주입.js가 기대는 String(), 참거짓, Number(), trim, Date.parse, toISOString, localeCompare를 옮긴다.

use serde_json::Value;
use std::cmp::Ordering;

/// JS 참거짓(`v || ...`). None은 undefined.
pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => {
            let f = n.as_f64().unwrap_or(0.0);
            f != 0.0 && !f.is_nan()
        }
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// JS Number.prototype.toString(10).
pub fn number_to_string(f: f64) -> String {
    if f.is_nan() {
        return "NaN".into();
    }
    if f.is_infinite() {
        return if f > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if f == 0.0 {
        return "0".into();
    }
    let a = f.abs();
    if (1e-6..1e21).contains(&a) {
        return format!("{}", f);
    }
    // 지수 표기: Rust "1.5e-7" / "1e21" → JS "1.5e-7" / "1e+21"
    let s = format!("{:e}", f);
    match s.find('e') {
        Some(i) if !s[i + 1..].starts_with('-') => format!("{}e+{}", &s[..i], &s[i + 1..]),
        _ => s,
    }
}

/// JS `String(v)`(템플릿 문자열 포함). None은 "undefined".
pub fn to_js_string(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => (if *b { "true" } else { "false" }).into(),
        Some(Value::Number(n)) => number_to_string(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| match x {
                Value::Null => String::new(),
                other => to_js_string(Some(other)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// `String(v || '')`
pub fn or_empty_string(v: Option<&Value>) -> String {
    if truthy(v) {
        to_js_string(v)
    } else {
        String::new()
    }
}

/// JS 공백(WhiteSpace + LineTerminator). Rust char::is_whitespace와 달리 U+0085는 빼고 U+FEFF는 넣는다.
pub fn is_js_ws(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{FEFF}'
}

pub fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_ws)
}

/// JS `Number(string)`.
pub fn string_to_number(s: &str) -> f64 {
    let t = js_trim(s);
    if t.is_empty() {
        return 0.0;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let lower = t.to_ascii_lowercase();
    for (prefix, radix) in [("0x", 16u32), ("0o", 8), ("0b", 2)] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            if rest.is_empty() || !rest.chars().all(|c| c.is_digit(radix)) {
                return f64::NAN;
            }
            return rest
                .chars()
                .fold(0.0, |acc, c| acc * radix as f64 + c.to_digit(radix).unwrap() as f64);
        }
    }
    if !t
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | 'e' | 'E' | '+' | '-'))
    {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// JS `Number(v)`. None은 undefined(NaN).
pub fn to_number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => string_to_number(s),
        Some(a @ Value::Array(_)) => string_to_number(&to_js_string(Some(a))),
        Some(Value::Object(_)) => f64::NAN,
    }
}

/// JS 문자열 `.length`(UTF-16 코드 단위 수).
pub fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// JS 기본 `Array.prototype.sort()`의 문자열 비교(UTF-16 코드 단위 순).
pub fn cmp_utf16(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// f64를 JSON.stringify와 같은 모양의 JSON 값으로(정수면 정수 표기).
pub fn number_value(f: f64) -> Value {
    if f.is_finite() && f.fract() == 0.0 && f.abs() < 9.007_199_254_740_992e15 {
        Value::from(f as i64)
    } else {
        serde_json::Number::from_f64(f)
            .map(Value::Number)
            .unwrap_or(Value::Null)
    }
}

// ── 날짜 ────────────────────────────────────────────────────────────────

pub const MS_PER_DAY: i64 = 86_400_000;
const MAX_TIME: f64 = 8.64e15;

/// 그레고리력 날짜 → 1970-01-01부터의 일수(Howard Hinnant 공식).
pub fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = (if y >= 0 { y } else { y - 399 }) / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn days_in_month(y: i64, m: i64) -> i64 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ => {
            if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 {
                29
            } else {
                28
            }
        }
    }
}

/// tools/현장주입.js `날파싱`: `^\d{4}-\d{2}-\d{2}$` + Date.UTC 왕복 검사.
/// 0~99년은 Date.UTC가 1900년대로 바꿔 왕복에 실패하므로 None이다.
pub fn parse_ymd(v: Option<&Value>) -> Option<i64> {
    match v {
        Some(Value::String(s)) => parse_ymd_str(s),
        _ => None,
    }
}

pub fn parse_ymd_str(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let digits = |r: std::ops::Range<usize>| -> Option<i64> {
        let mut n = 0i64;
        for &c in &b[r] {
            if !c.is_ascii_digit() {
                return None;
            }
            n = n * 10 + (c - b'0') as i64;
        }
        Some(n)
    };
    let (y, m, d) = (digits(0..4)?, digits(5..7)?, digits(8..10)?);
    if y < 100 || !(1..=12).contains(&m) || d < 1 || d > days_in_month(y, m) {
        return None;
    }
    Some(days_from_civil(y, m, d) * MS_PER_DAY)
}

/// `Date.prototype.toISOString()`.
pub fn to_iso_string(ms: f64) -> String {
    let ms = ms as i64;
    let days = ms.div_euclid(MS_PER_DAY);
    let rem = ms.rem_euclid(MS_PER_DAY);
    let (y, mo, d) = civil_from_days(days);
    let year = if (0..=9999).contains(&y) {
        format!("{:04}", y)
    } else if y < 0 {
        format!("-{:06}", -y)
    } else {
        format!("+{:06}", y)
    };
    format!(
        "{}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        year,
        mo,
        d,
        rem / 3_600_000,
        rem / 60_000 % 60,
        rem / 1000 % 60,
        rem % 1000
    )
}

/// `오늘문자열`: (ms + 9h)의 UTC 날짜(KST).
pub fn kst_date(ms: f64) -> String {
    let s = to_iso_string(ms + 9.0 * 3_600_000.0);
    let cut = s.find('T').unwrap_or(s.len());
    s[..cut].to_string()
}

/// `Date.parse` 중 ISO 꼴(날짜만, 또는 날짜+시각+Z/오프셋)을 V8과 같게 읽는다.
/// 오프셋 없는 날짜+시각(V8은 지역 시각으로 읽음)과 그 밖의 옛 꼴은 None으로 돌려준다.
pub fn date_parse(s: &str) -> Option<f64> {
    let b = s.as_bytes();
    let mut i = 0usize;
    fn num(b: &[u8], i: &mut usize, n: usize) -> Option<i64> {
        if *i + n > b.len() {
            return None;
        }
        let mut v = 0i64;
        for k in 0..n {
            let c = b[*i + k];
            if !c.is_ascii_digit() {
                return None;
            }
            v = v * 10 + (c - b'0') as i64;
        }
        *i += n;
        Some(v)
    }
    let year = match *b.first()? {
        c @ (b'+' | b'-') => {
            i = 1;
            let y = num(b, &mut i, 6)?;
            if c == b'-' && y == 0 {
                return None;
            }
            if c == b'-' {
                -y
            } else {
                y
            }
        }
        _ => num(b, &mut i, 4)?,
    };
    let (mut month, mut day) = (1, 1);
    if b.get(i) == Some(&b'-') {
        i += 1;
        month = num(b, &mut i, 2)?;
        if b.get(i) == Some(&b'-') {
            i += 1;
            day = num(b, &mut i, 2)?;
        }
    }
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let mut time_ms = 0i64;
    let mut has_time = false;
    if matches!(b.get(i), Some(b'T' | b't' | b' ')) {
        i += 1;
        let h = num(b, &mut i, 2)?;
        if b.get(i) != Some(&b':') {
            return None;
        }
        i += 1;
        let mi = num(b, &mut i, 2)?;
        let (mut sec, mut frac) = (0, 0);
        if b.get(i) == Some(&b':') {
            i += 1;
            sec = num(b, &mut i, 2)?;
            if b.get(i) == Some(&b'.') {
                i += 1;
                let mut digits = 0;
                while i < b.len() && b[i].is_ascii_digit() {
                    if digits < 3 {
                        frac = frac * 10 + (b[i] - b'0') as i64;
                    }
                    digits += 1;
                    i += 1;
                }
                if digits == 0 {
                    return None;
                }
                for _ in digits.min(3)..3 {
                    frac *= 10;
                }
            }
        }
        if h > 24 || mi > 59 || sec > 59 || (h == 24 && (mi != 0 || sec != 0 || frac != 0)) {
            return None;
        }
        time_ms = ((h * 60 + mi) * 60 + sec) * 1000 + frac;
        has_time = true;
    }
    let mut offset_ms = 0i64;
    if i < b.len() {
        if !has_time {
            return None;
        }
        match b[i] {
            b'Z' | b'z' => i += 1,
            c @ (b'+' | b'-') => {
                let sign = if c == b'-' { -1 } else { 1 };
                i += 1;
                let oh = num(b, &mut i, 2)?;
                if b.get(i) == Some(&b':') {
                    i += 1;
                }
                let om = num(b, &mut i, 2)?;
                if oh > 23 || om > 59 {
                    return None;
                }
                offset_ms = sign * (oh * 60 + om) * 60_000;
            }
            _ => return None,
        }
        if i != b.len() {
            return None;
        }
    } else if has_time {
        return None; // 오프셋 없는 지역 시각 — 지원하지 않음
    }
    let t = (days_from_civil(year, month, 1) + day - 1) * MS_PER_DAY + time_ms - offset_ms;
    let t = t as f64;
    if t.abs() > MAX_TIME {
        None
    } else {
        Some(t)
    }
}

// ── localeCompare ──────────────────────────────────────────────────────

/// ICU 뿌리 정렬에서 ASCII 기호·숫자·글자의 1차 순서(대소문자는 같은 1차값).
const ICU_ASCII_ORDER: &str =
    "\t\n\u{0B}\u{0C}\r _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";

fn primary(c: char) -> Option<u32> {
    if c.is_ascii() {
        ICU_ASCII_ORDER
            .find(c.to_ascii_lowercase())
            .map(|p| p as u32 + 1)
    } else {
        Some(0x1_0000 + c as u32)
    }
}

/// `String(a).localeCompare(String(b))` 근사. 카드 id([A-Z0-9-])에서는 ICU와 같다.
/// 1차(기호 < 숫자 < 글자, 대소문자 무시) → 3차(소문자 < 대문자) 순으로 비교한다.
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    let pa: Vec<u32> = a.chars().filter_map(primary).collect();
    let pb: Vec<u32> = b.chars().filter_map(primary).collect();
    match pa.cmp(&pb) {
        Ordering::Equal => {}
        o => return o,
    }
    let case = |s: &str| -> Vec<bool> {
        s.chars()
            .filter(|c| primary(*c).is_some())
            .map(|c| c.is_uppercase())
            .collect()
    };
    case(a).cmp(&case(b))
}
