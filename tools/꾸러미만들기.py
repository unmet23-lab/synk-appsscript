# 영상 굽기 꾸러미 만들기 — 컷표(틀 2)와 <편>/영상지시문/<판>.txt에서 <편>/꾸러미를 만든다(2026-11-14, Claude · 유호님 「응, 시작해」).
#
# 왜 있나: 꾸러미(_순서.json + 판 폴더)는 내기 도구(크레딧내기.py · 드리미나내기.py)와 굽기 전 검사가 읽는 꼴인데, 만드는 스크립트는 편마다 새로 짰다
#   (11-14에 세어 보니 `_순서.json`을 쓰는 편별 스크립트가 스무 개를 넘는다 — 「다시_1107_꾸러미.py」 · 「사람판_꾸러미.py」 …). 길이 셈 · 파일 이름 ·
#   실내 칸 · 대안 판 잇기가 스크립트마다 달랐고, 11-10 진단이 「다음 일」로 남겼다(docs/마케팅/제작양식/영상작업_진단_20261110.md 「아직 안 된 것」).
#   이 도구는 모든 편이 같이 쓴다 — 편에는 컷표와 지시문 글만 둔다.
#
#   python -I -X utf8 tools/꾸러미만들기.py <편 폴더> [--컷 C1,C3b] [--지시문 <폴더>] [--꾸러미 <폴더>] [--컷표 <파일>] [--덮어쓰기] [--실행] [--json]
#     기본은 미리 보기 — 임시 폴더에 지어 판 표와 굽기 전 검사 결과만 찍고 편 폴더는 건드리지 않는다. --실행일 때만 <편>/꾸러미에 쓴다.
#     끝 코드: 0 통과 · 1 걸림(이 도구의 걸림이면 쓰지 않는다 — 검사의 걸림은 쓰고 알린다, 내기 도구도 그 걸림으로 멈춘다) · 2 확인(눈으로 볼 것).
#
# 읽는 것
#   <편>/컷표.json                틀 2. 컷마다 「시작그림」(편 폴더 기준 — 목록이면 첫째) · in · out · 「실내」 · 「인물」.
#                                 더 적을 수 있는 칸(모두 선택): "끝그림": "정지/C3_끝.png" · "참고그림": ["ref/소품_빈그릇.jpg"] ·
#                                 "목소리견본": ["음성/수아.mp3"] · "길이": 6(판 길이를 손으로 정할 때 — 초, 4~15)
#   <편>/영상지시문/<판>.txt       지시문 틀(docs/마케팅/제작양식/영상양식/지시문_틀.md)대로 쓴 글. 파일 이름이 판 id다.
#                                 컷 이름이면 그 컷의 판, 컷 이름 + 소문자 · 숫자 꼬리(C2b · C2-2)면 그 컷의 대안 판("컷": ["C2"]로 잇는다).
#   <편>/영상지시문/_판.json       (선택) 판마다 덮어쓸 값: {"C2b": {"시작그림": "정지/C2b.png", "길이": 5, "판 수": 2},
#                                 "V1": {"소리만": true, "목소리견본": ["음성/수아.mp3"], "길이": 5}, "X7": {"컷": ["C3", "C4"]}}
#
# 쓰는 것(지시문 틀 「편 폴더」와 같은 꼴)
#   <편>/꾸러미/_순서.json         [{"순서", "id", "폴더", "길이", "비율", "소리", "파일", "빠진 파일", "실내", "인물", "쓰는초", "판 수"(+ "컷" · "소리만")}]
#   <편>/꾸러미/<NNN>_<판>/        지시문.txt · 1_시작.<ext> · 2_끝.<ext> · 3_참고<n>.<ext> · 4_목소리<n>.<ext>
#                                 (내기 도구는 「1_」로 시작하는 그림을 시작, 이름에 「끝」이 든 그림을 끝, 나머지 그림을 참고, mp3 · wav를 소리로 읽는다 —
#                                  지시문의 @이미지 N은 시작 · 끝 · 참고 차례, @오디오 N은 목소리 차례다)
#   <편>/꾸러미/_만든것.json       이 도구가 만든 폴더 · 파일 목록. 다시 돌리면 이 목록에 있는 것만 고치고 지운다.
#
# 지우기 · 덮어쓰기 — 이 도구가 쓴 그대로인 것만(11-14 GPT · 카본 검수 네 회차 뒤의 기준)
#   · _만든것.json(표식)에 판 폴더마다 파일 이름 → 내용 지문, 그리고 _순서.json의 지문을 적는다. 다시 돌릴 때 **이름이 표식에 있고 내용이 그 지문 그대로인
#     진짜 파일**만 이 도구의 것이다 — 그것만 덮거나 지운다. 이름이 같아도 쓴 뒤 바뀐 파일(꾸러미 안에서 손으로 고친 지시문 · _순서.json)은 덮지 않는다.
#   · 쓰기 전에 충돌을 모두 먼저 본다. 멈출 때는 아무것도 바꾸지 않는다. 충돌 = 이 도구의 것이 아닌데 쓸 자리에 있는 것:
#     표식에 없는 폴더 · 파일, 쓴 뒤 바뀐 파일, 링크 · 윈도우 정션(다른 곳을 가리키는 폴더), 링크로 바뀐 파일. (이미 새 내용과 같은 파일은 충돌이 아니다.)
#   · 표식이 없거나 이 도구의 표식이 아닌데(도구 이름 · 꼴 · 이름마다 경로 글자 · 지문 꼴 검사) 꾸러미 폴더에 무언가 있으면 손으로 만든 꾸러미다 → 멈춘다.
#   · --덮어쓰기: 충돌한 것과 앞 _순서.json · 표식을 지우지 않고 꾸러미 안 _앞<번호>/ 로 이름만 바꿔 옮긴 뒤 짓는다(정션은 정션째 — 가리킨 곳은 그대로).
#   · 쓰기는 같은 폴더에 배타적으로 만든 임시 파일에 쓰고 이름을 바꿔 끼운다 — 그 자리의 파일이나 예측할 수 있는 이름을 열어 덮지 않으므로
#     링크 · 하드 링크로 이어진 꾸러미 밖 파일의 내용은 바뀌지 않는다.
#   · 이제 안 쓰는 판 폴더는 이 도구의 파일만 하나씩 지우고 빈 폴더만 걷는다(폴더 통째 지우기는 하지 않는다) — 다른 것이 하나라도 있으면 폴더째 남기고 알린다.
#   · 표식의 이름은 꾸러미 폴더 바로 아래 것만 받는다(「..」 · 「C:..」 · 경로 구분 글자는 표식 전체를 믿지 않는다).
#
# 정하는 법
#   길이   컷표 「길이」나 _판.json 「길이」가 있으면 그 값, 없으면 이 판을 쓰는 모든 구간(같은 컷의 둘째 토막 · "컷"으로 이은 컷들)에서
#          max(out, (out − in) + 0.8)의 가장 큰 값을 올림한 초 — 최소 4, 15를 넘으면 걸림(지시문 틀 「길이는 쓰는 초 + 0.8초, 최소 4초」). 손으로 준 길이가 out보다 짧아도 걸림.
#   소리   지시문 글에서 읽는다 — 「No sound.」가 한 문장으로 있으면 끔, 그 밖의 SOUND: 줄이 있으면 켬, 둘 다 없으면 끔 + 주의.
#   실내   컷의 「실내」, 없으면 그 장면의 「실내」.  비율은 「편.비율」.
#   폴더   <컷표에서 그 컷의 차례 3자리>_<판 id> — 대안 판은 그 컷과 같은 번호, 소리만 쓰는 판은 9로 시작.
#   순서   컷표 차례 → 같은 컷의 대안 판은 이름 차례 → 소리만 쓰는 판.
#
# 굽기 전 검사: 지은 꾸러미에 tools/컷연속성검사.py <컷표> --지시문 <꾸러미>를 바로 돌려 걸림 · 확인 · 주의를 같이 찍는다(내기 도구의 굽기전()과 같은 판정).
import hashlib
import importlib.util
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def _현장카드출력():
    try:
        경로 = Path(__file__).resolve().parent / "lib" / "현장주입.py"
        if not 경로.is_file():
            return
        spec = importlib.util.spec_from_file_location("현장주입", str(경로))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.출력(단계=["시댄스", "영상지시문"], 도구=["꾸러미만들기.py", "드리미나내기.py"], 최대=5, 머리말="Seedance 2.5 꾸러미·굽기 주의")
    except Exception:
        pass

