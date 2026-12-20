use cortex_core::{Deadline, RequestFrame, ResponseFrame, EXIT_VIOLATION};
use std::{
    env,
    io::{self, BufRead, Write},
    time::Instant,
};

mod solio;

fn main() {
    let start = Instant::now();
    let args: Vec<_> = env::args().skip(1).collect();
    if args == ["solio-isolation", "--stdio-json-stream"] {
        if solio::serve().is_err() {
            std::process::exit(EXIT_VIOLATION);
        }
        return;
    }
    if args == ["--optional-commands"] || args == ["--commands"] {
        println!("solio-isolation-stream diff-test-weakening ledger-scrub public-scan stale-scan");
        println!(
            "vault-encrypt vault-decrypt vault-hash-md5-sha256 secret-token-scan git-diff-classify retired-paths retired-paths-scan"
        );
        println!("ledger-drain-v2 doc-graph-scan doc-graph-scan-auto repo-inventory marketing-scan review-bundles");
        return;
    }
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
    // A one-shot worker may still be validating the frozen change. Only
    // compile the static rules here. The request owns all I/O and checks.
    #[cfg(windows)]
    if args[0] == "wal-commit" {
        cortex_wal::prepare_rules();
    }
    let mut id = String::new();
    let mut input = io::stdin().lock();
    // A stream encryption request has a JSON line followed by length-prefixed bytes.
    let request = if args[0] == "vault-encrypt" {
        let mut line = String::new();
        input
            .read_line(&mut line)
            .map_err(|_| "VAULT_INPUT".to_string())
            .and_then(|_| {
                serde_json::from_str::<RequestFrame>(&line).map_err(|_| "VAULT_REQUEST".into())
            })
    } else if matches!(
        args[0].as_str(),
        "retired-paths" | "retired-paths-scan" | "import-graph" | "ledger-scrub" | "diff-test-weakening" | "public-scan"
            | "stale-scan" | "doc-graph-scan"
    ) {
        // The full index can contain hundreds of MB of JSON strings.
        let mut bytes = Vec::new();
        std::io::Read::read_to_end(&mut input, &mut bytes)
            .map_err(|e| e.to_string())
            .and_then(|_| serde_json::from_slice(&bytes).map_err(|e| e.to_string()))
    } else {
        serde_json::from_reader::<_, RequestFrame>(&mut input).map_err(|e| e.to_string())
    };
    let outcome = request.and_then(|request| {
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
            "comprehension-gate" | "ast-weakening" | "import-graph" | "diff-test-weakening" => {
                cortex_lex::execute(&request, deadline)?
            }
            "ledger-append" | "spool-append" | "spool-scan" | "distill-pack" | "ledger-scrub"
            | "public-scan" => return cortex_ledger::execute(&request, deadline),
            "ledger-drain" => return cortex_net::execute(&request, deadline),
            "schedule-stall-scan" | "retro-mask" | "retro-extract" => {
                cortex_transcript::execute(&request, deadline, None)?
            }
            "vault-encrypt" | "vault-decrypt" | "vault-hash-md5-sha256" | "secret-token-scan" => {
                cortex_vault::execute(&request, deadline, input)?
            }
            "git-diff-classify" => git_diff_helper::classify(&request.payload)?,
            _ => cortex_scan::execute(&request, deadline)?,
        };
        deadline.check()?;
        Ok(out)
    });
    let frame = ResponseFrame::new(id, start, outcome);
    let stdout = io::stdout().lock();
    // An inventory is a single multi-MiB line. Batch the small writes from
    // serde_json instead of filling the stdout line buffer once per KiB.
    let sent = if matches!(args[0].as_str(), "repo-inventory" | "doc-graph-scan" | "marketing-scan") {
        write_frame(io::BufWriter::with_capacity(256 << 10, stdout), &frame)
    } else {
        write_frame(stdout, &frame)
    };
    if sent.is_err() {
        std::process::exit(EXIT_VIOLATION);
    }
    std::process::exit(frame.exit_code)
}

fn write_frame(mut output: impl Write, frame: &ResponseFrame) -> io::Result<()> {
    serde_json::to_writer(&mut output, frame)?;
    writeln!(output)?;
    output.flush()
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
