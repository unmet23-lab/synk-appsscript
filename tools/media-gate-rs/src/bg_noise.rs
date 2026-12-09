//! 바탕 잡음 재기(tools/바탕잡음.py `measure()`) Rust + SIMD 판.
//!
//! 사용:
//!   synk-media-gate bg-noise [--] <소리·영상 파일…>
//!
//! 파일마다 `ffmpeg -ac 1 -ar 32000 -f f32le`로 풀어 1초 칸마다
//!  - RMS(`sum_sq_f32_to_f64`, NumPy pairwise 순서) → dB, −60dB 아래 칸은 뺀다
//!  - 2048점 Hann 창 · 1024 hop 프레임의 1~12kHz(705칸) 스펙트럼 평탄도(기하 평균 ÷ 산술 평균)의 평균
//!
//! 을 내고, 평탄도 가운데값 · 0.30 넘는 칸 비율 · 칸 수 · 음량 표준편차 · 음량 가운데값을 Python과 같은 자리로 반올림한다.
//! 파일은 최대 4개를 동시에 재고 출력 순서는 입력 순서다. `"파일"`에는 입력 인자 원문을 그대로 둔다.

use crate::common::{self, FfError};
use crate::simd;
use serde::Serialize;
use std::ffi::OsString;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::thread;

pub const SR: usize = 32_000;
pub const N: usize = 2048;
pub const HOP: usize = 1024;
/// rfftfreq(2048, 1/32000) = k × 15.625Hz → 1000Hz = 64번, 12000Hz = 768번.
const BAND_LO: usize = 64;
const BAND_HI: usize = 768;
const BAND_LEN: usize = BAND_HI - BAND_LO + 1; // 705
const QUIET_DB: f64 = -60.0;
const NOISE_FLAT: f64 = 0.30;
/// 한 파일에서 받아들이는 최대 표본 수(4시간). 넘으면 이 실행 전체를 실패로 돌려 Python으로 넘긴다.
const MAX_SAMPLES: u64 = (SR as u64) * 3600 * 4;
const TIMEOUT_SEC: u64 = 120;
const MAX_THREADS: usize = 4;

const FAIL_SHORT: &str = "1초보다 짧거나 읽지 못했다";
const FAIL_QUIET: &str = "소리가 거의 없다(1초 칸이 모두 \u{2212}60dB 아래)";

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Measure {
    #[serde(rename = "파일")]
    pub file: String,
    #[serde(rename = "길이")]
    pub length: f64,
    #[serde(rename = "못잼", skip_serializing_if = "Option::is_none")]
    pub fail: Option<String>,
    #[serde(rename = "평탄도", skip_serializing_if = "Option::is_none")]
    pub flatness: Option<f64>,
    #[serde(rename = "잡음초비율", skip_serializing_if = "Option::is_none")]
    pub noise_ratio: Option<f64>,
    #[serde(rename = "초수", skip_serializing_if = "Option::is_none")]
    pub seconds: Option<usize>,
    #[serde(rename = "흔들림dB", skip_serializing_if = "Option::is_none")]
    pub sway_db: Option<f64>,
    #[serde(rename = "음량dB", skip_serializing_if = "Option::is_none")]
    pub level_db: Option<f64>,
}

// ── 2048점 기수 2 FFT(f64) ──

pub struct Fft {
    tw_re: Vec<f64>,
    tw_im: Vec<f64>,
    rev: Vec<usize>,
}

impl Fft {
    pub fn new() -> Self {
        let bits = N.trailing_zeros();
        let rev = (0..N).map(|i| i.reverse_bits() >> (usize::BITS - bits)).collect();
        let (mut tw_re, mut tw_im) = (Vec::with_capacity(N / 2), Vec::with_capacity(N / 2));
        for k in 0..N / 2 {
            let ang = -2.0 * std::f64::consts::PI * k as f64 / N as f64;
            tw_re.push(ang.cos());
            tw_im.push(ang.sin());
        }
        Fft { tw_re, tw_im, rev }
    }

