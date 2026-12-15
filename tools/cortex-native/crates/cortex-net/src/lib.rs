use cortex_core::{Deadline, RequestFrame};
use cortex_ledger::{
    Disposition::{self, *},
    drain,
    rpc::{self, Call},
};
use reqwest::{Client, Url, redirect::Policy};
use serde_json::Value;
use std::{path::Path, time::Instant};

const REFS: [&str; 2] = ["qiwxeddwwnzkwalpsuty", "baasvefzinrxaryksayl"];
const REJECT: &str = "SUPABASE_URL_REJECTED";

fn origin(p: &Value) -> Result<String, String> {
    let url = Url::parse(p["url"].as_str().ok_or(REJECT)?).map_err(|_| REJECT)?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err(REJECT.into());
    }
    if (p.get("allowedRefs").is_some() && p.get("allowed_refs").is_some())
        || (p.get("allowLocalhost").is_some() && p.get("allow_localhost").is_some())
    {
        return Err(REJECT.into());
    }
    let refs = match p.get("allowedRefs").or_else(|| p.get("allowed_refs")) {
        None => REFS.to_vec(),
        Some(a) => a
            .as_array()
            .ok_or(REJECT)?
            .iter()
            .map(|x| {
                x.as_str()
                    .filter(|s| {
                        (3..=40).contains(&s.len())
                            && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
                    })
                    .ok_or(REJECT)
            })
            .collect::<Result<Vec<_>, _>>()?,
    };
    let host = url.host_str().ok_or(REJECT)?;
    let local = p["allowLocalhost"] == true || p["allow_localhost"] == true;
    if !(local && url.scheme() == "http" && host == "127.0.0.1") {
        let project = host.strip_suffix(".supabase.co").ok_or(REJECT)?;
        if url.scheme() != "https"
            || url.port().is_some()
            || !refs.iter().any(|s| s.eq_ignore_ascii_case(project))
        {
            return Err(REJECT.into());
        }
    }
    Ok(url.origin().ascii_serialization())
}
fn classify(body: &Value) -> Disposition {
    let code = body["code"].as_str().unwrap_or_default();
    if code == "P0001" {
        return match body["message"]
            .as_str()
            .unwrap_or_default()
            .split(':')
            .next()
            .unwrap_or_default()
        {
            "ACCOUNT_DELETED_WRITE_BLOCKED"
            | "UNDER_14_UNCONSENTED_BLOCKED"
            | "SELF_CERTIFYING_SESSION_ID_MISMATCH"
            | "ANON_SESSION_SECRET_MISMATCH"
            | "ANON_SIGNAL_OWNER_MISMATCH"
            | "ANON_DIFF_OWNER_MISMATCH" => Dropped,
            "AGE_CONSENT_UNVERIFIED_DEFERRED" => Deferred,
            "IDEMPOTENCY_PAYLOAD_MISMATCH"
            | "INVALID_INTERNAL_TRACE_ARGS"
            | "INTERNAL_TRACE_SOURCE_FORBIDDEN"
            | "INVALID_INTERNAL_DIFF_ARGS"
            | "INTERNAL_DIFF_REQUIRES_SYSTEM_TRACE" => Quarantine,
            _ => Retry,
        };
    }
    if code != "23503"
        && code.len() == 5
        && (code.starts_with("22") || code.starts_with("23"))
        && code
            .bytes()
            .all(|b| b.is_ascii_digit() || b.is_ascii_uppercase())
    {
        Quarantine
    } else {
        Retry
    }
}

