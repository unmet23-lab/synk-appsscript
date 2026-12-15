//! One decoder per stream. The PGM muxer interleaves independent fps/scale
//! branches without deriving a lower-rate frame from an already resampled one.
use crate::{common, media_fp, motion_color};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::Path;

#[path = "white.rs"]
mod white;

struct Norm {
    mean: f64,
    z: Vec<f64>,
}
impl Norm {
    fn new(values: impl Iterator<Item = u8>) -> Self {
        let mut z: Vec<f64> = values.map(f64::from).collect();
        let mean = z.iter().sum::<f64>() / z.len() as f64;
        let std = (z.iter().map(|v| (v - mean) * (v - mean)).sum::<f64>() / z.len() as f64).sqrt();
        if std < 6.0 {
            z.clear()
        } else {
            for v in &mut z {
                *v = (*v - mean) / std
            }
        }
        Self { mean, z }
    }
    fn corr(&self, b: &Self, composition: bool) -> f64 {
        if self.z.is_empty() || b.z.is_empty() {
            return if self.z.is_empty() == b.z.is_empty()
                && (composition || (self.mean - b.mean).abs() <= 40.)
            {
                1.
            } else {
                0.
            };
        }
        // Preserve JS reduction order, including division rather than reciprocal multiplication.
        self.z.iter().zip(&b.z).fold(0., |c, (x, y)| c + x * y) / self.z.len() as f64
    }
}

#[derive(Default)]
struct Visual {
    anchor: Option<Norm>,
    start: usize,
    count: usize,
    segments: Vec<Value>,
    lag: VecDeque<Norm>,
    diff: Vec<f64>,
    cuts: Vec<f64>,
    gray: Option<std::fs::File>,
}
impl Visual {
    fn close(&mut self) {
        if self.count > self.start {
            self.segments.push(json!({"start":self.start as f64*0.25,"end":self.count as f64*0.25,"length":(self.count-self.start) as f64*0.25}));
            self.start = self.count;
        }
    }
    fn frame(&mut self, p: &[u8]) -> Result<(), String> {
        match p.len() {
            9216 => {
                let f = Norm::new(
                    p.as_chunks::<72>()
                        .0
                        .iter()
                        .skip(10)
                        .take(108)
                        .flat_map(|row| row[6..66].iter().copied()),
                );
                if self.anchor.as_ref().is_none_or(|a| a.corr(&f, true) < 0.8) {
                    self.close();
                    self.anchor = Some(f)
                }
                self.count += 1;
            }
            5184 => {
                let t = self.diff.len() as f64 / 10.;
                let f = Norm::new(p.iter().copied());
                if self.cuts.is_empty() {
                    self.cuts.push(0.)
                }
                if self.lag.back().is_some_and(|a| a.corr(&f, false) < 0.55)
                    && t - self.cuts.last().unwrap() >= 0.2
                {
                    self.cuts.push(t)
                }
                // beatTimes uses i-3 as well as the adjacent pair. Only the
                // three small normalized descriptors survive the raw frame.
                let d = if self.lag.len() == 3 {
                    (1. - self.lag.pop_front().unwrap().corr(&f, false)).max(0.)
                } else {
                    0.
                };
                self.diff.push(d);
                self.lag.push_back(f);
            }
            _ => self
                .gray
                .as_mut()
                .ok_or("unexpected PGM")?
                .write_all(p)
                .map_err(|e| e.to_string())?,
        }
        Ok(())
    }
    fn feed(&mut self, buf: &mut Vec<u8>, chunk: &[u8]) -> Result<(), String> {
        buf.extend_from_slice(chunk);
        let mut offset = 0;
        while buf.len() - offset >= 16 {
            let p = &buf[offset..];
            let (header, n) = if p.starts_with(b"P5\n72 128\n255\n") {
                (14, 9216)
            } else if p.starts_with(b"P5\n54 96\n255\n") {
                (13, 5184)
            } else if p.starts_with(b"P5\n540 960\n255\n") {
                (15, white::W * white::H)
            } else {
                return Err(format!("invalid PGM header {:?}", &p[..16]));
            };
            if p.len() < header + n {
                break;
            }
            self.frame(&p[header..header + n])?;
            offset += header + n;
        }
        buf.drain(..offset);
        Ok(())
    }
}

#[derive(Default, serde::Serialize)]
struct Audio {
    duration: Option<f64>,
    runs: Vec<Value>,
    #[serde(skip)]
    start: Option<f64>,
}

impl Audio {
    fn end(&mut self, end: f64) {
        if let Some(start) = self.start.take() {
            self.runs.push(json!({"start":start,"end":end}));
        }
    }

