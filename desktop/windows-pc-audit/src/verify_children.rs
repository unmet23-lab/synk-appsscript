//! Check for remaining children of a verification command without starting WMI.
use crate::win_util::OwnedHandle;
use serde_json::{json, Map, Value};
use std::{
    collections::HashMap,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle as JobHandle},
    ptr,
    sync::{LazyLock, Mutex},
};
use windows_sys::Win32::System::{
    JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicAccountingInformation,
        QueryInformationJobObject, TerminateJobObject, JOBOBJECT_BASIC_ACCOUNTING_INFORMATION,
    },
    Threading::{GetCurrentProcessId, PROCESS_SET_QUOTA, PROCESS_TERMINATE},
};

use std::mem::size_of;
use windows_sys::Wdk::System::Threading::{NtQueryInformationProcess, ProcessBasicInformation};
use windows_sys::Win32::{
    Foundation::{GetLastError, ERROR_NO_MORE_FILES, FILETIME},
    System::{
        Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        },
        Threading::{
            GetProcessTimes, OpenProcess, PROCESS_BASIC_INFORMATION,
            PROCESS_QUERY_LIMITED_INFORMATION,
        },
    },
};

fn created(handle: &OwnedHandle) -> Result<u64, String> {
    let [mut birth, mut exit, mut kernel, mut user] = [FILETIME::default(); 4];
    if unsafe { GetProcessTimes(handle.0, &mut birth, &mut exit, &mut kernel, &mut user) } == 0 {
        return Err("child-time".into());
    }
    let ticks = u64::from(birth.dwHighDateTime) << 32 | u64::from(birth.dwLowDateTime);
    Ok(ticks.saturating_sub(116_444_736_000_000_000) / 10_000)
}

// Query the same kernel object we may later assign to the job. A snapshot
// plus a second OpenProcess could describe a different owner of a reused PID.
fn direct_child(child: &OwnedHandle) -> bool {
    let mut info = PROCESS_BASIC_INFORMATION::default();
    let status = unsafe {
        NtQueryInformationProcess(
            child.0,
            ProcessBasicInformation,
            (&mut info as *mut PROCESS_BASIC_INFORMATION).cast(),
            size_of::<PROCESS_BASIC_INFORMATION>() as u32,
            ptr::null_mut(),
        )
    };
    status == 0 && info.InheritedFromUniqueProcessId == unsafe { GetCurrentProcessId() } as usize
}

pub fn list(parent: u32, since_ms: u64) -> Result<Vec<u32>, String> {
    if parent == 0 {
        return Err("invalid-parent".into());
    }
    let snap = OwnedHandle::from_raw(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) })
        .ok_or("child-snapshot")?;
    let mut row = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    if unsafe { Process32FirstW(snap.0, &mut row) } == 0 {
        return Err("child-list".into());
    }
    let mut pids = Vec::new();
    loop {
        if row.th32ParentProcessID == parent {
            // A sibling can already be gone, or require elevated rights.
            let handle = OwnedHandle::from_raw(unsafe {
                OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, row.th32ProcessID)
            });
            if handle
                .as_ref()
                .map(created)
                .transpose()?
                .is_some_and(|ms| ms >= since_ms)
            {
                pids.push(row.th32ProcessID);
            }
        }
        if unsafe { Process32NextW(snap.0, &mut row) } == 0 {
            return if unsafe { GetLastError() } == ERROR_NO_MORE_FILES {
                Ok(pids)
            } else {
                Err("child-list".into())
            };
        }
    }
}

// A subprocess launched for verification can detach descendants and close all
// pipes. Only assign a freshly spawned *direct child* to an anonymous job.
// Never target an arbitrary PID for termination, even if a PID is recycled.
static JOBS: LazyLock<Mutex<HashMap<u32, JobHandle>>> = LazyLock::new(Default::default);

pub fn job(params: &Map<String, Value>) -> Result<Value, String> {
    let pid = params
        .get("pid")
        .and_then(Value::as_u64)
        .and_then(|n| u32::try_from(n).ok())
        .ok_or("invalid-pid")?;
    let op = params
        .get("op")
        .and_then(Value::as_str)
        .ok_or("invalid-job")?;
    if op == "attach" {
        let since = params
            .get("sinceMs")
            .and_then(Value::as_u64)
            .ok_or("invalid-since")?;
        let Some(child) = OwnedHandle::from_raw(unsafe {
            OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION,
                0,
                pid,
            )
        }) else {
            return Ok(json!(false));
        };
        if !direct_child(&child) || created(&child)? < since {
            return Ok(json!(false));
        }
        let handle = unsafe { CreateJobObjectW(ptr::null(), ptr::null()) };
        if handle.is_null() {
            return Ok(json!(false));
        }
        let guard = unsafe { JobHandle::from_raw_handle(handle) };
        let mut jobs = JOBS.lock().unwrap_or_else(|e| e.into_inner());
        if jobs.contains_key(&pid) || unsafe { AssignProcessToJobObject(handle, child.0) } == 0 {
            return Ok(json!(false));
        }
        jobs.insert(pid, guard);
        return Ok(json!(true));
    }
    let mut jobs = JOBS.lock().unwrap_or_else(|e| e.into_inner());
    if op == "close" {
        jobs.remove(&pid);
        return Ok(json!(true));
    }
    let job = jobs.get(&pid).ok_or("unknown-job")?.as_raw_handle();
    if op == "stop" {
        return Ok(json!(unsafe { TerminateJobObject(job, 1) } != 0));
    }
    if op != "active" {
        return Err("invalid-job".into());
    }
    let mut status = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
    if unsafe {
        QueryInformationJobObject(
            job,
            JobObjectBasicAccountingInformation,
            (&mut status as *mut JOBOBJECT_BASIC_ACCOUNTING_INFORMATION).cast(),
            size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32,
            ptr::null_mut(),
        )
    } == 0
    {
        return Err("job-status".into());
    }
    Ok(json!(status.ActiveProcesses > 0))
}