    /// 제자리 복소 FFT(시간 솎음, 정규화 없음 — `np.fft.rfft`와 같은 꼴).
    pub fn forward(&self, re: &mut [f64], im: &mut [f64]) {
        assert!(re.len() == N && im.len() == N);
        for i in 0..N {
            let j = self.rev[i];
            if i < j {
                re.swap(i, j);
                im.swap(i, j);
            }
        }
        let mut len = 2usize;
        while len <= N {
            let half = len / 2;
            let step = N / len;
            let mut start = 0usize;
            while start < N {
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

/// `np.hanning(2048)` — NumPy 구현 그대로 `0.5 + 0.5·cos(π·n / (M−1))`, n = 1−M, 3−M, …, M−1
/// (= `0.5 − 0.5·cos(2π·i / 2047)`, 분모 N − 1).
pub fn hanning() -> Vec<f64> {
    let m = N as f64;
    (0..N)
        .map(|i| {
            let n = (1.0 - m) + 2.0 * i as f64;
            0.5 + 0.5 * (std::f64::consts::PI * n / (m - 1.0)).cos()
        })
        .collect()
}

/// `np.median` — 짝수 개면 가운데 둘의 평균.
pub fn np_median(v: &[f64]) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s[m]
    } else {
        (s[m - 1] + s[m]) / 2.0
    }
}

/// `np.std(v)`(ddof=0) — 평균 · 편차 제곱 합을 NumPy pairwise 순서로.
pub fn np_std(v: &[f64]) -> f64 {
    let n = v.len() as f64;
    let mean = simd::np_pairwise_sum_f64(v) / n;
    let sq: Vec<f64> = v.iter().map(|&x| {
        let d = x - mean;
        d * d
    }).collect();
    (simd::np_pairwise_sum_f64(&sq) / n).sqrt()
}

/// 1초 칸을 흘려 받으며 재는 상태.
pub struct Meter<'a> {
    fft: &'a Fft,
    window: &'a [f64],
    seg: Vec<f32>,
    carry: [u8; 4],
    carry_len: usize,
    total: u64,
    flats: Vec<f64>,
    levels: Vec<f64>,
    re: Vec<f64>,
    im: Vec<f64>,
    p: Vec<f64>,
    lp: Vec<f64>,
    fl: Vec<f64>,
}

impl<'a> Meter<'a> {
    pub fn new(fft: &'a Fft, window: &'a [f64]) -> Self {
        Meter {
            fft,
            window,
            seg: Vec::with_capacity(SR),
            carry: [0; 4],
            carry_len: 0,
            total: 0,
            flats: Vec::new(),
            levels: Vec::new(),
            re: vec![0.0; N],
            im: vec![0.0; N],
            p: vec![0.0; BAND_LEN],
            lp: vec![0.0; BAND_LEN],
            fl: Vec::with_capacity(32),
        }
    }

    /// f32le 바이트 조각(4바이트 경계가 조각 사이에 걸려도 된다).
    pub fn push_bytes(&mut self, mut chunk: &[u8]) -> Result<(), String> {
        if self.carry_len > 0 {
            let need = 4 - self.carry_len;
            let take = need.min(chunk.len());
            self.carry[self.carry_len..self.carry_len + take].copy_from_slice(&chunk[..take]);
            self.carry_len += take;
            chunk = &chunk[take..];
            if self.carry_len < 4 {
                return Ok(());
            }
            let v = f32::from_le_bytes(self.carry);
            self.carry_len = 0;
            self.push_sample(v)?;
        }
        let whole = chunk.len() / 4 * 4;
        for b in chunk[..whole].as_chunks::<4>().0 {
            self.push_sample(f32::from_le_bytes(*b))?;
        }
        let rest = &chunk[whole..];
        self.carry[..rest.len()].copy_from_slice(rest);
        self.carry_len = rest.len();
        Ok(())
    }

    #[inline]
    fn push_sample(&mut self, v: f32) -> Result<(), String> {
        if !v.is_finite() {
            return Err("비유한 오디오 표본(NaN/Inf)".into());
        }
        self.total += 1;
        if self.total > MAX_SAMPLES {
            return Err(format!("표본이 {}시간 분량을 넘는다", MAX_SAMPLES / SR as u64 / 3600));
        }
        self.seg.push(v);
        if self.seg.len() == SR {
            self.second();
            self.seg.clear();
        }
        Ok(())
    }

