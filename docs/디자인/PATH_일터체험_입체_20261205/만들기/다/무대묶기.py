# -*- coding: utf-8 -*-
"""「다 · 일터 미니어처」 첫 화면 큰 무대를 클립 · 스틸 · manifest.json · 확인 그림으로 묶는다(2026-12-05, 12-06 여섯째 굽기에 고침).

  python -X utf8 무대묶기.py --res <결과 폴더> [--crf 16]
결과 폴더 안 frames/hero-<일터>/####.png · report.json 을 읽는다(무대.py가 쓴 것).
그래픽카드를 쓰지 않는다(ffmpeg과 Pillow만).
쓰는 것: s1-<일터>.mp4 · s1-<일터>-idle.jpg · s1-<일터>-end.jpg(열린 넷),
manifest.json(s1만 새로 쓰고 s2~s4는 있던 것을 둔다), check-stage.png, frames/_check/(stage-check.json · 일 순간 띠 act-<일터>.png).
12-05 셋째 맹검 뒤: 큰 무대에 글이 없고(받침 앞면은 일터 색 띠), 곧 열릴 두 방은 고르는 줄에 두지 않는다.
12-06 넷째 맹검 뒤: 작은 방은 화면이 쓰는 창(VIEW, manifest의 roster.view) 가장자리 8화소 안에서 그림자 알파를 0으로 줄이고
(feather_view), 받침 앞면의 굵은 일터 색 띠를 잰다. check-roster-small.png는 화면에 실제로 쓰이는 크기(70~90px)에서
네 방이 색과 생김새로 갈리는지 보는 그림이다.
12-06 다섯째 맹검 뒤 여섯째 굽기: 화면이 고르는 칸 그림을 큰 무대의 쉬는 모습과 끝 모습에서 방 상자(rect)로 잘라 쓰게 되어
작은 방은 묶지 않고 manifest에서 roster를 뺐다(작은 방 함수는 남겨 두되 main에서 부르지 않는다). 큰 무대 받침 앞면의 띠를 빼서
띠 대신 받침이 민무늬인지 잰다(base_check). 바탕은 #f7f7f4(PAGE)이고, 무대.py가 둘레에 더 구운 화소(report.json의 overscan)를
잘라 1600×1200으로 묶는다. 스틸과 PNG의 네 귀퉁이 화소와 가장자리 띠 평균이 바탕색 ±2, 풀어낸 클립 첫 · 끝 프레임이 ±3 안인지 잰다.
check-stage.png의 아래 두 줄은 칸에 쓰일 모양(쉬는 모습과 끝 모습을 방 상자로 자른 것)이다.
12-06 여섯째 맹검 뒤 일곱째 굽기: 바닥 빛 점이 없어지고 몽글이 다섯 자리를 걸어 지난다. 클립 길이는 report.json의 n(163프레임)이고,
manifest hero[id].dots는 키 이름을 그대로 두고 값을 몽글이 각 자리에 닿는 때(초, report.json walk.arrive)로 바꾼다(화면이 이 때에 맞춰
오른쪽 다섯 장면을 하나씩 켠다). act.t는 일의 순간 그대로다. 걸음은 frames/_check/walk-<일터>.png(쉬는 모습, 걷는 중간, 자리마다 선 모습,
끝 모습에서 몽글 둘레를 잘라 키운 띠)로 본다. 고르는 칸은 고름물건.py가 구운 물건(p-<id>.png, p-<id>-lit.png)이 결과 폴더에 있으면
manifest s1.picks로 적고, check-stage.png 아래 줄에 줄 바탕 위 물건(쉼, 고른 모습)을 보인다.
"""
import argparse, json, os, subprocess, importlib.util
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('bundle_grid', os.path.join(HERE, '묶기.py'))
K = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(K)

OPEN4 = ['hotel-front', 'trade-office', 'care-home', 'duty-free']
ORDER = OPEN4          # 고르는 줄(12-05 셋째 맹검 뒤 곧 열릴 두 방은 줄에 두지 않는다)
NAMES = {'hotel-front': '호텔 프런트', 'trade-office': '해외영업과 무역', 'care-home': '요양보호사', 'duty-free': '면세점 판매',
         'medical-coordinator': '의료 코디네이터', 'customer-care': '고객상담'}
SOUNDS = {'bell', 'thud', 'stamp', 'scan', 'page'}
W, H = 1600, 1200
FPS = 30
PNG_LIMIT = 250 * 1024
PAGE_HEX = '#f7f7f4'                                  # 큰 무대 바탕(12-06 여섯째 굽기부터. 그 전 #f2ede4)
PAGE = np.array([int(PAGE_HEX[i:i + 2], 16) for i in (1, 3, 5)], float)
JPG_LIMIT = 300 * 1024                                # 스틸 한 장 상한
JPG_QUALITY = (92, 91, 90, 89, 88)                    # 이 차례로 상한 안에 드는 가장 높은 품질(색 솎음 없는 4:4:4)
EDGE_TOL, CLIP_TOL = 2.0, 3.0                         # 바탕색과의 차 상한: 스틸 · PNG(귀퉁이 화소와 가장자리 띠 평균), 풀어낸 클립


def font(px):
    try: return ImageFont.truetype(K.FONT, px)
    except Exception: return ImageFont.load_default()


# ───────────── 큰 무대 ─────────────
def crop_box(rep):
    """무대.py가 둘레에 더 구운 화소(report.json overscan = [가로, 세로])를 잘라 낼 상자. 없으면 그림 전체."""
    mx, my = (rep.get('overscan') or [0, 0])
    return (mx, my, mx + W, my + H)


def frame_rgb(d, f, rep, as_array=True):
    """프레임 PNG를 둘레를 잘라 1600×1200 RGB로."""
    im = Image.open(os.path.join(d, f'{f:04d}.png')).convert('RGB')
    if im.size != (W, H): im = im.crop(crop_box(rep))
    if im.size != (W, H): raise SystemExit(f'{d}/{f:04d}.png: 잘라도 {im.size}')
    return np.asarray(im, dtype=float) if as_array else im


def still_jpg(im, out):
    """스틸 JPEG: 색을 솎지 않은(4:4:4) 품질 JPG_QUALITY 차례로, 한 장 JPG_LIMIT 안에 드는 가장 높은 품질."""
    for q in JPG_QUALITY:
        im.save(out, 'JPEG', quality=q, subsampling=0, optimize=True)
        if os.path.getsize(out) <= JPG_LIMIT: return {'quality': q, 'bytes': os.path.getsize(out)}
    raise SystemExit(f'{out}: 품질 {JPG_QUALITY[-1]}에서도 {JPG_LIMIT // 1024}KB를 넘는다')


