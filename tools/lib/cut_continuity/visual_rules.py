"""장면의 빛과 색감, 소품, 컨셉팩과 인물의 일관성을 검사한다."""

import json
import re
from pathlib import Path

from . import _도구폴더
from .sheet import 빈칸, 숫자, 한칸, 편날짜, 열기, _글있음


# ───────── 빛 이름(2026-11-11 — 팁 장부 47행 「조명효과 기억해」 · 점검표 60) ─────────
# 왜 있나: 장면의 「빛」 칸이 자유 글이라 「a large soft light falls on his face from the front」 같은 평평한 앞빛이 그대로 나갔다(로맨스 옛 시작 그림의 얼굴 좌우빛 0.131 · 원본 0.289).
#   장면마다 빛을 이름(docs/마케팅/제작양식/영상양식/빛이름.json의 34개 가운데 한둘)으로 부르고, 옆빛 이름이면 키 빛이 오는 쪽을 문장에 적게 한다.
#   앞에서 고르게 비추는 말은 앞빛 이름(High key · Butterfly · Flat light)을 고른 장면에서만 지나간다 — 부정문(「no fill from the front」)도 걸리니 그늘 쪽을 긍정문으로 쓴다.
#   사람 없는 컷도 장면의 빛 줄을 그대로 쓰니, 그런 컷이 있는 장면의 빛 줄에 사람 낱말(her · face)이 있으면 건다(몸이 들어온다 — 지시문 틀 이미지 7).
#   풀어 주는 갈래는 늘리지 않는다(영상작업_진단_20261110.md의 교훈 — 실물이 잘못 걸릴 때만, 시험 · 변이 시험과 함께).
빛이름표경로 = _도구폴더.parent / "docs" / "마케팅" / "제작양식" / "영상양식" / "빛이름.json"
_빛표캐시 = None
# 키 빛이 오는 쪽을 적은 말 — 옆(왼쪽 · 오른쪽)과 뒤 · 위 · 아래
_빛쪽 = re.compile(r"\b(?:her|his|their|its|camera|frame|screen|stage|viewer(?:['’]s)?)[- ]+(?:left|right)\b|\b(?:left|right)(?:[- ]hand)?[- ]+(?:side|edge|half|of|window|wall|corner|third)\b"
                  r"|\b(?:from|to|on|at)\s+(?:the\s+|her\s+|his\s+|their\s+)?(?:far\s+|near\s+)?(?:left|right)\b|\b(?:front|back|rear|upper|lower|top|bottom)[- ](?:left|right)\b"
                  r"|\bfrom (?:the|one) side\b|\bto one side\b|\bside[- ]?lit\b|\b\d{2,3}\s*(?:degrees?|°)|왼쪽|오른쪽", re.I)
_빛뒤위 = re.compile(r"\bbehind\b|\bback[- ]?lit\b|\bbacklight(?:ing)?\b|\babove\b|\boverhead\b|\bbelow\b|\bbeneath\b|\bunderneath\b|뒤에서|위에서|아래에서|역광", re.I)
# 앞에서 고르게 비추는 말 — 표의 빛 문장은 통째로 빛 이야기라 「from the front」만으로 건다. 「from the front-left」는 비스듬한 옆빛이라 걸지 않는다(실물 3판 — 가쁨 p5-15 · 결채 p4-33)
_앞빛_표 = re.compile(r"\bfrom\s+(?:the\s+|directly\s+|straight\s+)?(?:in\s+)?front\b(?![- ](?:left|right))|\bfront(?:al)?[- ]?(?:light(?:ing|s)?|lit|fill|key)\b|\bfrontlit\b|\bevenly[- ]lit\b"
                     r"|\beven(?:ly)?\s+(?:light(?:ing|ed)?|illuminat(?:ed|ion))\b|\bflat,?\s+(?:even\s+)?light(?:ing)?\b|\bflatly[- ]lit\b", re.I)
# 지시문의 다른 줄(표의 빛 줄 밖) — 「from the front」는 카메라 자리로도 쓰이니 빛 낱말과 한 절에 있을 때만 건다
_앞빛_글 = re.compile(r"\bfront(?:al)?[- ]?(?:light(?:ing|s)?|lit|fill)\b|\bfrontlit\b|\bevenly[- ]lit\b|\beven(?:ly)?\s+(?:light(?:ing|ed)?|illuminat(?:ed|ion))\b|\bflat,?\s+(?:even\s+)?light(?:ing)?\b|\bflatly[- ]lit\b"
                     r"|\b(?:lights?|lighting|lit)\b[^.;:\n]{0,40}?\bfrom\s+(?:the\s+|directly\s+|straight\s+)?(?:in\s+)?front\b(?![- ](?:left|right))", re.I)
# 다시 얹을 화면 · 간판 자리를 고르게 칠한 초록 판(「a flat, evenly lit chroma-green panel」 — 점검표 27 · 39의 방법)은 얼굴 빛이 아니다(실물 12판 — 캐스팅북 p8 · 가쁨 p5-16)
_크로마뒤 = re.compile(r"[^.;:\n]{0,30}?\b(?:chroma|green[- ]?screen)", re.I)
_빛사람말 = re.compile(r"\b(?:she|he|her|hers|his|him)\b|\b(?:faces?|cheeks?|nose|chin|forehead)\b", re.I)


def 빛이름표():
    """빛 이름 표 → ({"이름": {소문자 이름: 줄}, "앞빛허용": {소문자 이름}, "좌우문턱": 0.2}, None). 못 읽으면 (None, 까닭)."""
    global _빛표캐시
    if _빛표캐시 is None:
        try:
            raw = json.loads(빛이름표경로.read_text(encoding="utf-8"))
            줄들 = {str(x["이름"]).strip().lower(): x for x in raw["이름"] if isinstance(x, dict) and not 빈칸(x.get("이름"))}
            if not 줄들: raise ValueError("이름이 하나도 없다")
            _빛표캐시 = ({"이름": 줄들, "앞빛허용": {str(n).strip().lower() for n in raw.get("앞빛허용") or []}, "좌우문턱": 숫자(raw.get("좌우문턱")) or 0.2}, None)
        except Exception as e:
            _빛표캐시 = (None, f"{빛이름표경로.name}: {e}")
    return _빛표캐시


