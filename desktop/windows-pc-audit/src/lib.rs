//! Solio desktop Windows PC audit & backup detection native N-API addon.
//! Replaces PowerShell subprocess invocations with direct Win32/COM/WinRT calls.
mod authenticode;
mod backup;
mod node_api;
mod profile;
mod security;
mod startup;
mod win_util;

use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{json, Value as JsonValue};

const MAX_TIMEOUT_MS: u64 = 120_000;

#[derive(Deserialize)]
struct CommandRequest {
    cmd: String,
    #[serde(default)]
    key: Option<String>,
    #[serde(default)]
    paths: Option<Vec<String>>,
    #[serde(default, rename = "timeoutMs")]
    timeout_ms: Option<u64>,
}

pub(crate) fn dispatch_command(input: &str) -> String {
    let req: CommandRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(_) => return json!({ "ok": false, "error": "invalid-json" }).to_string(),
    };

    let deadline = req
        .timeout_ms
        .map(|ms| Instant::now() + Duration::from_millis(ms.min(MAX_TIMEOUT_MS)));
    if authenticode::deadline_exceeded(deadline) {
        return json!({ "ok": false, "error": "timeout" }).to_string();
    }

    let outcome: Result<JsonValue, String> = match req.cmd.as_str() {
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

        let timed_out: JsonValue = serde_json::from_str(&dispatch_command(
            r#"{"cmd":"startup_run_keys","timeoutMs":0}"#,
        ))
        .unwrap();
        assert_eq!(timed_out["ok"], false);
        assert_eq!(timed_out["error"], "timeout");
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
        let sys_dir = win_util::system_directory().unwrap_or_else(|| "C:\\Windows\\System32".to_owned());
        let notepad = format!("{}\\notepad.exe", sys_dir.trim_end_matches('\\'));
        let missing = format!("{}\\__definitely_missing__.exe", sys_dir.trim_end_matches('\\'));
        let auth_req = json!({ "cmd": "verify_authenticode", "paths": [notepad, missing] }).to_string();
        let auth: JsonValue = serde_json::from_str(&dispatch_command(&auth_req)).unwrap();
        assert_eq!(auth["ok"], true, "auth failed: {auth}");
        let arr = auth["data"].as_array().unwrap();
        assert_eq!(arr.len(), 2);
        assert_eq!(arr[0]["exists"], true);
        assert_eq!(arr[0]["isReparse"], false);
        assert_eq!(arr[0]["signature"], "signed");
        assert!(arr[0]["publisher"].as_str().unwrap_or("").contains("Microsoft"));
        assert_eq!(arr[0]["sha256"].as_str().unwrap_or("").len(), 64);
        assert_eq!(arr[1]["exists"], false);
        assert_eq!(arr[1]["sha256"], JsonValue::Null);
        assert_eq!(arr[1]["reason"], "missing");
    }
}
