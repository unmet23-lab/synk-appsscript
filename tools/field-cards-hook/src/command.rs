//! `tools/lib/도는명령.js`의 1:1 이식. 셸 글에서 실제로 실행되는 명령의 머리(「프로그램 대본 부명령」)만 한 줄에 하나씩 남긴다.
//! 두 판의 답은 parity.cjs가 실제 세션의 명령으로 대조한다. 한쪽만 고치지 않는다.

const LEADS: &[&str] = &[
    "then", "do", "else", "elif", "if", "while", "until", "!", "time", "env", "nohup", "exec", "sudo", "command", ".", "source",
];
const WRAPPERS: &[&str] = &["timeout", "xargs", "nice", "stdbuf"];
const RUNNERS: &[&str] = &[
    "node", "python", "python3", "py", "bash", "sh", "pwsh", "powershell", "deno", "bun", "npx", "tsx", "uv", "uvx",
];
const VALUE_FLAGS: &[&str] = &[
    "-X", "-W", "-r", "--require", "--import", "--loader", "--env-file", "-File", "-ExecutionPolicy", "--with", "--package",
];
const FINAL_FLAGS: &[&str] = &["-", "-c", "-e", "-p", "--eval", "--print", "--test", "--check", "--version"];
const FETCHERS: &[&str] = &["curl", "wget", "iwr", "irm", "invoke-webrequest", "invoke-restmethod"];

fn blank(c: char) -> bool {
    matches!(c, ' ' | '\t' | '\r' | '\n')
}

fn hangul(c: char) -> bool {
    ('가'..='힣').contains(&c)
}

/// `파워셸이름`: PowerShell은 $x, "글", 200, [math]::Round, .Count, -join처럼 이름이 아닌 것으로 시작하면 부르지 않고 값으로 읽는다.
fn powershell_name(t: &str) -> bool {
    t.starts_with(|c: char| c.is_ascii_alphabetic() || hangul(c) || matches!(c, '_' | '%' | '?' | '~' | '\\'))
        || ["./", ".\\", "../", "..\\"].iter().any(|p| t.starts_with(p))
}

#[derive(Clone, Default)]
struct Word {
    text: String,
    blank: bool,
    quoted: bool,
}

#[derive(Default)]
struct Frame {
    words: Vec<Word>,
    word: Option<Word>,
    in_double: bool,
    skip: bool,
    data: bool,
}

struct Splitter {
    powershell: bool,
    out: Vec<Vec<Word>>,
    stack: Vec<Frame>,
    cur: Frame,
}

impl Splitter {
    fn open(&mut self, quoted: bool) -> &mut Word {
        self.cur.word.get_or_insert_with(|| Word { quoted, ..Word::default() })
    }

    fn end_word(&mut self) {
        let Some(w) = self.cur.word.take() else { return };
        if self.cur.skip {
            self.cur.skip = false;
            return;
        }
        if !self.powershell && !w.quoted && (w.text == "{" || w.text == "}") {
            self.end_command();
            return;
        }
        self.cur.words.push(w);
    }

    fn end_command(&mut self) {
        self.end_word();
        self.cur.skip = false;
        let words = std::mem::take(&mut self.cur.words);
        if !words.is_empty() && !self.cur.data {
            self.out.push(words);
        }
    }

    fn push(&mut self, data: bool) {
        self.stack.push(std::mem::replace(&mut self.cur, Frame { data, ..Frame::default() }));
    }

    /// 연 적 없는 )는 case의 갈래 이름을 닫는 것이라 그 앞은 명령이 아니다.
    fn pop(&mut self) {
        if self.stack.is_empty() {
            self.cur.word = None;
            self.cur.words.clear();
        }
        self.end_command();
        if let Some(f) = self.stack.pop() {
            self.cur = f;
        }
    }
}

