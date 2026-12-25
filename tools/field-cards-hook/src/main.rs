//! synk-field-cards-hook — Claude Code 현장 지식 카드 훅의 Rust 판. 실행 직전에는 카드를, 실패 직후에는 맞는 함정 하나를 넣는다.
//!
//! `node tools/현장주입.js 훅`과 같은 입력(stdin JSON)을 받아 같은 stdout·상태 파일·기록.jsonl을 만든다.
//! 어떤 오류에도 끝 코드 0, stdout 비움(fail-open)이다.
//!
//! 환경 변수: SYNK_FIELD_CARDS=off, SYNK_FIELD_CARDS_ROOT, SYNK_FIELD_CARDS_STATE,
//!           SYNK_FIELD_CARDS_NOW_MS(시험용 현재 epoch ms), SYNK_FIELD_CARDS_TODAY(시험용 기준일 YYYY-MM-DD)

use synk_field_cards_hook::{cards, command, js, pitfalls, rules};
mod repo;
mod selftest;
mod state;

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub const MARK: &str = "〔현장 지식 카드〕";
const HOOK_CARDS: usize = 2;
const HOOK_CHARS: usize = 700;
const PITFALL_CHARS: usize = 400;
const REREAD_MAX: u64 = 8 << 20;

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|s| !s.is_empty())
}

fn now_ms() -> f64 {
    if let Some(v) = env("SYNK_FIELD_CARDS_NOW_MS") {
        let n = js::string_to_number(&v);
        if n.is_finite() {
            return n;
        }
    }
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as f64)
        .unwrap_or(0.0)
}

