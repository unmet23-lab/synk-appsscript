"""예약 작업의 내부 검토용 견적서. 입력은 정규화된 금액·시기·작업량, 출력은 PDF 바이트뿐이다."""
import json
import sys
from io import BytesIO
from pathlib import Path

# 로컬 Python의 fontTools와 공식 런타임의 ReportLab을 함께 쓸 수 있다.
runtime = Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/Lib/site-packages"
if runtime.is_dir():
    sys.path.append(str(runtime))
from 견본 import register, MARK, CORAL, BLACK, GREY, WHITE
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas

W, H, L, R = 595, 842, 42, 553
INK, SOFT, FAINT = "#313337", "#F4F5F6", "#D9DCE0"


def money(n):
    return f"{n:,}원"


def page(c, doc, i, q):
    def text(x, top, value, size=11, face="Body", color=INK, right=False, width=None):
        w = pdfmetrics.stringWidth(value, face, size)
        if right:
            x -= w
        if x < L-1 or x + w > R+1 or (width is not None and w > width):
            raise ValueError("text width")
        c.setFillColor(HexColor(color))
        c.setFont(face, size)
        c.drawString(x, H-top, value)

    def box(x, y, w, h, color):
        c.setFillColor(HexColor(color))
        c.rect(x, H-y-h, w, h, stroke=0, fill=1)

    def rule(y, color=FAINT):
        box(L, y, R-L, .75, color)

    def label(x, top, value):
        text(x, top, value, 9.7, "Head", GREY)

    c.drawImage(str(MARK / "synk-master-dark.png"), L, H-59, 90, 25,
                preserveAspectRatio=True, anchor="w", mask="auto")
    owner = "가상 문의 예시" if doc["sample"] else "내부 검토용"
    text(R, 51, f'{owner}   /   {doc["date"]}   /   {doc["id"]}', 10, "Head", GREY, True)
    rule(75, BLACK)
    box(L, 102, 5, 26, CORAL)
    text(L+16, 124, q["title"] + " 견적서", 25, "Head", BLACK)
    text(L, 156, q["detail"], 13)
    text(L, 177, q["scope"], 11, "Body", GREY)
    box(L, 199, R-L, 93, BLACK)
    text(L+17, 225, "내부 추천 금액", 11, "Head", WHITE)
    text(L+17, 266, money(q["amount"]), 30, "Head", WHITE)
    text(R-17, 236, f'총 {q["minutes"]:,}분 예상', 13, "Head", WHITE, True)
    text(R-17, 262, f'시간당 {money(q["hourly"])} 가정', 11, "Body", "#D1D4DA", True)
    label(L, 323, "고객 희망 예산")
    label(307, 323, "희망 구매 시기")
    text(L, 348, q["budget"], 15, "Head", BLACK, width=245)
    text(307, 348, q["when"], 15, "Head", BLACK, width=244)
    rule(367)
    text(L, 407, "작업별 산정 근거", 15, "Head", BLACK)
    text(R, 406, "예상 소요 시간", 10, "Head", GREY, True)
    rule(422, BLACK)
    for ix, (task, minutes) in enumerate(q["steps"]):
        y = 448 + 37 * ix
        text(L+1, y, f"0{ix+1}", 10, "Bold", GREY)
        text(L+36, y, task, 12)
        text(R, y, f"{minutes:,}분", 12, "Head", BLACK, True)
        rule(y+12)
    text(L, 560, "예상 시간에 시간당 단가를 적용한 뒤 천 원 단위로 올렸습니다.", 10, "Body", GREY)
    box(L, 588, R-L, 125, SOFT)
    text(L+16, 618, "승인 전 확인", 13, "Head", BLACK)
    flags = q["flags"]
    notes = [" / ".join(flags[j:j+3]) for j in range(0, len(flags), 3)] or ["고객이 요청한 범위와 일정을 원문에서 대조"]
    notes.append(q["limits"])
    for j, line in enumerate(notes):
        text(L+16, 645 + 22*j, line, 11, "Body", INK, width=475)
    text(L, 744, "확정 가격이나 청구서가 아닙니다. 세금과 납기는 확정 전이며, 외화 예산은 환산하지 않았습니다.", 10, "Body", GREY)
    text(L, 762, "승인함에서 최신 문의와 답변 초안을 확인하세요. 이 문서는 고객에게 전송되지 않습니다.", 10, "Body", GREY)
    rule(786, BLACK)
    text(L, 808, "SYNK    /    INTERNAL ESTIMATE", 9, "Bold", BLACK)
    text(R, 808, f'{i:02}   /   {len(doc["quotes"]):02}', 10, "Bold", BLACK, True)
    c.showPage()


def render(doc):
    register()
    stream = BytesIO()
    c = canvas.Canvas(stream, pagesize=(W, H), invariant=1)
    c.setTitle("SYNK 견적 검토 " + doc["id"])
    c.setAuthor("SYNK")
    for i, quote in enumerate(doc["quotes"], 1):
        page(c, doc, i, quote)
    c.save()
    return stream.getvalue()


if __name__ == "__main__":
    sys.stdout.buffer.write(render(json.loads(sys.stdin.buffer.read())))
