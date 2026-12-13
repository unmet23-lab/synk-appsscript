use crate::{cards, hook, js, repo, rules, state};
use serde_json::{json, Value};
use std::cmp::Ordering;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

static ENV_LOCK: Mutex<()> = Mutex::new(());

fn temp_dir(tag: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!(
        "fch-{}-{}-{}",
        tag,
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    fs::create_dir_all(&p).unwrap();
    p
}

fn stages(c: &str, f: &str) -> Vec<&'static str> {
    rules::infer(c, f).stages
}

#[test]
fn all_rules_compile() {
    for r in rules::RULES {
        rules::compile(r);
    }
    assert_eq!(rules::RULES.len(), 43);
}

#[test]
fn word_boundary_is_ascii_like_js() {
    // 한글은 JS \w가 아니므로 경계가 생긴다.
    assert!(stages("영상ffmpeg처리", "").contains(&"편집"));
    assert!(stages("x ffprobe_y", "").is_empty());
    assert!(stages("xffmpeg", "").is_empty());
    assert!(stages("깃 git push", "").contains(&"git"));
    assert!(stages("깃git push", "").contains(&"git"));
}

#[test]
fn ignore_case_is_ascii_only() {
    assert!(stages("SEEDREAM 돌리기", "").contains(&"시드림"));
    // JS 비유니코드 /i는 ſ(U+017F)를 s로, K(U+212A)를 k로 접지 않는다.
    assert!(stages("ſeedream", "").is_empty());
    assert!(stages("taskkill", "").contains(&"셸"));
    assert!(stages("tas\u{212A}kill", "").is_empty());
}

#[test]
fn file_only_rule_and_separators() {
    let f = rules::infer("", "C:\\repo\\tools\\검수묶음.mjs");
    assert!(f.stages.contains(&"공개"));
    let c = rules::infer("node tools/검수묶음.mjs", "");
    assert!(!c.stages.contains(&"공개"));
    assert!(c.stages.contains(&"검수"));
    assert!(stages("", "tools/lib/검수증명.mjs").contains(&"공개"));
    assert!(stages("", "a/영상칸\\x").contains(&"플로우"));
}

#[test]
fn dot_and_whitespace_follow_js() {
    let joined = rules::infer("영상관문판 x 마감", "");
    assert!(joined.tools.contains(&"최종본검사.py"));
    let cr = rules::infer("영상관문판\r마감", "");
    assert!(!cr.tools.contains(&"최종본검사.py"));
    assert!(stages("git\u{FEFF}push", "").contains(&"git"));
    assert!(stages("git\u{85}push", "").is_empty());
    assert!(stages("omni 1.2", "").contains(&"플로우"));
    assert!(stages("omni\u{3000}1.2", "").contains(&"플로우"));
}

#[test]
fn ymd_and_iso_dates() {
    assert_eq!(js::parse_ymd_str("2026-12-01"), Some(1_796_083_200_000));
    assert_eq!(js::parse_ymd_str("2026-02-30"), None);
    assert_eq!(js::parse_ymd_str("2024-02-29"), Some(js::days_from_civil(2024, 2, 29) * js::MS_PER_DAY));
    assert_eq!(js::parse_ymd_str("0050-01-01"), None);
    assert_eq!(js::parse_ymd_str("2026-12-01 "), None);
    assert_eq!(js::to_iso_string(1_700_000_000_000.0), "2023-11-14T22:13:20.000Z");
    assert_eq!(js::kst_date(1_700_000_000_000.0), "2023-11-15");
    assert_eq!(js::to_iso_string(-62_167_219_200_000.0), "0000-01-01T00:00:00.000Z");
}

