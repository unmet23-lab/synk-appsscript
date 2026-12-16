//! Compare complete revisions when available. Scan the two sides of each hunk
//! independently for moved marks and for files without complete revisions.
use super::*;
use oxc_parser::{Kind, config::TokensParserConfig};
use regex::Regex;
use std::{collections::VecDeque, sync::LazyLock};

static MARKS: LazyLock<[Regex; 2]> = LazyLock::new(|| {
    [
        Regex::new(r"\.skip\s*\(|\{\s*skip\s*:\s*true(?-u:\b)").unwrap(),
        Regex::new(r"\.only\s*\(").unwrap(),
    ]
});
static ASSERT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?-u:\b)(?:assert\s*[.(]|expect\s*\()").unwrap());
static TEST: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:^|[^.a-zA-Z0-9_$])(?:test|it)(?:\.(?:skip|only|todo))?\s*\(").unwrap()
});
static DECL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:^|[^.a-zA-Z0-9_$])(?:test|it|describe|suite)(?:\.[a-zA-Z0-9_]+)?\s*\(\s*")
        .unwrap()
});
static EXT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\.[cm]?[jt]sx?$").unwrap());
const KINDS: [&str; 2] = ["skip_added", "only_added"];

#[derive(Default)]
struct Code {
    masked: String,
    titles: HashMap<usize, String>,
}

fn blank(bytes: &mut [u8]) {
    for b in bytes {
        if *b != b'\n' {
            *b = b' ';
        }
    }
}

fn scan(file: &str, text: &str, full_file: bool) -> Code {
    // Partial hunks may start or end inside any token. Oxc can pair unrelated
    // delimiters or stop before EOF, so use the same line boundaries as JS.
    if !full_file {
        return fragment(text, false);
    }
    let alloc = Allocator::default();
    let parsed = parser(&alloc, file, text, false)
        .with_config(TokensParserConfig)
        .parse();
    if parsed.panicked {
        // Zero-context hunks can start with a closing brace or end mid-call.
        return fragment(text, full_file);
    }
    let mut bytes = text.as_bytes().to_vec();
    let mut titles = HashMap::new();
    for comment in &parsed.program.comments {
        blank(&mut bytes[comment.span.start as usize..comment.span.end as usize]);
    }
    for token in &parsed.tokens {
        let a = token.start() as usize;
        let b = token.end() as usize;
        match token.kind() {
            Kind::Str | Kind::NoSubstitutionTemplate if b >= a + 2 && bytes[a] == bytes[b - 1] => {
                titles.insert(a, text[a + 1..b - 1].to_owned());
                blank(&mut bytes[a + 1..b - 1]);
            }
            Kind::Str | Kind::NoSubstitutionTemplate => return fragment(text, full_file),
            Kind::RegExp
            | Kind::TemplateHead
            | Kind::TemplateMiddle
            | Kind::TemplateTail
            | Kind::JSXText => blank(&mut bytes[a..b]),
            _ => {}
        }
    }
    Code {
        masked: String::from_utf8(bytes).unwrap(),
        titles,
    }
}

const REGEX_PREFIX: &[u8] = b"(,=:[!&|?{};>+-*";

fn allows_regex_after_word(word: &str) -> bool {
    matches!(
        word,
        "return" | "throw" | "case" | "yield" | "await" | "typeof"
    )
}

fn possible_opener(prefix: &str) -> bool {
    let prefix = prefix.trim_end();
    prefix.is_empty()
        || REGEX_PREFIX.contains(prefix.as_bytes().last().unwrap())
        || allows_regex_after_word(
            prefix
                .rsplit(|c: char| !c.is_ascii_alphanumeric() && c != '_' && c != '$')
                .next()
                .unwrap(),
        )
}

// A partial hunk may contain shell globs, regexes or half a template literal.
// Only extend a comment across lines if both delimiters are plausible.
fn block_end(text: &str, from: usize, full_file: bool, allowed: bool) -> usize {
    let rest = &text[from..];
    if full_file {
        return rest.find("*/").map_or(text.len(), |end| from + end + 2);
    }
    let mut lines = rest.split('\n');
    let head = lines.next().unwrap();
    if let Some(end) = head.find("*/") {
        return from + end + 2;
    }
    let fallback = from + head.len();
    if allowed {
        let mut pos = fallback + 1;
        for raw in lines {
            let line = raw.split_once("//").map_or(raw, |(s, _)| s);
            if let Some(end) = line.find("*/")
                && !line[..end].contains(['\'', '"', '`', '/'])
            {
                return pos + end + 2;
            }
            if line
                .match_indices("/*")
                .any(|(i, _)| possible_opener(&line[..i]))
            {
                break;
            }
            pos += raw.len() + 1;
        }
    }
    fallback
}

