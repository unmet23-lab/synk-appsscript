use icu_normalizer::ComposingNormalizerBorrowed;
use serde_json::{json, Value};
use std::{borrow::Cow, sync::LazyLock};

macro_rules! re {
    ($s:literal) => {{
        static RE: std::sync::LazyLock<regex::Regex> =
            std::sync::LazyLock::new(|| regex::Regex::new($s).unwrap());
        &*RE
    }};
}
pub(crate) use re;

pub fn nfc(s: &str) -> Cow<'_, str> {
    if s.is_ascii() {
        Cow::Borrowed(s)
    } else {
        ComposingNormalizerBorrowed::new_nfc().normalize(s)
    }
}
static POLICY: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../../solio-policy.json")).unwrap());
fn list(key: &str) -> Vec<&'static str> {
    POLICY[key]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap())
        .collect()
}
pub static SCOPES: LazyLock<Vec<&str>> = LazyLock::new(|| list("CUSTOMER_SCOPES"));
static INTERNAL: LazyLock<Vec<String>> = LazyLock::new(|| {
    list("CORPORATE_INTERNAL_MODULES")
        .iter()
        .map(|s| s.to_lowercase())
        .collect()
});
static LEGACY: LazyLock<Vec<&str>> = LazyLock::new(|| list("LEGACY_SHARED_TOOL_REFS"));
static TOKENS: LazyLock<Vec<(&str, String)>> = LazyLock::new(|| {
    std::iter::once("origin-kernel")
        .chain(list("CORPORATE_INTERNAL_MODULES"))
        .chain(list("EXTRA_FORBIDDEN_ENTRY_TOKENS"))
        .map(|s| (s, s.to_lowercase()))
        .collect()
});
pub fn token(lower: &str) -> Option<&'static str> {
    TOKENS
        .iter()
        .find_map(|(orig, s)| lower.contains(s).then_some(*orig))
}
pub fn legacy(src: &str, dst: &str) -> bool {
    LEGACY
        .iter()
        .any(|s| s.split_once("=>") == Some((src, dst)))
}
pub fn desktop_top(p: &str) -> bool {
    re!(r"^desktop/[^/]+\.[cCmM]?[jJ][sS]$").is_match(p)
}
pub fn customer(p: &str) -> bool {
    SCOPES.iter().any(|s| {
        if s.ends_with('/') {
            p.starts_with(s)
        } else {
            p == *s
        }
    }) || desktop_top(p)
}
pub fn tool(p: &str) -> bool {
    p.split('/')
        .next()
        .is_some_and(|s| s.eq_ignore_ascii_case("tools"))
}
pub fn hard(p: &str) -> bool {
    if !tool(p)
        && !p
            .get(..9)
            .is_some_and(|s| s.eq_ignore_ascii_case("packages/"))
    {
        return false;
    }
    let p = nfc(p).to_lowercase();
    if p == "packages/origin-kernel" || p.starts_with("packages/origin-kernel/") {
        return true;
    }
    let Some(t) = p.strip_prefix("tools/") else {
        return false;
    };
    if [
        "오리진",
        "worker-loop",
        "purge-gate",
        "assimilation-gate",
        "자동화서버/jobs",
    ]
    .iter()
    .any(|dir| {
        t == *dir
            || t.strip_prefix(dir)
                .is_some_and(|rest| rest.starts_with('/'))
    }) {
        return true;
    }
    let name = t.strip_prefix("lib/").unwrap_or(t);
    if name.starts_with("오리진") && !name.contains('/') {
        return true;
    }
    let stem = [".js", ".cjs", ".mjs"]
        .iter()
        .find_map(|ext| name.strip_suffix(ext))
        .unwrap_or(name);
    INTERNAL.iter().any(|s| s == stem)
}
pub fn parent(p: &str, slash: bool) -> bool {
    let mut p = nfc(p.trim_end_matches('/')).to_lowercase();
    if slash {
        p.push('/');
    }
    if matches!(p.as_str(), "" | "/" | "packages" | "tools") || p.starts_with("tools/") {
        return true;
    }
    if p.starts_with("packages/") {
        return !re!(r"^packages/(?:synk-core|motif|atlas)/").is_match(&p);
    }
    !slash && ("packages/".starts_with(&p) || "tools/".starts_with(&p))
}
pub fn non_runtime(p: &str) -> bool {
    if re!(r"^(?:desktop/(?:src|renderer)/|experiences/[^/]+/(?:.+/)?(?:public|dist|www|static)/)").is_match(p)
        || re!(r"(?i)^(?:packages/(?:synk-core|motif|atlas)/src/|experiences/[^/]+/(?:(?:server|app|main|index|worker)\.[cm]?[jt]sx?$|(?:src|lib|server|app|api|routes)/))").is_match(p) {return false;}
    if re!(r"(?:^|/)(?:tests?|__tests__|qa|e2e|fixtures?|test-support|art-source|scripts|bench|_src)/|^packages/[^/]+/(?:tools|test|loader|map)/|^experiences/[^/]+/(?:.+/)?tools/|\.(?:test|spec)\.[cm]?[jt]sx?$").is_match(p){return true;}
    re!(r"(?i)dev-host|^(?:qa|.*[-_]qa)\.[cm]?js$|^(?:build|bake|make|gen|generate|check|verify|audit|publish|deploy|prepare|measure|smoke|evaluate)(?:[-_.].+)?\.[cm]?js$|(?:^|[-_.])(?:check|build|smoke|qa|audit|verify)(?:[-_.][^/]*)?\.[cm]?js$").is_match(p.rsplit('/').next().unwrap())
}

