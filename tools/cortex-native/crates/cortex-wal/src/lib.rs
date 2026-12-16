//! SYNK shared v1 journal. The manifest version (2) distinguishes a durable
//! pre-link STEP2 from older attempts where a missing target is ambiguous.
mod commit;
mod journal;
mod lock;
#[cfg(unix)]
#[path = "unix.rs"]
mod os;
#[cfg(windows)]
#[path = "windows.rs"]
mod os;
mod recovery;

// Shared by the JSONL spool, which uses the same process and link checks.
pub use os::{alive, file_id, read_single};

use chrono::{DateTime, SecondsFormat, Utc};
use cortex_core::{check_chain, is_link, sha256_reader, RequestFrame};
use icu_normalizer::ComposingNormalizerBorrowed;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::SystemTime,
};

include!(concat!(env!("OUT_DIR"), "/sanctuary.rs"));

static SANCTUARY: LazyLock<regex::RegexSet> = LazyLock::new(|| {
    regex::RegexSetBuilder::new(RULES)
        .case_insensitive(true)
        .build()
        .expect("sanctuary rules")
});

#[cfg(windows)]
pub fn prepare_rules() {
    LazyLock::force(&SANCTUARY);
}

fn protected(rel: &str) -> bool {
    let nfc = ComposingNormalizerBorrowed::new_nfc()
        .normalize(rel)
        .to_lowercase();
    let parent = format!("{nfc}/");
    SANCTUARY.is_match(&nfc)
        || SANCTUARY.is_match(&parent)
        || PATHS.iter().any(|p| p.to_lowercase().starts_with(&parent))
        || matches!(nfc.split('/').next(), Some(".git"))
        || nfc.starts_with(".tmp/워커검수루프/")
}

fn safe(rel: &str) -> bool {
    fn component(p: &str) -> bool {
        if matches!(p, "" | "." | "..") {
            return false;
        }
        if !cfg!(windows) {
            return true;
        }
        if p.ends_with(['.', ' ']) {
            return false;
        }
        let Some((stem, _)) = p.trim_start_matches('.').split_once('~') else {
            return true;
        };
        let stem = stem.to_ascii_lowercase();
        // NTFS short names can use a truncated stem plus a four-digit hash.
        !(stem == "git"
            || (stem.len() == 6
                && stem.starts_with("gi")
                && stem[2..].bytes().all(|b| b.is_ascii_hexdigit())))
    }
    !rel.contains(['\\', '\0', '\n', '\r', ':']) && rel.split('/').all(component) && !protected(rel)
}

fn unique_paths<'a>(paths: impl Iterator<Item = &'a str>) -> bool {
    let mut seen = HashSet::new();
    for rel in paths {
        if !safe(rel)
            || !seen.insert(
                ComposingNormalizerBorrowed::new_nfc()
                    .normalize(rel)
                    .to_lowercase(),
            )
        {
            return false;
        }
    }
    seen.iter()
        .all(|s| s.match_indices('/').all(|(i, _)| !seen.contains(&s[..i])))
}

fn same(a: &Path, b: &Path) -> bool {
    if cfg!(windows) {
        a.to_string_lossy().replace('/', "\\").to_lowercase()
            == b.to_string_lossy().replace('/', "\\").to_lowercase()
    } else {
        a == b
    }
}

fn now() -> String {
    DateTime::<Utc>::from(SystemTime::now()).to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn token() -> io::Result<String> {
    let n = getrandom::u64().map_err(|_| io::Error::other("random unavailable"))?;
    Ok(format!("{n:016x}"))
}

fn valid_hash(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit())
}

