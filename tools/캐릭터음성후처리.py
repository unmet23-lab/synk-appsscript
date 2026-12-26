#!/usr/bin/env python3
"""SYNK 오리지널 캐릭터 6종 확정 음성 후처리 도구 (2026-12-09 유호님 확정, 모루는 2026-12-27).

각 캐릭터의 원음 TTS 파일(WAV/MP3)을 정본 사운드 규격으로 일관되게 후처리한다.
- solio  : 준 교관(ElevenLabs v4) 원음 -> 글래스 자비스 AI (4탭 유리구체 공명 + 크리스탈 기동음)
- bito   : 태지(Typecast -26 LUFS) 원음 -> 우주 헬멧 바이저 톤 (바이저 공명 + 8비트 픽셀 기동음)
- mongle : 소진(Typecast -26 LUFS) 원음 -> 무클리핑 선형 증폭(+9dB) + 부드러운 리미터(-1 dBFS)
- yuzu   : 새론(Typecast -26 LUFS) 원음 -> 무클리핑 선형 증폭(+9dB) + 부드러운 리미터(-1 dBFS)
- noya   : 휴린(ElevenLabs v4, speed 1.06) 원음 -> -17 LUFS 벨벳 마스터링 (선택 가속 >= 1.0, 감속 차단)
- moru   : 에드가(ElevenLabs v4) 원음 -> 줄 전체를 한 배율로 -17 LUFS (압축, 울림, 기동음 없음)

사용 예:
  python tools/캐릭터음성후처리.py --캐릭터 솔리오 --입력 raw.wav --출력 solio_line01.mp3
  python tools/캐릭터음성후처리.py --캐릭터 솔리오 --입력 raw2.wav --출력 solio_line02.mp3 --기동음없음
  python tools/캐릭터음성후처리.py --캐릭터 비토 --입력 raw.wav --출력 bito_line01.mp3
  python tools/캐릭터음성후처리.py --목록
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

FFMPEG = os.environ.get("SYNK_FFMPEG_EXE") or "ffmpeg"
TARGET_SR = 48000
CLIP_THRESHOLD = 32766
CLIP_WARN_COUNT = 3

ALIASES = {
    "mongle": "mongle",
    "몽글": "mongle",
    "solio": "solio",
    "솔리오": "solio",
    "noya": "noya",
    "노야": "noya",
    "yuzu": "yuzu",
    "유주": "yuzu",
    "bito": "bito",
    "비토": "bito",
    "moru": "moru",
    "모루": "moru",
}

PROFILES = {
    "mongle": {
        "name": "몽글",
        "en": "MONGLE",
        "dsp": "typecast_clean",
        "summary": "Typecast -26 LUFS 원음 무클리핑 선형 증폭(+9dB) + 부드러운 리미터(-1 dBFS)",
    },
    "solio": {
        "name": "솔리오",
        "en": "SOLIO",
        "dsp": "glass_jarvis",
        "summary": "글래스 자비스 AI (110~8500Hz 투명 EQ + 4탭 유리구체 공명 + 단발 크리스탈 핑)",
    },
    "noya": {
        "name": "노야",
        "en": "NOYA",
        "dsp": "noya_velvet",
        "summary": "ElevenLabs v4 휴린 speed 1.06 원음 -17 LUFS 벨벳 마스터링 (감속 차단)",
    },
    "yuzu": {
        "name": "유주",
        "en": "YUZU",
        "dsp": "typecast_clean",
        "summary": "Typecast -26 LUFS 원음 무클리핑 선형 증폭(+9dB) + 부드러운 리미터(-1 dBFS)",
    },
    "bito": {
        "name": "비토",
        "en": "BITO",
        "dsp": "helmet_visor",
        "summary": "우주 헬멧 바이저 무전 (260~6400Hz 헬멧 EQ + 4ms 바이저 공명 + 8비트 픽셀 2음 기동음)",
    },
    "moru": {
        "name": "모루",
        "en": "MORU",
        "dsp": "moru_plain",
        "summary": "ElevenLabs v4 에드가 원음을 줄 전체 한 배율로 -17 LUFS (머뭇거림과 속삭임의 크기 차이 보존)",
    },
}


def normalize_character(raw: str) -> str:
    key = (raw or "").strip().lower()
    if key in ALIASES:
        return ALIASES[key]
    raise ValueError(f"알 수 없는 캐릭터입니다: {raw!r} (지원: mongle/몽글, solio/솔리오, noya/노야, yuzu/유주, bito/비토, moru/모루)")


def clip_warning(raw_clips: int) -> str | None:
    if raw_clips >= CLIP_WARN_COUNT:
        return f"원음 클리핑 {raw_clips}표본 감지됨, Typecast 요청 시 target_lufs=-26 으로 다시 구우세요."
    return None


def run_ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        [FFMPEG, "-y", "-loglevel", "error", *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg 실행 실패: {proc.stderr.strip()}")


def read_mono_48k(in_path: Path, tmp_dir: Path) -> tuple[int, np.ndarray, int]:
    """모든 채널(모노/스테레오/다채널)을 헤더 없는 PCM으로 풀어 클리핑을 먼저 센 뒤 모노 float64를 반환한다."""
    raw_all = tmp_dir / "in_48k_all.pcm"
    raw_mono = tmp_dir / "in_48k_mono.pcm"
    run_ffmpeg(["-i", str(in_path), "-ar", str(TARGET_SR), "-f", "s16le", "-c:a", "pcm_s16le", str(raw_all)])
    run_ffmpeg(["-i", str(in_path), "-ar", str(TARGET_SR), "-ac", "1", "-f", "s16le", "-c:a", "pcm_s16le", str(raw_mono)])
    all_samples = np.frombuffer(raw_all.read_bytes(), dtype=np.int16)
    mono_samples = np.frombuffer(raw_mono.read_bytes(), dtype=np.int16)
    clipped = int(np.sum(np.abs(all_samples.astype(np.int32)) >= CLIP_THRESHOLD))
    return TARGET_SR, mono_samples.astype(np.float64) / 32768.0, clipped


def verify_non_empty_audio(audio_path: Path, tmp_dir: Path) -> None:
    """출력 파일이 실제로 1표본 이상의 오디오를 담고 있는지 디코드로 확인한다."""
    chk_pcm = tmp_dir / "verify_out.pcm"
    run_ffmpeg(["-i", str(audio_path), "-ar", str(TARGET_SR), "-ac", "1", "-f", "s16le", "-c:a", "pcm_s16le", str(chk_pcm)])
    if chk_pcm.stat().st_size < 2:
        raise RuntimeError("후처리 결과가 비어 있어 출력을 교체하지 않았습니다(입력이 무음 임계치 이하일 수 있습니다).")


def write_wav_s16(samples: np.ndarray, sr: int, out_wav: Path) -> None:
    peak = float(np.max(np.abs(samples))) + 1e-9
    norm = np.clip(samples / peak * 0.85, -1.0, 1.0)
    pcm = (norm * 32767.0).astype(np.int16).tobytes()
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm)


def export_final(in_wav: Path, out_path: Path, tmp_dir: Path, af: str, bitrate: str = "192k") -> None:
    """안전한 배타적 임시 파일로 인코딩·비어 있지 않음 검증·기존 권한 보존 후 원자적 교체한다."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    ext = out_path.suffix.lower()
    if ext not in (".wav", ".mp3"):
        raise ValueError(f"지원하지 않는 출력 확장자입니다: {ext} (.wav 또는 .mp3 사용)")
    staged = tmp_dir / f"final_out{ext}"
    if ext == ".wav":
        run_ffmpeg(["-i", str(in_wav), "-ar", str(TARGET_SR), "-ac", "1", "-af", af, str(staged)])
    else:
        run_ffmpeg(["-i", str(in_wav), "-ar", str(TARGET_SR), "-ac", "1", "-af", af, "-b:a", bitrate, str(staged)])
    verify_non_empty_audio(staged, tmp_dir)

    tmp_target: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=out_path.parent,
            prefix=f".{out_path.name}.",
            suffix=".tmp",
            delete=False,
        ) as nf:
            tmp_target = Path(nf.name)
            with staged.open("rb") as src_f:
                shutil.copyfileobj(src_f, nf)
        if out_path.exists():
            shutil.copymode(out_path, tmp_target)
        os.replace(tmp_target, out_path)
        tmp_target = None
    finally:
        if tmp_target is not None and tmp_target.exists():
            tmp_target.unlink()


