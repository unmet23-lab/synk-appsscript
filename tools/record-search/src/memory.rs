//! 공용 작업본(.git 파일 해석), Claude 메모 폴더 점검(`--메모점검`) 및 메모 검색.
use crate::search::{read_lf, Hit, Matcher};
use crate::table::{format_commas, trim_js};
use regex::Regex;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;

pub const MEMO_LINE_LIMIT: usize = 200;
pub const MEMO_CHAR_LIMIT: usize = 25_000;
pub const MEMO_LINE_WARN: usize = 180;
pub const MEMO_CHAR_WARN: usize = 22_000;

const JS_SPACE: &str =
    r"\x09-\x0d\x20\xa0\u{1680}\u{2000}-\u{200a}\u{2028}\u{2029}\u{202f}\u{205f}\u{3000}\u{feff}";

static BACKTICK_SPAN_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"`([^`\n]+)`").expect("valid backtick regex"));
static FULL_PATH_HEAD_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:tools|docs|tests|experiences|desktop|packages|\.claude)/").expect("head re")
});
static FILE_EXT_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\.[A-Za-z0-9]{1,5}$").expect("ext re"));
static INNER_PATH_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r#"(?:^|[{JS_SPACE}])((?:tools|docs|tests|experiences|desktop|packages|\.claude)/[^{JS_SPACE}'"<> *\u{{2026}}{{}}$\,)(·]+)([^\r\n\u{{2028}}\u{{2029}}]?)"#
    ))
    .expect("inner path re")
});
static LINE_RANGE_SUFFIX_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r":\d+(?:[-~]\d+)?$").expect("line range re"));
static FENCE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"^[{JS_SPACE}]*(`{{3,}}|~{{3,}})")).expect("fence re"));
static BULLET_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"^[{JS_SPACE}]*[-*][{JS_SPACE}]+")).expect("bullet re"));
static MD_LINK_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\[([^\]]+)\]\((?:\./)?([^/\\:#?()]+?\.md)\)").expect("md link re")
});
static H1_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"(?m)^#[{JS_SPACE}]+([^\r\n]+)$")).expect("h1 re"));
static INDEX_TITLE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)목차|색인|\bindex\b").expect("index title re"));

pub fn normalize_lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push(comp);
                }
            }
            other => out.push(other),
        }
    }
    out
}

pub fn resolve_path(base: &Path, target: &Path) -> PathBuf {
    #[cfg(windows)]
    let target_buf = PathBuf::from(target.to_string_lossy().replace('/', "\\"));
    #[cfg(not(windows))]
    let target_buf = target.to_path_buf();

    let joined = if target_buf.is_absolute() {
        target_buf
    } else {
        base.join(target_buf)
    };
    normalize_lexical(&joined)
}

/// `tools/lib/공용작업본.js`의 `공용작업본(뿌리)`와 100% 동일.
pub fn common_worktree(root: &Path) -> PathBuf {
    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let start = resolve_path(&cwd, root);
    let dot_git = start.join(".git");
    let Ok(meta) = fs::metadata(&dot_git) else {
        return start;
    };
    if meta.is_dir() {
        return start;
    }
    let Ok(text) = fs::read_to_string(&dot_git) else {
        return start;
    };
    let Some(gitdir) = text
        .lines()
        .find_map(|l| l.strip_prefix("gitdir:").map(|s| s.trim()))
        .filter(|s| !s.is_empty())
    else {
        return start;
    };
    let work_gitdir = resolve_path(&start, Path::new(gitdir));
    let common = fs::read_to_string(work_gitdir.join("commondir"))
        .ok()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .map(|rel| resolve_path(&work_gitdir, Path::new(&rel)))
        .unwrap_or(work_gitdir);
    let is_dot_git = common
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case(".git"));
    if is_dot_git {
        if let Some(main) = common.parent() {
            if main.exists() {
                return main.to_path_buf();
            }
        }
    }
    start
}

fn home_dir() -> PathBuf {
    #[cfg(windows)]
    if let Ok(p) = env::var("USERPROFILE") {
        if !p.is_empty() {
            return PathBuf::from(p);
        }
    }
    if let Ok(p) = env::var("HOME") {
        if !p.is_empty() {
            return PathBuf::from(p);
        }
    }
    PathBuf::from(".")
}

