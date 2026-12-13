use super::*;
use crate::graph::{join, relative, specifier};

fn function(n: &Value) -> bool {
    matches!(
        kind(n),
        "FunctionDeclaration" | "FunctionExpression" | "ArrowFunctionExpression"
    )
}
fn chain(n: &Value) -> (&str, Vec<&str>) {
    let mut root = n;
    let mut path = Vec::new();
    while kind(root) == "MemberExpression" {
        path.push(prop(root).unwrap_or(""));
        root = &root["object"]
    }
    path.reverse();
    (root["name"].as_str().unwrap_or_default(), path)
}
fn truth(n: &Value) -> Option<bool> {
    (kind(n) == "Literal").then(|| match &n["value"] {
        Value::Null => n["regex"].is_object(),
        Value::Bool(x) => *x,
        Value::Number(x) => x.as_f64() != Some(0.),
        Value::String(s) => !s.is_empty(),
        _ => true,
    })
}
fn stops(n: &Value) -> bool {
    match kind(n) {
        "ReturnStatement" | "ThrowStatement" => true,
        "ExpressionStatement" => {
            let (root, path) = chain(&n["expression"]["callee"]);
            root == "process" && path.first() == Some(&"exit")
        }
        "BlockStatement" => list(&n["body"]).iter().any(stops),
        "LabeledStatement" => stops(&n["body"]),
        "IfStatement" => match truth(&n["test"]) {
            Some(true) => stops(&n["consequent"]),
            Some(false) => stops(&n["alternate"]),
            None => stops(&n["consequent"]) && stops(&n["alternate"]),
        },
        "TryStatement" => {
            stops(&n["finalizer"])
                || stops(&n["block"]) && (n["handler"].is_null() || stops(&n["handler"]["body"]))
        }
        _ => false,
    }
}
fn test(root: &str) -> bool {
    matches!(root, "test" | "it" | "suite" | "describe")
}
fn skip(s: &str) -> bool {
    matches!(s, "skip" | "todo" | "only")
}
fn reachable(n: &Value, complex: &mut bool) -> usize {
    if kind(n) == "BlockStatement" {
        let mut total = 0;
        for st in list(&n["body"]) {
            total += reachable(st, complex);
            if stops(st) {
                break;
            }
        }
        return total;
    }
    if kind(n) == "IfStatement"
        && let Some(t) = truth(&n["test"])
    {
        return reachable(if t { &n["consequent"] } else { &n["alternate"] }, complex);
    }
    if function(n) {
        *complex = true;
        return 0;
    }
    let mut count = 0;
    if kind(n) == "CallExpression" {
        let (root, path) = chain(&n["callee"]);
        if root == "assert"
            || (root == "expect" && path.is_empty())
            || (root == "t" && path.first() == Some(&"assert"))
        {
            count = 1
        }
        if root == "strict" || path.first() == Some(&"assert") {
            *complex = true
        }
        for (i, arg) in list(&n["arguments"]).iter().enumerate() {
            if !function(arg) {
                count += reachable(arg, complex);
                continue;
            }
            let last = path.last().copied().unwrap_or(root);
            let live = match last {
                "test" | "it" | "suite" | "describe" | "before" | "after" | "beforeEach"
                | "afterEach" => true,
                "forEach" | "map" | "flatMap" | "filter" | "some" | "every" | "find"
                | "findIndex" | "findLast" | "findLastIndex" | "reduce" | "reduceRight"
                | "sort" | "catch" | "finally" | "Promise" => i == 0,
                "then" => i < 2,
                "replace" | "replaceAll" => i == 1,
                "from" if root == "Array" => i == 1,
                _ => {
                    *complex = true;
                    false
                }
            };
            if live {
                count += reachable(&arg["body"], complex)
            }
        }
        return count + reachable(&n["callee"], complex);
    }
    count
        + children(n)
            .into_iter()
            .map(|x| reachable(x, complex))
            .sum::<usize>()
}
fn info(name: &str, src: &str) -> Result<Value> {
    let ast = tree(name, src)?;
    let mut skips = 0;
    let mut cases = Vec::new();
    let mut keys = HashSet::new();
    let mut suites: Vec<(&str, u64)> = Vec::new();
    let mut complex = false;
    walk(&ast, &mut |n| {
        // A helper may be declared outside the test callback. Shadowing also
        // changes the meaning of a call even if its spelling stays the same.
        let mut shadow = |id: &str| complex |= matches!(id, "assert" | "expect" | "t");
        match kind(n) {
            "VariableDeclarator" => {
                bindings(&n["id"], &mut shadow);
                complex |= function(&n["init"]);
            }
            "CatchClause" => bindings(&n["param"], &mut shadow),
            "ClassDeclaration" => bindings(&n["id"], &mut shadow),
            "ImportDeclaration"
                if !matches!(
                    literal(&n["source"]),
                    Some("assert" | "node:assert" | "assert/strict" | "node:assert/strict")
                ) =>
            {
                for s in list(&n["specifiers"]) {
                    bindings(&s["local"], &mut shadow);
                }
            }
            "FunctionDeclaration" => complex = true,
            "FunctionExpression" | "ArrowFunctionExpression" => {
                bindings(&n["id"], &mut shadow);
                for p in list(&n["params"]) {
                    bindings(p, &mut shadow);
                }
            }
            "CallExpression"
                if kind(&n["callee"]) == "Identifier"
                    && !test(ident(&n["callee"]).unwrap_or_default()) =>
            {
                complex = true
            }
            _ => {}
        }
        if (kind(n) == "ImportDeclaration"
            && matches!(
                literal(&n["source"]),
                Some("assert" | "node:assert" | "assert/strict" | "node:assert/strict")
            )
            && list(&n["specifiers"])
                .iter()
                .any(|x| x["local"]["name"] != "assert" || kind(x) == "ImportSpecifier"))
            || (kind(n) == "CallExpression"
                && n["callee"]["name"] == "require"
                && literal(&n["arguments"][0]).is_some_and(|s| s.contains("assert")))
        {
            complex = true;
        }
        if kind(n) != "CallExpression" {
            return;
        }
        let (root, path) = chain(&n["callee"]);
        if (test(root) || matches!(root, "context" | "t")) && path.last().is_some_and(|s| skip(s)) {
            skips += 1
        }
        if !test(root) || path.len() > 1 {
            return;
        }
        let args = list(&n["arguments"]);
        if let Some(options) = args.get(1).filter(|n| kind(n) == "ObjectExpression") {
            for item in list(&options["properties"]) {
                let v = &item["value"];
                if prop(item).is_some_and(skip)
                    && !(kind(v) == "Literal"
                        && (v["value"] == false || v["value"].as_f64() == Some(0.)))
                {
                    skips += 1
                }
            }
        }
        let Some(title) = args.first().and_then(literal) else {
            return;
        };
        let Some(callback) = args.iter().rev().find(|x| function(x)) else {
            return;
        };
        let start = n["start"].as_u64().unwrap_or_default();
        while suites.last().is_some_and(|s| start >= s.1) {
            suites.pop();
        }
        let base = if suites.is_empty() {
            title.to_owned()
        } else {
            json!(
                suites
                    .iter()
                    .map(|x| x.0)
                    .chain([title])
                    .collect::<Vec<_>>()
            )
            .to_string()
        };
        if matches!(root, "describe" | "suite") {
            suites.push((title, callback["end"].as_u64().unwrap_or_default()))
        }
        let mut key = base.clone();
        let mut suffix = 2;
        while !keys.insert(key.clone()) {
            key = format!("{base}#{suffix}");
            suffix += 1
        }
        cases.push((key, reachable(&callback["body"], &mut complex)));
    });
    let mut info = json!({"skips":skips,"cases":cases});
    // Local function call graphs, shadowing and imported assert aliases use
    // the existing scope analysis over this same ESTree (no Acorn reparse).
    if complex {
        info["scopeTree"] = ast
    }
    Ok(info)
}
fn resolve(root: &Path, file: &str, spec: &str) -> Option<String> {
    let base = join(file, spec)?;
    let mut names = vec![base.clone()];
    let ext = base.rsplit_once('.').map(|p| p.1).unwrap_or_default();
    let alts: &[&str] = match ext {
        "js" => &["ts", "tsx", "mts", "cts"],
        "mjs" => &["mts"],
        "cjs" => &["cts"],
        "jsx" => &["tsx", "ts"],
        _ => &[],
    };
    if alts.is_empty() {
        for suffix in ["", "/index"] {
            for e in ["js", "mjs", "cjs", "ts", "mts", "cts", "tsx"] {
                names.push(format!("{base}{suffix}.{e}"))
            }
        }
    } else {
        for e in alts {
            names.push(format!("{}{e}", &base[..base.len() - ext.len()]))
        }
    }
    names.into_iter().find(|n| root.join(n).is_file())
}
// Static named ESM imports are closed sets. Dynamic object shapes (CommonJS,
// default objects, member aliases) need the binding pass in the JS caller.
fn named_exports<'a>(
    modules: &'a HashMap<String, Value>,
    file: &str,
    seen: &mut HashSet<String>,
) -> Option<HashSet<&'a str>> {
    let mut names = HashSet::new();
    if !seen.insert(file.to_owned()) {
        return Some(names);
    }
    let module = modules.get(file)?;
    let mut esm = false;
    for st in list(&module["ast"]["body"]) {
        match kind(st) {
            "ExportNamedDeclaration" => {
                esm = true;
                let decl = &st["declaration"];
                if kind(decl) == "VariableDeclaration" {
                    for var in list(&decl["declarations"]) {
                        names.insert(ident(&var["id"])?);
                    }
                } else if !decl.is_null() {
                    names.insert(ident(&decl["id"])?);
                }
                for item in list(&st["specifiers"]) {
                    names.insert(ident(&item["exported"])?);
                }
            }
            "ExportDefaultDeclaration" => {
                esm = true;
                names.insert("default");
            }
            "ExportAllDeclaration" => {
                esm = true;
                if !st["exported"].is_null() {
                    // Namespace re-exports may be aliased before member access.
                    return None;
                }
                let dep = module["dependencies"][literal(&st["source"])?].as_str()?;
                let mut others = named_exports(modules, dep, seen)?;
                others.remove("default");
                names.extend(others);
            }
            "ImportDeclaration" => esm = true,
            _ => (),
        }
    }
    esm.then_some(names)
}
fn static_imports(modules: &HashMap<String, Value>, name: &str) -> Option<Vec<Value>> {
    let test = modules.get(name)?;
    let mut dynamic = false;
    // Any use outside the import may propagate a binding through aliases,
    // destructuring or TS wrappers. Let the binding pass follow those uses.
    let mut used = HashSet::new();
    for st in list(&test["ast"]["body"]) {
        if kind(st) == "ImportDeclaration" {
            continue;
        }
        walk(st, &mut |n| {
            if kind(n) == "Identifier"
                && let Some(id) = ident(n)
            {
                used.insert(id);
            }
            if specifier(n).is_some_and(|(v, _)| literal(v).is_some_and(relative)) {
                dynamic = true
            }
        });
    }
    if dynamic {
        return None;
    }
    let mut found = Vec::new();
    for st in list(&test["ast"]["body"]) {
        if kind(st) != "ImportDeclaration" {
            continue;
        }
        let Some(file) = test["dependencies"][literal(&st["source"])?].as_str() else {
            continue;
        };
        if file.ends_with(".json") {
            continue;
        }
        let names = named_exports(modules, file, &mut HashSet::new())?;
        for item in list(&st["specifiers"]) {
            let imported = ident(&item["imported"])?;
            if imported == "default" || used.contains(ident(&item["local"])?) {
                return None;
            }
            if !names.contains(imported) {
                let value = json!({"module":file,"name":imported});
                if !found.contains(&value) {
                    found.push(value)
                }
            }
        }
    }
    Some(found)
}
fn imports(root: &Path, name: &str, src: &str, d: Deadline) -> Result<Value> {
    let test = tree(name, src)?;
    let mut pending = vec![(name.to_owned(), test)];
    let mut modules = HashMap::new();
    let mut seen = HashSet::from([name.to_owned()]);
    while let Some((file, ast)) = pending.pop() {
        d.check()?;
        let mut dependencies = HashMap::new();
        walk(&ast, &mut |n| {
            if file != name
                && !matches!(
                    kind(n),
                    "ExportAllDeclaration"
                        | "ExportNamedDeclaration"
                        | "ImportDeclaration"
                        | "CallExpression"
                )
            {
                return;
            }
            if let Some((v, _)) = specifier(n)
                && let Some(spec) = literal(v).filter(|s| relative(s))
                && let Some(rel) = resolve(root, &file, spec)
            {
                dependencies.insert(spec.to_owned(), rel);
            }
        });
        for rel in dependencies.values() {
            if !seen.insert(rel.clone()) || !supported(rel) {
                continue;
            }
            let path = root.join(rel);
            cortex_core::check_chain(root, &path).map_err(|_| "SYMLINK_REJECTED")?;
            let src = fs::read_to_string(path).map_err(|_| format!("PARSE_ERROR: {rel}"))?;
            pending.push((rel.clone(), tree(rel, &src)?));
        }
        modules.insert(file, json!({"dependencies":dependencies,"ast":ast}));
    }
    if let Some(found) = static_imports(&modules, name) {
        return Ok(json!({"imports":found}));
    }
    Ok(json!({"modules":modules}))
}
pub fn check(root: &Path, p: &Value, d: Deadline) -> Result<Value> {
    if let Some(name) = p["testRel"].as_str() {
        if !supported(name) {
            return Ok(json!({"imports":[]}));
        }
        return imports(root, name, p["testSource"].as_str().ok_or(INVALID)?, d);
    }
    let mut rows = Vec::new();
    for pair in p["pairs"].as_array().ok_or(INVALID)? {
        d.check()?;
        let rel = pair["rel"].as_str().ok_or(INVALID)?;
        let a = pair["before"].as_str().ok_or(INVALID)?;
        let b = pair["after"].as_str().ok_or(INVALID)?;
        if a == b || !supported(rel) {
            rows.push(json!({"skipped":true}));
            continue;
        }
        let result =
            info(rel, a).and_then(|before| Ok(json!({"before":before,"after":info(rel,b)?})));
        rows.push(match result {
            Ok(row) => row,
            Err(e) => json!({"error":e,"code":"PARSE_ERROR"}),
        });
    }
    let ok = rows.iter().all(|x| x["error"].is_null());
    Ok(json!({"ok":ok,"rows":rows,"code":if ok{None}else{Some("PARSE_ERROR")}}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scopes_and_reachability() {
        let v=info("sample.tsx","describe('S',()=>{it('a',{skip:false,only:true},()=>{expect(1);return;assert.ok(0)})}); const ui=<b/>;").unwrap();
        assert_eq!(v["skips"], 1);
        assert_eq!(v["cases"], json!([["S", 1], ["[\"S\",\"a\"]", 1]]));
        assert!(
            info("bad.ts", "const x: = 0")
                .unwrap_err()
                .starts_with("PARSE_ERROR")
        );
    }
}
