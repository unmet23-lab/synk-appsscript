//! SYNK Shield AI 도구(MCP) 방어: 설정 정적 감사(서버 실행 0회), stdio 전용 래퍼,
//! 항목·전체 RFC 8785 핀닝, 숨은 제어 문자·인젝션 탐지, 보류 중 호출 차단, 서버별 DLP, LockFileEx 장부.
pub mod audit;
pub mod inject;
pub mod key;
pub mod ledger;
pub mod pins;
pub mod proxy;
pub mod servers;
pub mod wrap;

pub use wrap::wrap_stdio;

use ledger::Ledger;
use serde_json::{json, Value};
use shield_core::util::err;
use std::path::{Path, PathBuf};

fn s<'a>(req: &'a Value, k: &str) -> &'a str {
    req.get(k).and_then(Value::as_str).unwrap_or("")
}

fn result(r: Result<Value, String>) -> Value {
    r.unwrap_or_else(|e| err(&e))
}

/// 설정 파일을 열기 전에 경로를 본다: UNC · 네트워크 드라이브 · 장치 · 링크 경로와 클라우드 자리표시는 열지 않는다.
/// 부르는 쪽이 준 경로(`configs[].path`)는 링크까지, 홈 아래 알려진 위치는 UNC · 장치 경로만 막는다
/// (설정 파일을 링크로 관리하는 사용자가 있다).
fn config_path_check(p: &Path, explicit: bool) -> Result<(), &'static str> {
    use shield_core::pathsafe;
    let s = p.to_string_lossy();
    let path = match pathsafe::check_root(&s) {
        Ok(path) => path,
        Err("FILE_MISSING_OR_REMOVED") => return Err("NOT_FOUND"),
        Err("UNSAFE_PATH") if !explicit && ledger::local_drive_path(p) => return Ok(()),
        Err(e) => return Err(e),
    };
    match pathsafe::entry_info(&path) {
        Some(i) if pathsafe::is_placeholder(i.attrs) => Err("ONEDRIVE_PLACEHOLDER"),
        Some(_) => Ok(()),
        None => Err("NOT_FOUND"),
    }
}

pub fn mcp_audit(req: &Value) -> Value {
    let mut targets: Vec<(String, PathBuf)> = Vec::new();
    let explicit = req.get("configs").is_some();
    if let Some(list) = req.get("configs").and_then(Value::as_array) {
        for c in list {
            let (h, p) = (s(c, "hostId"), s(c, "path"));
            if !h.is_empty() && !p.is_empty() {
                targets.push((h.into(), PathBuf::from(p)));
            }
        }
    }
    // home이 없으면 configs 지정 여부와 상관없이 USERPROFILE을 쓴다(민감 경로 판정 기준).
    let home = req.get("home").and_then(Value::as_str).filter(|h| !h.is_empty()).map(str::to_string).or_else(|| std::env::var("USERPROFILE").ok());
    if let Some(h) = &home {
        if req.get("configs").is_none() {
            for (id, p) in servers::known_configs(std::path::Path::new(h)) {
                targets.push((id.into(), p));
            }
        }
    }
    let excl = audit::Exclusion::new(req.get("excludeHashes").and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default());
    let mut hosts = Vec::new();
    let mut rows = Vec::new();
    for (id, p) in &targets {
        match config_path_check(p, explicit).map_err(str::to_string).and_then(|()| servers::parse_file(id, p)) {
            Ok(list) => {
                hosts.push(json!({"hostId": id, "path": p.to_string_lossy(), "found": true, "servers": list.len()}));
                rows.extend(list.iter().map(|sv| audit::audit_server(sv, home.as_deref(), &excl)));
            }
            Err(e) if e == "NOT_FOUND" => hosts.push(json!({"hostId": id, "path": p.to_string_lossy(), "found": false, "error": Value::Null})),
            // 파일은 있는데 읽거나 해석하지 못했다(PARSE_FAILED · SIZE_LIMIT · ACCESS_UNAVAILABLE): "설정 없음 · 위험 0"으로
            // 묻지 않고 확인하지 못한 설정으로 닫힌 실패 집계한다.
            Err(e) => hosts.push(json!({
                "hostId": id, "path": p.to_string_lossy(), "found": true, "error": e, "complete": false,
                "finding": {"code": "MCP_CONFIG_UNREADABLE", "severity": "caution", "detail": "AI 도구 설정 파일을 읽지 못해 안전한지 확인하지 못했습니다."},
            })),
        }
    }
    let count = |sev: &str| rows.iter().map(|r| r["findings"].as_array().map_or(0, |a| a.iter().filter(|f| f["severity"] == sev).count())).sum::<usize>();
    let failed = hosts.iter().filter(|h| h["complete"] == false).count();
    let (danger, caution) = (count("danger"), count("caution") + failed);
    json!({ "ok": true, "hosts": hosts, "servers": rows, "summary": {"danger": danger, "caution": caution, "failed": failed, "complete": failed == 0}, "processesStarted": 0 })
}