    fn line(&mut self, line: &str) {
        if self.duration.is_none() {
            if let Some((_, rest)) = line.split_once("Duration: ") {
                let mut fields = rest
                    .split(',')
                    .next()
                    .unwrap_or("")
                    .split(':')
                    .map(str::parse::<f64>);
                if let (Some(Ok(h)), Some(Ok(m)), Some(Ok(s))) =
                    (fields.next(), fields.next(), fields.next())
                {
                    self.duration = Some(h * 3600.0 + m * 60.0 + s);
                }
            }
        }
        if let Some(start) = number(line, "silence_start: ") {
            self.start = Some(start)
        }
        if let Some(end) = number(line, "silence_end: ") {
            self.end(end)
        }
    }
}

#[derive(Default)]
struct Log {
    audio: Audio,
    summary: String,
    errors: String,
    times: Vec<Option<f64>>,
    diffs: Vec<[f64; 2]>,
}
fn number(line: &str, key: &str) -> Option<f64> {
    line.split_once(key)?
        .1
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}
// Each metadata filter owns a file. Parsing FFmpeg's shared diagnostic
// stream can lose or combine lines when it prints another output header.
fn read_frames(
    mut input: impl std::io::BufRead,
    mut accept: impl FnMut(&str, &str) -> Result<(), String>,
) -> Result<usize, String> {
    let read = |input: &mut dyn std::io::BufRead, buf: &mut String| -> Result<bool, String> {
        buf.clear();
        if input.read_line(buf).map_err(|e| e.to_string())? == 0 {
            return Ok(false);
        }
        if !buf.ends_with('\n') {
            return Err("truncated frame measurement".into());
        }
        Ok(true)
    };
    let (mut line, mut value) = (String::new(), String::new());
    let mut count = 0;
    while read(&mut input, &mut line)? {
        if number(&line, "frame:") != Some(count as f64) {
            return Err(format!("unexpected metadata frame at {count}"));
        }
        if !read(&mut input, &mut value)? {
            return Err("missing frame value".into());
        }
        accept(&line, value.trim_end_matches(['\r', '\n']))?;
        count += 1;
    }
    Ok(count)
}

fn load_frames(dir: &Path, log: &mut Log) -> Result<(), String> {
    let open = |name| {
        std::fs::File::open(dir.join(name))
            .map(std::io::BufReader::new)
            .map_err(|e| format!("{name}: {e}"))
    };
    let clocks = read_frames(open("clock.txt")?, |line, value| {
        if value != "synk.pts=1" {
            return Err("invalid clock record".into());
        }
        let pts = line
            .split_once(" pts:")
            .and_then(|(_, value)| value.split_whitespace().next())
            .ok_or("missing clock tick")?;
        log.times.push(match pts {
            "NOPTS" => None,
            _ => Some(pts.parse::<i64>().map_err(|_| "invalid clock tick")? as f64 / 1_000_000.0),
        });
        Ok(())
    })?;
    let deltas = read_frames(open("diff.txt")?, |line, value| {
        let time = number(line, "pts_time:")
            .filter(|v| v.is_finite())
            .ok_or("invalid difference time")?;
        let avg = value
            .strip_prefix("lavfi.signalstats.YAVG=")
            .and_then(|v| v.parse::<f64>().ok())
            .filter(|v| v.is_finite())
            .ok_or("invalid difference value")?;
        log.diffs.push([time, avg]);
        Ok(())
    })?;
    if clocks != deltas + 1 {
        return Err(format!(
            "incomplete video measurements: {clocks} timestamps, {deltas} differences"
        ));
    }
    Ok(())
}

