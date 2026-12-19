//! Read-only Git inventory. Never return a partial walk. Git owns unsupported
//! index formats, path spellings, filesystem types and exclude syntax.
use cortex_core::{check_chain, is_link, Deadline, RequestFrame};
use rayon::prelude::*;
use regex::bytes::{Regex, RegexBuilder};
use serde::Deserialize;
use serde_json::Value;
use std::{
    borrow::Cow,
    collections::HashSet,
    env, fs, io,
    path::{Path, PathBuf},
    process::Command,
    sync::Arc,
};

const FALLBACK: &str = "CORTEX_INVENTORY_FALLBACK_GIT";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Scope {
    Repository,
    DocGraph,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Input<'a> {
    #[serde(borrow)]
    root: &'a Path,
    include_untracked: bool,
}

// Also check ancestors outside the checkout before trusting linked worktrees.
fn check_absolute(path: &Path) -> Option<()> {
    if !path.is_absolute() {
        return None;
    }
    check_chain(path.ancestors().last()?, path).ok()
}

fn pointer(path: &Path) -> Option<String> {
    let meta = path.symlink_metadata().ok()?;
    if is_link(&meta) || !meta.is_file() || meta.len() > 4096 {
        return None;
    }
    let text = fs::read_to_string(path).ok()?;
    let line = text.trim_end_matches(['\n', '\r']);
    (!line.is_empty() && !line.contains(['\0', '\n', '\r'])).then(|| line.to_owned())
}

pub(super) fn git_directory(root: &Path) -> Option<PathBuf> {
    if ["GIT_INDEX_FILE", "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"]
        .iter()
        .any(|k| env::var_os(k).is_some())
    {
        return None;
    }
    let git = root.join(".git");
    check_absolute(&git)?;
    if git.is_dir() {
        // Separate common directories are supported only via a checked backlink.
        if !matches!(git.join("commondir").symlink_metadata(), Err(e) if e.kind() == io::ErrorKind::NotFound) {
            return None;
        }
        return Some(git);
    }
    let dir = root.join(pointer(&git)?.strip_prefix("gitdir: ")?);
    check_absolute(&dir)?;
    if Path::new(&pointer(&dir.join("gitdir"))?) != git
        || dir.parent()?.file_name()? != "worktrees"
        || pointer(&dir.join("commondir"))? != "../.."
    {
        return None;
    }
    Some(dir)
}

fn valid_name(name: &str) -> bool {
    !matches!(name, "" | "." | "..")
        && !name.eq_ignore_ascii_case(".git")
        && !name.bytes().any(|b| b.is_ascii_control() || matches!(b, b'"' | b'\\' | b':'))
}

#[derive(Default)]
struct Index {
    names: Vec<String>,
    gitlinks: HashSet<String>,
}

fn read_index(dir: &Path, others: bool, scope: Scope) -> Option<Index> {
    let mut index = Index::default();
    // A freshly initialized repository has no index yet.
    if matches!(dir.join("index").symlink_metadata(), Err(e) if e.kind() == io::ErrorKind::NotFound) {
        pointer(&dir.join("HEAD"))?;
        return Some(index);
    }
    let data = crate::stale::read(dir, "index", true).ok()?;
    let mut size = 0usize;
    crate::source::index_entries(&data, |name, mode, _, extended| {
        size += name.len() + 3;
        if !matches!(mode, 0o100644 | 0o100755 | 0o120000 | 0o160000)
            || !name.split('/').all(valid_name)
            || extended & !0x6000 != 0
            || size > 64 << 20
            || (scope == Scope::DocGraph && extended & 0x4000 != 0)
            // Git may obtain missing per-directory rules from the index.
            || (others && extended & 0x4000 != 0 && name.rsplit('/').next()?.eq_ignore_ascii_case(".gitignore"))
        {
            return None;
        }
        // Validate the entire index, but only retain names the walk may
        // encounter. Keep case variants for core.ignorecase lookups.
        if scope == Scope::DocGraph
            && name.split_once('/').is_some_and(|(top, _)| !top.eq_ignore_ascii_case("docs"))
        {
            return Some(());
        }
        if others && mode == 0o160000 {
            index.gitlinks.insert(name.to_owned());
        }
        index.names.push(name.to_owned());
        Some(())
    })?;
    Some(index)
}

