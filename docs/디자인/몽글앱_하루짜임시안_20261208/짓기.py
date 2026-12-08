# -*- coding: utf-8 -*-
"""몽글의 하루, 하루 짜임 시안(새로 생기는 다섯 화면)을 짓는다(2026-12-08).

    python3 -X utf8 docs/디자인/몽글앱_하루짜임시안_20261208/짓기.py          # 시안 HTML을 짓는다
    node docs/디자인/몽글앱_하루짜임시안_20261208/찍기.mjs                     # 390×844 다섯 장을 판/에 찍는다

새 그림을 굽지 않는다. 그림은 승인 시안(몽글앱_첫시안_20261204/자산)과
승인된 튜터 카드 그림(experiences/brand-opening/assets/tutors)에서 이미 있는 것만 가져와
원고.html의 %%IMG:<이름>%% 자리에 심고, SUIT를 tools/lib/브랜드폰트.js로 심어
.tmp/mongle-day-1208/몽글의하루_하루짜임시안.html을 짓는다.
"""
import base64
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
첫시안 = HERE.parent / "몽글앱_첫시안_20261204" / "자산"
튜터 = ROOT / "experiences" / "brand-opening" / "assets" / "tutors"
OUT = ROOT / ".tmp" / "mongle-day-1208" / "몽글의하루_하루짜임시안.html"

IMG = {
    "day1": 첫시안 / "day1.webp",        # 가방 가게(튜터 고르기의 위 장면)
    "day2": 첫시안 / "day2.webp",        # 빵집(아침 길)
    "board": 첫시안 / "board.webp",      # 빵집 안 빈 판(숙제의 메뉴판)
    "dayend2": 첫시안 / "dayend2.webp",  # 둘째 날 밤 방(밤 정리)
    "street": 첫시안 / "street.webp",    # 첫 주 길(돌아온 날)
    "kkamong": 튜터 / "kkamong-기본.webp",
    "marin": 튜터 / "marin-기본.webp",
}


def data_uri(p):
    return "data:image/webp;base64," + base64.b64encode(Path(p).read_bytes()).decode()


def main():
    src = (HERE / "원고.html").read_text(encoding="utf-8")
    keys = set(re.findall(r"%%IMG:([A-Za-z0-9]+)%%", src))
    없음 = sorted(keys - IMG.keys())
    if 없음:
        sys.exit(f"원고에 있는데 IMG 표에 없는 그림: {없음}")
    for k in keys:
        src = src.replace(f"%%IMG:{k}%%", data_uri(IMG[k]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(src, encoding="utf-8")
    r = subprocess.run(["node", str(ROOT / "tools" / "lib" / "브랜드폰트.js"), "--심기", str(OUT)],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout.strip() or r.stderr.strip())
    print(f"[지음] {OUT}  {OUT.stat().st_size / 1024:.0f}KB")


if __name__ == "__main__":
    main()
