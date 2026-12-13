//! Stateless classification of per-path unified patches. Caller owns Git I/O.
use regex::Regex;
use serde_json::{json, Value};

const INVALID: &str = "GIT_DIFF_INVALID";
const MAX_SAFE: u64 = (1u64 << 53) - 1;

fn number(v: &Value) -> Result<u64, String> {
    v.as_u64()
        .filter(|n| *n <= MAX_SAFE)
        .ok_or_else(|| INVALID.into())
}

pub fn classify(payload: &Value) -> Result<Value, String> {
    let limit = number(&payload["largeBytes"])?;
    let header = Regex::new(r"^@@ -([0-9]+)(?:,([0-9]+))? \+([0-9]+)(?:,([0-9]+))? @@").unwrap();
    let mut files = Vec::new();
    for item in payload["files"].as_array().ok_or(INVALID)? {
        let path = item["path"].as_str().ok_or(INVALID)?;
        let patch = item["patch"].as_str().ok_or(INVALID)?;
        let bytes = number(&item["bytes"])?;
        let mut hunks = Vec::new();
        let (mut lf, mut crlf, mut added, mut removed) = (0usize, 0usize, 0usize, 0usize);
        let mut binary = false;
        let mut no_newline = false;
        let mut lines = patch.split_terminator('\n').peekable();
        while let Some(line) = lines.next() {
            if let Some(m) = header.captures(line) {
                let n = |i| -> Result<u64, String> {
                    m.get(i).map_or(Ok(1), |x| {
                        x.as_str()
                            .parse::<u64>()
                            .ok()
                            .filter(|n| *n <= MAX_SAFE)
                            .ok_or_else(|| INVALID.into())
                    })
                };
                hunks.push(
                    json!({"oldStart":n(1)?,"oldLines":n(2)?,"newStart":n(3)?,"newLines":n(4)?}),
                );
            } else if line.starts_with("Binary files ") || line == "GIT binary patch" {
                binary = true;
            } else if !hunks.is_empty() {
                if line.starts_with("\\ No newline at end of file") {
                    no_newline = true;
                    continue;
                }
                match line.as_bytes().first() {
                    Some(b'+') => added += 1,
                    Some(b'-') => removed += 1,
                    _ => continue,
                }
                // The LF before this Git marker belongs to the patch, not the blob.
                if lines
                    .peek()
                    .is_some_and(|next| next.starts_with("\\ No newline at end of file"))
                {
                    continue;
                }
                if line.ends_with('\r') {
                    crlf += 1;
                } else {
                    lf += 1;
                }
            }
        }
        let eol = match (lf, crlf) {
            (0, 0) => "none",
            (0, _) => "crlf",
            (_, 0) => "lf",
            _ => "mixed",
        };
        files.push(
            json!({"path":path,"bytes":bytes,"large":bytes>=limit,"binary":binary,
            "hunks":hunks,"added":added,"removed":removed,"eol":eol,"noNewline":no_newline}),
        );
    }
    Ok(json!({"files":files}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn zero_count_and_implicit_count() {
        let result = classify(&json!({"largeBytes":10,"files":[
            {"path":"가","bytes":10,"patch":"@@ -0,0 +1 @@\n+x\r\n"}]}))
        .unwrap();
        let file = &result["files"][0];
        assert_eq!(
            file["hunks"][0],
            json!({"oldStart":0,"oldLines":0,"newStart":1,"newLines":1})
        );
        assert_eq!(file["eol"], "crlf");
        assert_eq!(file["large"], true);
    }
}
