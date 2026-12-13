//! Shared RAII handles, UTF-16 helpers, COM guard, and Win32 Registry readers.
use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::ptr;
use std::sync::OnceLock;

use serde_json::Value as JsonValue;
use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
use windows::Win32::System::Com::{
    CoIncrementMTAUsage, CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED,
};
use windows_sys::Win32::Foundation::{
    CloseHandle, LocalFree, ERROR_MORE_DATA, ERROR_NO_MORE_ITEMS, ERROR_SUCCESS, HANDLE, HLOCAL,
    INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::System::Diagnostics::Debug::{
    SetThreadErrorMode, SEM_FAILCRITICALERRORS, SEM_NOOPENFILEERRORBOX,
};
use windows_sys::Win32::System::Environment::ExpandEnvironmentStringsW;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegEnumValueW, RegOpenKeyExW, RegQueryInfoKeyW, RegQueryValueExW,
    HKEY, REG_BINARY, REG_DWORD, REG_EXPAND_SZ, REG_QWORD, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;

/// RAII wrapper for Win32 `HANDLE`.
pub struct OwnedHandle(pub HANDLE);

impl OwnedHandle {
    pub fn from_raw(raw: HANDLE) -> Option<Self> {
        if raw.is_null() || raw == INVALID_HANDLE_VALUE {
            None
        } else {
            Some(Self(raw))
        }
    }
}

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}

/// RAII wrapper for Win32 `HKEY`.
pub struct OwnedHKey(pub HKEY);

impl Drop for OwnedHKey {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

/// RAII wrapper for pointers allocated with `LocalAlloc` (e.g. `PowerGetActiveScheme`).
pub struct LocalAllocGuard(pub HLOCAL);

impl Drop for LocalAllocGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                LocalFree(self.0);
            }
        }
    }
}

/// Keeps the process-wide COM MTA apartment alive once initialized so `windows-rs`
/// static WinRT `FactoryCache` pointers (e.g. `NetworkInformation`) are never
/// invalidated when individual worker threads drop `ComGuard` and call `CoUninitialize()`.
static MTA_PINNED: OnceLock<()> = OnceLock::new();

fn ensure_mta_pinned() {
    MTA_PINNED.get_or_init(|| {
        let _ = unsafe { CoIncrementMTAUsage() };
    });
}

/// RAII guard for COM initialization on the current thread.
/// Handles `RPC_E_CHANGED_MODE` safely (e.g., Electron STA main thread) without
/// calling `CoUninitialize` unless this guard actually initialized COM.
pub struct ComGuard {
    should_uninit: bool,
}

impl ComGuard {
    pub fn init() -> Result<Self, String> {
        ensure_mta_pinned();
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_ok() {
            Ok(Self {
                should_uninit: true,
            })
        } else if hr == RPC_E_CHANGED_MODE {
            Ok(Self {
                should_uninit: false,
            })
        } else {
            Err(format!("com-init-failed:0x{:08x}", hr.0 as u32))
        }
    }
}

impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.should_uninit {
            unsafe {
                CoUninitialize();
            }
        }
    }
}

/// Suppresses critical error dialogs (like "Insert disk") on the current thread.
pub struct ThreadErrorModeGuard {
    prev: u32,
    active: bool,
}

impl ThreadErrorModeGuard {
    pub fn suppress_media_dialogs() -> Self {
        let mut prev = 0u32;
        let ok = unsafe {
            SetThreadErrorMode(
                SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX,
                &mut prev,
            ) != 0
        };
        Self { prev, active: ok }
    }
}

impl Drop for ThreadErrorModeGuard {
    fn drop(&mut self) {
        if self.active {
            unsafe {
                SetThreadErrorMode(self.prev, ptr::null_mut());
            }
        }
    }
}

pub fn to_wide_null(s: &str) -> Vec<u16> {
    let mut v: Vec<u16> = s.encode_utf16().collect();
    v.push(0);
    v
}

