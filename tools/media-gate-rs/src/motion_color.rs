//! 0토큰 광학 흐름 · 색 연속성 계측기 (synk-motion-color-gate/v1).
//!
//! tools/lib/모션색연속성관문.py의 CLI 인자, 출력 스키마, GA8 불변 스냅샷 + 전후 SHA-256 검증,
//! 원자적 파일 교체, 종료 코드(0 통과 / 1 의심 / 2 계측 실패)를 100% 준수한다.

use crate::simd;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const SCHEMA: &str = "synk-motion-color-gate/v1";
const STILL_DIFF: f64 = 0.35;
const MOVING_DIFF: f64 = 1.0;
const FREEZE_MIN_SEC: f64 = 1.0;
const FLICKER_MIN_L1: f64 = 8.0;
const FLICKER_RETURN_RATIO: f64 = 0.4;
const CUT_MIN_L1: f64 = 18.0;
const FLICKER_FPS_CAP: f64 = 60.0;
const BLOCK: usize = 8;

const COLOR_LIMITS: [(&str, f64, &str); 4] = [
    ("lumaDelta", 0.20, "휘도"),
    ("blackLevelDelta", 0.10, "블랙 레벨"),
    ("tempShift", 0.20, "색온도(R-B)"),
    ("satDelta", 0.20, "채도"),
];

const VIDEO_CHANGED: &str = "계측 도중 영상 파일이 바뀌었다 — 다시 계측한다";
const USAGE: &str = "사용: synk-media-gate motion-color <영상.mp4> [--컷표 f] [--밖 d] [--json] [--fps 8] [--해상도 160|320] [--플리커fps 60]";

#[derive(Debug, Clone)]
pub struct Options {
    pub video: PathBuf,
    pub cut_table: Option<PathBuf>,
    pub out_dir: Option<PathBuf>,
    pub json: bool,
    pub motion_fps: f64,
    pub max_w: usize,
    pub flicker_cap: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CutItem {
    pub id: String,
    #[serde(rename = "startSec")]
    pub start_sec: f64,
    #[serde(rename = "endSec")]
    pub end_sec: f64,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MotionItem {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(rename = "startSec")]
    pub start_sec: f64,
    #[serde(rename = "endSec")]
    pub end_sec: f64,
    #[serde(rename = "cutId")]
    pub cut_id: String,
    pub severity: String,
    pub metric: Value,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FlickerMetric {
    pub frames: usize,
    #[serde(rename = "l1Spike")]
    pub l1_spike: f64,
    #[serde(rename = "l1Return")]
    pub l1_return: f64,
    #[serde(rename = "lumaDelta")]
    pub luma_delta: f64,
    pub ncc: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FlickerItem {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(rename = "startSec")]
    pub start_sec: f64,
    #[serde(rename = "endSec")]
    pub end_sec: f64,
    #[serde(rename = "cutId")]
    pub cut_id: String,
    pub severity: String,
    pub metric: FlickerMetric,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ColorJumpItem {
    #[serde(rename = "boundarySec")]
    pub boundary_sec: f64,
    #[serde(rename = "fromCut")]
    pub from_cut: String,
    #[serde(rename = "toCut")]
    pub to_cut: String,
    #[serde(rename = "blackLevelDelta")]
    pub black_level_delta: f64,
    #[serde(rename = "lumaDelta")]
    pub luma_delta: f64,
    #[serde(rename = "tempShift")]
    pub temp_shift: f64,
    #[serde(rename = "satDelta")]
    pub sat_delta: f64,
    pub severity: String,
    pub exceeded: Vec<String>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FocusWindow {
    #[serde(rename = "startSec")]
    pub start_sec: f64,
    #[serde(rename = "endSec")]
    pub end_sec: f64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Summary {
    #[serde(rename = "motionCount")]
    pub motion_count: usize,
    #[serde(rename = "flickerCount")]
    pub flicker_count: usize,
    #[serde(rename = "colorJumpCount")]
    pub color_jump_count: usize,
    pub pass: bool,
    #[serde(rename = "focusWindows")]
    pub focus_windows: Vec<FocusWindow>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GateResult {
    pub schema: String,
    pub video: String,
    #[serde(rename = "videoSha256")]
    pub video_sha256: String,
    #[serde(rename = "durationSec")]
    pub duration_sec: f64,
    pub fps: f64,
    #[serde(rename = "sourceFps")]
    pub source_fps: f64,
    #[serde(rename = "flickerFps")]
    pub flicker_fps: f64,
    #[serde(rename = "analysisSize")]
    pub analysis_size: [usize; 2],
    pub engine: String,
    #[serde(rename = "hasAudio")]
    pub has_audio: bool,
    pub cuts: Vec<CutItem>,
    #[serde(rename = "suspectMotion")]
    pub suspect_motion: Vec<MotionItem>,
    #[serde(rename = "suspectFlicker")]
    pub suspect_flicker: Vec<FlickerItem>,
    #[serde(rename = "suspectColorJumps")]
    pub suspect_color_jumps: Vec<ColorJumpItem>,
    pub summary: Summary,
    #[serde(rename = "comparisonImage", skip_serializing_if = "Option::is_none")]
    pub comparison_image: Option<String>,
}

struct ProbeInfo {
    width: usize,
    height: usize,
    fps: f64,
    duration: f64,
    has_audio: bool,
}

struct FrameStats {
    luma: Vec<f64>,
    black: Vec<f64>,
    temp: Vec<f64>,
    sat: Vec<f64>,
}

struct ReadInfo {
    rate: f64,
    aw: usize,
    ah: usize,
    video_sha256: String,
}

pub fn hide_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

fn ffmpeg_timeout_sec() -> f64 {
    std::env::var("SYNK_MOTION_FFMPEG_TIMEOUT_SEC")
        .ok()
        .and_then(|s| s.trim().parse::<f64>().ok())
        .filter(|&v| v.is_finite() && v > 0.0)
        .unwrap_or(900.0)
}

pub fn last_line(text: &str) -> String {
    text.trim()
        .lines()
        .map(str::trim).rfind(|l| !l.is_empty())
        .unwrap_or("진단 없음")
        .to_string()
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("파일 열기 실패: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("파일 읽기 실패: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{b:02x}");
    }
    Ok(hex)
}

fn round_n(v: f64, digits: i32) -> f64 {
    let factor = 10_f64.powi(digits);
    let r = (v * factor).round_ties_even() / factor;
    if r == 0.0 { 0.0 } else { r }
}

fn np_sign(x: f64) -> i8 {
    if x > 0.0 {
        1
    } else if x < 0.0 {
        -1
    } else {
        0
    }
}

fn median_f64(vals: &[f64]) -> f64 {
    if vals.is_empty() {
        return 0.0;
    }
    let mut s = vals.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s[m]
    } else {
        (s[m - 1] + s[m]) * 0.5
    }
}

fn fmt_g2(v: f64) -> String {
    // Python "%.2g"와 호환: 예 8.0 → "8", 7.5 → "7.5", 12.3 → "12"
    if !v.is_finite() {
        return format!("{v}");
    }
    if v == 0.0 {
        return "0".to_string();
    }
    let abs = v.abs();
    let exp = abs.log10().floor() as i32;
    if (-4..2).contains(&exp) {
        let prec = (1 - exp).max(0) as usize;
        let s = format!("{v:.prec$}");
        if s.contains('.') {
            s.trim_end_matches('0').trim_end_matches('.').to_string()
        } else {
            s
        }
    } else {
        let scale = 10_f64.powi(1 - exp);
        let rounded = (v * scale).round_ties_even() / scale;
        if rounded.fract() == 0.0 && exp < 6 {
            format!("{rounded:.0}")
        } else {
            format!("{rounded}")
        }
    }
}

/// 자식 프로세스를 타임아웃 내에 기다린다(stderr는 별도 스레드가 동시에 드레인한다).
fn wait_child_with_timeout(child: &mut Child, deadline: Instant) -> Result<std::process::ExitStatus, bool> {
    loop {
        match child.try_wait() {
            Ok(Some(st)) => return Ok(st),
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(true);
                }
                let rem = deadline.saturating_duration_since(Instant::now());
                thread::sleep(rem.min(Duration::from_millis(10)));
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(false);
            }
        }
    }
}

fn run_capture_with_timeout(
    program: &str,
    args: &[String],
    stdin_bytes: Option<&[u8]>,
    timeout_sec: f64,
    what: &str,
) -> Result<(i32, Vec<u8>, String), String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(if stdin_bytes.is_some() { Stdio::piped() } else { Stdio::null() });
    hide_window(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| format!("{what} 실행 실패: {e}"))?;

    let mut out_pipe = child.stdout.take().ok_or_else(|| format!("{what} stdout 파이프 없음"))?;
    let mut err_pipe = child.stderr.take().ok_or_else(|| format!("{what} stderr 파이프 없음"))?;
    let in_pipe = child.stdin.take();

    let out_thread = thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = out_pipe.read_to_end(&mut buf);
        buf
    });
    let err_thread = thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = err_pipe.read_to_end(&mut buf);
        buf
    });
    let in_thread = match (in_pipe, stdin_bytes) {
        (Some(mut pipe), Some(bytes)) => {
            let owned = bytes.to_vec();
            Some(thread::spawn(move || {
                let _ = pipe.write_all(&owned);
                let _ = pipe.flush();
            }))
        }
        _ => None,
    };

    let deadline = Instant::now() + Duration::from_secs_f64(timeout_sec);
    let waited = wait_child_with_timeout(&mut child, deadline);

    if let Some(t) = in_thread {
        let _ = t.join();
    }
    let stdout = out_thread.join().unwrap_or_default();
    let stderr = String::from_utf8_lossy(&err_thread.join().unwrap_or_default()).into_owned();

    match waited {
        Ok(status) => Ok((status.code().unwrap_or(-1), stdout, stderr)),
        Err(true) => Err(format!("{what} 시간 초과")),
        Err(false) => Err(format!("{what} 대기 실패")),
    }
}

