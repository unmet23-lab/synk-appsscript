//! SYNK 영상·오디오 0토큰 검사 Rust + x86_64 SIMD 통합 실행기.
//!
//! 서브커맨드:
//!   synk-media-gate motion-color <영상.mp4> [--컷표 f] [--밖 d] [--json] [--fps 8] [--해상도 160|320] [--플리커fps 60]
//!   synk-media-gate media-fp <영상.mp4> [--no-lufs]
//!   synk-media-gate --simd-info

mod media_fp;
mod motion_color;
mod simd;

use std::process::ExitCode;

fn run_main() -> i32 {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(sub) = args.first().map(String::as_str) else {
        eprintln!("확인 불가: 서브커맨드가 없다 — motion-color | media-fp | --simd-info");
        return 2;
    };

    match sub {
        "motion-color" => match motion_color::run(&args[1..]) {
            Ok(code) => code,
            Err(msg) => {
                eprintln!("확인 불가: {msg}");
                2
            }
        },
        "media-fp" => match media_fp::run(&args[1..]) {
            Ok(code) => code,
            Err(msg) => {
                eprintln!("확인 불가: {msg}");
                2
            }
        },
        "--simd-info" => {
            println!(
                "{{\"simd\":\"{}\",\"hasSimd\":{},\"version\":\"{}\"}}",
                simd::active_simd_level(),
                simd::has_simd(),
                env!("CARGO_PKG_VERSION")
            );
            0
        }
        other => {
            eprintln!("확인 불가: 모르는 서브커맨드 {other} — motion-color | media-fp | --simd-info");
            2
        }
    }
}

fn main() -> ExitCode {
    match std::panic::catch_unwind(run_main) {
        Ok(code) => ExitCode::from((code & 0xFF) as u8),
        Err(payload) => {
            let msg = payload
                .downcast_ref::<&str>()
                .copied()
                .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
                .unwrap_or("알 수 없는 패닉");
            eprintln!("확인 불가: 처리되지 않은 오류 — Panic: {msg}");
            ExitCode::from(2)
        }
    }
}
