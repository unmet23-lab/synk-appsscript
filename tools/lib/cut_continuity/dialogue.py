"""지시문의 발성 및 립싱크, 자막 크기와 원고 검수 기록을 대조한다."""

import re

from .sheet import 유한수, 빈칸, 편날짜, _글있음
from .visual_rules import _소품없음, _탈것이름, 소품표줄
from .rhythm import (
    립싱크최대, 립싱크판최대, _목록발성부정, _영발성명사, _발성부정, _리듬등급,
    _사람컷인가, _원고컷들, _판견본맵, _컷견본있음, 직접발성컷,
)


_따옴가사 = re.compile(r"\"([^\"\n]{1,})\"|“([^”\n]{1,})”|‘([^’\n]{1,})’|「([^」\n]{1,})」|『([^』\n]{1,})』|(?<![A-Za-z0-9])'((?:[^'\n]|(?<=[A-Za-z])'(?=[A-Za-z]))+)'(?![A-Za-z0-9])")
_간판따옴 = re.compile(
    r"\b(?:sign|label|poster|banner|board|book|screen|text|card|badge|tag|neon)\s+(?:that\s+)?(?:reads?|says?|reading|saying|showing|labeled|titled|with|marked)?\s*"
    r"(?:\"[^\"\n]+\"|“[^”\n]+”|‘[^’\n]+’|「[^」\n]+」|『[^』\n]+』|(?<![A-Za-z0-9])'(?:[^'\n]|(?<=[A-Za-z])'(?=[A-Za-z]))+'(?![A-Za-z0-9]))"
    r"|\b(?:file|track|clip|audio|sample|recording|stem)\s*(?:named|called)?\s*(?:\"[^\"\n]+\"|“[^”\n]+”|‘[^’\n]+’|(?<![A-Za-z0-9])'[^'\n]+'(?![A-Za-z0-9]))"
    r"|(?:\"[^\"\n]+\.(?:wav|mp3|ogg|m4a|flac|mp4)\"|'[^'\n]+\.(?:wav|mp3|ogg|m4a|flac|mp4)')",
    re.I,
)
_초구간값 = re.compile(
    r"(?:from\s+(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:s|sec|seconds?)?\s*(?:to|through|until|-|~|–)\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:s|sec|seconds?)\b"
    r"|(?<![A-Za-z0-9.])(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:s|sec|seconds?|초)?\s*[~–-]\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:s\b|sec\b|seconds?\b|초))",
    re.I,
)
_지시문발성 = re.compile(
    r"lip[- ]?sync|\bsings?\b|\bsinging\b|\bspeaks?\b|\bspeaking\b|\bsays?\b|\bsaying\b|\btalks?\b|\btalking\b|\bshouts?\b|\bshouting\b|\bwhispers?\b|\bwhispering\b|\bdelivers?\s+(?:the\s+)?lines?\b"
    r"|노래한|노래해|노래했|노래하|노래를?\s*부|립싱크|대사를?\s*(?:말|외치|치|읊|읽)|말하|말한|외치|속삭",
    re.I,
)
_비발성줄 = re.compile(r"^\s*(?:SIGN|TEXT|PROP|LOOK|CAMERA|PHYSICS|GRADE|PALETTE|FRAME|AROUND|NOT)\s*:", re.I)
_오디오1슬롯 = re.compile(r"@\s*오디오\s*1(?![0-9])")
_대사전용줄 = re.compile(r"^\s*(?:DIALOGUE|VOICE|대사)\s*:[ \t]*(\S.*)$", re.I | re.M)
_빈보이스값 = re.compile(r"^(?:none|no\s+(?:voice|dialogue|speech)|n/?a|silent|mute|muted|없음|무음|대사\s*없음|소리\s*없음|\"\"|''|<[^<>]{1,20}>)\s*[.!?]?$", re.I)
_소리라벨 = re.compile(r"(?:^|(?<=\s))(?:SOUND|소리)\s*:[ \t]*(.*?)(?=(?:\s+(?:ACTION|CAMERA|LOOK|PHYSICS|WHO|VOICE|DIALOGUE|NOT|SIGN|TEXT)\s*:)|$)", re.I | re.M)
_밖소리문장 = re.compile(r"\boff[- ]?screen\s+(?:narrat(?:or|ion)|voice|speech|dialogue)\b|\bvoice[- ]?over\b|\bnarrat(?:or|ion)\b|화면\s*밖\s*(?:목소리|내레이션|대사)|내레이션|나레이션", re.I)
_밖소리부정문구 = re.compile(
    r"\b(?:no|without)\s+(?:any\s+)?(?:voice[- ]?over|narration|off[- ]?screen(?:\s+(?:narrat(?:or|ion)|voice|speech|dialogue))?)\b"
    r"|(?:성우\s*)?(?:내레이션|나레이션|보이스 ?오버|화면\s*밖\s*(?:목소리|내레이션|대사))\s*(?:이|가|은|는|을|를)?\s*(?:없음|없이|없고|없다)",
    re.I,
)


def _실제가사있나(글):
    """GC17: 공백만 있거나 <가사> 같은 빈 틀 따옴표가 아닌 실제 대사·가사 텍스트가 있는지 확인."""
    for m in _따옴가사.finditer(글):
        inner = next((g for g in m.groups() if g is not None), "").strip()
        if inner and not re.fullmatch(r"<[^<>]{1,20}>|\.{2,}|…+", inner):
            return True
    return False


