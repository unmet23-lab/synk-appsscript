#!/usr/bin/env python3
"""SYNK 오리지널 6종 3D 숏폼 통합 제작 도구 (바이블 v1.2 정본 목소리 고정).

한계 잣대
1. 오리지널 6종 단편의 대사 굽기, 효과음과 BGM 믹싱, 한·영 자막과 커버, 영상 제출과 60fps 보정을 한 CLI로 되풀이한다.
2. 대외 글에 AI 도구 이름, 가운뎃점, 줄표가 있거나 목소리가 BGM보다 13 dB 넘게 크지 않으면 바로 실패한다.
3. 외부 API와 FFmpeg, NumPy, Pillow는 실제로 만들 때만 부른다. 검증과 순수 함수는 표준 라이브러리만 쓴다.

사용 예:
  python tools/오리지널5종제작.py validate        --스펙 episode.json --json
  python tools/오리지널5종제작.py bake-voices     --스펙 episode.json --폴더 <편 폴더>
  python tools/오리지널5종제작.py mix-audio       --스펙 episode.json --폴더 <편 폴더>
  python tools/오리지널5종제작.py submit-happywan --스펙 episode.json --폴더 <편 폴더> --스무딩
  python tools/오리지널5종제작.py compose         --스펙 episode.json --폴더 <편 폴더> --영상 <60fps_1080p.mp4>

스펙의 선택 칸:
  lines[].preset        Typecast 감정 이름(normal, happy, sad, angry, whisper, toneup, tonedown, smart)
  happywan.prompt       영상 지시문. 없으면 <편 폴더>/영상지시문.txt 를 읽는다.
  happywan.references   표정컷 이름(mongle_02_joy) 또는 그림 경로 목록. 순서가 곧 Image 1, Image 2 순서다.
"""

from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import math
import operator
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import wave
from array import array
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
CANON_DIR = ROOT / "docs" / "캐릭터" / "오리지널5종_화보_20261208"
SFX_DIR = CANON_DIR / "사운드" / "효과음"
EXPRESSION_DIR = CANON_DIR / "기준시트" / "표정컷"
BGM_DIR = ROOT / "docs" / "홍보물" / "BGM"
VOICE_DSP_TOOL = ROOT / "tools" / "캐릭터음성후처리.py"
SMOOTH_TOOL = ROOT / "tools" / "해피완60fps.py"

FFMPEG = os.environ.get("SYNK_FFMPEG_EXE") or "ffmpeg"
FFPROBE = os.environ.get("SYNK_FFPROBE_EXE") or "ffprobe"

# ── 정본 상수 ────────────────────────────────────────────────────────────────

VOICES = {
    "mongle": {
        "kr": "몽글", "en": "MONGLE", "provider": "typecast", "model": "ssfm-v30",
        "voice_id": "tc_666a9871abcf27a5169850d0", "target_lufs": -26, "preset": "normal", "tempo": 1.0,
        "ping": False, "color": "#FF8A73",
    },
    "solio": {
        "kr": "솔리오", "en": "SOLIO", "provider": "elevenlabs", "model": "eleven_v4",
        "voice_id": "u5BeZ8kpkTCXq1fZ27K0", "speed": 0.96, "stability": 0.58,
        "similarity_boost": 0.8, "style": 0.2, "ping": True, "color": "#EDE8DC",
    },
    "noya": {
        "kr": "노야", "en": "NOYA", "provider": "elevenlabs", "model": "eleven_v4",
        "voice_id": "gnWujHp24oqX3I03lRbU", "speed": 1.06, "stability": 0.48,
        "similarity_boost": 0.78, "style": 0.35, "ping": False, "color": "#F0B35A",
    },
    "yuzu": {
        "kr": "유주", "en": "YUZU", "provider": "typecast", "model": "ssfm-v30",
        "voice_id": "tc_65c47f4f7e237f1cb0a80380", "target_lufs": -26, "preset": "normal", "tempo": 0.98,
        "ping": False, "color": "#F2D06B",
    },
    "bito": {
        "kr": "비토", "en": "BITO", "provider": "typecast", "model": "ssfm-v30",
        "voice_id": "tc_660645fb8db3e2c06ff7070b", "target_lufs": -26, "preset": "smart", "tempo": 1.0,
        "ping": True, "color": "#7FD4FF",
    },
    "moru": {
        "kr": "모루", "en": "MORU", "provider": "elevenlabs", "model": "eleven_v4",
        "voice_id": "t2zWZYsCOBrT1IoVhmQP", "speed": 1.0, "stability": 0.5,
        "similarity_boost": 0.75, "style": 0.0, "ping": False, "color": "#C4B5F5",
    },
}
TYPECAST_PRESETS = ("normal", "happy", "sad", "angry", "whisper", "toneup", "tonedown", "smart")

# docs/홍보물/BGM/README.md 「곡 안 빈 마디」 실측표. None은 그 뒤로 곡이 끝까지 사그라진다는 뜻이다.
BGM_GAPS = {
    "밝은_052.wav": [(29.0, 30.0), (50.5, None)],
    "따뜻_118.wav": [(62.25, 63.75), (77.5, None)],
    "시티팝_147.wav": [(26.25, 27.0), (104.0, None)],
    "퀴즈120_테크팝_f4f3682d.wav": [
        (9.0, 10.75), (37.25, 38.75), (67.25, 68.75), (77.25, 78.75), (105.25, 106.75), (135.25, 136.75),
    ],
    "퀴즈120_키즈파티_c10ef6f1.wav": [],
}
# 같은 곡을 다른 이름으로 복사해도 위 실측표를 찾는다. 밝은_052의 29~30초처럼 -22~-37 dBFS로만 꺼지는 마디는
# 무음 재기(-45 dBFS)로는 잡히지 않아 파일 지문이 꼭 필요하다.
BGM_SHA256 = {
    "3f22800fe1977778183d4f7f5f8c998d00056795664b02c7a007fca935690403": "밝은_052.wav",
    "bb08065383a4e1f59b22ae3ec276c44f17e04562823b02875f814b44b9f9229f": "따뜻_118.wav",
    "615d4a3330aa46048992da75392144a3ffba78921990432edc2c4451981a42d8": "시티팝_147.wav",
    "ae9c7130cedf50ccaabf4d2f5c8efbd729657e7858d7435338fecf3d6113d75f": "퀴즈120_테크팝_f4f3682d.wav",
    "bef7925c233c8447c3dd15294c6240dd59ecbc075a2d768aaa6ab78868ba05c8": "퀴즈120_키즈파티_c10ef6f1.wav",
}

MAX_SUB_LINES = 2
MAX_CHARS = {"kr": 26, "en": 46}
MIN_START_GAP = 0.3
# 파일 이름과 상관없이 쓰려는 구간에서 이만큼 이어지는 무음이 있으면 빈 마디로 본다.
SILENCE_DBFS = -45.0
SILENCE_MAX_SEC = 0.85
SILENCE_WINDOW_SEC = 0.05
SUB_CLEARANCE = 0.05
WATERMARK_SEC = 2.2

SAMPLE_RATE = 48000
ENVELOPE_RATE = 200
DUCK_DB = -21.5
GAP_DB = -14.5
DUCK_SMOOTH_SEC = 0.14
BGM_FADE_IN = 0.45
BGM_FADE_OUT = 1.4
MIN_MARGIN_DB = 13.0
MASTER_FILTER = "loudnorm=I=-14.5:TP=-1.5:LRA=8,alimiter=limit=0.89:level=false"

SUB_STYLE = {
    "kr": {"font": "SUIT SemiBold", "margin": 300, "speaker": {2: 436, 1: 378}},
    "en": {"font": "Inter Tight SemiBold", "margin": 355, "speaker": {2: 486, 1: 426}},
}
FONT_FILES = {
    "SUIT SemiBold": [ROOT / "desktop" / "assets" / "shortform" / "SUIT-SemiBold.otf"],
    # 일부 Windows FFmpeg는 woff2를 풀지 못해 ttf를 먼저 쓴다.
    "Inter Tight SemiBold": [
        ROOT / "docs" / "마케팅" / "LAB_TOPIK관용구_20261013" / "remotion" / "public" / "fonts" / "InterTight-SemiBold.ttf",
        ROOT / "desktop" / "assets" / "launcher" / "InterTight-SemiBold.woff2",
    ],
    "Inter Tight Bold": [ROOT / "desktop" / "installer" / "fonts" / "InterTight-Bold.ttf"],
}

HAPPYWAN_URL = "https://queue.fal.run/alibaba/happy-wan/prime/reference-to-video"
FAL_UPLOAD_URL = "https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3"
DEFAULT_REFS = 12
MAX_REFS = 50
PROMPT_MAX = 25000
WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL"} | {f"{k}{i}" for k in ("COM", "LPT") for i in range(1, 10)}
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}


class ToolError(Exception):
    """사용자에게 그대로 보여 줄 수 있는 실패."""


# ── 출력과 비밀키 ────────────────────────────────────────────────────────────

_SECRETS: set[str] = set()


def _secret_forms(secret: str) -> set[str]:
    """비밀값이 글에 섞여 나올 수 있는 꼴. 줄로 잘린 조각과 repr, JSON 이스케이프 꼴까지 넣는다."""
    forms = {secret, repr(secret)[1:-1], json.dumps(secret)[1:-1], json.dumps(secret, ensure_ascii=False)[1:-1]}
    forms.update(part for part in re.split(r"[\r\n]+", secret) if len(part) >= 8)
    return {f for f in forms if f}


def redact(text: object) -> str:
    out = str(text)
    forms = set()
    for secret in _SECRETS:
        forms |= _secret_forms(secret)
    for form in sorted(forms, key=len, reverse=True):
        out = out.replace(form, "[비밀키]")
    return out


def log(message: object) -> None:
    """진행 글은 표준 오류로 보내 --json 표준 출력을 깨끗하게 둔다."""
    print(redact(message), file=sys.stderr, flush=True)


def parse_key_text(text: str, pick: str = "first") -> str:
    """키 파일에서 키 한 줄을 고른다. `이름=키`와 `이름 키` 꼴도 받는다."""
    rows = [r.strip() for r in text.lstrip("\ufeff").splitlines()]
    rows = [r for r in rows if r and not r.startswith("#")]
    if not rows:
        return ""
    row = rows[0] if pick == "first" else rows[-1]
    row = re.sub(r"^(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*", "", row)
    return row.split()[-1].strip("\"'") if row.split() else ""


def load_key(env_name: str, default_file: str, pick: str = "first", key_file: str | None = None) -> str:
    key = "" if key_file else (os.environ.get(env_name) or "").strip()
    if not key:
        path = Path(key_file).expanduser() if key_file else Path.home() / "SYNK_보안" / default_file
        try:
            key = parse_key_text(path.read_text(encoding="utf-8"), pick)
        except OSError:
            raise ToolError(f"비밀키를 찾지 못했습니다. 환경변수 {env_name} 또는 키 파일({path.name})을 확인하세요.") from None
    if any(ord(c) < 32 or ord(c) == 127 for c in key):
        # 줄바꿈이 든 값은 헤더에 실리면 오류 글에 키가 그대로 섞여 나온다. 값은 글에 넣지 않는다.
        raise ToolError(f"비밀키에 줄바꿈이나 제어 문자가 들어 있습니다({env_name}). 키 파일이나 환경변수를 한 줄로 고치세요.")
    if len(key) < 10 or not key.isascii():
        raise ToolError(f"비밀키가 비었거나 형식이 맞지 않습니다({env_name}).")
    _SECRETS.add(key)
    return key


# ── 파일과 프로세스 ──────────────────────────────────────────────────────────

