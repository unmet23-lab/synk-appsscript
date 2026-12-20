"""시늉, 둘레 무리, 앞뒤 컷의 상태 변화와 제품 사용을 검사한다."""

import re
import unicodedata

from .prompt_words import 문장들, 칸들, 연기글
from .sheet import 유한수, 빈칸, 숫자, 한칸, 편날짜, 열기, _글있음, 컷표읽기
from .camera import 감정자리컷


# ───────── T30 시늉 박자(29) — 11-20 경산 공모전 편 ─────────
# 왜: 인물의 물음 하나를 빈손 숟가락 시늉에만 맡겼다. 그 컷에는 대사도 숟가락도 없었고, 영상 모델은 그 손을 입 가리기로 그렸다.
#   유호님 「처음에 할머니가 왜 입 막고 호호 부는지 이해도 안가」. 시늉 · 흉내 · 손짓은 그 몸짓을 아는 사람만 읽고, 영상 모델은 비슷한 다른 손동작으로 바꿔 그리기 쉽다.
#   그래서 시늉에 맡긴 뜻은 같은 컷의 말이나 손에 든 진짜 소품이 함께 받쳐야 한다.
# 걸림: 사람 컷의 「연기」 박자(표)나 영상 지시문의 ACTION 글(--지시문 · 크레딧내기의 굽기전)에 시늉 낱말이 있는데 같은 컷에 받침이 없다.
#   받침 ① 말: 맨 위 「소리.원고」에 그 컷 줄이 있다 · 컷 「소리」 칸이나 그 박자의 따옴표 속에 말이 있다. 「허」 · 「호호」처럼 감탄 소리 음절만 있으면 말이 아니다.
#           지시문은 SOUND · VOICE · DIALOGUE 칸과 ACTION 속 따옴표의 말도 본다. 「as if to say "this"」처럼 시늉이 대신 말하는 따옴표는 말이 아니다.
#        ② 소품: 시늉 박자(문장)에 이름이 나오고, 그 컷 「소품」 칸에서 화면에 있는 소품(화면밖 · 없음이 아님). 소품 표의 「낱말」(영어 이름)도 이름으로 친다.
#           「숟가락처럼」 · 「like a spoon」처럼 흉내 내는 대상으로만 나온 이름은 받침이 아니다.
# 낱말: 기존 지시문 523개를 재 보니 「as if」는 「as if reading」 · 「as if deciding」처럼 몸짓을 꾸미는 데 흔히 쓴다. 그래서 「as if to say」만 시늉으로 본다.
# 풀어 주는 칸: 컷의 "시늉까닭": "<말 · 소품 없이도 뜻이 읽히는 까닭>" — 걸림을 주의로 낮춘다(누구나 아는 손 흔들기 · 쉿 손가락처럼).
# 손 모양 시늉은 손을 무엇처럼 만드는 말만 — 「손을 숟가락처럼 오므려」 · 「cups her hand like a spoon」. 「손이 떨리는 것처럼」 · 「hands shake like a leaf」 같은 비유는 아니다
_시늉_한 = re.compile(r"시늉|흉내|손짓|(?:손|손가락|손바닥|주먹)[을를]\s+(?:\S+\s+)?\S+처럼\s*(?:오므|모아|모으|펴|펼|만들|쥐|구부|말아)")
_시늉_영 = re.compile(r"\b(?:panto)?mim(?:e|es|ed|ing)\b|\bpretend(?:s|ed|ing)?\b|\bimitat(?:e|es|ed|ing)\b|\bas (?:if|though) (?:to say|saying)\b"
                    r"|\b(?:cup|cups|cupped|cupping|shape|shapes|shaped|shaping|curl|curls|curled|curling|form|forms|formed|forming|make|makes|making|hold|holds|held|holding)\b"
                    r"[^.;:\n]{0,25}?\b(?:hand|hands|fingers?|fist|palm)\b[^.;:\n]{0,20}?\b(?:like|into) an?\b", re.I)
_흉내대상 = re.compile(r"\S+처럼|\blike an? [\w-]+(?: [\w-]+)?", re.I)
_따옴표 = re.compile(r"[「『“\"]([^」』”\"\n]{1,80})[」』”\"]")
_대신말 = re.compile(r"(?:as (?:if|though) (?:to say|saying)|like saying)\W{0,3}$", re.I)
_감탄음절 = set("허흠음아어오응헉휴하호히후에으엇앗쯧쳇흥핫헤읏윽악와엉잉")
_말칸 = ("SOUND", "VOICE", "DIALOGUE", "LINE", "LINES", "SPEECH", "NARRATION", "VO")


def _말인가(s):
    """따옴표 속 글이 말인가 — 글자(한글 · 로마자)가 둘 이상이고, 한글만이면 감탄 소리 음절로만 되지 않았다(「허」 · 「호호」 · 「아아」는 말이 아니다)."""
    글자 = re.sub(r"[^가-힣A-Za-zÀ-ỹ]", "", str(s))
    if len(글자) < 2: return False
    return not (re.fullmatch(r"[가-힣]+", 글자) and set(글자) <= _감탄음절)


def _따옴말(글):
    """글 속 따옴표의 말 하나(없으면 None). 시늉이 대신 말하는 따옴표(「as if to say "this"」)는 뺀다."""
    글 = str(글 or "")
    for m in _따옴표.finditer(글):
        if _대신말.search(글[max(0, m.start() - 24):m.start()]): continue
        if _말인가(m.group(1)): return m.group(1)
    return None


def _원고줄(seq, 컷):
    소리 = seq.get("소리") if isinstance(seq.get("소리"), dict) else {}
    for x in 소리.get("원고") if isinstance(소리.get("원고"), list) else []:
        c, 글 = (x[0], x[-1]) if isinstance(x, (list, tuple)) and len(x) >= 2 else ((x.get("컷"), x.get("글")) if isinstance(x, dict) else (None, None))
        if c == 컷 and isinstance(글, str) and _말인가(글): return 글
    return None


def _소품받침(seq, d, 글):
    """그 컷에서 화면에 있는 소품 가운데 시늉 글에 이름이 나오는 것(흉내 대상으로만 나온 이름은 뺀다) — 없으면 None"""
    상태 = d.get("소품") if isinstance(d.get("소품"), dict) else {}
    표 = seq.get("소품") if isinstance(seq.get("소품"), dict) else {}
    본글 = _흉내대상.sub(" ", str(글 or ""))
    for 이름, s in 상태.items():
        if not (isinstance(이름, str) and isinstance(s, str) and s.strip()) or 한칸(s) in ("화면밖", "없음"): continue
        줄 = 표.get(이름) if isinstance(표.get(이름), dict) else {}
        # 「로지휴지」 · 「찜쪽지」처럼 임자를 앞에 붙인 이름은 연기 글에 뒷부분(「휴지」)만 쓴다 — 두 글자 이상의 꼬리도 이름으로 친다
        꼬리 = [이름[i:] for i in range(1, len(이름) - 1)] if re.fullmatch(r"[가-힣]{3,}", 이름) else []
        for w in [이름, *꼬리, *[x for x in (줄.get("낱말") or []) if isinstance(x, str) and x.strip()]]:
            if (re.search(r"[가-힣]", w) and w in 본글) or re.search(r"\b" + re.escape(w) + r"\b", 본글, re.I): return 이름
    return None


