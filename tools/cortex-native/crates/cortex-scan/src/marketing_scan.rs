//! Read-only marketing inputs. The callers still own post IDs, matching,
//! grading, and ledger rules. No filesystem access is needed to replay a row.
use crate::{doc_graph::js_trim, policy::re};
use cortex_core::{check_chain, is_link, Deadline, RequestFrame};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::{
    collections::HashSet,
    fs::{self, File, Metadata},
    io::{ErrorKind, Read},
    path::{Component, Path},
    time::{SystemTime, UNIX_EPOCH},
};

const LIMIT: u64 = 64 << 20;
const INVALID: &str = "CORTEX_NATIVE_REQUEST_INVALID";
const UNSAFE: &str = "CORTEX_MARKETING_UNSAFE_PATH";

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Mode {
    PostPerfIndex,
    DefectLedger,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input<'a> {
    #[serde(borrow)]
    root: &'a Path,
    mode: Mode,
}

pub(super) fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    deadline.check()?;
    let input = Input::deserialize(&request.payload).map_err(|_| INVALID)?;
    let root = input.root;
    if !root.is_absolute() || root != Path::new(&request.workspace_root) {
        return Err(UNSAFE.into());
    }
    check_chain(root.ancestors().last().ok_or(UNSAFE)?, root).map_err(|_| UNSAFE)?;
    let folders = match input.mode {
        Mode::PostPerfIndex => {
            let mut dirs = directories(root, deadline)?;
            // libuv scandir uses byte order on Unix and directory order on Windows.
            if cfg!(unix) {
                dirs.sort_unstable();
            }
            dirs.into_par_iter()
                .map(|name| post(root, name, deadline))
                .collect::<Result<Vec<_>, _>>()?
                .into_iter()
                .flatten()
                .collect()
        }
        Mode::DefectLedger => {
            let groups = directories(root, deadline)?
                .into_par_iter()
                .filter(|name| !skip(name))
                .map(|name| {
                    let mut group = Vec::new();
                    episodes(root, &root.join(name), 1, &mut group, deadline)?;
                    Ok(group)
                })
                .collect::<Result<Vec<_>, String>>()?;
            let mut dirs: Vec<_> = groups.into_iter().flatten().collect();
            dirs.sort_unstable_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            dirs.into_par_iter()
                .map(|rel| ledger(root, rel, deadline))
                .collect::<Result<Vec<_>, _>>()?
        }
    };
    deadline.check()?;
    let mut result = Map::new();
    result.insert("folders".into(), Value::Array(folders));
    Ok(Value::Object(result))
}

// Only direct children of a checked directory. Never follow a junction,
// including a Windows reparse point reported as an ordinary directory.
fn metadata(path: &Path) -> Option<Metadata> {
    path.symlink_metadata().ok().filter(|m| !is_link(m))
}

fn directories(dir: &Path, deadline: Deadline) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(names);
    };
    for entry in entries {
        deadline.check()?;
        let entry = entry.map_err(|_| "CORTEX_MARKETING_READ")?;
        if entry.file_type().is_ok_and(|t| t.is_dir())
            && (!cfg!(windows) || entry.metadata().is_ok_and(|m| !is_link(&m)))
        {
            names.push(entry.file_name().into_string().map_err(|_| UNSAFE)?);
        }
    }
    Ok(names)
}

fn skip(name: &str) -> bool {
    matches!(name, "받음" | "정지" | "node_modules" | "remotion" | ".tmp" | "frames"
        | "판본" | "판" | "검수" | "게시" | ".git")
}

fn episodes(
    root: &Path, dir: &Path, depth: usize, out: &mut Vec<String>, deadline: Deadline,
) -> Result<(), String> {
    deadline.check()?;
    check_chain(root, dir).map_err(|_| UNSAFE)?;
    let children = directories(dir, deadline)?;
    if depth > 0 && children.iter().any(|name| name == "게시") {
        let rel = dir.strip_prefix(root).map_err(|_| UNSAFE)?;
        out.push(rel.to_str().ok_or(UNSAFE)?.to_owned());
    } else if depth < 4 {
        for name in children {
            if !skip(&name) {
                episodes(root, &dir.join(name), depth + 1, out, deadline)?;
            }
        }
    }
    Ok(())
}

