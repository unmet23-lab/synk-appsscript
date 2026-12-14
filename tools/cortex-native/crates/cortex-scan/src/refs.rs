//! Oxc supplies syntax-aware tokens (including TS type imports, templates,
//! JSX and inline scripts). Evaluate only the path expressions used by the gate.
use crate::policy::{dirname, nfc, normalize, re, strings};
use oxc_allocator::Allocator;
use oxc_parser::{config::TokensParserConfig, Kind, ParseOptions, Parser};
use oxc_span::SourceType;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

#[derive(Default, Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Reference {
    pub kind: String,
    pub line: usize,
    pub raw: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tails: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub prefixes: Vec<String>,
    pub slash: bool,
}
impl Reference {
    pub fn candidates(&self) -> impl Iterator<Item = &String> {
        self.target.iter().chain(&self.tails)
    }
    pub fn module(&self) -> bool {
        self.kind != "path"
    }
    pub fn parent(&self) -> Option<&String> {
        if matches!(self.kind.as_str(), "import" | "dynamic-import" | "require") {
            self.prefixes
                .iter()
                .find(|p| crate::policy::parent(p, self.slash))
        } else {
            None
        }
    }
}
fn rel(base: &str, s: &str) -> Option<String> {
    let raw = if s.starts_with('/') || base.is_empty() {
        s.to_owned()
    } else {
        format!("{base}/{s}")
    };
    let path = normalize(&raw.replace('\\', "/"));
    (path != ".." && !path.starts_with("../")).then(|| nfc(&path).into_owned())
}
fn both(dir: &str, s: &str) -> Vec<String> {
    [rel("", s), rel(dir, s)].into_iter().flatten().collect()
}
fn short(text: &str) -> String {
    text.chars().take(200).collect()
}
fn lines(text: &str) -> Vec<usize> {
    memchr::memchr_iter(b'\n', text.as_bytes()).collect()
}
fn line_at(lines: &[usize], index: usize) -> usize {
    1 + lines.partition_point(|&p| p < index)
}