/// `명령나누기(글, 파워셸)`
fn split_commands(text: &str, powershell: bool) -> Vec<Vec<Word>> {
    let s: Vec<char> = text.chars().collect();
    let at = |i: usize| s.get(i).copied();
    let find = |needle: &[char], from: usize| {
        (from..s.len()).find(|&j| s[j..].starts_with(needle)).unwrap_or(s.len())
    };
    let slice = |a: usize, b: usize| s[a.min(s.len())..b.min(s.len())].iter().collect::<String>();
    // $((1 + 2)) 안에는 도는 것이 없다.
    let arithmetic = |i: usize| !powershell && at(i + 2) == Some('(');
    let mut p = Splitter { powershell, out: Vec::new(), stack: Vec::new(), cur: Frame::default() };
    let mut bodies: Vec<(String, bool)> = Vec::new();

    let mut i = 0usize;
    while i < s.len() {
        let c = s[i];
        let next = at(i + 1);

        if p.cur.in_double {
            p.open(true);
            let escaped = if powershell { c == '`' } else { c == '\\' && matches!(next, Some('"' | '\\' | '$' | '`')) };
            if c == '"' {
                if powershell && next == Some('"') {
                    p.open(true).text.push('"');
                    i += 1;
                } else {
                    p.cur.in_double = false;
                }
            } else if escaped {
                p.open(true).text.extend(next);
                i += 1;
            } else if c == '$' && next == Some('(') {
                p.push(arithmetic(i));
                i += 1;
            } else {
                let w = p.open(true);
                w.text.push(c);
                w.blank |= blank(c);
            }
            i += 1;
            continue;
        }

        match c {
            '\n' => {
                p.end_command();
                for (end_mark, tabs) in bodies.drain(..) {
                    while i < s.len() {
                        let end = find(&['\n'], i + 1);
                        let line = slice(i + 1, end);
                        let line = line.strip_suffix('\r').unwrap_or(&line);
                        let line = if tabs { line.trim_start_matches('\t') } else { line };
                        i = end;
                        if line == end_mark {
                            break;
                        }
                    }
                }
            }
            _ if blank(c) => p.end_word(),
            '#' if p.cur.word.is_none() => {
                i = find(&['\n'], i);
                continue;
            }
            '<' if powershell && next == Some('#') => i = find(&['#', '>'], i + 2) + 1,
            '@' if powershell
                && p.cur.word.is_none()
                && matches!(next, Some('\'' | '"'))
                && (at(i + 2) == Some('\n') || (at(i + 2) == Some('\r') && at(i + 3) == Some('\n'))) =>
            {
                p.open(true).blank = true;
                i = find(&['\n', next.unwrap(), '@'], i + 2) + 2;
            }
            '\'' => {
                let ansi = !powershell && i > 0 && s[i - 1] == '$';
                let mut j = i + 1;
                while j < s.len() && (s[j] != '\'' || (powershell && at(j + 1) == Some('\''))) {
                    j += if s[j] == '\'' || (ansi && s[j] == '\\') { 2 } else { 1 };
                }
                let inner = slice(i + 1, j);
                let w = p.open(true);
                w.blank |= inner.chars().any(blank);
                w.text.push_str(&inner);
                i = j;
            }
            '"' => {
                p.open(true);
                p.cur.in_double = true;
            }
            _ if c == (if powershell { '`' } else { '\\' }) => {
                if next == Some('\n') {
                    i += 1;
                } else if next == Some('\r') && at(i + 2) == Some('\n') {
                    i += 2;
                } else {
                    let w = p.open(false);
                    if !powershell {
                        w.text.push(c);
                    }
                    w.text.extend(next);
                    i += 1;
                }
            }
            '$' if next == Some('(') => {
                p.open(false);
                p.push(arithmetic(i));
                i += 1;
            }
            '(' => {
                let data = !powershell && (p.cur.data || p.cur.word.as_ref().is_some_and(|w| w.text.ends_with('=')));
                p.push(data);
            }
            ')' => p.pop(),
            '{' if powershell => {
                p.end_word();
                p.push(false);
            }
            '}' if powershell => p.pop(),
            ';' | '|' => p.end_command(),
            '&' => {
                if next == Some('>') {
                    p.end_word();
                } else {
                    p.end_command();
                    if next == Some('&') {
                        i += 1;
                    } else if powershell {
                        p.open(false).text.push('&');
                        p.end_word();
                    }
                }
            }
            '>' | '<' => {
                let number = p.cur.word.as_ref().is_some_and(|w| {
                    !w.quoted && !w.text.is_empty() && w.text.bytes().all(|b| b.is_ascii_digit())
                });
                if number {
                    p.cur.word = None;
                } else {
                    p.end_word();
                }
                if next == Some('(') {
                    p.push(false);
                    i += 2;
                    continue;
                }
                if !powershell && c == '<' && next == Some('<') && at(i + 2) != Some('<') {
                    let mut j = i + 2;
                    let tabs = at(j) == Some('-');
                    if tabs {
                        j += 1;
                    }
                    while matches!(at(j), Some(' ' | '\t')) {
                        j += 1;
                    }
                    let quote = at(j).filter(|q| matches!(q, '\'' | '"'));
                    let start = if quote.is_some() { j + 1 } else { j };
                    let mut end = start;
                    while end < s.len()
                        && match quote {
                            Some(q) => s[end] != q,
                            None => !blank(s[end]) && !";|&<>()".contains(s[end]),
                        }
                    {
                        end += 1;
                    }
                    let mark = slice(start, end).replace('\\', "");
                    // $((1 << 20))의 숫자는 히어독의 끝말이 아니다.
                    if !mark.is_empty() && !mark.starts_with(|c: char| c.is_ascii_digit()) {
                        bodies.push((mark, tabs));
                    }
                    i = if quote.is_some() { end + 1 } else { end };
                    continue;
                }
                while at(i + 1) == Some(c) || at(i + 1) == Some('&') || (c == '>' && at(i + 1) == Some('|')) {
                    i += 1;
                }
                p.cur.skip = true;
            }
            _ => p.open(false).text.push(c),
        }
        i += 1;
    }
    loop {
        p.end_command();
        match p.stack.pop() {
            Some(f) => p.cur = f,
            None => break,
        }
    }
    p.out
}

