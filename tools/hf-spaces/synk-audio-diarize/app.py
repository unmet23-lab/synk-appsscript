"""SYNK Audio Diarize & SRT — ZeroGPU Space.

synkbrief 롱폼 라디오 코너 음성 → 화자 분리 + 한국어 정밀 자막(.srt) + 좌우 파형 배치 JSON.
설계 계약: docs/마케팅/synkbrief_AI토론라디오_설계.md 5-2절.
두 번째 탭은 비공개 보컬 분리(`/separate_vocals`)다 — 노래를 목소리와 바탕(반주) 두 파일로 나눈다.

ZeroGPU 규칙
- 모델은 CPU에만 미리 올려 두고(top-level CUDA 금지), GPU 함수 안에서만 cuda로 옮긴다.
- requirements.txt에 spaces 판을 적지 않는다(런타임이 넣는다).
- spaces가 없는 로컬에서도 순수 헬퍼를 시험할 수 있게 폴백 데코레이터를 둔다.
"""

from __future__ import annotations

# spaces는 torch보다 먼저 import한다(ZeroGPU 권장 순서).
try:
    import spaces  # type: ignore
except ImportError:  # 로컬 시험용 폴백
    class _SpacesFallback:
        @staticmethod
        def GPU(fn=None, **_kwargs):
            if callable(fn):
                return fn

            def _decorator(func):
                return func

            return _decorator

    spaces = _SpacesFallback()  # type: ignore

import bisect
import glob
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from typing import Any

import numpy as np

try:
    import torch  # type: ignore
except ImportError:  # 로컬 헬퍼 시험용
    torch = None  # type: ignore

try:
    import gradio as gr  # type: ignore
except ImportError:  # 로컬 헬퍼 시험용
    gr = None  # type: ignore

try:
    import torchaudio  # type: ignore
except ImportError:  # 로컬 헬퍼 시험용
    torchaudio = None  # type: ignore

ENGINE = "synk-audio-diarize"
ASR_MODEL_ID = "openai/whisper-large-v3-turbo"
SV_MODEL_ID = "anton-l/wav2vec2-base-superb-sv"
SR = 16000
LANGUAGES = ["ko", "en", "ja", "auto"]

# 세그먼트 규칙
SEG_GAP_SEC = 0.65
SEG_MAX_SEC = 8.0
SEG_MAX_CHARS = 38
SENTENCE_END = (".", "?", "!", "。", "？", "！")

# 화자 분리 규칙
EMB_MIN_SEC = 0.35
EMB_TARGET_SEC = 0.6
EMB_MAX_SEC = 12.0
EMB_BATCH = 16
SMOOTH_MAX_SEC = 0.4
SPLIT_MIN_SEC = 1.2  # 화자 분리용으로 쪼갤 때 이보다 긴 발화부터 고른다
SPLIT_MIN_GAP_SEC = 0.12  # 이만큼 벌어진 단어 사이가 있으면 거기서 쪼갠다
PAIR_SAME_SPEAKER_COS = 0.72  # 세그먼트가 2~4개뿐일 때 같은 화자로 보는 유사도
SMALL_SILHOUETTE_MIN = 0.15  # 세그먼트 3~4개에서 이보다 낮으면 한 명으로 본다

# F0 규칙
F0_MIN_HZ = 70.0
F0_MAX_HZ = 380.0
F0_SPLIT_MIN_DIFF_HZ = 15.0

# 환각 필터
SILENCE_DBFS = -45.0
HALLUCINATION_QUIET_DBFS = -42.0
HALLUCINATION_PHRASES = (
    "thank you for watching",
    "thanks for watching",
    "please subscribe",
    "시청해 주셔서 감사합니다",
    "시청해주셔서 감사합니다",
    "mbc 뉴스",
    "kbs 뉴스",
    "sbs 뉴스",
    "구독과 좋아요",
    "자막 제공",
    "다음 영상에서 만나요",
    "ご視聴ありがとうございました",
)

# SRT 규칙
SRT_WRAP_CHARS = 42
SRT_MIN_CUE_MS = 200

# 보컬 분리 규칙
SEP_MODEL_NAME = "torchaudio HDEMUCS_HIGH_MUSDB_PLUS"
SEP_SR = 44100
MAX_SEP_SEC = 600  # 최대 10분
SEP_SEGMENT_SEC = 10.0
SEP_OVERLAP_SEC = 1.0


# ---------------------------------------------------------------------------
# 오디오 입출력
# ---------------------------------------------------------------------------

def probe_duration_sec(path: str) -> float | None:
    """ffprobe로 길이(초)를 읽는다. 실패하면 None."""
    if not path or not os.path.exists(path) or shutil.which("ffprobe") is None:
        return None
    try:
        out = subprocess.run(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1", path,
            ],
            capture_output=True, text=True, timeout=30, check=False,
        )
        value = float(out.stdout.strip().splitlines()[0])
        return value if value > 0 else None
    except Exception:
        return None


def _calc_duration(audio_path, *args, **kwargs) -> int:
    """@spaces.GPU 동적 길이: 오디오 1분당 약 18초 + 45초, 60~300초."""
    duration_sec = probe_duration_sec(audio_path) if isinstance(audio_path, str) else None
    if duration_sec is None:
        return 180
    return int(min(300, max(60, duration_sec * 0.3 + 45)))