def 빛이름들(장면):
    """장면 표 한 줄의 「빛이름」 → 이름 목록(글 하나로 적어도 받는다)."""
    v = 장면.get("빛이름") if isinstance(장면, dict) else None
    if isinstance(v, str): v = [v]
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def 빛이름검사(이름, 장면, 사람있음, 사람없는컷, 표):
    """T16 — 장면 한 줄의 빛 이름 · 빛 문장 → [(등급, 글)]. 빈 빛 문장은 T1이 건다."""
    import difflib
    out = []; 문장 = 장면.get("빛"); 이름들 = 빛이름들(장면); 줄들 = []
    if not 이름들:
        out.append(("걸림" if 사람있음 else "주의", f"장면 「{이름}」의 「빛이름」 칸이 비었다 — 빛 이름 표(영상양식/빛이름.json)에서 한둘을 골라 적는다(60)"))
    for n in 이름들:
        줄 = 표["이름"].get(n.lower())
        if 줄 is None:
            가까운 = difflib.get_close_matches(n.lower(), list(표["이름"]), n=2, cutoff=0.6)
            out.append(("걸림", f"장면 「{이름}」의 빛 이름 「{n}」이 빛 이름 표에 없다" + (f"(「{' · '.join(표['이름'][k]['이름'] for k in 가까운)}」?)" if 가까운 else "") + " — 영상양식/빛이름.json의 이름으로 적는다(60)"))
        elif 줄.get("대신"):
            out.append(("걸림", f"장면 「{이름}」의 빛 이름 「{줄['이름']}」은 지시문에 쓰지 않는다 — {' · '.join(줄['대신'])}로 적는다(60)"))
        else: 줄들.append(줄)
    if len(이름들) > 3: out.append(("주의", f"장면 「{이름}」의 빛 이름이 {len(이름들)}개다 — 한둘만 고른다(60)"))
    if 빈칸(문장) or not 줄들: return out
    문장 = str(문장)
    if 사람있음:
        허용 = any(줄["이름"].lower() in 표["앞빛허용"] for 줄 in 줄들)
        앞 = _앞빛_표.search(문장)
        if 앞 and not 허용:
            out.append(("걸림", f"장면 「{이름}」의 빛 문장에 앞에서 고르게 비추는 말 「{앞.group(0)}」 — 얼굴이 평평해진다(60). 키 빛을 옆 · 뒤에 두고, 일부러 고른 앞빛이면 빛이름에 High key · Butterfly · Flat light 가운데 하나를 적는다"))
        방향 = [줄["이름"] for 줄 in 줄들 if 줄.get("방향") is True]
        if 방향 and not 허용 and not (_빛쪽.search(문장) or _빛뒤위.search(문장)):
            out.append(("걸림", f"장면 「{이름}」의 빛 이름 「{' · '.join(방향)}」은 키 빛의 쪽이 있어야 한다 — 빛 문장에 어느 쪽에서 오는지(from the left of the frame · behind · above …) 적는다(60)"))
        if any(줄["이름"] == "Flat light" for 줄 in 줄들):
            out.append(("주의", f"장면 「{이름}」의 빛 이름이 Flat light다 — 일부러 고른 컷(정보 · 제품 기록 · 패러디)인지 본다(60)"))
    if 사람없는컷:
        m = _빛사람말.search(문장)
        if m: out.append(("걸림", f"장면 「{이름}」의 빛 문장에 사람 낱말 「{m.group(0)}」 — 사람 없는 컷({' · '.join(str(c) for c in 사람없는컷)})도 이 줄을 그대로 쓴다(몸이 들어온다). 쪽을 화면 기준(from the left of the frame)으로 쓰거나 장면을 나눈다(60)"))
    return out


def 빛판정(이름들, 문장, 값, 표):
    """잰 얼굴 빛 값과 장면의 빛 이름 · 문장 → (등급, 글). 옆빛 이름이고 문장에 옆쪽(왼쪽 · 오른쪽)이 적혔는데 좌우빛이 문턱 아래면 「확인」 — 평평한 앞빛으로 나왔는지 사람이 본다.
    위아래 · 색 · 역광은 값만 적는다(문턱은 받은 판 세 편으로 값을 모은 뒤 정한다 — 참고 카드 2026-11-07_조명34_빛이름)."""
    줄들 = [표["이름"][n.lower()] for n in 이름들 if n.lower() in 표["이름"]]
    허용 = any(줄["이름"].lower() in 표["앞빛허용"] for 줄 in 줄들)
    옆 = [줄["이름"] for 줄 in 줄들 if "좌우" in (줄.get("잣대") or [])]
    요약 = f"좌우 {값['좌우']:.3f} · 위아래 {값['위아래']:+.3f} · 색 {값['색']:.1f}" + (f" · 역광 {값['역광']:.2f}" if 값.get("역광") is not None else "")
    if 옆 and not 허용 and _빛쪽.search(str(문장 or "")):
        if 값["좌우"] < 표["좌우문턱"]:
            return "확인", f"얼굴 좌우빛 {값['좌우']:.3f} — 옆빛 이름({' · '.join(옆)})인데 문턱 {표['좌우문턱']:g} 아래다, 평평한 앞빛으로 나왔는지 본다(60 — 로맨스 옛 판 0.131 · 원본 0.289). {요약}"
        return "통과", f"옆빛 이름({' · '.join(옆)}) · {요약}"
    return "알림", f"빛 이름({' · '.join(이름들) or '없음'}) — 값만 적는다: {요약}"


# ───────── 같은 시작 그림(50) · 되풀이 탈것 · 소품 한 줄(51) — 2026-11-12 서울로 애니 보완 판 ─────────
# 왜 있나: 전 컷을 다시 구운 판에서 1970 버스가 컷마다 파랑 · 빨강으로 바뀌고(그림 지시문마다 버스 색을 따로 적었다), 같은 시작 그림에서 영상을 두 번 뽑은 컷이 두 군데 있었다
#   (잘 안 나온 컷을 이웃 컷의 다른 판으로 메웠다). 컷표 검사는 통과했다 — 이 둘을 보는 칸이 없었다(유호님 「버스 색이 달라 … 똑같은 장면이 반복되는부분이 몇장면 있어」).
#   ① T17: 컷마다 「시작그림」을 적는다. 서로 다른 두 컷이 같은 시작 그림(이름이 달라도 같은 파일) · 같은 받은 영상(「판」)을 쓰면 걸린다 — 한 판을 일부러 이어 쓰는 컷은 같은판: "<까닭>".
#      같은 컷 이름의 토막(A11 · A11#2)은 한 컷이라 보지 않는다. --그림 <폴더>를 주면 칸이 빈 컷은 <폴더>/<컷>.png로 견주고, --지시문 <꾸러미>를 주면 판 폴더의 시작 그림 파일(1_시작.*)도
#      견준다(같은 컷의 대안 판끼리는 지나간다).
#   ② T18: 되풀이해 나오는 탈것(두 컷부터) · 소품(세 컷부터)은 맨 위 「소품」 표에 한 줄(낱말 · 색 · 생김새 · 기준그림) — 없으면 걸린다. --그림지시문을 주면 그 소품이 나오는 컷의 지시문에
#      생김새 문장이 글자 그대로 들었는지(인물 옷과 같은 대조 · 걸림), 그 이름씨에 표에 없는 색이 붙었는지(확인 — 표는 cream and cobalt-blue인데 「vermilion bus」), 표에 줄이 없는 탈것 낱말의
#      색이 컷마다 다른지(확인) 본다. 색은 그 이름씨에 붙은 것만 센다(앞의 꾸밈말 · 바로 뒤 괄호 · 「painted …」 · 「with a … band」) — 같은 문장의 하늘 · 벽 색은 세지 않는다.
#   풀어 주는 갈래는 늘리지 않는다 — 실물 지시문이 잘못 걸릴 때만 시험(걸려야 할 옛 판 · 지나가야 할 새 판)과 함께 고친다.
_색목록 = ("red crimson scarlet vermilion vermillion maroon burgundy orange amber yellow gold golden mustard saffron lemon green olive lime emerald teal turquoise cyan aqua mint "
          "blue cobalt navy azure indigo purple violet lilac lavender magenta pink rose coral salmon peach brown tan beige khaki cream ivory white black grey gray silver charcoal bronze copper rust").split()
