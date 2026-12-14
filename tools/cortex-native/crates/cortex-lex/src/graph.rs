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
    let parent = if from.is_empty() {
        Path::new("")
    } else {
        Path::new(from).parent()?
    };
    let path = parent.join(spec);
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
mod resolver;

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
        if !s.starts_with(['.', '\\']) {
            continue;
        }
        // Only escaped literals need decoding. Reparse that token as an
        // expression in the same arena, never serialize the enclosing program.
        let cooked;
        let s = if s.contains(['\\', '\r']) {
            use oxc_ast::ast::Expression;
            cooked = parser(&arena, name, raw, true).parse_expression().ok();
            match &cooked {
                Some(Expression::StringLiteral(l)) => l.value.as_str(),
                Some(Expression::TemplateLiteral(l)) if l.expressions.is_empty() => {
                    let Some(value) = l.quasis[0].value.cooked.as_ref() else {
                        continue;
                    };
                    value.as_str()
                }
                _ => continue,
            }
        } else {
            s
        };
        if !relative(s) {
            continue;
        }
        // preserve_parens=false, so a literal may be wrapped in any number
        // of balanced parentheses, but not in a comma or binary expression.
        let mut left = i;
        let mut right = i + 1;
        while left >= 2
            && tokens[left - 1].kind() == Kind::LParen
            && tokens[left - 2].kind() == Kind::LParen
            && tokens.get(right).is_some_and(|t| t.kind() == Kind::RParen)
        {
            left -= 1;
            right += 1;
        }
        if imports.contains(&(t.start(), t.end()))
            || imports.contains(&(tokens[left].start(), tokens[right - 1].end()))
        {
            let byte = t.start() as usize;
            utf16 += src[prev..byte].encode_utf16().count();
            refs.push(
                json!({"s":s,"esm":true,"start":utf16,"end":utf16+raw.encode_utf16().count()}),
            );
            prev = byte;
        } else if left >= 2
            && tokens[left - 1].kind() == Kind::LParen
            && matches!(
                tokens.get(right).map(|t| t.kind()),
                Some(Kind::RParen | Kind::Comma)
            )
        {
            let mut end = left - 1;
            if tokens[end - 1].kind() == Kind::QuestionDot {
                end -= 1;
            }
            let text = |index: usize| tokens[index].span().source_text(src);
            let member = |index: usize| {
                index > 0 && matches!(tokens[index - 1].kind(), Kind::Dot | Kind::QuestionDot)
            };
            let direct = |index: usize| {
                !member(index) && (index == 0 || tokens[index - 1].kind() != Kind::New)
            };
            let method = |obj: usize, key: &str| {
                direct(obj)
                    && matches!(
                        (text(obj), key),
                        ("require", "resolve") | ("module", "require")
                    )
            };
            let require = if end >= 4
                && tokens[end - 1].kind() == Kind::RBrack
                && tokens[end - 3].kind() == Kind::LBrack
            {
                let key = text(end - 2);
                tokens[end - 2].kind() == Kind::Str && method(end - 4, &key[1..key.len() - 1])
            } else if end >= 3 && member(end - 1) {
                method(end - 3, text(end - 1))
            } else {
                end > 0 && direct(end - 1) && text(end - 1) == "require"
            };
            if require {
                refs.push(json!({"s":s,"esm":false}));
            }
        }
        if seen.insert(s.to_owned()) {
            literals.push(s.to_owned());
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
#[cfg(test)]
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
    let test_set: HashSet<_> = tests.iter().copied().collect();
    let resolver = resolver::Resolver::new(root, &files);
    let mut pending = tests.clone();
    let mut done: HashSet<_> = strings(&p["visited"]).collect();
    for test in &tests {
        done.remove(test);
    }
    let mut reverse: HashMap<String, Vec<&str>> = HashMap::new();
    let mut rows = HashMap::new();
    let mut errors = Vec::new();
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(
            std::thread::available_parallelism()
                .map_or(2, |n| n.get().min(16))
                .min(tests.len().max(1)),
        )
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
                    let test = test_set.contains(rel) && p["helpers"] != true;
                    let (edges, complete, deferred) = found
                        .as_ref()
                        .map(|refs| resolver.dependencies(rel, &src, refs, test))
                        .unwrap_or_default();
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
                    let mut row = json!({"hits":hits, "hash":hash, "complete":complete});
                    if test {
                        if complete {
                            row["testDeps"] = json!(edges);
                        } else {
                            // Node can resolve ambiguous paths without another read.
                            row["testClues"] = Value::Array(deferred);
                        }
                    }
                    Ok(Some((rel, found, edges, row)))
                })
                .collect::<Result<Vec<_>>>()
        })?;
        pending.clear();
        for (rel, found, edges, mut row) in batch.into_iter().flatten() {
            for dep in &edges {
                reverse.entry(dep.clone()).or_default().push(rel);
                if supported(dep)
                    && let Some(name) = files.get(dep.as_str())
                    && !done.contains(name)
                {
                    pending.push(*name)
                }
            }
            match found {
                Ok(refs) => {
                    row["edges"] = Value::Array(edges.into_iter().map(Value::String).collect());
                    row["refs"] = Value::Array(refs);
                    rows.insert(rel, row);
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
    affected.retain(|k, _| test_set.contains(k));
    let mut result = json!({"affected":affected});
    result["rows"] = Value::Object(
        rows.into_iter()
            .map(|(name, row)| (name.to_owned(), row))
            .collect(),
    );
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
    fn dependencies_use_current_files_and_keep_raw_test_clues() {
        let files = HashSet::from(["tools/helper.js", "src/entry.mjs", "src/a/index.js"]);
        let resolver = resolver::Resolver::new(Path::new("."), &files);
        let src = r#"read(path.join(ROOT, 'tools', 'helper.js')); // 'src/entry.mjs'
read(resolve(__dirname, '..', 'src', 'a'))"#;
        let (edges, complete, _) = resolver.dependencies("tests/a.test.js", src, &[], true);
        assert!(complete);
        assert_eq!(
            edges,
            ["src/entry.mjs", "tools/helper.js", "src/a/index.js"]
        );
        let src = r#"path.resolve(import.meta.dirname, '..', 'tools', 'helper.js')"#;
        let (edges, complete, _) = resolver.dependencies("src/entry.mjs", src, &[], false);
        assert!(complete);
        assert_eq!(edges, ["tools/helper.js"]);
        let (edges, complete, clues) = resolver.dependencies(
            "tests/a.test.js",
            "read('src/entry.mjs'); paths.join('/');",
            &[],
            true,
        );
        assert!(!complete);
        assert_eq!(edges, ["src/entry.mjs"]);
        assert_eq!(clues, [json!([false, ["/"]])]);
        let mixed = "path.join(__dirname, variable, 'helper.js')";
        assert!(!resolver.dependencies("src/entry.mjs", mixed, &[], false).1);
    }

    #[test]
    fn module_spans_agree_with_estree_in_utf16() {
        for src in [
            "/* 🧭 */ import './first.js'; export * from './two.js'; import(\u{60}./a.js\u{60});",
            "const v = require('./unit'); module.require('../lib'); require.resolve('./file')",
            "import('./a.js'); import('./a.js'); const alias = './possible.js';",
            "import('./\\u0061.js'); import(('./nested.js'));",
            "require(('./x')); require['resolve']('./y'); module['require']('../z');",
            "const p = `./a\r\nb`; import(`./\\x62.js`); require('\\u002e/a.js');",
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
