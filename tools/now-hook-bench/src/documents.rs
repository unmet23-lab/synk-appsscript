//! Markdown selection and formatting for the hook comparison binary.
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use crate::{cache, repository::History, Result, DECISIONS, TRACKS};
use git2::Oid;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::path::Path;

use chrono::{DateTime, Utc};
use icu_collator::{options::CollatorOptions, Collator, CollatorBorrowed};
use icu_locale::locale;
use regex::Regex;

pub fn ko_cmp(a: &str, b: &str) -> Ordering {
    static KO: LazyLock<CollatorBorrowed<'static>> = LazyLock::new(|| {
        Collator::try_new(locale!("ko").into(), CollatorOptions::default())
            .expect("compiled Korean collation data")
    });
    KO.compare(a, b)
}

// ECMAScript whitespace includes the byte-order mark and excludes NEXT LINE.
fn whitespace(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

// All patterns below come from 지금상태.js. Expand its whitespace and dot
// classes once because Rust regex and ECMAScript differ on four line endings.
fn js_regex(pattern: &str) -> Regex {
    const SPACE: &str = r"\x09-\x0d\x20\xa0\u{1680}\u{2000}-\u{200a}\u{2028}\u{2029}\u{202f}\u{205f}\u{3000}\u{feff}";
    let mut output = String::new();
    let mut chars = pattern.chars();
    let mut in_class = false;
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                let next = chars.next().expect("complete regex escape");
                if next == 's' {
                    if !in_class {
                        output.push('[');
                    }
                    output.push_str(SPACE);
                    if !in_class {
                        output.push(']');
                    }
                } else {
                    output.push('\\');
                    output.push(next);
                }
            }
            '[' => {
                in_class = true;
                output.push(c);
            }
            ']' => {
                in_class = false;
                output.push(c);
            }
            '.' if !in_class => output.push_str(r"[^\r\n\u{2028}\u{2029}]"),
            _ => output.push(c),
        }
    }
    Regex::new(&output).expect("valid hook regex")
}

macro_rules! re {
    ($pattern:literal) => {{
        static REGEX: LazyLock<Regex> = LazyLock::new(|| js_regex($pattern));
        &*REGEX
    }};
}

#[derive(Serialize, Deserialize)]
pub struct Commit {
    pub hash: String,
    pub time_ms: i64,
    pub subject: String,
}

pub struct RenderInput<'a> {
    pub places: &'a [String],
    pub is_prompt: bool,
    pub repeat: bool,
    pub outside_all: bool,
    pub head: &'a str,
    pub head_ms: Option<i64>,
    pub commits: &'a [Commit],
    pub entry_changes: &'a [(String, String)],
}

#[derive(Serialize, Deserialize)]
struct Source {
    line: String,
    number: usize,
    name: Option<String>,
    paths: Vec<String>,
}

#[derive(Serialize, Deserialize)]
struct Decision {
    source: Source,
    date: String,
    text: String,
    replaced: bool,
    tag: Option<String>,
    key: String,
}

#[derive(Serialize, Deserialize)]
struct Track {
    sheet: usize,
    source: Source,
    title: String,
    body: String,
    user_turn: bool,
}

pub struct Documents {
    decisions: Vec<Decision>,
    tracks: Vec<Track>,
    base_keys: HashSet<String>,
    outside_keys: Option<HashSet<String>>,
    base_track_lines: HashSet<String>,
}

fn length(s: &str) -> usize {
    s.chars().count()
}

pub(crate) fn clean(s: &str) -> String {
    re!(r"\s+")
        .replace_all(s, " ")
        .trim_matches(whitespace)
        .trim_end_matches(|c| c == ':' || c == '：' || whitespace(c))
        .to_owned()
}

fn shorten(s: &str, limit: usize) -> String {
    let s = clean(s);
    if length(&s) <= limit {
        return s;
    }
    let mut result: String = s.chars().take(limit - 1).collect();
    result.push('…');
    result
}

pub(crate) fn name_len(s: &str) -> usize {
    s.chars().filter(|&c| !whitespace(c)).count()
}

fn first_name(s: &str) -> Option<String> {
    let head = re!(r"\s+[·—-]\s+").split(s).next().unwrap_or("");
    let name = clean(&re!(r"\(.*$").replace(head, ""));
    let suffix = re!(
        r"Claude|GPT|카본|그록|Fable|Opus|유호님|판단|말씀|승인|결정$|요청|확정|반영|검수|후속"
    );
    (name_len(&name) >= 4 && !suffix.is_match(&name)).then_some(name)
}

fn decode_uri(s: &str) -> Option<String> {
    let mut bytes = s.bytes();
    let mut out = Vec::with_capacity(s.len());
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let hi = (bytes.next()? as char).to_digit(16)?;
            let lo = (bytes.next()? as char).to_digit(16)?;
            out.push((hi * 16 + lo) as u8);
        } else {
            out.push(b);
        }
    }
    String::from_utf8(out).ok()
}