_색같음 = {"vermillion": "vermilion", "gray": "grey", "golden": "gold"}
_색한 = r"(?<![A-Za-z])(?:" + "|".join(sorted(_색목록, key=len, reverse=True)) + r")(?![A-Za-z])"
_색낱말 = re.compile(_색한, re.I)
_색꾸밈 = r"(?:(?:bright|dark|pale|light|deep|soft|faded|dull|glossy|matte|warm|cool|two-tone|solid|off)[\s-]+)*"
_색줄 = rf"{_색꾸밈}{_색한}(?:(?:\s*(?:,|/|&|-|and)\s*|\s+){_색꾸밈}{_색한})*"
# 이름씨 바로 뒤에 붙은 색 — 괄호(「bus (cream and cobalt blue, rounded roof)」) · 이은 말(「bus, cream and blue,」 · 「bus — vermilion red with one cream band」 · 「bus is red」 · 「bus painted cream」 ·
#   「bus in cream and blue livery」) · 그 뒤의 「with …」 줄에서 몸의 부분 앞에 놓인 색(「bus with a cream roof and cream window band and a cobalt-blue lower body」).
# 색 줄 뒤가 끊기는 자리일 때만 받는다 — 「the bus, red brick warehouses behind it」 · 「the bus in red light」 · 「the bus with a red-coated conductor」의 색은 버스의 색이 아니다
_뒤괄호 = re.compile(r"\s*\(([^)\n]{0,160})\)")
_뒤색 = re.compile(rf"(?:\s*,\s*|\s+[—–-]\s+|\s+(?:is|are|was|were)\s+(?:(?:painted|colou?red|sprayed)\s+)?(?:in\s+)?|\s+(?:painted|colou?red|sprayed)\s+(?:in\s+)?|\s+in\s+)({_색줄})(?=\s*(?:[,.;:)\n—–]|$|(?:with|and|livery|paint(?:work)?|colou?rs?)\b))", re.I)
_뒤와 = re.compile(r"\s*,?\s*with\s+([^,.;:()\n—–]{0,160})", re.I)
_몸색 = re.compile(rf"({_색줄})\s+(?:[\w-]+\s+){{0,2}}?(?:bands?|stripes?|body|bodywork|roof|livery|paint(?:work)?|panels?|trim|sides?|front|half|top|bottom|skirt|doors?|hood|fenders?|bumpers?)\b", re.I)
_색만 = re.compile(rf"\s*(?:(?:and|or)\s+)?{_색줄}\s*$", re.I)
_구멈춤 = set(("a an the one this that these those each every another its his her their our your my two three four five six several some many any both all no "
               "of on in at by with from to into onto under over behind beside below above near past through across toward towards along around between as like than while when where which who").split())
_없다앞 = re.compile(r"(?:\bno|\bwithout(?:\s+(?:any|a|an|the))?|\bnot\s+(?:a|an|any)|\bnever\s+(?:a|an|any))\s+(?:[\w'’-]+\s+){0,5}$", re.I)   # 「there is no red or vermilion bus anywhere」
_소품없음 = (None, "화면밖", "없음")
_탈것이름 = re.compile(r"버스|택시|기차|열차|전철|지하철|전차|트램|자동차|승용차|트럭|자전거|오토바이|스쿠터|킥보드|보트|비행기|마차|수레")
# 표에 줄이 없어도 그림 지시문에서 찾아보는 탈것 낱말 — 좁게(plane · ship · van · cab · cart처럼 다른 뜻이 흔한 낱말은 넣지 않는다)
_탈것낱말 = ("bus", "minibus", "tram", "streetcar", "trolleybus", "taxi", "car", "truck", "lorry", "jeep", "bicycle", "bike", "motorcycle", "motorbike", "scooter", "train", "boat", "ferry", "rickshaw")


def 낱말정규식(낱말들):
    """소품 줄의 「낱말」(지시문에서 그것을 부르는 영어 이름씨) → 정규식. 복수형(-s · -es)까지 읽고, 「bus stop」 · 「train station」 같은 시설 이름과 「minibus」 같은 다른 낱말은 뺀다."""
    alts = "|".join(re.escape(w) for w in sorted(낱말들, key=len, reverse=True))
    return re.compile(rf"(?<![A-Za-z-])(?:{alts})(?:e?s)?(?![A-Za-z])(?![ -](?:stops?|stations?|shelters?|lanes?|routes?|terminals?|depots?|tickets?|signs?|stands?|ranks?|parks?|racks?|tracks?|platforms?)\b)", re.I)


def _앞구(글, s):
    """이름씨 자리 s 앞의 꾸밈말 — 구두점을 넘지 않고 한정사 · 전치사에서 멈춘다(많아야 일곱 낱말): 「a vermilion and cream city bus」 → 「vermilion and cream city」.
    쉼표로 늘어놓은 색(「solid blue, solid red and solid green flat-fronted buses」)은 앞 토막이 색뿐일 때만 거슬러 올라가 받는다."""
    토막 = re.split(r"[.;:()\n—–!?\"“”「」]", 글[max(0, s - 120):s])[-1].split(",")
    out, 멈춤 = [], False
    for t in reversed(토막[-1].split()[-7:]):
        if t.lower().strip("'’") in _구멈춤: 멈춤 = True; break
        out.append(t)
    구 = " ".join(reversed(out))
    if not 멈춤:
        for 앞토막 in reversed(토막[:-1]):
            if not _색만.match(앞토막): break
            구 = f"{앞토막.strip()}, {구}"
    return 구


def 붙은색들(글, 정규식):
    """글에서 그 이름씨에 붙은 색 낱말 → (색 집합, [색이 붙은 구절], 그 이름씨가 나온 수). 「no bus」처럼 없다고 한 자리는 세지 않는다."""
    색, 구절, n = set(), [], 0
    for m in 정규식.finditer(글):
        if _없다앞.search(글[max(0, m.start() - 40):m.start()]): continue
        n += 1
        앞 = _앞구(글, m.start()); 뒤 = 글[m.end():m.end() + 240]; 조각 = [앞]; 뒤끝 = 0
        g = _뒤괄호.match(뒤) or _뒤색.match(뒤)
        if g: 조각.append(g.group(1)); 뒤끝 = g.end()
        w = _뒤와.match(뒤[뒤끝:])
        if w:
            몸 = [x.group(1) for x in _몸색.finditer(w.group(1))]
            if 몸: 조각 += 몸; 뒤끝 += w.end()
        찾음 = [_색같음.get(c.lower(), c.lower()) for 조 in 조각 for c in _색낱말.findall(조)]
        if 찾음:
            색.update(찾음); 구절.append(한칸(f"{앞} {m.group(0)}{뒤[:뒤끝]}")[:90])
    return 색, 구절, n