def _화면안발성문장들(줄들):
    """C2 · GC8 · GC18 · CC1 · GC4 · C1: 비발성 줄·부정된 보이스오버·화면 밖 내레이션 문장을 제외한 화면 속 발성 문장만 반환."""
    out = []
    for l in 줄들:
        for s in _문장나누기(l):
            검사문장 = _밖소리부정문구.sub(" ", s)
            if _밖소리문장.search(검사문장) and not re.search(r"lip[- ]?sync|립싱크|\bon[- ]?camera\b", 검사문장, re.I):
                continue
            out.append(s)
    return out


def _지시문발성있나(글):
    """영상 지시문 본문(비발성 줄 · 간판 인용 · 화면밖 내레이션 · 부정 구문 제외)에 화면 속 발성 · 립싱크 · DIALOGUE/VOICE 줄이 있는지 본다(GA6 · C2 · GC6 · GC18 · GC19)."""
    if not isinstance(글, str) or not 글.strip():
        return False
    for m in _대사전용줄.finditer(글):
        val = m.group(1).strip()
        if val and not _빈보이스값.match(val) and not _밖소리문장.search(val):
            return True
    줄들 = [l for l in 글.splitlines() if l.strip() and not _비발성줄.match(l)]
    화면안 = "\n".join(_화면안발성문장들(줄들))
    깨끗 = _발성부정.sub(" ", _목록발성부정.sub(" ", _간판따옴.sub(" ", 화면안)))
    return bool(re.search(r"lip[- ]?sync|립싱크", 깨끗, re.I) or _지시문발성.search(깨끗))


def _소리줄추출(글):
    return [m.group(1).strip() for m in _소리라벨.finditer(글) if m.group(1).strip()]


def _무음판인가(글):
    """SOUND/소리 줄 단독 무음 지시(No sound. / No audio / none / mute / silent / silence / 무음 / 소리 없음 / 음소거) 또는 비-NOT 줄의 Silent clip이면 True(A1 · CA1 · GA2 · GB17 · GC3 · GC17 · C4)."""
    비금지 = "\n".join(l for l in 글.splitlines() if not re.match(r"^\s*NOT\s*:", l, re.I))
    if re.search(r"\bSilent\s+clip\b", 비금지, re.I):
        return True
    for s in _소리줄추출(글):
        if re.search(r"(?:^|[.;!?]\s*)No\s+(?:sound|audio)(?:\s+at\s+all|,?\s*completely\s+silent)?\s*(?:[.;!?]|$)", s, re.I):
            return True
        if re.search(r"^\s*(?:none|mute|muted|silent|silence|무음|소리\s*없음|음소거)\s*(?:[.;!?]|$)", s, re.I):
            return True
    return False


def _문장나누기(줄):
    """따옴표(\"\" · “” · ‘’ · '' · 「」 · 『』) 내부의 . ! ? 에서는 쪼개지 않고 문장 경계만 나눈다(B1 · B5 · CB1 · GB19)."""
    out, buf, 열림 = [], [], None
    짝 = {'"': '"', '“': '”', '‘': '’', '「': '」', '『': '』'}
    n, i = len(줄), 0
    while i < n:
        ch = 줄[i]
        if 열림 is None and ch in 짝:
            열림 = 짝[ch]; buf.append(ch); i += 1
        elif 열림 is None and ch == "'" and (i == 0 or not 줄[i - 1].isalnum()):
            열림 = "'"; buf.append(ch); i += 1
        elif 열림 is not None and ch == 열림:
            if ch == "'" and i > 0 and i + 1 < n and 줄[i - 1].isascii() and 줄[i - 1].isalpha() and 줄[i + 1].isascii() and 줄[i + 1].isalpha():
                buf.append(ch); i += 1
            else:
                열림 = None; buf.append(ch); i += 1
        elif 열림 is None and ch in ".!?" and i + 1 < n and 줄[i + 1].isspace():
            buf.append(ch)
            s = "".join(buf).strip()
            if s: out.append(s)
            buf = []; i += 1
            while i < n and 줄[i].isspace(): i += 1
        else:
            buf.append(ch); i += 1
    s = "".join(buf).strip()
    if s: out.append(s)
    return out


def _소리전처리(s):
    s = re.sub(r"\bno\s+(?:voice[- ]?over|narration|other\s+voices?|background\s+voices?)\b", " ", s, flags=re.I)
    s = re.sub(r"(?:다른|배경|화면\s*밖)\s*목소리\s*(?:없음|없이)", " ", s)
    s = re.sub(r"\b(?:no\s+(?:sound|audio|voices?|dialogue|speech|vocals?|singing)\s+)?(?:during|for|in)\s+(?:the\s+)?(?:first|last|initial|final)\s+\d+(?:\.\d+)?\s*(?:s|sec|seconds?)\s*(?:room\s+tone\s+only|ambien(?:ce|t)(?:\s+sounds?)?\s+only)?\b", " ", s, flags=re.I)
    s = re.sub(r"\b(?:first|last|initial|final)\s+\d+(?:\.\d+)?\s*(?:s|sec|seconds?)\s+(?:room\s+tone\s+only|ambien(?:ce|t)(?:\s+sounds?)?\s+only|silent|silence)\b", " ", s, flags=re.I)
    s = re.sub(r"(?:앞뒤|앞|뒤|처음|끝)\s*\d+(?:\.\d+)?\s*초(?:는|간|동안)?\s*(?:무음|여유|대사\s*없음|소리\s*없음)", " ", s, flags=re.I)
    s = re.sub(r"\d+(?:\.\d+)?\s*[~–-]\s*\d+(?:\.\d+)?\s*초(?:는|간|동안)?\s*(?:무음|여유)", " ", s, flags=re.I)
    return s


