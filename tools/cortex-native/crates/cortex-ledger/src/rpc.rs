//! One conversion for the weekly eligibility count and the actual sender.
use super::*;
use serde::{Deserialize, Serialize};
use serde_json::ser::{CompactFormatter, Formatter};
use serde_json::value::RawValue;

pub const ALLOWED_RPCS: [&str; 9] = [
    "ingest_anon_decision_trace",
    "ingest_anon_micro_signal",
    "ingest_anon_human_diff",
    "system_ingest_user_spooled_trace",
    "system_ingest_user_spooled_micro_signal",
    "system_ingest_user_spooled_human_diff",
    "system_ingest_delayed_reward",
    "system_ingest_internal_trace",
    "system_ingest_internal_human_diff",
];
const INTERNAL_DIFF_ROLES: [&str; 5] = [
    "FOUNDER_DIRECTOR",
    "INSTRUCTOR",
    "MENTOR",
    "COUNSELOR",
    "REDTEAM_CRITIC",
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
        Value::Number(_) => js_json(v),
        _ => v.to_string(),
    }
}
fn array(v: &Value) -> Value {
    if v.is_array() { v.clone() } else { json!([]) }
}

// Keep the closed vocabulary in sync with postRewardFeatures in 고유학습포집.js.
fn post_reward_features(
    meta: &Value,
    post_key: &Value,
) -> (Option<&'static str>, Option<&'static str>) {
    let token = |key: &str| {
        meta.get(key)
            .and_then(Value::as_str)
            .unwrap_or_default()
            // JS trim includes BOM and excludes NEXT LINE.
            .trim_matches(|c: char| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'))
            .to_lowercase()
    };
    let name = token("platform");
    let platform = [
        "instagram",
        "youtube",
        "threads",
        "facebook",
        "tiktok",
        "x",
        "twitter",
        "naver",
        "blog",
        "linkedin",
    ]
    .into_iter()
    .find(|&p| p == name)
    .or_else(|| {
        let (prefix, _) = post_key.as_str()?.split_once(':')?;
        match prefix.to_lowercase().as_str() {
            "yt" => Some("youtube"),
            "ig" => Some("instagram"),
            "tt" => Some("tiktok"),
            "th" => Some("threads"),
            "fb" => Some("facebook"),
            "x" => Some("x"),
            "nv" | "blog" => Some("blog"),
            "in" => Some("linkedin"),
            _ => None,
        }
    });
    let category = match token("format").as_str() {
        "퀴즈" | "quiz" | "이야기" | "story" | "노래" | "song" | "릴스" | "쇼츠" | "content" => {
            Some("content")
        }
        "벤치마크" | "benchmark" => Some("benchmark"),
        "공모" | "contest" => Some("contest"),
        "디자인" | "design" => Some("design"),
        "팁" | "ai_tip" => Some("ai_tip"),
        _ => None,
    };
    (platform, category)
}

fn delayed_reward_verdict(base: f64, penalty: f64) -> &'static str {
    if penalty == 0.0 && base >= 0.75 {
        "good"
    } else if penalty == 0.0 && base >= 0.4 {
        "fair"
    } else {
        "poor"
    }
}

// JSON.stringify uses fixed notation from 1e-6 up to (but excluding) 1e21.
// Apply this only to generated arguments. Direct RPCs keep their original bytes.
struct JsFormatter;
impl Formatter for JsFormatter {
    fn write_f64<W: io::Write + ?Sized>(&mut self, writer: &mut W, value: f64) -> io::Result<()> {
        if value == 0.0 {
            writer.write_all(b"0")
        } else if (1e-6..1e21).contains(&value.abs()) {
            write!(writer, "{value}")
        } else {
            CompactFormatter.write_f64(writer, value)
        }
    }
}

fn js_json(value: &Value) -> String {
    let mut bytes = Vec::new();
    value
        .serialize(&mut serde_json::Serializer::with_formatter(
            &mut bytes,
            JsFormatter,
        ))
        .expect("serializing a JSON value to a Vec cannot fail");
    String::from_utf8(bytes).expect("JSON is UTF-8")
}