def 소품표줄(seq):
    """맨 위 「소품」 표 → {이름: 줄}. 「소품: []」(이어 볼 소품이 없다고 밝힌 편)와 표가 없는 편은 {}."""
    v = seq.get("소품") if isinstance(seq, dict) else None
    return {k: x for k, x in v.items() if isinstance(k, str)} if isinstance(v, dict) else {}


def 소품낱말(줄):
    """소품 줄의 「낱말」 → 목록(글 하나에 쉼표 · 가운뎃점으로 적어도 받는다)"""
    v = 줄.get("낱말") if isinstance(줄, dict) else None
    if isinstance(v, str): v = re.split(r"[,·/]+", v)
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def 색낱말들(글):
    return {_색같음.get(c.lower(), c.lower()) for c in _색낱말.findall(str(글 or ""))}


def 소품나오는컷(seq):
    """컷마다의 「소품」 칸 → {소품 이름: [그 소품이 화면에 나오는 컷 이름(차례대로 · 한 번씩)]}. 「화면밖」 · 「없음」은 나오지 않는 것이다."""
    out = {}
    for d in seq.get("detail") or []:
        for k, v in (d.get("소품").items() if isinstance(d.get("소품"), dict) else []):
            out.setdefault(k, [])
            if v not in _소품없음 and d.get("cut") not in out[k]: out[k].append(d.get("cut"))
    return out


def 소품줄검사(seq):
    """T18 — 맨 위 「소품」 표: 되풀이해 나오는 탈것 · 소품은 인물처럼 한 줄(51) → [(등급, 어디, 글)]."""
    out = []; 표 = 소품표줄(seq); 나옴 = 소품나오는컷(seq)
    for 이름, 줄 in 표.items():
        if not isinstance(줄, dict):
            out.append(("걸림", f"소품 {이름}", f"소품 「{이름}」 줄이 표 꼴({{종류, 낱말, 색, 생김새, 기준그림}})이 아니다(51)")); continue
        빠짐 = ([] if 소품낱말(줄) else ["낱말"]) + [k for k in ("색", "생김새", "기준그림") if 빈칸(줄.get(k))]
        if 빠짐: out.append(("걸림", f"소품 {이름}", f"소품 「{이름}」의 {' · '.join(빠짐)} 칸이 비었다 — 되풀이해 나오는 탈것 · 소품은 인물처럼 한 줄(지시문에서 부르는 영어 낱말 · 색 · 생김새 문장 · 기준 그림)로 적고 모든 컷이 그 줄을 쓴다(51)"))
        if not 빈칸(줄.get("색")) and not 빈칸(줄.get("생김새")):
            표색 = 색낱말들(줄.get("색")); 문장색 = 색낱말들(줄.get("생김새"))
            if not (표색 | 문장색): out.append(("주의", f"소품 {이름}", f"소품 「{이름}」 줄에 아는 색 이름이 없다 — 색을 영어 색 이름(cream · cobalt-blue …)으로 적어야 지시문의 색과 견준다(51)"))
            elif 표색 - 문장색: out.append(("주의", f"소품 {이름}", f"소품 「{이름}」의 색 「{' · '.join(sorted(표색 - 문장색))}」 — 생김새 문장에 없는 색이다. 지시문에 글자 그대로 들어가는 것은 생김새 문장이다(51)"))
        if 이름 not in 나옴: out.append(("주의", f"소품 {이름}", f"소품 「{이름}」 — 어느 컷의 「소품」 칸에도 없다. 컷마다 상태를 적는다(안 나오는 컷은 화면밖)"))
    for 이름, 컷들 in 나옴.items():
        탈것 = bool(_탈것이름.search(이름))
        if 이름 in 표 or len(컷들) < (2 if 탈것 else 3): continue
        out.append(("걸림", f"소품 {이름}", f"{'탈것' if 탈것 else '소품'} 「{이름}」 — {len(컷들)}컷({' · '.join(str(c) for c in 컷들[:6])}{' …' if len(컷들) > 6 else ''})에 나오는데 맨 위 「소품」 표에 줄이 없다. "
                    f"낱말 · 색 · 생김새 · 기준그림을 한 줄로 적고 모든 컷이 그 줄을 쓴다(컷마다 색을 따로 적으면 같은 {'탈것' if 탈것 else '소품'}이 컷마다 달라진다 · 51)"))
    return out


# ───────── T22 색감(51) ─────────
# 왜: 11-18 유호님 「이미지콘티 만들때 색보정같은걸 ( 영상 색감 ) 을 고를수있게 세팅하고싶은데」 · 「색감도 니 제안대로 해보자」.
#   10-12 한강2126 · 10-24 매진 임박은 「색감이 자꾸 바뀐다」를 들은 뒤에야 알았고, 후보정으로 맞춘 판은 「너무 이질적」이었다(10-24 결정 — 색은 처음 지시문에 쓴다).
#   한 편에 색감 하나(영상양식/색감이름.json)를 기획에서 골라 컷표 맨 위 「색감」에 적고, 이미지 지시문 GRADE 줄에 「뼈대」, 영상 지시문 LOOK 줄에 「영상뼈대」를
#   글자 그대로 쓴다. 칸이 비면 편 날짜 2026-11-19부터 걸림(앞선 편 · 날짜를 못 읽는 편은 주의 — 진행 중인 편을 막지 않으려고). 고른 색감의 「어긋빛」을 장면이 쓰면 주의.
색감이름표경로 = 빛이름표경로.parent / "색감이름.json"
_색감표캐시 = None
색감부터 = "20261119"
# 11-19 덧: 「세트」 · 인물 「옷」 — 색감 견본에서 흰 · 회색 벽과 검은 옷 방에 색감 줄만 바꾼 판은 유호님 「퀄리티가 떨어져보이네」였고 옷 · 벽을 원색 둘로 정한 팝만
#   「좋아보이는데」였다(만족 사례 S58). 그래서 색감을 고른 편은 맨 위 「세트」(옷 · 벽 · 소품 색 두세 개를 묶는 영어 한 문장)를 적고 이미지 지시문 PALETTE 줄에
#   그대로 쓴다. 또 Seedream 5.5(11-19 영상 그림 엔진 고정)는 옷을 적지 않으면 참고 사진의 옷을 그대로 입혔다(시드림시험_20261119) — 사람이 나오는 인물은 「옷」을 적는다.
#   둘 다 편 날짜 2026-11-20부터 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의.
세트부터 = "20261120"


