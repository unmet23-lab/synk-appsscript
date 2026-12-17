//! WorkBackupRun.exe — one scheduled run, then exit (STAGE1_DESIGN.md 4.2).
//! Task Scheduler starts it as the signed-in user at normal privilege with
//! `--run hourly|logon|wake|unlock`; 「지금 백업」 uses `--run manual`. It holds the
//! state lock for the run, asks the worker for a single `$run`, writes one line
//! to runs.jsonl and ends. Nothing stays resident between runs, and it never
//! shows a window or wakes the window app.
//!
//! Exit codes: 0 run recorded (including skipped, not due, busy, partial),
//! 2 a profile's backup failed, 1 the run itself failed, 64 bad arguments,
//! 70 no usable state folder (nothing can be recorded).
//!
//! The installer also runs it, elevated, for the machine setup (4.2 「컴퓨터 전체 설치」):
//! `--install` makes the run-task folder, `--uninstall` removes every user's run tasks of this
//! installation (both: one JSON line out; exit 0 done, 1 failed, 77 not elevated), `--open-app`
//! opens the window app as the person at the desktop at the end of an install. While the
//! installer's marker is in this folder, a run ends at once with exit 0 (`platform::installing`).
//!
//! The helper (4.2 「도우미」, `helper.rs`): `--register-helper` (the installer, elevated) makes the helper task for the
//! account that approved the install — one JSON line out; exit 0 done (also when that account gets no helper), 1
//! failed, 77 not elevated. `--vss-helper` is that task's fixed action. `--uninstall` also takes every user's helper
//! task, shadow copies, links and folders away. A run whose partial snapshot left out files another program held asks
//! the helper for shadow copy links and has the worker fill them (`$fill`) before it ends.
//!
//! 「새 PC로 옮겨 오기」의 다시 깔기 (4.6b, `reinstall.rs`): the window app starts `--reinstall <number> <id>…` elevated
//! (one administrator approval) for the table's machine-wide programs; its exit code is `reinstall::elevated_main`'s.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// The binary root looks beside itself for modules; the helper lives in its own folder (`src/bin/run/`).
// Outside src/bin: the Tauri bundler takes every file and folder there for a program of its own (11-16 CI).
#[path = "../run_helper.rs"] mod helper;
// 공간 비우기 1판의 훑기 (4.15) — 회차 실행기만 쓴다.
#[path = "../space.rs"] mod space;
#[path = "../space_free.rs"] mod space_free;
// AI 도구의 MCP 보기 도구 (4.16): `--mcp`.
#[path = "../mcp.rs"] mod mcp;
use backup_native::{bundle, notify, platform, power, runlog, schedule, secret, update, worker::Worker};
use serde_json::{json, Map, Value};
use std::{fs::{self, File}, path::{Path, PathBuf}, sync::{Arc, Mutex}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};

/// `request`: the request task SYNK 솔리오 starts after it leaves a request file (4.13 「읽는 때」).
const TRIGGERS: [&str; 7] = ["hourly", "logon", "wake", "unlock", "manual", "request", "test"];
/// Per-profile fields copied into runs.jsonl. Everything else the worker sends
/// back stays out, so no file name, path or secret reaches the record.
const FIELDS: [&str; 19] = ["outcome", "reason", "exitCode", "newSnapshot", "files", "bytes", "filesNew", "filesChanged", "filesUnmodified", "dataAdded", "durationMs", "nextAt", "unlock", "lastBackupMs", "automatic", "unreadable", "missing", "odd", "mass"];
/// The run's overall result is its most notable profile result.
const ORDER: [&str; 7] = ["failed", "partial", "fill", "busy", "complete", "not-due", "skipped"];

#[derive(Debug, PartialEq, Eq)]
struct Args { trigger: &'static str, test: bool, first_backup: bool }

fn parse(argv: &[String]) -> Result<Args, String> {
    let (mut trigger, mut test, mut first_backup, mut i) = (None, false, false, 0);
    while i < argv.len() {
        match argv[i].as_str() {
            "--run" if trigger.is_none() => {
                let value = argv.get(i + 1).ok_or("INVALID_ARGUMENT")?;
                trigger = Some(*TRIGGERS.iter().find(|t| **t == value.as_str()).ok_or("INVALID_ARGUMENT")?); i += 2;
            }
            // A release build has no test mode (STAGE1_DESIGN.md 4.2 「알림」).
            "--test-mode" if !test && cfg!(debug_assertions) => { test = true; i += 1; }
            "--first-backup" if !first_backup => { first_backup = true; i += 1; }
            _ => return Err("INVALID_ARGUMENT".into()),
        }
    }
    let trigger = trigger.ok_or("INVALID_ARGUMENT")?;
    if trigger == "test" && !test { return Err("TEST_MODE_REQUIRED".into()); }
    if first_backup && trigger != "request" { return Err("INVALID_ARGUMENT".into()); }
    Ok(Args { trigger, test, first_backup })
}

/// `--install` / `--uninstall`: the installer's machine setup, with its administrator token only.
/// Needs no state folder, lock or resources (an uninstall works on a damaged install too).
fn machine(mode: &str) -> i32 {
    if mode == "--open-app" {
        let app = std::env::current_exe().map(|exe| exe.with_file_name("WorkBackup.exe"));
        return match app.map_err(|_| "EXECUTABLE".to_string()).and_then(|app| platform::open_as_shell_user(&app)) {
            Ok(()) => 0,
            Err(error) => { println!("{}", json!({ "ok": false, "error": error })); 1 }
        };
    }
    if !platform::elevated() { println!("{}", json!({ "ok": false, "error": "NOT_ELEVATED" })); return 77; }
    if mode == "--register-helper" {
        let (code, value) = match std::env::current_exe() { Ok(exe) => helper::register(&exe), Err(_) => (1, json!({ "ok": false, "error": "EXECUTABLE" })) };
        println!("{value}");
        return code;
    }
    let result = if mode == "--install" {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(install) = exe.parent() { bundle::prior_modules::clean(install); }
        }
        schedule::prepare_folder().map(|security| (true, json!({ "ok": true, "folder": schedule::FOLDER, "security": security })))
    } else {
        // What could not be removed is counted and the rest still goes; the uninstaller logs a failure. The helper's
        // shadow copies go first, while its tasks are still there to stop.
        let helpers = helper::remove_all();
        let helpers_ok = helpers["failed"].as_u64() == Some(0);
        std::env::current_exe().map_err(|_| "EXECUTABLE".to_string()).and_then(|exe| schedule::remove_installation(&exe))
            .map(|removal| { let ok = removal.failed == 0 && helpers_ok; (ok, json!({ "ok": ok, "removal": removal, "helper": helpers })) })
    };
    match result {
        Ok((ok, value)) => { println!("{value}"); if ok { 0 } else { 1 } }
        Err(error) => { println!("{}", json!({ "ok": false, "error": error })); 1 }
    }
}

fn epoch_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

/// UTC ISO-8601 with milliseconds (civil-from-days, H. Hinnant).
fn iso(ms: u64) -> String {
    let (secs, rem_ms) = (ms / 1000, ms % 1000);
    let (z, rem) = ((secs / 86400) as i64 + 719_468, secs % 86400);
    let era = z.div_euclid(146_097); let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1; let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{rem_ms:03}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

fn below_normal() {
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, SetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS};
    // Node and restic inherit the class (CreateProcess keeps BELOW_NORMAL for children).
    unsafe { SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS); }
}

fn resources() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|_| "EXECUTABLE")?;
    let beside = exe.parent().ok_or("EXECUTABLE")?.join("resources");
    Ok(if cfg!(debug_assertions) { std::env::var_os("SWB_RESOURCES").map(PathBuf::from).unwrap_or(beside) } else { beside })
}

