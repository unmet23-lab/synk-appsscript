//! shield-core JSON 명령 입구.
use crate::util::err;
use serde_json::{json, Value};
use std::time::Duration;

fn s<'a>(req: &'a Value, k: &str) -> Option<&'a str> {
    req.get(k).and_then(Value::as_str)
}

/// 엄격한 Base64(표준·URL 안전 글자표) 디코더. 줄바꿈·공백만 건너뛴다.
/// 패딩은 끝에만 최대 2개, 패딩이 있으면 전체 길이가 4의 배수, 마지막 그룹 1글자 금지, 남는 비트는 0이어야 한다.
pub fn b64_decode(input: &str) -> Option<Vec<u8>> {
    let chars: Vec<u8> = input.bytes().filter(|c| !matches!(c, b'\n' | b'\r' | b' ' | b'\t')).collect();
    let pad = chars.iter().rev().take_while(|&&c| c == b'=').count();
    if pad > 2 {
        return None;
    }
    let body = &chars[..chars.len() - pad];
    if pad > 0 && !chars.len().is_multiple_of(4) {
        return None;
    }
    if body.len() % 4 == 1 {
        return None;
    }
    if pad > 0 && (body.len().is_multiple_of(4) || 4 - body.len() % 4 != pad) {
        return None;
    }
    let mut out = Vec::with_capacity(body.len() * 3 / 4);
    let mut buf = 0u32;
    let mut bits = 0;
    for &c in body {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return None,
        } as u32;
        buf = buf << 6 | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    // 마지막 그룹에서 쓰이지 않은 비트가 0이 아니면 정규 표기가 아니다
    if buf != 0 {
        return None;
    }
    Some(out)
}

/// Base64 글자 수로 디코딩 뒤 바이트 수 상한을 계산한다(디코딩 전 크기 검사용).
/// 디코더가 건너뛰는 공백·탭·CR·LF는 세지 않는다(줄바꿈 많은 입력이 크기 상한에 잘못 걸리지 않게).
pub fn b64_decoded_len_upper(input: &str) -> u64 {
    let n = input.bytes().filter(|c| !matches!(c, b'\n' | b'\r' | b' ' | b'\t')).count() as u64;
    n.div_ceil(4) * 3
}

/// `scan-buffer` 입력(`parts` 배열 또는 `dataB64`)을 디코딩 전 누적 크기 상한으로 먼저 거른 뒤 엄격 디코딩한다.
fn buffer_input(req: &Value) -> Result<Vec<u8>, &'static str> {
    let cap = crate::scanner::MAX_FILE_BYTES;
    let texts: Vec<&str> = if let Some(parts) = req.get("parts") {
        let a = parts.as_array().ok_or("INVALID_ARGUMENT")?;
        a.iter().map(|p| p.as_str().ok_or("INVALID_ARGUMENT")).collect::<Result<_, _>>()?
    } else {
        vec![s(req, "dataB64").ok_or("INVALID_ARGUMENT")?]
    };
    // 디코딩 전: 글자 수로 계산한 상한(조각마다 패딩 여유 3바이트)이 넘으면 바로 거절
    let upper: u64 = texts.iter().map(|t| b64_decoded_len_upper(t)).sum();
    if upper > cap + 3 * texts.len() as u64 {
        return Err("SIZE_LIMIT");
    }
    let mut v = Vec::new();
    for t in texts {
        let b = b64_decode(t).ok_or("INVALID_ARGUMENT")?;
        if (v.len() + b.len()) as u64 > cap {
            return Err("SIZE_LIMIT");
        }
        v.extend(b);
    }
    Ok(v)
}

