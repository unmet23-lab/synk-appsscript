use super::*;
use journal::Journal;
use rayon::prelude::*;
use std::{collections::HashMap, sync::Mutex};

fn prepare(root: &Path, dir: &Path, id: &str, entries: &[Value]) -> io::Result<Manifest> {
    let mut manifest = Manifest {
        run_id: id.to_owned(),
        repo_root: root.to_owned(),
        platform: if cfg!(windows) {
            "win32"
        } else {
            std::env::consts::OS
        }
        .into(),
        wal_version: 2,
        created_at: now(),
        entries: Vec::with_capacity(entries.len()),
    };
    let wal_id = os::id(dir)?;
    let chains = Mutex::new(HashMap::<PathBuf, Vec<Ancestor>>::new());
    let stage = |idx: usize, e: &Value| {
        let rel = e["rel"]
            .as_str()
            .or_else(|| e["targetRelPath"].as_str())
            .unwrap();
        let op = e["op"].as_str().unwrap();
        let target = target(root, rel);
        let mut m = Entry {
            idx,
            rel: rel.into(),
            op: op.into(),
            target,
            base_start_hash: if op == "CREATE" {
                None
            } else {
                e["baseStartHash"].as_str().map(str::to_ascii_lowercase)
            },
            base_start_file_id: None,
            exec_bits: 0,
            staged_new_hash: None,
            staged_new_file_id: None,
            staged_signature: None,
            staged_new_path: None,
            stage_old_path: PathBuf::new(),
            rollback_stage_path: PathBuf::new(),
            quarantine_path: PathBuf::new(),
            ancestors: None,
        };
        m.paths(dir);
        // Only preparation shares a snapshot. isolate and publish still
        // compare every ancestor with the live filesystem for every entry.
        {
            let parent = m.target.parent().unwrap();
            let mut known = chains.lock().unwrap();
            if !known.contains_key(parent) {
                check_chain(root, parent).map_err(|_| io::Error::other("linked_ancestor"))?;
                if !parent.is_dir() {
                    fs::create_dir_all(parent)?;
                }
                let chain = m.chain(root)?;
                if chain.last().unwrap().id.split(':').next() != wal_id.split(':').next() {
                    return Err(io::Error::other("cross_volume"));
                }
                known.insert(parent.to_owned(), chain);
            }
            m.ancestors = Some(known[parent].clone());
        }
        if op != "CREATE" {
            m.base_start_file_id = e["baseStartFileId"]
                .as_str()
                .or_else(|| e["baseFileId"].as_str())
                .or_else(|| e["fileId"].as_str())
                .map(String::from)
                .or_else(|| os::id(&m.target).ok());
        }
        let mut file = None;
        if let Some(path) = &m.staged_new_path {
            let mut src = os::read(Path::new(e["sourcePath"].as_str().unwrap()))?;
            let mut dest = new_file(path)?;
            io::copy(&mut src, &mut dest)?;
            m.exec_bits = os::stage_mode(&dest, &src, e["mode"].as_u64().map(|n| n as u32))?;
            m.staged_new_file_id = Some(os::file_id(&dest)?);
            file = Some(dest);
        }
        Ok((m, file))
    };
    let finish = |(mut m, file): (Entry, Option<File>)| {
        if let Some(file) = file {
            file.sync_all()?;
            // NTFS finalizes write timestamps on close. Bind both the hash
            // and the signature to the same reopened, verified file.
            drop(file);
            let file = open_staged(&m)?;
            let before = os::staged_signature(&file)?;
            let frozen = sha256_reader(&file)?;
            if !frozen.eq_ignore_ascii_case(entries[m.idx]["sourceHash"].as_str().unwrap()) {
                return Err(io::Error::other("targets_modified_after_freeze"));
            }
            if before != os::staged_signature(&file)? {
                return Err(io::Error::other("staging_changed"));
            }
            m.staged_new_hash = Some(frozen);
            m.staged_signature = Some(before);
        }
        Ok(m)
    };
    // Creating a sibling during FlushFileBuffers serializes the directory
    // on NTFS. Keep a bounded group of handles open and sync it together.
    for chunk in entries.chunks(128) {
        let offset = manifest.entries.len();
        if let [entry] = chunk {
            manifest.entries.push(finish(stage(offset, entry)?)?);
            continue;
        }
        let staged = chunk
            .par_iter()
            .enumerate()
            .map(|(i, e)| stage(offset + i, e))
            .collect::<io::Result<Vec<_>>>()?;
        let ready = staged
            .into_par_iter()
            .map(finish)
            .collect::<io::Result<Vec<_>>>()?;
        manifest.entries.extend(ready);
    }
    Ok(manifest)
}

