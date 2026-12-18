//! High-speed Windows JSONL directory scanner (`office_scan_jsonl`) for Solio desktop.
//! The token usage log scanner (`token_scan_jsonl`) was removed on 2026-12-18 together with
//! the Solio per-model token feature.
//!
//! Security & parity invariants:
//! - Uses `FindFirstFileExW` / Win32 attributes + `lstat` to reject `FILE_ATTRIBUTE_REPARSE_POINT`
//!   at top, intermediate, and leaf path components without following symlinks or junctions.
//! - Uses `\\?\` extended-length paths for Win32 APIs so paths > 260 chars never silently drop.
//! - Enforces cooperative `deadline` checks across directory loops, file checks, and right before
//!   returning results.
use std::collections::{HashMap, HashSet};
use std::fs;
use std::mem::{size_of, zeroed};
use std::os::windows::fs::MetadataExt;
use std::ptr;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Instant;

use serde::Deserialize;
use serde_json::{json, Value as JsonValue};
use windows_sys::Win32::Foundation::{
    GetLastError, ERROR_FILE_NOT_FOUND, ERROR_NO_MORE_FILES, ERROR_PATH_NOT_FOUND,
    INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, FileBasicInfo, FileStandardInfo, FindClose, FindFirstFileExW, FindNextFileW,
    FindExInfoBasic, FindExSearchNameMatch, GetFileInformationByHandleEx,
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_BASIC_INFO,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_STANDARD_INFO, FIND_FIRST_EX_LARGE_FETCH,
    OPEN_EXISTING, WIN32_FIND_DATAW,
};

use crate::authenticode::deadline_exceeded;
use crate::win_util::{from_wide_nul_terminated, to_wide_null, OwnedHandle};

const FILETIME_UNIX_EPOCH_TICKS: i128 = 116_444_736_000_000_000;
const MAX_OFFICE_FILES_HARD_CAP: usize = 50_000;
const MAX_SUBAGENT_FILES_HARD_CAP: usize = 500;

#[inline]
fn is_cancelled(cancel: Option<&Arc<AtomicBool>>) -> bool {
    cancel.is_some_and(|c| c.load(Ordering::Acquire))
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
        if iter_count.is_multiple_of(64) {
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
        if checked.is_multiple_of(64) {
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

#[cfg(test)]
mod tests {
    use super::*;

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
    fn known_file_keys_fold_unicode_case_and_separators() {
        assert_eq!(
            norm_win_key(r"C:\Users\Équipe\a.jsonl"),
            norm_win_key(r"c:/users/équipe/a.jsonl")
        );
    }
}
