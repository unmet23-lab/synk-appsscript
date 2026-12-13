//! 목소리 엉킴 재기(tools/목소리엉킴.py `analyse()` · `top_pitch()`) Rust + SIMD 판.
//!
//! 사용:
//!   synk-media-gate voice-check [--문턱 <f> | --limit <f>] [--no-pitch] [--] <파일…>
//!
//! 파일마다
//!  - `ffmpeg -ac 1 -ar 16000 -f f32le`로 풀어 640점 Hann 창 · 160 hop 프레임 가운데 큰 소리(RMS ≥ 최대 × 0.12)의
//!    유성 프레임(자기상관 ≥ 0.3, 90~600Hz)마다 0.08~5kHz 에너지 가운데 배음(기본 주파수 정수배 ±12%) 밖 비율을 잰다
//!  - `--no-pitch`가 아니고 유성 프레임이 있으면 `ffmpeg -ar 48000`으로 다시 풀어 YIN 최고 음높이(3프레임 2반음 안 고른 자리)를 잰다
//!
//! 내적 · 차 제곱합은 `simd::dot_f64` · `simd::sum_sq_diff_f64`(NumPy pairwise 순서, AVX2/SSE2/스칼라 비트 일치)를 쓴다.
//! 파일은 최대 4개를 동시에 재고 출력 순서는 입력 순서다. `"파일"`에는 입력 인자 원문을 그대로 둔다.
//! 파일이 없거나 · FFmpeg가 실패하거나(부분 PCM 포함) · 비유한 표본이 오면 실행 전체를 종료 2로 끝내 호출부가 Python으로 다시 잰다.
//! 표본이 하나도 없는 오디오와 RIFF/WAVE 헤더의 data 길이보다 짧은(잘린) WAV도 「모음 없음」으로 삼키지 않고 실패로 본다
//! (FFmpeg는 `-err_detect explode -xerror`로 손상 패킷에서 멈추게 한다).

use crate::bg_noise::np_median;
use crate::common::{self, FfError};
use crate::simd;
use serde::Serialize;
use std::ffi::OsString;
use std::io::{Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::thread;

pub const SR: usize = 16_000;
pub const N: usize = 640;
pub const HOP: usize = 160;
pub const NFFT: usize = 4096;
const F0_MIN: usize = 90;
const F0_MAX: usize = 600;

pub const P_SR: usize = 48_000;
const P_W: usize = 1920;
const P_HOP: usize = 480;
const P_TH: f64 = 0.1;
const P_TMIN: usize = P_SR / 850; // 56
const P_TMAX: usize = P_SR / 120; // 400

const MAX_HOURS: u64 = 4;
const TIMEOUT_SEC: u64 = 120;
const MAX_THREADS: usize = 4;
pub const DEFAULT_LIMIT: f64 = 0.35;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(untagged)]
pub enum Row {
    NoVowel {
        #[serde(rename = "파일")]
        file: String,
        #[serde(rename = "모음없음")]
        no_vowel: bool,
    },
    Voiced {
        #[serde(rename = "파일")]
        file: String,
        #[serde(rename = "프레임")]
        frames: usize,
        #[serde(rename = "엉킨비율")]
        tangled_pct: f64,
        #[serde(rename = "최악3")]
        worst3: f64,
        #[serde(rename = "중앙")]
        median: f64,
        #[serde(rename = "중앙기본음")]
        median_f0: f64,
        #[serde(rename = "최고음높이")]
        top_pitch: Option<f64>,
    },
}

// ── 4096점 기수 2 FFT(f64) ──

pub struct Fft {
    n: usize,
    tw_re: Vec<f64>,
    tw_im: Vec<f64>,
    rev: Vec<usize>,
}

impl Fft {
    pub fn new(n: usize) -> Self {
        assert!(n.is_power_of_two() && n >= 2);
        let bits = n.trailing_zeros();
        let rev = (0..n).map(|i| i.reverse_bits() >> (usize::BITS - bits)).collect();
        let (mut tw_re, mut tw_im) = (Vec::with_capacity(n / 2), Vec::with_capacity(n / 2));
        for k in 0..n / 2 {
            let ang = -2.0 * std::f64::consts::PI * k as f64 / n as f64;
            tw_re.push(ang.cos());
            tw_im.push(ang.sin());
        }
        Fft { n, tw_re, tw_im, rev }
    }

