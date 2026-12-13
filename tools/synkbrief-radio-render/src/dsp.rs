//! PCM16 processing. JS supplies the validated RIFF chunk offsets and the
//! locale-dependent speaker order. Only the small per-window results cross IPC.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::process::{Command, Stdio};

pub const COMMANDS: &[&str] = &[
    "--dsp-info",
    "wav-boredom-map",
    "wav-balance",
    "wav-spatialize",
];
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const CHUNK: usize = 48000;
const SCALE: f64 = 32768.0;
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    data_offset: u64,
    total_samples: usize,
    channels: usize,
    sample_rate: usize,
    #[serde(default)]
    segments: Vec<Segment>,
    stage: Option<String>,
    header: Option<Vec<u8>>,
    fade: Option<usize>,
    amount: Option<f64>,
    hash_bin: Option<String>,
}
#[derive(Deserialize)]
struct Segment {
    start: i64,
    end: i64,
    target: Option<Target>,
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
struct Target {
    pan: f64,
    gain: f64,
    src: Source,
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Source {
    Left,
    Right,
    Mono,
    Stereo,
}
#[derive(Default, Clone, Copy, Serialize)]
struct Energy {
    n: usize,
    sl: f64,
    sr: f64,
    sm: f64,
}
fn sample(p: &[u8]) -> f64 {
    i16::from_le_bytes([p[0], p[1]]) as f64 / SCALE
}

// Every squared PCM16 value has a common power-of-two denominator. The
// 48k-frame partial sums (including the half-sample mix) fit in 53 bits.
#[cfg(target_arch = "x86_64")]
fn stereo_energy(p: &[u8]) -> Energy {
    use std::arch::x86_64::*;
    // SAFETY: SSE2 is baseline on x86_64. Each load reads one exact 4-byte frame.
    unsafe {
        let mut lr = _mm_setzero_pd();
        let mut mono = _mm_setzero_pd();
        for frame in p.as_chunks::<4>().0 {
            let pair = _mm_cvtsi32_si128(i32::from_le_bytes(*frame));
            let v = _mm_cvtepi32_pd(_mm_unpacklo_epi16(pair, _mm_srai_epi16(pair, 15)));
            lr = _mm_add_pd(lr, _mm_mul_pd(v, v));
            let sum = _mm_add_sd(v, _mm_unpackhi_pd(v, v));
            mono = _mm_add_sd(mono, _mm_mul_sd(sum, sum));
        }
        Energy {
            n: p.len() / 4,
            sl: _mm_cvtsd_f64(lr) / (SCALE * SCALE),
            sr: _mm_cvtsd_f64(_mm_unpackhi_pd(lr, lr)) / (SCALE * SCALE),
            sm: _mm_cvtsd_f64(mono) / (4.0 * SCALE * SCALE),
        }
    }
}
fn energy(p: &[u8], ch: usize) -> Energy {
    #[cfg(target_arch = "x86_64")]
    if ch == 2 {
        return stereo_energy(p);
    }
    let mut e = Energy::default();
    for frame in p.chunks_exact(2 * ch) {
        let l = sample(frame);
        let r = if ch == 1 { l } else { sample(&frame[2..]) };
        let m = (l + r) * 0.5;
        e.n += 1;
        e.sl += l * l;
        e.sr += r * r;
        e.sm += m * m;
    }
    e
}
fn hit(segs: &[Segment], idx: &mut usize, frame: usize) -> Option<usize> {
    while *idx < segs.len() && segs[*idx].end <= frame as i64 {
        *idx += 1
    }
    segs.get(*idx)
        .filter(|s| s.start <= frame as i64)
        .map(|_| *idx)
}
fn chunks(
    mut f: File,
    c: &Config,
    mut visit: impl FnMut(&[u8], usize) -> Result<()>,
) -> Result<()> {
    let stride = c.channels * 2;
    f.seek(SeekFrom::Start(c.data_offset))?;
    let mut buf = vec![0; CHUNK * stride];
    for first in (0..c.total_samples).step_by(CHUNK) {
        let n = (c.total_samples - first).min(CHUNK) * stride;
        f.read_exact(&mut buf[..n])?;
        visit(&buf[..n], first)?;
    }
    Ok(())
}
fn balance(f: File, c: &Config) -> Result<Value> {
    let mut acc = vec![Energy::default(); c.segments.len()];
    let len = ((c.sample_rate as f64 * 0.02).round() as usize).max(1);
    let mut idx = 0;
    chunks(f, c, |p, first| {
        for (i, block) in p.chunks(len * 2 * c.channels).enumerate() {
            let n = block.len() / (2 * c.channels);
            if let Some(k) = hit(&c.segments, &mut idx, first + i * len + n / 2) {
                let e = energy(block, c.channels);
                if 10.0 * ((e.sl + e.sr) / (2 * n) as f64).log10() < -55.0 {
                    continue;
                }
                let a = &mut acc[k];
                a.n += n;
                a.sl += e.sl;
                a.sr += e.sr;
                a.sm += e.sm;
            }
        }
        Ok(())
    })?;
    Ok(json!({"engine":"rust","acc":acc}))
}
fn boredom(f: File, c: &Config) -> Result<Value> {
    let len = ((c.sample_rate as f64 * 0.1).round() as usize).max(1);
    let mut power = Vec::new();
    let mut sum = 0.0;
    let mut used = 0;
    chunks(f, c, |mut p, _| {
        while !p.is_empty() {
            let n = (len - used).min(p.len() / (2 * c.channels));
            let (block, rest) = p.split_at(n * 2 * c.channels);
            p = rest;
            if c.channels <= 2 && len * c.channels < (1 << 23) {
                let e = energy(block, c.channels);
                sum += if c.channels == 1 { e.sl } else { e.sl + e.sr };
            } else {
                for v in block.as_chunks::<2>().0 {
                    let x = sample(v);
                    sum += x * x
                }
            }
            used += n;
            if used == len {
                power.push(sum / (used * c.channels) as f64);
                sum = 0.0;
                used = 0
            }
        }
        Ok(())
    })?;
    if used > 0 {
        power.push(sum / (used * c.channels) as f64)
    }
    Ok(json!({"engine":"rust","power":power}))
}
fn limit(x: f64) -> f64 {
    let span = 0.89125 - 0.7;
    if x.abs() <= 0.7 {
        x
    } else {
        x.signum() * (0.7 + span * ((x.abs() - 0.7) / span).tanh())
    }
}
impl Target {
    fn gains(self) -> (f64, f64) {
        let angle = (self.pan + 1.0) * std::f64::consts::PI / 4.0;
        (
            angle.cos() * std::f64::consts::SQRT_2,
            angle.sin() * std::f64::consts::SQRT_2,
        )
    }
    fn mix(self, l: f64, r: f64, amount: f64, (gl, gr): (f64, f64)) -> [f64; 2] {
        if self.pan == 0.0 {
            return [limit(l * self.gain), limit(r * self.gain)];
        }
        let m = match self.src {
            Source::Left => l,
            Source::Right => r,
            _ => (l + r) * 0.5,
        };
        let k = (self.pan.abs() / amount).min(1.0);
        [
            limit((l + (m - l) * k) * gl * self.gain),
            limit((r + (m - r) * k) * gr * self.gain),
        ]
    }
}
fn spatialize(f: File, c: &Config) -> Result<Value> {
    if c.total_samples > u32::MAX as usize / 4 {
        return Err("WAV data too large".into());
    }
    let fade = c.fade.ok_or("fade")?.max(1);
    let amount = c.amount.ok_or("amount")?;
    let mut output = File::create_new(c.stage.as_ref().ok_or("stage")?)?;
    // Reuse the workspace's sha2 0.10 stream without a second WAV read.
    let mut hash = c
        .hash_bin
        .as_ref()
        .map(|bin| {
            let mut cmd = Command::new(bin);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            cmd.args(["stream-sha256", "-"])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()
        })
        .transpose()?;
    let mut write = |buf: &[u8]| -> Result<()> {
        output.write_all(buf)?;
        if let Some(child) = hash.as_mut() {
            child.stdin.as_mut().ok_or("sha256 stdin")?.write_all(buf)?
        }
        Ok(())
    };
    write(c.header.as_ref().ok_or("header")?)?;
    let target = |key: Option<usize>, prev: Source| {
        let mut t = key.and_then(|k| c.segments[k].target).unwrap_or(Target {
            pan: 0.0,
            gain: 1.0,
            src: prev,
        });
        if t.pan == 0.0 {
            t.src = prev
        }
        t
    };
    let mut idx = 0;
    let mut key = hit(&c.segments, &mut idx, 0);
    let mut cur = target(key, Source::Mono);
    let (mut from, mut to, mut pos) = (cur, cur, fade);
    let mut gains = cur.gains();
    let mut peak = 0.0_f64;
    let mut out = Vec::with_capacity(CHUNK * 4);
    chunks(f, c, |p, first| {
        out.clear();
        for (i, s) in p.chunks_exact(2 * c.channels).enumerate() {
            let next = hit(&c.segments, &mut idx, first + i);
            if key != next {
                key = next;
                let t = target(key, cur.src);
                if t != to {
                    from = cur;
                    to = t;
                    pos = 0
                }
            }
            if pos < fade {
                pos += 1;
                let w = 0.5 - 0.5 * (std::f64::consts::PI * pos as f64 / fade as f64).cos();
                cur = Target {
                    pan: from.pan + (to.pan - from.pan) * w,
                    gain: from.gain + (to.gain - from.gain) * w,
                    src: if w < 0.5 { from.src } else { to.src },
                };
                gains = cur.gains();
            }
            let l = sample(s);
            let r = if c.channels == 1 { l } else { sample(&s[2..]) };
            for y in cur.mix(l, r, amount, gains) {
                peak = peak.max(y.abs());
                out.extend_from_slice(&(((y * SCALE + 0.5).floor()) as i16).to_le_bytes());
            }
        }
        write(&out)
    })?;
    output.sync_all()?;
    let digest = if let Some(child) = hash {
        let res = child.wait_with_output()?;
        if !res.status.success() {
            return Err("sha256 failed".into());
        }
        serde_json::from_slice::<Value>(&res.stdout)?["sha256"].clone()
    } else {
        Value::Null
    };
    Ok(json!({"engine":"rust","peak":peak,"sha256":digest}))
}
pub fn run(cmd: &str) -> Result<Value> {
    if cmd == "--dsp-info" {
        return Ok(json!({"engine":"rust","commands":COMMANDS,"sse2":cfg!(target_arch="x86_64")}));
    }
    let file = File::open(std::env::args().nth(2).ok_or("input WAV")?)?;
    let c: Config = serde_json::from_reader(std::io::stdin().lock())?;
    if !(1..=32).contains(&c.channels)
        || (cmd != "wav-boredom-map" && c.channels > 2)
        || !(1..=1_000_000).contains(&c.sample_rate)
        || c.data_offset > file.metadata()?.len()
        || c.total_samples as u64
            > (file.metadata()?.len() - c.data_offset) / (c.channels * 2) as u64
    {
        return Err("invalid PCM bounds".into());
    }
    match cmd {
        "wav-balance" => balance(file, &c),
        "wav-spatialize" => spatialize(file, &c),
        _ => boredom(file, &c),
    }
}