fn git(root: &Path) -> Command {
    let mut cmd = Command::new("git");
    cmd.current_dir(root).args(["--no-optional-locks", "-c", "core.fsmonitor=false"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

struct Config {
    fold: bool,
    excludes: Option<PathBuf>,
}

fn home() -> Option<PathBuf> {
    let home = env::var_os("HOME").filter(|s| !s.is_empty()).map(PathBuf::from);
    if cfg!(windows) {
        home.or_else(|| env::var_os("USERPROFILE").map(PathBuf::from))
    } else {
        home
    }
}

fn config(root: &Path, scope: Scope) -> Option<Config> {
    // Let Git resolve includeIf, global and worktree config. This subprocess
    // is never started for tracked-only requests.
    let out = git(root).args([
        "config", "-z", "--get-regexp",
        r"^(core\.(ignorecase|excludesfile|precomposeunicode|worktree|bare|sparsecheckout)|extensions\.objectformat)$"
    ]).output().ok()?;
    if !matches!(out.status.code(), Some(0 | 1)) || !out.stderr.is_empty() {
        return None;
    }
    let mut fold = false;
    let mut excludes = None;
    for item in std::str::from_utf8(&out.stdout).ok()?.split_terminator('\0') {
        let (key, val) = item.split_once('\n').unwrap_or((item, "true"));
        match key {
            "core.ignorecase" => fold = match val.to_ascii_lowercase().as_str() {
                "true" | "yes" | "on" | "1" => true,
                "false" | "no" | "off" | "0" | "" => false,
                _ => return None,
            },
            "core.excludesfile" => excludes = Some(val),
            "core.sparsecheckout" if scope == Scope::Repository || val.eq_ignore_ascii_case("false") => (),
            "extensions.objectformat" if val == "sha1" => (),
            "core.bare" | "core.precomposeunicode" if val.eq_ignore_ascii_case("false") => (),
            _ => return None,
        }
    }
    let excludes = match excludes {
        Some("") => None,
        Some(path) if path.starts_with("~/") => Some(home()?.join(&path[2..])),
        Some(path) if path.starts_with(['~', '%']) => return None,
        Some(path) => Some(root.join(path)),
        None => {
            let xdg = env::var_os("XDG_CONFIG_HOME").filter(|s| !s.is_empty()).map(PathBuf::from);
            xdg.or_else(|| home().map(|p| p.join(".config"))).map(|p| p.join("git/ignore"))
        }
    };
    Some(Config { fold, excludes })
}

// Git wildmatch operates on bytes, with ASCII-only case folding. Recognize
// ordinary classes, * and ? within a component and ** between components.
// Decline escapes, POSIX classes and ambiguous stars instead of guessing.
fn glob(pattern: &str) -> Option<Regex> {
    let mut regex = String::from(r"\A");
    let mut rest = pattern;
    while !rest.is_empty() {
        if let Some(tail) = rest.strip_prefix("**/") {
            if rest != pattern && !pattern[..pattern.len() - rest.len()].ends_with('/') {
                return None;
            }
            regex.push_str("(?:[^/]+/)*");
            rest = tail;
        } else if rest == "**" && (rest == pattern || pattern.ends_with("/**")) {
            regex.push_str(".*");
            break;
        } else if let Some(tail) = rest.strip_prefix('*') {
            if tail.starts_with('*') {
                return None;
            }
            regex.push_str("[^/]*");
            rest = tail;
        } else if let Some(tail) = rest.strip_prefix('?') {
            regex.push_str("[^/]");
            rest = tail;
        } else if let Some(tail) = rest.strip_prefix('[') {
            let (class, tail) = tail.split_once(']')?;
            if class != "0-9" && (class.is_empty() || !class.bytes().all(|b| b.is_ascii_alphanumeric())) {
                return None;
            }
            regex.push('[');
            regex.push_str(class);
            regex.push(']');
            rest = tail;
        } else {
            let n = rest.find(['*', '?', '[']).unwrap_or(rest.len());
            regex.push_str(&regex::escape(&rest[..n]));
            rest = &rest[n..];
        }
    }
    regex.push_str(r"\z");
    RegexBuilder::new(&regex).unicode(false).build().ok()
}

struct Rule {
    directory: bool,
    basename: bool,
    exclude: bool,
    prefix: String,
    matcher: Option<Regex>,
    suffix: String,
}

impl Rule {
    fn parse(line: &str, fold: bool) -> Option<Self> {
        let exclude = !line.starts_with('!');
        let line = line.strip_prefix('!').unwrap_or(line);
        let directory = line.ends_with('/');
        let line = line.strip_suffix('/').unwrap_or(line);
        let basename = !line.contains('/');
        let line = line.strip_prefix('/').unwrap_or(line);
        if line.is_empty() || line.contains(['\\', '\0']) || line.len() > 4096 {
            return None;
        }
        let pattern = if fold { line.to_ascii_lowercase() } else { line.to_owned() };
        let (prefix, matcher, suffix) = match pattern.find(['*', '?', '[']) {
            Some(n) => {
                // Most repository rules end in a file extension. Skip regex
                // matching for the thousands of unrelated directory names.
                let end = pattern.rfind(['*', '?', ']'])? + 1;
                // The slash in **/ disappears with a zero-directory match.
                // Leave component boundaries to the anchored regex.
                let suffix = &pattern[end..];
                let suffix = if pattern[..end].ends_with("**") {
                    suffix.strip_prefix('/').unwrap_or(suffix)
                } else {
                    suffix
                };
                (pattern[..n].to_owned(), Some(glob(&pattern)?), suffix.to_owned())
            }
            None => (pattern, None, String::new()),
        };
        Some(Self { directory, basename, exclude, prefix, matcher, suffix })
    }

    fn matches(&self, rel: &str, name: &str, dir: bool) -> bool {
        if self.directory && !dir {
            return false;
        }
        let path = if self.basename { name } else { rel };
        match &self.matcher {
            Some(re) => {
                path.ends_with(&self.suffix)
                    && path.starts_with(&self.prefix)
                    && re.is_match(path.as_bytes())
            }
            None => path == self.prefix,
        }
    }
}

#[derive(Default)]
struct Rules {
    offset: usize,
    rules: Vec<Rule>,
    parent: Option<Arc<Rules>>,
}

impl Rules {
    fn load(self: &Arc<Self>, path: &Path, offset: usize, fold: bool) -> Option<Arc<Self>> {
        let meta = match path.symlink_metadata() {
            Ok(meta) => meta,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Some(self.clone()),
            Err(_) => return None,
        };
        if !meta.is_file() || is_link(&meta) || meta.len() > 1 << 20 {
            return None;
        }
        let text = fs::read_to_string(path).ok()?;
        let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
        let rules = text.lines().map(|l| l.trim_end_matches(' '))
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .map(|l| Rule::parse(l, fold)).collect::<Option<Vec<_>>>()?;
        Some(Arc::new(Self { offset, rules, parent: Some(self.clone()) }))
    }

    fn ignored(&self, path: &str, name: &str, dir: bool) -> bool {
        let mut group = Some(self);
        while let Some(layer) = group {
            let rel = &path[layer.offset..];
            if let Some(rule) = layer.rules.iter().rev().find(|rule| rule.matches(rel, name, dir)) {
                return rule.exclude;
            }
            group = layer.parent.as_deref();
        }
        false
    }
}

// Rust reports both a Windows junction and a directory symlink as a
// symlink. Git treats the former as a directory for exclude matching.
// Query the tag on the link itself, without opening its destination.
#[cfg(windows)]
fn junction(entry: &fs::DirEntry) -> Option<bool> {
    use std::os::windows::{fs::{FileTypeExt, OpenOptionsExt}, io::AsRawHandle};
    use std::ffi::c_void;

    if !entry.file_type().ok()?.is_symlink_dir() {
        return Some(false);
    }
    #[repr(C)]
    struct AttributeTag {
        attributes: u32,
        tag: u32,
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetFileInformationByHandleEx(
            handle: *mut c_void,
            class: i32,
            info: *mut AttributeTag,
            size: u32,
        ) -> i32;
    }
    const OPEN_REPARSE_POINT: u32 = 0x00200000;
    const BACKUP_SEMANTICS: u32 = 0x02000000;
    const FILE_ATTRIBUTE_TAG_INFO: i32 = 9;
    let file = fs::OpenOptions::new()
        .access_mode(0)
        .custom_flags(OPEN_REPARSE_POINT | BACKUP_SEMANTICS)
        .open(entry.path()).ok()?;
    let mut info = AttributeTag { attributes: 0, tag: 0 };
    // SAFETY: file owns a live handle, and info has the C layout and size
    // for FileAttributeTagInfo. Neither pointer outlives the call.
    let ok = unsafe {
        GetFileInformationByHandleEx(
            file.as_raw_handle(), FILE_ATTRIBUTE_TAG_INFO, &mut info,
            std::mem::size_of::<AttributeTag>() as u32,
        )
    };
    match (ok != 0, info.tag) {
        (true, 0xa0000003) => Some(true), // IO_REPARSE_TAG_MOUNT_POINT
        (true, 0xa000000c) => Some(false), // IO_REPARSE_TAG_SYMLINK
        _ => None,
    }
}

struct Walk<'a> {
    root: &'a Path,
    scope: Scope,
    fold: bool,
    tracked: HashSet<Cow<'a, str>>,
    roots: HashSet<Cow<'a, str>>,
    gitlinks: HashSet<String>,
    deadline: Deadline,
}

impl Walk<'_> {
    // Keep wholly untracked top-level trees (often other applications' work
    // areas) under Git's own traversal and access rules. A single literal
    // pathspec batch runs concurrently with the indexed subtrees.
    fn git_others(&self, folders: &[String]) -> Option<Vec<String>> {
        if folders.is_empty() {
            return Some(Vec::new());
        }
        let out = git(self.root)
            .args(["--literal-pathspecs", "ls-files", "-z", "--others", "--exclude-standard", "--"])
            .args(folders)
            .output().ok()?;
        if !out.status.success() || (!out.stdout.is_empty() && !out.stdout.ends_with(&[0])) {
            return None;
        }
        std::str::from_utf8(&out.stdout).ok()?.split_terminator('\0').map(|name| {
            let file = name.strip_suffix('/').unwrap_or(name);
            let (first, _) = name.split_once('/')?;
            (file.split('/').all(valid_name) && folders.iter().any(|f| f == first))
                .then(|| name.to_owned())
        }).collect()
    }

    // A .git entry may be an ordinary file, a linked checkout or a repository.
    // Let Git determine this boundary without traversing it in Rust.
    fn nested(&self, folder: &str) -> Option<Vec<String>> {
        let out = git(self.root)
            .args(["--literal-pathspecs", "ls-files", "-z", "--others", "--exclude-standard", "--", folder])
            .output().ok()?;
        let nested = format!("{folder}/");
        (out.status.success() && out.stdout == format!("{nested}\0").as_bytes())
            .then_some(vec![nested])
    }

    fn visit(&self, folder: &str, rules: &Arc<Rules>) -> Option<Vec<String>> {
        self.deadline.check().ok()?;
        // Bound recursion even when the filesystem permits extremely deep trees.
        if folder.len() > 4096 || folder.matches('/').count() > 160 {
            return None;
        }
        let path = self.root.join(folder);
        let mut entries = Vec::new();
        let mut local = rules.clone();
        for item in fs::read_dir(&path).ok()? {
            let item = item.ok()?;
            let name = item.file_name().into_string().ok()?;
            if name == ".git" || (self.fold && name.eq_ignore_ascii_case(".git")) {
                if !folder.is_empty() {
                    if is_link(&item.metadata().ok()?) {
                        return None;
                    }
                    return self.nested(folder);
                }
                continue;
            }
            if !valid_name(&name) {
                return None;
            }
            if !folder.is_empty()
                && (name == ".gitignore" || (cfg!(windows) && name.eq_ignore_ascii_case(".gitignore")))
            {
                local = rules.load(&item.path(), folder.len() + 1, self.fold)?;
            }
            entries.push((item, name));
        }

        let mut files = Vec::new();
        let mut dirs = Vec::new();
        let mut outside = Vec::new();
        for (item, name) in entries {
            let rel = if folder.is_empty() { name } else { format!("{folder}/{name}") };
            let key = lookup(&rel, self.fold);
            let ty = item.file_type().ok()?;
            let dir = ty.is_dir();
            #[cfg(windows)]
            let dir = dir || (ty.is_symlink() && junction(&item)?);
            if (dir && self.gitlinks.contains(key.as_ref())) || (!dir && self.tracked.contains(&key)) {
                continue;
            }
            let base = key.rsplit('/').next()?;
            if local.ignored(&key, base, dir) {
                continue;
            }
            if dir {
                if self.scope == Scope::DocGraph && folder.is_empty() && rel != "docs" {
                    continue;
                }
                // DirEntry metadata on Windows comes from the directory listing.
                // Do not descend into junctions or other reparse points.
                if cfg!(windows) && is_link(&item.metadata().ok()?) {
                    return None;
                }
                if self.scope == Scope::Repository && folder.is_empty() && !self.roots.contains(&key) {
                    outside.push(rel);
                } else {
                    dirs.push(rel);
                }
            } else if ty.is_file() || ty.is_symlink() {
                files.push(rel);
            } else {
                return None;
            }
        }
        let descend = || dirs.par_iter()
            .map(|dir| self.visit(dir, &local))
            .collect::<Option<Vec<_>>>();
        if outside.is_empty() {
            files.extend(descend()?.into_iter().flatten());
        } else {
            let (children, extra) = rayon::join(descend, || self.git_others(&outside));
            files.extend(children?.into_iter().flatten());
            files.extend(extra?);
        }
        Some(files)
    }
}

fn lookup(name: &str, fold: bool) -> Cow<'_, str> {
    if fold && name.bytes().any(|b| b.is_ascii_uppercase()) {
        Cow::Owned(name.to_ascii_lowercase())
    } else {
        Cow::Borrowed(name)
    }
}