def 시늉받침(seq, d, 글=""):
    """컷 d에서 시늉 글의 뜻을 받치는 것 — 「원고 …」 · 「소리 칸 …」 · 「따옴표 …」 · 「소품 …」 글 하나, 없으면 None"""
    if not isinstance(d, dict): return None
    줄 = _원고줄(seq, d.get("cut"))
    if 줄: return f"원고 「{줄}」"
    for 어디, 값 in (("소리 칸", d.get("소리")), ("박자 속 말", 글)):
        말 = _따옴말(값)
        if 말: return f"{어디} 「{말}」"
    소품 = _소품받침(seq, d, 글)
    return f"소품 「{소품}」" if 소품 else None


def _시늉글(무엇, 까닭=None):
    if not 빈칸(까닭):
        return "주의", f"시늉에 뜻을 맡긴 박자 {무엇} — 말 · 소품 받침은 없고 「시늉까닭」: {한칸(까닭)[:60]}(29 · T30)"
    return "걸림", (f"시늉에 뜻을 맡긴 박자 {무엇} — 같은 컷에 그 뜻을 받치는 말(소리.원고 · 「소리」 칸의 대사)도, 화면에 든 진짜 소품도 없다(29 · T30). "
                  "영상 모델은 시늉을 다른 손동작으로 그리기 쉽다(11-20 숟가락 시늉이 입 가리기로 나옴). 대사 한 줄을 넣거나 진짜 소품을 쥐여 주고, "
                  "말 · 소품 없이도 누구나 읽는 몸짓이면 컷에 「시늉까닭」을 적는다")


def 시늉검사(seq, 폴더=None):
    """T30 — 사람 컷의 「연기」 박자가 시늉 · 흉내 · 손짓에 뜻을 맡겼는데 같은 컷에 말 · 소품 받침이 없으면 걸림(29) → [(등급, 어디, 글)]. 까닭과 낱말은 위 머리말."""
    out = []
    for d in seq.get("detail") or []:
        if not isinstance(d, dict) or not (isinstance(d.get("인물"), list) and d["인물"]): continue
        for b in d.get("연기") if isinstance(d.get("연기"), list) else []:
            무엇 = str(b.get("무엇") or "") if isinstance(b, dict) else ""
            if not (_시늉_한.search(무엇) or _시늉_영.search(무엇)) or 시늉받침(seq, d, 무엇): continue
            t = 숫자(b.get("t"))
            등급, 말 = _시늉글(f"{'' if t is None else f'{t:g}초 '}「{한칸(무엇)[:50]}」", d.get("시늉까닭"))
            out.append((등급, d.get("cut", "?"), 말))
            break   # 컷마다 한 줄
    return out


def 시늉대조(seq, 컷들, 글):
    """T30 — 영상 지시문의 연기 글(ACTION, 없으면 카메라 · 빛 · 소리 칸 밖의 글)이 시늉에 뜻을 맡겼는데, 지시문의 말(SOUND · VOICE 칸 · 따옴표 속 대사)에도
    컷표 그 컷의 원고 · 소리 칸 · 화면 소품에도 받침이 없으면 걸림(29) → [(등급, 글)]. --지시문(지시문항목)과 크레딧내기.py의 굽기전이 같은 함수를 부른다."""
    칸 = 칸들(글)
    연기 = 연기글(글, 칸) or " ".join(t for l, t in 칸 if l not in ("CAMERA", "FRAME", "LOOK", "LIGHT", "PHYSICS", "NOTE", "PROPS", "INDOORS", "OUTDOORS", "SETTING", "PLACE", *_말칸))
    시늉문장 = [s for s in 문장들(연기) if _시늉_영.search(s) or _시늉_한.search(s)]
    if not 시늉문장: return []
    for l, t in 칸:
        if l in _말칸 and _따옴말(t): return []
    if _따옴말(연기): return []
    det = [d for d in (seq or {}).get("detail") or [] if isinstance(d, dict) and d.get("cut") in (컷들 or [])]
    if any(시늉받침(seq, d, " ".join(시늉문장)) for d in det): return []
    까닭 = next((d.get("시늉까닭") for d in det if not 빈칸(d.get("시늉까닭"))), None)
    등급, 말 = _시늉글(f"「{한칸(시늉문장[0])[:70]}」", 까닭)
    return [(등급, 말.replace("시늉에 뜻을 맡긴 박자", "ACTION이 시늉에 뜻을 맡겼다", 1))]