def bandpass_fft(x: np.ndarray, sr: int, center_hz: float, q: float) -> np.ndarray:
    n = len(x)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    spec = np.fft.rfft(x)
    bw = center_hz / q
    filt = np.exp(-0.5 * ((freqs - center_hz) / (bw * 0.6)) ** 2)
    return np.fft.irfft(spec * filt, n=n)


def process_solio_glass(in_path: Path, out_path: Path, tmp_dir: Path, include_ping: bool) -> dict:
    sr, x, raw_clips = read_mono_48k(in_path, tmp_dir)
    n = len(x)
    if n == 0:
        raise ValueError("입력 오디오가 비어 있습니다.")

    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    spec = np.fft.rfft(x)
    # 투명 글래스 자비스 EQ: 110Hz 정리, 620Hz 룸 공명 감쇄, 3.4kHz 크리스탈 포커스
    eq = np.clip((freqs - 110.0) / 50.0, 0.0, 1.0) * np.clip((8500.0 - freqs) / 1000.0, 0.0, 1.0)
    eq *= 1.0 - 0.18 * np.exp(-0.5 * ((freqs - 620.0) / 220.0) ** 2)
    eq *= 1.0 + 0.42 * np.exp(-0.5 * ((freqs - 3400.0) / 1400.0) ** 2)
    dry = np.fft.irfft(spec * eq, n=n)

    # 4탭 유리구체 마이크로 공명 (4.2ms, 8.7ms, 13.5ms, 19.2ms)
    y = dry.copy()
    for ms, gain in ((4.2, 0.30), (8.7, 0.22), (13.5, 0.14), (19.2, 0.08)):
        d = int(ms * 0.001 * sr)
        if d < n:
            y[d:] += gain * dry[:-d]

    # 고역대 미세 글래스 하모닉 셔머
    hi = bandpass_fft(dry, sr, 3000.0, 1.4)
    y += 0.16 * np.tanh(hi * 3.0)

    if include_ping:
        pad = int(0.15 * sr)
        tp = np.arange(pad, dtype=np.float64) / sr
        ping = (0.20 * np.sin(2.0 * np.pi * 1760.0 * tp) + 0.12 * np.sin(2.0 * np.pi * 2637.02 * tp)) * np.exp(-tp / 0.035)
        y_norm = y / (float(np.max(np.abs(y))) + 1e-9) * 0.85
        out = np.zeros(pad + n, dtype=np.float64)
        out[:pad] = ping * 0.55
        out[pad:] += y_norm
        y = out

    stage_wav = tmp_dir / "solio_stage.wav"
    write_wav_s16(y, sr, stage_wav)
    export_final(stage_wav, out_path, tmp_dir, "loudnorm=I=-17:TP=-1.5:LRA=9")
    return {"character": "solio", "dsp": "glass_jarvis", "ping": include_ping, "rawClippedSamples": raw_clips}