/// ffmpeg rawvideo 파이프를 프레임 단위로 스트리밍한다.
/// stderr는 데몬 스레드로 동시에 비우고, 타임아웃 초과 시 child.kill()로 데드락 없이 종료한다.
fn stream_raw_frames<F>(args: &[String], frame_size: usize, mut on_frame: F, what: &str) -> Result<usize, String>
where
    F: FnMut(usize, &[u8]) + Send,
{
    let timeout_sec = ffmpeg_timeout_sec();
    let mut cmd = Command::new("ffmpeg");
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| format!("{what} 실행 실패: {e}"))?;

    let mut out_pipe = child.stdout.take().ok_or_else(|| format!("{what} stdout 파이프 없음"))?;
    let mut err_pipe = child.stderr.take().ok_or_else(|| format!("{what} stderr 파이프 없음"))?;

    let err_thread = thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 4096];
        while let Ok(n) = err_pipe.read(&mut chunk) {
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
        }
        buf
    });

    let done_signal = Arc::new((Mutex::new(false), Condvar::new()));
    let done_clone = Arc::clone(&done_signal);
    let deadline = Instant::now() + Duration::from_secs_f64(timeout_sec);

    let mut count = 0usize;
    let mut timed_out = false;
    let mut exit_code = -1i32;

    thread::scope(|s| {
        let reader = s.spawn(move || {
            let mut frame = vec![0u8; frame_size];
            let mut nframes = 0usize;
            loop {
                let mut filled = 0usize;
                while filled < frame_size {
                    match out_pipe.read(&mut frame[filled..]) {
                        Ok(0) => break,
                        Ok(n) => filled += n,
                        Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                        Err(_) => {
                            filled = 0;
                            break;
                        }
                    }
                }
                if filled < frame_size {
                    break;
                }
                on_frame(nframes, &frame);
                nframes += 1;
            }
            let (lock, cvar) = &*done_clone;
            if let Ok(mut g) = lock.lock() {
                *g = true;
                cvar.notify_all();
            }
            nframes
        });

        let (lock, cvar) = &*done_signal;
        loop {
            let g = lock.lock().unwrap();
            if *g {
                break;
            }
            let now = Instant::now();
            if now >= deadline {
                timed_out = true;
                drop(g);
                let _ = child.kill();
                break;
            }
            let wait_dur = deadline.saturating_duration_since(now).min(Duration::from_millis(50));
            let _ = cvar.wait_timeout(g, wait_dur);
        }

        match wait_child_with_timeout(&mut child, deadline) {
            Ok(st) => exit_code = st.code().unwrap_or(-1),
            Err(true) => timed_out = true,
            Err(false) => exit_code = -1,
        }
        count = reader.join().unwrap_or(0);
    });

    let err_bytes = err_thread.join().unwrap_or_default();
    let err_text = String::from_utf8_lossy(&err_bytes);

    if timed_out {
        return Err(format!("{what} 시간 초과({}초) — ffmpeg를 멈췄다", timeout_sec as i64));
    }
    if exit_code != 0 {
        return Err(format!(
            "{what} 실패(ffmpeg 종료 {exit_code} · 읽은 프레임 {count}) — {}",
            last_line(&err_text)
        ));
    }
    Ok(count)
}

fn parse_rate(v: Option<&Value>) -> f64 {
    let s = match v.and_then(|x| x.as_str()) {
        Some(s) => s,
        None => return 0.0,
    };
    if let Some((a, b)) = s.split_once('/') {
        let na = a.trim().parse::<f64>().unwrap_or(0.0);
        let nb = b.trim().parse::<f64>().unwrap_or(0.0);
        if nb != 0.0 && na.is_finite() && nb.is_finite() {
            na / nb
        } else {
            0.0
        }
    } else {
        s.trim().parse::<f64>().unwrap_or(0.0)
    }
}

fn probe(video: &Path) -> Result<ProbeInfo, String> {
    let args = vec![
        "-v".into(),
        "error".into(),
        "-show_entries".into(),
        "stream=codec_type,width,height,r_frame_rate,avg_frame_rate:format=duration".into(),
        "-of".into(),
        "json".into(),
        video.to_string_lossy().into_owned(),
    ];
    let (code, stdout, stderr) = run_capture_with_timeout("ffprobe", &args, None, ffmpeg_timeout_sec(), "ffprobe")?;
    if code != 0 {
        return Err(format!("ffprobe 실패 — {}", last_line(&stderr)));
    }
    let j: Value = serde_json::from_slice(&stdout).map_err(|_| "ffprobe 출력이 JSON이 아니다".to_string())?;
    let streams = j
        .get("streams")
        .and_then(|x| x.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let v = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("video"))
        .ok_or_else(|| "영상 스트림이 없다".to_string())?;
    let mut fps = parse_rate(v.get("avg_frame_rate"));
    if fps <= 0.0 {
        fps = parse_rate(v.get("r_frame_rate"));
    }
    if fps <= 0.0 || fps > 240.0 || !fps.is_finite() {
        fps = 24.0;
    }
    let dur = j
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| {
            d.as_f64()
                .or_else(|| d.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
        })
        .filter(|x| x.is_finite())
        .unwrap_or(0.0);
    let width = v.get("width").and_then(|x| x.as_u64()).unwrap_or(0) as usize;
    let height = v.get("height").and_then(|x| x.as_u64()).unwrap_or(0) as usize;
    let has_audio = streams
        .iter()
        .any(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("audio"));
    Ok(ProbeInfo {
        width,
        height,
        fps,
        duration: dur,
        has_audio,
    })
}

fn analysis_size(w: usize, h: usize, max_w: usize) -> (usize, usize) {
    let max_h = max_w * 9 / 16;
    if w == 0 || h == 0 {
        return (max_w, max_h);
    }
    let s = (max_w as f64 / w as f64)
        .min(max_h as f64 / h as f64)
        .min(1.0);
    let aw = (((w as f64 * s / 2.0).round_ties_even() as isize).max(0) as usize * 2).max(16);
    let ah = (((h as f64 * s / 2.0).round_ties_even() as isize).max(0) as usize * 2).max(16);
    (aw, ah)
}

fn frame_chain(rate: f64, aw: usize, ah: usize) -> String {
    format!("fps={rate:.6},scale={aw}:{ah}:flags=area")
}

type Frames = (Vec<Vec<u8>>, Vec<Vec<f32>>, FrameStats);

