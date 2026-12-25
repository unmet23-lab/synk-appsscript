//! parity.cjs가 JS 원본과 대량 대조할 때 쓰는 숨은 입구(`--selftest <종류>`, stdin JSON 배열 → stdout JSON 배열).
//! 훅 경로(인자 없음)에서는 쓰이지 않는다.

use crate::{cards, command, js, pitfalls, rules, state};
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
                .map(|r| json!({ "source": r.source, "단계": r.stages, "도구": r.tools }))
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
        "running" => Value::Array(
            items
                .iter()
                .map(|p| {
                    let text = p.get(0).and_then(|v| v.as_str()).unwrap_or("");
                    let heads = command::running(text, p.get(1) == Some(&Value::Bool(true)));
                    json!([heads, command::only_reads(&heads)])
                })
                .collect(),
        ),
        // [노트 뿌리, 카드들, 오류]
        "pitfall" => Value::Array(
            items
                .iter()
                .map(|p| {
                    let root = p.get(0).and_then(|v| v.as_str()).map(std::path::Path::new);
                    let cards = p.get(1).and_then(|v| v.as_array()).cloned().unwrap_or_default();
                    pitfalls::find(root, &cards, p.get(2).and_then(|v| v.as_str()).unwrap_or(""))
                        .map_or(Value::Null, |h| json!([h.id, h.score, pitfalls::render(&h, 400)]))
                })
                .collect(),
        ),
        "pitfall-rules" => json!([pitfalls::ERROR_WORDS, pitfalls::COMMAND_LIKE, pitfalls::COMMON]),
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
