//! Owned, non-inheritable Win32 file handles shared by inventory, export and setup.
use crate::win_util::to_wide_null;
use std::{
    fs::File,
    io,
    mem::size_of,
    os::windows::io::{AsRawHandle, FromRawHandle},
    path::Path,
    ptr,
};
use windows_sys::Win32::{Foundation::INVALID_HANDLE_VALUE, Storage::FileSystem::*};

pub fn extended(path: &str) -> String {
    if path.starts_with(r"\\?\") {
        path.to_owned()
    } else if let Some(rest) = path.strip_prefix(r"\\") {
        format!(r"\\?\UNC\{rest}")
    } else {
        format!(r"\\?\{path}")
    }
}

pub fn plain(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else {
        path.strip_prefix(r"\\?\").unwrap_or(path).to_owned()
    }
}

pub fn open(path: &str, access: u32, share: u32, flags: u32) -> io::Result<File> {
    if !Path::new(path).is_absolute() || path.contains('\0') {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let name = to_wide_null(&extended(path));
    let handle = unsafe {
        CreateFileW(
            name.as_ptr(),
            access,
            share,
            ptr::null(),
            OPEN_EXISTING,
            flags,
            ptr::null_mut(),
        )
    };
    if handle == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    // The handle was just created and File is its only owner.
    Ok(unsafe { File::from_raw_handle(handle) })
}

pub fn info(file: &File) -> io::Result<BY_HANDLE_FILE_INFORMATION> {
    let mut data = BY_HANDLE_FILE_INFORMATION::default();
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut data) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(data)
}

// Cloud placeholders also carry FILE_ATTRIBUTE_REPARSE_POINT. Only name
// surrogates redirect resolution to a different object (IsReparseTagNameSurrogate).
pub fn is_name_surrogate(file: &File, attrs: u32) -> io::Result<bool> {
    if attrs & FILE_ATTRIBUTE_REPARSE_POINT == 0 {
        return Ok(false);
    }
    let mut tag = FILE_ATTRIBUTE_TAG_INFO::default();
    if unsafe {
        GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileAttributeTagInfo,
            (&mut tag as *mut FILE_ATTRIBUTE_TAG_INFO).cast(),
            size_of::<FILE_ATTRIBUTE_TAG_INFO>() as u32,
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(tag.ReparseTag & 0x2000_0000 != 0)
}

pub fn final_path(file: &File) -> io::Result<String> {
    let mut name = vec![0u16; 32768];
    let n = unsafe {
        GetFinalPathNameByHandleW(
            file.as_raw_handle(),
            name.as_mut_ptr(),
            name.len() as u32,
            0,
        )
    } as usize;
    if n == 0 || n >= name.len() {
        return Err(io::Error::last_os_error());
    }
    String::from_utf16(&name[..n]).map_err(|_| io::ErrorKind::InvalidData.into())
}

pub fn size(data: &BY_HANDLE_FILE_INFORMATION) -> u64 {
    (u64::from(data.nFileSizeHigh) << 32) | u64::from(data.nFileSizeLow)
}