fn exists(path: &Path) -> io::Result<bool> {
    match path.symlink_metadata() {
        Ok(m) if is_link(&m) || !m.is_file() => Err(io::Error::other("isolate_reparse_point")),
        Ok(_) => Ok(true),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

fn hash(path: &Path) -> io::Result<String> {
    sha256_reader(os::read(path)?)
}

fn new_file(path: &Path) -> io::Result<File> {
    let mut opts = OpenOptions::new();
    opts.create_new(true).write(true).read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    opts.open(path)
}

fn write_synced(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut f = new_file(path)?;
    f.write_all(bytes)?;
    f.sync_all()
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Eq)]
struct Ancestor {
    rel: String,
    id: String,
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Entry {
    idx: usize,
    #[serde(alias = "targetRelPath")]
    rel: String,
    op: String,
    target: PathBuf,
    base_start_hash: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    base_start_file_id: Option<String>,
    #[serde(default)]
    exec_bits: u32,
    staged_new_path: Option<PathBuf>,
    staged_new_hash: Option<String>,
    staged_new_file_id: Option<String>,
    #[serde(skip)]
    staged_signature: Option<String>,
    #[serde(default)]
    stage_old_path: PathBuf,
    #[serde(default)]
    rollback_stage_path: PathBuf,
    #[serde(default)]
    quarantine_path: PathBuf,
    #[serde(default)]
    ancestors: Option<Vec<Ancestor>>,
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    run_id: String,
    repo_root: PathBuf,
    #[serde(default)]
    platform: String,
    #[serde(default)]
    wal_version: u32,
    #[serde(default)]
    created_at: String,
    entries: Vec<Entry>,
}

impl Entry {
    // Only the canonical directory and index determine where recovery writes.
    fn paths(&mut self, dir: &Path) {
        let i = self.idx;
        self.stage_old_path = dir.join(format!("old-{i}"));
        self.rollback_stage_path = dir.join(format!("rb-{i}"));
        self.quarantine_path = dir.join(format!("q-{i}"));
        self.staged_new_path = (self.op != "DELETE").then(|| dir.join(format!("new-{i}")));
    }

    fn chain(&self, root: &Path) -> io::Result<Vec<Ancestor>> {
        let mut path = root.to_owned();
        let mut out = vec![Ancestor {
            rel: String::new(),
            id: os::id(root)?,
        }];
        let Some((parent, _)) = self.rel.rsplit_once('/') else {
            return Ok(out);
        };
        for name in parent.split('/') {
            path.push(name);
            out.push(Ancestor {
                rel: path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/"),
                id: os::id(&path)?,
            });
        }
        Ok(out)
    }
    fn stable(&self, root: &Path) -> bool {
        self.chain(root)
            .is_ok_and(|chain| self.ancestors.as_ref().is_none_or(|saved| *saved == chain))
    }
}

struct Isolated {
    id: String,
    signature: String,
    digest: String,
    acl: Option<os::Acl>,
}

fn target(root: &Path, rel: &str) -> PathBuf {
    root.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
}

fn wal_dir(root: &Path, id: &str) -> PathBuf {
    root.join(".tmp")
        .join("워커검수루프")
        .join(format!("wal-{id}"))
}

fn note(dir: &Path, code: i32, reason: &str) -> Value {
    let mut out = json!({"code":code, "items":[], "walDir":dir, "note":reason});
    if code != 0 {
        out["reason"] = json!(reason);
    }
    out
}

fn valid_id(id: &str) -> bool {
    (1..=80).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        && (!cfg!(windows) || !id.ends_with('.'))
}

pub fn execute(req: &RequestFrame) -> Result<Value, String> {
    let root = Path::new(&req.workspace_root);
    let input = &req.payload;
    let recover = req.cmd == "wal-recover";
    let supplied = input["walDir"].as_str().map(Path::new);
    let id = input["runId"]
        .as_str()
        .or_else(|| supplied?.file_name()?.to_str()?.strip_prefix("wal-"))
        .unwrap_or("");
    if !valid_id(id)
        || !root.is_absolute()
        || root
            .components()
            .any(|c| c == std::path::Component::ParentDir)
    {
        return Ok(note(
            supplied.unwrap_or(root),
            2,
            if recover {
                "manifest_repo_mismatch"
            } else {
                "bad_run_id"
            },
        ));
    }
    let dir = wal_dir(root, id);
    if supplied.is_some_and(|p| !same(p, &dir))
        || input["repoRoot"]
            .as_str()
            .is_some_and(|p| !same(Path::new(p), root))
        || check_chain(root, &dir).is_err()
    {
        return Ok(note(&dir, 2, "manifest_repo_mismatch"));
    }
    if recover {
        recovery::recover(root, &dir, id, input)
    } else {
        commit::commit(root, &dir, id, input)
    }
    .map_err(|e| format!("CORTEX_WAL_IO: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sanctuary_is_shared_and_canonical() {
        for path in PATHS {
            assert!(!safe(path), "{path}");
        }
        assert!(!safe("tools/lib"));
        assert!(!safe("a/../outside"));
        assert!(safe("lib/테스트.txt"));
        assert!(!unique_paths(["a/b", "A/B"].into_iter()));
        assert!(!unique_paths(["a/b/c", "A/b"].into_iter()));
        assert!(!unique_paths(["a/b", "a/b/c"].into_iter()));
        assert!(unique_paths(["a/b", "a/bb/c"].into_iter()));
        if cfg!(windows) {
            assert!(!safe("GIT~1/config"));
            assert!(!safe("dir/GI7eba~1/HEAD"));
        }
    }
    #[test]
    fn replacement_and_retry_use_the_original_identity() {
        let repo = tempfile::tempdir().unwrap();
        let root = repo.path();
        let target = root.join("note.txt");
        let source = root.join("candidate");
        fs::write(&target, b"before").unwrap();
        fs::write(&source, b"after").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&target, fs::Permissions::from_mode(0o640)).unwrap();
            fs::set_permissions(&source, fs::Permissions::from_mode(0o444)).unwrap();
        }
        let original_id = os::id(&target).unwrap();
        let mut req = RequestFrame {
            cmd: "wal-commit".into(),
            request_id: "wal-test".into(),
            workspace_root: root.to_string_lossy().into_owned(),
            timeout_ms: 5000,
            payload: json!({"runId":"native", "entries":[{
                "rel":"note.txt", "op":"MODIFY", "mode":0o755,
                "sourcePath":source, "sourceHash":hash(&source).unwrap(),
                "baseStartHash": hash(&target).unwrap(), "baseStartFileId":"wrong"
            }]}),
        };
        let conflict = execute(&req).unwrap();
        assert_eq!(conflict["code"], 5);
        assert_eq!(conflict["reason"], "isolate_file_id_mismatch");
        assert_eq!(conflict["recovery"]["code"], 0);
        assert_eq!(os::id(&target).unwrap(), original_id);
        assert!(!wal_dir(root, "native").exists());
        req.payload["entries"][0]["baseStartFileId"] = json!(original_id);
        let imported = execute(&req).unwrap();
        assert_eq!(imported["code"], 0, "{imported}");
        assert_eq!(fs::read(&target).unwrap(), b"after");
        assert!(!wal_dir(root, "native").exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = target.metadata().unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o751);
            let backup = Path::new(imported["retainedBackupDir"].as_str().unwrap()).join("old-0");
            assert_eq!(os::id(&backup).unwrap(), original_id);
            assert_eq!(fs::read(&backup).unwrap(), b"before");
        }
    }

    #[cfg(unix)]
    #[test]
    fn unix_refuses_a_symbolic_link_before_isolation() {
        let repo = tempfile::tempdir().unwrap();
        let real = repo.path().join("original");
        let link = repo.path().join("link");
        let old = repo.path().join("old-0");
        fs::write(&real, b"before").unwrap();
        std::os::unix::fs::symlink(&real, &link).unwrap();
        assert!(os::isolate(&link, &old, None, None, None).is_err());
        assert!(!old.exists());
        assert!(link.is_symlink());
        assert_eq!(fs::read(&real).unwrap(), b"before");
    }
}
