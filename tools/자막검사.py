# -*- coding: utf-8 -*-
# 자막 · 화면 글 검사 — 렌더하기 전에 글자가 제대로 읽히는지 본다(2026-11-13, 서울로 애니 자막 판에서).
#
# 왜 있나: 11-13 서울로 애니 자막을 다시 굽는 데 렌더 11분이 세 번 들었다. 세 번 모두 **렌더한 뒤에야** 알았다 —
#   ① 강조 금빛이 「누구나 걷는 길」+「로」처럼 조사 · 어미 앞에서 끊겨, 맥락 없는 시험관 둘이 따로 보고 「노래방 자막처럼 색이 차오르는 중」이라 했다(점검표 61)
#   ② 가장 긴 줄이 화면보다 넓어 text-align:center가 오른쪽으로만 넘쳤다(현장 노트 · 영상_ffmpeg_자막)
#   ③ 공고가 「서울서체 70pt 이상」을 요구했는데 실제 화면(640×120 LED)에서 몇 화소로 보이는지 재 본 적이 없었다.
#   모두 글자 그림(PNG) 단계에서 잡히는 것이라, 렌더 앞으로 당겨 「사람이 기억하지 않아도 걸리게」 옮겼다.
#
#   python -I -X utf8 tools/자막검사.py <자막글.json | 글.txt> [--그림 <PNG 폴더>] [--화면 640x120] [--폭 2000]
#                                        [--글꼴 <ttf>] [--크기 108] [--pt 70] [--장면글 "1970 처음 열린 찻길;2015 차가 멈춘 날"] [--json]
#
#   <자막글.json>: {"줄": {"1": {"화면": ["얘야, <i>옛날이야기</i> 하나 해 줄까?"]}}} 또는 ["…", "…"] 또는 한 줄에 하나인 글 파일.
#   --그림: 화면마다 <폴더>/S01_1/0001.png … (투명 PNG 연번). 가운데 맞춤 · 실제 화면 화소에서 읽히는지를 이 그림으로 잰다.
#   --화면 640x120: 실제로 걸리는 화면의 화소 수(서울로미디어캔버스는 640×120). 글자가 그 화면에서 몇 줄을 차지하는지 센다.
#   --폭 2000: 영상 가로 화소(그림이 없을 때 글 너비를 글꼴로 재는 데 쓴다).
#   --pt 70: 공고가 정한 가장 작은 글자 크기(pt). --크기(px)와 견준다 — 72dpi 기준 1pt = 1.333px.
#   --장면글: 장면 안에 구운 글(현수막 · 간판)을 세미콜론으로. 자막이 같은 연도 · 같은 말을 같이 하면 확인으로 알린다.
#
# 끝 코드: 0 걸림 · 확인 없음 / 1 걸림 있음 / 2 걸림은 없고 눈으로 볼 것(확인)이 있음 — 통과로 치지 않는다.
import json
import math
import re
import runpy
import sys
from bisect import bisect_right
from pathlib import Path
from statistics import median

강조 = re.compile(r"<i>(.*?)</i>", re.S | re.I)
_흰색이름 = {"white", "snow", "ivory", "ghostwhite", "whitesmoke", "floralwhite"}
# Fable r4 P1 #4: 외부 CSS 색 우회(<c.lyricA> 등) 차단을 위해 단색 모드 WebVTT 클래스는 허용 목록만 통과
_허용웹VTT클래스 = _흰색이름 | {"fff", "ffffff", "offwhite", "speaker", "voice", "narrator", "sub", "subtitle", "caption", "plain", "default", "normal", "mono", "monochrome"}


def _흰미색_rgb(r, g, b):
    """단색 흰색 · 미색(예: #FFFFFF · #FFFFF0 · #FFFDFA)만 허용하고 노랑 · 금색 계열은 거른다."""
    return min(r, g, b) >= 230 and (max(r, g, b) - min(r, g, b)) <= 22


