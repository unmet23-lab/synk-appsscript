//! The process owns the handles. A token never exposes a pointer, a CRT
//! descriptor or a reusable kernel handle. Only table lookups hold the global
//! mutex. All file I/O runs on the calling addon's dedicated worker.
use crate::file_handle::{final_path, info, open, plain, size};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::{self, Read, Seek, Write},
    mem::size_of,
    os::windows::{
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::Path,
    ptr,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, LazyLock, Mutex,
    },
    time::Instant,
};
use windows_sys::{
    Wdk::{
        Foundation::OBJECT_ATTRIBUTES,
        Storage::FileSystem::{
            NtCreateFile, FILE_CREATE, FILE_NON_DIRECTORY_FILE, FILE_OPEN_REPARSE_POINT,
            FILE_SYNCHRONOUS_IO_NONALERT,
        },
    },
    Win32::{
        Foundation::{GENERIC_READ, GENERIC_WRITE, OBJ_CASE_INSENSITIVE, UNICODE_STRING},
        Storage::FileSystem::*,
        System::IO::IO_STATUS_BLOCK,
    },
};

type Params = Map<String, Value>;
type Reply = Result<Value, &'static str>;

enum Held {
    Parent(File, bool),
    Export(File),
    Setup {
        file: File,
        process: Option<Arc<OwnedHandle>>,
    },
}
impl Held {
    fn file(&self) -> &File {
        match self {
            Self::Parent(f, _) | Self::Export(f) | Self::Setup { file: f, .. } => f,
        }
    }
}

type Table = HashMap<u64, Arc<Mutex<Held>>>;
static HANDLES: LazyLock<Mutex<Table>> = LazyLock::new(Default::default);
static NEXT: AtomicU64 = AtomicU64::new(1);
const CHUNK: usize = 256 * 1024;

fn keep(held: Held) -> String {
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    HANDLES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id, Arc::new(Mutex::new(held)));
    id.to_string()
}

fn code(error: io::Error) -> &'static str {
    match error.raw_os_error() {
        Some(2 | 3) => "ENOENT",
        Some(5) => "EACCES",
        Some(32 | 33) => "EBUSY",
        Some(80 | 183) => "EEXIST",
        Some(19) => "EROFS",
        Some(112 | 39) => "ENOSPC",
        Some(267) => "ENOTDIR",
        _ => "EIO",
    }
}
fn nt_code(status: u32) -> &'static str {
    match status {
        0xc0000035 => "EEXIST",
        0xc0000022 => "EACCES",
        0xc00000a2 => "EROFS",
        0xc000007f => "ENOSPC",
        0xc0000034 | 0xc000003a => "ENOENT",
        0xc0000043 => "EBUSY",
        0xc00000ba => "EISDIR",
        _ => "EIO",
    }
}
fn text<'a>(params: &'a Params, key: &str) -> Result<&'a str, &'static str> {
    params.get(key).and_then(Value::as_str).ok_or("EINVAL")
}

fn stat(file: &File) -> Reply {
    let data = info(file).map_err(code)?;
    let inode = (u64::from(data.nFileIndexHigh) << 32) | u64::from(data.nFileIndexLow);
    Ok(
        json!({"ok":true, "dev":data.dwVolumeSerialNumber.to_string(), "ino":inode.to_string(),
        "size":size(&data).to_string(), "links":data.nNumberOfLinks}),
    )
}

/// A caller that ran out of time, or was disposed, has already taken its token
/// out of the table. Work still running for it must end at the next chunk, so
/// the unfinished file is free again as soon as the caller reports the failure.
fn released(token: u64) -> bool {
    !HANDLES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains_key(&token)
}

// io::copy cannot be interrupted, so a slow drive kept the file locked and growing.
fn copy(source: &mut File, target: &mut File, stopped: impl Fn() -> bool) -> io::Result<bool> {
    let mut buf = vec![0; CHUNK];
    loop {
        let n = source.read(&mut buf)?;
        if stopped() {
            return Ok(false);
        }
        if n == 0 {
            return Ok(true);
        }
        target.write_all(&buf[..n])?;
    }
}

fn hash(file: &mut File, stopped: impl Fn() -> bool) -> Reply {
    file.rewind().map_err(code)?;
    let mut sha = Sha256::new();
    let mut buf = [0; 65536];
    let mut total = 0u64;
    loop {
        if stopped() {
            return Err("EBADF");
        }
        let n = file.read(&mut buf).map_err(code)?;
        if n == 0 {
            break;
        }
        sha.update(&buf[..n]);
        total += n as u64;
    }
    Ok(json!({"ok":true,"size":total.to_string(),"sha256":format!("{:x}", sha.finalize())}))
}

// Recognize name surrogates (including junctions), without rejecting ordinary
// cloud placeholders. An unreadable ancestor is never trusted.
fn linked(path: &str) -> bool {
    Path::new(path)
        .ancestors()
        .take_while(|p| p.parent().is_some())
        .any(|p| fs::symlink_metadata(p).map_or(true, |m| m.file_type().is_symlink()))
}