fn paths(line: &str, dir: &str) -> Vec<String> {
    let mut paths = Vec::new();
    for cap in re!(r"\]\(\s*<([^>]+)>\s*\)|\]\(\s*([^)\s]+)\s*\)").captures_iter(line) {
        let url = cap.get(1).or_else(|| cap.get(2)).unwrap().as_str();
        if url.starts_with('#') || re!(r"^[A-Za-z]+:").is_match(url) {
            continue;
        }
        let url = url.split('#').next().unwrap();
        let decoded = decode_uri(url);
        let mut parts: Vec<&str> = dir.split('/').collect();
        for part in decoded.as_deref().unwrap_or(url).split('/') {
            match part {
                "" | "." => {}
                ".." if parts.last().is_some_and(|p| *p != "..") => {
                    parts.pop();
                }
                other => parts.push(other),
            }
        }
        let normalized = if parts.is_empty() {
            ".".to_owned()
        } else {
            parts.join("/")
        };
        if !normalized.starts_with("..") && !paths.contains(&normalized) {
            paths.push(normalized);
        }
    }
    for cap in
        re!(r"`((?:experiences|packages|desktop|tools|docs|\.claude)/[^`\s]+)`").captures_iter(line)
    {
        let p = cap[1].split(['#', ':']).next().unwrap().to_owned();
        if !paths.contains(&p) {
            paths.push(p);
        }
    }
    paths
}

fn decision_cells(line: &str) -> Option<(&str, &str)> {
    if !line.starts_with('|') || !re!(r"^\|\s*20[0-9]{2}-[0-9]{2}-[0-9]{2}\s*\|").is_match(line) {
        return None;
    }
    let text = line.trim_matches(whitespace).strip_prefix('|').unwrap();
    let text = text.strip_suffix('|').unwrap_or(text);
    let mut quoted = re!(r"```[\x00-\u{10ffff}]*?```|`[^`\n]*`")
        .find_iter(text)
        .peekable();
    let mut cells = Vec::with_capacity(3);
    let mut start = 0;
    for (i, _) in text.match_indices('|') {
        while quoted.peek().is_some_and(|m| m.end() <= i) {
            quoted.next();
        }
        if quoted.peek().is_some_and(|m| m.start() <= i) {
            continue;
        }
        cells.push(text[start..i].trim_matches(whitespace));
        start = i + 1;
        if cells.len() == 3 {
            break;
        }
    }
    if cells.len() < 3 {
        cells.push(text[start..].trim_matches(whitespace));
    }
    Some((cells[0], cells.get(2).copied().unwrap_or("")))
}

// tools/결정.js --덮음 adds this mark to an older row later. Reading it as the tag or key would make that row look new.
fn unmarked(text: &str) -> &str {
    let end = re!(r"^\[[0-9]{4}-[0-9]{2}-[0-9]{2} 결정으로 바뀜\]\s*")
        .find(text)
        .map_or(0, |m| m.end());
    &text[end..]
}

fn decision_key(day: &str, text: &str) -> String {
    let text = unmarked(text);
    format!("{}|{}", day, text.chars().take(60).collect::<String>())
}

fn parse_decisions(text: &str) -> Vec<Decision> {
    text.lines()
        .enumerate()
        .filter_map(|(i, line)| {
            let (date, cell) = decision_cells(line)?;
            let text = unmarked(cell);
            let tag = re!(r"^\[([^\]]+)\]")
                .captures(text)
                .map(|m| m[1].to_owned());
            let source = Source {
                line: line.to_owned(),
                number: i + 1,
                paths: paths(line, "docs/_ops"),
                name: tag.as_deref().and_then(first_name),
            };
            Some(Decision {
                source,
                key: decision_key(date, text),
                date: date.to_owned(),
                text: text.to_owned(),
                replaced: text.len() < cell.len(),
                tag,
            })
        })
        .collect()
}

