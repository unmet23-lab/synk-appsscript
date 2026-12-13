use super::{open, CHUNK, INVALID};
use cortex_core::Deadline;
use memchr::{memmem, memrchr};
use rayon::prelude::*;
use regex::Regex;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::UNIX_EPOCH,
};

fn truth(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64() != Some(0.0),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn modified(m: fs::Metadata) -> f64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0., |d| {
            d.as_secs() as f64 * 1000. + d.subsec_nanos() as f64 / 1e6
        })
}

fn read(path: &Path) -> Option<String> {
    let mut buf = Vec::new();
    open(path).ok()?.read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

type Copy = (f64, PathBuf);
fn folder(dir: &Path, since: f64) -> (Option<Copy>, Vec<(String, Copy)>) {
    static LOCAL: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i-u)^local_[0-9a-f-]+\.json$").unwrap());
    let path = dir.join("scheduled-tasks.json");
    let def = fs::metadata(&path)
        .ok()
        .map(modified)
        .filter(|t| *t != 0.)
        .map(|t| (t, path));
    let mut locals = Vec::new();
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if !LOCAL.is_match(&name) {
            continue;
        }
        let m = if e.file_type().is_ok_and(|t| t.is_symlink()) {
            fs::metadata(e.path())
        } else {
            e.metadata()
        };
        if let Ok(m) = m {
            let t = modified(m);
            if t >= since {
                locals.push((name, (t, e.path())));
            }
        }
    }
    locals.sort_unstable_by(|a, b| a.0.cmp(&b.0));
    (def, locals)
}

fn records(p: &Value, deadline: Deadline) -> Result<Value, String> {
    let since = p["since"].as_f64().ok_or(INVALID)?;
    let dirs = p["folders"].as_array().ok_or(INVALID)?;
    let lists = dirs
        .par_iter()
        .map(|v| {
            deadline.check()?;
            Ok::<_, String>(folder(Path::new(v.as_str().ok_or(INVALID)?), since))
        })
        .collect::<Result<Vec<_>, _>>()?;
    // Preserve readdir order and stable ties across mirrors.
    let mut index = HashMap::new();
    let mut copies: Vec<Vec<Copy>> = Vec::new();
    let mut defs = Vec::new();
    for (def, locals) in lists {
        defs.extend(def);
        for (name, copy) in locals {
            let i = *index.entry(name).or_insert_with(|| {
                copies.push(Vec::new());
                copies.len() - 1
            });
            copies[i].push(copy);
        }
    }
    let (definitions, rows) = rayon::join(
        || {
            defs.sort_by(|a, b| b.0.total_cmp(&a.0));
            defs.par_iter().map(|(_, f)| read(f)).collect::<Vec<_>>()
        },
        || {
            copies
                .par_iter_mut()
                .map(|group| {
                    group.sort_by(|a, b| b.0.total_cmp(&a.0));
                    for (_, path) in group {
                        let Some(text) = read(path) else { continue };
                        if !text.contains("\"scheduledTaskId\"") {
                            break;
                        }
                        let Ok(v) = serde_json::from_str::<Value>(&text) else {
                            // JSON.parse also accepts unpaired UTF-16 escapes.
                            if text.contains("\\u") {
                                return Some(json!({"retry":path}));
                            }
                            continue;
                        };
                        if truth(&v["scheduledTaskId"])
                            && v["createdAt"].as_f64().is_none_or(|n| n >= since)
                        {
                            return Some(Value::String(text));
                        }
                        break;
                    }
                    None
                })
                .collect::<Vec<_>>()
        },
    );
    let rows: Vec<_> = rows.into_iter().flatten().collect();
    Ok(json!({"definitions":definitions,"records":rows}))
}

fn has(line: &[u8], needle: &[u8]) -> bool {
    memmem::find(line, needle).is_some()
}

