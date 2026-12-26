"""유학 60초 확인 화면의 글꼴 세 벌과 OFL.txt를 저장소 정본 글꼴에서 굽는다.

    python experiences/study-cost-check/qa/build-font.py

- assets/suit-study-check.woff2: SUIT Variable(가변 굵기 유지). 이 화면 원천과 PATH 앱 자료(experiences/path-app/*.mjs)에
  나오는 한글을 모두 담는다. PATH 자료가 매일 갱신돼도 같은 낱말을 쓰는 한 글자가 빠지지 않게 하려는 것이다.
  core.test.mjs가 지금 자료의 한글이 모두 들어 있는지 검사한다(빠지면 이 스크립트를 다시 돌린다).
- assets/inter-tight-study-check.woff2: Inter Tight SemiBold. 라틴, 키릴(몽골어 Ө Ү 포함), ₮ ₩ ₫, 화살표와 수학 기호.
- assets/dm-mono-study-check.woff2: DM Mono Medium. 날짜와 비자 코드에만 쓰는 ASCII.
- assets/OFL.txt: 세 글꼴의 SIL Open Font License 원문을 이어 붙인다.
Python의 fontTools와 Brotli가 필요하다.
"""
from pathlib import Path
import glob

from fontTools import subset
from fontTools.ttLib import TTFont

SCREEN = Path(__file__).resolve().parents[1]
REPO = SCREEN.parents[1]
FONTS = REPO / "docs/브랜드_폰트"
ASSETS = SCREEN / "assets"

SUIT = FONTS / "SUIT/SUIT-Variable.woff2"
INTER = FONTS / "InterTight/InterTight-SemiBold.ttf"
MONO = FONTS / "DM_Mono/DMMono-Medium.ttf"
LICENSES = [
    ("SUIT", FONTS / "SUIT/LICENSE_OFL.txt"),
    ("Inter Tight", FONTS / "InterTight/OFL.txt"),
    ("DM Mono", FONTS / "DM_Mono/OFL.txt"),
]

ASCII = set(range(0x20, 0x7F))
INTER_RANGES = [
    (0x20, 0x7E), (0xA0, 0x17F), (0x400, 0x4FF), (0x2010, 0x2027), (0x2030, 0x203A),
    (0x20A9, 0x20A9), (0x20AB, 0x20AB), (0x20AE, 0x20AE), (0x2190, 0x2199), (0x2212, 0x2212), (0x2248, 0x2248),
]


def hangul_chars():
    files = [SCREEN / n for n in ("index.html", "app.js", "core.mjs", "i18n.mjs", "share-card.mjs")]
    files += [Path(p) for p in glob.glob(str(REPO / "experiences/path-app/*.mjs"))]
    files.append(REPO / "experiences/play-common/me/ask.mjs")  # 알려 주신 것으로 골라 둔 까닭과 함께 쓰기 줄
    chars = set()
    for f in files:
        text = f.read_text(encoding="utf-8")
        chars.update(ord(c) for c in text if 0xAC00 <= ord(c) <= 0xD7A3 or 0x3131 <= ord(c) <= 0x318E)
    # 낫표와 가운뎃점처럼 한글 글에 섞이는 기호(SUIT의 unicode-range 안)
    chars.update([0x300C, 0x300D])
    return chars


def ranges(spec):
    out = set()
    for a, b in spec:
        out.update(range(a, b + 1))
    return out


def bake(source, chars, output, keep_variable=False):
    font = TTFont(source, recalcTimestamp=False)
    cmap = set(font.getBestCmap())
    wanted = chars & cmap
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.hinting = False
    options.notdef_outline = True
    sub = subset.Subsetter(options=options)
    sub.populate(unicodes=wanted)
    sub.subset(font)
    if keep_variable and "fvar" not in font:
        raise ValueError("가변 축이 사라졌습니다: " + str(source))
    font.flavor = "woff2"
    tmp = output.with_suffix(".woff2.tmp")
    font.save(tmp)
    tmp.replace(output)
    return len(wanted), len(chars - cmap), output.stat().st_size


def main():
    ASSETS.mkdir(exist_ok=True)
    han = hangul_chars()
    with TTFont(SUIT) as f:
        missing = han - set(f.getBestCmap())
    if missing:
        raise ValueError("SUIT에 없는 한글: " + ", ".join(f"U+{n:04X}" for n in sorted(missing)))
    print("SUIT", bake(SUIT, han | ASCII, ASSETS / "suit-study-check.woff2", keep_variable=True))
    inter = ranges(INTER_RANGES)
    with TTFont(INTER) as f:
        need = {0x20AE, 0x20A9, 0x4E8, 0x4E9, 0x4AE, 0x4AF, 0x2212, 0x2248, 0x2197}
        lack = need - set(f.getBestCmap())
    if lack:
        raise ValueError("Inter Tight에 없는 글자: " + ", ".join(f"U+{n:04X}" for n in sorted(lack)))
    print("Inter Tight", bake(INTER, inter, ASSETS / "inter-tight-study-check.woff2"))
    print("DM Mono", bake(MONO, ASCII, ASSETS / "dm-mono-study-check.woff2"))
    parts = []
    for name, path in LICENSES:
        parts.append(f"===== {name} =====\n\n" + path.read_text(encoding="utf-8").replace("\r\n", "\n").strip() + "\n")
    (ASSETS / "OFL.txt").write_text("\n".join(parts), encoding="utf-8", newline="\n")
    print("OFL.txt", (ASSETS / "OFL.txt").stat().st_size)


if __name__ == "__main__":
    main()
