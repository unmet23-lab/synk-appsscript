//! B-roll: 정적 이미지 지연 로드 유한 캐시 + 동영상 스트리밍 디코더 + 짧은 클립 정책(hold/loop).
use crate::ffmpeg::{build_decode_args, ffmpeg_bin};
use crate::pipe::{drain_ring, StderrTail};
use serde::Deserialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ShortClipPolicy {
    #[default]
    HoldLastFrame,
    Loop,
}

pub trait FrameSource {
    /// 다음 프레임을 buf에 채운다. EOF면 Ok(false).
    fn read_frame(&mut self, buf: &mut [u8]) -> Result<bool, String>;
    /// 처음부터 다시 시작한다(loop 정책).
    fn restart(&mut self) -> Result<(), String>;
    /// 소비가 끝났을 때(큐 종료): 소스가 그 전에 낸 오류를 돌려준다.
    fn finish(&mut self) -> Result<(), String> {
        Ok(())
    }
}

/// 짧은 클립이 EOF에 닿아도 파이프를 깨지 않게 정책대로 프레임을 계속 공급한다.
pub struct PolicyClip<S: FrameSource> {
    src: S,
    policy: ShortClipPolicy,
    cur: Vec<u8>,
    last: Vec<u8>,
    have_last: bool,
    ended: bool,
    pub restarts: u32,
}

impl<S: FrameSource> PolicyClip<S> {
    pub fn new(src: S, policy: ShortClipPolicy, frame_bytes: usize, placeholder: u8) -> Self {
        PolicyClip {
            src,
            policy,
            cur: vec![0; frame_bytes],
            last: vec![placeholder; frame_bytes],
            have_last: false,
            ended: false,
            restarts: 0,
        }
    }

    /// 큐가 끝날 때 호출: 디코더가 그 전에 실패했으면 오류를 전파한다.
    pub fn finish(&mut self) -> Result<(), String> {
        self.src.finish()
    }

    #[expect(clippy::should_implement_trait, reason = "frame borrows the decoder buffer")]
    pub fn next(&mut self) -> Result<&[u8], String> {
        if self.ended {
            return Ok(&self.last);
        }
        if self.src.read_frame(&mut self.cur)? {
            std::mem::swap(&mut self.cur, &mut self.last);
            self.have_last = true;
            return Ok(&self.last);
        }
        // EOF
        if self.policy == ShortClipPolicy::Loop && self.have_last {
            self.src.restart()?;
            self.restarts += 1;
            if self.src.read_frame(&mut self.cur)? {
                std::mem::swap(&mut self.cur, &mut self.last);
                return Ok(&self.last);
            }
        }
        self.ended = true; // hold_last_frame(또는 빈 클립): 마지막 유효 프레임 유지
        Ok(&self.last)
    }
}

pub struct VideoDecoder {
    path: PathBuf,
    w: usize,
    h: usize,
    pad_hex: String,
    /// 시험용: ffmpeg 대신 띄울 (프로그램, 인자).
    cmd_override: Option<(String, Vec<String>)>,
    child: Option<Child>,
    out: Option<ChildStdout>,
    err_thread: Option<std::thread::JoinHandle<StderrTail>>,
    /// 지금 디코더가 stderr에 쓴 바이트 수(`-loglevel error`라 정상이면 0).
    err_bytes: Arc<AtomicU64>,
    /// 이번 디코더 실행(spawn 이후)에서 읽은 온전한 프레임 수.
    frames_read: u64,
    /// 시험용: finish()에서 실행 중 확인과 강제 종료 사이에 쉬는 시간(경합 재현).
    #[cfg(test)]
    pre_kill_pause: std::time::Duration,
}

/// 우리가 디코더를 일부러 멈출 때 쓰는 고유 종료 코드("SYNK"). 디코더가 스스로 낸 코드와 겹치지 않는다.
pub const SYNK_KILL_CODE: u32 = 0x5359_4E4B;

/// 디코더를 고유 종료 코드(Windows) 또는 시그널(Unix)로 멈춘다.
fn kill_unique(c: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        extern "system" {
            fn TerminateProcess(h: isize, code: u32) -> i32;
        }
        // 이미 끝난 프로세스면 실패하고 원래 종료 코드가 그대로 남는다.
        unsafe {
            TerminateProcess(c.as_raw_handle() as isize, SYNK_KILL_CODE);
        }
    }
    #[cfg(not(windows))]
    {
        let _ = c.kill();
    }
}

