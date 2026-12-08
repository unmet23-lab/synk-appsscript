# -*- coding: utf-8 -*-
"""0토큰 광학 흐름 · 색 연속성 계측기 (synk-motion-color-gate/v1).

사용:
  python -I -X utf8 tools/lib/모션색연속성관문.py <영상.mp4> [--컷표 <컷표.json>] [--밖 <폴더>] [--json]
         [--fps 8] [--해상도 160|320] [--플리커fps 60]

무엇을 재나(모델 호출 없음 · 같은 입력이면 같은 결과):
  1) suspectMotion  — 지배적 수평 이동 방향의 급반전(direction_reversal), 하단(발 · 지면)과 중앙(몸통) 흐름의
     부호 어긋남(foot_body_mismatch · 문워크), 움직임이 앞뒤로 있는데 1.0초 이상 차분이 0에 가까운 굳음(freeze).
  2) suspectFlicker — 컷 내부에서 1~2프레임만 튀고 곧 돌아오는 밝기 · 구조 스파이크(flicker_spike).
     컷 경계를 먼저 확정하고, 경계를 걸치지 않고 한 컷 안에 다 들어 있는 스파이크만 플리커로 본다.
     원본 프레임을 빠뜨리지 않게 원본 fps(최대 60fps) 그대로 읽는다. 움직임만 약 8fps로 솎는다.
  3) suspectColorJumps — 컷 경계 전 3프레임 평균 vs 뒤 3프레임 평균의 블랙 레벨(하위 5% 휘도, 프레임별 값의 평균) ·
     평균 휘도 · R-B 색온도 · 채도 편차.

광학 흐름은 cv2가 있으면 cv2.calcOpticalFlowFarneback, 없으면(리눅스 일꾼 등) 순수 numpy 블록 매칭으로
자동으로 내린다. SYNK_MOTION_FORCE_NUMPY=1이면 cv2가 있어도 numpy 길을 쓴다(두 길을 같은 시험으로 잰다).
프레임은 ffmpeg raw RGB24 파이프로 받아 프레임마다 회색 영상과 색 통계만 남긴다(전체 RGB 배열을 들지 않는다).
색경계_비교.jpg가 필요할 때만 경계 옆 프레임을 한 번 더 골라 읽는다. 출력에는 영상 파일 이름만 싣고 절대 경로는 싣지 않는다.
종료 코드: 0 = 의심 없음, 1 = 의심 있음, 2 = 계측 실패(인자 오류 · ffmpeg 실패 · 처리되지 않은 예외 포함).
"""
import hashlib
import json
import math
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading

import numpy as np

SCHEMA = "synk-motion-color-gate/v1"

try:
    if os.environ.get("SYNK_MOTION_FORCE_NUMPY") == "1":
        raise ImportError("forced numpy")
    import cv2  # type: ignore
    HAS_CV2 = True
except Exception:  # cv2 없음 → numpy 블록 매칭
    cv2 = None
    HAS_CV2 = False

# ── 임계값(분석 해상도 가로 160 기준 · 0~255 회색 단위) ─────────────────────
STILL_DIFF = 0.35        # 이보다 작으면 「거의 0」 차분
MOVING_DIFF = 1.0        # 이보다 크면 움직이는 프레임
FREEZE_MIN_SEC = 1.0
FLICKER_MIN_L1 = 8.0
FLICKER_RETURN_RATIO = 0.4
CUT_MIN_L1 = 18.0
COLOR_LIMITS = {"lumaDelta": 0.20, "blackLevelDelta": 0.10, "tempShift": 0.20, "satDelta": 0.20}
FLICKER_FPS_CAP = 60.0   # 플리커는 원본 프레임을 빠뜨리지 않게 60fps까지 그대로 읽는다


def die(msg, code=2):
    sys.stderr.write("확인 불가: " + msg + "\n")
    sys.exit(code)


def ffmpeg_timeout():
    try:
        v = float(os.environ.get("SYNK_MOTION_FFMPEG_TIMEOUT_SEC") or 900)
        return v if v > 0 else 900.0
    except ValueError:
        return 900.0


def last_line(text):
    lines = [x for x in (text or "").strip().splitlines() if x.strip()]
    return lines[-1] if lines else "진단 없음"


def run_json(args):
    try:
        p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=ffmpeg_timeout())
    except subprocess.TimeoutExpired:
        die("ffprobe 시간 초과")
    if p.returncode != 0:
        die("ffprobe 실패 — " + last_line(p.stderr.decode("utf-8", "replace")))
    try:
        return json.loads(p.stdout.decode("utf-8", "replace") or "{}")
    except ValueError:
        die("ffprobe 출력이 JSON이 아니다")


def parse_rate(s):
    try:
        if "/" in str(s):
            a, b = str(s).split("/", 1)
            return float(a) / float(b) if float(b) else 0.0
        return float(s)
    except Exception:
        return 0.0


