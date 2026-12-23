mod index;
mod tree;
pub(crate) use tree::index_entries;
use crate::{
    archive::text_reason,
    policy::*,
    refs::{self, Reference},
};
use cortex_core::{is_link, Deadline};
use rayon::prelude::*;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs, io,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tree::Tree;

fn source(s: &str) -> bool {
    re!(r"(?i)\.(?:[cm]?js|jsx|[cm]?ts|tsx|html?)$").is_match(s)
}
fn pkg(s: &str) -> bool {
    s == "package.json" || s.ends_with("/package.json")
}
fn io_error(path: &str, e: io::Error) -> Value {
    json!({"rule":"io_read_error","path":path,"error":e.to_string()})
}
fn kernel(text: &str) -> Option<usize> {
    let m = re!(r"(?i)(?:^|[^A-Za-z0-9_-])(origin-kernel)(?:$|[^A-Za-z0-9_-])")
        .captures(text)?
        .get(1)?;
    Some(1 + memchr::memchr_iter(b'\n', &text.as_bytes()[..m.start()]).count())
}

#[derive(Default, PartialEq, serde::Serialize, serde::Deserialize)]
struct Doc {
    // Zero for sealed documents. Local byte accounting never enters the index.
    #[serde(skip)]
    parsed_bytes: usize,
    digest: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    lf_digest: Option<String>,
    #[cfg(windows)]
    #[serde(skip_serializing_if = "Option::is_none")]
    lf_variant: Option<Arc<Doc>>,
    refs: Vec<Reference>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kernel: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    forbidden: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    package: Option<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    errors: Vec<Value>,
    failed: bool,
}
fn read(root: &Path, file: &str, cache: Option<&index::Index>) -> Arc<Doc> {
    let data = match fs::read(root.join(file)) {
        Ok(data) => data,
        Err(e) => {
            return Arc::new(Doc {
                failed: true,
                errors: vec![io_error(file, e)],
                ..Default::default()
            })
        }
    };
    let digest = cortex_core::sha256_reader(&data[..]).unwrap();
    if let Some(doc) = cache.and_then(|c| c.get(file)) {
        if doc.digest == digest || doc.lf_digest.as_ref() == Some(&digest) {
            return doc.clone();
        }
        #[cfg(windows)]
        if let Some(lf) = doc.lf_variant.as_ref().filter(|lf| lf.digest == digest) {
            return lf.clone();
        }
    }
    let text = String::from_utf8_lossy(&data);
    let mut doc = parse(file, &text);
    // Multi-line references can retain the original line endings. Seal the
    // independent LF extraction when the two documents cannot be shared.
    #[cfg(windows)]
    if cache.is_none() && !pkg(file) && text.contains("\r\n") {
        let lf = text.replace("\r\n", "\n");
        let mut variant = parse(file, &lf);
        if !variant.failed && variant.errors.is_empty() {
            let hash = cortex_core::sha256_reader(lf.as_bytes()).unwrap();
            if variant == doc {
                doc.lf_digest = Some(hash);
            } else {
                variant.digest = hash;
                doc.lf_variant = Some(Arc::new(variant));
            }
        }
    }
    doc.digest = digest;
    if cache.is_some() {
        doc.parsed_bytes = data.len();
    }
    Arc::new(doc)
}
fn parse(file: &str, text: &str) -> Doc {
    let mut doc = Doc {
        kernel: kernel(text),
        ..Default::default()
    };
    if pkg(file) {
        match serde_json::from_str(text.trim_start_matches('\u{feff}')) {
            Ok(p) => doc.package = Some(p),
            Err(e) => doc
                .errors
                .push(json!({"rule":"parse_failed","file":file,"error":e.to_string()})),
        }
    } else {
        doc.refs = refs::extract(file, text, &mut doc.errors);
        if !customer(file) && doc.kernel.is_none() {
            doc.forbidden = text_reason(text, file, 0);
        }
    }
    doc
}

// Directory contents can be shared by parallel batches, never by two scans.
// Do not hold the table lock across I/O or publish a partial/failed listing.
#[cfg(not(windows))]
type Names = HashSet<String>;
#[cfg(windows)]
type Names = Arc<HashSet<String>>;
#[cfg(windows)]
type Listing = Arc<std::sync::Mutex<Option<Names>>>;
#[cfg(windows)]
#[derive(Default)]
struct Listings(std::sync::Mutex<HashMap<String, Listing>>);

