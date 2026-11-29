use regex::RegexBuilder;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{error::Error, fs, os::windows::fs::MetadataExt, path::Path};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;

// Windows FILETIME and .NET DateTime both count 100-ns ticks, from 1601 and 0001.
const TICKS_TO_1601: u64 = 504_911_232_000_000_000;

type ScanResult<T> = Result<T, Box<dyn Error>>;

pub fn run(input: Value) -> ScanResult<Value> {
    let roots = input["roots"].as_array().ok_or("missing roots")?;
    let skip = RegexBuilder::new(input["skip"].as_str().ok_or("missing skip pattern")?)
        .case_insensitive(true)
        .build()?;
    let mut rows = Vec::with_capacity(roots.len());
    for root in roots {
        rows.push(scan(root.as_str().ok_or("invalid root")?, &skip)?);
    }
    Ok(Value::Array(rows))
}

fn scan(root: &str, skip: &regex::Regex) -> ScanResult<Value> {
    let mut stack = vec![(Path::new(root).to_owned(), String::new())];
    let mut files = Vec::new();
    let mut markdown = Vec::new();
    while let Some((directory, prefix)) = stack.pop() {
        for entry in fs::read_dir(directory)? {
            let entry = entry?;
            // On Windows DirEntry metadata comes from directory enumeration.
            let metadata = entry.metadata()?;
            if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0 {
                continue;
            }
            let name = entry
                .file_name()
                .into_string()
                .map_err(|_| "invalid UTF-16 name")?;
            let relative = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{prefix}/{name}")
            };
            if metadata.is_dir() {
                if !skip.is_match(&name) {
                    stack.push((entry.path(), relative));
                } else if !name.is_ascii() {
                    // The two regex engines differ on a few Unicode case folds (e.g. ſ).
                    // Use PowerShell if excluding the directory relies on a non-ASCII letter.
                    let ascii_shape: String = name
                        .chars()
                        .map(|c| if c.is_ascii() { c } else { '_' })
                        .collect();
                    if !skip.is_match(&ascii_shape) {
                        return Err("ambiguous case-insensitive directory match".into());
                    }
                }
                continue;
            }
            let ticks = TICKS_TO_1601
                .checked_add(metadata.last_write_time())
                .ok_or("file time overflow")?;
            files.push(format!("{relative}\0{}\0{ticks}", metadata.file_size()));
            if name
                .as_bytes()
                .last_chunk::<3>()
                .is_some_and(|suffix| suffix.eq_ignore_ascii_case(b".md"))
            {
                markdown.push(relative);
            }
        }
    }
    // StringComparer.Ordinal compares UTF-16 code units, including surrogate pairs.
    for values in [&mut files, &mut markdown] {
        values.sort_unstable_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    }
    let mut digest = Sha256::new();
    for (index, file) in files.iter().enumerate() {
        if index != 0 {
            digest.update(b"\n");
        }
        digest.update(file.as_bytes());
    }
    Ok(
        json!({"root": root, "fingerprint": format!("{:x}", digest.finalize()), "files": files.len(), "md": markdown}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::Write,
        process::{Command, Stdio},
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn fingerprint_and_markdown_match_powershell() -> ScanResult<()> {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
        let folder =
            std::env::temp_dir().join(format!("synk-scan-test-{}-{nonce}", std::process::id()));
        fs::create_dir(&folder)?;
        let result = compare_with_powershell(&folder);
        fs::remove_dir_all(&folder)?;
        result
    }

    fn compare_with_powershell(root: &Path) -> ScanResult<()> {
        let empty = root.join("empty");
        let skipped = root.join("dISt-한글");
        fs::create_dir(&empty)?;
        fs::create_dir(&skipped)?;
        fs::write(skipped.join("ignore.md"), b"skip")?;
        // UTF-8 and UTF-16 disagree on the order of the last two leading characters.
        for name in [".MD", "한 글.txt", "😀.mD", "\u{e000}.md"] {
            fs::write(root.join(name), name)?;
        }
        let input = json!({"roots": [root, empty], "skip": r"^(?:\.git|dist(?:-.+)?)$"});
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../onedrive-worktree-scan.ps1");
        let mut child = Command::new("pwsh.exe")
            .args(["-NoProfile", "-NonInteractive", "-File"])
            .arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        child
            .stdin
            .take()
            .unwrap()
            .write_all(input.to_string().as_bytes())?;
        let output = child.wait_with_output()?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).into_owned().into());
        }
        let expected: Value = serde_json::from_slice(&output.stdout)?;
        let actual = run(input)?;
        assert_eq!(actual, expected);
        assert_eq!(actual[0]["files"], 4);
        assert_eq!(actual[0]["md"], json!([".MD", "😀.mD", "\u{e000}.md"]));
        Ok(())
    }
}
