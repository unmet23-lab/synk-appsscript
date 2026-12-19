//! doc-graph full scan from an explicit list or a scoped Git inventory.
//! Every rule below mirrors `tools/doc-graph.js` build() and
//! `tools/lib/knowledge-files.js` character for character, including JS
//! RegExp semantics: ASCII `\d`/`\b`/`/i`, JS `\s`, UTF-16 lengths for masks.
use crate::policy::re;
use aho_corasick::AhoCorasick;
use cortex_core::{is_link, Deadline, RequestFrame};
use memchr::{memchr, memchr2, memchr_iter, memmem};
use rayon::prelude::*;
use regex::{Captures, Regex};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

const LIMIT: u64 = 64 << 20;
const DOC_MAP: &str = "docs/문서_지도.md";
const DETAIL_INDEX: &str = "docs/자료안내/상세_색인.md";
const VERSION_SCAN_LINES: usize = 12;
const VERSION_TAIL_LINES: usize = 8;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Input<'a> {
    #[serde(borrow)]
    root: &'a str,
    #[serde(borrow)]
    files: Option<Vec<FileIn<'a>>>,
    #[serde(default)]
    auto_inventory: bool,
}

#[derive(Deserialize)]
struct FileIn<'a> {
    #[serde(borrow)]
    rel: &'a str,
    tracked: bool,
}

type Edge = (String, Option<String>);

struct Doc<'a> {
    rel: &'a str,
    tracked: bool,
    canon: bool,
    edges: Vec<Edge>,
    version: Option<String>,
    hold: Option<String>,
    links: Vec<(String, usize)>,
    // maskCode(text), kept only where the candidate scan reads it.
    prose: Option<String>,
    // Raw text, kept only for the map and its detail index.
    text: Option<String>,
}

// JS `\s` and String.prototype.trim: Unicode White_Space without U+0085, plus BOM.
fn js_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

pub(super) fn js_trim(s: &str) -> &str {
    s.trim_matches(js_space)
}

// JS strings count UTF-16 units. A mask keeps that length exactly.
fn spaces(s: &str, out: &mut String) {
    for c in s.chars() {
        for _ in 0..c.len_utf16() {
            out.push(' ');
        }
    }
}

// `s.replace(/[^\r\n]/g, ' ')`
fn blank(s: &str, out: &mut String) {
    for c in s.chars() {
        if c == '\r' || c == '\n' {
            out.push(c);
        } else {
            for _ in 0..c.len_utf16() {
                out.push(' ');
            }
        }
    }
}

// ` {0,3}` followed by a non-space: the number of spaces, or None at 4+.
fn indent3(b: &[u8]) -> Option<usize> {
    let n = b.iter().take(4).take_while(|&&c| c == b' ').count();
    (n <= 3).then_some(n)
}

// `^ {0,3}((?:> ?)+)` -> (matched length, '>' count)
fn quote(line: &str) -> (usize, usize) {
    let b = line.as_bytes();
    let Some(mut i) = indent3(b) else {
        return (0, 0);
    };
    if b.get(i) != Some(&b'>') {
        return (0, 0);
    }
    let mut depth = 0;
    while b.get(i) == Some(&b'>') {
        i += 1;
        depth += 1;
        if b.get(i) == Some(&b' ') {
            i += 1;
        }
    }
    (i, depth)
}

// `^ {0,3}(`{3,}|~{3,})` -> (offset, char, run)
fn fence_run(body: &str) -> Option<(usize, u8, usize)> {
    let b = body.as_bytes();
    let i = indent3(b)?;
    let c = *b.get(i)?;
    if c != b'`' && c != b'~' {
        return None;
    }
    let n = b[i..].iter().take_while(|&&x| x == c).count();
    Some((i, c, n))
}

// `(`+)([^\r\n]*?)\1` replaced by spaces, with the backtracking of a JS engine.
fn inline_code(line: &str, out: &mut String) {
    let b = line.as_bytes();
    let mut last = 0;
    let mut i = 0;
    while let Some(off) = memchr(b'`', &b[i..]) {
        i += off;
        let run = b[i..].iter().take_while(|&&c| c == b'`').count();
        let stop = memchr2(b'\r', b'\n', &b[i..]).map_or(b.len(), |k| i + k);
        let end = (1..=run)
            .rev()
            .find_map(|n| memmem::find(&b[i + n..stop], &b[i..i + n]).map(|k| i + n + k + n));
        match end {
            Some(end) => {
                out.push_str(&line[last..i]);
                spaces(&line[i..end], out);
                last = end;
                i = end;
            }
            // A later start inside the same run only searches a suffix.
            None => i += run,
        }
    }
    out.push_str(&line[last..]);
}

