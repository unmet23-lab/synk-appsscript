//! Native replacements for `desktop/src/pc-profile.cjs` `LIGHT_SCRIPT` and `SLOW_SCRIPT`.
//! Privacy contract: NEVER reads or returns volume labels, serial numbers,
//! processor/GPU names, Wi-Fi profile names/SSIDs, or WSL distro names.
use std::collections::HashSet;
use std::mem::{size_of, zeroed};
use std::ptr;

use serde_json::{json, Map, Value as JsonValue};
use windows::Networking::Connectivity::{NetworkCostType, NetworkInformation};
use windows_sys::core::GUID;
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
    SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW,
    SetupDiGetDeviceInstanceIdW, DIGCF_PRESENT, HDEVINFO, SP_DEVINFO_DATA,
};
use windows_sys::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, ERROR_FILE_NOT_FOUND};
use windows_sys::Win32::Graphics::Gdi::{
    EnumDisplayDevicesW, DISPLAY_DEVICEW, DISPLAY_DEVICE_MIRRORING_DRIVER,
};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetAdaptersAddresses, GetBestInterfaceEx, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER,
    GAA_FLAG_SKIP_FRIENDLY_NAME, GAA_FLAG_SKIP_MULTICAST, IF_TYPE_IEEE80211,
    IP_ADAPTER_ADDRESSES_LH,
};
use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_UNSPEC, SOCKADDR_IN};
use windows_sys::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};
use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
};
use windows_sys::Win32::System::SystemInformation::GetSystemFirmwareTable;

use crate::win_util::{
    decode_reg_memory_bytes, from_wide_nul_terminated, reg_enum_subkeys, reg_open_key,
    reg_query_raw, reg_read_string, reg_subkey_count, ComGuard, ThreadErrorModeGuard,
};

const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
const DRIVE_REMOTE: u32 = 4;
const DRIVE_CDROM: u32 = 5;
const DRIVE_RAMDISK: u32 = 6;

const IF_TYPE_WWANPP: u32 = 243;
const IF_TYPE_WWANPP2: u32 = 244;

const PORTABLE_CHASSIS: &[u32] = &[8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32];
const DESKTOP_CHASSIS: &[u32] = &[3, 4, 5, 6, 7, 13, 15, 35];

// {4d36e968-e325-11ce-bfc1-08002be10318} - GUID_DEVCLASS_DISPLAY
const GUID_DEVCLASS_DISPLAY: GUID = GUID {
    data1: 0x4d36_e968,
    data2: 0xe325,
    data3: 0x11ce,
    data4: [0xbf, 0xc1, 0x08, 0x00, 0x2b, 0xe1, 0x03, 0x18],
};

struct DevInfoGuard(HDEVINFO);

impl Drop for DevInfoGuard {
    fn drop(&mut self) {
        if self.0 != 0 && self.0 != -1 {
            unsafe {
                SetupDiDestroyDeviceInfoList(self.0);
            }
        }
    }
}

fn drive_type_label(kind: u32) -> &'static str {
    match kind {
        DRIVE_FIXED => "Fixed",
        DRIVE_REMOVABLE => "Removable",
        DRIVE_REMOTE => "Network",
        DRIVE_CDROM => "CDRom",
        DRIVE_RAMDISK => "Ram",
        _ => "Unknown",
    }
}

fn collect_drives() -> Result<Vec<JsonValue>, String> {
    let _guard = ThreadErrorModeGuard::suppress_media_dialogs();
    let mask = unsafe { GetLogicalDrives() };
    if mask == 0 {
        return Err("drives-unavailable".to_owned());
    }
    let mut drives = Vec::new();
    for bit in 0..26u8 {
        if (mask & (1u32 << bit)) == 0 {
            continue;
        }
        let letter_byte = b'A' + bit;
        let letter = (letter_byte as char).to_string();
        let root = [u16::from(letter_byte), u16::from(b':'), u16::from(b'\\'), 0];
        let kind = unsafe { GetDriveTypeW(root.as_ptr()) };
        let kind_label = drive_type_label(kind);

        let mut obj = Map::new();
        obj.insert("letter".to_owned(), json!(letter));
        obj.insert("type".to_owned(), json!(kind_label));

        // Do not probe disconnected network shares; sortDrives only counts Network drives.
        if kind == DRIVE_REMOTE {
            obj.insert("ready".to_owned(), json!(false));
            drives.push(JsonValue::Object(obj));
            continue;
        }

        // Pass NULL for volume name and serial number so neither is ever queried.
        let mut fs_buf = [0u16; 64];
        let vol_ok = unsafe {
            GetVolumeInformationW(
                root.as_ptr(),
                ptr::null_mut(),
                0,
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                fs_buf.as_mut_ptr(),
                fs_buf.len() as u32,
            ) != 0
        };
        let mut free_avail = 0u64;
        let mut total_bytes = 0u64;
        let space_ok = if vol_ok {
            unsafe {
                GetDiskFreeSpaceExW(
                    root.as_ptr(),
                    &mut free_avail,
                    &mut total_bytes,
                    ptr::null_mut(),
                ) != 0
            }
        } else {
            false
        };

        if vol_ok && space_ok {
            let fs_name = from_wide_nul_terminated(&fs_buf);
            obj.insert("ready".to_owned(), json!(true));
            obj.insert("fs".to_owned(), json!(fs_name));
            obj.insert("size".to_owned(), json!(total_bytes));
            obj.insert("free".to_owned(), json!(free_avail));
        } else {
            obj.insert("ready".to_owned(), json!(false));
        }
        drives.push(JsonValue::Object(obj));
    }
    Ok(drives)
}