fn acquire(params: &Params, cancel: Option<&AtomicBool>) -> Reply {
    let path = plain(text(params, "path")?);
    let (held, mut out) = match text(params, "kind")? {
        "parent" => {
            let file = open(
                &path,
                FILE_LIST_DIRECTORY | SYNCHRONIZE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            )
            .map_err(code)?;
            if info(&file).map_err(code)?.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY == 0 {
                return Err("ENOTDIR");
            }
            let actual = plain(&final_path(&file).map_err(code)?);
            let reparse = linked(&path) || linked(&actual);
            let mut out = stat(&file)?;
            out["finalPath"] = json!(actual);
            out["reparse"] = json!(reparse);
            (Held::Parent(file, reparse), out)
        }
        "setup" => {
            let mut file = open(
                &path,
                GENERIC_READ,
                FILE_SHARE_READ,
                FILE_FLAG_SEQUENTIAL_SCAN,
            )
            .map_err(code)?;
            let mut out = hash(&mut file, || {
                cancel.is_some_and(|flag| flag.load(Ordering::Acquire))
            })?;
            out["finalPath"] = json!(final_path(&file).map_err(code)?);
            (
                Held::Setup {
                    file,
                    process: None,
                },
                out,
            )
        }
        _ => return Err("EINVAL"),
    };
    out["token"] = json!(keep(held));
    Ok(out)
}

// Preserve FILE_CREATE relative to the already checked directory. Resolving a
// joined pathname a second time would lose the parent identity guarantee.
fn create(parent: &File, leaf: &str) -> Reply {
    let mut wide: Vec<_> = leaf.encode_utf16().collect();
    if wide.is_empty()
        || wide.len() > 255
        || leaf.ends_with(['.', ' '])
        || leaf.chars().any(|c| c < ' ' || "\\/:*?\"<>|".contains(c))
    {
        return Err("EINVAL");
    }
    let len = (wide.len() * 2) as u16;
    wide.push(0);
    let name = UNICODE_STRING {
        Length: len,
        MaximumLength: len + 2,
        Buffer: wide.as_mut_ptr(),
    };
    let attrs = OBJECT_ATTRIBUTES {
        Length: size_of::<OBJECT_ATTRIBUTES>() as u32,
        RootDirectory: parent.as_raw_handle(),
        ObjectName: &name,
        Attributes: OBJ_CASE_INSENSITIVE,
        ..Default::default()
    };
    let mut raw = ptr::null_mut();
    let mut io = IO_STATUS_BLOCK::default();
    let status = unsafe {
        NtCreateFile(
            &mut raw,
            GENERIC_READ | GENERIC_WRITE | SYNCHRONIZE,
            &attrs,
            &mut io,
            ptr::null(),
            FILE_ATTRIBUTE_NORMAL,
            FILE_SHARE_READ,
            FILE_CREATE,
            FILE_NON_DIRECTORY_FILE | FILE_OPEN_REPARSE_POINT | FILE_SYNCHRONOUS_IO_NONALERT,
            ptr::null(),
            0,
        )
    };
    if status != 0 {
        return Ok(
            json!({"ok":false, "code":nt_code(status as u32), "status":format!("0x{status:08X}")}),
        );
    }
    let file = unsafe { File::from_raw_handle(raw) };
    Ok(json!({"ok":true,"token":keep(Held::Export(file))}))
}

fn token_id(params: &Params) -> Result<u64, &'static str> {
    text(params, "token")?.parse().map_err(|_| "EBADF")
}

fn lookup(token: u64) -> Result<Arc<Mutex<Held>>, &'static str> {
    HANDLES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&token)
        .cloned()
        .ok_or("EBADF")
}

pub fn setup_start(params: &Params) -> Result<Value, String> {
    let entry = lookup(token_id(params)?)?;
    let mut held = entry.lock().map_err(|_| "EIO")?;
    let Held::Setup { file, process } = &mut *held else {
        return Err("EBADF".into());
    };
    if process.is_some() {
        return Err("EBADF".into());
    }
    let actual = final_path(file).map_err(code)?;
    let path = plain(&actual);
    if actual != text(params, "path")? || linked(&path) {
        return Err("ELOOP".into());
    }
    let quiet = params.get("quiet") != Some(&Value::Bool(false));
    let Some(child) = crate::setup::start(&path, quiet)? else {
        return Ok(json!({"ok":true,"outcome":"declined"}));
    };
    *process = Some(Arc::new(child));
    Ok(json!({"ok":true,"outcome":"started"}))
}