fn make(rpc: &'static str, args: Value) -> Call {
    Call {
        rpc,
        body: js_json(&args),
    }
}
#[derive(Deserialize)]
struct Direct<'a> {
    #[serde(rename = "rpcName")]
    rpc: String,
    #[serde(borrow, rename = "rpcArgs")]
    args: &'a RawValue,
}
pub fn calls(raw: &RawValue, _salt: &str) -> Option<Vec<Call>> {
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
                if tags.len() > 32 || tags.join(",").len() > 4096 {
                    return None;
                }
                let role = match r.get("actorRole") {
                    Some(value) => value.as_str().filter(|s| INTERNAL_DIFF_ROLES.contains(s))?,
                    None if tags.iter().any(|s| s == "ai_judge_vote")
                        && !tags.iter().any(|s| s == "owner_vote") =>
                    {
                        "REDTEAM_CRITIC"
                    }
                    None => "FOUNDER_DIRECTOR",
                };
                second = Some(make(
                    "system_ingest_internal_human_diff",
                    json!({
                        "p_diff_id":uuid(&r["diff_id"])?,"p_trace_id":trace,
                        "p_actor_role":role,
                        "p_ai_draft_payload":r["aiDraftPayload"],"p_human_final_payload":chosen,
                        "p_rejected_alternatives":rejected,"p_taste_or_error_tags":tags,
                        "p_verified_by_test":r["verifiedByTest"].as_bool().unwrap_or(true)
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
            let (platform, category) = post_reward_features(&r["meta"], &r["postKey"]);
            let verdict = delayed_reward_verdict(base, penalty);
            chosen = json!({"postKey":r["postKey"],"horizon":horizon,"verdict":verdict});
            let source = if r["source"].is_null() {
                json!("post_perf")
            } else {
                r["source"].clone()
            };
            state = json!({"source":source, "postKey":r["postKey"], "horizon":horizon});
            if let Some(platform) = platform {
                state["platform"] = json!(platform);
            }
            if let Some(category) = category {
                state["category"] = json!(category);
            }
            layer = "L0_CODE";
            provider = "internal-post-perf";
            candidates = json!(["poor", "fair", "good"]);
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
        || js_json(&state).len() > 32768
        || js_json(&candidates).len() > 32768
        || js_json(&chosen).len() > 16384
    {
        return None;
    }
    let first = make(
        "system_ingest_internal_trace",
        json!({
            "p_trace_id":trace,"p_parent_trace_id":null,
            "p_business_unit":unit,"p_engine_source":"ORIGIN_LOOP","p_task_signature":task,
            "p_state_snapshot":state,"p_candidate_actions":candidates,"p_chosen_action":chosen,
            "p_propensity_score":1,"p_is_exploration":false,"p_execution_layer":layer,"p_model_provider_id":provider
        }),
    );
    Some(std::iter::once(first).chain(second).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delayed_reward_uses_only_known_features_and_preserves_key_order() {
        let mut row = json!({
            "recordKind":"delayed_reward","seed":"a","postKey":"yt:abc",
            "trace_id":"12345678-1234-5678-9234-123456789abc",
            "reward_id":"12345678-1234-5678-9234-123456789abd",
            "rewardHorizon":"AD_WATCH_72H","rawOutcomeValue":2,"baseUnhintedScore":0.4
        });
        let convert = |row: &Value| {
            let pair = calls(&serde_json::value::to_raw_value(row).unwrap(), "").unwrap();
            assert_eq!(pair.len(), 2);
            serde_json::from_str::<Value>(&pair[0].body).unwrap()
        };
        let args = convert(&row);
        assert_eq!(
            js_json(&args["p_state_snapshot"]),
            r#"{"source":"post_perf","postKey":"yt:abc","horizon":"AD_WATCH_72H","platform":"youtube"}"#
        );
        assert_eq!(args["p_candidate_actions"], json!(["poor", "fair", "good"]));
        assert_eq!(
            js_json(&args["p_chosen_action"]),
            r#"{"postKey":"yt:abc","horizon":"AD_WATCH_72H","verdict":"fair"}"#
        );
        row["source"] = json!("custom");
        row["meta"] = json!({"platform":" Instagram ", "format":" 쇼츠 ", "hook":"private text"});
        assert_eq!(
            js_json(&convert(&row)["p_state_snapshot"]),
            r#"{"source":"custom","postKey":"yt:abc","horizon":"AD_WATCH_72H","platform":"instagram","category":"content"}"#
        );
        let free = json!({"platform":"private text","format":"private text"});
        assert_eq!(post_reward_features(&free, &json!("yt")), (None, None));
        assert_eq!(
            post_reward_features(&free, &json!("NV:abc")),
            (Some("blog"), None)
        );
    }

    #[test]
    fn delayed_reward_verdict_boundaries() {
        assert_eq!(delayed_reward_verdict(0.39999, 0.0), "poor");
        assert_eq!(delayed_reward_verdict(0.4, 0.0), "fair");
        assert_eq!(delayed_reward_verdict(0.74999, 0.0), "fair");
        assert_eq!(delayed_reward_verdict(0.75, 0.0), "good");
        assert_eq!(delayed_reward_verdict(1.0, 1e-7), "poor");
    }

    #[test]
    fn generated_numbers_match_json_stringify() {
        let text = "[0.000001,-0.000001,1e-7,0.20537862668430762,100000000000000000000,1e+21]";
        let value: Value = serde_json::from_str(text).unwrap();
        assert_eq!(js_json(&value), text);
        assert_eq!(js_json(&json!([-0.0, 1.0])), "[0,1]");
    }

    #[test]
    fn internal_diff_validates_before_sending_either_call() {
        let mut row = json!({
            "recordKind":"taste_human_diff","source":"goreusim","seed":"test",
            "taskSignature":"taste.goreusim.image","businessUnit":"CONTENTS",
            "trace_id":"12345678-1234-5678-9234-123456789abc",
            "diff_id":"12345678-1234-5678-9234-123456789abd",
            "humanFinalPayload":{},"aiDraftPayload":{},"tags":["ai_judge_vote"],
            "verifiedByTest":false
        });
        let convert = |row: &Value| calls(&serde_json::value::to_raw_value(row).unwrap(), "");
        for (owner, role) in [(false, "REDTEAM_CRITIC"), (true, "FOUNDER_DIRECTOR")] {
            if owner {
                row["tags"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!("owner_vote"));
            }
            let pair = convert(&row).unwrap();
            assert_eq!(pair[0].rpc, "system_ingest_internal_trace");
            assert_eq!(pair[1].rpc, "system_ingest_internal_human_diff");
            let args: Value = serde_json::from_str(&pair[1].body).unwrap();
            assert_eq!(args["p_actor_role"], role);
            assert_eq!(args["p_verified_by_test"], false);
        }
        row["actorRole"] = json!("USER_SELF");
        assert!(convert(&row).is_none());
        row["actorRole"] = json!("MENTOR");
        row["tags"] = json!(["가".repeat(1365), ""]);
        assert!(convert(&row).is_some());
        row["tags"][1] = json!("x");
        assert!(convert(&row).is_none());
        row["tags"] = json!(vec!["x"; 33]);
        assert!(convert(&row).is_none());
    }
}