/// 종료 상태가 우리가 건 강제 종료의 흔적인지.
fn is_our_kill(s: &std::process::ExitStatus) -> bool {
    #[cfg(windows)]
    {
        s.code() == Some(SYNK_KILL_CODE as i32)
    }
    #[cfg(unix)]
    {
        // Child::kill은 SIGKILL(9)만 보낸다. SIGSEGV(11) · SIGABRT(6) 같은 디코더 자체 충돌은 오류로 남긴다.
        use std::os::unix::process::ExitStatusExt;
        s.signal() == Some(9)
    }
    #[cfg(not(any(windows, unix)))]
    {
        let _ = s;
        false
    }
}

/// stderr 꼬리를 보고용 글로 바꾼다(공백뿐이면 바이트 수를 적는다).
fn tail_text(t: &StderrTail) -> String {
    let s = String::from_utf8_lossy(&t.tail).trim().to_string();
    if s.is_empty() && t.total > 0 {
        format!("(stderr에 공백 {}바이트)", t.total)
    } else {
        s
    }
}

/// 디코더 stderr 꼬리 보관 크기.
pub const DECODER_STDERR_RING: usize = 16 * 1024;

/// stderr를 읽으며 바이트 수를 공유 카운터에 더한다(렌더 스레드가 오류 발생을 바로 알 수 있게).
struct CountingReader<R: Read> {
    r: R,
    n: Arc<AtomicU64>,
}

impl<R: Read> Read for CountingReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let k = self.r.read(buf)?;
        self.n.fetch_add(k as u64, Ordering::SeqCst);
        Ok(k)
    }
}

impl VideoDecoder {
    pub fn open(path: &Path, w: usize, h: usize, pad_hex: &str) -> Result<Self, String> {
        Self::open_inner(path, w, h, pad_hex, None)
    }

    /// 시험용: 디코더 대신 임의 프로그램을 띄운다(stdout = rgb24 프레임, stderr = 오류 문구).
    #[doc(hidden)]
    pub fn open_with_command(path: &Path, w: usize, h: usize, program: &str, args: &[String]) -> Result<Self, String> {
        Self::open_inner(path, w, h, "000000", Some((program.to_string(), args.to_vec())))
    }

    fn open_inner(path: &Path, w: usize, h: usize, pad_hex: &str, cmd_override: Option<(String, Vec<String>)>) -> Result<Self, String> {
        let mut d = VideoDecoder {
            path: path.to_path_buf(),
            w,
            h,
            pad_hex: pad_hex.into(),
            cmd_override,
            child: None,
            out: None,
            err_thread: None,
            err_bytes: Arc::new(AtomicU64::new(0)),
            frames_read: 0,
            #[cfg(test)]
            pre_kill_pause: std::time::Duration::ZERO,
        };
        d.spawn()?;
        Ok(d)
    }

