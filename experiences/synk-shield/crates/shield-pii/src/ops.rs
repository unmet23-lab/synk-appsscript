//! shield-pii JSON 명령 입구.
use crate::engine::{self, Mode, Scope};
use serde_json::{json, Value};

fn err(code: &str) -> Value {
    json!({ "ok": false, "error": code })
}

fn s<'a>(req: &'a Value, k: &str) -> Option<&'a str> {
    req.get(k).and_then(Value::as_str)
}

fn texts(req: &Value) -> Option<(Vec<String>, bool)> {
    if let Some(a) = req.get("segments").and_then(Value::as_array) {
        let v: Option<Vec<String>> = a.iter().map(|x| x.as_str().map(String::from)).collect();
        return v.map(|v| (v, true));
    }
    s(req, "text").map(|t| (vec![t.to_string()], false))
}

fn clip_scope(req: &Value) -> Option<Scope> {
    let member = s(req, "member")?;
    let compartment = s(req, "compartment")?;
    if member.is_empty() || compartment.is_empty() || member.len() > 128 || compartment.len() > 128 {
        return None;
    }
    Some(Scope::Clipboard { member: member.into(), compartment: compartment.into() })
}

pub fn dispatch(op: &str, req: &Value) -> Option<Value> {
    Some(match op {
        "pii-mask" => {
            let Some((t, seg)) = texts(req) else { return Some(err("INVALID_ARGUMENT")) };
            let mode = s(req, "mode").unwrap_or("gateway");
            let scope = match mode {
                "clipboard" | "preview" => match clip_scope(req) {
                    Some(sc) => sc,
                    None => return Some(err("INVALID_ARGUMENT")),
                },
                "gateway" | "strict" => Scope::Gateway(s(req, "handle").map(String::from)),
                _ => return Some(err("INVALID_ARGUMENT")),
            };
            match engine::mask(&t, scope, mode == "strict") {
                Ok(m) => {
                    let mut v = json!({
                        "ok": true, "handle": m.handle, "nonce": m.nonce, "callId": m.call_id, "found": engine::summarize(&m.found),
                        "count": m.found.len(), "escaped": m.escaped, "preserved": m.preserved,
                    });
                    if seg {
                        v["segments"] = json!(m.texts);
                    } else {
                        v["masked"] = json!(m.texts.into_iter().next().unwrap_or_default());
                    }
                    v
                }
                Err(e) => err(e),
            }
        }
        "pii-unmask" => {
            let Some((t, seg)) = texts(req) else { return Some(err("INVALID_ARGUMENT")) };
            let (mode, scope) = match s(req, "mode").unwrap_or("gateway") {
                "strict" => (Mode::Strict, Scope::Gateway(s(req, "handle").map(String::from))),
                "gateway" => (Mode::Gateway, Scope::Gateway(s(req, "handle").map(String::from))),
                "clipboard" | "preview" => match clip_scope(req) {
                    Some(sc) => (Mode::Clipboard, sc),
                    None => return Some(err("INVALID_ARGUMENT")),
                },
                _ => return Some(err("INVALID_ARGUMENT")),
            };
            let segment = req.get("segment").and_then(Value::as_u64).map(|x| x as usize);
            let call_id = s(req, "callId");
            // strict에서 배열(segments)과 한 조각 번호(segment)를 함께 주면 어느 조각을 뜻하는지 모호하다: 닫힌 실패.
            if seg && segment.is_some() && engine::effective_mode(mode, &scope, call_id) == Mode::Strict {
                return Some(err("EGRESS_UNMASK_FAILED"));
            }
            match engine::unmask(&t, mode, scope, segment, call_id) {
                Ok(u) => {
                    let mut v = json!({ "ok": true, "restoredCount": u.restored, "unknownCount": u.unknown, "fallbackSegments": u.fallback });
                    if seg {
                        v["segments"] = json!(u.texts.iter().map(|x| x.as_str()).collect::<Vec<&str>>());
                    } else {
                        v["text"] = json!(u.texts.first().map(|x| x.as_str()).unwrap_or_default());
                    }
                    v
                }
                Err(e) => err(e),
            }
        }
        "pii-clear" => match (s(req, "scope"), s(req, "handle")) {
            (Some("all"), _) => {
                let (g, c) = engine::clear_all();
                json!({ "ok": true, "clearedGateway": g, "clearedClipboard": c })
            }
            (Some("clipboard"), _) => match clip_scope(req) {
                Some(Scope::Clipboard { member, compartment }) => json!({ "ok": true, "cleared": engine::clear_clipboard(&member, &compartment) }),
                _ => err("INVALID_ARGUMENT"),
            },
            (Some("member"), _) => match s(req, "member").filter(|m| !m.is_empty() && m.len() <= 128) {
                Some(m) => json!({ "ok": true, "cleared": engine::clear_member(m) }),
                None => err("INVALID_ARGUMENT"),
            },
            (_, Some(h)) => json!({ "ok": true, "cleared": engine::clear_handle(h) }),
            _ => err("INVALID_ARGUMENT"),
        },
        "pii-ttl" => match clip_scope(req) {
            Some(Scope::Clipboard { member, compartment }) => match engine::clipboard_ttl(&member, &compartment) {
                Some((ms, ext)) => json!({ "ok": true, "active": true, "leftMs": ms, "extended": ext }),
                None => json!({ "ok": true, "active": false }),
            },
            _ => err("INVALID_ARGUMENT"),
        },
        "pii-extend" => match clip_scope(req) {
            Some(Scope::Clipboard { member, compartment }) => match engine::extend_clipboard(&member, &compartment) {
                Ok(ms) => json!({ "ok": true, "leftMs": ms }),
                Err(e) => err(e),
            },
            _ => err("INVALID_ARGUMENT"),
        },
        #[cfg(feature = "test-hooks")]
        "pii-test-expire" => match clip_scope(req) {
            Some(Scope::Clipboard { member, compartment }) => {
                json!({ "ok": engine::test_set_clipboard_left(&member, &compartment, req.get("leftMs").and_then(Value::as_u64).unwrap_or(0)) })
            }
            _ => err("INVALID_ARGUMENT"),
        },
        "pii-pools" => {
            let (g, c) = engine::pool_counts();
            json!({ "ok": true, "gateway": g, "clipboard": c })
        }
        "pii-detect" => match s(req, "text") {
            Some(t) => match engine::detect(t) {
                Ok(f) => json!({ "ok": true, "count": f.len(), "found": engine::summarize(&f) }),
                Err(e) => err(e),
            },
            None => err("INVALID_ARGUMENT"),
        },
        "anonymize" => match crate::anonymize::anonymize(s(req, "text").unwrap_or(""), s(req, "title").unwrap_or(""), s(req, "question").unwrap_or("")) {
            // 성공 응답에도 ok 표지를 붙인다(CLI는 ok !== true면 종료 코드 1)
            Ok(mut v) => {
                if let Some(o) = v.as_object_mut() {
                    o.insert("ok".into(), json!(true));
                }
                v
            }
            Err(e) => err(e),
        },
        #[cfg(windows)]
        "clipboard-inspect" => match crate::clipboard::inspect() {
            Ok(i) => json!({ "ok": true, "skip": i.skip, "count": i.count, "seq": i.seq }),
            Err(e) => err(e),
        },
        #[cfg(windows)]
        "clipboard-mask" => match clip_scope(req) {
            Some(Scope::Clipboard { member, compartment }) => {
                // seq: 없거나 null이면 확인 안 함, 그 밖에는 u32 범위 정수만(잘린 값으로 엉뚱한 seqNo와 맞지 않게).
                let seq = match req.get("seq") {
                    None | Some(Value::Null) => None,
                    Some(v) => match v.as_u64().and_then(|x| u32::try_from(x).ok()) {
                        Some(x) => Some(x),
                        None => return Some(err("INVALID_ARGUMENT")),
                    },
                };
                match crate::clipboard::mask_to_clipboard(seq, &member, &compartment) {
                    Ok((count, seq)) => json!({ "ok": true, "count": count, "seq": seq }),
                    Err(e) => err(e),
                }
            }
            _ => err("INVALID_ARGUMENT"),
        },
        #[cfg(windows)]
        "clipboard-restore" => match clip_scope(req) {
            Some(Scope::Clipboard { member, compartment }) => match crate::clipboard::restore_to_clipboard(&member, &compartment) {
                Ok((r, u)) => json!({ "ok": true, "restoredCount": r, "unknownCount": u }),
                Err(e) => err(e),
            },
            _ => err("INVALID_ARGUMENT"),
        },
        #[cfg(windows)]
        "clipboard-guard" => {
            // on은 true/false 불리언만 받는다("false" 문자열 · 0 · 없음은 잘못된 인자).
            let Some(on) = req.get("on").and_then(Value::as_bool) else { return Some(err("INVALID_ARGUMENT")) };
            if on {
                match clip_scope(req) {
                    Some(Scope::Clipboard { member, compartment }) => match crate::clipboard::start(&member, &compartment) {
                        Ok(started) => json!({ "ok": true, "on": true, "started": started }),
                        Err(e) => err(e),
                    },
                    _ => err("INVALID_ARGUMENT"),
                }
            } else {
                json!({ "ok": true, "on": false, "stopped": crate::clipboard::stop() })
            }
        }
        #[cfg(windows)]
        "clipboard-poll" => json!({ "ok": true, "running": crate::clipboard::running(), "events": crate::clipboard::poll() }),
        #[cfg(all(windows, feature = "test-hooks"))]
        "clipboard-test-set" => match crate::clipboard::test_set(s(req, "text").unwrap_or(""), s(req, "marker").unwrap_or("none")) {
            Ok(seq) => json!({ "ok": true, "seq": seq }),
            Err(e) => err(e),
        },
        #[cfg(all(windows, feature = "test-hooks"))]
        "clipboard-test-read" => match crate::clipboard::test_read() {
            Ok((t, protected, excluded)) => json!({ "ok": true, "text": t, "protected": protected, "excluded": excluded }),
            Err(e) => err(e),
        },
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(feature = "test-hooks"))]
    #[test]
    fn test_ops_are_not_dispatchable_in_release_build() {
        for op in ["pii-test-expire", "clipboard-test-set", "clipboard-test-read"] {
            assert!(dispatch(op, &json!({ "op": op, "member": "m", "compartment": "c", "text": "x" })).is_none(), "{op}");
        }
    }

    #[cfg(feature = "test-hooks")]
    #[test]
    fn test_ops_are_dispatchable_with_test_hooks() {
        assert!(dispatch("pii-test-expire", &json!({ "member": "m", "compartment": "c" })).is_some());
    }

    #[test]
    fn strict_rejects_segments_with_segment_index() {
        let _g = engine::tests::serial();
        let m = dispatch("pii-mask", &json!({ "mode": "strict", "segments": ["연락처 010-1111-2222", "메일 a@b.example.com"] })).unwrap();
        let (h, id, segs) = (&m["handle"], &m["callId"], m["segments"].as_array().unwrap());
        let un = |v: Value| dispatch("pii-unmask", &v).unwrap();
        // 모드를 빼도 strict 호출의 callId면 같은 규칙.
        for mode in [json!("strict"), Value::Null] {
            let r = un(json!({ "mode": mode, "handle": h, "callId": id, "segments": [segs[1]], "segment": 1 }));
            assert_eq!(r["error"], "EGRESS_UNMASK_FAILED", "{mode}");
            assert_eq!(un(json!({ "mode": mode, "handle": h, "callId": id, "segments": [segs[0]] }))["error"], "EGRESS_UNMASK_FAILED");
            assert_eq!(un(json!({ "mode": mode, "handle": h, "callId": id, "text": segs[1], "segment": 1 }))["text"], "메일 a@b.example.com");
            assert_eq!(un(json!({ "mode": mode, "handle": h, "callId": id, "segments": segs }))["segments"][0], "연락처 010-1111-2222");
        }
        engine::clear_all();
    }

    #[test]
    fn regular_ops_still_dispatch() {
        let v = dispatch("pii-detect", &json!({ "text": "연락처 010-1234-5678" })).unwrap();
        assert_eq!(v["ok"], true);
        assert_eq!(dispatch("pii-detect", &json!({})).unwrap()["error"], "INVALID_ARGUMENT");
    }

    #[cfg(windows)]
    #[test]
    fn clipboard_args_are_strictly_typed() {
        for on in [json!("true"), json!(1), json!(null), json!("false")] {
            assert_eq!(dispatch("clipboard-guard", &json!({ "on": on })).unwrap()["error"], "INVALID_ARGUMENT", "{on}");
        }
        assert_eq!(dispatch("clipboard-guard", &json!({})).unwrap()["error"], "INVALID_ARGUMENT");
        for seq in [json!("12"), json!(-1), json!(1.5), json!(4294967296u64)] {
            let v = dispatch("clipboard-mask", &json!({ "seq": seq, "member": "m", "compartment": "c" })).unwrap();
            assert_eq!(v["error"], "INVALID_ARGUMENT", "{seq}");
        }
    }
}
