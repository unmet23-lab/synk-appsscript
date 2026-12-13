//! Native replacement for `run-user` and `run-machine` in `desktop/src/pc-startup-audit.cjs`.
//! Preserves exact row schema, WOW64 views (Registry64 + Registry32), StartupApproved Run/Run32,
//! RunTarget parsing, CODE_FLAGS/LAUNCHER detection, and PE OriginalFilename identity.
use std::collections::HashMap;
use std::time::Instant;

use serde_json::{json, Value as JsonValue};
use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_FILE_NOT_FOUND, ERROR_PATH_NOT_FOUND};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
};

use crate::authenticode::{
    deadline_exceeded, embedded_image_identity, local_path_state, open_regular_file_readonly,
    signature_failure_reason, verify_opened_file, CatalogBudget, LocalPathOutcome,
};
use crate::win_util::{
    expand_env_strings, reg_enum_values, reg_open_key, reg_read_binary, reg_value_to_string,
};

const ENTRY_LIMIT: usize = 512;

const STATIC_LAUNCHERS: &[&str] = &[
    "cmd", "command", "powershell", "powershell_ise", "pwsh", "wscript", "cscript", "mshta",
    "rundll32", "regsvr32", "msiexec", "explorer", "conhost", "svchost", "dllhost", "taskhostw",
    "taskeng", "mmc", "forfiles", "certutil", "msbuild", "cmstp", "installutil", "regasm",
    "regsvcs", "wmic", "pcalua", "pcwrun", "wsl", "wslhost", "schtasks", "at", "sc", "runas",
    "control", "hh", "odbcconf", "msdt", "presentationhost", "ieexec", "infdefaultinstall",
    "syncappvpublishingserver", "scriptrunner", "mavinject", "atbroker", "ftp", "msxsl",
    "xwizard", "verclsid", "bitsadmin", "diskshadow", "register-cimprovider", "csi", "rcsi",
    "dnx", "electron", "busybox", "git-bash", "mintty", "py", "pyw", "node", "deno", "bun",
    "wperl", "php-win", "php-cgi", "java", "javaw", "jshell", "dotnet", "mono", "rscript",
    "osascript", "osacompile", "automator", "swift", "sh", "bash", "zsh", "ksh", "mksh", "tcsh",
    "csh", "dash", "fish", "env", "open", "launchctl", "caffeinate", "arch", "nohup", "xargs",
    "nice", "sudo", "su", "script", "time", "timeout", "login", "screen", "tmux", "expect",
    "find", "awk",
];

fn digits_and_dots(s: &str) -> bool {
    s.bytes().all(|b| b.is_ascii_digit() || b == b'.')
}

/// Exact equivalent of `LAUNCHER` regex in `desktop/src/pc-startup-audit.cjs`.
pub fn is_launcher_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);
    if STATIC_LAUNCHERS.contains(&stem) {
        return true;
    }
    // pythonw?(?:\d+(?:\.\d+)*)?t?(?:_d)?
    if let Some(rest) = stem.strip_prefix("python") {
        let rest = rest.strip_prefix('w').unwrap_or(rest);
        let rest = rest.strip_suffix("_d").unwrap_or(rest);
        let rest = rest.strip_suffix('t').unwrap_or(rest);
        if rest.is_empty()
            || (rest.starts_with(|c: char| c.is_ascii_digit())
                && rest.split('.').all(|seg| !seg.is_empty() && seg.bytes().all(|b| b.is_ascii_digit())))
        {
            return true;
        }
    }
    for prefix in ["perl", "php", "tclsh", "wish"] {
        if let Some(rest) = stem.strip_prefix(prefix) {
            if digits_and_dots(rest) {
                return true;
            }
        }
    }
    if let Some(rest) = stem.strip_prefix("ruby") {
        let rest = rest.strip_suffix('w').unwrap_or(rest);
        if digits_and_dots(rest) {
            return true;
        }
    }
    if let Some(rest) = stem.strip_prefix("lua") {
        let rest = rest.strip_prefix("jit").unwrap_or(rest);
        if digits_and_dots(rest) {
            return true;
        }
    }
    for prefix in ["autohotkey", "autoit3"] {
        if let Some(rest) = stem.strip_prefix(prefix) {
            if rest.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
                return true;
            }
        }
    }
    false
}

