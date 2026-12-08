//! 파일 탐색, 고속 낱말 매칭, 곳별 검색, 몫 나누기, 화면·줄보기 렌더링.
use crate::memory::{check_memo, resolve_path, search_memo, MemoCheck};
use crate::table::{is_js_space, js_cmp, shorten, split_cells, trim_js, LINE_WIDTH};
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;
use std::thread;

pub const OUTPUT_LIMIT: usize = 24_000;
pub const PLACES: [&str; 5] = ["결정", "트랙", "관문", "현장", "메모"];

static LINE_SPEC_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+):(\d+)$").expect("line spec re"));

/// `^\|\s*20\d\d-\d\d-\d\d\s*\|`의 무할당 고속 판정(정규식 미사용).
#[inline]
fn is_decision_date_row(line: &str) -> bool {
    let Some(rest) = line.strip_prefix('|') else {
        return false;
    };
    let rest = rest.trim_start_matches(is_js_space);
    let b = rest.as_bytes();
    if b.len() < 11 {
        return false;
    }
    if !(b[0] == b'2'
        && b[1] == b'0'
        && b[2].is_ascii_digit()
        && b[3].is_ascii_digit()
        && b[4] == b'-'
        && b[5].is_ascii_digit()
        && b[6].is_ascii_digit()
        && b[7] == b'-'
        && b[8].is_ascii_digit()
        && b[9].is_ascii_digit())
    {
        return false;
    }
    rest[10..].trim_start_matches(is_js_space).starts_with('|')
}

#[derive(Debug, Clone, Serialize)]
pub struct Hit {
    #[serde(rename = "파일")]
    pub file: String,
    #[serde(rename = "줄")]
    pub line: Option<usize>,
    #[serde(rename = "구분", skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(rename = "요약")]
    pub summary: String,
}

enum TermMode {
    /// 한글·숫자 등 대소문자 변화가 전혀 없는 낱말 -> 원문 직접 포함 검사.
    Caseless(String),
    /// 순수 ASCII 낱말(소문자 저장) -> ASCII 대소문자 무시 바이트 검사(i/k 포함 시 특수 유니코드 검사).
    Ascii {
        lower: Vec<u8>,
        has_i_or_k: bool,
    },
    /// 그 외 유니코드 대소문자 포함 -> `to_lowercase()` 대조.
    Unicode(String),
}

pub struct Matcher {
    terms: Vec<TermMode>,
    or_mode: bool,
}

fn is_caseless_char(c: char) -> bool {
    matches!(
        c,
        '가'..='힣'
            | 'ㄱ'..='ㅎ'
            | 'ㅏ'..='ㅣ'
            | '0'..='9'
            | ' '
            | '-'
            | '_'
            | '.'
            | '/'
            | ':'
            | ','
            | '('
            | ')'
            | '['
            | ']'
            | '·'
            | '—'
    )
}

fn contains_ascii_ci(haystack: &[u8], needle_lower: &[u8]) -> bool {
    let n = needle_lower.len();
    if n == 0 {
        return true;
    }
    if haystack.len() < n {
        return false;
    }
    let first = needle_lower[0];
    let first_upper = first.to_ascii_uppercase();
    let end = haystack.len() - n;
    let mut i = 0;
    while i <= end {
        let b = haystack[i];
        if (b == first || b == first_upper)
            && haystack[i..i + n].eq_ignore_ascii_case(needle_lower)
        {
            return true;
        }
        i += 1;
    }
    false
}

impl Matcher {
    pub fn new(words: &[String], or_mode: bool) -> Self {
        let terms = words
            .iter()
            .map(|w| {
                let lower = w.to_lowercase();
                if lower.chars().all(is_caseless_char) {
                    TermMode::Caseless(lower)
                } else if lower.is_ascii() {
                    let has_i_or_k = lower.bytes().any(|b| b == b'i' || b == b'k');
                    TermMode::Ascii {
                        lower: lower.into_bytes(),
                        has_i_or_k,
                    }
                } else {
                    TermMode::Unicode(lower)
                }
            })
            .collect();
        Self { terms, or_mode }
    }