/// The same rules as 줄제목 in tools/lib/트랙파일.js: skip a leading date, then take the bold text, the
/// link label or the first sentence. An indented row counts only when it has a bold title.
fn track_title(line: &str) -> Option<(String, &str)> {
    let head = re!(
        r"^\s*- (?:\[[ xX]\]\s+)?(?:(?:(?:20[0-9]{2}-)?[0-9]{2}-[0-9]{2}(?:~[0-9-]+)?|(?:20[0-9]{2}년\s*)?[0-9]{1,2}월\s*[0-9]{1,2}일)\s+)?"
    )
    .find(line)?;
    let rest = &line[head.end()..];
    let plain = |s: &str| {
        re!(r"\[([^\]]*)\]\([^)]*\)")
            .replace_all(s, "$1")
            .into_owned()
    };
    if let Some(cap) = re!(r"^\*\*(.+?)\*\*").captures(rest) {
        return Some((plain(&cap[1]), &rest[cap.get(0).unwrap().end()..]));
    }
    if line.starts_with(whitespace) {
        return None;
    }
    if let Some(cap) = re!(r"^\[([^\]]+)\]\([^)]*\)").captures(rest) {
        return Some((cap[1].to_owned(), &rest[cap.get(0).unwrap().end()..]));
    }
    let end = rest
        .char_indices()
        .map(|(i, c)| (i + c.len_utf8(), c))
        .find(|&(end, c)| {
            matches!(c, '.' | '。') && rest[end..].chars().next().is_none_or(whitespace)
        })
        .map_or(rest.len(), |(end, _)| end);
    let title = plain(&rest[..end]);
    let title = title
        .strip_suffix(['.', '。'])
        .unwrap_or(&title)
        .trim_matches(whitespace);
    (!title.is_empty()).then(|| (title.to_owned(), &rest[end..]))
}

fn parse_tracks(text: &str, sheet: usize) -> Vec<Track> {
    let dir = TRACKS[sheet].rsplit_once('/').unwrap().0;
    let mut rows = Vec::new();
    let mut user_turn = false;
    for (i, line) in text.lines().enumerate() {
        if line.starts_with("## ") {
            user_turn = line.starts_with("## 1. 유호님 차례");
        }
        if let Some((title, body)) = track_title(line) {
            let title = clean(&title);
            let source = Source {
                line: line.to_owned(),
                number: i + 1,
                name: first_name(&title),
                paths: paths(line, dir),
            };
            let body = body.trim_start_matches(whitespace).to_owned();
            rows.push(Track {
                sheet,
                source,
                title,
                body,
                user_turn,
            });
        }
    }
    rows
}

fn has_path(row: &Source, place: &str) -> bool {
    row.line.match_indices(place).any(|(i, _)| {
        let before = row.line[..i].chars().next_back();
        let after = row.line[i + place.len()..].chars().next();
        !before.is_some_and(|c| {
            c.is_ascii_alphanumeric() || matches!(c, '가'..='힣' | '_' | '.' | '-')
        }) && after.is_none_or(|c| whitespace(c) || "/)`#:,'\"]|".contains(c))
    }) || row.paths.iter().any(|p| {
        p == place
            || p.strip_prefix(place)
                .is_some_and(|rest| rest.starts_with('/'))
    })
}

// The blob name comes from a Git tree; commits that share either document use one parsed copy.
fn cached_rows<T: Serialize + DeserializeOwned>(
    dir: &Path,
    history: &History,
    id: Option<Oid>,
    kind: &str,
    parse: impl Fn(&str) -> Vec<T>,
) -> Result<Vec<T>> {
    let Some(id) = id else {
        return Ok(Vec::new());
    };
    static PARSER: LazyLock<Oid> = LazyLock::new(|| cache::digest(include_bytes!("documents.rs")));
    let file = dir.join(format!(".판문서-vrust-{}-{kind}-{id}", *PARSER));
    if let Some(rows) = cache::read(&file) {
        return Ok(rows);
    }
    let rows = parse(&history.blob_text(id)?);
    cache::write(&file, &rows);
    Ok(rows)
}

impl Documents {
    pub fn load_cached(
        dir: &Path,
        history: &History,
        head: Oid,
        base: Option<Oid>,
        outside: Option<Oid>,
    ) -> Result<Self> {
        let dec_id = |rev| history.document_oid(rev, DECISIONS);
        let track_ids = |rev| -> Result<Vec<Option<Oid>>> {
            TRACKS
                .iter()
                .map(|path| history.document_oid(rev, path))
                .collect()
        };
        let decisions = |id| cached_rows(dir, history, id, "decisions", parse_decisions);
        let tracks = |ids: &[Option<Oid>]| -> Result<Vec<Track>> {
            let mut rows = Vec::new();
            for (sheet, id) in ids.iter().enumerate() {
                let parse = |text: &str| parse_tracks(text, sheet);
                rows.extend(cached_rows(dir, history, *id, &format!("tracks{sheet}"), parse)?);
            }
            Ok(rows)
        };
        let current_dec_id = dec_id(Some(head))?;
        let current_track_ids = track_ids(Some(head))?;
        let current = decisions(current_dec_id)?;
        let current_tracks = tracks(&current_track_ids)?;
        let keys = |id| -> Result<HashSet<String>> {
            if id == current_dec_id {
                Ok(current.iter().map(|r| r.key.clone()).collect())
            } else {
                Ok(decisions(id)?.into_iter().map(|r| r.key).collect())
            }
        };
        let (base_dec, base_tracks) = if base == Some(head) {
            (current_dec_id, current_track_ids.clone())
        } else {
            (dec_id(base)?, track_ids(base)?)
        };
        let outside_dec = if outside == base {
            base_dec
        } else if outside == Some(head) {
            current_dec_id
        } else {
            dec_id(outside)?
        };
        let base_keys = keys(base_dec)?;
        let outside_keys = if outside_dec == base_dec {
            None
        } else {
            Some(keys(outside_dec)?)
        };
        let base_track_lines = if base_tracks == current_track_ids {
            current_tracks
                .iter()
                .map(|r| r.source.line.clone())
                .collect()
        } else {
            tracks(&base_tracks)?
                .into_iter()
                .map(|r| r.source.line)
                .collect()
        };
        Ok(Self {
            decisions: current,
            tracks: current_tracks,
            base_keys,
            outside_keys,
            base_track_lines,
        })
    }