def _무목소리인가(글):
    """SOUND 줄이 현장 발성을 차단하는 무음·환경음 전용 지시인지 본다(B1 · CB5 · C3 · CC5 · GC4 · GC9)."""
    줄들 = _소리줄추출(글)
    if not 줄들:
        return False
    s = _소리전처리(" ".join(줄들))
    긍정영역 = re.sub(rf"\b(?:no|without)\s+(?:any\s+)?(?:human\s+)?{_영발성명사}(?:\s*(?:[,/]|or|and|nor)\s*(?:no\s+)?(?:any\s+)?(?:human\s+)?{_영발성명사})*\b", " ", s, flags=re.I)
    긍정영역 = re.sub(r"\bvoice[- ]?over\b[^.,;\n]*|\boff[- ]?screen\s+(?:narrat(?:or|ion)|voice)[^.,;\n]*", " ", 긍정영역, flags=re.I)
    긍정영역 = _발성부정.sub(" ", _목록발성부정.sub(" ", 긍정영역))
    노래있음 = bool(re.search(r"\b(?:singing|sings?|vocals?|vocal|song|lip[- ]?sync)\b|노래|보컬|립싱크", 긍정영역, re.I))
    말있음 = bool(re.search(r"\b(?:speaking|speaks?|speech|dialogue|says?|saying|talks?|talking|shouts?|shouting|whispers?|whispering|voices?)\b|대사(?!관|령|부|성|당|원|적)|말하|말한|외치|속삭|목소리", 긍정영역, re.I))
    if not (노래있음 or 말있음) and re.search(r"\broom tone only\b|\bambien(?:ce|t)(?:\s+sounds?)?\s+only\b|목소리\s*없음|무음", s, re.I):
        return True
    if re.search(r"\b(?:no|without)\s+(?:any\s+)?(?:human\s+)?voices?\b|목소리\s*(?:없음|없이)", s, re.I) and not (노래있음 or 말있음):
        return True
    if re.search(r"\b(?:no|without)\s+(?:any\s+)?(?:dialogue|speech)\b|대사\s*(?:없음|없이)", s, re.I) and not (노래있음 or 말있음):
        return True
    if re.search(r"\b(?:no|without)\s+(?:any\s+)?(?:vocals?|singing)\b|(?:노래|보컬)\s*(?:없음|없이)", s, re.I) and not 말있음:
        return True
    return False


def _유효발화구간(글, 판길이=None, 여유필요=False, 장컷면제=False):
    """발성 절 안의 모든 시작~끝 초 구간을 읽어 (유효함, 거부이유) 반환 — 무음 여유 표기 제외(C2) · 음수 시작 차단(GC15) · 부동소수 오차 보정(GC16) · 5.05초 상한(장컷면제 시 주의 완화)."""
    정리글 = _소리전처리(글)
    발견 = []
    for m in _초구간값.finditer(정리글):
        a = float(m.group(1) if m.group(1) is not None else m.group(3))
        b = float(m.group(2) if m.group(2) is not None else m.group(4))
        발견.append((a, b))
    if not 발견:
        return False, None
    for a, b in 발견:
        if a < 0:
            return False, f"발화 초 구간({a:g}~{b:g}초)의 시작 시각이 음수다"
        if b <= a:
            return False, f"발화 초 구간({a:g}~{b:g}초)의 끝 시각이 시작보다 빠르거나 같다"
        if not 장컷면제 and (b - a) > 립싱크최대 + 0.05:
            return False, f"발화 초 구간({a:g}~{b:g}초, {b - a:.2f}초)이 {립싱크최대:g}초를 넘는다"
        if 판길이 is not None and b > 판길이 + 0.05:
            return False, f"발화 초 구간 끝({b:g}초)이 판 길이({판길이:g}초)를 넘는다"
    if 여유필요:
        가장앞 = min(a for a, _ in 발견)
        가장끝 = max(b for _, b in 발견)
        if 가장앞 < 0.20 - 1e-6:
            return False, f"목소리견본 발화 시작({가장앞:g}초)에 앞 0.4초(최소 0.2초) 여유가 없다"
        if 판길이 is not None and (판길이 - 가장끝) < 0.20 - 1e-6:
            return False, f"목소리견본 발화 끝({가장끝:g}초 / 판 {판길이:g}초)에 뒤 0.4초(최소 0.2초) 여유가 없다"
    return True, None


