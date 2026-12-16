//! Reuse only byte-verified source parses. Rebuild the graph and verdict every time.
use cortex_core::{Deadline, RequestFrame, ResponseFrame};
use std::{
    io::{self, BufRead, Write},
    time::Instant,
};

pub(super) fn serve() -> Result<(), String> {
    let mut session = cortex_scan::IsolationSession::default();
    let mut out = io::BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let start = Instant::now();
        let req: RequestFrame =
            serde_json::from_str(&line.map_err(|_| "read")?).map_err(|_| "request")?;
        if req.cmd != "solio-isolation"
            || req.request_id.is_empty()
            || req.workspace_root.is_empty()
            || req.payload["repoRoot"].as_str() != Some(&req.workspace_root)
            || req.payload["skipSource"] != false
            || !req.payload["bundlePaths"].is_array()
        {
            return Err("invalid scan".into());
        }
        let deadline = Deadline::new(start, req.timeout_ms);
        let outcome = session.scan(&req, deadline);
        let frame = ResponseFrame::new(req.request_id, start, outcome);
        serde_json::to_writer(&mut out, &frame).map_err(|_| "write")?;
        out.write_all(b"\n")
            .and_then(|_| out.flush())
            .map_err(|_| "flush")?;
    }
    Ok(())
}
