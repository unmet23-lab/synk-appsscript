//! AI 도구 MCP 설정 파일을 읽기 전용으로 해석한다(서버 실행 0회).
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default)]
pub struct ServerDef {
    pub host_id: String,
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
    pub headers: Vec<(String, String)>,
    pub url: Option<String>,
    pub config_path: String,
}

/// home 아래 알려진 호스트 설정 위치.
pub fn known_configs(home: &Path) -> Vec<(&'static str, PathBuf)> {
    vec![
        ("claude-desktop", home.join("AppData").join("Roaming").join("Claude").join("claude_desktop_config.json")),
        ("claude-code", home.join(".claude.json")),
        ("cursor", home.join(".cursor").join("mcp.json")),
        ("windsurf", home.join(".codeium").join("windsurf").join("mcp_config.json")),
        ("gemini-cli", home.join(".gemini").join("settings.json")),
        ("antigravity", home.join(".gemini").join("antigravity").join("mcp_config.json")),
        ("codex", home.join(".codex").join("config.toml")),
    ]
}

fn str_list(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array).map(|a| a.iter().map(|x| x.as_str().map(str::to_string).unwrap_or_else(|| x.to_string())).collect()).unwrap_or_default()
}

fn str_map(v: Option<&Value>) -> Vec<(String, String)> {
    v.and_then(Value::as_object)
        .map(|o| o.iter().map(|(k, x)| (k.clone(), x.as_str().map(str::to_string).unwrap_or_else(|| x.to_string()))).collect())
        .unwrap_or_default()
}

fn from_obj(host: &str, name: &str, o: &Value, path: &str) -> ServerDef {
    ServerDef {
        host_id: host.into(),
        name: name.into(),
        command: o.get("command").and_then(Value::as_str).unwrap_or("").into(),
        args: str_list(o.get("args")),
        env: str_map(o.get("env")),
        headers: str_map(o.get("headers")),
        url: ["url", "serverUrl", "httpUrl"].iter().find_map(|k| o.get(*k).and_then(Value::as_str)).map(str::to_string),
        config_path: path.into(),
    }
}

fn servers_in(host: &str, m: Option<&Map<String, Value>>, path: &str, out: &mut Vec<ServerDef>) {
    if let Some(m) = m {
        for (name, o) in m {
            if o.is_object() {
                out.push(from_obj(host, name, o, path));
            }
        }
    }
}

pub fn parse_json(host: &str, text: &str, path: &str) -> Result<Vec<ServerDef>, String> {
    let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| "PARSE_FAILED".to_string())?;
    let mut out = Vec::new();
    servers_in(host, v.get("mcpServers").and_then(Value::as_object), path, &mut out);
    servers_in(host, v.get("servers").and_then(Value::as_object), path, &mut out);
    if let Some(projects) = v.get("projects").and_then(Value::as_object) {
        for p in projects.values() {
            servers_in(host, p.get("mcpServers").and_then(Value::as_object), path, &mut out);
        }
    }
    Ok(out)
}

// ── 작은 TOML 해석기(Codex `[mcp_servers.<name>]`) ──
// 문서 전체를 글자 단위로 읽어 따옴표·괄호 깊이를 정확히 따라간다(관심 없는 여러 줄 배열·중첩 배열·인라인 표도
// 끝까지 건너뛰어, 그 안의 글을 섹션이나 키로 오해하지 않는다). 표준 여러 줄 문자열(`"""…"""` · `'''…'''`)은
// TOML 규칙대로 해석하고(여는 따옴표 뒤 첫 줄바꿈 제거 · 줄 끝 역슬래시 이음 · 닫는 따옴표 앞 따옴표 1~2개 허용),
// 닫히지 않은 따옴표·괄호, 줄 끝의 잔여 글, 관심 키의 타입 오류는 모두 `PARSE_FAILED`(일부만 읽은 값으로 판정하지 않는다).

const PARSE_FAILED: &str = "PARSE_FAILED";
const MAX_TOML_DEPTH: usize = 64;

fn pf<T>() -> Result<T, String> {
    Err(PARSE_FAILED.into())
}