fn read_frames(video: &Path, rate: f64, aw: usize, ah: usize) -> Result<Frames, String> {
    let args = vec![
        "-v".into(),
        "error".into(),
        "-nostdin".into(),
        "-i".into(),
        video.to_string_lossy().into_owned(),
        "-an".into(),
        "-sn".into(),
        "-vf".into(),
        frame_chain(rate, aw, ah),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "rgb24".into(),
        "pipe:1".into(),
    ];
    let pixels = aw * ah;
    let mut gray_u8 = Vec::new();
    let mut gray_f32 = Vec::new();
    let mut luma = Vec::new();
    let mut black = Vec::new();
    let mut temp = Vec::new();
    let mut sat = Vec::new();
    let mut y_buf = vec![0.0_f32; pixels];

    stream_raw_frames(
        &args,
        pixels * 3,
        |_i, buf| {
            let mut g8 = vec![0u8; pixels];
            let mut gf = vec![0.0_f32; pixels];
            let (lu, bl, te, sa) = simd::rgb24_frame_stats(buf, &mut g8, &mut gf, &mut y_buf);
            gray_u8.push(g8);
            gray_f32.push(gf);
            luma.push(lu);
            black.push(bl);
            temp.push(te);
            sat.push(sa);
        },
        "ffmpeg 프레임 읽기",
    )?;

    if gray_u8.len() < 2 {
        return Err("프레임이 둘보다 적다".to_string());
    }
    Ok((gray_u8, gray_f32, FrameStats { luma, black, temp, sat }))
}

fn read_selected_frames(
    video: &Path,
    rate: f64,
    aw: usize,
    ah: usize,
    indices: &[usize],
) -> Result<HashMap<usize, Vec<u8>>, String> {
    let mut want: Vec<usize> = indices.to_vec();
    want.sort_unstable();
    want.dedup();
    if want.is_empty() {
        return Ok(HashMap::new());
    }
    let expr = want.iter().map(|k| format!("eq(n,{k})")).collect::<Vec<_>>().join("+");
    let vf = format!("{},select='{expr}'", frame_chain(rate, aw, ah));
    let args = vec![
        "-v".into(),
        "error".into(),
        "-nostdin".into(),
        "-i".into(),
        video.to_string_lossy().into_owned(),
        "-an".into(),
        "-sn".into(),
        "-vf".into(),
        vf,
        "-fps_mode".into(),
        "passthrough".into(),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "rgb24".into(),
        "pipe:1".into(),
    ];
    let mut got: Vec<Vec<u8>> = Vec::with_capacity(want.len());
    stream_raw_frames(
        &args,
        aw * ah * 3,
        |_i, buf| got.push(buf.to_vec()),
        "비교 프레임 읽기",
    )?;
    if got.len() != want.len() {
        return Err(format!("비교 프레임 수가 맞지 않다({} / {})", got.len(), want.len()));
    }
    Ok(want.into_iter().zip(got).collect())
}

#[inline]
fn l1_u8(a: &[u8], b: &[u8]) -> f64 {
    if a.is_empty() {
        return 0.0;
    }
    simd::sad_u8(a, b) as f64 / a.len() as f64
}

fn ncc(a: &[f32], b: &[f32]) -> f64 {
    if a.is_empty() || a.len() != b.len() {
        return 0.0;
    }
    let n = a.len() as f64;
    let ma: f64 = a.iter().map(|&x| x as f64).sum::<f64>() / n;
    let mb: f64 = b.iter().map(|&x| x as f64).sum::<f64>() / n;
    let mut sa = 0.0_f64;
    let mut sb = 0.0_f64;
    let mut sab = 0.0_f64;
    for i in 0..a.len() {
        let da = a[i] as f64 - ma;
        let db = b[i] as f64 - mb;
        sa += da * da;
        sb += db * db;
        sab += da * db;
    }
    let den = (sa * sb).sqrt();
    if den > 1e-6 { sab / den } else { 0.0 }
}

// ── SIMD 8x8 블록 매칭 광학 흐름 ─────────────────────────────────────────────

fn pad_edge_u8(src: &[u8], w: usize, h: usize, radius: usize) -> (Vec<u8>, usize) {
    let pw = w + 2 * radius;
    let ph = h + 2 * radius;
    let mut out = vec![0u8; pw * ph];
    for py in 0..ph {
        let sy = py.saturating_sub(radius).min(h - 1);
        let srow = &src[sy * w..(sy + 1) * w];
        let drow = &mut out[py * pw..(py + 1) * pw];
        drow[..radius].fill(srow[0]);
        drow[radius..radius + w].copy_from_slice(srow);
        drow[radius + w..].fill(srow[w - 1]);
    }
    (out, pw)
}

fn block_std_8x8(gray_f32: &[f32], stride: usize, y0: usize, x0: usize) -> f32 {
    let mut sum = 0.0_f32;
    let mut sum_sq = 0.0_f32;
    for r in 0..BLOCK {
        let row = &gray_f32[(y0 + r) * stride + x0..(y0 + r) * stride + x0 + BLOCK];
        for &v in row {
            sum += v;
            sum_sq += v * v;
        }
    }
    let mean = sum * (1.0 / 64.0);
    (sum_sq * (1.0 / 64.0) - mean * mean).max(0.0).sqrt()
}

/// 8x8 블록 매칭 광학 흐름(SIMD PSADBW + 표준편차 텍스처 필터 + 0.7*zero 필터).
/// 반환: `(dom_dx, center_dx, bottom_dx)`
fn flow_region_simd(
    prev_u8: &[u8],
    prev_f32: &[f32],
    nxt_u8: &[u8],
    w: usize,
    h: usize,
    radius: usize,
    shifts: &[(isize, isize)],
) -> (f64, f64, f64) {
    let hc = (h / BLOCK) * BLOCK;
    let wc = (w / BLOCK) * BLOCK;
    let by = hc / BLOCK;
    let bx = wc / BLOCK;
    if by == 0 || bx == 0 {
        return (f64::NAN, f64::NAN, f64::NAN);
    }

    let (padded, pw) = pad_edge_u8(nxt_u8, w, h, radius);
    let r_i = radius as isize;

    let mut sum_all = 0.0_f64;
    let mut cnt_all = 0usize;
    let mut sum_cen = 0.0_f64;
    let mut cnt_cen = 0usize;
    let mut sum_bot = 0.0_f64;
    let mut cnt_bot = 0usize;

    for bi in 0..by {
        let y0 = bi * BLOCK;
        let yfrac = (bi as f64 + 0.5) / by as f64;
        let is_cen = (0.2..0.72).contains(&yfrac);
        let is_bot = yfrac >= 0.72;

        for bj in 0..bx {
            let x0 = bj * BLOCK;
            if block_std_8x8(prev_f32, w, y0, x0) <= 6.0 {
                continue;
            }
            let p_slice = &prev_u8[y0 * w + x0..];
            // shifts[0]은 항상 (0, 0)
            let zero_off = (radius + y0) * pw + (radius + x0);
            let zero_cost = simd::sad_block_8x8(p_slice, w, &padded[zero_off..], pw) as f32;
            if zero_cost <= 0.0 {
                continue;
            }
            let mut best = zero_cost;
            let mut bdx = 0.0_f32;
            let mut bdy = 0.0_f32;
            let threshold = 0.7 * zero_cost;

            for &(dx, dy) in &shifts[1..] {
                let ny = (r_i + y0 as isize + dy) as usize;
                let nx = (r_i + x0 as isize + dx) as usize;
                let sad = simd::sad_block_8x8(p_slice, w, &padded[ny * pw + nx..], pw) as f32;
                let cost = sad + 0.5 * (dx.abs() + dy.abs()) as f32;
                if cost < best {
                    best = cost;
                    bdx = dx as f32;
                    bdy = dy as f32;
                }
            }

            if best < threshold {
                let mag = (bdx as f64).hypot(bdy as f64);
                if mag >= 1.0 {
                    let fx = bdx as f64;
                    sum_all += fx;
                    cnt_all += 1;
                    if is_cen {
                        sum_cen += fx;
                        cnt_cen += 1;
                    }
                    if is_bot {
                        sum_bot += fx;
                        cnt_bot += 1;
                    }
                }
            }
        }
    }

    let mean_or_nan = |s: f64, c: usize| if c >= 1 { s / c as f64 } else { f64::NAN };
    (
        mean_or_nan(sum_all, cnt_all),
        mean_or_nan(sum_cen, cnt_cen),
        mean_or_nan(sum_bot, cnt_bot),
    )
}

// ── 컷표 읽기 ────────────────────────────────────────────────────────────────

