//! Native replacements for `desktop/src/pc-security-audit.cjs` Windows checks:
//! `security_ports`, `security_screen_lock`, `security_sleep`,
//! `security_firewall`, `security_encryption`, and `security_updates`.
use std::collections::HashMap;
use std::mem::{offset_of, size_of, zeroed};
use std::path::Path;
use std::ptr;

use serde_json::{json, Value as JsonValue};
use windows::core::{w, BSTR, GUID as ComGuid, HSTRING, Interface};
use windows::Win32::Foundation::{PROPERTYKEY, VARIANT_FALSE};
use windows::Win32::NetworkManagement::WindowsFirewall::{
    INetFwPolicy2, NetFwPolicy2, NET_FW_MODIFY_STATE, NET_FW_MODIFY_STATE_OK,
    NET_FW_PROFILE2_DOMAIN, NET_FW_PROFILE2_PRIVATE, NET_FW_PROFILE2_PUBLIC,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantClear;
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows::Win32::System::UpdateAgent::{
    AutomaticUpdates, IAutomaticUpdates, IAutomaticUpdates2, IUpdateSearcher2, IUpdateSession,
    UpdateSession, orcSucceeded,
};
use windows::Win32::System::Variant::{VariantClear, VT_DATE, VT_UI1};
use windows::Win32::UI::Shell::PropertiesSystem::{
    IPropertyStore, PSGetPropertyKeyFromName, SHGetPropertyStoreFromParsingName, GPS_DEFAULT,
};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::{
    ERROR_FILE_NOT_FOUND, ERROR_INSUFFICIENT_BUFFER, ERROR_PATH_NOT_FOUND, ERROR_SUCCESS,
};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCP6TABLE_OWNER_PID, MIB_TCPROW_OWNER_PID,
    MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileAttributesW, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
    INVALID_FILE_ATTRIBUTES,
};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Power::{
    PowerGetActiveScheme, PowerReadACValueIndex, PowerReadDCValueIndex,
};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};

use crate::win_util::{
    expand_env_strings, from_wide_nul_terminated, reg_enum_subkeys_checked, reg_open_key,
    reg_read_json_value, reg_read_string, reg_subkey_and_value_counts, strip_exe_suffix,
    system_directory, to_wide_null, ComGuard, LocalAllocGuard, OwnedHandle,
};

// GUID_SLEEP_SUBGROUP: 238c9fa8-0aad-41ed-83f4-97be242c8f20
const GUID_SLEEP_SUBGROUP: GUID = GUID {
    data1: 0x238c_9fa8,
    data2: 0x0aad,
    data3: 0x41ed,
    data4: [0x83, 0xf4, 0x97, 0xbe, 0x24, 0x2c, 0x8f, 0x20],
};

// GUID_STANDBY_TIMEOUT: 29f6c1db-86da-48c5-9fdb-f2b67b1f44da
const GUID_STANDBY_TIMEOUT: GUID = GUID {
    data1: 0x29f6_c1db,
    data2: 0x86da,
    data3: 0x48c5,
    data4: [0x9f, 0xdb, 0xf2, 0xb6, 0x7b, 0x1f, 0x44, 0xda],
};

// System.Volume.BitLockerProtection: {2d15a9a1-a556-4189-91ad-027458f11a07}, pid 1717
const PKEY_BITLOCKER_PROTECTION: PROPERTYKEY = PROPERTYKEY {
    fmtid: ComGuid::from_u128(0x2d15_a9a1_a556_4189_91ad_0274_58f1_1a07),
    pid: 1717,
};

fn snapshot_process_names() -> HashMap<u32, String> {
    let mut map = HashMap::new();
    let Some(snap) = OwnedHandle::from_raw(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) })
    else {
        return map;
    };
    let mut entry: PROCESSENTRY32W = unsafe { zeroed() };
    entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
    if unsafe { Process32FirstW(snap.0, &mut entry) } == 0 {
        return map;
    }
    loop {
        let pid = entry.th32ProcessID;
        let raw = from_wide_nul_terminated(&entry.szExeFile);
        if pid == 0 {
            map.insert(0, "Idle".to_owned());
        } else if !raw.is_empty() {
            map.insert(pid, strip_exe_suffix(&raw));
        }
        if unsafe { Process32NextW(snap.0, &mut entry) } == 0 {
            break;
        }
    }
    map
}

