//! Optional local parse index. No filesystem decisions, paths resolved through
//! links, graph reachability or verdicts are reused. Its digest is compiled
//! into the pinned executable. Every file is read and hashed again.
use super::*;
use cortex_core::sha256_reader;
use std::collections::BTreeMap;

#[cfg(windows)]
pub(super) type Index = HashMap<String, Arc<Doc>>;
#[cfg(not(windows))]
pub(super) type Index = BTreeMap<String, Arc<Doc>>;

#[cfg(any(not(windows), test))]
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
fn shared<'a>(
    cell: &'a std::sync::OnceLock<Index>,
    read: impl FnOnce() -> Option<Index>,
) -> Option<std::borrow::Cow<'a, Index>> {
    // A failed verification must not poison subsequent attempts.
    if let Some(index) = cell.get() {
        return Some(std::borrow::Cow::Borrowed(index));
    }
    let parsed = read()?;
    Some(std::borrow::Cow::Borrowed(cell.get_or_init(|| parsed)))
}

#[cfg(windows)]
pub(super) fn load() -> Option<std::borrow::Cow<'static, Index>> {
    static SEALED: std::sync::OnceLock<Index> = std::sync::OnceLock::new();
    shared(&SEALED, read_index)
}

#[cfg(not(windows))]
pub(super) fn load() -> Option<std::borrow::Cow<'static, Index>> {
    read_index().map(std::borrow::Cow::Owned)
}

#[cfg(windows)]
#[test]
fn one_shot_borrows_verified_table_and_stream_mutations_are_private() {
    let cell = std::sync::OnceLock::new();
    assert!(shared(&cell, || None).is_none());
    let first = shared(&cell, || Some(Index::new())).unwrap();
    let mut second = shared(&cell, || panic!("already loaded")).unwrap();
    assert!(std::ptr::eq(first.as_ref(), second.as_ref()));
    second.to_mut().reserve(1);
    assert!(!std::ptr::eq(first.as_ref(), second.as_ref()));
    assert_eq!(first.capacity(), 0);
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
    decode(&bytes)
}

// Same JSON object as Snapshot. Compact JSON cannot contain an unescaped
// newline in a key or value, so groups of sorted entries can be decoded in
// parallel after checking the file hash. Reject unexpected layouts.
#[cfg(windows)]
fn prefix() -> String {
    format!("{{\"fingerprint\":\"{}\",\"docs\":{{\n", fingerprint())
}

#[cfg(windows)]
fn decode(bytes: &[u8]) -> Option<Index> {
    let body = std::str::from_utf8(bytes)
        .ok()?
        .strip_prefix(&prefix())?
        .strip_suffix("\n}}")?;
    if body.is_empty() {
        return Some(Index::new());
    }
    let blocks: Vec<_> = body.split(",\n").collect();
    let groups: Vec<BTreeMap<String, Arc<Doc>>> = blocks
        .into_par_iter()
        .map(|s| serde_json::from_str(&format!("{{{s}}}")).ok())
        .collect::<Option<_>>()?;
    // Group boundaries must stay in canonical order before switching to a
    // lookup table. The sealed representation and export order are unchanged.
    if groups.iter().any(BTreeMap::is_empty)
        || groups.windows(2).any(|pair| {
            pair[0].keys().next_back() >= pair[1].keys().next()
        })
    {
        return None;
    }
    let mut result = Index::with_capacity(groups.iter().map(BTreeMap::len).sum());
    for group in groups {
        result.extend(group);
    }
    Some(result)
}

