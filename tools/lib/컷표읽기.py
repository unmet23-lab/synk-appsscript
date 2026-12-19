# 컷표(틀 2)를 읽는 한 곳 — 칸 사전과 꼴 관문(2026-11-20).
#
# 왜 있나: tools/컷연속성검사.py의 검사마다 「칸이 찼나」를 따로 읽어, 글 칸에 빈 배열 · 객체 · 수 · 참거짓을 넣으면 채운 칸으로 지나갔다
#   (11-20 GPT 검수 네 회차 P1 21건 가운데 여섯 건 — 「타당성」 · 「감정자리」 · 「앵글.까닭」 …). 칸 하나씩 고쳐도 같은 빈틈이 다른 필수 칸 스물몇 종에 남았다.
#   설계 검토(.tmp/검수/설계검토_컷연속성검사_칸읽기_20261120.md)대로 값 검사보다 먼저 꼴을 한 번 훑는다 — 꼴이 틀린 칸은 걸림이고, 값 검사에는 빈칸으로 넘긴다.
#   그래서 값 검사의 빈칸 판정은 그대로 두어도 「글이 아닌 값이 든 글 칸」이 채운 칸으로 읽히지 않고, 면제 칸(한결 · 시안없음 · 압축 · 시간건너뜀 …)도 꼴이 틀리면 면제하지 않는다.
#
# 규칙
#   - 칸 사전에 있는 칸만 본다. 사전에 없는 칸(메모 · 곳이름 …)은 걸지 않는다. 검사가 읽는 칸은 모두 사전에 있어야 한다(tests/컷표읽기.test.js가 지킨다).
#   - null은 칸이 없는 것과 같다 — 넘길 때 열쇠도 지운다(「칸이 있나」로 읽는 검사와 맞춘다). 빈 글("")은 꼴은 맞다(비었는지는 값 검사가 본다).
#   - 「수」는 유한한 수, 또는 그런 수를 적은 글이다(값 검사의 숫자()와 같다 — NaN · Infinity는 수가 아니다). 숫자를 적은 글은 수로 바꿔 넘긴다.
#   - 이름 목록(인물 · 그림인물 …)에 글이 아닌 것이 섞였으면 걸림이고 글인 이름은 남긴다 — 통째로 지우면 그 컷이 사람 컷이라는 사실까지 사라진다.
#   - 목록으로 적은 원고 줄은 [컷 이름, (초 …), 원고 글] 차례다 — 첫 자리와 끝 자리가 글이 아니면 걸림이고 그 줄을 뺀다.
#   - 뜻이 있는 빈 목록은 그대로 둔다: 「인물」: [] (사람 없는 컷) · 「그림인물」: [] (시작 그림에 사람이 없다) · 맨 위 「소품」: [] · 「사건」: [] · 「소리사건」: [] · 「글자」: [].
#   - 뼈대 탈(표가 객체가 아님 · 「틀」이 수가 아님 · detail이 목록이 아님 · 줄이 객체가 아님 · cut이 글이 아님)은 따로 낸다 — 그런 표에는 값 검사를 돌리지 않는다.
#
# 읽은 표(2026-11-29 · 설계 검토의 둘째 변경)는 아래 「읽은 표」 절이다. 사람 · 시작 그림 · 판 · 토막 · 창 · 편 날짜를 네 도구(컷연속성검사 · 영상관문판 ·
#   받은뒤검사 · 꾸러미만들기)가 여기서 받는다. 편 폴더와 그림 폴더는 열기()에서 한 번만 받는다.
# 표준 라이브러리만 쓴다(그림 라이브러리 없이 도는 도구가 부른다). 불러오는 법은 tools/컷연속성검사.py의 컷표읽기() — -I로 돌 때는 경로로 불러온다.
import hashlib
import math
import os
import re
from collections import namedtuple
from functools import cache
from pathlib import Path

글, 수, 참거짓, 목록, 객체, 글들, 빈목록, 거짓, 참수 = "글", "수", "true · false", "목록", "객체", "글 목록", "빈 목록", "false", "수(따옴표 없이)"

_글 = (글,)
_수 = (수,)
_참거짓 = (참거짓,)
_글이나글들 = (글, 글들)
_표 = (객체, 빈목록)          # 이름 표 — 비었다고 밝힌 []도 받는다
_목록 = (목록,)
_객체 = (객체,)

# 칸 길 → 받는 꼴들. 길은 「.」으로 잇고, 「[]」는 목록의 줄, 「*」는 이름으로 적는 칸(인물 · 장면 · 소품 이름)이다.
칸사전 = {
    # 맨 위
    "틀": _수, "읽는법": _글, "컨셉": _글, "이기는것": _글, "한문장": _글, "가까운사례": _글, "색감": _글, "세트": _글, "렌즈": _목록, "렌즈[]": _수, "end": _수,
    "호흡예외": _글,                                       # 호흡예외 — T36(12-08): 일부러 긴 호흡으로 가는 편의 까닭
    "편": _객체, "편.이름": _글, "편.길이": _수, "편.비율": _글, "편.분야": _글, "편.만든날": (글, 수), "편.경계확인": _글,
    "엔진": _객체, "엔진.그림": _글, "엔진.영상": _글,
    "의뢰": _객체,                                         # PULSE 손님 편(12-19) — tools/PULSE컷표.js 만들기가 쓰고 읽는다. 안의 칸은 그 도구의 것이라 여기서 보지 않는다
    "seq": _목록, "seq[]": _목록,
    # 장면 · 인물 · 소품 표
    "장면": _표, "장면.*": _객체, "장면.*.장소": _글, "장면.*.빛": _글, "장면.*.빛이름": _글이나글들, "장면.*.시간대": _글, "장면.*.기준그림": _글,
    "장면.*.실내": _참거짓, "장면.*.차간격": _글,
    "인물": _표, "인물.*": _객체, "인물.*.묘사": _글, "인물.*.맨얼굴묘사": _글, "인물.*.옷": _글, "인물.*.점": _글, "인물.*.기준그림": _글, "인물.*.키": _글,
    "인물.*.설정": (글, 객체), "인물.*.설정.*": _글, "인물.*.부름": (글들,), "인물.*.실사": _참거짓,   # 실사 — T40(12-14): false면 만화 · 마스코트 · 3D 캐릭터, 적지 않으면 실사
    "소품": _표, "소품.*": _객체, "소품.*.종류": _글, "소품.*.낱말": _글이나글들, "소품.*.색": _글, "소품.*.생김새": _글, "소품.*.기준그림": _글,
    # 사건 · 소리 사건 · 감정흐름
    "사건": _목록, "사건[]": _객체, "사건[].이름": _글, "사건[].넓게": _글, "사건[].감정": _글, "사건[].행동": _글, "사건[].결과": _글, "사건[].목적": _글,
    "사건[].압축": _참거짓, "사건[].감정설계": (글, 목록), "사건[].감정설계[]": (글, 객체), "사건[].감정설계[].감정": _글, "사건[].감정설계[].장치": _글,
    "소리사건": _목록, "소리사건[]": _객체, "소리사건[].이름": _글, "소리사건[].t": _수, "소리사건[].반응": _글, "소리사건[].반응t": _수, "소리사건[].반응번째": _수,
    "소리사건[].소리없음": _참거짓,
    "감정흐름": _객체, "감정흐름.한결": _글,
    **{f"감정흐름.{띠}{칸}": 꼴 for 띠 in "기승전결" for 칸, 꼴 in (("", _객체), (".감정", _글), (".갈래", _글), (".세기", _수))},
    # 글자 · 끝 · 소리 · 최상급
    "글자": _목록, "글자[]": _객체, "글자[].글": _글, "글자[].종류": _글, "글자[].어디": _글, "글자[].컷": _글, "글자[].만드는법": _글, "글자[].시안": _글이나글들, "글자[].시안없음": _글,
    "글자[].크기": _수, "글자[].강조예외": _글,             # 강조예외 — T38(12-08): 말자막 · 노랫말에 색 강조를 일부러 쓰는 까닭
    "끝": _객체, "끝.컷": _글, "끝.가장센그림": _글, "끝.소리한방": _글, "끝.제품보임": _참거짓, "끝.브랜드보임": _참거짓, "끝.로고멈춤초": _수, "끝.로고없음": _글,
    "소리": _객체, "소리.목소리": _글, "소리.열쇠소리": _글, "소리.음악": _글, "소리.첫말초": _수, "소리.초반을끄는것": _글,
    "소리.원고": _목록, "소리.원고[]": (목록, 객체), "소리.원고[].컷": _글, "소리.원고[].글": _글,
    "소리.줄파일": _글, "소리.귀판단": _표, "소리.귀판단.*": _글,   # 마감귀(12-05) — 원고가 없는 편의 줄 파일, 일부러 둔 줄 { 줄 이름: 까닭 }
    "소리.원고시험": _객체, "소리.원고시험.누가": _글, "소리.원고시험.날짜": _글, "소리.원고시험.줄": _목록, "소리.원고시험.줄[]": _객체,
    "소리.원고시험.줄[].글": _글, "소리.원고시험.줄[].판정": _글, "소리.원고시험.줄[].판정들": (글들,), "소리.원고시험.줄[].뜻": _글,
    "최상급": _목록, "최상급[]": _객체, "최상급[].제목": _글, "최상급[].브랜드": _글, "최상급[].해": _수, "최상급[].주소": _글, "최상급[].파일": _글, "최상급[].까닭": _글,
    # 컷 줄
    "detail": _목록, "detail[]": _객체, "detail[].cut": _글,
    "detail[].t": _수, "detail[].dur": _수, "detail[].in": _수, "detail[].out": _수, "detail[].길이": _수,
    "detail[].band": _글, "detail[].line": _글, "detail[].손님제목": _글, "detail[].손님글": _글, "detail[].장면": _글, "detail[].구도": _글, "detail[].카메라": _글, "detail[].연기세기": _글, "detail[].움직임": _글,
    "detail[].넘어옴": _글, "detail[].공간연결": _글, "detail[].소리": _글, "detail[].타당성": _글, "detail[].시늉까닭": _글, "detail[].둘레": (글, 목록), "detail[].둘레[]": _객체, "detail[].둘레[].t": _수, "detail[].둘레[].누가": _글, "detail[].둘레[].무엇": _글,
    "detail[].끝그림까닭": _글, "detail[].감정부위": _글, "detail[].그림단계": _글, "detail[].건너뜀까닭": _글,   # 건너뜀까닭 — T33(12-01)
    "detail[].장컷까닭": _글, "detail[].발성컷": _참거짓, "detail[].직접발성": _참거짓, "detail[].화면밖소리": _참거짓,   # T36 · T37(12-08) — 긴 컷의 까닭 · 화면 속 발성 · 엔진이 직접 내는 목소리 · 화면 속 인물이 내지 않는 소리
    "detail[].쓰임까닭": _글,                              # 쓰임까닭 — T35(12-02): 제품을 실제 쓰는 법과 다르게 보이는 컷의 까닭
    "detail[].감정자리": (글, 거짓),                      # false는 「감정 자리가 아니다」로 읽는다
    "detail[].판": _글, "detail[].같은판": _글,            # 같은판은 까닭을 글로 적는다(true는 밝힌 것이 아니다)
    "detail[].인물": (글들,), "detail[].그림인물": (글들,), "detail[].끝그림인물": (글들,),
    "detail[].실내": _참거짓, "detail[].실외": _참거짓, "detail[].시간건너뜀": _참거짓, "detail[].이어찍기": _참거짓,
    "detail[].연기": _목록, "detail[].연기[]": _객체, "detail[].연기[].t": _수, "detail[].연기[].무엇": _글,
    "detail[].소품": _표, "detail[].소품.*": _글, "detail[].소품행동": _표, "detail[].소품행동.*": _글, "detail[].끝소품": _표, "detail[].끝소품.*": _글,
    "detail[].시작그림": _글이나글들, "detail[].끝그림": _글이나글들, "detail[].참고그림": _글이나글들, "detail[].목소리견본": _글이나글들, "detail[].견본출처": _글,   # 견본출처 — T40(12-14): 육성 · 노래 · 녹음 · 낭독합성
    "detail[].앵글": _객체, "detail[].앵글.크기": _글, "detail[].앵글.높이": _글, "detail[].앵글.방향": _글, "detail[].앵글.렌즈": _수, "detail[].앵글.기법": _글이나글들, "detail[].앵글.까닭": _글,
    "detail[].창": _객체,                                  # 창 안의 값은 아래 창읽기()가 읽는다 — 받은 뒤 검사와 같은 값을 보게 숫자 글을 수로 바꾸지 않는다(참수)
    **{f"detail[].창.{칸}{끝}": 꼴 for 칸 in ("가로", "세로", "배율") for 끝, 꼴 in (("", (참수, 목록)), ("[]", (참수,)))},
}


