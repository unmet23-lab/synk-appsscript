//! Replace (never merge) the DACL before any private data is written.
use crate::{
    file_handle::{info, is_name_surrogate, open},
    win_util::OwnedHandle,
};
use std::{
    mem::size_of,
    os::windows::io::AsRawHandle,
    path::{Component, Path, Prefix},
    ptr,
};
use windows_sys::Win32::{
    Foundation::{ERROR_SUCCESS, GENERIC_ALL},
    Security::{
        AddAccessAllowedAceEx,
        Authorization::{SetSecurityInfo, SE_FILE_OBJECT},
        GetLengthSid, GetTokenInformation, InitializeAcl, TokenUser, ACCESS_ALLOWED_ACE, ACL,
        ACL_REVISION, CONTAINER_INHERIT_ACE, DACL_SECURITY_INFORMATION, OBJECT_INHERIT_ACE,
        PROTECTED_DACL_SECURITY_INFORMATION, TOKEN_QUERY, TOKEN_USER,
    },
    Storage::FileSystem::*,
    System::Threading::{GetCurrentProcess, OpenProcessToken},
};

pub fn restrict_current_user(raw: &str) -> Result<(), &'static str> {
    const ACCESS: u32 = READ_CONTROL | WRITE_DAC | FILE_READ_ATTRIBUTES;
    const FLAGS: u32 = FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT;
    // Validate before trimming: a drive root must never become drive-relative.
    let path = Path::new(raw);
    let mut components = path.components();
    let Some(Component::Prefix(prefix)) = components.next() else {
        return Err("acl-unsafe-path");
    };
    if !matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_))
        || components.next() != Some(Component::RootDir)
        || path.file_name().is_none()
        || (prefix.kind().is_verbatim() && raw.contains('/'))
    {
        return Err("acl-unsafe-path");
    }
    let name = raw.trim_end_matches(['\\', '/']).replace('/', "\\");
    // Allow open directory readers and the binder's writer. Decide inheritance
    // from the same handle that receives the protected DACL.
    let file =
        open(&name, ACCESS, FILE_SHARE_READ | FILE_SHARE_WRITE, FLAGS).map_err(|_| "acl-open")?;
    let data = info(&file).map_err(|_| "acl-stat")?;
    let directory = data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY != 0;
    if is_name_surrogate(&file, data.dwFileAttributes).map_err(|_| "acl-stat")?
        || (!directory && data.nNumberOfLinks != 1)
    {
        return Err("acl-unsafe-path");
    }
    let mut token = ptr::null_mut();
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err("acl-token");
        }
        let token = OwnedHandle(token);
        let mut n = 0;
        GetTokenInformation(token.0, TokenUser, ptr::null_mut(), 0, &mut n);
        if n < size_of::<TOKEN_USER>() as u32 {
            return Err("acl-user");
        }
        // TOKEN_USER includes a pointer into the same aligned buffer. Keep it alive
        // until AddAccessAllowedAceEx has copied the complete variable-length SID.
        let mut user = vec![0usize; (n as usize).div_ceil(size_of::<usize>())];
        if GetTokenInformation(token.0, TokenUser, user.as_mut_ptr().cast(), n, &mut n) == 0 {
            return Err("acl-user");
        }
        let sid = (*user.as_ptr().cast::<TOKEN_USER>()).User.Sid;
        let size = size_of::<ACL>() + size_of::<ACCESS_ALLOWED_ACE>() - size_of::<u32>()
            + GetLengthSid(sid) as usize;
        let mut storage = vec![0u32; size.div_ceil(4)];
        let acl = storage.as_mut_ptr().cast::<ACL>();
        // Windows splits inheritable GENERIC_ALL into (F) and (OI)(CI)(IO)(F).
        // Map it up front for directories to keep one (OI)(CI)(F) ACE.
        let (ace_flags, mask) = if directory {
            (OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE, FILE_ALL_ACCESS)
        } else {
            (0, GENERIC_ALL)
        };
        if InitializeAcl(acl, size as u32, ACL_REVISION) == 0
            || AddAccessAllowedAceEx(acl, ACL_REVISION, ace_flags, mask, sid) == 0
        {
            return Err("acl-ace");
        }
        if SetSecurityInfo(
            file.as_raw_handle(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            ptr::null_mut(),
            ptr::null_mut(),
            acl,
            ptr::null(),
        ) != ERROR_SUCCESS
        {
            return Err("acl-set");
        }
    }
    Ok(())
}
