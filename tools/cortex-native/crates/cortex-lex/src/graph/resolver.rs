use super::*;
use regex::Regex;
use std::sync::{LazyLock, Mutex};

// Match 모듈찾기. The cache belongs to one request only, so edits to main
// (including a missing or malformed package.json) are visible next time.
pub(super) struct Resolver<'a> {
    root: &'a Path,
    files: &'a HashSet<&'a str>,
    mains: Mutex<HashMap<String, Option<String>>>,
}

impl<'a> Resolver<'a> {
    pub fn new(root: &'a Path, files: &'a HashSet<&'a str>) -> Self {
        Self {
            root,
            files,
            mains: Mutex::default(),
        }
    }

    fn main(&self, package: &str) -> Option<String> {
        let mut cache = self.mains.lock().unwrap();
        if let Some(main) = cache.get(package) {
            return main.clone();
        }
        let main = fs::read(self.root.join(package))
            .ok()
            .and_then(|data| serde_json::from_slice::<Value>(&data).ok())
            .and_then(|v| {
                v["main"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
            });
        cache.insert(package.to_owned(), main.clone());
        main
    }

    fn file(&self, base: &str) -> Option<String> {
        if self.files.contains(base) && module(base) {
            return Some(base.to_owned());
        }
        [".js", ".json"]
            .into_iter()
            .map(|ext| format!("{base}{ext}"))
            .find(|s| self.files.contains(s.as_str()))
    }

    pub fn dependencies(
        &self,
        rel: &str,
        src: &str,
        refs: &[Value],
        test: bool,
    ) -> (Vec<String>, bool, Vec<Value>) {
        if self.files.is_empty() {
            return (vec![], true, vec![]);
        }
        let mut deps = Deps {
            resolver: self,
            edges: Vec::new(),
            complete: true,
        };
        for r in refs {
            let s = r["s"].as_str().unwrap();
            if r["esm"] == true && s.contains(['%', '?', '#']) {
                let path = s.split(['?', '#']).next().unwrap();
                if path.contains(['%', '\\', '\t', '\r', '\n']) || path.ends_with(' ') {
                    deps.complete = false;
                } else {
                    deps.add(rel, path);
                }
            } else {
                deps.add(rel, s);
            }
        }
        let mut deferred = Vec::new();
        if test {
            // Keep only the ambiguous path fragments for Node. An unrelated
            // Array.join separator should not force every path through JS.
            test_clues(src, |local, parts| {
                let complete = deps.complete;
                deps.complete = true;
                deps.parts(if local { rel } else { "" }, parts);
                if !deps.complete {
                    deferred.push(json!([local, parts]));
                }
                deps.complete &= complete;
            });
        } else {
            deps.helper_paths(rel, src);
        }
        (deps.edges, deps.complete, deferred)
    }
}

struct Deps<'a> {
    resolver: &'a Resolver<'a>,
    edges: Vec<String>,
    complete: bool,
}

fn module(path: &str) -> bool {
    supported(path)
        || path
            .rsplit_once('.')
            .is_some_and(|(_, ext)| ext.eq_ignore_ascii_case("json"))
}

// Raw source clues intentionally include comments and strings containing
// sample code. This is 글자 in 관련시험.js, including the matching end quote.
fn literals(mut src: &str) -> impl Iterator<Item = &str> {
    std::iter::from_fn(move || {
        loop {
            let start = src.find(['\'', '"', '\x60'])?;
            let quote = src.as_bytes()[start];
            src = &src[start + 1..];
            let end = src.find(['\'', '"', '\x60', '\n', '$'])?;
            let body = &src[..end];
            src = &src[end..];
            if src.as_bytes()[0] == quote {
                src = &src[1..];
                return Some(body);
            }
        }
    })
}

fn child(dir: &str, name: &str) -> String {
    if dir == "." {
        name.to_owned()
    } else {
        format!("{dir}/{name}")
    }
}