def _수인가(v):
    if isinstance(v, bool): return False
    if isinstance(v, (int, float)):
        try: return math.isfinite(float(v))
        except OverflowError: return False         # 실수로 옮기지 못하는 아주 큰 정수 — 값 검사의 숫자()가 읽지 못한다
    if isinstance(v, str):
        try: return math.isfinite(float(v.strip()))
        except (ValueError, OverflowError): return False
    return False


def 유한수(v):
    """초처럼 숫자 글도 허용하는 칸의 값. 참거짓, 무한대와 범위 밖 수는 읽지 못한다."""
    return float(v) if _수인가(v) else None


_맞나 = {
    글: lambda v: isinstance(v, str),
    수: _수인가,
    참거짓: lambda v: isinstance(v, bool),
    목록: lambda v: isinstance(v, list),
    객체: lambda v: isinstance(v, dict),
    글들: lambda v: isinstance(v, list) and all(isinstance(x, str) for x in v),
    빈목록: lambda v: isinstance(v, list) and not v,
    거짓: lambda v: v is False,
    참수: lambda v: not isinstance(v, (bool, str)) and _수인가(v),
}


def _수로(v):
    """숫자를 적은 글 → 수(정수로 적었으면 정수)"""
    t = v.strip()
    try: return int(t)
    except ValueError: return float(t)


def _원고줄맞나(v):
    """목록으로 적은 원고 줄 — [컷 이름, (초 …), 원고 글]: 첫 자리와 끝 자리는 글, 가운데는 수"""
    return len(v) >= 2 and isinstance(v[0], str) and isinstance(v[-1], str) and all(_수인가(x) for x in v[1:-1])


def 꼴이름(v):
    """값의 지금 꼴을 사람 말로"""
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return "수"
    if isinstance(v, str): return "글"
    if isinstance(v, list): return "목록"
    if isinstance(v, dict): return "객체"
    return type(v).__name__


def 꼴맞나(v, 꼴들):
    return any(_맞나[k](v) for k in 꼴들)


def 뼈대검사(seq):
    """표의 뼈대 탈 → [(어디, 글)]. 하나라도 있으면 그 표에는 값 검사를 돌리지 않는다(컷 줄을 읽을 수 없거나 어느 틀인지 모른다). 옛 틀 표도 본다."""
    if not isinstance(seq, dict):
        return [("표", f"컷표가 객체({{ … }})가 아니다 — 지금은 {꼴이름(seq)}이다. 표를 읽을 수 없어 검사를 돌리지 않았다")]
    틀 = seq.get("틀")
    if 틀 is not None and not _수인가(틀):          # 틀이 2가 아니면 옛 틀로 읽혀 틀 2 검사가 통째로 빠진다 — 수가 아닌 값은 그 길로 보내지 않는다
        return [("표", f"「틀」은 수로 적는다(틀 2 표는 2) — 지금은 {꼴이름(틀)}이다. 어느 틀의 표인지 알 수 없어 검사를 돌리지 않았다")]
    det = seq.get("detail")
    if det is None: return []
    if not isinstance(det, list):
        return [("표", f"「detail」은 컷을 한 줄씩 적는 목록이다 — 지금은 {꼴이름(det)}이다. 컷 줄을 읽을 수 없어 검사를 돌리지 않았다")]
    out = []
    for i, d in enumerate(det):
        if not isinstance(d, dict):
            out.append(("표", f"detail {i + 1}번째 줄이 객체({{\"cut\": …}})가 아니다 — 지금은 {꼴이름(d)}이다")); continue
        cut = d.get("cut")
        if not isinstance(cut, str) or not cut.strip():
            out.append(("표", f"detail {i + 1}번째 줄의 「cut」(컷 이름)이 {'비었다' if cut is None or isinstance(cut, str) else f'글이 아니다 — 지금은 {꼴이름(cut)}이다'}"))
    if out: out.append(("표", "컷 줄을 읽을 수 없어 나머지 검사를 돌리지 않았다 — 위 줄을 고친 뒤 다시 돌린다"))
    return out


_줄, _별 = object(), object()          # 사전 길의 낱: 목록의 줄 · 이름으로 적는 칸


def _풀기(길글):
    """칸 사전의 길 글 → 낱의 튜플("detail[].연기[].t" → ("detail", 줄, "연기", 줄, "t")). 표의 열쇠에 「.」 · 「[]」 · 「*」가 들어 있어도 사전 길과 섞이지 않게 튜플로 견준다."""
    out = []
    for 낱 in 길글.split("."):
        n = 0
        while 낱.endswith("[]"): 낱 = 낱[:-2]; n += 1
        out.append(_별 if 낱 == "*" else 낱); out += [_줄] * n
    return tuple(out)