// Match the selector's exact expanding windows. The first partial line is
// discarded even when its first byte happens to be a record boundary.
// `select` is the selector's 필요 count: every message in the window is kept,
// as 원문끝메시지 does. Without it, stall scans keep their early stop.
fn tail(
    file: &mut fs::File,
    deadline: Deadline,
    select: Option<usize>,
) -> io::Result<Option<Vec<Value>>> {
    let need = select.unwrap_or(6);
    let message = |line: &[u8], messages: &mut Vec<Value>| match select {
        None => message(line, messages),
        Some(_) => selected(line, messages),
    };
    let size = file.seek(SeekFrom::End(0))?;
    let mut pos = size;
    let mut buf = vec![0u8; CHUNK];
    let mut carry = Vec::new();
    let mut messages = Vec::new();
    'windows: for mb in [1, 4, 16, 32] {
        let start = size.saturating_sub(mb * 1024 * 1024);
        while pos > start {
            deadline.check().map_err(io::Error::other)?;
            let len = (pos - start).min(CHUNK as u64) as usize;
            pos -= len as u64;
            file.seek(SeekFrom::Start(pos))?;
            file.read_exact(&mut buf[..len])?;
            let mut end = len;
            while let Some(i) = memrchr(b'\n', &buf[..end]) {
                let status = if carry.is_empty() {
                    message(&buf[i + 1..end], &mut messages)
                } else {
                    carry.extend(buf[i + 1..end].iter().rev());
                    carry.reverse();
                    let status = message(&carry, &mut messages);
                    carry.clear();
                    status
                };
                match status {
                    None => return Ok(None),
                    Some(true) => break 'windows,
                    _ => (),
                }
                end = i;
            }
            carry.extend(buf[..end].iter().rev());
        }
        if start == 0 {
            carry.reverse();
            if message(&carry, &mut messages).is_none() {
                return Ok(None);
            }
            break;
        }
        if messages.len() >= need {
            break;
        }
    }
    messages.reverse();
    Ok(Some(messages))
}

// Once six records and a normal assistant response are in hand, neither
// 보정앞시각 nor 알림앞오류 can reach any earlier line. Otherwise keep going
// to the end of the selector's current window, even for long notification chains.
fn message(line: &[u8], messages: &mut Vec<Value>) -> Option<bool> {
    if !has(line, br#""type":"user""#) && !has(line, br#""type":"assistant""#) {
        return Some(false);
    }
    let text = String::from_utf8_lossy(line);
    if let Ok(mut v) = serde_json::from_str::<Value>(&text) {
        if matches!(v["type"].as_str(), Some("user" | "assistant"))
            && truth(&v["message"])
            && !truth(&v["isMeta"])
        {
            let content = &v["message"]["content"];
            let plain = content.as_str().or_else(|| {
                let blocks = content.as_array()?;
                (blocks.len() == 1 && blocks[0]["type"] == "text")
                    .then(|| blocks[0]["text"].as_str())
                    .flatten()
            });
            let stop = messages.len() >= 5
                && v["type"] == "assistant"
                && plain.is_some_and(|s| {
                    !s.contains("No response requested")
                        && !s.contains("the session ended before this call")
                });
            // Never ship tool inputs, images or thinking blobs to the selector.
            if let Some(blocks) = v
                .pointer_mut("/message/content")
                .and_then(Value::as_array_mut)
            {
                for block in blocks {
                    if let Some(obj) = block.as_object_mut() {
                        obj.retain(|key, _| matches!(key.as_str(), "type" | "text" | "content"));
                    }
                }
            }
            if let Some(obj) = v.get_mut("message").and_then(Value::as_object_mut) {
                obj.retain(|key, _| key == "content");
            }
            v.as_object_mut().unwrap().retain(|k, _| {
                matches!(
                    k.as_str(),
                    "type" | "timestamp" | "message" | "origin" | "isApiErrorMessage"
                )
            });
            messages.push(v);
            return Some(stop);
        }
    } else if text.contains("\\u") {
        // Unpaired surrogate escapes are valid in JSON.parse.
        return None;
    }
    Some(false)
}

// 세션고르기 also reads model, usage, uuid and the rate limit fields.
// Never stop early: 마지막보고 may need the turn's opening user line.
fn selected(line: &[u8], messages: &mut Vec<Value>) -> Option<bool> {
    if !has(line, br#""type":"user""#) && !has(line, br#""type":"assistant""#) {
        return Some(false);
    }
    let text = String::from_utf8_lossy(line);
    let Ok(mut v) = serde_json::from_str::<Value>(&text) else {
        // Unpaired surrogate escapes are valid in JSON.parse.
        return if text.contains("\\u") {
            None
        } else {
            Some(false)
        };
    };
    if !matches!(v["type"].as_str(), Some("user" | "assistant"))
        || !truth(&v["message"])
        || truth(&v["isMeta"])
    {
        return Some(false);
    }
    if let Some(blocks) = v
        .pointer_mut("/message/content")
        .and_then(Value::as_array_mut)
    {
        for obj in blocks.iter_mut().filter_map(Value::as_object_mut) {
            obj.retain(|key, _| matches!(key.as_str(), "type" | "text" | "content"));
            if let Some(items) = obj.get_mut("content").and_then(Value::as_array_mut) {
                for item in items.iter_mut().filter_map(Value::as_object_mut) {
                    item.retain(|key, _| matches!(key.as_str(), "type" | "text"));
                }
            }
        }
    }
    if let Some(obj) = v.get_mut("message").and_then(Value::as_object_mut) {
        obj.retain(|key, _| matches!(key.as_str(), "content" | "model" | "usage"));
    }
    v.as_object_mut().unwrap().retain(|k, _| {
        matches!(
            k.as_str(),
            "type"
                | "timestamp"
                | "message"
                | "origin"
                | "isApiErrorMessage"
                | "uuid"
                | "error"
                | "apiError"
                | "apiErrorParams"
                | "quotaLimits"
        )
    });
    messages.push(v);
    Some(false)
}

