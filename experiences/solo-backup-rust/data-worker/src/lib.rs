//! Backup scheduling and archive headers. One WebAssembly instance owns one restore stream.
//! The host supplies bounded input and performs asynchronous I/O. This module has no system imports.
mod dispatch;
use serde_json::{json, Value};
use std::{cell::RefCell, collections::BTreeMap};

const META_MAX: usize = 4 * 1024 * 1024;
const MAX_SAFE: i64 = (1 << 53) - 1;
type Fields = BTreeMap<String, String>;

#[derive(Default)]
struct Worker {
    input: Vec<u8>,
    output: Vec<u8>,
    global: Fields,
    next: Fields,
    long_name: Option<String>,
    pending: bool,
    meta: u8,
}
thread_local! { static WORKER: RefCell<Worker> = RefCell::new(Worker::default()); }

/// Exported buffers are live until the next call on this instance. The host copies the output first.
#[no_mangle]
pub extern "C" fn allocate(len: usize) -> usize {
    if len > META_MAX {
        return 0;
    }
    WORKER.with_borrow_mut(|w| {
        w.input.resize(len, 0);
        w.input.as_mut_ptr() as usize
    })
}

fn text(bytes: &[u8]) -> Result<&str, ()> {
    let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
    std::str::from_utf8(&bytes[..end]).map_err(|_| ())
}
/// Go's encoding/json writes one replacement character for *each* invalid byte in a path.
fn restic_path(mut bytes: &[u8]) -> String {
    let mut name = String::with_capacity(bytes.len());
    loop {
        match std::str::from_utf8(bytes) {
            Ok(valid) => {
                name.push_str(valid);
                return name;
            }
            Err(error) => {
                let (prefix, rest) = bytes.split_at(error.valid_up_to());
                name.push_str(std::str::from_utf8(prefix).expect("valid UTF-8 prefix"));
                let count = error.error_len().unwrap_or(rest.len());
                name.extend(std::iter::repeat_n(char::REPLACEMENT_CHARACTER, count));
                bytes = &rest[count..];
            }
        }
    }
}

fn archive_name(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
    restic_path(&bytes[..end])
}
fn number(bytes: &[u8]) -> Result<i64, ()> {
    if bytes[0] & 128 != 0 {
        let mut n: i128 = match bytes[0] {
            128 => 0,
            255 => -1,
            _ => return Err(()),
        };
        for b in &bytes[1..] {
            n = n * 256 + i128::from(*b);
        }
        return i64::try_from(n).map_err(|_| ());
    }
    let s = text(bytes)?.trim();
    if s.is_empty() {
        Ok(0)
    } else {
        i64::from_str_radix(s, 8).map_err(|_| ())
    }
}
fn pax(mut bytes: &[u8], into: &mut Fields) -> Result<(), ()> {
    while !bytes.is_empty() {
        let space = bytes.iter().position(|b| *b == b' ').ok_or(())?;
        let n: usize = std::str::from_utf8(&bytes[..space])
            .map_err(|_| ())?
            .parse()
            .map_err(|_| ())?;
        if n <= space + 2 || n > bytes.len() || bytes[n - 1] != b'\n' {
            return Err(());
        }
        let pair = &bytes[space + 1..n - 1];
        let eq = pair.iter().position(|b| *b == b'=').ok_or(())?;
        if matches!(&pair[..eq], b"path" | b"size" | b"mtime") {
            let k = std::str::from_utf8(&pair[..eq]).map_err(|_| ())?;
            let raw = &pair[eq + 1..];
            let v = if k == "path" {
                restic_path(raw)
            } else {
                std::str::from_utf8(raw).map_err(|_| ())?.to_owned()
            };
            if v.contains('\0') {
                return Err(());
            }
            into.insert(k.into(), v);
        }
        bytes = &bytes[n..];
    }
    Ok(())
}
impl Worker {
    fn header(&mut self) -> Result<Value, ()> {
        let b = &self.input;
        if b.len() != 512 || self.meta != 0 {
            return Err(());
        }
        if b.iter().all(|b| *b == 0) {
            return if self.pending {
                Err(())
            } else {
                Ok(Value::Null)
            };
        }
        let checksum = 8 * 32
            + b[..148]
                .iter()
                .chain(&b[156..])
                .map(|n| i64::from(*n))
                .sum::<i64>();
        if number(&b[148..156])? != checksum {
            return Err(());
        }
        let posix = &b[257..263] == b"ustar\0";
        if !posix && &b[257..265] != b"ustar  \0" {
            return Err(());
        }
        let flag = b[156];
        let mut size = number(&b[124..136])?;
        if !(0..=MAX_SAFE).contains(&size) {
            return Err(());
        }
        if matches!(flag, b'x' | b'g' | b'L' | b'K') {
            if size > META_MAX as i64 {
                return Err(());
            }
            self.meta = flag;
            self.pending |= flag != b'g';
            return Ok(json!({"metadata":true,"size":size}));
        }
        let basic = archive_name(&b[..100]);
        let prefix = if posix {
            archive_name(&b[345..500])
        } else {
            String::new()
        };
        let mut name = self.long_name.take().unwrap_or_else(|| {
            if prefix.is_empty() {
                basic
            } else {
                format!("{prefix}/{basic}")
            }
        });
        let field = |k| {
            self.next
                .get(k)
                .or_else(|| self.global.get(k))
                .filter(|s| !s.is_empty())
        };
        if let Some(path) = field("path") {
            name = path.clone();
        }
        if let Some(n) = field("size") {
            size = n.parse().map_err(|_| ())?;
        }
        if !(0..=MAX_SAFE).contains(&size) {
            return Err(());
        }
        let mtime = match field("mtime") {
            Some(value) => value.parse::<f64>().map_err(|_| ())?,
            None => number(&b[136..148])? as f64,
        };
        if !mtime.is_finite() || mtime.abs() > 8.64e12 {
            return Err(());
        }
        self.next.clear();
        self.pending = false;
        let kind = match flag {
            0 | b'0' if name.ends_with('/') => "directory",
            0 | b'0' => "file",
            b'5' => "directory",
            b'2' => "symlink",
            _ => "special",
        };
        Ok(json!({"type":kind,"size":size,"name":name,"mtime":mtime}))
    }
    fn metadata(&mut self) -> Result<Value, ()> {
        match self.meta {
            b'g' => pax(&self.input, &mut self.global)?,
            b'x' => pax(&self.input, &mut self.next)?,
            b'L' => self.long_name = Some(archive_name(&self.input)),
            b'K' => (), // Restore never follows archive links.
            _ => return Err(()),
        }
        self.meta = 0;
        Ok(Value::Null)
    }
}
#[no_mangle]
pub extern "C" fn decode(metadata: bool) -> usize {
    WORKER.with_borrow_mut(|w| {
        let result = if metadata { w.metadata() } else { w.header() };
        match result {
            Ok(value) => {
                w.output = value.to_string().into_bytes();
                w.output.as_ptr() as usize
            }
            Err(()) => {
                w.output.clear();
                0
            }
        }
    })
}
#[no_mangle]
pub extern "C" fn output_len() -> usize {
    WORKER.with_borrow(|w| w.output.len())
}