    fn spawn(&mut self) -> Result<(), String> {
        // loop 재시작 전에도 이전 실행이 오류 없이 끝났는지 확인한다.
        self.finish()?;
        let mut cmd = match &self.cmd_override {
            Some((prog, args)) => {
                let mut c = Command::new(prog);
                c.args(args);
                c
            }
            None => {
                let mut c = Command::new(ffmpeg_bin());
                c.args(build_decode_args(&self.path, self.w, self.h, &self.pad_hex));
                c
            }
        };
        let mut child = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("B-roll 디코더 실행 실패 {}: {e}", self.path.display()))?;
        let err_bytes = Arc::new(AtomicU64::new(0));
        let stderr = child.stderr.take();
        let err_thread = match stderr {
            Some(e) => {
                let n = err_bytes.clone();
                match std::thread::Builder::new().name("broll-stderr".into()).spawn(move || drain_ring(CountingReader { r: e, n }, DECODER_STDERR_RING)) {
                    Ok(h) => Some(h),
                    Err(e) => {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(format!("B-roll 디코더 stderr 스레드 생성 실패: {e}"));
                    }
                }
            }
            None => None,
        };
        self.out = child.stdout.take();
        self.child = Some(child);
        self.err_thread = err_thread;
        self.err_bytes = err_bytes;
        self.frames_read = 0;
        Ok(())
    }

    /// 큐가 끝나 렌더러가 디코더를 멈출 때: 그 전에 디코더가 스스로 비정상 종료했거나
    /// stderr에 오류를 남겼다면 `Err`로 돌려준다. 우리가 멈춘 것(kill)은 오류로 보지 않는다.
    pub fn finish(&mut self) -> Result<(), String> {
        let Some(mut c) = self.child.take() else {
            self.out = None;
            if let Some(t) = self.err_thread.take() {
                let _ = t.join();
            }
            return Ok(());
        };
        // stdout을 닫기 전에 상태를 본다(먼저 닫으면 디코더가 Broken pipe를 오류로 찍는다).
        let exited = c.try_wait().ok().flatten();
        let killed = exited.is_none();
        if killed {
            #[cfg(test)]
            std::thread::sleep(self.pre_kill_pause);
            kill_unique(&mut c);
        }
        let status = match exited {
            Some(s) => Some(s),
            None => c.wait().ok(),
        };
        self.out = None;
        let tail = self.err_thread.take().and_then(|t| t.join().ok()).unwrap_or_default();
        // 성공 종료이거나, 우리가 멈췄고 그 흔적(고유 코드 · 시그널)이 그대로일 때만 정상이다.
        // 강제 종료 직전에 디코더가 스스로 다른 코드로 끝났다면 그 실패를 놓치지 않는다.
        let clean = match &status {
            Some(s) => s.success() || (killed && is_our_kill(s)),
            None => false,
        };
        if !clean || tail.total > 0 {
            let why = if !clean { "큐 종료 전 비정상 종료" } else { "디코딩 오류 출력" };
            return Err(self.fail(why, status, &tail_text(&tail)));
        }
        Ok(())
    }

    /// Drop 경로: 결과를 볼 수 없으니 조용히 정리만 한다.
    fn close_quiet(&mut self) {
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        self.out = None;
        if let Some(t) = self.err_thread.take() {
            let _ = t.join();
        }
    }

    /// 자연 종료(EOF): 종료 코드와 stderr 꼬리를 거둔다.
    fn reap(&mut self) -> (Option<std::process::ExitStatus>, StderrTail) {
        self.out = None;
        let status = self.child.take().and_then(|mut c| c.wait().ok());
        let tail = self.err_thread.take().and_then(|t| t.join().ok()).unwrap_or_default();
        (status, tail)
    }

    /// 실행 중 오류: 디코더를 멈추고 거둔 뒤 오류 문구를 만든다.
    fn kill_and_fail(&mut self, why: &str) -> String {
        if let Some(c) = self.child.as_mut() {
            let _ = c.kill();
        }
        let (status, tail) = self.reap();
        self.fail(why, status, &tail_text(&tail))
    }

    fn fail(&self, why: &str, status: Option<std::process::ExitStatus>, tail: &str) -> String {
        let st = status.map(|s| s.to_string()).unwrap_or_else(|| "종료 상태 모름".into());
        format!("B-roll 디코더 실패({why}, {st}) {}: {}", self.path.display(), if tail.is_empty() { "(stderr 없음)" } else { tail })
    }
}

impl Drop for VideoDecoder {
    fn drop(&mut self) {
        self.close_quiet();
    }
}

impl FrameSource for VideoDecoder {
    fn read_frame(&mut self, buf: &mut [u8]) -> Result<bool, String> {
        let Some(out) = self.out.as_mut() else { return Ok(false) };
        let mut n = 0;
        while n < buf.len() {
            match out.read(&mut buf[n..]) {
                Ok(0) => break,
                Ok(k) => n += k,
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                Err(e) => return Err(format!("B-roll 읽기 실패 {}: {e}", self.path.display())),
            }
        }
        if n == buf.len() {
            // `-loglevel error`: 정상 디코딩이면 stderr는 비어 있다. 무엇이든 찍혔으면 손상으로 본다.
            if self.err_bytes.load(Ordering::SeqCst) > 0 {
                return Err(self.kill_and_fail("디코딩 오류 출력"));
            }
            self.frames_read += 1;
            return Ok(true);
        }
        // 스트림 끝: 디코더가 정상 종료했고, stderr가 비었고, 온전한 프레임만 냈을 때만 EOF로 인정한다.
        let (status, raw) = self.reap();
        let tail = tail_text(&raw);
        if n > 0 {
            return Err(self.fail(&format!("프레임이 잘림 {n}/{}바이트", buf.len()), status, &tail));
        }
        if !status.map(|s| s.success()).unwrap_or(false) {
            return Err(self.fail("비정상 종료", status, &tail));
        }
        // 줄바꿈 한 바이트라도 stderr에 쓰였으면 오류다.
        if raw.total > 0 {
            return Err(self.fail("디코딩 오류 출력", status, &tail));
        }
        if self.frames_read == 0 {
            return Err(self.fail("첫 프레임 없음", status, &tail));
        }
        Ok(false)
    }
    fn restart(&mut self) -> Result<(), String> {
        self.spawn()
    }
    fn finish(&mut self) -> Result<(), String> {
        VideoDecoder::finish(self)
    }
}