def _소리줄발성있나(글):
    """SOUND 줄에 부정·화면밖 구문을 걷어낸 뒤 현장 발성(노래·대사·목소리) 지시가 명시돼 있는지 본다(Fable r4 P1 #2 · C7 · GC8)."""
    줄들 = _소리줄추출(글)
    if not 줄들:
        return False
    s = _소리전처리(" ".join(줄들))
    s = re.sub(r"\bvoice[- ]?over(?:\s+only)?\b[^.,;\n]*|\boff[- ]?screen\s+(?:narrat(?:or|ion)|voice)[^.,;\n]*", " ", s, flags=re.I)
    긍정영역 = re.sub(rf"\b(?:no|without)\s+(?:any\s+)?(?:human\s+)?{_영발성명사}(?:\s*(?:[,/]|or|and|nor)\s*(?:no\s+)?(?:any\s+)?(?:human\s+)?{_영발성명사})*\b", " ", s, flags=re.I)
    긍정영역 = _발성부정.sub(" ", _목록발성부정.sub(" ", 긍정영역))
    긍정영역 = re.sub(r"\binstrumental\s+songs?\b", " ", 긍정영역, flags=re.I)
    return bool(re.search(r"\b(?:singing|sings?|vocals?|vocal|song|lip[- ]?sync|speaking|speaks?|speech|dialogue|says?|saying|talks?|talking|shouts?|shouting|whispers?|whispering|voices?)\b|노래|보컬|립싱크|대사(?!관|령|부|성|당|원|적)|말하|말한|외치|속삭|합창|열창|목소리", 긍정영역, re.I))


def _발성절나누기(문장):
    """C1: 따옴표 밖 쉼표/세미콜론으로 절을 나눠 비발성 앞뒤 여유 절(0.0~0.4초 숨 고름)을 발성 절과 분리한다."""
    out, buf, 열림 = [], [], None
    짝 = {'"': '"', '“': '”', '‘': '’', '「': '」', '『': '』'}
    for i, ch in enumerate(문장):
        if 열림 is None and ch in 짝:
            열림 = 짝[ch]; buf.append(ch)
        elif 열림 is None and ch == "'" and (i == 0 or not 문장[i - 1].isalnum()):
            열림 = "'"; buf.append(ch)
        elif 열림 is not None and ch == 열림:
            if ch == "'" and i > 0 and i + 1 < len(문장) and 문장[i - 1].isascii() and 문장[i - 1].isalpha() and 문장[i + 1].isascii() and 문장[i + 1].isalpha():
                buf.append(ch)
            else:
                열림 = None; buf.append(ch)
        elif 열림 is None and ch in ",;":
            s = "".join(buf).strip()
            if s: out.append(s)
            buf = []
        else:
            buf.append(ch)
    s = "".join(buf).strip()
    if s: out.append(s)
    return out


