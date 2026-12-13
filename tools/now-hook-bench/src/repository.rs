use crate::cache;
use crate::documents::{clean, name_len, Commit};
use git2::{DiffFormat, DiffOptions, ErrorCode, Oid, Repository, Tree};
use serde::{Deserialize, Serialize};
use std::{
    cell::Cell,
    cmp::Reverse,
    collections::{BinaryHeap, HashMap, VecDeque},
    error::Error,
    fmt, fs,
    path::{Path, PathBuf},
    sync::mpsc::{self, Receiver, RecvTimeoutError},
    thread,
    time::Duration,
};

type Result<T> = std::result::Result<T, Box<dyn Error>>;
type Job = Box<dyn FnOnce(&Repository) + Send>;
const LIMIT: Duration = Duration::from_secs(5);
const FIRST_PARENT_CACHE_SIZE: usize = 8;
const ENTRANCES: [&str; 2] = ["AGENTS.md", "docs/AI_운영원칙.md"];

#[derive(Debug)]
struct Timeout;
impl fmt::Display for Timeout {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("native Git operation exceeded its timeout")
    }
}
impl Error for Timeout {}

/// A single worker owns the libgit2 handle. Waiting on its reply also bounds
/// calls blocked *inside* native code or a filesystem read. On error the hook
/// returns to the Node launcher; dropping this handle never joins a stuck worker.
pub struct History {
    send: mpsc::Sender<Job>,
    git_dir: PathBuf,
    cache_dir: PathBuf,
    timeouts: Cell<usize>,
}

impl History {
    pub fn open(root: &Path, cache_dir: &Path) -> Result<Self> {
        let root = root.to_owned();
        let (send, receive) = mpsc::channel::<Job>();
        let (ready, opened) = mpsc::channel();
        thread::Builder::new()
            .name("now-hook-git".into())
            .spawn(move || match open_repository(&root) {
                Ok(repo) => {
                    if ready.send(Ok(repo.path().to_path_buf())).is_ok() {
                        for job in receive {
                            job(&repo);
                        }
                    }
                }
                Err(error) => {
                    let _ = ready.send(Err(error.to_string()));
                }
            })?;
        let git_dir = response(opened, LIMIT)?;
        let cache_dir = cache_dir.join("git-history-v1");
        let _ = fs::create_dir_all(&cache_dir);
        Ok(Self {
            send,
            git_dir,
            cache_dir,
            timeouts: Cell::new(0),
        })
    }

