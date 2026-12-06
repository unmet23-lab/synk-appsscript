# -*- coding: utf-8 -*-
"""몽글 초보 앱 첫 시안을 짓는다(2026-12-04).

    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/짓기.py --자산              # 자산/의 webp를 다시 만든다
    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/짓기.py --자산 길 둘째날     # 그 묶음만 다시 만든다(첫날 · 길 · 둘째날 · 셋째날 · 만들기 · 물건)
    python -X utf8 docs/디자인/몽글앱_첫시안_20261204/짓기.py          # 시안 HTML을 짓는다

--자산은 판/의 구운 PNG(Git 밖 원본)에서 자산/의 작은 webp를 만든다.
  - 1일째 장면의 간판에서 「가」와 「방」의 글자 획을 재서, 불이 꺼진 글자(획만 어둡게 한 조각)와 「가」의 빛 조각을 굽는다.
    1판은 글자 둘레를 네모로 흐렸는데, 같은 간판에서 글자만 초점이 갈려 합성 티가 난다는 맹검 지적(K46)으로 바꿨다.
  - 첫 화면 가의 몽글이 눌리면 폴짝 뛸 수 있게, 장면에서 몽글만 오려 낸 조각 · 몽글 자리를 메운 바탕 · 앞에 서 있는 여행 가방 조각을 만든다.
  - 글자를 만드는 자리는 가게마다 다르다(가방 가게는 빈 천 가방, 빵집은 빈 글자판, 꽃집은 빈 화분 상자). 자모는 화면이 그 위에 올린다.
  - 꽃집 화분은 봉오리 그림 위에 핀 꽃만 하나씩 오려 얹는다(꽃을 다 만들면 하나씩 피어난다).
  - 일주일 길에서는 몽글만 오려 날마다 그날 가게 앞으로 옮기고, 읽게 된 간판 글자에는 버터색 불을 켠다.
  - 둘째 날 빵집 간판의 ㅃ ㅏ ㅇ은 따로 끄고 켜고, 휴지는 방에 흔들리고 빵에 가만히 있게 따로 오린다.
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
    "bang": STAGE / "voice" / "1161.mp3",       # 방
    "bbang": STAGE / "voice" / "11md.mp3",      # 빵
    "b": STAGE / "voice" / "11jg.mp3",          # 브
    "bb": STAGE / "voice" / "11zs.mp3",         # 쁘
    "ang": STAGE / "voice" / "12zd.mp3",        # 앙
    "gong": STAGE / "voice" / "y5x.mp3",        # 공
    "baguni": STAGE / "voice" / "115gy98zbc.mp3",  # 바구니
    "achieve": STAGE / "sound" / "achieve.wav",
    "earn": STAGE / "sound" / "earn.wav",
    "mii": STAGE / "sound" / "mongle-mii.wav",
    "miyu": STAGE / "sound" / "mongle-miyu.wav",
    # 셋째 날 꽃집. 「꽃」은 승인 목록에 없어 같은 목소리 · 같은 설정으로 하나만 새로 만들었다(README 「소리」)
    "o": STAGE / "voice" / "1350.mp3",          # 오
    "kk": STAGE / "voice" / "ytg.mp3",          # 끄
    "at": STAGE / "voice" / "12yz.mp3",         # 앋(글자 아래 ㅊ의 소리)
    "kkot": 자산 / "kkot.mp3",                   # 꽃
    # 넷째 날 카페. 「코피」는 승인 목록에 없어 꽃과 같은 목소리 · 같은 설정으로 하나만 새로 만들었다
    "eo": STAGE / "voice" / "131w.mp3",         # 어
    "i": STAGE / "voice" / "13ec.mp3",          # 이
    "k": STAGE / "voice" / "1564.mp3",          # 크
    "p": STAGE / "voice" / "162s.mp3",          # 프
    "keo": STAGE / "voice" / "14v8.mp3",        # 커
    "pi": STAGE / "voice" / "164c.mp3",         # 피
    "keopi": STAGE / "voice" / "14v8164c.mp3",  # 커피
    "kaetawo": STAGE / "voice" / "14tf158g139o.mp3",  # 캣타워
    "piano": STAGE / "voice" / "164c12ysz20.mp3",     # 피아노
    "kopi": 자산 / "kopi.mp3",                   # 코피
    # 다섯째 날 라면집. 「리본」 · 「면」 · 「가면」은 승인 목록에 없어 꽃과 같은 목소리 · 같은 설정으로 새로 만들었다
    "r": STAGE / "voice" / "10ms.mp3",          # 르
    "m": STAGE / "voice" / "1134.mp3",          # 므
    "yeo": STAGE / "voice" / "133g.mp3",        # 여
    "an": STAGE / "voice" / "12yw.mp3",         # 안(글자 아래 ㄴ의 소리)
    "ra": STAGE / "voice" / "108s.mp3",         # 라
    "ramyeon": STAGE / "voice" / "108s10tw.mp3",  # 라면
    "mun": STAGE / "voice" / "10zc.mp3",        # 문
    "myeon": 자산 / "myeon.mp3",                 # 면
    "ribbon": 자산 / "ribbon.mp3",               # 리본
    "gamyeon": 자산 / "gamyeon.mp3",             # 가면
    # 여섯째 날 책방: 모두 한글 단계의 승인 소리
    "ch": STAGE / "voice" / "14ps.mp3",         # 츠(앞에 온 ㅊ)
    "ae": STAGE / "voice" / "12zk.mp3",         # 애
    "ak": STAGE / "voice" / "12yt.mp3",         # 악(글자 아래 ㄱ의 소리)
    "cha": STAGE / "voice" / "14bs.mp3",        # 차
    "chae": STAGE / "voice" / "14ck.mp3",       # 채
    "chaek": STAGE / "voice" / "14cl.mp3",      # 책
    # 일곱째 날 학교. 「학」은 새로 만든 넷이 모두 허 · 헉으로 들려, 승인된 학교(1655y8g)의 앞 글자를 받침 ㄱ이 막히는 자리에서 잘랐다.
    # 「하교」(간판 읽기에서 견줄 소리)는 꽃과 같은 목소리 · 같은 설정으로 새로 만들었다(README 「소리」)
    "yo": STAGE / "voice" / "1384.mp3",         # 요
    "h": STAGE / "voice" / "16j4.mp3",          # 흐
    "hae": STAGE / "voice" / "165w.mp3",        # 해
    "gyo": STAGE / "voice" / "y8g.mp3",         # 교
    "hakgyo": STAGE / "voice" / "1655y8g.mp3",  # 학교
    "hak": 자산 / "hak.mp3",                     # 학
    "hagyo": 자산 / "hagyo.mp3",                 # 하교
    # 여덟째 날 버스(둘째 주 첫날). 「버스」 · 「버거」는 승인 목록에 없어 같은 목소리 · 같은 설정으로 새로 만들었다(씨앗 1005: 1003 · 1004는 끝이 올라가 묻는 말로 들렸다)
    "s": STAGE / "voice" / "12g4.mp3",          # 스(ㅅ의 소리)
    "eu": STAGE / "voice" / "13cs.mp3",         # 으
    "beo": STAGE / "voice" / "118k.mp3",        # 버
    "seu": STAGE / "voice" / "12g4.mp3",        # 스
    "san": STAGE / "voice" / "1228.mp3",        # 산
    "beoseu": 자산 / "beoseu.mp3",               # 버스
    "beogeo": 자산 / "beogeo.mp3",               # 버거
    # 아홉째 날 우유(둘째 주 둘째 날). 우 · 유 · 우유 · 오이는 모두 승인 목록에 있다
    "u": STAGE / "voice" / "138w.mp3",          # 우(ㅜ의 소리)
    "yu": STAGE / "voice" / "13c0.mp3",         # 유(ㅠ의 소리)
    "uyu": STAGE / "voice" / "138w13c0.mp3",    # 우유
    "oi": STAGE / "voice" / "135013ec.mp3",     # 오이
    # 열째 날 피자(둘째 주 셋째 날). 즈 · 자 · 피자는 승인 목록에 있고, 쪽지에 잘못 쓴 피사는 같은 목소리로 새로 굽고 청취 관문을 넘겼다
    # (받아쓰기는 흔한 낱말 피서로 적었지만 끝 모음의 F1 · F2가 승인된 피자의 아와 같고 끝이 내려가 물음처럼 들리지 않는다)
    "j": STAGE / "voice" / "13t4.mp3",          # 즈(ㅈ의 소리)
    "ja": STAGE / "voice" / "13f4.mp3",         # 자
    "pija": STAGE / "voice" / "164c13f4.mp3",   # 피자
    "pisa": 자산 / "pisa.mp3",                   # 피사
    "chijeu": STAGE / "voice" / "14rc13t4.mp3", # 치즈(열째 날 혼자 읽기)
    "saja": STAGE / "voice" / "122413f4.mp3",   # 사자(열째 날 혼자 읽기)
    # 열한째 날 약국(둘째 주 넷째 날). 야 · 약 · 국 · 야구 · 여우는 승인 목록에 있고, 약국 · 양파는 같은 목소리로 새로 굽고 청취 관문을 넘겼다
    # (약국은 씨앗 1003: 1005는 국에서 끝이 올라 물음으로 들렸다. 양파는 씨앗 1004: 1003 · 1005 · 1006 · 1007은 파에서 끝이 올라 물음으로 들렸고,
    #  받아쓰기가 영포로 적었지만 첫 모음 F1 · F2가 승인된 야와, 끝 모음이 승인된 파와 같았다. 1004는 「양파」로 받아썼다)
    "ya": STAGE / "voice" / "130c.mp3",         # 야(ㅑ의 소리)
    "yak": STAGE / "voice" / "130d.mp3",        # 약
    "guk": STAGE / "voice" / "y99.mp3",         # 국
    "yagu": STAGE / "voice" / "130cy98.mp3",    # 야구(간판을 잘못 읽은 소리)
    "yakguk": 자산 / "yakguk.mp3",               # 약국
    "yangpa": 자산 / "yangpa.mp3",               # 양파(열한째 날 혼자 읽기)
    "yeou": STAGE / "voice" / "133g138w.mp3",   # 여우(열한째 날 혼자 읽기)
    # 열두째 날 케이크 가게(둘째 주 다섯째 날). 크는 넷째 날의 k와 같은 녹음이다. 에 · 케 · 케이크 · 게 · 메뉴 · 머리는 승인 목록에 있고, 케이블은 같은 목소리로 새로 굽고 청취 관문을 넘겼다
    # (씨앗 1003은 묶어 들은 판과 따로 들은 판이 갈려 확인으로 남았고, 1004 · 1005는 둘 다 통과했다. 끝 음높이가 내려가 물음으로 들리지 않는 1004를 쓴다)
    "e": STAGE / "voice" / "132o.mp3",          # 에(ㅔ의 소리)
    "ke": STAGE / "voice" / "14w0.mp3",         # 케
    "keikeu": STAGE / "voice" / "14w013ec1564.mp3",  # 케이크
    "keibeul": 자산 / "keibeul.mp3",             # 케이블(간판을 잘못 읽은 소리)
    "ge": STAGE / "voice" / "y30.mp3",          # 게(쪽지 고치기)
    "menyu": STAGE / "voice" / "10t0z90.mp3",   # 메뉴(열두째 날 혼자 읽기)
    "meori": STAGE / "voice" / "10s810oc.mp3",  # 머리(열두째 날 혼자 읽기)
}


def latest(name):
    files = sorted(판.glob(f"{name}_*.png"))
    if not files:
        sys.exit(f"구운 그림이 없다: 판/{name}_*.png")
    return files[-1]


def save_webp(im, name, q=82, lossless=False):
    자산.mkdir(exist_ok=True)
    p = 자산 / f"{name}.webp"
    im.save(p, "WEBP", quality=q, method=6, lossless=lossless, exact=lossless)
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


def lit_letters(a, al, tint=(252, 198, 80)):
    """읽을 수 있게 된 글자: 같은 펠트 결을 남긴 채 버터색으로 물들인다(길의 간판과 같은 빛깔)."""
    import numpy as np
    from PIL import Image
    lum = a.mean(2)
    ref = float(np.percentile(lum[al > .8], 70))
    rgb = np.array(tint, np.float32) * np.clip(lum / ref, .5, 1.1)[..., None]
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(al * 255, 0, 255)]).astype(np.uint8), "RGBA")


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
        save_webp(lit_letters(arr[bx[1]:bx[3], bx[0]:bx[2]], np.asarray(letters.crop(bx)).astype(float) / 255), key.replace("dim", "lit"), q=92)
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
                 "dimA": pct(out["dimA"], W, H), "dimB": pct(out["dimB"], W, H), "litA": pct(out["dimA"], W, H), "litB": pct(out["dimB"], W, H), "glowA": pct(G, W, H)})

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


def merge_sign(**new):
    """자산/sign.json에 이번에 잰 자리만 얹는다(나머지는 그대로)."""
    p = 자산 / "sign.json"
    cur = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    cur.update(new)
    p.write_text(json.dumps(cur, ensure_ascii=False, indent=1), encoding="utf-8")


def nukki(im, name):
    """AI 누끼(형태로 가르는 도구)로 오린 그림을 받는다. 같은 그림이면 지난번에 오린 것을 그대로 쓴다."""
    import io
    from PIL import Image
    OUT.parent.mkdir(parents=True, exist_ok=True)
    roi, cut = OUT.parent / f"{name}_roi.png", OUT.parent / f"{name}_cut.png"
    buf = io.BytesIO()
    im.save(buf, "PNG")
    if not (roi.exists() and cut.exists() and roi.read_bytes() == buf.getvalue()):
        roi.write_bytes(buf.getvalue())
        subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "tools" / "AI누끼.py"), str(roi), "--출력", str(cut)], check=True)
    return Image.open(cut).convert("RGBA")


def lowfill(img, known, sig=(6, 12, 24, 48, 96)):
    """가린 자리의 은은한 빛깔을 둘레에서 부드럽게 이어 온다(넓은 자리일수록 더 멀리서)."""
    import cv2
    import numpy as np
    out, done = np.zeros_like(img), np.zeros(img.shape[:2], np.float32)
    kf = known.astype(np.float32)
    for s in sig:
        k = cv2.GaussianBlur(kf, (0, 0), s)
        v = cv2.GaussianBlur(img * kf[..., None], (0, 0), s) / np.maximum(k, 1e-6)[..., None]
        take = (done < 1) & (k > .06)
        out[take] = v[take]
        done[take] = 1
    return out


def retexture(img, srcs, area, patch=30, sigma=7, seed=7):
    """펠트 털 결만 다른 자리에서 조각으로 떠다 겹쳐, 메운 자리가 뭉개져 보이지 않게 한다."""
    import cv2
    import numpy as np
    rng = np.random.default_rng(seed)
    hp = img - cv2.GaussianBlur(img, (0, 0), sigma)
    acc, ww = np.zeros_like(img), np.zeros(img.shape[:2], np.float32)
    h = np.hanning(patch + 2)[1:-1]
    win = np.outer(h, h).astype(np.float32)
    for y in range(area[1] - patch, area[3] + patch, patch // 2):
        for x in range(area[0] - patch, area[2] + patch, patch // 2):
            s = srcs[rng.integers(0, len(srcs))]
            sx, sy = int(rng.integers(s[0], s[2] - patch)), int(rng.integers(s[1], s[3] - patch))
            pt = hp[sy:sy + patch, sx:sx + patch]
            if rng.random() < .5:
                pt = pt[:, ::-1]
            y0, x0, y1, x1 = max(0, y), max(0, x), min(img.shape[0], y + patch), min(img.shape[1], x + patch)
            if y1 <= y0 or x1 <= x0:
                continue
            wv = win[y0 - y:y1 - y, x0 - x:x1 - x]
            acc[y0:y1, x0:x1] += pt[y0 - y:y1 - y, x0 - x:x1 - x] * wv[..., None]
            ww[y0:y1, x0:x1] += wv ** 2
    return acc / np.sqrt(np.maximum(ww, 1e-6))[..., None]


def letter_groups(im, box, thr, lo, span, amin, reach=7, red=False, green=False):
    """간판 네모(box) 안의 크림색 글자 획을 덩이마다 갈라, 보풀까지 부드러운 알파로 낸다. [(덩이 네모, 알파)] · 왼쪽 위부터.
    red=True는 붉은 간판용: 붉은 바탕 털은 초록이 낮고 크림 글자와 그 옆면은 초록이 높아, 초록으로 재면 바탕 털이 섞이지 않는다.
    green=True는 초록 간판용으로 같은 까닭에 빨강으로 잰다."""
    import cv2
    import numpy as np
    x0, y0, x1, y1 = box
    a = np.asarray(im.convert("RGB")).astype(np.float32)[y0:y1, x0:x1]
    b = cv2.morphologyEx((a.sum(2) > thr).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(b)
    ids = sorted([i for i in range(1, n) if st[i, 4] > amin], key=lambda i: (st[i, 0] + st[i, 1] * .01))
    dist = np.stack([cv2.distanceTransform((lab != i).astype(np.uint8), cv2.DIST_L2, 5) for i in ids])
    own = np.argmin(dist, 0)
    ramp = np.clip(((a[..., 0] if green else a[..., 1] if red else a.mean(2)) - lo) / span, 0, 1) * np.clip((reach + 1 - dist.min(0)) / 2, 0, 1)
    out = []
    for k, i in enumerate(ids):
        al = cv2.GaussianBlur((ramp * (own == k) * 255).astype(np.uint8), (0, 0), .7)
        out.append(([int(st[i, 0]) + x0, int(st[i, 1]) + y0, int(st[i, 0] + st[i, 2]) + x0, int(st[i, 1] + st[i, 3]) + y0], al))
    return out


def board_fill(a, area, blanks, patch):
    """간판의 빈 자리(blanks)에서 줄마다의 빛깔과 털 결을 떠, 글자를 지운 자리(area)를 메울 그림을 낸다."""
    import numpy as np
    X0, Y0, X1, Y1 = area
    gx, gy = min([X0] + [b[0] for b in blanks]), min([Y0] + [b[1] for b in blanks])
    big = a[gy:max([Y1] + [b[3] for b in blanks]), gx:max([X1] + [b[2] for b in blanks])]
    tex = retexture(big, [(b[0] - gx, b[1] - gy, b[2] - gx, b[3] - gy) for b in blanks],
                    [X0 - gx, Y0 - gy, X1 - gx, Y1 - gy], patch=patch, sigma=6)[Y0 - gy:Y1 - gy, X0 - gx:X1 - gx]
    rows = np.median(np.concatenate([a[Y0:Y1, b[0]:b[2]] for b in blanks], 1), 1)
    rows = np.stack([np.convolve(np.pad(rows[:, c], 12, mode="edge"), np.ones(25) / 25, "valid") for c in range(3)], 1)
    return np.repeat(rows[:, None, :], X1 - X0, 1) + tex


def sign_overlays(arr, box, names, rest, blanks, dark_k, tex_k, lit_key, glow_key, glow_col):
    """간판 글자를 끄고 켜는 조각: 아직 못 읽는 글자를 하나씩 끄는 그림(names), 다 켜진 글자(lit_key), 획 둘레의 빛(glow_key).
    rest는 이미 배워 늘 켜 두는 글자(없으면 None). 자리는 원본 그림의 %로 낸다.
    꺼진 글자는 간판 천을 되살린 바탕 위에, 결이 살아 있는 어두운 펠트 글자로 놓는다
    (밝은 글자에 어두운 덮개만 얹으면 둘레에 밝은 테가 남고 납작한 고무처럼 보였다. 이은 판 미학 맹검, 12-04)"""
    import cv2
    import numpy as np
    from PIL import Image
    H, W = arr.shape[:2]
    x0, y0, x1, y1 = box
    allm = np.max(np.stack([v[1] for v in names.values()] + ([rest[1]] if rest else [])), 0)
    full = allm.astype(np.float32) / 255
    board = board_fill(arr, box, blanks, 30)
    inner = cv2.GaussianBlur(cv2.erode(full, np.ones((5, 5), np.uint8)), (0, 0), .9)
    under = np.roll(cv2.GaussianBlur(cv2.dilate(inner, np.ones((5, 5), np.uint8)), (0, 0), 5), 3, 0)
    soft = cv2.GaussianBlur(arr, (0, 0), 8)[y0:y1, x0:x1]
    dark = np.clip(soft * np.array(dark_k, np.float32) + (arr[y0:y1, x0:x1] - soft) * np.array(tex_k, np.float32), 0, 255)
    off = board * (1 - .42 * under[..., None])
    off = off * (1 - inner[..., None]) + dark * inner[..., None]
    info = {}
    for key, (bb, al) in names.items():
        mine = cv2.GaussianBlur(cv2.dilate((al > 10).astype(np.float32), np.ones((13, 13), np.uint8)), (0, 0), 2.2)
        if rest:
            mine = np.clip(mine * (1 - cv2.GaussianBlur(cv2.dilate((rest[1] > 10).astype(np.float32), np.ones((5, 5), np.uint8)), (0, 0), 1.2)), 0, 1)
        yy, xx = np.where(mine > .03)
        g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
        c = np.dstack([np.clip(off, 0, 255), mine * 255])[g[1]:g[3], g[0]:g[2]].astype(np.uint8)
        save_webp(Image.fromarray(c, "RGBA"), key, q=92)
        info[key] = pct([g[0] + x0, g[1] + y0, g[2] + x0, g[3] + y0], W, H)
    save_webp(lit_letters(arr[y0:y1, x0:x1], full, (255, 196, 84)), lit_key, q=92)
    info[lit_key] = pct(box, W, H)
    halo = cv2.GaussianBlur(cv2.dilate((allm > 120).astype(np.uint8) * 255, np.ones((9, 9), np.uint8)), (0, 0), 6).astype(np.float32)
    ga = np.clip(halo * 1.2, 0, 255) * (1 - .96 * allm.astype(np.float32) / 255)
    # 붉은 간판 위에서는 버터색 빛이 초록으로 기울어 보여 주황 쪽으로 조금 데운다
    glow = Image.new("RGBA", (x1 - x0, y1 - y0), (*glow_col, 0))
    glow.putalpha(Image.fromarray(ga.astype(np.uint8)))
    save_webp(glow, glow_key, lossless=True)
    info[glow_key] = pct(box, W, H)
    yy, xx = np.where(allm > 120)
    info["word"] = pct([int(xx.min()) + x0, int(yy.min()) + y0, int(xx.max()) + x0, int(yy.max()) + y0], W, H)
    return info


def two_bieup(im, box, thr, lo, span, amin, reach, red, blanks, squeeze=.85, gap=13, patch=30, shade=.42, sh=3):
    """간판에 붙어 구워진 ㅃ(기둥 셋)을 ㅂ 두 개로 고친다. 한글을 처음 배우는 사람이 배운 모양 그대로 간판에서 만나야 한다.
    붙은 ㅃ의 왼쪽 반과 오른쪽 반으로 온전한 ㅂ 하나를 짓고 나란히 둘 놓는다(둘째는 좌우로 뒤집어 털 결이 겹쳐 보이지 않게).
    blanks는 글자가 없는 빈 간판 자리: 지운 자리의 빛깔과 털 결을 여기서 뜬다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    x0, y0, x1, y1 = box
    parts = letter_groups(im, box, thr, lo, span, amin, reach=reach, red=red)
    top = min(parts, key=lambda q: q[0][0] + q[0][1] * .5)
    L, T, R, B = top[0]
    al = top[1].astype(np.float32) / 255
    others = np.max(np.stack([q[1] for q in parts if q is not top]), 0).astype(np.float32) / 255
    h = B - T
    prof = al[int(T - y0 + h * .54):int(T - y0 + h * .74)].mean(0)[L - x0:R - x0]
    holes, run = [], None
    for i, v in enumerate(prof):
        if v < .45 and run is None:
            run = i
        if (v >= .45 or i == len(prof) - 1) and run is not None:
            if 3 <= run and i <= len(prof) - 3:
                holes.append((run + i) / 2)
            run = None
    if len(holes) != 2:
        sys.exit(f"붙은 ㅃ의 구멍이 둘이 아니다: {holes}")
    c1, c2 = L + int(round(holes[0])), L + int(round(holes[1]))
    m = max(4, reach - 2)
    ya, yb, f = T - m, B + m, max(2, int(round((R - L) / 40)))

    def tile(src):
        l, r, w = src[ya:yb, L - m:c1 + f], src[ya:yb, c2 - f:R + m], np.linspace(1, 0, 2 * f)
        w = w[:, None] if l.ndim == 3 else w
        return np.concatenate([l[:, :-2 * f], l[:, -2 * f:] * w + r[:, :2 * f] * (1 - w), r[:, 2 * f:]], 1)

    full = np.zeros(a.shape[:2], np.float32)
    full[y0:y1, x0:x1] = al
    rgb, ma = tile(a), tile(full)
    W1 = int(round((rgb.shape[1] - 2 * m) * squeeze)) + 2 * m
    rgb, ma = (cv2.resize(q, (W1, q.shape[0]), interpolation=cv2.INTER_AREA) for q in (rgb, ma))
    # 지운 자리: 같은 줄의 빈 간판에서 빛깔을 잇고 털 결을 겹친다
    px = 4 * m + 24
    X0, Y0, X1, Y1 = L - px, T - m - 14, R + m + 14, B + m + 14
    sub = a[Y0:Y1, X0:X1]
    fill = board_fill(a, (X0, Y0, X1, Y1), blanks, patch)
    hole, keep = np.zeros(a.shape[:2], np.float32), np.zeros(a.shape[:2], np.float32)
    hole[y0:y1, x0:x1] = cv2.dilate((al > .04).astype(np.uint8), np.ones((m + 5, m + 5), np.uint8))
    keep[y0:y1, x0:x1] = cv2.dilate((others > .04).astype(np.uint8), np.ones((5, 5), np.uint8))
    mk = (cv2.GaussianBlur(hole, (0, 0), 2) * (1 - cv2.GaussianBlur(keep, (0, 0), 1)))[Y0:Y1, X0:X1, None]
    out = a.copy()
    out[Y0:Y1, X0:X1] = sub * (1 - mk) + fill * mk
    inner = W1 - 2 * m
    total = inner * 2 + gap
    start = R - total + int(round((total - (R - L)) * .22))
    place, col = np.zeros(a.shape[:2], np.float32), np.zeros_like(a)
    for k in range(2):
        t, mm = (rgb, ma) if k == 0 else (rgb[:, ::-1], ma[:, ::-1])
        sx = start + k * (inner + gap) - m
        use = mm > place[ya:yb, sx:sx + W1]
        col[ya:yb, sx:sx + W1][use] = t[use]
        place[ya:yb, sx:sx + W1] = np.maximum(place[ya:yb, sx:sx + W1], mm)
    place = place * (1 - np.clip(cv2.GaussianBlur(keep, (0, 0), 1.6) * 1.6 - .3, 0, 1))
    under = np.roll(cv2.GaussianBlur(cv2.dilate((place > .5).astype(np.float32), np.ones((3, 3), np.uint8)), (0, 0), max(1.5, m / 2.6)), sh, 0)
    under = under * (1 - cv2.GaussianBlur(keep, (0, 0), 1)) * shade
    out = out * (1 - under[..., None] * (1 - place[..., None]))
    out = out * (1 - place[..., None]) + col * place[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def street_src():
    """일주일 길 원본. 빵집 간판의 ㅃ을 고친 것을 모든 묶음이 함께 쓴다."""
    from PIL import Image
    return two_bieup(Image.open(latest("street")).convert("RGB"), (138, 898, 338, 988), 440, 92, 70, 60, 7, False,
                     [(140, 906, 194, 980), (290, 906, 338, 980)], gap=4, patch=12, shade=.3, sh=1)


def build_things():
    """글자를 닮은 물건 넷(ㄱ 가로등 · ㄴ 노트북 · ㅂ 바구니 · ㅇ 공): 흰 바탕에 구운 한 장에서 하나씩 오린다. 그림자는 화면이 입힌다.
    (한글 단계의 그림은 오린 자리가 거칠고 작아, 흰 바탕에서 희끗한 테와 잘린 그림자가 보였다. 이은 판 미학 맹검, 12-04)"""
    import cv2
    import numpy as np
    from PIL import Image
    print("[자산] 글자를 닮은 물건")
    im = Image.open(latest("things")).convert("RGB")
    q = im.width // 2
    for name, (cx, cy) in {"lamp": (0, 0), "laptop": (1, 0), "basket": (0, 1), "ball": (1, 1)}.items():
        cut_object(im.crop((cx * q, cy * q, cx * q + q, cy * q + q)), name)


def cut_object(part, name):
    """흰 바탕에 구운 물건 하나를 오려 자산/<name>.webp로 둔다(높이 452 이하). 발치에 남은 옅은 회색 그림자는 걷는다
    (물건 속 크림색은 바깥과 이어지지 않아 그대로 남는다)."""
    import cv2
    import numpy as np
    from PIL import Image
    al = np.asarray(nukki(part.resize((part.width * 2, part.height * 2), Image.LANCZOS), f"thing_{name}").split()[3].resize(part.size, Image.LANCZOS)).astype(np.float32) / 255
    a = np.asarray(part).astype(np.float32)
    mx, mn = a.max(2), a.min(2)
    pale = ((mx - mn) / np.maximum(mx, 1) < .09) & (mn > 150)
    seed = al < .05
    n, lab = cv2.connectedComponents((pale | seed).astype(np.uint8))
    al = np.where(np.isin(lab, np.unique(lab[seed])) & pale, 0, al)
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx((al > .5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)))
    body = (lab == 1 + int(np.argmax(st[1:, 4]))).astype(np.uint8)
    al = np.clip(cv2.GaussianBlur((al * cv2.dilate(body, np.ones((5, 5), np.uint8))).astype(np.float32), (0, 0), .7), 0, 1)
    ys, xs = np.where(al > .06)
    o = Image.fromarray(np.dstack([a, al * 255]).astype(np.uint8), "RGBA").crop((int(xs.min()) - 2, int(ys.min()) - 2, int(xs.max()) + 3, int(ys.max()) + 3))
    k = min(1, 452 / o.height)
    save_webp(o.resize((round(o.width * k), round(o.height * k)), Image.LANCZOS), name, q=90)


