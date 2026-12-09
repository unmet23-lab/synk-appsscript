//! 오프라인 OSV 인덱스 매처. 라이선스가 명시된 허용 출처 항목만 쓴다(설계 2.1절 4항).
use crate::lockfiles::Package;
use crate::version::{compare_with, in_range_with, scheme_for};
use serde_json::{json, Value};

pub const DEFAULT_INDEX: &str = include_str!("../../../rules/osv-index.json");

/// 허용 출처 라이선스.
pub const ALLOWED_SOURCE_LICENSES: &[&str] = &["CC-BY-4.0", "CC0-1.0"];

pub const MSG_UNPINNED: &str = "버전이 고정되지 않아 정확한 취약점 확인이 어렵습니다.";
pub const MSG_SEVERITY_UNSPECIFIED: &str = "위험 등급이 표기되지 않은 취약점이 발견되었습니다. 내용을 확인해 주세요.";

#[derive(Debug, Clone)]
pub struct Entry {
    pub id: String,
    pub aliases: Vec<String>,
    pub ecosystem: String,
    pub package: String,
    pub ranges: Vec<(Option<String>, Option<String>)>,
    pub severity: Option<String>,
    pub source: String,
}

pub struct Index {
    pub entries: Vec<Entry>,
    pub sources: Vec<Value>,
    pub generated_at: Value,
    pub ignored: usize,
}

/// PEP 503 이름 정규화: 소문자로 바꾸고 `-`·`_`·`.`가 이어진 구간을 하이픈 하나로 줄인다.
pub fn pypi_normalize(n: &str) -> String {
    let mut out = String::with_capacity(n.len());
    let mut in_sep = false;
    for ch in n.trim().chars() {
        if matches!(ch, '-' | '_' | '.') {
            if !in_sep {
                out.push('-');
            }
            in_sep = true;
        } else {
            out.push(ch.to_ascii_lowercase());
            in_sep = false;
        }
    }
    out
}

/// 설치 목록·인덱스 양쪽에 같은 규칙을 적용한다.
pub fn norm_name(eco: &str, n: &str) -> String {
    match eco {
        "PyPI" => pypi_normalize(n),
        _ => n.to_string(),
    }
}

fn non_empty_str(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| !s.trim().is_empty())
}

/// 인덱스 구조를 엄격히 확인한다. 하나라도 어긋나면 인덱스 전체를 `OSV_INDEX_INVALID`로 거부한다
/// (일부 항목만 조용히 빠져 「취약점 없음」처럼 보이는 것을 막는다).
/// - `sources`: 배열 필수, 각 원소는 `name`·`license`가 비어 있지 않은 문자열인 객체
/// - `entries`: 배열 필수, 각 원소는 객체이고 `id`·`ecosystem`·`package`는 비어 있지 않은 문자열,
///   `source`는(있으면) 문자열, `aliases`는(있으면) 문자열 배열, `severity`는(있으면) 문자열 또는 null
/// - `ranges`: 비어 있지 않은 배열, 각 원소는 객체이고 `introduced`·`fixed` 중 하나 이상이 비어 있지 않은 문자열,
///   두 키는(있으면) 공백이 아닌 문자열이며 그 밖의 키는 받지 않는다. `introduced`가 `fixed`보다 뒤인 범위는
///   아무 버전도 걸리지 않아 취약점이 조용히 사라지므로 거부한다
pub fn validate(v: &Value) -> Result<(), &'static str> {
    const BAD: &str = "OSV_INDEX_INVALID";
    let o = v.as_object().ok_or(BAD)?;
    if o.get("schema").and_then(Value::as_u64) != Some(1) {
        return Err(BAD);
    }
    let sources = o.get("sources").and_then(Value::as_array).ok_or(BAD)?;
    for s in sources {
        if !(s.is_object() && non_empty_str(s.get("name")) && non_empty_str(s.get("license"))) {
            return Err(BAD);
        }
    }
    let entries = o.get("entries").and_then(Value::as_array).ok_or(BAD)?;
    for e in entries {
        let Some(eo) = e.as_object() else { return Err(BAD) };
        if !["id", "ecosystem", "package"].iter().all(|k| non_empty_str(eo.get(*k))) {
            return Err(BAD);
        }
        if eo.get("source").is_some_and(|s| !s.is_string()) {
            return Err(BAD);
        }
        if let Some(a) = eo.get("aliases") {
            if !a.as_array().is_some_and(|a| a.iter().all(Value::is_string)) {
                return Err(BAD);
            }
        }
        if eo.get("severity").is_some_and(|s| !(s.is_string() || s.is_null())) {
            return Err(BAD);
        }
        let ranges = eo.get("ranges").and_then(Value::as_array).filter(|r| !r.is_empty()).ok_or(BAD)?;
        for r in ranges {
            let Some(ro) = r.as_object() else { return Err(BAD) };
            if ro.keys().any(|k| k != "introduced" && k != "fixed") {
                return Err(BAD);
            }
            if ro.values().any(|x| !x.is_string()) {
                return Err(BAD);
            }
            if ro.is_empty() || !ro.values().all(|x| non_empty_str(Some(x))) {
                return Err(BAD);
            }
            let part = |k: &str| ro.get(k).and_then(Value::as_str).map(str::trim);
            if let (Some(i), Some(x)) = (part("introduced"), part("fixed")) {
                let eco = eo.get("ecosystem").and_then(Value::as_str).unwrap_or("");
                if compare_with(scheme_for(eco), i, x) == std::cmp::Ordering::Greater {
                    return Err(BAD);
                }
            }
        }
    }
    Ok(())
}

