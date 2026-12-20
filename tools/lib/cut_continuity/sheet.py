"""컷표 읽기와 공통 칸, 소품과 사건, 소리 시각 검사."""

import os
import re
import subprocess
from pathlib import Path

from . import _도구폴더
from .prompt_words import _한물건
from .acting import 사람정지낱말


_컷표읽기 = None


읽기불변식부터 = "20261129"   # 불변식 둘을 걸림으로 내는 편 날짜(이 변경을 올린 날) — 앞선 편은 주의만(진행 중인 편의 판을 막지 않는다)


def 컷표읽기():
    """tools/lib/컷표읽기.py — 칸 사전과 꼴 관문. -I로 돌 때는 import가 안 돼 경로로 불러온다(검사이력과 같은 방식)."""
    global _컷표읽기
    if _컷표읽기 is None:
        import importlib.util
        spec = importlib.util.spec_from_file_location("컷표읽기", str(_도구폴더 / "lib" / "컷표읽기.py"))
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); _컷표읽기 = m
    return _컷표읽기


def 표불변식(읽은, r):
    등급 = "걸림" if 읽은.편날짜 and 읽은.편날짜 >= 읽기불변식부터 else "주의"
    for 어디, 글 in 읽은.불변식():
        r.더함("틀", 어디, 등급, 글)


def _글있음(v):
    """칸에 글이 적혔나 — 글(문자열)이고 비지 않아야 한다. 배열 · 객체 · 참거짓 · 수는 안에 글이 들어 있어도 칸을 채운 것이 아니다
    (「감정자리」 · 「앵글.까닭」 · 11-20 GPT 검수 GA6, 다시 검수 GA8)."""
    return isinstance(v, str) and bool(v.strip())


def _그림열쇠(v):
    """「시작그림」 칸의 글 → 견줄 열쇠(역슬래시 · 앞의 ./ · 대소문자만 맞춘다)"""
    return re.sub(r"^(?:\./)+", "", str(v).strip().replace("\\", "/")).lower()


def 같은판밝힘(d):
    """같은판: "<까닭>" — 한 판을 일부러 이어 쓰는 컷(한 방을 둘로 자른 컷 · 한 판에 두 샷). 까닭이 글이어야 밝힌 것이다(true · 빈 글은 아니다)."""
    v = d.get("같은판") if isinstance(d, dict) else None
    return isinstance(v, str) and bool(v.strip())


def 판의컷(seq, 판id, 판컷=None):
    """꾸러미 판 → 컷표의 컷 이름들. 판의 「컷」(이름 · 목록 — 대안 판 C2b의 "컷": ["C2"])이 컷표의 컷 이름이면 그것,
    아니면 detail의 cut이 판 id와 같거나, detail의 「판」이 그 id거나(다시 낸 꼬리 __2는 떼고), 판 id가 <무엇>-<cut>으로 끝나면 그 컷."""
    det = (seq or {}).get("detail") or []
    이름들 = list(dict.fromkeys(d.get("cut") for d in det if isinstance(d.get("cut"), str) and d.get("cut")))
    원함 = [판컷] if isinstance(판컷, str) else [c for c in 판컷 if isinstance(c, str)] if isinstance(판컷, (list, tuple)) else []
    맞음 = list(dict.fromkeys(c for c in 원함 if c in 이름들))
    if 맞음: return 맞음
    기준 = 컷표읽기().판기준이름   # 「판」의 다시 낸 꼬리(A2__2)를 떼고 견준다 — 꾸러미만들기와 같은 답(설계 검토 11-30 지침 6)
    컷들 = list(dict.fromkeys(d["cut"] for d in det if d.get("cut") == 판id or (isinstance(d.get("판"), str) and 기준(d["판"]) == 기준(판id))))
    if not 컷들:
        후보 = [c for c in 이름들 if str(판id).endswith("-" + c)]
        if 후보: 컷들 = [max(후보, key=len)]
    return 컷들


# ───────── 표 검사(콘티 단계) ─────────
def 표빈칸(seq, r):
    """실내 · 실외 어느 쪽도 안 적은 컷을 센다 — 한 컷에만 적고 나머지를 깜빡하면 아무 말 없이 지나가던 구멍(11-09 아르곤). 막지 않고 알린다."""
    det = seq.get("detail", [])
    빈 = [d["cut"] for d in det if not d.get("실내") and not d.get("실외")]
    if det and 빈 and len(빈) < len(det):
        r.더함("소품", "표", "주의", f"실내 · 실외 표시가 없는 컷 {len(빈)}개({' · '.join(dict.fromkeys(빈))}) — 실내면 실내: true, 바깥이면 실외: true를 적는다(점 시트 · 지시문 실내 걸림이 그 칸을 본다)")


