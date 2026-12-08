# 사전예약 「몽글의 하루」 띠 그림: 몽글 앱 첫 시안의 「나, 일주일 길」(펠트 동네 비탈길)에서
#   python -I -X utf8 experiences/synk-reserve/panels/mongle-street.py docs/디자인/몽글앱_첫시안_20261204/자산 experiences/synk-reserve/src/img
#   → ms-street.webp(길 바탕) · ms-mongle.webp(몽글) · ms-<간판>.webp 여덟(불 켜진 간판 조각) · 자리는 아래 표가 찍는다
# 조각 자리는 시안의 sign.json 「street」 그대로다(index.html의 style 속성이 같은 값을 쓴다). 몽글이 서는 자리와 걷는 길은
# 시안 원고.html의 MG · ROAD · LIT 표이고 app.js walkMongle()에 옮겨 두었다. 그림을 바꾸면 세 곳을 함께 고친다.
import json
import sys
from pathlib import Path

from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

street = json.loads((SRC / "sign.json").read_text(encoding="utf-8"))["street"]

# 길 바탕은 띠에서 가로 520px 안팎으로 보인다. 900×1350으로 줄여 압축한다(원본 1024×1536 314KB → 약 154KB, 펠트 결은 남는다).
Image.open(SRC / "street.webp").convert("RGB").resize((900, 1350), Image.LANCZOS).save(OUT / "ms-street.webp", "WEBP", quality=70, method=6)

PARTS = {
    "mongle": "streetMongle",
    "ga": "litGa", "bang": "litBang", "ppang": "litPpang", "kkot": "litKkot",
    "keopi": "litKeopi", "ramyeon": "litRamyeon", "chaek": "litChaek", "hakgyo": "litHakgyo",
}
for name, src in PARTS.items():
    im = Image.open(SRC / f"{src}.webp").convert("RGBA")
    im.save(OUT / f"ms-{name}.webp", "WEBP", quality=88, method=6)
    key = "mongle" if name == "mongle" else src
    b = street[key]
    print(f"ms-{name}.webp {im.size[0]}x{im.size[1]}  left:{b['l']}%;top:{b['t']}%;width:{b['w']}%")
print("ms-street.webp", (OUT / "ms-street.webp").stat().st_size, "바이트")