#[cfg(any(not(windows), test))]
fn decode_snapshot(bytes: &[u8]) -> Option<Index> {
    let snapshot: Snapshot<Index> = serde_json::from_slice(bytes).ok()?;
    (snapshot.fingerprint == fingerprint()).then_some(snapshot.docs)
}
#[cfg(not(windows))]
fn decode(bytes: &[u8]) -> Option<Index> {
    decode_snapshot(bytes)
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
    #[cfg(windows)]
    {
        let mut result = prefix();
        let rows: Vec<_> = index.into_iter().collect();
        for (i, chunk) in rows.chunks(48).enumerate() {
            if i != 0 {
                result.push_str(",\n");
            }
            let block = serde_json::to_string(&chunk.iter().copied().collect::<BTreeMap<_, _>>())
                .map_err(|e| e.to_string())?;
            result.push_str(&block[1..block.len() - 1]);
        }
        result.push_str("\n}}");
        Ok(result)
    }
    #[cfg(not(windows))]
    serde_json::to_string(&Snapshot {
        fingerprint: fingerprint(),
        docs: index,
    })
    .map_err(|e| e.to_string())
}

#[test]
fn sealed_groups_agree_with_the_portable_reader_and_reject_changed_parsers() {
    let mut docs = HashMap::new();
    assert!(decode(export(&docs).unwrap().as_bytes())
        .unwrap()
        .is_empty());
    for n in 0..136 {
        docs.insert(format!("name,\n\"{n}.js"), Arc::new(Doc::default()));
    }
    let rows = export(&docs).unwrap();
    let loaded = decode(rows.as_bytes()).unwrap();
    assert_eq!(loaded.len(), docs.len());
    assert!(loaded == decode_snapshot(rows.as_bytes()).unwrap());
    let stale = rows.replacen(&fingerprint(), "different", 1);
    for bad in [stale.as_bytes(), &rows.as_bytes()[..rows.len() - 1]] {
        assert!(decode(bad).is_none());
        assert!(decode_snapshot(bad).is_none());
    }
}

#[cfg(windows)]
#[test]
fn different_raw_references_use_only_their_own_lf_bytes() {
    let dir = std::env::temp_dir().join(format!("solio-variant-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let name = "serve.mjs";
    let path = dir.join(name);
    let lf = "const ROOT = argOf('--root') ? path.resolve(argOf('--root'))\n  : process.argv.includes('--dist') ? path.join(HERE, '..', 'dist')\n  : process.argv.includes('--book') ? path.join(HERE, 'build-book')\n  : path.join(HERE, 'build');\n";
    fs::write(&path, lf.replace('\n', "\r\n")).unwrap();
    let raw = read(&dir, name, None);
    let data = export(&HashMap::from([(name.to_owned(), raw)])).unwrap();
    let cache = decode(data.as_bytes()).unwrap();
    let sealed = &cache[name];
    assert!(Arc::ptr_eq(&read(&dir, name, Some(&cache)), sealed));
    let variant = sealed.lf_variant.as_ref().unwrap();
    assert!(variant.refs != sealed.refs);
    fs::write(&path, lf).unwrap();
    let hit = read(&dir, name, Some(&cache));
    assert!(Arc::ptr_eq(&hit, variant));
    assert!(hit.refs == parse(name, lf).refs);
    fs::write(&path, lf.replace("build", "other")).unwrap();
    assert_eq!(read(&dir, name, Some(&cache)).parsed_bytes, lf.len());
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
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

#[cfg(all(windows, test))]
#[test]
fn sealed_windows_index_rejects_unsorted_duplicate_and_empty_groups() {
    let mut docs = HashMap::new();
    for i in 0..49 {
        docs.insert(format!("file{i:02}.js"), Arc::new(Doc::default()));
    }
    let rows = export(&docs).unwrap();
    let header = prefix();
    let (first, last) = rows
        .strip_prefix(&header)
        .unwrap()
        .strip_suffix("\n}}")
        .unwrap()
        .split_once(",\n")
        .unwrap();
    assert_eq!(decode(rows.as_bytes()).unwrap().len(), docs.len());
    for (left, right) in [(last, first), (first, first), (last, last), ("", last), (first, "")] {
        let malformed = [header.as_str(), left, ",\n", right, "\n}}"].concat();
        assert!(decode(malformed.as_bytes()).is_none());
    }
}
