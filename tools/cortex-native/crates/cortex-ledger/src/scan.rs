use super::*;
use regex::Regex;
use serde_json::value::RawValue;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader},
    sync::LazyLock,
};

type Key = (String, String, String, String, String, bool);
fn classify(record: &Value, allowed: &Value) -> (String, String, String, String) {
    static DIGITS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:[0-9][._-]?){7,}").unwrap());
    let direct = record.get("rpcName").is_some() || record.get("rpcArgs").is_some();
    let kind = if direct {
        "rpc"
    } else {
        record["recordKind"]
            .as_str()
            .filter(|s| {
                matches!(
                    *s,
                    "taste_human_diff" | "decision_trace" | "delayed_reward" | "rpc"
                )
            })
            .unwrap_or("unknown")
    };
    let args = &record["rpcArgs"];
    let mut layer = if direct {
        args["p_execution_layer"].as_str()
    } else {
        match kind {
            "taste_human_diff" if record["source"] == "review_patch_resolved" => {
                Some("L2_SYSTEM2_LLM")
            }
            "taste_human_diff" => Some("L3_HUMAN"),
            "decision_trace" => record["executionLayer"].as_str(),
            "delayed_reward" => Some("L0_CODE"),
            _ => None,
        }
    }
    .unwrap_or("unknown");
    if layer == "L2_LLM" {
        layer = "L2_SYSTEM2_LLM"
    }
    if !rpc::LAYERS.contains(&layer) {
        layer = "unknown"
    }
    let unit = if direct {
        &args["p_business_unit"]
    } else {
        &record["businessUnit"]
    };
    let mut sig = if direct {
        args.get("p_task_signature")
    } else {
        record.get("taskSignature")
    }
    .and_then(Value::as_str)
    .unwrap_or_default()
    .to_owned();
    if kind == "delayed_reward"
        && record.get("taskSignature").is_none()
        && let Some(h) = record["rewardHorizon"].as_str()
    {
        sig = format!("marketing.post_perf.{}", h.to_lowercase())
    }
    let valid = rpc::signature(&sig) && !DIGITS.is_match(&sig);
    let prefix = if valid {
        sig.split_once('.').map(|x| x.0)
    } else if kind == "delayed_reward" {
        Some("marketing")
    } else {
        None
    };
    let engine = match prefix {
        Some("taste" | "contents" | "marketing" | "artist") => "SYNK-Taste-1",
        Some("fluency" | "academy" | "speech" | "lang" | "language") => "SYNK-Fluency-1",
        Some("motif") => "SYNK-Motif-Policy-1",
        Some("guard" | "review" | "safety") => "SYNK-Guard-1",
        _ => match unit.as_str() {
            Some("CONTENTS" | "MARKETING" | "ARTIST") => "SYNK-Taste-1",
            Some("ACADEMY") => "SYNK-Fluency-1",
            _ => "unassigned",
        },
    };
    let safe = if !valid {
        ""
    } else if allowed
        .as_array()
        .is_some_and(|a| a.iter().any(|s| s == &sig))
    {
        &sig
    } else {
        "unregistered"
    };
    (kind.into(), engine.into(), safe.into(), layer.into())
}
pub fn scan(root: &Path, p: &Value, d: Deadline) -> Result<Value> {
    let mut counts: HashMap<Key, u64> = HashMap::new();
    let mut unreadable = 0;
    let mut skipped = 0;
    let mut segments = json!({"active":0,"deferred":0,"quarantine":0});
    for entry in p["segments"].as_array().ok_or(INVALID)? {
        let bucket = entry["bucket"].as_str().ok_or(INVALID)?;
        let folder = match bucket {
            "active" => "",
            "deferred" | "quarantine" => bucket,
            _ => return Err(INVALID.into()),
        };
        let name = entry["name"]
            .as_str()
            .filter(|s| segment_time(s).is_some())
            .ok_or(INVALID)?;
        let Ok(f) = single(&root.join(folder).join(name)) else {
            skipped += 1;
            continue;
        };
        segments[bucket] = json!(segments[bucket].as_u64().unwrap() + 1);
        let mut first = true;
        for line in BufReader::new(f).lines() {
            d.check()?;
            let Ok(line) = line else {
                unreadable += 1;
                continue;
            };
            let line = line.trim_start_matches('\u{feff}');
            if line.trim().is_empty() {
                continue;
            }
            let header = first && line.starts_with("{\"_spoolHold\":");
            first = false;
            if header {
                continue;
            }
            let Ok(raw) = serde_json::from_str::<&RawValue>(line) else {
                unreadable += 1;
                continue;
            };
            let record = serde_json::from_str(raw.get()).unwrap_or(Value::Null);
            let (kind, engine, sig, layer) = classify(&record, &p["allowedSignatures"]);
            let convertible =
                bucket == "active" && rpc::calls(raw, "00000000000000000000000000000000").is_some();
            *counts
                .entry((bucket.into(), kind, engine, sig, layer, convertible))
                .or_default() += 1;
        }
    }
    let rows: Vec<_> = counts.into_iter().collect();
    Ok(
        json!({"counts":rows,"segments":segments,"unreadableLines":unreadable,"skippedEntries":skipped}),
    )
}