그림꼴 = (".jpg", ".jpeg", ".png", ".webp")
소리꼴 = (".mp3", ".wav")
표식 = "_만든것.json"
도구이름 = "tools/꾸러미만들기.py"
최소초, 최대초 = 4, 15
금지글자 = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


def 인자풀기(argv):
    o = {"편": None, "컷": None, "지시문": None, "꾸러미": None, "컷표": None, "덮어쓰기": False, "실행": False, "json": False}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--컷", "--지시문", "--꾸러미", "--컷표"):
            if i + 1 >= len(argv) or argv[i + 1].startswith("--"):
                raise SystemExit(f"{a} 뒤에 값이 없다")
            o[a[2:]] = argv[i + 1]; i += 2
        elif a in ("--덮어쓰기", "--실행", "--json"):
            o[a[2:]] = True; i += 1
        elif a.startswith("--"):
            raise SystemExit(f"모르는 선택: {a}")
        elif o["편"] is None:
            o["편"] = a; i += 1
        else:
            raise SystemExit(f"편 폴더는 하나만 준다(남는 인자: {a})")
    if not o["편"]:
        raise SystemExit("쓰는 법: python -I -X utf8 tools/꾸러미만들기.py <편 폴더> [--컷 C1,C3b] [--지시문 <폴더>] [--꾸러미 <폴더>] [--컷표 <파일>] [--덮어쓰기] [--실행] [--json]")
    if o["컷"] is not None:
        o["컷"] = [s.strip() for s in o["컷"].split(",") if s.strip()]
        if not o["컷"]:
            raise SystemExit("--컷 뒤에 판 이름이 없다")
    return o


