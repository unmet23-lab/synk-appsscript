//! Read-only inventory for the reference scanner. Snapshot copying still requires
//! JS Stats (including before/after timestamps) and never uses this projection.
use crate::file_handle::{info, is_name_surrogate, open, size};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs, io,
    mem::size_of,
    os::windows::{fs::MetadataExt, io::AsRawHandle},
    path::{Component, Path},
    sync::atomic::{AtomicBool, Ordering},
    time::Instant,
};
use windows_sys::{
    Wdk::{
        Foundation::OBJECT_ATTRIBUTES,
        Storage::FileSystem::{
            FileStatInformation, NtQueryInformationByName, FILE_STAT_INFORMATION,
        },
    },
    Win32::{
        Foundation::{OBJ_DONT_REPARSE, UNICODE_STRING},
        Storage::FileSystem::*,
        System::IO::IO_STATUS_BLOCK,
    },
};

const PROJECT_LIMIT: usize = 50_000;
const DEPENDENCY_LIMIT: usize = 150_000;
const DEPTH_LIMIT: usize = 100;
const NO_FOLLOW: u32 = FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS;

#[derive(Serialize)]
struct Entry {
    path: String,
    size: u64,
    mode: u32,
}
#[derive(Serialize)]
struct Issue {
    path: String,
    kind: &'static str,
}
#[derive(Serialize)]
struct Link {
    path: String,
    target: String,
}
#[derive(Serialize, Default)]
pub struct Inventory {
    root: String,
    files: Vec<Entry>,
    directories: Vec<String>,
    issues: Vec<Issue>,
    links: Vec<Link>,
}
impl Inventory {
    fn issue(&mut self, path: String, kind: &'static str) {
        self.issues.push(Issue { path, kind });
    }
}

fn unsafe_name(name: &str) -> bool {
    if name.is_empty()
        || name.ends_with(['.', ' '])
        || name.eq_ignore_ascii_case("git~1")
        || name
            .chars()
            .any(|c| c < ' ' || "\\/:*?\"<>|\x7f".contains(c))
    {
        return true;
    }
    let stem = name
        .split(['.', ' '])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    matches!(
        stem.as_str(),
        "aux" | "nul" | "prn" | "con" | "conin$" | "conout$"
    ) || stem
        .strip_prefix("com")
        .or_else(|| stem.strip_prefix("lpt"))
        .is_some_and(|n| n.chars().count() == 1 && "123456789¹²³".contains(n))
}

type FileId = (u32, u64);

fn index(data: &BY_HANDLE_FILE_INFORMATION) -> u64 {
    (u64::from(data.nFileIndexHigh) << 32) | u64::from(data.nFileIndexLow)
}

// A child must be the object we saw relative to its pinned parent. The root
// establishes the volume and stays open until the whole walk is finished.
fn checked_dir(path: &str, expected: Option<FileId>) -> io::Result<(fs::File, u32)> {
    let dir = open(
        path,
        FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        NO_FOLLOW,
    )?;
    let data = info(&dir)?;
    let id = (data.dwVolumeSerialNumber, index(&data));
    if data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY == 0
        || is_name_surrogate(&dir, data.dwFileAttributes)?
        || expected.is_some_and(|prior| prior != id)
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok((dir, id.0))
}

// Only a canonical relative link inside the same node_modules tree is
// rebuildable. The target must also be present in our set of regular files.
fn bin_target(path: &Path, relative: &str) -> io::Result<Option<String>> {
    let Some((bin, _)) = relative.rsplit_once('/') else {
        return Ok(None);
    };
    let Some((vendor, name)) = bin.rsplit_once('/') else {
        return Ok(None);
    };
    if !name.eq_ignore_ascii_case(".bin")
        || !vendor
            .rsplit('/')
            .next()
            .unwrap_or("")
            .eq_ignore_ascii_case("node_modules")
    {
        return Ok(None);
    }
    let raw = fs::read_link(path)?;
    let Some(raw) = raw.to_str() else {
        return Ok(None);
    };
    let link = raw.replace('\\', "/");
    let (base, tail) = link
        .strip_prefix("../")
        .map_or((bin, link.as_str()), |tail| (vendor, tail));
    if tail
        .split('/')
        .any(|p| p.is_empty() || p == "." || p == "..")
        || link.contains(':')
    {
        return Ok(None);
    }
    if tail
        .split('/')
        .any(|p| unsafe_name(p) || p.eq_ignore_ascii_case(".git"))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(Some(format!("{base}/{tail}")))
}

