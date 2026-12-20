//! Recent review bundle names only. Never read a manifest or follow a link.
use crate::node_mtime_ms;
use cortex_core::{check_chain, is_link, Deadline, RequestFrame};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{fs, io::ErrorKind, path::Path};

const INVALID: &str = "CORTEX_NATIVE_REQUEST_INVALID";
const UNSAFE: &str = "CORTEX_REVIEW_BUNDLES_UNSAFE_PATH";
const READ: &str = "CORTEX_REVIEW_BUNDLES_READ";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Input<'a> {
    #[serde(borrow)]
    root: &'a Path,
    cutoff_ms: f64,
}

pub(super) fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    deadline.check()?;
    let Input { root, cutoff_ms } = Input::deserialize(&request.payload).map_err(|_| INVALID)?;
    if !cutoff_ms.is_finite() {
        return Err(INVALID.into());
    }
    if !root.is_absolute() || root != Path::new(&request.workspace_root) {
        return Err(UNSAFE.into());
    }
    check_chain(root.ancestors().last().ok_or(UNSAFE)?, root).map_err(|_| UNSAFE)?;
    let mut entries = Vec::new();
    for entry in fs::read_dir(root).map_err(|_| READ)? {
        deadline.check()?;
        entries.push(entry.map_err(|_| READ)?);
    }
    let mut names: Vec<String> = entries
        .par_iter()
        .map(|entry| {
            deadline.check()?;
            // DirEntry::metadata does not follow links and uses the directory
            // listing on Windows, including the reparse-point attribute.
            let dir = entry.metadata().map_err(|_| READ)?;
            if is_link(&dir) {
                return Err(UNSAFE.into());
            }
            if !dir.is_dir() {
                return Ok(None);
            }
            let manifest = match fs::symlink_metadata(entry.path().join("묶음.json")) {
                Ok(meta) => meta,
                Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
                Err(_) => return Err(READ.into()),
            };
            if is_link(&manifest) {
                return Err(UNSAFE.into());
            }
            if !manifest.is_file() || node_mtime_ms(manifest.modified().map_err(|_| READ)?) < cutoff_ms {
                return Ok(None);
            }
            Ok(Some(entry.file_name().into_string().map_err(|_| UNSAFE)?))
        })
        .collect::<Result<Vec<_>, String>>()?
        .into_iter()
        .flatten()
        .collect();
    deadline.check()?;
    names.sort_unstable_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    deadline.check()?;
    Ok(json!({ "names": names }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant, UNIX_EPOCH};

    fn request(root: &Path, cutoff: f64) -> RequestFrame {
        RequestFrame {
            request_id: "review".into(),
            workspace_root: root.to_str().unwrap().into(),
            cmd: "review-bundles".into(),
            timeout_ms: 5000,
            payload: json!({"root": root, "cutoffMs": cutoff}),
        }
    }

    fn run(req: &RequestFrame) -> Result<Value, String> {
        execute(req, Deadline::new(Instant::now(), req.timeout_ms))
    }

    #[test]
    fn rejects_mismatched_relative_and_invalid_requests() {
        let root = std::env::temp_dir();
        let mut req = request(&root, 0.0);
        req.workspace_root.push_str("other");
        assert_eq!(run(&req).unwrap_err(), UNSAFE);
        assert_eq!(run(&request(Path::new("relative"), 0.0)).unwrap_err(), UNSAFE);
        let mut req = request(&root, 0.0);
        req.payload["extra"] = json!(true);
        assert_eq!(run(&req).unwrap_err(), INVALID);
        req.payload = json!({"root": root, "cutoffMs": "NaN"});
        assert_eq!(run(&req).unwrap_err(), INVALID);
        req.timeout_ms = 0;
        assert_eq!(run(&req).unwrap_err(), "CORTEX_NATIVE_TIMEOUT");
    }

    #[test]
    fn includes_cutoff_ignores_missing_and_non_files_and_rejects_links() {
        let root = std::env::temp_dir().canonicalize().unwrap()
            .join(format!("review-bundles-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let cutoff = UNIX_EPOCH + Duration::from_micros(1_700_000_000_123_500);
        let req = request(&root, node_mtime_ms(cutoff));
        let ms = Duration::from_millis(1);
        for (name, time) in [("ｱ", cutoff), ("😀", cutoff + ms), ("old", cutoff - ms)] {
            let dir = root.join(name);
            fs::create_dir(&dir).unwrap();
            fs::File::create(dir.join("묶음.json")).unwrap()
                .set_modified(time)
                .unwrap();
        }
        fs::write(root.join("ordinary"), "").unwrap();
        fs::create_dir(root.join("missing")).unwrap();
        fs::create_dir_all(root.join("nested/묶음.json")).unwrap();
        fs::write(root.join("nested/묶음.json/묶음.json"), "").unwrap();
        assert_eq!(run(&req).unwrap(), json!({"names": ["😀", "ｱ"]}));

        let target = root.join("missing");
        let link = root.join("link");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&target, &link).unwrap();
        #[cfg(windows)]
        assert!(std::process::Command::new("cmd.exe")
            .args(["/d", "/c", "mklink", "/J"]).arg(&link).arg(&target)
            .output().unwrap().status.success());
        assert_eq!(run(&req).unwrap_err(), UNSAFE);
        assert_eq!(run(&request(&link, 0.0)).unwrap_err(), UNSAFE);
        fs::remove_dir_all(root).unwrap();
    }
}
