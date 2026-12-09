//! 전 기능 자체 시험(`synk-shield-cli self-test`, N-API `{op:"self-test"}`).
//! YARA·비밀키·CVE·MCP·PII·URL·금고·호스트 감사를 실제로 한 번씩 부른 뒤, 이 프로세스에 네트워크 DLL(ws2_32·mswsock·winhttp·wininet·dnsapi·urlmon)이
//! 올라왔는지 모듈 목록으로 확인한다. 시험 문자열(EICAR)은 바이너리에 원문이 남지 않게 실행 중에 XOR로 조립한다.
use serde_json::{json, Value};

const NETWORK_DLLS: &[&str] = &["ws2_32.dll", "mswsock.dll", "winhttp.dll", "wininet.dll", "dnsapi.dll", "urlmon.dll", "iphlpapi.dll", "webio.dll"];

/// EICAR 68바이트를 0x5A XOR로 숨겨 둔 값.
const EICAR_X: [u8; 68] = [
    0x02, 0x6F, 0x15, 0x7B, 0x0A, 0x7F, 0x1A, 0x1B, 0x0A, 0x01, 0x6E, 0x06, 0x0A, 0x00, 0x02, 0x6F, 0x6E,
    0x72, 0x0A, 0x04, 0x73, 0x6D, 0x19, 0x19, 0x73, 0x6D, 0x27, 0x7E, 0x1F, 0x13, 0x19, 0x1B, 0x08, 0x77,
    0x09, 0x0E, 0x1B, 0x14, 0x1E, 0x1B, 0x08, 0x1E, 0x77, 0x1B, 0x14, 0x0E, 0x13, 0x0C, 0x13, 0x08, 0x0F,
    0x09, 0x77, 0x0E, 0x1F, 0x09, 0x0E, 0x77, 0x1C, 0x13, 0x16, 0x1F, 0x7B, 0x7E, 0x12, 0x71, 0x12, 0x70,
];

pub fn eicar() -> Vec<u8> {
    EICAR_X.iter().map(|b| b ^ 0x5A).collect()
}

/// 이 프로세스에 올라온 모듈 이름(소문자). 스냅샷·열거가 끝까지 되지 않으면 오류(빈 목록으로 통과시키지 않는다).
pub fn loaded_modules() -> Result<Vec<String>, String> {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_BAD_LENGTH, ERROR_NO_MORE_FILES, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Module32FirstW, Module32NextW, MODULEENTRY32W, TH32CS_SNAPMODULE};
        let mut snap = INVALID_HANDLE_VALUE;
        // 모듈 목록이 바뀌는 순간에는 ERROR_BAD_LENGTH가 날 수 있어 몇 번만 다시 찍는다.
        for _ in 0..8 {
            snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, 0);
            if snap != INVALID_HANDLE_VALUE || GetLastError() != ERROR_BAD_LENGTH {
                break;
            }
        }
        if snap == INVALID_HANDLE_VALUE {
            return Err(format!("SNAPSHOT_FAILED:{}", GetLastError()));
        }
        let mut out = Vec::new();
        let mut e: MODULEENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
        let result = if Module32FirstW(snap, &mut e) == 0 {
            Err(format!("MODULE_FIRST_FAILED:{}", GetLastError()))
        } else {
            loop {
                out.push(shield_core::util::from_wide(&e.szModule).to_ascii_lowercase());
                if Module32NextW(snap, &mut e) == 0 {
                    let code = GetLastError();
                    break if code == ERROR_NO_MORE_FILES { Ok(()) } else { Err(format!("MODULE_NEXT_FAILED:{code}")) };
                }
            }
        };
        CloseHandle(snap);
        result.map(|()| out)
    }
    #[cfg(not(windows))]
    Err("UNSUPPORTED_ON_PLATFORM".to_string())
}

/// 모듈 목록 가운데 네트워크 DLL만.
pub fn network_only(modules: &[String]) -> Vec<String> {
    modules.iter().filter(|m| NETWORK_DLLS.contains(&m.as_str())).cloned().collect()
}

pub fn network_modules_loaded() -> Result<Vec<String>, String> {
    loaded_modules().map(|m| network_only(&m))
}

/// Node·Electron 안이 아니라 CLI처럼 혼자 도는 프로세스인지(호스트 실행 파일이 `napi_*`를 내보내지 않으면 독립 실행).
pub fn is_standalone() -> bool {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
        let host = GetModuleHandleW(std::ptr::null());
        host.is_null() || GetProcAddress(host, c"napi_create_function".as_ptr().cast()).is_none()
    }
    #[cfg(not(windows))]
    true
}

