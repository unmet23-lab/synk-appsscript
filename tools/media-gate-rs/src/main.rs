//! SYNK 영상·오디오 0토큰 검사 Rust + x86_64 SIMD 통합 실행기.
//!
//! 서브커맨드:
//!   synk-media-gate motion-color <영상.mp4> [--컷표 f] [--밖 d] [--json] [--fps 8] [--해상도 160|320] [--플리커fps 60]
//!   synk-media-gate media-fp <영상.mp4> [--no-lufs]
//!   synk-media-gate bg-noise [--] <소리·영상 파일…>                       (tools/바탕잡음.py)
//!   synk-media-gate freeze-check [--] <영상.mp4>                          (tools/정지구간.js frameDiffs)
//!   synk-media-gate detail-ratio [--] <영상.mp4> --size WxH --fps <f> --idxs <csv> [--detail-min 2.0]   (tools/최종본검사.py 화소)
//!   synk-media-gate audio-rms [--] <영상.mp4> [--dur <초>] [--rate 16000]   (tools/최종본검사.py audio_rms)
//!   synk-media-gate voice-check [--문턱 0.35] [--no-pitch] [--] <소리 파일…>   (tools/목소리엉킴.py)
//!   synk-media-gate prepublish-single-pass <영상> [--ocr-dir <빈 폴더>]
//!   synk-media-gate post-receive-check ghost | perimeter <n> <motion> <still>
//!   synk-media-gate stream-sha256 <파일 또는 ->
//!   synk-media-gate --simd-info

mod batch;
mod prepublish;
mod post_receive;
mod bg_noise;
mod final_check;
mod freeze_check;
mod media_fp;
mod motion_color;
mod simd;
mod voice_check;

use std::process::ExitCode;

const SUBCOMMANDS: [&str; 7] = ["motion-color", "media-fp", "bg-noise", "freeze-check", "detail-ratio", "audio-rms", "voice-check"];

// 기존 소비자는 subcommands의 순서와 개수까지 확인한다.
const EXTENSIONS: &[&str] = &["caption-regions", "join-png", "prepublish-single-pass", "post-receive-check", "stream-sha256", "composition", "homage", "plain-white", "audio-gap"];

/// 새 서브커맨드(bg-noise · freeze-check · detail-ratio · audio-rms)가 함께 쓰는 FFmpeg 실행 · 경로 · 반올림 도구.
pub(crate) mod common {
    use crate::motion_color::hide_window;
    use std::collections::VecDeque;
    use std::ffi::OsString;
    use std::io::Read;
    use std::path::{Path, PathBuf};
    use std::process::{Command, Stdio};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use std::thread;
    use std::time::{Duration, Instant};

    /// stderr 한 줄을 이 길이까지만 담는다(줄바꿈 없는 폭주 출력에도 메모리가 늘지 않게).
    const MAX_LINE: usize = 64 * 1024;
    const TAIL_LINES: usize = 6;

    /// 기본 제한 시간. `SYNK_MEDIA_GATE_TIMEOUT_SEC`(시험용)가 있으면 그 값을 쓴다.
    pub fn timeout(default_sec: u64) -> Duration {
        std::env::var("SYNK_MEDIA_GATE_TIMEOUT_SEC")
            .ok()
            .and_then(|s| s.trim().parse::<f64>().ok())
            .filter(|v| v.is_finite() && *v > 0.0 && *v < 1.0e7)
            .map(Duration::from_secs_f64)
            .unwrap_or(Duration::from_secs(default_sec))
    }

    /// 입력 인자를 절대 경로로 바꾼다 — `-`로 시작하는 이름도 FFmpeg가 옵션으로 읽지 않는다.
    pub fn abs_path(s: &str) -> Result<PathBuf, String> {
        if s.is_empty() {
            return Err("빈 경로".into());
        }
        std::path::absolute(Path::new(s)).map_err(|e| format!("절대 경로로 바꾸지 못했다: {e}"))
    }

    /// Python `round(x, nd)`과 같다(이진 값 그대로 소수 nd자리 반올림, 딱 반이면 짝수 쪽).
    pub fn py_round(x: f64, nd: usize) -> f64 {
        if !x.is_finite() {
            return x;
        }
        format!("{x:.nd$}").parse::<f64>().unwrap_or(x)
    }

