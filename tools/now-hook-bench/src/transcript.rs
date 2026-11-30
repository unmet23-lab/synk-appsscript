use crate::documents::ko_cmp;
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;
use std::borrow::Cow;
use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::LazyLock;

const TAIL_BYTES: u64 = 24 * 1024 * 1024;
const HEAD_BYTES: u64 = 256 * 1024;
const CONTEXT_UNITS: usize = 4 * 1024 * 1024;
const MAX_LINE_UNITS: usize = 300 * 1024;
const JS_SPACE: &str = r"\x09-\x0d\x20\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

#[derive(Debug)]
pub struct Place {
    pub name: String,
    pub score: u64,
    pub edits: u64,
}

#[derive(Default, Debug)]
pub struct Transcript {
    pub places: Vec<Place>,
    pub path_scores: HashMap<String, u64>,
    pub path_order: Vec<String>,
    pub path_edits: HashMap<String, u64>,
    pub start_time: Option<String>,
    pub last_injection: Option<String>,
    pub size: Option<u64>,
    pub context: String,
}

static ROOTS: LazyLock<[Regex; 3]> = LazyLock::new(|| {
    [
        r"(?i)/SYNK-worktrees/SYNK-appsscript/[^/]+(?:/(.*))?$",
        r"(?i)/SYNK-appsscript/\.claude/worktrees/[^/]+(?:/(.*))?$",
        r"(?i)/SYNK-appsscript(?:/(.*))?$",
    ]
    .map(|s| Regex::new(s).unwrap())
});
static CD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r#"^[{JS_SPACE}]*cd[{JS_SPACE}]+(?:"([^"]+)"|'([^']+)'|([^{JS_SPACE}]+))[{JS_SPACE}]*(?:&&|;|\n)"#)).unwrap()
});
static WORD_BREAK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r#"[{JS_SPACE}"'`|;&()<>=]+"#)).unwrap());
static FIRST_TIMESTAMP: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#""timestamp":"([^"]+)""#).unwrap());

fn js_space(c: char) -> bool {
    c == '\u{feff}' || (c != '\u{85}' && c.is_whitespace())
}

pub fn repo_relative_cwd(cwd: &str) -> Option<String> {
    let slashes = cwd.trim_matches(js_space).replace('\\', "/");
    let value = slashes.trim_end_matches('/');
    ROOTS.iter().find_map(|pattern| {
        pattern
            .captures(value)
            .map(|captures| captures.get(1).map_or("", |m| m.as_str()).to_owned())
    })
}

fn is_absolute(value: &str) -> bool {
    let bytes = value.as_bytes();
    value.starts_with(['/', '~'])
        || (bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':')
}

fn root_file(value: &str) -> bool {
    [".js", ".md", ".cjs", ".mjs"]
        .iter()
        .any(|ext| value.ends_with(ext))
}