fn query_process_name_by_pid(pid: u32, fallback: &HashMap<u32, String>) -> Option<String> {
    if pid == 0 {
        return Some("Idle".to_owned());
    }
    if let Some(handle) =
        OwnedHandle::from_raw(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) })
    {
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        if unsafe { QueryFullProcessImageNameW(handle.0, 0, buf.as_mut_ptr(), &mut len) } != 0
            && len > 0
        {
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            if let Some(file_name) = Path::new(&full).file_name().and_then(|s| s.to_str()) {
                let name = strip_exe_suffix(file_name);
                if !name.is_empty() {
                    return Some(name);
                }
            }
        }
    }
    fallback.get(&pid).cloned()
}

fn read_tcp_table_raw(family: u32) -> Result<Vec<u8>, String> {
    let mut size = 0u32;
    let first = unsafe {
        GetExtendedTcpTable(
            ptr::null_mut(),
            &mut size,
            0,
            family,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if first != ERROR_INSUFFICIENT_BUFFER && first != ERROR_SUCCESS {
        return Err(format!("tcp-table-probe-failed:{first}"));
    }
    if size == 0 {
        return Ok(Vec::new());
    }
    let mut buf = vec![0u8; (size as usize).saturating_add(4096)];
    let mut cap = buf.len() as u32;
    for _ in 0..4 {
        let rc = unsafe {
            GetExtendedTcpTable(
                buf.as_mut_ptr().cast(),
                &mut cap,
                0,
                family,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        if rc == ERROR_SUCCESS {
            buf.truncate(cap as usize);
            return Ok(buf);
        }
        if rc == ERROR_INSUFFICIENT_BUFFER && cap <= 32 * 1024 * 1024 {
            buf.resize((cap as usize).saturating_add(4096), 0);
            cap = buf.len() as u32;
        } else {
            return Err(format!("tcp-table-read-failed:{rc}"));
        }
    }
    Err("tcp-table-retry-exhausted".to_owned())
}

pub fn security_ports() -> Result<JsonValue, String> {
    let mut raw_listeners: Vec<(&'static str, u16, u32)> = Vec::new();

    // IPv4 wildcard listeners (0.0.0.0) using offset_of! + read_unaligned for sound pointer provenance.
    let v4_buf = read_tcp_table_raw(u32::from(AF_INET))?;
    let v4_rows_offset = offset_of!(MIB_TCPTABLE_OWNER_PID, table);
    if v4_buf.len() >= v4_rows_offset {
        let base_ptr = v4_buf.as_ptr();
        let count = unsafe { ptr::read_unaligned(base_ptr.cast::<u32>()) } as usize;
        let max_rows = (v4_buf.len() - v4_rows_offset) / size_of::<MIB_TCPROW_OWNER_PID>();
        let rows_ptr = unsafe { base_ptr.add(v4_rows_offset) }.cast::<MIB_TCPROW_OWNER_PID>();
        for i in 0..count.min(max_rows) {
            let row = unsafe { ptr::read_unaligned(rows_ptr.add(i)) };
            if row.dwLocalAddr == 0 {
                let port = u16::from_be((row.dwLocalPort & 0xFFFF) as u16);
                raw_listeners.push(("0.0.0.0", port, row.dwOwningPid));
            }
        }
    }

    // IPv6 wildcard listeners (::)
    let v6_buf = read_tcp_table_raw(u32::from(AF_INET6))?;
    let v6_rows_offset = offset_of!(MIB_TCP6TABLE_OWNER_PID, table);
    if v6_buf.len() >= v6_rows_offset {
        let base_ptr = v6_buf.as_ptr();
        let count = unsafe { ptr::read_unaligned(base_ptr.cast::<u32>()) } as usize;
        let max_rows = (v6_buf.len() - v6_rows_offset) / size_of::<MIB_TCP6ROW_OWNER_PID>();
        let rows_ptr = unsafe { base_ptr.add(v6_rows_offset) }.cast::<MIB_TCP6ROW_OWNER_PID>();
        for i in 0..count.min(max_rows) {
            let row = unsafe { ptr::read_unaligned(rows_ptr.add(i)) };
            if row.ucLocalAddr == [0u8; 16] {
                let port = u16::from_be((row.dwLocalPort & 0xFFFF) as u16);
                raw_listeners.push(("::", port, row.dwOwningPid));
            }
        }
    }

    let snap_names = if raw_listeners.is_empty() {
        HashMap::new()
    } else {
        snapshot_process_names()
    };
    let mut pid_cache: HashMap<u32, Option<String>> = HashMap::new();
    let mut out = Vec::with_capacity(raw_listeners.len());
    for (address, port, pid) in raw_listeners {
        let proc_name = pid_cache
            .entry(pid)
            .or_insert_with(|| query_process_name_by_pid(pid, &snap_names))
            .clone();
        out.push(json!({
            "address": address,
            "port": port,
            "pid": pid,
            "process": proc_name,
        }));
    }
    Ok(JsonValue::Array(out))
}

/// Validates a screen saver path candidate using the same rules as `WINDOWS.screenLock`.
pub fn resolve_screen_saver_path(raw: &str, sys_dir: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let tb = trimmed.as_bytes();
    let has_scr_ext = tb.len() > 4 && tb[tb.len() - 4..].eq_ignore_ascii_case(b".scr");
    if !has_scr_ext {
        return None;
    }

    // Bare filename inside System32: ^[\w .-]+\.scr$
    let is_bare = trimmed
        .chars()
        .all(|c| c.is_alphanumeric() || matches!(c, '_' | ' ' | '.' | '-'));
    let candidate = if is_bare {
        format!("{}\\{}", sys_dir.trim_end_matches('\\'), trimmed)
    } else {
        trimmed.to_owned()
    };

    // Must match ^[A-Za-z]:\\[^:*?"<>|]+\.scr$ and reside directly in System32
    let bytes = candidate.as_bytes();
    if bytes.len() < 8
        || !bytes[0].is_ascii_alphabetic()
        || bytes[1] != b':'
        || bytes[2] != b'\\'
    {
        return None;
    }
    if candidate[3..]
        .chars()
        .any(|c| matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    {
        return None;
    }
    let last_sep = candidate.rfind('\\')?;
    let parent = &candidate[..last_sep];
    if !parent.eq_ignore_ascii_case(sys_dir.trim_end_matches('\\')) {
        return None;
    }
    Some(candidate)
}

pub fn security_screen_lock() -> Result<JsonValue, String> {
    let inactivity = reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System",
        KEY_READ | KEY_WOW64_64KEY,
    )
    .ok()
    .and_then(|k| reg_read_json_value(k.0, "InactivityTimeoutSecs"))
    .unwrap_or(JsonValue::Null);

    let policy_key = reg_open_key(
        HKEY_CURRENT_USER,
        "Software\\Policies\\Microsoft\\Windows\\Control Panel\\Desktop",
        KEY_READ,
    )
    .ok();
    let user_key = reg_open_key(HKEY_CURRENT_USER, "Control Panel\\Desktop", KEY_READ).ok();

    let read_val = |name: &str| -> JsonValue {
        policy_key
            .as_ref()
            .and_then(|k| reg_read_json_value(k.0, name))
            .or_else(|| user_key.as_ref().and_then(|k| reg_read_json_value(k.0, name)))
            .unwrap_or(JsonValue::Null)
    };
    let read_str = |name: &str| -> Option<String> {
        policy_key
            .as_ref()
            .and_then(|k| reg_read_string(k.0, name))
            .or_else(|| user_key.as_ref().and_then(|k| reg_read_string(k.0, name)))
    };

    let active = read_val("ScreenSaveActive");
    let secure = read_val("ScreenSaverIsSecure");
    let seconds = read_val("ScreenSaveTimeOut");

    let mut saver_selected = false;
    if let (Some(raw_scr), Some(sys_dir)) = (read_str("SCRNSAVE.EXE"), system_directory()) {
        let expanded = expand_env_strings(&raw_scr);
        if let Some(candidate) = resolve_screen_saver_path(&expanded, &sys_dir) {
            let wide = to_wide_null(&candidate);
            let attrs = unsafe { GetFileAttributesW(wide.as_ptr()) };
            if attrs != INVALID_FILE_ATTRIBUTES
                && (attrs & FILE_ATTRIBUTE_DIRECTORY) == 0
                && (attrs & FILE_ATTRIBUTE_REPARSE_POINT) == 0
            {
                saver_selected = true;
            }
        }
    }

    Ok(json!({
        "inactivity": inactivity,
        "active": active,
        "secure": secure,
        "seconds": seconds,
        "saverSelected": saver_selected,
    }))
}

pub fn security_sleep() -> Result<JsonValue, String> {
    let mut scheme_ptr: *mut GUID = ptr::null_mut();
    let rc = unsafe { PowerGetActiveScheme(ptr::null_mut(), &mut scheme_ptr) };
    if rc != ERROR_SUCCESS || scheme_ptr.is_null() {
        return Err(format!("power-active-scheme-failed:{rc}"));
    }
    let _scheme_guard = LocalAllocGuard(scheme_ptr.cast());

    let mut ac_seconds = 0u32;
    let mut dc_seconds = 0u32;
    let ac_rc = unsafe {
        PowerReadACValueIndex(
            ptr::null_mut(),
            scheme_ptr,
            &GUID_SLEEP_SUBGROUP,
            &GUID_STANDBY_TIMEOUT,
            &mut ac_seconds,
        )
    };
    let dc_rc = unsafe {
        PowerReadDCValueIndex(
            ptr::null_mut(),
            scheme_ptr,
            &GUID_SLEEP_SUBGROUP,
            &GUID_STANDBY_TIMEOUT,
            &mut dc_seconds,
        )
    };
    if ac_rc != ERROR_SUCCESS || dc_rc != ERROR_SUCCESS {
        return Err(format!("power-read-index-failed:{ac_rc}:{dc_rc}"));
    }

    let raw = format!("index: 0x{ac_seconds:08x}\nindex: 0x{dc_seconds:08x}");
    Ok(json!({
        "acSeconds": ac_seconds,
        "dcSeconds": dc_seconds,
        "raw": raw,
    }))
}

fn check_gpo_policy_store_absent(open_result: Result<Option<(u32, u32)>, u32>) -> Result<(), String> {
    match open_result {
        Err(code) if code == ERROR_FILE_NOT_FOUND || code == ERROR_PATH_NOT_FOUND => Ok(()),
        Err(_) => Err("policy-store-fallback".to_owned()),
        Ok(Some((0, 0))) => Ok(()),
        Ok(_) => Err("policy-store-fallback".to_owned()),
    }
}

fn check_policy_manager_store_absent(open_result: Result<(), u32>) -> Result<(), String> {
    match open_result {
        Err(code) if code == ERROR_FILE_NOT_FOUND || code == ERROR_PATH_NOT_FOUND => Ok(()),
        _ => Err("policy-store-fallback".to_owned()),
    }
}

fn check_local_policy_modify_state(state: NET_FW_MODIFY_STATE) -> Result<(), String> {
    if state == NET_FW_MODIFY_STATE_OK {
        Ok(())
    } else {
        Err("policy-store-fallback".to_owned())
    }
}

type MdmStore = Result<(Option<(u32, u32)>, Result<Vec<String>, u32>), u32>;

/// Fail-closed check for `HKLM\SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\Mdm`.
/// Windows 11 consumer machines create `DynamicKeywords` and `HyperVFirewallPolicy` under `Mdm`
/// (neither controls host Domain/Private/Public `EnableFirewall` profile state). Any root value,
/// any other subkey (e.g. `DomainProfile`, `PrivateProfile`, `StandardProfile`, `PublicProfile`,
/// `Global`, or future Firewall CSP keys), or any query/enumeration error triggers fallback to
/// PowerShell `ActiveStore`.
fn check_firewall_mdm_store_absent(
    open_result: MdmStore,
) -> Result<(), String> {
    match open_result {
        Err(code) if code == ERROR_FILE_NOT_FOUND || code == ERROR_PATH_NOT_FOUND => Ok(()),
        Err(_) => Err("policy-store-fallback".to_owned()),
        Ok((None, _)) => Err("policy-store-fallback".to_owned()),
        Ok((_, Err(_))) => Err("policy-store-fallback".to_owned()),
        Ok((Some((sub_count, val_count)), Ok(subkeys))) => {
            if val_count > 0 || subkeys.len() != sub_count as usize {
                return Err("policy-store-fallback".to_owned());
            }
            for name in &subkeys {
                let benign = name.eq_ignore_ascii_case("DynamicKeywords")
                    || name.eq_ignore_ascii_case("HyperVFirewallPolicy");
                if !benign {
                    return Err("policy-store-fallback".to_owned());
                }
            }
            Ok(())
        }
    }
}

fn ensure_no_firewall_policy_override() -> Result<(), String> {
    // 1) GPO policy store: any subkey (DomainProfile/PrivateProfile/StandardProfile/PublicProfile/etc.)
    //    or value or non-NOT_FOUND error triggers fail-closed fallback to PowerShell ActiveStore.
    let gpo_res = match reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\Policies\\Microsoft\\WindowsFirewall",
        KEY_READ | KEY_WOW64_64KEY,
    ) {
        Ok(key) => Ok(reg_subkey_and_value_counts(key.0)),
        Err(code) => Err(code),
    };
    check_gpo_policy_store_absent(gpo_res)?;

    // 2) MDM PolicyManager store: existence of key or any non-NOT_FOUND error fails closed.
    let mdm_pm_res = reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\Microsoft\\PolicyManager\\current\\device\\Firewall",
        KEY_READ | KEY_WOW64_64KEY,
    )
    .map(|_| ());
    check_policy_manager_store_absent(mdm_pm_res)?;

    // 3) Intune/MDM Firewall CSP store (`SharedAccess\Parameters\FirewallPolicy\Mdm`):
    //    enumerate subkeys fail-closed so any profile or unknown MDM key falls back to ActiveStore.
    let mdm_csp_res = match reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\Mdm",
        KEY_READ | KEY_WOW64_64KEY,
    ) {
        Ok(mdm_root) => {
            let counts = reg_subkey_and_value_counts(mdm_root.0);
            let subkeys = reg_enum_subkeys_checked(mdm_root.0);
            Ok((counts, subkeys))
        }
        Err(code) => Err(code),
    };
    check_firewall_mdm_store_absent(mdm_csp_res)?;

    Ok(())
}

pub fn security_firewall() -> Result<JsonValue, String> {
    ensure_no_firewall_policy_override()?;

    // Declare _com strictly BEFORE `policy` so Rust drops `policy` (INetFwPolicy2::Release)
    // BEFORE `_com` (CoUninitialize).
    let _com = ComGuard::init()?;
    let policy: INetFwPolicy2 =
        unsafe { CoCreateInstance(&NetFwPolicy2, None, CLSCTX_INPROC_SERVER) }
            .map_err(|e| format!("fw-com-create-failed:{}", e.code().0))?;

    // 4) Auxiliary COM signal: if LocalPolicyModifyState reports GPO override or inbound-blocked
    //    on the active profile, fall back to PowerShell ActiveStore as well.
    let modify_state = unsafe { policy.LocalPolicyModifyState() }
        .map_err(|_| "policy-store-fallback".to_owned())?;
    check_local_policy_modify_state(modify_state)?;

    let mut rows = Vec::with_capacity(3);
    for (name, profile) in [
        ("Domain", NET_FW_PROFILE2_DOMAIN),
        ("Private", NET_FW_PROFILE2_PRIVATE),
        ("Public", NET_FW_PROFILE2_PUBLIC),
    ] {
        let enabled_vb = unsafe { policy.get_FirewallEnabled(profile) }
            .map_err(|e| format!("fw-get-enabled-failed:{name}:{}", e.code().0))?;
        let enabled = if enabled_vb.as_bool() { "True" } else { "False" };
        rows.push(json!({ "name": name, "enabled": enabled }));
    }
    Ok(JsonValue::Array(rows))
}

pub fn security_encryption() -> Result<JsonValue, String> {
    let _com = ComGuard::init()?;
    let sys_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_owned());
    let b = sys_drive.as_bytes();
    if b.len() != 2 || !b[0].is_ascii_alphabetic() || b[1] != b':' {
        return Err("invalid-system-drive".to_owned());
    }
    let root = HSTRING::from(format!("{sys_drive}\\"));
    let store: IPropertyStore =
        unsafe { SHGetPropertyStoreFromParsingName(&root, None, GPS_DEFAULT) }
            .map_err(|e| format!("shell-propstore-failed:{}", e.code().0))?;
    let mut pkey = PKEY_BITLOCKER_PROTECTION;
    let _ = unsafe { PSGetPropertyKeyFromName(w!("System.Volume.BitLockerProtection"), &mut pkey) };
    let mut val = unsafe { store.GetValue(&pkey) }
        .map_err(|e| format!("shell-getvalue-failed:{}", e.code().0))?;

    let int_val: Option<i64> = i32::try_from(&val)
        .ok()
        .map(i64::from)
        .or_else(|| u32::try_from(&val).ok().map(i64::from))
        .or_else(|| i16::try_from(&val).ok().map(i64::from))
        .or_else(|| u16::try_from(&val).ok().map(i64::from))
        .or_else(|| unsafe {
            if val.Anonymous.Anonymous.vt == VT_UI1 {
                Some(i64::from(val.Anonymous.Anonymous.Anonymous.bVal))
            } else {
                None
            }
        });
    let _ = unsafe { PropVariantClear(&mut val) };

    match int_val {
        Some(n) if (1..=5).contains(&n) => Ok(json!({ "shell": n })),
        // Fall back to PowerShell so Get-BitLockerVolume or permission errors are preserved accurately.
        _ => Err("encryption-shell-unavailable".to_owned()),
    }
}

/// Converts a Windows OLE Automation date (`VT_DATE`, UTC days since 1899-12-30)
/// for dates >= year 2000 into an ISO-8601 UTC string (`YYYY-MM-DDTHH:MM:SS.000Z`).
pub fn ole_date_to_iso_utc(ole_days: f64) -> Option<String> {
    if !ole_days.is_finite() || ole_days < 36526.0 || ole_days > 2_958_465.0 {
        return None;
    }
    // 1970-01-01 is day 25569.0 in OLE Automation date.
    let unix_ms = ((ole_days - 25_569.0) * 86_400_000.0).round() as i64;
    if unix_ms < 0 {
        return None;
    }
    let total_secs = unix_ms / 1000;
    let ms = unix_ms % 1000;
    let days = total_secs / 86_400;
    let secs_of_day = total_secs % 86_400;
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;

    // Howard Hinnant's civil_from_days algorithm (exact proleptic Gregorian calendar).
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if month <= 2 { 1 } else { 0 };
    if year < 2000 {
        return None;
    }
    Some(format!(
        "{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{ms:03}Z"
    ))
}

pub fn security_updates() -> Result<JsonValue, String> {
    let _com = ComGuard::init()?;
    let session: IUpdateSession =
        unsafe { CoCreateInstance(&UpdateSession, None, CLSCTX_INPROC_SERVER) }
            .map_err(|e| format!("wua-session-failed:{}", e.code().0))?;
    let searcher = unsafe { session.CreateUpdateSearcher() }
        .map_err(|e| format!("wua-searcher-failed:{}", e.code().0))?;
    unsafe { searcher.SetOnline(VARIANT_FALSE) }
        .map_err(|e| format!("wua-offline-failed:{}", e.code().0))?;
    let searcher2: IUpdateSearcher2 = searcher
        .cast()
        .map_err(|e| format!("wua-searcher2-failed:{}", e.code().0))?;
    unsafe { searcher2.SetCanAutomaticallyUpgradeService(VARIANT_FALSE) }
        .map_err(|e| format!("wua-no-upgrade-failed:{}", e.code().0))?;

    let criteria = BSTR::from(
        "IsInstalled=0 and Type='Software' and CategoryIDs contains '0FA1201D-4330-4FA8-8AE9-B877473B6441'",
    );
    let result = unsafe { searcher.Search(&criteria) }
        .map_err(|e| format!("wua-search-failed:{}", e.code().0))?;
    let result_code = unsafe { result.ResultCode() }
        .map_err(|e| format!("wua-result-code-failed:{}", e.code().0))?;
    if result_code != orcSucceeded {
        return Err("wua-incomplete-history".to_owned());
    }
    let updates = unsafe { result.Updates() }
        .map_err(|e| format!("wua-updates-failed:{}", e.code().0))?;
    let pending = unsafe { updates.Count() }
        .map_err(|e| format!("wua-count-failed:{}", e.code().0))?;

    let scanned_at = (|| -> Option<String> {
        let au: IAutomaticUpdates =
            unsafe { CoCreateInstance(&AutomaticUpdates, None, CLSCTX_INPROC_SERVER) }.ok()?;
        let au2: IAutomaticUpdates2 = au.cast().ok()?;
        let results = unsafe { au2.Results() }.ok()?;
        let mut last_var = unsafe { results.LastSearchSuccessDate() }.ok()?;
        // VT_DATE is 7; extract f64 date value from VARIANT.
        let vt = unsafe { last_var.Anonymous.Anonymous.vt };
        let parsed = if vt == VT_DATE {
            let date = unsafe { last_var.Anonymous.Anonymous.Anonymous.date };
            ole_date_to_iso_utc(date)
        } else {
            None
        };
        let _ = unsafe { VariantClear(&mut last_var) };
        parsed
    })();

    Ok(json!({
        "pending": pending,
        "scannedAt": scanned_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_screen_saver_paths_strictly() {
        let sys = "C:\\Windows\\system32";
        assert_eq!(
            resolve_screen_saver_path("scrnsave.scr", sys).as_deref(),
            Some("C:\\Windows\\system32\\scrnsave.scr")
        );
        assert_eq!(
            resolve_screen_saver_path("\"C:\\Windows\\System32\\Ribbons.scr\"", sys).as_deref(),
            Some("C:\\Windows\\System32\\Ribbons.scr")
        );
        assert_eq!(resolve_screen_saver_path("C:\\Temp\\evil.scr", sys), None);
        assert_eq!(
            resolve_screen_saver_path("C:\\Windows\\System32\\sub\\a.scr", sys),
            None
        );
        assert_eq!(resolve_screen_saver_path("C:\\Windows\\System32\\notepad.exe", sys), None);
        assert_eq!(resolve_screen_saver_path("", sys), None);
        // Multibyte UTF-8 strings where len-4 is mid-character must NEVER panic.
        for s in ["화면보호기", "없음", "카카오톡", "LG전자", "Zoé", "1인용", "A팀"] {
            assert_eq!(resolve_screen_saver_path(s, sys), None);
        }
    }

    #[test]
    fn firewall_policy_guard_fails_closed_on_gpo_mdm_access_denied_or_override() {
        // GPO key missing -> OK; empty (0 subkeys, 0 values) -> OK
        assert!(check_gpo_policy_store_absent(Err(ERROR_FILE_NOT_FOUND)).is_ok());
        assert!(check_gpo_policy_store_absent(Err(ERROR_PATH_NOT_FOUND)).is_ok());
        assert!(check_gpo_policy_store_absent(Ok(Some((0, 0)))).is_ok());
        // Any subkey, any value, query failure, or access denied -> fail-closed fallback
        assert_eq!(
            check_gpo_policy_store_absent(Ok(Some((1, 0)))).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_gpo_policy_store_absent(Ok(Some((0, 1)))).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_gpo_policy_store_absent(Ok(None)).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_gpo_policy_store_absent(Err(5 /* ERROR_ACCESS_DENIED */)).unwrap_err(),
            "policy-store-fallback"
        );

        // PolicyManager key missing -> OK; key present or access denied -> fail-closed fallback
        assert!(check_policy_manager_store_absent(Err(ERROR_FILE_NOT_FOUND)).is_ok());
        assert_eq!(
            check_policy_manager_store_absent(Ok(())).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_policy_manager_store_absent(Err(5)).unwrap_err(),
            "policy-store-fallback"
        );

        // LocalPolicyModifyState: only NET_FW_MODIFY_STATE_OK (0) allowed
        assert!(check_local_policy_modify_state(NET_FW_MODIFY_STATE_OK).is_ok());
        assert_eq!(
            check_local_policy_modify_state(NET_FW_MODIFY_STATE(1)).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_local_policy_modify_state(NET_FW_MODIFY_STATE(2)).unwrap_err(),
            "policy-store-fallback"
        );

        // FirewallPolicy\Mdm CSP store: missing or only benign Win11 default keys -> OK;
        // any profile/unknown subkey, root value, count mismatch, or enumeration/query error -> fail-closed fallback.
        assert!(check_firewall_mdm_store_absent(Err(ERROR_FILE_NOT_FOUND)).is_ok());
        assert!(check_firewall_mdm_store_absent(Ok((Some((0, 0)), Ok(vec![])))).is_ok());
        assert!(check_firewall_mdm_store_absent(Ok((
            Some((2, 0)),
            Ok(vec![
                "DynamicKeywords".to_owned(),
                "HyperVFirewallPolicy".to_owned(),
            ])
        )))
        .is_ok());
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((
                Some((3, 0)),
                Ok(vec![
                    "DynamicKeywords".to_owned(),
                    "HyperVFirewallPolicy".to_owned(),
                    "PublicProfile".to_owned(),
                ])
            )))
            .unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((
                Some((1, 0)),
                Ok(vec!["FutureUnknownCspKey".to_owned()])
            )))
            .unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((Some((0, 1)), Ok(vec![])))).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((
                Some((2, 0)),
                Ok(vec!["DynamicKeywords".to_owned()])
            )))
            .unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((None, Ok(vec![])))).unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Err(5)).unwrap_err(),
            "policy-store-fallback"
        );
        // GA3: Enumeration failure (e.g. ERROR_KEY_DELETED=1018 or ERROR_MORE_DATA=234)
        // must fail closed even when subkey count was previously observed as 0.
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((Some((0, 0)), Err(1018 /* ERROR_KEY_DELETED */))))
                .unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((Some((2, 0)), Err(234 /* ERROR_MORE_DATA */))))
                .unwrap_err(),
            "policy-store-fallback"
        );
        assert_eq!(
            check_firewall_mdm_store_absent(Ok((Some((0, 0)), Err(5 /* ERROR_ACCESS_DENIED */))))
                .unwrap_err(),
            "policy-store-fallback"
        );
    }

    #[test]
    fn converts_ole_dates_to_iso_utc() {
        // 2000-01-01T00:00:00.000Z = OLE day 36526.0
        assert_eq!(
            ole_date_to_iso_utc(36526.0).as_deref(),
            Some("2000-01-01T00:00:00.000Z")
        );
        // 2024-02-29T12:00:00.000Z = 19782 days after 1970-01-01 -> 25569 + 19782 + 0.5 = 45351.5
        assert_eq!(
            ole_date_to_iso_utc(45351.5).as_deref(),
            Some("2024-02-29T12:00:00.000Z")
        );
        // Before 2000 -> None
        assert_eq!(ole_date_to_iso_utc(36525.0), None);
        assert_eq!(ole_date_to_iso_utc(f64::NAN), None);
    }
}