def 립싱크지시문(글, 발성컷=False, 등급="걸림", 견본있음=False, 소리설정=None, 판길이=None, 화면밖전용=False, 장컷면제=False):
    """T37 지시문 단계 — 영상 지시문 글 하나 → [(등급, 말)]."""
    out = []
    if not isinstance(글, str) or not 글.strip(): return out
    줄들 = [l for l in 글.splitlines() if l.strip() and not _비발성줄.match(l)]
    화면안문장들 = _화면안발성문장들(줄들)
    발성영역 = "\n".join(줄들)
    화면안영역 = "\n".join(화면안문장들)
    깨끗화면안 = _발성부정.sub(" ", _목록발성부정.sub(" ", _간판따옴.sub(" ", 화면안영역)))
    보이스대사줄 = [m.group(1).strip() for m in _대사전용줄.finditer(글) if m.group(1).strip() and not _빈보이스값.match(m.group(1).strip()) and not _밖소리문장.search(m.group(1))]
    # Fable r4 P1 #1 · GC7: 컷표는 화면밖소리 전용인데 화면 안 문장에 직접 발성·립싱크가 적히면 모순 걸림
    if 화면밖전용:
        명시충돌 = bool(re.search(r"lip[- ]?sync|립싱크", 깨끗화면안, re.I)) or bool(_지시문발성.search(깨끗화면안)) or bool(보이스대사줄)
        if 명시충돌:
            out.append((등급, "컷표는 「화면밖소리」 전용 판인데 지시문에 화면 속 립싱크 · 직접 발성이 함께 적혀 모순이다(67 · T37 · Fable r4 P1 · GC7)"))
    명시립싱크 = False if 화면밖전용 else bool(re.search(r"lip[- ]?sync|립싱크", 깨끗화면안, re.I))
    본문발성 = False if 화면밖전용 else (bool(_지시문발성.search(깨끗화면안)) or bool(보이스대사줄))
    무음주문 = _무음판인가(글) or _무목소리인가(글) or (소리설정 == "끔")
    발성판 = 발성컷 or 견본있음 or 명시립싱크 or 본문발성
    if 발성판 and 무음주문:
        사유 = "주문 설정이 「소리: 끔」" if 소리설정 == "끔" else "「SOUND: No sound.」 또는 목소리 없는 환경음만 적었다"
        out.append(("걸림", f"화면 속 인물이 노래 · 말하는 판인데 {사유}(67 · T37) — 무음으로 굽고 소리를 덮으면 입과 소리가 따로 논다. "
                            "목소리 견본을 @오디오 1로 붙이거나 SOUND · VOICE 줄에 직접 발성을 적는다(12-08 무음 생성 후 더빙 금지)"))
    수길이 = 유한수(판길이)
    if 발성판 and 수길이 is not None and 수길이 > 립싱크판최대:
        장컷등급 = "주의" if 장컷면제 else 등급
        out.append((장컷등급, f"발성 · 립싱크 판이 {수길이:g}초다 — 노래 · 대사 모두 앞뒤 0.4초 여유를 넣어 {립싱크판최대:g}초까지만 굽는다. 5초 안 컷으로 나눈다"
                              "(점검표 67 · 5~10초 판은 0.48~2.0초 밀림). 꼭 길어야 하면 해당 발성 컷에 「장컷까닭」을 적는다"))
    오디오참조있음 = bool(re.search(r"@\s*오디오", 발성영역))
    if 견본있음 and not _오디오1슬롯.search(발성영역):
        out.append((등급, "컷표에 「목소리견본」이 있는데 발성 지시문에 「@오디오 1」 참조가 없다(67 · T37 · GA5 · GA11 · GB15)"))
    if 발성판 and not 오디오참조있음 and not 무음주문:
        # Fable r4 P1 #2 · GC5 · GC6: 직접발성 판의 긍정 요건(비어있지 않은 VOICE/DIALOGUE 줄 · 발성 문장 따옴표 대사 · 현장 발성 SOUND)
        발성문장들 = [s for s in 화면안문장들 if _지시문발성.search(_발성부정.sub(" ", _목록발성부정.sub(" ", _간판따옴.sub(" ", s))))]
        따옴대사 = _실제가사있나(_간판따옴.sub(" ", "\n".join(발성문장들 + 보이스대사줄)))
        if not (보이스대사줄 or 따옴대사 or _소리줄발성있나(글)):
            out.append((등급, "직접 발성 판인데 VOICE 줄 · 따옴표 대사 · 현장 발성 SOUND 지시가 없다(67 · T37 · Fable r4 P1) — 환경음만 적으면 입이 움직이지 않거나 헛소리가 난다"))
    if 오디오참조있음 and 발성판:
        if not 견본있음 and not _오디오1슬롯.search(발성영역):
            out.append((등급, "발성 지시문에 「@오디오 1」 슬롯 참조가 없다 — 첫 번째 목소리 견본을 「@오디오 1」로 지정한다(67 · T37 · GA5 · GA11 · GC27)"))
        # C1 · CC2 · GC2 · GC14 · GC17 · C2: 쉼표 절 분리 시 앞선 시간절(From 0.40 s to 2.10 s,)이 발성 절과 떨어지지 않게 이어 붙인다
        발성절들 = []
        for s in 화면안문장들:
            절목록 = _발성절나누기(s)
            활성 = []
            for cl in 절목록:
                cl_clean = _발성부정.sub(" ", _목록발성부정.sub(" ", _간판따옴.sub(" ", cl)))
                활성.append(bool(_지시문발성.search(cl_clean) or re.search(r"@\s*오디오", cl)))
            for idx, cl in enumerate(절목록):
                if 활성[idx]:
                    발성절들.append(cl)
                elif re.fullmatch(r"(?:(?:at|from)\s+)?\d+(?:\.\d+)?\s*(?:s|sec|seconds?|초)?\s*(?:to|[~–-])\s*\d+(?:\.\d+)?\s*(?:s|sec|seconds?|초)?", cl.strip(), re.I) and ((idx + 1 < len(절목록) and 활성[idx + 1]) or (idx > 0 and 활성[idx - 1])):
                    발성절들.append(cl)
        발성절들 += 보이스대사줄
        발성블록 = "\n".join(발성절들)
        가사영역 = _간판따옴.sub(" ", 발성블록)
        가사 = _실제가사있나(가사영역)
        # GC2: @오디오 1이 환경음 전용이 아니라 실제 발성 절 또는 SOUND 동기화 줄에 연결돼 있는지 확인
        오디오발성연결 = any(_오디오1슬롯.search(cl) and (_지시문발성.search(_발성부정.sub(" ", _목록발성부정.sub(" ", cl))) or re.search(r"\b(?:sync|vocal|sing|speak|dialogue|voice)\b|맞춰|립싱크|보컬|대사|노래", cl, re.I)) for cl in 발성절들)
        if 견본있음 and _오디오1슬롯.search(발성영역) and not 오디오발성연결 and re.search(r"@\s*오디오\s*[2-9]", 발성블록):
            out.append((등급, "발성 절은 다른 @오디오 슬롯에 묶고 @오디오 1은 환경음으로 분리했다 — 주 발성 슬롯을 「@오디오 1」로 맞춘다(67 · T37 · GC2)"))
        초유효, 초사유 = _유효발화구간(발성블록, 판길이=수길이, 여유필요=(견본있음 or 오디오참조있음), 장컷면제=장컷면제)
        if not 가사 and not 초유효:
            out.append((등급, "@오디오에 맞춰 노래 · 말하게 하면서 실제 가사 · 대사(따옴표)도 발화 초 구간(시작~끝)도 적지 않았다(67 · T37 · S72 · S78) — "
                            "「From 0.40 s to 2.10 s she sings \"<가사>\"」처럼 가사와 구간을 적어야 입이 밀리거나 멈추지 않는다"))
        elif not 가사:
            out.append((등급, "@오디오 립싱크 지시문의 발성 줄에 따옴표 가사 · 대사가 없다(67 · T37) — 가사와 구간을 함께 적어야 입이 밀리지 않는다(S72 · S78)"))
        elif not 초유효:
            꼬리 = f" ({초사유})" if 초사유 else ""
            out.append((등급, f"@오디오 립싱크 지시문의 발성 줄에 유효한 발화 초 구간(시작~끝)이 없다{꼬리}(67 · T37) — 「From 0.40 s to 3.20 s」처럼 시작~끝 구간을 적는다(S72 · S78)"))
    return out