def 색감이름표():
    """색감 이름 표 → ({이름: 줄}, None). 못 읽으면 (None, 까닭)."""
    global _색감표캐시
    if _색감표캐시 is None:
        try:
            raw = json.loads(색감이름표경로.read_text(encoding="utf-8"))
            줄들 = {str(x["이름"]).strip(): x for x in raw["이름"] if isinstance(x, dict) and not 빈칸(x.get("이름"))}
            if not 줄들: raise ValueError("이름이 하나도 없다")
            for x in 줄들.values():
                빈 = [k for k in ("뼈대", "영상뼈대") if 빈칸(x.get(k))]
                if 빈: raise ValueError(f"「{x['이름']}」의 {' · '.join(빈)}가 비었다")
            _색감표캐시 = (줄들, None)
        except Exception as e:
            _색감표캐시 = (None, f"{색감이름표경로.name}: {e}")
    return _색감표캐시


def 고른색감(seq):
    """컷표 「색감」이 표에 있는 이름이면 그 줄, 아니면 None(빈 칸 · 틀린 이름은 색감검사가 건다)."""
    v = seq.get("색감") if isinstance(seq, dict) else None
    if not isinstance(v, str) or 빈칸(v): return None
    표, _ = 색감이름표()
    return (표 or {}).get(v.strip())


def 색감검사(seq, 폴더=None):
    """T22 — 컷표 맨 위 「색감」(한 편에 색감 하나 · 51) → [(등급, 어디, 글)]."""
    import difflib
    v = seq.get("색감"); 표, 까닭 = 색감이름표()
    if 표 is None: return [("걸림", "표", f"색감 이름 표를 못 읽었다 — {까닭}(51)")]
    이름들 = " · ".join(표)
    if 빈칸(v):
        날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 색감부터) else "주의"
        return [(등급, "표", f"「색감」 칸이 비었다 — 색감 이름 표(영상양식/색감이름.json)의 {이름들} 가운데 하나를 기획에서 고른다. "
                 f"이미지 지시문 GRADE 줄과 영상 지시문 LOOK 줄에 그 색감 문장이 그대로 들어간다(51)")]
    if not isinstance(v, str):
        return [("걸림", "표", f"「색감」에는 이름 하나만 적는다 — 한 편에 색감 하나(지금 {json.dumps(v, ensure_ascii=False)[:40]})(51)")]
    줄 = 표.get(v.strip())
    if 줄 is None:
        가까운 = difflib.get_close_matches(v.strip(), list(표), n=1, cutoff=0.4)
        return [("걸림", "표", f"색감 「{v.strip()}」이 색감 이름 표에 없다" + (f"(「{가까운[0]}」?)" if 가까운 else "") + f" — {이름들} 가운데 하나로 적는다(51)")]
    out = []; 어긋 = {str(n).lower(): str(n) for n in 줄.get("어긋빛") or []}
    장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    쓰는장면 = list(dict.fromkeys(d.get("장면") for d in seq.get("detail") or [] if isinstance(d, dict) and isinstance(d.get("장면"), str)))
    for 이름 in 쓰는장면:
        s = 장면표.get(이름)
        if not isinstance(s, dict): continue
        걸친 = [어긋[n.lower()] for n in 빛이름들(s) if n.lower() in 어긋]
        if 걸친:
            out.append(("주의", f"장면 {이름}", f"장면 「{이름}」의 빛 이름({' · '.join(걸친)})이 색감 「{줄['이름']}」에 어긋난다 — 어울리는 빛: "
                        f"{' · '.join(줄.get('어울빛') or [])}. 일부러 고른 빛이면 넘긴다(51)"))
    날짜 = 편날짜(seq, 폴더); 새편 = "걸림" if (날짜 and 날짜 >= 세트부터) else "주의"
    if 빈칸(seq.get("세트")):
        예 = f" — 이 색감의 세트: {줄['세트']}" if not 빈칸(줄.get("세트")) else ""
        out.append((새편, "표", f"「세트」 칸이 비었다 — 색감 「{줄['이름']}」에 맞춘 옷 · 벽 · 소품 색 두세 개를 영어 한 문장으로 적고 이미지 지시문 PALETTE 줄에 그대로 쓴다{예}. "
                    f"흰 · 회색 무지 벽에 검은 옷이면 색감 줄을 바꿔도 싸 보인다(60)"))
    elif not isinstance(seq.get("세트"), str):
        out.append(("걸림", "표", "「세트」는 영어 한 문장으로 적는다 — 이미지 지시문 PALETTE 줄에 글자 그대로 들어간다(60)"))
    인물표 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}
    # 영상에 나오는 사람뿐 아니라 시작 · 끝 그림에만 나오는 사람도 옷을 입고 나온다(「그림인물」 · 「끝그림인물」 — 11-21 GPT 검수)
    나오는 = list(dict.fromkeys(n for d in seq.get("detail") or [] if isinstance(d, dict) for 칸 in ("인물", "그림인물", "끝그림인물")
                             for n in (d.get(칸) if isinstance(d.get(칸), list) else []) if isinstance(n, str)))
    for n in 나오는:
        p = 인물표.get(n)
        if isinstance(p, dict) and not _글있음(p.get("옷")):
            out.append((새편, f"인물 {n}", f"인물 「{n}」의 「옷」 칸이 비었다 — 옷을 적지 않으면 Seedream이 참고 사진의 옷을 그대로 입힌다(시드림시험_20261119). "
                        f"세트 색에 맞춘 옷을 영어 한 문장으로 적는다(12 · 60)"))
    return out


def 색감대조(seq, 글, 종류="영상"):
    """고른 색감의 「영상뼈대」(영상 지시문) · 「뼈대」(이미지 지시문)가 글자 그대로(공백 · 줄바꿈만 한 칸으로) 들었나 → [(등급, 글)].
    색감을 안 고른 편 · 표에 없는 이름은 보지 않는다(칸은 T22가 건다)."""
    줄 = 고른색감(seq)
    if 줄 is None: return []
    k = "영상뼈대" if 종류 == "영상" else "뼈대"
    if 한칸(줄[k]) in 한칸(글): return []
    자리 = "LOOK 줄의 빛 문장 뒤" if 종류 == "영상" else "LIGHT 줄 바로 뒤 GRADE 줄"
    return [("걸림", f"색감 「{줄['이름']}」의 {k} 문장이 글자 그대로 들어 있지 않다 — {자리}에 색감 이름 표의 문장을 그대로 쓴다(51): 「{한칸(줄[k])[:60]}…」")]


# ───────── T23 최상급 기준 광고(3) ─────────
# 왜: 11-18 유호님 「최상급과 겨룰만한지 검수도 추가하자」 — 점검표 3번(「명품 광고 사이에 끼운 눈가림 시험으로 잰다」)에 적혀만 있고 도구 · 비교 광고가 없었다.
#   기획에서 같은 분야의 실제 최상급 광고 둘 이상을 컷표 맨 위 「최상급」에 적어 두면 그 광고가 만드는 내내 겨눌 기준이 되고,
#   이미지 콘티 대표 장 · 최종본을 그 광고 사이에 섞어 tools/최상급대조.py로 눈가림 순위를 받는다. SNS 편도 같은 컷표를 쓰니 주의로만 알린다 —
#   광고 · 공모전 · 포트폴리오는 /마감작업이 대조 기록을 본다.
최상급최소 = 2