/// Exact equivalent of `CODE_FLAGS` regex in `desktop/src/pc-startup-audit.cjs`
/// (supports Unicode whitespace such as U+00A0 NBSP just like .NET/PowerShell `\s`).
pub fn has_code_flags(arguments: &str) -> bool {
    let mut prev_char: Option<char> = None;
    for (i, ch) in arguments.char_indices() {
        let boundary_before = match prev_char {
            None => true,
            Some(c) => c.is_whitespace() || c == '"',
        };
        if boundary_before && ch == '-' {
            let after_one = &arguments[i + 1..];
            let tail = after_one.strip_prefix('-').unwrap_or(after_one);
            let token_end = tail
                .find(|c: char| c == '=' || c.is_whitespace() || c == '"')
                .unwrap_or(tail.len());
            let flag = tail[..token_end].to_ascii_lowercase();
            let matched = matches!(
                flag.as_str(),
                "inspect"
                    | "inspect-brk"
                    | "inspect-port"
                    | "load-extension"
                    | "js-flags"
                    | "gpu-launcher"
                    | "browser-subprocess-path"
                    | "ms-enable-electron-run-as-node"
            ) || (flag.starts_with("remote-debugging-")
                && flag.len() > "remote-debugging-".len()
                && flag["remote-debugging-".len()..]
                    .bytes()
                    .all(|b| b.is_ascii_lowercase()))
                || (flag.ends_with("cmd-prefix")
                    && flag[..flag.len() - "cmd-prefix".len()]
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b == b'-'));
            if matched {
                return true;
            }
        }
        prev_char = Some(ch);
    }
    false
}

/// Exact equivalent of `RunTarget` in `desktop/src/pc-startup-audit.cjs`.
pub fn parse_run_target(command: &str) -> Option<(String, String)> {
    let trimmed = command.trim_start();
    if let Some(after_quote) = trimmed.strip_prefix('"') {
        let close = after_quote.find('"')?;
        let path = &after_quote[..close];
        if path.is_empty() {
            return None;
        }
        let rest = &after_quote[close + 1..];
        if rest.is_empty() {
            return Some((path.to_owned(), String::new()));
        }
        let mut chars = rest.chars();
        let first = chars.next()?;
        if !first.is_whitespace() {
            return None;
        }
        return Some((path.to_owned(), chars.as_str().to_owned()));
    }
    // Unquoted: ^\s*([^\s"]+?\.(?:exe|com|cmd|bat|vbs|ps1))(?:\s([\s\S]*))?$
    let end = trimmed
        .find(|c: char| c.is_whitespace() || c == '"')
        .unwrap_or(trimmed.len());
    if end == 0 {
        return None;
    }
    let token = &trimmed[..end];
    if token.contains('"') {
        return None;
    }
    let lower = token.to_ascii_lowercase();
    let valid_ext = [".exe", ".com", ".cmd", ".bat", ".vbs", ".ps1"]
        .iter()
        .any(|ext| lower.len() > ext.len() && lower.ends_with(ext));
    if !valid_ext {
        return None;
    }
    let rest = &trimmed[end..];
    if rest.is_empty() {
        return Some((token.to_owned(), String::new()));
    }
    let mut chars = rest.chars();
    let first = chars.next()?;
    if !first.is_whitespace() {
        return None;
    }
    Some((token.to_owned(), chars.as_str().to_owned()))
}

fn read_startup_approval(root: HKEY, list: &str, name: &str) -> Option<bool> {
    if name.is_empty() {
        return None;
    }
    let subkey = format!(
        "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\{list}"
    );
    let key = reg_open_key(root, &subkey, KEY_READ | KEY_WOW64_64KEY).ok()?;
    let data = reg_read_binary(key.0, name)?;
    if data.is_empty() {
        None
    } else {
        Some((data[0] & 1) == 0)
    }
}

#[derive(Clone)]
struct CachedFileSig {
    signature: &'static str,
    reason: Option<&'static str>,
    publisher: Option<String>,
    is_launcher: bool,
    is_library: bool,
    identity_uncertain: bool,
}

