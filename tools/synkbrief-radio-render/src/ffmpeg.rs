//! FFmpeg/ffprobe 명령 인자. 모든 입력에 -protocol_whitelist file,pipe 를 강제한다.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub const WHITELIST: [&str; 2] = ["-protocol_whitelist", "file,pipe"];

pub fn ffmpeg_bin() -> String {
    std::env::var("SYNK_FFMPEG").unwrap_or_else(|_| "ffmpeg".into())
}
pub fn ffprobe_bin() -> String {
    std::env::var("SYNK_FFPROBE").unwrap_or_else(|_| "ffprobe".into())
}

/// 로컬 파일을 file: 프로토콜로 명시해 다른 프로토콜 해석 여지를 없앤다.
pub fn file_url(p: &Path) -> String {
    let abs: PathBuf = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    format!("file:{}", abs.display())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Encoder {
    Nvenc,
    X264,
}

impl Encoder {
    pub fn name(&self) -> &'static str {
        match self {
            Encoder::Nvenc => "h264_nvenc",
            Encoder::X264 => "libx264",
        }
    }
}

fn s(v: &[&str]) -> Vec<String> {
    v.iter().map(|x| x.to_string()).collect()
}

pub fn encoder_args(enc: Encoder) -> Vec<String> {
    match enc {
        Encoder::Nvenc => s(&[
            "-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "22", "-b:v", "6M", "-maxrate", "10M",
            "-bufsize", "12M",
        ]),
        Encoder::X264 => s(&["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"]),
    }
}

/// 파이프로 보내는 원시 프레임 형식.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PipeFormat {
    /// 렌더러가 BT.709 yuv420p로 병렬 변환해 보냄(기본, 1080p 3.1MB/프레임).
    Yuv420p,
    /// RGB24 그대로 보내고 FFmpeg가 변환(1080p 6.2MB/프레임).
    Rgb24,
}

impl PipeFormat {
    pub fn parse(v: &str) -> Result<PipeFormat, String> {
        match v {
            "yuv420p" => Ok(PipeFormat::Yuv420p),
            "rgb24" => Ok(PipeFormat::Rgb24),
            o => Err(format!("--pipe-format 는 yuv420p|rgb24 (받음: {o})")),
        }
    }
    pub fn name(&self) -> &'static str {
        match self {
            PipeFormat::Yuv420p => "yuv420p",
            PipeFormat::Rgb24 => "rgb24",
        }
    }
}

/// rawvideo stdin + WAV → MP4.
pub fn build_encode_args(w: usize, h: usize, wav: &Path, out: &Path, enc: Encoder, pix: PipeFormat) -> Vec<String> {
    let mut a = s(&["-hide_banner", "-nostdin", "-y", "-loglevel", "error"]);
    a.extend(s(&WHITELIST));
    a.extend(s(&["-f", "rawvideo", "-pix_fmt", pix.name()]));
    if pix == PipeFormat::Yuv420p {
        a.extend(s(&["-color_range", "tv", "-colorspace", "bt709"]));
    }
    a.push("-s".into());
    a.push(format!("{w}x{h}"));
    a.extend(s(&["-framerate", "30", "-i", "pipe:0"]));
    a.extend(s(&WHITELIST));
    a.extend(s(&["-i"]));
    a.push(file_url(wav));
    a.extend(s(&["-map", "0:v:0", "-map", "1:a:0"]));
    if pix == PipeFormat::Rgb24 {
        a.extend(s(&["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"]));
    }
    a.extend(encoder_args(enc));
    a.extend(s(&[
        "-g", "60", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a",
        "192k", "-ar", "48000", "-movflags", "+faststart", "-f", "mp4",
    ]));
    a.push(file_url(out));
    a
}