fn cut_time(v: Option<&Value>, where_str: &str) -> Result<f64, String> {
    let val = match v {
        Some(v) if !v.is_null() && !v.is_boolean() => v,
        _ => return Err(format!("컷표 {where_str}의 시작 시각이 없거나 숫자가 아니다")),
    };
    let x = if let Some(n) = val.as_f64() {
        n
    } else if let Some(s) = val.as_str() {
        let trimmed = s.trim();
        if trimmed.is_empty() {
            return Err(format!("컷표 {where_str}의 시작 시각이 없거나 숫자가 아니다"));
        }
        trimmed.parse::<f64>().map_err(|_| {
            let short: String = s.chars().take(40).collect();
            format!("컷표 {where_str}의 시작 시각이 숫자가 아니다: {short}")
        })?
    } else {
        return Err(format!("컷표 {where_str}의 시작 시각이 없거나 숫자가 아니다"));
    };
    if !x.is_finite() || x < 0.0 {
        return Err(format!("컷표 {where_str}의 시작 시각이 0 이상의 유한한 수가 아니다"));
    }
    Ok(x)
}

fn read_cut_table(path: &Path) -> Result<Vec<(String, f64)>, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("컷표 파일을 읽지 못했다 — {e}"))?;
    let clean = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
    let j: Value = serde_json::from_str(clean).map_err(|e| format!("컷표 JSON을 읽지 못했다 — {e}"))?;
    let mut rows: Vec<(String, f64)> = Vec::new();

    if let Some(seq) = j.as_object().and_then(|m| m.get("seq")).and_then(|v| v.as_array()) {
        for (i, r) in seq.iter().enumerate() {
            let arr = r
                .as_array()
                .filter(|a| a.len() >= 2)
                .ok_or_else(|| format!("컷표 seq[{i}] 행 모양이 틀렸다([id, 시작초] 필요)"))?;
            let id = value_to_id(&arr[0]);
            let t = cut_time(Some(&arr[1]), &format!("seq[{i}]"))?;
            rows.push((id, t));
        }
    } else if let Some(detail) = j.as_object().and_then(|m| {
        let has_cuts = m.get("cuts").and_then(|v| v.as_array()).is_some()
            || m.get("컷").and_then(|v| v.as_array()).is_some();
        if !has_cuts {
            m.get("detail").and_then(|v| v.as_array())
        } else {
            None
        }
    }) {
        for (i, r) in detail.iter().enumerate() {
            let obj = r
                .as_object()
                .ok_or_else(|| format!("컷표 detail[{i}] 행이 객체가 아니다"))?;
            let t_val = obj.get("t").or_else(|| obj.get("startSec")).or_else(|| obj.get("start"));
            let id = obj
                .get("cut")
                .filter(|v| !is_falsy_id(v))
                .or_else(|| obj.get("id").filter(|v| !is_falsy_id(v)))
                .map(value_to_id)
                .unwrap_or_else(|| format!("c{}", i + 1));
            rows.push((id, cut_time(t_val, &format!("detail[{i}]"))?));
        }
    } else {
        let lst = if let Some(arr) = j.as_array() {
            Some(arr)
        } else if let Some(obj) = j.as_object() {
            obj.get("cuts")
                .filter(|v| v.is_array())
                .or_else(|| obj.get("컷").filter(|v| v.is_array()))
                .and_then(|v| v.as_array())
        } else {
            None
        };
        let lst = lst.ok_or_else(|| "컷표에 컷 목록(seq · cuts · 컷 · detail)이 없다".to_string())?;
        for (i, r) in lst.iter().enumerate() {
            let obj = r
                .as_object()
                .ok_or_else(|| format!("컷표 {}번째 행이 객체가 아니다", i + 1))?;
            let t_val = obj
                .get("startSec")
                .or_else(|| obj.get("start"))
                .or_else(|| obj.get("시작"))
                .or_else(|| obj.get("at"));
            let id = obj
                .get("id")
                .or_else(|| obj.get("컷"))
                .map(value_to_id)
                .unwrap_or_else(|| format!("c{}", i + 1));
            rows.push((id, cut_time(t_val, &format!("{}번째 행", i + 1))?));
        }
    }

    if rows.is_empty() {
        return Err("컷표에 컷이 하나도 없다".to_string());
    }
    rows.sort_by(|a, b| a.1.total_cmp(&b.1));
    Ok(rows)
}

fn is_falsy_id(v: &Value) -> bool {
    match v {
        Value::Null => true,
        Value::String(s) => s.is_empty(),
        Value::Bool(b) => !b,
        _ => false,
    }
}

