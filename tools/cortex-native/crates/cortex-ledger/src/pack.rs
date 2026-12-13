//! The eligibility policy lives in JS. Its decisions are bound to the input
//! digest. Re-read the original bytes here, projecting only admitted fields.
use super::*;
use serde_json::value::RawValue;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    hash::{BuildHasher, RandomState},
    io::{BufRead, BufReader, BufWriter, Read, Write},
};

type Fields<'a> = BTreeMap<String, &'a RawValue>;
fn project(raw: &RawValue, policy: &Value) -> Result<String> {
    let mut sample: Fields = serde_json::from_str(raw.get()).map_err(|_| INVALID)?;
    let row = |raw: &RawValue| -> Result<String> {
        let mut fields: Fields = serde_json::from_str(raw.get()).map_err(|_| INVALID)?;
        let own = fields
            .get("source")
            .and_then(|x| serde_json::from_str::<String>(x.get()).ok())
            .is_some_and(|s| {
                policy["selfSources"]
                    .as_array()
                    .is_some_and(|a| a.iter().any(|v| v == &s))
            });
        fields.retain(|k, _| {
            policy["rowKeys"]
                .as_array()
                .is_some_and(|a| a.iter().any(|v| v == k))
                && !(own
                    && matches!(
                        k.as_str(),
                        "sourceModel" | "sourceProvider" | "sourceVersion"
                    ))
        });
        serde_json::to_string(&fields).map_err(|_| INVALID.into())
    };
    let mut parts = Vec::new();
    for k in policy["sampleKeys"].as_array().ok_or(INVALID)? {
        let key = k.as_str().ok_or(INVALID)?;
        let Some(v) = sample.remove(key) else {
            continue;
        };
        let text = match key {
            _ if v.get() == "null" => "null".to_owned(),
            "parent" | "child" => row(v)?,
            "children" => {
                let items: Vec<&RawValue> = serde_json::from_str(v.get()).map_err(|_| INVALID)?;
                let children = items.into_iter().map(row).collect::<Result<Vec<_>>>()?;
                format!("[{}]", children.join(","))
            }
            _ => v.get().to_owned(),
        };
        parts.push(format!("{k}:{text}"))
    }
    Ok(format!("{{{}}}", parts.join(",")))
}
fn stream(
    input: File,
    jsonl: bool,
    mut visit: impl FnMut(&RawValue) -> Result<()>,
) -> Result<String> {
    let mut reader = BufReader::new(input);
    let mut digest = Sha256::new();
    if jsonl {
        let mut line = String::new();
        loop {
            line.clear();
            if reader.read_line(&mut line).map_err(err)? == 0 {
                break;
            }
            digest.update(line.as_bytes());
            let s = line.trim_start_matches('\u{feff}').trim();
            if !s.is_empty() {
                visit(serde_json::from_str(s).map_err(|_| INVALID)?)?
            }
        }
    } else {
        let mut text = String::new();
        reader.read_to_string(&mut text).map_err(err)?;
        digest.update(text.as_bytes());
        let s = text.trim_start_matches('\u{feff}').trim();
        let rows = if s.starts_with('{') {
            let obj: Fields = serde_json::from_str(s).map_err(|_| INVALID)?;
            obj.get("samples").map_or("[]", |r| r.get())
        } else {
            s
        };
        let samples: Vec<&RawValue> = serde_json::from_str(rows).map_err(|_| INVALID)?;
        for sample in samples {
            visit(sample)?
        }
    }
    Ok(format!("{:x}", digest.finalize()))
}
pub fn pack(root: &Path, p: &Value, d: Deadline) -> Result<Value> {
    let input = single(Path::new(p["inputPath"].as_str().ok_or(INVALID)?))?;
    let meta = &p["header"];
    let id = meta["batch_id"].as_str().ok_or(INVALID)?;
    if !id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
    {
        return Err(INVALID.into());
    }
    let file = root.join(format!("distill-bundle-{id}.json"));
    chain(&file)?;
    // Match the producer's PID + eight hex digits for interrupted pack cleanup.
    let nonce = RandomState::new().hash_one(id) as u32;
    let mut temp = tempfile::Builder::new()
        .prefix(&format!(".tmp-distill-{}-{nonce:08x}", std::process::id()))
        .rand_bytes(0)
        .suffix(".part")
        .tempfile_in(root)
        .map_err(err)?;
    let mut writer = BufWriter::new(temp.as_file_mut());
    let prefix = meta.to_string();
    write!(
        writer,
        "{},\"included\":[",
        prefix.strip_suffix('}').ok_or(INVALID)?
    )
    .map_err(err)?;
    let excluded = p["excluded"].as_array().ok_or(INVALID)?;
    let (mut total, mut included, mut skipped) = (0, 0, 0);
    let sha = stream(input, p["jsonl"] == true, |sample| {
        d.check()?;
        if excluded.get(skipped).is_some_and(|r| r["index"] == total) {
            skipped += 1
        } else {
            if included > 0 {
                writer.write_all(b",").map_err(err)?
            }
            writer
                .write_all(project(sample, p)?.as_bytes())
                .map_err(err)?;
            included += 1;
        }
        total += 1;
        Ok(())
    })?;
    if p["sha256"] != sha
        || skipped != excluded.len()
        || total != p["total"].as_u64().ok_or(INVALID)?
    {
        return Err("DISTILL_INPUT_CHANGED".into());
    }
    let stats = json!({"included":included,"excluded":skipped,"total":total});
    writeln!(
        writer,
        "],\"excluded\":{},\"stats\":{stats}}}",
        p["excluded"]
    )
    .map_err(err)?;
    writer.flush().map_err(err)?;
    drop(writer);
    temp.as_file().sync_all().map_err(err)?;
    d.check()?;
    if included > 0 {
        chain(&file)?;
        temp.persist_noclobber(&file).map_err(|e| err(e.error))?;
        #[cfg(unix)]
        File::open(root).and_then(|f| f.sync_all()).map_err(err)?;
    }
    Ok(json!({"stats":stats,"sha256":sha}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn explicit_null_is_not_a_row() {
        let raw = RawValue::from_string(r#"{"parent":null,"child":null,"children":null}"#.into())
            .unwrap();
        let policy = json!({"sampleKeys":["parent","child","children"]});
        assert_eq!(project(&raw, &policy).unwrap(), raw.get());
    }
}
