use crate::{cards, hook, js, pitfalls, repo, rules, state};
use serde_json::{json, Value};
use std::cmp::Ordering;
use std::fs;
use std::io::Write;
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
}

#[test]
fn names_match_as_whole_words() {
    assert!(stages("영상 ffmpeg 처리", "").contains(&"편집"));
    for text in ["영상ffmpeg처리", "x ffprobe_y", "xffmpeg", "깃git push"] {
        assert!(stages(text, "").is_empty(), "{text}");
    }
    assert!(stages("깃 git push", "").contains(&"git"));
}

#[test]
fn names_ignore_case_like_js() {
    assert!(stages("TaskKill /PID 1", "").contains(&"셸"));
    // JS toLowerCase와 같이 ſ(U+017F)는 s로 접지 않고 K(U+212A)는 k로 접는다.
    assert!(stages("ta\u{17F}kkill", "").is_empty());
    assert!(stages("tas\u{212A}kill", "").contains(&"셸"));
}

#[test]
fn file_path_separators() {
    assert!(stages("", "C:\\repo\\tools\\codex계정.js").contains(&"검수"));
    assert!(stages("", "a/영상칸\\x").contains(&"플로우"));
}

#[test]
fn whitespace_follows_js() {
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
    assert!(js::string_to_number("abc").is_nan());
    assert_eq!(js::string_to_number(" 12 "), 12.0);
    assert_eq!(js::string_to_number("0x10"), 16.0);
    assert!(js::string_to_number("inf").is_nan());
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
    let pick = |ledger: &Value, command: &str, max: usize| {
        cards::pick_with_limit([ledger], &inf.stages, &inf.tools, command, "", "2026-12-01", max)
    };
    let ids = |got: Vec<Value>| got.iter().map(|c| c["id"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    // 14+5+1 = 20: C-1(최근 확인) → A-1, B-1(id 순) → SND(5+1)
    assert_eq!(ids(pick(&ledger, "ffmpeg -i a.mp4", cards::MAX_CARDS).unwrap()), ["C-1", "A-1", "B-1", "SND"]);
    assert_eq!(pick(&ledger, "ffmpeg -i a.mp4", 2).unwrap().len(), 2);
    // 훅은 도구가 맞는 카드만 본다. SND는 단계만 같다.
    let tool_only = cards::matching([&ledger], &inf.stages, &inf.tools, "ffmpeg -i a.mp4", "", "2026-12-01", true).unwrap();
    assert_eq!(ids(tool_only), ["C-1", "A-1", "B-1"]);

    // 1,500자(UTF-16) 상한: 첫 장은 넘어도 넣고 둘째 장부터 끊는다.
    let mut big = ledger.clone();
    big["카드"][0]["행동"] = json!("가".repeat(1600));
    let got = pick(&big, "ffmpeg", cards::MAX_CARDS).unwrap();
    assert_eq!(got.len(), 2);
    let mut huge = ledger;
    huge["카드"][2]["행동"] = json!("가".repeat(1600));
    let got = pick(&huge, "ffmpeg", cards::MAX_CARDS).unwrap();
    assert_eq!(got.len(), 1);
    assert_eq!(got[0]["id"], "C-1");

    assert!(pick(&Value::Null, "ffmpeg", cards::MAX_CARDS).is_err());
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
fn compaction_is_looked_for_only_in_lines_added_since_last_time() {
    let root = temp_dir("tr");
    let log = root.join("t.jsonl");
    let mut st = state::State::Object(Default::default());
    // 한 줄을 더 쓴 뒤, 앞서 넣은 카드가 비워지는가.
    let mut cleared_by = |line: &str| {
        fs::File::options().create(true).append(true).open(&log).unwrap().write_all(line.as_bytes()).unwrap();
        st.follow(log.to_str().unwrap()).unwrap();
        let cleared = st.injected_at("A").is_none();
        st.set_injected("A", json!(1));
        cleared
    };
    let boundary = "{\"type\":\"system\",\"subtype\":\"compact_boundary\"}\r\n";
    assert!(cleared_by(boundary), "처음 보는 기록");
    assert!(!cleared_by("{\"type\":\"user\"}\n"), "이미 본 압축은 다시 세지 않는다");
    assert!(!cleared_by("{\"type\":\"user\",\"text\":\"\\\"subtype\\\":\\\"compact_boundary\\\"\"}\n{compact_boundary\n"), "인용한 말과 깨진 줄");
    assert!(cleared_by(&format!("{boundary}{}\n", "x".repeat(3 << 20))), "압축 뒤로 많이 쌓여도 찾는다");
    let (half, rest) = boundary.split_at(20);
    assert!(!cleared_by(half), "아직 쓰는 중인 줄");
    assert!(cleared_by(rest), "다 쓴 뒤에 처음부터 읽는다");
    fs::write(&log, "").unwrap();
    assert!(cleared_by(""), "기록이 줄었다");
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
    let found = repo::find_repo(wt.join("sub").to_str().unwrap(), "현장카드").unwrap();
    assert_eq!(found, repo::resolve(&shared).unwrap());
    // .git 폴더(공용 작업본 그 자체)에서 원장이 없으면 못 찾는다.
    let plain = root.join("plain");
    fs::create_dir_all(plain.join(".git")).unwrap();
    assert!(repo::find_repo(plain.to_str().unwrap(), "현장카드").is_none());
    // 파일은 저장소에서 잰 경로로 본다. 사본 이름에 든 낱말과 저장소 밖 파일은 걸리지 않는다.
    let file = wt.join("sub").join("codex.js");
    assert_eq!(PathBuf::from(repo::path_in_repo(file.to_str().unwrap(), "")), PathBuf::from("sub").join("codex.js"));
    assert_eq!(PathBuf::from(repo::path_in_repo("codex.js", wt.join("sub").to_str().unwrap())), PathBuf::from("sub").join("codex.js"));
    assert_eq!(repo::path_in_repo(root.join("codex.js").to_str().unwrap(), ""), "");
    assert_eq!(repo::path_in_repo("", plain.to_str().unwrap()), "");
    fs::remove_dir_all(&root).ok();
}

#[test]
fn agent_transcript_is_found_next_to_the_main_one() {
    let root = temp_dir("agent");
    let main = root.join("s1.jsonl");
    let subs = root.join("s1").join("subagents");
    let flow = subs.join("workflows").join("wf_1");
    fs::create_dir_all(&flow).unwrap();
    fs::write(subs.join("agent-a.jsonl"), "").unwrap();
    fs::write(flow.join("agent-b.jsonl"), "").unwrap();
    let main = main.to_str().unwrap();
    assert_eq!(state::transcript_of(main, ""), main);
    assert_eq!(PathBuf::from(state::transcript_of(main, "a")), subs.join("agent-a.jsonl"));
    assert_eq!(PathBuf::from(state::transcript_of(main, "b")), flow.join("agent-b.jsonl"));
    assert_eq!(state::transcript_of(main, "없음"), "");
    fs::remove_dir_all(&root).ok();
}

#[test]
fn hook_injects_a_card_once_until_compaction() {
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
    let transcript = root.join("t.jsonl");
    fs::write(&transcript, "{}\n").unwrap();
    let input = json!({ "session_id": "s/1", "cwd": root, "transcript_path": transcript, "tool_name": "Bash", "tool_input": { "command": "ffmpeg -i x" } }).to_string();

    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700000000000");
    let out = hook(&input).expect("첫 주입");
    let v: Value = serde_json::from_str(&out).unwrap();
    let ctx = v["hookSpecificOutput"]["additionalContext"].as_str().unwrap();
    assert!(ctx.starts_with("〔현장 지식 카드〕 Bash 실행 직전 자동 주입 (1건)\n- [V-1]"));
    let saved: Value = serde_json::from_str(&fs::read_to_string(st.join("s_1.json")).unwrap()).unwrap();
    assert_eq!(saved, json!({ "읽은곳": 3, "주입됨": { "V-1": 1700000000000i64 } }));

    // 하루가 지나도 압축 전이면 다시 넣지 않는다. 같은 세션의 하위 에이전트는 따로 센다.
    std::env::set_var("SYNK_FIELD_CARDS_NOW_MS", "1700086400000");
    assert!(hook(&input).is_none());
    let agent = input.replacen('{', "{\"agent_id\":\"a1\",", 1);
    assert!(hook(&agent).is_some());
    assert!(hook(&agent).is_none());
    fs::write(&transcript, "{}\n{\"type\":\"system\",\"subtype\":\"compact_boundary\"}\n").unwrap();
    assert!(hook(&agent).is_none());
    assert!(hook(&input).is_some());

    let log = fs::read_to_string(st.join("기록.jsonl")).unwrap();
    let lines: Vec<Value> = log.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
    assert_eq!(lines.len(), 3);
    assert_eq!(lines[0]["ts"], "2023-11-14T22:13:20.000Z");
    assert_eq!(lines[0]["ids"], json!(["V-1"]));
    assert_eq!(lines[0]["session"], "s/1");
    assert_eq!(lines[0]["chars"], js::utf16_len(ctx));
    assert_eq!((&lines[0]["agent"], &lines[1]["agent"]), (&Value::Null, &json!("a1")));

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
fn pitfall_needs_a_quoted_error_long_enough_to_be_sure() {
    let root = temp_dir("pitfall");
    let dir = root.join("docs").join("현장노트");
    fs::create_dir_all(dir.join("지난기록")).unwrap();
    let item = |title: &str, symptom: &str| format!("### {title}\r\n- 증상: {symptom}\r\n- 고침: {title}의 고침.\r\n");
    let note = [
        item("하나", "「원격 판과 N곳이 겹친다 — 코드 파일은 손으로 합친다고 하며 멈춘다」가 떴다"),
        item("둘", "`Permission denied`만 떴다"),
        item("셋", "`could not lock config file .git/config: File exists`"),
    ];
    fs::write(dir.join("깃.md"), format!("# 깃\r\n## 절\r\n{}", note.concat())).unwrap();
    fs::write(dir.join("지난기록").join("깃.md"), item("셋의 옛 판", "`could not lock config file .git/config: File exists`")).unwrap();
    fs::write(dir.join("README.md"), item("안내", "`Unable to negotiate with host port 22: no matching key`")).unwrap();
    let find = |error: &str| pitfalls::find(Some(&root), &[], error);

    // 숫자는 「N」으로 적은 것과 같다고 본다.
    let hit = find("Exit code 1\n원격 판과 3곳이  겹친다 — 코드 파일은 손으로 합친다고 하며 멈춘다").unwrap();
    assert_eq!(hit.place, "docs/현장노트/깃.md:3");
    assert_eq!(pitfalls::render(&hit, 400), "〔현장 노트〕 하나 (docs/현장노트/깃.md:3)\n고침: 하나의 고침.");
    // 점수가 같으면 지금 노트가 먼저다.
    assert_eq!(find("error: could not lock config file .git/config: File exists").unwrap().title, "셋");
    // 짧은 인용, 안내 파일, 끝에서 먼 줄은 확신하지 않는다.
    assert!(find("ls: Permission denied").is_none());
    assert!(find("Unable to negotiate with host port 22: no matching key").is_none());
    assert!(find(&format!("could not lock config file .git/config: File exists{}", "\n줄".repeat(30))).is_none());

    // 「실패」 단계 카드가 노트보다 먼저고, 자리는 원문이 가리키는 항목의 줄이다.
    let mut failure = card("F-1", "s", "2026-12-01", json!(["git"]), json!(["실패"]));
    failure["제목"] = json!("설정이 잠겨 「could not lock config file」로 멈춘다");
    failure["원문"] = json!("docs/현장노트/깃.md#셋");
    let hit = pitfalls::find(Some(&root), &[failure], "could not lock config file .git/config: File exists").unwrap();
    assert_eq!((hit.id.as_str(), hit.place.as_str()), ("F-1", "docs/현장노트/깃.md:9"));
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
        Some(r#"{"주입됨":{}}"#)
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
        if calls < 3 { Err(Error::from(ErrorKind::PermissionDenied)) } else { Ok(r#"{"읽은곳":7,"주입됨":{"A":1}}"#.as_bytes().to_vec()) }
    });
    assert_eq!(empty(r).as_deref(), Some(r#"{"읽은곳":7,"주입됨":{"A":1}}"#));
    // 깨진 JSON은 Node처럼 빈 상태로 되살린다.
    assert_eq!(empty(state::read_state_with(p, |_| Ok(b"{broken".to_vec()))).as_deref(), Some(r#"{"주입됨":{}}"#));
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
    fs::write(&ro, r#"{"주입됨":{"X":1}}"#).unwrap();
    let mut perm = fs::metadata(&ro).unwrap().permissions();
    perm.set_readonly(true);
    fs::set_permissions(&ro, perm.clone()).unwrap();
    let out = hook(&input("ro"));
    let unchanged = fs::read_to_string(&ro).unwrap() == r#"{"주입됨":{"X":1}}"#;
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