    fn call<T: Send + 'static>(
        &self,
        operation: impl FnOnce(&Repository) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let (reply, receive) = mpsc::channel();
        self.send
            .send(Box::new(move |repo| {
                let _ = reply.send(operation(repo).map_err(|e| e.to_string()));
            }))
            .map_err(|_| "native Git worker stopped")?;
        let result = response(receive, LIMIT);
        if result.as_ref().is_err_and(|e| Self::is_timeout(e.as_ref())) {
            self.timeouts.set(self.timeouts.get() + 1);
        }
        result
    }

    pub fn is_timeout(error: &(dyn Error + 'static)) -> bool {
        error.is::<Timeout>()
    }
    pub fn timeouts(&self) -> usize {
        self.timeouts.get()
    }
    pub fn git_dir(&self) -> &Path {
        &self.git_dir
    }
    pub fn head(&self) -> Result<Oid> {
        self.call(|repo| Ok(repo.head()?.peel_to_commit()?.id()))
    }
    pub fn time_ms(&self, id: Oid) -> Result<i64> {
        self.call(move |repo| Ok(repo.find_commit(id)?.time().seconds() * 1000))
    }

    pub fn before(&self, head: Oid, cutoff_ms: i64) -> Result<Option<Oid>> {
        let second = cutoff_ms.div_euclid(1000);
        let path = self.cache_dir.join("first-parent.json");
        let key = format!("{head}:{second}");
        self.call(move |repo| {
            // Older releases persisted a single object here. An incompatible or
            // damaged optional cache is a miss; only a successful walk replaces it.
            let mut recent: VecDeque<Memo<Option<String>>> = cache::read(&path).unwrap_or_default();
            if let Some(stored) = recent.iter().find(|entry| entry.key == key) {
                if let Ok(value) = stored.value.as_deref().map(Oid::from_str).transpose() {
                    return Ok(value);
                }
            }
            let mut commit = repo.find_commit(head)?;
            let found = loop {
                if commit.time().seconds() <= second {
                    break Some(commit.id());
                }
                if commit.parent_count() == 0 {
                    break None;
                }
                commit = commit.parent(0)?;
            };
            recent.retain(|entry| entry.key != key);
            recent.truncate(FIRST_PARENT_CACHE_SIZE - 1);
            recent.push_front(Memo {
                key,
                value: found.map(|id| id.to_string()),
            });
            cache::write(&path, &recent);
            Ok(found)
        })
    }

    pub fn document_oid(&self, revision: Option<Oid>, path: &str) -> Result<Option<Oid>> {
        let Some(id) = revision else { return Ok(None) };
        let path = path.to_owned();
        self.call(move |repo| {
            let tree = repo.find_commit(id)?.tree()?;
            Ok(entry(&tree, &path)?.map(|(id, _)| id))
        })
    }
    pub fn blob_text(&self, id: Oid) -> Result<String> {
        self.call(move |repo| {
            Ok(String::from_utf8_lossy(repo.find_blob(id)?.content()).into_owned())
        })
    }

    pub fn changed(&self, from: Oid, to: Oid, paths: &[String]) -> Result<bool> {
        if from == to {
            return Ok(false);
        }
        require_literal(paths)?;
        let paths = paths.to_vec();
        self.call(move |repo| {
            let old = repo.find_commit(from)?.tree()?;
            let new = repo.find_commit(to)?.tree()?;
            Ok(old.id() != new.id() && entries(&old, &paths)? != entries(&new, &paths)?)
        })
    }

    pub fn commits(&self, base: Option<Oid>, head: Oid, paths: &[String]) -> Result<Vec<Commit>> {
        if base == Some(head) || paths.is_empty() {
            return Ok(Vec::new());
        }
        require_literal(paths)?;
        let slot = cache::digest(&serde_json::to_vec(paths)?);
        let path = self.cache_dir.join(format!("paths-{slot}.json"));
        let paths = paths.to_vec();
        let key = format!(
            "log-v2:{}..{head}",
            base.map(|id| id.to_string()).unwrap_or_default()
        );
        self.call(move |repo| {
            if let Some(stored) = cache::read::<Memo<Vec<Commit>>>(&path) {
                if stored.key == key {
                    return Ok(stored.value);
                }
            }
            let value = path_history(repo, base, head, &paths)?;
            cache::write(&path, &Memo { key, value: &value });
            Ok(value)
        })
    }

    pub fn entry_changes(&self, base: Option<Oid>, head: Oid) -> Result<Vec<(String, String)>> {
        let Some(base) = base.filter(|id| *id != head) else {
            return Ok(Vec::new());
        };
        let path = self.cache_dir.join("entrances.json");
        let key = format!("{base}..{head}");
        self.call(move |repo| {
            if let Some(stored) = cache::read::<Memo<Vec<(String, String)>>>(&path) {
                if stored.key == key {
                    return Ok(stored.value);
                }
            }
            let value = entrance_changes(repo, base, head)?;
            cache::write(&path, &Memo { key, value: &value });
            Ok(value)
        })
    }
}

#[derive(Serialize, Deserialize)]
struct Memo<T> {
    key: String,
    value: T,
}

fn response<T>(receive: Receiver<std::result::Result<T, String>>, limit: Duration) -> Result<T> {
    match receive.recv_timeout(limit) {
        Ok(result) => result.map_err(Into::into),
        Err(RecvTimeoutError::Timeout) => Err(Box::new(Timeout)),
        Err(RecvTimeoutError::Disconnected) => Err("native Git worker stopped".into()),
    }
}

