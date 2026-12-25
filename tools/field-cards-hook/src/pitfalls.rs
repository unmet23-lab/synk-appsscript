//! `tools/lib/함정찾기.js`의 `함정하나`와 `함정글`의 1:1 이식. 드문 낱말로 모자란 자리를 채우는 `함정찾기`는 Node 판에만 있다.
//! 두 판의 답은 parity.cjs가 대조한다. 한쪽만 고치지 않는다.

use crate::js::{cmp_utf16, is_js_ws, js_trim, to_js_string, utf16_len};
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const SURE: usize = 33;
const ERROR_LINES: usize = 30;
const QUOTES: [(char, char); 4] = [('`', '`'), ('「', '」'), ('“', '”'), ('"', '"')];

pub const ERROR_WORDS: &str = "err|fail|cannot|can't|unable|denied|refused|timed out|timeout|not |n't|invalid|unexpected|unrecognized|unknown|illegal|exceed|too |already|missing|abort|closed|killed|limit|fatal|reject|forbidden|conflict|must |없|못|멈|실패|오류|겹|막|넘|거절|끊|깨|틀|잘못|초과|한도|거부|어긋|모자";
pub const COMMAND_LIKE: &str = r"^(?:node |git |python |py |npx |npm |bash |gh |cargo |ffmpeg |cd |cat |rg |grep |tools\/|docs\/|\.tmp|--|\$|[a-z]:\\|\/|~|https?:|[^ ]+\.[a-z]+$)";
pub const COMMON: &str = "^(?:error: )?(?:permission for this action was denied|[a-z]*error:|cannot find module|cannot read propert|illegal return|syntax error|unexpected eof|unexpected token|invalid regular expression|string to replace|the operation was aborted|(?:fatal: )?not a git repo)";

/// 카드나 노트 항목 하나. id는 카드 id나 「파일#제목」이라 노트 위에 줄이 늘어도 같다.
#[derive(Clone, Default)]
pub struct Pitfall {
    pub id: String,
    pub title: String,
    pub fix: String,
    pub place: String,
    pub score: usize,
    symptom: String,
}

/// `고르게(글)`
pub fn even(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let (mut in_ws, mut in_digits) = (false, false);
    for c in text.to_lowercase().chars().filter(|c| *c != '`') {
        let (ws, digit) = (is_js_ws(c), c.is_ascii_digit());
        if ws && !in_ws {
            out.push(' ');
        } else if digit && !in_digits {
            out.push('n');
        } else if !ws && !digit {
            out.push(c);
        }
        (in_ws, in_digits) = (ws, digit);
    }
    out.trim_matches(' ').to_string()
}

/// `인용조각(글)`: 처음 나온 차례대로, 겹치지 않게.
fn quotes(text: &str, gap: &Regex) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for line in text.split('\n') {
        for (open, close) in QUOTES {
            let mut rest = line;
            while let Some((_, after)) = rest.split_once(open) {
                let Some((inner, next)) = after.split_once(close) else { break };
                for piece in gap.split(inner).map(even) {
                    if seen.insert(piece.clone()) {
                        out.push(piece);
                    }
                }
                rest = next;
            }
        }
    }
    out
}

/// `노트항목(이름, 글)`
fn note_items(name: &str, text: &str, out: &mut Vec<Pitfall>) {
    let mut item: Option<Pitfall> = None;
    let mut close = |item: &mut Option<Pitfall>| out.extend(item.take().filter(|h| !h.fix.is_empty()));
    for (i, line) in text.split('\n').enumerate() {
        let line = line.strip_suffix('\r').unwrap_or(line);
        if ["# ", "## ", "### "].iter().any(|h| line.starts_with(h)) {
            close(&mut item);
            if let Some(title) = line.strip_prefix("### ") {
                let place = format!("docs/현장노트/{name}:{}", i + 1);
                item = Some(Pitfall { id: format!("docs/현장노트/{name}#{title}"), title: title.into(), place, ..Pitfall::default() });
            }
            continue;
        }
        let Some(h) = item.as_mut() else { continue };
        let Some((key, value)) = line.strip_prefix("- ").and_then(|l| l.split_once(':')) else { continue };
        if key.is_empty() || utf16_len(key) > 40 {
            continue;
        }
        let value = value.trim_start_matches(is_js_ws);
        if ["증상", "겪음", "또"].iter().any(|w| key.contains(w)) {
            h.symptom.push_str(value);
            h.symptom.push('\n');
        } else if h.fix.is_empty() && key.contains("고침") {
            h.fix = value.strip_prefix("**").map_or(value, |v| v.trim_start_matches(is_js_ws)).into();
        }
    }
    close(&mut item);
}

/// `노트들(뿌리)`
fn notes(root: &Path) -> Vec<Pitfall> {
    let mut out = Vec::new();
    for branch in ["", "지난기록/"] {
        let dir = root.join("docs").join("현장노트").join(branch);
        let mut names: Vec<String> = fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".md") && n != "README.md")
            .collect();
        names.sort_by(|a, b| cmp_utf16(a, b));
        for name in names {
            if let Ok(bytes) = fs::read(dir.join(&name)) {
                note_items(&format!("{branch}{name}"), &String::from_utf8_lossy(&bytes), &mut out);
            }
        }
    }
    out
}

