use crate::policy::{nfc, re, strings, token};
use base64::{
    engine::general_purpose::{STANDARD, STANDARD_NO_PAD},
    Engine,
};
use percent_encoding::percent_decode_str;
use serde_json::Value;

pub fn decoded(name: &str) -> Option<String> {
    if !name.contains('%') {
        return None;
    }
    if name.match_indices('%').any(|(i, _)| {
        !name
            .as_bytes()
            .get(i + 1..i + 3)
            .is_some_and(|s| s.iter().all(u8::is_ascii_hexdigit))
    }) {
        return None;
    }
    percent_decode_str(name)
        .decode_utf8()
        .ok()
        .map(|s| s.into_owned())
}

pub fn entry(name: &str) -> Option<String> {
    let name = name.replace('\\', "/");
    let p = nfc(&name);
    let lower = p.to_lowercase();
    if let Some(t) = token(&lower) {
        return Some(format!("corporate_internal:{t}"));
    }
    if re!(r"(?:^|/)tools/(?:lib/)?오리진").is_match(&lower) {
        return Some("corporate_internal:오리진".into());
    }
    if !re!(r"(?:^|/)node_modules/").is_match(&lower) && re!(r"^tools/|(?:^|/)\.\./(?:.+/)?tools/|(?:^|/)tools/(?:lib/|[^/]+\.(?:[cm]?js|py|ps1)$|[^/]*[가-힣])").is_match(&lower) {
        return Some("internal_tools_path".into());
    }
    let base = p.rsplit('/').next().unwrap();
    if !matches!(base.to_ascii_lowercase().as_str(),".env.example"|".env.sample"|".env.template"|".env.dist")
        && re!(r"(?i)^(?:\.env(?:\.[^/]+)?|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|jks|keystore|ppk|asc|gpg)|.*service[-_]?account.*\.json|credentials\.json|client_secret.*\.json|\.npmrc|\.netrc|\.pgpass|secrets?\.(?:json|ya?ml|toml))$").is_match(base){
        return Some(format!("secret_file:{base}"));
    }
    None
}

fn map_reason(map: &Value, depth: u32) -> Option<String> {
    if depth > 16 {
        return Some("sourcemap_too_deep".into());
    }
    if let Some(sections) = map["sections"].as_array() {
        for section in sections {
            if let Some(child) = section.get("map") {
                if let Some(reason) = map_reason(child, depth + 1) {
                    return Some(reason);
                }
            }
        }
    }
    let mut sources = vec![];
    strings(&map["sources"], false, &mut sources);
    for src in sources {
        if let Some(r) = entry(&re!(r"(?i)^[a-z]+:/+").replace(src, "")) {
            return Some(format!("sourcemap_source:{r}"));
        }
    }
    let mut content = vec![];
    strings(&map["sourcesContent"], false, &mut content);
    for text in content {
        if let Some(r) = text_reason(text, "", depth + 1) {
            return Some(format!("sourcemap_content:{r}"));
        }
    }
    None
}

pub fn text_reason(text: &str, name: &str, depth: u32) -> Option<String> {
    let lower = text.to_lowercase();
    let lower = nfc(&lower);
    if let Some(t) = token(&lower) {
        return Some(format!("corporate_internal:{t}"));
    }
    if re!(r"(?:^|[^a-z0-9_])tools[\\/](?:lib[\\/])?오리진").is_match(&lower) {
        return Some("corporate_internal:오리진".into());
    }
    if name.to_ascii_lowercase().ends_with(".map") {
        match serde_json::from_str(text) {
            Ok(map) => {
                if let Some(r) = map_reason(&map, depth) {
                    return Some(r);
                }
            }
            Err(_) => return Some("sourcemap_unparsable".into()),
        }
    }
    for cap in
        re!(r#"(?i)[#@]\s*sourceMappingURL\s*=\s*data:application/json([^,\s]*),([^\s*'"`]+)"#)
            .captures_iter(text)
    {
        let bytes = if cap[1].to_ascii_lowercase().contains(";base64") {
            let value = cap[2].replace('-', "+").replace('_', "/");
            STANDARD
                .decode(&value)
                .or_else(|_| STANDARD_NO_PAD.decode(value))
                .ok()
        } else if cap[2].contains('%') {
            decoded(&cap[2]).map(String::into_bytes)
        } else {
            Some(cap[2].as_bytes().to_vec())
        };
        let Some(map) = bytes.and_then(|b| serde_json::from_slice(&b).ok()) else {
            return Some("inline_sourcemap_unparsable".into());
        };
        if let Some(r) = map_reason(&map, depth + 1) {
            return Some(format!("inline_{r}"));
        }
    }
    None
}