pub fn dirname(p: &str) -> &str {
    p.rsplit_once('/').map_or("", |x| x.0)
}
pub fn normalize(p: &str) -> String {
    let mut parts = Vec::new();
    for part in p.split('/') {
        match part {
            "" | "." => (),
            ".." if parts.last().is_some_and(|s| *s != "..") => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    parts.join("/")
}
pub fn strings<'a>(v: &'a Value, keys: bool, out: &mut Vec<&'a str>) {
    match v {
        Value::String(s) => out.push(s),
        Value::Array(a) => {
            for v in a {
                strings(v, keys, out);
            }
        }
        Value::Object(o) => {
            for (key, v) in o {
                if keys {
                    out.push(key);
                }
                strings(v, keys, out);
            }
        }
        _ => (),
    }
}
fn win_absolute(s: &str) -> bool {
    re!(r"(?i)^(?:(?:file|link):/{0,3})?[a-z]:|^(?:(?:file|link):)?(?:\\\\|//(?:[^/]|$))")
        .is_match(s)
}
fn local(file: &str, field: &str, s: &str, path_like: bool, out: &mut Vec<Value>) {
    let raw = s.trim();
    let dir = dirname(file);
    let resolved = if win_absolute(raw) {
        None
    } else {
        let spec = re!(r"(?i)^(?:file|link):")
            .replace(raw, "")
            .replace('\\', "/");
        if raw.is_empty()
            || (!path_like && !re!(r"(?i)^(?:file:|link:|\.{1,2}(?:[\\/]|$)|[\\/])").is_match(raw))
            || (re!(r"(?i)^[a-z][a-z0-9+.-]*:").is_match(raw)
                && !re!(r"(?i)^(?:file|link):").is_match(raw))
        {
            return;
        }
        if spec.starts_with('/') {
            None
        } else {
            let mut target = normalize(&format!("{dir}/{spec}"));
            if target.is_empty() {
                target.push('.');
            }
            if target != ".."
                && !target.starts_with("../")
                && !hard(&target)
                && !tool(&target)
                && (dir.is_empty()
                    || target == dir
                    || target.starts_with(&format!("{dir}/"))
                    || customer(&target)
                    || customer(&format!("{target}/")))
            {
                return;
            }
            Some(target)
        }
    };
    out.push(json!({"rule":"package_local_path","file":file,"field":field,"spec":raw,"resolved":resolved}));
}
pub fn desktop_entries(pkg: &Value) -> Vec<String> {
    let mut values = vec![];
    for k in ["main", "exports", "bin"] {
        strings(&pkg[k], false, &mut values);
    }
    values
        .into_iter()
        .map(|s| {
            if win_absolute(s.trim()) || s.trim().starts_with(['/', '\\']) {
                s.to_owned()
            } else {
                normalize(&format!("desktop/{}", s.replace('\\', "/")))
            }
        })
        .collect()
}
pub fn package(file: &str, pkg: &Value, out: &mut Vec<Value>) {
    for field in [
        "main",
        "module",
        "browser",
        "bin",
        "exports",
        "imports",
        "types",
        "typings",
        "overrides",
        "resolutions",
    ] {
        let mut all = vec![];
        strings(&pkg[field], true, &mut all);
        for s in all {
            if token(&s.to_lowercase()).is_some() {
                out.push(
                    json!({"rule":"package_dependency","file":file,"field":field,"dependency":s}),
                );
            }
        }
        let mut vals = vec![];
        strings(&pkg[field], false, &mut vals);
        for s in vals {
            local(
                file,
                field,
                s,
                !matches!(field, "browser" | "imports" | "overrides" | "resolutions"),
                out,
            );
        }
    }
    for field in [
        "dependencies",
        "devDependencies",
        "optionalDependencies",
        "peerDependencies",
        "bundleDependencies",
        "bundledDependencies",
    ] {
        let mut check = |name: &str, spec: &Value| {
            if token(&format!("{name} {}", spec.as_str().unwrap_or("")).to_lowercase()).is_some() {
                out.push(json!({"rule":"package_dependency","file":file,"field":field,"dependency":name,"spec":spec}));
            } else if let Some(s) = spec.as_str() {
                local(file, field, s, false, out);
            }
        };
        if let Some(items) = pkg[field].as_object() {
            for (name, spec) in items {
                check(name, spec);
            }
        }
        if let Some(items) = pkg[field].as_array() {
            for name in items.iter().filter_map(Value::as_str) {
                check(name, &json!(""));
            }
        }
    }
}