def _흰미색인가(값):
    s = re.sub(r"\s*!important\s*$", "", str(값 or "").strip().strip("\"'"), flags=re.I).strip().lower()
    if not s:
        return False
    if s in _흰색이름:
        return True
    m = re.fullmatch(r"#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})", s)
    if m:
        hx = m.group(1)
        if len(hx) in (3, 4):
            r, g, b = int(hx[0] * 2, 16), int(hx[1] * 2, 16), int(hx[2] * 2, 16)
        else:
            r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
        return _흰미색_rgb(r, g, b)
    m = re.fullmatch(r"rgba?\(\s*(\d{1,3})\s*(?:,\s*|\s+)(\d{1,3})\s*(?:,\s*|\s+)(\d{1,3})(?:\s*(?:,|/)\s*[\d.%]+)?\s*\)", s)
    if m:
        r, g, b = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return max(r, g, b) <= 255 and _흰미색_rgb(r, g, b)
    return False


def _색강조있나(t):
    """단색 흰색 · 미색을 벗어난 글자 색 지정 태그나 노래방 태그가 있으면 True(B3 · B6 · CB2 · GB14 · GB15 · GB24 · GB25)."""
    for m in re.finditer(r"<font\b([^>]*)>", t, re.I):
        cm = re.search(r"(?<![-\w])color\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+))", m.group(1), re.I)
        if cm:
            val = next((g for g in cm.groups() if g is not None), "")
            if not _흰미색인가(val):
                return True
    # GB14 · B3: 실제 HTML 태그 내부의 style 속성만 검사하고 따옴표 없는 style=color:yellow도 차단
    for tm in re.finditer(r"<(?:font|span|i|b|u|p|div|c)\b([^>]*)>", t, re.I):
        for m in re.finditer(r"\bstyle\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+))", tm.group(1), re.I):
            css = next((g for g in m.groups() if g is not None), "")
            for decl in css.split(";"):
                prop, sep, val = decl.partition(":")
                if sep and prop.strip().lower() == "color" and not _흰미색인가(val):
                    return True
    for m in re.finditer(r"<c\.([^>\s]+)(?:\s[^>]*)?>", t, re.I):
        토큰들 = [tok.lower() for tok in m.group(1).split(".") if tok]
        if any(tok not in _허용웹VTT클래스 for tok in 토큰들):
            return True
    for m in re.finditer(r"\{([^}]*)\}", t):
        inner = m.group(1)
        if re.search(r"\\[kK][fo]?\d+", inner):
            return True
        for cm in re.finditer(r"\\([1-4]?)c&h([0-9a-f]+)&?", inner, re.I):
            chan, hx = cm.group(1), cm.group(2)
            if chan in ("3", "4"):   # 테두리(\3c) · 그림자(\4c) 색은 흰색 단색 자막 가독성용이라 허용
                continue
            hx6 = hx[-6:].zfill(6)
            b, g, r = int(hx6[0:2], 16), int(hx6[2:4], 16), int(hx6[4:6], 16)
            if not _흰미색_rgb(r, g, b):
                return True
    return False


def _vtt_css색검사(원문):
    """GB13 · GB15: WebVTT STYLE / ::cue(...) 블록(주석 제거)에 흰색 · 미색 외 color 지정이 있으면 True."""
    for m in re.finditer(r"::cue(?:\([^)]*\))?\s*\{([^}]*)\}", 원문, re.I | re.S):
        body = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.S)
        for decl in body.split(";"):
            prop, sep, val = decl.partition(":")
            if sep and prop.strip().lower() == "color" and not _흰미색인가(val):
                return True
    return False