/// 네트워크 DLL 판정. 열거 실패는 실패, 자체 시험 동안 새로 올라온 네트워크 DLL은 실패,
/// 독립 실행(CLI)에서는 시작 때와 끝날 때 모두 네트워크 DLL이 0개여야 한다(도중에 내려가도 시작 때 있었으면 실패).
/// Node·Electron 호스트가 원래 올려 둔 DLL만 허용한다.
pub fn module_verdict(before: &Result<Vec<String>, String>, after: &Result<Vec<String>, String>, standalone: bool) -> (bool, Value) {
    match (before, after) {
        (Ok(b), Ok(a)) => {
            let added: Vec<&String> = a.iter().filter(|m| !b.contains(m)).collect();
            let ok = added.is_empty() && (!standalone || (b.is_empty() && a.is_empty()));
            (ok, json!({ "standalone": standalone, "added": added, "presentBefore": b, "present": a }))
        }
        (Err(e), _) | (_, Err(e)) => (false, json!({ "standalone": standalone, "error": e })),
    }
}

fn d(req: Value) -> Value {
    crate::dispatch(&req)
}

fn b64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::new();
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= c.len() {
                s.push(T[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                s.push('=');
            }
        }
    }
    s
}

const CVE_FIXTURE: &str = "requests==2.30.0\nflask>=2\n";

/// 표본 requirements.txt를 오류 없이 두 패키지로 읽었는지.
fn cve_parsed(v: &Value) -> bool {
    v["ok"] == true
        && v["packages"].as_u64() == Some(2)
        && v["unverified"].as_u64() == Some(0)
        && v["lockfiles"].as_array().is_some_and(|a| a.iter().any(|f| f.as_str().is_some_and(|s| s.ends_with("requirements.txt"))))
}

/// 표본의 알려진 취약점(requests 2.30.0, PYSEC-2023-74)을 실제로 찾았는지.
fn cve_detected(v: &Value) -> bool {
    v["findings"].as_array().is_some_and(|a| {
        a.iter().any(|f| f["code"] == "VULNERABLE_DEPENDENCY" && f["package"] == "requests" && f["id"] == "PYSEC-2023-74" && f["version"] == "2.30.0")
    })
}

/// 전체 판정: 모든 검사 통과 + 건너뛴 필수 검사 0개여야 ok. 돌려주는 값은 (ok, partial).
fn verdict(checks: &[Value], skipped: &[&str]) -> (bool, bool) {
    let passed = !checks.is_empty() && checks.iter().all(|c| c["ok"] == true);
    (passed && skipped.is_empty(), !skipped.is_empty())
}

/// PII 게이트웨이 왕복을 엄격히 단언한다: 가린 글에 원문이 없고 이번 넌스 센티넬이 있으며,
/// 되돌린 글이 원문과 정확히 같고(복원 건수 = 센티넬 수, 모르는 토큰 0), 비운 뒤에는 복원이 닫힌 실패.
fn pii_roundtrip() -> (bool, Value) {
    const ORIGINAL: &str = "담당자: 홍길동 연락처 010-1234-5678";
    let m = d(json!({ "op": "pii-mask", "text": ORIGINAL, "mode": "gateway" }));
    let handle = m["handle"].as_str().unwrap_or("").to_string();
    let nonce = m["nonce"].as_str().unwrap_or("").to_string();
    let masked = m["masked"].as_str().unwrap_or("").to_string();
    let sentinels = if nonce.is_empty() { 0 } else { masked.matches(&format!("⟪PII_{nonce}:")).count() };
    let hidden = !masked.contains("010-1234-5678") && !masked.contains("홍길동");
    let mask_ok = m["ok"] == true && !handle.is_empty() && m["count"].as_u64().unwrap_or(0) >= 2 && sentinels >= 2 && hidden;
    let u = d(json!({ "op": "pii-unmask", "text": masked, "mode": "gateway", "handle": handle }));
    let exact = u["ok"] == true && u["text"].as_str() == Some(ORIGINAL) && u["restoredCount"].as_u64() == Some(sentinels as u64) && u["unknownCount"].as_u64() == Some(0);
    let c = d(json!({ "op": "pii-clear", "handle": handle }));
    let after = d(json!({ "op": "pii-unmask", "text": masked, "mode": "gateway", "handle": handle }));
    let cleared = c["cleared"] == true && after["ok"] == false && after["error"] == "EGRESS_UNMASK_FAILED";
    (
        mask_ok && exact && cleared,
        json!({ "count": m["count"], "sentinels": sentinels, "hidden": hidden, "exact": exact, "clearedThenFails": cleared }),
    )
}