pub(super) type Parents = std::collections::HashMap<PathBuf, (os::Acl, Vec<Vec<u8>>)>;

fn open_staged(m: &Entry) -> io::Result<File> {
    let pinned = os::read(m.staged_new_path.as_ref().unwrap())?;
    if Some(os::file_id(&pinned)?) != m.staged_new_file_id {
        return Err(io::Error::other("staging_changed"));
    }
    Ok(pinned)
}

fn pin(m: &Entry) -> io::Result<File> {
    let pinned = open_staged(m)?;
    if Some(os::staged_signature(&pinned)?) != m.staged_signature
        && Some(sha256_reader(&pinned)?) != m.staged_new_hash
    {
        return Err(io::Error::other("staging_changed"));
    }
    Ok(pinned)
}

fn link(
    m: &Entry,
    ready: Prepared,
    _parents: &mut Parents,
    journal: &mut Journal<'_>,
) -> io::Result<()> {
    let creating = m.op == "CREATE";
    let staged = m.staged_new_path.as_ref().unwrap();
    #[cfg(unix)]
    let _pin = pin(m)?;
    // On Windows the batch holds a writer-excluding handle through link.
    // FILE_SHARE_DELETE still permits a rename, so recheck the name now.
    #[cfg(windows)]
    if Some(os::id(staged)?) != m.staged_new_file_id {
        return Err(io::Error::other("staging_changed"));
    }
    // No ambiguous intent for other batch members or a failed preflight.
    if !creating {
        journal.link_intent(m.idx)?;
    }
    if let Err(e) = fs::hard_link(staged, &m.target) {
        if !creating {
            journal.append(m.idx, "STEP2_ISOLATED", ready.isolated.unwrap())?;
        }
        if e.kind() == io::ErrorKind::AlreadyExists {
            return Err(io::Error::other(if creating {
                "create_conflict_exists"
            } else {
                "modify_conflict_recreated"
            }));
        }
        return Err(e);
    }
    journal.crash_after(
        if creating {
            "NEW_LINK_MADE"
        } else {
            "MODIFY_LINK_MADE"
        },
        m.idx,
    );
    #[cfg(windows)]
    os::Acl::finish(m, ready.acl.as_ref(), _parents)?;
    #[cfg(unix)]
    ready.acl.unwrap().finish(m)?;
    os::sync_dir(m.target.parent().unwrap())?;

    Ok(())
}

struct Prepared {
    acl: Option<os::Acl>,
    signature: Option<String>,
    isolated: Option<Value>,
}

fn isolate(m: &Entry, root: &Path) -> io::Result<Prepared> {
    if !m.stable(root) {
        return Err(io::Error::other("ancestor_changed"));
    }
    if m.op == "CREATE" {
        return Ok(Prepared {
            #[cfg(windows)]
            acl: None,
            #[cfg(unix)]
            acl: Some(os::prepare_create(m)?),
            signature: None,
            isolated: None,
        });
    }
    let iso = os::isolate(
        &m.target,
        &m.stage_old_path,
        m.base_start_hash.as_deref(),
        m.base_start_file_id.as_deref(),
        (m.op == "MODIFY").then_some(m),
    )
    .map_err(isolation_error)?;
    Ok(prepared_from(iso))
}

fn isolation_error(e: io::Error) -> io::Error {
    if e.kind() == io::ErrorKind::NotFound {
        io::Error::other("isolate_enoent")
    } else {
        e
    }
}

fn prepared_from(iso: Isolated) -> Prepared {
    Prepared {
        signature: Some(iso.signature),
        isolated: Some(json!({
            "oldHash":iso.digest, "oldFileId":iso.id,
            "srcProtected":iso.acl.as_ref().is_none_or(|a| a.protected)
        })),
        acl: iso.acl,
    }
}

