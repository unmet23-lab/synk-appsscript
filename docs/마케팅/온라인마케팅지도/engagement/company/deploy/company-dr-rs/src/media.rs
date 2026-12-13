use crate::{Result, ensure, regular};
use base64::{Engine, engine::general_purpose::STANDARD};
use md5::Md5;
use rayon::prelude::*;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::io::{self, Read};

const MAX_BODY: u64 = 64 << 30;
const INVALID: &str = "MEDIA_FILE_INVALID";
const READ: &str = "MEDIA_FILE_UNREADABLE";

fn digest(mut reader: impl Read, expected: u64) -> Result<Value> {
    ensure(expected <= MAX_BODY, "MEDIA_FILE_SIZE_CHANGED")?;
    let mut sha = Sha256::new();
    let mut md5 = Md5::new();
    let mut size = 0;
    let mut block = vec![0; 1 << 20];
    loop {
        let n = reader.read(&mut block).map_err(|_| READ)?;
        if n == 0 {
            break;
        }
        size += n as u64;
        ensure(size <= expected, "MEDIA_FILE_SIZE_CHANGED")?;
        sha.update(&block[..n]);
        md5.update(&block[..n]);
    }
    ensure(size == expected, "MEDIA_FILE_SIZE_CHANGED")?;
    Ok(
        json!({"size":size, "sha256":format!("{:x}",sha.finalize()), "md5":STANDARD.encode(md5.finalize())}),
    )
}

fn hash_file(name: &str, inherited: bool) -> Result<Value> {
    let file = if inherited {
        // Only the Linux host uses this private form. Python keeps its checked
        // openat handles alive through both the preflight and the upload.
        let fd = name.parse::<u32>().map_err(|_| INVALID)?;
        ensure(cfg!(target_os = "linux") && fd >= 3, INVALID)?;
        std::fs::File::open(format!("/proc/self/fd/{fd}")).map_err(|_| READ)?
    } else {
        regular(name.as_ref()).map_err(|e| {
            if e.kind() == io::ErrorKind::InvalidInput {
                INVALID
            } else {
                READ
            }
        })?
    };
    let meta = file.metadata().map_err(|_| READ)?;
    ensure(meta.is_file(), INVALID)?;
    digest(file, meta.len())
}

pub fn batch(args: &[String]) -> Result<Value> {
    if let [flag, len] = args
        && flag == "--stdin"
    {
        return digest(io::stdin().lock(), len.parse().map_err(|_| INVALID)?);
    }
    let inherited = args.first().is_some_and(|a| a == "--fds");
    let names = if inherited { &args[1..] } else { args };
    ensure(!names.is_empty() && names.len() <= 100_000, "USAGE")?;
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(names.len().min(4))
        .build()
        .map_err(|_| READ)?;
    let records: Result<Vec<_>> = pool.install(|| {
        names
            .par_iter()
            .map(|name| hash_file(name, inherited))
            .collect()
    });
    records.map(Value::Array)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn empty_and_changed_size() {
        let result = digest(&b""[..], 0).unwrap();
        assert_eq!(result["md5"], "1B2M2Y8AsgTpgAmY7PhCfg==");
        assert_eq!(digest(&b"ab"[..], 1), Err("MEDIA_FILE_SIZE_CHANGED"));
        assert!(digest(&b""[..], MAX_BODY + 1).is_err());
    }
}