    /// 한 1초 칸(바탕잡음.py `for s in range(0, len(x) - SR + 1, SR)` 몸통).
    fn second(&mut self) {
        let rms = (simd::sum_sq_f32_to_f64(&self.seg) / SR as f64).sqrt();
        let db = 20.0 * (rms + 1e-12).log10();
        if db < QUIET_DB {
            return;
        }
        self.levels.push(db);
        self.fl.clear();
        let mut i = 0usize;
        while i + N <= SR {
            for j in 0..N {
                self.re[j] = self.seg[i + j] as f64 * self.window[j];
                self.im[j] = 0.0;
            }
            self.fft.forward(&mut self.re, &mut self.im);
            for k in 0..BAND_LEN {
                // np.abs(복소수) = hypot, 그다음 ** 2
                let h = self.re[BAND_LO + k].hypot(self.im[BAND_LO + k]);
                self.p[k] = h * h + 1e-18;
                self.lp[k] = self.p[k].ln();
            }
            let geo = (simd::np_pairwise_sum_f64(&self.lp) / BAND_LEN as f64).exp();
            let arith = simd::np_pairwise_sum_f64(&self.p) / BAND_LEN as f64;
            self.fl.push(geo / arith);
            i += HOP;
        }
        self.flats.push(simd::np_pairwise_sum_f64(&self.fl) / self.fl.len() as f64);
    }

    pub fn total(&self) -> u64 {
        self.total
    }

    pub fn finish(self, file: String) -> Measure {
        let length = common::py_round(self.total as f64 / SR as f64, 2);
        let mut out = Measure {
            file,
            length,
            fail: None,
            flatness: None,
            noise_ratio: None,
            seconds: None,
            sway_db: None,
            level_db: None,
        };
        if self.total < SR as u64 {
            out.fail = Some(FAIL_SHORT.into());
            return out;
        }
        if self.flats.is_empty() {
            out.fail = Some(FAIL_QUIET.into());
            return out;
        }
        let n = self.flats.len();
        out.flatness = Some(common::py_round(np_median(&self.flats), 3));
        let noisy = self.flats.iter().filter(|&&f| f >= NOISE_FLAT).count();
        out.noise_ratio = Some(common::py_round(noisy as f64 / n as f64, 2));
        out.seconds = Some(n);
        out.sway_db = Some(common::py_round(np_std(&self.levels), 2));
        out.level_db = Some(common::py_round(np_median(&self.levels), 1));
        out
    }
}

/// 파일 하나를 잰다. 파일이 없거나 못 읽으면 `못잼`, FFmpeg가 없거나 시간 초과 · 상한 초과 · 부분 PCM 뒤 비정상 종료면 `Err`(실행 전체 실패).
fn measure_file(orig: &str, fft: &Fft, window: &[f64]) -> Result<Measure, String> {
    let mut meter = Meter::new(fft, window);
    let abs = match common::abs_path(orig) {
        Ok(p) if p.is_file() => p,
        _ => return Ok(meter.finish(orig.to_string())),
    };
    let args: Vec<OsString> = vec![
        "-nostdin".into(),
        "-v".into(),
        "error".into(),
        "-i".into(),
        abs.into_os_string(),
        "-ac".into(),
        "1".into(),
        "-ar".into(),
        SR.to_string().into(),
        "-f".into(),
        "f32le".into(),
        "-".into(),
    ];
    let res = common::run_ffmpeg(&args, common::timeout(TIMEOUT_SEC), |chunk| meter.push_bytes(chunk), |_line| Ok(()));
    match res {
        // 정상 종료, 또는 한 표본도 못 읽은 실패(소리 없는 MP4)는 읽은 그대로 잰다(짧음으로 못잼).
        Ok(o) if o.code == 0 || meter.total() == 0 => Ok(meter.finish(orig.to_string())),
        // 앞부분만 읽다 FFmpeg가 실패하면 실행 전체를 실패(종료 2)로 끝내 호출부가 파이썬 measure()로 다시 재게 한다.
        Ok(o) => Err(format!("ffmpeg 실패(종료 {}) — {}", o.code, o.stderr_tail)),
        Err(FfError::NotFound) => Err(FfError::NotFound.message("")),
        Err(e) => Err(e.message(&format!("바탕 잡음({})", file_name(orig)))),
    }
}

fn file_name(s: &str) -> String {
    std::path::Path::new(s).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "?".into())
}

