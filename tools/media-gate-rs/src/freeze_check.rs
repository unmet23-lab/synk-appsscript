//! 정지구간(tools/정지구간.js `frameDiffs()`) Rust + SIMD 판.
//!
//! 사용:
//!   synk-media-gate freeze-check [--] <영상.mp4>
//!
//! 기존 경로는 `scale=270:-1,tblend=all_mode=difference,signalstats`로 이웃 장 밝기 차이 평균(YAVG)을 낸다.
//! 여기서는 같은 270폭 Y 평면을 rawvideo로 받아 `sad_u8`(AVX2 `vpsadbw`)로 Σ|cur − prev| / (W·H)를 잰다.
//!  - stderr 스레드: `showinfo`의 첫 `s:WxH`를 채널로 넘기고 모든 `pts_time:`을 모은다
//!  - stdout 스레드: 크기를 받기 전 바이트는 잠깐 쌓아 두고, 받으면 두 버퍼로 흘려 잰다(파이프를 늘 비운다)
//!  - FFmpeg 종료 0 · 장 수 = pts 수 · 매핑된 입력이 실측 확인한 7개 형식일 때만 성공(아니면 매핑 직후 멈추고 0이 아닌 종료 → JS가 tblend로)
//!
//! 출력: `{"frames": [[pts_1, yavg_0], [pts_2, yavg_1], …], "stream": <디코딩한 입력 스트림 번호>}` — frames는 tblend가 내는 장(두 번째 장부터, 그 장의 시각)과 1:1이다.
//! YAVG는 signalstats가 메타데이터 글로 쓰는 `%g`(유효 숫자 6자리) 값으로 맞춘다.
//!
//! 실측(2026-12-09, FFmpeg 9.0.2): yuvj420p 실영상 899장 · yuv420p · yuv422p · yuv444p · rgb24 · VFR(60→20fps) 모두 tblend와 시각 · 값 완전 일치.
//! yuv420p10le는 tblend가 10비트 눈금으로 재어 값이 달라 받지 않는다. VFR은 `-fps_mode passthrough`가 없으면 rawvideo 쪽에 장이 덧붙는다.

use crate::common::{self, FfError};
use crate::simd;
use serde::Serialize;
use std::ffi::OsString;
use std::sync::mpsc;

const TIMEOUT_SEC: u64 = 180;
const MAX_FRAMES: usize = 500_000;
const MAX_PIXELS: usize = 16_000_000;
/// 크기를 알기 전에 쌓아 둘 수 있는 stdout 바이트.
const MAX_PENDING: usize = 64 * 1024 * 1024;
/// `yuvj*` 전범위 입력을 제한 범위로 누르지 않도록 같은 계열 형식을 그대로 둔다(FFmpeg 6.1에서 tblend 경로와 같은 밝기 범위).
/// rgb24처럼 목록에 없는 입력은 첫 형식 yuv420p로 바뀐다.
const FILTER: &str = "scale=270:-1,format=yuv420p|yuvj420p|yuv422p|yuvj422p|yuv444p|yuvj444p,extractplanes=y,showinfo";

/// C printf `%g`(유효 숫자 6자리)로 적은 글을 다시 읽은 값 — signalstats YAVG 메타데이터와 같다.
pub fn c_g6(v: f64) -> f64 {
    if v == 0.0 || !v.is_finite() {
        return v;
    }
    format!("{v:.5e}").parse::<f64>().unwrap_or(v)
}

/// JS `/pts_time:([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/`와 같은 앞부분만 읽는다.
pub fn parse_pts_time(line: &str) -> Option<f64> {
    let at = line.find("pts_time:")? + "pts_time:".len();
    let b = &line.as_bytes()[at..];
    let mut i = 0usize;
    if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
        i += 1;
    }
    let d0 = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == d0 {
        return None;
    }
    if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
        i += 1;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        let mut j = i + 1;
        if j < b.len() && (b[j] == b'+' || b[j] == b'-') {
            j += 1;
        }
        let e0 = j;
        while j < b.len() && b[j].is_ascii_digit() {
            j += 1;
        }
        if j > e0 {
            i = j;
        }
    }
    let v: f64 = line[at..at + i].parse().ok()?;
    v.is_finite().then_some(v)
}

