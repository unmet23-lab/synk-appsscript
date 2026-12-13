//! 인코더 파이프: 프레임 생성(호출 스레드) → [변환 작업자들] → 유한 채널(배압) → stdin 쓰기 스레드 → FFmpeg.
//! stderr는 별도 스레드가 끝까지 드레인하며 마지막 64KB만 보관한다. 쓰기 스레드는 프레임 번호 순서를 복원한다.
use std::collections::{BTreeMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::io::{Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, sync_channel, Receiver, RecvTimeoutError, Sender, SyncSender, TryRecvError};
use std::time::{Duration, Instant};
use std::thread;

pub const STDERR_RING: usize = 64 * 1024;
/// 생성 스레드와 stdin 쓰기 스레드 사이 유한 채널 용량(1080p RGB24 6.2MB × 6 ≈ 37MB).
pub const CHANNEL_CAP: usize = 6;
/// 3단 파이프에서 생성 → 변환 사이 작업 채널 용량.
pub const JOB_CAP: usize = 2;
/// 3단 파이프의 기본 변환 작업자 수.
pub const CONVERT_WORKERS: usize = 3;

#[derive(Debug, Default)]
pub struct StderrTail {
    pub tail: Vec<u8>,
    pub total: u64,
}

pub fn drain_ring<R: Read>(mut r: R, cap: usize) -> StderrTail {
    let mut ring: VecDeque<u8> = VecDeque::with_capacity(cap.min(1 << 16));
    let mut buf = [0u8; 8192];
    let mut total = 0u64;
    loop {
        match r.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                total += n as u64;
                ring.extend(&buf[..n]);
                if ring.len() > cap {
                    let extra = ring.len() - cap;
                    ring.drain(..extra);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
    StderrTail { tail: ring.into_iter().collect(), total }
}

#[derive(Debug)]
pub struct PipeStats {
    pub frames_written: u64,
    pub stderr_total: u64,
    pub stderr_tail: String,
    pub peak_buffers: usize,
    /// 생성 스레드가 배압(채널 가득 참)으로 기다린 시간.
    pub send_wait_sec: f64,
    /// produce 콜백(프레임 합성)에 쓴 시간.
    pub produce_sec: f64,
    /// 3단 파이프에서 변환 단계가 쓴 시간(2단이면 0).
    pub convert_sec: f64,
}

fn kill(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

/// 인코더 프로세스. 변환 작업자도 패닉 때 바로 죽일 수 있게 공유한다.
type SharedChild = Arc<Mutex<Child>>;

/// 공유된 인코더를 죽이고 거둔다(쓰기 스레드의 막힌 write_all이 BrokenPipe로 풀린다).
fn kill_child(child: &SharedChild) {
    kill(&mut child.lock().unwrap_or_else(|e| e.into_inner()));
}

struct Encoder {
    child: SharedChild,
    writer: thread::JoinHandle<Result<u64, std::io::Error>>,
    err_thread: thread::JoinHandle<StderrTail>,
}

/// 쓰기 스레드로 가는 메시지. Abort를 받으면 순서 복원 대기를 버리고 즉시 stdin을 닫는다.
pub enum WriterMsg {
    Frame(u64, Vec<u8>),
    Abort(String),
}

type Spawned = (Encoder, SyncSender<WriterMsg>, Receiver<Vec<u8>>);

/// 변환 작업자 수 상한(과대값으로 스레드 생성이 실패하는 것을 막는다).
pub const MAX_CONVERT_WORKERS: usize = 16;

pub fn clamp_workers(n: usize) -> usize {
    n.clamp(1, MAX_CONVERT_WORKERS)
}

fn panic_message(p: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = p.downcast_ref::<&str>() {
        s.to_string()
    } else if let Some(s) = p.downcast_ref::<String>() {
        s.clone()
    } else {
        "알 수 없는 패닉".into()
    }
}

/// FFmpeg를 띄우고 stderr 드레인 스레드와 stdin 쓰기 스레드를 붙인다.
/// 돌려주는 송신단(유한 채널)에 프레임을 넣으면 쓰기 스레드가 stdin에 쓰고 버퍼를 ret으로 돌려보낸다.
/// 쓰기 스레드 본체. 순서를 복원해 stdin에 쓰고 버퍼를 ret으로 돌려보낸다.
/// `aborted`가 서면(쓰기 큐가 가득 차 Abort를 못 넣었어도) 50ms 안에 보류 버퍼 · stdin · 반환 송신단을 버리고 빠져나와,
/// 버퍼를 기다리던 작업자와 생성 스레드를 모두 풀어 준다.
fn writer_loop<W: Write>(rx: Receiver<WriterMsg>, mut stdin: W, ret_tx: Sender<Vec<u8>>, aborted: &AtomicBool) -> Result<u64, std::io::Error> {
    let mut n = 0u64;
    let mut pending: BTreeMap<u64, Vec<u8>> = BTreeMap::new();
    loop {
        if aborted.load(Ordering::SeqCst) {
            return Err(std::io::Error::other("변환 단계 중단으로 쓰기를 멈춤"));
        }
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(WriterMsg::Frame(idx, buf)) => {
                pending.insert(idx, buf);
                while let Some(buf) = pending.remove(&n) {
                    stdin.write_all(&buf)?;
                    n += 1;
                    let _ = ret_tx.send(buf);
                }
            }
            Ok(WriterMsg::Abort(_)) => return Ok(n),
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    stdin.flush()?;
    drop(stdin); // EOF → 인코더 마무리
    Ok(n)
}

/// `aborted`는 쓰기 스레드도 함께 보는 중단 깃발이다.
fn spawn_encoder(mut cmd: Command, aborted: Arc<AtomicBool>) -> Result<Spawned, String> {
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("FFmpeg 실행 실패: {e}"))?;
    let stderr = child.stderr.take().unwrap();
    let err_thread = match thread::Builder::new().name("ffmpeg-stderr".into()).spawn(move || drain_ring(stderr, STDERR_RING)) {
        Ok(h) => h,
        Err(e) => {
            kill(&mut child);
            return Err(format!("stderr 드레인 스레드 생성 실패: {e}"));
        }
    };
    let stdin = child.stdin.take().unwrap();
    let (tx, rx) = sync_channel::<WriterMsg>(CHANNEL_CAP);
    let (ret_tx, ret_rx) = channel::<Vec<u8>>();
    let writer = thread::Builder::new().name("ffmpeg-stdin".into()).spawn(move || writer_loop(rx, stdin, ret_tx, &aborted));
    let writer = match writer {
        Ok(h) => h,
        Err(e) => {
            kill(&mut child); // stderr 파이프가 닫혀 드레인 스레드도 끝난다
            let _ = err_thread.join();
            return Err(format!("stdin 쓰기 스레드 생성 실패: {e}"));
        }
    };
    Ok((Encoder { child: Arc::new(Mutex::new(child)), writer, err_thread }, tx, ret_rx))
}

/// 재활용 버퍼를 받거나, 상한 안에서 새로 만든다. 쓰기 쪽이 끝났으면 None.
fn take_buffer(ret: &Receiver<Vec<u8>>, allocated: &mut usize, max: usize, bytes: usize) -> Option<Vec<u8>> {
    match ret.try_recv() {
        Ok(b) => Some(b),
        Err(_) if *allocated < max => {
            *allocated += 1;
            Some(vec![0u8; bytes])
        }
        Err(_) => ret.recv().ok(),
    }
}

struct Outcome {
    produce_err: Option<String>,
    /// 변환 작업자의 패닉 · 스레드 생성 실패(있으면 렌더 실패).
    worker_err: Option<String>,
    pipe_broken: bool,
    peak_buffers: usize,
    send_wait: Duration,
    produce_time: Duration,
    convert_time: Duration,
}

impl Outcome {
    fn new() -> Self {
        Outcome { produce_err: None, worker_err: None, pipe_broken: false, peak_buffers: 0, send_wait: Duration::ZERO, produce_time: Duration::ZERO, convert_time: Duration::ZERO }
    }
}

fn finish(enc: Encoder, total_frames: u64, o: Outcome) -> Result<PipeStats, String> {
    if o.produce_err.is_some() || o.worker_err.is_some() {
        kill_child(&enc.child);
    }
    let write_res = enc.writer.join().map_err(|_| "stdin 쓰기 스레드 패닉".to_string())?;
    let mut child = enc.child.lock().unwrap_or_else(|e| e.into_inner());
    if write_res.is_err() || o.pipe_broken {
        // 인코더가 먼저 죽었다. 남은 프로세스를 정리하고 stderr 꼬리를 보고한다.
        let _ = child.kill();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    drop(child);
    let tail = enc.err_thread.join().map_err(|_| "stderr 드레인 스레드 패닉".to_string())?;
    let tail_text = String::from_utf8_lossy(&tail.tail).to_string();
    if let Some(e) = o.worker_err {
        return Err(format!("변환 단계 실패: {e}\n--- FFmpeg stderr 꼬리 ---\n{tail_text}"));
    }
    if let Some(e) = o.produce_err {
        return Err(format!("프레임 생성 실패: {e}\n--- FFmpeg stderr 꼬리 ---\n{tail_text}"));
    }
    match write_res {
        Err(e) => Err(format!(
            "인코더 stdin 쓰기 중단({:?}: {e}); FFmpeg 종료 {status}\n--- FFmpeg stderr 꼬리 ---\n{tail_text}",
            e.kind()
        )),
        Ok(n) => {
            if o.pipe_broken || !status.success() || n != total_frames {
                return Err(format!(
                    "인코더 비정상 종료({status}), 쓴 프레임 {n}/{total_frames}\n--- FFmpeg stderr 꼬리 ---\n{tail_text}"
                ));
            }
            Ok(PipeStats {
                frames_written: n,
                stderr_total: tail.total,
                stderr_tail: tail_text,
                peak_buffers: o.peak_buffers,
                send_wait_sec: o.send_wait.as_secs_f64(),
                produce_sec: o.produce_time.as_secs_f64(),
                convert_sec: o.convert_time.as_secs_f64(),
            })
        }
    }
}

/// `produce(frame_index, buf)`로 total_frames 프레임을 만들어 cmd의 stdin으로 흘린다(생성 → 쓰기 2단).
pub fn run_pipe<F>(cmd: Command, frame_bytes: usize, total_frames: u64, mut produce: F) -> Result<PipeStats, String>
where
    F: FnMut(u64, &mut [u8]) -> Result<(), String>,
{
    let (enc, tx, ret_rx) = spawn_encoder(cmd, Arc::new(AtomicBool::new(false)))?;
    // 버퍼 재활용: 채널 용량 + 생성 중 1장 + 쓰기 중 1장 까지만 할당.
    let max_buffers = CHANNEL_CAP + 2;
    let mut o = Outcome::new();
    for f in 0..total_frames {
        let Some(mut buf) = take_buffer(&ret_rx, &mut o.peak_buffers, max_buffers, frame_bytes) else {
            o.pipe_broken = true;
            break;
        };
        let tp = Instant::now();
        if let Err(e) = produce(f, &mut buf) {
            o.produce_err = Some(e);
            break;
        }
        o.produce_time += tp.elapsed();
        let ts = Instant::now();
        let sent = tx.send(WriterMsg::Frame(f, buf));
        o.send_wait += ts.elapsed();
        if sent.is_err() {
            o.pipe_broken = true; // 쓰기 스레드가 BrokenPipe 등으로 끝남
            break;
        }
    }
    drop(tx);
    finish(enc, total_frames, o)
}

/// 3단 파이프: 생성(호출 스레드) → 변환 작업자 workers개 → stdin 쓰기 스레드. 단계마다 유한 채널로 배압을 건다.
/// `produce(f)`가 만든 작업 J를 `convert(J, buf)`가 인코더 입력 프레임으로 채운다. 쓰기 스레드가 순서를 복원한다.
/// 작업자는 출력 버퍼를 먼저 확보한 뒤에 작업을 받으므로, 순서 복원 대기 중에도 버퍼 고갈 데드락이 없다.
/// 변환 콜백이 패닉하면 작업자가 `aborted`를 세우고 쓰기 스레드에 Abort를 보내, 모든 단계가 즉시 풀린 뒤 Err를 돌려준다.
pub fn run_pipe_staged<J, P, C>(
    cmd: Command,
    frame_bytes: usize,
    total_frames: u64,
    workers: usize,
    mut produce: P,
    convert: C,
) -> Result<PipeStats, String>
where
    J: Send + 'static,
    P: FnMut(u64) -> Result<J, String>,
    C: Fn(J, &mut [u8]) + Send + Sync + 'static,
{
    let workers = clamp_workers(workers);
    let aborted = Arc::new(AtomicBool::new(false));
    let (enc, tx, ret_rx) = spawn_encoder(cmd, aborted.clone())?;
    let (jtx, jrx) = sync_channel::<(u64, J)>(JOB_CAP);
    let jrx = Arc::new(Mutex::new(jrx));
    let ret_rx = Arc::new(Mutex::new(ret_rx));
    let allocated = Arc::new(AtomicUsize::new(0));
    let worker_err: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let convert = Arc::new(convert);
    let max_buffers = CHANNEL_CAP + 2 + workers;
    let mut handles = Vec::new();
    let mut spawn_err: Option<String> = None;
    let abort_flag = aborted.clone();
    for wi in 0..workers {
        let (jrx, ret_rx, allocated, convert, tx, aborted, worker_err, child) =
            (jrx.clone(), ret_rx.clone(), allocated.clone(), convert.clone(), tx.clone(), aborted.clone(), worker_err.clone(), enc.child.clone());
        let spawned = thread::Builder::new().name(format!("yuv-convert-{wi}")).spawn(move || -> (bool, Duration) {
            let mut spent = Duration::ZERO;
            loop {
                if aborted.load(Ordering::SeqCst) {
                    return (true, spent);
                }
                // 1) 출력 버퍼 먼저 확보
                let buf = {
                    let r = ret_rx.lock().unwrap_or_else(|e| e.into_inner());
                    match r.try_recv() {
                        Ok(b) => Some(b),
                        Err(TryRecvError::Disconnected) => None,
                        Err(TryRecvError::Empty) => {
                            if allocated.fetch_add(1, Ordering::SeqCst) < max_buffers {
                                Some(vec![0u8; frame_bytes])
                            } else {
                                allocated.fetch_sub(1, Ordering::SeqCst);
                                r.recv().ok()
                            }
                        }
                    }
                };
                let Some(mut buf) = buf else { return (true, spent) };
                // 2) 작업 받기
                let job = jrx.lock().unwrap_or_else(|e| e.into_inner()).recv();
                let Ok((idx, job)) = job else { return (false, spent) };
                if aborted.load(Ordering::SeqCst) {
                    return (true, spent);
                }
                let t = Instant::now();
                let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| convert(job, &mut buf)));
                spent += t.elapsed();
                if let Err(p) = res {
                    let msg = format!("변환 콜백 패닉(프레임 {idx}): {}", panic_message(p.as_ref()));
                    aborted.store(true, Ordering::SeqCst);
                    worker_err.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert(msg.clone());
                    // 비블로킹으로 알리고(쓰기 채널이 차 있어도 멈추지 않는다) 인코더를 바로 죽인다.
                    // 인코더가 stdin을 읽지 않아 쓰기 스레드가 write_all에 막혀 있어도 BrokenPipe로 풀려
                    // 반환 채널이 닫히고, 모든 작업자와 생성 스레드가 깨어난다.
                    let _ = tx.try_send(WriterMsg::Abort(msg));
                    kill_child(&child);
                    return (true, spent);
                }
                if tx.send(WriterMsg::Frame(idx, buf)).is_err() {
                    return (true, spent);
                }
            }
        });
        match spawned {
            Ok(h) => handles.push(h),
            Err(e) => {
                spawn_err = Some(format!("변환 스레드 생성 실패({}/{workers}번째): {e}", wi + 1));
                abort_flag.store(true, Ordering::SeqCst);
                break;
            }
        }
    }
    if spawn_err.is_some() {
        let _ = tx.send(WriterMsg::Abort("변환 스레드 생성 실패".into()));
    }
    // 메인 스레드가 쥔 사본을 버려야 작업자가 모두 끝났을 때 채널이 닫힌다.
    // (jrx가 남으면 인코더가 먼저 죽어도 jtx.send가 영원히 막히고, convert 안의 반환 송신단도 닫히지 않는다.)
    drop(tx);
    drop(jrx);
    drop(ret_rx);
    drop(convert);
    let mut o = Outcome::new();
    if spawn_err.is_none() {
        for f in 0..total_frames {
            if aborted.load(Ordering::SeqCst) {
                break;
            }
            let tp = Instant::now();
            let job = match produce(f) {
                Ok(j) => j,
                Err(e) => {
                    o.produce_err = Some(e);
                    break;
                }
            };
            o.produce_time += tp.elapsed();
            let ts = Instant::now();
            let sent = jtx.send((f, job));
            o.send_wait += ts.elapsed();
            if sent.is_err() {
                o.pipe_broken = true;
                break;
            }
        }
    }
    drop(jtx);
    if o.produce_err.is_some() || spawn_err.is_some() || aborted.load(Ordering::SeqCst) {
        // 인코더를 먼저 죽여야 쓰기 스레드가 끝나고 ret 채널이 닫혀, 버퍼를 기다리던 작업자가 풀려난다.
        kill_child(&enc.child);
    }
    let mut joined_panic = false;
    for h in handles {
        match h.join() {
            Ok((broken, spent)) => {
                o.pipe_broken |= broken;
                o.convert_time += spent;
            }
            Err(_) => joined_panic = true,
        }
    }
    o.worker_err = spawn_err.or_else(|| worker_err.lock().unwrap_or_else(|e| e.into_inner()).take());
    if joined_panic && o.worker_err.is_none() {
        o.worker_err = Some("변환 스레드 패닉".into());
    }
    o.peak_buffers = allocated.load(Ordering::SeqCst).min(max_buffers);
    finish(enc, total_frames, o)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ffmpeg::{ffmpeg_bin, WHITELIST};

    /// 별도 스레드에서 돌리고 20초 안에 끝나지 않으면 실패한다(실제 행이 나도 시험이 멈추지 않는다).
    fn within_20s<T: Send + 'static>(name: &str, f: impl FnOnce() -> T + Send + 'static) -> T {
        within_secs(name, 20, f)
    }

    fn within_secs<T: Send + 'static>(name: &str, secs: u64, f: impl FnOnce() -> T + Send + 'static) -> T {
        let (tx, rx) = std::sync::mpsc::channel();
        thread::spawn(move || {
            let _ = tx.send(f());
        });
        match rx.recv_timeout(Duration::from_secs(secs)) {
            Ok(v) => v,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => panic!("{name}: {secs}초 안에 끝나지 않음(데드락)"),
            Err(e) => panic!("{name}: 시험 스레드가 패닉함 ({e})"),
        }
    }

    fn ff(extra: &[&str]) -> Command {
        let mut c = Command::new(ffmpeg_bin());
        c.args(["-hide_banner", "-nostdin"]).args(WHITELIST);
        c.args(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "64x64", "-framerate", "30", "-i", "pipe:0"]);
        c.args(extra);
        c
    }

    #[test]
    fn ring_keeps_only_last_64kb() {
        let data: Vec<u8> = (0..200_000u32).map(|i| (i % 251) as u8).collect();
        let t = drain_ring(&data[..], STDERR_RING);
        assert_eq!(t.total, 200_000);
        assert_eq!(t.tail.len(), STDERR_RING);
        assert_eq!(&t.tail[..], &data[200_000 - STDERR_RING..]);
    }

    #[test]
    fn encoder_failure_returns_stderr_tail_without_deadlock() {
        let err = within_20s("encoder_failure", || {
            let cmd = ff(&["-c:v", "no_such_encoder_synk", "-f", "null", "-"]);
            run_pipe(cmd, 64 * 64 * 3, 100_000, |_, b| {
                b.fill(9);
                Ok(())
            })
            .unwrap_err()
        });
        assert!(err.contains("no_such_encoder_synk"), "stderr 꼬리 누락: {err}");
        assert!(err.contains("stdin") || err.contains("비정상"), "{err}");
    }

    #[test]
    fn writer_restores_frame_order() {
        // 쓰기 스레드 순서 복원을 실제 바이트로 확인: rawvideo → framemd5 로 프레임별 첫 바이트가 0,1,2… 인지 본다.
        let dir = std::env::temp_dir().join(format!("synk-radio-order-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("order.txt");
        let mut c = Command::new(ffmpeg_bin());
        c.args(["-hide_banner", "-nostdin", "-y", "-loglevel", "error"]).args(WHITELIST);
        c.args(["-f", "rawvideo", "-pix_fmt", "gray", "-s", "16x16", "-framerate", "30", "-i", "pipe:0", "-f", "rawvideo"]);
        c.arg(&out);
        within_20s("writer_restores_frame_order", move || {
            run_pipe_staged(c, 256, 40, 4, |f| Ok(f as u8), |v: u8, b: &mut [u8]| {
                std::thread::sleep(Duration::from_millis(((40 - v as u64) % 5) * 2));
                b.fill(v);
            })
        })
        .unwrap();
        let bytes = std::fs::read(&out).unwrap();
        let firsts: Vec<u8> = bytes.chunks(256).map(|c| c[0]).collect();
        assert_eq!(firsts, (0..40u8).collect::<Vec<_>>());
    }

    #[test]
    fn heavy_stderr_is_drained_and_backpressure_bounds_buffers() {
        // -debug_ts 로 프레임마다 stderr 를 쏟게 해 64KB 파이프 버퍼를 넘긴다.
        let cmd = ff(&["-loglevel", "debug", "-debug_ts", "-f", "null", "-"]);
        let t0 = Instant::now();
        let st = within_secs("heavy_stderr", 60, move || {
            run_pipe(cmd, 64 * 64 * 3, 1500, |f, b| {
                b.fill((f % 255) as u8);
                Ok(())
            })
        })
        .unwrap();
        assert!(t0.elapsed() < Duration::from_secs(60));
        assert_eq!(st.frames_written, 1500);
        assert!(st.stderr_total > STDERR_RING as u64, "stderr 총량 {}", st.stderr_total);
        assert!(st.stderr_tail.len() <= STDERR_RING);
        assert!(st.peak_buffers <= CHANNEL_CAP + 2);
    }

    #[test]
    fn staged_pipe_keeps_order_and_reports_encoder_failure() {
        // 정상: 생성 → 변환 → 쓰기 순서가 보존되어 프레임 수가 맞는다.
        // 작업자 4명이 순서 없이 끝내도(일부러 지연) 쓰기 스레드가 0,1,2… 순서로 복원한다.
        within_20s("staged_ok", || {
            let (seen_tx, seen_rx) = std::sync::mpsc::channel::<u8>();
            let seen_tx = std::sync::Mutex::new(seen_tx);
            let st = run_pipe_staged(ff(&["-f", "null", "-"]), 64 * 64 * 3, 300, 4, |f| Ok(f as u8), move |v: u8, b: &mut [u8]| {
                if v.is_multiple_of(7) {
                    std::thread::sleep(Duration::from_millis(3));
                }
                b.fill(v);
                let _ = seen_tx.lock().unwrap().send(v);
            })
            .unwrap();
            assert_eq!(st.frames_written, 300);
            assert!(st.peak_buffers <= CHANNEL_CAP + 2 + 4);
            assert_eq!(seen_rx.try_iter().count(), 300);
        });
        // 실패: 인코더가 죽으면 데드락 없이 stderr 꼬리와 함께 오류.
        let err = within_20s("staged_encoder_failure", || {
            run_pipe_staged(
                ff(&["-c:v", "no_such_encoder_synk", "-f", "null", "-"]),
                64 * 64 * 3,
                100_000,
                3,
                |f| Ok(f as u8),
                |v: u8, b: &mut [u8]| b.fill(v),
            )
            .unwrap_err()
        });
        assert!(err.contains("no_such_encoder_synk"), "{err}");
    }

    #[test]
    fn staged_pipe_producer_error_kills_encoder_without_deadlock() {
        let err = within_20s("staged_producer_error", || {
            run_pipe_staged(
                ff(&["-f", "null", "-"]),
                64 * 64 * 3,
                100_000,
                3,
                |f| if f == 50 { Err("일부러".to_string()) } else { Ok(f as u8) },
                |v: u8, b: &mut [u8]| b.fill(v),
            )
            .unwrap_err()
        });
        assert!(err.contains("일부러"), "{err}");
    }

    #[test]
    fn staged_pipe_worker_panic_aborts_without_deadlock() {
        // 작업자 3명 · 30프레임 중 0번 변환이 패닉하면 쓰기 스레드는 0번을 영원히 기다리던 예전과 달리 즉시 중단한다.
        let t0 = Instant::now();
        let err = within_20s("staged_worker_panic", || {
            run_pipe_staged(ff(&["-f", "null", "-"]), 64 * 64 * 3, 30, 3, |f| Ok(f as u8), |v: u8, b: &mut [u8]| {
                if v == 0 {
                    std::thread::sleep(Duration::from_millis(20)); // 다른 작업자가 1, 2번을 먼저 끝내게 한다
                    panic!("boom");
                }
                b.fill(v);
            })
            .unwrap_err()
        });
        assert!(t0.elapsed() < Duration::from_secs(10), "중단이 느림 {:?}", t0.elapsed());
        assert!(err.contains("boom") && err.contains("패닉"), "{err}");
    }

    #[test]
    fn staged_pipe_worker_panic_with_stalled_encoder_does_not_deadlock() {
        // 인코더가 stdin을 전혀 읽지 않아 쓰기 스레드가 1MB 프레임의 write_all에 막히고 쓰기 채널이 찬 뒤 변환이 패닉한다.
        let t0 = Instant::now();
        let err = within_secs("stalled_encoder_panic", 5, || {
            let mut cmd = Command::new("node");
            cmd.args(["-e", "setTimeout(() => {}, 10000)"]);
            let bad = CHANNEL_CAP as u8;
            run_pipe_staged(cmd, 1 << 20, 200, 3, |f| Ok(f as u8), move |v: u8, b: &mut [u8]| {
                if v == bad {
                    std::thread::sleep(Duration::from_millis(500)); // 그 사이 쓰기 채널이 다 찬다
                    panic!("stall-boom");
                }
                b.fill(v);
            })
            .unwrap_err()
        });
        assert!(t0.elapsed() < Duration::from_secs(5), "중단이 느림 {:?}", t0.elapsed());
        assert!(err.contains("stall-boom") && err.contains("패닉"), "{err}");
    }

    #[test]
    fn writer_exits_on_abort_flag_even_when_queue_full() {
        // 0번이 오지 않아 1..=CAP번이 보류되고 쓰기 큐도 가득 차 Abort를 넣을 수 없는 상태: 깃발만으로 빠져나와야 한다.
        let t0 = Instant::now();
        let res = within_secs("writer_abort_flag", 5, || {
            let (tx, rx) = sync_channel::<WriterMsg>(CHANNEL_CAP);
            let (ret_tx, ret_rx) = channel::<Vec<u8>>();
            let aborted = Arc::new(AtomicBool::new(false));
            let flag = aborted.clone();
            let h = thread::spawn(move || writer_loop(rx, Vec::<u8>::new(), ret_tx, &flag));
            for i in 1..=(2 * CHANNEL_CAP as u64) {
                tx.send(WriterMsg::Frame(i, vec![0u8; 4])).unwrap();
            }
            // Abort 메시지는 보내지 않고(큐가 차서 못 넣은 경우와 같다) 송신단도 쥔 채 깃발만 세운다.
            aborted.store(true, Ordering::SeqCst);
            let r = h.join().unwrap();
            // 반환 송신단이 버려져 버퍼를 기다리던 쪽이 풀린다.
            assert!(ret_rx.recv().is_err());
            drop(tx);
            r
        });
        assert!(res.is_err(), "중단 깃발에 오류로 끝나야 함");
        assert!(t0.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn staged_pipe_first_frame_panic_with_full_pending_returns_within_5s() {
        // 작업자 3명: 0번이 늦게 패닉하는 동안 나머지가 보류와 쓰기 큐를 채워도 5초 안에 패닉 오류로 끝난다.
        let t0 = Instant::now();
        let err = within_secs("first_frame_panic_full", 5, || {
            run_pipe_staged(ff(&["-f", "null", "-"]), 64 * 64 * 3, 500, 3, |f| Ok(f as u8), |v: u8, b: &mut [u8]| {
                if v == 0 {
                    std::thread::sleep(Duration::from_millis(400)); // 그 사이 1번 이후가 버퍼를 다 쓴다
                    panic!("first-boom");
                }
                b.fill(v);
            })
            .unwrap_err()
        });
        assert!(t0.elapsed() < Duration::from_secs(5), "중단이 느림 {:?}", t0.elapsed());
        assert!(err.contains("first-boom") && err.contains("패닉"), "{err}");
    }

    #[test]
    fn oversized_worker_count_is_clamped() {
        assert_eq!(clamp_workers(0), 1);
        assert_eq!(clamp_workers(1_000_000), MAX_CONVERT_WORKERS);
        let st = within_20s("clamped_workers", || {
            run_pipe_staged(ff(&["-f", "null", "-"]), 64 * 64 * 3, 1, 1_000_000, |f| Ok(f as u8), |v: u8, b: &mut [u8]| b.fill(v)).unwrap()
        });
        assert_eq!(st.frames_written, 1);
        assert!(st.peak_buffers <= CHANNEL_CAP + 2 + MAX_CONVERT_WORKERS);
    }

    #[test]
    fn producer_error_kills_encoder_and_reports() {
        let cmd = ff(&["-f", "null", "-"]);
        let err = within_20s("producer_error", move || run_pipe(cmd, 64 * 64 * 3, 1000, |f, _| if f == 10 { Err("일부러".into()) } else { Ok(()) }))
            .unwrap_err();
        assert!(err.contains("일부러"));
    }
}
