//! parity.cjs가 JS 원본과 대량 대조할 때 쓰는 숨은 입구(`--selftest <종류>`, stdin JSON 배열 → stdout JSON 배열).
//! 훅 경로(인자 없음)에서는 쓰이지 않는다.

use crate::{cards, js, rules, state};
use serde_json::{json, Value};
use std::io::Read;

pub fn run(kind: &str) {
    let mut raw = String::new();
    let _ = std::io::stdin().read_to_string(&mut raw);
    let input: Value = serde_json::from_str(&raw).unwrap_or(Value::Array(vec![]));
    let items = input.as_array().cloned().unwrap_or_default();
    let out: Value = match kind {
        "rules" => Value::Array(
            rules::RULES
                .iter()
                .map(|r| json!({ "source": r.source, "파일전용": r.file_only, "단계": r.stages, "도구": r.tools }))
                .collect(),
        ),
        "infer" => Value::Array(
            items
                .iter()
                .map(|p| {
                    let c = p.get(0).and_then(|v| v.as_str()).unwrap_or("");
                    let f = p.get(1).and_then(|v| v.as_str()).unwrap_or("");
                    let r = rules::infer(c, f);
                    json!({ "단계": r.stages, "도구": r.tools })
                })
                .collect(),
        ),
        "date" => Value::Array(
            items
                .iter()
                .map(|s| match js::date_parse(s.as_str().unwrap_or("")) {
                    Some(t) => js::number_value(t),
                    None => Value::Null,
                })
                .collect(),
        ),
        "collate" => Value::Array(
            items
                .iter()
                .map(|p| {
                    let a = p.get(0).and_then(|v| v.as_str()).unwrap_or("");
                    let b = p.get(1).and_then(|v| v.as_str()).unwrap_or("");
                    Value::from(js::locale_compare(a, b) as i32)
                })
                .collect(),
        ),
        "session" => Value::Array(items.iter().map(|v| Value::from(state::state_file_name(Some(v)))).collect()),
        "line" => Value::Array(items.iter().map(|c| Value::from(cards::line_of(c))).collect()),
        _ => Value::Null,
    };
    println!("{}", out);
}
