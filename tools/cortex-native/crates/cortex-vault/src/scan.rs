use super::{field, Deadline, Digest, Sha256, Value, INVALID};
use aho_corasick::AhoCorasick;
use regex::RegexBuilder;
use std::collections::HashSet;

// Match JS \w and \b in ASCII mode even next to Korean text or Latin-1 bytes.
// The precise signature regex comes from 작업방식.cjs.
pub fn scan(p: &Value, deadline: Deadline) -> Result<Value, String> {
    let prefixes = AhoCorasick::new([
        "AKIA",
        "AIza",
        "gh",
        "github_pat_",
        "xox",
        "sk-",
        "eyJ",
        "ya29.",
        "1//0",
        "GOCSPX-",
        "hf_",
        "sbp_",
        "sk_",
        "AKID",
        "-----BEGIN ",
    ])
    .map_err(|_| INVALID)?;
    let signature = RegexBuilder::new(field(p, "signature")?)
        .unicode(false)
        .build()
        .map_err(|_| INVALID)?;
    let hashes: HashSet<String> =
        serde_json::from_value(p["hashes"].clone()).map_err(|_| INVALID)?;
    let lengths: Option<HashSet<usize>> =
        serde_json::from_value(p["lengths"].clone()).map_err(|_| INVALID)?;
    let token = RegexBuilder::new(if p["short"] == true {
        r"[A-Za-z0-9_.~+/=-]+"
    } else {
        r"[A-Za-z0-9_.~+/=-]{24,}"
    })
    .build()
    .map_err(|_| INVALID)?;
    let known = |s: &str| {
        if s.is_empty() || lengths.as_ref().is_some_and(|set| !set.contains(&s.len())) {
            return false;
        }
        hashes.contains(&format!("{:x}", Sha256::digest(s.as_bytes()))[..32])
    };
    let mut results = Vec::new();
    for text in p["texts"].as_array().ok_or(INVALID)? {
        deadline.check()?;
        let text = text.as_str().ok_or(INVALID)?;
        let reason = if prefixes.is_match(text) && signature.is_match(text) {
            Some("secret-signature")
        } else if !hashes.is_empty()
            && token.find_iter(text).any(|m| {
                let s = m.as_str();
                known(s)
                    || s.split_once('=').is_some_and(|(_, value)| {
                        known(value)
                            || (value.starts_with('=') && known(value.trim_start_matches('=')))
                    })
            })
        {
            Some("known-secret-value")
        } else {
            None
        };
        results.push(reason);
    }
    Ok(serde_json::json!(results))
}