def build_play():
    """글자를 만드는 자리: 가방 가게는 천 가방, 빵집은 글자판. 빈 판과 앞의 나무 탁자 자리를 재 둔다(글자 조각은 화면이 올린다)."""
    from PIL import Image
    print("[자산] 글자를 만드는 자리")
    top, info = 170, {}
    for name, panel, table in [("tote", (71, 530, 946, 1110), 1137), ("board", (80, 491, 937, 1091), 1132), ("planter", (60, 542, 964, 1050), 1090),
                               ("mug", (50, 505, 866, 1060), 1095), ("pot", (90, 512, 934, 1060), 1095),
                               ("crate", (68, 528, 960, 1031), 1085), ("desk7", (68, 530, 953, 1029), 1088),
                               ("board8", (72, 527, 942, 1040), 1090), ("board9", (72, 524, 948, 1040), 1088),
                               ("board10", (76, 523, 943, 1042), 1095), ("board11", (75, 517, 947, 1047), 1098), ("board12", (75, 514, 949, 1052), 1100)]:
        im = Image.open(latest(name)).convert("RGB")
        W, H = im.size
        c = im.crop((0, top, W, H))
        save_webp(c, name, q=84)
        info[name] = {"size": list(c.size), "panel": pct([panel[0], panel[1] - top, panel[2], panel[3] - top], *c.size),
                      "table": round((table - top) / c.height * 100, 3)}
    info["planter"]["bloom"] = build_bloom(top)
    info["mug"]["bloom"] = build_steam(top)
    info["pot"]["bloom"] = build_noodles(top)
    info["crate"]["bloom"] = build_books(top)
    info["desk7"]["bloom"] = build_cap(top)
    info["board8"]["bloom"] = build_bus(top)
    info["board9"]["bloom"] = build_milk(top)
    info["board10"]["bloom"] = build_pizza(top)
    info["board11"]["bloom"] = build_med(top)
    info["board12"]["bloom"] = build_cake(top)
    merge_sign(play=info)


