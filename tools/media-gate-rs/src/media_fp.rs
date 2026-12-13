//! 미디어 지문(tools/미디어지문.js + tools/오마주.js 시각·음향·probe·SHA-256) 병렬 + SIMD 고속 추출기.
//!
//! 사용:
//!   synk-media-gate media-fp <영상.mp4> [--no-lufs]
//!
//! 5개 작업(스트리밍 SHA-256, ffprobe, 10fps 54x96 gray rawvideo, 16kHz mono s16le PCM, ebur128 LUFS)을
//! 병렬 스레드에서 동시에 실행하고, SIMD 커널(`sad_u8`, `pcm_s16le_energy_peak`)로 계산해
//! `미디어지문.js`의 `{ 파일해시, probe, 시각, 음향, pcm길이초 }` JSON을 stdout으로 출력한다.

use crate::motion_color::{hide_window, last_line, sha256_file};
use crate::simd;
use serde::Serialize;
use serde_json::Value;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;

const W: usize = 54;
const H: usize = 96;
const FRAME_PIXELS: usize = W * H; // 5184
const FPS: f64 = 10.0;
const SR: usize = 16000;

// 오마주.js 시각 컷 · 박자 상수
const CUT: f64 = 0.55;
const FLAT: f64 = 6.0;
const FLAT_JUMP: f64 = 40.0;
const MIN_GAP: f64 = 0.2;
const BEAT_LAG: usize = 3;
const BEAT_MIN: f64 = 0.02;
const BEAT_K: f64 = 2.5;
const BEAT_GAP: f64 = 0.5;

// 미디어지문.js 음향 상수
const SILENCE_DB: f64 = -38.0;
const SILENCE_BIN_SEC: f64 = 0.25;
const SILENCE_MIN_SEC: f64 = 0.3;

#[derive(Debug, Clone, Serialize)]
pub struct ProbeOut {
    pub 길이초: f64,
    pub 폭: Option<i64>,
    pub 높이: Option<i64>,
    pub fps: Option<f64>,
    pub 오디오있음: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct VisualOut {
    pub 컷: Vec<f64>,
    pub 박자: Vec<f64>,
    pub 컷수: usize,
    pub 컷간격중앙초: Option<f64>,
    pub 첫컷초: Option<f64>,
    #[serde(rename = "첫0_1초차이")]
    pub 첫0_1초차이: Option<f64>,
    #[serde(rename = "첫0_2초차이")]
    pub 첫0_2초차이: Option<f64>,
    pub 첫3초평균변화: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SilenceSpan {
    pub 시작: f64,
    pub 끝: f64,
    pub 길이: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioOut {
    #[serde(rename = "음량LUFS")]
    pub 음량_lufs: Option<f64>,
    #[serde(rename = "봉우리dBFS")]
    pub 봉우리_dbfs: Option<f64>,
    pub 구간에너지1초: Vec<f64>,
    pub 무음구간: Vec<SilenceSpan>,
    pub 무음비율: Option<f64>,
    pub 최장단조구간초: Option<f64>,
    pub 단조구간: Vec<Value>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MediaFpOut {
    pub 파일해시: String,
    pub probe: ProbeOut,
    pub 시각: VisualOut,
    pub 음향: AudioOut,
    pub pcm길이초: Option<f64>,
}

/// JS `Math.round(x * 10**n) / 10**n`과 완전 동일(음수 .5도 +∞ 방향 반올림).
#[inline]
fn js_round(x: f64, digits: i32) -> Option<f64> {
    if !x.is_finite() {
        return None;
    }
    let factor = 10_f64.powi(digits);
    let r = (x * factor + 0.5).floor() / factor;
    Some(if r == 0.0 { 0.0 } else { r })
}

#[inline]
fn db_of(rms: f64) -> f64 {
    if rms > 0.0 {
        20.0 * rms.log10()
    } else {
        -100.0
    }
}

fn median_opt(vals: &[f64]) -> Option<f64> {
    let mut s: Vec<f64> = vals.iter().copied().filter(|x| x.is_finite()).collect();
    if s.is_empty() {
        return None;
    }
    s.sort_by(|a, b| a.total_cmp(b));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        Some(s[m])
    } else {
        Some((s[m - 1] + s[m]) * 0.5)
    }
}

fn run_pipe_bytes(program: &str, args: &[String]) -> Result<(i32, Vec<u8>, String), String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| format!("{program} 실행 실패: {e}"))?;
    let mut out_pipe = child.stdout.take().ok_or_else(|| format!("{program} stdout 없음"))?;
    let mut err_pipe = child.stderr.take().ok_or_else(|| format!("{program} stderr 없음"))?;

    let err_t = thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = err_pipe.read_to_end(&mut buf);
        buf
    });
    let mut stdout = Vec::new();
    let _ = out_pipe.read_to_end(&mut stdout);
    let status = child.wait().map_err(|e| format!("{program} 대기 실패: {e}"))?;
    let stderr = String::from_utf8_lossy(&err_t.join().unwrap_or_default()).into_owned();
    Ok((status.code().unwrap_or(-1), stdout, stderr))
}

