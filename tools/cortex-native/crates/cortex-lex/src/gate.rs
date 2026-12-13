use super::*;
use regex::Regex;
use std::path::Component;

fn path_check(root: &Path, name: &str, new: bool) -> std::result::Result<(), &'static str> {
    if name.is_empty() {
        return Err("빈 경로");
    }
    let path = Path::new(name);
    if path.is_absolute() || name.starts_with('/') || name.as_bytes().get(1) == Some(&b':') {
        return Err("절대 경로");
    }
    let outside = "저장소 밖(링크 · 정션)";
    let real = root.canonicalize().map_err(|_| outside)?;
    let mut at = root.to_owned();
    let mut missing = false;
    let mut is_file = false;
    for part in path.components() {
        let Component::Normal(part) = part else {
            return Err("저장소 밖");
        };
        if is_file {
            return Err(if new {
                "부모가 폴더가 아님"
            } else {
                "없음"
            });
        }
        at.push(part);
        if missing {
            continue;
        }
        match fs::symlink_metadata(&at) {
            Ok(meta) => {
                if cortex_core::is_link(&meta)
                    && !at.canonicalize().is_ok_and(|p| p.starts_with(&real))
                {
                    return Err(outside);
                }
                is_file = at.metadata().map_err(|_| outside)?.is_file();
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => missing = true,
            _ => return Err(outside),
        }
    }
    match (new, missing, is_file) {
        (true, false, _) => Err("이미 있음(기존 파일과 겹침)"),
        (false, true, _) => Err("없음"),
        (false, false, false) => Err("파일이 아님(폴더)"),
        _ => Ok(()),
    }
}

