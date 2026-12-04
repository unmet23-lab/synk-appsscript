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
///
/// FFmpeg 9.0.2(Windows) 실측: `file:` 뒤의 경로는 글자 그대로 열린다. `#`를 URL 조각으로 자르지 않고,
/// `%20` · `%41`을 퍼센트 인코딩으로 풀지 않으며, 공백 · 한글 · `\\?\` verbatim 경로도 그대로다.
/// 그래서 URL 인코딩을 하지 않는다(하면 `%`가 `%25`로 바뀌어 다른 파일을 연다).
/// 접두사가 없으면 `concat:a.mp4` 같은 상대 경로가 프로토콜로 해석될 수 있어 언제나 붙인다.
/// 경로는 [`check_ffmpeg_path`]를 통과한 것이어야 한다(유니코드로 옮길 수 없으면 손실 변환되어 다른 파일을 열 수 있다).
pub fn file_url(p: &Path) -> String {
    format!("file:{}", absolute_of(p).to_string_lossy())
}

fn absolute_of(p: &Path) -> PathBuf {
    std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf())
}

/// FFmpeg에 넘길 로컬 경로가 글자 손실 없이 `file:` 인자로 옮겨지는지 확인한다.
/// Windows의 짝 없는 서로게이트처럼 UTF-8로 나타낼 수 없는 경로, NUL · 줄바꿈 같은 제어 문자가 든 경로는 거부한다.
pub fn check_ffmpeg_path(p: &Path) -> Result<(), String> {
    let abs = absolute_of(p);
    let Some(s) = abs.to_str() else {
        return Err(format!("유니코드로 정확히 옮길 수 없는 경로라 FFmpeg에 넘기지 않습니다: {}", abs.display()));
    };
    if s.chars().any(|c| c.is_control()) {
        return Err(format!("제어 문자가 든 경로라 FFmpeg에 넘기지 않습니다: {}", s.escape_debug()));
    }
    Ok(())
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

    /// 한글 · 공백 · `#` · `%` 폴더(공통 시험 자리).
    fn tricky_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("synk-radio-ffmpeg-{tag}-{}", std::process::id())).join("한글 경로 #1 %20");
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn file_url_keeps_korean_space_hash_percent_literally() {
        let d = tricky_dir("literal");
        let p = d.join("토론 #1 %20.wav");
        let u = file_url(&p);
        let abs = std::path::absolute(&p).unwrap();
        assert_eq!(u, format!("file:{}", abs.to_str().unwrap()));
        assert!(u.contains("한글 경로 #1 %20") && u.ends_with("토론 #1 %20.wav"), "{u}");
        assert!(!u.contains("%25") && !u.contains("%23") && !u.contains("%ED"), "URL 인코딩이 끼어듦: {u}");
        #[cfg(windows)]
        {
            let b = u.as_bytes();
            assert!(b[5].is_ascii_alphabetic() && b[6] == b':', "file: 뒤가 드라이브 절대 경로가 아님: {u}");
        }
        // 상대 경로도 절대 경로로 바꿔 넘긴다(접두사 없는 `concat:` 류 해석 여지 없음).
        assert!(file_url(Path::new("concat:a.mp4")).starts_with("file:") && file_url(Path::new("x.wav")).len() > "file:x.wav".len());
        assert!(check_ffmpeg_path(&p).is_ok());
        assert!(check_ffmpeg_path(&d.join("줄\n바꿈.wav")).is_err());
        #[cfg(windows)]
        {
            use std::os::windows::ffi::OsStringExt;
            // 짝 없는 서로게이트(0xD800): UTF-8로 옮기면 U+FFFD로 바뀌어 다른 파일을 열게 되므로 거부한다.
            let bad = d.join(std::ffi::OsString::from_wide(&[0x61, 0xD800, 0x2E, 0x77, 0x61, 0x76]));
            assert!(check_ffmpeg_path(&bad).unwrap_err().contains("유니코드"));
            assert!(crate::manifest::validate_output_path(&bad.to_string_lossy(), &d).is_ok(), "손실 변환된 글은 다른(유효한) 이름");
            assert!(crate::manifest::reject_remote_or_unc("a.wav", &bad).is_err(), "해석된 경로가 손실 변환되면 거부");
        }
    }

    fn ff_gen(args: &[&str], out: &Path) {
        let mut a = s(&["-y", "-hide_banner", "-nostdin", "-loglevel", "error"]);
        a.extend(s(&WHITELIST));
        a.extend(s(args));
        a.push(file_url(out));
        let o = Command::new(ffmpeg_bin()).args(&a).stdin(Stdio::null()).output().expect("ffmpeg 실행");
        assert!(o.status.success(), "ffmpeg 생성 실패 {}: {}", out.display(), String::from_utf8_lossy(&o.stderr));
    }

    /// 5×5 평균 색.
    fn avg(rgb: &[u8], w: usize, cx: usize, cy: usize) -> [f64; 3] {
        let mut s = [0f64; 3];
        for y in cy - 2..=cy + 2 {
            for x in cx - 2..=cx + 2 {
                for k in 0..3 {
                    s[k] += rgb[(y * w + x) * 3 + k] as f64;
                }
            }
        }
        s.map(|v| v / 25.0)
    }

    fn near(c: [f64; 3], want: [f64; 3], tol: f64) -> bool {
        c.iter().zip(want).all(|(a, b)| (a - b).abs() <= tol)
    }

    /// 실제 FFmpeg로 `한글 경로 #1 %20` 폴더의 WAV + MP4 + WebP(혼합 split_vs)를 렌더하고,
    /// 같은 `file:` 인자로 ffprobe 동기와 출력 픽셀(왼쪽 WebP 색 · 오른쪽 MP4 색)을 확인한다.
    #[test]
    fn real_ffmpeg_render_in_korean_space_hash_percent_path() {
        use crate::{manifest, pipe, render, text, wav};
        let d = tricky_dir("render");
        let (wav_p, mp4, webp, out) = (d.join("토론 #1 %20.wav"), d.join("시연 #1 %20.mp4"), d.join("차트 #1 %20.webp"), d.join("출력 #1 %20.mp4"));
        let _ = std::fs::remove_file(&out);
        ff_gen(&["-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=3", "-ac", "2", "-c:a", "pcm_s16le", "-f", "wav"], &wav_p);
        ff_gen(&["-f", "lavfi", "-i", "color=c=0x10C040:s=320x180:r=30:d=3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-an", "-f", "mp4"], &mp4);
        ff_gen(&["-f", "lavfi", "-i", "color=c=0xE01EC8:s=840x460", "-frames:v", "1", "-c:v", "libwebp", "-f", "webp"], &webp);
        for p in [&wav_p, &mp4, &webp] {
            assert!(p.is_file(), "file: 출력이 글자 그대로의 이름으로 생기지 않음: {}", p.display());
        }
        let m: manifest::Manifest = serde_json::from_value(serde_json::json!({
            "mode": "16x9", "audioWavPath": wav_p.to_str().unwrap(), "title": "경로 시험",
            "chapters": [{"cornerIndex": 1, "title": "한글 #1 %20", "audioStartSec": 0}],
            "speakerSegments": [{"startSec": 0, "endSec": 3, "speaker": "host_left"}],
            "cueSheet": [{"id": "vs-mixed", "startSec": 0.5, "durationSec": 2.0, "tier": 2, "layout": "split_vs", "sourceBadge": "출처: 시험",
                "assets": [{"path": webp.to_str().unwrap(), "kind": "image", "tier": 1},
                           {"path": mp4.to_str().unwrap(), "kind": "video", "tier": 2, "rightsVerified": true, "shortClipPolicy": "loop"}]}]
        }))
        .unwrap();
        let wav_path = manifest::validate_local_path(&m.audio_wav_path, &d).unwrap();
        let info = wav::read_wav_info(&wav_path).unwrap();
        let frames = wav::frame_count(info.total_samples);
        assert_eq!(frames, 90);
        let wave = wav::waveform_from_file(&wav_path, &info, frames).unwrap();
        let plan = manifest::plan(&m, &d, frames).unwrap();
        assert_eq!(plan.cues[0].tier, 2);
        assert_eq!(plan.tier2_exposure.len(), 1, "1순위 WebP가 2순위 누적에 묶임: {:?}", plan.tier2_exposure);
        let fonts = text::FontSet::load(&text::FontPaths::default(), &[]).unwrap();
        let mut r = render::Renderer::new(plan, fonts, wave).unwrap();
        let out = manifest::validate_output_path(out.to_str().unwrap(), &d).unwrap();
        let args = build_encode_args(r.w, r.h, &wav_path, &out, Encoder::X264, PipeFormat::Rgb24);
        assert!(every_input_whitelisted(&args));
        assert!(args.iter().any(|x| x == &format!("file:{}", std::path::absolute(&wav_path).unwrap().display())));
        let mut cmd = Command::new(ffmpeg_bin());
        cmd.args(&args);
        let fb = r.frame_bytes();
        pipe::run_pipe(cmd, fb, frames, |f, buf| r.render_frame(f, buf)).unwrap();
        r.finish().unwrap();
        assert!(out.is_file(), "출력 MP4가 글자 그대로의 이름으로 생기지 않음");
        let p = ffprobe(&out).unwrap();
        p.verdict(frames).unwrap();
        assert_eq!((p.width, p.height, p.fps.as_str()), (1920, 1080, "30/1"));
        assert!(p.drift_ms().abs() <= 34.0, "드리프트 {}", p.drift_ms());
        // 출력도 같은 file: 디코드 인자로 다시 읽어 픽셀을 본다(960×540, 박스 중심 = 원래 좌표의 절반).
        let (w, h) = (960usize, 540usize);
        let mut dec = crate::broll::VideoDecoder::open(&out, w, h, "000000").unwrap();
        use crate::broll::FrameSource;
        let mut buf = vec![0u8; w * h * 3];
        let (mut before, mut during) = (None, None);
        for f in 0..=45 {
            assert!(dec.read_frame(&mut buf).unwrap(), "출력 프레임 {f} 디코드 실패");
            if f == 5 {
                before = Some((avg(&buf, w, 260, 225), avg(&buf, w, 700, 225)));
            }
            if f == 45 {
                during = Some((avg(&buf, w, 260, 225), avg(&buf, w, 700, 225)));
            }
        }
        dec.finish().unwrap();
        let (bl, br) = before.unwrap();
        let (dl, dr) = during.unwrap();
        assert!(near(dl, [224.0, 30.0, 200.0], 40.0), "왼쪽 WebP 색이 아님: {dl:?}");
        assert!(near(dr, [16.0, 192.0, 64.0], 40.0), "오른쪽 MP4 색이 아님: {dr:?}");
        assert!(!near(bl, [224.0, 30.0, 200.0], 40.0) && !near(br, [16.0, 192.0, 64.0], 40.0), "큐 전 화면에 B-roll이 보임: {bl:?} {br:?}");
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
