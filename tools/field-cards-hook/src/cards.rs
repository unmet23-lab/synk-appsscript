//! `원장읽기` · `스택판정` · `만료판정` · `뽑기` · `한줄모양` · `줄글`.

use crate::js::{cmp_utf16, js_trim, locale_compare, parse_ymd, parse_ymd_str, to_js_string, truthy, utf16_len, MS_PER_DAY};
use crate::rules::{comparable, named};
use serde_json::Value;
use std::borrow::Borrow;
use std::fs;
use std::path::Path;

pub const MAX_CARDS: usize = 5;
pub const MAX_CHARS: usize = 1500;
const DEFAULT_SHELF_DAYS: f64 = 45.0;
const CANDIDATE_LEDGER: &str = "후보.json";

/// 원장 하나가 JSON `null`이면 JS에서 `내용.카드`가 TypeError를 던져 훅 전체가 조용히 끝난다. 그 경우 Err.
#[derive(Debug)]
pub struct Abort;

/// `원장읽기(뿌리, { 제외: ['후보.json'] })` — 파일 이름 UTF-16 순, BOM 제거, 깨진 JSON은 건너뜀.
pub fn read_ledgers(root: &Path) -> Result<Vec<Value>, Abort> {
    Ok(stream_ledgers(root)?.collect())
}

/// 파일을 하나씩 읽어 선택되지 않은 원장과 카드는 다음 파일 전에 놓는다.
pub fn stream_ledgers(root: &Path) -> Result<impl Iterator<Item = Value>, Abort> {
    let dir = root.join("docs").join("현장카드");
    let entries = match fs::read_dir(&dir) {
        Ok(rows) => Some(rows),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err(Abort),
    }.into_iter().flatten();
    let mut names: Vec<String> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".json") && n != CANDIDATE_LEDGER)
        .collect();
    names.sort_by(|a, b| cmp_utf16(a, b));
    Ok(names.into_iter().filter_map(move |name| {
        let data = fs::read(dir.join(name)).ok()?;
        let text = String::from_utf8_lossy(&data);
        serde_json::from_str(text.strip_prefix('\u{feff}').unwrap_or(&text)).ok()
    }))
}

/// JS `Object.values(v)`의 문자열 원소와 전체 개수.
fn object_values(v: Option<&Value>) -> (Vec<String>, usize) {
    match v {
        Some(Value::Object(m)) => (
            m.values().filter_map(|x| x.as_str().map(String::from)).collect(),
            m.len(),
        ),
        Some(Value::Array(a)) => (
            a.iter().filter_map(|x| x.as_str().map(String::from)).collect(),
            a.len(),
        ),
        Some(Value::String(s)) => {
            let units = s.encode_utf16().count();
            (
                s.chars().filter(|c| (*c as u32) < 0x1_0000).map(|c| c.to_string()).collect(),
                units,
            )
        }
        _ => (Vec::new(), 0),
    }
}

/// `스택판정(카드, 원장).유효`
pub fn stack_valid(card: &Value, ledger: &Value) -> bool {
    let active_raw = ledger.get("활성스택");
    let (active, active_size) = if truthy(active_raw) { object_values(active_raw) } else { (Vec::new(), 0) };
    let retired: Vec<&str> = match ledger.get("은퇴스택") {
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str()).collect(),
        _ => Vec::new(),
    };
    let raw = card.get("스택");
    let stack_s = if truthy(raw) { to_js_string(raw) } else { String::new() };
    let stack = js_trim(&stack_s);
    if stack.is_empty() || retired.contains(&stack) {
        return false;
    }
    !(active_size > 0 && !active.iter().any(|a| a == stack))
}

fn positive_integer(v: Option<&Value>) -> Option<f64> {
    let f = v?.as_f64()?;
    (f.is_finite() && f.fract() == 0.0 && f > 0.0).then_some(f)
}

/// `만료판정(카드, 원장, 기준일).만료`
pub fn expired(card: &Value, ledger: &Value, today: &str) -> bool {
    let limit = positive_integer(card.get("유통일"))
        .or_else(|| positive_integer(ledger.get("기본유통일")))
        .unwrap_or(DEFAULT_SHELF_DAYS);
    match (parse_ymd_str(today), parse_ymd(card.get("확인일"))) {
        (Some(a), Some(b)) => ((a - b).div_euclid(MS_PER_DAY)) as f64 > limit,
        _ => true,
    }
}

