"""인사 카드 맞춤 — 구운 인사 그림(1080x1920)을 줄이고 옮겨 펠트 글자를 화면 안전 영역 안에 넣는다(2026-12-03).

    python -X utf8 tools/lib/인사카드맞춤.py <입력 그림> <출력.jpg> [--배율 1.0] [--위 0] [--왼쪽 0] [--띠폭 20] [--하늘띠 20] [--자동] [--검사만] [--json] [--얼굴 px]

--자동   글자 묶음을 재고, 안전선 안에 드는 가장 큰 배율(0.85~1.0) · 가장 작은 위 채움 · 좌우 밀기를 스스로 고른다.
         글자가 이미 안전선 안이면 배율 1 · 위 0 · 밀기 0 그대로 저장한다.
--검사만 파일을 쓰지 않고 지금 그림의 글자 묶음(letteringBox) · 안전 여부(safeOk) · 추천 (배율, 위, 밀기)만 보고한다(출력 경로는 빼도 된다).
--배율 · --위 · --왼쪽  손으로 줄 때(--자동과 함께 쓰지 않는다). --왼쪽은 왼쪽으로 미는 px, 음수면 오른쪽으로 민다.
--띠폭   좌우 · 아래 빈 자리를 채울 가장자리 띠의 폭(px, 기본 20). --하늘띠는 위 빈 자리를 채울 맨 위 하늘 띠의 높이(px, 기본 20).
--json   { width, height, scale, yOff, dx, stripPx, skyStripPx, beforeBox, afterBox, safeOk, outPath, … }를 한 줄로 낸다.
--얼굴   구운 그림(1080x1920으로 본)에서 눈으로 잰 가장 낮은 얼굴의 아래 끝(px). 주면 아래 「얼굴 기준선」 대신 이 값을 쓴다.

빈 자리 채우기(옛 줄여놓기.py와 다른 곳): 옛 도구는 np.pad(mode='symmetric')로 화면 폭 전체를 거울로 비춰, 가장자리 가까이 있던
꼬리 · 귀 · 소품이 여백에 거꾸로 비쳐 들어왔다(11-18 「배」 · 「이잔주세요」 다시 굽기). 여기서는 가장자리의 얇은 띠(기본 20px)만 잘라
뒤집었다 바로 놓았다 번갈아 잇는다(edge_strip_pad). 띠 안쪽의 하늘 펠트 · 나무 탁자만 되풀이되므로 인형과 소품은 여백에 비치지 않는다.

안전선(1080x1920 기준): 화면 안전 영역은 왼쪽 65 · 오른쪽 920 · 위 269 · 아래 1428px다(판본 글 「_한도」.「_안전선」). 인사 그림은
Greeting.tsx가 축 (492, 300)으로 1.02 x 1.02배까지 당겨 보이므로 그 확대를 되돌린 그림 안 선으로 잰다:
  글자 묶음  왼쪽 >= 82 · 오른쪽 <= 903 · 윗변 >= 272   (확대 뒤 65 · 920 · 269 안)
  얼굴       아래 <= 1384                                (확대 뒤 1428 위)
글자 묶음은 위 42% 안에서 하늘색 바탕(맨 위 두 모서리 20x20의 중앙값)과 색이 크게 다른 줄을 덩어리(60px 넘게 비면 나눔)로 나누어
모두 합친 상자로 잰다 — 줄 사이가 60px보다 넓은 둘째 · 셋째 줄도 빠지지 않는다(12-03 교차 검수 GA2). 덩어리가 여럿일 때 42% 아래 끝에 닿아
그 아래로 200px 넘게 끊김 없이 이어지는 마지막 덩어리만 인형(머리)으로 보고 뺀다(42% 끝에 걸려 잘린 셋째 줄은 곧 끝나므로 남는다).
입력이 9:16이 아니면(3% 넘게 다르면) 늘리지 않고 비율을 지켜 폭(더 넓은 그림) 또는 높이(더 길쭉한 그림)를 맞춘 뒤 모자란 쪽을 가장자리
얇은 띠로 고르게 채운다(1024x1536 같은 2:3 그림이 세로로 찌그러지지 않게 — CA3). 3% 안이면 그대로 1080x1920으로 맞춘다.
얼굴은 그림에서 잴 수 없어 「얼굴 기준선」으로 갈음한다 — 지시문이 인형을 두는 띠의 아래 끝(화면 72%, 1382px)과 탁자 뒷변(화면 45% 아래에서
좌우 가장자리 띠가 함께 바탕과 달라지는 첫 줄) 가운데 높은 쪽. 인형은 탁자 위에 서고 얼굴은 그 띠 안에 있으니 보수적이다(12-03 원본 호주
그림: 탁자 뒷변 1557 · 몽글 얼굴 약 1290 — 탁자 뒷변만 쓰면 늘 0.85배로 줄었다). 글자 안전선을 먼저 채우고, 그 안에서 얼굴 기준선까지
1384 위에 드는 가장 큰 배율을 고른다. 못 채우면 넘침이 가장 작은 배율을 고르고 foregroundOk=false로 알린다(얼굴을 눈으로 본다).
--얼굴을 주면 글자가 이미 안전선 안이어도 얼굴이 1384 아래면 배율을 줄인다(CA1).
저장은 같은 폴더의 고유 임시 파일(.greet-fit-*.jpg)에 쓰고 바꿔 넣는다 — 입력 이름이 「<출력>.part.jpg」여도 덮지 않는다(GA3).
종료 코드: 0 = 썼고 글자가 안전선 안(검사만은 늘 0) · 1 = 썼지만 글자가 안전선 밖 · 2 = 입력 파일 없음 · 인자 오류(수가 아니거나 inf · nan 포함).
시험: node --test tests/인사카드자동.test.js
"""
import json
import math
import os
import sys
import tempfile