type Record = (usize, &'static str, Value);

fn publish(
    m: &Entry,
    ready: Prepared,
    parents: &mut Parents,
    root: &Path,
    journal: &mut Journal<'_>,
) -> io::Result<Record> {
    if m.op == "DELETE" {
        return Ok((m.idx, "STEP3_DELETED", Value::Null));
    }
    if !m.stable(root) {
        return Err(io::Error::other("ancestor_changed"));
    }
    link(m, ready, parents, journal)?;
    let state = if m.op == "CREATE" {
        "NEW_LINKED"
    } else {
        "STEP3_LINKED"
    };
    Ok((
        m.idx,
        state,
        json!({"fileId":m.staged_new_file_id, "postImportHash":m.staged_new_hash}),
    ))
}

// Keep renames serial to avoid NTFS contention on the shared parent.
// Keep publication ordered so a crash leaves a precise prefix of attempts.
#[cfg(all(windows, test))]
thread_local! {
    // Test-only interruption on the serial commit thread, after parallel checks.
    static BEFORE_MOVE: std::cell::Cell<Option<fn(&Entry)>> = const { std::cell::Cell::new(None) };
}

fn import(manifest: &Manifest, journal: &mut Journal<'_>) -> io::Result<Vec<Option<String>>> {
    let mut parents = Parents::default();
    let mut signatures = Vec::with_capacity(manifest.entries.len());
    // Amortize phase flushes over a full preparation batch.
    let width = match manifest.entries.len() {
        0..8 => 1,
        64.. => 128,
        _ => 16,
    };
    for batch in manifest.entries.chunks(width) {
        journal.phase(batch.iter().map(|m| {
            if m.op == "CREATE" {
                (m.idx, "NEW_INTENT", Value::Null)
            } else {
                (
                    m.idx,
                    "STEP1_ISOLATING",
                    json!({"fileId":m.base_start_file_id}),
                )
            }
        }))?;
        // Pin before ACL preapplication changes the NTFS change time.
        // Exclude writes continuously through isolation, ACL changes and link.
        #[cfg(windows)]
        let _pins = if let [m] = batch {
            if m.staged_new_path.is_some() {
                vec![pin(m)?]
            } else {
                Vec::new()
            }
        } else {
            batch
                .par_iter()
                .filter(|m| m.staged_new_path.is_some())
                .map(pin)
                .collect::<io::Result<Vec<_>>>()?
        };
        let mut prepared = Vec::with_capacity(batch.len());
        let mut isolated = Vec::with_capacity(batch.len());
        #[cfg(windows)]
        let mut ahead = os::check_modifies(batch, &manifest.repo_root)
            .map_err(isolation_error)?
            .into_iter();
        for m in batch {
            #[cfg(all(windows, test))]
            if let Some(change) = BEFORE_MOVE.get() {
                change(m);
            }
            #[cfg(windows)]
            let mut ready = match ahead.next() {
                Some(checked) => prepared_from(
                    checked
                        .apply(m, &manifest.repo_root)
                        .map_err(isolation_error)?,
                ),
                None => isolate(m, &manifest.repo_root)?,
            };
            #[cfg(not(windows))]
            let mut ready = isolate(m, &manifest.repo_root)?;
            #[cfg(windows)]
            if m.op == "CREATE" {
                os::Acl::prepare_cached(m, &mut parents)?;
            }
            signatures.push(ready.signature.take());
            if let Some(row) = &ready.isolated {
                isolated.push((m.idx, "STEP2_ISOLATED", row.clone()));
            }
            prepared.push(ready);
        }
        journal.phase(isolated)?;
        let mut published = Vec::with_capacity(batch.len());
        for (m, ready) in batch.iter().zip(prepared) {
            match publish(m, ready, &mut parents, &manifest.repo_root, journal) {
                Ok(row) => published.push(row),
                Err(e) => {
                    journal.phase(published)?;
                    return Err(e);
                }
            }
        }
        journal.phase(published)?;
    }
    Ok(signatures)
}

pub fn late_edits<'a>(
    manifest: &'a Manifest,
    signatures: Option<&[Option<String>]>,
) -> Vec<&'a str> {
    if manifest.entries.iter().all(|m| m.op == "CREATE") {
        return Vec::new();
    }
    let changed = |m: &&Entry| {
        if m.op == "CREATE" {
            return false;
        }
        let file = match os::read(&m.stage_old_path) {
            Ok(file) => file,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return signatures.is_some(),
            Err(_) => return true,
        };
        sha256_reader(&file).ok() != m.base_start_hash
            || signatures.is_some_and(|s| os::signature(&file).ok() != s[m.idx])
    };
    if manifest.entries.len() <= 1 {
        manifest
            .entries
            .iter()
            .filter(changed)
            .map(|m| m.rel.as_str())
            .collect()
    } else {
        manifest
            .entries
            .par_iter()
            .filter(changed)
            .map(|m| m.rel.as_str())
            .collect()
    }
}

