//! SYNK Shield 앱·프로젝트 취약점 엔진: 비밀키 스캔, Lockfile 파서, 오프라인 OSV 인덱스 매칭.
//! 패키지 목록과 파일 내용은 밖으로 0바이트 보낸다(Zero-Cloud).
pub mod fsutil;
pub mod lockfiles;
pub mod osv;
pub mod secrets_scan;
pub mod version;

use serde_json::{json, Value};
use shield_core::util::err;
use std::path::{Path, PathBuf};

/// 첫 파일 접근 전에 경로를 검사한다(파일 시스템은 조상 성분의 메타데이터만 본다).
/// - 문자: UNC·장치 경로(`\\.\`, `\\?\UNC\`)·상대 경로·`..`·예약 장치명·ADS 표기 → `UNSAFE_PATH`
/// - 매핑 네트워크 드라이브, 조상 폴더 중 링크·정션 → `UNSAFE_PATH`, 조상이 없으면 `FILE_MISSING_OR_REMOVED`
/// - `include_self`가 참이면 마지막 성분(대상 자체)의 링크·정션도 막는다. 거짓이면 대상 자체 링크는 걸음이 「건너뜀」으로 기록한다.
#[cfg(windows)]
fn guard_path(raw: &str, include_self: bool) -> Result<PathBuf, &'static str> {
    use shield_core::pathsafe;
    let p = pathsafe::lexical_check(raw)?;
    let target = match p.parent() {
        Some(parent) if !include_self => parent.to_path_buf(),
        _ => p.clone(), // 드라이브 루트는 부모가 없다(원격 드라이브 판정은 check_root가 한다).
    };
    pathsafe::check_root(&target.to_string_lossy())?;
    Ok(p)
}

#[cfg(not(windows))]
fn guard_path(raw: &str, _include_self: bool) -> Result<PathBuf, &'static str> {
    if raw.contains('\0') {
        return Err("UNSAFE_PATH");
    }
    Ok(PathBuf::from(raw))
}

/// 요청의 `path`를 검사해 돌려준다. 실패하면 그대로 응답할 오류 JSON.
fn checked_root(req: &Value) -> Result<PathBuf, Value> {
    let raw = req.get("path").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or_else(|| err("INVALID_ARGUMENT"))?;
    let p = guard_path(raw, false).map_err(err)?;
    if !present(&p) {
        return Err(err("FILE_MISSING_OR_REMOVED"));
    }
    Ok(p)
}

/// 인덱스 파일도 읽기 전에 같은 경로 검사를 한다(대상 자체 링크까지 막는다).
/// 경로가 위험하면 `OSV_INDEX_UNAVAILABLE`에 `detail: UNSAFE_PATH`를 붙인다.
fn load_index(req: &Value) -> Result<osv::Index, Value> {
    match req.get("index").and_then(Value::as_str) {
        Some(p) if !p.is_empty() => {
            let safe = guard_path(p, true).map_err(|e| {
                let mut v = err("OSV_INDEX_UNAVAILABLE");
                if e == "UNSAFE_PATH" {
                    v["detail"] = json!("UNSAFE_PATH");
                }
                v
            })?;
            if fsutil::cloud_only(&safe) {
                return Err(err("OSV_INDEX_UNAVAILABLE"));
            }
            let t = std::fs::read_to_string(&safe).map_err(|_| err("OSV_INDEX_UNAVAILABLE"))?;
            osv::load(&t).map_err(|e| err(&e))
        }
        _ => osv::load(osv::DEFAULT_INDEX).map_err(|e| err(&e)),
    }
}

/// lockfile 찾기 걸음 결과.
#[derive(Default, Debug)]
struct Walk {
    /// 범위 기준 표시 경로(`/`로 이음).
    files: Vec<String>,
    links_skipped: usize,
    /// (표시 경로, 코드, 종류). 종류 `walk`는 비밀키 걸음과 겹치는 폴더·항목 오류, `scope`는 깊이 한도.
    errors: Vec<(String, &'static str, &'static str)>,
}

const MAX_LOCKFILE_DEPTH: usize = 12;