    #[cfg(test)]
    pub fn parse(
        decision_now: &str,
        track_now: &str,
        decision_base: &str,
        track_base: &str,
        decision_outside_base: Option<&str>,
    ) -> Self {
        let keys = |text: &str| {
            text.lines()
                .filter_map(decision_cells)
                .map(|(d, t)| decision_key(d, t))
                .collect()
        };
        Self {
            decisions: parse_decisions(decision_now),
            tracks: parse_tracks(track_now, 0),
            base_keys: keys(decision_base),
            outside_keys: decision_outside_base.map(keys),
            base_track_lines: track_base
                .lines()
                .filter(|line| line.contains("**"))
                .map(str::to_owned)
                .collect(),
        }
    }

    pub fn narrow(
        &self,
        place: &str,
        scores: &HashMap<String, u64>,
        edits: &HashMap<String, u64>,
        path_order: &[String],
    ) -> String {
        let mut place = place.to_owned();
        for _ in 0..3 {
            if self
                .tracks
                .iter()
                .filter(|r| has_path(&r.source, &place))
                .take(7)
                .count()
                <= 6
            {
                break;
            }
            let prefix = format!("{place}/");
            let mut children = HashMap::<String, (u64, bool, usize)>::new();
            for (order, path) in path_order.iter().enumerate() {
                if let Some(rest) = path.strip_prefix(&prefix) {
                    let child = format!("{prefix}{}", rest.split('/').next().unwrap());
                    let entry = children.entry(child).or_insert((0, false, order));
                    entry.0 += scores.get(path).copied().unwrap_or(0);
                    entry.1 |= edits.get(path).copied().unwrap_or(0) > 0;
                }
            }
            let Some((next, _)) = children
                .into_iter()
                .filter(|(_, (_, edited, _))| *edited)
                .min_by(|(a, (av, _, ai)), (b, (bv, _, bi))| {
                    bv.cmp(av).then_with(|| ko_cmp(a, b)).then(ai.cmp(bi))
                })
            else {
                break;
            };
            if !self.tracks.iter().any(|r| has_path(&r.source, &next)) {
                break;
            }
            place = next;
        }
        place
    }
}

fn name_matches(candidate: &str, known: &str) -> bool {
    if candidate == known {
        return true;
    }
    let (short, long) = if name_len(known) <= name_len(candidate) {
        (known, candidate)
    } else {
        (candidate, known)
    };
    name_len(short) >= 4 && long.strip_prefix(short).is_some_and(|s| s.starts_with(' '))
}

fn assigned(row: &Source, places: &[String], names: &[HashSet<&str>]) -> Option<usize> {
    places.iter().position(|p| has_path(row, p)).or_else(|| {
        let candidate = row.name.as_deref()?;
        names
            .iter()
            .position(|set| set.iter().any(|n| name_matches(candidate, n)))
    })
}

fn context_needle(text: &str, tail: bool) -> Option<String> {
    let mut terms = text
        .split(['`', '"', '\'', '\\', '$', '\n', '|', '*', '[', ']'])
        .map(|s| s.trim_matches(whitespace))
        .filter(|s| s.chars().nth(15).is_some());
    let term = if tail {
        terms.next_back()?
    } else {
        terms.next()?
    };
    let sample = if tail {
        let at = term.char_indices().rev().nth(39).map_or(0, |(i, _)| i);
        term[at..].to_owned()
    } else {
        term.chars().take(40).collect()
    };
    let json = serde_json::to_string(&sample).expect("string JSON");
    Some(json[1..json.len() - 1].to_owned())
}

fn already_read(text: &str, both: bool, contains: &dyn Fn(&str) -> bool) -> bool {
    context_needle(text, false).is_some_and(|s| contains(&s))
        && (!both || context_needle(text, true).is_some_and(|s| contains(&s)))
}