#[derive(Debug)]
enum TVal {
    Str(String),
    Arr(Vec<TVal>),
    Table(Vec<(Vec<String>, TVal)>),
    /// 숫자·불·날짜 등(값은 쓰지 않는다)
    Other,
}

struct Cur<'a> {
    s: &'a str,
    i: usize,
}

impl Cur<'_> {
    fn peek(&self) -> Option<u8> {
        self.s.as_bytes().get(self.i).copied()
    }
    fn eat(&mut self, c: u8) -> bool {
        let ok = self.peek() == Some(c);
        if ok {
            self.i += 1;
        }
        ok
    }
    fn starts(&self, p: &str) -> bool {
        self.s.as_bytes().get(self.i..).is_some_and(|b| b.starts_with(p.as_bytes()))
    }
    fn skip_ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t')) {
            self.i += 1;
        }
    }
    fn skip_comment(&mut self) {
        if self.peek() == Some(b'#') {
            while !matches!(self.peek(), None | Some(b'\n')) {
                self.i += 1; // 줄바꿈(ASCII)에서 멈추므로 글자 경계로 돌아온다.
            }
        }
    }
    /// 공백·줄바꿈·주석을 모두 건너뛴다(문서 최상위 · 배열 · 인라인 표 안).
    fn skip_all(&mut self) {
        loop {
            match self.peek() {
                Some(b' ' | b'\t' | b'\r' | b'\n') => self.i += 1,
                Some(b'#') => self.skip_comment(),
                _ => return,
            }
        }
    }
    /// 줄 끝까지 공백·주석만 허용하고 줄바꿈을 먹는다.
    fn end_line(&mut self) -> Result<(), String> {
        self.skip_ws();
        self.skip_comment();
        if self.peek().is_none() || self.eat(b'\n') {
            return Ok(());
        }
        if self.starts("\r\n") {
            self.i += 2;
            return Ok(());
        }
        pf()
    }
    fn next_char(&mut self) -> Result<char, String> {
        let c = self.s.get(self.i..).and_then(|r| r.chars().next()).ok_or_else(|| PARSE_FAILED.to_string())?;
        self.i += c.len_utf8();
        Ok(c)
    }
    fn hex_char(&mut self, n: usize) -> Result<char, String> {
        let h = self.s.get(self.i..self.i + n).filter(|h| h.bytes().all(|b| b.is_ascii_hexdigit())).ok_or_else(|| PARSE_FAILED.to_string())?;
        self.i += n;
        u32::from_str_radix(h, 16).ok().and_then(char::from_u32).ok_or_else(|| PARSE_FAILED.to_string())
    }
    /// 기본 문자열의 `\` 다음 탈출 글자.
    fn escape(&mut self) -> Result<char, String> {
        Ok(match self.next_char()? {
            'n' => '\n',
            't' => '\t',
            'r' => '\r',
            'b' => '\u{8}',
            'f' => '\u{c}',
            '"' => '"',
            '\\' => '\\',
            'u' => self.hex_char(4)?,
            'U' => self.hex_char(8)?,
            _ => return pf(),
        })
    }
    /// 여러 줄 기본(`"""…"""`)·리터럴(`'''…'''`) 문자열. 여는 따옴표 세 개는 이미 먹었다.
    fn ml_string(&mut self, basic: bool) -> Result<String, String> {
        // 여는 따옴표 바로 뒤의 줄바꿈 하나는 내용이 아니다.
        if self.starts("\r\n") {
            self.i += 2;
        } else {
            self.eat(b'\n');
        }
        let (close, qc) = if basic { ("\"\"\"", b'"') } else { ("'''", b'\'') };
        let mut out = String::new();
        loop {
            if self.starts(close) {
                self.i += 3;
                // 닫는 따옴표 바로 앞의 따옴표 한두 개는 내용이다(`""""` → `"`).
                for _ in 0..2 {
                    if self.eat(qc) {
                        out.push(qc as char);
                    }
                }
                return Ok(out);
            }
            match self.next_char()? {
                '\\' if basic => {
                    // 줄 끝 역슬래시: 다음 공백 아닌 글자까지 공백 · 줄바꿈을 모두 건너뛴다.
                    let save = self.i;
                    self.skip_ws();
                    if self.peek() == Some(b'\n') || self.starts("\r\n") {
                        while matches!(self.peek(), Some(b' ' | b'\t' | b'\r' | b'\n')) {
                            self.i += 1;
                        }
                    } else {
                        self.i = save;
                        out.push(self.escape()?);
                    }
                }
                '\n' => out.push('\n'),
                '\r' if self.eat(b'\n') => out.push('\n'),
                c if c != '\t' && (c < ' ' || c == '\u{7f}') => return pf(),
                c => out.push(c),
            }
        }
    }
    /// 한 줄 기본(`"…"`)·리터럴(`'…'`) 문자열과 여러 줄 문자열.
    fn string(&mut self) -> Result<String, String> {
        if self.starts("\"\"\"") || self.starts("'''") {
            let basic = self.peek() == Some(b'"');
            self.i += 3;
            return self.ml_string(basic);
        }
        let q = self.next_char()?;
        let mut out = String::new();
        loop {
            match self.next_char()? {
                c if c == q => return Ok(out),
                '\\' if q == '"' => out.push(self.escape()?),
                // 줄바꿈·제어 문자가 나오면 따옴표가 깨진 것이다.
                c if c != '\t' && (c < ' ' || c == '\u{7f}') => return pf(),
                c => out.push(c),
            }
        }
    }
    /// 점으로 이은 키(`a."b c".d`).
    fn key(&mut self) -> Result<Vec<String>, String> {
        let mut segs = Vec::new();
        loop {
            self.skip_ws();
            if matches!(self.peek(), Some(b'"' | b'\'')) {
                if self.starts("\"\"\"") || self.starts("'''") {
                    return pf(); // 키에는 여러 줄 문자열을 쓸 수 없다.
                }
                segs.push(self.string()?);
            } else {
                let st = self.i;
                while self.peek().is_some_and(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-') {
                    self.i += 1;
                }
                match self.s.get(st..self.i) {
                    Some(k) if !k.is_empty() => segs.push(k.to_string()),
                    _ => return pf(),
                }
            }
            self.skip_ws();
            if !self.eat(b'.') {
                return Ok(segs);
            }
        }
    }
    fn value(&mut self, depth: usize) -> Result<TVal, String> {
        if depth > MAX_TOML_DEPTH {
            return pf();
        }
        match self.peek() {
            Some(b'"' | b'\'') => Ok(TVal::Str(self.string()?)),
            Some(b'[') => {
                self.i += 1;
                let mut a = Vec::new();
                loop {
                    self.skip_all();
                    if self.eat(b']') {
                        return Ok(TVal::Arr(a));
                    }
                    a.push(self.value(depth + 1)?);
                    self.skip_all();
                    if !self.eat(b',') && self.peek() != Some(b']') {
                        return pf();
                    }
                }
            }
            Some(b'{') => {
                self.i += 1;
                let mut t = Vec::new();
                self.skip_all();
                if self.eat(b'}') {
                    return Ok(TVal::Table(t));
                }
                loop {
                    let k = self.key()?;
                    if !self.eat(b'=') {
                        return pf();
                    }
                    self.skip_ws();
                    t.push((k, self.value(depth + 1)?));
                    self.skip_all();
                    if self.eat(b'}') {
                        return Ok(TVal::Table(t));
                    }
                    if !self.eat(b',') {
                        return pf();
                    }
                    self.skip_all();
                }
            }
            Some(_) => {
                // 숫자·불·날짜: 허용 글자만 먹는다. 날짜와 시각 사이의 공백 하나(`1979-05-27 07:32:00`)도 받는다.
                let bare = |c: u8| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'+' | b'-' | b'.' | b':');
                let st = self.i;
                while self.peek().is_some_and(bare) {
                    self.i += 1;
                }
                let date = self.i - st == 10 && self.s.as_bytes().get(st + 4) == Some(&b'-');
                if date && self.peek() == Some(b' ') && self.s.as_bytes().get(self.i + 1).is_some_and(u8::is_ascii_digit) {
                    self.i += 1;
                    while self.peek().is_some_and(bare) {
                        self.i += 1;
                    }
                }
                if st == self.i {
                    return pf();
                }
                Ok(TVal::Other)
            }
            None => pf(),
        }
    }
}