# ───────── T31 둘레 무리(26) — 11-21 공모전 편(제출 전이라 작품 내용은 적지 않는다) ─────────
# 왜: 둘레에 무리가 있는 장면을 720p로 다섯 번 구웠고(드리미나 660크레딧) 주인공 컷 세 판 모두 둘레 무리가 굳었다. 받은 뒤에야 알았고, 앞선 지적(26 · 11-14 · 11-18 「시작할 때 굳음」)은
#   점검표 글로만 있어 굽기 전에 아무것도 막지 않았다. 유호님 「저번에도 굳어있는거 지적했는데 여전히 또 굳어있네」 · 「근본적으로 이런 실수 안하게 고칠수없는거야?」.
#   까닭 셋: ① 컷표 · 지시문이 주인공 한 몸의 동작만 초 단위로 적고 둘레 무리는 한 줄뿐이었다. ② 끝 그림을 「둘레는 모두 같은 자리 그대로」로 구워
#   시작 · 끝 그림의 둘레가 같았다. ③ 끝 그림을 쓴 두 판이 모두 첫 1.5~2초를 시작 그림 그대로 붙들었다(받은 판의 그 구간 둘레 칸이 모두 굳음 — 받은뒤검사.py 「둘레」).
# 설계(11-22 GPT 검수 세 회차 뒤 Fable 5.2 설계 검토 — .tmp/검수/설계검토-둘레무리-20261122.md): 기계는 빠뜨림(빈 칸 · 표 꼴 · 까닭 없는 끝 그림 ·
#   AROUND 줄과 서로 다른 초 박자 수)만 막고 글의 뜻은 풀지 않는다 — 세 회차 지적 30건 가운데 되풀이된 것이 모두 자유 글의 뜻을 정규식으로 가르는 자리였다.
#   뜻은 Fable 굽기 전 관문(.claude/workflows/video-gate.js 컷 전수 ⑩)과 받은 뒤 실측(받은뒤검사.py 「둘레굳음」)이 맡는다.
#   Fable 관문이 필수가 아닌 편(광고 · 공모전 · 포트폴리오가 아니거나 판이 셋보다 적은 편)에서는 뜻을 보는 눈이 없다 — 그 편은 480p 빠른 첫 시험과 받은 뒤 실측만 받친다.
# 무리 컷: 「둘레」가 박자 표(또는 「없음」이 아닌 글)인 컷, 또는 「둘레」가 비었는데 구도 · 카메라 · 연기에 무리 낱말(군단 · 군중 · 사람들 · 수백 명 · crowd …)이 있는 컷.
#   무리 낱말은 알림일 뿐이다 — 잘못 걸리면(빈 광장 · 등불) 「둘레」: "없음: <까닭>" 한 줄로 풀고, 낱말 밖의 무리는 만드는 세션이 「둘레」를 적는다.
# 걸림(편 날짜가 둘레부터 이후인 편 — 앞선 편 · 날짜를 못 읽는 편은 주의):
#   ① 무리 낱말이 있는데 「둘레」가 비었다.
#   ② 「둘레」가 박자 표가 아니다 — [{"t": 초, "누가": "<무리 이름>", "무엇": "<몸짓>"}, …] 둘 이상, 「누가」가 둘 이상, t는 0 이상, 가장 이른 t가 1.0초 안(첫 장부터 움직인다).
#   ③ 무리 컷이 「끝그림」을 쓰는데 「끝그림까닭」이 없다 — 끝 그림 없이 끝 모습을 연기 · 둘레 글로 적거나, 꼭 써야 하면 까닭을 적고 첫 시험을 480p 빠른 판으로 낸다.
#   ④ 영상 지시문(--지시문 · 내기 도구의 굽기전 — 둘레대조): 무리 컷의 판에 AROUND(또는 CROWD) 줄이 없거나, 그 줄의 서로 다른 초(「at about 1.0 s」 · 「from 0.5 s」)가
#      둘보다 적거나, 무리를 한꺼번에 움직이게 적었다(in unison · all at once · simultaneously · in sync — 바로 앞이 never · not이면 뺀다).
# 풀어 주는 칸: 「둘레」: "없음: <까닭>"(① — 까닭이 비면 풀리지 않는다. 「없음」은 받은 뒤 실측도 끄니 관문 ⑩이 그 컷의 시작 그림에 무리가 없는지 본다) · 「끝그림까닭」(③).
# 선언한 한계(기계로 가르지 않는다 — 시험이 「이 입력은 지나간다」를 고정한다):
#   · 시작 · 끝 그림의 무리 자리가 같은지 — 끝 그림은 ③이 막고, 두 그림은 굽기 전 관문 ⑩의 눈이 나란히 연다(칸 상관은 무리 칸과 배경 칸을 가르지 못했다).
#   · AROUND 줄은 있나 · 서로 다른 초가 둘 이상인가만 본다 — 그 초에 무리가 움직이는지 서 있는지는 ⑩의 눈과 받은 뒤 둘레굳음이 본다.
#   · 박자 표의 「무엇」이 몸짓인지 정지인지는 풀지 않는다 — ⑩의 눈과 받은 뒤 둘레굳음이 본다.
#   · 무리 낱말은 알림이다 — 무리가 없는 컷에 걸리면(빈 광장 · 등불) 「없음: 까닭」 한 줄로 푼다. 낱말 밖의 무리는 만드는 세션이 「둘레」를 적는다.
#   · 날개가 한꺼번에 같은 박자로 치는지 — 첫컷검사 · ⑩의 눈이 본다.
둘레부터 = "20261119"
_둘레라벨 = ("AROUND", "CROWD", "CROWDS")   # BACKGROUND · EXTRAS는 배경 묘사로 쓰여 둘레 줄로 치지 않는다
_초박자 = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?|\.\d+)\s?(?:s|sec|secs|seconds?)\b", re.I)   # 「.30 seconds」도 0.3초다
_한꺼번에_영 = re.compile(r"\b(?:in unison|all at once|simultaneously|in sync)\b", re.I)
_한꺼번에부정 = re.compile(r"\b(?:never|not)\s+(?:\w+\s+)?$", re.I)


def 무리컷(d):
    return 컷표읽기().무리컷(d)


def 둘레표문제(v):
    """「둘레」 박자 표의 문제 → 글 | None(맞음). 표: [{"t": 초, "누가": 무리 이름, "무엇": 몸짓}, …]"""
    if not isinstance(v, list):
        return ("「둘레」는 박자 표로 적는다 — [{\"t\": 0.3, \"누가\": \"앞줄\", \"무엇\": \"…\"}, {\"t\": 0.8, \"누가\": \"뒷줄\", \"무엇\": \"…\"}]. "
                "무리가 없는 컷이면 「없음: <까닭>」(까닭까지)")
    줄 = [b for b in v if isinstance(b, dict) and 유한수(b.get("t")) is not None and _글있음(b.get("누가")) and _글있음(b.get("무엇"))]
    if len(줄) < 2 or len(줄) < len(v):
        return f"「둘레」 박자 {len(v)}개 가운데 t · 누가 · 무엇을 다 갖춘 것이 {len(줄)}개다 — 박자마다 셋을 다 적고 둘 이상 적는다"
    누가 = {한칸(b["누가"]) for b in 줄}
    if len(누가) < 2:
        return f"「둘레」의 「누가」가 하나뿐이다(「{next(iter(누가))}」) — 무리를 둘 이상으로 나눠 저마다 다른 몸짓과 초를 준다(한 덩어리로 적으면 같은 박자로 움직인다)"
    첫 = min(유한수(b["t"]) for b in 줄)
    if 첫 < 0:
        return "「둘레」 박자의 t가 0보다 작다 — 판 안의 초(0 이상)로 적는다"
    if 첫 > 1.0:
        return f"「둘레」의 첫 박자가 {첫:g}초다 — 첫 1초 안에 움직이기 시작하게 적는다(모델이 첫 장을 붙드는 동안 둘레가 굳는다)"
    return None


def _둘레등급(seq, 폴더=None):
    날짜 = 편날짜(seq or {}, 폴더)
    return "걸림" if (날짜 and 날짜 >= 둘레부터) else "주의"