/// 원장 하나에서 지금 꽂아도 되는 카드(`산카드들`의 거르기).
fn live<'a>(ledger: &'a Value, today: &'a str) -> impl Iterator<Item = &'a Value> {
    let cards = ledger.get("카드").and_then(Value::as_array).into_iter().flatten();
    cards.filter(move |c| {
        c.is_object()
            && c.get("상태").and_then(|s| s.as_str()) == Some("활성")
            && stack_valid(c, ledger)
            && !expired(c, ledger, today)
    })
}

/// `산카드들(뿌리, { 기준일 })`
pub fn live_cards(ledgers: &[Value], today: &str) -> Vec<Value> {
    ledgers.iter().flat_map(|l| live(l, today)).cloned().collect()
}

/// 오류가 난 뒤에만 쓸모가 있는 카드의 단계. 실행 직전에는 꽂지 않는다.
const FAILURE_STAGE: &str = "실패";

/// `한줄모양(카드)`
pub fn line_of(card: &Value) -> String {
    format!(
        "- [{}] {} → {}",
        to_js_string(card.get("id")),
        to_js_string(card.get("제목")),
        to_js_string(card.get("행동"))
    )
}

/// `줄글(카드들, { 말머리, 머리말 })`
pub fn render(cards: &[Value], mark: &str, lead: &str) -> String {
    let mut out = format!("{} {} ({}건)", mark, lead, cards.len());
    for c in cards {
        out.push('\n');
        out.push_str(&line_of(c));
    }
    out
}

/// `맞는카드({ 뿌리, 명령, 파일, 기준일, 도구만 })`: 맞는 카드를 점수가 높은 차례로 모두. 단계·도구는 `문맥추론` 결과.
/// `tool_only`면 단계 이름만 같은 다른 도구의 카드를 뺀다.
pub fn matching(
    ledgers: impl IntoIterator<Item = impl Borrow<Value>>,
    stages: &[&str],
    tools: &[&str],
    command: &str,
    file: &str,
    today: &str,
    tool_only: bool,
) -> Result<Vec<Value>, Abort> {
    let tools_lc: Vec<String> = tools.iter().map(|t| t.to_lowercase()).collect();
    let raw_text = comparable(command, file);

    struct Cand {
        card: Value,
        score: i64,
        checked: i64,
        id: String,
    }
    let mut cands: Vec<Cand> = Vec::new();
    for ledger in ledgers {
        let ledger = ledger.borrow();
        if ledger.is_null() {
            return Err(Abort);
        }
        for c in live(ledger, today) {
            let card_stages: Vec<&str> = match c.get("단계") {
                Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect(),
                _ => Vec::new(),
            };
            if card_stages.contains(&FAILURE_STAGE) && !stages.contains(&FAILURE_STAGE) {
                continue;
            }
            let mut score = 0i64;
            if let Some(Value::Array(card_tools)) = c.get("도구") {
                for t in card_tools {
                    let t = to_js_string(Some(t)).to_lowercase();
                    let direct = utf16_len(&t) >= 4 && named(&raw_text, &t);
                    if tools_lc.contains(&t) {
                        score += if direct { 14 } else { 10 };
                    } else if direct {
                        score += 8;
                    }
                }
            }
            if tool_only && score == 0 {
                continue;
            }
            score += 5 * card_stages.iter().filter(|s| stages.contains(*s)).count() as i64;
            if score <= 0 {
                continue;
            }
            match c.get("중요도").and_then(|v| v.as_str()) {
                Some("높음") => score += 2,
                Some("보통") => score += 1,
                _ => {}
            }
            cands.push(Cand {
                card: c.clone(),
                score,
                checked: parse_ymd(c.get("확인일")).unwrap_or(0),
                id: to_js_string(c.get("id")),
            });
        }
    }
    cands.sort_by(|a, b| {
        b.score
            .cmp(&a.score)
            .then(b.checked.cmp(&a.checked))
            .then_with(|| locale_compare(&a.id, &b.id))
    });
    Ok(cands.into_iter().map(|c| c.card).collect())
}

/// `뽑기({ …, 최대 })`: 맞는 카드를 `max_cards`장, 1,500자까지만.
pub fn pick_with_limit(
    ledgers: impl IntoIterator<Item = impl Borrow<Value>>,
    stages: &[&str],
    tools: &[&str],
    command: &str,
    file: &str,
    today: &str,
    max_cards: usize,
) -> Result<Vec<Value>, Abort> {
    let mut out: Vec<Value> = Vec::new();
    let mut chars = 0usize;
    for card in matching(ledgers, stages, tools, command, file, today, false)? {
        if out.len() >= max_cards {
            break;
        }
        let len = utf16_len(&line_of(&card)) + 1;
        if !out.is_empty() && chars + len > MAX_CHARS {
            break;
        }
        out.push(card);
        chars += len;
    }
    Ok(out)
}