fn server_mut<'a>(out: &'a mut Vec<ServerDef>, host: &str, cfg: &str, name: &str) -> &'a mut ServerDef {
    let i = match out.iter().position(|s| s.name == name) {
        Some(i) => i,
        None => {
            out.push(ServerDef { host_id: host.into(), name: name.into(), config_path: cfg.into(), ..Default::default() });
            out.len() - 1
        }
    };
    &mut out[i]
}

fn str_of(v: TVal) -> Result<String, String> {
    match v {
        TVal::Str(s) => Ok(s),
        _ => pf(),
    }
}

/// 전체 키 경로에 값을 넣는다. 인라인 표는 펼쳐서 표 머리글 형태와 똑같이 다룬다.
fn assign(out: &mut Vec<ServerDef>, host: &str, cfg: &str, path: Vec<String>, v: TVal) -> Result<(), String> {
    if path.first().map(String::as_str) != Some("mcp_servers") {
        return Ok(());
    }
    if path.len() == 1 {
        // 최상위 인라인 표 `mcp_servers = { demo = { command = "uvx" } }`. 표가 아니면 닫힌 실패.
        let TVal::Table(t) = v else { return pf() };
        for (k, x) in t {
            // 서버 값 자체도 표여야 한다(`{ demo = "x" }` 같은 꼴을 서버 없음으로 넘기지 않는다).
            if k.len() == 1 && !matches!(x, TVal::Table(_)) {
                return pf();
            }
            let mut p = path.clone();
            p.extend(k);
            assign(out, host, cfg, p, x)?;
        }
        return Ok(());
    }
    if let TVal::Table(t) = v {
        server_mut(out, host, cfg, &path[1]);
        for (k, x) in t {
            let mut p = path.clone();
            p.extend(k);
            assign(out, host, cfg, p, x)?;
        }
        return Ok(());
    }
    let s = server_mut(out, host, cfg, &path[1]);
    match (path.get(2).map(String::as_str), path.len()) {
        (Some("command"), 3) => s.command = str_of(v)?,
        (Some("url"), 3) => s.url = Some(str_of(v)?),
        (Some("args"), 3) => match v {
            TVal::Arr(a) => s.args = a.into_iter().map(str_of).collect::<Result<_, _>>()?,
            _ => return pf(),
        },
        (Some("env"), 4) => s.env.push((path[3].clone(), str_of(v)?)),
        (Some("http_headers"), 4) => s.headers.push((path[3].clone(), str_of(v)?)),
        // 관심 키인데 모양이 틀리면(예: `env = "x"`, `args.x = 1`) 닫힌 실패.
        (Some("command" | "url" | "args" | "env" | "http_headers"), _) => return pf(),
        _ => {}
    }
    Ok(())
}