    /// 제자리 복소 FFT(시간 솎음, 정규화 없음 — `np.fft.rfft`와 같은 꼴).
    pub fn forward(&self, re: &mut [f64], im: &mut [f64]) {
        let n = self.n;
        assert!(re.len() == n && im.len() == n);
        for i in 0..n {
            let j = self.rev[i];
            if i < j {
                re.swap(i, j);
                im.swap(i, j);
            }
        }
        let mut len = 2usize;
        while len <= n {
            let half = len / 2;
            let step = n / len;
            let mut start = 0usize;
            while start < n {
                for j in 0..half {
                    let wr = self.tw_re[j * step];
                    let wi = self.tw_im[j * step];
                    let a = start + j;
                    let b = a + half;
                    let vr = re[b] * wr - im[b] * wi;
                    let vi = re[b] * wi + im[b] * wr;
                    let (ur, ui) = (re[a], im[a]);
                    re[a] = ur + vr;
                    im[a] = ui + vi;
                    re[b] = ur - vr;
                    im[b] = ui - vi;
                }
                start += len;
            }
            len <<= 1;
        }
    }
}

/// `np.hanning(m)` — NumPy 구현 그대로 `0.5 + 0.5·cos(π·n / (m−1))`, n = 1−m, 3−m, …, m−1
/// (= `0.5 − 0.5·cos(2π·j / (m − 1))`, 640점이면 분모 639).
pub fn hanning(m: usize) -> Vec<f64> {
    let mf = m as f64;
    (0..m)
        .map(|i| {
            let n = (1.0 - mf) + 2.0 * i as f64;
            0.5 + 0.5 * (std::f64::consts::PI * n / (mf - 1.0)).cos()
        })
        .collect()
}

/// 16kHz 분석에 쓰는 고정 자료(창 · FFT · 주파수 칸).
pub struct Tables {
    window: Vec<f64>,
    fft: Fft,
    /// `np.fft.rfftfreq(4096, 1/16000)`
    fq: Vec<f64>,
}

impl Tables {
    pub fn new() -> Self {
        // rfftfreq: val = 1.0 / (n * d), results = arange(0, n//2 + 1) * val
        let val = 1.0 / (NFFT as f64 * (1.0 / SR as f64));
        let fq = (0..=NFFT / 2).map(|m| m as f64 * val).collect();
        Tables { window: hanning(N), fft: Fft::new(NFFT), fq }
    }
}

/// 목소리엉킴.py `f0_of` — (기본 주파수, 정규화 자기상관). 자기상관이 가장 큰 첫 lag(`np.argmax`).
fn f0_of(seg: &[f64]) -> (f64, f64) {
    let ac0 = simd::dot_f64(seg, seg) + 1e-12;
    let lo = SR / F0_MAX; // 26
    let hi = SR / F0_MIN; // 177 (미포함)
    let n = seg.len();
    let r_at = |lag: usize| simd::dot_f64(&seg[..n - lag], &seg[lag..]) / ac0;
    let mut best_lag = lo;
    let mut best = r_at(lo);
    for lag in lo + 1..hi {
        let r = r_at(lag);
        if r > best {
            best = r;
            best_lag = lag;
        }
    }
    (SR as f64 / best_lag as f64, best)
}

/// 목소리엉킴.py `analyse` — 유성 프레임마다 (배음 밖 비율, 기본 주파수).
pub fn analyse(x: &[f64], t: &Tables) -> Vec<(f64, f64)> {
    let mut out = Vec::new();
    if x.is_empty() {
        return out;
    }
    let pk = x.iter().fold(0.0_f64, |m, &v| m.max(v.abs())) + 1e-9;
    let mut seg = vec![0.0_f64; N];
    let mut re = vec![0.0_f64; NFFT];
    let mut im = vec![0.0_f64; NFFT];
    let mut band_p: Vec<f64> = Vec::with_capacity(NFFT / 2);
    let mut near_p: Vec<f64> = Vec::with_capacity(NFFT / 2);
    let mut i = 0usize;
    while i + N < x.len() {
        for j in 0..N {
            seg[j] = x[i + j] * t.window[j];
        }
        i += HOP;
        let rms = (simd::dot_f64(&seg, &seg) / N as f64).sqrt();
        if rms < pk * 0.12 {
            continue;
        }
        let (f0, r) = f0_of(&seg);
        if r < 0.3 {
            continue;
        }
        re[..N].copy_from_slice(&seg);
        re[N..].fill(0.0);
        im.fill(0.0);
        t.fft.forward(&mut re, &mut im);
        band_p.clear();
        near_p.clear();
        for m in 0..=NFFT / 2 {
            let f = t.fq[m];
            if !(80.0 < f && f < 5000.0) {
                continue;
            }
            // np.abs(복소수) = hypot, 그다음 ** 2
            let h = re[m].hypot(im[m]);
            let p = h * h;
            band_p.push(p);
            let k = f / f0;
            let rk = k.round_ties_even();
            if (k - rk).abs() < 0.12 && rk >= 1.0 {
                near_p.push(p);
            }
        }
        let band_sum = simd::np_pairwise_sum_f64(&band_p);
        if band_sum.is_nan() || band_sum <= 0.0 {
            continue;
        }
        let near_sum = simd::np_pairwise_sum_f64(&near_p);
        out.push((1.0 - near_sum / band_sum, f0));
    }
    out
}

