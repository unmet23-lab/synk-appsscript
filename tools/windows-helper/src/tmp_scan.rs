//! The v2 batch is all-or-nothing. A sharing violation or an incomplete
//! directory read must leave the whole batch to the caller.
use serde_json::{json, Value};
use std::{
    error::Error,
    fs::{self, File, OpenOptions},
    io::{self, Read},
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    },
    path::{Path, PathBuf},
};
use windows::Win32::{
    Foundation::HANDLE,
    Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY,
        FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
        FILE_LIST_DIRECTORY, FILE_READ_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE,
    },
};

const MAX_REQUEST: u64 = 16 << 20;
type Result<T> = std::result::Result<T, Box<dyn Error>>;

pub fn run(input: impl Read) -> Result<Value> {
    let mut bytes = Vec::new();
    input.take(MAX_REQUEST + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_REQUEST {
        return Err("batch request too large".into());
    }
    let request: Value = serde_json::from_slice(&bytes)?;
    if request["version"] != 2 {
        return Err("invalid batch version".into());
    }
    let paths = request["paths"].as_array().ok_or("missing paths")?;
    let mut rows = Vec::with_capacity(paths.len());
    for path in paths {
        let name = path
            .as_str()
            .filter(|s| !s.is_empty() && !s.contains('\0'))
            .ok_or("invalid path")?;
        rows.push(scan_root(name)?);
    }
    Ok(json!({"version":2, "results":rows}))
}

// Match libuv's 32-bit seconds and the rounding order of fs.Stats.mtimeMs.
fn millis(written: u64) -> f64 {
    let ticks = i128::from(written) - 116_444_736_000_000_000;
    f64::from(ticks.div_euclid(10_000_000) as u32) * 1000.0
        + (ticks.rem_euclid(10_000_000) * 100) as f64 / 1_000_000.0
}

fn activity(name: &str) -> bool {
    matches!(
        name,
        "HEAD"
            | "ORIG_HEAD"
            | "MERGE_HEAD"
            | "CHERRY_PICK_HEAD"
            | "REVERT_HEAD"
            | "COMMIT_EDITMSG"
            | "packed-refs"
    ) || ((name.starts_with("refs/") || name.starts_with("logs/"))
        && !name.contains(['\r', '\n', '\u{2028}', '\u{2029}']))
}

fn gone(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
    )
}

fn pin(dir: &Path) -> io::Result<File> {
    OpenOptions::new()
        .access_mode(FILE_LIST_DIRECTORY.0 | FILE_READ_ATTRIBUTES.0)
        .share_mode(FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0 | FILE_FLAG_OPEN_REPARSE_POINT.0)
        .open(dir)
}

fn info(handle: &File) -> windows::core::Result<BY_HANDLE_FILE_INFORMATION> {
    let mut out = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: The borrowed file owns a live handle for the duration of this call.
    unsafe { GetFileInformationByHandle(HANDLE(handle.as_raw_handle()), &mut out)? };
    Ok(out)
}

fn ordinary_dir(attrs: u32) -> bool {
    attrs & (FILE_ATTRIBUTE_DIRECTORY.0 | FILE_ATTRIBUTE_REPARSE_POINT.0)
        == FILE_ATTRIBUTE_DIRECTORY.0
}

fn scan_root(name: &str) -> Result<Value> {
    let missing = || json!({"path":name,"scan":{"최신":0,"크기":0,"파일":0,"없음":true}});
    let root = std::path::absolute(name)?;
    let mut handles = Vec::new();
    let mut chain: Vec<_> = root
        .ancestors()
        .filter(|p| p.parent().is_some() || *p == root)
        .collect();
    chain.reverse();
    for dir in chain {
        let file = match pin(dir) {
            Ok(f) => f,
            Err(e) if gone(&e) => return Ok(missing()),
            Err(e) => return Err(e.into()),
        };
        if !ordinary_dir(info(&file)?.dwFileAttributes) {
            if dir == root {
                return Ok(missing());
            }
            return Err("unsafe directory ancestor".into());
        }
        handles.push(file);
    }
    // Deny rename on the entire chain and revalidate after the child is pinned.
    for f in &handles {
        if !ordinary_dir(info(f)?.dwFileAttributes) {
            return Err("directory changed".into());
        }
    }
    let handle = handles.last().ok_or("invalid root")?;
    let id = info(handle)?;
    let ino = (u64::from(id.nFileIndexHigh) << 32) | u64::from(id.nFileIndexLow);
    if ino == 0 {
        return Err("missing file id".into());
    }
    let mut latest = millis(handle.metadata()?.last_write_time());
    let mut size = 0u64;
    let mut count = 0u64;
    // Extended paths preserve trailing dots and spaces in NTFS names.
    let full = fs::canonicalize(&root)?;
    let mut stack = vec![(fs::read_dir(full)?, None::<PathBuf>, None::<File>)];
    while let Some((dir, git, _)) = stack.last_mut() {
        let Some(child) = dir.next() else {
            stack.pop();
            continue;
        };
        let child = child?;
        let path = child.path();
        // Directory enumeration may report a stale size for a hard link.
        let meta = match path.symlink_metadata() {
            Ok(m) => m,
            Err(e) if gone(&e) => continue,
            Err(e) => return Err(e.into()),
        };
        let link = meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0;
        let directory = !link && meta.is_dir();
        let mut git = git.clone();
        if git.is_none() && directory && child.file_name() == ".git" {
            git = Some(path.clone());
        }
        if git.is_none()
            || (!directory
                && git.as_ref().is_some_and(|g| {
                    path.strip_prefix(g)
                        .is_ok_and(|p| activity(&p.to_string_lossy().replace('\\', "/")))
                }))
        {
            latest = latest.max(millis(meta.last_write_time()));
        }
        if link {
            continue;
        }
        if directory {
            let held = match pin(&path) {
                Ok(f) => f,
                Err(e) if gone(&e) => continue,
                Err(e) => return Err(e.into()),
            };
            if !ordinary_dir(info(&held)?.dwFileAttributes) {
                return Err("directory changed".into());
            }
            stack.push((fs::read_dir(path)?, git, Some(held)));
        } else {
            count += 1;
            size = size.checked_add(meta.file_size()).ok_or("size overflow")?;
        }
    }
    Ok(
        json!({"path":name, "identity":{"dev":id.dwVolumeSerialNumber.to_string(),"ino":ino.to_string()},
        "scan":{"최신":latest,"크기":size,"파일":count}}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_protocol_and_timestamps() {
        assert!(run(&br#"{"version":1,"paths":[]}"#[..]).is_err());
        assert!(run(&br#"{"version":2,"paths":[""]}"#[..]).is_err());
        assert_eq!(millis(116_444_736_000_000_001), 0.0001);
        assert!(!activity("objects/HEAD"));
        assert!(activity("logs/refs/heads/main"));
    }
}
