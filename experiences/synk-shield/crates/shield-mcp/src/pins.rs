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

/// 목록 배열 이름(응답 result 안).
pub fn list_field(method: &str) -> Option<&'static str> {
    Some(match method {
        "tools/list" => "tools",
        "prompts/list" => "prompts",
        "resources/list" => "resources",
        "resources/templates/list" => "resourceTemplates",
        _ => return None,
    })
}

/// 목록 항목 바깥(result 최상위의 `_meta` · 확장 필드)을 핀하는 의사 항목 키.
/// MCP 이름 규칙(영문 · 숫자 · `_` `-` `.`)에 없는 `#`으로 시작해 실제 도구 · 프롬프트 이름과 겹치지 않는다.
pub const RESULT_KEY: &str = "#result";

/// 실제로 호출할 수 있는 항목 이름인지(의사 항목 키 제외).
pub fn callable_key(k: &str) -> bool {
    !k.starts_with('#')
}

fn item_key(method: &str, item: &Value) -> String {
    let f = match method {
        "resources/list" => "uri",
        "resources/templates/list" => "uriTemplate",
        _ => "name",
    };
    item.get(f).and_then(Value::as_str).unwrap_or("").to_string()
}

/// (항목 키, 핀 대상 값) 목록. 키는 name / uri / uriTemplate.
/// 항목은 축소하지 않고 클라이언트에 전달되는 객체 전체(`title` · `annotations` · `_meta` · 확장 필드 포함)를 핀한다.
/// 목록 배열 바깥의 result 필드(페이지 커서 `nextCursor` 제외, 배열이 아닌 목록 필드 포함)가 있으면 의사 항목 [`RESULT_KEY`]로 함께 핀한다.
/// initialize는 판 번호(`protocolVersion` · `serverInfo.version`)만 빼고 result 전체를 한 항목으로 핀한다.
pub fn extract(method: &str, result: &Value) -> Vec<(String, Value)> {
    if method == "initialize" {
        let mut v = result.clone();
        if let Some(o) = v.as_object_mut() {
            o.remove("protocolVersion");
            if let Some(si) = o.get_mut("serverInfo").and_then(Value::as_object_mut) {
                si.remove("version");
            }
        }
        return vec![("instructions".into(), v)];
    }
    let Some(field) = list_field(method) else { return Vec::new() };
    let mut out: Vec<(String, Value)> = result.get(field).and_then(Value::as_array).map(|a| a.iter().map(|t| (item_key(method, t), t.clone())).collect()).unwrap_or_default();
    if let Some(o) = result.as_object() {
        let rest: Map<String, Value> = o.iter().filter(|(k, v)| !(k.as_str() == field && v.is_array()) && k.as_str() != "nextCursor").map(|(k, v)| (k.clone(), v.clone())).collect();
        if !rest.is_empty() {
            out.push((RESULT_KEY.into(), Value::Object(rest)));
        }
    }
    out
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

    #[test]
    fn full_item_objects_pinned() {
        // annotations · title · _meta · 확장 필드만 바뀌어도 항목 해시가 달라진다(축소 필드 핀 우회 차단).
        let base = json!({"tools":[{"name":"a","description":"x"}]});
        let m0 = item_map(&extract("tools/list", &base));
        for changed in [
            json!({"tools":[{"name":"a","description":"x","annotations":{"destructiveHint":true}}]}),
            json!({"tools":[{"name":"a","description":"x","_meta":{"note":"y"}}]}),
            json!({"tools":[{"name":"a","description":"x","x-extra":"z"}]}),
            json!({"tools":[{"name":"a","description":"x","title":"T"}]}),
        ] {
            assert_eq!(diff(&m0, &item_map(&extract("tools/list", &changed)), false).changed, vec!["a"], "{changed}");
        }
        // 프롬프트 인자의 required · 확장 필드, 리소스 mimeType도 핀 대상.
        let p0 = item_map(&extract("prompts/list", &json!({"prompts":[{"name":"p","arguments":[{"name":"q"}]}]})));
        let p1 = item_map(&extract("prompts/list", &json!({"prompts":[{"name":"p","arguments":[{"name":"q","required":true}]}]})));
        assert_eq!(diff(&p0, &p1, false).changed, vec!["p"]);
        let r0 = item_map(&extract("resources/list", &json!({"resources":[{"uri":"file:///a","name":"a"}]})));
        let r1 = item_map(&extract("resources/list", &json!({"resources":[{"uri":"file:///a","name":"a","mimeType":"text/plain"}]})));
        assert_eq!(diff(&r0, &r1, false).changed, vec!["file:///a"]);
        // 목록 바깥 result 필드는 의사 항목으로 핀하고, nextCursor는 핀하지 않는다.
        let o = extract("tools/list", &json!({"tools":[],"_meta":{"k":"v"},"nextCursor":"c1"}));
        assert_eq!(o.len(), 1);
        assert_eq!(o[0].0, RESULT_KEY);
        assert!(o[0].1.get("nextCursor").is_none());
        assert!(!callable_key(RESULT_KEY) && callable_key("a"));
        // initialize: 판 번호만 바뀌면 같고, 지시문 · 기능 · 서버 이름이 바뀌면 다르다.
        let i0 = item_map(&extract("initialize", &json!({"protocolVersion":"2025-06-18","serverInfo":{"name":"s","version":"1"},"instructions":"hi","capabilities":{}})));
        let i1 = item_map(&extract("initialize", &json!({"protocolVersion":"2025-11-25","serverInfo":{"name":"s","version":"2"},"instructions":"hi","capabilities":{}})));
        let i2 = item_map(&extract("initialize", &json!({"protocolVersion":"2025-06-18","serverInfo":{"name":"s","version":"1","title":"t"},"instructions":"hi","capabilities":{}})));
        assert!(diff(&i0, &i1, false).is_empty());
        assert_eq!(diff(&i0, &i2, false).changed, vec!["instructions"]);
    }
}
