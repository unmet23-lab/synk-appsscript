//! High-speed Windows JSONL directory scanner (`office_scan_jsonl`) and
//! streaming token usage log scanner (`token_scan_jsonl`) for Solio desktop.
//!
//! Security & parity invariants:
//! - Uses `FindFirstFileExW` / Win32 attributes + `lstat` to reject `FILE_ATTRIBUTE_REPARSE_POINT`
//!   at top, intermediate, and leaf path components without following symlinks or junctions.
//! - Uses `\\?\` extended-length paths for Win32 APIs so paths > 260 chars never silently drop.
//! - Enforces cooperative `deadline` checks across directory loops, file checks, read chunks,
//!   line parsing loops, and right before returning results.
//! - Computes the exact 53-bit UTF-16 `idHash` matching `desktop/src/ai-tokens.cjs`.
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::mem::{size_of, zeroed};
use std::os::windows::fs::MetadataExt;
use std::os::windows::io::{FromRawHandle, RawHandle};
use std::ptr;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Instant;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use windows_sys::Win32::Foundation::{
    GetLastError, ERROR_FILE_NOT_FOUND, ERROR_NO_MORE_FILES, ERROR_PATH_NOT_FOUND,
    INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, FileBasicInfo, FileStandardInfo, FindClose, FindFirstFileExW, FindNextFileW,
    FindExInfoBasic, FindExSearchNameMatch, GetFileInformationByHandleEx,
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_BASIC_INFO,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_GENERIC_READ, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_STANDARD_INFO, FIND_FIRST_EX_LARGE_FETCH,
    OPEN_EXISTING, WIN32_FIND_DATAW,
};

use crate::authenticode::deadline_exceeded;
use crate::win_util::{from_wide_nul_terminated, to_wide_null, OwnedHandle};

const FILETIME_UNIX_EPOCH_TICKS: i128 = 116_444_736_000_000_000;
const MAX_OFFICE_FILES_HARD_CAP: usize = 50_000;
const MAX_SUBAGENT_FILES_HARD_CAP: usize = 500;
const MAX_TOKEN_JOBS_HARD_CAP: usize = 512;
const MAX_TOKEN_EVENTS_PER_FILE: usize = 100_000;
const MAX_TOKEN_EVENTS_PER_BATCH: usize = 200_000;
const MAX_TOKEN_LINE_BYTES: usize = 32 * 1024 * 1024;
const TOKEN_READ_CHUNK: usize = 4 * 1024 * 1024;

#[inline]
fn is_cancelled(cancel: Option<&Arc<AtomicBool>>) -> bool {
    cancel.map_or(false, |c| c.load(Ordering::Acquire))
}

#[inline]
fn stop_reason(
    deadline: Option<Instant>,
    cancel: Option<&Arc<AtomicBool>>,
) -> Option<&'static str> {
    if is_cancelled(cancel) {
        Some("cancelled")
    } else if deadline_exceeded(deadline) {
        Some("timeout")
    } else {
        None
    }
}
const CLAUDE_TAIL_WINDOW: usize = 1200;

const PAT_ASSISTANT_VALUE: &[u8] = b"\"assistant\"";
const PAT_ASSISTANT_TOP: &[u8] = b"\"type\":\"assistant\",\"uuid\":\"";
const PAT_MESSAGE: &[u8] = b"\"message\":{";
const PAT_MESSAGE_MODEL_PREFIX: &[u8] = b"\"message\":{\"model\":\"";
const PAT_ID_MID: &[u8] = b"\",\"id\":\"";
const PAT_USAGE: &[u8] = b"\"usage\":{";
const PAT_TIMESTAMP: &[u8] = b"\"timestamp\":\"";
const PAT_TURN_CONTEXT_VAL: &[u8] = b"\"turn_context\"";
const PAT_USAGE_RECORD_VAL: &[u8] = b"\"token_usage_record\"";
const PAT_TOKEN_COUNT_VAL: &[u8] = b"\"token_count\"";

struct FindHandle(windows_sys::Win32::Foundation::HANDLE);

impl Drop for FindHandle {
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            unsafe {
                FindClose(self.0);
            }
        }
    }
}

#[inline]
fn filetime_to_unix_ms(ft_low: u32, ft_high: u32) -> f64 {
    let ticks = ((ft_high as u64) << 32) | (ft_low as u64);
    filetime_u64_to_unix_ms(ticks)
}

#[inline]
fn filetime_u64_to_unix_ms(ticks: u64) -> f64 {
    ((ticks as i128 - FILETIME_UNIX_EPOCH_TICKS) as f64) / 10_000.0
}

#[inline]
fn i64_filetime_to_unix_ms(ticks: i64) -> Option<f64> {
    if ticks <= 0 {
        return None;
    }
    Some(((ticks as i128 - FILETIME_UNIX_EPOCH_TICKS) as f64) / 10_000.0)
}

/// Converts a Windows path to an extended-length (`\\?\` or `\\?\UNC\`) UTF-16 NUL-terminated
/// buffer when needed so Win32 APIs handle paths > MAX_PATH (260 chars) reliably.
fn to_win_wide_path(path: &str) -> Vec<u16> {
    if path.starts_with(r"\\?\") || path.starts_with(r"\\.\") {
        return to_wide_null(path);
    }
    let normalized = path.replace('/', "\\");
    if normalized.len() < 240 {
        return to_wide_null(&normalized);
    }
    if let Some(rest) = normalized.strip_prefix(r"\\") {
        let mut ext = String::with_capacity(8 + rest.len());
        ext.push_str(r"\\?\UNC\");
        ext.push_str(rest);
        to_wide_null(&ext)
    } else if normalized.len() >= 3 && normalized.as_bytes()[1] == b':' && normalized.as_bytes()[2] == b'\\' {
        let mut ext = String::with_capacity(4 + normalized.len());
        ext.push_str(r"\\?\");
        ext.push_str(&normalized);
        to_wide_null(&ext)
    } else {
        to_wide_null(&normalized)
    }
}

/// Strips Windows extended-length prefixes (`\\?\`, `\\?\UNC\`), normalizes `/` to `\`,
/// and trims trailing backslashes (preserving drive root `C:\`).
fn strip_win_ext_prefix(path: &str) -> String {
    let mut s = path.replace('/', "\\");
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        s = format!(r"\\{rest}");
    } else if let Some(rest) = s.strip_prefix(r"\\?\") {
        s = rest.to_owned();
    }
    while s.len() > 3 && s.ends_with('\\') {
        s.pop();
    }
    s
}

/// Normalizes a Windows path for 1:1 Unicode case-insensitive (NTFS `$UpCase`-style) and
/// separator-insensitive comparison (e.g. `Équipe` == `équipe`, while `Straße` != `Strasse`).
fn norm_win_key(path: &str) -> String {
    strip_win_ext_prefix(path)
        .chars()
        .map(|c| {
            let mut up = c.to_uppercase();
            match (up.next(), up.next()) {
                (Some(single), None) => single,
                _ => c,
            }
        })
        .collect()
}

/// Splits a cleaned absolute Windows path (`strip_win_ext_prefix`) into `(root_prefix, relative_segments)`.
/// Rejects drive-relative paths like `C:logs` where `clean[2]` is not `\\`.
fn split_win_path(clean: &str) -> Option<(String, Vec<&str>)> {
    if let Some(rest) = clean.strip_prefix(r"\\") {
        let mut parts = rest.split('\\').filter(|s| !s.is_empty());
        let server = parts.next()?;
        let share = parts.next()?;
        let prefix = format!(r"\\{server}\{share}");
        let segs: Vec<&str> = parts.collect();
        Some((prefix, segs))
    } else if clean.len() >= 3
        && clean.as_bytes()[0].is_ascii_alphabetic()
        && clean.as_bytes()[1] == b':'
        && clean.as_bytes()[2] == b'\\'
    {
        let drive = &clean[..2];
        let after = clean[3..].trim_start_matches('\\');
        let segs: Vec<&str> = after.split('\\').filter(|s| !s.is_empty()).collect();
        Some((format!("{drive}\\"), segs))
    } else {
        None
    }
}

/// Validates every non-drive-root ancestor component of `clean_path` down to the target itself.
/// Distinguishes actual reparse points (`reparse-path`) from missing paths (`not-found`) and
/// general OS/permission I/O errors (`io-error`).
fn validate_ancestors_no_reparse(clean_path: &str, allow_missing_leaf: bool) -> Result<(), String> {
    let (prefix, segs) =
        split_win_path(clean_path).ok_or_else(|| "invalid-path".to_owned())?;
    let mut cur = prefix.trim_end_matches('\\').to_owned();
    let total = segs.len();
    for (idx, seg) in segs.iter().enumerate() {
        if *seg == "." || *seg == ".." {
            return Err("reparse-path".to_owned());
        }
        cur.push('\\');
        cur.push_str(seg);
        let is_leaf = idx + 1 == total;
        match fs::symlink_metadata(&cur) {
            Ok(meta) => {
                if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
                    return Err("reparse-path".to_owned());
                }
            }
            Err(e) => {
                if e.kind() == std::io::ErrorKind::NotFound {
                    if is_leaf && allow_missing_leaf {
                        return Ok(());
                    }
                    return Err("not-found".to_owned());
                }
                return Err("io-error".to_owned());
            }
        }
    }
    Ok(())
}

#[inline]
fn find_subslice_pos(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() {
        return Some(0);
    }
    if haystack.len() < needle.len() {
        return None;
    }
    let first = needle[0];
    let last_start = haystack.len() - needle.len();
    let mut i = 0;
    while i <= last_start {
        if let Some(rel) = haystack[i..=last_start].iter().position(|&b| b == first) {
            let pos = i + rel;
            if &haystack[pos..pos + needle.len()] == needle {
                return Some(pos);
            }
            i = pos + 1;
        } else {
            return None;
        }
    }
    None
}