impl Log {
    fn line(&mut self, l: &str) -> Result<(), String> {
        if l.contains("Duration: ") || l.contains("silence_start:") || l.contains("silence_end:") {
            self.audio.line(l);
        }
        if l.contains("Summary:") {
            self.summary.clear()
        }
        if l.contains("Summary:")
            || ((l.contains(" LUFS") || l.contains("Peak:"))
                && !self.summary.is_empty()
                && self.summary.len() < 4096)
        {
            self.summary.push_str(l);
            self.summary.push('\n')
        }
        if l.contains("[error]") && self.errors.len() < 1024 {
            self.errors.push_str(l)
        }
        Ok(())
    }
}
fn has_audio(file: &Path) -> Result<bool, String> {
    let mut cmd = std::process::Command::new(
        std::env::var_os("SYNK_FFPROBE_EXE").unwrap_or_else(|| "ffprobe".into()),
    );
    motion_color::hide_window(&mut cmd);
    let res = cmd
        .args([
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
        ])
        .arg(file)
        .output()
        .map_err(|e| e.to_string())?;
    if !res.status.success() {
        return Err(String::from_utf8_lossy(&res.stderr).into_owned());
    }
    Ok(!res.stdout.is_empty())
}
fn decode(
    sub: &str,
    file: &Path,
    ocr: Option<&Path>,
    audio_hint: Option<bool>,
) -> Result<Value, String> {
    let full = sub == "prepublish-single-pass";
    let audio = sub == "audio-gap"
        || (full
            && match audio_hint {
                Some(value) => value,
                None => has_audio(file)?,
            });
    let mut args: Vec<OsString> = [
        "-hide_banner",
        "-nostats",
        "-nostdin",
        "-loglevel",
        "level+info",
        "-protocol_whitelist",
        "file,pipe",
        "-filter_complex_threads",
        "1",
        "-threads",
        "2",
    ]
    .into_iter()
    .map(Into::into)
    .collect();
    // A graph reinitialisation reopens metadata files in truncate mode,
    // silently discarding all measurements before e.g. a resolution change.
    if full {
        args.extend(["-reinit_filter:v:0", "0"].map(OsString::from));
    }
    args.push("-i".into());
    args.push(file.into());
    let measurements = full
        .then(tempfile::tempdir)
        .transpose()
        .map_err(|e| e.to_string())?;
    let mut visual = Visual::default();
    if full {
        // Only the clock branch uses microsecond ticks. Rescaling before
        // tblend changes its timestamps at 24/30 fps.
        let graph = concat!(
            "[0:v:0]split=4[x][y][z][t];",
            "[x]fps=4,scale=72:128,format=gray[c];",
            "[y]fps=10,scale=54:96,format=gray[h];",
            "[t]settb=AVTB,metadata=delete,metadata=add:key=synk.pts:value=1,",
            "metadata=print:key=synk.pts:file=clock.txt,nullsink;",
            "[z]scale=270:-1,tblend=all_mode=difference,signalstats,",
            "metadata=print:key=lavfi.signalstats.YAVG:file=diff.txt[s]"
        );
        args.extend(["-filter_complex", graph, "-map", "[c]", "-map", "[h]"].map(OsString::from));
        if let Some(dir) = ocr {
            visual.gray = Some(
                std::fs::File::create_new(dir.join("frames.gray")).map_err(|e| e.to_string())?,
            );
            args.extend(
                [
                    "-map",
                    "0:v:0",
                    "-filter:v:2",
                    "fps=2,scale=540:960,format=gray",
                ]
                .map(OsString::from),
            )
        }
        args.extend(
            [
                "-c:v",
                "pgm",
                "-threads:v",
                "1",
                "-fps_mode",
                "passthrough",
                "-f",
                "image2pipe",
                "pipe:1",
                "-map",
                "[s]",
                "-f",
                "null",
                "-",
            ]
            .map(OsString::from),
        );
        if let Some(dir) = ocr {
            args.extend(["-map", "0:v:0", "-vf", "fps=2", "-q:v", "3"].map(OsString::from));
            args.push(dir.join("f%04d.jpg").into())
        }
    } else if !audio {
        let vf = if sub == "composition" {
            "fps=4,scale=72:128,format=gray"
        } else {
            "fps=10,scale=54:96,format=gray"
        };
        args.extend(
            [
                "-map",
                "0:v:0",
                "-vf",
                vf,
                "-c:v",
                "pgm",
                "-threads:v",
                "1",
                "-f",
                "image2pipe",
                "pipe:1",
            ]
            .map(OsString::from),
        )
    }
    if audio {
        // Keep silence detection in the same decoded floating-point PCM graph as EBU R128.
        let filter = if full {
            "aformat=sample_fmts=dbl,silencedetect=noise=-62dB:d=0.25,ebur128=peak=true:framelog=verbose"
        } else {
            "aformat=sample_fmts=dbl,silencedetect=noise=-62dB:d=0.25"
        };
        args.extend(["-map", "0:a:0", "-af", filter, "-f", "null", "-"].map(OsString::from))
    }
    let mut log = Log::default();
    let mut buf = Vec::new();
    let out = common::run_ffmpeg_in(
        &args,
        common::timeout(1800),
        None,
        measurements.as_ref().map(|d| d.path()),
        |p| visual.feed(&mut buf, p),
        |l| log.line(l),
    )
    .map_err(|e| e.message(sub))?;
    if out.code != 0 || !buf.is_empty() {
        return Err(format!(
            "ffmpeg {} {} {}",
            out.code, log.errors, out.stderr_tail
        ));
    }
    if let Some(dir) = &measurements {
        load_frames(dir.path(), &mut log)?;
    }
    if let Some(duration) = log.audio.duration {
        log.audio.end(duration);
    }
    visual.close();
    if visual.cuts.is_empty() {
        visual.cuts.push(0.)
    }
    let beats = media_fp::beats_from_differences(&visual.diff, &visual.cuts);
    Ok(
        json!({"engine":"rust","segments":visual.segments,"homage":{"컷":visual.cuts,"박자":beats},
        "audio":if audio{Some(log.audio)}else{None},"summary":log.summary,"errors":log.errors,
        "times":log.times,"diffs":log.diffs}),
    )
}
pub fn run(sub: &str, args: &[String]) -> Result<i32, String> {
    let (pos, opts, bad) = common::split_positional(args);
    if pos.len() != 1 || !bad.is_empty() {
        return Err(format!("{sub} <file> [--ocr-dir <dir>]"));
    }
    let file = common::abs_path(&pos[0])?;
    let result = match sub {
        "stream-sha256" => {
            let sha = if pos[0] == "-" {
                use sha2::{Digest, Sha256};
                let mut hash = Sha256::new();
                let mut buf = vec![0; 1 << 16];
                let mut input = std::io::stdin().lock();
                loop {
                    let n = input.read(&mut buf).map_err(|e| e.to_string())?;
                    if n == 0 {
                        break;
                    }
                    hash.update(&buf[..n])
                }
                format!("{:x}", hash.finalize())
            } else {
                motion_color::sha256_file(&file)?
            };
            json!({"engine":"rust","sha256":sha})
        }
        "plain-white" => white::query(&file)?,
        "prepublish-single-pass" => {
            let ocr = opts
                .iter()
                .find(|(k, _)| k == "ocr-dir")
                .map(|(_, v)| common::abs_path(v))
                .transpose()?;
            let audio = opts
                .iter()
                .find(|(k, _)| k == "audio")
                .map(|(_, v)| v == "1");
            std::thread::scope(|s| -> Result<Value, String> {
                let hash = s.spawn(|| motion_color::sha256_file(&file));
                let mut result = decode(sub, &file, ocr.as_deref(), audio)?;
                result["sha256"] = Value::String(hash.join().map_err(|_| "sha256 thread")??);
                Ok(result)
            })?
        }
        _ => decode(sub, &file, None, None)?,
    };
    println!("{result}");
    Ok(0)
}

