mod ha;
mod stream;

use crate::{Result, ensure, regular};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;

const BAD: &str = "RECOVERY_READ_OR_FORMAT_FAILED";
const MANIFEST: &str = "recovery-manifest.json";
const META: u64 = 8 << 20;
const LIMIT: u64 = 16 << 30;
const MAX_FILES: usize = 25_000;
const EXCEEDED: &str = "ARCHIVE_LIMIT_EXCEEDED";
const CHANGED: &str = "ARCHIVE_CHANGED_DURING_VERIFY";
const CAPTURE: &str = "synk-server-recovery-capture/v2";

fn sha(text: &str) -> bool {
    text.len() == 64
        && text
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn safe(name: &str) -> Result<&str> {
    ensure(
        !name.contains(['\\', ':', '\0'])
            && name.split('/').all(|part| !matches!(part, "" | "." | "..")),
        "UNSAFE_ARCHIVE_PATH",
    )?;
    Ok(name)
}
fn absolute(v: &Value) -> Result<&str> {
    let path = v.as_str().ok_or("INVALID_HOST_PATH")?;
    ensure(path.starts_with('/') && path.len() > 1, "INVALID_HOST_PATH")?;
    safe(&path[1..])?;
    Ok(path)
}

struct Member {
    dir: bool,
    size: u64,
    digest: String,
}

#[derive(Default)]
struct Archive {
    members: BTreeMap<String, Member>,
    order: Vec<String>,
    cache: HashMap<String, Vec<u8>>,
    stored: usize,
    // Preserve late manifests without retaining arbitrary amounts of metadata.
    spill: Option<File>,
    offsets: HashMap<String, u64>,
}

impl Archive {
    fn keep(&mut self, name: &str, data: Vec<u8>) -> Result<()> {
        if self.stored + data.len() <= 32 << 20 {
            self.stored += data.len();
            self.cache.insert(name.to_owned(), data);
        } else {
            if self.spill.is_none() {
                self.spill = Some(tempfile::tempfile().map_err(|_| BAD)?);
            }
            let file = self.spill.as_mut().ok_or(BAD)?;
            self.offsets
                .insert(name.to_owned(), file.stream_position().map_err(|_| BAD)?);
            file.write_all(&data).map_err(|_| BAD)?;
        }
        Ok(())
    }

    fn body(&mut self, name: &str) -> Result<Vec<u8>> {
        if let Some(data) = self.cache.remove(name) {
            return Ok(data);
        }
        let offset = *self.offsets.get(name).ok_or(BAD)?;
        let file = self.spill.as_mut().ok_or(BAD)?;
        file.seek(SeekFrom::Start(offset)).map_err(|_| BAD)?;
        let mut bytes = vec![0; self.members[name].size as usize];
        file.read_exact(&mut bytes).map_err(|_| BAD)?;
        Ok(bytes)
    }

    fn json(&mut self, name: &str) -> Result<Value> {
        serde_json::from_slice(&self.body(name)?).map_err(|_| BAD)
    }

    fn verify(&mut self) -> Result<Value> {
        for (name, member) in &self.members {
            if !member.dir {
                let prefix = format!("{name}/");
                ensure(
                    !self
                        .members
                        .range(prefix.clone()..)
                        .next()
                        .is_some_and(|(child, _)| child.starts_with(&prefix)),
                    "FILE_DIRECTORY_CONFLICT",
                )?;
            }
        }
        let meta = self.members.get(MANIFEST).ok_or("MANIFEST_MISSING")?;
        ensure(!meta.dir && meta.size <= META, "MANIFEST_SIZE_OR_TYPE")?;
        let manifest = self.json(MANIFEST)?;
        ensure(
            manifest["format"] == "synk-server-recovery/v1",
            "UNSUPPORTED_FORMAT",
        )?;
        ensure(
            manifest["captureSchema"].is_null() || manifest["captureSchema"] == CAPTURE,
            "UNSUPPORTED_CAPTURE_SCHEMA",
        )?;
        let items = manifest["files"]
            .as_array()
            .filter(|v| !v.is_empty())
            .ok_or("FILE_MANIFEST_REQUIRED")?;
        let mut plan = BTreeMap::new();
        for row in items {
            ensure(row.is_object(), "INVALID_FILE_RECORD")?;
            let name = safe(row["path"].as_str().unwrap_or(""))?;
            ensure(
                name != MANIFEST && plan.insert(name, row).is_none(),
                "DUPLICATE_MANIFEST_PATH",
            )?;
            ensure(
                row["size"].as_u64().is_some_and(|v| v <= LIMIT)
                    && row["sha256"].as_str().is_some_and(sha),
                "INVALID_FILE_RECORD",
            )?;
            ensure(
                row["mode"].as_u64().is_some_and(|v| v <= 0o777),
                "INVALID_FILE_MODE",
            )?;
            ensure(
                row["uid"].is_u64() && row["gid"].is_u64(),
                "INVALID_FILE_OWNER",
            )?;
        }
        ensure(
            plan.len() == self.order.len()
                && self.order.iter().all(|p| plan.contains_key(p.as_str())),
            "ARCHIVE_FILE_SET_MISMATCH",
        )?;
        for (name, entry) in &self.members {
            if entry.dir {
                let prefix = format!("{name}/");
                ensure(
                    plan.range(prefix.as_str()..)
                        .next()
                        .is_some_and(|(p, _)| p.starts_with(&prefix)),
                    "UNLISTED_DIRECTORY",
                )?;
            }
        }
        for name in &self.order {
            let item = plan[name.as_str()];
            let m = &self.members[name];
            ensure(item["size"] == m.size, "PAYLOAD_SIZE_MISMATCH")?;
            ensure(item["sha256"] == m.digest, "PAYLOAD_SHA256_MISMATCH")?;
        }
        ha::validate(self, &manifest, &plan)?;
        let root = absolute(&manifest["releaseRoot"])?;
        absolute(&manifest["companyVolume"])?;
        ensure(
            manifest["releaseManifestSha256"].as_str().is_some_and(sha),
            "RELEASE_HASH_REQUIRED",
        )?;
        let release = format!("host{root}/release-manifest.json");
        let release_meta = plan
            .get(release.as_str())
            .filter(|r| r["sha256"] == manifest["releaseManifestSha256"])
            .ok_or("RELEASE_MANIFEST_MISMATCH")?;
        ensure(
            release_meta["size"].as_u64().unwrap() <= META,
            "MANIFEST_SIZE_OR_TYPE",
        )?;
        let data = self.json(&release)?;
        let mut seen = HashSet::new();
        for row in data["files"]
            .as_array()
            .filter(|v| !v.is_empty())
            .ok_or("RELEASE_FILES_REQUIRED")?
        {
            let name = safe(row["path"].as_str().unwrap_or(""))?;
            ensure(seen.insert(name), "DUPLICATE_RELEASE_PATH")?;
            ensure(
                plan.get(format!("host{root}/{name}").as_str())
                    .is_some_and(|r| r["sha256"] == row["sha256"] && r["size"] == row["bytes"]),
                "RELEASE_PAYLOAD_MISMATCH",
            )?;
        }
        ensure(
            manifest["dataArchive"] == "data/workspace.tar.gz"
                && plan.contains_key("data/workspace.tar.gz"),
            "DATA_ARCHIVE_MISSING",
        )?;
        ensure(
            plan.contains_key("images/images.tar"),
            "IMAGE_ARCHIVE_MISSING",
        )?;
        let env = plan
            .get("host/etc/synk/company.env")
            .ok_or("RUNTIME_ENVIRONMENT_MISSING")?;
        ensure(env["mode"] == 0o600, "RUNTIME_ENVIRONMENT_MODE")?;
        for image in manifest["images"]
            .as_array()
            .filter(|v| !v.is_empty())
            .ok_or("IMAGE_RECORDS_REQUIRED")?
        {
            ensure(
                image["imageId"]
                    .as_str()
                    .and_then(|s| s.strip_prefix("sha256:"))
                    .is_some_and(sha),
                "INVALID_IMAGE_RECORD",
            )?;
        }
        Ok(manifest)
    }
}

pub fn verify(args: &[String]) -> Result<Value> {
    let (name, expected, private) = match args {
        [name, flag, sha] if flag == "--sha256" => (name, sha, false),
        [name, flag, sha, opt] if flag == "--sha256" && opt == "--manifest" => (name, sha, true),
        _ => return Err("USAGE"),
    };
    let path = Path::new(name);
    let mut file = regular(path).map_err(|_| "REGULAR_ARCHIVE_REQUIRED")?;
    ensure(sha(expected), "TRUSTED_SHA256_REQUIRED")?;
    let initial = file.metadata().map_err(|_| BAD)?;
    let mut hash = Sha256::new();
    let mut source = stream::Hashed(&mut file, &mut hash);
    let parsed = stream::parse(&mut source);
    // Even on a rejected tar, finish the receipt digest first. The digest covers
    // compressed bytes including padding, trailers and any concatenated members.
    std::io::copy(&mut source, &mut std::io::sink()).map_err(|_| BAD)?;
    ensure(
        format!("{:x}", hash.finalize()) == *expected,
        "ARCHIVE_SHA256_MISMATCH",
    )?;
    let manifest = parsed?.verify()?;
    let after = path.symlink_metadata().map_err(|_| CHANGED)?;
    ensure(
        after.is_file()
            && after.len() == initial.len()
            && after.modified().ok() == initial.modified().ok(),
        CHANGED,
    )?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        ensure(
            (
                initial.dev(),
                initial.ino(),
                initial.ctime(),
                initial.ctime_nsec(),
            ) == (after.dev(), after.ino(), after.ctime(), after.ctime_nsec()),
            CHANGED,
        )?;
    }
    if private {
        return Ok(manifest);
    }
    Ok(
        json!({"status":"archive-verified","payloadFiles":manifest["files"].as_array().unwrap().len(),
        "productionTrafficAllowed":false,"servicesStarted":0}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn literal_posix_names() {
        for path in [
            "", "a//b", "/root", "a/../b", "a/./b", "c:x", "a\\b", "x\0x",
        ] {
            assert_eq!(safe(path), Err("UNSAFE_ARCHIVE_PATH"));
        }
        assert!(safe("host/한글/abc").is_ok());
    }
}
