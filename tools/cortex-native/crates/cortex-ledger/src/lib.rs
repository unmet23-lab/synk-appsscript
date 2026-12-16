mod pack;
mod public_scan;
pub mod rpc;
mod scan;
mod scrub;
mod spool;

use cortex_core::{Deadline, RequestFrame, check_chain, is_link};
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io,
    path::Path,
};

pub use spool::{Disposition, drain};
type Result<T> = std::result::Result<T, String>;
const LINK: &str = "SPOOL_SYMLINK_REJECTED";
const CORRUPT: &str = "SPOOL_CORRUPT_SEGMENT";
const INVALID: &str = "INVALID_SPOOL_PAYLOAD";
const LINE: u64 = 262144;
const MAX: u64 = 67108864;
const SAFE: u64 = 9007199254740991;

fn err(e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::NotFound => "ENOENT",
        io::ErrorKind::PermissionDenied => "EACCES",
        io::ErrorKind::AlreadyExists => "EEXIST",
        io::ErrorKind::NotADirectory => "ENOTDIR",
        _ => "SPOOL_IO_ERROR",
    }
    .to_owned()
}
fn chain(path: &Path) -> Result<()> {
    let base = path
        .ancestors()
        .last()
        .filter(|x| x.is_absolute())
        .ok_or(LINK)?;
    check_chain(base, path).map_err(|_| LINK.to_owned())
}
fn single(path: &Path) -> Result<File> {
    chain(path)?;
    let meta = fs::symlink_metadata(path).map_err(err)?;
    if is_link(&meta) {
        return Err(LINK.into());
    }
    if !meta.is_file() {
        return Err("SPOOL_INVALID_FILE".into());
    }
    cortex_wal::read_single(path).map_err(|e| {
        if e.kind() == io::ErrorKind::NotFound {
            err(e)
        } else {
            LINK.to_owned()
        }
    })
}
fn segment_time(name: &str) -> Option<u64> {
    let (at, id) = name
        .strip_prefix("seg-")?
        .strip_suffix(".jsonl")?
        .split_once('-')?;
    if id.is_empty()
        || !id.bytes().all(|c| c.is_ascii_digit())
        || !at.bytes().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    at.parse().ok()
}
pub fn execute(r: &RequestFrame, d: Deadline) -> Result<Value> {
    let root = Path::new(&r.workspace_root);
    match r.cmd.as_str() {
        "ledger-scrub" => scrub::run(&r.payload, d),
        "public-scan" => public_scan::run(&r.payload, d),
        "spool-scan" => scan::scan(root, &r.payload, d),
        "distill-pack" => pack::pack(root, &r.payload, d),
        "ledger-append" | "spool-append" => Ok(match spool::append(root, &r.payload, d) {
            Ok(()) => json!({"ok":true}),
            Err(why) => json!({"ok":false,"reason":why}),
        }),
        _ => Err("UNKNOWN_COMMAND".into()),
    }
}