/// showinfo의 ` n:<장 번호>` 칸.
pub fn parse_frame_n(line: &str) -> Option<usize> {
    let at = line.find(" n:")? + " n:".len();
    let rest = line[at..].trim_start_matches(' ');
    let len = rest.bytes().take_while(u8::is_ascii_digit).count();
    if len == 0 {
        return None;
    }
    rest[..len].parse().ok()
}

/// showinfo의 ` s:WxH` 칸.
pub fn parse_size(line: &str) -> Option<(usize, usize)> {
    let mut from = 0usize;
    while let Some(k) = line[from..].find(" s:") {
        let start = from + k + 3;
        let rest = &line[start..];
        let w_len = rest.bytes().take_while(u8::is_ascii_digit).count();
        if w_len > 0 && rest.as_bytes().get(w_len) == Some(&b'x') {
            let after = &rest[w_len + 1..];
            let h_len = after.bytes().take_while(u8::is_ascii_digit).count();
            let end_ok = matches!(after.as_bytes().get(h_len), None | Some(b' ') | Some(b'\t'));
            if h_len > 0 && end_ok {
                let w = rest[..w_len].parse().ok()?;
                let h = after[..h_len].parse().ok()?;
                return Some((w, h));
            }
        }
        from = start;
    }
    None
}

/// 입력 정보의 `Stream #0:0…: Video: <코덱 …>, <pix_fmt>(…), WxH …`에서 pix_fmt를 꺼낸다.
pub fn parse_pix_fmt(line: &str) -> Option<String> {
    let at = line.find(": Video: ")? + ": Video: ".len();
    let s = &line[at..];
    let mut depth = 0i32;
    let mut parts = Vec::new();
    let mut start = 0usize;
    let b = s.as_bytes();
    for (i, &c) in b.iter().enumerate() {
        match c {
            b'(' | b'[' => depth += 1,
            b')' | b']' => depth -= 1,
            b',' if depth == 0 => {
                parts.push(&s[start..i]);
                start = i + 1;
            }
            _ => {}
        }
    }
    parts.push(&s[start..]);
    let second = parts.get(1)?.trim();
    let name: String = second.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
    (!name.is_empty()).then_some(name)
}

/// tblend 경로와 Y 값이 같다고 실측한 7개 형식만 받는다(그 밖의 형식은 모두 tblend로).
pub fn pix_fmt_ok(f: &str) -> bool {
    matches!(f, "yuv420p" | "yuvj420p" | "yuv422p" | "yuvj422p" | "yuv444p" | "yuvj444p" | "rgb24")
}

/// `Stream #0:1[0x2](und): …` · `Stream #0:1 -> #0:0 (…)`의 `0:1`.
fn parse_stream_id(s: &str) -> Option<&str> {
    let at = s.find("Stream #")? + "Stream #".len();
    let rest = &s[at..];
    let len = rest.bytes().take_while(|c| c.is_ascii_digit() || *c == b':').count();
    let id = rest[..len].trim_end_matches(':');
    (!id.is_empty()).then_some(id)
}

#[derive(Default)]
struct ErrState {
    before_mapping: bool,
    /// 입력 비디오 스트림마다 (`0:<n>`, pix_fmt).
    pix_fmts: Vec<(String, String)>,
    /// 출력 #0:0으로 매핑된 입력 스트림의 pix_fmt(확인을 마친 값).
    mapped_fmt: Option<String>,
    /// 출력 #0:0으로 매핑된 입력 스트림 번호(`#0:<n> -> #0:0`의 n).
    mapped_stream: Option<usize>,
    pts: Vec<f64>,
    dims: Option<(usize, usize)>,
}

impl ErrState {
    fn new() -> Self {
        ErrState { before_mapping: true, ..Default::default() }
    }