def decode_audio(path: str) -> np.ndarray:
    """ffmpeg로 16kHz 모노 float32 WAV로 디코딩한 뒤 soundfile로 읽는다."""
    import soundfile as sf  # 지연 import(로컬 헬퍼 시험에 필요 없음)

    tmp_dir = tempfile.mkdtemp(prefix="synk-diarize-")
    wav_path = os.path.join(tmp_dir, "input16k.wav")
    try:
        proc = subprocess.run(
            [
                "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                "-protocol_whitelist", "file,pipe",
                "-i", path, "-vn", "-ac", "1", "-ar", str(SR),
                "-c:a", "pcm_f32le", wav_path,
            ],
            capture_output=True, text=True, timeout=600, check=False,
        )
        if proc.returncode != 0 or not os.path.exists(wav_path):
            raise RuntimeError(f"ffmpeg 디코딩 실패: {proc.stderr.strip()[:400]}")
        audio, sr = sf.read(wav_path, dtype="float32", always_2d=False)
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        if sr != SR:
            raise RuntimeError(f"예상하지 못한 샘플레이트 {sr}")
        return np.ascontiguousarray(audio, dtype=np.float32)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def rms_dbfs(audio: np.ndarray, start: float, end: float, sr: int = SR) -> float:
    a = max(0, int(start * sr))
    b = min(len(audio), int(end * sr))
    if b <= a:
        return -120.0
    seg = audio[a:b].astype(np.float64)
    rms = float(np.sqrt(np.mean(seg * seg)))
    return 20.0 * np.log10(max(rms, 1e-6))


# ---------------------------------------------------------------------------
# 단어 → 발화 세그먼트
# ---------------------------------------------------------------------------

def normalize_words(chunks: list[dict], total_sec: float | None = None) -> list[dict]:
    """Whisper chunks([{text, timestamp:(s,e)}])를 [{word,start,end}]로. 빠진 시각을 메운다."""
    raw: list[tuple[str, float | None, float | None]] = []
    for ch in chunks or []:
        text = ch.get("text") if isinstance(ch, dict) else None
        if text is None:
            text = ch.get("word", "") if isinstance(ch, dict) else ""
        ts = ch.get("timestamp") if isinstance(ch, dict) else None
        if ts is None and isinstance(ch, dict):
            ts = (ch.get("start"), ch.get("end"))
        s, e = (ts or (None, None))[:2] if ts else (None, None)
        if not str(text).strip():
            continue
        raw.append((str(text), _as_float(s), _as_float(e)))

    words: list[dict] = []
    prev_end = 0.0
    for i, (text, s, e) in enumerate(raw):
        if s is None:
            s = prev_end
        s = max(s, 0.0)
        if e is None or e < s:
            nxt = next((r[1] for r in raw[i + 1:] if r[1] is not None), None)
            if nxt is not None and nxt > s:
                e = min(nxt, s + 1.0)
            else:
                e = s + max(0.2, min(1.0, 0.08 * len(text.strip())))
        if total_sec is not None:
            e = min(e, total_sec)
            s = min(s, e)
        if e <= s:
            e = s + 0.05
            if total_sec is not None:  # 보정한 끝도 파일 길이를 넘지 않는다
                e = min(e, total_sec)
                if e <= s and s > 0:
                    s = max(0.0, e - 0.01)
        words.append({"word": text, "start": float(s), "end": float(e)})
        prev_end = e
    return words


def _as_float(v) -> float | None:
    try:
        if v is None:
            return None
        f = float(v)
        return f if np.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _join_words(words: list[dict]) -> str:
    text = "".join(w["word"] for w in words)
    return re.sub(r"\s+", " ", text).strip()


def build_segments(words: list[dict]) -> list[dict]:
    """문장 부호, 0.65초 침묵, 최대 8초, 최대 38자 기준으로 발화를 묶는다."""
    segments: list[dict] = []
    cur: list[dict] = []

    def flush():
        if cur:
            text = _join_words(cur)
            if text:
                segments.append({
                    "start": cur[0]["start"],
                    "end": max(w["end"] for w in cur),
                    "text": text,
                    "words": list(cur),
                })
            cur.clear()

    for w in words:
        if cur:
            gap = w["start"] - cur[-1]["end"]
            new_dur = w["end"] - cur[0]["start"]
            new_len = len(_join_words(cur + [w]))
            if gap >= SEG_GAP_SEC or new_dur > SEG_MAX_SEC or new_len > SEG_MAX_CHARS:
                flush()
        cur.append(w)
        if w["word"].strip().endswith(SENTENCE_END):
            flush()
    flush()
    return segments


def _ensure_min_segments(segments: list[dict], min_count: int = 2, allow_short: bool = True) -> list[dict]:
    """발화가 한 덩어리로 묶여 화자 임베딩을 건너뛰는 일을 막으려고 단어 경계에서 쪼갠다.

    가장 긴 단어 간격에서, 뚜렷한 간격이 없으면 시간 중앙에 가장 가까운 단어 경계에서 나눈다.
    allow_short면 긴 발화가 없을 때 짧은 발화도 나눠 요청한 수를 채운다(화자 수 자동일 때는 끈다).
    """
    out = list(segments)
    while len(out) < min_count:
        multi = [i for i, s in enumerate(out) if len(s["words"]) >= 2]
        able = [i for i in multi if out[i]["end"] - out[i]["start"] >= SPLIT_MIN_SEC]
        if not able and allow_short:
            able = multi
        if not able:
            break
        i = max(able, key=lambda j: out[j]["end"] - out[j]["start"])
        words = out[i]["words"]
        cuts = range(1, len(words))
        gaps = {c: words[c]["start"] - words[c - 1]["end"] for c in cuts}
        cut = max(cuts, key=lambda c: gaps[c])
        if gaps[cut] < SPLIT_MIN_GAP_SEC:
            mid = (out[i]["start"] + out[i]["end"]) / 2.0
            cut = min(cuts, key=lambda c: abs(words[c]["start"] - mid))
        out[i:i + 1] = [
            {"start": part[0]["start"], "end": max(w["end"] for w in part), "text": _join_words(part), "words": part}
            for part in (words[:cut], words[cut:])
        ]
    return out