def 최상급검사(seq):
    """T23 — 컷표 「최상급」: [{"제목", "브랜드", "해", "주소"(또는 "파일"), "까닭"}] 둘 이상(3) → [(등급, 어디, 글)]."""
    v = seq.get("최상급")
    줄들 = v if isinstance(v, list) else []
    좋은 = [x for x in 줄들 if isinstance(x, dict) and not 빈칸(x.get("제목")) and (not 빈칸(x.get("주소")) or not 빈칸(x.get("파일")))]
    out = []
    if len(좋은) < 최상급최소:
        out.append(("주의", "표", f"「최상급」에 같은 분야 실제 최상급 광고가 {len(좋은)}편이다 — 둘 이상(제목 · 브랜드 · 해 · 주소 · 까닭)을 기획에서 고른다. "
                    f"이미지 콘티 대표 장과 최종본을 그 광고 사이에 섞어 tools/최상급대조.py로 눈가림 순위를 받는다(3)"))
    for i, x in enumerate(줄들):
        if isinstance(x, dict) and x in 좋은 and 빈칸(x.get("까닭")):
            out.append(("주의", "표", f"「최상급」 {i + 1}번째 「{한칸(x.get('제목'))[:30]}」에 고른 까닭이 없다 — 무엇이 최상급인지(상 · 브랜드 · 만듦새) 한 줄(3)"))
    return out


# ───────── T24 감정흐름 — 희노애락의 굴곡(14) ─────────
# 왜: 11-18 유호님 「스토리에 희노애락이 있고 기승전결이 있나 이것도 잘 파악해주고 있지 ?」 → 「넣어줘」. 사건마다 감정 설계(T15)는 칸이 비면 걸렸지만,
#   편 전체에서 감정이 바뀌는지는 아무도 보지 않아 모든 사건이 같은 감정이어도 지나갔다. 11-08 결정 「넷이 같은 세기면 그리기 전에 다시 짠다」도
#   글로만 있었다. 컷표 맨 위 「감정흐름」에 기 · 승 · 전 · 결마다 감정(낱말) · 갈래 · 세기(1~5)를 적고 굴곡을 본다.
#   갈래가 넷 다 같으면 걸림(한 감정으로 가는 까닭이 있으면 「한결」: 까닭 → 주의), 세기가 넷 다 같으면 걸림, 전이 기보다 세지 않으면 주의,
#   처음과 끝의 감정 · 갈래가 같으면 주의. 칸이 비면 편 날짜 2026-11-19부터 걸림(앞선 편 · 날짜를 못 읽는 편은 주의).
감정갈래 = {"희": "기쁨 · 설렘 · 안도 · 따뜻함 · 뿌듯함", "노": "화 · 짜증 · 답답함 · 억울함", "애": "슬픔 · 외로움 · 그리움 · 미안함 · 아쉬움",
           "락": "즐거움 · 웃음 · 장난 · 신남 · 통쾌함", "긴장": "놀람 · 두려움 · 조마조마 · 궁금함 · 망설임"}
감정흐름부터 = "20261119"


def 감정흐름검사(seq, 폴더=None):
    """T24 — 컷표 「감정흐름」: {"기" | "승" | "전" | "결": {"감정", "갈래": 희|노|애|락|긴장, "세기": 1~5}, "한결"?: 까닭}(14) → [(등급, 어디, 글)]."""
    v = seq.get("감정흐름"); 갈래들 = " · ".join(감정갈래)
    if not isinstance(v, dict) or not any(k in v for k in "기승전결"):
        날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 감정흐름부터) else "주의"
        return [(등급, "표", f"「감정흐름」 칸이 비었다 — 기 · 승 · 전 · 결마다 감정(낱말) · 갈래({갈래들}) · 세기(1~5)를 적는다. "
                 f"갈래가 넷 다 같거나 세기가 넷 다 같으면 굴곡이 없는 편이다(14)")]
    out = []; 띠값 = {}
    for k in "기승전결":
        x = v.get(k)
        if not isinstance(x, dict):
            out.append(("걸림", "표", f"「감정흐름」에 「{k}」가 없다 — 기 · 승 · 전 · 결 넷 다 감정 · 갈래 · 세기를 적는다(14)")); continue
        빠짐 = [n for n in ("감정", "갈래", "세기") if 빈칸(x.get(n))]
        if 빠짐: out.append(("걸림", "표", f"「감정흐름.{k}」의 {' · '.join(빠짐)} 칸이 비었다(14)")); continue
        갈래 = str(x["갈래"]).strip(); 세기 = 숫자(x["세기"])
        if 갈래 not in 감정갈래: out.append(("걸림", "표", f"「감정흐름.{k}」의 갈래 「{갈래}」는 {갈래들} 가운데 하나가 아니다(14)")); continue
        if 세기 is None or not (1 <= 세기 <= 5): out.append(("걸림", "표", f"「감정흐름.{k}」의 세기 「{x['세기']}」는 1~5의 수가 아니다(14)")); continue
        띠값[k] = (한칸(x["감정"]), 갈래, 세기)
    if len(띠값) < 4: return out
    if len({g for _, g, _ in 띠값.values()}) == 1:
        g = 띠값["기"][1]
        if 빈칸(v.get("한결")):
            out.append(("걸림", "표", f"기 · 승 · 전 · 결의 감정 갈래가 모두 「{g}」이다 — 희노애락의 굴곡이 없다. 한 번은 다른 갈래로 꺾는다"
                        f"(웃김이면 전 앞에 긴장 · 여운이면 기의 애에서 결의 희로). 한 감정으로 가야 하는 까닭이 있으면 「한결」에 적는다(14)"))
        else: out.append(("주의", "표", f"감정 갈래가 모두 「{g}」이다 — 「한결」 까닭: {한칸(v['한결'])[:60]}(14)"))
    if len({s for _, _, s in 띠값.values()}) == 1:
        out.append(("걸림", "표", f"기 · 승 · 전 · 결의 세기가 모두 {띠값['기'][2]:g}이다 — 넷이 같은 세기면 그리기 전에 다시 짠다(11-08 결정 · 14)"))
    elif 띠값["전"][2] <= 띠값["기"][2]:
        out.append(("주의", "표", f"전의 세기({띠값['전'][2]:g})가 기({띠값['기'][2]:g})보다 세지 않다 — 전은 터지는 자리다(14)"))
    if 띠값["기"][0] == 띠값["결"][0]:
        out.append(("주의", "표", f"처음과 끝의 감정이 같다(「{띠값['기'][0]}」) — 이 편이 보는 사람의 마음을 무엇에서 무엇으로 바꾸나(14)"))
    # 굴곡부터 걸린 편은 그것부터 고친다 — 컨셉 모양은 굴곡이 선 뒤에 본다
    if not any(등급 == "걸림" for 등급, _, _ in out): out += 팩모양검사(seq, 띠값)
    return out


