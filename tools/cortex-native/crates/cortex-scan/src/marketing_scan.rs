//! Read-only marketing inputs. The callers still own post IDs, matching,
//! grading, and ledger rules. No filesystem access is needed to replay a row.
use crate::{doc_graph::js_trim, node_mtime_ms, policy::re};
use cortex_core::{check_chain, is_link, Deadline, RequestFrame};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::{
    collections::{HashMap, HashSet},
    ffi::OsStr,
    fs::{self, File, Metadata},
    io::{ErrorKind, Read},
    path::{Component, Path},
    time::SystemTime,
};

const LIMIT: u64 = 64 << 20;
const INVALID: &str = "CORTEX_NATIVE_REQUEST_INVALID";
const UNSAFE: &str = "CORTEX_MARKETING_UNSAFE_PATH";

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Mode {
    PostPerfIndex,
    DefectLedger,
    Both,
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
        Mode::Both => return both(root, deadline),
        Mode::PostPerfIndex => post_dirs(root, deadline)?
            .into_par_iter()
            .map(|name| post(root, name, deadline, None))
            .collect::<Result<Vec<_>, _>>()?
            .into_iter()
            .flatten()
            .collect(),
        Mode::DefectLedger => {
            let groups = directories(root, deadline)?
                .into_par_iter()
                .map(|name| episode_group(root, &name, deadline))
                .collect::<Result<Vec<_>, String>>()?;
            let mut dirs: Vec<_> = groups.into_iter().flatten().collect();
            dirs.sort_unstable_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            dirs.into_par_iter()
                .map(|rel| ledger(root, rel, deadline, None))
                .collect::<Result<Vec<_>, _>>()?
        }
    };
    deadline.check()?;
    let mut result = Map::new();
    result.insert("folders".into(), Value::Array(folders));
    Ok(Value::Object(result))
}

fn post_dirs(root: &Path, deadline: Deadline) -> Result<Vec<String>, String> {
    let mut dirs = directories(root, deadline)?;
    // libuv scandir uses byte order on Unix and directory order on Windows.
    if cfg!(unix) {
        dirs.sort_unstable();
    }
    Ok(dirs)
}

fn episode_group(root: &Path, name: &str, deadline: Deadline) -> Result<Vec<String>, String> {
    let mut group = Vec::new();
    if !skip(name) {
        episodes(root, &root.join(name), 1, &mut group, deadline)?;
    }
    Ok(group)
}

// Only a top-level episode can belong to both lists. Keep the overlapping
// URL sources for that episode only, including failed reads (None).
type SharedJson = HashMap<&'static str, Option<String>>;