fn fragment(text: &str, full_file: bool) -> Code {
    let mut bytes = text.as_bytes().to_vec();
    let mut titles = HashMap::new();
    let mut i = 0;
    let mut regex_allowed = true;
    let mut line_start = 0;
    while i < bytes.len() {
        let start = i;
        let ch = bytes[i];
        i += 1;
        match ch {
            b'\n' => {
                line_start = i;
                regex_allowed = true;
            }
            b'*' if !full_file && bytes.get(i) == Some(&b'/') => {
                i += 1;
                blank(&mut bytes[line_start..i]);
                regex_allowed = true;
            }
            b'*' if !full_file && text[line_start..start].trim().is_empty() => {
                while i < bytes.len() && bytes[i] != b'\n' && bytes.get(i..i + 2) != Some(b"*/") {
                    i += 1;
                }
                blank(&mut bytes[start..i]);
            }
            b'/' if bytes.get(i) == Some(&b'/') => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
                blank(&mut bytes[start..i]);
            }
            b'/' if bytes.get(i) == Some(&b'*') => {
                let allowed = regex_allowed || text[line_start..start].trim().is_empty();
                i = block_end(text, i + 1, full_file, allowed);
                if let Some(nl) = text[start..i].rfind('\n') {
                    line_start = start + nl + 1;
                    regex_allowed = true;
                }
                blank(&mut bytes[start..i]);
            }
            b'\'' | b'"' | b'`' => {
                while i < bytes.len()
                    && bytes[i] != ch
                    && (full_file && ch == b'`' || bytes[i] != b'\n')
                {
                    if bytes[i] == b'\\'
                        && i + 1 < bytes.len()
                        && (full_file || bytes[i + 1] != b'\n')
                    {
                        i += 1;
                    }
                    i += 1;
                }
                blank(&mut bytes[start + 1..i]);
                if bytes.get(i) == Some(&ch) {
                    titles.insert(start, text[start + 1..i].to_owned());
                    i += 1;
                }
                regex_allowed = false;
            }
            b'/' if regex_allowed => {
                let mut class = false;
                let mut j = i;
                while j < bytes.len() && bytes[j] != b'\n' {
                    match bytes[j] {
                        b'\\' if bytes.get(j + 1) != Some(&b'\n') => j += 1,
                        b'[' => class = true,
                        b']' => class = false,
                        b'/' if !class => {
                            i = j + 1;
                            blank(&mut bytes[start..i]);
                            break;
                        }
                        _ => {}
                    }
                    j += 1;
                }
                regex_allowed = false;
            }
            b'a'..=b'z' | b'A'..=b'Z' | b'_' | b'$' => {
                while i < bytes.len()
                    && (bytes[i].is_ascii_alphanumeric() || matches!(bytes[i], b'_' | b'$'))
                {
                    i += 1;
                }
                regex_allowed = allows_regex_after_word(&text[start..i]);
            }
            c if c.is_ascii_whitespace() => {}
            _ => regex_allowed = REGEX_PREFIX.contains(&ch),
        }
    }
    Code {
        masked: String::from_utf8(bytes).unwrap(),
        titles,
    }
}

#[derive(Default)]
struct Declaration {
    title: Option<String>,
    marks: [Option<String>; 2],
    exposed: bool,
}
type Pair = [Vec<Declaration>; 2];

fn detail(line: &str) -> String {
    String::from_utf16_lossy(&line.trim().encode_utf16().take(200).collect::<Vec<_>>())
}

fn mark(decl: &mut Declaration, part: &str, line: &str) {
    for (i, pattern) in MARKS.iter().enumerate() {
        if decl.marks[i].is_none() && pattern.is_match(part) {
            decl.marks[i] = Some(detail(line));
        }
    }
}

