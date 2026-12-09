//! 순수 Rust 경량 YARA 호환 규칙 엔진(1단계).
//! `yara-x`는 wasmtime·protobuf 등 큰 전이 의존을 끌고 와 설치본·빌드가 무거워지므로, 1단계는 자주 쓰는 부분집합을 직접 구현한다:
//! `rule 이름 [: 태그] { meta: … strings: … condition: … }`, 글자열(nocase·wide·ascii·fullword·private), 16진수
//! (`??`, 반쪽 와일드카드, `[n-m]` 점프, `( a | b )` 대안), 정규식(`/…/is`), 조건식(and·or·not·괄호, `$a`, `#a`, `$a at N`,
//! `$a in (A..B)`, `any/all/none/N of them|($a*, $b)`, `filesize`, `uint8/16/32[be](off)`, 비교·정수 KB·MB).
//! 정규식은 `regex::bytes`(선형 시간)라 역추적 폭주가 없다.
use regex::bytes::Regex;
use std::time::Instant;

#[derive(Debug, Clone)]
pub struct Rule {
    pub name: String,
    pub tags: Vec<String>,
    pub meta: Vec<(String, String)>,
    /// `private rule`: 조건은 평가하지만 결과 목록에 넣지 않는다.
    pub private: bool,
    /// `global rule`: 충족하지 않으면 규칙 집합 전체가 아무것도 보고하지 않는다.
    pub global: bool,
    strings: Vec<Pattern>,
    cond: Expr,
}

#[derive(Debug, Clone)]
struct Pattern {
    id: String,
    /// (정규식, UTF-16LE 와이드 꼴인지). `ascii wide`면 두 개.
    res: Vec<(Regex, bool)>,
    fullword: bool,
}

#[derive(Debug, Clone)]
enum Expr {
    Bool(bool),
    Int(i64),
    Filesize,
    Str(usize),
    Count(usize),
    At(usize, Box<Expr>),
    In(usize, Box<Expr>, Box<Expr>),
    Uint(u8, bool, Box<Expr>),
    Cmp(String, Box<Expr>, Box<Expr>),
    Arith(char, Box<Expr>, Box<Expr>),
    And(Box<Expr>, Box<Expr>),
    Or(Box<Expr>, Box<Expr>),
    Not(Box<Expr>),
    Of(Quant, Vec<usize>),
}

#[derive(Debug, Clone)]
enum Quant {
    Any,
    All,
    None,
    N(i64),
}

#[derive(Debug, Clone)]
pub struct RuleSet {
    pub rules: Vec<Rule>,
    pub source_sha256: String,
}

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Ident(String),
    Str(String),
    Hex(String),
    Regex(String, String),
    Int(i64),
    Var(String),
    Count(String),
    Sym(String),
}

