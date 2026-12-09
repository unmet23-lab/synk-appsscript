//! serverKey: SHA-256(hostId + NUL + serverName + NUL + 정규화 실행명령). 패키지 실행기(npx·uvx·pipx·bunx·pnpx·dlx)의
//! 패키지 명세 인자에서만 버전을 빼서, 버전만 올린 뒤 설명을 바꾸는 Rug Pull도 같은 핀과 대조한다.
//! 파일 경로(`C:\work\team@east`)와 일반 인자는 그대로 둔다.
use shield_core::util::sha256_hex;

/// 실행 명령의 기본 이름(경로·확장자 제거, 소문자).
pub fn base_cmd(c: &str) -> String {
    let b = c.replace('\\', "/");
    let b = b.rsplit('/').next().unwrap_or("").to_ascii_lowercase();
    for ext in [".cmd", ".exe", ".bat", ".ps1"] {
        if let Some(x) = b.strip_suffix(ext) {
            return x.to_string();
        }
    }
    b
}

/// 패키지 실행기 해석 결과.
#[derive(Debug, Clone, PartialEq)]
pub struct PackageSpec {
    /// 패키지 명세가 든 인자 위치와, 그 인자 안에서 명세가 시작하는 바이트 위치(`--package=x`면 10).
    pub specs: Vec<(usize, usize)>,
    /// 파이썬 계열(uvx·pipx)인지.
    pub python: bool,
}

struct Runner {
    start: usize,
    pkg_flags: &'static [&'static str],
    value_opts: &'static [&'static str],
    python: bool,
}

const NODE_VALUE_OPTS: &[&str] = &["-c", "--call", "--registry", "--cache", "--userconfig", "--prefix", "-w", "--workspace", "--node-options", "--script-shell", "--shell"];
const UV_VALUE_OPTS: &[&str] = &[
    "--python", "-p", "--index-url", "-i", "--extra-index-url", "--index", "--default-index", "--with", "-w", "--with-editable", "--with-requirements", "--cache-dir",
    "--find-links", "-f", "--constraint", "-c", "--overrides", "--python-preference", "--refresh-package", "--reinstall-package", "--upgrade-package", "-P", "--color",
    "--directory", "--project", "--config-file", "--env-file", "--index-strategy", "--keyring-provider", "--resolution", "--prerelease", "--exclude-newer",
];
const PIPX_VALUE_OPTS: &[&str] = &["--python", "--index-url", "-i", "--pip-args", "--backend", "--fetch-python"];

fn runner(command: &str, args: &[String]) -> Option<Runner> {
    let first = args.first().map(String::as_str);
    let node = |start| Runner { start, pkg_flags: &["-p", "--package"], value_opts: NODE_VALUE_OPTS, python: false };
    Some(match base_cmd(command).as_str() {
        "npx" | "bunx" | "pnpx" | "dlx" => node(0),
        "pnpm" | "yarn" if first == Some("dlx") => node(1),
        "npm" if first == Some("exec") || first == Some("x") => node(1),
        "uvx" => Runner { start: 0, pkg_flags: &["--from"], value_opts: UV_VALUE_OPTS, python: true },
        "uv" if args.len() >= 2 && args[0] == "tool" && args[1] == "run" => Runner { start: 2, pkg_flags: &["--from"], value_opts: UV_VALUE_OPTS, python: true },
        "pipx" if first == Some("run") => Runner { start: 1, pkg_flags: &["--spec"], value_opts: PIPX_VALUE_OPTS, python: true },
        _ => return None,
    })
}

/// 패키지 실행기라면 패키지 명세 인자 위치를 찾는다. 값을 받는 옵션(`--python 3.12`, `-c cmd` 등)의 값은 건너뛴다.
pub fn package_spec(command: &str, args: &[String]) -> Option<PackageSpec> {
    let r = runner(command, args)?;
    let mut specs = Vec::new();
    let mut i = r.start;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "--" {
            if specs.is_empty() && i + 1 < args.len() {
                specs.push((i + 1, 0));
            }
            break;
        }
        if r.pkg_flags.contains(&a) {
            if i + 1 < args.len() {
                specs.push((i + 1, 0));
            }
            i += 2;
            continue;
        }
        if let Some(f) = r.pkg_flags.iter().find(|f| a.starts_with(&format!("{f}="))) {
            specs.push((i, f.len() + 1));
            i += 1;
            continue;
        }
        if r.value_opts.contains(&a) {
            i += 2;
            continue;
        }
        if a.starts_with('-') {
            i += 1;
            continue;
        }
        // 첫 위치 인자: 명시 플래그가 없으면 이것이 패키지 명세, 있으면 실행할 명령 이름이다.
        if specs.is_empty() {
            specs.push((i, 0));
        }
        break;
    }
    Some(PackageSpec { specs, python: r.python })
}

/// 첫 패키지 명세 문자열.
pub fn first_spec(command: &str, args: &[String]) -> Option<(String, bool)> {
    let p = package_spec(command, args)?;
    let &(i, off) = p.specs.first()?;
    Some((args[i][off..].to_string(), p.python))
}

/// 로컬 경로처럼 보이는 명세.
pub fn local_spec(s: &str) -> bool {
    let b = s.as_bytes();
    s.starts_with('.') || s.starts_with('/') || s.starts_with('\\') || s.starts_with('~') || s.starts_with("file:") || (b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':')
}