pub fn extract(file: &str, text: &str, errors: &mut Vec<Value>) -> Vec<Reference> {
    if !re!(r"(?i)\.html?$").is_match(file) {
        return javascript(text, file, 1, false, errors);
    }
    let mut refs = Vec::new();
    let mut specs = vec![];
    let positions = lines(text);
    for m in
        re!(r#"(?i)\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))"#).captures_iter(text)
    {
        let value = m
            .get(1)
            .or_else(|| m.get(2))
            .or_else(|| m.get(3))
            .unwrap()
            .as_str();
        specs.push((
            value.to_owned(),
            line_at(&positions, m.get(0).unwrap().start()),
        ));
    }
    // A script tag quoted in an HTML comment must not consume the next real script.
    for m in re!(r"(?is)<!--.*?-->|<script\b([^>]*)>(.*?)</script\s*>").captures_iter(text) {
        if m.get(1).is_none() {
            continue;
        }
        let (attrs, body) = (&m[1], &m[2]);
        let line = line_at(&positions, m.get(0).unwrap().start());
        if re!(r#"(?i)\btype\s*=\s*["']?importmap"#).is_match(attrs) {
            match serde_json::from_str::<Value>(body){
                Ok(map)=>{let mut vals=vec![];strings(&map,false,&mut vals);specs.extend(vals.into_iter().map(|s|(s.to_owned(),line)));},
                Err(e)=>errors.push(json!({"rule":"parse_failed","file":file,"line":line,"kind":"importmap","error":e.to_string()})),
            }
            continue;
        }
        if body.trim().is_empty() {
            continue;
        }
        if let Some(ty) = re!(r#"(?i)\btype\s*=\s*["']?([^"'\s>]+)"#).captures(attrs) {
            if !matches!(
                ty[1].to_ascii_lowercase().as_str(),
                "module" | "text/javascript" | "application/javascript" | "text/babel"
            ) {
                continue;
            }
        }
        refs.extend(javascript(body, file, line, true, errors));
    }
    for (raw, line) in specs {
        let s = raw.trim().split(['?', '#']).next().unwrap();
        if s.is_empty()
            || s.contains("${")
            || s.contains("{{")
            || re!(r"(?i)^(?:[a-z][a-z0-9+.-]*:|//)").is_match(s)
        {
            continue;
        }
        let mut tails = if let Some(s) = s.strip_prefix('/') {
            let mut v = vec![normalize(s)];
            if let Some(root) = re!(r"^(experiences/[^/]+)/").captures(file) {
                v.push(normalize(&format!("{}/{s}", &root[1])));
            }
            v
        } else {
            vec![normalize(&format!("{}/{s}", dirname(file)))]
        };
        tails.retain(|s| !s.starts_with("..") && !s.is_empty());
        if !tails.is_empty() {
            refs.push(Reference {
                kind: "html".into(),
                line,
                raw: short(&raw),
                target: Some(tails[0].clone()),
                tails,
                ..Default::default()
            });
        }
    }
    refs
}

#[derive(Clone, Copy)]
struct Tok<'a> {
    s: &'a str,
    at: usize,
    mate: usize,
    newline: bool,
}
type Range = (usize, usize);
#[derive(Clone, Debug)]
enum Part {
    Lit(String),
    Base(&'static str),
    Unknown,
}
use Part::*;

fn unescape(s: &str) -> String {
    if !s.contains('\\') {
        return s.to_owned();
    }
    let mut chars = s.chars();
    let mut out = String::new();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some(c @ ('u' | 'x')) => {
                let digits = if c == 'u' && chars.as_str().starts_with('{') {
                    chars.next();
                    chars.by_ref().take_while(|&c| c != '}').collect::<String>()
                } else {
                    chars.by_ref().take(if c == 'u' { 4 } else { 2 }).collect()
                };
                if let Some(ch) = u32::from_str_radix(&digits, 16)
                    .ok()
                    .and_then(char::from_u32)
                {
                    out.push(ch);
                }
            }
            Some('\n') => (),
            Some('\r') => {
                if chars.as_str().starts_with('\n') {
                    chars.next();
                }
            }
            Some('n') => out.push('\n'),
            Some('t') => out.push('\t'),
            Some('r') => out.push('\r'),
            Some(x) => out.push(x),
            None => (),
        }
    }
    out
}
fn literal(s: &str) -> Option<String> {
    if s.len() > 1
        && matches!(s.as_bytes()[0], b'\'' | b'"' | b'`')
        && s.as_bytes().first() == s.as_bytes().last()
    {
        Some(unescape(&s[1..s.len() - 1]))
    } else {
        None
    }
}
#[derive(Default)]
struct Context<'a> {
    ts: Vec<Tok<'a>>,
    constants: HashMap<&'a str, (Range, Range)>,
    aliases: HashMap<&'a str, &'static str>,
    bases: HashMap<&'a str, Range>,
}
impl<'a> Context<'a> {
    fn s(&self, i: usize) -> &'a str {
        self.ts.get(i).map_or("", |t| t.s)
    }
    fn before(&self, i: usize, n: usize) -> &'a str {
        self.s(i.wrapping_sub(n))
    }
    fn after(&self, i: usize) -> usize {
        let mut end = i;
        while let Some(t) = self.ts.get(end).filter(|t| t.mate > end) {
            end = t.mate;
        }
        end + 1
    }
    fn parts(&self, (mut i, end): Range, sep: &str) -> Vec<Range> {
        let mut args = vec![];
        let mut start = i;
        while i < end {
            if self.s(i) == sep {
                args.push((start, i));
                start = i + 1;
            }
            i = self.after(i);
        }
        if start < end {
            args.push((start, end));
        }
        args
    }
    fn binding(&mut self, kind: &'static str, name: &'a str, local: &'a str) {
        let role = match (kind, name) {
            ("path", "join") => "join",
            ("path", "resolve") => "resolve",
            ("path", "dirname") => "dirname",
            ("path", "posix" | "win32") => "path",
            ("fs", "promises") => "fs",
            ("fs", _) => "fs_fn",
            ("module", "createRequire") => "create",
            _ => return,
        };
        self.aliases.insert(local, role);
    }
    fn bindings(&mut self, start: usize, end: usize, spec: &str) {
        let kind = match spec.strip_prefix("node:").unwrap_or(spec) {
            "path" | "path/posix" | "path/win32" => "path",
            "fs" | "fs/promises" => "fs",
            "module" | "child_process" => "module",
            _ => return,
        };
        let mut i = start;
        while i < end {
            match self.s(i) {
                "{" => {
                    for (a, b) in self.parts((i + 1, self.ts[i].mate), ",") {
                        if b > a {
                            self.binding(kind, self.s(a), self.s(b - 1));
                        }
                    }
                }
                "*" | "as" | "," => (),
                name => {
                    self.aliases.insert(name, kind);
                }
            }
            i = self.after(i);
        }
    }
    fn role(&self, s: &str) -> &'static str {
        self.aliases.get(s).copied().unwrap_or(match s {
            "path" | "nodePath" | "pathLib" => "path",
            "fs" => "fs",
            "join" => "join",
            "resolve" => "resolve",
            "dirname" => "dirname",
            "require" => "require",
            "createRequire" => "create",
            "fileURLToPath" => "file_url",
            "import" => "dynamic-import",
            _ => "",
        })
    }
    // Return (callee start, role) for a left parenthesis.
    fn call(&self, open: usize) -> (usize, &'static str) {
        let name = self.before(open, 1);
        if name == "URL" && self.before(open, 2) == "new" {
            return (open - 2, "url");
        }
        if name == "]"
            && open >= 4
            && self.before(open, 4) == "module"
            && literal(self.before(open, 2)).as_deref() == Some("require")
        {
            return (open - 4, "require");
        }
        if open >= 3 && matches!(self.before(open, 2), "." | "?.") {
            let mut obj = open - 3;
            if obj >= 2
                && self.before(obj, 1) == "."
                && matches!(self.s(obj), "posix" | "win32" | "promises")
            {
                obj -= 2;
            }
            let base = self.s(obj);
            return (
                obj,
                match (base, self.role(base), name) {
                    ("module", _, "require") | (_, "require", "resolve") => "require",
                    ("process", _, "cwd") => "cwd",
                    (_, "module", "createRequire") => "create",
                    (_, "path", "join") => "join",
                    (_, "path", "resolve") => "resolve",
                    (_, "path", "dirname") => "dirname",
                    (_, "fs", _) => "fs_fn",
                    _ => "",
                },
            );
        }
        if name == ")" && open >= 2 {
            let nested = self.ts[open - 1].mate;
            if nested > 0 && self.role(self.before(nested, 1)) == "create" {
                return (nested - 1, "require");
            }
            if nested + 2 == open - 1 {
                return (nested, self.role(self.s(nested + 1)));
            }
        }
        (open.saturating_sub(1), self.role(name))
    }
    fn collect(&mut self) {
        let mut scopes = vec![(0, self.ts.len())];
        let mut poisoned = HashSet::new();
        for i in 0..self.ts.len() {
            match self.s(i) {
                "{" => scopes.push((i, self.ts[i].mate)),
                "}" if scopes.len() > 1 => {
                    scopes.pop();
                }
                "import"
                    if !matches!(self.s(i + 1), "(" | "." | "")
                        && literal(self.s(i + 1)).is_none() =>
                {
                    let mut j = i + 1;
                    while j < self.ts.len() && j < i + 18 && !matches!(self.s(j), "from" | ";") {
                        j = self.after(j);
                    }
                    if self.s(j) == "from" {
                        if let Some(spec) = literal(self.s(j + 1)) {
                            self.bindings(i + 1, j, &spec);
                        }
                    }
                }
                "const" | "let" | "var" => {
                    let mut a = i + 1;
                    while a < self.ts.len() {
                        let mut eq = self.after(a);
                        if self.s(eq) == ":" {
                            while eq < self.ts.len() && !matches!(self.s(eq), "=" | ";" | ",") {
                                eq = self.after(eq);
                            }
                        }
                        if self.s(eq) != "=" {
                            break;
                        }
                        let name = self.s(a);
                        let start = eq + 1;
                        let mut end = start;
                        while end < self.ts.len()
                            && !matches!(self.s(end), ";" | "," | ")" | "}" | "]")
                        {
                            if end > start
                                && matches!(
                                    self.s(end),
                                    "const"
                                        | "let"
                                        | "var"
                                        | "return"
                                        | "export"
                                        | "import"
                                        | "function"
                                )
                            {
                                break;
                            }
                            // A line break before the next statement may terminate a declaration (ASI).
                            if end > start
                                && self.ts[end].newline
                                && !matches!(
                                    self.s(end - 1),
                                    "+" | "." | "?" | ":" | "=" | "&&" | "||" | "??"
                                )
                                && !matches!(
                                    self.s(end),
                                    "+" | "." | "?." | "(" | "[" | "?" | ":" | "&&" | "||" | "??"
                                )
                            {
                                break;
                            }
                            end = self.after(end);
                        }
                        if self.s(start) == "require" && self.s(start + 1) == "(" {
                            if let Some(spec) = literal(self.s(start + 2)) {
                                self.bindings(a, eq, &spec);
                            }
                        }
                        if !matches!(name, "{" | "[")
                            && (self.s(i) != "const"
                                || self
                                    .constants
                                    .insert(name, ((start, end), *scopes.last().unwrap()))
                                    .is_some())
                        {
                            poisoned.insert(name);
                        }
                        if self.s(end) != "," {
                            break;
                        }
                        a = end + 1;
                    }
                }
                _ => (),
            }
        }
        for key in poisoned {
            self.constants.remove(key);
        }
        for i in 1..self.ts.len() {
            if self.s(i) != "=" {
                continue;
            }
            let open = if self.s(i + 2) == "(" { i + 2 } else { i + 4 };
            if self.s(open) == "(" && self.call(open).1 == "create" {
                let name = self.s(i - 1);
                self.aliases.insert(name, "require");
                let base = self
                    .parts((open + 1, self.ts[open].mate), ",")
                    .first()
                    .copied()
                    .unwrap_or_default();
                self.bases
                    .entry(name)
                    .and_modify(|b| *b = (0, 0))
                    .or_insert(base);
            }
        }
    }

    fn eval(&self, (a, b): Range, seen: &mut Vec<usize>, fuel: &mut usize) -> Vec<Part> {
        if a >= b || b > self.ts.len() || *fuel == 0 {
            return vec![Unknown];
        }
        *fuel -= 1;
        let s = self.s(a);
        if b == a + 1 {
            if let Some(v) = literal(s) {
                return vec![Lit(v)];
            }
            if s == "__dirname" {
                return vec![Base("dir")];
            }
            if s == "__filename" {
                return vec![Base("file")];
            }
            if let Some(&(range, (lo, hi))) = self.constants.get(s) {
                if a >= lo && b <= hi && !seen.contains(&range.0) {
                    seen.push(range.0);
                    let out = self.eval(range, seen, fuel);
                    seen.pop();
                    return out;
                }
            }
            return vec![Unknown];
        }
        if s == "(" && self.ts[a].mate == b - 1 {
            return self.eval((a + 1, b - 1), seen, fuel);
        }
        let terms = self.parts((a, b), "+");
        if terms.len() > 1 {
            return terms
                .into_iter()
                .flat_map(|r| self.eval(r, seen, fuel))
                .collect();
        }
        if s.starts_with('`') && s.ends_with("${") {
            let mut out = vec![];
            let mut at = a;
            while at < b {
                let part = self.s(at);
                let last = part.ends_with('`');
                if part.len() >= if last { 2 } else { 3 } {
                    let v = &part[1..part.len() - if last { 1 } else { 2 }];
                    if !v.is_empty() {
                        out.push(Lit(unescape(v)));
                    }
                }
                if last {
                    break;
                }
                let j = self.ts[at].mate;
                if j <= at || j >= b {
                    return vec![Unknown];
                }
                out.extend(self.eval((at + 1, j), seen, fuel));
                at = j;
            }
            return out;
        }
        if s == "import" && self.s(a + 2) == "meta" && b == a + 5 {
            return vec![match self.s(b - 1) {
                "dirname" => Base("dir"),
                "filename" | "url" => Base("file"),
                _ => Unknown,
            }];
        }
        if self.s(b - 1) != ")" {
            return vec![Unknown];
        }
        let open = self.ts[b - 1].mate;
        let (start, kind) = self.call(open);
        if start != a {
            return vec![Unknown];
        }
        let args = self.parts((open + 1, b - 1), ",");
        let arg = |i| args.get(i).copied().unwrap_or_default();
        match kind {
            "cwd" => vec![Base("root")],
            "file_url" => self.eval(arg(0), seen, fuel),
            "dirname" => {
                let mut v = self.eval(arg(0), seen, fuel);
                if v.iter().any(|x| matches!(x, Unknown)) {
                    return vec![Unknown];
                }
                if matches!(v.as_slice(), [Base("file")]) {
                    return vec![Base("dir")];
                }
                v.push(Lit("/..".into()));
                v
            }
            "url" => {
                let mut v = self.eval(arg(0), seen, fuel);
                if matches!(v.last(),Some(Lit(x)) if matches!(x.rsplit('/').next(),Some("."|"..")))
                {
                    v.push(Lit("/".into()));
                }
                if args.len() == 1 {
                    return v;
                }
                if !matches!(self.eval(arg(1), seen, fuel).as_slice(), [Base("file")]) {
                    return vec![Unknown];
                }
                let mut out = vec![Base("dir"), Lit("/".into())];
                out.extend(v);
                out
            }
            "join" | "resolve" => {
                let mut out = vec![];
                for r in args {
                    if matches!(self.s(r.0), "''" | "\"\"") {
                        continue;
                    }
                    if !out.is_empty() {
                        out.push(Lit("/".into()));
                    }
                    out.extend(self.eval(r, seen, fuel));
                }
                if kind == "resolve" {
                    while out.len() > 1 {
                        let Some(Lit(t)) = out.last_mut() else {
                            break;
                        };
                        t.truncate(t.trim_end_matches(['/', '\\']).len());
                        if !t.is_empty() {
                            break;
                        }
                        out.pop();
                    }
                }
                out
            }
            _ => vec![Unknown],
        }
    }
    fn evaluate(&self, range: Range) -> Vec<Part> {
        self.eval(range, &mut vec![], &mut 128)
    }
}

