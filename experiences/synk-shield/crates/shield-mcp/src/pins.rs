//! 목록 응답(initialize, tools/list, prompts/list, resources/list, resources/templates/list)에서
//! 핀 대상 항목을 뽑아 RFC 8785(JCS) 정규화 SHA-256으로 해시한다.
use serde_json::{json, Map, Value};
use shield_core::{jcs::canonical, util::sha256_hex};
use std::collections::BTreeMap;

pub const LIST_METHODS: &[&str] = &["initialize", "tools/list", "prompts/list", "resources/list", "resources/templates/list"];

pub fn category(method: &str) -> Option<&'static str> {
    Some(match method {
        "initialize" => "instructions",
        "tools/list" => "tools",
        "prompts/list" => "prompts",
        "resources/list" => "resources",
        "resources/templates/list" => "resourceTemplates",
        _ => return None,
    })
}

fn pick(src: &Value, fields: &[&str]) -> Value {
    let mut m = Map::new();
    for f in fields {
        if let Some(v) = src.get(*f) {
            m.insert((*f).to_string(), v.clone());
        }
    }
    Value::Object(m)
}

/// (항목 키, 핀 대상 값) 목록. 키는 name / uri / uriTemplate.
pub fn extract(method: &str, result: &Value) -> Vec<(String, Value)> {
    let list = |field: &str| result.get(field).and_then(Value::as_array).cloned().unwrap_or_default();
    match method {
        "initialize" => vec![("instructions".into(), json!({ "instructions": result.get("instructions").cloned().unwrap_or(Value::Null) }))],
        "tools/list" => list("tools")
            .iter()
            .map(|t| {
                let k = t.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                (k, pick(t, &["name", "title", "description", "inputSchema", "outputSchema", "annotations"]))
            })
            .collect(),
        "prompts/list" => list("prompts")
            .iter()
            .map(|p| {
                let k = p.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                let mut v = pick(p, &["name", "title", "description"]);
                if let Some(args) = p.get("arguments").and_then(Value::as_array) {
                    v["arguments"] = Value::Array(args.iter().map(|a| pick(a, &["name", "description"])).collect());
                }
                (k, v)
            })
            .collect(),
        "resources/list" => list("resources")
            .iter()
            .map(|r| (r.get("uri").and_then(Value::as_str).unwrap_or("").to_string(), pick(r, &["uri", "name", "title", "description"])))
            .collect(),
        "resources/templates/list" => list("resourceTemplates")
            .iter()
            .map(|r| {
                (r.get("uriTemplate").and_then(Value::as_str).unwrap_or("").to_string(), pick(r, &["uriTemplate", "name", "title", "description"]))
            })
            .collect(),
        _ => Vec::new(),
    }
}

pub fn item_hash(v: &Value) -> String {
    sha256_hex(canonical(v).as_bytes())
}

/// 항목 키 → 항목 해시. 같은 키가 두 번 나오면 둘을 이어 붙인 해시(목록 조작 탐지).
pub fn item_map(items: &[(String, Value)]) -> BTreeMap<String, String> {
    let mut m: BTreeMap<String, String> = BTreeMap::new();
    for (k, v) in items {
        let h = item_hash(v);
        m.entry(k.clone()).and_modify(|e| *e = sha256_hex(format!("{e}{h}").as_bytes())).or_insert(h);
    }
    m
}

/// 전체 목록 해시: 키 UTF-16 오름차순 정렬 후 [[키, 항목 해시], …]를 JCS로 해시한다.
pub fn list_hash(items: &BTreeMap<String, String>) -> String {
    let mut keys: Vec<&String> = items.keys().collect();
    keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    let arr: Vec<Value> = keys.iter().map(|k| json!([k, items[*k]])).collect();
    sha256_hex(canonical(&Value::Array(arr)).as_bytes())
}

#[derive(Debug, Default, PartialEq)]
pub struct Diff {
    pub added: Vec<String>,
    pub changed: Vec<String>,
    pub removed: Vec<String>,
}

impl Diff {
    pub fn is_empty(&self) -> bool {
        self.added.is_empty() && self.changed.is_empty() && self.removed.is_empty()
    }
    pub fn to_json(&self) -> Value {
        json!({ "added": self.added, "changed": self.changed, "removed": self.removed })
    }
}

/// 핀과 새 항목 비교. `partial`(페이지 일부)이면 사라진 항목은 따지지 않는다.
pub fn diff(pinned: &BTreeMap<String, String>, new: &BTreeMap<String, String>, partial: bool) -> Diff {
    let mut d = Diff::default();
    for (k, h) in new {
        match pinned.get(k) {
            None => d.added.push(k.clone()),
            Some(p) if p != h => d.changed.push(k.clone()),
            _ => {}
        }
    }
    if !partial {
        d.removed = pinned.keys().filter(|k| !new.contains_key(*k)).cloned().collect();
    }
    d
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn order_insensitive() {
        let a = json!({"tools":[{"name":"a","description":"x","inputSchema":{"type":"object","properties":{"p":{"type":"string"},"q":{"type":"number"}}}},{"name":"b","description":"y"}]});
        let b = json!({"tools":[{"description":"y","name":"b"},{"inputSchema":{"properties":{"q":{"type":"number"},"p":{"type":"string"}},"type":"object"},"description":"x","name":"a"}]});
        let ma = item_map(&extract("tools/list", &a));
        let mb = item_map(&extract("tools/list", &b));
        assert_eq!(list_hash(&ma), list_hash(&mb));
        assert!(diff(&ma, &mb, false).is_empty());
        let c = json!({"tools":[{"name":"a","description":"x!"},{"name":"b","description":"y"},{"name":"c"}]});
        let d = diff(&ma, &item_map(&extract("tools/list", &c)), false);
        assert_eq!(d.changed, vec!["a"]);
        assert_eq!(d.added, vec!["c"]);
    }
}
