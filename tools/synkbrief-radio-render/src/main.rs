//! synk-radio-render --manifest <render_manifest.json> [--out <out.mp4>] [--encoder auto|nvenc|x264]
//!                   [--preview-frames <dir>] [--skip-ffprobe]
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};
use std::time::Instant;
use synk_radio_render::{ffmpeg, manifest, pipe, render, text, wav, yuv};

struct Args {
    manifest: PathBuf,
    out: Option<PathBuf>,
    encoder: String,
    preview: Option<PathBuf>,
    skip_probe: bool,
    pipe_format: String,
}

fn parse_args() -> Result<Args, String> {
    let mut it = std::env::args().skip(1);
    let mut a = Args { manifest: PathBuf::new(), out: None, encoder: "auto".into(), preview: None, skip_probe: false, pipe_format: "yuv420p".into() };
    let mut have_manifest = false;
    while let Some(k) = it.next() {
        let mut val = |name: &str| it.next().ok_or(format!("{name} 값이 없습니다"));
        match k.as_str() {
            "--manifest" => {
                a.manifest = PathBuf::from(val("--manifest")?);
                have_manifest = true;
            }
            "--out" => a.out = Some(PathBuf::from(val("--out")?)),
            "--encoder" => a.encoder = val("--encoder")?,
            "--preview-frames" => a.preview = Some(PathBuf::from(val("--preview-frames")?)),
            "--skip-ffprobe" => a.skip_probe = true,
            "--pipe-format" => a.pipe_format = val("--pipe-format")?,
            "-h" | "--help" => {
                return Err("사용법: synk-radio-render --manifest <json> [--out <mp4>] [--encoder auto|nvenc|x264] [--preview-frames <dir>] [--skip-ffprobe] [--pipe-format yuv420p|rgb24]".into())
            }
            other => return Err(format!("알 수 없는 인자: {other}")),
        }
    }
    if !have_manifest {
        return Err("--manifest 가 필요합니다".into());
    }
    Ok(a)
}

fn peak_rss_mb() -> Option<f64> {
    #[cfg(windows)]
    {
        #[repr(C)]
        struct Pmc {
            cb: u32,
            page_fault_count: u32,
            peak_working_set_size: usize,
            working_set_size: usize,
            q1: usize,
            q2: usize,
            q3: usize,
            q4: usize,
            pagefile_usage: usize,
            peak_pagefile_usage: usize,
        }
        extern "system" {
            fn GetCurrentProcess() -> isize;
            fn K32GetProcessMemoryInfo(h: isize, p: *mut Pmc, cb: u32) -> i32;
        }
        let mut p: Pmc = unsafe { std::mem::zeroed() };
        p.cb = std::mem::size_of::<Pmc>() as u32;
        let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut p, p.cb) };
        if ok != 0 {
            return Some(p.peak_working_set_size as f64 / 1048576.0);
        }
        None
    }
    #[cfg(not(windows))]
    {
        let s = std::fs::read_to_string("/proc/self/status").ok()?;
        let l = s.lines().find(|l| l.starts_with("VmHWM:"))?;
        let kb: f64 = l.split_whitespace().nth(1)?.parse().ok()?;
        Some(kb / 1024.0)
    }
}

/// 같은 폴더의 임시 MP4. commit 전에 버려지면(오류 · 검증 실패) 지워져 기존 출력은 그대로 남는다.
struct Staging {
    path: PathBuf,
    armed: bool,
}

/// 최종 출력과 같은 폴더의 짧은 고정 형식 임시 이름(사용자 파일명 길이와 무관하게 ~40자).
fn staging_path(out: &Path) -> PathBuf {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let name = format!(".synk-radio-tmp-{}-{nanos}.mp4", std::process::id());
    match out.parent() {
        Some(d) => d.join(name),
        None => PathBuf::from(name),
    }
}

/// 임시 파일을 최종 출력으로 한 번에 바꿔 넣는다(Windows도 대상이 있으면 교체).
/// 실패하면 기존 출력은 절대 지우지 않고 그대로 둔 채 오류를 낸다(임시 파일 정리는 호출 쪽 몫).
fn replace_output(staging: &Path, out: &Path) -> Result<(), String> {
    std::fs::rename(staging, out).map_err(|e| format!("최종 MP4 교체 실패(기존 파일 보존): {} → {}: {e}", staging.display(), out.display()))
}

