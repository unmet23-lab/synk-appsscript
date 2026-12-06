//! Remove only unchanged files owned by the previous installer inside retired npm packages.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{collections::BTreeSet, fs, io::{self, Read}, os::windows::fs::MetadataExt, path::{Path, PathBuf}};

const PRIOR: &str = ".prior-workbackup-manifest.json";
const MAX_MANIFEST: usize = 2 << 20;
const RETIRED: &[&str] = &["tar-stream", "b4a", "bare-buffer", "bare-events", "bare-fs", "bare-path",
    "bare-stream", "bare-url", "events-universal", "fast-fifo", "streamx", "teex", "text-decoder"];

fn ordinary(path: &Path, directory: bool) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.file_attributes() & 0x400 == 0 &&
        if directory { m.is_dir() } else { m.is_file() })
}
fn manifest(file: &Path) -> Option<Value> {
    if !ordinary(file, false) { return None; }
    let mut bytes = Vec::new();
    fs::File::open(file).ok()?.take((MAX_MANIFEST + 1) as u64).read_to_end(&mut bytes).ok()?;
    if bytes.len() > MAX_MANIFEST { return None; }
    serde_json::from_slice(&bytes).ok()
}
fn retired(name: &str) -> bool {
    if name == "engine/node_modules/.package-lock.json" { return true; }
    let parts: Vec<_> = name.split('/').collect();
    parts.len() >= 4 && parts[..2] == ["engine", "node_modules"] && RETIRED.contains(&parts[2]) &&
        parts.iter().all(|p| !p.is_empty() && !p.ends_with('.') &&
            p.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-@".contains(&b)))
}
fn unchanged(file: &Path, entry: &Value) -> io::Result<bool> {
    let mut input = fs::File::open(file)?;
    if Some(input.metadata()?.len()) != entry["size"].as_u64() { return Ok(false); }
    let mut sha = Sha256::new();
    io::copy(&mut input, &mut sha)?;
    Ok(Some(format!("{:x}", sha.finalize()).as_str()) == entry["sha256"].as_str())
}
pub fn clean(install: &Path) -> usize {
    let resources = install.join("resources");
    if !ordinary(install, true) || !ordinary(&resources, true) { return 0; }
    let Some(prior) = manifest(&install.join(PRIOR)) else { return 0 };
    let Some(current) = manifest(&resources.join("manifest.json")) else { return 0 };
    let (Some(old), Some(new)) = (prior["files"].as_object(), current["files"].as_object()) else { return 0 };
    let modules = resources.join("engine/node_modules");
    let mut folders = BTreeSet::<PathBuf>::new();
    let mut removed = 0;
    for (name, entry) in old {
        if !retired(name) || new.contains_key(name) { continue; }
        let file = resources.join(name);
        if file.ancestors().skip(1).take_while(|p| *p != resources).any(|p| !ordinary(p, true)) ||
            !ordinary(&file, false) || !unchanged(&file, entry).unwrap_or(false) { continue; }
        if fs::remove_file(&file).is_ok() {
            removed += 1;
            folders.extend(file.ancestors().skip(1).take_while(|p| *p != modules).map(Path::to_owned));
        }
    }
    for folder in folders.iter().rev() {
        if ordinary(folder, true) { let _ = fs::remove_dir(folder); }
    }
    removed
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_modified_and_unowned_files() {
        let root = std::env::temp_dir().join(format!("swb-prior-modules-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let resources = root.join("resources");
        let folder = resources.join("engine/node_modules/tar-stream");
        fs::create_dir_all(&folder).unwrap();
        let entry = serde_json::json!({"size":3,"sha256":format!("{:x}",Sha256::digest(b"old"))});
        let mut old = serde_json::Map::new();
        for name in ["obsolete", "changed", "kept"] {
            old.insert(format!("engine/node_modules/tar-stream/{name}"), entry.clone());
            fs::write(folder.join(name), if name == "changed" { b"new" } else { b"old" }).unwrap();
        }
        fs::write(folder.join("extra"), b"old").unwrap();
        fs::write(root.join(PRIOR), serde_json::json!({"files":old}).to_string()).unwrap();
        fs::write(resources.join("manifest.json"), serde_json::json!({"files":{"engine/node_modules/tar-stream/kept":entry}}).to_string()).unwrap();
        assert_eq!(clean(&root), 1);
        for name in ["changed", "kept", "extra"] { assert!(folder.join(name).is_file()); }
        assert!(!folder.join("obsolete").exists());
        assert!(!retired("engine/node_modules/tar-stream/../../jose/a"));
        assert!(!retired("engine/node_modules/tar-stream/a:b"));
        assert_eq!(clean(&root), 0);
        fs::remove_dir_all(root).unwrap();
    }
}