fn run_probe(file: &Path) -> Result<ProbeOut, String> {
    let args = vec![
        "-v".into(),
        "error".into(),
        "-show_entries".into(),
        "stream=codec_type,width,height,avg_frame_rate:format=duration".into(),
        "-of".into(),
        "json".into(),
        file.to_string_lossy().into_owned(),
    ];
    let (code, stdout, stderr) = run_pipe_bytes("ffprobe", &args)?;
    let info: Option<Value> = serde_json::from_slice(&stdout).ok();
    let dur = info
        .as_ref()
        .and_then(|j| j.get("format"))
        .and_then(|f| f.get("duration"))
        .and_then(|d| {
            d.as_f64()
                .or_else(|| d.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
        })
        .unwrap_or(f64::NAN);
    if code != 0 || dur.is_nan() || dur <= 0.0 {
        return Err(format!("ffprobe로 길이를 못 읽었다: {}", stderr.trim()));
    }
    let streams = info
        .as_ref()
        .and_then(|j| j.get("streams"))
        .and_then(|s| s.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let v = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("video"));
    let has_audio = streams
        .iter()
        .any(|s| s.get("codec_type").and_then(|t| t.as_str()) == Some("audio"));

    let width = v.and_then(|s| s.get("width")).and_then(|x| x.as_i64());
    let height = v.and_then(|s| s.get("height")).and_then(|x| x.as_i64());
    let fps = v
        .and_then(|s| s.get("avg_frame_rate"))
        .and_then(|x| x.as_str())
        .and_then(|rate| {
            let (ns, ds) = rate.split_once('/')?;
            let n: f64 = ns.trim().parse().ok()?;
            let d: f64 = ds.trim().parse().ok()?;
            if d != 0.0 && n.is_finite() && d.is_finite() {
                js_round(n / d, 2)
            } else {
                None
            }
        });

    Ok(ProbeOut {
        길이초: js_round(dur, 2).unwrap_or(dur),
        폭: width,
        높이: height,
        fps,
        오디오있음: has_audio,
    })
}

fn read_visual_raw(file: &Path) -> Result<Vec<u8>, String> {
    let args = vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        file.to_string_lossy().into_owned(),
        "-vf".into(),
        format!("fps={},scale={W}:{H},format=gray", FPS as usize),
        "-f".into(),
        "rawvideo".into(),
        "-".into(),
    ];
    let (code, stdout, stderr) = run_pipe_bytes("ffmpeg", &args)?;
    if code != 0 {
        return Err(format!("ffmpeg 실패(장면 읽기): {}", last_line(&stderr)));
    }
    Ok(stdout)
}

fn read_pcm_s16le(file: &Path) -> Option<Vec<i16>> {
    let args = vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        file.to_string_lossy().into_owned(),
        "-vn".into(),
        "-ac".into(),
        "1".into(),
        "-ar".into(),
        SR.to_string(),
        "-f".into(),
        "s16le".into(),
        "-".into(),
    ];
    let (code, stdout, _stderr) = run_pipe_bytes("ffmpeg", &args).ok()?;
    if code != 0 || stdout.len() < 2 {
        return None;
    }
    let n = stdout.len() / 2;
    let mut samples = Vec::with_capacity(n);
    for chunk in stdout.as_chunks::<2>().0 {
        samples.push(i16::from_le_bytes([chunk[0], chunk[1]]));
    }
    Some(samples)
}