def 둘레검사(seq, 폴더=None, 읽은=None):
    """T31 — 둘레에 무리가 있는 컷의 「둘레」 박자 표 · 끝 그림(26) → [(등급, 어디, 글)]. 까닭 · 문턱은 위 머리말."""
    out = []
    읽은 = 읽은 or 열기(seq, 폴더)
    등급 = "걸림" if 읽은.편날짜 and 읽은.편날짜 >= 둘레부터 else "주의"
    for d in 읽은.줄들:
        if not 무리컷(d): continue
        cut = d.get("cut", "?")
        v = d.get("둘레")
        if 빈칸(v) or v == []:
            out.append((등급, cut, "둘레에 무리 낱말이 있는데 「둘레」 칸이 비었다(26 · T31) — 주인공 동작만 적으면 영상 모델은 둘레 무리를 굳힌다(11-21 공모전 편 시험 세 판). "
                              "「둘레」에 무리마다 다른 몸짓과 초를 박자 표로 적고([{\"t\", \"누가\", \"무엇\"}, …]), 무리가 없는 컷이면 「둘레」: \"없음: <까닭>\"을 적는다"))
        else:
            문제 = 둘레표문제(v)
            if 문제: out.append((등급, cut, f"{문제}(26 · T31)"))
        if 읽은.끝그림까닭(cut, 읽은.판(d)) != "": continue
        out.append((등급, cut, "둘레에 무리가 있는 컷이 「끝그림」을 쓴다(26 · T31) — 끝 그림을 쓴 무리 컷 두 판이 모두 첫 1.5~2초를 시작 그림 그대로 붙들어 둘레가 굳었다(11-21). "
                          "끝 그림을 빼고 끝 모습을 연기 · 둘레 글로 적거나, 꼭 써야 하면 「끝그림까닭」을 적고 첫 시험을 480p 빠른 판으로 내 첫 2초 둘레를 잰다"))
    return out


def 둘레대조(seq, 컷들, 글, 폴더=None):
    """T31 ④ — 둘레에 무리가 있는 컷의 영상 지시문에 AROUND 줄이 있고, 서로 다른 초 박자가 둘 이상이고, 무리를 한꺼번에 움직이게 적지 않았나(26) → [(등급, 글)].
    컷표가 그 컷을 갖고 있으면 컷표(무리컷)로 가르고, 없으면 지시문의 무리 낱말로 가른다(그때는 편 날짜를 못 읽어 주의다).
    --지시문(지시문항목)과 크레딧내기.py의 굽기전이 같은 함수를 부른다."""
    det = [d for d in (seq or {}).get("detail") or [] if isinstance(d, dict) and d.get("cut") in (컷들 or [])]
    무리 = any(무리컷(d) for d in det) if det else 컷표읽기().무리낱말있음(글)
    if not 무리: return []
    등급 = _둘레등급(seq, 폴더) if det else "주의"
    줄 = " ".join(t for l, t in 칸들(글) if l in _둘레라벨)
    if not 줄.strip():
        return [(등급, "둘레에 무리가 있는 컷인데 지시문에 AROUND 줄이 없다(26 · T31) — 컷표 「둘레」 박자 표를 옮겨 「AROUND: the … keep moving from the first frame to the last, "
                     "never in unison: at about 0.3 s the front row …; at about 0.8 s the back row …」처럼 무리마다 다른 몸짓과 초를 적는다(지시문 틀 4)")]
    박자 = len({round(float(x), 2) for x in _초박자.findall(줄)})   # 같은 초를 두 번 적어도 하나다(「0.3 s」 · 「0.30 seconds」)
    if 박자 < 2:
        return [(등급, f"AROUND 줄에 서로 다른 초 박자가 {박자}개뿐이다(「{한칸(줄)[:60]}」 · 26 · T31) — 컷표 「둘레」 박자 표대로 무리마다 몇 초에 무엇을 하는지 둘 이상 적는다")]
    m = next((x for x in _한꺼번에_영.finditer(줄) if not _한꺼번에부정.search(줄[max(0, x.start() - 30):x.start()])), None)
    if m:
        return [(등급, f"AROUND 줄이 둘레 무리를 한꺼번에 움직이게 적었다(「{m.group(0)}」 · 26 · T31) — 무리마다 다른 박자로 움직이게 적는다(never in unison)")]
    return []


# ───────── T33 상태 바뀜 건너뜀(29) — 12-01 공모전 편(제출 전이라 작품 내용은 적지 않는다) ─────────
# 왜: 엎드린 채 소품을 쥐는 컷 바로 뒤 컷을 일어나 앉아 놀란 얼굴부터 썼다. 받은 판에는 엎드린 채 쥐고 있다가 번쩍 일어나는 순간이 있었는데
#   컷표 「넘어옴」에 「일어나는 동작은 건너뛴다(시간 건너뜀)」로 적고 잘랐다. 유호님 「이 전에 누워있다가 받자마자 아무 과정없이 갑자기 눈 크게 뜬게
#   먼저 보이니까 연계성? 자연스러움이 좀 부족해」. 깸 · 일어남 · 놀람은 그 컷의 감정이라 건너뛰면 감정이 앞 컷과 이어지지 않는다.
# 기계는 「넘어옴」의 한 마디(— . ; 로 나눈 조각)에 건너뜀 말과 상태가 바뀌는 말이 함께 있는지만 본다(뜻은 풀지 않는다).
#   감정 자리 컷 · 새 편(상태건너뜀부터)은 걸림, 그 밖은 주의. 「시간건너뜀」: true인데 건너뜀 말 없이 상태 바뀐 말만 있으면 주의.
#   그 순간을 앞 컷이 이미 보였으면 「건너뜀까닭」을 적어 넘긴다.
상태건너뜀부터 = "20261202"   # T33 — 이 변경을 올린 다음 날 시작한 편부터 걸림(진행 중인 편의 옛 컷표는 주의)
_상태바뀜말 = ("일어나", "일어난", "일어서", "일어선", "몸을 일으", "벌떡", "깨어나", "깨어난", "잠에서 깨", "눈을 뜨", "눈을 뜬", "눈이 뜨", "눈을 크게",
             "고개를 번쩍", "놀라")