def is_hallucination(text: str, level_dbfs: float) -> bool:
    if level_dbfs < SILENCE_DBFS:
        return True
    norm = re.sub(r"[\s.!?,~]+", " ", text.lower()).strip()
    if level_dbfs < HALLUCINATION_QUIET_DBFS:
        return any(p in norm for p in HALLUCINATION_PHRASES)
    return False


def filter_hallucinations(segments: list[dict], audio: np.ndarray) -> tuple[list[dict], list[dict]]:
    kept, dropped = [], []
    for seg in segments:
        level = rms_dbfs(audio, seg["start"], seg["end"])
        (dropped if is_hallucination(seg["text"], level) else kept).append(seg)
    return kept, dropped


# ---------------------------------------------------------------------------
# 화자 임베딩 · 군집
# ---------------------------------------------------------------------------

def embedding_window(start: float, end: float, total_sec: float) -> tuple[float, float]:
    """짧은 세그먼트는 앞뒤로 늘려 0.6초를 확보하고, 긴 것은 가운데 12초만 쓴다."""
    s, e = float(start), float(end)
    dur = e - s
    if dur < EMB_TARGET_SEC:
        pad = (EMB_TARGET_SEC - dur) / 2.0
        s, e = s - pad, e + pad
        if s < 0:
            e, s = e - s, 0.0
        if e > total_sec:
            s, e = max(0.0, s - (e - total_sec)), total_sec
    elif dur > EMB_MAX_SEC:
        mid = (s + e) / 2.0
        s, e = mid - EMB_MAX_SEC / 2.0, mid + EMB_MAX_SEC / 2.0
    return max(0.0, s), min(total_sec, e)


def choose_num_clusters(embeddings: np.ndarray, requested: int) -> int:
    n = int(embeddings.shape[0]) if embeddings is not None else 0
    requested = int(requested)
    if n < 2 or requested == 1:
        return 1
    if requested >= 2:
        return min(requested, n)  # 세그먼트가 모자라도 한 명으로 뭉개지 않는다
    if n == 2:  # 실루엣은 세그먼트 3개부터 잴 수 있어 두 임베딩의 유사도로 판정한다
        return 2 if float(np.dot(embeddings[0], embeddings[1])) < PAIR_SAME_SPEAKER_COS else 1
    if n in (3, 4):  # 실루엣은 k=n을 잴 수 없어, 모든 쌍이 뚜렷이 다르면 모두 다른 화자로 본다
        sims = embeddings @ embeddings.T
        if float(sims[np.triu_indices(n, 1)].max()) < PAIR_SAME_SPEAKER_COS:
            return n
    # requested == 0 → 2~4명 자동 선택(코사인 실루엣)
    from sklearn.metrics import silhouette_score

    best_k, best_score = 1, -1.0
    for k in range(2, min(4, n - 1) + 1):
        labels = cluster_embeddings(embeddings, k)
        if len(set(labels.tolist())) < 2:
            continue
        try:
            score = float(silhouette_score(embeddings, labels, metric="cosine"))
        except Exception:
            continue
        if score > best_score:
            best_k, best_score = k, score
    if n in (3, 4) and best_score < SMALL_SILHOUETTE_MIN:
        return 1
    return best_k


def cluster_embeddings(embeddings: np.ndarray, k: int) -> np.ndarray:
    n = int(embeddings.shape[0])
    if k <= 1 or n < 2:
        return np.zeros(n, dtype=int)
    from sklearn.cluster import AgglomerativeClustering

    model = AgglomerativeClustering(n_clusters=k, metric="cosine", linkage="average")
    return model.fit_predict(embeddings).astype(int)


def smooth_labels(segments: list[dict], labels: list[int]) -> list[int]:
    """앞뒤가 같은 화자인 0.4초 이하 세그먼트는 앞뒤 화자로 고친다. 그 화자의 유일한 발화면 둔다."""
    out = list(labels)
    for i in range(1, len(out) - 1):
        dur = segments[i]["end"] - segments[i]["start"]
        if dur <= SMOOTH_MAX_SEC and out[i - 1] == out[i + 1] != out[i] and out.count(out[i]) > 1:
            out[i] = out[i - 1]
    return out


def relabel_by_first_appearance(labels: list[int]) -> list[int]:
    mapping: dict[int, int] = {}
    for lab in labels:
        if lab not in mapping:
            mapping[lab] = len(mapping)
    return [mapping[lab] for lab in labels]


# ---------------------------------------------------------------------------
# F0 · 좌우 배치
# ---------------------------------------------------------------------------

