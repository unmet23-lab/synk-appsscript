//! RFC 8785 (JCS) 정규화. `desktop/renderer/solio-mentor-model.mjs`의 `canonicalJson`과 같은 규칙:
//! 키는 UTF-16 코드 단위 사전 순, 빈칸 없음, 글은 JSON.stringify 꼴, 숫자는 ECMAScript Number 직렬화.
use serde_json::Value;

pub fn canonical(v: &Value) -> String {
    let mut out = String::new();
    write(v, &mut out);
    out
}

fn write(v: &Value, out: &mut String) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number(n)),
        Value::String(s) => string(s, out),
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write(x, out);
            }
            out.push(']');
        }
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            out.push('{');
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                string(k, out);
                out.push(':');
                write(&o[*k], out);
            }
            out.push('}');
        }
    }
}

/// JSON.stringify 꼴 문자열 이스케이프(고립 대리쌍은 Rust 문자열에 없으므로 생략).
pub fn string(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

/// 2^53 - 1. 이 범위 안 정수만 정수 그대로 쓰고, 밖은 binary64로 바꿔 ECMAScript 규칙을 따른다.
const MAX_SAFE: u64 = (1 << 53) - 1;

fn number(n: &serde_json::Number) -> String {
    if let Some(i) = n.as_i64() {
        if i.unsigned_abs() <= MAX_SAFE {
            return i.to_string();
        }
    } else if let Some(u) = n.as_u64() {
        if u <= MAX_SAFE {
            return u.to_string();
        }
    }
    // 안전 범위 밖 정수와 실수는 모두 binary64 최단 왕복 표기(RFC 8785 3.2.2.3)
    let f = n.as_f64().unwrap_or(0.0);
    es_number(f)
}

/// ECMAScript Number::toString(10) 근사(최단 왕복 자릿수 + JS 지수 규칙).
pub fn es_number(f: f64) -> String {
    if f == 0.0 || !f.is_finite() {
        // -0은 "0". NaN·무한대는 JSON 값으로 올 수 없지만 직접 호출에 대비해 JS 표기를 따른다.
        if f.is_nan() {
            return "NaN".into();
        }
        if f.is_infinite() {
            return if f > 0.0 { "Infinity".into() } else { "-Infinity".into() };
        }
        return "0".into();
    }
    // Rust `{:e}`는 최단 왕복 자릿수를 낸다: d.ddddde±x
    let e = format!("{:e}", f);
    let (mant, exp) = e.split_once('e').unwrap_or((&e, "0"));
    let exp: i32 = exp.parse().unwrap_or(0);
    let neg = mant.starts_with('-');
    let digits: String = mant.chars().filter(|c| c.is_ascii_digit()).collect();
    let k = digits.len() as i32;
    let n = exp + 1;
    let body = if k <= n && n <= 21 {
        format!("{}{}", digits, "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{}", "0".repeat((-n) as usize), digits)
    } else {
        let sign = if n > 0 { "+" } else { "-" };
        if k == 1 {
            format!("{}e{}{}", digits, sign, (n - 1).abs())
        } else {
            format!("{}.{}e{}{}", &digits[..1], &digits[1..], sign, (n - 1).abs())
        }
    };
    if neg {
        format!("-{}", body)
    } else {
        body
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn key_order_and_numbers() {
        let a = json!({"b": 1, "a": [1.5, "x\n", null, true], "\u{e9}": 0.000001, "Z": 1e21});
        assert_eq!(
            canonical(&a),
            "{\"Z\":1e+21,\"a\":[1.5,\"x\\n\",null,true],\"b\":1,\"\u{e9}\":0.000001}"
        );
        let b = json!({"a": [1.5, "x\n", null, true], "Z": 1e21, "\u{e9}": 1e-6, "b": 1});
        assert_eq!(canonical(&a), canonical(&b));
        assert_eq!(es_number(1e-7), "1e-7");
        assert_eq!(es_number(123.456), "123.456");
    }

    #[test]
    fn es_number_matches_ecmascript() {
        // 정수 경로 없이 binary64 최단 왕복
        assert_eq!(canonical(&serde_json::from_str::<Value>("9007199254740993").unwrap()), "9007199254740992");
        assert_eq!(canonical(&serde_json::from_str::<Value>("-9007199254740993").unwrap()), "-9007199254740992");
        assert_eq!(canonical(&serde_json::from_str::<Value>("9007199254740991").unwrap()), "9007199254740991");
        assert_eq!(canonical(&serde_json::from_str::<Value>("18446744073709551615").unwrap()), "18446744073709552000");
        assert_eq!(canonical(&json!(u64::MAX)), "18446744073709552000");
        assert_eq!(canonical(&json!(i64::MIN)), "-9223372036854776000");
        assert_eq!(es_number(1.23456789e20), "123456789000000000000");
        assert_eq!(es_number(1e21), "1e+21");
        assert_eq!(es_number(1e20), "100000000000000000000");
        assert_eq!(es_number(-1e21), "-1e+21");
        assert_eq!(es_number(1.5e300), "1.5e+300");
        assert_eq!(es_number(5e-324), "5e-324");
        assert_eq!(es_number(0.000001), "0.000001");
        assert_eq!(es_number(0.0000001), "1e-7");
        assert_eq!(es_number(-0.0), "0");
        assert_eq!(es_number(0.1 + 0.2), "0.30000000000000004");
        assert_eq!(es_number(4.5), "4.5");
        assert_eq!(es_number(-1.0), "-1");
        assert_eq!(es_number(1e-6 * 1.5), "0.0000015");
        assert_eq!(es_number(123456789012345680000.0), "123456789012345680000");
        assert_eq!(canonical(&json!(1.0)), "1");
    }
}
