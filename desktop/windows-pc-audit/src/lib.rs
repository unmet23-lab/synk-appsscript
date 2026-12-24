//! Solio desktop Windows PC audit & backup detection native N-API addon.
//! Replaces PowerShell subprocess invocations with direct Win32/COM/WinRT calls.
mod authenticode;
mod backup;
mod dacl;
mod fast_scan;
mod file_handle;
mod inventory;
mod profile;
mod security;
mod setup;
mod startup;
mod verify_children;
mod win_util;
mod winlock;

use desktop_napi_common::{self as napi, Env, Value};

/// # Safety
/// Node supplies the current environment and exports when loading this DLL.
#[no_mangle]
pub unsafe extern "C" fn napi_register_module_v1(env: Env, exports: Value) -> Value {
    napi::register_json(env, exports, dispatch_command, |input| {
        // Register before launching the thread, so even an immediate abort is observed.
        let guard = register_cancel_from_input(&input);
        Box::new(move || dispatch(&input, guard.as_ref().map(|g| &g.flag), true))
    })
}

use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, OnceLock,
};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{json, Value as JsonValue};

const MAX_TIMEOUT_MS: u64 = 120_000;
const MAX_CANCEL_ENTRIES: usize = 128;

static CANCEL_REGISTRY: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();

fn cancel_map() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    CANCEL_REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(crate) struct CancelGuard {
    id: String,
    pub(crate) flag: Arc<AtomicBool>,
}

impl Drop for CancelGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = cancel_map().lock() {
            if let Some(existing) = map.get(&self.id) {
                if Arc::ptr_eq(existing, &self.flag) {
                    map.remove(&self.id);
                }
            }
        }
    }
}

/// Lightweight JSON plain-string extractor for a top-level key without deserializing huge arrays
/// like `knownFiles` on the JS main thread. Searches from the end when `from_end` is true.
fn extract_plain_json_string<'a>(input: &'a str, key: &str, from_end: bool) -> Option<&'a str> {
    let bytes = input.as_bytes();
    let needle = format!("\"{key}\"");
    let pos = if from_end {
        input.rfind(&needle)?
    } else {
        input.find(&needle)?
    };
    let mut i = pos + needle.len();
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || bytes[i] != b':' {
        return None;
    }
    i += 1;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || bytes[i] != b'"' {
        return None;
    }
    let start = i + 1;
    let mut j = start;
    while j < bytes.len() {
        if bytes[j] == b'\\' {
            return None;
        }
        if bytes[j] == b'"' {
            return Some(&input[start..j]);
        }
        j += 1;
    }
    None
}

/// Registers a cooperative cancellation flag synchronously on the JS main thread BEFORE
/// spawning the dedicated OS worker thread so immediate `cancel` calls never race worker start.
/// Skips registration for `cmd == "cancel"` itself and avoids full JSON deserialization on main thread.
pub(crate) fn register_cancel_from_input(input: &str) -> Option<CancelGuard> {
    if !input.contains("\"cancelId\"") {
        return None;
    }
    if extract_plain_json_string(input, "cmd", false) == Some("cancel")
        || extract_plain_json_string(input, "cmd", true) == Some("cancel")
    {
        return None;
    }
    let id = extract_plain_json_string(input, "cancelId", true)?;
    if id.is_empty() || id.len() > 128 {
        return None;
    }
    let flag = Arc::new(AtomicBool::new(false));
    let mut map = cancel_map().lock().unwrap_or_else(|e| e.into_inner());
    if map.len() >= MAX_CANCEL_ENTRIES || map.contains_key(id) {
        return None;
    }
    map.insert(id.to_owned(), Arc::clone(&flag));
    Some(CancelGuard {
        id: id.to_owned(),
        flag,
    })
}

pub(crate) fn trigger_cancel(id: &str) -> bool {
    let map = cancel_map().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(flag) = map.get(id) {
        flag.store(true, Ordering::Release);
        true
    } else {
        false
    }
}

#[derive(Deserialize)]
struct CommandRequest {
    cmd: String,
    #[serde(default)]
    key: Option<String>,
    #[serde(default)]
    paths: Option<Vec<String>>,
    #[serde(default, rename = "timeoutMs")]
    timeout_ms: Option<u64>,
    #[serde(default, rename = "cancelId")]
    cancel_id: Option<String>,
    #[serde(flatten)]
    extra: serde_json::Map<String, JsonValue>,
}

pub(crate) fn dispatch_command(input: &str) -> String {
    dispatch(input, None, false)
}

