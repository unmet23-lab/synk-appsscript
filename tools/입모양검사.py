# 입모양 검사 — 노래하거나 말하는 컷의 입 움직임이 그 자리의 목소리와 맞는지 잰다(2026-11-26, 유호님 「몇군데 입모양이 안맞는부분이 있거든? …
#   체크가 가능하다면 입모양 체크 관문도 하나 넣어야할것같아」 · AI IDOL 「시스루」 최종본).
#
#   python -X utf8 tools/입모양검사.py <영상> [--종류 노래|말] [--목소리 <목소리만 wav>] [--노래컷 <몇 초,…|모두>] [--본것 <몇 초,…>] [--안닿음 <초-초,…>] [--판표 <json>] [--곡 <원곡 wav>]
#          [--컷표 <컷표.json>] [--받음 <받은 판 폴더>] [--밖 <폴더>] [--json]
#   --컷표: 목소리견본 · 직접발성 · 립싱크 · 노래 · 대사 컷을 노래컷으로 자동으로 넣는다(--노래컷을 빠뜨려 「확인」으로 빠져나가지 않게, 12-08).
#   --컷표 + --받음(또는 --판표): 립싱크 컷마다 판 소리의 50Hz 포락선을 곡(--곡, 없으면 영상) 그 구간과 맞대 0.12초 넘는 밀림 · 다른 리듬 · 무음 판을
#   얼굴을 못 잰 컷까지 걸림(원인 판어긋남)으로 낸다(경북 MV M06 -0.48초 · 점검표 67).
#   python -X utf8 tools/입모양검사.py --배움 <입.npz,…> --목소리들 <wav,…> --종류 <이름>     새 무게를 배워 tools/lib/입모양모델.npz에 더한다
#   python -X utf8 tools/입모양검사.py --자체시험                                             계산만 시험한다(영상 · 모델 없이)
#
# 왜 있나: 판을 받을 때 잰 것은 판 소리와 곡의 시각 차이뿐이었다. 소리가 곡에 맞아도 입은 (가) 첫 음절만 부르고 웃은 채 굳거나 (나) 낱말과 다른 모양으로
#   움직이거나 (다) 앞질러 움직인다. 또 편집에서 남은 구간을 다른 구절 자리에 붙이면 입이 다른 가사를 부른다. 그래서 다 만든 영상의 그림과 소리로 잰다.
# 어떻게 재나:
#   ① 컷을 장 차이로 나눈다(1/30초 장, 96×54).
#   ② 장마다 가장 큰 얼굴의 입 벌림 · 턱 · 오므림을 잰다(mediapipe FaceLandmarker — SYNK_FACE_PY 환경, 모델은 그 환경 옆 models/face_landmarker.task).
#   ③ 목소리(노래는 Demucs로 뗀 것)의 로그 멜 26칸 × 앞뒤 6장으로 입을 어림하는 선형 모델(tools/lib/입모양모델.npz)을 돌려, 컷 안에서 잰 입과의 상관을 본다.
#      자리 점수 = 그 자리에서의 상관(벌림 · 턱 · 오므림 평균), 최고 = 앞뒤 0.6초로 밀어 본 가운데 가장 높은 상관, 밀림 = 그때의 초(+면 입이 목소리보다 이르다).
#   ④ 입 굳음 = 목소리가 나오는데 입 움직임이 거의 없는 가장 긴 구간.
#   목소리가 -50dBFS 아래인 구간에서 정면 한 얼굴의 입이 반복해 열리고 닫히면 「무음입」에 영상 초를 적고 확인한다.
#   ⑤ --판표([[영상 안 초, 길이, 판 파일, 판 안 시작초], …])와 --곡을 주면 판에 딸린 소리와 곡의 시각 차이도 본다 — 남은 구간을 다른 구절에 붙인 컷을 잡는다.
# 판정: 걸림(--노래컷에 든 컷만) · 확인(그 밖의 컷, 짧거나 얼굴이 여럿이거나 값이 문턱 언저리) · 통과 · 입 안 움직임(알림) · 못 잼(얼굴 없음 · 작음 · 옆모습).
#   끝 코드 0 = 걸림 · 확인 없음, 2 = 확인만, 1 = 걸림 있음, 3 = 못 돌림.
# 입모양.json 맨 위 「영상sha256」(입력 영상 파일의 SHA-256)과 컷마다 「원인코드」(밀림 · 따로 · 굳음 · 멈춤 · 무음입 · 판어긋남 · 입술닿음 · 문턱 —
#   걸림 · 확인 컷만)를 적는다. 실사학습환류.js가 확정 영상 맞춤과 원인 셈에 그대로 쓴다(12-07 v2 확인 검수 GD10 · GD11).
#   영상sha256은 검사 시작에 한 번 재서 고정하고 끝에 다시 재 맞춘다 — 도중에 영상이 바뀌면 결과를 쓰지 않고 끝 코드 3(GF2).
#   결과 폴더의 입.npz · 소리_목소리.wav는 옆 <캐시>.meta.json의 입력 해시가 지금 입력과 같을 때만 다시 쓴다(GF1).
# 맞춰 본 것(시스루 202초, 11-26): 잘 맞는 컷의 입을 일부러 0.2 · 0.3 · 0.5초 밀면 96 · 94 · 98%, 0.15초는 73%, 다른 자리 노래에 붙이면 78%가 문턱에 걸렸다.
#   그 판은 빼고 배운 모델로 쟀다(판 하나씩 빼기). 눈으로 본 것과 맞은 것: 로하 손가락 컷(첫 음절 뒤 굳음) · 새봄 흰 종이 컷 · 해인 클로즈업 · 윤슬 커튼 컷(0.15초 이름).
#   말 무게는 인터뷰 252초의 앞 절반으로 배워 뒤 절반을 쟀다: 2초 창 53개 가운데 83%가 0.1초 안, 자리 점수 0.15 아래는 4%. 노래 무게로 말을 재면 57%라 나눠 둔다.
# 한계: 노래 무게는 곡 하나(한국어 걸그룹 댄스팝)에서 배웠다 — 다른 곡 · 다른 목소리에서는 맞는 비율을 다시 재기 전까지 「확인」으로 읽는다(--배움으로 그 편 판을 더할 수 있다).
#   때만 맞고 모양이 틀린 입(씨스루를 시프루로, 어 어를 어 음 어로)은 상관으로 못 잡는다. 되풀이되는 낱말은 --안닿음으로 자리를 적고 띠를 본다(11-26 유호님이 먼저 보셨다).
#   네 명이 함께 부르는 컷은 가장 큰 얼굴만 재서 확인까지만 낸다(시스루 0:56.5의 네 입 굳음은 못 잡았다 — 여럿이 부르는 컷은 눈으로 본다).
#   1.2초보다 짧은 컷, 옆모습, 웃는 컷은 값이 흔들린다. 점수가 낮아도 낱장 띠(결과 폴더의 띠_*.jpg — 노랑 = 목소리 크기, 초록 = 입 벌림)를 눈으로 보고 정한다.
import argparse
import json
import math
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(HERE, "lib", "입모양모델.npz")
FACE_PY = os.environ.get("SYNK_FACE_PY", r"C:\SYNK-LoRA\tools\measure\venv\Scripts\python.exe")
FPS, SR, NFFT, CTX, NB = 30, 16000, 1024, 6, 26
W, H = 1280, 720
CH = (0, 1, 2)                     # 벌림 · 턱 · 오므림
FACE_MIN, MOVE_MIN = 90, 0.03      # 얼굴 높이(720p px) · 입 벌림 폭(얼굴 높이의 몫)
LOW, GAP, LAG = 0.15, 0.20, 0.12   # 자리 점수 · 최고와의 차 · 밀림(초)
STUCK, STUCK_MED = 0.85, 0.06      # 굳은 구간(초) · 움직임 가운데값
SHORT = 1.2                        # 이보다 짧은 컷은 걸림으로 올리지 않는다(밀림이 뚜렷할 때만)


def 재기(video, out):
    """measure 환경에서 돈다 — 장마다 얼굴 · 입."""
    import numpy as np
    import mediapipe as mp
    from mediapipe.tasks import python as tp
    from mediapipe.tasks.python import vision
    task = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(sys.executable))), "models", "face_landmarker.task")
    opt = vision.FaceLandmarkerOptions(base_options=tp.BaseOptions(model_asset_buffer=open(task, "rb").read()), running_mode=vision.RunningMode.IMAGE,
                                       num_faces=4, output_face_blendshapes=True, min_face_detection_confidence=0.4, min_face_presence_confidence=0.4)
    lm = vision.FaceLandmarker.create_from_options(opt)
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    rows, n = [], 0
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3:
            break
        r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.frombuffer(b, np.uint8).reshape(H, W, 3).copy()))
        for k, l in enumerate(r.face_landmarks):
            a = np.array([(q.x * W, q.y * H, q.z * W) for q in l])
            x0, y0 = a[:, :2].min(0)
            x1, y1 = a[:, :2].max(0)
            d = lambda i, j: float(np.linalg.norm(a[i] - a[j]))
            face = d(10, 152) + 1e-6
            bl = {c.category_name: c.score for c in r.face_blendshapes[k]}
            yaw = float((a[1, 0] - (a[234, 0] + a[454, 0]) / 2) / (abs(a[454, 0] - a[234, 0]) + 1e-6))
            rows.append([n, k, x0, y0, x1 - x0, y1 - y0, (d(13, 14) + d(82, 87) + d(312, 317)) / 3 / face, d(78, 308) / face,
                         bl.get("jawOpen", 0), bl.get("mouthFunnel", 0), bl.get("mouthPucker", 0), yaw])
        n += 1
    np.savez_compressed(out, rows=np.array(rows, np.float32).reshape(-1, 12), n=n)


def 소리(f, rate=SR, 영상시각=False):
    import numpy as np
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn",
                        *(["-af", f"aresample={rate}:async=1:first_pts=0"] if 영상시각 else []), "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, np.float32)