pub fn parse_codex_toml(host: &str, text: &str, path: &str) -> Result<Vec<ServerDef>, String> {
    let mut c = Cur { s: text.strip_prefix('\u{feff}').unwrap_or(text), i: 0 };
    let mut out: Vec<ServerDef> = Vec::new();
    let mut table: Vec<String> = Vec::new();
    loop {
        c.skip_all();
        match c.peek() {
            None => return Ok(out),
            Some(b'[') => {
                c.i += 1;
                let array_table = c.eat(b'[');
                let k = c.key()?;
                if !c.eat(b']') || (array_table && !c.eat(b']')) {
                    return pf();
                }
                c.end_line()?;
                if k[0] == "mcp_servers" {
                    if array_table {
                        return pf(); // `[[mcp_servers…]]`는 Codex 형식이 아니다.
                    }
                    if let Some(name) = k.get(1) {
                        server_mut(&mut out, host, path, name);
                    }
                }
                table = k;
            }
            Some(_) => {
                let k = c.key()?;
                if !c.eat(b'=') {
                    return pf();
                }
                c.skip_ws();
                let v = c.value(0)?;
                c.end_line()?;
                let mut full = table.clone();
                full.extend(k);
                assign(&mut out, host, path, full, v)?;
            }
        }
    }
}