_사전 = {_풀기(길글): (길글, 꼴들) for 길글, 꼴들 in 칸사전.items()}

def _검사범위(*칸):
    """특정 항목이 읽는 칸, 그 상위 그릇과 하위 칸의 사전 경로."""
    대상 = tuple(map(_풀기, 칸))
    return {길 for 길 in _사전 if any(길[:len(k)] == k or k[:len(길)] == 길 for k in 대상)}


얼굴검사범위 = _검사범위("편.비율", "편.만든날", "사건[].감정", "사건[].압축", "인물.*.부름", "detail[].cut",
                     "detail[].인물", "detail[].그림인물", "detail[].끝그림인물", "detail[].창", "detail[].판",
                     "detail[].시작그림", "detail[].감정자리", "detail[].감정부위")
무리검사범위 = _검사범위("detail[].둘레", "detail[].구도", "detail[].카메라", "detail[].연기[].무엇")


def _자식(사전길, k):
    """사전 길(튜플)에서 열쇠나 줄 번호 하나를 더 간 길 | None(사전에 없는 칸)"""
    if isinstance(k, int): 자식 = 사전길 + (_줄,)
    else:
        자식 = 사전길 + (k,)
        if 자식 not in _사전: 자식 = 사전길 + (_별,)
    return 자식 if 자식 in _사전 else None


def 사전길찾기(길):
    """표 안의 길(열쇠와 줄 번호의 차례) → 칸 사전의 길 글 | None(사전에 없는 칸). 이름으로 적는 칸(인물 · 장면 · 소품 이름)은 「*」로 읽는다."""
    사전길 = ()
    for k in 길:
        사전길 = _자식(사전길, k)
        if 사전길 is None: return None
    return _사전[사전길][0] if 사전길 else None


def _어디(길, 값들):
    """걸림 줄의 자리 이름과 그 안의 칸 길 — 컷 줄은 컷 이름, 이름 표는 「장면 <이름>」, 그 밖은 표 · 끝 · 소리 · 글자. 값들[n]은 길[:n]까지 따라간 값이다."""
    머리 = 길[0]
    if 머리 == "detail" and len(길) > 1:
        cut = 값들[2].get("cut") if isinstance(값들[2], dict) else None
        return (cut if isinstance(cut, str) and cut.strip() else f"#{길[1] + 1}"), 길[2:]
    if 머리 in ("장면", "인물", "소품") and len(길) > 1: return f"{머리} {길[1]}", 길[2:]
    if 머리 == "사건" and len(길) > 1:
        이름 = 값들[2].get("이름") if isinstance(값들[2], dict) else None
        return f"사건 {이름 if isinstance(이름, str) and 이름.strip() else 길[1] + 1}", 길[2:]
    if 머리 in ("끝", "소리") and len(길) > 1: return 머리, 길[1:]
    if 머리 == "글자": return "글자", 길
    if 머리 == "소리사건": return "소리", 길
    return "표", 길


def _칸글(조각):
    out = ""
    for k in 조각:
        if isinstance(k, int): out += f" {k + 1}번째 줄"
        else: out += ("." if out else "") + str(k)
    return out.strip() or "이 줄"


_원고줄길 = _풀기("소리.원고[]")


def 꼴검사(seq, 비움=False, 범위=None, 얼굴오류=None):
    """칸 사전에 있는 칸의 꼴이 틀린 곳 → [(어디, 글)]. 뼈대검사()가 빈 표에만 부른다.
    비움=True면 값 검사가 읽을 표로 고친다 — 꼴이 틀린 칸은 지우고(목록의 줄은 뺀다), 이름 목록은 글인 이름만 남기고, null인 칸은 열쇠를 지우고, 숫자를 적은 글은 수로 바꾼다."""
    out, 지울것, 바꿀것 = [], [], []

    def 걷기(값, 사전길, 길, 값들):
        if isinstance(값, dict): 줄들 = [(k, v) for k, v in list(값.items()) if isinstance(k, str)]
        elif isinstance(값, list): 줄들 = list(enumerate(값))
        else: return
        for k, v in 줄들:
            자식 = _자식(사전길, k)
            if 자식 is not None and (범위 is None or 자식 in 범위):
                한칸(값, k, v, 자식, 길 + (k,), 값들 + (v,))

    def 한칸(그릇, 열쇠, v, 사전길, 길, 값들):
        if v is None and not isinstance(열쇠, int):      # null은 칸이 없는 것과 같다 — 넘길 때 열쇠도 지운다
            지울것.append((그릇, 열쇠)); return
        꼴들 = _사전[사전길][1]
        if not 꼴맞나(v, 꼴들):
            if 얼굴오류 is not None and 사전길 in 얼굴검사범위 and 길[0] == "detail" and len(길) >= 3:
                얼굴오류.setdefault(id(값들[2]), set()).add(길[2])
            어디, 조각 = _어디(길, 값들)
            이름목록 = isinstance(v, list) and 글들 in 꼴들 and 목록 not in 꼴들
            남는 = [x for x in v if isinstance(x, str)] if 이름목록 else []
            덧 = " — 글이 아닌 것이 들어 있다" if 이름목록 else ""
            끝말 = "글이 아닌 것은 빼고 읽는다" if 남는 else "꼴이 틀린 칸은 빈칸으로 읽는다"
            out.append((어디, f"「{_칸글(조각)}」 칸은 {' 또는 '.join(꼴들)} 꼴로 적는다 — 지금은 {꼴이름(v)}이다{덧}. {끝말}"))
            if 남는: 바꿀것.append((그릇, 열쇠, 남는))      # 글인 이름은 남긴다 — 그 컷이 사람 컷이라는 사실을 지우지 않는다
            else: 지울것.append((그릇, 열쇠))
            return
        if 사전길 == _원고줄길 and isinstance(v, list) and not _원고줄맞나(v):
            어디, 조각 = _어디(길, 값들)
            out.append((어디, f"「{_칸글(조각)}」은 [컷 이름, 초, 원고 글] 차례로 적는다 — 컷 이름과 원고 글은 글, 가운데는 수다. 꼴이 틀린 줄은 빼고 읽는다"))
            지울것.append((그릇, 열쇠))
            return
        if isinstance(v, str) and 수 in 꼴들 and 글 not in 꼴들: 바꿀것.append((그릇, 열쇠, _수로(v)))      # 숫자를 적은 글 — 값 검사가 수로 견주게
        걷기(v, 사전길, 길, 값들)

    걷기(seq, (), (), (seq,))
    if 비움:
        for 그릇, 열쇠, 새값 in 바꿀것: 그릇[열쇠] = 새값          # 줄 번호가 밀리기 전에 먼저 바꾼다
        for 그릇, 열쇠 in reversed(지울것):          # 뒤에서부터 — 목록의 줄 번호가 밀리지 않게
            if isinstance(그릇, dict): 그릇.pop(열쇠, None)
            elif isinstance(그릇, list) and 열쇠 < len(그릇): del 그릇[열쇠]
    return out