pub fn from_wide_nul_terminated(buf: &[u16]) -> String {
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    OsString::from_wide(&buf[..len])
        .to_string_lossy()
        .into_owned()
}

pub fn strip_exe_suffix(name: &str) -> String {
    let b = name.as_bytes();
    if b.len() >= 4 && b[b.len() - 4..].eq_ignore_ascii_case(b".exe") {
        // Guaranteed UTF-8 char boundary because the trailing 4 bytes are ASCII ".exe".
        name[..name.len() - 4].to_owned()
    } else {
        name.to_owned()
    }
}

pub fn expand_env_strings(input: &str) -> String {
    if input.is_empty() {
        return String::new();
    }
    let wide = to_wide_null(input);
    let needed = unsafe { ExpandEnvironmentStringsW(wide.as_ptr(), ptr::null_mut(), 0) };
    if needed == 0 || needed > 65536 {
        return input.to_owned();
    }
    let mut out = vec![0u16; needed as usize];
    let written =
        unsafe { ExpandEnvironmentStringsW(wide.as_ptr(), out.as_mut_ptr(), out.len() as u32) };
    if written == 0 || written as usize > out.len() {
        return input.to_owned();
    }
    from_wide_nul_terminated(&out)
}

pub fn system_directory() -> Option<String> {
    let mut buf = vec![0u16; 512];
    let len = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) };
    if len == 0 {
        return None;
    }
    if (len as usize) >= buf.len() {
        buf.resize((len as usize) + 1, 0);
        let len2 = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) };
        if len2 == 0 || (len2 as usize) >= buf.len() {
            return None;
        }
        return Some(String::from_utf16_lossy(&buf[..len2 as usize]));
    }
    Some(String::from_utf16_lossy(&buf[..len as usize]))
}

pub fn reg_open_key(root: HKEY, subkey: &str, sam: u32) -> Result<OwnedHKey, u32> {
    let wide = to_wide_null(subkey);
    let mut key: HKEY = ptr::null_mut();
    let status = unsafe { RegOpenKeyExW(root, wide.as_ptr(), 0, sam, &mut key) };
    if status == ERROR_SUCCESS {
        Ok(OwnedHKey(key))
    } else {
        Err(status)
    }
}

pub fn reg_query_raw_result(key: HKEY, name: &str) -> Result<(u32, Vec<u8>), u32> {
    let wide = to_wide_null(name);
    let mut reg_type = 0u32;
    let mut size = 0u32;
    let status = unsafe {
        RegQueryValueExW(
            key,
            wide.as_ptr(),
            ptr::null(),
            &mut reg_type,
            ptr::null_mut(),
            &mut size,
        )
    };
    if status != ERROR_SUCCESS && status != ERROR_MORE_DATA {
        return Err(status);
    }
    if size > 1024 * 1024 {
        return Err(ERROR_MORE_DATA);
    }
    let mut buf = vec![0u8; size as usize];
    let mut out_size = size;
    let status2 = unsafe {
        RegQueryValueExW(
            key,
            wide.as_ptr(),
            ptr::null(),
            &mut reg_type,
            buf.as_mut_ptr(),
            &mut out_size,
        )
    };
    if status2 != ERROR_SUCCESS {
        return Err(status2);
    }
    buf.truncate(out_size as usize);
    Ok((reg_type, buf))
}

pub fn reg_query_raw(key: HKEY, name: &str) -> Option<(u32, Vec<u8>)> {
    reg_query_raw_result(key, name).ok()
}

fn decode_reg_utf16(bytes: &[u8]) -> String {
    let mut words = Vec::with_capacity(bytes.len() / 2);
    for chunk in bytes.as_chunks::<2>().0 {
        words.push(u16::from_le_bytes([chunk[0], chunk[1]]));
    }
    from_wide_nul_terminated(&words)
}

pub fn decode_reg_string_value(reg_type: u32, bytes: &[u8]) -> Option<String> {
    match reg_type {
        REG_SZ => Some(decode_reg_utf16(bytes)),
        REG_EXPAND_SZ => Some(expand_env_strings(&decode_reg_utf16(bytes))),
        _ => None,
    }
}