_건너뜀말 = re.compile(r"건너뛰|건너뛴|건너뜀|건너 뛰")
# 원인 없는 순간이동(69 · 12-10) — 앉아 대화하던 사람이 발자국 · 외침 · 횃불 같은 까닭 없이 다음 컷에서 지붕 뒤에 숨어 놀란 얼굴로 나왔다.
#   「건너뛴다」고 적지 않아도 이 컷 첫머리가 숨기 · 놀람으로 바뀌었는데 앞 컷에는 그 상태가 없고, 앞 컷 끝 · 이 컷 첫머리에 원인 낱말도 없으면 걸림.
#   「놀라」는 원인이 아니라 결과라 원인말에 넣지 않는다.
개연성강화부터 = "20261210"   # T6 걸림 · T33 원인 없는 급변 · T39 굽기 전 전수 세팅 — 이날부터 시작한 편만(앞선 편은 예전 그대로)
_급변상태말 = ("숨어", "숨은", "숨고", "숨는", "몸을 숨", "숙여", "숙인", "몸을 낮", "웅크", "쪼그", "엎드", "도망", "놀란", "놀라", "당황", "얼어붙", "굳어", "멈칫", "깜짝", "겁먹")
# 자세 급변 — 이미 숨은 · 숙인 자세로 t=0부터 시작하는 컷은 컷 안 뒷박자(연기)의 외침으로 면죄되지 않는다(원인은 앞 컷 끝이나 이 컷 「넘어옴」 · 「소리」에 있어야 한다)
_자세급변말 = ("숨어", "숨은", "숨고", "숨는", "몸을 숨", "숙여", "숙인", "몸을 낮", "웅크", "쪼그", "엎드", "도망")
_전환원인말 = ("발자국", "소리", "외침", "부름", "고함", "불빛", "횃불", "조명", "언지", "인기척", "노크", "종소리", "초인종", "울림", "울려", "눈치", "발견", "시선", "등장",
             "기척", "들려", "듣고", "보고", "비추", "다가", "경보", "알람", "알림", "지시", "속삭", "먼저", "직전", "이어서", "이어져", "반응해",
             "신호", "손짓", "충격", "문 열", "문이", "창밖")
# 글자만 겹치고 원인이 아닌 꼴은 걷고 센다 — 「대화하다가」(어미) · 「마주 보고 앉아」 · 제 숨소리 · 대화 목소리 · 「어울려」 · 「때문이」
_원인아님 = re.compile(r"다가(?![오와온올왔옴가간갈갔서선섰])|(?:마주\s*)?바라\s*보고|마주\s*보고|숨\s*소리|목소리|어울[려림]|[때질]문이")
_원인없음 = re.compile(r"(?:(?:" + "|".join(sorted(_전환원인말, key=len, reverse=True)) + r")\s*)+(?:도|이|가|은|는|조차)?\s*(?:하나\s*|전혀\s*)?없[가-힣]")   # 「발자국 소리도 없이」


def _연기박자(d):
    return [b for b in (d.get("연기") if isinstance(d.get("연기"), list) else []) if isinstance(b, dict)]


def _첫박자(d):
    """연기에서 1.5초 안 박자들 — 컷이 어떤 상태로 시작하나. 시각을 숫자로 적은 박자가 하나라도 있으면 1.5초 안 박자만(모두 뒤면 [] — 뒷박자를 당겨오지 않는다 · A4),
    시각을 숫자로 적은 박자가 하나도 없을 때만 첫 항목"""
    연기 = _연기박자(d)
    if any(숫자(b.get("t")) is not None for b in 연기):
        return [b for b in 연기 if 숫자(b.get("t")) is not None and 숫자(b.get("t")) <= 1.5]
    return 연기[:1]


def _첫박자글(d):
    return [b.get("무엇") for b in _첫박자(d)]


def _끝박자(p):
    """앞 컷의 끝 상태 박자 — 숫자 t가 가장 큰 박자(같으면 뒤쪽), 숫자 t가 하나도 없으면 마지막 항목(GA7). 연기가 없으면 None"""
    연기 = _연기박자(p)
    if not 연기: return None
    시각 = [(숫자(b.get("t")), i) for i, b in enumerate(연기) if 숫자(b.get("t")) is not None]
    return 연기[max(시각)[1]] if 시각 else 연기[-1]


_감정급변말 = ("놀란", "놀라", "당황", "얼어붙", "굳어", "멈칫", "깜짝", "겁먹")
_다른자세말 = re.compile(r"앉|서서|선 채|일어서|일어선|일어나|걷|걸어|누워|누운|기대|기댄")


# r4 GA5 — line이 그 상태를 컷 도중의 변화로 적었나(「갑자기 깜짝 놀란다」 — 시작 상태가 아니다), 첫 화면부터의 상태라고 밝혔나
_줄변화말 = re.compile(r"갑자기|그때|그\s*순간|돌연|별안간|이내|곧이어|하다가|더니")
_줄시작말 = re.compile(r"첫\s*화면|처음부터|시작부터|첫머리|이미|내내")


def _급변시점(d, 말들, 시작글, 줄글=""):
    """말들(자세 · 감정 급변)이 컷 d 어디서 처음 나오나 → (시점, 원인으로 볼 d의 박자들) | None(급변 없음).
    시작글(구도 · 넘어옴)에 있으면 시점 0 — 원인 박자는 t <= 0인 동시 박자만(이미 그 상태로 시작 — 뒷박자는 원인이 못 된다 · GA3).
    줄글(line)은 연기 박자 어디에도 그 말들이 없을 때만 본다 — 연기에 그 말이 있으면 line은 그 박자의 요약이다(A2).
    연기가 비었거나 무관한 손동작뿐이면 line의 상태는 첫 화면부터다(r4 GA5). 단 line이 「갑자기」처럼 컷 도중의 변화로 적었으면 시작 상태가 아니다(「첫 화면부터」라고 밝히면 본다).
    첫 박자에서 나오면 그 가운데 가장 이른 시각 t, 원인 박자는 d 연기 가운데 t 이하인 박자(반응보다 뒤 박자는 원인이 못 된다 — GA8 · GA9)."""
    글 = lambda b: unicodedata.normalize("NFC", b.get("무엇")) if isinstance(b.get("무엇"), str) else ""
    박자들 = _연기박자(d)
    동시 = lambda: [b for b in 박자들 if 숫자(b.get("t")) is not None and 숫자(b.get("t")) <= 0.0]
    if any(w in 시작글 for w in 말들): return 0.0, 동시()
    if (not any(any(w in 글(b) for w in 말들) for b in 박자들) and any(w in 줄글 for w in 말들)
            and (not 박자들 or _줄시작말.search(줄글) or not _줄변화말.search(줄글))):   # 연기가 아예 없으면 line이 곧 시작 상태(A3)
        return 0.0, 동시()
    반응 = [b for b in _첫박자(d) if any(w in 글(b) for w in 말들)]
    if not 반응: return None
    시각 = [숫자(b.get("t")) for b in 반응 if 숫자(b.get("t")) is not None]
    if not 시각: return None, 반응[:1]   # 시각을 적지 않은 첫 항목 — 그 박자만 본다
    tr = min(시각)
    return tr, [b for b in _연기박자(d) if 숫자(b.get("t")) is not None and 숫자(b.get("t")) <= tr]


