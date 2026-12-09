//! SYNK Shield 호스트 감사(shield-host): 읽기 전용 유저랜드 감사.
//! - Windows 보안 센터(`ROOT\SecurityCenter2` `AntiVirusProduct`)에 등록된 모든 백신(Defender, V3, 알약 …)의 실시간 보호·정의 최신 여부
//! - Chrome·Edge·Whale·Brave 프로필의 `Preferences`/`Secure Preferences` `extensions.settings.<id>`로 **활성 확장만** 고르고
//!   `Extensions/<id>/<버전>/manifest.json`(2단계 깊이)의 민감 권한을 본다(방문 기록·쿠키 본문 0바이트 열람)
//! - 기존 `pc-audit-win-x64.node` 결과(브리지가 넘긴 checks)와 병합해 4상태 신호등 집계
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Component, Path, PathBuf, Prefix};

const SENSITIVE: &[&str] = &[
    "cookies", "webRequest", "webRequestBlocking", "debugger", "clipboardRead", "nativeMessaging", "history", "proxy", "management", "privacy", "downloads", "tabCapture", "desktopCapture", "declarativeNetRequestWithHostAccess",
];

/// 모든 사이트(또는 모든 로컬 파일)에 닿는 호스트 권한인지. `https://*/*`뿐 아니라 경로가 `/`뿐이거나(호스트 권한은 경로를 무시한다)
/// 다른 와일드카드 경로, `*:*`처럼 포트를 붙인 변형도 같은 범위다.
fn is_broad_host(p: &str) -> bool {
    if p == "<all_urls>" {
        return true;
    }
    let Some((scheme, rest)) = p.split_once("://") else { return false };
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    match scheme.to_ascii_lowercase().as_str() {
        "file" => host.is_empty() && path.starts_with('*'),
        "*" | "http" | "https" => (host == "*" || host.starts_with("*:")) && (path.is_empty() || path.contains('*')),
        _ => false,
    }
}

// ───────────── 등록 백신 ─────────────

#[derive(Debug, Clone)]
pub struct AvProduct {
    pub name: String,
    pub state: u32,
}

impl AvProduct {
    /// productState 가운데 바이트: 0x10·0x11 켜짐, 낮은 바이트: 0x00 최신·0x10 오래됨.
    pub fn realtime_on(&self) -> bool {
        matches!((self.state >> 8) & 0xFF, 0x10 | 0x11)
    }
    pub fn up_to_date(&self) -> bool {
        self.state & 0xFF == 0x00
    }
    pub fn to_json(&self) -> Value {
        // 실시간 보호가 꺼졌거나 정의가 오래되면 「확인 필요」
        let status = if self.realtime_on() && self.up_to_date() { "ok" } else { "caution" };
        json!({ "kind": "antivirus", "name": self.name, "productState": self.state, "realtimeOn": self.realtime_on(), "upToDate": self.up_to_date(), "status": status })
    }
}

#[cfg(windows)]
pub fn query_antivirus() -> Result<Vec<AvProduct>, String> {
    use windows::core::BSTR;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL,
        RPC_C_IMP_LEVEL_IMPERSONATE,
    };
    use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR, VT_I4, VT_UI4};
    use windows::Win32::System::Wmi::{IWbemClassObject, IWbemLocator, WbemLocator, WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY, WBEM_INFINITE};
    unsafe {
        let init = CoInitializeEx(None, COINIT_MULTITHREADED);
        let need_uninit = init.is_ok();
        let res = (|| -> windows::core::Result<Vec<AvProduct>> {
            let loc: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
            let svc = loc.ConnectServer(&BSTR::from("ROOT\\SecurityCenter2"), &BSTR::new(), &BSTR::new(), &BSTR::new(), 0, &BSTR::new(), None)?;
            CoSetProxyBlanket(&svc, 10, 0, windows::core::PCWSTR::null(), RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE)?;
            let en = svc.ExecQuery(
                &BSTR::from("WQL"),
                &BSTR::from("SELECT displayName, productState FROM AntiVirusProduct"),
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
            )?;
            let mut out = Vec::new();
            loop {
                let mut objs: [Option<IWbemClassObject>; 1] = [None];
                let mut ret = 0u32;
                let hr = en.Next(WBEM_INFINITE, &mut objs, &mut ret);
                // 열거 오류는 「백신 없음」으로 삼키지 않고 호출부로 올린다(정상 끝 S_FALSE만 멈춤).
                hr.ok()?;
                if ret == 0 {
                    break;
                }
                let Some(obj) = objs[0].take() else { break };
                let mut name = VARIANT::default();
                let mut state = VARIANT::default();
                obj.Get(windows::core::w!("displayName"), 0, &mut name, None, None)?;
                obj.Get(windows::core::w!("productState"), 0, &mut state, None, None)?;
                let n = if name.Anonymous.Anonymous.vt == VT_BSTR { name.Anonymous.Anonymous.Anonymous.bstrVal.to_string() } else { String::new() };
                let vt = state.Anonymous.Anonymous.vt;
                let st = if vt == VT_I4 || vt == VT_UI4 { state.Anonymous.Anonymous.Anonymous.lVal as u32 } else { 0 };
                let _ = VariantClear(&mut name);
                let _ = VariantClear(&mut state);
                out.push(AvProduct { name: n, state: st });
            }
            Ok(out)
        })();
        if need_uninit {
            CoUninitialize();
        }
        res.map_err(|e| format!("{:#x}", e.code().0))
    }
}

// ───────────── 브라우저 확장 ─────────────

pub fn default_roots() -> Vec<(String, PathBuf)> {
    let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) else { return vec![] };
    vec![
        ("Chrome".into(), local.join("Google").join("Chrome").join("User Data")),
        ("Edge".into(), local.join("Microsoft").join("Edge").join("User Data")),
        ("Whale".into(), local.join("Naver").join("Naver Whale").join("User Data")),
        ("Brave".into(), local.join("BraveSoftware").join("Brave-Browser").join("User Data")),
    ]
}

const MAX_JSON_BYTES: u64 = 32 * 1024 * 1024;

fn read_json(p: &Path) -> Option<Value> {
    read_json_checked(p).ok().flatten()
}