def _강조예외초과있나(t):
    """GA6 · GB14 · B2: --강조예외 화면에서도 한 화면 2어절 이상 강조(분리 태그·ASS 색/노래방·비흰색 style 포함)를 차단하고, 순백 래퍼는 제외한다."""
    칠한어절 = []
    for m in re.finditer(r"<(font|span|b|i|u|p|div|c(?:\.[^>\s]+)?)\b([^>]*)>(.*?)</(?:font|span|b|i|u|p|div|c)>", t, re.I | re.S):
        tag, attrs, body = m.group(1).lower(), m.group(2) or "", m.group(3)
        비흰색 = False
        if tag == "i":
            비흰색 = True
        elif tag.startswith("c."):
            비흰색 = any(tok not in _허용웹VTT클래스 for tok in tag[2:].split(".") if tok)
        elif tag == "font":
            cm = re.search(r"(?<![-\w])color\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+))", attrs, re.I)
            if cm and not _흰미색인가(next((g for g in cm.groups() if g is not None), "")):
                비흰색 = True
        if not 비흰색 and re.search(r"(?<![-\w])style\s*=", attrs, re.I):
            for sm in re.finditer(r"(?<![-\w])style\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+))", attrs, re.I):
                css = next((g for g in sm.groups() if g is not None), "")
                for decl in css.split(";"):
                    prop, sep, val = decl.partition(":")
                    if sep and prop.strip().lower() == "color" and not _흰미색인가(val):
                        비흰색 = True
        if 비흰색:
            w = 맨글(body).strip()
            if w:
                칠한어절.extend(w.split())
    if len(칠한어절) > 1:
        return " ".join(칠한어절)
    if re.search(r"\{[^}]*\\[kK][fo]?\d+[^}]*\}", t):
        w = 맨글(t).strip()
        if w:
            return w
    # ASS 비흰색 색 지시가 걸린 뒤 본문이 2어절 이상이면 차단
    for m in re.finditer(r"\{([^}]*)\}([^{]*)", t):
        inner, tail = m.group(1), 맨글(m.group(2)).strip()
        for cm in re.finditer(r"\\([1-4]?)c&h([0-9a-f]+)&?", inner, re.I):
            chan, hx = cm.group(1), cm.group(2)
            if chan in ("3", "4"):
                continue
            hx6 = hx[-6:].zfill(6)
            b, g, r = int(hx6[0:2], 16), int(hx6[2:4], 16), int(hx6[4:6], 16)
            if not _흰미색_rgb(r, g, b) and len(tail.split()) > 1:
                return tail
    return None


맨글 = lambda t: re.sub(r"</?(?:i|font\b[^>]*|span\b[^>]*|c(?:\.[^>\s]+)*(?:\s[^>]*)?)>|\{\\[^}]*\}", "", t, flags=re.I)


# SRT를 첫 인자로 주거나 기존 원고에 --자막시각 <SRT>를 붙인다.
# --영상 <최종본>은 VAD, --말구간 <JSON>은 영상 초 단위 [[시작, 끝], ...]를 쓴다.
def 말자막누락(말, 큐):
    """겹치는 자막을 합쳐도 연속 0.5초 이상 비어 있는 실제 발화 부분만 낸다."""
    덮임 = []
    for 시작, 끝, lines in sorted(큐, key=lambda cue: cue[0]):
        if 끝 <= 시작 or not any(re.sub(r"<[^>]+>", "", s).strip() for s in lines):
            continue
        if 덮임 and 시작 <= 덮임[-1][1]:
            덮임[-1] = (덮임[-1][0], max(끝, 덮임[-1][1]))
        else:
            덮임.append((시작, 끝))
    끝들 = [끝 for _, 끝 in 덮임]
    out = []
    for a, b in 말:
        if not (math.isfinite(a) and math.isfinite(b) and 0 <= a < b):
            raise ValueError("말 구간은 시작과 끝이 증가하는 영상 초여야 한다")
        남은 = a
        for i in range(bisect_right(끝들, a), len(덮임)):
            시작, 끝 = 덮임[i]
            if 시작 >= b:
                break
            if 시작 - 남은 >= 0.5:
                out.append((남은, 시작))
            남은 = max(남은, 끝)
            if 남은 >= b:
                break
        if b - 남은 >= 0.5:
            out.append((남은, b))
    return [("확인", f"{a:.2f}~{b:.2f}초", "말이 들리는 동안 말자막이 비어 있다") for a, b in out]


def 글읽기(p: Path):
    """자막글.json · 글 목록 json · 한 줄에 하나인 글 파일 → [(이름, 글)]."""
    if p.suffix.lower() == ".json":
        d = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(d, dict) and "줄" in d:
            return [(f"{n}_{j}", t) for n, v in d["줄"].items() for j, t in enumerate(v["화면"], 1)]
        if isinstance(d, dict):
            return [(str(k), v) for k, v in d.items()]
        return [(str(i + 1), t) for i, t in enumerate(d)]
    return [(str(i + 1), l) for i, l in enumerate(p.read_text(encoding="utf-8").splitlines()) if l.strip()]


