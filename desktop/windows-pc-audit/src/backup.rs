//! Native replacement for `desktop/src/solio-backup.cjs` `ENGINE_SCRIPT`.
//! Reads only HKLM 64-bit Uninstall registry subkeys under the allowlisted prefix.
use serde_json::{json, Value as JsonValue};
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_PATH_NOT_FOUND};
use windows_sys::Win32::System::Registry::{
    HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
};

use crate::win_util::{reg_open_key, reg_read_string};

const ALLOWED_PREFIX: &str = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\";
const MAX_KEY_LEN: usize = 512;

pub fn validate_uninstall_key(key: &str) -> bool {
    let kb = key.as_bytes();
    let pb = ALLOWED_PREFIX.as_bytes();
    if kb.len() <= pb.len() || kb.len() > MAX_KEY_LEN {
        return false;
    }
    if kb.iter().any(|&b| b == 0 || b < 0x20 || b == b'/') {
        return false;
    }
    if !kb[..pb.len()].eq_ignore_ascii_case(pb) {
        return false;
    }
    // Safe: pb is pure ASCII and matched, so pb.len() is a valid UTF-8 boundary.
    let tail = &key[pb.len()..];
    // Must be a single subkey name directly under Uninstall\, no traversal or nested paths.
    !tail.is_empty() && !tail.contains('\\') && tail != "." && tail != ".."
}

pub fn read_uninstall_key(key: &str) -> Result<JsonValue, String> {
    if !validate_uninstall_key(key) {
        return Err("invalid-uninstall-key".to_owned());
    }
    match reg_open_key(HKEY_LOCAL_MACHINE, key, KEY_READ | KEY_WOW64_64KEY) {
        Ok(hkey) => {
            let loc = reg_read_string(hkey.0, "InstallLocation").unwrap_or_default();
            let ver = reg_read_string(hkey.0, "DisplayVersion").unwrap_or_default();
            Ok(json!({ "loc": loc, "ver": ver }))
        }
        Err(err) if err == ERROR_FILE_NOT_FOUND || err == ERROR_PATH_NOT_FOUND => Ok(json!({})),
        Err(err) => Err(format!("registry-open-failed:{err}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlists_only_direct_uninstall_subkeys() {
        assert!(validate_uninstall_key(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SYNK 업무 백업"
        ));
        assert!(validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ExampleApp"
        ));
        assert!(!validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\"
        ));
        assert!(!validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\..\\Run"
        ));
        assert!(!validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run"
        ));
        assert!(!validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\a\\b"
        ));
        assert!(!validate_uninstall_key(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\bad\0key"
        ));
    }
}