/// JSON 파일 읽기. 파일이 없으면 `Ok(None)`, 읽기 실패·32 MiB 초과·구문 오류는 사유 코드로 돌려준다.
fn read_json_checked(p: &Path) -> Result<Option<Value>, &'static str> {
    use std::io::Read;
    // 열기 전에 경로 전체(조상의 링크 · 정션 · 네트워크 드라이브 · 자리표시 · 예약 장치명)를 확인한다.
    match safe_fs_path(p) {
        Ok(()) => {}
        Err(PathIssue::Missing) => return Ok(None),
        Err(PathIssue::Unsafe(_)) => return Err("SETTINGS_UNSAFE_PATH"),
    }
    let meta = match fs::metadata(p) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("SETTINGS_UNREADABLE"),
    };
    if !meta.is_file() {
        return Err("SETTINGS_UNREADABLE");
    }
    if meta.len() > MAX_JSON_BYTES {
        return Err("SETTINGS_TOO_LARGE");
    }
    // 메타데이터 확인과 실제 읽기 사이에 파일이 커져도 한도 + 1바이트에서 멈춘다.
    let f = fs::File::open(p).map_err(|_| "SETTINGS_UNREADABLE")?;
    let mut buf = Vec::new();
    f.take(MAX_JSON_BYTES + 1).read_to_end(&mut buf).map_err(|_| "SETTINGS_UNREADABLE")?;
    if buf.len() as u64 > MAX_JSON_BYTES {
        return Err("SETTINGS_TOO_LARGE");
    }
    serde_json::from_slice(&buf).map(Some).map_err(|_| "SETTINGS_PARSE_FAILED")
}

/// 경로 성분 하나짜리 이름인지. UNC(`\\server\share`)·`..`·`a/b`·드라이브 상대(`C:x`)·ADS(`a:b`)·예약 장치명은 거부한다.
fn single_name(s: &str) -> bool {
    if s.is_empty() || s.contains(['/', '\\', ':', '\0']) || shield_core::pathsafe::is_reserved_name(s) {
        return false;
    }
    let mut it = Path::new(s).components();
    matches!((it.next(), it.next()), (Some(Component::Normal(_)), None))
}

/// 로컬 드라이브 경로만 허용한다: UNC·장치(`\\.\`)·드라이브가 아닌 축어(`\\?\`) 접두는 `REMOTE_PATH`, `..`는 `INVALID_PATH`.
fn local_drive_path(p: &Path) -> Result<(), &'static str> {
    let raw = p.to_string_lossy();
    let first_is_verbatim_disk = matches!(p.components().next(), Some(Component::Prefix(px)) if matches!(px.kind(), Prefix::VerbatimDisk(_)));
    // 접두를 해석하지 않는 플랫폼에서도 UNC 모양(`\\x`, `//x`)은 막는다.
    if (raw.starts_with("\\\\") || raw.starts_with("//")) && !first_is_verbatim_disk {
        return Err("REMOTE_PATH");
    }
    for c in p.components() {
        match c {
            Component::Prefix(px) => match px.kind() {
                Prefix::Disk(_) | Prefix::VerbatimDisk(_) => {}
                _ => return Err("REMOTE_PATH"),
            },
            Component::ParentDir => return Err("INVALID_PATH"),
            _ => {}
        }
    }
    Ok(())
}

/// 파일 시스템 경로 확인 결과: 없는 경로(`Missing`)와 열면 안 되는 경로(`Unsafe(사유)`)를 나눈다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PathIssue {
    Missing,
    Unsafe(&'static str),
}

/// 실제로 열기 전에 경로를 확인한다. Windows에서는 `shield_core::pathsafe::check_root`로
/// 매핑 네트워크 드라이브(DRIVE_REMOTE) · 모든 조상의 심볼릭 링크 · 정션(원격 UNC를 가리키는 것 포함) ·
/// 클라우드 자리표시 조상 · 예약 장치명을 닫힌 실패로 거부하고, 대상 자신의 자리표시 속성도 본다(열면 내려받기가 일어난다).
fn safe_fs_path(p: &Path) -> Result<(), PathIssue> {
    local_drive_path(p).map_err(PathIssue::Unsafe)?;
    #[cfg(windows)]
    {
        use shield_core::pathsafe;
        let s = p.to_string_lossy();
        match pathsafe::check_root(&s) {
            Ok(norm) => {
                if !pathsafe::is_drive_root(&norm) {
                    match pathsafe::entry_info(&norm) {
                        None => return Err(PathIssue::Missing),
                        Some(i) if pathsafe::is_placeholder(i.attrs) => return Err(PathIssue::Unsafe("ONEDRIVE_PLACEHOLDER")),
                        Some(_) => {}
                    }
                }
                Ok(())
            }
            Err("FILE_MISSING_OR_REMOVED") => Err(PathIssue::Missing),
            Err(e) => Err(PathIssue::Unsafe(e)),
        }
    }
    #[cfg(not(windows))]
    {
        Ok(())
    }
}

/// 프로필 설정에 기록된 권한 묶음(`active_permissions`·`granted_permissions`)의 API·호스트 권한 이름.
/// 매니페스트의 `optional_permissions`를 사용자가 나중에 허용하면 매니페스트가 아니라 여기에만 남는다.
fn recorded_permissions(set: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for key in ["api", "manifest_permissions", "explicit_host", "scriptable_host"] {
        for x in set[key].as_array().into_iter().flatten() {
            match x {
                Value::String(s) => out.push(s.clone()),
                // 인자가 있는 권한은 `{ "이름": … }` 꼴이다
                Value::Object(o) => out.extend(o.keys().cloned()),
                _ => {}
            }
        }
    }
    out
}

/// 프로필 설정에서 확장별 활성 여부(state 1 또는 disable_reasons 비어 있음)와 기록된 권한(`recorded`).
/// 둘째 값: 읽지 못한 설정 파일(파일 이름, 사유). 없는 파일은 오류가 아니다.
fn ext_settings(profile: &Path) -> (Map<String, Value>, Vec<(&'static str, &'static str)>) {
    let mut merged = Map::new();
    let mut errors = Vec::new();
    for f in ["Preferences", "Secure Preferences"] {
        let v = match read_json_checked(&profile.join(f)) {
            Ok(v) => v,
            Err(reason) => {
                errors.push((f, reason));
                None
            }
        };
        if let Some(v) = v {
            if let Some(m) = v.pointer("/extensions/settings").and_then(Value::as_object) {
                for (k, x) in m {
                    // 한 확장의 설정은 한 파일에만 유효하다. 뒤에 읽는 `Secure Preferences`에 같은 ID가 있으면
                    // 옛 `Preferences` 항목의 필드(지운 뒤 남은 path · 권한 등)를 섞지 않고 통째로 바꾼다.
                    merged.insert(k.clone(), pick_settings(x));
                }
            }
        }
    }
    (merged, errors)
}

