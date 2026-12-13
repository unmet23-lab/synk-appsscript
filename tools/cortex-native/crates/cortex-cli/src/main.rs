use cortex_core::{Deadline, RequestFrame, ResponseFrame, EXIT_VIOLATION};
use std::{
    env,
    io::{self, BufRead, Write},
    time::Instant,
};

fn main() {
    let start = Instant::now();
    let args: Vec<_> = env::args().skip(1).collect();
    if args == ["--version"] {
        println!("synk-cortex {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if args.len() == 2
        && args[1] == "--stdio-json-stream"
        && matches!(args[0].as_str(), "retro-mask" | "retro-extract")
    {
        if stream(&args[0]).is_err() {
            std::process::exit(EXIT_VIOLATION);
        }
        return;
    }
    if args.len() != 2 || args[1] != "--stdio-json" {
        eprintln!("synk-cortex <cmd> --stdio-json");
        std::process::exit(EXIT_VIOLATION);
    }
    let mut id = String::new();
    let outcome = serde_json::from_reader::<_, RequestFrame>(io::stdin().lock())
        .map_err(|e| e.to_string())
        .and_then(|request| {
            id.clone_from(&request.request_id);
            if id.is_empty()
                || request.workspace_root.is_empty()
                || request.cmd != args[0]
                || !request.payload.is_object()
            {
                return Err("CORTEX_NATIVE_REQUEST_INVALID".into());
            }
            let deadline = Deadline::new(start, request.timeout_ms);
            deadline.check()?;
            let out = match request.cmd.as_str() {
                "wal-commit" | "wal-recover" => return cortex_wal::execute(&request),
                "worker-memory" => cortex_memory::execute(&request, deadline)?,
                "comprehension-gate" | "ast-weakening" | "import-graph" => {
                    cortex_lex::execute(&request, deadline)?
                }
                "ledger-append" | "spool-append" | "spool-scan" | "distill-pack" => {
                    return cortex_ledger::execute(&request, deadline)
                }
                "ledger-drain" => return cortex_net::execute(&request, deadline),
                "schedule-stall-scan" | "retro-mask" | "retro-extract" => {
                    cortex_transcript::execute(&request, deadline, None)?
                }
                _ => cortex_scan::execute(&request, deadline)?,
            };
            deadline.check()?;
            Ok(out)
        });
    let frame = ResponseFrame::new(id, start, outcome);
    let mut output = io::stdout().lock();
    if serde_json::to_writer(&mut output, &frame).is_err()
        || writeln!(output).is_err()
        || output.flush().is_err()
    {
        std::process::exit(EXIT_VIOLATION);
    }
    std::process::exit(frame.exit_code)
}

// A long-lived read-only connection amortizes regex compilation. Each page
// has the same request id. Only the final page carries the range digest.
fn stream(cmd: &str) -> Result<(), String> {
    let mut out = io::BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let start = Instant::now();
        let req: RequestFrame =
            serde_json::from_str(&line.map_err(|_| "read")?).map_err(|_| "request")?;
        if req.cmd != cmd
            || req.workspace_root.is_empty()
            || req.request_id.is_empty()
            || !req.payload.is_object()
        {
            return Err("CORTEX_NATIVE_REQUEST_INVALID".into());
        }
        let deadline = Deadline::new(start, req.timeout_ms);
        let mut send = |result| {
            let frame = ResponseFrame::new(req.request_id.clone(), start, result);
            serde_json::to_writer(&mut out, &frame).map_err(|_| "encode")?;
            writeln!(out)
                .and_then(|_| out.flush())
                .map_err(|_| "write".to_string())
        };
        let result = cortex_transcript::execute(&req, deadline, Some(&mut |page| send(Ok(page))));
        send(result)?;
    }
    Ok(())
}