    /// 새로 안 크기를 돌려준다.
    fn line(&mut self, line: &str) -> Result<Option<(usize, usize)>, String> {
        if self.before_mapping {
            if line.contains("Stream mapping:") {
                self.before_mapping = false;
            } else if line.trim_start().starts_with("Stream #") && line.contains(": Video: ") {
                let id = parse_stream_id(line).unwrap_or_default().to_string();
                self.pix_fmts.push((id, parse_pix_fmt(line).unwrap_or_default()));
            }
            return Ok(None);
        }
        // 매핑 직후 실제로 디코딩할 입력 스트림의 형식만 본다(표지 그림 같은 다른 스트림은 보지 않는다).
        // 확인 안 된 형식이면 끝까지 풀기 전에 여기서 멈춘다.
        if self.mapped_fmt.is_none() && line.trim_start().starts_with("Stream #") && line.contains(" -> #0:0") {
            let src = parse_stream_id(line).ok_or_else(|| "매핑된 입력 스트림을 읽지 못했다".to_string())?;
            let fmt = self
                .pix_fmts
                .iter()
                .find(|(id, _)| id == src)
                .map(|(_, f)| f.clone())
                .ok_or_else(|| format!("매핑된 입력 스트림 #{src}의 형식을 읽지 못했다"))?;
            if !pix_fmt_ok(&fmt) {
                return Err(format!("입력 화소 형식 {fmt}은 tblend 값과 같다고 확인하지 않았다"));
            }
            let idx = src
                .strip_prefix("0:")
                .and_then(|n| n.parse::<usize>().ok())
                .ok_or_else(|| format!("매핑된 입력 스트림 번호 #{src}를 읽지 못했다"))?;
            self.mapped_fmt = Some(fmt);
            self.mapped_stream = Some(idx);
            return Ok(None);
        }
        if line.contains("Parsed_showinfo_") && line.contains(" n:") && line.contains("pts_time:") {
            let n = parse_frame_n(line).ok_or_else(|| "showinfo 장 번호를 읽지 못했다".to_string())?;
            // 중간 해상도 변경 등으로 필터가 다시 초기화되면 n이 0으로 돌아간다 — tblend로 넘긴다.
            if n != self.pts.len() {
                return Err("showinfo 장 번호가 연속되지 않는다".into());
            }
            let t = parse_pts_time(line).ok_or_else(|| "pts_time을 읽지 못했다".to_string())?;
            if self.pts.len() >= MAX_FRAMES {
                return Err(format!("장이 {MAX_FRAMES}개를 넘는다"));
            }
            self.pts.push(t);
        }
        if self.pts.is_empty() {
            return Ok(None);
        }
        if let Some((w, h)) = parse_size(line) {
            match self.dims {
                None => {
                    if w == 0 || h == 0 || w.checked_mul(h).is_none_or(|p| p > MAX_PIXELS) {
                        return Err(format!("장 크기가 범위를 벗어났다({w}x{h})"));
                    }
                    self.dims = Some((w, h));
                    return Ok(Some((w, h)));
                }
                Some(d) if d != (w, h) => return Err(format!("장 크기가 바뀌었다({}x{} → {w}x{h})", d.0, d.1)),
                Some(_) => {}
            }
        }
        Ok(None)
    }
}

struct OutState {
    rx: mpsc::Receiver<(usize, usize)>,
    dims: Option<(usize, usize)>,
    pending: Vec<u8>,
    prev: Vec<u8>,
    cur: Vec<u8>,
    fill: usize,
    frames: usize,
    diffs: Vec<f64>,
}

impl OutState {
    fn new(rx: mpsc::Receiver<(usize, usize)>) -> Self {
        OutState { rx, dims: None, pending: Vec::new(), prev: Vec::new(), cur: Vec::new(), fill: 0, frames: 0, diffs: Vec::new() }
    }

    fn feed(&mut self, chunk: &[u8]) -> Result<(), String> {
        if self.dims.is_none() {
            if let Ok(d) = self.rx.try_recv() {
                self.set_dims(d)?;
            }
        }
        if self.dims.is_none() {
            if self.pending.len() + chunk.len() > MAX_PENDING {
                return Err("장 크기를 알기 전에 받은 바이트가 너무 많다".into());
            }
            self.pending.extend_from_slice(chunk);
            return Ok(());
        }
        self.consume(chunk)
    }

    fn set_dims(&mut self, d: (usize, usize)) -> Result<(), String> {
        let size = d.0 * d.1;
        self.dims = Some(d);
        self.prev = vec![0u8; size];
        self.cur = vec![0u8; size];
        let pending = std::mem::take(&mut self.pending);
        self.consume(&pending)
    }