# ───────── 읽은 표 — 네 도구가 컷표의 헷갈린 값을 한 곳에서 받는다(2026-11-29 · 설계 검토의 둘째 변경) ─────────
# 왜: 사람 · 시작 그림 · 창 · 토막을 도구마다 따로 흉내 내 읽어, 같은 컷표에서 재는 그림(T28) · 검수자가 보는 그림(영상관문판) · 굽는 그림(꾸러미만들기)이 갈렸다
#   (11-20 GPT 검수의 T28 · T29 지적 일곱 — 빈 「시작그림」 칸, 토막마다 다른 그림, 「그림인물」에만 있는 사람, 자르지 않는 창, 경로만 다른 같은 그림 …).
#   같은 함수를 넷이 불러도 줄과 폴더를 달리 넘기면 답이 갈리므로, 편 폴더와 그림 폴더를 한 번만 받아 연 「읽은 표」에서 받는다.
# 정의
#   판(줄)       「판」이 비지 않은 글이면 그 값에서 다시 낸 꼬리(__n)를 뗀 것, 아니면 컷 이름. 판파일(줄)은 꼬리를 떼지 않은 받은 파일 이름이다.
#   판주인(판)   그 판을 쓰는 컷 가운데 이름이 판과 같은 컷, 없으면 표에서 맨 앞 컷.
#   사람(줄, 어느) 「컷」은 인물 ∪ 그림인물 ∪ 끝그림인물. 「시작」은 그림인물이 목록이면 그것(빈 목록은 사람 없음), 아니면 인물. 「끝」도 같다.
#                칸이 목록이 아니게 깨졌으면 None(모름)이다 — 부르는 쪽은 모름을 사람 있음으로 읽는다.
#   콘티그림(컷, 판) 그 컷에서 그 판을 쓰는 줄들의 비지 않은 「시작그림」 첫 장(~는 홈 폴더, 상대 경로는 편 폴더 기준). 적힌 파일이 없으면 다른 그림으로 넘어가지 않는다.
#                칸이 비면 그림 폴더의 <컷>, 파일 이름으로 바꾼 컷, <컷>_… · <컷>-… 가운데 가장 새 판 차례.
#   구울그림(판) 판 주인 컷의 그 판 콘티 그림. 「어디서」가 「칸」일 때만 구울 수 있다(꾸러미만들기 — _판.json 덮음은 꾸러미만들기만 얹는다).
#   창(줄)       None(창 없음) · 읽은 창 · 못 읽은 까닭(글). 창크기()는 받은 뒤 검사의 crop과 T28의 자를 상자가 같이 쓴다.
#   토막         같은 컷 이름의 줄들. 「C2#2」는 C2의 둘째 토막이고, 번호 읽기는 가리킨토막() 한 곳이다.
# 불변식(불변식() — 컷연속성검사가 「틀」 항목으로 낸다)
#   「그림인물」 · 「끝그림인물」 ⊆ 「인물」 — 「인물」은 그 판에 한 번이라도 보이는 사람 모두다.
#   같은 컷 이름이고 같은 판인 줄들의 비지 않은 「시작그림」 첫 장은 같은 그림이다(빈 줄은 물려받는다). 다른 컷의 판을 나눠 쓰는 컷(같은판)은 제 콘티 그림을 따로 적어도 된다.
#   불변식이 깨진 표에서도 답은 낸다 — 사람은 합집합, 콘티 그림은 표 순서로 맨 앞 값이다.

그림확장자 = (".png", ".jpg", ".jpeg", ".webp")
class 그림(namedtuple("그림", "경로 어디서 탈 글 사본", defaults=(None,))):
    """경로는 선택한 원본이다. 관문이 바이트를 보존했을 때만 사본을 검사한다."""
    __slots__ = ()

    @property
    def 검사경로(self):
        return self.사본 or self.경로


없는그림 = 그림(None, None, None, None)


편날짜멈춤 = {"마케팅", "docs", ".tmp", "tools"}   # 편 폴더를 찾아 올라가다 멈추는 폴더 — 그 위의 날짜는 편의 날짜가 아니다


def _달력날짜유효(y, m, d):
    try:
        from datetime import date
        date(int(y), int(m), int(d))
        return True
    except ValueError:
        return False


def 편날짜(seq, 폴더=None):
    """컷표의 편 날짜(YYYYMMDD) — 가까운 것이 이긴다: 컷표가 든 폴더 이름 끝의 _YYYYMMDD, 그다음 「편.만든날」(YYYY-MM-DD · YYYYMMDD · YYYY.MM.DD, 유효 달력 날짜만),
    그다음 위로 올라가며 처음 만나는 폴더 이름의 날짜. 못 읽으면 None. 윗폴더는 층수를 묻지 않는다(11-30 — 세 층 제한은 편 폴더 아래 깊이 둔 컷표의 날짜를 놓쳤다).
    옛 날짜 폴더 아래 만든 새 편은 「만든날」이 먼저다(설계 검토 11-30 지침 9). 마케팅 · docs · .tmp · tools 폴더, .git이 든 저장소 뿌리, 드라이브 뿌리에서 멈춘다."""
    d = Path(폴더) if 폴더 is not None else None
    if d is not None and d.name not in 편날짜멈춤:
        m = re.search(r"_(\d{4})(\d{2})(\d{2})$", d.name)
        if m and _달력날짜유효(*m.groups()): return "".join(m.groups())
    편 = seq.get("편") if isinstance(seq, dict) and isinstance(seq.get("편"), dict) else {}
    m = re.fullmatch(r"\s*(\d{4})[-./]?(\d{2})[-./]?(\d{2})\s*", str(편.get("만든날") or ""))
    if m and _달력날짜유효(*m.groups()): return "".join(m.groups())
    while d is not None:
        if d.name in 편날짜멈춤 or (d / ".git").exists(): break
        m = re.search(r"_(\d{4})(\d{2})(\d{2})$", d.name)
        if m and _달력날짜유효(*m.groups()): return "".join(m.groups())
        if d.parent == d: break
        d = d.parent
    return None


def 감정누구(글):
    """「감정자리」 글의 누구 — 줄표(— · –, 빈칸을 둔 -) 앞의 이름들 → [이름, …] | None(글이 아니거나 줄표가 없거나 이름을 못 읽음).
    「수아 — 놀람」 → [수아], 「출사동이 · 출사둥이 — 궁금」 → [출사동이, 출사둥이], 「이랑 및 지우 — …」 → [이랑, 지우].
    이름은 · , / &와 앞뒤에 빈칸을 둔 「및 · 와 · 과 · 하고」로만 가른다 — 이름에 붙은 토씨(「솔롱고와 지우」)는 떼지 않는다(「이랑」 같은 이름이 잘린다 · 영상남은넷b GA6).
    그래서 빈칸이 남은 말(「솔롱고와 지우」 · 「두 사람」)이나 「모두」 같은 묶음 말이 있으면 누구인지 모른다(None · 11-30)."""
    if not isinstance(글, str): return None
    m = re.match(r"\s*(.+?)\s*(?:[—–]|\s-\s)", 글)
    if not m: return None
    이름들 = [x.strip() for x in re.split(r"\s*[·,/&]\s*|\s+(?:및|와|과|하고)\s+", m.group(1)) if x.strip()]
    if not 이름들 or any(len(x) > 20 or re.search(r"\s", x) or x in 묶음말 for x in 이름들): return None
    return 이름들


묶음말 = {"둘", "모두", "다", "가족", "우리", "사람들", "아이들", "일행", "모두들", "셋", "넷"}   # 「감정자리」 줄표 앞에 오지만 이름이 아닌 말


def 부름들(인물들, 사람):
    """인물 표 그 배역 줄의 「부름」 — 「감정자리」에서 그 배역을 부르는 이름들(아빠늙음 줄의 "부름": ["아빠"])"""
    v = 인물들.get(사람) if isinstance(인물들, dict) else None
    f = v.get("부름") if isinstance(v, dict) else None
    return [x.strip() for x in (f if isinstance(f, list) else []) if isinstance(x, str) and x.strip()]


def 같은사람(이름, 사람, 인물들=None):
    """「감정자리」의 이름과 「인물」 칸의 배역 이름이 같은 사람인가 — 이름이 배역 이름과 같거나, 인물 표 그 배역 줄의 「부름」에 있다.
    누가 누구인지는 만든 사람이 「부름」에 적는다 — 앞부분 맞춤(「수」 → 수아)과 설정 글 읽기는 편마다 꼴이 달라 짐작이 틀렸다(설계 검토 11-30 「영상남은넷」 B3)."""
    if not (isinstance(이름, str) and isinstance(사람, str) and 이름): return False
    return 사람 == 이름 or 이름 in 부름들(인물들, 사람)


def 아는이름(이름, 인물들=None):
    """인물 표의 배역 이름이거나 어느 배역의 「부름」에 있는 이름인가"""
    표 = 인물들 if isinstance(인물들, dict) else {}
    return 이름 in 표 or any(이름 in 부름들(표, x) for x in 표)


def 없는누구(누구, 사람들, 인물들=None):
    """누구(감정누구) 가운데 사람들(배역 이름 목록) 누구와도 같은 사람이 아닌 이름들"""
    return [n for n in (누구 or []) if not any(같은사람(n, x, 인물들) for x in (사람들 or []))]


def 파일이름(이름):
    """컷 이름을 파일 이름에 쓸 수 있게(윈도에서 못 쓰는 글자 · 빈칸 → _) — 관문 판 도구가 그림 · 판 이름을 짓는 셈과 같다"""
    return re.sub(r'[\\/:*?"<>|\s]', "_", str(이름))


def 그림글들(줄, 칸="시작그림"):
    """컷 줄의 그림 칸(글 하나 · 목록) → 비지 않은 글 목록(앞뒤 빈칸은 뗀다)"""
    v = 줄.get(칸) if isinstance(줄, dict) else None
    if isinstance(v, str): v = [v]
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def 그림경로(글, 편=None):
    """칸에 적힌 그림 글 → Path. ~는 홈 폴더, 절대 경로는 그대로, 상대 경로는 편 폴더 기준 — 편을 모르는 상대 경로는 None."""
    q = Path(os.path.expanduser(str(글).strip()))
    if q.is_absolute(): return q
    return Path(편) / q if 편 is not None else None