fn untracked(
    root: &Path,
    common: &Path,
    index: &Index,
    cfg: Config,
    scope: Scope,
    deadline: Deadline,
) -> Option<Vec<String>> {
    let load_rules = || {
        let mut rules = Arc::new(Rules::default());
        if let Some(path) = cfg.excludes {
            check_absolute(&path)?;
            rules = rules.load(&path, 0, cfg.fold)?;
        }
        let exclude = common.join("info/exclude");
        check_chain(common, &exclude).ok()?;
        rules = rules.load(&exclude, 0, cfg.fold)?;
        rules.load(&root.join(".gitignore"), 0, cfg.fold)
    };
    let prepare = || {
        let mut roots = HashSet::new();
        let mut previous = "";
        let mut tracked = HashSet::with_capacity(index.names.len());
        for name in &index.names {
            if let Some((top, _)) = name.split_once('/') {
                if top != previous {
                    roots.insert(lookup(top, cfg.fold));
                    previous = top;
                }
            }
            tracked.insert(lookup(name, cfg.fold));
        }
        Walk {
            root,
            scope,
            fold: cfg.fold,
            deadline,
            roots,
            tracked,
            gitlinks: index.gitlinks.iter().map(|s| lookup(s, cfg.fold).into_owned()).collect(),
        }
    };
    let (walk, rules) = rayon::join(prepare, load_rules);
    walk.visit("", &rules?)
}