/// `--`가 있으면 그 뒤가 모두 파일, 없으면 바탕잡음.py처럼 `--`로 시작하는 낱말을 뺀 나머지.
fn parse_files(args: &[String]) -> Vec<String> {
    if let Some(k) = args.iter().position(|a| a == "--") {
        let mut files: Vec<String> = args[..k].iter().filter(|a| !a.starts_with("--")).cloned().collect();
        files.extend(args[k + 1..].iter().cloned());
        return files;
    }
    args.iter().filter(|a| !a.starts_with("--")).cloned().collect()
}

pub fn measure_files(files: &[String]) -> Result<Vec<Measure>, String> {
    let fft = Fft::new();
    let window = hanning();
    let slots: Vec<Mutex<Option<Result<Measure, String>>>> = files.iter().map(|_| Mutex::new(None)).collect();
    let next = AtomicUsize::new(0);
    let workers = MAX_THREADS.min(files.len()).max(1);
    thread::scope(|s| {
        for _ in 0..workers {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::SeqCst);
                if i >= files.len() {
                    break;
                }
                let r = measure_file(&files[i], &fft, &window);
                let failed = r.is_err();
                if let Ok(mut g) = slots[i].lock() {
                    *g = Some(r);
                }
                if failed {
                    // 한 파일이 실행 전체를 실패시키면 남은 파일은 재지 않는다.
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

pub fn run(args: &[String]) -> Result<i32, String> {
    let files = parse_files(args);
    if files.is_empty() {
        return Err("사용: synk-media-gate bg-noise [--] <소리·영상 파일…>".into());
    }
    let out = measure_files(&files)?;
    let json = serde_json::to_string(&out).map_err(|e| format!("JSON 쓰기 실패: {e}"))?;
    println!("{json}");
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lcg_noise(len: usize, seed: u32, amp: f32) -> Vec<f32> {
        let mut x = seed;
        (0..len)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                ((x >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0) * amp
            })
            .collect()
    }

    fn feed(samples: &[f32], split: usize) -> Measure {
        let fft = Fft::new();
        let w = hanning();
        let mut m = Meter::new(&fft, &w);
        let bytes: Vec<u8> = samples.iter().flat_map(|v| v.to_le_bytes()).collect();
        for c in bytes.chunks(split) {
            m.push_bytes(c).unwrap();
        }
        m.finish("x.wav".into())
    }

    #[test]
    fn fft_matches_naive_dft() {
        let fft = Fft::new();
        let x: Vec<f64> = lcg_noise(N, 7, 1.0).iter().map(|&v| v as f64).collect();
        let mut re = x.clone();
        let mut im = vec![0.0; N];
        fft.forward(&mut re, &mut im);
        for &k in &[0usize, 1, 2, 64, 100, 511, 512, 768, 1023, 1024] {
            let (mut sr, mut si) = (0.0_f64, 0.0_f64);
            for (n, &v) in x.iter().enumerate() {
                let a = -2.0 * std::f64::consts::PI * (k * n % N) as f64 / N as f64;
                sr += v * a.cos();
                si += v * a.sin();
            }
            assert!((re[k] - sr).abs() < 1e-9 && (im[k] - si).abs() < 1e-9, "k={k}: {} {} vs {sr} {si}", re[k], im[k]);
        }
    }

    #[test]
    fn hanning_matches_numpy_shape() {
        let w = hanning();
        assert_eq!(w.len(), N);
        assert!(w[0].abs() < 1e-15 && w[N - 1].abs() < 1e-15);
        for i in 0..N {
            assert!((w[i] - w[N - 1 - i]).abs() < 1e-15);
            let alt = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * i as f64 / (N - 1) as f64).cos();
            assert!((w[i] - alt).abs() < 1e-12);
        }
    }

    #[test]
    fn median_and_std_follow_numpy() {
        assert_eq!(np_median(&[3.0, 1.0, 2.0]), 2.0);
        assert_eq!(np_median(&[4.0, 1.0, 2.0, 3.0]), 2.5);
        let v = [-20.0, -22.0, -21.0, -25.0];
        let mean = -22.0;
        let want = ((4.0 + 0.0 + 1.0 + 9.0) / 4.0_f64).sqrt();
        assert!((np_std(&v) - want).abs() < 1e-12, "{} {want} {mean}", np_std(&v));
    }

    #[test]
    fn white_noise_is_flat_and_sine_is_not() {
        let noise = lcg_noise(SR * 3 + 777, 11, 0.3);
        let m = feed(&noise, 4093);
        assert_eq!(m.fail, None);
        assert_eq!(m.seconds, Some(3));
        assert!(m.flatness.unwrap() > 0.5, "{m:?}");
        assert_eq!(m.noise_ratio, Some(1.0));
        assert_eq!(m.length, 3.02);

        let sine: Vec<f32> = (0..SR * 2).map(|i| (0.5 * (2.0 * std::f64::consts::PI * 3000.0 * i as f64 / SR as f64).sin()) as f32).collect();
        let s = feed(&sine, 65536);
        assert!(s.flatness.unwrap() < 0.1, "{s:?}");
        assert_eq!(s.noise_ratio, Some(0.0));
        assert!((s.level_db.unwrap() - (-9.0)).abs() < 0.11, "{s:?}");
    }

    #[test]
    fn short_and_quiet_inputs_report_python_reasons() {
        let short = feed(&lcg_noise(SR - 1, 3, 0.3), 1000);
        assert_eq!(short.fail.as_deref(), Some(FAIL_SHORT));
        assert_eq!(short.length, 1.0);
        let empty = feed(&[], 7);
        assert_eq!(empty.fail.as_deref(), Some(FAIL_SHORT));
        assert_eq!(empty.length, 0.0);
        let quiet = feed(&lcg_noise(SR * 2, 5, 1e-5), 333);
        assert_eq!(quiet.fail.as_deref(), Some(FAIL_QUIET));
        assert!(FAIL_QUIET.contains('\u{2212}'));
        let j = serde_json::to_string(&quiet).unwrap();
        assert_eq!(j, "{\"파일\":\"x.wav\",\"길이\":2.0,\"못잼\":\"소리가 거의 없다(1초 칸이 모두 −60dB 아래)\"}");
    }

    #[test]
    fn non_finite_sample_aborts() {
        let fft = Fft::new();
        let w = hanning();
        let mut m = Meter::new(&fft, &w);
        assert!(m.push_bytes(&1.0f32.to_le_bytes()).is_ok());
        assert!(m.push_bytes(&f32::NAN.to_le_bytes()).is_err());
        let mut m2 = Meter::new(&fft, &w);
        assert!(m2.push_bytes(&f32::INFINITY.to_le_bytes()).is_err());
    }

    #[test]
    fn byte_split_does_not_change_result() {
        let noise = lcg_noise(SR * 2 + 5, 17, 0.2);
        let a = feed(&noise, 1);
        let b = feed(&noise, 3);
        let c = feed(&noise, 1 << 16);
        assert_eq!(a, b);
        assert_eq!(b, c);
    }

    #[test]
    fn parse_files_keeps_dash_names_after_separator() {
        let a: Vec<String> = ["--python", "a.wav", "--", "-b.wav", "--c.wav"].iter().map(|s| s.to_string()).collect();
        assert_eq!(parse_files(&a), vec!["a.wav", "-b.wav", "--c.wav"]);
        let b: Vec<String> = ["a.wav", "--x", "b.wav"].iter().map(|s| s.to_string()).collect();
        assert_eq!(parse_files(&b), vec!["a.wav", "b.wav"]);
    }

    #[test]
    fn missing_file_is_not_measurable_without_failing_run() {
        let out = measure_files(&["__없는_파일__.wav".to_string()]).unwrap();
        assert_eq!(out[0].file, "__없는_파일__.wav");
        assert_eq!(out[0].fail.as_deref(), Some(FAIL_SHORT));
        assert_eq!(out[0].length, 0.0);
    }
}
