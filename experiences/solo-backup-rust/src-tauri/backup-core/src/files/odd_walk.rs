//! Read a batch of directories for the worker's trailing-dot/space check. The worker
//! owns the time limit, both read slots, unreadable-path reporting, and the final root check.
use serde_json::{json, Value};
use std::{ptr, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use windows_sys::Win32::{Foundation::{GetLastError, ERROR_NO_MORE_FILES, HANDLE, INVALID_HANDLE_VALUE}, Storage::FileSystem::*};

// Include space for the arrays, property names, call-result envelope, id and newline.
const PATH_BYTES: usize = crate::protocol::MAX_REQUEST - 256;
const BATCH_DIRS: usize = 512;
const BATCH_TIME: Duration = Duration::from_millis(100);

struct Find(HANDLE);
impl Drop for Find {
    fn drop(&mut self) { unsafe { FindClose(self.0); } }
}

// Inputs from the backup engine are absolute local-drive paths. Other spellings use
// the existing JS path handling (including UNC, extended prefixes and paths to normalize).
fn supported(dir: &str) -> bool {
    let b = dir.as_bytes();
    if b.len() < 3 || !b[0].is_ascii_alphabetic() || b[1..3] != *b":\\" { return false; }
    let tail = &dir[3..];
    tail.is_empty() || tail.split('\\').all(|part| !part.is_empty() && part != "." && part != ".."
        && !part.bytes().any(|b| b < 32 || matches!(b, b'/' | b':' | b'?' | b'*' | b'<' | b'>' | b'"' | b'|')))
}

// Includes both JSON quotes and a comma. Non-ASCII UTF-8 is emitted verbatim by serde_json.
fn path_bytes(p: &str) -> usize {
    p.len() + 3 + p.bytes().map(|b| match b { b'"' | b'\\' => 1, 0..=31 => 5, _ => 0 }).sum::<usize>()
}

#[derive(Default)]
struct Found { dirs: Vec<String>, names: Vec<String>, bytes: usize }

fn read(dir: &str, deadline: Instant, capacity: usize) -> Option<Found> {
    let base = dir.trim_end_matches('\\');
    let pattern: Vec<u16> = format!(r"\\?\{base}\*").encode_utf16().chain([0]).collect();
    let mut entry: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
    let h = unsafe { FindFirstFileExW(pattern.as_ptr(), FindExInfoBasic, &mut entry as *mut _ as *mut _,
        FindExSearchNameMatch, ptr::null(), 0) };
    if h == INVALID_HANDLE_VALUE { return None; }
    let handle = Find(h);
    let mut found = Found::default();
    let mut entries = 0usize;
    loop {
        let name = &entry.cFileName[..entry.cFileName.iter().position(|&unit| unit == 0).unwrap_or(entry.cFileName.len())];
        if name != [46] && name != [46, 46] {
            let odd = matches!(name.last(), Some(46 | 32));
            // libuv classifies each reparse tag, with an additional lstat for links.
            // Retry this whole directory through JS before publishing any of its children.
            if !odd && entry.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0 { return None; }
            if odd || entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY != 0 {
                let name = String::from_utf16(name).ok()?;
                // A Win32 wildcard in an NT-created name cannot be safely reopened with FindFirstFileExW.
                if name.bytes().any(|b| matches!(b, b'?' | b'*' | b'\\' | b'/')) { return None; }
                let child = format!(r"{base}\{name}");
                found.bytes += path_bytes(&child);
                if found.bytes > capacity { return None; }
                if odd { found.names.push(child); } else { found.dirs.push(child); }
            }
        }
        entries += 1;
        if entries % 128 == 0 && Instant::now() >= deadline { return None; }
        if unsafe { FindNextFileW(handle.0, &mut entry) } == 0 {
            return (unsafe { GetLastError() } == ERROR_NO_MORE_FILES).then_some(found);
        }
    }
}

/// Return remaining directories, odd names and directories for one JS read each.
/// Null hands the input back to JS. A single unreadable or oversized directory is retried on its own.
pub(super) fn batch(input: &Value, split: bool, until_ms: u64) -> Value {
    let seeds = match input {
        Value::Array(items) if (1..=32).contains(&items.len()) => items.as_slice(),
        Value::String(_) => std::slice::from_ref(input),
        _ => return Value::Null,
    };
    let mut dirs = Vec::new();
    let mut bytes = 0;
    for seed in seeds.iter().rev() {
        let Some(dir) = seed.as_str().filter(|p| supported(p)) else { return Value::Null };
        bytes += path_bytes(dir);
        if bytes > PATH_BYTES { return Value::Null; }
        dirs.push(dir.to_owned());
    }
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let remaining = Duration::from_millis(until_ms).saturating_sub(now);
    let deadline = Instant::now() + remaining.min(BATCH_TIME);
    let mut names = Vec::new();
    let mut retry = Vec::new();
    for _ in 0..BATCH_DIRS {
        if Instant::now() >= deadline { break; }
        let Some(at) = dirs.pop() else { break };
        bytes -= path_bytes(&at);
        match read(&at, deadline, PATH_BYTES - bytes) {
            Some(mut found) => {
                bytes += found.bytes;
                dirs.append(&mut found.dirs);
                names.append(&mut found.names);
            }
            None => { retry.push(at); break; }
        }
        // Return anything that changes the warning before another directory read can block.
        if !names.is_empty() || (split && dirs.len() > 1) { break; }
    }
    json!({ "dirs": dirs, "names": names, "retry": retry })
}