/// B-roll 동영상 → 박스 크기(contain + 여백) rgb24 30fps 스트림.
pub fn build_decode_args(src: &Path, w: usize, h: usize, pad_hex: &str) -> Vec<String> {
    // -xerror · -err_detect explode: 디코딩 오류를 0 종료로 얼버무리지 않고 즉시 0이 아닌 코드로 끝낸다.
    let mut a = s(&["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror"]);
    a.extend(s(&WHITELIST));
    a.extend(s(&["-err_detect", "explode"]));
    a.push("-i".into());
    a.push(file_url(src));
    a.extend(s(&["-an", "-sn", "-dn", "-vf"]));
    a.push(format!(
        "fps=30,scale={w}:{h}:force_original_aspect_ratio=decrease:flags=bilinear,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0x{pad_hex}"
    ));
    a.extend(s(&["-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]));
    a
}

pub fn build_probe_args(out: &Path) -> Vec<String> {
    let mut a = s(&["-v", "error"]);
    a.extend(s(&WHITELIST));
    a.extend(s(&["-show_entries", "stream=codec_type,duration,nb_frames,width,height,r_frame_rate", "-of", "json"]));
    a.push(file_url(out));
    a
}

/// 모든 `-i` 바로 앞에 화이트리스트가 붙어 있는지 확인(시험 · 자체 점검용).
pub fn every_input_whitelisted(args: &[String]) -> bool {
    let mut ok = args.iter().any(|x| x == "-i");
    for (i, x) in args.iter().enumerate() {
        if x == "-i" {
            let wl = args[..i].windows(2).rev().take_while(|w| w[0] != "-i" && w[1] != "-i").any(|w| {
                w[0] == "-protocol_whitelist" && w[1] == "file,pipe"
            });
            ok &= wl;
        }
    }
    ok
}

pub fn detect_encoder(req: &str) -> Result<Encoder, String> {
    match req {
        "x264" | "libx264" => Ok(Encoder::X264),
        "nvenc" | "h264_nvenc" => Ok(Encoder::Nvenc),
        "auto" => {
            let mut a = s(&["-hide_banner", "-nostdin", "-loglevel", "error"]);
            a.extend(s(&WHITELIST));
            a.extend(s(&["-f", "lavfi", "-i", "color=c=black:s=256x256:r=30:d=0.2", "-c:v", "h264_nvenc", "-f", "null", "-"]));
            let ok = Command::new(ffmpeg_bin())
                .args(&a)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            Ok(if ok { Encoder::Nvenc } else { Encoder::X264 })
        }
        other => Err(format!("--encoder 는 auto|nvenc|x264 중 하나여야 합니다(받음: {other})")),
    }
}

#[derive(Debug, Clone, Default)]
pub struct Probe {
    pub video_sec: f64,
    pub audio_sec: f64,
    pub width: u64,
    pub height: u64,
    pub fps: String,
    pub nb_frames: u64,
    /// 영상 · 음성 스트림이 실제로 있었는지(없으면 길이 0을 정상값으로 오인하지 않도록).
    pub has_video: bool,
    pub has_audio: bool,
}

impl Probe {
    pub fn drift_ms(&self) -> f64 {
        (self.video_sec - self.audio_sec) * 1000.0
    }

    /// 스트림 존재 · 길이 · 드리프트(±34ms) · 프레임 수를 함께 판정한다.
    pub fn verdict(&self, frames: u64) -> Result<(), String> {
        if !self.has_video || !self.has_audio || self.video_sec <= 0.0 || self.audio_sec <= 0.0 {
            return Err(format!(
                "출력 스트림 누락 또는 길이 0(영상 {} {:.3}s · 음성 {} {:.3}s)",
                if self.has_video { "있음" } else { "없음" },
                self.video_sec,
                if self.has_audio { "있음" } else { "없음" },
                self.audio_sec
            ));
        }
        let drift = self.drift_ms();
        if drift.abs() > 34.0 || self.nb_frames != frames {
            return Err(format!("AV 드리프트 {drift:.2}ms(허용 ±34ms) 또는 프레임 수 불일치({}/{frames})", self.nb_frames));
        }
        Ok(())
    }
}

/// ffprobe `-of json` 출력 해석.
pub fn parse_probe(v: &serde_json::Value) -> Probe {
    let mut p = Probe::default();
    let num = |x: &serde_json::Value| -> f64 { x.as_str().and_then(|s| s.parse().ok()).or_else(|| x.as_f64()).unwrap_or(0.0) };
    for st in v["streams"].as_array().cloned().unwrap_or_default() {
        match st["codec_type"].as_str() {
            Some("video") if !p.has_video => {
                p.has_video = true;
                p.video_sec = num(&st["duration"]);
                p.width = st["width"].as_u64().unwrap_or(0);
                p.height = st["height"].as_u64().unwrap_or(0);
                p.fps = st["r_frame_rate"].as_str().unwrap_or("").to_string();
                p.nb_frames = num(&st["nb_frames"]) as u64;
            }
            Some("audio") if !p.has_audio => {
                p.has_audio = true;
                p.audio_sec = num(&st["duration"]);
            }
            _ => {}
        }
    }
    p
}

pub fn ffprobe(out: &Path) -> Result<Probe, String> {
    let o = Command::new(ffprobe_bin())
        .args(build_probe_args(out))
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("ffprobe 실행 실패: {e}"))?;
    if !o.status.success() {
        return Err(format!("ffprobe 실패: {}", String::from_utf8_lossy(&o.stderr)));
    }
    let v: serde_json::Value = serde_json::from_slice(&o.stdout).map_err(|e| e.to_string())?;
    Ok(parse_probe(&v))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_ffmpeg_invocation_has_protocol_whitelist() {
        for pix in [PipeFormat::Yuv420p, PipeFormat::Rgb24] {
            let e = build_encode_args(1080, 1920, Path::new("a.wav"), Path::new("o.mp4"), Encoder::X264, pix);
            assert!(every_input_whitelisted(&e), "{e:?}");
        }
        let enc = build_encode_args(1920, 1080, Path::new("a.wav"), Path::new("o.mp4"), Encoder::Nvenc, PipeFormat::Yuv420p);
        assert!(every_input_whitelisted(&enc), "{enc:?}");
        assert_eq!(enc.iter().filter(|x| *x == "-protocol_whitelist").count(), 2);
        assert!(enc.iter().any(|x| x.starts_with("file:") && x.ends_with("a.wav")));
        assert!(enc.last().unwrap().starts_with("file:"));
        let dec = build_decode_args(Path::new("clip.mp4"), 640, 360, "161B22");
        assert!(every_input_whitelisted(&dec), "{dec:?}");
        assert!(dec.contains(&"-an".to_string()));
        assert!(dec.contains(&"-xerror".to_string()) && dec.windows(2).any(|w| w[0] == "-err_detect" && w[1] == "explode"));
        assert!(enc.windows(2).any(|w| w[0] == "-f" && w[1] == "mp4"));
        let probe = build_probe_args(Path::new("o.mp4"));
        let i = probe.iter().position(|x| x == "-protocol_whitelist").unwrap();
        assert_eq!(probe[i + 1], "file,pipe");
        // 화이트리스트 없는 인자는 걸러낸다
        let bad: Vec<String> = ["-i", "x.mp4"].iter().map(|s| s.to_string()).collect();
        assert!(!every_input_whitelisted(&bad));
    }

    #[test]
    fn probe_missing_stream_fails_even_with_small_drift() {
        let v_only = serde_json::json!({ "streams": [
            { "codec_type": "video", "duration": "0.033333", "nb_frames": "1", "width": 1920, "height": 1080, "r_frame_rate": "30/1" }] });
        let p = parse_probe(&v_only);
        assert!(p.has_video && !p.has_audio);
        assert!(p.drift_ms().abs() < 34.0); // 예전 판정이라면 통과했을 값
        assert!(p.verdict(1).unwrap_err().contains("누락"));
        let a_only = serde_json::json!({ "streams": [{ "codec_type": "audio", "duration": "0.033" }] });
        assert!(parse_probe(&a_only).verdict(0).is_err());
        let both = serde_json::json!({ "streams": [
            { "codec_type": "video", "duration": "2.000000", "nb_frames": "60", "width": 1920, "height": 1080, "r_frame_rate": "30/1" },
            { "codec_type": "audio", "duration": "2.010000" }] });
        let p = parse_probe(&both);
        assert!(p.verdict(60).is_ok());
        assert!(p.verdict(61).is_err());
        let zero = serde_json::json!({ "streams": [
            { "codec_type": "video", "duration": "0", "nb_frames": "0" }, { "codec_type": "audio", "duration": "0" }] });
        assert!(parse_probe(&zero).verdict(0).is_err());
    }
}