// Track quoted regions across lines, including triple quotes. Only statement
// heads at the current indentation can introduce Python definitions.
fn python(src: &str, name: &str) -> Result<HashSet<String>> {
    let mut out = HashSet::new();
    // Each replacement field suspends its own f-string until the matching
    // brace, including across lines and through nested strings and brackets.
    let mut quote = None;
    let mut fields = Vec::new();
    let mut stack = Vec::new();
    let bad = || format!("PARSE_ERROR: {name}");
    for line in src.lines() {
        let start = quote.is_none() && stack.is_empty();
        let mut chars = line.chars().peekable();
        let mut code = String::new();
        let mut escaped = false;
        while let Some(c) = chars.next() {
            if let Some((q, triple, formatted)) = quote {
                if formatted && matches!(c, '{' | '}') {
                    if chars.peek() == Some(&c) {
                        chars.next();
                    } else if c == '{' {
                        fields.push((stack.len(), quote.take(), false));
                        stack.push('}');
                    } else {
                        return Err(bad());
                    }
                    continue;
                }
                if c == '\\' {
                    escaped = chars.next().is_none();
                    continue;
                }
                if c == q {
                    if triple {
                        let mut rest = chars.clone();
                        if rest.next() != Some(q) || rest.next() != Some(q) {
                            continue;
                        }
                        chars = rest;
                    }
                    quote = None;
                }
                continue;
            }
            if let Some((depth, _, in_format_spec)) = fields.last_mut()
                && stack.len() == *depth + 1
            {
                if *in_format_spec {
                    match c {
                        '{' => {
                            fields.push((stack.len(), None, false));
                            stack.push('}');
                            continue;
                        }
                        '}' => (), // Close this field and resume its enclosing string or spec.
                        _ => continue,
                    }
                } else if c == ':' && chars.peek() != Some(&'=') {
                    *in_format_spec = true;
                    continue;
                }
            }
            match c {
                '#' => break,
                '\'' | '"' => {
                    let mut rest = chars.clone();
                    let triple = rest.next() == Some(c) && rest.next() == Some(c);
                    if triple {
                        chars = rest
                    }
                    let prefix = code
                        .rsplit(|x: char| !x.is_alphanumeric() && x != '_')
                        .next()
                        .unwrap_or_default()
                        .to_ascii_lowercase();
                    quote = Some((c, triple, matches!(prefix.as_str(), "f" | "rf" | "fr")));
                    code.push('~');
                    continue;
                }
                '(' => stack.push(')'),
                '[' => stack.push(']'),
                '{' => stack.push('}'),
                ')' | ']' | '}' => {
                    if stack.pop() != Some(c) {
                        return Err(bad());
                    }
                    if fields
                        .last()
                        .is_some_and(|(depth, _, _)| *depth == stack.len())
                    {
                        quote = fields.pop().unwrap().1;
                    }
                }
                _ => (),
            }
            code.push(c)
        }
        if matches!(quote, Some((_, false, _))) && !escaped {
            return Err(bad());
        }
        if !start {
            continue;
        }
        let mut head = code.trim_start();
        if let Some(rest) = head
            .strip_prefix("async")
            .filter(|r| r.starts_with(char::is_whitespace))
        {
            head = rest.trim_start()
        }
        let keyword = ["class", "def"].into_iter().find(|k| {
            head.strip_prefix(k)
                .is_some_and(|r| r.starts_with(char::is_whitespace))
        });
        if let Some(kw) = keyword {
            head = head[kw.len()..].trim_start()
        }
        let id = head
            .split(|c: char| c != '_' && !c.is_alphanumeric())
            .next()
            .unwrap_or_default();
        if id.is_empty() || id.starts_with(char::is_numeric) {
            if keyword.is_some() {
                return Err(bad());
            }
            continue;
        }
        let tail = head[id.len()..].trim_start();
        if let Some(kw) = keyword {
            if !(tail.starts_with(['(', '[']) || kw == "class" && tail.starts_with(':')) {
                return Err(bad());
            }
            out.insert(id.to_owned());
        } else if !code.starts_with(char::is_whitespace)
            && ((tail.starts_with('=') && !tail.starts_with("=="))
                || (tail.starts_with(':') && tail.contains('=')))
        {
            out.insert(id.to_owned());
        }
    }
    if !stack.is_empty() || quote.is_some() {
        return Err(bad());
    }
    Ok(out)
}
fn definitions(name: &str, src: &str) -> Result<HashSet<String>> {
    if name.to_ascii_lowercase().ends_with(".py") {
        return python(src, name);
    }
    if !supported(name) {
        // Other source languages use whole identifiers outside comments and strings.
        let mask =
            Regex::new(r#"(?s)/\*.*?\*/|//[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])*'"#)
                .unwrap();
        let code = mask.replace_all(src, " ");
        return Ok(code
            .split(|c: char| !c.is_alphanumeric() && c != '_' && c != '$')
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect());
    }
    let ast = tree(name, src)?;
    let mut out = HashSet::new();
    walk(&ast, &mut |node| {
        let mut add = |v: Option<&str>| {
            if let Some(s) = v {
                out.insert(s.to_owned());
            }
        };
        match kind(node) {
            "FunctionDeclaration"
            | "FunctionExpression"
            | "ClassDeclaration"
            | "ClassExpression"
            | "TSInterfaceDeclaration"
            | "TSTypeAliasDeclaration"
            | "TSEnumDeclaration" => add(ident(&node["id"])),
            "MethodDefinition" => add(prop(node)),
            "VariableDeclarator" if !node["init"].is_null() => {
                bindings(&node["id"], &mut |id| add(Some(id)));
            }
            "ExportSpecifier" => add(ident(&node["exported"])),
            "AssignmentExpression" if node["operator"] == "=" => {
                let lhs = &node["left"];
                let object = &lhs["object"];
                if object["name"] == "exports"
                    || (object["object"]["name"] == "module" && prop(object) == Some("exports"))
                {
                    add(prop(lhs));
                } else if object["name"] == "module" && prop(lhs) == Some("exports") {
                    for p in list(&node["right"]["properties"]) {
                        add(prop(p))
                    }
                }
            }
            _ => (),
        }
    });
    Ok(out)
}
fn violations(p: &Value) -> Result<Vec<String>> {
    let text = p["directive"].as_str().ok_or(INVALID)?;
    // Avoid compiling Unicode regexes for ordinary code-only instructions.
    let lower = text.to_ascii_lowercase();
    let mut out = Vec::new();
    for rule in list(&p["rules"]) {
        if rule["prefixes"].is_array() && !strings(&rule["prefixes"]).any(|s| lower.contains(s)) {
            continue;
        }
        let mut hit = true;
        for pattern in strings(&rule["patterns"]) {
            let pattern = pattern
                .replace(r"\b", r"(?-u:\b)")
                .replace(r"\B", r"(?-u:\B)");
            if !Regex::new(&format!("(?i){pattern}"))
                .map_err(|_| INVALID)?
                .is_match(text)
            {
                hit = false;
                break;
            }
        }
        if hit {
            out.push(rule["reason"].as_str().ok_or(INVALID)?.to_owned())
        }
    }
    out.extend(strings(&p["approval"]).map(str::to_owned));
    Ok(out)
}
fn round(x: f64) -> f64 {
    ((x + f64::EPSILON) * 10000.).round() / 10000.
}
pub fn check(root: &Path, p: &Value, d: Deadline) -> Result<Value> {
    let targets: Vec<_> = strings(&p["targets"]).collect();
    let new: Vec<_> = strings(&p["newFiles"]).collect();
    let mut paths = targets.clone();
    paths.extend(new.iter().copied().filter(|n| !targets.contains(n)));
    let mut files = HashMap::new();
    let mut defs = HashMap::new();
    let requested: HashSet<_> = list(&p["symbols"])
        .iter()
        .filter_map(|s| s["file"].as_str())
        .collect();
    let mut check =
        |file: &str, declared: bool| -> Result<std::result::Result<&'static str, &'static str>> {
            d.check()?;
            let fresh = new.contains(&file) && (declared || path_check(root, file, true).is_ok());
            let status = *files
                .entry((file.to_owned(), fresh))
                .or_insert_with(|| path_check(root, file, fresh));
            if let Err(why) = status {
                return Ok(Err(why));
            }
            if fresh {
                return Ok(Ok("새로 만듦"));
            }
            if !defs.contains_key(file)
                && (requested.contains(file) || supported(file) || file.ends_with(".py"))
            {
                let src = fs::read_to_string(root.join(file))
                    .map_err(|_| format!("PARSE_ERROR: {file}"))?;
                let names = if requested.contains(file) || file.ends_with(".py") {
                    definitions(file, &src)?
                } else {
                    parse(file, &src, |_| Ok(HashSet::new()))?
                };
                defs.insert(file.to_owned(), (src.is_empty(), names));
            }
            Ok(Ok("있음"))
        };
    let mut items = Vec::new();
    for f in &paths {
        let c = check(f, true)?;
        items.push(json!({"kind":if targets.contains(f){"file"}else{"newFile"},"target":f,"ok":c.is_ok(),"how":c.unwrap_or_else(|s|s)}));
    }
    let mut symbols = Vec::new();
    for s in list(&p["symbols"]) {
        let f = s["file"].as_str().ok_or(INVALID)?;
        symbols.push((
            s,
            if f.is_empty() || s["name"] == "" {
                None
            } else {
                Some(check(f, false)?)
            },
        ));
    }
    let mut commands = Vec::new();
    let mut missing_files = Vec::new();
    let mut hard = false;
    let mut sum = 0.;
    for cmd in list(&p["commands"]) {
        let mut missing = Vec::new();
        for f in strings(&cmd["files"]) {
            if check(f, false)?.is_err() {
                missing.push(f);
                if !missing_files.contains(&f) {
                    missing_files.push(f)
                }
            }
        }
        let ok = !list(&cmd["files"]).is_empty() && missing.is_empty();
        let runnable = cmd["runnable"] == true && missing.is_empty() && cmd["script"] == true;
        let mut row = json!({"cmd":cmd["cmd"],"runnable":runnable,"criterion":cmd["criterion"],"filesOk":ok,"score":0});
        if !missing.is_empty() {
            hard = true;
            row["missing"] = json!(missing)
        } else if cmd["script"] != true {
            hard = true;
            row["missingScript"] = json!(true)
        } else {
            let score = 0.5 * u8::from(runnable) as f64
                + 0.25 * u8::from(ok) as f64
                + 0.25 * u8::from(cmd["criterion"] == true) as f64;
            row["score"] = json!(score);
            sum += score;
        }
        commands.push(row)
    }
    for (s, c) in symbols {
        let f = s["file"].as_str().ok_or(INVALID)?;
        let name = s["name"].as_str().ok_or(INVALID)?;
        let (ok, how) = match c {
            None => (false, "꼴 틀림(파일#이름)".into()),
            Some(Err(why)) => (false, format!("파일 {why}")),
            Some(Ok("새로 만듦")) => (true, "새로 만듦".into()),
            _ => {
                let (empty, names) = &defs[f];
                let found = names.contains(name);
                (
                    found,
                    if found {
                        "있음"
                    } else if *empty {
                        "파일 없음"
                    } else {
                        "심볼 없음"
                    }
                    .into(),
                )
            }
        };
        items.push(json!({"kind":"symbol","target":s["target"],"ok":ok,"how":how}));
    }
    let mut conflict = false;
    for a in &paths {
        if !a.is_empty()
            && paths.iter().any(|b| {
                b.to_lowercase()
                    .starts_with(&format!("{}/", a.to_lowercase()))
            })
        {
            conflict = true;
            items.push(json!({"kind":"conflict","target":a,"ok":false,"how":"파일과 폴더가 같은 경로를 쓴다"}))
        }
    }
    let ex = if conflict {
        0.
    } else {
        items.iter().filter(|x| x["ok"] == true).count() as f64 / items.len().max(1) as f64
    };
    let ve = sum / commands.len().max(1) as f64;
    let cl = p["clarity"]["score"].as_f64().ok_or(INVALID)?;
    let blocked = violations(p)?;
    let raw = round(0.45 * ex + 0.4 * ve + 0.15 * cl);
    let score = if !blocked.is_empty() {
        0.
    } else if hard {
        raw.min(0.8499)
    } else {
        raw
    };
    let pass = score >= 0.85;
    let code = if pass {
        None
    } else if !blocked.is_empty() && blocked.iter().all(|v| v.starts_with("승인 없는 성역 수정"))
    {
        Some("APPROVAL_REQUIRED")
    } else {
        Some("COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD")
    };
    let mut out = json!({"comprehension_preflight_score":score,"threshold":0.85,"pass":pass,"code":code,"blocked":blocked,
        "parts":{"existence":round(ex),"verification":round(ve),"clarity":round(cl)},
        "detail":{"existence":items,"verification":commands,"clarity":p["clarity"]}});
    if hard {
        out["missingVerificationFiles"] = json!(missing_files)
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pep701_fields_suspend_the_enclosing_quote() {
        let src = r#"data = f"{{literal}} {items["key"]} {(
            {"inner": fr"{items["key"]}"}["inner"] # comment
        )}"
more = rf"{items["key"]}"
def after(): pass"#;
        assert!(python(src, "f.py").unwrap().contains("after"));
        assert!(python("x = f\"{(1]}\"", "f.py").is_err());
        assert!(python("x = f\"{(1)", "f.py").is_err());
    }

    #[test]
    fn ascii_boundary_next_to_korean() {
        let rule = json!({"patterns":[r"\bTTS\b"],"reason":"tts"});
        assert_eq!(
            violations(&json!({"directive":"한글TTS로","rules":[rule]})).unwrap(),
            ["tts"]
        );
    }
}
