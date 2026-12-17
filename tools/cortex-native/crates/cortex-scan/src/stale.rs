//! Full working-tree scan. JS owns file selection and the push-only checks.
use crate::policy::re;
use cortex_core::{check_chain, is_link, Deadline, RequestFrame};
use percent_encoding::percent_decode_str;
use rayon::prelude::*;
use regex::{Match, Regex};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    borrow::Cow,
    collections::HashSet,
    fs::{self, File},
    io::{ErrorKind, Read},
    path::{Component, Path},
};

const LIMIT: u64 = 64 << 20;
const BAD_PATH: &str = "CORTEX_STALE_UNSAFE_PATH";
const UNSUPPORTED: &str = "CORTEX_STALE_UNSUPPORTED_REGEX";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Input<'a> {
    #[serde(borrow)]
    root: &'a Path,
    all_mode: bool,
    tracked_files: Vec<&'a str>,
    selectors: Option<Selectors<'a>>,
    dirs: Option<Vec<&'a str>>,
    docs: Vec<&'a str>,
    core_docs: HashSet<&'a str>,
    memo_files: Vec<Memo<'a>>,
    code_files: Vec<&'a str>,
    design_files: Vec<&'a str>,
    retired: Vec<Rule<'a>>,
}

// With no precomputed list, keep the large working-tree index in this
// process. The JS caller supplies the same selectors as its ls-files path.
#[derive(Deserialize)]
struct Selectors<'a> {
    skill: &'a str,
    external: &'a str,
    design: &'a str,
    code: &'a str,
    records: Vec<&'a str>,
}

const NEED_LIST: &str = "CORTEX_STALE_NEED_FILE_LIST";

fn index_names(root: &Path) -> Option<Vec<String>> {
    // A hook may be operating on a temporary index or a different repository.
    if std::env::var_os("GIT_INDEX_FILE").is_some() || std::env::var_os("GIT_DIR").is_some() {
        return None;
    }
    let git = root.join(".git");
    check_chain(root, &git).ok()?;
    let directory = if git.is_file() {
        // Linked worktrees must point back to this exact checkout.
        if git.metadata().ok()?.len() > 4096 {
            return None;
        }
        let pointer = fs::read_to_string(&git).ok()?;
        let dir = root.join(pointer.trim().strip_prefix("gitdir: ")?);
        let back = dir.join("gitdir");
        check_chain(&dir, &back).ok()?;
        if back.metadata().ok()?.len() > 4096
            || Path::new(fs::read_to_string(back).ok()?.trim()) != git
        {
            return None;
        }
        dir
    } else {
        git
    };
    let data = read(&directory, "index", true).ok()?;
    let mut names = Vec::new();
    crate::source::index_entries(&data, |name, mode, _, _| {
        // Fall back to Git for sparse directories, quoted names and unusual
        // extensions. Keep conflict stages and skip-worktree entries in order.
        if mode == 0o040000 || name.bytes().any(|c| c.is_ascii_control() || matches!(c, b'"' | b'\\')) {
            return None;
        }
        names.push(name.to_owned());
        Some(())
    })?;
    Some(names)
}

fn select<'a>(input: &mut Input<'a>, selectors: Selectors<'_>, names: &'a [String]) -> Result<(), String> {
    let pattern = |s| Regex::new(s).map_err(|_| NEED_LIST);
    let skill = pattern(selectors.skill)?;
    let external = pattern(selectors.external)?;
    let design = pattern(selectors.design)?;
    let code = pattern(selectors.code)?;
    let records = regex::RegexSet::new(selectors.records).map_err(|_| NEED_LIST)?;
    let candidates: HashSet<&str> = input.docs.drain(..).collect();
    input.tracked_files.reserve(names.len());
    for file in names {
        let name = file.as_str();
        input.tracked_files.push(name);
        if name.starts_with("tools/") && code.is_match(name) {
            input.code_files.push(name);
        }
        if !name.as_bytes().last_chunk::<3>().is_some_and(|ext| ext.eq_ignore_ascii_case(b".md")) {
            continue;
        }
        if skill.is_match(name) && !external.is_match(name) {
            input.core_docs.insert(name);
        }
        if input.core_docs.contains(name) || candidates.contains(name) {
            input.docs.push(name);
        }
        if design.is_match(name.rsplit('/').next().unwrap()) && !records.is_match(name) {
            input.design_files.push(name);
        }
    }
    input.docs.sort_unstable_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    input.docs.dedup();
    Ok(())
}