fn inspect_file_cached(
    path: &str,
    cache: &mut HashMap<String, CachedFileSig>,
    budget: &mut CatalogBudget,
    deadline: Option<Instant>,
) -> Result<CachedFileSig, String> {
    if deadline_exceeded(deadline) {
        return Err("timeout".to_owned());
    }
    if let Some(existing) = cache.get(path) {
        return Ok(existing.clone());
    }
    let result = match open_regular_file_readonly(path) {
        Err(err) => CachedFileSig {
            signature: "unknown",
            reason: Some(signature_failure_reason(err as i32)),
            publisher: None,
            is_launcher: false,
            is_library: false,
            identity_uncertain: false,
        },
        Ok((mut file, handle)) => {
            let sig = verify_opened_file(path, &mut file, handle, budget, deadline)?;
            if sig.signature == "verified" {
                let file_len = file.metadata().map(|m| m.len()).unwrap_or(0);
                let identity = embedded_image_identity(&mut file, file_len);
                let is_library = identity.as_ref().is_some_and(|i| i.is_library);
                let orig = identity.and_then(|i| i.original_filename);
                let identity_uncertain = !is_library && orig.is_none();
                let is_launcher = orig.as_deref().is_some_and(is_launcher_name);
                CachedFileSig {
                    signature: sig.signature,
                    reason: sig.reason,
                    publisher: sig.publisher,
                    is_launcher,
                    is_library,
                    identity_uncertain,
                }
            } else {
                CachedFileSig {
                    signature: sig.signature,
                    reason: sig.reason,
                    publisher: sig.publisher,
                    is_launcher: false,
                    is_library: false,
                    identity_uncertain: false,
                }
            }
        }
    };
    cache.insert(path.to_owned(), result.clone());
    Ok(result)
}

fn starts_with_icase(haystack: &str, prefix: &str) -> bool {
    haystack.len() >= prefix.len()
        && haystack
            .get(..prefix.len())
            .is_some_and(|s| s.eq_ignore_ascii_case(prefix))
}

fn contains_icase(haystack: &str, needle: &str) -> bool {
    haystack
        .to_ascii_lowercase()
        .contains(&needle.to_ascii_lowercase())
}

fn is_driver_path(p: &str, system_path: bool, program_files: &str) -> bool {
    if system_path && contains_icase(p, "\\DriverStore\\FileRepository\\") {
        return true;
    }
    if !program_files.is_empty() {
        let pf_prefix = format!("{}\\", program_files.trim_end_matches('\\'));
        if starts_with_icase(p, &pf_prefix) {
            if let Some(tail) = p.get(pf_prefix.len()..) {
                for vendor in ["Realtek\\", "NVIDIA Corporation\\", "Intel\\"] {
                    if starts_with_icase(tail, vendor) {
                        return true;
                    }
                }
            }
        }
    }
    false
}

struct RunInspection<'a> {
    sys_root: &'a str,
    program_files: &'a str,
    cache: HashMap<String, CachedFileSig>,
    budget: CatalogBudget,
    deadline: Option<Instant>,
}

