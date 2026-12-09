"""60초 광고 진단 화면용 글꼴 셋을 화면 글자만 남겨 굽는다. python -X utf8 build-font.py

SUIT는 OFL 예약 이름이 있어 이름 칸을 「SYNK Studio Fit Sans」로 바꾼다(광고_20261127/짓기.py와 같은 규칙).
Inter Tight(굵기 700)와 DM Mono(Medium)는 예약 이름이 없지만 화면 글자만 남긴다.
"""
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory

from fontTools import subset
from fontTools.ttLib import TTFont

SCREEN = Path(__file__).resolve().parents[1]
REPO = SCREEN.parents[1]
FONTS = REPO / "docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets"
ASSETS = SCREEN / "assets"
ALIAS = "SYNK Studio Fit Sans"


def screen_chars():
    chars = set(range(32, 127))
    for filename in ("index.html", "app.js", "core.mjs", "data.mjs", "audit.mjs", "share-card.mjs"):
        text = (SCREEN / filename).read_text(encoding="utf-8")
        chars.update(ord(c) for c in text if ord(c) >= 32)
    return chars


def license_text():
    return (ASSETS / "OFL.txt").read_text(encoding="utf-8")


def build_one(source, output, wanted, rename=None, require_all=False):
    with TemporaryDirectory(dir=ASSETS, prefix=".studio-fit-font-") as tmp:
        candidate = Path(tmp) / "candidate.woff2"
        with TTFont(source, recalcTimestamp=False) as font:
            cmap = set(font.getBestCmap())
            missing = wanted - cmap
            if require_all and missing:
                raise ValueError(f"{source.name}에 없는 화면 문자: " + ", ".join(f"U+{n:04X}" for n in sorted(missing)))
            keep = wanted & cmap
            options = subset.Options()
            options.layout_features = ["*"]
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
            options.hinting = False
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=keep)
            subsetter.subset(font)
            if rename:
                for name in font["name"].names:
                    if name.nameID in (1, 3, 4, 6, 16, 17, 21, 22, 25) or name.nameID >= 256:
                        text = name.toUnicode().replace("SUIT Variable", ALIAS).replace("SUITVariable", ALIAS.replace(" ", ""))
                        text = text.replace("SUIT", ALIAS)
                        name.string = text.encode(name.getEncoding())
            font.flavor = "woff2"
            font.save(candidate)
        with TTFont(candidate) as result:
            got = set(result.getBestCmap())
            if got != keep:
                raise ValueError(f"{output.name}: 저장한 글자 수가 예상과 다릅니다.")
            if rename:
                names = result["name"]
                reserved = any("SUIT" in n.toUnicode() for n in names.names if n.nameID not in (0, 7, 8, 9, 10, 11, 12, 13, 14))
                if reserved or names.getDebugName(16) != ALIAS:
                    raise ValueError("SUIT 예약 이름이 남아 있거나 가족 이름이 별칭과 다릅니다.")
        digest = hashlib.sha256(candidate.read_bytes()).hexdigest()[:12]
        candidate.replace(output)
    print(f"{output.name}: {len(keep)}자, {output.stat().st_size}바이트, sha256 {digest}")


def main():
    lic = license_text()
    for needle in ("SUIT", "Inter Project Authors", "DM Mono Project Authors", "SIL OPEN FONT LICENSE Version 1.1"):
        if needle not in lic:
            raise ValueError(f"assets/OFL.txt에 「{needle}」 고지가 없습니다.")
    chars = screen_chars()
    build_one(FONTS / "SUIT.woff2", ASSETS / "suit-studio-fit.woff2", chars, rename=True, require_all=True)
    build_one(FONTS / "InterTight.woff2", ASSETS / "inter-tight-studio-fit.woff2", set(range(32, 127)))
    build_one(FONTS / "DMMono.ttf", ASSETS / "dm-mono-studio-fit.woff2", set(map(ord, " 0123456789")), require_all=True)


if __name__ == "__main__":
    main()
