//! synk-record-search — `tools/기록찾기.js`의 Rust 네이티브 판.
//!
//! 지원 옵션: `<낱말...>`, `--또는`, `--곳 결정,트랙,관문,현장,메모`, `--줄 <파일>:<줄번호>...`,
//!            `--메모점검`, `--모두`, `--json`, `--현재`/`--원문`/`--함정`(Node 위임).
mod memory;
mod search;
mod table;

use memory::{check_memo, format_memo_check, resolve_path};
use search::{render_json, render_screen, run_search, show_lines, PLACES};
use serde::Deserialize;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const KNOWN_FLAGS: [&str; 9] = [
    "--또는",
    "--곳",
    "--줄",
    "--메모점검",
    "--모두",
    "--json",
    "--현재",
    "--원문",
    "--함정",
];

#[derive(Default, Deserialize)]
#[serde(default)]
struct FallbackConfig {
    node: Option<String>,
    script: Option<String>,
    repo: Option<String>,
}

fn load_fallback_config() -> FallbackConfig {
    let Some(exe) = env::current_exe().ok() else {
        return FallbackConfig::default();
    };
    let Some(dir) = exe.parent() else {
        return FallbackConfig::default();
    };
    fs::read(dir.join("fallback.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn env_non_empty(name: &str) -> Option<String> {
    env::var(name).ok().filter(|s| !s.is_empty())
}

fn resolve_root(fallback: &FallbackConfig) -> PathBuf {
    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if let Some(v) = env_non_empty("SYNK_기록뿌리") {
        return resolve_path(&cwd, Path::new(&v));
    }
    for dir in cwd.ancestors() {
        if dir.join("docs").join("_ops").is_dir() {
            return dir.to_path_buf();
        }
    }
    if let Some(r) = &fallback.repo {
        if !r.is_empty() {
            let p = PathBuf::from(r);
            if p.exists() {
                return p;
            }
        }
    }
    cwd
}

/// `tools/lib/인자게이트.js`와 100% 동일한 알 수 없는 `--` 플래그 검사. `--함정` 바로 뒤의 오류 글은 `--`로 시작해도 플래그가 아니다.
fn arg_gate(args: &[String]) -> Option<String> {
    let unknown: Vec<&str> = args
        .iter()
        .enumerate()
        .filter(|(i, a)| {
            a.starts_with("--")
                && !KNOWN_FLAGS.contains(&a.as_str())
                && (*i == 0 || args[i - 1] != "--함정")
        })
        .map(|(_, a)| a.as_str())
        .collect();
    if unknown.is_empty() {
        return None;
    }
    let known_list = KNOWN_FLAGS.join(" ");
    Some(format!(
        "모르는 플래그 {} — 기록찾기 가 아는 것은 {} 뿐이다. 조용히 무시하면 「딴 과녁을 재고 초록」이 된다(형제 F400·F435 계열).",
        unknown.join(" "),
        known_list
    ))
}

fn delegate_to_node(root: &Path, args: &[String], fallback: &FallbackConfig) -> i32 {
    let node = fallback
        .node
        .clone()
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let win = PathBuf::from(r"C:\Program Files\nodejs\node.exe");
            if win.exists() {
                win
            } else {
                PathBuf::from("node")
            }
        });
    let script = [
        Some(root.join("tools").join("기록찾기.js")),
        fallback
            .script
            .as_ref()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from),
    ]
    .into_iter()
    .flatten()
    .find(|p| p.exists());

    let Some(script_path) = script else {
        eprintln!("tools/기록찾기.js를 찾을 수 없습니다.");
        return 2;
    };
    let mut cmd = Command::new(node);
    cmd.arg(script_path)
        .args(args)
        .env("SYNK_RECORD_SEARCH_ENGINE", "node");
    if env_non_empty("SYNK_기록뿌리").is_none() {
        cmd.env("SYNK_기록뿌리", root);
    }
    match cmd.status() {
        Ok(st) => st.code().unwrap_or(1),
        Err(e) => {
            eprintln!("tools/기록찾기.js를 띄우지 못했습니다. {e}");
            2
        }
    }
}