def build_steam(top):
    """카페 머그: 빈 머그(mug)와 같은 구도로 김이 오르는 그림(mug2)에서 테두리 위 왼쪽의 김만 오린다.
    둘레 빛깔은 빈 머그 그림에 맞춘다. 화면에서는 다 만든 뒤 아래에서 천천히 떠오른다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("mug")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("mug2")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = 96, 200, 456, 506  # 테두리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d0 = np.abs(cv2.GaussianBlur(A, (0, 0), 2) - cv2.GaussianBlur(B, (0, 0), 2)).sum(2)
    known = cv2.erode((d0 < 40).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    ks = cv2.GaussianBlur(known, (0, 0), 24) + 1e-4
    B2 = np.clip(B + cv2.GaussianBlur((A - B) * known[..., None], (0, 0), 24) / ks[..., None], 0, 255)
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.2) - cv2.GaussianBlur(B2, (0, 0), 1.2)).sum(2)
    # 김은 가늘어서 차이의 크기를 그대로 알파로 쓰되, 작은 얼룩(바탕의 잔결 차이)은 버린다
    al = np.clip((d - 16) / 54, 0, 1)
    m = cv2.morphologyEx((al > .3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.isin(lab, [i for i in range(1, n) if st[i, 4] > 220]).astype(np.uint8)
    al = cv2.GaussianBlur(al * cv2.dilate(keep, np.ones((11, 11), np.uint8)), (0, 0), .8)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B2, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "steam1", q=90)
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "steam1"
    # 확인용(커밋하지 않음): 빈 머그 위에 김을 얹은 모습과 김 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "steam1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 120, W * 2 + 10, 640)).save(OUT.parent / "김_확인.jpg", quality=90)
    return [o]


def build_noodles(top):
    """라면집 냄비: 빈 냄비(pot)와 같은 구도로 면이 담긴 그림(pot2)에서 테두리 위 왼쪽의 면 · 달걀 · 김만 오린다.
    면 무더기는 속까지 꽉 채우고(바탕 빛과 비슷한 노란 면이 비치지 않게), 가는 김은 차이의 크기를 그대로 알파로 쓴다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("pot")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("pot2")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = 90, 196, 468, 540  # 테두리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d0 = np.abs(cv2.GaussianBlur(A, (0, 0), 2) - cv2.GaussianBlur(B, (0, 0), 2)).sum(2)
    known = cv2.erode((d0 < 40).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    ks = cv2.GaussianBlur(known, (0, 0), 24) + 1e-4
    B2 = np.clip(B + cv2.GaussianBlur((A - B) * known[..., None], (0, 0), 24) / ks[..., None], 0, 255)
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.2) - cv2.GaussianBlur(B2, (0, 0), 1.2)).sum(2)
    al = np.clip((d - 16) / 54, 0, 1)
    m = cv2.morphologyEx((al > .3).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.isin(lab, [i for i in range(1, n) if st[i, 4] > 220]).astype(np.uint8)
    # 면 무더기(가장 큰 덩이): 테두리 바로 위의 덩이를 닫고 속을 채운다
    heap = np.zeros_like(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    cnt, _ = cv2.findContours(cv2.morphologyEx((lab == big).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(heap, cnt, -1, 1, -1)
    al = np.maximum(al, cv2.GaussianBlur(heap.astype(np.float32), (0, 0), 1.2))
    al = cv2.GaussianBlur(al * cv2.dilate(np.maximum(keep, heap), np.ones((11, 11), np.uint8)), (0, 0), .8)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B2, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "noodles1", q=90)
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "noodles1"
    # 확인용(커밋하지 않음): 빈 냄비 위에 면을 얹은 모습과 면이 담긴 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "noodles1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 150, W * 2 + 10, 640)).save(OUT.parent / "면_확인.jpg", quality=90)
    return [o]


def build_books(top):
    """책방 상자: 빈 상자(crate)와 같은 구도로 책이 꽂힌 그림(crate2)에서 위 가장자리 위 왼쪽의 책 줄만 오린다.
    책은 속이 꽉 찬 덩이라, 차이가 가장 큰 덩이를 닫고 속을 채워 알파로 쓴다(뒤 덤불의 작은 차이는 버린다)."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("crate")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("crate2")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = 50, 360, 480, 506  # 상자 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 40).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    cnt, _ = cv2.findContours((lab == big).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    fill = np.zeros_like(m)
    cv2.drawContours(fill, cnt, -1, 1, -1)
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "books1", q=90)
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "books1"
    # 확인용(커밋하지 않음): 빈 상자 위에 책을 얹은 모습과 책이 꽂힌 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "books1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 250, W * 2 + 10, 700)).save(OUT.parent / "책_확인.jpg", quality=90)
    return [o]


def build_cap(top):
    """학교 교탁: 빈 교탁(desk7)과 같은 구도로 몽글이 학사모를 쓴 그림(desk7b)에서 모자만 오린다.
    모자는 속이 꽉 찬 덩이라 차이가 가장 큰 덩이를 닫고 속을 채운다. 화면에서는 다 만든 뒤 위에서 살짝 내려앉는다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("desk7")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("desk7b")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = 470, 250, 790, 440  # 몽글 머리 위
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 60).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    cnt, _ = cv2.findContours((lab == big).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    fill = np.zeros_like(m)
    cv2.drawContours(fill, cnt, -1, 1, -1)
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "cap1", q=90)
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "cap1"
    o["c"] = "cap"
    # 확인용(커밋하지 않음): 빈 교탁 위 몽글에 모자를 얹은 모습과 모자를 쓴 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "cap1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 220, W * 2 + 10, 560)).save(OUT.parent / "학사모_확인.jpg", quality=90)
    return [o]


def build_bus(top):
    """정류장 안내판: 빈 판(board8)과 같은 구도로 판 뒤 왼쪽에 버스가 들어온 그림(board8b)에서 판 위로 보이는 버스만 오린다.
    버스는 속이 꽉 찬 덩이라 차이가 가장 큰 덩이를 닫고 속을 채운다. 화면에서는 다 만든 뒤 왼쪽에서 짧게 미끄러져 들어와 선다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("board8")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("board8b")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    x0, y0, x1, y1 = 40, 300, 560, 506  # 판 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 50).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    cnt, _ = cv2.findContours((lab == big).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    fill = np.zeros_like(m)
    cv2.drawContours(fill, cnt, -1, 1, -1)
    # 판 위 가장자리 아래로는 내려오지 않는다(판이 버스를 가린다)
    fill[506 - y0 - 4:, :] = 0
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "bus1", q=90)
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "bus1"
    o["c"] = "bus"
    # 확인용(커밋하지 않음): 빈 판 위에 버스를 얹은 모습과 버스가 들어온 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "bus1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 220, W * 2 + 10, 620)).save(OUT.parent / "버스_확인.jpg", quality=90)
    return [o]


def build_milk(top):
    """우유 가게 상자: 빈 상자(board9)와 같은 구도로 상자 왼쪽에 우유병 넷이 선 그림(board9b)에서 상자 위로 보이는 병을 하나씩 오린다.
    병마다 따로 두어 화면에서 하나씩 상자 안에서 솟아오르게 한다(상자 위 가장자리 아래는 상자가 가린다).
    가운데 두 병은 몸통이 뒤 벽과 빛깔이 같아 차이만으로는 조각났다: 그랩컷으로 병을 잡고, 병마다 뚜껑 가운데를 축으로 깨끗한 왼쪽 가장자리를 좌우로 접는다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("board9")).convert("RGB")).astype(np.float32)
    b8 = np.asarray(Image.open(latest("board9b")).convert("RGB"))
    b = b8.astype(np.float32)
    H, W = a.shape[:2]
    edge = 495  # 상자 앞면 파란 테두리의 위 끝
    x0, y0, x1, y1 = 40, 320, 474, edge  # 상자 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = np.full(d.shape, cv2.GC_PR_BGD, np.uint8)
    m[d > 35] = cv2.GC_PR_FGD
    m[cv2.erode((d > 110).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0] = cv2.GC_FGD
    m[cv2.dilate((d > 35).astype(np.uint8), np.ones((15, 15), np.uint8)) == 0] = cv2.GC_BGD
    m[:6, :] = cv2.GC_BGD
    cv2.setRNGSeed(7)
    cv2.grabCut(np.ascontiguousarray(b8[y0:y1, x0:x1][..., ::-1]), m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    fg = cv2.morphologyEx(((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    # 뚜껑: 파랑이 뚜렷한 덩이 넷(왼쪽부터)
    blue = cv2.morphologyEx(((B[..., 2] - B[..., 0]) > 40).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(blue)
    caps = sorted([i for i in range(1, n) if st[i, 4] > 800], key=lambda i: st[i, 0])
    if len(caps) != 4:
        sys.exit(f"우유병 뚜껑이 넷이 아니다: {[(int(st[i, 0]), int(st[i, 4])) for i in range(1, n) if st[i, 4] > 200]}")
    h, w = fg.shape
    axes = [st[i, 0] + st[i, 2] / 2 for i in caps]
    bounds = [0] + [(axes[k] + axes[k + 1]) / 2 for k in range(3)] + [w]
    low = h - 8  # 맨 아래 몇 줄은 상자 테두리 보풀이 섞여 그 위 줄의 폭을 그대로 내린다
    out, chk = [], Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    gy, gx = np.mgrid[0:h, 0:w]
    for k, i in enumerate(caps):
        # ctop: 이 병뚜껑의 위 끝(오린 칸 안). 함수 인자 top(판을 자른 위 끝)과 이름이 겹치면 아래 화면 자리가 어긋난다
        ax, ctop, lo = axes[k], int(st[i, 1]), int(bounds[k])
        hw = np.zeros(h)
        for y in range(ctop, low):
            got = np.where(fg[y, lo:int(ax)])[0]
            if len(got):
                hw[y] = ax - (got.min() + lo)
        hw = np.array([np.median(hw[max(ctop, y - 2):y + 3]) if y >= ctop else 0 for y in range(h)])
        hw[low:] = hw[low - 1]
        fill = ((np.abs(gx + .5 - ax) <= hw[:, None]) & (gy >= ctop) & (gx >= lo) & (gx < bounds[k + 1])).astype(np.float32)
        fill[h - 2:, :] = 0
        al = cv2.GaussianBlur(fill, (0, 0), 1.0)
        yy, xx = np.where(al > .03)
        g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
        key = f"milk{k + 1}"
        save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), key, q=90)
        print(f"  {key}: 축 {round(float(ax) + x0, 1)} · 가장 넓은 반폭 {round(float(hw.max()), 1)}")
        o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
        o["k"] = key
        o["c"] = "milk"
        out.append(o)
        chk.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    # 확인용(커밋하지 않음): 빈 상자 위에 병을 얹은 모습과 병이 선 그림의 실제 모습
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 250, W * 2 + 10, 620)).save(OUT.parent / "우유병_확인.jpg", quality=90)
    return out


def build_pizza(top):
    """피자 상자: 빈 상자(board10)와 같은 구도로 상자 왼쪽 위 끝에서 피자가 반쯤 솟은 그림(board10b)에서 상자 위로 보이는 피자만 오린다.
    피자는 둥근 판 하나라 차이가 가장 큰 덩이를 볼록 껍질로 채운다(크러스트와 뒤 벽이 같은 빛깔인 곳도 빠지지 않게).
    화면에서는 다 만든 뒤 우유병처럼 상자 안에서 솟아오른다(상자 위 가장자리 아래는 상자가 가린다)."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("board10")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("board10b")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    edge = 496  # 상자 앞면 포도주색 테두리의 위 끝(왼쪽 절반)
    x0, y0, x1, y1 = 40, 260, 482, edge  # 상자 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 50).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    hull = cv2.convexHull(np.argwhere(lab == big)[:, ::-1].astype(np.int32))
    fill = np.zeros_like(m)
    cv2.fillConvexPoly(fill, hull, 1)
    fill[y1 - y0 - 2:, :] = 0
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "pizza1", q=90)
    print(f"  pizza1: {g[2] - g[0]}x{g[3] - g[1]} · 왼쪽 위 {g[0] + x0},{g[1] + y0}")
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "pizza1"
    o["c"] = "pizza"
    # 확인용(커밋하지 않음): 빈 상자 위에 피자를 얹은 모습과 피자가 솟은 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "pizza1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 220, W * 2 + 10, 620)).save(OUT.parent / "피자_확인.jpg", quality=90)
    return [o]


def build_cake(top):
    """케이크 상자: 빈 상자(board12)와 같은 구도로 상자 왼쪽 위 끝에서 둥근 케이크가 반쯤 솟은 그림(board12b)에서
    상자 위로 보이는 케이크만 오린다. 크림빛 케이크는 뒤 벽과 빛깔이 가까워 약처럼 볼록 껍질로 채운다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("board12")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("board12b")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    edge = 491  # 상자 앞면 자두빛 테두리의 위 끝
    x0, y0, x1, y1 = 40, 260, 520, edge  # 상자 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 50).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    hull = cv2.convexHull(np.argwhere(lab == big)[:, ::-1].astype(np.int32))
    fill = np.zeros_like(m)
    cv2.fillConvexPoly(fill, hull, 1)
    fill[y1 - y0 - 2:, :] = 0
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "cake1", q=90)
    print(f"  cake1: {g[2] - g[0]}x{g[3] - g[1]} · 왼쪽 위 {g[0] + x0},{g[1] + y0}")
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "cake1"
    o["c"] = "cake"
    # 확인용(커밋하지 않음): 빈 상자 위에 케이크를 얹은 모습과 케이크가 솟은 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "cake1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 220, W * 2 + 10, 620)).save(OUT.parent / "케이크_확인.jpg", quality=90)
    return [o]


def build_med(top):
    """약 봉투: 빈 봉투(board11)와 같은 구도로 봉투 왼쪽 위 끝에서 약상자 하나와 약병 둘이 한 덩이로 반쯤 솟은 그림(board11b)에서
    봉투 위로 보이는 덩이만 오린다. 크림색 약상자는 뒤 벽과 빛깔이 가까워 윤곽만으로는 속이 빠지므로 피자처럼 볼록 껍질로 채운다.
    화면에서는 다 만든 뒤 피자처럼 봉투 안에서 솟아오른다(봉투 위 가장자리 아래는 봉투가 가린다)."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("board11")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("board11b")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    edge = 494  # 봉투 앞면 숲빛 테두리의 위 끝(왼쪽 절반)
    x0, y0, x1, y1 = 40, 300, 500, edge  # 봉투 위 가장자리 위, 몽글 왼쪽
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.5) - cv2.GaussianBlur(B, (0, 0), 1.5)).sum(2)
    m = cv2.morphologyEx((d > 50).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = max(range(1, n), key=lambda i: st[i, 4])
    hull = cv2.convexHull(np.argwhere(lab == big)[:, ::-1].astype(np.int32))
    fill = np.zeros_like(m)
    cv2.fillConvexPoly(fill, hull, 1)
    fill[y1 - y0 - 2:, :] = 0
    al = cv2.GaussianBlur(fill.astype(np.float32), (0, 0), 1.0)
    yy, xx = np.where(al > .03)
    g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
    save_webp(Image.fromarray(np.dstack([B, al * 255])[g[1]:g[3], g[0]:g[2]].clip(0, 255).astype(np.uint8), "RGBA"), "med1", q=90)
    print(f"  med1: {g[2] - g[0]}x{g[3] - g[1]} · 왼쪽 위 {g[0] + x0},{g[1] + y0}")
    o = pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top)
    o["k"] = "med1"
    o["c"] = "med"
    # 확인용(커밋하지 않음): 빈 봉투 위에 약을 얹은 모습과 약이 솟은 그림의 실제 모습
    chk = Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    chk.alpha_composite(Image.open(자산 / "med1.webp").convert("RGBA"), (g[0] + x0, g[1] + y0))
    side = Image.new("RGB", (W * 2 + 10, H), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(Image.fromarray(b.astype(np.uint8)), (W + 10, 0))
    side.crop((0, 260, W * 2 + 10, 620)).save(OUT.parent / "약_확인.jpg", quality=90)
    return [o]


def build_bloom(top):
    """꽃집 화분: 봉오리 그림(planter)과 같은 구도로 핀 그림(planter2)에서 꽃 셋만 오린다. 둘레 빛깔은 봉오리 그림에 맞춘다."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(latest("planter")).convert("RGB")).astype(np.float32)
    b = np.asarray(Image.open(latest("planter2")).convert("RGB")).astype(np.float32)
    H, W = a.shape[:2]
    out = []
    for k, (x0, x1) in enumerate([(96, 303), (303, 506), (716, 964)]):
        y0, y1 = 222, 470
        A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
        # 두 그림의 바탕 빛깔 차이를 둘레에서 재어 꽃 조각에 옮긴다
        d0 = np.abs(cv2.GaussianBlur(A, (0, 0), 2) - cv2.GaussianBlur(B, (0, 0), 2)).sum(2)
        known = cv2.erode((d0 < 60).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
        ks = cv2.GaussianBlur(known, (0, 0), 24) + 1e-4
        shift = cv2.GaussianBlur((A - B) * known[..., None], (0, 0), 24) / ks[..., None]
        B2 = np.clip(B + shift, 0, 255)
        d = np.abs(cv2.GaussianBlur(A, (0, 0), 1.4) - cv2.GaussianBlur(B2, (0, 0), 1.4)).sum(2)
        m = cv2.morphologyEx((d > 48).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m)
        i = 1 + int(np.argmax(st[1:, 4]))
        hull = np.zeros_like(m)
        cnt, _ = cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cv2.drawContours(hull, cnt, -1, 1, -1)
        al = cv2.GaussianBlur(cv2.dilate(hull, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.6)
        yy, xx = np.where(al > .02)
        g = [int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1]
        im = Image.fromarray(np.dstack([B2, al * 255])[g[1]:g[3], g[0]:g[2]].astype(np.uint8), "RGBA")
        save_webp(im, f"bloom{k + 1}", q=90)
        out.append(pct([g[0] + x0, g[1] + y0 - top, g[2] + x0, g[3] + y0 - top], W, H - top))
    return out


def street_lit(a, key, box, parts):
    """길 간판의 켜지는 글자 한 벌: 같은 천의 결을 남긴 채 버터색으로 물들이고 둘레에 옅은 빛을 둔다. 원본 픽셀 자리를 낸다."""
    import cv2
    import numpy as np
    from PIL import Image
    am = np.max(np.stack([p[1] for p in parts]), 0)
    yy, xx2 = np.where(am > 20)
    b = [int(xx2.min()) - 12, int(yy.min()) - 12, int(xx2.max()) + 13, int(yy.max()) + 13]
    pad = np.zeros((am.shape[0] + 40, am.shape[1] + 40), np.uint8)
    pad[20:-20, 20:-20] = am
    c = [b[0] + 20, b[1] + 20, b[2] + 20, b[3] + 20]
    am2 = pad[c[1]:c[3], c[0]:c[2]].astype(np.float32) / 255
    g = [b[0] + box[0], b[1] + box[1], b[2] + box[0], b[3] + box[1]]
    px = a[g[1]:g[3], g[0]:g[2]]
    lum = px.mean(2)
    ref = float(np.percentile(lum[am2 > .8], 70))
    col = np.array([252, 198, 80], np.float32) * np.clip(lum / ref, .5, 1.1)[..., None]
    halo = cv2.GaussianBlur(cv2.dilate(am2, np.ones((5, 5), np.uint8)), (0, 0), 5) * .34
    alpha = am2 + halo * (1 - am2)
    rgb = (col * am2[..., None] + np.array([240, 160, 56], np.float32) * (halo * (1 - am2))[..., None]) / np.maximum(alpha, 1e-4)[..., None]
    # 투명한 곳도 같은 빛깔로 채우고 무손실로 담는다(작은 글자는 손실 압축의 색 번짐에 올리브색으로 탁해진다)
    rgb = np.where(alpha[..., None] > .02, rgb, np.array([240, 160, 56], np.float32))
    save_webp(Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8), "RGBA"), key, lossless=True)
    return g


def build_street2():
    """둘째 주 길(대학가): 몽글 없이 구운 한 판이라 오리고 메울 것이 없다. 몽글은 첫 주 길에서 오린 조각이 그대로 옮겨 다닌다.
    아래 버스 정류장부터 위 대학교까지 일곱 간판에 버터색 불을 켤 조각만 만든다."""
    import numpy as np
    from PIL import Image
    print("[자산] 둘째 주 길: 켜지는 글자")
    src = Image.open(latest("street2")).convert("RGB")
    W, H = src.size
    a = np.asarray(src).astype(np.float32)
    save_webp(src, "street2")
    info = {"size": [W, H]}
    # 간판 판 안쪽만 잰다(판 둘레의 차양 · 창 · 기둥이 섞이지 않게). 붉은 판(피자 · 케이크 · 토스트)은 초록으로, 초록 판(약국)은 빨강으로 잰다
    for key, box, kw in [("litBeoseu", (780, 1138, 962, 1240), {}), ("litUyu", (185, 992, 356, 1092), {}),
                         ("litPija", (668, 736, 862, 830), {"red": True}), ("litYakguk", (200, 660, 375, 752), {"green": True}),
                         ("litKeikeu", (640, 390, 862, 472), {"red": True}), ("litToseuteu", (145, 372, 345, 448), {"red": True}),
                         ("litDaehakgyo", (215, 180, 425, 258), {})]:
        g = kw.get("green")
        parts = letter_groups(src, box, 440 if g else 480, 110 if g else 96, 60 if g else 70, 60, **kw)
        info[key] = pct(street_lit(a, key, box, parts), W, H)
    merge_sign(street2=info)
    # 확인용(커밋하지 않음): 일곱 간판이 모두 켜진 모습
    chk = src.convert("RGBA")
    for key in ("litBeoseu", "litUyu", "litPija", "litYakguk", "litKeikeu", "litToseuteu", "litDaehakgyo"):
        o = info[key]
        chk.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
    chk.convert("RGB").save(OUT.parent / "길2_확인.jpg", quality=90)
    street2_hide(a)


def street2_hide(a):
    """둘째 주 길에서 몽글보다 앞에 선 것을 가리는 그림: 왼쪽 아래 구석의 큰 덤불(hideA)과 덤불에 아래의 버스를 더한 것(hideB).
    몽글은 지도 위에 얹는 조각이라 버스 뒤를 지나면 버스 위로 그려졌다(아홉째 날 정류장에서 우유 가게까지 걷는 길).
    화면은 몽글이 버스 앞을 지날 때 hideA, 버스 뒤쪽 길로 들어선 뒤로는 hideB를 몽글 층의 가림으로 쓴다.
    지도와 같은 비의 반 크기 알파 그림이다(불투명은 몽글이 보이는 곳, 투명은 가리는 것)."""
    import cv2
    import numpy as np
    from PIL import Image
    H, W = a.shape[:2]
    im8 = np.ascontiguousarray(a.astype(np.uint8)[..., ::-1])

    def fill_largest(m):
        n, lab, st, _ = cv2.connectedComponentsWithStats(m)
        i = 1 + int(np.argmax(st[1:, 4]))
        cnt, _ = cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        f = np.zeros_like(m)
        cv2.drawContours(f, cnt, -1, 1, -1)
        return f
    # 버스: 둘레 네모에서 그랩컷으로 잡는다. 가림이 버스 밖으로 번지면 몽글 몸에 틈이 보여 한 픽셀 깎는다
    cv2.setRNGSeed(7)
    m = np.zeros((H, W), np.uint8)
    cv2.grabCut(im8, m, (284, 1262, 320, 215), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    bus = fill_largest(((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)).astype(np.uint8))
    # 왼쪽 아래 덤불: 올리브빛(파랑이 낮다) 덩이 가운데 가장 큰 것
    c = a.astype(np.int32)
    g = ((c[..., 2] < 105) & (c[..., 0] < 190) & (c[..., 1] > c[..., 2] + 35)).astype(np.uint8)
    g[:int(H * .84), :] = 0
    g[:, int(W * .3):] = 0
    bush = fill_largest(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)))
    for key, ms in (("hideA", [bush]), ("hideB", [bush, bus])):
        k = cv2.erode(np.max(np.stack(ms), 0), np.ones((3, 3), np.uint8)).astype(np.float32)
        al = 1 - cv2.GaussianBlur(k, (0, 0), 1.2)
        im = Image.fromarray(np.dstack([np.full((H, W, 3), 255, np.uint8), (al * 255).astype(np.uint8)]), "RGBA")
        save_webp(im.resize((W // 2, H // 2), Image.LANCZOS), key, lossless=True)


def build_street():
    """나(일주일 길): 몽글만 오려 날마다 그날 가게 앞으로 옮겨 다니게 하고, 떠난 자리의 길바닥을 되살린다.
    읽을 수 있게 된 간판 글자(가 · 방 · 빵)에는 버터색 불을 켤 조각을 만든다."""
    import cv2
    import numpy as np
    from PIL import Image
    print("[자산] 일주일 길: 몽글 조각 · 길바닥 · 켜지는 글자")
    src = street_src()
    W, H = src.size
    a = np.asarray(src).astype(np.float32)
    # 몽글 오리기(작아서 네 배로 키워 오린다)
    RX, RY, RX1, RY1 = 230, 1306, 436, 1486
    cut = nukki(src.crop((RX, RY, RX1, RY1)).resize(((RX1 - RX) * 4, (RY1 - RY) * 4), Image.LANCZOS), "street_mongle")
    al = np.asarray(cut.split()[3].resize((RX1 - RX, RY1 - RY), Image.LANCZOS))
    ys, xs = np.where(al > 24)
    bx = [RX + int(xs.min()) - 2, RY + int(ys.min()) - 2, RX + int(xs.max()) + 3, RY + int(ys.max()) + 3]
    sp = Image.fromarray(np.dstack([np.asarray(src.crop((RX, RY, RX1, RY1))), al]), "RGBA")
    save_webp(sp.crop([bx[0] - RX, bx[1] - RY, bx[2] - RX, bx[3] - RY]), "streetMongle", q=90)
    # 길바닥: 몽글과 발밑 그림자를 지운다. 왼쪽 정류장과 아래 돌담의 빛깔은 길로 번지지 않게 셈에서 뺀다
    body = np.zeros((H, W), np.uint8)
    body[RY:RY1, RX:RX1] = (al > 40).astype(np.uint8) * 255
    hole = cv2.dilate(body, np.ones((11, 11), np.uint8))
    cv2.ellipse(hole, (332, 1446), (92, 26), -4, 0, 360, 255, -1)
    away = np.zeros((H, W), np.uint8)
    away[1180:1470, :288] = 255
    cv2.fillPoly(away, [np.array([[180, 1476], [300, 1484], [420, 1516], [440, 1536], [180, 1536]])], 255)
    X0, Y0, X1, Y1 = 200, 1180, 680, 1536
    sub = a[Y0:Y1, X0:X1]
    known = ((hole | away)[Y0:Y1, X0:X1] == 0)
    known[:, 470 - X0:] = False
    known[1440 - Y0:, 430 - X0:660 - X0] = True
    fill = cv2.GaussianBlur(lowfill(sub, known), (0, 0), 9) + retexture(
        sub, [(300 - X0, 1262 - Y0, 424 - X0, 1326 - Y0), (440 - X0, 1446 - Y0, 640 - X0, 1530 - Y0)], [230 - X0, 1300 - Y0, 440 - X0, 1480 - Y0])
    m = np.maximum(cv2.GaussianBlur(hole[Y0:Y1, X0:X1], (0, 0), 3).astype(np.float32) / 255,
                   (cv2.dilate(body, np.ones((7, 7), np.uint8))[Y0:Y1, X0:X1] > 0).astype(np.float32))
    out = sub * (1 - m[..., None]) + fill * m[..., None]
    # 몽글에 가려 있던 정류장 오른쪽 기둥의 아래쪽: 위쪽 기둥을 떠서 잇고 발치에 작은 그림자를 둔다
    px0, px1, ty0, ty1 = 254, 288, 1330, 1428
    post = a[1268:1332, px0:px1]
    n = post.shape[0]
    xx = np.arange(px0, px1)
    wx = np.clip(np.minimum((xx - 258.5) / 2.5, (283.5 - xx) / 3.5), 0, 1)
    for i, y in enumerate(range(ty0, ty1)):
        q = i % (2 * n)
        row = post[n - 1 - q] if q < n else post[q - n]
        w = (wx * np.clip((ty1 - y) / 5, 0, 1) * np.clip(m[y - Y0, px0 - X0:px1 - X0] * 2, 0, 1))[:, None]
        out[y - Y0, px0 - X0:px1 - X0] = out[y - Y0, px0 - X0:px1 - X0] * (1 - w) + row * w
    foot = np.zeros(out.shape[:2], np.float32)
    cv2.ellipse(foot, (272 - X0, 1430 - Y0), (24, 5), 0, 0, 360, 1, -1)
    foot = (cv2.GaussianBlur(foot, (0, 0), 4) * .34)[..., None]
    out = out * (1 - foot) + np.array([88, 62, 58]) * foot
    res = a.copy()
    res[Y0:Y1, X0:X1] = out
    base = Image.fromarray(np.clip(res, 0, 255).astype(np.uint8))
    save_webp(base, "street")
    # 켜지는 글자: 같은 천의 결을 남긴 채 버터색으로 물들인다
    info = {"size": [W, H], "mongle": pct(bx, W, H)}
    ga = letter_groups(src, (660, 1098, 958, 1214), 480, 96, 70, 60)
    pp = letter_groups(src, (138, 898, 338, 988), 440, 92, 70, 60)
    cutx = 805
    for key, box, parts in [("litGa", (660, 1098, 958, 1214), [g for g in ga if g[0][2] < cutx]),
                            ("litBang", (660, 1098, 958, 1214), [g for g in ga if g[0][0] > cutx]),
                            ("litPpang", (138, 898, 338, 988), pp),
                            ("litKkot", (728, 692, 842, 787), letter_groups(src, (728, 692, 842, 787), 440, 110, 60, 60, green=True)),
                            ("litKeopi", (205, 566, 352, 642), letter_groups(src, (205, 566, 352, 642), 480, 96, 70, 60)),
                            ("litRamyeon", (712, 344, 884, 428), letter_groups(src, (712, 344, 884, 428), 480, 96, 70, 60, red=True)),
                            ("litChaek", (240, 287, 360, 368), letter_groups(src, (240, 287, 360, 368), 440, 110, 60, 60, green=True)),
                            ("litHakgyo", (705, 146, 865, 204), letter_groups(src, (705, 146, 865, 204), 480, 96, 70, 60))]:
        info[key] = pct(street_lit(a, key, box, parts), W, H)
    merge_sign(street=info)
    # 확인용(커밋하지 않음): 가 · 방 · 빵에 불이 켜지고 몽글이 빵집 앞으로 옮겨 간 모습
    chk = base.convert("RGBA")
    for key in ("litGa", "litBang", "litPpang", "litKkot", "litKeopi", "litRamyeon", "litChaek", "litHakgyo"):
        o = info[key]
        chk.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
    chk.alpha_composite(Image.open(자산 / "streetMongle.webp").convert("RGBA"), (470, 1010))
    chk.convert("RGB").save(OUT.parent / "길_확인.jpg", quality=90)


def build_day2():
    """둘째 날 빵집: 간판의 ㅃ ㅏ ㅇ을 따로 끄는 조각과 빛, 휴지 조각, 방 열쇠 · 빵 장면, 하루 끝."""
    import cv2
    import numpy as np
    from PIL import Image
    print("[자산] 둘째 날 빵집")
    d2 = two_bieup(Image.open(latest("day2")).convert("RGB"), (372, 228, 694, 496), 500, 84, 34, 400, 14, True,
                   [(282, 250, 366, 470), (690, 260, 760, 470)])
    W, H = d2.size
    save_webp(d2, "day2")
    arr = np.asarray(d2).astype(np.float32)
    box = (356, 228, 694, 496)
    parts = letter_groups(d2, box, 500, 84, 34, 400, reach=14, red=True)
    names = {}
    for bb, al in parts:
        key = "dimNG" if bb[1] > 330 else ("dimAA" if bb[0] > 560 else "dimPP")
        if key in names:  # ㅃ은 ㅂ 두 덩이다
            b0, a0 = names[key]
            bb, al = [min(b0[0], bb[0]), min(b0[1], bb[1]), max(b0[2], bb[2]), max(b0[3], bb[3])], np.maximum(a0, al)
        names[key] = (bb, al)
    if len(names) != 3:
        sys.exit(f"빵집 간판의 글자 덩이가 셋이 아니다: {[p[0] for p in parts]}")
    # ㅏ는 어제 배워 늘 켜져 있으니 ㅃ과 ㅇ만 끈다
    rest = names.pop("dimAA")
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, [(282, 250, 366, 470), (690, 260, 760, 470)], (.54, .385, .347), (1.0, .74, .66),
                              "litBread", "glowPpang", (255, 172, 88)))
    pv = d2.convert("RGBA")
    for key in ("dimPP", "dimNG"):
        o = info[key]
        pv.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
    pv.convert("RGB").crop((220, 200, 820, 520)).save(OUT.parent / "빵집간판_확인.jpg", quality=90)

    # 휴지: 방에는 흔들리고 빵에는 가만히 있게 휴지만 오려 내고, 뒤 벽을 메운다. 집게는 휴지 위에 그대로 남는다
    p = Image.open(latest("puff")).convert("RGB")
    CX0, CY0, CX1, CY1 = 96, 110, 1440, 1006
    p = p.crop((CX0, CY0, CX1, CY1))
    PW, PH = p.size
    pa = np.asarray(p).astype(np.float32)
    tx0, ty0, tx1, ty1 = 877 - CX0, 330 - CY0, 1081 - CX0, 654 - CY0
    roi = (tx0 - 40, ty0 - 40, tx1 + 40, ty1 + 40)
    R = pa[roi[1]:roi[3], roi[0]:roi[2]]
    mx, mn = R.max(2), R.min(2)
    white = ((mn > 176) & ((mx - mn) < 62)).astype(np.uint8)
    white = cv2.morphologyEx(white, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(white)
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    hull = np.zeros_like(white)
    cnt, _ = cv2.findContours((lab == k).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.fillPoly(hull, [cv2.convexHull(max(cnt, key=cv2.contourArea))], 255)
    # 집게(휴지 위를 문 나무 집게)의 자리
    pin = np.zeros_like(white)
    pb = (948 - CX0 - roi[0], 209 - CY0 - roi[1], 1037 - CX0 - roi[0], 384 - CY0 - roi[1])
    wood = ((mx - mn) >= 62).astype(np.uint8)
    pin[max(0, pb[1]):pb[3], pb[0]:pb[2]] = wood[max(0, pb[1]):pb[3], pb[0]:pb[2]]
    pin = cv2.morphologyEx(pin, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(pin & (hull > 0).astype(np.uint8))
    jaw = (lab2 == (1 + int(np.argmax(st2[1:, cv2.CC_STAT_AREA])))).astype(np.uint8) * 255 if n2 > 1 else np.zeros_like(pin)
    info["_jaw"] = int(jaw.sum() // 255)
    tissue_rgb = cv2.inpaint(np.clip(R, 0, 255).astype(np.uint8)[..., ::-1].copy(), cv2.dilate(jaw, np.ones((9, 9), np.uint8)), 7, cv2.INPAINT_TELEA)[..., ::-1]
    ta = cv2.GaussianBlur(hull, (0, 0), 1.0)
    yy, xx = np.where(hull > 0)
    tb = [int(xx.min()) - 3, int(yy.min()) - 3, int(xx.max()) + 4, int(yy.max()) + 4]
    S = 912 / PW
    size = lambda im: im.resize((max(1, round(im.width * S)), max(1, round(im.height * S))), Image.LANCZOS)
    tissue = Image.fromarray(np.dstack([tissue_rgb, ta]).astype(np.uint8), "RGBA").crop(tb)
    save_webp(size(tissue), "tissue", q=90)
    info_puff = {"size": [PW, PH], "tissue": pct([tb[0] + roi[0], tb[1] + roi[1], tb[2] + roi[0], tb[3] + roi[1]], PW, PH)}
    # 집게 조각(휴지보다 위에 둔다)
    ja = cv2.GaussianBlur(jaw, (0, 0), .8)
    yy, xx = np.where(jaw > 0)
    jb = [int(xx.min()) - 3, int(yy.min()) - 3, int(xx.max()) + 4, int(yy.max()) + 4]
    save_webp(size(Image.fromarray(np.dstack([np.clip(R, 0, 255), ja]).astype(np.uint8), "RGBA").crop(jb)), "pinjaw", q=90)
    info_puff["jaw"] = pct([jb[0] + roi[0], jb[1] + roi[1], jb[2] + roi[0], jb[3] + roi[1]], PW, PH)
    # 뒤 벽 메우기
    hole = cv2.dilate(hull, np.ones((23, 23), np.uint8))
    pad = 120
    q = (max(0, roi[0] - pad), 0, min(PW, roi[2] + pad), min(PH, roi[3] + pad))
    sub = pa[q[1]:q[3], q[0]:q[2]]
    full = np.zeros(sub.shape[:2], np.uint8)
    oy, ox = roi[1] - q[1], roi[0] - q[0]
    full[oy:oy + hole.shape[0], ox:ox + hole.shape[1]] = hole
    # 벽만 남긴다: 몽글(왼쪽) · 받침대 나무 · 집게는 셈에서 뺀다
    smx, smn = sub.max(2), sub.min(2)
    wall = (full == 0) & (smn > 120) & ((smx - smn) < 125)
    wall = cv2.erode(wall.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    lf = cv2.GaussianBlur(lowfill(sub, wall), (0, 0), 10)
    src_box = (8, 4, sub.shape[1] - 8, 64)  # 집게와 막대보다 위쪽, 벽만 있는 띠
    fill = lf + retexture(sub, [src_box], [ox - 6, oy - 6, ox + hole.shape[1] + 6, oy + hole.shape[0] + 6], patch=40, sigma=8)
    mm = cv2.GaussianBlur(full, (0, 0), 3).astype(np.float32)[..., None] / 255
    base = pa.copy()
    base[q[1]:q[3], q[0]:q[2]] = sub * (1 - mm) + fill * mm
    save_webp(size(Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))), "puff", q=84)
    merge_sign(day2={k2: v for k2, v in info.items() if not k2.startswith("_")}, puff=info_puff)
    chk = Image.open(자산 / "puff.webp").convert("RGBA")
    t2 = Image.open(자산 / "tissue.webp").convert("RGBA")
    o = info_puff["tissue"]
    lay = Image.new("RGBA", chk.size, (0, 0, 0, 0))
    lay.alpha_composite(t2, (round(o["l"] * chk.width / 100), round(o["t"] * chk.height / 100)))
    piv = ((o["l"] + o["w"] * .5) * chk.width / 100, (o["t"] + 3) * chk.height / 100)
    chk2 = chk.copy()
    chk2.alpha_composite(lay.rotate(12, center=piv, resample=Image.BICUBIC))
    j = info_puff["jaw"]
    for c in (chk, chk2):
        if c is chk:
            c.alpha_composite(lay)
        c.alpha_composite(Image.open(자산 / "pinjaw.webp").convert("RGBA"), (round(j["l"] * c.width / 100), round(j["t"] * c.height / 100)))
    side = Image.new("RGB", (chk.width * 2 + 10, chk.height), "white")
    side.paste(chk.convert("RGB"), (0, 0))
    side.paste(chk2.convert("RGB"), (chk.width + 10, 0))
    side.save(OUT.parent / "휴지_확인.jpg", quality=90)

    for nm, (y0, y1) in {"key": (.262, .934), "gotbread": (.232, .904)}.items():
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * y0), im.width, int(im.height * y1))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend2")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend2")


def build_day3():
    """셋째 날 꽃집: 간판의 ㄲ ㅗ ㅊ을 하나씩 끄는 조각과 빛, 꽃다발처럼 포장한 공과 꽃, ㅊ을 닮은 매단 꽃, 하루 끝."""
    import cv2
    import numpy as np
    from PIL import Image
    print("[자산] 셋째 날 꽃집")
    d3 = Image.open(latest("day3")).convert("RGB")
    W, H = d3.size
    save_webp(d3, "day3")
    arr = np.asarray(d3).astype(np.float32)
    box = (380, 190, 652, 494)
    names = {}
    for bb, al in letter_groups(d3, box, 470, 96, 60, 900, reach=12, green=True):
        key = "dimCH" if bb[1] > 340 else ("dimO" if bb[2] - bb[0] > 200 else "dimKK")
        if key in names:  # ㄲ은 ㄱ 두 덩이다
            b0, a0 = names[key]
            bb, al = [min(b0[0], bb[0]), min(b0[1], bb[1]), max(b0[2], bb[2]), max(b0[3], bb[3])], np.maximum(a0, al)
        names[key] = (bb, al)
    if len(names) != 3:
        sys.exit(f"꽃집 간판의 글자 덩이가 셋이 아니다: {list(names)}")
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, None, [(268, 220, 372, 470), (664, 220, 742, 470)], (.47, .52, .36), (.86, .92, .62),
                              "litFlower", "glowKkot", (255, 190, 92)))
    merge_sign(day3=info)
    pv = Image.new("RGB", (620 * 2 + 10, 340), "white")
    for k, keys in enumerate([("dimKK", "dimO", "dimCH"), ("litFlower",)]):
        q = d3.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((200, 170, 820, 510)), (k * 630, 0))
    pv.save(OUT.parent / "꽃집간판_확인.jpg", quality=90)

    for nm in ("gotball", "gotflower"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .247), im.width, int(im.height * .919))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend3")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend3")

    # ㅊ을 닮은 매단 꽃: 맨 위 나무 못을 짧게 줄인다(길면 가로 막대와 함께 십자가처럼 보인다)
    h = Image.open(latest("hung")).convert("RGB")
    al = np.asarray(nukki(h, "thing_hung").split()[3].resize(h.size, Image.LANCZOS)).astype(np.float32)
    a = np.asarray(h).astype(np.float32)
    ys, xs = np.where(al > 24)
    top = int(ys.min())
    wide = np.where((al > 128).sum(1) > h.width * .6)[0]  # 가로 막대의 줄
    cut = int((wide.min() - top) * .46)
    px0, px1 = int(h.width * .38), int(h.width * .62)
    keep = wide.min() - cut - top  # 못에서 남길 윗부분의 높이
    for q in (a, al):
        q[top + cut:top + cut + keep, px0:px1] = q[top:top + keep, px0:px1].copy()
        q[top:top + cut, px0:px1] = 0 if q.ndim == 2 else 255
    # 옮긴 못과 막대가 만나는 줄을 부드럽게 잇는다
    seam = top + cut + keep
    for q in (a,):
        band = q[seam - 8:seam + 8, px0:px1].copy()
        q[seam - 8:seam + 8, px0:px1] = cv2.GaussianBlur(band, (0, 0), 3) * .5 + band * .5
    al = cv2.GaussianBlur(al, (0, 0), .7)
    ys, xs = np.where(al > 16)
    o = Image.fromarray(np.dstack([a, al]).clip(0, 255).astype(np.uint8), "RGBA").crop((int(xs.min()) - 2, int(ys.min()) - 2, int(xs.max()) + 3, int(ys.max()) + 3))
    k = 452 / o.height
    save_webp(o.resize((round(o.width * k), 452), Image.LANCZOS), "hung", q=90)


