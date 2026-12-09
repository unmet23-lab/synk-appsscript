//! 순수 Rust Lockfile 파서. 패키지 목록을 밖으로 보내지 않고 이 기기 안에서만 읽는다.
use crate::fsutil::{self, WalkError, MAX_LOCKFILE_BYTES};
use crate::osv::pypi_normalize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Package {
    pub ecosystem: &'static str,
    pub name: String,
    /// 정확한 버전. requirements.txt에서 `==`로 고정하지 않았으면 None.
    pub version: Option<String>,
    /// 원문 지정자(미고정 행 안내용).
    pub spec: Option<String>,
    pub file: String,
}

#[derive(Debug, Default)]
pub struct Parsed {
    pub packages: Vec<Package>,
    /// go.mod/go.work: 간접 의존성은 `go list -m all`로 확인해야 함을 알리는 파일 목록.
    pub go_indirect_check: Vec<String>,
    pub errors: Vec<(String, String)>,
    /// 이미 읽은(또는 go.work·`-r`이 맡아 처리한) 파일의 범위 기준 표시 경로. 중복·순환을 막는다.
    pub visited: BTreeSet<String>,
}

impl Parsed {
    fn error(&mut self, file: &str, code: &str) {
        self.errors.push((file.to_string(), code.to_string()));
    }
}

pub const LOCKFILE_NAMES: &[&str] = &[
    "package-lock.json",
    "pnpm-lock.yaml",
    "Cargo.lock",
    "poetry.lock",
    "go.mod",
    "go.work",
    "requirements.txt",
];

/// requirements `-r` 포함을 따라가는 최대 깊이.
pub const MAX_INCLUDE_DEPTH: usize = 16;

pub fn is_lockfile(name: &str) -> bool {
    LOCKFILE_NAMES.contains(&name) || (name.starts_with("requirements") && name.ends_with(".txt"))
}

/// 32 MiB + 1바이트 스트리밍 한도로 읽고 글로 바꾼다(UTF-8/UTF-16 BOM 처리).
fn read_text(path: &Path) -> Result<String, &'static str> {
    let bytes = fsutil::read_limited(path, MAX_LOCKFILE_BYTES).map_err(|e| e.code())?;
    fsutil::decode_text(&bytes).ok_or("UNSUPPORTED_ENCODING")
}

/// `scope`(검사 범위 폴더) 아래 `display`(`/`로 이은 상대 경로) 파일을 읽어 `out`에 더한다.
/// 이미 `visited`에 있는 파일(go.work가 처리한 go.mod, `-r`로 읽은 파일)은 다시 읽지 않는다.
pub fn parse_file(scope: &Path, display: &str, out: &mut Parsed) {
    if !out.visited.insert(display.to_string()) {
        return;
    }
    let comps: Vec<String> = display.split('/').filter(|c| !c.is_empty()).map(str::to_string).collect();
    let path = fsutil::join_display(scope, display);
    let name = comps.last().map(String::as_str).unwrap_or("");
    let text = match read_text(&path) {
        Ok(t) => t,
        Err(code) => {
            out.error(display, code);
            return;
        }
    };
    match name {
        "package-lock.json" => match serde_json::from_str::<Value>(&text) {
            Ok(v) => {
                // 구조가 틀린 lockfile은 「패키지 0개 = 안전」으로 보이지 않게 오류로 남긴다(읽을 수 있는 부분은 그대로 대조).
                if let Err(code) = package_lock_structure(&v) {
                    out.error(display, code);
                }
                out.packages.extend(package_lock(&v, display));
            }
            Err(_) => out.error(display, "PARSE_FAILED"),
        },
        "pnpm-lock.yaml" => {
            if let Err(code) = pnpm_lock_check(&text) {
                out.error(display, code);
            }
            out.packages.extend(pnpm_lock(&text, display));
        }
        "Cargo.lock" => {
            if let Err(code) = cargo_lock_check(&text) {
                out.error(display, code);
            }
            out.packages.extend(toml_packages(&text, "crates.io", display));
        }
        "poetry.lock" => {
            if let Err(code) = poetry_lock_check(&text) {
                out.error(display, code);
            }
            out.packages.extend(toml_packages(&text, "PyPI", display));
        }
        "go.mod" => {
            if let Err(code) = go_mod_check(&text, false) {
                out.error(display, code);
            }
            out.packages.extend(go_mod(&text, display, &GoReplaces::new()));
            out.go_indirect_check.push(display.into());
        }
        "go.work" => go_work_file(scope, &comps, display, &text, out),
        _ => requirements_file(scope, &comps, display, &text, out, 0),
    }
}

/// go.work의 `use` 항목마다 범위 안 상대 경로인지, 링크·정션을 거치지 않는지 확인하고 그 go.mod를 읽는다.
fn go_work_file(scope: &Path, comps: &[String], display: &str, text: &str, out: &mut Parsed) {
    if let Err(code) = go_mod_check(text, true) {
        out.error(display, code);
    }
    let (uses, replaces) = go_work(text);
    let base = &comps[..comps.len().saturating_sub(1)];
    for u in uses {
        // 검사 범위 안의 형제 모듈(`use ../shared`)은 받고, 범위 위로 올라가는 경로만 막는다.
        let mut rel = match fsutil::join_rel(base, &u, true) {
            Ok(r) => r,
            Err(_) => {
                out.error(display, "GO_WORK_USE_OUT_OF_SCOPE");
                continue;
            }
        };
        rel.push("go.mod".into());
        let disp = rel.join("/");
        // 처리 결과와 상관없이 이 go.mod는 go.work가 맡는다(실패는 오류로 남는다). 따로 다시 읽지 않는다.
        if !out.visited.insert(disp.clone()) {
            continue;
        }
        let path = match fsutil::resolve_no_links(scope, &rel) {
            Ok(p) => p,
            Err(WalkError::Link) => {
                out.error(&disp, "LINK_SKIPPED");
                continue;
            }
            Err(WalkError::Unavailable) => {
                out.error(&disp, "GO_WORK_USE_UNREADABLE");
                continue;
            }
        };
        match read_text(&path) {
            Ok(t) => {
                if let Err(code) = go_mod_check(&t, false) {
                    out.error(&disp, code);
                }
                out.packages.extend(go_mod(&t, &disp, &replaces));
            }
            Err(code) => out.error(&disp, code),
        }
    }
    out.go_indirect_check.push(display.into());
}

/// requirements 파일을 읽고 `-r` 로컬 포함을 범위 안에서 따라간다(순환·경계 확인, 못 읽으면 오류 기록).
fn requirements_file(scope: &Path, comps: &[String], display: &str, text: &str, out: &mut Parsed, depth: usize) {
    let (pkgs, includes) = requirements_with_includes(text, display);
    out.packages.extend(pkgs);
    let base = &comps[..comps.len().saturating_sub(1)];
    for inc in includes {
        if inc.contains("://") {
            // 원격 포함은 받지 않는다(Zero-Cloud). 확인하지 못함으로 남긴다.
            out.error(display, "REQUIREMENTS_INCLUDE_REMOTE");
            continue;
        }
        let rel = match fsutil::join_rel(base, &inc, true) {
            Ok(r) if !r.is_empty() => r,
            _ => {
                out.error(display, "REQUIREMENTS_INCLUDE_OUT_OF_SCOPE");
                continue;
            }
        };
        let disp = rel.join("/");
        if out.visited.contains(&disp) {
            continue; // 순환이거나 이미 읽은 파일.
        }
        if depth >= MAX_INCLUDE_DEPTH {
            out.error(&disp, "REQUIREMENTS_INCLUDE_DEPTH");
            continue;
        }
        out.visited.insert(disp.clone());
        let path = match fsutil::resolve_no_links(scope, &rel) {
            Ok(p) => p,
            Err(WalkError::Link) => {
                out.error(&disp, "LINK_SKIPPED");
                continue;
            }
            Err(WalkError::Unavailable) => {
                out.error(&disp, "REQUIREMENTS_INCLUDE_UNREADABLE");
                continue;
            }
        };
        match read_text(&path) {
            Ok(t) => requirements_file(scope, &rel, &disp, &t, out, depth + 1),
            Err(code) => out.error(&disp, code),
        }
    }
}

/// `npm:realname@version` 별칭 지정자를 실제 이름·버전으로 푼다.
fn npm_alias(spec: &str) -> Option<(String, String)> {
    let s = spec.strip_prefix("npm:")?;
    let skip = usize::from(s.starts_with('@'));
    let at = s[skip..].rfind('@')? + skip;
    let (name, ver) = (&s[..at], &s[at + 1..]);
    if name.is_empty() || ver.is_empty() {
        return None;
    }
    Some((name.to_string(), ver.to_string()))
}

/// package-lock.json v1(dependencies 재귀)와 v2·v3(packages) 모두.
pub fn package_lock(v: &Value, file: &str) -> Vec<Package> {
    let mut out = Vec::new();
    if let Some(pkgs) = v.get("packages").and_then(Value::as_object) {
        for (key, meta) in pkgs {
            if key.is_empty() || meta.get("link").and_then(Value::as_bool) == Some(true) {
                continue;
            }
            let name = meta
                .get("name")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| key.rsplit_once("node_modules/").map(|x| x.1).unwrap_or(key).to_string());
            if let Some(ver) = meta.get("version").and_then(Value::as_str) {
                let (name, ver) = npm_alias(ver).unwrap_or((name, ver.to_string()));
                out.push(Package { ecosystem: "npm", name, version: Some(ver), spec: None, file: file.into() });
            }
        }
    } else if let Some(deps) = v.get("dependencies").and_then(Value::as_object) {
        fn walk(deps: &serde_json::Map<String, Value>, file: &str, out: &mut Vec<Package>, depth: usize) {
            if depth > 64 {
                return;
            }
            for (name, meta) in deps {
                if let Some(ver) = meta.get("version").and_then(Value::as_str) {
                    // 별칭(`"alias": {"version": "npm:real@1.2.3"}`)은 실제 패키지 이름·버전으로 기록한다.
                    let (n, v) = npm_alias(ver).unwrap_or_else(|| (name.clone(), ver.to_string()));
                    // file:, git+..., github:, https:// 등 레지스트리 버전이 아닌 것은 대조하지 않는다.
                    if v.starts_with(|c: char| c.is_ascii_digit()) {
                        out.push(Package { ecosystem: "npm", name: n, version: Some(v), spec: None, file: file.into() });
                    }
                }
                if let Some(sub) = meta.get("dependencies").and_then(Value::as_object) {
                    walk(sub, file, out, depth + 1);
                }
            }
        }
        walk(deps, file, &mut out, 0);
    }
    out.sort_by(|a, b| (&a.name, &a.version).cmp(&(&b.name, &b.version)));
    out.dedup();
    out
}