fn telegram(file: &mut fs::File, deadline: Deadline) -> io::Result<bool> {
    static COMMAND: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i-u:hermes(?:\.exe)?)[\\"'`]*[[\s&&[^\x85]]\uFEFF]+(?i-u:send\b)"#).unwrap()
    });
    static SENT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r#"(?:^|\n)W*(?:sentW*(?:\r?\n|$)|Sent to N)|"success"W*:W*true"#
                .replace('W', r"[[\s&&[^\x85]]\uFEFF]")
                .replace('N', r"(?:[^\s\uFEFF]|\x85)")
                .as_str(),
        )
        .unwrap()
    });
    let mut calls = HashSet::new();
    let mut line = Vec::new();
    let size = file.metadata()?.len();
    // Two passes, as in JS. A result may precede its call in a merged log.
    for commands in [true, false] {
        file.rewind()?;
        let mut reader = BufReader::with_capacity(CHUNK, file.take(size));
        let find = memmem::Finder::new(if commands {
            b"hermes".as_slice()
        } else {
            br#""tool_result""#
        });
        loop {
            line.clear();
            if reader.read_until(b'\n', &mut line)? == 0 {
                break;
            }
            deadline.check().map_err(io::Error::other)?;
            if find.find(&line).is_none() {
                continue;
            }
            if commands {
                if !has(&line, br#""tool_use""#) {
                    continue;
                }
            } else if !calls.iter().any(|id: &String| has(&line, id.as_bytes())) {
                continue;
            }
            let Ok(v) = serde_json::from_str::<Value>(&String::from_utf8_lossy(&line)) else {
                continue;
            };
            let Some(blocks) = v["message"]["content"].as_array() else {
                continue;
            };
            for b in blocks {
                if commands && b["type"] == "tool_use" {
                    let matches = |v: &Value| v.as_str().is_some_and(|s| COMMAND.is_match(s));
                    if b["input"]
                        .as_object()
                        .is_some_and(|o| o.values().any(matches))
                        || b["input"].as_array().is_some_and(|a| a.iter().any(matches))
                    {
                        if let Some(id) = b["id"].as_str() {
                            calls.insert(id.to_owned());
                        }
                    }
                } else if !commands
                    && b["type"] == "tool_result"
                    && !truth(&b["is_error"])
                    && b["tool_use_id"]
                        .as_str()
                        .is_some_and(|id| calls.contains(id))
                {
                    let c = &b["content"];
                    if c.as_str().is_some_and(|s| SENT.is_match(s))
                        || c.as_array().is_some_and(|a| {
                            SENT.is_match(
                                &a.iter()
                                    .map(|v| {
                                        if v["type"] == "text" {
                                            v["text"].as_str().unwrap_or("")
                                        } else {
                                            ""
                                        }
                                    })
                                    .collect::<Vec<_>>()
                                    .join("\n"),
                            )
                        })
                    {
                        return Ok(true);
                    }
                }
            }
        }
        if calls.is_empty() {
            break;
        }
    }
    Ok(false)
}

