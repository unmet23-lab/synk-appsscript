# 손글씨 이름표의 조판 원고: 칸마다 글 하나를 SUIT로 친다.
#   python -I -X utf8 원고만들기.py <SUIT-Medium.otf> <나갈 png> [칸.json]
# 칸.json은 {"grid": [열, 줄], "cells": [["키", "글"], …]}(옛 꼴 [["키", "글"], …]는 3×3). 글의 \n은 두 줄.
# 없으면 첫 묶음(일터 이름 아홉, 3×3)을 친다.
import sys, json
from PIL import Image, ImageDraw, ImageFont

FIRST = [['care-home', '요양보호사'], ['hotel-front', '호텔 프런트'], ['duty-free', '면세점 판매'],
         ['medical-coordinator', '의료 코디네이터'], ['customer-care', '고객상담'], ['trade-office', '해외영업과 무역'],
         ['medical-coordinator-2l', '의료\n코디네이터'], ['trade-office-2l', '해외영업과\n무역'], ['coming-soon', '곧 열려요']]

def load(path):
    if not path:
        return (3, 3), FIRST
    d = json.load(open(path, encoding='utf-8'))
    if isinstance(d, list):
        return (3, 3), d
    return tuple(d['grid']), d['cells']

if __name__ == '__main__':
    font_path, out = sys.argv[1], sys.argv[2]
    (cols, rows), cells = load(sys.argv[3] if len(sys.argv) > 3 else None)
    assert len(cells) <= cols * rows, (len(cells), cols, rows)
    N = 2048
    img = Image.new('RGB', (N, N), 'white')
    d = ImageDraw.Draw(img)
    cw, ch = N / cols, N / rows
    for i, (_, text) in enumerate(cells):
        cx, cy = (i % cols) * cw + cw / 2, (i // cols) * ch + ch / 2
        size = 112
        while True:
            f = ImageFont.truetype(font_path, size)
            box = d.multiline_textbbox((0, 0), text, font=f, spacing=int(size * 0.35), align='center')
            if box[2] - box[0] <= cw * 0.8 or size < 60:
                break
            size -= 4
        w, h = box[2] - box[0], box[3] - box[1]
        d.multiline_text((cx - w / 2 - box[0], cy - h / 2 - box[1]), text, font=f, fill='black', spacing=int(size * 0.35), align='center')
        print(f'{text!r:24s} 크기 {size}')
    img.save(out)
    print(out, img.size)
