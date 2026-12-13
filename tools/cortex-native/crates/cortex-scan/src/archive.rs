mod asar;
mod content;
mod zip;

use crate::policy::re;
pub use content::text_reason;
use cortex_core::{check_chain, is_link, Deadline};
use serde_json::{json, Value};
use std::{
    fs::{self, File},
    io::{self, BufReader, Cursor, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

const MAX_ENTRY_BYTES: u64 = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES: u64 = 256 * 1024 * 1024;
const MAX_ENTRIES: usize = 20_000;
const MAX_DEPTH: usize = 4;

#[derive(Clone, Copy, Debug)]
struct Failure(&'static str);
const TIMEOUT: Failure = Failure("CORTEX_NATIVE_TIMEOUT");
fn check(deadline: Deadline) -> Result<()> {
    deadline.check().map_err(|_| TIMEOUT)
}
const CORRUPT: Failure = Failure("corrupt_archive");
type Result<T> = std::result::Result<T, Failure>;
impl From<io::Error> for Failure {
    fn from(_: io::Error) -> Self {
        CORRUPT
    }
}

trait Input: Read + Seek {}
impl<T: Read + Seek> Input for T {}
fn read_at(src: &mut dyn Input, offset: u64, n: u64) -> Result<Vec<u8>> {
    src.seek(SeekFrom::Start(offset))?;
    let mut b = vec![0; n as usize];
    src.read_exact(&mut b)?;
    Ok(b)
}
fn u32_at(buf: &[u8], p: usize) -> u32 {
    u32::from_le_bytes(buf[p..p + 4].try_into().unwrap())
}
fn escapes(name: &str) -> bool {
    name.starts_with(['/', '\\'])
        || re!(r"^[A-Za-z]:").is_match(name)
        || name.split(['/', '\\']).any(|s| s == "..")
}

fn check_size(n: u64) -> Result<()> {
    if n > MAX_ENTRY_BYTES {
        Err(Failure("archive_entry_too_large"))
    } else {
        Ok(())
    }
}
fn bounded(reader: impl Read) -> Result<Vec<u8>> {
    let mut buf = Vec::new();
    reader.take(MAX_ENTRY_BYTES + 1).read_to_end(&mut buf)?;
    check_size(buf.len() as u64)?;
    Ok(buf)
}
#[derive(Default)]
struct Budget {
    count: usize,
    size: u64,
}
impl Budget {
    fn count(&mut self, n: usize) -> Result<()> {
        self.count += n;
        if self.count > MAX_ENTRIES {
            return Err(Failure("archive_too_many_entries"));
        }
        Ok(())
    }
    fn reserve(&mut self, n: u64) -> Result<()> {
        check_size(n)?;
        self.size += n;
        if self.size > MAX_TOTAL_BYTES {
            return Err(Failure("archive_total_too_large"));
        }
        Ok(())
    }
}

#[derive(Default)]
struct Entry {
    name: String,
    dir: bool,
    link: bool,
    unpacked: bool,
    invalid: bool,
    path: Option<PathBuf>,
    data: Option<Vec<u8>>,
    size: Option<u64>,
    offset: Option<u64>,
    error: Option<Failure>,
}
impl Entry {
    fn new(name: String, dir: bool) -> Self {
        Self {
            name,
            dir,
            ..Self::default()
        }
    }
}
fn archive(name: &str) -> bool {
    re!(r"(?i)\.(?:asar|zip|nupkg|vsix|jar|whl|apk|ipa|crx|xpi)$").is_match(name)
}
fn text_bundle(name: &str) -> bool {
    re!(r"(?i)\.(?:map|[cm]?js|html?|css)$").is_match(name)
}
fn needs_bundle_read(name: &str) -> bool {
    text_bundle(name) || archive(name)
}
fn asar(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".asar")
}
fn unsupported(name: &str) -> bool {
    re!(r"(?i)\.(?:7z|tar|tgz|tbz2|txz|rar|gz|bz2|bzip2|xz|lzma|zst|zstd|dmg|iso|msi|deb|rpm|pkg|cab|wim|appimage)$").is_match(name)
}
struct Scanner<'a> {
    out: &'a mut Vec<Value>,
    budget: Budget,
    entries: usize,
    blocked: bool,
    deadline: Deadline,
}
impl Scanner<'_> {
    fn block(&mut self, bundle: &str, rule: Failure, entry: Option<&str>) {
        let mut v = json!({"rule":rule.0,"bundle":bundle});
        if let Some(name) = entry {
            v["entry"] = json!(name);
        }
        self.out.push(v);
        self.blocked = true;
    }
    fn walk(&mut self, root: &Path, dir: &Path, list: &mut Vec<Entry>) -> Result<()> {
        check(self.deadline)?;
        let mut items = Vec::new();
        let io_error = |path: &Path| json!({"rule":"io_read_error","bundle":root,"path":path});
        let Ok(children) = fs::read_dir(dir) else {
            self.out.push(io_error(dir));
            return Ok(());
        };
        for item in children {
            check(self.deadline)?;
            self.budget.count(1)?;
            match item {
                Ok(item) => items.push(item),
                Err(_) => self.out.push(io_error(dir)),
            }
        }
        items.sort_by_key(|e| e.file_name());
        for item in items {
            check(self.deadline)?;
            let path = item.path();
            let name = path
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            let Ok(meta) = item.metadata() else {
                self.out.push(io_error(&path));
                continue;
            };
            if is_link(&meta) {
                self.out
                    .push(json!({"rule":"symlink_in_bundle","entry":name,"bundle":root}));
                continue;
            }
            let mut e = Entry::new(name, meta.is_dir());
            if !e.dir {
                e.path = Some(path.clone());
            }
            list.push(e);
            if meta.is_dir() {
                self.walk(root, &path, list)?;
            }
        }
        Ok(())
    }
    fn directory(&mut self, path: &Path, empty_ok: bool) -> Result<()> {
        let mut list = Vec::new();
        self.walk(path, path, &mut list)?;
        self.entries(&list, &path.to_string_lossy(), 0, empty_ok)
    }

    fn unpacked(
        &mut self,
        list: &mut [Entry],
        e: &Entry,
        bundle: &str,
        siblings: &[Entry],
    ) -> Result<Option<PathBuf>> {
        let mut linked = false;
        let folder = e
            .path
            .as_ref()
            .map(|p| PathBuf::from(format!("{}.unpacked", p.display())));
        let folder = match folder {
            Some(f) => match f.symlink_metadata() {
                Ok(m) if is_link(&m) => {
                    linked = true;
                    self.out
                        .push(json!({"rule":"bundle_symlink_forbidden","bundle":f}));
                    None
                }
                Ok(_) => Some(f),
                Err(err) if err.kind() == io::ErrorKind::NotFound => None,
                Err(_) => return Err(Failure("io_read_error")),
            },
            None => None,
        };
        for item in list.iter_mut().filter(|x| x.unpacked) {
            check(self.deadline)?;
            if let Some(dir) = &folder {
                let path = dir.join(&item.name);
                if check_chain(dir, &path).is_ok() && path.is_file() {
                    let len = path.metadata()?.len();
                    if !needs_bundle_read(&item.name) {
                        item.invalid |= item.size != Some(len);
                        item.path = Some(path);
                        continue;
                    }
                    check_size(len)?;
                    if item.size != Some(len) {
                        item.invalid = true;
                        continue;
                    }
                    item.data = Some(bounded(BufReader::new(File::open(path)?))?);
                }
            } else if !linked {
                let key = format!("{}.unpacked/{}", e.name, item.name).replace('\\', "/");
                if let Some(sib) = siblings
                    .iter()
                    .find(|x| !x.dir && !x.link && x.name.replace('\\', "/") == key)
                {
                    if let Some(err) = sib.error {
                        return Err(err);
                    }
                    if let Some(data) = &sib.data {
                        if item.size != Some(data.len() as u64) {
                            item.invalid = true;
                            continue;
                        }
                        item.data = Some(data.clone());
                    }
                }
            }
            if let Some(data) = &item.data {
                item.invalid |= item.size != Some(data.len() as u64);
            } else if !linked {
                self.out.push(json!({"rule":"corrupt_asar_missing_unpacked","bundle":bundle,"entry":item.name}));
            }
        }
        Ok(folder)
    }

    fn open(&mut self, e: &Entry, bundle: &str, depth: usize, siblings: &[Entry]) -> Result<()> {
        check(self.deadline)?;
        if depth > MAX_DEPTH {
            return Err(CORRUPT);
        }
        let mut reader: Box<dyn Input + '_> = if let Some(path) = &e.path {
            Box::new(BufReader::new(File::open(path)?))
        } else {
            Box::new(Cursor::new(e.data.as_deref().ok_or(CORRUPT)?))
        };
        let (items, folder) = if asar(&e.name) {
            let mut items = asar::read(&mut *reader, &mut self.budget, self.deadline)?;
            let folder = self.unpacked(&mut items, e, bundle, siblings)?;
            (items, folder)
        } else {
            (
                zip::read(&mut *reader, &mut self.budget, self.deadline)?,
                None,
            )
        };
        self.entries(&items, bundle, depth + 1, false)?;
        if !self.blocked && depth == 0 {
            if let Some(folder) = folder {
                self.directory(&folder, true)?;
            }
        }
        Ok(())
    }

    fn entries(
        &mut self,
        list: &[Entry],
        bundle: &str,
        depth: usize,
        empty_ok: bool,
    ) -> Result<()> {
        check(self.deadline)?;
        if !empty_ok && !list.iter().any(|e| !e.dir) {
            self.out
                .push(json!({"rule":"empty_or_corrupt_bundle","bundle":bundle}));
        }
        for e in list {
            check(self.deadline)?;
            if self.blocked {
                break;
            }
            let name = &e.name;
            if !e.dir {
                self.entries += 1;
            }
            if let Some(reason) = content::entry(name)
                .or_else(|| content::decoded(name).and_then(|s| content::entry(&s)))
            {
                self.out.push(json!({"rule":"bundle_forbidden_entry","entry":name,"bundle":bundle,"reason":reason}));
            }
            if e.link {
                self.out
                    .push(json!({"rule":"symlink_in_bundle","entry":name,"bundle":bundle}));
            }
            if e.invalid {
                self.out
                    .push(json!({"rule":"corrupt_asar_entry","entry":name,"bundle":bundle}));
                continue;
            }
            if e.dir || (e.unpacked && e.path.is_none() && e.data.is_none()) {
                continue;
            }
            if unsupported(name) {
                self.block(bundle, Failure("unsupported_archive_bundle"), Some(name));
                break;
            }
            if let Some(err) = e.error {
                self.block(bundle, err, Some(name));
                break;
            }
            let mut reserved = None;
            if let Some(file) = e.path.as_ref().filter(|_| !e.unpacked && text_bundle(name)) {
                let Ok(meta) = file.metadata() else {
                    self.out
                        .push(json!({"rule":"io_read_error","bundle":bundle,"path":file}));
                    continue;
                };
                let len = meta.len();
                reserved = Some(len);
                if let Err(err) = self.budget.reserve(len) {
                    self.block(bundle, err, Some(name));
                    break;
                }
            }
            if archive(name) && (e.path.is_some() || e.data.is_some()) {
                let sub = format!("{bundle}!{name}");
                if let Err(err) = self.open(e, &sub, depth, list) {
                    check(self.deadline)?;
                    self.block(&sub, err, None);
                }
                continue;
            }
            if !text_bundle(name) {
                continue;
            }
            let raw;
            let bytes = if let Some(file) = &e.path {
                let Ok(handle) = File::open(file) else {
                    self.out
                        .push(json!({"rule":"io_read_error","bundle":bundle,"path":file}));
                    continue;
                };
                raw = bounded(BufReader::new(handle))?;
                if reserved.is_some_and(|len| len != raw.len() as u64) {
                    return Err(CORRUPT);
                }
                &raw
            } else if let Some(data) = &e.data {
                data
            } else {
                continue;
            };
            if let Some(reason) = text_reason(&String::from_utf8_lossy(bytes), name, 0) {
                self.out.push(json!({"rule":"bundle_forbidden_content","bundle":bundle,"entry":name,"reason":reason}));
            }
        }
        check(self.deadline)
    }
}