fn lex(src: &str) -> Result<Vec<Tok>, String> {
    let b: Vec<char> = src.chars().collect();
    let mut i = 0;
    let mut out = Vec::new();
    // 직전 의미 있는 토큰이 `=`이면 `{`는 16진수 문자열, `/`는 정규식 시작
    while i < b.len() {
        let c = b[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '/' && b.get(i + 1) == Some(&'/') {
            while i < b.len() && b[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if c == '/' && b.get(i + 1) == Some(&'*') {
            i += 2;
            while i + 1 < b.len() && !(b[i] == '*' && b[i + 1] == '/') {
                i += 1;
            }
            // 닫는 `*/`가 없으면 뒤의 규칙이 조용히 사라지므로 오류로 막는다
            if i + 1 >= b.len() {
                return Err("unterminated comment".into());
            }
            i += 2;
            continue;
        }
        let after_eq = matches!(out.last(), Some(Tok::Sym(s)) if s == "=");
        if c == '{' && after_eq {
            let start = i + 1;
            let mut depth = 0;
            i += 1;
            while i < b.len() && !(b[i] == '}' && depth == 0) {
                if b[i] == '(' {
                    depth += 1;
                }
                if b[i] == ')' {
                    depth -= 1;
                }
                i += 1;
            }
            if i >= b.len() {
                return Err("unterminated hex string".into());
            }
            out.push(Tok::Hex(b[start..i].iter().collect()));
            i += 1;
            continue;
        }
        if c == '/' && after_eq {
            let mut s = String::new();
            i += 1;
            while i < b.len() && b[i] != '/' {
                if b[i] == '\\' && i + 1 < b.len() {
                    s.push(b[i]);
                    s.push(b[i + 1]);
                    i += 2;
                    continue;
                }
                s.push(b[i]);
                i += 1;
            }
            if i >= b.len() {
                return Err("unterminated regex".into());
            }
            i += 1;
            let mut flags = String::new();
            while i < b.len() && b[i].is_ascii_alphabetic() {
                flags.push(b[i]);
                i += 1;
            }
            out.push(Tok::Regex(s, flags));
            continue;
        }
        if c == '"' {
            let mut s = String::new();
            i += 1;
            while i < b.len() && b[i] != '"' {
                if b[i] == '\\' && i + 1 < b.len() {
                    s.push('\\');
                    s.push(b[i + 1]);
                    i += 2;
                    continue;
                }
                s.push(b[i]);
                i += 1;
            }
            if i >= b.len() {
                return Err("unterminated string".into());
            }
            i += 1;
            out.push(Tok::Str(s));
            continue;
        }
        if c == '$' || c == '#' {
            let mut s = String::new();
            i += 1;
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == '_' || b[i] == '*') {
                s.push(b[i]);
                i += 1;
            }
            out.push(if c == '$' { Tok::Var(s) } else { Tok::Count(s) });
            continue;
        }
        if c.is_ascii_digit() {
            let mut s = String::new();
            while i < b.len() && (b[i].is_ascii_alphanumeric()) {
                s.push(b[i]);
                i += 1;
            }
            let (num, mult) = if let Some(x) = s.strip_suffix("KB") {
                (x.to_string(), 1024)
            } else if let Some(x) = s.strip_suffix("MB") {
                (x.to_string(), 1024 * 1024)
            } else {
                (s.clone(), 1)
            };
            let v = if let Some(h) = num.strip_prefix("0x") {
                i64::from_str_radix(h, 16)
            } else {
                num.parse::<i64>()
            }
            .map_err(|_| format!("bad number {s}"))?;
            out.push(Tok::Int(v * mult));
            continue;
        }
        if c.is_ascii_alphabetic() || c == '_' {
            let mut s = String::new();
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == '_') {
                s.push(b[i]);
                i += 1;
            }
            out.push(Tok::Ident(s));
            continue;
        }
        let two: String = b[i..(i + 2).min(b.len())].iter().collect();
        if ["==", "!=", "<=", ">=", ".."].contains(&two.as_str()) {
            out.push(Tok::Sym(two));
            i += 2;
            continue;
        }
        if "{}():=,<>+-|*".contains(c) {
            out.push(Tok::Sym(c.to_string()));
            i += 1;
            continue;
        }
        return Err(format!("unexpected character {c:?}"));
    }
    Ok(out)
}

fn unescape_text(s: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'\\' && i + 1 < b.len() {
            match b[i + 1] {
                b'n' => out.push(b'\n'),
                b't' => out.push(b'\t'),
                b'r' => out.push(b'\r'),
                b'\\' => out.push(b'\\'),
                b'"' => out.push(b'"'),
                b'x' if i + 3 < b.len() => {
                    let h = std::str::from_utf8(&b[i + 2..i + 4]).map_err(|_| "bad escape")?;
                    out.push(u8::from_str_radix(h, 16).map_err(|_| "bad hex escape")?);
                    i += 4;
                    continue;
                }
                x => return Err(format!("bad escape \\{}", x as char)),
            }
            i += 2;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    Ok(out)
}

fn byte_re(b: u8) -> String {
    format!("\\x{b:02X}")
}

fn hex_to_regex(h: &str) -> Result<String, String> {
    let t: Vec<char> = h.chars().filter(|c| !c.is_whitespace()).collect();
    let mut out = String::new();
    let mut i = 0;
    let mut atoms = 0;
    while i < t.len() {
        let c = t[i];
        match c {
            '[' => {
                let end = t[i..].iter().position(|&x| x == ']').ok_or("unterminated jump")? + i;
                let inner: String = t[i + 1..end].iter().collect();
                let num = |x: &str| -> Result<u32, String> {
                    if x.is_empty() || !x.chars().all(|c| c.is_ascii_digit()) {
                        return Err(format!("bad jump [{inner}]"));
                    }
                    x.parse::<u32>().map_err(|_| format!("bad jump [{inner}]"))
                };
                let (lo, hi) = match inner.split_once('-') {
                    Some((a, b)) => {
                        let lo = if a.trim().is_empty() { 0 } else { num(a.trim())? };
                        let hi = if b.trim().is_empty() { None } else { Some(num(b.trim())?) };
                        (lo, hi)
                    }
                    None => {
                        let n = num(inner.trim())?;
                        (n, Some(n))
                    }
                };
                if lo > 4096 || hi.is_some_and(|h| h < lo) {
                    return Err(format!("bad jump range [{inner}]"));
                }
                match hi {
                    Some(h) if h > 4096 => return Err("jump too large".into()),
                    Some(h) => out.push_str(&format!("(?s:.){{{lo},{h}}}")),
                    None => out.push_str(&format!("(?s:.){{{lo},4096}}")),
                }
                i = end + 1;
            }
            '(' => {
                out.push_str("(?:");
                i += 1;
            }
            ')' => {
                out.push(')');
                i += 1;
            }
            '|' => {
                out.push('|');
                i += 1;
            }
            _ => {
                let d = *t.get(i + 1).ok_or("odd hex digits")?;
                match (c, d) {
                    ('?', '?') => out.push_str("(?s:.)"),
                    ('?', x) => {
                        let lo = x.to_digit(16).ok_or("bad hex")? as u8;
                        out.push('[');
                        for hi in 0..16u8 {
                            out.push_str(&byte_re(hi << 4 | lo));
                        }
                        out.push(']');
                    }
                    (x, '?') => {
                        let hi = x.to_digit(16).ok_or("bad hex")? as u8;
                        out.push_str(&format!("[{}-{}]", byte_re(hi << 4), byte_re(hi << 4 | 0xF)));
                    }
                    (x, y) => {
                        let v = (x.to_digit(16).ok_or("bad hex")? << 4 | y.to_digit(16).ok_or("bad hex")?) as u8;
                        out.push_str(&byte_re(v));
                    }
                }
                atoms += 1;
                i += 2;
            }
        }
    }
    if atoms < 2 {
        return Err("hex string too short".into());
    }
    Ok(out)
}

struct P {
    t: Vec<Tok>,
    i: usize,
}

impl P {
    fn peek(&self) -> Option<&Tok> {
        self.t.get(self.i)
    }
    fn next(&mut self) -> Option<Tok> {
        let x = self.t.get(self.i).cloned();
        self.i += 1;
        x
    }
    fn sym(&mut self, s: &str) -> Result<(), String> {
        match self.next() {
            Some(Tok::Sym(x)) if x == s => Ok(()),
            other => Err(format!("expected {s}, got {other:?}")),
        }
    }
    fn is_sym(&self, s: &str) -> bool {
        matches!(self.peek(), Some(Tok::Sym(x)) if x == s)
    }
    fn is_ident(&self, s: &str) -> bool {
        matches!(self.peek(), Some(Tok::Ident(x)) if x == s)
    }
}

fn var_index(strings: &[Pattern], name: &str) -> Result<Vec<usize>, String> {
    if let Some(prefix) = name.strip_suffix('*') {
        let v: Vec<usize> = strings.iter().enumerate().filter(|(_, s)| s.id.starts_with(prefix)).map(|(i, _)| i).collect();
        if v.is_empty() {
            return Err(format!("no strings match ${name}"));
        }
        Ok(v)
    } else {
        strings.iter().position(|s| s.id == name).map(|i| vec![i]).ok_or(format!("undefined string ${name}"))
    }
}

fn parse_expr(p: &mut P, s: &[Pattern]) -> Result<Expr, String> {
    let mut l = parse_and(p, s)?;
    while p.is_ident("or") {
        p.next();
        let r = parse_and(p, s)?;
        l = Expr::Or(Box::new(l), Box::new(r));
    }
    Ok(l)
}

fn parse_and(p: &mut P, s: &[Pattern]) -> Result<Expr, String> {
    let mut l = parse_not(p, s)?;
    while p.is_ident("and") {
        p.next();
        let r = parse_not(p, s)?;
        l = Expr::And(Box::new(l), Box::new(r));
    }
    Ok(l)
}

fn parse_not(p: &mut P, s: &[Pattern]) -> Result<Expr, String> {
    if p.is_ident("not") {
        p.next();
        return Ok(Expr::Not(Box::new(parse_not(p, s)?)));
    }
    let l = parse_arith(p, s)?;
    if let Some(Tok::Sym(op)) = p.peek() {
        if ["==", "!=", "<", "<=", ">", ">="].contains(&op.as_str()) {
            let op = op.clone();
            p.next();
            let r = parse_arith(p, s)?;
            return Ok(Expr::Cmp(op, Box::new(l), Box::new(r)));
        }
    }
    Ok(l)
}

fn parse_arith(p: &mut P, s: &[Pattern]) -> Result<Expr, String> {
    let mut l = parse_primary(p, s)?;
    while p.is_sym("+") || p.is_sym("-") {
        let op = if p.is_sym("+") { '+' } else { '-' };
        p.next();
        let r = parse_primary(p, s)?;
        l = Expr::Arith(op, Box::new(l), Box::new(r));
    }
    Ok(l)
}

fn parse_set(p: &mut P, s: &[Pattern]) -> Result<Vec<usize>, String> {
    if p.is_ident("them") {
        p.next();
        return Ok((0..s.len()).collect());
    }
    p.sym("(")?;
    let mut v = Vec::new();
    loop {
        match p.next() {
            Some(Tok::Var(n)) => v.extend(var_index(s, &n)?),
            other => return Err(format!("expected string in set, got {other:?}")),
        }
        if p.is_sym(",") {
            p.next();
            continue;
        }
        p.sym(")")?;
        break;
    }
    Ok(v)
}

fn parse_primary(p: &mut P, s: &[Pattern]) -> Result<Expr, String> {
    match p.next() {
        Some(Tok::Sym(x)) if x == "(" => {
            let e = parse_expr(p, s)?;
            p.sym(")")?;
            Ok(e)
        }
        Some(Tok::Ident(x)) if x == "true" => Ok(Expr::Bool(true)),
        Some(Tok::Ident(x)) if x == "false" => Ok(Expr::Bool(false)),
        Some(Tok::Ident(x)) if x == "filesize" => Ok(Expr::Filesize),
        Some(Tok::Ident(x)) if x == "any" || x == "all" || x == "none" => {
            if !p.is_ident("of") {
                return Err("expected of".into());
            }
            p.next();
            let set = parse_set(p, s)?;
            Ok(Expr::Of(if x == "any" { Quant::Any } else if x == "all" { Quant::All } else { Quant::None }, set))
        }
        Some(Tok::Ident(x)) if x.starts_with("uint") => {
            let (w, be) = match x.as_str() {
                "uint8" => (1, false),
                "uint16" => (2, false),
                "uint32" => (4, false),
                "uint16be" => (2, true),
                "uint32be" => (4, true),
                _ => return Err(format!("unknown function {x}")),
            };
            p.sym("(")?;
            let e = parse_arith(p, s)?;
            p.sym(")")?;
            Ok(Expr::Uint(w, be, Box::new(e)))
        }
        Some(Tok::Int(n)) => {
            if p.is_ident("of") {
                p.next();
                let set = parse_set(p, s)?;
                // `0 of them`은 「하나 이상」이 아니라 「정확히 0개」(YARA 의미) — N(0)이면 늘 참이 된다
                let q = if n == 0 { Quant::None } else { Quant::N(n) };
                return Ok(Expr::Of(q, set));
            }
            Ok(Expr::Int(n))
        }
        Some(Tok::Var(n)) => {
            let idx = *var_index(s, &n)?.first().ok_or("bad var")?;
            if p.is_ident("at") {
                p.next();
                return Ok(Expr::At(idx, Box::new(parse_arith(p, s)?)));
            }
            if p.is_ident("in") {
                p.next();
                p.sym("(")?;
                let a = parse_arith(p, s)?;
                p.sym("..")?;
                let b = parse_arith(p, s)?;
                p.sym(")")?;
                return Ok(Expr::In(idx, Box::new(a), Box::new(b)));
            }
            Ok(Expr::Str(idx))
        }
        Some(Tok::Count(n)) => Ok(Expr::Count(*var_index(s, &n)?.first().ok_or("bad count")?)),
        other => Err(format!("unexpected token {other:?}")),
    }
}

fn compile_pattern(id: String, value: Tok, mods: &[String]) -> Result<Pattern, String> {
    let has = |m: &str| mods.iter().any(|x| x == m);
    let fullword = has("fullword");
    let srcs: Vec<(String, bool)> = match value {
        Tok::Str(s) => {
            let bytes = unescape_text(&s)?;
            if bytes.is_empty() {
                return Err("empty string".into());
            }
            let flag = if has("nocase") { "(?i-u)" } else { "(?-u)" };
            let ascii: String = bytes.iter().map(|&b| byte_re(b)).collect();
            let wide: String = bytes.iter().map(|&b| format!("{}\\x00", byte_re(b))).collect();
            match (has("wide"), has("ascii")) {
                (true, true) => vec![(format!("{flag}{ascii}"), false), (format!("{flag}{wide}"), true)],
                (true, false) => vec![(format!("{flag}{wide}"), true)],
                _ => vec![(format!("{flag}{ascii}"), false)],
            }
        }
        Tok::Hex(h) => {
            // 16진수 문자열은 YARA에서도 `private`만 허용한다. 다른 수식어를 조용히 무시하면 규칙 의도와 다르게 돈다
            if let Some(m) = mods.iter().find(|m| m.as_str() != "private") {
                return Err(format!("${id}: modifier {m} not supported for hex strings"));
            }
            vec![(format!("(?-u){}", hex_to_regex(&h)?), false)]
        }
        Tok::Regex(r, flags) => {
            // 정규식의 wide(UTF-16LE 변환)는 1단계에서 구현하지 않는다 — 무시하면 와이드 본문을 놓치므로 오류
            if has("wide") {
                return Err(format!("${id}: modifier wide not supported for regex"));
            }
            if let Some(x) = flags.chars().find(|c| !matches!(c, 'i' | 's')) {
                return Err(format!("${id}: unsupported regex flag {x}"));
            }
            let mut f = String::from("-u");
            if flags.contains('i') || has("nocase") {
                f.insert(0, 'i');
            }
            if flags.contains('s') {
                f.insert(0, 's');
            }
            vec![(format!("(?{f}){r}"), false)]
        }
        other => return Err(format!("bad string value {other:?}")),
    };
    let mut res = Vec::with_capacity(srcs.len());
    for (src, wide) in srcs {
        let re = regex::bytes::RegexBuilder::new(&src).size_limit(8 << 20).build().map_err(|e| format!("${id}: {e}"))?;
        res.push((re, wide));
    }
    Ok(Pattern { id, res, fullword })
}

/// 규칙 원문을 컴파일한다. 하나라도 틀리면 전체 실패(기존 규칙 유지는 호출부 책임).
pub fn compile(src: &str) -> Result<RuleSet, String> {
    let toks = lex(src)?;
    let mut p = P { t: toks, i: 0 };
    let mut rules = Vec::new();
    while p.peek().is_some() {
        // 선택 수식어(YARA 의미: private = 보고 제외, global = 미충족 시 전체 제외)
        let (mut private, mut global) = (false, false);
        while p.is_ident("private") || p.is_ident("global") {
            if p.is_ident("private") {
                private = true;
            } else {
                global = true;
            }
            p.next();
        }
        if !p.is_ident("rule") {
            return Err(format!("expected rule, got {:?}", p.peek()));
        }
        p.next();
        let name = match p.next() {
            Some(Tok::Ident(n)) => n,
            other => return Err(format!("expected rule name, got {other:?}")),
        };
        if rules.iter().any(|r: &Rule| r.name == name) {
            return Err(format!("duplicate rule {name}"));
        }
        let mut tags = Vec::new();
        if p.is_sym(":") {
            p.next();
            while let Some(Tok::Ident(t)) = p.peek().cloned() {
                tags.push(t);
                p.next();
            }
        }
        p.sym("{")?;
        let mut meta = Vec::new();
        let mut strings: Vec<Pattern> = Vec::new();
        let mut cond = None;
        loop {
            match p.next() {
                Some(Tok::Ident(sec)) if sec == "meta" => {
                    p.sym(":")?;
                    while let Some(Tok::Ident(k)) = p.peek().cloned() {
                        if ["strings", "condition"].contains(&k.as_str()) && matches!(p.t.get(p.i + 1), Some(Tok::Sym(c)) if c == ":") {
                            break;
                        }
                        p.next();
                        p.sym("=")?;
                        let v = match p.next() {
                            Some(Tok::Str(s)) => s,
                            Some(Tok::Int(n)) => n.to_string(),
                            Some(Tok::Ident(b)) => b,
                            other => return Err(format!("bad meta value {other:?}")),
                        };
                        meta.push((k, v));
                    }
                }
                Some(Tok::Ident(sec)) if sec == "strings" => {
                    p.sym(":")?;
                    while let Some(Tok::Var(id)) = p.peek().cloned() {
                        p.next();
                        p.sym("=")?;
                        let value = p.next().ok_or("missing string value")?;
                        let mut mods = Vec::new();
                        while let Some(Tok::Ident(m)) = p.peek().cloned() {
                            if !["nocase", "wide", "ascii", "fullword", "private"].contains(&m.as_str()) {
                                break;
                            }
                            mods.push(m);
                            p.next();
                        }
                        if strings.iter().any(|s| s.id == id) {
                            return Err(format!("duplicate string ${id}"));
                        }
                        strings.push(compile_pattern(id, value, &mods)?);
                    }
                }
                Some(Tok::Ident(sec)) if sec == "condition" => {
                    if cond.is_some() {
                        // 두 번째 condition이 앞의 것을 조용히 덮어쓰지 않게 막는다
                        return Err(format!("rule {name} has duplicate condition"));
                    }
                    p.sym(":")?;
                    cond = Some(parse_expr(&mut p, &strings)?);
                }
                Some(Tok::Sym(x)) if x == "}" => break,
                other => return Err(format!("unexpected in rule {name}: {other:?}")),
            }
        }
        let cond = cond.ok_or(format!("rule {name} has no condition"))?;
        rules.push(Rule { name, tags, meta, private, global, strings, cond });
    }
    if rules.is_empty() {
        return Err("no rules".into());
    }
    Ok(RuleSet { rules, source_sha256: crate::util::sha256_hex(src.as_bytes()) })
}

/// 글자열 하나에서 모으는 일치 위치 상한(YARA 기본과 같은 100만). 넘으면 결과를 「확인하지 못함」으로 표시한다.
const MAX_MATCHES: usize = 1_000_000;

struct Ctx<'a> {
    data: &'a [u8],
    filesize: i64,
    hits: Vec<Vec<usize>>,
}

/// fullword의 낱말 글자. YARA 표준대로 영문자·숫자만이고 밑줄은 경계다(`_IEX_`의 `IEX`는 낱말).
fn word(b: u8) -> bool {
    b.is_ascii_alphanumeric()
}

/// fullword 경계. 와이드 꼴은 UTF-16LE 코드 단위(앞 2바이트 `글자, 00`, 뒤 2바이트 `글자, 00`)로 본다.
fn fullword_ok(data: &[u8], start: usize, end: usize, wide: bool) -> bool {
    if wide {
        let left_word = start >= 2 && data[start - 1] == 0 && word(data[start - 2]);
        let right_word = data.get(end).is_some_and(|&b| word(b)) && data.get(end + 1) == Some(&0);
        !left_word && !right_word
    } else {
        (start == 0 || !word(data[start - 1])) && (end == data.len() || !word(data[end]))
    }
}

/// 글자열 하나의 모든 일치 시작 위치(겹치는 일치 포함, 정렬·중복 제거).
/// 돌려주는 bool은 상한(MAX_MATCHES) 또는 기한에 걸려 위치를 다 모으지 못했는지.
fn find_all(p: &Pattern, data: &[u8], deadline: Option<Instant>) -> (Vec<usize>, bool) {
    let mut out = Vec::new();
    let mut incomplete = false;
    'res: for (re, wide) in &p.res {
        let mut pos = 0usize;
        let mut steps = 0u32;
        while pos <= data.len() {
            steps = steps.wrapping_add(1);
            if steps.is_multiple_of(1024) && deadline.is_some_and(|d| Instant::now() > d) {
                incomplete = true;
                break 'res;
            }
            let Some(m) = re.find_at(data, pos) else { break };
            if !p.fullword || fullword_ok(data, m.start(), m.end(), *wide) {
                if out.len() >= MAX_MATCHES {
                    incomplete = true;
                    break 'res;
                }
                out.push(m.start());
            }
            pos = m.start() + 1;
        }
    }
    out.sort_unstable();
    out.dedup();
    (out, incomplete)
}