def corners(a, k=1):
    """네 귀퉁이(왼위, 오른위, 왼아래, 오른아래)의 k×k 평균 색."""
    return {n: [round(float(v), 1) for v in a[ys, xs].reshape(-1, 3).mean(0)]
            for n, ys, xs in (('왼위', slice(0, k), slice(0, k)), ('오른위', slice(0, k), slice(-k, None)),
                              ('왼아래', slice(-k, None), slice(0, k)), ('오른아래', slice(-k, None), slice(-k, None)))}


def page_check(a, tol):
    """바탕색 맞춤: 네 귀퉁이 화소(1×1)와 가장자리 4화소 띠 평균이 바탕색 ±tol 안인가. 띠에서 가장 먼 화소도 적는다."""
    c1 = corners(a, 1); bands = {'위': a[:4], '아래': a[-4:], '왼': a[:, :4], '오른': a[:, -4:]}
    bm = {k: [round(float(v), 1) for v in b.reshape(-1, 3).mean(0)] for k, b in bands.items()}
    cdev = max(float(np.abs(np.array(v) - PAGE).max()) for v in c1.values())
    bdev = max(float(np.abs(np.array(v) - PAGE).max()) for v in bm.values())
    pdev = max(float(np.abs(b.reshape(-1, 3) - PAGE).max()) for b in bands.values())
    return {'corners': c1, 'bands': bm, 'cornerDev': round(cdev, 1), 'bandDev': round(bdev, 2), 'pixelDev': round(pdev, 1),
            'ok': cdev <= tol and bdev <= tol, 'tol': tol}


def decode(mp4, first=None, last=None, w=W, h=H):
    """클립을 RGB 프레임 배열로 푼다(bt709, 좁은 범위). first/last는 프레임 번호 범위.
    ffmpeg 기본 변환은 YUV를 RGB로 되돌릴 때 반올림 없이 깎아 그림 전체가 1단계 남짓 어두워진다(압축 없이 4:2:0 왕복만 해도
    채널마다 -0.9~-1.3). 브라우저처럼 정확히 되돌려야 스틸과 클립 첫 프레임의 차를 제대로 잰다(같은 왕복이 0.5 안팎, 치우침 0.2 아래)."""
    vf = []
    if first is not None: vf.append(f'select=between(n\\,{first}\\,{last})')
    vf.append('scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int+bitexact,format=rgb24')
    # ffmpeg 9에는 -vsync가 없다(-fps_mode passthrough가 같은 일을 한다)
    cmd = ['ffmpeg', '-v', 'error', '-i', mp4, '-vf', ','.join(vf), '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)


def static_from(d, n):
    """끝에서부터 같은 그림이 이어지는 첫 프레임 번호(그 뒤 프레임은 모두 화소까지 같다)."""
    last = np.asarray(Image.open(os.path.join(d, f'{n - 1:04d}.png')).convert('RGB')); s = n - 1
    while s > 0 and np.array_equal(np.asarray(Image.open(os.path.join(d, f'{s - 1:04d}.png')).convert('RGB')), last): s -= 1
    return s


def encode_still_tail(src_dir, out, crf, n, freeze_q=14, first_q=12, crop=None):
    """묶기.py encode와 같은 색 꼬리표로 굽되, 끝에 멈춘 구간이 클립을 풀어도 화소까지 같게 한다.
    x264는 같은 그림이 이어져도 프레임마다 조금씩 더 다듬어(B 프레임이 끼면 더) 멈춘 끝이 3~8단계씩 일렁인다(12-05 호텔 클립 실측).
    B 프레임을 끄고, 멈춘 첫 프레임은 고운 양자화(q 14)로, 그 뒤는 q 51로 묶으면 잔차가 0이 되어 디코더가 앞 그림을 그대로 되풀이한다.
    첫 프레임도 고운 양자화(q 12)로 묶어 스틸에서 클립으로 넘어갈 때의 차를 줄인다(호텔 실측: PNG와 클립 첫 프레임 평균 차 0.75 → 0.53,
    움직이기 전 프레임들도 첫 프레임과 화소까지 같아진다. 클립은 300KB 남짓 커진다).
    crop = (x, y, 너비, 높이)를 주면 둘레에 더 구운 화소를 잘라 묶는다(12-06 여섯째 굽기)."""
    s = static_from(src_dir, n)
    zs = [f'0,0,q={first_q}'] if first_q and s > 0 else []
    if s < n - 1: zs += [f'{s},{s},q={freeze_q}'] + ([f'{s + 1},{n - 1},q=51'] if s + 1 <= n - 1 else [])
    xp = ('zones=' + '/'.join(zs)) if zs else ''
    cmd = ['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', os.path.join(src_dir, '%04d.png'),
           '-vf', (f'crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]},' if crop and (crop[0] or crop[1]) else '') + 'scale=out_color_matrix=bt709:out_range=tv',
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', str(crf),
           '-preset', 'slow', '-bf', '0'] + (['-x264-params', xp] if xp else []) + [
           '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', out]
    subprocess.run(cmd, check=True)
    return os.path.getsize(out), s


def lum(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def edge_check(png):
    """가장자리 4화소 띠의 평균 색과 바탕색(#f2ede4)에서 가장 먼 화소의 차."""
    im = np.asarray(Image.open(png).convert('RGB'), dtype=float)
    bands = {'위': im[:4], '아래': im[-4:], '왼': im[:, :4], '오른': im[:, -4:]}
    out = {k: [round(float(v), 1) for v in b.reshape(-1, 3).mean(0)] for k, b in bands.items()}
    worst = max(float(np.abs(b.reshape(-1, 3) - PAGE).max()) for b in bands.values())
    meanDev = max(float(np.abs(np.array(v) - PAGE).max()) for v in out.values())
    return {'bands': out, 'meanDev': round(meanDev, 2), 'pixelDev': round(worst, 1)}


def srgb_lab(rgb):
    c = np.asarray(rgb, float) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M_ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = M_ @ c / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])


