# 앱 소개서 원고 여섯 벌의 표지 제목에 앱 아이콘(어두운 판 SVG)을 심는다. 다시 돌려도 한 번만 들어간다.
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
    "PATH": "path",
    "PATH_유학원": "path",
    "PULSE": "pulse",
    "CALM": "calm",
}

MARK = "/* 앱아이콘: docs/디자인/앱아이콘_20261218 */"
CSS_ONE_LINE = MARK + "\n.cover h1 .appicon{display:inline-block;width:.9em;height:.9em;vertical-align:-.11em;margin-right:.26em}\n"
# 두 줄 이름(HANGUL 365)은 아이콘을 이름 위, 같은 왼쪽 선에 둔다. 제목 104px의 0.86배와 0.3배다.
CSS_TWO_LINE = MARK + "\n.p01 .cv .appicon{display:block;width:89px;height:89px;margin:0 0 31px}\n"


def icon_tag(key):
    svg = open(os.path.join(HERE, "svg", key, f"{key}-dark.svg"), "rb").read()
    return '<img class="appicon" alt="" src="data:image/svg+xml;base64,' + base64.b64encode(svg).decode("ascii") + '">'


def strip_old(html):
    html = re.sub(re.escape(MARK) + r"\n[^\n]*\n", "", html)
    return re.sub(r'<img class="appicon" alt="" src="data:image/svg\+xml;base64,[A-Za-z0-9+/=]+">', "", html)


def put(name, key):
    path = os.path.join(DOCS, f"_src_앱소개서_{name}_16x9.html")
    with open(path, encoding="utf-8", newline="") as f:
        html = f.read()
    before = html
    html = strip_old(html)
    tag = icon_tag(key)
    cover = html.find('class="cover')
    if name == "HANGUL365":
        anchor = '<div class="cv">'
        css = CSS_TWO_LINE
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
    html = html[:st] + css + html[st:]
    if html != before:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(html)
    print(f"{name:<12} {key:<11} {'바꿈' if html != before else '그대로'}")


if __name__ == "__main__":
    for name, key in BOOKS.items():
        put(name, key)
