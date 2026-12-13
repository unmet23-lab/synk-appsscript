use super::*;

fn walk(
    files: &Value,
    prefix: &str,
    start: u64,
    total: u64,
    budget: &mut Budget,
    deadline: Deadline,
    out: &mut Vec<Entry>,
) -> Result<()> {
    for (name, node) in files.as_object().ok_or(CORRUPT)? {
        check(deadline)?;
        if escapes(name) {
            return Err(CORRUPT);
        }
        let rel = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix}/{name}")
        };
        budget.count(1)?;
        if let Some(nested) = node.get("files") {
            out.push(Entry::new(rel.clone(), true));
            walk(nested, &rel, start, total, budget, deadline, out)?;
            continue;
        }
        let mut entry = Entry::new(rel, false);
        entry.link = node["link"].as_str().is_some_and(|s| !s.is_empty());
        if !entry.link {
            let size = node["size"].as_u64();
            entry.unpacked = node["unpacked"] == true;
            // Inline payloads are always read. External binaries only need metadata.
            if !entry.unpacked || needs_bundle_read(&entry.name) {
                if let Some(n) = size {
                    budget.reserve(n)?;
                }
            }
            entry.size = size;
            if entry.unpacked {
                entry.invalid = size.is_none();
            } else {
                let offset = node["offset"].as_u64().or_else(|| {
                    node["offset"]
                        .as_str()
                        .filter(|s| s.bytes().all(|b| b.is_ascii_digit()))
                        .and_then(|s| s.parse().ok())
                });
                entry.offset = offset.and_then(|o| start.checked_add(o)).filter(|&at| {
                    size.and_then(|n| at.checked_add(n))
                        .is_some_and(|end| end <= total)
                });
                entry.invalid = entry.offset.is_none();
            }
        }
        out.push(entry);
    }
    Ok(())
}

pub(super) fn read(
    src: &mut dyn Input,
    budget: &mut Budget,
    deadline: Deadline,
) -> Result<Vec<Entry>> {
    let total = src.seek(SeekFrom::End(0))?;
    let bad = Failure("asar_unreadable");
    if total < 16 {
        return Err(bad);
    }
    let h = read_at(src, 0, 16)?;
    let header = u64::from(u32_at(&h, 4));
    let payload = u64::from(u32_at(&h, 8));
    let length = u64::from(u32_at(&h, 12));
    if u32_at(&h, 0) != 4
        || header < 8
        || header + 8 > total
        || payload + 4 > header
        || length + 4 > payload
    {
        return Err(bad);
    }
    // Parse only the JSON pickle, never allocate a declared padding region.
    if length > MAX_TOTAL_BYTES {
        return Err(CORRUPT);
    }
    let root: Value = serde_json::from_slice(&read_at(src, 16, length)?).map_err(|_| bad)?;
    if !root["files"].is_object() {
        return Err(Failure("empty_or_corrupt_bundle"));
    }
    let mut entries = vec![];
    walk(
        &root["files"],
        "",
        8 + header,
        total,
        budget,
        deadline,
        &mut entries,
    )?;
    for entry in &mut entries {
        check(deadline)?;
        if let (Some(at), Some(n)) = (entry.offset, entry.size) {
            src.seek(SeekFrom::Start(at))?;
            let bytes = bounded(src.take(n))?;
            if bytes.len() as u64 != n {
                return Err(CORRUPT);
            }
            entry.data = Some(bytes);
        }
    }
    Ok(entries)
}