def 파일지문(p):
    """파일 내용의 sha1(못 읽으면 None) — 이름이 달라도 같은 그림인지 본다"""
    try:
        h = hashlib.sha1()
        with open(p, "rb") as f:
            for 덩이 in iter(lambda: f.read(1 << 20), b""): h.update(덩이)
        return h.hexdigest()
    except OSError:
        return None


def 그림열쇠(글, 편=None):
    """칸에 적힌 그림 글 → 두 그림이 같은지 견줄 열쇠. 읽을 수 있는 파일이면 내용 지문, 아니면 풀어 쓴 경로,
    편을 모르는 상대 경로는 역슬래시 · 앞의 ./ · 대소문자만 맞춘 글이다(그때는 같은 그림이어도 다르게 볼 수 있다 — 걸림 쪽으로 기운다)."""
    p = 그림경로(글, 편)
    지문 = 파일지문(p) if p is not None and p.is_file() else None
    return ("지문", 지문) if 지문 else 그림표기열쇠(글, 편)


def 그림표기열쇠(글, 편):
    p = 그림경로(글, 편)
    if p is not None: return ("경로", os.path.normcase(os.path.abspath(str(p))))
    return ("글", re.sub(r"^(?:\./)+", "", str(글).strip().replace("\\", "/")).lower())


def _원본경로글(표기):
    """Windows의 대소문자 구분 폴더에서도 다른 이름이 하나의 Path 캐시 키로 합쳐지지 않게 한다."""
    경로 = Path(표기)
    try:
        return str(경로.resolve())
    except (OSError, ValueError, RuntimeError):
        return str(경로.absolute())


def 폴더그림(곳, 컷):
    """그림 폴더에서 컷의 그림 → 그림. <컷>.png|jpg|jpeg|webp(컷 이름 그대로 · 파일 이름으로 바꾼 것), 없으면 <컷>_… · <컷>-… 가운데 가장 새 판."""
    if not 곳: return 없는그림
    곳 = Path(곳)
    if not 곳.is_dir(): return 없는그림
    이름 = 파일이름(컷)
    for e in 그림확장자:
        for 후보 in (곳 / f"{컷}{e}", 곳 / f"{이름}{e}"):
            if 후보.is_file(): return 그림(후보, "폴더", None, 후보.name)
    판들 = sorted([x for x in 곳.iterdir() if x.suffix.lower() in 그림확장자 and x.is_file() and re.match(rf"^{re.escape(이름)}[_\-].+", x.stem)],
                key=lambda x: (x.stat().st_mtime_ns, x.name))
    if 판들:
        return 그림(판들[-1], "새판", f"{컷}: 정확한 이름(<컷>.png|jpg)이 없어 가장 새 판 {판들[-1].name}을 씀 — {len(판들)}판", 판들[-1].name)
    return 없는그림


def 판파일(줄):
    """컷 줄이 쓰는 받은 파일 이름(확장자 없이) — 「판」이 비지 않은 글이면 그 값(대안 판 C2b · 다시 낸 파일 C1__2), 아니면 컷 이름"""
    if not isinstance(줄, dict): return ""
    v = 줄.get("판")
    return v.strip() if isinstance(v, str) and v.strip() else str(줄.get("cut"))


def 판기준이름(이름):
    """받은 파일 이름 → 판 id(다시 낸 파일의 꼬리 __2를 뗀다)"""
    return re.sub(r"__\d+$", "", str(이름).strip())


def 판(줄):
    """컷 줄의 판 id — 판파일()에서 다시 낸 꼬리를 뗀 것"""
    return 판기준이름(판파일(줄))


_사람칸 = ("인물", "그림인물", "끝그림인물")


def _이름들(v):
    return list(dict.fromkeys(x.strip() for x in v if isinstance(x, str) and x.strip()))


def _사람칸값(줄, 칸):
    """한 사람 칸 → 이름 목록(칸이 없으면 []) | None(목록이 아니게 깨짐)"""
    v = 줄.get(칸)
    if v is None: return []
    return _이름들(v) if isinstance(v, list) else None


def 한화면에여럿(줄):
    """T27의 한 화면은 영상, 시작 그림, 끝 그림 각각이다. 서로 다른 화면의 한 명씩은 합산하지 않는다."""
    return any(len(_사람칸값(줄, 칸) or []) >= 2 for 칸 in _사람칸)


def 사람(줄, 어느="컷"):
    """컷 줄에 나오는 사람 → 이름 목록 | None(모름 — 칸이 깨졌다. 부르는 쪽은 사람 있음으로 읽는다).
    어느: 「컷」(그 판에 보이는 사람 모두 — 인물 ∪ 그림인물 ∪ 끝그림인물) · 「시작」(시작 그림) · 「끝」(끝 그림)."""
    if not isinstance(줄, dict): return None
    if 어느 == "컷":
        out = []
        for 칸 in _사람칸:
            v = _사람칸값(줄, 칸)
            if v is None: return None
            out += [x for x in v if x not in out]
        return out
    칸 = {"시작": "그림인물", "끝": "끝그림인물"}[어느]
    v = 줄.get(칸)
    if isinstance(v, list): return _이름들(v)          # 빈 목록은 「그 그림에 사람이 없다」
    if v is not None: return None
    return _사람칸값(줄, "인물")


def 사람있음(줄, 어느="컷"):
    """그 줄(그림)에 사람이 나오나 — 모름(깨진 칸)은 나오는 것으로 본다"""
    v = 사람(줄, 어느)
    return v is None or bool(v)


# T31의 무리 컷을 표 검사와 받은 영상 실측이 같은 기준으로 고른다.
_무리_한 = re.compile(r"(?:군단|군중|관중|인파|대열|행렬|군대|병사들|구경꾼|행인들|사람들|손님들|관객|새\s?떼|떼를 지어|떼로|(?:한|큰|작은|사람|천사|악마|짐승|새)\s?무리"
                    r"|무리(?:가|를|의|는|들|\s속)|수(?:십|백|천|만)(?:만)?\s*(?:명|마리))(?![이은도가는]?\s*(?:없|하나 없|사라|떠나|떠난|빠지|빠진))")   # 「사람들이 없다」 · 「무리가 없다」는 무리가 아니다
_무리_영 = re.compile(r"\b(?:crowds?|arm(?:y|ies)|hordes?|swarms?|flocks?|legions?|throngs?|multitudes?|spectators|onlookers|passers-?by|soldiers"
                    r"|(?:hundreds|thousands|millions|dozens) of (?:\w+\s+){0,2}?(?:people|men|women|figures|soldiers|warriors|fans|birds|creatures|riders|horses"
                    r"|angels|demons|bodies|shoppers|students|villagers|citizens|pilgrims|workers))\b", re.I)
_무리부정_영 = re.compile(r"\b(?:no|without|zero|empty of|free of)\s+(?:(?:a|an|the|any)\s+)?$", re.I)   # 바로 앞의 부정만 — 「without crowds」 · 「no spectators」


def 둘레없음(v):
    """「둘레」: "없음: <까닭>" — 무리 낱말이 걸렸지만 무리가 없는 컷. 까닭이 비면 풀리지 않는다(「없음」은 받은 뒤 실측도 끈다)"""
    return isinstance(v, str) and re.fullmatch(r"\s*없음\s*[:：]\s*\S.*", v, re.S) is not None


def 무리낱말있음(글):
    """글에 무리 낱말이 있나 — 한국어는 뒤의 부정(「사람들이 없다」), 영어는 바로 앞의 부정(「without crowds」)을 뺀다"""
    글 = str(글 or "")
    if _무리_한.search(글): return True
    return any(not _무리부정_영.search(글[max(0, m.start() - 30):m.start()]) for m in _무리_영.finditer(글))


def _무리낱말(d):
    연기 = d.get("연기") if isinstance(d.get("연기"), list) else []
    글 = " ".join(str(d.get(k) or "") for k in ("구도", "카메라")) + " " + " ".join(str(b.get("무엇") or "") for b in 연기 if isinstance(b, dict))
    return 무리낱말있음(글)


def 무리컷(d):
    """컷 줄이 둘레에 무리가 있는 컷인가(T31) — 「둘레」가 「없음: …」이면 아니고, 박자 표 · 글이면 그렇고, 비었으면 무리 낱말로 가른다"""
    if not isinstance(d, dict): return False
    v = d.get("둘레")
    if 둘레없음(v): return False
    if (isinstance(v, list) and v) or (isinstance(v, str) and v.strip()): return True
    return _무리낱말(d)