/// 정적 이미지: 큐가 활성화될 때 지연 로드하며, 박스 크기로 contain 리사이즈한 결과만 보관한다.
/// 원본 해상도 디코딩 결과는 리사이즈 직후 버리고, 보관은 최대 `IMAGE_CACHE_MAX`장(1080p 박스 4장 < 15MB)이다.
pub const IMAGE_CACHE_MAX: usize = 4;

type CachedImage = ((PathBuf, u32, u32), (u32, u32, Vec<u8>));

#[derive(Default)]
pub struct ImageCache {
    /// (경로, 박스 w, 박스 h) → (w, h, rgb). 최근 사용 순(뒤가 최신).
    fitted: Vec<CachedImage>,
}

impl ImageCache {
    /// 헤더만 읽어 열 수 있는 이미지인지 미리 확인한다(픽셀은 디코딩하지 않는다).
    pub fn check(path: &Path) -> Result<(), String> {
        image::image_dimensions(path).map(|_| ()).map_err(|e| format!("B-roll 이미지 확인 실패 {}: {e}", path.display()))
    }

    pub fn len(&self) -> usize {
        self.fitted.len()
    }

    pub fn is_empty(&self) -> bool {
        self.fitted.is_empty()
    }

    /// 보관 바이트 합(시험 · 보고용).
    pub fn bytes(&self) -> usize {
        self.fitted.iter().map(|(_, (_, _, v))| v.len()).sum()
    }

    /// 지금 활성 큐가 쓰는 경로만 남기고 나머지는 해제한다.
    pub fn retain_only(&mut self, keep: &[&Path]) {
        self.fitted.retain(|((p, _, _), _)| keep.contains(&p.as_path()));
    }

    /// 박스(bw×bh) 안에 비율을 유지해 들어가는 (w, h, rgb).
    pub fn fitted(&mut self, path: &Path, bw: u32, bh: u32) -> Result<&(u32, u32, Vec<u8>), String> {
        let key = (path.to_path_buf(), bw, bh);
        if let Some(i) = self.fitted.iter().position(|(k, _)| *k == key) {
            let e = self.fitted.remove(i);
            self.fitted.push(e);
        } else {
            let img = image::open(path).map_err(|e| format!("B-roll 이미지 디코딩 실패 {}: {e}", path.display()))?.to_rgb8();
            let (iw, ih) = img.dimensions();
            let (w, h) = contain(iw, ih, bw, bh);
            let r = image::imageops::resize(&img, w, h, image::imageops::FilterType::Triangle);
            drop(img);
            while self.fitted.len() >= IMAGE_CACHE_MAX {
                self.fitted.remove(0);
            }
            self.fitted.push((key, (w, h, r.into_raw())));
        }
        Ok(&self.fitted.last().unwrap().1)
    }
}