/// 목소리엉킴.py `top_pitch` — 48kHz YIN(포물선 보간) 세 프레임이 2반음 안에서 고른 자리의 가장 높은 값(Hz).
pub fn top_pitch(x: &[f64]) -> Option<f64> {
    if x.is_empty() {
        return None;
    }
    let pk = x.iter().fold(0.0_f64, |m, &v| m.max(v.abs())) + 1e-9;
    if pk < 1e-4 {
        return None;
    }
    let mut track: Vec<Option<f64>> = Vec::new();
    let mut d = vec![0.0_f64; P_TMAX + 2];
    let mut dn = vec![0.0_f64; P_TMAX + 2];
    let mut i = 0usize;
    while i + P_W + P_TMAX + 2 < x.len() {
        let start = i;
        i += P_HOP;
        track.push(None);
        let f = &x[start..start + P_W];
        if (simd::dot_f64(f, f) / P_W as f64).sqrt() < pk * 0.12 {
            continue;
        }
        d[0] = 0.0;
        for t in 1..P_TMAX + 2 {
            d[t] = simd::sum_sq_diff_f64(f, &x[start + t..start + t + P_W]);
        }
        dn[0] = 1.0;
        let mut acc = 0.0_f64;
        for t in 1..P_TMAX + 2 {
            acc += d[t];
            dn[t] = d[t] * (t as f64) / (acc + 1e-12);
        }
        let Some(mut t) = (P_TMIN..P_TMAX).find(|&t| dn[t] < P_TH) else {
            continue;
        };
        while t + 1 < P_TMAX && dn[t + 1] < dn[t] {
            t += 1;
        }
        let (a, b, c) = (dn[t - 1], dn[t], dn[t + 1]);
        let hz = P_SR as f64 / (t as f64 + 0.5 * (a - c) / (a - 2.0 * b + c + 1e-12));
        if hz.is_finite() {
            *track.last_mut().unwrap() = Some(hz);
        }
    }
    let ratio_max = 2.0_f64.powf(2.0 / 12.0);
    let mut best: Option<f64> = None;
    for k in 1..track.len().saturating_sub(1) {
        let (Some(p), Some(q), Some(r)) = (track[k - 1], track[k], track[k + 1]) else {
            continue;
        };
        let mut trio = [p, q, r];
        let mx = p.max(q).max(r);
        let mn = p.min(q).min(r);
        if mx / mn > ratio_max {
            continue;
        }
        trio.sort_by(|a, b| a.total_cmp(b));
        let mid = trio[1];
        best = Some(match best {
            None => mid,
            Some(b) => b.max(mid),
        });
    }
    best
}

/// `np.sort(v)[-3:].mean()`
fn worst3(v: &[f64]) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    let tail = &s[s.len().saturating_sub(3)..];
    let mut sum = 0.0_f64;
    for &x in tail {
        sum += x;
    }
    sum / tail.len() as f64
}

/// 유성 프레임 목록 → 출력 행(최고 음높이는 따로 채운다).
pub fn summarise(file: &str, a: &[(f64, f64)], limit: f64, pitch: Option<f64>) -> Row {
    if a.is_empty() {
        return Row::NoVowel { file: file.to_string(), no_vowel: true };
    }
    let v: Vec<f64> = a.iter().map(|p| p.0).collect();
    let f0s: Vec<f64> = a.iter().map(|p| p.1).collect();
    let over = v.iter().filter(|&&r| r > limit).count();
    Row::Voiced {
        file: file.to_string(),
        frames: v.len(),
        tangled_pct: 100.0 * (over as f64 / v.len() as f64),
        worst3: worst3(&v),
        median: np_median(&v),
        median_f0: np_median(&f0s),
        top_pitch: pitch,
    }
}