import numpy as np
from PIL import Image

W, H = 1080, 1920
# 화면 안전 영역(확대 뒤)과 Greeting.tsx의 확대 축 · 최대 배율
SCREEN = {'left': 65, 'right': 920, 'top': 269, 'bottom': 1428}
AXIS_X, AXIS_Y = 492, 300
ZOOM = 1.02 * 1.02


def _src(screen, axis):
    return axis + (screen - axis) / ZOOM


# 그림 안 안전선 — 위는 옛 도구 문서의 272, 아래는 1384(확대 되돌림과 같은 값)
SAFE = {
    'left': math.ceil(_src(SCREEN['left'], AXIS_X)),            # 82
    'right': math.floor(_src(SCREEN['right'], AXIS_X)),         # 903
    'top': max(272, math.ceil(_src(SCREEN['top'], AXIS_Y))),    # 272
    'bottom': min(1384, math.floor(_src(SCREEN['bottom'], AXIS_Y))),  # 1384
}
MARGIN = 3            # 자동으로 고를 때 안전선에서 더 두는 여유(px) — 줄이기 · JPEG 번짐
SCALE_MIN, SCALE_MAX, SCALE_STEP = 0.85, 1.0, 0.005
TOP_REGION = 0.42     # 글자 묶음을 찾는 위쪽 높이 비율
DIFF = 60             # 바탕과 이만큼(RGB 거리) 다르면 글자 화소
ROW_MIN, COL_MIN = 6, 3
GAP_END = 60          # 줄 사이가 이만큼 넘게 비면 다른 덩어리(글자 줄 · 인형 머리를 가르는 단위 — 글자 덩어리는 모두 합친다)
DOLL_TAIL = 200       # 42% 아래 끝에 닿은 덩어리가 그 아래로 이만큼(px) 넘게 이어지면 인형(머리) — 글자 한 줄은 이만큼 길지 않다
TAIL_GAP = 12         # 아래로 이어짐을 볼 때 이만큼까지 빈 줄은 이어진 것으로 본다(셋째 줄과 인형 사이 하늘은 이보다 넓다)
ASPECT_TOL = 0.03     # 입력 비율이 9:16과 이만큼 넘게 다르면 늘리지 않고 띠로 채운다
TABLE_FROM = 0.45
FACE_BAND = 0.72      # 지시문이 인형을 두는 띠의 아래 끝(인사_<KEY>.txt 「Layout」 40~72%)


class 인자오류(Exception):
    pass