fn pins_list(l: &Ledger) -> Value {
    let st = l.read();
    let servers: Vec<Value> = st
        .pins
        .as_object()
        .map(|o| {
            o.iter()
                .map(|(k, e)| {
                    let cats: serde_json::Map<String, Value> = e["categories"]
                        .as_object()
                        .map(|c| c.iter().map(|(n, v)| (n.clone(), json!({"count": v["items"].as_object().map_or(0, |i| i.len()), "listSha256": v["listSha256"]}))).collect())
                        .unwrap_or_default();
                    json!({"serverKey": k, "host": e["host"], "server": e["server"], "categories": cats, "updatedAt": e["updatedAt"], "dlp": st.policy.get(k).cloned().unwrap_or(json!("alert"))})
                })
                .collect()
        })
        .unwrap_or_default();
    json!({"ok": true, "tampered": st.tampered, "stateError": st.error, "servers": servers})
}

fn pending_list(l: &Ledger) -> Value {
    let st = l.read();
    let mut list: Vec<Value> = st
        .pending
        .as_object()
        .map(|o| {
            o.values()
                .map(|p| {
                    json!({"pendingId": p["pendingId"], "serverKey": p["serverKey"], "host": p["host"], "server": p["server"], "category": p["category"],
                           "reason": p["reason"], "status": p["status"], "diff": p["diff"], "createdAt": p["createdAt"], "baseListSha256": p["baseListSha256"]})
                })
                .collect()
        })
        .unwrap_or_default();
    list.sort_by_key(|p| p["createdAt"].as_u64().unwrap_or(0));
    json!({"ok": true, "tampered": st.tampered, "stateError": st.error, "pending": list})
}

/// 응답 값(단일 또는 배치)에서 오류 항목만 펼친다.
#[cfg(any(test, feature = "test-hooks"))]
fn error_items(vals: &[&Value]) -> Vec<Value> {
    let mut out = Vec::new();
    for v in vals {
        match v {
            Value::Array(a) => out.extend(a.iter().filter_map(|x| x.get("error").cloned())),
            other => out.extend(other.get("error").cloned()),
        }
    }
    out
}

/// 아래 `mcp-proxy-sim`(프로세스 없는 상태 기계 시험 op)과 그 도우미는 시험 빌드에서만 있다. 배포 바이너리에는 들어가지 않는다.
/// 경로를 실제 위치로 푼다: 있는 가장 가까운 상위 폴더를 정규화(8.3 짧은 이름·연결 지점 해석)하고 나머지를 붙인다.
#[cfg(any(test, feature = "test-hooks"))]
fn resolve_path(p: &Path) -> Option<PathBuf> {
    use std::path::Component;
    if p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) {
        return None;
    }
    for anc in p.ancestors() {
        if let Ok(real) = std::fs::canonicalize(anc) {
            let tail = p.strip_prefix(anc).ok()?;
            return Some(real.join(tail));
        }
    }
    None
}