// Remove the directory name and its lock in one move. Never remove a new
// run's lock or clear read-only attributes on a surviving worktree link.
pub fn discard(dir: &Path) -> io::Result<()> {
    let moved = dir.with_file_name(format!(".wal-clean-{}", token()?));
    os::move_cleanup(dir, &moved)?;
    #[cfg(unix)]
    os::sync_dir(dir.parent().unwrap())?;
    let files = fs::read_dir(&moved)?.collect::<io::Result<Vec<_>>>()?;
    let unlink = |row: &fs::DirEntry| -> io::Result<()> {
        let p = row.path();
        if exists(&p)? {
            os::unlink(&p)?;
        }
        Ok(())
    };
    // A single transaction leaves only a handful of files. Avoid starting Rayon for cleanup.
    if files.len() <= 8 {
        files.iter().try_for_each(unlink)?;
    } else {
        files.par_iter().try_for_each(unlink)?;
    }
    fs::remove_dir(&moved)
}

fn valid(e: &Value) -> bool {
    let op = e["op"].as_str().unwrap_or_default();
    matches!(op, "CREATE" | "MODIFY" | "DELETE")
        && (op == "CREATE" || e["baseStartHash"].as_str().is_some_and(valid_hash))
        && (op == "DELETE"
            || (e["sourceHash"].as_str().is_some_and(valid_hash)
                && e["sourcePath"].as_str().is_some_and(|s| !s.is_empty())))
}

#[test]
fn late_in_place_edit_preserved_even_with_matching_signature() {
    let repo = tempfile::tempdir().unwrap();
    let root = repo.path();
    let dir = root.join("wal");
    fs::create_dir(&dir).unwrap();
    let original = root.join("note.txt");
    fs::write(&original, b"before").unwrap();
    let entry = json!({"rel":"note.txt", "op":"DELETE", "baseStartHash":hash(&original).unwrap()});
    let manifest = prepare(root, &dir, "late", &[entry]).unwrap();
    let old = &manifest.entries[0].stage_old_path;
    fs::rename(original, old).unwrap();
    let signature = || Some(os::signature(&os::read(old).unwrap()).unwrap());
    let before = [signature()];
    assert!(late_edits(&manifest, Some(&before)).is_empty());
    fs::write(old, b"change").unwrap();
    // The second pass must catch a same-size edit even if metadata looks unchanged.
    assert_eq!(late_edits(&manifest, Some(&[signature()])), ["note.txt"]);
    assert_eq!(late_edits(&manifest, None), ["note.txt"]);
}

#[test]
fn staging_signature_is_transient_and_same_size_edits_are_rejected() {
    let repo = tempfile::tempdir().unwrap();
    let root = repo.path();
    let stage = root.join("wal");
    fs::create_dir(&stage).unwrap();
    let source = root.join("source");
    fs::write(&source, b"before").unwrap();
    let entries = ["parent/a", "parent/b"].map(|rel|
        json!({"rel":rel,"op":"CREATE","sourcePath":source,"sourceHash":hash(&source).unwrap()}));
    let manifest = prepare(root, &stage, "test", &entries).unwrap();
    let m = &manifest.entries[0];
    assert_eq!(m.ancestors, manifest.entries[1].ancestors);
    let file = pin(m).unwrap();
    assert_eq!(
        Some(os::staged_signature(&file).unwrap()),
        m.staged_signature
    );
    drop(file);
    let json = serde_json::to_value(m).unwrap();
    assert!(json.get("stagedSignature").is_none());
    let restored: Entry = serde_json::from_value(json).unwrap();
    assert!(restored.staged_signature.is_none());
    drop(pin(&restored).unwrap());
    let staged = m.staged_new_path.as_ref().unwrap();
    fs::write(staged, b"change").unwrap();
    File::options()
        .write(true)
        .open(staged)
        .unwrap()
        .set_modified(SystemTime::UNIX_EPOCH)
        .unwrap();
    assert_eq!(pin(m).unwrap_err().to_string(), "staging_changed");
    assert_eq!(pin(&restored).unwrap_err().to_string(), "staging_changed");
    fs::rename(root.join("parent"), root.join("old")).unwrap();
    fs::create_dir(root.join("parent")).unwrap();
    assert!(!m.stable(root));
}