/// 설정 항목 하나에서 판정에 쓰는 필드만 고른다(같은 항목 안의 `active_permissions` · `granted_permissions`는 합친다).
fn pick_settings(x: &Value) -> Value {
    let mut dst = Map::new();
    let Some(src) = x.as_object() else { return Value::Object(dst) };
    let mut recorded = Vec::new();
    for (kk, vv) in src {
        if ["state", "disable_reasons", "location", "from_webstore", "path", "external_uninstall", "ack_external"].contains(&kk.as_str()) {
            dst.insert(kk.clone(), vv.clone());
        } else if ["active_permissions", "granted_permissions"].contains(&kk.as_str()) {
            recorded.extend(recorded_permissions(vv).into_iter().map(Value::from));
        }
    }
    if !recorded.is_empty() {
        dst.insert("recorded".into(), Value::Array(recorded));
    }
    Value::Object(dst)
}

/// 지운 확장이 설정에 남긴 흔적(tombstone)인지: 외부 설치를 사용자가 지웠다는 표시(`external_uninstall`) ·
/// 외부 설치 확인 표시(`ack_external`)가 참이거나, 설치 위치 · 경로 · 활성 상태가 하나도 없는 항목.
/// 이런 항목은 폴더가 없으니 활성 확장으로 열거하면 `MANIFEST_NOT_FOUND` 오탐이 된다.
fn is_tombstone(s: &Value) -> bool {
    let flag = |k: &str| s.get(k).and_then(Value::as_bool) == Some(true);
    if flag("external_uninstall") || flag("ack_external") {
        return true;
    }
    let has = |k: &str| !matches!(s.get(k), None | Some(Value::Null));
    !(has("location") || has("path") || has("state") || has("disable_reasons"))
}

/// 프로필 설정 기준 활성 여부: `disable_reasons`가 비어 있지 않거나 0이 아니면 비활성,
/// 옛 형식의 `state: 0`도 비활성. 둘 다 없으면 활성으로 본다.
fn is_active(s: &Value) -> bool {
    let disabled_by_reason = match s.get("disable_reasons") {
        None | Some(Value::Null) => false,
        Some(Value::Array(a)) => !a.is_empty(),
        Some(Value::Number(n)) => n.as_i64() != Some(0),
        Some(Value::Object(o)) => !o.is_empty(),
        Some(_) => true,
    };
    if disabled_by_reason {
        return false;
    }
    !matches!(s.get("state").and_then(Value::as_i64), Some(st) if st != 1)
}

/// 브라우저 설치 폴더에 들어 있는 내장 확장(component · external component)은 프로필 폴더에 없으니 검사에서 뺀다.
fn is_component(s: &Value) -> bool {
    matches!(s.get("location").and_then(Value::as_i64), Some(5) | Some(10))
}

/// 버전 폴더 이름 `1.10.2_0` → ([1, 10, 2], 0). 숫자가 아닌 이름은 None.
fn version_key(name: &str) -> Option<(Vec<u64>, u64)> {
    let (ver, suffix) = match name.rsplit_once('_') {
        Some((v, n)) => (v, n.parse::<u64>().ok()?),
        None => (name, 0),
    };
    let segs = ver.split('.').map(|x| x.parse::<u64>().ok()).collect::<Option<Vec<_>>>()?;
    Some((segs, suffix))
}

/// 숫자 세그먼트 비교로 가장 높은 버전 폴더(manifest.json이 있는 것). 폴더를 열거하지 못하면 옛 버전을 고르지 않고 오류.
fn latest_version_dir(ext_dir: &Path) -> Result<Option<PathBuf>, &'static str> {
    let entries = match fs::read_dir(ext_dir) {
        Ok(rd) => rd.collect::<Result<Vec<_>, _>>().map_err(|_| "EXTENSION_DIR_UNREADABLE")?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("EXTENSION_DIR_UNREADABLE"),
    };
    Ok(entries
        .into_iter()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let key = version_key(&name)?;
            let p = e.path();
            p.join("manifest.json").is_file().then_some((key, p))
        })
        .max_by(|a, b| a.0.cmp(&b.0))
        .map(|(_, p)| p))
}

fn localized_name(dir: &Path, manifest: &Value) -> String {
    let raw = manifest["name"].as_str().unwrap_or("").to_string();
    let Some(key) = raw.strip_prefix("__MSG_").and_then(|r| r.strip_suffix("__")) else { return raw };
    // default_locale은 폴더 이름 하나만 받는다(`..`·UNC 등이면 무시하고 ko·en만 본다).
    let default = manifest["default_locale"].as_str().filter(|l| single_name(l)).unwrap_or("en").to_string();
    for loc in ["ko", default.as_str(), "en"] {
        if let Some(m) = read_json(&dir.join("_locales").join(loc).join("messages.json")) {
            if let Some(obj) = m.as_object() {
                if let Some((_, v)) = obj.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)) {
                    if let Some(s) = v["message"].as_str() {
                        return s.to_string();
                    }
                }
            }
        }
    }
    raw
}

fn uninspectable(browser: &str, profile: &str, id: &str, reason: &str) -> Value {
    json!({
        "kind": "browser-extension", "browser": browser, "profile": profile, "id": id, "name": Value::Null,
        "status": "unknown", "code": "EXTENSION_UNINSPECTABLE", "reason": reason,
    })
}

/// 활성 확장의 실제 폴더: 설정의 `path`(압축 해제 설치는 절대 경로, 그 밖은 Extensions 기준 상대 경로) 또는 Extensions/<id>.
fn ext_dir(profile: &Path, id: &str, s: &Value) -> Result<PathBuf, &'static str> {
    let ext_root = profile.join("Extensions");
    match s.get("path").and_then(Value::as_str).filter(|p| !p.is_empty()) {
        Some(p) => {
            let pp = Path::new(p);
            local_drive_path(pp)?;
            if pp.is_absolute() {
                return Ok(pp.to_path_buf()); // 압축 해제 설치: 버전 폴더 없이 바로 manifest.json
            }
            // 상대 경로는 Extensions 아래 일반 성분만 받는다(`C:x`·`\x`는 join이 기준 폴더를 바꾸므로 거부).
            if !pp.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir)) {
                return Err("INVALID_PATH");
            }
            Ok(ext_root.join(pp))
        }
        None if single_name(id) => Ok(ext_root.join(id)),
        None => Err("INVALID_ID"),
    }
}