pub fn memo_dir(root: &Path) -> PathBuf {
    if let Ok(v) = env::var("SYNK_MEMORY_DIR") {
        if !v.is_empty() {
            return PathBuf::from(v);
        }
    }
    let common = common_worktree(root);
    let common_str = common.to_string_lossy();
    let slug: String = common_str
        .encode_utf16()
        .map(|u| {
            if u < 128 && (u as u8).is_ascii_alphanumeric() {
                u as u8 as char
            } else {
                '-'
            }
        })
        .collect();
    home_dir()
        .join(".claude")
        .join("projects")
        .join(slug)
        .join("memory")
}

fn has_placeholder(s: &str) -> bool {
    s.contains(['<', '>', '*', '…', '{', '}', '$'])
}

/// `tools/기록찾기.js`의 `저장소길들(글)`과 100% 동일.
pub fn repo_paths_in_memo(text: &str) -> Vec<String> {
    if !text.as_bytes().contains(&b'`') {
        return Vec::new();
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for cap in BACKTICK_SPAN_RE.captures_iter(text) {
        let m = cap.get(0).unwrap();
        let after = &text[m.end()..];
        let mut units = 0usize;
        let mut cut = after.len();
        for (idx, ch) in after.char_indices() {
            let u = ch.len_utf16();
            if units >= 24 {
                cut = idx;
                break;
            }
            units += u;
        }
        let window = &after[..cut];
        if window.contains("없다") || window.contains("지웠다") {
            continue;
        }
        let inner = trim_js(&cap[1]);
        if FULL_PATH_HEAD_RE.is_match(inner)
            && !has_placeholder(inner)
            && FILE_EXT_RE.is_match(inner)
            && inner.contains(' ')
        {
            if seen.insert(inner.to_owned()) {
                out.push(inner.to_owned());
            }
            continue;
        }
        for k in INNER_PATH_RE.captures_iter(inner) {
            let next_ch = k.get(2).map_or("", |m| m.as_str());
            if has_placeholder(next_ch) {
                continue;
            }
            let raw = &k[1];
            let no_hash = raw.split('#').next().unwrap_or(raw);
            let no_line = LINE_RANGE_SUFFIX_RE.replace(no_hash, "");
            let cleaned = no_line.trim_end_matches(['.', ':', ';']);
            if !cleaned.is_empty() && seen.insert(cleaned.to_owned()) {
                out.push(cleaned.to_owned());
            }
        }
    }
    out
}

/// JS `줄.replace(/(`+).*?\1/g, s => ' '.repeat(s.length))`의 바이트 오프셋 보존 구현.
fn mask_inline_code_bytes(line: &str) -> String {
    let mut buf = line.as_bytes().to_vec();
    let n = buf.len();
    let mut i = 0;
    while i < n {
        if buf[i] != b'`' {
            i += 1;
            continue;
        }
        let mut k = 0;
        while i + k < n && buf[i + k] == b'`' {
            k += 1;
        }
        let mut matched_end = None;
        for len in (1..=k).rev() {
            let search_from = i + len;
            if search_from + len > n {
                continue;
            }
            let mut pos = search_from;
            while pos + len <= n {
                if buf[pos..pos + len].iter().all(|&b| b == b'`') {
                    matched_end = Some(pos + len);
                    break;
                }
                pos += 1;
            }
            if matched_end.is_some() {
                break;
            }
        }
        if let Some(end) = matched_end {
            for b in &mut buf[i..end] {
                *b = b' ';
            }
            i = end;
        } else {
            i += 1;
        }
    }
    String::from_utf8(buf).expect("ASCII space masking preserves UTF-8")
}

#[derive(Debug, Clone, Serialize)]
pub struct MemoLink {
    #[serde(rename = "제목")]
    pub title: String,
    #[serde(rename = "파일")]
    pub file: String,
    #[serde(rename = "뒤")]
    pub tail: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MemoEntry {
    #[serde(rename = "제목")]
    pub title: String,
    #[serde(rename = "파일")]
    pub file: String,
    #[serde(rename = "뒤")]
    pub tail: String,
    #[serde(rename = "구분")]
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MissingPath {
    #[serde(rename = "메모")]
    pub memo: String,
    #[serde(rename = "길")]
    pub path: String,
}

pub struct MemoCheck {
    pub exists: bool,
    pub dir: String,
    pub lines: usize,
    pub chars: usize,
    pub bytes: usize,
    pub entries: Vec<MemoEntry>,
    pub indexes: Vec<String>,
    pub file_count: usize,
    pub unlisted: Vec<String>,
    pub missing_files: Vec<String>,
    pub missing_paths: Vec<MissingPath>,
    pub bodies: HashMap<String, String>,
    pub problems: Vec<String>,
    pub notices: Vec<String>,
}

impl MemoCheck {
    pub fn empty() -> Self {
        Self {
            exists: false,
            dir: String::new(),
            lines: 0,
            chars: 0,
            bytes: 0,
            entries: Vec::new(),
            indexes: Vec::new(),
            file_count: 0,
            unlisted: Vec::new(),
            missing_files: Vec::new(),
            missing_paths: Vec::new(),
            bodies: HashMap::new(),
            problems: Vec::new(),
            notices: Vec::new(),
        }
    }

    pub fn to_json_pretty(&self) -> String {
        if !self.exists {
            #[derive(Serialize)]
            struct Absent<'a> {
                #[serde(rename = "있음")]
                exists: bool,
                #[serde(rename = "폴더")]
                dir: &'a str,
                #[serde(rename = "문제")]
                problems: &'a [String],
                #[serde(rename = "알림")]
                notices: &'a [String],
            }
            return serde_json::to_string_pretty(&Absent {
                exists: false,
                dir: &self.dir,
                problems: &self.problems,
                notices: &self.notices,
            })
            .expect("valid json");
        }
        #[derive(Serialize)]
        struct Present<'a> {
            #[serde(rename = "있음")]
            exists: bool,
            #[serde(rename = "폴더")]
            dir: &'a str,
            #[serde(rename = "줄")]
            lines: usize,
            #[serde(rename = "글자")]
            chars: usize,
            #[serde(rename = "바이트")]
            bytes: usize,
            #[serde(rename = "항목")]
            entries: &'a [MemoEntry],
            #[serde(rename = "목차")]
            indexes: &'a [String],
            #[serde(rename = "파일수")]
            file_count: usize,
            #[serde(rename = "목록에없음")]
            unlisted: &'a [String],
            #[serde(rename = "파일없음")]
            missing_files: &'a [String],
            #[serde(rename = "없는길")]
            missing_paths: &'a [MissingPath],
            #[serde(rename = "문제")]
            problems: &'a [String],
            #[serde(rename = "알림")]
            notices: &'a [String],
        }
        serde_json::to_string_pretty(&Present {
            exists: true,
            dir: &self.dir,
            lines: self.lines,
            chars: self.chars,
            bytes: self.bytes,
            entries: &self.entries,
            indexes: &self.indexes,
            file_count: self.file_count,
            unlisted: &self.unlisted,
            missing_files: &self.missing_files,
            missing_paths: &self.missing_paths,
            problems: &self.problems,
            notices: &self.notices,
        })
        .expect("valid json")
    }
}

pub fn index_links(text: &str) -> Vec<MemoLink> {
    let mut items = Vec::new();
    let mut code_fence = String::new();
    for line in text.split('\n') {
        if let Some(cap) = FENCE_RE.captures(line) {
            let fence = &cap[1];
            if code_fence.is_empty()
                || (fence.as_bytes()[0] == code_fence.as_bytes()[0]
                    && fence.len() >= code_fence.len())
            {
                if code_fence.is_empty() {
                    code_fence = fence.to_owned();
                } else {
                    code_fence.clear();
                }
                continue;
            }
        }
        if !code_fence.is_empty() || !BULLET_RE.is_match(line) {
            continue;
        }
        let masked = mask_inline_code_bytes(line);
        for cap in MD_LINK_RE.captures_iter(&masked) {
            let full = cap.get(0).unwrap();
            let file = &cap[2];
            if file != "MEMORY.md" {
                items.push(MemoLink {
                    title: cap[1].to_owned(),
                    file: file.to_owned(),
                    tail: line[full.end()..].to_owned(),
                });
            }
        }
    }
    items
}

pub fn check_memo(root: &Path) -> MemoCheck {
    let dir_path = memo_dir(root);
    let dir_str = dir_path.to_string_lossy().into_owned();
    let index_path = dir_path.join("MEMORY.md");
    if !index_path.exists() {
        return MemoCheck {
            exists: false,
            dir: dir_str,
            ..MemoCheck::empty()
        };
    }
    let text = read_lf(&index_path).unwrap_or_default();
    let lines = text.trim_end_matches('\n').split('\n').count();
    let chars = text.encode_utf16().count();
    let bytes = text.len();

    let mut existing_files = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir_path) {
        for entry in rd.flatten() {
            if !entry.file_type().map_or(false, |ft| ft.is_file()) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.ends_with(".md") && name != "MEMORY.md" {
                existing_files.push(name);
            }
        }
    }
    let common = common_worktree(root);
    let mut missing_paths = Vec::new();
    let mut bodies = HashMap::new();
    for f in &existing_files {
        let body = read_lf(&dir_path.join(f)).unwrap_or_default();
        for p in repo_paths_in_memo(&body) {
            if !root.join(&p).exists() && !common.join(&p).exists() {
                missing_paths.push(MissingPath {
                    memo: f.clone(),
                    path: p,
                });
            }
        }
        bodies.insert(f.clone(), body);
    }

    let mut index_set = HashSet::new();
    let mut index_order = Vec::new();
    let mut ref_pos: HashMap<String, usize> = HashMap::new();
    let mut refs: Vec<MemoEntry> = Vec::new();
    let entry_links = index_links(&text);

    for x in entry_links {
        let heading = bodies
            .get(&x.file)
            .and_then(|b| H1_RE.captures(b))
            .map(|c| c[1].to_owned())
            .unwrap_or_default();
        if INDEX_TITLE_RE.is_match(&x.title) && INDEX_TITLE_RE.is_match(&heading) {
            if index_set.insert(x.file.clone()) {
                index_order.push(x.file);
            }
        } else {
            let entry = MemoEntry {
                title: x.title,
                file: x.file.clone(),
                tail: x.tail,
                kind: "현재 목록".to_owned(),
            };
            if let Some(&idx) = ref_pos.get(&x.file) {
                refs[idx] = entry;
            } else {
                ref_pos.insert(x.file, refs.len());
                refs.push(entry);
            }
        }
    }
    for f in &index_order {
        if let Some(body) = bodies.get(f) {
            for x in index_links(body) {
                if !index_set.contains(&x.file) && !ref_pos.contains_key(&x.file) {
                    ref_pos.insert(x.file.clone(), refs.len());
                    refs.push(MemoEntry {
                        title: x.title,
                        file: x.file,
                        tail: x.tail,
                        kind: "자료용".to_owned(),
                    });
                }
            }
        }
    }

    let unlisted: Vec<String> = existing_files
        .iter()
        .filter(|f| !ref_pos.contains_key(f.as_str()) && !index_set.contains(f.as_str()))
        .cloned()
        .collect();
    let missing_files: Vec<String> = refs
        .iter()
        .map(|e| &e.file)
        .filter(|f| !bodies.contains_key(f.as_str()))
        .cloned()
        .collect();

    let mut problems = Vec::new();
    let mut notices = Vec::new();
    if lines > MEMO_LINE_LIMIT {
        problems.push(format!(
            "메모 목록이 {lines}줄이다. 하네스는 앞 {MEMO_LINE_LIMIT}줄만 싣는다 — 뒤 {}줄의 메모는 세션에 보이지 않는다",
            lines - MEMO_LINE_LIMIT
        ));
    } else if lines >= MEMO_LINE_WARN {
        notices.push(format!(
            "메모 목록이 {lines}줄이다(한도 {MEMO_LINE_LIMIT}줄). 겹치는 메모를 합치거나 빈 줄을 줄인다"
        ));
    }
    if chars > MEMO_CHAR_LIMIT {
        problems.push(format!(
            "메모 목록이 {}자다. 하네스는 앞 25KB만 싣는다 — 뒤쪽 메모는 세션에 보이지 않는다",
            format_commas(chars)
        ));
    } else if chars >= MEMO_CHAR_WARN {
        notices.push(format!(
            "메모 목록이 {}자다(한도 {}자)",
            format_commas(chars),
            format_commas(MEMO_CHAR_LIMIT)
        ));
    }
    if !missing_files.is_empty() {
        problems.push(format!(
            "목록이 가리키는 메모 파일이 없다: {}",
            missing_files.join(", ")
        ));
    }
    if !unlisted.is_empty() {
        problems.push(format!(
            "목록에 없는 메모 파일이 있다(세션이 이 메모를 모른다): {}",
            unlisted.join(", ")
        ));
    }
    if !missing_paths.is_empty() {
        let sample: Vec<String> = missing_paths
            .iter()
            .take(8)
            .map(|x| format!("{} → {}", x.memo, x.path))
            .collect();
        let more = if missing_paths.len() > 8 { " …" } else { "" };
        notices.push(format!(
            "메모가 가리키는 저장소 파일 {}개가 없다: {}{}",
            missing_paths.len(),
            sample.join(" · "),
            more
        ));
    }

    MemoCheck {
        exists: true,
        dir: dir_str,
        lines,
        chars,
        bytes,
        entries: refs,
        indexes: index_order,
        file_count: existing_files.len(),
        unlisted,
        missing_files,
        missing_paths,
        bodies,
        problems,
        notices,
    }
}