    #[inline]
    pub fn matches(&self, text: &str) -> bool {
        let mut lowered: Option<String> = None;
        let check_one = |term: &TermMode, lowered: &mut Option<String>| -> bool {
            match term {
                TermMode::Caseless(s) => text.contains(s.as_str()),
                TermMode::Ascii { lower, has_i_or_k } => {
                    if contains_ascii_ci(text.as_bytes(), lower) {
                        return true;
                    }
                    if *has_i_or_k && (text.contains('\u{0130}') || text.contains('\u{212a}')) {
                        let l = lowered.get_or_insert_with(|| text.to_lowercase());
                        let needle = std::str::from_utf8(lower).unwrap_or("");
                        return l.contains(needle);
                    }
                    false
                }
                TermMode::Unicode(s) => {
                    let l = lowered.get_or_insert_with(|| text.to_lowercase());
                    l.contains(s.as_str())
                }
            }
        };
        if self.or_mode {
            self.terms.iter().any(|t| check_one(t, &mut lowered))
        } else {
            self.terms.iter().all(|t| check_one(t, &mut lowered))
        }
    }
}

pub fn read_lf(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let text = match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    };
    if text.as_bytes().contains(&b'\r') && text.contains("\r\n") {
        Some(text.replace("\r\n", "\n"))
    } else {
        Some(text)
    }
}

fn read_utf8_raw(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    Some(match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    })
}

#[inline]
fn split_crlf_lines(content: &str) -> impl Iterator<Item = &str> {
    content
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
}