/// knowledge-files.js maskCode
pub(crate) fn mask_code(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    // (marker char, marker length, quote depth)
    let mut fence: Option<(u8, usize, usize)> = None;
    for line in text.split_inclusive('\n') {
        let (qlen, depth) = quote(line);
        let body = &line[qlen..];
        if fence.is_some_and(|(_, _, d)| depth < d) && !js_trim(line).is_empty() {
            fence = None;
        }
        let marker = fence_run(body).filter(|&(_, _, n)| n >= 3);
        if let Some((ch, len, _)) = fence {
            if let Some((at, c, n)) = marker {
                // `^ {0,3}(?:`+|~+)\s*$`
                if c == ch && n >= len && body[at + n..].chars().all(js_space) {
                    fence = None;
                }
            }
            blank(line, &mut out);
            continue;
        }
        if let Some((_, c, n)) = marker {
            fence = Some((c, n, depth));
            blank(line, &mut out);
            continue;
        }
        if body.starts_with("    ") || body.starts_with('\t') {
            blank(line, &mut out);
            continue;
        }
        inline_code(line, &mut out);
    }
    out
}

fn ends_with_ci(s: &str, suffix: &str) -> bool {
    s.len() >= suffix.len()
        && s.as_bytes()[s.len() - suffix.len()..].eq_ignore_ascii_case(suffix.as_bytes())
}

// path.basename for repository names (win32 also splits on backslashes).
fn basename(s: &str) -> &str {
    let at = if cfg!(windows) {
        s.rfind(['/', '\\'])
    } else {
        s.rfind('/')
    };
    at.map_or(s, |i| &s[i + 1..])
}

fn is_canon_path(rel: &str) -> bool {
    basename(rel).contains("정본") || rel.starts_with("docs/정본/")
}

fn is_version(s: &str) -> bool {
    re!(r"^[vV][0-9]+(?:\.[0-9]+)*$").is_match(s)
}

fn split_version(raw: &str) -> Edge {
    let s = js_trim(raw).replace('\\', "/");
    if let Some(at) = s.rfind('@') {
        if at > 0 && is_version(&s[at + 1..]) {
            return (
                js_trim(&s[..at]).to_owned(),
                Some(js_trim(&s[at + 1..]).to_owned()),
            );
        }
    }
    (s, None)
}

fn parse_edges(masked: &str) -> Vec<Edge> {
    let edge = re!(
        r"<!--[\s\uFEFF--\x85]*파생[\s\uFEFF--\x85]*:[\s\uFEFF--\x85]*([^>]+?)[\s\uFEFF--\x85]*-->"
    );
    let split = re!(r",|[\s\uFEFF--\x85]·[\s\uFEFF--\x85]");
    let mut out = Vec::new();
    for c in edge.captures_iter(masked) {
        for part in split.split(&c[1]) {
            if js_trim(part).is_empty() {
                continue;
            }
            let e = split_version(part);
            if !e.0.is_empty() {
                out.push(e);
            }
        }
    }
    out
}

fn digits(b: &[u8], at: usize) -> Option<usize> {
    let n = b.get(at..)?.iter().take_while(|c| c.is_ascii_digit()).count();
    (n > 0).then_some(at + n)
}

// `^v(\d+(?:\.\d+)*)(?=[\s·*,)(]|$)`/i after trim and `^[#>*\-\s]+`.
fn line_version(line: &str) -> Option<String> {
    let s = js_trim(line).trim_start_matches(|c: char| matches!(c, '#' | '>' | '*' | '-') || js_space(c));
    let rest = s.strip_prefix(['v', 'V'])?;
    let b = rest.as_bytes();
    let mut end = digits(b, 0)?;
    while b.get(end) == Some(&b'.') {
        match digits(b, end + 1) {
            Some(next) => end = next,
            None => break,
        }
    }
    // Shorter backtracked matches are followed by '.' or a digit, never by the lookahead set.
    match rest[end..].chars().next() {
        None => {}
        Some(c) if js_space(c) || matches!(c, '·' | '*' | ',' | ')' | '(') => {}
        _ => return None,
    }
    Some(format!("v{}", &rest[..end]))
}

fn canon_version(masked: &str) -> Option<String> {
    let lines: Vec<&str> = masked.split('\n').collect();
    let head = &lines[..lines.len().min(VERSION_SCAN_LINES)];
    let tail = &lines[lines.len().saturating_sub(VERSION_TAIL_LINES)..];
    if let Some(v) = head.iter().chain(tail).find_map(|l| line_version(l)) {
        return Some(v);
    }
    re!(r"(?-u:\b)[vV][0-9]+(?:\.[0-9]+)*(?-u:\b)")
        .find(&head.join("\n"))
        .map(|m| m.as_str().to_lowercase())
}