def band_check(png, band, out=None):
    """받침 앞면 색 띠: 화면에 비친 평행사변형(무대.py band_box)의 안쪽(길이 양끝 5%, 높이 위아래 25%를 뺀 곳) 평균 색과
    목표 색의 차(ΔE76), 띠 바로 위 · 아래 받침 면의 색, 가운데에서 잰 화소 길이 · 높이. out을 주면 띠 둘레를 두 배로 키워 저장한다.
    큰 무대(1600×1200 RGB)와 작은 방(720×600 RGBA, 페이지 바탕 위에 얹어 잰다) 둘 다 그림 크기로 잰다."""
    src = Image.open(png)
    if src.mode == 'RGBA':
        bg = Image.new('RGBA', src.size, tuple(int(v) for v in PAGE) + (255,)); bg.alpha_composite(src); src = bg
    im = src.convert('RGB'); a = np.asarray(im, dtype=float); Wi, Hi = im.size
    lb, rb, rt, lt = [(u * Wi, v * Hi) for u, v in band['quad']]
    def lerp(p, q, t): return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    def poly(s0, s1, t0, t1):
        return [lerp(lerp(lb, rb, s), lerp(lt, rt, s), t) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))]
    def mean_in(pts):
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).polygon(pts, fill=255); k = np.asarray(m) > 0
        return a[k].mean(0), int(k.sum())
    rgb, n_in = mean_in(poly(0.05, 0.95, 0.25, 0.75))
    above, _ = mean_in(poly(0.05, 0.95, 1.6, 2.6)); below, _ = mean_in(poly(0.05, 0.95, -1.6, -0.6))
    tgt = [int(band['hex'][i:i + 2], 16) for i in (1, 3, 5)]
    dE = float(np.linalg.norm(srgb_lab(rgb) - srgb_lab(tgt)))
    if out:
        xs = [p[0] for p in (lb, rb, rt, lt)]; ys = [p[1] for p in (lb, rb, rt, lt)]
        box = (int(min(xs)) - 20, int(min(ys)) - 30, int(max(xs)) + 20, int(max(ys)) + 30)
        c = im.crop(box); c.resize((c.width * 2, c.height * 2), Image.LANCZOS).save(out)
    return {'rgb': [round(float(v), 1) for v in rgb], 'hex': '#%02X%02X%02X' % tuple(int(round(v)) for v in rgb), 'target': band['hex'],
            'dE76': round(dE, 1), 'pixels': n_in, 'px': band['px'],
            'baseAbove': [round(float(v), 1) for v in above], 'baseBelow': [round(float(v), 1) for v in below]}


def base_check(a, base):
    """받침 앞면이 민무늬인가: 옛 색 띠 자리(무대.py base_patch의 평행사변형, 길이 양끝 5% · 높이 위아래 25%를 뺀 안쪽) 평균 색과
    그 바로 위 · 아래 받침 면 평균 색의 차(ΔE76). 띠가 없으면 1 안팎이다(빛이 위에서 아래로 조금씩 바뀌는 몫)."""
    lb, rb, rt, lt = [(u * W, v * H) for u, v in base['quad']]
    def lerp(p, q, t): return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    def poly(s0, s1, t0, t1): return [lerp(lerp(lb, rb, s), lerp(lt, rt, s), t) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))]
    def mean_in(pts):
        m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(pts, fill=255); k = np.asarray(m) > 0
        return a[k].mean(0)
    inner = mean_in(poly(0.05, 0.95, 0.25, 0.75)); above = mean_in(poly(0.05, 0.95, 1.6, 2.6)); below = mean_in(poly(0.05, 0.95, -1.6, -0.6))
    ring = (above + below) / 2
    return {'inner': [round(float(v), 1) for v in inner], 'around': [round(float(v), 1) for v in ring],
            'dE76': round(float(np.linalg.norm(srgb_lab(inner) - srgb_lab(ring))), 2)}


