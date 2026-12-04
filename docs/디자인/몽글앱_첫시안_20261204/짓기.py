# -*- coding: utf-8 -*-
"""몽글 초보 앱 첫 시안을 짓는다(2026-12-04).

    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/짓기.py --자산   # 자산/의 webp를 다시 만든다
    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/짓기.py          # 시안 HTML을 짓는다

--자산은 판/의 구운 PNG(Git 밖 원본)와 옛 판 캡처에서 자산/의 작은 webp를 만든다.
  - 1일째 장면의 간판에서 「가」와 「방」의 글자 획을 재서, 불이 꺼진 글자(획만 어둡게 한 조각)와 「가」의 빛 조각을 굽는다.
    1판은 글자 둘레를 네모로 흐렸는데, 같은 간판에서 글자만 초점이 갈려 합성 티가 난다는 맹검 지적(K46)으로 바꿨다.
  - 첫 화면 가의 몽글이 눌리면 폴짝 뛸 수 있게, 장면에서 몽글만 오려 낸 조각 · 몽글 자리를 메운 바탕 · 앞에 서 있는 여행 가방 조각을 만든다.
  - 내일 칸의 빵집은 일주일 길 그림의 빵집을 오려 쓴다(같은 빛 · 같은 각도, 맹검 지적 C023).
기본 실행은 자산/의 그림과 한글 단계의 승인 소리를 원고.html에 넣고 SUIT를 심어 .tmp/mongle-app-1204/몽글앱_첫시안.html을 짓는다.
"""
import base64
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
판 = HERE / "판"
자산 = HERE / "자산"
OUT = ROOT / ".tmp" / "mongle-app-1204" / "몽글앱_첫시안.html"
STAGE = ROOT / "experiences" / "hangul-stage" / "assets"
옛판 = ROOT / ".tmp" / "student-card-after-20261106" / "시안" / "판2"

# 한글 단계의 승인 목소리(Typecast 하나)와 효과음
SOUNDS = {
    "a": STAGE / "voice" / "12ys.mp3",          # 아
    "g": STAGE / "voice" / "yd4.mp3",           # 그
    "n": STAGE / "voice" / "z9s.mp3",           # 느
    "ga": STAGE / "voice" / "xz4.mp3",          # 가
    "na": STAGE / "voice" / "yvs.mp3",          # 나
    "gabang": STAGE / "voice" / "xz41161.mp3",  # 가방
    "garodeung": STAGE / "voice" / "xz410f0zqp.mp3",  # 가로등
    "noteubuk": STAGE / "voice" / "z2015mg11fl.mp3",  # 노트북
    "achieve": STAGE / "sound" / "achieve.wav",
    "earn": STAGE / "sound" / "earn.wav",
    "mii": STAGE / "sound" / "mongle-mii.wav",
    "miyu": STAGE / "sound" / "mongle-miyu.wav",
}


def latest(name):
    files = sorted(판.glob(f"{name}_*.png"))
    if not files:
        sys.exit(f"구운 그림이 없다: 판/{name}_*.png")
    return files[-1]


def save_webp(im, name, q=82):
    자산.mkdir(exist_ok=True)
    p = 자산 / f"{name}.webp"
    im.save(p, "WEBP", quality=q, method=6)
    print(f"  {p.name:<16} {im.size[0]}x{im.size[1]}  {p.stat().st_size // 1024}KB")


def pct(bx, W, H):
    return {"l": round(bx[0] / W * 100, 3), "t": round(bx[1] / H * 100, 3),
            "w": round((bx[2] - bx[0]) / W * 100, 3), "h": round((bx[3] - bx[1]) / H * 100, 3)}


