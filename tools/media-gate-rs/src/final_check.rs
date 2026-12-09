//! 최종본검사(tools/최종본검사.py)의 「화소」 · 「끝 · 조용」 소리 칸 Rust + SIMD 판.
//!
//! 사용:
//!   synk-media-gate detail-ratio [--] <영상.mp4> --size WxH --fps <f> --idxs <csv> [--detail-min 2.0]
//!   synk-media-gate audio-rms [--] <영상.mp4> [--dur <초>] [--rate 16000]
//!
//! detail-ratio: `pick()`처럼 `fps=<f>,scale=W:H` 회색 장을 한 번 흘려 읽으며(재사용 버퍼 하나, 고른 장만 복사)
//!   고른 장을 계산 스레드 넷이 받아 `detail_ratio()`(위 20% 뺌 → σ1 · σ3 가우스 흐림 → 가는 결 / 중간 결)를 잰다.
//!   출력 `{"ratios": {"<장 번호>": <비 | null>}}` — 읽은 장만 든다(영상이 짧아 못 읽은 장은 빠진다).
//! audio-rms: `audio_rms()`처럼 mono f32le를 0.25초 칸으로 RMS dB를 낸다. 표본이 없으면 `{"db": null}`.
//!   `--dur`를 주면 `floor(dur × 4)`칸까지 −90dB로 채운다.

use crate::common::{self, FfError};
use crate::simd;
use std::collections::{BTreeMap, BTreeSet};
use std::ffi::OsString;
use std::fmt::Write as _;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex};
use std::thread;

const DETAIL_TIMEOUT_SEC: u64 = 180;
const AUDIO_TIMEOUT_SEC: u64 = 120;
const MAX_FRAME_BYTES: usize = 64 * 1024 * 1024;
const MAX_IDX: usize = 10_000_000;
const DETAIL_WORKERS: usize = 4;
const MAX_RATE: u32 = 768_000;
const MAX_AUDIO_SEC: u64 = 3600 * 4;
const MAX_DB_CELLS: f64 = 10_000_000.0;

// ── detail-ratio ──

#[derive(Debug, PartialEq)]
pub struct DetailOpts {
    pub file: String,
    pub w: usize,
    pub h: usize,
    /// 검증한 원문 그대로 필터에 넣는다(Python `f"fps={FPS:g}"`와 같은 글).
    pub fps: String,
    pub idxs: Vec<usize>,
    pub detail_min: f64,
}

fn parse_size(s: &str) -> Result<(usize, usize), String> {
    let (a, b) = s.split_once('x').ok_or_else(|| format!("--size는 WxH 꼴이어야 한다: {s}"))?;
    let w: usize = a.trim().parse().map_err(|_| format!("--size 너비가 숫자가 아니다: {s}"))?;
    let h: usize = b.trim().parse().map_err(|_| format!("--size 높이가 숫자가 아니다: {s}"))?;
    if w == 0 || h == 0 {
        return Err("--size 너비 · 높이는 0보다 커야 한다".into());
    }
    match w.checked_mul(h) {
        Some(p) if p <= MAX_FRAME_BYTES => Ok((w, h)),
        _ => Err(format!("--size가 너무 크다(한 장 {} MiB 넘음)", MAX_FRAME_BYTES >> 20)),
    }
}

fn parse_fps(s: &str) -> Result<String, String> {
    let ok_chars = !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit() || c == b'.') && s.bytes().filter(|&c| c == b'.').count() <= 1;
    let v: f64 = if ok_chars { s.parse().unwrap_or(f64::NAN) } else { f64::NAN };
    if !(v.is_finite() && v > 0.0 && v <= 1000.0) {
        return Err(format!("--fps는 0보다 큰 십진수여야 한다: {s}"));
    }
    Ok(s.to_string())
}

fn parse_idxs(s: &str) -> Result<Vec<usize>, String> {
    let mut set = BTreeSet::new();
    for part in s.split(',') {
        let t = part.trim();
        if t.is_empty() {
            continue;
        }
        let v: usize = t.parse().map_err(|_| format!("--idxs에 장 번호가 아닌 값: {t}"))?;
        if v > MAX_IDX {
            return Err(format!("--idxs 장 번호가 너무 크다: {v}"));
        }
        set.insert(v);
    }
    Ok(set.into_iter().collect())
}