#[test]
fn date_parse_matches_v8_iso_forms() {
    let cases: &[(&str, Option<f64>)] = &[
        ("2026-12-01T10:10:00Z", Some(1796119800000.0)),
        ("2026-12-01T10:10:00.1234Z", Some(1796119800123.0)),
        ("2026-12-01T10:10Z", Some(1796119800000.0)),
        ("2026-12-01T10:10:00+09:00", Some(1796087400000.0)),
        ("2026-12-01T10:10:00+0900", Some(1796087400000.0)),
        ("2026-12-01", Some(1796083200000.0)),
        ("2026-12", Some(1796083200000.0)),
        ("2026", Some(1767225600000.0)),
        ("+002026-12-01T00:00:00Z", Some(1796083200000.0)),
        ("-000000-01-01T00:00:00Z", None),
        ("2026-02-30T00:00:00Z", Some(1772409600000.0)),
        ("2026-12-01T24:00:00Z", Some(1796169600000.0)),
        ("2026-12-01T24:00:01Z", None),
        ("2026-12-01t10:10:00z", Some(1796119800000.0)),
        ("2026-12-01T10:10:60Z", None),
        ("2026-13-01", None),
        ("2026-12-01T10Z", None),
        ("2026-12-01 10:10:00Z", Some(1796119800000.0)),
        (" 2026-12-01T10:10:00Z", None),
        ("2026-12-00", None),
        ("2026-12-01T10:10:00.5+09:30", Some(1796085600500.0)),
    ];
    for (s, want) in cases {
        assert_eq!(js::date_parse(s), *want, "{}", s);
    }
}

#[test]
fn locale_compare_like_icu() {
    let mut v = vec!["aB", "ab", "A1", "a1", "a-b", "a_b"];
    v.sort_by(|a, b| js::locale_compare(a, b));
    assert_eq!(v, ["a_b", "a-b", "a1", "A1", "ab", "aB"]);
    assert_eq!(js::locale_compare("OPS-GIT-01", "OPS-GIT-02"), Ordering::Less);
    assert_eq!(js::locale_compare("VID-10", "VID-9"), Ordering::Less);
}

#[test]
fn session_file_name_per_utf16_unit() {
    assert_eq!(state::state_file_name(Some(&json!("sess-001"))), "sess-001.json");
    assert_eq!(state::state_file_name(None), "default.json");
    assert_eq!(state::state_file_name(Some(&json!(""))), "default.json");
    assert_eq!(state::state_file_name(Some(&json!("가/😀"))), "____.json");
    assert_eq!(state::state_file_name(Some(&json!(12))), "12.json");
    let long = "x".repeat(100);
    assert_eq!(state::state_file_name(Some(&json!(long))).len(), 80 + 5);
}

#[test]
fn js_string_and_number_conversions() {
    assert_eq!(js::number_to_string(1e21), "1e+21");
    assert_eq!(js::number_to_string(1.5e-7), "1.5e-7");
    assert_eq!(js::number_to_string(123.0), "123");
    assert_eq!(js::to_js_string(Some(&json!([1, null, "a"]))), "1,,a");
    assert_eq!(js::to_js_string(None), "undefined");
    assert_eq!(js::to_js_string(Some(&json!({}))), "[object Object]");
    assert!(js::to_number(Some(&json!("abc"))).is_nan());
    assert_eq!(js::to_number(Some(&json!(" 12 "))), 12.0);
    assert_eq!(js::to_number(Some(&json!("0x10"))), 16.0);
    assert!(js::to_number(Some(&json!("inf"))).is_nan());
    assert_eq!(js::js_trim("\u{FEFF} a \u{3000}"), "a");
    assert_eq!(js::js_trim("\u{85}a"), "\u{85}a");
}

fn card(id: &str, stack: &str, checked: &str, tools: Value, stages: Value) -> Value {
    json!({ "id": id, "상태": "활성", "스택": stack, "확인일": checked, "중요도": "보통",
            "도구": tools, "단계": stages, "제목": format!("제목 {}", id), "행동": "행동" })
}