/// 조건식이 글자열 `i`의 개수(`#a`)나 위치(`$a at`, `$a in`)를 쓰는지.
fn needs_positions(e: &Expr, i: usize) -> bool {
    match e {
        Expr::Count(x) => *x == i,
        Expr::At(x, a) => *x == i || needs_positions(a, i),
        Expr::In(x, a, b) => *x == i || needs_positions(a, i) || needs_positions(b, i),
        Expr::Uint(_, _, a) | Expr::Not(a) => needs_positions(a, i),
        Expr::Cmp(_, a, b) | Expr::Arith(_, a, b) | Expr::And(a, b) | Expr::Or(a, b) => needs_positions(a, i) || needs_positions(b, i),
        Expr::Bool(_) | Expr::Int(_) | Expr::Filesize | Expr::Str(_) | Expr::Of(..) => false,
    }
}

/// 규칙 집합 검사 결과. `incomplete`면 일치 상한·기한 때문에 일부 규칙을 정확히 평가하지 못했다(「확인하지 못함」).
/// 기한 때문이면 `timed_out`, 일치 위치 상한(MAX_MATCHES) 때문에 규칙을 보류했으면 `match_limited`도 선다.
#[derive(Debug, Clone, Default)]
pub struct ScanOutcome {
    pub hits: Vec<Hit>,
    pub incomplete: bool,
    pub timed_out: bool,
    pub match_limited: bool,
}