/// Parses SMBIOS Type 3 (System Enclosure) chassis types from a raw RSMB firmware table.
pub fn parse_smbios_chassis(raw: &[u8]) -> Vec<u32> {
    if raw.len() < 8 {
        return Vec::new();
    }
    let table_len = u32::from_le_bytes([raw[4], raw[5], raw[6], raw[7]]) as usize;
    let table_end = 8usize.saturating_add(table_len).min(raw.len());
    let table = &raw[8..table_end];

    let mut chassis = Vec::new();
    let mut pos = 0usize;
    while pos + 4 <= table.len() {
        let struct_type = table[pos];
        let struct_len = table[pos + 1] as usize;
        if struct_len < 4 || pos + struct_len > table.len() {
            break;
        }
        if struct_type == 3 && struct_len >= 6 {
            // Bit 7 is the Chassis Lock flag; lower 7 bits are the SMBIOS chassis type code.
            let code = u32::from(table[pos + 5] & 0x7F);
            if code > 0 {
                chassis.push(code);
            }
        }
        if struct_type == 127 {
            break;
        }
        let mut p = pos + struct_len;
        while p + 1 < table.len() && !(table[p] == 0 && table[p + 1] == 0) {
            p += 1;
        }
        if p + 1 >= table.len() {
            break;
        }
        pos = p + 2;
    }
    chassis
}

pub fn derive_pc_type(chassis: &[u32]) -> u32 {
    if chassis.iter().any(|c| PORTABLE_CHASSIS.contains(c)) {
        2
    } else if chassis.iter().any(|c| DESKTOP_CHASSIS.contains(c)) {
        1
    } else {
        0
    }
}

fn read_smbios_chassis() -> Vec<u32> {
    // 'RSMB' multi-character constant in Win32 GetSystemFirmwareTable = 0x52534D42.
    let rsmb = u32::from_be_bytes(*b"RSMB");
    let needed = unsafe { GetSystemFirmwareTable(rsmb, 0, ptr::null_mut(), 0) };
    if !(8..=4 * 1024 * 1024).contains(&needed) {
        return Vec::new();
    }
    let mut buf = vec![0u8; needed as usize];
    let written = unsafe { GetSystemFirmwareTable(rsmb, 0, buf.as_mut_ptr().cast(), needed) };
    if written < 8 || written > needed {
        return Vec::new();
    }
    parse_smbios_chassis(&buf[..written as usize])
}

fn read_battery_count() -> Option<u32> {
    let mut status: SYSTEM_POWER_STATUS = unsafe { zeroed() };
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return None;
    }
    // 128 = no system battery, 255 = unknown status.
    if (status.BatteryFlag & 128) == 0 && status.BatteryFlag != 255 {
        Some(1)
    } else {
        Some(0)
    }
}

fn read_net_winrt() -> Option<JsonValue> {
    // Hold an explicit MTA reference across the WinRT call so a concurrent COM worker
    // calling CoUninitialize() cannot tear down the implicit MTA mid-call.
    let _com = ComGuard::init().ok()?;
    match NetworkInformation::GetInternetConnectionProfile() {
        Ok(profile) => {
            let wlan = profile.IsWlanConnectionProfile().unwrap_or(false);
            let wwan = profile.IsWwanConnectionProfile().unwrap_or(false);
            let cost = profile
                .GetConnectionCost()
                .and_then(|c| c.NetworkCostType())
                .ok()
                .map(|ct| match ct {
                    NetworkCostType::Unrestricted => "Unrestricted",
                    NetworkCostType::Fixed => "Fixed",
                    NetworkCostType::Variable => "Variable",
                    _ => "Unknown",
                });
            Some(json!({
                "wlan": wlan,
                "wwan": wwan,
                "cost": cost,
            }))
        }
        Err(err) => {
            // In windows-rs, a WinRT method returning a null COM pointer with S_OK maps to Error::empty() (code == S_OK).
            if err.code().is_ok() {
                Some(json!({ "offline": true }))
            } else {
                None
            }
        }
    }
}