const COMMON_PATHS: &[&str] = &[
    "AGENTS.md",
    "CLAUDE.md",
    "GEMINI.md",
    "docs/AI_운영원칙.md",
    "docs/_ops/관문_자동화.md",
    "tools/바로올리기.js",
    "tools/lib/git-publish-core.cjs",
    "tools/검수.mjs",
    "tools/검수묶음.mjs",
    "tools/지금상태.js",
    "tools/낡은곳.js",
    "tools/기록찾기.js",
];

fn common(r: &Decision) -> bool {
    if r.source.paths.iter().any(|p| COMMON_PATHS.contains(&p.as_str()) || p.strip_prefix("docs/오리진/").is_some_and(|s| !s.is_empty()))
        || r.tag.as_ref().is_some_and(|t| re!(r"운영\s*원칙|GPT\s*검수|검수\s*(?:도구|규칙|판정|기본값|모델|정지|중단|생략|면제|제외|없이)|판정표|관문|훅|바로올리기|AGENTS|오리진|PULSE\s*모델만|개발\s*속도|작업\s*원칙|공통\s*규칙|입구\s*문서|모든\s*세션|세션마다").is_match(t)) {
        return true;
    }
    re!(r"입구\s*AGENTS|운영\s*원칙에\s*연결|모든\s*세션과\s*예약").is_match(&r.text)
        || re!(r"AGENTS\.md|GEMINI\.md|docs/AI_운영원칙\.md|docs/오리진/|docs/_ops/관문_자동화\.md|tools/(?:바로올리기\.js|lib/git-publish-core\.cjs|검수(?:묶음)?\.mjs|지금상태\.js|낡은곳\.js|기록찾기\.js)").find_iter(&r.text).any(|m| {
        let word = |c: char| c.is_ascii_alphanumeric() || "_.-".contains(c);
        !r.text[..m.start()].chars().next_back().is_some_and(|c| c == '/' || word(c)) &&
            !r.text[m.end()..].chars().next().is_some_and(word)
    })
}

fn track_text(r: &Track) -> String {
    let mut parts = Vec::new();
    // The original regex counts its 12-character label in UTF-16 code units.
    for (at, _) in r.body.match_indices("끝난 ") {
        if let Some(cap) = re!(r"^끝난 ([^:：—]{0,12})[:：—]\s*([^.。]+)").captures(&r.body[at..])
        {
            if cap[1].encode_utf16().count() <= 12 {
                parts.push(format!("끝난 것: {}", shorten(&cap[2], 110)));
                break;
            }
        }
    }
    if let Some(cap) = re!(r"남은 일\s*[:：]\s*(.+)$").captures(&r.body) {
        parts.push(format!("남은 일: {}", shorten(&cap[1], 130)));
    }
    if parts.is_empty() {
        let body = re!(r"\[([^\]]*)\]\([^)]*\)").replace_all(&r.body, "$1");
        parts.push(shorten(&body, 100));
    }
    shorten(
        &format!(
            "{}:{} {} · {}",
            &TRACKS[r.sheet]["docs/_ops/".len()..],
            r.source.number,
            shorten(&r.title, 100),
            parts.join(" · ")
        ),
        300,
    )
}

fn untagged(r: &Decision) -> &str {
    let end = re!(r"^\[[^\]]*\]\s*").find(&r.text).map_or(0, |m| m.end());
    &r.text[end..]
}

fn decision_text(r: &Decision) -> String {
    let tag = r
        .tag
        .as_ref()
        .map(|s| format!("[{}] ", shorten(s, 45)))
        .unwrap_or_default();
    format!(
        "{} {}{} ({}결정.md:{})",
        &r.date[5..],
        tag,
        shorten(untagged(r), 60),
        if r.replaced { "뒤 결정으로 바뀜, " } else { "" },
        r.source.number
    )
}

fn row_title(r: &Decision) -> String {
    let tag = r.tag.as_deref().unwrap_or("");
    let head = re!(r"\s+·\s+").split(tag).next().unwrap_or("");
    let text = re!(r"\s*\(.*$").replace(head, "");
    shorten(if text.is_empty() { untagged(r) } else { &text }, 28)
}

fn work_name(r: &Decision) -> String {
    if r.tag.is_none() {
        return "태그 없는 행".to_owned();
    }
    let title = row_title(r);
    let title = title.strip_suffix('…').unwrap_or(&title);
    let mut words = title.split(whitespace).filter(|w| !w.is_empty());
    let Some(first) = words.next() else {
        return "?".to_owned();
    };
    if length(first) <= 2 {
        if let Some(next) = words.next() {
            return format!("{first} {next}");
        }
    }
    first.to_owned()
}