/// package-lock.json 최상위 구조 확인. 틀리면 `LOCKFILE_STRUCTURE_INVALID`.
/// - 최상위는 객체, `lockfileVersion`은(있으면) 1 이상 정수
/// - `packages`·`dependencies`는(있으면) 객체이고 각 항목도 객체, `version`은(있으면) 문자열
/// - `node_modules/…` 항목은 작업 공간 링크(`link: true`)가 아니면 비어 있지 않은 `version`이 있어야 한다
///   (없으면 그 패키지를 대조하지 못했는데 목록에서 조용히 빠져 「확인 끝」으로 보인다). `packages`가 없는 v1의 항목도 같다
/// - v2 이상은 `packages`가 있어야 하고, 셋 다 없으면 lockfile이 아니다
pub fn package_lock_structure(v: &Value) -> Result<(), &'static str> {
    const BAD: &str = "LOCKFILE_STRUCTURE_INVALID";
    let o = v.as_object().ok_or(BAD)?;
    let ver = match o.get("lockfileVersion") {
        None => None,
        Some(x) => Some(x.as_u64().filter(|n| *n >= 1).ok_or(BAD)?),
    };
    let has_version = |m: &Value| m.get("version").and_then(Value::as_str).is_some_and(|s| !s.trim().is_empty());
    let entry_ok = |m: &Value| m.as_object().is_some_and(|e| e.get("version").is_none_or(Value::is_string));
    match o.get("packages") {
        None if ver.is_some_and(|n| n >= 2) => return Err(BAD),
        None => {}
        Some(p) => {
            let installed_ok = |k: &str, m: &Value| !k.contains("node_modules/") || m.get("link").and_then(Value::as_bool) == Some(true) || has_version(m);
            if !p.as_object().ok_or(BAD)?.iter().all(|(k, m)| entry_ok(m) && installed_ok(k, m)) {
                return Err(BAD);
            }
        }
    }
    let v1_only = !o.contains_key("packages");
    let dep_ok = |m: &Value| entry_ok(m) && (!v1_only || has_version(m));
    fn deps_ok(d: &Value, depth: usize, entry_ok: &dyn Fn(&Value) -> bool) -> bool {
        let Some(m) = d.as_object() else { return false };
        depth <= 64 && m.values().all(|e| entry_ok(e) && e.get("dependencies").is_none_or(|sub| deps_ok(sub, depth + 1, entry_ok)))
    }
    match o.get("dependencies") {
        None => {}
        Some(d) if deps_ok(d, 0, &dep_ok) => {}
        Some(_) => return Err(BAD),
    }
    if ver.is_none() && !o.contains_key("packages") && !o.contains_key("dependencies") {
        return Err(BAD);
    }
    Ok(())
}

/// TOML 기본 문자열(`"…"`, `\` 이스케이프) 끝 다음 위치. `s`는 `"`로 시작해야 한다.
fn toml_string_end(s: &str) -> Option<usize> {
    let b = s.as_bytes();
    if b.first() != Some(&b'"') {
        return None;
    }
    let mut i = 1;
    while i < b.len() {
        match b[i] {
            b'\\' => i += 2,
            b'"' => return Some(i + 1),
            _ => i += 1,
        }
    }
    None
}

/// 줄 나머지가 비었거나 주석인지.
fn toml_rest_empty(s: &str) -> bool {
    let t = s.trim();
    t.is_empty() || t.starts_with('#')
}

/// 배열 안쪽(여는 `[` 다음)을 읽는다. 문자열 원소만 받는다(Cargo.lock 형식). `Ok(true)`면 이 줄에서 닫혔다.
fn toml_array_tail(mut s: &str) -> Result<bool, ()> {
    loop {
        s = s.trim_start_matches([' ', '\t', ',']);
        if s.is_empty() || s.starts_with('#') {
            return Ok(false);
        }
        if let Some(rest) = s.strip_prefix(']') {
            return if toml_rest_empty(rest) { Ok(true) } else { Err(()) };
        }
        let end = toml_string_end(s).ok_or(())?;
        s = &s[end..];
        let t = s.trim_start();
        if !(t.is_empty() || t.starts_with([',', ']', '#'])) {
            return Err(());
        }
    }
}

fn toml_bare_key(k: &str) -> bool {
    // 따옴표 키 하나(`"checksum a 1.0 (registry+…)"`)는 안의 `.`로 나누지 않는다.
    if toml_string_end(k) == Some(k.len()) {
        return true;
    }
    !k.is_empty() && k.split('.').all(|p| {
        let p = p.trim();
        (!p.is_empty() && p.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')) || toml_string_end(p) == Some(p.len())
    })
}

/// Cargo.lock 구문·구조 확인. 구문이 틀리면 `PARSE_FAILED`, `[[package]]`가 없거나 name·version이 빠지면
/// `LOCKFILE_STRUCTURE_INVALID`. (Cargo.lock이 쓰는 TOML 부분집합: 표 머리, `키 = 문자열|정수|불|문자열 배열`)
pub fn cargo_lock_check(text: &str) -> Result<(), &'static str> {
    const SYNTAX: &str = "PARSE_FAILED";
    const BAD: &str = "LOCKFILE_STRUCTURE_INVALID";
    let mut in_array = false;
    let mut packages = 0usize;
    let mut structure_ok = true;
    // 지금 읽는 [[package]] 블록의 (name, version) 존재 여부.
    let mut cur: Option<(bool, bool)> = None;
    let finish = |cur: &mut Option<(bool, bool)>, ok: &mut bool| {
        if let Some((n, v)) = cur.take() {
            *ok &= n && v;
        }
    };
    for raw in text.lines() {
        let t = raw.trim();
        if in_array {
            in_array = !toml_array_tail(t).map_err(|_| SYNTAX)?;
            continue;
        }
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        if let Some(single) = t.strip_prefix('[') {
            let (inner, rest) = if let Some(r) = single.strip_prefix('[') {
                let e = r.find("]]").ok_or(SYNTAX)?;
                (&r[..e], &r[e + 2..])
            } else {
                let e = single.find(']').ok_or(SYNTAX)?;
                (&single[..e], &single[e + 1..])
            };
            if !toml_bare_key(inner.trim()) || !toml_rest_empty(rest) {
                return Err(SYNTAX);
            }
            finish(&mut cur, &mut structure_ok);
            if t.starts_with("[[") && inner.trim() == "package" {
                packages += 1;
                cur = Some((false, false));
            }
            continue;
        }
        // 따옴표 키 안의 `=`에서 자르지 않는다.
        let key_end = if t.starts_with('"') { toml_string_end(t).ok_or(SYNTAX)? } else { 0 };
        let eq = t[key_end..].find('=').ok_or(SYNTAX)? + key_end;
        let (k, v) = (t[..eq].trim(), t[eq + 1..].trim());
        if !toml_bare_key(k) {
            return Err(SYNTAX);
        }
        if v.starts_with('"') {
            let e = toml_string_end(v).ok_or(SYNTAX)?;
            if !toml_rest_empty(&v[e..]) {
                return Err(SYNTAX);
            }
            if let Some(c) = cur.as_mut() {
                let non_empty = e > 2;
                match k {
                    "name" => c.0 = non_empty,
                    "version" => c.1 = non_empty,
                    _ => {}
                }
            }
        } else if let Some(r) = v.strip_prefix('[') {
            in_array = !toml_array_tail(r).map_err(|_| SYNTAX)?;
        } else {
            let tok = v.split('#').next().unwrap_or("").trim();
            let scalar = tok == "true" || tok == "false" || (!tok.is_empty() && tok.bytes().all(|c| c.is_ascii_alphanumeric() || b"+-._".contains(&c)) && tok.as_bytes()[0].is_ascii_digit());
            if !scalar {
                return Err(SYNTAX);
            }
            // name·version은 문자열이어야 한다.
            if cur.is_some() && (k == "name" || k == "version") {
                structure_ok = false;
            }
        }
    }
    if in_array {
        return Err(SYNTAX);
    }
    finish(&mut cur, &mut structure_ok);
    if packages == 0 || !structure_ok {
        return Err(BAD);
    }
    Ok(())
}

/// 작은 TOML 1.0 구문 검사기(poetry.lock용). 표 머리, 점 키, 네 가지 문자열(여러 줄 포함), 여러 줄 배열,
/// 인라인 표, 숫자·불·날짜 꼴 낱말을 받는다. 닫히지 않은 문자열·배열·표 머리는 구문 오류다.
enum TomlEvent {
    Header { name: String, array: bool },
    /// (키, 문자열 값이면 Some(비어 있지 않은지))
    KeyValue { key: String, string: Option<bool> },
}

struct TomlScan<'a> {
    b: &'a [u8],
    i: usize,
}