fn read_net_iphelper() -> Option<JsonValue> {
    // Pure local routing table lookup (sends no network packets).
    let mut dest: SOCKADDR_IN = unsafe { zeroed() };
    dest.sin_family = AF_INET;
    dest.sin_port = 53u16.to_be();
    dest.sin_addr.S_un.S_addr = u32::from_ne_bytes([8, 8, 8, 8]);
    let mut best_if: u32 = 0;
    let route_err = unsafe { GetBestInterfaceEx((&mut dest as *mut SOCKADDR_IN).cast(), &mut best_if) };
    if route_err != 0 {
        return Some(json!({ "offline": true }));
    }

    let flags = GAA_FLAG_SKIP_ANYCAST
        | GAA_FLAG_SKIP_MULTICAST
        | GAA_FLAG_SKIP_DNS_SERVER
        | GAA_FLAG_SKIP_FRIENDLY_NAME;
    let mut size = 16 * 1024u32;
    let mut buf = vec![0u8; size as usize];
    for _ in 0..3 {
        let rc = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC as u32,
                flags,
                ptr::null(),
                buf.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if rc == 0 {
            let mut cur = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
            while !cur.is_null() {
                let adapter = unsafe { &*cur };
                let if_index = unsafe { adapter.Anonymous1.Anonymous.IfIndex };
                if if_index == best_if || adapter.Ipv6IfIndex == best_if {
                    let wlan = adapter.IfType == IF_TYPE_IEEE80211;
                    let wwan = adapter.IfType == IF_TYPE_WWANPP || adapter.IfType == IF_TYPE_WWANPP2;
                    return Some(json!({
                        "wlan": wlan,
                        "wwan": wwan,
                        "cost": JsonValue::Null,
                    }));
                }
                cur = adapter.Next;
            }
            return Some(json!({ "wlan": false, "wwan": false, "cost": JsonValue::Null }));
        }
        if rc == ERROR_BUFFER_OVERFLOW && size <= 4 * 1024 * 1024 {
            buf.resize(size as usize, 0);
        } else {
            return None;
        }
    }
    None
}

pub fn profile_light() -> Result<JsonValue, String> {
    let drives = collect_drives()?;
    let chassis = read_smbios_chassis();
    let pc_type = derive_pc_type(&chassis);
    let battery = read_battery_count();

    let (build, display) = match reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion",
        KEY_READ | KEY_WOW64_64KEY,
    ) {
        Ok(k) => {
            let b = reg_read_string(k.0, "CurrentBuildNumber")
                .and_then(|s| s.trim().parse::<u32>().ok())
                .unwrap_or(0);
            let d = reg_read_string(k.0, "DisplayVersion").unwrap_or_default();
            (b, d)
        }
        Err(_) => (0, String::new()),
    };

    let arch = reg_open_key(
        HKEY_LOCAL_MACHINE,
        "SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment",
        KEY_READ | KEY_WOW64_64KEY,
    )
    .ok()
    .and_then(|k| reg_read_string(k.0, "PROCESSOR_ARCHITECTURE"))
    .unwrap_or_default();

    let wsl = match reg_open_key(
        HKEY_CURRENT_USER,
        "Software\\Microsoft\\Windows\\CurrentVersion\\Lxss",
        KEY_READ,
    ) {
        Ok(k) => reg_subkey_count(k.0).unwrap_or(0),
        Err(e) if e == ERROR_FILE_NOT_FOUND => 0,
        Err(_) => 0,
    };

    let net = read_net_winrt().or_else(read_net_iphelper);

    Ok(json!({
        "drives": drives,
        "pcType": pc_type,
        "battery": battery,
        "chassis": chassis,
        "build": build,
        "display": display,
        "arch": arch,
        "wsl": wsl,
        "net": net,
    }))
}

