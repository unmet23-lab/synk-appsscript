use super::{open, CHUNK, INVALID};
use cortex_core::Deadline;
use memchr::{memchr, memchr_iter};
use rayon::prelude::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::Path,
};

const READ: &str = "CORTEX_TRANSCRIPT_READ";

// A projection is still classified by the original JS adapter. In particular
// never discard an unknown type, a human marker or an AskUserQuestion answer.
// Keep the original string where JS property order affects the excerpt.
struct Projection<'a> {
    format: &'a str,
    known: HashSet<&'a str>,
    attachments: HashSet<&'a str>,
    summary: bool,
}

impl Projection<'_> {
    fn line(&self, line: &[u8]) -> Option<String> {
        if line.iter().all(|c| matches!(c, 0 | 32 | 9 | 13)) {
            return None;
        }
        let Ok(s) = std::str::from_utf8(line) else {
            return Some(String::new());
        };
        let Ok(mut v) = serde_json::from_str::<Value>(s) else {
            return Some(s.into());
        };
        let t = v["type"].as_str().unwrap_or("");
        if self.format == "Codex" {
            if matches!(
                t,
                "session_meta"
                    | "turn_context"
                    | "world_state"
                    | "token_usage_record"
                    | "compacted"
            ) {
                return None;
            }
            if t == "response_item" {
                let p = &v["payload"];
                if matches!(
                    p["type"].as_str(),
                    Some(
                        "reasoning"
                            | "function_call_output"
                            | "custom_tool_call_output"
                            | "additional_tools"
                            | "compaction"
                            | "configuration_update"
                            | "agent_message"
                            | "web_search_call"
                    )
                ) || (p["type"] == "message"
                    && matches!(
                        p["role"].as_str(),
                        Some("user" | "developer" | "system" | "assistant")
                    ))
                {
                    return None;
                }
            }
            return Some(s.into());
        }
        if !self.format.is_empty()
            || !v.is_object()
            || v["origin"]["kind"] == "human"
            || v["turnOrigin"] == "human"
            || v["attachment"]["origin"]["kind"] == "human"
            || v["attachment"]["humanTurn"] == true
        {
            return Some(s.into());
        }
        match t {
            "assistant" => {
                if v["isSidechain"] == true {
                    return None;
                }
                // Tool inputs retain their insertion order in full excerpts.
                if let Some(blocks) = v
                    .pointer_mut("/message/content")
                    .and_then(Value::as_array_mut)
                {
                    if !self.summary && blocks.iter().any(|b| b["type"] == "tool_use") {
                        return Some(s.into());
                    }
                    blocks.retain(|b| {
                        if self.summary {
                            b["type"] == "tool_use"
                                && matches!(
                                    b["name"].as_str(),
                                    Some("Edit" | "Write" | "MultiEdit" | "NotebookEdit")
                                )
                        } else {
                            b["type"] == "text"
                        }
                    });
                }
                if let Some(obj) = v.get_mut("message").and_then(Value::as_object_mut) {
                    obj.retain(|k, _| k == "content");
                }
                v.as_object_mut().unwrap().retain(|k, _| {
                    matches!(
                        k.as_str(),
                        "type" | "timestamp" | "attachment" | "cwd" | "message"
                    )
                });
                Some(v.to_string())
            }
            "user" if v.get("origin").is_none() && !v["toolUseResult"]["questions"].is_array() => {
                Some(
                    json!({
                        "type": "user", "timestamp": v["timestamp"],
                        "attachment": {"timestamp": v["attachment"]["timestamp"]}
                    })
                    .to_string(),
                )
            }
            "attachment" => {
                let a = v["attachment"]["type"].as_str();
                if a.is_some_and(|k| k != "queued_command" && self.attachments.contains(k)) {
                    None
                } else {
                    Some(s.into())
                }
            }
            _ if v["type"].is_string() && self.known.contains(t) => None,
            _ => Some(s.into()),
        }
    }
}

fn names(v: &Value) -> HashSet<&str> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