pub fn scan(
    paths: &[Value],
    out: &mut Vec<Value>,
    deadline: Deadline,
) -> std::result::Result<usize, String> {
    let mut total = 0;
    for raw in paths {
        deadline.check()?;
        let Some(name) = raw.as_str().filter(|s| !s.trim().is_empty()) else {
            out.push(json!({"rule":"invalid_bundle_arg","bundle":raw}));
            continue;
        };
        let path = std::path::absolute(name).map_err(|e| e.to_string())?;
        let bundle = path.to_string_lossy();
        let Ok(meta) = path.symlink_metadata() else {
            out.push(json!({"rule":"bundle_missing","bundle":bundle}));
            continue;
        };
        if is_link(&meta) {
            out.push(json!({"rule":"bundle_symlink_forbidden","bundle":bundle}));
            continue;
        }
        let mut scanner = Scanner {
            out,
            budget: Budget::default(),
            entries: 0,
            blocked: false,
            deadline,
        };
        let outcome = if meta.is_dir() {
            scanner.directory(&path, false)
        } else {
            let mut e = Entry::new(
                path.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                false,
            );
            e.path = Some(path.clone());
            if archive(&e.name) {
                scanner.open(&e, &bundle, 0, &[])
            } else {
                scanner
                    .budget
                    .count(1)
                    .and_then(|_| scanner.entries(&[e], &bundle, 9, false))
            }
        };
        deadline.check()?;
        if let Err(err) = outcome {
            scanner.block(&bundle, err, None);
        }
        total += scanner.entries;
    }
    deadline.check()?;
    Ok(total)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expired_deadline_aborts_walk_entries_and_empty_scan() {
        let deadline = Deadline::new(std::time::Instant::now(), 0);
        let mut out = Vec::new();
        let mut s = Scanner {
            out: &mut out,
            budget: Budget::default(),
            entries: 0,
            blocked: false,
            deadline,
        };
        assert_eq!(s.entries(&[], "", 0, true).unwrap_err().0, TIMEOUT.0);
        assert_eq!(
            s.directory(Path::new("not-read"), false).unwrap_err().0,
            TIMEOUT.0
        );
        assert_eq!(scan(&[], &mut out, deadline).unwrap_err(), TIMEOUT.0);
        assert!(out.is_empty());
    }

    #[test]
    fn budget_accepts_limits_and_rejects_the_first_byte_or_entry_over() {
        let mut budget = Budget::default();
        budget.count(MAX_ENTRIES).unwrap();
        assert_eq!(budget.count(1).unwrap_err().0, "archive_too_many_entries");
        for _ in 0..MAX_TOTAL_BYTES / MAX_ENTRY_BYTES {
            budget.reserve(MAX_ENTRY_BYTES).unwrap();
        }
        assert_eq!(budget.reserve(1).unwrap_err().0, "archive_total_too_large");
        assert_eq!(
            bounded(io::repeat(0)).unwrap_err().0,
            "archive_entry_too_large"
        );
    }
}
