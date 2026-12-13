use super::*;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader},
};

const SCHEMA: &str = "synk-cortex-wal/v1";
const STEPS: &[&str] = &[
    "NEW_INTENT",
    "NEW_LINKED",
    "STEP1_ISOLATING",
    "STEP2_ISOLATED",
    "STEP3_LINKED",
    "STEP3_DELETED",
    "RB_ISOLATED",
    "RB_RESTORED",
];
const GLOBAL: &[&str] = &["COMMITTED", "COMMITTED_PRESERVED", "ROLLED_BACK"];
const EXTENSIONS: &[&str] = &[
    "STEP2B_LINKING",
    "Q_ISOLATING",
    "RB_ISOLATING",
    "RB_APPLYING",
];
pub(super) const ACTIONS: &[&str] = &[
    "removed_new",
    "restored_original",
    "untouched",
    "already_restored",
    "preserved_user_edit",
    "preserved_external",
    "preserved_user_delete",
    "preserved_backup",
    "preserved_possible_user_delete",
    "preserved_post_restore_delete",
];

pub struct Journal<'a> {
    dir: &'a Path,
    manifest: &'a Manifest,
    file: Option<File>,
    crash: Option<&'a str>,
    seq: u64,
    recent: usize,
    pub last: HashMap<usize, Value>,
    pub linked: HashMap<usize, Value>,
    pub committed: bool,
    pub preserved: Option<Value>,
    pub rolled_back: bool,
}

fn nonempty(v: &Value) -> bool {
    v.as_str().is_some_and(|s| !s.is_empty())
}

impl<'a> Journal<'a> {
    pub fn new(dir: &'a Path, manifest: &'a Manifest, input: &'a Value) -> Self {
        Self {
            dir,
            manifest,
            file: None,
            crash: input["__testCrashAfter"].as_str(),
            seq: 0,
            recent: 0,
            last: HashMap::new(),
            linked: HashMap::new(),
            committed: false,
            preserved: None,
            rolled_back: false,
        }
    }

    pub fn load(&mut self) -> io::Result<()> {
        let path = self.dir.join("wal.jsonl");
        if !exists(&path)? {
            return Ok(());
        }
        let mut previous = None;
        let mut reader = BufReader::new(os::read(&path)?);
        let mut line = Vec::new();
        let mut complete = 0u64;
        let mut tail = None;
        loop {
            line.clear();
            if reader.read_until(b'\n', &mut line)? == 0 {
                break;
            }
            let terminated = line.last() == Some(&b'\n');
            if !terminated {
                tail = Some((os::file_id(reader.get_ref())?, complete + line.len() as u64));
            }
            if line == b"\n" || line == b"\r\n" {
                complete += line.len() as u64;
                continue;
            }
            let mut row: Value = match serde_json::from_slice(&line) {
                Ok(row) => row,
                Err(_) if !terminated => break,
                Err(e) => return Err(e.into()),
            };
            if self.decode(&mut row, &mut previous).is_none() {
                return Err(io::Error::other("corrupt_wal_entry"));
            }
            complete += line.len() as u64;
            self.seq = (self.seq + 1).max(previous.unwrap_or(0));
            match row["state"].as_str().unwrap() {
                "COMMITTED" => self.committed = true,
                "COMMITTED_PRESERVED" => self.preserved = Some(row["files"].clone()),
                "ROLLED_BACK" => self.rolled_back = true,
                state => {
                    let idx = row["idx"].as_u64().unwrap() as usize;
                    if matches!(state, "NEW_LINKED" | "STEP3_LINKED") {
                        self.linked.insert(idx, row.clone());
                    }
                    self.last.insert(idx, row);
                    self.recent = idx;
                }
            }
            if !terminated {
                break;
            }
        }
        if let Some((id, len)) = tail {
            drop(reader);
            let mut file = os::append(&path)?;
            if os::file_id(&file)? != id || file.metadata()?.len() != len {
                return Err(io::Error::other("journal_changed"));
            }
            // Keep a complete record lacking just its newline. Truncate a
            // torn fragment so it cannot merge with the next recovery row.
            if len == complete {
                file.write_all(b"\n")?;
            } else {
                file.set_len(complete)?;
            }
            file.sync_all()?;
        }
        Ok(())
    }