#[cfg(windows)]
impl Listings {
    fn read(&self, root: &Path, dir: &str) -> io::Result<Names> {
        let entry = self
            .0
            .lock()
            .unwrap()
            .entry(dir.to_owned())
            .or_default()
            .clone();
        let mut ready = entry.lock().unwrap();
        if let Some(names) = ready.as_ref() {
            return Ok(names.clone());
        }
        let Some(names) = external_names(root, dir)? else {
            return Ok(Names::default());
        };
        let names = Arc::new(names);
        *ready = Some(names.clone());
        Ok(names)
    }
}

struct Graph<'a> {
    root: &'a Path,
    canonical: PathBuf,
    tree: &'a Tree,
    cache: Option<&'a index::Index>,
    base: Option<&'a Graph<'a>>,
    docs: HashMap<String, Arc<Doc>>,
    resolved: HashMap<String, Option<String>>,
    external: HashMap<String, Names>,
    #[cfg(windows)]
    listings: &'a Listings,
    errors: Vec<Value>,
}

fn external_names(root: &Path, dir: &str) -> io::Result<Option<HashSet<String>>> {
    let mut names = HashSet::new();
    let items = match fs::read_dir(root.join(dir)) {
        Ok(items) => items,
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(None)
        }
        Err(e) => return Err(e),
    };
    for item in items {
        let item = item?;
        let mut name = item.file_name().to_string_lossy().to_lowercase();
        if item.file_type()?.is_dir() {
            name.push('/');
        }
        names.insert(name);
    }
    Ok(Some(names))
}
fn safe_candidate(p: &str) -> bool {
    !p.is_empty()
        && !p.contains([':', '\0'])
        && !p.starts_with(['/', '\\'])
        && !p.split(['/', '\\']).any(|s| s == "..")
}

