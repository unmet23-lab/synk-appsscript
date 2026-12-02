//! Keep JSON parsing and UTF-16 counting proportional to appended bytes. The index never
//! holds prompts or tool bodies. Context text is fetched from the open transcript only.
use super::*;
use std::fs::Metadata;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;

#[derive(Serialize, Deserialize)]
struct Row {
    at: u64,
    bytes: usize,
    units: usize,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    boundary: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    injection: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    paths: Vec<(String, bool)>,
}

fn row(at: u64, line: &[u8]) -> Option<Row> {
    if line.first() != Some(&b'{') || line.len() > MAX_LINE_UNITS * 4 {
        return None;
    }
    let raw = String::from_utf8_lossy(line);
    let units = raw.encode_utf16().count();
    if units > MAX_LINE_UNITS {
        return None;
    }
    let mut injection = None;
    let mut paths = Vec::new();
    let boundary = record_details(&raw, &mut injection, |p, e| paths.push((p, e)))?;
    Some(Row {
        at,
        bytes: line.len(),
        units,
        boundary,
        injection,
        paths,
    })
}

#[derive(Serialize, Deserialize)]
struct Index {
    version: String,
    path: PathBuf,
    identity: String,
    modified: u128,
    size: u64,
    // Start of an unfinished line, or EOF when the last line had a newline.
    next: u64,
    ends: String,
    whole: Option<String>,
    start_time: Option<String>,
    rows: Vec<Row>,
}

#[cfg(windows)]
fn identity(file: &File, meta: &Metadata) -> io::Result<String> {
    use std::os::windows::{fs::MetadataExt, io::AsRawHandle};
    #[repr(C)]
    struct FileIdInfo {
        volume: u64,
        id: [u8; 16],
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetFileInformationByHandleEx(
            handle: *mut std::ffi::c_void,
            class: i32,
            info: *mut std::ffi::c_void,
            size: u32,
        ) -> i32;
    }
    let mut info = FileIdInfo {
        volume: 0,
        id: [0; 16],
    };
    // FILE_ID_INFO (class FileIdInfo = 18) identifies the opened file even as its name is replaced.
    let ok = unsafe {
        GetFileInformationByHandleEx(
            file.as_raw_handle(),
            18,
            (&mut info as *mut FileIdInfo).cast(),
            std::mem::size_of::<FileIdInfo>() as u32,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(format!(
        "{}:{:?}:{}",
        info.volume,
        info.id,
        meta.creation_time()
    ))
}

#[cfg(unix)]
fn identity(_file: &File, meta: &Metadata) -> io::Result<String> {
    use std::os::unix::fs::MetadataExt;
    Ok(format!(
        "{}:{}:{:?}",
        meta.dev(),
        meta.ino(),
        meta.created().ok()
    ))
}

fn modified(meta: &Metadata) -> u128 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_nanos())
}

fn ends(f: &mut File, size: u64) -> io::Result<String> {
    let n = size.min(256);
    let mut bytes = read_range(f, 0, n)?;
    bytes.extend_from_slice(&read_range(f, size - n, n)?);
    Ok(cache::digest(&bytes).to_string())
}

// An unchanged byte count can hide a middle edit. Verify all bytes that can affect the
// result even on filesystems with coarse timestamps and on replayed transcript prefixes.
fn whole(f: &mut File, begin: u64, tail: &[u8]) -> io::Result<String> {
    let head = read_range(f, 0, begin.min(HEAD_BYTES))?;
    Ok(format!("{}:{}", cache::digest(&head), cache::digest(tail)))
}

fn parse_suffix(index: &mut Index, start: u64, bytes: &[u8], skip_first: bool) {
    let mut pos = start;
    for chunk in bytes.split_inclusive(|b| *b == b'\n') {
        let line = chunk.strip_suffix(b"\n").unwrap_or(chunk);
        if !(skip_first && pos == start) {
            if let Some(value) = row(pos, line) {
                index.rows.push(value);
            }
        }
        pos += chunk.len() as u64;
        if chunk.last() == Some(&b'\n') {
            index.next = pos;
        }
    }
}

fn context(f: &mut File, rows: &[Row], suffix: &[u8], start: u64) -> io::Result<String> {
    let mut first = rows.len();
    let mut units = 0;
    while first > 0 && units < CONTEXT_UNITS && !rows[first - 1].boundary {
        first -= 1;
        units += rows[first].units;
    }
    let rows = &rows[first..];
    let capacity = rows.iter().map(|r| r.bytes + 1).sum();
    let mut text = String::with_capacity(capacity);
    let mut pos = 0;
    while pos < rows.len() {
        let from = rows[pos].at;
        let mut end = from + rows[pos].bytes as u64;
        let mut next = pos + 1;
        while next < rows.len() && rows[next].at.saturating_sub(end) < 8192 {
            end = rows[next].at + rows[next].bytes as u64;
            next += 1;
        }
        let previous;
        let bytes = if from >= start && end - start <= suffix.len() as u64 {
            &suffix[(from - start) as usize..(end - start) as usize]
        } else {
            previous = read_range(f, from, end - from)?;
            &previous
        };
        for r in &rows[pos..next] {
            if !text.is_empty() {
                text.push('\n');
            }
            let offset = (r.at - from) as usize;
            text.push_str(&String::from_utf8_lossy(&bytes[offset..offset + r.bytes]));
        }
        pos = next;
    }
    Ok(text)
}

