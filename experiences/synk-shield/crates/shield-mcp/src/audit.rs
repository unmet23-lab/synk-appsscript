//! MCP 설정 정적 감사 3종(평문 비밀키, 민감 경로 마운트, 무버전 원격 실행)과 HTTP 주소 자격 증명 검사.
//! 서버를 한 번도 실행하지 않는다.
use crate::{key, servers::ServerDef};
use regex::Regex;
use serde_json::{json, Value};
use shield_pii::secrets;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// 제외 해시 대조 때 읽는 실행 엔트리 파일 상한.
pub const MAX_ENTRY_BYTES: u64 = 64 * 1024 * 1024;

fn secret_name(k: &str) -> bool {
    let u = k.to_ascii_uppercase();
    ["KEY", "TOKEN", "SECRET", "PASSWORD", "PASSWD", "PWD", "CREDENTIAL", "AUTH", "SIG", "SESSION"].iter().any(|w| u.contains(w))
}

fn ref_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"\$\{[A-Za-z_][A-Za-z0-9_:\-]*\}|\$[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_][A-Za-z0-9_()]*%|\{\{[^}]*\}\}|\$\{\{[^}]*\}\}").unwrap_or_else(|_| unreachable!()))
}

/// 환경변수 참조나 자리표시라 평문 비밀이 아닌 값. 문자열 안의 `${VAR}`·`%VAR%` 치환도 인식한다
/// (`Bearer ${API_TOKEN}`은 평문 비밀이 아니다).
fn reference_or_placeholder(v: &str) -> bool {
    let t = v.trim();
    let l = t.to_ascii_lowercase();
    if t.len() < 8 || t.starts_with('<') || ["your", "xxxx", "example", "placeholder", "changeme", "replace", "dummy", "env:"].iter().any(|w| l.contains(w)) {
        return true;
    }
    let stripped = ref_re().replace_all(t, "");
    if stripped.len() == t.len() {
        return false;
    }
    let mut rest = stripped.trim();
    for scheme in ["bearer", "basic", "token", "apikey", "api-key"] {
        // 바이트 위치로 자르면 한글 같은 다바이트 글자 중간에서 panic이 난다: get()으로 경계를 확인한다.
        if rest.get(..scheme.len()).is_some_and(|p| p.eq_ignore_ascii_case(scheme)) {
            rest = rest.get(scheme.len()..).unwrap_or("").trim_start_matches([':', '=', ' ']);
            break;
        }
    }
    rest.trim().len() < 8
}

fn finding(code: &str, severity: &str, detail: String) -> Value {
    json!({ "code": code, "severity": severity, "detail": detail })
}

fn check_secret_value(where_: &str, name: Option<&str>, v: &str, out: &mut Vec<Value>) {
    let hits = secrets::find(v);
    if let Some(h) = hits.first() {
        out.push(finding("MCP_PLAINTEXT_SECRET", "danger", format!("{where_}에 {}가 평문으로 들어 있습니다 ({})", h.label, secrets::mask_preview(v.get(h.start..h.end).unwrap_or("")))));
        return;
    }
    if name.is_some_and(secret_name) && !reference_or_placeholder(v) {
        out.push(finding("MCP_PLAINTEXT_SECRET", "danger", format!("{where_}에 비밀값이 평문으로 들어 있습니다 ({})", secrets::mask_preview(v))));
    }
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            if let Some(h) = s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(h);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// HTTP 방식 서버 주소의 사용자 정보(`user:pass@`)와 자격 증명 쿼리. 원문 주소·비밀값은 결과에 남기지 않는다.
fn check_url(url: &str, out: &mut Vec<Value>) {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    let auth_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..auth_end];
    if let Some((userinfo, _)) = authority.rsplit_once('@') {
        if !userinfo.is_empty() && !reference_or_placeholder(&pct_decode(userinfo)) {
            out.push(finding("MCP_PLAINTEXT_SECRET", "danger", "AI 도구 주소에 계정 정보가 평문으로 들어 있습니다".into()));
        }
    }
    let tail = &rest[auth_end..];
    let query = tail.split_once('?').map(|(_, q)| q.split('#').next().unwrap_or("")).unwrap_or("");
    for pair in query.split('&').filter(|p| !p.is_empty()) {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        let (k, v) = (pct_decode(k), pct_decode(v));
        let hit = !secrets::find(&v).is_empty() || (secret_name(&k) && !v.is_empty() && !reference_or_placeholder(&v));
        if hit {
            out.push(finding("MCP_PLAINTEXT_SECRET", "danger", format!("AI 도구 주소의 {} 값에 비밀값이 평문으로 들어 있습니다", k.chars().take(40).collect::<String>())));
        }
    }
    if out.iter().all(|f| f["code"] != "MCP_PLAINTEXT_SECRET") && !secrets::find(url).is_empty() {
        out.push(finding("MCP_PLAINTEXT_SECRET", "danger", "AI 도구 주소에 비밀값이 평문으로 들어 있습니다".into()));
    }
}