#[derive(Deserialize)]
struct Memo<'a> {
    rel: &'a str,
    abs: &'a Path,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Rule<'a> {
    pattern: &'a str,
    reason: Option<&'a str>,
    #[serde(default)]
    code: bool,
    decision_date: Option<&'a str>,
    raw_safe: Option<bool>,
}

// Read only ordinary relative names. Reject junctions as well as symlinks.
// The caller explicitly enumerates external memo files in one directory.
fn relative(name: &str) -> bool {
    !name.is_empty()
        && !name.contains(['\\', ':', '\0'])
        && Path::new(name)
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
}

fn read(root: &Path, name: &str, memo: bool) -> Result<Vec<u8>, String> {
    if !relative(name) {
        return Err(BAD_PATH.into());
    }
    let path = root.join(name);
    let parent = path.parent().ok_or(BAD_PATH)?;
    if let Err(e) = check_chain(root, parent) {
        if !memo && e.kind() == ErrorKind::NotFound {
            return Ok(vec![]);
        }
        return Err(BAD_PATH.into());
    }
    let meta = match fs::symlink_metadata(&path) {
        Err(e) if e.kind() == ErrorKind::NotFound && !memo => return Ok(vec![]),
        Err(_) => return Err("CORTEX_STALE_READ".into()),
        Ok(meta) => meta,
    };
    if is_link(&meta) || !meta.is_file() {
        return Err(BAD_PATH.into());
    }
    if meta.len() > LIMIT {
        return Err("CORTEX_STALE_FILE_TOO_LARGE".into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    File::open(path)
        .and_then(|f| f.take(LIMIT + 1).read_to_end(&mut bytes))
        .map_err(|_| "CORTEX_STALE_READ")?;
    if bytes.len() as u64 > LIMIT {
        return Err("CORTEX_STALE_FILE_TOO_LARGE".into());
    }
    Ok(bytes)
}

struct Pattern<'a> {
    rule: Rule<'a>,
    body: Regex,
    left: Option<Regex>,
    right: Option<Regex>,
}

// JS RegExp without flags uses ASCII word boundaries, digits and word classes.
// Do not silently interpret Rust-specific escapes or set operations as JS.
fn js_pattern(s: &str) -> Result<String, String> {
    let mut out = String::new();
    let mut chars = s.chars();
    let mut class = false;
    while let Some(c) = chars.next() {
        match c {
            '&' | '~' | '-' if class && chars.as_str().starts_with(c) => {
                return Err(UNSUPPORTED.into());
            }
            '\\' => match chars.next().ok_or(UNSUPPORTED)? {
                'b' if !class => out.push_str(r"(?-u:\b)"),
                'B' if !class => out.push_str(r"(?-u:\B)"),
                'd' => out.push_str("[0-9]"),
                'D' => out.push_str("[^0-9]"),
                'w' => out.push_str("[A-Za-z0-9_]"),
                'W' => out.push_str("[^A-Za-z0-9_]"),
                's' => out.push_str(r"[[\s\uFEFF]--[\u0085]]"),
                'S' => out.push_str(r"[^[\s\uFEFF]--[\u0085]]"),
                c if !c.is_alphanumeric() || "nrtfxu".contains(c) => {
                    out.push('\\');
                    out.push(c);
                }
                _ => return Err(UNSUPPORTED.into()),
            },
            '[' if class => return Err(UNSUPPORTED.into()),
            '[' | ']' => {
                class = c == '[';
                out.push(c);
            }
            '.' if !class => out.push_str(r"[^\n\r\u2028\u2029]"),
            _ => out.push(c),
        }
    }
    Ok(out)
}

impl<'a> Pattern<'a> {
    fn compile(rule: Rule<'a>) -> Result<Self, String> {
        // The live rules use a literal with one forbidden character on the
        // left and a forbidden character or word on the right. Only lift
        // guards from this fixed-width form, never from arbitrary alternatives.
        let guards = re!(r"^(?:\(\?<!(\[[^\]]+\])\))?([\p{L}0-9_]+)\(\?!(\[[^\]]+\]\|[\p{L}0-9_]+)\)$")
            .captures(rule.pattern);
        let mut left = None;
        let mut right = None;
        let mut body = rule.pattern;
        if let Some(parts) = &guards {
            if let Some(l) = parts.get(1) {
                let suffix = format!("(?:{})$", js_pattern(l.as_str())?);
                left = Some(Regex::new(&suffix).map_err(|_| UNSUPPORTED)?);
            }
            body = parts.get(2).unwrap().as_str();
            let prefix = format!("^(?:{})", js_pattern(&parts[3])?);
            right = Some(Regex::new(&prefix).map_err(|_| UNSUPPORTED)?);
        }
        let body = Regex::new(&js_pattern(body)?).map_err(|_| UNSUPPORTED)?;
        Ok(Self { rule, body, left, right })
    }

    fn matches<'s>(&'s self, s: &'s str) -> impl Iterator<Item = Match<'s>> {
        let mut at = 0;
        std::iter::from_fn(move || {
            while at <= s.len() {
                let m = self.body.find_at(s, at)?;
                let blocked = self.left.as_ref().is_some_and(|r| r.is_match(&s[..m.start()]))
                    || self.right.as_ref().is_some_and(|r| r.is_match(&s[m.end()..]));
                // A rejected match must not consume an overlapping candidate.
                at = if blocked || m.is_empty() {
                    m.start() + s[m.start()..].chars().next().map_or(1, char::len_utf8)
                } else {
                    m.end()
                };
                if !blocked {
                    return Some(m);
                }
            }
            None
        })
    }
}

fn expand<'s>(s: &'s str, m: Match<'_>, before: usize, after: usize) -> &'s str {
    let start = s[..m.start()]
        .char_indices()
        .rev()
        .nth(before - 1)
        .map_or(0, |(i, _)| i);
    let end = s[m.end()..]
        .char_indices()
        .nth(after)
        .map_or(s.len(), |(i, _)| i + m.end());
    &s[start..end]
}

fn historical(s: &str, date: &str) -> bool {
    let cutoff = date.get(5..).unwrap_or("");
    let re = re!(r"(?:20[0-9]{2}-)?([0-9]{1,2})-([0-9]{1,2})|([0-9]{1,2})월 ?([0-9]{1,2})일");
    let mut at = 0;
    while let Some(c) = re.captures_at(s, at) {
        let m = c.get(0).unwrap();
        if c.get(1).is_some() && s.as_bytes().get(m.end()).is_some_and(u8::is_ascii_digit) {
            at = m.start() + 1;
            continue;
        }
        at = m.end();
        let first = if c.get(1).is_some() { 1 } else { 3 };
        let month: u8 = c[first].parse().unwrap();
        let day: u8 = c[first + 1].parse().unwrap();
        if (1..=12).contains(&month)
            && (1..=31).contains(&day)
            && format!("{month:02}-{day:02}").as_str() <= cutoff
        {
            return true;
        }
    }
    false
}

fn prose(line: &str) -> Cow<'_, str> {
    let mut s = Cow::Borrowed(line);
    for (marker, re, replace) in [
        ("`", re!(r"`[^`]*`"), " "),
        ("](", re!(r"\]\([^)]*\)"), "]"),
        ("<a ", re!(r"<a [^>]*>"), " "),
        ("<!--", re!(r"<!--[^\r\n\u2028\u2029]*?-->"), " "),
        ("http", re!(r"https?://[^\s\uFEFF]+"), " "),
        ("「", re!(r"「[^」]*」"), " "),
    ] {
        if s.contains(marker) {
            if let Cow::Owned(new) = re.replace_all(&s, replace) {
                s = Cow::Owned(new);
            }
        }
    }
    s
}