impl TomlScan<'_> {
    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }

    fn starts(&self, s: &[u8]) -> bool {
        self.b.get(self.i..).is_some_and(|r| r.starts_with(s))
    }

    fn ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t')) {
            self.i += 1;
        }
    }

    fn skip_comment(&mut self) {
        if self.peek() == Some(b'#') {
            while !matches!(self.peek(), None | Some(b'\n')) {
                self.i += 1;
            }
        }
    }

    /// 빈칸·줄바꿈·주석을 건너뛴다(배열 안, 문서 최상위).
    fn ws_nl(&mut self) {
        loop {
            self.ws();
            self.skip_comment();
            match self.peek() {
                Some(b'\n' | b'\r') => self.i += 1,
                _ => return,
            }
        }
    }

    /// 줄 끝(빈칸·주석 뒤 줄바꿈 또는 파일 끝)이어야 한다.
    fn eol(&mut self) -> Result<(), ()> {
        self.ws();
        self.skip_comment();
        match self.peek() {
            None => Ok(()),
            Some(b'\n') => {
                self.i += 1;
                Ok(())
            }
            Some(b'\r') if self.b.get(self.i + 1) == Some(&b'\n') => {
                self.i += 2;
                Ok(())
            }
            _ => Err(()),
        }
    }

    /// 문자열 하나를 읽고 내용 길이를 돌려준다.
    fn string(&mut self) -> Result<usize, ()> {
        let (delim, multi): (u8, bool) = if self.starts(b"\"\"\"") {
            (b'"', true)
        } else if self.starts(b"'''") {
            (b'\'', true)
        } else {
            (self.peek().ok_or(())?, false)
        };
        let basic = delim == b'"';
        self.i += if multi { 3 } else { 1 };
        let start = self.i;
        loop {
            let c = self.peek().ok_or(())?;
            if basic && c == b'\\' {
                self.i += 2;
                continue;
            }
            if c == delim {
                if !multi {
                    let n = self.i - start;
                    self.i += 1;
                    return Ok(n);
                }
                if self.starts(&[delim, delim, delim]) {
                    // 닫는 따옴표 셋 뒤에 따옴표가 한두 개 더 붙을 수 있다(내용의 일부).
                    let mut extra = 0;
                    while extra < 2 && self.b.get(self.i + 3 + extra) == Some(&delim) {
                        extra += 1;
                    }
                    let n = self.i + extra - start;
                    self.i += 3 + extra;
                    return Ok(n);
                }
            }
            if !multi && (c == b'\n' || c == b'\r') {
                return Err(());
            }
            self.i += 1;
        }
    }

    fn key(&mut self) -> Result<String, ()> {
        let mut parts = Vec::new();
        loop {
            self.ws();
            match self.peek() {
                Some(b'"' | b'\'') => {
                    let s = self.i;
                    self.string()?;
                    parts.push(String::from_utf8_lossy(&self.b[s..self.i]).into_owned());
                }
                _ => {
                    let s = self.i;
                    while self.peek().is_some_and(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-') {
                        self.i += 1;
                    }
                    if s == self.i {
                        return Err(());
                    }
                    parts.push(String::from_utf8_lossy(&self.b[s..self.i]).into_owned());
                }
            }
            self.ws();
            if self.peek() == Some(b'.') {
                self.i += 1;
            } else {
                return Ok(parts.join("."));
            }
        }
    }

    /// 값 하나. 문자열이면 Some(내용 길이).
    fn value(&mut self, depth: usize) -> Result<Option<usize>, ()> {
        if depth > 64 {
            return Err(());
        }
        match self.peek().ok_or(())? {
            b'"' | b'\'' => self.string().map(Some),
            b'[' => {
                self.i += 1;
                loop {
                    self.ws_nl();
                    if self.peek() == Some(b']') {
                        self.i += 1;
                        return Ok(None);
                    }
                    self.value(depth + 1)?;
                    self.ws_nl();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b']') => {
                            self.i += 1;
                            return Ok(None);
                        }
                        _ => return Err(()),
                    }
                }
            }
            b'{' => {
                self.i += 1;
                self.ws();
                if self.peek() == Some(b'}') {
                    self.i += 1;
                    return Ok(None);
                }
                loop {
                    self.key()?;
                    self.ws();
                    if self.peek() != Some(b'=') {
                        return Err(());
                    }
                    self.i += 1;
                    self.ws();
                    self.value(depth + 1)?;
                    self.ws();
                    match self.peek() {
                        Some(b',') => {
                            self.i += 1;
                            self.ws();
                        }
                        Some(b'}') => {
                            self.i += 1;
                            return Ok(None);
                        }
                        _ => return Err(()),
                    }
                }
            }
            _ => {
                let s = self.i;
                while self.peek().is_some_and(|c| c.is_ascii_alphanumeric() || b"+-._:".contains(&c)) {
                    self.i += 1;
                }
                let tok = &self.b[s..self.i];
                let ok = matches!(tok, b"true" | b"false" | b"inf" | b"nan" | b"+inf" | b"-inf" | b"+nan" | b"-nan")
                    || tok.first().is_some_and(|c| c.is_ascii_digit() || *c == b'+' || *c == b'-');
                if ok { Ok(None) } else { Err(()) }
            }
        }
    }
}

fn toml_events(text: &str) -> Result<Vec<TomlEvent>, ()> {
    let mut p = TomlScan { b: text.as_bytes(), i: 0 };
    let mut ev = Vec::new();
    loop {
        p.ws_nl();
        let Some(c) = p.peek() else { return Ok(ev) };
        if c == b'[' {
            let array = p.starts(b"[[");
            p.i += if array { 2 } else { 1 };
            let name = p.key()?;
            p.ws();
            let close: &[u8] = if array { b"]]" } else { b"]" };
            if !p.starts(close) {
                return Err(());
            }
            p.i += close.len();
            p.eol()?;
            ev.push(TomlEvent::Header { name, array });
        } else {
            let key = p.key()?;
            p.ws();
            if p.peek() != Some(b'=') {
                return Err(());
            }
            p.i += 1;
            p.ws();
            let v = p.value(0)?;
            p.eol()?;
            ev.push(TomlEvent::KeyValue { key, string: v.map(|n| n > 0) });
        }
    }
}

/// poetry.lock 구문·구조 확인. 구문이 틀리거나 잘렸으면 `PARSE_FAILED`, `[[package]]` 블록에 name·version 문자열이
/// 없거나(빈 값 포함) 패키지 목록이 아예 없으면 `LOCKFILE_STRUCTURE_INVALID`.
pub fn poetry_lock_check(text: &str) -> Result<(), &'static str> {
    const BAD: &str = "LOCKFILE_STRUCTURE_INVALID";
    let ev = toml_events(text).map_err(|_| "PARSE_FAILED")?;
    let mut packages = 0usize;
    let mut empty_list = false;
    let mut ok = true;
    let mut cur: Option<(bool, bool)> = None;
    let mut top = true;
    for e in &ev {
        match e {
            TomlEvent::Header { name, array } => {
                if let Some((n, v)) = cur.take() {
                    ok &= n && v;
                }
                top = false;
                if *array && name == "package" {
                    packages += 1;
                    cur = Some((false, false));
                }
            }
            TomlEvent::KeyValue { key, string } => {
                if top && key == "package" {
                    empty_list = true;
                }
                if let Some(c) = cur.as_mut() {
                    match key.as_str() {
                        "name" => c.0 = *string == Some(true),
                        "version" => c.1 = *string == Some(true),
                        _ => {}
                    }
                }
            }
        }
    }
    if let Some((n, v)) = cur.take() {
        ok &= n && v;
    }
    if !ok || (packages == 0 && !empty_list) {
        return Err(BAD);
    }
    Ok(())
}

/// YAML 한 줄(들여쓰기·목록 표시를 뗀 몸)의 따옴표·흐름 괄호 짝을 확인하고, 매핑 `키:`가 있는지와 값이 비었는지 돌려준다.
fn yaml_line(body: &str) -> Result<(bool, bool), ()> {
    let b = body.as_bytes();
    let mut i = 0usize;
    let mut depth = 0usize;
    let mut at_start = true;
    let mut mapping = false;
    let mut value_empty = false;
    while i < b.len() {
        let c = b[i];
        match c {
            b' ' | b'\t' => {
                i += 1;
                continue;
            }
            b'#' if i == 0 || b[i - 1] == b' ' => break,
            b'\'' | b'"' if at_start => {
                i += 1;
                loop {
                    let Some(&q) = b.get(i) else { return Err(()) };
                    if c == b'"' && q == b'\\' {
                        i += 2;
                        continue;
                    }
                    if q == c {
                        // 홑따옴표 안의 `''`는 따옴표 하나다.
                        if c == b'\'' && b.get(i + 1) == Some(&b'\'') {
                            i += 2;
                            continue;
                        }
                        i += 1;
                        break;
                    }
                    i += 1;
                }
                at_start = false;
                continue;
            }
            b'{' | b'[' if at_start => {
                depth += 1;
                i += 1;
                continue;
            }
            b'}' | b']' if depth > 0 => {
                depth -= 1;
                at_start = false;
                i += 1;
                continue;
            }
            b',' if depth > 0 => {
                at_start = true;
                i += 1;
                continue;
            }
            b':' if b.get(i + 1).is_none_or(|n| *n == b' ') => {
                if depth == 0 && !mapping {
                    mapping = true;
                    let rest = body[i + 1..].trim();
                    value_empty = rest.is_empty() || rest.starts_with('#');
                }
                at_start = true;
                i += 1;
                continue;
            }
            _ => {
                at_start = false;
                i += 1;
            }
        }
    }
    if depth != 0 {
        return Err(());
    }
    Ok((mapping, value_empty))
}

/// pnpm-lock.yaml 구문·구조 확인(pnpm이 쓰는 블록 YAML 부분집합). 닫히지 않은 따옴표·흐름 괄호, 탭 들여쓰기,
/// `키:` 없는 낱줄, 자식 없이 끝난 빈 매핑(잘린 파일)은 `PARSE_FAILED`. 최상위 `lockfileVersion`이 없으면
/// `LOCKFILE_STRUCTURE_INVALID`.
pub fn pnpm_lock_check(text: &str) -> Result<(), &'static str> {
    const SYNTAX: &str = "PARSE_FAILED";
    let lines: Vec<(usize, &str)> = text
        .lines()
        .filter(|l| {
            let t = l.trim();
            !t.is_empty() && !t.starts_with('#') && t != "---" && t != "..."
        })
        .map(|l| {
            let indent = l.len() - l.trim_start_matches(' ').len();
            (indent, &l[indent..])
        })
        .collect();
    let mut has_version = false;
    for (k, &(indent, body)) in lines.iter().enumerate() {
        if body.starts_with('\t') {
            return Err(SYNTAX);
        }
        let (item, body) = match body.strip_prefix("- ") {
            Some(r) => (true, r.trim_start()),
            None if body == "-" => (true, ""),
            None => (false, body),
        };
        let (mapping, empty) = yaml_line(body.trim_end()).map_err(|_| SYNTAX)?;
        if !mapping && !item {
            return Err(SYNTAX);
        }
        if indent == 0 && body.starts_with("lockfileVersion:") && !empty {
            has_version = true;
        }
        if mapping && empty {
            let child = lines.get(k + 1).is_some_and(|&(ni, nb)| ni > indent || (ni == indent && (nb.starts_with("- ") || nb == "-")));
            if !child {
                return Err(SYNTAX);
            }
        }
    }
    if !has_version {
        return Err("LOCKFILE_STRUCTURE_INVALID");
    }
    Ok(())
}

