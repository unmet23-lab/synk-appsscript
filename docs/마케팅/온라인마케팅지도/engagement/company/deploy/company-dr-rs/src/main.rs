mod archive;
mod media;
mod scan;

use serde_json::{Value, json};
use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::Path;

type Result<T> = std::result::Result<T, &'static str>;

fn ensure(ok: bool, code: &'static str) -> Result<()> {
    if ok { Ok(()) } else { Err(code) }
}

// lstat rejects links and devices before open. Never block on a substituted FIFO.
fn regular(path: &Path) -> io::Result<File> {
    let before = fs::symlink_metadata(path)?;
    if !before.is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x00200000); // FILE_FLAG_OPEN_REPARSE_POINT
    }
    let file = options.open(path)?;
    let after = file.metadata()?;
    if !after.is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if (before.dev(), before.ino()) != (after.dev(), after.ino()) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
    }
    Ok(file)
}

fn run() -> Result<Value> {
    let mut args = std::env::args().skip(1);
    let cmd = args.next().ok_or("USAGE")?;
    let args: Vec<_> = args.collect();
    match cmd.as_str() {
        "dr-archive-verify" => archive::verify(&args),
        "media-hash-batch" => media::batch(&args),
        "sqlite-free-space-scan" => scan::scan(&args).map_err(|_| "RAW_READ_FAILED"),
        _ => Err("USAGE"),
    }
}

fn main() {
    // Input paths and underlying I/O/decoder errors must never reach host logs.
    std::panic::set_hook(Box::new(|_| {}));
    match run() {
        Ok(report) => println!("{report}"),
        Err(code) => {
            println!("{}", json!({"status":"rejected", "code": code}));
            std::process::exit(2);
        }
    }
}