/// `앵커(제목)`: GitHub가 붙이는 것과 같다.
fn anchor(title: &str) -> String {
    let title = js_trim(title).to_lowercase();
    title.chars().filter(|c| c.is_alphanumeric() || "_- ".contains(*c)).map(|c| if c == ' ' { '-' } else { c }).collect()
}

/// `원문자리(원문, 항목들)`: 카드의 원문(파일#앵커)이 가리키는 항목의 「파일:줄」. 그 항목이 없으면 파일까지만.
fn place_of(source: &str, items: &[Pitfall]) -> String {
    let mut parts = source.split('#');
    let (file, tag) = (parts.next().unwrap_or(""), parts.next());
    let same = |h: &&Pitfall| {
        h.place.strip_prefix(file).is_some_and(|line| line.starts_with(':')) && Some(anchor(&h.title).as_str()) == tag
    };
    items.iter().find(same).map_or(file, |h| &h.place).into()
}

/// `함정하나({ 뿌리, 카드들, 오류 })`: 인용한 오류 글이 맞은 것 가운데 점수가 가장 높은 하나. 확신할 것이 없으면 None.
pub fn find(notes_root: Option<&Path>, cards: &[Value], error: &str) -> Option<Pitfall> {
    let gap = Regex::new(r"…|\.\.\.|<[^>]*>").ok()?;
    let words = Regex::new(ERROR_WORDS).ok()?;
    let command = Regex::new(COMMAND_LIKE).ok()?;
    let common = Regex::new(COMMON).ok()?;

    let lines: Vec<&str> = error.split('\n').collect();
    let text = even(&lines[lines.len().saturating_sub(ERROR_LINES)..].join("\n"));
    let hits = |quoted: &str| -> Vec<String> {
        // 짧은 말은 딴 오류에도 맞는다.
        quotes(quoted, &gap).into_iter().filter(|q| utf16_len(q) >= 10 && text.contains(q.as_str())).collect()
    };

    let items = notes_root.map(notes).unwrap_or_default();
    let mut found: Vec<Pitfall> = Vec::new();
    for c in cards {
        let failure = c.get("단계").and_then(Value::as_array).is_some_and(|a| a.iter().any(|s| s == "실패"));
        let title = to_js_string(c.get("제목"));
        if let Some(best) = hits(&title).iter().map(|q| utf16_len(q)).max().filter(|_| failure) {
            found.push(Pitfall {
                id: to_js_string(c.get("id")),
                title,
                fix: to_js_string(c.get("행동")),
                place: place_of(&to_js_string(c.get("원문")), &items),
                score: 100 + best,
                ..Pitfall::default()
            });
        }
    }

    let pieces: Vec<Vec<String>> = items
        .iter()
        .map(|h| {
            let mut qs = hits(&format!("{}\n{}", h.title, h.symptom));
            qs.retain(|q| words.is_match(q) && !command.is_match(q) && !common.is_match(q));
            qs
        })
        .collect();
    let mut places: HashMap<&str, usize> = HashMap::new();
    for q in pieces.iter().flatten() {
        *places.entry(q).or_default() += 1;
    }
    for (h, qs) in items.iter().zip(&pieces) {
        // 여러 항목이 인용한 말은 어느 함정인지 가리키지 못한다.
        let score = qs
            .iter()
            .filter(|q| places[q.as_str()] <= 2)
            .map(|q| utf16_len(q).min(40) + if even(&h.title).contains(q.as_str()) { 10 } else { 0 })
            .sum();
        if score > 0 {
            found.push(Pitfall { score, ..h.clone() });
        }
    }
    found.sort_by_key(|h| std::cmp::Reverse(h.score));
    found.into_iter().next().filter(|h| h.score >= SURE)
}

/// `자르기(글, 한도)`
fn cut(text: &str, limit: usize) -> String {
    let mut t = String::with_capacity(text.len());
    for part in js_trim(text).split(is_js_ws).filter(|p| !p.is_empty()) {
        if !t.is_empty() {
            t.push(' ');
        }
        t.push_str(part);
    }
    if t.chars().count() <= limit {
        return t;
    }
    let head: String = t.chars().take(limit.saturating_sub(1)).collect();
    match head.rfind(". ") {
        Some(b) if utf16_len(&head[..b]) >= 30 => head[..=b].into(),
        _ => format!("{head}…"),
    }
}

/// `함정글(h, 한도)`
pub fn render(h: &Pitfall, limit: usize) -> String {
    let lead = format!("〔현장 노트〕 {} ({})\n고침: ", cut(&h.title, 120), h.place);
    let room = limit.saturating_sub(utf16_len(&lead));
    lead + &cut(&h.fix, room)
}