def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".tmp_", suffix=path.suffix, dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.chmod(tmp, 0o644)
        for 남은 in (0.05, 0.1, 0.2, 0.4, 0.8, None):
            try:
                os.replace(tmp, path)
                break
            except PermissionError:   # 윈도우에서 백신 · 색인이 방금 쓴 파일을 잠깐 쥐면 바꿔치기가 거절된다 — 잠깐 기다렸다 다시 한다
                if 남은 is None or os.name != "nt":
                    raise
                time.sleep(남은)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def write_json(path: Path, value: object) -> None:
    atomic_write(path, (redact(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)) + "\n").encode("utf-8"))


def read_json(path: Path) -> object:
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except OSError as exc:
        raise ToolError(f"파일을 읽지 못했습니다: {path} ({exc.strerror})") from None
    except ValueError as exc:
        raise ToolError(f"JSON 형식이 아닙니다: {path} ({exc})") from None


def run(args: list[object], timeout: float, cwd: Path | None = None, what: str = "명령") -> subprocess.CompletedProcess:
    try:
        proc = subprocess.run(
            [str(a) for a in args], cwd=cwd, timeout=timeout, capture_output=True, stdin=subprocess.DEVNULL,
            env={**os.environ, "PYTHONUTF8": "1"},
        )
    except FileNotFoundError:
        raise ToolError(f"{what} 실행 파일이 없습니다: {args[0]}") from None
    except subprocess.TimeoutExpired:
        raise ToolError(f"{what} 시간이 {timeout:.0f}초를 넘어 멈췄습니다.") from None
    if proc.returncode != 0:
        tail = proc.stderr.decode("utf-8", "replace").strip()[-1200:]
        raise ToolError(redact(f"{what} 실패(코드 {proc.returncode}): {tail}"))
    return proc


def probe(path: Path) -> dict:
    if not path.is_file():
        raise ToolError(f"파일이 없습니다: {path}")
    raw = run([FFPROBE, "-v", "error", "-show_format", "-show_streams", "-of", "json", path], 60, what="ffprobe").stdout
    info = json.loads(raw)
    video = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    audio = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    result = {"duration": float(info.get("format", {}).get("duration") or 0.0), "video": video, "audio": audio}
    # 오디오 스트림이 없으면 None. 스트림에 길이 표시가 없으면 컨테이너 길이를 쓴다.
    result["audio_duration"] = float(audio.get("duration") or result["duration"]) if audio else None
    if video:
        num, _, den = str(video.get("avg_frame_rate") or "0/1").partition("/")
        result["fps"] = float(num) / float(den) if float(den or 0) else 0.0
        result["video_duration"] = float(video.get("duration") or result["duration"])
    return result


# ── 스펙 검증(순수) ──────────────────────────────────────────────────────────

def _token(pattern: str, whole: bool = False) -> re.Pattern:
    # 「sprinkling」 속 kling처럼 보통 낱말 안에 든 글자는 잡지 않는다.
    return re.compile(r"(?<![a-z])" + pattern + (r"(?![a-z])" if whole else ""), re.IGNORECASE)


FORBIDDEN_NAMES = [
    ("HappyWan", _token(r"happy[\s_\-]*wan")),
    ("Seedream", _token(r"see(?:d[\s_\-]*)?dream")),
    ("Seedance", _token(r"see(?:d[\s_\-]*)?dance")),
    ("RIFE", _token("rife", whole=True)),
    ("fal.ai", _token(r"fal[\s_\-]*\.[\s_\-]*ai")),
    ("ElevenLabs", _token(r"eleven[\s_\-]*labs")),
    ("Typecast", _token(r"type[\s_\-]*cast")),
    ("Suno", _token("suno")),
    ("Kling", _token("kling", whole=True)),
    ("Sora", _token("sora", whole=True)),
    ("Runway", _token("runway")),
]
# 한글 자판의 아래아(ㆍ)와 전각 점(・)도 화면에서는 가운뎃점으로 보인다.
FORBIDDEN_MARKS = [("가운뎃점(·)", "·ㆍ・‧･"), ("줄표(—)", "—―⸺⸻")]
HANGUL = re.compile(r"[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]")


def find_forbidden(text: str) -> list[str]:
    found = [label for label, chars in FORBIDDEN_MARKS if any(c in text for c in chars)]
    plain = "".join(c for c in unicodedata.normalize("NFKC", text) if unicodedata.category(c) != "Cf")
    # 자막 줄바꿈(\N, \n)과 고정 공백(\h) 바로 뒤 이름도 잡는다. 「with\NSuno」의 N이 낱말 글자로 읽히지 않게 한다.
    spaced = re.sub(r"\\[Nnh]", " ", plain)
    return found + [name for name, pattern in FORBIDDEN_NAMES if pattern.search(plain) or pattern.search(spaced)]


