use cortex_core::{Deadline, RequestFrame, ResponseFrame, EXIT_VIOLATION};
use std::{
    env,
    io::{self, Write},
    time::Instant,
};

fn main() {
    let start = Instant::now();
    let args: Vec<_> = env::args().skip(1).collect();
    if args == ["--version"] {
        println!("synk-cortex {}", env!("CARGO_PKG_VERSION"));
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