def 판립싱크상태(seq, rows, 글, 판견본=None, 판id=None, 견본덮음없음=False):
    """컷연속성검사 · 꾸러미만들기가 단일 정본으로 공유하는 판 단위 립싱크 상태 계산(Fable r4 · GB4)."""
    det = [d for d in (rows or []) if isinstance(d, dict)]
    모순들 = []
    for d in det:
        if d.get("화면밖소리") is True and (d.get("직접발성") is True or d.get("발성컷") is True):
            모순들.append(f"{d.get('cut', '?')}: 「화면밖소리」: true와 「직접발성」/「발성컷」: true가 함께 적혀 모순이다(67 · T37 · GB12)")
    원고컷 = _원고컷들(seq) if isinstance(seq, dict) else set()
    모두밖 = (bool(det) and any(d.get("화면밖소리") is True for d in det)
            and not any(d.get("화면밖소리") is not True and (_사람컷인가(d) or 직접발성컷(seq or {}, d, 원고컷, 판견본, 판id=판id)) for d in det))
    발성행 = [d for d in det if 직접발성컷(seq or {}, d, 원고컷, 판견본, 판id=판id)]
    견본있음 = (not 견본덮음없음) and (not 모두밖) and any(d.get("화면밖소리") is not True and _컷견본있음(d, 판견본, 판id=판id) for d in det)
    발성 = bool(발성행) or 견본있음
    본문발성 = not 모두밖 and _지시문발성있나(글)
    대상행 = 발성행 if 발성행 else ([d for d in det if d.get("화면밖소리") is not True] if (견본있음 or 본문발성) else [])
    장컷면제 = bool(대상행) and all(_글있음(d.get("장컷까닭")) for d in 대상행)
    return {"발성": 발성, "견본있음": 견본있음, "화면밖전용": 모두밖, "장컷면제": 장컷면제, "모순들": 모순들}


def 립싱크대조(seq, 컷들, 글, 폴더=None, 소리설정=None, 판길이=None, 판id=None):
    """T37 — 컷표에 이은 판의 영상 지시문 대조 → [(등급, 말)]. 판립싱크상태 단일 정본을 쓴다."""
    det = [d for d in (seq.get("detail") or []) if isinstance(d, dict) and d.get("cut") in set(컷들 or [])]
    등급 = _리듬등급(seq, 폴더)
    판견본 = _판견본맵(폴더)
    st = 판립싱크상태(seq, det, 글, 판견본=판견본, 판id=판id)
    out = [(등급, m) for m in st["모순들"]]
    수길이 = 유한수(판길이)
    if 수길이 is None:
        길이들 = [유한수(d.get("길이")) for d in det if 유한수(d.get("길이")) is not None]
        if 길이들:
            수길이 = max(길이들)
    out += [((등급 if 판정 == "걸림" else 판정), 말) for 판정, 말 in 립싱크지시문(
        글, st["발성"], 등급, 견본있음=st["견본있음"], 소리설정=소리설정, 판길이=수길이,
        화면밖전용=st["화면밖전용"], 장컷면제=st["장컷면제"],
    )]
    return out


간격부터 = "20261119"   # T25 · T26 — 이 날 이후 편(편 날짜)은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 다른 편의 판을 막지 않으려고)


def 차간격검사(seq, 폴더=None):
    """T25 — 한 컷에 탈것이 둘 이상(줄지어 선 차) 나오면 그 컷이 쓰는 장면 줄에 「차간격」(차 길이에 견준 간격, 지시문에 그대로 쓸 문장)이 있어야 한다(63) → [(등급, 어디, 글)].
    왜: 11-18 YOUTH UP 「잠깐」 — 높은 부감(C03)에서는 줄지은 차 사이가 차 길이 3분의 1쯤 벌어졌는데, 바로 다음 아이 눈높이(C04)에서는 하늘색 차와
    미니밴이 손가락 몇 개만 한 틈으로 붙었다. 유호님 「지금 차 거리가 긴데 갑자기 다음장면에서 차 거리가 엄청 좁아지거든? 이것때문에 부자연스럽고 이해가 덜돼」.
    간격은 「차 사이 아이」 이야기의 뼈대인데 표 어디에도 적지 않아 컷마다 모델이 정했다(원칙 3 한 편은 한 세계)."""
    out = []; 표 = 소품표줄(seq); 장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    def 탈것인가(이름):
        줄 = 표.get(이름)
        return (isinstance(줄, dict) and str(줄.get("종류") or "").strip() == "탈것") or bool(_탈것이름.search(str(이름)))
    빠진 = {}   # 장면 → [(컷, 탈것들)]
    for d in seq.get("detail") or []:
        if not isinstance(d, dict): continue
        소품 = d.get("소품") if isinstance(d.get("소품"), dict) else {}
        차 = [n for n, v in 소품.items() if v not in _소품없음 and 탈것인가(n)]
        if len(차) < 2: continue
        이름 = d.get("장면") if isinstance(d.get("장면"), str) else "(장면 없음)"
        줄 = 장면표.get(이름)
        if isinstance(줄, dict) and not 빈칸(줄.get("차간격")): continue
        빠진.setdefault(이름, []).append((d.get("cut"), 차[:2]))
    if not 빠진: return out
    날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 간격부터) else "주의"
    for 이름, 곳 in 빠진.items():
        컷들 = " · ".join(f"{c}({'·'.join(t)})" for c, t in 곳[:4]) + (" …" if len(곳) > 4 else "")
        out.append((등급, f"장면 {이름}", f"한 컷에 탈것이 둘 이상인데({컷들}) 장면 「{이름}」 줄에 「차간격」 칸이 없다 — 줄지은 차 사이를 차 길이에 견준 말"
                    f"(「차 길이 3분의 1 — 아이 하나가 겨우 들어간다」)로 한 번 적고, 그 장면의 그림 · 영상 지시문에 그대로 쓴다. 넓은 컷과 가까운 컷이 서로 다른 간격으로 나온다(63)"))
    return out