fn parse_ebur128_i_lufs(stderr: &str) -> Option<f64> {
    let bytes = stderr.as_bytes();
    let mut last: Option<f64> = None;
    let mut pos = 0usize;
    while let Some(idx) = stderr[pos..].find("I:") {
        let mut i = pos + idx + 2;
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let start = i;
        if i < bytes.len() && bytes[i] == b'-' {
            i += 1;
        }
        let d_start = i;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i > d_start {
            if i < bytes.len() && bytes[i] == b'.' {
                let frac_start = i + 1;
                let mut j = frac_start;
                while j < bytes.len() && bytes[j].is_ascii_digit() {
                    j += 1;
                }
                if j > frac_start {
                    i = j;
                }
            }
            if stderr[i..].starts_with(" LUFS") {
                if let Ok(v) = stderr[start..i].parse::<f64>() {
                    if v.is_finite() {
                        last = Some(v);
                    }
                }
            }
        }
        pos = pos + idx + 2;
    }
    last
}

fn measure_ebur128_lufs(file: &Path) -> Option<f64> {
    let args = vec![
        "-hide_banner".into(),
        "-nostats".into(),
        "-i".into(),
        file.to_string_lossy().into_owned(),
        "-vn".into(),
        "-af".into(),
        "ebur128=peak=true".into(),
        "-f".into(),
        "null".into(),
        "-".into(),
    ];
    let (_code, _out, stderr) = run_pipe_bytes("ffmpeg", &args).ok()?;
    parse_ebur128_i_lufs(&stderr)
}

// ── 시각 지표 (오마주.js framesFromRaw · cutStarts · beatTimes + SIMD sad_u8) ─

struct NormFrame {
    z: Vec<f64>,
    flat: bool,
    mean: f64,
}

fn frames_from_raw(raw: &[u8]) -> Vec<NormFrame> {
    let count = raw.len() / FRAME_PIXELS;
    let mut out = Vec::with_capacity(count);
    for f in 0..count {
        let v = &raw[f * FRAME_PIXELS..(f + 1) * FRAME_PIXELS];
        let mut m = 0.0_f64;
        for &x in v {
            m += x as f64;
        }
        m /= FRAME_PIXELS as f64;
        let mut s = 0.0_f64;
        for &x in v {
            let d = x as f64 - m;
            s += d * d;
        }
        s = (s / FRAME_PIXELS as f64).sqrt();
        let flat = s < FLAT;
        let z = if flat {
            Vec::new()
        } else {
            let inv_s = 1.0 / s;
            v.iter().map(|&x| (x as f64 - m) * inv_s).collect()
        };
        out.push(NormFrame { z, flat, mean: m });
    }
    out
}

#[inline]
fn dot_f64(a: &[f64], b: &[f64]) -> f64 {
    let mut s0 = 0.0_f64;
    let mut s1 = 0.0_f64;
    let mut s2 = 0.0_f64;
    let mut s3 = 0.0_f64;
    let n = a.len();
    let mut i = 0;
    while i + 4 <= n {
        s0 += a[i] * b[i];
        s1 += a[i + 1] * b[i + 1];
        s2 += a[i + 2] * b[i + 2];
        s3 += a[i + 3] * b[i + 3];
        i += 4;
    }
    let mut total = (s0 + s1) + (s2 + s3);
    while i < n {
        total += a[i] * b[i];
        i += 1;
    }
    total
}

fn is_cut(a: &NormFrame, b: &NormFrame) -> bool {
    if a.flat || b.flat {
        return a.flat != b.flat || (a.mean - b.mean).abs() > FLAT_JUMP;
    }
    dot_f64(&a.z, &b.z) / (FRAME_PIXELS as f64) < CUT
}

fn cut_starts(list: &[NormFrame]) -> Vec<f64> {
    let mut starts = vec![0.0_f64];
    for i in 1..list.len() {
        if !is_cut(&list[i - 1], &list[i]) {
            continue;
        }
        let t = js_round(i as f64 / FPS, 1).unwrap_or(0.0);
        if t - *starts.last().unwrap() >= MIN_GAP {
            starts.push(t);
        }
    }
    starts
}

fn beat_times(list: &[NormFrame], cuts: &[f64]) -> Vec<f64> {
    let mut d = vec![0.0_f64; list.len()];
    for i in BEAT_LAG..list.len() {
        let f = &list[i];
        let a = &list[i - BEAT_LAG];
        if f.flat || a.flat {
            d[i] = if f.flat == a.flat && (f.mean - a.mean).abs() <= FLAT_JUMP {
                0.0
            } else {
                1.0
            };
        } else {
            let c = dot_f64(&f.z, &a.z);
            d[i] = (1.0 - c / FRAME_PIXELS as f64).max(0.0);
        }
    }

    beats_from_differences(&d, cuts)
}