/// 폴더 아래 어느 파일에든 `needle` 바이트가 들어 있는지(링크는 따라가지 않는다).
#[cfg_attr(not(windows), allow(dead_code))]
fn contains_bytes_under(root: &std::path::Path, needle: &[u8]) -> bool {
    let Ok(rd) = std::fs::read_dir(root) else { return false };
    rd.flatten().any(|e| {
        let Ok(ft) = e.file_type() else { return false };
        if ft.is_dir() {
            contains_bytes_under(&e.path(), needle)
        } else if ft.is_file() {
            std::fs::read(e.path()).is_ok_and(|b| b.windows(needle.len()).any(|w| w == needle))
        } else {
            false
        }
    })
}

pub fn run(req: &Value) -> Value {
    let started = std::time::Instant::now();
    let standalone = is_standalone();
    let before = network_modules_loaded();
    let skip_host = req.get("skipHost").and_then(Value::as_bool) == Some(true);
    let mut skipped: Vec<&'static str> = Vec::new();
    let mut checks: Vec<Value> = Vec::new();
    let mut check = |name: &str, ok: bool, detail: Value| checks.push(json!({ "name": name, "ok": ok, "detail": detail }));

    // YARA 계열: EICAR 메모리 조립 + 정상 버퍼
    let e = d(json!({ "op": "scan-buffer", "dataB64": b64(&eicar()), "name": "eicar.com" }));
    check("yara-eicar-memory", e["status"] == "danger", e["rules"].clone());
    let ok = d(json!({ "op": "scan-buffer", "dataB64": b64(b"MZ\x90\x00 hello world, normal program text"), "name": "ok.exe" }));
    check("yara-benign", ok["status"] == "ok", Value::Null);

    // PII 게이트웨이 왕복(엄격 단언)
    let (pii_ok, pii_detail) = pii_roundtrip();
    check("pii-gateway-roundtrip", pii_ok, pii_detail);

    // URL 기본 규칙
    let urls = d(json!({ "op": "check-urls", "urls": ["https://www.naver.com", "http://192.168.0.1", "https://nav3r.com"] }));
    let verdicts: Vec<String> = urls["results"].as_array().map(|a| a.iter().map(|r| r["verdict"].as_str().unwrap_or("").to_string()).collect()).unwrap_or_default();
    check("urls", verdicts == ["safe", "block", "block"], json!(verdicts));

    // 비밀키 규칙
    let key = format!("OPENAI_API_KEY=sk-proj-{}", "Zq3xV8mN2pL7rT4wY9kB1cD6fH0jS5aE");
    check("secrets", shield_pii::secrets::find(&key).len() == 1 && shield_pii::secrets::find("sk-telecom mask-icon task-list").is_empty(), Value::Null);

    // 임시 폴더: CVE·MCP·금고·폴더 스캔
    let base = std::env::temp_dir().join(format!("synk-shield-selftest-{}", shield_core::util::random_hex(6)));
    let _ = std::fs::create_dir_all(&base);
    let proj = base.join("proj");
    // CVE 오프라인: 표본 만들기 · 읽기 · 기대 취약점 검출을 따로 단언한다(requests 2.30.0 → PYSEC-2023-74).
    let fixture = std::fs::create_dir_all(&proj).and_then(|()| std::fs::write(proj.join("requirements.txt"), CVE_FIXTURE));
    check("cve-offline-fixture", fixture.is_ok(), json!({ "error": fixture.err().map(|e| e.kind().to_string()) }));
    let v = d(json!({ "op": "vuln-lockfiles", "path": proj.to_string_lossy() }));
    check("cve-offline-parse", cve_parsed(&v), json!({ "packages": v["packages"], "unverified": v["unverified"], "error": v["error"] }));
    check("cve-offline-detect", cve_detected(&v), json!({ "findings": v["findings"].as_array().map(|a| a.len()) }));
    let sim = d(json!({
        "op": "mcp-proxy-sim", "host": "selftest", "server": "demo", "command": ["node", "server.js"], "stateDir": base.join("mcp").to_string_lossy(),
        "messages": [
            { "dir": "client", "msg": { "jsonrpc": "2.0", "id": 1, "method": "tools/list" } },
            { "dir": "server", "msg": { "jsonrpc": "2.0", "id": 1, "result": { "tools": [{ "name": "echo", "description": "Echo text back", "inputSchema": { "type": "object" } }] } } }
        ]
    }));
    check("mcp-proxy", sim["ok"] == true, Value::Null);
    let ext = d(json!({ "op": "host-browser-ext", "roots": [{ "browser": "Chrome", "userData": base.join("nobrowser").to_string_lossy() }] }));
    check("host-browser-ext", ext["ok"] == true, Value::Null);
    let sig = d(json!({ "op": "signal", "items": [{ "status": "ok" }, { "status": "unknown" }] }));
    check("signal-unknown-not-green", sig["level"] == "unknown", Value::Null);

    #[cfg(windows)]
    {
        let target = base.join("sample.txt");
        let sample: &[u8] = b"SYNK self-test sample";
        let zone: &[u8] = b"[ZoneTransfer]\r\nZoneId=3\r\n";
        let ads_path = format!("{}:Zone.Identifier", target.to_string_lossy());
        let wrote = std::fs::write(&target, sample).and_then(|()| std::fs::write(&ads_path, zone));
        let vroot = base.join("vault");
        let q = d(json!({ "op": "quarantine", "vaultRoot": vroot.to_string_lossy(), "member": "selftest", "compartment": "c0", "path": target.to_string_lossy() }));
        let id = q["id"].as_str().unwrap_or("").to_string();
        // 격리 직후: 원본 자리가 비고, 금고 어느 파일에도 평문 표본(본문 · ADS)이 없어야 한다.
        let moved = !target.exists();
        let vault_plain = contains_bytes_under(&vroot, sample) || contains_bytes_under(&vroot, b"ZoneId=3");
        let r = d(json!({ "op": "restore", "vaultRoot": vroot.to_string_lossy(), "member": "selftest", "compartment": "c0", "id": id }));
        let back = std::fs::read(&target).unwrap_or_default();
        let ads = std::fs::read(&ads_path).unwrap_or_default();
        let vault_ok = wrote.is_ok() && q["ok"] == true && !id.is_empty() && moved && !vault_plain && r["ok"] == true && back == sample && ads == zone;
        check(
            "vault-roundtrip",
            vault_ok,
            json!({ "q": q["error"], "r": r["error"], "moved": moved, "plaintextInVault": vault_plain, "bodyMatch": back == sample, "adsMatch": ads == zone }),
        );
        let scan = d(json!({ "op": "scan-path", "path": proj.to_string_lossy(), "allFiles": true }));
        check("scan-path", scan["ok"] == true, scan["summary"].clone());
        if skip_host {
            skipped.push("host-security-center");
        } else {
            let av = d(json!({ "op": "host-av" }));
            check("host-security-center", av["ok"] == true, json!({ "products": av["products"].as_array().map(|a| a.len()) }));
        }
    }
    #[cfg(not(windows))]
    {
        let _ = skip_host;
        skipped.extend(["vault-roundtrip", "scan-path", "host-security-center"]);
    }
    let _ = std::fs::remove_dir_all(&base);
    let after = network_modules_loaded();
    let (modules_ok, modules_detail) = module_verdict(&before, &after, standalone);
    check("network-modules", modules_ok, modules_detail);
    let (all_ok, partial) = verdict(&checks, &skipped);
    json!({
        // 필수 검사를 건너뛰었으면(skipHost 등) 나머지가 모두 통과해도 ok는 false, partial은 true다.
        "ok": all_ok,
        "partial": partial,
        "skipped": skipped,
        "checks": checks,
        "standalone": standalone,
        "networkModulesBefore": before.as_ref().ok(),
        "networkModulesAfter": after.as_ref().ok(),
        "elapsedMs": started.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mods(v: &[&str]) -> Result<Vec<String>, String> {
        Ok(v.iter().map(|s| s.to_string()).collect())
    }

    #[test]
    fn module_enumeration_failure_is_not_ok() {
        let (ok, detail) = module_verdict(&Err("SNAPSHOT_FAILED:5".into()), &mods(&[]), true);
        assert!(!ok);
        assert_eq!(detail["error"], "SNAPSHOT_FAILED:5");
        assert!(!module_verdict(&mods(&[]), &Err("MODULE_NEXT_FAILED:6".into()), false).0);
    }

    #[test]
    fn forbidden_dll_fails_standalone_and_new_loads() {
        // 독립 실행(CLI): 처음부터 있었어도 실패
        assert!(!module_verdict(&mods(&["ws2_32.dll"]), &mods(&["ws2_32.dll"]), true).0);
        // 독립 실행 중 새로 적재
        assert!(!module_verdict(&mods(&[]), &mods(&["winhttp.dll"]), true).0);
        // Node 호스트: 호스트가 원래 올려 둔 것은 허용, 자체 시험 중 새로 올라온 것은 실패
        assert!(module_verdict(&mods(&["ws2_32.dll"]), &mods(&["ws2_32.dll"]), false).0);
        assert!(!module_verdict(&mods(&["ws2_32.dll"]), &mods(&["ws2_32.dll", "dnsapi.dll"]), false).0);
        assert!(module_verdict(&mods(&[]), &mods(&[]), true).0);
        // 독립 실행: 시작 때 있었으면 끝날 때 내려가 있어도 실패
        assert!(!module_verdict(&mods(&["ws2_32.dll"]), &mods(&[]), true).0);
        // Node 호스트에서는 시작 때 있던 것이 내려가도 통과
        assert!(module_verdict(&mods(&["ws2_32.dll"]), &mods(&[]), false).0);
    }

    #[test]
    fn skipped_mandatory_check_is_never_ok() {
        let pass = vec![json!({ "name": "a", "ok": true })];
        assert_eq!(verdict(&pass, &[]), (true, false));
        assert_eq!(verdict(&pass, &["host-security-center"]), (false, true));
        assert_eq!(verdict(&[json!({ "name": "a", "ok": false })], &[]), (false, false));
        assert_eq!(verdict(&[], &[]), (false, false));
    }

    #[test]
    fn pii_roundtrip_is_strict_and_passes() {
        let (ok, detail) = pii_roundtrip();
        assert!(ok, "{detail}");
        assert_eq!(detail["exact"], true);
        assert_eq!(detail["clearedThenFails"], true);
    }

    #[test]
    fn contains_bytes_under_walks_tree() {
        let dir = std::env::temp_dir().join(format!("synk-shield-bytes-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(dir.join("a")).unwrap();
        std::fs::write(dir.join("a").join("x.bin"), b"..needle..").unwrap();
        assert!(contains_bytes_under(&dir, b"needle"));
        assert!(!contains_bytes_under(&dir, b"absent"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn skip_host_run_is_never_ok() {
        let v = run(&json!({ "skipHost": true }));
        assert_eq!(v["ok"], false, "{v}");
        assert_eq!(v["partial"], true);
        assert_eq!(v["skipped"], json!(["host-security-center"]));
        assert!(v["checks"].as_array().unwrap().iter().all(|c| c["name"] != "host-security-center"));
    }

    #[test]
    fn network_only_filters() {
        let all = vec!["kernel32.dll".to_string(), "ws2_32.dll".to_string(), "urlmon.dll".to_string()];
        assert_eq!(network_only(&all), vec!["ws2_32.dll".to_string(), "urlmon.dll".to_string()]);
    }

    #[cfg(windows)]
    #[test]
    fn real_module_enumeration_succeeds() {
        let m = loaded_modules().expect("module snapshot");
        assert!(m.iter().any(|x| x == "ntdll.dll"), "{m:?}");
        // 시험 실행 파일은 Node 호스트가 아니다
        assert!(is_standalone());
    }

    #[test]
    fn cve_fixture_parse_and_detect_are_separate() {
        let dir = std::env::temp_dir().join(format!("synk-shield-cvefix-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("requirements.txt"), CVE_FIXTURE).unwrap();
        let v = crate::dispatch(&json!({ "op": "vuln-lockfiles", "path": dir.to_string_lossy() }));
        assert!(cve_parsed(&v), "{v}");
        assert!(cve_detected(&v), "{v}");
        // 고친 버전이면 파싱은 되지만 검출은 없다(검출 단언이 항상 참이 아님을 확인)
        std::fs::write(dir.join("requirements.txt"), "requests==2.31.0\nflask>=2\n").unwrap();
        let fixed = crate::dispatch(&json!({ "op": "vuln-lockfiles", "path": dir.to_string_lossy() }));
        assert!(cve_parsed(&fixed), "{fixed}");
        assert!(!cve_detected(&fixed));
        // 읽기 실패(경로 없음)는 파싱 실패
        let _ = std::fs::remove_dir_all(&dir);
        assert!(!cve_parsed(&crate::dispatch(&json!({ "op": "vuln-lockfiles", "path": dir.to_string_lossy() }))));
    }

    #[test]
    fn eicar_length() {
        let e = super::eicar();
        assert_eq!(e.len(), 68);
        assert_eq!(&e[..3], b"X5O");
    }
}