fn head_version(head: &str, pattern: &Regex) -> Option<String> {
    pattern.captures(head).map(|c| c[1].to_lowercase())
}

// Emulate `(?<![!\\])` before a pattern that starts with '['.
fn unescaped<'t>(re: &Regex, s: &'t str, mut f: impl FnMut(&Captures<'t>)) {
    let mut at = 0;
    while let Some(c) = re.captures_at(s, at) {
        let m = c.get(0).unwrap();
        if m.start() > 0 && matches!(s.as_bytes()[m.start() - 1], b'!' | b'\\') {
            at = m.start() + 1;
            continue;
        }
        at = m.end();
        f(&c);
    }
}

// JS `^` with the m flag also follows \r, U+2028 and U+2029.
fn line_start(s: &str, at: usize) -> bool {
    s[..at]
        .chars()
        .next_back()
        .is_none_or(|c| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}'))
}

// path.posix.dirname, normalize and join.
fn dirname(file: &str) -> &str {
    match file.trim_end_matches('/').rfind('/') {
        None if file.starts_with('/') => "/",
        None => ".",
        Some(0) => "/",
        Some(1) if file.starts_with('/') => "//",
        Some(i) => &file[..i],
    }
}

fn posix_normalize(path: &str) -> String {
    let absolute = path.starts_with('/');
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." if parts.last().is_some_and(|p| *p != "..") => {
                parts.pop();
            }
            ".." if absolute => {}
            _ => parts.push(part),
        }
    }
    let trailing = path.ends_with('/');
    if parts.is_empty() {
        return match (absolute, trailing) {
            (true, _) => "/",
            (false, true) => "./",
            _ => ".",
        }
        .into();
    }
    let mut out = String::with_capacity(path.len() + 1);
    if absolute {
        out.push('/');
    }
    out.push_str(&parts.join("/"));
    if trailing {
        out.push('/');
    }
    out
}

fn posix_join(dir: &str, rel: &str) -> String {
    match (dir.is_empty(), rel.is_empty()) {
        (true, true) => ".".into(),
        (true, false) => posix_normalize(rel),
        (false, true) => posix_normalize(dir),
        _ => posix_normalize(&format!("{dir}/{rel}")),
    }
}

// decodeURIComponent: every '%' needs two hex digits and the bytes must be UTF-8.
fn decode_uri(s: &str) -> Option<String> {
    let b = s.as_bytes();
    if memchr(b'%', b).is_none() {
        return Some(s.to_owned());
    }
    let hex = |c: u8| (c as char).to_digit(16);
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hi = hex(*b.get(i + 1)?)?;
            let lo = hex(*b.get(i + 2)?)?;
            out.push((hi * 16 + lo) as u8);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

// `/^(?:[a-z][a-z\d+.-]*:|\/|#)/i`
fn external(href: &str) -> bool {
    let b = href.as_bytes();
    match b.first() {
        Some(b'/' | b'#') => true,
        Some(c) if c.is_ascii_alphabetic() => {
            let n = b[1..]
                .iter()
                .take_while(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'.' | b'-'))
                .count();
            b.get(1 + n) == Some(&b':')
        }
        _ => false,
    }
}

fn link_target(dir: &str, raw: &str) -> Option<String> {
    let href = raw.strip_prefix('<').unwrap_or(raw);
    let href = href.strip_suffix('>').unwrap_or(href);
    if external(href) {
        return None;
    }
    let href = decode_uri(href.split(['?', '#']).next().unwrap_or(""))?;
    if href.is_empty() || href.chars().any(|c| (c as u32) < 0x20) {
        return None;
    }
    let target = posix_normalize(&posix_join(dir, &href.replace('\\', "/")));
    (target != ".." && !target.starts_with("../")).then_some(target)
}

fn normalize_label(s: &str) -> String {
    re!(r"[\s\uFEFF--\x85]+")
        .replace_all(js_trim(s), " ")
        .to_lowercase()
}

// Overwrite byte ranges with spaces. Labels are whitespace-normalized and
// line numbers come from the unmodified text, so byte alignment is enough.
fn blank_ranges(s: &str, ranges: impl IntoIterator<Item = (usize, usize)>) -> String {
    let mut bytes = s.as_bytes().to_vec();
    for (a, b) in ranges {
        bytes[a..b].fill(b' ');
    }
    String::from_utf8(bytes).expect("ranges are char aligned")
}