_감정해소말 = re.compile(r"안심|안도|웃[는으었어]|미소|진정|평온|차분|긴장[이가을]?\s*풀|풀리|풀어|대화|말한|앉아|쉬[는었어]|한숨|편안|태연|평범")


def _시간순박자(p):
    """r4 GA6 — 연기 박자를 시간순으로. 숫자 시각을 적은 박자가 있으면 그 박자들만 (t, 차례) 오름차순, 하나도 없으면 적은 차례 그대로"""
    연기 = _연기박자(p)
    시각 = [(숫자(b.get("t")), i) for i, b in enumerate(연기) if 숫자(b.get("t")) is not None]
    return [연기[i] for _, i in sorted(시각)] if 시각 else 연기


def _끝상태글(p, 급변말들, 다른식, 없을때):
    """r4 GA6 — 앞 컷 p의 마지막 상태 확정 박자 → 그 박자 글(급변이 마지막) | ""(다른 상태로 풀림) | 없을때(어느 박자에도 상태 말이 없다)"""
    잇기 = lambda 글들: " / ".join(unicodedata.normalize("NFC", v) for v in 글들 if isinstance(v, str))
    for b in reversed(_시간순박자(p)):
        글 = 잇기([b.get("무엇")])
        급변끝 = max((글.rfind(w) + len(w) for w in 급변말들 if w in 글), default=-1)
        다른끝 = max((m.end() for m in 다른식.finditer(글)), default=-1)
        if 급변끝 >= 0 or 다른끝 >= 0: return 글 if 급변끝 > 다른끝 else ""
    return 없을때


def _끝감정글(p):
    """앞 컷 끝의 감정 — 뒤에서부터 감정 급변말 · 해소말이 나온 마지막 박자. 연기가 없거나 어느 박자에도 없으면 p.line(컷 내내 놀란 얼굴 · GA4)"""
    줄 = " / ".join(unicodedata.normalize("NFC", v) for v in [p.get("line")] if isinstance(v, str))
    return _끝상태글(p, _감정급변말, _감정해소말, 줄)


def _끝자세글(p):
    """앞 컷 끝의 자세 — 뒤에서부터 자세 급변말 · 다른 자세말이 나온 마지막 박자. 어느 박자에도 없으면 p.구도, 연기가 없으면 line(+ 다른 자세를 안 밝혔으면 구도)"""
    잇기 = lambda 글들: " / ".join(unicodedata.normalize("NFC", v) for v in 글들 if isinstance(v, str))
    if not _연기박자(p):
        줄 = 잇기([p.get("line")])
        return 줄 if _다른자세말.search(줄) else 잇기([줄, p.get("구도")])
    return _끝상태글(p, _자세급변말, _다른자세말, 잇기([p.get("구도")]))


def _원인없는급변(p, d, 소리원인=False, 단서=()):
    """T33(69) — 앞 컷 p 끝에 없던 숨기 · 놀람 상태로 컷 d가 시작하는데 원인 낱말이 없으면 그 상태 낱말, 아니면 None.
    자세 급변(숨은 · 숙인 …)과 감정 급변(놀란 · 굳어 …)을 따로 본다 — 하나라도 원인 없이 바뀌면 걸린다(A1).
    앞 컷의 끝 상태는 숫자 t가 가장 큰 박자다(GA7). 앞 컷에 연기 박자가 있으면 그 끝 박자만, 없을 때만 line을 본다(A3 · GA10).
    자세는 끝 박자(그리고 끝 박자가 다른 자세를 밝히지 않았으면 구도)로, 감정은 끝 박자로만 면제한다.
    원인은 앞 컷 끝 박자 · 앞 컷 소리 · 이 컷 넘어옴 · 이 컷 소리, 그리고 급변이 컷 안 박자에서 나오면 그 시각까지의 이 컷 연기에서 찾는다.
    면제 글은 앞 컷 연기를 시간순으로 뒤에서부터 보아 감정 · 자세 말이 나온 마지막 박자다 — 뒤의 무관한 손동작은 상태를 바꾸지 않는다(r4 GA6).
    어느 박자에도 감정 말이 없을 때만 앞 컷 line을 잇는다(컷 내내 놀란 얼굴 · GA4 · GA13). 원인 글의 앞 컷 끝은 가장 늦은 박자 하나다(GA7).
    이 컷 line은 연기 박자에 그 상태 말이 없을 때만 시작 상태로 본다(A2 · r4 GA5 — _급변시점).
    소리원인: True(무조건 면제 — 옛 호출) 또는 반응 시각(컷 안 초) → bool 함수(_소리사건원인 — 사건 시각 <= 컷 시작 + 반응 시각이면 면제, A1 · GA1).
    단서: 앞 컷과 이 컷 사이에 건너뛴 다른 컷의 소리 · 연기 글(GA10) — 원인 글에 보탠다."""
    if 소리원인 is True: return None
    소리면제 = 소리원인 if callable(소리원인) else (lambda t: False)
    잇기 = lambda 글들: " / ".join(unicodedata.normalize("NFC", v) for v in 글들 if isinstance(v, str))
    끝 = _끝박자(p)
    끝박자글 = 잇기([끝.get("무엇")]) if 끝 is not None else 잇기([p.get("line")])
    시작글 = 잇기([d.get("구도"), d.get("넘어옴")])
    줄글 = 잇기([d.get("line")])
    자세끝글 = _끝자세글(p)   # r4 GA6 — 마지막 자세 확정 박자(뒤의 무관한 손동작은 상태를 바꾸지 않는다)
    감정끝글 = _끝감정글(p)

    def 원인있나(박자들):
        글 = 잇기([끝박자글, p.get("소리"), *단서, d.get("넘어옴"), d.get("소리"), *[b.get("무엇") for b in 박자들]])
        글 = _원인없음.sub(" ", _원인아님.sub(" ", 글))
        return any(w in 글 for w in _전환원인말)

    for 말들, 면제글 in ((_자세급변말, 자세끝글), (_감정급변말, 감정끝글)):
        시점 = _급변시점(d, 말들, 시작글, 줄글)
        if 시점 is None or any(w in 면제글 for w in 말들): continue
        if 소리면제(시점[0] if 시점[0] is not None else 0.0): continue
        if not 원인있나(시점[1]):
            이글 = 잇기([시작글, 줄글, *[b.get("무엇") for b in _첫박자(d)]])
            return next(w for w in 말들 if w in 이글)
    return None