/// 폴더에서 lockfile을 찾는다(node_modules 등 건너뜀, 링크·정션 따라가지 않음). 검사 범위 폴더를 돌려준다.
fn find_lockfiles(root: &Path, w: &mut Walk) -> PathBuf {
    let meta = match std::fs::symlink_metadata(root) {
        Ok(m) => m,
        Err(_) => {
            w.errors.push((".".into(), "ACCESS_UNAVAILABLE", "walk"));
            return root.to_path_buf();
        }
    };
    // 입력 경로 자체가 링크·정션이면 기록하고 멈춘다.
    if fsutil::is_link(&meta.file_type()) {
        w.links_skipped += 1;
        return root.to_path_buf();
    }
    if meta.is_file() {
        let name = root.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        if lockfiles::is_lockfile(&name) {
            w.files.push(name);
        }
        return match root.parent() {
            Some(p) if !p.as_os_str().is_empty() => p.to_path_buf(),
            _ => PathBuf::from("."),
        };
    }
    if !meta.is_dir() {
        w.errors.push((".".into(), "ACCESS_UNAVAILABLE", "walk"));
        return root.to_path_buf();
    }
    let mut stack = vec![(root.to_path_buf(), String::new(), 0usize)];
    while let Some((dir, rel, depth)) = stack.pop() {
        let shown = if rel.is_empty() { ".".to_string() } else { rel.clone() };
        if fsutil::cloud_only(&dir) {
            w.errors.push((shown, "ONEDRIVE_PLACEHOLDER", "walk"));
            continue;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else {
            w.errors.push((shown, "DIR_UNREADABLE", "walk"));
            continue;
        };
        let mut ents = Vec::new();
        for e in rd {
            match e {
                Ok(e) => ents.push(e),
                Err(_) => w.errors.push((shown.clone(), "ENTRY_UNREADABLE", "walk")),
            }
        }
        ents.sort_by_key(|e| e.file_name());
        for e in ents {
            let name = e.file_name().to_string_lossy().into_owned();
            let disp = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            let Ok(ft) = e.file_type() else {
                w.errors.push((disp, "TYPE_UNREADABLE", "walk"));
                continue;
            };
            if fsutil::is_link(&ft) {
                w.links_skipped += 1;
                continue;
            }
            if ft.is_dir() {
                if secrets_scan::SKIP_DIRS.contains(&name.as_str()) {
                    continue;
                }
                if depth < MAX_LOCKFILE_DEPTH {
                    stack.push((e.path(), disp, depth + 1));
                } else {
                    w.errors.push((disp, "DEPTH_LIMIT", "scope"));
                }
            } else if lockfiles::is_lockfile(&name) {
                w.files.push(disp);
            }
        }
    }
    w.files.sort();
    root.to_path_buf()
}

pub fn lockfile_report(root: &Path, idx: &osv::Index) -> Value {
    let mut walk = Walk::default();
    let scope = find_lockfiles(root, &mut walk);
    let mut parsed = lockfiles::Parsed::default();
    // go.work를 먼저 읽는다. go.work가 실제로 `use`해 처리한 go.mod만 따로 다시 읽지 않는다(visited).
    let is_work = |d: &String| d == "go.work" || d.ends_with("/go.work");
    for disp in walk.files.iter().filter(|d| is_work(d)) {
        lockfiles::parse_file(&scope, disp, &mut parsed);
    }
    for disp in walk.files.iter().filter(|d| !is_work(d)) {
        lockfiles::parse_file(&scope, disp, &mut parsed);
    }
    parsed.errors.sort();
    parsed.errors.dedup();
    let mut findings: Vec<Value> = Vec::new();
    for p in &parsed.packages {
        findings.extend(osv::findings_for(idx, p));
    }
    for f in &parsed.go_indirect_check {
        findings.push(json!({
            "code": "GO_INDIRECT_CHECK",
            "severity": "info",
            "file": f,
            "message": "간접 의존성까지 확인하려면 프로젝트 폴더에서 go list -m all 결과를 함께 살펴봐 주세요.",
        }));
    }
    let errors: Vec<Value> = walk
        .errors
        .iter()
        .map(|(f, c, k)| json!({"file": f, "code": c, "kind": k}))
        .chain(parsed.errors.iter().map(|(f, c)| json!({"file": f, "code": c, "kind": "parse"})))
        .collect();
    let unverified = errors.len() + walk.links_skipped;
    json!({
        "ok": true,
        "lockfiles": walk.files,
        "packages": parsed.packages.len(),
        "findings": findings,
        "errors": errors,
        "linksSkipped": walk.links_skipped,
        "unverified": unverified,
        "complete": unverified == 0,
        "index": { "generatedAt": idx.generated_at, "sources": idx.sources, "ignoredEntries": idx.ignored },
    })
}

pub fn secrets_report(root: &Path, req: &Value) -> Value {
    let max_files = req.get("maxFiles").and_then(Value::as_u64).unwrap_or(5000) as usize;
    let max_bytes = req.get("maxBytes").and_then(Value::as_u64).unwrap_or(secrets_scan::MAX_FILE_BYTES).min(secrets_scan::MAX_FILE_BYTES);
    let (rows, st) = secrets_scan::scan_path(root, max_files, max_bytes);
    json!({
        "ok": true,
        "findings": rows,
        "stats": {
            "files": st.files, "binary": st.binary, "tooLarge": st.too_large,
            "unreadable": st.unreadable, "linksSkipped": st.links_skipped, "cloudOnly": st.cloud_only, "opened": st.opened, "truncated": st.truncated,
        },
        "unverified": st.unverified(),
        "complete": st.complete(),
    })
}

/// 합산 미확인 수: 비밀키 쪽 전부 + 의존성 쪽 중 비밀키 걸음과 겹치지 않는 것(파싱 오류·깊이 한도 등).
fn combined_unverified(s: &Value, l: &Value) -> usize {
    let su = s["unverified"].as_u64().unwrap_or(0) as usize;
    let lu = l["errors"].as_array().map_or(0, |a| a.iter().filter(|e| e["kind"] != "walk").count());
    su + lu
}

/// scan-vuln 요약. 비밀키·의존성 두 단계가 모두 `complete`여야 전체 완료다
/// (한쪽 미확인이 합산 수에서 빠지는 경우도 미완료로 본다).
fn summarize(s: &Value, l: &Value) -> Value {
    let unverified = combined_unverified(s, l);
    let danger = s["findings"].as_array().map_or(0, Vec::len)
        + l["findings"].as_array().map_or(0, |a| a.iter().filter(|f| f["severity"] == "danger").count());
    let caution = l["findings"].as_array().map_or(0, |a| a.iter().filter(|f| f["severity"] == "caution").count());
    let complete = unverified == 0 && s["complete"] == true && l["complete"] == true;
    json!({ "danger": danger, "caution": caution, "unverified": unverified, "complete": complete,
            "status": if complete { "complete" } else { "incomplete" } })
}

/// 경로가 있는지(링크 자체도 있음으로 본다 — 끊긴 링크도 보고서에서 "건너뜀"으로 드러난다).
fn present(p: &Path) -> bool {
    std::fs::symlink_metadata(p).is_ok()
}

pub fn dispatch(op: &str, req: &Value) -> Option<Value> {
    // 경로 검사(문자·조상 정션)를 마친 뒤에야 인덱스·대상 파일을 연다.
    let r = match op {
        "vuln-secrets" => match checked_root(req) {
            Ok(p) => secrets_report(&p, req),
            Err(e) => e,
        },
        "vuln-lockfiles" => match checked_root(req).and_then(|p| Ok((p, load_index(req)?))) {
            Ok((p, idx)) => lockfile_report(&p, &idx),
            Err(e) => e,
        },
        "scan-vuln" => match checked_root(req).and_then(|p| Ok((p, load_index(req)?))) {
            Ok((p, idx)) => {
                let s = secrets_report(&p, req);
                let l = lockfile_report(&p, &idx);
                let summary = summarize(&s, &l);
                json!({ "ok": true, "secrets": s, "dependencies": l, "summary": summary })
            }
            Err(e) => e,
        },
        _ => return None,
    };
    Some(r)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("synk-vuln-lib-{tag}-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn write(root: &Path, rel: &str, body: &str) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, body).unwrap();
    }

    fn idx() -> osv::Index {
        osv::load(osv::DEFAULT_INDEX).unwrap()
    }

    #[test]
    fn root_go_work_does_not_hide_independent_go_mod() {
        let d = tmpdir("gowork");
        write(&d, "go.work", "go 1.21\nuse ./svc\n");
        write(&d, "svc/go.mod", "module svc\nrequire golang.org/x/text v0.3.7\n");
        // go.work가 use하지 않은 독립 모듈도 따로 읽는다
        write(&d, "tools/go.mod", "module tools\nrequire github.com/a/b v1.0.0\n");
        let r = lockfile_report(&d, &idx());
        assert_eq!(r["packages"], 2, "{r}");
        assert_eq!(r["unverified"], 0, "{r}");
        assert!(r["findings"].as_array().unwrap().iter().any(|f| f["package"] == "golang.org/x/text" && f["file"] == "svc/go.mod"), "{r}");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn parse_errors_and_missing_root_are_unverified() {
        let d = tmpdir("errs");
        write(&d, "package-lock.json", "{ not json");
        write(&d, "requirements.txt", "requests==2.30.0\n");
        let r = lockfile_report(&d, &idx());
        assert!(r["unverified"].as_u64().unwrap() >= 1, "{r}");
        assert_eq!(r["complete"], false);
        // scan-vuln 요약도 미완료로 본다
        let v = dispatch("scan-vuln", &json!({ "path": d.to_string_lossy() })).unwrap();
        assert_eq!(v["summary"]["complete"], false, "{v}");
        assert_eq!(v["summary"]["status"], "incomplete");
        let _ = std::fs::remove_dir_all(&d);
        let gone = dispatch("vuln-lockfiles", &json!({ "path": d.to_string_lossy() })).unwrap();
        assert_eq!(gone["error"], "FILE_MISSING_OR_REMOVED");
    }

    #[test]
    fn summary_complete_needs_both_stages() {
        let s_ok = json!({ "findings": [], "unverified": 0, "complete": true });
        let l_ok = json!({ "findings": [], "errors": [], "unverified": 0, "complete": true });
        assert_eq!(summarize(&s_ok, &l_ok)["complete"], true);
        // 의존성 쪽 걸음 오류(kind walk)는 합산 수에서 빠지지만 complete는 거짓이어야 한다.
        let l_walk = json!({ "findings": [], "errors": [{"file": ".", "code": "DIR_UNREADABLE", "kind": "walk"}], "unverified": 1, "complete": false });
        let r = summarize(&s_ok, &l_walk);
        assert_eq!(r["unverified"], 0);
        assert_eq!(r["complete"], false);
        assert_eq!(r["status"], "incomplete");
        let s_bad = json!({ "findings": [], "unverified": 0, "complete": false });
        assert_eq!(summarize(&s_bad, &l_ok)["complete"], false);
    }

    #[cfg(windows)]
    #[test]
    fn unsafe_paths_rejected_before_access() {
        for op in ["vuln-secrets", "vuln-lockfiles", "scan-vuln"] {
            for bad in ["\\\\server\\share\\proj", "//server/share/proj", "\\\\?\\UNC\\server\\share", "\\\\.\\PhysicalDrive0", "C:\\Users\\..\\x", "relative\\proj", "C:\\x\\CON"] {
                let r = dispatch(op, &json!({ "path": bad })).unwrap();
                assert_eq!(r["error"], "UNSAFE_PATH", "{op} {bad}: {r}");
            }
        }
        // 인덱스 경로도 읽기 전에 막는다.
        let d = tmpdir("idxpath");
        for bad in ["\\\\server\\share\\osv.json", "\\\\.\\C:\\osv.json", "osv.json"] {
            let r = dispatch("vuln-lockfiles", &json!({ "path": d.to_string_lossy(), "index": bad })).unwrap();
            assert_eq!(r["error"], "OSV_INDEX_UNAVAILABLE", "{bad}: {r}");
            assert_eq!(r["detail"], "UNSAFE_PATH", "{bad}: {r}");
        }
        let r = dispatch("vuln-lockfiles", &json!({ "path": d.to_string_lossy(), "index": d.join("none.json").to_string_lossy() })).unwrap();
        assert_eq!(r["error"], "OSV_INDEX_UNAVAILABLE", "{r}");
        let _ = std::fs::remove_dir_all(&d);
    }

    /// 폴더 링크 생성(자식 프로세스 금지 규칙 때문에 mklink 대신 심볼릭 링크를 쓴다. 정션과 같은 링크 판정 경로를 탄다).
    /// 개발자 모드·권한이 없어 실패하면 None.
    #[cfg(windows)]
    fn dir_link(link: &Path, target: &Path) -> Option<()> {
        std::os::windows::fs::symlink_dir(target, link).ok()
    }

    #[cfg(windows)]
    #[test]
    fn ancestor_junction_rejected() {
        let d = tmpdir("junc");
        let real = d.join("real");
        write(&real, "proj/requirements.txt", "requests==2.30.0\n");
        write(&real, "osv.json", osv::DEFAULT_INDEX);
        let link = d.join("link");
        if dir_link(&link, &real).is_none() {
            eprintln!("폴더 링크 생성 실패(권한): 조상 링크 시험 건너뜀");
            let _ = std::fs::remove_dir_all(&d);
            return;
        }
        let via = link.join("proj");
        let r = dispatch("scan-vuln", &json!({ "path": via.to_string_lossy() })).unwrap();
        assert_eq!(r["error"], "UNSAFE_PATH", "{r}");
        let r = dispatch("vuln-lockfiles", &json!({ "path": real.join("proj").to_string_lossy(), "index": link.join("osv.json").to_string_lossy() })).unwrap();
        assert_eq!(r["error"], "OSV_INDEX_UNAVAILABLE", "{r}");
        assert_eq!(r["detail"], "UNSAFE_PATH", "{r}");
        // 대상 자체가 정션이면 막지 않고 걸음이 「건너뜀」으로 남긴다(미완료).
        let r = dispatch("vuln-lockfiles", &json!({ "path": link.to_string_lossy() })).unwrap();
        assert_eq!(r["ok"], true, "{r}");
        assert_eq!(r["linksSkipped"], 1, "{r}");
        assert_eq!(r["complete"], false, "{r}");
        // 실제 경로는 그대로 검사한다.
        let r = dispatch("vuln-lockfiles", &json!({ "path": real.join("proj").to_string_lossy(), "index": real.join("osv.json").to_string_lossy() })).unwrap();
        assert_eq!(r["ok"], true, "{r}");
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&d);
    }
}