// ── 디코딩 ──

/// f32le 바이트를 f64 표본으로 모은다(4바이트 경계가 조각 사이에 걸려도 된다).
pub struct Pcm {
    carry: [u8; 4],
    carry_len: usize,
    max: u64,
    pub data: Vec<f64>,
}

impl Pcm {
    pub fn new(sr: usize) -> Self {
        Pcm { carry: [0; 4], carry_len: 0, max: sr as u64 * 3600 * MAX_HOURS, data: Vec::new() }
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
            let v = f32::from_le_bytes(self.carry);
            self.push(v)?;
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
        if self.data.len() as u64 >= self.max {
            return Err(format!("표본이 {MAX_HOURS}시간 분량을 넘는다"));
        }
        self.data.push(v as f64);
        Ok(())
    }

    pub fn finish(self) -> Result<Vec<f64>, String> {
        if self.carry_len != 0 {
            return Err("f32 표본 경계가 맞지 않는다(부분 PCM)".into());
        }
        if self.data.is_empty() {
            return Err("오디오 표본이 없다(빈 오디오)".into());
        }
        Ok(self.data)
    }
}

/// RIFF/WAVE면 `data` 청크 길이를 파일 길이와 맞춰 본다(빈 data · 잘린 파일 · data 청크 없음은 오류).
/// RIFF/WAVE가 아니면(RF64 · MP3 · MP4 등) 그냥 넘겨 FFmpeg가 판단한다. 청크 머리만 seek으로 읽는다.
pub fn check_wav_header(path: &std::path::Path) -> Result<(), String> {
    let mut f = std::fs::File::open(path).map_err(|e| format!("파일을 못 연다: {e}"))?;
    let file_len = f.metadata().map_err(|e| format!("파일 정보를 못 읽는다: {e}"))?.len();
    if file_len < 12 {
        return Ok(());
    }
    let mut head = [0u8; 12];
    f.read_exact(&mut head).map_err(|e| format!("WAV 헤더를 못 읽는다: {e}"))?;
    if &head[0..4] != b"RIFF" || &head[8..12] != b"WAVE" {
        return Ok(());
    }
    let truncated = || "WAV 헤더가 잘렸거나 data 청크가 없다".to_string();
    let mut pos: u64 = 12;
    loop {
        let next_hdr = pos.checked_add(8).ok_or_else(truncated)?;
        if next_hdr > file_len {
            return Err(truncated());
        }
        f.seek(SeekFrom::Start(pos)).map_err(|e| format!("WAV 청크로 못 간다: {e}"))?;
        let mut ch = [0u8; 8];
        f.read_exact(&mut ch).map_err(|_| truncated())?;
        let size = u32::from_le_bytes([ch[4], ch[5], ch[6], ch[7]]);
        if &ch[0..4] == b"data" {
            if size == 0 {
                return Err("WAV 오디오 표본이 없다(빈 오디오)".into());
            }
            if size != u32::MAX {
                let end = next_hdr.checked_add(size as u64).ok_or_else(truncated)?;
                if end > file_len {
                    return Err("WAV 헤더 길이보다 파일이 짧다(잘린 오디오)".into());
                }
            }
            return Ok(());
        }
        let padded = size as u64 + (size as u64 & 1);
        pos = next_hdr.checked_add(padded).ok_or_else(truncated)?;
        if pos > file_len {
            return Err(truncated());
        }
    }
}

