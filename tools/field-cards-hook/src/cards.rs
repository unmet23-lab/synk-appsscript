//! `원장읽기` · `스택판정` · `만료판정` · `뽑기` · `한줄모양` · `줄글`.

use crate::js::{cmp_utf16, js_trim, locale_compare, parse_ymd, parse_ymd_str, to_js_string, truthy, utf16_len, MS_PER_DAY};
use serde_json::Value;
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
    let dir = root.join("docs").join("현장카드");
    if fs::metadata(&dir).is_err() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(&dir).map_err(|_| Abort)?;
    let mut names: Vec<String> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".json") && n != CANDIDATE_LEDGER)
        .collect();
    names.sort_by(|a, b| cmp_utf16(a, b));
    let mut out = Vec::with_capacity(names.len());
    for name in names {
        let bytes = match fs::read(dir.join(&name)) {
            Ok(b) => b,
            Err(_) => continue,
        };
        let text = String::from_utf8_lossy(&bytes);
        let text = text.strip_prefix('\u{FEFF}').unwrap_or(&text);
        if let Ok(v) = serde_json::from_str::<Value>(text) {
            out.push(v);
        }
    }
    Ok(out)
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

/// `뽑기({ 뿌리, 명령, 파일, 최대: 5, 최대글자: 1500, 기준일 })`의 점수·정렬·길이 상한. 단계·도구는 `문맥추론` 결과.
pub fn pick_from(
    ledgers: &[Value],
    stages: &[&str],
    tools: &[&str],
    command: &str,
    file: &str,
    today: &str,
) -> Result<Vec<Value>, Abort> {
    let tools_lc: Vec<String> = tools.iter().map(|t| t.to_lowercase()).collect();
    let raw_text = format!("{} {}", command, file).to_lowercase();

    struct Cand<'a> {
        card: &'a Value,
        score: i64,
        checked: i64,
        id: String,
    }
    let mut cands: Vec<Cand> = Vec::new();
    for ledger in ledgers {
        if ledger.is_null() {
            return Err(Abort);
        }
        let cards = match ledger.get("카드") {
            Some(Value::Array(a)) if ledger.is_object() => a,
            _ => continue,
        };
        for c in cards {
            if !c.is_object() || c.get("상태").and_then(|s| s.as_str()) != Some("활성") {
                continue;
            }
            if !stack_valid(c, ledger) || expired(c, ledger, today) {
                continue;
            }
            let mut score = 0i64;
            if let Some(Value::Array(card_tools)) = c.get("도구") {
                for t in card_tools {
                    let t = to_js_string(Some(t)).to_lowercase();
                    let direct = utf16_len(&t) >= 4 && raw_text.contains(&t);
                    if tools_lc.iter().any(|x| *x == t) {
                        score += if direct { 14 } else { 10 };
                    } else if direct {
                        score += 8;
                    }
                }
            }
            if let Some(Value::Array(card_stages)) = c.get("단계") {
                for s in card_stages {
                    if let Some(s) = s.as_str() {
                        if stages.contains(&s) {
                            score += 5;
                        }
                    }
                }
            }
            if score <= 0 {
                continue;
            }
            match c.get("중요도").and_then(|v| v.as_str()) {
                Some("높음") => score += 2,
                Some("보통") => score += 1,
                _ => {}
            }
            cands.push(Cand {
                card: c,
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

    let mut out: Vec<Value> = Vec::new();
    let mut chars = 0usize;
    for h in cands {
        if out.len() >= MAX_CARDS {
            break;
        }
        let len = utf16_len(&line_of(h.card)) + 1;
        if !out.is_empty() && chars + len > MAX_CHARS {
            break;
        }
        out.push(h.card.clone());
        chars += len;
    }
    Ok(out)
}