# 컨셉 팩의 기승전결 모양 — 11-24 유호님 「컨셉마다 전부 기승전결 적용해서 만드는거 적용 되어있어?」 → 「넣어줘」.
#   위 굴곡 검사는 아홉 컨셉에 같은 잣대다. 코믹은 끝의 반전이 가장 큰 웃음이고, 감동은 전에서 결로 갈래가 꺾이며 끝의 감정이 세다.
#   컷표 「컨셉」의 팩(docs/마케팅/제작양식/영상양식/컨셉팩/<컨셉>.json)에 「기승전결.검사」가 있으면 그 조건을 주의로 알린다(멈추지 않는다).
#   조건: 가장센(그 띠의 세기가 넷 가운데 가장 크거나 같다) · 갈래({띠: [허용 갈래]}) · 꺾임([띠, 띠] 두 띠의 갈래가 다르다) · 세기최소({띠: 수}).
#   팩 폴더는 시험을 위해 SYNK_CONCEPT_PACK_DIR로 바꿀 수 있다.
def 컨셉팩폴더():
    import os
    return Path(os.environ.get("SYNK_CONCEPT_PACK_DIR") or (_도구폴더.parent / "docs" / "마케팅" / "제작양식" / "영상양식" / "컨셉팩"))


# 컨셉 팩의 앵글 견줄 값(T29) — 11-24 유호님 「컨셉별로 카메라 엥글 사용법이 다 재각각일텐데 … 각 카메라감독이 잘 배치되어있는지」 → 「재서 넣어 줘」.
#   팩의 「앵글」은 그 컨셉 본보기 둘의 컷마다 가운데 장을 위 앵글 낱말로 매겨 낸 비율이다(견줄 값 — 감독 줄이 아니다).
#   본보기를 20컷 넘게 잰 팩이고 이 편의 앵글을 세 칸 다 적은 컷이 6개 넘으면, 묶음마다 본보기 비율이 30% 넘는데 이 편이 그 절반에 못 미칠 때 주의(멈추지 않는다).
#   「앵글.만족」(유호님이 만족하신 우리 편을 같은 낱말로 잰 비율 — 11-24 「재서 올려 줘」)이 20컷 넘게 쟀으면 본보기 대신 그 값과 견준다.
앵글묶음 = {"가까이": ("크기", ("극접", "클로즈", "가슴 위"), "가까운 컷(극접 · 클로즈 · 가슴 위)"),
          "눈높이밖": ("높이", ("로우", "하이", "위에서"), "눈높이 밖 컷(로우 · 하이 · 위에서)"),
          "정면밖": ("방향", ("비스듬히", "옆", "뒤", "어깨 너머", "시점", "물건 너머"), "정면 밖 컷(비스듬히 · 옆 · 뒤 · 어깨 너머 · 시점 · 물건 너머)")}