pub fn read_cached(
    path: &Path,
    empty_context: bool,
    limit: Option<u64>,
    file: &Path,
) -> io::Result<Transcript> {
    let mut f = match File::open(path) {
        Ok(f) => f,
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::NotFound
                    | io::ErrorKind::PermissionDenied
                    | io::ErrorKind::NotADirectory
            ) =>
        {
            return Ok(Transcript::default())
        }
        Err(e) => return Err(e),
    };
    let meta = f.metadata()?;
    if meta.is_dir() {
        return Ok(Transcript::default());
    }
    let size = limit.unwrap_or(meta.len());
    if size > meta.len() {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "transcript prefix exceeds file size",
        ));
    }
    let begin = size.saturating_sub(TAIL_BYTES);
    let key = identity(&f, &meta).ok();
    static VERSION: LazyLock<String> = LazyLock::new(|| {
        format!(
            "{}:{}",
            cache::digest(include_bytes!("transcript.rs")),
            cache::digest(include_bytes!("transcript_index.rs"))
        )
    });
    let mut old: Option<Index> = cache::read(file);
    old = old.filter(|ix| {
        key.as_ref() == Some(&ix.identity)
            && ix.path == path
            && &ix.version == &*VERSION
            && ix.size >= begin
            && ix.size <= size
            && ix.next <= ix.size
    });

    let mut data = Vec::new();
    let mut fingerprint = None;
    let mut unchanged = false;
    if let Some(ix) = &old {
        if size == ix.size {
            data = read_range(&mut f, begin, size - begin)?;
            fingerprint = Some(whole(&mut f, begin, &data)?);
            unchanged = fingerprint == ix.whole;
            if !unchanged {
                old = None;
            }
        } else if ends(&mut f, ix.size)? != ix.ends {
            old = None;
        }
    }
    let modified_before = modified(&meta);
    let start;
    let mut ix;
    match old {
        Some(prior) if unchanged => {
            ix = prior;
            start = begin;
        }
        Some(mut prior) => {
            let old_window = prior.size.saturating_sub(TAIL_BYTES);
            let partial = prior.next.max(begin);
            let long_partial = prior.size - partial > (MAX_LINE_UNITS * 4) as u64;
            start = if long_partial { prior.size } else { partial };
            prior.rows.retain(|r| r.at >= begin && r.at < partial);
            // The new window may begin at a valid JSON object nested in an otherwise invalid line.
            if begin > old_window
                && begin < start
                && prior.rows.first().is_none_or(|r| r.at != begin)
                && read_range(&mut f, begin, 1)? == b"{"
            {
                let first = read_range(
                    &mut f,
                    begin,
                    (size - begin).min((MAX_LINE_UNITS * 4 + 1) as u64),
                )?;
                if let Some(value) = row(begin, first.split(|b| *b == b'\n').next().unwrap()) {
                    prior.rows.insert(0, value);
                }
            }
            data = read_range(&mut f, start, size - start)?;
            prior.next = partial;
            parse_suffix(&mut prior, start, &data, long_partial);
            if prior.start_time.is_none() && prior.size < HEAD_BYTES {
                prior.start_time = start_time(&read_range(&mut f, 0, size.min(HEAD_BYTES))?);
            }
            prior.whole = None;
            ix = prior;
        }
        None => {
            start = begin;
            if data.is_empty() {
                data = read_range(&mut f, start, size - start)?;
            }
            let head;
            let first = if start == 0 {
                &data[..data.len().min(HEAD_BYTES as usize)]
            } else {
                head = read_range(&mut f, 0, size.min(HEAD_BYTES))?;
                &head
            };
            let hash = match fingerprint {
                Some(hash) => hash,
                None => whole(&mut f, begin, &data)?,
            };
            ix = Index {
                version: VERSION.clone(),
                path: path.to_owned(),
                identity: key.clone().unwrap_or_default(),
                modified: modified_before,
                size,
                next: start,
                ends: String::new(),
                whole: Some(hash),
                start_time: start_time(first),
                rows: Vec::new(),
            };
            parse_suffix(&mut ix, start, &data, false);
        }
    }
    let mut result = Transcript {
        size: Some(size),
        start_time: ix.start_time.clone(),
        ..Transcript::default()
    };
    let mut scores = Scores::default();
    for r in &ix.rows {
        if let Some(t) = &r.injection {
            result.last_injection = Some(t.clone());
        }
        for (p, edit) in &r.paths {
            scores.add(&mut result, p.clone(), *edit);
        }
    }
    result.places = scores.ranked();
    if !empty_context && !result.places.is_empty() {
        result.context = context(&mut f, &ix.rows, &data, start)?;
    }
    if key.is_some() && !unchanged {
        ix.ends = ends(&mut f, size)?;
        ix.size = size;
        ix.modified = modified_before;
        let after = f.metadata()?;
        if after.len() == meta.len() && modified(&after) == modified_before {
            cache::write(file, &ix);
        }
    }
    Ok(result)
}