fn open_repository(root: &Path) -> Result<Repository> {
    // Git CLI inherits these overrides even when invoked with -C. Opening
    // root directly with libgit2 could otherwise read a different history.
    if [
        "GIT_DIR",
        "GIT_COMMON_DIR",
        "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_ICASE_PATHSPECS",
        "GIT_GRAFT_FILE",
        "GIT_SHALLOW_FILE",
    ]
    .iter()
    .any(|name| std::env::var_os(name).is_some())
    {
        return Err("Git repository or pathspec override requires Node".into());
    }
    let repo = Repository::open(root)?;
    // The reference program applies shallow boundaries and revision replacements.
    // Delegate these repository formats to Node before reading or saving hook state.
    if repo.is_shallow()
        || repo.references_glob("refs/replace/*")?.next().is_some()
        || repo.commondir().join("info/grafts").exists()
        || std::env::var_os("GIT_REPLACE_REF_BASE").is_some()
    {
        return Err("repository uses shallow, replace or graft history".into());
    }
    Ok(repo)
}

fn require_literal(paths: &[String]) -> Result<()> {
    if paths
        .iter()
        .any(|p| p.contains(['*', '?', '[', '\\']) || p.starts_with(':'))
    {
        Err("Git pathspec magic requires the Node hook".into())
    } else {
        Ok(())
    }
}

type Entries = Vec<Option<(Oid, i32)>>;
fn entry(tree: &Tree<'_>, path: &str) -> Result<Option<(Oid, i32)>> {
    match tree.get_path(Path::new(path)) {
        Ok(e) => Ok(Some((e.id(), e.filemode()))),
        Err(e) if e.code() == ErrorCode::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}
fn entries(tree: &Tree<'_>, paths: &[String]) -> Result<Entries> {
    paths.iter().map(|p| entry(tree, p)).collect()
}

fn same_paths(
    repo: &Repository,
    a: Oid,
    b: Oid,
    paths: &[String],
    memo: &mut HashMap<Oid, Entries>,
) -> Result<bool> {
    if a == b {
        return Ok(true);
    }
    for id in [a, b] {
        if let std::collections::hash_map::Entry::Vacant(slot) = memo.entry(id) {
            slot.insert(entries(&repo.find_tree(id)?, paths)?);
        }
    }
    Ok(memo[&a] == memo[&b])
}

/// `git log --no-merges [base..]head -n 300 -- paths`, following Git's
/// revision.c step by step. Without a base Git streams the walk. With a base
/// it runs `limit_list` over the whole range first. A merge whose TREESAME
/// parent is only an *uninteresting* ancestor of the base is not simplified
/// to that parent, so its other parents are still walked. Uninteresting marks
/// spread in date order and only through parsed commits. Once the queue holds
/// only uninteresting commits, the walk stops after five more of them (SLOP);
/// output then skips the commits marked uninteresting by that point.
fn path_history(
    repo: &Repository,
    base: Option<Oid>,
    head: Oid,
    paths: &[String],
) -> Result<Vec<Commit>> {
    let mut walk = Walk::new(repo, paths);
    let tip = walk.lookup(head);
    // `handle_dotdot` parses both ends before `prepare_revision_walk`.
    let bottom = base.map(|id| walk.lookup(id));
    if let Some(b) = bottom {
        walk.parse(b)?;
        walk.nodes[b].flags |= UNINTERESTING | BOTTOM;
    }
    walk.parse(tip)?;
    let mut start = Vec::new();
    if let Some(b) = bottom {
        walk.mark_parents_uninteresting(b);
        start.push(b);
    }
    start.push(tip);
    for &n in &start {
        walk.nodes[n].flags |= SEEN;
    }
    // A stable sort keeps the pending order (base first) on equal dates.
    start.sort_by_key(|&n| Reverse(walk.nodes[n].date));
    for n in start {
        walk.put(n);
    }

    let mut rows = Vec::new();
    if bottom.is_none() {
        while let Some((_, _, n)) = walk.queue.pop() {
            walk.process_parents(n)?;
            if walk.shown(n) {
                rows.push(commit_row(&repo.find_commit(walk.nodes[n].id)?)?);
                if rows.len() == 300 {
                    break;
                }
            }
        }
        return Ok(rows);
    }
    for n in walk.limit_list()? {
        if walk.shown(n) {
            rows.push(commit_row(&repo.find_commit(walk.nodes[n].id)?)?);
            if rows.len() == 300 {
                break;
            }
        }
    }
    Ok(rows)
}

const SEEN: u8 = 1;
const ADDED: u8 = 2;
const UNINTERESTING: u8 = 4;
const BOTTOM: u8 = 8;
const TREESAME: u8 = 16;
const PARSED: u8 = 32;
/// revision.c: extra uninteresting commits seen before `limit_list` stops.
const SLOP: u8 = 5;

struct Node {
    id: Oid,
    date: i64,
    tree: Oid,
    /// Git's `commit->parents`: empty until parsed, one entry after simplification.
    parents: Vec<usize>,
    flags: u8,
}

struct Walk<'r> {
    repo: &'r Repository,
    paths: &'r [String],
    nodes: Vec<Node>,
    index: HashMap<Oid, usize>,
    trees: HashMap<Oid, Entries>,
    /// Newest commit date first; equal dates leave in insertion order.
    queue: BinaryHeap<(i64, Reverse<u64>, usize)>,
    order: u64,
}