def probe(video):
    j = run_json(["ffprobe", "-v", "error", "-show_entries",
                  "stream=codec_type,width,height,r_frame_rate,avg_frame_rate:format=duration",
                  "-of", "json", video])
    streams = j.get("streams") or []
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not v:
        die("영상 스트림이 없다")
    fps = parse_rate(v.get("avg_frame_rate")) or parse_rate(v.get("r_frame_rate")) or 24.0
    if fps <= 0 or fps > 240:
        fps = 24.0
    try:
        dur = float((j.get("format") or {}).get("duration") or 0.0)
    except ValueError:
        dur = 0.0
    return {"width": int(v.get("width") or 0), "height": int(v.get("height") or 0), "fps": fps,
            "duration": dur, "hasAudio": any(s.get("codec_type") == "audio" for s in streams)}


def analysis_size(w, h, max_w):
    max_h = max_w * 9 // 16
    if w <= 0 or h <= 0:
        return max_w, max_h
    s = min(max_w / w, max_h / h, 1.0)
    aw = max(16, int(round(w * s / 2)) * 2)
    ah = max(16, int(round(h * s / 2)) * 2)
    return aw, ah


def stream_raw_frames(args, size, on_frame, what):
    """ffmpeg rawvideo 파이프를 프레임 단위로 넘긴다.
    stderr는 데몬 스레드가 동시에 비우고(파이프가 차서 서로 기다리는 일 방지), 시간이 지나면 kill → wait로 거둔다.
    ffmpeg가 0이 아닌 코드로 끝나면 읽은 프레임 수와 상관없이 계측 실패로 멈춘다(일부만 읽고 통과하지 않게)."""
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    err_chunks = []

    def drain():
        try:
            for chunk in iter(lambda: p.stderr.read(4096), b""):
                err_chunks.append(chunk)
        except Exception:
            pass

    drainer = threading.Thread(target=drain, daemon=True)
    drainer.start()
    timed_out = []

    def on_timeout():
        timed_out.append(True)
        try:
            p.kill()
        except Exception:
            pass

    timer = threading.Timer(ffmpeg_timeout(), on_timeout)
    timer.daemon = True
    timer.start()
    count = 0
    try:
        while True:
            buf = p.stdout.read(size)
            if not buf or len(buf) < size:
                break
            on_frame(count, buf)
            count += 1
    except BaseException:
        try:
            p.kill()
        except Exception:
            pass
        p.wait()
        raise
    finally:
        timer.cancel()
    p.wait()
    drainer.join(5.0)
    err = b"".join(err_chunks).decode("utf-8", "replace")
    if timed_out:
        die("%s 시간 초과(%d초) — ffmpeg를 멈췄다" % (what, int(ffmpeg_timeout())))
    if p.returncode != 0:
        die("%s 실패(ffmpeg 종료 %s · 읽은 프레임 %d) — %s" % (what, p.returncode, count, last_line(err)))
    return count


def frame_chain(rate, aw, ah):
    return "fps=%.6f,scale=%d:%d:flags=area" % (rate, aw, ah)


def to_gray(rgb):
    f = rgb.astype(np.float32)
    return 0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]


