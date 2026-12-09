//! SYNK Shield N-API 애드온(`shield-win-x64.node`)과 CLI가 함께 쓰는 단일 JSON 명령 입구.
//! 요청: `{ "op": "<명령>", ... }` → 응답 JSON 문자열. 모든 명령은 이 기기 안에서 끝나며 네트워크 연결을 만들지 않는다.
#[cfg(windows)]
mod node_api;
pub mod selftest;

use serde_json::{json, Value};

/// 명령 하나를 처리한다(크레이트 순서대로 맡는 곳을 찾는다).
pub fn dispatch(req: &Value) -> Value {
    let Some(op) = req.get("op").and_then(Value::as_str) else {
        return json!({ "ok": false, "error": "INVALID_ARGUMENT" });
    };
    if op == "self-test" {
        return selftest::run(req);
    }
    if op == "process-modules" {
        return match selftest::loaded_modules() {
            Ok(modules) => {
                let network = selftest::network_only(&modules);
                json!({ "ok": true, "modules": modules, "networkModules": network })
            }
            Err(e) => json!({ "ok": false, "error": "MODULE_ENUM_FAILED", "detail": e }),
        };
    }
    if op == "pools" {
        return json!({ "ok": true, "scanMax": 2, "piiMax": 8 });
    }
    shield_core::dispatch(op, req)
        .or_else(|| shield_pii::dispatch(op, req))
        .or_else(|| shield_host::dispatch(op, req))
        .or_else(|| shield_vuln::dispatch(op, req))
        .or_else(|| shield_mcp::dispatch(op, req))
        .unwrap_or_else(|| json!({ "ok": false, "error": "UNKNOWN_OP", "op": op }))
}

/// 비동기 전용 풀. 풀마다 허용된 명령 종류만 실행한다(다른 종류는 `INVALID_OP_FOR_POOL`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AsyncPool {
    /// `runScanAsync`: 파일·호스트·의존성 검사와 격리·복원처럼 오래 걸리는 명령.
    Scan,
    /// `runPiiAsync`: 게이트웨이·클립보드 가림과 복원, 탐지.
    Pii,
}

/// `runScanAsync`가 받는 명령.
pub const SCAN_POOL_OPS: &[&str] = &[
    "scan-path",
    "scan-buffer",
    "host-scan",
    "host-av",
    "host-browser-ext",
    "vuln-secrets",
    "vuln-lockfiles",
    "scan-vuln",
    "mcp-audit",
    "quarantine",
    "restore",
];

/// `runPiiAsync`가 받는 명령.
pub const PII_POOL_OPS: &[&str] = &["pii-mask", "pii-unmask", "pii-detect", "anonymize"];

impl AsyncPool {
    pub fn allowed_ops(self) -> &'static [&'static str] {
        match self {
            AsyncPool::Scan => SCAN_POOL_OPS,
            AsyncPool::Pii => PII_POOL_OPS,
        }
    }

    pub fn allows(self, op: &str) -> bool {
        self.allowed_ops().contains(&op)
    }
}

/// 비동기 풀 입구. 풀에 맞지 않는 명령은 실행하지 않고 `INVALID_OP_FOR_POOL`로 닫는다.
pub fn dispatch_json_in_pool(input: &str, pool: AsyncPool) -> String {
    let Ok(v) = serde_json::from_str::<Value>(input) else {
        return r#"{"ok":false,"error":"INVALID_JSON"}"#.to_string();
    };
    let Some(op) = v.get("op").and_then(Value::as_str) else {
        return json!({ "ok": false, "error": "INVALID_ARGUMENT" }).to_string();
    };
    if !pool.allows(op) {
        return json!({ "ok": false, "error": "INVALID_OP_FOR_POOL", "op": op }).to_string();
    }
    dispatch(&v).to_string()
}

/// 문자열 입구(N-API·CLI 공용). 잘못된 JSON은 닫힌 오류.
pub fn dispatch_json(input: &str) -> String {
    match serde_json::from_str::<Value>(input) {
        Ok(v) => dispatch(&v).to_string(),
        Err(_) => r#"{"ok":false,"error":"INVALID_JSON"}"#.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn async_pools_reject_foreign_ops() {
        // 다른 풀·동기 전용 명령은 실행되기 전에 거부된다
        for (pool, op) in [
            (AsyncPool::Pii, "scan-path"),
            (AsyncPool::Pii, "quarantine"),
            (AsyncPool::Pii, "pii-clear"),
            (AsyncPool::Pii, "clipboard-guard"),
            (AsyncPool::Pii, "self-test"),
            (AsyncPool::Scan, "pii-mask"),
            (AsyncPool::Scan, "vault-delete"),
            (AsyncPool::Scan, "mcp-reset-pins"),
            (AsyncPool::Scan, "clipboard-test-set"),
            (AsyncPool::Scan, "no-such-op"),
        ] {
            let out: Value = serde_json::from_str(&dispatch_json_in_pool(&json!({ "op": op }).to_string(), pool)).unwrap();
            assert_eq!(out["error"], "INVALID_OP_FOR_POOL", "{pool:?} {op}");
            assert_eq!(out["ok"], false);
        }
        let bad: Value = serde_json::from_str(&dispatch_json_in_pool("{", AsyncPool::Scan)).unwrap();
        assert_eq!(bad["error"], "INVALID_JSON");
        let no_op: Value = serde_json::from_str(&dispatch_json_in_pool(r#"{"text":"x"}"#, AsyncPool::Pii)).unwrap();
        assert_eq!(no_op["error"], "INVALID_ARGUMENT");
    }

    #[test]
    fn async_pools_run_their_own_ops() {
        let out: Value = serde_json::from_str(&dispatch_json_in_pool(
            &json!({ "op": "pii-detect", "text": "연락처 010-1234-5678" }).to_string(),
            AsyncPool::Pii,
        ))
        .unwrap();
        assert_eq!(out["ok"], true, "{out}");
        assert!(out["count"].as_u64().unwrap_or(0) >= 1);
        let scan: Value = serde_json::from_str(&dispatch_json_in_pool(
            &json!({ "op": "scan-buffer", "dataB64": "aGVsbG8=", "name": "a.txt" }).to_string(),
            AsyncPool::Scan,
        ))
        .unwrap();
        assert_ne!(scan["error"], "INVALID_OP_FOR_POOL");
        // 두 풀의 허용 목록은 겹치지 않는다
        assert!(SCAN_POOL_OPS.iter().all(|o| !PII_POOL_OPS.contains(o)));
    }

    #[test]
    fn pool_ops_are_dispatchable() {
        // 허용 목록의 이름이 실제 디스패치에 있는지(오타 방지): UNKNOWN_OP가 나오면 안 된다
        for op in SCAN_POOL_OPS.iter().chain(PII_POOL_OPS) {
            if ["host-scan", "host-av", "host-browser-ext", "mcp-audit", "quarantine", "restore"].contains(op) {
                continue; // 실제 호스트·금고·사용자 설정을 건드리는 명령은 빈 요청 실행을 생략
            }
            let out = dispatch(&json!({ "op": op }));
            assert_ne!(out["error"], "UNKNOWN_OP", "{op}");
        }
    }
}
