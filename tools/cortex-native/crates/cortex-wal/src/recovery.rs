use super::*;
use journal::Journal;

pub fn recover(root: &Path, dir: &Path, id: &str, input: &Value) -> io::Result<Value> {
    if !dir.try_exists()? {
        return Ok(note(dir, 0, "no_wal"));
    }
    let Some(_lock) = lock::acquire(dir)? else {
        return Ok(note(dir, 5, "wal_locked"));
    };
    let path = dir.join("manifest.json");
    if matches!(exists(&path), Ok(false)) {
        let files = lock::remnants(dir)?;
        if files.is_empty() {
            commit::discard(dir)?;
            return Ok(note(dir, 0, "empty_wal_removed"));
        }
        let mut out = note(dir, 5, "corrupt_wal_missing_manifest");
        out["files"] = json!(files);
        return Ok(out);
    }
    let Some(mut manifest) = os::read(&path)
        .ok()
        .and_then(|f| serde_json::from_reader::<_, Manifest>(io::BufReader::new(f)).ok())
    else {
        return Ok(note(dir, 5, "corrupt_manifest"));
    };
    if !same(&manifest.repo_root, root) || manifest.run_id != id {
        return Ok(note(dir, 2, "manifest_repo_mismatch"));
    }
    manifest.repo_root = root.into();
    manifest.entries.sort_by_key(|m| m.idx);
    if !unique_paths(manifest.entries.iter().map(|m| m.rel.as_str())) {
        return Ok(note(dir, 2, "manifest_target_rejected"));
    }
    for (i, m) in manifest.entries.iter_mut().enumerate() {
        let expected = target(root, &m.rel);
        if i != m.idx
            || !same(&m.target, &expected)
            || !matches!(&*m.op, "CREATE" | "MODIFY" | "DELETE")
            || (m.op != "CREATE" && !m.base_start_hash.as_deref().is_some_and(valid_hash))
            || (m.op != "DELETE" && !m.staged_new_hash.as_deref().is_some_and(valid_hash))
        {
            return Ok(note(dir, 2, "manifest_target_rejected"));
        }
        m.target = expected;
        m.paths(dir);
    }
    locked(dir, &manifest, input)
}

// Return the original inode and permissions to the user. Keep an independent,
// synced backup in the archive, never a second name for their live document.
fn restore_backup(m: &Entry) -> io::Result<()> {
    let old = &m.stage_old_path;
    let mut source = os::read(old)?;
    let id = os::file_id(&source)?;
    let copy = old.with_extension(format!("copy-{}", token()?));
    let mut f = new_file(&copy)?;
    io::copy(&mut source, &mut f)?;
    f.sync_all()?;
    os::stage_mode(&f, &source, None)?;
    f.sync_all()?;
    drop(f);
    if os::id(old)? != id {
        return Err(io::Error::other("backup_changed"));
    }
    if !exists(&m.target)? {
        fs::hard_link(old, &m.target)?;
    }
    if os::id(&m.target)? != id {
        return Err(io::Error::other("restore_target_changed"));
    }
    os::sync_dir(m.target.parent().unwrap())?;
    drop(source);
    os::replace_backup(&copy, old)?;
    os::sync_dir(old.parent().unwrap())
}

type Action = io::Result<&'static str>;

fn verify_backup(m: &Entry) -> io::Result<()> {
    if m.op != "CREATE"
        && (!exists(&m.stage_old_path)? || Some(hash(&m.stage_old_path)?) != m.base_start_hash)
    {
        return Err(io::Error::other("backup_hash_mismatch"));
    }
    Ok(())
}

fn restore(m: &Entry, state: &str, log: &mut Journal<'_>) -> Action {
    if m.op == "CREATE" {
        if exists(&m.rollback_stage_path)? {
            os::unlink(&m.rollback_stage_path)?;
        }
        return Ok("removed_new");
    }
    verify_backup(m)?;
    log.append(m.idx, "RB_APPLYING", json!({"from":state}))?;
    restore_backup(m)?;
    Ok("restored_original")
}

fn own(m: &Entry, path: &Path) -> Action {
    if !exists(path)? {
        return Ok("absent");
    }
    if let Some(new) = &m.staged_new_path {
        if exists(new)? && os::id(new)? == os::id(path)? {
            if Some(hash(path)?) == m.staged_new_hash {
                return Ok("own");
            }
            return Ok("edited");
        }
    }
    Ok("foreign")
}