/// knowledge-files.js localLinks, from maskCode(text). Returns (target, line).
fn local_links(masked: &str, from: &str) -> Vec<(String, usize)> {
    let mut clean = String::with_capacity(masked.len());
    let mut last = 0;
    for m in re!(r"(?s)<!--.*?-->").find_iter(masked) {
        clean.push_str(&masked[last..m.start()]);
        blank(m.as_str(), &mut clean);
        last = m.end();
    }
    clean.push_str(&masked[last..]);
    let breaks: Vec<usize> = memchr_iter(b'\n', clean.as_bytes()).collect();
    let line_at = |at: usize| 1 + breaks.partition_point(|&b| b < at);
    let dir = dirname(from);
    let mut links = Vec::new();

    let inline = re!(
        r#"\[[^\]\n]*\]\([\s\uFEFF--\x85]*(<[^>\n]+>|[^\s\uFEFF)--\x85]+)(?:[\s\uFEFF--\x85]+"[^"\n]*")?[\s\uFEFF--\x85]*\)"#
    );
    unescaped(inline, &clean, |c| {
        if let Some(t) = link_target(dir, &c[1]) {
            links.push((t, line_at(c.get(0).unwrap().start())));
        }
    });

    let definition = re!(
        r" {0,3}\[([^\]\n]+)\]:[\s\uFEFF--\x85]*(<[^>\n]+>|[^\s\uFEFF--\x85]+)[^\n]*"
    );
    let mut definitions: HashMap<String, &str> = HashMap::new();
    let mut spans = Vec::new();
    let mut at = 0;
    while let Some(c) = definition.captures_at(&clean, at) {
        let m = c.get(0).unwrap();
        if !line_start(&clean, m.start()) {
            at = m.start() + clean[m.start()..].chars().next().map_or(1, char::len_utf8);
            continue;
        }
        at = m.end();
        definitions
            .entry(normalize_label(&c[1]))
            .or_insert(c.get(2).unwrap().as_str());
        spans.push((m.start(), m.end()));
    }
    if definitions.is_empty() {
        return links;
    }
    let mut text = blank_ranges(&clean, spans);
    for pattern in [
        re!(r"!?\[[^\]\n]*\]\([^\n]*?\)"),
        re!(r"!\[[^\]\n]*\](?:\[[^\]\n]*\])?"),
    ] {
        let found: Vec<_> = pattern.find_iter(&text).map(|m| (m.start(), m.end())).collect();
        if !found.is_empty() {
            text = blank_ranges(&text, found);
        }
    }
    unescaped(re!(r"\[([^\]\n]+)\](?:\[([^\]\n]*)\])?"), &text, |c| {
        let label = c.get(2).filter(|m| !m.is_empty()).unwrap_or_else(|| c.get(1).unwrap());
        if let Some(raw) = definitions.get(&normalize_label(label.as_str())) {
            if let Some(t) = link_target(dir, raw) {
                links.push((t, line_at(c.get(0).unwrap().start())));
            }
        }
    });
    links
}

fn js_absolute(s: &str) -> bool {
    let b = s.as_bytes();
    if cfg!(windows) {
        matches!(b.first(), Some(b'/' | b'\\'))
            || (b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && matches!(b[2], b'/' | b'\\'))
    } else {
        b.first() == Some(&b'/')
    }
}

fn unsafe_path(s: &str) -> bool {
    js_absolute(s) || s.chars().any(|c| (c as u32) < 0x20) || s.split(['\\', '/']).any(|p| p == "..")
}

// Path separators as Node's `path` sees them on this platform.
fn is_sep(c: char) -> bool {
    c == '/' || (cfg!(windows) && c == '\\')
}

// fs.existsSync(path.join(root, target)). path.join drops `.` and empty
// segments (`a/./b`, `a//b`, `a/.`) but keeps one trailing separator. `..` and
// absolute targets never get here (unsafe_path). Node passes a \\?\ path on
// Windows, so trailing dots or spaces and stream separators are not trimmed away.
fn target_exists(root: &Path, target: &str) -> bool {
    if cfg!(windows) && target.contains(':') {
        return false;
    }
    let parts: Vec<&str> = target.split(is_sep).filter(|p| !p.is_empty() && *p != ".").collect();
    if cfg!(windows) && parts.iter().any(|p| p.ends_with('.') || p.ends_with(' ')) {
        return false;
    }
    if parts.is_empty() {
        return root.exists();
    }
    let mut rel = parts.join("/");
    if target.ends_with(is_sep) {
        rel.push('/');
    }
    root.join(rel).exists()
}

fn is_symlink(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| is_link(&m))
}