def 글검사(화면들, 장면글=None, 단색=False, 강조예외=None):
    """원고만으로 보는 것 — 강조 어절 · 마침표 · 빈칸 · 장면 글과 겹침 · 단색 통일."""
    예외집합 = {str(x).strip() for x in (강조예외 or ()) if str(x).strip()}
    out = []
    for 이름, t in 화면들:
        s = 맨글(t)
        for m in 강조.finditer(t):
            w = 맨글(m.group(1))
            if not w.strip():
                continue
            i = s.find(w)
            if i < 0:
                out.append(("걸림", 이름, f"강조한 글을 본문에서 찾지 못했다 — 「{w}」")); continue
            if i > 0 and s[i - 1] != " ":
                out.append(("걸림", 이름, f"강조가 어절 중간에서 시작한다 — 「{w}」 ← 「{s}」(낱말 통째로 칠한다 · 점검표 61)"))
            j = i + len(w)
            if j < len(s) and s[j] != " ":
                out.append(("걸림", 이름, f"강조가 어절 중간에서 끝난다 — 「{w}」+「{s[j:].split(' ')[0]}」(조사 · 어미까지 묶는다 · 점검표 61)"))
        if s != s.strip() or "  " in s:
            out.append(("걸림", 이름, f"앞뒤 · 겹친 빈칸이 있다 — 「{s}」"))
        if s.rstrip().endswith("."):
            out.append(("확인", 이름, f"자막 끝에 마침표가 있다 — 「{s}」(물음표 · 느낌표 · 쉼표만 쓴다 · 점검표 6)"))
    if 장면글:
        연도 = lambda x: set(re.findall(r"(?:19|20)\d{2}", x))
        for 이름, t in 화면들:
            s = 맨글(t)
            칠한것 = [w for m in 강조.finditer(t) for w in (맨글(m.group(1)).strip(),) if w]
            for g in 장면글:
                같은해 = 연도(s) & 연도(g)
                if 같은해:
                    out.append(("확인", 이름, f"장면 안 글과 같은 연도를 함께 말한다 — 자막 「{s}」 · 장면 「{g}」({sorted(같은해)[0]}). 한 화면에 글이 두 줄로 겹쳐 읽힌다"))
                    if any(연도(w) & 같은해 for w in 칠한것):
                        out.append(("걸림", 이름, f"장면 안 글이 이미 말한 연도를 자막에서 또 칠했다 — 「{칠한것[0]}」 · 장면 「{g}」(같은 말이 두 색으로 두 번 · 점검표 61)"))
    # 강조를 고르는 규칙 — 줄마다 갈래가 다르면 보는 사람이 그 색의 뜻을 배울 수 없다(11-14 맹검 둘이 따로 같은 말을 했다)
    칠한화면 = [(이름, w) for 이름, t in 화면들 for m in 강조.finditer(t) for w in (맨글(m.group(1)).strip(),) if w]
    if 단색:
        out += _단색검사(화면들, 예외집합)
    if 칠한화면:
        비율 = len({이름 for 이름, _ in 칠한화면}) / max(1, len(화면들))
        if not 단색 and 비율 > 0.5:
            out.append(("확인", "-", f"자막 {len(화면들)}화면 가운데 {len({이름 for 이름, _ in 칠한화면})}곳을 칠했다({비율*100:.0f}%) — 줄마다 색이 있으면 AI 노래방 자막 무늬가 된다(점검표 61 · 12-08)"))
        갈래 = lambda w: ("때" if re.search(r"(?:19|20)\d{2}|겨울|여름|봄|가을|크리스마스|설날|추석", w) else
                        "사람" if re.search(r"할머니|할아버지|엄마|아빠|아이|아들|딸|손녀|손자|우리", w) else "그 밖")
        종류 = {갈래(w) for _, w in 칠한화면}
        if len(종류) > 1:
            보기 = " · ".join(f"「{w}」({갈래(w)})" for _, w in 칠한화면[:5])
            out.append(("확인", "-", f"칠한 낱말의 갈래가 섞였다({' · '.join(sorted(종류))}) — {보기}. 한 갈래로 묶지 않으면 그 색이 무엇을 뜻하는지 읽히지 않는다(점검표 61)"))
    return out