pub fn scan(p: &Value, deadline: Deadline) -> Result<Value, String> {
    if p.get("folders").is_some() {
        return records(p, deadline);
    }
    let items = p["files"].as_array().ok_or(INVALID)?;
    let results = items
        .par_iter()
        .map(|item| {
            deadline.check()?;
            let path = Path::new(item["path"].as_str().ok_or(INVALID)?);
            let Ok(mut file) = open(path) else {
                return Ok(Value::Null);
            };
            let select =
                (item["selector"] == true).then(|| item["need"].as_u64().map_or(6, |n| n as usize));
            let messages = tail(&mut file, deadline, select).unwrap_or(None);
            let sent = if item["telegram"] == true {
                telegram(&mut file, deadline).ok()
            } else {
                Some(false)
            };
            Ok::<_, String>(json!({"messages":messages,"sent":sent}))
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Value::Array(results))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn scan_one(name: &str, body: &str, item: Value) -> Value {
        let path = std::env::temp_dir().join(format!(
            "cortex-selector-{}-{name}.jsonl",
            std::process::id()
        ));
        fs::write(&path, body).unwrap();
        let mut item = item;
        item["path"] = json!(path.to_string_lossy());
        let out = scan(
            &json!({ "files": [item] }),
            Deadline::new(Instant::now(), 10_000),
        )
        .unwrap();
        fs::remove_file(&path).unwrap();
        out[0]["messages"].clone()
    }

    fn lines() -> String {
        [
            json!({"type":"user","uuid":"u0","timestamp":"t0","message":{"role":"user","content":"start"}}),
            json!({"type":"user","isMeta":true,"message":{"content":"meta"}}),
            json!({"type":"assistant","uuid":"a1","timestamp":"t1","requestId":"r",
                "message":{"id":"m","model":"claude-x","usage":{"input_tokens":3,"cache_read_input_tokens":40},
                    "content":[{"type":"thinking","thinking":"secret"},
                               {"type":"tool_use","id":"tu","name":"Bash","input":{"command":"big"}}]}}),
            json!({"type":"user","uuid":"u2","timestamp":"t2","message":{"content":[
                {"type":"tool_result","tool_use_id":"tu","content":[
                    {"type":"text","text":"done","extra":1},{"type":"image","source":{"data":"AAAA"}}]}]}}),
            json!({"type":"assistant","uuid":"a3","timestamp":"t3","isApiErrorMessage":true,"error":"rate_limit",
                "apiError":"usage_limit_reached","apiErrorParams":{"rate_limit_info":{"resetsAt":1765600000,"rateLimitType":"five_hour"}},
                "quotaLimits":{"resetsAt":1},"cwd":"C:/x",
                "message":{"model":"<synthetic>","content":[{"type":"text","text":"limit"}]}}),
        ]
        .iter()
        .map(|v| v.to_string() + "\n")
        .collect()
    }

    #[test]
    fn selector_keeps_selector_fields() {
        let messages = scan_one("keep", &lines(), json!({"selector": true}));
        let m = messages.as_array().unwrap();
        assert_eq!(m.len(), 4);
        assert_eq!(m[0]["uuid"], "u0");
        assert_eq!(
            m[1],
            json!({"type":"assistant","uuid":"a1","timestamp":"t1",
                "message":{"model":"claude-x","usage":{"input_tokens":3,"cache_read_input_tokens":40},
                    "content":[{"type":"thinking"},{"type":"tool_use"}]}})
        );
        assert_eq!(
            m[2]["message"]["content"][0],
            json!({"type":"tool_result","content":[{"type":"text","text":"done"},{"type":"image"}]})
        );
        assert_eq!(
            m[3]["apiErrorParams"]["rate_limit_info"]["resetsAt"],
            1765600000
        );
        assert_eq!(m[3]["error"], "rate_limit");
        assert_eq!(m[3]["apiError"], "usage_limit_reached");
        assert_eq!(m[3]["quotaLimits"]["resetsAt"], 1);
        assert!(m[3].get("cwd").is_none());
    }

    #[test]
    fn stall_scan_shape_is_unchanged() {
        let messages = scan_one("legacy", &lines(), json!({}));
        let m = messages.as_array().unwrap();
        assert_eq!(m.len(), 4);
        assert!(m[1].get("uuid").is_none());
        assert_eq!(
            m[1]["message"],
            json!({"content":[{"type":"thinking"},{"type":"tool_use"}]})
        );
        assert!(m[3].get("apiErrorParams").is_none());
    }

    #[test]
    fn selector_needs_and_falls_back() {
        // Ten normal turns would stop a stall scan early; the selector keeps all.
        let mut body = String::new();
        for i in 0..10 {
            body += &json!({"type":"user","message":{"content":format!("q{i}")}}).to_string();
            body += "\n";
            body += &json!({"type":"assistant","message":{"content":[{"type":"text","text":format!("a{i}")}]}}).to_string();
            body += "\n";
        }
        let all = scan_one("need", &body, json!({"selector": true, "need": 400}));
        assert_eq!(all.as_array().unwrap().len(), 20);
        let early = scan_one("early", &body, json!({}));
        assert_eq!(early.as_array().unwrap().len(), 7);
        let lone = "{\"type\":\"user\",\"message\":{\"content\":\"\\ud800\"}}\n";
        assert!(scan_one("lone", lone, json!({"selector": true})).is_null());
    }
}
