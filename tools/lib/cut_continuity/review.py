"""컷 경계와 본보기 견줌, 지시문 검수 기록 및 굽기 전 판 정보."""

import json
import re
from pathlib import Path

from 컨셉주전 import 컨셉배정

from . import _도구폴더
from .prompt_words import 지시문검사
from .acting import 사람지시문검사, 대사빠르기검사
from .sheet import 틀둘, 편날짜, 열기, 컷표읽기, 판의컷
from .dialogue import 립싱크지시문


# ───────── 컷 사이 순간이동(점검표 41 · 2026-11-18 7번 「사랑 한 칸」) ─────────
# 왜: 「문 앞」 뒤 소품 검사는 상태가 바뀌면 「소품행동」 글이 있는지만 봤다. 7번 컷표는 「내려놓는다」 · 「컷 사이에 든 것으로 본다」를 적어 걸림 0이 됐고,
#   받은 영상에는 그 동작이 없었다(도시락이 손 → 책상 → 손으로 순간이동). 유호님 「반찬통이 갑자기 계속 컷 전환될떄마다 순간이동하고」.
#   그리고 「짧은 시험 판」이라며 굽기 전 검수를 건너뛰고 1,892크레딧을 냈다(진단 사례 short-drama-20261026/검수/진단사례_컷사이_20261118).
# ① 화면 밖에서 일어난다고 적은 소품 동작은 동작이 아니다 — 걸림. ② 광고 · 공모전 · 포트폴리오 편은 판 셋부터 굽기 전 검수 결과가 그 컷을 「그대로」로 본 뒤에만 낸다.
#   편 날짜가 경계부터 이후인 편과 편.경계확인 = "필수"인 편은 걸림, 앞선 편은 주의(진행 중인 다른 편의 판을 막지 않으려고 — T20과 같은 문).
경계부터 = "20261118"
관문분야 = ("광고", "공모전", "포트폴리오")
화면밖동작 = re.compile(r"컷 ?사이에|화면 ?밖에서|(?:한|든|놓은|옮긴|내려놓은|집은|가져온|치운) ?것으로 본다|첫 장에 이미")


def _경계등급(seq, 폴더=None):
    편 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    날 = 편날짜(seq, 폴더)
    return "걸림" if 편.get("경계확인") == "필수" or (날 is not None and 날 >= 경계부터) else "주의"


def 화면밖소품동작(seq, 폴더=None):
    """컷표 「소품행동」에 화면 밖 · 컷 사이에서 한 것으로 적은 동작 → [(등급, 컷, 글)]."""
    등급 = _경계등급(seq, 폴더); out = []
    for d in seq.get("detail") or []:
        if not isinstance(d, dict): continue
        for prop, 글 in (d.get("소품행동") or {}).items():
            m = 화면밖동작.search(str(글))
            if m:
                out.append((등급, d.get("cut", "?"), f"소품 「{prop}」을 옮기는 동작을 화면 밖에서 한 것으로 적었다(「{m.group(0)}」) — 보이지 않는 동작은 순간이동이다. "
                                                    "그 동작이 보이는 컷을 넣거나, 앞 판 안에서 동작을 끝내 다음 컷이 그 끝에서 시작하게 하거나, 소품 상태를 앞 컷과 같게 둔다(점검표 41)"))
    return out


지문검수부터 = "20261201"   # 그림지문.json을 쓰는 관문 판 도구를 올린 다음 날 — 이 날부터의 굽기 전 검수는 검수 폴더에 그림지문.json이 있어야 한다