pub fn reg_read_string(key: HKEY, name: &str) -> Option<String> {
    let (ty, bytes) = reg_query_raw(key, name)?;
    decode_reg_string_value(ty, &bytes)
}

pub fn reg_read_binary(key: HKEY, name: &str) -> Option<Vec<u8>> {
    let (ty, bytes) = reg_query_raw(key, name)?;
    if ty == REG_BINARY {
        Some(bytes)
    } else {
        None
    }
}

pub fn reg_read_json_value(key: HKEY, name: &str) -> Option<JsonValue> {
    let (ty, bytes) = reg_query_raw(key, name)?;
    match ty {
        REG_SZ | REG_EXPAND_SZ => decode_reg_string_value(ty, &bytes).map(JsonValue::String),
        REG_DWORD if bytes.len() >= 4 => {
            let v = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
            Some(JsonValue::from(v))
        }
        REG_QWORD if bytes.len() >= 8 => {
            let v = u64::from_le_bytes([
                bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
            ]);
            Some(JsonValue::from(v))
        }
        _ => None,
    }
}

/// Decodes GPU memory registry values (`REG_QWORD`, `REG_DWORD`, or `REG_BINARY` 8/4 bytes).
pub fn decode_reg_memory_bytes(reg_type: u32, bytes: &[u8]) -> Option<u64> {
    match reg_type {
        REG_QWORD if bytes.len() >= 8 => Some(u64::from_le_bytes([
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
        ])),
        REG_DWORD if bytes.len() >= 4 => Some(u64::from(u32::from_le_bytes([
            bytes[0], bytes[1], bytes[2], bytes[3],
        ]))),
        REG_BINARY => {
            if bytes.len() >= 8 {
                Some(u64::from_le_bytes([
                    bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
                ]))
            } else if bytes.len() >= 4 {
                Some(u64::from(u32::from_le_bytes([
                    bytes[0], bytes[1], bytes[2], bytes[3],
                ])))
            } else {
                Some(0)
            }
        }
        _ => None,
    }
}

pub fn reg_subkey_and_value_counts(key: HKEY) -> Option<(u32, u32)> {
    let mut subkeys = 0u32;
    let mut values = 0u32;
    let status = unsafe {
        RegQueryInfoKeyW(
            key,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
            &mut subkeys,
            ptr::null_mut(),
            ptr::null_mut(),
            &mut values,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
        )
    };
    if status == ERROR_SUCCESS {
        Some((subkeys, values))
    } else {
        None
    }
}

pub fn reg_subkey_count(key: HKEY) -> Option<u32> {
    reg_subkey_and_value_counts(key).map(|(subkeys, _)| subkeys)
}

fn enum_subkeys_with<F>(mut step: F) -> Result<Vec<String>, u32>
where
    F: FnMut(u32, &mut [u16]) -> (u32, u32),
{
    let mut result = Vec::new();
    let mut index = 0u32;
    let mut name_buf = vec![0u16; 260];
    loop {
        let (status, len) = step(index, &mut name_buf);
        if status == ERROR_NO_MORE_ITEMS {
            return Ok(result);
        }
        if status != ERROR_SUCCESS {
            return Err(status);
        }
        if (len as usize) >= name_buf.len() {
            return Err(ERROR_MORE_DATA);
        }
        result.push(String::from_utf16_lossy(&name_buf[..len as usize]));
        index += 1;
        if index > 4096 {
            return Err(ERROR_MORE_DATA);
        }
    }
}

/// Fail-closed subkey enumeration: returns `Ok(names)` only when `RegEnumKeyExW`
/// terminates cleanly with `ERROR_NO_MORE_ITEMS`. Any other Win32 error status
/// (such as `ERROR_KEY_DELETED`, `ERROR_MORE_DATA`, or `ERROR_ACCESS_DENIED`)
/// returns `Err(status)`.
pub fn reg_enum_subkeys_checked(key: HKEY) -> Result<Vec<String>, u32> {
    enum_subkeys_with(|index, name_buf| {
        let mut len = name_buf.len() as u32;
        let status = unsafe {
            RegEnumKeyExW(
                key,
                index,
                name_buf.as_mut_ptr(),
                &mut len,
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
            )
        };
        (status, len)
    })
}