def _단색검사(화면들, 예외집합, 꼬리=""):
    """단색 자막 기준(--단색) 위반 검사 — 강조 태그와 비흰색 색·노래방 태그, 예외 화면의 다어절 통강조를 잡는다."""
    out = []
    정규예외 = set(예외집합) if 꼬리 else {x for x in 예외집합 if not x.lower().startswith("srt:")}
    칠한 = [(이름, w) for 이름, t in 화면들 for m in 강조.finditer(t) for w in (맨글(m.group(1)).strip(),) if w]
    예외밖강조 = [(이름, w) for 이름, w in 칠한 if str(이름) not in 정규예외]
    색지정화면 = [이름 for 이름, t in 화면들 if _색강조있나(t) and str(이름) not in 정규예외]
    예외다어절 = [(이름, w) for 이름, t in 화면들 if str(이름) in 정규예외 and (w := _강조예외초과있나(t))]
    if 예외밖강조:
        out.append(("걸림", f"{꼬리}-" if 꼬리 else "-", f"단색 자막 기준(--단색{꼬리})인데 강조 태그가 {len(예외밖강조)}곳 들어 있다 — 노란색 · 금색 강조는 AI 노래방 자막처럼 보이므로 단색 흰색 · 미색으로 통일한다(점검표 61 · 12-08)"))
    if 색지정화면:
        out.append(("걸림", f"{꼬리}{색지정화면[0]}" if 꼬리 else 색지정화면[0], f"단색 자막 기준(--단색{꼬리})인데 색 지정 태그(<font color>/ASS 색)가 {len(색지정화면)}화면에 들어 있다 — 단색 흰색 · 미색으로 통일한다(점검표 61 · GA22)"))
    for 이름, w in 예외다어절:
        out.append(("걸림", f"{꼬리}{이름}" if 꼬리 else 이름, f"강조 예외 화면이라도 한 어절만 칠한다 — 다어절 「{w}」 전체 강조는 금지다(점검표 61 · GA6)"))
    return out


