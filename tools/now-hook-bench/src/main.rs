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
    time::{Instant, SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, Box<dyn Error>>;
const TRACK: &str = "docs/_ops/트랙.md";
const DECISIONS: &str = "docs/_ops/결정.md";
const PENDING: &str = "남은|나머지|얼마나 걸|일정|다음(?:에|은| 할| 단계)|뭐 하면|내가 할|유호님 차례|할 일|어디까지|진행 상황|다 끝났|언제 끝";
const WIDE: &str = "판단|도움이 되|어떻게 생각|어때|왜 그대로|반영이 안|다른 세션|전체적|요즘|지금 상태|뭐가 바뀌|바뀐 게|업그레이드";

#[derive(Default, Deserialize)]
#[serde(default)]
struct HookInput {
    cwd: String,
    session_id: String,
    transcript_path: String,
    #[serde(deserialize_with = "optional_text")]
    hook_event_name: String,
    #[serde(deserialize_with = "optional_text")]
    source: String,
    #[serde(deserialize_with = "optional_text")]
    prompt: String,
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
}
impl Options {
    fn parse() -> Result<Self> {
        let mut args = env::args_os().skip(1);
        let (mut root, mut state, mut now) = (None, None, Utc::now().timestamp_millis());
        let mut transcript_bytes = None;
        while let Some(key) = args.next() {
            let value = args.next().ok_or("missing benchmark argument")?;
            match key.to_str() {
                Some("--repo") => root = Some(PathBuf::from(value)),
                Some("--state-dir") => state = Some(PathBuf::from(value).join("rust-prototype")),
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
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, serde_json::to_vec(state)?)?;
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e.into());
    }
    Ok(())
}

fn run(input: &HookInput, options: &Options) -> Result<Option<String>> {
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
    let wide = is_prompt && Regex::new(WIDE)?.is_match(&input.prompt);
    let repeat = is_prompt && late && Regex::new(PENDING)?.is_match(&input.prompt);
    let normal = is_prompt && !repeat && !(late && wide);
    let interval = env::var("SYNK_지금상태_간격분")
        .ok()
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(10.0)
        * 60_000.0;
    if normal && millis(state.seen.as_deref()).is_some_and(|t| t as f64 > now as f64 - interval) {
        return Ok(None);
    }

    let history = History::open(&options.root)?;
    let result = evaluate(
        input, &history, &mut state, options, is_prompt, normal, repeat, wide,
    )?;
    save(&path, &state)?;
    let mut log = fs::OpenOptions::new()
        .append(true)
        .create(true)
        .open(options.state.join("벤치.jsonl"))?;
    writeln!(
        log,
        "{}",
        serde_json::json!({"까닭":result.0, "ms":start.elapsed().as_millis(), "gitCLI":history.cli_calls.get()})
    )?;
    Ok(result.1)
}

fn evaluate(
    input: &HookInput,
    history: &History,
    state: &mut State,
    options: &Options,
    is_prompt: bool,
    normal: bool,
    repeat: bool,
    wide: bool,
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
    let session = if let Some(bytes) = options.transcript_bytes {
        transcript::read_transcript_prefix(Path::new(&input.transcript_path), empty, Some(bytes))?
    } else {
        transcript::read_transcript(Path::new(&input.transcript_path), empty)?
    };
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
            paths.extend([DECISIONS.into(), TRACK.into()]);
            let changed = revisions.windows(2).any(|p| {
                Oid::from_str(&p[0])
                    .ok()
                    .zip(Oid::from_str(&p[1]).ok())
                    .is_none_or(|(a, b)| history.changed(a, b, &paths).unwrap_or(true))
            });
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
    let current_dec = history.document(Some(head), DECISIONS)?;
    let current_track = history.document(Some(head), TRACK)?;
    let base_dec = if base == Some(head) {
        &current_dec
    } else {
        &history.document(base, DECISIONS)?
    };
    let base_track = if base == Some(head) {
        &current_track
    } else {
        &history.document(base, TRACK)?
    };
    let outside_text = if outside == base {
        None
    } else {
        Some(history.document(outside, DECISIONS)?)
    };
    let docs = Documents::parse(
        &current_dec,
        &current_track,
        base_dec,
        base_track,
        outside_text.as_deref(),
    );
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
    };
    let rendered = docs.render(&request, &|needle| session.context.contains(needle));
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

fn main() -> Result<()> {
    let mut raw = String::new();
    io::stdin().read_to_string(&mut raw)?;
    let Ok(input) = serde_json::from_str::<HookInput>(&raw) else {
        return Ok(());
    };
    let options = Options::parse()?;
    if let Some(text) = run(&input, &options)? {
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