#[inline]
fn rfind_subslice_pos(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() {
        return Some(haystack.len());
    }
    if haystack.len() < needle.len() {
        return None;
    }
    let first = needle[0];
    let mut end = haystack.len() - needle.len() + 1;
    while end > 0 {
        if let Some(pos) = haystack[..end].iter().rposition(|&b| b == first) {
            if &haystack[pos..pos + needle.len()] == needle {
                return Some(pos);
            }
            end = pos;
        } else {
            return None;
        }
    }
    None
}

#[inline]
fn find_subslice(haystack: &[u8], needle: &[u8]) -> bool {
    find_subslice_pos(haystack, needle).is_some()
}

#[inline]
fn is_hex_ascii(b: u8) -> bool {
    b.is_ascii_hexdigit()
}

fn is_uuid_str(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 36 {
        return false;
    }
    for (i, &ch) in b.iter().enumerate() {
        if i == 8 || i == 13 || i == 18 || i == 23 {
            if ch != b'-' {
                return false;
            }
        } else if !is_hex_ascii(ch) {
            return false;
        }
    }
    true
}

fn extract_claude_session_id(name: &str) -> Option<&str> {
    let b = name.as_bytes();
    if b.len() != 42 {
        return None;
    }
    if !b[36..].eq_ignore_ascii_case(b".jsonl") {
        return None;
    }
    let id = &name[..36];
    if is_uuid_str(id) {
        Some(id)
    } else {
        None
    }
}

fn extract_codex_session_id(name: &str) -> Option<&str> {
    let b = name.as_bytes();
    if b.len() < 52 {
        return None;
    }
    if !b[..8].eq_ignore_ascii_case(b"rollout-") {
        return None;
    }
    if !b[b.len() - 6..].eq_ignore_ascii_case(b".jsonl") {
        return None;
    }
    let id_start = b.len() - 42;
    if b[id_start - 1] != b'-' {
        return None;
    }
    let id = &name[id_start..b.len() - 6];
    if is_uuid_str(id) {
        Some(id)
    } else {
        None
    }
}

fn is_digits(s: &str, expected_len: usize) -> bool {
    s.len() == expected_len && s.bytes().all(|b| b.is_ascii_digit())
}

fn join_win_path(dir: &str, name: &str) -> String {
    let trimmed = dir.trim_end_matches(['\\', '/']);
    let mut out = String::with_capacity(trimmed.len() + 1 + name.len());
    out.push_str(trimmed);
    out.push('\\');
    out.push_str(name);
    out
}

fn make_search_pattern(dir: &str) -> Vec<u16> {
    let trimmed = dir.trim_end_matches(['\\', '/']);
    let mut s = String::with_capacity(trimmed.len() + 2);
    s.push_str(trimmed);
    s.push_str("\\*");
    to_win_wide_path(&s)
}

struct DirEntryInfo {
    name: String,
    attrs: u32,
    size: u64,
    mtime_ms: f64,
}

enum EnumDirResult {
    Entries(Vec<DirEntryInfo>),
    Missing,
    Err(String),
}

fn enumerate_dir(
    dir: &str,
    deadline: Option<Instant>,
    cancel: Option<&Arc<AtomicBool>>,
) -> EnumDirResult {
    if let Some(reason) = stop_reason(deadline, cancel) {
        return EnumDirResult::Err(reason.to_owned());
    }
    let pattern = make_search_pattern(dir);
    let mut data: WIN32_FIND_DATAW = unsafe { zeroed() };
    let handle = unsafe {
        FindFirstFileExW(
            pattern.as_ptr(),
            FindExInfoBasic,
            (&mut data as *mut WIN32_FIND_DATAW).cast(),
            FindExSearchNameMatch,
            ptr::null(),
            FIND_FIRST_EX_LARGE_FETCH,
        )
    };
    if handle.is_null() || handle == INVALID_HANDLE_VALUE {
        let err = unsafe { GetLastError() };
        if err == ERROR_FILE_NOT_FOUND || err == ERROR_PATH_NOT_FOUND {
            return EnumDirResult::Missing;
        }
        return EnumDirResult::Err(format!("find-first-failed:{err}"));
    }
    let _guard = FindHandle(handle);
    let mut out = Vec::new();
    let mut iter_count = 0usize;
    loop {
        iter_count += 1;
        if iter_count % 64 == 0 {
            if let Some(reason) = stop_reason(deadline, cancel) {
                return EnumDirResult::Err(reason.to_owned());
            }
        }
        let name = from_wide_nul_terminated(&data.cFileName);
        if name != "." && name != ".." && !name.is_empty() {
            let size = ((data.nFileSizeHigh as u64) << 32) | (data.nFileSizeLow as u64);
            let mtime_ms = filetime_to_unix_ms(
                data.ftLastWriteTime.dwLowDateTime,
                data.ftLastWriteTime.dwHighDateTime,
            );
            out.push(DirEntryInfo {
                name,
                attrs: data.dwFileAttributes,
                size,
                mtime_ms,
            });
        }
        let ok = unsafe { FindNextFileW(handle, &mut data) };
        if ok == 0 {
            let err = unsafe { GetLastError() };
            if err != ERROR_NO_MORE_FILES {
                return EnumDirResult::Err(format!("find-next-failed:{err}"));
            }
            break;
        }
    }
    if let Some(reason) = stop_reason(deadline, cancel) {
        return EnumDirResult::Err(reason.to_owned());
    }
    EnumDirResult::Entries(out)
}

enum HandleFileMeta {
    Ok {
        mtime_ms: f64,
        ctime_ms: f64,
        size: u64,
    },
    Fallback,
    SkipFile,
}