/// The worker's host calls in run mode: the DPAPI secret store, and for the daily 옮겨 오기 꾸러미 (4.6) where this PC's
/// folders are and the programs winget knows — reading only. Nothing here installs (`reinstall.user` · `.elevate` are
/// the window app's).
fn host(root: &Path, test: bool, method: &str, args: Value) -> Result<Value, String> {
    let list = args.as_array().cloned().unwrap_or_default();
    let first = || list.first().and_then(Value::as_str).ok_or_else(|| "HOST_REQUEST".to_string());
    match method {
        "secret.encrypt" => Ok(json!(secret::encrypt(first()?)?)),
        "secret.decrypt" => { let value = secret::decrypt(first()?)?; Ok(json!(value.as_str())) }
        "files.walkOdd" => backup_native::files::host(method, &list).unwrap_or_else(|| Err("HOST_METHOD".into())),
        "folders.snapshot" => backup_native::folders::host(method, &list).unwrap_or_else(|| Err("HOST_METHOD".into())),
        "reinstall.installed" => backup_native::reinstall::host(method, &list).unwrap_or_else(|| Err("HOST_METHOD".into())),
        // Whether this account's run tasks are all there, for SYNK 솔리오's status file (4.13): read only.
        "startup.read" => {
            let exe = std::env::current_exe().map_err(|_| "EXECUTABLE")?;
            let sid = schedule::current_sid()?;
            Ok(json!(schedule::registered(&exe, &schedule::account_label(&sid), &sid)?))
        }
        // 공간 비우기 2판 (SPACE_DESIGN.md 12장): 원클릭 누름의 비우기 · 미리 보기와 끊긴 지우기 잇기. 엔진 잠금을 쥔 회차의 워커만 부른다.
        // 백업 폴더 목록은 확인에만 쓰고 어디에도 적지 않는다. 답은 수뿐이다.
        "space.free" | "space.resume" => {
            let input = list.first().cloned().unwrap_or(Value::Null);
            let folders: Vec<String> = input["folders"].as_array().into_iter().flatten().filter_map(|f| f.as_str().map(str::to_string)).take(1000).collect();
            let (places, _) = space_places(test).ok_or("SPACE_FREE_PLACES")?;
            if method == "space.resume" { return space_free::resume(root, &places, &folders); }
            let report = input["report"].as_str().filter(|r| (8..=64).contains(&r.len())).ok_or("HOST_REQUEST")?.to_string();
            let items: Vec<u32> = input["items"].as_array().into_iter().flatten().filter_map(|n| n.as_u64().filter(|n| (1..=1000).contains(n)).map(|n| n as u32)).take(100).collect();
            // 미리 보기가 기본이다: 「지우기」는 워커가 동의를 확인하고 false를 줄 때만.
            let preview = input["preview"].as_bool() != Some(false);
            space_free::free(root, &places, &space_free::Ask { report, items, folders, preview })
        }
        _ => Err("HOST_METHOD".into()),
    }
}

fn short(value: &Value) -> Value { value.as_str().map(|s| Value::from(s.chars().take(40).collect::<String>())).unwrap_or(Value::Null) }
fn profile_name(name: &str) -> bool { !name.is_empty() && name.len() <= 16 && name.bytes().all(|b| b.is_ascii_alphanumeric()) }

/// progress.json for the window: job kind, stage and percent per profile only.
fn progress(value: &Value) -> Value {
    let mut profiles = Map::new();
    if let Some(all) = value["profiles"].as_object() {
        for (name, job) in all.iter().filter(|(name, _)| profile_name(name)) {
            profiles.insert(name.clone(), if job.is_object() { json!({"kind": short(&job["kind"]), "stage": short(&job["stage"]), "percent": job["percent"].as_f64()}) } else { Value::Null });
        }
    }
    json!({"pid": std::process::id(), "at": iso(epoch_ms()), "profiles": profiles})
}

fn record_profiles(result: &Value, started: u64, line: &mut Value) -> &'static str {
    let mut profiles = Map::new(); let mut first_restic: Option<u64> = None;
    if let Some(all) = result["profiles"].as_object() {
        for (name, entry) in all.iter().filter(|(name, _)| profile_name(name)) {
            let mut kept = Map::new();
            for field in FIELDS { let v = &entry[field]; if !v.is_null() { kept.insert(field.into(), if v.is_string() { short(v) } else { v.clone() }); } }
            if let Some(unlock) = kept.get_mut("unlock") { *unlock = json!({"ran": unlock["ran"].as_bool(), "ok": unlock["ok"].as_bool(), "exitCode": unlock["exitCode"].as_i64()}); }
            if let Some(at) = entry["resticStartedAt"].as_u64() { first_restic = Some(first_restic.map_or(at, |f| f.min(at))); }
            profiles.insert(name.clone(), Value::Object(kept));
        }
    }
    if let Some(at) = first_restic { line["resticStartMs"] = json!(at.saturating_sub(started)); }
    if let Some(kb) = result["worker"]["maxRssKb"].as_u64() { line["workerPeakWorkingSetBytes"] = json!(kb * 1024); }
    let overall = ORDER.iter().copied().find(|o| profiles.values().any(|p| p["outcome"] == *o)).unwrap_or("skipped");
    line["profiles"] = Value::Object(profiles);
    overall
}