fn text(dir: &Path, name: &str, deadline: Deadline) -> Result<Option<String>, String> {
    deadline.check()?;
    let path = dir.join(name);
    let Some(meta) = metadata(&path).filter(Metadata::is_file) else {
        return Ok(None);
    };
    if meta.len() > LIMIT {
        return Err("CORTEX_MARKETING_FILE_TOO_LARGE".into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    if File::open(path).and_then(|f| f.take(LIMIT + 1).read_to_end(&mut bytes)).is_err() {
        return Ok(None);
    }
    if bytes.len() as u64 > LIMIT {
        return Err("CORTEX_MARKETING_FILE_TOO_LARGE".into());
    }
    deadline.check()?;
    Ok(Some(String::from_utf8(bytes).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())))
}

// JSON.parse accepts isolated UTF-16 surrogates (notably truncated log lines)
// and numbers outside serde_json's range. Keep unrepresentable inputs for the
// bridge to parse in place. A malformed line must not erase its neighbours.
#[derive(Default)]
struct JsonInputs {
    retry: Map<String, Value>,
}

impl JsonInputs {
    fn one(&mut self, field: &str, text: Option<&str>) -> Value {
        let Some(text) = text else { return Value::Null };
        let text = text.strip_prefix('\u{feff}').unwrap_or(text);
        serde_json::from_str(text).unwrap_or_else(|_| {
            self.retry.insert(field.into(), Value::from(text));
            Value::Null
        })
    }

    fn lines(&mut self, field: &str, text: Option<String>, deadline: Deadline) -> Result<Value, String> {
        let Some(text) = text else { return Ok(Value::Null) };
        let mut rows = Vec::new();
        let mut retry = Vec::new();
        // No BOM stripping here: 줄들 parses the original line, not trim(line).
        for line in text.split('\n') {
            deadline.check()?;
            if js_trim(line).is_empty() {
                continue;
            }
            match serde_json::from_str::<Value>(line) {
                Ok(v) if truthy(&v) => rows.push(v),
                Ok(_) => (),
                Err(_) => {
                    retry.push(json!([rows.len(), line]));
                    rows.push(Value::Null);
                }
            }
        }
        if !retry.is_empty() {
            self.retry.insert(field.into(), Value::Array(retry));
        }
        Ok(Value::Array(rows))
    }
}

fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64() != Some(0.0),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn urls(hits: &mut Vec<Value>, text: &str, strength: f64, deadline: Deadline) -> Result<(), String> {
    let pattern = re!(r"(?i-u:https?://(?:www\.|m\.)?(?:youtube\.com|youtu\.be|instagram\.com|facebook\.com|tiktok\.com)/[A-Za-z0-9\-._~/?#@!$&*+;=%:]+)");
    let mut seen = HashSet::new();
    for m in pattern.find_iter(text) {
        deadline.check()?;
        if seen.insert(m.as_str()) {
            hits.push(json!([m.as_str(), strength]));
        }
    }
    Ok(())
}

fn post(root: &Path, name: String, deadline: Deadline) -> Result<Option<Value>, String> {
    deadline.check()?;
    let dir = root.join(&name);
    check_chain(root, &dir).map_err(|_| UNSAFE)?;
    let publish = dir.join("게시");
    let has_pub = match metadata(&publish) {
        Some(m) if !m.is_dir() => return Err("ENOTDIR".into()),
        Some(_) => true,
        None => false,
    };
    if !has_pub && metadata(&dir.join("기획.md")).is_none() {
        return Ok(None);
    }
    let mut inputs = JsonInputs::default();
    let mut row = Map::new();
    let mut hits = Vec::new();
    row.insert("rel".into(), Value::String(name));
    row.insert("prep".into(), Value::Null);
    row.insert("result".into(), Value::Null);
    if has_pub {
        check_chain(&dir, &publish).map_err(|_| UNSAFE)?;
        let mut files = fs::read_dir(&publish).map_err(|e| match e.kind() {
            ErrorKind::PermissionDenied => "EACCES",
            _ => "CORTEX_MARKETING_READ",
        })?.map(|item| {
            item.map_err(|_| "CORTEX_MARKETING_READ")?.file_name().into_string().map_err(|_| UNSAFE)
        }).collect::<Result<Vec<_>, _>>()?;
        if cfg!(unix) {
            files.sort_unstable();
        }
        // Read the two JSON files only once, also using their source for URL matches.
        for file in files {
            if file == "성과.json" || !re!(r"(?i-u:\.(?:md|json|txt))$").is_match(&file) {
                continue;
            }
            let Some(body) = text(&publish, &file, deadline)? else { continue };
            for (filename, field) in [("준비.json", "prep"), ("게시결과.json", "result")] {
                if file == filename || (cfg!(windows) && file.eq_ignore_ascii_case(filename)) {
                    row.insert(field.into(), inputs.one(field, Some(&body)));
                }
            }
            let strong = file.starts_with("게시결과") || file.starts_with("게시글");
            urls(&mut hits, &body, if strong { 2.0 } else { 1.5 }, deadline)?;
        }
    }
    let plan = text(&dir, "기획.md", deadline)?;
    let body = plan.as_deref().unwrap_or_default();
    let first = body.split('\n').map(js_trim)
        .find(|s| !s.is_empty() && !s.starts_with("<!--")).unwrap_or_default();
    urls(&mut hits, body, 1.0, deadline)?;
    if let Some(article) = text(&dir, "게시글.md", deadline)? {
        urls(&mut hits, &article, 1.5, deadline)?;
    }
    row.insert("hasPlan".into(), Value::Bool(plan.is_some()));
    row.insert("firstLine".into(), Value::from(first));
    row.insert("urls".into(), Value::Array(hits));
    row.insert("retry".into(), Value::Object(inputs.retry));
    Ok(Some(Value::Object(row)))
}

// Match Node's msFromTimeSpec(sec, nsec) before Date truncates towards
// zero. Simply truncating the nanoseconds first loses a millisecond at the
// floating point rounding boundary. Civil date conversion as in field-cards-hook/js.rs.
fn modified_iso(time: SystemTime) -> String {
    let ns = match time.duration_since(UNIX_EPOCH) {
        Ok(d) => d.as_nanos() as i128,
        Err(e) => -(e.duration().as_nanos() as i128),
    };
    let seconds = ns.div_euclid(1_000_000_000);
    let nanos = ns.rem_euclid(1_000_000_000);
    let ms = (seconds as f64 * 1000.0 + nanos as f64 / 1_000_000.0) as i64;
    let rem = ms.rem_euclid(86_400_000);
    let days = ms.div_euclid(86_400_000) + 719_468;
    let era = days.div_euclid(146_097);
    let day = days.rem_euclid(146_097);
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let doy = day - (365 * year + year / 4 - year / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = era * 400 + year + i64::from(m <= 2);
    let y = if (0..=9999).contains(&y) { format!("{y:04}") } else { format!("{y:+07}") };
    format!("{y}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z",
        rem / 3_600_000, rem / 60_000 % 60, rem / 1000 % 60, rem % 1000)
}

// Old keys may start with a drive and an obsolete checkout name. Rebuild
// each candidate below the episode, never interpreting a drive as a prefix.
fn regular_file(dir: &Path, parts: &[&str]) -> Option<Metadata> {
    let mut path = dir.to_path_buf();
    for &part in parts {
        match part {
            "." => continue,
            ".." if path != dir => { path.pop(); }
            ".." => return None,
            _ => {
                if part.contains('\0') || (cfg!(windows) && part.contains(':'))
                    || !matches!(Path::new(part).components().next(), Some(Component::Normal(_)))
                {
                    return None;
                }
                path.push(part);
            }
        }
    }
    check_chain(dir, &path).ok()?;
    metadata(&path).filter(Metadata::is_file)
}

fn current(dir: &Path, key: &str, row: &Value) -> bool {
    let Some(expected) = row["수정"].as_str() else { return false };
    if !truthy(&row["결과"]) {
        return false;
    }
    let parts: Vec<_> = key.split(['/', '\\']).filter(|s| !s.is_empty()).collect();
    let name = dir.file_name().and_then(|s| s.to_str());
    let st = parts.iter().rposition(|p| Some(*p) == name)
        .and_then(|i| regular_file(dir, &parts[i + 1..]))
        .or_else(|| regular_file(dir, &parts))
        .or_else(|| regular_file(dir, &["게시", parts.last()?]));
    st.is_some_and(|m| row["바이트"].as_f64() == Some(m.len() as f64)
        && m.modified().is_ok_and(|t| modified_iso(t) == expected))
}

fn ledger(root: &Path, rel: String, deadline: Deadline) -> Result<Value, String> {
    deadline.check()?;
    let dir = root.join(&rel);
    let publish = dir.join("게시");
    check_chain(root, &publish).map_err(|_| UNSAFE)?;
    let read = |file| text(&publish, file, deadline);
    let mut inputs = JsonInputs::default();
    let mut row = Map::new();
    row.insert("rel".into(), Value::String(rel));
    for (field, file) in [
        ("prep", "준비.json"),
        ("blind", "미학맹검.json"),
        ("alternate", "미학맹검_대체.json"),
    ] {
        row.insert(field.into(), inputs.one(field, read(file)?.as_deref()));
    }
    let finals = inputs.lines("finals", read("최종확인_이력.jsonl")?, deadline)?;
    let single = if finals.is_null() {
        inputs.one("single", read("최종확인.json")?.as_deref())
    } else {
        Value::Null
    };
    row.insert("finals".into(), finals);
    row.insert("single".into(), single);
    row.insert("checks".into(), inputs.lines("checks", read("검사이력.jsonl")?, deadline)?);
    let mut valid = Map::new();
    let raw = read("최종본검사.json")?;
    if let Some(s) = raw.as_deref() {
        let s = s.strip_prefix('\u{feff}').unwrap_or(s);
        let mut old = serde_json::from_str::<Value>(s);
        if old.is_err() && s.contains("\\u") {
            // A truncated string elsewhere in a row must not invalidate its
            // stat fields. Restore original values for matched keys in JS.
            let clean = re!(r"\\u[dD][89a-fA-F][0-9a-fA-F]{2}").replace_all(s, "\\uFFFD");
            old = serde_json::from_str(&clean);
            inputs.retry.insert("legacy".into(), Value::from(s));
        }
        if let Ok(Value::Object(rows)) = old {
            for (key, value) in rows {
                deadline.check()?;
                if current(&dir, &key, &value) {
                    valid.insert(key, value);
                }
            }
        }
    }
    row.insert("legacy".into(), Value::Object(valid));
    let has_cuts = ["컷표.json", "컷순서.json"].iter().any(|f| metadata(&dir.join(f)).is_some());
    row.insert("hasCuts".into(), Value::Bool(has_cuts));
    row.insert("retry".into(), Value::Object(inputs.retry));
    Ok(Value::Object(row))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn node_mtime_rounds_before_time_clip() {
        let time = UNIX_EPOCH + Duration::new(1_700_000_000, 123_999_999);
        assert_eq!(modified_iso(time), "2023-11-14T22:13:20.124Z");
        let time = UNIX_EPOCH - Duration::from_micros(1500);
        assert_eq!(modified_iso(time), "1969-12-31T23:59:59.999Z");
        assert_eq!(modified_iso(UNIX_EPOCH), "1970-01-01T00:00:00.000Z");
    }

    #[test]
    fn json_lines_retain_order_and_distinguish_missing_from_empty() {
        let mut inputs = JsonInputs::default();
        let deadline = Deadline::new(Instant::now(), 5000);
        assert_eq!(inputs.lines("checks", None, deadline).unwrap(), Value::Null);
        assert_eq!(inputs.lines("checks", Some(String::new()), deadline).unwrap(), json!([]));
        let lines = "false\r\n\"x\"\n{\"a\":\"\\ud83d\"}\n\n0\nnull\n{}\n";
        let rows = inputs.lines("checks", Some(lines.into()), deadline).unwrap();
        assert_eq!(rows, json!(["x", null, {}]));
        assert_eq!(inputs.retry["checks"], json!([[1, r#"{"a":"\ud83d"}"#]]));
        assert_eq!(inputs.one("prep", Some("\u{feff}{\"ok\":1}")), json!({"ok":1}));
    }

    #[test]
    fn url_matches_are_ascii_and_deduplicated_per_source() {
        let mut hits = Vec::new();
        let deadline = Deadline::new(Instant::now(), 5000);
        let url = "HTTPS://m.YOUTUBE.com/watch?v=012_abc-DEF";
        urls(&mut hits, &format!("{url}한글 {url} https://tiKtok.com/a"), 1.5, deadline).unwrap();
        urls(&mut hits, url, 2.0, deadline).unwrap();
        assert_eq!(hits, vec![json!([url, 1.5]), json!([url, 2.0])]);
    }
}