def build_day4():
    """넷째 날 카페: 간판의 ㅋ ㅓ ㅍ ㅣ를 하나씩 끄는 조각과 빛, 휴지와 커피 장면, 하루 끝, ㅋ · ㅍ을 닮은 캣타워와 피아노."""
    import numpy as np
    from PIL import Image
    print("[자산] 넷째 날 카페")
    d4 = Image.open(latest("day4")).convert("RGB")
    W, H = d4.size
    save_webp(d4, "day4")
    arr = np.asarray(d4).astype(np.float32)
    box = (250, 210, 770, 480)
    parts = letter_groups(d4, box, 470, 96, 60, 900, reach=12)
    if len(parts) != 4:
        sys.exit(f"카페 간판의 글자 덩이가 넷이 아니다: {[p[0] for p in parts]}")
    names = dict(zip(("dimK", "dimEO", "dimP", "dimI"), parts))  # 왼쪽부터 ㅋ ㅓ ㅍ ㅣ
    # 꺼진 글자는 남색 판보다 조금 밝은 남색 펠트로(판과 글자의 빛깔에서 비율을 잰다).
    # 1.45배는 짙은 남색에서 획이 결에 묻혔다(넷째 날 미학 맹검 둘): 1.75배로
    blanks = [(228, 222, 282, 462), (742, 222, 804, 462)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)
    dark_k = tuple(float(v) for v in np.clip(board * 1.75 / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, None, blanks, dark_k, (.6, .62, .76), "litCoffee", "glowKeopi", (255, 190, 92)))
    merge_sign(day4=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (620 * 2 + 10, 340), "white")
    for k, keys in enumerate([("dimK", "dimEO", "dimP", "dimI"), ("litCoffee",)]):
        q = d4.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((200, 170, 820, 510)), (k * 630, 0))
    pv.save(OUT.parent / "카페간판_확인.jpg", quality=90)

    for nm in ("tissues", "gotcoffee"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .247), im.width, int(im.height * .919))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend4")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend4")
    # ㅋ · ㅍ을 닮은 물건: 흰 바탕 한 장의 왼쪽 반은 캣타워, 오른쪽 반은 피아노
    th = Image.open(latest("things4")).convert("RGB")
    half = th.width // 2
    cut_object(th.crop((0, 0, half, th.height)), "cattower")
    cut_object(th.crop((half, 0, th.width, th.height)), "piano")
    # 캣타워 받침이 선반과 같은 초록이라 ㅋ의 세 번째 가로획처럼 읽혔다(넷째 날 미학 맹검): 받침만 기둥의 삼끈 빛으로 바꾼다
    import cv2
    ct = Image.open(자산 / "cattower.webp").convert("RGBA")
    a = np.asarray(ct).astype(np.float32)
    al = a[..., 3]
    hsv = cv2.cvtColor(a[..., :3].astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    h_, w_ = al.shape
    ys, xs = slice(int(h_ * .3), int(h_ * .8)), slice(int(w_ * .72), int(w_ * .92))
    post = hsv[ys, xs][al[ys, xs] > 200]
    zone = np.zeros(al.shape, bool)
    zone[int(h_ * .84):] = True
    base = zone & (hsv[..., 0] > 25) & (hsv[..., 0] < 75) & (al > 8)
    if base.sum() < 400:
        sys.exit(f"캣타워 받침을 못 찾았다({int(base.sum())}점)")
    new = hsv.copy()
    new[..., 0] = np.median(post[:, 0])
    new[..., 1] = np.clip(hsv[..., 1] * np.median(post[:, 1]) / max(np.median(hsv[..., 1][base]), 1), 0, 255)
    new[..., 2] = np.clip(hsv[..., 2] * np.median(post[:, 2]) / max(np.median(hsv[..., 2][base]), 1), 0, 255)
    m = cv2.GaussianBlur(base.astype(np.float32), (0, 0), 1.2)[..., None]
    rgb = a[..., :3] * (1 - m) + cv2.cvtColor(new.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32) * m
    save_webp(Image.fromarray(np.dstack([rgb, al]).clip(0, 255).astype(np.uint8), "RGBA"), "cattower", q=90)
    print("  캣타워 받침", int(base.sum()), "점을 기둥 빛으로")


def build_day5():
    """다섯째 날 라면집: 간판의 ㄹ ㅁ ㅕ를 하나씩 끄는 조각과 빛(이미 아는 ㅏ와 받침 ㄴ은 늘 켜 둔다), 라마와 라면 장면, 하루 끝,
    ㄹ · ㅁ을 닮은 리본과 문."""
    import numpy as np
    from PIL import Image
    print("[자산] 다섯째 날 라면집")
    d5 = Image.open(latest("day5")).convert("RGB")
    W, H = d5.size
    save_webp(d5, "day5")
    arr = np.asarray(d5).astype(np.float32)
    box = (255, 222, 790, 490)
    parts = letter_groups(d5, box, 470, 96, 60, 900, reach=12, red=True)
    if len(parts) != 5:
        sys.exit(f"라면집 간판의 글자 덩이가 다섯이 아니다: {[p[0] for p in parts]}")
    # 받침 ㄴ은 가장 아래에서 시작하는 덩이, 나머지는 왼쪽부터 ㄹ ㅏ ㅁ ㅕ
    nieun = max(parts, key=lambda p: p[0][1])
    row = sorted([p for p in parts if p is not nieun], key=lambda p: p[0][0])
    names = dict(zip(("dimR", "dimA5", "dimM", "dimYEO"), row))
    a5 = names.pop("dimA5")
    rest = ([min(a5[0][0], nieun[0][0]), min(a5[0][1], nieun[0][1]), max(a5[0][2], nieun[0][2]), max(a5[0][3], nieun[0][3])], np.maximum(a5[1], nieun[1]))
    # 꺼진 글자는 벽돌빛 판보다 조금 밝은 같은 빛깔 펠트로(판과 글자의 빛깔에서 비율을 잰다).
    # 넷째 날의 옛 값 1.45배를 옮겨 썼더니 ㄹ ㅁ ㅕ가 판에 묻혔다(다섯째 날 미학 맹검, 카드와 간판 읽기 둘): 넷째 날처럼 1.75배로
    blanks = [(198, 232, 272, 470), (770, 232, 828, 470)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)
    dark_k = tuple(float(v) for v in np.clip(board * 1.75 / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (1.0, .74, .66), "litRamen", "glowRamyeon", (255, 172, 88)))
    merge_sign(day5=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (620 * 2 + 10, 340), "white")
    for k, keys in enumerate([("dimR", "dimM", "dimYEO"), ("litRamen",)]):
        q = d5.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((200, 170, 820, 510)), (k * 630, 0))
    pv.save(OUT.parent / "라면집간판_확인.jpg", quality=90)

    for nm in ("llama", "gotramen"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .247), im.width, int(im.height * .919))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend5")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend5")
    # ㄹ · ㅁ을 닮은 물건: 흰 바탕 한 장의 왼쪽 반은 리본. 문은 세로로 길게 다시 구운 한 장(첫 판의 정사각 문은 액자처럼 보였다)
    th = Image.open(latest("things5")).convert("RGB")
    cut_object(th.crop((0, 0, th.width // 2, th.height)), "ribbon")
    cut_object(Image.open(latest("door5")).convert("RGB"), "door")


def build_day6():
    """여섯째 날 책방: 간판의 ㅊ ㅐ 받침 ㄱ을 하나씩 끄는 조각과 빛(셋 다 오늘 새로 읽는 자리라 늘 켜 두는 글자는 없다), 차와 책 장면, 하루 끝."""
    import numpy as np
    from PIL import Image
    print("[자산] 여섯째 날 책방")
    d6 = Image.open(latest("day6")).convert("RGB")
    W, H = d6.size
    save_webp(d6, "day6")
    arr = np.asarray(d6).astype(np.float32)
    box = (300, 195, 720, 490)
    parts = letter_groups(d6, box, 470, 96, 60, 900, reach=12, green=True)
    if len(parts) < 3:
        sys.exit(f"책방 간판의 글자 덩이가 셋보다 적다: {[p[0] for p in parts]}")
    # 받침 ㄱ은 가장 아래에서 시작하는 덩이, 나머지는 가운데 520의 왼쪽(ㅊ)과 오른쪽(ㅐ). 한 글자가 여러 덩이로 구워졌으면 합친다
    giyeok = max(parts, key=lambda p: p[0][1])
    names = {"dimG6": giyeok}
    for bb, al in parts:
        if (bb, al) is giyeok or bb is giyeok[0]:
            continue
        key = "dimCH6" if (bb[0] + bb[2]) / 2 < 532 else "dimAE"
        if key in names:
            b0, a0 = names[key]
            bb, al = [min(b0[0], bb[0]), min(b0[1], bb[1]), max(b0[2], bb[2]), max(b0[3], bb[3])], np.maximum(a0, al)
        names[key] = (bb, al)
    if set(names) != {"dimCH6", "dimAE", "dimG6"}:
        sys.exit(f"책방 간판에서 ㅊ ㅐ ㄱ을 못 갈랐다: {list(names)}")
    names = {k: names[k] for k in ("dimCH6", "dimAE", "dimG6")}
    # 꺼진 글자는 이끼빛 판보다 조금 밝은 같은 빛깔 펠트로(넷째 · 다섯째 날처럼 판과 글자의 빛깔에서 1.75배로 잰다)
    blanks = [(240, 215, 370, 470), (655, 225, 785, 465)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)
    dark_k = tuple(float(v) for v in np.clip(board * 1.75 / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, None, blanks, dark_k, (.86, .92, .62), "litBook", "glowChaek", (255, 190, 92)))
    merge_sign(day6=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (620 * 2 + 10, 340), "white")
    for k, keys in enumerate([("dimCH6", "dimAE", "dimG6"), ("litBook",)]):
        q = d6.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((200, 170, 820, 510)), (k * 630, 0))
    pv.save(OUT.parent / "책방간판_확인.jpg", quality=90)

    for nm in ("tea", "gotbook"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .247), im.width, int(im.height * .919))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend6")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend6")