def 소품표검사(seq, r):
    det = seq.get("detail", [])
    props = sorted({k for d in det for k in (d.get("소품") or {})})
    if not props:
        if seq.get("소품") == []: r.더함("소품", "표", "통과", "이 편에는 이어 볼 소품이 없다고 표에 밝혔다(소품: [])"); return
        r.더함("소품", "표", "확인", "소품 상태 표가 없다 — 컷마다 「소품」 칸(봉투 · 가방 · 컵 … 상태, 화면에 없으면 화면밖)을 적는다(없으면 맨 위에 소품: [] · 점검표 41)"); return
    걸림전 = len([x for x in r.항목들 if x["항목"] == "소품"])
    for prop in props:
        last = None; last_i = None; 쓴행동 = set()   # 한 동작은 한 번의 변화만 설명한다(11-09 Astra — 「건다」가 다음 「사라짐」까지 통과시켰다)
        for i, d in enumerate(det):
            cut = d["cut"]; st = (d.get("소품") or {}).get(prop)
            if st is None:
                r.더함("소품", cut, "걸림", f"소품 「{prop}」 칸이 비었다 — 상태를 적는다(없음 · 손에 · 문고리에 · 화면밖 …)"); continue
            if st == "화면밖": continue
            if last is not None and st != last:
                # 동작은 이 컷에서부터 앞 관측 컷까지(앞 컷에서 동작 · 다음 컷에서 결과도 받는다) 거슬러 찾되, 이미 다른 변화를 설명한 동작은 다시 쓰지 않는다
                행동j = next((j for j in range(i, last_i - 1, -1) if (det[j].get("소품행동") or {}).get(prop) and j not in 쓴행동), None)
                건너뜀 = any(det[j].get("시간건너뜀") for j in range(last_i + 1, i + 1))   # 두 관측 사이 어디든(화면밖 컷에 적혀도)
                if 행동j is not None:
                    쓴행동.add(행동j); r.더함("소품", cut, "통과", f"소품 「{prop}」 {last} → {st} ({det[행동j]['소품행동'][prop]})")
                elif 건너뜀:
                    r.더함("소품", cut, "통과", f"소품 「{prop}」 {last} → {st} (시간 건너뜀)")
                else:
                    r.더함("소품", cut, "걸림", f"소품 「{prop}」 {last} → {st} ({det[last_i]['cut']} → {cut}) 사이에 그 소품을 옮기는 동작 컷이 없다 — 동작 컷을 넣거나 그 토막을 뺀다(점검표 41)")
            last, last_i = st, i
    if len([x for x in r.항목들 if x["항목"] == "소품" and x["등급"] != "통과"]) == 걸림전:
        r.더함("소품", "표", "통과", f"소품 {len(props)}가지 · 빈 칸 없음 · 동작 없는 변화 없음")


def 사건표검사(seq, r):
    det = seq.get("detail", []); 사건들 = seq.get("사건")
    if 사건들 == []: r.더함("사건", "표", "통과", "이 편에는 쪼갤 사건이 없다고 표에 밝혔다(사건: [])"); return
    if 사건들 is None:   # 칸이 없을 때만 「표가 없다」다 — 목록이 아닌 값은 비어 보여도({} · false · 0 · "") 아래에서 걸린다(11-21 GPT 다시 검수)
        r.더함("사건", "표", "확인", "사건 표가 없다 — 사건(처음 하는 일 · 망설임 · 놀람 · 건넴 · 발견)마다 넓게 · 감정 · 행동 · 결과 컷을 적는다(없으면 사건: [] · 점검표 33)"); return
    if not isinstance(사건들, list):   # 꼴 관문 없이 도는 실행(--항목 사건)에서도 말없이 지나가지 않는다(11-21 GPT 다시 검수 GA3)
        r.더함("사건", "표", "걸림", f"「사건」은 목록으로 적는다 — 지금은 {컷표읽기().꼴이름(사건들)}이다(없으면 사건: [])"); return
    읽은 = 열기(seq)   # 「A11」은 첫 토막, 「A11#2」는 둘째 토막 — 토막 번호는 읽은 표의 가리킨토막() 한 곳에서 읽는다(T28 · 소리 반응과 같은 토막)
    시각, 적힌 = {}, {}   # 시각은 수로 읽은 값(못 읽으면 None), 적힌은 표에 적힌 그대로(보이는 글). 가리킨 토막이 없으면 열쇠가 없다
    for ev in 사건들:
        for k in ("넓게", "감정", "행동", "결과"):
            v = ev.get(k) if isinstance(ev, dict) else None
            if not (isinstance(v, str) and v) or v in 시각: continue
            _컷, _n, d, _탈 = 읽은.가리킨토막(v)
            if d is not None: 시각[v] = 유한수(d.get("t")); 적힌[v] = d.get("t")   # 숫자를 적은 글도 수로 견준다 — 날것을 견주면 글 순서로 정렬하거나 죽는다(11-21 GPT 검수 GA4 · GA5)
    for i, ev in enumerate(사건들):
        if not isinstance(ev, dict):   # 틀린 줄은 걸림으로 남기고 읽을 수 있는 줄은 계속 본다
            r.더함("사건", "표", "걸림", f"사건 {i + 1}번째 줄이 객체({{\"이름\": …}})가 아니다 — 지금은 {컷표읽기().꼴이름(ev)}이다"); continue
        이름 = ev.get("이름", "?")
        if ev.get("압축"):
            r.더함("사건", 이름, "통과", "압축 몽타주 — 네 박을 묻지 않는다"); continue
        박 = {k: ev.get(k) for k in ("넓게", "감정", "행동", "결과")}
        빠짐 = [k for k, v in 박.items() if not (isinstance(v, str) and v)]
        없는컷 = [f"{k}={v}" for k, v in 박.items() if k not in 빠짐 and v not in 시각]
        못읽음 = [f"{k}={v}" for k, v in 박.items() if k not in 빠짐 and v in 시각 and 시각[v] is None]
        if 빠짐: r.더함("사건", 이름, "걸림", f"네 박 가운데 {' · '.join(빠짐)} 컷이 없다 — 넓게 → 감정 클로즈 → 행동 클로즈 → 결과(점검표 33)")
        if 없는컷: r.더함("사건", 이름, "걸림", f"컷순서에 없는 컷을 가리킨다: {' · '.join(없는컷)}")
        if 못읽음: r.더함("사건", 이름, "걸림", f"{' · '.join(못읽음)} — 이 컷의 「t」(시작 시각)를 읽을 수 없어 네 박의 순서를 못 본다. 「t」를 초(수)로 적는다")
        if not 빠짐 and not 없는컷 and not 못읽음:
            ts = [시각[박[k]] for k in ("넓게", "감정", "행동", "결과")]   # 결과까지 순서를 본다(11-09 Astra)
            if ts != sorted(ts): r.더함("사건", 이름, "걸림", "순서가 넓게 → 감정 → 행동 → 결과가 아니다(" + " · ".join(f"{박[k]} {적힌[박[k]]}s" for k in ("넓게", "감정", "행동", "결과")) + ")")
            else: r.더함("사건", 이름, "통과", f"넓게 {박['넓게']} → 감정 {박['감정']} → 행동 {박['행동']} → 결과 {박['결과']}")