def 시작파일(판폴더):
    """꾸러미 판 폴더의 시작 그림(1_시작.png · jpg · jpeg · webp) | None"""
    판폴더 = Path(판폴더)
    if not 판폴더.is_dir(): return None
    return next((g for g in sorted(판폴더.glob("1_시작.*")) if g.is_file() and g.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")), None)


def 그림지문읽기(검수폴더):
    """검수 폴더의 그림지문.json(관문 판 도구가 판에 실은 그림의 sha1 앞 16자를 직접 쓴다) → {컷: {판: 지문} | "없음"} | None(파일 없음).
    JSON이 아니거나 꼴이 틀리면 모든 컷이 「없음」이고(빈 사전 대신 "깨짐"), 컷마다 값이 {판: 16자 16진수}가 아니면 그 컷이 「없음」이다."""
    f = Path(검수폴더) / "그림지문.json"
    if not f.exists(): return None
    def 겹침없이(쌍들):   # 같은 열쇠가 두 번 적히면 JSON은 앞 값을 버린다 — 어느 지문이 맞는지 모르니 파일을 못 읽은 것으로 본다(다시1 GA5)
        if len({k for k, _ in 쌍들}) != len(쌍들): raise ValueError("같은 열쇠가 두 번 적혔다")
        return dict(쌍들)
    try:
        v = json.loads(f.read_text(encoding="utf-8-sig"), object_pairs_hook=겹침없이).get("컷")
    except (OSError, ValueError, AttributeError):
        return "깨짐"
    if not isinstance(v, dict): return "깨짐"
    out = {}
    for 컷, 판들 in v.items():
        ok = isinstance(판들, dict) and 판들 and all(isinstance(판, str) and 판 and isinstance(h, str) and re.fullmatch(r"[0-9a-f]{16}", h) for 판, h in 판들.items())
        out[str(컷)] = dict(판들) if ok else "없음"
    return out


# ───────── 본보기 견줌의 열린 줄(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 3부 「줄의 상태와 잇기」 · 기록 「구현이 볼 것 1」) ─────────
# tools/관문본보기.js의 줄상태읽기 · 열린줄과 같은 규칙을 한 벌 더 가진다(Node를 부르지 않는다). 규칙을 고치면 두 곳을 함께 고치고
# tests/관문본보기.test.js의 본보기 나무 시험(두 구현이 같은 열린 줄을 읽는지)을 돌린다. 감정 자리 줄만 컷을 세운다(겉의 결은 아무것도 막지 않는다).
_견상태 = ("확인", "유지", "기각", "고쳐짐", "닫힘")
_견열린 = ("채점 전", "견줌 파일 없음", "확인", "유지")


def _견붙임(v):
    import unicodedata
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", "" if v is None else str(v)))


def _견컷(v):
    import unicodedata
    return unicodedata.normalize("NFC", "" if v is None else str(v)).strip()


def _견정수(v):
    if isinstance(v, bool): return None
    if isinstance(v, int): return v
    if isinstance(v, float) and v.is_integer(): return int(v)
    if isinstance(v, str) and re.fullmatch(r"[0-9]+", v): return int(v)
    return None


def _견차림(v):
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, int): return str(v)
    if isinstance(v, float) and v.is_integer(): return str(int(v))
    return ("" if v is None else str(v)).strip()


def _견읽기(파일):
    """JSON 파일 → (있음, 글, 값, 깨짐) — Node의 json읽기와 같게 BOM을 떼고 읽는다"""
    try:
        글 = Path(파일).read_bytes().decode("utf-8", errors="replace")
    except OSError:
        return False, None, None, False
    try:
        return True, 글, json.loads(글[1:] if 글.startswith("﻿") else 글), False
    except ValueError:
        return True, 글, None, True


def _견실림지문(글):
    import hashlib
    글 = 글[1:] if 글.startswith("﻿") else 글
    return hashlib.sha256(글.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def _견실림칸꼴(k):
    """실림 칸 하나 — 칸 이름이 있고 잴장은 목록(이어감은 있으면 목록)이며 잴장이나 이어감에 장이 하나 이상 있다({칸}뿐인 껍데기는 깨짐 · GPT 6.2 재검수 GB2)"""
    if not (isinstance(k, dict) and isinstance(k.get("칸"), str) and k.get("칸").strip()): return False
    잴, 이어 = k.get("잴장"), k.get("이어감")
    if not isinstance(잴, list) or (이어 is not None and not isinstance(이어, list)): return False
    # 잴장 · 이어감의 장은 모두 컷이 빈 글이 아닌 객체다 — 잴장: [{}]는 깨짐(GPT 검수 GB2 · GC4, 관문본보기.js 실림장꼴인가와 같다)
    if not all(_견실림장꼴(j) for j in 잴 + (이어 or [])): return False
    return bool(잴) or bool(이어)


def _견실림장꼴(j):
    return isinstance(j, dict) and isinstance(j.get("컷"), str) and bool(j.get("컷").strip())


def _견실림꼴(v):
    """견줌실림.json의 꼴 — 판이 1이고 칸이 목록이며 칸마다 _견실림칸꼴이다(관문본보기.js 실림꼴인가와 같다 · GPT 검수 GB11 · 6.2 재검수 GB2)"""
    return (isinstance(v, dict) and v.get("판") == 1 and not isinstance(v.get("판"), bool) and isinstance(v.get("칸"), list)
            and len(v.get("칸")) > 0 and all(_견실림칸꼴(k) for k in v.get("칸")))   # 칸: [] 껍데기도 깨짐(origin-261205-video-gate-e GD1)


def _견줌열린줄(편폴더, 관문, 컷표컷=None):
    """편의 검수/<관문>_* 폴더(결과.json이 객체로 읽히는 것, 이름 차례)를 읽어 감정 자리 줄의 지금 상태 → {컷: 상태}(상태가 있는 컷만, 컷표컷을 주면 그 컷만).
    밑 상태(확인 · 유지 · 기각 · 고쳐짐 · 닫힘)를 덮는 상태(채점 전 · 견줌 파일 없음)가 있으면 덮는 상태가 지금 상태다. 폴더마다 (1) 실림이 없거나 꼴이 깨졌는데
    결과에 「견줌」 기록(빈 목록 · 어느 칸 항목이든)이 있거나 실림이 깨졌으면 그 결과의 컷별을 견줌 파일 없음으로 덮고 (2) 감정 자리를 실은 전체 회차면 견줌 파일 없음 덮개를 모두 걷고 (3) 실렸는데 상태가 적히지 않은 컷은
    그 실림으로 채점하지 않았거나 그 묶음에 답이 하나도 없었으면 채점 전, 채점했으면 잴 장은 두 차림이 모두 받아졌을 때 · 이어감 컷은 그대로 덮개를 걷고 (4) 견줌결과에 적힌 상태가 밑 상태가 된다.
    (4)의 적힌 상태는 그 실림으로 채점했을 때의 줄, 또는 정하기로 적은 줄 가운데 그 장이 지금 실린 장과 같은 것만 읽는다(GPT 검수 GB8 · GB10 · GB11 · GE5 · GE6)."""
    검수 = Path(편폴더) / "검수"
    try:
        이름들 = sorted(p.name for p in 검수.iterdir() if p.is_dir())
    except OSError:
        return {}
    import unicodedata
    상태 = {}

    def 자리(c):
        # 확정지문 — 마지막으로 정상 판정된 장의 지문(두 차림 모두 받아 상태 없이 끝난 장 포함, GA2 · GA12 · 관문본보기.js와 같다)
        return 상태.setdefault(c, {"S": None, "S지문": None, "O": None, "확정지문": None})
    감정 = _견붙임("감정 자리")
    for 이름 in 이름들:
        if not unicodedata.normalize("NFC", 이름).startswith(f"{관문}_"):
            continue
        폴더 = 검수 / 이름
        있음, _, 결과, 깨짐 = _견읽기(폴더 / "결과.json")
        if not 있음 or 깨짐 or not isinstance(결과, dict):
            continue
        있음, 실림글, 실림, 깨짐 = _견읽기(폴더 / "견줌실림.json")
        실림 = 실림 if 있음 and not 깨짐 and _견실림꼴(실림) else None
        실림깨짐 = 있음 and 실림 is None   # 꼴이 깨진 실림({} 따위)은 없는 것과 같게 읽는다(GB11)
        실림지문 = _견실림지문(실림글) if 실림 is not None else None
        있음, _, 견결, 깨짐 = _견읽기(폴더 / "견줌결과.json")
        견결 = 견결 if 있음 and not 깨짐 and isinstance(견결, dict) else None
        감정칸들 = [k for k in (실림.get("칸") if 실림 is not None and isinstance(실림.get("칸"), list) else []) if isinstance(k, dict) and _견붙임(k.get("칸")) == 감정]
        채점됨 = bool(견결 is not None and 실림지문 and isinstance(견결.get("실림지문"), str) and 견결.get("실림지문") == 실림지문)
        결과줄 = [z for z in (견결.get("줄") if 견결 is not None and isinstance(견결.get("줄"), list) else []) if isinstance(z, dict)]
        실린지문 = {}
        for k in 감정칸들:
            for j in (k.get("잴장") if isinstance(k.get("잴장"), list) else []) + (k.get("이어감") if isinstance(k.get("이어감"), list) else []):
                if isinstance(j, dict) and _견컷(j.get("컷")): 실린지문[_견컷(j.get("컷"))] = j.get("지문")
        적힌 = {}
        for z in 결과줄:
            if _견붙임(z.get("칸")) != 감정: continue
            c = _견컷(z.get("컷"))
            if not (c and isinstance(z.get("상태"), str) and z.get("상태") in _견상태): continue
            # 지금 실림으로 채점하지 않았으면 앞 채점의 자동 판정은 이번 실림의 상태가 아니다(GB8 · GE5). 정하기 줄은 지금 실린 장과 같을 때만 잇는다
            정한 = isinstance(z.get("정한때"), str) and z.get("정한때")
            if not 채점됨 and not (정한 and (c not in 실린지문 or 실린지문[c] == z.get("장지문"))): continue
            적힌[c] = z
        견줌칸 = 결과.get("견줌")
        # 실림이 없거나 깨졌는데 결과에 「견줌」 기록이 있다(겉의 결 항목만이어도 — 감정 자리가 이어감으로만 실렸을 수 있다, GE6), 또는 실림이 깨졌다(GB11)
        # 결과에 감정 자리 견줌 기록이 있는데 실림에 감정 자리 칸이 통째로 없어도 실림이 없는 것과 같다(GA15)
        # 「견줌」이 빈 목록인 이어감 회차는 결과에 감정 자리 흔적이 없다 — 견줌결과에 감정 자리 줄 · 묶음이 있는데 지금 실림에 감정 자리 칸이 없어도
        # 실림이 바뀐(겉의 결만 남은) 것이라 그 회차의 감정 자리 판정을 잃는다. 앞 회차의 옛 판정이 되살아나지 않게 견줌 파일 없음으로 덮는다(GPT 마감 검수 GE1)
        못이은목록 = {_견컷(x) for x in (견결.get("못이은컷") if 견결 is not None and isinstance(견결.get("못이은컷"), list) else []) if _견컷(x)}
        견결감정컷 = {_견컷(z.get("컷")) for z in 결과줄 if _견붙임(z.get("칸")) == 감정 and _견컷(z.get("컷"))} | 못이은목록
        견결감정 = bool(견결감정컷) or any(isinstance(m, dict) and _견붙임(m.get("칸")) == 감정 for m in (견결.get("묶음") if 견결 is not None and isinstance(견결.get("묶음"), list) else []))
        감정빠짐 = 실림 is not None and not 감정칸들 and (
            (isinstance(견줌칸, list) and any(isinstance(x, dict) and _견붙임(x.get("칸")) == 감정 for x in 견줌칸)) or 견결감정)
        if (실림 is None and (isinstance(견줌칸, list) or 실림깨짐)) or 감정빠짐:
            for x in (결과.get("컷별") if isinstance(결과.get("컷별"), list) else []):
                if isinstance(x, dict) and x.get("cut"):
                    c = _견컷(x.get("cut"))
                    if c: 자리(c)["O"] = "견줌 파일 없음"
            if 감정빠짐:
                for c in 견결감정컷: 자리(c)["O"] = "견줌 파일 없음"
        if 감정칸들 and 결과.get("다시") is not True:
            for s in 상태.values():
                if s["O"] == "견줌 파일 없음": s["O"] = None
        # 바뀐 실림(지금 실림으로 채점하지 않음)에 다른 감정 자리 컷은 남고 앞 채점의 컷 하나만 빠졌어도 그 컷의 판정을 잃는다 — 견줌 파일 없음으로 덮어
        # 앞 회차의 옛 닫힘이 되살아나지 않게 한다(origin-261205-…-close-r2 GA15 · 관문본보기.js와 같다)
        if 실림 is not None and not 채점됨 and not 감정빠짐:
            for c in 견결감정컷:
                if c not in 실린지문 and c not in 적힌: 자리(c)["O"] = "견줌 파일 없음"
        묶음들 = [m for m in (견결.get("묶음") if 견결 is not None and isinstance(견결.get("묶음"), list) else []) if isinstance(m, dict)]

        def 답없음(칸, 묶음):
            """그 칸 · 묶음의 어느 차림에도 답이 없었나 — 묶음 줄이 없거나 모두 답 없음 · 못 연 그림으로 버려졌다(GB10)"""
            if 묶음 is None: return True
            줄 = [m for m in 묶음들 if _견붙임(m.get("칸")) == _견붙임(칸) and _견정수(m.get("묶음")) == 묶음]
            return not any(m.get("받음") is True or (isinstance(m.get("버린갈래"), str) and m.get("버린갈래") not in ("답 없음", "못 연 그림", "옛 답", "받지 않는 모델")) for m in 줄)

        결과줄 = [z for z in (견결.get("줄") if 견결 is not None and isinstance(견결.get("줄"), list) else []) if isinstance(z, dict)]

        def 두차림(칸, 묶음, 수):
            if 묶음 is None: return False
            return all(any(_견붙임(m.get("칸")) == _견붙임(칸) and _견정수(m.get("묶음")) == 묶음 and _견차림(m.get("차림")) == str(c) and m.get("받음") is True for m in 묶음들) for c in range(1, 수 + 1))

        def 두차림같음(컷, 지문):
            for z in 결과줄:
                if _견붙임(z.get("칸")) == 감정 and _견컷(z.get("컷")) == 컷 and z.get("장지문") == 지문 and isinstance(z.get("가린쪽"), list):
                    쪽 = z["가린쪽"]
                    받은 = [v for v in 쪽 if v is not None]
                    return bool(받은) and len(받은) == len(쪽) and (all(v == "좋은 쪽" for v in 받은) or all(v == "나쁜 쪽" for v in 받은))
            return False

        for k in 감정칸들:
            n = _견정수(k.get("차림수"))
            수 = n if n is not None and n >= 1 else 2
            for j in (k.get("잴장") if isinstance(k.get("잴장"), list) else []):
                if not isinstance(j, dict): continue
                c = _견컷(j.get("컷"))
                if not c or c in 적힌: continue
                s = 자리(c)
                둘받음 = 두차림(k.get("칸"), _견정수(j.get("묶음")), 수)
                둘같음 = 둘받음 and 두차림같음(c, j.get("지문"))
                if not 채점됨 or 답없음(k.get("칸"), _견정수(j.get("묶음"))): s["O"] = "채점 전"
                elif 둘같음: s["O"] = None; s["확정지문"] = j.get("지문")
                # 두 차림을 다 받아 갈린(참고) 장은 확정지문을 세우지 않는다(GB1) — 앞 닫힌 상태가 다른 장의 것이면 채점 전으로 세워 앞 닫힘이 새 장에 이어지지 않게 한다.
                elif 둘받음:
                    if s["O"] is None and s["S"] in ("기각", "닫힘", "고쳐짐") and s["S지문"] != j.get("지문"): s["O"] = "채점 전"
                # 두 차림을 다 받지 못했는데 판정이 하나도 없는 컷은 채점 전이다(GPT 6.2 재검수 GC4). 앞 닫힌 상태(기각 · 닫힘 · 고쳐짐)가 다른 장에 내린 것이어도
                # 이 장은 아무도 가리지 않았으니 채점 전이다(GPT 검수 GC3) — 관문본보기.js 못가린장채점전과 같다
                elif s["O"] is None and (s["S"] is None or (s["S"] in ("기각", "닫힘", "고쳐짐") and s["S지문"] != j.get("지문"))): s["O"] = "채점 전"
            못이은 = {_견컷(x) for x in (견결.get("못이은컷") if 견결 is not None and isinstance(견결.get("못이은컷"), list) else []) if _견컷(x)}
            for j in (k.get("이어감") if isinstance(k.get("이어감"), list) else []):
                if not isinstance(j, dict): continue
                c = _견컷(j.get("컷"))
                if not c or c in 적힌: continue
                # 채점했어도 앞 판정을 찾지 못해 잇지 못한 컷(못이은컷)은 채점 전이다(GPT 검수 GB3 · 관문본보기.js와 같다)
                # 앞 유효 판정(S)이 없는 컷의 덮개(견줌 파일 없음)는 이어감 채점만으로 걷지 않는다(origin-261205-video-gate-e GC2)
                s = 자리(c)
                같은장 = s["확정지문"] is not None and s["확정지문"] == j.get("지문")
                if not (채점됨 and c not in 못이은): s["O"] = "채점 전"
                # 채점 전 덮개는 앞 판정이 이 장에 내린 것이거나 열린 상태(확인 · 유지)일 때만 걷는다 — 다른 장의 닫힌 판정으로 걷으면
                # 갈려 채점 전이던 새 장 위로 옛 장의 닫힘이 되살아난다(origin-261205-…-close-r2 GA8 · 관문본보기.js와 같다)
                elif (같은장 if s["O"] == "견줌 파일 없음" else (같은장 or (s["S"] is not None and (s["S"] not in ("기각", "닫힘", "고쳐짐") or s["S지문"] == j.get("지문"))))): s["O"] = None
        for c, z in 적힌.items():
            s = 자리(c); s["S"] = z["상태"]; s["S지문"] = z.get("장지문"); s["O"] = None; s["확정지문"] = z.get("장지문")
    표 = None if 컷표컷 is None else set(컷표컷)
    return {c: (s["O"] or s["S"]) for c, s in 상태.items() if (s["O"] or s["S"]) and (표 is None or c in 표)}


def 관문결과검사(seq, 표경로, 컷들, 판수, 그림폴더=None, 구운판=None):
    """광고 · 공모전 · 포트폴리오 편(편.분야)의 판을 내기 전에 굽기 전 검수(/굽기전검수) 결과가 그 컷을 「그대로」로 봤는지 → [(등급, 글)].
    결과는 <편>/검수/굽기전_*/결과.json(나중 결과가 앞 결과를 덮는다 · 「다시」 포함). 검수가 본 그림은 같은 폴더의 그림지문.json이다
    (관문 판 도구가 직접 쓴다 — 에이전트가 옮기지 않는다 · 설계 검토 11-30 「영상남은넷」). 견줄 그림은 구운판([(판 id, 판 폴더, 컷들)] — 내기 도구가 낼 꾸러미의 판)을
    주면 그 판의 주인 컷에서 실제로 구울 1_시작, 없거나 남의 판을 이어 쓰는 컷이면 컷표의 콘티 그림(판마다)이다. _판.json은 읽지 않는다.
    판 이름이 기록에 있으면 그 판의 지문과 같아야 하고(두 판 그림을 맞바꿔도 잡는다), 없는 판(이름을 바꾼 판 · 대안 판)은 그 컷의 지문 가운데 하나여야 한다.
    어긋남은 처방이 다른 세 줄이다 — 꾸러미 판에 1_시작이 없음(시작 그림 칸을 채우고 꾸러미를 다시 짓는다), 1_시작은 다르지만 지금 콘티 그림이 기록과 같음
    (꾸러미가 옛 그림 — 꾸러미만 다시 짓는다), 그 밖(검수 뒤에 그림이 바뀜 — 다시 검수). 그림지문.json이 있거나 폴더 날짜가 지문검수부터 이후인 검수에서
    그 컷의 지문을 못 읽으면 「지문을 못 읽은 컷」, 그 앞 검수는 결과 파일 시각과 콘티 그림으로 견준다. 판 둘 이하(첫 시험 · 다시 낸 한두 판)는 주의, 셋부터 걸림(편 날짜 문은 _경계등급)."""
    편 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    폴더 = Path(표경로).resolve().parent
    분야 = str(편.get("분야") or "").strip()
    if 분야 not in 관문분야:
        if not 분야 and _경계등급(seq, 폴더) == "걸림":
            return [("주의", f"컷표 「편」에 「분야」가 없다 — {' · '.join(관문분야)} · SNS · 기타 가운데 하나를 적는다(광고 · 공모전 · 포트폴리오는 굽기 전 검수를 거친 뒤에 낸다)")]
        return []
    컷들 = [c for c in dict.fromkeys(컷들) if c]
    if not 컷들: return []
    판정, 때, 본 = {}, {}, {}
    for f in sorted(폴더.glob("검수/굽기전_*/결과.json")):   # 폴더 이름(굽기전_YYYYMMDD-HHmm) 순서 = 시각 순서 — 나중 것이 덮는다
        try:
            r = json.loads(f.read_text(encoding="utf-8-sig")); 결과때 = f.stat().st_mtime
        except Exception:
            continue
        지문표 = 그림지문읽기(f.parent)
        m = re.search(r"굽기전_(\d{8})", f.parent.name)
        새검수 = 지문표 is not None or (bool(m) and m.group(1) >= 지문검수부터)
        # 모델 확인이 맞음이 아닌 회차(받지 않는 모델 · 못 본 컷 · 다시 검수에서 요청한 컷이 판목록에 없음)는 쓰지 않는 결과다 — 그 회차의 「그대로」를 채택하지 않고,
        # 컷별의 컷과 판에없는컷 모두 「검수 무효」로 덮어 앞 회차의 「그대로」로 넘어가지 못하게 한다(origin-261205-…-close-r2 GA5)
        모델확인 = r.get("모델확인") if isinstance(r, dict) else None
        무효 = isinstance(모델확인, dict) and 모델확인.get("맞음") is False
        if 무효:
            무효컷 = [str(x["cut"]) for x in (r.get("컷별") or []) if isinstance(x, dict) and x.get("cut")]
            무효컷 += [str(c) for c in (모델확인.get("판에없는컷") if isinstance(모델확인.get("판에없는컷"), list) else []) if c]
            for c in 무효컷:
                판정[c] = "검수 무효"; 때[c] = 결과때; 본[c] = None
            continue
        for x in r.get("컷별") or []:
            if isinstance(x, dict) and x.get("cut"):
                c = str(x["cut"]); 판정[c] = str(x.get("판정") or ""); 때[c] = 결과때
                본[c] = (지문표.get(c) or "없음") if isinstance(지문표, dict) else ("없음" if 새검수 else None)
    읽은 = 열기(seq, 폴더, 그림폴더 or 폴더 / "정지"); k = 컷표읽기()
    주인 = lambda 판id, 판컷들: 읽은.판주인(str(판id)) or ((판컷들 or [None])[0])

    def 맞나(기록, 판id, p):
        h = (k.파일지문(p) or "")[:16]
        return (기록[판id] == h) if 판id in 기록 else (h in 기록.values())
    못봄, 고칠것, 바뀜, 지문없음, 옛꾸러미, 시작없음 = [], [], [], [], [], []
    for c in 컷들:
        if c not in 판정:
            못봄.append(c); continue
        if 판정[c] != "그대로":
            고칠것.append(f"{c}({판정[c]})"); continue
        if 본[c] == "없음": 지문없음.append(c); continue
        콘티 = [(str(판값), 읽은.콘티그림(c, 판값).경로) for 판값 in dict.fromkeys(읽은.판(d) for d in 읽은.토막(c))]   # 한 컷이 판을 둘 쓰면 판마다(다시1 GA1 · GA5)
        if not isinstance(본[c], dict):   # 지문이 없는 옛 검수 — 시각으로 보니 컷표의 콘티 그림(꾸러미 사본은 검수 뒤에 지어 늘 새것이다)
            if any(p is None or not Path(p).is_file() or Path(p).stat().st_mtime > 때[c] for _, p in 콘티): 바뀜.append(c)
            continue
        콘티맞음 = all(p is not None and Path(p).is_file() and 맞나(본[c], 판id, p) for 판id, p in 콘티)
        # 꾸러미 판은 그 판의 주인 컷에서만 견준다 — 남의 판을 이어 쓰는 컷(M이 판 A)은 자기 콘티 그림으로 본다(영상남은넷b GA1)
        꾸러미 = [(str(판id), 시작파일(판폴더)) for 판id, 판폴더, 판컷들 in (구운판 or []) if c in (판컷들 or []) and 주인(판id, 판컷들) == c]
        if not 꾸러미:
            if not 콘티맞음: 바뀜.append(c)
            continue
        # 자기 판과 남의 판을 함께 쓰는 컷 — 꾸러미로 보지 않는 판(남의 판 토막)은 콘티 그림으로 본다(다시1 GA1)
        꾸러미판 = {판id for 판id, _ in 꾸러미}
        if not all(p is not None and Path(p).is_file() and 맞나(본[c], 판id, p) for 판id, p in 콘티 if 판id not in 꾸러미판): 바뀜.append(c); continue
        if any(p is None for _, p in 꾸러미): 시작없음.append(c); continue
        if all(맞나(본[c], 판id, p) for 판id, p in 꾸러미): continue
        (옛꾸러미 if 콘티맞음 else 바뀜).append(c)
    # 본보기 견줌의 열린 줄 — 워크플로의 판정이 「그대로」여도 열린 감정 자리 줄이 있는 컷은 세운다(견줌 파일이 없는 편은 아무것도 더하지 않는다)
    견줌서있음, 견줌채점전, 견줌파일없음, 견줌못읽음 = [], [], [], ""
    try:
        표컷 = [c for c in (_견컷(d.get("cut")) for d in (seq.get("detail") or []) if isinstance(d, dict)) if c]
        견줌 = _견줌열린줄(폴더, "굽기전", 표컷)
    except Exception as e:   # 읽다 멈추면 막는 쪽으로 — 서 있는 컷을 놓치지 않는다
        견줌, 견줌못읽음 = {}, f"{type(e).__name__}: {e}"
    for c in 컷들:
        s = 견줌.get(_견컷(c))
        if s in ("확인", "유지"): 견줌서있음.append(f"{c}({s})")
        elif s == "채점 전": 견줌채점전.append(c)
        elif s == "견줌 파일 없음": 견줌파일없음.append(c)
    if not (못봄 or 고칠것 or 바뀜 or 지문없음 or 옛꾸러미 or 시작없음 or 견줌서있음 or 견줌채점전 or 견줌파일없음 or 견줌못읽음): return []
    등급 = "주의" if 판수 <= 2 else _경계등급(seq, 폴더)
    말 = []
    if 못봄: 말.append(f"굽기 전 검수가 보지 않은 컷 {' · '.join(못봄)}")
    if 고칠것: 말.append(f"검수가 고치라고 한 컷 {' · '.join(고칠것)}")
    if 바뀜: 말.append(f"검수 뒤에 시작 그림이 바뀐 컷 {' · '.join(바뀜)}(다시 검수한다)")
    if 지문없음: 말.append(f"검수가 본 그림의 지문을 못 읽은 컷 {' · '.join(지문없음)}(검수 폴더에 그림지문.json이 없거나 그 컷이 없다 — 지문을 쓰는 관문 판으로 다시 검수한다)")
    if 옛꾸러미: 말.append(f"꾸러미의 시작 그림이 검수가 본 그림보다 옛것인 컷 {' · '.join(옛꾸러미)}(지금 콘티 그림은 검수가 본 그대로다 — 다시 검수하지 않고 tools/꾸러미만들기.py <편> --실행으로 꾸러미만 다시 짓는다)")
    if 시작없음: 말.append(f"꾸러미에 시작 그림이 없는 컷 {' · '.join(시작없음)}(컷표 「시작그림」 칸을 채우고 꾸러미를 다시 짓는다)")
    if 견줌서있음: 말.append(f"견줌으로 서 있는 컷 {' · '.join(견줌서있음)} — 확인은 검수 세션이 그 장과 견준 두 장을 열어 tools/관문본보기.js 정하기로 유지나 기각을 적고, 유지는 고칠 곳대로 고친 뒤 다시 검수한다")
    if 견줌채점전: 말.append(f"견줌 채점 전인 컷 {' · '.join(견줌채점전)} — 검수 세션에 넘겨 tools/관문본보기.js 채점 <검수 폴더>를 돌리게 한다(메모와 열쇠는 검수 세션의 사본에만 있다)")
    if 견줌파일없음: 말.append(f"견줌 파일이 없는 컷 {' · '.join(견줌파일없음)} — 검수 세션에 넘긴다(그 회차의 견줌실림.json을 되살리거나 다시 검수한다. 그 장을 열어 정하기로 정할 수도 있다)")
    if 견줌못읽음: 말.append(f"견줌 줄을 읽지 못했다({견줌못읽음}) — 검수 세션에 넘겨 node tools/관문본보기.js 열린줄 <편> --관문 굽기전으로 서 있는 컷을 본다")
    다시 ="다시 검수는 제작 세션이 검수 세션에 「/굽기전검수 [다시] <편> <컷…>」을 넘기고 고칠 표를 고친 뒤 낸다. " if (못봄 or 고칠것 or 바뀜 or 지문없음) else ""   # 꾸러미만 고칠 일에는 다시 검수를 권하지 않는다
    return [(등급, f"{분야} 편은 굽기 전 검수가 「그대로」로 본 컷만 판 셋 이상으로 낸다 — {' / '.join(말)}. "
                  f"{다시}판 둘 이하 첫 시험은 주의로 지나간다(11-18 7번 「사랑 한 칸」)")]


# ───────── 지시문 검수(11-25 유호님 「지시문도 자체 검수자가 있어야할것같아 … 그래야 영상만들때 토큰을 낭비하지않을테니까」) ─────────
# 왜: 받은 뒤 · 마감에서 다시 구운 까닭의 절반은 굽기 전에 지시문 글에서 이미 보였다(youthup C03 「other felt children」 한 마디 → 배경 아이가 바뀜,
#   C05 「노란 모자가 튀어나온다」 → 다른 사람이 나옴, C07 「his left」 → 고개가 반대로). 뜻을 읽어야 보이는 자리라 정규식으로 가르지 않고
#   맥락 없는 검수자(.claude/agents/video-prompt-review.md)가 지시문 흠 표(docs/마케팅/제작양식/영상양식/지시문_흠표.md)로 판마다 본다. 이 검사는 그 결과가 있는지만 본다.
# 결과: <편>/검수/지시문검수_*/결과.json(tools/지시문검수판.py 적기가 쓴다). 지금 글과 지문이 같은 가장 나중 기록의 판정이 「그대로」인 판만 낸다.
# 편 날짜가 지시문검수부터 이후인 편과 편.경계확인 = "필수"인 편은 걸림, 앞선 편은 주의(진행 중인 편의 판을 막지 않는다), 날짜를 못 읽는 편은 보지 않는다.
지시문검수부터 = "20261125"


def 지시문지문(글):
    """지시문 글 → 열여섯 자 지문. 줄끝(CRLF · LF) · 줄 끝 빈칸 · 앞뒤 빈 줄은 지문에 넣지 않는다 — 검수가 본 글과 낼 글이 같은지만 본다."""
    import hashlib
    줄 = [l.rstrip() for l in str(글 or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    return hashlib.sha256("\n".join(줄).strip().encode("utf-8")).hexdigest()[:16]


_검수영문회사표 = {
    "gemini": "gemini", "carbon": "gemini", "neon": "gemini", "argon": "gemini", "flash": "gemini", "google": "gemini",
    "gpt": "gpt", "codex": "gpt", "openai": "gpt", "sol": "gpt", "astra": "gpt", "o1": "gpt", "o3": "gpt", "o4": "gpt",
    "claude": "claude", "opus": "claude", "fable": "claude", "sonnet": "claude", "haiku": "claude", "anthropic": "claude",
}
_검수한글회사식 = (
    ("gemini", re.compile(r"(?:제미나이|카본|네온|아르곤|플래시)")),
    ("gpt", re.compile(r"(?:오픈에이아이|코덱스)")),
    ("claude", re.compile(r"(?:클로드|오퍼스|페이블|소넷|하이쿠|앤트로픽)")),
)


def _문자열회사들(글):
    s = str(글 or "").strip().lower()
    if not s:
        return set()
    out = set()
    for t in re.findall(r"[a-z]+[0-9]*", s):
        if t in _검수영문회사표:
            out.add(_검수영문회사표[t])
        else:
            base = re.sub(r"[0-9]+$", "", t)
            if base in _검수영문회사표 and base not in ("o", "sol"):
                out.add(_검수영문회사표[base])
    for 회사, 식 in _검수한글회사식:
        if 식.search(s):
            out.add(회사)
    return out


def _회사들찾기(값):
    목록 = list(값) if isinstance(값, (list, tuple, set)) else ([값] if isinstance(값, str) and 값.strip() else [])
    out = set()
    for 항목 in 목록:
        out |= _문자열회사들(항목)
    return out


def _단일회사(이름):
    찾음 = _회사들찾기(이름)
    return next(iter(찾음)) if len(찾음) == 1 else None


def _현재편작성회사들(seq, 폴더, 날):
    편칸 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    현재 = _회사들찾기(편칸.get("지시문작성자")) | _회사들찾기(편칸.get("전반주전"))
    if not 날 or 날 >= "20261201":
        컨셉 = str(seq.get("컨셉") or "").strip()
        사전경로 = _도구폴더.parent / "docs" / "마케팅" / "제작양식" / "영상양식" / "컨셉주전.json"
        if 컨셉 and 사전경로.is_file():
            try:
                사전 = json.loads(사전경로.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                사전 = {}
            항목 = 컨셉배정(사전, 컨셉, 날)
            기본 = _회사들찾기(항목.get("지시문주전")) or _회사들찾기(항목.get("전반전"))
            공동 = len(기본) > 1 and ("공동" in str(항목.get("방식") or ""))
            if 공동 and (not 현재 or 현재.issubset(기본)):
                현재 |= 기본
            elif not 현재 and len(기본) == 1:
                현재 = set(기본)
    return 현재


def 그림지문열쇠(폴더, 경로):
    import os as _os
    import unicodedata
    폴더본 = Path(폴더).resolve()
    대상 = Path(경로)
    q = (대상 if 대상.is_absolute() else (폴더본 / 대상)).resolve()
    try:
        상대 = q.relative_to(폴더본).as_posix()
        return unicodedata.normalize("NFC", 상대)
    except ValueError:
        글 = unicodedata.normalize("NFC", q.as_posix())
        return 글.lower() if _os.name == "nt" else 글


def 판그림슬롯지문사전(폴더, seq, 컷들):
    """판에 속한 컷들의 모든 토막 · 칸 · 순번별(컷\t토막\t칸\t순번\t경로) 파일 지문을 빠짐없이 모은다."""
    k = 컷표읽기()
    읽은 = 열기(seq, 폴더)
    사전 = {}
    for c in 컷들 or []:
        for t_idx, d in enumerate(읽은.토막(c)):
            for 칸 in ("시작그림", "끝그림"):
                for idx, v in enumerate(k.그림글들(d, 칸)):
                    p = k.그림경로(v, 폴더)
                    if p is None:
                        continue
                    정규경로 = 그림지문열쇠(폴더, p)
                    사전[f"{c}\t{t_idx}\t{칸}\t{idx}\t{정규경로}"] = k.파일지문(p) if p.is_file() else None
    return 사전


def 지시문검수기록(폴더):
    """편 폴더 → {판 id: [(지문, 판정, 결과 파일 시각, 그림지문 dict|None, 판본, 모델들, 기록작성자들)]}."""
    기록 = {}
    for f in sorted(Path(폴더).glob("검수/지시문검수_*/결과.json"), key=lambda p: p.parent.name, reverse=True):
        try:
            r = json.loads(f.read_text(encoding="utf-8-sig"))
            때 = f.stat().st_mtime
        except (OSError, ValueError):
            continue
        판 = r.get("판") if isinstance(r, dict) else None
        판본 = r.get("판본") if isinstance(r, dict) else None
        검수자 = r.get("검수자") if isinstance(r, dict) and isinstance(r.get("검수자"), dict) else {}
        상위모델들 = []
        if isinstance(검수자.get("모델들"), list):
            상위모델들.extend(str(m).strip() for m in 검수자["모델들"] if str(m).strip())
        elif str(검수자.get("모델") or "").strip():
            상위모델들.extend(s.strip() for s in str(검수자["모델"]).split(",") if s.strip())
        기록작성 = _회사들찾기(검수자.get("작성자들") or 검수자.get("작성자"))
        if not isinstance(판, dict):
            continue
        for 이름, x in 판.items():
            if isinstance(x, dict) and isinstance(x.get("지문"), str):
                그림지문 = x.get("그림지문") if isinstance(x.get("그림지문"), dict) else None
                판모델 = [str(x["모델"]).strip()] if str(x.get("모델") or "").strip() else list(상위모델들)
                기록.setdefault(str(이름), []).append((x["지문"], str(x.get("판정") or ""), 때, 그림지문, 판본, 판모델, 기록작성))
    return 기록


def 지시문검수결과검사(seq, 폴더, 판들):
    """판들: [(판 id, 지시문 글, 컷들)] — 틀 2 컷표에 이어진 판(소리만 · 프리비즈는 넣지 않는다). → [(등급, 판 id, 글)]."""
    if not 판들:
        return []
    편 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    날 = 편날짜(seq, 폴더)
    if 편.get("경계확인") == "필수" or (날 is not None and 날 >= 지시문검수부터):
        등급 = "걸림"
    elif 날 is not None:
        등급 = "주의"
    else:
        return []
    기록 = 지시문검수기록(폴더)
    k = 컷표읽기()
    읽은 = 열기(seq, 폴더)
    타사필수 = bool(날 is not None and 날 >= "20261201")
    현재작성 = _현재편작성회사들(seq, 폴더, 날)

    def 바뀐그림(컷들, 때, 기대그림지문, 판본):
        if 판본 == 2:
            if 기대그림지문 is None:
                return ["그림 지문 누락"]
            기대정규 = {}
            for 슬롯키, 값 in 기대그림지문.items():
                조각 = str(슬롯키).split("\t", 4)
                if len(조각) != 5:
                    return ["그림 지문 구판 형식"]
                기대정규[f"{조각[0]}\t{조각[1]}\t{조각[2]}\t{조각[3]}\t{그림지문열쇠(폴더, 조각[4])}"] = 값
            지금사전 = 판그림슬롯지문사전(폴더, seq, 컷들)
            if 지금사전 == 기대정규:
                return []
            변동슬롯 = (set(지금사전.keys()) ^ set(기대정규.keys())) | {s for s in 지금사전 if s in 기대정규 and 지금사전[s] != 기대정규[s]}
            라벨들 = []
            for s in sorted(변동슬롯):
                조각 = s.split("\t", 4)
                라벨 = f"{조각[0]} {조각[2]}" if len(조각) >= 3 else s
                if 라벨 not in 라벨들:
                    라벨들.append(라벨)
            return 라벨들 or ["그림 지문 불일치"]
        out = []
        for c in 컷들:
            for 칸 in ("시작그림", "끝그림"):   # 그림지문이 없는 11-25 옛 결과만 파일 시각으로 견준다
                for v in dict.fromkeys(v for d in 읽은.토막(c) for v in k.그림글들(d, 칸)):
                    p = k.그림경로(v, 폴더)
                    if p is not None and p.is_file() and p.stat().st_mtime > 때:
                        out.append(f"{c} {칸}")
                        break
        return out

    def 검수회사오류(맞은판본, 맞은모델들, 기록작성들):
        비교작성 = 현재작성 | 기록작성들
        if not (타사필수 or (맞은판본 == 2 and 비교작성)):
            return None
        if not 비교작성:
            return "지시문 작성 회사가 기록되지 않았다"
        if not 맞은모델들:
            return "검수 모델이 기록되지 않았다"
        for m in 맞은모델들:
            mc = _단일회사(m)
            if not mc:
                return f"검수 모델({m})의 회사를 판별할 수 없다"
            if mc in 비교작성:
                return f"같은 회사 모델({m})이 {', '.join(sorted(비교작성))} 작성 지시문을 자기 검수한 결과다"
        return None

    def 검수문제(이름, 글, 컷들):
        지문 = 지시문지문(글)
        있음 = 기록.get(str(이름)) or []
        맞음 = next(((g, t, fp, ver, mods, auths) for f지문, g, t, fp, ver, mods, auths in 있음 if f지문 == 지문), None)
        if not 맞음:
            if 있음:
                return f"지시문 검수 뒤에 글이 바뀌었다 — 바뀐 판만 다시 받는다(tools/지시문검수판.py 판 <편> --판 {이름})"
            return "지시문 검수를 받지 않았다"
        if 맞음[0] != "그대로":
            return f"지시문 검수가 「{맞음[0]}」으로 봤다 — 결과.json의 고칠 문장대로 고친 뒤 그 판만 다시 받는다"
        _, 맞은때, 맞은지문, 맞은판본, 맞은모델들, 기록작성들 = 맞음
        if 타사필수 and (맞은판본 != 2 or 맞은지문 is None):
            return f"12-01 이후 편은 그림 지문과 타사 검수 모델이 담긴 새 지시문 검수 결과(판본 2)가 필요하다 — 다시 받는다(tools/지시문검수판.py 검수 <편> --판 {이름})"
        타사오류 = 검수회사오류(맞은판본, 맞은모델들, 기록작성들)
        if 타사오류:
            return f"{타사오류} — 타사 눈으로 다시 받는다(tools/지시문검수판.py 검수 <편> --판 {이름})"
        바뀐 = 바뀐그림(컷들 or [], 맞은때, 맞은지문, 맞은판본)
        if not 바뀐:
            return None
        return f"지시문 검수 뒤에 그림이 바뀌었다({' · '.join(바뀐)}) — 그 판만 다시 받는다(tools/지시문검수판.py 판 <편> --판 {이름})"

    out = []
    for 이름, 글, 컷들 in 판들:
        왜 = 검수문제(이름, 글, 컷들)
        if 왜 is None:
            continue
        out.append((등급, str(이름), f"{왜}. 굽기 전에는 지시문 검수자(에이전트 video-prompt-review)가 「그대로」로 본 판만 낸다 — docs/마케팅/제작양식/영상양식/지시문_흠표.md(11-25)"))
    return out


def 굽기전검사(지시문글, 실내=None, 인물=None, 소리만=False, 박자최소=1, 립싱크=True, 소리설정=None, 판길이=None):
    """내기 도구(크레딧내기.py · 드리미나내기.py)가 내기 전에 부른다 — 지시문검사(물건 · 실내) + 사람지시문검사(정지 낱말 · 박자 · ACTION 칸 · 시작 첫 줄) + 대사빠르기검사 + 립싱크지시문.
    → [(등급, 글)], 등급은 "걸림" · "주의". 컷표가 없어도 돈다. 걸림이 하나라도 있으면 내지 않는다. 인물 · 소리만 · 박자최소는 사람지시문검사와 같다(판정보가 판마다 정한다)."""
    if not 지시문글.strip(): return [("걸림", "지시문이 비었다")]
    return [(등급, f"({항목}) {말}") for 등급, 항목, 말 in 지시문검사(지시문글, 실내) + 사람지시문검사(지시문글, 낼판=True, 인물=인물, 소리만=소리만, 박자최소=박자최소)
            + 대사빠르기검사(지시문글, 소리만=소리만)] + ([] if (소리만 or not 립싱크) else [(등급, f"(립싱크) {말}") for 등급, 말 in 립싱크지시문(지시문글, 등급="걸림", 소리설정=소리설정, 판길이=판길이)])


def 판정보(판, seq=None):
    """_순서.json 판 한 줄(+ 컷표) → 그 판의 컷 이름들 · 인물 · 소리만 · 실내 · 프리비즈 · 박자최소. 내기 도구 · --지시문 · 꾸러미점검이 같은 함수를 쓴다.
    컷들: 판의 「컷」(이름이나 목록 — 대안 판 C2b는 "컷": ["C2"])이 컷표의 컷 이름이면 그것, 아니면 판 id(판 id = 컷 이름 · <편>-<컷> · 컷의 「판」)나 판 폴더 이름(001_C1 → C1)으로 찾는다.
    인물: 틀 2 컷표에서 그 컷들의 「인물」을 모은 것, 컷을 못 찾았으면 판의 「인물」(목록 — 컷표 없는 편에서 사람이 나오는 판 · 안 나오는 판을 밝힐 때), 둘 다 없으면 None(글에서 짐작).
    소리만: 「방식」이 「목소리 판」이거나 「소리만」: true — 그림을 쓰지 않는 판이라 컷표에 없어도 되고 사람 연기도 보지 않는다.
    프리비즈: 판 id가 pv + 숫자 · 붙임표로 시작(pv5-08-1) — 움직임을 참고 영상에서 받는 판이라 지시문 검사를 건너뛴다.
    박자최소: ACTION에 있어야 할 시간 박자 수 — 틀 2 컷표의 사람 컷에 이어진 판은 2, 그 밖은 1."""
    판id = 판.get("id")
    소리만 = 판.get("방식") == "목소리 판" or 판.get("소리만") is True
    폴더 = re.sub(r"^\d+_", "", str(판.get("폴더") or ""))
    컷들 = (판의컷(seq, 판id, 판.get("컷")) or (판의컷(seq, 폴더) if 폴더 else [])) if seq else []
    인물 = 판.get("인물") if isinstance(판.get("인물"), list) else None
    실내컷 = {d["cut"] for d in (seq or {}).get("detail", []) if d.get("실내")}
    if 컷들 and 틀둘(seq):   # 그 판에 보이는 사람 — 읽은 표의 「컷」 사람(인물 ∪ 그림인물 ∪ 끝그림인물). 깨진 칸이 있으면 모름(글에서 짐작)
        목록 = [컷표읽기().사람(d, "컷") for d in seq.get("detail") or [] if isinstance(d, dict) and d.get("cut") in 컷들]
        if 목록 and all(isinstance(x, list) for x in 목록): 인물 = list(dict.fromkeys(n for x in 목록 for n in x))
    실내 = True if (판.get("실내") is True or any(c in 실내컷 for c in 컷들)) else (False if 판.get("실내") is False else None)
    박자최소 = 2 if (컷들 and 틀둘(seq) and 인물) else 1   # 컷표에 이어진 사람 판 — 표의 「연기」 박자(둘 이상)가 ACTION에 옮겨졌는지
    return dict(컷들=컷들, 인물=인물, 소리만=소리만, 실내=실내, 프리비즈=bool(re.match(r"pv[\d-]", str(판id or ""))), 박자최소=박자최소)


def 지시문판들(경로들):
    """꾸러미 폴더(_순서.json 또는 */지시문.txt) · 글 파일 → [{"id": 판 id, "컷": 컷 이름, "파일", "글", "남길것", "판": _순서.json의 그 판 줄(없으면 {"id"})}]"""
    out = []
    for p in map(Path, 경로들):
        if p.is_dir():
            순서 = p / "_순서.json"
            if 순서.exists():
                for x in json.loads(순서.read_text(encoding="utf-8")):
                    f = p / x["폴더"] / "지시문.txt"
                    sid = str(x.get("id", ""))
                    cut = sid.rsplit("-", 1)[-1] if "-" in sid else re.sub(r"^\d+_", "", x["폴더"])
                    out.append(dict(id=sid or cut, 컷=cut, 파일=f, 글=f.read_text(encoding="utf-8") if f.exists() else "", 남길것=x.get("남길 것", ""), 판={**x, "id": sid or cut}))
            else:
                for f in sorted(p.glob("*/지시문.txt")) + sorted(p.glob("*.txt")):
                    cut = re.sub(r"^\d+_", "", f.parent.name if f.name == "지시문.txt" else f.stem)
                    out.append(dict(id=cut, 컷=cut, 파일=f, 글=f.read_text(encoding="utf-8"), 남길것="", 판={"id": cut}))
        else:
            cut = re.sub(r"^\d+_", "", p.stem)
            out.append(dict(id=cut, 컷=cut, 파일=p, 글=p.read_text(encoding="utf-8"), 남길것="", 판={"id": cut}))
    return out


def 지시문파일들(경로들):
    """꾸러미 폴더(_순서.json 또는 */지시문.txt) · 글 파일 → [(컷 이름, 파일, 글, 남길 것)]"""
    return [(x["컷"], x["파일"], x["글"], x["남길것"]) for x in 지시문판들(경로들)]
