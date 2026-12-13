//! Same inert HA closure as validate_ha_recovery. No captured code is executed.
use super::*;
use regex::Regex;
use std::{collections::BTreeSet, sync::LazyLock};

const RUNTIME: [&str; 5] = [
    "/opt/synk/ha/controller.mjs",
    "/opt/synk/ha/failover-policy.mjs",
    "/opt/synk/ha/node-agent.mjs",
    "/opt/synk/ha/node-host.py",
    "/opt/synk/ha-runtime/node",
];
const PRIVATE: [&str; 3] = [
    "/etc/synk/ha/node.json",
    "/etc/synk/ha/plan.json",
    "/srv/synk/HA_VOLUME_IDENTITY.json",
];
const UNIT: &str = "/etc/systemd/system/synk-ha-node.service";
const ENV: [&str; 2] = ["/etc/synk/company.env", "/etc/synk/spaceship.env"];
const GUARDS: [&str; 10] = [
    "cloud-common.sh",
    "company-stack.sh",
    "company-health.sh",
    "company-backup.sh",
    "company-backup-watch.sh",
    "spaceship-stack.sh",
    "company-compose.yaml",
    "spaceship-compose.yaml",
    "check-maintenance.mjs",
    "maintenance-stage.sh",
];
const PREFIX: &str = "/opt/synk/ha/guards/";
static ALLOWED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
    r"^(?:/opt/synk/ha/guards/[0-9a-f]{16}/[A-Za-z0-9][A-Za-z0-9._-]{0,127}|/etc/systemd/system/synk-[a-z0-9-]+\.(?:service|timer)(?:\.d/[A-Za-z0-9._-]+\.conf)?)$").unwrap()
});

fn allowed(name: &str) -> bool {
    RUNTIME.contains(&name)
        || PRIVATE.contains(&name)
        || ENV.contains(&name)
        || name == UNIT
        || name == "/opt/synk/spaceship/current/deploy/compose.yaml"
        || ALLOWED.is_match(name)
}
fn entry(name: &str) -> bool {
    [".service", ".timer", ".conf", ".sh", ".mjs"]
        .iter()
        .any(|s| name.ends_with(s))
}
pub(super) fn needed(name: &str) -> bool {
    name.strip_prefix("host")
        .is_some_and(|p| PRIVATE.contains(&p) || (entry(p) && allowed(p)))
}