fn value_to_id(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

// ── 본 계측 ──────────────────────────────────────────────────────────────────

type Snapshot = (GateResult, ReadInfo, Vec<(usize, usize)>);

fn analyze_snapshot(
    snap: &Path,
    cut_table: Option<&Path>,
    motion_fps: f64,
    max_w: usize,
    flicker_cap: f64,
    display_name: &str,
) -> Result<Snapshot, String> {
    let sha_before = sha256_file(snap)?;
    let info = probe(snap)?;
    let table_rows = match cut_table {
        Some(p) => Some(read_cut_table(p)?),
        None => None,
    };
    let (aw, ah) = analysis_size(info.width, info.height, max_w);
    let scale = aw as f64 / 160.0;
    let native = info.fps.min(flicker_cap);

    let (gray_u8, gray_f32, fst) = read_frames(snap, native, aw, ah)?;
    if sha256_file(snap)? != sha_before {
        return Err(VIDEO_CHANGED.to_string());
    }

    let n = gray_u8.len();
    let duration = if info.duration > 0.0 {
        info.duration
    } else {
        n as f64 / native
    };
    let t: Vec<f64> = (0..n).map(|i| i as f64 / native).collect();

    // 인접 · 한 칸 건너 · 두 칸 건너 L1 차분 (SIMD sad_u8)
    let mut c = vec![0.0_f64; n];
    let mut r1 = vec![f64::NAN; n];
    let mut r2 = vec![f64::NAN; n];
    for i in 1..n {
        c[i] = l1_u8(&gray_u8[i - 1], &gray_u8[i]);
        if i + 1 < n {
            r1[i] = l1_u8(&gray_u8[i - 1], &gray_u8[i + 1]);
        }
        if i + 2 < n {
            r2[i] = l1_u8(&gray_u8[i - 1], &gray_u8[i + 2]);
        }
    }

    let base_at = |i: usize, skip: usize, half: usize| -> f64 {
        let lo = i.saturating_sub(half).max(1);
        let hi = (i + half + 1).min(n);
        let mut vals = Vec::with_capacity(hi.saturating_sub(lo));
        for (k, &value) in c.iter().enumerate().take(hi).skip(lo) {
            if !(i <= k && k < i + skip) {
                vals.push(value);
            }
        }
        median_f64(&vals)
    };

    // 1) 플리커 후보
    let mut flick_cand: Vec<(usize, usize, f64, f64)> = Vec::new();
    let mut i = 1usize;
    while i + 1 < n {
        let thr = FLICKER_MIN_L1.max(4.0 * base_at(i, 3, 12) + 2.0);
        if c[i] >= thr && c[i + 1] >= thr && r1[i] <= FLICKER_RETURN_RATIO * c[i].min(c[i + 1]) {
            flick_cand.push((i, 1, c[i].min(c[i + 1]), r1[i]));
            i += 2;
            continue;
        }
        if i + 2 < n && c[i] >= thr && c[i + 2] >= thr && r2[i] <= FLICKER_RETURN_RATIO * c[i].min(c[i + 2]) {
            flick_cand.push((i, 2, c[i].min(c[i + 2]), r2[i]));
            i += 3;
            continue;
        }
        i += 1;
    }

    let frames_of = |cands: &[(usize, usize, f64, f64)]| -> HashSet<usize> {
        let mut s = HashSet::new();
        for &(i0, ln, _, _) in cands {
            for k in i0..(i0 + ln) {
                s.insert(k);
            }
        }
        s
    };

    // 2) 컷 경계 확정
    let cut_source: &str;
    let cands: Vec<(usize, usize, f64, f64)>;
    let mut bidx: Vec<usize> = Vec::new();
    let cut_ids: Vec<String>;

    if let Some(rows) = table_rows {
        cut_source = "컷표";
        let mut ids: Vec<String> = rows.iter().map(|r| r.0.clone()).collect();
        let mut starts: Vec<f64> = rows.iter().map(|r| r.1).collect();
        if starts[0] > 1e-3 {
            ids.insert(0, "c0".to_string());
            starts.insert(0, 0.0);
        }
        let bt: Vec<f64> = starts[1..].iter().copied().filter(|&tb| tb < duration - 1e-3).collect();
        let k0s: Vec<isize> = bt.iter().map(|&tb| (tb * native).round_ties_even() as isize).collect();
        let m = k0s.len();
        if m > n - 1 {
            return Err(format!("컷표의 컷 경계({m})가 프레임 경계({})보다 많다", n - 1));
        }
        cands = flick_cand
            .iter()
            .copied()
            .filter(|&(i0, ln, _, _)| {
                let lo = i0 as isize - 1;
                let hi = (i0 + ln) as isize + 1;
                k0s.iter().filter(|&&k0| k0 >= lo && k0 <= hi).count() < 2
            })
            .collect();
        let avoid = frames_of(&cands);
        let snap_w = (0.25 * native).round_ties_even() as isize;
        for (j, &k0) in k0s.iter().enumerate() {
            let remaining = (m - 1 - j) as isize;
            let lo_allowed = bidx.last().map(|&x| x as isize + 1).unwrap_or(1);
            let hi_allowed = (n as isize - 1) - remaining;
            let mut lo = lo_allowed.max(k0 - snap_w);
            let mut hi = hi_allowed.min(k0 + snap_w);
            if j > 0 {
                lo = lo.max((k0s[j - 1] + k0).div_euclid(2) + 1);
            }
            if j + 1 < m {
                hi = hi.min((k0 + k0s[j + 1]).div_euclid(2));
            }
            let mut best: Option<usize> = None;
            if lo <= hi {
                for k_i in lo..=hi {
                    let k = k_i as usize;
                    if !avoid.contains(&k)
                        && !avoid.contains(&(k - 1))
                        && c[k] >= 10.0
                        && best.is_none_or(|b| c[k] > c[b])
                    {
                        best = Some(k);
                    }
                }
            }
            let picked = best.unwrap_or_else(|| k0.clamp(lo_allowed, hi_allowed) as usize);
            bidx.push(picked);
        }
        cut_ids = ids.into_iter().take(bidx.len() + 1).collect();
    } else {
        cut_source = "auto";
        cands = flick_cand;
        let avoid = frames_of(&cands);
        let min_gap = ((0.25 * native).round_ties_even() as isize).max(1) as usize;
        for k in 1..n {
            let floor = CUT_MIN_L1.max(5.0 * base_at(k, 1, 12) + 4.0);
            let is_peak = !avoid.contains(&k)
                && !avoid.contains(&(k - 1))
                && c[k] >= floor
                && !(r1[k].is_finite() && r1[k] < 0.6 * c[k])
                && {
                    let lo = k.saturating_sub(2).max(1);
                    let hi = (k + 3).min(n);
                    let mx = c[lo..hi].iter().copied().fold(f64::NEG_INFINITY, f64::max);
                    c[k] >= mx
                };
            if is_peak {
                if let Some(&last) = bidx.last() {
                    if k - last < min_gap {
                        if c[k] > c[last] {
                            *bidx.last_mut().unwrap() = k;
                        }
                        continue;
                    }
                }
                bidx.push(k);
            }
        }
        cut_ids = (0..=bidx.len()).map(|j| format!("c{}", j + 1)).collect();
    }

    let mut cut_starts = Vec::with_capacity(bidx.len() + 1);
    cut_starts.push(0.0);
    for &k in &bidx {
        cut_starts.push(t[k]);
    }
    let mut cut_ends = Vec::with_capacity(cut_starts.len());
    cut_ends.extend_from_slice(&cut_starts[1..]);
    cut_ends.push(duration);

    let cuts: Vec<CutItem> = (0..cut_starts.len())
        .map(|j| CutItem {
            id: cut_ids[j].clone(),
            start_sec: round_n(cut_starts[j], 3),
            end_sec: round_n(cut_ends[j], 3),
            source: cut_source.to_string(),
        })
        .collect();

    let mut seg_of_frame = vec![0usize; n];
    for (j, &k) in bidx.iter().enumerate() {
        for s in &mut seg_of_frame[k..] {
            *s = j + 1;
        }
    }

    let cut_at = |sec: f64| -> String {
        for cu in &cuts {
            if cu.start_sec <= sec && sec < cu.end_sec {
                return cu.id.clone();
            }
        }
        cuts.last().map(|cu| cu.id.clone()).unwrap_or_else(|| "c1".to_string())
    };

    // 플리커 판정
    let mut suspect_flicker = Vec::new();
    let mut flick_kept = Vec::new();
    for &(i0, ln, spike, ret) in &cands {
        let j_ret = (n - 1).min(i0 + ln);
        if seg_of_frame[i0 - 1] != seg_of_frame[j_ret] {
            continue;
        }
        flick_kept.push((i0, ln, spike, ret));
        let mean_in: f64 = fst.luma[i0..i0 + ln].iter().sum::<f64>() / ln as f64;
        let ld = mean_in - (fst.luma[i0 - 1] + fst.luma[j_ret]) * 0.5;
        suspect_flicker.push(FlickerItem {
            kind: "flicker_spike".to_string(),
            start_sec: round_n(t[i0], 3),
            end_sec: round_n(t[i0] + ln as f64 / native, 3),
            cut_id: cut_at(t[i0]),
            severity: if spike >= 25.0 { "P1" } else { "P2" }.to_string(),
            metric: FlickerMetric {
                frames: ln,
                l1_spike: round_n(spike, 2),
                l1_return: round_n(ret, 2),
                luma_delta: round_n(ld, 4),
                ncc: round_n(ncc(&gray_f32[i0 - 1], &gray_f32[i0]), 4),
            },
            reason: format!("컷 내부 {ln}프레임 밝기·구조 스파이크(차분 {spike:.1} → 복귀 {ret:.1})"),
        });
    }
    let flick_frames = frames_of(&flick_kept);

    // 3) 움직임 — motion_fps로 솎아 SIMD 블록 매칭(멀티스레드)
    let step = ((native / motion_fps).round_ties_even() as isize).max(1) as usize;
    let mi: Vec<usize> = (0..n).step_by(step).collect();
    let mfps = native / step as f64;
    let radius = ((6.0 * scale).round_ties_even() as isize).max(4) as usize;
    let thr = 0.75 * scale;

    let mut shifts: Vec<(isize, isize)> = Vec::new();
    let ri = radius as isize;
    for dy in -ri..=ri {
        for dx in -ri..=ri {
            shifts.push((dx, dy));
        }
    }
    shifts.sort_by_key(|&(dx, dy)| (dx.abs() + dy.abs(), dy, dx));

    let pair_count = mi.len().saturating_sub(1);
    let mut dom = vec![f64::NAN; pair_count];
    let mut cen = vec![f64::NAN; pair_count];
    let mut bot = vec![f64::NAN; pair_count];
    let mut mdiff = vec![f64::NAN; pair_count];
    let mut mtime = vec![0.0_f64; pair_count];
    let mut mseg = vec![0usize; pair_count];

    let mut work_pairs: Vec<(usize, usize, usize)> = Vec::with_capacity(pair_count);
    for idx in 0..pair_count {
        let a = mi[idx];
        let b = mi[idx + 1];
        mtime[idx] = t[b];
        mseg[idx] = seg_of_frame[b];
        let bad = seg_of_frame[a] != seg_of_frame[b] || (a..=b).any(|k| flick_frames.contains(&k));
        if !bad {
            mdiff[idx] = l1_u8(&gray_u8[a], &gray_u8[b]);
            work_pairs.push((idx, a, b));
        }
    }

    let threads = thread::available_parallelism()
        .map(|p| p.get())
        .unwrap_or(1)
        .min(8)
        .min(work_pairs.len().max(1));

    if threads <= 1 || work_pairs.len() < 8 {
        for &(idx, a, b) in &work_pairs {
            let (d, ce, bo) = flow_region_simd(&gray_u8[a], &gray_f32[a], &gray_u8[b], aw, ah, radius, &shifts);
            dom[idx] = d;
            cen[idx] = ce;
            bot[idx] = bo;
        }
    } else {
        let chunk_sz = work_pairs.len().div_ceil(threads);
        let results: Vec<Vec<(usize, f64, f64, f64)>> = thread::scope(|s| {
            let mut handles = Vec::new();
            for chunk in work_pairs.chunks(chunk_sz) {
                let gray_u8_ref = &gray_u8;
                let gray_f32_ref = &gray_f32;
                let shifts_ref = &shifts;
                handles.push(s.spawn(move || {
                    let mut out = Vec::with_capacity(chunk.len());
                    for &(idx, a, b) in chunk {
                        let (d, ce, bo) = flow_region_simd(
                            &gray_u8_ref[a],
                            &gray_f32_ref[a],
                            &gray_u8_ref[b],
                            aw,
                            ah,
                            radius,
                            shifts_ref,
                        );
                        out.push((idx, d, ce, bo));
                    }
                    out
                }));
            }
            handles.into_iter().map(|h| h.join().unwrap_or_default()).collect()
        });
        for chunk_res in results {
            for (idx, d, ce, bo) in chunk_res {
                dom[idx] = d;
                cen[idx] = ce;
                bot[idx] = bo;
            }
        }
    }

    let mut suspect_motion: Vec<MotionItem> = Vec::new();
    let win_w = ((0.75 * mfps).round_ties_even() as isize).max(2) as usize;

    // 3-a) 급반전
    let mut k = win_w;
    while k + win_w <= dom.len() {
        let seg0 = mseg[k - win_w];
        let same_seg = mseg[k - win_w..k + win_w].iter().all(|&s| s == seg0);
        if same_seg {
            let bv: Vec<f64> = dom[k - win_w..k].iter().copied().filter(|x| !x.is_nan()).collect();
            let av: Vec<f64> = dom[k..k + win_w].iter().copied().filter(|x| !x.is_nan()).collect();
            if (bv.len() as f64) >= 0.75 * win_w as f64 && (av.len() as f64) >= 0.75 * win_w as f64 {
                let mb = median_f64(&bv);
                let ma = median_f64(&av);
                let smb = np_sign(mb);
                let sma = np_sign(ma);
                let cons_b = bv.iter().filter(|&&x| np_sign(x) == smb).count() as f64 / bv.len() as f64 >= 0.8;
                let cons_a = av.iter().filter(|&&x| np_sign(x) == sma).count() as f64 / av.len() as f64 >= 0.8;
                if mb.abs() >= thr && ma.abs() >= thr && smb != sma && cons_b && cons_a {
                    let tk = mtime[k - 1];
                    let sj = mseg[k];
                    let s0 = cuts[sj].start_sec;
                    let s1 = cuts[sj].end_sec;
                    suspect_motion.push(MotionItem {
                        kind: "direction_reversal".to_string(),
                        start_sec: round_n(s0.max(tk - 0.5), 3),
                        end_sec: round_n(s1.min(tk + 0.5), 3),
                        cut_id: cuts[sj].id.clone(),
                        severity: if mb.abs().min(ma.abs()) >= 3.0 * thr { "P0" } else { "P1" }.to_string(),
                        metric: serde_json::json!({
                            "beforeDx": round_n(mb, 3),
                            "afterDx": round_n(ma, 3),
                            "unit": format!("px/frame@{aw}w·{}fps", fmt_g2(mfps)),
                        }),
                        reason: format!(
                            "한 컷 안에서 지배적 수평 이동이 {} → {} 방향으로 뒤집힘",
                            if mb > 0.0 { "오른쪽" } else { "왼쪽" },
                            if ma > 0.0 { "오른쪽" } else { "왼쪽" },
                        ),
                    });
                    k += win_w;
                    continue;
                }
            }
        }
        k += 1;
    }

    // 3-b) 발·몸통 부호 어긋남(문워크)
    let need = ((1.0 * mfps).ceil() as isize).max(2) as usize;
    let mut run: Vec<usize> = Vec::new();
    for k in 0..=cen.len() {
        let ok = k < cen.len()
            && !cen[k].is_nan()
            && !bot[k].is_nan()
            && cen[k].abs() >= thr
            && bot[k].abs() >= thr
            && np_sign(cen[k]) != np_sign(bot[k])
            && (run.is_empty() || mseg[k] == mseg[run[0]]);
        if ok {
            run.push(k);
            continue;
        }
        if run.len() >= need {
            let sj = mseg[run[0]];
            let mean_c = run.iter().map(|&idx| cen[idx]).sum::<f64>() / run.len() as f64;
            let mean_b = run.iter().map(|&idx| bot[idx]).sum::<f64>() / run.len() as f64;
            suspect_motion.push(MotionItem {
                kind: "foot_body_mismatch".to_string(),
                start_sec: round_n(mtime[run[0]] - 1.0 / mfps, 3),
                end_sec: round_n(mtime[*run.last().unwrap()], 3),
                cut_id: cuts[sj].id.clone(),
                severity: "P1".to_string(),
                metric: serde_json::json!({
                    "centerDx": round_n(mean_c, 3),
                    "bottomDx": round_n(mean_b, 3),
                }),
                reason: "하단(발·지면)과 중앙(몸통) 수평 흐름이 반대 방향 — 거꾸로 걷기·문워크 의심".to_string(),
            });
        }
        run.clear();
    }

    // 3-c) 굳음(freeze)
    let need_f = ((FREEZE_MIN_SEC * mfps).ceil() as isize).max(2) as usize;
    let mut k = 0usize;
    while k < mdiff.len() {
        if !mdiff[k].is_nan() && mdiff[k] < STILL_DIFF {
            let mut e = k;
            while e + 1 < mdiff.len()
                && !mdiff[e + 1].is_nan()
                && mdiff[e + 1] < STILL_DIFF
                && mseg[e + 1] == mseg[k]
            {
                e += 1;
            }
            if e - k + 1 >= need_f {
                let seg_k = mseg[k];
                let has_before = (0..k).any(|x| mseg[x] == seg_k && !mdiff[x].is_nan() && mdiff[x] > MOVING_DIFF);
                let has_after = (e + 1..mdiff.len()).any(|x| mseg[x] == seg_k && !mdiff[x].is_nan() && mdiff[x] > MOVING_DIFF);
                if has_before && has_after {
                    let dsec = (e - k + 1) as f64 / mfps;
                    let mean_d = mdiff[k..=e].iter().sum::<f64>() / (e - k + 1) as f64;
                    suspect_motion.push(MotionItem {
                        kind: "freeze".to_string(),
                        start_sec: round_n(mtime[k] - 1.0 / mfps, 3),
                        end_sec: round_n(mtime[e], 3),
                        cut_id: cuts[seg_k].id.clone(),
                        severity: if dsec >= 2.0 { "P1" } else { "P2" }.to_string(),
                        metric: serde_json::json!({
                            "durationSec": round_n(dsec, 3),
                            "meanDiff": round_n(mean_d, 4),
                        }),
                        reason: format!("앞뒤로 움직이던 컷 안에서 {dsec:.1}초 동안 프레임 차분이 거의 0"),
                    });
                }
            }
            k = e + 1;
            continue;
        }
        k += 1;
    }
    suspect_motion.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));

    // 4) 컷 경계 색 연속성
    let mean_stat = |arr: &[f64], idxs: &[usize]| -> f64 {
        idxs.iter().map(|&x| arr[x]).sum::<f64>() / idxs.len() as f64
    };
    let mut suspect_color = Vec::new();
    let mut strip_pairs = Vec::new();
    for (j, &k) in bidx.iter().enumerate() {
        let prev_lo = if j == 0 { 0 } else { bidx[j - 1] };
        let nxt_hi = if j + 1 < bidx.len() { bidx[j + 1] } else { n };
        let prev_idx: Vec<usize> = (prev_lo..k).rev().filter(|x| !flick_frames.contains(x)).take(3).collect();
        let next_idx: Vec<usize> = (k..nxt_hi).filter(|x| !flick_frames.contains(x)).take(3).collect();
        if prev_idx.is_empty() || next_idx.is_empty() {
            continue;
        }
        let d_black = mean_stat(&fst.black, &next_idx) - mean_stat(&fst.black, &prev_idx);
        let d_luma = mean_stat(&fst.luma, &next_idx) - mean_stat(&fst.luma, &prev_idx);
        let d_temp = mean_stat(&fst.temp, &next_idx) - mean_stat(&fst.temp, &prev_idx);
        let d_sat = mean_stat(&fst.sat, &next_idx) - mean_stat(&fst.sat, &prev_idx);

        let val_of = |key: &str| match key {
            "lumaDelta" => d_luma,
            "blackLevelDelta" => d_black,
            "tempShift" => d_temp,
            "satDelta" => d_sat,
            _ => 0.0,
        };
        let mut over: Vec<String> = Vec::new();
        let mut over_labels: Vec<&str> = Vec::new();
        let mut severe = false;
        for &(key, lim, label) in &COLOR_LIMITS {
            let dv = val_of(key).abs();
            if dv >= lim {
                over.push(key.to_string());
                over_labels.push(label);
                if dv >= 1.75 * lim {
                    severe = true;
                }
            }
        }
        if over.is_empty() {
            continue;
        }
        suspect_color.push(ColorJumpItem {
            boundary_sec: round_n(t[k], 3),
            from_cut: cuts[j].id.clone(),
            to_cut: cuts[j + 1].id.clone(),
            black_level_delta: round_n(d_black, 4),
            luma_delta: round_n(d_luma, 4),
            temp_shift: round_n(d_temp, 4),
            sat_delta: round_n(d_sat, 4),
            severity: if severe { "P1" } else { "P2" }.to_string(),
            exceeded: over,
            reason: format!("컷 경계 {} 튐", over_labels.join("·")),
        });
        strip_pairs.push((prev_idx[0], next_idx[0]));
    }

    // 집중 구간 병합
    let mut wins: Vec<(f64, f64, String)> = Vec::new();
    for m in &suspect_motion {
        wins.push(((m.start_sec - 0.5).max(0.0), (m.end_sec + 0.5).min(duration), m.kind.clone()));
    }
    for f in &suspect_flicker {
        wins.push(((f.start_sec - 0.5).max(0.0), (f.end_sec + 0.5).min(duration), f.kind.clone()));
    }
    for cj in &suspect_color {
        wins.push((
            (cj.boundary_sec - 0.75).max(0.0),
            (cj.boundary_sec + 0.75).min(duration),
            "color_jump".to_string(),
        ));
    }
    wins.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.total_cmp(&b.1)).then_with(|| a.2.cmp(&b.2)));
    let mut merged: Vec<(f64, f64, Vec<String>)> = Vec::new();
    for (a, b, r) in wins {
        if let Some(last) = merged.last_mut() {
            if a <= last.1 {
                if b > last.1 {
                    last.1 = b;
                }
                if !last.2.contains(&r) {
                    last.2.push(r);
                }
                continue;
            }
        }
        merged.push((a, b, vec![r]));
    }
    let focus: Vec<FocusWindow> = merged
        .into_iter()
        .map(|(a, b, r)| FocusWindow {
            start_sec: round_n(a, 3),
            end_sec: round_n(b, 3),
            reason: r.join("+"),
        })
        .collect();

    let pass = suspect_motion.is_empty() && suspect_flicker.is_empty() && suspect_color.is_empty();
    let engine = if simd::has_simd() {
        "rust-simd-blockmatch"
    } else {
        "rust-blockmatch"
    };

    let result = GateResult {
        schema: SCHEMA.to_string(),
        video: display_name.to_string(),
        video_sha256: sha_before.clone(),
        duration_sec: round_n(duration, 3),
        fps: round_n(mfps, 3),
        source_fps: round_n(info.fps, 3),
        flicker_fps: round_n(native, 3),
        analysis_size: [aw, ah],
        engine: engine.to_string(),
        has_audio: info.has_audio,
        cuts,
        suspect_motion: suspect_motion.clone(),
        suspect_flicker: suspect_flicker.clone(),
        suspect_color_jumps: suspect_color.clone(),
        summary: Summary {
            motion_count: suspect_motion.len(),
            flicker_count: suspect_flicker.len(),
            color_jump_count: suspect_color.len(),
            pass,
            focus_windows: focus,
        },
        comparison_image: None,
    };

    Ok((
        result,
        ReadInfo {
            rate: native,
            aw,
            ah,
            video_sha256: sha_before,
        },
        strip_pairs,
    ))
}