pub(crate) fn beats_from_differences(d: &[f64], cuts: &[f64]) -> Vec<f64> {
    let mut out: Vec<f64> = cuts.iter().copied().filter(|&t| t > 0.0).collect();
    let mut last = f64::NEG_INFINITY;
    for i in BEAT_LAG..d.len() {
        if d[i] < BEAT_MIN || d[i - 1] >= d[i] * 0.8 {
            continue;
        }
        let lo = i.saturating_sub(20);
        let hi = (i + 21).min(d.len());
        let mut win = d[lo..hi].to_vec();
        win.sort_by(|a, b| a.total_cmp(b));
        let base = win[win.len() / 2];
        if d[i] < base * BEAT_K + 0.01 {
            continue;
        }
        let t = js_round(i as f64 / FPS, 1).unwrap_or(0.0);
        if t - last >= BEAT_GAP {
            out.push(t);
            last = t;
        }
    }
    out.sort_by(|a, b| a.total_cmp(b));
    out.dedup();
    let mut filtered = Vec::with_capacity(out.len());
    for k in 0..out.len() {
        if k == 0 || out[k] - out[k - 1] >= MIN_GAP {
            filtered.push(out[k]);
        }
    }
    filtered
}

fn frame_diff_norm(raw: &[u8], i: usize, j: usize) -> Option<f64> {
    if (i.max(j) + 1) * FRAME_PIXELS > raw.len() {
        return None;
    }
    let a = &raw[i * FRAME_PIXELS..(i + 1) * FRAME_PIXELS];
    let b = &raw[j * FRAME_PIXELS..(j + 1) * FRAME_PIXELS];
    Some(simd::sad_u8(a, b) as f64 / FRAME_PIXELS as f64 / 255.0)
}

pub fn analyze_visual(raw: &[u8], duration_sec: f64) -> VisualOut {
    let list = frames_from_raw(raw);
    let cuts = cut_starts(&list);
    let beats = beat_times(&list, &cuts);
    let end_sec = if duration_sec.is_finite() {
        duration_sec
    } else {
        list.len() as f64 / FPS
    };
    let mut seq = cuts.clone();
    seq.push(end_sec);
    let gaps: Vec<f64> = seq
        .windows(2)
        .map(|w| w[1] - w[0])
        .filter(|&x| x > 0.0)
        .collect();
    let first3_end = list.len().min(3 * (FPS as usize) + 1);
    let mut first3 = Vec::new();
    for i in 1..first3_end {
        if let Some(d) = frame_diff_norm(raw, i - 1, i) {
            first3.push(d);
        }
    }
    let first3_avg = if first3.is_empty() {
        None
    } else {
        js_round(first3.iter().sum::<f64>() / first3.len() as f64, 2)
    };
    let first_cut = cuts.iter().copied().find(|&t| t > 0.0);

    VisualOut {
        컷수: cuts.len(),
        컷간격중앙초: median_opt(&gaps).and_then(|v| js_round(v, 2)),
        첫컷초: first_cut,
        첫0_1초차이: frame_diff_norm(raw, 0, FPS as usize).and_then(|v| js_round(v, 2)),
        첫0_2초차이: frame_diff_norm(raw, 0, 2 * FPS as usize).and_then(|v| js_round(v, 2)),
        첫3초평균변화: first3_avg,
        컷: cuts,
        박자: beats,
    }
}

// ── 음향 지표 (SIMD pcm_s16le_energy_peak) ───────────────────────────────────

fn bin_energies_db(samples: &[i16], bin_sec: f64) -> Vec<f64> {
    let per = (SR as f64 * bin_sec + 0.5).floor() as usize;
    let total = samples.len();
    let mut out = Vec::new();
    let mut s = 0usize;
    while s < total {
        let e = total.min(s + per);
        if ((e - s) as f64) < (per as f64) * 0.5 && !out.is_empty() {
            break;
        }
        let (sum_sq, _peak) = simd::pcm_s16le_energy_peak(&samples[s..e]);
        let rms = (sum_sq / (e - s).max(1) as f64).sqrt();
        out.push(js_round(db_of(rms), 1).unwrap_or(-100.0));
        s += per;
    }
    out
}