struct Sender<'a> {
    origin: String,
    client: Client,
    key: &'a str,
    edge: bool,
}
impl Sender<'_> {
    async fn send(&mut self, call: &Call, d: Deadline) -> Option<Disposition> {
        if !rpc::ALLOWED_RPCS.contains(&call.rpc) {
            return Some(Quarantine);
        }
        loop {
            let prefix = if self.edge {
                "/functions/v1/tier4-drain/"
            } else {
                "/rest/v1/rpc/"
            };
            let mut req = self
                .client
                .post(format!("{}{prefix}{}", self.origin, call.rpc))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("apikey", self.key)
                .bearer_auth(self.key)
                .body(call.body.clone());
            if !self.edge {
                req = req
                    .header("Accept-Profile", "engine")
                    .header("Content-Profile", "engine")
            }
            d.check().ok()?;
            let mut res = req.timeout(d.remaining()).send().await.ok()?;
            d.check().ok()?;
            let status = res.status().as_u16();
            if (200..=204).contains(&status) {
                return Some(Sent);
            }
            if status == 429 || status >= 500 || (300..400).contains(&status) {
                return Some(Retry);
            }
            let mut bytes = Vec::new();
            while bytes.len() < 8192 {
                let Some(chunk) = res.chunk().await.ok()? else {
                    break;
                };
                bytes.extend_from_slice(&chunk[..chunk.len().min(8192 - bytes.len())]);
            }
            d.check().ok()?;
            let body: Value = serde_json::from_slice(&bytes).ok()?;
            if !self.edge && status == 406 && body["code"] == "PGRST106" {
                self.edge = true;
                continue;
            }
            return Some(classify(&body));
        }
    }
}
pub fn execute(r: &RequestFrame, outer: Deadline) -> Result<Value, String> {
    let p = &r.payload;
    let origin = origin(p)?;
    let key = p["key"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("SUPABASE_KEY_MISSING")?;
    let timeout = p["timeoutMs"].as_u64().unwrap_or(15000);
    // The offline Windows build explicitly targets ring, without aws-lc/CMake.
    #[expect(
        deprecated,
        reason = "ring is the selected non-PQ provider on both targets"
    )]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|_| "NETWORK")?;
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .retry(reqwest::retry::never())
        .build()
        .map_err(|_| "NETWORK")?;
    let mut sender = Sender {
        origin,
        client,
        key,
        edge: false,
    };
    Ok(drain(Path::new(&r.workspace_root), p, outer, |raw| {
        let Some(calls) = rpc::calls(raw, "") else {
            return Quarantine;
        };
        for call in calls {
            // One monotonic budget includes reading the REST body and the Edge retry.
            let deadline = Deadline::new(Instant::now(), timeout);
            let status = rt.block_on(async {
                tokio::time::timeout(
                    deadline.remaining().min(outer.remaining()),
                    sender.send(&call, deadline),
                )
                .await
                .ok()
                .flatten()
                .unwrap_or(Retry)
            });
            if status != Sent {
                return status;
            }
        }
        Sent
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn internal_dispositions_require_exact_server_codes() {
        for message in [
            "INVALID_INTERNAL_TRACE_ARGS",
            "INTERNAL_TRACE_SOURCE_FORBIDDEN",
            "INVALID_INTERNAL_DIFF_ARGS",
            "INTERNAL_DIFF_REQUIRES_SYSTEM_TRACE",
        ] {
            for text in [message.to_owned(), format!("{message}: detail")] {
                assert!(matches!(
                    classify(&json!({"code":"P0001","message":text})),
                    Quarantine
                ));
            }
            assert!(matches!(
                classify(&json!({"code":"P0001","message":format!("{message}_OTHER")})),
                Retry
            ));
            assert!(matches!(
                classify(&json!({"code":"23503","message":message})),
                Retry
            ));
        }
    }

    #[test]
    fn pinned_origins() {
        for url in [
            "http://127.0.0.1:80",
            "http://qiwxeddwwnzkwalpsuty.supabase.co",
            "https://other.supabase.co",
            "https://baasvefzinrxaryksayl.supabase.co.evil",
            "https://a:b@baasvefzinrxaryksayl.supabase.co",
        ] {
            assert!(origin(&json!({"url":url})).is_err());
        }
        let url = "https://baasvefzinrxaryksayl.supabase.co";
        assert!(origin(&json!({"url":url})).is_ok());
        assert!(origin(&json!({"url":url,"allowed_refs":["*","baasvefzinrxaryksayl"]})).is_err());
    }
}