def act_strip(d, rep, out):
    """일이 내려앉는 프레임 앞뒤(-4 ~ +4)의 물체 자리를 잘라 네 배로 이어 붙인다. 눈으로 내려앉는 프레임을 확인한다."""
    t = rep['act']['frame']; x, y, w, h = rep['actBox']; n = int(rep.get('n') or 72)
    cx, cy = (x + w / 2) * W, (y + h / 2) * H; half = max(w * W, h * H) / 2 + 36
    box = (int(cx - half), int(cy - half), int(cx + half), int(cy + half)); sz = box[2] - box[0]
    k = max(1, 220 // sz + 1); tiles = []
    for f in range(max(0, t - 4), min(n - 1, t + 4) + 1):
        c = frame_rgb(d, f, rep, as_array=False).crop(box).resize((sz * k, sz * k), Image.LANCZOS)
        tl = Image.new('RGB', (c.width, c.height + 30), (36, 36, 40)); tl.paste(c, (0, 30))
        ImageDraw.Draw(tl).text((6, 4), f'{f}' + (' ←' if f == t else ''), fill=(240, 240, 240), font=font(20)); tiles.append(tl)
    sheet = Image.new('RGB', (sum(t_.width + 6 for t_ in tiles), tiles[0].height), (20, 20, 22)); xx = 0
    for t_ in tiles: sheet.paste(t_, (xx, 0)); xx += t_.width + 6
    sheet.save(out)


def walk_frames(rep):
    """걸음 띠에 보일 프레임: 쉬는 모습(0), 자리마다 3/4으로 선 프레임(walk.spots[].f), 그 사이 다리마다 걷는 한가운데, 끝 모습."""
    wk = rep['walk']; n = int(rep['n']); fs = [0]
    stand = [s['f'] for s in wk['spots']]
    for L_ in wk.get('legs') or []: fs.append((L_['dep'] + L_['arr']) // 2)
    fs += stand[1:] + [n - 1]
    return sorted(set(fs)), set(stand)


def walk_strip(d, rep, out):
    """몽글 둘레(report.json walk.track의 프레임마다 화면 상자)를 잘라 높이 240으로 키워 이어 붙인다. 위에 프레임과 초, 선 프레임은 「섬」."""
    wk = rep['walk']; track = wk['track']; fs, stand = walk_frames(rep); tiles = []
    for f in fs:
        x0, y0, x1, y1 = track[f] if isinstance(track, list) else track[str(f)]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; half = max(x1 - x0, y1 - y0) / 2 + 40
        box = (int(cx - half), int(cy - half), int(cx + half), int(cy + half))
        c = frame_rgb(d, f, rep, as_array=False).crop(box); c = c.resize((240, 240), Image.LANCZOS)
        tl = Image.new('RGB', (240, 270), (36, 36, 40)); tl.paste(c, (0, 30))
        ImageDraw.Draw(tl).text((6, 5), f'{f} · {f / FPS:.2f}초' + (' 섬' if f in stand else ''), fill=(240, 240, 240), font=font(18))
        tiles.append(tl)
    cols = 6; rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * 246, rows * 276), (20, 20, 22))
    for i, t_ in enumerate(tiles): sheet.paste(t_, ((i % cols) * 246, (i // cols) * 276))
    sheet.save(out)
    return fs


def hero(res, job, crf, ck):
    d = os.path.join(res, 'frames', f'hero-{job}')
    rep = json.load(open(os.path.join(d, 'report.json'), encoding='utf-8'))
    N_ = int(rep.get('n') or 72)          # 12-06 일곱째 굽기부터 일터마다 클립 길이(무대_방.clip_len)를 report.json에 적는다
    fs = sorted(f for f in os.listdir(d) if f.endswith('.png')); n = len(fs)
    if fs != [f'{i:04d}.png' for i in range(N_)]: raise SystemExit(f'{job}: 프레임이 {N_}장이 아니다({n})')
    clip, idle, end = f's1-{job}.mp4', f's1-{job}-idle.jpg', f's1-{job}-end.jpg'
    cb = crop_box(rep)
    size, still_from = encode_still_tail(d, os.path.join(res, clip), crf, n, crop=(cb[0], cb[1], W, H))
    if n - still_from < 8: raise SystemExit(f'{job}: 끝에 멈춘 프레임이 {n - still_from}장뿐이다(8장 넘게 멈춰야 한다)')
    png0, png1 = frame_rgb(d, 0, rep), frame_rgb(d, n - 1, rep)
    j0 = still_jpg(Image.fromarray(png0.astype(np.uint8)), os.path.join(res, idle))
    j1 = still_jpg(Image.fromarray(png1.astype(np.uint8)), os.path.join(res, end))
    # 끝 여덟 장이 화소까지 같은가(프레임 그림과 풀어낸 클립 둘 다)
    pngs = [frame_rgb(d, f, rep) for f in range(n - 8, n)]
    tailPng = all(np.array_equal(pngs[0], p) for p in pngs[1:])
    dec = decode(os.path.join(res, clip), n - 8, n - 1)
    tailClip = len(dec) == 8 and all(np.array_equal(dec[0], p) for p in dec[1:])
    first = decode(os.path.join(res, clip), 0, 0)[0].astype(float); last = dec[-1].astype(float)
    still0 = np.asarray(Image.open(os.path.join(res, idle)).convert('RGB'), dtype=float)
    still1 = np.asarray(Image.open(os.path.join(res, end)).convert('RGB'), dtype=float)
    firstVsIdle = [round(float(np.abs(first - still0).mean()), 3), int(np.abs(first - still0).max())]   # 풀어낸 클립 첫 프레임 대 쉬는 모습 JPEG
    firstVsPng = [round(float(np.abs(first - png0).mean()), 3), int(np.abs(first - png0).max())]       # 풀어낸 클립 첫 프레임 대 구운 PNG
    lastVsEnd = [round(float(np.abs(last - still1).mean()), 3), int(np.abs(last - still1).max())]
    # 큰 무대에는 글도 띠도 없다(12-05 셋째 맹검 손글씨 이름판, 12-06 다섯째 맹검 색 띠를 뺐다)
    if rep.get('glyphs') or rep.get('glyphsEnd'): raise SystemExit(f'{job}: 큰 무대에 글(손글씨 판)이 남아 있다')
    if rep.get('band') or rep.get('bandEnd'): raise SystemExit(f'{job}: 큰 무대 받침에 색 띠가 남아 있다')
    page = {'pngIdle': page_check(png0, EDGE_TOL), 'pngEnd': page_check(png1, EDGE_TOL),
            'jpgIdle': page_check(still0, EDGE_TOL), 'jpgEnd': page_check(still1, EDGE_TOL),
            'clipFirst': page_check(first, CLIP_TOL), 'clipLast': page_check(last, CLIP_TOL)}
    bad = [k for k, v in page.items() if not v['ok']]
    if bad: raise SystemExit(f'{job}: 바탕색이 맞지 않는다 {bad} ' + json.dumps({k: (page[k]['cornerDev'], page[k]['bandDev']) for k in bad}, ensure_ascii=False))
    # 12-06 일곱째 굽기: 바닥 빛 점 대신 몽글이 다섯 자리를 걷는다. dots는 몽글이 각 자리에 닿는 때(초)다
    wk = rep.get('walk') or {}
    if len(wk.get('arrive') or []) != 5: raise SystemExit(f'{job}: report.json에 몽글이 다섯 자리에 닿는 때(walk.arrive)가 없다')
    if wk['arrive'][-1] * FPS > n - 1: raise SystemExit(f'{job}: 다섯째 자리에 닿는 때 {wk["arrive"][-1]}초가 클립({n}프레임) 밖이다')
    if (wk.get('gapMin') or {}).get('cm', 1.0) <= 0: raise SystemExit(f'{job}: 몽글이 살림을 뚫는다 {wk["gapMin"]}')
    walked = walk_strip(d, rep, os.path.join(ck, f'walk-{job}.png'))
    act_strip(d, rep, os.path.join(ck, f'act-{job}.png'))
    times = [json.loads(l) for l in open(os.path.join(d, 'frames.jsonl'), encoding='utf-8')] if os.path.exists(os.path.join(d, 'frames.jsonl')) else []
    baked = [t_ for t_ in times if t_.get('how') == '굽기' and t_.get('scale') == 100]
    sec = {}
    for t_ in baked: sec[t_['f']] = t_['sec']   # 이어 구운 프레임은 마지막 기록만
    check = {'job': job, 'clipBytes': size, 'stillFrom': still_from, 'idle': j0, 'end': j1,
             'tailPngSame': tailPng, 'tailClipSame': tailClip, 'firstVsIdle': firstVsIdle, 'firstVsPng': firstVsPng, 'lastVsEnd': lastVsEnd,
             'page': page, 'baseIdle': base_check(png0, rep['base']), 'baseEnd': base_check(png1, rep['baseEnd']), 'n': n,
             'walk': {'arrive': wk['arrive'], 'arriveF': wk.get('arriveF'), 'H_cm': wk.get('H_cm'), 'speed': wk.get('speed'),
                      'px': [s['px'] for s in wk['spots']], 'seenBody': [s['seenBody'] for s in wk['spots']], 'seenEyes': [s['seenEyes'] for s in wk['spots']],
                      'gapMin': wk.get('gapMin'), 'edgeMin': wk.get('edgeMin'), 'turns': wk.get('turns'), 'rollMax': wk.get('rollMax'),
                      'bobMaxFrac': wk.get('bobMaxFrac'), 'leanMax': wk.get('leanMax'), 'stripFrames': walked},
             'craneFit': rep.get('craneFit'), 'act': rep['act'], 'rect': rep['rect'], 'endRect': rep['endRect'],
             'render': rep.get('render'), 'overscan': rep.get('overscan'), 'bakedFrames': len(sec), 'bakeSeconds': round(sum(sec.values()), 1)}
    entry = {'idle': idle, 'clip': clip, 'end': end, 'rect': rep['rect'],
             'dots': [round(float(t_), 2) for t_ in wk['arrive']], 'act': {'t': rep['act']['t'], 'sound': rep['act']['sound']}}
    assert entry['act']['sound'] in SOUNDS
    return entry, check


# ───────────── 고르는 줄의 작은 방 ─────────────
# 화면(index.html)이 작은 방 그림에서 칸에 보이는 창(화소 x, y, 너비, 높이). manifest의 roster.view로 적는다
VIEW = [44, 36, 616, 532]
VIEW_ZERO = 8      # 창 가장자리에서 이만큼 안쪽까지는 그림자 알파 0
VIEW_RAMP = 12     # 그 안쪽 이 폭에서 smoothstep으로 원래 알파까지 올린다(방 상자는 창 가장자리에서 19화소 넘게 안쪽이다)


def view_dist(h, w):
    """화소마다 창 가장자리까지의 거리(창 안은 0부터, 창 밖은 음수). 창 테두리 줄 위가 0이다."""
    vx, vy, vw, vh = VIEW
    yy, xx = np.mgrid[0:h, 0:w]
    return np.minimum(np.minimum(xx - vx, vx + vw - 1 - xx), np.minimum(yy - vy, vy + vh - 1 - yy)).astype(float)


def view_alpha(alpha):
    """창 테두리 줄 위의 알파 최댓값, 창 밖(칸에 보이지 않는 곳)의 최댓값, 창 가장자리 8화소 띠 안(테두리와 창 밖 포함)의 최댓값."""
    d = view_dist(*alpha.shape)
    return {'borderMax': int(alpha[d == 0].max()), 'outsideMax': int(alpha[d < 0].max()), 'zeroBandMax': int(alpha[d < VIEW_ZERO].max())}


def feather_view(a, src):
    """12-06 넷째 맹검 「투명 배경 마감 없이 네모난 크림색 배경째로 얹혀 … 사각 테두리 얼룩」 뒤: 그림자 받이(탁자)에 진 옅은 그림자가
    화면이 쓰는 창 가장자리까지 번져 있어(창 테두리 알파 쉼 20, 불 켬 37~41. 불 켬의 몫은 무대.py 빛 연결로 없앴고, 왼쪽 테두리 20,
    아래 10 남짓이 남는다) 칸이 자르면 곧은 테두리가 생겼다.
    창 밖과 창 가장자리 8화소 안은 알파 0, 그 안쪽 12화소에서 smoothstep으로 원래 알파까지 올린다. 방(알파 200 이상을 2화소 넓힌 곳)은
    그대로 두므로 받침 밑에 닿는 그림자는 남는다. 방이 0으로 깎는 띠에 닿으면 멈춘다."""
    from scipy import ndimage
    h, w = a.shape[:2]; d = view_dist(h, w)
    room = a[..., 3] >= 200
    if (room & (d < VIEW_ZERO + 2)).any(): raise SystemExit(f'{src}: 방이 창 가장자리 {VIEW_ZERO + 2}화소 안에 있다')
    t = np.clip((d - VIEW_ZERO) / VIEW_RAMP, 0.0, 1.0); k = t * t * (3 - 2 * t)
    k = np.maximum(k, ndimage.binary_dilation(room, iterations=2).astype(float))
    out = a.copy(); out[..., 3] = np.round(a[..., 3].astype(float) * k).astype(np.uint8)
    return out, view_alpha(a[..., 3])


def small_png(src, out):
    """투명 바탕 RGBA를 250KB 아래로. 창 가장자리의 그림자를 0까지 줄이고(feather_view), 먼저 그대로(완전 투명 화소의 색만 0으로)
    저장해 보고, 넘으면 색만 반올림하고, 그래도 넘으면 팔레트(투명도 포함)로 줄인다. 재기는 저장한 파일을 다시 읽어 한다."""
    a, before = feather_view(np.asarray(Image.open(src).convert('RGBA')), src); a[a[..., 3] == 0] = 0
    im = Image.fromarray(a, 'RGBA')
    im.save(out, optimize=True)
    def edge():
        b = np.asarray(Image.open(out).convert('RGBA'))[..., 3]
        after = view_alpha(b)
        if after['zeroBandMax'] > 0: raise SystemExit(f'{out}: 창 가장자리 {VIEW_ZERO}화소 띠에 알파 {after["zeroBandMax"]}가 남았다')
        return {'viewBefore': before, 'viewAfter': after, 'view': VIEW, 'zeroPx': VIEW_ZERO, 'rampPx': VIEW_RAMP}
    if os.path.getsize(out) <= PNG_LIMIT: return {'mode': 'RGBA', 'bytes': os.path.getsize(out), **edge()}
    # 불 켠 방은 RGBA 그대로 300KB 남짓이다. 팔레트로 줄이면 부드러운 그림자의 알파가 40단계 넘게 어긋나 띠가 지므로,
    # 먼저 알파는 그대로 두고 색만 2단계 간격(최대 1단계 차)이나 4단계 간격(최대 2단계 차)으로 반올림해 본다
    for bits in (1, 2):
        step = 1 << bits; b = a.copy()
        b[..., :3] = np.clip(((a[..., :3].astype(int) + step // 2) // step) * step, 0, 256 - step).astype(np.uint8)
        Image.fromarray(b, 'RGBA').save(out, optimize=True)
        if os.path.getsize(out) <= PNG_LIMIT:
            return {'mode': f'RGBA{8 - bits}', 'bytes': os.path.getsize(out),
                    'maxErr': int(np.abs(b[..., :3].astype(int) - a[..., :3]).max()), **edge()}
    for colors in (256, 224, 192, 160, 128):
        q = im.quantize(colors, method=Image.Quantize.FASTOCTREE, kmeans=1)
        q.save(out, optimize=True)
        if os.path.getsize(out) <= PNG_LIMIT:
            back = np.asarray(q.convert('RGBA'), dtype=float); orig = a.astype(float)
            al = orig[..., 3:] / 255.0
            err = np.abs(back[..., :3] * back[..., 3:] / 255.0 - orig[..., :3] * al)   # 바탕 위에 얹었을 때의 차
            return {'mode': f'P{colors}', 'bytes': os.path.getsize(out), 'meanErr': round(float(err.mean()), 3),
                    'p99Err': round(float(np.percentile(err, 99)), 2), 'alphaErr': round(float(np.abs(back[..., 3] - orig[..., 3]).max()), 1),
                    **edge()}
    raise SystemExit(f'{src}: 128색으로도 250KB를 넘는다')


def roster(res, ck):
    """작은 방 여덟을 줄이고(small_png), 받침 앞면 띠의 색을 잰다(무대.py가 적은 <일터>-<쉼|불>.json의 band). 쉬는 모습의 띠는 확대해 둔다."""
    d = os.path.join(res, 'frames', 'roster'); out = {'size': None, 'view': VIEW}; checks = {}
    for job in ORDER:
        whichs = ['idle', 'lit'] if job in OPEN4 else ['idle']; e = {}
        for w in whichs:
            src = os.path.join(d, f'{job}-{w}.png')
            if not os.path.exists(src): raise SystemExit('작은 방이 없다: ' + src)
            size = Image.open(src).size
            if out['size'] is None: out['size'] = list(size)
            elif list(size) != out['size']: raise SystemExit(f'작은 방 크기가 다르다: {src} {size}')
            name = f'r-{job}.png' if w == 'idle' else f'r-{job}-lit.png'
            c = small_png(src, os.path.join(res, name))
            jp = os.path.join(d, f'{job}-{w}.json')
            band = json.load(open(jp, encoding='utf-8')).get('band') if os.path.exists(jp) else None
            if not band: raise SystemExit(f'{job}-{w}: 작은 방에 색 띠 기록이 없다({jp})')
            c['band'] = band_check(src, band, os.path.join(ck, f'band-r-{job}.png') if w == 'idle' else None)
            checks[name] = c; e[w] = name
        out[job] = e
    return out, checks


SMALL_BG = (0xee, 0xe7, 0xda)     # 고르는 줄 바탕(--surface-2)


def thumb(res, f, wpx):
    """화면의 칸처럼: 작은 방 그림에서 창(VIEW)만 잘라 줄 바탕 위에 얹고 폭 wpx로 줄인다."""
    vx, vy, vw, vh = VIEW
    im = Image.open(os.path.join(res, f)).convert('RGBA').crop((vx, vy, vx + vw, vy + vh))
    bg = Image.new('RGBA', im.size, SMALL_BG + (255,)); bg.alpha_composite(im)
    return bg.convert('RGB').resize((wpx, round(wpx * vh / vw)), Image.LANCZOS)


def small_check(res, rost, out):
    """고르는 줄에 실제로 쓰이는 크기(PC 폭 70~90px, 휴대폰 80px 안팎)에서 네 방이 색과 생김새로 갈리는지 보는 그림.
    위: 실제 크기 70 · 80 · 90px(쉼) / 80px를 휴대폰 화면처럼 두 배 화소로(쉼, 불 켬) / 80px를 가장 가까운 화소로 세 배 키운 것과
    그 흑백(색을 빼도 생김새가 갈리는지). 수치: 80px 쉼 그림끼리 화소 평균 ΔE76과 흑백 밝기 평균 차."""
    jobs = OPEN4; ft = font(15); gap = 10; lab = 22
    rows = []
    for wpx in (70, 80, 90):
        rows.append((f'실제 크기 {wpx}px · 쉼', [(NAMES[j], thumb(res, rost[j]['idle'], wpx)) for j in jobs]))
    rows.append(('80px를 두 배 화소로(휴대폰) · 쉼', [(NAMES[j], thumb(res, rost[j]['idle'], 160)) for j in jobs]))
    rows.append(('80px를 두 배 화소로(휴대폰) · 불 켬', [(NAMES[j], thumb(res, rost[j]['lit'], 160)) for j in jobs]))
    t80 = {j: thumb(res, rost[j]['idle'], 80) for j in jobs}
    big = lambda im: im.resize((im.width * 3, im.height * 3), Image.NEAREST)
    rows.append(('80px를 세 배로(가장 가까운 화소) · 쉼', [(NAMES[j], big(t80[j])) for j in jobs]))
    rows.append(('같은 그림 흑백(색을 빼도 생김새가 갈리는가)', [(NAMES[j], big(t80[j].convert('L').convert('RGB'))) for j in jobs]))
    # 수치
    lab80 = {j: srgb_lab_img(np.asarray(t80[j], float)) for j in jobs}
    gray = {j: lum(np.asarray(t80[j], float)) for j in jobs}
    pair = {}
    for i, a in enumerate(jobs):
        for b in jobs[i + 1:]:
            pair[f'{a}|{b}'] = {'meanDE76': round(float(np.linalg.norm(lab80[a] - lab80[b], axis=-1).mean()), 1),
                                'grayMeanDiff': round(float(np.abs(gray[a] - gray[b]).mean()), 1)}
    slot = lambda im: max(im.width, 118)      # 칸 폭(작은 그림도 이름표가 겹치지 않게)
    Wsheet = gap + max(sum(slot(im) + gap for _, im in r) for _, r in rows) + 40
    Hsheet = 44 + sum(lab + max(im.height for _, im in r) + lab + gap for _, r in rows) + 20
    sheet = Image.new('RGB', (max(Wsheet, 760), Hsheet), (34, 34, 38)); dr = ImageDraw.Draw(sheet)
    dr.text((gap, 12), '고르는 줄의 작은 방: 화면에 쓰이는 크기에서 네 방이 갈리는가(줄 바탕 #eee7da 위, 창만 자름)', fill=(235, 235, 235), font=font(18))
    y = 44
    for title, items in rows:
        dr.text((gap, y + 2), title, fill=(200, 200, 205), font=ft); y += lab
        x = gap; hmax = max(im.height for _, im in items)
        strip = Image.new('RGB', (sum(slot(im) + gap for _, im in items) + gap, hmax + lab + 6), SMALL_BG)
        sx = gap
        for name, im in items:
            strip.paste(im, (sx, 3)); ImageDraw.Draw(strip).text((sx, hmax + 6), name, fill=(80, 72, 64), font=font(13)); sx += slot(im) + gap
        sheet.paste(strip, (x, y)); y += hmax + lab + 6 + gap
    sheet.save(out)
    return pair


def srgb_lab_img(rgb):
    """그림 전체(…×3, 0~255)를 Lab으로."""
    c = rgb / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M_ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = (c @ M_.T) / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


# ───────────── 확인 그림 ─────────────
def check_sheet(res, heroes, out, picks=None):
    """위 두 줄: 열린 넷의 쉬는 모습과 끝 모습(1600×1200을 줄인 것). 아래 두 줄: 화면의 고르는 칸에 쓰일 모양. 고르는 칸 물건(picks)이
    있으면 줄 바탕 위의 물건(위 줄 쉼 · 아래 줄 고른 모습), 없으면 같은 스틸을 방 상자 rect로 자른 것(위 줄 쉼 · 아래 줄 끝). 칸마다 이름표."""
    if picks: return check_sheet_picks(res, out, picks)
    tw, th = 420, 315; gap = 12; lab = 30; sw = 4 * tw + 3 * gap
    x0, y0, w0, h0 = heroes[OPEN4[0]]['rect']; th2 = int(round(tw * (h0 * H) / (w0 * W)))
    tiles = [(f's1-{j}-idle.jpg', f'{NAMES[j]}, 쉬는 모습') for j in OPEN4] + [(f's1-{j}-end.jpg', f'{NAMES[j]}, 끝 모습') for j in OPEN4]
    small = [(heroes[j]['idle'], heroes[j]['rect'], f'{NAMES[j]}, 칸에 쓸 쉬는 모습') for j in OPEN4] + \
            [(heroes[j]['end'], heroes[j]['rect'], f'{NAMES[j]}, 칸에 쓸 끝 모습') for j in OPEN4]
    Ht = 2 * (th + lab + gap) + 2 * (th2 + lab + gap) + 50
    sheet = Image.new('RGB', (sw + 2 * gap, Ht), (34, 34, 38)); dr = ImageDraw.Draw(sheet); ft = font(18)
    dr.text((gap, 12), f'큰 무대 1600×1200(쉬는 모습, 끝 모습)과 고르는 칸에 쓰일 모양(방 상자로 자름), 바탕 {PAGE_HEX}', fill=(235, 235, 235), font=font(20))
    y = 50
    for row in range(2):
        for c in range(4):
            f, label = tiles[row * 4 + c]; x = gap + c * (tw + gap)
            im = Image.open(os.path.join(res, f)).convert('RGB').resize((tw, th), Image.LANCZOS)
            dr.text((x, y + 4), label, fill=(230, 230, 230), font=ft); sheet.paste(im, (x, y + lab))
        y += th + lab + gap
    for i, (f, rect, label) in enumerate(small):
        r_, c = divmod(i, 4); x = gap + c * (tw + gap); yy = y + r_ * (th2 + lab + gap)
        rx, ry, rw, rh = rect
        im = Image.open(os.path.join(res, f)).convert('RGB').crop((round(rx * W), round(ry * H), round((rx + rw) * W), round((ry + rh) * H)))
        dr.text((x, yy + 4), label, fill=(230, 230, 230), font=ft); sheet.paste(im.resize((tw, th2), Image.LANCZOS), (x, yy + lab))
    sheet.save(out)


def check_sheet_picks(res, out, picks):
    tw, th = 420, 315; gap = 12; lab = 30; sw = 4 * tw + 3 * gap; ps = 260
    tiles = [(f's1-{j}-idle.jpg', f'{NAMES[j]}, 쉬는 모습') for j in OPEN4] + [(f's1-{j}-end.jpg', f'{NAMES[j]}, 끝 모습') for j in OPEN4]
    Ht = 2 * (th + lab + gap) + 2 * (ps + lab + gap) + 50
    sheet = Image.new('RGB', (sw + 2 * gap, Ht), (34, 34, 38)); dr = ImageDraw.Draw(sheet); ft = font(18)
    dr.text((gap, 12), f'큰 무대 1600×1200(쉬는 모습, 끝 모습)과 고르는 칸 물건(줄 바탕 #ecece8 위, 쉼과 고른 모습), 바탕 {PAGE_HEX}', fill=(235, 235, 235), font=font(20))
    y = 50
    for row in range(2):
        for c in range(4):
            f, label = tiles[row * 4 + c]; x = gap + c * (tw + gap)
            im = Image.open(os.path.join(res, f)).convert('RGB').resize((tw, th), Image.LANCZOS)
            dr.text((x, y + 4), label, fill=(230, 230, 230), font=ft); sheet.paste(im, (x, y + lab))
        y += th + lab + gap
    for row, (k, word) in enumerate((('idle', '쉬는 모습'), ('lit', '고른 모습'))):
        for c, j in enumerate(OPEN4):
            x = gap + c * (tw + gap)
            cell = Image.new('RGBA', (tw, ps), (0xec, 0xec, 0xe8, 255))
            im = Image.open(os.path.join(res, picks[j][k])).convert('RGBA').resize((ps, ps), Image.LANCZOS)
            cell.alpha_composite(im, ((tw - ps) // 2, 0))
            dr.text((x, y + 4), f'{NAMES[j]}, 칸 물건 {word}', fill=(230, 230, 230), font=ft); sheet.paste(cell.convert('RGB'), (x, y + lab))
        y += ps + lab + gap
    sheet.save(out)


def picks_of(res):
    """고르는 칸 물건(고름물건.py가 묶은 p-<id>.png, p-<id>-lit.png). 넷이 다 있으면 그 표, 하나도 없으면 None, 일부만 있으면 멈춘다.
    가장자리 8화소 띠의 알파가 0인지 다시 잰다."""
    picks = {j: {'idle': f'p-{j}.png', 'lit': f'p-{j}-lit.png'} for j in OPEN4}
    have = [os.path.exists(os.path.join(res, f)) for v in picks.values() for f in v.values()]
    if not any(have): return None
    if not all(have): raise SystemExit('고르는 칸 물건이 일부만 있다: ' + ', '.join(f for v in picks.values() for f in v.values() if not os.path.exists(os.path.join(res, f))))
    for v in picks.values():
        for f in v.values():
            a = np.asarray(Image.open(os.path.join(res, f)).convert('RGBA'))[..., 3]
            band = np.ones_like(a, bool); band[8:-8, 8:-8] = False
            if a[band].max() > 0: raise SystemExit(f'{f}: 가장자리 8화소 띠에 알파 {int(a[band].max())}')
    return picks


# ───────────── manifest ─────────────
def write_manifest(res, heroes, timing, picks=None):
    p = os.path.join(res, 'manifest.json')
    old = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    m = {'direction': old.get('direction', '다'), 'title': old.get('title', '일터 미니어처')}
    # 12-06 여섯째 굽기부터 roster(작은 방)는 없다. 화면이 고르는 칸을 큰 무대 스틸에서 rect로 잘라 쓴다
    m['s1'] = {'layout': 'stage', 'order': ORDER, 'default': 'hotel-front', 'w': W, 'h': H, 'bg': PAGE_HEX,
               'hero': {j: heroes[j] for j in OPEN4}}
    if picks: m['s1']['picks'] = picks        # 12-06 일곱째 굽기: 고르는 칸 물건(쉬는 모습, 고른 모습)
    for k in ('s2', 's3', 's4'):
        if k in old: m[k] = old[k]
    t_old = old.get('timings', {})
    m['timings'] = {**{k: v for k, v in t_old.items() if k not in ('frameSecondsPc', 'rosterSecondsEach')}, **timing}
    m['notes'] = notes_text(m, timing['s1ClipSeconds'])
    with open(p, 'w', encoding='utf-8') as fp: json.dump(m, fp, ensure_ascii=False, indent=1)
    return m


def notes_text(m, clip_sec):
    """manifest의 notes. 맺음(s2) · 남긴 기록(s3) · 확인(s4)이 일터별로 묶였으면(기록묶기.py) 그 말도 붙인다."""
    per_job = isinstance(m.get('s2'), dict) and 'record' not in m['s2']
    picks = isinstance(m.get('s1'), dict) and m['s1'].get('picks')
    return ('큰 무대에는 고른 방 하나가 4:3 한 판(1600×1200)에 크게 서고, '
            + ('고르는 칸에는 일터마다 따로 구운 물건 하나(호텔 놋쇠 종, 컨테이너선, 받침 접시 위 찻잔, 종이 쇼핑백)가 투명 바탕 480×480으로 서며 '
               '고르면 따뜻한 빛과 그 물건의 작은 일 하나(종 누르기와 반짝임, 선교 창의 불, 찻잔의 김, 포장지 오름)가 일어난 모습으로 바뀐다(s1.picks). '
               if picks else '고르는 칸은 호텔 프런트, 해외영업과 무역, 요양보호사, 면세점 판매 네 방의 큰 무대 스틸을 방 상자(rect)로 잘라 쓴다. ')
            + '페이지 바탕색(#f7f7f4)과 같은 무광 탁자 위의 단면 미니어처를 Cycles로 구웠다. '
            '큰 무대에는 글자도 받침 띠도 없고 방의 색은 살림(호텔 남색 데스크와 벽 띠, 무역 청록 서랍장, 요양 초록 이불, 면세 빨강 상자)이 맡는다. '
            '맺음과 확인 장면의 종이 글은 그림 엔진 손글씨다. '
            f'방을 고르면 {clip_sec}초 클립에서 방 불이 켜지고 그 일터의 작은 일 하나(종 누르기, 창밖 크레인이 배에 컨테이너 내려놓기, 커튼 열기, 포장지 들추기)가 일어난 뒤 '
            '몽글이 방 안 빈 마루의 다섯 자리를 차례로 걸어 지나며 자리마다 카메라 쪽으로 몸을 3/4 돌려 잠깐 서고, 다섯째 자리에서 끝 모습으로 멈춘다. '
            'hero의 dots는 몽글이 각 자리에 닿는 때(초)이고 act.t는 일의 순간이다. '
            '맺음은 작은 인쇄기에서 기록(제목, 이름, 날짜)이 나와 「내 계정」 서랍으로 들어가고, 확인은 종이 둘레에 맑은 빛이 한 번 돈다.'
            + (' 맺음, 남긴 기록, 확인은 일터마다 따로 구워 종이에 고른 일터의 제목이 적히고, 서랍 뒤 두 장은 그 일터를 뺀 첫 화면 순서 앞쪽 두 일터의 제목이다.'
               if per_job else ''))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--res', required=True); ap.add_argument('--crf', type=int, default=16)
    a = ap.parse_args(); res = a.res
    if a.crf > 18: raise SystemExit('CRF는 18 이하')
    ck = os.path.join(res, 'frames', '_check'); os.makedirs(ck, exist_ok=True)
    heroes, checks = {}, {}
    picks = picks_of(res)
    for j in OPEN4:
        e, c = hero(res, j, a.crf, ck); heroes[j] = e; checks[j] = c
        print(j, json.dumps({k: c[k] for k in ('n', 'clipBytes', 'stillFrom', 'idle', 'end', 'tailPngSame', 'tailClipSame', 'firstVsIdle', 'firstVsPng', 'lastVsEnd', 'bakeSeconds')}, ensure_ascii=False), flush=True)
        print(j, '걸음', json.dumps({k: c['walk'][k] for k in ('arrive', 'px', 'gapMin')}, ensure_ascii=False), flush=True)
    heroSec = sum(checks[j]['bakeSeconds'] for j in OPEN4); heroFrames = sum(checks[j]['bakedFrames'] for j in OPEN4)
    ns = {j: checks[j]['n'] for j in OPEN4}; nmax = max(ns.values())
    timing = {'s1ClipFrames': nmax, 's1ClipSeconds': round(nmax / FPS, 2), 's1Fps': FPS,
              'frameSecondsHero': round(heroSec / max(1, heroFrames), 2), 'totalMinutes': round(heroSec / 60.0, 1)}
    if len(set(ns.values())) > 1: timing['s1ClipFramesEach'] = ns
    write_manifest(res, heroes, timing, picks)
    check_sheet(res, heroes, os.path.join(res, 'check-stage.png'), picks)
    pg = [checks[j]['page'][k] for j in OPEN4 for k in checks[j]['page']]
    checks['summary'] = {'page': PAGE_HEX,
                         'stillCornerDevMax': max(checks[j]['page'][k]['cornerDev'] for j in OPEN4 for k in ('jpgIdle', 'jpgEnd', 'pngIdle', 'pngEnd')),
                         'stillBandDevMax': max(checks[j]['page'][k]['bandDev'] for j in OPEN4 for k in ('jpgIdle', 'jpgEnd', 'pngIdle', 'pngEnd')),
                         'clipCornerDevMax': max(checks[j]['page'][k]['cornerDev'] for j in OPEN4 for k in ('clipFirst', 'clipLast')),
                         'clipBandDevMax': max(checks[j]['page'][k]['bandDev'] for j in OPEN4 for k in ('clipFirst', 'clipLast')),
                         'allPageOk': all(p['ok'] for p in pg),
                         'baseDE76Max': max(max(checks[j]['baseIdle']['dE76'], checks[j]['baseEnd']['dE76']) for j in OPEN4),
                         'jpgQuality': sorted({checks[j][k]['quality'] for j in OPEN4 for k in ('idle', 'end')}),
                         'jpgBytesMax': max(checks[j][k]['bytes'] for j in OPEN4 for k in ('idle', 'end')),
                         'walk': {j: {'arrive': checks[j]['walk']['arrive'], 'pxMin': min(checks[j]['walk']['px']), 'pxMax': max(checks[j]['walk']['px']),
                                      'gapMinCm': (checks[j]['walk']['gapMin'] or {}).get('cm')} for j in OPEN4},
                         'picks': picks, 'timing': timing}
    with open(os.path.join(ck, 'stage-check.json'), 'w', encoding='utf-8') as fp: json.dump(checks, fp, ensure_ascii=False, indent=1)
    print('요약', json.dumps(checks['summary'], ensure_ascii=False))


if __name__ == '__main__':
    main()