/// `상태폴더()`
fn state_dir() -> PathBuf {
    if let Some(s) = env("SYNK_FIELD_CARDS_STATE") {
        return PathBuf::from(s);
    }
    let base = env("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("synk").join("현장주입")
}

fn card_text(cards: &[Value], tool: &str) -> String {
    cards::render(cards, MARK, &format!("{tool} 실행 직전 자동 주입"))
}

/// `카드고르기`: 실제로 도는 명령이나 고치는 파일에 맞는 카드들.
fn pick_cards(tool: &str, ti: &Value, cwd: &str, root: impl Fn(&str) -> Option<PathBuf>, today: &str) -> Option<Vec<Value>> {
    let text = |key: &str| js::or_empty_string(ti.get(key));
    let (command, file) = match tool {
        "Bash" => (command::running(&text("command"), false), String::new()),
        "PowerShell" => (format!("powershell\n{}", command::running(&text("command"), true)), String::new()),
        _ => {
            let file = Some(text("file_path")).filter(|f| !f.is_empty()).unwrap_or_else(|| text("path"));
            (String::new(), repo::path_in_repo(&file, cwd))
        }
    };
    // 문서에 도구 이름이 들었어도 그 도구를 돌리는 것이 아니다.
    if file.to_ascii_lowercase().ends_with(".md") {
        return None;
    }
    // 빠른 길: 문맥 규칙에 안 걸리면 저장소도 원장도 보지 않는다.
    let inferred = rules::infer(&command, &file);
    if inferred.is_empty() {
        return None;
    }
    let ledgers = cards::read_ledgers(&root("현장카드")?).ok()?;
    cards::matching(&ledgers, &inferred.stages, &inferred.tools, &command, &file, today, true).ok()
}

/// `함정고르기`: 오류 글에 맞는 함정 하나. 읽기만 하는 명령이 찍은 남의 오류 글은 이번 실패의 까닭이 아니다. 끝줄이 셸이 낸 말이면 이번 실패다.
fn pick_pitfall(tool: &str, ti: &Value, error: &str, root: impl Fn(&str) -> Option<PathBuf>, today: &str) -> Option<Vec<Value>> {
    let shell = matches!(tool, "Bash" | "PowerShell");
    let last_line = js::js_trim(error).rsplit('\n').next().unwrap_or("");
    let from_shell = last_line.split(' ').next().is_some_and(|word| word.ends_with("bash:"));
    if shell && !from_shell && command::only_reads(&command::running(&js::or_empty_string(ti.get("command")), tool == "PowerShell")) {
        return None;
    }
    let cards = cards::live_cards(&cards::read_ledgers(&root("현장카드")?).ok()?, today);
    let hit = pitfalls::find(root("현장노트").as_deref(), &cards, error)?;
    Some(vec![json!({ "id": hit.id, "글": pitfalls::render(&hit, PITFALL_CHARS) })])
}

/// 훅 한 번. 출력할 글(JSON 한 줄)이 있으면 Some.
pub fn hook(raw: &str) -> Option<String> {
    let started = Instant::now();
    if std::env::var("SYNK_FIELD_CARDS").ok().as_deref() == Some("off") {
        return None;
    }
    // JSON.parse(raw || 'null'); 객체가 아니면 끝.
    let input: Value = serde_json::from_str(raw).ok()?;
    let obj = input.as_object()?;
    let text = |key: &str| js::or_empty_string(obj.get(key));

    let tool = text("tool_name");
    let event = text("hook_event_name");
    let failed = event == "PostToolUseFailure";
    let known = matches!(tool.as_str(), "Bash" | "PowerShell" | "Write" | "Edit" | "MultiEdit");
    let skip = if failed { js::truthy(obj.get("is_interrupt")) } else { !known };
    if skip {
        return None;
    }
    let ti = obj.get("tool_input").unwrap_or(&Value::Null);
    // Node는 cwd가 글이 아니면 저장소를 찾다 멈춘다.
    let cwd = obj.get("cwd").and_then(Value::as_str).unwrap_or("");
    let root = |folder: &str| match env("SYNK_FIELD_CARDS_ROOT") {
        Some(r) => repo::resolve(Path::new(&r)),
        None => repo::find_repo(cwd, folder),
    };

    let now = now_ms();
    let today = env("SYNK_FIELD_CARDS_TODAY").unwrap_or_else(|| js::kst_date(now));
    let picked = if failed {
        pick_pitfall(&tool, ti, &text("error"), root, &today)?
    } else {
        pick_cards(&tool, ti, cwd, root, &today)?
    };
    if picked.is_empty() {
        return None;
    }

    let dir = state_dir();
    let (session, agent) = (text("session_id"), text("agent_id"));
    // 하위 에이전트는 본 세션과 session_id가 같아 agent_id로 나눈다.
    let context = [session.as_str(), agent.as_str()].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join("_");
    let state_file = dir.join(state::state_file_name(Some(&Value::from(context))));
    // 읽기 → 압축 경계 → 이미 넣은 것 거르기 → 쓰기를 한 잠금 안에서 한다(같은 세션 병렬 호출이 서로의 기록을 덮지 않게).
    // 못 잡으면 덮어쓰지 않고 조용히 끝낸다.
    let _lock = state::acquire_lock(&state_file)?;
    let mut st = match state::read_state(&state_file) {
        state::ReadState::Ok(s) => s,
        state::ReadState::Abort => return None,
    };
    let read = st.follow(&state::transcript_of(&text("transcript_path"), &agent)).ok()?;

    // 두 장을 넘는 나머지는 그 도구를 다시 쓸 때 들어간다.
    let unseen = |c: &Value| !js::truthy(st.injected_at(&js::to_js_string(c.get("id"))));
    let mut fresh: Vec<Value> = picked.into_iter().filter(unseen).take(HOOK_CARDS).collect();
    // 넣을 것이 없으면 적지 않는다. 많이 읽었을 때만 다음에 또 읽지 않게 자리를 옮겨 적는다.
    if fresh.is_empty() && read <= REREAD_MAX {
        return None;
    }
    if !failed && fresh.len() > 1 && js::utf16_len(&card_text(&fresh, &tool)) > HOOK_CHARS {
        fresh.pop();
    }
    for c in &fresh {
        st.set_injected(&js::to_js_string(c.get("id")), js::number_value(now));
    }
    // 저장하지 못했으면 카드도 기록도 내지 않는다(다음 호출이 같은 카드를 다시 꽂는 일을 막는다).
    if !state::atomic_write(&state_file, &st.to_json()) || fresh.is_empty() {
        return None;
    }

    let body = if failed { js::to_js_string(fresh[0].get("글")) } else { card_text(&fresh, &tool) };
    let ids: Vec<Value> = fresh.iter().map(|c| c.get("id").cloned().unwrap_or(Value::Null)).collect();
    let agent = if agent.is_empty() { String::new() } else { format!(",\"agent\":{}", Value::from(agent)) };
    let line = format!(
        "{{\"ts\":{},\"session\":{}{agent},\"tool\":{},\"ids\":{},\"chars\":{},\"ms\":{}}}",
        Value::from(js::to_iso_string(now)),
        Value::from(session),
        Value::from(tool),
        Value::Array(ids),
        js::utf16_len(&body),
        started.elapsed().as_millis()
    );
    state::append_log(&dir, &line);

    // JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } })와 같은 키 순서·모양.
    let event = if event.is_empty() { "PreToolUse".into() } else { event };
    Some(format!(
        "{{\"hookSpecificOutput\":{{\"hookEventName\":{},\"additionalContext\":{}}}}}",
        Value::from(event),
        Value::from(body)
    ))
}

/// stdin 상한. 이보다 크면(긴 Write 본문 등) 읽다 말고 조용히 끝낸다.
pub const STDIN_MAX: u64 = 4 * 1024 * 1024;

/// 최대 STDIN_MAX + 1바이트만 읽어, 넘거나 읽기 오류면 None.
pub fn read_capped(r: impl Read) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    r.take(STDIN_MAX + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > STDIN_MAX {
        return None;
    }
    Some(bytes)
}

fn run() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("--selftest") {
        selftest::run(args.get(1).map(String::as_str).unwrap_or(""));
        return;
    }
    if std::env::var("SYNK_FIELD_CARDS").ok().as_deref() == Some("off") {
        return;
    }
    let bytes = match read_capped(std::io::stdin().lock()) {
        Some(b) => b,
        None => return,
    };
    // Node `readFileSync(0, 'utf8')`처럼 잘못된 UTF-8은 U+FFFD로 바꿔 읽는다.
    let raw = String::from_utf8_lossy(&bytes);
    if let Some(out) = hook(&raw) {
        let mut so = std::io::stdout().lock();
        let _ = so.write_all(out.as_bytes());
        let _ = so.flush();
    }
}

fn main() {
    std::panic::set_hook(Box::new(|_| {}));
    let _ = std::panic::catch_unwind(run);
    std::process::exit(0);
}

#[cfg(test)]
mod tests;