impl Staging {
    fn new(out: &Path) -> Result<Staging, String> {
        let path = staging_path(out);
        if path.exists() {
            return Err(format!("임시 출력 파일이 이미 있습니다: {}", path.display()));
        }
        Ok(Staging { path, armed: true })
    }

    /// 교체에 실패하면 Drop이 임시 파일만 지우고 기존 출력은 보존된다.
    fn commit(mut self, out: &Path) -> Result<(), String> {
        replace_output(&self.path, out)?;
        self.armed = false;
        Ok(())
    }
}

/// 우리가 create_new로 직접 만든 임시 파일만 지우는 가드(남이 먼저 만든 같은 이름 파일은 건드리지 않는다).
struct OwnedTemp {
    path: PathBuf,
    armed: bool,
}

impl Drop for OwnedTemp {
    fn drop(&mut self) {
        if self.armed {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

/// 같은 이름 충돌 때 새 이름으로 다시 시도하는 최대 횟수.
const PREVIEW_TMP_TRIES: u64 = 64;

/// 미리보기 PNG를 같은 폴더의 새 임시 파일(create_new)에 쓴 뒤 디렉터리 항목째 rename으로 바꿔 넣는다.
/// 기존 경로가 심볼릭 링크나 하드 링크여도 그 대상(원본)은 건드리지 않는다.
/// 임시 이름이 이미 있으면(AlreadyExists) 그 파일은 우리 것이 아니므로 지우지 않고 번호를 올려 다시 시도한다.
fn save_preview_atomic(dir: &Path, p: &Path, rgb: &[u8], w: u32, h: u32, seq: u64) -> Result<(), String> {
    use image::ImageEncoder;
    let mut opened = None;
    for k in 0..PREVIEW_TMP_TRIES {
        let tmp = dir.join(format!(".synk-prev-{}-{}.png", std::process::id(), seq.wrapping_add(k)));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Ok(f) => {
                opened = Some((f, tmp));
                break;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("미리보기 임시 파일 생성 실패 {}: {e}", tmp.display())),
        }
    }
    let Some((f, tmp)) = opened else {
        return Err(format!("미리보기 임시 파일 이름이 {PREVIEW_TMP_TRIES}번 모두 이미 있습니다: {}", dir.display()));
    };
    // 핸들을 얻은 뒤에만 정리 가드를 건다.
    let mut guard = OwnedTemp { path: tmp, armed: true };
    let mut bw = std::io::BufWriter::new(f);
    image::codecs::png::PngEncoder::new(&mut bw).write_image(rgb, w, h, image::ExtendedColorType::Rgb8).map_err(|e| e.to_string())?;
    let f = bw.into_inner().map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())?;
    drop(f);
    std::fs::rename(&guard.path, p).map_err(|e| format!("미리보기 교체 실패 {}: {e}", p.display()))?;
    guard.armed = false;
    Ok(())
}

/// 실제 로컬 폴더를 정규 경로로 고정하고, Windows에서는 삭제·이동 공유를 뺀 디렉터리 핸들을 열어
/// 렌더가 끝날 때까지 그 폴더나 상위 폴더를 옮겨 UNC 링크로 바꿔 끼우는 경쟁을 막는다.
struct PinnedDir {
    path: PathBuf,
    #[cfg(windows)]
    _hold: std::fs::File,
}

#[cfg(windows)]
fn final_path_of_handle(f: &std::fs::File) -> Result<PathBuf, String> {
    use std::os::windows::ffi::OsStringExt;
    use std::os::windows::io::AsRawHandle;
    extern "system" {
        fn GetFinalPathNameByHandleW(h: isize, buf: *mut u16, len: u32, flags: u32) -> u32;
    }
    let h = f.as_raw_handle() as isize;
    let need = unsafe { GetFinalPathNameByHandleW(h, std::ptr::null_mut(), 0, 0) };
    if need == 0 {
        return Err(format!("핸들 실제 경로 조회 실패: {}", std::io::Error::last_os_error()));
    }
    let mut buf = vec![0u16; need as usize];
    let got = unsafe { GetFinalPathNameByHandleW(h, buf.as_mut_ptr(), need, 0) };
    if got == 0 || got >= need {
        return Err(format!("핸들 실제 경로 읽기 실패: {}", std::io::Error::last_os_error()));
    }
    Ok(PathBuf::from(std::ffi::OsString::from_wide(&buf[..got as usize])))
}

/// 폴더를 만든 뒤 실제 정규 경로로 고정하고, 그 경로가 로컬 디스크인지 다시 확인한다.
/// Windows에서는 핸들을 먼저 열어(FILE_SHARE_DELETE 제외) 잠근 뒤 그 핸들의 실제 최종 경로를 검증하므로
/// 검사 뒤 폴더를 옮겨 UNC 링크로 바꾸는 TOCTOU 틈이 없다.
fn pin_local_dir(d: &Path, what: &str) -> Result<PinnedDir, String> {
    std::fs::create_dir_all(d).map_err(|e| format!("{what} 폴더 생성 실패 {}: {e}", d.display()))?;
    #[cfg(windows)]
    let (c, hold) = {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        // FILE_LIST_DIRECTORY(read) + FILE_SHARE_READ(1)|FILE_SHARE_WRITE(2), FILE_SHARE_DELETE(4) 제외 → 렌더 중 폴더/상위 이동·삭제 차단.
        let hold = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1 | 2)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(d)
            .map_err(|e| format!("{what} 폴더 잠금 실패 {}: {e}", d.display()))?;
        let c = final_path_of_handle(&hold).map_err(|e| format!("{what} 폴더의 실제 위치 확인 실패 {}: {e}", d.display()))?;
        (c, hold)
    };
    #[cfg(not(windows))]
    let c = std::fs::canonicalize(d).map_err(|e| format!("{what} 폴더의 실제 위치 확인 실패 {}: {e}", d.display()))?;
    manifest::reject_remote_or_unc(&c.to_string_lossy(), &c).map_err(|e| format!("{what} 경로 오류: {e}"))?;
    // 로컬 디스크 verbatim(\\?\C:\…)은 짧고 끝점/공백 세그먼트가 없을 때만 일반 형태로 돌려 FFmpeg · 보고에 쓴다.
    let s = c.to_string_lossy();
    let b = s.as_bytes();
    let has_trailing_dot_or_space = s[4.min(s.len())..].split(['\\', '/']).any(|seg| seg.ends_with('.') || seg.ends_with(' '));
    let path = if s.starts_with(r"\\?\") && b.len() >= 6 && b[4].is_ascii_alphabetic() && b[5] == b':' && s.len() < 240 && !has_trailing_dot_or_space {
        PathBuf::from(&s[4..])
    } else {
        c
    };
    Ok(PinnedDir {
        path,
        #[cfg(windows)]
        _hold: hold,
    })
}