impl<'r> Walk<'r> {
    fn new(repo: &'r Repository, paths: &'r [String]) -> Self {
        Self {
            repo,
            paths,
            nodes: Vec::new(),
            index: HashMap::new(),
            trees: HashMap::new(),
            queue: BinaryHeap::new(),
            order: 0,
        }
    }

    fn lookup(&mut self, id: Oid) -> usize {
        *self.index.entry(id).or_insert_with(|| {
            self.nodes.push(Node {
                id,
                date: 0,
                tree: Oid::zero(),
                parents: Vec::new(),
                flags: 0,
            });
            self.nodes.len() - 1
        })
    }

    fn parse(&mut self, n: usize) -> Result<()> {
        if self.nodes[n].flags & PARSED != 0 {
            return Ok(());
        }
        let commit = self.repo.find_commit(self.nodes[n].id)?;
        let parents = commit.parent_ids().map(|id| self.lookup(id)).collect();
        let node = &mut self.nodes[n];
        node.date = commit.time().seconds();
        node.tree = commit.tree_id();
        node.parents = parents;
        node.flags |= PARSED;
        Ok(())
    }

    fn put(&mut self, n: usize) {
        self.order += 1;
        self.queue
            .push((self.nodes[n].date, Reverse(self.order), n));
    }

    fn relevant(&self, n: usize) -> bool {
        self.nodes[n].flags & (UNINTERESTING | BOTTOM) != UNINTERESTING
    }

    fn mark_parents_uninteresting(&mut self, n: usize) {
        let mut pending = self.nodes[n].parents.clone();
        while let Some(p) = pending.pop() {
            let node = &mut self.nodes[p];
            if node.flags & UNINTERESTING == 0 {
                node.flags |= UNINTERESTING;
                pending.extend_from_slice(&node.parents);
            }
        }
    }

    fn try_to_simplify(&mut self, n: usize) -> Result<()> {
        let tree = self.nodes[n].tree;
        let parents = self.nodes[n].parents.clone();
        if parents.is_empty() {
            let found = entries(&self.repo.find_tree(tree)?, self.paths)?;
            if found.iter().all(Option::is_none) {
                self.nodes[n].flags |= TREESAME;
            }
            return Ok(());
        }
        let (mut relevant_parents, mut relevant_change, mut irrelevant_change) = (0, false, false);
        for p in parents {
            let relevant = self.relevant(p);
            relevant_parents += usize::from(relevant);
            self.parse(p)?;
            let parent_tree = self.nodes[p].tree;
            if same_paths(self.repo, tree, parent_tree, self.paths, &mut self.trees)? {
                if !relevant {
                    continue;
                }
                self.nodes[n].parents = vec![p];
                self.nodes[n].flags |= TREESAME;
                return Ok(());
            }
            if relevant {
                relevant_change = true;
            } else {
                irrelevant_change = true;
            }
        }
        let same = if relevant_parents > 0 {
            !relevant_change
        } else {
            !irrelevant_change
        };
        if same {
            self.nodes[n].flags |= TREESAME;
        }
        Ok(())
    }