fn find_silence_spans(bins: &[f64]) -> Vec<SilenceSpan> {
    let mut out = Vec::new();
    let mut s: Option<usize> = None;
    for i in 0..=bins.len() {
        let quiet = i < bins.len() && bins[i] <= SILENCE_DB;
        if quiet && s.is_none() {
            s = Some(i);
        }
        if !quiet {
            if let Some(start_i) = s.take() {
                let len = (i - start_i) as f64 * SILENCE_BIN_SEC;
                if len >= SILENCE_MIN_SEC {
                    out.push(SilenceSpan {
                        시작: js_round(start_i as f64 * SILENCE_BIN_SEC, 2).unwrap_or(0.0),
                        끝: js_round(i as f64 * SILENCE_BIN_SEC, 2).unwrap_or(0.0),
                        길이: js_round(len, 2).unwrap_or(0.0),
                    });
                }
            }
        }
    }
    out
}

pub fn analyze_audio(samples: Option<&[i16]>, integrated_lufs: Option<f64>) -> (AudioOut, Option<f64>) {
    let Some(pcm) = samples else {
        return (
            AudioOut {
                음량_lufs: None,
                봉우리_dbfs: None,
                구간에너지1초: Vec::new(),
                무음구간: Vec::new(),
                무음비율: None,
                최장단조구간초: None,
                단조구간: Vec::new(),
            },
            None,
        );
    };
    if pcm.is_empty() {
        return (
            AudioOut {
                음량_lufs: None,
                봉우리_dbfs: None,
                구간에너지1초: Vec::new(),
                무음구간: Vec::new(),
                무음비율: None,
                최장단조구간초: None,
                단조구간: Vec::new(),
            },
            None,
        );
    }

    let (sum_sq, peak) = simd::pcm_s16le_energy_peak(pcm);
    let len_sec = pcm.len() as f64 / SR as f64;
    let silence_bins = bin_energies_db(pcm, SILENCE_BIN_SEC);
    let silence_spans = find_silence_spans(&silence_bins);
    let energy_1s = bin_energies_db(pcm, 1.0);
    let silence_sum: f64 = silence_spans.iter().map(|x| x.길이).sum();

    let lufs = match integrated_lufs {
        Some(v) if v.is_finite() => js_round(v, 1),
        _ => js_round(db_of((sum_sq / pcm.len().max(1) as f64).sqrt()), 1),
    };
    let peak_db = js_round(db_of(peak), 1);
    let silence_ratio = if len_sec > 0.0 {
        js_round((silence_sum / len_sec).min(1.0), 2)
    } else {
        None
    };

    (
        AudioOut {
            음량_lufs: lufs,
            봉우리_dbfs: peak_db,
            구간에너지1초: energy_1s,
            무음구간: silence_spans,
            무음비율: silence_ratio,
            최장단조구간초: None,
            단조구간: Vec::new(),
        },
        Some(len_sec),
    )
}

// ── CLI 진입점 ───────────────────────────────────────────────────────────────