def 지문(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for 조각 in iter(lambda: f.read(1 << 20), b""):
            h.update(조각)
    return h.hexdigest()[:16]


def 목록으로(v):
    """글 하나 · 목록 → 빈 글을 뺀 글 목록"""
    if isinstance(v, str):
        v = [v]
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def 안전한이름(이름):
    """폴더 · 파일 이름 하나 — 경로 구분 · 드라이브(:) · 제어 글자가 없고 . · ..이 아니며 앞뒤 빈칸 · 끝 마침표가 없다(윈도우가 다른 이름으로 푸는 꼴)"""
    return isinstance(이름, str) and 이름 not in ("", ".", "..") and not 금지글자.search(이름) and 이름 == 이름.strip() and not 이름.endswith(".")


def 직계(부모, 이름):
    """부모/이름이 정말 부모의 바로 아래인가 — 이름이 안전하고, 풀어 본 경로의 부모가 부모와 같다"""
    if not 안전한이름(이름):
        return False
    try:
        return (부모 / 이름).resolve().parent == 부모.resolve()
    except OSError:
        return False


def 진짜폴더(d):
    """꾸러미 바로 아래의 진짜 폴더인가 — 링크 · 윈도우 정션(재분석 지점)처럼 다른 곳을 가리키는 폴더는 아니다.
    정션은 is_symlink()에 안 걸리고 resolve()가 가리킨 곳으로 풀려, 가리킨 곳이 같은 꾸러미 안이면 「직계」도 지나간다."""
    try:
        if not d.is_dir() or d.is_symlink():
            return False
        if getattr(os.lstat(d), "st_file_attributes", 0) & 0x400:   # FILE_ATTRIBUTE_REPARSE_POINT — 정션 · 폴더 링크
            return False
        return d.resolve() == d.parent.resolve() / d.name            # 풀어 본 자리가 적힌 자리와 같다(어디로도 넘어가지 않는다)
    except OSError:
        return False


def 진짜파일(f):
    """링크가 아닌 보통 파일인가 — 링크로 바뀐 파일에 쓰면 가리킨 곳(꾸러미 밖일 수 있다)이 덮인다"""
    try:
        return f.is_file() and not f.is_symlink() and not getattr(os.lstat(f), "st_file_attributes", 0) & 0x400
    except OSError:
        return False


def 바꿔쓰기(자리, 바이트):
    """자리에 바이트를 쓴다 — 같은 폴더에 **배타적으로 새로 만든** 임시 파일에 쓰고 이름을 바꿔 끼운다.
    그 자리의 파일도, 예측할 수 있는 이름의 임시 파일도 열어 덮지 않는다(같은 이름이 이미 있으면 mkstemp가 다른 이름을 고른다) —
    링크(가리킨 곳) · 하드 링크(같은 내용을 나눠 가진 다른 이름)로 이어진 꾸러미 밖 파일은 바뀌지 않는다. 치우는 것은 이번 호출이 만든 임시 파일뿐이다."""
    fd, 임시 = tempfile.mkstemp(dir=str(자리.parent), prefix=자리.name + ".쓰는중-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(바이트)
        os.replace(임시, 자리)
    except BaseException:
        try:
            os.unlink(임시)
        except OSError:
            pass
        raise


def 바이트지문(바이트):
    return hashlib.sha256(바이트).hexdigest()[:16]


def 쓰는구간들(rows):
    """컷 줄들 → [(in, out)] — 숫자이고 out > in >= 0인 것만"""
    out = []
    for d in rows:
        a, b = d.get("in"), d.get("out")
        if all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (a, b)) and b > a >= 0:
            out.append((float(a), float(b)))
    return out


def 판길이(rows, 덮음):
    """(길이, 걸림 글 | None) — 손으로 준 길이가 먼저, 없으면 이 판을 쓰는 모든 구간(같은 컷의 둘째 토막 · 이은 컷들)을 덮게 셈한다"""
    구간 = 쓰는구간들(rows)
    if len(구간) < len(rows):   # 「길이」를 손으로 적어도 쓰는 구간은 줄마다 있어야 한다 — 없으면 그 구간을 덮는지 볼 수 없고 받은 판도 잴 수 없다
        못읽은 = next(d for d in rows if not 쓰는구간들([d]))
        return None, f"컷표 {못읽은.get('cut')}의 in · out을 읽을 수 없다(in {못읽은.get('in')!r} · out {못읽은.get('out')!r}) — 쓰는 구간을 적는다"
    끝 = max((b for _, b in 구간), default=None)

    def 손길이(어디, v):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v != int(v) or not 최소초 <= v <= 최대초:
            return f"{어디}의 「길이」가 {v!r}다 — {최소초}~{최대초} 사이 정수 초로 적는다"
        return None
    손, 어디 = None, None
    if 덮음.get("길이") is not None:   # 판마다 덮어쓴 값(_판.json)이 먼저다
        탈 = 손길이("_판.json", 덮음["길이"])
        if 탈:
            return None, 탈
        손, 어디 = int(덮음["길이"]), "_판.json"
    else:   # 컷표 줄마다 적힌 「길이」는 모두 보고 가장 큰 값을 쓴다(첫 줄 값만 보면 뒤 컷에 적은 더 긴 길이 · 틀린 값이 묻힌다)
        적힌 = [d["길이"] for d in rows if d.get("길이") is not None]
        for v in 적힌:
            탈 = 손길이("컷표", v)
            if 탈:
                return None, 탈
        if 적힌:
            손, 어디 = max(int(v) for v in 적힌), "컷표"
    if 손 is not None:
        if 끝 is not None and 손 < 끝:
            return None, f"{어디}의 「길이」 {손}초가 쓰는 구간 끝 {끝:g}초보다 짧다 — 편집에서 이 컷이 모자란다"
        return 손, None
    if not rows:
        return None, "소리만 쓰는 판은 _판.json에 「길이」를 적는다"
    n = max(최소초, math.ceil(round(max(max(b, (b - a) + 0.8) for a, b in 구간), 3)))
    if n > 최대초:
        return None, f"쓰는 구간이 {끝:g}초까지라 판이 {n}초가 된다 — 한 판은 {최대초}초까지다(컷을 나누거나 「길이」를 적는다)"
    return n, None


def 소리읽기(글):
    """(끔 | 켬, 주의 글 | None) — 지시문 글의 SOUND/소리 줄에서(컷연속성검사._무음판인가 단일 정본 공유 · Fable r4 · GB4)."""
    if 컷검사모듈()._무음판인가(글):
        return "끔", None
    if re.search(r"(?:^|(?<=\s))(?:SOUND|소리)\s*:", 글, re.I | re.M):
        return "켬", None
    return "끔", "SOUND 줄이 없다 — 소리 끔 판은 「SOUND: No sound.」, 대사 판은 SOUND · VOICE 줄을 쓴다(지시문 틀 8)"


_검사모듈 = None


def 컷검사모듈():
    """tools/컷연속성검사.py — 발성 컷 · 립싱크 지시문 · 상수를 단일 정본으로 공유한다."""
    global _검사모듈
    if _검사모듈 is None:
        spec = importlib.util.spec_from_file_location("컷연속성검사", str(Path(__file__).resolve().parent / "컷연속성검사.py"))
        _검사모듈 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(_검사모듈)
    return _검사모듈


def 립싱크판검사(rows, 목소리, 소리, 글, 길이, seq=None, 판견본=None, 판id=None, 견본덮음없음=False, 등급포함=False):
    """한 판의 소리 결합 걸림(또는 등급포함=True 시 (등급, 글)) 목록 — 컷연속성검사.판립싱크상태 + 립싱크지시문 단일 정본만 호출한다(Fable r4 · GB4 · CA1 · GA5)."""
    검사 = 컷검사모듈()
    st = 검사.판립싱크상태(seq or {}, rows, 글, 판견본=판견본, 판id=판id, 견본덮음없음=견본덮음없음)
    수길이 = float(길이) if isinstance(길이, (int, float)) and not isinstance(길이, bool) and math.isfinite(float(길이)) else None
    견본있음 = False if 견본덮음없음 else (st["견본있음"] if rows else bool(목소리))
    발성 = st["발성"] or 견본있음
    항목 = [("걸림", m) for m in st["모순들"]] + list(검사.립싱크지시문(
        글, 발성컷=발성, 등급="걸림", 견본있음=견본있음, 소리설정=소리, 판길이=수길이,
        화면밖전용=st["화면밖전용"], 장컷면제=st["장컷면제"],
    ))
    return 항목 if 등급포함 else [말 for 등, 말 in 항목 if 등 == "걸림"]


def 판기준이름(값):
    """컷표 「판」 칸의 값 → 판 id. 다시 낸 파일 이름(C1__2 — 받은 뒤 검사가 그렇게 적으라고 안내한다)은 꼬리를 떼면 그 판이다"""
    return re.sub(r"__\d+$", "", 값.strip()) if isinstance(값, str) else None


_읽기 = None


def 컷표읽기():
    """tools/lib/컷표읽기.py — 읽은 표(굽는 시작 그림 · 사람)를 네 도구가 한 곳에서 받는다. -I로 돌 때도 되게 경로로 불러온다."""
    global _읽기
    if _읽기 is None:
        import importlib.util
        spec = importlib.util.spec_from_file_location("컷표읽기", str(Path(__file__).resolve().parent / "lib" / "컷표읽기.py"))
        _읽기 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(_읽기)
    return _읽기


def 대안의컷(이름, 컷들):
    """컷 이름 + 소문자 · 숫자 꼬리 → 그 컷(가장 긴 이름부터). 아니면 None"""
    for c in sorted(컷들, key=len, reverse=True):
        if 이름.startswith(c) and re.fullmatch(r"[-_]?[a-z0-9]{1,6}", 이름[len(c):] or ""):
            return c
    return None


def 판모으기(편, seq, 지시문폴더, 고른, 표폴더=None):
    """→ (판 목록, 걸림 [(판, 글)], 주의 [(판, 글)]) — 파일을 쓰지 않는다"""
    걸림, 주의, 판들 = [], [], []
    det = [d for d in seq.get("detail") or [] if isinstance(d, dict) and isinstance(d.get("cut"), str) and d["cut"].strip()]
    컷차례 = list(dict.fromkeys(d["cut"] for d in det))
    컷줄들 = {}
    for d in det:
        컷줄들.setdefault(d["cut"], []).append(d)   # 같은 컷이 둘째 토막으로 또 나오면 그 줄들도 함께 본다(길이가 모든 쓰는 구간을 덮게)
    장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    k = 컷표읽기(); 읽은 = k.열기(seq, 편)   # 굽는 시작 그림은 읽은 표의 구울그림(판 주인 컷의 콘티 그림 — 관문 판 도구가 여는 그림 · T28이 재는 그림과 같다)
    비율 = (seq.get("편") or {}).get("비율") if isinstance(seq.get("편"), dict) else None
    if not isinstance(비율, str) or not re.fullmatch(r"\d+:\d+", 비율.strip()):
        걸림.append(("표", f"컷표 「편.비율」이 {비율!r}다 — 9:16 · 16:9처럼 적는다"))
        비율 = None
    else:
        비율 = 비율.strip()
    글들 = {p.stem: p for p in sorted(지시문폴더.glob("*.txt")) if not p.name.startswith("_")} if 지시문폴더.is_dir() else {}
    if not 지시문폴더.is_dir():
        걸림.append(("표", f"지시문 폴더가 없다: {지시문폴더} — 컷마다 <컷>.txt를 지시문 틀대로 쓴다"))
    덮음표 = {}
    덮음파일 = 지시문폴더 / "_판.json"
    if 덮음파일.is_file():
        try:
            덮음표 = json.loads(덮음파일.read_text(encoding="utf-8-sig"))
            if not isinstance(덮음표, dict) or any(not isinstance(v, dict) for v in 덮음표.values()):
                raise ValueError("판 id → {칸: 값} 꼴이 아니다")
        except Exception as e:   # noqa: BLE001 — 까닭을 그대로 보인다
            걸림.append(("표", f"_판.json을 읽지 못했다: {e}"))
            덮음표 = {}
    for 이름 in 덮음표:
        if 이름 not in 글들:
            걸림.append((이름, f"_판.json에 「{이름}」이 있는데 {이름}.txt가 없다"))

    def 한판(이름, 글파일):
        if not 안전한이름(이름):
            걸림.append((이름, f"판 이름 {이름!r}은 폴더 이름으로 쓸 수 없다 — 경로 글자(\\ / : * ? \" < > |) · 앞뒤 빈칸 · 끝 마침표를 뺀다"))
            return None
        덮음 = 덮음표.get(이름, {})
        소리만 = 덮음.get("소리만") is True
        if 이름 in 컷줄들:
            잇는컷, 대안 = [이름], False
        elif 소리만:
            잇는컷, 대안 = [], False
        else:
            적은 = list(dict.fromkeys(목록으로(덮음.get("컷"))))
            if 적은:
                없는 = [c for c in 적은 if c not in 컷줄들]
                if 없는:
                    걸림.append((이름, f"_판.json 「컷」의 {' · '.join(없는)}이 컷표에 없다"))
                    return None
                잇는컷, 대안 = 적은, True
            else:
                c = 대안의컷(이름, 컷차례)
                if not c:
                    걸림.append((이름, f"{이름}.txt가 어느 컷의 판인지 모른다 — 파일 이름을 컷 이름(또는 컷 이름 + 소문자 꼬리)으로 하거나 _판.json에 \"컷\": [\"<컷>\"] · \"소리만\": true를 적는다"))
                    return None
                잇는컷, 대안 = [c], True
        rows = [r for c in 잇는컷 for r in 컷줄들[c]]
        # 컷표에서 「판」으로 이 판을 가리킨 다른 컷(한 판을 이어 쓰는 컷)의 구간도 이 판이 덮어야 한다 — 받은 뒤 검사도 같은 줄들로 잰다
        rows += [d for d in det if isinstance(d.get("판"), str) and 이름 in (d["판"].strip(), 판기준이름(d["판"])) and d["cut"] not in 잇는컷]
        글 = 글파일.read_text(encoding="utf-8-sig")
        if not 글.strip():
            걸림.append((이름, f"{글파일.name}이 비었다"))
            return None
        길이, 탈 = 판길이(rows, 덮음)
        if 탈:
            걸림.append((이름, 탈))
        소리, 소리주의 = 소리읽기(글)
        if 소리주의:
            주의.append((이름, 소리주의))

        def 값(k):
            return 덮음[k] if k in 덮음 else next((r[k] for r in rows if k in r), None)
        if 소리만: 시작 = []
        elif "시작그림" in 덮음: 시작 = 목록으로(덮음["시작그림"])[:1]   # _판.json 덮음은 이 도구만 얹는다
        else:   # 판 주인 컷의 콘티 그림 — 칸에 적은 그림만 굽는다(폴더에서 찾은 그림은 굽지 않는다)
            g = 읽은.구울그림(이름, 잇는컷[0])   # 판 이름 그대로 — 대안 판 C2b는 C2b를 쓰는 토막의 그림(GA1)
            시작 = [g.글] if g.어디서 == "칸" else []
        if 소리만: 끝 = []
        elif "끝그림" in 덮음: 끝 = 목록으로(덮음["끝그림"])[:1]
        else:
            끝그림 = 읽은.콘티끝그림(잇는컷[0], 이름, 잇는컷)
            끝 = [끝그림.글] if 끝그림.어디서 == "칸" else []
        참고 = 목록으로(값("참고그림")) if not 소리만 else []
        목소리 = 목록으로(값("목소리견본"))
        if not 소리만 and not 시작:
            걸림.append((이름, "「시작그림」이 없다 — 컷표 그 컷에 시작 그림 파일(편 폴더 기준)을 적는다(이미지 콘티를 고른 뒤)"))
        파일들, 빠짐 = [], []

        def 담기(목록, 이름틀, 꼴):
            for n, 길 in enumerate(목록, 1):
                원 = k.그림경로(길, 편)   # ~ · 절대 경로 · 편 폴더 기준(읽은 표와 같은 풀이)
                끝꼴 = 원.suffix.lower()
                if 끝꼴 not in 꼴:
                    걸림.append((이름, f"{길} — {' · '.join(꼴)} 파일이 아니다"))
                    continue
                새 = 이름틀.format(n=n) + 끝꼴
                if not 원.is_file():
                    빠짐.append(새)
                    걸림.append((이름, f"파일이 없다: {길}"))
                    continue
                파일들.append((새, 원))
        담기(시작, "1_시작", 그림꼴)
        담기(끝, "2_끝", 그림꼴)
        담기(참고, "3_참고{n}", 그림꼴)
        담기(목소리, "4_목소리{n}", 소리꼴)
        그림수 = sum(1 for 새 in [새 for 새, _ in 파일들] + 빠짐 if 새.lower().endswith(그림꼴))
        소리수 = sum(1 for 새 in [새 for 새, _ in 파일들] + 빠짐 if 새.lower().endswith(소리꼴))
        for 꼬리표, 수, 뜻 in (("이미지", 그림수, "그림"), ("오디오", 소리수, "소리")):
            쓴 = sorted({int(n) for n in re.findall(rf"@\s*{꼬리표}\s*(\d+)", 글)})
            넘침 = [n for n in 쓴 if n > 수 or n < 1]
            if 넘침:
                걸림.append((이름, f"지시문이 @{꼬리표} {' · '.join(map(str, 넘침))}을 부르는데 이 판의 {뜻}은 {수}개다 — 컷표 「끝그림」 · 「참고그림」 · 「목소리견본」이나 _판.json에 파일을 적는다(차례: 시작 · 끝 · 참고)"))
        if not 소리만:
            날짜 = k.편날짜(seq, 표폴더 or 편)
            엄격립 = bool(날짜 and 날짜 >= 컷검사모듈().리듬립싱크부터)
            판견본 = {pid for pid, v in 덮음표.items() if isinstance(v, dict) and 목록으로(v.get("목소리견본"))}
            견본덮음없음 = "목소리견본" in 덮음 and not 목소리
            for 등, 탈 in 립싱크판검사(rows, 목소리, 소리, 글, 길이, seq=seq, 판견본=판견본, 판id=이름, 견본덮음없음=견본덮음없음, 등급포함=True):
                (걸림 if (엄격립 and 등 == "걸림") else 주의).append((이름, 탈))
        if 시작 and not 소리만 and not re.search(r"@\s*이미지\s*1\b", 글) and "attached image" not in 글.lower():
            주의.append((이름, "지시문에 「@이미지 1」이 없다 — 첫 줄에서 시작 그림을 가리킨다(지시문 틀 1)"))
        실내값 = [r["실내"] for r in rows if isinstance(r.get("실내"), bool)]
        if not 실내값:
            실내값 = [s["실내"] for r in rows for s in [장면표.get(r.get("장면")) if isinstance(r.get("장면"), str) else None]
                    if isinstance(s, dict) and isinstance(s.get("실내"), bool)]
        실내 = (True if any(실내값) else False) if 실내값 else None
        판수 = 덮음.get("판 수", 1)
        if isinstance(판수, bool) or not isinstance(판수, int) or not 1 <= 판수 <= 9:
            걸림.append((이름, f"_판.json 「판 수」가 {판수!r}다 — 1~9 사이 정수"))
            판수 = 1
        번호 = (900 + len([p for p in 판들 if p["소리만"]]) + 1) if 소리만 else 컷차례.index(잇는컷[0]) + 1
        사람들 = [k.사람(r, "컷") for r in rows]   # 그 판에 보이는 사람(읽은 표 — 인물 ∪ 그림인물 ∪ 끝그림인물). 깨진 칸은 빼고, 목록이 하나도 없으면 모름
        인물 = list(dict.fromkeys(x for v in 사람들 if v is not None for x in v)) if any(isinstance(r.get(칸), list) for r in rows for 칸 in ("인물", "그림인물", "끝그림인물")) else None
        return {"id": 이름, "폴더": f"{번호:03d}_{이름}", "길이": 길이, "비율": 비율, "소리": 소리, "글": 글, "파일들": 파일들, "빠짐": 빠짐,
                "시작글": 시작[0] if 시작 else None, "시작덮음": bool(시작) and not 소리만 and "시작그림" in 덮음,
                "실내": 실내, "인물": 인물, "소리만": 소리만, "대안": 대안, "컷": 잇는컷,
                "쓰는초": [round(b - a, 3) for a, b in 쓰는구간들(rows)], "판수": 판수, "컷번호": 번호}

    쓴이름 = set()
    for c in 컷차례:   # 컷표 차례대로 — 그 컷의 판, 이어서 그 컷의 대안 판
        줄들 = 컷줄들[c]
        if c in 글들:
            p = 한판(c, 글들[c])
            쓴이름.add(c)
            if p:
                판들.append(p)
        elif not any((isinstance(d.get("같은판"), str) and d["같은판"].strip()) or d.get("판") or d.get("이어찍기") is True for d in 줄들):
            주의.append((c, f"영상지시문/{c}.txt가 없다 — 이 컷은 꾸러미에 넣지 않았다(다른 컷의 판을 이어 쓰는 컷이면 컷표에 같은판: \"<까닭>\"이나 \"판\")"))
    for 이름, 글파일 in 글들.items():   # 컷 이름이 아닌 글 — 대안 판 · 소리만 쓰는 판
        if 이름 in 쓴이름:
            continue
        p = 한판(이름, 글파일)
        if p:
            판들.append(p)
    판들.sort(key=lambda p: (2, 0, p["id"]) if p["소리만"] else (0, p["컷번호"], (1, p["id"]) if p["대안"] else (0, "")))
    if 고른 is not None:
        모르는 = [x for x in 고른 if x not in {p["id"] for p in 판들} and not any(x == 누구 for 누구, _ in 걸림)]
        if 모르는:
            걸림.append(("표", f"--컷의 {' · '.join(모르는)}에 맞는 지시문 글이 없다"))
        판들 = [p for p in 판들 if p["id"] in 고른]
        걸림 = [(누구, 글) for 누구, 글 in 걸림 if 누구 == "표" or 누구 in 고른]
        주의 = [(누구, 글) for 누구, 글 in 주의 if 누구 in 고른]
    if not 판들 and not 걸림:
        걸림.append(("표", "꾸러미에 넣을 판이 없다 — 영상지시문/<컷>.txt를 쓴다"))
    폴더들 = {}
    for p in 판들:
        if p["폴더"].lower() in 폴더들:   # 윈도우는 대소문자를 가리지 않는다
            걸림.append((p["id"], f"판 폴더 이름이 겹친다({p['폴더']} ↔ {폴더들[p['폴더'].lower()]})"))
        폴더들[p["폴더"].lower()] = p["id"]
    return 판들, 걸림, 주의


def 순서줄(판들):
    줄 = []
    for n, p in enumerate(판들, 1):
        b = {"순서": n, "id": p["id"], "폴더": p["폴더"], "길이": p["길이"], "비율": p["비율"], "소리": p["소리"],
             "파일": [새 for 새, _ in p["파일들"]], "빠진 파일": list(p["빠짐"]), "쓰는초": p["쓰는초"], "판 수": p["판수"]}
        if p["실내"] is not None:
            b["실내"] = p["실내"]
        if p["인물"] is not None and not p["소리만"]:
            b["인물"] = p["인물"]
        if p["대안"]:
            b["컷"] = p["컷"]
        if p["소리만"]:
            b["소리만"] = True
        줄.append(b)
    return 줄


지문꼴 = re.compile(r"[0-9a-f]{16}")


def 표식읽기(파일):
    """_만든것.json → {"폴더": {폴더: {파일: 지문}}, "순서": 지문 | None} | None(이 도구의 표식이 아니다 · 깨졌다 · 이름에 경로 글자가 있다 · 지문 꼴이 아니다)"""
    try:
        j = json.loads(파일.read_text(encoding="utf-8"))
    except Exception:   # noqa: BLE001
        return None
    폴더 = j.get("폴더") if isinstance(j, dict) and j.get("도구") == 도구이름 else None
    if not isinstance(폴더, dict):
        return None
    for k, v in 폴더.items():
        if not 안전한이름(k) or not isinstance(v, dict) or any(not 안전한이름(x) or not isinstance(h, str) or not 지문꼴.fullmatch(h) for x, h in v.items()):
            return None
    순서 = j.get("순서")
    if 순서 is not None and not (isinstance(순서, str) and 지문꼴.fullmatch(순서)):
        return None
    return {"폴더": 폴더, "순서": 순서}


def 내것(f, 적힌지문):
    """이 도구가 쓴 그대로인 파일인가 — 표식에 지문이 적혀 있고, 링크가 아닌 보통 파일이며, 내용이 그 지문 그대로다"""
    try:
        return bool(적힌지문) and 진짜파일(f) and 지문(f) == 적힌지문
    except OSError:
        return False


def 짓기(대상, 판들, 원천, 덮어쓰기):
    """대상 폴더에 꾸러미를 쓴다 → (남긴 것 [글], 지운 것 [폴더], 옮긴 것 [글]). 쓰기 전에 충돌을 모두 먼저 본다 — 멈출 때는 아무것도 바꾸지 않는다.
    덮거나 지우는 것은 「이 도구가 쓴 그대로인 파일」(표식의 지문과 같은 진짜 파일)뿐이다."""
    순서파일, 표식파일 = 대상 / "_순서.json", 대상 / 표식
    있다 = lambda f: f.exists() or f.is_symlink()   # noqa: E731 — 깨진 링크도 「있다」
    있던것 = sorted(x.name for x in 대상.iterdir()) if 대상.is_dir() else []
    앞 = 표식읽기(표식파일) if 진짜파일(표식파일) else None
    손꾸러미 = 앞 is None and bool(있던것)   # 표식이 없거나 믿을 수 없는데 폴더에 무언가 있다
    앞폴더 = (앞 or {}).get("폴더") or {}
    # 쓸 것을 먼저 다 만든다(바이트) — 무엇을 쓸지 알아야 「이미 새 내용과 같은 파일」을 충돌에서 뺄 수 있다
    쓸것 = {}   # 폴더 → {파일 이름: 바이트}
    for p in 판들:
        if not 직계(대상 if 대상.is_dir() else 대상.parent, p["폴더"]):
            raise SystemExit(f"[멈춤] 판 폴더 이름을 쓸 수 없다: {p['폴더']!r} — 아무것도 바꾸지 않았다")
        쓸것[p["폴더"]] = {"지시문.txt": p["글"].replace("\r\n", "\n").encode("utf-8"), **{새: 원.read_bytes() for 새, 원 in p["파일들"]}}
    새순서 = (json.dumps(순서줄(판들), ensure_ascii=False, indent=1) + "\n").encode("utf-8")
    충돌 = []   # (폴더 | None, 파일 | None, 까닭) — 이 도구의 것이 아닌데 쓸 자리에 있는 것
    if 앞 is not None and 있다(순서파일) and not 내것(순서파일, 앞["순서"]) and not (진짜파일(순서파일) and 순서파일.read_bytes() == 새순서):
        충돌.append((None, "_순서.json", "쓴 뒤 바뀌었다" if 진짜파일(순서파일) else "링크다"))
    for 폴더, 파일들 in 쓸것.items():
        d = 대상 / 폴더
        if not 있다(d):
            continue
        if not 진짜폴더(d):
            충돌.append((폴더, None, "링크 · 정션이다"))
            continue
        if 폴더 not in 앞폴더:
            충돌.append((폴더, None, "이 도구가 만들지 않았다"))
            continue
        for 새, 바이트 in 파일들.items():
            f = d / 새
            if not 있다(f) or 내것(f, 앞폴더[폴더].get(새)):
                continue
            if 진짜파일(f) and f.read_bytes() == 바이트:
                continue   # 이미 새 내용과 같다 — 잃을 것이 없다
            충돌.append((폴더, 새, "이 도구가 넣지 않았다" if 새 not in 앞폴더[폴더] else "쓴 뒤 바뀌었다" if 진짜파일(f) else "링크다"))
    if (손꾸러미 or 충돌) and not 덮어쓰기:
        까닭 = []
        if 손꾸러미:
            까닭.append(f"이 도구가 만든 꾸러미가 아니다({표식}이 없거나 이 도구의 표식이 아닌데 폴더에 {len(있던것)}개가 있다)")
        if 충돌:
            글 = " · ".join(f"{(a + '/') if a else ''}{b or ''}({c})" for a, b, c in 충돌[:6]) + (" …" if len(충돌) > 6 else "")
            까닭.append(f"이 도구가 쓴 그대로가 아닌 것과 이름이 겹친다 — {글}")
        raise SystemExit(f"[멈춤] {대상} — {' / '.join(까닭)} — 아무것도 바꾸지 않았다. 꾸러미 안에서 손으로 고친 것은 영상지시문 · 컷표로 옮긴 뒤 다시 돌린다. "
                         f"그대로 그 위에 지으려면 --덮어쓰기(겹치는 것과 앞 _순서.json은 지우지 않고 꾸러미 안 _앞<번호>/ 로 옮긴다)")
    대상.mkdir(parents=True, exist_ok=True)
    옮김 = []
    if 손꾸러미 or 충돌:   # --덮어쓰기 — 지우지 않고 이름만 바꿔 옮긴다(안 되면 멈춘다 — 복사한 뒤 지우는 길로 넘어가지 않는다)
        n = 1
        while 있다(대상 / f"_앞{n}"):
            n += 1
        보관 = 대상 / f"_앞{n}"
        보관.mkdir()
        옮길 = [(None, 이름) for 이름 in ("_순서.json", 표식) if 손꾸러미 and 있다(대상 / 이름)] + [(a, b) for a, b, _ in 충돌]
        for 폴더, 파일 in dict.fromkeys(옮길):
            if 폴더 is None:
                os.rename(대상 / 파일, 보관 / 파일)
                옮김.append(f"{파일} → {보관.name}/")
            elif 파일 is None:
                os.rename(대상 / 폴더, 보관 / 폴더)
                옮김.append(f"{폴더}/ → {보관.name}/")
            else:
                (보관 / 폴더).mkdir(exist_ok=True)
                os.rename(대상 / 폴더 / 파일, 보관 / 폴더 / 파일)
                옮김.append(f"{폴더}/{파일} → {보관.name}/{폴더}/")
    남김, 지움, 새표 = [], [], {}
    for 폴더, 적힌 in 앞폴더.items():   # 앞에 이 도구가 만들었고 이제 안 쓰는 폴더 — 이 도구의 파일만 있을 때 그 파일들을 지우고 빈 폴더를 걷는다
        if 폴더 in 쓸것 or not 직계(대상, 폴더):
            continue
        d = 대상 / 폴더
        if not 있다(d):
            continue
        if not 진짜폴더(d):   # 정션 · 링크로 바뀐 폴더 — 그 안의 파일은 가리킨 곳의 것이다
            남김.append(f"{폴더} — 링크 · 정션이라 건드리지 않았다(가리킨 곳의 파일은 이 도구의 것이 아니다)")
            continue
        남 = sorted(f.name for f in d.iterdir() if not 내것(f, 적힌.get(f.name)))
        if 남:
            남김.append(f"{폴더} — 이 도구가 넣지 않았거나 쓴 뒤 바뀐 파일이 있어 지우지 않았다({' · '.join(남[:4])})")
            continue
        for f in list(d.iterdir()):
            f.unlink()
        d.rmdir()
        지움.append(폴더)
    for 폴더, 파일들 in 쓸것.items():
        d = 대상 / 폴더
        d.mkdir(exist_ok=True)
        적힌 = 앞폴더.get(폴더) or {}
        for 옛, 옛지문 in 적힌.items():   # 앞에 넣었고 이번에는 안 넣는 파일(끝 그림을 뺀 판 등) — 쓴 그대로일 때만 지운다
            if 옛 in 파일들 or not 직계(d, 옛) or not 있다(d / 옛):
                continue
            if 내것(d / 옛, 옛지문):
                (d / 옛).unlink()
            else:
                남김.append(f"{폴더}/{옛} — 쓴 뒤 바뀌어 지우지 않았다(이번 판에는 안 쓰는 파일이다)")
        for 새, 바이트 in 파일들.items():
            if not (진짜파일(d / 새) and (d / 새).read_bytes() == 바이트):
                바꿔쓰기(d / 새, 바이트)
        새표[폴더] = {새: 바이트지문(바이트) for 새, 바이트 in 파일들.items()}
    바꿔쓰기(순서파일, 새순서)
    바꿔쓰기(표식파일, (json.dumps({"도구": 도구이름, "원천": 원천, "순서": 바이트지문(새순서), "폴더": 새표}, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
    return 남김, 지움, 옮김


def 손님승인():
    """tools/lib/손님승인.py — PULSE 손님 편의 굽기 전 대조(12-19). -I로 돌 때도 되게 경로로 불러온다."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("손님승인", str(Path(__file__).resolve().parent / "lib" / "손님승인.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def 굽기전검사(컷표, 꾸러미, 손님=False):
    """tools/컷연속성검사.py <컷표> --지시문 <꾸러미> → (끝 코드, 통과가 아닌 줄 [{항목, 컷, 등급, 글}]) — 못 부르면 (None, [까닭])"""
    검사 = Path(__file__).resolve().parent / "컷연속성검사.py"
    with tempfile.TemporaryDirectory(prefix="synk-pack-check-", dir=Path(컷표).parent if 손님 else None) as 임시:
        r = subprocess.run([sys.executable, "-I", "-X", "utf8", str(검사), str(컷표), "--지시문", str(꾸러미), "--출력", 임시, "--json"],
                           capture_output=True, text=True, encoding="utf-8")
    try:
        항목들 = json.loads(r.stdout)
    except Exception:   # noqa: BLE001
        return None, [{"항목": "검사", "컷": "표", "등급": "걸림", "글": f"굽기 전 검사를 돌리지 못했다(끝 코드 {r.returncode}): {(r.stderr or r.stdout).strip()[:300]}"}]
    제대로 = isinstance(항목들, list) and all(isinstance(x, dict) and x.get("등급") in ("걸림", "확인", "주의", "알림", "통과") for x in 항목들)
    등급들 = {x["등급"] for x in 항목들} if 제대로 else set()
    if not 제대로 or r.returncode != (1 if "걸림" in 등급들 else 2 if "확인" in 등급들 else 0):   # 검사기의 결과.코드()와 같은 셈 — 줄과 끝 코드가 맞아야 끝까지 돈 검사다
        항목들 = [x for x in 항목들 if isinstance(x, dict)] if isinstance(항목들, list) else []
        항목들.append({"항목": "검사", "컷": "표", "등급": "걸림", "글": f"굽기 전 검사가 끝까지 돌지 못했다(끝 코드 {r.returncode}): {(r.stderr or '').strip()[-300:]}"})
    if 손님 and not any(x.get("항목") == "손님승인" for x in 항목들):   # 손님 편인데 대조가 돌지 않았다 — 통과로 끝내지 않는다
        항목들.append({"항목": "손님승인", "컷": "표", "등급": "걸림", "글": "손님이 승인한 판과 견주지 못했다 — 위 걸림을 먼저 고친다"})
    return r.returncode, [x for x in 항목들 if x.get("등급") in ("걸림", "확인", "주의")]


def main(argv=None):
    o = 인자풀기(list(sys.argv[1:] if argv is None else argv))
    if o["컷"] is not None and o["실행"]:
        raise SystemExit("--컷은 미리 보기에서만 쓴다 — 꾸러미는 늘 모든 판으로 짓는다(일부만 쓰면 _순서.json에서 나머지 판이 빠진다). 낼 판은 내기 도구에 판 id로 고른다")
    적은 = {k: os.path.abspath(o[k]) for k in ("편", "컷표", "지시문", "꾸러미") if o[k]}   # 링크를 풀지 않은 길 — 주문 폴더 아래의 링크는 손님승인이 이 길로 본다
    편 = Path(o["편"]).resolve()
    if not 편.is_dir():
        raise SystemExit(f"편 폴더가 없다: {편}")
    컷표 = Path(o["컷표"]).resolve() if o["컷표"] else 편 / "컷표.json"
    if not 컷표.is_file():
        raise SystemExit(f"컷표가 없다: {컷표} — 컷표 틀(docs/마케팅/제작양식/영상양식/컷표_틀.json)을 복사해 채운다")
    try:
        seq = json.loads(컷표.read_text(encoding="utf-8-sig"))
    except Exception as e:   # noqa: BLE001
        raise SystemExit(f"컷표를 읽지 못했다: {e}")
    if not isinstance(seq, dict) or seq.get("틀") != 2:
        raise SystemExit("이 도구는 컷표 틀 2에서만 돈다(맨 위 \"틀\": 2) — 옛 틀 편은 그 편의 꾸러미를 그대로 쓴다")
    지시문폴더 = Path(o["지시문"]).resolve() if o["지시문"] else 편 / "영상지시문"
    꾸러미 = Path(o["꾸러미"]).resolve() if o["꾸러미"] else 편 / "꾸러미"
    m = 손님승인()
    적은길 = {"편폴더": 적은["편"], "꾸러미": 적은.get("꾸러미") or os.path.join(적은["편"], "꾸러미"), "지시문폴더": 적은.get("지시문") or os.path.join(적은["편"], "영상지시문")}
    적은표 = 적은.get("컷표") or os.path.join(적은["편"], "컷표.json")
    손님 = m.손님편(적은표, *적은길.values(), 표=seq)
    if 손님:
        탈 = m.자리탈(적은표, **적은길)
        if 탈:
            raise SystemExit(f"손님 편의 자리가 어긋나 아무것도 쓰지 않았다 — {' / '.join(탈)}")
    판들, 걸림, 주의 = 판모으기(편, seq, 지시문폴더, o["컷"], 표폴더=컷표.parent)
    # 다른 손님의 그림 · 목소리를 담지 않는다 — 첫 복사 전에 원본의 실제 자리를 모두 본다
    원본 = [(f"{p['id']}/{새}", 원) for p in 판들 for 새, 원 in p["파일들"]]
    걸림 += [("손님승인", f"이 편 폴더와 저장소 밖의 파일은 담지 않는다 — {글}") for 글 in m.원본탈(컷표.parent, 원본)] if 손님 else [("손님승인", f"손님 편이 아닌데 주문 보관 폴더의 파일을 쓴다 — {글}") for 글 in m.보관탈(원본)]
    원천 = {"컷표": 지문(컷표), "지시문": {p["id"]: hashlib.sha256(p["글"].encode("utf-8")).hexdigest()[:16] for p in 판들},
            # 판마다 1_시작을 어디서 가져왔나 — 굽기 전 검사(컷연속성검사.꾸러미그림대조)가 _판.json 덮음인지 알고 같은 그림과 견준다(11-30)
            "시작": {p["id"]: {"글": p["시작글"], "덮음": p["시작덮음"]} for p in 판들 if p.get("시작글")}}
    결과 = {"편": str(편), "꾸러미": str(꾸러미), "실행": o["실행"], "판": 순서줄(판들), "걸림": [f"{누구}: {글}" for 누구, 글 in 걸림],
            "주의": [f"{누구}: {글}" for 누구, 글 in 주의], "검사": None, "쓴것": False, "남김": [], "지움": [], "옮김": []}
    검사코드, 검사줄 = None, []
    if not 걸림:
        if o["실행"]:
            결과["남김"], 결과["지움"], 결과["옮김"] = 짓기(꾸러미, 판들, 원천, o["덮어쓰기"])
            결과["쓴것"] = True
            검사코드, 검사줄 = 굽기전검사(컷표, 꾸러미, 손님)
        else:
            with tempfile.TemporaryDirectory(prefix="synk-pack-", dir=편 if 손님 else None) as 임시:   # 손님 자료는 미리 보기라도 그 편 폴더 밖에 옮기지 않는다
                짓기(Path(임시) / "꾸러미", 판들, 원천, True)
                검사코드, 검사줄 = 굽기전검사(컷표, Path(임시) / "꾸러미", 손님)
        결과["검사"] = {"끝코드": 검사코드, "줄": 검사줄}
    검사걸림 = [x for x in 검사줄 if x["등급"] == "걸림"]
    검사확인 = [x for x in 검사줄 if x["등급"] == "확인"]
    끝 = 1 if 걸림 or 검사걸림 else (2 if 검사확인 else 0)
    결과["끝코드"] = 끝
    if o["json"]:
        print(json.dumps(결과, ensure_ascii=False, indent=1))
        return 끝
    print(f"편 {편.name} · 컷표 {컷표.name} · 지시문 {지시문폴더.name}/ → {'꾸러미 ' + str(꾸러미) if o['실행'] and not 걸림 else '미리 보기(쓰지 않음)'}")
    if 판들:
        print(f"  판 {len(판들)}개 · 합 {sum((p['길이'] or 0) * p['판수'] for p in 판들)}초")
        for n, p in enumerate(판들, 1):
            꼬리 = (" · 대안(" + " · ".join(p["컷"]) + ")" if p["대안"] else "") + (" · 소리만" if p["소리만"] else "") + (f" · {p['판수']}번" if p["판수"] > 1 else "")
            print(f"  {n:>3}  {p['폴더']:<16} {p['길이'] if p['길이'] is not None else '?':>2}초 · {p['비율'] or '?'} · 소리 {p['소리']} · 파일 {len(p['파일들'])}{' · 빠짐 ' + str(len(p['빠짐'])) if p['빠짐'] else ''}{꼬리}")
    for 누구, 글 in 걸림:
        print(f"  ✗ {누구}: {글}")
    for 누구, 글 in 주의:
        print(f"  · {누구}: {글}")
    for x in 검사줄:
        print(f"  {'✗' if x['등급'] == '걸림' else '?' if x['등급'] == '확인' else '·'} [{x.get('항목')}] {x.get('컷')}: {x.get('글')}")
    for 글 in 결과["옮김"]:
        print(f"  옮김(지우지 않음): {글}")
    for 글 in 결과["남김"]:
        print(f"  남김: {글}")
    if 결과["지움"]:
        print(f"  지움(앞에 이 도구가 만든 폴더): {' · '.join(결과['지움'])}")
    if 걸림:
        print("[멈춤] 위 걸림을 고친 뒤 다시 돌린다 — 꾸러미는 쓰지 않았다.")
    elif 검사걸림:
        print(f"[걸림] 굽기 전 검사 걸림 {len(검사걸림)}건 — 지시문 글(영상지시문/<판>.txt)이나 컷표를 고쳐 다시 돌린다. 내기 도구도 이 걸림으로 멈춘다.")
    elif not o["실행"]:
        print("검사 통과 — --실행을 붙이면 꾸러미에 쓴다." if 끝 == 0 else "확인할 것이 있다 — 눈으로 본 뒤 --실행을 붙인다.")
    else:
        print(f"다음: 견적 미리 보기 — python -X utf8 docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한/크레딧내기.py \"{꾸러미}\"  (드리미나는 드리미나내기.py)")
    _현장카드출력()
    return 끝


if __name__ == "__main__":
    sys.exit(main())