fn quarantine(m: &Entry, state: &str, log: &mut Journal<'_>) -> Action {
    let q = &m.quarantine_path;
    if !exists(q)? {
        verify_backup(m)?;
        log.append(m.idx, "Q_ISOLATING", json!({"from": state}))?;
        os::isolate(
            &m.target,
            q,
            m.staged_new_hash.as_deref(),
            m.staged_new_file_id.as_deref(),
            None,
        )?;
    }
    if own(m, q)? != "own" {
        if exists(&m.target)? {
            return Ok("preserved_external");
        }
        fs::hard_link(q, &m.target)?;
        os::unlink(q)?;
        return Ok(if m.op == "CREATE" {
            "preserved_external"
        } else {
            "preserved_user_edit"
        });
    }
    if exists(&m.target)? {
        return Ok("preserved_external");
    }
    let action = restore(m, state, log)?;
    os::unlink(q)?;
    Ok(action)
}

// A linked target may already be an editor's replacement. Only discard the
// exact published ID+hash pair. A pre-existing rb-* means the move completed
// before the last process could record RB_ISOLATED.
fn rollback_link(m: &Entry, state: &str, link: &Value, log: &mut Journal<'_>) -> Action {
    let rb = &m.rollback_stage_path;
    if !exists(rb)? {
        if state == "RB_ISOLATED" {
            return Ok("already_restored");
        }
        if link.is_null() {
            return Ok("unknown_state");
        }
        if !exists(&m.target)? {
            return Ok("preserved_user_delete");
        }
        verify_backup(m)?;
        log.append(m.idx, "RB_ISOLATING", Value::Null)?;
        let iso = os::isolate(&m.target, rb, None, None, None)?;
        log.append(
            m.idx,
            "RB_ISOLATED",
            json!({"hash":iso.digest,"fileId":iso.id}),
        )?;
    }
    if exists(&m.target)? {
        return Ok("preserved_external");
    }
    if !link.is_null() && link["fileId"] == os::id(rb)? && link["postImportHash"] == hash(rb)? {
        return restore(m, state, log);
    }
    fs::hard_link(rb, &m.target)?;
    os::unlink(rb)?;
    Ok("preserved_user_edit")
}

fn one(m: &Entry, manifest: &Manifest, rec: &Value, log: &mut Journal<'_>) -> Action {
    if !m.stable(&manifest.repo_root) {
        return Ok("blocked_ancestor_changed");
    }
    let old = &m.stage_old_path;
    let target = &m.target;
    let mut state = rec["state"].as_str().unwrap_or("");
    // A crash after relinking or rotating old-* may leave an independent
    // backup and an unconsumed quarantine name. Do not replay the move.
    if m.op != "CREATE"
        && (state == "RB_APPLYING" || exists(&m.quarantine_path)?)
        && exists(target)?
        && Some(hash(target)?) == m.base_start_hash
    {
        if exists(old)? && os::id(target)? == os::id(old)? {
            restore_backup(m)?;
        }
        if exists(&m.quarantine_path)? {
            if own(m, &m.quarantine_path)? != "own" {
                return Ok("preserved_external");
            }
            os::unlink(&m.quarantine_path)?;
        }
        return Ok("restored_original");
    }
    if exists(&m.quarantine_path)? {
        return quarantine(m, state, log);
    }
    if state == "Q_ISOLATING" {
        state = rec["from"].as_str().unwrap_or(if m.op == "CREATE" {
            "NEW_INTENT"
        } else {
            "STEP2_ISOLATED"
        });
    }
    match state {
        "" => {
            if m.op == "CREATE" && own(m, target)? == "own" {
                quarantine(m, state, log)?;
                Ok("removed_orphan_link")
            } else if exists(old)? {
                Ok("preserved_orphan_backup")
            } else if m.op != "CREATE" && !exists(target)? {
                Ok("missing_original_and_backup")
            } else {
                Ok("untouched")
            }
        }
        "NEW_INTENT" => match own(m, target)? {
            "own" => quarantine(m, state, log),
            "edited" => Ok("preserved_user_edit"),
            "foreign" => Ok("preserved_external"),
            _ => Ok("untouched"),
        },
        "STEP1_ISOLATING" => {
            if exists(old)? {
                if exists(target)? {
                    return Ok("preserved_backup");
                }
                if Some(hash(old)?) == m.base_start_hash {
                    return restore(m, state, log);
                }
                restore_backup(m)?;
                Ok("preserved_user_edit")
            } else if exists(target)? {
                Ok("untouched")
            } else {
                Ok("missing_original_and_backup")
            }
        }
        "STEP2_ISOLATED" | "STEP2B_LINKING" | "STEP3_DELETED" => {
            if !exists(target)? {
                if state == "STEP2B_LINKING"
                    || (state == "STEP2_ISOLATED" && m.op == "MODIFY" && manifest.wal_version < 2)
                {
                    return Ok("preserved_possible_user_delete");
                }
                return restore(m, state, log);
            }
            match own(m, target)? {
                "own" if state != "STEP3_DELETED" => quarantine(m, state, log),
                "edited" => Ok("preserved_user_edit"),
                _ => Ok("preserved_external"),
            }
        }
        "NEW_LINKED" | "STEP3_LINKED" => rollback_link(m, state, rec, log),
        "RB_ISOLATING" | "RB_ISOLATED" => {
            // RB_ISOLATED describes the observed file, not the publication.
            let link = log.linked.get(&m.idx).cloned().unwrap_or_else(|| {
                json!({
                    "fileId": m.staged_new_file_id, "postImportHash": m.staged_new_hash
                })
            });
            rollback_link(m, state, &link, log)
        }
        "RB_APPLYING" => {
            if !exists(target)? {
                return restore(m, state, log);
            }
            Ok("preserved_external")
        }
        "RB_RESTORED" => {
            if !log.rolled_back {
                if rec["action"] == "restored_original" && !exists(target)? {
                    return Ok(if exists(old)? {
                        "preserved_post_restore_delete"
                    } else {
                        "restore_missing"
                    });
                }
                if rec["action"] == "removed_new" && own(m, target)? == "own" {
                    return quarantine(m, state, log);
                }
            }
            Ok("already_restored")
        }
        _ => Ok("unknown_state"),
    }
}