    /// 위치 인자 하나와 `--`를 나눈다: `--` 다음 낱말은 항상 위치 인자다.
    pub fn split_positional(args: &[String]) -> (Vec<String>, Vec<(String, String)>, Vec<String>) {
        let mut pos = Vec::new();
        let mut opts = Vec::new();
        let mut bad = Vec::new();
        let mut i = 0usize;
        while i < args.len() {
            let a = &args[i];
            if a == "--" {
                if let Some(next) = args.get(i + 1) {
                    pos.push(next.clone());
                }
                i += 2;
                continue;
            }
            if let Some(name) = a.strip_prefix("--") {
                match args.get(i + 1) {
                    Some(v) => opts.push((name.to_string(), v.clone())),
                    None => bad.push(a.clone()),
                }
                i += 2;
                continue;
            }
            pos.push(a.clone());
            i += 1;
        }
        (pos, opts, bad)
    }

    #[derive(Debug)]
    pub enum FfError {
        /// `ffmpeg` 실행 파일을 찾지 못했다.
        NotFound,
        Spawn(String),
        Timeout(Duration),
        /// 처리기가 멈추라고 했다(상한 초과 · 형식 오류).
        Aborted(String),
        Wait(String),
    }

    impl FfError {
        pub fn message(&self, what: &str) -> String {
            match self {
                FfError::NotFound => "ffmpeg 실행 파일을 찾지 못했다".to_string(),
                FfError::Spawn(e) => format!("{what} ffmpeg 실행 실패: {e}"),
                FfError::Timeout(d) => format!("{what} 시간 초과({}초) — ffmpeg를 멈췄다", d.as_secs_f64().round() as u64),
                FfError::Aborted(m) => format!("{what} 중단: {m}"),
                FfError::Wait(e) => format!("{what} ffmpeg 대기 실패: {e}"),
            }
        }
    }

    pub struct FfOutcome {
        /// FFmpeg 종료 코드(신호로 끝나면 −1).
        pub code: i32,
        /// 진단용 마지막 stderr 몇 줄.
        pub stderr_tail: String,
    }

    /// `ffmpeg <args>`를 띄워 stdout 조각과 stderr 줄을 두 스레드에서 동시에 비운다(파이프 데드락 없음).
    /// 처리기가 `Err`를 내거나 제한 시간을 넘기면 FFmpeg를 죽이고 오류를 돌려준다.
    /// 처리기는 각 스레드로 옮겨져 그 스레드가 끝날 때 버려진다(안에 든 채널 송신자도 함께 닫힌다).
    pub fn run_ffmpeg<O, E>(args: &[OsString], limit: Duration, on_out: O, on_err_line: E) -> Result<FfOutcome, FfError>
    where
        O: FnMut(&[u8]) -> Result<(), String> + Send,
        E: FnMut(&str) -> Result<(), String> + Send,
    {
        run_ffmpeg_with_cancel(args, limit, None, on_out, on_err_line)
    }

    /// `run_ffmpeg`와 같되, 시간 초과 · 중단 · 대기 실패로 FFmpeg를 멈출 때 `cancel`을 곧바로 `true`로 세운다.
    /// 처리기가 다른 스레드로 넘긴 일(대기 중인 화소 계산 같은)을 그 신호로 바로 버릴 수 있다.
    pub fn run_ffmpeg_with_cancel<O, E>(
        args: &[OsString],
        limit: Duration,
        cancel: Option<&AtomicBool>,
        on_out: O,
        on_err_line: E,
    ) -> Result<FfOutcome, FfError>
    where
        O: FnMut(&[u8]) -> Result<(), String> + Send,
        E: FnMut(&str) -> Result<(), String> + Send,
    {
        run_ffmpeg_in(args, limit, cancel, None, on_out, on_err_line)
    }