/// Last attempt, clock and pause are in Unix milliseconds. Only one-shot handoffs may skip the interval.
#[no_mangle]
pub extern "C" fn due_at(
    attempt: f64,
    backup: f64,
    pause: f64,
    retry: f64,
    interval: f64,
    now: f64,
) -> f64 {
    let last = if attempt != 0.0 { attempt } else { backup };
    let due = if last != 0.0 { last + interval } else { now };
    due.max(pause).max(retry)
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunInput {
    configured: bool,
    writable: bool,
    has_credential: bool,
    restoring: bool,
    moved: bool,
    hold: Option<String>,
    automatic: bool,
    force: bool,
    one_shot: bool,
    busy: bool,
    cloud_rest: Option<String>,
    clock_hold: bool,
    paused: bool,
    due_ms: f64,
    now_ms: f64,
    immediate: bool,
    retry_ms: f64,
}

fn run_decision(run: &RunInput) -> Value {
    let skip = |reason: &str| json!({"outcome":"skipped","reason":reason});
    if !run.configured {
        return skip("not-configured");
    }
    if !run.writable {
        return skip("read-only");
    }
    if !run.has_credential {
        return skip("credential");
    }
    if run.restoring {
        return skip("restore");
    }
    if run.moved {
        return skip("moved");
    }
    if let Some(reason) = &run.hold {
        return skip(reason);
    }
    if !(run.automatic || run.force || run.one_shot) {
        return skip("off");
    }
    if run.busy {
        return json!({"outcome":"busy","reason":"job"});
    }
    if !run.force {
        if let Some(reason) = &run.cloud_rest {
            return skip(reason);
        }
        if run.clock_hold {
            return skip("clock");
        }
        if run.paused {
            return skip("paused");
        }
        if run.due_ms > run.now_ms && !(run.immediate && run.retry_ms <= run.now_ms) {
            return json!({"outcome":"not-due","nextMs":run.due_ms});
        }
    }
    Value::Null
}

#[no_mangle]
pub extern "C" fn decide_run() -> usize {
    WORKER.with_borrow_mut(|memory| {
        let Ok(input) = serde_json::from_slice(&memory.input) else {
            return 0;
        };
        memory.output = run_decision(&input).to_string().into_bytes();
        memory.output.as_ptr() as usize
    })
}

fn run_plan(input: &Value) -> Result<Value, &'static str> {
    let fields = input.as_object().ok_or("RUN_INPUT")?;
    let trigger = fields
        .get("trigger")
        .and_then(Value::as_str)
        .ok_or("RUN_TRIGGER")?;
    if !matches!(
        trigger,
        "hourly" | "logon" | "wake" | "unlock" | "manual" | "request" | "test"
    ) {
        return Err("RUN_TRIGGER");
    }
    let rest = |name| match fields.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s))
            if matches!(s.as_str(), "battery" | "saver" | "metered" | "network") =>
        {
            Ok(Some(s.as_str()))
        }
        _ => Err("RUN_SKIP"),
    };
    let skip = rest("skipCloud")?;
    let normal = trigger != "test";
    Ok(
        json!({"trigger":trigger, "skipCloud":skip, "rest":rest("rest")?.or(skip),
        "force":trigger=="manual", "refreshAccount":normal, "makeDailyKit":normal,
        "handleRequests":normal || fields.get("requests").and_then(Value::as_bool)==Some(true)}),
    )
}

#[no_mangle]
pub extern "C" fn plan_run() -> usize {
    WORKER.with_borrow_mut(|memory| {
        let plan = serde_json::from_slice(&memory.input)
            .map_err(|_| "RUN_INPUT")
            .and_then(|v| run_plan(&v));
        let reply = plan.unwrap_or_else(|code| json!({"error":code}));
        memory.output = reply.to_string().into_bytes();
        memory.output.as_ptr() as usize
    })
}