def 유한수(v):
    """숫자()로 읽은 값이 유한한 수면 그 수, 아니면 None(NaN · Infinity는 시각이 아니다)"""
    x = 숫자(v)
    return x if x is not None and x == x and x not in (float("inf"), float("-inf")) else None


def 컷시각(d, 칸, 기본=None):
    """컷 줄의 시각 칸(t · dur · in · out)을 수로 읽는다 — 영상 · 받은 판을 재는 항목이 쓴다. 칸이 없고 기본이 있으면 기본.
    읽을 수 없으면(참 · 거짓 · 글 · NaN · 아주 큰 수 · 없음) ValueError — 재는 자리의 except가 그 컷의 「확인」으로 낸다.
    날것으로 셈하면 false가 0초로 읽혀 엉뚱한 프레임을 그 컷의 값으로 적는다(11-21 GPT 다시 검수 — 꼴 관문이 돌지 않는 실행에서도 막는다)."""
    v = d.get(칸)
    if v is None and 기본 is not None: return 기본
    x = 유한수(v)
    if x is None: raise ValueError(f"컷 줄의 「{칸}」를 읽을 수 없다({'없음' if v is None else repr(v)[:20]}) — 초(수)로 적는다")
    return x


def 컷구간(d):
    """받은 판에서 그 컷이 쓰는 구간 (in, out) — 「in」이 없으면 0, 「out」이 없으면 in + dur. 읽을 수 없으면 ValueError(컷시각)"""
    a = 컷시각(d, "in", 0.0)
    return a, (컷시각(d, "out") if d.get("out") is not None else a + 컷시각(d, "dur"))


def 반응시각(seq, ev):
    if ev.get("반응t") is not None:   # 적어 둔 값은 그대로 읽는다 — 읽을 수 없으면 반응 컷으로 바꿔 읽지 않고 걸림이다(11-21 GPT 다시 검수 GA2)
        rt = 유한수(ev.get("반응t"))
        return (rt, f"{ev['반응t']}s") if rt is not None else (None, "「반응t」를 읽을 수 없다 — 초(수)로 적는다")
    글 = str(ev.get("반응"))
    if ev.get("반응번째") is not None:   # 안 적었을 때만 첫 토막이다. 적었으면 1부터 세는 정수이고 그 토막이 있어야 한다
        x = 유한수(ev.get("반응번째"))
        if x is None or x < 1 or x != int(x): return None, f"「반응번째」는 1부터 세는 정수로 적는다 — 지금은 {ev.get('반응번째')!r}"
        이름, 샵, 번 = 글.partition("#")
        if 샵 and 번.strip() != str(int(x)): return None, f"「반응」 {글}과 「반응번째」 {int(x)}가 서로 다른 토막을 가리킨다 — 하나만 적는다"
        글 = f"{이름.strip()}#{int(x)}"
    cut, n, d, 탈 = 열기(seq).가리킨토막(글)   # 「C2#2」는 둘째 토막 — 사건 표 · T28과 같은 곳에서 읽는다
    if d is None:
        토막수 = len(열기(seq).토막(cut))
        return None, f"컷 {cut} 없음" + (f"(토막 {토막수}개 — {n}번째 토막이 없다)" if 토막수 and n else f"({탈})" if 토막수 else "")
    t = 유한수(d.get("t"))
    if t is None: return None, f"컷 {cut}의 「t」(시작 시각)를 읽을 수 없다"
    return t, f"{cut} 시작 {d.get('t')}s"