def 특징(x):
    """30장/초 로그 멜(앞뒤 6장) · 장마다 목소리 크기(dB, 위 1%가 0)."""
    import numpy as np
    hop = SR / FPS
    n = int(len(x) * FPS / SR)
    win, S = np.hanning(NFFT), np.zeros((n, NFFT // 2 + 1))
    for i in range(n):
        c = int((i + .5) * hop) - NFFT // 2
        a, b = max(0, c), min(len(x), c + NFFT)
        s = np.zeros(NFFT)
        if b > a:
            s[a - c:b - c] = x[a:b]
        S[i] = np.abs(np.fft.rfft(s * win)) ** 2
    fr = np.linspace(0, SR / 2, NFFT // 2 + 1)
    mel, inv = (lambda f: 2595 * np.log10(1 + f / 700)), (lambda z: 700 * (10 ** (z / 2595) - 1))
    e = inv(np.linspace(mel(100), mel(7000), NB + 2))
    fb = np.maximum(0, np.minimum((fr[None] - e[:-2, None]) / (e[1:-1] - e[:-2])[:, None], (e[2:, None] - fr[None]) / (e[2:] - e[1:-1])[:, None]))
    M = np.log10(S @ fb.T + 1e-6)
    db = 10 * np.log10(S[:, (fr > 150) & (fr < 5000)].sum(1) + 1e-9)
    M = (M - M.mean(0)) / (M.std(0) + 1e-6)
    return np.concatenate([np.roll(M, -k, 0) for k in range(-CTX, CTX + 1)], 1), db - np.percentile(db, 99)


def 입줄(npz):
    """장마다 가장 큰 얼굴의 [벌림, 턱, 오므림, 얼굴 높이, yaw, 얼굴 수, x, y, w, h]."""
    import numpy as np
    with np.load(npz) as z:
        r, n = z["rows"], int(z["n"])
    out = np.full((n, 10), np.nan)
    if not len(r):
        return out
    frames = r[:, 0]
    valid = (frames >= 0) & (frames < n) & (frames == np.floor(frames))
    if not valid.all():
        r = r[valid]
    if not len(r):
        return out
    if np.any(r[1:, 0] < r[:-1, 0]):
        r = r[np.argsort(r[:, 0], kind="stable")]
    # 같은 장의 얼굴만 비교한다. 같은 넓이에서는 먼저 기록된 얼굴을 쓴다.
    bounds = np.r_[0, np.flatnonzero(r[1:, 0] != r[:-1, 0]) + 1, len(r)]
    areas = r[:, 4] * r[:, 5]
    for start, end in zip(bounds, bounds[1:]):
        b = r[start + np.argmax(areas[start:end])]
        out[int(b[0])] = [b[6], b[8], b[9] + b[10], b[5], b[11], end - start, b[2], b[3], b[4], b[5]]
    return out


def 컷경계(video):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", f"fps={FPS},scale=96:54", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, 54, 96, 3).astype(np.float32)
    d = np.abs(np.diff(a, axis=0)).mean((1, 2, 3))
    out = [0]
    for i in range(len(d)):
        if d[i] > 16 and d[i] > 2.2 * np.median(d[max(0, i - 8):i + 9]) and i + 1 - out[-1] >= 6:
            out.append(i + 1)
    return out + [len(a)]


def 점수(P, tr, g, l=0):
    """g(장 번호)의 입과 l장 뒤 목소리로 어림한 입의 상관 평균."""
    import numpy as np
    j = g + l
    q = (j >= 0) & (j < len(P))
    if q.sum() < 12:
        return float("nan")
    v = [np.corrcoef(P[j[q], i], tr[g[q], c])[0, 1] if tr[g[q], c].std() > 1e-4 else 0.0 for i, c in enumerate(CH)]
    return float(np.mean(v))


def 무음장(x):
    """각 영상 장에 해당하는 목소리 RMS(dBFS). 파일 전체가 무음이어도 기준이 바뀌지 않는다."""
    import numpy as np
    n = len(x) * FPS // SR
    edges = np.arange(n + 1) * SR // FPS
    power = np.r_[0., np.cumsum(x[:edges[-1]] ** 2, dtype=np.float64)]
    dbfs = 10 * np.log10(np.diff(power[edges]) / np.diff(edges) + 1e-12)
    return dbfs < -50


def 무음입(seg, quiet, start):
    """한 얼굴을 연속으로 잰 무음에서 입이 눈에 띄게 열렸다 닫힌 구간만 확인한다."""
    import numpy as np
    seg = seg[:len(quiet)]
    valid = quiet[:len(seg)] & (seg[:, 3] >= FACE_MIN) & (np.abs(seg[:, 4]) < .6) & (seg[:, 5] == 1)
    edges = np.flatnonzero(np.diff(np.r_[False, valid, False]))
    rows = []
    for a, b in edges.reshape(-1, 2):
        if b - a < FPS // 2:
            continue
        # 떨어진 한 장이나 웃으며 한 번 입을 여는 것과 구별한다.
        for left in range(a, b - FPS // 2 + 1, FPS // 5):
            right = min(left + FPS, b)
            v = seg[left:right, 0]
            low, high = np.percentile(v, [15, 85])
            if high - low < MOVE_MIN:
                continue
            extremes = v[(v <= low + .2 * (high - low)) | (v >= high - .2 * (high - low))]
            if np.count_nonzero(np.diff(extremes > (low + high) / 2)) < 3:
                continue
            if rows and left <= rows[-1][1]:
                rows[-1][1] = right
            else:
                rows.append([left, right])
    return [[round((start + left) / FPS, 3), round((start + right) / FPS, 3)] for left, right in rows]


def 굳음(tr, on):
    """목소리가 나오는 동안 입이 거의 안 움직인 가장 긴 초 · 움직임 가운데값."""
    import numpy as np
    d = sum(np.abs(np.diff(tr[:, c], prepend=tr[0, c])) / s for c, s in ((0, .1), (1, .4), (2, .6)))
    d = np.convolve(np.nan_to_num(d, nan=1.0), np.ones(5) / 5, "same")
    run = best = 0
    for i in range(len(d)):
        run = run + 1 if d[i] < .07 and not np.isnan(tr[i, 0]) and on[i] else 0
        best = max(best, run)
    ok = ~np.isnan(tr[:, 0])
    return best / FPS, float(np.median(d[ok])) if ok.any() else 1.0


def 판정(r, 노래컷):
    """한 컷의 값(r)을 걸림 · 확인 · 통과로. 까닭을 함께 낸다."""
    까닭 = []
    밀림 = abs(r["밀림"]) >= LAG and r["최고"] - r["자리"] > GAP
    if 밀림 and r["자리"] < LOW + .05:
        까닭.append(f"입이 목소리보다 {abs(r['밀림']):.2f}초 {'이르다' if r['밀림'] > 0 else '늦다'}(또는 다른 말을 한다)")
    elif r["자리"] < LOW and r["길이"] >= SHORT:
        까닭.append("입 모양이 목소리와 따로 움직인다")
    if r["굳음"] >= STUCK or r["움직임"] < STUCK_MED:
        까닭.append(f"목소리가 나오는데 입이 {r['굳음']:.1f}초 굳어 있다")
    입흠 = bool(까닭)
    if r.get("판어긋남") and r["자리"] < .35:      # 후렴처럼 판을 다른 자리에 다시 쓴 컷이 많아, 소리만 어긋난 것은 확인까지만
        까닭.append(r["판어긋남"])
    if not 까닭:
        return ("확인" if 밀림 and 노래컷 and r["길이"] >= SHORT else "통과"), (["값이 문턱 언저리"] if 밀림 and 노래컷 and r["길이"] >= SHORT else [])
    약함 = not 입흠 or r["얼굴"] > 1 or r["옆"] or (r["길이"] < SHORT and not (밀림 and r["최고"] >= .45))
    return ("걸림" if 노래컷 and not 약함 else "확인"), 까닭


def 닿음(tr, a, b):
    """a~b초에 두 입술이 닿은 장 수. 씨스루처럼 입술소리(ㅁ ㅂ ㅃ ㅍ m b p f)가 없는 낱말에서 쓴다(시스루 실측: 닿은 판 0.002~0.005, 안 닿은 판 0.007 위)."""
    s = tr[int(round(a * FPS)):int(round(b * FPS)), 0]
    return int((s < .006).sum())


def 판소리차(표, 곡):
    """컷마다 판에 딸린 소리(그 컷 구간)를 곡에 대 본 시각 차이. 세 창이 안 맞으면 None(곡과 다른 자리 · 소리 없음)."""
    import numpy as np
    from scipy.signal import fftconvolve
    song = 소리(곡, 8000)
    out = {}
    for t, L, f, x in 표:
        full = 소리(f, 8000)
        rs = []
        for a0, n in ((x, L), (max(0, x - .4), L + .4), (x, min(L + .5, 5 - x)), (.2, 4.6)):
            a = full[int(a0 * 8000):int((a0 + n) * 8000)]
            T = t + a0 - x
            s0 = max(0, T - 2)
            s = song[int(s0 * 8000):int((T + 2 + n) * 8000)]
            if len(a) < 6000 or len(s) <= len(a) or np.abs(a).max() < 1e-3:
                continue
            c = fftconvolve(s, a[::-1], "valid")
            q = np.concatenate(([0.0], np.cumsum(s.astype(float) ** 2)))
            e = np.sqrt((q[len(a):] - q[:-len(a)])[:len(c)] * float((a.astype(float) ** 2).sum())) + 1e-9
            rs.append(s0 + int((c / e).argmax()) / 8000 - T)
        med = float(np.median(rs)) if rs else 0.0
        out[round(t, 2)] = med if len(rs) >= 3 and sum(abs(r - med) < .06 for r in rs) >= 3 else None
    return out


# ───────── 컷표 립싱크 컷 · 판 소리 포락선 밀림(12-08 유호님 「입 모양이랑 노래랑 따로놀아」 · 점검표 67) ─────────
# 왜: 12-08 뮤직비디오 편에서 이 도구가 다섯 컷의 어긋남을 잡았는데 --노래컷을 안 줘 「확인」으로 빠져나갔고, 얼굴이 작은 컷(-0.48초)은 「못 잼」으로 빠졌다.
#   --컷표를 주면 립싱크 · 직접 발성 컷을 구간 겹침으로 노래컷에 자동으로 넣고, --받음(받은 판 폴더)이나 --판표를 같이 주면 판에 딸린 소리의 50Hz RMS 포락선을
#   최종 곡(및 분리 목소리 스템) 그 구간과 맞대어(numpy만) 밀림 · 무음 판 · 누락 파일을 걸림(원인 판어긋남)으로 잡는다.
ENV_HZ = 50
ENV_LAG = 1.5                       # 포락선을 밀어 보는 앞뒤 초(±1.5초)
ENV_RMS_OFF = .005                  # 무음으로 구운 판 문턱
ENV_C0, ENV_BEST, ENV_SHIFT, ENV_GAP = .25, .30, .12, .12
_발성말 = re.compile(
    r"립싱크|lip[- ]?sync|노래한|노래해|노래했|노래하|노래를\s*부|노래\s*부|부르는|부른다|부르며|합창|열창|대사(?!관|령|부|성|당|원|적)|외친|외치|소리친|소리치|말한다|말하며|말하듯|말하고|말을\s*건|중얼|속삭"
    r"|\bsings?\b|\bsinging\b|\bspeaks?\b|\bspeaking\b|\bsays?\b|\bsaying\b|\bshouts?\b|\bshouting\b|\btalks?\b|\btalking\b|\bwhispers?\b|\bwhispering\b",
    re.I,
)
_목록발성부정 = re.compile(
    r"(?:대사|말|노래|보컬|목소리|립싱크)(?:\s*(?:[·,/]|및|와|과|이나|나)\s*(?:대사|말|노래|보컬|목소리|립싱크))*"
    r"\s*(?::\s*)?(?:이|가|은|는|을|를)?\s*(?:없음|없이|없다|없고|안\s*함|안\s*한|안\s*부르|미포함|아님|아니라|(?:부르지|하지|말하지)\s*않)",
    re.I,
)
_영발성명사 = r"(?:dialogue|speech|vocals?|singing|lip[- ]?sync|voices?|talking|speaking|shouting|whispering)"
_발성부정 = re.compile(
    r"(?:대사|말|노래|보컬|목소리|립싱크)(?:이|가|은|는|을|를)?\s*(?:없음|없이|없다|없고|안\s*함|안\s*한|안\s*부르|미포함|아님|아니라)"
    r"|(?:노래|말|대사|립싱크)(?:를|을|이|가)?\s*(?:부르지|하지|말하지)\s*않"
    r"|(?:노래|음악|보컬|대사|말|목소리)(?:를|을|가|이|에)?\s*(?:듣|들으며|들으면서|듣고|들린|들려|들리|감상|흐르|흘러)"
    r"|배경\s*(?:노래|음악|보컬|대사)"
    r"|\blisten(?:s|ing)?\s+to\b[^.,;\n]{0,24}\b(?:dialogue|speech|vocals?|singing|voice|lines?)\b"
    rf"|\b(?:no|without)\s+(?:any\s+)?(?:human\s+)?{_영발성명사}(?:\s*(?:[,/]|or|and|nor)\s*(?:no\s+)?(?:any\s+)?(?:human\s+)?{_영발성명사})*\b"
    r"|\b(?:not|never)\s+(?:singing|speaking|talking|shouting|whispering|lip[- ]?syncing|saying)(?:\s*(?:,|or|and|nor)\s*(?:singing|speaking|talking|shouting|whispering|lip[- ]?syncing|saying))*\b"
    r"|\b(?:does|do|did)\s+not\s+(?:sing|speak|talk|say|shout|whisper|lip[- ]?sync)\b"
    r"|\b(?:doesn't|don't|didn't)\s+(?:sing|speak|talk|say|shout|whisper|lip[- ]?sync)\b"
    r"|\b(?:says?|speaks?|talks?|sings?)\s+nothing\b"
    r"|\b(?:sign|label|poster|banner|board|book|screen|text|card|badge|tag|neon)\s+(?:that\s+)?(?:reads?|says?|saying|reading|showing)\b",
    re.I,
)
_밖소리말 = re.compile(r"내레이션|나레이션|보이스 ?오버|voice[- ]?over|화면 밖 (?:목소리|말|대사)|off[- ]?screen|속말|독백|마음속|inner voice|internal monologue", re.I)
_밖소리배경절 = re.compile(
    r"(?:성우\s*)?(?:내레이션|나레이션|보이스 ?오버|voice[- ]?over|화면 밖 (?:목소리|말|대사)|off[- ]?screen(?:\s+narrat(?:or|ion))?)"
    r"\s*(?:이|가|은|는|을|를|으로|로)?\s*(?:없음|없이|없고|없다|이어지는\s*동안|흐르는\s*동안|깔리는\s*동안|나오는\s*동안|진행되는\s*동안|깔리고|깔리며|이어지고|흐르고|중에도?)",
    re.I,
)
_혼합발성명사 = re.compile(r"보컬|노래|목소리|발성|대사(?!관|령|부|성|당|원|적)|\b(?:vocals?|singing|dialogue|speech|voice)\b", re.I)
_절나눔 = re.compile(r"[.,;/\n·+]|(?<![가-힣])(?:끝나면|끝난\s*뒤|끝나고|뒤에|후에|뒤|후|다음|그리고|및)(?![가-힣])|(?<=[가-힣])(?:과|와)\s+")


def _사람있나(d):
    return any(isinstance(d.get(k), list) and any(isinstance(x, str) and x.strip() for x in d.get(k)) for k in ("인물", "그림인물", "끝그림인물"))


def _발성절있나(글, 명사허용=False):
    s = str(글 or "")
    if not s.strip():
        return False
    s = _목록발성부정.sub(" ", s)
    s = _밖소리배경절.sub(" ", s)
    for 절 in _절나눔.split(s):
        절 = 절.strip()
        if not 절 or _밖소리말.search(절):
            continue
        깨끗 = _발성부정.sub(" ", 절)
        if _발성말.search(깨끗) or (명사허용 and _혼합발성명사.search(깨끗)):
            return True
    return False


def _발성문장있나(글들):
    return any(_발성절있나(g) for g in 글들)


def _원고발성컷(seq):
    소리 = seq.get("소리") if isinstance(seq.get("소리"), dict) else {}
    목소리글 = str(소리.get("목소리") or "")
    밖확인 = _밖소리배경절.sub(" ", 목소리글)
    전부밖 = bool(_밖소리말.search(밖확인)) and not _발성절있나(목소리글, 명사허용=True)
    if 전부밖:
        return set()
    out = set()
    for 줄 in 소리.get("원고") or []:
        if isinstance(줄, list) and len(줄) >= 2 and isinstance(줄[0], str):
            글 = str(줄[2]) if len(줄) > 2 else str(줄[1])
            컷 = 줄[0]
        elif isinstance(줄, dict) and isinstance(줄.get("컷"), str):
            글 = str(줄.get("글") or "")
            컷 = 줄["컷"]
        else:
            continue
        if _밖소리말.search(_밖소리배경절.sub(" ", 글)) and not _발성절있나(글, 명사허용=True):
            continue
        out.add(컷.strip())
    return out


def _판견본셋(컷표경로):
    if not 컷표경로:
        return {}
    p = os.path.join(os.path.dirname(os.path.abspath(str(컷표경로))), "영상지시문", "_판.json")
    if not os.path.isfile(p):
        return {}
    try:
        j = json.load(open(p, encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        raise ValueError(f"_판.json을 읽거나 해석하지 못했다(점검표 67 · GB8): {e}") from e
    if not isinstance(j, dict):
        raise ValueError("_판.json은 JSON 객체여야 한다(점검표 67 · GB8)")
    지시문폴더 = os.path.dirname(p)
    존재글 = {os.path.splitext(fn)[0] for fn in os.listdir(지시문폴더) if fn.endswith(".txt")} if os.path.isdir(지시문폴더) else set()
    out = {}
    for pid, v in j.items():
        if not isinstance(v, dict):
            raise ValueError(f"_판.json 판 항목({pid})은 JSON 객체여야 한다(점검표 67 · GB9)")
        견본 = v.get("목소리견본")
        있음 = (isinstance(견본, str) and bool(견본.strip())) or (isinstance(견본, list) and any(isinstance(x, str) and x.strip() for x in 견본))
        명시해제 = ("목소리견본" in v and not 있음)
        컷목록 = v.get("컷")
        컷들 = [컷목록.strip()] if isinstance(컷목록, str) and 컷목록.strip() else ([str(x).strip() for x in 컷목록 if isinstance(x, str) and x.strip()] if isinstance(컷목록, list) else [])
        if 있음 or 명시해제 or 컷들:
            out[str(pid).strip()] = (컷들, 존재글, 있음, 명시해제)
    return out


def _안전시각(d):
    try:
        t_raw, dur_raw = d.get("t"), d.get("dur")
        if isinstance(t_raw, bool) or isinstance(dur_raw, bool):
            return 0.0, 0.0
        t, dur = float(t_raw), float(dur_raw)
        if math.isfinite(t) and math.isfinite(dur) and t >= 0 and 0 < dur < 3600:
            return t, dur
    except (TypeError, ValueError):
        pass
    return 0.0, 0.0


def 컷표불러오기(경로):
    """UTF-8 BOM 포함 컷표 JSON 안전 로드(GA24)."""
    with open(경로, encoding="utf-8-sig") as f:
        return json.load(f)


def 컷표립싱크컷(seq, 컷표경로=None, 빠진=None):
    """컷표 → 입이 소리와 맞아야 하는 컷 [{"cut", "t", "dur", "in", "판", "명시판", "견본", "직접"}] — 컷연속성검사 T37과 같은 기준(B3 · B5 · B8 · CB3 · CB5 · CB6 · CB9 · GB5 · GB16 · GB20 · GB26)."""
    if not isinstance(seq, dict) or not isinstance(seq.get("detail"), list):
        raise ValueError("컷표는 detail 목록을 가진 JSON 객체여야 한다(점검표 67 · GB5)")
    out = []
    원고컷 = _원고발성컷(seq)
    판견본 = _판견본셋(컷표경로)
    키들 = {k for k, (_, _, 있음, _) in 판견본.items() if 있음}
    해제키들 = {k for k, (_, _, _, 해제) in 판견본.items() if 해제}
    for d in seq["detail"]:
        if not isinstance(d, dict):
            continue
        cut_s = str(d.get("cut") or "").strip()
        if d.get("화면밖소리") is True:
            if d.get("직접발성") is True or d.get("발성컷") is True:
                if isinstance(빠진, list):
                    tt, dd = _안전시각(d)
                    c_lbl = cut_s or "?"
                    빠진.append({"cut": c_lbl, "t": tt, "dur": dd, "코드": "표모순",
                               "사유": f"[{c_lbl}] 컷표에 「화면밖소리」: true와 「직접발성」/「발성컷」: true가 함께 적혀 모순이다(점검표 67 · GB12)"})
            continue
        명시판 = str(d.get("판") or "").strip()
        별칭판 = None
        if not 명시판 and cut_s:
            for pid, (컷들, 존재글, 있음, _) in 판견본.items():
                if cut_s in 컷들 and cut_s not in 존재글:
                    if 별칭판 is None or 있음:
                        별칭판 = pid
                        if 있음:
                            break
        판이름 = 명시판 or 별칭판 or cut_s
        판기준 = re.sub(r"__\d+$", "", 명시판) if 명시판 else (별칭판 or cut_s)
        견본 = d.get("목소리견본")
        판해제 = bool(판기준) and (판이름 in 해제키들 or 판기준 in 해제키들)
        판일치 = bool(판기준) and (
            판이름 in 키들 or 판기준 in 키들 or any(k.endswith(f"-{판기준}") for k in 키들)
            or (bool(별칭판) and 별칭판 in 키들)
        )
        견본있음 = False if 판해제 else ((isinstance(견본, str) and bool(견본.strip())) or (isinstance(견본, list) and any(isinstance(x, str) and x.strip() for x in 견본)) or 판일치)
        직접 = d.get("직접발성") is True or d.get("발성컷") is True
        if d.get("발성컷") is False and not (d.get("직접발성") is True or 견본있음):
            continue
        if not (견본있음 or 직접):
            if not _사람있나(d):
                continue
            연 = d.get("연기") if isinstance(d.get("연기"), list) else []
            글들 = [d.get("line"), d.get("소리")] + [x.get("무엇") for x in 연 if isinstance(x, dict)]
            소리글 = str(d.get("소리") or "")
            원고일치 = bool(cut_s and cut_s in 원고컷 and not (_밖소리말.search(_밖소리배경절.sub(" ", 소리글)) and not _발성절있나(소리글)))
            if not (_발성문장있나(글들) or 원고일치):
                continue
        try:
            t_raw, dur_raw = d.get("t"), d.get("dur")
            if isinstance(t_raw, bool) or isinstance(dur_raw, bool):
                raise ValueError("bool")
            t, dur = float(t_raw), float(dur_raw)
        except (TypeError, ValueError):
            if isinstance(빠진, list):
                c_lbl = cut_s or "?"
                빠진.append({"cut": c_lbl, "t": 0.0, "dur": 0.0, "코드": "시각오류",
                           "사유": f"[{c_lbl}] 립싱크 컷에 유효한 t · dur 시각이 빠져 입모양 · 포락선 검사를 할 수 없다(점검표 67 · CB5)"})
            continue
        if not (math.isfinite(t) and math.isfinite(dur) and 0 < dur < 3600 and t >= 0):
            if isinstance(빠진, list):
                c_lbl = cut_s or "?"
                빠진.append({"cut": c_lbl, "t": 0.0, "dur": 0.0, "코드": "시각오류",
                           "사유": f"[{c_lbl}] 립싱크 컷에 유효한 t · dur 시각이 빠져 입모양 · 포락선 검사를 할 수 없다(점검표 67 · CB5)"})
            continue
        a = d.get("in")
        if a is None:
            in_val = 0.0
        else:
            try:
                if isinstance(a, bool):
                    raise ValueError("bool")
                in_val = float(a)
                if not (math.isfinite(in_val) and in_val >= 0):
                    raise ValueError("range")
            except (TypeError, ValueError):
                if isinstance(빠진, list):
                    c_lbl = cut_s or "?"
                    빠진.append({"cut": c_lbl, "t": t, "dur": dur, "코드": "시각오류",
                               "사유": f"[{c_lbl}] 립싱크 컷의 「in」 값이 유효한 0 이상 숫자가 아니다(점검표 67 · GB26)"})
                continue
        out.append({"cut": cut_s, "t": t, "dur": dur, "in": in_val, "판": 판이름, "명시판": bool(명시판 or 별칭판), "견본": 견본있음, "직접": 직접})
    return out


def _구간겹침(a1, b1, a2, b2):
    """두 시간 구간이 짧은 쪽의 40%(최대 0.15초) 이상 겹치는지 단일 기준으로 판정한다(Fable 설계검토 P2)."""
    짧음 = min(max(0.0, b1 - a1), max(0.0, b2 - a2))
    if 짧음 <= 0:
        return False
    겹침 = min(b1, b2) - max(a1, a2)
    return 겹침 > 0 and 겹침 >= min(0.15, 짧음 * 0.4)


def 노래컷구간(컷들):
    """립싱크 컷 → [(시작초, 끝초)] 구간 목록."""
    return [(round(c["t"], 3), round(c["t"] + c["dur"], 3)) for c in 컷들]


def 노래컷초(컷들):
    """하위 호환 도우미 — 컷 머리와 0.5초마다 점 시각을 돌려준다(조각 판정은 노래컷인가의 구간 겹침을 우선 쓴다)."""
    out = []
    for c in 컷들:
        s = c["t"] + .12
        end = c["t"] + c["dur"]
        if end - c["t"] <= .22:
            out.append(round((c["t"] + end) / 2, 3))
            continue
        while s < end - .1:
            out.append(round(s, 3))
            s += .5
    return out


def 노래컷인가(t, 끝, 정한, 구간들=()):
    """조각 [t, 끝]이 --노래컷 점(정한)을 품거나 --컷표 립싱크 구간(구간들)과 겹치면 True."""
    if any(t - .1 <= s < 끝 - .1 for s in (정한 or ())):
        return True
    return any(_구간겹침(t, 끝, a, b) for a, b in (구간들 or ()))


def 포락선(x, sr, hz=ENV_HZ):
    """50Hz RMS 포락선(소리 크기 줄)."""
    import numpy as np
    x = np.asarray(x, np.float64)
    n = int(len(x) * hz // sr)
    if n <= 0:
        return np.zeros(0)
    e = (np.arange(n + 1) * sr // hz).astype(int)
    p = np.r_[0., np.cumsum(x[:e[-1]] ** 2)]
    return np.sqrt(np.maximum(np.diff(p[e]) / np.maximum(np.diff(e), 1), 0))


def 판오디오밀림(판, 곡, sr, hz=ENV_HZ, 최대=ENV_LAG, 스템기준=True):
    """판 소리(그 컷이 쓰는 구간)와 곡(같은 구간 앞뒤로 최대 초씩 넓힌 것)의 포락선 교차상관 → {"rms", "상관0", "최고", "밀림"}.
    곡은 [컷 시작 − 최대, 컷 끝 + 최대]를 넘긴다(앞뒤가 모자라면 0으로 채워 넘긴다). 밀림 +는 판 소리가 곡보다 이르다(판소리차와 같은 뜻)."""
    import numpy as np
    판 = np.asarray(판, np.float64)
    rms = float(np.sqrt(np.mean(판 ** 2))) if len(판) else 0.0
    a, s = 포락선(판, sr, hz), 포락선(곡, sr, hz)
    L = int(round(최대 * hz))
    out = {"rms": round(rms, 4), "무음": rms < ENV_RMS_OFF, "상관0": float("nan"), "최고": float("nan"), "밀림": 0.0, "부분무음": False}
    if len(a) < hz // 2 or len(s) < len(a) + 2 * L or rms < ENV_RMS_OFF:
        return out

    def 상관(l):
        b = s[L + l:L + l + len(a)]
        if len(b) < len(a) or a.std() < 1e-9 or b.std() < 1e-9 or float(np.sqrt(np.mean(b ** 2))) < ENV_RMS_OFF:
            return float("nan")
        return float(np.corrcoef(a, b)[0, 1])
    c = np.array([상관(l) for l in range(-L, L + 1)])
    if np.isfinite(c).any():
        i = int(np.nanargmax(c))
        out.update({"상관0": round(float(c[L]), 3), "최고": round(float(c[i]), 3), "밀림": round((i - L) / hz, 3)})

    # 기준에는 발성 에너지가 살아 있는데 판 오디오가 연속 0.6초 이상(및 기준 활성 창의 ≥40%) 무음으로 끊기면 꼬리·중간 무음 패딩으로 판정(GB1 · GB2 · CB1 · Fable P1 #2)
    # 단, 90% 이상 무음 판에서 percentile(90)==0으로 문턱이 0이 되는 우회를 막고(GB1), 전체 믹스 기준에서 정위치 상관이 ≥0.75로 높게 맞으면(대사 뒤 BGM만 지속) 오탐을 막는다(GB2 · CB1)
    s0 = s[L:L + len(a)]
    기준활성 = s0 >= ENV_RMS_OFF
    기준수 = int(기준활성.sum())
    if 기준수 >= max(int(0.6 * hz), int(0.30 * len(a))):
        판문턱 = max(ENV_RMS_OFF * 0.25, min(ENV_RMS_OFF, float(np.percentile(a, 90)) * 0.12))
        끊김 = 기준활성 & (a < 판문턱)
        판무음수 = int(끊김.sum())
        연속, 최대연속 = 0, 0
        for flag in 끊김:
            if flag:
                연속 += 1
                if 연속 > 최대연속:
                    최대연속 = 연속
            else:
                연속 = 0
        믹스정합면제 = (not 스템기준) and math.isfinite(out["상관0"]) and out["상관0"] >= 0.75 and abs(out["밀림"]) <= ENV_SHIFT
        if not 믹스정합면제 and 최대연속 >= int(0.6 * hz) and 판무음수 >= max(int(0.6 * hz), int(0.40 * 기준수)):
            out["부분무음"] = True
    return out


def _판소리분류(v):
    """판오디오밀림 값 → (등급, 종류, 까닭) 또는 None. 종류: 무음 · 꼬리무음 · 밀림 · 무상관 · 확인(Fable 설계검토 P1 #1/#2/#4)."""
    if v.get("무음") or v["rms"] < ENV_RMS_OFF:
        return ("걸림", "무음", "판에 딸린 소리가 없다 — 무음으로 구운 판에 소리를 덮은 것으로 보인다(무음 생성 후 더빙 · 점검표 67)")
    if v.get("부분무음"):
        return ("걸림", "꼬리무음", "판에 딸린 소리 포락선이 구간 중간·꼬리에서 무음으로 끊긴다 — 발성이 끝까지 이어지지 않았다(점검표 67)")
    if not math.isfinite(v["최고"]):
        return ("확인", "확인", "판에 딸린 소리 포락선을 기준 구간과 비교하지 못했다(기준 구간 무음 · 신호 부족 — 눈·귀로 확인 · 점검표 67)")
    if not math.isfinite(v["상관0"]):
        if abs(v["밀림"]) > ENV_SHIFT and v["최고"] >= ENV_BEST:
            return ("걸림", "밀림", f"판에 딸린 소리가 기준 정위치 무음 구간과 어긋나 {abs(v['밀림']):.2f}초 {'이른' if v['밀림'] > 0 else '늦은'} 구간과 맞는다(최고 상관 {v['최고']:.2f} · 점검표 67)")
        return ("확인", "확인", "판에 딸린 소리 포락선의 정위치(0초) 기준 구간이 무음이라 눈·귀로 확인이 필요하다(점검표 67)")
    if abs(v["밀림"]) > ENV_SHIFT and v["최고"] >= ENV_BEST and (v["상관0"] < ENV_C0 or (v["최고"] - v["상관0"]) >= ENV_GAP):
        return ("걸림", "밀림", f"판에 딸린 소리 포락선이 원곡과 {abs(v['밀림']):.2f}초 어긋난다({'이르다' if v['밀림'] > 0 else '늦다'} · 0초 상관 {v['상관0']:.2f} / 최고 {v['최고']:.2f} · 점검표 67)")
    if v["최고"] < ENV_BEST:
        return ("걸림", "무상관", f"판에 딸린 소리 포락선이 원곡과 어긋난다(가장 맞는 자리도 상관 {v['최고']:.2f} — 엔진이 다른 리듬 · 노래를 지어냈다 · 점검표 67)")
    return None


def 판소리판정(v):
    """판오디오밀림 값 → (등급, 까닭) 또는 None."""
    r = _판소리분류(v)
    return (r[0], r[2]) if r else None


def 판소리적용(줄, 결과들):
    """결과들 [(컷 dict, (등급, 까닭) | 까닭 | None)] → 줄(컷 판정 목록)에 반영. _구간겹침 단일 기준을 쓰고, 기존 걸림 컷 이름을 약한 확인으로 덮지 않으며 판어긋남 코드를 직접 기록한다(CB6 · GB9 · Fable P1 #4)."""
    for c, 항목 in 결과들:
        if not 항목:
            continue
        등급, 까닭 = 항목 if isinstance(항목, tuple) else ("걸림", 항목)
        라벨까닭 = f"[{c['cut']}] {까닭}" if c.get("cut") else 까닭
        a, b = c["t"], c["t"] + c["dur"]
        맞은 = [r for r in 줄 if _구간겹침(r["시각"], r["시각"] + r["길이"], a, b)]
        if not 맞은:
            줄.append({"시각": round(a, 2), "길이": round(c["dur"], 2), "판정": 등급, "까닭": [라벨까닭], "컷": c["cut"], "직접코드": ["판어긋남"]})
            continue
        for r in 맞은:
            이전걸림 = r.get("판정") == "걸림"
            if 등급 == "걸림" or not 이전걸림:
                r["판정"] = 등급
            if not r.get("컷") or (등급 == "걸림" and not 이전걸림):
                r["컷"] = c["cut"]
            r["까닭"] = [x for x in (r.get("까닭") or []) if x != "얼굴이 없거나 작다"] + [라벨까닭]
            기존코드 = list(r.get("직접코드") or [])
            if "판어긋남" not in 기존코드:
                기존코드.append("판어긋남")
            r["직접코드"] = 기존코드
    return 줄


def _곡조각(song, t, dur, sr):
    """고정 크기 [t - ENV_LAG, t + dur + ENV_LAG] 배열에 겹치는 구간만 복사 — 컷 시각이 곡 끝보다 한참 뒤여도 O(dur) 메모리만 쓴다(GB30)."""
    import numpy as np
    a0 = int(round((t - ENV_LAG) * sr))
    a1 = int(round((t + dur + ENV_LAG) * sr))
    n = max(0, a1 - a0)
    out = np.zeros(n, np.float32)
    s0 = max(0, a0)
    s1 = min(len(song), a1)
    if s1 > s0:
        out[s0 - a0:s1 - a0] = song[s0:s1]
    return out


def _최선포락선판정(판, 기준들, t, dur, sr):
    """판 자체 무음은 기준 오디오가 비어도 먼저 걸림(GB7). 복수 기준(첫째=분리 보컬 스템, 둘째=전체 곡) 평가 시:
    보컬 스템에서 밀림·꼬리무음이 잡히면 반복 반주 원곡으로 면제하지 않고 즉시 걸림(거부권 · Fable P1 #1), 보컬 스템이 통과하면 즉시 통과(B4 · GB6),
    보컬 스템이 확인일 때 전체 곡에서 명확한 걸림(무상관 포함)이 나오면 걸림을 우선한다(B2)."""
    import numpy as np
    arr = np.asarray(판, np.float64)
    rms = float(np.sqrt(np.mean(arr ** 2))) if len(arr) else 0.0
    if rms < ENV_RMS_OFF:
        return ("걸림", "판에 딸린 소리가 없다 — 무음으로 구운 판에 소리를 덮은 것으로 보인다(무음 생성 후 더빙 · 점검표 67)")
    정규기준 = [(ref[0], ref[1]) if isinstance(ref, tuple) else (True, ref) for ref in 기준들]
    유효기준 = [(is_stem, ref) for is_stem, ref in 정규기준 if len(ref)]
    if not 유효기준:
        return ("확인", "판에 딸린 소리 포락선을 비교할 기준 오디오가 없다(점검표 67)")
    측정들 = [판오디오밀림(arr, _곡조각(ref, t, dur, sr), sr, 스템기준=is_stem) for is_stem, ref in 유효기준]
    분류들 = [(m, _판소리분류(m)) for m in 측정들]
    첫분류 = 분류들[0][1]
    if 첫분류 is None:
        return None
    if 첫분류[1] in ("밀림", "꼬리무음", "무음"):
        return (첫분류[0], 첫분류[2])
    for _, res in 분류들[1:]:
        if res is None:
            return None
        if res[1] in ("밀림", "꼬리무음", "무음"):
            return (res[0], res[2])
        if 첫분류[0] == "확인" and res[0] == "걸림":
            return (res[0], res[2])
    유효 = [(m, res) for m, res in 분류들 if math.isfinite(m["최고"])]
    최선 = max(유효, key=lambda x: x[0]["최고"])[1] if 유효 else 분류들[0][1]
    return (최선[0], 최선[2])


def _안전이름인가(이름):
    return bool(이름) and "/" not in 이름 and "\\" not in 이름 and ":" not in 이름 and ".." not in 이름 and os.path.basename(이름) == 이름


def _이름일치(fn, 이름):
    return _안전이름인가(이름) and (fn.lower() == (이름 + ".mp4").lower() or bool(re.search(rf"(?:^|[-_]){re.escape(이름)}\.mp4$", fn, re.I)))


def _받음파일찾기(받음, c):
    """--받음 폴더에서 컷의 판 mp4 찾기. 컷표 명시 판(C2__2)은 순수 파일명만 허용(경로 탈출 차단 · Fable P1 #3)하고 옛 <cut>.mp4로 폴백하지 않는다(GA1 · B9)."""
    if not 받음 or not os.path.isdir(받음):
        return None
    대상 = c["판"] if c.get("명시판") else c["cut"]
    if not _안전이름인가(대상):
        return None
    직접 = os.path.join(받음, 대상 + ".mp4")
    if os.path.exists(직접):
        return 직접
    후보 = [os.path.join(받음, fn) for fn in sorted(os.listdir(받음))
            if fn.lower().endswith(".mp4") and _이름일치(fn, 대상)]
    return 후보[0] if len(후보) == 1 else None


def _기준소리읽기(곡, 목소리곡, sr):
    """명시된 --곡 또는 --목소리 파일이 없거나 디코딩 결과가 비어 있으면 조용히 건너뛰지 않고 즉시 중단한다(Fable P1 #5 · GB10)."""
    기준들 = []
    for 이름, 경로, 스템 in (("--목소리", 목소리곡, True), ("--곡", 곡, False)):
        if not 경로:
            continue
        if not os.path.exists(경로):
            raise FileNotFoundError(f"{이름} 기준 오디오 파일을 찾지 못했다: {os.path.basename(str(경로))}")
        arr = 소리(경로, sr, 영상시각=True)
        if len(arr) == 0:
            raise ValueError(f"{이름} 기준 오디오에서 소리 표본을 읽지 못했다: {os.path.basename(str(경로))} (점검표 67 · GB10)")
        기준들.append((스템, arr))
    return 기준들


def _판오디오검사(full, in_s, dur_s, 기준들, t, sr):
    if not (math.isfinite(in_s) and math.isfinite(dur_s) and in_s >= 0 and dur_s > 0):
        return ("걸림", f"판에 딸린 소리 시작초({in_s}) 또는 구간 길이({dur_s})가 유효하지 않다(0 이상 시작초 · 양수 길이 필요 · 점검표 67 · GB3)")
    시작 = int(round(in_s * sr))
    필요 = int(round(dur_s * sr))
    판 = full[시작:시작 + 필요]
    부족초 = (필요 - len(판)) / sr
    if len(판) == 0 or 부족초 > 0.25:
        실제초 = len(판) / sr
        return ("걸림", f"판에 딸린 소리 오디오가 쓰는 구간({dur_s:.2f}초)보다 짧아 {실제초:.2f}초에서 끊긴다 — 뒷구간 발성을 확인할 수 없다(점검표 67 · GB3)")
    return _최선포락선판정(판, 기준들, t, dur_s, sr)


def 받음판소리(컷들, 받음, 곡, sr=8000, 목소리곡=None):
    """--받음 폴더의 판 소리를 곡(및 분리 목소리 스템)과 맞대 [(컷, (등급, 까닭) | None)]. 누락·경로이탈 파일은 basename만 남긴 걸림으로 보고한다(GA1 · CA2 · A5 · GB3 · GB4 · Fable P1 #3)."""
    기준들 = _기준소리읽기(곡, 목소리곡, sr)
    폴더명 = os.path.basename(os.path.normpath(str(받음))) if 받음 else ""
    out = []
    for c in 컷들:
        대상 = c["판"] if c.get("명시판") else c["cut"]
        if not _안전이름인가(대상):
            out.append((c, ("걸림", f"판에 딸린 소리 파일 이름이 폴더 밖 경로를 가리킨다 — {os.path.basename(str(대상))} (순수 판 이름만 허용 · 점검표 67)")))
            continue
        f = _받음파일찾기(받음, c)
        if not f:
            기대 = 대상 + ".mp4"
            out.append((c, ("걸림", f"판에 딸린 소리 파일을 찾지 못했다 — {기대} ({폴더명} 폴더 확인 · 점검표 67)")))
            continue
        full = 소리(f, sr, 영상시각=True)
        out.append((c, _판오디오검사(full, c["in"], c["dur"], 기준들, c["t"], sr)))
    return out


def 판표판소리(컷들, 표, 곡, sr=8000, 목소리곡=None):
    """--판표 줄([영상 안 초, 길이, 판 파일, 판 안 시작초])을 모든 립싱크 컷 기준으로 대조한다. 누락 컷 · 부분 미덮임(>0.25초) · 음수 시작초 · 명시 판 불일치 · 파일 누락 · 오디오 조기 종료를 모두 걸림으로 보고한다(B4 · B7 · GB1 · GB2 · GB3)."""
    기준들 = _기준소리읽기(곡, 목소리곡, sr)
    out = []
    for c in 컷들:
        ca, cb = c["t"], c["t"] + c["dur"]
        맞은줄 = [(float(t), float(L), f, float(x)) for t, L, f, x in (표 or []) if _구간겹침(float(t), float(t) + float(L), ca, cb)]
        if not 맞은줄:
            out.append((c, ("걸림", f"판에 딸린 소리 판표에 립싱크 컷 {c['cut']}({ca:.2f}~{cb:.2f}초) 구간이 빠져 있다 — 모든 발성 컷의 원본 판을 판표에 넣는다(점검표 67 · B7 · GB1)")))
            continue
        덮임 = []
        for s0, e0 in sorted((max(t, ca), min(t + L, cb)) for t, L, _, _ in 맞은줄 if min(t + L, cb) > max(t, ca)):
            if 덮임 and s0 <= 덮임[-1][1] + 1e-6:
                덮임[-1] = (덮임[-1][0], max(덮임[-1][1], e0))
            else:
                덮임.append((s0, e0))
        빈초 = (cb - ca) - sum(e0 - s0 for s0, e0 in 덮임)
        if 빈초 > 0.25:
            out.append((c, ("걸림", f"판에 딸린 소리 판표가 립싱크 컷 {c['cut']}({ca:.2f}~{cb:.2f}초) 중 {빈초:.2f}초를 덮지 못한다 — 빠진 발성 구간의 원본 판을 판표에 넣는다(점검표 67 · B4 · GB2)")))
        for t, L, f, x in 맞은줄:
            겹시작 = max(t, ca)
            겹끝 = min(t + L, cb)
            겹길이 = 겹끝 - 겹시작
            sub = {**c, "t": 겹시작, "dur": 겹길이, "in": x + (겹시작 - t)}
            파일명 = os.path.basename(str(f))
            if not (math.isfinite(x) and math.isfinite(L) and x >= 0 and L > 0):
                out.append((sub, ("걸림", f"판에 딸린 소리 판표의 시작초({x}) 또는 길이({L})가 유효하지 않다 — {파일명} (0 이상 시작초 · 양수 길이 필요 · 점검표 67 · GB3)")))
                continue
            if c.get("명시판") and not _이름일치(파일명, c["판"]):
                out.append((sub, ("걸림", f"판에 딸린 소리 컷표 명시 판은 {os.path.basename(str(c['판']))}.mp4인데 판표에는 다른 판({파일명})이 들어 있다(점검표 67 · GB2)")))
                continue
            if not os.path.exists(f):
                out.append((sub, ("걸림", f"판에 딸린 소리 파일을 찾지 못했다 — {파일명} (점검표 67)")))
                continue
            full = 소리(f, sr, 영상시각=True)
            out.append((sub, _판오디오검사(full, sub["in"], sub["dur"], 기준들, sub["t"], sr)))
    return out


def 띠(video, tr, db, a, b, out):
    import cv2
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a / FPS:.3f}", "-t", f"{(b - a) / FPS:.3f}", "-i", video, "-an", "-vf",
                          f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    T = []
    for i in range(0, len(fr), 3):
        k = a + i
        if k >= len(tr) or np.isnan(tr[k, 0]):
            continue
        x, y, w, h = tr[k, 6:10]
        cx, cy, s = x + w / 2, y + h * .75, max(w * .9, 40)
        c = fr[i][int(max(0, cy - s * .4)):int(cy + s * .4), int(max(0, cx - s / 2)):int(cx + s / 2)]
        if not c.size:
            continue
        c = cv2.copyMakeBorder(cv2.resize(c, (200, 160)), 0, 44, 0, 4, cv2.BORDER_CONSTANT)
        cv2.putText(c, "%.1f" % (k / FPS), (4, 180), 0, .5, (255, 255, 255), 1)
        v = min(1, max(0, (db[k] + 36) / 36)) if k < len(db) else 0
        cv2.rectangle(c, (56, 168), (56 + int(140 * v), 182), (0, 220, 255), -1)
        cv2.rectangle(c, (56, 186), (56 + int(140 * min(1, tr[k, 0] / .15)), 200), (80, 255, 80), -1)
        T.append(c)
    if T:
        while len(T) % 10:
            T.append(np.zeros_like(T[0]))
        cv2.imencode(".jpg", np.vstack([np.hstack(T[i:i + 10]) for i in range(0, len(T), 10)]))[1].tofile(out)


def 영상자리(영상, 밖):
    """결과 JSON의 「영상」 칸 — 결과 폴더 기준 상대 경로. 결과 폴더 밖(.. 로 시작) · 다른 드라이브(ValueError) · 절대경로면
    파일 이름만 적는다(../../Users/<이름>/… 꼴이 공개 저장소 · 검수 글에 새지 않게, 12-07 교차 검수 GA3 · GC6 · CC7)."""
    이름 = os.path.basename(str(영상).replace("\\", "/").rstrip("/")) or "video"
    try:
        r = os.path.relpath(os.path.abspath(영상), os.path.abspath(밖)).replace(os.sep, "/")
    except ValueError:  # 윈도 다른 드라이브
        return 이름
    if not r or r == ".." or r.startswith("../") or os.path.isabs(r) or (len(r) > 1 and r[1] == ":"):
        return 이름
    return r


def 파일sha256(f):
    """입력 영상 파일의 SHA-256(소문자 64자) — 실사학습환류.js가 최종확인 확정 해시와 맞춰 본다(12-07 v2 확인 검수 GD10)."""
    import hashlib
    h = hashlib.sha256()
    with open(f, "rb") as fp:
        for b in iter(lambda: fp.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def 캐시표(f):
    """캐시 파일 옆 meta(<캐시>.meta.json) 경로 — 입.npz · 소리_목소리.wav가 어떤 입력에서 나왔는지 적는다(12-07 검수 GF1)."""
    return f + ".meta.json"


def 캐시맞음(f, 열쇠, 값):
    """캐시 f가 있고 옆 meta의 열쇠(영상sha256 · 입력sha256)가 지금 입력 해시와 같을 때만 True. meta가 없거나 깨졌거나 다르면 False → 다시 만든다."""
    if not 값 or not os.path.exists(f):
        return False
    try:
        with open(캐시표(f), encoding="utf-8") as fp:
            m = json.load(fp)
    except (OSError, ValueError):
        return False
    return isinstance(m, dict) and m.get(열쇠) == 값


def 캐시적기(f, 열쇠, 값):
    """캐시 f를 다 만든 뒤에 meta를 적는다(만드는 도중 끊기면 meta가 없어 다음에 다시 만든다)."""
    with open(캐시표(f), "w", encoding="utf-8") as fp:
        json.dump({열쇠: 값}, fp, ensure_ascii=False)


def 캐시지우기(f):
    """다시 만들기 전에 옛 meta를 지운다 — 새 캐시가 반쯤 써진 채 옛 meta와 짝지어지지 않게."""
    try:
        os.remove(캐시표(f))
    except FileNotFoundError:
        pass


def 해시확인(f, 처음):
    """검사 끝에 입력 영상을 다시 해시해 시작할 때 고정한 값과 같은지 본다. 검사 도중 파일이 바뀌었으면 잰 영상과
    결과 JSON의 영상sha256이 다른 파일일 수 있어 결과를 쓰지 않고 멈춘다(12-07 검수 GF2)."""
    지금 = 파일sha256(f)
    if 지금 != 처음:
        raise ValueError(f"검사 도중 입력 영상이 바뀌었다(시작 {처음[:12]}… · 끝 {지금[:12]}…) — 다시 돌린다")
    return 처음


# 까닭 글 → 구조화 원인 코드(12-07 v2 확인 검수 GD11) — 실사학습환류.js가 글을 다시 어림하지 않고 이 코드를 그대로 센다
원인꼴 = (("입이 목소리보다", "밀림"), ("따로 움직인다", "따로"), ("굳어 있다", "굳음"), ("거의 움직이지 않는다", "멈춤"),
         ("목소리가 없는 동안 입이", "무음입"), ("판에 딸린 소리", "판어긋남"), ("두 입술이", "입술닿음"), ("문턱 언저리", "문턱"))


def 원인코드(r):
    """한 컷의 원인 코드 목록 — 걸림 · 확인 컷만(통과 · 입 안 움직임 · 못 잼은 []), 직접코드 우선 + 까닭 차례 · 중복 없이."""
    if r.get("판정") not in ("걸림", "확인"):
        return []
    out = [str(c) for c in (r.get("직접코드") or []) if c]
    for 글 in r.get("까닭") or []:
        for 꼴, 코드 in 원인꼴:
            if 꼴 in str(글) and 코드 not in out:
                out.append(코드)
    return out


def 결과(영상, 밖, 종류, 줄, sha=None):
    """입모양.json 본문 — 컷마다 원인코드, 맨 위에 영상sha256(12-07 v2 확인 검수 GD10 · GD11).
    sha를 주면(검사 시작에 고정하고 끝에 해시확인으로 다시 맞춘 값, GF2) 그것을 적고, 없으면 지금 파일을 해시한다."""
    컷 = [{**{k: v for k, v in r.items() if k != "직접코드"}, "원인코드": 원인코드(r)} for r in 줄]
    return {"영상": 영상자리(영상, 밖), "영상sha256": sha or 파일sha256(영상), "종류": 종류, "컷": 컷,
            "걸림": sum(r["판정"] == "걸림" for r in 컷), "확인": sum(r["판정"] == "확인" for r in 컷)}


def 검사(o):
    import numpy as np
    밖 = o.밖 or os.path.splitext(o.영상)[0] + "_입모양"
    os.makedirs(밖, exist_ok=True)
    # 검사 시작에 입력 영상 해시를 한 번 재서 고정한다 — 캐시 열쇠 · 결과 JSON의 영상sha256 모두 이 값, 끝에서 다시 맞춘다(12-07 검수 GF1 · GF2)
    영상sha = 파일sha256(o.영상)
    npz = os.path.join(밖, "입.npz")
    if not 캐시맞음(npz, "영상sha256", 영상sha):
        if not os.path.exists(FACE_PY):
            raise SystemExit(f"입 재는 환경이 없다: {FACE_PY} (SYNK_FACE_PY)")
        캐시지우기(npz)
        subprocess.run([FACE_PY, "-X", "utf8", os.path.abspath(__file__), "--재기", o.영상, npz], check=True, stderr=subprocess.DEVNULL)
        캐시적기(npz, "영상sha256", 영상sha)
    목소리 = o.목소리
    tr, 경계 = 입줄(npz), 컷경계(o.영상)
    무트랙 = False
    if not 목소리 and not o.곡:
        streams = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                                  "-of", "csv=p=0", o.영상], capture_output=True, check=True)
        무트랙 = not streams.stdout.strip()
    if not 목소리 and not 무트랙 and o.종류 == "노래":
        wav = os.path.join(밖, "소리.wav")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", o.곡 or o.영상, "-vn", "-af",
                        "aresample=44100:async=1:min_hard_comp=0.001:first_pts=0", "-ac", "2", "-ar", "44100", wav], check=True)
        목소리 = os.path.join(밖, "소리_목소리.wav")
        입력sha = 파일sha256(o.곡) if o.곡 else 영상sha     # 뗀 목소리는 그 소리를 뽑은 입력(곡 또는 영상)에 묶는다(GF1)
        if not 캐시맞음(목소리, "입력sha256", 입력sha):
            캐시지우기(목소리)
            subprocess.run([sys.executable, "-X", "utf8", os.path.join(HERE, "노래검수.py"), "떼기", 밖, wav], check=True)
            캐시적기(목소리, "입력sha256", 입력sha)
    길이 = (len(tr) * SR + FPS - 1) // FPS
    x = np.zeros(길이, np.float32) if 무트랙 else 소리(목소리 or o.영상, 영상시각=True)
    if len(x) and len(x) < 길이 and not o.목소리 and not o.곡:
        x = np.pad(x, (0, 길이 - len(x)))   # 최종 영상에서 오디오 트랙만 먼저 끝난 꼬리
    if len(x) * FPS < SR:
        raise ValueError("목소리 시료를 읽지 못했다")
    quiet = 무음장(x)
    X, db = 특징(x)
    P = np.c_[X, np.ones(len(X))] @ np.load(MODEL)[o.종류]
    if getattr(o, "받음", None) and not getattr(o, "컷표", None):
        raise SystemExit("--받음 옵션은 립싱크 컷 시각을 읽을 --컷표 <컷표.json>과 함께 넘긴다(CB5)")
    모두 = o.노래컷 == "모두"
    본것 = [float(v) for v in (o.본것 or "").split(",") if v.strip()]
    정한 = [] if 모두 else [float(v) for v in (o.노래컷 or "").split(",") if v.strip()]
    빠진립컷 = []
    립컷 = 컷표립싱크컷(컷표불러오기(o.컷표), 컷표경로=o.컷표, 빠진=빠진립컷) if getattr(o, "컷표", None) else []
    구간들 = 노래컷구간(립컷) if 립컷 else ()
    판표 = None
    if o.판표:
        판표 = 컷표불러오기(o.판표)
        if not isinstance(판표, list):
            raise ValueError("--판표 JSON은 배열이어야 한다(점검표 67 · GB9)")
    차 = 판소리차(판표, o.곡 or o.영상) if 판표 else {}
    줄 = []
    for a, b in zip(경계, 경계[1:]):
        t = a / FPS
        seg = tr[a:b]
        ok = ~np.isnan(seg[:, 0]) & (seg[:, 3] >= FACE_MIN)
        r = {"시각": round(t, 2), "길이": round((b - a) / FPS, 2)}
        if ok.sum() < max(12, .4 * (b - a)):
            줄.append({**r, "판정": "못 잼", "까닭": ["얼굴이 없거나 작다"]})
            continue
        g = np.arange(a, b)[ok]
        on = (db[a:b] > -20) if b <= len(db) else np.ones(b - a, bool)
        r["벌림폭"] = round(float(np.percentile(seg[ok, 0], 95) - np.percentile(seg[ok, 0], 5)), 3)
        r["얼굴"], r["옆"] = int(np.nanmedian(seg[:, 5])), bool(abs(np.nanmedian(seg[:, 4])) > .6)
        명시노래컷 = 노래컷인가(t, b / FPS, 정한, 구간들)
        노래컷 = 모두 or 명시노래컷
        무음 = quiet[a:b]
        무음자리 = 무음입(seg, 무음, a)
        if 무음자리:
            r["무음입"] = 무음자리
        if len(무음) == b - a and 무음.all():
            if 명시노래컷:
                r["판정"] = "걸림"
                r["까닭"] = ["직접 발성 · 립싱크 컷 구간인데 최종본 오디오가 완전히 무음이다(점검표 67 · GB1)"]
            else:
                r["판정"] = "입 안 움직임" if r["벌림폭"] < MOVE_MIN else "통과"
                if 무음자리:
                    r["판정"] = "확인"
                r["까닭"] = ["목소리가 없는 동안 입이 반복해서 움직인다"] if 무음자리 else ["목소리가 없는 구간"]
            if 무음자리 or r["판정"] == "걸림":
                r["띠"] = f"띠_{t:06.2f}.jpg"
                띠(o.영상, tr, db, a, b, os.path.join(밖, r["띠"]))
            줄.append(r)
            continue
        if r["벌림폭"] < MOVE_MIN and not 무음자리:
            발성비 = float(on.mean()) if len(on) else 0.0
            if 명시노래컷 and 구간들:
                겹비들 = []
                for la, lb in 구간들:
                    if _구간겹침(t, b / FPS, la, lb):
                        fa, fb = max(a, int(round(la * FPS))), min(b, int(round(lb * FPS)))
                        if fb > fa and fb <= len(db):
                            겹비들.append(float((db[fa:fb] > -20).mean()))
                if 겹비들:
                    발성비 = max(겹비들)
            줄.append({**r, "판정": "걸림" if 명시노래컷 and 발성비 > .6 else "입 안 움직임", "까닭": ["입을 거의 움직이지 않는다"]})
            continue
        c = np.array([점수(P, tr, g, l) for l in range(-18, 19)])
        if not np.isfinite(c[18]):
            줄.append({**r, "판정": "확인" if 무음자리 else "못 잼",
                       "까닭": ["목소리가 없는 동안 입이 반복해서 움직인다"] if 무음자리 else ["목소리와 입을 함께 잰 장이 모자라거나 소리가 일정하다"]})
            continue
        i = int(np.nanargmax(c))
        r["자리"], r["최고"], r["밀림"] = round(float(c[18]), 2), round(float(c[i]), 2), round((i - 18) / FPS, 2)
        r["굳음"], r["움직임"] = (round(v, 2) for v in 굳음(seg, on))
        if 차 and min((abs(k - t) for k in 차), default=9) < .1:
            v = 차[min(차, key=lambda k: abs(k - t))]
            if v is None:
                r["판어긋남"] = "판에 딸린 소리가 이 자리의 곡과 맞지 않는다(다른 구절의 남은 구간인지 본다)"
            elif abs(v) > .08:
                r["판어긋남"] = f"판에 딸린 소리가 곡보다 {abs(v):.2f}초 {'이르다' if v > 0 else '늦다'}"
        r["판정"], r["까닭"] = 판정(r, 노래컷)
        if 무음자리:
            if r["판정"] == "통과":
                r["판정"] = "확인"
            r["까닭"].append("목소리가 없는 동안 입이 반복해서 움직인다")
        if r["판정"] == "걸림" and any(t - .1 <= s < b / FPS - .1 for s in 본것):
            r["판정"], r["까닭"] = "확인", r["까닭"] + ["눈으로 보고 넘김"]
        if r["판정"] in ("걸림", "확인"):
            r["띠"] = f"띠_{t:06.2f}.jpg"
            띠(o.영상, tr, db, a, b, os.path.join(밖, r["띠"]))
        줄.append(r)
    for q in [v for v in (o.안닿음 or "").split(",") if v.strip()]:
        a, b = (float(v) for v in q.split("-"))
        n = 닿음(tr, a, b)
        if n >= 2:
            줄.append({"시각": a, "길이": round(b - a, 2), "판정": "걸림", "까닭": [f"입술소리가 없는 낱말인데 두 입술이 {n}장 닿는다(씨스루가 시프루로 보인다)"]})
    for item in 빠진립컷:
        if isinstance(item, dict):
            줄.append({"시각": round(float(item.get("t", 0.0)), 2), "길이": round(float(item.get("dur", 0.0)), 2),
                      "판정": "걸림", "컷": item.get("cut", "?"), "까닭": [item.get("사유", "립싱크 컷 오류")],
                      "직접코드": [item.get("코드", "시각오류")]})
        else:
            줄.append({"시각": 0.0, "길이": 0.0, "판정": "걸림", "컷": str(item),
                      "까닭": [f"[{item}] 립싱크 컷에 유효한 t · dur 시각이 빠져 입모양 · 포락선 검사를 할 수 없다(점검표 67 · CB5)"],
                      "직접코드": ["시각오류"]})
    영상길이 = len(tr) / FPS if len(tr) else 0.0
    for c in 립컷:
        if 영상길이 > 0 and (c["t"] >= 영상길이 or c["t"] + c["dur"] > 영상길이 + 0.15):
            줄.append({"시각": round(c["t"], 2), "길이": round(c["dur"], 2), "판정": "걸림", "컷": c["cut"],
                      "까닭": [f"[{c['cut']}] 립싱크 컷 시각({c['t']:.2f}~{c['t'] + c['dur']:.2f}초)이 최종 영상 길이({영상길이:.2f}초) 밖에 있거나 끝이 잘렸다(점검표 67 · GB2 · B1)"],
                      "직접코드": ["시각오류"]})
    if 립컷 and getattr(o, "받음", None):   # 판 소리 포락선 — 얼굴을 못 잰 컷까지 소리로 잡는다(12-08 점검표 67 · GB1 · GB4)
        판소리적용(줄, 받음판소리(립컷, o.받음, o.곡 or o.영상, 목소리곡=목소리))
    if 립컷 and 판표 is not None:   # --받음과 --판표를 함께 주면 둘 다 검사하고 빈 판표([])도 누락 컷을 잡는다(GB1 · GB4)
        판소리적용(줄, 판표판소리(립컷, 판표, o.곡 or o.영상, 목소리곡=목소리))
    out = 결과(o.영상, 밖, o.종류, 줄, 해시확인(o.영상, 영상sha))
    줄 = out["컷"]
    json.dump(out, open(os.path.join(밖, "입모양.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    if o.json:
        print(json.dumps(out, ensure_ascii=False))
    else:
        for r in 줄:
            if r["판정"] in ("걸림", "확인"):
                print(f"{r['판정']} {int(r['시각'] // 60)}:{r['시각'] % 60:05.2f} {r['길이']:.1f}초 자리 {r.get('자리', '-')} 최고 {r.get('최고', '-')} @{r.get('밀림', '-')} · {' · '.join(r['까닭'])}")
        print(f"입모양 검사: 컷 {len(줄)} · 걸림 {out['걸림']} · 확인 {out['확인']} · 통과 {sum(r['판정'] == '통과' for r in 줄)} · "
              f"입 안 움직임 {sum(r['판정'] == '입 안 움직임' for r in 줄)} · 못 잼 {sum(r['판정'] == '못 잼' for r in 줄)} · 띠와 값은 {밖}")
    return 1 if out["걸림"] else 2 if out["확인"] else 0


def 배움(npzs, wavs, 이름, lam=1000.0):
    import numpy as np
    A, Y = [], []
    for f, w in zip(npzs, wavs):
        X, _ = 특징(소리(w))
        tr = 입줄(f)
        n = min(len(X), len(tr))
        ok = ~np.isnan(tr[:n, 0])
        y = tr[:n][ok][:, list(CH)]
        A.append(X[:n][ok])
        Y.append((y - y.mean(0)) / (y.std(0) + 1e-6))
    A = np.vstack(A)
    A1 = np.c_[A, np.ones(len(A))]
    w = np.linalg.solve(A1.T @ A1 + lam * np.eye(A1.shape[1]), A1.T @ np.vstack(Y))
    옛 = dict(np.load(MODEL)) if os.path.exists(MODEL) else {}
    옛[이름] = w.astype(np.float32)
    np.savez_compressed(MODEL, **옛)
    print(f"배움 {이름}: 장 {len(A)} → {MODEL}")


def 자체시험():
    import numpy as np
    rng = np.random.default_rng(0)
    n = 300
    base = np.convolve(rng.standard_normal(n + 8), np.ones(9) / 9, "valid")
    P = np.stack([base, np.roll(base, 1) * .8 + rng.standard_normal(n) * .1, -base + rng.standard_normal(n) * .1], 1)
    tr = np.full((n, 10), 0.0)
    tr[:, 0], tr[:, 1], tr[:, 2], tr[:, 3] = .06 + P[:, 0] * .05, P[:, 1], P[:, 2], 300
    g = np.arange(60, 120)
    맞음, 밀린 = 점수(P, tr, g, 0), 점수(P, np.roll(tr, -9, 0), g, 0)
    curve = [점수(P, np.roll(tr, -9, 0), g, l) for l in range(-18, 19)]
    assert 맞음 > .9 and 밀린 < .5 and int(np.argmax(curve)) - 18 == 9, (맞음, 밀린, int(np.argmax(curve)) - 18)
    기본 = {"길이": 2.0, "자리": .5, "최고": .55, "밀림": 0.0, "굳음": .1, "움직임": .3, "얼굴": 1, "옆": False}
    assert 판정(기본, True)[0] == "통과"
    assert 판정({**기본, "자리": -.03, "최고": .4, "밀림": .43}, True)[0] == "걸림"
    assert 판정({**기본, "자리": -.03, "최고": .4, "밀림": .43}, False)[0] == "확인"
    assert 판정({**기본, "자리": .05, "최고": .38, "밀림": .07, "길이": 1.1}, True)[0] == "통과"
    assert 판정({**기본, "자리": -.05, "최고": .63, "밀림": .17, "길이": 1.1}, True)[0] == "걸림"
    assert 판정({**기본, "굳음": 1.37, "움직임": .05}, True)[0] == "걸림"
    assert 판정({**기본, "자리": -.2, "최고": .3, "밀림": .5, "얼굴": 4}, True)[0] == "확인"
    assert 판정({**기본, "판어긋남": "어긋남"}, True)[0] == "통과"
    assert 판정({**기본, "자리": .3, "판어긋남": "어긋남"}, True)[0] == "확인"
    assert 판정({**기본, "자리": -.1, "최고": .34, "밀림": -.3, "길이": 1.1}, True)[0] == "확인"
    닿 = np.full((60, 10), .05)
    닿[20:24, 0] = .003
    assert 닿음(닿, .5, 1.0) == 4 and 닿음(닿, 1.0, 1.5) == 0
    s, m = 굳음(np.full((60, 10), .05), np.ones(60, bool))
    assert s > 1.5 and m < .01
    # --컷표 노래컷 자동 추출(12-08) — 목소리견본 · 직접발성 · 립싱크 낱말 컷만, 화면밖소리 · 대사없음 · 사람없음은 뺀다
    표 = {"detail": [{"cut": "A", "t": 0, "dur": 4, "인물": ["윤슬"], "목소리견본": ["v/A.wav"]}, {"cut": "B", "t": 4, "dur": 3, "인물": ["세린"], "직접발성": True},
                    {"cut": "C", "t": 7, "dur": 4, "인물": ["미아"], "line": "노래하는 미아(립싱크)"}, {"cut": "D", "t": 11, "dur": 3, "인물": ["소이"], "line": "합창 립싱크", "화면밖소리": True},
                    {"cut": "E", "t": 14, "dur": 3, "인물": ["윤슬"], "line": "대사 없이 눈빛만"}, {"cut": "F", "t": 17, "dur": 3, "인물": [], "line": "배경 노래 풍경"}]}
    립 = 컷표립싱크컷(표)
    assert [c["cut"] for c in 립] == ["A", "B", "C"], 립
    구간 = 노래컷구간(립)
    assert 노래컷인가(8.03, 9.5, [], 구간) and 노래컷인가(4.75, 5.2, [], 구간) and not 노래컷인가(14.0, 17.0, [], 구간) and not 노래컷인가(11.0, 13.9, [], 구간)
    밀린값 = {**기본, "자리": -.03, "최고": .4, "밀림": .43}
    assert 판정(밀린값, 노래컷인가(7.0, 11.0, [], 구간))[0] == "걸림" and 판정(밀린값, 노래컷인가(7.0, 11.0, []))[0] == "확인"
    # 판 소리 포락선 밀림 — numpy만. 0.48초 · 완만한 0.20초 밀림 모두 걸림, 맞으면 통과, 무음 판은 걸림
    sr, dur = 8000, 4.0
    env = np.repeat(np.abs(np.random.default_rng(7).standard_normal(10 * 12)) ** 2, sr // 12)
    song = (rng.standard_normal(len(env)) * env * .2).astype(np.float32)
    t0 = 3.0
    곡조각 = _곡조각(song, t0, dur, sr)
    맞음판 = song[int(t0 * sr):int((t0 + dur) * sr)]
    늦은판 = song[int((t0 - .48) * sr):int((t0 - .48 + dur) * sr)]
    v0, v1 = 판오디오밀림(맞음판, 곡조각, sr), 판오디오밀림(늦은판, 곡조각, sr)
    assert abs(v0["밀림"]) < .03 and v0["상관0"] > .9 and 판소리판정(v0) is None, v0
    p1 = 판소리판정(v1)
    assert abs(v1["밀림"] + .48) < .03 and p1 and p1[0] == "걸림" and "0.48초 어긋난다" in p1[1], (v1, p1)
    # 완만한 0.5초 계단 포락선 0.20초 밀림도 상관0 > 0.25이지만 gap >= 0.12로 걸림(CA1 · GA2)
    step = np.repeat(np.array([.05, .5, .05, .6, .1, .55, .05, .5, .05, .6, .1, .55, .05, .5, .05, .6, .05, .5, .1, .55]), sr // 2)
    smooth = (rng.standard_normal(len(step)) * step).astype(np.float32)
    vs = 판오디오밀림(smooth[int((t0 - .20) * sr):int((t0 - .20 + dur) * sr)], _곡조각(smooth, t0, dur, sr), sr)
    ps = 판소리판정(vs)
    assert ps and ps[0] == "걸림" and "0.20초 어긋난다" in ps[1], (vs, ps)
    무음 = 판오디오밀림(np.zeros(int(dur * sr), np.float32), 곡조각, sr)
    assert 판소리판정(무음)[0] == "걸림" and "무음" in 판소리판정(무음)[1], 무음
    다른 = 판오디오밀림((rng.standard_normal(int(dur * sr)) * .2).astype(np.float32), 곡조각, sr)
    assert 판소리판정(다른)[0] == "걸림", 다른
    줄 = [{"시각": 0.0, "길이": 4.0, "판정": "못 잼", "까닭": ["얼굴이 없거나 작다"]}, {"시각": 4.0, "길이": 3.0, "판정": "통과", "까닭": []}]
    판소리적용(줄, [(립[0], p1), (립[1], None), (립[2], 판소리판정(무음))])
    assert [r["판정"] for r in 줄] == ["걸림", "통과", "걸림"] and 원인코드(줄[0]) == ["판어긋남"] and 원인코드(줄[2]) == ["판어긋남"], 줄
    if os.path.exists(MODEL):
        z = np.load(MODEL)
        assert {"노래", "말"} <= set(z) and all(z[k].shape == (NB * (2 * CTX + 1) + 1, 3) for k in ("노래", "말"))
    X, db = 특징(np.sin(np.arange(SR * 2) * .1).astype(np.float32))
    assert X.shape == (60, NB * (2 * CTX + 1)) and len(db) == 60
    assert 영상자리("/a/b/c/clip.mp4", "/a/b/c/clip_입모양") == "clip.mp4"
    assert 영상자리("/a/b/c/clip_입모양/x.mp4", "/a/b/c/clip_입모양") == "x.mp4"
    assert 영상자리("/home/someone/Users/clip.mp4", "/tmp/out") == "clip.mp4"
    # 원인코드 · 영상sha256(12-07 v2 확인 검수 GD10 · GD11)
    밀 = {**기본, "자리": -.03, "최고": .4, "밀림": .43}
    판, 까 = 판정(밀, True)
    assert 원인코드({"판정": 판, "까닭": 까}) == ["밀림"], 까
    판, 까 = 판정({**기본, "굳음": 1.37, "움직임": .05}, True)
    assert 원인코드({"판정": 판, "까닭": 까}) == ["굳음"], 까
    assert 원인코드({"판정": "걸림", "까닭": ["입을 거의 움직이지 않는다"]}) == ["멈춤"]
    assert 원인코드({"판정": "입 안 움직임", "까닭": ["입을 거의 움직이지 않는다"]}) == []
    assert 원인코드({"판정": "통과", "까닭": []}) == []
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "clip.mp4")
        with open(f, "wb") as fp:
            fp.write(b"abc")
        r = 결과(f, os.path.join(d, "clip_입모양"), "말", [{"시각": 0, "길이": 2, "판정": "걸림", "까닭": ["목소리가 나오는데 입이 1.4초 굳어 있다"]}])
        assert r["영상sha256"] == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", r["영상sha256"]
        assert r["컷"][0]["원인코드"] == ["굳음"] and r["걸림"] == 1 and r["영상"] == "clip.mp4"
    print("자체시험 통과")


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:] if argv is None else argv
    if a[:1] == ["--재기"]:
        재기(a[1], a[2])
        return 0
    if a[:1] == ["--자체시험"]:
        자체시험()
        return 0
    ap = argparse.ArgumentParser()
    ap.add_argument("영상", nargs="?")
    ap.add_argument("--종류", default="노래")
    ap.add_argument("--목소리")
    ap.add_argument("--노래컷", default="", help="입이 맞아야 하는 컷이 든 초(쉼표) 또는 「모두」. 안 주면 걸림 없이 확인만 낸다")
    ap.add_argument("--본것", help="띠를 눈으로 보고 괜찮다고 정한 컷이 든 초(쉼표) — 걸림을 확인으로 내린다")
    ap.add_argument("--안닿음", help="입술소리가 없는 낱말의 자리 「시작초-끝초」(쉼표) — 두 입술이 닿으면 걸림. 되풀이되는 영어 훅은 자리를 모두 적는다")
    ap.add_argument("--판표")
    ap.add_argument("--컷표", help="컷표.json — 목소리견본 · 직접발성 · 립싱크 · 노래 · 대사 컷을 노래컷으로 자동으로 넣는다(12-08)")
    ap.add_argument("--받음", help="받은 판 폴더(<판>.mp4) — --컷표와 함께 주면 립싱크 컷마다 판 소리 포락선을 곡과 맞대 밀림 · 무음 판을 걸림으로 잡는다")
    ap.add_argument("--곡")
    ap.add_argument("--밖")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--배움")
    ap.add_argument("--목소리들")
    o = ap.parse_args(a)
    if o.배움:
        배움(o.배움.split(","), o.목소리들.split(","), o.종류)
        return 0
    if not o.영상 or not os.path.exists(o.영상):
        ap.error("영상 파일이 없다")
    try:
        return 검사(o)
    except (subprocess.CalledProcessError, KeyError, ValueError) as e:
        print("입모양 검사를 못 돌렸다:", e)
        return 3


if __name__ == "__main__":
    sys.exit(main())