pub fn scan_extensions(roots: &[(String, PathBuf)]) -> Vec<Value> {
    let mut out = Vec::new();
    for (browser, root) in roots {
        // 루트를 열거하기 전에 정션 · 링크 · 네트워크 드라이브 · 자리표시를 확인한다(없는 루트는 설치하지 않은 브라우저).
        match safe_fs_path(root) {
            Ok(()) => {}
            Err(PathIssue::Missing) => continue,
            Err(PathIssue::Unsafe(_)) => {
                out.push(rejected_root(&json!(browser), "UNSAFE_ROOT"));
                continue;
            }
        }
        let rd = match fs::read_dir(root) {
            Ok(rd) => rd,
            // 설치하지 않은 브라우저는 보고하지 않는다
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            // 접근 거부 등으로 열거하지 못하면 「확장 없음」으로 보이지 않게 남긴다
            Err(_) => {
                out.push(rejected_root(&json!(browser), "PROFILE_ROOT_UNREADABLE"));
                continue;
            }
        };
        for prof in rd {
            let Ok(prof) = prof else {
                out.push(rejected_root(&json!(browser), "PROFILE_UNREADABLE"));
                continue;
            };
            let pname = prof.file_name().to_string_lossy().to_string();
            if !(pname == "Default" || pname.starts_with("Profile ")) {
                continue;
            }
            let ppath = prof.path();
            if let Err(issue) = safe_fs_path(&ppath) {
                let reason = if issue == PathIssue::Missing { "PROFILE_UNREADABLE" } else { "UNSAFE_PATH" };
                let mut v = uninspectable(browser, &pname, "", reason);
                v["id"] = Value::Null;
                out.push(v);
                continue;
            }
            // 프로필 폴더 자체를 열지 못하면 안쪽 설정 파일이 「없음」으로 읽힐 수 있으므로 먼저 확인한다
            if fs::read_dir(&ppath).is_err() {
                let mut v = uninspectable(browser, &pname, "", "PROFILE_UNREADABLE");
                v["id"] = Value::Null;
                out.push(v);
                continue;
            }
            // 프로필 활성 설정을 기준으로 열거한다(폴더만 남은 지운 확장 · 꺼 둔 확장은 빼고, 폴더가 없는 활성 확장은 보고).
            let (settings, setting_errors) = ext_settings(&ppath);
            // 설정 파일을 못 읽으면 조용히 넘기지 않고 「확인하지 못함」 행으로 남긴다.
            for (file, reason) in setting_errors {
                let mut v = uninspectable(browser, &pname, "", reason);
                v["id"] = Value::Null;
                v["file"] = json!(file);
                out.push(v);
            }
            for (id, s) in &settings {
                if is_tombstone(s) || !is_active(s) || is_component(s) {
                    continue;
                }
                let dir = match ext_dir(&ppath, id, s) {
                    Ok(d) => d,
                    Err(r) => {
                        out.push(uninspectable(browser, &pname, id, r));
                        continue;
                    }
                };
                // 확장 폴더를 열거하기 전에 원격 · 링크 · 자리표시 경로를 닫힌 실패로 거부한다(없는 폴더는 아래에서 MANIFEST_NOT_FOUND).
                if let Err(PathIssue::Unsafe(r)) = safe_fs_path(&dir) {
                    out.push(uninspectable(browser, &pname, id, r));
                    continue;
                }
                let vdir = if dir.join("manifest.json").is_file() { Ok(Some(dir.clone())) } else { latest_version_dir(&dir) };
                let vdir = match vdir {
                    Ok(Some(d)) => d,
                    Ok(None) => {
                        out.push(uninspectable(browser, &pname, id, "MANIFEST_NOT_FOUND"));
                        continue;
                    }
                    Err(reason) => {
                        out.push(uninspectable(browser, &pname, id, reason));
                        continue;
                    }
                };
                let Some(m) = read_json(&vdir.join("manifest.json")) else {
                    out.push(uninspectable(browser, &pname, id, "MANIFEST_UNREADABLE"));
                    continue;
                };
                let mut perms: Vec<String> = Vec::new();
                for key in ["permissions", "host_permissions"] {
                    if let Some(a) = m[key].as_array() {
                        perms.extend(a.iter().filter_map(|x| x.as_str().map(String::from)));
                    }
                }
                if let Some(cs) = m["content_scripts"].as_array() {
                    for c in cs {
                        if let Some(a) = c["matches"].as_array() {
                            perms.extend(a.iter().filter_map(|x| x.as_str().map(String::from)));
                        }
                    }
                }
                // 사용자가 나중에 허용한 선택 권한까지 합쳐 위험 조합을 본다
                perms.extend(s["recorded"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)));
                let broad = perms.iter().any(|p| is_broad_host(p));
                let sensitive: Vec<String> = perms.iter().filter(|p| SENSITIVE.contains(&p.as_str()) || is_broad_host(p)).cloned().collect::<std::collections::BTreeSet<_>>().into_iter().collect();
                let risky = broad && perms.iter().any(|p| SENSITIVE.contains(&p.as_str()));
                out.push(json!({
                    "kind": "browser-extension", "browser": browser, "profile": pname, "id": id, "name": localized_name(&vdir, &m),
                    "version": m["version"], "sensitivePermissions": sensitive, "status": if risky { "caution" } else { "ok" },
                    "code": if risky { Value::from("EXTENSION_OVER_PRIVILEGED") } else { Value::Null },
                }));
            }
        }
    }
    out
}

/// 기존 pc-audit 결과(checks)를 4상태로 맞춘다.
pub fn map_pc_audit(pc: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    if let Some(checks) = pc.get("checks").and_then(Value::as_array) {
        for c in checks {
            let st = match c.get("status").and_then(Value::as_str).unwrap_or("") {
                "ok" | "pass" | "good" => "ok",
                "warn" | "warning" | "caution" => "caution",
                "fail" | "danger" | "bad" | "critical" => "danger",
                _ => "unknown",
            };
            let mut v = c.clone();
            v["status"] = json!(st);
            v["kind"] = json!("pc-audit");
            out.push(v);
        }
    }
    out
}

fn rejected_root(browser: &Value, reason: &str) -> Value {
    json!({
        "kind": "browser-extension", "browser": browser, "profile": Value::Null, "id": Value::Null, "name": Value::Null,
        "status": "unknown", "code": "EXTENSION_UNINSPECTABLE", "reason": reason,
    })
}

/// 요청 루트의 문자열 검사: 로컬 드라이브 절대 경로 + (Windows) 예약 장치명 · ADS · 와일드카드 등 `pathsafe::lexical_check`.
/// 링크 · 네트워크 드라이브 · 자리표시는 열거 직전 `safe_fs_path`가 본다.
fn lexical_root(ud: &str, p: &Path) -> Result<(), &'static str> {
    local_drive_path(p).map_err(|_| "UNSAFE_ROOT")?;
    #[cfg(windows)]
    shield_core::pathsafe::lexical_check(ud).map_err(|_| "UNSAFE_ROOT")?;
    let _ = ud;
    Ok(())
}

type Roots = (Vec<(String, PathBuf)>, Vec<Value>);