pub fn setup_wait(
    params: &Params,
    deadline: Option<Instant>,
    cancel: Option<&AtomicBool>,
) -> Result<Value, String> {
    let token = token_id(params)?;
    // Retain just the process handle. Release must be able to close the file
    // and remove its token even while the installer is still running.
    let child = {
        let entry = lookup(token)?;
        let held = entry.lock().map_err(|_| "EIO")?;
        match &*held {
            Held::Setup {
                process: Some(child),
                ..
            } => Arc::clone(child),
            _ => return Err("EBADF".into()),
        }
    };
    let status = crate::setup::wait(&child, deadline, || {
        cancel.is_some_and(|flag| flag.load(Ordering::Acquire)) || released(token)
    })?;
    Ok(json!({"ok":true,"outcome":"exited","code":status}))
}

fn execute(cmd: &str, params: &Params, cancel: Option<&AtomicBool>) -> Reply {
    if cmd == "winlock_acquire" && text(params, "kind")? != "create" {
        return acquire(params, cancel);
    }
    let token = token_id(params)?;
    if cmd == "winlock_release" {
        let removed = HANDLES
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&token);
        drop(removed);
        return Ok(json!({"ok":true}));
    }
    let entry = lookup(token)?;
    let mut held = entry.lock().map_err(|_| "EIO")?;
    match (cmd, &mut *held) {
        ("winlock_acquire", Held::Parent(parent, false)) => create(parent, text(params, "leaf")?),
        ("winlock_acquire", Held::Parent(_, true)) => Err("ELOOP"),
        ("winlock_stat", entry) => stat(entry.file()),
        ("winlock_read", Held::Export(file)) => hash(file, || released(token)),
        ("winlock_write", Held::Export(file)) => {
            if let Some(src) = params.get("path").and_then(Value::as_str) {
                let mut source = OpenOptions::new()
                    .read(true)
                    .share_mode(FILE_SHARE_READ)
                    .open(src)
                    .map_err(code)?;
                if !copy(&mut source, file, || released(token)).map_err(code)? {
                    return Err("EBADF");
                }
            } else {
                let data = STANDARD
                    .decode(text(params, "bytes")?)
                    .map_err(|_| "EINVAL")?;
                file.write_all(&data).map_err(code)?;
            }
            if params.get("more") != Some(&Value::Bool(true)) {
                file.sync_all().map_err(code)?;
            }
            Ok(json!({"ok":true}))
        }
        _ => Err("EBADF"),
    }
}

pub fn dispatch(cmd: &str, params: &Params, cancel: Option<&AtomicBool>) -> Value {
    execute(cmd, params, cancel).unwrap_or_else(|code| json!({"ok":false,"code":code}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    #[test]
    fn copy_and_hash_finish_or_stop_between_chunks() {
        // create_dir refuses a folder that already exists, so only our own is removed below.
        let now = std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("synk-winlock-{}-{now}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let (from, to) = (dir.join("from.bin"), dir.join("to.bin"));
        let data: Vec<u8> = (0..CHUNK * 3 + 17).map(|i| (i % 251) as u8).collect();
        fs::write(&from, &data).unwrap();
        let run = |stopped: &dyn Fn() -> bool| {
            let mut source = File::open(&from).unwrap();
            let mut target = OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .truncate(true)
                .open(&to)
                .unwrap();
            let finished = copy(&mut source, &mut target, stopped).unwrap();
            (finished, target)
        };
        let (finished, mut target) = run(&|| false);
        assert!(finished);
        assert_eq!(fs::read(&to).unwrap(), data);
        let whole = hash(&mut target, || false).unwrap();
        assert_eq!(whole["size"], data.len().to_string());
        assert_eq!(whole["sha256"], format!("{:x}", Sha256::digest(&data)));
        assert_eq!(hash(&mut target, || true), Err("EBADF"));
        drop(target);
        // Give up after the second read: one chunk was written, the rest never is.
        let reads = Cell::new(0);
        let (finished, target) = run(&|| reads.replace(reads.get() + 1) == 1);
        assert!(!finished);
        assert_eq!(target.metadata().unwrap().len(), CHUNK as u64);
        drop(target);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_released_token_is_reported_at_once() {
        let file = File::open(std::env::current_exe().unwrap()).unwrap();
        let token: u64 = keep(Held::Export(file)).parse().unwrap();
        assert!(!released(token));
        let params = json!({"token": token.to_string()});
        assert_eq!(
            dispatch("winlock_release", params.as_object().unwrap(), None)["ok"],
            true
        );
        assert!(released(token));
    }

    #[test]
    fn a_cancelled_setup_check_ends_without_holding_the_file() {
        let params = json!({"kind": "setup", "path": std::env::current_exe().unwrap()});
        let acquire = |flag: bool| {
            let cancel = AtomicBool::new(flag);
            dispatch(
                "winlock_acquire",
                params.as_object().unwrap(),
                Some(&cancel),
            )
        };
        assert_eq!(acquire(true), json!({"ok": false, "code": "EBADF"}));
        let held = acquire(false);
        assert_eq!(held["ok"], true);
        let token = json!({"token": held["token"]});
        dispatch("winlock_release", token.as_object().unwrap(), None);
    }
}
