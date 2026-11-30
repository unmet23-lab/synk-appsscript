use crate::documents::Commit;
use git2::{ErrorCode, Oid, Repository, Tree};
use std::{cell::Cell, error::Error, path::Path, process::Command};

type Result<T> = std::result::Result<T, Box<dyn Error>>;

pub struct History {
    repo: Repository,
    pub cli_calls: Cell<usize>,
}

impl History {
    pub fn open(root: &Path) -> Result<Self> {
        let repo = Repository::open(root)?;
        // libgit2 does not apply Git replace/graft rules. Reject an unsupported benchmark
        // fixture explicitly so its timings cannot be counted as a matching native run.
        if repo.references_glob("refs/replace/*")?.next().is_some()
            || repo.commondir().join("info/grafts").exists()
            || std::env::var_os("GIT_REPLACE_REF_BASE").is_some()
        {
            return Err("대체 커밋이나 graft가 있는 저장소는 시제품 비교 범위 밖입니다".into());
        }
        Ok(Self {
            repo,
            cli_calls: Cell::new(0),
        })
    }

    pub fn git_dir(&self) -> &Path {
        self.repo.path()
    }
    pub fn head(&self) -> Result<Oid> {
        Ok(self.repo.head()?.peel_to_commit()?.id())
    }
    pub fn time_ms(&self, id: Oid) -> Result<i64> {
        Ok(self.repo.find_commit(id)?.time().seconds() * 1000)
    }

    fn git(&self, args: &[&str]) -> Result<String> {
        self.cli_calls.set(self.cli_calls.get() + 1);
        let root = self.repo.workdir().unwrap_or(self.repo.path());
        let output = Command::new("git")
            .arg("-C")
            .arg(root)
            .args(args)
            .output()?;
        if !output.status.success() {
            return Err(format!("git {} failed", args[0]).into());
        }
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    }

    pub fn before(&self, head: Oid, cutoff_ms: i64) -> Result<Option<Oid>> {
        let mut commit = self.repo.find_commit(head)?;
        let second = cutoff_ms.div_euclid(1000);
        for _ in 0..512 {
            if commit.time().seconds() <= second {
                return Ok(Some(commit.id()));
            }
            if commit.parent_count() == 0 {
                return Ok(None);
            }
            commit = match commit.parent(0) {
                Ok(parent) => parent,
                Err(_) => break,
            };
        }
        let iso = chrono::DateTime::from_timestamp_millis(cutoff_ms)
            .ok_or("invalid cutoff")?
            .to_rfc3339();
        let value = self.git(&[
            "rev-list",
            "-1",
            "--first-parent",
            &format!("--before={iso}"),
            &head.to_string(),
        ])?;
        Ok(if value.trim().is_empty() {
            None
        } else {
            Some(Oid::from_str(value.trim())?)
        })
    }

    pub fn document(&self, revision: Option<Oid>, path: &str) -> Result<String> {
        let Some(id) = revision else {
            return Ok(String::new());
        };
        let tree = self.repo.find_commit(id)?.tree()?;
        let entry = match tree.get_path(Path::new(path)) {
            Ok(e) => e,
            Err(e) if e.code() == ErrorCode::NotFound => return Ok(String::new()),
            Err(e) => return Err(e.into()),
        };
        let blob = self.repo.find_blob(entry.id())?;
        Ok(String::from_utf8_lossy(blob.content()).into_owned())
    }

    pub fn changed(&self, from: Oid, to: Oid, paths: &[String]) -> Result<bool> {
        if from == to {
            return Ok(false);
        }
        if !literal(paths) {
            let spec = format!("{from}..{to}");
            let mut args = vec!["diff", "--name-only", &spec, "--"];
            args.extend(paths.iter().map(String::as_str));
            return Ok(!self.git(&args)?.trim().is_empty());
        }
        trees_differ(
            &self.repo.find_commit(from)?.tree()?,
            &self.repo.find_commit(to)?.tree()?,
            paths,
        )
    }

    pub fn commits(&self, base: Option<Oid>, head: Oid, paths: &[String]) -> Result<Vec<Commit>> {
        if base == Some(head) || paths.is_empty() {
            return Ok(vec![]);
        }
        let mut commit = self.repo.find_commit(head)?;
        let mut commits = Vec::new();
        if literal(paths) {
            // On a linear range the path history is exactly the changes to these tree entries,
            // including file modes. Let Git handle merges, pathspecs and long/shallow histories.
            for _ in 0..512 {
                if Some(commit.id()) == base {
                    return Ok(commits);
                }
                if commit.parent_count() > 1 {
                    break;
                }
                let tree = commit.tree()?;
                let parent = if commit.parent_count() == 0 {
                    None
                } else {
                    match commit.parent(0) {
                        Ok(value) => Some(value),
                        Err(_) => break,
                    }
                };
                let different = if let Some(ref prior) = parent {
                    trees_differ(&prior.tree()?, &tree, paths)?
                } else {
                    let mut has_path = false;
                    for p in paths {
                        has_path |= entry(&tree, p)?.is_some();
                    }
                    has_path
                };
                if different {
                    // Unusual subjects (multiline paragraphs, non-UTF-8, custom encoding) use
                    // Git's own %s conversion, as does the production hook.
                    let Some(message) = commit.message() else {
                        break;
                    };
                    let paragraph = message
                        .trim_start_matches('\n')
                        .split("\n\n")
                        .next()
                        .unwrap_or("")
                        .trim_end_matches('\n');
                    if paragraph.contains(['\n', '\r', '\x1f'])
                        || paragraph.trim() != paragraph
                        || commit.message_encoding().is_some()
                    {
                        break;
                    }
                    commits.push(Commit {
                        hash: commit.id().to_string(),
                        time_ms: commit.time().seconds() * 1000,
                        subject: paragraph.to_string(),
                    });
                    if commits.len() == 300 {
                        return Ok(commits);
                    }
                }
                match parent {
                    Some(previous) => commit = previous,
                    None if base.is_none() => return Ok(commits),
                    None => break,
                }
            }
        }
        let spec = base.map_or_else(|| head.to_string(), |b| format!("{b}..{head}"));
        let mut args = vec![
            "log",
            "--format=%H%x1f%ct%x1f%s",
            "--no-merges",
            &spec,
            "-n",
            "300",
            "--",
        ];
        args.extend(paths.iter().map(String::as_str));
        self.git(&args)?
            .lines()
            .filter(|s| !s.is_empty())
            .map(|line| {
                let mut fields = line.split('\x1f');
                Ok(Commit {
                    hash: fields.next().unwrap_or("").into(),
                    time_ms: fields.next().ok_or("invalid git log")?.parse::<i64>()? * 1000,
                    subject: fields.next().unwrap_or("").into(),
                })
            })
            .collect()
    }
}

fn literal(paths: &[String]) -> bool {
    paths
        .iter()
        .all(|p| !p.contains(['*', '?', '[', '\\']) && !p.starts_with(':'))
}

fn entry(tree: &Tree<'_>, path: &str) -> Result<Option<(Oid, i32)>> {
    match tree.get_path(Path::new(path)) {
        Ok(e) => Ok(Some((e.id(), e.filemode()))),
        Err(e) if e.code() == ErrorCode::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

fn trees_differ(old: &Tree<'_>, new: &Tree<'_>, paths: &[String]) -> Result<bool> {
    if old.id() == new.id() {
        return Ok(false);
    }
    for path in paths {
        if entry(old, path)? != entry(new, path)? {
            return Ok(true);
        }
    }
    Ok(false)
}
