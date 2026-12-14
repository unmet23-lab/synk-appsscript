use super::*;
use std::{
    io::Write,
    process::{Command, Stdio},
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
fn tracked(root: &Path) -> io::Result<HashMap<String, bool>> {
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
        None => tracked_cli(root),
    }
}
// Read only the path and flags from ordinary SHA-1 Git indexes. The command
// fallback handles split/sparse indexes, extensions and unfamiliar formats.
fn paths(data: &[u8]) -> Option<HashMap<String, bool>> {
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
    let mut result = HashMap::new();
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
        if (name.starts_with("desktop/")
            || name.starts_with("experiences/")
            || name.starts_with("packages/"))
            && customer(name)
            && (source(name) || pkg(name))
        {
            result.insert(
                name.to_owned(),
                extended & 0x4000 != 0 || flags & 0xb000 != 0,
            );
        }
        p = end + 1;
        if version != 4 {
            p = begin + (p - begin).next_multiple_of(8);
        }
    }
    while p + 20 < data.len() {
        if !data.get(p)?.is_ascii_uppercase() {
            return None;
        }
        p += 8 + be(data.get(p + 4..p + 8)?)?;
    }
    (p + 20 == data.len()).then_some(result)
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
fn ignored(root: &Path, names: &[&String]) -> io::Result<HashSet<String>> {
    if names.is_empty() {
        return Ok(HashSet::new());
    }
    let mut child = git(root)
        .args(ignore_args(root, names))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let mut stdin = child.stdin.take().unwrap();
    let output = std::thread::scope(|scope| -> io::Result<_> {
        let writer = scope.spawn(move || -> io::Result<()> {
            for name in names {
                stdin.write_all(name.as_bytes())?;
                stdin.write_all(&[0])?;
            }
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
    pub folded: HashSet<String>,
    pub listed: Vec<String>,
    pub errors: Vec<Value>,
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
    let mut state = tree.lock().unwrap();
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

pub(super) fn list(root: &Path) -> Tree {
    let tree = Mutex::new(Tree::default());
    let git_repo = root.join(".git").exists();
    let canonical = root.canonicalize().ok();
    let (index, ()) = rayon::join(
        || git_repo.then(|| tracked(root)),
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
    }
    let mut listed: Vec<_> = tree
        .files
        .keys()
        .filter(|p| source(p) || pkg(p))
        .cloned()
        .collect();
    match index {
        Some(Ok(index)) => {
            let untracked: Vec<_> = listed.iter().filter(|f| !index.contains_key(*f)).collect();
            match ignored(root, &untracked) {
                Ok(skip) => listed.retain(|p| !skip.contains(p)),
                Err(e) => tree.errors.push(io_error(&root.to_string_lossy(), e)),
            }
            for (p, required) in index {
                if required && !tree.files.contains_key(&p) {
                    listed.push(p);
                }
            }
        }
        Some(Err(e)) => tree.errors.push(io_error(&root.to_string_lossy(), e)),
        None => (),
    }
    tree.listed = listed;
    if let Some(base) = canonical.filter(|_| !tree.links.is_empty()) {
        follow_links(root, &base, &mut tree);
    }
    tree.folded = tree
        .files
        .keys()
        .chain(tree.dirs.iter())
        .chain(tree.links.iter())
        .map(|p| p.to_lowercase())
        .collect();
    tree.listed.sort_unstable();
    tree.listed.dedup();
    tree
}

#[cfg(not(windows))]
fn ignore_args(_: &Path, _: &[&String]) -> [&'static str; 3] {
    ["check-ignore", "--stdin", "-z"]
}

// On Windows Git compares each stdin path with the entire index. For a large
// worktree, verify separate, ordinary untracked paths in one pass first.
// Retain the original command on sparse, unmerged or ambiguous input.
#[cfg(windows)]
fn ignore_args(root: &Path, names: &[&String]) -> &'static [&'static str] {
    if names.len() >= 128 {
        if let Ok(out) = git(root)
            .args(["ls-files", "--cached", "--stage", "-t", "-z", "--full-name"])
            .output()
        {
            if out.status.success() && separate_paths(&out.stdout, names) {
                return &["check-ignore", "--no-index", "--stdin", "-z"];
            }
        }
    }
    &["check-ignore", "--stdin", "-z"]
}

#[cfg(any(windows, test))]
fn separate_paths(data: &[u8], names: &[&String]) -> bool {
    let Some(records) = data.strip_suffix(&[0]) else {
        return false;
    };
    let mut files = HashSet::new();
    let mut parents = HashSet::new();
    for path in names {
        if path.contains(['[', ']', '*', '?']) {
            return false;
        }
        let key = nfc(path).to_lowercase();
        for (slash, _) in key.match_indices('/') {
            parents.insert(key[..slash].to_owned());
        }
        files.insert(key);
    }
    for line in records.split(|&b| b == 0) {
        let Ok(line) = std::str::from_utf8(line) else {
            return false;
        };
        let Some((meta, name)) = line.split_once('\t') else {
            return false;
        };
        if !(meta.starts_with("H 100644 ") || meta.starts_with("H 100755 "))
            || !meta.ends_with(" 0")
            || name.is_empty()
        {
            return false;
        }
        let key = nfc(name).to_lowercase();
        if files.contains(&key)
            || parents.contains(&key)
            || key
                .match_indices('/')
                .any(|(slash, _)| files.contains(&key[..slash]))
        {
            return false;
        }
    }
    true
}

#[test]
fn unknown_inputs_keep_git_index_checks() {
    let file = String::from("experiences/app/draft.ts");
    let names = [&file];
    for pattern in ['[', ']', '*', '?'] {
        let alias = format!("experiences/app/{pattern}.ts");
        assert!(!separate_paths(b"H 100644 abc 0\tother\0", &[&alias]));
    }
    assert!(separate_paths(
        b"H 100644 abc 0\texperiences/app/main.js\0",
        &names
    ));
    for input in [
        &b"H 100644 abc 0\tExperiences/app/Draft.ts\0"[..],
        b"H 100755 abc 0\texperiences/app\0",
        b"H 100644 abc 0\texperiences/app/draft.ts/child.js\0",
        b"H 120000 abc 0\tother\0",
        b"H 100644 abc 2\tother\0",
        b"H 160000 abc 0\tother\0",
        b"S 100644 abc 0\t.gitignore\0",
        b"M 100644 abc 2\tother\0",
        b"H 100644 abc 0\tpartial",
        b"invalid\0",
    ] {
        assert!(!separate_paths(input, &names));
    }
}
