use crate::policy::re;
use aho_corasick::AhoCorasick;
use cortex_core::{Deadline, RequestFrame};
use memchr::{memchr, memchr3};
use rayon::prelude::*;
use regex::Captures;
use serde_json::{json, Value};
use std::{
    borrow::Cow,
    collections::HashSet,
    io::{BufRead, BufReader, Read, Write},
    process::{Command, Stdio},

    thread,
    time::Duration,
};

fn within(byte: &u8) -> bool {
    byte.is_ascii_alphanumeric() || b"-./_".contains(byte)
}

fn path_ids<'a>(matcher: &'a AhoCorasick, buf: &'a [u8]) -> impl Iterator<Item = usize> + 'a {
    matcher.find_overlapping_iter(buf).filter_map(|m| {
        let left = m.start() > 0 && within(&buf[m.start() - 1]);
        let right = buf.get(m.end()).is_some_and(within)
            && !(buf[m.end()] == b'.' && !buf.get(m.end() + 1).is_some_and(within));
        (!left && !right).then(|| m.pattern().as_usize())
    })
}

pub struct Matcher {
    matcher: AhoCorasick,
    last_file: Vec<Option<usize>>,
    matches: Vec<(usize, usize)>,
}

impl Matcher {
    pub fn new<S: AsRef<str>>(paths: &[S]) -> Result<Self, String> {
        if paths.is_empty() || paths.iter().any(|s| s.as_ref().is_empty()) {
            return Err("invalid path batch".into());
        }
        let matcher =
            AhoCorasick::new(paths.iter().map(|s| s.as_ref())).map_err(|e| e.to_string())?;
        Ok(Self {
            matcher,
            last_file: vec![None; paths.len()],
            matches: Vec::new(),
        })
    }

    pub fn add(&mut self, file: usize, buf: &[u8]) -> Result<(), String> {
        if buf.len() > 64 << 20 {
            return Err("source too large".into());
        }
        for id in path_ids(&self.matcher, buf) {
            if self.last_file[id] != Some(file) {
                self.matches.push((file, id));
                self.last_file[id] = Some(file);
            }
        }

        Ok(())
    }

    pub fn finish(mut self) -> Vec<(usize, usize)> {
        self.matches.sort_unstable();
        self.matches
    }
}

pub(super) fn execute(payload: &Value, deadline: Deadline) -> Result<Value, String> {
    let paths = payload["paths"]
        .as_array()
        .ok_or("missing paths")?
        .iter()
        .map(|p| p.as_str().ok_or("invalid path"))
        .collect::<Result<Vec<_>, _>>()?;
    let mut matcher = Matcher::new(&paths)?;
    for (i, text) in payload["texts"]
        .as_array()
        .ok_or("missing texts")?
        .iter()
        .enumerate()
    {
        deadline.check()?;
        matcher.add(i, text.as_str().ok_or("invalid text")?.as_bytes())?;
    }
    Ok(json!({"hits":matcher.finish()}))
}

const BAD_BLOB: &str = "INDEX_BLOB_INVALID";
const GIT_FAILED: &str = "INDEX_GIT_FAILED";
const MAX_BATCH: usize = 320 << 20;

struct Source<'a> {
    file: &'a str,
    hash: &'a str,
}