struct Attributes {
    flags: u32,
    links: u32,
    length: u64,
    index: u64,
    surrogate: bool,
}

// Query one name relative to the pinned directory. This supplies the link
// count as well as the length, without opening 200,000 individual handles.
// Never ask the OS to resolve a redirect. Some filesystems do not implement
// FileStatInformation, so retain the no-follow handle path as a fallback.
fn attributes(dir: &fs::File, item: &fs::DirEntry, name: &str) -> io::Result<Attributes> {
    let mut wide: Vec<_> = name.encode_utf16().collect();
    let len = u16::try_from(wide.len() * 2).map_err(|_| io::ErrorKind::InvalidInput)?;
    let leaf = UNICODE_STRING {
        Length: len,
        MaximumLength: len,
        Buffer: wide.as_mut_ptr(),
    };
    let object = OBJECT_ATTRIBUTES {
        Length: size_of::<OBJECT_ATTRIBUTES>() as u32,
        RootDirectory: dir.as_raw_handle(),
        ObjectName: &leaf,
        Attributes: OBJ_DONT_REPARSE,
        ..Default::default()
    };
    let mut stat = FILE_STAT_INFORMATION::default();
    let mut status = IO_STATUS_BLOCK::default();
    if item.metadata()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
        && unsafe {
            NtQueryInformationByName(
                &object,
                &mut status,
                (&mut stat as *mut FILE_STAT_INFORMATION).cast(),
                size_of::<FILE_STAT_INFORMATION>() as u32,
                FileStatInformation,
            )
        } == 0
        && stat.EndOfFile >= 0
        && stat.NumberOfLinks != 0
        && stat.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT == 0
    {
        return Ok(Attributes {
            flags: stat.FileAttributes,
            links: stat.NumberOfLinks,
            length: stat.EndOfFile as u64,
            index: stat.FileId as u64,
            surrogate: false,
        });
    }
    let file = open(
        item.path().to_str().unwrap_or_default(),
        FILE_READ_ATTRIBUTES,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        NO_FOLLOW,
    )?;
    let data = info(&file)?;
    Ok(Attributes {
        flags: data.dwFileAttributes,
        links: data.nNumberOfLinks,
        length: size(&data),
        index: index(&data),
        surrogate: is_name_surrogate(&file, data.dwFileAttributes)?,
    })
}

fn check_stop(deadline: Option<Instant>, cancel: Option<&AtomicBool>) -> Result<(), String> {
    if cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) {
        return Err("cancelled".into());
    }
    if deadline.is_some_and(|d| Instant::now() >= d) {
        return Err("timeout".into());
    }
    Ok(())
}

