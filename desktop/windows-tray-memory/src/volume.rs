use windows_sys::Win32::Foundation::{HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    GetDriveTypeW, GetFinalPathNameByHandleW, FILE_NAME_OPENED, VOLUME_NAME_GUID,
};

pub fn drive_type(root: &str) -> u32 {
    let bytes = root.as_bytes();
    if bytes.len() != 3 || !bytes[0].is_ascii_alphabetic() || &bytes[1..] != b":\\" {
        return 0;
    }
    let root = [u16::from(bytes[0]), u16::from(b':'), u16::from(b'\\'), 0];
    unsafe { GetDriveTypeW(root.as_ptr()) }
}

fn local_drive(kind: u32) -> bool {
    // Removable, fixed, optical, or RAM disk.
    matches!(kind, 2 | 3 | 5 | 6)
}

pub fn local_handle(handle: HANDLE) -> bool {
    if handle.is_null() || handle == INVALID_HANDLE_VALUE {
        return false;
    }
    let mut name = vec![0u16; 32768];
    let count = unsafe {
        GetFinalPathNameByHandleW(
            handle,
            name.as_mut_ptr(),
            name.len() as u32,
            FILE_NAME_OPENED | VOLUME_NAME_GUID,
        )
    } as usize;
    if count == 0 || count >= name.len() {
        return false;
    }
    // Network shares have no volume GUID. Only pass the volume root, never a
    // user-controlled pathname, to the operating system's drive-type query.
    let prefix = r"\\?\Volume{";
    let closing = prefix.len() + 36;
    if count <= closing + 1
        || !name[..prefix.len()]
            .iter()
            .copied()
            .eq(prefix.encode_utf16())
        || name[closing] != u16::from(b'}')
        || name[closing + 1] != u16::from(b'\\')
    {
        return false;
    }
    name[closing + 2] = 0;
    local_drive(unsafe { GetDriveTypeW(name.as_ptr()) })
}
