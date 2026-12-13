//! Worker-only selection. Never persist a prompt or change hook session state.
use aho_corasick::AhoCorasick;
use cortex_core::{Deadline, RequestFrame};
use regex::RegexBuilder;
use serde_json::{json, Value};
use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use synk_field_cards_hook::{cards, js, rules};

fn context(command: &str, file: &str) -> Result<rules::Inferred, String> {
    // Each top-level regex alternative contributes a mandatory literal. Keep
    // rules with no such literal, then verify candidates in JS insertion order.
    let mut hit = vec![false; rules::RULES.len()];
    let mut patterns = Vec::new();
    let mut owner = Vec::new();
    for (idx, rule) in rules::RULES.iter().enumerate() {
        if let Some(anchors) = rules::anchors(rule.source) {
            for literal in anchors {
                patterns.push(literal);
                owner.push(idx);
            }
        } else {
            hit[idx] = true;
        }
    }
    let ac = AhoCorasick::builder()
        .ascii_case_insensitive(true)
        .build(patterns)
        .map_err(|e| e.to_string())?;
    for text in [command, file] {
        for found in ac.find_overlapping_iter(text) {
            hit[owner[found.pattern().as_usize()]] = true;
        }
    }
    let selected = rules::RULES
        .iter()
        .zip(hit)
        .filter_map(|(r, yes)| yes.then_some(r));
    Ok(rules::infer_from(command, file, selected))
}

// The JS fallback uses the same ordered replacements. Only mask the card
// block, never the user's original instructions.
fn mask(mut text: String) -> Result<String, String> {
    let specs: Vec<Vec<String>> = serde_json::from_str(include_str!("../../../worker-mask.json"))
        .map_err(|e| e.to_string())?;
    let ascii = regex::Regex::new(r"\[(?:A-Za-z|a-zA-Z)[^\]]*\]").unwrap();
    for spec in specs {
        // JS without /u uses ASCII word boundaries and ASCII case folding.
        let pattern = spec[0]
            .replace(r"\b", r"(?-u:\b)")
            .replace("[^A-Za-z]", "(?-i:[^A-Za-z])");
        let pattern = ascii.replace_all(&pattern, "(?-u:$0)");
        let re = RegexBuilder::new(&pattern)
            .case_insensitive(spec.get(2).is_some_and(|s| s.contains('i')))
            .build()
            .map_err(|e| e.to_string())?;
        if let Some(keep) = spec.get(3) {
            let keep = regex::Regex::new(keep).map_err(|e| e.to_string())?;
            text = re
                .replace_all(&text, |c: &regex::Captures<'_>| {
                    if keep.is_match(&c[0]) {
                        c[0].to_owned()
                    } else {
                        spec[1].clone()
                    }
                })
                .into_owned();
        } else if let std::borrow::Cow::Owned(next) = re.replace_all(&text, spec[1].as_str()) {
            text = next;
        }
    }
    Ok(text)
}

pub fn execute(req: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    let input = &req.payload;
    if let Some(ms) = input["__testForceHangMs"].as_u64() {
        std::thread::sleep(std::time::Duration::from_millis(ms).min(deadline.remaining()));
        deadline.check()?;
    }
    let root = Path::new(input["cardsRoot"].as_str().unwrap_or(&req.workspace_root));
    let command = input["command"].as_str().unwrap_or("");
    let files = match &input["files"] {
        Value::String(s) => s.clone(),
        Value::Array(v) => v
            .iter()
            .filter_map(Value::as_str)
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(","),
        _ => String::new(),
    };
    let max_cards = input["maxCards"]
        .as_u64()
        .filter(|&n| n > 0)
        .and_then(|n| usize::try_from(n).ok())
        .unwrap_or(cards::MAX_CARDS);
    let infer = context(command, &files)?;
    deadline.check()?;
    let picked = if infer.is_empty() {
        Vec::new()
    } else {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?;
        let rows = cards::stream_ledgers(root).map_err(|_| "CARD_LEDGER_IO")?;
        cards::pick_with_limit(
            rows,
            &infer.stages,
            &infer.tools,
            command,
            &files,
            &js::kst_date(now.as_millis() as f64),
            max_cards,
        )
        .map_err(|_| "CARD_LEDGER_INVALID")?
    };
    let ids: Vec<_> = picked.iter().map(|card| &card["id"]).collect();
    let text = if picked.is_empty() {
        String::new()
    } else {
        mask(cards::render(
            &picked,
            "[현장 지식 카드]",
            "지금 작업에 맞는 살아있는 함정",
        ))?
    };
    let mut result = json!({"cardIds": ids, "text": text});
    if let Some(prompt) = input["prompt"].as_str() {
        result["injected"] = json!(!text.is_empty());
        result["prompt"] = if text.is_empty() {
            json!(prompt)
        } else {
            json!(format!("{text}\n\n{prompt}"))
        };
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn overlapping_literals_keep_file_only_rules_and_boundaries() {
        for (command, file) in [
            ("GIT push\nnode --test", "tools/공개.js"),
            ("ffmpeg2", "Film.tsx"),
            ("", "desktop\\src\\main.js"),
            ("tools/검수묶음.mjs", ""),
        ] {
            assert_eq!(context(command, file).unwrap(), rules::infer(command, file));
        }
    }
    #[test]
    fn mask_only_secrets() {
        let plain = "CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED tests/cortex-wave3b-workspace-and-scan.test.mjs";
        assert_eq!(mask(plain.into()).unwrap(), plain);
        assert_eq!(
            mask("전01012345678후 한Bearer ABCD123456한".into()).unwrap(),
            "전[전화]후 한Bearer [지움]한"
        );
        assert_eq!(
            mask("tools/sample.js api_key='dummy value' user@example.invalid".into()).unwrap(),
            "tools/sample.js api_key=[지움] [메일]"
        );
    }
}
