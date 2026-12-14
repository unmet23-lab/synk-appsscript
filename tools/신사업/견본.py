"""승인된 자료와 가상의 예시로만 네 사업의 사내 검토 파일을 만든다."""
import json
import subprocess
import sys
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as PdfFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "docs" / "브랜드_폰트"
MARK = ROOT / "docs" / "디자인" / "브랜드로고_정본_20261209" / "png"
PALETTE = json.loads((ROOT / "docs" / "디자인_토큰.json").read_text(encoding="utf-8"))["색"]["킷"]
CORAL = next(c["hex"] for c in PALETTE if c["이름"] == "Coral")
BLACK, WHITE, GREY = "#0A0A0A", "#FFFFFF", "#545454"
W, H, M = 440, 700, 32


def register():
    for name, weight in (("Body", 500), ("Head", 800)):
        font = TTFont(BRAND / "SUIT" / "SUIT-Variable.woff2")
        font = instantiateVariableFont(font, {"wght": weight}, inplace=True)
        # ReportLab은 같은 PostScript 이름의 두 인스턴스를 한 굵기로 합친다.
        for entry in font["name"].names:
            if entry.nameID == 6:
                entry.string = f"SUIT-{weight}".encode(entry.getEncoding())
        font.flavor = None
        stream = BytesIO()
        font.save(stream)
        stream.seek(0)
        pdfmetrics.registerFont(PdfFont(name, stream))
    for name, weight in (("Latin", "Medium"), ("Bold", "Bold")):
        path = BRAND / "InterTight" / f"InterTight-{weight}.ttf"
        pdfmetrics.registerFont(PdfFont(name, str(path)))


def sheet(out, name, title):
    c = canvas.Canvas(str(out / name), pagesize=(W, H), invariant=1)
    c.setTitle(title)
    c.setAuthor("SYNK")
    return c


def line(c, x, y, value, size, face="Body", color=BLACK, align="left"):
    width = pdfmetrics.stringWidth(value, face, size)
    x -= {"left": 0, "center": width/2, "right": width}[align]
    if x < 0 or x+width > W or y > H or y < size * .72:
        raise ValueError(f"글자 위치 확인 필요 {x}, {y}, {width}")
    c.setFillColor(HexColor(color))
    c.setFont(face, size)
    c.drawString(x, H-y, value)


def paragraph(c, top, value, size, space, face="Body", color=BLACK, limit=H):
    text = ""
    for token in value.split():
        candidate = (text + " " + token).strip()
        if pdfmetrics.stringWidth(candidate, face, size) > W-2*M:
            line(c, M, top, text, size, face, color)
            text = token
            top += space
        else:
            text = candidate
    if top > limit:
        raise ValueError("문단 높이 확인 필요")
    line(c, M, top, text, size, face, color)


def rule(c, y, color="#D8D8D8"):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(.65)
    c.line(M, H-y, W-M, H-y)


def header(c, logo, label, dark=False):
    ink = WHITE if dark else BLACK
    if dark:
        c.setFillColor(HexColor(BLACK))
        c.rect(0, 0, W, H, fill=1, stroke=0)
    file = MARK / f"synk-{logo}-{'white' if dark else 'dark'}.png"
    c.drawImage(str(file), M, H-47, 142, 21, preserveAspectRatio=True, anchor="w", mask="auto")
    line(c, W-M, 41, label, 11, "Latin", ink, "right")
    rule(c, 65, "#444444" if dark else "#BEBEBE")