pub(super) fn scan(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    let payload = &request.payload;
    let paths = payload["paths"]
        .as_array()
        .filter(|p| !p.is_empty())
        .ok_or("INDEX_PATHS_INVALID")?;
    let mut seen = HashSet::with_capacity(paths.len());
    let paths = paths
        .iter()
        .map(|p| {
            p.as_str()
                .filter(|s| !s.is_empty() && seen.insert(*s))
                .ok_or("INDEX_PATH_INVALID")
        })
        .collect::<Result<Vec<_>, _>>()?;
    let files = payload["files"]
        .as_array()
        .ok_or("INDEX_FILES_INVALID")?
        .iter()
        .map(|f| {
            let file = f["file"]
                .as_str()
                .filter(|s| !s.is_empty() && !s.contains(['\0', '\n', '\r']))
                .ok_or("INDEX_FILE_INVALID")?;
            let hash = f["hash"]
                .as_str()
                .filter(|s| {
                    s.len() == 40 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
                })
                .ok_or("INDEX_HASH_INVALID")?;
            Ok::<_, &str>(Source { file, hash })
        })
        .collect::<Result<Vec<_>, _>>()?;
    if files.is_empty() {
        return Ok(json!({"hits": [], "bytes": 0}));
    }
    let matcher = AhoCorasick::new(paths).map_err(|e| e.to_string())?;
    let mut input = String::with_capacity(files.len() * 41);
    for f in &files {
        input.push_str(f.hash);
        input.push('\n');
    }
    deadline.check()?;
    let mut git = Command::new("git");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        git.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let mut child = git
        .args(["cat-file", "--batch"])
        .current_dir(&request.workspace_root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| GIT_FAILED)?;
    let mut stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    // Read and write concurrently: either pipe may fill first. The supervisor
    // can still interrupt Git if a pipe stalls before the next deadline check.
    thread::scope(|scope| {
        let writer = scope.spawn(move || stdin.write_all(input.as_bytes()));
        let reader = scope.spawn(|| {
            let stream = BufReader::with_capacity(128 << 10, stdout);
            scan_blobs(stream, &files, &matcher, deadline)
        });
        let status = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) if !deadline.remaining().is_zero() => {
                    thread::sleep(Duration::from_millis(2))
                }
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    deadline.check()?;
                    return Err(GIT_FAILED.into());
                }
            }
        };
        let written = writer.join().map_err(|_| GIT_FAILED)?;
        let result = reader.join().map_err(|_| GIT_FAILED)?;
        deadline.check()?;
        // A rejected header closes stdout early and can cause Git to report
        // a broken pipe. Preserve the original validation error in that case.
        let result = result?;
        if !status.success() || written.is_err() {
            return Err(GIT_FAILED.into());
        }
        Ok(result)
    })
}

// Validate the complete header before allocating the body. A missing
// object, a non-blob, a short body and an extra record must all fail closed.
fn read_blob(reader: &mut impl BufRead, hash: &str, remaining: &mut usize) -> Result<Vec<u8>, String> {
    let mut header = String::new();
    reader.take(80).read_line(&mut header).map_err(|_| BAD_BLOB)?;
    let size = header
        .strip_prefix(hash)
        .and_then(|s| s.strip_prefix(" blob "))
        .and_then(|s| s.strip_suffix('\n'))
        .filter(|s| s.bytes().all(|b| b.is_ascii_digit()))
        .and_then(|s| s.parse::<usize>().ok())
        .filter(|n| *n < *remaining)
        .ok_or(BAD_BLOB)?;
    *remaining = remaining.checked_sub(header.len() + size + 1).ok_or(BAD_BLOB)?;
    let mut buf = vec![0; size + 1];
    reader.read_exact(&mut buf).map_err(|_| BAD_BLOB)?;
    if buf.pop() != Some(b'\n') {
        return Err(BAD_BLOB.into());
    }
    Ok(buf)
}

fn scan_file(matcher: &AhoCorasick, file: &str, raw: &[u8]) -> (usize, Vec<usize>) {
    let normalized = normalize(file, &String::from_utf8_lossy(raw));
    let mut found = vec![false; matcher.patterns_len()];
    for id in path_ids(matcher, normalized.as_bytes()) {
        found[id] = true;
    }
    let ids = found
        .iter()
        .enumerate()
        .filter_map(|(id, hit)| hit.then_some(id))
        .collect();
    (normalized.len(), ids)
}