def build_day7():
    """일곱째 날 학교: 간판의 ㅎ(꼭지와 동그라미 두 조각을 한 글자로)과 ㅛ를 끄는 조각과 빛(이미 아는 ㅏ, 받침 ㄱ, 교의 ㄱ은 늘 켜 둔다),
    두루미와 학교 장면, 하루 끝, ㅎ을 닮은 모자 쓴 해."""
    import numpy as np
    from PIL import Image
    print("[자산] 일곱째 날 학교")
    d7 = Image.open(latest("day7")).convert("RGB")
    W, H = d7.size
    save_webp(d7, "day7")
    arr = np.asarray(d7).astype(np.float32)
    box = (270, 405, 770, 660)
    parts = letter_groups(d7, box, 470, 96, 60, 900, reach=12)
    if len(parts) != 6:
        sys.exit(f"학교 간판의 글자 덩이가 여섯이 아니다: {[p[0] for p in parts]}")
    # 학과 교 사이: 덩이들의 가로 자리에서 가장 넓은 틈
    xs = sorted(parts, key=lambda p: p[0][0])
    reach, cut = xs[0][0][2], None
    for p in xs[1:]:
        if p[0][0] > reach and (cut is None or p[0][0] - reach > cut[0]):
            cut = (p[0][0] - reach, (reach + p[0][0]) / 2)
        reach = max(reach, p[0][2])
    if cut is None:
        sys.exit("학교 간판에서 학과 교 사이의 틈을 못 찾았다")
    hak = [p for p in parts if (p[0][0] + p[0][2]) / 2 < cut[1]]
    gyo = [p for p in parts if (p[0][0] + p[0][2]) / 2 >= cut[1]]
    if len(hak) != 4 or len(gyo) != 2:
        sys.exit(f"학 덩이 {len(hak)}개 · 교 덩이 {len(gyo)}개(기대 4 · 2)")
    # 학: 받침 ㄱ은 가장 아래에서 시작하는 덩이, ㅏ는 남은 셋 가운데 가장 키가 큰 덩이, 나머지 둘(꼭지와 동그라미)이 ㅎ. 교: 위가 ㄱ, 아래가 ㅛ
    bat = max(hak, key=lambda p: p[0][1])
    a_ = max([p for p in hak if p is not bat], key=lambda p: p[0][3] - p[0][1])
    hh = [p for p in hak if p is not bat and p is not a_]
    g_ = min(gyo, key=lambda p: p[0][1])
    yo = max(gyo, key=lambda p: p[0][1])

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimH": join(hh), "dimYO": yo}
    rest = join([a_, bat, g_])
    # 꺼진 글자는 남색 판보다 조금 밝은 남색 펠트로(넷째 날 카페와 같은 남색 판, 같은 1.75배)
    blanks = [(185, 430, 280, 640), (752, 430, 830, 640)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)
    dark_k = tuple(float(v) for v in np.clip(board * 1.75 / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (.6, .62, .76), "litSchool", "glowHakgyo", (255, 190, 92)))
    merge_sign(day7=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (620 * 2 + 10, 340), "white")
    for k, keys in enumerate([("dimH", "dimYO"), ("litSchool",)]):
        q = d7.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((200, 360, 820, 700)), (k * 630, 0))
    pv.save(OUT.parent / "학교간판_확인.jpg", quality=90)

    # 두루미는 몽글보다 키가 커서 위아래를 넓게 남긴다(볏부터 몽글 발치까지, 화면 칸과 같은 가로세로 비)
    for nm, (t0, t1) in (("crane", (.152, .824)), ("gotschool", (.247, .919))):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * t0), im.width, int(im.height * t1))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend7")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend7")
    # ㅎ을 닮은 물건: 모자 쓴 해(흰 바탕 한 장)
    cut_object(Image.open(latest("sunhat")).convert("RGB"), "sunhat")