def 자막크기검사(seq, 폴더=None):
    """T26 — 말자막 줄(글자 종류 「말자막」)에 「크기」(1080 폭 화면의 글자 크기 px)가 있어야 하고 64 아래면 안 된다(4) → [(등급, 어디, 글)].
    왜: 11-18 YOUTH UP 「잠깐」 — 말자막을 48px(화면 폭 4.4%)로 구웠다. 유호님 「자막이 너무 작은것같아」. 휴대폰에서 읽히려면 1080 폭에서 64px 넘게(72px 권장),
    한 줄에 안 들어가면 두 줄로 나눈다."""
    out = []; 글자 = seq.get("글자") if isinstance(seq.get("글자"), list) else []
    날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 간격부터) else "주의"
    for i, g in enumerate(글자):
        if not isinstance(g, dict) or str(g.get("종류") or "").strip() != "말자막": continue
        k = g.get("크기")
        try: n = float(k)
        except (TypeError, ValueError): n = None
        if n is None:
            out.append((등급, f"글자 {i + 1}", f"말자막 「{str(g.get('글') or '')[:20]}」에 「크기」 칸이 없다 — 1080 폭 화면의 글자 크기(px)를 적는다. 64 아래면 휴대폰에서 작다(72 권장, 4)"))
        elif n < 64:
            out.append((등급, f"글자 {i + 1}", f"말자막 「{str(g.get('글') or '')[:20]}」 크기 {k:g}px — 1080 폭에서 64px 아래는 휴대폰에서 작다(72 권장, 한 줄에 안 들어가면 두 줄, 4)" if isinstance(k, (int, float)) else f"말자막 크기 {k} — 64px 아래(4)"))
    return out


최근판정, 최근바로 = 6, 2   # T21 주의 — 최근 판정 여섯(두 회차) 가운데 「바로」가 둘 이하면 합친 셈이 지나가도 알린다(막지 않는다, 11-25 유호님 「넣기」)
원고시험부터 = "20261118"   # T21 — 이 날 이후 편(편 날짜)은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 다른 편의 판을 막지 않으려고)


def 원고판정모음(z):
    """원고시험 줄 하나 → (판정, 셈). 「판정들」(회차마다 쌓은 판정)이 있으면 모두 세고, 없으면 「판정」 하나를 본다.
    「바로」가 모든 판정의 절반을 넘으면 「바로」, 아니면 바로가 아닌 판정 가운데 많은 쪽(같으면 「생각」)이다. 셈은 판정들일 때만 「바로 8 · 생각 4」 꼴, 판정이 없으면 (None, "")."""
    v = z.get("판정들")
    if isinstance(v, list):
        들 = [str(x).strip() for x in v if isinstance(x, str) and x.strip()]
        if not 들: return None, ""
        셈 = {}
        for x in 들: 셈[x] = 셈.get(x, 0) + 1
        셈글 = " · ".join(f"{k} {n}" for k, n in sorted(셈.items(), key=lambda kv: (kv[0] != "바로", -kv[1], kv[0])))
        if 셈.get("바로", 0) * 2 > len(들): return "바로", 셈글
        아닌 = sorted(((n, k) for k, n in 셈.items() if k != "바로"), key=lambda nk: (-nk[0], nk[1] != "생각", nk[1]))
        return (아닌[0][1] if 아닌 else "생각"), 셈글
    v = str(z.get("판정") or "").strip()
    return (v or None), ""