def 소리표검사(seq, r, 간격=(0.6, 1.0), 영상=None):
    사건들 = seq.get("소리사건")
    if 사건들 == []: r.더함("소리", "표", "통과", "이 편에는 반응을 부르는 소리 사건이 없다고 표에 밝혔다(소리사건: [])"); return
    if 사건들 is None:   # 칸이 없을 때만 「표가 없다」다 — 목록이 아닌 값은 비어 보여도 아래에서 걸린다
        r.더함("소리", "표", "확인", "소리 사건 표가 없다 — 노크 · 초인종 · 전화처럼 반응을 부르는 소리마다 t와 반응 컷을 적는다(없으면 소리사건: [] · 점검표 42)"); return
    if not isinstance(사건들, list):   # 꼴 관문 없이 도는 실행(--항목 소리)에서도 말없이 지나가지 않는다(11-21 GPT 다시 검수 GA3)
        r.더함("소리", "표", "걸림", f"「소리사건」은 목록으로 적는다 — 지금은 {컷표읽기().꼴이름(사건들)}이다(없으면 소리사건: [])"); return
    def 간격판정(이름, t, rt, 어디, 출처):
        d = round(rt - t, 3)   # 0.6 − 1e-16 같은 소수 오차로 정상 간격이 걸리지 않게(11-09 Astra)
        if d < 0: r.더함("소리", 이름, "걸림", f"{출처}반응({어디})이 소리({t:.2f}s)보다 {-d:.2f}초 먼저다 — 소리를 반응보다 {간격[0]}~{간격[1]}초 먼저 둔다(점검표 42)")
        elif d < 간격[0]: r.더함("소리", 이름, "걸림", f"{출처}소리({t:.2f}s) → 반응({어디}) 간격 {d:.2f}초 — {간격[0]}초보다 짧다, 소리를 앞당긴다(점검표 42)")
        elif d > 간격[1]: r.더함("소리", 이름, "확인", f"{출처}소리({t:.2f}s) → 반응({어디}) 간격 {d:.2f}초 — {간격[1]}초보다 길다, 반응이 늦어 보이지 않는지 본다")
        else: r.더함("소리", 이름, "통과", f"{출처}소리 {t:.2f}s → 반응 {어디} 간격 {d:.2f}초")
    for i, ev in enumerate(사건들):
        if not isinstance(ev, dict):   # 틀린 줄은 걸림으로 남기고 읽을 수 있는 줄은 계속 본다
            r.더함("소리", "표", "걸림", f"소리사건 {i + 1}번째 줄이 객체({{\"이름\": …}})가 아니다 — 지금은 {컷표읽기().꼴이름(ev)}이다"); continue
        이름 = ev.get("이름", "?"); t = 유한수(ev.get("t"))
        if t is None:   # 꼴이 틀려 지워졌거나 안 적은 시각 — 대괄호로 읽다 죽지 않고 그 줄의 걸림으로 낸다(11-21 GPT 검수 GA5)
            r.더함("소리", 이름, "걸림", "소리 사건의 「t」(소리가 나는 시각)를 읽을 수 없다 — 초(수)로 적는다(점검표 42)"); continue
        rt, 어디 = 반응시각(seq, ev)
        if rt is None: r.더함("소리", 이름, "걸림", f"반응 자리를 못 찾음 — {어디}"); continue
        간격판정(이름, t, rt, 어디, "표: ")
        if 영상 is None or ev.get("소리없음"):
            continue
        봉 = 소리봉우리(영상, t)
        if 봉 is None: r.더함("소리", 이름, "확인", "소리 줄을 못 읽음")
        elif 봉["차이dB"] < 6: r.더함("소리", 이름, "걸림", f"{t}s 둘레에서 소리가 안 튄다(봉우리 {봉['봉우리dB']:.1f} dBFS · 바탕 {봉['바탕dB']:.1f} dBFS · 차이 {봉['차이dB']:.1f} dB) — 소리 사건이 섞음에 없거나 다른 시각이다")
        else:
            r.더함("소리", 이름, "통과", f"{t}s 소리 봉우리 {봉['봉우리dB']:.1f} dBFS(바탕보다 {봉['차이dB']:.1f} dB 위, 봉우리 {봉['봉우리t']:.2f}s · 시작 {봉['시작t']:.2f}s)")
            if abs(봉["시작t"] - t) > 0.05: 간격판정(이름, 봉["시작t"], rt, 어디, "실제 소리로: ")   # 표의 시각이 아니라 실제로 소리가 시작한 시각으로 다시 잰다(11-09 Astra)


# ───────── 컷표 「틀 2」 표 검사(콘티 단계 · 2026-11-10) ─────────
# 왜 있나: 되풀이된 지적(사람이 굳음 · 컷마다 빛 · 배경이 바뀜 · 같은 구도 컷을 잇달아 붙임 · 끝에 제품이 안 보임 · 글자가 기본 글꼴)은 규칙 문서가 안 읽혀서가 아니라
#   콘티에 그 칸이 없어서 샜다 — 칸을 표로 적게 하고 비면 걸리게 한다. 괄호 번호는 docs/마케팅/제작양식/광고영상_슬롭점검표.md의 줄 번호다.