fn literals(line: &str) -> String {
    let start = line.trim_start_matches(js_space);
    if start.starts_with("//") || start.starts_with(['#', '*']) {
        return String::new();
    }
    let text = re!(r"[\s\uFEFF]//[\s\uFEFF]").find(line).map_or(line, |m| &line[..m.start()]);
    let mut words = vec![];
    for c in re!(r#"'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`"#).captures_iter(text) {
        let value = c.iter().flatten().nth(1).unwrap().as_str();
        let s = re!(r"\$\{[^}]*\}").replace_all(value, " ");
        if s.split(js_space).filter(|w| !w.is_empty()).nth(1).is_some() {
            words.push(s);
        }
    }
    words.join(" ")
}

fn js_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

fn retired(name: &str, n: usize, line: &str, code: bool, patterns: &[Pattern<'_>]) -> Option<Value> {
    let s = if code { Cow::Owned(literals(line)) } else { prose(line) };
    if s.trim_matches(js_space).is_empty() {
        return None;
    }
    let explained = |m| re!(r"쓰지 않|안 쓴|옛 ?이름|옛 |바꾸지 않|거둔|물러난|이었다|였다|바꿨|바뀌었|부르던|남은 옛")
        .is_match(expand(&s, m, 12, 24));
    for p in patterns {
        if code && !p.rule.code {
            continue;
        }
        let mut matches = p.matches(&s);
        let Some(first) = matches.next() else { continue };
        if explained(first)
            || (!code && p.rule.decision_date.is_some_and(|date| historical(line, date)))
        {
            continue;
        }
        let contexts: Vec<_> = std::iter::once(first)
            .chain(matches.filter(|m| !explained(*m)))
            .map(|m| expand(&s, m, 5, 5))
            .collect();
        let mut hit = json!({
            "경로": name, "줄": n, "글": line, "낱말": first.as_str(),
            "꼴": p.rule.pattern, "문맥들": contexts
        });
        if let Some(reason) = p.rule.reason {
            hit["까닭"] = json!(reason);
        }
        return Some(hit);
    }
    None
}

fn link_target(document: &str, target: &str) -> Option<String> {
    if target.starts_with('#') || re!(r"^[a-zA-Z]+:").is_match(target) { return None; }
    let raw = target.split('#').next()?;
    // decodeURIComponent leaves the whole target intact on malformed encoding.
    let valid = memchr::memchr_iter(b'%', raw.as_bytes()).all(|i|
        raw.as_bytes().get(i+1..i+3).is_some_and(|pair| pair.iter().all(u8::is_ascii_hexdigit)));
    let decoded = if valid {
        percent_decode_str(raw).decode_utf8().unwrap_or(Cow::Borrowed(raw))
    } else { Cow::Borrowed(raw) };
    let dir = document.rsplit_once('/').map_or("", |(d, _)| d);
    let mut parts = vec![];
    for part in dir.split('/').chain(decoded.split('/')) {
        match part {
            "" | "." => {}
            ".." => { parts.pop()?; }
            _ => parts.push(part),
        }
    }
    let path = parts.join("/");
    (!path.starts_with("..") && !path.contains(['<','>','*','…','{','}','$'])).then_some(path)
}

fn paths(line: &str, doc: Option<&str>) -> Vec<String> {
    let mut result = Vec::new();
    let mut add = |path: String| {
        if re!(r"\.[A-Za-z0-9]{1,5}$").is_match(&path) && !result.contains(&path) {
            result.push(path);
        }
    };
    for tick in re!(r"`([^`\n]+)`").captures_iter(line) {
        // 줄의길들 uses String.slice(..., ... + 24), in UTF-16 code units.
        let rest = &line[tick.get(0).unwrap().end()..];
        let mut remaining = 24usize;
        let end = rest.char_indices().find(|(_, c)| {
            if c.len_utf16() > remaining { true } else { remaining -= c.len_utf16(); false }
        }).map_or(rest.len(), |(i, _)| i);
        if re!(r"없다|지웠다|없앴|옮겼").is_match(&rest[..end]) { continue; }
        for c in re!(r#"(?:^|[\s\uFEFF(「'"])((?:tools|docs|tests|experiences|desktop|packages|\.claude)/[^\s\uFEFF'"<>*…{}$,)(·|`]+)"#)
            .captures_iter(&tick[1]) {
            let raw = c[1].split('#').next().unwrap();
            let path = re!(r":[0-9]+(?:[-~][0-9]+)?$").replace(raw, "");
            add(path.trim_end_matches(['.',':',';']).to_owned());
        }
    }
    if let Some(name) = doc.filter(|_| line.contains(']')) {
        let text = re!(r"`[^`]*`").replace_all(line, " ");
        for c in re!(r"\]\(\s*<([^>]+)>\s*\)|\]\(\s*([^)\s]+)\s*\)").captures_iter(&text) {
            if let Some(p) = link_target(name, c.get(1).or(c.get(2)).unwrap().as_str()) { add(p); }
        }
    }
    result
}

struct Index<'a> {
    root: &'a Path,
    files: HashSet<&'a str>,
    dirs: HashSet<&'a str>,
}

impl Index<'_> {
    fn exists(&self, path: &str) -> bool {
        if self.files.contains(path) || self.dirs.contains(path) { return true; }
        if !relative(path) { return false; }
        let target = self.root.join(path);
        check_chain(self.root, &target).is_ok() && target.exists()
    }
}

