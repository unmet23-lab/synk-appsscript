# 사전예약 몽글 칸 그림: 몽글 앱 첫 시안의 「가, 장면 한 편」(titlePlate + 가방 + 몽글)에서
#   python -I experiences/synk-reserve/panels/mongle-panel.py docs/디자인/몽글앱_첫시안_20261204/자산 <내보낼 폴더>
#   → mg-street.webp · mg-ga.webp · mg-bang.webp · mg-mongle.webp · mg.json(조각 자리, reserve.css의 .mg-ga · .mg-bang · .mg-mo와 같아야 한다)
# 바탕(가방까지 붙인 판), 몽글 조각, 간판 「가」 「방」이 버터색으로 켜진 조각 둘을 만든다.
# 글자 켜기는 짓기.py의 measure_sign · lit_letters와 같은 방식(같은 펠트 결을 남긴 채 버터색으로 물들임).
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SRC = Path(sys.argv[1])          # 몽글앱_첫시안_20261204/자산
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

sign = json.loads((SRC / "sign.json").read_text(encoding="utf-8"))["title"]
plate = Image.open(SRC / "titlePlate.webp").convert("RGBA")
W, H = plate.size


def box_px(b):
    return round(b["l"] / 100 * W), round(b["t"] / 100 * H), round(b["w"] / 100 * W), round(b["h"] / 100 * H)


# 1) 바탕: 판 + 가방(움직이지 않는다)
case = Image.open(SRC / "titleCase.webp").convert("RGBA")
x, y, w, h = box_px(sign["case"])
base = plate.copy()
base.alpha_composite(case.resize((w, h), Image.LANCZOS), (x, y))

# 2) 간판 재기: 남색 판과 크림색 글자 두 자리
a = np.asarray(base.convert("RGB")).astype(int)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
navy = (b > r + 4) & (r < 110) & (g < 110) & (b < 170)
rows, cols = navy.sum(1), navy.sum(0)
ys = [yy for yy in range(H) if rows[yy] > 200]
xs = [xx for xx in range(W) if cols[xx] > 60]
y0, y1, x0, x1 = ys[0], ys[-1], xs[0], xs[-1]
print("간판", x0, y0, x1, y1)
bright = a[y0:y1, x0:x1].sum(2) > 520
cs = bright.sum(0)
ink = [xx for xx in range(bright.shape[1]) if cs[xx] > 3]
runs, s, p = [], ink[0], ink[0]
for xx in ink[1:]:
    if xx > p + 6:
        runs.append((s, p))
        s = xx
    p = xx
runs.append((s, p))
gaps = [(runs[i + 1][0] - runs[i][1], i) for i in range(len(runs) - 1)]
_, cut = max(gaps)


def bx(rs):
    bx0, bx1 = rs[0][0], rs[-1][1]
    seg = bright[:, bx0:bx1 + 1]
    yy = np.where(seg.sum(1) > 0)[0]
    return [bx0 + x0, int(yy.min()) + y0, bx1 + x0, int(yy.max()) + y0]


ga, bang = bx(runs[:cut + 1]), bx(runs[cut + 1:])
print("가", ga, "방", bang)
full = np.zeros((H, W), dtype=np.uint8)
full[y0:y0 + bright.shape[0], x0:x0 + bright.shape[1]] = bright * 255
arr = a.astype(float)
lum = arr.mean(2)
near = np.asarray(Image.fromarray(full).filter(ImageFilter.MaxFilter(9))).astype(float) / 255
ramp = np.clip((lum - 78) / 70, 0, 1)
letters = np.asarray(Image.fromarray((near * ramp * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(float) / 255


def lit(px, al, tint=(252, 198, 80)):
    lu = px.mean(2)
    ref = float(np.percentile(lu[al > .8], 70))
    rgb = np.array(tint, np.float32) * np.clip(lu / ref, .5, 1.1)[..., None]
    # 둘레에 옅은 버터빛(길 간판과 같은 halo)
    import cv2
    halo = cv2.GaussianBlur(cv2.dilate(al.astype(np.float32), np.ones((5, 5), np.uint8)), (0, 0), 5) * .34
    alpha = al + halo * (1 - al)
    out = (rgb * al[..., None] + np.array([240, 160, 56], np.float32) * (halo * (1 - al))[..., None]) / np.maximum(alpha, 1e-4)[..., None]
    out = np.where(alpha[..., None] > .02, out, np.array([240, 160, 56], np.float32))
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8), "RGBA")


mid = (ga[2] + bang[0]) // 2
pad = 14
info = {"size": [W, H]}
for key, bb in [("ga", [ga[0] - pad, min(ga[1], bang[1]) - pad, mid, max(ga[3], bang[3]) + pad]),
                ("bang", [mid, min(ga[1], bang[1]) - pad, bang[2] + pad, max(ga[3], bang[3]) + pad])]:
    px = arr[bb[1]:bb[3], bb[0]:bb[2]]
    al = letters[bb[1]:bb[3], bb[0]:bb[2]]
    im = lit(px, al)
    im.save(OUT / f"mg-{key}.webp", "WEBP", lossless=True)
    info[key] = {"l": round(bb[0] / W * 100, 3), "t": round(bb[1] / H * 100, 3), "w": round((bb[2] - bb[0]) / W * 100, 3), "h": round((bb[3] - bb[1]) / H * 100, 3)}

# 3) 몽글 조각
mg = Image.open(SRC / "titleMongle.webp").convert("RGBA")
mx, my, mw, mh = box_px(sign["mongle"])
mg.resize((mw, mh), Image.LANCZOS).save(OUT / "mg-mongle.webp", "WEBP", quality=90)
info["mongle"] = sign["mongle"]
base.convert("RGB").save(OUT / "mg-street.webp", "WEBP", quality=84, method=6)
(OUT / "mg.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")

# 확인용: 다 켜진 모습
chk = base.copy()
chk.alpha_composite(mg.resize((mw, mh), Image.LANCZOS), (mx, my))
for key in ("ga", "bang"):
    o = info[key]
    chk.alpha_composite(Image.open(OUT / f"mg-{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
chk.convert("RGB").resize((512, 768)).save(OUT / "_check.jpg", quality=88)
print(json.dumps(info, ensure_ascii=False))