def estimate_f0_values(
    audio: np.ndarray,
    sr: int = SR,
    fmin: float = F0_MIN_HZ,
    fmax: float = F0_MAX_HZ,
    frame_sec: float = 0.04,
    hop_sec: float = 0.02,
    min_dbfs: float = -40.0,
    min_corr: float = 0.45,
    max_frames: int = 1500,
) -> np.ndarray:
    """자기상관 기반 유성음 프레임 F0 값들(Hz)."""
    x = np.asarray(audio, dtype=np.float64)
    L = int(sr * frame_sec)
    H = max(1, int(sr * hop_sec))
    lag_lo = max(1, int(np.floor(sr / fmax)))
    lag_hi = min(L - 2, int(np.ceil(sr / fmin)))
    if len(x) < L or lag_hi <= lag_lo:
        return np.array([], dtype=np.float64)
    n = 1 + (len(x) - L) // H
    starts = np.arange(n) * H
    if n > max_frames:
        starts = starts[np.linspace(0, n - 1, max_frames).astype(int)]
    frames = x[starts[:, None] + np.arange(L)[None, :]]
    frames = frames - frames.mean(axis=1, keepdims=True)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    level = 20.0 * np.log10(np.maximum(rms, 1e-9))
    frames = frames[level >= min_dbfs]
    if frames.shape[0] == 0:
        return np.array([], dtype=np.float64)
    frames = frames * np.hanning(L)[None, :]
    nfft = 1 << int(np.ceil(np.log2(2 * L)))
    spec = np.fft.rfft(frames, n=nfft, axis=1)
    acf = np.fft.irfft(np.abs(spec) ** 2, n=nfft, axis=1)[:, :L]
    energy = acf[:, :1]
    valid = energy[:, 0] > 1e-12
    acf = acf[valid] / energy[valid]
    if acf.shape[0] == 0:
        return np.array([], dtype=np.float64)
    region = acf[:, lag_lo:lag_hi + 1]
    peak = np.argmax(region, axis=1)
    corr = region[np.arange(region.shape[0]), peak]
    lag = (peak + lag_lo).astype(np.float64)
    # 포물선 보간
    left = acf[np.arange(acf.shape[0]), np.clip(peak + lag_lo - 1, 0, L - 1)]
    right = acf[np.arange(acf.shape[0]), np.clip(peak + lag_lo + 1, 0, L - 1)]
    denom = left - 2 * corr + right
    with np.errstate(divide="ignore", invalid="ignore"):
        delta = np.where(np.abs(denom) > 1e-12, 0.5 * (left - right) / denom, 0.0)
    lag = lag + np.clip(delta, -0.5, 0.5)
    voiced = corr >= min_corr
    f0 = sr / lag[voiced]
    return f0[(f0 >= fmin) & (f0 <= fmax)]