def 원고시험검사(seq, 폴더=None):
    """T21 — 내레이션 · 대사 원고(소리.원고)가 있으면 맥락 없는 눈이 줄마다 「한 번 듣고 바로 안다」고 판정한 기록(소리.원고시험)이
    지금 원고 글 그대로 있어야 한다(64) → [(등급, 어디, 글)].
    왜: 11-18 매경 정수리 — 자연 다큐 흉내로 정수리를 「땅」, 주인공을 「개체」에 빗댄 원고가 콘티 검수 두 번을 지나 내레이션까지 구워졌다.
    유호님 「대사가 너무 쓰레기인데 ? "정수리, 평생 볼수 없는다" 이게 도대체 무슨뜻이야 ?」. 검수는 그림과 짜임을 보고 원고 줄의 뜻은 따로 묻지 않았다.
    원고시험 꼴: {"누가": "<맥락 없는 눈>", "날짜": "YYYY-MM-DD", "줄": [{"글": "<원고 줄 그대로>", "판정들": ["바로", "생각", …], "뜻": "<그렇게 들린 뜻>"}]}
      줄은 원고 자리마다 하나다. 같은 글이 원고에 두 번 나오면 원고시험 줄도 두 번, 원고 차례대로 짝짓는다.
      「판정들」에는 회차마다 읽은 눈의 판정을 지우지 않고 쌓는다. 글이 그대로인 줄은 모든 회차를 합쳐 「바로」가 절반을 넘어야 지나간다(같으면 생각).
      글을 고친 줄은 새 줄로 다시 센다. 눈 하나의 옛 꼴 「판정」: "바로|생각|모름"도 받는다(판정들이 있으면 판정은 보지 않는다).
      합친 셈은 지나가는데 최근 판정 여섯(두 회차) 가운데 「바로」가 둘 이하인 줄은 막지 않고 주의로 알린다. 앞뒤 줄을 고쳐 뜻이 흐려진 줄은 쌓인 옛 「바로」가 가리기 때문이다(11-25).
    11-25 공모전 편: 판정을 글로 묶어 같은 글 두 자리에 마지막 판정이 함께 붙었고, 두 회차씩만 세자 「생각」이 회차마다 다른 줄로 옮겨 다녀 27회차까지 지나가지 못했다."""
    소리 = seq.get("소리") if isinstance(seq.get("소리"), dict) else {}
    원고 = 소리.get("원고")
    if not isinstance(원고, list) or not 원고: return []
    def 고름(t): return " ".join(str(t).split())
    자리 = []   # (원고 몇째 줄, 글, 컷) — 원고 차례
    for i, x in enumerate(원고):
        if isinstance(x, (list, tuple)) and x and isinstance(x[-1], str) and x[-1].strip():
            자리.append((i + 1, 고름(x[-1]), x[0].strip() if len(x) > 1 and isinstance(x[0], str) else ""))
        elif isinstance(x, dict) and str(x.get("글") or "").strip():
            자리.append((i + 1, 고름(x["글"]), str(x.get("컷") or "").strip()))
    if not 자리: return []
    날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 원고시험부터) else "주의"
    시험 = 소리.get("원고시험")
    줄 = 시험.get("줄") if isinstance(시험, dict) else None
    if not isinstance(줄, list) or not 줄:
        return [(등급, "소리 원고", f"내레이션 · 대사 원고 {len(자리)}줄에 「원고시험」 칸이 없다 — 원고를 화면 없이 글로만 맥락 없는 눈에게 주고 "
                 f"줄마다 「바로 · 생각 · 모름」과 들린 뜻을 받아 소리.원고시험.줄의 「판정들」에 적는다. 빗댄 말(땅 · 개체 · 장비)은 한 번 듣고 뜻이 안 통한다(64)")]
    판정줄 = {}   # 글 → 원고시험 줄들(적힌 차례)
    for z in 줄:
        if isinstance(z, dict) and isinstance(z.get("글"), str) and z["글"].strip(): 판정줄.setdefault(고름(z["글"]), []).append(z)
    몇번 = {}
    for _, g, _ in 자리: 몇번[g] = 몇번.get(g, 0) + 1
    몇째 = {}; out = []
    for 몇줄, g, 컷 in 자리:
        k = 몇째.get(g, 0); 몇째[g] = k + 1
        곳 = f"「{g}」" + (f"(원고 {몇줄}번째 줄{' · ' + 컷 if 컷 else ''})" if 몇번[g] > 1 else "")
        zs = 판정줄.get(g, [])
        if k >= len(zs):
            if zs:
                out.append((등급, "소리 원고", f"{곳} — 이 글이 원고에 {몇번[g]}번 나오는데 원고시험 줄은 {len(zs)}번이다. 나오는 자리마다 원고 차례대로 줄을 하나씩 두고 판정을 적는다(64)"))
            else:
                out.append((등급, "소리 원고", f"{곳} — 원고시험에 이 글 그대로의 판정이 없다. 원고를 고쳤으면 고친 줄을 다시 시험한다(64)"))
            continue
        v, 셈 = 원고판정모음(zs[k])
        if v is None:
            out.append((등급, "소리 원고", f"{곳} — 원고시험 줄에 판정이 없다. 읽은 눈의 판정을 「판정들」에 적는다(64)"))
        elif v != "바로":
            본 = f"맥락 없는 눈의 판정을 모든 회차 합쳐도 「바로」가 절반을 넘지 않는다({셈})" if 셈 else f"맥락 없는 눈의 판정이 「{v}」으로 나왔다"
            out.append((등급, "소리 원고", f"{곳} — {본}. 빗대지 말고 쉬운 말로 한 줄에 한 가지를 말하게 고친 뒤 다시 시험한다(64)"))
        elif 셈:
            최근 = [x.strip() for x in zs[k]["판정들"] if isinstance(x, str) and x.strip()][-최근판정:]
            if len(최근) == 최근판정 and 최근.count("바로") <= 최근바로:
                out.append(("주의", "소리 원고", f"{곳} — 합친 셈은 지나가지만({셈}) 최근 판정 {최근판정}개 가운데 「바로」는 {최근.count('바로')}개뿐이다. "
                            f"앞뒤 줄을 고쳐 뜻이 흐려졌으면 이 줄도 고쳐 다시 시험한다(64)"))
    return out