글꼴로침 = re.compile(r"기본 ?글꼴|화면 ?글꼴|회사 ?글꼴|글꼴로 ?(?:침|친|쳐|쳤)|(?<![A-Za-z])(?:SUIT|Inter)(?![A-Za-z])")
# 글꼴 이름을 안 썼어도 화면 위에 조판해 얹은 글(11-11 서울로 끝 제목 「서울남산체로 조판해 원근 합성」 · 연도 꼬리표 HTML)은 글꼴로 친 것과 같다(점검표 7 · 46).
# 같은 글에서 얹는 말 뒤에 장면과 한 장으로 구웠다는 말이 오면 지나간다 — 「글꼴 윤곽으로 조판한 원고를 참고로 넣어 굽는다」(점검표 46의 막는 법)는 걸지 않는다.
얹어침 = re.compile(r"조판|얹|합성|오버레이|자막 ?도구|텍스트로|(?<![A-Za-z])(?:HTML|overlay)(?![A-Za-z])", re.I)   # 「텍스트로」 앞에 낱말 경계를 두지 않는다 — 「일반텍스트로 입력」도 얹은 것이다(다섯째 회차 GA1). 「컨텍스트로」가 걸리는 것은 걸림 쪽이라 둔다
정보얹어침 = re.compile(r"조판|얹|합성|오버레이|(?<![A-Za-z])(?:HTML|overlay)(?![A-Za-z])", re.I)   # 정보 글은 자막 도구로 치는 것이 제자리다 — 화면 위에 조판 · 합성해 얹는 것만 주의로 알린다
# 부정 판정은 두 쪽 다 걸림 쪽으로 기운다(11-16 GPT 검수 세 회차 뒤 Fable 설계 검토로 바꿈 — 한 가지 부정 규칙을 두 쪽에 같이 쓰니 고칠 때마다 다른 쪽이 샜다).
#   ① 얹는 말(조판 · 얹 · 합성 · HTML · 자막 도구 · 텍스트로)과 글꼴 말은 그 말에 바로 붙은 부정만 부정으로 센다 —
#      그 말 + (글자 · 것 · 작업 같은 이름씨) + (조사) + (하다 · 쓰다 · 넣다 · 치다 같은 풀이씨 + 는) + 부정, 또는 앞의 「안 · 못」.
#      「합성하지 않음」 · 「합성 없이」 · 「합성은 하지 않고」 · 「HTML을 사용하지 않고」 · 「얹지 않고」 · 「HTML 대신」 · 「기본 글꼴로 치지 않는다」는 부정이고,
#      「HTML로 합성해 그림자 없이」 · 「합성, 그림자 없이」의 「없이」는 다른 것의 부정, 「말고는 · 없이는 · 않으면 · 않고는 · 아니면」은 조건이라 부정이 아니다.
#      「HTML 오버레이는 쓰지 않는다」처럼 얹는 말이 잇달아 오면 앞 말은 뒤 말의 부정을 물려받는다.
#   ② 굽는 말(굽 · 그린 · 장면과 한 장)은 그 말부터 절 끝(쉼표 · 마침표 · 줄표)까지 부정이 없고, 앞에 「안 · 못」이 없을 때만 센다 —
#      「굽지 않고 HTML로 합성」 · 「그려 넣는 대신 HTML로 합성」은 구운 것이 아니다.
#      편 날짜가 「시안부터」 이후인 컷표(엄격)는 굽는 말이 마지막으로 살아 있는 얹는 말보다 뒤에 와야 센다 — 「구운 그림 위에 조판해 합성」도 건다
#      (한국어는 풀이씨가 끝에 와서, 굽는 말이 끝에 와야 그 글의 만드는 법이다). 이미 만든 컷표(서울로 「…으로 굽는다. 화면에 얹은 꼬리표는 버림」)는 이 순서를 보지 않는다.
#   두 쪽 모두 애매하면 걸린다. 걸린 글은 참고 원고를 앞에, 「장면과 한 장으로 굽는다」를 끝에 두어 고쳐 쓰면 지나간다(시안 칸이 따로 실제 파일을 본다).
#   멈춤 기준(Fable 설계 검토 11-16): 이 고침 뒤에도 자유 글 판정에서 P1이 또 나오면 정규식을 넓히지 말고 만드는법을 정해진 낱말 칸으로 바꾼다(날짜 문은 「시안부터」를 같이 쓴다).
_바로부정끝 = (r"(?:지\s*(?:는|도|를)?\s*(?:않(?!으면|고는)|말|마|못)"
          r"|\s*(?:않(?!으면|고는)|못|없이(?!는)|없음|없다|말고(?!는)|대신|금지|아님|아니(?!면)|빼고|뺀|버림|버린|안 ?(?:씀|쓴|쓰|함|한|해|하)))")