pub fn scan(
    root: &str,
    deadline: Option<Instant>,
    cancel: Option<&AtomicBool>,
) -> Result<Inventory, String> {
    check_stop(deadline, cancel)?;
    let root = root.trim_end_matches('\\');
    let base = Path::new(root);
    if !base.is_absolute()
        || base.parent().is_none()
        || root.contains('\0')
        || base.components().any(|c| matches!(c, Component::ParentDir))
        || base.ancestors().any(|p| {
            fs::symlink_metadata(p).map_or(true, |m| !m.is_dir() || m.file_type().is_symlink())
        })
    {
        return Err("invalid-root".into());
    }
    let mut result = Inventory {
        root: root.to_owned(),
        ..Default::default()
    };
    let mut pending = vec![(String::new(), 0usize, false, None)];
    // Depth-first traversal needs at most one live handle per ancestor.
    let mut parents = Vec::new();
    let (mut project, mut dependencies) = (0, 0);
    while let Some((parent, depth, vendor, expected)) = pending.pop() {
        check_stop(deadline, cancel)?;
        parents.truncate(depth);
        let folder = if parent.is_empty() {
            root.to_owned()
        } else {
            format!(r"{}\{}", root, parent.replace('/', "\\"))
        };
        let unreadable = || {
            if parent.is_empty() {
                ".".to_string()
            } else {
                parent.clone()
            }
        };
        let Ok((guard, volume)) = checked_dir(&folder, expected) else {
            result.issue(unreadable(), "unreadable");
            continue;
        };
        let Ok(entries) = fs::read_dir(&folder) else {
            result.issue(unreadable(), "unreadable");
            continue;
        };
        for item in entries {
            check_stop(deadline, cancel)?;
            let Ok(item) = item else {
                result.issue(unreadable(), "unreadable");
                break;
            };
            let Ok(name) = item.file_name().into_string() else {
                result.issue(unreadable(), "unreadable");
                break;
            };
            if name.eq_ignore_ascii_case(".git") {
                continue;
            }
            let rel = if parent.is_empty() {
                name.clone()
            } else {
                format!("{parent}/{name}")
            };
            let dep = vendor || name.eq_ignore_ascii_case("node_modules");
            let (count, max) = if dep {
                (&mut dependencies, DEPENDENCY_LIMIT)
            } else {
                (&mut project, PROJECT_LIMIT)
            };
            *count += 1;
            if *count > max {
                result.issue(rel, "limit");
                return Ok(result);
            }
            if unsafe_name(&name) {
                result.issue(rel, "unsafe-name");
                continue;
            }
            let Ok(attr) = attributes(&guard, &item, &name) else {
                result.issue(rel, "unreadable");
                continue;
            };
            if attr.surrogate {
                match bin_target(&item.path(), &rel) {
                    Ok(Some(target)) => result.links.push(Link { path: rel, target }),
                    Ok(None) => result.issue(rel, "symlink"),
                    Err(_) => {
                        result.issue(unreadable(), "unreadable");
                        break;
                    }
                }
            } else if attr.flags & FILE_ATTRIBUTE_DIRECTORY != 0 {
                if depth >= DEPTH_LIMIT {
                    result.issue(rel, "limit");
                } else {
                    result.directories.push(rel.clone());
                    pending.push((rel, depth + 1, dep, Some((volume, attr.index))));
                }
            } else if attr.flags & FILE_ATTRIBUTE_DEVICE != 0 {
                result.issue(rel, "special");
            } else if attr.links != 1 {
                result.issue(rel, "hardlink");
            } else {
                let mode = if attr.flags & FILE_ATTRIBUTE_READONLY == 0 {
                    0o100666
                } else {
                    0o100444
                };
                result.files.push(Entry {
                    path: rel,
                    size: attr.length,
                    mode,
                });
            }
        }
        parents.push(guard);
    }
    if !result.links.is_empty() {
        let regular: HashSet<_> = result.files.iter().map(|f| &f.path).collect();
        for link in &result.links {
            if !regular.contains(&link.target) {
                result.issues.push(Issue {
                    path: link.path.clone(),
                    kind: "unsafe-bin-link",
                });
            }
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_and_cancellation() {
        for name in ["aux", "LPT¹.js", "conin$.txt", "git~1", "x.", "bad:ads"] {
            assert!(unsafe_name(name));
        }
        assert!(!unsafe_name("com10.js"));
        assert_eq!(
            scan("", None, Some(&AtomicBool::new(true)))
                .err()
                .as_deref(),
            Some("cancelled")
        );
    }
}