pub fn commit(root: &Path, dir: &Path, id: &str, input: &Value) -> io::Result<Value> {
    let width = input["entries"]
        .as_array()
        .map_or(1, |v| v.len().clamp(1, if cfg!(windows) { 32 } else { 8 }));
    if width <= 1 {
        return transaction(root, dir, id, input);
    }
    let workers = rayon::ThreadPoolBuilder::new()
        .num_threads(width)
        .build()
        .map_err(io::Error::other)?;
    workers.install(|| transaction(root, dir, id, input))
}

fn transaction(root: &Path, dir: &Path, id: &str, input: &Value) -> io::Result<Value> {
    let Some(entries) = input["entries"].as_array() else {
        return Ok(note(dir, 2, "bad_entry"));
    };
    if !entries.iter().all(valid) {
        return Ok(note(dir, 2, "bad_entry"));
    }
    if !unique_paths(entries.iter().map(|e| {
        e["rel"]
            .as_str()
            .or_else(|| e["targetRelPath"].as_str())
            .unwrap_or("")
    })) {
        return Ok(note(dir, 2, "unsafe_path"));
    }
    fs::create_dir_all(dir.parent().unwrap())?;
    let mut create = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        create.mode(0o700);
    }
    #[cfg(windows)]
    create.recursive(false);
    if let Err(e) = create.create(dir) {
        if e.kind() != io::ErrorKind::AlreadyExists {
            return Err(e);
        }
    }
    check_chain(root, dir)?;
    let Some(_lock) = lock::acquire(dir)? else {
        return Ok(note(dir, 5, "wal_exists"));
    };
    if !lock::remnants(dir)?.is_empty() {
        return Ok(note(dir, 5, "wal_exists"));
    }
    if os::protect(dir).is_err() {
        return Ok(note(dir, 5, "wal_dir_dacl_failed"));
    }
    let manifest = match prepare(root, dir, id, entries) {
        Ok(m) => m,
        Err(e) => {
            discard(dir)?;
            let reason = e.to_string();
            let code = if matches!(
                &*reason,
                "targets_modified_after_freeze" | "linked_ancestor"
            ) {
                13
            } else {
                5
            };
            return Ok(note(dir, code, &reason));
        }
    };
    write_synced(&dir.join("manifest.json"), &serde_json::to_vec(&manifest)?)?;
    os::sync_dir(dir)?;
    os::sync_dir(dir.parent().unwrap())?;
    #[cfg(unix)]
    let backup = if manifest.entries.iter().any(|m| m.op != "CREATE") {
        let d = tempfile::Builder::new()
            .prefix(&format!("posix-backup-{id}-"))
            .tempdir_in(dir.parent().unwrap())?;
        os::protect(d.path())?;
        Some(d)
    } else {
        None
    };
    let mut journal = Journal::new(dir, &manifest, input);
    let signatures = match import(&manifest, &mut journal) {
        Ok(s) => s,
        Err(e) => {
            drop(journal);
            let recovery = recovery::locked(dir, &manifest, &Value::Null)?;
            return Ok(json!({"code":5,"reason":e.to_string(),"walDir":dir,"recovery":recovery}));
        }
    };
    let imported: Vec<_> = manifest.entries.iter().map(|m| &m.rel).collect();
    os::sync_dir(dir)?;
    for committed in [false, true] {
        if committed {
            journal.append(0, "COMMITTED", Value::Null)?;
        }
        let late = late_edits(&manifest, Some(&signatures));
        if !late.is_empty() {
            journal.append(0, "COMMITTED_PRESERVED", json!({"files":late}))?;
            return Ok(
                json!({"code":5,"reason":"late_in_place_edit_preserved","files":late,
                "walDir":dir, "imported":imported}),
            );
        }
    }
    drop(journal);
    let mut result = json!({"code":0, "walDir":dir,"imported":imported});
    #[cfg(unix)]
    if let Some(backup) = backup {
        // Keep the directory before moving originals so an I/O error cannot
        // trigger a TempDir destructor on the only copy of a late edit.
        let kept = backup.keep();
        write_synced(&kept.join("manifest.json"), &serde_json::to_vec(&manifest)?)?;
        for m in manifest.entries.iter().filter(|m| m.op != "CREATE") {
            os::move_new(&m.stage_old_path, &kept.join(format!("old-{}", m.idx)))?;
        }
        os::sync_dir(&kept)?;
        result["retainedBackupDir"] = json!(kept);
    }
    if let Err(e) = discard(dir) {
        result["cleanupError"] = json!(e.to_string());
    }
    Ok(result)
}