fn comp_eq(a: &Component<'_>, b: &Component<'_>) -> bool {
    #[cfg(windows)]
    {
        a.as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case(&b.as_os_str().to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

/// Node `path.relative(root, target)`와 동일한 상대 경로 계산(`/` 구분자).
/// Windows에서 서로 다른 드라이브면 `None` 반환.
pub fn relative_path_str(root: &Path, target: &Path) -> Option<String> {
    let r_comps: Vec<_> = root.components().collect();
    let t_comps: Vec<_> = target.components().collect();
    #[cfg(windows)]
    if let (Some(Component::Prefix(rp)), Some(Component::Prefix(tp))) =
        (r_comps.first(), t_comps.first())
    {
        if !rp
            .as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case(&tp.as_os_str().to_string_lossy())
        {
            return None;
        }
    }
    let mut common = 0;
    while common < r_comps.len() && common < t_comps.len() && comp_eq(&r_comps[common], &t_comps[common])
    {
        common += 1;
    }
    let mut parts: Vec<String> = Vec::new();
    for c in &r_comps[common..] {
        if !matches!(c, Component::RootDir | Component::Prefix(_)) {
            parts.push("..".to_owned());
        }
    }
    for c in &t_comps[common..] {
        if let Component::Normal(s) = c {
            parts.push(s.to_string_lossy().into_owned());
        }
    }
    Some(parts.join("/"))
}

pub fn is_table_sep(trimmed: &str) -> bool {
    let b = trimmed.as_bytes();
    b.len() >= 3
        && b[0] == b'|'
        && b[b.len() - 1] == b'|'
        && b[1..b.len() - 1]
            .iter()
            .all(|&c| matches!(c, b'-' | b':' | b'|' | b' '))
}

pub struct PlaceFiles {
    pub decisions: Vec<PathBuf>,
    pub tracks: Vec<PathBuf>,
    pub gates: Vec<PathBuf>,
    pub field_notes: Vec<PathBuf>,
}

pub fn discover_files(root: &Path) -> PlaceFiles {
    let ops = root.join("docs").join("_ops");
    let archive = ops.join("보관");
    let monthly = |prefix: &str| -> Vec<PathBuf> {
        let Ok(rd) = fs::read_dir(&archive) else {
            return Vec::new();
        };
        let head = format!("{prefix}_");
        let mut names: Vec<String> = rd
            .flatten()
            .filter_map(|e| {
                let s = e.file_name().to_string_lossy().into_owned();
                (s.starts_with(&head) && s.ends_with(".md")).then_some(s)
            })
            .collect();
        names.sort_by(|a, b| js_cmp(b, a));
        names.into_iter().map(|f| archive.join(f)).collect()
    };

    let field_dir = root.join("docs").join("현장노트");
    let mut field_notes = Vec::new();
    if let Ok(rd) = fs::read_dir(&field_dir) {
        let mut names: Vec<String> = rd
            .flatten()
            .filter_map(|e| {
                let s = e.file_name().to_string_lossy().into_owned();
                s.ends_with(".md").then_some(s)
            })
            .collect();
        names.sort_by(|a, b| js_cmp(a, b));
        field_notes = names.into_iter().map(|f| field_dir.join(f)).collect();
    }

    let existing = |list: Vec<PathBuf>| -> Vec<PathBuf> {
        list.into_iter().filter(|p| p.exists()).collect()
    };

    let mut decisions = vec![ops.join("결정.md")];
    decisions.extend(monthly("결정"));
    let mut tracks = vec![ops.join("트랙.md")];
    tracks.extend(monthly("트랙"));
    let gates = vec![ops.join("관문_자동화.md")];

    PlaceFiles {
        decisions: existing(decisions),
        tracks: existing(tracks),
        gates: existing(gates),
        field_notes,
    }
}

fn json_field_or_empty(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(false)) => String::new(),
        Some(Value::Bool(true)) => "true".to_owned(),
        Some(Value::Number(n)) => {
            if n.as_f64() == Some(0.0) {
                String::new()
            } else {
                n.to_string()
            }
        }
        Some(other) => other.to_string(),
    }
}

fn json_tpl(v: Option<&Value>) -> String {
    match v {
        None => "undefined".to_owned(),
        Some(Value::Null) => "null".to_owned(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(other) => other.to_string(),
    }
}

fn json_array_join_space(v: Option<&Value>) -> String {
    match v {
        Some(Value::Array(arr)) => arr
            .iter()
            .map(|item| match item {
                Value::Null => String::new(),
                Value::String(s) => s.clone(),
                other => other.to_string(),
            })
            .collect::<Vec<_>>()
            .join(" "),
        _ => String::new(),
    }
}

fn search_place(root: &Path, place: &str, files: &[PathBuf], matcher: &Matcher) -> Vec<Hit> {
    let mut hits = Vec::new();
    if place == "현장" {
        let card_dir = root.join("docs").join("현장카드");
        if card_dir.exists() {
            if let Ok(rd) = fs::read_dir(&card_dir) {
                let mut names: Vec<String> = rd
                    .flatten()
                    .filter_map(|e| {
                        let s = e.file_name().to_string_lossy().into_owned();
                        (s.ends_with(".json") && s != "후보.json").then_some(s)
                    })
                    .collect();
                names.sort_by(|a, b| js_cmp(a, b));
                for f in names {
                    let p = card_dir.join(&f);
                    let Some(raw) = read_lf(&p) else { continue };
                    let trimmed = raw.strip_prefix('\u{feff}').unwrap_or(&raw);
                    let Ok(j) = serde_json::from_str::<Value>(trimmed) else {
                        continue;
                    };
                    let Some(cards) = j.get("카드").and_then(Value::as_array) else {
                        continue;
                    };
                    let rel = relative_path_str(root, &p).unwrap_or_else(|| f.clone());
                    for c in cards {
                        let Some(obj) = c.as_object() else { continue };
                        if obj.get("상태").and_then(Value::as_str) != Some("활성") {
                            continue;
                        }
                        let combined = format!(
                            "{} {} {} {} {}",
                            json_field_or_empty(obj.get("id")),
                            json_array_join_space(obj.get("단계")),
                            json_array_join_space(obj.get("도구")),
                            json_field_or_empty(obj.get("제목")),
                            json_field_or_empty(obj.get("행동"))
                        );
                        if matcher.matches(&combined) {
                            hits.push(Hit {
                                file: rel.clone(),
                                line: Some(1),
                                kind: None,
                                summary: format!(
                                    "[{}] {} → {}",
                                    json_tpl(obj.get("id")),
                                    json_tpl(obj.get("제목")),
                                    json_tpl(obj.get("행동"))
                                ),
                            });
                        }
                    }
                }
            }
        }
    }

    for p in files {
        let Some(content) = read_utf8_raw(p) else { continue };
        let rel = relative_path_str(root, p).unwrap_or_else(|| p.to_string_lossy().into_owned());
        if place == "현장" {
            let mut heading: Option<(usize, &str)> = None;
            let mut group_idx: HashMap<usize, usize> = HashMap::new();
            let mut groups: Vec<(usize, String, usize)> = Vec::new();
            for (i, l) in split_crlf_lines(&content).enumerate() {
                if l.starts_with("## ") || l.starts_with("### ") {
                    heading = Some((i + 1, l));
                }
                if trim_js(l).is_empty() || !matcher.matches(l) {
                    continue;
                }
                let (slot_line, slot_text) = heading.unwrap_or((i + 1, l));
                if let Some(&idx) = group_idx.get(&slot_line) {
                    groups[idx].2 += 1;
                } else {
                    group_idx.insert(slot_line, groups.len());
                    groups.push((slot_line, slot_text.to_owned(), 1));
                }
            }
            for (line_no, title, count) in groups {
                let summary = if count > 1 {
                    format!("{title} ({count}줄)")
                } else {
                    title
                };
                hits.push(Hit {
                    file: rel.clone(),
                    line: Some(line_no),
                    kind: None,
                    summary,
                });
            }
            continue;
        }

        for (i, l) in split_crlf_lines(&content).enumerate() {
            let trimmed = trim_js(l);
            if trimmed.is_empty() || is_table_sep(trimmed) || !matcher.matches(l) {
                continue;
            }
            let summary = if place == "결정" && is_decision_date_row(l) {
                let cells = split_cells(l);
                format!(
                    "{} {} {}",
                    cells.first().copied().unwrap_or(""),
                    cells.get(1).copied().unwrap_or(""),
                    cells.get(2).copied().unwrap_or("")
                )
            } else if place == "관문" && l.starts_with('|') {
                let cells = split_cells(l);
                cells.into_iter().take(2).collect::<Vec<_>>().join(" — ")
            } else {
                l.to_owned()
            };
            hits.push(Hit {
                file: rel.clone(),
                line: Some(i + 1),
                kind: None,
                summary,
            });
        }
    }
    hits
}

pub struct SearchOutcome {
    pub results: Vec<(String, Vec<Hit>)>,
    pub check: MemoCheck,
}

pub fn run_search(root: &Path, words: &[String], or_mode: bool, selected_places: &[String]) -> SearchOutcome {
    let matcher = Matcher::new(words, or_mode);
    let files = discover_files(root);
    let want = |name: &str| selected_places.iter().any(|p| p == name);
    let want_dec = want("결정");
    let want_trk = want("트랙");
    let want_gate = want("관문");
    let want_field = want("현장");
    let want_memo = want("메모");

    let (dec_hits, trk_hits, gate_hits, field_hits, memo_res) = thread::scope(|s| {
        let h_dec = want_dec.then(|| s.spawn(|| search_place(root, "결정", &files.decisions, &matcher)));
        let h_trk = want_trk.then(|| s.spawn(|| search_place(root, "트랙", &files.tracks, &matcher)));
        let h_gate = want_gate.then(|| s.spawn(|| search_place(root, "관문", &files.gates, &matcher)));
        let h_field = want_field.then(|| s.spawn(|| search_place(root, "현장", &files.field_notes, &matcher)));
        let h_memo = want_memo.then(|| {
            s.spawn(|| {
                let check = check_memo(root);
                let hits = search_memo(&check, &matcher);
                (check, hits)
            })
        });
        (
            h_dec.map(|h| h.join().unwrap_or_default()),
            h_trk.map(|h| h.join().unwrap_or_default()),
            h_gate.map(|h| h.join().unwrap_or_default()),
            h_field.map(|h| h.join().unwrap_or_default()),
            h_memo.map(|h| h.join().unwrap_or_else(|_| (MemoCheck::empty(), Vec::new()))),
        )
    });

    let mut results = Vec::new();
    if let Some(v) = dec_hits {
        results.push(("결정".to_owned(), v));
    }
    if let Some(v) = trk_hits {
        results.push(("트랙".to_owned(), v));
    }
    if let Some(v) = gate_hits {
        results.push(("관문".to_owned(), v));
    }
    if let Some(v) = field_hits {
        results.push(("현장".to_owned(), v));
    }
    let check = if let Some((c, v)) = memo_res {
        results.push(("메모".to_owned(), v));
        c
    } else {
        MemoCheck::empty()
    };
    SearchOutcome { results, check }
}

/// `tools/기록찾기.js`의 `몫나누기(수들, 한도)`와 100% 동일.
pub fn split_quota(counts: &[usize], limit: usize) -> Vec<usize> {
    let mut quotas = vec![0usize; counts.len()];
    let mut remaining = limit;
    let mut open: Vec<usize> = counts
        .iter()
        .enumerate()
        .filter_map(|(i, &n)| (n > 0).then_some(i))
        .collect();
    while !open.is_empty() && remaining > 0 {
        let share = (remaining / open.len()).max(1);
        let mut next = Vec::new();
        for &i in &open {
            let give = share.min(counts[i] - quotas[i]).min(remaining);
            quotas[i] += give;
            remaining -= give;
            if quotas[i] < counts[i] {
                next.push(i);
            }
        }
        open = next;
    }
    quotas
}

fn place_title(name: &str) -> &'static str {
    match name {
        "결정" => "결정 표와 보관",
        "트랙" => "트랙과 보관",
        "관문" => "관문 · 자동화 한 장",
        "현장" => "현장 노트",
        "메모" => "Claude 메모",
        _ => "",
    }
}

pub fn render_screen(words: &[String], outcome: &SearchOutcome, or_mode: bool, show_all: bool) -> String {
    let counts: Vec<usize> = outcome.results.iter().map(|(_, list)| list.len()).collect();
    let total: usize = counts.iter().sum();
    let quotas = if show_all {
        counts.clone()
    } else {
        split_quota(&counts, OUTPUT_LIMIT / (LINE_WIDTH + 12))
    };

    let joined_words = words.join(if or_mode { "」 또는 「" } else { "」 「" });
    let header_counts: Vec<String> = outcome
        .results
        .iter()
        .enumerate()
        .map(|(i, (name, _))| format!("{name} {}", counts[i]))
        .collect();
    let mut lines = vec![format!("「{joined_words}」 — {}", header_counts.join(" · "))];

    let mut hidden = 0usize;
    for (i, (name, list)) in outcome.results.iter().enumerate() {
        if counts[i] == 0 {
            continue;
        }
        let suffix = if name == "메모" {
            format!(" — {}", outcome.check.dir)
        } else {
            String::new()
        };
        lines.push(String::new());
        lines.push(format!("■ {} {}줄{suffix}", place_title(name), counts[i]));
        let mut prev_file: Option<&str> = None;
        for hit in list.iter().take(quotas[i]) {
            if name == "메모" {
                let file_u16 = hit.file.encode_utf16().count();
                lines.push(format!(
                    "  {}  {}",
                    hit.file,
                    shorten(&hit.summary, LINE_WIDTH.saturating_sub(file_u16))
                ));
                continue;
            }
            if prev_file != Some(hit.file.as_str()) {
                lines.push(hit.file.clone());
                prev_file = Some(&hit.file);
            }
            let ln = hit.line.unwrap_or(0);
            lines.push(format!("{ln:>6}  {}", shorten(&hit.summary, LINE_WIDTH)));
        }
        if quotas[i] < counts[i] {
            let more = counts[i] - quotas[i];
            lines.push(format!("        … {more}줄 더 있다"));
            hidden += more;
        }
    }

    lines.push(String::new());
    if total == 0 {
        lines.push("찾은 줄이 없다. 낱말을 줄이거나 다른 말(기능, 편, 도구 이름)로 다시 찾는다.".to_owned());
    } else {
        lines.push("줄 전체 보기: node tools/기록찾기.js --줄 <파일>:<줄번호> [더…]".to_owned());
    }
    if hidden > 0 {
        lines.push(format!(
            "다 보이지 못한 줄이 {hidden}줄 있다. 낱말을 더해 좁히거나 --곳으로 고른다. 그대로 다 보려면 --모두."
        ));
    }
    for msg in &outcome.check.problems {
        lines.push(format!("⚠ {msg} (node tools/기록찾기.js --메모점검)"));
    }
    lines.join("\n")
}

pub fn render_json(words: &[String], outcome: &SearchOutcome) -> String {
    struct OrderedResults<'a>(&'a [(String, Vec<Hit>)]);
    impl<'a> Serialize for OrderedResults<'a> {
        fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
            use serde::ser::SerializeMap;
            let mut map = serializer.serialize_map(Some(self.0.len()))?;
            for (k, v) in self.0 {
                map.serialize_entry(k, v)?;
            }
            map.end()
        }
    }
    #[derive(Serialize)]
    struct MemoSummary<'a> {
        #[serde(rename = "문제")]
        problems: &'a [String],
        #[serde(rename = "알림")]
        notices: &'a [String],
    }
    #[derive(Serialize)]
    struct SearchJson<'a> {
        #[serde(rename = "낱말")]
        words: &'a [String],
        #[serde(rename = "결과")]
        results: OrderedResults<'a>,
        #[serde(rename = "메모목록")]
        memo: MemoSummary<'a>,
    }
    let payload = SearchJson {
        words,
        results: OrderedResults(&outcome.results),
        memo: MemoSummary {
            problems: &outcome.check.problems,
            notices: &outcome.check.notices,
        },
    };
    serde_json::to_string_pretty(&payload).expect("valid json")
}