fn sorted(mut names: Vec<String>) -> Value {
    // UTF-8 byte order already matches UTF-16 for BMP-only names.
    if names.iter().any(|s| s.bytes().any(|b| b >= 0xf0)) {
        names.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    } else {
        names.sort_unstable();
    }
    names.dedup();
    Value::Array(names.into_iter().map(Value::String).collect())
}

fn inventory(input: Input<'_>, scope: Scope, deadline: Deadline) -> Option<(Index, Vec<String>)> {
    let root = input.root;
    let dir = git_directory(root)?;
    if input.include_untracked {
        let common = if dir == root.join(".git") {
            dir.as_path()
        } else {
            dir.parent()?.parent()?
        };
        check_chain(common, &common.join("config")).ok()?;
        check_chain(&dir, &dir.join("HEAD")).ok()?;
        check_chain(&dir, &dir.join("config.worktree")).ok()?;
        let (index, cfg) = rayon::join(|| read_index(&dir, true, scope), || config(root, scope));
        let index = index?;
        let others = untracked(root, common, &index, cfg?, scope, deadline)?;
        Some((index, others))
    } else {
        Some((read_index(&dir, false, scope)?, Vec::new()))
    }
}

// tools/doc-graph.js: shouldSkip, TEXT_EXT and CODE_EXT. Both Git and
// valid_name guarantee slash separators before this predicate runs.
fn doc_graph_file(rel: &str) -> bool {
    if rel.contains("세션보드_아카이브") {
        return false;
    }
    let Some((_, ext)) = rel.rsplit_once('.') else { return false };
    if !rel.contains('/') {
        return ext.eq_ignore_ascii_case("js");
    }
    rel.starts_with("docs/")
        && ["md", "txt", "html"].iter().any(|s| ext.eq_ignore_ascii_case(s))
        && !["/_archive/", "/worktrees/", "/_구본/", "/pixelart_draft/"]
            .iter().any(|part| rel.contains(part))
}