/// `부명령(낱말)`: 앞 공백이 붙은 부명령이나 빈 글.
fn sub(w: Option<&Word>) -> String {
    match w {
        Some(w)
            if !w.blank
                && w.text.starts_with(|c: char| c.is_ascii_alphabetic() || hangul(c))
                && w.text.chars().all(|c| c.is_ascii_alphanumeric() || hangul(c) || c == '_' || c == '-') =>
        {
            format!(" {}", w.text)
        }
        _ => String::new(),
    }
}

/// `대본머리(이름, 뒤)`
fn script_head(name: &str, rest: &[Word]) -> String {
    let powershell = matches!(name, "pwsh" | "powershell");
    let shell = powershell || matches!(name, "bash" | "sh");
    let mut i = 0usize;
    while i < rest.len() {
        let t = rest[i].text.as_str();
        let next = rest.get(i + 1);
        if shell && ["-c", "-lc", "-command"].iter().any(|f| t.eq_ignore_ascii_case(f)) {
            let inner = match next {
                None => String::new(),
                Some(w) if w.blank => running(&w.text, powershell),
                Some(_) => head(&rest[i + 1..], powershell),
            };
            return if inner.is_empty() { name.into() } else { format!("{name}\n{inner}") };
        }
        if FINAL_FLAGS.contains(&t) {
            return format!("{name} {t}");
        }
        if t == "-m" {
            return format!("{name} -m{}", sub(next));
        }
        if t.starts_with('-') {
            i += if VALUE_FLAGS.contains(&t) { 2 } else { 1 };
            continue;
        }
        return if t.ends_with("기록찾기.js") { String::new() } else { format!("{name} {t}{}", sub(next)) };
    }
    name.into()
}

// 바꾸지 않고 보기만 하는 git의 꼴: 뒤에 아무것도 없거나, 첫말이 list 같은 말이거나, 아래 깃발이 있는 것.
const LONE_VIEWS: &[&str] = &["branch", "remote", "tag"];
const VIEW_WORDS: &[&str] = &["list", "show", "status", "get", "get-url"];
fn view_flags(sub: &str) -> &'static [&'static str] {
    match sub {
        "branch" => &["-a", "-r", "-v", "-vv", "--all", "--remotes", "--list", "--show-current", "--contains", "--merged", "--no-merged", "--format", "--sort"],
        "config" => &["-l", "--list", "--get", "--get-all", "--get-regexp"],
        "remote" => &["-v", "--verbose"],
        "tag" => &["-l", "--list", "--contains", "--points-at"],
        _ => &[],
    }
}

/// `깃머리(뒤)`
fn git_head(rest: &[Word]) -> String {
    let mut i = 0usize;
    while i < rest.len() && rest[i].text.starts_with('-') {
        i += if rest[i].text == "-C" || rest[i].text == "-c" { 2 } else { 1 };
    }
    let word = sub(rest.get(i));
    let name = word.trim_start();
    let args: Vec<&str> = rest.iter().skip(i + 1).map(|w| w.text.split('=').next().unwrap_or("")).collect();
    let views = name == "merge-base"
        || match args.first() {
            Some(first) => VIEW_WORDS.contains(first) || args.iter().any(|a| view_flags(name).contains(a)),
            None => LONE_VIEWS.contains(&name),
        };
    if views { String::new() } else { format!("git{word}") }
}