fn render(parts: &[Part]) -> String {
    parts
        .iter()
        .filter_map(|p| {
            if let Lit(s) = p {
                Some(s.as_str())
            } else {
                None
            }
        })
        .collect()
}
fn base<'a>(part: &Part, file: &'a str) -> &'a str {
    match part {
        Base("file") => file,
        Base("dir") => dirname(file),
        _ => "",
    }
}
fn analyze<'a>(r: &mut Reference, parts: &[Part], file: &'a str, mut dir: &'a str) {
    let module = matches!(r.kind.as_str(), "import" | "dynamic-import" | "require");
    let d = parts.iter().position(|p| matches!(p, Unknown));
    if d == Some(0) {
        let rest = &parts[1..];
        let end = rest
            .iter()
            .position(|p| matches!(p, Unknown))
            .unwrap_or(rest.len());
        if rest[..end].iter().any(|p| matches!(p, Base(_))) {
            return;
        }
        let s = render(&rest[..end]);
        let s = s.trim_start_matches(['/', '\\']);
        if s.is_empty() || s.starts_with(['?', '#']) || normalize(s).is_empty() {
            return;
        }
        if end == rest.len() {
            r.tails = both(dir, s);
        } else {
            r.slash = s.ends_with(['/', '\\']);
            r.prefixes = both(dir, s.trim_end_matches(['/', '\\']));
        }
        return;
    }
    let head = &parts[..d.unwrap_or(parts.len())];
    let value = render(head);
    let mut s = value.as_str();
    if matches!(head.first(), Some(Base(_))) {
        dir = base(&head[0], file);
        s = s.trim_start_matches(['/', '\\']);
    } else if module {
        if !s.starts_with("./")
            && !s.starts_with("../")
            && !s.starts_with(".\\")
            && !s.starts_with("..\\")
            && !(d.is_none() && matches!(s, "." | ".."))
        {
            return;
        }
    } else {
        if !s.is_empty() {
            if d.is_some() {
                r.prefixes = both(dir, s.trim_end_matches(['/', '\\']));
            } else {
                r.tails = both(dir, s);
            }
        }
        return;
    }
    if d.is_some() {
        r.slash = value.ends_with(['/', '\\']);
        r.prefixes = rel(dir, s.trim_end_matches(['/', '\\']))
            .into_iter()
            .collect();
    } else {
        r.target = rel(dir, s);
    }
}
fn javascript(
    text: &str,
    file: &str,
    line: usize,
    inline: bool,
    errors: &mut Vec<Value>,
) -> Vec<Reference> {
    let text = text.trim_start_matches('\u{feff}');
    let source = if inline {
        SourceType::mjs()
    } else {
        SourceType::from_path(file).unwrap_or(SourceType::mjs())
    };
    let alloc = Allocator::default();
    let parse = |ty| {
        Parser::new(&alloc, text, ty)
            .with_config(TokensParserConfig)
            .with_options(ParseOptions {
                allow_return_outside_function: true,
                ..Default::default()
            })
            .parse()
    };
    let mut parsed = parse(source);
    if parsed.panicked || !parsed.errors.is_empty() {
        parsed = parse(SourceType::tsx());
    }
    if parsed.panicked || !parsed.errors.is_empty() {
        let mut v = json!({"rule":"parse_failed","file":file,"error":parsed.errors.first().map(ToString::to_string)});
        if inline {
            v["line"] = json!(line);
            v["kind"] = json!("inline_script");
        }
        errors.push(v);
        return vec![];
    }
    let mut ctx = Context::default();
    ctx.ts.reserve(parsed.tokens.len());
    let mut opens = Vec::new();
    for t in &parsed.tokens {
        let at = t.start() as usize;
        let s = &text[at..t.end() as usize];
        let i = ctx.ts.len();
        let mut mate = i;
        // A middle token closes one substitution and opens the next.
        // Its forward mate wins, forming a head -> middle -> tail chain.
        if matches!(s, ")" | "]" | "}")
            || matches!(t.kind(), Kind::TemplateMiddle | Kind::TemplateTail)
        {
            if let Some(j) = opens.pop() {
                mate = j;
                ctx.ts[j].mate = i;
            }
        }
        if matches!(s, "(" | "[" | "{")
            || matches!(t.kind(), Kind::TemplateHead | Kind::TemplateMiddle)
        {
            opens.push(i);
        }
        ctx.ts.push(Tok {
            s,
            at,
            mate,
            newline: t.is_on_new_line(),
        });
    }
    ctx.collect();
    let mut refs = vec![];
    let mut positions = None;
    for (i, t) in ctx.ts.iter().enumerate() {
        let (start, end, kind, parts) = match t.s {
            "from" | "import" if i + 1 < ctx.ts.len() && ctx.before(i, 1) != "." => {
                let Some(v) = literal(ctx.s(i + 1)) else {
                    continue;
                };
                if !v.starts_with('.') {
                    continue;
                }
                let mut a = i;
                if t.s == "from" {
                    while a > 0 && !matches!(ctx.s(a), "import" | "export" | ";") {
                        a -= 1;
                    }
                    if !matches!(ctx.s(a), "import" | "export") {
                        continue;
                    }
                }
                (a, i + 2, "import", vec![Lit(v)])
            }
            "(" if i > 0 && t.mate > i + 1 => {
                let (start, role) = ctx.call(i);
                let kind = match role {
                    "require" | "dynamic-import" => role,
                    "url" => "url",
                    "fs_fn" | "join" | "resolve" => "path",
                    _ => continue,
                };
                let args = ctx.parts((i + 1, t.mate), ",");
                if role == "url" && args.len() < 2 {
                    continue;
                }
                let range = if matches!(role, "url" | "join" | "resolve") {
                    (start, t.mate + 1)
                } else {
                    args[0]
                };
                (start, t.mate + 1, kind, ctx.evaluate(range))
            }
            _ => continue,
        };
        let mut r = Reference {
            kind: kind.into(),
            ..Default::default()
        };
        let mut dir = dirname(file);
        let resolved;
        if kind == "require" && !matches!(parts.first(), Some(Base(_))) {
            let arg = ctx.bases.get(ctx.s(start)).copied().or_else(|| {
                if ctx.role(ctx.s(start)) == "create" && ctx.s(start + 1) == "(" {
                    Some((start + 2, ctx.ts[start + 1].mate))
                } else {
                    None
                }
            });
            if let Some((a, b)) = arg {
                let mut b = b;
                if b >= a + 2 && ctx.s(b - 1) == "href" {
                    b -= 2;
                }
                let base_parts = if ctx.s(a) == "pathToFileURL" && b >= a + 3 {
                    ctx.evaluate((a + 2, b - 1))
                } else {
                    ctx.evaluate((a, b))
                };
                if !matches!(base_parts.first(), Some(Base(_)))
                    || base_parts.iter().any(|p| matches!(p, Unknown))
                {
                    continue;
                }
                let s = render(&base_parts);
                let Some(path) = rel(
                    base(&base_parts[0], file),
                    s.trim_start_matches(['/', '\\']),
                ) else {
                    continue;
                };
                resolved = path;
                dir = if s.ends_with(['/', '\\']) {
                    &resolved
                } else {
                    dirname(&resolved)
                };
            }
        }
        analyze(&mut r, &parts, file, dir);
        if r.target.is_none() && r.tails.is_empty() && r.prefixes.is_empty() {
            continue;
        }
        let pos = ctx.ts[start].at;
        r.line = line - 1 + line_at(positions.get_or_insert_with(|| lines(text)), pos);
        r.raw = short(&text[pos..ctx.ts.get(end).map_or(text.len(), |t| t.at)]);
        refs.push(r);
    }
    refs
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(js: &str) -> Vec<Reference> {
        let mut errors = vec![];
        let refs = extract("experiences/test/server.mjs", js, &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
        refs
    }

    #[test]
    fn paths_with_aliases_and_automatic_semicolon_insertion() {
        let refs = parse(
            r#"
            import { join as combine } from 'node:path'
            const local = '../../tools/' +
                'private.js'
            require(local)
            const load = createRequire(import.meta.url)
            load('./a.cjs')
            combine(__dirname, '../../tools', 'task.js')
        "#,
        );
        let paths: Vec<_> = refs.iter().filter_map(|r| r.target.as_deref()).collect();
        assert_eq!(
            paths,
            [
                "tools/private.js",
                "experiences/test/a.cjs",
                "tools/task.js"
            ]
        );
    }

    #[test]
    fn nested_templates_and_windows_relative_specifiers() {
        for js in [
            r#"import(`${`./${'a'}`}/../../../tools/오리진.js`)"#,
            r#"path.join(__dirname, `${`./${'a'}`}/${'..'}/../../tools/오리진.js`)"#,
            r#"require('..\\..\\tools\\오리진.js')"#,
        ] {
            let refs = parse(js);
            assert!(
                refs.iter()
                    .any(|r| r.target.as_deref() == Some("tools/오리진.js")),
                "{js}: {refs:?}"
            );
        }
        let refs = parse(r#"import(`${`${({ value: 1 }).value}`}/tools/오리진.js`)"#);
        assert!(
            refs.iter()
                .any(|r| r.tails.iter().any(|s| s == "tools/오리진.js")),
            "{refs:?}"
        );
    }

    #[test]
    fn dynamic_prefixes_ignore_comments_and_quoted_calls() {
        let refs = parse(
            r#"
            // require('../../tools/fake')
            const text = "import('../../tools/fake')"
            import(`../../tools/${name}.mjs`)
        "#,
        );
        assert_eq!(refs.len(), 1);
        assert_eq!(refs[0].parent().unwrap(), "tools");
        assert!(refs[0].slash);
    }
}