def 창읽기(v):
    """컷 줄의 「창」 → {"가로": [처음, 끝], "세로": [처음, 끝], "배율": 수} | None(칸 없음) | 글(읽지 못한 까닭).
    가로 · 세로는 창 가운데가 판의 어디인가(0~1, 하나면 컷 내내 그 자리, [처음, 끝]이면 쓰는 구간 동안 곧게 옮김 — 빠진 쪽은 0.5).
    배율은 편 비율의 가장 큰 창보다 몇 배 가까운가(1 이상, [처음, 끝]이면 작은 값 — 보이는 것을 다 담는 넓은 창)."""
    if v is None:
        return None
    if isinstance(v, dict):
        # 칸 사전에서 null은 생략한 칸이다. 원본을 받는 받은 뒤 실측에도 같은 기본값을 적용한다.
        v = {k: x for k, x in v.items() if x is not None or k not in ("가로", "세로", "배율")}
    if not isinstance(v, dict) or not v:
        return "{\"세로\": 0.62}처럼 적는 사전이 아니다"
    모르는 = [k for k in v if k not in ("가로", "세로", "배율")]
    if 모르는:
        return f"모르는 칸 {' · '.join(map(str, 모르는))}(가로 · 세로 · 배율만 읽는다)"
    수값 = _맞나[참수]
    out = {}
    for 쪽 in ("가로", "세로"):
        x = v.get(쪽, 0.5)
        x = [x, x] if 수값(x) else x
        if not (isinstance(x, list) and len(x) == 2 and all(수값(t) and 0 <= t <= 1 for t in x)):
            return f"「{쪽}」는 0~1 사이 수 하나나 [처음, 끝]이다"
        out[쪽] = [float(x[0]), float(x[1])]
    배 = v.get("배율", 1)
    배 = [배, 배] if 수값(배) else 배
    if not (isinstance(배, list) and len(배) == 2 and all(수값(t) and t >= 1 for t in 배)):
        return "「배율」은 1 이상 수 하나나 [처음, 끝]이다"
    out["배율"] = float(min(배))
    out["배율들"] = [float(배[0]), float(배[1])]   # 처음 · 끝 — 다가가는 창(줌)은 자리가 고정이어도 고정 창이 아니다(창고정)
    return out


def 편비율값(글):
    """편.비율 글 → 가로 / 세로 몫 | None — 「3.8:1(2000×550)」처럼 소수 · 덧붙인 글이 있어도 읽는다(a:b가 먼저, 없으면 가로×세로)"""
    s = str(글 or "")
    m = re.search(r"(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)", s) or re.search(r"(\d+)\s*[×xX]\s*(\d+)", s)
    if not m or not float(m.group(2)):
        return None
    v = float(m.group(1)) / float(m.group(2))
    return v if math.isfinite(v) and v > 0 else None