    fn process_parents(&mut self, n: usize) -> Result<()> {
        if self.nodes[n].flags & ADDED != 0 {
            return Ok(());
        }
        self.nodes[n].flags |= ADDED;
        if self.nodes[n].flags & UNINTERESTING != 0 {
            for p in self.nodes[n].parents.clone() {
                self.nodes[p].flags |= UNINTERESTING;
                self.parse(p)?;
                self.mark_parents_uninteresting(p);
                if self.nodes[p].flags & SEEN == 0 {
                    self.nodes[p].flags |= SEEN;
                    self.put(p);
                }
            }
            return Ok(());
        }
        self.try_to_simplify(n)?;
        for p in self.nodes[n].parents.clone() {
            self.parse(p)?;
            if self.nodes[p].flags & SEEN == 0 {
                self.nodes[p].flags |= SEEN;
                self.put(p);
            }
        }
        Ok(())
    }

    fn limit_list(&mut self) -> Result<Vec<usize>> {
        let mut list = Vec::new();
        let mut date = i64::MAX;
        let mut slop = SLOP;
        let mut cache = None;
        while let Some((_, _, n)) = self.queue.pop() {
            if cache == Some(n) {
                cache = None;
            }
            self.process_parents(n)?;
            if self.nodes[n].flags & UNINTERESTING != 0 {
                self.mark_parents_uninteresting(n);
                slop = self.still_interesting(date, slop, &mut cache);
                if slop == 0 {
                    break;
                }
                continue;
            }
            date = self.nodes[n].date;
            list.push(n);
        }
        Ok(list)
    }

    fn still_interesting(&self, date: i64, slop: u8, cache: &mut Option<usize>) -> u8 {
        let Some(&(next, _, _)) = self.queue.peek() else {
            return 0;
        };
        if date <= next {
            return SLOP;
        }
        if let Some(c) = *cache {
            if self.nodes[c].flags & UNINTERESTING == 0 {
                return SLOP;
            }
        }
        for &(_, _, n) in self.queue.iter() {
            if self.nodes[n].flags & UNINTERESTING == 0 {
                *cache = Some(n);
                return SLOP;
            }
        }
        slop - 1
    }

    /// `get_commit_action` with --no-merges: count the simplified parents.
    fn shown(&self, n: usize) -> bool {
        let node = &self.nodes[n];
        node.flags & (UNINTERESTING | TREESAME) == 0 && node.parents.len() <= 1
    }
}

