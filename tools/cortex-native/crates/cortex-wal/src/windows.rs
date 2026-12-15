use super::*;
use std::{
    mem::{offset_of, size_of},
    os::windows::{
        ffi::OsStrExt,
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    ptr::{null, null_mut},
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::{
        CloseHandle, GetLastError, ERROR_ACCESS_DENIED, GENERIC_READ, INVALID_HANDLE_VALUE,
        WAIT_OBJECT_0,
    },
    Storage::FileSystem::*,
    System::Threading::{
        GetProcessTimes, OpenProcess, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_SYNCHRONIZE,
    },
};

#[path = "dacl.rs"]
mod dacl;
pub use dacl::{protect, Acl};

fn wide(p: &Path) -> Vec<u16> {
    p.as_os_str().encode_wide().chain([0]).collect()
}

fn check(ok: i32) -> io::Result<()> {
    if ok == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

pub fn alive(pid: u32, at: Option<u64>) -> bool {
    use windows_sys::Win32::Foundation::FILETIME;
    unsafe {
        let h = OpenProcess(
            PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION,
            0,
            pid,
        );
        if h.is_null() {
            return GetLastError() == ERROR_ACCESS_DENIED;
        }
        // An exited process can still be opened until its last observer
        // drops the handle. The process object is already signalled then.
        let running = WaitForSingleObject(h, 0) != WAIT_OBJECT_0;
        let mut start = FILETIME::default();
        let reused = at.is_some_and(|ms| {
            if GetProcessTimes(
                h,
                &mut start,
                &mut FILETIME::default(),
                &mut FILETIME::default(),
                &mut FILETIME::default(),
            ) == 0
            {
                return false;
            }
            let ticks = (u64::from(start.dwHighDateTime) << 32) | u64::from(start.dwLowDateTime);
            (ticks / 10_000).saturating_sub(11_644_473_600_000) > ms
        });
        CloseHandle(h);
        running && !reused
    }
}

fn info(file: &File) -> io::Result<BY_HANDLE_FILE_INFORMATION> {
    let mut i = BY_HANDLE_FILE_INFORMATION::default();
    unsafe {
        check(GetFileInformationByHandle(file.as_raw_handle(), &mut i))?;
    }
    if i.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(io::Error::other("isolate_reparse_point"));
    }
    Ok(i)
}

fn open(
    path: &Path,
    access: u32,
    share: u32,
    allow_dir: bool,
) -> io::Result<(File, BY_HANDLE_FILE_INFORMATION)> {
    let name = wide(path);
    let flags = FILE_FLAG_OPEN_REPARSE_POINT
        | if allow_dir {
            FILE_FLAG_BACKUP_SEMANTICS
        } else {
            0
        };
    for attempt in 0..=5 {
        let h = unsafe {
            CreateFileW(
                name.as_ptr(),
                access,
                share,
                null(),
                OPEN_EXISTING,
                flags,
                null_mut(),
            )
        };
        if h != INVALID_HANDLE_VALUE {
            // Ownership transfers to File even on the reparse rejection path.
            let f = unsafe { File::from_raw_handle(h) };
            let meta = info(&f)?;
            return Ok((f, meta));
        }
        let e = io::Error::last_os_error();
        if !matches!(e.raw_os_error(), Some(32 | 33)) {
            return Err(e);
        }
        if attempt < 5 {
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    Err(io::Error::other("isolate_sharing"))
}

pub fn read(path: &Path) -> io::Result<File> {
    open(
        path,
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_DELETE,
        false,
    )
    .map(|(f, _)| f)
}

pub fn read_single(path: &Path) -> io::Result<File> {
    let file = read(path)?;
    if info(&file)?.nNumberOfLinks != 1 {
        return Err(io::Error::other("hardlink"));
    }
    Ok(file)
}

pub fn append(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .write(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .share_mode(FILE_SHARE_READ)
        .open(path)?;
    if info(&file)?.nNumberOfLinks != 1 {
        return Err(io::Error::other("invalid_journal"));
    }
    // FILE_WRITE_DATA is needed to truncate a torn last record.
    std::io::Seek::seek(&mut &file, std::io::SeekFrom::End(0))?;
    Ok(file)
}

fn identity(i: &BY_HANDLE_FILE_INFORMATION) -> String {
    let index = (u64::from(i.nFileIndexHigh) << 32) | u64::from(i.nFileIndexLow);
    format!("{}:{index}", i.dwVolumeSerialNumber)
}

pub fn file_id(file: &File) -> io::Result<String> {
    Ok(identity(&info(file)?))
}

pub fn id(path: &Path) -> io::Result<String> {
    let (_, meta) = open(
        path,
        FILE_READ_ATTRIBUTES,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        true,
    )?;
    Ok(identity(&meta))
}

pub fn signature(file: &File) -> io::Result<String> {
    let i = info(file)?;
    Ok(format!(
        "{}:{}:{}:{}",
        identity(&i),
        i.nNumberOfLinks,
        i.ftLastWriteTime.dwHighDateTime,
        i.ftLastWriteTime.dwLowDateTime
    ))
}

pub fn staged_signature(file: &File) -> io::Result<String> {
    let i = info(file)?;
    let mut basic = FILE_BASIC_INFO::default();
    unsafe {
        check(GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileBasicInfo,
            (&mut basic as *mut FILE_BASIC_INFO).cast(),
            size_of::<FILE_BASIC_INFO>() as u32,
        ))?;
    }
    Ok(format!(
        "{}:{}:{}:{}:{}:{}",
        identity(&i),
        i.nNumberOfLinks,
        basic.LastWriteTime,
        basic.ChangeTime,
        i.nFileSizeHigh,
        i.nFileSizeLow
    ))
}

pub fn stage_mode(file: &File, src: &File, mode: Option<u32>) -> io::Result<u32> {
    let mut p = src.metadata()?.permissions();
    if let Some(mode) = mode {
        p.set_readonly(mode & 0o200 == 0);
    }
    file.set_permissions(p)?;
    Ok(0)
}

pub fn sync_dir(_: &Path) -> io::Result<()> {
    // Win32 cannot FlushFileBuffers on a directory. Journal writes use
    // FlushFileBuffers, and administrative moves request write-through.
    Ok(())
}

pub fn move_new(src: &Path, dest: &Path) -> io::Result<()> {
    unsafe {
        check(MoveFileExW(
            wide(src).as_ptr(),
            wide(dest).as_ptr(),
            MOVEFILE_WRITE_THROUGH,
        ))
    }
}

// Cleanup never replaces another directory and is not a recovery move.
pub fn move_cleanup(src: &Path, dest: &Path) -> io::Result<()> {
    unsafe { check(MoveFileExW(wide(src).as_ptr(), wide(dest).as_ptr(), 0)) }
}

// Remove only this link, even when the imported file is read-only.
pub fn unlink(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() == io::ErrorKind::PermissionDenied => {
            let (f, _) = open(
                path,
                DELETE,
                FILE_SHARE_READ | FILE_SHARE_DELETE | FILE_SHARE_WRITE,
                false,
            )?;
            let flags = FILE_DISPOSITION_FLAG_DELETE
                | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS
                | FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE;
            unsafe {
                check(SetFileInformationByHandle(
                    f.as_raw_handle(),
                    FileDispositionInfoEx,
                    (&flags as *const u32).cast(),
                    size_of::<u32>() as u32,
                ))
            }
        }
        result => result,
    }
}

pub fn replace_backup(copy: &Path, original: &Path) -> io::Result<()> {
    if original.metadata()?.permissions().readonly() {
        unlink(original)?;
        return move_new(copy, original);
    }
    unsafe {
        check(MoveFileExW(
            wide(copy).as_ptr(),
            wide(original).as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        ))
    }
}

// FILE_SHARE_READ excludes both writers and path replacement. A path rename
// would have to release that protection, so rename the verified handle itself.
fn rename_handle(f: &File, dest: &Path) -> io::Result<()> {
    let name = wide(dest);
    let size = offset_of!(FILE_RENAME_INFO, FileName) + name.len() * 2;
    let mut storage = vec![0usize; size.div_ceil(size_of::<usize>())];
    let p = storage.as_mut_ptr().cast::<FILE_RENAME_INFO>();
    // The buffer is pointer-aligned, zeroed (ReplaceIfExists=false) and
    // includes space for the variable-length UTF-16 name and trailing NUL.
    unsafe {
        (*p).FileNameLength = ((name.len() - 1) * 2) as u32;
        std::ptr::copy_nonoverlapping(
            name.as_ptr(),
            std::ptr::addr_of_mut!((*p).FileName).cast(),
            name.len(),
        );
        check(SetFileInformationByHandle(
            f.as_raw_handle(),
            FileRenameInfo,
            p.cast(),
            size as u32,
        ))
    }
}

fn inherited_acl(m: &Entry) -> io::Result<Acl> {
    let probe = tempfile::Builder::new()
        .prefix(".synk-wal-dacl-")
        .tempfile_in(m.target.parent().unwrap())?;
    Acl::handle(probe.as_file())
}

pub fn prepare_create(m: &Entry) -> io::Result<Acl> {
    let acl = inherited_acl(m)?;
    acl.preapply(m, None)?;
    Ok(acl)
}

pub fn isolate(
    src: &Path,
    dest: &Path,
    expected_hash: Option<&str>,
    expected_id: Option<&str>,
    replacement: Option<&Entry>,
) -> io::Result<Isolated> {
    let (f, meta) = open(src, GENERIC_READ | DELETE, FILE_SHARE_READ, false)?;
    let id = identity(&meta);
    if expected_id.is_some_and(|value| value != id) {
        return Err(io::Error::other("isolate_file_id_mismatch"));
    }
    let digest = sha256_reader(&f)?;
    if expected_hash.is_some_and(|value| !value.eq_ignore_ascii_case(&digest)) {
        return Err(io::Error::other("isolate_hash_mismatch"));
    }
    let acl = if let Some(m) = replacement {
        let acl = Acl::handle(&f)?;
        acl.preapply(m, Some(f.metadata()?.permissions()))?;
        Some(acl)
    } else {
        None
    };
    rename_handle(&f, dest)?;
    Ok(Isolated {
        id,
        digest,
        acl,
        signature: signature(&f)?,
    })
}