def build_day8():
    """여덟째 날 버스 정류장(둘째 주 첫날): 간판의 ㅅ과 ㅡ를 끄는 조각과 빛(이미 아는 ㅂ과 ㅓ는 늘 켜 둔다),
    버거와 버스 장면, 하루 끝, ㅅ을 닮은 산."""
    import numpy as np
    from PIL import Image
    print("[자산] 여덟째 날 버스 정류장")
    d8 = Image.open(latest("day8")).convert("RGB")
    W, H = d8.size
    save_webp(d8, "day8")
    arr = np.asarray(d8).astype(np.float32)
    box = (380, 320, 950, 610)
    parts = letter_groups(d8, box, 470, 96, 60, 900, reach=12)
    if len(parts) != 4:
        sys.exit(f"버스 간판의 글자 덩이가 넷이 아니다: {[p[0] for p in parts]}")
    # 버의 ㅂ과 ㅓ는 왼쪽 둘, 스의 ㅅ은 오른쪽 위, ㅡ는 오른쪽 아래
    xs = sorted(parts, key=lambda p: (p[0][0] + p[0][2]) / 2)
    beo, seu = xs[:2], xs[2:]
    s_ = min(seu, key=lambda p: p[0][1])
    eu = max(seu, key=lambda p: p[0][1])

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimS": s_, "dimEU": eu}
    rest = join(beo)
    # 꺼진 글자는 청록 판보다 밝은 청록 펠트로. 남색 판들의 1.75배를 옮겨 쓰니 대비가 2.0:1이라 카드와 간판 읽기에서 스가 판에 묻혔다(여덟째 날 미학 맹검 둘): 2.2배(2.9:1)로
    blanks = [(372, 330, 426, 600), (924, 330, 956, 600)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)
    dark_k = tuple(float(v) for v in np.clip(board * 2.2 / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (.6, .62, .76), "litBus", "glowBeoseu", (255, 190, 92)))
    merge_sign(day8=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (640 * 2 + 10, 360), "white")
    for k, keys in enumerate([("dimS", "dimEU"), ("litBus",)]):
        q = d8.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((340, 280, 980, 640)), (k * 650, 0))
    pv.save(OUT.parent / "버스간판_확인.jpg", quality=90)

    # 버거와 버스: 의자 위 몽글과 버거(버스)가 함께 들어오는 가로 판. 두 장을 같은 자리로 잘라 겹쳐 바뀌게 한다
    for nm in ("burger8", "gotbus8"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .27), im.width, int(im.height * .942))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend8")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend8")
    # ㅅ을 닮은 물건: 산(흰 바탕 한 장). 두 획만 세운 펠트는 눈 얹은 ㅅ으로 읽혀(여덟째 날 미학 맹검) 속이 찬 산으로 다시 구웠다
    cut_object(Image.open(latest("san")).convert("RGB"), "san")