fn atomic_write_bytes(path: &Path, data: &[u8]) -> Result<(), String> {
    let tmp = PathBuf::from(format!("{}.{}.tmp", path.display(), std::process::id()));
    let write_res = (|| -> Result<(), String> {
        fs::write(&tmp, data).map_err(|e| format!("임시 파일 쓰기 실패: {e}"))?;
        fs::rename(&tmp, path).map_err(|e| format!("파일 원자 교체 실패: {e}"))?;
        Ok(())
    })();
    if tmp.exists() {
        let _ = fs::remove_file(&tmp);
    }
    write_res
}

fn rand_hex8() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id() as u128;
    let mixed = (nanos ^ (pid << 32) ^ 0x9E37_79B9_7F4A_7C15).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    format!("{:08x}", (mixed as u32))
}

fn upscale2x_rgb24(src: &[u8], w: usize, h: usize) -> Vec<u8> {
    let dw = w * 2;
    let dh = h * 2;
    let mut out = vec![0u8; dw * dh * 3];
    for y in 0..h {
        let srow = &src[y * w * 3..(y + 1) * w * 3];
        let drow0 = (2 * y) * dw * 3;
        let drow1 = (2 * y + 1) * dw * 3;
        for x in 0..w {
            let p = &srow[x * 3..x * 3 + 3];
            let o0 = drow0 + 2 * x * 3;
            out[o0..o0 + 3].copy_from_slice(p);
            out[o0 + 3..o0 + 6].copy_from_slice(p);
        }
        let row_bytes = dw * 3;
        out.copy_within(drow0..drow0 + row_bytes, drow1);
    }
    out
}