pub fn parse_detail_args(args: &[String]) -> Result<DetailOpts, String> {
    let usage = "사용: synk-media-gate detail-ratio [--] <영상.mp4> --size WxH --fps <f> --idxs <csv> [--detail-min 2.0]";
    let (pos, opts, bad) = common::split_positional(args);
    if pos.len() != 1 || !bad.is_empty() {
        return Err(usage.into());
    }
    let (mut size, mut fps, mut idxs, mut detail_min) = (None, None, None, 2.0_f64);
    for (k, v) in opts {
        match k.as_str() {
            "size" => size = Some(parse_size(&v)?),
            "fps" => fps = Some(parse_fps(&v)?),
            "idxs" => idxs = Some(parse_idxs(&v)?),
            "detail-min" => {
                detail_min = v.trim().parse().map_err(|_| format!("--detail-min이 숫자가 아니다: {v}"))?;
                if !(detail_min.is_finite() && detail_min >= 0.0) {
                    return Err("--detail-min은 0 이상이어야 한다".into());
                }
            }
            other => return Err(format!("모르는 선택지 --{other} — {usage}")),
        }
    }
    let (w, h) = size.ok_or_else(|| format!("--size가 없다 — {usage}"))?;
    let fps = fps.ok_or_else(|| format!("--fps가 없다 — {usage}"))?;
    let idxs = idxs.ok_or_else(|| format!("--idxs가 없다 — {usage}"))?;
    Ok(DetailOpts { file: pos[0].clone(), w, h, fps, idxs, detail_min })
}

/// 최종본검사.py `detail_ratio(gray)`: 위 20%를 빼고 σ1 · σ3 흐림의 차이로 가는 결 / 중간 결 비를 낸다.
pub fn detail_ratio_gray(gray: &[u8], w: usize, h: usize, detail_min: f64) -> Option<f64> {
    let y0 = (h as f64 * 0.2) as usize; // int(g.shape[0] * 0.2)
    let rows = h - y0;
    let g: Vec<f32> = gray[y0 * w..h * w].iter().map(|&v| v as f32).collect();
    let b1 = simd::gaussian_blur_f32_2d(&g, w, rows, 1.0);
    let b3 = simd::gaussian_blur_f32_2d(&g, w, rows, 3.0);
    let mid = simd::mse_diff_f32(&b1, &b3);
    if mid < detail_min {
        return None;
    }
    let fine = simd::mse_diff_f32(&g, &b1);
    let r = common::py_round(fine / mid, 3);
    r.is_finite().then_some(r)
}

pub fn detail_ratios(o: &DetailOpts) -> Result<BTreeMap<usize, Option<f64>>, String> {
    if o.idxs.is_empty() {
        return Ok(BTreeMap::new());
    }
    let abs = common::abs_path(&o.file)?;
    if !abs.is_file() {
        return Err("영상 파일이 없다".into());
    }
    let last = *o.idxs.last().expect("비지 않음");
    let frame = o.w * o.h;
    let want: BTreeSet<usize> = o.idxs.iter().copied().collect();
    let args: Vec<OsString> = vec![
        "-nostdin".into(),
        "-v".into(),
        "error".into(),
        "-i".into(),
        abs.into_os_string(),
        "-an".into(),
        "-vf".into(),
        format!("fps={},scale={}:{}", o.fps, o.w, o.h).into(),
        "-frames:v".into(),
        (last + 1).to_string().into(),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "gray".into(),
        "-".into(),
    ];

    let results: Mutex<BTreeMap<usize, Option<f64>>> = Mutex::new(BTreeMap::new());
    let workers = DETAIL_WORKERS.min(o.idxs.len()).max(1);
    let (tx, rx) = mpsc::sync_channel::<(usize, Vec<u8>)>(workers);
    let rx = Mutex::new(rx);
    let (w, h, dmin) = (o.w, o.h, o.detail_min);
    // 시간 초과 · 중단이면 run_ffmpeg_with_cancel이 세운다 — 대기 중인 화소 계산을 바로 버린다.
    let cancel = AtomicBool::new(false);
    let cancel = &cancel;

    let res = thread::scope(|s| {
        for _ in 0..workers {
            s.spawn(|| loop {
                let msg = match rx.lock() {
                    Ok(g) => g.recv(),
                    Err(_) => break,
                };
                if cancel.load(Ordering::Acquire) {
                    break;
                }
                match msg {
                    Ok((k, buf)) => {
                        if cancel.load(Ordering::Acquire) {
                            break;
                        }
                        let r = detail_ratio_gray(&buf, w, h, dmin);
                        if let Ok(mut m) = results.lock() {
                            m.insert(k, r);
                        }
                    }
                    Err(_) => break,
                }
            });
        }
        let mut buf = vec![0u8; frame];
        let mut fill = 0usize;
        let mut idx = 0usize;
        let on_out = move |mut chunk: &[u8]| -> Result<(), String> {
            while !chunk.is_empty() && idx <= last {
                let take = (frame - fill).min(chunk.len());
                buf[fill..fill + take].copy_from_slice(&chunk[..take]);
                fill += take;
                chunk = &chunk[take..];
                if fill == frame {
                    if want.contains(&idx) {
                        let mut item = (idx, buf.clone());
                        loop {
                            if cancel.load(Ordering::Acquire) {
                                return Err("시간 초과".into());
                            }
                            match tx.try_send(item) {
                                Ok(()) => break,
                                Err(mpsc::TrySendError::Full(back)) => {
                                    item = back;
                                    thread::sleep(std::time::Duration::from_millis(2));
                                }
                                Err(mpsc::TrySendError::Disconnected(_)) => return Err("계산 스레드가 멈췄다".into()),
                            }
                        }
                    }
                    idx += 1;
                    fill = 0;
                }
            }
            Ok(())
        };
        common::run_ffmpeg_with_cancel(&args, common::timeout(DETAIL_TIMEOUT_SEC), Some(cancel), on_out, |_line| Ok(()))
    });
    match res {
        // FFmpeg가 0이 아닌 종료면 덜 읽은 결과를 내지 않는다(종료 2 → 최종본검사.py가 파이썬으로 잰다).
        Ok(outcome) if outcome.code != 0 => Err(format!("화소 ffmpeg 실패(종료 {}) — {}", outcome.code, outcome.stderr_tail)),
        Ok(_) => Ok(results.into_inner().unwrap_or_default()),
        Err(FfError::NotFound) => Err(FfError::NotFound.message("")),
        Err(e) => Err(e.message("화소")),
    }
}