fn collect(
    decls: &mut Vec<Declaration>,
    code: &str,
    line: &str,
    titles: &HashMap<usize, String>,
    offset: usize,
    changed: bool,
    exposed: bool,
) {
    let mut matches = DECL.find_iter(code).peekable();
    let lead = &code[..matches.peek().map_or(code.len(), |m| m.start())];
    if changed && MARKS.iter().any(|p| p.is_match(lead)) {
        if decls.is_empty() {
            decls.push(Declaration::default());
        }
        let decl = decls.last_mut().unwrap();
        decl.exposed |= exposed;
        mark(decl, lead, line);
    }
    while let Some(m) = matches.next() {
        let mut decl = Declaration {
            title: titles.get(&(offset + m.end())).cloned(),
            exposed,
            ..Default::default()
        };
        let end = matches.peek().map_or(code.len(), |m| m.start());
        if changed {
            mark(&mut decl, &code[m.start()..end], line);
        }
        decls.push(decl);
    }
}

#[derive(Default)]
struct Counts {
    assertions: usize,
    tests: usize,
    marks: [usize; 2],
    lines: [Vec<String>; 2],
}

impl Counts {
    // Only tokens exposed on this side contribute to an unchanged context line.
    fn add(&mut self, line: &str, code: &str, other: &str) -> bool {
        if code == other {
            return false;
        }
        let delta = |re: &Regex| {
            re.find_iter(code)
                .count()
                .saturating_sub(re.find_iter(other).count())
        };
        self.assertions += delta(&ASSERT);
        self.tests += delta(&TEST);
        let mut marked = false;
        for (k, re) in MARKS.iter().enumerate() {
            let n = delta(re);
            if n > 0 {
                self.marks[k] += n;
                // Two marks on one line can have the same 200-character detail.
                self.lines[k].extend(std::iter::repeat_n(detail(line), n));
                marked = true;
            }
        }
        marked
    }

    fn full(file: &str, text: &str) -> Self {
        let scanned = scan(file, text, true);
        let mut counts = Self::default();
        for (line, code) in text.lines().zip(scanned.masked.lines()) {
            counts.add(line, code, "");
        }
        counts
    }
}

type HunkLine<'a> = (bool, &'a str);