fn write_strip(dest_path: &Path, snap: &Path, read_info: &ReadInfo, pairs: &[(usize, usize)]) -> Result<(), String> {
    let pairs = &pairs[..pairs.len().min(8)];
    let mut idxs = Vec::with_capacity(pairs.len() * 2);
    for &(a, b) in pairs {
        idxs.push(a);
        idxs.push(b);
    }
    let frames = read_selected_frames(snap, read_info.rate, read_info.aw, read_info.ah, &idxs)?;
    let w = read_info.aw * 2;
    let h = read_info.ah * 2;
    let gap = 4usize;
    let total_w = 2 * w + gap;
    let total_h = pairs.len() * h + pairs.len().saturating_sub(1) * gap;
    let mut img = vec![255u8; total_w * total_h * 3];

    for (pi, &(a, b)) in pairs.iter().enumerate() {
        let fa = upscale2x_rgb24(&frames[&a], read_info.aw, read_info.ah);
        let fb = upscale2x_rgb24(&frames[&b], read_info.aw, read_info.ah);
        let y_off = pi * (h + gap);
        for row in 0..h {
            let dst_base = (y_off + row) * total_w * 3;
            let src_base = row * w * 3;
            img[dst_base..dst_base + w * 3].copy_from_slice(&fa[src_base..src_base + w * 3]);
            let right_base = dst_base + (w + gap) * 3;
            img[right_base..right_base + w * 3].copy_from_slice(&fb[src_base..src_base + w * 3]);
        }
    }

    let enc_tmp = PathBuf::from(format!("{}.{}.enc.jpg", dest_path.display(), std::process::id()));
    let res = (|| -> Result<(), String> {
        let args = vec![
            "-v".into(),
            "error".into(),
            "-nostdin".into(),
            "-y".into(),
            "-f".into(),
            "rawvideo".into(),
            "-pix_fmt".into(),
            "rgb24".into(),
            "-s".into(),
            format!("{total_w}x{total_h}"),
            "-i".into(),
            "pipe:0".into(),
            "-frames:v".into(),
            "1".into(),
            "-q:v".into(),
            "3".into(),
            enc_tmp.to_string_lossy().into_owned(),
        ];
        let (code, _out, stderr) = run_capture_with_timeout(
            "ffmpeg",
            &args,
            Some(&img),
            ffmpeg_timeout_sec(),
            "비교 띠 JPG 쓰기",
        )?;
        if code != 0 || !enc_tmp.exists() {
            return Err(format!("비교 띠 JPG 쓰기 실패 — {}", last_line(&stderr)));
        }
        fs::rename(&enc_tmp, dest_path).map_err(|e| format!("비교 띠 임시 교체 실패: {e}"))?;
        Ok(())
    })();
    if enc_tmp.exists() {
        let _ = fs::remove_file(&enc_tmp);
    }
    res
}

// ── CLI 파싱 및 실행 ─────────────────────────────────────────────────────────