fn first_cell(line: &str) -> String {
    let row = line.trim_matches(js_space);
    let row = row.strip_prefix('|').unwrap_or(row);
    let row = row.strip_suffix('|').unwrap_or(row);
    let end = re!(r"```.*?```|`[^`\n]*`|\|")
        .find_iter(row)
        .find(|m| m.as_str() == "|")
        .map_or(row.len(), |m| m.start());
    row[..end].replace('*', "").trim_matches(js_space).to_owned()
}

fn table_row(s: &str) -> bool {
    s.trim_start_matches(js_space).starts_with('|')
}

fn list_row(s: &str) -> bool {
    re!(r"^[\s\uFEFF]*(?:[-*]|[0-9]+\.)[\s\uFEFF]+[^\s\uFEFF]").is_match(s)
}

fn timed(header: &str, next: std::str::Lines<'_>) -> bool {
    let label = re!(r"^(?:주|주차|때|날짜|날|기한|언제|시기|기간|마감|일정|목표일|목표)$");
    if label.is_match(&first_cell(header)) {
        return true;
    }
    let mut cells = next.skip(1).take(4).take_while(|row| table_row(row)).peekable();
    let date = re!(r"^(?:[0-9]{1,2}-[0-9]{1,2}|[0-9]{1,2}월|[0-9]+주차|[0-9]{4}-[0-9]{2}|[0-9]{1,2}/[0-9]{1,2})");
    cells.peek().is_some() && cells.all(|row| date.is_match(&first_cell(row)))
}