def 그림검사(화면들, 폴더: Path, 화면화소=None):
    """구운 PNG로 보는 것 — 가운데 맞춤 · 실제 화면 화소에서의 글자 높이와 대비."""
    from PIL import Image
    import numpy as np
    out, 잰것 = [], []
    아래자리 = {}
    for 이름, t in 화면들:
        순번 = re.fullmatch(r"(\d+)_(\d+)", 이름)
        d = 폴더 / f"S{int(순번[1]):02d}_{순번[2]}" if 순번 else 폴더 / 이름
        if not d.is_dir():
            d2 = 폴더 / 이름
            if not d2.is_dir():
                out.append(("확인", 이름, f"글자 그림 폴더가 없다 — {d}")); continue
            d = d2
        장 = sorted(d.glob("*.png"))
        if not 장:
            out.append(("확인", 이름, f"글자 그림이 없다 — {d}")); continue
        im = Image.open(장[len(장) // 2]).convert("RGBA")
        a = np.asarray(im)[..., 3]
        xs = np.where((a > 200).any(axis=0))[0]
        ys = np.where((a > 200).any(axis=1))[0]
        if not len(xs):
            out.append(("걸림", 이름, "글자 그림에 불투명한 글자가 없다")); continue
        왼, 오 = int(xs.min()), im.width - 1 - int(xs.max())
        높이 = int(ys.max() - ys.min()) + 1
        잰것.append((이름, 왼, 오, 높이, im.width))
        # 두 줄 자막도 마지막 줄의 위치로 견준다. 한 컷의 화면 여러 장은 한 표다.
        아래자리.setdefault(순번[1] if 순번 else 이름, []).append((이름, (int(ys.max()) + 1) / im.height))
        if abs(왼 - 오) > max(12, im.width * 0.01):
            out.append(("걸림", 이름, f"글자가 가운데에 있지 않다 — 왼쪽 여백 {왼}px · 오른쪽 {오}px(글이 화면보다 넓으면 한쪽으로만 넘친다 · flex 가운데 맞춤)"))
        if 왼 < 0 or 오 < 0 or xs.min() == 0 or xs.max() == im.width - 1:
            out.append(("걸림", 이름, "글자가 화면 가장자리에 닿거나 잘렸다"))
        if 화면화소:
            W, H = 화면화소
            작 = im.resize((W, int(round(H * im.height / im.width * im.width / im.height)) if False else H), Image.BOX)
            aa = np.asarray(작)[..., 3].astype(np.int16)
            줄 = np.where((aa > 110).any(axis=1))[0]
            if not len(줄):
                out.append(("걸림", 이름, f"실제 화면({W}×{H})으로 줄이면 글자가 사라진다"))
            else:
                h = int(줄.max() - 줄.min()) + 1
                if h < 8:
                    out.append(("걸림", 이름, f"실제 화면({W}×{H})에서 글자 높이가 {h}줄뿐이다 — 한글은 8줄 아래면 획이 뭉개진다"))
                elif h < 12:
                    out.append(("확인", 이름, f"실제 화면({W}×{H})에서 글자 높이 {h}줄 — 획 많은 글자를 눈으로 본다"))
    if len(아래자리) >= 3:
        기준들 = [median(y for _, y in rows) for rows in 아래자리.values()]
        기준 = median(기준들)
        if sum(abs(y - 기준) <= 0.025 for y in 기준들) >= len(기준들) * 2 / 3:
            for rows in 아래자리.values():
                for 이름, y in rows:
                    if abs(y - 기준) > 0.06:
                        out.append(("확인", 이름, f"말자막 높이가 다른 컷과 다르다. 아래쪽 끝이 화면 높이의 {y:.0%}이고 보통은 {기준:.0%}다"))
    if 잰것:
        hs = [h for *_, h, _ in 잰것]
        print(f"  글자 높이 {min(hs)}~{max(hs)}px · 좌우 여백 차이 최대 {max(abs(l - r) for _, l, r, *_ in 잰것)}px · 화면 {잰것[0][4]}px", file=sys.stderr)
    return out


def 크기검사(화면들, 글꼴, 크기, pt최소, 폭):
    out = []
    if pt최소 and 크기:
        pt = 크기 * 0.75                                  # 72dpi: 1px = 0.75pt
        if pt < pt최소:
            out.append(("걸림", "-", f"글자 크기 {크기}px = {pt:.0f}pt — 규정 {pt최소}pt 아래다(규정 크기는 {pt최소 / 0.75:.0f}px부터)"))
    if 글꼴 and 크기 and 폭:
        from PIL import ImageFont
        ft = ImageFont.truetype(str(글꼴), 크기)
        for 이름, t in 화면들:
            w = ft.getlength(맨글(t))
            if w > 폭:
                out.append(("걸림", 이름, f"글이 화면보다 넓다 — {w:.0f}px > {폭}px 「{맨글(t)}」"))
            elif w > 폭 * 0.94:
                out.append(("확인", 이름, f"글이 화면 폭의 {w / 폭 * 100:.0f}% — 그늘 · 테두리 여백까지 더하면 넘칠 수 있다 「{맨글(t)}」"))
    return out


def main(argv):
    def 값(k, 기본=None):
        return argv[argv.index(k) + 1] if k in argv else 기본
    if len(argv) < 2 or argv[1].startswith("--"):
        print(__doc__ or "사용법은 이 파일 맨 위 주석", file=sys.stderr); return 1
    원고 = Path(argv[1])
    srt = str(원고) if 원고.suffix.lower() == ".srt" else 값("--자막시각")
    큐 = None
    if srt:
        읽기 = runpy.run_path(str(Path(__file__).with_name("자막맞추기.py")))["read_srt"]
        큐 = 읽기(srt)
    화면들 = ([(str(i), " ".join(lines)) for i, (_, _, lines) in enumerate(큐, 1)]
           if 원고.suffix.lower() == ".srt" else 글읽기(원고))
    장면글 = [s.strip() for s in (값("--장면글") or "").split(";") if s.strip()]
    강조예외 = [s.strip() for s in (값("--강조예외") or "").split(",") if s.strip()]
    out = 글검사(화면들, 장면글, 단색="--단색" in argv, 강조예외=강조예외)
    if "--단색" in argv:
        for src_p in [원고] + ([Path(srt)] if srt and str(srt) != str(원고) else []):
            try:
                raw_txt = src_p.read_text(encoding="utf-8-sig")
                if _vtt_css색검사(raw_txt):
                    out.append(("걸림", src_p.name, "WebVTT STYLE/::cue 블록에 흰색 · 미색 외 color 지정이 들어 있다(점검표 61 · GB13)"))
            except OSError as e:
                out.append(("걸림", src_p.name, f"WebVTT STYLE/::cue 검사용 원문을 읽지 못했다(점검표 61 · CB3): {e}"))
    if "--단색" in argv and 큐 is not None and 원고.suffix.lower() != ".srt":
        # GB23 · GB3 · B5 · Fable r4 P1 #3: 공백 정규화 + 동일 문구 출현 순번(norm, nth) 1:1 매칭으로
        # 2줄 JSON 원고도 정상 일치시키고, 중복 후렴의 첫 줄 예외가 둘째 큐로 퍼지지 않게 막는다.
        예외셋 = {str(x).strip() for x in 강조예외 if str(x).strip()}
        원고카운트, 예외원고키 = {}, set()
        for 이름, t in 화면들:
            norm = " ".join(맨글(t).split())
            if not norm:
                continue
            원고카운트[norm] = 원고카운트.get(norm, 0) + 1
            if str(이름) in 예외셋:
                예외원고키.add((norm, 원고카운트[norm]))
        srt예외 = {x[4:].strip() for x in 예외셋 if x.lower().startswith("srt:")}
        큐화면들 = [(str(i), " ".join(lines)) for i, (_, _, lines) in enumerate(큐, 1)]
        큐카운트, 적용예외 = {}, set()
        for 이름, t in 큐화면들:
            norm = " ".join(맨글(t).split())
            if norm:
                큐카운트[norm] = 큐카운트.get(norm, 0) + 1
            if 이름 in srt예외 or (norm and (norm, 큐카운트[norm]) in 예외원고키):
                적용예외.add(이름)
        out += _단색검사(큐화면들, 적용예외, 꼬리=" · SRT ")
    if "--말구간" in argv or "--영상" in argv:
        if 큐 is None:
            print("말자막의 시각이 필요하다. SRT를 주거나 --자막시각으로 지정한다", file=sys.stderr)
            return 1
        if "--말구간" in argv:
            try:
                말 = json.loads(Path(값("--말구간")).read_text(encoding="utf-8-sig"))
                out += 말자막누락(말, 큐)
            except (OSError, ValueError, TypeError):
                out.append(("확인", "-", "말 구간을 읽지 못했다. 영상 초 단위의 [시작, 끝] 목록을 확인한다"))
        else:
            검사 = runpy.run_path(str(Path(__file__).with_name("최종본검사.py")))
            확률, 이유 = 검사["vad_probs"](값("--영상"), timeline=True)
            if 확률 is None:
                if 이유 != 검사["NO_AUDIO_TRACK"]:
                    out.append(("확인", "-", f"말자막 누락을 재지 못했다. {이유}"))
            else:
                out += 말자막누락(검사["speech_runs"](확률, join=0.05), 큐)
    크기 = int(값("--크기", 0) or 0)
    out += 크기검사(화면들, 값("--글꼴"), 크기, float(값("--pt", 0) or 0), int(값("--폭", 0) or 0))
    if "--그림" in argv:
        화면화소 = None
        if "--화면" in argv:
            W, H = 값("--화면").lower().split("x")
            화면화소 = (int(W), int(H))
        out += 그림검사(화면들, Path(값("--그림")), 화면화소)
    걸림 = [x for x in out if x[0] == "걸림"]
    확인 = [x for x in out if x[0] == "확인"]
    if "--json" in argv:
        print(json.dumps({"화면": len(화면들), "걸림": len(걸림), "확인": len(확인),
                          "항목": [{"등급": a, "화면": b, "글": c} for a, b, c in out]}, ensure_ascii=False, indent=1))
    else:
        for a, b, c in out:
            print(f"  {a} {b}: {c}")
        print(f"자막 {len(화면들)}화면 · 걸림 {len(걸림)} · 확인 {len(확인)}")
    return 1 if 걸림 else (2 if 확인 else 0)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