/// go.mod(`work`가 거짓)·go.work(`work`가 참) 구문 확인. 모르는 지시어, 닫히지 않은 `(` 블록, 짝이 안 맞는 따옴표,
/// 필드가 모자란 require·replace·exclude 줄은 `PARSE_FAILED`. go.mod에 `module`, go.work에 `go`가 없으면
/// `LOCKFILE_STRUCTURE_INVALID`.
pub fn go_mod_check(text: &str, work: bool) -> Result<(), &'static str> {
    const SYNTAX: &str = "PARSE_FAILED";
    const MOD_KW: &[&str] = &["module", "go", "toolchain", "require", "replace", "exclude", "retract", "godebug", "tool", "ignore"];
    const WORK_KW: &[&str] = &["go", "toolchain", "use", "replace", "godebug"];
    let kws = if work { WORK_KW } else { MOD_KW };
    let fields_ok = |kw: &str, rest: &str| -> bool {
        let n = rest.split_whitespace().count();
        match kw {
            "require" | "exclude" => n >= 2,
            "replace" => rest.split_once("=>").is_some_and(|(l, r)| !l.trim().is_empty() && !r.trim().is_empty()),
            "module" | "go" | "toolchain" | "use" | "tool" | "ignore" | "godebug" => n >= 1,
            "retract" => n >= 1 && rest.matches('[').count() == rest.matches(']').count(),
            _ => true,
        }
    };
    let mut block: Option<&str> = None;
    let mut required = false;
    for raw in text.lines() {
        let l = go_strip_comment(raw);
        if l.is_empty() {
            continue;
        }
        if !l.matches('"').count().is_multiple_of(2) || !l.matches('`').count().is_multiple_of(2) {
            return Err(SYNTAX);
        }
        if let Some(kw) = block {
            if l == ")" {
                block = None;
            } else if l.contains(['(', ')']) || !fields_ok(kw, l) {
                return Err(SYNTAX);
            }
            continue;
        }
        let kw_len = l.find(|c: char| !c.is_ascii_alphabetic()).unwrap_or(l.len());
        let (kw, rest) = (&l[..kw_len], l[kw_len..].trim());
        if !kws.contains(&kw) || (kw_len < l.len() && !l[kw_len..].starts_with([' ', '\t', '('])) {
            return Err(SYNTAX);
        }
        required |= kw == if work { "go" } else { "module" };
        if rest == "(" {
            block = Some(kw);
        } else if rest == "()" {
            continue;
        } else if rest.contains(['(', ')']) || !fields_ok(kw, rest) {
            return Err(SYNTAX);
        }
    }
    if block.is_some() {
        return Err(SYNTAX);
    }
    if !required {
        return Err("LOCKFILE_STRUCTURE_INVALID");
    }
    Ok(())
}

/// pnpm 패키지 키 하나를 (이름, 버전)으로 푼다.
/// - 새 `@` 형식: `lodash@4.17.20`, `/lodash@4.17.20`, `@scope/pkg@1.0.0(peer@1)`
/// - 옛 슬래시 형식: `/lodash/4.17.20`, `/@scope/pkg/1.0.0`, `/pkg/1.0.0_peer@1.0.0` (`_` 피어 접미사를 먼저 뗀다)
fn pnpm_key(key: &str) -> Option<(&str, &str)> {
    let body = key.strip_prefix('/').unwrap_or(key);
    // 스코프 이름만 '@'로 시작한다. 이때만 1바이트를 건너뛴다(한글 등 다바이트 첫 글자에서 잘리지 않게).
    let scope_len = if body.starts_with('@') { body.find('/')? + 1 } else { 0 };
    let tail = &body[scope_len..];
    let sep = tail.find(['@', '/'])?;
    if sep == 0 {
        return None;
    }
    let name = &body[..scope_len + sep];
    let rest = &tail[sep + 1..];
    let ver = if tail.as_bytes()[sep] == b'/' {
        let r = rest.split('_').next().unwrap_or(rest);
        r.split('(').next().unwrap_or(r)
    } else {
        let r = rest.split('(').next().unwrap_or(rest);
        r.split('_').next().unwrap_or(r)
    };
    if ver.is_empty() || !ver.starts_with(|c: char| c.is_ascii_digit()) {
        return None;
    }
    Some((name, ver))
}

/// pnpm-lock.yaml `packages:`·`snapshots:` 절의 키.
pub fn pnpm_lock(text: &str, file: &str) -> Vec<Package> {
    let mut out = Vec::new();
    let mut in_packages = false;
    for line in text.lines() {
        // 들여쓰지 않은 `#` 주석 줄은 절을 끝내지 않는다(YAML 주석).
        if line.starts_with('#') {
            continue;
        }
        if !line.starts_with(' ') && !line.is_empty() {
            in_packages = line.trim_end() == "packages:" || line.trim_end() == "snapshots:";
            continue;
        }
        if !in_packages {
            continue;
        }
        let indent = line.len() - line.trim_start().len();
        if indent != 2 {
            continue;
        }
        let t = line.trim();
        let t = t.find(": ").map(|i| &t[..i]).unwrap_or(t);
        let key = t.trim_end_matches(':').trim_matches(|c| c == '\'' || c == '"');
        if let Some((name, ver)) = pnpm_key(key) {
            out.push(Package { ecosystem: "npm", name: name.into(), version: Some(ver.into()), spec: None, file: file.into() });
        }
    }
    out.sort_by(|a, b| (&a.name, &a.version).cmp(&(&b.name, &b.version)));
    out.dedup();
    out
}

fn toml_str(line: &str, key: &str) -> Option<String> {
    let rest = line.trim().strip_prefix(key)?.trim_start();
    let rest = rest.strip_prefix('=')?.trim();
    let rest = rest.strip_prefix('"')?;
    Some(rest[..rest.find('"')?].to_string())
}

/// Cargo.lock · poetry.lock의 `[[package]]` 블록(name, version).
pub fn toml_packages(text: &str, eco: &'static str, file: &str) -> Vec<Package> {
    let mut out = Vec::new();
    let mut cur: Option<(Option<String>, Option<String>)> = None;
    let flush = |cur: &mut Option<(Option<String>, Option<String>)>, out: &mut Vec<Package>| {
        if let Some((Some(n), Some(v))) = cur.take() {
            out.push(Package { ecosystem: eco, name: n, version: Some(v), spec: None, file: file.into() });
        }
    };
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with('[') {
            flush(&mut cur, &mut out);
            // 머리 줄 뒤 주석(`[[package]] # core`)과 안쪽 빈칸을 허용한다(구문 검사와 같은 기준).
            let header = t.strip_prefix("[[").and_then(|r| r.split_once("]]")).filter(|(_, rest)| toml_rest_empty(rest)).map(|(k, _)| k.trim());
            if matches!(header, Some("package" | "\"package\"" | "'package'")) {
                cur = Some((None, None));
            }
            continue;
        }
        if let Some(c) = cur.as_mut() {
            if c.0.is_none() {
                if let Some(n) = toml_str(t, "name") {
                    c.0 = Some(n);
                    continue;
                }
            }
            if c.1.is_none() {
                if let Some(v) = toml_str(t, "version") {
                    c.1 = Some(v);
                }
            }
        }
    }
    flush(&mut cur, &mut out);
    out
}

fn go_strip_comment(l: &str) -> &str {
    l.split("//").next().unwrap_or("").trim()
}

/// `replace` 지시: (원래 경로, 왼쪽 버전 또는 전체 버전이면 None) → (새 경로, 새 버전 또는 로컬 경로면 None).
pub type GoReplaces = BTreeMap<(String, Option<String>), (String, Option<String>)>;

fn parse_go_replace(body: &str, map: &mut GoReplaces) {
    let Some((left, right)) = body.split_once("=>") else { return };
    let l: Vec<&str> = left.split_whitespace().map(|s| s.trim_matches('"')).collect();
    let r: Vec<&str> = right.split_whitespace().map(|s| s.trim_matches('"')).collect();
    if l.is_empty() || r.is_empty() {
        return;
    }
    // 오른쪽에 버전이 없으면 파일 경로다(Go 문법). 경로 모양도 함께 본다.
    let b = r[0].as_bytes();
    let local = r.len() < 2 || b[0] == b'.' || b[0] == b'/' || r[0].contains('\\') || (b.len() > 1 && b[1] == b':');
    let key = (l[0].to_string(), l.get(1).map(|s| s.to_string()));
    map.entry(key).or_insert((r[0].to_string(), if local { None } else { r.get(1).map(|s| s.to_string()) }));
}

/// 실제 require 버전에 맞는 replace만 고른다. 버전 지정 replace가 전체 replace보다 앞선다.
fn lookup_replace<'a>(map: &'a GoReplaces, path: &str, ver: &str) -> Option<&'a (String, Option<String>)> {
    map.get(&(path.to_string(), Some(ver.to_string()))).or_else(|| map.get(&(path.to_string(), None)))
}