def process_bito_visor(in_path: Path, out_path: Path, tmp_dir: Path, include_ping: bool) -> dict:
    sr, x, raw_clips = read_mono_48k(in_path, tmp_dir)
    if len(x) == 0:
        raise ValueError("입력 오디오가 비어 있습니다.")

    in_wav = tmp_dir / "bito_in.wav"
    fx_wav = tmp_dir / "bito_fx.wav"
    write_wav_s16(x, sr, in_wav)
    visor_af = (
        "highpass=f=260,lowpass=f=6400,"
        "equalizer=f=2200:t=q:w=1.3:g=3.0,"
        "aecho=0.88:0.90:4:0.18,"
        "alimiter=limit=0.89:attack=5:release=50:level=disabled"
    )
    run_ffmpeg(["-i", str(in_wav), "-ar", str(TARGET_SR), "-ac", "1", "-af", visor_af, str(fx_wav)])
    sr2, y, _ = read_mono_48k(fx_wav, tmp_dir)

    if include_ping:
        pad = int(0.18 * sr2)
        tp = np.arange(pad, dtype=np.float64) / sr2
        p1 = (tp < 0.055) * 0.22 * (2.0 / np.pi) * np.arcsin(np.sin(2.0 * np.pi * 1046.5 * tp)) * np.exp(-tp / 0.04)
        t2 = np.maximum(0.0, tp - 0.065)
        p2 = ((tp >= 0.065) & (tp < 0.14)) * 0.22 * (2.0 / np.pi) * np.arcsin(np.sin(2.0 * np.pi * 1567.98 * t2)) * np.exp(-t2 / 0.045)
        out = np.zeros(pad + len(y), dtype=np.float64)
        out[:pad] = p1 + p2
        out[pad:] += y * 0.92
        y = out

    stage_wav = tmp_dir / "bito_stage.wav"
    write_wav_s16(y, sr2, stage_wav)
    export_final(stage_wav, out_path, tmp_dir, "loudnorm=I=-17:TP=-1.5:LRA=9")
    return {
        "character": "bito",
        "dsp": "helmet_visor",
        "ping": include_ping,
        "rawClippedSamples": raw_clips,
        "warning": clip_warning(raw_clips),
    }