#[cfg(windows)]
#[test]
fn checked_batch_holds_each_target_and_checks_permissions_again() {
    let repo = tempfile::tempdir().unwrap();
    let root = repo.path();
    let stage = root.join("wal");
    fs::create_dir(&stage).unwrap();
    let source = root.join("new");
    fs::write(&source, b"after").unwrap();
    let entries = (0..8)
        .map(|i| {
            let rel = format!("item-{i}");
            let file = root.join(&rel);
            fs::write(&file, b"before").unwrap();
            json!({"rel":rel, "op":"MODIFY", "baseStartHash":hash(&file).unwrap(),
                "sourcePath":source, "sourceHash":hash(&source).unwrap()})
        })
        .collect::<Vec<_>>();
    let mut manifest = prepare(root, &stage, "test", &entries).unwrap();
    let batch = &mut manifest.entries;
    let pins: Vec<_> = batch.iter().map(|m| pin(m).unwrap()).collect();
    let mut checked = os::check_modifies(batch, root).unwrap();
    assert_eq!(checked.len(), batch.len());
    let m = &batch[7];
    assert!(OpenOptions::new().write(true).open(&m.target).is_err());
    assert!(fs::rename(&m.target, stage.join("swap")).is_err());
    let original = m.target.metadata().unwrap().permissions();
    let mut changed = original.clone();
    changed.set_readonly(!changed.readonly());
    fs::set_permissions(&m.target, changed).unwrap();
    let err = checked.pop().unwrap().apply(m, root).err().unwrap();
    fs::set_permissions(&m.target, original).unwrap();
    assert_eq!(err.to_string(), "source_permissions_changed");
    drop(checked);
    drop(pins);
    for m in batch.iter() {
        assert_eq!(fs::read(&m.target).unwrap(), b"before");
        assert!(!m.stage_old_path.exists());
    }
    batch[0].base_start_file_id = batch[1].base_start_file_id.clone();
    assert!(os::check_modifies(batch, root).unwrap().is_empty());
    batch[0].op = "DELETE".into();
    assert!(os::check_modifies(batch, root).unwrap().is_empty());

    // Repeat through the real transaction. Fail after seven renames and
    // before the STEP2 batch has been logged, so recovery has only STEP1.
    let rollback = root.join("rollback");
    BEFORE_MOVE.set(Some(|m| {
        if m.rel == "item-7" {
            assert!(!m.target.with_file_name("item-0").exists());
            let mut permissions = m.target.metadata().unwrap().permissions();
            permissions.set_readonly(true);
            fs::set_permissions(&m.target, permissions).unwrap();
        }
    }));
    let outcome = transaction(root, &rollback, "rollback", &json!({"entries": entries}));
    BEFORE_MOVE.set(None);
    let failure = outcome.unwrap();
    assert_eq!(failure["code"], 5, "{failure}");
    assert_eq!(failure["reason"], "source_permissions_changed");
    assert_eq!(failure["recovery"]["code"], 0, "{failure}");
    for m in batch.iter() {
        assert_eq!(fs::read(&m.target).unwrap(), b"before");
        assert_eq!(
            m.target.metadata().unwrap().permissions().readonly(),
            m.rel == "item-7"
        );
    }
    assert!(!rollback.join("manifest.json").exists());
}