// safeRead: fs.realpathSync(full) must equal full, so no link may sit on the
// way, including above the root. Directory answers are shared by all files.
// Parent chains split on every platform separator (`\` too on Windows) and are
// keyed with `/`, so `docs/linked\x.md` meets the same check as `docs/linked/x.md`.
struct Reader<'a> {
    root: &'a Path,
    root_linked: bool,
    linked_dirs: HashSet<String>,
}

// Every proper parent of `rel`, normalized to `/` without `.` or empty parts:
// `a/b\c.md` -> `a`, `a/b` (on Windows).
fn parent_chain(rel: &str) -> impl Iterator<Item = String> + '_ {
    rel.match_indices(is_sep).map(move |(i, _)| {
        rel[..i]
            .split(is_sep)
            .filter(|p| !p.is_empty() && *p != ".")
            .collect::<Vec<_>>()
            .join("/")
    })
}

impl<'a> Reader<'a> {
    fn new(root: &'a Path, files: &[FileIn<'a>]) -> Self {
        let root_linked = root.ancestors().any(is_symlink);
        let mut dirs = HashSet::new();
        if !root_linked {
            for f in files {
                dirs.extend(parent_chain(f.rel).filter(|d| !d.is_empty()));
            }
        }
        let dirs: Vec<String> = dirs.into_iter().collect();
        let linked_dirs = dirs.into_par_iter().filter(|d| is_symlink(&root.join(d))).collect();
        Self { root, root_linked, linked_dirs }
    }

    fn read(&self, rel: &str) -> Option<String> {
        if rel.is_empty() || unsafe_path(rel) || (cfg!(windows) && rel.contains(':')) || self.root_linked {
            return None;
        }
        if parent_chain(rel).any(|d| self.linked_dirs.contains(&d)) {
            return None;
        }
        let full: PathBuf = self.root.join(rel);
        let meta = fs::symlink_metadata(&full).ok()?;
        if is_link(&meta) || !meta.is_file() || meta.len() > LIMIT {
            return None;
        }
        let bytes = fs::read(&full).ok()?;
        if bytes.len() as u64 > LIMIT {
            return None;
        }
        // readFileSync(..., 'utf8') replaces malformed sequences instead of failing.
        Some(match String::from_utf8(bytes) {
            Ok(s) => s,
            Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
        })
    }
}

fn scan_doc<'a>(reader: &Reader<'_>, file: &FileIn<'a>) -> Option<Doc<'a>> {
    let rel = file.rel;
    let mut text = reader.read(rel)?;
    if ends_with_ci(rel, ".html") {
        let data = re!(r"data:[A-Za-z0-9_.+/-]+;base64,[A-Za-z0-9+/=\r\n]+");
        if let std::borrow::Cow::Owned(next) = data.replace_all(&text, |c: &Captures| {
            let mut s = String::from("data:omitted");
            s.extend(c[0].chars().filter(|&ch| ch == '\r' || ch == '\n'));
            s
        }) {
            text = next;
        }
    }
    let head = mask_code(&text.split('\n').take(VERSION_SCAN_LINES).collect::<Vec<_>>().join("\n"));
    let declared = head_version(&head, re!(r"<!--[\s\uFEFF--\x85]*정본:[\s\uFEFF--\x85]*([vV][0-9]+(?:\.[0-9]+)*)[\s\uFEFF--\x85]*-->"));
    let canon = is_canon_path(rel)
        || declared.is_some()
        || re!(r"<!--[\s\uFEFF--\x85]*정본[\s\uFEFF--\x85]*-->").is_match(&head);
    let masked = mask_code(&text);
    let edges = parse_edges(&masked);
    let version = if canon {
        declared.or_else(|| canon_version(&masked))
    } else {
        None
    };
    let hold = if canon {
        head_version(&head, re!(r"<!--[\s\uFEFF--\x85]*전파보류:[\s\uFEFF--\x85]*([vV][0-9]+(?:\.[0-9]+)*)[\s\uFEFF--\x85]*-->"))
    } else {
        None
    };
    let links = if ends_with_ci(rel, ".md") {
        local_links(&masked, rel)
    } else {
        Vec::new()
    };
    let keep = rel == DOC_MAP || rel == DETAIL_INDEX;
    Some(Doc {
        rel,
        tracked: file.tracked,
        canon,
        edges,
        version,
        hold,
        links,
        prose: (!canon).then_some(masked),
        text: keep.then_some(text),
    })
}

fn utf16_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

fn same_version(a: &str, b: &str) -> bool {
    let a = a.to_lowercase();
    let b = b.to_lowercase();
    a.strip_prefix('v').unwrap_or(&a) == b.strip_prefix('v').unwrap_or(&b)
}