impl Graph<'_> {
    // Share the runtime closure read-only. Extra paths, diagnostics and
    // reachability are scoped to each batch and merged in filename order.
    fn fork(&self) -> Graph<'_> {
        Graph {
            root: self.root,
            canonical: self.canonical.clone(),
            tree: self.tree,
            cache: self.cache,
            base: Some(self),
            #[cfg(windows)]
            listings: self.listings,
            docs: HashMap::new(),
            resolved: HashMap::new(),
            external: HashMap::new(),
            errors: Vec::new(),
        }
    }
    fn load_roots(
        &mut self,
        files: &[String],
        forced: &HashSet<String>,
    ) -> (HashSet<String>, HashSet<String>) {
        let docs: Vec<_> = files
            .par_iter()
            .map(|file| read(self.root, file, self.cache))
            .collect();
        for (file, doc) in files.iter().zip(docs) {
            self.errors.extend_from_slice(&doc.errors);
            self.docs.insert(file.clone(), doc);
        }
        let roots: Vec<_> = files
            .iter()
            .filter(|f| source(f) && (forced.contains(*f) || !non_runtime(f)))
            .cloned()
            .collect();
        let desktop = self.runtime(
            roots
                .iter()
                .filter(|f| f.starts_with("desktop/") || forced.contains(*f))
                .cloned()
                .collect(),
        );
        (desktop, self.runtime(roots))
    }

    fn resolve(&mut self, p: &str) -> Option<String> {
        if !safe_candidate(p) {
            return None;
        }
        if self.tree.files.get(p) == Some(&false) {
            return Some(p.to_owned());
        }
        if let Some(r) = self
            .resolved
            .get(p)
            .or_else(|| self.base.and_then(|base| base.resolved.get(p)))
        {
            return r.clone();
        }
        let found = self.probe(p);
        self.resolved.insert(p.to_owned(), found.clone());
        found
    }
    fn known_dir(&self, dir: &str) -> bool {
        if self.tree.dirs.contains(dir) || self.tree.links.contains(dir) {
            return true;
        }
        if self.tree.dirs.contains(dirname(dir)) {
            return self.tree.folded().contains(&dir.to_lowercase())
                && self.root.join(dir).is_dir();
        }
        self.external
            .get(dirname(dir))
            .or_else(|| self.base.and_then(|base| base.external.get(dirname(dir))))
            .is_some_and(|files| {
                files.contains(&format!(
                    "{}/",
                    dir.rsplit('/').next().unwrap().to_lowercase()
                ))
            })
    }
    fn probe(&mut self, p: &str) -> Option<String> {
        if let Some(found) = self.existing(p) {
            return Some(found);
        }
        let directory = self.known_dir(p);
        for ext in [
            ".js", ".cjs", ".mjs", ".ts", ".tsx", ".jsx", ".mts", ".cts", ".json", ".node",
        ] {
            if let Some(r) = self.existing(&format!("{p}{ext}")) {
                return Some(r);
            }
            if directory {
                if let Some(r) = self.existing(&format!("{p}/index{ext}")) {
                    return Some(r);
                }
            }
        }
        for (suffix, alt) in [
            (".js", ".ts"),
            (".js", ".tsx"),
            (".jsx", ".tsx"),
            (".mjs", ".mts"),
            (".cjs", ".cts"),
        ] {
            if let Some(stem) = p.strip_suffix(suffix) {
                if let Some(r) = self.existing(&format!("{stem}{alt}")) {
                    return Some(r);
                }
            }
        }
        None
    }
    fn existing(&mut self, p: &str) -> Option<String> {
        let dir = dirname(p);
        match self.tree.files.get(p) {
            Some(false) => return Some(p.to_owned()),
            Some(true) => (),
            None => {
                if self.tree.dirs.contains(p) || self.tree.links.contains(p) {
                    return None;
                }
                if self.tree.dirs.contains(dir) && !self.tree.folded().contains(&p.to_lowercase()) {
                    return None;
                }
                let files = if let Some(known) = self.base.and_then(|base| base.external.get(dir)) {
                    known
                } else {
                    self.external.entry(dir.to_owned()).or_insert_with(|| {
                        if self.tree.dirs.contains(dirname(dir))
                            && !self.tree.links.contains(dir)
                            && !self.tree.folded().contains(&dir.to_lowercase())
                        {
                            return Names::default();
                        }
                        #[cfg(windows)]
                        let result = self.listings.read(self.root, dir);
                        #[cfg(not(windows))]
                        let result = external_names(self.root, dir).map(Option::unwrap_or_default);
                        result.unwrap_or_else(|e| {
                            self.errors.push(io_error(dir, e));
                            Names::default()
                        })
                    })
                };
                if !files.contains(&p.rsplit('/').next().unwrap().to_lowercase()) {
                    return None;
                }
            }
        }
        let path = self.root.join(p);
        match fs::metadata(&path) {
            Ok(m) if m.is_file() => (),
            Err(e)
                if !matches!(
                    e.kind(),
                    io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
                ) =>
            {
                self.errors.push(io_error(p, e));
                return None;
            }
            _ => return None,
        }
        let real = match path.canonicalize() {
            Ok(r) => r,
            Err(e) => {
                self.errors.push(io_error(p, e));
                return None;
            }
        };
        if let Ok(rel) = real.strip_prefix(&self.canonical) {
            return Some(nfc(&rel.to_string_lossy().replace('\\', "/")).into_owned());
        }
        if p.split('/').any(|s| s == "node_modules") {
            return Some(p.to_owned());
        }
        self.errors
            .push(json!({"rule":"symlink_escape","path":p,"real":real}));
        None
    }
    fn doc(&mut self, p: &str) -> Arc<Doc> {
        if let Some(d) = self
            .docs
            .get(p)
            .or_else(|| self.base.and_then(|base| base.docs.get(p)))
        {
            return d.clone();
        }
        let d = read(self.root, p, self.cache);
        self.errors.extend_from_slice(&d.errors);
        self.docs.insert(p.to_owned(), d.clone());
        d
    }
    fn target(&mut self, r: &Reference) -> Option<String> {
        if r.kind == "html" {
            for name in &r.tails {
                if let Some(hit) = self.resolve(name) {
                    return Some(hit);
                }
            }
        }
        r.target.as_deref().and_then(|p| self.resolve(p))
    }

    fn runtime_edges(&mut self, cur: &str, edges: &mut Vec<String>) {
        let real = if self.tree.files.get(cur) == Some(&false) {
            None
        } else {
            self.resolve(cur).filter(|p| p != cur)
        };
        for name in std::iter::once(cur).chain(real.as_deref()) {
            for r in &self.doc(name).refs {
                if r.module() {
                    if let Some(next) = self.target(r) {
                        if !next.contains("/node_modules/") && source(&next) && !hard(&next) {
                            edges.push(next);
                        }
                    }
                }
            }
        }
    }

    fn runtime(&mut self, mut layer: Vec<String>) -> HashSet<String> {
        let mut visited: HashSet<_> = layer.iter().cloned().collect();
        while !layer.is_empty() {
            let mut edges = Vec::new();
            if layer.len() <= 32 {
                for name in &layer {
                    self.runtime_edges(name, &mut edges);
                }
            } else {
                // Resolve one breadth-first layer in parallel. Combine in source order
                // before advancing so cycles and links still share one visited set.
                let batches: Vec<_> = layer
                    .par_chunks(32)
                    .map(|chunk| {
                        let mut view = self.fork();
                        let mut hits = Vec::new();
                        for name in chunk {
                            view.runtime_edges(name, &mut hits);
                        }
                        (hits, view.docs, view.resolved, view.external, view.errors)
                    })
                    .collect();
                for (hits, docs, resolved, external, errors) in batches {
                    edges.extend(hits);
                    self.docs.extend(docs);
                    self.resolved.extend(resolved);
                    self.external.extend(external);
                    self.errors.extend(errors);
                }
            }
            layer.clear();
            for next in edges {
                if visited.insert(next.clone()) {
                    layer.push(next);
                }
            }
        }
        visited
    }

    fn reach(&mut self, start: String) -> Vec<Hit> {
        let allow = tool(&start);
        let mut queue = VecDeque::from([(start.clone(), allow, vec![start.clone()])]);
        let mut seen = HashSet::from([(start, allow)]);
        let mut found = Vec::new();
        while let Some((file, allow, chain)) = queue.pop_front() {
            if !source(&file) {
                continue;
            }
            let doc = self.doc(&file);
            let mut record = |target: &str, line: usize, is_tool| {
                found.push(Hit {
                    file: file.clone(),
                    chain: chain.clone(),
                    line,
                    is_tool,
                    resolved: target.to_owned(),
                })
            };
            if let Some(line) = doc.kernel {
                record("origin-kernel", line, false);
            } else if let Some(why) = &doc.forbidden {
                record(why, 1, false);
            }
            for r in &doc.refs {
                if let Some(hit) = r
                    .candidates()
                    .chain(r.prefixes.iter())
                    .find(|s| hard(s))
                    .or_else(|| r.parent())
                {
                    record(
                        if hit.is_empty() {
                            "(저장소 뿌리)"
                        } else {
                            hit
                        },
                        r.line,
                        false,
                    );
                    continue;
                }
                if !r.module() {
                    continue;
                }
                let Some(next) = self.target(r) else {
                    continue;
                };
                if hard(&next) {
                    record(&next, r.line, false);
                    continue;
                }
                if customer(&next) {
                    continue;
                }
                if tool(&next) && !allow {
                    record(&next, r.line, true);
                }
                let permit = allow || tool(&next);
                if seen.insert((next.clone(), permit)) {
                    let mut via = chain.clone();
                    via.push(next.clone());
                    queue.push_back((next, permit, via));
                }
            }
        }
        found
    }

    fn check(
        &mut self,
        file: &str,
        non_runtime: bool,
        desktop: bool,
        memo: &mut HashMap<String, Vec<Hit>>,
        out: &mut Vec<Value>,
    ) -> bool {
        let doc = self.doc(file);
        if doc.failed {
            return false;
        }
        if let Some(line) = doc.kernel {
            out.push(json!({"rule":"origin_kernel_token","file":file,"line":line}));
        }
        let real = if self.tree.files.get(file) == Some(&false) {
            None
        } else {
            self.resolve(file).filter(|p| p != file)
        };
        if let Some(link) = &real {
            if hard(link) || (!non_runtime && tool(link)) {
                out.push(json!({"rule":"hard_forbidden_reference","file":file,"line":1,"kind":"symlink","resolved":link}));
            }
            if !customer(link) {
                out.push(
                    json!({"rule":"symlink_outside_scope","file":file,"line":1,"resolved":link}),
                );
            }
        }
        for name in std::iter::once(file).chain(real.as_deref()) {
            if let Some(p) = &doc.package {
                package(name, p, out);
                continue;
            }
            let refs = if name == file {
                doc.clone()
            } else {
                self.doc(name)
            };
            for r in &refs.refs {
                let direct = |rule: &str| json!({"rule":rule,"file":file,"line":r.line,"kind":r.kind,"raw":r.raw});
                if let Some(target) = r.candidates().find(|s| hard(s)).cloned().or_else(|| {
                    r.candidates()
                        .filter_map(|p| self.resolve(p))
                        .find(|p| hard(p))
                }) {
                    let mut v = direct("hard_forbidden_reference");
                    v["resolved"] = json!(target);
                    out.push(v);
                    continue;
                }
                if let Some(hit) = r.prefixes.iter().find(|p| hard(p)) {
                    let mut v = direct("hard_forbidden_dynamic");
                    v["prefix"] = json!(hit);
                    out.push(v);
                    continue;
                }
                if let Some(hit) = r.parent() {
                    let mut v = direct("dynamic_corporate_parent_reference");
                    v["prefix"] = json!(hit);
                    out.push(v);
                    continue;
                }
                if !r.module() {
                    continue;
                }
                let Some(raw) = &r.target else {
                    continue;
                };
                let resolved = self.target(r);
                let dst = resolved.as_ref().unwrap_or(raw);
                let tool_hit = if tool(dst) {
                    Some(dst)
                } else if r.kind == "html" {
                    r.tails.iter().find(|p| tool(p))
                } else {
                    None
                };
                if let Some(hit) = tool_hit.filter(|_| {
                    !non_runtime && (desktop || !(legacy(file, dst) || legacy(file, raw)))
                }) {
                    let mut v = direct("runtime_internal_tool_reference");
                    v["resolved"] = json!(hit);
                    out.push(v);
                }
                if let Some(next) = resolved.filter(|p| !customer(p)) {
                    for h in memo
                        .entry(next.clone())
                        .or_insert_with(|| self.reach(next))
                        .iter()
                    {
                        if h.is_tool && non_runtime {
                            continue;
                        }
                        let rule = if h.is_tool {
                            "transitive_internal_tool_reference"
                        } else {
                            "transitive_hard_forbidden"
                        };
                        out.push(json!({"rule":rule,"file":file,"line":r.line,"via":h.chain,"viaFile":h.file,"viaLine":h.line,"resolved":h.resolved}));
                    }
                }
            }
        }
        true
    }
}