fn plan_marker(line: &str) -> bool {
    if !line.contains("트랙") {
        return false;
    }
    // The plan rule's dot quantifier has no JS 'u' flag.
    let date = re!(r"(?:[0-9]{1,2}월 ?[0-9]{1,2}일|[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}-[0-9]{1,2})[의 ]*계획이다");
    re!(r"이 (?:표|목록)[는은] ").find_iter(line).any(|m| {
        let rest = &line[m.end()..];
        date.find(rest).is_some_and(|found| {
            let prefix = &rest[..found.start()];
            !prefix.contains(['\r', '\u{2028}', '\u{2029}']) && prefix.encode_utf16().count() <= 40
        })
    })
}

struct Heading<'a> {
    line: usize,
    level: usize,
    title: &'a str,
    schedule: bool,
    ask: bool,
    marked: bool,
    reported: bool,
}

fn plans(name: &str, text: &str, deadline: Deadline) -> Result<Vec<Value>, String> {
    let mut rows = text.lines();
    let mut hits = vec![];
    let mut stack: Vec<Heading> = vec![];
    let mut fence = false;
    let mut number = 0;
    let mut previous = "";
    while let Some(line) = rows.next() {
        let prev = std::mem::replace(&mut previous, line);
        number += 1;
        if number % 1024 == 1 {
            deadline.check()?;
        }
        if line.trim_start_matches(js_space).starts_with("```") {
            fence = !fence;
            continue;
        }
        if fence {
            continue;
        }
        let heading = re!(r"^(#{2,4}) ([^\r\n\u2028\u2029]*)$").captures(line);
        if let Some(c) = &heading {
            let level = c[1].len();
            while stack.last().is_some_and(|h| h.level >= level) {
                stack.pop();
            }
            let title = c.get(2).unwrap().as_str().trim_matches(js_space);
            stack.push(Heading {
                line: number,
                level,
                title,
                schedule: title.contains("일정"),
                ask: re!(r"여쭐|유호님 ?(?:차례|손|께)").is_match(title),
                marked: false,
                reported: false,
            });
        }
        // Only active ancestors can supply a marker. A sibling's marker
        // disappears with its heading when that section ends.
        let Some(outer) = stack.iter().position(|h| h.schedule || h.ask) else {
            continue;
        };
        let scope = &mut stack[outer..];
        let table = table_row(line)
            && !table_row(prev)
            && rows.clone().next().is_some_and(|l| {
                re!(r"^[\s\uFEFF]*\|[\s\uFEFF:|-]+\|[\s\uFEFF]*$").is_match(l)
            });
        let list = !table && list_row(line) && !list_row(prev);
        if (table || list)
            && !scope.iter().any(|h| h.marked)
            && (scope.iter().any(|h| h.ask) || (table && timed(line, rows.clone())))
        {
            let h = scope.last_mut().unwrap();
            if !h.reported {
                hits.push(json!({"경로": name, "줄": h.line, "머리": h.title}));
                h.reported = true;
            }
        }
        if (heading.is_none() || scope.len() > 1) && plan_marker(line) {
            scope.last_mut().unwrap().marked = true;
        }
    }
    Ok(hits)
}