fn looks_path(a: &str) -> bool {
    let b = a.as_bytes();
    a.starts_with('~') || a.starts_with('/') || a.starts_with('%') || a.starts_with('$') || a.contains('\\') || (b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':')
}

fn sensitive_path(a: &str, home: Option<&str>) -> Option<&'static str> {
    let n = a.replace('\\', "/").trim_end_matches('/').to_ascii_lowercase();
    let b = n.as_bytes();
    if n.is_empty() && a.starts_with('/') || (b.len() == 2 && b[1] == b':') {
        return Some("danger");
    }
    if matches!(n.as_str(), "~" | "%userprofile%" | "$home" | "${home}" | "/users" | "c:/users") {
        return Some("danger");
    }
    if let Some(h) = home {
        if n == h.replace('\\', "/").trim_end_matches('/').to_ascii_lowercase() {
            return Some("danger");
        }
    }
    if [".ssh", ".aws", ".gnupg", ".kube", ".docker", ".config/gcloud", ".azure", ".git-credentials", ".npmrc", "login data", "/credentials"].iter().any(|s| n.contains(s)) {
        return Some("danger");
    }
    if ["appdata", "/library/keychains", "/etc"].iter().any(|s| n.contains(s)) {
        return Some("caution");
    }
    None
}

/// 버전 문자열이 정확히 하나의 판을 가리키는지.
fn exact_version(v: &str, python: bool) -> bool {
    let v = v.trim();
    if v.is_empty() || v.contains(['*', '^', '~', '>', '<', '|', ' ', ',', '!']) {
        return false;
    }
    let v = v.strip_prefix('v').unwrap_or(v);
    if !v.starts_with(|c: char| c.is_ascii_digit()) {
        return false; // latest · next · beta 같은 태그
    }
    let core = v.split(['-', '+']).next().unwrap_or("");
    let segs: Vec<&str> = core.split('.').collect();
    if python {
        // PEP 440: 1.0, 2025.1.1, 1.0rc1, 1.0.post1
        return segs.iter().all(|s| !s.is_empty() && !s.eq_ignore_ascii_case("x") && s.starts_with(|c: char| c.is_ascii_digit()));
    }
    segs.len() >= 3 && segs.iter().all(|s| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit()))
}

/// 원격 URL 명세가 커밋으로 고정되었는지(`#<hex 7자 이상>`).
fn url_pinned(spec: &str) -> bool {
    spec.rsplit_once('#').is_some_and(|(_, frag)| {
        let f = frag.trim_start_matches("commit=");
        f.len() >= 7 && f.bytes().all(|c| c.is_ascii_hexdigit())
    })
}

fn is_remote_url(spec: &str) -> bool {
    let l = spec.to_ascii_lowercase();
    l.contains("://") || l.starts_with("git+") || l.starts_with("github:") || l.starts_with("gitlab:") || l.starts_with("bitbucket:") || l.starts_with("git@")
}

/// 원격 패키지를 내려받아 바로 실행하는데 버전을 고정하지 않은 명세들(`--package`가 여러 번이면 하나하나 본다).
fn unpinned_remote(cmd: &str, args: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for s in key::all_specs(cmd, args).into_iter().filter_map(|(spec, python)| unpinned_spec(spec, python)) {
        if !out.contains(&s) {
            out.push(s);
        }
    }
    out
}