struct Hit {
    file: String,
    chain: Vec<String>,
    line: usize,
    is_tool: bool,
    resolved: String,
}
fn evaluate(
    graph: &mut Graph<'_>,
    files: &[String],
    forced: &HashSet<String>,
    desktop: &HashSet<String>,
    reached: &HashSet<String>,
    exporting: bool,
    out: &mut Vec<Value>,
) -> usize {
    let mut files = files.iter().collect::<Vec<_>>();
    let listed: HashSet<_> = files.iter().copied().collect();
    let mut extra: Vec<_> = reached
        .iter()
        .filter(|f| customer(f) && !listed.contains(*f))
        .collect();
    extra.sort_unstable();
    files.extend(extra);
    let check = |graph: &mut Graph<'_>, files: &[&String], out: &mut Vec<Value>| {
        let mut memo = HashMap::new();
        let mut count = 0;
        for &file in files {
            let dev = !forced.contains(file) && !reached.contains(file) && non_runtime(file);
            if graph.check(file, dev, desktop.contains(file), &mut memo, out) {
                count += 1;
            }
        }
        count
    };
    let mut scanned = 0;
    if exporting || files.len() <= 128 {
        scanned = check(graph, &files, out);
    } else {
        let batches: Vec<_> = files
            .par_chunks(48)
            .map(|batch| {
                let mut local = graph.fork();
                let mut result = Vec::new();
                let count = check(&mut local, batch, &mut result);
                (count, result, local.errors)
            })
            .collect();
        for (count, result, errors) in batches {
            scanned += count;
            out.extend(result);
            graph.errors.extend(errors);
        }
    }
    scanned
}

