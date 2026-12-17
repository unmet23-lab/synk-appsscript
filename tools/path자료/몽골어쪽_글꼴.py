"""몽골어 유학 쪽(/study-abroad/mn/)의 키릴 글꼴과 OFL.txt를 저장소 정본 글꼴에서 굽는다.

    python tools/path자료/몽골어쪽_글꼴.py

공용 스타일(lando.css)의 Inter Tight와 SUIT에는 키릴 글자와 ₮가 없어 몽골어가 기기 글꼴로 섞여 보인다.
정본 Inter Tight 가변 글꼴(docs/브랜드_폰트/InterTight/InterTight-Variable.woff2)에서 키릴(U+0400-04FF, 몽골어 Ө Ү 포함)과
₮(U+20AE)만 잘라 굵기 축째로 담는다. 쪽은 같은 'Inter Tight' 이름에 unicode-range를 붙여 이 파일을 부르므로 라틴 글자는
공용 파일이 그대로 맡는다. 자료가 바뀌어도 이 파일은 바뀌지 않는다. Python의 fontTools와 Brotli가 필요하다.
"""
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "docs/브랜드_폰트/InterTight/InterTight-Variable.woff2"
LICENSE = REPO / "docs/브랜드_폰트/InterTight/OFL.txt"
OUT = REPO / "experiences/synk-home-v2/public/study-abroad/mn/assets"
RANGES = [(0x400, 0x4FF), (0x20AE, 0x20AE)]


def main():
    font = TTFont(str(SRC))
    cmap = font.getBestCmap()
    want = [c for a, b in RANGES for c in range(a, b + 1) if c in cmap]
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.drop_tables += ["DSIG"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=want)
    sub.subset(font)
    OUT.mkdir(parents=True, exist_ok=True)
    font.flavor = "woff2"
    font.save(str(OUT / "inter-tight-mn.woff2"))
    (OUT / "OFL.txt").write_text("Inter Tight (inter-tight-mn.woff2)\n\n" + LICENSE.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    print(f"글자 {len(want)}개를 {(OUT / 'inter-tight-mn.woff2').relative_to(REPO)}에 구웠습니다.")


if __name__ == "__main__":
    main()