fn eval_int(e: &Expr, c: &Ctx) -> Option<i64> {
    match e {
        Expr::Int(n) => Some(*n),
        Expr::Filesize => Some(c.filesize),
        Expr::Count(i) => Some(c.hits[*i].len() as i64),
        Expr::Arith(op, a, b) => {
            let (a, b) = (eval_int(a, c)?, eval_int(b, c)?);
            Some(if *op == '+' { a.saturating_add(b) } else { a.saturating_sub(b) })
        }
        Expr::Uint(w, be, off) => {
            let o = eval_int(off, c)?;
            if o < 0 {
                return None;
            }
            let o = o as usize;
            let s = c.data.get(o..o + *w as usize)?;
            let mut v: i64 = 0;
            if *be {
                for &x in s {
                    v = v << 8 | x as i64;
                }
            } else {
                for &x in s.iter().rev() {
                    v = v << 8 | x as i64;
                }
            }
            Some(v)
        }
        _ => None,
    }
}

/// 조건식을 삼값(참·거짓·미정)으로 평가한다. 파일 범위 밖 정수 읽기가 낀 식은 미정(None)이고 `not`을 붙여도 미정이다.
/// `and`는 하나라도 거짓이면 거짓, `or`는 하나라도 참이면 참, 그 밖에 미정이 끼면 미정. 규칙은 참일 때만 일치한다.
fn eval(e: &Expr, c: &Ctx) -> Option<bool> {
    match e {
        Expr::Bool(b) => Some(*b),
        Expr::Str(i) => Some(!c.hits[*i].is_empty()),
        Expr::At(i, off) => {
            let o = eval_int(off, c)?;
            Some(usize::try_from(o).is_ok_and(|o| c.hits[*i].binary_search(&o).is_ok()))
        }
        Expr::In(i, a, b) => {
            let (a, b) = (eval_int(a, c)?, eval_int(b, c)?);
            Some(c.hits[*i].iter().any(|&h| (h as i64) >= a && (h as i64) <= b))
        }
        Expr::Cmp(op, a, b) => {
            let (a, b) = (eval_int(a, c)?, eval_int(b, c)?);
            Some(match op.as_str() {
                "==" => a == b,
                "!=" => a != b,
                "<" => a < b,
                "<=" => a <= b,
                ">" => a > b,
                ">=" => a >= b,
                _ => false,
            })
        }
        Expr::And(a, b) => match eval(a, c) {
            Some(false) => Some(false),
            l => match (l, eval(b, c)) {
                (_, Some(false)) => Some(false),
                (Some(true), Some(true)) => Some(true),
                _ => None,
            },
        },
        Expr::Or(a, b) => match eval(a, c) {
            Some(true) => Some(true),
            l => match (l, eval(b, c)) {
                (_, Some(true)) => Some(true),
                (Some(false), Some(false)) => Some(false),
                _ => None,
            },
        },
        Expr::Not(a) => eval(a, c).map(|v| !v),
        Expr::Of(q, set) => {
            let n = set.iter().filter(|&&i| !c.hits[i].is_empty()).count() as i64;
            Some(match q {
                Quant::Any => n >= 1,
                Quant::All => n == set.len() as i64,
                Quant::None => n == 0,
                Quant::N(k) => n >= *k,
            })
        }
        Expr::Int(n) => Some(*n != 0),
        _ => eval_int(e, c).map(|v| v != 0),
    }
}

