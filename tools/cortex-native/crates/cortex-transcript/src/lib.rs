use cortex_core::{Deadline, RequestFrame};
use serde_json::Value;
use std::{fs::File, io, path::Path};

mod mask;
mod retro;
mod schedule;

fn open(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        File::options().read(true).share_mode(7).open(path)
    }
    #[cfg(not(windows))]
    File::open(path)
}

const INVALID: &str = "CORTEX_TRANSCRIPT_INVALID";
const CHUNK: usize = 128 * 1024;

pub fn execute(
    request: &RequestFrame,
    deadline: Deadline,
    emit: Option<&mut dyn FnMut(Value) -> Result<(), String>>,
) -> Result<Value, String> {
    let p = &request.payload;
    match request.cmd.as_str() {
        "schedule-stall-scan" => schedule::scan(p, deadline),
        "retro-extract" => retro::extract(p, deadline, emit),
        "retro-mask" => mask::batch(p),
        _ => Err(INVALID.into()),
    }
}