/// 패키지 명세에서 버전을 뗀다: `pkg@1.2.3`→`pkg`, `@scope/pkg@^2`→`@scope/pkg`, `pkg==1.0`→`pkg`.
/// URL·로컬 경로는 그대로 둔다.
pub fn strip_version(arg: &str) -> String {
    if arg.starts_with('-') || arg.contains("://") || local_spec(arg) {
        return arg.to_string();
    }
    for op in ["===", "==", "~=", ">=", "<=", "!="] {
        if let Some(i) = arg.find(op) {
            if i > 0 {
                return arg[..i].to_string();
            }
        }
    }
    // `@scope/…`의 첫 `@`만 1바이트 건너뛴다(다른 첫 글자는 UTF-8 경계를 건드리지 않는다).
    let skip = usize::from(arg.starts_with('@'));
    if let Some(i) = arg[skip..].find('@').map(|i| i + skip) {
        let rest = &arg[i + 1..];
        if i > 0 && !rest.contains('/') && !rest.contains('\\') {
            return arg[..i].to_string();
        }
    }
    arg.to_string()
}

pub fn normalize_command(command: &str, args: &[String]) -> String {
    let specs = package_spec(command, args).map(|p| p.specs).unwrap_or_default();
    let mut parts = vec![command.replace('\\', "/").to_lowercase()];
    parts.extend(args.iter().enumerate().map(|(i, a)| {
        let a = match specs.iter().find(|(j, _)| *j == i) {
            Some(&(_, off)) => format!("{}{}", &a[..off], strip_version(&a[off..])),
            None => a.clone(),
        };
        a.replace('\\', "/")
    }));
    parts.join("\u{1}")
}

/// 외부에서 받은 serverKey를 장부 열쇠 형식(64자 소문자 hex)으로 맞춘다. 형식이 아니면 None.
/// 대문자로 넣은 키가 장부의 소문자 키와 어긋나 초기화·정책이 헛도는 일을 막는다.
pub fn norm_server_key(s: &str) -> Option<String> {
    (s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())).then(|| s.to_ascii_lowercase())
}

pub fn server_key(host: &str, server: &str, command: &str, args: &[String]) -> String {
    let s = format!("{host}\u{0}{server}\u{0}{}", normalize_command(command, args));
    sha256_hex(s.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn v(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }
    #[test]
    fn versions_ignored() {
        assert_eq!(strip_version("@scope/pkg@^2.0.1"), "@scope/pkg");
        assert_eq!(strip_version("pkg@1.2.3"), "pkg");
        assert_eq!(strip_version("mcp-server-fetch==2025.1.1"), "mcp-server-fetch");
        assert_eq!(strip_version("C:/a@b/file.js"), "C:/a@b/file.js");
        assert_eq!(strip_version("-y"), "-y");
        let a = server_key("claude-desktop", "fs", "NPX", &v(&["-y", "@modelcontextprotocol/server-filesystem@1.0.0", "C:\\work"]));
        let b = server_key("claude-desktop", "fs", "npx", &v(&["-y", "@modelcontextprotocol/server-filesystem@2.0.0", "C:/work"]));
        assert_eq!(a, b);
        assert_ne!(a, server_key("cursor", "fs", "npx", &v(&["-y", "@modelcontextprotocol/server-filesystem"])));
    }

    #[test]
    fn server_key_normalized() {
        let k = server_key("h", "s", "npx", &v(&["x@1"]));
        assert_eq!(k.len(), 64);
        assert_eq!(k, k.to_ascii_lowercase());
        assert_eq!(norm_server_key(&k.to_ascii_uppercase()).as_deref(), Some(k.as_str()));
        assert_eq!(norm_server_key(&"g".repeat(64)), None);
        assert_eq!(norm_server_key(&"a".repeat(63)), None);
        assert_eq!(norm_server_key(&format!("{}가", "a".repeat(61))), None);
    }

    #[test]
    fn korean_leading_arg_no_panic() {
        assert_eq!(strip_version("한글@1.0"), "한글");
        assert_eq!(strip_version("가"), "가");
        assert_eq!(strip_version("@"), "@");
        let _ = server_key("h", "s", "npx", &v(&["한글패키지@1", "모드@값"]));
        let _ = server_key("h", "s", "node", &v(&["한@x"]));
    }

    #[test]
    fn only_package_spec_stripped() {
        // 파일 경로와 일반 인자의 `@`는 serverKey 구분에 그대로 쓰인다.
        let n = normalize_command("npx", &v(&["-y", "pkg@1.0.0", "C:\\work\\team@east", "user@host"]));
        assert!(n.contains("C:/work/team@east") && n.contains("user@host"), "{n}");
        assert!(n.contains("\u{1}pkg\u{1}"), "{n}");
        assert_ne!(server_key("h", "s", "node", &v(&["C:\\work\\team@east"])), server_key("h", "s", "node", &v(&["C:\\work\\team@west"])));
        assert_ne!(server_key("h", "s", "node", &v(&["srv.js", "a@1"])), server_key("h", "s", "node", &v(&["srv.js", "a@2"])));
        // 값을 받는 옵션의 값은 명세가 아니다.
        let p = package_spec("uvx", &v(&["--python", "3.12", "mcp-server-fetch==1.0", "--x@1"])).unwrap();
        assert_eq!(p.specs, vec![(2, 0)]);
        assert_eq!(first_spec("npx", &v(&["--package=@a/b@2", "bin"])), Some(("@a/b@2".into(), false)));
        assert!(normalize_command("npx", &v(&["--package=@a/b@2", "bin@3"])).contains("--package=@a/b\u{1}bin@3"));
        assert_eq!(first_spec("pipx", &v(&["run", "--spec", "black==24.1", "black"])), Some(("black==24.1".into(), true)));
        assert_eq!(first_spec("pnpm", &v(&["dlx", "x@1"])), Some(("x@1".into(), false)));
        assert_eq!(first_spec("node", &v(&["x@1"])), None);
        assert_eq!(server_key("h", "s", "uvx", &v(&["mcp-server-fetch==1"])), server_key("h", "s", "uvx", &v(&["mcp-server-fetch==2"])));
    }
}
