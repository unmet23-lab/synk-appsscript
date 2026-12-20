use super::*;
use std::{
    io::Seek,
    os::unix::{
        fs::{MetadataExt, OpenOptionsExt, PermissionsExt},
        io::AsRawFd,
    },
};

pub fn alive(pid: u32, at: Option<u64>) -> bool {
    #[cfg(target_os = "linux")]
    if let Some(ms) = at {
        // procfs inode creation follows process creation. Allow for lazy
        // inode allocation by using the actual kernel start ticks instead.
        let start = fs::read_to_string(format!("/proc/{pid}/stat"))
            .ok()
            .and_then(|s| {
                s.rsplit_once(") ")?
                    .1
                    .split_whitespace()
                    .nth(19)?
                    .parse::<u64>()
                    .ok()
            });
        let boot = fs::read_to_string("/proc/stat").ok().and_then(|s| {
            s.lines()
                .find_map(|l| l.strip_prefix("btime ")?.parse::<u64>().ok())
        });
        let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
        if let (Some(ticks), Some(epoch), Ok(rate)) = (start, boot, u64::try_from(hz)) {
            if rate != 0 && epoch * 1000 + ticks * 1000 / rate > ms {
                return false;
            }
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = at;
    (1..=i32::MAX as u32).contains(&pid)
        && (unsafe { libc::kill(pid as i32, 0) } == 0
            || io::Error::last_os_error().raw_os_error() == Some(libc::EPERM))
}

pub fn read(path: &Path) -> io::Result<File> {
    let f = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)?;
    if !f.metadata()?.is_file() {
        return Err(io::Error::other("isolate_replaced"));
    }
    Ok(f)
}

pub fn read_single(path: &Path) -> io::Result<File> {
    let file = read(path)?;
    if file.metadata()?.nlink() != 1 {
        return Err(io::Error::other("hardlink"));
    }
    Ok(file)
}

pub fn append(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .append(true)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)?;
    if file.metadata()?.nlink() != 1 {
        return Err(io::Error::other("invalid_journal"));
    }
    Ok(file)
}

fn identity(st: &fs::Metadata) -> String {
    format!("{}:{}", st.dev(), st.ino())
}
pub fn file_id(f: &File) -> io::Result<String> {
    Ok(identity(&f.metadata()?))
}
pub fn id(path: &Path) -> io::Result<String> {
    let st = path.symlink_metadata()?;
    if st.is_symlink() {
        return Err(io::Error::other("isolate_replaced"));
    }
    Ok(identity(&st))
}

pub use signature as staged_signature;
pub fn signature(file: &File) -> io::Result<String> {
    let st = file.metadata()?;
    Ok(format!(
        "{}:{}:{}:{}:{}:{}:{}",
        identity(&st),
        st.nlink(),
        st.ctime(),
        st.ctime_nsec(),
        st.mtime(),
        st.mtime_nsec(),
        st.size()
    ))
}

pub fn protect(dir: &Path) -> io::Result<()> {
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
}
pub fn move_cleanup(src: &Path, dest: &Path) -> io::Result<()> {
    move_new(src, dest)
}

pub fn sync_dir(dir: &Path) -> io::Result<()> {
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
        .open(dir)?
        .sync_all()
}
pub fn unlink(path: &Path) -> io::Result<()> {
    fs::remove_file(path)
}
pub fn replace_backup(copy: &Path, original: &Path) -> io::Result<()> {
    fs::rename(copy, original)
}

#[cfg(target_os = "linux")]
pub fn move_new(src: &Path, dest: &Path) -> io::Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    // Use the Linux ABI from <linux/fs.h> without requiring a libc renameat2 wrapper.
    const RENAME_NOREPLACE: libc::c_uint = 1;

    let from = CString::new(src.as_os_str().as_bytes())?;
    let to = CString::new(dest.as_os_str().as_bytes())?;
    let rc = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            libc::AT_FDCWD as libc::c_long,
            from.as_ptr(),
            libc::AT_FDCWD as libc::c_long,
            to.as_ptr(),
            RENAME_NOREPLACE as libc::c_long,
        )
    };
    if rc != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(target_os = "linux"))]