얹음부정 = re.compile(r"(?:는|은|을)?(?:\s*(?:글자|글씨|로고|것|게|작업|방식))?(?:\s*(?:을|를|은|는|도|이|가|로|으로|에))?(?:\s*(?:사용|이용|작업)?(?:하|되|쓰|써|넣|올리|치)(?:는|은)?)?" + _바로부정끝)
글꼴부정 = 얹음부정   # 「화면 글꼴 대신 그린 글자」 · 「SUIT 말고」 · 「기본 글꼴로 치지 않는다」는 글꼴로 친 것이 아니다(11-16부터 10자 창 대신 바로 붙은 부정 — 「SUIT로 쳐서 테두리 없이」가 새던 것)
얹음이음 = re.compile(r"\s*(?:로|으로|과|와|및|·|이나|나|또는)?\s*$")   # 얹는 말 둘 사이가 이것뿐이면 한 덩이(「HTML 오버레이」 · 「HTML로 합성」 · 「HTML이나 합성 없이」)
# 「안 · 못」은 홑낱말일 때만 부정이다 — 「시안 합성본」의 「시안 」, 「잘못 구운」의 「잘못」은 부정이 아니다(11-16 GPT 검수 넷째 회차 GA1)
절안부정 = re.compile(r"[^,.;·—\n]*?(?:않|(?<![가-힣])못|아님|아니|말고|대신|금지|없이|없음|없다|빼고|뺀|버림|버린|(?<![가-힣])안 ?(?:씀|쓴|쓰|함|한|해|하))")
앞부정 = re.compile(r"(?<![가-힣A-Za-z0-9])(?:안|못)\s?$")
장면에구움 = re.compile(r"굽|구워|구움|구운|구웠|그린(?! ?스크린)|그려|그림 단계|장면과 한 ?장|세트 안")   # 「그린스크린 합성」은 그린 글자가 아니다
# 시안 칸(11-16 흠 장부 「자주 하신 지적」 7번): 강조 · 이름 · 끝로고 · 장면속 글자는 실제 장면 위에 얹은 시안 둘 이상을 먼저 만든다(점검표 7 · 22 · 24 · 46).
#   11-11 서울로 끝 제목은 「니 판단하에 정해서」를 듣고 시안을 건너뛰어 기각됐다. 그 걸음이 있었는지를 파일이 있는지로 본다.
#   편 날짜(편 폴더 이름 끝 _YYYYMMDD — tools/lib/음악층관문.js · 올리기 전 검사 ⑮의 선례, 없으면 컷표 「편.만든날」)가 시안부터 이후인 컷표에만 건다.
#   날짜를 못 읽으면 걸지 않는다(이미 만든 컷표를 덮지 않게). 표만 볼 때는 주의, --영상(편집 · 마감 관문판)으로 볼 때는 걸림이다.
시안종류 = ("강조", "이름", "끝로고", "장면속")
시안부터 = "20261117"
참고부터 = "20261202"   # 비주얼 편의 「글자참고」 — 이날부터 시작한 편은 없으면 걸림(12-02 「cg가 중요한 이런 비주얼컨셉 광고들은 꼭 시안찾아서 … 처음부터 적용하도록 만들어」)
블렌더말 = re.compile(r"블렌더|Blender", re.I)
글자굽기부터 = "20261203"   # 정보 글(때 표시 · 머리줄 · 설명선 · 고지)도 블렌더로 굽거나 그림 지시문에 넣는다 — 이날부터 시작한 편은 걸림, 그 앞은 주의
#   (12-02 유호님 「앞으로 모든 CG관련은 블렌더로 제작하던지 처음부터 이미지 생성할떄 지시문에 넣어서 생성해. 왠만하면 일반 텍스트 입력 텍스쳐는 쓰지마」 · 점검표 24)
효과부터 = "20261202"   # 글자 둘레 기성 효과(후광 · 글로우 · 반짝이) — 이날부터 시작한 편은 걸림, 그 앞은 주의(점검표 24 · 12-02 「지금 폰트가 슬롭 그 자체야」)
글자효과 = re.compile(r"(후광|글로우|glow|halo|빛 ?번짐|반짝이(?:는|고|며|게)?|반짝인다)(?!\s*(?:없|않|금지|빼|말|지 ?않))", re.I)
# 연기 박자의 한국어 정지 낱말 — 좁게: 「가만히 서 있다」 · 「멈춘 채(로) 바라본다」 · 「그대로 서 있다」 · 「그 자리에 서 있다」 · 「자세 · 포즈를 유지한다」 · 「꼼짝 않는다」 · 「멈춰 있다」 ·
#   「표정 없이 바라본다」 · 「미동이 없다」 · 「움직임이 없다」는 걸고, 「숨을 멈춘다」 · 「걸음을 멈추고 돌아본다」 · 「굳은 표정으로 고개를 든다」 · 「가만히 서 있다가 돌아선다」 ·
#   「그대로 서둘러 나간다」 · 「자세를 낮춘다」 · 「무표정하던 얼굴이 풀린다」는 걸지 않는다(뒤에 「…다가」 · 「…던」이 오면 이어지는 동작이다).
#   「움직이지 않는다」 · 「움직임이 없다」는 바로 앞의 주어(은 · 는 · 이 · 가가 붙은 낱말 — 사이에는 「조금도」 · 「전혀」 같은 부사만)가 아는 물건일 때만 걸지 않는다(「냄비는 조금도 움직이지 않고 수아가 젓가락을 든다」) —
#   주어가 없거나 모르는 낱말(「학생이」 · 「손님들은」) · 인물 이름이거나 사람과 나란히 놓였거나(「수아와 컵은」) 주어가 딴 절의 것이면(「문이 닫힌 뒤에도 움직이지 않는다」) 건다(11-10 넷째 · 다섯째 검수).
_이어짐 = r"(?![^.,;]{0,6}(?:다가|던 ))"
연기정지_한 = re.compile(r"(?:가만히|꼼짝(?:도)? ?(?:않고|없이)|멈춘 채|굳은 채|얼어붙은 채|정지한 채)(?:로)?(?: 그대로)? ?(?:서|앉|바라|있|누워|기다)" + _이어짐
                      + r"|(?:그대로|그 자리에) (?:서 ?있|앉아 ?있|누워 ?있|멈춰 ?있|굳어 ?있)" + _이어짐
                      + r"|멈춰 선 채|멈춰 ?(?:서 ?)?있" + _이어짐 + r"|(?:굳어|얼어붙어) ?있" + _이어짐
                      + r"|정지(?:한 채| 자세| 상태|해 있)|무표정(?!하던|이던|했던)|표정 ?없이|표정이 없다|표정 없는 얼굴로|미동(?:도|이)? ?없|움직임(?:이)? ?없(?:이|다|는)|움직이지 않(?:는다|고 |은 채)"
                      r"|꼼짝(?:도)? ?(?:않는|않은|안 ?한|안 ?하|하지 않)|(?:자세|포즈)(?:를|로)? ?(?:그대로 ?)?(?:유지|지킨|지키|버틴|버티)")
_한주어 = re.compile(r"((?:[가-힣A-Za-z]+(?:와|과|랑|이랑|하고)\s+)*)([가-힣A-Za-z]+?)(?:들)?(?:은|는|이|가)\s+(?:(?:조금도|전혀|여전히|그대로|끝까지|계속|아직|더는|더 이상|꼼짝도|아예|하나도|[가-힣A-Za-z]+\s+(?:위|안|옆|앞|뒤|밑|아래|속|곁|가운데)에(?:서)?|[가-힣A-Za-z]+에서)\s+)*$")   # 정지 말 바로 앞의 주어(나란히 놓인 낱말까지) — 사이에는 부사와 자리 말(「탁자 위에서」)만


def 빈칸(v):
    return v is None or (isinstance(v, str) and not v.strip())