#[cfg(windows)]
fn opts(req: &Value) -> crate::scanner::Opts {
    let mut o = crate::scanner::Opts::default();
    if let Some(a) = req.get("backoffMs").and_then(Value::as_array) {
        o.backoff_ms = a.iter().filter_map(Value::as_u64).take(8).map(|ms| ms.min(crate::scanner::MAX_BACKOFF_MS)).collect();
    }
    if let Some(t) = req.get("timeoutMs").and_then(Value::as_u64) {
        o.timeout = Duration::from_millis(t.clamp(10, 60_000));
    }
    if let Some(r) = req.get("recursive").and_then(Value::as_bool) {
        o.recursive = r;
    }
    if let Some(m) = req.get("maxFiles").and_then(Value::as_u64) {
        o.max_files = m as usize;
    }
    o
}

fn vault(req: &Value) -> Result<crate::vault::Vault, Value> {
    match s(req, "vaultRoot") {
        Some(r) => crate::vault::Vault::new(r).map_err(err),
        None => Err(err("INVALID_ARGUMENT")),
    }
}

pub fn dispatch(op: &str, req: &Value) -> Option<Value> {
    Some(match op {
        "version" => {
            let r = crate::scanner::rules();
            json!({ "ok": true, "engine": "synk-shield", "version": env!("CARGO_PKG_VERSION"), "rules": r.count(), "rulesSha256": r.source_sha256 })
        }
        "check-urls" => match req.get("urls").and_then(Value::as_array) {
            // 문자열이 아닌 원소를 건너뛰면 결과 순서가 밀리고 검사하지 않은 주소가 빠져 보인다 → 전체 거절
            Some(a) => match a.iter().map(|x| x.as_str().map(String::from)).collect::<Option<Vec<_>>>() {
                Some(urls) => crate::url::check_urls(&urls),
                None => err("INVALID_ARGUMENT"),
            },
            None => err("INVALID_ARGUMENT"),
        },
        "signal" => match req.get("items").and_then(Value::as_array) {
            Some(items) => crate::signal::summarize(items, req.get("bundleStale").and_then(Value::as_bool).unwrap_or(false)),
            None => err("INVALID_ARGUMENT"),
        },
        "jcs" => json!({ "ok": true, "canonical": crate::jcs::canonical(req.get("value").unwrap_or(&Value::Null)) }),
        "rules-compile" => match crate::yara::compile(s(req, "text").unwrap_or("")) {
            Ok(rs) => json!({ "ok": true, "rules": rs.count(), "sha256": rs.source_sha256 }),
            Err(e) => json!({ "ok": false, "error": "BUNDLE_COMPILE_FAILED", "detail": e }),
        },
        "rules-set" => match crate::scanner::set_rules(s(req, "text").unwrap_or(""), req.get("includeBuiltin").and_then(Value::as_bool).unwrap_or(true)) {
            Ok((n, h)) => json!({ "ok": true, "rules": n, "sha256": h }),
            Err(e) => {
                let r = crate::scanner::rules();
                json!({ "ok": false, "error": "BUNDLE_COMPILE_FAILED", "detail": e, "kept": { "rules": r.count(), "sha256": r.source_sha256 } })
            }
        },
        "rules-reset" => {
            crate::scanner::reset_rules();
            json!({ "ok": true })
        }
        "scan-buffer" => {
            let data = match buffer_input(req) {
                Ok(d) => d,
                Err(e) => return Some(err(e)),
            };
            let timeout = req.get("timeoutMs").and_then(Value::as_u64).map(|t| Duration::from_millis(t.clamp(10, 60_000))).unwrap_or(crate::scanner::FILE_TIMEOUT);
            let mut r = crate::scanner::scan_buffer_with(&data, s(req, "name").unwrap_or("buffer"), timeout, None);
            r["ok"] = json!(true);
            r
        }
        #[cfg(windows)]
        "scan-path" => {
            let Some(p) = s(req, "path") else { return Some(err("INVALID_ARGUMENT")) };
            let id = s(req, "scanId").unwrap_or("").to_string();
            // 같은 scanId가 겹쳐도 실행 토큰으로 자기 등록만 해제한다
            let reg = if id.is_empty() { None } else { Some(crate::scanner::register_cancel(&id)) };
            let r = crate::scanner::scan_path(p, &opts(req), reg.as_ref().map(|(_, f)| f.as_ref()), req.get("allFiles").and_then(Value::as_bool).unwrap_or(false));
            if let Some((token, _)) = reg {
                crate::scanner::unregister_cancel(&id, token);
            }
            r
        }
        "scan-cancel" => json!({ "ok": true, "cancelled": crate::scanner::cancel(s(req, "scanId").unwrap_or("")) }),
        #[cfg(windows)]
        "path-check" => match crate::pathsafe::check_root(s(req, "path").unwrap_or("")) {
            Ok(p) => json!({ "ok": true, "path": p.to_string_lossy() }),
            Err(e) => err(e),
        },
        "exclusion-take" => json!({ "ok": true, "excluded": crate::vault::take_exclusion(s(req, "path").unwrap_or(""), s(req, "fileId").unwrap_or(""), s(req, "sha256").unwrap_or("")) }),
        #[cfg(windows)]
        "quarantine" => match vault(req) {
            Ok(v) => v.quarantine(req),
            Err(e) => e,
        },
        #[cfg(windows)]
        "restore" => match vault(req) {
            Ok(v) => v.restore(req),
            Err(e) => e,
        },
        "vault-list" => match vault(req) {
            Ok(v) => v.list(s(req, "member").unwrap_or(""), s(req, "compartment").unwrap_or("")),
            Err(e) => e,
        },
        "vault-delete" => match vault(req) {
            Ok(v) => v.delete(s(req, "member").unwrap_or(""), s(req, "compartment").unwrap_or(""), s(req, "id").unwrap_or("")),
            Err(e) => e,
        },
        #[cfg(windows)]
        "vault-recover" => match vault(req) {
            Ok(v) => v.recover(),
            Err(e) => e,
        },
        #[cfg(windows)]
        "list-ads" => {
            let p = match crate::pathsafe::check_root(s(req, "path").unwrap_or("")) {
                Ok(p) => p,
                Err(e) => return Some(err(e)),
            };
            match crate::vault::list_ads(&p) {
                Ok(a) => json!({ "ok": true, "streams": a.into_iter().map(|(n, z)| json!({ "name": n, "size": z })).collect::<Vec<_>>() }),
                Err(e) => err(e),
            }
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strict_base64() {
        assert_eq!(b64_decode("aGVsbG8=").unwrap(), b"hello");
        assert_eq!(b64_decode("aGVsbG8").unwrap(), b"hello");
        assert_eq!(b64_decode("aGVs\r\nbG8=").unwrap(), b"hello");
        assert_eq!(b64_decode("").unwrap(), b"");
        assert_eq!(b64_decode("_-8=").unwrap(), vec![0xff, 0xef]);
        // 남는 비트가 0이 아님
        assert!(b64_decode("aGVsbG9=").is_none());
        assert!(b64_decode("QR==").is_none());
        // 마지막 그룹 1글자
        assert!(b64_decode("aGVsbG8hQ").is_none());
        assert!(b64_decode("Q===").is_none());
        // 패딩이 중간에 있거나 길이가 맞지 않음
        assert!(b64_decode("aG=Vs").is_none());
        assert!(b64_decode("aGVsbG8==").is_none());
        assert!(b64_decode("QQ=").is_none());
        assert!(b64_decode("QUFB=").is_none());
        assert!(b64_decode("====").is_none());
        assert!(b64_decode("a*b=").is_none());
    }

    #[test]
    fn signal_requires_explicit_items_array() {
        assert_eq!(dispatch("signal", &json!({}))
            .unwrap()["error"], "INVALID_ARGUMENT");
        assert_eq!(dispatch("signal", &json!({ "items": "x" })).unwrap()["error"], "INVALID_ARGUMENT");
        assert_eq!(dispatch("signal", &json!({ "items": {} })).unwrap()["error"], "INVALID_ARGUMENT");
        let r = dispatch("signal", &json!({ "items": [] })).unwrap();
        assert_eq!(r["ok"], true);
        assert_eq!(r["level"], "safe");
    }

    #[test]
    fn check_urls_rejects_non_string_elements() {
        for urls in [json!(["https://naver.com", null]), json!([1]), json!([{ "url": "https://naver.com" }]), json!([["https://naver.com"]]), json!("https://naver.com")] {
            let r = dispatch("check-urls", &json!({ "urls": urls })).unwrap();
            assert_eq!(r["ok"], false, "{urls}");
            assert_eq!(r["error"], "INVALID_ARGUMENT", "{urls}");
        }
        assert_eq!(dispatch("check-urls", &json!({ "urls": ["https://naver.com"] })).unwrap()["results"].as_array().unwrap().len(), 1);
    }

    #[cfg(windows)]
    #[test]
    fn backoff_is_clamped() {
        let o = opts(&json!({ "backoffMs": [0, 500, 60_000, 60_001, u64::MAX] }));
        assert_eq!(o.backoff_ms, vec![0, 500, 60_000, 60_000, 60_000]);
    }

    #[test]
    fn scan_buffer_input_limits() {
        assert_eq!(dispatch("scan-buffer", &json!({ "dataB64": "QR==" })).unwrap()["error"], "INVALID_ARGUMENT");
        assert_eq!(dispatch("scan-buffer", &json!({ "parts": "aGVsbG8=" })).unwrap()["error"], "INVALID_ARGUMENT");
        assert_eq!(dispatch("scan-buffer", &json!({ "parts": [1] })).unwrap()["error"], "INVALID_ARGUMENT");
        // 디코딩 전에 누적 크기 상한으로 거절(실제 디코딩하지 않는다)
        let big = "A".repeat(48 * 1024 * 1024);
        let r = dispatch("scan-buffer", &json!({ "parts": [big, big] })).unwrap();
        assert_eq!(r["error"], "SIZE_LIMIT");
        let r = dispatch("scan-buffer", &json!({ "parts": ["aGVs", "bG8="] })).unwrap();
        assert_eq!(r["ok"], true);
        assert_eq!(r["status"], "ok");
    }

    #[test]
    fn base64_size_estimate_ignores_whitespace() {
        assert_eq!(b64_decoded_len_upper("aGVs\r\nbG8=\r\n"), 6);
        assert_eq!(b64_decoded_len_upper(" a G V s \t"), 3);
        assert_eq!(b64_decoded_len_upper("\r\n \t"), 0);
        // CRLF가 많이 섞인 상한 근처 입력도 디코딩 결과 기준으로 받는다
        let line = format!("{}{}\r\n", "A".repeat(76), " ".repeat(40));
        let body = line.repeat(48 * 1024 * 1024 / 57);
        assert!(body.len() as u64 / 4 * 3 > crate::scanner::MAX_FILE_BYTES + 3);
        assert!(b64_decoded_len_upper(&body) <= crate::scanner::MAX_FILE_BYTES);
        assert_ne!(buffer_input(&json!({ "dataB64": body })).err(), Some("SIZE_LIMIT"));
    }

    #[test]
    fn scan_buffer_unsupported_extension() {
        let r = dispatch("scan-buffer", &json!({ "dataB64": "aGVsbG8=", "name": "a.7z" })).unwrap();
        assert_eq!(r["ok"], true);
        assert_eq!(r["status"], "unknown");
        assert_eq!(r["code"], "UNSUPPORTED_FORMAT");
    }

    #[cfg(windows)]
    #[test]
    fn list_ads_rejects_unc() {
        assert_eq!(dispatch("list-ads", &json!({ "path": r"\\server\share\a.exe" })).unwrap()["error"], "UNSAFE_PATH");
        assert_eq!(dispatch("list-ads", &json!({ "path": "" })).unwrap()["error"], "UNSAFE_PATH");
    }
}
