//! `synk-shield-cli.exe`: 헤드리스 단일 바이너리. 네트워크 시도 0회 CI 검증과 MCP stdio 래퍼 실행용.
//! 서브커맨드: scan-path, scan-host, pii-mask, pii-unmask, check-urls, scan-vuln, mcp-audit, mcp-wrap-stdio, quarantine, self-test
//! (그 밖에 `run --json '<요청>'`로 N-API와 같은 명령을 그대로 부를 수 있다)
//! `--stdin --hold`: 요청 한 줄을 읽어 실행하고 결과를 낸 뒤, 표준 입력이 닫힐 때까지 끝내지 않는다(관문이 실행 뒤의 프로세스를 관찰한다).
use serde_json::{json, Value};

const USAGE: &str = "synk-shield-cli <scan-path|scan-host|pii-mask|pii-unmask|check-urls|scan-vuln|mcp-audit|quarantine|self-test|run> [--json '<요청 JSON>'] [--json-file <경로>] [--stdin [--hold]]\n       synk-shield-cli mcp-wrap-stdio --host <hostId> --server <serverName> [--state-dir <폴더>] -- <원래 명령> [인자...]";

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

/// 요청 읽기 실패: (오류 코드, 자세한 내용)
type ReqErr = (&'static str, String);

fn bad(detail: String) -> ReqErr {
    ("INVALID_ARGUMENT", detail)
}

/// `--json-file` 경로를 읽기 전에 경로 안전 검사(UNC·장치·링크 조상·네트워크·루트 없는 드라이브)와
/// 자리표시 검사를 먼저 한다. 자리표시 파일은 열면 내려받기가 일어나므로 열지 않는다.
#[cfg(windows)]
fn safe_json_file(p: &str) -> Result<std::path::PathBuf, ReqErr> {
    use shield_core::pathsafe;
    let path = pathsafe::check_root(p).map_err(|c| (c, format!("json file path rejected: {c}")))?;
    let info = pathsafe::entry_info(&path).ok_or(("FILE_MISSING_OR_REMOVED", "json file missing".to_string()))?;
    if pathsafe::is_placeholder(info.attrs) {
        return Err(("ONEDRIVE_PLACEHOLDER", "json file is a cloud placeholder".into()));
    }
    if info.attrs & pathsafe::FILE_ATTRIBUTE_DIRECTORY != 0 || (info.attrs & pathsafe::FILE_ATTRIBUTE_REPARSE_POINT != 0 && pathsafe::is_link_tag(info.reparse_tag)) {
        return Err(("UNSAFE_PATH", "json file is not a regular file".into()));
    }
    Ok(path)
}

#[cfg(not(windows))]
fn safe_json_file(p: &str) -> Result<std::path::PathBuf, ReqErr> {
    Ok(std::path::PathBuf::from(p))
}

fn hold(args: &[String]) -> bool {
    args.iter().any(|a| a == "--stdin") && args.iter().any(|a| a == "--hold")
}

fn request(args: &[String]) -> Result<Value, ReqErr> {
    if let Some(j) = arg(args, "--json") {
        return serde_json::from_str(&j).map_err(|e| bad(format!("bad --json: {e}")));
    }
    if let Some(p) = arg(args, "--json-file") {
        let path = safe_json_file(&p)?;
        let t = std::fs::read_to_string(&path).map_err(|e| bad(format!("read {p}: {e}")))?;
        return serde_json::from_str(&t).map_err(|e| bad(format!("bad json file: {e}")));
    }
    if args.iter().any(|a| a == "--stdin") {
        let mut s = String::new();
        if hold(args) {
            std::io::stdin().read_line(&mut s).map_err(|e| bad(e.to_string()))?;
        } else {
            std::io::Read::read_to_string(&mut std::io::stdin(), &mut s).map_err(|e| bad(e.to_string()))?;
        }
        return serde_json::from_str(&s).map_err(|e| bad(format!("bad stdin json: {e}")));
    }
    Ok(json!({}))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(sub) = args.first().cloned() else {
        eprintln!("{USAGE}");
        std::process::exit(2);
    };
    if sub == "mcp-wrap-stdio" || sub == "mcp-wrap" {
        let split = args.iter().position(|a| a == "--");
        let (opts, cmd) = match split {
            Some(i) => (&args[..i], args[i + 1..].to_vec()),
            None => {
                eprintln!("{USAGE}");
                std::process::exit(2);
            }
        };
        let (Some(host), Some(server)) = (arg(opts, "--host"), arg(opts, "--server")) else {
            eprintln!("{USAGE}");
            std::process::exit(2);
        };
        if cmd.is_empty() {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
        // 값 없이 `--state-dir`만 있으면 기본 사용자 장부로 떨어지지 않고 멈춘다.
        if opts.iter().any(|a| a == "--state-dir") && arg(opts, "--state-dir").is_none() {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
        let code = shield_mcp::wrap_stdio(&host, &server, &cmd, arg(opts, "--state-dir").map(std::path::PathBuf::from));
        std::process::exit(code);
    }
    let mut req = match request(&args[1..]) {
        Ok(v) => v,
        Err((code, e)) => {
            println!("{}", json!({ "ok": false, "error": code, "detail": e }));
            std::process::exit(2);
        }
    };
    let op = match sub.as_str() {
        "scan-path" | "check-urls" | "scan-vuln" | "mcp-audit" | "quarantine" | "self-test" | "pii-mask" | "pii-unmask" => sub.clone(),
        "scan-host" => "host-scan".to_string(),
        "run" => req.get("op").and_then(Value::as_str).unwrap_or("").to_string(),
        "-h" | "--help" | "help" => {
            println!("{USAGE}");
            return;
        }
        _ => {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
    };
    if let Some(o) = req.as_object_mut() {
        o.insert("op".into(), json!(op));
    }
    // CLI는 한 번 돌고 끝나므로 pii-mask 다음 pii-unmask를 따로 부르면 대응표가 없다(RAM 전용). 시험은 N-API 또는 self-test를 쓴다.
    let out = shield_napi::dispatch(&req);
    println!("{out}");
    if hold(&args) {
        // 표준 입력이 닫힐 때까지 기다린다(들어오는 내용은 버린다).
        let _ = std::io::copy(&mut std::io::stdin(), &mut std::io::sink());
    }
    std::process::exit(if out["ok"] == true { 0 } else { 1 });
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn args(p: &str) -> Vec<String> {
        vec!["--json-file".to_string(), p.to_string()]
    }

    #[test]
    fn json_file_path_is_checked_before_reading() {
        // UNC·장치·상대 경로·ADS 표기는 읽기 전에 거절한다
        for p in [r"\\server\share\req.json", r"\\.\PhysicalDrive0", r"\\?\UNC\server\share\req.json", r"relative\req.json", r"C:\x\req.json:ads"] {
            assert_eq!(request(&args(p)).unwrap_err().0, "UNSAFE_PATH", "{p}");
        }
        let d = std::env::temp_dir().join(format!("shield-cli-{}", shield_core::util::random_hex(8)));
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("req.json");
        std::fs::write(&f, br#"{"op":"version"}"#).unwrap();
        assert_eq!(request(&args(&f.to_string_lossy())).unwrap()["op"], "version");
        // 폴더·없는 파일
        assert_eq!(request(&args(&d.to_string_lossy())).unwrap_err().0, "UNSAFE_PATH");
        assert_eq!(request(&args(&d.join("none.json").to_string_lossy())).unwrap_err().0, "FILE_MISSING_OR_REMOVED");
        // 자리표시(OFFLINE) 파일은 열지 않는다
        use windows_sys::Win32::Storage::FileSystem::{SetFileAttributesW, FILE_ATTRIBUTE_NORMAL, FILE_ATTRIBUTE_OFFLINE};
        let w = shield_core::util::wide(&f.to_string_lossy());
        assert_ne!(unsafe { SetFileAttributesW(w.as_ptr(), FILE_ATTRIBUTE_OFFLINE) }, 0);
        let r = request(&args(&f.to_string_lossy()));
        unsafe { SetFileAttributesW(w.as_ptr(), FILE_ATTRIBUTE_NORMAL) };
        assert_eq!(r.unwrap_err().0, "ONEDRIVE_PLACEHOLDER");
        let _ = std::fs::remove_dir_all(&d);
    }
}