    // Accept pre-v1 JS records and v1-only producers without idx/state. Do
    // not let a torn row or a duplicated sequence drive any filesystem action.
    fn decode(&self, row: &mut Value, previous: &mut Option<u64>) -> Option<()> {
        row.as_object()?;
        if row.get("schema").is_some() {
            let seq = row["seq"].as_u64()?;
            let step = row["step"].as_str()?.to_owned();
            let m = self
                .manifest
                .entries
                .iter()
                .find(|m| row["targetRelPath"] == m.rel)?;
            if row["schema"] != SCHEMA
                || row["runId"] != self.manifest.run_id
                || seq > 9_007_199_254_740_991
                || previous.is_some_and(|p| p >= seq)
                || !STEPS.contains(&step.as_str())
                || row.get("idx").is_some_and(|v| v != m.idx)
                || row.get("baseStartHash")? != &json!(m.base_start_hash)
            {
                return None;
            }
            for k in ["baseStartHash", "postImportHash"] {
                let v = row.get(k)?;
                if !v.is_null() && !valid_hash(v.as_str()?) {
                    return None;
                }
            }
            for k in [
                "fileId",
                "stageOldPath",
                "stagedNewPath",
                "rollbackStagePath",
            ] {
                let v = row.get(k)?;
                if !v.is_null() && !nonempty(v) {
                    return None;
                }
            }
            if matches!(&*step, "NEW_LINKED" | "STEP3_LINKED")
                && (!nonempty(&row["fileId"]) || !nonempty(&row["postImportHash"]))
            {
                return None;
            }
            *previous = Some(seq);
            if row.get("state").is_none() {
                row["idx"] = json!(m.idx);
                row["state"] = json!(step);
                match &*step {
                    "STEP2_ISOLATED" => {
                        row["oldHash"] = row["baseStartHash"].clone();
                        row["oldFileId"] = row["fileId"].clone();
                    }
                    "RB_ISOLATED" => row["hash"] = row["postImportHash"].clone(),
                    "RB_RESTORED" if row["action"].is_null() => {
                        row["action"] = json!(if m.op == "CREATE" {
                            "removed_new"
                        } else {
                            "restored_original"
                        });
                    }
                    _ => {}
                }
            } else if STEPS.contains(&row["state"].as_str()?) && row["state"] != step {
                return None;
            }
        }
        let state = row["state"].as_str()?;
        if GLOBAL.contains(&state) {
            return Some(());
        }
        let idx = usize::try_from(row["idx"].as_u64()?).ok()?;
        self.manifest.entries.get(idx)?;
        let valid = match state {
            "NEW_LINKED" | "STEP3_LINKED" => {
                nonempty(&row["fileId"]) && nonempty(&row["postImportHash"])
            }
            "STEP2_ISOLATED" => nonempty(&row["oldHash"]) && nonempty(&row["oldFileId"]),
            "RB_ISOLATED" => nonempty(&row["hash"]) && nonempty(&row["fileId"]),
            "RB_RESTORED" => ACTIONS.contains(&row["action"].as_str()?),
            _ => STEPS.contains(&state) || EXTENSIONS.contains(&state),
        };
        valid.then_some(())
    }

    pub fn crash_after(&self, state: &str, idx: usize) {
        if self.crash.is_some_and(|p| p == format!("{state}:{idx}")) {
            // Simulate process death, including loss of the response frame
            // and a stale wal.lock. No unwinding and no automatic rollback.
            std::process::exit(86);
        }
    }

    pub fn append(&mut self, idx: usize, state: &str, extra: Value) -> io::Result<()> {
        self.phase([(idx, state, extra)])
    }

    // STEP2 is already durable. Write each intent before its own system call
    // so a process crash cannot mark the rest of the batch as attempted.
    // The following publication phase syncs these writes together.
    pub fn link_intent(&mut self, idx: usize) -> io::Result<()> {
        let mut bytes = Vec::new();
        self.encode(idx, "STEP2B_LINKING", Value::Null, &mut bytes)?;
        self.file.as_mut().unwrap().write_all(&bytes)?;
        self.crash_after("STEP2B_LINKING", idx);
        Ok(())
    }

    pub fn phase<'s>(
        &mut self,
        rows: impl IntoIterator<Item = (usize, &'s str, Value)>,
    ) -> io::Result<()> {
        let mut bytes = Vec::new();
        for (idx, state, extra) in rows {
            self.encode(idx, state, extra, &mut bytes)?;
            if self.crash.is_some_and(|p| p == format!("{state}:{idx}")) {
                self.flush(&bytes)?;
                self.crash_after(state, idx);
            }
        }
        self.flush(&bytes)
    }

    fn encode(
        &mut self,
        idx: usize,
        state: &str,
        extra: Value,
        bytes: &mut Vec<u8>,
    ) -> io::Result<()> {
        let global = GLOBAL.contains(&state);
        let idx = if global { self.recent } else { idx };
        let Some(m) = self.manifest.entries.get(idx) else {
            return Ok(());
        };
        let prev = self.last.get(&idx);
        let step = if STEPS.contains(&state) {
            state
        } else {
            prev.and_then(|p| p["step"].as_str().or_else(|| p["state"].as_str()))
                .filter(|s| STEPS.contains(s))
                .unwrap_or(if m.op == "CREATE" {
                    "NEW_INTENT"
                } else {
                    "STEP1_ISOLATING"
                })
        };
        let file_id = extra["fileId"]
            .as_str()
            .or_else(|| extra["oldFileId"].as_str())
            .or_else(|| prev.and_then(|p| p["fileId"].as_str()))
            .or(m.staged_new_file_id.as_deref());
        self.seq += 1;
        let mut row = json!({
            "schema":SCHEMA, "runId":self.manifest.run_id, "seq":self.seq, "step":step,
            "targetRelPath":m.rel, "baseStartHash":m.base_start_hash, "postImportHash":m.staged_new_hash,
            "fileId":file_id, "stageOldPath":m.stage_old_path, "stagedNewPath":m.staged_new_path,
            "rollbackStagePath":m.rollback_stage_path, "state":state, "at":now()
        });
        if !global {
            row["idx"] = json!(idx);
        }
        if let Value::Object(extra) = extra {
            row.as_object_mut().unwrap().extend(extra);
        }
        serde_json::to_writer(&mut *bytes, &row)?;
        bytes.push(b'\n');
        self.recent = idx;
        self.last.insert(idx, row);
        Ok(())
    }

    fn flush(&mut self, bytes: &[u8]) -> io::Result<()> {
        if bytes.is_empty() {
            return Ok(());
        }
        let first = self.file.is_none();
        if first {
            let path = self.dir.join("wal.jsonl");
            self.file = Some(if exists(&path)? {
                os::append(&path)?
            } else {
                new_file(&path)?
            });
        }
        let file = self.file.as_mut().unwrap();
        file.write_all(bytes)?;
        file.sync_all()?;
        if first {
            os::sync_dir(self.dir)?;
        }

        Ok(())
    }
}