fn scan_blobs(
    mut reader: impl BufRead,
    files: &[Source<'_>],
    matcher: &AhoCorasick,
    deadline: Deadline,
) -> Result<Value, String> {
    const BATCH: usize = 32;
    let mut remaining = MAX_BATCH;
    let mut results = vec![(0, Vec::new()); files.len()];
    // Keep the single Git stream moving while Rayon normalizes earlier
    // batches. Each worker owns its result slot regardless of completion order.
    rayon::in_place_scope(|scope| {
        for (chunk, slots) in files.chunks(BATCH).zip(results.chunks_mut(BATCH)) {
            deadline.check()?;
            let batch = chunk
                .iter()
                .map(|f| read_blob(&mut reader, f.hash, &mut remaining))
                .collect::<Result<Vec<_>, _>>()?;
            scope.spawn(move |_| {
                slots
                    .par_iter_mut()
                    .zip(batch.par_iter())
                    .zip(chunk)
                    .for_each(|((slot, raw), f)| {
                        if !deadline.remaining().is_zero() {
                            *slot = scan_file(matcher, f.file, raw);
                        }
                    });
            });
        }
        if !reader.fill_buf().map_err(|_| BAD_BLOB)?.is_empty() {
            return Err(BAD_BLOB.into());
        }
        Ok::<_, String>(())
    })?;
    deadline.check()?;
    let mut bytes = 0;
    let mut hits = Vec::new();
    for (idx, (len, ids)) in results.into_iter().enumerate() {
        bytes += len;
        hits.extend(ids.into_iter().map(|id| (idx, id)));
    }
    Ok(json!({"hits":hits, "bytes":bytes}))
}

// path.posix, including its handling of absolute-looking later components,
// leading "..", trailing slashes, and dirname("//file").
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
    let mut parts = Vec::new();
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
    if parts.is_empty() {
        return match (absolute, path.ends_with('/')) {
            (true, _) => "/",
            (false, true) => "./",
            _ => ".",
        }
        .into();
    }
    let mut out = String::with_capacity(path.len());
    if absolute {
        out.push('/');
    }
    out.push_str(parts[0]);
    for part in &parts[1..] {
        out.push('/');
        out.push_str(part);
    }
    if path.ends_with('/') {
        out.push('/');
    }
    out
}

fn posix_join(dir: &str, rel: &str) -> String {
    if dir.is_empty() {
        return posix_normalize(rel);
    }
    if rel.is_empty() {
        return posix_normalize(dir);
    }
    posix_normalize(&format!("{dir}/{rel}"))
}

fn slash(s: &str) -> Cow<'_, str> {
    let Some(mut at) = memchr(b'\\', s.as_bytes()) else {
        return Cow::Borrowed(s);
    };
    let mut out = String::with_capacity(s.len());
    let mut start = 0;
    loop {
        out.push_str(&s[start..at]);
        start = at + 1;
        while s.as_bytes().get(start) == Some(&b'\\') {
            start += 1;
        }
        if !matches!(s.as_bytes().get(start), Some(b'"' | b'\'' | b'`')) {
            out.push('/');
        }
        let Some(next) = memchr(b'\\', &s.as_bytes()[start..]) else {
            break;
        };
        at = start + next;
    }
    out.push_str(&s[start..]);
    Cow::Owned(out)
}

fn decoded_text(text: &str) -> String {
    let escapes = re!(r"\\[uU]([0-9a-fA-F]{4})");
    let mut expanded = Cow::Borrowed(text);
    if escapes.is_match(text) {
        for line in text.split('\n') {
            if !escapes.is_match(line) {
                continue;
            }
            // String.fromCharCode emits UTF-16 units. Convert an entire line
            // together so adjacent high/low surrogate escapes stay paired.
            let mut units = Vec::with_capacity(line.len());
            let mut last = 0;
            for m in escapes.captures_iter(line) {
                let span = m.get(0).unwrap();
                units.extend(line[last..span.start()].encode_utf16());
                units.push(u16::from_str_radix(&m[1], 16).unwrap());
                last = span.end();
            }
            units.extend(line[last..].encode_utf16());
            expanded.to_mut().push('\n');
            expanded.to_mut().push_str(&String::from_utf16_lossy(&units));
        }
    }
    let percent = re!(r"(?:%[0-9a-fA-F]{2})+").replace_all(&expanded, |m: &Captures| {
        percent_encoding::percent_decode_str(&m[0])
            .decode_utf8()
            .map(Cow::into_owned)
            .unwrap_or_else(|_| m[0].to_owned())
    });
    let mut plain = slash(&percent).into_owned();
    let control = re!(r"\\[nrt]");
    if control.is_match(&percent) {
        for line in percent.split('\n').filter(|line| control.is_match(line)) {
            let cooked = re!(r"\\[\\nrt]").replace_all(line, |m: &Captures| {
                if &m[0] == r"\\" { "/" } else { " " }
            });
            let cooked = slash(&cooked);
            if cooked != slash(line) {
                plain.push('\n');
                plain.push_str(&cooked);
            }
        }
    }
    plain
}

fn add(out: &mut String, s: &str) {
    out.push('\n');
    out.push_str(s);
}