#[derive(Debug, Clone)]
pub struct Hit {
    pub rule: String,
    pub severity: String,
    pub description: String,
}

impl RuleSet {
    pub fn count(&self) -> usize {
        self.rules.len()
    }

    /// 버퍼 하나를 검사한다. `filesize`는 전체 파일 크기(부분 검사 때 버퍼보다 클 수 있음).
    pub fn scan(&self, data: &[u8], filesize: u64) -> Vec<Hit> {
        self.scan_with(data, filesize, None).hits
    }

    /// 기한이 있는 검사. 기한을 넘기면 그때까지 **완전히 평가한** 규칙의 일치만 유지하고 `timed_out`·`incomplete`를 세운다.
    /// 기한·일치 상한 때문에 불완전하게 평가한 규칙은 참이 나와도 `hits`에 넣지 않고 `incomplete`만 세운다.
    pub fn scan_with(&self, data: &[u8], filesize: u64, deadline: Option<Instant>) -> ScanOutcome {
        let mut out = ScanOutcome::default();
        // global 규칙이 먼저 모두 충족해야 나머지를 보고한다
        let mut order: Vec<&Rule> = self.rules.iter().filter(|r| r.global).collect();
        order.extend(self.rules.iter().filter(|r| !r.global));
        let mut hits = Vec::new();
        for r in order {
            if deadline.is_some_and(|d| Instant::now() > d) {
                out.timed_out = true;
                out.incomplete = true;
                if r.global {
                    // 남은 global을 확정하지 못했으므로 앞서 참이던 global도 확정 결과로 올리지 않는다
                    return out;
                }
                break;
            }
            let mut rule_incomplete = false;
            let mut strs: Vec<Vec<usize>> = Vec::with_capacity(r.strings.len());
            for (i, p) in r.strings.iter().enumerate() {
                // 글자열 검색 전 기한 확인: 이미 넘었으면 이 규칙은 평가하지 못한 것이다
                if deadline.is_some_and(|d| Instant::now() > d) {
                    out.timed_out = true;
                    rule_incomplete = true;
                    break;
                }
                let (v, inc) = find_all(p, data, deadline);
                if inc {
                    if deadline.is_some_and(|d| Instant::now() > d) {
                        // 기한에 걸려 위치를 다 찾지 못함: 이 규칙의 판정(참·거짓 모두)은 믿을 수 없다
                        out.timed_out = true;
                        rule_incomplete = true;
                    } else if needs_positions(&r.cond, i) {
                        // 일치 상한: 존재 여부는 정확하지만 개수·위치 조건은 정확하지 않다
                        out.match_limited = true;
                        rule_incomplete = true;
                    }
                }
                strs.push(v);
            }
            // 글자열 검색 뒤 기한 확인(마지막 글자열이 기한 직전에 끝난 경우 포함)
            if !r.strings.is_empty() && deadline.is_some_and(|d| Instant::now() > d) {
                out.timed_out = true;
                rule_incomplete = true;
            }
            if rule_incomplete {
                // 불완전한 평가는 거짓 판정뿐 아니라 `not $a`·`#a < N` 같은 참 판정도 거짓 양성일 수 있다.
                // 따라서 결과와 무관하게 「확인하지 못함」으로 표시하고, 이 규칙의 일치는 확정 결과에 넣지 않는다.
                out.incomplete = true;
                if r.global {
                    // global을 확정하지 못하면 나머지 규칙의 보고 여부도 확정할 수 없다
                    out.hits = Vec::new();
                    return out;
                }
                // 기한 초과면 다음 반복 첫머리에서 멈춘다
                continue;
            }
            let c = Ctx { data, filesize: filesize as i64, hits: strs };
            let matched = eval(&r.cond, &c) == Some(true);
            if r.global && !matched {
                out.hits = Vec::new();
                return out;
            }
            if matched && !r.private {
                let get = |k: &str| r.meta.iter().find(|(a, _)| a == k).map(|(_, v)| v.clone());
                hits.push(Hit { rule: r.name.clone(), severity: get("severity").unwrap_or_else(|| "danger".into()), description: get("description").unwrap_or_default() });
            }
        }
        // 마지막 조건 평가가 기한을 넘겼을 수도 있으므로 돌려주기 직전에 한 번 더 확인한다
        if deadline.is_some_and(|d| Instant::now() > d) {
            out.timed_out = true;
            out.incomplete = true;
        }
        out.hits = hits;
        out
    }
}

