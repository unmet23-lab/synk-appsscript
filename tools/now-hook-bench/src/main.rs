mod cache;
mod documents;
mod repository;
mod transcript;

use chrono::{DateTime, SecondsFormat, Utc};
use documents::{Documents, RenderInput};
use git2::Oid;
use regex::Regex;
use repository::History;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    env,
    error::Error,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::LazyLock,
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, Box<dyn Error>>;
// Open work lives on three sheets: now, waiting and later. tools/lib/트랙파일.js keeps the same list.
const TRACKS: [&str; 3] = [
    "docs/_ops/트랙.md",
    "docs/_ops/보관/트랙_기다림.md",
    "docs/_ops/보관/트랙_후속.md",
];
const DECISIONS: &str = "docs/_ops/결정.md";
const STDIN_MAX: u64 = 4 * 1024 * 1024;
const FALLBACK_TIMEOUT: Duration = Duration::from_millis(13_500);
const PENDING: &str = r"(?i)남은|나머지|얼마나 걸|일정|다음(?:에|은| 할| 단계|\s*(?:pc\s*판|판|배포|공개|릴리스))|뭐 하면|내가 할|유호님 차례|할 일|어디까지|진행 상황|다 끝났|언제\s*(?:끝|돼|되|나와|나오|올라|나가|배포|공개)";
const WIDE: &str = r"판단|도움이 되|어떻게 생각|어때|왜 그대로|반영이 안|다른 세션|전체적|요즘|지금 상태|뭐가 바뀌|바뀐 게|업그레이드|단축|검수\s*(?:없|정지|중단|왜)|옛\s*(?:기억|순서|방식|규칙)|오래\s*걸";

static PENDING_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(PENDING).expect("valid PENDING"));
static WIDE_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(WIDE).expect("valid WIDE"));