fn hunk_code(file: &str, lines: &[HunkLine<'_>], full_file: bool) -> Code {
    let text = lines
        .iter()
        .map(|(_, line)| *line)
        .collect::<Vec<_>>()
        .join("\n");
    scan(file, &text, full_file)
}

fn count_side(
    lines: &[HunkLine<'_>],
    scanned: &Code,
    other_lines: &[HunkLine<'_>],
    other: &Code,
    counts: &mut Counts,
) -> Vec<Declaration> {
    let mut context = other_lines
        .iter()
        .zip(other.masked.split('\n'))
        .filter_map(|((changed, _), code)| (!changed).then_some(code));
    let mut decls = Vec::new();
    let mut offset = 0;
    for ((changed, line), code) in lines.iter().zip(scanned.masked.split('\n')) {
        let opposite = if *changed {
            ""
        } else {
            context.next().unwrap()
        };
        let marked = counts.add(line, code, opposite);
        collect(
            &mut decls,
            code,
            line,
            &scanned.titles,
            offset,
            *changed || marked,
            !changed && marked,
        );
        offset += line.len() + 1;
    }
    decls
}

fn moved_marks(hunks: &[Pair], k: usize) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = Vec::new();
    let mut plain = HashSet::new();
    for [removed, added] in hunks {
        let mut by_title = HashMap::<&str, VecDeque<usize>>::new();
        for (i, r) in removed.iter().enumerate() {
            if let Some(t) = &r.title {
                by_title.entry(t).or_default().push_back(i);
            }
        }
        let mut matched = vec![false; removed.len()];
        let mut new = Vec::new();
        for a in added {
            if let Some(i) = a
                .title
                .as_deref()
                .and_then(|s| by_title.get_mut(s))
                .and_then(VecDeque::pop_front)
            {
                matched[i] = true;
                if let Some(detail) = &a.marks[k]
                    && removed[i].marks[k].is_none()
                {
                    out.push(detail.clone());
                }
            } else {
                new.push(a);
            }
        }
        let old: Vec<_> = removed
            .iter()
            .zip(matched)
            .filter_map(|(r, m)| (!m).then_some(r))
            .collect();
        plain.extend(
            old.iter()
                .filter(|d| d.marks[k].is_none())
                .filter_map(|d| d.title.as_deref()),
        );
        rest.push((old, new));
    }
    for (old, new) in rest {
        let n = |xs: &[&Declaration]| xs.iter().filter(|d| d.marks[k].is_some()).count();
        let grew = n(&new) > n(&old) || old.len() - n(&old) > new.len() - n(&new);
        for (i, a) in new.iter().enumerate() {
            let changed = if old.len() == new.len() {
                old[i].marks[k].is_none()
            } else {
                grew
            };
            if let Some(detail) = &a.marks[k]
                && (a.exposed || changed || a.title.as_deref().is_some_and(|t| plain.contains(t)))
            {
                out.push(detail.clone());
            }
        }
    }
    out
}

#[derive(Default)]
struct Findings {
    rows: Vec<Value>,
    seen: HashSet<(String, &'static str, String)>,
}
impl Findings {
    fn push(&mut self, file: &str, kind: &'static str, detail: String) {
        if self.seen.insert((file.to_owned(), kind, detail.clone())) {
            self.rows
                .push(json!({"file":file,"kind":kind,"detail":detail}));
        }
    }
}

fn path(header: &str) -> Option<&str> {
    let s = header.trim();
    if s == "/dev/null" {
        return None;
    }
    let s = s
        .strip_prefix('"')
        .and_then(|v| v.strip_suffix('"'))
        .unwrap_or(s);
    Some(
        s.strip_prefix("a/")
            .or_else(|| s.strip_prefix("b/"))
            .unwrap_or(s),
    )
}

type Revisions<'a> = HashMap<&'a str, (&'a str, &'a str)>;

fn diff_file(part: &str, pairs: &mut Revisions<'_>, out: &mut Findings, d: Deadline) -> Result<()> {
    let mut lines = part.lines();
    let mut old = None;
    let new = loop {
        let Some(line) = lines.next() else {
            return Ok(());
        };
        if line.starts_with("@@") {
            return Ok(());
        }
        if let Some(p) = line.strip_prefix("--- ") {
            old = Some(path(p));
        }
        if let Some(p) = line.strip_prefix("+++ ")
            && old.is_some()
        {
            break path(p);
        }
    };
    let old = old.flatten();
    let Some(file) = new else {
        if let Some(name) = old
            && EXT.is_match(name)
        {
            out.push(name, "test_file_deleted", "기존 시험 파일 삭제".into());
        }
        return Ok(());
    };
    let mut removed = Counts::default();
    let mut added = Counts::default();
    let mut hunks = Vec::new();
    let mut before = Vec::new();
    let mut after = Vec::new();
    for line in lines.chain(std::iter::once("@@")) {
        if line.starts_with("@@") {
            d.check()?;
            if !(before.is_empty() && after.is_empty()) {
                let bc = hunk_code(file, &before, false);
                let ac = hunk_code(file, &after, old.is_none() && EXT.is_match(file));
                hunks.push([
                    count_side(&before, &bc, &after, &ac, &mut removed),
                    count_side(&after, &ac, &before, &bc, &mut added),
                ]);
                before.clear();
                after.clear();
            }
        } else if let Some(l) = line.strip_prefix('-') {
            before.push((true, l));
        } else if let Some(l) = line.strip_prefix('+') {
            after.push((true, l));
        } else if let Some(l) = line.strip_prefix(' ') {
            before.push((false, l));
            after.push((false, l));
        }
    }
    if let Some((before, after)) = pairs.remove(file) {
        removed = Counts::full(file, before);
        added = Counts::full(file, after);
    }
    report(file, old.is_some(), removed, added, &hunks, out);
    Ok(())
}

fn report(
    file: &str,
    existing: bool,
    removed: Counts,
    mut added: Counts,
    hunks: &[Pair],
    out: &mut Findings,
) {
    for (k, kind) in KINDS.iter().enumerate() {
        let changes = if added.marks[k] > removed.marks[k] {
            let mut old_lines = HashMap::new();
            for line in &removed.lines[k] {
                *old_lines.entry(line).or_insert(0usize) += 1;
            }
            let mut changes = std::mem::take(&mut added.lines[k]);
            changes.retain(|line| {
                if let Some(n) = old_lines.get_mut(line)
                    && *n > 0
                {
                    *n -= 1;
                    return false;
                }
                true
            });
            changes
        } else if added.marks[k] == 0 || added.marks[k] < removed.marks[k] {
            Vec::new()
        } else {
            // A zero-context hunk can be inside a pre-existing block comment.
            let visible: HashSet<_> = added.lines[k].iter().collect();
            moved_marks(hunks, k)
                .into_iter()
                .filter(|line| visible.contains(line))
                .collect()
        };
        for line in changes {
            out.push(file, kind, line);
        }
    }
    if existing {
        for (kind, label, a, b) in [
            (
                "assert_decreased",
                "단언",
                removed.assertions,
                added.assertions,
            ),
            ("test_case_removed", "시험 선언", removed.tests, added.tests),
        ] {
            if a > b {
                out.rows.push(json!({"file":file, "kind":kind,
                    "detail":format!("{label} {a}개 삭제 · {b}개 추가(순감소 {})",a-b)}));
            }
        }
    }
}

pub(super) fn check(p: &Value, d: Deadline) -> Result<Value> {
    let mut out = Findings::default();
    let mut pairs = Revisions::new();
    let mut names = Vec::new();
    if let Some(files) = p["pairs"].as_array() {
        for f in files {
            let name = f["rel"].as_str().ok_or(INVALID)?;
            let before = f["before"].as_str().ok_or(INVALID)?;
            let after = f["after"].as_str().ok_or(INVALID)?;
            pairs.insert(name, (before, after));
            names.push(name);
        }
    }
    let text = p["diffText"].as_str().unwrap_or("");
    let mut starts = text
        .match_indices("diff --git ")
        .map(|(i, _)| i)
        .filter(|&i| i == 0 || text.as_bytes()[i - 1] == b'\n')
        .peekable();
    while let Some(start) = starts.next() {
        d.check()?;
        let end = starts.peek().copied().unwrap_or(text.len());
        diff_file(&text[start..end], &mut pairs, &mut out, d)?;
    }
    // Truncating the patch must not discard complete revisions beyond its end.
    for name in names {
        if let Some((before, after)) = pairs.remove(name) {
            d.check()?;
            report(
                name,
                true,
                Counts::full(name, before),
                Counts::full(name, after),
                &[],
                &mut out,
            );
        }
    }
    if let Some(files) = p["newFiles"].as_array() {
        for f in files {
            d.check()?;
            let name = f["rel"].as_str().ok_or(INVALID)?;
            let src = f["text"].as_str().ok_or(INVALID)?;
            let scanned = scan(name, src, true);
            for (line, code) in src.lines().zip(scanned.masked.lines()) {
                for (k, re) in MARKS.iter().enumerate() {
                    if re.is_match(code) {
                        out.push(name, KINDS[k], detail(line));
                    }
                }
            }
        }
    }
    Ok(json!({"findings":out.rows}))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(diff: &str, src: &str) -> Value {
        let p = json!({"diffText":diff, "newFiles":[{"rel":"tests/new.ts","text":src}]});
        check(&p, Deadline::new(std::time::Instant::now(), 5000)).unwrap()["findings"].take()
    }

    #[test]
    fn literals_and_block_comments() {
        let src = r#"/* opening
test.only("no", fn)
*/
const s: string = `line
test.skip("no", fn)`;
const r = /["'/]test.skip(foo)/; it.only("yes",fn);
"#;
        let rows = run("", src);
        assert_eq!(rows.as_array().unwrap().len(), 1);
        assert_eq!(rows[0]["kind"], "only_added");
    }

    #[test]
    fn incomplete_header_is_not_a_deletion() {
        let part = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n";
        assert_eq!(run(part, ""), json!([]));
        let deleted = run(&format!("{part}+++ /dev/null\n"), "");
        assert_eq!(deleted[0]["kind"], "test_file_deleted");
        assert_eq!(run("", "const s = 'test.skip(끝"), json!([]));
    }

    #[test]
    fn hunk_context_and_delimiters() {
        let header = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@\n";
        for (body, expected) in [
            (
                "-test('a', { skip: true }, fn)\n+test('a', fn)\n test(\n   'b',\n+  { skip: true },\n   fn)",
                json!(["skip_added"]),
            ),
            (
                "-test('a', { skip: true }, fn)\n+test('a', fn)\n test('b', fn)\n it.only('c', fn)",
                json!([]),
            ),
            (
                "-done`);\n-  assert.equal(a, 1);\n-  assert.equal(b, 2);\n+done2`);",
                json!(["assert_decreased"]),
            ),
            ("  done`);\n+it.only('x', () => {})", json!(["only_added"])),
            ("+done`);\n+it.skip('x', fn)", json!(["skip_added"])),
            (
                "+const fixture = `\n+  rm -f \"$dir\"/*\n+`;\n+it.only('x', fn);\n+/** ok */",
                json!(["only_added"]),
            ),
            (
                "-  rm -f \"$dir\"/*\n-  assert.equal(a, 1);",
                json!(["assert_decreased"]),
            ),
            ("+/*\n+it.skip('x', fn);\n+/** ok */", json!(["skip_added"])),
            (
                "+const cmd = `\n+  ls build/*\n+`;\n+it.only('x', fn);\n+assert.match(out, /done.*/);",
                json!(["only_added"]),
            ),
            (
                "+const cmd = `\n+  ls build/*\n+`;\n+it.only('x', fn);\n+const pattern = '**/*.js';",
                json!(["only_added"]),
            ),
            (
                "+/*\n+it.only('x', fn);\n+assert.match(out, /done.*/);",
                json!(["only_added"]),
            ),
            (
                "+/*\n+it.only('x', fn);\n+const pattern = '**/*.js';",
                json!(["only_added"]),
            ),
            ("+/*\n+// glob: dist/*\n+it.only('x', fn)\n+*/", json!([])),
            ("+/*\n+// /*\n+it.only('x', fn)\n+*/", json!([])),
            (
                "+/*\n test('x', () => {\n   assert.equal(a, 1);\n });\n+*/",
                json!(["assert_decreased", "test_case_removed"]),
            ),
            (
                "-it.only('b', fn);\n+it('b', fn);\n@@\n-/*\n it.only('x', fn);\n-*/",
                json!(["only_added"]),
            ),
            (
                "-it.only('old', fn);\n-/*\n it.only('new', fn);\n-*/",
                json!(["only_added"]),
            ),
            (
                "-test('x', fn);\n-assert.ok(1);\n+/**\n+test('x', fn);\n+assert.ok(1);\n+**/",
                json!(["assert_decreased", "test_case_removed"]),
            ),
            (
                "+/*\n assert.ok(1);\n+*/ // TODO",
                json!(["assert_decreased"]),
            ),
            (
                "+const r = 1; /*\n it('x', fn);\n+*/",
                json!(["test_case_removed"]),
            ),
            (
                "  done`;\n+it.skip('x', fn);\n const next = `text",
                json!(["skip_added"]),
            ),
            (" 'text\\\n-assert.equal(a, 1)", json!(["assert_decreased"])),
            (
                "+ * 예: it.skip('x')\n+ 예: it.only('y') */\n+/* explicit\n+it.skip('z')\n+*/",
                json!([]),
            ),
            (
                "+ * 예: it.skip('x') */ it.only('y', fn)",
                json!(["only_added"]),
            ),
        ] {
            let rows = run(&format!("{header}{body}"), "");
            let kinds: Vec<_> = rows
                .as_array()
                .unwrap()
                .iter()
                .map(|r| &r["kind"])
                .collect();
            assert_eq!(json!(kinds), expected, "{body}");
        }
    }

    #[test]
    fn complete_revisions_cover_separate_hunks() {
        let name = "tests/a.js";
        let source = "test('x', () => {\n  assert.equal(a, 1);\n});";
        let marked = "it.only('x', fn);";
        let header = "diff --git a/tests/a.js b/tests/a.js\n--- a/tests/a.js\n+++ b/tests/a.js\n";
        let p = json!({"diffText":format!("{header}@@ -0,0 +1 @@\n+/*\n@@ -3,0 +5 @@\n+*/"),
        "pairs":[
            {"rel":name,"before":source,"after":format!("/*\n{source}\n*/")},
            {"rel":"tests/b.ts","before":format!("/*\n{marked}\n*/"),"after":marked}
        ]});
        let rows = check(&p, Deadline::new(std::time::Instant::now(), 5000)).unwrap();
        let findings = rows["findings"].as_array().unwrap();
        assert_eq!(findings.len(), 3);
        assert_eq!(findings[0]["kind"], "assert_decreased");
        assert_eq!(findings[1]["kind"], "test_case_removed");
        assert_eq!(findings[2]["kind"], "only_added");
        assert_eq!(findings[2]["detail"], marked);
    }

    #[test]
    fn moved_and_removed() {
        let diff = "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@\n-test.skip('a', fn);\n+test('a', fn);\n@@\n-test('b', fn); assert.ok(1);\n+test.skip('b', fn);\n";
        let rows = run(diff, "");
        assert_eq!(rows[0]["kind"], "skip_added");
        assert_eq!(rows[1]["kind"], "assert_decreased");
        let rename = diff
            .replace("test('a', fn);", "test.skip('z', fn);")
            .split("\n@@\n-test('b'")
            .next()
            .unwrap()
            .to_owned();
        assert_eq!(run(&rename, ""), json!([]));
    }
}