/// What the run did with SYNK 솔리오's requests (4.13): at most 20, each its kind, result and reason words — never a name,
/// a path or a hint.
fn record_requests(value: &Value, line: &mut Value) {
    let word = |v: &Value| v.as_str().filter(|s| !s.is_empty() && s.len() <= 24 && s.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')).map(String::from);
    let list: Vec<Value> = value["requests"].as_array().into_iter().flatten().take(20).filter_map(|r| {
        let mut kept = Map::new();
        kept.insert("kind".into(), json!(word(&r["kind"])?));
        kept.insert("result".into(), json!(word(&r["result"])?));
        if let Some(reason) = word(&r["reason"]) { kept.insert("reason".into(), json!(reason)); }
        Some(Value::Object(kept))
    }).collect();
    if !list.is_empty() { line["requests"] = json!(list); }
}

/// Per-profile fill fields copied into runs.jsonl (4.2 채움 판): counts and reasons, no path.
const FILL_FIELDS: [&str; 9] = ["outcome", "reason", "exitCode", "asked", "failed", "left", "cut", "durationMs", "dataAdded"];
fn record_fills(result: &Value, line: &mut Value) {
    let Some(all) = result["profiles"].as_object() else { return };
    for (name, entry) in all.iter().filter(|(name, _)| profile_name(name)) {
        if !line["profiles"][name].is_object() { continue; }
        let mut kept = Map::new();
        for field in FILL_FIELDS { let v = &entry[field]; if !v.is_null() { kept.insert(field.into(), if v.is_string() { short(v) } else { v.clone() }); } }
        line["profiles"][name]["fill"] = Value::Object(kept);
    }
}

/// What this run can judge of 2.2 from its profile records, for the profiles that back up on their own
/// (`automatic`): the first backup — one of them has a backup — and 「사흘 넘게」. Off, read-only and paused
/// are the person's choice and are not judged; a profile that never backed up has no age to judge. The first
/// backup is judged from the state, not from this run's new snapshot, so a notice that could not be shown is
/// tried again by the next run (GPT workbackup-notify GB2) and a backup made by hand with automatic off is not
/// told as 「이제 매시간 저절로 지킵니다」.
fn problems(profiles: &Value, now: u64) -> (Vec<notify::Notice>, Vec<&'static str>) {
    let (mut found, mut judged) = (Vec::new(), Vec::new());
    let all: Vec<&Value> = profiles.as_object().map(|p| p.values().collect()).unwrap_or_default();
    let chosen = |p: &Value| p["outcome"] == "skipped" && ["read-only", "paused"].contains(&p["reason"].as_str().unwrap_or(""));
    // A profile the person set aside (off · paused · read-only) may be the one a notice was about: while there is one,
    // the problem is not judged resolved and its record stays (끝판 b B4).
    let set_aside = all.iter().any(|p| p["outcome"] == "skipped" && ["off", "read-only", "paused"].contains(&p["reason"].as_str().unwrap_or("")));
    // 「한꺼번에 지워짐」 (4.4): every profile's result says whether its clean-up holds (the engine adds it to any result,
    // a skipped or manual one too), so it is told and judged from all of them, not only the watched ones (GPT GA10).
    let mass = all.iter().any(|p| p["mass"] == 1);
    let any = !all.is_empty();
    let watched: Vec<&Value> = all.into_iter().filter(|p| p["automatic"] == true && !chosen(p)).collect();
    if watched.iter().any(|p| p["lastBackupMs"].is_u64()) { found.push(notify::first_backup()); }
    // 「몇 파일만 못 지킴」: a partial snapshot this run kept (its count is there only when its list was saved). A run
    // that backed up every profile it watches completely has it resolved.
    // A fill that read every file the partial snapshot could not leaves nothing to tell (4.2 채움 판).
    let filled = |p: &Value| p["fill"]["outcome"] == "fill" && p["fill"]["left"] == 0 && p["fill"]["cut"] != true;
    if watched.iter().any(|p| p["outcome"] == "partial" && p["unreadable"].is_u64() && !filled(p)) { found.push(notify::partial()); }
    // 「폴더를 찾을 수 없음」: a folder this run did not find, whether the others were backed up or none was there.
    if watched.iter().any(|p| p["missing"].as_u64().is_some_and(|n| n > 0)) { found.push(notify::missing()); }
    // 「이름 때문에 못 담음」 (4.2 「이 백업에 담지 못하는 이름」): a backup this run made that could not hold a name ending in a
    // dot or a space. Resolved as the partial one is: a run that backed up every watched profile without one.
    if watched.iter().any(|p| p["odd"].as_u64().is_some_and(|n| n > 0)) { found.push(notify::odd()); }
    if mass { found.push(notify::mass()); }
    let backed_up = |p: &Value| p["outcome"] == "complete" || (p["outcome"] == "partial" && p["unreadable"].is_u64());
    if !watched.is_empty() && !set_aside && watched.iter().all(|p| backed_up(p)) {
        judged.push("partial"); judged.push("missing"); judged.push("odd");
    }
    if any && !mass { judged.push("mass"); }
    if !watched.is_empty() {
        if !set_aside { judged.push("stale"); }
        // Late: three days past the last backup, or stopped for the clock with the clock behind that backup — such a
        // clock cannot count the three days (끝판 b A2).
        let late: Vec<&Value> = watched.iter().copied().filter(|p| p["lastBackupMs"].as_u64().is_some_and(|at|
            now.saturating_sub(at) > notify::STALE_MS || (now < at && p["reason"] == "clock"))).collect();
        let waiting = |p: &Value| match (p["outcome"].as_str(), p["reason"].as_str()) {
            (Some("skipped"), Some("metered")) => Some("metered"),
            (Some("skipped"), Some("network")) => Some("network"),
            (Some("skipped"), Some("battery" | "saver")) => Some("battery"),
            (Some("skipped"), Some("clock")) => Some("clock"),
            _ => None,
        };
        if !late.is_empty() {
            // One late profile with no known wait (a failure) makes it 「확인하기」: a wait never hides a failure (끝판 b A3).
            let causes: Vec<Option<&str>> = late.iter().map(|p| waiting(p)).collect();
            let cause = if causes.contains(&None) { "" } else { ["clock", "metered", "network", "battery"].into_iter().find(|c| causes.contains(&Some(*c))).unwrap_or("") };
            found.push(notify::stale(cause));
        }
    }
    (found, judged)
}

/// Where the day's space scan walks (4.15): this PC's fixed drives — or, for a test run of a debug build, only the folders
/// given in SWB_SPACE_ROOTS (never this PC's drives), with SWB_SPACE_TEMP as its temp folder and SWB_SPACE_BUDGET_MS.
fn space_places(test: bool) -> Option<(space::Places, Duration)> {
    if !test { return Some((space::Places::from_env(schedule::current_sid().ok()), space::BUDGET)); }
    // 단위 시험은 자기 스레드의 자리만 쓴다: 프로세스 전역 환경 변수를 다른 시험과 나눠 쓰지 않는다(카본 끝판 A4).
    #[cfg(test)]
    if let Some(p) = tests::PLACES.with(|c| c.borrow().clone()) { return Some((p, space::BUDGET)); }
    if !cfg!(debug_assertions) { return None; }
    let roots = std::env::var("SWB_SPACE_ROOTS").ok()?;
    let mut places = space::Places::from_env(None);
    places.roots = roots.split(';').filter(|r| !r.is_empty()).map(PathBuf::from).collect();
    places.temp = std::env::var_os("SWB_SPACE_TEMP").map(PathBuf::from);
    (places.local, places.profile) = (None, None);
    places.cloud_drives.clear();
    let budget = std::env::var("SWB_SPACE_BUDGET_MS").ok().and_then(|v| v.parse().ok()).map(Duration::from_millis).unwrap_or(space::BUDGET);
    Some((places, budget))
}
/// Whether this PC has started protection: a run whose every profile is 「not set up」 does not scan (4.15). A run with no
/// profile record (busy, failed before the worker) is of a PC that has run tasks, so it does.
fn space_wanted(line: &Value) -> bool {
    line["profiles"].as_object().is_none_or(|p| p.is_empty() || !p.values().all(|r| r["outcome"] == "skipped" && r["reason"] == "not-configured"))
}

/// Runs with the state lock held. The worker owns the lock from its start; the
/// caller keeps the worker alive until runs.jsonl is written.
fn execute(args: &Args, root: &Path, lock: File, clock: Instant, started: u64, line: &mut Value, keep: &mut Option<Arc<Worker>>, writing: Arc<Mutex<bool>>) -> Result<i32, String> {
    if root.join("migration-incomplete").exists() { return Err("MIGRATION_INCOMPLETE".into()); }
    let resources = resources()?;
    let checked = Instant::now();
    bundle::verify(&resources, bundle::RUN_SKIP)?;
    line["verifyMs"] = json!(checked.elapsed().as_millis() as u64);
    let conditions = power::read_in(root);
    // 「지금 백업」 is never rested (4.2 step 3). A request's 「지금 백업」 is, so the worker also gets the rest itself (4.13).
    let rest = power::skip_reason(&conditions);
    let skip = if args.trigger == "manual" { None } else { rest };
    line["power"] = serde_json::to_value(&conditions).unwrap_or(Value::Null);
    line["skipCloud"] = json!(skip);
    let failure: Arc<Mutex<Option<String>>> = Arc::default();
    let (progress_root, failed) = (root.to_path_buf(), failure.clone());
    let host_root = root.to_path_buf();
    let test = args.test;
    let worker = Worker::start(&resources, root, lock, args.test, true, Arc::new(move |method: &str, value: Value| host(&host_root, test, method, value)),
        // Progress is written only while the gate is open; run() closes it before removing the file (review C2).
        Arc::new(move |value| { let open = writing.lock().unwrap(); if *open { let _ = runlog::progress(&progress_root, &progress(&value)); } }),
        Arc::new(move |code| { *failed.lock().unwrap() = Some(code.to_owned()); }))?;
    *keep = Some(worker.clone());
    let runtime = tokio::runtime::Builder::new_current_thread().enable_time().build().map_err(|_| "RUNTIME")?;
    let result = runtime.block_on(async {
        worker.call("$boot", json!([]), BOOT_WAIT_MS).await?;
        let ready = clock.elapsed().as_millis() as u64;
        let value = worker.call("$run", json!([{"trigger": args.trigger, "skipCloud": skip, "rest": rest}]), 0).await?;
        // 4.2 step 9: a partial snapshot left out files another program held. The helper's shadow copy links let the
        // worker read them again into a fill; with none (a test run, an account without a helper, a refused volume)
        // the fill still counts as tried, so the next one waits its 4 hours. A failed fill is not a failed run: the
        // backup is already saved.
        let volumes = helper::fill_volumes(&value);
        let mut fill = None;
        if !volumes.is_empty() {
            let asked = if args.test { helper::Asked::without("test") } else { helper::ask(root, &volumes) };
            let filled = worker.call("$fill", json!([{"links": asked.links_json()}]), 0).await;
            helper::finish(root);
            fill = Some((volumes, asked, filled));
        }
        let _ = worker.stop().await;
        Ok::<_, String>((ready, value, fill))
    });
    // A failed call leaves no worker running behind the record (review C2).
    if result.is_err() { worker.terminate(); }
    if let Some(usage) = worker.usage() { line["job"] = json!(usage); }
    let (ready, value, fill) = result.map_err(|code| failure.lock().unwrap().clone().unwrap_or(code))?;
    line["workerReadyMs"] = json!(ready);
    let overall = record_profiles(&value, started, line);
    record_requests(&value, line);
    if let Some((volumes, asked, filled)) = fill {
        line["helper"] = asked.record(&volumes);
        match filled { Ok(result) => record_fills(&result, line), Err(code) => line["fillError"] = json!(code) }
    }
    line["outcome"] = json!(overall);
    Ok(if overall == "failed" { 2 } else { 0 })
}

fn run() -> i32 {
    let (clock, started) = (Instant::now(), epoch_ms());
    let argv: Vec<String> = std::env::args().skip(1).collect();
    // The elevated reinstall the window app asked for: everything after the flag is reinstall's (a number, then ids).
    if argv.first().map(String::as_str) == Some("--reinstall") { return backup_native::reinstall::elevated_main(&argv[1..]); }
    if let [mode] = argv.as_slice() {
        if ["--install", "--uninstall", "--open-app", "--register-helper"].contains(&mode.as_str()) { return machine(mode); }
        // The helper task's action; nothing while an install or uninstall replaces this folder's files.
        if mode == schedule::HELPER_ARG {
            if std::env::current_exe().ok().and_then(|exe| exe.parent().map(platform::installing)).unwrap_or(false) { return 0; }
            return helper::serve();
        }
    }
    // AI 도구의 MCP 보기 도구 (4.16): 표준 입출력 서버. 엔진 잠금을 쥐지 않고, 우선순위는 보통 아래다. 시험 판만 --test-mode를 받는다.
    let mcp_test = cfg!(debug_assertions) && matches!(argv.as_slice(), [a, b] if a == "--mcp" && b == "--test-mode");
    if mcp_test || matches!(argv.as_slice(), [a] if a == "--mcp") {
        below_normal();
        return match resources() { Ok(resources) => mcp::serve(mcp_test, resources), Err(_) => 70 };
    }
    let Ok(args) = parse(&argv) else { return 64 };
    // An install or uninstall is replacing this folder's files: end before holding any of them (review GA3).
    let Ok(exe) = std::env::current_exe() else { return 70 };
    let Some(install_dir) = exe.parent() else { return 70 };
    if !args.first_backup && platform::installing(install_dir) { return 0; }
    if args.trigger != "manual" { below_normal(); }
    let (root, lock) = match platform::open_state(args.test, args.first_backup, install_dir) {
        Ok(state) => state,
        Err(code) if code == "INSTALLING" => {
            return if backup_native::host::resume_after_install(&exe.with_file_name("WorkBackupRun.exe"), args.test).is_ok() { 0 } else { 70 };
        }
        Err(_) => return 70,
    };
    let mut line = json!({"v": 1, "trigger": args.trigger, "start": iso(started)});
    // The notices' name, SYNK 솔리오's (SOLIO_ONE_CLIENT.md 2.7 나): written whenever it is not already there, so the notices
    // keep it without the Start menu shortcut that carried their identity (3.4). A test run leaves this account's keys alone.
    if !args.test { if let Err(code) = notify::register_name() { line["notifyName"] = json!(code); } }
    let mut worker = None;
    // A second handle to the same lock file keeps the lock until the record is written, also when
    // execute() fails before or while starting the worker (review C1).
    let mut guard = lock.as_ref().and_then(|f| f.try_clone().ok());
    let writing = Arc::new(Mutex::new(true));
    let code = match lock {
        // Another process holds the engine lock: a live run (its progress file) or the
        // window's own operation. Record and end (4.2 step 1).
        None => { line["outcome"] = json!("busy"); line["reason"] = json!(if runlog::live(&root).is_null() { "ui" } else { "run" }); 0 }
        Some(lock) => {
            let code = execute(&args, &root, lock, clock, started, &mut line, &mut worker, writing.clone())
                .unwrap_or_else(|error| { line["outcome"] = json!("failed"); line["error"] = json!(error); 1 });
            let mut open = writing.lock().unwrap();
            *open = false;
            let _ = fs::remove_file(root.join("progress.json"));
            drop(open);
            code
        }
    };
    // A test run keeps the ledger as a real one would, without showing anything. Today is read once the ledger's lock is
    // held and again for each mark: a run that waited past midnight does not show a notice twice (설치 세션이 넘긴 P2).
    if line["profiles"].is_object() {
        let (found, judged) = problems(&line["profiles"], epoch_ms());
        let records = notify::deliver_now(&root, &found, &judged, || schedule::local_now().chars().take(10).collect(), |n| if args.test { Ok(()) } else { notify::show(n) });
        if !records.is_empty() { line["notify"] = json!(records); }
    }
    line["end"] = json!(iso(epoch_ms()));
    line["ms"] = json!(clock.elapsed().as_millis() as u64);
    line["exit"] = json!(code);
    // 공간 비우기 1판 (4.15): the day's first run other than a request (scans_space) scans once, after the run — whether it
    // backed up, rested, failed or was busy — with the engine lock already let go (the scan only reads). Its own time is
    // in `space`, not in `ms`; whatever happens to it, this run's result above stays.
    let today: String = schedule::local_now().chars().take(10).collect();
    if let Some((places, budget)) = space_places(args.test).filter(|_| scans_space(args.trigger) && space_wanted(&line) && space::due(&root, &today)) {
        drop(worker.take());
        drop(guard.take());
        line["space"] = space::daily(&root, &places, &today, budget, epoch_ms());
    }
    // The update notice (4.10, SOLIO_ONE_CLIENT.md 3.2): every run judges from the last check's record (update.json) against
    // the installed window app's own version, before its record is written, and tells only a version announced for 14
    // days (UPDATE_LATE_MS) — SYNK 솔리오's 「할 일」 shows it before that; what it judged goes into the record (versions and
    // the time only). A test run neither tells nor checks.
    let window_app = if args.test { None } else { std::env::current_exe().ok().map(|exe| exe.with_file_name(WINDOW_APP)) };
    let installed = window_app.as_deref().and_then(update::installed_version);
    if window_app.is_some() {
        let record = update::read(&root);
        let (found, judged) = update_problems(&record, installed.as_deref(), update::can_approve(), epoch_ms());
        // Only a plain version number from the record goes into the run's record (GPT -b GA2).
        let available = record["available"].as_str().and_then(update::version_text);
        line["updateNotice"] = json!({"installed": installed, "available": available, "since": record["availableSince"].as_u64(), "notice": found.first().map(|n| n.problem)});
        // Whether the check an earlier run started ran at all (4.10): one that could not start or ran past the wait leaves
        // update.json as it was, so it is told here.
        if let Some(seen) = update::read_run_check(&root) { line["updateCheck"] = seen; }
        if !judged.is_empty() {
            // Today as of telling, once the ledger is held — not as of the run's start (GPT GA3 · -b GA6).
            let records = notify::deliver_now(&root, &found, &judged, || schedule::local_now().chars().take(10).collect(), notify::show);
            if !records.is_empty() {
                match line["notify"].as_array_mut() { Some(all) => all.extend(records), None => line["notify"] = json!(records) }
            }
        }
    }
    let _ = runlog::append(&root, &line);
    // When it is due (20 hours after a check that reached the feed, 3 after one that did not or while a later version is
    // announced, at once after the window app changed version) the window app checks the feed — `--update-check-due`, which takes the check lock itself, looks at
    // the due time again under it and is update.json's one writer; the next run tells from it. After this run's record is
    // written, so an update that ends this process meanwhile loses nothing (GPT GA4), and with the engine lock let go. This run waits for it: what started it (Task Scheduler, a test) sees it end with the run.
    if let Some(app) = window_app.filter(|_| checks_update(args.trigger)) {
        if update::due_for(&update::read(&root), epoch_ms(), installed.as_deref()) {
            drop(worker.take());
            drop(guard.take());
            // When this run started the check: the record says which check it tells of (GPT run-check-main GA1).
            let at = epoch_ms();
            let result = run_check_text(check_update(&app));
            let _ = update::write_run_check(&root, at, &result);
        }
    }
    drop(worker); // the state lock goes with the worker and the guard, after the record is written
    drop(guard);
    code
}

/// The window app beside this executable, which checks the update feed (4.10).
const WINDOW_APP: &str = "WorkBackup.exe";
/// The request task, which SYNK 솔리오 wakes on demand, does not wait for the feed: while it runs, Task Scheduler ignores a
/// second wake (IgnoreNew), so a request left meanwhile would wait for the next run (GPT full GA1). The hourly run checks.
fn checks_update(trigger: &str) -> bool { trigger != "request" }
/// Nor does it scan for 공간 비우기 (4.15), for the same reason: the day's scan waits for the next run of another kind
/// (설치 세션이 bb36db543과 함께 넘김).
fn scans_space(trigger: &str) -> bool { trigger != "request" }
/// How long a run waits for its worker to open the profiles. The run is below normal priority on purpose, so on a busy PC the
/// worker may get the processor only now and then: 120 seconds ended 17 of this PC's 61 failed runs (12-17) with
/// REQUEST_TIMEOUT before any backup began. Nobody waits on a scheduled run (engine.cjs PATIENT_MS).
const BOOT_WAIT_MS: u64 = 15 * 60_000;
/// How long a run waits for the window app's check: its own feed timeout is a minute.
const UPDATE_CHECK_WAIT: Duration = Duration::from_secs(120);

/// Starts the window app's `--update-check-due` and waits for it, ended if it takes longer than UPDATE_CHECK_WAIT. What it
/// found, or its error code, is in update.json — written by the check alone; it counts its try before it asks the feed,
/// so one ended here still waits its 3 hours. One that could not be started is tried again by the next run.
fn check_update(app: &Path) -> Result<i32, &'static str> {
    use std::process::{Command, Stdio};
    let started = Instant::now();
    let mut child = Command::new(app).arg("--update-check-due").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_| "CHECK_START")?;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status.code().unwrap_or(-1)),
            Ok(None) if started.elapsed() < UPDATE_CHECK_WAIT => std::thread::sleep(Duration::from_millis(250)),
            _ => { let _ = child.kill(); let _ = child.wait(); return Err("CHECK_TIMEOUT"); }
        }
    }
}