#[test]
fn pick_filters_scores_sorts_and_limits() {
    let ledger = json!({
        "기본유통일": 30,
        "활성스택": { "a": "s1" },
        "은퇴스택": ["old"],
        "카드": [
            card("B-1", "s1", "2026-11-20", json!(["ffmpeg"]), json!(["편집"])),
            card("A-1", "s1", "2026-11-20", json!(["ffmpeg"]), json!(["편집"])),
            card("C-1", "s1", "2026-11-25", json!(["ffmpeg"]), json!(["편집"])),
            card("OLD", "old", "2026-11-25", json!(["ffmpeg"]), json!(["편집"])),
            card("OTHER", "s9", "2026-11-25", json!(["ffmpeg"]), json!(["편집"])),
            card("EXP", "s1", "2026-10-01", json!(["ffmpeg"]), json!(["편집"])),
            card("SND", "s1", "2026-11-25", json!([]), json!(["소리"])),
            json!({ "id": "CODE", "상태": "코드승격", "스택": "s1", "확인일": "2026-11-25", "도구": ["ffmpeg"] }),
        ]
    });
    let inf = rules::infer("ffmpeg -i a.mp4", "");
    let got = cards::pick_from(std::slice::from_ref(&ledger), &inf.stages, &inf.tools, "ffmpeg -i a.mp4", "", "2026-12-01").unwrap();
    let ids: Vec<&str> = got.iter().map(|c| c["id"].as_str().unwrap()).collect();
    // 14+5+1 = 20: C-1(최근 확인) → A-1, B-1(id 순) → SND(5+1)
    assert_eq!(ids, ["C-1", "A-1", "B-1", "SND"]);

    // 1,500자(UTF-16) 상한: 첫 장은 넘어도 넣고 둘째 장부터 끊는다.
    let mut big = ledger.clone();
    big["카드"][0]["행동"] = json!("가".repeat(1600));
    let got = cards::pick_from(&[big], &inf.stages, &inf.tools, "ffmpeg", "", "2026-12-01").unwrap();
    assert_eq!(got.len(), 2);
    let mut huge = ledger;
    huge["카드"][2]["행동"] = json!("가".repeat(1600));
    let got = cards::pick_from(&[huge], &inf.stages, &inf.tools, "ffmpeg", "", "2026-12-01").unwrap();
    assert_eq!(got.len(), 1);
    assert_eq!(got[0]["id"], "C-1");

    assert!(cards::pick_from(&[Value::Null], &inf.stages, &inf.tools, "ffmpeg", "", "2026-12-01").is_err());
}

#[test]
fn ledgers_skip_candidates_bom_and_broken() {
    let root = temp_dir("ledger");
    let dir = root.join("docs").join("현장카드");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("b.json"), "\u{FEFF}{\"카드\":[]}").unwrap();
    fs::write(dir.join("a.json"), "{\"이름\":\"a\"}").unwrap();
    fs::write(dir.join("후보.json"), "{\"카드\":[]}").unwrap();
    fs::write(dir.join("깨짐.json"), "{").unwrap();
    fs::write(dir.join("README.md"), "x").unwrap();
    let got = cards::read_ledgers(&root).unwrap();
    assert_eq!(got.len(), 2);
    assert_eq!(got[0]["이름"], "a");
    fs::remove_dir_all(&root).ok();
}

#[test]
fn compact_boundary_tail_scan() {
    let root = temp_dir("tr");
    let f = root.join("t.jsonl");
    fs::write(
        &f,
        "{\"type\":\"user\"}\n{\"type\":\"system\",\"subtype\":\"compact_boundary\",\"timestamp\":\"2026-12-01T10:10:00Z\"}\n{\"type\":\"system\",\"subtype\":\"compact_boundary\",\"timestamp\":\"2026-12-01T09:00:00Z\"}\r\n{broken compact_boundary\n",
    )
    .unwrap();
    assert_eq!(state::last_compact_ms(f.to_str().unwrap()), 1796119800000.0);
    fs::write(&f, "{\"type\":\"system\",\"subtype\":\"compact_boundary\"}\n").unwrap();
    assert_eq!(state::last_compact_ms(f.to_str().unwrap()), 1.0);
    assert_eq!(state::last_compact_ms(root.join("없음").to_str().unwrap()), 0.0);
    fs::remove_dir_all(&root).ok();
}