def process_typecast_clean(char_id: str, in_path: Path, out_path: Path, tmp_dir: Path, gain_db: float) -> dict:
    if not math.isfinite(gain_db) or gain_db < -24.0 or gain_db > 24.0:
        raise ValueError(f"증폭 값은 -24.0~24.0 dB 유한수만 허용합니다: {gain_db}")
    _, _, raw_clips = read_mono_48k(in_path, tmp_dir)
    af = (
        "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02,"
        "areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08,areverse,"
        f"volume={gain_db:.2f}dB,"
        "alimiter=limit=0.89:attack=5:release=50:level=disabled"
    )
    export_final(in_path, out_path, tmp_dir, af)
    return {
        "character": char_id,
        "dsp": "typecast_clean",
        "gainDb": gain_db,
        "rawClippedSamples": raw_clips,
        "warning": clip_warning(raw_clips),
    }


def process_noya_velvet(in_path: Path, out_path: Path, tmp_dir: Path, tempo: float) -> dict:
    if not math.isfinite(tempo) or tempo < 1.0 or tempo > 1.5:
        raise ValueError(f"배속은 1.0~1.5 유한수만 허용합니다(감속 atempo<1 금지): {tempo}")
    _, _, raw_clips = read_mono_48k(in_path, tmp_dir)
    filters = [
        "silenceremove=start_periods=1:start_threshold=-52dB:start_silence=0.02",
        "areverse",
        "silenceremove=start_periods=1:start_threshold=-52dB:start_silence=0.06",
        "areverse",
    ]
    if tempo > 1.0:
        filters.append(f"atempo={tempo:.4f}")
    filters.append("loudnorm=I=-17:TP=-1.5:LRA=9")
    export_final(in_path, out_path, tmp_dir, ",".join(filters))
    return {"character": "noya", "dsp": "noya_velvet", "tempo": tempo, "rawClippedSamples": raw_clips}