/// What a run writes of the check it started: the window app's exit code, or why it did not finish.
fn run_check_text(result: Result<i32, &'static str>) -> String {
    match result { Ok(code) => format!("exit {code}"), Err(why) => why.into() }
}

/// How long a newer version waits in SYNK 솔리오's 「할 일」 before the run tells it too (SOLIO_ONE_CLIENT.md 3.2): so a PC
/// where SYNK 솔리오 is never opened does not keep a fix waiting for good.
const UPDATE_LATE_MS: u64 = 14 * 86_400_000;
/// The update notice (2.2 · 4.10 · SOLIO_ONE_CLIENT.md 3.2) from the last check's record and the installed window app's
/// version: a later version announced more than 14 days ago (`availableSince`) is told — to an account that cannot
/// approve the administrator prompt as the weekly 「관리자에게 부탁」 one. Before then, nothing is told and both are judged,
/// so a notice an earlier version showed daily is not left marked; a time past now (a clock set back) is not late. A check
/// that found nothing later resolves both. No record, a failed check or an unknown installed version judges nothing, so
/// an earlier notice's record stays.
fn update_problems(record: &Value, installed: Option<&str>, approve: bool, now: u64) -> (Vec<notify::Notice>, Vec<&'static str>) {
    let Some(installed) = installed else { return (vec![], vec![]) };
    match record["available"].as_str() {
        // A failed try keeps the version the last check found, so it is still told (11-20 설계 검토).
        Some(available) if update::newer(available, installed) => {
            let late = record["availableSince"].as_u64().is_some_and(|since| since <= now && now - since > UPDATE_LATE_MS);
            (if late { vec![if approve { notify::update_ready() } else { notify::update_ask_admin() }] } else { vec![] }, vec!["update", "update-admin"])
        }
        _ if record["checkedAt"].is_u64() && record["error"].is_null() => (vec![], vec!["update", "update-admin"]),
        _ => (vec![], vec![]),
    }
}