def iter_strings(value: object, where: str):
    if isinstance(value, str):
        yield where, value
    elif isinstance(value, dict):
        for key, child in value.items():
            yield from iter_strings(child, f"{where}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from iter_strings(child, f"{where}[{index}]")


def subtitle_lines(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n").replace("\\N", "\n")
    return [row.strip() for row in text.strip().split("\n")]


def bgm_gap_conflicts(path: str, start: float, duration: float) -> list[tuple[float, float | None]]:
    """쓰려는 구간 [start, start+duration]과 겹치는 빈 마디를 돌려준다."""
    name = unicodedata.normalize("NFC", re.split(r"[\\/]", path)[-1]).casefold()
    gaps = next((g for known, g in BGM_GAPS.items() if known.casefold() == name), [])
    end = start + duration
    return [(a, b) for a, b in gaps if end > a and (b is None or start < b)]


def silent_runs(levels: list[float], window: float, offset: float = 0.0,
                min_sec: float = SILENCE_MAX_SEC, floor_db: float = SILENCE_DBFS) -> list[tuple[float, float]]:
    """창마다 잰 RMS(전체 크기 1.0 기준)에서 floor_db 이하가 min_sec 넘게 이어지는 구간을 돌려준다."""
    floor = 10 ** (floor_db / 20)
    runs, begin = [], None
    for index, level in enumerate(list(levels) + [math.inf]):
        if level <= floor:
            begin = index if begin is None else begin
        elif begin is not None:
            if (index - begin) * window >= min_sec - 1e-9:
                runs.append((round(offset + begin * window, 3), round(offset + index * window, 3)))
            begin = None
    return runs


def _window_levels(samples, rate: int, channels: int, scale: float, count: int) -> list[float]:
    """정수 표본 배열을 창마다 RMS로 줄인다. 파일 끝 뒤의 모자란 창은 무음(0)으로 센다."""
    step = max(1, int(round(rate * SILENCE_WINDOW_SEC))) * channels
    levels = []
    for index in range(count):
        part = samples[index * step:(index + 1) * step]
        levels.append(math.sqrt(sum(map(operator.mul, part, part)) / len(part)) / scale if len(part) else 0.0)
    return levels


def scan_bgm_silence(path: Path, start: float, duration: float) -> list[tuple[float, float]]:
    """배경음악 파일의 [start, start+duration]을 실제로 재어 긴 무음 구간(곡 안의 초)을 돌려준다.

    16비트 WAV는 표준 라이브러리로 읽고, 나머지(MP3, 24비트 WAV)는 FFmpeg로 16비트 한 채널로 풀어 읽는다.
    """
    count = max(1, int(math.ceil(duration / SILENCE_WINDOW_SEC - 1e-9)))
    try:
        with wave.open(str(path), "rb") as handle:
            if handle.getsampwidth() != 2 or handle.getcomptype() != "NONE":
                raise wave.Error("16비트 PCM이 아님")
            rate, channels = handle.getframerate(), handle.getnchannels()
            handle.setpos(min(handle.getnframes(), int(round(start * rate))))
            samples = array("h")
            samples.frombytes(handle.readframes(int(math.ceil(duration * rate))))
            if sys.byteorder == "big":
                samples.byteswap()
    except (wave.Error, EOFError, OSError):
        rate, channels = 16000, 1
        raw = run([FFMPEG, "-v", "error", "-nostdin", "-ss", f"{start:.6f}", "-i", path, "-t", f"{duration:.6f}",
                   "-vn", "-ac", 1, "-ar", rate, "-f", "s16le", "-c:a", "pcm_s16le", "pipe:1"], 120,
                  what=f"{path.name} 무음 재기").stdout
        samples = array("h")
        samples.frombytes(raw[:len(raw) // 2 * 2])
        if sys.byteorder == "big":
            samples.byteswap()
    return silent_runs(_window_levels(samples, rate, channels, 32768.0, count), SILENCE_WINDOW_SEC, start)


def silence_errors(runs: list[tuple[float, float]], start: float, duration: float) -> list[str]:
    end = round(start + duration, 3)
    return [
        f"bgm: 쓰려는 구간 {start}~{end}초 안 {a}~{b}초가 {round(b - a, 2)}초 동안 소리가 없습니다"
        f"({SILENCE_DBFS:.0f} dBFS 이하). 곡의 빈 마디이니 시작 지점을 옮기세요."
        for a, b in runs
    ]


def known_bgm_name(path: str, file: Path | None = None) -> str | None:
    """빈 마디를 재어 둔 곡이면 실측표의 이름을 돌려준다. 이름이 다르면 파일 지문으로 같은 곡인지 본다."""
    name = unicodedata.normalize("NFC", re.split(r"[\\/]", path)[-1]).casefold()
    found = next((known for known in BGM_GAPS if known.casefold() == name), None)
    if found is None and file is not None:
        try:
            found = BGM_SHA256.get(file_sha256(file))
        except OSError:
            pass  # 읽지 못하는 파일은 모르는 곡으로 두고, 뒤의 무음 재기가 사유를 알린다.
    return found


def voice_plan(lines: list[dict]) -> list[dict]:
    """줄마다 목소리와 기동음 생략 여부를 정한다. 솔리오와 비토가 이어 말하면 둘째 줄부터 기동음을 뺀다."""
    plan = []
    previous = None
    for line in lines:
        char = line["char"]
        voice = VOICES[char]
        plan.append({
            "id": line["id"], "char": char, "dspName": voice["kr"], "provider": voice["provider"],
            "noPing": bool(voice["ping"] and previous == char),
        })
        previous = char
    return plan


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _is_text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def is_windows_reserved(value: str) -> bool:
    """CON, NUL, COM1처럼 Windows가 장치로 여는 이름. 확장자 앞 이름으로, 대소문자 없이 본다."""
    return value.split(".", 1)[0].rstrip(" ").upper() in WINDOWS_RESERVED


def _is_name(value: object) -> bool:
    return (isinstance(value, str) and re.fullmatch(r"[0-9A-Za-z가-힣_\-]{1,80}", value) is not None
            and not is_windows_reserved(value))


def _check_lines(lines: object, duration: float | None, errors: list[str], warnings: list[str]) -> None:
    if not isinstance(lines, list) or not lines:
        errors.append("lines: 대사가 한 줄 이상 있어야 합니다.")
        return
    seen: set[str] = set()
    previous: float | None = None
    for index, line in enumerate(lines):
        where = f"lines[{index}]"
        if not isinstance(line, dict):
            errors.append(f"{where}: 객체여야 합니다.")
            continue
        line_id = line.get("id")
        if not _is_name(line_id):
            errors.append(f"{where}.id: 글자, 숫자, 밑줄, 붙임표만 쓴 이름이 필요합니다(CON, NUL 같은 Windows 장치 이름은 안 됩니다).")
        elif line_id.casefold() in seen:
            errors.append(f"{where}.id: 같은 이름이 두 번 나옵니다({line_id}).")
        else:
            seen.add(line_id.casefold())

        char = line.get("char")
        voice = VOICES.get(char) if isinstance(char, str) else None
        if voice is None:
            errors.append(f"{where}.char: 화자는 {'|'.join(VOICES)} 중 하나여야 합니다(받은 값: {char!r}).")

        start = line.get("start")
        if not _is_number(start) or start < 0:
            errors.append(f"{where}.start: 0 이상의 초가 필요합니다.")
        else:
            if previous is not None and start <= previous:
                errors.append(f"{where}.start: 시작 시각이 앞 대사보다 늦어야 합니다({previous} 다음에 {start}).")
            elif previous is not None and start - previous < MIN_START_GAP - 1e-6:
                errors.append(f"{where}.start: 앞 대사와 {MIN_START_GAP}초 이상 떨어져야 자막을 읽을 수 있습니다.")
            if duration is not None and start >= duration:
                errors.append(f"{where}.start: 영상 길이 {duration}초를 넘습니다({start}).")
            previous = start

        if not _is_text(line.get("tts")):
            errors.append(f"{where}.tts: 읽을 글이 비어 있습니다.")
        elif voice and voice["provider"] == "typecast" and re.search(r"\[[^\]]*\]", line["tts"]):
            warnings.append(f"{where}.tts: 이 화자의 목소리는 대괄호 연기 지시를 그대로 읽을 수 있습니다.")

        preset = line.get("preset")
        if preset is not None:
            if preset not in TYPECAST_PRESETS:
                errors.append(f"{where}.preset: {', '.join(TYPECAST_PRESETS)} 중 하나여야 합니다(받은 값: {preset!r}).")
            elif voice and voice["provider"] != "typecast":
                warnings.append(f"{where}.preset: {voice['kr']} 목소리에는 쓰이지 않습니다.")

        for lang in ("kr", "en"):
            text = line.get(lang)
            if not _is_text(text):
                errors.append(f"{where}.{lang}: 자막이 비어 있습니다.")
                continue
            rows = subtitle_lines(text)
            if len(rows) > MAX_SUB_LINES:
                errors.append(f"{where}.{lang}: 자막은 최대 {MAX_SUB_LINES}줄입니다(지금 {len(rows)}줄).")
            for row in rows:
                if not row:
                    errors.append(f"{where}.{lang}: 빈 자막 줄이 있습니다.")
                elif len(row) > MAX_CHARS[lang]:
                    errors.append(f"{where}.{lang}: 한 줄은 최대 {MAX_CHARS[lang]}자입니다(지금 {len(row)}자: {row}).")
        if isinstance(line.get("en"), str) and HANGUL.search(line["en"]):
            warnings.append(f"{where}.en: 영문 자막에 한글이 있습니다.")


def validate_spec(spec: object, spec_dir: Path | None = None) -> dict:
    """스펙 전체를 보고 걸린 것을 한 번에 모아 돌려준다. 파일을 만들거나 네트워크를 쓰지 않는다."""
    errors: list[str] = []
    warnings: list[str] = []
    if not isinstance(spec, dict):
        return {"ok": False, "errors": ["스펙은 JSON 객체여야 합니다."], "warnings": [], "voicePlan": []}

    for key in ("episode", "title_kr", "title_en"):
        if not _is_text(spec.get(key)):
            errors.append(f"{key}: 빈칸이 아닌 글이 필요합니다.")
    if not _is_name(spec.get("slug")):
        errors.append("slug: 파일 이름에 쓸 글자, 숫자, 밑줄, 붙임표만 쓴 이름이 필요합니다(Windows 장치 이름은 안 됩니다).")
    if "en_slug" in spec and not _is_name(spec.get("en_slug")):
        errors.append("en_slug: 파일 이름에 쓸 글자, 숫자, 밑줄, 붙임표만 쓴 이름이 필요합니다(Windows 장치 이름은 안 됩니다).")

    duration = spec.get("duration_sec")
    if not _is_number(duration) or not 5 <= duration <= 45:
        errors.append(f"duration_sec: 5초에서 45초 사이여야 합니다(받은 값: {duration!r}).")
        duration = None

    bgm = spec.get("bgm")
    if not isinstance(bgm, dict) or not _is_text(bgm.get("path")):
        errors.append("bgm.path: 배경음악 파일 경로가 필요합니다.")
    elif not _is_number(bgm.get("start_sec")) or bgm["start_sec"] < 0:
        errors.append("bgm.start_sec: 0 이상의 초가 필요합니다.")
    else:
        bgm_file = resolve_bgm(bgm["path"], spec_dir)
        known_name = known_bgm_name(bgm["path"], bgm_file)
        if duration is not None and known_name:
            for a, b in bgm_gap_conflicts(known_name, bgm["start_sec"], duration):
                span = f"{a}초부터 끝까지" if b is None else f"{a}~{b}초"
                errors.append(
                    f"bgm: 쓰려는 구간 {bgm['start_sec']}~{round(bgm['start_sec'] + duration, 3)}초가 곡의 빈 마디({span})와 겹칩니다."
                )
        if known_name is None:
            warnings.append("bgm: 빈 마디를 재어 둔 곡이 아닙니다. 구간을 직접 확인하세요.")
        if bgm_file is None:
            warnings.append(f"bgm: 이 작업본에 파일이 없습니다({bgm['path']}).")
        elif duration is not None:
            try:
                errors.extend(silence_errors(scan_bgm_silence(bgm_file, bgm["start_sec"], duration), bgm["start_sec"], duration))
            except ToolError as exc:
                warnings.append(f"bgm: 무음 구간을 재지 못했습니다({exc}). mix-audio가 다시 잽니다.")

    _check_lines(spec.get("lines"), duration, errors, warnings)

    sfx = spec.get("sfx")
    if not isinstance(sfx, list):
        errors.append("sfx: 효과음 목록이 필요합니다(없으면 빈 목록).")
    else:
        for index, item in enumerate(sfx):
            where = f"sfx[{index}]"
            if not isinstance(item, dict):
                errors.append(f"{where}: 객체여야 합니다.")
                continue
            if not _is_text(item.get("file")):
                errors.append(f"{where}.file: 효과음 파일 이름이 필요합니다.")
            elif resolve_sfx(item["file"], spec_dir) is None:
                warnings.append(f"{where}.file: 이 작업본에 파일이 없습니다({item['file']}).")
            if not _is_text(item.get("label")):
                errors.append(f"{where}.label: 이름표가 필요합니다.")
            if not _is_number(item.get("gain_db")) or not -60 <= item["gain_db"] <= 20:
                errors.append(f"{where}.gain_db: -60에서 20 사이의 dB가 필요합니다.")
            start = item.get("start")
            if not _is_number(start) or start < 0 or (duration is not None and start >= duration):
                errors.append(f"{where}.start: 영상 길이 안의 초가 필요합니다.")

    cover = spec.get("cover")
    if not isinstance(cover, dict):
        errors.append("cover: 커버 정보가 필요합니다.")
    else:
        frame = cover.get("frame_sec")
        if not _is_number(frame) or frame < 0 or (duration is not None and frame >= duration):
            errors.append("cover.frame_sec: 영상 길이 안의 초가 필요합니다.")
        for key in ("brand", "headline", "subline"):
            if not _is_text(cover.get(key)):
                errors.append(f"cover.{key}: 빈칸이 아닌 글이 필요합니다.")
            elif HANGUL.search(cover[key]):
                errors.append(f"cover.{key}: 영문 커버 글꼴에는 한글이 없습니다.")

    public = [(key, spec.get(key)) for key in ("title_kr", "title_en", "cover", "platforms")]
    if isinstance(spec.get("lines"), list):
        for index, line in enumerate(spec["lines"]):
            if isinstance(line, dict):
                public += [(f"lines[{index}].{lang}", line.get(lang)) for lang in ("kr", "en")]
    for where, value in public:
        for spot, text in iter_strings(value, where):
            for token in find_forbidden(text):
                errors.append(f"{spot}: 대외 글에 쓸 수 없는 표현이 있습니다: {token}")

    return {
        "ok": not errors, "errors": errors, "warnings": warnings,
        "voicePlan": voice_plan(spec["lines"]) if not errors else [],
    }


def _resolve(raw: str, bases: list[Path | None]) -> Path | None:
    raw = raw.replace("\\", "/")
    candidates = [Path(raw)] if Path(raw).is_absolute() else [b / raw for b in bases if b is not None]
    return next((c.resolve() for c in candidates if c.is_file()), None)


def resolve_bgm(raw: str, spec_dir: Path | None) -> Path | None:
    return _resolve(raw, [ROOT, spec_dir, BGM_DIR])


def resolve_sfx(raw: str, spec_dir: Path | None) -> Path | None:
    name = raw if re.search(r"\.[A-Za-z0-9]{2,4}$", raw) else raw + ".mp3"
    return _resolve(name, [SFX_DIR, ROOT, spec_dir])


def load_spec(path_text: str) -> tuple[dict, Path]:
    """만들기 명령은 검증을 통과한 스펙만 받는다."""
    path = Path(path_text).resolve()
    spec = read_json(path)
    result = validate_spec(spec, path.parent)
    for warning in result["warnings"]:
        log(f"주의: {warning}")
    if not result["ok"]:
        raise ToolError("스펙 검증에 걸렸습니다.\n" + "\n".join(f"- {e}" for e in result["errors"]))
    return spec, path.parent


# ── 네트워크 ─────────────────────────────────────────────────────────────────

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """키가 든 헤더가 다른 주소로 따라가지 않게 넘겨주기를 막는다."""

    def redirect_request(self, *args, **kwargs):
        return None


class ApiError(ToolError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def send(method: str, url: str, what: str, headers: dict | None = None, body: bytes | None = None,
         timeout: float = 120, authed: bool = True) -> bytes:
    if urllib.parse.urlsplit(url).scheme != "https":
        raise ApiError(f"{what}: https 주소가 아닙니다.")
    request = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    opener = urllib.request.build_opener(_NoRedirect) if authed else urllib.request.build_opener()
    try:
        with opener.open(request, timeout=timeout) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read(400).decode("utf-8", "replace").strip()
        raise ApiError(redact(f"{what} 실패(HTTP {exc.code}): {detail}"), exc.code) from None
    except (urllib.error.URLError, http.client.HTTPException, OSError) as exc:
        raise ApiError(redact(f"{what} 연결 실패: {getattr(exc, 'reason', exc)}")) from None


def send_json(*args, **kwargs) -> dict:
    raw = send(*args, **kwargs)
    try:
        value = json.loads(raw)
    except ValueError:
        value = None
    if not isinstance(value, dict):
        raise ApiError("서버 응답이 JSON 객체가 아닙니다.")
    return value


# ── bake-voices ──────────────────────────────────────────────────────────────

def _plain_tts(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", " ", text)).strip()


def build_voice_request(lines: list[dict], index: int) -> dict:
    """정본 값만으로 요청을 만든다. 키는 여기에 넣지 않는다."""
    line = lines[index]
    voice = VOICES[line["char"]]
    if voice["provider"] == "elevenlabs":
        return {
            "url": f"https://api.elevenlabs.io/v1/text-to-speech/{voice['voice_id']}?output_format=mp3_44100_192",
            "ext": ".mp3",
            "body": {
                "text": line["tts"], "model_id": voice["model"], "language_code": "ko",
                "voice_settings": {k: voice[k] for k in ("stability", "similarity_boost", "style", "speed")},
            },
        }
    preset = line.get("preset") or voice["preset"]
    if preset == "smart":
        prompt = {
            "emotion_type": "smart",
            "previous_text": _plain_tts(lines[index - 1]["tts"]) if index else "",
            "next_text": _plain_tts(lines[index + 1]["tts"]) if index + 1 < len(lines) else "",
        }
    else:
        prompt = {"emotion_type": "preset", "emotion_preset": preset, "emotion_intensity": 1.0}
    return {
        "url": "https://api.typecast.ai/v1/text-to-speech",
        "ext": ".wav",
        "body": {
            "model": voice["model"], "voice_id": voice["voice_id"], "text": line["tts"], "language": "kor",
            "output": {"audio_format": "wav", "audio_tempo": voice["tempo"], "target_lufs": voice["target_lufs"]},
            "prompt": prompt,
        },
    }


def fingerprint(value: object) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def synthesize(provider: str, request: dict) -> bytes:
    if provider == "elevenlabs":
        headers = {"xi-api-key": load_key("ELEVENLABS_API_KEY", "elevenlabs.txt", "last")}
    else:
        headers = {"X-API-KEY": load_key("TYPECAST_API_KEY", "타입캐스트.txt")}
    headers["Content-Type"] = "application/json"
    body = json.dumps(request["body"], ensure_ascii=False).encode("utf-8")
    for attempt in range(4):
        try:
            data = send("POST", request["url"], "음성 생성", headers, body, timeout=180)
            break
        except ApiError as exc:
            # 서버가 받지 않았다고 분명히 답한 때만 다시 보낸다. 시간 초과를 다시 보내면 두 번 값을 치를 수 있다.
            if exc.status not in (429, 503) or attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))
    is_audio = data[:4] == b"RIFF" if request["ext"] == ".wav" else (data[:3] == b"ID3" or data[:1] == b"\xff")
    if len(data) < 1000 or not is_audio:
        raise ToolError("음성 생성 응답이 소리 파일이 아닙니다.")
    return data


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def now_text() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def line_specs(lines: list[dict]) -> list[dict]:
    """대사마다 완성 음성을 정하는 값. 이 값이 바뀌면 음성을 다시 구워야 한다(굽기기록과 mix-audio가 함께 쓴다)."""
    out = []
    for index, plan in enumerate(voice_plan(lines)):
        request = build_voice_request(lines, index)
        line = lines[index]
        params = {k: v for k, v in VOICES[line["char"]].items() if k not in ("kr", "en", "color")}
        params["preset"] = line.get("preset") or params.get("preset")
        info = {
            "tts": line["tts"], "char": line["char"], "provider": plan["provider"], "params": params,
            "startup_sound": not plan["noPing"],
        }
        raw_print = fingerprint(request)
        out.append({
            "plan": plan, "request": request, "raw_print": raw_print, "spec": info,
            "line_fp": fingerprint({**info, "request": raw_print}),
        })
    return out


def voice_record_path(folder: Path) -> Path:
    return folder / "오디오" / "대사" / "굽기기록.json"


def load_bake_log(folder: Path) -> dict:
    """굽기기록을 읽는다. 새 자리(오디오/대사)가 없으면 옛 자리(오디오)를 읽는다. bake-voices와 mix-audio가 함께 쓴다."""
    path = voice_record_path(folder)
    legacy = folder / "오디오" / "굽기기록.json"
    source = path if path.is_file() else legacy if legacy.is_file() else None
    record = read_json(source) if source else {}
    return record if isinstance(record, dict) else {}


def saved_raw(known: dict, raw: Path) -> tuple[str | None, bool]:
    """남아 있는 원음을 만든 요청의 지문과, 그 원음이 마지막 요청 전의 것인지를 돌려준다. 지문을 모르면 None이다."""
    if known.get("state") != "in_flight":
        return known.get("raw"), False
    previous = known.get("previousRaw")
    if isinstance(previous, dict) and previous.get("sha256") == file_sha256(raw):
        return previous.get("raw"), True
    return known.get("raw_print"), False


def cmd_bake_voices(args: argparse.Namespace) -> dict:
    spec, _ = load_spec(args.spec)
    folder = Path(args.folder).resolve()
    raw_dir, out_dir = folder / "오디오" / "원음", folder / "오디오" / "대사"
    out_dir.mkdir(parents=True, exist_ok=True)
    record_path = voice_record_path(folder)
    record = load_bake_log(folder)

    results = []
    for item in line_specs(spec["lines"]):
        plan, request, raw_print, line_fp = item["plan"], item["request"], item["raw_print"], item["line_fp"]
        final = out_dir / f"{plan['id']}.wav"
        raw = raw_dir / f"{plan['id']}{request['ext']}"
        known = record.get(plan["id"]) if isinstance(record.get(plan["id"]), dict) else {}
        in_flight = known.get("state") == "in_flight"
        origin, before_request = saved_raw(known, raw) if raw.is_file() else (None, False)
        # 기록이 없는 원음은 손으로 넣은 것으로 본다.
        reuse = raw.is_file() and not args.overwrite and origin in (None, raw_print)

        if in_flight and not args.overwrite and not reuse and (before_request or not raw.is_file()):
            # 값을 치렀을 수 있는 요청의 원음이 남지 않았다. 묻지 않고 다시 보내면 두 번 결제한다.
            raise ToolError(
                f"{plan['id']} 음성 요청이 {known.get('startedAt', '전')}에 나간 뒤 원음이 저장되지 않았습니다. "
                "결제 내역을 확인한 뒤 다시 구우려면 --덮어쓰기를 쓰세요."
            )

        # 원음까지 받고 후처리나 완료 기록 전에 끊긴 줄은 완성 파일이 있어도 건너뛰지 않고 그 원음으로 마무리한다.
        pending = known.get("state") in ("in_flight", "raw_saved")
        if final.is_file() and not args.overwrite and not (pending and reuse):
            if pending:
                stale = True
            elif known.get("state") == "done":
                stale = known.get("line_fp", line_fp) != line_fp
            else:
                stale = bool(known.get("final")) and known["final"] != fingerprint([raw_print, plan["noPing"]])
            if stale:
                log(f"주의: {plan['id']} 대사나 설정이 바뀌었거나 굽기가 끝나지 않았지만 전에 만든 음성을 그대로 둡니다. 새로 구우려면 --덮어쓰기를 쓰세요.")
            results.append({"id": plan["id"], "status": "skipped", "stale": stale, "noPing": plan["noPing"]})
            continue

        if reuse and before_request:
            log(f"주의: {plan['id']} 마지막 요청의 원음을 받지 못해 같은 대사로 전에 받은 원음을 씁니다.")
        if not reuse:
            log(f"{plan['id']} {plan['dspName']} 음성을 만듭니다.")
            entry = {"state": "in_flight", "line_fp": line_fp, "raw_print": raw_print, "startedAt": now_text()}
            if raw.is_file():
                # 옛 원음은 새 원음을 받을 때까지 남긴다. 다음 실행이 이번 요청의 원음과 헷갈리지 않게 지문을 적어 둔다.
                entry["previousRaw"] = {"raw": origin, "sha256": file_sha256(raw)}
            record[plan["id"]] = entry
            write_json(record_path, record)
            atomic_write(raw, synthesize(plan["provider"], request))
            record[plan["id"]] = {"state": "raw_saved", "line_fp": line_fp, "raw": raw_print, "rawSha256": file_sha256(raw)}
            write_json(record_path, record)
        command = [sys.executable, "-X", "utf8", VOICE_DSP_TOOL, "--캐릭터", plan["dspName"], "--입력", raw, "--출력", final]
        if plan["noPing"]:
            command.append("--기동음없음")
        output = run(command, 300, what=f"{plan['id']} 후처리").stdout.decode("utf-8", "replace").strip()
        try:
            warning = json.loads(output.splitlines()[-1]).get("warning")
        except (ValueError, IndexError, AttributeError):
            warning = None
        if warning:
            log(f"주의: {plan['id']} {warning}")
        if not final.is_file():
            raise ToolError(f"{plan['id']} 후처리가 완성 음성을 남기지 않았습니다.")
        record[plan["id"]] = {
            "state": "done", "line_fp": line_fp, "spec": item["spec"], "raw": raw_print,
            "final": fingerprint([raw_print, plan["noPing"]]), "sha256": file_sha256(final), "bakedAt": now_text(),
        }
        write_json(record_path, record)
        results.append({
            "id": plan["id"], "status": "reused-raw" if reuse else "baked", "noPing": plan["noPing"], "warning": warning,
        })
    return {"ok": True, "lines": results, "folder": str(out_dir)}


def check_voice_records(spec: dict, folder: Path, ignore: bool = False) -> list[str]:
    """mix-audio 전에 대사 음성이 지금 스펙으로 구운 것인지 굽기기록과 맞춰 본다. 주의 글 목록을 돌려준다."""
    record = load_bake_log(folder)
    if not record:
        return ["대사 굽기기록이 없어 음성이 지금 대사로 구운 것인지 확인하지 못했습니다(손으로 넣은 음성으로 봅니다)."]
    notes, problems = [], []
    for item in line_specs(spec["lines"]):
        line_id = item["plan"]["id"]
        known = record.get(line_id)
        if not isinstance(known, dict):
            notes.append(f"{line_id}: 굽기기록이 없어 손으로 넣은 음성으로 봅니다.")
            continue
        if "state" not in known and isinstance(known.get("final"), str):
            # 상태 칸이 없던 옛 기록은 요청 지문만 있다.
            if known["final"] != fingerprint([item["raw_print"], item["plan"]["noPing"]]):
                problems.append(f"{line_id}: 대사나 목소리 설정이 구운 뒤 바뀌었습니다.")
        elif known.get("state") != "done":
            problems.append(f"{line_id}: 굽기가 끝나지 않았습니다({known.get('state')}).")
        elif known.get("line_fp") != item["line_fp"]:
            problems.append(f"{line_id}: 대사나 목소리 설정이 구운 뒤 바뀌었습니다.")
        elif known.get("sha256") != file_sha256(folder / "오디오" / "대사" / f"{line_id}.wav"):
            problems.append(f"{line_id}: 구운 뒤 음성 파일이 바뀌었습니다.")
    if problems and not ignore:
        raise ToolError(
            "대사 음성이 지금 스펙과 맞지 않습니다. bake-voices --덮어쓰기로 다시 구우세요.\n"
            + "\n".join(f"- {p}" for p in problems)
        )
    return notes + [f"지문 무시: {p}" for p in problems]


# ── mix-audio ────────────────────────────────────────────────────────────────

def duck_envelope(duration: float, intervals: list[tuple[float, float]], rate: int = ENVELOPE_RATE) -> list[float]:
    """BGM에 곱할 선형 크기 곡선. 이동평균 폭의 절반만큼 미리 낮춰 첫 음절부터 다 내려가 있게 한다."""
    count = max(1, int(round(duration * rate)))
    low, high = 10 ** (DUCK_DB / 20), 10 ** (GAP_DB / 20)
    half = int(math.ceil(DUCK_SMOOTH_SEC * rate / 2))
    steps = [high] * count
    for start, end in intervals:
        first = max(0, int(math.floor(start * rate)) - half)
        last = min(count, int(math.ceil(end * rate)) + half + 1)
        for i in range(first, last):
            steps[i] = low
    sums = [0.0]
    for value in steps:
        sums.append(sums[-1] + value)
    envelope = []
    for i in range(count):
        a, b = max(0, i - half), min(count, i + half + 1)
        t = i / rate
        fade = min(1.0, t / BGM_FADE_IN, max(0.0, duration - t) / BGM_FADE_OUT)
        envelope.append((sums[b] - sums[a]) / (b - a) * fade)
    return envelope


def interval_rms(samples, intervals: list[tuple[float, float]], rate: int) -> float:
    """구간 안 표본의 RMS. 파이썬 목록과 NumPy 배열을 모두 받는다."""
    total, count = 0.0, 0
    for start, end in intervals:
        part = samples[max(0, int(round(start * rate))):max(0, int(round(end * rate)))]
        if len(part):
            total += float(part.astype("float64").dot(part)) if hasattr(part, "dot") else math.fsum(x * x for x in part)
            count += len(part)
    return math.sqrt(total / count) if count else 0.0


def voice_over_bgm_db(voice, bgm, intervals: list[tuple[float, float]], rate: int) -> float:
    voice_rms, bgm_rms = interval_rms(voice, intervals, rate), interval_rms(bgm, intervals, rate)
    if voice_rms <= 0:
        raise ToolError("대사 구간에 소리가 없습니다.")
    if bgm_rms <= 0:
        raise ToolError("대사 구간에 배경음악이 없습니다.")
    return 20 * math.log10(voice_rms / bgm_rms)


def check_margin(margin_db: float) -> None:
    if not margin_db >= MIN_MARGIN_DB:
        raise ToolError(f"목소리와 배경음악 차이가 {margin_db:.1f} dB입니다. {MIN_MARGIN_DB:.1f} dB 이상이어야 합니다.")


def mix_fingerprint(spec: dict) -> str:
    return fingerprint({
        "duration": spec["duration_sec"], "bgm": spec["bgm"], "sfx": spec["sfx"],
        "lines": [[l["id"], l["char"], l["start"], l["tts"], l.get("preset")] for l in spec["lines"]],
    })


def decode_mono(path: Path, np, start: float = 0.0, length: float | None = None):
    command: list[object] = [FFMPEG, "-v", "error", "-nostdin"]
    if start:
        command += ["-ss", f"{start:.6f}"]
    command += ["-i", path]
    if length is not None:
        command += ["-t", f"{length:.6f}"]
    command += ["-vn", "-ac", "1", "-ar", SAMPLE_RATE, "-f", "f32le", "-c:a", "pcm_f32le", "pipe:1"]
    return np.frombuffer(run(command, 180, what=f"{path.name} 소리 읽기").stdout, dtype="<f4")


def measure_loudness(path: Path) -> dict:
    text = run([FFMPEG, "-hide_banner", "-nostats", "-nostdin", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
               180, what="음량 재기").stderr.decode("utf-8", "replace")
    summary = text[text.rfind("Summary:"):]
    loud, peak = re.search(r"I:\s*(-?[\d.]+) LUFS", summary), re.search(r"Peak:\s*(-?[\d.]+) dBFS", summary)
    return {"lufs": float(loud.group(1)) if loud else None, "truePeakDb": float(peak.group(1)) if peak else None}


def cmd_mix_audio(args: argparse.Namespace) -> dict:
    spec, spec_dir = load_spec(args.spec)
    folder = Path(args.folder).resolve()
    duration = float(spec["duration_sec"])
    video = Path(args.video).resolve() if args.video else None
    if video:
        check_video_length(probe(video), duration)

    missing = [l["id"] for l in spec["lines"] if not (folder / "오디오" / "대사" / f"{l['id']}.wav").is_file()]
    if missing:
        raise ToolError(f"대사 음성이 없습니다: {', '.join(missing)}. bake-voices를 먼저 실행하세요.")
    for note in check_voice_records(spec, folder, ignore=getattr(args, "ignore_prints", False)):
        log(f"주의: {note}")
    bgm_path = resolve_bgm(spec["bgm"]["path"], spec_dir)
    if bgm_path is None:
        raise ToolError(f"배경음악 파일이 없습니다: {spec['bgm']['path']}")
    bgm_start = float(spec["bgm"]["start_sec"])
    gaps = silence_errors(scan_bgm_silence(bgm_path, bgm_start, duration), spec["bgm"]["start_sec"], duration)
    if gaps:
        raise ToolError("\n".join(gaps))
    sfx_paths = [resolve_sfx(item["file"], spec_dir) for item in spec["sfx"]]
    for item, path in zip(spec["sfx"], sfx_paths):
        if path is None:
            raise ToolError(f"효과음 파일이 없습니다: {item['file']}")

    np = import_numpy()
    total = int(round(duration * SAMPLE_RATE))
    voice = np.zeros(total, dtype=np.float32)
    effects = np.zeros(total, dtype=np.float32)
    timeline, intervals = [], []
    for line in spec["lines"]:
        clip = decode_mono(folder / "오디오" / "대사" / f"{line['id']}.wav", np)
        if not len(clip) or float(np.max(np.abs(clip))) < 1e-4:
            raise ToolError(f"{line['id']} 대사 음성에 소리가 없습니다.")
        begin = int(round(line["start"] * SAMPLE_RATE))
        if begin + len(clip) > total:
            raise ToolError(f"{line['id']} 대사가 영상 끝을 {(begin + len(clip) - total) / SAMPLE_RATE:.2f}초 넘습니다.")
        voice[begin:begin + len(clip)] += clip
        end = line["start"] + len(clip) / SAMPLE_RATE
        if intervals and intervals[-1][1] > line["start"]:
            log(f"주의: {line['id']} 대사가 앞 대사와 {intervals[-1][1] - line['start']:.2f}초 겹칩니다.")
        intervals.append((line["start"], end))
        timeline.append({
            "id": line["id"], "speaker": VOICES[line["char"]]["en"], "who": VOICES[line["char"]]["kr"],
            "kr": line["kr"], "en": line["en"], "start": line["start"], "end": round(end, 3),
        })
    for item, path in zip(spec["sfx"], sfx_paths):
        begin = int(round(item["start"] * SAMPLE_RATE))
        clip = decode_mono(path, np)[:total - begin]
        effects[begin:begin + len(clip)] += clip * np.float32(10 ** (item["gain_db"] / 20))

    bgm = decode_mono(bgm_path, np, float(spec["bgm"]["start_sec"]), duration)[:total]
    if len(bgm) < total - SAMPLE_RATE // 20:
        raise ToolError(f"배경음악이 {(total - len(bgm)) / SAMPLE_RATE:.1f}초 모자랍니다. 시작 지점을 앞당기세요.")
    bgm = np.pad(bgm, (0, total - len(bgm)))
    bgm_rms = interval_rms(bgm, [(0.0, duration)], SAMPLE_RATE)
    if bgm_rms <= 0:
        raise ToolError("배경음악 구간에 소리가 없습니다.")
    curve = np.asarray(duck_envelope(duration, intervals))
    gain = np.interp(np.arange(total) / SAMPLE_RATE, np.arange(len(curve)) / ENVELOPE_RATE, curve)
    bgm = (bgm * (interval_rms(voice, intervals, SAMPLE_RATE) / bgm_rms) * gain).astype(np.float32)

    margin = voice_over_bgm_db(voice, bgm, intervals, SAMPLE_RATE)
    check_margin(margin)
    for row, interval in zip(timeline, intervals):
        row["voiceOverBgmDb"] = round(voice_over_bgm_db(voice, bgm, [interval], SAMPLE_RATE), 1)
        if row["voiceOverBgmDb"] < MIN_MARGIN_DB:
            log(f"주의: {row['id']} 한 줄만 보면 차이가 {row['voiceOverBgmDb']} dB입니다.")

    audio_dir = folder / "오디오"
    master, mp3 = audio_dir / "ep_master_audio.wav", audio_dir / "ep_master_audio.mp3"
    mono = voice + effects + bgm
    with tempfile.TemporaryDirectory(prefix="synk_orig5_mix_") as tmp:
        pcm = Path(tmp) / "mix.f32"
        # 두 채널로 넣어야 loudnorm이 최종 스테레오 크기를 그대로 잰다.
        pcm.write_bytes(np.repeat(mono, 2).astype("<f4").tobytes())
        wav_tmp, mp3_tmp = unique_temp(master, ".tmp.wav"), unique_temp(mp3, ".tmp.mp3")
        try:
            run([FFMPEG, "-y", "-v", "error", "-nostdin", "-f", "f32le", "-ar", SAMPLE_RATE, "-ac", 2, "-i", pcm,
                 "-af", MASTER_FILTER, "-ar", SAMPLE_RATE, "-ac", 2, "-t", f"{duration:.6f}", "-c:a", "pcm_s16le", wav_tmp],
                300, what="마스터 소리 만들기")
            run([FFMPEG, "-y", "-v", "error", "-nostdin", "-i", wav_tmp, "-c:a", "libmp3lame", "-b:a", "192k", mp3_tmp],
                300, what="MP3 만들기")
            loudness = measure_loudness(wav_tmp)
            master_sha, mp3_sha = file_sha256(wav_tmp), file_sha256(mp3_tmp)
            os.replace(wav_tmp, master)
            os.replace(mp3_tmp, mp3)
        finally:
            wav_tmp.unlink(missing_ok=True)
            mp3_tmp.unlink(missing_ok=True)

    timeline_path = audio_dir / "타임라인.json"
    write_json(timeline_path, {
        "episode": spec["episode"], "title": spec["title_kr"], "totalSec": duration,
        "bgm": {"path": spec["bgm"]["path"], "start_sec": spec["bgm"]["start_sec"]},
        "voiceOverBgmDb": round(margin, 1), "master": loudness, "mixFingerprint": mix_fingerprint(spec),
        # compose가 이 값으로 지금 마스터가 이 타임라인과 같은 믹스인지 확인한다.
        "masterSha256": master_sha, "masterMp3Sha256": mp3_sha,
        "timeline": timeline,
        "sfx": [{"label": s["label"], "file": s["file"], "start": s["start"], "gain_db": s["gain_db"]} for s in spec["sfx"]],
    })
    result = {
        "ok": True, "voiceOverBgmDb": round(margin, 1), "master": str(master), "mp3": str(mp3),
        "timeline": str(timeline_path), **loudness,
    }
    if video:
        preview = folder / "영상" / f"{spec['slug']}_소리확인.mp4"
        preview.parent.mkdir(parents=True, exist_ok=True)
        if same_file(preview, video):
            raise ToolError("입력 영상과 소리 확인본의 경로가 같습니다.")
        tmp_preview = unique_temp(preview, ".tmp.mp4")
        try:
            run([FFMPEG, "-y", "-v", "error", "-nostdin", "-i", video, "-i", master, "-map", "0:v:0", "-map", "1:a:0",
                 "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", f"{duration:.6f}", "-movflags", "+faststart", tmp_preview],
                300, what="소리 확인본 만들기")
            os.replace(tmp_preview, preview)
        finally:
            tmp_preview.unlink(missing_ok=True)
        result["preview"] = str(preview)
    return result


def unique_temp(output: Path, suffix: str) -> Path:
    """최종 파일 옆에 겹치지 않는 임시 파일 이름을 만든다. 고정 이름은 입력 파일과 겹쳐 지울 수 있다."""
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, prefix=f".{output.stem}.", suffix=suffix, delete=False) as handle:
        path = Path(handle.name)
    os.chmod(path, 0o644)
    return path


def same_file(a: Path, b: Path) -> bool:
    try:
        return a.resolve() == b.resolve() or (a.exists() and b.exists() and os.path.samefile(a, b))
    except OSError:
        return False


def import_numpy():
    try:
        import numpy
    except ImportError:
        raise ToolError("NumPy가 필요합니다: python -m pip install numpy") from None
    return numpy


# ── compose ──────────────────────────────────────────────────────────────────

def ass_time(centiseconds: int) -> str:
    total = max(0, int(centiseconds))
    return f"{total // 360000}:{total // 6000 % 60:02d}:{total // 100 % 60:02d}.{total % 100:02d}"


def clamp_subtitles(items: list[tuple[float, float]], duration: float) -> list[tuple[int, int]]:
    """자막 구간을 1/100초 정수로 바꾸고, 다음 대사 0.05초 전과 영상 끝을 넘지 않게 자른다."""
    starts = [int(round(start * 100)) for start, _ in items]
    limit = int(math.floor(duration * 100 + 1e-6))
    gap = int(round(SUB_CLEARANCE * 100))
    out = []
    for index, (_, end) in enumerate(items):
        stop = min(int(round(end * 100)), limit)
        if index + 1 < len(items):
            stop = min(stop, starts[index + 1] - gap)
        out.append((starts[index], max(starts[index] + 1, stop)))
    return out


def ass_escape(text: str) -> str:
    """글 안의 중괄호와 역슬래시가 자막 명령으로 읽히지 않게 한다."""
    return text.replace("\\", "\\\u2060").replace("{", "\\{").replace("}", "\\}")


def ass_color(hex_color: str) -> str:
    return f"&H00{hex_color[5:7]}{hex_color[3:5]}{hex_color[1:3]}".upper()


def build_ass(spec: dict, ends: dict[str, float], lang: str) -> str:
    """한 언어의 자막 파일 글을 만든다. ends는 대사 이름마다 소리가 끝나는 초다."""
    style = SUB_STYLE[lang]
    duration = float(spec["duration_sec"])
    font = style["font"]
    common = "0,0,0,0,100,100"
    rows = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "WrapStyle: 2",
        "ScaledBorderAndShadow: yes", "YCbCr Matrix: TV.709", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, "
        "MarginV, Encoding",
        f"Style: Text,{font},52,&H00FFFFFF,&H00FFFFFF,&H30140F0C,&H80000000,{common},0,0,1,3,1,2,40,40,{style['margin']},1",
    ]
    for char, voice in VOICES.items():
        rows.append(
            f"Style: {char},{font},40,{ass_color(voice['color'])},&H00FFFFFF,&H30140F0C,&H80000000,{common},2,0,1,2,1,2,"
            f"40,40,{style['speaker'][2]},1"
        )
    rows.append(f"Style: Watermark,Inter Tight SemiBold,40,&H18FFFFFF,&H00FFFFFF,&H70140F0C,&H80000000,{common},8,0,1,2,1,8,40,40,150,1")
    rows += ["", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]

    spans = clamp_subtitles([(l["start"], ends[l["id"]]) for l in spec["lines"]], duration)
    for line, (start, end) in zip(spec["lines"], spans):
        texts = subtitle_lines(line[lang])
        window = f"{ass_time(start)},{ass_time(end)}"
        margin = style["speaker"][2 if len(texts) > 1 else 1]
        rows.append(f"Dialogue: 1,{window},{line['char']},,0,0,{margin},,{VOICES[line['char']][lang]}")
        rows.append(f"Dialogue: 0,{window},Text,,0,0,0,," + "\\N".join(ass_escape(t) for t in texts))
    stop = int(math.floor(duration * 100 + 1e-6))
    begin = max(0, stop - int(round(WATERMARK_SEC * 100)))
    rows.append(f"Dialogue: 2,{ass_time(begin)},{ass_time(stop)},Watermark,,0,0,0,,{{\\fad(350,0)}}SYNK")
    return "\n".join(rows) + "\n"


def font_path(family: str) -> Path:
    found = next((p for p in FONT_FILES[family] if p.is_file()), None)
    if found is None:
        raise ToolError(f"글꼴 파일이 없습니다: {family}")
    return found


def check_video_length(info: dict, duration: float) -> None:
    if not info["video"]:
        raise ToolError("입력 파일에 영상이 없습니다.")
    if info["video_duration"] < duration - 0.1:
        raise ToolError(f"영상이 {info['video_duration']:.2f}초로 스펙의 {duration}초보다 짧습니다.")


# 내부 마스터 파일 이름마다 타임라인.json에 지문을 적는 칸.
MASTER_PRINTS = {"ep_master_audio.wav": "masterSha256", "ep_master_audio.mp3": "masterMp3Sha256"}


def internal_master(folder: Path, audio: Path) -> Path | None:
    """고른 소리가 mix-audio가 만든 마스터(WAV나 MP3)이면 그 기본 경로를 돌려준다."""
    return next((m for m in (folder / "오디오" / name for name in MASTER_PRINTS) if same_file(audio, m)), None)


def line_ends(spec: dict, folder: Path, master: Path | None) -> dict[str, float]:
    """자막 끝 시각. 내부 마스터(master)를 쓸 때는 믹스 뒤 스펙이나 마스터 파일이 바뀌었으면 멈춘다."""
    path = folder / "오디오" / "타임라인.json"
    own_audio = master is None
    if master is not None:
        data = read_json(path) if path.is_file() else None
        recorded = data.get(MASTER_PRINTS[master.name]) if isinstance(data, dict) else None
        if not isinstance(recorded, str):
            raise ToolError("타임라인.json에 마스터 소리 지문이 없습니다. mix-audio를 다시 실행하세요.")
        if not master.is_file() or file_sha256(master) != recorded:
            raise ToolError("마스터 소리가 타임라인.json과 같은 믹스가 아닙니다(믹스가 중간에 끊겼을 수 있습니다). mix-audio를 다시 실행하세요.")
    if path.is_file():
        data = read_json(path)
        rows = data.get("timeline") if isinstance(data, dict) else None
        rows = rows if isinstance(rows, list) else []
        same = [(r.get("id"), r.get("start")) for r in rows if isinstance(r, dict)] == [(l["id"], l["start"]) for l in spec["lines"]]
        if same and data.get("mixFingerprint"):
            same = data["mixFingerprint"] == mix_fingerprint(spec) or own_audio
        if same and all(_is_number(r.get("end")) for r in rows):
            return {r["id"]: float(r["end"]) for r in rows}
        if not own_audio:
            raise ToolError("믹스한 뒤 스펙이 바뀌었습니다. mix-audio를 다시 실행하세요.")
    return {l["id"]: l["start"] + probe(folder / "오디오" / "대사" / f"{l['id']}.wav")["duration"] for l in spec["lines"]}


def check_fonts_used(ffmpeg_log: str, families: list[str]) -> None:
    """자막 엔진은 글꼴이 없으면 조용히 다른 글꼴로 바꾼다. 실제로 고른 글꼴을 기록에서 확인한다."""
    picked = re.findall(r"fontselect: \((.+?), \d+, \d+\) -> (.+)", ffmpeg_log)
    flat = lambda s: re.sub(r"[^a-z]", "", s.lower())
    for family in families:
        chosen = [result for wanted, result in picked if wanted == family]
        if not chosen or not any(flat(family) in flat(result) for result in chosen):
            raise ToolError(f"자막에 {family} 글꼴이 쓰이지 않았습니다: {chosen or '선택 기록 없음'}")


def render_subtitled(video: Path, audio: Path, ass_text: str, families: list[str], output: Path, duration: float,
                     tmp_out: Path) -> dict:
    """tmp_out에 만들고 규격을 확인한다. 최종 경로로 옮기는 일은 부르는 쪽이 모든 결과를 확인한 뒤 한꺼번에 한다."""
    bt709 = "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"
    with tempfile.TemporaryDirectory(prefix="synk_orig5_sub_") as tmp:
        work = Path(tmp)
        (work / "fonts").mkdir()
        for family in families:
            source = font_path(family)
            shutil.copyfile(source, work / "fonts" / source.name)
        (work / "sub.ass").write_text(ass_text, encoding="utf-8", newline="\n")
        # 작업 폴더 안의 짧은 이름만 넘겨 Windows 드라이브 글자와 한글 경로의 필터 해석 문제를 피한다.
        proc = run([
            FFMPEG, "-y", "-hide_banner", "-nostats", "-nostdin", "-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0",
            "-vf", f"{bt709},ass=filename=sub.ass:fontsdir=fonts,fps=60,format=yuv420p,{bt709}",
            "-t", f"{duration:.6f}", "-fps_mode", "cfr", "-r", 60,
            "-c:v", "libx264", "-preset", "slow", "-crf", 16, "-profile:v", "high",
            "-color_range", "tv", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
            "-c:a", "aac", "-b:a", "192k", "-ar", SAMPLE_RATE, "-ac", 2, "-map_metadata", -1,
            "-movflags", "+faststart+write_colr", tmp_out,
        ], 3600, cwd=work, what=f"{output.name} 렌더링")
        check_fonts_used(proc.stderr.decode("utf-8", "replace"), families)
        info = probe(tmp_out)
        stream = info["video"] or {}
        short = min(info["duration"], info.get("audio_duration") or 0.0) < duration - 0.15
        if (stream.get("width"), stream.get("height")) != (1080, 1920) or abs(info["fps"] - 60) > 0.01 \
                or stream.get("color_space") != "bt709" or short:
            raise ToolError(f"{output.name} 결과 규격이 맞지 않아 교체하지 않았습니다.")
    return {"path": str(output), "duration": round(info["duration"], 3), "fps": round(info["fps"], 3)}


COVER_LAYOUTS = {
    "9x16": {"height": 1920, "crop_y": 0, "shade": 560, "rows": {"brand": (122, 30, 7), "headline": (196, 80, 0), "subline": (266, 36, 4)}},
    "4x5": {"height": 1350, "crop_y": 110, "shade": 400, "rows": {"brand": (52, 25, 6), "headline": (110, 62, 0), "subline": (164, 29, 3)}},
}


def import_pillow():
    try:
        from PIL import Image, ImageDraw, ImageFilter, ImageFont
    except ImportError:
        raise ToolError("Pillow가 필요합니다: python -m pip install pillow") from None
    return Image, ImageDraw, ImageFilter, ImageFont


def draw_cover(frame_path: Path, cover: dict, layout: dict, output: Path) -> None:
    Image, ImageDraw, ImageFilter, ImageFont = import_pillow()
    font_file = str(font_path("Inter Tight Bold"))
    with Image.open(frame_path) as source:
        image = source.convert("RGB").crop((0, layout["crop_y"], 1080, layout["crop_y"] + layout["height"]))

    shade = Image.new("L", (1, layout["height"]), 0)
    for y in range(layout["shade"]):
        ratio = 1 - y / layout["shade"]
        shade.putpixel((0, y), int(round(165 * ratio * ratio * (3 - 2 * ratio))))
    image.paste(Image.new("RGB", image.size, (18, 12, 9)), (0, 0), shade.resize(image.size))

    letters = Image.new("L", image.size, 0)
    pen = ImageDraw.Draw(letters)
    for key, (center_y, size, tracking) in layout["rows"].items():
        text = cover[key].strip().upper()
        while True:
            font = ImageFont.truetype(font_file, size)
            # 앞뒤 글자를 함께 재어 자간을 벌려도 글자쌍 간격(커닝)을 지킨다.
            offsets = [font.getlength(text[:i + 1]) - font.getlength(text[i]) + tracking * i for i in range(len(text))]
            width = font.getlength(text) + tracking * (len(text) - 1)
            if width <= 940 or size <= 18:
                break
            size -= 1
        if width > 1040:
            raise ToolError(f"cover.{key}: 글이 길어 커버 폭에 들어가지 않습니다.")
        left = (1080 - width) / 2
        for char, offset in zip(text, offsets):
            pen.text((left + offset, center_y), char, font=font, fill=255, anchor="lm")
    shadow = Image.new("L", image.size, 0)
    shadow.paste(letters, (0, 3))
    shadow = shadow.filter(ImageFilter.GaussianBlur(5))
    image.paste(Image.new("RGB", image.size, (12, 8, 6)), (0, 0), shadow.point(lambda v: min(255, int(v * 1.1))))
    image.paste(Image.new("RGB", image.size, (255, 255, 255)), (0, 0), letters)

    output.parent.mkdir(parents=True, exist_ok=True)
    tmp = unique_temp(output, ".tmp.png")
    try:
        image.save(tmp, "PNG", optimize=True)
        os.replace(tmp, output)
    finally:
        tmp.unlink(missing_ok=True)


def check_audio_length(info: dict, duration: float) -> None:
    """컨테이너 길이와 오디오 스트림 길이 중 짧은 쪽이 영상 길이를 채워야 한다."""
    if info.get("audio_duration") is None:
        raise ToolError("마스터 소리 파일에 오디오 스트림이 없습니다.")
    if min(info["duration"], info["audio_duration"]) < duration - 0.1:
        raise ToolError("마스터 소리가 영상보다 짧습니다.")


def compose_state_path(folder: Path) -> Path:
    return folder / "영상" / "compose_state.json"


def compose_state_problems(folder: Path) -> list[str]:
    """지난 compose가 파일을 바꾸다 끊겼거나, 그 뒤 완성본이 달라졌으면 그 까닭을 돌려준다. 정상이면 빈 목록이다."""
    path = compose_state_path(folder)
    if not path.is_file():
        return []
    try:
        data = read_json(path)
    except ToolError as exc:
        return [str(exc)]
    files = data.get("files") if isinstance(data, dict) else None
    if not isinstance(files, dict):
        return ["compose_state.json 형식이 맞지 않습니다."]
    problems = [] if data.get("state") == "done" else ["지난 compose가 완성본을 바꾸다 끊겼습니다. compose를 다시 실행하세요."]
    for name, digest in files.items():
        target = folder / name
        if not target.is_file() or file_sha256(target) != digest:
            problems.append(f"{name}: compose가 만든 파일과 다릅니다.")
    return problems


def commit_outputs(staged: list[tuple[Path, Path]], folder: Path, slug: str) -> Path:
    """확인을 마친 임시 파일을 최종 경로로 옮긴다. 여러 파일은 한 번에 바꿀 수 없어 앞뒤로 상태를 적는다."""
    path = compose_state_path(folder)
    state = {
        "state": "committing", "slug": slug, "startedAt": now_text(),
        "files": {final.relative_to(folder).as_posix(): file_sha256(tmp) for tmp, final in staged},
    }
    write_json(path, state)
    for tmp, final in staged:
        os.replace(tmp, final)
    state.update({
        "state": "done", "finishedAt": now_text(),
        "files": {final.relative_to(folder).as_posix(): file_sha256(final) for _, final in staged},
    })
    write_json(path, state)
    return path


def cmd_compose(args: argparse.Namespace) -> dict:
    spec, _ = load_spec(args.spec)
    folder = Path(args.folder).resolve()
    for problem in compose_state_problems(folder):
        log(f"주의: {problem}")
    duration = float(spec["duration_sec"])
    video = Path(args.video).resolve()
    audio = Path(args.audio).resolve() if args.audio else folder / "오디오" / "ep_master_audio.wav"
    # 기본 마스터 WAV나 MP3를 --오디오로 적어도 지문 검사를 건너뛰지 않는다.
    master = internal_master(folder, audio)

    info = probe(video)
    check_video_length(info, duration)
    size = (info["video"].get("width"), info["video"].get("height"))
    if size != (1080, 1920) or abs(info["fps"] - 60) > 0.05:
        raise ToolError(f"1080x1920 60fps 영상이 필요합니다(받은 영상: {size[0]}x{size[1]} {info['fps']:.2f}fps).")
    check_audio_length(probe(audio), duration)
    outputs = {
        "kr": folder / "영상" / f"{spec['slug']}_KR_최종.mp4",
        "en": folder / "영상" / f"{spec['slug']}_EN_synkpulse.mp4",
    }
    covers = {name: folder / "게시" / f"cover_en_{name}.png" for name in COVER_LAYOUTS}
    subtitles = {lang: folder / "자막" / f"{spec['slug']}_{lang.upper()}.ass" for lang in outputs}
    finals = [*outputs.values(), *covers.values(), *subtitles.values()]
    if any(same_file(video, out) or same_file(audio, out) for out in finals):
        raise ToolError("입력 파일과 출력 파일의 경로가 같습니다.")
    ends = line_ends(spec, folder, master)

    # 모든 결과를 임시 파일로 만들고 확인을 다 통과한 뒤에만 한꺼번에 바꾼다. 중간에 실패하면 전 완성본이 그대로 남는다.
    staged: list[tuple[Path, Path]] = []
    try:
        with tempfile.TemporaryDirectory(prefix="synk_orig5_cover_") as tmp:
            frame = Path(tmp) / "frame.png"
            run([FFMPEG, "-y", "-v", "error", "-nostdin", "-ss", f"{spec['cover']['frame_sec']:.6f}", "-i", video,
                 "-frames:v", 1, "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24", frame], 120, what="커버 장면 뽑기")
            if not frame.is_file():
                raise ToolError("커버 장면을 뽑지 못했습니다. cover.frame_sec를 조금 앞당기세요.")
            for name, layout in COVER_LAYOUTS.items():
                staged.append((unique_temp(covers[name], ".tmp.png"), covers[name]))
                draw_cover(frame, spec["cover"], layout, staged[-1][0])

        renders = {}
        for lang, output in outputs.items():
            text = build_ass(spec, ends, lang)
            staged.append((unique_temp(subtitles[lang], ".tmp.ass"), subtitles[lang]))
            staged[-1][0].write_bytes(text.encode("utf-8"))
            log(f"{output.name} 렌더링을 시작합니다.")
            families = sorted({SUB_STYLE[lang]["font"], "Inter Tight SemiBold"})
            staged.append((unique_temp(output, ".tmp.mp4"), output))
            renders[lang] = render_subtitled(video, audio, text, families, output, duration, staged[-1][0])
        state_path = commit_outputs(staged, folder, spec["slug"])
    finally:
        for tmp_path, _ in staged:
            tmp_path.unlink(missing_ok=True)
    return {"ok": True, "videos": renders, "covers": {k: str(v) for k, v in covers.items()}, "state": str(state_path)}


# ── submit-happywan ──────────────────────────────────────────────────────────

def check_happywan_inputs(prompt: object, duration_sec: float) -> int:
    """참조 이미지를 밖으로 올리기 전에 거절될 값을 먼저 막는다. 제출할 초를 돌려준다."""
    if not _is_text(prompt) or len(prompt) > PROMPT_MAX:
        raise ToolError(f"영상 지시문은 1자에서 {PROMPT_MAX}자 사이여야 합니다.")
    if not _is_number(duration_sec):
        raise ToolError("영상 길이는 2초에서 45초까지입니다.")
    duration = math.ceil(duration_sec - 1e-6)
    if not 2 <= duration <= 45:
        raise ToolError("영상 길이는 2초에서 45초까지입니다.")
    return duration


HAPPYWAN_FIXED = {"resolution": "720p", "aspect_ratio": "9:16", "audio": False}


def happywan_request_print(prompt: str, duration: int, reference_shas: list[str]) -> str:
    """제출 내용의 지문. 올릴 때마다 바뀌는 주소 대신 로컬 참조 이미지의 SHA-256을 순서대로 쓴다."""
    return fingerprint({"prompt": prompt, "duration_sec": duration, **HAPPYWAN_FIXED, "references": list(reference_shas)})


def read_jobs(path: Path) -> list[dict]:
    jobs = read_json(path) if path.is_file() else []
    if not isinstance(jobs, list) or not all(isinstance(j, dict) for j in jobs):
        raise ToolError("제출기록 파일은 JSON 객체의 목록이어야 합니다.")
    return jobs


def save_job(path: Path, job: dict) -> None:
    """제출기록을 다시 읽어 이 작업 한 줄만 더하거나 바꾼다. 그사이 다른 실행이 적은 접수 번호를 지우지 않는다."""
    jobs = read_jobs(path)
    mark = "jobId" if job.get("jobId") else "request_id"
    index = next((i for i, j in enumerate(jobs) if j.get(mark) == job[mark]), None)
    if index is None:
        jobs.append(job)
    else:
        jobs[index] = job
    write_json(path, jobs)


def find_job(jobs: list[dict], request_print: str, payload_print: str | None = None) -> dict | None:
    """같은 내용으로 낸 작업 가운데 실패하지 않은 마지막 것. 접수 번호 없이 잠긴 작업이면 멈춘다."""
    job = next((
        j for j in reversed(jobs) if j.get("state") != "failed" and (
            j.get("request_print") == request_print
            # request_print가 없던 옛 기록은 주소가 든 본문 지문으로 찾는다.
            or (payload_print is not None and "request_print" not in j and j.get("payload") == payload_print))
    ), None)
    if job is not None and job.get("state") == "submitting":
        raise ToolError(
            f"같은 내용의 제출이 {job.get('startedAt', '전')}에 나간 뒤 접수 번호가 기록되지 않았습니다. "
            "값을 치렀을 수 있으니 fal 대시보드를 확인하고, 새로 내려면 --다시제출을 쓰세요."
        )
    return job


def build_happywan_payload(prompt: str, image_urls: list[str], duration_sec: float) -> dict:
    """제출할 JSON만 만든다. 키는 인자로도 받지 않는다."""
    duration = check_happywan_inputs(prompt, duration_sec)
    if not 1 <= len(image_urls) <= MAX_REFS:
        raise ToolError(f"참조 이미지는 1장에서 {MAX_REFS}장까지입니다(지금 {len(image_urls)}장).")
    if not all(isinstance(u, str) and u.startswith("https://") for u in image_urls):
        raise ToolError("참조 이미지 주소는 https여야 합니다.")
    return {
        "prompt": prompt, "reference_image_urls": list(image_urls), "duration": duration, **HAPPYWAN_FIXED,
    }


def select_references(spec: dict, folder: Path, spec_dir: Path, limit: int) -> list[Path]:
    """스펙 목록, 편 폴더의 참조이미지, 정본 표정컷 순으로 고른다."""
    config = spec.get("happywan") if isinstance(spec.get("happywan"), dict) else {}
    wanted = config.get("references")
    if wanted is not None:
        if not isinstance(wanted, list) or not wanted or not all(_is_text(w) for w in wanted):
            raise ToolError("happywan.references: 그림 이름이나 경로의 목록이어야 합니다.")
        paths = []
        for item in wanted:
            name = item if Path(item).suffix.lower() in IMAGE_TYPES else item + ".webp"
            path = _resolve(name, [folder / "참조이미지", EXPRESSION_DIR, ROOT, spec_dir])
            if path is None:
                raise ToolError(f"참조 이미지가 없습니다: {item}")
            paths.append(path)
        if len(paths) > limit:
            # 조용히 자르면 지시문의 Image 번호가 어긋난다.
            raise ToolError(f"참조 이미지가 {len(paths)}장입니다. 줄이거나 --최대참조를 올리세요(최대 {MAX_REFS}장).")
        return paths
    own = folder / "참조이미지"
    paths = sorted(p for p in own.iterdir() if p.suffix.lower() in IMAGE_TYPES) if own.is_dir() else []
    if paths:
        if len(paths) > limit:
            raise ToolError(f"참조이미지 폴더에 {len(paths)}장이 있습니다. 줄이거나 --최대참조를 올리세요(최대 {MAX_REFS}장).")
        return paths
    cast = list(dict.fromkeys(line["char"] for line in spec["lines"]))
    sheets = [sorted(EXPRESSION_DIR.glob(f"{char}_*.webp")) for char in cast]
    if not all(sheets):
        raise ToolError("정본 표정컷이 이 작업본에 없습니다. happywan.references를 적거나 파일을 받아 오세요.")
    if limit < len(sheets):
        raise ToolError(f"등장 화자가 {len(sheets)}명인데 --최대참조가 {limit}장입니다. 모든 화자가 한 장씩 들어가게 {len(sheets)} 이상으로 올리세요.")
    # 장수가 모자라도 모든 등장인물이 들어가게 한 장씩 돌아가며 고르고, 그다음 인물별로 묶는다.
    picked = [sheet[i] for i in range(max(map(len, sheets))) for sheet in sheets if i < len(sheet)][:limit]
    return [p for sheet in sheets for p in sheet if p in picked]


def upload_references(paths: list[Path], folder: Path, key: str) -> list[str]:
    cache_path = folder / "참조이미지" / "expr_fal_urls.json"
    cache = read_json(cache_path) if cache_path.is_file() else {}
    if not isinstance(cache, dict):
        raise ToolError("expr_fal_urls.json은 JSON 객체여야 합니다.")
    urls = []
    for path in paths:
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        saved = cache.get(path.name, cache.get(path.stem))
        # 예전 편의 캐시는 이름과 주소만 있어 그 주소의 그림이 지금 파일과 같은지 모른다. 지문이 맞을 때만 다시 쓴다.
        url = None
        if isinstance(saved, dict) and saved.get("sha256") == digest:
            url = saved.get("url")
        if not (isinstance(url, str) and url.startswith("https://")):
            log(f"참조 이미지 올리기: {path.name}")
            kind = IMAGE_TYPES[path.suffix.lower()]
            ticket = send_json(
                "POST", FAL_UPLOAD_URL, "참조 이미지 올리기 준비",
                {"Authorization": f"Key {key}", "Content-Type": "application/json"},
                json.dumps({"content_type": kind, "file_name": f"{digest[:16]}{path.suffix.lower()}"}).encode("utf-8"), 60,
            )
            url, target = ticket.get("file_url"), ticket.get("upload_url")
            if not all(isinstance(u, str) and u.startswith("https://") for u in (url, target)):
                raise ToolError("참조 이미지 올리기 응답에 주소가 없습니다.")
            send("PUT", target, "참조 이미지 올리기", {"Content-Type": kind}, data, 180, authed=False)
            cache[path.name] = {"url": url, "sha256": digest}
            write_json(cache_path, cache)
        urls.append(url)
    return urls


def queue_url(value: object) -> str:
    """키를 보낼 상태 주소는 fal 대기열 서버일 때만 믿는다."""
    if not isinstance(value, str) or urllib.parse.urlsplit(value)[:2] != ("https", "queue.fal.run"):
        raise ToolError("대기열 상태 주소가 올바르지 않습니다.")
    return value


def wait_for_result(job: dict, key: str, timeout: float, interval: float = 10.0) -> dict:
    headers = {"Authorization": f"Key {key}"}
    deadline = time.monotonic() + timeout
    previous = None
    while True:
        remaining = max(0.0, deadline - time.monotonic())
        try:
            status = send_json("GET", queue_url(job["status_url"]), "진행 상태 확인", headers,
                               timeout=min(60.0, max(5.0, remaining))).get("status")
        except ApiError as exc:
            if exc.status is not None and exc.status < 500 and exc.status != 429:
                raise
            status = previous
        if status != previous:
            log(f"영상 생성 상태: {status}")
            previous = status
        if status == "COMPLETED":
            return send_json("GET", queue_url(job["response_url"]), "영상 결과 받기", headers, timeout=60)
        if status not in (None, "IN_QUEUE", "IN_PROGRESS"):
            raise ToolError(f"영상 생성이 끝나지 못했습니다(상태: {status}).")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise ApiError("기다리는 시간이 지났습니다. 같은 명령을 다시 실행하면 새로 결제하지 않고 이어서 받습니다.")
        time.sleep(min(interval, remaining))


def cmd_submit_happywan(args: argparse.Namespace) -> dict:
    spec, spec_dir = load_spec(args.spec)
    folder = Path(args.folder).resolve()
    if not 1 <= args.max_refs <= MAX_REFS:
        raise ToolError(f"--최대참조는 1에서 {MAX_REFS} 사이여야 합니다.")
    config = spec.get("happywan") if isinstance(spec.get("happywan"), dict) else {}
    prompt = config.get("prompt")
    prompt_file = folder / "영상지시문.txt"
    if prompt is None and prompt_file.is_file():
        prompt = prompt_file.read_text(encoding="utf-8-sig").strip()
    if not _is_text(prompt):
        raise ToolError("영상 지시문이 없습니다. 스펙의 happywan.prompt나 편 폴더의 영상지시문.txt에 적으세요.")
    # 거절될 지시문이나 길이로 그림부터 밖에 올리지 않게 먼저 본다.
    duration = check_happywan_inputs(prompt, spec["duration_sec"])
    references = select_references(spec, folder, spec_dir, args.max_refs)

    jobs_path = folder / "영상" / f"{spec['slug']}_제출기록.json"
    jobs = read_jobs(jobs_path)
    reference_shas = [file_sha256(p) for p in references]
    request_print = happywan_request_print(prompt, duration, reference_shas)

    key = load_key("FAL_KEY", "fal_unmet23.txt", "last", args.key_file)
    # 이미 낸 작업이면 그림을 다시 올리지 않고 이어서 쓴다.
    job = None if args.resubmit else find_job(jobs, request_print)
    if job is None:
        payload = build_happywan_payload(prompt, upload_references(references, folder, key), spec["duration_sec"])
        if [file_sha256(p) for p in references] != reference_shas:
            raise ToolError("올리는 동안 참조 이미지가 바뀌었습니다. 다시 실행하세요.")
        payload_print = fingerprint(payload)
        # 올리는 동안 다른 실행이 같은 내용을 냈을 수 있으니 최신 기록에서 한 번 더 찾는다.
        job = None if args.resubmit else find_job(read_jobs(jobs_path), request_print, payload_print)

    if job is None:
        log(f"영상 생성을 제출합니다({payload['duration']}초, 참조 {len(references)}장).")
        # 보내기 전에 잠금 기록부터 남긴다. 접수 뒤 기록 전에 끊겨도 다음 실행이 묻지 않고 다시 결제하지 않는다.
        job = {
            "jobId": os.urandom(8).hex(), "request_print": request_print, "payload": payload_print, "state": "submitting", "duration": payload["duration"],
            "references": [p.name for p in references], "startedAt": now_text(),
        }
        save_job(jobs_path, job)
        try:
            answer = send_json(
                "POST", HAPPYWAN_URL, "영상 생성 제출",
                {"Authorization": f"Key {key}", "Content-Type": "application/json"},
                json.dumps(payload, ensure_ascii=False).encode("utf-8"), 120,
            )
        except ApiError as exc:
            if exc.status is None:
                raise ToolError(f"{exc} 접수됐을 수 있으니 다시 제출하기 전에 fal 대시보드를 확인하세요.") from None
            if exc.status < 500:
                # 서버가 받지 않았다고 분명히 답했다. 잠금을 풀어 다음 실행이 다시 낼 수 있게 한다.
                job["state"], job["error"] = "failed", f"HTTP {exc.status}"
                save_job(jobs_path, job)
            raise
        request_id = answer.get("request_id")
        if not isinstance(request_id, str) or not re.fullmatch(r"[0-9A-Za-z_\-]{8,80}", request_id):
            raise ToolError("제출 응답에 접수 번호가 없습니다. fal 대시보드를 확인하세요.")
        base = f"{HAPPYWAN_URL}/requests/{request_id}"
        job.update({
            "request_id": request_id, "state": "submitted",
            "status_url": answer.get("status_url") or f"{base}/status", "response_url": answer.get("response_url") or base,
            "submittedAt": now_text(),
        })
        # 기다리거나 받기 전에 접수 번호부터 남긴다.
        save_job(jobs_path, job)
    else:
        log("같은 내용으로 이미 제출한 작업을 이어서 씁니다.")
        job.setdefault("request_print", request_print)

    raw = folder / "영상" / f"{spec['slug']}_원본_{job['request_id'][:13]}.mp4"
    if not raw.is_file():
        try:
            result = wait_for_result(job, key, args.wait_minutes * 60)
        except ToolError as exc:
            # 서버가 거절한 작업만 실패로 닫는다. 연결 문제는 다음 실행이 이어받는다.
            if not isinstance(exc, ApiError) or exc.status in (400, 404, 422):
                job["state"] = "failed"
                save_job(jobs_path, job)
            raise
        video_url = (result.get("video") or {}).get("url") if isinstance(result.get("video"), dict) else None
        if not isinstance(video_url, str):
            job["state"] = "failed"
            save_job(jobs_path, job)
            raise ToolError("결과에 영상 주소가 없습니다.")
        data = send("GET", video_url, "원본 영상 받기", timeout=600, authed=False)
        if data[4:8] != b"ftyp":
            raise ToolError("받은 파일이 MP4 영상이 아닙니다.")
        atomic_write(raw, data)
    job["state"], job["file"] = "done", raw.name
    save_job(jobs_path, job)

    output = {"ok": True, "requestId": job["request_id"], "raw": str(raw)}
    if args.smooth:
        smooth = folder / "영상" / f"{spec['slug']}_60fps_1080p.mp4"
        log("60fps 보정을 시작합니다.")
        # 보정 도구의 기본 모드가 24fps 시네마로 바뀌었으니 60fps를 꼭 적는다.
        run([sys.executable, "-X", "utf8", SMOOTH_TOOL, "smooth", raw, smooth, "--모드", "60fps",
             "--크기", "1080x1920", "--crf", 16, "--검증"], 4 * 3600, what="60fps 보정")
        output["smooth"] = str(smooth)
    return output


# ── CLI ──────────────────────────────────────────────────────────────────────

def cmd_validate(args: argparse.Namespace) -> dict:
    path = Path(args.spec).resolve()
    try:
        spec = read_json(path)
    except ToolError as exc:
        return {"ok": False, "errors": [str(exc)], "warnings": [], "voicePlan": []}
    return validate_spec(spec, path.parent)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="SYNK 오리지널 6종 숏폼 통합 제작 도구")
    commands = parser.add_subparsers(dest="command", required=True)

    def add(name: str, handler, text: str, needs_folder: bool = True) -> argparse.ArgumentParser:
        sub = commands.add_parser(name, help=text, description=text)
        sub.set_defaults(handler=handler)
        sub.add_argument("--스펙", dest="spec", required=True, help="에피소드 스펙 JSON")
        if needs_folder:
            sub.add_argument("--폴더", dest="folder", required=True, help="편 폴더")
        sub.add_argument("--json", dest="as_json", action="store_true", help="결과를 JSON 한 덩어리로 출력")
        return sub

    add("validate", cmd_validate, "스펙, 자막, 금지 표현, BGM 구간을 검사", needs_folder=False)
    bake = add("bake-voices", cmd_bake_voices, "대사 음성을 굽고 캐릭터 소리로 마감")
    bake.add_argument("--덮어쓰기", dest="overwrite", action="store_true", help="완성 파일이 있어도 다시 굽기(비용 발생)")
    mix = add("mix-audio", cmd_mix_audio, "대사, 효과음, BGM을 한 마스터로 믹싱")
    mix.add_argument("--영상", dest="video", help="길이를 맞춰 보고 소리를 얹은 확인본도 만들 영상")
    mix.add_argument("--지문무시", dest="ignore_prints", action="store_true",
                     help="굽기기록과 지금 대사가 달라도 믹싱(손으로 고친 음성을 쓸 때만)")
    compose = add("compose", cmd_compose, "한국어판과 영문판 영상, 커버 두 장을 완성")
    compose.add_argument("--영상", dest="video", required=True, help="1080x1920 60fps 영상")
    compose.add_argument("--오디오", dest="audio", help="마스터 소리(기본: 오디오/ep_master_audio.wav)")
    submit = add("submit-happywan", cmd_submit_happywan, "참조 이미지로 영상을 제출하고 원본을 저장(비용 발생)")
    submit.add_argument("--키파일", dest="key_file", help="fal 키 파일(기본: FAL_KEY 또는 ~/SYNK_보안/fal_unmet23.txt)")
    submit.add_argument("--최대참조", dest="max_refs", type=int, default=DEFAULT_REFS, help="참조 이미지 최대 장수(기본 12, 최대 50)")
    submit.add_argument("--대기분", dest="wait_minutes", type=float, default=40, help="결과를 기다릴 분(기본 40)")
    submit.add_argument("--다시제출", dest="resubmit", action="store_true", help="같은 내용도 새로 제출(비용 다시 발생)")
    submit.add_argument("--스무딩", dest="smooth", action="store_true", help="받은 뒤 1080x1920 60fps로 보정")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        result = args.handler(args)
    except KeyboardInterrupt:
        log("멈췄습니다.")
        return 130
    except Exception as exc:  # 어떤 실패도 키가 든 추적 기록을 그대로 내보내지 않는다.
        message = str(exc) if isinstance(exc, ToolError) else f"{type(exc).__name__}: {exc}"
        result = {"ok": False, "errors": [redact(message)], "warnings": []}

    if args.as_json:
        print(redact(json.dumps(result, ensure_ascii=False, indent=2)))
    elif result["ok"]:
        print("통과" if args.command == "validate" else "완료")
        for warning in result.get("warnings", []):
            print(f"주의: {warning}")
        if args.command != "validate":
            print(redact(json.dumps(result, ensure_ascii=False, indent=2)))
    else:
        for error in result["errors"]:
            print(redact(f"오류: {error}"), file=sys.stderr)
        for warning in result.get("warnings", []):
            print(redact(f"주의: {warning}"), file=sys.stderr)
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