def 인자읽기(argv):
    flags = {'--자동': False, '--검사만': False, '--json': False}
    vals = {'--배율': None, '--위': None, '--왼쪽': None, '--띠폭': '20', '--하늘띠': '20', '--얼굴': None}
    pos = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in flags:
            flags[a] = True
            i += 1
        elif a in vals:
            if i + 1 >= len(argv):
                raise 인자오류(f'{a} 뒤에 값이 없다')
            vals[a] = argv[i + 1]
            i += 2
        elif a.startswith('--'):
            raise 인자오류(f'모르는 인자: {a}')
        else:
            pos.append(a)
            i += 1
    if not pos:
        raise 인자오류('입력 그림이 없다')
    if len(pos) > 2:
        raise 인자오류(f'경로는 입력 · 출력 둘까지다: {pos}')
    if len(pos) < 2 and not flags['--검사만']:
        raise 인자오류('출력 경로가 없다(--검사만일 때만 뺄 수 있다)')
    manual = any(vals[k] is not None for k in ('--배율', '--위', '--왼쪽'))
    if manual and flags['--자동']:
        raise 인자오류('--자동과 --배율 · --위 · --왼쪽은 함께 쓰지 않는다')
    def 수(name):
        """실수 인자 — inf · nan은 round()가 OverflowError · ValueError를 내기 전에 막는다(GA5)"""
        v = float(vals[name])
        if not math.isfinite(v):
            raise 인자오류(f'{name} 값은 유한한 수여야 한다(inf · nan 안 됨): {vals[name]}')
        return v

    try:
        scale = 수('--배율') if vals['--배율'] is not None else 1.0
        y_off = int(round(수('--위'))) if vals['--위'] is not None else 0
        dx = int(round(수('--왼쪽'))) if vals['--왼쪽'] is not None else 0
        strip = int(vals['--띠폭'])
        sky = int(vals['--하늘띠'])
        face = int(round(수('--얼굴'))) if vals['--얼굴'] is not None else None
    except ValueError as e:
        raise 인자오류(f'수가 아닌 값: {e}')
    if not (0.5 <= scale <= 1.0):
        raise 인자오류(f'--배율은 0.5~1.0: {scale}')
    if y_off < 0:
        raise 인자오류(f'--위는 0 이상: {y_off}')
    if not (1 <= strip <= 200) or not (1 <= sky <= 200):
        raise 인자오류(f'--띠폭 · --하늘띠는 1~200px: {strip} · {sky}')
    if abs(dx) > W // 2:
        raise 인자오류(f'--왼쪽이 너무 크다: {dx}')
    if face is not None and not (0 < face < H):
        raise 인자오류(f'--얼굴은 0~{H}px: {face}')
    return {
        'input': pos[0], 'output': pos[1] if len(pos) > 1 else None,
        'auto': flags['--자동'], 'check': flags['--검사만'], 'json': flags['--json'],
        'scale': scale, 'yOff': y_off, 'dx': dx, 'strip': strip, 'sky': sky, 'face': face,
    }


def 띠채우기(img, strip=20, sky=20):
    """W x H보다 모자란 쪽을 가장자리 얇은 띠로 고르게 채운다 — 위는 맨 위 하늘 띠(sky), 아래 · 좌우는 그 가장자리 띠(strip)"""
    out = img
    h, w = out.shape[:2]
    if h < H:
        top = (H - h) // 2
        out = _뒤에잇기(_앞에잇기(out, top, sky), H - h - top, strip)
    if w < W:
        left = (W - w) // 2
        cols = np.ascontiguousarray(out.transpose(1, 0, 2))
        cols = _뒤에잇기(_앞에잇기(cols, left, strip), W - w - left, strip)
        out = np.ascontiguousarray(cols.transpose(1, 0, 2))
    out = out[:H, :W]
    assert out.shape == (H, W, 3), out.shape
    return out