#[test]
fn worktree_pointer_finds_shared_repo() {
    let root = temp_dir("wt");
    let shared = root.join("shared");
    let gitdir = shared.join(".git").join("worktrees").join("w1");
    fs::create_dir_all(&gitdir).unwrap();
    fs::create_dir_all(shared.join("docs").join("현장카드")).unwrap();
    fs::write(gitdir.join("commondir"), "../..\n").unwrap();
    let wt = root.join("w1");
    fs::create_dir_all(wt.join("sub")).unwrap();
    fs::write(wt.join(".git"), format!("gitdir: {}\r\n", gitdir.display())).unwrap();
    let found = repo::find_repo(wt.join("sub").to_str().unwrap()).unwrap();
    assert_eq!(found, repo::resolve(&shared).unwrap());
    // .git 폴더(공용 작업본 그 자체)에서 원장이 없으면 못 찾는다.
    let plain = root.join("plain");
    fs::create_dir_all(plain.join(".git")).unwrap();
    assert!(repo::find_repo(plain.to_str().unwrap()).is_none());
    fs::remove_dir_all(&root).ok();
}

#[test]
fn hook_end_to_end_with_30min_window() {
    let _g = ENV_LOCK.lock().unwrap();
    let root = temp_dir("hook");
    let dir = root.join("docs").join("현장카드");
    fs::create_dir_all(&dir).unwrap();
    let ledger = json!({ "활성스택": {"a": "s1"}, "카드": [card("V-1", "s1", "2026-11-30", json!(["ffmpeg"]), json!(["편집"]))] });
    fs::write(dir.join("영상.json"), ledger.to_string()).unwrap();
    let st = root.join("state");
    std::env::set_var("SYNK_FIELD_CARDS_STATE", &st);
    std::env::remove_var("SYNK_FIELD_CARDS_ROOT");
    std::env::remove_var("SYNK_FIELD_CARDS");
    std::env::set_var("SYNK_FIELD_CARDS_TODAY", "2026-12-01");
    let input = json!({ "session_id": "s/1", "cwd": root, "tool_name": "Bash", "tool_input": { "command": "ffmpeg -i x" } }).to_string();

    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700000000000");
    let out = hook(&input).expect("첫 주입");
    let v: Value = serde_json::from_str(&out).unwrap();
    let ctx = v["hookSpecificOutput"]["additionalContext"].as_str().unwrap();
    assert!(ctx.starts_with("〔현장 지식 카드〕 Bash 실행 직전 자동 주입 (1건)\n- [V-1]"));
    let saved: Value = serde_json::from_str(&fs::read_to_string(st.join("s_1.json")).unwrap()).unwrap();
    assert_eq!(saved, json!({ "압축시각": 0, "주입됨": { "V-1": 1700000000000i64 } }));

    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700001799999");
    assert!(hook(&input).is_none());
    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700001800000");
    assert!(hook(&input).is_some());

    let log = fs::read_to_string(st.join("기록.jsonl")).unwrap();
    let lines: Vec<Value> = log.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0]["ts"], "2023-11-14T22:13:20.000Z");
    assert_eq!(lines[0]["ids"], json!(["V-1"]));
    assert_eq!(lines[0]["session"], "s/1");

    // 무매칭 · 지원 외 도구 · 깨진 입력 · 꺼짐
    assert!(hook(&json!({ "cwd": root, "tool_name": "Bash", "tool_input": { "command": "echo hi" } }).to_string()).is_none());
    assert!(hook(&json!({ "cwd": root, "tool_name": "Read", "tool_input": { "file_path": "ffmpeg" } }).to_string()).is_none());
    assert!(hook("{깨짐").is_none());
    std::env::set_var("SYNK_FIELD_CARDS", "off");
    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1800000000000");
    assert!(hook(&input).is_none());
    for k in ["SYNK_FIELD_CARDS", "SYNK_FIELD_CARDS_NOW_MS", "SYNK_FIELD_CARDS_TODAY", "SYNK_FIELD_CARDS_STATE"] {
        std::env::remove_var(k);
    }
    fs::remove_dir_all(&root).ok();
}