pub fn contain(iw: u32, ih: u32, bw: u32, bh: u32) -> (u32, u32) {
    let s = (bw as f64 / iw as f64).min(bh as f64 / ih as f64);
    (((iw as f64 * s).round() as u32).clamp(1, bw), ((ih as f64 * s).round() as u32).clamp(1, bh))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// n장짜리 가짜 클립: i번째 프레임의 모든 바이트 = base + i.
    struct Mock {
        n: u8,
        i: u8,
        base: u8,
    }
    impl FrameSource for Mock {
        fn read_frame(&mut self, buf: &mut [u8]) -> Result<bool, String> {
            if self.i >= self.n {
                return Ok(false);
            }
            buf.fill(self.base + self.i);
            self.i += 1;
            Ok(true)
        }
        fn restart(&mut self) -> Result<(), String> {
            self.i = 0;
            Ok(())
        }
    }

    fn run(clip: &mut PolicyClip<Mock>, frames: usize) -> Vec<u8> {
        (0..frames).map(|_| clip.next().unwrap()[0]).collect()
    }

    #[test]
    fn split_vs_mismatched_lengths_hold_and_loop() {
        // split_vs: 왼쪽 3프레임(hold_last_frame), 오른쪽 4프레임(loop), 큐는 10프레임.
        let mut left = PolicyClip::new(Mock { n: 3, i: 0, base: 10 }, ShortClipPolicy::HoldLastFrame, 6, 0);
        let mut right = PolicyClip::new(Mock { n: 4, i: 0, base: 100 }, ShortClipPolicy::Loop, 6, 0);
        assert_eq!(run(&mut left, 10), vec![10, 11, 12, 12, 12, 12, 12, 12, 12, 12]);
        assert_eq!(run(&mut right, 10), vec![100, 101, 102, 103, 100, 101, 102, 103, 100, 101]);
        assert_eq!(right.restarts, 2);
    }

    /// node로 띄우는 가짜 디코더: 4×2 rgb24(24바이트) 프레임을 `frames`장 내고 stderr에 `err`를 쓴 뒤 `tail` JS를 실행한다.
    fn fake(frames: usize, err: &str, tail: &str) -> VideoDecoder {
        let js = format!("process.stdout.write(Buffer.alloc({})); if ({err:?}) process.stderr.write({err:?}); {tail}", frames * 24);
        VideoDecoder::open_with_command(Path::new("fake.mp4"), 4, 2, "node", &["-e".to_string(), js]).unwrap()
    }

    #[test]
    fn decoder_stderr_with_zero_exit_is_an_error() {
        // 프레임을 내고 stderr에 오류를 찍은 뒤 0으로 끝나는 손상 디코더: hold/loop로 넘기지 않고 오류.
        let mut d = fake(3, "Invalid NAL unit size\n", "");
        let mut buf = vec![0u8; 24];
        let mut got_err = None;
        for _ in 0..6 {
            match d.read_frame(&mut buf) {
                Ok(true) => continue,
                Ok(false) => break,
                Err(e) => {
                    got_err = Some(e);
                    break;
                }
            }
        }
        let e = got_err.expect("stderr 오류 + 0 종료가 정상 EOF로 처리됨");
        assert!(e.contains("Invalid NAL"), "{e}");
        // 정상 디코더(stderr 없음, 0 종료)는 EOF로 끝난다.
        let mut ok = fake(2, "", "");
        assert!(ok.read_frame(&mut buf).unwrap());
        assert!(ok.read_frame(&mut buf).unwrap());
        assert!(!ok.read_frame(&mut buf).unwrap());
        ok.finish().unwrap();
    }

    #[test]
    fn decoder_failure_before_cue_end_is_reported_on_finish() {
        let mut buf = vec![0u8; 24];
        // 큐가 필요한 프레임은 다 냈지만, 큐가 끝나기 전에 디코더가 1로 죽었다.
        let mut d = fake(2, "", "process.exitCode = 1;");
        assert!(d.read_frame(&mut buf).unwrap());
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let e = d.finish().unwrap_err();
        assert!(e.contains("비정상 종료"), "{e}");
        // 아직 살아 있지만 stderr에 오류를 남긴 디코더: 우리가 멈춰도 오류를 버리지 않는다.
        let mut d = fake(1, "corrupt macroblock\n", "setTimeout(() => {}, 30000);");
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let first = d.read_frame(&mut buf);
        let e = match first {
            Err(e) => e,
            Ok(_) => d.finish().unwrap_err(),
        };
        assert!(e.contains("corrupt macroblock"), "{e}");
        // 정상인데 아직 돌고 있는 디코더를 큐 종료로 멈추면 오류가 아니다.
        let mut d = fake(3, "", "setTimeout(() => {}, 30000);");
        assert!(d.read_frame(&mut buf).unwrap());
        d.finish().unwrap();
        // 정책 래퍼도 같은 결과를 전파한다.
        let mut clip = PolicyClip::new(fake(2, "", "process.exitCode = 3;"), ShortClipPolicy::HoldLastFrame, 24, 0);
        clip.next().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(1500));
        assert!(clip.finish().is_err());
    }

    #[test]
    fn decoder_exit_3_racing_our_kill_is_an_error() {
        let mut buf = vec![0u8; 24];
        // 프레임을 낸 뒤 300ms 뒤에 stderr 없이 3으로 끝난다. finish()는 아직 실행 중일 때 확인하고,
        // 강제 종료 직전에 쉬는 사이 디코더가 스스로 3으로 끝난다.
        let mut d = fake(2, "", "setTimeout(() => process.exit(3), 300);");
        assert!(d.read_frame(&mut buf).unwrap());
        d.pre_kill_pause = std::time::Duration::from_millis(2000);
        let e = d.finish().unwrap_err();
        assert!(e.contains("비정상 종료"), "{e}");
        // 같은 경합이지만 우리가 먼저 멈춘 경우(디코더가 계속 도는 중)는 정상이다.
        let mut d = fake(2, "", "setTimeout(() => {}, 30000);");
        assert!(d.read_frame(&mut buf).unwrap());
        d.pre_kill_pause = std::time::Duration::from_millis(300);
        d.finish().unwrap();
    }

    #[test]
    fn decoder_newline_only_stderr_is_an_error() {
        let mut buf = vec![0u8; 24];
        // 프레임을 다 읽힌 뒤 stderr에 줄바꿈만 쓰고 0으로 끝나는 디코더.
        let mut d = fake(1, "", "setTimeout(() => { process.stderr.write(String.fromCharCode(10)); }, 300);");
        let mut got_err = None;
        for _ in 0..4 {
            match d.read_frame(&mut buf) {
                Ok(true) => continue,
                Ok(false) => break,
                Err(e) => {
                    got_err = Some(e);
                    break;
                }
            }
        }
        let e = got_err.expect("stderr 줄바꿈 + 0 종료가 정상 EOF로 처리됨");
        assert!(e.contains("디코딩 오류 출력"), "{e}");
        // finish() 경로도 줄바꿈만 남은 stderr를 오류로 본다.
        let mut d = fake(1, "\n", "setTimeout(() => {}, 30000);");
        // stdout 프레임이 먼저 나온다. 부하가 높아도 stderr를 쓰기 전에 자식을 종료하지 않는다.
        let until = std::time::Instant::now() + std::time::Duration::from_secs(15);
        while d.err_bytes.load(Ordering::SeqCst) == 0 {
            assert!(std::time::Instant::now() < until, "시험 디코더의 stderr가 도착하지 않음");
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        let e = d.finish().expect_err("finish()가 줄바꿈 stderr를 통과시킴");
        assert!(e.contains("디코딩 오류 출력"), "{e}");
    }

    fn work() -> PathBuf {
        let d = std::env::temp_dir().join(format!("synk-radio-broll-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn corrupt_broll_returns_error_with_stderr() {
        let d = work();
        let bad = d.join("corrupt.mp4");
        let mut bytes = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom".to_vec();
        bytes.extend((0..4096u32).map(|i| (i * 131 % 251) as u8));
        std::fs::write(&bad, &bytes).unwrap();
        let mut dec = VideoDecoder::open(&bad, 64, 36, "0B0E14").unwrap();
        let mut buf = vec![0u8; 64 * 36 * 3];
        let err = dec.read_frame(&mut buf).unwrap_err();
        assert!(err.contains("B-roll 디코더 실패"), "{err}");
        assert!(!err.contains("(stderr 없음)"), "stderr 꼬리가 비었음: {err}");
        // 정책 래퍼를 거쳐도 대체 화면으로 삼키지 않고 오류를 낸다.
        let dec = VideoDecoder::open(&bad, 64, 36, "0B0E14").unwrap();
        let mut clip = PolicyClip::new(dec, ShortClipPolicy::Loop, 64 * 36 * 3, 0);
        assert!(clip.next().is_err());
    }

    #[test]
    fn real_short_clip_hold_and_loop() {
        let d = work();
        let clip = d.join("short_10f.mp4");
        if !clip.is_file() {
            let st = Command::new(ffmpeg_bin())
                .args(["-y", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe", "-f", "lavfi", "-i", "testsrc2=s=64x36:r=30:d=0.3333", "-frames:v", "10", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-an"])
                .arg(&clip)
                .status()
                .unwrap();
            assert!(st.success());
        }
        let fb = 64 * 36 * 3;
        let mut hold = PolicyClip::new(VideoDecoder::open(&clip, 64, 36, "0B0E14").unwrap(), ShortClipPolicy::HoldLastFrame, fb, 0);
        let frames: Vec<Vec<u8>> = (0..25).map(|_| hold.next().unwrap().to_vec()).collect();
        assert!(frames[9..].iter().all(|f| *f == frames[9]), "hold_last_frame: 마지막 프레임 유지");
        assert_ne!(frames[0], frames[9]);
        let mut lp = PolicyClip::new(VideoDecoder::open(&clip, 64, 36, "0B0E14").unwrap(), ShortClipPolicy::Loop, fb, 0);
        let frames: Vec<Vec<u8>> = (0..25).map(|_| lp.next().unwrap().to_vec()).collect();
        assert_eq!(frames[10], frames[0], "loop: 11번째 프레임은 첫 프레임");
        assert_eq!(frames[20], frames[0]);
        assert_eq!(lp.restarts, 2);
    }

    #[test]
    fn image_cache_is_bounded_and_released_on_cue_switch() {
        let d = work();
        let paths: Vec<PathBuf> = (0..6)
            .map(|i| {
                let p = d.join(format!("still_{i}.png"));
                image::RgbImage::from_fn(640, 360, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, i as u8 * 40])).save(&p).unwrap();
                p
            })
            .collect();
        let mut c = ImageCache::default();
        for p in &paths {
            ImageCache::check(p).unwrap();
            let (w, h, px) = c.fitted(p, 1720, 460).unwrap();
            assert_eq!((*w, *h), (818, 460));
            assert_eq!(px.len(), 818 * 460 * 3);
            assert!(c.len() <= IMAGE_CACHE_MAX);
        }
        assert_eq!(c.len(), IMAGE_CACHE_MAX);
        assert!(c.bytes() < 15 * 1024 * 1024);
        // 큐 전환: 새 큐의 이미지만 남고 이전 것은 해제된다.
        c.retain_only(&[paths[5].as_path()]);
        assert_eq!(c.len(), 1);
        c.retain_only(&[]);
        assert!(c.is_empty());
        assert!(ImageCache::check(&d.join("nope.png")).is_err());
    }

    #[test]
    fn zero_frame_decoder_reports_path_and_stderr_cause() {
        let mut buf = vec![0u8; 24];
        let path = Path::new("한글 경로 #1 %20/zero #1 %20.mp4");
        let open = |js: &str| VideoDecoder::open_with_command(path, 4, 2, "node", &["-e".to_string(), js.to_string()]).unwrap();
        // 0프레임 + stderr 원인 + 비정상 종료: 경로와 stderr 원인이 오류에 남는다.
        let mut d = open("process.stderr.write('moov atom not found\\n'); process.exitCode = 1;");
        let e = d.read_frame(&mut buf).unwrap_err();
        assert!(e.contains("B-roll 디코더 실패") && e.contains("비정상 종료"), "{e}");
        assert!(e.contains("zero #1 %20.mp4") && e.contains("한글 경로 #1 %20"), "경로가 빠짐: {e}");
        assert!(e.contains("moov atom not found"), "stderr 원인이 빠짐: {e}");
        // 0프레임 + stderr 없음 + 0 종료: 정상 EOF로 넘기지 않고 '첫 프레임 없음'과 경로를 남긴다.
        let mut d = open("");
        let e = d.read_frame(&mut buf).unwrap_err();
        assert!(e.contains("첫 프레임 없음") && e.contains("zero #1 %20.mp4") && e.contains("(stderr 없음)"), "{e}");
        // 0프레임 + stderr만 있고 0 종료도 오류(원인 보존).
        let mut d = open("process.stderr.write('Invalid data found when processing input\\n');");
        let e = d.read_frame(&mut buf).unwrap_err();
        assert!(e.contains("Invalid data found") && e.contains("zero #1 %20.mp4"), "{e}");
    }

    #[test]
    fn real_ffmpeg_zero_frame_input_reports_path_and_stderr() {
        // 영상 스트림이 없는(음성만 든) MP4를 한글 · # · % 경로에서 B-roll로 열면 0프레임으로 끝난다.
        let d = work().join("한글 경로 #1 %20");
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join("음성만 #1 %20.mp4");
        if !p.is_file() {
            let st = Command::new(ffmpeg_bin())
                .args(["-y", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe", "-f", "lavfi", "-i", "sine=d=1", "-c:a", "aac", "-f", "mp4"])
                .arg(crate::ffmpeg::file_url(&p))
                .status()
                .unwrap();
            assert!(st.success());
        }
        let mut dec = VideoDecoder::open(&p, 64, 36, "0B0E14").unwrap();
        let mut buf = vec![0u8; 64 * 36 * 3];
        let e = dec.read_frame(&mut buf).unwrap_err();
        assert!(e.contains("B-roll 디코더 실패") && e.contains("음성만 #1 %20.mp4"), "{e}");
        assert!(!e.contains("(stderr 없음)"), "FFmpeg stderr 원인이 빠짐: {e}");
    }

    /// 단색 WebP의 박스 맞춤 결과 가운데 색.
    fn fitted_center(c: &mut ImageCache, p: &Path, bw: u32, bh: u32) -> (u32, u32, [u8; 3]) {
        ImageCache::check(p).unwrap_or_else(|e| panic!("WebP 헤더 확인 실패: {e}"));
        let (w, h, px) = c.fitted(p, bw, bh).unwrap_or_else(|e| panic!("WebP 디코딩 실패: {e}"));
        assert_eq!(px.len(), (*w * *h * 3) as usize);
        let i = (((*h / 2) * *w + *w / 2) * 3) as usize;
        (*w, *h, [px[i], px[i + 1], px[i + 2]])
    }

    #[test]
    fn webp_still_images_check_fit_and_draw() {
        let d = work().join("한글 경로 #1 %20");
        std::fs::create_dir_all(&d).unwrap();
        let mut c = ImageCache::default();
        // 1) 무손실 WebP(image 크레이트 인코더)
        let lossless = d.join("무손실 #1 %20.webp");
        image::RgbImage::from_pixel(640, 360, image::Rgb([20, 200, 90])).save(&lossless).unwrap();
        let (w, h, px) = fitted_center(&mut c, &lossless, 1720, 460);
        assert_eq!((w, h), (818, 460));
        assert_eq!(px, [20, 200, 90]);
        // 2) 손실 WebP(실제 FFmpeg libwebp) — 배포 자료에서 흔한 형태
        let lossy = d.join("손실 #1 %20.webp");
        let st = Command::new(ffmpeg_bin())
            .args(["-y", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe", "-f", "lavfi", "-i", "color=c=0xE01EC8:s=720x1280", "-frames:v", "1", "-c:v", "libwebp", "-f", "webp"])
            .arg(crate::ffmpeg::file_url(&lossy))
            .status()
            .unwrap();
        assert!(st.success());
        let (w, h, px) = fitted_center(&mut c, &lossy, 400, 400);
        assert_eq!((w, h), (225, 400));
        assert!(px.iter().zip([224u8, 30, 200]).all(|(a, b)| a.abs_diff(b) <= 24), "손실 WebP 색이 다름: {px:?}");
        // 3) 헤더만 WebP이고 본문이 깨진 파일은 디코딩 단계에서 오류로 막힌다(빈 화면으로 넘기지 않음).
        let broken = d.join("깨짐 #1 %20.webp");
        let mut bytes = std::fs::read(&lossy).unwrap();
        let n = bytes.len();
        for b in &mut bytes[40.min(n)..] {
            *b ^= 0x5A;
        }
        std::fs::write(&broken, &bytes).unwrap();
        let fit = ImageCache::check(&broken).and_then(|_| c.fitted(&broken, 400, 400).map(|_| ()));
        assert!(fit.unwrap_err().contains("깨짐 #1 %20.webp"));
    }

    #[test]
    fn contain_keeps_aspect() {
        assert_eq!(contain(1280, 720, 1720, 460), (818, 460));
        assert_eq!(contain(720, 1280, 400, 400), (225, 400));
    }
}
