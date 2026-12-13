//! One conversion for the weekly eligibility count and the actual sender.
use super::*;
use serde::Deserialize;
use serde_json::value::RawValue;
use sha2::{Digest, Sha256};

pub const ALLOWED_RPCS: [&str; 7] = [
    "ingest_anon_decision_trace",
    "ingest_anon_micro_signal",
    "ingest_anon_human_diff",
    "system_ingest_user_spooled_trace",
    "system_ingest_user_spooled_micro_signal",
    "system_ingest_user_spooled_human_diff",
    "system_ingest_delayed_reward",
];
pub const LAYERS: [&str; 5] = [
    "L0_CODE",
    "L1_SOVEREIGN_MODEL",
    "L1_EXTERNAL_DECISION",
    "L2_SYSTEM2_LLM",
    "L3_HUMAN",
];
pub fn signature(s: &str) -> bool {
    (3..=120).contains(&s.len())
        && s.as_bytes()[0].is_ascii_lowercase()
        && s.bytes()
            .all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || b"_.-".contains(&x))
}
pub struct Call {
    pub rpc: &'static str,
    pub body: String,
}
fn uuid(v: &Value) -> Option<String> {
    let s = v.as_str()?;
    (s.len() == 36
        && s.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        }))
    .then(|| s.to_ascii_lowercase())
}
fn hash(s: &str) -> String {
    format!("{:x}", Sha256::digest(s.as_bytes()))
}
fn number(v: &Value) -> Option<f64> {
    match v {
        Value::String(s) if s.trim().is_empty() => Some(0.),
        Value::String(s) => s.trim().parse::<f64>().ok().filter(|n| n.is_finite()),
        Value::Bool(b) => Some(u8::from(*b) as f64),
        Value::Null => Some(0.),
        _ => v.as_f64(),
    }
}
fn js_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Object(_) => "[object Object]".into(),
        Value::Array(a) => a
            .iter()
            .map(|x| {
                if x.is_null() {
                    String::new()
                } else {
                    js_string(x)
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        _ => v.to_string(),
    }
}
fn array(v: &Value) -> Value {
    if v.is_array() { v.clone() } else { json!([]) }
}
// Normalize only generated arguments, never pre-serialized RPC bodies.
fn normalize_numbers(value: &mut Value) {
    match value {
        Value::Object(map) => map.values_mut().for_each(normalize_numbers),
        Value::Array(items) => items.iter_mut().for_each(normalize_numbers),
        Value::Number(n) if n.is_f64() => {
            if let Some(x) = n.as_f64()
                && x.is_finite()
                && x.fract() == 0.0
                && (i64::MIN as f64..-(i64::MIN as f64)).contains(&x)
            {
                *value = Value::from(x as i64);
            }
        }
        _ => {}
    }
}
fn make(rpc: &'static str, mut args: Value) -> Call {
    normalize_numbers(&mut args);
    Call {
        rpc,
        body: args.to_string(),
    }
}
#[derive(Deserialize)]
struct Direct<'a> {
    #[serde(rename = "rpcName")]
    rpc: String,
    #[serde(borrow, rename = "rpcArgs")]
    args: &'a RawValue,
}
pub fn calls(raw: &RawValue, salt: &str) -> Option<Vec<Call>> {
    // Never run ready-to-send RPC arguments through a number conversion.
    if let Ok(call) = serde_json::from_str::<Direct>(raw.get()) {
        let rpc = *ALLOWED_RPCS.iter().find(|&&x| x == call.rpc)?;
        return call.args.get().starts_with('{').then(|| {
            vec![Call {
                rpc,
                body: call.args.get().into(),
            }]
        });
    }
    let r: Value = serde_json::from_str(raw.get()).ok()?;
    if r.get("rpcName").is_some() || r.get("rpcArgs").is_some() {
        return None;
    }
    let seed = r["seed"].as_str().filter(|s| !s.is_empty())?;
    let trace = uuid(&r["trace_id"])?;
    let mut task = r["taskSignature"].as_str().unwrap_or_default().to_owned();
    let mut unit = r["businessUnit"].as_str().unwrap_or_default();
    let mut layer = r["executionLayer"].as_str().unwrap_or_default();
    if layer == "L2_LLM" {
        layer = "L2_SYSTEM2_LLM"
    }
    let mut provider = r["provider"].as_str().unwrap_or_default();
    let mut state = json!({});
    if let Some(source) = r.get("source") {
        state["source"] = source.clone()
    }
    if let Some(fields) = r["stateSnapshot"].as_object() {
        state.as_object_mut()?.extend(fields.clone())
    }
    let mut candidates = array(&r["candidateActions"]);
    let mut chosen = r["chosenAction"].clone();
    let mut second = None;
    let claim = hash(&format!(
        "claim:{salt}:{}",
        if r["traceSeed"].is_null() {
            seed.to_owned()
        } else {
            js_string(&r["traceSeed"])
        }
    ));
    let session = format!("anon_{}", &hash(&claim)[..32]);
    match r["recordKind"].as_str()? {
        "decision_trace" => (),
        "taste_human_diff" => {
            let rejected = array(&r["rejectedAlternatives"]);
            if r["source"] == "review_patch_resolved" {
                if candidates == json!([]) {
                    candidates = rejected
                }
                if !chosen.is_object() {
                    chosen = r["humanFinalPayload"].clone()
                }
                layer = "L2_SYSTEM2_LLM";
                if provider.is_empty() {
                    provider = "internal-review-capture"
                }
            } else {
                if !r["aiDraftPayload"].is_object() {
                    return None;
                }
                chosen = r["humanFinalPayload"].clone();
                layer = "L3_HUMAN";
                provider = "internal-taste-capture";
                if candidates == json!([]) {
                    candidates = if r["stateSnapshot"]["후보"]
                        .as_array()
                        .is_some_and(|a| !a.is_empty())
                    {
                        r["stateSnapshot"]["후보"].clone()
                    } else if let Some(picks) = chosen["고름"].as_array() {
                        let mut list = Vec::new();
                        for x in picks.iter().chain(rejected.as_array()?) {
                            if x.is_object() || x.is_array() || !list.contains(x) {
                                list.push(x.clone())
                            }
                        }
                        Value::Array(list)
                    } else {
                        rejected.clone()
                    };
                }
                let tags: Vec<_> = r["tags"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(js_string)
                    .collect();
                second = Some(make(
                    "ingest_anon_human_diff",
                    json!({
                        "p_diff_id":uuid(&r["diff_id"])?,"p_trace_id":trace,
                        "p_anonymous_session_id":session,"p_claim_secret":claim,
                        "p_ai_draft_payload":r["aiDraftPayload"],"p_human_final_payload":chosen,
                        "p_rejected_alternatives":rejected,"p_taste_or_error_tags":tags
                    }),
                ));
            }
        }
        "delayed_reward" => {
            let horizon = r["rewardHorizon"].as_str()?;
            if !matches!(
                horizon,
                "IMMEDIATE"
                    | "MOTIF_ZERO_EDIT"
                    | "D1_RETENTION"
                    | "D3_DRAMA_TRANSFER"
                    | "D7_UNASSISTED_TRANSFER"
                    | "D14_FEATURE_OUTCOME"
                    | "LEVEL_AUDITION"
                    | "OFFLINE_SPEECH_SUCCESS"
                    | "FUNNEL_CONVERSION"
                    | "AD_WATCH_72H"
                    | "AUTOMATION_ZERO_FAULT"
            ) || r["rawOutcomeValue"].is_null()
            {
                return None;
            }
            let base = number(r.get("baseUnhintedScore")?)?;
            let penalty = number(&r["penaltyScore"])?;
            if !(0.0..=10.0).contains(&base) || !(0.0..=10.0).contains(&penalty) {
                return None;
            }
            let reward = make(
                "system_ingest_delayed_reward",
                json!({
                    "p_reward_id":uuid(&r["reward_id"])?,"p_trace_id":trace,"p_reward_horizon":horizon,
                    "p_raw_outcome_value":number(&r["rawOutcomeValue"])?.clamp(-1000.,1_000_000.),
                    "p_base_unhinted_score":base,"p_penalty_score":penalty,"p_applied_hint_weight":0
                }),
            );
            if r["traceSeed"]
                .as_str()
                .is_some_and(|s| !s.is_empty() && s != seed)
            {
                return Some(vec![reward]);
            }
            second = Some(reward);
            if r["businessUnit"].is_null() {
                unit = "MARKETING"
            }
            task = format!("marketing.post_perf.{}", horizon.to_ascii_lowercase());
            chosen = json!({"postKey":r["postKey"],"horizon":horizon});
            let source = if r["source"].is_null() {
                json!("post_perf")
            } else {
                r["source"].clone()
            };
            state = json!({"source":source, "postKey":r["postKey"], "horizon":horizon});
            layer = "L0_CODE";
            provider = "internal-post-perf";
            candidates = json!([]);
        }
        _ => return None,
    }
    if !matches!(
        unit,
        "SHIFT" | "ARTIST" | "CONTENTS" | "ACADEMY" | "LIFE" | "MARKETING" | "CORE_OPS"
    ) || !signature(&task)
        || !LAYERS.contains(&layer)
        || provider.is_empty()
        || provider.encode_utf16().count() > 120
        || !chosen.is_object()
        || state.to_string().len() > 32768
        || candidates.to_string().len() > 32768
        || chosen.to_string().len() > 16384
    {
        return None;
    }
    let first = make(
        "ingest_anon_decision_trace",
        json!({
            "p_trace_id":trace,"p_parent_trace_id":null,"p_anonymous_session_id":session,"p_claim_secret":claim,
            "p_business_unit":unit,"p_engine_source":"ORIGIN_LOOP","p_task_signature":task,
            "p_state_snapshot":state,"p_candidate_actions":candidates,"p_chosen_action":chosen,
            "p_propensity_score":1,"p_is_exploration":false,"p_execution_layer":layer,"p_model_provider_id":provider
        }),
    );
    Some(std::iter::once(first).chain(second).collect())
}