def read_frames(video, rate, aw, ah):
    """프레임마다 회색 영상과 색 통계(평균 휘도 · 하위 5% 휘도 · R-B · 채도)만 남긴다."""
    args = ["ffmpeg", "-v", "error", "-nostdin", "-i", video, "-an", "-sn",
            "-vf", frame_chain(rate, aw, ah), "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
    gray, luma, black, temp, sat = [], [], [], [], []

    def on_frame(_i, buf):
        f = np.frombuffer(buf, dtype=np.uint8).reshape(ah, aw, 3)
        gray.append(to_gray(f))
        px = f.reshape(-1, 3).astype(np.float32) / 255.0
        y = 0.2126 * px[:, 0] + 0.7152 * px[:, 1] + 0.0722 * px[:, 2]
        luma.append(float(y.mean()))
        black.append(float(np.percentile(y, 5)))
        temp.append(float((px[:, 0] - px[:, 2]).mean()))
        sat.append(float((px.max(axis=1) - px.min(axis=1)).mean()))

    stream_raw_frames(args, aw * ah * 3, on_frame, "ffmpeg 프레임 읽기")
    if len(gray) < 2:
        die("프레임이 둘보다 적다")
    stats = {"luma": np.array(luma), "black": np.array(black), "temp": np.array(temp), "sat": np.array(sat)}
    return gray, stats


def read_selected_frames(video, rate, aw, ah, indices):
    """비교 띠에 필요한 프레임(fps 필터 뒤 번호)만 골라 RGB로 읽는다."""
    want = sorted(set(int(k) for k in indices))
    if not want:
        return {}
    expr = "+".join("eq(n,%d)" % k for k in want)
    base = ["ffmpeg", "-v", "error", "-nostdin", "-i", video, "-an", "-sn",
            "-vf", "%s,select='%s'" % (frame_chain(rate, aw, ah), expr)]
    tail = ["-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
    got = []
    stream_raw_frames(base + ["-fps_mode", "passthrough"] + tail, aw * ah * 3,
                      lambda _i, buf: got.append(np.frombuffer(buf, dtype=np.uint8).reshape(ah, aw, 3).copy()),
                      "비교 프레임 읽기")
    if len(got) != len(want):
        die("비교 프레임 수가 맞지 않다(%d / %d)" % (len(got), len(want)))
    return dict(zip(want, got))


def l1(a, b):
    return float(np.mean(np.abs(a - b)))


def ncc(a, b):
    a = a - a.mean()
    b = b - b.mean()
    den = math.sqrt(float((a * a).sum()) * float((b * b).sum()))
    return float((a * b).sum() / den) if den > 1e-6 else 0.0


# ── 광학 흐름 ────────────────────────────────────────────────────────────
BLOCK = 8


def flow_blocks_numpy(prev, nxt, radius):
    """블록 매칭: prev의 블록이 nxt에서 (dx,dy)만큼 옮겨 간 자리를 찾는다. → (fx, fy) 블록 격자."""
    H, W = prev.shape
    hc, wc = H // BLOCK * BLOCK, W // BLOCK * BLOCK
    by, bx = hc // BLOCK, wc // BLOCK
    p = prev[:hc, :wc]
    padded = np.pad(nxt, radius, mode="edge")
    best = np.full((by, bx), np.inf, dtype=np.float32)
    bdx = np.zeros((by, bx), dtype=np.float32)
    bdy = np.zeros((by, bx), dtype=np.float32)
    zero = None
    # (0,0)을 먼저 보고, 같은 값이면 가까운 이동을 고르게 아주 작은 벌점을 더한다(결정론).
    shifts = sorted(((dx, dy) for dy in range(-radius, radius + 1) for dx in range(-radius, radius + 1)),
                    key=lambda s: (abs(s[0]) + abs(s[1]), s[1], s[0]))
    for dx, dy in shifts:
        sh = padded[radius + dy:radius + dy + hc, radius + dx:radius + dx + wc]
        c = np.abs(sh - p).reshape(by, BLOCK, bx, BLOCK).sum(axis=(1, 3)) + 0.5 * (abs(dx) + abs(dy))
        if zero is None:
            zero = c.copy()
        m = c < best
        best[m] = c[m]
        bdx[m] = dx
        bdy[m] = dy
    texture = p.reshape(by, BLOCK, bx, BLOCK).std(axis=(1, 3))
    valid = (texture > 6.0) & (best < 0.7 * zero)
    return np.where(valid, bdx, 0.0), np.where(valid, bdy, 0.0)


def flow_blocks_cv2(prev, nxt):
    flow = cv2.calcOpticalFlowFarneback(prev.astype(np.uint8), nxt.astype(np.uint8), None,
                                        0.5, 3, 9, 3, 5, 1.1, 0)
    H, W = prev.shape
    hc, wc = H // BLOCK * BLOCK, W // BLOCK * BLOCK
    by, bx = hc // BLOCK, wc // BLOCK
    f = flow[:hc, :wc].reshape(by, BLOCK, bx, BLOCK, 2).mean(axis=(1, 3))
    return f[..., 0], f[..., 1]


def region_flow(fx, fy, scale):
    """블록 격자 흐름 → 지배 dx · 중앙 dx · 하단 dx(움직이는 블록만 평균, 없으면 NaN)."""
    by = fx.shape[0]
    mag = np.hypot(fx, fy)
    moving = mag >= (0.5 * scale if HAS_CV2 else 1.0)
    yfrac = (np.arange(by) + 0.5) / by
    center = (yfrac >= 0.2) & (yfrac < 0.72)
    bottom = yfrac >= 0.72

    def mean_dx(rowmask):
        m = moving & rowmask[:, None]
        return float(fx[m].mean()) if m.sum() >= 1 else float("nan")

    return mean_dx(np.ones(by, dtype=bool)), mean_dx(center), mean_dx(bottom), float(moving.mean())


# ── 컷표 읽기 ────────────────────────────────────────────────────────────
def cut_time(v, where):
    """컷 시작 시각 — 숫자(또는 숫자 글자)만 받는다. 빠졌거나 숫자가 아니면 조용히 버리지 않고 멈춘다."""
    if isinstance(v, bool) or v is None:
        die("컷표 %s의 시작 시각이 없거나 숫자가 아니다" % where)
    if isinstance(v, (int, float)):
        x = float(v)
    elif isinstance(v, str) and v.strip():
        try:
            x = float(v.strip())
        except ValueError:
            die("컷표 %s의 시작 시각이 숫자가 아니다: %s" % (where, v[:40]))
    else:
        die("컷표 %s의 시작 시각이 없거나 숫자가 아니다" % where)
    if not math.isfinite(x) or x < 0:
        die("컷표 %s의 시작 시각이 0 이상의 유한한 수가 아니다" % where)
    return x


def sha256_file(path, chunk=1 << 20):
    """영상 파일의 소문자 64자리 SHA-256(1MB 청크 스트리밍) — 결과가 어느 MP4를 잰 것인지 봉인한다."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(chunk)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def read_cut_table(path):
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            j = json.load(f)
    except ValueError as e:
        die("컷표 JSON을 읽지 못했다 — %s" % e)
    rows = []
    if isinstance(j, dict) and isinstance(j.get("seq"), list):
        for i, r in enumerate(j["seq"]):
            if not isinstance(r, list) or len(r) < 2:
                die("컷표 seq[%d] 행 모양이 틀렸다([id, 시작초] 필요)" % i)
            rows.append((str(r[0]), cut_time(r[1], "seq[%d]" % i)))
    elif isinstance(j, dict) and not isinstance(j.get("cuts") or j.get("컷"), list) and isinstance(j.get("detail"), list):
        # tools/영상관문판.py의 컷표 형식 { detail: [{ cut: "C1", t: 0, dur: 2 }, ...] }
        for i, r in enumerate(j["detail"]):
            if not isinstance(r, dict):
                die("컷표 detail[%d] 행이 객체가 아니다" % i)
            t = r.get("t", r.get("startSec", r.get("start")))
            rows.append((str(r.get("cut") or r.get("id") or "c%d" % (i + 1)), cut_time(t, "detail[%d]" % i)))
    else:
        lst = j if isinstance(j, list) else ((j.get("cuts") or j.get("컷")) if isinstance(j, dict) else None)
        if not isinstance(lst, list):
            die("컷표에 컷 목록(seq · cuts · 컷 · detail)이 없다")
        for i, r in enumerate(lst):
            if not isinstance(r, dict):
                die("컷표 %d번째 행이 객체가 아니다" % (i + 1))
            t = r.get("startSec", r.get("start", r.get("시작", r.get("at"))))
            rows.append((str(r.get("id", r.get("컷", "c%d" % (i + 1)))), cut_time(t, "%d번째 행" % (i + 1))))
    if not rows:
        die("컷표에 컷이 하나도 없다")
    rows.sort(key=lambda x: x[1])
    return rows


# ── 본 계측 ──────────────────────────────────────────────────────────────
VIDEO_CHANGED = "계측 도중 영상 파일이 바뀌었다 — 다시 계측한다"


def ensure_same_video(video, sha_before):
    """GC4(12-08 GPT 6.2 교차 검수) — 프레임을 읽는 사이 영상이 바뀌었으면 결과에 그 해시를 봉인하지 않고 종료 2."""
    if sha256_file(video) != sha_before:
        die(VIDEO_CHANGED)


def analyze(video, cut_table=None, motion_fps=8.0, max_w=160, flicker_cap=FLICKER_FPS_CAP, display_name=None):
    """video는 main()이 만든 불변 스냅샷이다(GA8) — 해시 · probe · 프레임 읽기가 모두 같은 바이트를 본다.
    display_name은 결과 JSON의 "video"에 실을 원래 파일 이름(스냅샷 이름이 아니다)."""
    sha_before = sha256_file(video)
    info = probe(video)
    table_rows = read_cut_table(cut_table) if cut_table else None  # 영상을 풀기 전에 컷표부터 검사
    aw, ah = analysis_size(info["width"], info["height"], max_w)
    scale = aw / 160.0
    native = min(info["fps"], flicker_cap)
    gray, fst = read_frames(video, native, aw, ah)
    ensure_same_video(video, sha_before)
    n = len(gray)
    duration = info["duration"] or n / native
    t = np.arange(n) / native
    luma_mean = fst["luma"]

    # 인접 · 한 칸 건너 · 두 칸 건너 차분
    c = np.zeros(n)
    r1 = np.full(n, np.nan)
    r2 = np.full(n, np.nan)
    for i in range(1, n):
        c[i] = l1(gray[i - 1], gray[i])
        if i + 1 < n:
            r1[i] = l1(gray[i - 1], gray[i + 1])
        if i + 2 < n:
            r2[i] = l1(gray[i - 1], gray[i + 2])

    def base_at(i, skip=3, half=12):
        idx = [k for k in range(max(1, i - half), min(n, i + half + 1)) if not (i <= k < i + skip)]
        return float(np.median(c[idx])) if idx else 0.0

    # 1) 플리커 후보(곧 돌아오는 스파이크). 판정은 컷 경계를 확정한 뒤 컷 내부에서만 한다.
    flick_cand = []
    i = 1
    while i < n - 1:
        T = max(FLICKER_MIN_L1, 4.0 * base_at(i) + 2.0)
        if c[i] >= T and c[i + 1] >= T and r1[i] <= FLICKER_RETURN_RATIO * min(c[i], c[i + 1]):
            flick_cand.append((i, 1, min(c[i], c[i + 1]), r1[i]))
            i += 2
            continue
        if i + 2 < n and c[i] >= T and c[i + 2] >= T and r2[i] <= FLICKER_RETURN_RATIO * min(c[i], c[i + 2]):
            flick_cand.append((i, 2, min(c[i], c[i + 2]), r2[i]))
            i += 3
            continue
        i += 1

    def frames_of(cands):
        s = set()
        for (i0, ln, _sp, _rt) in cands:
            s.update(range(i0, i0 + ln))
        return s

    # 2) 컷 경계 확정
    def is_cut_peak(i, floor, avoid):
        if i < 1 or i in avoid or (i - 1) in avoid:
            return False
        if c[i] < floor:
            return False
        if not np.isnan(r1[i]) and r1[i] < 0.6 * c[i]:
            return False
        lo, hi = max(1, i - 2), min(n, i + 3)
        return c[i] >= c[lo:hi].max()

    cut_source = "auto"
    if table_rows is not None:
        cut_source = "컷표"
        ids = [r[0] for r in table_rows]
        starts = [r[1] for r in table_rows]
        if starts[0] > 1e-3:
            ids.insert(0, "c0")
            starts.insert(0, 0.0)
        bt = [tb for tb in starts[1:] if tb < duration - 1e-3]
        k0s = [int(round(tb * native)) for tb in bt]
        m = len(k0s)
        if m > n - 1:
            die("컷표의 컷 경계(%d)가 프레임 경계(%d)보다 많다" % (m, n - 1))
        # 컷표가 두 경계를 한 스파이크 안에 두면(1~2프레임짜리 명시 컷) 플리커가 아니라 짧은 컷이다.
        cands = [fl for fl in flick_cand if sum(1 for k0 in k0s if fl[0] - 1 <= k0 <= fl[0] + fl[1] + 1) < 2]
        avoid = frames_of(cands)
        snap = int(round(0.25 * native))
        bidx = []
        for j, k0 in enumerate(k0s):
            remaining = m - 1 - j
            lo_allowed = bidx[-1] + 1 if bidx else 1
            hi_allowed = n - 1 - remaining
            lo, hi = max(lo_allowed, k0 - snap), min(hi_allowed, k0 + snap)
            if j > 0:
                lo = max(lo, (k0s[j - 1] + k0) // 2 + 1)
            if j + 1 < m:
                hi = min(hi, (k0 + k0s[j + 1]) // 2)
            best = None
            for k in range(lo, hi + 1):
                if k not in avoid and (k - 1) not in avoid and c[k] >= 10.0 and (best is None or c[k] > c[best]):
                    best = k
            bidx.append(best if best is not None else min(max(k0, lo_allowed), hi_allowed))
        cut_ids = ids[:len(bidx) + 1]
    else:
        cands = list(flick_cand)
        avoid = frames_of(cands)
        bidx = []
        min_gap = max(1, int(round(0.25 * native)))
        for k in range(1, n):
            if is_cut_peak(k, max(CUT_MIN_L1, 5.0 * base_at(k, skip=1) + 4.0), avoid):
                if bidx and k - bidx[-1] < min_gap:
                    if c[k] > c[bidx[-1]]:
                        bidx[-1] = k
                    continue
                bidx.append(k)
        cut_ids = ["c%d" % (j + 1) for j in range(len(bidx) + 1)]

    cut_starts = [0.0] + [float(t[k]) for k in bidx]
    cut_ends = cut_starts[1:] + [float(duration)]
    cuts = [{"id": cut_ids[j], "startSec": round(cut_starts[j], 3), "endSec": round(cut_ends[j], 3), "source": cut_source}
            for j in range(len(cut_starts))]
    seg_of_frame = np.zeros(n, dtype=int)
    for j, k in enumerate(bidx):
        seg_of_frame[k:] = j + 1

    def cut_at(sec):
        for cu in cuts:
            if cu["startSec"] <= sec < cu["endSec"]:
                return cu["id"]
        return cuts[-1]["id"]

    # 플리커 판정 — 스파이크 앞 프레임부터 복귀 프레임까지 한 컷 안에 다 있어야 한다(경계를 걸치면 플리커가 아니다).
    suspect_flicker = []
    flick_kept = []
    for (i0, ln, spike, ret) in cands:
        j_ret = min(n - 1, i0 + ln)
        if seg_of_frame[i0 - 1] != seg_of_frame[j_ret]:
            continue
        flick_kept.append((i0, ln, spike, ret))
        ld = float(luma_mean[i0:i0 + ln].mean() - (luma_mean[i0 - 1] + luma_mean[j_ret]) / 2.0)
        suspect_flicker.append({
            "type": "flicker_spike", "startSec": round(float(t[i0]), 3), "endSec": round(float(t[i0] + ln / native), 3),
            "cutId": cut_at(float(t[i0])), "severity": "P1" if spike >= 25.0 else "P2",
            "metric": {"frames": ln, "l1Spike": round(spike, 2), "l1Return": round(float(ret), 2),
                       "lumaDelta": round(ld, 4), "ncc": round(ncc(gray[i0 - 1], gray[i0]), 4)},
            "reason": "컷 내부 %d프레임 밝기·구조 스파이크(차분 %.1f → 복귀 %.1f)" % (ln, spike, ret),
        })
    flick_frames = frames_of(flick_kept)

    # 3) 움직임 — 약 motion_fps로 솎은 프레임(플리커는 원본 fps 그대로 위에서 쟀다)
    step = max(1, int(round(native / motion_fps)))
    mi = list(range(0, n, step))
    mfps = native / step
    radius = max(4, int(round(6 * scale)))
    thr = 0.75 * scale
    dom, cen, bot, mdiff, mtime, mseg = [], [], [], [], [], []
    for a, b in zip(mi[:-1], mi[1:]):
        bad = seg_of_frame[a] != seg_of_frame[b] or any(k in flick_frames for k in range(a, b + 1))
        mtime.append(float(t[b]))
        mseg.append(int(seg_of_frame[b]))
        if bad:
            dom.append(np.nan); cen.append(np.nan); bot.append(np.nan); mdiff.append(np.nan)
            continue
        mdiff.append(l1(gray[a], gray[b]))
        if HAS_CV2:
            fx, fy = flow_blocks_cv2(gray[a], gray[b])
        else:
            fx, fy = flow_blocks_numpy(gray[a], gray[b], radius)
        d, ce, bo, _ = region_flow(fx, fy, scale)
        dom.append(d); cen.append(ce); bot.append(bo)
    dom, cen, bot, mdiff = map(np.array, (dom, cen, bot, mdiff))
    mseg = np.array(mseg)
    suspect_motion = []
    W = max(2, int(round(0.75 * mfps)))

    def seg_bounds(sj):
        return cuts[sj]["startSec"], cuts[sj]["endSec"]

    # 3-a) 급반전
    k = W
    while k <= len(dom) - W:
        bw, aw_ = dom[k - W:k], dom[k:k + W]
        if len(set(mseg[k - W:k + W].tolist())) == 1:
            bv, av = bw[~np.isnan(bw)], aw_[~np.isnan(aw_)]
            if len(bv) >= 0.75 * W and len(av) >= 0.75 * W:
                mb, ma = float(np.median(bv)), float(np.median(av))
                cons_b = np.mean(np.sign(bv) == np.sign(mb)) >= 0.8
                cons_a = np.mean(np.sign(av) == np.sign(ma)) >= 0.8
                if abs(mb) >= thr and abs(ma) >= thr and np.sign(mb) != np.sign(ma) and cons_b and cons_a:
                    tk = mtime[k - 1]
                    s0, s1 = seg_bounds(int(mseg[k]))
                    suspect_motion.append({
                        "type": "direction_reversal", "startSec": round(max(s0, tk - 0.5), 3), "endSec": round(min(s1, tk + 0.5), 3),
                        "cutId": cuts[int(mseg[k])]["id"],
                        "severity": "P0" if min(abs(mb), abs(ma)) >= 3 * thr else "P1",
                        "metric": {"beforeDx": round(mb, 3), "afterDx": round(ma, 3), "unit": "px/frame@%dw·%.2gfps" % (aw, mfps)},
                        "reason": "한 컷 안에서 지배적 수평 이동이 %s → %s 방향으로 뒤집힘" % ("오른쪽" if mb > 0 else "왼쪽", "오른쪽" if ma > 0 else "왼쪽"),
                    })
                    k += W
                    continue
        k += 1

    # 3-b) 발·몸통 부호 어긋남(문워크)
    need = max(2, int(math.ceil(1.0 * mfps)))
    run = []
    for k in range(len(cen) + 1):
        ok = k < len(cen) and not np.isnan(cen[k]) and not np.isnan(bot[k]) and abs(cen[k]) >= thr and abs(bot[k]) >= thr \
            and np.sign(cen[k]) != np.sign(bot[k]) and (not run or mseg[k] == mseg[run[0]])
        if ok:
            run.append(k)
            continue
        if len(run) >= need:
            sj = int(mseg[run[0]])
            suspect_motion.append({
                "type": "foot_body_mismatch", "startSec": round(mtime[run[0]] - 1 / mfps, 3), "endSec": round(mtime[run[-1]], 3),
                "cutId": cuts[sj]["id"], "severity": "P1",
                "metric": {"centerDx": round(float(np.mean(cen[run])), 3), "bottomDx": round(float(np.mean(bot[run])), 3)},
                "reason": "하단(발·지면)과 중앙(몸통) 수평 흐름이 반대 방향 — 거꾸로 걷기·문워크 의심",
            })
        run = []

    # 3-c) 굳음 — 같은 컷 안에서 앞뒤로 움직임이 있는데 1.0초 이상 차분이 거의 0
    need_f = max(2, int(math.ceil(FREEZE_MIN_SEC * mfps)))
    k = 0
    while k < len(mdiff):
        if not np.isnan(mdiff[k]) and mdiff[k] < STILL_DIFF:
            e = k
            while e + 1 < len(mdiff) and not np.isnan(mdiff[e + 1]) and mdiff[e + 1] < STILL_DIFF and mseg[e + 1] == mseg[k]:
                e += 1
            if e - k + 1 >= need_f:
                same = mseg == mseg[k]
                before = [x for x in range(0, k) if same[x] and not np.isnan(mdiff[x]) and mdiff[x] > MOVING_DIFF]
                after = [x for x in range(e + 1, len(mdiff)) if same[x] and not np.isnan(mdiff[x]) and mdiff[x] > MOVING_DIFF]
                if before and after:
                    dsec = (e - k + 1) / mfps
                    suspect_motion.append({
                        "type": "freeze", "startSec": round(mtime[k] - 1 / mfps, 3), "endSec": round(mtime[e], 3),
                        "cutId": cuts[int(mseg[k])]["id"], "severity": "P1" if dsec >= 2.0 else "P2",
                        "metric": {"durationSec": round(dsec, 3), "meanDiff": round(float(np.mean(mdiff[k:e + 1])), 4)},
                        "reason": "앞뒤로 움직이던 컷 안에서 %.1f초 동안 프레임 차분이 거의 0" % dsec,
                    })
            k = e + 1
            continue
        k += 1
    suspect_motion.sort(key=lambda x: x["startSec"])

    # 4) 컷 경계 색 연속성 — 프레임별 통계의 평균으로 견준다
    def stats(idx):
        return {key: float(np.mean(fst[key][idx])) for key in ("black", "luma", "temp", "sat")}

    suspect_color = []
    strip_pairs = []
    for j, k in enumerate(bidx):
        prev_lo = 0 if j == 0 else bidx[j - 1]
        nxt_hi = bidx[j + 1] if j + 1 < len(bidx) else n
        prev_idx = [x for x in range(k - 1, prev_lo - 1, -1) if x not in flick_frames][:3]
        next_idx = [x for x in range(k, nxt_hi) if x not in flick_frames][:3]
        if not prev_idx or not next_idx:
            continue
        a, b = stats(prev_idx), stats(next_idx)
        d = {"blackLevelDelta": b["black"] - a["black"], "lumaDelta": b["luma"] - a["luma"],
             "tempShift": b["temp"] - a["temp"], "satDelta": b["sat"] - a["sat"]}
        over = [key for key, lim in COLOR_LIMITS.items() if abs(d[key]) >= lim]
        if not over:
            continue
        severe = any(abs(d[key]) >= 1.75 * COLOR_LIMITS[key] for key in over)
        suspect_color.append({
            "boundarySec": round(float(t[k]), 3), "fromCut": cuts[j]["id"], "toCut": cuts[j + 1]["id"],
            "blackLevelDelta": round(d["blackLevelDelta"], 4), "lumaDelta": round(d["lumaDelta"], 4),
            "tempShift": round(d["tempShift"], 4), "satDelta": round(d["satDelta"], 4),
            "severity": "P1" if severe else "P2", "exceeded": over,
            "reason": "컷 경계 %s 튐" % "·".join({"lumaDelta": "휘도", "blackLevelDelta": "블랙 레벨", "tempShift": "색온도(R-B)", "satDelta": "채도"}[x] for x in over),
        })
        strip_pairs.append((prev_idx[0], next_idx[0]))

    # 집중 구간
    wins = []
    for m_ in suspect_motion + suspect_flicker:
        wins.append([max(0.0, m_["startSec"] - 0.5), min(duration, m_["endSec"] + 0.5), m_["type"]])
    for cj in suspect_color:
        wins.append([max(0.0, cj["boundarySec"] - 0.75), min(duration, cj["boundarySec"] + 0.75), "color_jump"])
    wins.sort()
    merged = []
    for w in wins:
        if merged and w[0] <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], w[1])
            if w[2] not in merged[-1][2]:
                merged[-1][2].append(w[2])
        else:
            merged.append([w[0], w[1], [w[2]]])
    focus = [{"startSec": round(a, 3), "endSec": round(b, 3), "reason": "+".join(r)} for a, b, r in merged]

    result = {
        "schema": SCHEMA,
        "video": display_name or os.path.basename(video),
        "videoSha256": sha_before,
        "durationSec": round(float(duration), 3),
        "fps": round(mfps, 3),
        "sourceFps": round(info["fps"], 3),
        "flickerFps": round(native, 3),
        "analysisSize": [aw, ah],
        "engine": "cv2-farneback" if HAS_CV2 else "numpy-blockmatch",
        "hasAudio": info["hasAudio"],
        "cuts": cuts,
        "suspectMotion": suspect_motion,
        "suspectFlicker": suspect_flicker,
        "suspectColorJumps": suspect_color,
        "summary": {
            "motionCount": len(suspect_motion), "flickerCount": len(suspect_flicker), "colorJumpCount": len(suspect_color),
            "pass": not (suspect_motion or suspect_flicker or suspect_color), "focusWindows": focus,
        },
    }
    read_info = {"rate": native, "size": (aw, ah), "videoSha256": sha_before}
    return result, read_info, strip_pairs


def atomic_write_bytes(path, data):
    tmp = "%s.%d.tmp" % (path, os.getpid())
    try:
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def write_strip(path, video, read_info, pairs):
    pairs = pairs[:8]
    aw, ah = read_info["size"]
    frames = read_selected_frames(video, read_info["rate"], aw, ah, [k for pr in pairs for k in pr])
    h, w = ah * 2, aw * 2
    gap = 4
    rows = []
    for a, b in pairs:
        fa = frames[a].repeat(2, axis=0).repeat(2, axis=1)
        fb = frames[b].repeat(2, axis=0).repeat(2, axis=1)
        sep = np.full((h, gap, 3), 255, dtype=np.uint8)
        rows.append(np.concatenate([fa, sep, fb], axis=1))
        rows.append(np.full((gap, 2 * w + gap, 3), 255, dtype=np.uint8))
    img = np.ascontiguousarray(np.concatenate(rows[:-1], axis=0))
    # ffmpeg가 형식을 확장자로 고르므로 인코딩 임시 파일은 늘 .jpg로 끝난다 — path 자체가 임시 이름(GA4)이어도 된다
    tmp = "%s.%d.enc.jpg" % (path, os.getpid())
    try:
        p = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                            "-s", "%dx%d" % (img.shape[1], img.shape[0]), "-i", "pipe:0", "-frames:v", "1", "-q:v", "3", tmp],
                           input=img.tobytes(), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=ffmpeg_timeout())
        if p.returncode != 0 or not os.path.exists(tmp):
            die("비교 띠 JPG 쓰기 실패 — " + last_line(p.stderr.decode("utf-8", "replace")))
        os.replace(tmp, path)
    except subprocess.TimeoutExpired:
        die("비교 띠 JPG 쓰기 시간 초과")
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


USAGE = "사용: python -I -X utf8 tools/lib/모션색연속성관문.py <영상.mp4> [--컷표 f] [--밖 d] [--json] [--fps 8] [--해상도 160|320] [--플리커fps 60]"


def parse_args(argv):
    o = {"video": None, "cut_table": None, "out_dir": None, "json": False,
         "motion_fps": 8.0, "max_w": 160, "flicker_cap": FLICKER_FPS_CAP}

    def value(i, name):
        if i + 1 >= len(argv) or argv[i + 1] == "" or argv[i + 1].startswith("--"):
            die("%s 뒤에 값이 없다 — %s" % (name, USAGE))
        return argv[i + 1]

    def number(i, name):
        v = value(i, name)
        try:
            x = float(v)
        except ValueError:
            die("%s 값이 숫자가 아니다: %s" % (name, v[:40]))
        if not math.isfinite(x) or x <= 0:
            die("%s 값은 0보다 큰 수여야 한다" % name)
        return x

    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--컷표":
            o["cut_table"] = value(i, a); i += 2; continue
        if a == "--밖":
            o["out_dir"] = value(i, a); i += 2; continue
        if a == "--json":
            o["json"] = True; i += 1; continue
        if a == "--fps":
            o["motion_fps"] = max(1.0, number(i, a)); i += 2; continue
        if a == "--해상도":
            o["max_w"] = 320 if number(i, a) >= 320 else 160; i += 2; continue
        if a == "--플리커fps":
            o["flicker_cap"] = max(4.0, number(i, a)); i += 2; continue
        if a.startswith("--"):
            die("모르는 인자 " + a)
        if o["video"]:
            die("영상은 하나만 받는다")
        o["video"] = a
        i += 1
    return o


def snapshot_video(video, tmpdir):
    """GA8(12-08 GPT 6.2 r2) — 입력 영상을 임시 폴더에 단 한 번 복사한 불변 스냅샷. 원래 확장자를 지킨다."""
    snap = os.path.join(tmpdir, "snap" + os.path.splitext(video)[1])
    shutil.copyfile(video, snap)
    return snap


def main(argv):
    o = parse_args(argv)
    video = o["video"]
    if not video or not os.path.isfile(video):
        die("영상 파일이 없다 — " + USAGE)
    if o["cut_table"] and not os.path.isfile(o["cut_table"]):
        die("컷표 파일이 없다")
    out_dir = o["out_dir"]
    # GA8 — 해시 · probe · 프레임 · 비교 띠를 모두 불변 스냅샷에서만 읽는다. 원본이 중간에 A→B→A로 바뀌어도
    # 계측 바이트는 스냅샷 하나이고, 끝에서 원본 해시가 스냅샷 해시와 다르면 아무것도 봉인하지 않는다(종료 2 · 임시 폴더 자동 정리).
    with tempfile.TemporaryDirectory(prefix="synk-mc-snap-") as tmpdir:
        snap = snapshot_video(video, tmpdir)
        result, read_info, pairs = analyze(snap, o["cut_table"], o["motion_fps"], o["max_w"], o["flicker_cap"],
                                           display_name=os.path.basename(video))
        snap_sha = read_info["videoSha256"]
        strip = tmp_strip = None
        try:
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
                if pairs:
                    strip = os.path.join(out_dir, "색경계_비교.jpg")
                    # GA4 — 기존 띠는 원본 해시 최종 확인을 통과한 뒤에만 원자 교체한다
                    tmp_strip = "%s.tmp-%d-%s" % (strip, os.getpid(), secrets.token_hex(4))
                    write_strip(tmp_strip, snap, read_info, pairs)
                    result["comparisonImage"] = "색경계_비교.jpg"
            if sha256_file(video) != snap_sha:
                die(VIDEO_CHANGED)
            if tmp_strip:
                os.replace(tmp_strip, strip)
                tmp_strip = None
        finally:
            if tmp_strip and os.path.exists(tmp_strip):
                try:
                    os.remove(tmp_strip)   # 자기가 만든 임시 띠만 지운다 — 기존 색경계_비교.jpg는 건드리지 않는다
                except OSError:
                    pass
    if out_dir:
        atomic_write_bytes(os.path.join(out_dir, "결과.json"),
                           (json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    s = result["summary"]
    if o["json"]:
        sys.stdout.write(json.dumps(result, ensure_ascii=False) + "\n")
    else:
        sys.stdout.write("%s %s — 움직임 %d · 플리커 %d · 색 튐 %d (%s)\n" % (
            "통과" if s["pass"] else "의심", result["video"], s["motionCount"], s["flickerCount"], s["colorJumpCount"], result["engine"]))
        for w in s["focusWindows"]:
            sys.stdout.write("  %.2f–%.2f초 %s\n" % (w["startSec"], w["endSec"], w["reason"]))
    return 0 if s["pass"] else 1


def entry(argv):
    """처리되지 않은 예외도 「의심 있음(1)」과 겹치지 않게 계측 실패(2)로 끝낸다."""
    try:
        return main(argv)
    except SystemExit:
        raise
    except KeyboardInterrupt:
        sys.stderr.write("확인 불가: 중단됨\n")
        return 2
    except BaseException as e:  # noqa: BLE001 — 어떤 예외든 종료 2
        sys.stderr.write("확인 불가: 처리되지 않은 오류 — %s: %s\n" % (type(e).__name__, str(e)[:300]))
        return 2


if __name__ == "__main__":
    sys.exit(entry(sys.argv[1:]))