// Only the streaming caller owns this table. Each entry was parsed from
// live bytes, never from an input frame or a file supplied as an index.
#[derive(Default)]
pub(super) struct Recent {
    root: PathBuf,
    docs: index::Index,
}

impl Recent {
    fn take_for(&mut self, root: &Path, cache: &mut index::Index) {
        let previous = std::mem::take(&mut self.docs);
        if self.root == root {
            cache.extend(previous);
        }
        self.root = root.to_path_buf();
    }

    fn remember(&mut self, docs: &HashMap<String, Arc<Doc>>) {
        let mut remaining = 24 * 1024 * 1024;
        let mut candidates: Vec<_> = docs
            .iter()
            .filter(|(name, doc)| {
                doc.parsed_bytes > 0
                    && !doc.failed
                    && doc.errors.is_empty()
                    && doc.kernel.is_none()
                    && doc.forbidden.is_none()
                    && doc.package.is_none()
                    && !name
                        .split('/')
                        .any(|s| s.eq_ignore_ascii_case("node_modules"))
            })
            .collect();
        // Keep a stable subset even if the graph's hash seed or insertion order changes.
        candidates.sort_unstable_by(|(a, x), (b, y)| {
            y.parsed_bytes.cmp(&x.parsed_bytes).then_with(|| a.cmp(b))
        });
        for (name, doc) in candidates {
            if self.docs.len() >= 512 {
                break;
            }
            if doc.parsed_bytes > remaining {
                continue;
            }
            remaining -= doc.parsed_bytes;
            self.docs.insert(name.clone(), doc.clone());
        }
    }
}