/// 내장 기본 규칙(자체 작성, Apache-2.0).
pub const BUILTIN_RULES: &str = include_str!("../../../rules/synk-core.yar");

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn compile_and_match() {
        let rs = compile(
            r#"rule T : test { meta: severity = "caution" strings: $a = "hello" nocase $b = { 4D 5A ?? [0-2] 90 ( 01 | 02 ) } $c = /ab+c/ $w = "hi" wide condition: ($a and #c >= 2) or ($b at 0 and uint16(0) == 0x5A4D) or $w }"#,
        )
        .unwrap();
        assert_eq!(rs.scan(b"xx HeLLo abc abbc", 17).len(), 1);
        assert_eq!(rs.scan(b"MZ\x00\x90\x02", 5).len(), 1);
        assert_eq!(rs.scan(b"h\x00i\x00", 4).len(), 1);
        assert!(rs.scan(b"nothing", 7).is_empty());
        assert!(compile("rule X { condition: $nope }").is_err());
        assert!(compile("rule X { strings: $a = { 4 } condition: $a }").is_err());
        let b = compile(BUILTIN_RULES).unwrap();
        assert!(b.count() >= 10);
    }

    #[test]
    fn builtin_has_all_required_rules() {
        let b = compile(BUILTIN_RULES).unwrap();
        let names: Vec<&str> = b.rules.iter().map(|r| r.name.as_str()).collect();
        for n in [
            "SYNK_EICAR_Test_File",
            "SYNK_PowerShell_Download_Cradle",
            "SYNK_PowerShell_Hidden_Encoded",
            "SYNK_Mshta_Inline_Script",
            "SYNK_Certutil_Download",
            "SYNK_Infostealer_Browser_Credentials",
            "SYNK_HTA_Shell_Exec",
            "SYNK_VBS_Downloader",
            "SYNK_Defender_Tamper",
            "SYNK_LNK_Script_Launcher",
            "SYNK_JS_Packed_Eval",
            "SYNK_Ransom_Note_Shadow_Delete",
        ] {
            assert!(names.contains(&n), "missing builtin rule {n}");
        }
        assert_eq!(b.count(), 12);
        assert!(b.rules.iter().all(|r| !r.private && !r.global));
    }

    #[test]
    fn overlapping_matches_are_counted() {
        let rs = compile(r#"rule O { strings: $a = "aa" condition: #a == 2 and $a at 0 and $a at 1 }"#).unwrap();
        assert_eq!(rs.scan(b"aaa", 3).len(), 1);
        let rs = compile(r#"rule O { strings: $a = "aa" condition: #a == 3 }"#).unwrap();
        assert_eq!(rs.scan(b"aaaa", 4).len(), 1);
        let rs = compile(r#"rule O { strings: $a = { 41 41 } condition: $a at 1 }"#).unwrap();
        assert_eq!(rs.scan(b"AAA", 3).len(), 1);
    }

    #[test]
    fn match_cap_marks_incomplete_only_for_counts() {
        let data = vec![b'a'; MAX_MATCHES + 10];
        let rs = compile(r#"rule C { strings: $a = "a" condition: #a > 2000000 }"#).unwrap();
        let o = rs.scan_with(&data, data.len() as u64, None);
        assert!(o.hits.is_empty());
        assert!(o.incomplete, "count beyond cap must not be a confident ok");
        let rs = compile(r#"rule E { strings: $a = "a" $b = "zzz" condition: $b and $a }"#).unwrap();
        let o = rs.scan_with(&data, data.len() as u64, None);
        assert!(!o.incomplete, "existence is exact even when the cap is hit");
    }

    #[test]
    fn deadline_keeps_found_hits() {
        let rs = compile(r#"rule A { strings: $a = "x" condition: $a } rule B { strings: $b = "y" condition: $b }"#).unwrap();
        let past = Instant::now() - std::time::Duration::from_secs(1);
        let o = rs.scan_with(b"xy", 2, Some(past));
        assert!(o.timed_out && o.incomplete);
        let o = rs.scan_with(b"xy", 2, Some(Instant::now() + std::time::Duration::from_secs(5)));
        assert_eq!(o.hits.len(), 2);
        assert!(!o.incomplete);
    }

    #[test]
    fn wide_fullword_uses_utf16_boundaries() {
        let rs = compile(r#"rule W { strings: $a = "IEX" fullword wide condition: $a }"#).unwrap();
        // 앞에 UTF-16 글자 'x'가 붙으면 낱말 일부
        assert!(rs.scan(b"x\x00I\x00E\x00X\x00", 8).is_empty());
        // 뒤에 UTF-16 글자가 붙어도 낱말 일부
        assert!(rs.scan(b"I\x00E\x00X\x00a\x00", 8).is_empty());
        // 공백으로 나뉘면 낱말
        assert_eq!(rs.scan(b" \x00I\x00E\x00X\x00 \x00", 10).len(), 1);
        assert_eq!(rs.scan(b"I\x00E\x00X\x00", 6).len(), 1);
        // ascii 꼴은 바이트 경계
        let rs = compile(r#"rule A { strings: $a = "IEX" fullword ascii wide condition: $a }"#).unwrap();
        assert!(rs.scan(b"xIEX", 4).is_empty());
        assert_eq!(rs.scan(b"(IEX)", 5).len(), 1);
        assert_eq!(rs.scan(b"(\x00I\x00E\x00X\x00)\x00", 10).len(), 1);
    }

    #[test]
    fn private_and_global_rules() {
        let rs = compile(r#"private rule P { strings: $a = "abc" condition: $a } rule R { strings: $a = "abc" condition: $a }"#).unwrap();
        let h = rs.scan(b"abc", 3);
        assert_eq!(h.iter().map(|x| x.rule.as_str()).collect::<Vec<_>>(), vec!["R"]);
        let rs = compile(r#"global rule G { condition: filesize < 10 } rule R { strings: $a = "abc" condition: $a }"#).unwrap();
        assert_eq!(rs.scan(b"abc", 3).iter().map(|x| x.rule.as_str()).collect::<Vec<_>>(), vec!["G", "R"]);
        assert!(rs.scan(b"abc", 100).is_empty(), "failed global rule suppresses every rule");
        let rs = compile(r#"global private rule G { condition: filesize < 10 } rule R { strings: $a = "abc" condition: $a }"#).unwrap();
        assert_eq!(rs.scan(b"abc", 3).iter().map(|x| x.rule.as_str()).collect::<Vec<_>>(), vec!["R"]);
    }

    #[test]
    fn hex_jump_parse_errors() {
        assert!(compile("rule X { strings: $a = { 41 [x-2] 42 } condition: $a }").is_err());
        assert!(compile("rule X { strings: $a = { 41 [1-y] 42 } condition: $a }").is_err());
        assert!(compile("rule X { strings: $a = { 41 [3-1] 42 } condition: $a }").is_err());
        assert!(compile("rule X { strings: $a = { 41 [z] 42 } condition: $a }").is_err());
        let rs = compile("rule X { strings: $a = { 41 [1-2] 42 } condition: $a }").unwrap();
        assert_eq!(rs.scan(b"A..B", 4).len(), 1);
        let rs = compile("rule X { strings: $a = { 41 [-] 42 } condition: $a }").unwrap();
        assert_eq!(rs.scan(b"A....B", 6).len(), 1);
        let rs = compile("rule X { strings: $a = { 41 [2-] 42 } condition: $a }").unwrap();
        assert!(rs.scan(b"A.B", 3).is_empty());
    }

    // B1: 불완전 평가(기한·상한)의 참 판정은 확정 결과에 넣지 않고 incomplete를 무조건 세운다
    #[test]
    fn incomplete_rule_never_reports_hit() {
        // 상한에 걸린 개수 조건이 참으로 나와도(거짓 양성 가능) 확정 일치로 보고하지 않는다
        let data = vec![b'a'; MAX_MATCHES + 10];
        let rs = compile(r#"rule C { strings: $a = "a" condition: #a < 2000000 }"#).unwrap();
        let o = rs.scan_with(&data, data.len() as u64, None);
        assert!(o.hits.is_empty(), "truncated count must not yield a confirmed hit");
        assert!(o.incomplete);
        assert!(!o.timed_out);
        // 기한이 이미 지났으면 `not $a`처럼 참이 될 조건도 보고하지 않는다
        let rs = compile(r#"rule N { strings: $a = "zz" condition: not $a }"#).unwrap();
        let past = Instant::now() - std::time::Duration::from_secs(1);
        let o = rs.scan_with(b"xx", 2, Some(past));
        assert!(o.hits.is_empty() && o.incomplete && o.timed_out);
        // 기한 안이면 정상 보고
        let o = rs.scan_with(b"xx", 2, Some(Instant::now() + std::time::Duration::from_secs(5)));
        assert_eq!(o.hits.len(), 1);
        assert!(!o.incomplete && !o.timed_out);
        // global 규칙이 불완전하면 전체 결과를 확정하지 않는다
        let rs = compile(r#"global rule G { strings: $a = "a" condition: #a < 2000000 } rule R { condition: true }"#).unwrap();
        let o = rs.scan_with(&data, data.len() as u64, None);
        assert!(o.hits.is_empty() && o.incomplete);
    }

    // 파일 범위 밖 읽기는 미정이고, 미정의 부정도 참이 아니다
    #[test]
    fn undefined_reads_stay_undefined_under_negation() {
        let m = |cond: &str, data: &[u8]| !compile(&format!("rule U {{ strings: $a = \"ab\" condition: {cond} }}")).unwrap().scan(data, data.len() as u64).is_empty();
        for cond in [
            "uint32(0) == 1", "not (uint32(0) == 1)", "not uint32(0) == 1", "not not (uint32(0) == 1)", "uint32(0) != 1", "not uint32(0)",
            "not (uint32(0) == 1 and $a)", "not (uint32(0) == 1 or not $a)", "$a and not (uint16(100) == 0x5A4D)", "not ($a at uint32(0))", "not ($a in (0..uint32(0)))", "uint8(0 - 1) != 5",
        ] {
            assert!(!m(cond, b"ab"), "{cond}");
        }
        // 한쪽이 정해지면 and·or는 미정과 상관없이 정해진다
        for cond in ["uint32(0) == 1 or $a", "$a or uint32(0) == 1", "not (uint32(0) == 1 and not $a)", "not (not $a and uint32(0) == 1)"] {
            assert!(m(cond, b"ab"), "{cond}");
        }
        assert!(m("not (uint16(0) == 0x5A4D)", b"ab"), "범위 안이면 부정이 그대로 참");
        assert!(!m("$a at 0 - 1", b"ab"));
    }

    #[test]
    fn underscore_is_a_word_boundary() {
        let rs = compile(r#"rule A { strings: $a = "IEX" fullword ascii wide condition: $a }"#).unwrap();
        let wide = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        for s in ["_IEX_", "_IEX", "IEX_", "-IEX-"] {
            assert_eq!(rs.scan(s.as_bytes(), s.len() as u64).len(), 1, "ascii {s}");
            assert_eq!(rs.scan(&wide(s), 2 * s.len() as u64).len(), 1, "wide {s}");
        }
        for s in ["aIEX", "IEX9", "_IEXa"] {
            assert!(rs.scan(s.as_bytes(), s.len() as u64).is_empty(), "ascii {s}");
            assert!(rs.scan(&wide(s), 2 * s.len() as u64).is_empty(), "wide {s}");
        }
    }

    #[test]
    fn unevaluated_global_drops_earlier_global_hits() {
        // 앞 global(G1)은 바로 참, 뒤 global(G2)은 기한을 넘길 만큼 오래 걸린다. 기한이 어느 자리에서 걸리든 G1만 확정되는 일은 없다
        let rs = compile(r#"global rule G1 { condition: true } global rule G2 { strings: $a = "a" condition: #a > 5 } global rule G3 { condition: true } rule R { condition: true }"#).unwrap();
        let data = vec![b'a'; MAX_MATCHES / 2];
        for us in [0u64, 1, 5, 20, 100, 500, 2000] {
            let o = rs.scan_with(&data, data.len() as u64, Some(Instant::now() + std::time::Duration::from_micros(us)));
            let globals = o.hits.iter().filter(|h| h.rule.starts_with('G')).count();
            assert!(globals == 0 || globals == 3, "{us}us: {:?}", o.hits);
            assert!(globals == 3 || (o.incomplete && o.timed_out && o.hits.is_empty()), "{us}us");
        }
    }

    #[test]
    fn match_limit_is_distinguishable_from_timeout() {
        let data = vec![b'a'; MAX_MATCHES + 10];
        let rs = compile(r#"rule C { strings: $a = "a" condition: #a > 5 } rule R { condition: true }"#).unwrap();
        let o = rs.scan_with(&data, data.len() as u64, None);
        assert!(o.incomplete && o.match_limited && !o.timed_out);
        assert_eq!(o.hits.iter().map(|h| h.rule.as_str()).collect::<Vec<_>>(), vec!["R"]);
        let o = rs.scan_with(b"a", 1, Some(Instant::now() - std::time::Duration::from_secs(1)));
        assert!(o.incomplete && o.timed_out && !o.match_limited);
    }

    // B2: 닫히지 않은 블록 주석
    #[test]
    fn unterminated_block_comment_is_error() {
        assert_eq!(compile("rule A { condition: true } /* 끝없음").unwrap_err(), "unterminated comment");
        assert_eq!(compile("rule A { condition: true } /*/").unwrap_err(), "unterminated comment");
        assert_eq!(compile("rule A { condition: true } /* x *").unwrap_err(), "unterminated comment");
        assert!(compile("/**/ rule A { condition: true } /* 닫힘 */").is_ok());
    }

    // B3: 지원하지 않는 수식어·플래그, 중복 condition
    #[test]
    fn unsupported_modifiers_and_duplicate_condition_are_errors() {
        assert!(compile(r#"rule R { strings: $a = /abc/ wide condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = /abc/ ascii wide condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = /abc/m condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = /abc/x condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = /abc/is nocase fullword private condition: $a }"#).is_ok());
        assert!(compile(r#"rule R { strings: $a = { 41 42 } nocase condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = { 41 42 } wide condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = { 41 42 } ascii condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = { 41 42 } fullword condition: $a }"#).is_err());
        assert!(compile(r#"rule R { strings: $a = { 41 42 } private condition: $a }"#).is_ok());
        assert!(compile(r#"rule R { condition: true condition: false }"#).is_err());
    }

    // GB21: `0 of them`은 정확히 0개
    #[test]
    fn zero_of_them_means_none() {
        let rs = compile(r#"rule Z { strings: $a = "abc" $b = "xyz" condition: 0 of them }"#).unwrap();
        assert_eq!(rs.scan(b"nothing", 7).len(), 1);
        assert!(rs.scan(b"abc", 3).is_empty());
        let rs = compile(r#"rule Z { strings: $a = "abc" $b = "xyz" condition: 0 of ($a) }"#).unwrap();
        assert_eq!(rs.scan(b"xyz", 3).len(), 1);
        assert!(rs.scan(b"abc", 3).is_empty());
    }

    // GG19: 실시간 보호를 켜는 `$false`는 일치하지 않고 끄는 `$true`·`1`만 잡는다
    #[test]
    fn builtin_defender_rule_requires_disabling_value() {
        let b = compile(BUILTIN_RULES).expect("shipped rules must compile with the strict compiler");
        let hit = |s: &[u8]| b.scan(s, s.len() as u64).iter().any(|h| h.rule == "SYNK_Defender_Tamper");
        let wide = |s: &str| s.encode_utf16().flat_map(|u| u.to_le_bytes()).collect::<Vec<u8>>();
        assert!(!hit(b"Set-MpPreference -DisableRealtimeMonitoring $false"));
        assert!(!hit(b"Set-MpPreference -DisableRealtimeMonitoring:$false"));
        assert!(!hit(b"Set-MpPreference -DisableRealtimeMonitoring 0"));
        assert!(!hit(b"Set-MpPreference -DisableRealtimeMonitoring 10"));
        assert!(hit(b"Set-MpPreference -DisableRealtimeMonitoring $true"));
        assert!(hit(b"set-mppreference -disablerealtimemonitoring $TRUE"));
        assert!(hit(b"Set-MpPreference -DisableRealtimeMonitoring:$true"));
        assert!(hit(b"Set-MpPreference -DisableRealtimeMonitoring 1"));
        assert!(!hit(&wide("Set-MpPreference -DisableRealtimeMonitoring $false")));
        assert!(hit(&wide("Set-MpPreference -DisableRealtimeMonitoring $true")));
        assert!(hit(&wide("Set-MpPreference -DisableRealtimeMonitoring: $True")));
        // 제외 경로 추가는 그대로 잡는다
        assert!(hit(b"Add-MpPreference -ExclusionPath C:\\"));
    }
}
