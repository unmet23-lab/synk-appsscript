# 앱 소개서 원고 일곱 벌의 표지 제목에 앱 아이콘(어두운 판 SVG)을 심는다. 다시 돌려도 한 번만 들어간다.
#   python docs/디자인/앱아이콘_20261218/표지에넣기.py
# 그다음 원고를 발표물빌드.js로 굽는다(README의 「소개서 표지에 넣은 방식」).
import base64, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
DOCS = os.path.join(ROOT, "docs", "발표물")

# 원고 이름 -> 아이콘
BOOKS = {
    "LEVEL": "level",
    "HANGUL365": "hangul-365",
    "HANGUL365_mn": "hangul-365",
    "PATH": "path",
    "PATH_유학원": "path",
    "PULSE": "pulse",
    "CALM": "calm",
}

MARK = "/* 앱아이콘: docs/디자인/앱아이콘_20261218 */"
CSS_ONE_LINE = MARK + "\n.cover h1 .appicon{display:inline-block;width:.9em;height:.9em;vertical-align:-.11em;margin-right:.26em}\n"
# HANGUL 365 원고(한국어 판과 몽골어 판)는 표지 틀 이름이 달라(.p01 .name) 같은 크기의 규칙을 그 이름에 건다. 12-19 유호님 「가운데로 맞춰」로
# 두 줄 왼쪽 정렬이던 표지를 다른 넷과 같은 가운데 한 줄로 바꿨다.
CSS_HANGUL = MARK + "\n.p01 .name .appicon{display:inline-block;width:.9em;height:.9em;vertical-align:-.11em;margin-right:.26em}\n"


def icon_tag(key):
    svg = open(os.path.join(HERE, "svg", key, f"{key}-dark.svg"), "rb").read()
    return '<img class="appicon" alt="" src="data:image/svg+xml;base64,' + base64.b64encode(svg).decode("ascii") + '">'


def strip_old(html):
    # 작업본은 CRLF로 풀려 있을 수 있어 줄끝을 가리지 않고 지운다(12-19, LF만 보던 판은 두 번 넣었다)
    html = re.sub(re.escape(MARK) + r"\r?\n[^\r\n]*\r?\n", "", html)
    return re.sub(r'<img class="appicon" alt="" src="data:image/svg\+xml;base64,[A-Za-z0-9+/=]+">', "", html)


def put(name, key):
    path = os.path.join(DOCS, f"_src_앱소개서_{name}_16x9.html")
    with open(path, encoding="utf-8", newline="") as f:
        html = f.read()
    before = html
    html = strip_old(html)
    tag = icon_tag(key)
    cover = html.find('class="cover')
    if name.startswith("HANGUL365"):
        anchor = '<h1 class="name">'
        css = CSS_HANGUL
    else:
        anchor = '<h1 class="latin"><span class="nb">' if name == "CALM" else '<h1 class="latin">'
        css = CSS_ONE_LINE
    at = html.find(anchor)
    if at < 0:
        sys.exit(f"{name}: 표지 제목 자리({anchor})를 못 찾았다")
    if cover >= 0 and not (cover < at < html.find("</section>", cover)):
        sys.exit(f"{name}: 처음 나온 제목이 표지 안에 있지 않다")
    end = at + len(anchor)
    html = html[:end] + tag + html[end:]
    st = html.find("</style>")
    nl = "\r\n" if "\r\n" in html else "\n"
    html = html[:st] + css.replace("\n", nl) + html[st:]
    if html != before:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(html)
    print(f"{name:<12} {key:<11} {'바꿈' if html != before else '그대로'}")


if __name__ == "__main__":
    for name, key in BOOKS.items():
        put(name, key)