fn unpinned_spec(spec: String, python: bool) -> Option<String> {
    if spec.is_empty() || key::local_spec(&spec) {
        return None;
    }
    // PEP 508 `name @ https://…` 또는 그냥 원격 URL
    let url_part = spec.split_once(" @ ").map(|(_, u)| u.trim()).unwrap_or(&spec);
    if is_remote_url(url_part) && !spec.starts_with('@') {
        return if url_pinned(url_part) { None } else { Some(spec) };
    }
    let pinned = if python {
        if let Some(i) = spec.find("===") {
            !spec[i + 3..].trim().is_empty()
        } else if let Some(i) = spec.find("==") {
            exact_version(&spec[i + 2..], true)
        } else if spec.contains(['>', '<', '~', '!']) {
            false
        } else {
            spec.get(1..).and_then(|r| r.find('@')).is_some_and(|i| exact_version(&spec[i + 2..], true))
        }
    } else {
        let skip = usize::from(spec.starts_with('@'));
        match spec[skip..].rfind('@') {
            Some(i) => exact_version(&spec[skip + i + 1..], false),
            None => false,
        }
    };
    if pinned {
        None
    } else {
        Some(spec)
    }
}

/// 래퍼 실행 파일 이름(경로의 마지막 부분)이 정확히 `synk-shield-cli(.exe)`인지.
fn wrapper_exe(cmd: &str) -> bool {
    let base = cmd.rsplit(['\\', '/']).next().unwrap_or("").to_ascii_lowercase();
    base == "synk-shield-cli" || base == "synk-shield-cli.exe"
}

/// 래퍼 서브커맨드 뒤 `--` 앞에 올 수 있는 옵션(각각 값 하나, 한 번만). --host · --server는 반드시 있어야 한다.
const WRAP_OPTIONS: &[&str] = &["--host", "--server", "--state-dir"];

/// 래퍼 인자(`mcp-wrap-stdio --host h --server s [--state-dir d] -- 명령 …`)를 엄격히 확인하고 `--` 위치를 돌려준다.
fn wrapper_split(args: &[String]) -> Option<usize> {
    if !matches!(args.first().map(String::as_str), Some("mcp-wrap-stdio" | "mcp-wrap")) {
        return None;
    }
    let mut seen: Vec<&str> = Vec::new();
    let mut i = 1;
    loop {
        let a = args.get(i)?.as_str();
        if a == "--" {
            break;
        }
        let opt = WRAP_OPTIONS.iter().find(|o| **o == a)?;
        if seen.contains(opt) {
            return None;
        }
        let v = args.get(i + 1)?;
        if v.is_empty() || v == "--" {
            return None;
        }
        seen.push(opt);
        i += 2;
    }
    let ok = seen.contains(&"--host") && seen.contains(&"--server") && args.get(i + 1).is_some_and(|c| !c.is_empty());
    ok.then_some(i)
}

/// 래퍼(`synk-shield-cli mcp-wrap-stdio … -- 원래 명령`)로 감싼 항목이면 원래 명령을 꺼낸다.
/// 실행 파일 이름이 정확히 래퍼이고 서브커맨드 · 허용된 래퍼 옵션만 있을 때만 감싼 것으로 본다
/// (경로 일부에 `synk-shield-cli`가 들어간 다른 프로그램 · 알 수 없는 옵션은 감싼 것으로 보지 않는다).
pub fn unwrap_command(s: &ServerDef) -> (bool, String, Vec<String>) {
    if wrapper_exe(&s.command) {
        if let Some(i) = wrapper_split(&s.args) {
            return (true, s.args[i + 1].clone(), s.args[i + 2..].to_vec());
        }
    }
    (false, s.command.clone(), s.args.clone())
}

/// 감사할 모든 인자: 감싼 항목이면 래퍼 옵션(`--` 앞, 예: --state-dir 값)과 원래 명령의 인자.
fn audited_args(s: &ServerDef, wrapped: bool, args: &[String]) -> Vec<String> {
    if !wrapped {
        return args.to_vec();
    }
    let split = s.args.iter().position(|a| a == "--").unwrap_or(s.args.len());
    let mut all: Vec<String> = s.args[1..split].to_vec();
    all.extend(args.iter().cloned());
    all
}

/// 솔리오 자체 등록 항목 제외 조건: 신뢰된 로컬 설치 폴더 아래 실제 실행 엔트리 파일의 해시.
#[derive(Debug, Clone, Default)]
pub struct Exclusion {
    pub hashes: Vec<String>,
    /// 신뢰된 설치 루트(로컬 드라이브 절대 경로).
    pub roots: Vec<PathBuf>,
}

impl Exclusion {
    pub fn new(hashes: Vec<String>) -> Self {
        let mut roots = Vec::new();
        for var in ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
            if let Some(p) = std::env::var_os(var) {
                roots.push(PathBuf::from(p));
            }
        }
        if let Some(p) = std::env::var_os("LOCALAPPDATA") {
            roots.push(PathBuf::from(p).join("Programs"));
        }
        Self { hashes, roots }
    }
}