fn commit_row(commit: &git2::Commit<'_>) -> Result<Commit> {
    // %s folds the first paragraph and converts declared encodings. Let Git
    // format uncommon encodings rather than changing a user-visible byte.
    if commit.message_encoding().is_some() {
        return Err("commit encoding requires Git".into());
    }
    let message = commit.message().ok_or("non-UTF8 commit message")?;
    let subject = message
        .lines()
        // Git's subject formatter discards only these trailing bytes. A line
        // containing a nonbreaking space is still part of the first paragraph.
        .map(|s| s.trim_end_matches([' ', '\t', '\r']))
        .skip_while(|s| s.is_empty())
        .take_while(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    Ok(Commit {
        hash: commit.id().to_string(),
        time_ms: commit.time().seconds() * 1000,
        subject: subject.split('\x1f').next().unwrap_or("").to_owned(),
    })
}

fn entrance_changes(repo: &Repository, base: Oid, head: Oid) -> Result<Vec<(String, String)>> {
    let old = repo.find_commit(base)?.tree()?;
    let new = repo.find_commit(head)?.tree()?;
    let mut changed = false;
    for path in ENTRANCES {
        changed |= entry(&old, path)? != entry(&new, path)?;
    }
    if !changed {
        return Ok(Vec::new());
    }
    let mut options = DiffOptions::new();
    options.context_lines(0).indent_heuristic(true);
    for path in ENTRANCES {
        options.pathspec(path);
    }
    let diff = repo.diff_tree_to_tree(Some(&old), Some(&new), Some(&mut options))?;
    let mut rows = Vec::new();
    diff.print(DiffFormat::Patch, |delta, _, line| {
        if line.origin() != '+' || rows.len() >= 3 {
            return true;
        }
        let file = delta.new_file().path().and_then(Path::to_str).unwrap_or("");
        if file.is_empty() || rows.iter().filter(|(f, _)| f == file).count() >= 2 {
            return true;
        }
        let text = String::from_utf8_lossy(line.content());
        if text.starts_with("++") {
            return true;
        }
        let text = clean(&text);
        let header = text.trim_start_matches('#');
        if name_len(&text) >= 12
            && !text.starts_with("<!--")
            && !text.starts_with("<a ")
            && !text.starts_with("<A ")
            && !(header.len() < text.len() && header.starts_with(' '))
            && !text.chars().all(|c| "=-*|: ".contains(c))
        {
            rows.push((file.to_owned(), text));
        }
        true
    })?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;
    use std::time::{Instant, SystemTime, UNIX_EPOCH};

    struct Fixture {
        root: PathBuf,
    }
    impl Fixture {
        fn new() -> Self {
            use std::sync::atomic::{AtomicU64, Ordering};
            static SEQ: AtomicU64 = AtomicU64::new(0);
            let nonce = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let seq = SEQ.fetch_add(1, Ordering::Relaxed);
            let root = std::env::temp_dir().join(format!(
                "synk-history-{}-{nonce}-{seq}",
                std::process::id()
            ));
            Repository::init(&root).unwrap();
            Self { root }
        }
        fn git(&self, args: &[&str]) -> Vec<String> {
            let result = Command::new("git")
                .arg("-C")
                .arg(&self.root)
                .args(args)
                .output()
                .unwrap();
            assert!(
                result.status.success(),
                "{}",
                String::from_utf8_lossy(&result.stderr)
            );
            String::from_utf8(result.stdout)
                .unwrap()
                .lines()
                .map(str::to_owned)
                .collect()
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }
    fn commit(repo: &Repository, parents: &[Oid], tree: Oid, index: usize, date: i64) -> Oid {
        let stamp = git2::Time::new(1_600_000_000 + date, 0);
        let signature = git2::Signature::new("fixture", "fixture@example.invalid", &stamp).unwrap();
        let parents: Vec<_> = parents
            .iter()
            .map(|id| repo.find_commit(*id).unwrap())
            .collect();
        repo.commit(
            None,
            &signature,
            &signature,
            &format!("commit {index}"),
            &repo.find_tree(tree).unwrap(),
            &parents.iter().collect::<Vec<_>>(),
        )
        .unwrap()
    }

    #[test]
    fn alternating_first_parent_cutoffs_reuse_both_cached_results() {
        let f = Fixture::new();
        let repo = Repository::open(&f.root).unwrap();
        let tree = repo.treebuilder(None).unwrap().write().unwrap();
        let start_ms = 1_600_000_000_000;
        let root = commit(&repo, &[], tree, 0, 0);
        let head = commit(&repo, &[root], tree, 1, 2);
        let history = History::open(&f.root, &f.root).unwrap();
        let path = history.cache_dir.join("first-parent.json");
        let cutoffs = [(start_ms, Some(root)), (start_ms - 1, None)];

        cache::write(
            &path,
            &Memo {
                key: format!("{head}:{}", start_ms / 1000),
                value: Some(root.to_string()),
            },
        );
        for (when, expected) in cutoffs {
            assert_eq!(history.before(head, when).unwrap(), expected);
        }
        drop(history);
        let warmed = fs::read(&path).unwrap();
        let reopened = History::open(&f.root, &f.root).unwrap();
        for (when, expected) in cutoffs {
            assert_eq!(reopened.before(head, when).unwrap(), expected);
            assert!(
                fs::read(&path).unwrap() == warmed,
                "a warm lookup rewrote the cache"
            );
        }
        let other = commit(&repo, &[], tree, 2, 0);
        assert_eq!(reopened.before(other, start_ms).unwrap(), Some(other));
        for second in 2..=2 + FIRST_PARENT_CACHE_SIZE as i64 {
            assert_eq!(
                reopened.before(head, start_ms + second * 1000).unwrap(),
                Some(head)
            );
        }
        let saved: Vec<Memo<Option<String>>> = cache::read(&path).unwrap();
        assert_eq!(saved.len(), FIRST_PARENT_CACHE_SIZE);
        assert!(saved
            .iter()
            .all(|entry| entry.key != format!("{head}:1600000002")));
    }

    #[test]
    fn long_first_parent_and_range_over_merges_match_git() {
        let f = Fixture::new();
        let repo = Repository::open(&f.root).unwrap();
        let trees: Vec<_> = (0u8..4)
            .map(|n| {
                let mut tree = repo.treebuilder(None).unwrap();
                if n != 0 {
                    tree.insert("path", repo.blob(&[n]).unwrap(), 0o100644)
                        .unwrap();
                }
                tree.write().unwrap()
            })
            .collect();
        let initial = commit(&repo, &[], trees[0], 0, 0);
        let mut tip = initial;
        let mut linear = vec![tip];
        for i in 1..=550 {
            tip = commit(&repo, &[tip], trees[i % 4], i, i as i64);
            linear.push(tip);
        }
        let history = History::open(&f.root, &f.root).unwrap();
        assert_eq!(
            history.before(tip, 1_600_000_000_000).unwrap(),
            Some(initial)
        );
        assert_eq!(history.before(tip, 1_599_999_999_000).unwrap(), None);
        let check = |base: Option<Oid>, head: Oid| {
            let range = base.map_or_else(|| head.to_string(), |b| format!("{b}..{head}"));
            let expected = f.git(&[
                "log",
                "--format=%H",
                "--no-merges",
                &range,
                "-n",
                "300",
                "--",
                "path",
            ]);
            let actual = history.commits(base, head, &["path".into()]).unwrap();
            assert_eq!(
                actual.iter().map(|c| c.hash.clone()).collect::<Vec<_>>(),
                expected,
                "{range}"
            );
        };
        check(None, tip);
        // Branch off below the lower bound; do not include its already public
        // ancestors. Equal timestamps, TREESAME merges, and non-monotonic
        // commit clocks all occur while traversing these three parents.
        let base = linear[527];
        let side = commit(&repo, &[linear[520]], trees[2], 551, 560);
        let side2 = commit(&repo, &[linear[530]], trees[3], 552, 560);
        for &projection in &trees[..4] {
            let merge = commit(&repo, &[tip, side, side2], projection, 553, 555);
            check(Some(base), merge);
        }
        let earlier = commit(&repo, &[linear[520]], trees[3], 554, 530);
        let around = commit(&repo, &[base, earlier], trees[3], 555, 540);
        check(Some(base), around);
        let mut graph = vec![initial];
        // Interleaved branches, equal timestamps, and repeated merges back
        // past the lower bound exercise Git's range and queue ordering.
        for n in 1..=40usize {
            let mut parents = vec![graph[n - 1]];
            if n > 3 && n % 3 != 0 {
                parents.push(graph[(n * 7 + 3) % (n - 1)]);
            }
            let id = commit(
                &repo,
                &parents,
                trees[(n * 37 / 11) % 4],
                600 + n,
                (n / 5) as i64,
            );
            graph.push(id);
            if n >= 10 && n % 4 == 0 {
                check(Some(graph[n / 3]), id);
                check(None, id);
            }
        }
    }

    #[test]
    fn subject_keeps_non_ascii_whitespace_like_git() {
        let f = Fixture::new();
        let repo = Repository::open(&f.root).unwrap();
        let tree = repo.treebuilder(None).unwrap().write().unwrap();
        let signer = git2::Signature::now("fixture", "fixture@example.invalid").unwrap();
        let id = repo
            .commit(
                None,
                &signer,
                &signer,
                "before\n\u{a0}\nafter\t\r\n\nbody",
                &repo.find_tree(tree).unwrap(),
                &[],
            )
            .unwrap();
        let expected = f.git(&["show", "-s", "--format=%s", &id.to_string()]);
        assert_eq!(
            [commit_row(&repo.find_commit(id).unwrap()).unwrap().subject],
            expected.as_slice()
        );
    }

    #[test]
    fn one_blocked_git_operation_is_abandoned_at_five_seconds() {
        let f = Fixture::new();
        let history = History::open(&f.root, &f.root).unwrap();
        let (release, stalled) = mpsc::channel::<()>();
        let started = Instant::now();
        let result = history.call(move |_| {
            let _ = stalled.recv();
            Ok(())
        });
        assert!(History::is_timeout(result.unwrap_err().as_ref()));
        assert_eq!(history.timeouts(), 1);
        assert!(started.elapsed() >= LIMIT);
        drop(history);
        // Dropping the hook's Git handle does not wait for unresponsive I/O.
        drop(release);
    }
}