def speaker_f0_median(audio: np.ndarray, spans: list[tuple[float, float]], sr: int = SR,
                      max_frames_total: int = 4000) -> float | None:
    values: list[np.ndarray] = []
    per_span = max(50, max_frames_total // max(1, len(spans)))
    for s, e in spans:
        a, b = max(0, int(s * sr)), min(len(audio), int(e * sr))
        if b - a < int(0.05 * sr):
            continue
        values.append(estimate_f0_values(audio[a:b], sr=sr, max_frames=per_span))
    if not values:
        return None
    allv = np.concatenate(values)
    if allv.size < 10:
        return None
    return float(np.median(allv))


def assign_host_slots(f0_by_speaker: dict[str, float | None],
                      min_diff_hz: float = F0_SPLIT_MIN_DIFF_HZ) -> tuple[str, dict[str, dict]]:
    """화자별 F0 중앙값으로 좌우 파형 자리를 정한다.

    반환: (speaker_mode, {speaker: {"host_slot":..., "label":...}})
    - 1명: single → host_shared
    - 2명 이상 + (최저, 최고) F0 차 ≥ 15Hz: split_f0 → 저음 host_left(진행자 1), 고음 host_right(진행자 2), 나머지 host_other_N
    - 그 밖: shared_fallback → 모두 host_shared
    """
    speakers = list(f0_by_speaker.keys())
    if len(speakers) <= 1:
        return "single", {s: {"host_slot": "host_shared", "label": "진행자 1"} for s in speakers}

    valid = sorted(
        (f for f in ((s, f0_by_speaker[s]) for s in speakers) if f[1] is not None and np.isfinite(f[1])),
        key=lambda t: (t[1], t[0]),
    )
    if len(valid) < 2 or (valid[-1][1] - valid[0][1]) < min_diff_hz:
        return "shared_fallback", {
            s: {"host_slot": "host_shared", "label": f"진행자 {i + 1}"} for i, s in enumerate(speakers)
        }

    low, high = valid[0][0], valid[-1][0]
    result = {
        low: {"host_slot": "host_left", "label": "진행자 1"},
        high: {"host_slot": "host_right", "label": "진행자 2"},
    }
    others = [s for s in speakers if s not in result]
    for i, s in enumerate(others, start=1):
        result[s] = {"host_slot": f"host_other_{i}", "label": f"진행자 {i + 2}"}
    return "split_f0", {s: result[s] for s in speakers}


# ---------------------------------------------------------------------------
# SRT
# ---------------------------------------------------------------------------

def format_srt_time(ms: int) -> str:
    ms = max(0, int(ms))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def wrap_line(text: str, limit: int = SRT_WRAP_CHARS) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    mid = len(text) // 2
    spaces_at = [i for i, ch in enumerate(text) if ch == " "]
    if spaces_at:
        cut = min(spaces_at, key=lambda i: abs(i - mid))
        return text[:cut].rstrip() + "\n" + text[cut + 1:].lstrip()
    return text[:mid] + "\n" + text[mid:]


def make_cues(segments: list[dict], include_speaker_label: bool = False) -> list[dict]:
    """겹침과 역전이 없는 큐 목록(ms 정수)."""
    ordered = sorted(
        (s for s in segments if str(s.get("text", "")).strip()),
        key=lambda s: (float(s["start"]), float(s["end"])),
    )
    starts = [int(round(float(s["start"]) * 1000)) for s in ordered]
    ends = [int(round(float(s["end"]) * 1000)) for s in ordered]
    cues: list[dict] = []
    prev_end = 0
    for i, seg in enumerate(ordered):
        start = max(starts[i], prev_end)
        end = max(ends[i], start + SRT_MIN_CUE_MS)
        # 아직 시작하지 않은 첫 자막(starts[j])은 밀어내지 않는다.
        # 그 앞에 이미 시작했어야 할 자막(waiting개)이 있으면 남은 시간을 고르게 나눈다.
        j = bisect.bisect_right(starts, start, i + 1)
        waiting = j - (i + 1)
        if j < len(starts) or waiting:
            limit = starts[j] if j < len(starts) else max(max(ends[i:]), start + SRT_MIN_CUE_MS * (waiting + 1))
            end = min(end, start + (limit - start) // (waiting + 1))
        end = max(end, start + 1)
        text = str(seg["text"]).strip()
        if include_speaker_label and seg.get("label"):
            text = f"[{seg['label']}] {text}"
        cues.append({"start_ms": start, "end_ms": end, "text": wrap_line(text)})
        prev_end = end
    return cues


def build_srt(segments: list[dict], include_speaker_label: bool = False) -> str:
    blocks = []
    for i, cue in enumerate(make_cues(segments, include_speaker_label), start=1):
        blocks.append(
            f"{i}\n{format_srt_time(cue['start_ms'])} --> {format_srt_time(cue['end_ms'])}\n{cue['text']}\n"
        )
    return "\n".join(blocks)


def _cleanup_old_temp(prefix: str = "synk-srt-", max_age_sec: float = 600) -> None:
    """오래된 결과 임시 폴더를 지운다. 실패해도 처리는 계속한다."""
    now = time.time()
    for path in glob.glob(os.path.join(glob.escape(tempfile.gettempdir()), glob.escape(prefix) + "*")):
        try:
            if os.path.isdir(path) and now - os.path.getmtime(path) >= max_age_sec:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            continue


def write_srt(srt_text: str, language: str) -> str:
    _cleanup_old_temp()
    lang = language if language in ("ko", "en", "ja") else "und"
    out_dir = tempfile.mkdtemp(prefix="synk-srt-")
    path = os.path.join(out_dir, f"subtitles-{lang}.srt")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(srt_text)
    return path


# ---------------------------------------------------------------------------
# 모델(CPU 캐시 → GPU 함수 안에서만 cuda)
# ---------------------------------------------------------------------------

_MODELS: dict[str, Any] = {}


def _get_asr_parts():
    if "asr" not in _MODELS:
        from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

        model = AutoModelForSpeechSeq2Seq.from_pretrained(
            ASR_MODEL_ID, torch_dtype=torch.float16, low_cpu_mem_usage=True, use_safetensors=True,
        )
        processor = AutoProcessor.from_pretrained(ASR_MODEL_ID)
        _MODELS["asr"] = (model, processor)
    return _MODELS["asr"]


def _get_sv_parts():
    if "sv" not in _MODELS:
        from transformers import AutoFeatureExtractor, AutoModelForAudioXVector

        fe = AutoFeatureExtractor.from_pretrained(SV_MODEL_ID)
        model = AutoModelForAudioXVector.from_pretrained(SV_MODEL_ID)
        model.eval()
        _MODELS["sv"] = (model, fe)
    return _MODELS["sv"]


def _get_hdemucs_model():
    """보컬 분리 모델을 CPU 메모리에 한 번만 올린다."""
    if "hdemucs" not in _MODELS:
        model = torchaudio.pipelines.HDEMUCS_HIGH_MUSDB_PLUS.get_model()
        model.eval()
        _MODELS["hdemucs"] = model
    return _MODELS["hdemucs"]


def warm_cpu_models() -> None:
    """시작할 때 CPU에만 올려 둔다(실패해도 GPU 함수 안에서 다시 시도)."""
    if torch is None:
        return
    try:
        _get_asr_parts()
        _get_sv_parts()
    except Exception as exc:  # pragma: no cover
        print(f"[warm] CPU 미리 올리기 실패, 첫 호출 때 올립니다: {exc}")
    try:
        _get_hdemucs_model()
    except Exception as exc:  # 내려받기가 잠깐 안 돼도 부팅은 계속한다
        print(f"[warm] 보컬 분리 모델 미리 올리기 실패, 첫 호출 때 올립니다: {exc}")


def _transcribe(audio: np.ndarray, language: str) -> list[dict]:
    from transformers import pipeline

    model, processor = _get_asr_parts()
    model = model.to("cuda")
    try:
        asr = pipeline(
            "automatic-speech-recognition",
            model=model,
            tokenizer=processor.tokenizer,
            feature_extractor=processor.feature_extractor,
            torch_dtype=torch.float16,
            device="cuda",
        )
        kwargs: dict[str, Any] = {
            "chunk_length_s": 30,
            "stride_length_s": (4, 2),
            "batch_size": 16,
            "return_timestamps": "word",
        }
        if language != "auto":
            kwargs["generate_kwargs"] = {"language": language, "task": "transcribe"}
        result = asr({"raw": audio.copy(), "sampling_rate": SR}, **kwargs)
        return list(result.get("chunks") or [])
    finally:
        model.to("cpu")


def _embed_segments(audio: np.ndarray, segments: list[dict]) -> np.ndarray:
    model, fe = _get_sv_parts()
    model = model.to("cuda")
    try:
        total = len(audio) / SR
        slices = []
        for seg in segments:
            s, e = embedding_window(seg["start"], seg["end"], total)
            chunk = audio[int(s * SR):int(e * SR)]
            if len(chunk) < int(EMB_MIN_SEC * SR):
                chunk = np.pad(chunk, (0, int(EMB_MIN_SEC * SR) - len(chunk)))
            slices.append(chunk.astype(np.float32))
        order = sorted(range(len(slices)), key=lambda i: len(slices[i]))
        out = np.zeros((len(slices), 0), dtype=np.float32)
        rows: dict[int, np.ndarray] = {}
        with torch.inference_mode():
            for b in range(0, len(order), EMB_BATCH):
                idx = order[b:b + EMB_BATCH]
                inputs = fe([slices[i] for i in idx], sampling_rate=SR, padding=True, return_tensors="pt")
                inputs = {k: v.to("cuda") for k, v in inputs.items()}
                emb = model(**inputs).embeddings
                emb = torch.nn.functional.normalize(emb.float(), dim=-1).cpu().numpy()
                for j, i in enumerate(idx):
                    rows[i] = emb[j]
        if rows:
            out = np.stack([rows[i] for i in range(len(slices))]).astype(np.float32)
        return out
    finally:
        model.to("cpu")


@spaces.GPU(duration=_calc_duration)
def gpu_transcribe_and_embed(audio_path: str, audio: np.ndarray, language: str, num_speakers: int = 2) -> dict:
    """GPU 구간: 받아쓰기 → 세그먼트 → 환각 거르기 → 화자 임베딩."""
    t0 = time.time()
    chunks = _transcribe(audio, language)
    total = len(audio) / SR
    words = normalize_words(chunks, total)
    segments = build_segments(words)
    segments, dropped = filter_hallucinations(segments, audio)
    # 환각 문구가 쪼개져 빠져나가지 않게 거른 뒤에 나눈다
    target_min = 1 if num_speakers == 1 else max(2, int(num_speakers or 2))
    segments = _ensure_min_segments(segments, min_count=target_min, allow_short=num_speakers >= 2)
    embeddings = _embed_segments(audio, segments) if len(segments) >= 2 else np.zeros((len(segments), 0))
    torch.cuda.empty_cache()
    return {"segments": segments, "dropped": dropped, "embeddings": embeddings, "gpu_sec": time.time() - t0}


# ---------------------------------------------------------------------------
# 결과 조립(CPU)
# ---------------------------------------------------------------------------

def assemble_result(audio: np.ndarray, segments: list[dict], embeddings: np.ndarray,
                    language: str, num_speakers: int, include_speaker_label: bool) -> dict:
    duration = len(audio) / SR
    if segments and embeddings is not None and embeddings.shape[0] == len(segments) and embeddings.shape[1] > 0:
        k = choose_num_clusters(embeddings, num_speakers)
        labels = cluster_embeddings(embeddings, k).tolist()
    else:
        labels = [0] * len(segments)
    labels = relabel_by_first_appearance(smooth_labels(segments, labels))
    speaker_ids = [f"speaker_{lab}" for lab in labels]

    spans: dict[str, list[tuple[float, float]]] = {}
    for sid, seg in zip(speaker_ids, segments):
        spans.setdefault(sid, []).append((seg["start"], seg["end"]))
    f0 = {sid: speaker_f0_median(audio, sp) for sid, sp in spans.items()}
    mode, slots = assign_host_slots(f0)

    out_segments = []
    for i, (sid, seg) in enumerate(zip(speaker_ids, segments), start=1):
        out_segments.append({
            "id": i,
            "start": round(float(seg["start"]), 3),
            "end": round(float(seg["end"]), 3),
            "speaker": sid,
            "host_slot": slots[sid]["host_slot"],
            "label": slots[sid]["label"],
            "text": seg["text"],
            "words": [
                {"word": w["word"].strip(), "start": round(w["start"], 3), "end": round(w["end"], 3)}
                for w in seg["words"]
            ],
        })
    speakers = [{
        "speaker": sid,
        "host_slot": slots[sid]["host_slot"],
        "label": slots[sid]["label"],
        "f0_median_hz": None if f0[sid] is None else round(f0[sid], 1),
        "talk_sec": round(sum(e - s for s, e in spans[sid]), 2),
    } for sid in spans]

    srt = build_srt(out_segments, include_speaker_label)
    return {
        "engine": ENGINE,
        "asr_model": ASR_MODEL_ID,
        "sv_model": SV_MODEL_ID,
        "language": language,
        "duration_sec": round(duration, 3),
        "speaker_mode": mode,
        "speakers": speakers,
        "segments": out_segments,
        "srt": srt,
    }


def preview_markdown(result: dict, dropped: int, elapsed: float, limit: int = 20) -> str:
    lines = [
        f"**길이** {result['duration_sec']:.1f}초, **세그먼트** {len(result['segments'])}개, "
        f"**좌우 배치** `{result['speaker_mode']}`, 무음 환각 제거 {dropped}개, 처리 {elapsed:.1f}초",
        "",
        "| 화자 | 자리 | F0 중앙값 | 말한 시간 |",
        "| --- | --- | --- | --- |",
    ]
    for sp in result["speakers"]:
        f0 = "-" if sp["f0_median_hz"] is None else f"{sp['f0_median_hz']} Hz"
        lines.append(f"| {sp['label']} | `{sp['host_slot']}` | {f0} | {sp['talk_sec']}초 |")
    lines += ["", "| # | 시작 | 끝 | 화자 | 글 |", "| --- | --- | --- | --- | --- |"]
    for seg in result["segments"][:limit]:
        text = seg["text"].replace("|", "\\|")
        lines.append(f"| {seg['id']} | {seg['start']:.2f} | {seg['end']:.2f} | {seg['label']} | {text} |")
    if len(result["segments"]) > limit:
        lines.append(f"\n외 {len(result['segments']) - limit}개는 JSON과 SRT에 있습니다.")
    return "\n".join(lines)


def diarize(audio_path, language="ko", num_speakers=2, include_speaker_label=False):
    t0 = time.time()
    if not audio_path:
        raise gr.Error("오디오 파일을 올려 주세요.")
    language = language if language in LANGUAGES else "ko"
    num_speakers = int(max(0, min(4, int(num_speakers or 0))))
    audio = decode_audio(audio_path)
    if len(audio) < int(0.5 * SR):
        raise gr.Error("오디오가 너무 짧습니다(0.5초 미만).")
    gpu = gpu_transcribe_and_embed(audio_path, audio, language, num_speakers)
    result = assemble_result(audio, gpu["segments"], gpu["embeddings"], language,
                             num_speakers, bool(include_speaker_label))
    srt_path = write_srt(result["srt"], language)
    elapsed = time.time() - t0
    return (
        srt_path,
        json.dumps(result, ensure_ascii=False, indent=2),
        preview_markdown(result, len(gpu["dropped"]), elapsed),
    )


# ---------------------------------------------------------------------------
# 비공개 보컬 분리
# ---------------------------------------------------------------------------

def _calc_sep_duration(audio_path, *args, **kwargs) -> int:
    """@spaces.GPU 동적 길이: 60~240초. 길이를 못 재면 120초."""
    dur = probe_duration_sec(audio_path) if isinstance(audio_path, str) else None
    if dur is None:
        return 120
    return min(240, max(60, int(dur * 0.35) + 45))


def decode_stereo_audio(audio_path: str, max_sec: float = MAX_SEP_SEC) -> np.ndarray:
    """ffmpeg로 44.1kHz 스테레오 float32 (2, 표본 수)로 푼다. max_sec보다 길면 자르지 않고 ValueError를 낸다."""
    proc = subprocess.run(
        [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
            "-protocol_whitelist", "file,pipe",
            "-i", audio_path, "-vn", "-t", str(max_sec + 2),
            "-f", "f32le", "-ac", "2", "-ar", str(SEP_SR), "pipe:1",
        ],
        capture_output=True, timeout=600, check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg 디코딩 실패: {proc.stderr.decode('utf-8', 'replace').strip()[:400]}")
    pcm = np.frombuffer(proc.stdout, dtype="<f4")
    stereo = np.ascontiguousarray(pcm[: len(pcm) // 2 * 2].reshape(-1, 2).T, dtype=np.float32)
    if stereo.shape[1] == 0:
        raise ValueError("오디오에 소리가 없습니다.")
    if stereo.shape[1] > (max_sec + 1) * SEP_SR:  # 코덱이 끝에 붙이는 짧은 여백은 봐준다
        raise ValueError(f"오디오가 너무 깁니다(최대 {max_sec / 60:g}분).")
    return np.nan_to_num(stereo, nan=0.0, posinf=1.0, neginf=-1.0)


def separate_chunks(audio_2ch, run_chunk_fn, sr: int = SEP_SR, segment_sec: float = SEP_SEGMENT_SEC,
                    overlap_sec: float = SEP_OVERLAP_SEC) -> np.ndarray:
    """(2, N) 소리를 겹치는 조각으로 나눠 처리하고, 겹친 곳을 선형으로 섞어 (갈래 수, 2, N)으로 잇는다.

    run_chunk_fn은 정규화한 (2, 조각 길이)를 받아 (갈래 수, 2, 조각 길이)를 돌려준다.
    마지막 조각은 0으로 채워 늘 같은 길이로 넘기고, 채운 부분은 버린다.
    """
    audio = np.asarray(audio_2ch, dtype=np.float32)
    if audio.ndim != 2 or audio.shape[0] != 2 or audio.shape[1] == 0:
        raise ValueError(f"(2, N) 스테레오가 아닙니다: {audio.shape}")
    total = audio.shape[1]
    seg = int(round(segment_sec * sr))
    ov = int(round(overlap_sec * sr))
    if seg < 1 or not 0 <= ov <= seg // 2:
        raise ValueError("overlap은 0 이상, segment의 절반 이하여야 합니다.")
    mono = audio.mean(axis=0, dtype=np.float64)
    mean, std = float(mono.mean()), float(mono.std())
    if std < 1e-8:  # 좌우가 정반대거나 변화가 없는 소리
        std = float(audio.std(dtype=np.float64))
    if std < 1e-8:
        std = 1.0

    ramp = (np.arange(ov, dtype=np.float32) + 1.0) / (ov + 1.0)
    out = None
    weight = np.zeros(total, dtype=np.float32)
    start = 0
    while True:
        end = min(start + seg, total)
        size = end - start
        chunk = np.zeros((2, seg), dtype=np.float32)
        chunk[:, :size] = (audio[:, start:end] - mean) / std
        stems = np.asarray(run_chunk_fn(chunk), dtype=np.float32)
        if stems.ndim != 3 or stems.shape[1:] != (2, seg):
            raise ValueError(f"조각 결과 모양이 다릅니다: {stems.shape}")
        if out is None:
            out = np.zeros((stems.shape[0], 2, total), dtype=np.float32)
        win = np.ones(size, dtype=np.float32)
        last = end >= total
        if ov and start > 0:
            n = min(ov, size)
            win[:n] *= ramp[:n]
        if ov and not last:
            win[-ov:] *= ramp[::-1]
        out[:, :, start:end] += stems[:, :, :size] * win
        weight[start:end] += win
        if last:
            break
        start += seg - ov
    out /= weight
    out *= std
    out += mean
    return out


@spaces.GPU(duration=_calc_sep_duration)
def gpu_separate_vocals(audio_path: str, stereo: np.ndarray) -> dict:
    """GPU 구간: 네 갈래(drums, bass, other, vocals)를 구해 목소리와 바탕 두 갈래로 모은다."""
    t0 = time.time()
    model = _get_hdemucs_model()
    try:
        model.to("cuda")

        def run_chunk(chunk: np.ndarray) -> np.ndarray:
            with torch.inference_mode():
                stems = model(torch.from_numpy(chunk).unsqueeze(0).to("cuda"))[0]
                vocals = stems[3]
                accompaniment = stems[0] + stems[1] + stems[2]
                # 긴 곡에서 메모리를 아끼려고 조각마다 바로 두 갈래로 줄인다
                return torch.stack([vocals, accompaniment]).float().cpu().numpy()

        pair = separate_chunks(stereo, run_chunk)
    finally:
        model.to("cpu")
        torch.cuda.empty_cache()
    return {"vocals": pair[0], "accompaniment": pair[1], "gpu_sec": time.time() - t0}


def write_stems(audio_path: str, vocals: np.ndarray, accompaniment: np.ndarray) -> tuple[str, str]:
    import soundfile as sf  # 지연 import(로컬 헬퍼 시험에 필요 없음)

    _cleanup_old_temp(prefix="synk-sep-")
    out_dir = tempfile.mkdtemp(prefix="synk-sep-")
    stem = os.path.splitext(os.path.basename(audio_path))[0] or "audio"
    paths = []
    for name, data in (("vocals", vocals), ("accompaniment", accompaniment)):
        path = os.path.join(out_dir, f"{stem}_{name}.wav")
        sf.write(path, np.clip(data, -1.0, 1.0).T, SEP_SR, subtype="PCM_16")
        paths.append(path)
    return paths[0], paths[1]


def separate_vocals(audio_path):
    t0 = time.time()
    if not audio_path:
        raise gr.Error("오디오 파일을 올려 주세요.")
    try:
        stereo = decode_stereo_audio(audio_path)
    except ValueError as exc:
        raise gr.Error(str(exc))
    out = gpu_separate_vocals(audio_path, stereo)
    vocals_path, accompaniment_path = write_stems(audio_path, out["vocals"], out["accompaniment"])
    info = (f"길이 {stereo.shape[1] / SEP_SR:.1f}초, GPU {out['gpu_sec']:.1f}초, "
            f"처리 {time.time() - t0:.1f}초, 모델 {SEP_MODEL_NAME}")
    return vocals_path, accompaniment_path, info


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------

def build_demo():
    with gr.Blocks(title="SYNK Audio Diarize & SRT", delete_cache=(60, 600)) as demo:
        gr.Markdown("## SYNK Audio Diarize & SRT\n코너 음성은 화자를 나눈 자막으로, 노래는 목소리와 바탕으로 나눠 돌려줍니다.")
        with gr.Tabs():
            with gr.Tab("화자 분리 자막"):
                with gr.Row():
                    with gr.Column():
                        audio_in = gr.Audio(type="filepath", label="오디오")
                        language = gr.Dropdown(LANGUAGES, value="ko", label="언어")
                        num_speakers = gr.Slider(0, 4, value=2, step=1, label="화자 수 (0이면 2~4명 자동)")
                        include_label = gr.Checkbox(value=False, label="자막에 화자 머리말 붙이기")
                        run = gr.Button("처리하기", variant="primary")
                    with gr.Column():
                        srt_file = gr.File(label="SRT")
                        preview = gr.Markdown()
                result_json = gr.Code(language="json", label="결과 JSON")
                run.click(
                    diarize,
                    inputs=[audio_in, language, num_speakers, include_label],
                    outputs=[srt_file, result_json, preview],
                    api_name="diarize",
                )
            with gr.Tab("비공개 보컬 분리"):
                with gr.Row():
                    with gr.Column():
                        sep_audio_in = gr.Audio(type="filepath", label="노래 (최대 10분)")
                        sep_run = gr.Button("분리하기", variant="primary")
                    with gr.Column():
                        vocals_file = gr.File(label="목소리")
                        accompaniment_file = gr.File(label="바탕")
                        sep_info = gr.Textbox(label="처리 요약", interactive=False)
                sep_run.click(
                    separate_vocals,
                    inputs=[sep_audio_in],
                    outputs=[vocals_file, accompaniment_file, sep_info],
                    api_name="separate_vocals",
                )
    return demo


demo = build_demo() if gr is not None else None

if __name__ == "__main__" and demo is not None:
    warm_cpu_models()
    demo.queue(default_concurrency_limit=1).launch()