#[derive(Default, Deserialize)]
#[serde(default)]
struct HookInput {
    #[serde(deserialize_with = "optional_text")]
    cwd: String,
    #[serde(deserialize_with = "optional_text")]
    session_id: String,
    #[serde(deserialize_with = "optional_text")]
    transcript_path: String,
    #[serde(deserialize_with = "optional_text")]
    hook_event_name: String,
    #[serde(deserialize_with = "optional_text")]
    source: String,
    #[serde(deserialize_with = "optional_text")]
    prompt: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct FallbackConfig {
    node: Option<String>,
    script: Option<String>,
    repo: Option<String>,
}

fn optional_text<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> std::result::Result<String, D::Error> {
    Ok(Option::<String>::deserialize(input)?.unwrap_or_default())
}

#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
struct State {
    #[serde(rename = "본때")]
    seen: Option<String>,
    #[serde(rename = "본판")]
    head: Option<String>,
    #[serde(rename = "기록크기")]
    size: Option<u64>,
    #[serde(rename = "곳들")]
    places: Vec<String>,
    #[serde(rename = "넣은때")]
    injected: Option<String>,
    #[serde(rename = "밖넣은때")]
    outside: Option<String>,
    #[serde(rename = "보류판", skip_serializing_if = "Vec::is_empty")]
    deferred: Vec<String>,
}

struct Options {
    root: PathBuf,
    state: PathBuf,
    now: i64,
    transcript_bytes: Option<u64>,
    dispatch: bool,
}
impl Options {
    fn parse() -> Result<Self> {
        let mut args = env::args_os().skip(1);
        let (mut root, mut state, mut now) = (None, None, Utc::now().timestamp_millis());
        let mut transcript_bytes = None;
        let mut dispatch = false;
        while let Some(key) = args.next() {
            let value = args.next().ok_or("missing benchmark argument")?;
            match key.to_str() {
                Some("--repo") => root = Some(PathBuf::from(value)),
                Some("--state-dir") => state = Some(PathBuf::from(value).join("rust-prototype")),
                Some("--dispatch-state") => {
                    dispatch = true;
                    state = Some(PathBuf::from(value));
                }
                Some("--now") => {
                    now = DateTime::parse_from_rfc3339(&value.to_string_lossy())?.timestamp_millis()
                }
                Some("--transcript-bytes") => {
                    transcript_bytes = Some(value.to_string_lossy().parse()?)
                }
                _ => return Err("use --repo PATH --state-dir SCRATCH [--now RFC3339]".into()),
            }
        }
        Ok(Self {
            root: root.ok_or("--repo required")?,
            state: state.ok_or("--state-dir required")?,
            now,
            transcript_bytes,
            dispatch,
        })
    }
}

fn millis(s: Option<&str>) -> Option<i64> {
    DateTime::parse_from_rfc3339(s?)
        .ok()
        .map(|t| t.timestamp_millis())
}
fn iso(ms: i64) -> String {
    DateTime::from_timestamp_millis(ms)
        .unwrap()
        .to_rfc3339_opts(SecondsFormat::Millis, true)
}
fn state_file(dir: &Path, session_id: &str) -> PathBuf {
    let name: String = session_id
        .encode_utf16()
        .map(|c| {
            char::from_u32(c as u32)
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .unwrap_or('_')
        })
        .collect();
    dir.join(format!("{name}.json"))
}
fn save(path: &Path, state: &State) -> Result<()> {
    let bytes = serde_json::to_vec(state)?;
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp = path.with_extension(format!("{}.{nanos}.tmp", std::process::id()));
    let mut opts = fs::OpenOptions::new();
    opts.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut file = opts.open(&tmp)?;
    file.write_all(&bytes)?;
    drop(file);
    let mut last_err = None;
    for attempt in 0..5 {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == io::ErrorKind::PermissionDenied && attempt < 4 => {
                last_err = Some(e);
                thread::sleep(Duration::from_millis(20 * (attempt as u64 + 1)));
            }
            Err(e) => {
                last_err = Some(e);
                break;
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(last_err.unwrap().into())
}

#[derive(Serialize)]
struct Reply {
    version: u8,
    state: State,
    text: Option<String>,
    reason: &'static str,
    git_timeouts: usize,
    counts: serde_json::Value,
}

fn run(input: &HookInput, options: &Options) -> Result<Option<Reply>> {
    if input.session_id.is_empty()
        || input.transcript_path.is_empty()
        || transcript::repo_relative_cwd(&input.cwd).is_none()
    {
        return Ok(None);
    }
    let is_prompt = input.hook_event_name == "UserPromptSubmit";
    if !is_prompt && input.source == "clear" {
        return Ok(None);
    }
    let start = Instant::now();
    fs::create_dir_all(&options.state)?;
    let path = state_file(&options.state, &input.session_id);
    let mut state: State = fs::read(&path)
        .ok()
        .and_then(|s| serde_json::from_slice(&s).ok())
        .unwrap_or_default();
    let now = options.now;
    let late = millis(state.injected.as_deref()).is_none_or(|t| t <= now - 1_800_000);
    let interval = interval_ms();
    if is_prompt
        && millis(state.seen.as_deref()).is_some_and(|t| t as f64 > now as f64 - interval)
        && !(late && (PENDING_RE.is_match(&input.prompt) || WIDE_RE.is_match(&input.prompt)))
    {
        return Ok(None);
    }
    let wide = is_prompt && WIDE_RE.is_match(&input.prompt);
    let repeat = is_prompt && late && PENDING_RE.is_match(&input.prompt);
    let normal = is_prompt && !repeat && !(late && wide);
    if normal && millis(state.seen.as_deref()).is_some_and(|t| t as f64 > now as f64 - interval) {
        return Ok(None);
    }

    let history = History::open(&options.root, &options.state)?;
    let mut counts = serde_json::Value::Null;
    let result = evaluate(
        input,
        &history,
        &mut state,
        options,
        is_prompt,
        normal,
        repeat,
        wide,
        &mut counts,
    )?;
    let reply = Reply {
        version: 1,
        state,
        text: result.1,
        reason: result.0,
        git_timeouts: history.timeouts(),
        counts,
    };
    // The registered Node launcher owns the logical session. A killed worker may leave
    // reusable caches, but cannot advance suppression timestamps before fallback.
    if options.dispatch {
        return Ok(Some(reply));
    }
    save(&path, &reply.state)?;
    let mut log = fs::OpenOptions::new()
        .append(true)
        .create(true)
        .open(options.state.join("벤치.jsonl"))?;
    writeln!(
        log,
        "{}",
        serde_json::json!({"까닭":result.0, "ms":start.elapsed().as_millis(), "gitCLI":0, "git시간초과":reply.git_timeouts})
    )?;
    Ok(Some(reply))
}

#[expect(clippy::too_many_arguments, reason = "preserve the existing call signature")]
fn evaluate(
    input: &HookInput,
    history: &History,
    state: &mut State,
    options: &Options,
    is_prompt: bool,
    normal: bool,
    repeat: bool,
    wide: bool,
    counts: &mut serde_json::Value,
) -> Result<(&'static str, Option<String>)> {
    let now = options.now;
    let time_text = iso(now);
    state.seen = Some(time_text.clone());
    if !is_prompt && env::var("SYNK_지금상태_받은때검사").as_deref() != Ok("0") {
        let fetched = fs::metadata(history.git_dir().join("FETCH_HEAD"))
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t: SystemTime| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64);
        if let Some(ms) = fetched.filter(|ms| now - *ms > 1_800_000) {
            let date = DateTime::from_timestamp_millis(ms + 9 * 3_600_000)
                .ok_or("invalid FETCH_HEAD timestamp")?
                .format("%m-%d %H:%M")
                .to_string();
            return Ok(("운영 사본 낡음", Some(format!("〔지금 상태〕 운영 사본이 {date} 뒤로 origin을 따라가지 못해 이 세션 일의 지금 기록을 넣지 못했다. 남은 일이나 유호님 차례를 말하기 전에 node tools/기록찾기.js <일 이름>으로 직접 본다."))));
        }
    }
    let empty = !is_prompt && input.source != "resume";
    let index = state_file(&options.state, &input.session_id).with_extension("index");
    let session = transcript::read_cached(
        Path::new(&input.transcript_path),
        empty,
        options.transcript_bytes,
        &index,
    )?;
    let head = history.head()?;
    let head_text = head.to_string();
    let previous_head = state.head.replace(head_text.clone());
    let mut revisions = std::mem::take(&mut state.deferred);
    let small = session.size.is_none()
        || session
            .size
            .zip(state.size)
            .is_some_and(|(n, old)| n.saturating_sub(old) <= 512 * 1024);
    if normal && !state.places.is_empty() && small {
        if let Some(last) = previous_head {
            revisions.push(last);
            if revisions.last() != Some(&head_text) {
                revisions.push(head_text.clone());
            }
            if session.places.is_empty() {
                revisions.pop();
                state.deferred = revisions;
                return Ok((
                    if state.deferred.is_empty() {
                        "바뀐 것 없음"
                    } else {
                        "곳 없음"
                    },
                    None,
                ));
            }
            let mut paths = state.places.clone();
            paths.extend(TRACKS.map(String::from));
            paths.extend([
                DECISIONS.into(),
                "AGENTS.md".into(),
                "docs/AI_운영원칙.md".into(),
            ]);
            let mut changed = false;
            for pair in revisions.windows(2) {
                if history.changed(Oid::from_str(&pair[0])?, Oid::from_str(&pair[1])?, &paths)? {
                    changed = true;
                    break;
                }
            }
            if !changed {
                return Ok(("바뀐 것 없음", None));
            }
        }
    }
    if let Some(size) = session.size {
        state.size = Some(size);
    }
    if session.places.is_empty() {
        state.places.clear();
        return Ok(("곳 없음", None));
    }
    let started = millis(session.start_time.as_deref())
        .filter(|v| *v != 0)
        .unwrap_or(now);
    let cutoff = if is_prompt {
        millis(state.injected.as_deref())
            .or_else(|| millis(session.last_injection.as_deref()))
            .unwrap_or(started)
    } else {
        started
    };
    let all = !is_prompt || wide;
    let outside_cutoff = if is_prompt && all {
        millis(state.outside.as_deref()).unwrap_or(started)
    } else {
        cutoff
    };
    let base = history.before(head, cutoff)?;
    let outside = if outside_cutoff == cutoff {
        base
    } else {
        history.before(head, outside_cutoff)?
    };
    let docs = Documents::load_cached(&options.state, history, head, base, outside)?;
    let mut seen = HashSet::new();
    state.places = session
        .places
        .iter()
        .map(|p| {
            docs.narrow(
                &p.name,
                &session.path_scores,
                &session.path_edits,
                &session.path_order,
            )
        })
        .filter(|p| seen.insert(p.clone()))
        .collect();
    let commits = history.commits(base, head, &state.places)?;
    let request = RenderInput {
        places: &state.places,
        is_prompt,
        repeat,
        outside_all: all,
        head: &head_text,
        head_ms: Some(history.time_ms(head)?),
        commits: &commits,
        entry_changes: &history.entry_changes(base, head)?,
    };
    let (rendered, selected_counts) =
        docs.render(&request, &|needles| session.context.matching(needles));
    session.context.check()?;
    *counts = selected_counts;
    if rendered.is_some() {
        state.injected = Some(time_text.clone());
        if all {
            state.outside = Some(time_text);
        }
        Ok(("넣음", rendered))
    } else {
        Ok(("넣을 것 없음", None))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Envelope<'a> {
    hook_specific_output: Output<'a>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Output<'a> {
    hook_event_name: &'a str,
    additional_context: String,
}

fn interval_ms() -> f64 {
    match env::var("SYNK_지금상태_간격분") {
        Ok(s) if !s.is_empty() => s.trim().parse::<f64>().unwrap_or(f64::NAN) * 60_000.0,
        _ => 10.0 * 60_000.0,
    }
}

fn read_capped(r: impl Read) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    r.take(STDIN_MAX + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > STDIN_MAX {
        return None;
    }
    Some(bytes)
}

fn env_non_empty(name: &str) -> Option<String> {
    env::var(name).ok().filter(|s| !s.is_empty())
}

fn load_fallback_config() -> FallbackConfig {
    let Some(exe) = env::current_exe().ok() else {
        return FallbackConfig::default();
    };
    let Some(dir) = exe.parent() else {
        return FallbackConfig::default();
    };
    fs::read(dir.join("fallback.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn default_state_dir() -> PathBuf {
    if let Some(dir) = env_non_empty("SYNK_지금상태폴더") {
        return PathBuf::from(dir);
    }
    let base = env_non_empty("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(env::temp_dir);
    base.join("synk").join("지금상태")
}

struct HookModeArgs {
    repo_override: Option<PathBuf>,
    state_override: Option<PathBuf>,
    now_override: Option<i64>,
    transcript_bytes: Option<u64>,
}

fn parse_hook_mode_args() -> Result<HookModeArgs> {
    let mut args = env::args_os().skip(1);
    let mut repo_override = None;
    let mut state_override = None;
    let mut now_override = None;
    let mut transcript_bytes = None;
    while let Some(key) = args.next() {
        match key.to_str() {
            Some("--hook-mode") => {}
            Some("--repo") => {
                let value = args.next().ok_or("missing --repo value")?;
                repo_override = Some(PathBuf::from(value));
            }
            Some("--state-dir") | Some("--dispatch-state") => {
                let value = args.next().ok_or("missing state dir value")?;
                state_override = Some(PathBuf::from(value));
            }
            Some("--now") => {
                let value = args.next().ok_or("missing --now value")?;
                now_override =
                    Some(DateTime::parse_from_rfc3339(&value.to_string_lossy())?.timestamp_millis());
            }
            Some("--transcript-bytes") => {
                let value = args.next().ok_or("missing --transcript-bytes value")?;
                transcript_bytes = Some(value.to_string_lossy().parse()?);
            }
            _ => return Err("unknown --hook-mode argument".into()),
        }
    }
    Ok(HookModeArgs {
        repo_override,
        state_override,
        now_override,
        transcript_bytes,
    })
}

fn resolve_hook_now(now_override: Option<i64>) -> i64 {
    if let Some(ms) = now_override {
        return ms;
    }
    if let Some(v) = env_non_empty("SYNK_NOW_HOOK_NOW_MS") {
        if let Ok(ms) = v.trim().parse::<i64>() {
            return ms;
        }
    }
    Utc::now().timestamp_millis()
}

fn resolve_hook_repo(repo_override: Option<&Path>, fallback: &FallbackConfig) -> Option<PathBuf> {
    if let Some(p) = repo_override {
        return Some(p.to_path_buf());
    }
    if let Some(p) = env_non_empty("SYNK_지금상태뿌리") {
        return Some(PathBuf::from(p));
    }
    if let Some(p) = &fallback.repo {
        if !p.is_empty() {
            return Some(PathBuf::from(p));
        }
    }
    if let Some(script) = &fallback.script {
        let p = Path::new(script);
        if let Some(root) = p.parent().and_then(Path::parent) {
            return Some(root.to_path_buf());
        }
    }
    if let Some(local) = env_non_empty("LOCALAPPDATA") {
        let ops = PathBuf::from(local)
            .join("synk")
            .join("ops")
            .join("SYNK-appsscript");
        if ops.exists() {
            return Some(ops);
        }
    }
    None
}

fn resolve_fallback_target(
    repo: Option<&Path>,
    fallback: &FallbackConfig,
) -> Option<(PathBuf, PathBuf)> {
    let node = env_non_empty("SYNK_NOW_HOOK_FALLBACK_NODE")
        .or_else(|| fallback.node.clone().filter(|s| !s.is_empty()))
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let default_win = PathBuf::from(r"C:\Program Files\nodejs\node.exe");
            if default_win.exists() {
                default_win
            } else {
                PathBuf::from("node")
            }
        });
    let script = env_non_empty("SYNK_NOW_HOOK_FALLBACK_SCRIPT")
        .or_else(|| fallback.script.clone().filter(|s| !s.is_empty()))
        .map(PathBuf::from)
        .or_else(|| repo.map(|r| r.join("tools").join("지금상태.js")))?;
    if !script.exists() {
        return None;
    }
    Some((node, script))
}

#[cfg(windows)]
fn wait_child_timeout(child: &mut std::process::Child, timeout: Duration) -> Option<bool> {
    use std::os::windows::io::AsRawHandle;
    #[link(name = "kernel32")]
    extern "system" {
        fn WaitForSingleObject(handle: *mut std::ffi::c_void, ms: u32) -> u32;
    }
    const WAIT_OBJECT_0: u32 = 0x0000_0000;
    const WAIT_TIMEOUT: u32 = 0x0000_0102;
    let ms = timeout.as_millis().min(u32::MAX as u128 - 1) as u32;
    let rc = unsafe { WaitForSingleObject(child.as_raw_handle(), ms) };
    if rc == WAIT_OBJECT_0 {
        Some(true)
    } else if rc == WAIT_TIMEOUT {
        Some(false)
    } else {
        None
    }
}

#[cfg(not(windows))]
fn wait_child_timeout(child: &mut std::process::Child, timeout: Duration) -> Option<bool> {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return Some(true),
            Ok(None) => {
                if Instant::now() >= deadline {
                    return Some(false);
                }
                thread::sleep(Duration::from_millis(10));
            }
            Err(_) => return None,
        }
    }
}

fn run_node_fallback(
    raw_bytes: &[u8],
    args: &HookModeArgs,
    repo: Option<&Path>,
    state_dir: &Path,
    fallback: &FallbackConfig,
) {
    let Some((node, script)) = resolve_fallback_target(repo, fallback) else {
        return;
    };
    let mut cmd = Command::new(&node);
    cmd.arg(&script)
        .env("SYNK_NOW_HOOK_ENGINE", "node")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if let Some(r) = args.repo_override.as_deref().or(repo) {
        if env_non_empty("SYNK_지금상태뿌리").is_none() {
            cmd.env("SYNK_지금상태뿌리", r);
        }
    }
    if args.state_override.is_some() && env_non_empty("SYNK_지금상태폴더").is_none() {
        cmd.env("SYNK_지금상태폴더", state_dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let Ok(mut child) = cmd.spawn() else {
        return;
    };
    let stdin_data = raw_bytes.to_vec();
    if let Some(mut stdin) = child.stdin.take() {
        let _ = thread::Builder::new()
            .name("now-hook-fallback-in".into())
            .spawn(move || {
                let _ = stdin.write_all(&stdin_data);
            });
    }
    let stdout_handle = child.stdout.take().map(|stdout| {
        thread::Builder::new()
            .name("now-hook-fallback-out".into())
            .spawn(move || {
                let mut buf = Vec::new();
                let _ = stdout.take(STDIN_MAX).read_to_end(&mut buf);
                buf
            })
            .ok()
    });
    match wait_child_timeout(&mut child, FALLBACK_TIMEOUT) {
        Some(true) => {
            if let Ok(status) = child.wait() {
                if status.success() {
                    if let Some(Some(handle)) = stdout_handle {
                        if let Ok(out) = handle.join() {
                            if !out.is_empty() {
                                let mut so = io::stdout().lock();
                                let _ = so.write_all(&out);
                                let _ = so.flush();
                            }
                        }
                    }
                }
            }
        }
        _ => {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn mtime_ms(path: &Path) -> Option<i64> {
    let t = fs::metadata(path).ok()?.modified().ok()?;
    let d = t.duration_since(UNIX_EPOCH).ok()?;
    Some(d.as_millis() as i64)
}

fn is_hex40(s: &str) -> bool {
    s.len() == 40
        && s.bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn cleanup_state_dir(state_dir: &Path, now_ms: i64) {
    let marker = state_dir.join(".치움");
    let prev = mtime_ms(&marker).unwrap_or(0);
    if now_ms - prev <= 86_400_000 {
        return;
    }
    let _ = fs::write(&marker, b"");
    let cutoff = 14 * 86_400_000_i64;
    if let Ok(entries) = fs::read_dir(state_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(name_str) = name.to_str() else {
                continue;
            };
            if !name_str.ends_with(".json")
                && !name_str.ends_with(".index")
                && !name_str.starts_with(".판문서-v")
            {
                continue;
            }
            let p = entry.path();
            if let Some(mt) = mtime_ms(&p) {
                if now_ms - mt > cutoff {
                    let _ = fs::remove_file(&p);
                }
            }
        }
    }
    let history_dir = state_dir.join("git-history-v1");
    if let Ok(meta) = fs::symlink_metadata(&history_dir) {
        if meta.is_dir() {
            if let Ok(entries) = fs::read_dir(&history_dir) {
                for entry in entries.flatten() {
                    if !entry.file_type().is_ok_and(|t| t.is_file()) {
                        continue;
                    }
                    let name = entry.file_name();
                    let Some(s) = name.to_str() else { continue };
                    let Some(mid) = s.strip_prefix("paths-").and_then(|x| x.strip_suffix(".json"))
                    else {
                        continue;
                    };
                    if !is_hex40(mid) {
                        continue;
                    }
                    let p = entry.path();
                    if let Some(mt) = mtime_ms(&p) {
                        if now_ms - mt > cutoff {
                            let _ = fs::remove_file(&p);
                        }
                    }
                }
            }
        }
    }
    let log_path = state_dir.join("기록.jsonl");
    if let Ok(meta) = fs::metadata(&log_path) {
        if meta.len() > 8 * 1024 * 1024 {
            if let Ok(text) = fs::read_to_string(&log_path) {
                let lines: Vec<&str> = text.split('\n').collect();
                let start = lines.len().saturating_sub(20_000);
                let _ = fs::write(&log_path, lines[start..].join("\n"));
            }
        }
    }
}

fn append_hook_log(
    state_dir: &Path,
    now_ms: i64,
    input: &HookInput,
    is_prompt: bool,
    elapsed_ms: u64,
    reply: &Reply,
) {
    let _ = fs::create_dir_all(state_dir);
    let session_units: Vec<u16> = input.session_id.encode_utf16().take(8).collect();
    let session_short = String::from_utf16_lossy(&session_units);
    let event = if is_prompt {
        "UserPromptSubmit"
    } else {
        "SessionStart"
    };
    let source = if input.source.is_empty() {
        serde_json::Value::Null
    } else {
        serde_json::Value::String(input.source.clone())
    };
    let place = if reply.reason == "곳 없음" || reply.state.places.is_empty() {
        serde_json::Value::Null
    } else {
        serde_json::Value::String(reply.state.places.join(" · "))
    };
    let chars = reply.text.as_deref().map_or(0, |t| t.chars().count());
    let row = serde_json::json!({
        "때": iso(now_ms),
        "세션": session_short,
        "사건": event,
        "source": source,
        "측정판": 2,
        "엔진": "rust",
        "ms": elapsed_ms,
        "까닭": reply.reason,
        "곳": place,
        "수": reply.counts,
        "글자": chars,
        "git시간초과": reply.git_timeouts,
    });
    let log_path = state_dir.join("기록.jsonl");
    if let Ok(mut f) = fs::OpenOptions::new()
        .append(true)
        .create(true)
        .open(&log_path)
    {
        let _ = writeln!(f, "{row}");
    }
    cleanup_state_dir(state_dir, now_ms);
}

fn execute_hook_mode() {
    let start = Instant::now();
    let Ok(args) = parse_hook_mode_args() else {
        return;
    };
    let Some(raw_bytes) = read_capped(io::stdin().lock()) else {
        return;
    };
    let fallback = load_fallback_config();
    let state_dir = args
        .state_override
        .clone()
        .unwrap_or_else(default_state_dir);
    let repo = resolve_hook_repo(args.repo_override.as_deref(), &fallback);

    if env_non_empty("SYNK_NOW_HOOK_ENGINE").as_deref() == Some("node") {
        run_node_fallback(&raw_bytes, &args, repo.as_deref(), &state_dir, &fallback);
        return;
    }

    let raw_text = String::from_utf8_lossy(&raw_bytes);
    let Ok(input) = serde_json::from_str::<HookInput>(&raw_text) else {
        return;
    };

    // 빠른 종료 경로: Git · 기록 · Node 전부 0회
    if input.session_id.is_empty()
        || input.transcript_path.is_empty()
        || transcript::repo_relative_cwd(&input.cwd).is_none()
    {
        return;
    }
    let is_prompt = input.hook_event_name == "UserPromptSubmit";
    if !is_prompt && input.source == "clear" {
        return;
    }
    let now = resolve_hook_now(args.now_override);
    let state_path = state_file(&state_dir, &input.session_id);
    if is_prompt {
        let state: State = fs::read(&state_path)
            .ok()
            .and_then(|s| serde_json::from_slice(&s).ok())
            .unwrap_or_default();
        let late = millis(state.injected.as_deref()).is_none_or(|t| t <= now - 1_800_000);
        let interval = interval_ms();
        if millis(state.seen.as_deref()).is_some_and(|t| t as f64 > now as f64 - interval)
            && !(late && (PENDING_RE.is_match(&input.prompt) || WIDE_RE.is_match(&input.prompt)))
        {
            return;
        }
    }

    let Some(root) = repo.clone() else {
        run_node_fallback(&raw_bytes, &args, None, &state_dir, &fallback);
        return;
    };

    let options = Options {
        root,
        state: state_dir.clone(),
        now,
        transcript_bytes: args.transcript_bytes,
        dispatch: true,
    };
    match run(&input, &options) {
        Ok(None) => {}
        Ok(Some(reply)) if reply.git_timeouts == 0 => {
            let _ = save(&state_path, &reply.state);
            append_hook_log(
                &state_dir,
                now,
                &input,
                is_prompt,
                start.elapsed().as_millis() as u64,
                &reply,
            );
            if let Some(text) = reply.text {
                let event = if is_prompt {
                    "UserPromptSubmit"
                } else {
                    "SessionStart"
                };
                let mut so = io::stdout().lock();
                let _ = serde_json::to_writer(
                    &mut so,
                    &Envelope {
                        hook_specific_output: Output {
                            hook_event_name: event,
                            additional_context: text,
                        },
                    },
                );
                let _ = so.flush();
            }
        }
        _ => {
            run_node_fallback(&raw_bytes, &args, repo.as_deref(), &state_dir, &fallback);
        }
    }
}

fn execute() -> Result<()> {
    let mut raw = String::new();
    io::stdin().read_to_string(&mut raw)?;
    let Ok(input) = serde_json::from_str::<HookInput>(&raw) else {
        return Ok(());
    };
    let options = Options::parse()?;
    let reply = run(&input, &options)?;
    if options.dispatch {
        serde_json::to_writer(io::stdout().lock(), &reply)?;
    } else if let Some(text) = reply.and_then(|r| r.text) {
        let event = if input.hook_event_name == "UserPromptSubmit" {
            "UserPromptSubmit"
        } else {
            "SessionStart"
        };
        serde_json::to_writer(
            io::stdout().lock(),
            &Envelope {
                hook_specific_output: Output {
                    hook_event_name: event,
                    additional_context: text,
                },
            },
        )?;
    }
    Ok(())
}

fn main() {
    if env::args_os().skip(1).any(|a| a == "--hook-mode") {
        std::panic::set_hook(Box::new(|_| {}));
        let _ = std::panic::catch_unwind(execute_hook_mode);
        std::process::exit(0);
    }
    if let Err(error) = execute() {
        eprintln!("{error}");
        std::process::exit(if History::is_timeout(error.as_ref()) {
            124
        } else {
            1
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_capped_enforces_4mib_limit() {
        let small = vec![b'a'; 1024];
        assert_eq!(read_capped(&small[..]).unwrap().len(), 1024);

        let exact = vec![b'b'; STDIN_MAX as usize];
        assert_eq!(read_capped(&exact[..]).unwrap().len(), STDIN_MAX as usize);

        let over = vec![b'c'; STDIN_MAX as usize + 1];
        assert!(read_capped(&over[..]).is_none());
    }

    #[test]
    fn state_file_sanitizes_utf16_like_js() {
        let p = state_file(Path::new("/tmp"), "abc-123_한글/..");
        assert_eq!(p.file_name().unwrap(), "abc-123______.json");
    }

    #[test]
    fn atomic_save_replaces_existing_state() {
        let dir = env::temp_dir().join(format!(
            "now-hook-save-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("s1.json");
        let s1 = State {
            seen: Some("2026-12-01T00:00:00.000Z".into()),
            places: vec!["tools/a.js".into()],
            ..State::default()
        };
        save(&file, &s1).unwrap();
        let s2 = State {
            seen: Some("2026-12-02T00:00:00.000Z".into()),
            places: vec!["tools/b.js".into()],
            ..State::default()
        };
        save(&file, &s2).unwrap();
        let loaded: State = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
        assert_eq!(loaded.seen.as_deref(), Some("2026-12-02T00:00:00.000Z"));
        assert_eq!(loaded.places, vec!["tools/b.js"]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn fast_path_skips_clear_outside_and_within_interval() {
        let dir = env::temp_dir().join(format!(
            "now-hook-fast-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let now = DateTime::parse_from_rfc3339("2026-12-09T10:00:00.000Z")
            .unwrap()
            .timestamp_millis();
        // Seed state seen 2 minutes ago
        let state = State {
            seen: Some("2026-12-09T09:58:00.000Z".into()),
            injected: Some("2026-12-09T09:50:00.000Z".into()),
            ..State::default()
        };
        save(&state_file(&dir, "fast-s1"), &state).unwrap();
        let opts = Options {
            root: dir.join("nonexistent-repo"),
            state: dir.clone(),
            now,
            transcript_bytes: None,
            dispatch: true,
        };
        // Normal prompt within 10 minutes should return Ok(None) without opening repo!
        let input = HookInput {
            cwd: r"C:\Users\q1212\Documents\SYNK-appsscript".into(),
            session_id: "fast-s1".into(),
            transcript_path: dir.join("missing.jsonl").to_string_lossy().into_owned(),
            hook_event_name: "UserPromptSubmit".into(),
            source: String::new(),
            prompt: "이어서 해줘".into(),
        };
        assert!(run(&input, &opts).unwrap().is_none());
        // SessionStart clear should return Ok(None) without opening repo!
        let clear = HookInput {
            hook_event_name: "SessionStart".into(),
            source: "clear".into(),
            ..input
        };
        assert!(run(&clear, &opts).unwrap().is_none());
        let _ = fs::remove_dir_all(&dir);
    }
}