#[test]
fn anchors_cover_every_rule() {
    // 갈래마다 조각을 뽑아야 빠른 길이 선다. 조각이 정말 필수인지는 parity.cjs의 4천 건 대조가 확인한다.
    let expect: &[(&str, &[&str])] = &[
        (r#"플로우영상|영상칸[\\/]|omni[_\s-]?1\.2"#, &["플로우영상", "영상칸", "omni"]),
        (r#"\bffmpeg\b|\bffprobe\b|음량마감|나레이션굽기|대본정렬"#, &["ffmpeg", "ffprobe", "음량마감", "나레이션굽기", "대본정렬"]),
        (r#"영상관문판.*굽기전|굽기전검수"#, &["영상관문판", "굽기전검수"]),
        (r#"ego-browser|\bego\s+(?:nodejs|run|open|tabs|eval)\b|taskSpace\s*\("#, &["ego-browser", "ego", "taskspace"]),
        (r#"deploy-security-check|\bclasp\b|(?:^|[\\/])(?:Code|엔진_synkbrief)\.js\b"#, &["deploy-security-check", "clasp", ".js"]),
        (r#"company-release|(?:\b|[\\/])(?:train|operator|local-qa)\.cjs\b|workspace[\\/]server\.mjs|rearm-ops"#, &["company-release", ".cjs", "server.mjs", "rearm-ops"]),
        (r#"\bcodex(?:\.exe)?\b|CODEX_HOME"#, &["codex", "codex_home"]),
        (r#"\bpwsh(?:\.exe)?\b|\bnpx\b|MSYS_NO_PATHCONV"#, &["pwsh", "npx", "msys_no_pathconv"]),
        (r#"\bgit\s+(?:add|commit)\b"#, &["git"]),
        (r#"ab?c|x*yz"#, &["a", "yz"]),
    ];
    for (src, want) in expect {
        let got = rules::anchors(src).unwrap_or_default();
        assert_eq!(got, want.iter().map(|s| s.to_string()).collect::<Vec<_>>(), "{}", src);
    }
    for r in rules::RULES {
        let lits = rules::anchors(r.source).expect(r.source);
        assert!(lits.iter().all(|l| !l.is_empty()));
    }
}

#[test]
fn stdin_cap_rejects_over_4mib() {
    use crate::{read_capped, STDIN_MAX};
    let ok = vec![b'a'; STDIN_MAX as usize];
    assert_eq!(read_capped(&ok[..]).map(|b| b.len()), Some(STDIN_MAX as usize));
    let big = vec![b'a'; STDIN_MAX as usize + 1];
    assert!(read_capped(&big[..]).is_none());
    // 상한 넘는 무한 입력도 STDIN_MAX + 1에서 멈춘다.
    assert!(read_capped(std::io::repeat(b'x')).is_none());
}

#[test]
fn read_state_separates_not_found_from_other_io_errors() {
    use std::io::{Error, ErrorKind};
    let p = std::path::Path::new("x.json");
    let empty = |r: state::ReadState| match r {
        state::ReadState::Ok(s) => Some(s.to_json()),
        state::ReadState::Abort => None,
    };
    assert_eq!(
        empty(state::read_state_with(p, |_| Err(Error::from(ErrorKind::NotFound)))).as_deref(),
        Some(r#"{"압축시각":0,"주입됨":{}}"#)
    );
    // 공유 위반 · 접근 거부가 끝내 풀리지 않으면 빈 상태로 덮어쓰지 않고 멈춘다(처음 + 4번 재시도).
    let mut calls = 0;
    let r = state::read_state_with(p, |_| {
        calls += 1;
        Err(Error::from(ErrorKind::PermissionDenied))
    });
    assert!(empty(r).is_none());
    assert_eq!(calls, 5);
    // 잠깐 막혔다 풀리면 기존 기록을 그대로 읽는다.
    let mut calls = 0;
    let r = state::read_state_with(p, |_| {
        calls += 1;
        if calls < 3 { Err(Error::from(ErrorKind::PermissionDenied)) } else { Ok(r#"{"압축시각":0,"주입됨":{"A":1}}"#.as_bytes().to_vec()) }
    });
    assert_eq!(empty(r).as_deref(), Some(r#"{"압축시각":0,"주입됨":{"A":1}}"#));
    // 깨진 JSON은 Node처럼 빈 상태로 되살린다.
    assert_eq!(empty(state::read_state_with(p, |_| Ok(b"{broken".to_vec()))).as_deref(), Some(r#"{"압축시각":0,"주입됨":{}}"#));
}

#[test]
fn state_lock_is_os_exclusive_times_out_and_releases_on_drop() {
    let root = temp_dir("lock");
    let file = root.join("s.json");
    let lock = state::lock_path(&file);
    let g = state::acquire_lock(&file).expect("첫 잠금");
    assert!(lock.exists());
    // 이미 잡힌 동안은 약 400ms 기다리다 None.
    let t = std::time::Instant::now();
    assert!(state::acquire_lock(&file).is_none(), "잡힌 동안은 못 잡는다");
    let waited = t.elapsed().as_millis();
    assert!((350..2000).contains(&waited), "{}ms", waited);
    // Drop하면 커널이 바로 풀어 주므로 곧장 다시 잡힌다. 잠금 파일은 지우지 않는다.
    drop(g);
    let t = std::time::Instant::now();
    let g = state::acquire_lock(&file).expect("Drop 뒤 바로 재획득");
    assert!(t.elapsed().as_millis() < 100, "Drop 뒤 재획득이 늦다");
    assert!(lock.exists(), "잠금 파일은 남는다(삭제 경합 없음)");
    drop(g);
    // 아무도 잡지 않은 오래된 잠금 파일(크래시가 남긴 것)은 그대로 다시 잡힌다.
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(60);
    fs::File::options().write(true).open(&lock).unwrap().set_modified(old).unwrap();
    let t = std::time::Instant::now();
    let g = state::acquire_lock(&file).expect("남은 잠금 파일 재사용");
    assert!(t.elapsed().as_millis() < 100);
    drop(g);
    fs::remove_dir_all(&root).ok();
}

#[test]
fn state_lock_serializes_concurrent_threads_without_lost_updates() {
    use std::sync::atomic::{AtomicUsize, Ordering as AO};
    use std::sync::Arc;
    let root = temp_dir("lockrace");
    let file = root.join("s.json");
    let counter = root.join("count.txt");
    fs::write(&counter, "0").unwrap();
    let holders = Arc::new(AtomicUsize::new(0));
    let overlap = Arc::new(AtomicUsize::new(0));
    let threads: Vec<_> = (0..8)
        .map(|_| {
            let (file, counter, holders, overlap) = (file.clone(), counter.clone(), holders.clone(), overlap.clone());
            std::thread::spawn(move || {
                // 8개 × 약 10ms는 400ms 대기 안에 끝난다. 혹시 못 잡으면 다시 시도한다.
                let g = loop {
                    if let Some(g) = state::acquire_lock(&file) {
                        break g;
                    }
                };
                if holders.fetch_add(1, AO::SeqCst) != 0 {
                    overlap.fetch_add(1, AO::SeqCst);
                }
                let n: u32 = fs::read_to_string(&counter).unwrap().trim().parse().unwrap();
                std::thread::sleep(std::time::Duration::from_millis(10));
                fs::write(&counter, (n + 1).to_string()).unwrap();
                holders.fetch_sub(1, AO::SeqCst);
                drop(g);
            })
        })
        .collect();
    for t in threads {
        t.join().unwrap();
    }
    assert_eq!(overlap.load(AO::SeqCst), 0, "두 스레드가 동시에 잠금을 쥐었다");
    assert_eq!(fs::read_to_string(&counter).unwrap(), "8", "읽고 쓰기 사이에 갱신이 유실됐다");
    fs::remove_dir_all(&root).ok();
}

#[test]
fn hook_fails_open_without_overwrite_or_log_when_state_unreadable_or_unwritable() {
    let _g = ENV_LOCK.lock().unwrap();
    let root = temp_dir("hookio");
    let dir = root.join("docs").join("현장카드");
    fs::create_dir_all(&dir).unwrap();
    let ledger = json!({ "카드": [card("V-1", "s1", "2026-11-30", json!(["ffmpeg"]), json!(["편집"]))] });
    fs::write(dir.join("영상.json"), ledger.to_string()).unwrap();
    let st = root.join("state");
    fs::create_dir_all(&st).unwrap();
    std::env::set_var("SYNK_FIELD_CARDS_STATE", &st);
    std::env::remove_var("SYNK_FIELD_CARDS_ROOT");
    std::env::remove_var("SYNK_FIELD_CARDS");
    std::env::set_var("SYNK_FIELD_CARDS_TODAY", "2026-12-01");
    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700000000000");
    let input = |s: &str| json!({ "session_id": s, "cwd": root, "tool_name": "Bash", "tool_input": { "command": "ffmpeg -i x" } }).to_string();

    // 상태 자리가 읽히지 않으면(폴더) 빈 상태로 덮지 않고, 카드도 기록도 내지 않는다.
    fs::create_dir_all(st.join("dirstate.json")).unwrap();
    assert!(hook(&input("dirstate")).is_none());
    assert!(st.join("dirstate.json").is_dir());
    // 저장이 실패하면(읽기 전용 상태 파일) 카드와 기록을 내지 않는다.
    let ro = st.join("ro.json");
    fs::write(&ro, r#"{"압축시각":0,"주입됨":{"X":1}}"#).unwrap();
    let mut perm = fs::metadata(&ro).unwrap().permissions();
    perm.set_readonly(true);
    fs::set_permissions(&ro, perm.clone()).unwrap();
    let out = hook(&input("ro"));
    let unchanged = fs::read_to_string(&ro).unwrap() == r#"{"압축시각":0,"주입됨":{"X":1}}"#;
    #[allow(clippy::permissions_set_readonly_false)]
    perm.set_readonly(false);
    fs::set_permissions(&ro, perm).unwrap();
    assert!(unchanged, "읽기 전용 상태 파일이 바뀌었다(저장 실패 경로를 시험하지 못함)");
    assert!(out.is_none(), "저장 실패인데 카드를 냈다");
    assert!(!st.join("기록.jsonl").exists(), "저장 실패인데 발동 기록을 남겼다");
    // 잠금이 잡혀 있으면 기다리다 덮어쓰지 않고 끝낸다.
    let held = state::acquire_lock(&st.join("held.json")).unwrap();
    assert!(hook(&input("held")).is_none());
    assert!(!st.join("held.json").exists());
    drop(held);
    assert!(hook(&input("held")).is_some());
    for k in ["SYNK_FIELD_CARDS_NOW_MS", "SYNK_FIELD_CARDS_TODAY", "SYNK_FIELD_CARDS_STATE"] {
        std::env::remove_var(k);
    }
    fs::remove_dir_all(&root).ok();
}