    pub fn run_ffmpeg_in<O, E>(
        args: &[OsString],
        limit: Duration,
        cancel: Option<&AtomicBool>,
        cwd: Option<&Path>,
        on_out: O,
        on_err_line: E,
    ) -> Result<FfOutcome, FfError>
    where
        O: FnMut(&[u8]) -> Result<(), String> + Send,
        E: FnMut(&str) -> Result<(), String> + Send,
    {
        let signal_cancel = || {
            if let Some(c) = cancel {
                c.store(true, Ordering::Release);
            }
        };
        let mut exe = std::env::var_os("SYNK_FFMPEG_EXE").unwrap_or_else(|| "ffmpeg".into());
        if cwd.is_some() && Path::new(&exe).is_relative() && Path::new(&exe).components().count() > 1 {
            exe = std::path::absolute(&exe).map_err(|e| FfError::Spawn(e.to_string()))?.into_os_string();
        }
        let mut cmd = Command::new(exe);
        if let Some(dir) = cwd {
            cmd.current_dir(dir);
        }
        cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        hide_window(&mut cmd);
        let mut child = cmd.spawn().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                FfError::NotFound
            } else {
                FfError::Spawn(e.to_string())
            }
        })?;
        let mut out_pipe = child.stdout.take().ok_or_else(|| FfError::Spawn("stdout 파이프 없음".into()))?;
        let mut err_pipe = child.stderr.take().ok_or_else(|| FfError::Spawn("stderr 파이프 없음".into()))?;

        let abort = AtomicBool::new(false);
        let abort_msg: Mutex<Option<String>> = Mutex::new(None);
        let tail: Mutex<VecDeque<String>> = Mutex::new(VecDeque::new());
        let deadline = Instant::now() + limit;
        let set_abort = |m: String| {
            if let Ok(mut g) = abort_msg.lock() {
                if g.is_none() {
                    *g = Some(m);
                }
            }
            abort.store(true, Ordering::SeqCst);
        };

        let waited = thread::scope(|s| {
            let set_abort_out = &set_abort;
            let abort_ref = &abort;
            s.spawn(move || {
                let mut on_out = on_out;
                let mut buf = vec![0u8; 1 << 16];
                loop {
                    if abort_ref.load(Ordering::SeqCst) {
                        break;
                    }
                    match out_pipe.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            if let Err(m) = on_out(&buf[..n]) {
                                set_abort_out(m);
                                break;
                            }
                        }
                        Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                        Err(_) => break,
                    }
                }
            });
            let set_abort_err = &set_abort;
            let tail_ref = &tail;
            s.spawn(move || {
                let mut on_err_line = on_err_line;
                let mut handler_ok = true;
                let mut line: Vec<u8> = Vec::with_capacity(512);
                let mut chunk = [0u8; 8192];
                let mut deliver = |raw: &[u8], handler_ok: &mut bool| {
                    let text = String::from_utf8_lossy(raw);
                    let text = text.trim_end_matches('\r');
                    if !text.trim().is_empty() {
                        if let Ok(mut t) = tail_ref.lock() {
                            if t.len() == TAIL_LINES {
                                t.pop_front();
                            }
                            t.push_back(text.chars().take(400).collect());
                        }
                    }
                    if *handler_ok {
                        if let Err(m) = on_err_line(text) {
                            *handler_ok = false;
                            set_abort_err(m);
                        }
                    }
                };
                loop {
                    let n = match err_pipe.read(&mut chunk) {
                        Ok(0) => break,
                        Ok(n) => n,
                        Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                        Err(_) => break,
                    };
                    for &b in &chunk[..n] {
                        if b == b'\n' {
                            deliver(&line, &mut handler_ok);
                            line.clear();
                        } else if line.len() < MAX_LINE {
                            line.push(b);
                        }
                    }
                }
                if !line.is_empty() {
                    deliver(&line, &mut handler_ok);
                }
            });

            // 감시: 끝남 · 중단 신호 · 제한 시간 중 먼저 오는 것
            loop {
                match child.try_wait() {
                    Ok(Some(st)) => return Ok(st.code().unwrap_or(-1)),
                    Ok(None) => {
                        if abort.load(Ordering::SeqCst) {
                            signal_cancel();
                            let _ = child.kill();
                            let _ = child.wait();
                            return Err(None);
                        }
                        if Instant::now() >= deadline {
                            signal_cancel();
                            abort.store(true, Ordering::SeqCst);
                            let _ = child.kill();
                            let _ = child.wait();
                            return Err(Some(FfError::Timeout(limit)));
                        }
                        thread::sleep(Duration::from_millis(4));
                    }
                    Err(e) => {
                        signal_cancel();
                        abort.store(true, Ordering::SeqCst);
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(Some(FfError::Wait(e.to_string())));
                    }
                }
            }
        });

        let aborted = abort_msg.lock().ok().and_then(|g| g.clone());
        let stderr_tail = tail.lock().map(|t| t.iter().cloned().collect::<Vec<_>>().join(" | ")).unwrap_or_default();
        match waited {
            Err(Some(e)) => Err(e),
            Err(None) => Err(FfError::Aborted(aborted.unwrap_or_else(|| "처리기 중단".into()))),
            Ok(code) => match aborted {
                Some(m) => Err(FfError::Aborted(m)),
                None => Ok(FfOutcome { code, stderr_tail }),
            },
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn py_round_matches_python_round() {
            // Python: round(0.125, 2) == 0.12, round(0.375, 2) == 0.38, round(2.675, 2) == 2.67, round(0.5, 0) == 0.0
            assert_eq!(py_round(0.125, 2), 0.12);
            assert_eq!(py_round(0.375, 2), 0.38);
            assert_eq!(py_round(2.675, 2), 2.67);
            assert_eq!(py_round(0.5, 0), 0.0);
            assert_eq!(py_round(1.5, 0), 2.0);
            assert_eq!(py_round(-23.45, 1), -23.4);
            assert_eq!(py_round(29.4375, 2), 29.44);
            assert_eq!(py_round(17.0 / 29.0, 2), 0.59);
            assert!(py_round(f64::NAN, 3).is_nan());
        }

        #[test]
        fn split_positional_treats_next_after_dashdash_as_path() {
            let a: Vec<String> = ["--", "-weird.mp4", "--size", "10x20", "--fps", "24"].iter().map(|s| s.to_string()).collect();
            let (pos, opts, bad) = split_positional(&a);
            assert_eq!(pos, vec!["-weird.mp4".to_string()]);
            assert_eq!(opts, vec![("size".to_string(), "10x20".to_string()), ("fps".to_string(), "24".to_string())]);
            assert!(bad.is_empty());
            let (_, _, bad) = split_positional(&["v.mp4".to_string(), "--rate".to_string()]);
            assert_eq!(bad, vec!["--rate".to_string()]);
        }

        #[test]
        fn abs_path_keeps_leading_dash_names_as_files() {
            let p = abs_path("-x.wav").unwrap();
            assert!(p.is_absolute());
            assert!(p.to_string_lossy().ends_with("-x.wav"));
            assert!(abs_path("").is_err());
        }
    }
}

