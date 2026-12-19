mod archive;
mod doc_graph;
mod marketing_scan;
mod policy;
mod refs;
mod repo_inventory;
pub mod retired;
mod source;
mod stale;

use aho_corasick::AhoCorasick;
use cortex_core::{Deadline, RequestFrame, EXIT_VIOLATION};
use rayon::prelude::*;
use serde_json::{json, Value};
use std::path::Path;

pub fn execute(request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
    execute_with_recent(request, deadline, None)
}

#[derive(Default)]
pub struct IsolationSession(source::Recent);

impl IsolationSession {
    pub fn scan(&mut self, request: &RequestFrame, deadline: Deadline) -> Result<Value, String> {
        let outcome = deadline.check().and_then(|()| {
            if request.cmd != "solio-isolation" {
                return Err("CORTEX_NATIVE_UNKNOWN_COMMAND".into());
            }
            let report = execute_with_recent(request, deadline, Some(&mut self.0))?;
            deadline.check()?;
            Ok(report)
        });
        if outcome.is_err() || request.payload["skipSource"] == true {
            self.0 = source::Recent::default();
        }
        outcome
    }
}

fn execute_with_recent(
    request: &RequestFrame,
    deadline: Deadline,
    recent: Option<&mut source::Recent>,
) -> Result<Value, String> {
    let payload = &request.payload;
    match request.cmd.as_str() {
        "solio-index" => {
            let mut rows = String::new();
            source::scan(
                Path::new(&request.workspace_root),
                &mut vec![],
                deadline,
                Some(&mut rows),
                None,
            )?;
            Ok(json!({"rows":rows}))
        }
        "solio-isolation" => {
            let root = Path::new(
                payload["repoRoot"]
                    .as_str()
                    .unwrap_or(&request.workspace_root),
            );
            let mut violations = Vec::new();
            let scanned = if payload["skipSource"] == true {
                0
            } else {
                source::scan(root, &mut violations, deadline, None, recent)?
            };
            let paths = match payload.get("bundlePaths") {
                Some(v) => v.as_array().ok_or("invalid bundlePaths")?.as_slice(),
                None => &[],
            };
            let entries = archive::scan(paths, &mut violations, deadline)?;
            let ok = violations.is_empty();
            Ok(
                json!({"ok":ok,"code":if ok {0} else {EXIT_VIOLATION},"repoRoot":root,
                "scannedSourceFiles":scanned,"scannedBundleEntries":entries,"violations":violations}),
            )
        }
        "purge-scan" => purge(payload, deadline),
        "retired-paths" => retired::execute(payload, deadline),
        "retired-paths-scan" => retired::scan(request, deadline),
        "stale-scan" => stale::execute(request, deadline),
        "doc-graph-scan" => doc_graph::execute(request, deadline),
        "marketing-scan" => marketing_scan::execute(request, deadline),
        "repo-inventory" => repo_inventory::execute(request, deadline),
        _ => Err("CORTEX_NATIVE_UNKNOWN_COMMAND".into()),
    }
}

// One ordered bit per already decoded/masked index blob. Pattern-heavy Python
// and numeric slug rules stay with the JS verifier.
fn purge(payload: &Value, deadline: Deadline) -> Result<Value, String> {
    let tokens: Vec<_> = payload["tokens"]
        .as_array()
        .ok_or("missing tokens")?
        .iter()
        .map(|s| s.as_str().filter(|s| !s.is_empty()).ok_or("invalid token"))
        .collect::<Result<_, _>>()?;
    let matcher = AhoCorasick::new(tokens).map_err(|e| e.to_string())?;
    let word = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-');
    let hits: Vec<bool> = payload["texts"]
        .as_array()
        .ok_or("missing texts")?
        .par_iter()
        .map(|s| {
            deadline.check()?;
            let bytes = s.as_str().ok_or("invalid text")?.as_bytes();
            Ok(matcher.find_overlapping_iter(bytes).any(|m| {
                (m.start() == 0 || !word(bytes[m.start() - 1]))
                    && (m.end() == bytes.len() || !word(bytes[m.end()]))
            }))
        })
        .collect::<Result<_, String>>()?;
    Ok(json!({"hits":hits}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boundaries_are_ordered_and_allow_overlapping_matches() {
        let payload = json!({"tokens":["old","old-id"],"texts":["old-id/sub","id-old","_old","old-id2","old"]});
        let deadline = Deadline::new(std::time::Instant::now(), 5000);
        assert_eq!(
            purge(&payload, deadline).unwrap()["hits"],
            json!([true, false, false, false, true])
        );
        assert!(purge(&json!({"tokens":[""],"texts":[]}), deadline).is_err());
    }
}