pub fn go_mod(text: &str, file: &str, outer_replaces: &GoReplaces) -> Vec<Package> {
    let mut reqs: Vec<(String, String)> = Vec::new();
    let mut replaces = GoReplaces::new();
    let mut block: Option<&str> = None;
    let push_req = |rest: &str, reqs: &mut Vec<(String, String)>| {
        let p: Vec<&str> = rest.split_whitespace().map(|s| s.trim_matches('"')).collect();
        if p.len() >= 2 {
            reqs.push((p[0].into(), p[1].into()));
        }
    };
    for raw in text.lines() {
        let l = go_strip_comment(raw);
        if l.is_empty() {
            continue;
        }
        if let Some(b) = block {
            if l == ")" {
                block = None;
                continue;
            }
            match b {
                "require" => push_req(l, &mut reqs),
                "replace" => parse_go_replace(l, &mut replaces),
                _ => {}
            }
            continue;
        }
        for kw in ["require", "replace", "exclude", "retract"] {
            let Some(rest) = l.strip_prefix(kw) else { continue };
            if !rest.is_empty() && !rest.starts_with([' ', '\t', '(']) {
                continue;
            }
            let rest = rest.trim();
            if rest == "(" {
                block = Some(kw);
            } else if kw == "require" {
                push_req(rest, &mut reqs);
            } else if kw == "replace" {
                parse_go_replace(rest, &mut replaces);
            }
        }
    }
    let mut out = Vec::new();
    for (path, ver) in reqs {
        // go.work의 replace가 go.mod의 replace보다 앞선다.
        let rep = lookup_replace(outer_replaces, &path, &ver).or_else(|| lookup_replace(&replaces, &path, &ver));
        let (p, v) = match rep {
            Some((_, None)) => continue, // 로컬 경로로 바꾼 모듈은 대조하지 않는다.
            Some((np, Some(nv))) => (np.clone(), nv.clone()),
            None => (path, ver),
        };
        out.push(Package { ecosystem: "Go", name: p, version: Some(v), spec: None, file: file.into() });
    }
    out
}

pub fn go_work(text: &str) -> (Vec<String>, GoReplaces) {
    let mut uses = Vec::new();
    let mut replaces = GoReplaces::new();
    let mut block: Option<&str> = None;
    for raw in text.lines() {
        let l = go_strip_comment(raw);
        if l.is_empty() {
            continue;
        }
        if let Some(b) = block {
            if l == ")" {
                block = None;
            } else if b == "use" {
                uses.push(l.trim_matches('"').to_string());
            } else if b == "replace" {
                parse_go_replace(l, &mut replaces);
            }
            continue;
        }
        if let Some(rest) = l.strip_prefix("use") {
            let rest = rest.trim();
            if rest == "(" {
                block = Some("use");
            } else if !rest.is_empty() {
                uses.push(rest.trim_matches('"').to_string());
            }
        } else if let Some(rest) = l.strip_prefix("replace") {
            let rest = rest.trim();
            if rest == "(" {
                block = Some("replace");
            } else {
                parse_go_replace(rest, &mut replaces);
            }
        }
    }
    (uses, replaces)
}

/// requirements 줄을 논리 줄로 모은다: `#` 뒤는 앞 공백과 상관없이 주석으로 떼고, 끝 `\`는 다음 줄과 잇는다.
/// 주석이 있는 줄 끝의 `\`는 주석 안이므로 이어 붙이지 않는다.
fn requirement_lines(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for raw in text.lines() {
        let l = raw.split('#').next().unwrap_or("");
        let had_comment = l.len() != raw.len();
        let t = l.trim_end();
        if !had_comment {
            if let Some(body) = t.strip_suffix('\\') {
                cur.push_str(body);
                cur.push(' ');
                continue;
            }
        }
        cur.push_str(t);
        out.push(std::mem::take(&mut cur));
    }
    if !cur.trim().is_empty() {
        out.push(cur);
    }
    out
}

/// 줄 중간의 pip 옵션(` --hash=...`, ` --global-option ...`, ` -C ...`)부터 뒤를 뗀다.
fn cut_inline_options(l: &str) -> &str {
    let b = l.as_bytes();
    for i in 1..b.len() {
        if b[i] == b'-' && b[i - 1].is_ascii_whitespace() && b.get(i + 1).is_some_and(|c| *c == b'-' || c.is_ascii_alphabetic()) {
            return &l[..i];
        }
    }
    l
}

/// `-r 파일`, `-r파일`, `--requirement 파일`, `--requirement=파일`의 대상 경로.
fn include_target(l: &str) -> Option<String> {
    let rest = if let Some(r) = l.strip_prefix("--requirement") {
        if !(r.starts_with('=') || r.starts_with(char::is_whitespace)) {
            return None;
        }
        r.strip_prefix('=').unwrap_or(r)
    } else {
        l.strip_prefix("-r")?
    };
    let t = rest.trim().trim_matches(|c| c == '"' || c == '\'');
    (!t.is_empty()).then(|| t.to_string())
}

/// PEP 440 epoch(`1!0.5`)만 `!`를 허용한다: `!`는 하나, 앞은 숫자만, 뒤는 비어 있지 않아야 한다.
fn epoch_ok(v: &str) -> bool {
    match v.split_once('!') {
        None => true,
        Some((ep, rest)) => !ep.is_empty() && ep.bytes().all(|b| b.is_ascii_digit()) && !rest.is_empty() && !rest.contains('!'),
    }
}

/// PEP 508 직접 참조(`pkg @ https://…`, `pkg[extra]@git+https://…`)의 이름과 주소.
/// 주소의 계정 정보 · 쿼리는 결과에 남기지 않는다(비공개 저장소 토큰이 들어 있는 일이 흔하다).
fn direct_reference(l: &str) -> Option<(&str, String)> {
    let name_end = l.find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')))?;
    let name = &l[..name_end];
    let mut rest = l[name_end..].trim_start();
    if rest.starts_with('[') {
        rest = rest.split_once(']')?.1.trim_start();
    }
    // 주소는 빈칸 앞까지다(뒤는 ` ; 환경 표시`나 pip 옵션).
    let url = rest.strip_prefix('@')?.split_whitespace().next()?;
    let (scheme, tail) = url.split_once("://")?;
    if name.is_empty() || scheme.is_empty() {
        return None;
    }
    let tail = tail.split(['?', '#']).next().unwrap_or("");
    let auth_end = tail.find('/').unwrap_or(tail.len());
    let host = tail[..auth_end].rsplit('@').next().unwrap_or("");
    Some((name, format!("{scheme}://{host}{}", &tail[auth_end..])))
}

/// requirements.txt: `==` 고정만 정확 대조하고 범위·미고정은 version None으로 남긴다.
/// 둘째 값은 `-r` 포함 대상(아직 풀지 않은 원문 경로).
pub fn requirements_with_includes(text: &str, file: &str) -> (Vec<Package>, Vec<String>) {
    let mut out = Vec::new();
    let mut includes = Vec::new();
    for line in requirement_lines(text) {
        let l = line.trim();
        if l.is_empty() {
            continue;
        }
        if l.starts_with('-') {
            if let Some(t) = include_target(l) {
                includes.push(t);
            }
            // -c(제약), -e(편집 설치), --index-url 등은 설치 패키지 목록이 아니다.
            continue;
        }
        if let Some((name, url)) = direct_reference(l) {
            // `이름 @ URL` 직접 참조: 설치되는 패키지지만 색인 버전이 아니라 정확히 대조할 수 없다(미고정으로 알린다).
            out.push(Package { ecosystem: "PyPI", name: pypi_normalize(name), version: None, spec: Some(format!("@ {url}")), file: file.into() });
            continue;
        }
        if l.contains("://") {
            continue;
        }
        let l = cut_inline_options(l);
        let l = l.split(';').next().unwrap_or("").trim();
        let name_end = l
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.'))
            .unwrap_or(l.len());
        let name = &l[..name_end];
        let mut rest = l[name_end..].trim();
        // 로컬 경로·파일 설치(`./pkg`, `.`, `x.whl`)는 패키지 이름이 아니다.
        let lower = name.to_ascii_lowercase();
        if name.is_empty()
            || name.starts_with('.')
            || rest.starts_with(['/', '\\'])
            || [".whl", ".tar.gz", ".zip", ".tgz"].iter().any(|e| lower.ends_with(e))
        {
            continue;
        }
        if rest.starts_with('[') {
            rest = rest.split_once(']').map(|x| x.1).unwrap_or("").trim();
        }
        let pinned = rest
            .strip_prefix("===")
            .or_else(|| rest.strip_prefix("=="))
            .map(str::trim)
            .filter(|v| !v.is_empty() && !v.contains(['*', ',', '<', '>', '~', '=', ' ']) && epoch_ok(v));
        out.push(Package {
            ecosystem: "PyPI",
            name: pypi_normalize(name),
            version: pinned.map(str::to_string),
            spec: if rest.is_empty() { None } else { Some(rest.to_string()) },
            file: file.into(),
        });
    }
    (out, includes)
}