pub fn scan(
    root: &Path,
    out: &mut Vec<Value>,
    deadline: Deadline,
    export: Option<&mut String>,
    recent: Option<&mut Recent>,
) -> Result<usize, String> {
    let valid = root.is_dir();
    let use_index = valid && export.is_none() && root.join(".git").exists();
    let mut recent = match recent {
        Some(r) if !use_index => {
            *r = Recent::default();
            None
        }
        other => other,
    };
    if !valid {
        out.push(json!({"rule":"invalid_repo_root","path":root}));
        return Ok(0);
    }

    let ((mut tree, pending), mut cache) = rayon::join(
        || tree::list(root),
        || {
            if use_index {
                index::load().unwrap_or_default()
            } else {
                std::borrow::Cow::Owned(index::Index::new())
            }
        },
    );
    if let Some(recent) = recent.as_deref_mut() {
        recent.take_for(root, cache.to_mut());
    }
    let mut files = std::mem::take(&mut tree.listed);
    let mut errors = std::mem::take(&mut tree.errors);
    errors.sort_by(|a, b| a["path"].as_str().cmp(&b["path"].as_str()));
    let mut forced = HashSet::new();
    if let Ok(bytes) = fs::read(root.join("desktop/package.json")) {
        if let Ok(package) = serde_json::from_str::<Value>(
            String::from_utf8_lossy(&bytes).trim_start_matches('\u{feff}'),
        ) {
            for f in desktop_entries(&package) {
                let inside = f.starts_with("desktop/");
                let hit = if inside || customer(&f) {
                    [
                        "",
                        ".js",
                        ".cjs",
                        ".mjs",
                        "/index.js",
                        "/index.cjs",
                        "/index.mjs",
                    ]
                    .iter()
                    .map(|s| format!("{f}{s}"))
                    .find(|p| root.join(p).is_file())
                } else {
                    None
                };
                if let Some(file) = hit {
                    if !files.contains(&file) {
                        files.push(file.clone());
                    }
                    forced.insert(file);
                } else if !inside {
                    errors.push(json!({"rule":"desktop_entry_outside_scope","file":"desktop/package.json","resolved":f}));
                }
            }
        }
    }
    files.retain(|f| !f.contains("/node_modules/") && (source(f) || pkg(f)));
    deadline.check()?;
    #[cfg(windows)]
    let listings = Listings::default();
    let mut graph = Graph {
        #[cfg(windows)]
        listings: &listings,
        root,
        cache: export.is_none().then_some(&cache),
        base: None,
        canonical: root.canonicalize().map_err(|e| e.to_string())?,
        tree: &tree,
        docs: HashMap::new(),
        resolved: HashMap::new(),
        external: HashMap::new(),
        errors,
    };

    // Waiting for Git can outlast the scan itself on a busy Windows host.
    // Speculate only with read-only batches: if Git contributes any other
    // root the new closure can change desktop reachability and tool rules.
    let speculate = cfg!(windows) && export.is_none() && files.len() > 128;
    // This hint only avoids redundant work. The joined result below is authoritative.
    let additional = AtomicBool::new(false);
    let ((mut remaining, error), (mut desktop, mut reached, preliminary)) = rayon::join(
        || {
            let pending = pending.finish(root);
            additional.store(!pending.0.is_empty(), Ordering::Relaxed);
            pending
        },
        || {
            let (desktop, reached) =
                rayon::join(|| tree.folded(), || graph.load_roots(&files, &forced)).1;
            let preliminary = (speculate && !additional.load(Ordering::Relaxed)).then(|| {
                let mut findings = Vec::new();
                let before = graph.errors.len();
                let count = evaluate(
                    &mut graph,
                    &files,
                    &forced,
                    &desktop,
                    &reached,
                    false,
                    &mut findings,
                );
                (count, findings, graph.errors.split_off(before))
            });
            (desktop, reached, preliminary)
        },
    );
    deadline.check()?;
    graph.errors.extend(error);
    remaining.retain(|f| !forced.contains(f) && !f.contains("/node_modules/"));
    let scanned =
        if let Some((count, findings, errors)) = preliminary.filter(|_| remaining.is_empty()) {
            out.extend(findings);
            graph.errors.extend(errors);
            count
        } else {
            if !remaining.is_empty() {
                let (other_desktop, other_reached) = graph.load_roots(&remaining, &forced);
                desktop.extend(other_desktop);
                reached.extend(other_reached);
                files.extend(remaining);
                files.sort_unstable();
                files.dedup();
            }
            evaluate(
                &mut graph,
                &files,
                &forced,
                &desktop,
                &reached,
                export.is_some(),
                out,
            )
        };
    if let Some(s) = export {
        *s = index::export(&graph.docs)?;
    }
    if let Some(recent) = recent {
        recent.remember(&graph.docs);
    }
    out.append(&mut graph.errors);
    drop(graph);
    if let std::borrow::Cow::Owned(owned) = cache {
        rayon::join(|| owned.into_par_iter().for_each(drop), || drop(tree));
    } else {
        drop(tree);
    }
    if scanned == 0 {
        out.push(json!({"rule":"invalid_repo_root","path":root}));
    }
    let mut seen = HashSet::new();
    out.retain(|v| {
        seen.insert(
            json!([
                v["rule"],
                v["file"],
                v["line"],
                v["resolved"],
                v["viaFile"],
                v["path"],
                v["field"],
                v["dependency"],
                v["spec"],
                v["prefix"],
                v["viaLine"],
                v["kind"],
                v["reason"]
            ])
            .to_string(),
        )
    });
    Ok(scanned)
}