/// doc-graph.js findMapGaps over the documents selected by `keep`.
fn map_gaps(docs: &[Doc<'_>], keep: impl Fn(&Doc<'_>) -> bool) -> (bool, Vec<String>) {
    let find = |rel: &str| docs.iter().find(|d| d.rel == rel && keep(d));
    let Some(map) = find(DOC_MAP) else {
        return (true, Vec::new());
    };
    let map_text = map.text.as_deref().unwrap_or("");
    let visible = re!(r"(?s)<!--.*?-->").replace_all(&mask_code(map_text), "").into_owned();
    let mut linked = false;
    unescaped(
        re!(r"\[상세 문서 색인\]\((?:\./)?자료안내/상세_색인\.md\)"),
        &visible,
        |_| linked = true,
    );
    let mut all = map_text.to_owned();
    if let Some(index) = linked.then(|| find(DETAIL_INDEX)).flatten() {
        all.push('\n');
        all.push_str(index.text.as_deref().unwrap_or(""));
    }
    let mut missing: Vec<String> = docs
        .iter()
        .filter(|d| keep(d) && d.rel != DOC_MAP)
        .filter(|d| {
            d.rel
                .strip_prefix("docs/")
                .is_some_and(|r| r.len() > 3 && !r.contains('/') && r.ends_with(".md"))
        })
        .filter(|d| !all.contains(basename(d.rel)))
        .map(|d| d.rel.to_owned())
        .collect();
    missing.sort_by(|a, b| utf16_cmp(a, b));
    (false, missing)
}