fn build_entry(
    key: String,
    name: String,
    raw_target: Option<&str>,
    enabled: Option<bool>,
    arguments: &str,
    inspection: &mut RunInspection<'_>,
) -> Result<JsonValue, String> {
    let RunInspection { sys_root, program_files, cache, budget, deadline } = inspection;
    let deadline = *deadline;
    if deadline_exceeded(deadline) {
        return Err("timeout".to_owned());
    }
    let p = raw_target
        .unwrap_or("")
        .trim()
        .trim_matches('"')
        .replace('/', "\\");

    let has_arguments = !arguments.trim().is_empty();
    let untrusted_arguments = has_code_flags(arguments);

    let mut target_out: Option<String> = None;
    let mut target_reason: Option<&'static str> = None;
    let mut path_state = "unknown";
    let mut sig = CachedFileSig {
        signature: "unknown",
        reason: None,
        publisher: None,
        is_launcher: false,
        is_library: false,
        identity_uncertain: false,
    };
    let mut system_path = false;
    let mut windows_path = false;
    let mut driver_path = false;

    let bytes = p.as_bytes();
    let looks_drive = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && bytes[2] == b'\\'
        && !p.contains('%')
        && p.len() < 32768;

    if looks_drive {
        target_out = Some(p.clone());
        match local_path_state(&p) {
            LocalPathOutcome::Present => {
                path_state = "present";
                sig = inspect_file_cached(&p, cache, budget, deadline)?;
                let win_prefix = format!("{}\\", sys_root.trim_end_matches('\\'));
                let sys32_prefix = format!("{}\\System32\\", sys_root.trim_end_matches('\\'));
                system_path = starts_with_icase(&p, &sys32_prefix);
                windows_path = starts_with_icase(&p, &win_prefix);
                driver_path = is_driver_path(&p, system_path, program_files);
            }
            LocalPathOutcome::Missing => {
                path_state = "missing";
            }
            LocalPathOutcome::Directory => {
                path_state = "unknown";
            }
            LocalPathOutcome::LeafReparse | LocalPathOutcome::AncestorReparse => {
                path_state = "unknown";
                target_reason = Some("linked-path");
            }
            LocalPathOutcome::Unknown(reason) => {
                path_state = "unknown";
                target_reason = Some(reason);
            }
        }
    } else if p.starts_with("\\\\") {
        target_reason = Some("nonlocal-path");
    }

    Ok(json!({
        "key": key,
        "name": name,
        "target": target_out,
        "enabled": enabled,
        "pathState": path_state,
        "targetReason": target_reason,
        "signatureReason": sig.reason,
        "signature": sig.signature,
        "publisher": sig.publisher,
        "isLauncher": sig.is_launcher,
        "isLibrary": sig.is_library,
        "identityUncertain": sig.identity_uncertain,
        "systemPath": system_path,
        "driverPath": driver_path,
        "windowsPath": windows_path,
        "hasArguments": has_arguments,
        "untrustedArguments": untrusted_arguments,
        "evidence": JsonValue::Null,
    }))
}

fn compute_run_partial(hit_limit: bool, has_reason: bool, item_count: usize) -> bool {
    hit_limit || (has_reason && item_count > 0)
}

fn read_run_source(
    root: HKEY,
    views: &[(&str, u32, &str)],
    sys_root: &str,
    program_files: &str,
    deadline: Option<Instant>,
) -> Result<JsonValue, String> {
    let mut items: Vec<JsonValue> = Vec::new();
    let mut hit_limit = false;
    let mut reason: Option<&'static str> = None;
    let mut inspection = RunInspection {
        sys_root, program_files, deadline,
        cache: HashMap::new(),
        budget: CatalogBudget::new(),
    };

    for &(view_name, sam, approved_list) in views {
        if deadline_exceeded(deadline) {
            return Err("timeout".to_owned());
        }
        match reg_open_key(
            root,
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
            sam,
        ) {
            Ok(hkey) => {
                // Even when remaining == 0, reg_enum_values probes whether any extra named value
                // actually exists in this view so exact-ENTRY_LIMIT counts do not falsely set partial.
                let remaining = ENTRY_LIMIT.saturating_sub(items.len());
                let (values, view_hit_limit) = reg_enum_values(hkey.0, remaining);
                if view_hit_limit {
                    hit_limit = true;
                }
                for entry in values {
                    if deadline_exceeded(deadline) {
                        return Err("timeout".to_owned());
                    }
                    let parsed = reg_value_to_string(&entry)
                        .map(|raw| expand_env_strings(&raw))
                        .and_then(|expanded| parse_run_target(&expanded));
                    let (target_opt, args) = match &parsed {
                        Some((t, a)) => (Some(t.as_str()), a.as_str()),
                        None => (None, ""),
                    };
                    let enabled = read_startup_approval(root, approved_list, &entry.name);
                    let item_key = format!("{view_name}:{}", entry.name);
                    items.push(build_entry(
                        item_key,
                        entry.name,
                        target_opt,
                        enabled,
                        args,
                        &mut inspection,
                    )?);
                }
            }
            Err(err) if err == ERROR_FILE_NOT_FOUND || err == ERROR_PATH_NOT_FOUND => {}
            Err(err) => {
                reason = Some(if err == ERROR_ACCESS_DENIED {
                    "permission"
                } else {
                    "unavailable"
                });
            }
        }
    }

    let partial = compute_run_partial(hit_limit, reason.is_some(), items.len());
    Ok(json!({
        "items": items,
        "partial": partial,
        "reason": reason,
    }))
}