fn outside_text(out: &[(&Decision, bool)], all: bool, budget: usize) -> Option<String> {
    const END: &str = "이 곳 밖의 일을 「없다 · 그대로다 · 아직 안 했다」고 말하기 전에 node tools/기록찾기.js <낱말>로 본다.";
    let shared: Vec<_> = out.iter().filter(|(_, c)| *c).map(|(r, _)| *r).collect();
    let scope = if all {
        format!("(공통 규칙 {}개)", shared.len())
    } else {
        "(공통 규칙만)".to_owned()
    };
    let mut parts = vec![format!("이 곳 밖의 새 결정 행 {}개{scope}.", out.len())];
    let mut remaining = budget.checked_sub(length(&parts[0]) + length(END) + 4)?;
    if remaining < 40 {
        return None;
    }
    let mut titles = Vec::new();
    let mut seen = HashSet::new();
    for r in &shared {
        let title = format!("{} {}", &r.date[5..], row_title(r));
        if !seen.insert(title.clone()) {
            continue;
        }
        let n = length(&title) + 3;
        if n > remaining / if all { 2 } else { 1 } {
            break;
        }
        titles.push(title);
        remaining -= n;
        if titles.len() == if all { 4 } else { 6 } {
            break;
        }
    }
    let rest = |n: usize| {
        if n == 0 {
            String::new()
        } else {
            format!(" · … {n}개 더")
        }
    };
    if !titles.is_empty() {
        parts.push(format!(
            "공통 규칙: {}{}.",
            titles.join(" · "),
            rest(shared.len() - titles.len())
        ));
    }
    if all {
        let mut days: Vec<_> = out
            .iter()
            .filter(|(_, c)| !*c)
            .map(|(r, _)| r.date.as_str())
            .collect();
        days.sort_unstable_by(|a, b| b.cmp(a));
        days.dedup();
        days.truncate(2);
        let mut groups = Vec::<(String, usize, &str)>::new();
        let mut indices = HashMap::new();
        let mut count = 0;
        for &(r, is_common) in out {
            if is_common || !days.contains(&r.date.as_str()) {
                continue;
            }
            count += 1;
            let name = work_name(r);
            let index = *indices.entry(name.clone()).or_insert_with(|| {
                groups.push((name, 0, ""));
                groups.len() - 1
            });
            let item = &mut groups[index];
            item.1 += 1;
            if r.date.as_str() > item.2 {
                item.2 = &r.date;
            }
        }
        groups.sort_by(|a, b| {
            b.2.cmp(a.2)
                .then(b.1.cmp(&a.1))
                .then_with(|| ko_cmp(&a.0, &b.0))
        });
        let dates = days
            .iter()
            .rev()
            .map(|d| &d[5..])
            .collect::<Vec<_>>()
            .join(" ~ ");
        let head = format!("그 밖의 일({dates}의 {count}개)을 이름으로 묶으면:");
        let mut quota = remaining.saturating_sub(length(&head) + 20);
        let mut names = Vec::new();
        for (name, count, _) in &groups {
            let title = if *count > 1 {
                format!("{name} {count}")
            } else {
                name.to_owned()
            };
            let n = length(&title) + 3;
            if n > quota {
                break;
            }
            names.push(title);
            quota -= n;
        }
        if !names.is_empty() {
            parts.push(format!(
                "{} {}{}.",
                head,
                names.join(" · "),
                if groups.len() > names.len() {
                    format!(" · … 이름 {}개 더", groups.len() - names.len())
                } else {
                    String::new()
                }
            ));
        }
    }
    if parts.len() == 1 {
        return None;
    }
    parts.push(END.to_owned());
    Some(parts.join(" "))
}

fn korea(ms: i64) -> String {
    ms.checked_add(9 * 3_600_000)
        .and_then(DateTime::<Utc>::from_timestamp_millis)
        .map(|time| time.format("%m-%d %H:%M").to_string())
        .unwrap_or_default()
}

struct Body {
    lines: Vec<String>,
    chars: usize,
    limit: usize,
}

impl Body {
    fn push(&mut self, line: String) {
        self.chars += length(&line) + 1;
        self.lines.push(line);
    }

    fn section<T>(&mut self, title: String, rows: &[T], format: impl Fn(&T) -> String) {
        if rows.is_empty() || self.chars + length(&title) + 40 > self.limit {
            return;
        }
        self.push(title);
        for (i, r) in rows.iter().enumerate() {
            let line = format!("· {}", format(r));
            if self.chars + length(&line) + 20 > self.limit {
                self.push(format!("· … {}개 더", rows.len() - i));
                break;
            }
            self.push(line);
        }
    }
}

