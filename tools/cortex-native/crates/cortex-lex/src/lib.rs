mod diff;
mod gate;
mod graph;
mod weakening;

use cortex_core::{Deadline, RequestFrame};
use oxc_allocator::Allocator;
use oxc_ast::ast::Program;
use oxc_parser::{ParseOptions, Parser};
use oxc_span::SourceType;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
};

type Result<T> = std::result::Result<T, String>;
const INVALID: &str = "CORTEX_NATIVE_REQUEST_INVALID";

pub fn execute(r: &RequestFrame, d: Deadline) -> Result<Value> {
    let root = Path::new(&r.workspace_root);
    let p = &r.payload;
    match r.cmd.as_str() {
        "comprehension-gate" => gate::check(root, p, d),
        "diff-test-weakening" => diff::check(p, d),
        "ast-weakening" => weakening::check(root, p, d),
        "import-graph" => graph::graph(root, p, d),
        _ => Err(INVALID.into()),
    }
}

fn supported(name: &str) -> bool {
    matches!(
        name.rsplit_once('.')
            .map(|(_, ext)| ext.to_ascii_lowercase())
            .as_deref(),
        Some("js" | "mjs" | "cjs" | "jsx" | "ts" | "mts" | "cts" | "tsx")
    )
}

fn parser<'a>(arena: &'a Allocator, name: &str, src: &'a str, script: bool) -> Parser<'a> {
    let ty = SourceType::from_path(name).unwrap_or_else(|_| SourceType::unambiguous());
    Parser::new(arena, src, if script { ty.with_script(true) } else { ty }).with_options(
        ParseOptions {
            parse_regular_expression: true,
            // Node wraps .js CommonJS modules in a function.
            allow_return_outside_function: name.ends_with(".js"),
            preserve_parens: false,
            ..Default::default()
        },
    )
}
fn validate(name: &str, parsed: &oxc_parser::ParserReturn<'_>) -> Result<()> {
    if parsed.panicked || !parsed.errors.is_empty() {
        let offset = parsed
            .errors
            .first()
            .and_then(|e| e.labels.as_ref()?.first())
            .map_or(0, |label| label.offset());
        return Err(format!("PARSE_ERROR: {name} (byte {offset})"));
    }
    Ok(())
}
fn parse<T>(name: &str, src: &str, visit: impl FnOnce(&Program<'_>) -> Result<T>) -> Result<T> {
    let arena = Allocator::default();
    let mut parsed = parser(&arena, name, src, false).parse();
    if name.ends_with(".js") && (parsed.panicked || !parsed.errors.is_empty()) {
        parsed = parser(&arena, name, src, true).parse();
    }
    validate(name, &parsed)?;
    visit(&parsed.program)
}
// Oxc's generated ESTree serializer covers the full JS, TypeScript and JSX
// grammars. All spans remain byte offsets until an explicit JS conversion.
fn tree(name: &str, src: &str) -> Result<Value> {
    if !supported(name) {
        return Ok(Value::Null);
    }
    parse(name, src, estree)
}
fn estree(program: &Program<'_>) -> Result<Value> {
    let json = if program.source_type.is_typescript() {
        program.to_estree_ts_json(false)
    } else {
        program.to_estree_js_json(false)
    };
    serde_json::from_str(&json).or_else(|_| {
        // JS literals can contain isolated UTF-16 surrogates. Keep their
        // escape spellings when decoding Oxc's ESTree into UTF-8.
        let mut bytes = Vec::with_capacity(json.len());
        let mut rest = json.as_bytes();
        while let Some((&b, tail)) = rest.split_first() {
            bytes.push(b);
            rest = tail;
            if b == b'\\' && !tail.is_empty() {
                if tail.len() >= 5
                    && tail[0] == b'u'
                    && matches!(tail[1], b'd' | b'D')
                    && matches!(tail[2], b'8'|b'9'|b'a'..=b'f'|b'A'..=b'F')
                {
                    bytes.push(b'\\');
                }
                bytes.push(tail[0]);
                rest = &tail[1..];
            }
        }
        serde_json::from_slice(&bytes).map_err(|e| format!("PARSE_ERROR: ESTree: {e}"))
    })
}
fn kind(n: &Value) -> &str {
    n["type"].as_str().unwrap_or_default()
}
fn list(n: &Value) -> &[Value] {
    n.as_array().map_or(&[], Vec::as_slice)
}
fn ident(n: &Value) -> Option<&str> {
    n["name"].as_str().or_else(|| n["value"].as_str())
}
fn literal(n: &Value) -> Option<&str> {
    match kind(n) {
        "Literal" => n["value"].as_str(),
        "TemplateLiteral" if list(&n["expressions"]).is_empty() => {
            n["quasis"][0]["value"]["cooked"].as_str()
        }
        _ => None,
    }
}
fn prop(n: &Value) -> Option<&str> {
    let key = if kind(n) == "MemberExpression" {
        &n["property"]
    } else {
        &n["key"]
    };
    if n["computed"] == true {
        literal(key)
    } else {
        ident(key)
    }
}
fn bindings<'a>(pattern: &'a Value, visit: &mut impl FnMut(&'a str)) {
    match kind(pattern) {
        "Identifier" => {
            if let Some(id) = ident(pattern) {
                visit(id);
            }
        }
        "AssignmentPattern" => bindings(&pattern["left"], visit),
        "RestElement" => bindings(&pattern["argument"], visit),
        "ArrayPattern" => {
            for item in list(&pattern["elements"]) {
                bindings(item, visit);
            }
        }
        "ObjectPattern" => {
            for item in list(&pattern["properties"]) {
                bindings(
                    if kind(item) == "Property" {
                        &item["value"]
                    } else {
                        item
                    },
                    visit,
                );
            }
        }
        _ => {}
    }
}
fn children(n: &Value) -> Vec<&Value> {
    let mut kids = Vec::new();
    if let Some(node) = n.as_object() {
        for v in node.values() {
            if v.is_array() {
                kids.extend(list(v).iter().filter(|x| x["type"].is_string()))
            } else if v.is_object() && v["type"].is_string() {
                kids.push(v)
            }
        }
    }
    kids.sort_by_key(|v| v["start"].as_u64());
    kids
}
fn walk<'a>(n: &'a Value, visit: &mut impl FnMut(&'a Value)) {
    visit(n);
    for c in children(n) {
        walk(c, visit)
    }
}
fn strings(v: &Value) -> impl Iterator<Item = &str> {
    list(v).iter().filter_map(Value::as_str)
}
