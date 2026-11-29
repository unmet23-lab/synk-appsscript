use serde_json::{json, Value};
use std::collections::HashMap;
use std::error::Error;
use std::mem::size_of;
use windows::core::{Owned, PWSTR};
use windows::Wdk::System::Threading::{NtQueryInformationProcess, ProcessIoPriority};
use windows::Win32::Foundation::{ERROR_NO_MORE_FILES, FILETIME, HANDLE};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION,
};

// windows-rs exposes the query but does not expose this ntdll setter.
#[link(name = "ntdll")]
extern "system" {
    fn NtSetInformationProcess(
        handle: HANDLE,
        class: i32,
        information: *const u32,
        length: u32,
    ) -> i32;
}

fn process_image(handle: HANDLE) -> Option<String> {
    let mut path = vec![0u16; 32768];
    let mut length = path.len() as u32;
    unsafe {
        QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(path.as_mut_ptr()),
            &mut length,
        )
        .ok()?;
    }
    Some(String::from_utf16_lossy(&path[..length as usize]))
}

fn creation_time(handle: HANDLE) -> Option<u64> {
    let mut times = [FILETIME::default(); 4];
    let [created, exited, kernel, user] = &mut times;
    unsafe { GetProcessTimes(handle, created, exited, kernel, user) }.ok()?;
    Some((u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime))
}

fn ancestors(mut pid: u32) -> Result<Value, Box<dyn Error>> {
    let snapshot = unsafe { Owned::new(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?) };
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut processes = HashMap::new();
    unsafe { Process32FirstW(*snapshot, &mut entry)? };
    loop {
        let end = entry
            .szExeFile
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(entry.szExeFile.len());
        processes.insert(
            entry.th32ProcessID,
            (
                entry.th32ParentProcessID,
                String::from_utf16_lossy(&entry.szExeFile[..end]),
            ),
        );
        match unsafe { Process32NextW(*snapshot, &mut entry) } {
            Ok(()) => {}
            Err(e) if e.code() == ERROR_NO_MORE_FILES.to_hresult() => break,
            Err(e) => return Err(e.into()),
        }
    }

    let mut result = Vec::new();
    let mut child_created = None;
    // The hook asks for at most eight ancestors, including its own process.
    while result.len() < 8 && pid != 0 {
        let Some((parent, name)) = processes.remove(&pid) else {
            break;
        };
        let handle = unsafe {
            OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).map(|h| Owned::new(h))
        }
        .ok();
        let created = handle.as_ref().and_then(|h| creation_time(**h));
        if matches!((created, child_created), (Some(parent), Some(child)) if parent > child) {
            break; // The original parent exited and Windows reused its PID.
        }
        let image = handle.as_ref().and_then(|h| process_image(**h));
        result.push(json!({"ProcessId": pid, "ParentProcessId": parent, "Name": name, "ExecutablePath": image}));
        child_created = created;
        pid = parent;
    }
    Ok(Value::Array(result))
}

fn swap_io(pid: u32, from: u32, to: u32) -> bool {
    // Compare and set on the same handle, using the same rights as the PS fallback.
    let Ok(handle) = (unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_INFORMATION,
            false,
            pid,
        )
        .map(|h| Owned::new(h))
    }) else {
        return false;
    };
    let length = size_of::<u32>() as u32;
    let mut current = 0u32;
    let mut returned = 0u32;
    let status = unsafe {
        NtQueryInformationProcess(
            *handle,
            ProcessIoPriority,
            (&mut current as *mut u32).cast(),
            length,
            &mut returned,
        )
    };
    status.0 == 0
        && returned == length
        && current == from
        && unsafe { NtSetInformationProcess(*handle, ProcessIoPriority.0, &to, length) == 0 }
}

pub fn run(command: &str, input: Value) -> Result<Value, Box<dyn Error>> {
    match command {
        "ancestors" => {
            let pid: u32 = serde_json::from_value(input["pid"].clone())?;
            if pid == 0 {
                return Err("expected a positive process ID".into());
            }
            ancestors(pid)
        }
        "io-priority" => {
            let low: Vec<u32> = serde_json::from_value(input["low"].clone())?;
            let normal: Vec<u32> = serde_json::from_value(input["normal"].clone())?;
            let n = low
                .into_iter()
                .filter(|&pid| pid != 0 && swap_io(pid, 2, 1))
                .count();
            let u = normal
                .into_iter()
                .filter(|&pid| pid != 0 && swap_io(pid, 1, 2))
                .count();
            Ok(json!({ "n": n, "u": u }))
        }
        _ => Err("unknown priority command".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ancestry_starts_with_the_requesting_process() {
        let pid = std::process::id();
        let result = run("ancestors", json!({"pid": pid})).unwrap();
        let rows = result.as_array().unwrap();
        assert!(!rows.is_empty() && rows.len() <= 8);
        assert_eq!(rows[0]["ProcessId"], pid);
        assert!(rows[0]["ExecutablePath"].is_string());
        for pair in rows.windows(2) {
            assert_eq!(pair[0]["ParentProcessId"], pair[1]["ProcessId"]);
        }
    }

    #[test]
    fn invalid_ids_and_lists_are_rejected_before_setting_priority() {
        assert!(run("ancestors", json!({"pid": 0})).is_err());
        assert!(run("io-priority", json!({"low": [], "normal": [-1]})).is_err());
        assert_eq!(
            run("io-priority", json!({"low": [], "normal": []})).unwrap(),
            json!({"n": 0, "u": 0})
        );
    }
}
