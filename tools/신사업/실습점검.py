"""실습 뒤 본인이 표시하는 한 장. 정답이나 명단을 담지 않는다."""
import json
import sys
from pathlib import Path
from 납품시안 import register, header, line, rule, sheet, check, footer, INK, M, H, GREY, BLACK, HexColor

criteria = {
    "minibar": ["확인표에서 맥주 두 병이 나온 객실을 찾았다.", "손님께 사과하고 고친 계산서의 확인을 부탁했다."],
    "bus": ["오후 1시 전에 도착할 가장 늦은 버스를 골랐다.", "막힐 때를 대비해 더 이른 버스도 안내했다."],
    "logbook": ["처리 중인 일만 골라 이미 한 조치를 설명했다.", "다음 근무자가 확인할 일까지 말로 전했다."],
}


def render(order):
    register()
    out = Path.cwd()
    dst = "self-check.pdf"
    c = sheet(out, dst, "SYNK   /   Self check")
    header(c, "shift", order["branch"] + "   /   CHECK")
    line(c, M, 118, "내 응대 돌아보기", 31, "Head")
    line(c, M, 151, "혼자 해낸 항목에 표시하세요. 빈칸은 7일 뒤 다시 연습해요.", 13)
    line(c, 339, 193, "오늘", 11, "Head", INK, "center")
    line(c, 388, 193, "7일 뒤", 11, "Head", INK, "center")
    required = []
    for i, task in enumerate(order["tasks"]):
        y = 206 + i * 109
        rule(c, y, BLACK)
        line(c, M, y+25, "%02d" % (i+1), 13, "Bold", INK)
        line(c, M+31, y+25, task["title"], 16, "Head")
        required.append(task["title"].replace(" ", ""))
        for j, value in enumerate(criteria[task["id"]]):
            row = y + 53 + j * 25
            line(c, M, row, value, 13)
            c.setStrokeColor(HexColor(GREY))
            for x in (339, 388):
                c.rect(x-6, H-row-1, 12, 12, stroke=1, fill=0)
    rule(c, 538)
    line(c, M, 567, "다음에 다시 말해 볼 한 문장", 15, "Head")
    line(c, M, 589, "실제 손님이나 직원의 정보는 적지 마세요.", 11, "Body", GREY)
    rule(c, 630)
    footer(c, "01 / 01")
    c.save()
    check(out / dst, 1, [required])


if __name__ == "__main__":
    render(json.load(sys.stdin))