pub fn parse_args(args: &[String]) -> Result<Options, String> {
    let mut video: Option<PathBuf> = None;
    let mut cut_table: Option<PathBuf> = None;
    let mut out_dir: Option<PathBuf> = None;
    let mut json = false;
    let mut motion_fps = 8.0_f64;
    let mut max_w = 160usize;
    let mut flicker_cap = FLICKER_FPS_CAP;

    let need_val = |i: usize, name: &str| -> Result<&str, String> {
        match args.get(i + 1) {
            Some(v) if !v.is_empty() && !v.starts_with("--") => Ok(v.as_str()),
            _ => Err(format!("{name} 뒤에 값이 없다 — {USAGE}")),
        }
    };
    let need_num = |i: usize, name: &str| -> Result<f64, String> {
        let v = need_val(i, name)?;
        let x: f64 = v.parse().map_err(|_| {
            let short: String = v.chars().take(40).collect();
            format!("{name} 값이 숫자가 아니다: {short}")
        })?;
        if !x.is_finite() || x <= 0.0 {
            return Err(format!("{name} 값은 0보다 큰 수여야 한다"));
        }
        Ok(x)
    };

    let mut i = 0usize;
    while i < args.len() {
        let a = args[i].as_str();
        match a {
            "--컷표" => {
                cut_table = Some(PathBuf::from(need_val(i, a)?));
                i += 2;
            }
            "--밖" => {
                out_dir = Some(PathBuf::from(need_val(i, a)?));
                i += 2;
            }
            "--json" => {
                json = true;
                i += 1;
            }
            "--fps" => {
                motion_fps = need_num(i, a)?.max(1.0);
                i += 2;
            }
            "--해상도" => {
                max_w = if need_num(i, a)? >= 320.0 { 320 } else { 160 };
                i += 2;
            }
            "--플리커fps" => {
                flicker_cap = need_num(i, a)?.max(4.0);
                i += 2;
            }
            other if other.starts_with("--") => return Err(format!("모르는 인자 {other}")),
            other => {
                if video.is_some() {
                    return Err("영상은 하나만 받는다".to_string());
                }
                video = Some(PathBuf::from(other));
                i += 1;
            }
        }
    }

    let video = video.ok_or_else(|| format!("영상 파일이 없다 — {USAGE}"))?;
    Ok(Options {
        video,
        cut_table,
        out_dir,
        json,
        motion_fps,
        max_w,
        flicker_cap,
    })
}

pub fn run(args: &[String]) -> Result<i32, String> {
    let o = parse_args(args)?;
    if !o.video.is_file() {
        return Err(format!("영상 파일이 없다 — {USAGE}"));
    }
    if let Some(ref ct) = o.cut_table {
        if !ct.is_file() {
            return Err("컷표 파일이 없다".to_string());
        }
    }

    let display_name = o
        .video
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "video.mp4".to_string());

    // GA8: 불변 스냅샷 단 한 번 복사 — 해시 · probe · 프레임 · 비교 띠 모두 스냅샷에서만 읽는다
    let tmpdir = tempfile::Builder::new()
        .prefix("synk-mc-snap-")
        .tempdir()
        .map_err(|e| format!("임시 폴더 생성 실패: {e}"))?;
    let ext = o
        .video
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    let snap = tmpdir.path().join(format!("snap{ext}"));
    fs::copy(&o.video, &snap).map_err(|e| format!("스냅샷 복사 실패: {e}"))?;

    let (mut result, read_info, pairs) = analyze_snapshot(
        &snap,
        o.cut_table.as_deref(),
        o.motion_fps,
        o.max_w,
        o.flicker_cap,
        &display_name,
    )?;

    let mut tmp_strip: Option<PathBuf> = None;
    let mut final_strip: Option<PathBuf> = None;

    let finalize_res = (|| -> Result<(), String> {
        if let Some(ref out_dir) = o.out_dir {
            fs::create_dir_all(out_dir).map_err(|e| format!("출력 폴더 생성 실패: {e}"))?;
            if !pairs.is_empty() {
                let strip = out_dir.join("색경계_비교.jpg");
                let ts = PathBuf::from(format!(
                    "{}.tmp-{}-{}",
                    strip.display(),
                    std::process::id(),
                    rand_hex8()
                ));
                tmp_strip = Some(ts.clone());
                final_strip = Some(strip);
                write_strip(&ts, &snap, &read_info, &pairs)?;
                result.comparison_image = Some("색경계_비교.jpg".to_string());
            }
        }
        // GA8 최종 확인: 원본 영상의 SHA-256이 스냅샷과 다르면 아무것도 봉인하지 않고 종료 2
        if sha256_file(&o.video)? != read_info.video_sha256 {
            return Err(VIDEO_CHANGED.to_string());
        }
        if let (Some(ts), Some(dest)) = (tmp_strip.take(), final_strip.take()) {
            fs::rename(&ts, &dest).map_err(|e| format!("색경계_비교.jpg 원자 교체 실패: {e}"))?;
        }
        Ok(())
    })();

    if let Some(ts) = tmp_strip {
        if ts.exists() {
            let _ = fs::remove_file(&ts);
        }
    }
    finalize_res?;
    drop(tmpdir);

    if let Some(ref out_dir) = o.out_dir {
        let mut pretty = serde_json::to_string_pretty(&result).map_err(|e| format!("JSON 직렬화 실패: {e}"))?;
        pretty.push('\n');
        atomic_write_bytes(&out_dir.join("결과.json"), pretty.as_bytes())?;
    }

    if o.json {
        let line = serde_json::to_string(&result).map_err(|e| format!("JSON 직렬화 실패: {e}"))?;
        println!("{line}");
    } else {
        let s = &result.summary;
        println!(
            "{} {} — 움직임 {} · 플리커 {} · 색 튐 {} ({})",
            if s.pass { "통과" } else { "의심" },
            result.video,
            s.motion_count,
            s.flicker_count,
            s.color_jump_count,
            result.engine
        );
        for w in &s.focus_windows {
            println!("  {:.2}–{:.2}초 {}", w.start_sec, w.end_sec, w.reason);
        }
    }

    Ok(if result.summary.pass { 0 } else { 1 })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cut_table_parses_all_four_formats_and_rejects_bad() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("seq.json");
        fs::write(&p, "\u{FEFF}{\"seq\":[[\"a\",0],[\"b\",1.5]]}").unwrap();
        assert_eq!(read_cut_table(&p).unwrap(), vec![("a".into(), 0.0), ("b".into(), 1.5)]);

        let p2 = tmp.path().join("detail.json");
        fs::write(&p2, "{\"detail\":[{\"cut\":\"C2\",\"t\":2},{\"cut\":\"C1\",\"t\":0}]}").unwrap();
        assert_eq!(read_cut_table(&p2).unwrap(), vec![("C1".into(), 0.0), ("C2".into(), 2.0)]);

        let p3 = tmp.path().join("bad.json");
        fs::write(&p3, "[{\"id\":\"A\",\"startSec\":0},{\"id\":\"B\"}]").unwrap();
        assert!(read_cut_table(&p3).unwrap_err().contains("시작 시각이 없거나 숫자가 아니다"));

        let p4 = tmp.path().join("empty.json");
        fs::write(&p4, "{\"detail\":[]}").unwrap();
        assert!(read_cut_table(&p4).unwrap_err().contains("컷이 하나도 없다"));
    }

    #[test]
    fn analysis_size_and_fmt_g2_match_python() {
        assert_eq!(analysis_size(1920, 1080, 160), (160, 90));
        assert_eq!(analysis_size(320, 180, 160), (160, 90));
        assert_eq!(analysis_size(1080, 1920, 160), (50, 90));
        assert_eq!(fmt_g2(8.0), "8");
        assert_eq!(fmt_g2(7.5), "7.5");
        assert_eq!(fmt_g2(12.0), "12");
    }

    #[test]
    fn parse_args_rejects_missing_and_invalid_values() {
        assert!(parse_args(&["a.mp4".into(), "--컷표".into()]).unwrap_err().contains("뒤에 값이 없다"));
        assert!(parse_args(&["a.mp4".into(), "--밖".into(), "--json".into()]).unwrap_err().contains("뒤에 값이 없다"));
        assert!(parse_args(&["a.mp4".into(), "--fps".into(), "abc".into()]).unwrap_err().contains("숫자가 아니다"));
    }
}