def 창크기(창, 판가로, 판세로, 편몫):
    """읽은 창 → (자른 가로, 자른 세로) px. 판에 들어가는 편 비율의 가장 큰 창을 배율로 나눈 것이다(짝수로 내림 · 16px 아래로는 줄이지 않는다).
    받은 뒤 검사의 crop · 둘레 재기와 T28의 자를 상자가 이 셈 하나를 쓴다."""
    if 편몫 >= 판가로 / 판세로:
        cw, ch = 판가로, 판가로 / 편몫
    else:
        cw, ch = 판세로 * 편몫, 판세로
    return min(판가로, max(16, int(cw / 창["배율"]) // 2 * 2)), min(판세로, max(16, int(ch / 창["배율"]) // 2 * 2))


def 창자리(c, 전체, 크기, k=0.0):
    """창 가운데 [처음, 끝] → 쓰는 구간의 k(0~1) 자리에서 자를 왼쪽(위) 끝 px — 판 밖으로 나가지 않게 자르고 짝수 px로 내린다.
    FFmpeg crop은 YUV 4:2:0 판의 시작점을 색차 칸(2px)에 맞춰 내리므로, 짝수로 내려 적어야 T28이 재는 상자와 실제로 잘린 화면이 같다(11-29 GPT 검수 GA4)."""
    v = min(max((c[0] + (c[1] - c[0]) * k) * 전체 - 크기 / 2, 0), 전체 - 크기)
    return int(v) // 2 * 2


def 창상자(창, 판가로, 판세로, 편몫, k=0.0):
    """읽은 창 → 쓰는 구간의 k 자리에서 자를 상자 (x, y, 가로, 세로) px"""
    cw, ch = 창크기(창, 판가로, 판세로, 편몫)
    return 창자리(창["가로"], 판가로, cw, k), 창자리(창["세로"], 판세로, ch, k), cw, ch


def 창고정(창):
    """읽은 창의 자리와 배율이 쓰는 구간 내내 같은가(처음 = 끝) — 다가가는 창(배율 [1, 2])은 고정이 아니다"""
    배율들 = 창.get("배율들") or [창["배율"], 창["배율"]]
    return 창["가로"][0] == 창["가로"][1] and 창["세로"][0] == 창["세로"][1] and 배율들[0] == 배율들[1]


def 열기(seq, 편=None, 그림폴더=None):
    """컷표 → 읽은 표. 편은 컷표가 든 폴더, 그림폴더는 시작그림 칸이 비었을 때 찾을 폴더다(기본값 <편>/정지).
    값 검사는 폴더를 따로 받지 않고 이 표에서 받는다."""
    return 읽은표(seq, 편, 그림폴더)


class 읽은표:
    def __init__(self, seq, 편=None, 그림폴더=None):
        self.seq = seq if isinstance(seq, dict) else {}
        self.얼굴오류 = None
        self.편 = Path(편) if 편 is not None else None
        self.그림폴더 = Path(그림폴더).resolve() if 그림폴더 else (self.편 / "정지" if self.편 is not None else None)
        det = self.seq.get("detail")
        self.줄들 = [d for d in det if isinstance(d, dict) and isinstance(d.get("cut"), str) and d.get("cut").strip()] if isinstance(det, list) else []
        self._토막 = {}
        for d in self.줄들: self._토막.setdefault(d.get("cut"), []).append(d)
        self.컷들 = list(self._토막)
        self._몇째 = {id(d): n for 줄들 in self._토막.values() for n, d in enumerate(줄들, 1)}
        self._주인 = {}
        for c in self.컷들:
            for d in self._토막[c]:
                쓴 = self._주인.setdefault(판(d), [])
                if c not in 쓴: 쓴.append(c)
        self._콘티 = {}
        self._토막그림열쇠 = {}
        self._끝까닭 = {}
        self._관문끝그림 = {}
        self._관문끝지문 = {}
        self._원본경로 = cache(_원본경로글)
        self._끝파일지문 = {}
        self.편날짜 = 편날짜(self.seq, self.편)
        편표 = self.seq.get("편") if isinstance(self.seq.get("편"), dict) else {}
        self.편몫 = 편비율값(편표.get("비율")) if isinstance(편표.get("비율"), str) else None

    # 토막
    def 토막(self, 컷):
        return list(self._토막.get(컷) or [])

    def 몇째(self, 줄):
        """그 줄이 그 컷의 몇째 토막인가(1부터) — 표에 없는 줄이면 None"""
        return self._몇째.get(id(줄))

    def 얼굴칸오류(self, 줄):
        """얼굴 판정이 읽을 칸의 꼴 오류. 정제 전의 오류도 보존해 잘못 쓴 창이나 인물 칸을 생략으로 오인하지 않는다."""
        if self.얼굴오류 is None:
            self.얼굴오류 = {}
            꼴검사(self.seq, 범위=얼굴검사범위, 얼굴오류=self.얼굴오류)
        오류 = set(self.얼굴오류.get(id(줄), ()))
        컷, 판값 = 줄.get("cut"), 판(줄)
        콘티줄 = self.콘티줄(컷, 판값)
        오류.update({"인물", "그림인물"} & self.얼굴오류.get(id(콘티줄), set()))
        for d in self._토막.get(컷, ()):
            if 판(d) == 판값:
                오류.update({"판", "시작그림"} & self.얼굴오류.get(id(d), set()))
        return sorted(오류)

    def 가리킨토막(self, 글):
        """「C2」 · 「C2#2」 → (컷, 몇째, 줄 | None, 탈 | None). 「C2」는 첫 토막이다. 번호가 1부터 세는 정수가 아니거나 그 토막이 없으면 줄은 None이고 탈에 까닭."""
        s = str(글).strip(); 이름, 샵, 번 = s.partition("#"); 이름 = 이름.strip()
        n = 1
        if 샵:
            번 = 번.strip()
            if not (번.isascii() and 번.isdigit()) or int(번) < 1:
                return 이름, None, None, f"「{s}」의 토막 번호는 1부터 세는 정수다(「{이름}#2」는 둘째 토막)"
            n = int(번)
        줄들 = self._토막.get(이름) or []
        if not 줄들: return 이름, n, None, f"컷 {이름}이 컷표에 없다"
        if n > len(줄들): return 이름, n, None, f"컷 {이름}은 토막이 {len(줄들)}개다 — {n}번째 토막이 없다"
        return 이름, n, 줄들[n - 1], None

    # 판
    판 = staticmethod(판)
    판파일 = staticmethod(판파일)

    def 판주인(self, 판값):
        """그 판을 쓰는 컷 가운데 이름이 판과 같은 컷, 없으면 표에서 맨 앞 컷 | None(그 판을 쓰는 컷이 없다)"""
        쓰는 = self._주인.get(판값) or []
        return 판값 if 판값 in 쓰는 else (쓰는[0] if 쓰는 else None)

    # 사람
    사람 = staticmethod(사람)
    사람있음 = staticmethod(사람있음)
    한화면에여럿 = staticmethod(한화면에여럿)

    # 그림
    def 관문그림받기(self, 컷표):
        """굽기 전 관문이 실제로 연 판은 그 실행의 바이트로 고정한다. 못 연 판도 다시 찾지 않는다."""
        for 컷, 판들 in 컷표.items():
            for 판값, g in 판들.items():
                사본 = Path(g["사본"]) if g["사본"] else None
                self._콘티[컷, 판값] = 그림(Path(g["경로"]) if 사본 and g["경로"] else None,
                                            g["어디서"], g["탈"], g["글"], 사본)
                self._토막그림열쇠[컷, 판값] = {v: tuple(k) for v, k in g.get("칸열쇠", {}).items()}
                if "끝그림비교" in g:
                    self._관문끝지문[판값] = g["끝그림비교"]
                    self._끝까닭.pop(판값, None)

    def 콘티그림(self, 컷, 판값=None):
        """그 컷 그 판의 콘티 그림 → 그림(경로, 어디서, 탈, 글) — 머리말의 정의. 판값을 안 주면 그 컷 첫 토막의 판이다.
        한 컷이 판을 둘 쓰면(첫 토막 C2 · 둘째 토막 C2b) 판마다 그 판을 쓰는 토막들에서 고른다(11-29 GPT 검수 GA1 · GB1)."""
        줄들 = self._토막.get(컷) or []
        if 판값 is None: 판값 = 판(줄들[0]) if 줄들 else None
        열쇠 = (컷, 판값)
        if 열쇠 not in self._콘티: self._콘티[열쇠] = self._콘티찾기(컷, 판값)
        return self._콘티[열쇠]

    def 콘티줄(self, 컷, 판값=None, 칸="시작그림"):
        """그 컷 그 판의 콘티 그림을 적은 토막(칸이 빈 판이면 그 판의 첫 토막) — 그 그림에 나오는 사람을 읽을 때 쓴다"""
        줄들 = self._토막.get(컷) or []
        if not 줄들: return None
        if 판값 is None: 판값 = 판(줄들[0])
        같은판 = [d for d in 줄들 if 판(d) == 판값] or 줄들
        return next((d for d in 같은판 if 그림글들(d, 칸)), 같은판[0])

    def 토막그림(self, 줄):
        """그 토막의 콘티 그림 — 그 컷 그 토막의 판"""
        return self.콘티그림(줄.get("cut"), 판(줄))

    def 콘티끝줄(self, 컷, 판값=None, 대안컷들=()):
        """쓸 끝 그림을 적은 줄. 판 주인, 같은 판의 나머지 컷 순으로 찾는다. 컷표 밖 대안 판은 꾸러미에 적힌 컷 순서를 쓴다."""
        줄들 = self._토막.get(컷) or []
        if 판값 is None and 줄들: 판값 = 판(줄들[0])
        주인 = self.판주인(판값)
        후보 = dict.fromkeys([주인, *self._주인.get(판값, ())] if 주인 is not None else [컷, *대안컷들])
        for 후보컷 in 후보:
            줄 = self.콘티줄(후보컷, 판값, "끝그림")
            if 그림글들(줄, "끝그림"): return 줄
        return None

    def 콘티끝그림(self, 컷, 판값=None, 대안컷들=()):
        if 판값 in self._관문끝그림: return self._관문끝그림[판값]
        줄 = self.콘티끝줄(컷, 판값, 대안컷들)
        return self._줄그림(줄["cut"], 줄, "끝그림") if 줄 is not None else 없는그림

    def 선택그림있음(self):
        """한 컷의 시작 그림이나 한 판의 끝 그림이 하나라도 선택됐는지 확인한다."""
        if any(self.콘티그림(컷, 판값).경로 is not None
               for 판값, 컷들 in self._주인.items() for 컷 in 컷들):
            return True
        return any(self.콘티끝그림(self.판주인(판값), 판값).경로 is not None for 판값 in self._주인)

    def _끝까닭후보(self, 컷, 판값):
        """선택된 끝 그림, 직접 물려받은 까닭, 파일 내용이 같아야 인정되는 까닭들."""
        끝줄 = self.콘티끝줄(컷, 판값)
        if 끝줄 is None: return None, None, {}
        선택글 = 그림글들(끝줄, "끝그림")[0]
        다른표기 = {}
        for 같은컷 in self._주인[판값]:
            for d in self._토막[같은컷]:
                까닭 = d.get("끝그림까닭")
                if 판(d) != 판값 or not isinstance(까닭, str) or not 까닭.strip(): continue
                적힘 = 그림글들(d, "끝그림")
                if d is 끝줄 or not 적힘:
                    return 선택글, 까닭, {}
                다른표기.setdefault(적힘[0], 까닭)
        return 선택글, "", 다른표기

    def 끝그림까닭(self, 컷, 판값):
        """같은 판에서 선택한 끝 그림의 까닭. 끝 그림이 없으면 None, 까닭이 없으면 빈 문자열이다."""
        if 판값 not in self._끝까닭:
            선택글, 까닭, 후보 = self._끝까닭후보(컷, 판값)
            if 후보:
                근거 = self._관문끝지문.get(판값)
                if 근거 is None: 근거 = self._끝그림비교근거(선택글, 후보, self._끝파일지문)
                if 근거["선택"] is not None:
                    까닭 = next((이유 for 글, 이유 in 후보.items() if 근거["후보"].get(글) == 근거["선택"]), "")
            self._끝까닭[판값] = 까닭
        return self._끝까닭[판값]

    def _콘티찾기(self, 컷, 판값, 칸="시작그림"):
        return self._줄그림(컷, self.콘티줄(컷, 판값, 칸), 칸)

    def _줄그림(self, 컷, 줄, 칸):
        글들 = 그림글들(줄, 칸)
        if 글들:
            v = 글들[0]; p = 그림경로(v, self.편)
            if p is None: return 그림(None, "칸", f"{컷}: 편 폴더를 몰라 「{칸}」 칸의 파일을 찾지 못했다 — {v}", v)
            if p.is_file(): return 그림(p.resolve(), "칸", None, v)
            return 그림(None, "칸", f"{컷}: 「{칸}」 칸의 파일이 없다 — {v}", v)
        return 폴더그림(self.그림폴더, 컷) if 칸 == "시작그림" else 없는그림

    def 구울그림(self, 판값, 컷=None):
        """그 판으로 구울 시작 그림 — 판 주인 컷의 콘티 그림(판을 쓰는 컷이 없으면 컷). 「어디서」가 「칸」일 때만 구울 수 있다."""
        주인 = self.판주인(판값) or 컷
        return self.콘티그림(주인, 판값) if 주인 else 없는그림

    def 그림열쇠(self, 컷, 판값=None):
        """그 컷 그 판의 콘티 그림이 다른 것과 같은지 견줄 열쇠 | None(모른다). 읽은 파일의 내용 지문만 열쇠다 —
        그림이 없거나, 적힌 파일이 없거나, 편 폴더를 몰라 찾지 못했거나, 읽지 못하면 같은 글이어도 같은 그림이라 하지 않는다(걸림 쪽 · GA5 · 다시1 GA4)."""
        g = self.콘티그림(컷, 판값)
        지문 = 파일지문(g.검사경로) if g.검사경로 is not None else None
        return ("지문", 지문) if 지문 else None

    def 토막열쇠(self, 줄):
        return self.그림열쇠(줄.get("cut"), 판(줄))

    # 창
    def 창(self, 줄):
        return 창읽기(줄.get("창")) if isinstance(줄, dict) else None

    # 불변식
    def _판별시작칸(self):
        for 컷, 줄들 in self._토막.items():
            if len(줄들) < 2: continue
            판별 = {}
            for d in 줄들:
                글들 = 그림글들(d)
                if 글들: 판별.setdefault(판(d), []).append((self._몇째[id(d)], 글들[0]))
            for 판값, 적힘 in 판별.items():
                if len({v for _, v in 적힘}) > 1: yield 컷, 판값, 적힘

    def 관문시작그림모으기(self, 사본폴더, 그림읽기):
        """판을 그리기 전에 시작 그림과 토막의 다른 표기를 경로별 사본에 묶는다. 부분 재검도 자식은 전체 표를 검사한다."""
        self._관문그림읽기 = 그림읽기
        self._관문디코딩 = {}
        self._관문칸후보 = {}
        고정지문 = {}

        @cache
        def 사본쓰기(경로글):
            경로 = Path(경로글)
            고정지문[경로글] = None
            try:
                if not 경로.is_file():
                    return None, None
                내용 = 경로.read_bytes()
            except (OSError, ValueError) as 탈:
                return None, str(탈)
            사본 = 사본폴더 / hashlib.sha1(내용).hexdigest()
            if not 사본.exists():
                # 다 쓴 뒤에만 내용 이름을 붙인다. 쓰다 만 사본을 같은 내용의 다른 경로가 집어 쓰지 않게 한다.
                임시 = 사본.with_name(f"{사본.name}.쓰는중")
                try:
                    임시.write_bytes(내용)
                    os.replace(임시, 사본)
                except OSError as 탈:
                    try:
                        임시.unlink(missing_ok=True)
                    except OSError:
                        pass
                    return None, f"관문 사본을 쓰지 못했다({사본폴더}) — {탈}"
            고정지문[경로글] = 사본.name
            return 사본, None

        선택 = {}
        for 컷, 토막 in self._토막.items():
            판들 = 선택[컷] = {}
            for 판값 in dict.fromkeys(판(d) for d in 토막):
                g = self.콘티그림(컷, 판값)
                경로 = 그림경로(g.글, self.편) if g.어디서 == "칸" else g.경로
                경로글 = self._원본경로(str(경로)) if 경로 is not None else None
                사본, 오류 = 사본쓰기(경로글) if 경로글 is not None else (None, None)
                기록 = g._replace(경로=Path(경로글) if 사본 else None, 사본=사본)._asdict()
                if 사본 and g.어디서 == "칸":
                    기록["탈"] = None
                elif 오류:
                    기록["탈"] = f"{컷}: 시작 그림을 못 엶 — {오류}"
                판들[판값] = 기록
        for 컷, 판값, 적힘 in self._판별시작칸():
            후보 = self._관문칸후보[컷, 판값] = {}
            for 글 in dict.fromkeys(v for _, v in 적힘):
                경로 = 그림경로(글, self.편)
                if 경로 is None:
                    후보[글] = (그림열쇠(글), None)
                else:
                    경로글 = self._원본경로(str(경로))
                    사본, _ = 사본쓰기(경로글)
                    후보[글] = (("경로", 경로글 if 사본 else os.path.normcase(경로글)), 사본)
        self._관문끝까닭고정(선택, 사본쓰기, 고정지문)
        return 선택

    def _끝그림비교근거(self, 선택글, 후보, 고정지문):
        """선택 그림과 명시 후보에서 실제로 읽은 지문만 반환한다. 못 읽은 쪽은 None이다."""
        def 지문(글):
            p = 그림경로(글, self.편)
            if p is None: return None
            경로글 = self._원본경로(str(p))
            if 경로글 not in 고정지문:
                원본 = Path(경로글)
                try:
                    고정지문[경로글] = 파일지문(원본) if 원본.is_file() else None
                except OSError:
                    고정지문[경로글] = None
            return 고정지문[경로글]
        선택지문 = 지문(선택글)
        후보지문 = dict.fromkeys(후보) if 선택지문 is None else {글: 지문(글) for 글 in 후보}
        return {"선택": 선택지문, "후보": 후보지문}

    def _관문끝까닭고정(self, 선택, 사본쓰기, 고정지문):
        """다른 파일의 내용에 의존하는 무리 판만 선택 끝 그림을 보존한다. 까닭 후보 파일은 지문만 있으면 된다."""
        비교 = {}
        for 판값 in dict.fromkeys(판(d) for d in self.줄들 if 무리컷(d)):
            주인 = self.판주인(판값)
            선택글, _, 후보 = self._끝까닭후보(주인, 판값)
            if not 후보: continue
            g = self.콘티끝그림(주인, 판값)
            p = 그림경로(선택글, self.편)
            경로글 = self._원본경로(str(p)) if p is not None else None
            사본, 오류 = 사본쓰기(경로글) if 경로글 is not None else (None, None)
            탈 = None if 사본 else 오류 or g.탈 or f"{주인}: 「끝그림」 칸의 파일이 없다 — {선택글}"
            self._관문끝그림[판값] = g._replace(경로=Path(경로글) if 사본 else None, 사본=사본, 탈=탈)
            비교[판값] = 선택[주인][판값], 선택글, 후보

        for 판값, (기록, 선택글, 후보) in 비교.items():
            기록["끝그림비교"] = self._관문끝지문[판값] = self._끝그림비교근거(선택글, 후보, 고정지문)
            self._끝까닭.pop(판값, None)

    def 관문원본열기(self, 사본):
        """렌더링에 쓴 디코딩 결과를 경로가 다른 토막과도 공유한다."""
        if 사본 in self._관문디코딩 and self._관문디코딩[사본] is not None:
            raise OSError(self._관문디코딩[사본])
        try:
            im = self._관문그림읽기(사본)
        except OSError as 탈:
            self._관문디코딩[사본] = str(탈)
            raise
        self._관문디코딩[사본] = None
        return im

    def 관문칸열쇠기록(self, 컷표):
        """원본을 다시 열지 않는다. 판 밖의 후보도 같은 사본으로 유효성을 확인한 뒤 자식 검사에 넘긴다."""
        def 쓸수있음(사본):
            if 사본 is None:
                return False
            if 사본 not in self._관문디코딩:
                try:
                    self.관문원본열기(사본).close()
                except OSError:
                    pass
            return self._관문디코딩[사본] is None

        for 컷, 판들 in 컷표.items():
            for 판값, g in 판들.items():
                if not 쓸수있음(g["사본"]):
                    if g["사본"] is not None:
                        g["탈"] = f"{컷}: 시작 그림을 못 엶 — {self._관문디코딩[g['사본']]}"
                    g["경로"] = g["사본"] = None
                후보 = self._관문칸후보.get((컷, 판값))
                if 후보:
                    g["칸열쇠"] = {글: ("지문", 사본.name) if 쓸수있음(사본) else 경로열쇠
                                for 글, (경로열쇠, 사본) in 후보.items()}

    def 불변식(self):
        """→ [(어디, 글)] — 머리말의 불변식 둘. 등급(새 편 걸림 · 앞선 편 주의)은 부르는 쪽이 정한다."""
        out = []
        for d in self.줄들:
            인 = _사람칸값(d, "인물")
            if 인 is None: continue
            for 칸, 무엇 in (("그림인물", "시작 그림"), ("끝그림인물", "끝 그림")):
                v = d.get(칸)
                밖 = [n for n in _이름들(v) if n not in 인] if isinstance(v, list) else []
                if 밖:
                    out.append((d.get("cut"), f"「{칸}」의 {' · '.join(밖)}은 「인물」에 없다 — 「인물」은 그 판에 한 번이라도 보이는 사람 모두다. "
                                             f"{무엇}에 나오는 사람도 「인물」에 적는다(사람 수 · 감정 자리 얼굴은 「인물」과 그림 칸을 합쳐 센다)"))
        for 컷, 판값, 적힘 in self._판별시작칸():
            관문열쇠 = self._토막그림열쇠.get((컷, 판값))
            if 관문열쇠 is None:
                열쇠 = {그림열쇠(v, self.편) for _, v in 적힘}
            else:
                열쇠 = {관문열쇠.get(v, ("글", v)) for _, v in 적힘}
            if len(열쇠) > 1:
                out.append((컷, f"같은 컷 {컷}의 토막이 「시작그림」을 달리 적었다({' · '.join(f'{n}번째 토막 {v}' for n, v in 적힘)}) — 한 컷 한 판의 시작 그림은 하나다"
                               " (빈 토막은 같은 판에서 처음 적힌 그림을 물려받는다). 둘째 샷의 콘티 그림은 「참고그림」에 적거나 컷 이름을 나눈다"))
        return out
