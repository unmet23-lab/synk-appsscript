"""SHIFT 화면용 가변 글꼴을 굽는다. python build-font.py [출력.woff2]"""
import argparse
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory

from fontTools import subset
from fontTools.ttLib import TTFont


SCREEN = Path(__file__).resolve().parents[1]
SOURCE = SCREEN.parents[1] / "docs/브랜드_폰트/SUIT/SUIT-Variable.woff2"
RELEASE = SCREEN / "assets/suit-one-task.woff2"


def screen_chars():
    chars = set(range(32, 127))
    for filename in ("index.html", "app.js", "core.mjs", "data.mjs"):
        for line in (SCREEN / filename).read_text(encoding="utf-8").splitlines():
            # SUIT에 없는 U+2500은 JS 절 제목 주석에만 쓰인다.
            if line.lstrip().startswith("/*") and line.rstrip().endswith("*/"):
                line = line.replace("─", "")
            chars.update(ord(c) for c in line if ord(c) >= 32)
    return chars


def variable_style(font):
    axes = [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes]
    return axes, [i.coordinates for i in font["fvar"].instances]


def build(output):
    if output.suffix.lower() != ".woff2" or output.resolve() == SOURCE.resolve():
        raise ValueError("출력에는 원본과 다른 WOFF2 파일을 지정하세요.")
    license_file = SOURCE.with_name("LICENSE_OFL.txt")
    license_text = license_file.read_text(encoding="utf-8")
    published = (SCREEN / "assets/OFL.txt").read_text(encoding="utf-8")
    if published.splitlines() != [line.rstrip() for line in license_text.splitlines()]:
        raise ValueError("배포용 OFL.txt가 SUIT 라이선스 원본과 다릅니다.")
    chars = screen_chars()
    with TemporaryDirectory(dir=output.parent, prefix=".shift-font-") as tmp:
        candidate = Path(tmp) / "candidate.woff2"
        with TTFont(SOURCE, recalcTimestamp=False) as font:
            missing = chars - set(font.getBestCmap())
            if missing:
                raise ValueError("원본에 없는 화면 문자: " + ", ".join(f"U+{n:04X}" for n in sorted(missing)))
            original_style = variable_style(font)
            options = subset.Options()
            options.layout_features = ["*"]
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
            options.hinting = False
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=chars)
            subsetter.subset(font)
            for name in font["name"].names:
                text = name.toUnicode()
                if name.nameID == 13:
                    text = license_text
                elif name.nameID in (1, 3, 4, 6, 16, 25) or name.nameID >= 256:
                    text = text.replace("SUIT Variable", "SHIFT One Task").replace("SUITVariable", "SHIFTOneTask")
                name.string = text.encode(name.getEncoding())
            font.flavor = "woff2"
            font.save(candidate)
        with TTFont(candidate) as result:
            names = result["name"]
            if set(result.getBestCmap()) != chars or variable_style(result) != original_style or not result["gvar"].variations:
                raise ValueError("저장한 글꼴의 글자 또는 가변 굵기가 예상과 다릅니다.")
            reserved_name = any("SUIT" in n.toUnicode() for n in names.names if n.nameID not in (0, 11, 13, 14))
            if reserved_name or names.getDebugName(16) != "SHIFT One Task" or names.getDebugName(13) != license_text:
                raise ValueError("저장한 글꼴의 가족 이름 또는 내장 라이선스가 예상과 다릅니다.")
        digest = hashlib.sha256(candidate.read_bytes()).hexdigest()
        candidate.replace(output)
    print(f"{output}: {len(chars)}자, {output.stat().st_size}바이트, SHA-256 {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=RELEASE)
    build(parser.parse_args().output)