fn dispatch(input: &str, cancel: Option<&Arc<AtomicBool>>, asynchronous: bool) -> String {
    let req: CommandRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(_) => return json!({ "ok": false, "error": "invalid-json" }).to_string(),
    };

    if req.cmd == "cancel" {
        return match req.cancel_id.as_deref() {
            Some(id) if !id.is_empty() => {
                json!({ "ok": true, "data": { "cancelled": trigger_cancel(id) } }).to_string()
            }
            _ => json!({ "ok": false, "error": "missing-cancel-id" }).to_string(),
        };
    }

    if cancel.is_some_and(|c| c.load(Ordering::Acquire)) {
        return json!({ "ok": false, "error": "cancelled" }).to_string();
    }

    let deadline = req
        .timeout_ms
        .map(|ms| Instant::now() + Duration::from_millis(ms.min(MAX_TIMEOUT_MS)));
    if authenticode::deadline_exceeded(deadline) {
        return json!({ "ok": false, "error": "timeout" }).to_string();
    }

    // Large scans, access changes, file I/O and installer waits must never
    // be dispatched on the thread that services the Electron event loop.
    if !asynchronous
        && (matches!(
            req.cmd.as_str(),
            "harness_fast_inventory" | "dacl_restrict_current_user"
        ) || (req.cmd.starts_with("winlock_") && req.cmd != "winlock_release"))
    {
        return json!({"ok":false, "error":"async-required"}).to_string();
    }

    if req.cmd == "harness_fast_inventory" {
        let root = req
            .extra
            .get("root")
            .and_then(JsonValue::as_str)
            .unwrap_or_default();
        return match inventory::scan(root, deadline, cancel.map(Arc::as_ref)) {
            Ok(snapshot) => {
                let body = serde_json::to_string(&snapshot).expect("serializable inventory");
                format!(r#"{{"ok":true,"data":{body}}}"#)
            }
            Err(error) => json!({"ok":false,"error":error}).to_string(),
        };
    }

    let outcome: Result<JsonValue, String> = match req.cmd.as_str() {
        "winlock_acquire" | "winlock_release" | "winlock_write" | "winlock_read"
        | "winlock_stat" => {
            winlock::dispatch(&req.cmd, &req.extra, deadline, cancel.map(Arc::as_ref))
        }
        "winlock_setup_start" => winlock::setup_start(&req.extra),
        "winlock_setup_wait" => winlock::setup_wait(&req.extra, deadline, cancel.map(Arc::as_ref)),
        "dacl_restrict_current_user" => {
            let path = req
                .extra
                .get("path")
                .and_then(JsonValue::as_str)
                .unwrap_or_default();
            dacl::restrict_current_user(path)
                .map(|_| JsonValue::Bool(true))
                .map_err(str::to_owned)
        }
        "harness_verify_job" => verify_children::job(&req.extra),
        "harness_verify_children" => match (
            req.extra
                .get("pid")
                .and_then(JsonValue::as_u64)
                .and_then(|n| u32::try_from(n).ok()),
            req.extra.get("sinceMs").and_then(JsonValue::as_u64),
        ) {
            (Some(pid), Some(since)) => verify_children::list(pid, since).map(|pids| json!(pids)),
            _ => Err("invalid-request".into()),
        },
        "profile_light" => profile::profile_light(),
        "profile_slow" => profile::profile_slow(),
        "uninstall_key" => match req.key.as_deref() {
            Some(k) => backup::read_uninstall_key(k),
            None => Err("missing-key".to_owned()),
        },
        "security_ports" => security::security_ports(),
        "security_screen_lock" => security::security_screen_lock(),
        "security_sleep" => security::security_sleep(),
        "security_firewall" => security::security_firewall(),
        "security_encryption" => security::security_encryption(),
        "security_updates" => security::security_updates(),
        "verify_authenticode" => match req.paths.as_deref() {
            Some(paths) => authenticode::verify_authenticode_batch(paths, deadline),
            None => Err("missing-paths".to_owned()),
        },
        "startup_run_keys" => startup::read_startup_run_keys(deadline),
        "office_scan_jsonl" => match serde_json::from_value::<fast_scan::OfficeScanRequest>(
            JsonValue::Object(req.extra),
        ) {
            Ok(scan_req) => fast_scan::office_scan_jsonl(scan_req, deadline, cancel),
            Err(_) => Err("invalid-request".to_owned()),
        },
        _ => Err("unknown-command".to_owned()),
    };

    match outcome {
        Ok(data) => json!({ "ok": true, "data": data }).to_string(),
        Err(error) => json!({ "ok": false, "error": error }).to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_json_and_unknown_commands() {
        let bad: JsonValue = serde_json::from_str(&dispatch_command("{not json")).unwrap();
        assert_eq!(bad["ok"], false);
        assert_eq!(bad["error"], "invalid-json");

        let unknown: JsonValue =
            serde_json::from_str(&dispatch_command(r#"{"cmd":"nonexistent"}"#)).unwrap();
        assert_eq!(unknown["ok"], false);
        assert_eq!(unknown["error"], "unknown-command");

        // The token usage scanner was removed with the Solio per-model token feature (2026-12-18).
        let removed: JsonValue =
            serde_json::from_str(&dispatch_command(r#"{"cmd":"token_scan_jsonl","jobs":[]}"#))
                .unwrap();
        assert_eq!(removed["error"], "unknown-command");

        let timed_out: JsonValue = serde_json::from_str(&dispatch_command(
            r#"{"cmd":"startup_run_keys","timeoutMs":0}"#,
        ))
        .unwrap();
        assert_eq!(timed_out["ok"], false);
        assert_eq!(timed_out["error"], "timeout");
    }

    #[test]
    fn a_setup_check_keeps_the_time_limit_of_its_request() {
        // Reading the whole test program takes far longer than this.
        let path = std::env::current_exe().unwrap();
        let request = json!({"cmd":"winlock_acquire","kind":"setup","path":path,"timeoutMs":1});
        let reply: JsonValue =
            serde_json::from_str(&dispatch(&request.to_string(), None, true)).unwrap();
        assert_eq!(reply, json!({"ok":false,"error":"timeout"}));
    }

    #[test]
    fn live_smoke_all_commands() {
        for cmd in [
            r#"{"cmd":"profile_light"}"#,
            r#"{"cmd":"profile_slow"}"#,
            r#"{"cmd":"security_ports"}"#,
            r#"{"cmd":"security_screen_lock"}"#,
            r#"{"cmd":"security_sleep"}"#,
            r#"{"cmd":"security_firewall"}"#,
            r#"{"cmd":"startup_run_keys"}"#,
        ] {
            let parsed: JsonValue = serde_json::from_str(&dispatch_command(cmd)).unwrap();
            assert_eq!(parsed["ok"], true, "failed cmd {cmd}: {parsed}");
        }

        // uninstall_key rejects non-allowlisted key
        let bad_key: JsonValue = serde_json::from_str(&dispatch_command(
            r#"{"cmd":"uninstall_key","key":"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run"}"#,
        ))
        .unwrap();
        assert_eq!(bad_key["ok"], false);

        // uninstall_key returns {} for missing allowlisted key
        let missing_key: JsonValue = serde_json::from_str(&dispatch_command(
            r#"{"cmd":"uninstall_key","key":"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\__SYNK_DOES_NOT_EXIST_TEST__"}"#,
        ))
        .unwrap();
        assert_eq!(missing_key["ok"], true);
        assert_eq!(missing_key["data"], json!({}));

        // verify_authenticode on dynamic System32 notepad.exe + missing file
        let sys_dir =
            win_util::system_directory().unwrap_or_else(|| "C:\\Windows\\System32".to_owned());
        let notepad = format!("{}\\notepad.exe", sys_dir.trim_end_matches('\\'));
        let missing = format!(
            "{}\\__definitely_missing__.exe",
            sys_dir.trim_end_matches('\\')
        );
        let auth_req =
            json!({ "cmd": "verify_authenticode", "paths": [notepad, missing] }).to_string();
        let auth: JsonValue = serde_json::from_str(&dispatch_command(&auth_req)).unwrap();
        assert_eq!(auth["ok"], true, "auth failed: {auth}");
        let arr = auth["data"].as_array().unwrap();
        assert_eq!(arr.len(), 2);
        assert_eq!(arr[0]["exists"], true);
        assert_eq!(arr[0]["isReparse"], false);
        assert_eq!(arr[0]["signature"], "signed");
        assert!(arr[0]["publisher"]
            .as_str()
            .unwrap_or("")
            .contains("Microsoft"));
        assert_eq!(arr[0]["sha256"].as_str().unwrap_or("").len(), 64);
        assert_eq!(arr[1]["exists"], false);
        assert_eq!(arr[1]["sha256"], JsonValue::Null);
        assert_eq!(arr[1]["reason"], "missing");
    }
}