fn decode(abs: &std::path::Path, sr: usize, orig: &str) -> Result<Vec<f64>, String> {
    let args: Vec<OsString> = vec![
        "-nostdin".into(),
        "-v".into(),
        "error".into(),
        "-err_detect".into(),
        "explode".into(),
        "-xerror".into(),
        "-i".into(),
        abs.as_os_str().to_owned(),
        "-ac".into(),
        "1".into(),
        "-ar".into(),
        sr.to_string().into(),
        "-f".into(),
        "f32le".into(),
        "-".into(),
    ];
    let mut pcm = Pcm::new(sr);
    let res = common::run_ffmpeg(&args, common::timeout(TIMEOUT_SEC), |chunk| pcm.push_bytes(chunk), |_line| Ok(()));
    match res {
        Ok(o) if o.code == 0 => pcm.finish(),
        Ok(o) => Err(format!("ffmpeg 실패(종료 {}) — {}", o.code, o.stderr_tail)),
        Err(FfError::NotFound) => Err(FfError::NotFound.message("")),
        Err(FfError::Aborted(m)) => Err(m),
        Err(e) => Err(e.message(&format!("목소리 엉킴({})", file_name(orig)))),
    }
}

fn file_name(s: &str) -> String {
    std::path::Path::new(s).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "?".into())
}

fn measure_file(orig: &str, limit: f64, pitch: bool, t: &Tables) -> Result<Row, String> {
    let abs = match common::abs_path(orig) {
        Ok(p) if p.is_file() => p,
        _ => return Err(format!("파일이 없다: {orig}")),
    };
    check_wav_header(&abs)?;
    let x = decode(&abs, SR, orig)?;
    let a = analyse(&x, t);
    drop(x);
    let hz = if pitch && !a.is_empty() { top_pitch(&decode(&abs, P_SR, orig)?) } else { None };
    let row = summarise(orig, &a, limit, hz);
    if let Row::Voiced { tangled_pct, worst3, median, median_f0, top_pitch, .. } = &row {
        let finite = [*tangled_pct, *worst3, *median, *median_f0].iter().all(|v| v.is_finite())
            && top_pitch.is_none_or(f64::is_finite);
        if !finite {
            return Err(format!("비유한 결과({})", file_name(orig)));
        }
    }
    Ok(row)
}

pub fn measure_files(files: &[String], limit: f64, pitch: bool) -> Result<Vec<Row>, String> {
    let tables = Tables::new();
    let slots: Vec<Mutex<Option<Result<Row, String>>>> = files.iter().map(|_| Mutex::new(None)).collect();
    let next = AtomicUsize::new(0);
    let workers = MAX_THREADS.min(files.len()).max(1);
    thread::scope(|s| {
        for _ in 0..workers {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::SeqCst);
                if i >= files.len() {
                    break;
                }
                let r = measure_file(&files[i], limit, pitch, &tables);
                let failed = r.is_err();
                if let Ok(mut g) = slots[i].lock() {
                    *g = Some(r);
                }
                if failed {
                    next.store(files.len(), Ordering::SeqCst);
                    break;
                }
            });
        }
    });
    let mut out = Vec::with_capacity(files.len());
    for slot in slots {
        match slot.into_inner().ok().flatten() {
            Some(Ok(m)) => out.push(m),
            Some(Err(e)) => return Err(e),
            None => return Err("앞 파일 실패로 재지 않았다".into()),
        }
    }
    Ok(out)
}

#[derive(Debug, PartialEq)]
pub struct Opts {
    pub limit: f64,
    pub pitch: bool,
    pub files: Vec<String>,
}

/// `--no-pitch`는 값 없는 스위치, `--문턱`/`--limit`은 값 하나, `--` 뒤는 모두 파일.
pub fn parse_args(args: &[String]) -> Result<Opts, String> {
    let mut o = Opts { limit: DEFAULT_LIMIT, pitch: true, files: Vec::new() };
    let mut i = 0usize;
    while i < args.len() {
        let a = args[i].as_str();
        match a {
            "--" => {
                o.files.extend(args[i + 1..].iter().cloned());
                break;
            }
            "--no-pitch" => o.pitch = false,
            "--문턱" | "--limit" => {
                let v = args.get(i + 1).ok_or_else(|| format!("{a} 값이 없다"))?;
                let f: f64 = v.trim().parse().map_err(|_| format!("{a} 값이 수가 아니다: {v}"))?;
                if !f.is_finite() || !(0.0..=1.0).contains(&f) {
                    return Err(format!("{a} 값은 0~1 사이 유한한 수여야 한다: {v}"));
                }
                o.limit = f;
                i += 1;
            }
            _ if a.starts_with("--") => return Err(format!("모르는 선택 {a}")),
            _ => o.files.push(args[i].clone()),
        }
        i += 1;
    }
    Ok(o)
}