fn run_sub(result: Result<i32, String>) -> i32 {
    match result {
        Ok(code) => code,
        Err(msg) => {
            eprintln!("확인 불가: {msg}");
            2
        }
    }
}

fn run_main() -> i32 {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let usage = [SUBCOMMANDS.as_slice(), EXTENSIONS].concat().join(" | ");
    let Some(sub) = args.first().map(String::as_str) else {
        eprintln!("확인 불가: 서브커맨드가 없다 — {usage} | --simd-info");
        return 2;
    };

    match sub {
        "caption-regions" | "join-png" => run_sub(batch::run(sub, &args[1..])),
        "post-receive-check" => run_sub(post_receive::run(&args[1..])),
        "prepublish-single-pass" | "composition" | "homage" | "plain-white" | "audio-gap" | "stream-sha256" =>
            run_sub(prepublish::run(sub, &args[1..])),
        "motion-color" => run_sub(motion_color::run(&args[1..])),
        "media-fp" => run_sub(media_fp::run(&args[1..])),
        "bg-noise" => run_sub(bg_noise::run(&args[1..])),
        "freeze-check" => run_sub(freeze_check::run(&args[1..])),
        "detail-ratio" => run_sub(final_check::run_detail_ratio(&args[1..])),
        "audio-rms" => run_sub(final_check::run_audio_rms(&args[1..])),
        "voice-check" => run_sub(voice_check::run(&args[1..])),
        "--simd-info" => {
            println!("{}", serde_json::json!({
                "simd": simd::active_simd_level(), "hasSimd": simd::has_simd(),
                "version": env!("CARGO_PKG_VERSION"), "subcommands": SUBCOMMANDS, "extensions": EXTENSIONS
            }));
            0
        }
        other => {
            eprintln!("확인 불가: 모르는 서브커맨드 {other} — {usage} | --simd-info");
            2
        }
    }
}

fn main() -> ExitCode {
    match std::panic::catch_unwind(run_main) {
        Ok(code) => ExitCode::from((code & 0xFF) as u8),
        Err(payload) => {
            let msg = payload
                .downcast_ref::<&str>()
                .copied()
                .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
                .unwrap_or("알 수 없는 패닉");
            eprintln!("확인 불가: 처리되지 않은 오류 — Panic: {msg}");
            ExitCode::from(2)
        }
    }
}