fn main() { std::process::exit(run()); }

#[cfg(test)] mod tests {
    use super::*;
    fn args(list: &[&str]) -> Vec<String> { list.iter().map(|s| s.to_string()).collect() }
    #[test] fn arguments() {
        assert_eq!(parse(&args(&["--run", "hourly"])), Ok(Args { trigger: "hourly", test: false, first_backup: false }));
        assert_eq!(parse(&args(&["--test-mode", "--run", "test"])), Ok(Args { trigger: "test", test: true, first_backup: false }));
        assert_eq!(parse(&args(&["--run","request","--first-backup"])), Ok(Args { trigger: "request", test: false, first_backup: true }));
        assert!(parse(&args(&["--run","hourly","--first-backup"])).is_err());
        assert!(parse(&args(&["--run","request","--first-backup","--first-backup"])).is_err());
        assert_eq!(parse(&args(&["--run", "test"])), Err("TEST_MODE_REQUIRED".into()));
        for bad in [&["--run"][..], &["--run", "daily"], &["--run", "hourly", "--run", "wake"], &["hourly"], &[], &["--run", "manual", "--background"],
                    &["--install"], &["--uninstall"], &["--open-app"], &["--run", "hourly", "--install"], &["--mcp"], &["--run", "hourly", "--mcp"]] {
            assert!(parse(&args(bad)).is_err(), "{bad:?}");
        }
    }
    #[test] fn iso_dates() {
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_731_400_000_123), "2024-11-12T08:26:40.123Z");
        assert_eq!(iso(951_782_400_000), "2000-02-29T00:00:00.000Z");
        assert_eq!(iso(1_798_761_599_999), "2026-12-31T23:59:59.999Z");
    }
    #[test] fn records_keep_only_known_fields() {
        let result = json!({"profiles": {
            "local": {"outcome": "complete", "files": 3, "bytes": 10, "newSnapshot": true, "resticStartedAt": 1_500, "unlock": {"ran": true, "ok": true, "path": "C:\\secret"}, "sources": ["C:\\Users\\x"]},
            "b2": {"outcome": "skipped", "reason": "metered"},
            "../x": {"outcome": "failed"}}, "worker": {"maxRssKb": 2}});
        let mut line = json!({});
        assert_eq!(record_profiles(&result, 1_000, &mut line), "complete");
        assert_eq!(line["resticStartMs"], 500);
        assert_eq!(line["workerPeakWorkingSetBytes"], 2048);
        assert_eq!(line["profiles"]["local"], json!({"outcome": "complete", "files": 3, "bytes": 10, "newSnapshot": true, "unlock": {"ran": true, "ok": true, "exitCode": null}}));
        assert_eq!(line["profiles"]["b2"], json!({"outcome": "skipped", "reason": "metered"}));
        assert!(line["profiles"].get("../x").is_none());
        assert!(!line.to_string().contains("C:\\\\"), "no paths in the record");
        let failed = json!({"profiles": {"local": {"outcome": "partial"}, "b2": {"outcome": "failed", "exitCode": 1}}});
        assert_eq!(record_profiles(&failed, 0, &mut json!({})), "failed");
    }
    #[test] fn an_update_is_told_from_the_record_against_the_installed_version() {
        let names = |found: &[notify::Notice]| found.iter().map(|n| n.problem).collect::<Vec<_>>();
        let both = vec!["update", "update-admin"];
        // Announced at 5, told once 14 days have passed (SOLIO_ONE_CLIENT.md 3.2).
        let now = 5 + UPDATE_LATE_MS + 1;
        let newer = json!({"v": 1, "checkedAt": 5, "current": "0.7.0", "available": "0.7.1", "error": null, "availableSince": 5});
        let (found, judged) = update_problems(&newer, Some("0.7.0"), true, now);
        assert_eq!((names(&found), judged.clone()), (vec!["update"], both.clone()));
        assert_eq!(found[0].topic, "update");
        assert_eq!(names(&update_problems(&newer, Some("0.7.0"), false, now).0), vec!["update-admin"], "a standard account is asked to tell the administrator");
        // Updated since the check: the installed app is that version, so nothing is told and the notice is resolved.
        assert_eq!(update_problems(&newer, Some("0.7.1"), true, now), (vec![], both.clone()));
        assert_eq!(update_problems(&json!({"v": 1, "checkedAt": 5, "current": "0.7.1", "available": null, "error": null}), Some("0.7.1"), true, now), (vec![], both.clone()));
        // A failed check, no record, or an installed version not read: nothing judged, so an earlier notice's record stays.
        assert_eq!(update_problems(&json!({"v": 1, "checkedAt": 5, "current": "0.7.0", "available": null, "error": "UPDATE_FEED"}), Some("0.7.0"), true, now), (vec![], vec![]));
        assert_eq!(update_problems(&json!({}), Some("0.7.0"), true, now), (vec![], vec![]));
        // A later try that failed keeps the version found before: still told.
        let failed_after = json!({"v": 1, "checkedAt": 5, "triedAt": 9, "current": "0.7.0", "available": "0.7.1", "error": "UPDATE_FEED", "availableSince": 5});
        assert_eq!(names(&update_problems(&failed_after, Some("0.7.0"), true, now).0), vec!["update"]);
        assert_eq!(update_problems(&newer, None, true, now), (vec![], vec![]));
    }
    #[test] fn a_newer_version_is_told_only_after_waiting_14_days() {
        let names = |found: &[notify::Notice]| found.iter().map(|n| n.problem).collect::<Vec<_>>();
        let both = vec!["update", "update-admin"];
        let since = 1_000 * 86_400_000;
        let record = |since: Value| json!({"v": 1, "checkedAt": 5, "current": "0.7.0", "available": "0.8.0", "error": null, "availableSince": since});
        // Before 14 days, and at 14 days exactly: nothing told, both judged so an earlier daily notice's mark is let go.
        for now in [since, since + 86_400_000, since + UPDATE_LATE_MS] {
            assert_eq!(update_problems(&record(json!(since)), Some("0.7.0"), true, now), (vec![], both.clone()), "{now}");
        }
        for approve in [true, false] {
            let found = update_problems(&record(json!(since)), Some("0.7.0"), approve, since + UPDATE_LATE_MS + 1).0;
            assert_eq!(names(&found), vec![if approve { "update" } else { "update-admin" }]);
            assert_eq!(found[0].title, "백업 부품 새 판이 2주째 기다리고 있습니다");
        }
        // A time past now (the clock set back), none (a record of 0.7.x), or not a number: not late.
        for odd in [json!(since + 1), Value::Null, json!("1000")] {
            assert_eq!(update_problems(&record(odd.clone()), Some("0.7.0"), true, since), (vec![], both.clone()), "{odd}");
        }
        // The weekly one for a standard account comes again once its week is over, the daily one the next day (notify::plan).
        let ask = update_problems(&record(json!(since)), Some("0.7.0"), false, since + 15 * 86_400_000).0;
        let (show, mut ledger) = notify::plan(&Value::Null, &ask, &both, "2026-12-10");
        assert_eq!(show.len(), 1);
        notify::mark(&mut ledger, "update-admin", "2026-12-10");
        assert!(notify::plan(&ledger, &ask, &both, "2026-12-16").0.is_empty());
        assert_eq!(notify::plan(&ledger, &ask, &both, "2026-12-17").0.len(), 1);
    }
    #[test] fn a_check_that_cannot_start_says_so() {
        let root = std::env::temp_dir().join(format!("swb-update-check-{}", std::process::id()));
        assert_eq!(check_update(&root.join("missing").join(WINDOW_APP)), Err("CHECK_START"));
        assert_eq!(run_check_text(Err("CHECK_START")), "CHECK_START");
        assert_eq!(run_check_text(Err("CHECK_TIMEOUT")), "CHECK_TIMEOUT");
        assert_eq!(run_check_text(Ok(0)), "exit 0", "checked");
        assert_eq!(run_check_text(Ok(update::NOT_DUE_EXIT)), "exit 4", "not due after all");
        // Its own code, apart from a check (0), a held lock (75), a failure (1), a bad signature (3) and no feed (78).
        assert!(![0, 1, 3, 75, 78].contains(&update::NOT_DUE_EXIT), "GPT run-check-main GA3");
        assert_eq!(run_check_text(Ok(75)), "exit 75", "another check held the lock");
        assert_eq!(run_check_text(Ok(1)), "exit 1");
    }
    #[test] fn the_request_task_does_not_wait_for_the_feed() {
        assert!(!checks_update("request"));
        for trigger in ["hourly", "logon", "wake", "unlock", "manual"] { assert!(checks_update(trigger), "{trigger}"); }
        assert!(!scans_space("request"), "nor scans for space");
        for trigger in ["hourly", "logon", "wake", "unlock", "manual", "test"] { assert!(scans_space(trigger), "{trigger}"); }
    }
    #[test] fn problems_come_from_the_records_of_profiles_meant_to_run() {
        let now = 10 * notify::STALE_MS;
        let old = now - notify::STALE_MS - 1;
        let names = |found: &[notify::Notice]| found.iter().map(|n| (n.problem, n.body)).collect::<Vec<_>>();
        let first = ("first-backup", notify::first_backup().body);
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "newSnapshot": true, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first], vec!["partial", "missing", "odd", "mass", "stale"]));
        // 「한꺼번에 지워짐」 (4.4): told while the hold waits, on any run the engine answered; resolved once none reports it.
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "automatic": true, "lastBackupMs": now, "mass": 1}}), now);
        assert_eq!((names(&found), judged.contains(&"mass")), (vec![first, ("mass", notify::mass().body)], false));
        let (found, _) = problems(&json!({"local": {"outcome": "failed", "automatic": true, "lastBackupMs": now, "mass": 1}}), now);
        assert!(names(&found).contains(&("mass", notify::mass().body)));
        // From the state: a later run with no new snapshot still finds it (the ledger keeps it to once).
        let (found, _) = problems(&json!({"local": {"outcome": "not-due", "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!(names(&found), [first]);
        // A backup made by hand with automatic off is not 「이제 매시간 저절로 지킵니다」, nor judged — but for the hold of 4.4,
        // which every profile's result tells (GPT GA10): none held, it is resolved; one held, it is told.
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "newSnapshot": true, "lastBackupMs": now}}), now);
        assert!(found.is_empty() && judged == ["mass"]);
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "lastBackupMs": now, "mass": 1}, "b2": {"outcome": "complete", "automatic": true, "lastBackupMs": now}}), now);
        assert!(names(&found).contains(&("mass", notify::mass().body)) && !judged.contains(&"mass"), "a held profile with automatic off is told, and not resolved by another");
        // Three days exactly is not yet 「사흘 넘게」.
        let (found, _) = problems(&json!({"local": {"outcome": "failed", "automatic": true, "lastBackupMs": now - notify::STALE_MS}}), now);
        assert_eq!(names(&found), [first]);
        for (record, body) in [(json!({"outcome": "failed", "exitCode": 1, "automatic": true, "lastBackupMs": old}), notify::stale("").body),
                               (json!({"outcome": "skipped", "reason": "metered", "automatic": true, "lastBackupMs": old}), notify::stale("metered").body),
                               (json!({"outcome": "skipped", "reason": "network", "automatic": true, "lastBackupMs": old}), notify::stale("network").body),
                               (json!({"outcome": "skipped", "reason": "saver", "automatic": true, "lastBackupMs": old}), notify::stale("battery").body),
                               (json!({"outcome": "skipped", "reason": "clock", "automatic": true, "lastBackupMs": old}), notify::stale("clock").body),
                               (json!({"outcome": "busy", "reason": "job", "automatic": true, "lastBackupMs": old}), notify::stale("").body),
                               (json!({"outcome": "skipped", "reason": "credential", "automatic": true, "lastBackupMs": old}), notify::stale("").body)] {
            let (found, judged) = problems(&json!({"local": {"outcome": "complete", "automatic": true, "lastBackupMs": now}, "b2": record}), now);
            assert_eq!((names(&found), judged), (vec![first, ("stale", body)], vec!["mass", "stale"]), "{record}");
        }
        // The person's choice is not judged, so an earlier record is kept, not cleared — but for the hold of 4.4, which the
        // engine tells on a skipped result too (GPT GA10).
        for (reason, automatic) in [("off", false), ("not-configured", false), ("read-only", true), ("paused", true)] {
            let (found, judged) = problems(&json!({"b2": {"outcome": "skipped", "reason": reason, "automatic": automatic, "lastBackupMs": old}}), now);
            assert!(found.is_empty() && judged == ["mass"], "{reason}");
        }
        // A clock behind the last backup: told at once (끝판 b A2).
        let (found, _) = problems(&json!({"local": {"outcome": "skipped", "reason": "clock", "automatic": true, "lastBackupMs": now + 1_000}}), now);
        assert_eq!(names(&found), [first, ("stale", notify::stale("clock").body)]);
        // Both late: a failure is told as 「확인하기」 whatever the other waits on; waits alone, the clock first (끝판 b A3).
        for (local, b2, cause) in [(json!({"outcome": "failed"}), json!({"outcome": "skipped", "reason": "metered"}), ""),
                                   (json!({"outcome": "skipped", "reason": "clock"}), json!({"outcome": "skipped", "reason": "metered"}), "clock"),
                                   (json!({"outcome": "busy", "reason": "job"}), json!({"outcome": "skipped", "reason": "battery"}), "")] {
            let mut profiles = json!({"local": local, "b2": b2});
            for p in ["local", "b2"] { profiles[p]["automatic"] = json!(true); profiles[p]["lastBackupMs"] = json!(old); }
            let (found, _) = problems(&profiles, now);
            assert_eq!(names(&found), [first, ("stale", notify::stale(cause).body)], "{profiles}");
        }
        // A profile set aside keeps the record: a healthy other profile does not make the problem resolved (끝판 b B4).
        for reason in ["off", "paused", "read-only"] {
            let (found, judged) = problems(&json!({"local": {"outcome": "complete", "automatic": true, "lastBackupMs": now},
                                                   "b2": {"outcome": "skipped", "reason": reason, "automatic": reason != "off", "lastBackupMs": old}}), now);
            assert!(judged == ["mass"] && names(&found) == [first], "{reason}");
        }
        // A partial snapshot kept with its list is told; one without (exit 3, no list) is not; complete runs resolve it.
        let (found, judged) = problems(&json!({"local": {"outcome": "partial", "unreadable": 2, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first, ("partial", notify::partial().body)], vec!["partial", "missing", "odd", "mass", "stale"]));
        // A folder not found: told whether the others were backed up or none was there; only a run that backed up
        // every watched profile can resolve it (4.2 「사라진 원본 폴더」).
        let missing = ("missing", notify::missing().body);
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "missing": 1, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first, missing], vec!["partial", "missing", "odd", "mass", "stale"]));
        let (found, judged) = problems(&json!({"local": {"outcome": "partial", "unreadable": 1, "missing": 1, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first, ("partial", notify::partial().body), missing], vec!["partial", "missing", "odd", "mass", "stale"]));
        let (found, judged) = problems(&json!({"local": {"outcome": "failed", "missing": 2, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first, missing], vec!["mass", "stale"]));
        let (found, _) = problems(&json!({"local": {"outcome": "complete", "missing": 0, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!(names(&found), [first]);
        let (found, judged) = problems(&json!({"local": {"outcome": "failed", "missing": 1, "lastBackupMs": now}}), now);
        assert!(found.is_empty() && judged == ["mass"], "automatic off: not told");
        // A name the backup could not hold (4.2 「이 백업에 담지 못하는 이름」): told from a run that backed up; a run that backed
        // up every watched profile without one resolves it, a failed one does not.
        let odd = ("odd", notify::odd().body);
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "odd": 2, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first, odd], vec!["partial", "missing", "odd", "mass", "stale"]));
        let (found, _) = problems(&json!({"local": {"outcome": "partial", "unreadable": 1, "odd": 1, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!(names(&found), [first, ("partial", notify::partial().body), odd]);
        let (found, judged) = problems(&json!({"local": {"outcome": "complete", "odd": 1, "lastBackupMs": now}}), now);
        assert!(found.is_empty() && judged == ["mass"], "automatic off: not told");
        let (found, judged) = problems(&json!({"local": {"outcome": "failed", "automatic": true, "lastBackupMs": now}}), now);
        assert!(!names(&found).contains(&odd) && !judged.contains(&"odd"), "a failed run neither tells nor resolves it");
        // Exit 3 with no list kept: nothing to tell, and not a backup that could resolve it (GPT GA3).
        let (found, judged) = problems(&json!({"local": {"outcome": "partial", "exitCode": 3, "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!((names(&found), judged), (vec![first], vec!["mass", "stale"]));
        let (_, judged) = problems(&json!({"local": {"outcome": "not-due", "automatic": true, "lastBackupMs": now}}), now);
        assert_eq!(judged, ["mass", "stale"], "a run that did not back up cannot say the partial one is resolved");
        let (found, judged) = problems(&json!({"local": {"outcome": "failed", "automatic": true}}), now);
        assert!(found.is_empty() && judged == ["mass", "stale"], "never backed up: judged, and nothing to show");
        assert_eq!(problems(&json!({"local": {"outcome": "complete", "automatic": true, "lastBackupMs": now}}), now).1, ["partial", "missing", "odd", "mass", "stale"]);
        assert_eq!(problems(&Value::Null, now), (vec![], vec![]));
    }
    #[test] fn requests_are_recorded_as_words_only() {
        let mut line = json!({});
        record_requests(&json!({"requests": [{"kind": "run-now", "result": "rested", "reason": "network"}, {"kind": "setup", "result": "done", "hint": "a@b.c"},
            {"kind": "C:\\x", "result": "done"}, {"kind": "pick", "result": "rejected", "reason": "이름"}]}), &mut line);
        assert_eq!(line["requests"], json!([{"kind": "run-now", "result": "rested", "reason": "network"}, {"kind": "setup", "result": "done"}, {"kind": "pick", "result": "rejected"}]));
        let mut none = json!({});
        record_requests(&json!({"requests": []}), &mut none);
        assert!(none.get("requests").is_none());
        assert_eq!(parse(&args(&["--run", "request"])), Ok(Args { trigger: "request", test: false, first_backup: false }));
    }
    #[test] fn fills_are_recorded_without_paths_and_a_full_one_is_not_told() {
        let mut line = json!({});
        record_profiles(&json!({"profiles": {"local": {"outcome": "partial", "unreadable": 2, "fill": ["C:"], "automatic": true, "lastBackupMs": 5}}}), 0, &mut line);
        assert!(line["profiles"]["local"].get("fill").is_none(), "the run result's drive list is not kept as is");
        record_fills(&json!({"profiles": {"local": {"outcome": "fill", "asked": 2, "failed": 0, "left": 0, "durationMs": 900, "root": "C:\\ProgramData\\x"}, "b2": {"outcome": "skipped"}}}), &mut line);
        assert_eq!(line["profiles"]["local"]["fill"], json!({"outcome": "fill", "asked": 2, "failed": 0, "left": 0, "durationMs": 900}));
        assert!(line["profiles"].get("b2").is_none(), "only profiles this run recorded");
        assert!(!line.to_string().contains("ProgramData"));
        let partial = ("partial", notify::partial().body);
        let (found, judged) = problems(&line["profiles"], 10);
        assert!(!found.iter().any(|n| n.problem == partial.0), "every left-out file was filled");
        assert_eq!(judged, ["partial", "missing", "odd", "mass", "stale"]);
        line["profiles"]["local"]["fill"]["cut"] = json!(true);
        assert!(problems(&line["profiles"], 10).0.iter().any(|n| n.problem == partial.0), "a cut list is never taken as all filled");
        line["profiles"]["local"]["fill"]["cut"] = Value::Null;
        line["profiles"]["local"]["fill"]["left"] = json!(1);
        assert!(problems(&line["profiles"], 10).0.iter().any(|n| n.problem == partial.0), "one still left out is told");
        line["profiles"]["local"]["fill"] = json!({"outcome": "skipped", "reason": "no-link"});
        assert!(problems(&line["profiles"], 10).0.iter().any(|n| n.problem == partial.0));
    }
    #[test] fn progress_is_only_kind_stage_percent() {
        let value = json!({"profiles": {"local": {"kind": "backup", "stage": "작업 파일 백업 중", "percent": 42.5, "sources": ["C:\\x"]}, "b2": null}});
        let out = progress(&value);
        assert_eq!(out["profiles"], json!({"local": {"kind": "backup", "stage": "작업 파일 백업 중", "percent": 42.5}, "b2": null}));
        assert_eq!(out["pid"], std::process::id());
    }
    // 단위 시험이 쓰는 공간 자리(스레드마다 따로).
    thread_local! { pub(super) static PLACES: std::cell::RefCell<Option<space::Places>> = const { std::cell::RefCell::new(None) }; }
    /// 공간 비우기 2판의 host 호출(SPACE_DESIGN.md 12장): 워커가 넘긴 번호로 미리 보기는 세기만 하고, 동의한 비우기는 지운다.
    /// 시험 판은 준 자리만 다룬다(회차는 SWB_SPACE_ROOTS · SWB_SPACE_TEMP, 단위 시험은 이 스레드의 PLACES).
    #[test] fn the_space_free_host_call_previews_then_frees_only_in_the_given_places() {
        use std::os::windows::fs::{FileTimesExt, OpenOptionsExt};
        let base = std::env::temp_dir().join(format!("swb-run-free-{}", std::process::id()));
        let (state, scan) = (base.join("state"), base.join("scan"));
        let temp = scan.join("temp");
        // 이 이름이 든 명령줄이 떠 있으면(이 시험을 부른 셸 따위) 「쓰는 중」으로 남으므로 겹치지 않는 이름을 쓴다.
        let item = temp.join(format!("old-item-{:08x}", space::random32()));
        fs::create_dir_all(&item).unwrap();
        fs::write(item.join("f.bin"), vec![1u8; 700]).unwrap();
        let old = std::time::SystemTime::now() - Duration::from_secs(5 * 86_400);
        for p in [item.join("f.bin"), item.clone()] {
            let f = fs::OpenOptions::new().access_mode(0x100).custom_flags(0x0200_0000).open(&p).unwrap();
            f.set_times(fs::FileTimes::new().set_modified(old).set_created(old)).unwrap();
        }
        fs::create_dir_all(state.join("space")).unwrap();
        fs::write(state.join("space").join(space_free::GATE), "").unwrap();
        fs::create_dir_all(state.join("solio")).unwrap();
        fs::write(state.join("solio").join("space.json"), json!({"v": 1, "report": "space-1-abcdef12", "candidates": [{"n": 1, "grade": "auto", "kind": "temp", "path": temp.to_string_lossy()}]}).to_string()).unwrap();
        let mut places = space::Places::from_env(None);
        (places.roots, places.temp, places.local, places.profile) = (vec![scan.clone()], Some(temp.clone()), None, None);
        places.cloud_drives.clear();
        PLACES.with(|c| *c.borrow_mut() = Some(places));
        let ask = |preview: bool| json!([{"report": "space-1-abcdef12", "items": [1], "folders": [], "preview": preview}]);
        let v = host(&state, true, "space.free", ask(true)).unwrap();
        assert_eq!((v["preview"].as_bool(), v["items"].as_u64(), v["freed"].as_u64()), (Some(true), Some(1), Some(700)), "{v}");
        assert!(item.exists(), "a preview takes nothing");
        // 「지우기」는 워커가 false를 줄 때만: 칸이 없으면 미리 보기다.
        let v = host(&state, true, "space.free", json!([{"report": "space-1-abcdef12", "items": [1], "folders": []}])).unwrap();
        assert_eq!(v["preview"].as_bool(), Some(true));
        let v = host(&state, true, "space.free", ask(false)).unwrap();
        assert_eq!((v["preview"].as_bool(), v["items"].as_u64()), (Some(false), Some(1)), "{v}");
        assert!(!item.exists());
        assert!(host(&state, true, "space.resume", json!([{"folders": []}])).is_ok());
        assert_eq!(host(&state, true, "space.free", json!([{"report": "x", "items": [1]}])).unwrap_err(), "HOST_REQUEST", "a report id of the wrong length");
        let _ = fs::remove_dir_all(&base);
    }
}