fn calls(decoded: &str, dir: &str, out: &mut String) {
    // JS \b is ASCII. JS \s includes BOM and excludes U+0085. Spell out
    // matching quote pairs because Rust regex has no backreferences.
    let calls = re!(r#"(?x)(?-u:\b)(?:
        (?:require(?:\.resolve)?|import)[\s\uFEFF--\x85]*\([\s\uFEFF--\x85]*
        (?:'(\.\.?/[^'"\n\r]+)'|"(\.\.?/[^'"\n\r]+)")[\s\uFEFF--\x85]*\)
        |
        (?:from|import)[\s\uFEFF--\x85]*(?:'(\.\.?/[^'"\n\r]+)'|"(\.\.?/[^'"\n\r]+)")
    )"#);
    for m in calls.captures_iter(decoded) {
        let rel = m.iter().skip(1).flatten().next().unwrap().as_str();
        let base = posix_join(dir, rel);
        add(out, &base);
        if !re!(r"(?i-u:\.(?:[mc]?jsx?|tsx?|node|json))\z").is_match(&base) {
            let index = posix_join(&base, "index");
            for suffix in [".js", ".json", ".node", ".cjs", ".mjs", ".jsx", ".ts", ".tsx"] {
                add(out, &base);
                out.push_str(suffix);
                add(out, &index);
                out.push_str(suffix);
            }
        }
    }
}

fn word_before(s: &str, at: usize) -> bool {
    let Some(c) = s[..at].chars().next_back() else {
        return false;
    };
    if c.is_ascii() {
        return c.is_ascii_alphanumeric() || c == '_';
    }
    re!(r"[\p{L}\p{N}]").is_match(&s[at - c.len_utf8()..at])
}

fn groups(decoded: &str, dir: &str, out: &mut String) {
    let group = re!(r#"(?:(?:['"`][^'"`\r\n,()]+['"`])[\s\uFEFF--\x85]*,[\s\uFEFF--\x85]*)+['"`][^'"`\r\n,()]+['"`]"#);
    let mut from = 0;
    while let Some(m) = group.find_at(decoded, from) {
        if word_before(decoded, m.start()) {
            // A rejected opening quote may still be followed by a valid
            // shorter group. Resume immediately after that quote.
            from = m.start() + 1;
            continue;
        }
        from = m.end();
        let inner = &decoded[m.start() + 1..m.end() - 1];
        let joined = re!(r#"['"`][\s\uFEFF--\x85]*,[\s\uFEFF--\x85]*['"`]"#).replace_all(inner, "/");
        add(out, &posix_normalize(&joined));
        add(out, &posix_join(dir, &joined));
    }
}

fn quoted(line: &str, dir: &str, out: &mut String) {
    let quote = |s: &str| memchr3(b'"', b'\'', b'`', s.as_bytes());
    let Some(mut begin) = quote(line) else {
        return;
    };
    while let Some(offset) = quote(&line[begin + 1..]) {
        let end = begin + 1 + offset;
        let body = &line[begin + 1..end];
        if line.as_bytes()[begin] == line.as_bytes()[end] && !body.contains('\r') {
            // Match the first extension immediately before #, ? or the
            // closing quote. A # or ? earlier in the file name is literal.
            if let Some(ext) = re!(r"(?i-u:\.[a-z0-9]{1,12})(?:[#?]|\z)").find(body) {
                let q = body[..ext.end()].trim_end_matches(['?', '#']);
                if !q.contains("://") {
                    add(out, &posix_join(dir, q));
                    add(out, &posix_normalize(q));
                }
                let Some(next) = quote(&line[end + 1..]) else {
                    break;
                };
                begin = end + 1 + next;
                continue;
            }
        }
        begin = end;
    }
}

fn base(dir: &str, prefix: &str) -> String {
    let base = posix_join(dir, prefix);
    if base == "./" {
        String::new()
    } else {
        base
    }
}

fn cwd_form(line: &str) -> Cow<'_, str> {
    let github = re!(r"(?x)(?i-u:https?://)(?:
        (?i-u:github\.com/)[[^\s\uFEFF/]\x85]+/[[^\s\uFEFF/]\x85]+/(?i-u:blob|tree|raw)
        |
        (?i-u:raw\.githubusercontent\.com/)[[^\s\uFEFF/]\x85]+/[[^\s\uFEFF/]\x85]+
    )/[[^\s\uFEFF/]\x85]+/");
    let mut cwd = github.replace_all(line, " ");
    if let Cow::Owned(next) = re!(r"(?i-u:/SYNK-appsscript/)").replace_all(&cwd, " ") {
        cwd = Cow::Owned(next);
    }
    if cwd.contains('$') {
        if let Cow::Owned(next) = re!(r"\$[a-zA-Z0-9_:]+/").replace_all(&cwd, " ") {
            cwd = Cow::Owned(next);
        }
    }
    if let Cow::Owned(next) = re!(r"(^|[^\p{L}\p{N}_./-])(?:/|\.\.?/)+").replace_all(&cwd, "$1 ") {
        cwd = Cow::Owned(next);
    }
    cwd
}

fn relative<'a>(line: &'a str, dir: &str) -> Cow<'a, str> {
    let mut rel = Cow::Borrowed(line);
    if dir != "." && (line.contains("](") || line.contains("]:")) {
        rel = re!(r"\](?:\(|:[ \t]+)<?").replace_all(line, |m: &Captures| {
            let rest = &line[m.get(0).unwrap().end()..];
            if re!(r"^(?:[a-zA-Z]+:|[/< \t]|\.\.?/)").is_match(rest) {
                m[0].to_owned()
            } else {
                format!("{}{dir}/", &m[0])
            }
        });
    }
    if rel.contains("./") {
        // The repeated prefix is greedy, so no further ./ or ../ remains.
        let replaced = re!(r#"(^|[\s\uFEFF('"`=:<>--\x85]|\]\(<?)((?:\.\.?/)+)"#)
            .replace_all(&rel, |m: &Captures| format!("{}{}", &m[1], base(dir, &m[2])));
        if let Cow::Owned(next) = replaced {
            rel = Cow::Owned(next);
        }
    }
    rel
}

fn normalize(file: &str, text: &str) -> String {
    let dir = dirname(file);
    let decoded = decoded_text(text);
    let mut modules = String::new();
    calls(&decoded, dir, &mut modules);
    groups(&decoded, dir, &mut modules);
    for line in decoded.split('\n') {
        if line.contains('.') {
            quoted(line, dir, &mut modules);
        }
        if !line.contains('/') && !line.contains("](") && !line.contains("]:") {
            continue;
        }
        let anchored = re!(r#"(?:\$[a-zA-Z0-9_:]+|\$\{[a-zA-Z0-9_:]+\}|[)}"'`])/((?:\.{1,2}/)*)"#)
            .replace_all(line, |m: &Captures| {
                let prefix = if m[1].is_empty() { "./" } else { &m[1] };
                format!(" {}", base(dir, prefix))
            });
        if anchored != line {
            add(&mut modules, &anchored);
        }
        let cwd = cwd_form(line);
        if cwd != line {
            add(&mut modules, &cwd);
        }
        let rel = relative(line, dir);
        if rel != line && rel != cwd {
            add(&mut modules, &rel);
        }
    }
    let mut out = decoded;
    out.push_str(&modules);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn deadline() -> Deadline {
        Deadline::new(std::time::Instant::now(), 5000)
    }

    #[test]
    fn same_boundaries_and_order_for_json() {
        let input = json!({"paths":["a.ts","docs/옛.md"],"texts":["docs/옛.md a.ts. a.ts","b/a.ts a.tsx","a.ts"]});
        assert_eq!(
            execute(&input, deadline()).unwrap()["hits"],
            json!([[0, 0], [0, 1], [2, 0]])
        );
        assert!(execute(&json!({"paths":[""],"texts":[]}), deadline()).is_err());
        let paths = AhoCorasick::new(["a.ts"]).unwrap();
        for invalid in ["a.ts.x", "a.ts..", "/a.ts", "_a.ts", "-a.ts", "a.ts0"] {
            assert!(path_ids(&paths, invalid.as_bytes()).next().is_none());
        }
        assert_eq!(path_ids(&paths, "한a.ts.".as_bytes()).next(), Some(0));
    }

    #[test]
    fn batch_checks_oid_type_decimal_size_trailer_and_eof() {
        let hash = "a".repeat(40);
        let files = [Source { file: "a.js", hash: &hash }];
        let matcher = AhoCorasick::new(["글"]).unwrap();
        let run = |data: &str| scan_blobs(data.as_bytes(), &files, &matcher, deadline());
        let valid = format!("{hash} blob 3\n글\n");
        assert_eq!(run(&valid).unwrap(), json!({"bytes":3, "hits":[[0,0]]}));
        for bad in [
            valid.replacen('a', "b", 1),
            valid.replace("blob", "tree"),
            valid.replace("3", "+3"),
            valid.replace("3", "3 x"),
            valid.replace("3", "9999999999999999999999"),
            valid.replace("3", "2"),
            valid.trim_end().to_owned(),
            format!("{valid}\n"),
            format!("{hash} missing\n"),
        ] {
            assert_eq!(run(&bad).unwrap_err(), BAD_BLOB);
        }
    }

    #[test]
    fn escape_lines_percent_runs_and_control_interpretations() {
        assert_eq!(
            decoded_text(r"\uD83D\uDE00 \uD800x\uDC00 \UAC00"),
            "/uD83D/uDE00 /uD800x/uDC00 /UAC00\n😀 �x� 가"
        );
        assert_eq!(
            decoded_text("%EA%B0%80 %41%ff %E2%82 %41%Z %25EA"),
            "가 %41%ff %E2%82 A%Z %EA"
        );
        assert_eq!(
            decoded_text(r#"node\tdocs\old.md\n \\a \"x\""#),
            "node/tdocs/old.md/n /a \"x\"\nnode docs/old.md  /a \"x\""
        );
    }

    #[test]
    fn posix_join_keeps_leading_parents_and_directory_slashes() {
        assert_eq!(posix_normalize(""), ".");
        assert_eq!(posix_normalize("////a/../"), "/");
        assert_eq!(posix_join(".", "a/../"), "./");
        assert_eq!(posix_join("a", "/b//c/"), "a/b/c/");
        assert_eq!(posix_join("a", "../../../b"), "../../b");
        assert_eq!(posix_join("/", "../../b"), "/b");
        assert_eq!(dirname("//name"), "//");
        assert_eq!(dirname("a.js"), ".");
    }

    #[test]
    fn modules_groups_and_quoted_extensions() {
        for call in [
            "require('./sub/target')", "require.resolve('./sub/target')",
            "import('./sub/target')", "from './sub/target'", "import './sub/target'",
        ] {
            let output = normalize("tools/x.js", call);
            assert!(output.contains("\ntools/sub/target.js\ntools/sub/target/index.js\n"));
            assert!(output.contains("\ntools/sub/target/index.tsx\n"));
        }
        assert_eq!(
            normalize("tools/sub/a.js", "import \"../old.mjs\""),
            "import \"../old.mjs\"\ntools/old.mjs\ntools/old.mjs\n../old.mjs\nimport \" old.mjs\"\nimport \"tools/old.mjs\""
        );
        assert_eq!(
            normalize("tools/sub/a.js", "['a','b','c.md']"),
            "['a','b','c.md']\na/b/c.md\ntools/sub/a/b/c.md\ntools/sub/c.md\nc.md"
        );
        for prefix in ["한", "Ⅲ", "7", "_"] {
            let text = format!("{prefix}'a','b'");
            assert_eq!(normalize("tools/x.js", &text), text);
        }
        assert_eq!(normalize("tools/a.js", "x='q.md?z'"), "x='q.md?z'\ntools/q.md\nq.md");
    }

    #[test]
    fn markdown_github_and_variable_anchors_are_independent() {
        assert_eq!(
            normalize("tools/sub/a.js", "[link](../old.md) [x]: <sub/file.md>"),
            "[link](../old.md) [x]: <sub/file.md>\n[link]( old.md) [x]: <sub/file.md>\n[link](tools/old.md) [x]: <tools/sub/sub/file.md>"
        );
        assert_eq!(normalize("tools/sub/a.js", "$ROOT/../x"), "$ROOT/../x\n tools/x\n  x");
        for url in [
            "https://github.com/o/r/blob/main/old.md",
            "HTTP://RAW.GITHUBUSERCONTENT.COM/o/r/main/old.md",
        ] {
            assert_eq!(normalize("a.js", url), format!("{url}\n old.md"));
        }
    }
}
