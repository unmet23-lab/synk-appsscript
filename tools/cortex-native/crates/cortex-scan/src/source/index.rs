//! Optional local parse index. No filesystem decisions, paths resolved through
//! links, graph reachability or verdicts are reused. Its digest is compiled
//! into the pinned executable. Every file is read and hashed again.
use super::*;
use cortex_core::sha256_reader;
use std::collections::BTreeMap;

pub(super) type Index = BTreeMap<String, Arc<Doc>>;

#[derive(serde::Serialize, serde::Deserialize)]
struct Snapshot<T> {
    fingerprint: String,
    docs: T,
}

fn fingerprint() -> String {
    let sources = concat!(
        include_str!("../refs.rs"),
        include_str!("../policy.rs"),
        include_str!("../source.rs"),
        include_str!("../archive/content.rs"),
        include_str!("../../../../solio-policy.json"),
        include_str!("../../Cargo.toml"),
        include_str!("../../../../../Cargo.lock")
    );
    sha256_reader(sources.as_bytes()).unwrap()
}

#[cfg(windows)]
pub(super) fn load() -> Option<Index> {
    // Only reuse the verified reference table sealed into this executable.
    // The caller still reads and hashes every source on every request.
    static SEALED: std::sync::OnceLock<Index> = std::sync::OnceLock::new();
    if let Some(index) = SEALED.get() {
        return Some(index.clone());
    }
    let parsed = read_index()?;
    let _ = SEALED.set(parsed.clone());
    Some(parsed)
}

#[cfg(not(windows))]
pub(super) fn load() -> Option<Index> {
    read_index()
}

fn read_index() -> Option<Index> {
    // Git LF and Windows CRLF checkouts have distinct source digests and
    // Cargo.lock fingerprints. Only the index for this build may be used.
    #[cfg(target_os = "linux")]
    let expected = include_str!("../../../../solio-index-linux.sha256").trim();
    #[cfg(not(target_os = "linux"))]
    let expected = include_str!("../../../../solio-index.sha256").trim();
    if expected.len() != 64 {
        return None;
    }
    let path = std::env::current_exe().ok()?.with_extension("refs");
    let meta = path.symlink_metadata().ok()?;
    if !meta.is_file() || is_link(&meta) || meta.len() > 64 * 1024 * 1024 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    if sha256_reader(&bytes[..]).ok()? != expected {
        return None;
    }
    let snapshot: Snapshot<Index> = serde_json::from_slice(&bytes).ok()?;
    (snapshot.fingerprint == fingerprint()).then_some(snapshot.docs)
}
pub(super) fn export(docs: &HashMap<String, Arc<Doc>>) -> Result<String, String> {
    let index: BTreeMap<_, _> = docs
        .iter()
        // An import may reach a locally installed package. Still scan that
        // file, but keep machine-specific dependencies out of the sealed cache.
        .filter(|(path, d)| {
            !d.failed
                && d.errors.is_empty()
                && d.package.is_none()
                && !path
                    .split('/')
                    .any(|s| s.eq_ignore_ascii_case("node_modules"))
        })
        .collect();
    serde_json::to_string(&Snapshot {
        fingerprint: fingerprint(),
        docs: index,
    })
    .map_err(|e| e.to_string())
}

#[test]
fn local_installations_do_not_change_the_sealed_index() {
    let mut docs = HashMap::from([("app/index.js".to_owned(), Arc::new(Doc::default()))]);
    let clean = export(&docs).unwrap();
    let snapshot: Snapshot<Index> = serde_json::from_str(&clean).unwrap();
    assert_eq!(snapshot.fingerprint, fingerprint());
    assert!(snapshot.docs.contains_key("app/index.js"));
    for name in ["node_modules/pkg/index.js", "app/NODE_MODULES/pkg/file.js"] {
        docs.insert(name.to_owned(), Arc::new(Doc::default()));
    }
    assert_eq!(export(&docs).unwrap(), clean);
}