impl Documents {
    pub fn render(
        &self,
        input: &RenderInput<'_>,
        find_all: &dyn Fn(Vec<String>) -> HashSet<String>,
    ) -> (Option<String>, serde_json::Value) {
        let places = input.places;
        if places.is_empty() {
            return (None, serde_json::Value::Null);
        }
        let names: Vec<HashSet<&str>> = places
            .iter()
            .map(|place| {
                self.decisions
                    .iter()
                    .map(|r| &r.source)
                    .chain(self.tracks.iter().map(|r| &r.source))
                    .filter_map(|r| r.name.as_deref().filter(|_| has_path(r, place)))
                    .collect()
            })
            .collect();
        let mut tracks = Vec::new();
        for r in &self.tracks {
            let Some(which) = assigned(&r.source, places, &names) else {
                continue;
            };
            let changed = !self.base_track_lines.contains(&r.source.line);
            if input.is_prompt && !changed && !input.repeat {
                continue;
            }
            let finished = re!(r"남은 일\s*[:：]\s*없음\s*\.?\s*$").is_match(&r.source.line);
            let score = i32::from(which == 0) * 4 + i32::from(changed) * 2
                - i32::from(finished) * 6
                + i32::from(r.sheet == 0);
            tracks.push((r, score));
        }
        tracks.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then(b.0.source.number.cmp(&a.0.source.number))
        });
        let (mut user, mut tracks): (Vec<_>, Vec<_>) = tracks
            .into_iter()
            .map(|(r, _)| r)
            .partition(|r| r.user_turn);
        let outside_keys = self.outside_keys.as_ref().unwrap_or(&self.base_keys);
        let mut decisions = Vec::new();
        let mut outside = Vec::new();
        for r in &self.decisions {
            let old = self.base_keys.contains(&r.key);
            let old_out = outside_keys.contains(&r.key);
            if old && old_out {
                continue;
            }
            let local = assigned(&r.source, places, &names).is_some();
            let in_base = if local { old } else { old_out };
            if in_base {
                continue;
            }
            if local {
                decisions.push(r);
            } else {
                let shared = common(r);
                if shared || input.outside_all {
                    outside.push((r, shared));
                }
            }
        }
        // Probe the transcript once for all eligible rows and commit IDs. The row selection
        // below keeps its original per-needle rules, including independent track head/tail hits.
        let mut needles = Vec::new();
        for row in user.iter().chain(&tracks) {
            needles.extend(context_needle(&row.source.line, false));
            needles.extend(context_needle(&row.source.line, true));
        }
        for row in decisions
            .iter()
            .copied()
            .chain(outside.iter().map(|(r, _)| *r))
        {
            needles.extend(context_needle(&row.text, false));
        }
        for (_, line) in input.entry_changes {
            needles.extend(context_needle(line, false));
        }
        let short_hash = |c: &Commit| c.hash.get(..9).unwrap_or(&c.hash).to_owned();
        needles.extend(input.commits.iter().map(short_hash));
        let matched = find_all(needles);
        let contains = |needle: &str| matched.contains(needle);
        user.retain(|r| !already_read(&r.source.line, true, &contains));
        tracks.retain(|r| !already_read(&r.source.line, true, &contains));
        decisions.retain(|r| !already_read(&r.text, false, &contains));
        outside.retain(|(r, _)| !already_read(&r.text, false, &contains));
        let by_date = |a: &Decision, b: &Decision| {
            b.date
                .cmp(&a.date)
                .then(a.source.number.cmp(&b.source.number))
        };
        decisions.sort_by(|a, b| by_date(a, b));
        outside.sort_by(|(a, x), (b, y)| y.cmp(x).then_with(|| by_date(a, b)));
        let mut commits: Vec<_> = input
            .commits
            .iter()
            .filter(|c| !contains(c.hash.get(..9).unwrap_or(&c.hash)))
            .collect();
        commits.sort_by_key(|c| std::cmp::Reverse(c.time_ms));
        let entry_changes: Vec<_> = input
            .entry_changes
            .iter()
            .filter(|(_, line)| !line.is_empty() && !already_read(line, false, &contains))
            .collect();
        if entry_changes.is_empty()
            && user.is_empty()
            && tracks.is_empty()
            && decisions.is_empty()
            && outside.is_empty()
            && commits.is_empty()
        {
            return (None, serde_json::Value::Null);
        }

        let limit: usize = if input.is_prompt { 1500 } else { 4000 };
        let outside_budget = if outside.is_empty() {
            0
        } else if input.is_prompt {
            400
        } else {
            700
        };
        let when = input
            .head_ms
            .filter(|&t| t != 0)
            .map(|t| format!(" · {}", korea(t)))
            .unwrap_or_default();
        let head = input.head.get(..9).unwrap_or(input.head);
        let header = format!("〔지금 상태〕 이 세션이 고치던 곳({})의 지금 기록이다(tools/지금상태.js, origin {head}{when}). 설계 문서의 일정표 · 여쭐 것 표나 압축 요약보다 이것이 새것이다. 남은 일이나 유호님 차례를 말하기 전에 이것과 맞춘다. 사실 확인에만 쓰고 아래 기록의 압축 표기나 조어를 대화 · 문서 말투로 옮겨 쓰지 않는다.",places.join(" · "));
        let mut body = Body {
            chars: length(&header),
            lines: vec![header],
            limit: limit - outside_budget,
        };
        body.section(
            "세션 시작 뒤 공통 입구 문서가 바뀌었다(시작 때 읽은 옛 사본보다 우선한다):".to_owned(),
            &entry_changes,
            |(file, line)| format!("{file}: {}", shorten(line, 240)),
        );
        body.section(
            format!(
                "유호님 차례(트랙 1절) — 이 곳으로 적힌 것은 이 {}줄이다:",
                user.len()
            ),
            &user,
            |r| track_text(r),
        );
        body.section("트랙의 지금 줄:".to_owned(), &tracks, |r| {
            track_text(r)
        });
        let since = if input.is_prompt {
            "마지막으로 넣은 뒤"
        } else {
            "세션 시작 뒤"
        };
        body.section(
            format!(
                "{since} 생긴 결정 행 {}개(이 세션이 쓴 것 포함):",
                decisions.len()
            ),
            &decisions,
            |r| decision_text(r),
        );
        if !commits.is_empty() {
            let recent = commits
                .iter()
                .take(3)
                .map(|c| {
                    format!(
                        "{} {} {}",
                        c.hash.get(..9).unwrap_or(&c.hash),
                        korea(c.time_ms),
                        shorten(&c.subject, 50)
                    )
                })
                .collect::<Vec<_>>();
            let line = format!(
                "이 곳에 올라온 커밋 {}개, 최근: {}",
                commits.len(),
                recent.join(" / ")
            );
            if body.chars + length(&line) <= body.limit {
                body.push(line);
            }
        }
        let reference = user
            .first()
            .or(tracks.first())
            .map(|r| format!("{}:{}", TRACKS[r.sheet], r.source.number))
            .or_else(|| {
                decisions
                    .first()
                    .map(|r| format!("{DECISIONS}:{}", r.source.number))
            });
        if body.chars < body.limit.saturating_sub(60) {
            if let Some(reference) = reference {
                body.push(format!("줄 전체: node tools/기록찾기.js --줄 {reference}"));
            }
        }
        if !outside.is_empty() {
            let budget = outside_budget.min(limit.saturating_sub(body.chars + 2));
            if let Some(line) = outside_text(&outside, input.outside_all, budget) {
                body.push(line);
            }
        }
        let counts = serde_json::json!({ "유호님": user.len(), "트랙": tracks.len(), "결정": decisions.len(), "커밋": commits.len() });
        (
            (body.lines.len() > 1).then(|| body.lines.join("\n")),
            counts,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_cache_uses_the_blob_and_recovers_after_a_torn_write() {
        use std::{
            fs,
            time::{SystemTime, UNIX_EPOCH},
        };
        let dir = std::env::temp_dir().join(format!(
            "now-hook-blob-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let objects = dir.join("repo");
        let repo = git2::Repository::init(&objects).unwrap();
        let one = repo.blob(b"first contents").unwrap();
        let two = repo.blob(b"second contents").unwrap();
        drop(repo);
        let history = History::open(&objects, &dir).unwrap();
        let parse = |data: &str| vec![data.to_string()];
        let read = |id, parser: fn(&str) -> Vec<String>| {
            cached_rows(&dir, &history, Some(id), "sample", parser).unwrap()
        };
        assert_eq!(read(one, parse), ["first contents"]);
        assert_eq!(
            read(one, |_| panic!("reparsed a cached blob")),
            ["first contents"]
        );
        let cache = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .find(|e| e.file_name().to_string_lossy().ends_with(&one.to_string()))
            .unwrap()
            .path();
        fs::write(cache, b"truncated").unwrap();
        assert_eq!(read(one, parse), ["first contents"]);
        assert_eq!(read(two, parse), ["second contents"]);
        drop(history);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn equally_ranked_equivalent_spellings_follow_first_touch() {
        let parent = "experiences/example";
        let first = format!("{parent}/é.md");
        let second = format!("{parent}/e\u{301}.md");
        let paths = [first, second];
        let track = paths
            .iter()
            .cycle()
            .take(8)
            .enumerate()
            .map(|(n, path)| format!("- **시험 {n}** `{path}`"))
            .collect::<Vec<_>>()
            .join("\n");
        let docs = Documents::parse("", &track, "", "", None);
        let scores = paths.iter().map(|p| (p.clone(), 3)).collect();
        assert_eq!(ko_cmp(&paths[0], &paths[1]), Ordering::Equal);
        for order in [paths.clone(), [paths[1].clone(), paths[0].clone()]] {
            assert_eq!(docs.narrow(parent, &scores, &scores, &order), order[0]);
        }
    }
}