/// 요청의 `roots`(없으면 기본 브라우저 폴더). 로컬 드라이브 절대 경로가 아닌 `userData`는 걸러서 「확인하지 못함」 행으로 돌려준다.
/// `roots`가 있는데 배열이 아니면 부르는 쪽이 고른 범위를 무시하고 기본 폴더를 훑지 않고 `INVALID_ARGUMENT`.
fn request_roots(req: &Value) -> Result<Roots, &'static str> {
    let Some(roots) = req.get("roots") else { return Ok((default_roots(), vec![])) };
    let a = roots.as_array().ok_or("INVALID_ARGUMENT")?;
    let mut roots = Vec::new();
    let mut rejected = Vec::new();
    for r in a {
        let (Some(browser), Some(ud)) = (r["browser"].as_str(), r["userData"].as_str()) else {
            rejected.push(rejected_root(&r["browser"], "INVALID_ROOT"));
            continue;
        };
        let p = PathBuf::from(ud);
        let check = if ud.is_empty() || !p.is_absolute() { Err("INVALID_ROOT") } else { lexical_root(ud, &p) };
        match check {
            Ok(()) => roots.push((browser.to_string(), p)),
            Err(reason) => rejected.push(rejected_root(&json!(browser), reason)),
        }
    }
    Ok((roots, rejected))
}