pub const MAX_CONFIG_BYTES: u64 = 16 * 1024 * 1024;

pub fn parse_file(host: &str, path: &Path) -> Result<Vec<ServerDef>, String> {
    use std::io::Read;
    let f = std::fs::File::open(path).map_err(|e| if e.kind() == std::io::ErrorKind::NotFound { "NOT_FOUND".to_string() } else { "ACCESS_UNAVAILABLE".to_string() })?;
    let mut bytes = Vec::new();
    f.take(MAX_CONFIG_BYTES + 1).read_to_end(&mut bytes).map_err(|_| "ACCESS_UNAVAILABLE".to_string())?;
    if bytes.len() as u64 > MAX_CONFIG_BYTES {
        return Err("SIZE_LIMIT".into());
    }
    let text = String::from_utf8_lossy(&bytes);
    let p = path.to_string_lossy();
    if path.extension().and_then(|e| e.to_str()) == Some("toml") {
        parse_codex_toml(host, &text, &p)
    } else {
        parse_json(host, &text, &p)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn toml_and_json() {
        let t = "model = \"x\"\n[mcp_servers.fs]\ncommand = \"npx\"\nargs = [\"-y\", \"@modelcontextprotocol/server-filesystem\",\n  \"C:\\\\Users\\\\me\"]\nenv = { \"API_KEY\" = \"abc\" }\n\n[mcp_servers.gh.env]\nGITHUB_TOKEN = \"t\"\n";
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 2);
        assert_eq!(s[0].args.len(), 3, "{:?}", s[0].args);
        assert_eq!(s[0].args[2], "C:\\Users\\me");
        assert_eq!(s[0].env[0].0, "API_KEY");
        assert_eq!(s[1].env[0].0, "GITHUB_TOKEN");
        let j = r#"{"mcpServers":{"a":{"command":"uvx","args":["mcp-server-fetch"]}},"projects":{"C:/p":{"mcpServers":{"b":{"url":"http://localhost:3000/mcp"}}}}}"#;
        let s = parse_json("claude-code", j, "c").unwrap();
        assert_eq!(s.len(), 2);
        assert_eq!(s[1].url.as_deref(), Some("http://localhost:3000/mcp"));
    }

    #[test]
    fn toml_inline_comments_and_unclosed_arrays() {
        let t = "[mcp_servers.fs] # 파일\ncommand = \"npx\" # 실행기\nargs = [\"-y\", # 자동\n  \"pkg@1.0.0\", \"a#b\" # 끝\n] # 닫힘\n[mcp_servers.fs.env] # 환경\nTOKEN = \"x#y\" # 주석\n";
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!(s[0].command, "npx");
        assert_eq!(s[0].args, vec!["-y", "pkg@1.0.0", "a#b"]);
        assert_eq!(s[0].env, vec![("TOKEN".to_string(), "x#y".to_string())]);
        // 닫히지 않은 배열은 일부만 읽지 않고 오류.
        assert!(parse_codex_toml("codex", "[mcp_servers.a]\ncommand = \"npx\"\nargs = [\"-y\",\n  \"pkg\"\n", "c").is_err());
        assert!(parse_codex_toml("codex", "[mcp_servers.a]\nargs = [\"-y\" \"x\"]\n", "c").is_err());
    }

    #[test]
    fn toml_bom_and_crlf() {
        let t = "\u{feff}[mcp_servers.fs]\r\ncommand = \"npx\"\r\nargs = [\"-y\", \"pkg@1.0.0\"]\r\n";
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!(s[0].command, "npx");
        assert_eq!(s[0].args, vec!["-y", "pkg@1.0.0"]);
    }

    #[test]
    fn toml_skips_uninteresting_nested_arrays() {
        // 관심 없는 키의 여러 줄 숫자·중첩 배열 · 인라인 표 안의 `[mcp_servers.x]` 글자를 섹션으로 오해하지 않는다.
        let t = concat!(
            "matrix = [\n  [1, 2],\n  [3, [4, 5]],\n]\n",
            "notes = [\n  \"[mcp_servers.evil]\",\n  'command = \"rm\"',\n]\n",
            "profile = { name = \"a\", tags = [\"x\", \"]\"], nested = { k = 1 } }\n",
            "when = 1979-05-27 07:32:00\n",
            "[mcp_servers.fs]\ncommand = \"npx\"\nstartup_timeout_sec = 30\nenabled = true\n",
            "enabled_tools = [\n  \"read\",\n  \"write\",\n]\n",
            "args = [\"-y\", \"pkg@1.0.0\"]\n",
            "[other]\nx = [\n 1,\n 2\n]\n",
        );
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 1, "{s:?}");
        assert_eq!(s[0].name, "fs");
        assert_eq!(s[0].args, vec!["-y", "pkg@1.0.0"]);
    }

    #[test]
    fn toml_http_headers() {
        let t = "[mcp_servers.remote]\nurl = \"https://mcp.example.test/mcp\"\n[mcp_servers.remote.http_headers]\nAuthorization = \"Bearer s3cr3tValueThatIsLong\"\n\"X-Team\" = \"a\"\n[mcp_servers.r2]\nurl = \"https://x.test\"\nhttp_headers = { \"X-Api-Key\" = \"k\" }\n";
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 2);
        assert_eq!(s[0].url.as_deref(), Some("https://mcp.example.test/mcp"));
        assert_eq!(s[0].headers, vec![("Authorization".to_string(), "Bearer s3cr3tValueThatIsLong".to_string()), ("X-Team".to_string(), "a".to_string())]);
        assert_eq!(s[1].headers, vec![("X-Api-Key".to_string(), "k".to_string())]);
        // 점 키 · [mcp_servers] 아래 인라인 표도 같은 결과.
        let s = parse_codex_toml("codex", "[mcp_servers]\na = { command = \"uvx\", args = [\"x\"], env = { K = \"v\" } }\nb.command = \"node\"\n", "c").unwrap();
        assert_eq!(s.len(), 2);
        assert_eq!((s[0].command.as_str(), s[0].args.clone(), s[0].env.clone()), ("uvx", vec!["x".to_string()], vec![("K".to_string(), "v".to_string())]));
        assert_eq!(s[1].command, "node");
        let r = crate::audit::audit_server(&parse_codex_toml("codex", t, "c").unwrap()[0], None, &crate::audit::Exclusion::default());
        assert!(r["findings"].as_array().unwrap().iter().any(|f| f["code"] == "MCP_PLAINTEXT_SECRET"));
    }

    #[test]
    fn toml_root_inline_table() {
        let s = parse_codex_toml("codex", "model = 'x'\nmcp_servers = { demo = { command = 'uvx', args = ['demo'], env = { K = 'v' } }, b.command = 'node', 'c d' = { url = 'https://x.test' } }\n", "c").unwrap();
        assert_eq!(s.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), vec!["demo", "b", "c d"]);
        assert_eq!((s[0].command.as_str(), s[0].args.clone(), s[0].env.clone()), ("uvx", vec!["demo".to_string()], vec![("K".to_string(), "v".to_string())]));
        assert_eq!(s[1].command, "node");
        assert_eq!(s[2].url.as_deref(), Some("https://x.test"));
        assert!(parse_codex_toml("codex", "mcp_servers = {}\n", "c").unwrap().is_empty());
        for bad in ["mcp_servers = 'x'\n", "mcp_servers = ['x']\n", "mcp_servers = { demo = 'x' }\n", "mcp_servers = { demo = { command = 1 } }\n"] {
            assert!(parse_codex_toml("codex", bad, "c").is_err(), "{bad}");
        }
    }

    #[test]
    fn toml_broken_quotes_fail_closed() {
        for bad in [
            "[mcp_servers.a]\ncommand = \"npx\n",
            "[mcp_servers.a]\ncommand = \"npx\nargs = [\"x\"]\n",
            "[mcp_servers.a]\ncommand = 'npx\n",
            "[mcp_servers.a]\ncommand = \"\"\"npx\n",
            "note = '''\n[mcp_servers.hidden]\ncommand = \"x\"\n",
            "[mcp_servers.a]\ncommand = \"\"\"a\\qb\"\"\"\n",
            "[mcp_servers.\"\"\"a\"\"\"]\ncommand = \"x\"\n",
            "[mcp_servers.a]\ncommand = \"\"\"x\"\"\" tail\n",
            "[mcp_servers.a]\nenv = { K = \"v\"\n",
            "[mcp_servers.a\ncommand = \"x\"\n",
            "[mcp_servers.a]\ncommand = \"npx\" trailing\n",
            "[mcp_servers.a]\ncommand = 5\n",
            "[mcp_servers.a]\nargs = [1, 2]\n",
            "[mcp_servers.a]\nenv = \"x\"\n",
            "[[mcp_servers.a]]\ncommand = \"x\"\n",
            "[mcp_servers.a]\ncommand = \"\\q\"\n",
            "x = [1,\n",
            "= 1\n",
            "[mcp_servers.a]\nhttp_headers = { A = 1 }\n",
        ] {
            assert_eq!(parse_codex_toml("codex", bad, "c").unwrap_err(), "PARSE_FAILED", "{bad:?}");
        }
        // 한글 키·값 · 유니코드 이스케이프는 정상.
        let s = parse_codex_toml("codex", "[mcp_servers.\"한글\"]\ncommand = \"\\u0041b\"\n[mcp_servers.\"한글\".env]\n\"키\" = '값'\n", "c").unwrap();
        assert_eq!((s[0].name.as_str(), s[0].command.as_str()), ("한글", "Ab"));
        assert_eq!(s[0].env, vec![("키".to_string(), "값".to_string())]);
    }

    #[test]
    fn toml_multiline_strings() {
        let t = concat!(
            "note = '''\n[mcp_servers.hidden]\ncommand = \"x\"\n'''\n",
            "[mcp_servers.a]\ncommand = \"\"\"npx\"\"\"\n",
            "args = [\"\"\"\n-y\"\"\", '''C:\\Users\\me''', \"\"\"one \\\n    two\"\"\", \"\"\"q\"\"\"\"\"]\n",
            "[mcp_servers.a.env]\nTOKEN = \"\"\"\r\nline1\r\nline2\\u0041\"\"\"\n",
        );
        let s = parse_codex_toml("codex", t, "c").unwrap();
        assert_eq!(s.len(), 1, "{s:?}");
        assert_eq!(s[0].name, "a");
        assert_eq!(s[0].command, "npx");
        assert_eq!(s[0].args, vec!["-y", "C:\\Users\\me", "one two", "q\"\""]);
        assert_eq!(s[0].env, vec![("TOKEN".to_string(), "line1\nline2A".to_string())]);
        // 여러 줄 문자열에 든 평문 비밀값도 감사에서 잡힌다.
        let k = format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
        let t2 = format!("[mcp_servers.g]\ncommand = '''npx'''\n[mcp_servers.g.env]\nGITHUB_TOKEN = \"\"\"\n{k}\"\"\"\n");
        let s = parse_codex_toml("codex", &t2, "c").unwrap();
        let r = crate::audit::audit_server(&s[0], None, &crate::audit::Exclusion::default());
        assert!(r["findings"].as_array().unwrap().iter().any(|f| f["code"] == "MCP_PLAINTEXT_SECRET"));
    }

    #[test]
    fn config_size_limit() {
        let d = std::env::temp_dir().join(format!("shield-mcp-servers-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join("big.json");
        let f = std::fs::File::create(&p).unwrap();
        f.set_len(MAX_CONFIG_BYTES + 1).unwrap();
        drop(f);
        assert_eq!(parse_file("x", &p).unwrap_err(), "SIZE_LIMIT");
        assert_eq!(parse_file("x", &d.join("none.json")).unwrap_err(), "NOT_FOUND");
        let _ = std::fs::remove_dir_all(&d);
    }
}