pub fn run_detail_ratio(args: &[String]) -> Result<i32, String> {
    let o = parse_detail_args(args)?;
    let ratios = detail_ratios(&o)?;
    let mut s = String::from("{\"ratios\":{");
    for (i, (k, v)) in ratios.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let val = match v {
            Some(r) => serde_json::to_string(r).map_err(|e| format!("JSON 쓰기 실패: {e}"))?,
            None => "null".to_string(),
        };
        let _ = write!(s, "\"{k}\":{val}");
    }
    s.push_str("}}");
    println!("{s}");
    Ok(0)
}

// ── audio-rms ──

#[derive(Debug, PartialEq)]
pub struct AudioOpts {
    pub file: String,
    pub dur: Option<f64>,
    pub rate: u32,
}

pub fn parse_audio_args(args: &[String]) -> Result<AudioOpts, String> {
    let usage = "사용: synk-media-gate audio-rms [--] <영상.mp4> [--dur <초>] [--rate 16000]";
    let (pos, opts, bad) = common::split_positional(args);
    if pos.len() != 1 || !bad.is_empty() {
        return Err(usage.into());
    }
    let (mut dur, mut rate) = (None, 16_000u32);
    for (k, v) in opts {
        match k.as_str() {
            "dur" => {
                let d: f64 = v.trim().parse().map_err(|_| format!("--dur가 숫자가 아니다: {v}"))?;
                if !d.is_finite() {
                    return Err("--dur는 유한한 수여야 한다".into());
                }
                dur = Some(d);
            }
            "rate" => {
                rate = v.trim().parse().map_err(|_| format!("--rate가 정수가 아니다: {v}"))?;
                if rate < 4 || rate % 4 != 0 || rate > MAX_RATE {
                    return Err(format!("--rate는 4의 배수(4~{MAX_RATE})여야 한다: {rate}"));
                }
            }
            other => return Err(format!("모르는 선택지 --{other} — {usage}")),
        }
    }
    Ok(AudioOpts { file: pos[0].clone(), dur, rate })
}

/// 0.25초 칸 RMS dB를 흘려 받으며 잰다.
pub struct RmsMeter {
    hop: usize,
    chunk: Vec<f32>,
    carry: [u8; 4],
    carry_len: usize,
    total: u64,
    max_total: u64,
    pub db: Vec<f64>,
}

impl RmsMeter {
    pub fn new(rate: u32) -> Self {
        let hop = (rate / 4) as usize;
        RmsMeter { hop, chunk: Vec::with_capacity(hop), carry: [0; 4], carry_len: 0, total: 0, max_total: rate as u64 * MAX_AUDIO_SEC, db: Vec::new() }
    }