pub fn load(text: &str) -> Result<Index, String> {
    let v: Value = serde_json::from_str(text).map_err(|_| "OSV_INDEX_INVALID".to_string())?;
    validate(&v).map_err(str::to_string)?;
    let sources = v.get("sources").and_then(Value::as_array).cloned().unwrap_or_default();
    let allowed: Vec<String> = sources
        .iter()
        .filter(|s| s.get("license").and_then(Value::as_str).is_some_and(|l| ALLOWED_SOURCE_LICENSES.contains(&l)))
        .filter_map(|s| s.get("name").and_then(Value::as_str).map(str::to_string))
        .collect();
    let mut entries = Vec::new();
    let mut ignored = 0;
    for e in v.get("entries").and_then(Value::as_array).into_iter().flatten() {
        let src = e.get("source").and_then(Value::as_str).unwrap_or("");
        if !allowed.iter().any(|a| a == src) {
            ignored += 1;
            continue;
        }
        let eco = e.get("ecosystem").and_then(Value::as_str).unwrap_or("").to_string();
        let ranges = e
            .get("ranges")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|r| {
                (
                    r.get("introduced").and_then(Value::as_str).map(str::to_string),
                    r.get("fixed").and_then(Value::as_str).map(str::to_string),
                )
            })
            .collect();
        entries.push(Entry {
            id: e.get("id").and_then(Value::as_str).unwrap_or("").to_string(),
            aliases: e
                .get("aliases")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|a| a.as_str().map(str::to_string))
                .collect(),
            package: norm_name(&eco, e.get("package").and_then(Value::as_str).unwrap_or("")),
            ecosystem: eco,
            ranges,
            severity: e.get("severity").and_then(Value::as_str).map(str::to_string),
            source: src.to_string(),
        });
    }
    Ok(Index {
        entries,
        sources: sources
            .into_iter()
            .filter(|s| s.get("license").and_then(Value::as_str).is_some_and(|l| ALLOWED_SOURCE_LICENSES.contains(&l)))
            .collect(),
        generated_at: v.get("generatedAt").cloned().unwrap_or(Value::Null),
        ignored,
    })
}