def 숫자(v):
    """표의 초 칸 — 숫자(참 · 거짓은 아님)나 숫자 글이면 float, 아니면 None"""
    if isinstance(v, bool): return None
    if isinstance(v, (int, float)):
        try: return float(v)
        except OverflowError: return None   # 실수로 옮기지 못하는 아주 큰 정수 — 읽을 수 없는 값으로 본다(11-21 GPT 다시 검수 GA5)
    if isinstance(v, str):
        try: return float(v.strip())
        except (ValueError, OverflowError): return None
    return None


def 한칸(s):
    """공백 여러 칸 · 줄바꿈을 한 칸으로 — 표의 문장이 지시문에 글자 그대로 들었는지 견줄 때"""
    return re.sub(r"\s+", " ", str(s)).strip()


def 구도정리(s):
    return re.sub(r"[\s·•ㆍ‧∙・,/]+", "", str(s)).lower()


def 틀둘(seq):
    return isinstance(seq, dict) and 숫자(seq.get("틀")) == 2


def 연기정지낱말(글, 이름들=()):
    """컷표 「연기」 박자 글에서 사람을 멈추는 낱말 — 한국어는 좁게(연기정지_한), 영어는 지시문과 같은 낱말(사람정지낱말).
    「움직이지 않는다」 · 「움직임이 없다」는 바로 앞의 주어가 아는 물건일 때만 넘긴다. 이름들: 그 편 인물 표의 이름 — 물건 낱말과 같은 이름(「구름」)도 사람이다."""
    out = []
    for m in 연기정지_한.finditer(글):
        w = m.group(0)
        if w.startswith(("움직이지 않", "움직임")):
            앞 = 글[:m.start()]
            주어 = _한주어.search(앞)
            낱들 = ([re.sub(r"(?:와|과|랑|이랑|하고)$", "", x) for x in 주어.group(1).split()] + [주어.group(2)]) if 주어 else []
            if 낱들 and all(re.sub(r"들$", "", x) in _한물건 and x not in 이름들 and re.sub(r"들$", "", x) not in 이름들 for x in 낱들): continue   # 바로 앞의 주어가 물건이다 — 사람 정지가 아니다
        out.append(w)
    return list(dict.fromkeys(out + 사람정지낱말(글)))   # 이 칸은 사람 컷의 연기다 — 연기 글 규칙 그대로


def 블렌더로구웠나(법):
    """블렌더에서 글자 원고(글꼴 윤곽)를 재질로 세워 장면 판과 함께 구운 글 — 글꼴 이름이 있어도 글꼴로 친 글이 아니다(12-02)"""
    return bool(블렌더말.search(법)) and any(not 절안부정.match(법[m.end():]) for m in 장면에구움.finditer(법))


# 깨노니 결 스티커 글자(12-04 유호님 「깨노니 이것처럼 하면 딱 좋을텐데」 → 「D 깨노니 결」 고르심 → 「적어 두기」 · 점검표 24 · 만족 사례 S69) —
#   굵은 글꼴 뼈대를 기울이고 흰 면 · 브랜드 색 테두리 · 단색 그림자로 크게 그려 줄인 조각을 말하는 박마다 튀게 얹는 강조 글이다.
#   이름 하나만으로는 지나가지 않는다 — 테두리 · 그림자 · 기울기 · 박에 튀는 움직임 넷을 모두 적어야 글꼴을 그대로 친 글과 갈린다. 강조 갈래에만 쓴다(정보 글은 그대로 굽는다).
스티커말 = re.compile(r"스티커 ?글자|깨노니 ?결")
스티커부분 = (re.compile(r"테두리|외곽선"), re.compile(r"그림자"), re.compile(r"기울"), re.compile(r"튀|팝"))


def 스티커글자인가(법):
    """깨노니 결 스티커 글자를 네 부분(테두리 · 그림자 · 기울기 · 박에 튀는 움직임)까지 적었나 — 「스티커 글자 말고」처럼 바로 부정하면 아니다"""
    이름 = [m for m in 스티커말.finditer(법) if not 글꼴부정.match(법[m.end():]) and not 절안부정.match(법[m.end():])]
    return bool(이름) and all(r.search(법) for r in 스티커부분)


def 글꼴로쳤나(법, 엄격=False):
    if 블렌더로구웠나(법): return False
    if any(not 글꼴부정.match(법[m.end():]) for m in 글꼴로침.finditer(법)): return True
    return 얹었나(법, 엄격)


def 얹었나(법, 엄격=False, 말=None):
    """만드는법에 화면 위에 조판 · 합성해 얹었다는 말이 있고(부정문이 아니고), 장면과 한 장으로 구웠다는 말은 없나 — 두 판정 모두 애매하면 걸림 쪽(위 머리말 ① · ②).
    엄격(편 날짜가 시안부터 이후): 굽는 말이 마지막으로 살아 있는 얹는 말 뒤에 와야 센다."""
    얹는말 = list((말 or 얹어침).finditer(법))
    살았나 = [False] * len(얹는말)
    for i in range(len(얹는말) - 1, -1, -1):   # 뒤에서부터 — 잇달아 온 얹는 말은 뒤 말의 판정을 물려받는다
        m = 얹는말[i]
        if i + 1 < len(얹는말) and 얹음이음.match(법[m.end():얹는말[i + 1].start()]):
            살았나[i] = 살았나[i + 1]
        else:
            살았나[i] = not 얹음부정.match(법[m.end():]) and not 앞부정.search(법[:m.start()])
    산것 = [m for m, s in zip(얹는말, 살았나) if s]
    if not 산것: return False
    끝 = 산것[-1].end() if 엄격 else 0
    구움 = any(m.start() >= 끝 and not 절안부정.match(법[m.end():]) and not 앞부정.search(법[:m.start()]) for m in 장면에구움.finditer(법))
    return not 구움