    pub fn push_bytes(&mut self, mut chunk: &[u8]) -> Result<(), String> {
        if self.carry_len > 0 {
            let take = (4 - self.carry_len).min(chunk.len());
            self.carry[self.carry_len..self.carry_len + take].copy_from_slice(&chunk[..take]);
            self.carry_len += take;
            chunk = &chunk[take..];
            if self.carry_len < 4 {
                return Ok(());
            }
            self.carry_len = 0;
            self.push(f32::from_le_bytes(self.carry))?;
        }
        let whole = chunk.len() / 4 * 4;
        for b in chunk[..whole].as_chunks::<4>().0 {
            self.push(f32::from_le_bytes(*b))?;
        }
        let rest = &chunk[whole..];
        self.carry[..rest.len()].copy_from_slice(rest);
        self.carry_len = rest.len();
        Ok(())
    }

    #[inline]
    fn push(&mut self, v: f32) -> Result<(), String> {
        if !v.is_finite() {
            return Err("비유한 오디오 표본(NaN/Inf)".into());
        }
        self.total += 1;
        if self.total > self.max_total {
            return Err(format!("소리가 {}시간 분량을 넘는다", MAX_AUDIO_SEC / 3600));
        }
        self.chunk.push(v);
        if self.chunk.len() == self.hop {
            let rms = (simd::sum_sq_f32_to_f64(&self.chunk) / self.hop as f64 + 1e-12).sqrt();
            self.db.push(20.0 * (rms + 1e-9).log10());
            self.chunk.clear();
        }
        Ok(())
    }

    /// 표본이 하나도 없으면 None(최종본검사.py `if not len(x): return None`), 아니면 dB 칸(모자란 끝 칸은 버린다) + −90dB 채움.
    pub fn finish(self, dur: Option<f64>) -> Result<Option<Vec<f64>>, String> {
        if self.total == 0 {
            return Ok(None);
        }
        let mut db = self.db;
        let want = match dur {
            Some(d) if d != 0.0 => (d * 4.0).trunc(),
            _ => 0.0,
        };
        if want > MAX_DB_CELLS {
            return Err("--dur가 너무 길다".into());
        }
        if want > db.len() as f64 {
            db.resize(want as usize, -90.0);
        }
        Ok(Some(db))
    }
}

pub fn audio_rms(o: &AudioOpts) -> Result<Option<Vec<f64>>, String> {
    let mut meter = RmsMeter::new(o.rate);
    let abs = match common::abs_path(&o.file) {
        Ok(p) if p.is_file() => p,
        _ => return meter.finish(o.dur),
    };
    let args: Vec<OsString> = vec![
        "-nostdin".into(),
        "-v".into(),
        "error".into(),
        "-i".into(),
        abs.into_os_string(),
        "-vn".into(),
        "-ac".into(),
        "1".into(),
        "-ar".into(),
        o.rate.to_string().into(),
        "-f".into(),
        "f32le".into(),
        "-".into(),
    ];
    let res = common::run_ffmpeg(&args, common::timeout(AUDIO_TIMEOUT_SEC), |chunk| meter.push_bytes(chunk), |_line| Ok(()));
    match res {
        // 정상 종료, 또는 한 표본도 못 읽은 실패(소리 줄기가 없는 영상)는 읽은 그대로(표본 0 → None).
        Ok(outcome) if outcome.code == 0 || meter.total == 0 => meter.finish(o.dur),
        // 앞부분만 읽다 실패하면 −90dB로 채워 넘기지 않고 실행을 실패로 돌린다(→ Python 폴백).
        Ok(outcome) => Err(format!("ffmpeg 실패(종료 {}) — {}", outcome.code, outcome.stderr_tail)),
        Err(FfError::NotFound) => Err(FfError::NotFound.message("")),
        Err(e) => Err(e.message("소리 칸")),
    }
}