pub fn run(args: &[String]) -> Result<i32, String> {
    let mut video: Option<PathBuf> = None;
    let mut no_lufs = false;

    for a in args {
        if a == "--no-lufs" {
            no_lufs = true;
        } else if a.starts_with("--") {
            return Err(format!("모르는 인자 {a}"));
        } else if video.is_some() {
            return Err("영상은 하나만 받는다".to_string());
        } else {
            video = Some(PathBuf::from(a));
        }
    }

    let video = video.ok_or_else(|| "사용: synk-media-gate media-fp <영상.mp4> [--no-lufs]".to_string())?;
    if !video.is_file() {
        return Err(format!("영상 파일이 없다: {}", video.display()));
    }
    let abs_video = std::fs::canonicalize(&video).unwrap_or(video);

    // 5개 독립 작업을 병렬 스레드에서 동시 수행 (SHA-256 · ffprobe · rawvideo · PCM s16le · ebur128)
    let (hash_res, probe_res, raw_res, pcm_res, lufs_res) = thread::scope(|s| {
        let p_hash = &abs_video;
        let p_probe = &abs_video;
        let p_vis = &abs_video;
        let p_pcm = &abs_video;
        let p_lufs = &abs_video;

        let t_hash = s.spawn(move || sha256_file(p_hash));
        let t_probe = s.spawn(move || run_probe(p_probe));
        let t_vis = s.spawn(move || read_visual_raw(p_vis));
        let t_pcm = s.spawn(move || read_pcm_s16le(p_pcm));
        let t_lufs = if no_lufs {
            None
        } else {
            Some(s.spawn(move || measure_ebur128_lufs(p_lufs)))
        };

        let hash_res = t_hash.join().map_err(|_| "해시 스레드 패닉".to_string())?;
        let probe_res = t_probe.join().map_err(|_| "ffprobe 스레드 패닉".to_string())?;
        let raw_res = t_vis.join().map_err(|_| "시각 스레드 패닉".to_string())?;
        let pcm_res = t_pcm.join().unwrap_or(None);
        let lufs_res = t_lufs.and_then(|h| h.join().ok().flatten());
        Ok::<_, String>((hash_res, probe_res, raw_res, pcm_res, lufs_res))
    })?;

    let file_hash = hash_res?;
    let probe = probe_res?;
    let raw = raw_res?;

    let visual = analyze_visual(&raw, probe.길이초);
    let (audio, pcm_len) = if probe.오디오있음 {
        analyze_audio(pcm_res.as_deref(), lufs_res)
    } else {
        analyze_audio(None, None)
    };

    let out = MediaFpOut {
        파일해시: file_hash,
        probe,
        시각: visual,
        음향: audio,
        pcm길이초: pcm_len,
    };

    let line = serde_json::to_string(&out).map_err(|e| format!("JSON 직렬화 실패: {e}"))?;
    println!("{line}");
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn js_round_matches_javascript_math_round() {
        assert_eq!(js_round(-14.24, 1), Some(-14.2));
        assert_eq!(js_round(-14.25, 1), Some(-14.2)); // JS Math.round(-142.5) === -142
        assert_eq!(js_round(14.25, 1), Some(14.3));
        assert_eq!(js_round(-0.001, 2), Some(0.0));
        assert_eq!(js_round(f64::NAN, 2), None);
    }

    #[test]
    fn visual_and_audio_match_media_fp_js_test_fixtures() {
        // tests/미디어지문.test.js 합성 입력: 2초 40 → 7초 200 → 3초 90
        let mut raw = Vec::with_capacity(120 * FRAME_PIXELS);
        for _ in 0..20 {
            raw.extend(std::iter::repeat_n(40u8, FRAME_PIXELS));
        }
        for _ in 0..70 {
            raw.extend(std::iter::repeat_n(200u8, FRAME_PIXELS));
        }
        for _ in 0..30 {
            raw.extend(std::iter::repeat_n(90u8, FRAME_PIXELS));
        }
        let vis = analyze_visual(&raw, 12.0);
        assert_eq!(vis.컷, vec![0.0, 2.0, 9.0]);
        assert_eq!(vis.컷수, 3);
        assert_eq!(vis.첫컷초, Some(2.0));
        assert_eq!(vis.컷간격중앙초, Some(3.0));
        assert_eq!(vis.첫0_1초차이, Some(0.0));
        assert_eq!(vis.첫0_2초차이, Some(0.63));
        assert!(vis.첫3초평균변화.unwrap() > 0.0 && vis.첫3초평균변화.unwrap() < 0.1);

        // 2초 무음 + 6초 0.5 사인파 + 4초 변화
        let amps = [0.0, 0.0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.2, 0.05, 0.6, 0.6];
        let mut pcm = Vec::with_capacity(amps.len() * SR);
        for &a in &amps {
            for k in 0..SR {
                let s = (a * 32767.0 * (2.0 * std::f64::consts::PI * 440.0 * k as f64 / SR as f64).sin()).round() as i16;
                pcm.push(s);
            }
        }
        let (aud, pcm_len) = analyze_audio(Some(&pcm), Some(-14.24));
        assert_eq!(pcm_len, Some(12.0));
        assert_eq!(aud.음량_lufs, Some(-14.2));
        assert_eq!(aud.구간에너지1초.len(), 12);
        assert_eq!(aud.무음구간.len(), 1);
        assert_eq!((aud.무음구간[0].시작, aud.무음구간[0].끝, aud.무음구간[0].길이), (0.0, 2.0, 2.0));
        assert_eq!(aud.무음비율, Some(0.17));
    }

    #[test]
    fn ebur128_parser_picks_last_integrated_lufs() {
        let log = "Summary:\n  Integrated loudness:\n    I:         -23.4 LUFS\n  Final:\n    I:         -14.25 LUFS\n    Threshold: -24.5 LUFS\n";
        assert_eq!(parse_ebur128_i_lufs(log), Some(-14.25));
        assert_eq!(parse_ebur128_i_lufs("no match"), None);
    }
}
