use super::*;
use rayon::prelude::*;
use std::collections::VecDeque;
use std::path::Component;

pub(super) fn relative(s: &str) -> bool {
    s == "." || s == ".." || s.starts_with("./") || s.starts_with("../")
}
pub(super) fn specifier(n: &Value) -> Option<(&Value, bool)> {
    match kind(n) {
        "ImportDeclaration"
        | "ExportNamedDeclaration"
        | "ExportAllDeclaration"
        | "ImportExpression" => Some((&n["source"], true)),
        "CallExpression" => {
            let c = &n["callee"];
            if c["name"] == "require"
                || (c["object"]["name"] == "require" && prop(c) == Some("resolve"))
                || (c["object"]["name"] == "module" && prop(c) == Some("require"))
            {
                Some((&n["arguments"][0], false))
            } else {
                None
            }
        }
        _ => None,
    }
}
pub(super) fn join(from: &str, spec: &str) -> Option<String> {
    let path = Path::new(from).parent()?.join(spec);
    let mut parts = Vec::new();
    for part in path.components() {
        match part {
            Component::Normal(p) if p != "node_modules" && p != ".git" => parts.push(p.to_str()?),
            Component::CurDir => (),
            Component::ParentDir => {
                parts.pop()?;
            }
            _ => return None,
        }
    }
    Some(parts.join("/"))
}
fn resolve(from: &str, spec: &str, files: &HashSet<&str>) -> Option<String> {
    let rel = join(from, spec)?;
    for ext in ["", ".js", ".json"] {
        let name = format!("{rel}{ext}");
        if files.contains(name.as_str()) && (supported(&name) || name.ends_with(".json")) {
            return Some(name);
        }
    }
    // Package main, file URL escaping and path.join use the caller's Node resolver.
    if files.contains(format!("{rel}/package.json").as_str()) {
        return None;
    }
    [
        "/index.js",
        "/index.json",
        ".cjs",
        ".mjs",
        "/index.cjs",
        "/index.mjs",
    ]
    .iter()
    .map(|x| format!("{rel}{x}"))
    .find(|s| files.contains(s.as_str()))
}
fn references(name: &str, src: &str) -> Result<Vec<Value>> {
    if !supported(name) {
        return Ok(Vec::new());
    }
    if !src
        .as_bytes()
        .windows(2)
        .any(|pair| matches!(pair[0], b'\'' | b'"' | 96) && matches!(pair[1], b'.' | b'\\'))
    {
        return parse(name, src, |_| Ok(Vec::new()));
    }
    use oxc_parser::{Kind, config::TokensParserConfig};
    let arena = Allocator::default();
    let parse_tokens = |script| {
        parser(&arena, name, src, script)
            .with_config(TokensParserConfig)
            .parse()
    };
    let mut parsed = parse_tokens(false);
    if name.ends_with(".js") && (parsed.panicked || !parsed.errors.is_empty()) {
        parsed = parse_tokens(true);
    }
    validate(name, &parsed)?;
    // Oxc records import/export and import() source spans while building the
    // AST. Use these directly, and its complete token stream for the same
    // conservative literal candidates that Node uses for require and aliases.
    let record = &parsed.module_record;
    let mut imports: HashSet<_> = record
        .requested_modules
        .values()
        .flatten()
        .map(|r| (r.span.start, r.span.end))
        .collect();
    imports.extend(
        record
            .dynamic_imports
            .iter()
            .map(|r| (r.module_request.start, r.module_request.end)),
    );
    let mut refs = Vec::new();
    let mut seen = HashSet::new();
    let mut literals = Vec::new();
    let mut prev = 0;
    let mut utf16 = 0;
    let tokens = &parsed.tokens;
    for (i, t) in tokens.iter().enumerate() {
        if !matches!(t.kind(), Kind::Str | Kind::NoSubstitutionTemplate) {
            continue;
        }
        let raw = t.span().source_text(src);
        let Some(s) = raw.get(1..raw.len().saturating_sub(1)) else {
            continue;
        };
        // An arbitrary escape (such as a newline or a Windows separator)
        // cannot start a relative module. A dot or a continued line can.
        if !relative(s)
            && !s.starts_with(".\\")
            && !s.starts_with("..\\")
            && ![
                "\\.",
                "\\x2",
                "\\u0",
                "\\u{",
                "\\05",
                "\\\n",
                "\\\r",
                "\\\u{2028}",
                "\\\u{2029}",
            ]
            .iter()
            .any(|prefix| s.starts_with(prefix))
        {
            continue;
        }
        // Escaped paths and computed expressions need cooked ESTree values.
        if s.contains(['\\', '\r'])
            || (i >= 2
                && tokens[i - 1].kind() == Kind::LParen
                && !matches!(tokens[i - 2].kind(), Kind::Ident | Kind::Import))
        {
            return references_from_tree(&estree(&parsed.program)?, src);
        }
        if !relative(s) {
            continue;
        }
        if imports.contains(&(t.start(), t.end())) {
            let byte = t.start() as usize;
            utf16 += src[prev..byte].encode_utf16().count();
            refs.push(
                json!({"s":s,"esm":true,"start":utf16,"end":utf16+raw.encode_utf16().count()}),
            );
            prev = byte;
        } else if i >= 2 && tokens[i - 1].kind() == Kind::LParen {
            let callee = tokens[i - 2].span().source_text(src);
            let member = i >= 3 && tokens[i - 3].kind() == Kind::Dot;
            let receiver = if member && i >= 4 && (i == 4 || tokens[i - 5].kind() != Kind::Dot) {
                Some(tokens[i - 4].span().source_text(src))
            } else {
                None
            };
            if matches!(
                tokens.get(i + 1).map(|t| t.kind()),
                Some(Kind::RParen | Kind::Comma)
            ) && ((callee == "require" && (!member || receiver == Some("module")))
                || (callee == "resolve" && receiver == Some("require")))
            {
                refs.push(json!({"s":s,"esm":false}));
            }
        }
        if seen.insert(s) {
            literals.push(s);
        }
    }
    refs.reverse();
    refs.extend(
        literals
            .into_iter()
            .rev()
            .map(|s| json!({"s":s,"후보":true})),
    );
    Ok(refs)
}
fn references_from_tree(ast: &Value, src: &str) -> Result<Vec<Value>> {
    let mut refs = Vec::new();
    let mut literals = Vec::new();
    walk(ast, &mut |n| {
        if let Some((node, esm)) = specifier(n)
            && let Some(s) = literal(node).filter(|s| relative(s))
        {
            let mut entry = json!({"s":s,"esm":esm});
            if esm {
                let pos = |key: &str| {
                    src.get(..node[key].as_u64().unwrap_or(0) as usize)
                        .unwrap_or_default()
                        .encode_utf16()
                        .count()
                };
                entry["start"] = json!(pos("start"));
                entry["end"] = json!(pos("end"));
            }
            refs.push(entry);
        }
        if let Some(s) = literal(n).filter(|s| relative(s))
            && !literals.contains(&s)
        {
            literals.push(s)
        }
    });
    refs.reverse();
    refs.extend(
        literals
            .into_iter()
            .rev()
            .map(|s| json!({"s":s,"후보":true})),
    );
    Ok(refs)
}
pub fn graph(root: &Path, p: &Value, d: Deadline) -> Result<Value> {
    let files: HashSet<_> = strings(&p["files"]).collect();
    let changed: Vec<_> = strings(&p["changed"]).collect();
    let tests: Vec<_> = strings(&p["tests"]).collect();
    let mut pending = tests.clone();
    let mut done: HashSet<_> = strings(&p["visited"]).collect();
    for test in &tests {
        done.remove(test);
    }
    let mut reverse: HashMap<String, Vec<&str>> = HashMap::new();
    let mut rows = HashMap::new();
    let mut errors = Vec::new();
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(std::thread::available_parallelism().map_or(2, |n| n.get().min(8)))
        .stack_size(8 << 20)
        .build()
        .map_err(|_| "RAYON_INIT_FAILED")?;
    while !pending.is_empty() {
        pending.retain(|&s| done.insert(s));
        let batch = pool.install(|| {
            pending
                .par_iter()
                .map(|&rel| -> Result<_> {
                    d.check()?;
                    let path = root.join(rel);
                    if !path.starts_with(root)
                        || Path::new(rel)
                            .components()
                            .any(|c| !matches!(c, Component::Normal(_)))
                    {
                        return Err(INVALID.into());
                    }
                    let src = match fs::read_to_string(path) {
                        Ok(s) => s,
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
                        Err(_) => return Err(format!("SOURCE_UNREADABLE: {rel}")),
                    };
                    let hash = cortex_core::sha256_reader(src.as_bytes()).map_err(|_| INVALID)?;
                    let found = references(rel, &src);
                    let edges: Vec<_> = found
                        .as_ref()
                        .into_iter()
                        .flatten()
                        .filter_map(|r| {
                            let s = r["s"].as_str()?;
                            if r["esm"] == true && s.contains(['%', '?', '#']) {
                                return None;
                            }
                            resolve(rel, s, &files)
                        })
                        .collect();
                    // Conservative token shortlist. Node applies the exact Unicode
                    // boundaries and the repository's common-name exclusions.
                    let hits: Vec<_> = changed
                        .iter()
                        .enumerate()
                        .filter_map(|(i, path)| {
                            let stem = Path::new(path)
                                .file_stem()
                                .and_then(|s| s.to_str())
                                .unwrap_or_default();
                            src.contains(stem).then_some(i)
                        })
                        .collect();
                    let complete = found.as_ref().is_ok_and(|refs| refs.len() == edges.len())
                        && !src.contains("join(")
                        && !src.contains("resolve(");
                    Ok(Some((rel, hash, found, edges, hits, complete)))
                })
                .collect::<Result<Vec<_>>>()
        })?;
        pending.clear();
        for (rel, hash, found, edges, hits, complete) in batch.into_iter().flatten() {
            for dep in &edges {
                reverse.entry(dep.clone()).or_default().push(rel);
                if !dep.ends_with(".json")
                    && let Some(name) = files.get(dep.as_str())
                    && !done.contains(name)
                {
                    pending.push(*name)
                }
            }
            match found {
                Ok(refs) => {
                    rows.insert(
                        rel,
                        json!({"refs":refs,"hits":hits,"hash":hash,"edges":edges,"complete":complete}),
                    );
                }
                Err(e) => errors.push(e),
            }
        }
    }
    let mut queue: VecDeque<_> = changed.iter().map(|&s| (s, s)).collect();
    let mut affected = HashMap::new();
    while let Some((name, why)) = queue.pop_front() {
        if affected.contains_key(name) {
            continue;
        }
        affected.insert(name, why);
        if let Some(parents) = reverse.get(name) {
            queue.extend(parents.iter().map(|&p| (p, why)))
        }
    }
    affected.retain(|k, _| tests.contains(k));
    let mut result = json!({"rows":rows,"affected":affected});
    if !errors.is_empty() {
        result["ok"] = json!(false);
        result["code"] = json!("PARSE_ERROR");
        result["errors"] = json!(errors)
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn module_spans_agree_with_estree_in_utf16() {
        for src in [
            "/* 🧭 */ import './first.js'; export * from './two.js'; import(\u{60}./a.js\u{60});",
            "const v = require('./unit'); module.require('../lib'); require.resolve('./file')",
            "import('./a.js'); import('./a.js'); const alias = './possible.js';",
            "import('./\\u0061.js'); import(('./nested.js'));",
            "obj.require('./a'); obj.module.require('./b'); obj.require.resolve('./c');",
            "require('./a' + ext); module.require('./b', opts); require.resolve('./c' + ext);",
            "const octal = '\\141'; require('./old');",
            "import(foo('./a')); /* require('./ignored') */ const v = './a';",
        ] {
            let ast = tree("test.js", src).unwrap();
            assert_eq!(
                references("test.js", src).unwrap(),
                references_from_tree(&ast, src).unwrap(),
                "{src}"
            );
        }
    }
}