pub(crate) fn doc_graph_inventory(root: &Path, deadline: Deadline) -> Result<Vec<(String, bool)>, String> {
    deadline.check()?;
    let input = Input { root, include_untracked: true };
    let result = inventory(input, Scope::DocGraph, deadline);
    deadline.check()?;
    let (index, others) = result.ok_or(FALLBACK)?;
    let mut files: Vec<_> = index.names.into_iter().filter(|s| doc_graph_file(s))
        .map(|s| (s, true))
        .chain(others.into_iter().filter(|s| doc_graph_file(s)).map(|s| (s, false)))
        .collect();
    // Stable order keeps the tracked entry first in a conflict.
    files.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
    files.dedup_by(|a, b| a.0 == b.0);
    deadline.check()?;
    Ok(files)
}

pub(super) fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    let input = Input::deserialize(&request.payload).map_err(|_| "CORTEX_NATIVE_REQUEST_INVALID")?;
    if input.root != Path::new(&request.workspace_root) || !input.root.is_absolute() {
        return Err(FALLBACK.into());
    }
    let include_untracked = input.include_untracked;
    let result = inventory(input, Scope::Repository, deadline);
    deadline.check()?;
    let (index, others) = result.ok_or(FALLBACK)?;
    let mut result = serde_json::Map::new();
    if include_untracked {
        result.insert("others".into(), sorted(others));
    }
    result.insert("tracked".into(), sorted(index.names));
    deadline.check()?;
    Ok(Value::Object(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn graph_scope_matches_js() {
        for file in ["index.JS", "docs/page.Md", "docs/.txt", "docs/a/p.HTML", "docs/_Archive/x.md"] {
            assert!(doc_graph_file(file), "{file}");
        }
        for file in [
            "README.md", "tool.cjs", "tools/code.js", "세션보드_아카이브.js", "docs/index.js",
            "docs/_archive/x.md", "docs/worktrees/x.html", "docs/a/_구본/x.txt",
            "docs/pixelart_draft/page.md", "Docs/a.md", "docs/세션보드_아카이브/x.md",
        ] {
            assert!(!doc_graph_file(file), "{file}");
        }
    }

    #[test]
    fn utf16_and_conflict_stage_order() {
        let paths = ["ｱ", "😀", "경로", "😀"].map(str::to_owned);
        assert_eq!(sorted(paths.into()), json!(["경로", "😀", "ｱ"]));
    }

    #[test]
    fn recursive_literal_at_ignore_root_and_below() {
        for (pattern, tail, dir) in [
            ("**/foo.txt", "foo.txt", false),
            ("/**/foo.txt", "foo.txt", false),
            ("**/build/", "build", true),
            ("**/foo/bar", "foo/bar", false),
            ("**/**/b", "b", false),
        ] {
            let rule = Rule::parse(pattern, false).unwrap();
            let name = tail.rsplit('/').next().unwrap();
            for prefix in ["", "a/", "a/b/"] {
                let path = format!("{prefix}{tail}");
                assert!(rule.matches(&path, name, dir), "{pattern} vs {path}");
                assert!(!rule.matches(&format!("{prefix}x{tail}"), name, dir));
                if dir {
                    assert!(!rule.matches(&path, name, false));
                }
            }
        }
        let rules = Rules {
            rules: ["*.log", "!**/keep.log"].map(|p| Rule::parse(p, false).unwrap()).into(),
            ..Rules::default()
        };
        for prefix in ["", "sub/"] {
            assert!(!rules.ignored(&format!("{prefix}keep.log"), "keep.log", false));
            assert!(rules.ignored(&format!("{prefix}xkeep.log"), "xkeep.log", false));
        }
    }

    #[test]
    fn anchored_and_recursive_byte_globs() {
        let path = "a/한글/b";
        assert!(Rule::parse("a/**/b", false).unwrap().matches(path, "b", false));
        assert!(Rule::parse("a/**/b", false).unwrap().matches("a/b", "b", false));
        assert!(!Rule::parse("/b", false).unwrap().matches(path, "b", false));
        assert!(!Rule::parse("a/?/b", false).unwrap().matches(path, "b", false));
        assert!(Rule::parse("a/??????/b", false).unwrap().matches(path, "b", false));
        assert!(Rule::parse("**/b/", false).unwrap().matches(path, "b", true));
        assert!(!Rule::parse("**/b/", false).unwrap().matches(path, "b", false));
        for rule in [r"escaped\ space", "bad**name", "file[[:digit:]]", "[!a]"] {
            assert!(Rule::parse(rule, false).is_none());
        }
    }
}
