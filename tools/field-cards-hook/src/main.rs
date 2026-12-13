//! synk-field-cards-hook — Claude Code PreToolUse 현장 지식 카드 훅의 Rust 판.
//!
//! `node tools/현장주입.js 훅`과 같은 입력(stdin JSON)을 받아 같은 stdout·상태 파일·기록.jsonl을 만든다.
//! 어떤 오류에도 끝 코드 0, stdout 비움(fail-open)이다.
//!
//! 환경 변수: SYNK_FIELD_CARDS=off, SYNK_FIELD_CARDS_ROOT, SYNK_FIELD_CARDS_STATE,
//!           SYNK_FIELD_CARDS_NOW_MS(시험용 현재 epoch ms), SYNK_FIELD_CARDS_TODAY(시험용 기준일 YYYY-MM-DD)

use synk_field_cards_hook::{cards, js, rules};
mod repo;
mod selftest;
mod state;

use serde_json::Value;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub const MARK: &str = "〔현장 지식 카드〕";
const REINJECT_MS: f64 = 30.0 * 60.0 * 1000.0;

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

/// 훅 한 번. 출력할 글(JSON 한 줄)이 있으면 Some.
pub fn hook(raw: &str) -> Option<String> {
    let started = Instant::now();
    if std::env::var("SYNK_FIELD_CARDS").ok().as_deref() == Some("off") {
        return None;
    }
    // JSON.parse(raw || 'null'); 객체가 아니면 끝.
    let input: Value = serde_json::from_str(raw).ok()?;
    let obj = input.as_object()?;

    let tool = js::or_empty_string(obj.get("tool_name"));
    let empty = Value::Object(Default::default());
    let ti = match obj.get("tool_input") {
        Some(v @ (Value::Object(_) | Value::Array(_))) => v,
        _ => &empty,
    };
    let (command, file) = match tool.as_str() {
        "Bash" => (js::or_empty_string(ti.get("command")), String::new()),
        "Write" | "Edit" | "MultiEdit" => {
            let fp = ti.get("file_path");
            let f = if js::truthy(fp) { js::to_js_string(fp) } else { js::or_empty_string(ti.get("path")) };
            (String::new(), f)
        }
        _ => return None,
    };

    // 빠른 길: 문맥 규칙에 안 걸리면 저장소도 원장도 보지 않는다.
    let inferred = rules::infer(&command, &file);
    if inferred.is_empty() {
        return None;
    }

    let root = match env("SYNK_FIELD_CARDS_ROOT") {
        Some(r) => repo::resolve(std::path::Path::new(&r))?,
        None => {
            let cwd = obj.get("cwd");
            if !js::truthy(cwd) {
                return None;
            }
            repo::find_repo(cwd?.as_str()?)?
        }
    };

    let now = now_ms();
    let today = env("SYNK_FIELD_CARDS_TODAY").unwrap_or_else(|| js::kst_date(now));
    let ledgers = cards::read_ledgers(&root).ok()?;
    let picked = cards::pick_from(&ledgers, &inferred.stages, &inferred.tools, &command, &file, &today).ok()?;
    if picked.is_empty() {
        return None;
    }

    let dir = state_dir();
    let state_file = dir.join(state::state_file_name(obj.get("session_id")));
    // 읽기 → 압축 경계 → 30분 필터 → 쓰기를 한 잠금 안에서 한다(같은 세션 병렬 호출이 서로의 기록을 덮지 않게).
    // 못 잡으면 덮어쓰지 않고 조용히 끝낸다.
    let _lock = state::acquire_lock(&state_file)?;
    let mut st = match state::read_state(&state_file) {
        state::ReadState::Ok(s) => s,
        state::ReadState::Abort => return None,
    };
    let transcript = match obj.get("transcript_path") {
        Some(Value::String(s)) => s.as_str(),
        _ => "",
    };
    let compact = state::last_compact_ms(transcript);
    st.apply_compact(compact).ok()?;

    let fresh: Vec<&Value> = picked
        .iter()
        .filter(|c| {
            let key = js::to_js_string(c.get("id"));
            let v = st.injected_at(&key);
            let prev = if js::truthy(v) { js::to_number(v) } else { 0.0 };
            prev == 0.0 || prev.is_nan() || (now - prev) >= REINJECT_MS
        })
        .collect();
    if fresh.is_empty() {
        return None;
    }
    for c in &fresh {
        st.set_injected(&js::to_js_string(c.get("id")), js::number_value(now));
    }
    // 저장하지 못했으면 카드도 기록도 내지 않는다(다음 호출이 같은 카드를 다시 꽂는 일을 막는다).
    if !state::atomic_write(&state_file, &st.to_json()) {
        return None;
    }

    let ids: Vec<Value> = fresh.iter().map(|c| c.get("id").cloned().unwrap_or(Value::Null)).collect();
    let session = obj.get("session_id");
    let session_v = if js::truthy(session) { session.cloned().unwrap() } else { Value::from("") };
    let line = format!(
        "{{\"ts\":{},\"session\":{},\"tool\":{},\"ids\":{},\"ms\":{}}}",
        Value::from(js::to_iso_string(now)),
        session_v,
        Value::from(tool.as_str()),
        Value::Array(ids),
        started.elapsed().as_millis()
    );
    state::append_log(&dir, &line);

    let owned: Vec<Value> = fresh.into_iter().cloned().collect();
    let body = cards::render(&owned, MARK, &format!("{} 실행 직전 자동 주입", tool));
    // JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } })와 같은 키 순서·모양.
    Some(format!(
        "{{\"hookSpecificOutput\":{{\"hookEventName\":\"PreToolUse\",\"additionalContext\":{}}}}}",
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