def trim_quiet_ends(x: np.ndarray, sr: int) -> np.ndarray:
    """앞뒤 조용한 자리만 깎는다. 첫소리 앞 0.05초와 말끝 0.15초는 숨으로 남긴다."""
    win = int(0.02 * sr)
    total = np.concatenate(([0.0], np.cumsum(np.abs(np.pad(x, win // 2)))))
    env = (total[win:] - total[:-win])[: len(x)] / win
    loud = np.where(env > max(float(env.max(initial=0.0)) * 0.02, 0.0015))[0]
    if len(loud) == 0:
        raise ValueError("원음이 비어 있거나 너무 작아 출력을 만들지 않았습니다.")
    return x[max(0, loud[0] - int(0.05 * sr)): loud[-1] + int(0.15 * sr)]


def integrated_lufs(x: np.ndarray, sr: int, tmp_dir: Path) -> float:
    """통합 음량(LUFS). 0.4초가 안 되는 짧은 말은 재지지 않으므로 3초가 될 때까지 이어 붙여 잰다."""
    pcm = tmp_dir / "lufs.f32"
    np.tile(x, max(1, math.ceil(3 * sr / len(x)))).astype("<f4").tofile(pcm)
    proc = subprocess.run(
        [FFMPEG, "-hide_banner", "-nostats", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", str(pcm),
         "-af", "ebur128", "-f", "null", "-"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    found = re.findall(r"\bI:\s*(-?[\d.]+) LUFS", proc.stderr)
    if proc.returncode != 0 or not found:
        raise RuntimeError(f"음량을 재지 못했습니다: {proc.stderr.strip()[-300:]}")
    return float(found[-1])


def process_moru_plain(in_path: Path, out_path: Path, tmp_dir: Path) -> dict:
    """유호님이 듣고 고르신 소리(2026-12-27)는 원음의 크기만 맞춘 것이다. 줄 안의 크고 작음을 건드리지 않는다."""
    sr, x, raw_clips = read_mono_48k(in_path, tmp_dir)
    y = trim_quiet_ends(x, sr)
    gain_db = -17.0 - integrated_lufs(y, sr, tmp_dir)
    if gain_db > 24.0:
        raise ValueError(f"원음이 너무 작아 {gain_db:.1f} dB를 키워야 합니다. 원음을 다시 구우세요.")
    y = y * 10.0 ** (gain_db / 20.0)
    if float(np.max(np.abs(y))) > 0.89:
        y = np.tanh(y / 0.89) * 0.89
    stage_wav = tmp_dir / "moru_stage.wav"
    with wave.open(str(stage_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(np.round(y * 32767.0).astype("<i2").tobytes())
    export_final(stage_wav, out_path, tmp_dir, "anull")
    return {"character": "moru", "dsp": "moru_plain", "gainDb": round(gain_db, 2), "rawClippedSamples": raw_clips}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="SYNK 오리지널 6종 정본 음성 후처리 도구")
    parser.add_argument("--목록", action="store_true", help="지원하는 캐릭터와 후처리 규격을 출력")
    parser.add_argument("--캐릭터", "-c", help="캐릭터 id 또는 한글명 (mongle/solio/noya/yuzu/bito/moru)")
    parser.add_argument("--입력", "-i", help="원음 파일 경로 (.wav 또는 .mp3)")
    parser.add_argument("--출력", "-o", help="출력 파일 경로 (.wav 또는 .mp3)")
    parser.add_argument("--기동음없음", action="store_true", help="솔리오/비토 연속 대사 컷에서 앞 기동음을 생략")
    parser.add_argument("--덮어쓰기", action="store_true", help="입력과 출력 경로가 같을 때 원음 덮어쓰기를 명시적으로 허용")
    parser.add_argument("--증폭", type=float, default=9.0, help="몽글/유주 -26 LUFS 원음 선형 증폭(dB, 기본 9.0)")
    parser.add_argument("--배속", type=float, default=1.0, help="노야 가속 배율(1.0~1.5, 감속 금지)")
    args = parser.parse_args(argv)

    if args.목록:
        print(json.dumps(PROFILES, ensure_ascii=False, allow_nan=False, indent=2))
        return 0

    if not args.캐릭터 or not args.입력 or not args.출력:
        parser.error("--캐릭터, --입력, --출력 인자가 필요합니다(또는 --목록 사용).")

    char_id = normalize_character(args.캐릭터)
    in_path = Path(args.입력).resolve()
    out_path = Path(args.출력).resolve()
    if not in_path.is_file():
        raise FileNotFoundError(f"입력 파일을 찾을 수 없습니다: {in_path}")
    same_file = in_path == out_path or (out_path.exists() and os.path.samefile(in_path, out_path))
    if same_file and not args.덮어쓰기:
        raise ValueError("입력과 출력 경로가 같습니다. 원음 보존을 위해 다른 출력 경로를 지정하거나 --덮어쓰기 옵션을 명시하세요.")

    with tempfile.TemporaryDirectory(prefix="synk_voice_dsp_") as td:
        tmp_dir = Path(td)
        if char_id == "solio":
            result = process_solio_glass(in_path, out_path, tmp_dir, include_ping=not args.기동음없음)
        elif char_id == "bito":
            result = process_bito_visor(in_path, out_path, tmp_dir, include_ping=not args.기동음없음)
        elif char_id in ("mongle", "yuzu"):
            result = process_typecast_clean(char_id, in_path, out_path, tmp_dir, gain_db=args.증폭)
        elif char_id == "moru":
            result = process_moru_plain(in_path, out_path, tmp_dir)
        else:
            result = process_noya_velvet(in_path, out_path, tmp_dir, tempo=args.배속)

    result["input"] = str(in_path)
    result["output"] = str(out_path)
    result["bytes"] = out_path.stat().st_size
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"오류: {exc}", file=sys.stderr)
        raise SystemExit(1)