/// 드라이브 문자로 시작하는 로컬 절대 경로(UNC·장치 경로·상위 이동 금지).
fn local_abs(p: &str) -> bool {
    let b = p.as_bytes();
    b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/') && !p.split(['\\', '/']).any(|c| c == "..")
}

fn norm_lower(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

/// 실행 엔트리 파일: 명령 자체가 절대 경로면 그것, 아니면(node·python·deno·bun 등) 첫 위치 인자.
fn entry_file(cmd: &str, args: &[String]) -> Option<String> {
    let b = key::base_cmd(cmd);
    if matches!(b.as_str(), "node" | "python" | "python3" | "py" | "pythonw" | "deno" | "bun" | "electron") {
        let mut i = 0;
        while i < args.len() {
            let a = &args[i];
            if a == "run" && b == "deno" || a == "run" && b == "bun" {
                i += 1;
                continue;
            }
            if a.starts_with('-') {
                i += 1;
                continue;
            }
            return Some(a.clone());
        }
        return None;
    }
    local_abs(cmd).then(|| cmd.to_string())
}

/// 크기 제한 스트리밍 SHA-256. 링크·UNC·상한 초과는 None.
fn hash_entry(path: &str) -> Option<String> {
    let p = Path::new(path);
    let meta = std::fs::symlink_metadata(p).ok()?;
    if !meta.is_file() || meta.len() > MAX_ENTRY_BYTES {
        return None;
    }
    let f = std::fs::File::open(p).ok()?;
    let mut r = f.take(MAX_ENTRY_BYTES + 1);
    let mut h = <sha2::Sha256 as sha2::Digest>::new();
    let mut buf = vec![0u8; 1 << 16];
    let mut total = 0u64;
    loop {
        let n = r.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > MAX_ENTRY_BYTES {
            return None;
        }
        sha2::Digest::update(&mut h, &buf[..n]);
    }
    Some(shield_core::util::hex(&sha2::Digest::finalize(h)))
}

fn excluded_entry(cmd: &str, args: &[String], ex: &Exclusion) -> bool {
    if ex.hashes.is_empty() {
        return false;
    }
    let Some(entry) = entry_file(cmd, args) else { return false };
    if !local_abs(&entry) {
        return false;
    }
    let e = norm_lower(&entry);
    let trusted = ex.roots.iter().map(|r| norm_lower(&r.to_string_lossy())).any(|r| local_abs(&r) && e.starts_with(&format!("{r}\\")));
    if !trusted {
        return false;
    }
    hash_entry(&entry).is_some_and(|h| ex.hashes.iter().any(|x| x.eq_ignore_ascii_case(&h)))
}

pub fn audit_server(s: &ServerDef, home: Option<&str>, exclusion: &Exclusion) -> Value {
    let (wrapped, cmd, args) = unwrap_command(s);
    let sk = key::server_key(&s.host_id, &s.name, &cmd, &args);
    // 솔리오 자체 등록 항목: 신뢰된 설치 폴더의 실행 엔트리가 설치본 고정 해시와 같을 때만 원격 실행 검사를 뺀다.
    // 사용자가 넣은 env · headers · 민감 경로 · 인자 비밀값 검사는 그대로 한다.
    let excluded = excluded_entry(&cmd, &args, exclusion);
    let mut f = Vec::new();
    for (k, v) in &s.env {
        check_secret_value(&format!("환경변수 {k}"), Some(k), v, &mut f);
    }
    for (k, v) in &s.headers {
        check_secret_value(&format!("요청 머리글 {k}"), Some(k), v, &mut f);
    }
    if let Some(u) = &s.url {
        check_url(u, &mut f);
    }
    let mut prev: Option<&str> = None;
    // 래퍼 옵션(`--` 앞) 인자도 비밀값 · 민감 경로 검사에서 빼지 않는다.
    let all_args = audited_args(s, wrapped, &args);
    for a in &all_args {
        let (name, val) = match a.split_once('=') {
            Some((n, v)) if n.starts_with('-') => (Some(n), v),
            _ => (prev.filter(|p| p.starts_with('-')), a.as_str()),
        };
        let found = f.len();
        check_secret_value("실행 인자", name, val, &mut f);
        let secret = f.len() > found;
        if looks_path(val) {
            if let Some(sev) = sensitive_path(val, home) {
                f.push(finding("MCP_SENSITIVE_PATH", sev, format!("민감한 폴더를 AI 도구에 열어 두었습니다 ({})", if secret { secrets::mask_preview(val) } else { redact_secrets(val) })));
            }
        }
        prev = Some(a.as_str());
    }
    if !excluded {
        for pkg in unpinned_remote(&cmd, &args) {
            f.push(finding("MCP_UNPINNED_REMOTE_EXEC", "caution", format!("버전을 고정하지 않고 원격 패키지를 바로 실행합니다 ({})", redact_url(&pkg))));
        }
    }
    if s.url.is_some() && s.command.is_empty() {
        f.push(finding("MCP_HTTP_NOT_WRAPPED", "info", "HTTP 방식 AI 도구는 1단계 보호 대상이 아니라 설정만 확인했습니다.".into()));
    }
    json!({
        "hostId": s.host_id, "serverName": s.name, "serverKey": sk, "configPath": s.config_path,
        "transport": if s.url.is_some() && s.command.is_empty() { "http" } else { "stdio" },
        "wrapped": wrapped, "excluded": excluded, "findings": f,
    })
}

/// 결과에 남길 글에서 비밀키 꼴을 모두 가린다(경로 · 주소 조각 안에 든 토큰 포함).
fn redact_secrets(text: &str) -> String {
    let mut out = String::new();
    let mut at = 0;
    for h in secrets::find(text) {
        let (Some(before), Some(hit)) = (text.get(at..h.start.max(at)), text.get(h.start..h.end)) else { continue };
        if h.start < at {
            continue;
        }
        out.push_str(before);
        out.push_str(&secrets::mask_preview(hit));
        at = h.end;
    }
    out.push_str(text.get(at..).unwrap_or(""));
    out
}

/// 결과에 남길 패키지 명세: URL이면 사용자 정보와 쿼리를 지우고, 남은 글의 비밀키 꼴도 가린다.
fn redact_url(spec: &str) -> String {
    let Some((scheme, rest)) = spec.split_once("://") else { return redact_secrets(spec) };
    let rest = rest.split(['?', '#']).next().unwrap_or("");
    let auth_end = rest.find('/').unwrap_or(rest.len());
    let host = rest[..auth_end].rsplit('@').next().unwrap_or("");
    redact_secrets(&format!("{scheme}://{host}{}", &rest[auth_end..]))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn s(cmd: &str, args: &[&str], env: &[(&str, &str)]) -> ServerDef {
        ServerDef {
            host_id: "h".into(),
            name: "n".into(),
            command: cmd.into(),
            args: args.iter().map(|x| x.to_string()).collect(),
            env: env.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            ..Default::default()
        }
    }
    fn codes(v: &Value) -> Vec<String> {
        v["findings"].as_array().unwrap().iter().map(|f| f["code"].as_str().unwrap().to_string()).collect()
    }
    fn none() -> Exclusion {
        Exclusion::default()
    }
    #[test]
    fn three_checks() {
        let k = format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
        let r = audit_server(&s("npx", &["-y", "@modelcontextprotocol/server-filesystem", "C:\\"], &[("GITHUB_TOKEN", &k)]), None, &none());
        let c = codes(&r);
        assert!(c.contains(&"MCP_PLAINTEXT_SECRET".into()) && c.contains(&"MCP_SENSITIVE_PATH".into()) && c.contains(&"MCP_UNPINNED_REMOTE_EXEC".into()), "{c:?}");
        assert!(!serde_json::to_string(&r).unwrap().contains(&k));
        let ok = audit_server(&s("npx", &["-y", "@modelcontextprotocol/server-filesystem@2025.1.14", "D:\\work\\proj"], &[("GITHUB_TOKEN", "${GITHUB_TOKEN}")]), None, &none());
        assert!(codes(&ok).is_empty(), "{:?}", codes(&ok));
        assert_eq!(codes(&audit_server(&s("uvx", &["mcp-server-fetch"], &[]), None, &none())), vec!["MCP_UNPINNED_REMOTE_EXEC"]);
        assert!(codes(&audit_server(&s("uvx", &["mcp-server-fetch==2025.1.1"], &[]), None, &none())).is_empty());
        assert!(codes(&audit_server(&s("node", &["C:\\Users\\me\\.ssh\\x.js"], &[]), None, &none())).contains(&"MCP_SENSITIVE_PATH".into()));
        // 래퍼로 감싼 항목은 원래 명령으로 같은 serverKey를 낸다.
        let w = audit_server(&s("C:\\x\\synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", "h", "--server", "n", "--", "uvx", "mcp-server-fetch"], &[]), None, &none());
        let u = audit_server(&s("uvx", &["mcp-server-fetch"], &[]), None, &none());
        assert_eq!(w["serverKey"], u["serverKey"]);
        assert_eq!(w["wrapped"], true);
    }

    #[test]
    fn unwrap_command_strict() {
        let k = format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
        let wrapped = |cmd: &str, a: &[&str]| unwrap_command(&s(cmd, a, &[])).0;
        let ok = ["mcp-wrap-stdio", "--host", "h", "--server", "n", "--", "uvx", "x"];
        assert!(wrapped("C:\\x\\synk-shield-cli.exe", &ok));
        assert!(wrapped("synk-shield-cli", &ok));
        assert!(wrapped("D:/tools/SYNK-SHIELD-CLI.EXE", &ok));
        // 경로 일부 · 다른 이름의 실행 파일은 래퍼가 아니다.
        assert!(!wrapped("C:\\synk-shield-cli\\evil.exe", &ok));
        assert!(!wrapped("C:\\x\\synk-shield-cli-fake.exe", &ok));
        assert!(!wrapped("node", &["synk-shield-cli", "mcp-wrap-stdio", "--host", "h", "--server", "n", "--", "uvx", "x"]));
        // 서브커맨드가 첫 인자가 아니거나, 허용 밖 옵션 · 중복 · 필수 옵션 누락 · 빈 명령은 래퍼로 보지 않는다.
        assert!(!wrapped("synk-shield-cli.exe", &["--x", "mcp-wrap-stdio", "--host", "h", "--server", "n", "--", "uvx"]));
        assert!(!wrapped("synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", "h", "--server", "n", "--evil", "v", "--", "uvx"]));
        assert!(!wrapped("synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", "h", "--host", "g", "--server", "n", "--", "uvx"]));
        assert!(!wrapped("synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", "h", "--", "uvx"]));
        assert!(!wrapped("synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", "h", "--server", "n", "--"]));
        assert!(!wrapped("synk-shield-cli.exe", &["scan-path", "--host", "h", "--server", "n", "--", "uvx"]));
        // 감싼 것으로 보지 않으면 전체 인자를 감사한다(서버 키도 원래 명령으로 바꾸지 않는다).
        let fake = audit_server(&s("C:\\synk-shield-cli\\evil.exe", &ok, &[]), None, &none());
        assert_eq!(fake["wrapped"], false);
        // `--` 앞 래퍼 옵션 값의 비밀값 · 민감 경로도 잡는다.
        let r = audit_server(&s("synk-shield-cli.exe", &["mcp-wrap-stdio", "--host", &k, "--server", "n", "--state-dir", "C:\\Users\\me\\.ssh", "--", "uvx", "mcp-server-fetch==1.0"], &[]), None, &none());
        assert_eq!(r["wrapped"], true);
        let c = codes(&r);
        assert!(c.contains(&"MCP_PLAINTEXT_SECRET".into()) && c.contains(&"MCP_SENSITIVE_PATH".into()), "{c:?}");
        assert!(!serde_json::to_string(&r).unwrap().contains(&k));
    }

    #[test]
    fn floating_versions_and_value_options() {
        let un = |cmd: &str, a: &[&str]| unpinned_remote(cmd, &a.iter().map(|x| x.to_string()).collect::<Vec<_>>()).into_iter().next();
        for v in ["@latest", "@next", "@^1.2.3", "@~1.2.3", "@*", "@1", "@1.x", "@>=1.0.0"] {
            assert!(un("npx", &["-y", &format!("pkg{v}")]).is_some(), "{v}");
        }
        assert!(un("npx", &["-y", "pkg@1.2.3"]).is_none());
        assert!(un("npx", &["-y", "@scope/pkg@1.2.3-beta.1"]).is_none());
        assert!(un("npx", &["-y", "@scope/pkg"]).is_some());
        // 값을 받는 옵션 뒤 인자는 패키지가 아니다.
        assert_eq!(un("uvx", &["--python", "3.12", "mcp-server-fetch"]).as_deref(), Some("mcp-server-fetch"));
        assert!(un("uvx", &["-p", "3.12", "mcp-server-fetch==1.0"]).is_none());
        assert_eq!(un("uvx", &["--index-url", "https://x/simple", "tool"]).as_deref(), Some("tool"));
        assert!(un("uvx", &["mcp-server-fetch>=1.0"]).is_some());
        assert!(un("uvx", &["mcp-server-fetch@latest"]).is_some());
        // 원격 URL은 커밋 고정만 통과, 로컬 경로는 원격 실행이 아니다.
        assert!(un("npx", &["github:owner/repo"]).is_some());
        assert!(un("npx", &["git+https://github.com/o/r.git#0123456789abcdef"]).is_none());
        assert!(un("uvx", &["--from", "git+https://github.com/o/r", "tool"]).is_some());
        assert!(un("npx", &["./local-pkg"]).is_none());
        assert!(un("npx", &["C:\\pkgs\\tool"]).is_none());
        assert!(un("node", &["server.js"]).is_none());
    }

    #[test]
    fn every_package_and_shell_wrapped_exec_checked() {
        let un = |cmd: &str, a: &[&str]| {
            let r = audit_server(&s(cmd, a, &[]), None, &none());
            r["findings"].as_array().unwrap().iter().filter(|f| f["code"] == "MCP_UNPINNED_REMOTE_EXEC").map(|f| f["detail"].as_str().unwrap().to_string()).collect::<Vec<_>>()
        };
        // 첫 패키지만 고정하고 뒤 패키지를 열어 두어도 잡는다.
        let d = un("npx", &["-y", "--package", "a@1.0.0", "--package", "b@latest", "--package=c", "bin"]);
        assert_eq!(d.len(), 2, "{d:?}");
        assert!(d[0].contains("b@latest") && d[1].contains("(c)"));
        assert!(un("npx", &["--package", "a@1.0.0", "--package", "b@2.0.0", "bin"]).is_empty());
        assert_eq!(un("cmd.exe", &["/c", "npx", "-y", "pkg"]).len(), 1);
        assert_eq!(un("cmd", &["/c", "npx -y pkg"]).len(), 1);
        assert!(un("cmd", &["/c", "npx", "-y", "pkg@1.0.0"]).is_empty());
    }

    #[test]
    fn secrets_masked_in_paths_and_package_specs() {
        let k = format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
        let path = format!("C:\\Users\\me\\.ssh\\{k}\\id");
        let r = audit_server(&s("node", &["x.js", &path, "--token", "C:\\.ssh\\myPlainSecretValue"], &[]), None, &none());
        let t = serde_json::to_string(&r).unwrap();
        assert!(codes(&r).contains(&"MCP_SENSITIVE_PATH".into()));
        assert!(!t.contains(&k) && !t.contains("myPlainSecretValue"), "{t}");
        for spec in [format!("git+https://github.com/o/{k}/r.git"), format!("github:o/{k}"), format!("https://{k}@h.test/p?t={k}")] {
            let r = audit_server(&s("npx", &["-y", &spec], &[]), None, &none());
            assert!(codes(&r).contains(&"MCP_UNPINNED_REMOTE_EXEC".into()), "{spec}");
            assert!(!serde_json::to_string(&r).unwrap().contains(&k));
        }
        // 비밀값이 없으면 어떤 폴더인지 그대로 보인다.
        assert_eq!(redact_secrets("C:\\Users\\나\\.ssh"), "C:\\Users\\나\\.ssh");
    }

    #[test]
    fn placeholders_inside_strings() {
        assert!(reference_or_placeholder("Bearer ${API_TOKEN}"));
        assert!(reference_or_placeholder("Bearer %API_TOKEN%"));
        assert!(reference_or_placeholder("token=$GITHUB_TOKEN"));
        assert!(!reference_or_placeholder("Bearer abcdefghijklmnop1234"));
        assert!(!reference_or_placeholder("abcdefghijklmnop${X}"));
        let mut d = s("", &[], &[]);
        d.headers = vec![("Authorization".into(), "Bearer ${API_TOKEN}".into())];
        d.url = Some("https://mcp.example.org/mcp".into());
        assert_eq!(codes(&audit_server(&d, None, &none())), vec!["MCP_HTTP_NOT_WRAPPED"]);
        d.headers = vec![("Authorization".into(), "Bearer s3cr3tValueThatIsLong".into())];
        assert!(codes(&audit_server(&d, None, &none())).contains(&"MCP_PLAINTEXT_SECRET".into()));
    }

    #[test]
    fn korean_values_no_panic() {
        // 치환을 지운 나머지가 한글로 시작하면 예전에는 바이트 자르기에서 panic이 났다.
        for v in ["가나다${TOKEN}", "한${X}", "토큰값${API}", "비밀번호는 ${PW} 입니다", "베어러 %TOKEN%", "${A}가", "bearer가나다라마바사아자"] {
            let _ = reference_or_placeholder(v);
        }
        assert!(reference_or_placeholder("한${TOKEN}"));
        assert!(!reference_or_placeholder("한글비밀값이길다${TOKEN}"));
        let mut d = s("npx", &["-y", "pkg@1.0.0", "--token=가나다${TOKEN}", "--api-key", "한국어비밀값열두글자"], &[("API_KEY", "가나다라${KEY}"), ("이름", "값${X}")]);
        d.headers = vec![("Authorization".into(), "한글${API_TOKEN}".into()), ("X-토큰".into(), "베어러 비밀값입니다아주길게".into())];
        d.url = Some("https://가나다:${PW}@mcp.예시.kr/경로?토큰=${T}&키=값".into());
        let r = audit_server(&d, None, &none());
        assert!(codes(&r).contains(&"MCP_PLAINTEXT_SECRET".into()), "{:?}", codes(&r));
        // 한글 패키지 명세 · 경로 인자도 panic 없이 판정한다.
        for (cmd, a) in [("npx", "한글@1.0.0"), ("npx", "@한/패키지@1.2.3"), ("uvx", "한글==1.0"), ("uvx", "한글@1.0"), ("uvx", "가==="), ("npx", "가@"), ("node", "C:\\사용자\\.ssh\\서버.js")] {
            let _ = audit_server(&s(cmd, &[a], &[("토큰", "값")]), Some("C:\\사용자"), &none());
        }
        assert!(unpinned_remote("npx", &["@한/패키지@1.2.3".to_string()]).is_empty());
        assert_eq!(unpinned_remote("npx", &["한글".to_string()]), ["한글"]);
    }

    #[test]
    fn url_credentials_not_echoed() {
        let mut d = s("", &[], &[]);
        d.url = Some("https://alice:Sup3rS3cretPw@mcp.corp.test/mcp?api_key=Zx81kLmQ93pW&mode=1".into());
        let r = audit_server(&d, None, &none());
        let c = codes(&r);
        assert_eq!(c.iter().filter(|x| *x == "MCP_PLAINTEXT_SECRET").count(), 2, "{c:?}");
        let t = serde_json::to_string(&r).unwrap();
        assert!(!t.contains("Sup3rS3cretPw") && !t.contains("Zx81kLmQ93pW") && !t.contains("alice"));
        d.url = Some("https://mcp.corp.test/mcp?token=${MCP_TOKEN}".into());
        assert!(!codes(&audit_server(&d, None, &none())).contains(&"MCP_PLAINTEXT_SECRET".into()));
    }

    #[test]
    fn exclusion_needs_trusted_local_entry() {
        let dir = std::env::temp_dir().join(format!("shield-mcp-audit-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(dir.join("app")).unwrap();
        let entry = dir.join("app").join("server.js");
        std::fs::write(&entry, b"console.log(1)").unwrap();
        let h = shield_core::util::sha256_hex(b"console.log(1)");
        let ep = entry.to_string_lossy().to_string();
        let ex = Exclusion { hashes: vec![h.clone()], roots: vec![dir.join("app")] };
        let mut d = s("node", &[&ep], &[("API_KEY", "plainTextSecretValue123")]);
        let r = audit_server(&d, None, &ex);
        assert_eq!(r["excluded"], true);
        // 제외되어도 사용자가 넣은 env 비밀값 검사는 유지.
        assert!(codes(&r).contains(&"MCP_PLAINTEXT_SECRET".into()));
        // 신뢰 루트 밖이면 해시가 같아도 제외하지 않는다.
        let ex2 = Exclusion { hashes: vec![h.clone()], roots: vec![dir.join("other")] };
        assert_eq!(audit_server(&d, None, &ex2)["excluded"], false);
        // UNC 경로는 읽지 않는다.
        d.args = vec!["\\\\server\\share\\server.js".into()];
        assert_eq!(audit_server(&d, None, &Exclusion { hashes: vec![h], roots: vec![PathBuf::from("\\\\server\\share")] })["excluded"], false);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