fn present_display_pnp_ids_setupapi() -> Vec<String> {
    let raw = unsafe {
        SetupDiGetClassDevsW(
            &GUID_DEVCLASS_DISPLAY,
            ptr::null(),
            ptr::null_mut(),
            DIGCF_PRESENT,
        )
    };
    if raw == 0 || raw == -1 {
        return Vec::new();
    }
    let guard = DevInfoGuard(raw);
    let mut ids = Vec::new();
    let mut idx = 0u32;
    let mut buf = vec![0u16; 512];
    loop {
        let mut info: SP_DEVINFO_DATA = unsafe { zeroed() };
        info.cbSize = size_of::<SP_DEVINFO_DATA>() as u32;
        if unsafe { SetupDiEnumDeviceInfo(guard.0, idx, &mut info) } == 0 {
            break;
        }
        let mut req = 0u32;
        if unsafe {
            SetupDiGetDeviceInstanceIdW(
                guard.0,
                &info,
                buf.as_mut_ptr(),
                buf.len() as u32,
                &mut req,
            )
        } != 0
        {
            let id = from_wide_nul_terminated(&buf).to_ascii_lowercase();
            if !id.is_empty() {
                ids.push(id);
            }
        }
        idx += 1;
        if idx > 64 {
            break;
        }
    }
    ids
}

fn present_display_pnp_ids_enum_display() -> Vec<String> {
    let mut seen = HashSet::new();
    let mut ids = Vec::new();
    let mut idx = 0u32;
    loop {
        let mut dev: DISPLAY_DEVICEW = unsafe { zeroed() };
        dev.cb = size_of::<DISPLAY_DEVICEW>() as u32;
        if unsafe { EnumDisplayDevicesW(ptr::null(), idx, &mut dev, 0) } == 0 {
            break;
        }
        idx += 1;
        if (dev.StateFlags & DISPLAY_DEVICE_MIRRORING_DRIVER) != 0 {
            continue;
        }
        let id = from_wide_nul_terminated(&dev.DeviceID).to_ascii_lowercase();
        if !id.is_empty() && seen.insert(id.clone()) {
            ids.push(id);
        }
        if idx > 128 {
            break;
        }
    }
    ids
}

pub fn profile_slow() -> Result<JsonValue, String> {
    let mut ids = present_display_pnp_ids_setupapi();
    if ids.is_empty() {
        ids = present_display_pnp_ids_enum_display();
    }

    let class_path =
        "SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}";
    let mut memory: Vec<u64> = Vec::new();

    if let Ok(class_key) = reg_open_key(HKEY_LOCAL_MACHINE, class_path, KEY_READ | KEY_WOW64_64KEY) {
        for sub in reg_enum_subkeys(class_key.0) {
            if sub.len() != 4 || !sub.bytes().all(|b| b.is_ascii_digit()) {
                continue;
            }
            let Ok(sub_key) = reg_open_key(class_key.0, &sub, KEY_READ | KEY_WOW64_64KEY) else {
                continue;
            };
            let matching = reg_read_string(sub_key.0, "MatchingDeviceId")
                .unwrap_or_default()
                .to_ascii_lowercase();
            if matching.is_empty() || !ids.iter().any(|id| id.starts_with(&matching)) {
                continue;
            }
            let raw_mem = reg_query_raw(sub_key.0, "HardwareInformation.qwMemorySize")
                .or_else(|| reg_query_raw(sub_key.0, "HardwareInformation.MemorySize"));
            let bytes = raw_mem
                .and_then(|(ty, data)| decode_reg_memory_bytes(ty, &data))
                .unwrap_or(0);
            memory.push(bytes);
        }
    }

    Ok(json!({
        "adapters": ids.len(),
        "memory": memory,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_smbios_type3_chassis_and_derives_pc_type() {
        // Construct a synthetic RawSMBIOSData table:
        // Header (8 bytes) + Type 0 (len 4, 0 strings -> \0\0) + Type 3 (len 6, type 0x8A = 10|lock, 1 string "A\0\0") + Type 127
        let mut table = Vec::new();
        // Type 0
        table.extend_from_slice(&[0, 4, 0, 0, 0, 0]);
        // Type 3 with chassis type 10 (Notebook) + lock bit 0x80
        table.extend_from_slice(&[3, 6, 1, 0, 1, 0x8A]);
        table.extend_from_slice(b"Dell\0\0");
        // Type 127 End-of-Table
        table.extend_from_slice(&[127, 4, 2, 0, 0, 0]);

        let mut raw = vec![0, 3, 2, 0];
        raw.extend_from_slice(&(table.len() as u32).to_le_bytes());
        raw.extend_from_slice(&table);

        let chassis = parse_smbios_chassis(&raw);
        assert_eq!(chassis, vec![10]);
        assert_eq!(derive_pc_type(&chassis), 2);
        assert_eq!(derive_pc_type(&[3]), 1);
        assert_eq!(derive_pc_type(&[]), 0);
    }
}