pub fn run_audio_rms(args: &[String]) -> Result<i32, String> {
    let o = parse_audio_args(args)?;
    let db = audio_rms(&o)?;
    let json = serde_json::json!({ "db": db });
    println!("{json}");
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strs(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn detail_args_validate_and_sort_unique_idxs() {
        let o = parse_detail_args(&strs(&["--", "-v.mp4", "--size", "1080x1920", "--fps", "24", "--idxs", "40,3,12,3", "--detail-min", "5.0"])).unwrap();
        assert_eq!(o, DetailOpts { file: "-v.mp4".into(), w: 1080, h: 1920, fps: "24".into(), idxs: vec![3, 12, 40], detail_min: 5.0 });
        let e = parse_detail_args(&strs(&["v.mp4", "--size", "8x8", "--fps", "24", "--idxs", ""])).unwrap();
        assert!(e.idxs.is_empty());
        assert_eq!(e.detail_min, 2.0);
        for bad in [
            vec!["v.mp4", "--size", "0x10", "--fps", "24", "--idxs", "1"],
            vec!["v.mp4", "--size", "100000x100000", "--fps", "24", "--idxs", "1"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24,drawtext=x", "--idxs", "1"],
            vec!["v.mp4", "--size", "8x8", "--fps", "0", "--idxs", "1"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24", "--idxs", "1,-2"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24", "--idxs", "99999999999"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24", "--idxs", "1", "--detail-min", "nan"],
            vec!["v.mp4", "--size", "8x8", "--fps", "24", "--idxs", "1", "--bogus", "1"],
        ] {
            assert!(parse_detail_args(&strs(&bad)).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn detail_ratio_flat_is_none_and_texture_has_ratio() {
        let (w, h) = (64usize, 80usize);
        let flat = vec![128u8; w * h];
        assert_eq!(detail_ratio_gray(&flat, w, h, 2.0), None);
        let mut x = 0x1234_5678u32;
        let noise: Vec<u8> = (0..w * h)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                (x >> 24) as u8
            })
            .collect();
        let r = detail_ratio_gray(&noise, w, h, 2.0).expect("결이 많은 판");
        assert!(r > 0.5, "흰 잡음은 가는 결이 크다: {r}");
        // 위 20%(16줄)만 다른 판은 같은 비를 낸다
        let mut top = noise.clone();
        for v in &mut top[..16 * w] {
            *v = 0;
        }
        assert_eq!(detail_ratio_gray(&top, w, h, 2.0), Some(r));
    }

    #[test]
    fn audio_args_validate() {
        let o = parse_audio_args(&strs(&["--", "a.mp4", "--dur", "30.016", "--rate", "16000"])).unwrap();
        assert_eq!(o, AudioOpts { file: "a.mp4".into(), dur: Some(30.016), rate: 16000 });
        assert!(parse_audio_args(&strs(&["a.mp4", "--rate", "16001"])).is_err());
        assert!(parse_audio_args(&strs(&["a.mp4", "--rate", "0"])).is_err());
        assert!(parse_audio_args(&strs(&["a.mp4", "--dur", "inf"])).is_err());
        assert!(parse_audio_args(&strs(&[])).is_err());
    }

    #[test]
    fn rms_meter_chunks_and_pads_like_python() {
        let mut m = RmsMeter::new(16);
        let samples: Vec<f32> = (0..10).map(|i| if i < 4 { 0.5 } else { 0.0 }).collect();
        let bytes: Vec<u8> = samples.iter().flat_map(|v| v.to_le_bytes()).collect();
        for c in bytes.chunks(3) {
            m.push_bytes(c).unwrap();
        }
        let db = m.finish(Some(1.6)).unwrap().unwrap();
        // 10표본 / hop 4 → 2칸(남은 2표본은 버림), dur 1.6 → int(6.4) = 6칸까지 −90 채움
        assert_eq!(db.len(), 6);
        assert!((db[0] - 20.0 * ((0.25f64 + 1e-12).sqrt() + 1e-9).log10()).abs() < 1e-12);
        assert!((db[1] - 20.0 * ((1e-12f64).sqrt() + 1e-9).log10()).abs() < 1e-12);
        assert_eq!(&db[2..], &[-90.0; 4]);

        let short = RmsMeter::new(16);
        assert_eq!(short.finish(Some(3.0)).unwrap(), None, "표본 0이면 None");
        let mut tiny = RmsMeter::new(16);
        tiny.push_bytes(&0.1f32.to_le_bytes()).unwrap();
        assert_eq!(tiny.finish(None).unwrap(), Some(vec![]), "한 칸도 못 채우면 빈 목록");
    }

    #[test]
    fn rms_meter_rejects_non_finite_samples() {
        let mut m = RmsMeter::new(16);
        assert!(m.push_bytes(&f32::NAN.to_le_bytes()).is_err());
        let mut n = RmsMeter::new(16);
        assert!(n.push_bytes(&f32::NEG_INFINITY.to_le_bytes()).is_err());
    }

    #[test]
    fn missing_audio_file_gives_null_like_python() {
        let o = AudioOpts { file: "__없는_영상__.mp4".into(), dur: Some(2.0), rate: 16000 };
        assert_eq!(audio_rms(&o).unwrap(), None);
    }
}