def 편날짜(seq, 폴더=None):
    """컷표의 편 날짜(YYYYMMDD) — tools/lib/컷표읽기.py의 편날짜(편 폴더 이름 끝 _YYYYMMDD, 없으면 「편.만든날」). 못 읽으면 None"""
    return 컷표읽기().편날짜(seq, Path(os.path.abspath(str(폴더))) if 폴더 is not None else None)   # 상대 경로(「.」 · 「」)도 실제 폴더 이름으로 읽는다(GA3) · 링크는 풀지 않는다(GA13)


def 열기(seq, 폴더=None, 그림폴더=None):
    """읽은 표(tools/lib/컷표읽기.py 열기) — 사람 · 시작 그림 · 판 · 토막 · 창을 네 도구가 이 한 곳에서 받는다(11-29 설계 검토의 둘째 변경)"""
    return 컷표읽기().열기(seq, 폴더, 그림폴더)


def _파일내용열쇠(p):
    """시안 파일의 내용 열쇠(크기 + sha256) — 경로가 달라도 같은 그림이면 같은 열쇠다"""
    import hashlib
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for 조각 in iter(lambda: f.read(1 << 20), b""): h.update(조각)
    return (Path(p).stat().st_size, h.hexdigest())


def 시안목록(g):
    """글자 줄의 「시안」(글 하나 · 목록) → 경로 목록. 같은 그림을 두 번 적은 것(역슬래시 · 앞의 ./ · 대소문자만 다름)은 하나로 센다"""
    v = g.get("시안")
    v = [v] if isinstance(v, str) else v if isinstance(v, list) else []
    out, 본것 = [], set()
    for x in v:
        if not isinstance(x, str) or not x.strip() or _그림열쇠(x) in 본것: continue
        본것.add(_그림열쇠(x)); out.append(x.strip())
    return out


def 장면실내채움(seq):
    """틀 2 — 장면 표의 「실내」를 그 장면을 쓰는 컷에 옮겨 적는다(컷에 실내 · 실외를 따로 적었으면 그것을 따른다).
    기존 실내 검사(점 시트 · 지시문의 실내 눈 걸림 · 표빈칸)가 컷의 실내 칸을 보기 때문이다. 옛 틀 표는 건드리지 않는다."""
    if not 틀둘(seq) or not isinstance(seq.get("detail"), list): return seq
    장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    for d in seq["detail"]:
        if not isinstance(d, dict) or d.get("실내") is not None or d.get("실외") is not None: continue   # 객체가 아닌 줄은 표 검사의 뼈대 검사가 건다. null은 칸이 없는 것과 같다
        s = 장면표.get(d.get("장면")) if isinstance(d.get("장면"), str) else None
        if isinstance(s, dict) and s.get("실내") is True: d["실내"] = True
        elif isinstance(s, dict) and s.get("실내") is False: d["실외"] = True
    return seq


def _np():
    import numpy as np
    return np


_소리캐시 = {}


def 소리줄(path):
    """소리 전체를 16kHz 모노로 한 번 풀어 20ms 창 dBFS 줄로(-ss 찾기는 AAC에서 반 초쯤 어긋나 쓰지 않는다 — 11-09 실측)."""
    np = _np()
    if str(path) in _소리캐시: return _소리캐시[str(path)]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True).stdout
    if len(raw) < 3200: _소리캐시[str(path)] = None; return None
    x = np.frombuffer(raw, np.int16).astype(float) / 32768.0; win = 320
    n = len(x) // win; rms = np.sqrt((x[: n * win].reshape(n, win) ** 2).mean(axis=1)) + 1e-9
    _소리캐시[str(path)] = (20 * np.log10(rms), (np.arange(n) + 0.5) * win / 16000)
    return _소리캐시[str(path)]


def 소리봉우리(path, t, 앞=1.5, 뒤=0.4):
    """t 둘레 소리 봉우리(20ms RMS) — 바탕은 t−앞~t−0.3의 중앙값(디지털 무음은 −70 dBFS로 본다). 차이 6dB 아래면 소리 사건이 안 들리는 것."""
    np = _np(); 줄 = 소리줄(path)
    if 줄 is None: return None
    db, tt = 줄
    base = db[(tt >= max(0.0, t - 앞)) & (tt <= t - 0.3)]; peak_zone = (tt >= t - 0.5) & (tt <= t + 뒤)
    if not len(base): base = db[(tt >= t + 0.6) & (tt <= t + 2.0)]   # 영상 첫머리(t < 0.3초)의 소리는 사건 뒤 조용한 자리를 바탕으로(아르곤)
    if not len(base) or not peak_zone.any(): return None
    k = int(np.argmax(np.where(peak_zone, db, -999))); 바탕 = max(float(np.median(base)), -70.0)
    # 시작: 봉우리에서 거슬러 올라가 바탕 + 6dB를 처음 넘은 창(두 번 노크면 큰 둘째가 아니라 첫째 앞머리)
    위 = np.where(peak_zone & (db >= 바탕 + 6))[0]; 시작 = float(tt[위[0]]) if len(위) else float(tt[k])
    return dict(봉우리dB=float(db[k]), 봉우리t=float(tt[k]), 바탕dB=바탕, 차이dB=float(db[k] - 바탕), 시작t=시작)