/// Queries live handle-based `FileBasicInfo` (LastWriteTime, ChangeTime) and `FileStandardInfo` (EndOfFile)
/// without following reparse points.
fn query_live_file_meta(path: &str, fallback_mtime: f64, fallback_size: u64) -> HandleFileMeta {
    let wide = to_win_wide_path(path);
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    let Some(handle) = OwnedHandle::from_raw(raw) else {
        let err = unsafe { GetLastError() };
        if err == ERROR_FILE_NOT_FOUND || err == ERROR_PATH_NOT_FOUND {
            return HandleFileMeta::SkipFile;
        }
        return HandleFileMeta::Fallback;
    };
    let mut basic: FILE_BASIC_INFO = unsafe { zeroed() };
    let ok = unsafe {
        GetFileInformationByHandleEx(
            handle.0,
            FileBasicInfo,
            (&mut basic as *mut FILE_BASIC_INFO).cast(),
            size_of::<FILE_BASIC_INFO>() as u32,
        )
    };
    if ok == 0 {
        return HandleFileMeta::Fallback;
    }
    if (basic.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        || (basic.FileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0
    {
        return HandleFileMeta::SkipFile;
    }
    let mtime_ms = i64_filetime_to_unix_ms(basic.LastWriteTime).unwrap_or(fallback_mtime);
    let ctime_ms = i64_filetime_to_unix_ms(basic.ChangeTime).unwrap_or(mtime_ms);
    let mut std_info: FILE_STANDARD_INFO = unsafe { zeroed() };
    let ok_std = unsafe {
        GetFileInformationByHandleEx(
            handle.0,
            FileStandardInfo,
            (&mut std_info as *mut FILE_STANDARD_INFO).cast(),
            size_of::<FILE_STANDARD_INFO>() as u32,
        )
    };
    let size = if ok_std != 0 && std_info.EndOfFile >= 0 {
        std_info.EndOfFile as u64
    } else {
        fallback_size
    };
    HandleFileMeta::Ok {
        mtime_ms,
        ctime_ms,
        size,
    }
}

enum DirStatResult {
    Dir(f64),
    MissingOrSkip,
    Err(String),
}

/// Reads metadata for `path` without following symlinks/reparse points.
fn lstat_dir_mtime(path: &str) -> DirStatResult {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            let attrs = meta.file_attributes();
            if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
                || (attrs & FILE_ATTRIBUTE_DIRECTORY) == 0
            {
                DirStatResult::MissingOrSkip
            } else {
                DirStatResult::Dir(filetime_u64_to_unix_ms(meta.last_write_time()))
            }
        }
        Err(e) => {
            if e.kind() == std::io::ErrorKind::NotFound {
                DirStatResult::MissingOrSkip
            } else {
                DirStatResult::Err(format!("lstat-failed:{}", e.kind()))
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficeScanRequest {
    pub tool: String,
    pub top: String,
    pub now_ms: f64,
    #[serde(default = "default_watch_ms")]
    pub watch_ms: f64,
    #[serde(default = "default_subagents_ms")]
    pub subagents_ms: f64,
    #[serde(default = "default_max_files")]
    pub max_files: usize,
    #[serde(default = "default_max_subagent_files")]
    pub max_subagent_files: usize,
    #[serde(default)]
    pub known_files: Vec<String>,
}

fn default_watch_ms() -> f64 {
    7_200_000.0
}
fn default_subagents_ms() -> f64 {
    43_200_000.0
}
fn default_max_files() -> usize {
    MAX_OFFICE_FILES_HARD_CAP
}
fn default_max_subagent_files() -> usize {
    MAX_SUBAGENT_FILES_HARD_CAP
}

struct WalkCtx<'a> {
    tool: &'a str,
    leaf_depth: usize,
    now_ms: f64,
    watch_ms: f64,
    subagents_ms: f64,
    budget: usize,
    truncated: bool,
    max_subagent_files: usize,
    deadline: Option<Instant>,
    cancel: Option<&'a Arc<AtomicBool>>,
    known_norm: HashSet<String>,
    seen_known_norm: HashSet<String>,
    dirs: Vec<JsonValue>,
    sessions: Vec<JsonValue>,
    codex_files: Vec<JsonValue>,
}

fn walk_office_dir(ctx: &mut WalkCtx<'_>, dir: &str, depth: usize) -> Result<(), String> {
    if let Some(reason) = stop_reason(ctx.deadline, ctx.cancel) {
        return Err(reason.to_owned());
    }
    if ctx.truncated {
        return Ok(());
    }
    // Enforce reparse-point check at top as well as every descendant directory.
    let dir_mtime = match lstat_dir_mtime(dir) {
        DirStatResult::Dir(m) => m,
        DirStatResult::MissingOrSkip => return Ok(()),
        DirStatResult::Err(e) => return Err(e),
    };

    let entries = match enumerate_dir(dir, ctx.deadline, ctx.cancel) {
        EnumDirResult::Entries(e) => e,
        EnumDirResult::Missing => return Ok(()),
        EnumDirResult::Err(e) => return Err(e),
    };

    let is_leaf = depth == ctx.leaf_depth;
    let names_map: HashMap<String, &str> = if is_leaf && ctx.tool == "claude" {
        entries
            .iter()
            .map(|e| (e.name.to_ascii_lowercase(), e.name.as_str()))
            .collect()
    } else {
        HashMap::new()
    };

    if !is_leaf {
        let names_json: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();
        ctx.dirs.push(json!({
            "dir": dir,
            "mtimeMs": dir_mtime,
            "names": names_json,
            "depth": depth,
            "leaf": false,
        }));
        for e in &entries {
            if ctx.truncated {
                break;
            }
            if (e.attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
                || (e.attrs & FILE_ATTRIBUTE_DIRECTORY) == 0
            {
                continue;
            }
            let child_ok = if ctx.tool == "codex" {
                if depth == 0 {
                    is_digits(&e.name, 4)
                } else {
                    is_digits(&e.name, 2)
                }
            } else {
                true
            };
            if child_ok {
                let child = join_win_path(dir, &e.name);
                walk_office_dir(ctx, &child, depth + 1)?;
            }
        }
        return Ok(());
    }

    // Record known non-reparse session files BEFORE budget exhaustion can cut the loop short.
    if !ctx.known_norm.is_empty() {
        for e in &entries {
            if (e.attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
                || (e.attrs & FILE_ATTRIBUTE_DIRECTORY) != 0
            {
                continue;
            }
            let is_session = match ctx.tool {
                "claude" => extract_claude_session_id(&e.name).is_some(),
                "codex" => extract_codex_session_id(&e.name).is_some(),
                _ => false,
            };
            if is_session {
                let fp = join_win_path(dir, &e.name);
                let nk = norm_win_key(&fp);
                if ctx.known_norm.contains(&nk) {
                    ctx.seen_known_norm.insert(nk);
                }
            }
        }
    }

    let mut leaf_completed = true;
    let mut checked = 0usize;
    for e in &entries {
        if (e.attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
            || (e.attrs & FILE_ATTRIBUTE_DIRECTORY) != 0
        {
            continue;
        }
        let id = match ctx.tool {
            "claude" => extract_claude_session_id(&e.name),
            "codex" => extract_codex_session_id(&e.name),
            _ => None,
        };
        let Some(session_id) = id else {
            continue;
        };
        if ctx.budget == 0 {
            ctx.truncated = true;
            leaf_completed = false;
            break;
        }
        ctx.budget -= 1;
        checked += 1;
        if checked % 64 == 0 {
            if let Some(reason) = stop_reason(ctx.deadline, ctx.cancel) {
                return Err(reason.to_owned());
            }
        }

        let file_path = join_win_path(dir, &e.name);
        let mut mtime_ms = e.mtime_ms;
        let mut ctime_ms = e.mtime_ms;
        let mut file_size = e.size;
        // Query live handle metadata (FileBasicInfo + FileStandardInfo) BEFORE watch_ms/subagents_ms
        // filtering for BOTH Codex and Claude so open handles with delayed NTFS dir-entry updates
        // are never falsely dropped.
        match query_live_file_meta(&file_path, e.mtime_ms, e.size) {
            HandleFileMeta::Ok {
                mtime_ms: live_m,
                ctime_ms: live_c,
                size: live_s,
            } => {
                mtime_ms = live_m;
                ctime_ms = live_c;
                file_size = live_s;
            }
            HandleFileMeta::Fallback => {}
            HandleFileMeta::SkipFile => continue,
        }
        if ctx.tool == "codex" {
            ctx.codex_files
                .push(json!([file_path, file_size, mtime_ms, ctime_ms]));
        }

        let eff_mtime = if ctx.tool == "codex" && ctime_ms > mtime_ms {
            ctime_ms
        } else {
            mtime_ms
        };

        let mut sub_dir_out: Option<String> = None;
        let mut sub_dir_mtime_out: Option<f64> = None;
        let mut sub_files_out: Vec<JsonValue> = Vec::new();
        let mut max_changed = eff_mtime;

        if ctx.tool == "claude" && (ctx.now_ms - eff_mtime) < ctx.subagents_ms {
            if let Some(&actual_id_name) = names_map.get(&session_id.to_ascii_lowercase()) {
                let id_dir = join_win_path(dir, actual_id_name);
                match lstat_dir_mtime(&id_dir) {
                    DirStatResult::Dir(_) => {
                        let sub_dir = join_win_path(&id_dir, "subagents");
                        match lstat_dir_mtime(&sub_dir) {
                            DirStatResult::Dir(sub_mtime) => {
                                match enumerate_dir(&sub_dir, ctx.deadline, ctx.cancel) {
                                    EnumDirResult::Entries(sub_entries) => {
                                        sub_dir_out = Some(sub_dir.clone());
                                        sub_dir_mtime_out = Some(sub_mtime);
                                        let mut all_subs: Vec<(String, f64)> = Vec::new();
                                        for (sub_idx, se) in sub_entries.into_iter().enumerate() {
                                            if sub_idx % 64 == 0 {
                                                if let Some(reason) =
                                                    stop_reason(ctx.deadline, ctx.cancel)
                                                {
                                                    return Err(reason.to_owned());
                                                }
                                            }
                                            if (se.attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
                                                || (se.attrs & FILE_ATTRIBUTE_DIRECTORY) != 0
                                            {
                                                continue;
                                            }
                                            if !se.name.to_ascii_lowercase().ends_with(".jsonl") {
                                                continue;
                                            }
                                            let sub_path = join_win_path(&sub_dir, &se.name);
                                            let sub_m = match query_live_file_meta(
                                                &sub_path,
                                                se.mtime_ms,
                                                se.size,
                                            ) {
                                                HandleFileMeta::Ok { mtime_ms: lm, .. } => lm,
                                                HandleFileMeta::Fallback => se.mtime_ms,
                                                HandleFileMeta::SkipFile => continue,
                                            };
                                            if sub_m > max_changed {
                                                max_changed = sub_m;
                                            }
                                            all_subs.push((sub_path, sub_m));
                                        }
                                        // Check cancellation/deadline right before sorting/emitting results (GA24).
                                        if let Some(reason) = stop_reason(ctx.deadline, ctx.cancel) {
                                            return Err(reason.to_owned());
                                        }
                                        // When capped, retain the MOST RECENTLY modified subagent logs so
                                        // downstream office-records sees the freshest activity timestamp.
                                        if all_subs.len() > ctx.max_subagent_files {
                                            all_subs.sort_by(|a, b| b.1.total_cmp(&a.1));
                                            all_subs.truncate(ctx.max_subagent_files);
                                        }
                                        for (sp, sm) in all_subs {
                                            sub_files_out.push(json!([sp, sm]));
                                        }
                                    }
                                    EnumDirResult::Missing => {}
                                    EnumDirResult::Err(err) => return Err(err),
                                }
                            }
                            DirStatResult::MissingOrSkip => {}
                            DirStatResult::Err(_) => {
                                ctx.truncated = true;
                            }
                        }
                    }
                    DirStatResult::MissingOrSkip => {}
                    DirStatResult::Err(_) => {
                        ctx.truncated = true;
                    }
                }
            }
        }

        if (ctx.now_ms - max_changed) < ctx.watch_ms {
            ctx.sessions.push(json!({
                "id": session_id,
                "file": file_path,
                "dir": dir,
                "mtimeMs": mtime_ms,
                "ctimeMs": ctime_ms,
                "size": file_size,
                "subDir": sub_dir_out,
                "subDirMtime": sub_dir_mtime_out,
                "subFiles": sub_files_out,
            }));
        }
    }

    // Only register completed leaf dirs in cache so truncated leaves aren't treated as fully scanned.
    if leaf_completed {
        let names_json: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();
        ctx.dirs.push(json!({
            "dir": dir,
            "mtimeMs": dir_mtime,
            "names": names_json,
            "depth": depth,
            "leaf": true,
        }));
    }

    Ok(())
}

pub fn office_scan_jsonl(
    req: OfficeScanRequest,
    deadline: Option<Instant>,
    cancel: Option<&Arc<AtomicBool>>,
) -> Result<JsonValue, String> {
    if let Some(reason) = stop_reason(deadline, cancel) {
        return Err(reason.to_owned());
    }
    let leaf_depth = match req.tool.as_str() {
        "claude" => 1,
        "codex" => 3,
        _ => return Err("invalid-tool".to_owned()),
    };
    if req.top.is_empty() {
        return Err("missing-top".to_owned());
    }
    // Validate top and every ancestor directory above top for reparse points (fail-closed).
    // - reparse-path: return `topReparse: true` (never walk external tree; caller clears stale sessions).
    // - not-found: directory (or an ancestor) was deleted; return normal empty result with missingKnown.
    // - io-error / invalid-path: bubble Err so caller falls back safely.
    let clean_top = strip_win_ext_prefix(&req.top);
    if let Err(err) = validate_ancestors_no_reparse(&clean_top, true) {
        if err == "reparse-path" {
            return Ok(json!({
                "dirs": [],
                "sessions": [],
                "missingKnown": [],
                "codexFiles": [],
                "truncated": false,
                "topReparse": true,
            }));
        }
        if err == "not-found" {
            return Ok(json!({
                "dirs": [],
                "sessions": [],
                "missingKnown": req.known_files,
                "codexFiles": [],
                "truncated": false,
            }));
        }
        return Err(err);
    }

    let mut known_norm: HashSet<String> = HashSet::with_capacity(req.known_files.len());
    for (idx, p) in req.known_files.iter().enumerate() {
        if idx % 256 == 0 {
            if let Some(reason) = stop_reason(deadline, cancel) {
                return Err(reason.to_owned());
            }
        }
        known_norm.insert(norm_win_key(p));
    }
    let mut ctx = WalkCtx {
        tool: &req.tool,
        leaf_depth,
        now_ms: req.now_ms,
        watch_ms: req.watch_ms.max(0.0),
        subagents_ms: req.subagents_ms.max(0.0),
        budget: req.max_files.min(MAX_OFFICE_FILES_HARD_CAP),
        truncated: false,
        max_subagent_files: req.max_subagent_files.min(MAX_SUBAGENT_FILES_HARD_CAP),
        deadline,
        cancel,
        known_norm,
        seen_known_norm: HashSet::new(),
        dirs: Vec::new(),
        sessions: Vec::new(),
        codex_files: Vec::new(),
    };

    walk_office_dir(&mut ctx, &req.top, 0)?;

    if let Some(reason) = stop_reason(deadline, cancel) {
        return Err(reason.to_owned());
    }

    // Never report missingKnown on a budget-truncated scan where remaining dirs were skipped.
    let mut missing_known: Vec<String> = Vec::new();
    if !ctx.truncated {
        for (idx, p) in req.known_files.into_iter().enumerate() {
            if idx % 256 == 0 {
                if let Some(reason) = stop_reason(deadline, cancel) {
                    return Err(reason.to_owned());
                }
            }
            if !ctx.seen_known_norm.contains(&norm_win_key(&p)) {
                missing_known.push(p);
            }
        }
    }

    if let Some(reason) = stop_reason(deadline, cancel) {
        return Err(reason.to_owned());
    }

    Ok(json!({
        "dirs": ctx.dirs,
        "sessions": ctx.sessions,
        "missingKnown": missing_known,
        "codexFiles": ctx.codex_files,
        "truncated": ctx.truncated,
    }))
}

/* ---------- High-speed JSONL token log scanner (`token_scan_jsonl`) ---------- */

/// Exact 53-bit UTF-16 hash matching `desktop/src/ai-tokens.cjs:idHash`.
pub fn id_hash_53(s: &str) -> u64 {
    let mut a: u32 = 0x811c_9dc5;
    let mut b: u32 = 0x9747_b28c;
    for unit in s.encode_utf16() {
        let c = unit as u32;
        a = (a ^ c).wrapping_mul(16_777_619);
        b = (b ^ c).wrapping_mul(0x5bd1_e995);
        b ^= b >> 15;
    }
    (a as u64) * 2_097_152 + ((b as u64) & 0x1f_ffff)
}

fn count_val(v: Option<&JsonValue>) -> u64 {
    match v {
        Some(JsonValue::Number(n)) => {
            if let Some(u) = n.as_u64() {
                u
            } else if let Some(f) = n.as_f64() {
                if f.is_finite() && f > 0.0 {
                    f.round() as u64
                } else {
                    0
                }
            } else {
                0
            }
        }
        Some(JsonValue::String(s)) => match s.trim().parse::<f64>() {
            Ok(f) if f.is_finite() && f > 0.0 => f.round() as u64,
            _ => 0,
        },
        _ => 0,
    }
}

/// Matches JS `String(m || '').trim().slice(0, 80)` (UTF-16 code units, preserving valid UTF-8).
fn clean_model(s: &str) -> String {
    let trimmed = s.trim();
    let mut units = 0usize;
    let mut end = 0usize;
    for (idx, ch) in trimmed.char_indices() {
        let need = ch.len_utf16();
        if units + need > 80 {
            break;
        }
        units += need;
        end = idx + ch.len_utf8();
    }
    trimmed[..end].to_owned()
}

fn is_leap_year(year: i64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

fn days_in_month(year: i64, month: i64) -> i64 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

fn strict_count_opt(v: &JsonValue) -> Option<u64> {
    match v {
        JsonValue::Number(n) => {
            if let Some(u) = n.as_u64() {
                Some(u)
            } else if let Some(f) = n.as_f64() {
                if f.is_finite() {
                    Some(if f > 0.0 { f.round() as u64 } else { 0 })
                } else {
                    None
                }
            } else {
                None
            }
        }
        JsonValue::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                return None;
            }
            match t.parse::<f64>() {
                Ok(f) if f.is_finite() => Some(if f > 0.0 { f.round() as u64 } else { 0 }),
                _ => None,
            }
        }
        _ => None,
    }
}

fn parse_ascii_digits(s: &str) -> Option<i64> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

/// Parses ISO-8601 timestamps (`YYYY-MM-DDTHH:MM:SS(.sss)?(Z|+HH:MM|-HH:MM|+HHMM|-HHMM)`)
/// to Unix epoch milliseconds. Returns `None` for non-standard forms so JS can fall back to `Date.parse`.
pub fn parse_iso8601_ms(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() < 20 {
        return None;
    }
    if b[4] != b'-'
        || b[7] != b'-'
        || (b[10] != b'T' && b[10] != b't' && b[10] != b' ')
        || b[13] != b':'
        || b[16] != b':'
    {
        return None;
    }
    let year = parse_ascii_digits(s.get(0..4)?)?;
    let month = parse_ascii_digits(s.get(5..7)?)?;
    let day = parse_ascii_digits(s.get(8..10)?)?;
    let hour = parse_ascii_digits(s.get(11..13)?)?;
    let min = parse_ascii_digits(s.get(14..16)?)?;
    let sec = parse_ascii_digits(s.get(17..19)?)?;
    let max_day = days_in_month(year, month);
    if max_day == 0 || day < 1 || day > max_day || hour > 23 || min > 59 || sec > 59 {
        return None;
    }
    let mut pos = 19;
    let mut ms: i64 = 0;
    if pos < b.len() && b[pos] == b'.' {
        pos += 1;
        let start = pos;
        while pos < b.len() && b[pos].is_ascii_digit() {
            pos += 1;
        }
        let frac = &b[start..pos];
        if frac.is_empty() {
            return None;
        }
        let mut mul = 100i64;
        for &d in frac.iter().take(3) {
            ms += ((d - b'0') as i64) * mul;
            mul /= 10;
        }
    }
    if pos >= b.len() {
        return None;
    }
    let tz_offset_sec: i64 = if b[pos] == b'Z' || b[pos] == b'z' {
        if pos + 1 != b.len() {
            return None;
        }
        0
    } else if (b[pos] == b'+' || b[pos] == b'-') && pos + 6 == b.len() && b[pos + 3] == b':' {
        let sign: i64 = if b[pos] == b'+' { 1 } else { -1 };
        let th = parse_ascii_digits(s.get(pos + 1..pos + 3)?)?;
        let tm = parse_ascii_digits(s.get(pos + 4..pos + 6)?)?;
        if th > 23 || tm > 59 {
            return None;
        }
        sign * (th * 3600 + tm * 60)
    } else if (b[pos] == b'+' || b[pos] == b'-') && pos + 5 == b.len() {
        let sign: i64 = if b[pos] == b'+' { 1 } else { -1 };
        let th = parse_ascii_digits(s.get(pos + 1..pos + 3)?)?;
        let tm = parse_ascii_digits(s.get(pos + 3..pos + 5)?)?;
        if th > 23 || tm > 59 {
            return None;
        }
        sign * (th * 3600 + tm * 60)
    } else {
        return None;
    };

    // Howard Hinnant's civil-from-days inverse (exact proleptic Gregorian calendar).
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m_adj = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m_adj + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;

    let secs = days * 86_400 + hour * 3_600 + min * 60 + sec - tz_offset_sec;
    Some(secs * 1000 + ms)
}

#[derive(Deserialize)]
pub struct CodexPrevUsage {
    #[serde(default)]
    pub input_tokens: Option<JsonValue>,
    #[serde(default)]
    pub cached_input_tokens: Option<JsonValue>,
    #[serde(default)]
    pub output_tokens: Option<JsonValue>,
    #[serde(default)]
    pub reasoning_output_tokens: Option<JsonValue>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenScanJob {
    pub path: String,
    pub service: String,
    #[serde(default)]
    pub root: Option<String>,
    #[serde(default)]
    pub offset: u64,
    pub size: u64,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub total: Option<u64>,
    #[serde(default)]
    pub prev: Option<CodexPrevUsage>,
    #[serde(default)]
    pub rec: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenScanRequest {
    pub jobs: Vec<TokenScanJob>,
}

/// Validates that EVERY ancestor from the drive/UNC root through `root` (and down to `path`)
/// has no reparse-point components (fail-closed on unreadable ancestors), and when `root` is
/// supplied that `path` stays strictly inside `root` both lexically and canonically.
fn validate_path_no_reparse(path: &str, root_opt: Option<&str>) -> Result<(), String> {
    let clean_path = strip_win_ext_prefix(path);
    let (path_pfx, path_segs) =
        split_win_path(&clean_path).ok_or_else(|| "invalid-path".to_owned())?;
    if path_segs.iter().any(|s| *s == "." || *s == "..") {
        return Err("reparse-path".to_owned());
    }

    // Check lexical containment inside `root` BEFORE opening/stating target path so out-of-root
    // inputs always fail closed with `outside-root` even when the target does not exist (GC4).
    if let Some(root) = root_opt {
        if root.is_empty() {
            return Err("outside-root".to_owned());
        }
        let clean_root = strip_win_ext_prefix(root);
        let (root_pfx, root_segs) =
            split_win_path(&clean_root).ok_or_else(|| "outside-root".to_owned())?;
        if root_segs.iter().any(|s| *s == "." || *s == "..") {
            return Err("reparse-path".to_owned());
        }
        if norm_win_key(&root_pfx) != norm_win_key(&path_pfx)
            || path_segs.len() <= root_segs.len()
        {
            return Err("outside-root".to_owned());
        }
        for (rs, ps) in root_segs.iter().zip(path_segs.iter()) {
            if norm_win_key(rs) != norm_win_key(ps) {
                return Err("outside-root".to_owned());
            }
        }
        validate_ancestors_no_reparse(&clean_root, false).map_err(|e| {
            if e == "not-found" {
                "open-failed".to_owned()
            } else {
                e
            }
        })?;
        let root_meta = fs::symlink_metadata(&clean_root).map_err(|_| "io-error".to_owned())?;
        if (root_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("reparse-path".to_owned());
        }
        if (root_meta.file_attributes() & FILE_ATTRIBUTE_DIRECTORY) == 0 {
            return Err("outside-root".to_owned());
        }
    }

    validate_ancestors_no_reparse(&clean_path, false).map_err(|e| {
        if e == "not-found" {
            "open-failed".to_owned()
        } else {
            e
        }
    })?;
    let leaf_meta = fs::symlink_metadata(&clean_path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "open-failed".to_owned()
        } else {
            "io-error".to_owned()
        }
    })?;
    if (leaf_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("reparse-path".to_owned());
    }
    if (leaf_meta.file_attributes() & FILE_ATTRIBUTE_DIRECTORY) != 0 || !leaf_meta.is_file() {
        return Err("non-regular-file".to_owned());
    }

    if let Some(root) = root_opt {
        let clean_root = strip_win_ext_prefix(root);
        let real_root = fs::canonicalize(&clean_root).map_err(|_| "io-error".to_owned())?;
        let real_file = fs::canonicalize(&clean_path).map_err(|_| "open-failed".to_owned())?;
        let rr_clean = strip_win_ext_prefix(&real_root.to_string_lossy());
        let rf_clean = strip_win_ext_prefix(&real_file.to_string_lossy());
        let (rr_pfx, rr_segs) =
            split_win_path(&rr_clean).ok_or_else(|| "outside-root".to_owned())?;
        let (rf_pfx, rf_segs) =
            split_win_path(&rf_clean).ok_or_else(|| "outside-root".to_owned())?;
        // `fs::canonicalize` uses Win32 `GetFinalPathNameByHandleW`, returning the exact on-disk
        // casing for every path segment. Comparing segments verbatim prevents both Unicode
        // single-char case folding collisions (`ſ`->`S`, `K`->`K`) and Windows per-directory
        // case-sensitive NTFS root confusion (`Team` vs `team`) (A13 / GA23).
        if !rr_pfx.eq_ignore_ascii_case(&rf_pfx) || rf_segs.len() <= rr_segs.len() {
            return Err("outside-root".to_owned());
        }
        for (rs, ps) in rr_segs.iter().zip(rf_segs.iter()) {
            if rs != ps {
                return Err("outside-root".to_owned());
            }
        }
    }
    Ok(())
}

fn open_regular_non_reparse(path: &str, root_opt: Option<&str>) -> Result<File, String> {
    validate_path_no_reparse(path, root_opt)?;
    let wide = to_win_wide_path(path);
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    let handle = OwnedHandle::from_raw(raw).ok_or_else(|| "open-failed".to_owned())?;
    let mut basic: FILE_BASIC_INFO = unsafe { zeroed() };
    let ok = unsafe {
        GetFileInformationByHandleEx(
            handle.0,
            FileBasicInfo,
            (&mut basic as *mut FILE_BASIC_INFO).cast(),
            size_of::<FILE_BASIC_INFO>() as u32,
        )
    };
    if ok == 0 {
        return Err("open-failed".to_owned());
    }
    if (basic.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("reparse-path".to_owned());
    }
    if (basic.FileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0 {
        return Err("non-regular-file".to_owned());
    }
    let raw_handle = handle.0;
    std::mem::forget(handle);
    Ok(unsafe { File::from_raw_handle(raw_handle as RawHandle) })
}

/// Scans a JSON object starting at `start` (`buf[start] == b'{'`), returning
/// `(obj_end, last_direct_usage_key_pos)` where `"usage":{` is verified to be a direct depth-1 key.
fn scan_message_bounds_and_usage(buf: &[u8], start: usize) -> Option<(usize, Option<usize>)> {
    let mut depth = 0usize;
    let mut in_str = false;
    let mut i = start;
    let mut last_usage = None;
    while i < buf.len() {
        let c = buf[i];
        if in_str {
            if c == b'\\' {
                i += 2;
                continue;
            } else if c == b'"' {
                in_str = false;
            }
            i += 1;
            continue;
        }
        match c {
            b'"' => {
                if depth == 1 && buf[i..].starts_with(PAT_USAGE) {
                    last_usage = Some(i);
                }
                in_str = true;
            }
            b'{' => depth += 1,
            b'}' => {
                if depth == 0 {
                    return None;
                }
                depth -= 1;
                if depth == 0 {
                    return Some((i, last_usage));
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// Scans forward from `start` at initial `start_depth` to locate the matching closing `}` at depth 0.
fn object_end_from(buf: &[u8], start: usize, start_depth: usize) -> Option<usize> {
    let mut depth = start_depth;
    let mut in_str = false;
    let mut i = start;
    while i < buf.len() {
        let c = buf[i];
        if in_str {
            if c == b'\\' {
                i += 2;
                continue;
            } else if c == b'"' {
                in_str = false;
            }
            i += 1;
            continue;
        }
        match c {
            b'"' => in_str = true,
            b'{' => depth += 1,
            b'}' => {
                if depth == 0 {
                    return None;
                }
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

fn object_end(buf: &[u8], start: usize) -> Option<usize> {
    object_end_from(buf, start, 0)
}

/// Computes JSON brace depth at `target_pos` starting from `start_pos` (with initial `start_depth`),
/// skipping string contents and escapes. Returns `None` if `target_pos` is inside a JSON string
/// OR if the root object closes mid-scan (e.g., two concatenated objects `{"a":1}{"message":...}`).
fn brace_depth_at(buf: &[u8], start_pos: usize, start_depth: usize, target_pos: usize) -> Option<usize> {
    let mut depth = start_depth;
    let mut in_str = false;
    let mut i = start_pos;
    while i < target_pos {
        let c = buf[i];
        if in_str {
            if c == b'\\' {
                i += 2;
                continue;
            } else if c == b'"' {
                in_str = false;
            }
            i += 1;
            continue;
        }
        match c {
            b'"' => in_str = true,
            b'{' => depth += 1,
            b'}' => {
                if depth <= 1 {
                    return None;
                }
                depth -= 1;
            }
            _ => {}
        }
        i += 1;
    }
    if in_str {
        None
    } else {
        Some(depth)
    }
}

fn prev_non_ws_byte(buf: &[u8], pos: usize) -> Option<u8> {
    let mut i = pos;
    while i > 0 {
        i -= 1;
        let c = buf[i];
        if !c.is_ascii_whitespace() {
            return Some(c);
        }
    }
    None
}

fn scan_plain_json_str(buf: &[u8], start: usize, max_len: usize) -> Option<(&str, usize)> {
    let limit = (start + max_len).min(buf.len());
    let mut i = start;
    while i < limit {
        let c = buf[i];
        if c == b'\\' {
            return None;
        }
        if c == b'"' {
            if i == start {
                return None;
            }
            let s = std::str::from_utf8(&buf[start..i]).ok()?;
            return Some((s, i));
        }
        i += 1;
    }
    None
}

#[derive(Deserialize)]
struct ClaudeUsageFields {
    #[serde(default)]
    input_tokens: Option<JsonValue>,
    #[serde(default)]
    output_tokens: Option<JsonValue>,
    #[serde(default)]
    cache_read_input_tokens: Option<JsonValue>,
    #[serde(default)]
    cache_creation_input_tokens: Option<JsonValue>,
    #[serde(default)]
    output_tokens_details: Option<ClaudeOutputDetails>,
}

#[derive(Deserialize)]
struct ClaudeOutputDetails {
    #[serde(default)]
    thinking_tokens: Option<JsonValue>,
}

#[derive(Serialize)]
struct TokenEventOut {
    model: String,
    #[serde(rename = "in")]
    in_tok: u64,
    out: u64,
    cr: u64,
    cw: u64,
    rs: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    t: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ts: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    h: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    alt: Option<bool>,
}

struct ClaudeEventCollector {
    events: Vec<TokenEventOut>,
    by_id: HashMap<String, usize>,
}

impl ClaudeEventCollector {
    fn new() -> Self {
        Self {
            events: Vec::new(),
            by_id: HashMap::new(),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn push(
        &mut self,
        model_raw: &str,
        id: Option<&str>,
        ts_str: &str,
        in_tok: u64,
        out_tok: u64,
        cr_tok: u64,
        cw_tok: u64,
        rs_tok: u64,
    ) {
        if model_raw == "<synthetic>" || ts_str.is_empty() {
            return;
        }
        let model = clean_model(model_raw);
        if model.is_empty() {
            return;
        }
        let t_ms = parse_iso8601_ms(ts_str);
        if let (Some(id_str), Some(_)) = (id, t_ms) {
            if let Some(&idx) = self.by_id.get(id_str) {
                let ev = &mut self.events[idx];
                if in_tok > ev.in_tok {
                    ev.in_tok = in_tok;
                }
                if out_tok > ev.out {
                    ev.out = out_tok;
                }
                if cr_tok > ev.cr {
                    ev.cr = cr_tok;
                }
                if cw_tok > ev.cw {
                    ev.cw = cw_tok;
                }
                if rs_tok > ev.rs {
                    ev.rs = rs_tok;
                }
                return;
            }
            let idx = self.events.len();
            let id_owned = id_str.to_owned();
            let h = id_hash_53(id_str);
            self.by_id.insert(id_owned.clone(), idx);
            self.events.push(TokenEventOut {
                model,
                in_tok,
                out: out_tok,
                cr: cr_tok,
                cw: cw_tok,
                rs: rs_tok,
                t: t_ms,
                ts: None,
                id: Some(id_owned),
                h: Some(h),
                alt: None,
            });
            return;
        }
        let id_hash = id.map(id_hash_53);
        self.events.push(TokenEventOut {
            model,
            in_tok,
            out: out_tok,
            cr: cr_tok,
            cw: cw_tok,
            rs: rs_tok,
            t: t_ms,
            ts: if t_ms.is_none() {
                Some(ts_str.to_owned())
            } else {
                None
            },
            id: id.map(str::to_owned),
            h: id_hash,
            alt: None,
        });
    }
}

/// Fast-path parser matching `desktop/src/ai-tokens.cjs:claudeFast` with strict top-level JSON
/// depth verification so nested strings/objects inside user/tool_result records are never misread.
fn parse_claude_fast(line: &[u8], tail: &[u8], col: &mut ClaudeEventCollector) -> bool {
    let trimmed_start = match line.iter().position(|b| !b.is_ascii_whitespace()) {
        Some(i) if line[i] == b'{' => i,
        _ => return false,
    };
    let tail_offset = line.len() - tail.len();
    let Some(top_rel) = rfind_subslice_pos(tail, PAT_ASSISTANT_TOP) else {
        return false;
    };
    let top_abs = tail_offset + top_rel;

    let head_search_end = line.len().min(trimmed_start + 4000 + PAT_MESSAGE.len());
    let Some(msg_rel) = find_subslice_pos(&line[trimmed_start..head_search_end], PAT_MESSAGE) else {
        return false;
    };
    let msg_pos = trimmed_start + msg_rel;
    if msg_pos - trimmed_start > 4000 {
        return false;
    }
    // Verify `"message":{` is a direct top-level key (depth 1) preceded by `{` or `,`.
    if !matches!(prev_non_ws_byte(line, msg_pos), Some(b'{') | Some(b',')) {
        return false;
    }
    if brace_depth_at(line, trimmed_start, 0, msg_pos) != Some(1) {
        return false;
    }
    let msg_obj_start = msg_pos + PAT_MESSAGE.len() - 1;
    let Some((msg_obj_end, Some(usage_key_pos))) =
        scan_message_bounds_and_usage(line, msg_obj_start)
    else {
        return false;
    };
    if !matches!(prev_non_ws_byte(line, usage_key_pos), Some(b'{') | Some(b',')) {
        return false;
    }
    // Verify `"type":"assistant","uuid":"` lies OUTSIDE `message`, preceded by `,`, at depth 1.
    if top_abs <= msg_obj_end {
        return false;
    }
    if prev_non_ws_byte(line, top_abs) != Some(b',') {
        return false;
    }
    if brace_depth_at(line, msg_obj_end + 1, 1, top_abs) != Some(1) {
        return false;
    }

    let after_msg = &line[msg_pos..line.len().min(msg_pos + 600)];
    if !after_msg.starts_with(PAT_MESSAGE_MODEL_PREFIX) {
        return false;
    }
    let model_start = PAT_MESSAGE_MODEL_PREFIX.len();
    let Some((model_raw, model_end)) = scan_plain_json_str(after_msg, model_start, 81) else {
        return false;
    };
    if !after_msg[model_end..].starts_with(PAT_ID_MID) {
        return false;
    }
    let id_start = model_end + PAT_ID_MID.len();
    let Some((id_str, _)) = scan_plain_json_str(after_msg, id_start, 161) else {
        return false;
    };

    // `"usage":{` is already verified as a direct depth-1 key of `message`.
    let obj_start = usage_key_pos + PAT_USAGE.len() - 1;
    let Some(obj_end) = object_end(line, obj_start) else {
        return false;
    };
    if obj_end > msg_obj_end {
        return false;
    }
    let u: ClaudeUsageFields = match serde_json::from_slice(&line[obj_start..=obj_end]) {
        Ok(v) => v,
        Err(_) => return false,
    };
    if u.output_tokens.is_none() {
        return false;
    }

    let after_top = &line[top_abs..];
    let Some(ts_rel) = find_subslice_pos(after_top, PAT_TIMESTAMP) else {
        return false;
    };
    let ts_abs = top_abs + ts_rel;
    if prev_non_ws_byte(line, ts_abs) != Some(b',')
        || brace_depth_at(line, top_abs, 1, ts_abs) != Some(1)
    {
        return false;
    }
    let ts_start = ts_rel + PAT_TIMESTAMP.len();
    let Some((ts_str, ts_end)) = scan_plain_json_str(after_top, ts_start, 41) else {
        return false;
    };
    if ts_str.len() < 10 || parse_iso8601_ms(ts_str).is_none() {
        return false;
    }
    let Some(root_end) = object_end_from(line, top_abs + ts_end + 1, 1) else {
        return false;
    };
    if !line[root_end + 1..].iter().all(|b| b.is_ascii_whitespace()) {
        return false;
    }
    let rs_val = u
        .output_tokens_details
        .as_ref()
        .and_then(|d| d.thinking_tokens.as_ref());
    col.push(
        model_raw,
        Some(id_str),
        ts_str,
        count_val(u.input_tokens.as_ref()),
        count_val(u.output_tokens.as_ref()),
        count_val(u.cache_read_input_tokens.as_ref()),
        count_val(u.cache_creation_input_tokens.as_ref()),
        count_val(rs_val),
    );
    true
}

fn parse_claude_slow(line: &[u8], col: &mut ClaudeEventCollector) {
    if !find_subslice(line, b"\"usage\"") {
        return;
    }
    let o: JsonValue = match serde_json::from_slice(line) {
        Ok(v) => v,
        Err(_) => return,
    };
    if o.get("type").and_then(|v| v.as_str()) != Some("assistant") {
        return;
    }
    let Some(msg) = o.get("message").and_then(|v| v.as_object()) else {
        return;
    };
    let Some(model_raw) = msg.get("model").and_then(|v| v.as_str()) else {
        return;
    };
    let Some(u) = msg.get("usage").and_then(|v| v.as_object()) else {
        return;
    };
    let ts_str = o.get("timestamp").and_then(|v| v.as_str()).unwrap_or("");
    let id = msg
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            o.get("requestId")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
        });
    let rs = u
        .get("output_tokens_details")
        .and_then(|v| v.get("thinking_tokens"));
    col.push(
        model_raw,
        id,
        ts_str,
        count_val(u.get("input_tokens")),
        count_val(u.get("output_tokens")),
        count_val(u.get("cache_read_input_tokens")),
        count_val(u.get("cache_creation_input_tokens")),
        count_val(rs),
    );
}

fn parse_claude_line(line: &[u8], col: &mut ClaudeEventCollector) {
    // Whitespace- and key-order-agnostic prefilter (`"assistant"`).
    let tail = if line.len() > CLAUDE_TAIL_WINDOW {
        &line[line.len() - CLAUDE_TAIL_WINDOW..]
    } else {
        line
    };
    if parse_claude_fast(line, tail, col) {
        return;
    }
    if !find_subslice(line, PAT_ASSISTANT_VALUE) {
        return;
    }
    parse_claude_slow(line, col);
}

struct CodexState {
    model: Option<String>,
    total: Option<u64>,
    prev_in: u64,
    prev_cr: u64,
    prev_out: u64,
    prev_rs: u64,
    has_prev: bool,
    rec: bool,
}

#[allow(clippy::too_many_arguments)]
fn push_codex_event(
    ts_str: &str,
    model: &str,
    input: u64,
    cached_raw: u64,
    out: u64,
    cw: u64,
    rs: u64,
    alt: bool,
    events: &mut Vec<TokenEventOut>,
) {
    if ts_str.is_empty() {
        return;
    }
    let cached = cached_raw.min(input);
    let t_ms = parse_iso8601_ms(ts_str);
    events.push(TokenEventOut {
        model: model.to_owned(),
        in_tok: input - cached,
        out,
        cr: cached,
        cw,
        rs,
        t: t_ms,
        ts: if t_ms.is_none() {
            Some(ts_str.to_owned())
        } else {
            None
        },
        id: None,
        h: None,
        alt: Some(alt),
    });
}

fn parse_codex_line(line: &[u8], st: &mut CodexState, events: &mut Vec<TokenEventOut>) {
    // Whitespace- and key-order-agnostic prefilter across full line.
    if !find_subslice(line, PAT_TURN_CONTEXT_VAL)
        && !find_subslice(line, PAT_USAGE_RECORD_VAL)
        && !find_subslice(line, PAT_TOKEN_COUNT_VAL)
    {
        return;
    }
    let o: JsonValue = match serde_json::from_slice(line) {
        Ok(v) => v,
        Err(_) => return,
    };
    let otype = o.get("type").and_then(|v| v.as_str()).unwrap_or("");
    if otype == "turn_context" {
        if let Some(m) = o
            .get("payload")
            .and_then(|p| p.get("model"))
            .and_then(|v| v.as_str())
        {
            st.model = Some(clean_model(m));
        }
        return;
    }
    let ts_str = o.get("timestamp").and_then(|v| v.as_str()).unwrap_or("");
    let ts_valid = {
        let trimmed = ts_str.trim();
        !trimmed.is_empty()
            && (parse_iso8601_ms(trimmed).is_some()
                || (!trimmed.ends_with('Z')
                    && !trimmed.ends_with('z')
                    && parse_iso8601_ms(&format!("{trimmed}Z")).is_some()))
    };
    let model = st.model.as_deref().filter(|m| !m.is_empty()).unwrap_or("?");
    if otype == "token_usage_record" {
        let Some(u) = o
            .get("payload")
            .and_then(|p| p.get("usage"))
            .and_then(|v| v.as_object())
        else {
            return;
        };
        // Only mark `rec = true` when the record has a valid parseable timestamp (GC11 / GA4).
        if !ts_valid {
            return;
        }
        st.rec = true;
        push_codex_event(
            ts_str,
            model,
            count_val(u.get("input_tokens")),
            count_val(u.get("cached_input_tokens")),
            count_val(u.get("output_tokens")),
            count_val(u.get("cache_write_input_tokens")),
            count_val(u.get("reasoning_output_tokens")),
            false,
            events,
        );
        return;
    }
    if otype != "event_msg"
        || o.get("payload")
            .and_then(|p| p.get("type"))
            .and_then(|v| v.as_str())
            != Some("token_count")
    {
        return;
    }
    // Validate timestamp BEFORE mutating `st.total`/`st.prev` so invalid-timestamp rows never corrupt state (GC12 / GA4).
    if !ts_valid {
        return;
    }
    let Some(info) = o
        .get("payload")
        .and_then(|p| p.get("info"))
        .and_then(|v| v.as_object())
    else {
        return;
    };
    let total = info.get("total_token_usage").and_then(|v| v.as_object());
    let last = info.get("last_token_usage").and_then(|v| v.as_object());
    if total.is_none() && last.is_none() {
        return;
    }
    // Only deduplicate by `total_tokens` when the field is a valid numeric value (not null/missing).
    let sum = total
        .and_then(|t| t.get("total_tokens"))
        .and_then(strict_count_opt);
    if let (Some(s), Some(prev_s)) = (sum, st.total) {
        if s == prev_s {
            return;
        }
    }
    let (u_in, u_cr, u_out, u_cw, u_rs) = if let Some(l) = last {
        (
            count_val(l.get("input_tokens")),
            count_val(l.get("cached_input_tokens")),
            count_val(l.get("output_tokens")),
            count_val(l.get("cache_write_input_tokens")),
            count_val(l.get("reasoning_output_tokens")),
        )
    } else if let Some(t) = total {
        let tin = count_val(t.get("input_tokens"));
        let tcr = count_val(t.get("cached_input_tokens"));
        let tout = count_val(t.get("output_tokens"));
        let trs = count_val(t.get("reasoning_output_tokens"));
        let (pin, pcr, pout, prs) = if st.has_prev {
            (st.prev_in, st.prev_cr, st.prev_out, st.prev_rs)
        } else {
            (0, 0, 0, 0)
        };
        (
            tin.saturating_sub(pin),
            tcr.saturating_sub(pcr),
            tout.saturating_sub(pout),
            0,
            trs.saturating_sub(prs),
        )
    } else {
        return;
    };

    if let Some(t) = total {
        if let Some(s) = sum {
            st.total = Some(s);
        }
        st.prev_in = count_val(t.get("input_tokens"));
        st.prev_cr = count_val(t.get("cached_input_tokens"));
        st.prev_out = count_val(t.get("output_tokens"));
        st.prev_rs = count_val(t.get("reasoning_output_tokens"));
        st.has_prev = true;
    }

    if !st.rec {
        push_codex_event(ts_str, model, u_in, u_cr, u_out, u_cw, u_rs, true, events);
    }
}

fn scan_one_token_file(
    job: &TokenScanJob,
    deadline: Option<Instant>,
    cancel: Option<&Arc<AtomicBool>>,
    max_events: usize,
) -> (JsonValue, usize) {
    if let Some(reason) = stop_reason(deadline, cancel) {
        return (json!({ "ok": false, "error": reason }), 0);
    }
    if max_events == 0 {
        return (json!({ "ok": false, "error": "batch-event-limit" }), 0);
    }
    if job.service != "claude" && job.service != "gpt" {
        return (json!({ "ok": false, "error": "unsupported-service" }), 0);
    }
    let mut file = match open_regular_non_reparse(&job.path, job.root.as_deref()) {
        Ok(f) => f,
        Err(e) => return (json!({ "ok": false, "error": e }), 0),
    };
    if job.offset > job.size {
        return (json!({ "ok": false, "error": "invalid-offset" }), 0);
    }
    if let Ok(meta) = file.metadata() {
        if meta.len() < job.size {
            return (json!({ "ok": false, "error": "truncated-eof" }), 0);
        }
    }
    if job.offset > 0 && file.seek(SeekFrom::Start(job.offset)).is_err() {
        return (json!({ "ok": false, "error": "seek-failed" }), 0);
    }

    let mut codex_st = CodexState {
        model: job.model.clone(),
        total: job.total,
        prev_in: job
            .prev
            .as_ref()
            .map(|p| count_val(p.input_tokens.as_ref()))
            .unwrap_or(0),
        prev_cr: job
            .prev
            .as_ref()
            .map(|p| count_val(p.cached_input_tokens.as_ref()))
            .unwrap_or(0),
        prev_out: job
            .prev
            .as_ref()
            .map(|p| count_val(p.output_tokens.as_ref()))
            .unwrap_or(0),
        prev_rs: job
            .prev
            .as_ref()
            .map(|p| count_val(p.reasoning_output_tokens.as_ref()))
            .unwrap_or(0),
        has_prev: job.prev.is_some(),
        rec: job.rec,
    };

    let mut claude_col = ClaudeEventCollector::new();
    let mut codex_events: Vec<TokenEventOut> = Vec::new();
    let mut buf = vec![0u8; TOKEN_READ_CHUNK.min((job.size - job.offset) as usize).max(4096)];
    let mut carry: Vec<u8> = Vec::new();
    let mut pos = job.offset;
    let mut end = job.offset;
    let is_claude = job.service == "claude";
    let mut lines_checked = 0usize;
    let event_cap = MAX_TOKEN_EVENTS_PER_FILE.min(max_events);

    while pos < job.size {
        if let Some(reason) = stop_reason(deadline, cancel) {
            return (json!({ "ok": false, "error": reason }), 0);
        }
        let want = (job.size - pos).min(buf.len() as u64) as usize;
        let read_n = match file.read(&mut buf[..want]) {
            Ok(0) => {
                // Early EOF while pos < job.size means the file shrank or was replaced concurrently.
                return (json!({ "ok": false, "error": "truncated-eof" }), 0);
            }
            Ok(n) => n,
            Err(_) => return (json!({ "ok": false, "error": "read-failed" }), 0),
        };
        let chunk = &buf[..read_n];
        pos += read_n as u64;
        let mut at = 0usize;
        while let Some(rel) = chunk[at..].iter().position(|&b| b == b'\n') {
            lines_checked += 1;
            if lines_checked % 256 == 0 {
                if let Some(reason) = stop_reason(deadline, cancel) {
                    return (json!({ "ok": false, "error": reason }), 0);
                }
            }
            let nl = at + rel;
            if !carry.is_empty() {
                if carry.len() + (nl - at) > MAX_TOKEN_LINE_BYTES {
                    return (json!({ "ok": false, "error": "line-too-long" }), 0);
                }
                carry.extend_from_slice(&chunk[at..nl]);
                if !carry.is_empty() {
                    if is_claude {
                        parse_claude_line(&carry, &mut claude_col);
                    } else {
                        parse_codex_line(&carry, &mut codex_st, &mut codex_events);
                    }
                }
                carry.clear();
            } else if nl > at {
                let line = &chunk[at..nl];
                if is_claude {
                    parse_claude_line(line, &mut claude_col);
                } else {
                    parse_codex_line(line, &mut codex_st, &mut codex_events);
                }
            }
            at = nl + 1;
            end = pos - (read_n as u64) + (at as u64);
            let ev_len = if is_claude {
                claude_col.events.len()
            } else {
                codex_events.len()
            };
            if ev_len > event_cap {
                let code = if ev_len > MAX_TOKEN_EVENTS_PER_FILE {
                    "too-many-events"
                } else {
                    "batch-event-limit"
                };
                return (json!({ "ok": false, "error": code }), 0);
            }
        }
        if at < read_n {
            let rem = read_n - at;
            if carry.len() + rem > MAX_TOKEN_LINE_BYTES {
                return (json!({ "ok": false, "error": "line-too-long" }), 0);
            }
            carry.extend_from_slice(&chunk[at..read_n]);
        }
    }

    if let Some(reason) = stop_reason(deadline, cancel) {
        return (json!({ "ok": false, "error": reason }), 0);
    }

    if !is_claude {
        let ev_count = codex_events.len();
        let prev_json = if codex_st.has_prev {
            json!({
                "input_tokens": codex_st.prev_in,
                "cached_input_tokens": codex_st.prev_cr,
                "output_tokens": codex_st.prev_out,
                "reasoning_output_tokens": codex_st.prev_rs,
            })
        } else {
            JsonValue::Null
        };
        (
            json!({
                "ok": true,
                "offset": end,
                "events": codex_events,
                "state": {
                    "model": codex_st.model,
                    "total": codex_st.total,
                    "prev": prev_json,
                    "rec": codex_st.rec,
                }
            }),
            ev_count,
        )
    } else {
        let ev_count = claude_col.events.len();
        (
            json!({
                "ok": true,
                "offset": end,
                "events": claude_col.events,
            }),
            ev_count,
        )
    }
}

pub fn token_scan_jsonl(
    req: TokenScanRequest,
    deadline: Option<Instant>,
    cancel: Option<&Arc<AtomicBool>>,
) -> Result<JsonValue, String> {
    if let Some(reason) = stop_reason(deadline, cancel) {
        return Err(reason.to_owned());
    }
    if req.jobs.len() > MAX_TOKEN_JOBS_HARD_CAP {
        return Err("too-many-jobs".to_owned());
    }
    let mut out = Vec::with_capacity(req.jobs.len());
    let mut batch_events = 0usize;
    for job in &req.jobs {
        if let Some(reason) = stop_reason(deadline, cancel) {
            // Preserve all already-determined per-file results (especially `reparse-path` security rejections)
            // and mark remaining unfinished jobs with `timeout` or `cancelled`.
            out.push(json!({ "ok": false, "error": reason }));
            continue;
        }
        let budget = MAX_TOKEN_EVENTS_PER_BATCH.saturating_sub(batch_events);
        let (val, added) = scan_one_token_file(job, deadline, cancel, budget);
        batch_events = batch_events.saturating_add(added);
        out.push(val);
    }
    Ok(JsonValue::Array(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_hash_matches_js_exact_values() {
        assert_eq!(id_hash_53("msg_01ABC123"), 8_232_248_499_868_651);
        assert_eq!(id_hash_53("msg_01TestResponseId"), 2_738_582_502_873_906);
        assert_eq!(id_hash_53("한글id_😀_test"), 1_265_381_590_689_094);
        assert_eq!(id_hash_53(""), 4_542_716_992_533_132);
    }

    #[test]
    fn uuid_and_filename_matchers() {
        assert_eq!(
            extract_claude_session_id("550e8400-e29b-41d4-a716-446655440000.jsonl"),
            Some("550e8400-e29b-41d4-a716-446655440000")
        );
        assert_eq!(extract_claude_session_id("agent-1234.jsonl"), None);
        assert_eq!(
            extract_codex_session_id(
                "rollout-2026-12-09T01-02-03-550e8400-e29b-41d4-a716-446655440000.jsonl"
            ),
            Some("550e8400-e29b-41d4-a716-446655440000")
        );
        assert_eq!(extract_codex_session_id("rollout-bad.jsonl"), None);
    }

    #[test]
    fn iso8601_parser_matches_utc_offset_compact_offset_and_rejects_invalid_dates() {
        assert_eq!(parse_iso8601_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(
            parse_iso8601_ms("2026-12-09T00:00:00.123Z"),
            Some(1_796_774_400_123)
        );
        assert_eq!(
            parse_iso8601_ms("2026-12-09T09:00:00+09:00"),
            Some(1_796_774_400_000)
        );
        assert_eq!(
            parse_iso8601_ms("2026-12-09T09:00:00+0900"),
            Some(1_796_774_400_000)
        );
        assert_eq!(parse_iso8601_ms("2026-02-30T00:00:00Z"), None);
        assert_eq!(parse_iso8601_ms("2026-12-09T-1:00:00Z"), None);
        assert_eq!(parse_iso8601_ms("not-a-date"), None);
        assert_eq!(norm_win_key(r"C:\Users\Équipe\a.jsonl"), norm_win_key(r"c:/users/équipe/a.jsonl"));
    }

    #[test]
    fn claude_fast_path_directly_verified_matches_slow_path_and_rejects_nested_fake_records() {
        let big_pad = "Z".repeat(2500);
        let fast_line = format!(
            r#"{{"message":{{"model":"claude-opus-5-5","id":"msg_01ABC123","content":[{{"type":"text","text":"{big_pad}"}}],"usage":{{"input_tokens":100,"output_tokens":50,"cache_read_input_tokens":20,"cache_creation_input_tokens":10,"output_tokens_details":{{"thinking_tokens":5}}}}}},"type":"assistant","uuid":"u1","timestamp":"2026-12-09T00:00:00.000Z"}}"#
        );
        let bytes = fast_line.as_bytes();
        let tail = &bytes[bytes.len() - CLAUDE_TAIL_WINDOW..];

        // Directly assert parse_claude_fast returns true (cannot silently fall back to slow path).
        let mut col_fast = ClaudeEventCollector::new();
        assert!(parse_claude_fast(bytes, tail, &mut col_fast));
        assert_eq!(col_fast.events.len(), 1);

        // Compare field-by-field against parse_claude_slow on the exact same input.
        let mut col_slow = ClaudeEventCollector::new();
        parse_claude_slow(bytes, &mut col_slow);
        assert_eq!(col_slow.events.len(), 1);
        let f = &col_fast.events[0];
        let s = &col_slow.events[0];
        assert_eq!(f.model, s.model);
        assert_eq!(f.id, s.id);
        assert_eq!(f.h, s.h);
        assert_eq!(f.in_tok, s.in_tok);
        assert_eq!(f.out, s.out);
        assert_eq!(f.cr, s.cr);
        assert_eq!(f.cw, s.cw);
        assert_eq!(f.rs, s.rs);
        assert_eq!(f.t, s.t);

        // Whitespace-formatted valid JSON (`"type": "assistant"`) must not be dropped by prefilter.
        let spaced = br#"{ "type": "assistant", "timestamp": "2026-12-09T09:00:00+0900", "requestId": "msg_01ABC123", "message": { "model": "claude-opus-5-5", "usage": { "input_tokens": 10, "output_tokens": 20 } } }"#;
        let mut col_spaced = ClaudeEventCollector::new();
        parse_claude_line(spaced, &mut col_spaced);
        assert_eq!(col_spaced.events.len(), 1);
        assert_eq!(col_spaced.events[0].out, 20);
        assert_eq!(col_spaced.events[0].t, Some(1_796_774_400_000i64));

        // Nested assistant object inside a user/tool_result record must NOT be counted!
        let nested_user = format!(
            r#"{{"type":"user","timestamp":"2026-12-09T00:00:00Z","toolUseResult":{{"nested":{fast_line}}}}}"#
        );
        let mut col_nested = ClaudeEventCollector::new();
        parse_claude_line(nested_user.as_bytes(), &mut col_nested);
        assert_eq!(col_nested.events.len(), 0);

        // Raw source code line containing assistant test string must NOT be counted!
        let code_line = format!(r##"let s = br#"{fast_line}"#;"##);
        let mut col_code = ClaudeEventCollector::new();
        parse_claude_line(code_line.as_bytes(), &mut col_code);
        assert_eq!(col_code.events.len(), 0);

        // Concatenated two JSON objects on one line (CB3) and missing comma before "type" (GB12) must both yield 0 events.
        let concat_line = format!(r#"{{"type":"user"}}{fast_line}"#);
        let mut col_concat = ClaudeEventCollector::new();
        parse_claude_line(concat_line.as_bytes(), &mut col_concat);
        assert_eq!(col_concat.events.len(), 0);

        let missing_comma = fast_line.replacen(r#"}},"type":"assistant""#, r#"}}"type":"assistant""#, 1);
        let mut col_bad_comma = ClaudeEventCollector::new();
        parse_claude_line(missing_comma.as_bytes(), &mut col_bad_comma);
        assert_eq!(col_bad_comma.events.len(), 0);

        // Carbon B1: empty message.id ("") must fall back to non-empty requestId, matching JS `msg.id || o.requestId`
        let empty_id_line = br#"{"message":{"model":"claude-opus-5-5","id":"","usage":{"input_tokens":7,"output_tokens":13}},"requestId":"req_fallback_1","type":"assistant","timestamp":"2026-12-09T01:02:03Z"}"#;
        let mut col_empty_id = ClaudeEventCollector::new();
        parse_claude_line(empty_id_line, &mut col_empty_id);
        assert_eq!(col_empty_id.events.len(), 1);
        assert_eq!(col_empty_id.events[0].id.as_deref(), Some("req_fallback_1"));
        assert_eq!(col_empty_id.events[0].h, Some(id_hash_53("req_fallback_1")));

        // Both empty -> id is None
        let both_empty_line = br#"{"message":{"model":"claude-opus-5-5","id":"","usage":{"input_tokens":7,"output_tokens":13}},"requestId":"","type":"assistant","timestamp":"2026-12-09T01:02:03Z"}"#;
        let mut col_both_empty = ClaudeEventCollector::new();
        parse_claude_line(both_empty_line, &mut col_both_empty);
        assert_eq!(col_both_empty.events.len(), 1);
        assert_eq!(col_both_empty.events[0].id, None);
        assert_eq!(col_both_empty.events[0].h, None);
    }

    #[test]
    fn codex_parser_handles_spaced_json_missing_total_tokens_and_usage_record() {
        let mut st = CodexState {
            model: None,
            total: None,
            prev_in: 0,
            prev_cr: 0,
            prev_out: 0,
            prev_rs: 0,
            has_prev: false,
            rec: false,
        };
        let mut evs = Vec::new();
        // Spaced JSON with keys in non-standard order must still parse
        parse_codex_line(
            br#"{ "payload": { "model": "gpt-6.2-sol" }, "type": "turn_context", "timestamp": "2026-12-09T00:00:00Z" }"#,
            &mut st,
            &mut evs,
        );
        assert_eq!(st.model.as_deref(), Some("gpt-6.2-sol"));

        // Empty-timestamp token_usage_record must NOT set st.rec = true
        parse_codex_line(
            br#"{"timestamp":"","type":"token_usage_record","payload":{"usage":{"input_tokens":50,"output_tokens":10}}}"#,
            &mut st,
            &mut evs,
        );
        assert!(!st.rec);

        // Two consecutive token_count records with null/missing total_tokens must both emit deltas
        parse_codex_line(
            br#"{"timestamp":"2026-12-09T00:00:01Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"total_tokens":null,"input_tokens":100,"cached_input_tokens":20,"output_tokens":30}}}}"#,
            &mut st,
            &mut evs,
        );
        parse_codex_line(
            br#"{"timestamp":"2026-12-09T00:00:02Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"total_tokens":null,"input_tokens":150,"cached_input_tokens":20,"output_tokens":45}}}}"#,
            &mut st,
            &mut evs,
        );
        assert_eq!(evs.len(), 2);
        assert_eq!(evs[0].in_tok, 80);
        assert_eq!(evs[1].in_tok, 50);
        assert_eq!(evs[1].out, 15);
    }
}
