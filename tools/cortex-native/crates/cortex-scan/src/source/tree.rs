use super::*;
use std::{
    io::Write,
    process::{Child, Command, Stdio},
    sync::Mutex,
};

fn local_git_env(root: &Path) -> bool {
    let workspace = std::env::var_os("GIT_WORK_TREE")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::current_dir().ok().and_then(|cwd| {
                cwd.ancestors()
                    .find(|p| p.join(".git").exists())
                    .map(Path::to_owned)
            })
        });
    workspace
        .and_then(|p| p.canonicalize().ok())
        .is_some_and(|p| root.canonicalize().is_ok_and(|r| r == p))
}

fn git(root: &Path) -> Command {
    let mut cmd = Command::new("git");
    if !local_git_env(root) {
        for key in [
            "GIT_INDEX_FILE",
            "GIT_WORK_TREE",
            "GIT_DIR",
            "GIT_COMMON_DIR",
        ] {
            cmd.env_remove(key);
        }
    }
    cmd.current_dir(root).args(["-c", "core.quotepath=false"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

// Keep Git's skip-worktree entries and tracked files despite .gitignore.
// Walking the live filesystem separately avoids a serial git status of every
// unrelated media asset. Only unknown source paths need check-ignore.

#[derive(Default)]
struct Tracked {
    files: HashMap<String, bool>,
    // Include non-source parents and aliases in every inspected top-level scope.
    #[cfg(windows)]
    ordinary: Option<Vec<String>>,
}

fn tracked(root: &Path) -> io::Result<Tracked> {
    let git = root.join(".git");
    let index =
        if let Some(file) = std::env::var_os("GIT_INDEX_FILE").filter(|_| local_git_env(root)) {
            PathBuf::from(file)
        } else if git.is_file() {
            let line = fs::read_to_string(&git)?;
            root.join(
                line.trim()
                    .strip_prefix("gitdir: ")
                    .ok_or_else(|| io::Error::other("invalid gitdir"))?,
            )
            .join("index")
        } else {
            git.join("index")
        };
    match fs::read(index).ok().and_then(|data| paths(&data)) {
        Some(names) => Ok(names),
        None => tracked_cli(root).map(|files| Tracked {
            files,
            #[cfg(windows)]
            ordinary: None,
        }),
    }
}
// Read only the path and flags from ordinary SHA-1 Git indexes. The command
// fallback handles split/sparse indexes, extensions and unfamiliar formats.
fn paths(data: &[u8]) -> Option<Tracked> {
    let mut result = Tracked::default();
    #[cfg(windows)]
    {
        result.ordinary = Some(Vec::new());
    }
    index_entries(data, |name, _mode, flags, extended| {
        #[cfg(windows)]
        if let Some(names) = &mut result.ordinary {
            if in_scope(name) || name.eq_ignore_ascii_case(".gitignore") {
                if !matches!(_mode, 0o100644 | 0o100755)
                    || flags & 0xf000 != 0
                {
                    result.ordinary = None;
                } else {
                    names.push(name.to_owned());
                }
            }
        }
        if (name.starts_with("desktop/")
            || name.starts_with("experiences/")
            || name.starts_with("packages/"))
            && customer(name)
            && (source(name) || pkg(name))
        {
            result.files.insert(
                name.to_owned(),
                extended & 0x4000 != 0 || flags & 0xb000 != 0,
            );
        }
        Some(())
    })?;
    Some(result)
}

pub(crate) fn index_entries(
    data: &[u8],
    mut visit: impl FnMut(&str, usize, u16, u16) -> Option<()>,
) -> Option<()> {
    fn be(bytes: &[u8]) -> Option<usize> {
        Some(u32::from_be_bytes(bytes.try_into().ok()?) as usize)
    }
    if data.get(..4)? != b"DIRC" {
        return None;
    }
    let version = be(data.get(4..8)?)?;
    if !(2..=4).contains(&version) {
        return None;
    }
    let count = be(data.get(8..12)?)?;
    let mut p = 12usize;
    let mut last = Vec::new();
    for _ in 0..count {
        let begin = p;
        let flags = u16::from_be_bytes(data.get(p + 60..p + 62)?.try_into().ok()?);
        p += 62;
        let extended = if flags & 0x4000 != 0 {
            let x = u16::from_be_bytes(data.get(p..p + 2)?.try_into().ok()?);
            p += 2;
            x
        } else {
            0
        };
        if version == 4 {
            // OFS_DELTA varint gives the suffix to remove from the preceding name.
            let mut remove = 0usize;
            loop {
                let b = *data.get(p)?;
                p += 1;
                remove = remove.checked_mul(128)?.checked_add(usize::from(b & 127))?;
                if b & 128 == 0 {
                    break;
                }
                remove = remove.checked_add(1)?;
            }
            last.truncate(last.len().checked_sub(remove)?);
        } else {
            last.clear();
        }
        let end = p + memchr::memchr(0, data.get(p..)?)?;
        last.extend_from_slice(data.get(p..end)?);
        let name = std::str::from_utf8(&last).ok()?;
        if name.len().min(4095) != usize::from(flags & 0xfff) || name.is_empty() {
            return None;
        }

        let mode = be(data.get(begin + 24..begin + 28)?)?;
        visit(name, mode, flags, extended)?;
        p = end + 1;
        if version != 4 {
            p = begin + (p - begin).next_multiple_of(8);
        }
    }
    while p + 20 < data.len() {
        // Only skip known metadata that cannot change the cached path list.
        // In particular, split (link) and sparse (sdir) need Git itself.
        if !matches!(
            data.get(p..p + 4)?,
            b"TREE" | b"REUC" | b"UNTR" | b"FSMN" | b"EOIE" | b"IEOT"
        ) {
            return None;
        }
        p = (p + 8).checked_add(be(data.get(p + 4..p + 8)?)?)?;
    }
    (p + 20 == data.len()).then_some(())
}
fn tracked_cli(root: &Path) -> io::Result<HashMap<String, bool>> {
    let output = git(root)
        .args(["ls-files", "-t", "-c", "-z", "--"])
        .args(SCOPES.iter())
        .args([
            ":(glob)desktop/*.js",
            ":(glob)desktop/*.cjs",
            ":(glob)desktop/*.mjs",
        ])
        .output()?;
    if !output.status.success() {
        return Err(io::Error::other(String::from_utf8_lossy(&output.stderr)));
    }
    let mut found = HashMap::new();
    for line in output.stdout.split(|&c| c == 0).filter(|l| l.len() > 2) {
        let s = std::str::from_utf8(&line[2..]).map_err(io::Error::other)?;
        if source(s) || pkg(s) {
            found.insert(s.to_owned(), line[0] != b'H');
        }
    }
    Ok(found)
}
fn check_ignore(root: &Path, no_index: bool) -> io::Result<Child> {
    let mut command = git(root);
    // Every request is a full batch. The writer closes stdin before we use any results.
    command.arg("check-ignore").env("GIT_FLUSH", "0");
    if no_index {
        command.arg("--no-index");
    }
    command
        .args(["--stdin", "-z"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
}

// Starting Git on Windows takes as long as the walk. The process waits for
// input. Never send it a single name until the index proof is complete.
#[derive(Default)]
struct WaitingGit(Option<Child>);
impl Drop for WaitingGit {
    fn drop(&mut self) {
        if let Some(child) = self.0.take() {
            let _ = child.wait_with_output();
        }
    }
}
fn ignored(
    root: &Path,
    names: &[&String],
    index: &Tracked,
    mut waiting: WaitingGit,
) -> io::Result<HashSet<String>> {
    if names.is_empty() {
        return Ok(HashSet::new());
    }
    let mut child = if no_index(index, names) {
        match waiting.0.take() {
            Some(child) => child,
            None => check_ignore(root, true)?,
        }
    } else {
        drop(waiting);
        check_ignore(root, false)?
    };
    let mut stdin = child.stdin.take().unwrap();
    let output = std::thread::scope(|scope| -> io::Result<_> {
        let writer = scope.spawn(move || -> io::Result<()> {
            let mut input = Vec::new();
            for name in names {
                input.extend_from_slice(name.as_bytes());
                input.push(0);
            }
            stdin.write_all(&input)?;
            Ok(())
        });
        let output = child.wait_with_output()?;
        writer.join().unwrap()?;
        Ok(output)
    })?;
    if !matches!(output.status.code(), Some(0 | 1)) {
        return Err(io::Error::other(String::from_utf8_lossy(&output.stderr)));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .split('\0')
        .map(str::to_owned)
        .collect())
}

#[derive(Default)]
pub(super) struct Tree {
    // Directories are indexed once, including non-source names. This avoids
    // probing 20 non-existent module suffixes per asset reference.
    pub files: HashMap<String, bool>,
    pub dirs: HashSet<String>,
    pub links: HashSet<String>,
    folded: std::sync::OnceLock<HashSet<String>>,
    pub listed: Vec<String>,
    pub errors: Vec<Value>,
}
impl Tree {
    pub(super) fn folded(&self) -> &HashSet<String> {
        self.folded.get_or_init(|| {
            self.files
                .keys()
                .chain(self.dirs.iter())
                .chain(self.links.iter())
                .map(|p| p.to_lowercase())
                .collect()
        })
    }
}

fn walk<'a>(scope: &rayon::Scope<'a>, root: &'a Path, rel: String, tree: &'a Mutex<Tree>) {
    let mut files = Vec::new();
    let mut links = Vec::new();
    let mut errors = Vec::new();
    let dir = root.join(&rel);
    let top = rel == "desktop";
    let read = || -> io::Result<()> {
        for item in fs::read_dir(&dir)? {
            let item = item?;
            let name = item
                .file_name()
                .into_string()
                .map_err(|_| io::Error::other("invalid filename"))?;
            if matches!(name.as_str(), ".git" | "node_modules") {
                continue;
            }
            let path = format!("{rel}/{name}");
            if top && !desktop_top(&path) {
                continue;
            }
            let ty = item.file_type()?;
            if ty.is_symlink() || (cfg!(windows) && !ty.is_file() && is_link(&item.metadata()?)) {
                if item.path().is_file() {
                    files.push((path, true));
                } else {
                    links.push(path);
                }
            } else if ty.is_dir() {
                scope.spawn(move |s| walk(s, root, path, tree));
            } else if ty.is_file() {
                files.push((path, false));
            }
        }
        Ok(())
    };
    let mut read = read;
    match read() {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return,
        Err(e) => errors.push(io_error(&rel, e)),
        Ok(()) => (),
    }
    let candidates = files
        .iter()
        .filter(|(path, _)| source(path) || pkg(path))
        .map(|(path, _)| path.clone())
        .collect::<Vec<_>>();
    let mut state = tree.lock().unwrap();
    state.listed.extend(candidates);
    state.links.extend(links);
    state.files.extend(files);
    if !top {
        state.dirs.insert(rel);
    }
    state.errors.extend(errors);
}
// Resolve links separately from Git enumeration. Git does not list paths
// beneath a symlink, and check-ignore rejects such paths. Keep the alias
// as well as the real file so imports are evaluated from both locations.
fn follow_links(root: &Path, base: &Path, tree: &mut Tree) {
    let mut links: Vec<_> = tree.links.iter().cloned().collect();
    links.sort_unstable();
    let mut queue = VecDeque::from(links);
    let mut visited = HashSet::new();
    while let Some(rel) = queue.pop_front() {
        let real = match root.join(&rel).canonicalize() {
            Ok(path) => path,
            Err(e) => {
                tree.errors.push(io_error(&rel, e));
                continue;
            }
        };
        let Ok(dst) = real.strip_prefix(base) else {
            tree.errors
                .push(json!({"rule":"symlink_escape","path":rel,"real":real}));
            continue;
        };
        let dst = nfc(&dst.to_string_lossy().replace('\\', "/")).into_owned();
        if hard(&dst) || tool(&dst) {
            tree.errors.push(json!({"rule":"hard_forbidden_reference","file":rel,"line":1,"kind":"symlink","resolved":dst}));
        }
        if !customer(&format!("{dst}/")) {
            tree.errors
                .push(json!({"rule":"symlink_outside_scope","file":rel,"line":1,"resolved":dst}));
            if dst.to_lowercase() != rel.to_lowercase() {
                continue;
            }
        }
        if !visited.insert(real) {
            continue;
        }
        let mut dirs = vec![rel];
        while let Some(dir) = dirs.pop() {
            let read = || -> io::Result<()> {
                for item in fs::read_dir(root.join(&dir))? {
                    let item = item?;
                    let name = item
                        .file_name()
                        .into_string()
                        .map_err(|_| io::Error::other("invalid filename"))?;
                    if matches!(name.as_str(), ".git" | "node_modules") {
                        continue;
                    }
                    let path = format!("{dir}/{name}");
                    let meta = item.metadata()?;
                    if is_link(&meta) && !item.path().is_file() {
                        tree.links.insert(path.clone());
                        queue.push_back(path);
                    } else if meta.is_dir() {
                        dirs.push(path);
                    } else {
                        if source(&path) || pkg(&path) {
                            tree.listed.push(path.clone());
                        }
                        tree.files.insert(path, true);
                    }
                }
                Ok(())
            };
            let mut read = read;
            if let Err(e) = read() {
                tree.errors.push(io_error(&dir, e));
            }
            tree.dirs.insert(dir);
        }
    }
}

// Unknown source names must wait for Git. The rest can be scanned immediately.
#[derive(Default)]
pub(super) struct Pending {
    names: Vec<String>,
    index: Tracked,
    waiting: WaitingGit,
}

impl Pending {
    pub(super) fn finish(mut self, root: &Path) -> (Vec<String>, Option<Value>) {
        let paths: Vec<_> = self.names.iter().collect();
        let error = match ignored(root, &paths, &self.index, self.waiting) {
            Ok(skip) => {
                self.names.retain(|p| !skip.contains(p));
                None
            }
            Err(e) => Some(io_error(&root.to_string_lossy(), e)),
        };
        (self.names, error)
    }
}

pub(super) fn list(root: &Path) -> (Tree, Pending) {
    let tree = Mutex::new(Tree::default());
    let git_repo = root.join(".git").exists();
    let canonical = root.canonicalize().ok();
    let ((index, waiting), ()) = rayon::join(
        || {
            rayon::join(
                || git_repo.then(|| tracked(root)),
                || {
                    WaitingGit(if cfg!(windows) && git_repo {
                        check_ignore(root, true).ok()
                    } else {
                        None
                    })
                },
            )
        },
        || {
            rayon::scope(|s| {
                for scope in SCOPES.iter().copied().chain(["desktop"]) {
                    if !scope.ends_with('/') && scope != "desktop" {
                        continue;
                    }
                    let rel = scope.trim_end_matches('/').to_owned();
                    let tree = &tree;
                    let alias = canonical.as_ref().is_some_and(|base| {
                        root.join(&rel)
                            .canonicalize()
                            .is_ok_and(|p| p != base.join(&rel))
                    });
                    if alias
                        || root
                            .join(&rel)
                            .symlink_metadata()
                            .is_ok_and(|m| is_link(&m))
                    {
                        tree.lock().unwrap().links.insert(rel);
                    } else {
                        s.spawn(move |s| walk(s, root, rel, tree));
                    }
                }
            });
        },
    );
    let mut tree = tree.into_inner().unwrap();
    if let Ok(m) = root.join("desktop/package.json").symlink_metadata() {
        tree.files
            .insert("desktop/package.json".into(), is_link(&m));
        tree.listed.push("desktop/package.json".into());
    }
    let mut pending = Pending {
        waiting,
        ..Default::default()
    };
    let mut listed = std::mem::take(&mut tree.listed);
    match index {
        Some(Ok(index)) => {
            (listed, pending.names) = listed
                .into_iter()
                .partition(|p| index.files.contains_key(p));
            pending.names.sort_unstable();
            for (p, required) in &index.files {
                if *required && !tree.files.contains_key(p) {
                    listed.push(p.clone());
                }
            }
            pending.index = index;
        }
        Some(Err(e)) => tree.errors.push(io_error(&root.to_string_lossy(), e)),
        None => (),
    }
    tree.listed = listed;
    if let Some(base) = canonical.filter(|_| !tree.links.is_empty()) {
        follow_links(root, &base, &mut tree);
    }
    tree.listed.sort_unstable();
    tree.listed.dedup();
    (tree, pending)
}

#[cfg(not(windows))]
fn no_index(_: &Tracked, _: &[&String]) -> bool {
    false
}

// Reuse only the current scan's complete regular-file index. Pathspecs,
// aliases, special modes and unrecognized indexes keep Git's own checks.
#[cfg(windows)]
fn no_index(index: &Tracked, names: &[&String]) -> bool {
    index
        .ordinary
        .as_ref()
        .is_some_and(|records| separate_paths(records, names))
}

#[cfg(any(windows, test))]
fn in_scope(name: &str) -> bool {
    let head = name.split('/').next().unwrap();
    head.eq_ignore_ascii_case("desktop")
        || head.eq_ignore_ascii_case("packages")
        || head.eq_ignore_ascii_case("experiences")
        || !head.is_ascii()
}
#[cfg(any(windows, test))]
fn separate_paths(records: &[String], names: &[&String]) -> bool {
    let mut files = HashSet::new();
    let mut parents = HashSet::new();
    for path in names {
        if !in_scope(path) || path.contains(['[', ']', '*', '?']) {
            return false;
        }
        let key = nfc(path).to_lowercase();
        for (slash, _) in key.match_indices('/') {
            parents.insert(key[..slash].to_owned());
        }
        files.insert(key);
    }
    let few_ascii = names.len() <= 16 && names.iter().all(|p| p.is_ascii());
    let independent = |name: &String| {
        // For two ASCII paths normalization is a no-op. Compare only full
        // names or slash-delimited ancestors, in both directions.
        if few_ascii && name.is_ascii() {
            return !names.iter().any(|other| {
                let (a, b) = (name.as_bytes(), other.as_bytes());
                let n = a.len().min(b.len());
                (a.len() == b.len() || a.get(n) == Some(&b'/') || b.get(n) == Some(&b'/'))
                    && a[..n].eq_ignore_ascii_case(&b[..n])
            });
        }
        let key = if name.is_ascii() {
            name.to_ascii_lowercase()
        } else {
            nfc(name).to_lowercase()
        };
        !files.contains(&key)
            && !parents.contains(&key)
            && !key
                .match_indices('/')
                .any(|(slash, _)| files.contains(&key[..slash]))
    };
    // The same worker pool is reading source files. For ordinary indexes,
    // waiting on nested work stealing costs more than a single traversal.
    if records.len() <= 32_768 {
        records.iter().all(independent)
    } else {
        records.par_iter().with_min_len(512).all(independent)
    }
}

#[test]
fn few_ascii_paths_match_the_normalized_fallback() {
    let name = String::from("experiences/app/a.js");
    let slow = vec![&name; 17];
    for (path, expected) in [
        ("experiences/app", false),
        ("EXPERIENCES/App/A.js", false),
        ("experiences/app/A.js/child", false),
        ("experiences/ap", true),
        ("experiences/app/a.js.map", true),
        ("experiences/App/a.jsx/child", true),
        ("experiences/app/á.js", true),
    ] {
        let records = [path.to_owned()];
        assert_eq!(separate_paths(&records, &[&name]), expected);
        assert_eq!(separate_paths(&records, &slow), expected);
    }
    let other = String::from("desktop/renderer/view.js");
    assert!(!separate_paths(&["desktop/renderer".into()], &[&name, &other]));
}

#[test]
fn both_index_sizes_reject_aliases_and_ancestors() {
    let name = String::from("experiences/demo/a\u{301}.ts");
    let paths = [&name];
    for size in [32_768, 32_769] {
        let mut records = vec![String::from("experiences/demo/a.ts"); size];
        assert!(separate_paths(&records, &paths));
        for collision in [
            "EXPERIENCES/demo/Á.TS",
            "experiences/demo",
            "experiences/demo/á.ts/child.js",
        ] {
            *records.last_mut().unwrap() = collision.to_owned();
            assert!(!separate_paths(&records, &paths));
        }
    }
}

#[test]
fn unknown_inputs_keep_git_index_checks() {
    let file = String::from("experiences/app/draft.ts");
    let names = [&file];
    for pattern in ['[', ']', '*', '?'] {
        let alias = format!("experiences/app/{pattern}.ts");
        assert!(!separate_paths(&["other".into()], &[&alias]));
    }
    assert!(separate_paths(&["experiences/app/main.js".into()], &names));
    for spelling in [
        "Experiences/app/Draft.ts",
        "experiences/app",
        "experiences/app/draft.ts/child.js",
    ] {
        assert!(!separate_paths(&[spelling.into()], &names));
    }
    assert!(!separate_paths(
        &["experiences/demo/á.js".into()],
        &[&"experiences/demo/a\u{301}.js".to_owned()]
    ));
    assert!(!separate_paths(&[], &[&"outside/file.js".to_owned()]));
}

#[test]
fn parse_index_preserves_special_entries_and_rejects_truncation() {
    fn entry(name: &str, mode: u32, flags: u16) -> Vec<u8> {
        let mut bytes = b"DIRC\0\0\0\x03\0\0\0\x01".to_vec();
        let start = bytes.len();
        bytes.resize(start + 60, 0);
        bytes[start + 24..start + 28].copy_from_slice(&mode.to_be_bytes());
        bytes.extend_from_slice(&(flags | name.len() as u16).to_be_bytes());
        if flags & 0x4000 != 0 {
            bytes.extend_from_slice(&0x4000u16.to_be_bytes());
        }
        bytes.extend_from_slice(name.as_bytes());
        bytes.resize(
            start + (bytes.len() + 1 - start).next_multiple_of(8) + 20,
            0,
        );
        bytes
    }
    let path = "experiences/demo/main.js";
    let good = entry(path, 0o100644, 0);
    assert_eq!(paths(&good).unwrap().files.get(path), Some(&false));
    for cut in 0..good.len() {
        assert!(paths(&good[..cut]).is_none());
    }
    for flags in [0x1000, 0x4000, 0x8000] {
        let index = paths(&entry(path, 0o100755, flags)).unwrap();
        assert_eq!(index.files.get(path), Some(&true));
        #[cfg(windows)]
        assert!(index.ordinary.is_none());
    }
    #[cfg(windows)]
    {
        let name = "experiences/demo/new.js".to_owned();
        let candidates = [&name];
        assert!(no_index(&paths(&good).unwrap(), &candidates));
        for (file, mode, flags) in [
            (path, 0o120000, 0),
            (path, 0o160000, 0),
            (".gitignore", 0o100644, 0x4000),
            ("experiences/.gitignore", 0o100644, 0x4000),
        ] {
            assert!(!no_index(
                &paths(&entry(file, mode, flags)).unwrap(),
                &candidates
            ));
        }
    }
}