pub fn reg_enum_subkeys(key: HKEY) -> Vec<String> {
    let mut result = Vec::new();
    let mut index = 0u32;
    let mut name_buf = vec![0u16; 260];
    loop {
        let mut len = name_buf.len() as u32;
        let status = unsafe {
            RegEnumKeyExW(
                key,
                index,
                name_buf.as_mut_ptr(),
                &mut len,
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
            )
        };
        if status == ERROR_NO_MORE_ITEMS {
            break;
        }
        if status == ERROR_SUCCESS {
            result.push(String::from_utf16_lossy(&name_buf[..len as usize]));
        } else if status != ERROR_MORE_DATA {
            break;
        }
        index += 1;
        if index > 4096 {
            break;
        }
    }
    result
}

pub struct RegValueEntry {
    pub name: String,
    pub reg_type: u32,
    pub data: Vec<u8>,
}

pub fn reg_enum_values(key: HKEY, max_entries: usize) -> (Vec<RegValueEntry>, bool) {
    let mut entries = Vec::new();
    let mut partial = false;
    let mut max_name_len = 0u32;
    let mut max_val_len = 0u32;
    let info_status = unsafe {
        RegQueryInfoKeyW(
            key,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            &mut max_name_len,
            &mut max_val_len,
            ptr::null_mut(),
            ptr::null_mut(),
        )
    };
    if info_status != ERROR_SUCCESS {
        return (entries, true);
    }
    let name_cap = (max_name_len as usize + 2).clamp(256, 32768);
    let data_cap = (max_val_len as usize + 2).clamp(256, 256 * 1024);
    let mut name_buf = vec![0u16; name_cap];
    let mut data_buf = vec![0u8; data_cap];

    let mut index = 0u32;
    loop {
        let mut name_len = name_buf.len() as u32;
        let mut data_len = data_buf.len() as u32;
        let mut reg_type = 0u32;
        let status = unsafe {
            RegEnumValueW(
                key,
                index,
                name_buf.as_mut_ptr(),
                &mut name_len,
                ptr::null(),
                &mut reg_type,
                data_buf.as_mut_ptr(),
                &mut data_len,
            )
        };
        if status == ERROR_NO_MORE_ITEMS {
            break;
        }
        if status == ERROR_SUCCESS {
            let name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
            if !name.is_empty() {
                if entries.len() >= max_entries {
                    partial = true;
                    break;
                }
                entries.push(RegValueEntry {
                    name,
                    reg_type,
                    data: data_buf[..data_len as usize].to_vec(),
                });
            }
        } else if status == ERROR_MORE_DATA {
            partial = true;
        } else {
            partial = true;
            break;
        }
        index += 1;
    }
    (entries, partial)
}