/// `tools/기록찾기.js`의 `줄보기(자리들)`와 100% 동일.
pub fn show_lines(root: &Path, specs: &[String]) -> String {
    let mut out = Vec::new();
    let mut cache: HashMap<PathBuf, Vec<String>> = HashMap::new();
    for spec in specs {
        let Some(cap) = LINE_SPEC_RE.captures(spec) else {
            out.push(format!("✗ {spec} — <파일>:<줄번호> 꼴로 적는다"));
            continue;
        };
        let file_arg = &cap[1];
        let line_num_str = &cap[2];
        let resolved = resolve_path(root, Path::new(file_arg));
        let rel = relative_path_str(root, &resolved);
        let outside = rel.as_deref().is_none_or(|r| r.starts_with(".."));
        if outside || !resolved.exists() {
            out.push(format!("✗ {file_arg} — 이 저장소에 없는 파일이다"));
            continue;
        }
        let lines = cache.entry(resolved.clone()).or_insert_with(|| {
            read_lf(&resolved)
                .unwrap_or_default()
                .split('\n')
                .map(str::to_owned)
                .collect()
        });
        let idx = line_num_str.parse::<usize>().ok().and_then(|n| n.checked_sub(1));
        let content = idx.and_then(|i| lines.get(i)).map(String::as_str);
        out.push(format!("── {file_arg}:{line_num_str}"));
        out.push(content.unwrap_or("(그 줄이 없다)").to_owned());
        out.push(String::new());
    }
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matcher_handles_korean_ascii_unicode_and_or_mode() {
        let m_and = Matcher::new(&["드라마".into(), "자막".into()], false);
        assert!(m_and.matches("2026 드라마 자막 규칙"));
        assert!(!m_and.matches("2026 드라마 목소리"));

        let m_or = Matcher::new(&["드라마".into(), "자막".into()], true);
        assert!(m_or.matches("2026 드라마 목소리"));
        assert!(!m_or.matches("2026 영화"));

        let m_ci = Matcher::new(&["SYNK".into()], false);
        assert!(m_ci.matches("synk appsscript"));
        assert!(m_ci.matches("synK")); // Kelvin U+212A lowercases to 'k'
    }

    #[test]
    fn split_quota_allocates_small_places_first_and_gives_remainder_to_large() {
        assert_eq!(split_quota(&[600, 1, 0, 0, 0], 148), vec![147, 1, 0, 0, 0]);
        assert_eq!(split_quota(&[10, 10, 10], 30), vec![10, 10, 10]);
        assert_eq!(split_quota(&[100, 100, 2], 20), vec![9, 9, 2]);
    }
}