pub fn run(args: &[String]) -> Result<i32, String> {
    let o = parse_args(args)?;
    if o.files.is_empty() {
        return Err("사용: synk-media-gate voice-check [--문턱 0.35] [--no-pitch] [--] <소리 파일…>".into());
    }
    let out = measure_files(&o.files, o.limit, o.pitch)?;
    let json = serde_json::to_string(&out).map_err(|e| format!("JSON 쓰기 실패: {e}"))?;
    println!("{json}");
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    fn lcg(len: usize, seed: u32, amp: f64) -> Vec<f64> {
        let mut x = seed;
        (0..len)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                ((x >> 8) as f64 / (1u32 << 24) as f64 * 2.0 - 1.0) * amp
            })
            .collect()
    }

    /// f32로 한 번 줄였다 넓힌다(FFmpeg f32le를 거친 것과 같게).
    fn harmonic(sr: usize, f0: f64, secs: f64, amps: &[f64]) -> Vec<f64> {
        let n = (sr as f64 * secs) as usize;
        (0..n)
            .map(|i| {
                let t = i as f64 / sr as f64;
                let v: f64 = amps.iter().enumerate().map(|(h, a)| a * (2.0 * std::f64::consts::PI * f0 * (h + 1) as f64 * t).sin()).sum();
                v as f32 as f64
            })
            .collect()
    }

    #[test]
    fn parse_args_switch_limit_and_separator() {
        let o = parse_args(&s(&["--no-pitch", "a.wav", "--문턱", "0.2", "--", "-b.wav", "--no-pitch"])).unwrap();
        assert_eq!(o, Opts { limit: 0.2, pitch: false, files: s(&["a.wav", "-b.wav", "--no-pitch"]) });
        let o = parse_args(&s(&["--limit", "1", "x.wav"])).unwrap();
        assert_eq!((o.limit, o.pitch), (1.0, true));
        assert_eq!(parse_args(&s(&["x.wav"])).unwrap().limit, 0.35);
        for bad in [&["--문턱"][..], &["--문턱", "nan"], &["--limit", "1.5"], &["--limit", "-0.1"], &["--limit", "inf"], &["--x", "a"]] {
            assert!(parse_args(&s(bad)).is_err(), "{bad:?}");
        }
        assert!(parse_args(&s(&["--no-pitch"])).unwrap().files.is_empty());
        assert!(run(&s(&["--no-pitch"])).is_err());
    }

    #[test]
    fn hanning_640_matches_numpy_formula() {
        let w = hanning(N);
        assert_eq!(w.len(), N);
        assert!(w[0].abs() < 1e-15 && w[N - 1].abs() < 1e-15);
        for j in 0..N {
            let alt = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * j as f64 / 639.0).cos();
            assert!((w[j] - alt).abs() < 1e-12);
            assert!((w[j] - w[N - 1 - j]).abs() < 1e-15);
        }
    }

    #[test]
    fn fft4096_matches_naive_dft() {
        let fft = Fft::new(NFFT);
        let mut x = lcg(N, 5, 1.0);
        x.resize(NFFT, 0.0);
        let mut re = x.clone();
        let mut im = vec![0.0; NFFT];
        fft.forward(&mut re, &mut im);
        for &k in &[0usize, 1, 21, 22, 256, 1279, 2047, 2048] {
            let (mut sr, mut si) = (0.0_f64, 0.0_f64);
            for (n, &v) in x.iter().enumerate().take(N) {
                let a = -2.0 * std::f64::consts::PI * (k * n % NFFT) as f64 / NFFT as f64;
                sr += v * a.cos();
                si += v * a.sin();
            }
            assert!((re[k] - sr).abs() < 1e-9 && (im[k] - si).abs() < 1e-9, "k={k}");
        }
    }

    #[test]
    fn rfftfreq_band_edges() {
        let t = Tables::new();
        assert_eq!(t.fq.len(), 2049);
        assert_eq!(t.fq[0], 0.0);
        assert!((t.fq[2048] - 8000.0).abs() < 1e-9);
        // 80Hz는 20.48칸 → 21번부터, 5000Hz는 1280번(정확히 5000 → 제외)
        assert!(t.fq[20] < 80.0 && t.fq[21] > 80.0);
        assert!((t.fq[1280] - 5000.0).abs() < 1e-9);
    }

    #[test]
    fn clean_harmonic_voice_is_voiced_and_untangled() {
        let t = Tables::new();
        let x = harmonic(SR, 220.0, 1.0, &[0.5, 0.25, 0.12, 0.06]);
        let a = analyse(&x, &t);
        // 0..len−640 범위 160 hop(엄격한 <) 프레임 수
        let total = (x.len() - N).div_ceil(HOP);
        assert!(a.len() > total * 8 / 10 && a.len() <= total, "{} / {total}", a.len());
        let row = summarise("v.wav", &a, 0.35, None);
        let Row::Voiced { frames, tangled_pct, median, median_f0, .. } = row else { panic!("유성이어야 한다") };
        assert_eq!(frames, a.len());
        assert_eq!(tangled_pct, 0.0);
        assert!(median < 0.1, "{median}");
        assert!((median_f0 - 16000.0 / 73.0).abs() < 1e-9, "{median_f0}");
    }

    #[test]
    fn noise_is_tangled_or_unvoiced_and_silence_has_no_vowel() {
        let t = Tables::new();
        let a = analyse(&lcg(SR, 3, 0.4), &t);
        if !a.is_empty() {
            let Row::Voiced { median, .. } = summarise("n.wav", &a, 0.35, None) else { unreachable!() };
            assert!(median > 0.35, "{median}");
        }
        assert!(analyse(&vec![0.0; SR], &t).is_empty());
        assert!(analyse(&[], &t).is_empty());
        assert!(analyse(&vec![0.3; N], &t).is_empty(), "640개뿐이면 프레임 0(엄격한 <)");
        let row = summarise("q.wav", &[], 0.35, Some(400.0));
        assert_eq!(serde_json::to_string(&row).unwrap(), "{\"파일\":\"q.wav\",\"모음없음\":true}");
    }

    #[test]
    fn summarise_matches_numpy_stats_and_json_shape() {
        let a = [(0.1, 200.0), (0.5, 210.0), (0.4, 220.0), (0.2, 230.0)];
        let Row::Voiced { frames, tangled_pct, worst3, median, median_f0, top_pitch, .. } = summarise("x.wav", &a, 0.35, None) else { unreachable!() };
        assert_eq!(frames, 4);
        assert_eq!(tangled_pct, 50.0);
        assert_eq!(worst3, (0.2 + 0.4 + 0.5) / 3.0);
        assert_eq!(median, (0.2 + 0.4) / 2.0);
        assert_eq!(median_f0, 215.0);
        assert_eq!(top_pitch, None);
        let j = serde_json::to_string(&summarise("x.wav", &a[..1], 0.35, None)).unwrap();
        assert_eq!(j, "{\"파일\":\"x.wav\",\"프레임\":1,\"엉킨비율\":0.0,\"최악3\":0.1,\"중앙\":0.1,\"중앙기본음\":200.0,\"최고음높이\":null}");
    }

    #[test]
    fn top_pitch_finds_steady_tone() {
        let x = harmonic(P_SR, 300.0, 0.5, &[0.5, 0.2]);
        let hz = top_pitch(&x).expect("음높이");
        assert!((hz - 300.0).abs() < 3.0, "{hz}");
        let hi = harmonic(P_SR, 700.0, 0.5, &[0.5]);
        let hz = top_pitch(&hi).expect("고음");
        assert!((hz - 700.0).abs() < 7.0, "{hz}");
        assert_eq!(top_pitch(&vec![0.0; P_SR]), None);
        assert_eq!(top_pitch(&[]), None);
        // 프레임이 셋 미만(엄격한 <)이면 None
        assert_eq!(top_pitch(&harmonic(P_SR, 300.0, 0.0, &[0.5])), None);
        let short = harmonic(P_SR, 300.0, 1.0, &[0.5]);
        assert_eq!(top_pitch(&short[..P_W + P_TMAX + 2]), None);
    }

    #[test]
    fn pcm_rejects_non_finite_and_partial_sample() {
        let mut p = Pcm::new(SR);
        let bytes: Vec<u8> = [0.5f32, -0.25].iter().flat_map(|v| v.to_le_bytes()).collect();
        for c in bytes.chunks(3) {
            p.push_bytes(c).unwrap();
        }
        assert_eq!(p.finish().unwrap(), vec![0.5, -0.25]);
        let mut p = Pcm::new(SR);
        assert!(p.push_bytes(&f32::NAN.to_le_bytes()).is_err());
        let mut p = Pcm::new(SR);
        assert!(p.push_bytes(&f32::NEG_INFINITY.to_le_bytes()).is_err());
        let mut p = Pcm::new(SR);
        p.push_bytes(&[0, 0]).unwrap();
        assert!(p.finish().is_err());
        // 표본이 하나도 없으면 「모음 없음」이 아니라 오류
        let e = Pcm::new(SR).finish().unwrap_err();
        assert!(e.contains("빈 오디오"), "{e}");
        let mut p = Pcm::new(SR);
        p.push_bytes(&0.0f32.to_le_bytes()).unwrap();
        assert_eq!(p.finish().unwrap(), vec![0.0], "무음 표본 하나는 정상");
    }

    fn wav_bytes(samples: usize, declared: u32, extra_chunk: bool) -> Vec<u8> {
        let mut v = Vec::new();
        v.extend_from_slice(b"RIFF");
        v.extend_from_slice(&0u32.to_le_bytes());
        v.extend_from_slice(b"WAVE");
        v.extend_from_slice(b"fmt ");
        v.extend_from_slice(&16u32.to_le_bytes());
        v.extend_from_slice(&[3, 0, 1, 0]);
        v.extend_from_slice(&16_000u32.to_le_bytes());
        v.extend_from_slice(&64_000u32.to_le_bytes());
        v.extend_from_slice(&[4, 0, 32, 0]);
        if extra_chunk {
            // 홀수 길이 청크(덧붙임 1바이트)
            v.extend_from_slice(b"LIST");
            v.extend_from_slice(&3u32.to_le_bytes());
            v.extend_from_slice(&[1, 2, 3, 0]);
        }
        v.extend_from_slice(b"data");
        v.extend_from_slice(&declared.to_le_bytes());
        v.extend(std::iter::repeat_n(0u8, samples * 4));
        v
    }

    fn tmp_file(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("synk-voice-check-{}-{name}", std::process::id()));
        std::fs::write(&p, bytes).unwrap();
        p
    }

    #[test]
    fn wav_header_rejects_empty_and_truncated_data() {
        let ok = tmp_file("ok.wav", &wav_bytes(100, 400, true));
        assert_eq!(check_wav_header(&ok), Ok(()));
        let stream = tmp_file("stream.wav", &wav_bytes(100, u32::MAX, false));
        assert_eq!(check_wav_header(&stream), Ok(()), "길이 모름(0xFFFFFFFF)은 FFmpeg에 맡긴다");
        let empty = tmp_file("empty.wav", &wav_bytes(0, 0, false));
        assert_eq!(std::fs::metadata(&empty).unwrap().len(), 44);
        assert!(check_wav_header(&empty).unwrap_err().contains("빈 오디오"));
        // 헤더는 1만 표본이라는데 4096바이트에서 끊긴 파일
        let mut cut = wav_bytes(10_000, 40_000, false);
        cut.truncate(4096);
        let cut = tmp_file("cut.wav", &cut);
        assert!(check_wav_header(&cut).unwrap_err().contains("잘린 오디오"));
        let mut nodata = wav_bytes(0, 0, false);
        nodata.truncate(36);
        let nodata = tmp_file("nodata.wav", &nodata);
        assert!(check_wav_header(&nodata).unwrap_err().contains("data 청크가 없다"));
        let mut overrun = wav_bytes(0, 0, false);
        overrun.truncate(36);
        overrun.extend_from_slice(b"junk");
        overrun.extend_from_slice(&u32::MAX.to_le_bytes());
        let overrun = tmp_file("overrun.wav", &overrun);
        assert!(check_wav_header(&overrun).unwrap_err().contains("data 청크가 없다"));
        let other = tmp_file("other.mp3", b"ID3\x04\x00not a wav file at all");
        assert_eq!(check_wav_header(&other), Ok(()), "RIFF/WAVE가 아니면 FFmpeg에 맡긴다");
        let tiny = tmp_file("tiny.bin", b"RIFF");
        assert_eq!(check_wav_header(&tiny), Ok(()));
        for p in [ok, stream, empty, cut, nodata, overrun, other, tiny] {
            let _ = std::fs::remove_file(p);
        }
    }

    #[test]
    fn missing_file_fails_whole_run() {
        let e = measure_files(&s(&["__없는_목소리__.wav"]), 0.35, true).unwrap_err();
        assert!(e.contains("파일이 없다"), "{e}");
    }
}