#[cfg(windows)]
#[test]
fn parallel_listings_only_share_successes_within_one_scan() {
    let root = std::env::temp_dir().join(format!(
        "solio-listings-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&root).unwrap();
    let listings = Listings::default();
    assert!(listings.read(&root, "src").unwrap().is_empty());
    let dir = root.join("src");
    fs::create_dir(&dir).unwrap();
    fs::write(dir.join("First.js"), "").unwrap();
    fs::create_dir(dir.join("nested")).unwrap();
    let (left, right) = rayon::join(
        || listings.read(&root, "src").unwrap(),
        || listings.read(&root, "src").unwrap(),
    );
    assert!(Arc::ptr_eq(&left, &right));
    assert!(left.contains("first.js") && left.contains("nested/"));
    assert!(listings.read(&root, "\0").is_err());
    assert!(listings.read(&root, "\0").is_err());

    fs::remove_file(dir.join("First.js")).unwrap();
    fs::write(dir.join("second.js"), "").unwrap();
    let next = Listings::default().read(&root, "src").unwrap();
    assert!(next.contains("second.js") && !next.contains("first.js"));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn sealed_lf_requires_matching_bytes_and_never_masks_an_edit() {
    let dir = std::env::temp_dir().join(format!(
        "solio-lf-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&dir).unwrap();
    let name = "entry.js";
    let path = dir.join(name);
    let lf = "// origin-garden\n";
    let edit = "// origin-kernel\n";
    assert_eq!(lf.len(), edit.len());
    fs::write(&path, lf.replace('\n', "\r\n")).unwrap();
    let sealed = read(&dir, name, None);
    assert!(sealed.kernel.is_none() && sealed.errors.is_empty());
    let cache = index::Index::from([(name.to_owned(), sealed.clone())]);
    assert!(Arc::ptr_eq(&read(&dir, name, Some(&cache)), &sealed));
    fs::write(&path, lf).unwrap();
    let hit = read(&dir, name, Some(&cache));
    assert_eq!(Arc::ptr_eq(&hit, &sealed), cfg!(windows));
    let expected = cfg!(windows).then(|| cortex_core::sha256_reader(lf.as_bytes()).unwrap());
    assert_eq!(sealed.lf_digest, expected);
    fs::write(&path, edit).unwrap();
    let changed = read(&dir, name, Some(&cache));
    assert!(!Arc::ptr_eq(&changed, &sealed));
    assert_eq!(changed.kernel, Some(1));
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
}

#[test]
fn stream_cache_is_bounded_and_cannot_hide_same_length_edits_or_deletions() {
    let dir = std::env::temp_dir().join(format!(
        "solio-stream-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&dir).unwrap();
    let name = "entry.js";
    let path = dir.join(name);
    fs::write(&path, "// origin-garden\n").unwrap();
    let mut recent = Recent::default();
    let mut cache = index::Index::new();
    recent.take_for(&dir, &mut cache);
    let clean = read(&dir, name, Some(&cache));
    let docs = HashMap::from([(name.to_string(), clean.clone())]);
    let mut current = clean.clone();
    for _ in 0..3 {
        recent.remember(&HashMap::from([(name.to_string(), current)]));
        cache.clear();
        recent.take_for(&dir, &mut cache);
        current = read(&dir, name, Some(&cache));
        assert!(Arc::ptr_eq(&current, &clean));
    }
    fs::write(&path, "// origin-kernel\n").unwrap();
    let changed = read(&dir, name, Some(&cache));
    assert_eq!(changed.kernel, Some(1));
    assert!(!Arc::ptr_eq(&clean, &changed));
    fs::write(&path, "// origin-garden\n").unwrap();
    assert!(Arc::ptr_eq(&read(&dir, name, Some(&cache)), &clean));
    fs::remove_file(path).unwrap();
    assert!(read(&dir, name, Some(&cache)).failed);
    recent.remember(&HashMap::new());
    cache.clear();
    recent.take_for(&dir, &mut cache);
    assert!(cache.is_empty());
    fs::remove_dir(&dir).unwrap();
    let mut next = index::Index::new();
    recent.remember(&docs);
    recent.take_for(&dir.join("other"), &mut next);
    assert!(next.is_empty());
    recent.remember(&HashMap::from([
        ("sealed.js".into(), Arc::new(Doc::default())),
        ("bad.js".into(), changed),
        ("node_modules/a.js".into(), clean.clone()),
        (
            "large.js".into(),
            Arc::new(Doc {
                parsed_bytes: 25 * 1024 * 1024,
                ..Default::default()
            }),
        ),
    ]));
    assert!(recent.docs.is_empty());
    recent.remember(
        &(0..600)
            .rev()
            .map(|i| (format!("{i:03}"), clean.clone()))
            .collect(),
    );
    assert_eq!(recent.docs.len(), 512);
    assert!(recent.docs.contains_key("511"));
    assert!(!recent.docs.contains_key("512"));
    recent.take_for(&dir, &mut next);
    recent.remember(&HashMap::from([
        (
            "a.js".into(),
            Arc::new(Doc {
                parsed_bytes: 10 << 20,
                ..Default::default()
            }),
        ),
        (
            "b.js".into(),
            Arc::new(Doc {
                parsed_bytes: 15 << 20,
                ..Default::default()
            }),
        ),
        ("c.js".into(), clean),
    ]));
    assert!(!recent.docs.contains_key("a.js"));
    assert!(recent.docs.contains_key("b.js"));
    assert!(recent.docs.contains_key("c.js"));
}

#[test]
fn stream_reuses_three_requests_and_forgets_errors_skips_and_non_git_roots() {
    use crate::IsolationSession;
    use cortex_core::RequestFrame;
    use std::time::{Instant, SystemTime};

    let tmp = std::env::temp_dir().canonicalize().unwrap();
    let root = tmp.join(format!(
        "solio-session-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&root).unwrap();
    let name = "experiences/stream-fixture/check.js";
    let file = root.join(name);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(&file, "// origin-garden\n").unwrap();
    let mut req = RequestFrame {
        request_id: "test".into(),
        workspace_root: root.display().to_string(),
        cmd: "solio-isolation".into(),
        timeout_ms: 30_000,
        payload: json!({"skipSource":false,"bundlePaths":[]}),
    };
    let mut session = IsolationSession::default();
    let deadline = || Deadline::new(Instant::now(), 30_000);
    let untracked = session.scan(&req, deadline()).unwrap();
    assert_eq!(untracked["scannedSourceFiles"], 1);
    assert!(session.0.docs.is_empty());

    let initialized = std::process::Command::new("git")
        .args(["init", "-q", "--template="])
        .current_dir(&root)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_COMMON_DIR")
        .env_remove("GIT_INDEX_FILE")
        .status()
        .unwrap();
    assert!(initialized.success());
    let initial = session.scan(&req, deadline()).unwrap();
    assert_eq!(initial["ok"], true);
    let first = session.0.docs[name].clone();
    for _ in 0..3 {
        assert_eq!(session.scan(&req, deadline()).unwrap(), initial);
        assert!(Arc::ptr_eq(&first, &session.0.docs[name]));
    }

    // Fail after source::scan has already filled the next table.
    req.payload["bundlePaths"] = json!("invalid");
    assert!(session.scan(&req, deadline()).is_err());
    assert!(session.0.docs.is_empty());
    req.payload["bundlePaths"] = json!([]);
    assert_eq!(session.scan(&req, deadline()).unwrap(), initial);
    assert!(!Arc::ptr_eq(&first, &session.0.docs[name]));
    assert!(session
        .scan(&req, Deadline::new(Instant::now(), 0))
        .is_err());
    assert!(session.0.docs.is_empty());
    session.scan(&req, deadline()).unwrap();
    req.payload["skipSource"] = json!(true);
    session.scan(&req, deadline()).unwrap();
    assert!(session.0.docs.is_empty());
    req.payload["skipSource"] = json!(false);
    session.scan(&req, deadline()).unwrap();
    req.workspace_root.clear();
    assert_eq!(session.scan(&req, deadline()).unwrap()["ok"], false);
    assert!(session.0.docs.is_empty());

    assert_eq!(root.canonicalize().unwrap(), root);
    assert_eq!(root.parent(), Some(tmp.as_path()));
    fs::remove_dir_all(root).unwrap();
}