pub fn extract(
    p: &Value,
    deadline: Deadline,
    mut emit: Option<&mut dyn FnMut(Value) -> Result<(), String>>,
) -> Result<Value, String> {
    let mut file = open(Path::new(p["path"].as_str().ok_or(INVALID)?)).map_err(|_| READ)?;
    let start = p["start"].as_u64().unwrap_or(0);
    let end = match p["end"].as_u64() {
        Some(n) => n,
        None => file.metadata().map_err(|_| READ)?.len(),
    };
    file.seek(SeekFrom::Start(start)).map_err(|_| READ)?;
    // Bound in-flight data, including a single unfinished record. Offsets
    // always refer to the original bytes, before projecting any JSON fields.
    let capacity = (end.saturating_sub(start)).clamp(1, (8 * CHUNK) as u64) as usize;
    let mut reader = BufReader::with_capacity(capacity, file.take(end.saturating_sub(start)));
    let max = p["lineMax"].as_u64().unwrap_or(64 * 1024 * 1024);
    let projection = Projection {
        format: p["format"].as_str().unwrap_or(""),
        summary: p["summary"] == true,
        known: names(&p["known"]),
        attachments: names(&p["attachments"]),
    };
    let mut skip = p["skipFirst"] == true;
    let mut pos = start;
    let mut offset = start;
    let digest = p["digest"] != false;
    let mut hash = Sha256::new();
    let mut complete = hash.clone();
    let mut line = Vec::new();
    let mut rows = Vec::new();
    let mut bytes = 0;
    loop {
        deadline.check()?;
        let buf = reader.fill_buf().map_err(|_| READ)?;
        if buf.is_empty() {
            break;
        }
        // A crossing record uses the carry buffer. All other complete
        // records borrow directly from the reader until the batch joins.
        let mut records = Vec::new();
        let mut used = 0;
        if !line.is_empty() {
            if let Some(i) = memchr(b'\n', buf) {
                if pos + i as u64 - offset <= max {
                    line.extend_from_slice(&buf[..i]);
                }
            }
        }
        for i in memchr_iter(b'\n', buf) {
            if !skip {
                let size = pos + i as u64 - offset;
                if size > max {
                    records.push((offset, None));
                } else if size != 0 {
                    if used == 0 && !line.is_empty() {
                        records.push((offset, Some(line.as_slice())));
                    } else {
                        records.push((offset, Some(&buf[used..i])));
                    }
                }
            }
            used = i + 1;
            offset = pos + used as u64;
            skip = false;
        }
        let update = || {
            if digest {
                if used > 0 {
                    hash.update(&buf[..used]);
                    complete = hash.clone();
                }
                hash.update(&buf[used..]);
            }
        };
        let project = |(at, data): (u64, Option<&[u8]>)| {
            let text = match data {
                Some(line) => Value::String(projection.line(line)?),
                None => Value::Null,
            };
            Some((at, text))
        };
        let batch: Vec<_> = if buf.len() >= CHUNK && records.len() > 1 {
            rayon::join(update, || {
                records
                    .into_par_iter()
                    .with_min_len(16)
                    .filter_map(project)
                    .collect()
            })
            .1
        } else {
            let mut update = update;
            update();
            records.into_iter().filter_map(project).collect()
        };
        for (at, text) in batch {
            bytes += text.as_str().map_or(0, str::len) + 32;
            rows.push(Value::Array(vec![Value::from(at), text]));
            if bytes >= 2 * 1024 * 1024 {
                if let Some(send) = &mut emit {
                    send(json!({"rows":std::mem::take(&mut rows),"more":true}))?;
                    bytes = 0;
                } else if bytes > 24 * 1024 * 1024 {
                    return Err("CORTEX_TRANSCRIPT_STREAM_REQUIRED".into());
                }
            }
        }
        if used > 0 {
            line.clear();
        }
        pos += buf.len() as u64;
        if !skip && pos - offset <= max {
            line.extend_from_slice(&buf[used..]);
        }
        let n = buf.len();
        reader.consume(n);
    }
    let sha = digest.then(|| format!("{:x}", complete.finalize()));
    Ok(json!({"rows":rows,"end":offset,"sha256":sha}))
}