def name_card(out, card):
    if card["state"] != "proof" or len(card["letters"]) != 3:
        raise ValueError("첫 조판은 선택한 세 음절 표기 전용")
    c = sheet(out, "한글이름.pdf", card["selected"])
    header(c, "entertainment", "HANGEUL   /   01")
    c.setFillColor(HexColor(CORAL))
    c.circle(311, H-195, 90, stroke=0, fill=1)
    # 해 안의 물결은 고른 이름의 자모 수에 맞춰 겹친다.
    c.saveState()
    mask = c.beginPath()
    mask.circle(311, H-195, 90)
    c.clipPath(mask, stroke=0)
    c.setStrokeColor(HexColor(WHITE))
    c.setLineWidth(1.8)
    for k in range(sum(len(s["parts"]) for s in card["letters"])):
        y = H-210-k*8
        c.bezier(212, y+23, 273, y-56, 335, y+75, 410, y-6)
    c.restoreState()
    for i, letter in enumerate(card["letters"]):
        line(c, 28+i*110, 224+i*152, letter["syllable"], 163, "Head")
    rule(c, 584, BLACK)
    name_size = min(50, 260 / pdfmetrics.stringWidth(card["name"], "Bold", 1))
    line(c, M, 644, card["name"], name_size, "Bold")
    line(c, W-M, 644, "나의 한글 이름", 14, "Body", BLACK, "right")
    c.showPage()
    header(c, "entertainment", "HANGEUL   /   02", True)
    line(c, M, 143, card["selected"], 51, "Head", WHITE)
    line(c, M, 184, card["name"], 25, "Latin", CORAL)
    for i, entry in enumerate(card["letters"]):
        x = M+(i+.5)*(W-M*2)/3
        line(c, x, 326, entry["syllable"], 69, "Body", WHITE, "center")
        line(c, x, 374, "  ".join(entry["parts"]), 19, "Body", WHITE, "center")
        c.setStrokeColor(HexColor("#606060"))
        c.rect(x-55, H-557, 110, 110, fill=0)
        c.setDash(2, 3)
        c.line(x, H-557, x, H-447)
        c.line(x-55, H-502, x+55, H-502)
        c.setDash()
    line(c, M, 635, "내 이름을 한 글자씩 써 봐요.", 20, "Body", WHITE)
    c.save()


def button(c, top, value, target, number):
    c.setFillColor(HexColor(BLACK))
    rect = (M, H-top-49, W-M, H-top)
    c.rect(M, H-top-49, W-2*M, 49, stroke=0, fill=1)
    line(c, M+17, top+31, value, 17, "Head", WHITE)
    line(c, W-M-17, top+30, f"{number}쪽", 12, "Body", WHITE, "right")
    c.linkRect("", target, rect, relative=0, thickness=0)


def hotel_practice(out, cases):
    c = sheet(out, "호텔실습.pdf", "호텔 프런트 실습")
    for i, (t, title) in enumerate(zip(cases, ["1105호 미니바 요금", "공항버스 안내"], strict=True)):
        c.bookmarkPage(t["id"])
        header(c, "shift", f"FRONT DESK    /    0{i+1}")
        line(c, M, 123, title, 31, "Head")
        paragraph(c, 165, t["question"], 18, 26, limit=196)
        paragraph(c, 224, t["help"].split(" (")[0], 14, 20, "Latin", GREY, 281)
        rule(c, 299, BLACK)
        line(c, M, 325, t["tool"]["title"].replace(" · ", "   /   "), 15, "Head")
        for j, (left, right) in enumerate(t["tool"]["rows"]):
            y = 357+j*29
            line(c, M, y, left, 15)
            line(c, W-M, y, right.replace(" · ", "    "), 15, "Body", BLACK, "right")
        if i == 1:
            line(c, M, 416, t["tool"]["note"], 12, "Body", GREY)
        rule(c, 434)
        line(c, M, 464, "답을 누르거나 표시된 쪽을 펼쳐 보세요.", 14, "Body", GREY)
        for j, option in enumerate(t["options"]):
            button(c, 486+58*j, option["label"], option["id"], 4*i+j+2)
        c.showPage()
        for option in t["options"]:
            c.bookmarkPage(option["id"])
            header(c, "shift", f"FRONT DESK    /    0{i+1}")
            line(c, M, 124, "내가 고른 답", 15, "Body", GREY)
            line(c, M, 177, option["label"], 37, "Head")
            rule(c, 223, BLACK)
            line(c, M, 264, "선배의 설명", 15, "Body", GREY)
            paragraph(c, 306, option["feedback"], 22, 32, "Head", limit=399)
            if option["id"] == t["answer"]:
                rule(c, 424)
                paragraph(c, 462, t["task"], 16, 23, "Body", GREY, 492)
                paragraph(c, 529, t["example"], 17, 24, limit=588)
                if i == 0:
                    button(c, 610, "다음 질문으로", cases[1]["id"], 5)
                else:
                    button(c, 610, "처음부터 다시 연습하기", cases[0]["id"], 1)
            else:
                rule(c, 424)
                paragraph(c, 462, t["question"], 17, 24, "Body", GREY, 552)
                button(c, 610, "다시 골라 보기", t["id"], 4*i+1)
            c.showPage()
    c.save()


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    data = json.loads(subprocess.check_output(["node", str(Path(__file__).with_name("첫시험.mjs"))]))
    destination.mkdir(parents=True, exist_ok=False)
    register()
    name_card(destination, data["card"])
    hotel_practice(destination, data["training"])
    for key, filename in (("commerce", "해외판매처.json"), ("catalog", "상품정보.jsonld")):
        (destination / filename).write_text(json.dumps(data[key], ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