fn both(root: &Path, deadline: Deadline) -> Result<Value, String> {
    let groups = post_dirs(root, deadline)?
        .into_par_iter()
        .map(|name| {
            let rels = episode_group(root, &name, deadline)?;
            let mut shared = (rels.first() == Some(&name)).then(SharedJson::new);
            let post = post(root, name, deadline, shared.as_mut())?;
            let rows = rels.into_iter()
                .map(|rel| ledger(root, rel, deadline, shared.take()))
                .collect::<Result<Vec<_>, _>>()?;
            Ok((post, rows))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let mut posts = Vec::new();
    let mut ledgers = Vec::new();
    for (post, rows) in groups {
        posts.extend(post);
        ledgers.extend(rows);
    }
    ledgers.sort_unstable_by(|a, b| {
        a["rel"].as_str().unwrap().encode_utf16().cmp(b["rel"].as_str().unwrap().encode_utf16())
    });
    deadline.check()?;
    let mut result = Map::new();
    result.insert("schemaVersion".into(), Value::from(1));
    result.insert("mode".into(), Value::from("both"));
    result.insert("root".into(), Value::from(root.to_str().ok_or(UNSAFE)?));
    result.insert("postPerfFolders".into(), Value::Array(posts));
    result.insert("defectLedgerFolders".into(), Value::Array(ledgers));
    Ok(Value::Object(result))
}

// Only direct children of a checked directory. Never follow a junction,
// including a Windows reparse point reported as an ordinary directory.
fn metadata(path: &Path) -> Option<Metadata> {
    path.symlink_metadata().ok().filter(|m| !is_link(m))
}

fn directories(dir: &Path, deadline: Deadline) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    #[cfg(test)]
    tests::record_read(dir);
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
    #[cfg(test)]
    tests::record_read(&path);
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

// Match the JS suffix (including a bare ".md") before decoding the filename.
fn post_file(name: &OsStr) -> bool {
    #[cfg(unix)]
    let bytes = std::os::unix::ffi::OsStrExt::as_bytes(name);
    #[cfg(windows)]
    let bytes: Vec<_> = std::os::windows::ffi::OsStrExt::encode_wide(name)
        .map(|unit| u8::try_from(unit).unwrap_or(0))
        .collect();
    #[cfg(not(any(unix, windows)))]
    let bytes = name.as_encoded_bytes();
    [b".md".as_slice(), b".json", b".txt"].iter().any(|ext| {
        bytes[bytes.len().saturating_sub(ext.len())..].eq_ignore_ascii_case(ext)
    })
}

fn post(
    root: &Path, name: String, deadline: Deadline, mut shared: Option<&mut SharedJson>,
) -> Result<Option<Value>, String> {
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
        #[cfg(test)]
        tests::record_read(&publish);
        let entries = fs::read_dir(&publish).map_err(|e| match e.kind() {
            ErrorKind::PermissionDenied => "EACCES",
            _ => "CORTEX_MARKETING_READ",
        })?;
        let mut files = Vec::new();
        for item in entries {
            deadline.check()?;
            let name = item.map_err(|_| "CORTEX_MARKETING_READ")?.file_name();
            if post_file(&name) && name != "성과.json" {
                // Only this encoding failure can be retried by the JS reader.
                files.push(name.into_string().map_err(|_| format!("{UNSAFE}:NON_UTF8_FILENAME"))?);
            }
        }
        if cfg!(unix) {
            files.sort_unstable();
        }
        // Read the two JSON files only once, also using their source for URL matches.
        for file in files {
            let body = text(&publish, &file, deadline)?;
            let matches = |name: &str| file == name || (cfg!(windows) && file.eq_ignore_ascii_case(name));
            if let Some(source) = body.as_deref() {
                for (filename, field) in [("준비.json", "prep"), ("게시결과.json", "result")] {
                    if matches(filename) {
                        row.insert(field.into(), inputs.one(field, Some(source)));
                    }
                }
                let strong = file.starts_with("게시결과") || file.starts_with("게시글");
                urls(&mut hits, source, if strong { 2.0 } else { 1.5 }, deadline)?;
            }
            if let Some(cache) = shared.as_deref_mut() {
                let names = ["준비.json", "미학맹검.json", "미학맹검_대체.json", "최종확인.json", "최종본검사.json"];
                if let Some(name) = names.into_iter().find(|name| matches(name)) {
                    cache.insert(name, body);
                }
            }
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

// Date truncates towards zero after Node has computed fractional milliseconds.
fn modified_iso(time: SystemTime) -> String {
    let ms = node_mtime_ms(time) as i64;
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

// Consume escapes in pairs so escaped quotes and even runs of backslashes
// cannot start an escape. Leave all other syntax errors to serde_json.
fn sanitize_lone_surrogates_in_json(s: &str) -> String {
    fn unit(bytes: &[u8]) -> Option<u16> {
        let digits = bytes.strip_prefix(b"\\u")?.get(..4)?;
        u16::from_str_radix(std::str::from_utf8(digits).ok()?, 16).ok()
    }

    let bytes = s.as_bytes();
    let mut clean = String::with_capacity(s.len());
    let (mut i, mut start) = (0, 0);
    let mut quoted = false;
    while i < bytes.len() {
        match bytes[i] {
            b'"' => quoted = !quoted,
            b'\\' if quoted => {
                match unit(&bytes[i..]) {
                    Some(0xd800..=0xdbff)
                        if matches!(unit(&bytes[i + 6..]), Some(0xdc00..=0xdfff)) => i += 12,
                    Some(0xd800..=0xdfff) => {
                        clean.push_str(&s[start..i]);
                        clean.push_str(r"\uFFFD");
                        i += 6;
                        start = i;
                    }
                    _ => i += 2,
                }
                continue;
            }
            _ => (),
        }
        i += 1;
    }
    clean.push_str(&s[start..]);
    clean
}

fn ledger(
    root: &Path, rel: String, deadline: Deadline, mut shared: Option<SharedJson>,
) -> Result<Value, String> {
    deadline.check()?;
    let dir = root.join(&rel);
    let publish = dir.join("게시");
    check_chain(root, &publish).map_err(|_| UNSAFE)?;
    let mut read = |file: &str| match shared.as_mut().and_then(|cache| cache.remove(file)) {
        Some(body) => Ok(body),
        None => text(&publish, file, deadline),
    };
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
            let clean = sanitize_lone_surrogates_in_json(s);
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
    use std::path::PathBuf;
    use std::sync::Mutex;
    use std::time::{Duration, Instant, UNIX_EPOCH};

    // Rayon workers share the trace only during the combined scan.
    static READS: Mutex<Option<Vec<PathBuf>>> = Mutex::new(None);

    pub(super) fn record_read(path: &Path) {
        if let Some(reads) = READS.lock().unwrap().as_mut() {
            reads.push(path.to_owned());
        }
    }

    #[test]
    fn both_matches_each_serialized_folder_list() {
        let root = std::env::temp_dir().canonicalize().unwrap()
            .join(format!("marketing-both-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let write = |rel: &str, body: &str| {
            let file = root.join(rel);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, body).unwrap();
        };
        write("계획/기획.md", "<!-- comment -->\n첫 줄 https://youtu.be/ABCDEFGHIJK");
        write("😀/컷표.json", "[]");
        write("😀/게시/준비.json", r#"{"memo":"\ud800","url":"https://instagram.com/p/prep"}"#);
        write("😀/게시/게시결과.json", r#"{"url":"https://youtu.be/ABCDEFGHIJK"}"#);
        write("😀/게시/게시글.TXT", "https://instagram.com/p/post");
        write("😀/게시/참고.md", "https://instagram.com/p/ref");
        write("😀/게시/최종확인_이력.jsonl", "{\"결과\":\"통과\"}\ninvalid\n");
        write("😀/게시/최종확인.json", r#"{"결과":"old"}"#);
        write("😀/게시/검사이력.jsonl", r#"{"메모":"끝\ud83d"}"#);
        write("😀/게시/미학맹검.json", r#"{"url":"https://instagram.com/p/blind"}"#);
        write("😀/게시/미학맹검_대체.json", r#"{"value":0.10000000000000005}"#);
        write("😀/하위/게시/준비.json", "{}");
        write("ｱ/게시/최종확인.json", r#"{"결과":"통과"}"#);
        write("받음/게시/준비.json", "{}");
        write("묶음/A/B/C/게시/준비.json", r#"{"nested":true}"#);
        write("묶음/A/B/D/E/게시/준비.json", "{}");
        write("outside.mp4", "out");
        let mtime = fs::metadata(root.join("outside.mp4")).unwrap().modified().unwrap();
        write("😀/게시/최종본검사.json", &json!({
            "../outside.mp4": {"수정": modified_iso(mtime), "바이트": 3, "결과": true}
        }).to_string());

        let target = root.join("😀");
        let link = root.join("묶음/link");
        #[cfg(unix)]
        {
            use std::os::unix::ffi::OsStrExt;
            std::os::unix::fs::symlink(&target, &link).unwrap();
            fs::write(target.join("게시").join(OsStr::from_bytes(b"\xff.png")), "").unwrap();
        }
        #[cfg(windows)]
        assert!(std::process::Command::new("cmd.exe")
            .args(["/d", "/c", "mklink", "/J"]).arg(&link).arg(&target)
            .output().unwrap().status.success());

        let run = |mode: &str| {
            let request = RequestFrame {
                request_id: "both".into(),
                workspace_root: root.to_str().unwrap().into(),
                cmd: "marketing-scan".into(),
                timeout_ms: 5000,
                payload: json!({"root": root, "mode": mode}),
            };
            execute(&request, Deadline::new(Instant::now(), request.timeout_ms))
        };
        *READS.lock().unwrap() = Some(Vec::new());
        let pair = run("both").unwrap();
        let reads = READS.lock().unwrap().take().unwrap();
        let mut seen = HashSet::new();
        for path in reads.iter().filter(|p| p.starts_with(&root)) {
            assert!(seen.insert(path), "duplicate read: {path:?}");
        }
        for path in [root.clone(), target.join("게시"), target.join("게시/준비.json")] {
            assert!(seen.contains(&path), "missing read: {path:?}");
        }
        assert_eq!(pair["schemaVersion"], 1);
        assert_eq!(pair["mode"], "both");
        assert_eq!(pair["root"], json!(root));
        for (field, mode) in [
            ("postPerfFolders", "post-perf-index"),
            ("defectLedgerFolders", "defect-ledger"),
        ] {
            let single = run(mode).unwrap();
            assert_eq!(serde_json::to_vec(&pair[field]).unwrap(),
                serde_json::to_vec(&single["folders"]).unwrap());
        }
        assert_eq!(pair["postPerfFolders"].as_array().unwrap().len(), 4);
        let rows = pair["defectLedgerFolders"].as_array().unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0]["rel"], json!(Path::new("묶음").join("A").join("B").join("C")));
        assert_eq!(rows[1]["rel"], "😀");
        assert_eq!(rows[1]["hasCuts"], true);
        assert_eq!(rows[1]["legacy"], json!({}));
        assert_eq!(rows[1]["single"], Value::Null);
        assert_eq!(rows[2]["rel"], "ｱ");
        assert_eq!(rows[2]["single"]["결과"], "통과");
        #[cfg(unix)]
        {
            use std::os::unix::ffi::OsStrExt;
            fs::write(target.join("게시").join(OsStr::from_bytes(b"\xff.JsOn")), "").unwrap();
            assert_eq!(run("both").unwrap_err(), format!("{UNSAFE}:NON_UTF8_FILENAME"));
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn only_unpaired_surrogates_in_json_strings_are_replaced() {
        for unchanged in [
            r#""\uD83D\uDe00""#,
            r#""\uD800\udC00\udBff\uDFFF""#,
            r#""\\uD83D""#,
            r#"\uD83D "한글" \uDC00"#,
            r#""\uD8XZ\uD83""#,
        ] {
            assert_eq!(sanitize_lone_surrogates_in_json(unchanged), unchanged);
        }
        for (raw, expected) in [
            (r#""\uD83D""#, r#""\uFFFD""#),
            (r#""\udc00""#, r#""\uFFFD""#),
            (r#""\\\uD83D""#, r#""\\\uFFFD""#),
            (r#""한\"글\uD800\uD801\uDC00\uDfff""#, r#""한\"글\uFFFD\uD801\uDC00\uFFFD""#),
        ] {
            assert_eq!(sanitize_lone_surrogates_in_json(raw), expected);
        }
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn post_suffix_precedes_unicode_validation() {
        #[cfg(unix)]
        let invalid = |ext: &str| {
            use std::os::unix::ffi::OsStringExt;
            std::ffi::OsString::from_vec([&[0xff], ext.as_bytes()].concat())
        };
        #[cfg(windows)]
        let invalid = |ext: &str| {
            use std::os::windows::ffi::OsStringExt;
            let units: Vec<_> = std::iter::once(0xd800).chain(ext.encode_utf16()).collect();
            std::ffi::OsString::from_wide(&units)
        };
        for ext in [".mp4", ".png", ".mdx", ".Md", ".JsOn", ".TXT"] {
            let name = invalid(ext);
            assert!(name.to_str().is_none());
            assert_eq!(post_file(&name), matches!(ext, ".Md" | ".JsOn" | ".TXT"));
        }
    }

    #[test]
    fn json_numbers_round_like_v8_without_retry() {
        let mut inputs = JsonInputs::default();
        for (raw, expected) in [
            ("0.1", 0.1),
            // Rounding the significand to f64 before scaling gives ...003.
            ("0.10000000000000005", 0.10000000000000005),
            ("1.7976931348623157e+308", f64::MAX),
            ("2.2250738585072014e-308", f64::MIN_POSITIVE),
            ("0.12345678901234568", 0.12345678901234568),
            ("9007199254740993", 9007199254740992.0),
            ("5e-324", f64::from_bits(1)),
        ] {
            let number = inputs.one("prep", Some(raw));
            assert_eq!(number.as_f64(), Some(expected), "{raw}");
            assert_eq!(number.to_string().parse::<f64>().unwrap(), expected, "{raw}");
        }
        assert!(inputs.retry.is_empty());
    }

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