pub fn reg_value_to_string(entry: &RegValueEntry) -> Option<String> {
    match entry.reg_type {
        REG_SZ | REG_EXPAND_SZ => Some(decode_reg_utf16(&entry.data)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_exe_case_insensitively_and_handles_multibyte_utf8() {
        assert_eq!(strip_exe_suffix("svchost.exe"), "svchost");
        assert_eq!(strip_exe_suffix("Code.EXE"), "Code");
        assert_eq!(strip_exe_suffix("System"), "System");
        assert_eq!(strip_exe_suffix("a.e"), "a.e");
        // Multibyte UTF-8 where byte index len-4 falls inside a multi-byte char
        assert_eq!(strip_exe_suffix("카카오톡"), "카카오톡");
        assert_eq!(strip_exe_suffix("진단도구"), "진단도구");
        assert_eq!(strip_exe_suffix("LG전자"), "LG전자");
        assert_eq!(strip_exe_suffix("Zoé"), "Zoé");
        assert_eq!(strip_exe_suffix("1인용"), "1인용");
        assert_eq!(strip_exe_suffix("A팀"), "A팀");
        assert_eq!(strip_exe_suffix("카카오톡.exe"), "카카오톡");
    }

    #[test]
    fn expands_reg_expand_sz_but_preserves_reg_sz() {
        let raw_wide: Vec<u8> = to_wide_null("%SystemRoot%\\notepad.exe")
            .into_iter()
            .flat_map(u16::to_le_bytes)
            .collect();
        let literal = decode_reg_string_value(REG_SZ, &raw_wide).unwrap();
        assert_eq!(literal, "%SystemRoot%\\notepad.exe");

        let expanded = decode_reg_string_value(REG_EXPAND_SZ, &raw_wide).unwrap();
        assert!(!expanded.contains("%SystemRoot%"));
        assert!(expanded.to_ascii_lowercase().ends_with("\\notepad.exe"));
    }

    #[test]
    fn decodes_gpu_memory_formats() {
        let qw: u64 = 25_651_314_688;
        assert_eq!(
            decode_reg_memory_bytes(REG_QWORD, &qw.to_le_bytes()),
            Some(25_651_314_688)
        );
        let bin4 = [0u8, 240, 255, 127];
        assert_eq!(
            decode_reg_memory_bytes(REG_BINARY, &bin4),
            Some(0x7FFF_F000)
        );
        let dw: u32 = 4_293_918_720;
        assert_eq!(
            decode_reg_memory_bytes(REG_DWORD, &dw.to_le_bytes()),
            Some(4_293_918_720)
        );
        assert_eq!(decode_reg_memory_bytes(REG_BINARY, &[1, 2]), Some(0));
    }

    #[test]
    fn enum_subkeys_checked_fails_closed_unless_error_no_more_items() {
        let items = ["DynamicKeywords", "HyperVFirewallPolicy"];
        let ok = enum_subkeys_with(|index, buf| {
            let i = index as usize;
            if i < items.len() {
                let wide: Vec<u16> = items[i].encode_utf16().collect();
                buf[..wide.len()].copy_from_slice(&wide);
                (ERROR_SUCCESS, wide.len() as u32)
            } else {
                (ERROR_NO_MORE_ITEMS, 0)
            }
        });
        assert_eq!(
            ok,
            Ok(vec![
                "DynamicKeywords".to_owned(),
                "HyperVFirewallPolicy".to_owned(),
            ])
        );

        // ERROR_KEY_DELETED (1018) on index 0 must return Err(1018), never Ok(vec![]).
        const ERROR_KEY_DELETED: u32 = 1018;
        assert_eq!(
            enum_subkeys_with(|_, _| (ERROR_KEY_DELETED, 0)),
            Err(ERROR_KEY_DELETED)
        );

        // ERROR_KEY_DELETED mid-enumeration must also fail closed.
        assert_eq!(
            enum_subkeys_with(|index, buf| {
                if index == 0 {
                    let wide: Vec<u16> = "DynamicKeywords".encode_utf16().collect();
                    buf[..wide.len()].copy_from_slice(&wide);
                    (ERROR_SUCCESS, wide.len() as u32)
                } else {
                    (ERROR_KEY_DELETED, 0)
                }
            }),
            Err(ERROR_KEY_DELETED)
        );

        // ERROR_MORE_DATA must return Err(ERROR_MORE_DATA).
        assert_eq!(
            enum_subkeys_with(|_, _| (ERROR_MORE_DATA, 0)),
            Err(ERROR_MORE_DATA)
        );

        // Exceeding safety cap without ERROR_NO_MORE_ITEMS must fail closed.
        assert_eq!(
            enum_subkeys_with(|_, buf| {
                buf[0] = b'a' as u16;
                (ERROR_SUCCESS, 1)
            }),
            Err(ERROR_MORE_DATA)
        );

        // Invalid/null HKEY against real Win32 RegEnumKeyExW must return Err(status).
        assert!(reg_enum_subkeys_checked(ptr::null_mut()).is_err());
    }
}