def 팩앵글검사(seq, 값들):
    """값들: 컷마다 _앵글값()의 (크기, 높이, 방향) | None. 팩을 못 읽으면 조용히 넘긴다(읽기 실패는 T24와 영상기준이 알린다)."""
    컨셉 = str(seq.get("컨셉") or "").strip()
    if not re.fullmatch(r"[^\W_]{1,20}", 컨셉): return []
    try: 팩 = json.loads((컨셉팩폴더() / f"{컨셉}.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError): return []
    판 = 팩.get("앵글") if isinstance(팩, dict) else None
    수 = lambda n: isinstance(n, (int, float)) and not isinstance(n, bool) and 0 <= n <= 100
    충분 = lambda x: isinstance(x, dict) and isinstance(x.get("잰컷"), int) and not isinstance(x.get("잰컷"), bool) and x["잰컷"] >= 20
    if not isinstance(판, dict): return []
    기준, 누구 = (판["만족"], "만족하신 편은") if 충분(판.get("만족")) else ((판, "본보기는") if 충분(판) else (None, None))
    if 기준 is None: return []
    값 = [v for v in 값들 if v is not None]
    if len(값) < 6: return []
    out = []
    for 키, (칸, 낱말들, 이름) in 앵글묶음.items():
        c = 기준.get(키)
        if not 수(c) or c < 30: continue
        n = sum(1 for v in 값 if v[("크기", "높이", "방향").index(칸)] in 낱말들); p = round(100 * n / len(값))
        if p * 2 < c:
            out.append(("주의", "표", f"컨셉 「{컨셉}」 {누구} {이름}이 {c:g}%인데 이 편은 {p}%({n}/{len(값)}컷)다 — 컷표의 앵글을 다시 본다(팩 앵글)"))
    return out


def 팩모양검사(seq, 띠값):
    """띠값은 기 · 승 · 전 · 결 넷이 다 있을 때만 온다(감정흐름검사). 팩 파일이 없으면 조용히 넘기고, 있는데 못 읽거나
    「검사」의 꼴이 틀리면 건너뛴 것을 주의 한 줄로 남긴다(통과와 구별되게 — 11-24 Fable 설계 검토 P2-2)."""
    컨셉 = str(seq.get("컨셉") or "").strip()
    if not re.fullmatch(r"[^\W_]{1,20}", 컨셉): return []
    파일 = 컨셉팩폴더() / f"{컨셉}.json"
    if not 파일.is_file(): return []   # 팩이 없는 컨셉 — 영상기준이 「팩이 아직 없다」를 알린다
    머리 = f"컨셉 「{컨셉}」 팩의 기승전결"
    try: 팩 = json.loads(파일.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError): return [("주의", "표", f"컨셉 「{컨셉}」 팩 파일을 읽지 못해 기승전결 모양을 보지 않았다 — 팩 JSON을 고친다(팩 기승전결)")]
    판 = 팩.get("기승전결") if isinstance(팩, dict) else None
    if not isinstance(판, dict) or 판.get("검사") is None: return []
    조건 = 판["검사"]
    if not isinstance(조건, dict): return [("주의", "표", f"{머리} 검사가 조건 표가 아니라 건너뛰었다 — 팩 JSON을 고친다(팩 기승전결)")]
    모양 = 판.get("모양") if isinstance(판.get("모양"), dict) else {}
    받침 = lambda 낱말: "가" <= str(낱말)[-1:] <= "힣" and (ord(str(낱말)[-1]) - 0xAC00) % 28 != 0
    뜻 = lambda k: f"「{k}」{'은' if 받침(k) else '는'} {모양[k]}" if 모양.get(k) else f"「{k}」"
    띠 = lambda k: isinstance(k, str) and k in ("기", "승", "전", "결")
    수 = lambda n: isinstance(n, (int, float)) and not isinstance(n, bool) and n == n and abs(n) != float("inf")
    한결 = not 빈칸((seq.get("감정흐름") or {}).get("한결"))
    out = []; 틀린 = [str(키) for 키 in 조건 if 키 not in ("가장센", "갈래", "꺾임", "세기최소")]
    if "가장센" in 조건:
        k = 조건["가장센"]
        if not 띠(k): 틀린.append("가장센")
        else:
            더센 = [x for x in "기승전결" if x != k and 띠값[x][2] > 띠값[k][2]]
            if 더센: out.append(("주의", "표", f"{머리}에서 {뜻(k)} — 지금 {' · '.join(f'{x}({띠값[x][2]:g})' for x in 더센)}{'이' if 받침(더센[-1]) else '가'} {k}({띠값[k][2]:g})보다 세다(팩 기승전결)"))
    if "갈래" in 조건:
        표 = 조건["갈래"]
        if not (isinstance(표, dict) and 표 and all(띠(k) and isinstance(v, list) and v and all(isinstance(g, str) for g in v) for k, v in 표.items())): 틀린.append("갈래")
        else:
            for k, 허용 in 표.items():
                if 띠값[k][1] not in 허용:
                    out.append(("주의", "표", f"{머리}에서 {뜻(k)} — {k}의 갈래가 {' · '.join(허용)} 가운데 하나가 아니라 「{띠값[k][1]}」이다(팩 기승전결)"))
    if "꺾임" in 조건:
        꺾임 = 조건["꺾임"]
        if not (isinstance(꺾임, list) and len(꺾임) == 2 and all(띠(x) for x in 꺾임) and 꺾임[0] != 꺾임[1]): 틀린.append("꺾임")
        elif not 한결 and 띠값[꺾임[0]][1] == 띠값[꺾임[1]][1]:   # 「한결」 까닭을 적은 편은 위 굴곡 주의가 이미 말했다(P2-1)
            a, b = 꺾임
            out.append(("주의", "표", f"{머리}에서 {a}에서 {b}로 갈래가 꺾인다({뜻(b)}) — 지금 둘 다 「{띠값[a][1]}」이다(팩 기승전결)"))
    if "세기최소" in 조건:
        표 = 조건["세기최소"]
        if not (isinstance(표, dict) and 표 and all(띠(k) and 수(n) for k, n in 표.items())): 틀린.append("세기최소")
        else:
            for k, 최소 in 표.items():
                if 띠값[k][2] < 최소:
                    out.append(("주의", "표", f"{머리}에서 {뜻(k)} — {k}의 세기가 {최소:g}보다 낮은 {띠값[k][2]:g}이다(팩 기승전결)"))
    if 틀린: out.append(("주의", "표", f"{머리} 검사에서 꼴이 틀린 조건({' · '.join(틀린)})은 건너뛰었다 — 팩 JSON을 고친다(팩 기승전결)"))
    return out


키부터 = "20261118"   # T20 — 이 날 이후 편(편 날짜)은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 다른 편의 판을 막지 않으려고)


def 인물키검사(seq, 폴더=None):
    """T20 — 사람과 탈것이 한 컷에 나오면 그 인물 줄에 「키」(그 탈것에 견준 키)가 있어야 한다(63) → [(등급, 어디, 글)].
    왜: 11-18 YOUTH UP 「잠깐」 — 인물 기준 그림부터 아빠와 차가 같은 키(장난감 크기 차)라, 「서서는 지붕 너머가 보이고 앉으면 안 보인다」는
    핵심 장면이 처음부터 서지 않았다. 유호님 「차 높이도 아이시선으로 강조해야하는부분도 크게 강조한것같지가않은데 ?」. 키를 표에 한 번 적고
    키 기준 그림을 하나 굽어 그 컷들의 참고로 넣어야 컷마다 사람과 차의 크기가 같아진다(원칙 3 한 편은 한 세계)."""
    out = []; 인물표 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}; 표 = 소품표줄(seq)
    def 탈것인가(이름):
        줄 = 표.get(이름)
        return (isinstance(줄, dict) and str(줄.get("종류") or "").strip() == "탈것") or bool(_탈것이름.search(str(이름)))
    빠진 = {}   # 인물 → [(컷, 탈것)]
    for d in seq.get("detail") or []:
        if not isinstance(d, dict): continue
        소품 = d.get("소품") if isinstance(d.get("소품"), dict) else {}
        차 = [n for n, v in 소품.items() if v not in _소품없음 and 탈것인가(n)]
        if not 차: continue
        사람 = []
        for 칸 in ("인물", "그림인물", "끝그림인물"):
            v = d.get(칸)
            if isinstance(v, list): 사람 += [x for x in v if isinstance(x, str) and x.strip() and x not in 사람]
        for 누구 in 사람:
            p = 인물표.get(누구)
            if isinstance(p, dict) and not 빈칸(p.get("키")): continue
            곳 = 빠진.setdefault(누구, [])
            if not any(c == d.get("cut") for c, _ in 곳): 곳.append((d.get("cut"), 차[0]))
    if not 빠진: return out
    날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 키부터) else "주의"
    for 누구, 곳 in 빠진.items():
        컷들 = " · ".join(f"{c}({t})" for c, t in 곳[:4]) + (" …" if len(곳) > 4 else "")
        out.append((등급, f"인물 {누구}", f"사람과 탈것이 한 컷에 나오는데({컷들}) 인물 「{누구}」 줄에 「키」 칸이 없다 — 그 탈것에 견준 키"
                    f"(해치백 지붕이 어깨에 온다 · 8살은 모자 꼭대기가 지붕보다 낮다)를 한 번 적고, 키 기준 그림을 하나 굽어 그 컷들의 참고 그림으로 넣는다. "
                    f"인물 기준 그림만 넣으면 모델은 사람 옆에 장난감 크기 차를 그린다(63)"))
    return out


타당성부터 = "20261120"   # T27 — 이 날 이후 편(편 날짜)은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 다른 편의 판을 막지 않으려고)


def 타당성검사(seq, 폴더=None, 읽은=None):
    """T27 — 두 사람 이상이 한 화면인 컷은 「타당성」 칸에 그 장소 · 주변 사람 수 · 관계에서 이 거리 · 자세 · 행동이 왜 말이 되는지 한 줄이 있어야 한다(65) → [(등급, 어디, 글)].
    왜: 11-19 공모전 편의 지하철 컷 — 두 사람이 바짝 붙어 선 것은 만원 지하철이어야 서는 설정인데, 다른 승객이 끼어드는 것을 막으려고 지시문에 「두 사람만」을 적어
    빈 좌석이 보이는 객차에서 남자가 여자 뒤에 바짝 붙은 그림이 됐다. 유호님 「자리가 이렇게 많은데 이렇게 이미지를 뽑은게 말이 안되잖아」 ·
    「앞으로 이미지 시안 뽑기전에 … 타당성에대한 검수」. 칸은 만든 사람이 까닭을 글로 세우는 자리이고, 판정은 콘티 검수(심사 지시문 4-4)의 다른 눈이 한다."""
    읽은 = 읽은 or 열기(seq, 폴더)
    빠진 = [d["cut"] for d in 읽은.줄들 if 읽은.한화면에여럿(d) and not _글있음(d.get("타당성"))]
    if not 빠진: return []
    등급 = "걸림" if (읽은.편날짜 and 읽은.편날짜 >= 타당성부터) else "주의"
    return [(등급, cut, "두 사람 이상이 한 화면인데 「타당성」 칸이 비었다 — 이 장소 · 주변 사람 수 · 관계에서 이 거리 · 자세 · 행동이 왜 말이 되는지 한 줄로 적는다"
             "(모르는 사이가 가까이 붙는 컷은 그럴 수밖에 없는 형편이 화면에 보여야 한다, 65)") for cut in 빠진]