fn relative_path(path: &str, cwd: Option<&str>) -> Option<String> {
    let value = path
        .trim_matches(js_space)
        .trim_start_matches(['\'', '"', '`'])
        .trim_end_matches(['\'', '"', '`', ',', ';', ':', ')'])
        .replace('\\', "/");
    if value.is_empty() {
        return None;
    }
    if is_absolute(&value) {
        return repo_relative_cwd(&value).filter(|s| !s.is_empty());
    }
    let cwd = cwd?;
    if cwd.starts_with('/') {
        return None;
    }
    let mut parts = Vec::new();
    for part in cwd.split('/').chain(value.split('/')) {
        match part {
            "" | "." => {}
            ".." if parts.last().is_some_and(|p| *p != "..") => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    let first = parts.first()?;
    if first.starts_with("..") {
        return None;
    }
    let mut normalized = parts.join("/");
    if value.ends_with('/') {
        normalized.push('/');
    }
    let named_file = !normalized.contains('/')
        && root_file(&normalized)
        && normalized
            .rsplit_once('.')
            .is_some_and(|(name, _)| !name.is_empty());
    if matches!(
        *first,
        "experiences"
            | "packages"
            | "desktop"
            | "tools"
            | "docs"
            | "server"
            | "supabase"
            | ".claude"
    ) || named_file
    {
        Some(normalized)
    } else {
        None
    }
}

fn place_of(path: &str) -> Option<String> {
    let s = path.trim_end_matches('/');
    if s.contains(['*', '?', '{', '}', '$', '<', '>'])
        || s.starts_with("docs/_ops/")
        || s.starts_with("docs/현장노트/")
        || s.starts_with("tests/")
        || s.starts_with(".tmp/")
        || s.starts_with(".git/")
        || s.starts_with("node_modules/")
        || s.contains("/node_modules/")
        || (s.starts_with(".claude/") && !s.starts_with(".claude/skills/"))
        || matches!(
            s,
            "AGENTS.md"
                | "CLAUDE.md"
                | "docs/AI_운영원칙.md"
                | "docs/문서_지도.md"
                | "package.json"
                | "package-lock.json"
        )
    {
        return None;
    }
    let parts: Vec<_> = s.split('/').filter(|p| !p.is_empty()).collect();
    let n = match parts.as_slice() {
        ["experiences" | "packages" | "desktop" | "server" | "supabase", _, ..] => 2,
        ["tools", "lib", _, ..] => 3,
        ["tools", "lib"] => return None,
        ["tools", _, ..] => 2,
        ["docs", "마케팅"
        | "디자인"
        | "캐릭터"
        | "유지비_BM"
        | "지원사업"
        | "오프라인_공간설계"
        | "PATH_정착관리", _, ..] => 3,
        ["docs", _, ..] => 2,
        [".claude", "skills", _, ..] => 3,
        [name] if root_file(name) => return Some(s.to_owned()),
        _ => return None,
    };
    if parts.len() == 2 && parts[0] == "docs" {
        return Some(s.to_owned());
    }
    Some(parts[..n].join("/"))
}

fn interpreter(word: &str) -> bool {
    matches!(
        word.rsplit(['/', '\\'])
            .next()
            .unwrap_or(word)
            .to_ascii_lowercase()
            .as_str(),
        "node"
            | "node.exe"
            | "python"
            | "python3"
            | "py"
            | "python.exe"
            | "deno"
            | "bun"
            | "npx"
            | "tsx"
            | "bash"
            | "sh"
            | "pwsh"
            | "powershell"
    )
}

fn command_paths(command: &str, mut cwd: Option<String>, mut add: impl FnMut(String)) {
    if let Some(caps) = CD.captures(command) {
        let dest = (1..=3).find_map(|i| caps.get(i)).unwrap().as_str();
        cwd = if is_absolute(dest) {
            repo_relative_cwd(dest)
        } else {
            relative_path(dest, cwd.as_deref())
        };
    }
    let mut previous = None;
    for word in WORD_BREAK.split(command).filter(|w| !w.is_empty()) {
        if word.contains(['/', '\\']) && !previous.is_some_and(|p| p == "cd" || interpreter(p)) {
            if let Some(path) = relative_path(word, cwd.as_deref()) {
                add(path);
            }
        }
        if !word.starts_with('-') {
            previous = Some(word);
        }
    }
}

fn truthy(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(false) => false,
        Value::Number(n) => n.as_f64() != Some(0.0),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn path_text(value: &Value) -> Cow<'_, str> {
    match value {
        Value::String(s) => Cow::Borrowed(s),
        Value::Array(a) => Cow::Owned(a.iter().map(path_text).collect::<Vec<_>>().join(",")),
        Value::Number(n) => Cow::Owned(n.to_string()),
        Value::Null => Cow::Borrowed(""),
        Value::Bool(b) => Cow::Borrowed(if *b { "true" } else { "false" }),
        Value::Object(_) => Cow::Borrowed("[object Object]"),
    }
}

fn add_tool(cwd: Option<&str>, name: &str, input: &ToolInput, mut add: impl FnMut(String, bool)) {
    let edit = matches!(name, "Edit" | "Write" | "NotebookEdit" | "MultiEdit");
    if edit || matches!(name, "Read" | "Grep" | "Glob") {
        let file = if truthy(&input.file_path) {
            &input.file_path
        } else if edit {
            &input.notebook_path
        } else {
            &input.path
        };
        if let Some(rel) = relative_path(&path_text(file), cwd) {
            add(rel, edit);
        }
    } else if let Some(cmd) = input.command.as_str() {
        let edited = cmd.contains("바로올리기.js") || cmd.contains("내커밋.js");
        command_paths(cmd, cwd.map(str::to_owned), |rel| add(rel, edited));
    }
}

// Serde skips tool contents and text messages as JSON tokens. They still count towards the
// context limit in their original spelling, including deep values and isolated UTF-16 escapes.
#[derive(Deserialize, Default)]
#[serde(default)]
struct Header {
    #[serde(rename = "type")]
    kind: String,
    subtype: Option<String>,
}

#[derive(Deserialize)]
struct Attachment {
    timestamp: Option<String>,
    attachment: Header,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ToolInput {
    file_path: Value,
    notebook_path: Value,
    path: Value,
    command: Value,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Block {
    #[serde(rename = "type")]
    kind: String,
    name: String,
    input: Option<ToolInput>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Message {
    content: Vec<Block>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Assistant {
    cwd: Value,
    #[serde(rename = "isSidechain")]
    sidechain: Value,
    message: Message,
}

fn cwd_of(v: &Value) -> Option<String> {
    if truthy(v) {
        repo_relative_cwd(&path_text(v))
    } else {
        Some(String::new())
    }
}

fn record_details(raw: &str, result: &mut Transcript, scores: &mut Scores) -> Option<bool> {
    if let Ok(meta) = serde_json::from_str::<Header>(raw) {
        match meta.kind.as_str() {
            "system" => return Some(meta.subtype.as_deref() == Some("compact_boundary")),
            "attachment" if raw.contains("〔지금 상태〕") => {
                if let Ok(row) = serde_json::from_str::<Attachment>(raw) {
                    if row.attachment.kind == "hook_additional_context" {
                        if let Some(t) = row.timestamp.filter(|s| !s.is_empty()) {
                            result.last_injection = Some(t);
                        }
                    }
                    return Some(false);
                }
            }
            "assistant" => {
                if let Ok(row) = serde_json::from_str::<Assistant>(raw) {
                    if !truthy(&row.sidechain) {
                        let cwd = cwd_of(&row.cwd);
                        for block in row.message.content {
                            if block.kind == "tool_use" {
                                if let Some(input) = block.input {
                                    add_tool(cwd.as_deref(), &block.name, &input, |p, e| {
                                        scores.add(result, p, e)
                                    });
                                }
                            }
                        }
                    }
                    return Some(false);
                }
            }
            _ => return Some(false),
        }
    }
    // Duplicate fields take their last value in JSON.parse. Heterogeneous arrays are valid too.
    let row = match serde_json::from_str::<Value>(raw) {
        Ok(row) => row,
        Err(_) => {
            return serde_json::from_str::<serde::de::IgnoredAny>(raw)
                .ok()
                .map(|_| false)
        }
    };
    if row["type"] == "attachment"
        && row["attachment"]["type"] == "hook_additional_context"
        && raw.contains("〔지금 상태〕")
    {
        if let Some(t) = row["timestamp"].as_str().filter(|t| !t.is_empty()) {
            result.last_injection = Some(t.to_owned());
        }
    }
    if row["type"] == "assistant" && !truthy(&row["isSidechain"]) {
        let cwd = cwd_of(&row["cwd"]);
        if let Some(blocks) = row["message"]["content"].as_array() {
            for block in blocks {
                let input = &block["input"];
                if block["type"] != "tool_use" || !truthy(input) {
                    continue;
                }
                let subset = ToolInput {
                    file_path: input["file_path"].clone(),
                    notebook_path: input["notebook_path"].clone(),
                    path: input["path"].clone(),
                    command: input["command"].clone(),
                };
                add_tool(
                    cwd.as_deref(),
                    block["name"].as_str().unwrap_or(""),
                    &subset,
                    |p, e| scores.add(result, p, e),
                );
            }
        }
    }
    Some(row["type"] == "system" && row["subtype"] == "compact_boundary")
}

#[derive(Default)]
struct Scores {
    // A stable sort uses the first occurrence when the Korean collator considers two spellings equal.
    order: HashMap<String, usize>,
    places: Vec<Place>,
}

impl Scores {
    fn add(&mut self, result: &mut Transcript, rel: String, edit: bool) {
        let Some(name) = place_of(&rel) else {
            return;
        };
        let i = *self.order.entry(name.clone()).or_insert_with(|| {
            self.places.push(Place {
                name,
                score: 0,
                edits: 0,
            });
            self.places.len() - 1
        });
        let score = if edit { 3 } else { 1 };
        self.places[i].score += score;
        self.places[i].edits += u64::from(edit);
        let path = rel.trim_end_matches('/').to_owned();
        *result.path_scores.entry(path.clone()).or_insert_with(|| {
            result.path_order.push(path.clone());
            0
        }) += score;
        if edit {
            *result.path_edits.entry(path).or_default() += 1;
        }
    }

    fn ranked(mut self) -> Vec<Place> {
        self.places.retain(|p| p.edits > 0);
        self.places
            .sort_by(|a, b| b.score.cmp(&a.score).then_with(|| ko_cmp(&a.name, &b.name)));
        let high = self.places.first().map_or(0, |p| p.score);
        self.places.retain(|p| p.score >= 3 && p.score * 10 >= high);
        self.places.truncate(3);
        self.places
    }
}

fn read_range(f: &mut File, offset: u64, length: u64) -> io::Result<Vec<u8>> {
    f.seek(SeekFrom::Start(offset))?;
    let mut bytes = vec![0; length as usize];
    f.read_exact(&mut bytes)?;
    Ok(bytes)
}

pub fn read_transcript(path: &Path, empty_context: bool) -> io::Result<Transcript> {
    read_transcript_prefix(path, empty_context, None)
}

pub fn read_transcript_prefix(
    path: &Path,
    empty_context: bool,
    limit: Option<u64>,
) -> io::Result<Transcript> {
    let mut f = match File::open(path) {
        Ok(f) => f,
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::NotFound
                    | io::ErrorKind::PermissionDenied
                    | io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(Transcript::default())
        }
        Err(e) => return Err(e),
    };
    let metadata = f.metadata()?;
    if metadata.is_dir() {
        return Ok(Transcript::default());
    }
    let size = limit.unwrap_or(metadata.len());
    if size > metadata.len() {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "session prefix exceeds file size",
        ));
    }
    let offset = size.saturating_sub(TAIL_BYTES);
    let tail = read_range(&mut f, offset, size - offset)?;
    let separate_head;
    let head = if offset == 0 {
        &tail[..tail.len().min(HEAD_BYTES as usize)]
    } else {
        separate_head = read_range(&mut f, 0, HEAD_BYTES)?;
        &separate_head
    };
    let mut result = Transcript {
        start_time: FIRST_TIMESTAMP
            .captures(&String::from_utf8_lossy(head))
            .map(|c| c[1].to_owned()),
        size: Some(size),
        ..Transcript::default()
    };
    let mut scores = Scores::default();
    let mut context = Vec::new();
    for line in tail.split(|b| *b == b'\n') {
        if line.first() != Some(&b'{') || line.len() > MAX_LINE_UNITS * 4 {
            continue;
        }
        let raw = String::from_utf8_lossy(line);
        if raw.len() > MAX_LINE_UNITS && raw.encode_utf16().count() > MAX_LINE_UNITS {
            continue;
        }
        let Some(boundary) = record_details(&raw, &mut result, &mut scores) else {
            continue;
        };
        if !empty_context {
            if boundary {
                context.clear();
            } else {
                context.push(raw);
            }
        }
    }
    result.places = scores.ranked();
    let mut first = context.len();
    let mut units = 0;
    while first > 0 && units < CONTEXT_UNITS {
        first -= 1;
        units += context[first].encode_utf16().count();
    }
    result.context = context[first..].join("\n");
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn equivalent_korean_spellings_keep_first_access_order() {
        let mut scores = Scores::default();
        let mut session = Transcript::default();
        let composed = "tools/가.js";
        let decomposed = "tools/가.js";
        scores.add(&mut session, decomposed.to_owned(), true);
        scores.add(&mut session, composed.to_owned(), true);
        scores.add(&mut session, decomposed.to_owned(), false);
        scores.add(&mut session, composed.to_owned(), false);
        assert_eq!(session.path_order, [decomposed, composed]);
        let picked = scores.ranked();
        assert_eq!(picked[0].name, decomposed);
        assert_eq!(picked[1].name, composed);
    }

    #[test]
    fn ignored_fields_preserve_valid_javascript_json_rows() {
        let mut scores = Scores::default();
        let mut session = Transcript::default();
        for row in [
            r#"{"type":"user","note":"\ud800","n":1e999}"#,
            r#"{"type":"attachment","timestamp":"last","attachment":{"type":"hook_additional_context","content":"〔지금 상태〕\ud800"}}"#,
        ] {
            assert_eq!(record_details(row, &mut session, &mut scores), Some(false));
        }
        assert_eq!(session.last_injection.as_deref(), Some("last"));
        assert_eq!(record_details("{broken}", &mut session, &mut scores), None);
    }
}