pub fn move_new(src: &Path, dest: &Path) -> io::Result<()> {
    if dest.try_exists()? {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    fs::rename(src, dest)
}

pub fn stage_mode(file: &File, src: &File, mode: Option<u32>) -> io::Result<u32> {
    let mode = mode.unwrap_or(src.metadata()?.mode()) & 0o777;
    file.set_permissions(fs::Permissions::from_mode(mode))?;
    Ok(mode & 0o111)
}

pub struct Acl {
    pub protected: bool,
}
impl Acl {
    pub fn finish(&self, m: &Entry) -> io::Result<()> {
        if Some(id(&m.target)?) != m.staged_new_file_id {
            return Err(io::Error::other("staging_changed"));
        }
        Ok(())
    }
}
pub fn prepare_create(_: &Entry) -> io::Result<Acl> {
    Ok(Acl { protected: true })
}

// Copy the complete Linux access ACL (including named users and groups).
// A plain mode on the original also clears any default ACL inherited in WAL.
#[cfg(target_os = "linux")]
fn copy_acl(src: &File, dest: &File) -> io::Result<()> {
    let key = c"system.posix_acl_access".as_ptr();
    let mut data = vec![0u8; 65536];
    let count =
        unsafe { libc::fgetxattr(src.as_raw_fd(), key, data.as_mut_ptr().cast(), data.len()) };
    if count < 0 {
        let e = io::Error::last_os_error();
        if !matches!(e.raw_os_error(), Some(libc::ENODATA | libc::ENOTSUP)) {
            return Err(e);
        }
        if unsafe { libc::fremovexattr(dest.as_raw_fd(), key) } != 0 {
            let e = io::Error::last_os_error();
            if !matches!(e.raw_os_error(), Some(libc::ENODATA | libc::ENOTSUP)) {
                return Err(e);
            }
        }
    } else if unsafe {
        libc::fsetxattr(
            dest.as_raw_fd(),
            key,
            data.as_ptr().cast(),
            count as usize,
            0,
        )
    } != 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn inherit(src: &File, m: &Entry) -> io::Result<Acl> {
    let dest = read(m.staged_new_path.as_ref().unwrap())?;
    if Some(file_id(&dest)?) != m.staged_new_file_id {
        return Err(io::Error::other("staging_changed"));
    }
    let st = src.metadata()?;
    let ds = dest.metadata()?;
    if (ds.uid(), ds.gid()) != (st.uid(), st.gid())
        && unsafe { libc::fchown(dest.as_raw_fd(), st.uid(), st.gid()) } != 0
    {
        return Err(io::Error::last_os_error());
    }
    #[cfg(target_os = "linux")]
    copy_acl(src, &dest)?;
    let mode = (st.mode() & 0o7666) | (m.exec_bits & 0o111);
    dest.set_permissions(fs::Permissions::from_mode(mode))?;
    if dest.metadata()?.mode() & 0o7777 != mode {
        return Err(io::Error::other("mode_mismatch"));
    }
    dest.sync_all()?;
    Ok(Acl { protected: true })
}

pub fn isolate(
    src: &Path,
    dest: &Path,
    expected_hash: Option<&str>,
    expected_id: Option<&str>,
    replacement: Option<&Entry>,
) -> io::Result<Isolated> {
    let mut f = read(src)?;
    let original = file_id(&f)?;
    if expected_id.is_some_and(|v| v != original) {
        return Err(io::Error::other("isolate_file_id_mismatch"));
    }
    let digest = sha256_reader(&f)?;
    if expected_hash.is_some_and(|v| !v.eq_ignore_ascii_case(&digest)) {
        return Err(io::Error::other("isolate_hash_mismatch"));
    }
    let acl = replacement.map(|m| inherit(&f, m)).transpose()?;
    if id(src)? != original {
        return Err(io::Error::other("isolate_replaced"));
    }
    move_new(src, dest)?;
    f.rewind()?;
    if id(dest)? != original || sha256_reader(&f)? != digest {
        if fs::hard_link(dest, src).is_ok() {
            fs::remove_file(dest)?;
        }
        return Err(io::Error::other("isolate_replaced"));
    }
    sync_dir(src.parent().unwrap())?;
    sync_dir(dest.parent().unwrap())?;
    Ok(Isolated {
        id: original,
        signature: signature(&f)?,
        digest,
        acl,
    })
}