    fn consume(&mut self, mut chunk: &[u8]) -> Result<(), String> {
        let (w, h) = self.dims.expect("크기를 안 뒤에만 부른다");
        let size = w * h;
        while !chunk.is_empty() {
            let take = (size - self.fill).min(chunk.len());
            self.cur[self.fill..self.fill + take].copy_from_slice(&chunk[..take]);
            self.fill += take;
            chunk = &chunk[take..];
            if self.fill == size {
                if self.frames > 0 {
                    let sad = simd::sad_u8(&self.prev, &self.cur);
                    self.diffs.push(c_g6(sad as f64 / size as f64));
                }
                std::mem::swap(&mut self.prev, &mut self.cur);
                self.fill = 0;
                self.frames += 1;
                if self.frames > MAX_FRAMES {
                    return Err(format!("장이 {MAX_FRAMES}개를 넘는다"));
                }
            }
        }
        Ok(())
    }
}

#[derive(Serialize)]
struct Output {
    frames: Vec<[f64; 2]>,
    /// FFmpeg가 실제로 디코딩한 입력 비디오 스트림 번호 — 호출부가 ffprobe 스트림과 대 본다.
    stream: usize,
}

/// 영상 하나의 [시각, 앞 장과의 밝기 차이 평균] 목록과 실제로 디코딩한 입력 스트림 번호.
pub fn frame_diffs(file: &str) -> Result<(Vec<[f64; 2]>, usize), String> {
    let abs = common::abs_path(file)?;
    if !abs.is_file() {
        return Err("영상 파일이 없다".into());
    }
    let args: Vec<OsString> = vec![
        "-nostdin".into(),
        "-hide_banner".into(),
        "-nostats".into(),
        "-i".into(),
        abs.into_os_string(),
        "-an".into(),
        "-vf".into(),
        FILTER.into(),
        "-fps_mode".into(),
        "passthrough".into(),
        "-f".into(),
        "rawvideo".into(),
        "-".into(),
    ];
    let (tx, rx) = mpsc::channel::<(usize, usize)>();
    let mut err_state = ErrState::new();
    let mut out_state = OutState::new(rx);
    let res = {
        let es = &mut err_state;
        let os = &mut out_state;
        common::run_ffmpeg(
            &args,
            common::timeout(TIMEOUT_SEC),
            move |chunk| os.feed(chunk),
            move |line| {
                if let Some(d) = es.line(line)? {
                    let _ = tx.send(d);
                }
                Ok(())
            },
        )
    };
    let outcome = res.map_err(|e| match e {
        FfError::NotFound => FfError::NotFound.message(""),
        other => other.message("정지구간"),
    })?;
    if outcome.code != 0 {
        return Err(format!("ffmpeg 실패(종료 {}) — {}", outcome.code, outcome.stderr_tail));
    }
    match err_state.mapped_fmt.as_deref() {
        Some(f) if pix_fmt_ok(f) => {}
        _ => return Err("디코딩한 입력 영상 형식을 읽지 못했다".into()),
    }
    let stream = err_state.mapped_stream.ok_or_else(|| "디코딩한 입력 스트림 번호를 읽지 못했다".to_string())?;
    if out_state.dims.is_none() {
        match err_state.dims {
            Some(d) => out_state.set_dims(d)?,
            None if out_state.pending.is_empty() && err_state.pts.is_empty() => {}
            None => return Err("장 크기를 읽지 못했다".into()),
        }
    } else if out_state.dims != err_state.dims {
        return Err("장 크기가 맞지 않는다".into());
    }
    if out_state.fill != 0 {
        return Err("마지막 장이 덜 왔다".into());
    }
    if out_state.frames != err_state.pts.len() {
        return Err(format!("장 수({})와 시각 수({})가 다르다", out_state.frames, err_state.pts.len()));
    }
    if out_state.diffs.is_empty() {
        return Err("비교할 장이 부족하다".into());
    }
    let pts = &err_state.pts;
    Ok((out_state.diffs.iter().enumerate().map(|(i, &v)| [pts[i + 1], v]).collect(), stream))
}

