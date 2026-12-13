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
fn tail(file: &mut fs::File, deadline: Deadline) -> io::Result<Option<Vec<Value>>> {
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
        if messages.len() >= 6 {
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
            let messages = tail(&mut file, deadline).unwrap_or(None);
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