#[cfg(test)]
mod frame_log_tests {
    use super::{load_frames, Log};

    fn parse(times: &str, diffs: &str) -> Result<Log, String> {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("clock.txt"), times).unwrap();
        std::fs::write(tmp.path().join("diff.txt"), diffs).unwrap();
        let mut log = Log::default();
        // FFmpeg 9 printed frame 8 inside the JPEG output header.
        log.line("[info] major_brand : n: 8 pts: 4096 pts_time:0.32 fmt:yuv420p s:160x240")
            .unwrap();
        log.line("[Parsed_showinfo_7 @ 0] [info] n: 9 pts: 4608 pts_time:0.36")
            .unwrap();
        log.line("[Parsed_metadata_11 @ 0] [info] frame:8 pts:4608 pts_time:0.36")
            .unwrap();
        log.line("[Parsed_metadata_11 @ 0] [info] lavfi.signalstats.YAVG=77")
            .unwrap();
        load_frames(tmp.path(), &mut log)?;
        Ok(log)
    }

    const CLOCK: &str = "frame:0    pts:0 pts_time:0\nsynk.pts=1\nframe:1 pts:10010033 pts_time:10.01\nsynk.pts=1\n";
    const DIFF: &str = "frame:0 pts:300301 pts_time:10.01\nlavfi.signalstats.YAVG=2.66\n";

    #[test]
    fn clock_preserves_microseconds_and_console_noise_cannot_inject_frames() {
        let log = parse(CLOCK, DIFF).unwrap();
        assert_eq!(log.times, [Some(0.), Some(10.010033)]);
        assert_eq!(log.diffs, [[10.01, 2.66]]);
    }

    #[test]
    fn missing_or_corrupt_measurements_fail_closed() {
        assert!(parse(CLOCK, "").is_err());
        assert!(parse(CLOCK, DIFF.trim_end_matches("66\n")).is_err());
        assert!(parse(CLOCK.trim_end(), DIFF).is_err());
        assert!(parse(CLOCK, &DIFF.replace('\n', "\r\n")).is_ok());
        assert!(parse("", "").is_err());
        assert!(parse(&CLOCK.replace("frame:1", "frame:0"), DIFF).is_err());
        assert!(parse(&CLOCK.replace("frame:1", "frame:2"), DIFF).is_err());
        assert!(parse(CLOCK, &DIFF.replace("2.66", "NaN")).is_err());
        assert!(parse(CLOCK, "frame:0 pts:1 pts_time:1\n").is_err());
        assert!(parse("frame:0 pts:0 pts_time:0\nsynk.pts=1\n", "").is_ok());
    }
}
