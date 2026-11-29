mod ocr;
mod priority;
mod scan;

use std::{env, error::Error, io};

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn Error>> {
    let command = env::args().nth(1).ok_or("missing helper command")?;
    let input = serde_json::from_reader(io::stdin().lock())?;
    let output = match command.as_str() {
        "ocr" => ocr::run(input)?,
        "worktree-scan" => scan::run(input)?,
        "ancestors" | "io-priority" => priority::run(&command, input)?,
        _ => return Err("unknown helper command".into()),
    };
    serde_json::to_writer(io::stdout().lock(), &output)?;
    Ok(())
}