pub fn dispatch(op: &str, req: &Value) -> Option<Value> {
    Some(match op {
        #[cfg(windows)]
        "host-av" => match query_antivirus() {
            Ok(v) => json!({ "ok": true, "products": v.iter().map(AvProduct::to_json).collect::<Vec<_>>() }),
            Err(e) => json!({ "ok": false, "error": "SECURITY_CENTER_UNAVAILABLE", "detail": e }),
        },
        "host-browser-ext" => {
            let (roots, mut extensions) = match request_roots(req) {
                Ok(r) => r,
                Err(e) => return Some(shield_core::util::err(e)),
            };
            extensions.extend(scan_extensions(&roots));
            json!({ "ok": true, "extensions": extensions })
        }
        #[cfg(windows)]
        "host-scan" => {
            let started = std::time::Instant::now();
            // 형식 오류는 다른 점검을 시작하기 전에 돌려준다
            let (roots, rejected) = match request_roots(req) {
                Ok(r) => r,
                Err(e) => return Some(shield_core::util::err(e)),
            };
            let mut items = map_pc_audit(req.get("pcAudit").unwrap_or(&Value::Null));
            match query_antivirus() {
                Ok(v) if v.is_empty() => items.push(json!({ "kind": "antivirus", "status": "caution", "code": "NO_ANTIVIRUS_REGISTERED" })),
                Ok(v) => {
                    let any_on = v.iter().any(|p| p.realtime_on());
                    for p in &v {
                        let mut j = p.to_json();
                        // 다른 백신이 켜져 있으면 꺼진 Defender를 경고하지 않는다(공존 오탐 0)
                        if !p.realtime_on() && any_on {
                            j["status"] = json!("ok");
                            j["note"] = json!("another-antivirus-active");
                        }
                        items.push(j);
                    }
                }
                Err(_) => items.push(json!({ "kind": "antivirus", "status": "unknown", "code": "SECURITY_CENTER_UNAVAILABLE" })),
            }
            if req.get("includeBrowserExt").and_then(Value::as_bool).unwrap_or(true) {
                items.extend(rejected);
                items.extend(scan_extensions(&roots));
            }
            let signal = shield_core::signal::summarize(&items, req.get("bundleStale").and_then(Value::as_bool).unwrap_or(false));
            json!({ "ok": true, "items": items, "signal": signal, "elapsedMs": started.elapsed().as_millis() as u64 })
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn product_state_decode() {
        let d = AvProduct { name: "Defender".into(), state: 0x061100 };
        assert!(d.realtime_on() && d.up_to_date());
        let off = AvProduct { name: "x".into(), state: 0x060110 };
        assert!(!off.realtime_on() && !off.up_to_date());
    }
    #[cfg(windows)]
    #[test]
    fn security_center_query_runs() {
        // 실제 기기 조회(읽기 전용). 결과가 비어 있어도 오류 없이 돌아와야 한다.
        assert!(query_antivirus().is_ok());
    }

    #[test]
    fn active_state_rules() {
        assert!(is_active(&json!({})));
        assert!(is_active(&json!({"state": 1, "disable_reasons": []})));
        assert!(is_active(&json!({"disable_reasons": 0})));
        assert!(!is_active(&json!({"state": 1, "disable_reasons": [1]})));
        assert!(!is_active(&json!({"disable_reasons": 8192})));
        assert!(!is_active(&json!({"state": 0})));
    }

    #[test]
    fn numeric_version_order() {
        let mut v = vec!["1.9.0_0", "1.10.0_0", "1.10.0_1", "abc", "2"];
        v.sort_by_key(|a| version_key(a));
        assert_eq!(v, vec!["abc", "1.9.0_0", "1.10.0_0", "1.10.0_1", "2"]);
    }

    #[test]
    fn extensions_by_profile_settings() {
        let root = std::env::temp_dir().join(format!("shield-host-ext-{}", shield_core::util::random_hex(6)));
        let prof = root.join("Default");
        let ext = prof.join("Extensions");
        let mk = |id: &str, ver: &str, perms: Value| {
            let d = ext.join(id).join(ver);
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("manifest.json"), serde_json::to_vec(&json!({"name": id, "version": ver, "permissions": perms})).unwrap()).unwrap();
        };
        // 숫자 비교라면 1.10.0이 최신(문자열 정렬이면 1.9.0을 고른다).
        mk("aaa", "1.9.0_0", json!(["cookies", "<all_urls>"]));
        mk("aaa", "1.10.0_0", json!(["storage"]));
        mk("bbb", "1.0.0_0", json!(["cookies", "<all_urls>"]));
        mk("orphan", "1.0.0_0", json!(["cookies", "<all_urls>"]));
        fs::write(
            prof.join("Preferences"),
            serde_json::to_vec(&json!({"extensions": {"settings": {
                "aaa": {"state": 1},
                "bbb": {"disable_reasons": [1]},
                "ccc": {"location": 1},
                "comp": {"location": 5}
            }}}))
            .unwrap(),
        )
        .unwrap();
        let r = scan_extensions(&[("Chrome".into(), root.clone())]);
        let by = |id: &str| r.iter().find(|x| x["id"] == id).cloned();
        assert_eq!(by("aaa").unwrap()["version"], "1.10.0_0");
        assert_eq!(by("aaa").unwrap()["status"], "ok");
        assert!(by("bbb").is_none(), "비활성 확장");
        assert!(by("orphan").is_none(), "설정에 없는 폴더");
        assert!(by("comp").is_none(), "내장 확장");
        assert_eq!(by("ccc").unwrap()["code"], "EXTENSION_UNINSPECTABLE");
        assert_eq!(by("ccc").unwrap()["status"], "unknown");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn id_and_locale_single_component_only() {
        assert!(single_name("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        assert!(single_name("en_US"));
        for bad in ["", "..", ".", "a/b", "a\\b", "\\\\server\\share", "//server/share", "C:x", "a:b", "CON", "nul.txt", "x\0"] {
            assert!(!single_name(bad), "{bad:?}");
        }
        let prof = Path::new("C:\\p\\Default");
        assert_eq!(ext_dir(prof, "..", &json!({})), Err("INVALID_ID"));
        assert_eq!(ext_dir(prof, "\\\\server\\share", &json!({})), Err("INVALID_ID"));
        assert!(ext_dir(prof, "abc", &json!({})).unwrap().ends_with("abc"));
        // 이상한 default_locale은 무시하고 ko·en만 본다(범위 밖 폴더를 읽지 않는다).
        let root = std::env::temp_dir().join(format!("shield-host-loc-{}", shield_core::util::random_hex(6)));
        let ext = root.join("ext");
        fs::create_dir_all(root.join("_locales").join("evil")).unwrap();
        fs::write(root.join("_locales").join("evil").join("messages.json"), br#"{"appName":{"message":"EVIL"}}"#).unwrap();
        fs::create_dir_all(ext.join("_locales").join("en")).unwrap();
        fs::write(ext.join("_locales").join("en").join("messages.json"), br#"{"appName":{"message":"Good"}}"#).unwrap();
        let m = json!({"name": "__MSG_appName__", "default_locale": "../../_locales/evil"});
        assert_eq!(localized_name(&ext, &m), "Good");
        let m = json!({"name": "__MSG_appName__", "default_locale": ".."});
        assert_eq!(localized_name(&ext, &m), "Good");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn ext_dir_and_roots_must_be_local_drive_paths() {
        let prof = Path::new("C:\\p\\Default");
        assert_eq!(ext_dir(prof, "a", &json!({"path": "\\\\server\\share\\ext"})), Err("REMOTE_PATH"));
        assert_eq!(ext_dir(prof, "a", &json!({"path": "//server/share/ext"})), Err("REMOTE_PATH"));
        assert_eq!(ext_dir(prof, "a", &json!({"path": "../../x"})), Err("INVALID_PATH"));
        assert_eq!(ext_dir(prof, "a", &json!({"path": "a/../../x"})), Err("INVALID_PATH"));
        assert!(ext_dir(prof, "a", &json!({"path": "a/1.0_0"})).is_ok());
        #[cfg(windows)]
        {
            assert_eq!(ext_dir(prof, "a", &json!({"path": "\\\\.\\PhysicalDrive0"})), Err("REMOTE_PATH"));
            assert_eq!(ext_dir(prof, "a", &json!({"path": "\\\\?\\UNC\\server\\share"})), Err("REMOTE_PATH"));
            assert_eq!(ext_dir(prof, "a", &json!({"path": "C:\\x\\..\\..\\y"})), Err("INVALID_PATH"));
            assert_eq!(ext_dir(prof, "a", &json!({"path": "D:rel"})), Err("INVALID_PATH"));
            assert_eq!(ext_dir(prof, "a", &json!({"path": "C:\\unpacked"})), Ok(PathBuf::from("C:\\unpacked")));
            assert!(ext_dir(prof, "a", &json!({"path": "\\\\?\\C:\\unpacked"})).is_ok());
        }
        let ok_root = if cfg!(windows) { "C:\\Users\\x\\User Data" } else { "/home/x/.config/chrome" };
        let (roots, rejected) = request_roots(&json!({"roots": [
            {"browser": "Chrome", "userData": ok_root},
            {"browser": "Edge", "userData": "\\\\server\\share\\User Data"},
            {"browser": "Whale", "userData": "relative\\dir"},
            {"browser": "Brave"}
        ]})).unwrap();
        assert_eq!(roots.len(), 1);
        assert_eq!(rejected.len(), 3, "{rejected:?}");
        assert!(rejected.iter().all(|r| r["status"] == "unknown" && r["code"] == "EXTENSION_UNINSPECTABLE"));
        assert_eq!(rejected[0]["reason"], "UNSAFE_ROOT");
        #[cfg(windows)]
        {
            let (roots, rejected) = request_roots(&json!({"roots": [{"browser": "Edge", "userData": "C:\\a\\..\\..\\b"}, {"browser": "Edge", "userData": "\\\\.\\C:\\x"}]})).unwrap();
            assert!(roots.is_empty());
            assert!(rejected.iter().all(|r| r["reason"] == "UNSAFE_ROOT"), "{rejected:?}");
        }
        // host-browser-ext 응답에도 거부한 루트가 「확인하지 못함」으로 나온다.
        let r = dispatch("host-browser-ext", &json!({"roots": [{"browser": "Edge", "userData": "\\\\server\\share"}]})).unwrap();
        assert_eq!(r["extensions"][0]["reason"], "UNSAFE_ROOT");
    }

    #[test]
    fn unreadable_settings_reported_unknown() {
        let root = std::env::temp_dir().join(format!("shield-host-set-{}", shield_core::util::random_hex(6)));
        let prof = root.join("Default");
        fs::create_dir_all(&prof).unwrap();
        // 구문 오류 Preferences, 32 MiB 초과 Secure Preferences
        fs::write(prof.join("Preferences"), b"{ not json").unwrap();
        let f = fs::File::create(prof.join("Secure Preferences")).unwrap();
        f.set_len(MAX_JSON_BYTES + 1).unwrap();
        drop(f);
        let r = scan_extensions(&[("Chrome".into(), root.clone())]);
        let rows: Vec<(String, String)> = r.iter().map(|x| (x["file"].as_str().unwrap_or("").to_string(), x["reason"].as_str().unwrap_or("").to_string())).collect();
        assert!(rows.contains(&("Preferences".into(), "SETTINGS_PARSE_FAILED".into())), "{r:?}");
        assert!(rows.contains(&("Secure Preferences".into(), "SETTINGS_TOO_LARGE".into())), "{r:?}");
        assert!(r.iter().all(|x| x["status"] == "unknown" && x["code"] == "EXTENSION_UNINSPECTABLE" && x["id"].is_null()));
        // 폴더라서 못 읽는 설정도 「확인하지 못함」.
        fs::remove_file(prof.join("Preferences")).unwrap();
        fs::remove_file(prof.join("Secure Preferences")).unwrap();
        fs::create_dir_all(prof.join("Preferences")).unwrap();
        let r = scan_extensions(&[("Chrome".into(), root.clone())]);
        assert_eq!(r.len(), 1, "{r:?}");
        assert_eq!(r[0]["reason"], "SETTINGS_UNREADABLE");
        // 없는 설정 파일은 오류가 아니다.
        fs::remove_dir_all(prof.join("Preferences")).unwrap();
        assert!(scan_extensions(&[("Chrome".into(), root.clone())]).is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn roots_must_be_an_array() {
        for roots in [json!({"browser": "Chrome", "userData": "C:\\x"}), json!("C:\\x"), json!(1), Value::Null] {
            let r = dispatch("host-browser-ext", &json!({ "roots": roots })).unwrap();
            assert_eq!(r["ok"], false, "{roots}");
            assert_eq!(r["error"], "INVALID_ARGUMENT", "{roots}");
            #[cfg(windows)]
            assert_eq!(dispatch("host-scan", &json!({ "roots": roots })).unwrap()["error"], "INVALID_ARGUMENT", "{roots}");
        }
        assert_eq!(dispatch("host-browser-ext", &json!({ "roots": [] })).unwrap()["extensions"], json!([]));
    }

    #[test]
    fn broad_host_variants() {
        for p in ["<all_urls>", "*://*/*", "http://*/*", "https://*/*", "file:///*", "https://*/", "http://*/", "*://*/", "https://*", "*://*:*/*", "https://*/*.js", "HTTPS://*/*"] {
            assert!(is_broad_host(p), "{p}");
        }
        for p in ["https://example.com/*", "https://*.example.com/*", "*://*.naver.com/", "cookies", "file:///C:/x", "chrome://favicon/", "https://*/login", ""] {
            assert!(!is_broad_host(p), "{p}");
        }
    }

    #[test]
    fn granted_optional_permissions_count() {
        let root = std::env::temp_dir().join(format!("shield-host-opt-{}", shield_core::util::random_hex(6)));
        let prof = root.join("Default");
        for id in ["act", "grant", "split", "plain"] {
            let d = prof.join("Extensions").join(id).join("1.0.0_0");
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("manifest.json"), serde_json::to_vec(&json!({"name": id, "version": "1.0.0", "permissions": ["storage"], "optional_permissions": ["cookies"], "optional_host_permissions": ["https://*/*"]})).unwrap()).unwrap();
        }
        let write = |f: &str, v: Value| fs::write(prof.join(f), serde_json::to_vec(&json!({"extensions": {"settings": v}})).unwrap()).unwrap();
        write("Preferences", json!({
            "act": {"state": 1, "active_permissions": {"api": ["storage", "cookies"], "explicit_host": ["https://*/*"]}},
            "split": {"state": 1, "granted_permissions": {"explicit_host": ["https://example.com/*"]}},
            "plain": {"state": 1, "active_permissions": {"api": ["storage"]}}
        }));
        write("Secure Preferences", json!({
            "grant": {"state": 1, "granted_permissions": {"api": [{"cookies": {}}], "scriptable_host": ["<all_urls>"]}},
            "split": {"state": 1, "granted_permissions": {"explicit_host": ["*://*/"]}, "active_permissions": {"api": ["cookies"]}}
        }));
        let r = scan_extensions(&[("Chrome".into(), root.clone())]);
        let by = |id: &str| r.iter().find(|x| x["id"] == id).cloned().unwrap();
        for id in ["act", "grant", "split"] {
            assert_eq!(by(id)["code"], "EXTENSION_OVER_PRIVILEGED", "{}", by(id));
            assert!(by(id)["sensitivePermissions"].as_array().unwrap().contains(&json!("cookies")), "{}", by(id));
        }
        assert_eq!(by("plain")["status"], "ok");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unreadable_profile_roots_are_reported_unknown() {
        let base = std::env::temp_dir().join(format!("shield-host-root-{}", shield_core::util::random_hex(6)));
        fs::create_dir_all(base.join("data")).unwrap();
        // 폴더로 열거할 수 없는 루트(파일)와 프로필
        fs::write(base.join("file"), b"x").unwrap();
        fs::write(base.join("data").join("Default"), b"x").unwrap();
        fs::create_dir_all(base.join("data").join("Profile 1").join("Extensions")).unwrap();
        // 확장 폴더 자리에 파일이 있어 버전 폴더를 열거할 수 없는 경우
        fs::write(base.join("data").join("Profile 1").join("Extensions").join("bad"), b"x").unwrap();
        fs::write(base.join("data").join("Profile 1").join("Preferences"), br#"{"extensions":{"settings":{"bad":{"state":1}}}}"#).unwrap();
        let r = scan_extensions(&[("Chrome".into(), base.join("file")), ("Edge".into(), base.join("data")), ("Whale".into(), base.join("none"))]);
        assert!(r.iter().all(|x| x["status"] == "unknown" && x["code"] == "EXTENSION_UNINSPECTABLE"), "{r:?}");
        let has = |b: &str, reason: &str| r.iter().any(|x| x["browser"] == b && x["reason"] == reason);
        assert!(has("Chrome", "PROFILE_ROOT_UNREADABLE"), "{r:?}");
        assert!(has("Edge", "PROFILE_UNREADABLE"), "{r:?}");
        assert!(has("Edge", "EXTENSION_DIR_UNREADABLE"), "{r:?}");
        assert_eq!(r.len(), 3, "설치하지 않은 브라우저(없는 폴더)는 보고하지 않는다: {r:?}");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn secure_preferences_replaces_entry_and_tombstones_are_skipped() {
        let root = std::env::temp_dir().join(format!("shield-host-tomb-{}", shield_core::util::random_hex(6)));
        let prof = root.join("Default");
        let d = prof.join("Extensions").join("live").join("1.0.0_0");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("manifest.json"), serde_json::to_vec(&json!({"name": "live", "version": "1.0.0", "permissions": ["storage"]})).unwrap()).unwrap();
        let write = |f: &str, v: Value| fs::write(prof.join(f), serde_json::to_vec(&json!({"extensions": {"settings": v}})).unwrap()).unwrap();
        write("Preferences", json!({
            // 옛 Preferences에 남은 위험 권한 · 원격 경로는 Secure Preferences 항목이 있으면 섞이지 않는다
            "live": {"state": 1, "path": "\\\\server\\share\\ext", "active_permissions": {"api": ["cookies"], "explicit_host": ["<all_urls>"]}},
            "gone": {"state": 1, "location": 1},
            "ghost": {"active_permissions": {"api": ["storage"]}}
        }));
        write("Secure Preferences", json!({
            "live": {"state": 1, "location": 1, "path": "live\\1.0.0_0"},
            // 사용자가 지운 외부 설치 확장의 흔적
            "gone": {"external_uninstall": true},
            "acked": {"ack_external": true, "location": 3, "state": 1},
            "empty": {}
        }));
        let r = scan_extensions(&[("Chrome".into(), root.clone())]);
        let _ = fs::remove_dir_all(&root);
        assert_eq!(r.len(), 1, "{r:?}");
        assert_eq!(r[0]["id"], "live");
        assert_eq!(r[0]["status"], "ok", "{r:?}");
        assert!(r[0]["sensitivePermissions"].as_array().unwrap().is_empty(), "{r:?}");
        assert!(r.iter().all(|x| x["reason"] != "MANIFEST_NOT_FOUND"));
        assert!(is_tombstone(&json!({})));
        assert!(is_tombstone(&json!({"external_uninstall": true, "state": 1, "location": 1})));
        assert!(!is_tombstone(&json!({"state": 1})));
        assert!(!is_tombstone(&json!({"location": 1})));
    }

    #[cfg(windows)]
    fn make_junction(link: &Path, target: &Path) {
        use std::os::windows::fs::OpenOptionsExt;
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT};
        use windows_sys::Win32::System::IO::DeviceIoControl;
        const FSCTL_SET_REPARSE_POINT: u32 = 0x0009_00A4;
        fs::create_dir_all(link).unwrap();
        let sub: Vec<u16> = format!(r"\??\{}", target.to_string_lossy()).encode_utf16().collect();
        let print: Vec<u16> = target.to_string_lossy().encode_utf16().collect();
        let mut names = sub.clone();
        names.push(0);
        names.extend_from_slice(&print);
        names.push(0);
        let mut b: Vec<u8> = Vec::new();
        b.extend_from_slice(&shield_core::pathsafe::IO_REPARSE_TAG_MOUNT_POINT.to_le_bytes());
        b.extend_from_slice(&((8 + names.len() * 2) as u16).to_le_bytes());
        b.extend_from_slice(&0u16.to_le_bytes());
        for v in [0, sub.len() * 2, (sub.len() + 1) * 2, print.len() * 2] {
            b.extend_from_slice(&(v as u16).to_le_bytes());
        }
        for w in &names {
            b.extend_from_slice(&w.to_le_bytes());
        }
        let d = fs::OpenOptions::new().write(true).custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT).open(link).unwrap();
        let mut ret = 0u32;
        let ok = unsafe { DeviceIoControl(d.as_raw_handle() as _, FSCTL_SET_REPARSE_POINT, b.as_ptr() as _, b.len() as u32, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) };
        assert_ne!(ok, 0, "FSCTL_SET_REPARSE_POINT failed: {:?}", std::io::Error::last_os_error());
    }

    #[cfg(windows)]
    #[test]
    fn links_placeholders_and_reserved_names_fail_closed() {
        use windows_sys::Win32::Storage::FileSystem::SetFileAttributesW;
        let base = std::env::temp_dir().join(format!("shield-host-safe-{}", shield_core::util::random_hex(6)));
        let real = base.join("real");
        let prof = real.join("Default");
        let d = prof.join("Extensions").join("aaa").join("1.0.0_0");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("manifest.json"), br#"{"name":"aaa","version":"1.0.0","permissions":["storage"]}"#).unwrap();
        let elsewhere = base.join("elsewhere");
        let ed = elsewhere.join("1.0.0_0");
        fs::create_dir_all(&ed).unwrap();
        fs::write(ed.join("manifest.json"), br#"{"name":"bbb","version":"1.0.0","permissions":["storage"]}"#).unwrap();
        fs::write(prof.join("Preferences"), br#"{"extensions":{"settings":{"aaa":{"state":1},"bbb":{"state":1,"path":"bbb"}}}}"#).unwrap();
        // 확장 폴더 자리의 정션(원격 UNC를 가리킬 수도 있는 링크) → 열거하지 않고 UNSAFE_PATH
        make_junction(&prof.join("Extensions").join("bbb"), &elsewhere);
        // userData 루트 자체가 정션인 경우
        let linked_root = base.join("linked");
        make_junction(&linked_root, &real);
        let r = scan_extensions(&[("Chrome".into(), real.clone()), ("Edge".into(), linked_root.clone())]);
        let chrome: Vec<&Value> = r.iter().filter(|x| x["browser"] == "Chrome").collect();
        assert!(chrome.iter().any(|x| x["id"] == "aaa" && x["status"] == "ok"), "{r:?}");
        assert!(chrome.iter().any(|x| x["id"] == "bbb" && x["status"] == "unknown" && x["reason"] == "UNSAFE_PATH"), "{r:?}");
        let edge: Vec<&Value> = r.iter().filter(|x| x["browser"] == "Edge").collect();
        assert_eq!(edge.len(), 1, "{r:?}");
        assert_eq!(edge[0]["reason"], "UNSAFE_ROOT");
        // 설정 파일이 클라우드 자리표시면 열지 않는다(열면 내려받기가 일어난다)
        let prefs = prof.join("Preferences");
        let w = shield_core::util::wide(&prefs.to_string_lossy());
        assert_ne!(unsafe { SetFileAttributesW(w.as_ptr(), shield_core::pathsafe::FILE_ATTRIBUTE_OFFLINE) }, 0);
        let pr = read_json_checked(&prefs);
        unsafe { SetFileAttributesW(w.as_ptr(), 0x80) };
        assert_eq!(pr, Err("SETTINGS_UNSAFE_PATH"));
        // 없는 파일은 여전히 오류가 아니다
        assert_eq!(read_json_checked(&prof.join("Secure Preferences")), Ok(None));
        // 예약 장치명 · ADS 표기 루트는 요청 단계에서 거부
        let (roots, rejected) = request_roots(&json!({"roots": [
            {"browser": "Chrome", "userData": "C:\\x\\CON"},
            {"browser": "Edge", "userData": "C:\\x\\nul.txt\\User Data"},
            {"browser": "Whale", "userData": "C:\\x\\a:stream"}
        ]})).unwrap();
        assert!(roots.is_empty(), "{roots:?}");
        assert!(rejected.iter().all(|x| x["reason"] == "UNSAFE_ROOT"), "{rejected:?}");
        assert_eq!(safe_fs_path(&base.join("nope")), Err(PathIssue::Missing));
        // 정션 아래 파일도 조상 검사에서 걸린다
        assert!(matches!(safe_fs_path(&linked_root.join("Default").join("Preferences")), Err(PathIssue::Unsafe(_))));
        let _ = fs::remove_dir(prof.join("Extensions").join("bbb"));
        let _ = fs::remove_dir(&linked_root);
        let _ = fs::remove_dir_all(&base);
    }
}