def _토막번호(det, i, k=None):
    """det[i]가 같은 (cut, 판)의 몇 번째 줄인가(1부터)"""
    k = k or 컷표읽기(); d = det[i]; 열쇠 = (d.get("cut"), k.판(d))
    return sum(1 for x in det[:i + 1] if isinstance(x, dict) and (x.get("cut"), k.판(x)) == 열쇠)


def _컷시작(seq, d, 토막=1):
    """컷 줄의 시작 시각 — 줄의 「t」, 없으면 seq 목록에서 그 cut의 토막번째 줄의 둘째 칸(r4 GA4 — 둘째 토막은 둘째 줄). 못 읽으면 None"""
    t = 숫자(d.get("t"))
    if t is not None: return t
    cut = d.get("cut")
    줄들 = [row for row in seq.get("seq") or [] if isinstance(row, (list, tuple)) and len(row) > 1 and isinstance(row[0], str) and row[0].strip() == cut]
    return 숫자(줄들[토막 - 1][1]) if isinstance(토막, int) and 1 <= 토막 <= len(줄들) else None


def _소리사건원인(seq, d, 토막=1):
    """A1 · A4 · GA1 · GA2 · GA14 — 소리 사건 표에서 이 토막을 반응으로 가리키는 사건 → 반응 시각(컷 안 초) → bool 함수.
    「반응」이 cut이면 첫 토막만, 「cut#n」(또는 「반응번째」: n)이면 n번째 토막만 가리킨다(C2#2는 C2 첫 토막을 면제하지 않는다).
    사건 시각 · 컷 시작 시각(줄의 t, 없으면 seq 목록)을 모두 숫자로 읽을 수 있고 사건 시각 <= 컷 시작 + 반응 시각일 때만 면제한다."""
    사건들 = seq.get("소리사건") if isinstance(seq.get("소리사건"), list) else []
    cut = d.get("cut"); 컷t = _컷시작(seq, d, 토막)
    시각들 = []
    if isinstance(cut, str) and 컷t is not None:
        for ev in 사건들:
            if not isinstance(ev, dict) or not isinstance(ev.get("반응"), str): continue
            이름, 샵, 번 = ev["반응"].strip().partition("#")
            if 이름.strip() != cut: continue
            if 샵:
                if not re.fullmatch(r"\s*\d+\s*", 번): continue
                n = int(번)
            else: n = 1
            if ev.get("반응번째") is not None:
                x = 유한수(ev.get("반응번째"))
                if x is None or x < 1 or x != int(x) or (샵 and int(x) != n): continue
                n = int(x)
            evt = 숫자(ev.get("t"))
            if evt is None or n != 토막: continue
            시각들.append(evt)
    return lambda 반응t: any(evt <= 컷t + (반응t or 0.0) + 1e-9 for evt in 시각들)


def _사람들(d):
    v = d.get("인물") if isinstance(d, dict) else None
    return {n.strip() for n in v if isinstance(n, str) and n.strip()} if isinstance(v, list) else set()


def _앞컷들찾기(det, i, k=None):
    """A3 · GA5 · GA10 · r4 GA7 · GA8 — 견줄 앞 컷들과 그 사이 건너뛴 컷의 원인 단서 → [(앞 컷, [단서 글]), …](가까운 앞 컷부터).
    이어찍기: true이고 바로 앞 줄이 같은 cut · 같은 판이면 그 토막 하나(다른 판이면 이어찍기로 보지 않는다 — GA5).
    아니면 같은 cut의 줄(대안 판)을 건너뛰고, 이 컷의 인물마다 시간건너뜀 없이 이어진 범위에서 그 인물이 마지막으로 나온 앞 컷(인물마다 따로 — r4 GA7).
    그 사이의 다른 컷(소품 인서트 · 다른 인물 교차)의 넘어옴 · 소리 · 연기는 원인 단서로 넘긴다(넘어옴 — r4 GA8).
    어떤 인물도 앞에 없으면(첫 등장) 바로 앞의 다른 cut 하나(단서 없음). 앞에 다른 cut이 없으면 []."""
    k = k or 컷표읽기(); d = det[i]; cut = d.get("cut")
    if i >= 1 and d.get("이어찍기") is True and det[i - 1].get("cut") == cut and k.판(det[i - 1]) == k.판(d):
        return [(det[i - 1], [])]
    다른 = [j for j in range(i - 1, -1, -1) if det[j].get("cut") != cut]
    if not 다른: return []

    def _사이단서(찾음):
        단서 = []
        for j in range(찾음 + 1, i):
            x = det[j]
            if x.get("cut") in (cut, det[찾음].get("cut")): continue
            단서 += [x.get("넘어옴"), x.get("소리"), *[b.get("무엇") for b in _연기박자(x)]]
        return [v for v in 단서 if isinstance(v, str)]

    찾은 = set()
    for 누구 in _사람들(d):
        for j in 다른:
            if 누구 in _사람들(det[j]): 찾은.add(j); break
            if det[j].get("시간건너뜀") is True: break   # 이 컷부터 다른 때 — 그 앞은 견주지 않는다
    if not 찾은: return [(det[다른[0]], [])]
    return [(det[j], _사이단서(j)) for j in sorted(찾은, reverse=True)]


def _앞컷찾기(det, i, k=None):
    """견줄 가장 가까운 앞 컷과 단서 → (앞 컷 | None, [단서 글]) — _앞컷들찾기의 첫 짝(옛 호출 호환)"""
    짝 = _앞컷들찾기(det, i, k)
    return 짝[0] if 짝 else (None, [])


def _앞컷(det, i, k=None):
    """견줄 앞 컷(_앞컷찾기의 앞 컷만). 없으면 None"""
    return _앞컷찾기(det, i, k)[0]