pub fn search_memo(check: &MemoCheck, matcher: &Matcher) -> Vec<Hit> {
    if !check.exists {
        return Vec::new();
    }
    let mut hits = Vec::new();
    for x in &check.entries {
        let body = check.bodies.get(&x.file).map(String::as_str).unwrap_or("");
        let combined = format!("{} {}\n{}", x.title, x.tail, body);
        if matcher.matches(&combined) {
            let prefix = if x.kind == "자료용" { "[자료용] " } else { "" };
            hits.push(Hit {
                file: x.file.clone(),
                line: None,
                kind: Some(x.kind.clone()),
                summary: format!("{prefix}{}{}", x.title, x.tail),
            });
        }
    }
    for f in &check.unlisted {
        let body = check.bodies.get(f).map(String::as_str).unwrap_or("");
        if matcher.matches(body) {
            hits.push(Hit {
                file: f.clone(),
                line: None,
                kind: None,
                summary: "(목록에 없는 메모 파일)".to_owned(),
            });
        }
    }
    hits
}

pub fn format_memo_check(check: &MemoCheck) -> String {
    if !check.exists {
        return format!(
            "메모 폴더가 없다 — {}\n(Claude 메모가 없는 곳에서는 볼 것이 없다.)",
            check.dir
        );
    }
    let mut lines = vec![
        format!("메모 목록 — {}", check.dir),
        format!(
            "  줄 {} / {} · 글자 {} / {} · 바이트 {}",
            check.lines,
            MEMO_LINE_LIMIT,
            format_commas(check.chars),
            format_commas(MEMO_CHAR_LIMIT),
            format_commas(check.bytes)
        ),
        format!(
            "  목록의 메모 {}개 · 메모 파일 {}개",
            check.entries.len(),
            check.file_count
        ),
    ];
    if !check.indexes.is_empty() {
        let direct = check
            .entries
            .iter()
            .filter(|x| x.kind == "현재 목록")
            .count();
        let ref_only = check.entries.iter().filter(|x| x.kind == "자료용").count();
        lines.push(format!(
            "  입구에서 직접 찾는 메모 {direct}개 · 자료용 메모 {ref_only}개 · 상세 목차 {}개",
            check.indexes.len()
        ));
    }
    for msg in &check.problems {
        lines.push(format!("✗ {msg}"));
    }
    for msg in &check.notices {
        lines.push(format!("· {msg}"));
    }
    if check.problems.is_empty() && check.notices.is_empty() {
        lines.push(
            "  걸린 것이 없다. 목록이 끝까지 실리고, 목록과 파일이 맞고, 메모가 가리키는 저장소 파일이 모두 있다."
                .to_owned(),
        );
    }
    lines.push(
        "  스킬과 늘 읽히는 문서가 가리키는 없는 파일, 물러난 낱말(tools/lib/물러난말.json)까지는 node tools/낡은곳.js 점검"
            .to_owned(),
    );
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repo_paths_filters_placeholders_other_repos_and_deleted_notes() {
        let sample = [
            "도구는 `tools/있는도구.js`와 `tools/없는도구.js`다.",
            "묶음은 `docs/마케팅/LAB_*/게시/`와 `tools/<이름>.js`에 있다.",
            "다른 저장소의 `SYNK-talk/tools/precommit.js`도 돈다.",
            "옛 콘티는 `docs/옛콘티.md`(지금 저장소에는 없다)다.",
            "띄어쓰기는 `docs/컴퓨터를 잃어버렸을 때.md`다.",
        ]
        .join("\n");
        assert_eq!(
            repo_paths_in_memo(&sample),
            vec![
                "tools/있는도구.js",
                "tools/없는도구.js",
                "docs/컴퓨터를 잃어버렸을 때.md"
            ]
        );
    }

    #[test]
    fn index_links_skips_code_fences_and_inline_code() {
        let md = [
            "# 입구",
            "- [현재 작업](current.md) — 설명",
            "- 표기 예 `[예시](lost.md)`",
            "~~~",
            "- [코드 예](hidden.md)",
            "~~~",
            "- [끝](./end.md)",
        ]
        .join("\n");
        let links = index_links(&md);
        assert_eq!(links.len(), 2);
        assert_eq!(links[0].file, "current.md");
        assert_eq!(links[0].tail, " — 설명");
        assert_eq!(links[1].file, "end.md");
    }
}
