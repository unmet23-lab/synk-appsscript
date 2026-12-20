"""정지 그림과 영상에서 소품, 움직임, 점, 얼굴 빛과 색감을 잰다."""

import subprocess
from pathlib import Path

from .sheet import 컷시각, 컷구간, 한칸, 틀둘, 열기, _글있음, 컷표읽기, _np
from .visual_rules import 빛이름표, 빛이름들, 빛판정, 고른색감
from .camera import 감정앵글부터, 감정부위, 감정자리컷, _감정토막, 감정자리판정


def 크기(path):
    pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    parts = pr.stdout.strip().split(",")
    if len(parts) < 2 or not parts[0]: raise RuntimeError(f"ffprobe가 크기를 못 읽음: {path}")
    return int(parts[0]), int(parts[1]), (float(parts[2]) if len(parts) > 2 and parts[2] not in ("", "N/A") else None)


def 프레임들(path, fps=None, t0=None, t1=None, width=None, gray=True):
    """ffmpeg로 프레임을 rawvideo로 받아 numpy (n, h, w[, 3])로. -ss는 -i 앞(빠른 찾기)."""
    np = _np(); w, h, _ = 크기(path)
    if width and width < w: h = int(round(h * width / w / 2)) * 2; w = width
    vf = ([f"fps={fps}"] if fps else []) + [f"scale={w}:{h}", "format=gray" if gray else "format=rgb24"]
    cmd = ["ffmpeg", "-v", "error", "-nostdin"] + (["-ss", f"{t0:.3f}"] if t0 else []) + ["-i", str(path)] + (["-t", f"{(t1 - (t0 or 0)):.3f}"] if t1 is not None else []) + ["-vf", ",".join(vf), "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    ch = 1 if gray else 3; n = len(raw) // (w * h * ch)
    arr = np.frombuffer(raw[: n * w * h * ch], np.uint8)
    return arr.reshape((n, h, w) if gray else (n, h, w, 3))


def 한장(path, t):
    """t초의 한 장(RGB numpy)."""
    fr = 프레임들(path, t0=t, t1=t + 0.05, gray=False)
    if len(fr) == 0: fr = 프레임들(path, t0=max(0.0, t - 0.1), gray=False)   # 끝에 닿았으면 그 앞
    if len(fr) == 0: raise RuntimeError(f"{path} {t}s 프레임 없음")
    return fr[0]


def 그림읽기(path):
    from PIL import Image
    np = _np()
    return np.array(Image.open(path).convert("RGB"))


def 상태소품(지도, 상태, 가림=None):
    """그 상태에 있어야 할 소품 id — 「없음」은 빈 목록, 「all」은 전부, 가림(손 · 봉투에 가린 자리)은 뺀다."""
    keep = [] if 상태 == "없음" else (지도["상태"].get(상태) if 상태 != "all" else [n["id"] for n in 지도["notes"]])
    if keep is None: raise KeyError(f"지도에 상태 {상태} 없음 — {list(지도['상태'])} · all · 없음")
    return [k for k in keep if k not in set(가림 or [])]


def 지도대조(rgb, 지도, 상태, 가림=None):
    """쪽지대조.py(11-08)의 셈 그대로 — 소품이 붙는 면에서 면 색보다 뚜렷이 밝은 네모를 찾아 지도의 그 상태 자리와 견준다. 색은 둘까지."""
    np = _np(); from scipy import ndimage
    h, w = rgb.shape[:2]; sx, sy = w / 지도["size"][0], h / 지도["size"][1]
    keep = 상태소품(지도, 상태, 가림)
    fx0, fy0, fx1, fy1 = 지도.get("영역", [0.40, 0.20, 0.84, 0.60])
    arr = rgb.astype(int)
    V = np.max(arr, axis=2)
    door = np.zeros((h, w), bool); door[int(h * fy0):int(h * fy1), int(w * fx0):int(w * fx1)] = True
    dv = V[door]; hist = np.bincount(dv, minlength=256); mode = int(np.argmax(hist[20:235]) + 20); thr = mode + 45
    # 햇빛에 씻긴 밝은 면(A3 · A4)은 밝기 문턱이 소용없다 — 따뜻한 색 종이의 노랑기(R+G 평균 − B)로도 찾는다(쪽지합성.py와 같은 길)
    yellowness = (arr[..., 0] + arr[..., 1]) / 2 - arr[..., 2]; ylim = 60 if thr > 250 else 85
    살색 = (arr[..., 0] - arr[..., 1]) > 26   # 손 · 얼굴은 R이 G보다 뚜렷이 크다 — 노란 종이는 R ≈ G(낮 컷 A4에서 손이 쪽지로 잡혔다)
    bright = door & ((V >= thr) | ((yellowness > ylim) & (V > 140) & ~살색))
    면픽셀 = door & (np.abs(V - mode) < 12)
    door_rb = float(np.median((arr[..., 0] - arr[..., 2])[면픽셀])) if 면픽셀.any() else 0.0
    colors = []
    for n in 지도["notes"]:
        if n["color"] not in colors: colors.append(n["color"])
    warm = 지도.get("따뜻한색") or next((c for c in colors if c in ("노랑", "주황", "빨강", "분홍", "베이지", "살구")), colors[0] if colors else "")
    cool = next((c for c in colors if c != warm), warm)
    side = float(np.median([n["box"][2] - n["box"][0] for n in 지도["notes"]])) * sx
    lab, n = ndimage.label(bright); found = []
    for i in range(1, n + 1):
        ys, xs = np.where(lab == i)
        if len(ys) < (side * 0.45) ** 2: continue
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max(); bw, bh = x1 - x0, y1 - y0
        if not (side * 0.5 <= bw <= side * 1.7 and side * 0.5 <= bh <= side * 1.7) or bw > 1.6 * bh or bh > 1.6 * bw: continue
        inner = arr[y0 + 6:y1 - 6, x0 + 6:x1 - 6] if (y1 - y0 > 12 and x1 - x0 > 12) else arr[y0:y1 + 1, x0:x1 + 1]
        patch = inner.reshape(-1, 3).mean(axis=0)
        color = warm if (patch[0] - patch[2]) - door_rb > 12 else cool
        found.append(dict(color=color, cx=(x0 + x1) / 2, cy=(y0 + y1) / 2, box=(int(x0), int(y0), int(x1), int(y1))))
    exp = [dict(e, ex=e["cx"] * sx, ey=e["cy"] * sy) for e in 지도["notes"] if e["id"] in keep]
    used = set(); rows = {}; ok = 0; 색불명 = 0
    # 1) 같은 색끼리 자리 맞추기 → 2) 남은 자리는 색을 묻지 않고(밤 · 색 조명은 노랑이 파랑으로 읽힌다 — A6 실측) 자리만으로.
    # 짝짓기는 차례대로 가장 가까운 것을 먹지 않고 0.6변 안 후보끼리 한 쌍씩 최소 비용(헝가리안)으로 — 차례 짝짓기는 둘 다 0.55변 안인 배치를 걸었다(11-09 Astra)
    from scipy.optimize import linear_sum_assignment
    for 색본다 in (True, False):
        남은e = [e for e in exp if not (e["id"] in rows and "맞음" in rows[e["id"]])]
        남은k = [k for k in range(len(found)) if k not in used]
        if 남은e and 남은k:
            cost = np.full((len(남은e), len(남은k)), 1e6)
            for a, e in enumerate(남은e):
                for b, k in enumerate(남은k):
                    f = found[k]; dist = float(np.hypot(f["cx"] - e["ex"], f["cy"] - e["ey"]) / side)
                    if dist <= 0.6 and (f["color"] == e["color"] or not 색본다): cost[a, b] = dist
            ra, cb = linear_sum_assignment(cost)
            for a, b in zip(ra, cb):
                if cost[a, b] < 1e6:
                    e = 남은e[a]; used.add(남은k[b]); ok += 1
                    rows[e["id"]] = f"{e['id']} 맞음({cost[a, b]:.2f}변{'' if 색본다 else ' · 색 못 가림'})"
                    if not 색본다: 색불명 += 1
        for e in exp:
            if e["id"] in rows and "맞음" in rows[e["id"]]: continue
            cands = [float(np.hypot(f["cx"] - e["ex"], f["cy"] - e["ey"]) / side) for k, f in enumerate(found) if (f["color"] == e["color"] or not 색본다) and k not in used]
            rows[e["id"]] = f"{e['id']} 어긋남(가장 가까운 것 {min(cands):.2f}변)" if cands else f"{e['id']} 빠짐"
    extra = [f for k, f in enumerate(found) if k not in used]
    # 지도에는 있지만 이 상태에는 아직 없어야 할 쪽지 자리에 뭔가 붙어 있으면 — 미리 붙은 쪽지(손 · 얼굴이 아니다) → 걸림(11-09 아르곤)
    나중것 = [dict(n, ex=n["cx"] * sx, ey=n["cy"] * sy) for n in 지도["notes"] if n["id"] not in keep and n["id"] not in set(가림 or [])]
    미리붙음 = [n["id"] for n in 나중것 if any(np.hypot(f["cx"] - n["ex"], f["cy"] - n["ey"]) / side <= 0.6 for f in extra)]
    return dict(지도=len(exp), 맞음=ok, 어긋남빠짐=len(exp) - ok, 여분=len(extra), 찾음=len(found), 문밝기=mode, 문턱=thr, 줄=[rows[e["id"]] for e in exp], 색불명=색불명,
                여분자리=[(int(f["cx"]), int(f["cy"]), f["color"]) for f in extra], 미리붙음=미리붙음, exp=exp, found=found, side=side)


def 지도그림(rgb, 대조, 지도, out):
    from PIL import Image, ImageDraw
    im = Image.fromarray(rgb); d = ImageDraw.Draw(im); r = 대조["side"] * 0.55
    warm = 지도.get("따뜻한색") or "노랑"
    for e in 대조["exp"]:
        d.rectangle((e["ex"] - r, e["ey"] - r, e["ex"] + r, e["ey"] + r), outline="red" if e["color"] == warm else "blue", width=4)
    for f in 대조["found"]: d.ellipse((f["cx"] - 7, f["cy"] - 7, f["cx"] + 7, f["cy"] + 7), fill="white")
    fx0, fy0, fx1, fy1 = 지도.get("영역", [0.40, 0.20, 0.84, 0.60]); w, h = im.size
    im.crop((int(w * max(0, fx0 - 0.07)), int(h * max(0, fy0 - 0.03)), int(w * min(1, fx1 + 0.02)), int(h * min(1, fy1 + 0.06)))).save(out, quality=90)


def 잴콘티그림(읽은, cut, d=None):
    """이미지 콘티 단계(--그림)에서 그 컷을 잴 그림 → (경로 | None, 못 찾은 까닭) — 읽은 표의 콘티 그림(칸에 적은 그림이 먼저, 비면 그림 폴더 ·
    관문 판 도구가 여는 그림과 같다). 칸에 적은 파일이 없으면 폴더의 다른 그림을 대신 재지 않는다."""
    g = 읽은.토막그림(d) if isinstance(d, dict) else 읽은.콘티그림(cut)   # 그 토막의 판 그림
    if g.경로 is not None: return g.경로, None
    return None, g.탈 or f"정지 그림 없음: {읽은.그림폴더}/{cut}.png"


def 지도항목(seq, r, 지도, 출력, 그림폴더=None, 영상=None, 받음=None, 앞="", 폴더=None):
    det = seq.get("detail", []); 본것 = 0; 읽은 = 열기(seq, 폴더, 그림폴더)
    for d in det:
        st = d.get("상태")
        if not st: continue
        cut = d["cut"]; 본것 += 1
        몇째 = sum(1 for x in det[:det.index(d) + 1] if x["cut"] == cut)   # 같은 컷의 토막마다 시트 이름을 달리(앞 토막 시트를 뒤 토막이 덮지 않게)
        try:
            if 영상 is not None:
                t = 컷시각(d, "t") + min(0.4, 컷시각(d, "dur") / 2); rgb = 한장(영상, t); 어디 = f"최종 {t:.1f}s"
            elif 받음 is not None:
                clip = Path(받음) / f"{앞}{컷표읽기().판파일(d)}.mp4"
                if not clip.exists(): r.더함("지도", cut, "확인", f"받은 판 없음: {clip.name}"); continue
                t = 컷시각(d, "in", 0.0) + min(0.4, 컷시각(d, "dur") / 2); rgb = 한장(clip, t); 어디 = f"{clip.name} {t:.1f}s"
            else:
                p, 탈 = 잴콘티그림(읽은, cut, d)
                if not p: r.더함("지도", cut, "확인", 탈); continue
                rgb = 그림읽기(p); 어디 = p.name
            대조 = 지도대조(rgb, 지도, st, d.get("가림"))
        except Exception as e:
            r.더함("지도", cut, "확인", f"대조 못 함 — {e}"); continue
        시트 = Path(출력) / (f"지도_{cut}.jpg" if 몇째 == 1 else f"지도_{cut}_{몇째}.jpg"); 지도그림(rgb, 대조, 지도, 시트)
        요약 = f"상태 {st} · 지도 {대조['지도']}장 중 맞음 {대조['맞음']}{f'(색 못 가림 {대조['색불명']})' if 대조['색불명'] else ''} · 어긋남/빠짐 {대조['어긋남빠짐']} · 여분 {대조['여분']} (찾음 {대조['찾음']} · 면 밝기 {대조['문밝기']}) · {어디} · 시트 {시트.name}"
        값 = {k: 대조[k] for k in ("지도", "맞음", "어긋남빠짐", "여분", "찾음")}
        if d.get("지도검사") == "눈":
            r.더함("지도", cut, "확인", f"「지도검사: 눈」 컷 — 낮 컷 · 손이 면을 가려 셈이 못 재는 컷이라 시트를 눈으로 본다. {요약}", **값)
        elif 대조["지도"] and 대조["찾음"] == 0:
            r.더함("지도", cut, "확인", f"검출 0 — 밤 · 햇빛 컷은 이 셈이 못 센다, 시트를 눈으로 본다. {요약}", **값)
        elif 대조["지도"] and 대조["맞음"] == 0 and 대조["찾음"] < 대조["지도"]:
            r.더함("지도", cut, "확인", f"하나도 못 맞추고 찾은 수도 모자람 — 검출이 흔들리는 프레임이다, 시트를 눈으로 본다. {요약}", **값)
        elif 대조["어긋남빠짐"]:
            r.더함("지도", cut, "걸림", f"{요약} — {' · '.join(x for x in 대조['줄'] if '맞음' not in x)}{(' · 여분 ' + str(대조['여분자리'])) if 대조['여분'] else ''}(손 · 봉투가 가린 자리면 그 컷에 「가림」을 적는다)", **값)
        elif 대조["미리붙음"]:
            r.더함("지도", cut, "걸림", f"{요약} — 이 상태에는 아직 없어야 할 자리 {대조['미리붙음']}에 쪽지가 벌써 붙어 있다(미리 붙은 쪽지 — 그림을 고치거나 상태를 바로잡는다)", **값)
        elif 대조["여분"]:
            r.더함("지도", cut, "확인", f"{요약} — 지도에 없는 자리 {대조['여분자리']}: 새 쪽지면 걸림, 손 · 얼굴(살색)이면 넘긴다 — 시트로 본다", **값)
        else:
            r.더함("지도", cut, "통과", 요약, **값)
    if not 본것: r.더함("지도", "표", "확인", "「상태」가 적힌 컷이 없다 — 쌓이는 소품(쪽지 · 스티커)이 있는 편이면 와이드 컷마다 지도 상태를 적는다(점검표 39)")


def 소품움직임(frames, 지도, 상태, 가림=None, pad=3):
    """지도 소품 자리마다 이웃 장과의 평균 차이(20fps) — 소품이 떨리면 수십, 고요하면 1 안팎(11-08 실측: 떨림 판 36~84 · 고요 판 ≤ 1.05 · 압축 잡음 ≤ 3.4)."""
    np = _np(); n, h, w = frames.shape; sx, sy = w / 지도["size"][0], h / 지도["size"][1]
    try: keep = 상태소품(지도, 상태, 가림)
    except KeyError: keep = []
    out = {}
    for nn in 지도["notes"]:
        if nn["id"] not in keep: continue
        x0, y0, x1, y1 = [int(round(v * s)) for v, s in zip(nn["box"], (sx, sy, sx, sy))]
        a = frames[:, max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad].astype(int)
        if a.shape[1] < 2 or a.shape[2] < 2 or n < 2: continue
        d = [float(np.abs(a[i] - a[i - 1]).mean()) for i in range(1, n)]
        # 바탕: 소품 네 쪽(위 · 아래 · 왼 · 오른)의 같은 크기 조각 — 장마다 네 쪽 가운데 가장 고요한 값을 쓰고(사람이 한쪽을 지나가도 다른 쪽이 남는다),
        # 문턱에는 소품이 가장 크게 움직인 그 장의 값을 쓴다(패치마다 전체 최대를 먼저 내면 사람이 네 쪽을 차례로 스칠 때 문턱이 치솟아 떨림을 놓친다 — 11-09 아르곤)
        bh, bw = y1 - y0, x1 - x0; gap = 30
        patches = [frames[:, max(0, y0 - gap - bh):max(0, y0 - gap), x0:x1], frames[:, y1 + gap:y1 + gap + bh, x0:x1],
                   frames[:, y0:y1, max(0, x0 - gap - bw):max(0, x0 - gap)], frames[:, y0:y1, x1 + gap:x1 + gap + bw]]
        장별 = []
        for bg in patches:
            if bg.shape[1] > 2 and bg.shape[2] > 2:
                bg = bg.astype(int); 장별.append([float(np.abs(bg[i] - bg[i - 1]).mean()) for i in range(1, n)])
        k = int(np.argmax(d))
        장바탕 = [min(p[i] for p in 장별) for i in range(n - 1)] if 장별 else [0.0] * (n - 1)
        out[nn["id"]] = dict(최대=round(max(d), 2), 중앙=round(float(np.median(d)), 2), 최대시각=round((k + 1) / 20, 2), 바탕최대=round(장바탕[k], 2), 바탕중앙=round(float(np.median(장바탕)), 2))
    return out


def 영역움직임(frames, region):
    """큰 물건 영역의 이웃 장 차이(10fps · 480폭): 95% 값과 20 넘는 픽셀 비율 — 문이 움직이면 95% 42 · 7%, 고요하면 3 · 0.9%(11-08 A15 실측)."""
    np = _np(); n, h, w = frames.shape
    x0, y0, x1, y1 = int(region[0] * w), int(region[1] * h), int(region[2] * w), int(region[3] * h)
    reg = frames[:, y0:y1, x0:x1].astype(int)
    p95, frac, 누적p95, 누적frac = [], [], [], []
    for i in range(1, n):
        d = np.abs(reg[i] - reg[i - 1]); p95.append(float(np.percentile(d, 95))); frac.append(float((d > 20).mean() * 100))
        c = np.abs(reg[i] - reg[0]); 누적p95.append(float(np.percentile(c, 95))); 누적frac.append(float((c > 20).mean() * 100))   # 첫 장과의 차이 — 1px씩 천천히 미는 문도 쌓이면 보인다(11-09 Astra)
    if not p95: return None
    k = int(np.argmax(p95)); kc = int(np.argmax(누적p95))
    return dict(p95최대=round(max(p95), 1), p95중앙=round(float(np.median(p95)), 1), 비율최대=round(max(frac), 2), 최대시각=round((k + 1) / 10, 1),
                누적p95최대=round(max(누적p95), 1), 누적비율최대=round(max(누적frac), 2), 누적최대시각=round((kc + 1) / 10, 1))


def 고요항목(seq, r, 지도, 영상=None, 받음=None, 앞=""):
    det = seq.get("detail", []); 본것 = 0
    for d in det:
        cut = d["cut"]; st = d.get("상태") if d.get("고요") else None; 고정 = d.get("고정")   # 소품 고요는 「고요: true」인 컷만(손이 닿거나 문이 열리는 컷은 움직여도 된다)
        if not (st and 지도) and not 고정: continue
        if 영상 is not None:
            # 컷 경계 안쪽으로 두 장쯤 여백 — -ss 찾기가 한두 장 밀려 앞 · 뒤 컷 장이 섞이면 장면 전환 차이가 거짓 걸림이 된다(11-09 아르곤)
            본것 += 1   # 대상 컷으로 먼저 센다 — 시각을 못 읽어 못 잰 컷도 대상이다(「대상 컷이 없다」 안내를 잘못 내지 않게, 11-21 GPT 다시 검수)
            try: t, dur = 컷시각(d, "t"), 컷시각(d, "dur")
            except ValueError as e: r.더함("고요", cut, "확인", f"컷 줄의 시각을 읽을 수 없어 못 쟀다 — {e}"); continue
            src, t0, t1, 어디 = 영상, t + 0.08, t + dur - 0.08, f"최종 {t + 0.08:.2f}~{t + dur - 0.08:.2f}s"
        elif 받음 is not None:
            src = Path(받음) / f"{앞}{컷표읽기().판파일(d)}.mp4"
            if not src.exists(): r.더함("고요", cut, "확인", f"받은 판 없음: {src.name}"); continue
            본것 += 1
            try: t0, t1 = 컷구간(d)
            except ValueError as e: r.더함("고요", cut, "확인", f"컷 줄의 시각을 읽을 수 없어 못 쟀다 — {e}"); continue
            어디 = f"{src.name} {t0:.1f}~{t1:.1f}s"
        else:
            continue
        if st and 지도 and st != "없음":
            try: fr = 프레임들(src, fps=20, t0=t0, t1=t1, width=720)
            except Exception as e: r.더함("고요", cut, "확인", f"프레임 못 읽음 — {e}"); continue
            mv = 소품움직임(fr, 지도, st, d.get("가림"))
            if not mv: r.더함("고요", cut, "확인", f"상태 {st}에 잴 소품이 없다")
            else:
                # 소품마다 판정하고 가장 센 등급을 쓴다(최대값이 큰 소품만 보면 바탕이 작은 다른 소품의 걸림을 놓친다 — 11-09 Astra)
                def 등급(v): return 2 if v["최대"] > max(5.0, 3 * v["바탕최대"]) else (1 if v["최대"] > 3.5 else 0)
                worst_id, v = max(mv.items(), key=lambda kv: (등급(kv[1]), kv[1]["최대"]))
                글 = f"소품 자리 움직임 최대 {v['최대']}({worst_id} · {v['최대시각']}s) · 바탕 {v['바탕최대']} · {어디}"
                값 = {k: mv[k]["최대"] for k in mv}
                if 등급(v) == 2: r.더함("고요", cut, "걸림", f"{글} — 소품이 떨리거나 움직인다(지시문에서 물건 반응을 빼고 다시 굽는다 · 점검표 38)", **값)
                elif 등급(v) == 1: r.더함("고요", cut, "확인", f"{글} — 살짝 움직였을 수 있다, 1/8초 띠로 본다", **값)
                else: r.더함("고요", cut, "통과", 글, **값)
        if not 고정:
            continue
        try: fr = 프레임들(src, fps=10, t0=t0, t1=t1, width=480)
        except Exception as e: r.더함("고요", cut, "확인", f"프레임 못 읽음 — {e}"); continue
        m = 영역움직임(fr, 고정)
        if not m:
            r.더함("고요", cut, "확인", "고정 영역 프레임이 둘 미만")
            continue

        글 = f"고정 영역 95% 차이 최대 {m['p95최대']}(중앙 {m['p95중앙']}) · 20 넘는 비율 최대 {m['비율최대']}% · {m['최대시각']}s · 첫 장 대비 누적 95% {m['누적p95최대']} · 비율 {m['누적비율최대']}%({m['누적최대시각']}s) · {어디}"
        센움직임 = m["p95최대"] >= 15 or m["비율최대"] >= 5.0 or m["누적p95최대"] >= 15 or m["누적비율최대"] >= 5.0
        살짝 = m["p95최대"] >= 8 or m["비율최대"] >= 2.5 or m["누적p95최대"] >= 8 or m["누적비율최대"] >= 2.5
        if 센움직임: r.더함("고요", cut, "걸림", f"{글} — 큰 물건이 움직인다(문 · 창은 손으로만, 그 구간을 자르거나 다시 굽는다 · 점검표 35). 사람이 이 영역을 지나는 컷이면 고정 대신 「고요」(소품 자리)로 본다", **m)
        elif 살짝: r.더함("고요", cut, "확인", f"{글} — 사람이 영역에 들어왔거나 살짝 움직였다(천천히 밀리는 문 포함), 띠로 본다", **m)
        else: r.더함("고요", cut, "통과", 글, **m)
    if not 본것: r.더함("고요", "표", "확인", "「고요: true」(소품 자리) · 「고정」(큰 물건 영역)이 적힌 컷이 없다 — 소품 · 문 · 창이 가만히 있어야 하는 컷에 적는다(점검표 35 · 38)")


def 점후보(rgb, 제외=(), 위까지=None, 공중=None):
    """밝고 작은 점 후보 — 바탕(중앙값 흐림)보다 40 넘게 밝고 작은(≤24px@2752) 덩어리. 어두운 바탕 위 고립된 것만 따로 센다."""
    np = _np(); import cv2; from scipy import ndimage
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY); h, w = g.shape; s = h / 2752
    k = max(5, int(round(21 * s)) | 1); bg = cv2.medianBlur(g, k); diff = g.astype(int) - bg.astype(int); cand = diff > 40
    for (x0, y0, x1, y1) in 제외: cand[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = False
    if 위까지 is not None: cand[int(위까지 * h):, :] = False
    if 공중:
        m = np.zeros((h, w), bool); m[int(공중[1] * h):int(공중[3] * h), int(공중[0] * w):int(공중[2] * w)] = True; cand &= m
    lab, n = ndimage.label(cand); objs = ndimage.find_objects(lab); sizes = ndimage.sum(cand, lab, range(1, n + 1))
    out = []; amin, amax, smax = max(2, 3 * s * s), 260 * s * s, 24 * s
    for i, sl in enumerate(objs):
        a = sizes[i]; bh = sl[0].stop - sl[0].start; bw = sl[1].stop - sl[1].start
        if not (amin <= a <= amax) or max(bh, bw) > smax or min(bh, bw) < 2 or a < 0.35 * bh * bw: continue
        pad = max(3, int(7 * s)); y0, y1, x0, x1 = max(0, sl[0].start - pad), min(h, sl[0].stop + pad), max(0, sl[1].start - pad), min(w, sl[1].stop + pad)
        out.append(dict(x=(sl[1].start + sl[1].stop) / 2, y=(sl[0].start + sl[0].stop) / 2, 대비=int(diff[sl].max()), 바탕=int(np.median(g[y0:y1, x0:x1]))))
    xs = np.array([c["x"] for c in out]); ys = np.array([c["y"] for c in out]); rr = 30 * s
    for c in out: c["이웃"] = int(((np.hypot(xs - c["x"], ys - c["y"]) < rr).sum()) - 1)
    고립 = [c for c in out if c["이웃"] == 0 and c["바탕"] < 160]
    return out, 고립


def 점시트(rgb, 고립, out, n=12):
    from PIL import Image, ImageDraw
    h, w = rgb.shape[:2]; s = h / 2752; half = max(16, int(32 * s)); tile = 96
    top = sorted(고립, key=lambda c: -c["대비"])[:n]
    im = Image.fromarray(rgb); sheet = Image.new("RGB", (tile * max(1, len(top)), tile + 18), "black"); d = ImageDraw.Draw(sheet)
    for i, c in enumerate(top):
        crop = im.crop((int(c["x"] - half), int(c["y"] - half), int(c["x"] + half), int(c["y"] + half))).resize((tile, tile), Image.NEAREST)
        sheet.paste(crop, (i * tile, 18)); d.text((i * tile + 3, 2), f"{int(c['x'])},{int(c['y'])} +{c['대비']}", fill=(255, 255, 80))
    sheet.save(out, quality=90)


def 점항목(seq, r, 출력, 그림폴더=None, 영상=None, 받음=None, 앞="", 폴더=None):
    읽은 = 열기(seq, 폴더, 그림폴더); det = seq.get("detail", []); 제외 = seq.get("점제외", []); 위까지 = seq.get("점위까지"); 공중 = seq.get("공중"); 본것 = 0; 시트수 = 0
    for d in det:
        if not d.get("실내"): continue
        cut = d["cut"]; 장들 = []
        try:
            if 영상 is not None:
                for lab, t in (("첫", 컷시각(d, "t") + 0.1), ("끝", 컷시각(d, "t") + 컷시각(d, "dur") - 0.1)): 장들.append((f"최종 {t:.1f}s({lab})", 한장(영상, t)))
            elif 받음 is not None:
                clip = Path(받음) / f"{앞}{컷표읽기().판파일(d)}.mp4"
                if not clip.exists(): r.더함("점", cut, "확인", f"받은 판 없음: {clip.name}"); continue
                a, b = 컷구간(d)
                for lab, t in (("첫", a + 0.1), ("끝", b - 0.1)): 장들.append((f"{clip.name} {t:.1f}s({lab})", 한장(clip, t)))
            else:
                p, 탈 = 잴콘티그림(읽은, cut, d)
                if not p: r.더함("점", cut, "확인", 탈); continue
                장들.append((p.name, 그림읽기(p)))
        except Exception as e:
            r.더함("점", cut, "확인", f"프레임 못 읽음 — {e}"); continue
        본것 += 1
        조각 = []; 값 = {}; 몇째 = sum(1 for x in det[:det.index(d) + 1] if x["cut"] == cut)
        for 번, (어디, rgb) in enumerate(장들):
            후보, 고립 = 점후보(rgb, 제외, 위까지, 공중)
            시트 = Path(출력) / (f"점_{cut}.jpg" if len(장들) == 1 and 몇째 == 1 else f"점_{cut}_{몇째}_{'첫' if 번 == 0 else '끝'}.jpg")   # 토막 · 첫끝으로 이름을 가른다(긴 이름 자르기로 겹치지 않게)
            if 고립: 점시트(rgb, 고립, 시트)
            조각.append(f"{어디} 후보 {len(후보)} · 어두운 바탕 고립 {len(고립)}" + (f" · 시트 {시트.name}" if 고립 else "")); 값[어디] = len(고립)
        # 수는 판정이 아니다(11-08 실측 — 장면마다 알갱이 · 질감이 달라 눈과 먼지만 가려내지 못한다) — 시트를 눈 · 아르곤 맹검(점검표 37)이 본다. 같은 컷 전 · 후 비교에만 수를 쓴다
        r.더함("점", cut, "주의", "실내 · " + " / ".join(조각) + " — 시트에 눈 · 먼지 같은 점이 보이면 그림에서 지우고 지시문에 「nothing falls」", **값)
        시트수 += sum(1 for 어디 in 값 if 값[어디])
    if not 본것: r.더함("점", "표", "확인", "「실내」가 적힌 컷이 없다 — 실내 장면이면 컷에 실내: true를 적는다(점검표 37)")
    elif 시트수: r.더함("점", "시트", "확인", f"실내 컷 {본것}개 · 점 시트 {시트수}장({출력}) — 사람이 눈으로 본 뒤에 넘긴다(수로는 판정하지 않는다 · 점검표 37)")   # 사람 확인이 필요한 결과는 끝 코드에 남긴다(11-09 Astra)


# ───────── 얼굴 빛 재기(60) — 편집전점검.py의 face()와 같은 검출기(YuNet) · 같은 크기(긴 변 720) · 같은 좌우 셈 ─────────
_검출기 = None


def _얼굴검출기():
    global _검출기
    if _검출기 is None:
        import cv2
        모델 = Path.home() / ".rembg" / "models" / "yunet" / "face_detection_yunet_2023mar.onnx"
        if not 모델.exists(): raise RuntimeError(f"얼굴 검출 모델(YuNet)이 없다: {모델}")
        _검출기 = cv2.FaceDetectorYN.create(str(모델), "", (320, 320), 0.7, 0.3, 5000)
    return _검출기


def 얼굴상자들(rgb, 긴변=720, 소수=False):
    """잡힌 얼굴 상자 [(x0, y0, x1, y1) …](넓이 큰 차례)와 긴 변을 720으로 맞춘 그림(RGB) — 얼굴이 없으면 ([], 그림).
    소수=True면 검출기가 낸 소수 좌표 그대로(그림 안으로만 자른다) — 폭을 견줄 때 쓴다(정수로 자르면 폭이 1px 늘어 아래선을 넘을 수 있다)."""
    import cv2
    np = _np(); h, w = rgb.shape[:2]; s = 긴변 / max(h, w)
    W, H = int(round(w * s / 2) * 2), int(round(h * s / 2) * 2)
    if (W, H) != (w, h): rgb = cv2.resize(rgb, (W, H), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    검출 = _얼굴검출기(); 검출.setInputSize((W, H))
    _, 얼굴들 = 검출.detect(np.ascontiguousarray(rgb[:, :, ::-1]))
    if 얼굴들 is None or not len(얼굴들): return [], rgb
    차례 = [tuple(float(v) for v in f[:4]) for f in sorted(얼굴들, key=lambda f: f[2] * f[3], reverse=True)]
    if 소수: return [(max(0.0, x), max(0.0, y), min(float(W), x + fw), min(float(H), y + fh)) for x, y, fw, fh in 차례], rgb
    return [(int(max(0, x)), int(max(0, y)), int(min(W, x + fw)), int(min(H, y + fh))) for x, y, fw, fh in 차례], rgb


def 얼굴상자(rgb, 긴변=720):
    """가장 큰 얼굴의 상자 (x0, y0, x1, y1)와 긴 변을 720으로 맞춘 그림(RGB) — 얼굴이 없으면 (None, 그림)."""
    상자들, 줄인 = 얼굴상자들(rgb, 긴변)
    return (상자들[0] if 상자들 else None), 줄인


def 얼굴빛값(rgb, 상자):
    """얼굴 상자 안팎의 빛 값(빛이름.json 「잣대뜻」) — 좌우: 왼쪽 반 · 오른쪽 반 밝기 차 ÷ 얼굴 밝기(편집전점검.py face()의 lr과 같은 셈),
    위아래: 위 1/3 − 아래 1/3(÷ 얼굴 밝기, 위가 밝으면 +), 색: 왼쪽 반 · 오른쪽 반의 Lab a · b 거리, 역광: 얼굴 밝기 ÷ 얼굴 둘레(옆 · 위) 밝기. 상자가 너무 작으면 None."""
    import cv2
    np = _np(); x0, y0, x1, y1 = 상자; 조각 = np.ascontiguousarray(rgb[y0:y1, x0:x1])
    g = cv2.cvtColor(조각, cv2.COLOR_RGB2GRAY).astype(np.float32)
    if g.size < 64: return None
    평균 = max(1.0, float(g.mean())); 반 = g.shape[1] // 2; 셋 = max(1, g.shape[0] // 3)
    좌우 = abs(float(g[:, :반].mean()) - float(g[:, 반:].mean())) / 평균
    위아래 = (float(g[:셋].mean()) - float(g[-셋:].mean())) / 평균
    lab = cv2.cvtColor(조각, cv2.COLOR_RGB2LAB).astype(np.float32)
    색 = float(np.hypot(float(lab[:, :반, 1].mean()) - float(lab[:, 반:, 1].mean()), float(lab[:, :반, 2].mean()) - float(lab[:, 반:, 2].mean())))
    H, W = rgb.shape[:2]; fw, fh = x1 - x0, y1 - y0
    X0, X1, Y0 = max(0, x0 - fw), min(W, x1 + fw), max(0, int(y0 - 0.6 * fh))   # 둘레: 옆으로 얼굴 폭만큼 · 위로 얼굴 높이의 0.6배(턱 아래 몸은 넣지 않는다)
    둘레 = cv2.cvtColor(np.ascontiguousarray(rgb[Y0:y1, X0:X1]), cv2.COLOR_RGB2GRAY).astype(np.float32)
    수 = 둘레.size - g.size
    역광 = round(float(g.mean()) / max(1.0, (float(둘레.sum()) - float(g.sum())) / 수), 2) if 수 > 0 else None
    return {"좌우": round(좌우, 3), "위아래": round(위아래, 3), "색": round(색, 1), "역광": 역광}


def 빛항목(seq, r, 그림폴더=None, 영상=None, 받음=None, 앞="", 폴더=None):
    """틀 2 — 사람 컷의 정지 그림 · 받은 판 · 최종 판에서 가장 큰 얼굴의 빛을 재어 그 장면의 빛 이름과 견준다(60). 판정은 빛판정()."""
    if not 틀둘(seq): return
    det = seq.get("detail", []); 장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}; 읽은 = 열기(seq, 폴더, 그림폴더)
    어느 = "컷" if (영상 is not None or 받음 is not None) else "시작"   # 영상 · 받은 판은 그 판에 보이는 사람, 정지 그림은 시작 그림의 사람(읽은 표)
    대상 = [d for d in det if 읽은.사람있음(d, 어느) and isinstance(d.get("장면"), str) and 빛이름들(장면표.get(d["장면"]))]
    if not 대상: return
    표, 까닭 = 빛이름표()
    if 표 is None: r.더함("빛", "표", "확인", f"빛 이름 표를 못 읽어 얼굴 빛을 못 쟀다 — {까닭}"); return
    try: _얼굴검출기()
    except Exception as e: r.더함("빛", "표", "확인", f"얼굴 검출기를 못 불러 사람 컷 {len(대상)}개의 얼굴 빛을 못 쟀다 — {e}"); return
    for d in 대상:
        cut = d["cut"]; 장면 = 장면표[d["장면"]]
        try:
            if 영상 is not None:
                t = 컷시각(d, "t") + 컷시각(d, "dur") / 2; rgb = 한장(영상, t); 어디 = f"최종 {t:.1f}s"
            elif 받음 is not None:
                clip = Path(받음) / f"{앞}{컷표읽기().판파일(d)}.mp4"
                if not clip.exists(): r.더함("빛", cut, "확인", f"받은 판 없음: {clip.name}"); continue
                a, b = 컷구간(d); t = (a + b) / 2; rgb = 한장(clip, t); 어디 = f"{clip.name} {t:.1f}s"
            else:
                p, 탈 = 잴콘티그림(읽은, cut, d)
                if not p: r.더함("빛", cut, "확인", 탈); continue
                rgb = 그림읽기(p); 어디 = p.name
            상자, 줄인 = 얼굴상자(rgb)
        except Exception as e:
            r.더함("빛", cut, "확인", f"얼굴 빛을 못 쟀다 — {e}"); continue
        if 상자 is None: r.더함("빛", cut, "알림", f"얼굴을 못 찾음 — 손 · 뒷모습 · 먼 컷이면 넘긴다 · {어디}"); continue
        높이 = (상자[3] - 상자[1]) / 줄인.shape[0]; 값 = 얼굴빛값(줄인, 상자)
        if 값 is None or 높이 < 0.05: r.더함("빛", cut, "알림", f"얼굴이 작아(화면 높이의 {높이:.0%}) 빛을 재지 않았다 · {어디}"); continue
        등급, 글 = 빛판정(빛이름들(장면), 장면.get("빛"), 값, 표)
        r.더함("빛", cut, 등급, f"{글} · {어디}", **값)


def 감정토막들(읽은, 대체이유=None):
    """T28 — 얼굴 폭을 볼 감정 토막 → [(컷, 줄, 몇째, 토막이 여럿인가)](컷표 순서). 어느 토막이 감정 자리인지는 _감정토막()."""
    return [(cut, d, 읽은.몇째(d), len(읽은.토막(cut)) > 1) for cut, 줄들 in _감정토막(읽은.seq, 읽은, 대체이유).items() for d in 줄들]


def 감정상자(읽은, d, 원가로, 원세로):
    """시작 그림에서 실제로 보이는 영역 (x0, y0, x1, y1)과 한 장으로 판정할 수 없는 이유."""
    창 = 읽은.창(d); 전체 = (0, 0, 원가로, 원세로)
    if 창 is None: return 전체, []
    if isinstance(창, str): return 전체, [f"「창」을 못 읽어({창}) 그림 전체로 쟀다"]
    if 읽은.편몫 is None: return 전체, ["「편.비율」을 못 읽어 자를 창의 크기를 모른다(그림 전체로 쟀다)"]
    x, y, cw, ch = 컷표읽기().창상자(창, 원가로, 원세로, 읽은.편몫)
    이유 = [] if 컷표읽기().창고정(창) else ["움직이는 창의 시작 위치에서 쟀다. 끝 위치에서도 얼굴이 보이는지 확인한다"]
    return (x, y, x + cw, y + ch), 이유


def 감정그림인물(읽은, 줄):
    """컷 전체의 인원과 선택한 시작 그림에서 감정 담당자를 특정할 수 없는 이유."""
    토막들 = 읽은.토막(줄["cut"])
    표의사람 = [읽은.사람(d) for d in 토막들]
    사람들 = {n for v in 표의사람 if v is not None for n in v}
    사람수 = len(사람들) if len(사람들) >= 2 or None not in 표의사람 else None
    판값 = 읽은.판(줄)
    시작인물 = 읽은.사람(읽은.콘티줄(줄["cut"], 판값), "시작")
    감정인물 = 읽은.사람(줄, "컷")
    이유 = []
    if 시작인물 == []:
        이유.append("선택된 시작 그림에 사람이 없다고 적었다(「그림인물」: [])")
    elif 시작인물 is None or set(감정인물 or []) != set(시작인물):
        이유.append("선택된 시작 그림의 인물과 감정 토막의 인물이 일치하는지 확인한다")
    k = 컷표읽기()
    배역 = 읽은.seq.get("인물")
    누구 = [이름 for 이름 in (k.감정누구(줄.get("감정자리")) or []) if k.아는이름(이름, 배역)]
    없는 = k.없는누구(누구, 시작인물, 배역)
    if 없는:
        이유.append(f"감정을 맡은 {' · '.join(없는)}이(가) 선택된 시작 그림의 인물에 없다")
    return 사람수, 이유


def 감정자리항목(seq, r, 그림폴더=None, 폴더=None, 읽은=None, 얼굴명시=False, 관문=False):
    """T28(그림 · 항목 「얼굴」) — 감정 토막마다 그 컷의 콘티 그림(읽은 표 — 관문 판 도구가 여는 그림 · 꾸러미가 굽는 그림)에서 얼굴 폭 ÷ 자를 상자 폭을 잰다(33).
    다인물 감정 컷은 손·몸 연기여도 확인한다. 그림·얼굴 검사를 명시하거나 판이 시작 그림 또는 끝 그림을 선택했을 때 검사하고, 얼굴 폭은 시작 그림에서만 잰다.
    얼굴 상자는 소수 좌표로 잰다(정수로 자르면 24.93%가 25%로 올라 통과한다 — 11-20 GPT 검수 다시1 GA6). 판정은 감정자리판정()(통과는 허용 목록)."""
    if not 틀둘(seq): return "미요청"
    읽은 = 읽은 or 열기(seq, 폴더, 그림폴더); 자리 = 감정자리컷(seq, 읽은)
    if 관문: 출처 = "관문"
    elif 얼굴명시 or 그림폴더: 출처 = "명시"
    elif 읽은.선택그림있음(): 출처 = "선택 그림"
    else: 출처 = "대기"
    그림검사중 = 출처 != "대기"
    대체이유 = {}
    토막들 = 감정토막들(읽은, 대체이유)
    if not 토막들 and not 대체이유: return 출처
    from functools import lru_cache
    from hashlib import sha256
    사본읽기 = lru_cache(maxsize=1)(그림읽기)  # 관문이 고정한 RGB 한 장만 보관한다.
    측정폭 = {}
    새편 = bool(읽은.편날짜 and 읽은.편날짜 >= 감정앵글부터)
    검출기 = {}   # 잴 그림이 있을 때만 검출기를 부른다(한 번)
    if 그림검사중:
        for cut, (대신잴줄, 이유) in 대체이유.items():
            if not 대신잴줄: r.더함("얼굴", cut, "확인", 이유)
    내림 = lambda w: int(w * 100) / 100   # 적는 값은 내려 적는다 — 아래선에 못 미친 값이 아래선으로 올라가 보이지 않게
    for cut, d, n, 여럿 in 토막들:
        앞 = f"{n}번째 토막 — " if 여럿 else ""
        대신잴줄, 원래이유 = 대체이유.get(cut, ((), None))
        대체 = id(d) in 대신잴줄
        if 대체: 앞 += f"{원래이유}. "
        탈 = 읽은.얼굴칸오류(d)
        if 탈:
            r.더함("얼굴", cut, "확인", f"{앞}{', '.join(탈)} 칸을 고친 뒤 감정 자리의 얼굴 폭을 확인한다")
            continue
        g = 읽은.토막그림(d)   # 그 토막이 쓰는 판의 콘티 그림(한 컷이 판을 둘 쓰면 판마다 — GB1)
        무엇 = 한칸(d["감정자리"])[:30] if _글있음(d.get("감정자리")) else 자리[cut]   # 그 토막의 감정자리 글(GB8)
        사람수, 인물이유 = 감정그림인물(읽은, d)
        여럿인물 = 사람수 is not None and 사람수 >= 2
        수동확인 = (여럿인물 or 대체) and 그림검사중
        수동이유 = f"이 컷에 {사람수}명이 나오므로 감정을 맡은 인물을 확인한다."
        if 감정부위(d) == "몸":
            if 그림검사중:
                안내 = 수동이유 if 여럿인물 else "손이나 몸으로 감정이 보이는지 확인한다."
                r.더함("얼굴", cut, "확인" if 수동확인 else "알림", f"{앞}감정 자리({무엇})는 「감정부위」에 「{한칸(d.get('감정부위'))[:16]}」를 적어 얼굴 폭을 재지 않았다. {안내}")
            continue
        무름 = "확인" if 새편 or 여럿인물 or 대체 else "알림"
        if g.경로 is None:
            if 그림검사중:
                안내 = 수동이유 if 여럿인물 else "시작 그림을 준비한 뒤 감정 담당자의 얼굴 폭을 확인한다."
                r.더함("얼굴", cut, "확인", f"{앞}감정 자리({무엇})의 시작 그림이 {'「시작그림」 칸에 적힌 자리에 없다' if g.어디서 == '칸' else '아직 없다'}. {안내}")
            continue
        if "탈" not in 검출기:
            try: _얼굴검출기(); 검출기["탈"] = None
            except Exception as e: 검출기["탈"] = str(e)
        if 검출기["탈"]: r.더함("얼굴", cut, 무름, f"{앞}얼굴 검출기를 못 불러 감정 자리의 얼굴 폭을 못 쟀다 — {검출기['탈']}"); continue
        try:
            rgb = 사본읽기(str(g.사본)) if g.사본 is not None else 그림읽기(g.경로)
            H0, W0 = rgb.shape[:2]
            영역, 창이유 = 감정상자(읽은, d, W0, H0)
            x0, y0, x1, y1 = 영역
            보이는 = rgb[y0:y1, x0:x1] if 영역 != (0, 0, W0, H0) else rgb
            # 사본은 내용으로 이름 붙인 불변 파일이다. 독립 검사 원본은 바뀔 수 있어 방금 읽은 화소를 비교한다.
            열쇠 = None
            if g.사본 is not None:
                열쇠 = (str(g.사본), 영역)
            elif len(토막들) > 1:
                화소 = 보이는.data
                열쇠 = (보이는.shape[:2], sha256(화소 if 화소.c_contiguous else 화소.tobytes()).digest())
            if 열쇠 not in 측정폭:
                상자들, 줄인 = 얼굴상자들(보이는, 소수=True)
                측정폭[열쇠] = [(f[2] - f[0]) / 줄인.shape[1] * 100 for f in 상자들]
            폭들 = 측정폭[열쇠]
        except Exception as e: r.더함("얼굴", cut, 무름, f"{앞}감정 자리의 얼굴 폭을 못 쟀다 — {e}"); continue
        이유 = 창이유 + 인물이유
        판값 = 읽은.판(d)
        주인 = 읽은.판주인(판값)
        if 주인 != cut:
            이유.append(f"이 토막은 컷 {주인}의 판({판값})을 이어 쓴다")
        if 대체: 이유.append("대신 다른 토막을 쟀으므로 감정을 맡은 사람의 얼굴인지 확인한다")
        등급, 글 = 감정자리판정(폭들, y1 - y0 > x1 - x0, 새편 or 대체, 사람수, 이유, 걸림없음=bool(창이유 or 인물이유 or 대체))
        r.더함("얼굴", cut, 등급, f"{앞}{글} · {g.경로.name}", 그림=str(g.경로), 상자=[round(x0, 2), round(y0, 2), round(x1 - x0, 2), round(y1 - y0, 2)],
               **({"얼굴폭": 내림(max(폭들)), "얼굴폭들": [내림(w) for w in 폭들]} if 폭들 else {}))
    return 출처


def 색감잰값(rgb):
    """화면 전체의 색감 잣대(색감이름.json 「잣대뜻」) — 긴 변 256px 안팎으로 솎아 sRGB → CIE Lab(D65)으로 잰다."""
    np = _np()
    a = np.asarray(rgb)[..., :3]
    s = max(1, int(max(a.shape[:2]) / 256))
    a = a[::s, ::s].astype(float).reshape(-1, 3) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = lin @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    L = 116 * f[:, 1] - 16; A = 500 * (f[:, 0] - f[:, 1]); B = 200 * (f[:, 1] - f[:, 2])
    p2, p5, p30, p50, p70, p95 = (float(x) for x in np.percentile(L, [2, 5, 30, 50, 70, 95]))
    밝은 = L >= p70; 어두운 = L <= p30
    return dict(검정=round(p2, 1), 밝음=round(p50, 1), 대비=round(p95 - p5, 1), 채도=round(float(np.hypot(A, B).mean()), 1),
                따뜻함=round(float(B.mean()), 1), 나눔=round(float(B[밝은].mean() - B[어두운].mean()), 1) if 밝은.any() and 어두운.any() else 0.0)


# 문턱(잠정 — 색감이름.json 「잣대뜻」 「문턱」): 견본 그림과 첫 세 편의 값으로 다시 정한다. 그때까지 「확인」은 눈으로 볼 자리를 알리는 데만 쓴다.
색감튐 = dict(밝음=20.0, 검정=10.0, 따뜻함=10.0, 채도비=1.8)      # 같은 장면 컷끼리 — 클로즈업과 넓은 컷의 밝기 차는 넘기게 넉넉히
색감벗어남 = dict(밝음=8.0, 검정=6.0, 따뜻함=6.0, 채도비=1.33)    # 받은 영상 가운데 장 ↔ 그 컷의 시작 그림(현장 노트 higgsfield 「클립마다 색이 정지컷보다 어둡고 조금씩 다르다」)


def 색감차(값, 기준, 문턱):
    """두 잰값의 차 가운데 문턱을 넘은 것 → [글]."""
    out = []
    for k in ("밝음", "검정", "따뜻함"):
        d = 값[k] - 기준[k]
        if abs(d) > 문턱[k]: out.append(f"{k} {d:+.1f}")
    c1, c0 = max(값["채도"], 4.0), max(기준["채도"], 4.0)   # 거의 무채색끼리는 비를 보지 않는다
    if max(c1 / c0, c0 / c1) > 문턱["채도비"]: out.append(f"채도 {값['채도']:.1f} 대 {기준['채도']:.1f}")
    return out


def 색감항목(seq, r, 그림폴더=None, 영상=None, 받음=None, 앞="", 폴더=None):
    """틀 2 — 컷마다 화면 전체의 색감 값(검정 · 밝음 · 대비 · 채도 · 따뜻함 · 나눔)을 재어 적고(알림), 같은 장면에서 크게 튀는 컷과
    받은 영상이 시작 그림의 색감에서 크게 벗어난 컷을 「확인」으로 낸다(T22 · 51). 문턱은 잠정이다(위 색감튐 · 색감벗어남)."""
    if not 틀둘(seq): return
    np = _np(); det = [d for d in seq.get("detail", []) if isinstance(d, dict) and d.get("cut")]
    줄 = 고른색감(seq); 잰 = {}; 읽은 = 열기(seq, 폴더, 그림폴더)
    for d in det:
        cut = d["cut"]
        try:
            if 영상 is not None:
                t = 컷시각(d, "t") + 컷시각(d, "dur") / 2; rgb = 한장(영상, t); 어디 = f"최종 {t:.1f}s"
            elif 받음 is not None:
                clip = Path(받음) / f"{앞}{컷표읽기().판파일(d)}.mp4"
                if not clip.exists(): r.더함("색감", cut, "확인", f"받은 판 없음: {clip.name}"); continue
                a, b = 컷구간(d); t = (a + b) / 2; rgb = 한장(clip, t); 어디 = f"{clip.name} {t:.1f}s"
            else:
                p, 탈 = 잴콘티그림(읽은, cut, d)
                if not p: r.더함("색감", cut, "확인", 탈); continue
                rgb = 그림읽기(p); 어디 = p.name
            값 = 색감잰값(rgb)
        except Exception as e:
            r.더함("색감", cut, "확인", f"색감 값을 못 쟀다 — {e}"); continue
        잰[cut] = 값
        r.더함("색감", cut, "알림", " · ".join(f"{k} {v:g}" for k, v in 값.items()) + f" · {어디}", **값)
        # 받은 영상 ↔ 그 컷의 시작 그림(읽은 표의 콘티 그림 — 칸에 적은 그림 · 목록이면 첫 장 · ~)
        if 받음 is None or 폴더 is None:
            continue
        sp = 읽은.토막그림(d).경로   # 그 토막이 쓰는 판의 시작 그림(GB7)
        if sp is None:
            continue
        try:
            차 = 색감차(값, 색감잰값(그림읽기(sp)), 색감벗어남)
            if 차: r.더함("색감", cut, "확인", f"받은 영상이 시작 그림({sp.name})의 색감에서 벗어났다 — {' · '.join(차)}. 영상 지시문 LOOK 줄"
                           f"{'에 색감 「' + 줄['이름'] + '」의 영상뼈대가 있는지' if 줄 else ''} 보고, 튀면 후보정하지 말고 그 판을 다시 뽑는다(51)")
        except Exception as e:
            r.더함("색감", cut, "확인", f"시작 그림 색감을 못 쟀다 — {e}")
    # 같은 장면 안에서 튀는 컷 — 셋 이상이면 가운데값과, 둘이면 서로 견준다
    장면별 = {}
    for d in det:
        if d["cut"] in 잰 and isinstance(d.get("장면"), str): 장면별.setdefault(d["장면"], []).append(d["cut"])
    for 이름, 컷들 in 장면별.items():
        if len(컷들) < 2: continue
        if len(컷들) == 2:
            차 = 색감차(잰[컷들[1]], 잰[컷들[0]], 색감튐)
            if 차: r.더함("색감", f"{컷들[0]} · {컷들[1]}", "확인", f"같은 장면 「{이름}」의 두 컷 색감이 다르다 — {' · '.join(차)}. 한 편은 한 세계 — 튀는 컷은 같은 빛 · 색감 줄로 다시 뽑는다(51)")
            continue
        기준 = {k: float(np.median([잰[c][k] for c in 컷들])) for k in ("밝음", "검정", "따뜻함", "채도")}
        for c in 컷들:
            차 = 색감차(잰[c], 기준, 색감튐)
            if 차: r.더함("색감", c, "확인", f"같은 장면 「{이름}」의 다른 컷과 색감이 튄다(장면 가운데값과) — {' · '.join(차)}. 튀는 컷은 같은 빛 · 색감 줄로 다시 뽑는다(51)")
    if 잰:
        가운데 = {k: round(float(np.median([v[k] for v in 잰.values()])), 1) for k in ("검정", "밝음", "대비", "채도", "따뜻함", "나눔")}
        방향 = (" — 색감 「" + 줄["이름"] + "」 방향: " + " · ".join(f"{k} {v}" for k, v in (줄.get("방향") or {}).items())) if 줄 else " — 색감을 고르지 않은 편"
        r.더함("색감", "편", "알림", "편 가운데값 " + " · ".join(f"{k} {v:g}" for k, v in 가운데.items()) + 방향 + "(문턱은 견본 · 첫 세 편 값으로 정한다)", **가운데)