def build_day9():
    """아홉째 날 우유 가게(둘째 주 둘째 날): 간판의 ㅜ와 ㅠ를 끄는 조각과 빛(위의 ㅇ 둘은 이미 아는 모양이고 앞에서는 소리가 없어 늘 켜 둔다),
    오이와 우유 장면, 하루 끝."""
    import numpy as np
    from PIL import Image
    print("[자산] 아홉째 날 우유 가게")
    d9 = Image.open(latest("day9")).convert("RGB")
    W, H = d9.size
    save_webp(d9, "day9")
    arr = np.asarray(d9).astype(np.float32)
    box = (225, 212, 805, 515)
    parts = letter_groups(d9, box, 470, 96, 60, 900, reach=12)
    if len(parts) != 4:
        sys.exit(f"우유 간판의 글자 덩이가 넷이 아니다: {[p[0] for p in parts]}")
    # 우와 유: 가로 가운데로 왼쪽 둘과 오른쪽 둘. 글자마다 위가 ㅇ, 아래가 ㅜ · ㅠ
    xs = sorted(parts, key=lambda p: (p[0][0] + p[0][2]) / 2)
    u, yu = xs[:2], xs[2:]
    ng = [min(u, key=lambda p: p[0][1]), min(yu, key=lambda p: p[0][1])]
    u_, yu_ = max(u, key=lambda p: p[0][1]), max(yu, key=lambda p: p[0][1])

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimU": u_, "dimYU": yu_}
    rest = join(ng)
    # 꺼진 글자는 남색 판보다 밝은 남색 펠트로. 넷째 · 일곱째 날의 1.75배는 이 판에서 대비가 2:1 아래라(여덟째 날 맹검에서 2.0:1이 판에 묻혔다) 2.9:1 언저리가 되는 배수로 맞춘다
    blanks = [(180, 225, 238, 505), (790, 230, 850, 500)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)

    def lum(c):
        c = np.clip(np.asarray(c, np.float64) / 255, 0, 1)
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        return float(c @ [.2126, .7152, .0722])
    k = next(k for k in np.arange(1.6, 3.01, .05) if (lum(np.clip(board * k, 0, 255)) + .05) / (lum(board) + .05) >= 2.9)
    dark_k = tuple(float(v) for v in np.clip(board * k / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (.6, .62, .76), "litMilk", "glowUyu", (255, 190, 92)))
    merge_sign(day9=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "배수", round(float(k), 2), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (640 * 2 + 10, 360), "white")
    for j, keys in enumerate([("dimU", "dimYU"), ("litMilk",)]):
        q = d9.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((195, 185, 835, 545)), (j * 650, 0))
    pv.save(OUT.parent / "우유간판_확인.jpg", quality=90)

    # 오이와 우유: 계산대 위 몽글과 오이(우유병)가 함께 들어오는 가로 판. 두 장을 같은 자리로 잘라 겹쳐 바뀌게 한다
    for nm in ("cucumber9", "gotmilk9"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .264), im.width, int(im.height * .936))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend9")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend9")