def 불러오기(path, strip=20, sky=20, 정보=None):
    """그림을 1080x1920 배열로. 9:16에서 3% 넘게 벗어난 그림은 늘리지 않는다 — 비율을 지켜 폭(더 넓은 그림)이나 높이(더 길쭉한 그림)를
    맞추고 모자란 쪽을 가장자리 띠로 고르게 채운다(CA3: 1024x1536을 그대로 늘리면 세로로 약 18% 찌그러졌다). 정보(dict)를 주면 한 일을 적는다."""
    im = Image.open(path).convert('RGB')
    iw, ih = im.size
    note = {'inputSize': [iw, ih], 'inputFit': '그대로'}
    if (iw, ih) != (W, H):
        diff = abs((iw / ih) / (W / H) - 1)
        if diff <= ASPECT_TOL:
            im = im.resize((W, H), Image.LANCZOS)
            note['inputFit'] = f'비율 차 {diff * 100:.1f}% — 1080x1920으로 맞춤'
        elif iw / ih > W / H:
            nh = min(H, max(1, round(ih * W / iw)))
            arr = 띠채우기(np.asarray(im.resize((W, nh), Image.LANCZOS)), strip, sky)
            note['inputFit'] = f'비율 차 {diff * 100:.1f}% — 폭 1080에 맞춰 높이 {nh} · 위아래 띠 {(H - nh) // 2} · {H - nh - (H - nh) // 2}px'
            note['inputPad'] = {'top': (H - nh) // 2, 'bottom': H - nh - (H - nh) // 2, 'left': 0, 'right': 0}
            if 정보 is not None:
                정보.update(note)
            return arr
        else:
            nw = min(W, max(1, round(iw * H / ih)))
            arr = 띠채우기(np.asarray(im.resize((nw, H), Image.LANCZOS)), strip, sky)
            note['inputFit'] = f'비율 차 {diff * 100:.1f}% — 높이 1920에 맞춰 폭 {nw} · 좌우 띠 {(W - nw) // 2} · {W - nw - (W - nw) // 2}px'
            note['inputPad'] = {'top': 0, 'bottom': 0, 'left': (W - nw) // 2, 'right': W - nw - (W - nw) // 2}
            if 정보 is not None:
                정보.update(note)
            return arr
    if 정보 is not None:
        정보.update(note)
    return np.asarray(im)


def 바탕색(arr):
    """맨 위 두 모서리 20x20의 중앙값 — 하늘색 펠트"""
    patch = np.concatenate([arr[:20, :20].reshape(-1, 3), arr[:20, -20:].reshape(-1, 3)])
    return np.median(patch, axis=0)


def 거리(arr, bg):
    return np.sqrt(((arr.astype(np.float32) - bg.astype(np.float32)) ** 2).sum(axis=2))


def 덩어리나누기(rows, gap=GAP_END):
    """바탕과 다른 줄 번호(오름차순) → 사이가 gap px 넘게 빈 곳에서 나눈 [(top, bottom), …]"""
    out = []
    for r in rows:
        r = int(r)
        if out and r - out[-1][1] <= gap:
            out[-1][1] = r
        else:
            out.append([r, r])
    return [(a, b) for a, b in out]


def 아래로이음(arr, bg, start, limit=DOLL_TAIL):
    """start 줄(42% 아래 끝 바로 아래)부터 바탕과 다른 줄이 TAIL_GAP 넘게 끊기지 않고 몇 px 이어지는가(limit + 1에서 멈춘다)"""
    band = arr[start:start + limit + TAIL_GAP + 2]
    on = (거리(band, bg) > DIFF).sum(axis=1) >= ROW_MIN
    reach, miss = 0, 0
    for i, v in enumerate(on):
        if v:
            reach, miss = i + 1, 0
            if reach > limit:
                break
        else:
            miss += 1
            if miss > TAIL_GAP:
                break
    return reach


def 글자묶음(arr, bg=None):
    """위 42% 안에서 바탕과 다른 줄의 덩어리를 모두 합친 상자 → {left, top, right, bottom} 또는 None.
    줄 사이가 60px보다 넓어도 둘째 · 셋째 줄을 빼지 않는다(GA2). 덩어리가 여럿이고 마지막 덩어리가 42% 아래 끝에 닿아 그 아래로 DOLL_TAIL px 넘게
    이어지면 그 덩어리는 인형(머리)이라 뺀다 — 42% 끝에 걸린 셋째 줄은 곧 끝나므로 남는다. 덩어리가 하나면 그대로 쓴다(옛 셈과 같다)."""
    bg = 바탕색(arr) if bg is None else bg
    region_h = int(H * TOP_REGION)
    region = arr[:region_h]
    mask = 거리(region, bg) > DIFF
    rows = np.where(mask.sum(axis=1) >= ROW_MIN)[0]
    if not len(rows):
        return None
    chunks = 덩어리나누기(rows)
    if len(chunks) > 1 and chunks[-1][1] == region_h - 1 and 아래로이음(arr, bg, region_h) > DOLL_TAIL:
        chunks = chunks[:-1]
    top, bottom = chunks[0][0], chunks[-1][1]
    cols = np.where(mask[top:bottom + 1].sum(axis=0) >= COL_MIN)[0]
    if not len(cols):
        return None
    return {'left': int(cols[0]), 'top': top, 'right': int(cols[-1]), 'bottom': bottom}


def 탁자뒷변(arr, bg=None, strip=20, run=8):
    """화면 45% 아래에서 좌우 가장자리 띠가 함께 바탕과 달라지는 첫 줄(인형 아래 끝의 보수적 대리) — 못 찾으면 None"""
    bg = 바탕색(arr) if bg is None else bg
    dl = 거리(arr[:, :strip], bg).mean(axis=1)
    dr = 거리(arr[:, -strip:], bg).mean(axis=1)
    both = (dl > DIFF) & (dr > DIFF)
    for y in range(int(H * TABLE_FROM), H - run):
        if both[y:y + run].all():
            return y
    return None


def 글자안(box, safe=SAFE):
    return bool(box) and box['left'] >= safe['left'] and box['right'] <= safe['right'] and box['top'] >= safe['top']


def 배치(scale):
    sw, sh = round(W * scale), round(H * scale)
    return sw, sh, round((W - sw) / 2)


def 옮긴상자(box, scale, y_off, dx):
    """원래 그림의 상자를 (배율, 위, 밀기)로 옮긴 자리 — 셈"""
    if not box:
        return None
    sw, sh, x_off = 배치(scale)
    fx, fy = sw / W, sh / H
    x0 = x_off - dx
    return {
        'left': int(math.floor(x0 + box['left'] * fx)), 'right': int(math.ceil(x0 + box['right'] * fx)),
        'top': int(math.floor(y_off + box['top'] * fy)), 'bottom': int(math.ceil(y_off + box['bottom'] * fy)),
    }


def 얼굴기준선(table, face=None):
    """눈으로 잰 얼굴(--얼굴)이 있으면 그것, 없으면 인형 띠 아래 끝(72%)과 탁자 뒷변 가운데 높은 쪽"""
    if face is not None:
        return int(face)
    band = int(round(H * FACE_BAND))
    return band if table is None else min(int(table), band)


def 옮긴줄(y, scale, y_off):
    return None if y is None else int(math.ceil(y_off + y * 배치(scale)[1] / H))


def 자동고르기(box, face_line):
    """글자 안전선을 먼저 채우고, 그 안에서 얼굴 기준선까지 1384 위에 드는 가장 큰 배율. 못 채우면 넘침이 가장 작은 배율.
    글자가 이미 안전선 안이어도 얼굴 기준선(--얼굴)이 1384 아래면 그대로 두지 않고 배율을 줄인다(CA1)."""
    if 글자안(box) and (face_line is None or face_line <= SAFE['bottom']):
        return {'scale': 1.0, 'yOff': 0, 'dx': 0, 'letterOk': True, 'reason': '이미 안전선 안'}
    best = None
    steps = int(round((SCALE_MAX - SCALE_MIN) / SCALE_STEP))
    for k in range(steps + 1):
        s = round(SCALE_MAX - k * SCALE_STEP, 4)
        sw, sh, x_off = 배치(s)
        fx, fy = sw / W, sh / H
        y_off = max(0, math.ceil(SAFE['top'] + MARGIN - box['top'] * fy))
        lo = math.ceil(x_off + box['right'] * fx - (SAFE['right'] - MARGIN))
        hi = math.floor(x_off + box['left'] * fx - (SAFE['left'] + MARGIN))
        if lo > hi:
            continue
        dx = min(max(0, lo), hi)
        over = 0.0 if face_line is None else max(0.0, y_off + face_line * fy - SAFE['bottom'])
        cand = {'scale': s, 'yOff': int(y_off), 'dx': int(dx), 'letterOk': True, 'over': over}
        if over == 0:
            cand['reason'] = '글자 · 얼굴 기준선 모두 안전선 안'
            return cand
        if best is None or over < best['over'] - 1e-9:
            best = cand
    if best is not None:
        best['reason'] = '글자는 안전선 안 · 얼굴 기준선이 넘친다(얼굴을 눈으로 확인)'
        return best
    # 글자 묶음이 너무 넓어 어떤 배율로도 안 든다 — 가장 작은 배율로 가운데에 두고 알린다
    s = SCALE_MIN
    sw, sh, x_off = 배치(s)
    fx, fy = sw / W, sh / H
    y_off = max(0, math.ceil(SAFE['top'] + MARGIN - box['top'] * fy))
    mid = x_off + (box['left'] + box['right']) / 2 * fx
    dx = int(round(mid - (SAFE['left'] + SAFE['right']) / 2))
    return {'scale': s, 'yOff': int(y_off), 'dx': dx, 'letterOk': False, 'reason': '글자 묶음이 너무 넓어 0.85배로도 안 든다 — 다시 굽는다'}


def _앞에잇기(img, n, strip_h):
    """img 위에 n줄 — 맨 위 strip_h줄 띠를 뒤집었다 바로 놓았다 번갈아(그림에 닿는 쪽부터)"""
    strip = img[:max(1, min(strip_h, img.shape[0]))]
    parts, need, flip = [], n, True
    while need > 0:
        part = strip[::-1] if flip else strip
        take = part[-need:] if need < part.shape[0] else part
        parts.insert(0, take)
        need -= take.shape[0]
        flip = not flip
    return np.concatenate(parts + [img], axis=0)


def _뒤에잇기(img, n, strip_h):
    strip = img[-max(1, min(strip_h, img.shape[0])):]
    parts, need, flip = [], n, True
    while need > 0:
        part = strip[::-1] if flip else strip
        take = part[:need] if need < part.shape[0] else part
        parts.append(take)
        need -= take.shape[0]
        flip = not flip
    return np.concatenate([img] + parts, axis=0)


def edge_strip_pad(small, y_off, x0, strip, sky):
    """줄인 그림을 (x0, y_off)에 놓고 빈 자리를 가장자리 얇은 띠로만 채워 1080x1920으로 — 넘친 쪽은 자른다"""
    body = small
    if y_off > 0:
        body = _앞에잇기(body, y_off, sky)
    if body.shape[0] < H:
        body = _뒤에잇기(body, H - body.shape[0], strip)
    body = body[:H]
    cols = np.ascontiguousarray(body.transpose(1, 0, 2))  # 가로를 세로처럼 다룬다
    if x0 > 0:
        cols = _앞에잇기(cols, x0, strip)
    elif x0 < 0:
        cols = cols[-x0:]
    if cols.shape[0] < W:
        cols = _뒤에잇기(cols, W - cols.shape[0], strip)
    cols = cols[:W]
    out = np.ascontiguousarray(cols.transpose(1, 0, 2))
    assert out.shape == (H, W, 3), out.shape
    return out


def 맞추기(arr, scale, y_off, dx, strip, sky):
    sw, sh, x_off = 배치(scale)
    small = arr if (sw, sh) == (W, H) else np.asarray(Image.fromarray(arr).resize((sw, sh), Image.LANCZOS))
    return edge_strip_pad(small, y_off, x_off - dx, strip, sky)


def 한줄(box):
    if not box:
        return '못 찾음'
    return f"{box['left']}~{box['right']}px · 위 {box['top']} · 아래 {box['bottom']}"


def main(argv):
    try:
        o = 인자읽기(argv)
    except 인자오류 as e:
        print(f'[인사카드맞춤] {e}\n쓰는 법: python -X utf8 tools/lib/인사카드맞춤.py <입력 그림> <출력.jpg> [--배율 1.0] [--위 0] [--왼쪽 0] [--띠폭 20] [--하늘띠 20] [--자동] [--검사만] [--json]', file=sys.stderr)
        return 2
    if not os.path.isfile(o['input']):
        print(f"[인사카드맞춤] 입력 그림이 없다: {o['input']}", file=sys.stderr)
        return 2
    load_info = {}
    try:
        arr = 불러오기(o['input'], o['strip'], o['sky'], load_info)
    except Exception as e:  # 그림이 아닌 파일
        print(f"[인사카드맞춤] 그림을 못 읽었다: {o['input']} — {e}", file=sys.stderr)
        return 2
    bg = 바탕색(arr)
    before = 글자묶음(arr, bg)
    table_before = 탁자뒷변(arr, bg)
    face_before = 얼굴기준선(table_before, o['face'])

    if o['check'] or o['auto']:
        if not before:
            pick = {'scale': 1.0, 'yOff': 0, 'dx': 0, 'letterOk': False, 'reason': '글자 묶음을 못 찾았다'}
        else:
            pick = 자동고르기(before, face_before)
    else:
        pick = {'scale': o['scale'], 'yOff': o['yOff'], 'dx': o['dx'], 'reason': '손으로 준 값'}

    face_after = 옮긴줄(face_before, pick['scale'], pick['yOff'])
    res = {
        'width': W, 'height': H, 'scale': pick['scale'], 'yOff': pick['yOff'], 'dx': pick['dx'],
        'stripPx': o['strip'], 'skyStripPx': o['sky'], 'beforeBox': before,
        'tableTopBefore': table_before, 'faceLineBefore': face_before, 'faceLineAfter': face_after,
        'faceFrom': '눈으로 잰 값(--얼굴)' if o['face'] is not None else '인형 띠 아래 끝(72%)과 탁자 뒷변 가운데 높은 쪽',
        'foregroundOk': face_after is None or face_after <= SAFE['bottom'],
        'limits': SAFE, 'reason': pick.get('reason'), **load_info,
    }
    if o['check']:
        after = 옮긴상자(before, pick['scale'], pick['yOff'], pick['dx'])
        res.update({
            'mode': '검사만', 'letteringBox': before, 'safeOk': 글자안(before), 'afterBox': after,
            'recommendSafeOk': 글자안(after), 'outPath': None,
        })
        code = 0
    else:
        out = 맞추기(arr, pick['scale'], pick['yOff'], pick['dx'], o['strip'], o['sky'])
        out_path = os.path.abspath(o['output'])
        out_dir = os.path.dirname(out_path)
        os.makedirs(out_dir, exist_ok=True)
        # 같은 폴더의 고유 임시 파일에 다 쓰고 바꿔 넣는다 — 「<출력>.part.jpg」 같은 고정 이름은 그 이름의 입력을 덮고 지웠다(GA3)
        with tempfile.NamedTemporaryFile(dir=out_dir, prefix='.greet-fit-', suffix='.jpg', delete=False) as fh:
            part = fh.name
        try:
            Image.fromarray(out).save(part, format='JPEG', quality=92)
            os.replace(part, out_path)
        except BaseException:
            try:
                os.remove(part)
            except OSError:
                pass
            raise
        # 저장한 그림을 다시 읽어 잰다(JPEG까지 거친 값)
        saved = 불러오기(out_path)
        sbg = 바탕색(saved)
        after = 글자묶음(saved, sbg)
        res.update({
            'mode': '자동' if o['auto'] else '손', 'afterBox': after, 'safeOk': 글자안(after),
            'tableTopAfter': 탁자뒷변(saved, sbg), 'outPath': os.path.abspath(o['output']),
        })
        code = 0 if res['safeOk'] else 1

    if o['json']:
        print(json.dumps(res, ensure_ascii=False))
    else:
        print(f"글자 묶음(전) {한줄(before)} · 탁자 뒷변 {table_before if table_before is not None else '못 찾음'} · 얼굴 기준선 {face_before}")
        if o['check']:
            print(f"지금 글자 {'안전선 안' if res['safeOk'] else '안전선 밖'}")
            print(f"추천 배율 {res['scale']} · 위 {res['yOff']} · 밀기 {res['dx']} — {res.get('reason') or ''}")
            print(f"추천대로면 글자 {한줄(res.get('afterBox'))} · {'안전선 안' if res['recommendSafeOk'] else '안전선 밖'}"
                  f" · 얼굴 기준선 {face_after}{'' if res['foregroundOk'] else ' ⚠ 1384 아래 — 얼굴 확인'}")
        else:
            print(f"배율 {res['scale']} · 위 {res['yOff']} · 밀기 {res['dx']} — {res.get('reason') or ''}")
            print(f"글자 묶음(후) {한줄(res.get('afterBox'))} · {'안전선 안' if res['safeOk'] else '안전선 밖'}"
                  f" · 얼굴 기준선(후) {face_after}{'' if res['foregroundOk'] else ' ⚠ 1384 아래 — 얼굴 확인'}")
        if res.get('outPath'):
            print(f"→ {o['output']}")
    return code


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