pub fn requirements(text: &str, file: &str) -> Vec<Package> {
    requirements_with_includes(text, file).0
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::PathBuf;

    fn tmpdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("shield-vuln-lf-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn write(d: &Path, rel: &str, body: &str) {
        let p = fsutil::join_display(d, rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, body).unwrap();
    }

    fn has(p: &[Package], name: &str, ver: &str) -> bool {
        p.iter().any(|x| x.name == name && x.version.as_deref() == Some(ver))
    }

    fn codes(out: &Parsed) -> Vec<&str> {
        out.errors.iter().map(|e| e.1.as_str()).collect()
    }

    #[test]
    fn npm_v1_v3() {
        let v3 = json!({"lockfileVersion":3,"packages":{"":{"name":"app"},"node_modules/lodash":{"version":"4.17.20"},"node_modules/a/node_modules/minimist":{"version":"1.2.5"}}});
        let p = package_lock(&v3, "f");
        assert!(has(&p, "lodash", "4.17.20"));
        assert!(p.iter().any(|x| x.name == "minimist"));
        let v1 = json!({"lockfileVersion":1,"dependencies":{"a":{"version":"1.0.0","dependencies":{"minimist":{"version":"0.0.8"}}}}});
        assert_eq!(package_lock(&v1, "f").len(), 2);
    }

    #[test]
    fn npm_v1_alias_resolves_real_name() {
        let v1 = json!({"lockfileVersion":1,"dependencies":{
            "my-lodash":{"version":"npm:lodash@4.17.20"},
            "scoped-alias":{"version":"npm:@scope/real@2.0.0-beta.1"},
            "local":{"version":"file:../local"},
            "gh":{"version":"github:user/repo#abc"},
            "tar":{"version":"https://example.invalid/x.tgz"}
        }});
        let p = package_lock(&v1, "f");
        assert!(has(&p, "lodash", "4.17.20"), "{p:?}");
        assert!(has(&p, "@scope/real", "2.0.0-beta.1"), "{p:?}");
        assert!(!p.iter().any(|x| x.name == "my-lodash" || x.name == "scoped-alias"));
        assert_eq!(p.len(), 2, "{p:?}");
        // v3 packages 절의 별칭은 name 필드를 쓴다.
        let v3 = json!({"packages":{"node_modules/my-lodash":{"name":"lodash","version":"4.17.20"}}});
        assert!(has(&package_lock(&v3, "f"), "lodash", "4.17.20"));
    }

    #[test]
    fn pnpm_cargo_poetry() {
        let pn = "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolution: {integrity: x}\n\n  '@scope/pkg@1.0.0(react@18.0.0)':\n    resolution: {}\n  /minimist/1.2.5:\n    dev: false\n";
        let p = pnpm_lock(pn, "f");
        assert_eq!(p.len(), 3, "{p:?}");
        assert!(has(&p, "@scope/pkg", "1.0.0"));
        let cl = "version = 3\n\n[[package]]\nname = \"smallvec\"\nversion = \"1.6.0\"\nsource = \"x\"\n\n[[package]]\nname = \"serde\"\nversion = \"1.0.0\"\n";
        assert_eq!(toml_packages(cl, "crates.io", "f").len(), 2);
        let po = "[[package]]\nname = \"requests\"\nversion = \"2.30.0\"\n\n[package.dependencies]\nidna = \"*\"\n\n[[package]]\nname = \"idna\"\nversion = \"3.4\"\n";
        assert_eq!(toml_packages(po, "PyPI", "f").len(), 2);
    }

    #[test]
    fn pnpm_key_formats() {
        assert_eq!(pnpm_key("lodash@4.17.20"), Some(("lodash", "4.17.20")));
        assert_eq!(pnpm_key("/lodash@4.17.20"), Some(("lodash", "4.17.20")));
        assert_eq!(pnpm_key("/lodash/4.17.20"), Some(("lodash", "4.17.20")));
        assert_eq!(pnpm_key("/@babel/core/7.0.0"), Some(("@babel/core", "7.0.0")));
        assert_eq!(pnpm_key("@babel/core@7.0.0(supports-color@5.5.0)"), Some(("@babel/core", "7.0.0")));
        // 옛 형식 피어 접미사(스코프 피어 안의 '/' 포함)를 먼저 뗀다.
        assert_eq!(pnpm_key("/react-dom/16.0.0_react@16.0.0"), Some(("react-dom", "16.0.0")));
        assert_eq!(pnpm_key("/pkg/1.0.0_@scope/peer@2.0.0+other@1.0.0"), Some(("pkg", "1.0.0")));
        assert_eq!(pnpm_key("/@scope/pkg/1.2.3_@types/node@18.0.0"), Some(("@scope/pkg", "1.2.3")));
        // 이름에 '_'가 있어도 옛 형식에서 잘리지 않는다.
        assert_eq!(pnpm_key("/string_decoder/1.1.1"), Some(("string_decoder", "1.1.1")));
        assert_eq!(pnpm_key("string_decoder@1.1.1"), Some(("string_decoder", "1.1.1")));
        // 다바이트 첫 글자에서 패닉하지 않는다.
        assert_eq!(pnpm_key("한글패키지@1.0.0"), Some(("한글패키지", "1.0.0")));
        assert_eq!(pnpm_key("/한글/1.0.0"), Some(("한글", "1.0.0")));
        assert_eq!(pnpm_key("한"), None);
        assert_eq!(pnpm_key("@"), None);
        assert_eq!(pnpm_key("@scope"), None);
        assert_eq!(pnpm_key("pkg@file:../x"), None);
        assert_eq!(pnpm_key("pkg@https://x/y.tgz"), None);
    }

    #[test]
    fn pnpm_lock_korean_and_old_format() {
        let pn = "lockfileVersion: 5.4\n\npackages:\n\n  /한글/1.0.0:\n    dev: false\n  /react-dom/16.0.0_react@16.0.0:\n    dev: false\n  '한국어@2.0.0':\n    resolution: {}\n";
        let p = pnpm_lock(pn, "f");
        assert!(has(&p, "한글", "1.0.0"), "{p:?}");
        assert!(has(&p, "react-dom", "16.0.0"), "{p:?}");
        assert!(has(&p, "한국어", "2.0.0"), "{p:?}");
    }

    #[test]
    fn go_and_requirements() {
        let gm = "module x\n\ngo 1.21\n\nrequire golang.org/x/text v0.3.7\nrequire (\n\tgithub.com/a/b v1.0.0 // indirect\n\tgithub.com/c/d v1.2.0\n)\nreplace github.com/c/d => github.com/c/d v1.3.0\nreplace github.com/a/b => ../b\n";
        let p = go_mod(gm, "f", &GoReplaces::new());
        assert_eq!(p.len(), 2, "{p:?}");
        assert!(has(&p, "github.com/c/d", "v1.3.0"));
        let (uses, rep) = go_work("go 1.21\nuse (\n\t./svc\n)\nreplace golang.org/x/text => golang.org/x/text v0.3.8\n");
        assert_eq!(uses, vec!["./svc".to_string()]);
        let p2 = go_mod(gm, "f", &rep);
        assert!(has(&p2, "golang.org/x/text", "v0.3.8"));
        let r = requirements("requests==2.30.0\nflask>=2.0\nDjango\nnumpy==1.*\n# c\n-r other.txt\nPyYAML[extra]==6.0 ; python_version>'3'\n", "f");
        assert_eq!(r.len(), 5);
        assert_eq!(r.iter().filter(|x| x.version.is_none()).count(), 3);
        assert!(has(&r, "pyyaml", "6.0"));
    }

    #[test]
    fn go_replace_versioned_left_side() {
        let gm = "module x\nrequire (\n\tgithub.com/a/b v1.0.0\n\tgithub.com/c/d v1.2.0\n\tgithub.com/e/f v0.1.0\n)\n\
                  replace github.com/a/b v0.9.0 => github.com/a/b v1.5.0\n\
                  replace (\n\tgithub.com/c/d v1.2.0 => github.com/c/d v1.2.9\n\tgithub.com/c/d => github.com/c/d v9.9.9\n)\n\
                  replace github.com/e/f v0.1.0 => ./local\n";
        let p = go_mod(gm, "f", &GoReplaces::new());
        // 다른 버전을 가리키는 replace는 적용하지 않는다.
        assert!(has(&p, "github.com/a/b", "v1.0.0"), "{p:?}");
        // 버전 지정 replace가 전체 replace보다 앞선다.
        assert!(has(&p, "github.com/c/d", "v1.2.9"), "{p:?}");
        // 실제 버전에 맞는 로컬 replace는 대조에서 뺀다.
        assert!(!p.iter().any(|x| x.name == "github.com/e/f"), "{p:?}");
        // go.work의 replace가 우선한다.
        let (_, rep) = go_work("go 1.21\nreplace github.com/c/d => github.com/c/d v2.0.0\n");
        let p = go_mod(gm, "f", &rep);
        assert!(has(&p, "github.com/c/d", "v2.0.0"), "{p:?}");
        let (_, rep) = go_work("go 1.21\nreplace github.com/c/d v1.0.0 => github.com/c/d v2.0.0\n");
        let p = go_mod(gm, "f", &rep);
        assert!(has(&p, "github.com/c/d", "v1.2.9"), "go.work replace도 버전이 맞을 때만: {p:?}");
    }

    #[test]
    fn requirements_comments_continuations_options() {
        let t = "requests==2.30.0#pinned\n\
                 flask==2.0.1 \\\n    --hash=sha256:aaaa \\\n    --hash=sha256:bbbb\n\
                 # note ending with backslash \\\n\
                 django==4.2.0\n\
                 Foo__Bar.baz==1.0 --global-option=x\n\
                 urllib3 == 1.26.5 ; python_version >= \"3.7\" --hash=sha256:cc\n\
                 ./local/pkg\n\
                 .\n\
                 -e git+https://example.invalid/x.git#egg=x\n\
                 -c constraints.txt\n\
                 a===1.0\n";
        let r = requirements(t, "f");
        assert!(has(&r, "requests", "2.30.0"), "{r:?}");
        assert!(has(&r, "flask", "2.0.1"), "{r:?}");
        assert!(has(&r, "django", "4.2.0"), "comment ending with backslash must not swallow next line: {r:?}");
        assert!(has(&r, "foo-bar-baz", "1.0"), "{r:?}");
        assert!(has(&r, "urllib3", "1.26.5"), "{r:?}");
        assert!(has(&r, "a", "1.0"), "{r:?}");
        assert_eq!(r.len(), 6, "{r:?}");
        let (_, inc) = requirements_with_includes("-r base.txt\n-rdev.txt\n--requirement=sub/x.txt\n--requirement more.txt\n-c c.txt\n", "f");
        assert_eq!(inc, vec!["base.txt", "dev.txt", "sub/x.txt", "more.txt"]);
    }

    #[test]
    fn requirements_includes_resolved_within_scope() {
        let d = tmpdir("reqinc");
        let root = d.join("proj");
        write(&root, "requirements.txt", "-r reqs/base.txt\nflask==2.0.1\n-r missing.txt\n-r ../../outside.txt\n-r https://example.invalid/r.txt\n-r C:\\abs.txt\n");
        write(&root, "reqs/base.txt", "requests==2.30.0\n-r ../requirements.txt\n-r common.in\n");
        write(&root, "reqs/common.in", "idna==3.4\n");
        write(&d, "outside.txt", "evil==1.0\n");
        let mut out = Parsed::default();
        parse_file(&root, "requirements.txt", &mut out);
        let p = &out.packages;
        assert!(has(p, "flask", "2.0.1"));
        assert!(p.iter().any(|x| x.name == "requests" && x.file == "reqs/base.txt"), "{p:?}");
        assert!(p.iter().any(|x| x.name == "idna" && x.file == "reqs/common.in"), "{p:?}");
        assert!(!p.iter().any(|x| x.name == "evil"), "범위 밖 파일을 읽으면 안 된다");
        // 순환(base → requirements.txt)은 다시 읽지 않는다.
        assert_eq!(p.iter().filter(|x| x.name == "flask").count(), 1);
        let c = codes(&out);
        assert!(c.contains(&"REQUIREMENTS_INCLUDE_UNREADABLE"), "{c:?}");
        assert_eq!(c.iter().filter(|x| **x == "REQUIREMENTS_INCLUDE_OUT_OF_SCOPE").count(), 2, "{c:?}");
        assert!(c.contains(&"REQUIREMENTS_INCLUDE_REMOTE"), "{c:?}");
        // 이미 포함으로 읽은 파일은 걸음에서 다시 읽지 않는다.
        let before = out.packages.len();
        parse_file(&root, "reqs/base.txt", &mut out);
        assert_eq!(out.packages.len(), before);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn go_work_use_paths_validated() {
        let d = tmpdir("gowork");
        let root = d.join("ws");
        write(&root, "go.work", "go 1.21\nuse (\n\t./svc\n\t../escape\n\t/abs/path\n\tC:\\abs\n\t\\\\server\\share\n\t./nomod\n)\nuse \"./other\"\n");
        write(&root, "svc/go.mod", "module svc\nrequire golang.org/x/text v0.3.7\n");
        write(&root, "other/go.mod", "module other\nrequire github.com/a/b v1.0.0\n");
        std::fs::create_dir_all(root.join("nomod")).unwrap();
        write(&d, "escape/go.mod", "module esc\nrequire evil.example/x v1.0.0\n");
        let mut out = Parsed::default();
        parse_file(&root, "go.work", &mut out);
        assert!(has(&out.packages, "golang.org/x/text", "v0.3.7"));
        assert!(has(&out.packages, "github.com/a/b", "v1.0.0"));
        assert!(!out.packages.iter().any(|x| x.name.contains("evil")));
        assert!(out.packages.iter().any(|x| x.file == "svc/go.mod"));
        let c = codes(&out);
        assert_eq!(c.iter().filter(|x| **x == "GO_WORK_USE_OUT_OF_SCOPE").count(), 4, "{c:?}");
        assert!(c.contains(&"GO_WORK_USE_UNREADABLE"), "{c:?}");
        assert!(out.visited.contains("svc/go.mod"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn go_work_sibling_module_within_scope() {
        let d = tmpdir("gowork-sib");
        let root = d.join("scope");
        write(&root, "app/go.work", "go 1.21\nuse (\n\t.\n\t../shared\n\t../../outside\n)\n");
        write(&root, "app/go.mod", "module app\nrequire golang.org/x/text v0.3.7\n");
        write(&root, "shared/go.mod", "module shared\nrequire github.com/a/b v1.0.0\n");
        write(&d, "outside/go.mod", "module out\nrequire evil.example/x v1.0.0\n");
        let mut out = Parsed::default();
        parse_file(&root, "app/go.work", &mut out);
        assert!(has(&out.packages, "github.com/a/b", "v1.0.0"), "{out:?}");
        assert!(out.packages.iter().any(|x| x.file == "shared/go.mod"));
        assert!(has(&out.packages, "golang.org/x/text", "v0.3.7"));
        assert!(!out.packages.iter().any(|x| x.name.contains("evil")));
        assert_eq!(codes(&out), vec!["GO_WORK_USE_OUT_OF_SCOPE"], "범위 밖 탈출만 막는다");
        assert!(out.visited.contains("shared/go.mod"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn poetry_lock_syntax_and_structure() {
        let good = "# generated\n[[package]]\nname = \"requests\"\nversion = \"2.30.0\"\ndescription = \"HTTP \\\"for\\\" humans\"\noptional = false\n\
                    python-versions = \">=3.7\"\nfiles = [\n    {file = \"requests-2.30.0.tar.gz\", hash = \"sha256:aa\"},\n    {file = \"x.whl\", hash = \"sha256:bb\"},\n]\n\n\
                    [package.dependencies]\nidna = \">=2.5,<4\"\nurllib3 = {version = \">=1.21.1,<3\", markers = \"python_version >= '3.7'\"}\n\n\
                    [package.extras]\nsocks = [\"PySocks (>=1.5.6,!=1.5.7)\"]\n\n\
                    [[package]]\nname = \"idna\"\nversion = \"3.4\"\nnotes = \"\"\"\nmulti [[package]\nline\"\"\"\nlit = '''a\nb'''\n\n\
                    [metadata]\nlock-version = \"2.0\"\npython-versions = \"^3.9\"\ncontent-hash = \"abc\"\n";
        assert_eq!(poetry_lock_check(good), Ok(()));
        assert_eq!(toml_packages(good, "PyPI", "f").len(), 2);
        assert_eq!(poetry_lock_check("package = []\n\n[metadata]\ncontent-hash = \"x\"\n"), Ok(()), "의존성 없는 프로젝트");
        for bad in [
            "[[package]\nname = \"a\"\nversion = \"1\"\n",
            "[[package]]\nname = \"a\"\nversion = \"1\"\nfiles = [\n    {file = \"a\", hash = \"sha256:x\"},\n",
            "[[package]]\nname = \"a\"\nversion = \"1\"\ndescription = \"cut",
            "[[package]]\nname = \"a\"\nversion = \"1\"\nnotes = \"\"\"never closed\n",
            "[[package]]\nname = \"a\"\nversion = \"1\"\ndeps = {x = \"1\"\n",
            "[[package]]\nname = \"a\"\nversion = \"1\" junk\n",
            "[[package]]\nname = \"a\"\nversion =\n",
        ] {
            assert_eq!(poetry_lock_check(bad), Err("PARSE_FAILED"), "{bad:?}");
        }
        for bad in ["[metadata]\ncontent-hash = \"x\"\n", "[[package]]\nname = \"a\"\n", "[[package]]\nname = \"\"\nversion = \"1\"\n", "[[package]]\nname = \"a\"\nversion = 1\n"] {
            assert_eq!(poetry_lock_check(bad), Err("LOCKFILE_STRUCTURE_INVALID"), "{bad:?}");
        }
        let d = tmpdir("poetry");
        write(&d, "poetry.lock", "[[package]]\nname = \"requests\"\nversion = \"2.30.0\"\n\n[[package]]\nname = \"idna\"\nversion = \"3.4\"\nfiles = [\n");
        let mut out = Parsed::default();
        parse_file(&d, "poetry.lock", &mut out);
        assert_eq!(codes(&out), vec!["PARSE_FAILED"]);
        assert!(has(&out.packages, "requests", "2.30.0"), "읽을 수 있는 블록은 그대로 대조");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn pnpm_lock_syntax_and_structure() {
        let good = "lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: true\n\nimporters:\n\n  .:\n    dependencies:\n      lodash:\n        specifier: ^4.17.20\n        version: 4.17.20\n\n\
                    packages:\n\n  lodash@4.17.20:\n    resolution: {integrity: sha512-x, tarball: https://example.invalid/l.tgz}\n    os: [darwin, linux]\n    cpu:\n      - x64\n      - arm64\n\n\
                    '@scope/pkg@1.0.0(react@18.0.0)':\n    resolution: {}\n    description: it's fine # 주석\n\nsnapshots:\n\n  lodash@4.17.20: {}\n";
        assert_eq!(pnpm_lock_check(good), Ok(()));
        for bad in [
            "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolution: {integrity: sha512-x\n",
            "lockfileVersion: '9.0'\n\npackages:\n\n  'lodash@4.17.20:\n    resolution: {}\n",
            "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n",
            "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolu",
            "lockfileVersion: '9.0'\npackages:\n\t lodash@4.17.20: {}\n",
        ] {
            assert_eq!(pnpm_lock_check(bad), Err("PARSE_FAILED"), "{bad:?}");
        }
        assert_eq!(pnpm_lock_check("packages:\n  lodash@4.17.20:\n    resolution: {}\n"), Err("LOCKFILE_STRUCTURE_INVALID"));
        let d = tmpdir("pnpmcut");
        write(&d, "pnpm-lock.yaml", "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolution: {integrity: sha512-x}\n\n  minimist@1.2.5:\n");
        let mut out = Parsed::default();
        parse_file(&d, "pnpm-lock.yaml", &mut out);
        assert_eq!(codes(&out), vec!["PARSE_FAILED"]);
        assert!(has(&out.packages, "lodash", "4.17.20"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn go_mod_and_work_syntax() {
        let gm = "module example.com/x\n\ngo 1.21\n\ntoolchain go1.21.5\n\nrequire golang.org/x/text v0.3.7\nrequire (\n\tgithub.com/a/b v1.0.0 // indirect\n)\n\
                  replace github.com/a/b => ../b\nexclude github.com/c/d v1.0.0\nretract [v1.0.0, v1.0.5] // 사고\nretract (\n\tv0.9.0\n)\ngodebug default=go1.21\n";
        assert_eq!(go_mod_check(gm, false), Ok(()));
        assert_eq!(go_mod_check("go 1.21\nuse (\n\t./svc\n\t\"./other dir\"\n)\nreplace a => b v1.0.0\n", true), Ok(()));
        for bad in [
            "module x\nrequire (\n\tgithub.com/a/b v1.0.0\n",
            "module x\nrequire (\n\tgithub.com/a/b\n)\n",
            "module x\nrequire github.com/a/b\n",
            "module x\nreplace github.com/a/b =>\n",
            "module x\nrequ",
            "module \"x\nrequire a v1\n",
            "module x\nrequire (\n\ta v1\n\tb v2 (\n)\n",
        ] {
            assert_eq!(go_mod_check(bad, false), Err("PARSE_FAILED"), "{bad:?}");
        }
        assert_eq!(go_mod_check("go 1.21\nuse (\n\t./svc\n", true), Err("PARSE_FAILED"));
        assert_eq!(go_mod_check("go 1.21\nrequire a v1\n", true), Err("PARSE_FAILED"), "go.work에는 require가 없다");
        assert_eq!(go_mod_check("require a v1\n", false), Err("LOCKFILE_STRUCTURE_INVALID"));
        assert_eq!(go_mod_check("use ./svc\n", true), Err("LOCKFILE_STRUCTURE_INVALID"));
        // 손상된 go.mod · go.work · go.work가 가리키는 go.mod 모두 오류로 남는다(complete: false).
        let d = tmpdir("gocut");
        write(&d, "m/go.mod", "module m\nrequire (\n\tgolang.org/x/text v0.3.7\n");
        write(&d, "w/go.work", "go 1.21\nuse (\n\t./svc\n");
        write(&d, "w/svc/go.mod", "module svc\nrequire github.com/a/b\n");
        let mut out = Parsed::default();
        parse_file(&d, "m/go.mod", &mut out);
        parse_file(&d, "w/go.work", &mut out);
        let errs: Vec<(&str, &str)> = out.errors.iter().map(|(f, c)| (f.as_str(), c.as_str())).collect();
        assert!(errs.contains(&("m/go.mod", "PARSE_FAILED")), "{errs:?}");
        assert!(errs.contains(&("w/go.work", "PARSE_FAILED")), "{errs:?}");
        assert!(errs.contains(&("w/svc/go.mod", "PARSE_FAILED")), "{errs:?}");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn pnpm_top_level_comment_keeps_section() {
        let pn = "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolution: {integrity: x}\n# 들여쓰지 않은 주석\n  minimist@1.2.5:\n    resolution: {}\n#\n  '@a/b@1.0.0':\n    resolution: {}\n\nimporters:\n  x@9.9.9:\n    y: z\n";
        let p = pnpm_lock(pn, "f");
        assert!(has(&p, "lodash", "4.17.20"), "{p:?}");
        assert!(has(&p, "minimist", "1.2.5"), "주석 뒤 패키지도 같은 절: {p:?}");
        assert!(has(&p, "@a/b", "1.0.0"), "{p:?}");
        assert!(!p.iter().any(|x| x.name == "x"), "다른 절 키는 읽지 않는다: {p:?}");
    }

    #[test]
    fn requirements_epoch_pins() {
        let r = requirements("x==1!0.5\ny===2!1.0\nz==1!\nw==a!1\nv==1!2!3\nu!=1.0\n", "f");
        assert!(has(&r, "x", "1!0.5"), "{r:?}");
        assert!(has(&r, "y", "2!1.0"), "{r:?}");
        for n in ["z", "w", "v", "u"] {
            assert!(r.iter().any(|p| p.name == n && p.version.is_none()), "{n}: {r:?}");
        }
    }

    #[test]
    fn package_header_with_inline_comment() {
        for h in ["[[package]] # core", "[[ package ]]", "[[package]]#x"] {
            let t = format!("version = 3\n\n{h}\nname = \"smallvec\"\nversion = \"1.6.0\"\n\n[[package]]\nname = \"b\"\nversion = \"1.0.0\"\n");
            assert_eq!(cargo_lock_check(&t), Ok(()), "{h}");
            let p = toml_packages(&t, "crates.io", "f");
            assert!(has(&p, "smallvec", "1.6.0") && has(&p, "b", "1.0.0"), "{h}: {p:?}");
        }
        assert!(toml_packages("[[package.x]]\nname = \"a\"\nversion = \"1\"\n", "PyPI", "f").is_empty());
    }

    #[test]
    fn requirements_direct_url_is_recorded_unpinned() {
        let t = "My_Pkg @ https://user:s3cret@files.example.invalid/my-1.0.whl?sig=abc ; python_version > \"3.8\"\n\
                 tool[x,y]@git+https://example.invalid/t.git@main#egg=tool\n\
                 git+https://example.invalid/z.git\nhttps://example.invalid/a.whl\nrequests==2.30.0\n";
        let r = requirements(t, "f");
        assert_eq!(r.len(), 3, "{r:?}");
        let get = |n: &str| r.iter().find(|p| p.name == n).unwrap();
        assert_eq!(get("my-pkg").version, None);
        assert_eq!(get("my-pkg").spec.as_deref(), Some("@ https://files.example.invalid/my-1.0.whl"));
        assert_eq!(get("tool").spec.as_deref(), Some("@ git+https://example.invalid/t.git@main"));
        assert!(has(&r, "requests", "2.30.0"));
    }

    #[test]
    fn package_lock_structure_errors() {
        assert!(package_lock_structure(&json!({"lockfileVersion": 3, "packages": {"": {}, "node_modules/a": {"version": "1.0.0"}}})).is_ok());
        assert!(package_lock_structure(&json!({"lockfileVersion": 1, "dependencies": {"a": {"version": "1.0.0", "dependencies": {"b": {"version": "2.0.0"}}}}})).is_ok());
        assert!(package_lock_structure(&json!({"lockfileVersion": 1, "requires": true})).is_ok(), "의존성 없는 v1");
        // 작업 공간 폴더와 그 링크는 version이 없어도 정상이다.
        assert!(package_lock_structure(&json!({"lockfileVersion": 3, "packages": {"": {}, "packages/ui": {"name": "ui"}, "node_modules/ui": {"resolved": "packages/ui", "link": true}}})).is_ok());
        for bad in [
            json!([]),
            json!("x"),
            json!({}),
            json!({"lockfileVersion": "3", "packages": {}}),
            json!({"lockfileVersion": 3}),
            json!({"lockfileVersion": 3, "packages": []}),
            json!({"lockfileVersion": 3, "packages": {"node_modules/a": "1.0.0"}}),
            json!({"lockfileVersion": 3, "packages": {"node_modules/a": {"version": 1}}}),
            json!({"lockfileVersion": 3, "packages": {"": {}, "node_modules/lodash": {}}}),
            json!({"lockfileVersion": 3, "packages": {"node_modules/lodash": {"version": " "}}}),
            json!({"lockfileVersion": 2, "packages": {"node_modules/a/node_modules/b": {"resolved": "x"}}}),
            json!({"lockfileVersion": 1, "dependencies": {"a": {}}}),
            json!({"lockfileVersion": 1, "dependencies": []}),
            json!({"lockfileVersion": 1, "dependencies": {"a": {"version": "1", "dependencies": {"b": 3}}}}),
        ] {
            assert_eq!(package_lock_structure(&bad), Err("LOCKFILE_STRUCTURE_INVALID"), "{bad}");
        }
        let d = tmpdir("plstruct");
        write(&d, "package-lock.json", r#"{"lockfileVersion": 3, "packages": []}"#);
        let mut out = Parsed::default();
        parse_file(&d, "package-lock.json", &mut out);
        assert_eq!(codes(&out), vec!["LOCKFILE_STRUCTURE_INVALID"]);
        write(&d, "a/package-lock.json", "[1, 2");
        parse_file(&d, "a/package-lock.json", &mut out);
        assert!(codes(&out).contains(&"PARSE_FAILED"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn cargo_lock_syntax_and_structure() {
        let good = "# This file is automatically @generated by Cargo.\n# It is not intended for manual editing.\nversion = 3\n\n\
                    [[package]]\nname = \"app\"\nversion = \"0.1.0\"\ndependencies = [\n \"serde\",\n \"smallvec 1.6.0\",\n]\n\n\
                    [[package]]\nname = \"smallvec\"\nversion = \"1.6.0\"\nsource = \"registry+https://github.com/rust-lang/crates.io-index\"\nchecksum = \"abc\"\ndependencies = [\"a\", \"b\"]\n\n\
                    [[package]]\nname = \"serde\"\nversion = \"1.0.0\"\ndependencies = []\n\n\
                    [metadata]\n\"checksum serde 1.0.0 (registry+https://github.com/rust-lang/crates.io-index)\" = \"x=y\"\n";
        assert_eq!(cargo_lock_check(good), Ok(()));
        assert_eq!(toml_packages(good, "crates.io", "f").len(), 3);
        for bad in [
            "[[package]]\nname = \"a\nversion = \"1\"\n",
            "[[package]\nname = \"a\"\nversion = \"1\"\n",
            "[[package]]\nname \"a\"\nversion = \"1\"\n",
            "[[package]]\nname = \"a\"\nversion = \"1\"\ndependencies = [\n \"x\",\n",
            "[[package]]\nname = \"a\"\nversion = \"1\" junk\n",
            "[[package]]\nname = \"a\"\nversion = \"1\"\ndependencies = [\n x,\n]\n",
            "{\"not\": \"toml\"}\n",
        ] {
            assert_eq!(cargo_lock_check(bad), Err("PARSE_FAILED"), "{bad:?}");
        }
        for bad in ["version = 3\n", "[[package]]\nname = \"a\"\n", "[[package]]\nversion = \"1\"\n", "[[package]]\nname = \"\"\nversion = \"1\"\n", "[[package]]\nname = \"a\"\nversion = 1\n"] {
            assert_eq!(cargo_lock_check(bad), Err("LOCKFILE_STRUCTURE_INVALID"), "{bad:?}");
        }
        let d = tmpdir("cargostruct");
        write(&d, "Cargo.lock", "version = 3\n\n[[package]]\nname = \"smallvec\"\nversion = \"1.6.0\"\n\n[[package]]\nname = \"broken\"\n");
        let mut out = Parsed::default();
        parse_file(&d, "Cargo.lock", &mut out);
        assert_eq!(codes(&out), vec!["LOCKFILE_STRUCTURE_INVALID"]);
        assert!(has(&out.packages, "smallvec", "1.6.0"), "읽을 수 있는 블록은 그대로 대조");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn size_limit_and_encoding() {
        let d = tmpdir("size");
        // UTF-16LE requirements.txt(PowerShell 5 `pip freeze >` 기본)도 읽는다.
        let body = "requests==2.30.0\r\n";
        let le: Vec<u8> = [0xFF, 0xFE].into_iter().chain(body.encode_utf16().flat_map(|u| u.to_le_bytes())).collect();
        std::fs::write(d.join("requirements.txt"), le).unwrap();
        let mut out = Parsed::default();
        parse_file(&d, "requirements.txt", &mut out);
        assert!(has(&out.packages, "requests", "2.30.0"), "{out:?}");
        // 32 MiB + 1바이트는 크기 한도 오류.
        let f = std::fs::File::create(d.join("Cargo.lock")).unwrap();
        f.set_len(MAX_LOCKFILE_BYTES + 1).unwrap();
        drop(f);
        let mut out = Parsed::default();
        parse_file(&d, "Cargo.lock", &mut out);
        assert_eq!(codes(&out), vec!["SIZE_LIMIT"]);
        let _ = std::fs::remove_dir_all(&d);
    }
}