/// 대소문자 무시 경로 비교용 문자열(구분자 통일, 끝 구분자 제거).
#[cfg(any(test, feature = "test-hooks"))]
fn path_key(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

#[cfg(any(test, feature = "test-hooks"))]
fn within(p: &str, root: &str) -> bool {
    p == root || p.starts_with(&format!("{root}\\"))
}

/// `mcp-proxy-sim` 장부 폴더: 명시해야 하고, OS 임시 폴더 아래만 허용하며 실제 사용자 장부
/// (`%LOCALAPPDATA%\SYNK\Shield`)나 그 아래는 거절한다(시험 op로 실제 핀·보류·정책을 바꾸지 못하게).
#[cfg(any(test, feature = "test-hooks"))]
fn sim_state_dir(req: &Value) -> Result<PathBuf, String> {
    let dir = PathBuf::from(req.get("stateDir").and_then(Value::as_str).filter(|d| !d.is_empty()).ok_or_else(|| "INVALID_ARGUMENT".to_string())?);
    ledger::check_state_dir(&dir)?;
    let not_allowed = || "STATE_DIR_NOT_ALLOWED".to_string();
    let real = resolve_path(&dir).map(|p| path_key(&p)).ok_or_else(not_allowed)?;
    let mut prod = vec![ledger::default_dir()];
    if let Some(l) = std::env::var_os("LOCALAPPDATA") {
        prod.push(PathBuf::from(l).join("SYNK").join("Shield"));
    }
    for root in prod {
        let resolved = resolve_path(&root).map(|p| path_key(&p));
        if within(&path_key(&dir), &path_key(&root)) || resolved.is_some_and(|r| within(&real, &r)) {
            return Err(not_allowed());
        }
    }
    let temp = resolve_path(&std::env::temp_dir()).map(|p| path_key(&p)).ok_or_else(not_allowed)?;
    // 임시 폴더 자체가 아니라 그 아래 폴더만.
    if real == temp || !within(&real, &temp) {
        return Err(not_allowed());
    }
    Ok(dir)
}

#[cfg(any(test, feature = "test-hooks"))]
fn proxy_sim(req: &Value) -> Value {
    let (host, server) = (s(req, "host"), s(req, "server"));
    let cmd: Vec<String> = match req.get("command") {
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect(),
        Some(Value::String(c)) => c.split_whitespace().map(str::to_string).collect(),
        _ => Vec::new(),
    };
    if host.is_empty() || server.is_empty() || cmd.is_empty() {
        return err("INVALID_ARGUMENT");
    }
    let ledger = match sim_state_dir(req) {
        Ok(d) => Ledger::new(Some(d)),
        Err(e) => return err(&e),
    };
    let mut p = proxy::Proxy::new(host, server, &cmd[0], &cmd[1..], ledger);
    let mut results = Vec::new();
    for (i, m) in req.get("messages").and_then(Value::as_array).into_iter().flatten().enumerate() {
        let dir = s(m, "dir");
        let msg = m.get("msg").cloned().unwrap_or(Value::Null);
        let before = p.deferred_len();
        let outs = if dir == "server" { p.on_server(msg) } else { p.on_client(msg) };
        let to_server: Vec<&Value> = outs.iter().filter_map(|o| if let proxy::Out::ToServer(v) = o { Some(v) } else { None }).collect();
        let to_client: Vec<&Value> = outs.iter().filter_map(|o| if let proxy::Out::ToClient(v) = o { Some(v) } else { None }).collect();
        // 상대편으로 보낸 것 가운데 방패가 만든 오류(data.code가 MCP_로 시작)도 따로 센다.
        let shield_made = |e: &Value| e.pointer("/data/code").and_then(Value::as_str).is_some_and(|c| c.starts_with("MCP_"));
        let back: Vec<Value> = error_items(if dir == "server" { &to_server[..] } else { &[] }).into_iter().filter(|e| shield_made(e)).collect();
        let replaced = to_client.is_empty() && !to_server.is_empty() && dir != "server" && to_server.iter().all(|v| error_items(&[*v]).iter().any(shield_made));
        let mut errors = error_items(&to_client);
        if replaced {
            errors.extend(error_items(&to_server));
        }
        errors.extend(back.iter().cloned());
        let first_err = errors.first();
        let action = if dir == "server" {
            if !error_items(&to_client).is_empty() {
                "block"
            } else if to_client.is_empty() && !back.is_empty() {
                "reply" // 서버 요청에 방패가 오류로 답했다.
            } else if to_client.is_empty() && to_server.is_empty() {
                "drop"
            } else {
                "forward"
            }
        } else if replaced {
            "block" // 클라이언트 응답을 방패 오류로 바꿔 서버에 보냈다.
        } else if to_server.is_empty() && to_client.is_empty() {
            if p.deferred_len() > before { "defer" } else { "drop" }
        } else if to_server.is_empty() {
            "reply"
        } else if errors.is_empty() {
            "forward"
        } else {
            "partial"
        };
        results.push(json!({
            "index": i, "dir": dir, "action": action, "toServer": to_server, "toClient": to_client,
            "errorCode": first_err.and_then(|e| e.get("code")).cloned(),
            "shieldCode": first_err.and_then(|e| e.pointer("/data/code")).cloned(),
            "errors": errors.iter().map(|e| json!({"code": e.get("code"), "shieldCode": e.pointer("/data/code")})).collect::<Vec<_>>(),
        }));
    }
    json!({"ok": true, "serverKey": p.server_key, "isolated": true,"results": results})
}

pub fn dispatch(op: &str, req: &Value) -> Option<Value> {
    // 장부 op: stateDir가 UNC·원격·상대 경로면 장부를 열지 않고 INVALID_ARGUMENT.
    let with = |f: &dyn Fn(&Ledger) -> Value| Ledger::from_req(req).map_or_else(|e| err(&e), |l| f(&l));
    Some(match op {
        "mcp-audit" => mcp_audit(req),
        "mcp-pins-list" => with(&pins_list),
        "mcp-pending-list" => with(&pending_list),
        "mcp-approve" => with(&|l| result(proxy::approve(l, s(req, "pendingId"), s(req, "decision")))),
        "mcp-reset-pins" => with(&|l| result(proxy::ResetScope::from_req(req).and_then(|scope| proxy::reset_pins(l, &scope)))),
        "mcp-policy-set" => with(&|l| result(proxy::set_policy(l, s(req, "serverKey"), s(req, "mode")))),
        "mcp-policy-list" => with(&|l| {
            let st = l.read();
            json!({"ok": true, "tampered": st.tampered, "stateError": st.error, "policies": st.policy})
        }),
        "mcp-events" => with(&|l| result(l.events().map(|ev| json!({"ok": true, "events": ev})))),
        "mcp-server-key" => {
            let args: Vec<String> = req.get("args").and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default();
            json!({"ok": true, "serverKey": key::server_key(s(req, "hostId"), s(req, "serverName"), s(req, "command"), &args)})
        }
        #[cfg(any(test, feature = "test-hooks"))]
        "mcp-proxy-sim" => proxy_sim(req),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn proxy_sim_isolated_and_batch_errors() {
        let sd = crate::ledger::tests::tmpdir().join("mcp");
        let r = dispatch(
            "mcp-proxy-sim",
            &json!({"host": "h", "server": "s", "command": ["npx", "-y", "demo@1"], "stateDir": sd.to_string_lossy(), "messages": [
                {"dir": "client", "msg": [
                    {"jsonrpc": "2.0", "id": 1, "method": "ping"},
                    {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "x"}}
                ]},
                {"dir": "client", "msg": {"jsonrpc": "2.0", "method": "tools/call", "params": {"name": "x"}}}
            ]}),
        )
        .unwrap();
        assert_eq!(r["isolated"], true);
        assert_eq!(r["results"][0]["action"], "partial");
        assert_eq!(r["results"][0]["errorCode"], -32001);
        assert_eq!(r["results"][0]["errors"].as_array().unwrap().len(), 1);
        assert_eq!(r["results"][1]["action"], "drop");
    }

    #[test]
    fn proxy_sim_state_dir_restricted() {
        let sim = |sd: Option<String>| {
            let mut req = json!({"host": "h", "server": "s", "command": ["node", "server.js"], "messages": []});
            if let Some(d) = sd {
                req["stateDir"] = json!(d);
            }
            dispatch("mcp-proxy-sim", &req).unwrap()
        };
        // stateDir 없음 → 거절(기본 사용자 장부로 떨어지지 않는다).
        assert_eq!(sim(None)["error"], "INVALID_ARGUMENT");
        assert_eq!(sim(Some(String::new()))["error"], "INVALID_ARGUMENT");
        // 실제 사용자 장부와 그 아래.
        assert_eq!(sim(Some(ledger::default_dir().to_string_lossy().into()))["error"], "STATE_DIR_NOT_ALLOWED");
        if let Some(l) = std::env::var_os("LOCALAPPDATA") {
            let prod = PathBuf::from(l).join("SYNK").join("Shield");
            assert_eq!(sim(Some(prod.to_string_lossy().into()))["error"], "STATE_DIR_NOT_ALLOWED");
            assert_eq!(sim(Some(prod.join("mcp").join("x").to_string_lossy().into()))["error"], "STATE_DIR_NOT_ALLOWED");
            assert_eq!(sim(Some(prod.join("MCP").to_string_lossy().to_uppercase()))["error"], "STATE_DIR_NOT_ALLOWED");
        }
        // 임시 폴더 밖 · 임시 폴더 자체 · 상위 이동 · UNC.
        assert_eq!(sim(Some("C:\\Windows\\synk-sim".into()))["error"], "STATE_DIR_NOT_ALLOWED");
        assert_eq!(sim(Some(std::env::temp_dir().to_string_lossy().into()))["error"], "STATE_DIR_NOT_ALLOWED");
        let up = std::env::temp_dir().join("..").join("synk-sim");
        assert_eq!(sim(Some(up.to_string_lossy().into()))["error"], "INVALID_ARGUMENT");
        assert_eq!(sim(Some("\\\\server\\share\\mcp".into()))["error"], "INVALID_ARGUMENT");
        // selftest처럼 임시 폴더 아래 아직 없는 하위 폴더는 허용.
        let ok = std::env::temp_dir().join(format!("synk-shield-selftest-{}", shield_core::util::random_hex(6))).join("mcp");
        assert_eq!(sim(Some(ok.to_string_lossy().into()))["ok"], true);
        let _ = std::fs::remove_dir_all(ok.parent().unwrap());
    }

    #[test]
    fn ledger_ops_reject_remote_state_dir() {
        for op in ["mcp-pins-list", "mcp-pending-list", "mcp-policy-list", "mcp-events", "mcp-approve", "mcp-policy-set"] {
            assert_eq!(dispatch(op, &json!({"stateDir": "\\\\server\\share\\mcp"})).unwrap()["error"], "INVALID_ARGUMENT", "{op}");
        }
        assert_eq!(dispatch("mcp-reset-pins", &json!({"stateDir": "\\\\server\\share\\mcp", "all": true})).unwrap()["error"], "INVALID_ARGUMENT");
    }

    #[test]
    fn audit_config_path_checked_before_open() {
        let d = crate::ledger::tests::tmpdir();
        let real = d.join("real");
        std::fs::create_dir_all(&real).unwrap();
        std::fs::write(real.join("mcp.json"), br#"{"mcpServers":{"a":{"command":"node","args":["x.js"]}}}"#).unwrap();
        let link = d.join("link");
        crate::ledger::tests::make_junction(&link, &real);
        let audit = |p: &str| mcp_audit(&json!({"home": d.to_string_lossy(), "configs": [{"hostId": "x", "path": p}]}));
        assert_eq!(audit(&real.join("mcp.json").to_string_lossy())["servers"].as_array().unwrap().len(), 1);
        // UNC · 장치 · 상대 경로 · 링크를 거친 경로는 열지 않고 확인하지 못한 설정으로 센다.
        for p in ["\\\\server\\share\\mcp.json".to_string(), "\\\\.\\pipe\\x".into(), "mcp.json".into(), link.join("mcp.json").to_string_lossy().into()] {
            let r = audit(&p);
            assert_eq!(r["hosts"][0]["error"], "UNSAFE_PATH", "{p}");
            assert_eq!(r["summary"]["complete"], false, "{p}");
            assert!(r["servers"].as_array().unwrap().is_empty(), "{p}");
        }
        // home이 UNC면 알려진 위치도 열지 않는다.
        let r = mcp_audit(&json!({"home": "\\\\server\\share"}));
        assert!(r["hosts"].as_array().unwrap().iter().all(|h| h["error"] == "UNSAFE_PATH"));
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn audit_unreadable_config_fails_closed() {
        let d = std::env::temp_dir().join(format!("shield-mcp-auditfail-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(&d).unwrap();
        let bad_toml = d.join("config.toml");
        std::fs::write(&bad_toml, "[mcp_servers.a]\ncommand = \"npx\n").unwrap();
        let bad_json = d.join("mcp.json");
        std::fs::write(&bad_json, "{\"mcpServers\": {").unwrap();
        let big = d.join("big.json");
        std::fs::File::create(&big).unwrap().set_len(servers::MAX_CONFIG_BYTES + 1).unwrap();
        let none = d.join("none.json");
        let cfg = |h: &str, p: &Path| json!({"hostId": h, "path": p.to_string_lossy()});
        let r = mcp_audit(&json!({"home": d.to_string_lossy(), "configs": [cfg("codex", &bad_toml), cfg("cursor", &bad_json), cfg("big", &big), cfg("none", &none)]}));
        let hosts = r["hosts"].as_array().unwrap();
        for (i, code) in [(0, "PARSE_FAILED"), (1, "PARSE_FAILED"), (2, "SIZE_LIMIT")] {
            assert_eq!(hosts[i]["found"], true, "{i}");
            assert_eq!(hosts[i]["error"], code, "{i}");
            assert_eq!(hosts[i]["complete"], false, "{i}");
        }
        // 없는 파일만 found: false로 조용히 넘어간다.
        assert_eq!(hosts[3]["found"], false);
        assert!(hosts[3]["error"].is_null());
        assert_eq!(r["summary"]["failed"], 3);
        assert_eq!(r["summary"]["complete"], false);
        assert_eq!(r["summary"]["caution"], 3);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn reset_pins_requires_explicit_scope() {
        let d = crate::ledger::tests::tmpdir();
        let sd = d.to_string_lossy().to_string();
        assert_eq!(dispatch("mcp-reset-pins", &json!({"stateDir": sd}))
            .unwrap()["error"], "INVALID_ARGUMENT");
        assert_eq!(dispatch("mcp-reset-pins", &json!({"stateDir": sd, "all": true})).unwrap()["ok"], true);
    }
}