pub(super) fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    deadline.check()?;
    let input = Input::deserialize(&request.payload).map_err(|e| format!("DOC_GRAPH_INPUT: {e}"))?;
    let root = Path::new(input.root);
    if !root.is_absolute() {
        return Err("DOC_GRAPH_ROOT_INVALID".into());
    }
    let inventory;
    let files: Vec<FileIn<'_>> = match input.files {
        Some(files) => files,
        None if input.auto_inventory => {
            if root != Path::new(&request.workspace_root) {
                return Err("DOC_GRAPH_ROOT_INVALID".into());
            }
            inventory = crate::repo_inventory::doc_graph_inventory(root, deadline)?;
            inventory
                .iter()
                .map(|(rel, tracked)| FileIn { rel, tracked: *tracked })
                .collect()
        }
        None => return Err("DOC_GRAPH_INPUT: missing field `files`".into()),
    };
    let reader = Reader::new(root, &files);
    deadline.check()?;
    let scanned = files
        .par_iter()
        .map(|f| {
            deadline.check()?;
            Ok(scan_doc(&reader, f))
        })
        .collect::<Result<Vec<_>, String>>()?;
    deadline.check()?;

    let mut scan_errors = Vec::new();
    let mut docs = Vec::with_capacity(scanned.len());
    for (doc, f) in scanned.into_iter().zip(&files) {
        match doc {
            Some(d) => docs.push(d),
            None => scan_errors.push(json!({"file": f.rel, "kind": "read-unavailable"})),
        }
    }
    let index: HashMap<&str, usize> = docs.iter().enumerate().map(|(i, d)| (d.rel, i)).collect();

    let mut derived: Vec<(String, Vec<&str>)> = Vec::new();
    let mut derived_at: HashMap<String, usize> = HashMap::new();
    let (mut broken, mut stale, mut stale_held, mut unversioned, mut canon_unknown) =
        (vec![], vec![], vec![], vec![], vec![]);
    for d in &docs {
        for (target, cited) in &d.edges {
            if unsafe_path(target) || (!index.contains_key(target.as_str()) && !target_exists(root, target)) {
                let path_like = !target.contains(['\r', '\n'])
                    && re!(r"\.[A-Za-z0-9]{1,5}$").is_match(target);
                broken.push(json!({"from": d.rel, "target": target,
                    "kind": if path_like { "없는파일" } else { "산문" }}));
                continue;
            }
            let slot = *derived_at.entry(target.clone()).or_insert_with(|| {
                derived.push((target.clone(), Vec::new()));
                derived.len() - 1
            });
            derived[slot].1.push(d.rel);
            let canon = index.get(target.as_str()).map(|&i| &docs[i]);
            let now = canon.and_then(|c| c.version.as_deref());
            match (cited, now) {
                (None, _) => unversioned.push(json!({"from": d.rel, "target": target, "now": now})),
                (Some(v), None) => {
                    canon_unknown.push(json!({"from": d.rel, "target": target, "cited": v}))
                }
                (Some(v), Some(n)) if !same_version(v, n) => {
                    let hold = canon.and_then(|c| c.hold.as_deref()).filter(|h| same_version(h, n));
                    match hold {
                        Some(h) => stale_held.push(json!({"from": d.rel, "target": target,
                            "cited": v, "now": n, "hold": h})),
                        None => stale.push(json!({"from": d.rel, "target": target, "cited": v, "now": n})),
                    }
                }
                _ => {}
            }
        }
    }
    deadline.check()?;

    // Candidate names: one Aho-Corasick pass per document, emitted in docs x canons order.
    let canons: Vec<&Doc> = docs.iter().filter(|d| d.canon).collect();
    let stems: Vec<Option<&str>> = canons
        .iter()
        .map(|c| {
            let name = basename(c.rel);
            let stem = re!(r"(?i-u:\.(?:md|txt|html))$").find(name).map_or(name, |m| &name[..m.start()]);
            (!re!(r"^(?i-u:README|AGENTS|CLAUDE|GEMINI)$").is_match(stem)).then_some(stem)
        })
        .collect();
    let pattern_of: Vec<usize> = (0..canons.len())
        .filter(|&i| stems[i].is_some_and(|s| !s.is_empty()))
        .collect();
    let matcher = AhoCorasick::new(pattern_of.iter().map(|&i| stems[i].unwrap())).map_err(|e| e.to_string())?;
    let found = docs
        .par_iter()
        .map(|d| {
            deadline.check()?;
            let Some(prose) = d.prose.as_deref() else {
                return Ok(Vec::new());
            };
            let mut hit: Vec<bool> = stems.iter().map(|s| *s == Some("")).collect();
            for m in matcher.find_overlapping_iter(prose) {
                hit[pattern_of[m.pattern().as_usize()]] = true;
            }
            Ok((0..canons.len())
                .filter(|&i| {
                    hit[i]
                        && !d.edges.iter().any(|(t, _)| t == canons[i].rel)
                        && !d.links.iter().any(|(t, _)| t == canons[i].rel)
                })
                .collect())
        })
        .collect::<Result<Vec<Vec<usize>>, String>>()?;
    deadline.check()?;
    let mut candidates = Vec::new();
    let mut candidate_documents = 0;
    for (d, hits) in docs.iter().zip(&found) {
        candidate_documents += usize::from(!hits.is_empty());
        for &i in hits {
            candidates.push(json!({"doc": d.rel, "canon": canons[i].rel}));
        }
    }

    let references: Vec<Value> = docs
        .iter()
        .flat_map(|d| d.links.iter().map(|(t, line)| json!({"from": d.rel, "target": t, "line": line})))
        .collect();
    let (no_map, missing) = map_gaps(&docs, |d| d.tracked);
    let (_, all_missing) = map_gaps(&docs, |_| true);
    let working: Vec<&String> = all_missing
        .iter()
        .filter(|r| !index.get(r.as_str()).is_some_and(|&i| docs[i].tracked))
        .collect();
    let out_docs: Vec<Value> = docs
        .iter()
        .map(|d| {
            json!({"rel": d.rel, "canon": d.canon, "tracked": d.tracked,
                "edges": d.edges.iter().map(|(t, v)| json!({"target": t, "version": v})).collect::<Vec<_>>(),
                "follows": d.edges.iter().map(|(t, _)| t).collect::<Vec<_>>(),
                "version": d.version, "hold": d.hold})
        })
        .collect();
    // The map and its detail index keep their read text, so findMapGaps(build().docs)
    // gives the same answer on either engine.
    let map_texts: serde_json::Map<String, Value> = docs
        .iter()
        .filter_map(|d| d.text.as_ref().map(|t| (d.rel.to_owned(), Value::from(t.as_str()))))
        .collect();
    deadline.check()?;
    Ok(json!({
        "docs": out_docs,
        "derivedOf": derived.iter().map(|(t, list)| json!([t, list])).collect::<Vec<_>>(),
        "broken": broken, "stale": stale, "staleHeld": stale_held,
        "unversioned": unversioned, "canonUnknown": canon_unknown,
        "references": references, "candidates": candidates,
        "candidateDocuments": candidate_documents, "scanErrors": scan_errors,
        "mapGaps": {"noMap": no_map, "missing": missing},
        "workingMapGaps": working,
        "mapTexts": map_texts,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mask_keeps_utf16_length_and_js_backtracking() {
        assert_eq!(mask_code("앞 `<!-- 정본 -->` 뒤"), format!("앞 {} 뒤", " ".repeat(13)));
        // (`+)([^\r\n]*?)\1 backtracks to a shorter opening run.
        assert_eq!(mask_code("````"), "    ");
        assert_eq!(mask_code("a ``b` c"), "a   b` c");
        assert_eq!(mask_code("`😀`x"), "    x");
        assert_eq!(mask_code("`a\r\n`"), "`a\r\n`");
        assert_eq!(mask_code("```\nx\n```\ny"), "   \n \n   \ny");
        assert_eq!(mask_code("> ```md\n> x\n\ny"), "       \n   \n\ny");
        assert_eq!(mask_code("    code\nz"), "        \nz");
        assert_eq!(mask_code("~~~~\n~~~\nx\n~~~~ \ny"), "    \n   \n \n     \ny");
    }

    #[test]
    fn versions_follow_line_heads_then_tails() {
        assert_eq!(line_version("> **v1.4 · 2026**").as_deref(), Some("v1.4"));
        assert_eq!(line_version("V2.3(x)").as_deref(), Some("v2.3"));
        assert_eq!(line_version("v1.2x"), None);
        assert_eq!(line_version("v1."), None);
        assert_eq!(canon_version("# 제목 v1\n본문\nv3 · 끝").as_deref(), Some("v3"));
        assert_eq!(canon_version("# 조직 V1a v2.0b").as_deref(), Some("v2"));
        assert_eq!(canon_version("# 조직 한v7.1").as_deref(), Some("v7.1"));
        assert_eq!(
            parse_edges("<!-- 파생: a.md@v1 · b.md, c\\d.txt@V2 ,  -->"),
            vec![
                ("a.md".into(), Some("v1".into())),
                ("b.md".into(), None),
                ("c/d.txt".into(), Some("V2".into()))
            ]
        );
    }

    #[test]
    fn links_match_inline_definitions_and_references_in_js_order() {
        let text = "[먼저][id]\r\n\r\n[둘](b.md) [셋](c.md)\r\n[id]: a.md\r\n[id]";
        let got = local_links(&mask_code(text), "docs/reader.md");
        let want: Vec<(String, usize)> = [("docs/b.md", 3), ("docs/c.md", 3), ("docs/a.md", 1), ("docs/a.md", 5)]
            .iter()
            .map(|(t, l)| (t.to_string(), *l))
            .collect();
        assert_eq!(got, want);
        let text = "[현재](../기준%20정본.md#제목)\n[각도](<../공백 정본.md>)\n![그림](missing.png)\n`[예](bad.md)`\n<!-- [예](bad.md) -->\n[밖](https://example.com/a.md) [상위](../../../outside.md) [깨짐](%E2x.md) \\[e](e.md)";
        let got: Vec<String> = local_links(&mask_code(text), "docs/자료/지도.md").into_iter().map(|l| l.0).collect();
        assert_eq!(got, ["docs/기준 정본.md", "docs/공백 정본.md"]);
        // A definition after a bare CR is still at a JS multiline line start.
        let got = local_links("x\r[k]: k.md\n[k]", "docs/r.md");
        assert_eq!(got, vec![("docs/k.md".to_string(), 2)]);
    }

    #[test]
    fn posix_paths_and_uri_decoding() {
        assert_eq!(posix_join("docs", "a/../../x"), "x");
        assert_eq!(posix_join("docs", "../../x"), "../x");
        assert_eq!(posix_join("docs", "./"), "docs/");
        assert_eq!(decode_uri("%EA%B0%80").as_deref(), Some("가"));
        assert_eq!(decode_uri("%ED%A0%80"), None);
        assert_eq!(decode_uri("a%2"), None);
        assert!(external("mailto:x") && external("#a") && external("/a") && !external("a/b:c"));
    }

    #[test]
    fn link_chains_and_targets_fold_like_node_path() {
        let chain: Vec<String> = parent_chain("docs/./a//b/x.md").collect();
        assert_eq!(chain, ["docs", "docs", "docs/a", "docs/a", "docs/a/b"]);
        let chain: Vec<String> = parent_chain("docs/linked\\x.md").collect();
        if cfg!(windows) {
            assert_eq!(chain, ["docs", "docs/linked"]);
        } else {
            assert_eq!(chain, ["docs"]);
        }
        let root = std::env::temp_dir().join(format!("doc-graph-exists-{}", std::process::id()));
        fs::create_dir_all(root.join("tools")).unwrap();
        fs::write(root.join("tools/real.js"), "x").unwrap();
        for t in ["tools/real.js", "tools/real.js/.", "tools//real.js", "./tools/./real.js", ".", "./"] {
            assert!(target_exists(&root, t), "{t}");
        }
        for t in ["tools/real.js/", "tools/real.js/./", "tools/none.js/."] {
            assert!(!target_exists(&root, t), "{t}");
        }
        fs::remove_dir_all(&root).unwrap();
    }
}
