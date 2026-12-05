# 판/L1~L7(GPT 이미지가 그린 손글씨 다섯 줄씩)에서 줄마다 오려 remotion/public/hand/<이름>_<ink|white|butter>.png와
# remotion/src/ig/hand.ts(크기표)를 만든다(12-03 Y103 · 12-06 Y101이 이름표만 바꿔 씀). 흰 종이의 어두운 정도를 그대로 투명도로 쓴다.
#   python -I 시안/손글씨오리기.py   (편 폴더에서)
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
EP = os.path.dirname(HERE)
SHEETS = {
    'L1': ['dog1', 'dog2', 'tool1', 'tool2', 'yawn'],
    'L2': ['turn', 'gone', 'lb_first', 'lb_4s', 'same'],
    'L3': ['long', 'short', 'steps', 'pick', 'lines5'],
    'L4': ['lb_2s', 'anon', 'dm', 'post', 'other'],
    'L5': ['cat1', 'cat2', 'sound', 'culprit', 'len4'],
    'L6': ['hf', 'pdf', 'postpdf', 'culprit2', 'two_same'],
}
COLORS = {'ink': (10, 10, 10), 'white': (255, 255, 255), 'butter': (245, 196, 69)}
OUT = os.path.join(EP, 'remotion', 'public', 'hand'); os.makedirs(OUT, exist_ok=True)
pan = os.path.join(EP, '판')
sizes = {}
for sheet, names in SHEETS.items():
    cands = sorted(f for f in os.listdir(pan) if f.startswith(sheet + '_') and f.endswith('.png'))
    src = os.path.join(pan, cands[-1])
    g = np.asarray(Image.open(src).convert('L')).astype(np.float32)
    ink = np.clip((235 - g) / 200, 0, 1)  # 0 = 종이, 1 = 먹
    rows = (ink > 0.35).sum(1) > 2
    bands, on, s = [], False, 0
    for y, r in enumerate(rows):
        if r and not on: on, s = True, y
        if not r and on:
            on = False
            if y - s > 12: bands.append([s, y])
    if on: bands.append([s, len(rows)])
    # 받침 · 점이 떨어져 생긴 얇은 띠는 가까운 띠에 붙인다
    merged = []
    for b in bands:
        if merged and b[0] - merged[-1][1] < 18: merged[-1][1] = b[1]
        else: merged.append(b)
    if len(merged) != len(names):
        print(f'{sheet}: 줄 {len(merged)}개(기대 {len(names)}) — {merged}', file=sys.stderr); sys.exit(1)
    for (y0, y1), n in zip(merged, names):
        band = ink[y0:y1]
        cols = np.where((band > 0.35).sum(0) > 0)[0]
        x0, x1 = cols[0], cols[-1] + 1
        pad = 10
        y0p, y1p = max(0, y0 - pad), min(ink.shape[0], y1 + pad)
        x0p, x1p = max(0, x0 - pad), min(ink.shape[1], x1 + pad)
        a = (ink[y0p:y1p, x0p:x1p] * 255).astype(np.uint8)
        h, w = a.shape
        for cname, rgb in COLORS.items():
            img = np.zeros((h, w, 4), np.uint8); img[..., 0], img[..., 1], img[..., 2] = rgb; img[..., 3] = a
            Image.fromarray(img, 'RGBA').save(os.path.join(OUT, f'{n}_{cname}.png'))
        sizes[n] = [int(w), int(h)]
        print(n, w, h)
ts = ("// 손글씨 머리 글(GPT 이미지로 그린 판/L1~L7에서 줄마다 오림 — 시안/손글씨오리기.py)의 크기(px). 12-02 유호님 「글꼴로 친 글을 얹지 않는다」.\n"
      "export const HAND: Record<string, [number, number]> = " + json.dumps(sizes, ensure_ascii=False) + ";\n")
open(os.path.join(EP, 'remotion', 'src', 'ig', 'hand.ts'), 'w', encoding='utf-8').write(ts)