impl Deps<'_> {
    fn push(&mut self, path: String) {
        if !self.edges.contains(&path) {
            self.edges.push(path);
        }
    }

    fn relative_path(&mut self, from: &str, spec: &str) -> Option<String> {
        // Let Node handle volume-relative paths and paths escaping and
        // re-entering the repository. Never read a package outside root.
        if spec.starts_with(['/', '\\']) || spec.contains([':', '\0']) {
            self.complete = false;
            return None;
        }
        let Some(path) = join(from, spec) else {
            if spec.contains("..") {
                self.complete = false;
            }
            return None;
        };
        if path.starts_with("..") {
            return None;
        }
        Some(if path.is_empty() { ".".into() } else { path })
    }

    fn add(&mut self, from: &str, spec: &str) {
        let Some(rel) = self.relative_path(from, spec) else {
            return;
        };
        let resolver = self.resolver;
        if let Some(file) = resolver.file(&rel) {
            self.push(file);
            return;
        }
        let package = child(&rel, "package.json");
        if resolver.files.contains(package.as_str()) {
            self.push(package.clone());
            if let Some(main) = resolver.main(&package) {
                let Some(entry) = self.relative_path(&package, &main) else {
                    self.complete = false;
                    return;
                };
                if let Some(file) = resolver
                    .file(&entry)
                    .or_else(|| resolver.file(&child(&entry, "index")))
                {
                    self.push(file);
                    return;
                }
            }
        }
        let index = child(&rel, "index");
        if let Some(file) = resolver.file(&index).or_else(|| {
            [
                format!("{rel}.cjs"),
                format!("{rel}.mjs"),
                format!("{index}.cjs"),
                format!("{index}.mjs"),
            ]
            .into_iter()
            .find(|p| resolver.files.contains(p.as_str()))
        }) {
            self.push(file);
        }
    }

    fn parts(&mut self, from: &str, parts: &[&str]) {
        if parts
            .iter()
            .any(|p| Path::new(p).has_root() || p.contains(':'))
        {
            self.complete = false;
            return;
        }
        let path = parts
            .iter()
            .copied()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join("/");
        self.add(from, &path);
    }

    fn helper_paths(&mut self, rel: &str, src: &str) {
        static CALL: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(
            r"(?-u:\b)(?:join|resolve)\([\s\x{feff}]*(?:__dirname|import\.meta\.dirname)[\s\x{feff}]*,([^()]+)\)"
        ).unwrap()
        });
        for call in CALL.captures_iter(src) {
            let args = &call[1];
            if args.encode_utf16().count() > 200 {
                continue;
            }
            let mut parts: Vec<_> = args
                .split(',')
                .map(|s| s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}'))
                .collect();
            if parts.last() == Some(&"") {
                parts.pop();
            }
            if parts.is_empty()
                || !parts.iter().all(|p| {
                    p.len() >= 2
                        && p.starts_with(['\'', '"', '\x60'])
                        && p.as_bytes().first() == p.as_bytes().last()
                        && !p[1..p.len() - 1].contains(['\'', '"', '\x60', '\n', '$'])
                })
            {
                self.complete = false;
                continue;
            }
            let parts: Vec<_> = parts.iter().map(|p| &p[1..p.len() - 1]).collect();
            if supported(parts.last().unwrap()) {
                self.parts(rel, &parts);
            }
        }
    }
}

fn test_clues(src: &str, mut visit: impl FnMut(bool, &[&str])) {
    static CALL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?-u:\b)(?:join|resolve)\(((?:[^()]|\([^()]*\))*)\)").unwrap()
    });
    for s in literals(src) {
        if s.starts_with("./") || s.starts_with("../") {
            visit(true, &[s]);
        } else if !s.starts_with('/')
            && s.contains('/')
            && module(s)
            && !s.contains(':')
            && !s.contains(|c: char| c.is_whitespace() || c == '\u{feff}')
        {
            visit(false, &[s]);
        }
    }
    for call in CALL.captures_iter(src) {
        let args = &call[1];
        let parts: Vec<_> = literals(args).collect();
        if !parts.is_empty() {
            let local = args.contains("__dirname") || args.contains("import.meta");
            visit(local, &parts);
        }
    }
}