#[derive(Default)]
struct Findings {
    retired: Vec<Value>,
    missing: Vec<Value>,
    plans: Vec<Value>,
}

enum Job<'a> {
    Doc(&'a str, bool),
    Memo(&'a str, &'a Path),
    Code(&'a str),
    Design(&'a str),
}

struct Scanner<'a> {
    index: Index<'a>,
    patterns: Vec<Pattern<'a>>,
    prefilter: Option<regex::bytes::RegexSet>,
    deadline: Deadline,
}

impl Scanner<'_> {
    fn scan(&self, job: &Job<'_>) -> Result<Findings, String> {
        self.deadline.check()?;
        let root = self.index.root;
        let mut out = Findings::default();
        let (name, bytes, links) = match *job {
            Job::Doc(name, links) => (name, read(root, name, false)?, links),
            Job::Memo(name, dir) => (name, read(dir, &name["메모/".len()..], true)?, true),
            Job::Code(name) => (name, read(root, name, false)?, false),
            Job::Design(name) => {
                let bytes = read(root, name, false)?;
                out.plans = plans(name, &String::from_utf8_lossy(&bytes), self.deadline)?;
                return Ok(out);
            }
        };
        let code = matches!(job, Job::Code(_));
        let ignore = |b: &[u8]| code && self.prefilter.as_ref().is_some_and(|re| !re.is_match(b));
        if ignore(&bytes) {
            return Ok(out);
        }
        let doc = (!matches!(job, Job::Memo(..))).then_some(name);
        for (i, line) in String::from_utf8_lossy(&bytes).lines().enumerate() {
            if i % 1024 == 0 {
                self.deadline.check()?;
            }
            if line.is_empty() || ignore(line.as_bytes()) {
                continue;
            }
            if let Some(hit) = retired(name, i + 1, line, code, &self.patterns) {
                out.retired.push(hit);
            }
            if links && (line.contains('`') || line.contains("](")) {
                for path in paths(line, doc) {
                    if !self.index.exists(&path) {
                        out.missing.push(json!({"경로": name, "줄": i+1, "글": line, "길": path}));
                    }
                }
            }
        }
        Ok(out)
    }
}