def measure_sign(im):
    """1일째 장면에서 남색 간판과 크림색 글자 두 자리(가, 방)를 잰다. 좌표는 원본 픽셀."""
    import numpy as np
    a = np.asarray(im.convert("RGB")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    navy = (b > r + 15) & (r < 90) & (g < 90) & (b < 140)
    rows, cols = navy.sum(1), navy.sum(0)
    ys = [y for y in range(a.shape[0]) if rows[y] > 200]
    xs = [x for x in range(a.shape[1]) if cols[x] > 60]
    y0, y1, x0, x1 = ys[0], ys[-1], xs[0], xs[-1]
    bright = a[y0:y1, x0:x1].sum(2) > 560
    cs = bright.sum(0)
    ink = [x for x in range(bright.shape[1]) if cs[x] > 3]
    runs, s, p = [], ink[0], ink[0]
    for x in ink[1:]:
        if x > p + 6:
            runs.append((s, p))
            s = x
        p = x
    runs.append((s, p))
    # 가 = ㄱ과 ㅏ 두 덩이, 방 = 한 덩이. 가장 넓은 틈이 두 글자 사이다.
    gaps = [(runs[i + 1][0] - runs[i][1], i) for i in range(len(runs) - 1)]
    _, cut = max(gaps)

    def box(rs):
        bx0, bx1 = rs[0][0], rs[-1][1]
        seg = bright[:, bx0:bx1 + 1]
        yy = np.where(seg.sum(1) > 0)[0]
        return [bx0 + x0, int(yy.min()) + y0, bx1 + x0, int(yy.max()) + y0]
    ga, bang = box(runs[:cut + 1]), box(runs[cut + 1:])
    return {"board": [x0, y0, x1, y1], "ga": ga, "bang": bang, "bright": bright, "origin": (x0, y0)}


def build_sign(sign):
    """간판의 두 글자를 「불 꺼진 글자」로: 획 모양 그대로 같은 결을 어둡게 한 조각 둘과, 가에 드는 버터색 빛."""
    from PIL import Image, ImageFilter, ImageChops
    import numpy as np
    print("[자산] 간판의 꺼진 글자와 빛")
    day1 = Image.open(latest("day1")).convert("RGB")
    W, H = day1.size
    m = measure_sign(day1)
    ga, bang = m["ga"], m["bang"]
    mid = (ga[2] + bang[0]) // 2
    bx0, by0 = m["origin"]
    full = np.zeros((H, W), dtype=np.uint8)
    full[by0:by0 + m["bright"].shape[0], bx0:bx0 + m["bright"].shape[1]] = m["bright"] * 255
    # 획 가장자리의 반쯤 밝은 보풀까지 덮도록 넉넉히 넓히되, 남색 바탕보다 밝은 털에만 건다(바탕은 그대로)
    arr = np.asarray(day1).astype(float)
    lum = arr.mean(2)
    near = np.asarray(Image.fromarray(full).filter(ImageFilter.MaxFilter(11))).astype(float) / 255
    ramp = np.clip((lum - 78) / 70, 0, 1)
    letters = Image.fromarray((near * ramp * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    # 꺼진 글자: 같은 천의 결을 남기고 밝기만 낮춰 남색 쪽으로 기울인다
    navy = np.array([38, 46, 78], dtype=float)
    dim = arr * 0.52 + navy * 0.20
    dim_im = Image.fromarray(np.clip(dim, 0, 255).astype(np.uint8))
    pad = 10
    out = {}
    for key, bx, keep in [("dimA", [ga[0] - pad, min(ga[1], bang[1]) - pad, mid, max(ga[3], bang[3]) + pad], "L"),
                          ("dimB", [mid, min(ga[1], bang[1]) - pad, bang[2] + pad, max(ga[3], bang[3]) + pad], "R")]:
        c = dim_im.crop(bx).convert("RGBA")
        c.putalpha(letters.crop(bx))
        save_webp(c, key, q=90)
        out[key] = bx
    # 가의 빛: 획 바로 둘레에만 붙는 좁은 버터색 테두리 빛. 획 위에는 얹지 않아 획 끝과 펠트 결이 또렷하게 남고,
    # 남색 천의 결도 몇 픽셀 밖부터는 그대로 보인다(3판 맹검 「빛이 획 가장자리와 천의 결을 흐린다」, 12-04).
    # (방의 획은 들어오지 않게 가 오른쪽 경계 밖은 지운다)
    G = [ga[0] - 30, ga[1] - 30, ga[2] + 30, ga[3] + 30]
    gm = np.asarray(Image.fromarray(full).crop(G)).copy()
    gm[:, mid - G[0]:] = 0
    halo = np.asarray(Image.fromarray(gm).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(6))).astype(float)
    lm = np.asarray(letters.crop(G)).astype(float) / 255
    lm[:, mid - G[0]:] = 0
    ga_alpha = np.clip(halo * 1.2, 0, 255) * (1 - 0.96 * lm)
    glow = Image.new("RGBA", gm.shape[::-1], (245, 196, 69, 0))
    glow.putalpha(Image.fromarray(ga_alpha.astype(np.uint8)))
    save_webp(glow, "glowA", q=90)
    sign.update({"size": [W, H], "board": pct(m["board"], W, H), "ga": pct(ga, W, H), "bang": pct(bang, W, H),
                 "dimA": pct(out["dimA"], W, H), "dimB": pct(out["dimB"], W, H), "glowA": pct(G, W, H)})

    # 확인용 미리 보기(커밋하지 않음): 둘 다 꺼짐 → 가만 켜짐 + 빛
    prev = []
    for lit in (False, True):
        im = day1.copy().convert("RGBA")
        if not lit:
            im.alpha_composite(Image.open(자산 / "dimA.webp").convert("RGBA"), tuple(out["dimA"][:2]))
        im.alpha_composite(Image.open(자산 / "dimB.webp").convert("RGBA"), tuple(out["dimB"][:2]))
        if lit:
            gl = Image.open(자산 / "glowA.webp").convert("RGBA")
            base = im.crop(G).convert("RGB")
            scr = ImageChops.screen(base, Image.composite(gl.convert("RGB"), Image.new("RGB", gl.size, 0), gl.split()[3]))
            im.paste(scr, (G[0], G[1]))
        b = m["board"]
        prev.append(im.crop((b[0] - 20, b[1] - 20, b[2] + 20, b[3] + 20)))
    pv = Image.new("RGB", (prev[0].width, prev[0].height * 2 + 10), "white")
    pv.paste(prev[0].convert("RGB"), (0, 0))
    pv.paste(prev[1].convert("RGB"), (0, prev[0].height + 10))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    pv.save(OUT.parent / "간판_미리보기.jpg", quality=90)


def build_title_sprite(sign):
    """첫 화면 가: 장면에서 몽글만 오려(눌리면 폴짝), 몽글 자리를 메운 바탕과 앞에 선 여행 가방 조각을 만든다."""
    import cv2
    import numpy as np
    from PIL import Image
    print("[자산] 첫 화면 몽글 조각")
    src = Image.open(latest("title")).convert("RGB")
    W, H = src.size
    # 몽글과 여행 가방은 AI 누끼(형태로 가르는 도구)로 오린다 — 색으로 가르면 몽글 밑 그림자까지 딸려 온다
    # 자리(1024×1536 기준, 12-04 「가방」 간판을 넣어 다시 구운 판): 몽글 x 164~502 · y 952~1306, 여행 가방 x 31~236 · y 1137~1336
    RX, RY, RW, RH = 12, 910, 560, 450
    tmp = OUT.parent
    tmp.mkdir(parents=True, exist_ok=True)
    roi_p, cut_p = tmp / "title_roi.png", tmp / "title_roi_cut.png"
    src.crop((RX, RY, RX + RW, RY + RH)).save(roi_p)
    if not cut_p.exists() or cut_p.stat().st_mtime < roi_p.stat().st_mtime - 5:
        subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "tools" / "AI누끼.py"), str(roi_p), "--출력", str(cut_p)], check=True)
    cut = np.asarray(Image.open(cut_p).convert("RGBA"))
    obj = np.zeros((H, W), np.uint8)
    obj[RY:RY + cut.shape[0], RX:RX + cut.shape[1]] = (cut[..., 3] > 110).astype(np.uint8) * 255
    # 여행 가방(올리브 천 + 크림 꼬리표 + 손잡이): 몽글 왼쪽 아래에서 몽글을 가린다.
    # 누끼 안에서 코랄(몽글)이 아닌 덩어리를 가방으로 본다. 몽글 밑단의 가는 크림 바늘땀은 열림 연산으로 떨어져 나간다.
    hsv = cv2.cvtColor(np.asarray(src), cv2.COLOR_RGB2HSV)
    coral = ((hsv[..., 0] <= 9) | (hsv[..., 0] >= 170)) & (hsv[..., 1] > 120)  # 몽글 H 4~6, 가방 · 꼬리표 H 13~18(새벽빛)
    sroi = np.zeros((H, W), bool)
    sroi[1110:1350, 16:250] = True
    case = ((obj > 0) & sroi & ~coral).astype(np.uint8) * 255
    case = cv2.morphologyEx(case, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(case)
    k2 = 1 + int(np.argmax(st2[1:, cv2.CC_STAT_AREA]))
    case = cv2.morphologyEx((lab2 == k2).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) & obj
    body = obj & cv2.bitwise_not(cv2.dilate(case, np.ones((3, 3), np.uint8)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(body)
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    body = (lab == k).astype(np.uint8) * 255
    # 몽글의 가방 뒤 가려진 몫을 둥근 몸 껍질로 메워, 뛰어오를 때 빈자리가 보이지 않게 한다
    cnts, _ = cv2.findContours(body, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    hull = np.zeros_like(body)
    cv2.fillPoly(hull, [cv2.convexHull(max(cnts, key=cv2.contourArea))], 255)
    behind = hull & cv2.bitwise_not(body) & cv2.dilate(case, np.ones((7, 7), np.uint8))
    full_body = body | behind
    bgr = cv2.cvtColor(np.asarray(src), cv2.COLOR_RGB2BGR)
    sprite_rgb = cv2.inpaint(bgr, behind, 7, cv2.INPAINT_TELEA) if behind.any() else bgr
    # 바탕: 몽글 자리를 둘레의 길바닥으로 메운다(뛰어오를 때만 잠깐 보인다). 털 보풀까지 넉넉히 덮어 코랄이 번지지 않게.
    # 가방 자리까지 함께 메워 올리브가 몽글 자리로 번지지 않게 한다(가방 조각이 그 위에 그대로 놓인다).
    hole = cv2.dilate(full_body | case, np.ones((15, 15), np.uint8))
    plate = cv2.inpaint(bgr, hole, 5, cv2.INPAINT_TELEA)
    plate = cv2.cvtColor(plate, cv2.COLOR_BGR2RGB)
    sprite_rgb = cv2.cvtColor(sprite_rgb, cv2.COLOR_BGR2RGB)
    alpha = cv2.GaussianBlur(full_body, (0, 0), 1.1)
    ys, xs = np.where(full_body > 0)
    bx = [int(xs.min()) - 4, int(ys.min()) - 4, int(xs.max()) + 5, int(ys.max()) + 5]
    sp = Image.fromarray(np.dstack([sprite_rgb, alpha]).astype(np.uint8), "RGBA").crop(bx)
    save_webp(sp, "titleMongle", q=88)
    save_webp(Image.fromarray(plate), "titlePlate", q=82)
    ys2, xs2 = np.where(case > 0)
    cb = [int(xs2.min()) - 3, int(ys2.min()) - 3, int(xs2.max()) + 4, int(ys2.max()) + 4]
    ca = cv2.GaussianBlur(case, (0, 0), 0.8)
    cs = Image.fromarray(np.dstack([np.asarray(src), ca]).astype(np.uint8), "RGBA").crop(cb)
    save_webp(cs, "titleCase", q=88)
    sign["title"] = {"size": [W, H], "mongle": pct(bx, W, H), "case": pct(cb, W, H)}
    # 확인용(커밋하지 않음): 바탕만 · 조각을 위로 18px 올린 모습
    chk = Image.fromarray(plate).convert("RGBA")
    chk.alpha_composite(sp, (bx[0], bx[1] - 18))
    chk.alpha_composite(cs, (cb[0], cb[1]))
    side = Image.new("RGB", (1040, 500), "white")
    side.paste(Image.fromarray(plate).crop((0, 900, 560, 1380)).resize((500, 428)), (0, 0))
    side.paste(chk.convert("RGB").crop((0, 900, 560, 1380)).resize((500, 428)), (520, 0))
    side.save(OUT.parent / "첫화면_몽글조각_확인.jpg", quality=88)


def soften_window(im):
    """하루 끝 버스 창밖 거리: 창유리 안에만 렌즈 흐림을 더해, 뭉개진 상점 창 대신 저녁 불빛이 번진 배경으로 읽히게 한다.
    3판 맹검 「창밖 상점 창이 비슷한 주황으로 번지고 경계가 뭉개져 흔한 AI 미니어처 거리처럼 보인다」(12-04). 몽글은 건드리지 않는다."""
    import cv2
    import numpy as np
    from PIL import Image
    rgb = np.asarray(im.convert("RGB"))
    a = rgb.astype(np.float32)
    H, W = a.shape[:2]
    m = np.zeros((H, W), np.float32)
    m[int(H * .255):int(H * .645), int(W * .46):W] = 1  # 오른쪽 큰 창
    m[int(H * .335):int(H * .47), int(W * .145):int(W * .325)] = 1  # 왼쪽 작은 창
    # 몽글(코랄)만 빼기: 창밖의 붉은 차양까지 빠지지 않게 몽글이 앉은 자리 안에서만 찾는다
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    coral = (((hsv[..., 0] < 10) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 100) & (hsv[..., 2] > 110)).astype(np.uint8)
    keep = np.zeros_like(coral)
    keep[int(H * .5):int(H * .79), int(W * .14):int(W * .63)] = 1
    coral = cv2.dilate(coral * keep, np.ones((31, 31), np.uint8))
    m[coral > 0] = 0
    m = cv2.GaussianBlur(m, (0, 0), 16)
    b = cv2.GaussianBlur(a, (0, 0), 9)
    out = a * (1 - m[..., None]) + b * m[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def build_felt():
    """글자 조각에 입힐 펠트 결: 몽글 몸통의 털을 떠서 밝기 결만 남긴(가운데 128) 이음매 없는 타일.
    거울로 이으면 만화경 무늬가 보여서, 반 칸 민 사본과 가장자리를 섞어 잇는다."""
    import cv2
    import numpy as np
    from PIL import Image
    im = Image.open(latest("gotbag")).convert("L")
    cx, cy, s = 520, 665, 120
    g = np.asarray(im.crop((cx - s // 2, cy - s // 2, cx + s // 2, cy + s // 2))).astype(float)
    hp = g - cv2.GaussianBlur(g, (0, 0), 10)
    w1 = np.minimum(np.arange(s), np.arange(s)[::-1]) / (s / 2)
    wt = np.minimum.outer(w1, w1)
    q = np.roll(np.roll(hp, s // 2, 0), s // 2, 1)
    t = hp * wt + q * (1 - wt)
    t = np.clip(t / (t.std() * 2.6), -1, 1) * 72 + 128
    t = cv2.resize(t, (180, 180), interpolation=cv2.INTER_CUBIC)
    save_webp(Image.fromarray(np.clip(t, 0, 255).astype(np.uint8)).convert("RGB"), "felt", q=90)


def build_assets():
    from PIL import Image
    print("[자산] 구운 장면")
    save_webp(Image.open(latest("day1")).convert("RGB"), "day1")
    st = Image.open(latest("street")).convert("RGB")
    save_webp(st, "street")
    save_webp(soften_window(Image.open(latest("dayend"))).resize((800, 1200), Image.LANCZOS), "dayend")
    # 몽글 도와주기: 나방 앞에서 놀란 몽글 → 가방을 받고 폴짝(같은 가게 계산대). 몽글과 나방, 가방이 함께 들어오는 가로 판.
    for n in ["moth", "gotbag"]:
        im = Image.open(latest(n)).convert("RGB")
        s = im.width
        y0, y1 = int(s * 0.234), int(s * 0.820)
        save_webp(im.crop((0, y0, s, y1)).resize((684, 400), Image.LANCZOS), n)
    # 내일의 빵집: 일주일 길 그림의 2번 가게. 내일 읽을 간판 「빵」과 빵 진열창이 함께 들어오게.
    cx, cy = int(.235 * st.width), int(.665 * st.height)
    save_webp(st.crop((cx - 170, cy - 170, cx + 170, cy + 170)).resize((240, 240), Image.LANCZOS), "bakery", q=86)
    build_felt()

    sign = {}
    build_sign(sign)
    build_title_sprite(sign)
    (자산 / "sign.json").write_text(json.dumps(sign, ensure_ascii=False, indent=1), encoding="utf-8")
    print("  sign.json", sign["ga"], sign["title"])

    print("[자산] 옛 판 다섯 장(11-06 맹검의 B)")
    for i, n in enumerate(["1-home", "2-first", "3-step", "4-step", "5-step"], 1):
        p = 옛판 / f"{n}.png"
        if p.exists():
            save_webp(Image.open(p).convert("RGB").resize((300, 649), Image.LANCZOS), f"old{i}", q=80)
        else:
            print("  (없음)", p)

    print("[자산] 글자 연상 그림(한글 단계)")
    for src, dst in [("c-g.webp", "lamp"), ("c-n.webp", "laptop")]:
        save_webp(Image.open(STAGE / "mnemonic" / src).convert("RGBA"), dst, q=88)

    # 이번 판에서 쓰지 않는 옛 자산은 지운다
    for old in ["title", "blurA", "blurB", "puzzled", "happy"]:
        p = 자산 / f"{old}.webp"
        if p.exists():
            p.unlink()
            print("  (지움)", p.name)


def data_uri(p, mime):
    return f"data:{mime};base64," + base64.b64encode(Path(p).read_bytes()).decode()


def build_html():
    src = (HERE / "원고.html").read_text(encoding="utf-8")
    img = {p.stem: data_uri(p, "image/webp") for p in sorted(자산.glob("*.webp"))}
    snd = {}
    for k, p in SOUNDS.items():
        snd[k] = data_uri(p, "audio/mpeg" if p.suffix == ".mp3" else "audio/wav")
    sign = json.loads((자산 / "sign.json").read_text(encoding="utf-8"))
    assets = "const IMG=" + json.dumps(img) + ";\nconst SND=" + json.dumps(snd) + ";\nconst SIGN=" + json.dumps(sign) + ";"
    if "/*%%ASSETS%%*/" not in src:
        sys.exit("원고.html에 /*%%ASSETS%%*/ 자리가 없다")
    html = src.replace("/*%%ASSETS%%*/", assets)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    r = subprocess.run(["node", str(ROOT / "tools" / "lib" / "브랜드폰트.js"), "--심기", str(OUT)],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout.strip() or r.stderr.strip())
    print(f"[지음] {OUT}  {OUT.stat().st_size / 1024 / 1024:.2f}MB")


if __name__ == "__main__":
    if "--자산" in sys.argv:
        build_assets()
    else:
        build_html()
