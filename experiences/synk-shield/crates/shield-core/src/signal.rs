//! 상단 신호등 4상태 집계(설계 5.3절). `ui/app.mjs`의 `aggregateSignal`과 같은 규칙:
//! 위험(`즉시 중단 권장` ≥ 1) > 주의(`확인 필요` ≥ 1 또는 BUNDLE_STALE) > 미확인(활성 `확인하지 못함` ≥ 1, 절대 초록 금지) > 안전.
//! 모르는 상태 문자열·빠진 상태도 `unknown`으로 본다. 사용자가 「확인함」으로 닫은(dismissed) `unknown`만 집계에서 빠진다.
use serde_json::{json, Value};

pub fn aggregate(items: &[Value], bundle_stale: bool) -> &'static str {
    let mut danger = 0;
    let mut caution = 0;
    let mut unknown = 0;
    for it in items {
        let status = it.get("status").and_then(Value::as_str).unwrap_or("unknown");
        let dismissed = it.get("dismissed").and_then(Value::as_bool).unwrap_or(false);
        match status {
            "danger" => danger += 1,
            "caution" => caution += 1,
            "ok" => {}
            _ => {
                if !dismissed {
                    unknown += 1
                }
            }
        }
    }
    if danger > 0 {
        "danger"
    } else if caution > 0 || bundle_stale {
        "caution"
    } else if unknown > 0 {
        "unknown"
    } else {
        "safe"
    }
}

pub fn color(level: &str) -> &'static str {
    match level {
        "danger" => "#DC2626",
        "caution" => "#D97706",
        "safe" => "#16A34A",
        _ => "#6B7280",
    }
}

pub fn badge(level: &str) -> &'static str {
    match level {
        "danger" => "즉시 중단 권장",
        "caution" => "확인 필요",
        "safe" => "확인된 위험 없음",
        _ => "확인하지 못함",
    }
}

pub fn summarize(items: &[Value], bundle_stale: bool) -> Value {
    let level = aggregate(items, bundle_stale);
    json!({ "ok": true, "level": level, "color": color(level), "badge": badge(level) })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn never_green_with_unknown() {
        assert_eq!(aggregate(&[json!({"status":"ok"}), json!({"status":"unknown"})], false), "unknown");
        assert_eq!(aggregate(&[json!({"status":"unknown","dismissed":true})], false), "safe");
        assert_eq!(aggregate(&[json!({"status":"weird"})], false), "unknown");
        assert_eq!(aggregate(&[json!({})], false), "unknown");
        assert_eq!(aggregate(&[json!({"status":"caution"}), json!({"status":"unknown"})], false), "caution");
        assert_eq!(aggregate(&[json!({"status":"danger"}), json!({"status":"caution"})], false), "danger");
        assert_eq!(aggregate(&[json!({"status":"ok"})], true), "caution");
        assert_eq!(aggregate(&[], false), "safe");
    }
}