pub fn read_startup_run_keys(deadline: Option<Instant>) -> Result<JsonValue, String> {
    if deadline_exceeded(deadline) {
        return Err("timeout".to_owned());
    }
    let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_owned());
    let program_files = std::env::var("ProgramFiles").unwrap_or_default();

    let run_user = read_run_source(
        HKEY_CURRENT_USER,
        &[("Default", KEY_READ, "Run")],
        &sys_root,
        &program_files,
        deadline,
    )?;
    let run_machine = read_run_source(
        HKEY_LOCAL_MACHINE,
        &[
            ("Registry64", KEY_READ | KEY_WOW64_64KEY, "Run"),
            ("Registry32", KEY_READ | KEY_WOW64_32KEY, "Run32"),
        ],
        &sys_root,
        &program_files,
        deadline,
    )?;

    Ok(json!({
        "run-user": run_user,
        "run-machine": run_machine,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quoted_and_unquoted_run_targets() {
        assert_eq!(
            parse_run_target("\"C:\\Program Files\\App\\app.exe\" --minimized"),
            Some((
                "C:\\Program Files\\App\\app.exe".to_owned(),
                "--minimized".to_owned()
            ))
        );
        assert_eq!(
            parse_run_target("C:\\Windows\\system32\\SecurityHealthSystray.exe"),
            Some((
                "C:\\Windows\\system32\\SecurityHealthSystray.exe".to_owned(),
                String::new()
            ))
        );
        assert_eq!(
            parse_run_target("C:\\Program Files\\Unquoted Space\\app.exe"),
            None
        );
        assert_eq!(parse_run_target("rundll32.exe shell32.dll,Run"), Some(("rundll32.exe".to_owned(), "shell32.dll,Run".to_owned())));
    }

    #[test]
    fn matches_launchers_and_code_flags() {
        assert!(is_launcher_name("powershell.exe"));
        assert!(is_launcher_name("python3.12.exe"));
        assert!(is_launcher_name("pythonw3.11_d.exe"));
        assert!(is_launcher_name("AutoHotkey64.exe"));
        assert!(!is_launcher_name("KakaoTalk.exe"));

        assert!(has_code_flags("--inspect-brk=9229"));
        assert!(has_code_flags("--remote-debugging-port=9222"));
        assert!(has_code_flags("--renderer-cmd-prefix=evil"));
        // Unicode whitespace (NBSP U+00A0, ideographic space U+3000) matches PowerShell \s
        assert!(has_code_flags("foo\u{00A0}--inspect"));
        assert!(has_code_flags("--js-flags\u{00A0}--expose-gc"));
        assert!(has_code_flags("카카오\u{3000}--remote-debugging-port=9222"));
        assert!(!has_code_flags("--경로=C:\\사용자\\LG전자 --minimized --background"));
    }

    #[test]
    fn computes_run_partial_flag_accurately_across_entry_limit_and_errors() {
        // Exactly ENTRY_LIMIT (512) items with no overflow and no error -> NOT partial
        assert!(!compute_run_partial(false, false, ENTRY_LIMIT));
        // Overflow detected -> partial even if no error
        assert!(compute_run_partial(true, false, ENTRY_LIMIT));
        // Permission error with 0 items collected -> NOT partial (source reason reports permission)
        assert!(!compute_run_partial(false, true, 0));
        // Permission error after some items collected -> partial
        assert!(compute_run_partial(false, true, 3));
        // Overflow in first view + error in second view -> still partial
        assert!(compute_run_partial(true, true, ENTRY_LIMIT));
        // Expired deadline must cancel cooperatively with Err("timeout")
        assert_eq!(read_startup_run_keys(Some(Instant::now())).unwrap_err(), "timeout");
    }
}