fn run(args: &[String]) -> i32 {
    if let Some(err) = arg_gate(args) {
        eprintln!("{err}");
        return 2;
    }
    let fallback = load_fallback_config();
    let root = resolve_root(&fallback);
    let json = args.iter().any(|a| a == "--json");

    if args.iter().any(|a| matches!(a.as_str(), "--현재" | "--원문" | "--함정")) {
        return delegate_to_node(&root, args, &fallback);
    }

    if args.iter().any(|a| a == "--메모점검") {
        let check = check_memo(&root);
        if json {
            println!("{}", check.to_json_pretty());
        } else {
            println!("{}", format_memo_check(&check));
        }
        return if check.problems.is_empty() { 0 } else { 1 };
    }

    if args.iter().any(|a| a == "--줄") {
        let specs: Vec<String> = args
            .iter()
            .filter(|a| !a.starts_with("--"))
            .cloned()
            .collect();
        println!("{}", show_lines(&root, &specs));
        return 0;
    }

    let place_flag_idx = args.iter().position(|a| a == "--곳");
    let selected_places: Vec<String> = if let Some(i) = place_flag_idx {
        let raw = args.get(i + 1).map(String::as_str).unwrap_or("");
        let parsed: Vec<String> = raw
            .split(',')
            .map(|s| table::trim_js(s).to_owned())
            .filter(|s| !s.is_empty())
            .collect();
        let unknown: Vec<&str> = parsed
            .iter()
            .filter(|n| !PLACES.contains(&n.as_str()))
            .map(String::as_str)
            .collect();
        if parsed.is_empty() || !unknown.is_empty() {
            let extra = if unknown.is_empty() {
                String::new()
            } else {
                format!(" (모르는 이름: {})", unknown.join(", "))
            };
            eprintln!(
                "--곳에는 {} 가운데에서 쉼표로 적는다{extra}",
                PLACES.join(" · ")
            );
            return 2;
        }
        parsed
    } else {
        PLACES.iter().map(|&s| s.to_owned()).collect()
    };

    let words: Vec<String> = args
        .iter()
        .enumerate()
        .filter(|&(k, a)| !a.starts_with("--") && Some(k) != place_flag_idx.map(|i| i + 1))
        .map(|(_, a)| a.clone())
        .collect();
    if words.is_empty() {
        eprintln!("찾을 낱말을 적는다 — node tools/기록찾기.js <낱말> [낱말…]");
        return 2;
    }

    let or_mode = args.iter().any(|a| a == "--또는");
    let show_all = args.iter().any(|a| a == "--모두");
    let outcome = run_search(&root, &words, or_mode, &selected_places);
    if json {
        println!("{}", render_json(&words, &outcome));
    } else {
        println!("{}", render_screen(&words, &outcome, or_mode, show_all));
    }
    0
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    std::process::exit(run(&args));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn arg_gate_rejects_unknown_flag_with_exact_message() {
        let err = arg_gate(&["드라마".into(), "--없는플래그".into()]).unwrap();
        assert!(err.starts_with("모르는 플래그 --없는플래그 — 기록찾기 가 아는 것은 --또는 --곳 --줄 --메모점검 --모두 --json --현재 --원문 --함정 뿐이다."));
        assert!(arg_gate(&["드라마".into(), "--또는".into()]).is_none());
        assert!(arg_gate(&["--함정".into(), "--- a.md: 겹친다".into(), "--json".into()]).is_none());
    }

    #[test]
    fn end_to_end_search_and_memo_check_on_fixture() {
        let dir = env::temp_dir().join(format!(
            "record-search-unit-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(dir.join("docs/_ops/보관")).unwrap();
        fs::create_dir_all(dir.join("docs/현장노트")).unwrap();
        fs::create_dir_all(dir.join("docs/현장카드")).unwrap();
        fs::write(
            dir.join("docs/_ops/결정.md"),
            "# 결정\n\n| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n| 2026-11-14 | 확정 | `a|b` 드라마 결정 | 근거 |\n",
        )
        .unwrap();
        fs::write(
            dir.join("docs/_ops/보관/결정_2026-10.md"),
            "| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n| 2026-10-01 | 확정 | 드라마 보관 | 근거 |\n",
        )
        .unwrap();
        fs::write(
            dir.join("docs/_ops/트랙.md"),
            "# 트랙\n- **드라마 작업:** 진행 중\n",
        )
        .unwrap();
        fs::write(
            dir.join("docs/_ops/관문_자동화.md"),
            "| 이름 | 하는 일 |\n|---|---|\n| 드라마 관문 | `x|y` 점검 | 기타 |\n",
        )
        .unwrap();
        fs::write(
            dir.join("docs/현장노트/셸.md"),
            "# 셸\n## 드라마 묶음\n- 첫 줄 드라마\n- 둘째 줄 드라마\n",
        )
        .unwrap();
        fs::write(
            dir.join("docs/현장카드/테스트.json"),
            r#"{"카드":[{"id":"T1","상태":"활성","단계":["편집"],"도구":["드라마"],"제목":"카드제목","행동":"카드행동"},{"id":"T2","상태":"은퇴","제목":"드라마","행동":"숨김"}]}"#,
        )
        .unwrap();

        let outcome = run_search(
            &dir,
            &["드라마".into()],
            false,
            &["결정".into(), "트랙".into(), "관문".into(), "현장".into()],
        );
        let screen = render_screen(&["드라마".into()], &outcome, false, false);
        assert!(screen.starts_with("「드라마」 — 결정 2 · 트랙 1 · 관문 1 · 현장 2"));
        assert!(screen.contains("2026-11-14 확정 `a|b` 드라마 결정"));
        assert!(screen.contains("드라마 관문 — `x|y` 점검"));
        assert!(screen.contains("[T1] 카드제목 → 카드행동"));
        assert!(!screen.contains("T2"));
        assert!(screen.contains("## 드라마 묶음 (3줄)"));

        let line_out = show_lines(&dir, &["docs/_ops/결정.md:5".into(), "../밖.md:1".into()]);
        assert!(line_out.contains("── docs/_ops/결정.md:5\n| 2026-11-14 | 확정 | `a|b` 드라마 결정 | 근거 |"));
        assert!(line_out.contains("✗ ../밖.md — 이 저장소에 없는 파일이다"));

        let _ = fs::remove_dir_all(&dir);
    }
}