fn conflict_action(action: &str) -> bool {
    !matches!(
        action,
        "untouched"
            | "removed_new"
            | "removed_orphan_link"
            | "restored_original"
            | "already_restored"
    )
}

pub fn locked(dir: &Path, manifest: &Manifest, input: &Value) -> io::Result<Value> {
    let mut log = Journal::new(dir, manifest, input);
    if log.load().is_err() {
        return Ok(note(dir, 5, "corrupt_wal_entry"));
    }
    if log.committed || log.preserved.is_some() {
        let files = log
            .preserved
            .clone()
            .unwrap_or_else(|| json!(commit::late_edits(manifest, None)));
        if log.preserved.is_some() || files.as_array().is_some_and(|a| !a.is_empty()) {
            let mut report = note(dir, 5, "late_edit_preserved");
            report["files"] = files;
            return Ok(report);
        }
        commit::discard(dir)?;
        return Ok(note(dir, 0, "already_committed"));
    }
    let mut conflict = false;
    let mut items = Vec::new();
    for m in manifest.entries.iter().rev() {
        let rec = log.last.get(&m.idx).cloned().unwrap_or(Value::Null);
        let mut item = json!({"idx":m.idx,"rel":m.rel,"lastState":rec["state"]});
        match one(m, manifest, &rec, &mut log) {
            Ok(action) => {
                item["action"] = json!(action);
                conflict |= conflict_action(action);
                if matches!(
                    action,
                    "preserved_possible_user_delete"
                        | "preserved_backup"
                        | "preserved_post_restore_delete"
                ) {
                    item["backup"] = json!(m.stage_old_path);
                }
                if rec["state"] == "RB_RESTORED" {
                    item["previous"] = rec["action"].clone();
                    conflict |= rec["action"].as_str().is_some_and(conflict_action);
                }
                if !rec.is_null()
                    && action != "already_restored"
                    && action != "preserved_post_restore_delete"
                    && journal::ACTIONS.contains(&action)
                {
                    os::sync_dir(m.target.parent().unwrap())?;
                    os::sync_dir(dir)?;
                    log.append(m.idx, "RB_RESTORED", json!({"action":action,"synced":true}))?;
                }
            }
            Err(e) => {
                item["action"] = json!("error");
                item["error"] = json!(e.to_string());
                conflict = true;
            }
        }
        items.push(item);
    }
    log.append(0, "ROLLED_BACK", json!({"conflict":conflict}))?;
    drop(log);
    if conflict {
        return Ok(json!({"code":5,"reason":"conflict","walDir":dir,"items":items}));
    }
    let archive = dir.with_file_name(format!(
        "{}.rolledback-{}-{}",
        dir.file_name().unwrap().to_string_lossy(),
        DateTime::<Utc>::from(SystemTime::now()).timestamp_millis(),
        token()?
    ));
    os::move_new(dir, &archive)?;
    fs::remove_file(archive.join("wal.lock"))?;
    os::sync_dir(dir.parent().unwrap())?;
    Ok(json!({"code":0,"walDir":dir,"items":items,"archiveDir":archive}))
}