pub fn run(args: &[String]) -> Result<i32, String> {
    let (pos, opts, bad) = common::split_positional(args);
    if pos.len() != 1 || !opts.is_empty() || !bad.is_empty() {
        return Err("사용: synk-media-gate freeze-check [--] <영상.mp4>".into());
    }
    let (frames, stream) = frame_diffs(&pos[0])?;
    let json = serde_json::to_string(&Output { frames, stream }).map_err(|e| format!("JSON 쓰기 실패: {e}"))?;
    println!("{json}");
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn c_g6_matches_printf_percent_g() {
        assert_eq!(c_g6(11.111296296), 11.1113);
        assert_eq!(c_g6(2.7788907133734), 2.77889);
        assert_eq!(c_g6(0.000012345678), 1.23457e-05);
        assert_eq!(c_g6(123456789.0), 1.23457e8);
        assert_eq!(c_g6(0.0), 0.0);
        assert_eq!(c_g6(18.0), 18.0);
    }

    #[test]
    fn pts_time_parse_follows_js_regex() {
        let l = "[Parsed_showinfo_3 @ 000002595fd32c40] n:   1 pts:   3000 pts_time:0.0333333 duration:   3000 duration_time:0.0333333 fmt:gray";
        assert_eq!(parse_pts_time(l), Some(0.0333333));
        assert_eq!(parse_pts_time("n:   0 pts:      0 pts_time:0       duration:"), Some(0.0));
        assert_eq!(parse_pts_time("pts_time:-1.5e-05 x"), Some(-1.5e-05));
        assert_eq!(parse_pts_time("pts_time:12.5abc"), Some(12.5));
        assert_eq!(parse_pts_time("pts_time:12. x"), Some(12.0));
        assert_eq!(parse_pts_time("pts_time:NOPTS"), None);
        assert_eq!(parse_pts_time("no time here"), None);
    }

    #[test]
    fn size_and_pix_fmt_parse() {
        let l = "[Parsed_showinfo_3 @ 0] n:   0 pts:      0 pts_time:0       duration:   3000 duration_time:0.0333333 fmt:gray cl:unspecified sar:1/1 s:270x480 i:P iskey:1";
        assert_eq!(parse_size(l), Some((270, 480)));
        assert_eq!(parse_size(" fmt:gray s:270x203"), Some((270, 203)));
        assert_eq!(parse_size("Duration: 00:00:30.02, start: 0.000000, bitrate: 2606 kb/s"), None);
        let v = "  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuvj420p(pc, bt470bg/unknown/unknown, progressive), 1080x1920 [SAR 1:1 DAR 9:16], 2339 kb/s";
        assert_eq!(parse_pix_fmt(v).as_deref(), Some("yuvj420p"));
        let t = "  Stream #0:0: Video: hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(tv, bt2020nc/bt2020/smpte2084), 3840x2160";
        assert_eq!(parse_pix_fmt(t).as_deref(), Some("yuv420p10le"));
        assert_eq!(parse_pix_fmt("  Stream #0:0: Video: qtrle (rle  / 0x20656C72), rgb24(progressive), 320x240").as_deref(), Some("rgb24"));
        for ok in ["yuv420p", "yuvj420p", "yuv422p", "yuvj422p", "yuv444p", "yuvj444p", "rgb24"] {
            assert!(pix_fmt_ok(ok), "{ok}");
        }
        for no in ["yuv420p10le", "p010le", "gray", "rgba", "gbrpf32le", "rgb565le", "yuv410p", "yuva420p", "yuv411p", "yuv440p", ""] {
            assert!(!pix_fmt_ok(no), "{no}");
        }
    }

    #[test]
    fn err_state_collects_pts_and_first_size_only_after_mapping() {
        let mut s = ErrState::new();
        assert_eq!(s.line("  Stream #0:0[0x1](und): Video: h264 (High), yuv420p(progressive), 320x240").unwrap(), None);
        assert_eq!(s.line("Stream mapping:").unwrap(), None);
        assert_eq!(s.line("  Stream #0:0 -> #0:0 (h264 (native) -> rawvideo (native))").unwrap(), None);
        assert_eq!(s.pix_fmts, vec![("0:0".to_string(), "yuv420p".to_string())]);
        assert_eq!(s.mapped_fmt.as_deref(), Some("yuv420p"));
        assert_eq!(s.mapped_stream, Some(0));
        let f0 = "[Parsed_showinfo_3 @ 0] n:   0 pts:      0 pts_time:0       duration: 1 fmt:gray sar:1/1 s:4x2 i:P";
        assert_eq!(s.line(f0).unwrap(), Some((4, 2)));
        // 다른 스레드 글이 끼어 줄이 갈라져도 앞 조각의 pts_time은 센다
        assert_eq!(s.line("[Parsed_showinfo_3 @ 0] n:   1 pts:   1 pts_time:0.5 duration:").unwrap(), None);
        assert_eq!(s.line(" fmt:gray sar:1/1 s:4x2 i:P").unwrap(), None);
        assert_eq!(s.pts, vec![0.0, 0.5]);
        assert!(s.line("[Parsed_showinfo_3 @ 0] n:   2 pts: 2 pts_time:1 fmt:gray s:6x2 i:P").is_err(), "크기가 바뀌면 실패");
        let mut big = ErrState::new();
        big.line("Stream mapping:").unwrap();
        assert!(big.line("[Parsed_showinfo_3 @ 0] n:   0 pts: 0 pts_time:0 s:5000x5000 i:P").is_err());
    }

    #[test]
    fn mapping_checks_only_the_decoded_stream_and_stops_early() {
        // 표지(rgba png)가 있어도 매핑된 #0:1이 yuv420p면 받는다.
        let mut s = ErrState::new();
        s.line("  Stream #0:0[0x1](und): Video: png, rgba(pc), 600x600 (attached pic)").unwrap();
        s.line("  Stream #0:1[0x2](und): Video: h264 (High), yuv420p(progressive), 320x240").unwrap();
        s.line("Stream mapping:").unwrap();
        s.line("  Stream #0:1 -> #0:0 (h264 (native) -> rawvideo (native))").unwrap();
        assert_eq!(s.mapped_fmt.as_deref(), Some("yuv420p"));
        assert_eq!(s.mapped_stream, Some(1), "실제로 디코딩한 입력 스트림 번호");
        // 매핑된 스트림이 확인 안 된 형식이면 매핑 줄에서 곧바로 실패한다.
        let mut b = ErrState::new();
        b.line("  Stream #0:0: Video: h264 (High), yuv410p(progressive), 320x240").unwrap();
        b.line("Stream mapping:").unwrap();
        let e = b.line("  Stream #0:0 -> #0:0 (h264 (native) -> rawvideo (native))").unwrap_err();
        assert!(e.contains("yuv410p"), "{e}");
        // 매핑된 스트림 정보가 없으면 실패.
        let mut m = ErrState::new();
        m.line("  Stream #0:0: Video: h264, yuv420p, 320x240").unwrap();
        m.line("Stream mapping:").unwrap();
        assert!(m.line("  Stream #0:3 -> #0:0 (h264 (native) -> rawvideo (native))").is_err());
    }

    #[test]
    fn frame_n_restart_or_skip_is_rejected() {
        assert_eq!(parse_frame_n("[Parsed_showinfo_3 @ 0] n:  12 pts: 1 pts_time:0.5"), Some(12));
        assert_eq!(parse_frame_n("pts_time:0.5"), None);
        let f = |n: usize, t: &str| format!("[Parsed_showinfo_3 @ 0] n:{n:>4} pts: 1 pts_time:{t} fmt:gray s:4x2 i:P");
        let mut s = ErrState::new();
        s.line("Stream mapping:").unwrap();
        s.line(&f(0, "0")).unwrap();
        s.line(&f(1, "0.5")).unwrap();
        let e = s.line(&f(0, "1")).unwrap_err();
        assert!(e.contains("연속되지 않는다"), "{e}");
        let mut k = ErrState::new();
        k.line("Stream mapping:").unwrap();
        k.line(&f(0, "0")).unwrap();
        assert!(k.line(&f(2, "1")).is_err(), "건너뛰면 실패");
    }

    #[test]
    fn out_state_buffers_until_size_then_streams_two_buffers() {
        let (tx, rx) = mpsc::channel();
        let mut o = OutState::new(rx);
        let f0 = [10u8, 10, 10, 10];
        let f1 = [12u8, 10, 10, 6];
        let f2 = [12u8, 10, 10, 6];
        o.feed(&f0[..3]).unwrap();
        assert!(o.dims.is_none() && o.pending.len() == 3);
        tx.send((2, 2)).unwrap();
        o.feed(&[f0[3], f1[0]]).unwrap();
        o.feed(&f1[1..]).unwrap();
        o.feed(&f2).unwrap();
        assert_eq!(o.frames, 3);
        assert_eq!(o.diffs, vec![1.5, 0.0]);
        assert_eq!(o.fill, 0);
    }

    #[test]
    fn missing_file_is_an_error() {
        assert!(frame_diffs("__없는_영상__.mp4").is_err());
        assert!(run(&[]).is_err());
        assert!(run(&["a.mp4".to_string(), "b.mp4".to_string()]).is_err());
    }
}