def 상태건너뜀검사(seq, 폴더=None):
    """T33 — 사람 컷의 「넘어옴」이 앞 컷과 이 컷 사이의 상태 바뀜(깸 · 일어남 · 놀람)을 건너뛰나(29) → [(등급, 어디, 글)]. 까닭 · 문턱은 위 머리말."""
    out = []
    날짜 = 편날짜(seq, 폴더); 새편 = bool(날짜 and 날짜 >= 상태건너뜀부터); 자리 = 감정자리컷(seq)   # 「감정자리」를 적은 컷과 사건 표의 「감정」 컷
    det = [d for d in (seq.get("detail") or []) if isinstance(d, dict)]
    개연성 = bool(날짜 and 날짜 >= 개연성강화부터)
    k = 컷표읽기()
    for i, d in enumerate(det):
        넘 = d.get("넘어옴")
        앞짝들 = _앞컷들찾기(det, i, k) if i >= 1 else []
        if 개연성 and 앞짝들 and d.get("시간건너뜀") is not True and 빈칸(d.get("건너뜀까닭")) and isinstance(d.get("인물"), list) and d.get("인물"):
            소리원인 = _소리사건원인(seq, d, _토막번호(det, i, k))
            for 앞, 단서 in 앞짝들:   # r4 GA7 — 인물마다 마지막으로 나온 앞 컷과 견준다(한 사람이라도 원인 없이 바뀌면 걸림)
                낱말 = _원인없는급변(앞, d, 소리원인=소리원인, 단서=단서)
                if not 낱말: continue
                out.append(("걸림", str(d.get("cut", f"#{i + 1}")), f"앞 컷 {앞.get('cut', '?')}에 없던 상태(「{낱말}」)로 원인 없이 순간이동한다(69 · T33) — "
                            "앞 컷 끝이나 이 컷 첫머리에 물리적 · 청각적 원인(발자국 · 소리 · 불빛 · 언지 등)과 자세가 바뀌는 전환 동작을 먼저 둔다(「넘어옴」 · 「소리」 · 「연기」 첫 박자). "
                            "그 순간을 앞에서 이미 보였으면 「건너뜀까닭」에 적는다"))
                break
        if i == 0 or not (isinstance(d.get("인물"), list) and d.get("인물")) or not isinstance(넘, str) or 빈칸(넘) or not 빈칸(d.get("건너뜀까닭")): continue
        cut = str(d.get("cut", f"#{i + 1}"))
        마디들 = [m.strip() for m in re.split(r"—|[.;。]", 넘) if m.strip()]
        건너뜀 = next((m for m in 마디들 if _건너뜀말.search(m) and any(w in m for w in _상태바뀜말)), None)
        if 건너뜀:
            낱말 = next(w for w in _상태바뀜말 if w in 건너뜀)
            등급 = "걸림" if (새편 and cut in 자리) else "주의"
            out.append((등급, cut, f"앞 컷과 이 컷 사이에서 사람의 상태가 바뀌는 동작(「{낱말}」)을 건너뛴다(29 · T33) — 「넘어옴」 「{한칸(건너뜀)[:60]}」. "
                                   "깸 · 일어남 · 놀람처럼 바뀌는 순간이 이 컷의 감정이면 앞 컷 끝 자세에서 시작해 바뀌는 순간을 화면에 둔다. 받은 판에 그 순간이 있으면 "
                                   "쓰는 구간(in)을 앞으로 넓히고, 길이는 바뀐 뒤의 머무름을 줄이거나 「빠르기구간」으로 맞춘다(12-01 공모전 편). "
                                   "그 순간을 앞 컷이 이미 보였으면 「건너뜀까닭」에 적는다"))
            continue
        if d.get("시간건너뜀") is not True:
            continue
        낱말 = next((w for m in 마디들 for w in _상태바뀜말 if w in m), None)
        if 낱말:
            out.append(("주의", cut, f"시간을 건너뛰는 컷이 앞 컷과 다른 상태(「{낱말}」)로 넘어온다(29 · T33) — 바뀌는 순간이 앞 컷이나 이 컷의 화면에 있나 본다. "
                                   "없으면 이 컷을 앞 컷 끝 자세에서 시작하고, 앞 컷이 보였으면 「건너뜀까닭」에 적는다"))
    return out


# ───────── T35 제품을 쓰는 동작의 타당성(65) — 12-02 공모전 편(제출 전이라 작품 내용은 적지 않는다) ─────────
# 왜: 미스트를 뿌리는 컷마다 「병 글자 면은 렌즈 쪽 그대로」를 함께 요구해 엔진이 병을 얼굴 옆에 세웠고, 미스트가 얼굴 앞 허공으로 흩어졌다.
#   유호님 「미스트 뿌리는 장면이 몇번 있는데 이걸 얼굴에 뿌려야지 왜 허공에 뿌려? … 미스트는 얼굴에 뿌리는거잖아」.
# 기계는 사람 컷의 「연기」 · 「움직임」에 뿌리는 말이 있을 때 ① 같은 컷에 라벨을 렌즈로 돌리라는 말이 있나 ② 얼굴에 닿는다는 말이 있나만 본다.
#   새 편(쓰임부터)은 걸림, 앞 편은 주의. 라벨이 꼭 보여야 하는 까닭이 있으면 「쓰임까닭」에 적어 넘긴다.
쓰임부터 = "20261203"
_뿌림말 = re.compile(r"뿌린|뿌리며|뿌리고|분사|칙 ?누르|spray|mists? (her|the) face", re.I)
_라벨렌즈말 = re.compile(r"(글자 ?면|라벨|앞면|인쇄된 ?면|printed front|label)[^.;—]{0,20}(렌즈|카메라|camera|lens)", re.I)
_얼굴닿음말 = re.compile(r"얼굴(에|로|을 향|쪽으로)|볼(에|로)|이마(에|로)|onto (her|the) face|toward her face|lands on her (face|skin|cheeks)", re.I)


def 쓰임검사(seq, 폴더=None):
    """T35 — 뿌리는 컷이 라벨을 렌즈로 돌리라는 조건과 함께 있나 · 얼굴에 닿는다는 말이 있나(65) → [(등급, 어디, 글)]"""
    out = []
    날짜 = 편날짜(seq, 폴더); 등급 = "걸림" if (날짜 and 날짜 >= 쓰임부터) else "주의"
    for i, d in enumerate(d for d in (seq.get("detail") or []) if isinstance(d, dict)):
        if not 빈칸(d.get("쓰임까닭")): continue
        연 = d.get("연기") if isinstance(d.get("연기"), list) else []
        글 = " ".join(str(x.get("무엇") or "") for x in 연 if isinstance(x, dict)) + " " + str(d.get("움직임") or "")
        if not _뿌림말.search(글): continue
        cut = str(d.get("cut", f"#{i + 1}"))
        if _라벨렌즈말.search(글):
            out.append((등급, cut, "뿌리는 컷에 라벨을 렌즈로 돌리라는 조건이 함께 있다(65 · T35) — 엔진이 라벨을 보이려고 병을 얼굴 옆에 세우고 허공에 뿌린다(12-02 공모전 편). "
                                   "쓰는 컷은 라벨 조건을 빼고(라벨은 제품 컷이 맡는다) 병을 얼굴 앞 15~25cm에, 분사 구멍이 얼굴을 보게 적는다. 꼭 보여야 하면 「쓰임까닭」에 적는다"))
        if not _얼굴닿음말.search(글):
            out.append((등급, cut, "뿌리는 컷의 연기에 미스트가 얼굴에 닿는다는 말이 없다(65 · T35) — 미스트는 얼굴에 뿌린다. 어디에서(펌프 머리 옆 구멍) 어디로(수평으로 얼굴에) 가는지 적는다"))
    return out