fn start_time(head: &[u8]) -> Option<String> {
    FIRST_TIMESTAMP
        .captures(&String::from_utf8_lossy(head))
        .map(|c| c[1].to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{self, OpenOptions};
    use std::io::Write;

    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!(
                "synk-hook-offset-{}-{:?}-{}",
                std::process::id(),
                std::thread::current().id(),
                std::time::SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            fs::create_dir(&dir).unwrap();
            Self(dir)
        }
        fn transcript(&self) -> PathBuf {
            self.0.join("session.jsonl")
        }
        fn index(&self) -> PathBuf {
            self.0.join("session.index")
        }
        fn read(&self) -> Transcript {
            read_cached(&self.transcript(), false, None, &self.index()).unwrap()
        }
        fn append(&self, text: &[u8]) {
            OpenOptions::new()
                .append(true)
                .open(self.transcript())
                .unwrap()
                .write_all(text)
                .unwrap();
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn edit(name: &str) -> String {
        serde_json::json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"Edit","input":{"file_path":name}}]}}).to_string()
    }
    #[test]
    fn unfinished_rows_replacements_and_corrupt_indexes_are_rebuilt() {
        let f = Fixture::new();
        let one = edit("tools/alpha.js");
        let two = edit("tools/bravo.js");
        let marker = r#"{"type":"user","message":"not-in-the-index"}"#;
        let seed = format!("{marker}\n{one}");
        fs::write(f.transcript(), &seed[..seed.len() - 1]).unwrap();
        assert!(f.read().places.is_empty());
        f.append(b"}");
        let result = f.read();
        assert_eq!(result.places[0].name, "tools/alpha.js");
        assert!(result.context.contains(marker));
        assert!(
            !String::from_utf8_lossy(&fs::read(f.index()).unwrap()).contains("not-in-the-index")
        );
        f.append(b"x\n");
        assert!(f.read().places.is_empty()); // The formerly valid unterminated row is now invalid.
        let padding = "Q".repeat(2000);
        let base = format!(
            "{{\"type\":\"user\",\"text\":\"{padding}\"}}\n{one}\n{{\"text\":\"{padding}\"}}\n"
        );
        fs::write(f.transcript(), &base).unwrap();
        assert_eq!(f.read().places[0].name, "tools/alpha.js");
        let old_time = fs::metadata(f.transcript()).unwrap().modified().unwrap();
        fs::write(f.transcript(), base.replace(&one, &two)).unwrap();
        OpenOptions::new()
            .write(true)
            .open(f.transcript())
            .unwrap()
            .set_modified(old_time)
            .unwrap();
        assert_eq!(f.read().places[0].name, "tools/bravo.js");
        fs::write(f.index(), b"corrupt").unwrap();
        assert_eq!(f.read().places[0].edits, 1);
        // A larger replacement has the same first/last 256 old bytes. Its file ID changes.
        let next = f.0.join("replacement");
        fs::write(&next, format!("{base}\n")).unwrap();
        fs::rename(next, f.transcript()).unwrap();
        assert_eq!(f.read().places[0].name, "tools/alpha.js");
        fs::write(f.transcript(), "").unwrap();
        assert!(f.read().places.is_empty());
    }

    #[test]
    fn moving_window_rechecks_its_first_json_fragment_and_compaction_boundary() {
        let f = Fixture::new();
        let one = edit("tools/alpha.js");
        // The original first line is invalid. After one byte is appended its JSON suffix
        // becomes the first complete object in the window, and after two it disappears again.
        let mut seed = format!("!{one}\n").into_bytes();
        seed.resize(TAIL_BYTES as usize - 1, b'x');
        seed.push(b'\n');
        fs::write(f.transcript(), seed).unwrap();
        assert!(f.read().places.is_empty());
        f.append(b"\n");
        assert_eq!(f.read().places[0].name, "tools/alpha.js");
        f.append(b"\n");
        assert!(f.read().places.is_empty());
        let fresh = format!(
            "{}\n{{\"type\":\"system\",\"subtype\":\"compact_boundary\"}}\n{{\"after\":true}}",
            edit("tools/bravo.js")
        );
        fs::write(f.transcript(), fresh).unwrap();
        let s = f.read();
        assert_eq!(s.context, "{\"after\":true}");
        assert_eq!(s.places[0].name, "tools/bravo.js");
    }
}