/// 한 패키지에 대한 결과 행들.
pub fn findings_for(idx: &Index, p: &Package) -> Vec<Value> {
    let Some(ver) = p.version.as_deref() else {
        return vec![json!({
            "code": "UNPINNED_DEPENDENCY",
            "severity": "caution",
            "ecosystem": p.ecosystem,
            "package": p.name,
            "spec": p.spec,
            "file": p.file,
            "message": MSG_UNPINNED,
        })];
    };
    let name = norm_name(p.ecosystem, &p.name);
    let mut out = Vec::new();
    for e in idx.entries.iter().filter(|e| e.ecosystem == p.ecosystem && e.package == name) {
        let scheme = scheme_for(p.ecosystem);
        let hit = e.ranges.iter().any(|(i, f)| in_range_with(scheme, ver, i.as_deref(), f.as_deref()));
        if !hit {
            continue;
        }
        let fixed: Vec<&str> = e.ranges.iter().filter_map(|r| r.1.as_deref()).collect();
        let (sev, flags, msg) = match e.severity.as_deref() {
            None | Some("") => ("caution", vec!["SEVERITY_UNSPECIFIED"], Some(MSG_SEVERITY_UNSPECIFIED)),
            Some("CRITICAL") => ("danger", vec![], None),
            Some(_) => ("caution", vec![], None),
        };
        out.push(json!({
            "code": "VULNERABLE_DEPENDENCY",
            "severity": sev,
            "flags": flags,
            "ecosystem": p.ecosystem,
            "package": p.name,
            "version": ver,
            "file": p.file,
            "id": e.id,
            "aliases": e.aliases,
            "osvSeverity": e.severity,
            "fixed": fixed,
            "source": e.source,
            "message": msg,
        }));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn default_index_loads_and_matches() {
        let idx = load(DEFAULT_INDEX).unwrap();
        assert!(idx.entries.len() >= 5);
        let p = Package { ecosystem: "npm", name: "lodash".into(), version: Some("4.17.20".into()), spec: None, file: "f".into() };
        let f = findings_for(&idx, &p);
        assert!(f.iter().any(|x| x["id"] == "GHSA-35jh-r3h4-6jhm"));
        let ok = Package { version: Some("4.17.21".into()), ..p };
        assert!(findings_for(&idx, &ok).is_empty());
        let py = Package { ecosystem: "PyPI", name: "requests".into(), version: Some("2.30.0".into()), spec: None, file: "f".into() };
        let f = findings_for(&idx, &py);
        assert_eq!(f[0]["flags"][0], "SEVERITY_UNSPECIFIED");
    }

    #[test]
    fn disallowed_source_ignored() {
        let t = r#"{"schema":1,"sources":[{"name":"ok","license":"CC0-1.0"},{"name":"bad","license":"Commercial-NC"}],
          "entries":[{"id":"A","ecosystem":"npm","package":"x","ranges":[{"introduced":"0"}],"severity":"HIGH","source":"bad"},
                     {"id":"B","ecosystem":"npm","package":"x","ranges":[{"introduced":"0","fixed":"2.0.0"}],"severity":"HIGH","source":"ok"}]}"#;
        let idx = load(t).unwrap();
        assert_eq!(idx.entries.len(), 1);
        assert_eq!(idx.ignored, 1);
    }

    fn idx(entries: &str) -> Index {
        load(&format!(r#"{{"schema":1,"sources":[{{"name":"ok","license":"CC0-1.0"}}],"entries":[{entries}]}}"#)).unwrap()
    }

    fn pkg(eco: &'static str, name: &str, ver: &str) -> Package {
        Package { ecosystem: eco, name: name.into(), version: Some(ver.into()), spec: None, file: "f".into() }
    }

    #[test]
    fn pypi_name_normalization_collapses_runs() {
        assert_eq!(pypi_normalize("Foo__Bar"), "foo-bar");
        assert_eq!(pypi_normalize("foo.-_bar"), "foo-bar");
        assert_eq!(pypi_normalize("zope.interface"), "zope-interface");
        assert_eq!(pypi_normalize("PyYAML"), "pyyaml");
        assert_eq!(norm_name("npm", "Foo__Bar"), "Foo__Bar");
        // 인덱스 쪽 이름과 설치 쪽 이름이 서로 다른 구분자 조합이어도 맞는다.
        let i = idx(r#"{"id":"P1","ecosystem":"PyPI","package":"Foo._Bar","ranges":[{"introduced":"0","fixed":"2.0"}],"severity":"HIGH","source":"ok"}"#);
        assert_eq!(i.entries[0].package, "foo-bar");
        assert_eq!(findings_for(&i, &pkg("PyPI", "foo__bar", "1.0")).len(), 1);
        assert_eq!(findings_for(&i, &pkg("PyPI", "FOO-.-BAR", "1.0")).len(), 1);
        assert!(findings_for(&i, &pkg("PyPI", "foobar", "1.0")).is_empty());
    }

    #[test]
    fn ecosystem_specific_version_rules() {
        // PyPI epoch: 1!0.5는 2.0보다 뒤라서 [0, 2.0) 범위 밖.
        let i = idx(r#"{"id":"P2","ecosystem":"PyPI","package":"x","ranges":[{"introduced":"0","fixed":"2.0"}],"severity":"HIGH","source":"ok"}"#);
        assert!(findings_for(&i, &pkg("PyPI", "x", "1!0.5")).is_empty());
        assert_eq!(findings_for(&i, &pkg("PyPI", "x", "2.0rc1")).len(), 1);
        assert!(findings_for(&i, &pkg("PyPI", "x", "2.0.post1")).is_empty());
        // npm: alpha10 < alpha2 (사전순).
        let n = idx(r#"{"id":"N1","ecosystem":"npm","package":"y","ranges":[{"introduced":"0","fixed":"1.0.0-alpha2"}],"severity":"CRITICAL","source":"ok"}"#);
        let f = findings_for(&n, &pkg("npm", "y", "1.0.0-alpha10"));
        assert_eq!(f.len(), 1);
        assert_eq!(f[0]["severity"], "danger");
    }

    #[test]
    fn shipped_index_validates() {
        let v: Value = serde_json::from_str(DEFAULT_INDEX).unwrap();
        assert_eq!(validate(&v), Ok(()));
        assert_eq!(load(DEFAULT_INDEX).unwrap().ignored, 0);
    }

    #[test]
    fn strict_structure_rejected() {
        let src = r#"[{"name":"ok","license":"CC0-1.0"}]"#;
        let e = r#"{"id":"A","ecosystem":"npm","package":"x","ranges":[{"introduced":"0","fixed":"1.0.0"}],"severity":"HIGH","source":"ok"}"#;
        let doc = |sources: &str, entries: &str| format!(r#"{{"schema":1,"sources":{sources},"entries":{entries}}}"#);
        assert!(load(&doc(src, &format!("[{e}]"))).is_ok());
        // 소스 없는 항목은 이전처럼 무시(구조 오류 아님), 빈 배열도 허용
        assert_eq!(load(&doc(src, r#"[{"id":"B","ecosystem":"npm","package":"x","ranges":[{"introduced":"0"}]}]"#)).unwrap().ignored, 1);
        assert!(load(&doc("[]", "[]")).is_ok());
        // 10 > 9는 글자 순서가 아니라 생태계 버전 규칙으로 견준다
        assert!(load(&doc(src, &format!("[{}]", e.replace(r#""introduced":"0","fixed":"1.0.0""#, r#""introduced":"1.9.0","fixed":"1.10.0""#)))).is_ok());
        let bad_docs = [
            "[]".to_string(),
            r#"{"schema":2,"sources":[],"entries":[]}"#.to_string(),
            r#"{"schema":1,"entries":[]}"#.to_string(),
            r#"{"schema":1,"sources":[]}"#.to_string(),
            doc("{}", "[]"),
            doc(r#"["CC0-1.0"]"#, "[]"),
            doc(r#"[{"name":"ok"}]"#, "[]"),
            doc(r#"[{"name":"","license":"CC0-1.0"}]"#, "[]"),
            doc(src, "{}"),
            doc(src, r#"["A"]"#),
            doc(src, &format!("[{}]", e.replace(r#""id":"A""#, r#""id":"""#))),
            doc(src, &format!("[{}]", e.replace(r#""package":"x""#, r#""package":7"#))),
            doc(src, &format!("[{}]", e.replace(r#""ecosystem":"npm","#, ""))),
            doc(src, &format!("[{}]", e.replace(r#""source":"ok""#, r#""source":1"#))),
            doc(src, &format!("[{}]", e.replace(r#""severity":"HIGH""#, r#""severity":9"#))),
            doc(src, &format!("[{}]", e.replace(r#""severity""#, r#""aliases":"CVE-1","severity""#))),
            doc(src, &format!("[{}]", e.replace(r#""severity""#, r#""aliases":[1],"severity""#))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, "[]"))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, r#"{"introduced":"0"}"#))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, r#"["0"]"#))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, "[{}]"))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, r#"[{"introduced":"","fixed":""}]"#))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, r#"[{"introduced":0}]"#))),
            doc(src, &format!("[{}]", e.replace(r#""fixed":"1.0.0""#, r#""fixed":" ""#))),
            doc(src, &format!("[{}]", e.replace(r#""introduced":"0""#, r#""introduced":"""#))),
            doc(src, &format!("[{}]", e.replace(r#""introduced":"0""#, r#""introduced":"1.0.1""#))),
            doc(src, &format!("[{}]", e.replace("npm", "PyPI").replace(r#""introduced":"0""#, r#""introduced":"1!0.5""#))),
            doc(src, &format!("[{}]", e.replace(r#"[{"introduced":"0","fixed":"1.0.0"}]"#, r#"[{"introduced":"0","last_affected":"1.0"}]"#))),
            doc(src, &format!("[{}]", e.replace(r#","ranges":[{"introduced":"0","fixed":"1.0.0"}]"#, ""))),
        ];
        for d in bad_docs {
            assert_eq!(load(&d).err().as_deref(), Some("OSV_INDEX_INVALID"), "{d}");
        }
    }

    #[test]
    fn unpinned_reports_caution() {
        let i = idx("");
        let p = Package { ecosystem: "PyPI", name: "x".into(), version: None, spec: Some(">=1".into()), file: "f".into() };
        let f = findings_for(&i, &p);
        assert_eq!(f[0]["code"], "UNPINNED_DEPENDENCY");
    }
}