fn is_assignment(t: &str) -> bool {
    let Some(eq) = t.find('=') else { return false };
    let name = t[..eq].strip_suffix('+').unwrap_or(&t[..eq]);
    name.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_') && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// `머리(낱말들, 파워셸)`
fn head(words: &[Word], powershell: bool) -> String {
    let mut called = !powershell;
    let mut k = 0usize;
    while k < words.len() && !words[k].quoted {
        let t = words[k].text.as_str();
        if t == "&" {
            called = true;
        } else if WRAPPERS.contains(&t) {
            while words.get(k + 1).is_some_and(|w| {
                w.text.starts_with(|c: char| c == '-' || c.is_ascii_digit()) || w.text.starts_with("{}")
            }) {
                k += 1;
            }
        } else if powershell && words.get(k + 1).is_some_and(|w| w.text == "=") {
            k += 1;
        } else if !LEADS.contains(&t) && !is_assignment(t) {
            break;
        }
        k += 1;
    }
    let Some(first) = words.get(k) else { return String::new() };
    if !called && (first.quoted || !powershell_name(&first.text)) {
        return String::new();
    }
    let base = first.text.rsplit(['/', '\\']).next().unwrap_or("").to_lowercase();
    let name = base.strip_suffix(".exe").or_else(|| base.strip_suffix(".cmd")).unwrap_or(&base);
    if name.is_empty() || name.contains('=') {
        return String::new();
    }
    let rest = &words[k + 1..];
    if name == "git" {
        return git_head(rest);
    }
    if name == "ego" {
        return format!("ego{}", sub(rest.first()));
    }
    if RUNNERS.contains(&name) {
        return script_head(name, rest);
    }
    if FETCHERS.contains(&name) {
        let mut out = name.to_string();
        for w in rest {
            let l = w.text.get(..8).unwrap_or(&w.text).to_ascii_lowercase();
            if l.starts_with("http://") || l.starts_with("https://") {
                out.push(' ');
                out.push_str(&w.text);
            }
        }
        return out;
    }
    // /usr/bin/grep과 rg.exe도 grep과 rg로 적는다
    if READERS.contains(&name) { name.to_string() } else { first.text.clone() }
}

const READERS: &[&str] = &[
    "grep", "egrep", "fgrep", "zgrep", "rg", "ls", "cat", "zcat", "head", "tail", "wc", "sed", "awk", "find", "sort", "uniq", "diff", "cmp",
    "cut", "tr", "[", "[[", "test", "echo", "printf", "stat", "du", "df", "file", "date", "cd", "pushd", "popd", "for", "done", "fi", "case",
    "esac", "read", "nl", "tac", "rev", "less", "more", "column", "paste", "comm", "fold", "od", "xxd", "strings", "jq", "tree", "pwd",
    "basename", "dirname", "realpath", "readlink", "cygpath", "which", "type", "seq", "expr", "let", "sleep", "wait", "true", "false", ":",
    "export", "local", "declare", "unset", "set", "shopt", "shift", "mapfile", "readarray", "printenv", "md5sum", "sha1sum", "sha256sum",
    "cksum", "ps", "pgrep", "id", "whoami", "hostname", "uname", "nproc", "uptime", "free", "foreach", "function", "param", "elseif", "try",
    "catch", "finally", "break", "continue", "return", "exit", "throw", "foreach-object", "%", "?", "select", "measure", "out-string",
    "out-null", "out-host", "out-default", "set-location", "push-location", "pop-location", "start-sleep", "gc", "gci", "dir", "sls", "ft",
    "fl", "tasklist", "findstr", "where",
];
const READ_VERBS: &[&str] = &[
    "get", "select", "where", "sort", "group", "measure", "format", "test", "compare", "convertfrom", "convertto", "join", "split",
    "resolve", "write",
];
const GIT_READERS: &[&str] = &["log", "show", "diff", "grep", "ls-files", "ls-tree", "ls-remote", "rev-parse", "status", "cat-file", "blame", "describe", "rev-list", "name-rev", "shortlog", "reflog", "show-ref", "for-each-ref", "diff-tree", "check-ignore", "merge-tree"];

/// `읽기만하나(머리들)`: 도는 명령이 모두 읽기만 하는가.
pub fn only_reads(heads: &str) -> bool {
    let noun = |n: &str| !n.is_empty() && n.bytes().all(|b| b.is_ascii_lowercase());
    heads.to_lowercase().split('\n').all(|h| {
        h.is_empty()
            || READERS.contains(&h)
            || h.strip_prefix("git ").is_some_and(|g| GIT_READERS.contains(&g))
            || h.split_once('-').is_some_and(|(verb, n)| READ_VERBS.contains(&verb) && noun(n))
    })
}

/// `도는명령(글, 파워셸)`: 실행되는 명령의 머리를 한 줄에 하나씩 적은 글.
pub fn running(text: &str, powershell: bool) -> String {
    split_commands(text, powershell)
        .iter()
        .map(|w| head(w, powershell))
        .filter(|h| !h.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}