def build_day10():
    """열째 날 피자 가게(둘째 주 셋째 날): 간판의 ㅈ만 끄는 조각과 빛(이미 아는 ㅍ · ㅣ · ㅏ는 늘 켜 둔다),
    피사의 사탑과 피자 장면, 하루 끝."""
    import numpy as np
    from PIL import Image
    print("[자산] 열째 날 피자 가게")
    d10 = Image.open(latest("day10")).convert("RGB")
    W, H = d10.size
    save_webp(d10, "day10")
    arr = np.asarray(d10).astype(np.float32)
    box = (215, 218, 812, 502)
    # 포도주색 판이라 라면집처럼 초록으로 잰다(붉은 바탕 털이 글자에 섞이지 않게)
    parts = letter_groups(d10, box, 470, 96, 60, 900, reach=12, red=True)
    if len(parts) != 4:
        sys.exit(f"피자 간판의 글자 덩이가 넷이 아니다: {[p[0] for p in parts]}")
    # 왼쪽부터 ㅍ ㅣ ㅈ ㅏ. 오늘 만나는 ㅈ만 끄고 나머지 셋은 이미 안다
    xs = sorted(parts, key=lambda p: (p[0][0] + p[0][2]) / 2)

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimJ": xs[2]}
    rest = join([xs[0], xs[1], xs[3]])
    # 꺼진 글자는 판과의 대비가 2.9:1 언저리인 바랜 펠트로. 아홉째 날처럼 판 빛깔만 밝히니 포도주색이 선홍으로 떠서,
    # 새 글자를 따로 짚는 표시처럼 보이고 오히려 판에 묻혔다(열째 날 미학 맹검 둘). 크림 글자를 판 쪽으로 섞은 바랜 장밋빛으로 끈다
    blanks = [(150, 225, 215, 495), (812, 225, 862, 495)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)

    def lum(c):
        c = np.clip(np.asarray(c, np.float64) / 255, 0, 1)
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        return float(c @ [.2126, .7152, .0722])
    a = next(a for a in np.arange(.1, .91, .01) if (lum(board * (1 - a) + letter * a) + .05) / (lum(board) + .05) >= 2.9)
    faded = board * (1 - a) + letter * a
    dark_k = tuple(float(v) for v in np.clip(faded / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (1.0, .74, .66), "litPizza", "glowPija", (255, 172, 88)))
    merge_sign(day10=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "섞음", round(float(a), 2), "꺼진 빛깔", faded.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (680 * 2 + 10, 340), "white")
    for j, keys in enumerate([("dimJ",), ("litPizza",)]):
        q = d10.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((180, 190, 860, 530)), (j * 690, 0))
    pv.save(OUT.parent / "피자간판_확인.jpg", quality=90)

    # 피사의 사탑과 피자: 계산대 위 몽글과 탑(피자)이 함께 들어오는 가로 판. 두 장을 같은 자리로 잘라 겹쳐 바뀌게 한다.
    # 피자 위로 오르는 김이 잘리지 않게 아홉째 날보다 조금 위에서 자른다(높이는 같다)
    for nm in ("pisa10", "gotpizza10"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .236), im.width, int(im.height * .908))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend10")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend10")


def build_day11():
    """열한째 날 약국(둘째 주 넷째 날): 간판의 ㅑ만 끄는 조각과 빛(이미 아는 ㅇ · ㄱ · ㅜ는 늘 켜 둔다),
    지하철역과 약 장면, 하루 끝."""
    import numpy as np
    from PIL import Image
    print("[자산] 열한째 날 약국")
    d11 = Image.open(latest("day11")).convert("RGB")
    W, H = d11.size
    save_webp(d11, "day11")
    arr = np.asarray(d11).astype(np.float32)
    box = (250, 228, 785, 512)
    # 숲빛 판이라 빨강으로 잰다(초록 바탕 털이 글자에 섞이지 않게)
    parts = letter_groups(d11, box, 470, 96, 60, 900, reach=12, green=True)
    if len(parts) != 6:
        sys.exit(f"약국 간판의 글자 덩이가 여섯이 아니다: {[p[0] for p in parts]}")
    # 약의 세 조각(ㅇ, ㅑ, 받침 ㄱ) 가운데 왼쪽 끝이 가장 오른쪽인 것이 ㅑ다. 오늘 만나는 ㅑ만 끄고 나머지 다섯은 이미 안다
    mid = (box[0] + box[2]) / 2
    yak = [p for p in parts if (p[0][0] + p[0][2]) / 2 < mid]
    if len(yak) != 3:
        sys.exit(f"약의 조각이 셋이 아니다: {[p[0] for p in yak]}")
    ya = max(yak, key=lambda p: p[0][0])

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimYA": ya}
    rest = join([p for p in parts if p is not ya])
    # 꺼진 글자는 열째 날처럼 크림 글자를 판 쪽으로 섞은 바랜 펠트로, 판과의 대비 2.9:1 언저리
    blanks = [(170, 230, 250, 510), (785, 230, 845, 510)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)

    def lum(c):
        c = np.clip(np.asarray(c, np.float64) / 255, 0, 1)
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        return float(c @ [.2126, .7152, .0722])
    a = next(a for a in np.arange(.1, .91, .01) if (lum(board * (1 - a) + letter * a) + .05) / (lum(board) + .05) >= 2.9)
    faded = board * (1 - a) + letter * a
    dark_k = tuple(float(v) for v in np.clip(faded / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (.72, .8, .66), "litPharmacy", "glowYakguk", (255, 190, 92)))
    merge_sign(day11=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "섞음", round(float(a), 2), "꺼진 빛깔", faded.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (716 * 2 + 10, 340), "white")
    for j, keys in enumerate([("dimYA",), ("litPharmacy",)]):
        q = d11.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((150, 200, 866, 540)), (j * 726, 0))
    pv.save(OUT.parent / "약국간판_확인.jpg", quality=90)

    # 지하철역과 약: 장면이 바뀌는 고침이라(일곱째 날 학 → 학교처럼) 그림마다 몽글이 가운데 들도록 따로 자른다(높이는 같다)
    for nm, (t0, t1) in (("station11", (.2, .872)), ("gotmed11", (.26, .932))):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * t0), im.width, int(im.height * t1))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend11")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend11")


def build_day12():
    """열두째 날 케이크 가게(둘째 주 다섯째 날): 간판의 ㅔ(두 획)만 끄는 조각과 빛(이미 아는 ㅋ 둘 · ㅇ · ㅣ · ㅡ는 늘 켜 둔다),
    강아지와 꽃게 케이크, 하루 끝."""
    import numpy as np
    from PIL import Image
    print("[자산] 열두째 날 케이크 가게")
    d12 = Image.open(latest("day12")).convert("RGB")
    W, H = d12.size
    save_webp(d12, "day12")
    arr = np.asarray(d12).astype(np.float32)
    box = (170, 230, 860, 490)
    # 자두빛 판은 초록이 낮아 초록으로 잰다(붉은 판과 같은 까닭)
    parts = letter_groups(d12, box, 480, 96, 70, 60, reach=10, red=True)
    if len(parts) != 7:
        sys.exit(f"케이크 간판의 글자 덩이가 일곱이 아니다: {[p[0] for p in parts]}")
    # 왼쪽부터 ㅋ, ㅔ의 왼쪽 획, ㅔ의 오른쪽 기둥 · 이 · 크. ㅔ는 왼쪽에서 둘째와 셋째 덩이다
    bx = sorted(parts, key=lambda p: p[0][0])
    e = bx[1:3]

    def join(ps):
        return ([min(p[0][0] for p in ps), min(p[0][1] for p in ps), max(p[0][2] for p in ps), max(p[0][3] for p in ps)], np.max(np.stack([p[1] for p in ps]), 0))
    names = {"dimE": join(e)}
    rest = join([p for p in parts if not any(p is q for q in e)])
    # 꺼진 글자는 앞선 날처럼 크림 글자를 판 쪽으로 섞은 바랜 펠트로, 판과의 대비 2.9:1 언저리
    blanks = [(148, 240, 196, 480), (834, 240, 866, 410)]
    board = np.median(np.concatenate([arr[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in blanks]), 0)
    letter = np.median(np.concatenate([arr[bb[1]:bb[3], bb[0]:bb[2]][al[bb[1] - box[1]:bb[3] - box[1], bb[0] - box[0]:bb[2] - box[0]] > 200] for bb, al in parts]), 0)

    def lum(c):
        c = np.clip(np.asarray(c, np.float64) / 255, 0, 1)
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        return float(c @ [.2126, .7152, .0722])
    a = next(a for a in np.arange(.1, .91, .01) if (lum(board * (1 - a) + letter * a) + .05) / (lum(board) + .05) >= 2.9)
    faded = board * (1 - a) + letter * a
    dark_k = tuple(float(v) for v in np.clip(faded / letter, .05, 1))
    info = {"size": [W, H]}
    info.update(sign_overlays(arr, box, names, rest, blanks, dark_k, (1.0, .74, .72), "litCake", "glowKeikeu", (255, 190, 92)))
    merge_sign(day12=info)
    print("  판", board.round().tolist(), "글자", letter.round().tolist(), "섞음", round(float(a), 2), "꺼진 빛깔", faded.round().tolist(), "끈 글자 비율", [round(v, 3) for v in dark_k])
    pv = Image.new("RGB", (756 * 2 + 10, 300), "white")
    for j, keys in enumerate([("dimE",), ("litCake",)]):
        q = d12.convert("RGBA")
        for key in keys:
            o = info[key]
            q.alpha_composite(Image.open(자산 / f"{key}.webp").convert("RGBA"), (round(o["l"] * W / 100), round(o["t"] * H / 100)))
        pv.paste(q.convert("RGB").crop((140, 210, 896, 510)), (j * 766, 0))
    pv.save(OUT.parent / "케이크간판_확인.jpg", quality=90)

    # 강아지와 꽃게 케이크: 같은 그림을 고쳐 그린 짝이라 같은 자리로 잘라 겹쳐 바꾼다
    for nm in ("dogcake12", "gotcrab12"):
        im = Image.open(latest(nm)).convert("RGB")
        save_webp(im.crop((0, int(im.height * .2), im.width, int(im.height * .872))).resize((684, 460), Image.LANCZOS), nm)
    save_webp(Image.open(latest("dayend12")).convert("RGB").resize((800, 1200), Image.LANCZOS), "dayend12")


def build_first():
    """첫날: 첫 화면 가 · 가방 가게 간판 · 몽글 도와주기 · 하루 끝."""
    from PIL import Image
    print("[자산] 구운 장면")
    save_webp(Image.open(latest("day1")).convert("RGB"), "day1")
    save_webp(soften_window(Image.open(latest("dayend"))).resize((800, 1200), Image.LANCZOS), "dayend")
    # 몽글 도와주기: 나방 앞에서 놀란 몽글 → 가방을 받고 폴짝(같은 가게 계산대). 몽글과 나방, 가방이 함께 들어오는 가로 판.
    for n in ["moth", "gotbag"]:
        im = Image.open(latest(n)).convert("RGB")
        s = im.width
        y0, y1 = int(s * 0.234), int(s * 0.820)
        save_webp(im.crop((0, y0, s, y1)).resize((684, 400), Image.LANCZOS), n)
    build_felt()
    sign = {}
    build_sign(sign)
    build_title_sprite(sign)
    merge_sign(**sign)


PARTS = {"첫날": build_first, "길": build_street, "둘째길": build_street2, "둘째날": build_day2, "셋째날": build_day3, "넷째날": build_day4, "다섯째날": build_day5, "여섯째날": build_day6, "일곱째날": build_day7, "여덟째날": build_day8, "아홉째날": build_day9, "열째날": build_day10, "열한째날": build_day11, "열두째날": build_day12, "만들기": build_play, "물건": build_things}


def build_assets(names):
    for n in names or PARTS:
        if n not in PARTS:
            sys.exit(f"모르는 묶음: {n} (쓸 수 있는 것: {' · '.join(PARTS)})")
        PARTS[n]()
    # 이번 판에서 쓰지 않는 옛 자산은 지운다
    for old in ["title", "blurA", "blurB", "puzzled", "happy", "old1", "old2", "old3", "old4", "old5", "bakery", "flower"]:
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
        build_assets([a for a in sys.argv[1:] if a != "--자산"])
    else:
        build_html()