pub(super) fn validate(
    archive: &mut Archive,
    manifest: &Value,
    plan: &BTreeMap<&str, &Value>,
) -> Result<()> {
    let ha = &manifest["haRecovery"];
    if ha.is_null() {
        let evidence = plan.keys().any(|p| {
            p.starts_with("host/opt/synk/ha/")
                || p.starts_with("host/etc/synk/ha/")
                || p.strip_prefix("host") == Some(UNIT)
                || p.contains("/50-synk-ha.conf")
        });
        return ensure(
            manifest["captureSchema"] != CAPTURE || !evidence,
            "HA_RECOVERY_CONTRACT_MISSING",
        );
    }
    ensure(
        ha["schema"] == "synk-ha-recovery/v1"
            && ha["automaticActivationAllowed"] == false
            && ha["cloudAuthorityRestored"] == false,
        "HA_RECOVERY_CONTRACT_INVALID",
    )?;
    let record = |path: &str, private: bool| -> Result<&Value> {
        absolute(&json!(path))?;
        ensure(allowed(path), "HA_REFERENCE_OUTSIDE_ALLOWLIST")?;
        let row = *plan
            .get(format!("host{path}").as_str())
            .ok_or("HA_REQUIRED_FILE_MISSING")?;
        let mode = row["mode"].as_u64().ok_or(BAD)?;
        ensure(
            row["uid"] == 0
                && if private {
                    mode == 0o600
                } else {
                    mode & 0o022 == 0
                },
            "HA_FILE_PERMISSIONS",
        )?;
        Ok(row)
    };
    let mut hashes = BTreeMap::new();
    for path in RUNTIME {
        hashes.insert(path, &record(path, false)?["sha256"]);
    }
    record(UNIT, false)?;
    for path in PRIVATE {
        record(path, true)?;
    }
    let mut body = |p: &str| {
        ensure(
            record(p, false)?["size"].as_u64().unwrap() <= META,
            "HA_CONFIG_TOO_LARGE",
        )?;
        archive.json(&format!("host{p}"))
    };
    let (node, cfg, marker) = (body(PRIVATE[0])?, body(PRIVATE[1])?, body(PRIVATE[2])?);
    ensure(
        node["schema"] == "synk-ha-node/v1" && cfg["schema"] == "synk-ha-plan/v1",
        "HA_CONFIG_SCHEMA",
    )?;
    fn nonempty(value: &Value) -> bool {
        value.as_str().is_some_and(|s| !s.is_empty())
    }
    fn identity(value: &Value) -> Result<&str> {
        value
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or("HA_NODE_IDENTITY")
    }
    let id = identity(&node["nodeId"])?;
    let name = identity(&node["nodeName"])?;
    let zone = identity(&node["zone"])?;
    ensure(cfg["nodes"].is_object(), "HA_NODE_IDENTITY")?;
    let mut matches = ["primary", "standby"]
        .iter()
        .map(|k| &cfg["nodes"][k])
        .filter(|v| v.is_object() && v["instanceId"].as_str() == Some(id));
    let matched = matches.next().ok_or("HA_NODE_IDENTITY")?;
    ensure(
        matches.next().is_none()
            && identity(&matched["name"])? == name
            && identity(&matched["zone"])? == zone,
        "HA_NODE_IDENTITY",
    )?;
    ensure(
        node["planPath"] == PRIVATE[1] && node["helperPath"] == RUNTIME[3],
        "HA_RUNTIME_REFERENCE",
    )?;
    ensure(
        ["releaseRoot", "companyVolume"]
            .iter()
            .all(|k| nonempty(&node[k]) && nonempty(&manifest[k]))
            && node["releaseSha256"].as_str().is_some_and(sha)
            && node["releaseRoot"] == manifest["releaseRoot"]
            && node["companyVolume"] == manifest["companyVolume"]
            && node["releaseSha256"] == manifest["releaseManifestSha256"]
            && node["releaseSha256"] == cfg["release"]["manifestSha256"],
        "HA_RELEASE_CONTRACT",
    )?;
    ensure(
        [
            &node["diskId"],
            &cfg["data"]["diskId"],
            &marker["diskId"],
            &node["diskName"],
            &cfg["data"]["name"],
            &node["filesystemUuid"],
            &marker["filesystemUuid"],
        ]
        .into_iter()
        .all(nonempty)
            && node["mount"] == "/srv/synk"
            && node["diskId"] == cfg["data"]["diskId"]
            && node["diskId"] == marker["diskId"]
            && node["diskName"] == cfg["data"]["name"]
            && node["filesystemUuid"] == marker["filesystemUuid"],
        "HA_DISK_IDENTITY",
    )?;
    ensure(
        node["originalKeySha256"].as_str().is_some_and(sha),
        "HA_ORIGINAL_KEY_REQUIRED",
    )?;
    let mut guards = BTreeSet::new();
    for item in node["guardFiles"]
        .as_array()
        .filter(|g| !g.is_empty())
        .ok_or("HA_GUARDS_REQUIRED")?
    {
        let path = absolute(&item["path"])?;
        ensure(
            guards.insert(path) && record(path, false)?["sha256"] == item["sha256"],
            "HA_GUARD_HASH_MISMATCH",
        )?;
    }
    let bases: HashSet<_> = guards
        .iter()
        .filter(|p| p.starts_with(PREFIX))
        .filter_map(|p| p.rsplit_once('/').map(|s| s.0))
        .collect();
    ensure(bases.len() == 1, "HA_GUARD_RELEASE_REQUIRED")?;
    let base = bases.iter().next().unwrap();
    ensure(
        GUARDS
            .iter()
            .all(|g| guards.contains(format!("{base}/{g}").as_str())),
        "HA_GUARD_DEPENDENCY_MISSING",
    )?;
    let env = node["envFiles"]
        .as_array()
        .filter(|v| v.len() == 2 && ENV.iter().all(|p| v.iter().any(|r| r["path"] == *p)))
        .ok_or("HA_ENV_CONTRACT")?;
    for row in env {
        ensure(
            record(absolute(&row["path"])?, true)?["sha256"] == row["sha256"],
            "HA_ENV_HASH_MISMATCH",
        )?;
    }
    guards.insert(UNIT);
    let expected: BTreeSet<_> = guards
        .iter()
        .copied()
        .chain(RUNTIME)
        .chain(PRIVATE)
        .chain(ENV)
        .collect();
    ensure(
        ha["requiredFiles"] == json!(expected),
        "HA_FILE_CLOSURE_MISMATCH",
    )?;
    ensure(
        ha["runtimeSha256"] == json!(hashes),
        "HA_RUNTIME_HASH_MISMATCH",
    )?;
    ensure(
        ha["nodeId"].as_str() == Some(id)
            && ["releaseSha256", "originalKeySha256"]
                .iter()
                .all(|k| ha[k] == node[k]),
        "HA_CAPTURE_IDENTITY",
    )?;
    let refs = Regex::new(r#"/(?:opt/synk/ha(?:-runtime)?|etc/synk/ha)/[^\s'"\x60),;]+"#).unwrap();
    for name in guards.into_iter().filter(|s| entry(s)) {
        ensure(
            record(name, false)?["size"].as_u64().unwrap() <= META,
            "HA_ENTRYPOINT_TOO_LARGE",
        )?;
        let bytes = archive.body(&format!("host{name}"))?;
        let text = std::str::from_utf8(&bytes).map_err(|_| BAD)?;
        ensure(
            refs.find_iter(text).all(|m| expected.contains(m.as_str())),
            "HA_ENTRYPOINT_REFERENCE_MISSING",
        )?;
    }
    Ok(())
}