impl Drop for Staging {
    fn drop(&mut self) {
        if self.armed {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

fn round(v: f64, d: i32) -> f64 {
    let m = 10f64.powi(d);
    (v * m).round() / m
}

fn run() -> Result<(serde_json::Value, bool), String> {
    let args = parse_args()?;
    let t0 = Instant::now();
    manifest::reject_remote_or_unc(&args.manifest.to_string_lossy(), &args.manifest).map_err(|e| format!("--manifest 경로 오류: {e}"))?;
    let m = manifest::Manifest::from_file(&args.manifest)?;
    let base = std::path::absolute(&args.manifest)
        .map_err(|e| e.to_string())?
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();

    // 1) 단일 진실 소스: WAV 샘플 수 → 프레임 수
    let wav_path = manifest::validate_local_path(&m.audio_wav_path, &base).map_err(|e| format!("오디오 WAV 경로 오류: {e}"))?;
    let info = wav::read_wav_info(&wav_path)?;
    let frames = wav::frame_count(info.total_samples);
    if frames == 0 {
        return Err("오디오가 비어 있습니다(프레임 0)".into());
    }
    let wave = wav::waveform_from_file(&wav_path, &info, frames)?;

    // 2) 계획(검증 · 클램핑 · 타임라인)
    let plan = manifest::plan(&m, &base, frames)?;
    for w in &plan.warnings {
        eprintln!("[경고] {w}");
    }
    let font_paths = m.font_paths(&base)?;
    let fonts = text::FontSet::load(&font_paths, std::slice::from_ref(&base))?;
    for w in &fonts.warnings {
        eprintln!("[경고] 폰트: {w}");
    }
    let font_sources = fonts.sources.clone();
    let out = match (&args.out, &m.output_path) {
        (Some(o), _) => {
            let cwd = std::env::current_dir().map_err(|e| e.to_string())?;
            manifest::validate_output_path(&o.to_string_lossy(), &cwd).map_err(|e| format!("--out 경로 오류: {e}"))?
        }
        (None, Some(o)) => manifest::validate_output_path(o, &base).map_err(|e| format!("outputPath 오류: {e}"))?,
        _ => return Err("출력 경로가 없습니다(--out 또는 outputPath)".into()),
    };
    let preview_dir: Option<PathBuf> = match &args.preview {
        Some(d) => {
            let cwd = std::env::current_dir().map_err(|e| e.to_string())?;
            Some(manifest::validate_output_path(&d.to_string_lossy(), &cwd).map_err(|e| format!("--preview-frames 경로 오류: {e}"))?)
        }
        None => None,
    };
    // 출력·미리보기 폴더를 충돌 검사보다 먼저 실제 로컬 정규 경로로 고정(Windows는 폴더 핸들 잠금)해
    // 검사 뒤 링크 변경으로 다른 폴더의 원본 PNG나 UNC 공유를 덮어쓰는 틈을 막는다.
    let (out, _out_dir_pin) = {
        let parent = out.parent().filter(|d| !d.as_os_str().is_empty()).map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
        let name = out.file_name().ok_or_else(|| format!("출력 파일 이름이 없습니다: {}", out.display()))?.to_os_string();
        let pinned = pin_local_dir(&parent, "출력")?;
        let full = pinned.path.join(name);
        (full, pinned)
    };
    let preview_dir_pin: Option<PinnedDir> = match &preview_dir {
        Some(d) => Some(pin_local_dir(d, "미리보기")?),
        None => None,
    };
    let preview_dir: Option<PathBuf> = preview_dir_pin.as_ref().map(|p| p.path.clone());
    // 인코더를 띄우기 전에 최종 출력과 모든 예정 미리보기 PNG가 입력(큐 시트 원본 전량 · 실제로 연 글꼴 · 명세 · WAV,
    // 하드 링크 포함)을 덮어쓰지 않는지 확인한다.
    let mut inputs = manifest::protected_inputs(&m, &base, &args.manifest, &wav_path, &fonts.opened_paths)?;
    inputs.extend([&font_paths.bold, &font_paths.semi, &font_paths.regular, &font_paths.mono].into_iter().flatten().cloned());
    let planned_previews: Vec<PathBuf> = match &preview_dir {
        Some(d) => plan.preview_frames.iter().map(|&f| manifest::preview_path(d, f)).collect(),
        None => Vec::new(),
    };
    // 예정된 개별 PNG가 UNC를 가리키는 기존 링크면 사전에 막는다.
    for p in &planned_previews {
        manifest::reject_remote_or_unc(&p.to_string_lossy(), p).map_err(|e| format!("미리보기 경로 오류: {e}"))?;
    }
    manifest::ensure_outputs_distinct(&out, &planned_previews, &inputs)?;
    // FFmpeg는 같은 폴더의 임시 파일에 쓰고, 검증을 모두 통과했을 때만 최종 출력으로 바꿔 넣는다.
    let staging = Staging::new(&out)?;
    let enc = ffmpeg::detect_encoder(&args.encoder)?;
    let mode = plan.mode;
    let preview_frames = plan.preview_frames.clone();
    let cues_report: Vec<serde_json::Value> = plan
        .cues
        .iter()
        .map(|c| serde_json::json!({ "id": c.id, "tier": c.tier, "startSec": c.start_frame as f64 / 30.0, "durationSec": c.frames() as f64 / 30.0 }))
        .collect();
    let warnings = plan.warnings.clone();
    let mut r = render::Renderer::new(plan, fonts, wave)?;
    let (w, h) = (r.w, r.h);

    // 3) 렌더 → rawvideo 파이프 → FFmpeg
    let pix = ffmpeg::PipeFormat::parse(&args.pipe_format)?;
    let enc_args = ffmpeg::build_encode_args(w, h, &wav_path, &staging.path, enc, pix);
    r.yuv_threads = std::env::var("SYNK_YUV_THREADS").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
    if !ffmpeg::every_input_whitelisted(&enc_args) {
        return Err("내부 오류: FFmpeg 입력에 -protocol_whitelist file,pipe 가 빠졌습니다".into());
    }
    let pipe_frame_bytes = match pix {
        ffmpeg::PipeFormat::Yuv420p => yuv::yuv420_len(w, h),
        ffmpeg::PipeFormat::Rgb24 => r.frame_bytes(),
    };
    let mut cmd = Command::new(ffmpeg::ffmpeg_bin());
    cmd.args(&enc_args);
    let t_render = Instant::now();
    let mut previews: Vec<String> = Vec::new();
    let mut preview_seq = 0u64;
    let mut save_preview = |f: u64, rgb: &[u8]| -> Result<(), String> {
        if let Some(d) = &preview_dir {
            if preview_frames.binary_search(&f).is_ok() {
                let p = manifest::preview_path(d, f);
                preview_seq += 1;
                save_preview_atomic(d, &p, rgb, w as u32, h as u32, preview_seq)?;
                previews.push(p.display().to_string());
            }
        }
        Ok(())
    };
    let stats = match pix {
        ffmpeg::PipeFormat::Rgb24 => pipe::run_pipe(cmd, pipe_frame_bytes, frames, |f, buf| {
            r.render_frame(f, buf)?;
            save_preview(f, buf)
        })?,
        ffmpeg::PipeFormat::Yuv420p => {
            // 3단: 합성(이 스레드) → BT.709 변환(dirty rect만) → stdin 쓰기. RGB 작업 버퍼는 재활용한다.
            let rgb_bytes = r.frame_bytes();
            let (rgb_ret_tx, rgb_ret_rx) = std::sync::mpsc::channel::<Vec<u8>>();
            let rgb_ret_tx = std::sync::Mutex::new(rgb_ret_tx);
            let workers = pipe::clamp_workers(
                std::env::var("SYNK_CONVERT_WORKERS").ok().and_then(|v| v.trim().parse().ok()).unwrap_or(pipe::CONVERT_WORKERS),
            );
            let max_rgb = pipe::JOB_CAP + workers + 2;
            let mut rgb_alloc = 0usize;
            pipe::run_pipe_staged(
                cmd,
                pipe_frame_bytes,
                frames,
                workers,
                |f| {
                    let mut rgb = match rgb_ret_rx.try_recv() {
                        Ok(b) => b,
                        Err(_) if rgb_alloc < max_rgb => {
                            rgb_alloc += 1;
                            vec![0u8; rgb_bytes]
                        }
                        Err(_) => rgb_ret_rx.recv().map_err(|_| "변환 단계가 끝났습니다".to_string())?,
                    };
                    let parts = r.render_frame_job(f, &mut rgb)?;
                    save_preview(f, &rgb)?;
                    Ok((rgb, parts))
                },
                move |(rgb, parts): (Vec<u8>, render::YuvJobParts), out: &mut [u8]| {
                    render::Renderer::compose_yuv(&rgb, w, h, &parts, out);
                    let _ = rgb_ret_tx.lock().unwrap().send(rgb);
                },
            )?
        }
    };
    // 마지막 큐의 B-roll 디코더까지 닫으며 그 전에 난 디코딩 오류를 확인한다.
    r.finish()?;
    let elapsed = t_render.elapsed().as_secs_f64();
    let fps = frames as f64 / elapsed;

    // 4) 드리프트 검증
    let mut report = serde_json::json!({
        "ok": true,
        "mode": mode.label(),
        "width": w, "height": h,
        "frames": stats.frames_written,
        "audioSamples": info.total_samples,
        "elapsedSec": round(elapsed, 3),
        "fps": round(fps, 1),
        "projected45MinSec": round(81_000.0 / fps, 1),
        "encoder": enc.name(),
        "pipeFormat": pix.name(),
        "baseBuilds": r.base_builds,
        "produceSec": round(stats.produce_sec, 3),
        "backpressureWaitSec": round(stats.send_wait_sec, 3),
        "convertSec": round(stats.convert_sec, 3),
        "peakRssMb": peak_rss_mb().map(|v| round(v, 1)),
        "fonts": font_sources,
        "cues": cues_report,
        "warnings": warnings,
        "previews": previews,
        "output": out.display().to_string(),
    });
    let mut ok = true;
    if !args.skip_probe {
        let p = ffmpeg::ffprobe(&staging.path)?;
        let drift = p.drift_ms();
        report["videoSec"] = serde_json::json!(p.video_sec);
        report["audioSec"] = serde_json::json!(p.audio_sec);
        report["driftMs"] = serde_json::json!(round(drift, 2));
        report["probe"] = serde_json::json!({ "width": p.width, "height": p.height, "fps": p.fps, "nbFrames": p.nb_frames });
        report["probe"]["hasVideo"] = serde_json::json!(p.has_video);
        report["probe"]["hasAudio"] = serde_json::json!(p.has_audio);
        if let Err(e) = p.verdict(frames) {
            ok = false;
            report["ok"] = serde_json::json!(false);
            report["error"] = serde_json::json!(e);
        }
    }
    // 검증을 모두 통과했을 때만 기존 출력을 원자적으로 교체한다. 실패하면 Drop이 임시 파일만 지운다.
    if ok {
        staging.commit(&out)?;
    }
    report["totalSec"] = serde_json::json!(round(t0.elapsed().as_secs_f64(), 3));
    Ok((report, ok))
}

mod dsp;

fn main() -> ExitCode {
    if let Some(cmd) = std::env::args().nth(1).filter(|c| dsp::COMMANDS.contains(&c.as_str())) {
        return match dsp::run(&cmd) {
            Ok(result) => { println!("{result}"); ExitCode::SUCCESS }
            Err(e) => { eprintln!("{e}"); ExitCode::FAILURE }
        };
    }
    match run() {
        Ok((report, ok)) => {
            println!("{}", serde_json::to_string_pretty(&report).unwrap());
            if ok {
                ExitCode::SUCCESS
            } else {
                eprintln!("[오류] {}", report["error"]);
                ExitCode::from(3)
            }
        }
        Err(e) => {
            eprintln!("[오류] {e}");
            println!("{}", serde_json::json!({ "ok": false, "error": e }));
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("synk-radio-main-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn staging_name_is_short_even_for_240_char_output() {
        let d = tmpdir("longname");
        let out = d.join(format!("{}.mp4", "a".repeat(240)));
        let st = staging_path(&out);
        assert_eq!(st.parent(), out.parent());
        let n = st.file_name().unwrap().len();
        assert!(n <= 64, "임시 파일명 {n}바이트");
        // 실제로 만들 수 있는지도 확인한다(255자 한도 안).
        std::fs::write(&st, b"x").unwrap();
        std::fs::remove_file(&st).unwrap();
    }

    /// 다른 프로세스가 임시 MP4의 삭제 공유를 막으면 교체는 실패하되 기존 out.mp4는 그대로 남는다.
    #[cfg(windows)]
    #[test]
    fn failed_replace_keeps_existing_output() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = tmpdir("replace");
        let out = d.join("out.mp4");
        std::fs::write(&out, b"OLD-COMPLETE-MP4").unwrap();
        let st = Staging::new(&out).unwrap();
        std::fs::write(&st.path, b"NEW").unwrap();
        let hold = std::fs::OpenOptions::new().read(true).share_mode(1).open(&st.path).unwrap();
        let e = replace_output(&st.path, &out).unwrap_err();
        assert!(e.contains("기존 파일 보존"), "{e}");
        assert_eq!(std::fs::read(&out).unwrap(), b"OLD-COMPLETE-MP4");
        let staged = st.path.clone();
        assert!(st.commit(&out).is_err());
        assert_eq!(std::fs::read(&out).unwrap(), b"OLD-COMPLETE-MP4", "교체 실패에 기존 출력이 바뀜");
        drop(hold);
        let _ = std::fs::remove_file(&staged);
        // 막힘이 풀리면 정상 교체된다.
        let st = Staging::new(&out).unwrap();
        std::fs::write(&st.path, b"NEW").unwrap();
        st.commit(&out).unwrap();
        assert_eq!(std::fs::read(&out).unwrap(), b"NEW");
    }

    /// 두 미리보기 경로가 원본의 하드 링크여도 원본은 그대로이고 두 PNG는 각자 새 파일이 된다.
    #[test]
    fn preview_save_replaces_entry_not_linked_file() {
        let d = tmpdir("preview");
        let src = d.join("asset.mp4");
        std::fs::write(&src, b"ORIGINAL").unwrap();
        let (p0, p1) = (manifest::preview_path(&d, 0), manifest::preview_path(&d, 30));
        std::fs::hard_link(&src, &p0).unwrap();
        std::fs::hard_link(&src, &p1).unwrap();
        let red = [255u8, 0, 0].repeat(4);
        let blue = [0u8, 0, 255].repeat(4);
        save_preview_atomic(&d, &p0, &red, 2, 2, 1).unwrap();
        save_preview_atomic(&d, &p1, &blue, 2, 2, 2).unwrap();
        assert_eq!(std::fs::read(&src).unwrap(), b"ORIGINAL", "하드 링크 원본을 덮어씀");
        let a = image::open(&p0).unwrap().to_rgb8();
        let b = image::open(&p1).unwrap().to_rgb8();
        assert_eq!(a.get_pixel(0, 0).0, [255, 0, 0]);
        assert_eq!(b.get_pixel(0, 0).0, [0, 0, 255]);
        let left: Vec<_> = std::fs::read_dir(&d).unwrap().filter_map(|e| e.ok()).filter(|e| e.file_name().to_string_lossy().starts_with(".synk-prev-")).collect();
        assert!(left.is_empty(), "임시 PNG가 남음");
    }

    /// 임시 이름(.synk-prev-<pid>-1.png)이 이미 있으면 그 파일은 지우지도 덮지도 않고 다른 이름으로 저장한다.
    #[test]
    fn preview_tmp_collision_keeps_foreign_file() {
        let d = tmpdir("preview-collide");
        let foreign = d.join(format!(".synk-prev-{}-1.png", std::process::id()));
        std::fs::write(&foreign, b"NOT-OURS").unwrap();
        let p = manifest::preview_path(&d, 0);
        let green = [0u8, 255, 0].repeat(4);
        save_preview_atomic(&d, &p, &green, 2, 2, 1).unwrap();
        assert_eq!(std::fs::read(&foreign).unwrap(), b"NOT-OURS", "남의 임시 파일이 지워지거나 바뀜");
        assert_eq!(image::open(&p).unwrap().to_rgb8().get_pixel(1, 1).0, [0, 255, 0]);
        let left: Vec<_> = std::fs::read_dir(&d)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|x| x.file_name().unwrap().to_string_lossy().starts_with(".synk-prev-") && *x != foreign)
            .collect();
        assert!(left.is_empty(), "우리 임시 PNG가 남음: {left:?}");
    }

    #[test]
    fn pinned_dir_is_canonical_local() {
        let d = tmpdir("pin").join("a").join("..").join("b");
        let pin = pin_local_dir(&d, "시험").unwrap();
        assert!(pin.path.is_dir());
        assert!(!pin.path.components().any(|x| matches!(x, std::path::Component::ParentDir)), "{}", pin.path.display());
        assert_eq!(std::fs::canonicalize(&pin.path).unwrap(), std::fs::canonicalize(&d).unwrap());
        #[cfg(windows)]
        {
            let moved = pin.path.with_file_name("b-moved");
            assert!(std::fs::rename(&pin.path, &moved).is_err(), "고정 핸들이 살아 있는 동안 폴더 이동이 막혀야 함");
            let p = pin.path.clone();
            drop(pin);
            std::fs::rename(&p, &moved).unwrap();
            std::fs::remove_dir_all(&moved).unwrap();
        }
    }
}