pub(super) fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    deadline.check()?;
    let mut input = Input::deserialize(&request.payload)
        .map_err(|e| format!("CORTEX_STALE_INPUT: {e}"))?;
    let root = input.root;
    if !root.is_absolute() || root != Path::new(&request.workspace_root) {
        return Err(BAD_PATH.into());
    }
    let names;
    let mut doc_count = None;
    if let Some(selectors) = input.selectors.take() {
        names = index_names(root).ok_or(NEED_LIST)?;
        select(&mut input, selectors, &names)?;
        doc_count = Some(input.docs.len());
        deadline.check()?;
    }
    let patterns = input.retired.into_iter()
        .map(Pattern::compile)
        .collect::<Result<Vec<_>, _>>()?;
    let code: Vec<_> = patterns.iter().filter(|p| p.rule.code).collect();
    // The JS classifier excludes spaces, quote delimiters, anchors and
    // wildcards. A match must then contain the body in the raw bytes, even
    // after replacing interpolation with a space. Guards run on literals only.
    let safe = code.iter().all(|p| {
        p.rule.raw_safe.unwrap_or_else(|| {
            p.rule.pattern.chars().all(|c| c.is_alphanumeric() || c == '_')
        })
    });
    let prefilter = if !code.is_empty() && safe {
        let bodies = code.iter().map(|p| p.body.as_str());
        Some(regex::bytes::RegexSet::new(bodies).map_err(|_| UNSUPPORTED)?)
    } else {
        None
    };
    let mut dirs = HashSet::new();
    if let Some(supplied) = input.dirs {
        dirs.extend(supplied);
    } else {
        for file in &input.tracked_files {
            let mut name = *file;
            while let Some((parent, _)) = name.rsplit_once('/') {
                if !dirs.insert(parent) {
                    break;
                }
                name = parent;
            }
        }
    }
    let index = Index {
        root,
        dirs,
        files: input.tracked_files.into_iter().collect(),
    };
    let mut jobs = vec![];
    for name in input.docs {
        jobs.push(Job::Doc(name, input.all_mode || input.core_docs.contains(name)));
    }
    let mut memo_root = None;
    for memo in input.memo_files {
        let dir = memo.abs.parent().ok_or(BAD_PATH)?;
        let file = memo.abs.file_name().and_then(|s| s.to_str()).ok_or(BAD_PATH)?;
        if !dir.is_absolute()
            || memo.rel.strip_prefix("메모/") != Some(file)
            || !file.ends_with(".md")
            || dir.components().any(|c| c == Component::ParentDir)
            || memo_root.replace(dir).is_some_and(|prev| prev != dir)
        {
            return Err(BAD_PATH.into());
        }
        jobs.push(Job::Memo(memo.rel, dir));
    }
    if !code.is_empty() {
        jobs.extend(input.code_files.into_iter().map(Job::Code));
    }
    jobs.extend(input.design_files.into_iter().map(Job::Design));
    deadline.check()?;
    let scanner = Scanner { index, patterns, prefilter, deadline };
    // An indexed parallel iterator preserves caller order across all four groups.
    let batches: Vec<_> = jobs.par_iter()
        .map(|job| scanner.scan(job))
        .collect::<Result<_, _>>()?;
    let mut all = Findings::default();
    for group in batches {
        all.retired.extend(group.retired);
        all.missing.extend(group.missing);
        all.plans.extend(group.plans);
    }
    deadline.check()?;
    let mut result = json!({"물러남": all.retired, "사라짐": all.missing, "계획표": all.plans});
    if let Some(count) = doc_count {
        result["읽히는"] = json!(count);
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn rule(pattern: &str) -> Rule<'_> {
        Rule {
            pattern,
            reason: Some("시험"),
            code: true,
            decision_date: Some("2026-11-11"),
            raw_safe: None,
        }
    }

    #[test]
    fn guards_do_not_consume_neighbors_or_accept_js_only_expressions() {
        let guarded = Pattern::compile(rule(r"(?<![A-Za-z0-9_./-])Token(?![A-Za-z0-9_./-]|복사)")).unwrap();
        let hit = retired("a.md", 1, "Token.js xToken Token복사 Token과 Token", false, &[guarded]).unwrap();
        assert_eq!(hit["문맥들"].as_array().unwrap().len(), 2);
        for raw in [r"old(?=name)", r"(old)\1", r"(?<=abc)z", r"(?!x)z"] {
            assert_eq!(Pattern::compile(rule(raw)).err().as_deref(), Some(UNSUPPORTED));
        }
        let ascii = Pattern::compile(rule(r"\bword\d+\b")).unwrap();
        assert_eq!(ascii.matches("한word7글 word９").count(), 1);
    }

    #[test]
    fn windows_count_characters_and_dates_use_the_original_line() {
        let patterns = [Pattern::compile(rule("폐어")).unwrap()];
        for line in [
            "거둔😀😀😀😀😀😀😀😀😀😀폐어",
            "「폐어」 `폐어` [길](폐어) https://a/폐어",
            "폐어 `2026-11-11`",
            "폐어 1월 1일",
        ] {
            assert!(retired("a.md", 1, line, false, &patterns).is_none());
        }
        let hit = retired("a.md", 2, "앞가나다라😀폐어🙂하나둘셋끝", false, &patterns).unwrap();
        assert_eq!(hit["문맥들"], json!(["가나다라😀폐어🙂하나둘셋"]));
        assert!(historical("2025-11-11", "2026-11-11"));
        assert!(!historical("11-123 13-42 12월 1일", "2026-11-11"));
        assert_eq!(literals("log(`폐어`, `가${x}나`, '문자 둘'); // '뒤 내용'"), "가 나 문자 둘");
    }

    #[test]
    fn links_and_plan_scope_follow_js_order() {
        assert_eq!(
            paths("`tools/a.js:1-2 docs/a.md` [재사용](../a.md) [길](<새%20글.md#표>)", Some("docs/d/x.md")),
            ["tools/a.js", "docs/a.md", "docs/d/새 글.md"]
        );
        assert!(paths("`tools/a.js` 지웠다 [바깥](../길.md)", Some("x.md")).is_empty());
        let text = "## 일정\n### 옆\n이 표는 12-11의 계획이다. 트랙\n### 여기\n| 날 |\n|---|\n| 1 |\n## 여쭐 것\n```\n- 제외\n```\n1. 요청";
        let hits = plans("계획.md", text, Deadline::new(Instant::now(), 5000)).unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0]["줄"], 4);
        assert_eq!(hits[1]["줄"], 8);
    }

    #[test]
    fn rejects_traversal_and_expired_requests() {
        for path in ["../a.md", "/etc/passwd", r"tools\..\a", "a:b", "a/../b"] {
            assert!(!relative(path));
        }
        let request = RequestFrame {
            request_id: "test".into(),
            cmd: "stale-scan".into(),
            workspace_root: ".".into(),
            timeout_ms: 0,
            payload: json!({}),
        };
        assert_eq!(execute(&request, Deadline::new(Instant::now(), 0)).unwrap_err(), "CORTEX_NATIVE_TIMEOUT");
    }
}
