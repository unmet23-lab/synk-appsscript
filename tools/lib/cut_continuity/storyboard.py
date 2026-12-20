"""컷표 틀과 영상 및 그림 지시문을 검사하고 결과를 순서대로 모은다."""

import os
import re
from pathlib import Path

from .prompt_words import 지시문검사, 남길것검사, 칸들
from .acting import 사람지시문검사, 대사빠르기검사
from .sheet import (
    정보얹어침, 시안종류, 시안부터, 참고부터, 글자굽기부터, 효과부터, 글자효과, 빈칸, 숫자,
    한칸, 구도정리, 틀둘, 연기정지낱말, 스티커글자인가, 글꼴로쳤나, 얹었나, 편날짜, 열기,
    _파일내용열쇠, 시안목록, 컷표읽기, 표불변식,
)
from .visual_rules import (
    _앞빛_글, _크로마뒤, 빛이름표, 빛이름들, 빛이름검사, _소품없음, _탈것낱말,
    낱말정규식, 붙은색들, 소품표줄, 소품낱말, 색낱말들, 소품나오는컷, 소품줄검사, 색감검사,
    색감대조, 최상급검사, 감정흐름검사, 인물키검사, 타당성검사,
)
from .camera import 감정자리검사, 앵글검사, 기법대조, 렌즈지시문검사
from .transitions import (
    시늉검사, 시늉대조, 둘레검사, 둘레대조, 개연성강화부터, 상태건너뜀검사, 쓰임검사,
)
from .rhythm import _리듬등급, 호흡인서트검사, 립싱크결합검사, 견본출처검사, 노래방자막검사
from .dialogue import 립싱크지시문, 립싱크대조, 차간격검사, 자막크기검사, 원고시험검사
from .review import 지시문검수결과검사, 판정보, 지시문판들
from .images import 시작그림검사, 굽기전세팅검사, 꾸러미시작그림, 꾸러미그림대조


def _틀검사(seq, r, 폴더, 그림폴더, 영상, 읽은, 파일누락주의, 지시문, *,
          글자종류, 글자부터, 글자사전경로, 글자사전):
    """컷표 틀 2의 칸 검사(T1~T24) — 걸림은 끝 코드 1, 주의는 알리기만 한다(끝 코드를 바꾸지 않는다 — 기존 규약).
    폴더: 컷표가 있는 편 폴더(시작 그림 · 글자 시안 파일을 읽어 견줄 때) · 그림폴더: --그림 폴더 — 둘 다 없어도 돈다(폴더를 안 넘기면 편 날짜를 「편.만든날」로만 읽는다 — 내기 도구의 굽기전은 11-20부터 편 폴더를 넘긴다).
    영상: --영상(편집 · 마감 관문판) — 글자 시안(T19)이 없으면 주의가 아니라 걸림이다."""
    def 걸림(컷, 글): r.더함("틀", 컷, "걸림", 글)
    def 주의(컷, 글): r.더함("틀", 컷, "주의", 글)
    읽은 = 읽은 or 열기(seq, 폴더, 그림폴더)
    전 = len(r.항목들)
    표불변식(읽은, r)
    det = seq.get("detail") or []
    장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    인물표 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}
    # T10 볼 이유 · T13 가까운 사례 · T12 엔진
    for k, 뜻 in (("이기는것", "이 편이 무엇으로 이기는지(웃김 · 여운 · 공력)"), ("한문장", "처음 보는 사람이 한 문장으로 말할 내용을")):
        if 빈칸(seq.get(k)): 걸림("표", f"「{k}」 칸이 비었다 — {뜻} 적는다(3)")
    if 빈칸(seq.get("가까운사례")): 주의("표", "「가까운사례」 칸이 비었다 — 만족 사례 장부에서 가장 가까운 사례(S번호)를 적는다")
    엔진 = seq.get("엔진") if isinstance(seq.get("엔진"), dict) else {}
    for k in ("그림", "영상"):
        v = 엔진.get(k)
        if 빈칸(v) or v in ([], {}): 걸림("표", f"「엔진.{k}」 칸이 비었다 — 한 편은 그림 엔진 하나 · 영상 모델 하나(G11)")
        elif not isinstance(v, str) or re.search(r"[+,/]| 및 ", v): 걸림("표", f"「엔진.{k}」에 둘 이상이 적혔다(「{v}」) — 한 편은 그림 엔진 하나 · 영상 모델 하나(G11)")
    # T1 · T5 장면 표 / T2 인물 표 — 쓰는 줄마다 한 번씩
    쓰는장면 = list(dict.fromkeys(d.get("장면") for d in det if isinstance(d.get("장면"), str) and d.get("장면").strip()))
    for 이름 in 쓰는장면:
        s = 장면표.get(이름)
        if not isinstance(s, dict): continue   # 표에 없는 장면은 아래 컷 줄에서 건다
        빠짐 = [k for k in ("장소", "빛", "기준그림") if 빈칸(s.get(k))]
        if 빠짐: 걸림(f"장면 {이름}", f"장면 「{이름}」의 {' · '.join(빠짐)} 칸이 비었다 — 장면 · 빛을 표에 한 번 적는다(51)")
        if 빈칸(s.get("시간대")): 주의(f"장면 {이름}", f"장면 「{이름}」의 「시간대」 칸이 비었다 — 컷 사이 낮 · 밤이 바뀌는지 못 본다(51)")
    # T16 빛 이름(60) — 장면마다 빛을 이름으로 부르고, 사람이 나오는 장면의 옆빛은 키 빛의 쪽을 적는다
    빛표, 빛표까닭 = 빛이름표()
    if 빛표 is None:
        if 쓰는장면: 걸림("표", f"빛 이름 표를 못 읽었다 — {빛표까닭}(60)")
    else:
        for 이름 in 쓰는장면:
            s = 장면표.get(이름)
            if not isinstance(s, dict): continue
            쓰는컷 = [d for d in det if d.get("장면") == 이름]
            사람있음 = any(isinstance(d.get("인물"), list) and d["인물"] for d in 쓰는컷)
            사람없는컷 = list(dict.fromkeys(d.get("cut", "?") for d in 쓰는컷 if d.get("인물") == []))
            for 등급, 글 in 빛이름검사(이름, s, 사람있음, 사람없는컷, 빛표): (걸림 if 등급 == "걸림" else 주의)(f"장면 {이름}", 글)
    쓰는인물 =list(dict.fromkeys(n for d in det if isinstance(d.get("인물"), list) for n in d["인물"] if isinstance(n, str)))
    for 이름 in 쓰는인물:
        p = 인물표.get(이름)
        if not isinstance(p, dict): continue
        빠짐 = [k for k in ("묘사", "기준그림") if 빈칸(p.get(k))]
        if 빠짐: 걸림(f"인물 {이름}", f"인물 「{이름}」의 {' · '.join(빠짐)} 칸이 비었다 — 인물은 표에 한 번 적고 기준 그림을 고정한다(일관성 — 12 · G11)")
        # T14 인물 설정(11-08 유호님 「스토리보드가 설정되면 캐릭터들의 성격이나 이 씬에서 하는 역할을 먼저」 — 제작 규칙 순서 1-1)
        설정 = p.get("설정")
        if 빈칸(설정) or 설정 in ({}, []) or (isinstance(설정, dict) and all(빈칸(v) for v in 설정.values())):
            걸림(f"인물 {이름}", f"인물 「{이름}」의 「설정」 칸이 비었다 — 바닥의 믿음 · 버릇 · 바라는 것 · 두려운 것 · 이 편에서 맡는 일을 적는다(단역이면 「단역 — …」 한 줄, 제작 규칙 순서 1-1)")
    # T15 사건마다 감정 설계(목적 · 겹친 감정 · 보이는 장치) — 심사 4-3이 이 칸과 견준다(33). 사건의 「감정」 칸은 감정 클로즈 컷 이름이라 설계는 「감정설계」에 적는다
    for ev in seq.get("사건") if isinstance(seq.get("사건"), list) else []:
        if not isinstance(ev, dict) or ev.get("압축") is True: continue
        설계 = ev.get("감정설계")
        설계있음 = (isinstance(설계, str) and 설계.strip()) or (isinstance(설계, list) and any((isinstance(g, str) and g.strip()) or (isinstance(g, dict) and not 빈칸(g.get("감정"))) for g in 설계))
        빠짐 = [k for k, 없음 in (("목적", 빈칸(ev.get("목적"))), ("감정설계", not 설계있음)) if 없음]
        if 빠짐: 걸림(f"사건 {ev.get('이름', '?')}", f"사건 「{ev.get('이름', '?')}」의 {' · '.join(빠짐)} 칸이 비었다 — 왜 이걸 하는지(목적)와 겹친 감정마다 보이는 장치를 적는다(33 · 심사 4-3, 제작 규칙 순서 1-1)")
    if not det: 주의("표", "컷(detail)이 아직 없다 — 기획 단계 표다. 콘티 단계에서는 컷마다 장면 · 인물 · 구도 · 카메라 · 연기를 채운다(내기 도구는 컷표에 없는 판을 내지 않는다)")
    # 컷마다
    날짜 = 편날짜(seq, 폴더); 개연성 = bool(날짜 and 날짜 >= 개연성강화부터)   # T6
    for i, d in enumerate(det):
        cut = d.get("cut", f"#{i + 1}"); 이름 = d.get("장면"); 인물 = d.get("인물"); 구도 = d.get("구도")
        if not isinstance(이름, str) or 빈칸(이름): 걸림(cut, "「장면」 칸이 비었다 — 장면 · 빛을 표에 한 번 적는다(51)"); 이름 = None
        elif not isinstance(장면표.get(이름), dict): 걸림(cut, f"장면 「{이름}」이 장면 표에 없다 — 장면 · 빛을 표에 한 번 적는다(51)")
        if not isinstance(인물, list) or not all(isinstance(n, str) for n in 인물):
            걸림(cut, "「인물」 칸이 없다 — 나오는 사람 이름을 적고 사람 없는 컷은 []로 밝힌다(일관성 — 12 · G11)"); 인물 = None
        else:
            for 누구 in 인물:
                if not isinstance(인물표.get(누구), dict): 걸림(cut, f"인물 「{누구}」가 인물 표에 없다 — 묘사 · 기준 그림을 표에 한 번 적는다(일관성 — 12 · G11)")
        if 인물:   # T3 사람 컷의 연기 박자
            연기 = [b for b in (d.get("연기") if isinstance(d.get("연기"), list) else []) if isinstance(b, dict)]
            박자수 = sum(1 for b in 연기 if 숫자(b.get("t")) is not None and not 빈칸(b.get("무엇")))
            if 박자수 < 2: 걸림(cut, f"사람 컷에 연기 박자(몇 초에 · 무엇을)가 없다(26) — t(초)와 무엇을 적은 박자가 {박자수}개다, 둘 이상 적는다")
            낱말 = list(dict.fromkeys(w for b in 연기 for w in 연기정지낱말(str(b.get("무엇") or ""), tuple(인물표))))
            if 낱말: 걸림(cut, f"연기 박자에 사람을 멈추는 낱말 「{' · '.join(낱말)}」 — 숨 · 눈 · 무게 · 손 · 머리칼의 움직임으로 바꾼다(26)")
        elif 인물 == [] and 빈칸(d.get("움직임")): 주의(cut, "사람 없는 컷 — 무엇이 움직이나(「움직임」 칸이 비었다)")
        if 빈칸(구도): 걸림(cut, "「구도」 칸이 비었다 — 크기 · 각도를 적는다(50)")
        if i == 0: continue
        p = det[i - 1]; 앞이름 = p.get("장면") if isinstance(p.get("장면"), str) else None; 앞인물 = p.get("인물")
        # T4 이웃한 두 컷이 장면 · 인물 · 구도가 모두 같다
        if (이름 and 이름 == 앞이름 and 인물 is not None and isinstance(앞인물, list) and all(isinstance(n, str) for n in 앞인물) and set(인물) == set(앞인물)
                and not 빈칸(구도) and not 빈칸(p.get("구도")) and 구도정리(구도) == 구도정리(p.get("구도")) and d.get("이어찍기") is not True):
            걸림(cut, f"같은 구도 컷을 잇달아 붙임(50) — 앞 컷 {p.get('cut')}과 장면 · 인물 · 구도(「{구도}」)가 같다(크기 · 각도를 바꾸거나, 이어 찍은 컷이면 이어찍기: true)")
        # T5 이웃한 두 컷의 시간대가 다르다
        a = (장면표.get(앞이름) or {}).get("시간대") if 앞이름 and isinstance(장면표.get(앞이름), dict) else None
        b = (장면표.get(이름) or {}).get("시간대") if 이름 and isinstance(장면표.get(이름), dict) else None
        if not 빈칸(a) and not 빈칸(b) and 한칸(a) != 한칸(b) and d.get("시간건너뜀") is not True:
            걸림(cut, f"컷 사이 낮 · 밤이 바뀜(51) — 앞 컷 {p.get('cut')} 「{a}」 → 이 컷 「{b}」(날 · 때가 바뀌는 컷이면 시간건너뜀: true)")
        # T6 — 같은 cut · 같은 판을 이어 찍은 연속 토막(이어찍기: true)은 앞 토막에서 그대로 넘어온다(GA12 · GA5 · GA15).
        #   앞에 다른 cut이 하나도 없으면(첫 컷의 대안 판 C1b) 넘어올 앞 장면이 없다(GA6)
        판값 = 컷표읽기().판
        앞장면 = any(isinstance(x, dict) and (x.get("cut") != d.get("cut") or 판값(x) == 판값(d)) for x in det[:i])   # r4 GA9 — 첫 컷 같은 판의 둘째 토막도 앞 장면이 있다
        이어토막 = d.get("이어찍기") is True and p.get("cut") == d.get("cut") and 판값(p) == 판값(d)
        if 빈칸(d.get("넘어옴")) and 앞장면 and not 이어토막:
            if 개연성: 걸림(cut, "「넘어옴」 칸이 비었다 — 앞 컷에서 넘어올 까닭과 전환 동작을 적는다(69 · T6)")
            else: 주의(cut, "「넘어옴」 칸이 비었다 — 앞 컷에서 넘어올 까닭(29)")
    # T17 같은 시작 그림 · 같은 받은 영상을 두 컷이 쓴다(50) / T18 되풀이해 나오는 탈것 · 소품 한 줄(51) / T20 사람과 탈것이 한 컷이면 인물 키(63) / T25 탈것 둘 이상이면 장면 차간격(63) / T26 말자막 크기(4)
    # T21 내레이션 · 대사 원고는 맥락 없는 눈이 줄마다 「바로」로 판정한 기록이 지금 글 그대로 있어야 한다(64)
    # T22 한 편에 색감 하나(51) · T23 같은 분야 최상급 실제 광고 둘(3) · T24 감정흐름 — 희노애락의 굴곡과 세기(14)
    for 등급, 어디, 글 in 시작그림검사(seq, 폴더, 그림폴더, 읽은=읽은) + 소품줄검사(seq) + 인물키검사(seq, 폴더) + 원고시험검사(seq, 폴더) + 색감검사(seq, 폴더) + 최상급검사(seq) + 감정흐름검사(seq, 폴더): (걸림 if 등급 == "걸림" else 주의)(어디, 글)
    for 등급, 어디, 글 in 차간격검사(seq, 폴더) + 자막크기검사(seq, 폴더) + 타당성검사(seq, 폴더, 읽은=읽은): (걸림 if 등급 == "걸림" else 주의)(어디, 글)   # T25 · T26(11-18 YOUTH UP 「잠깐」)
    # T7 기승전결
    rows = [row for row in (seq.get("seq") or []) if isinstance(row, (list, tuple)) and row]
    띠 = {str(row[2]).strip() for row in rows if len(row) > 2}
    빠진띠 = [k for k in "기승전결" if not any(b.startswith(k) for b in 띠)]
    if 빠진띠: 걸림("표", f"seq의 띠에 {' · '.join(빠진띠)}이(가) 없다 — 기 · 승 · 전 · 결을 모두 채운다(14)")
    # T28 감정 자리가 있나(33 — 얼굴 폭은 항목 「얼굴」이 그림에서 잰다) · T29 컷마다 앵글 세 칸과 까닭, 이웃 컷과 모두 같으면 걸림(50)
    # T30 시늉에 맡긴 뜻은 같은 컷의 말이나 진짜 소품이 받친다(29 · 11-20)
    # T31 둘레에 무리가 있는 컷은 「둘레」 칸 · 끝 그림의 둘레 자리를 본다(26 · 11-21)
    # T33 「넘어옴」이 깸 · 일어남 · 놀람 같은 상태 바뀜을 건너뛰지 않나(29 · 12-01) · T35 제품을 쓰는 동작이 실제 쓰는 법대로인가(65 · 12-02)
    for 등급, 어디, 글 in 감정자리검사(seq, 폴더, 읽은=읽은) + 앵글검사(seq, 폴더, 그림폴더, 읽은=읽은) + 시늉검사(seq, 폴더) + 둘레검사(seq, 폴더, 읽은=읽은) + 상태건너뜀검사(seq, 폴더) + 쓰임검사(seq, 폴더): (걸림 if 등급 == "걸림" else 주의)(어디, 글)
    for 등급, 어디, 글 in 호흡인서트검사(seq, 폴더) + 립싱크결합검사(seq, 폴더) + 견본출처검사(seq, 폴더) + 노래방자막검사(seq, 폴더) + 굽기전세팅검사(seq, 폴더, 읽은=읽은, 파일누락주의=파일누락주의, 지시문=지시문): (걸림 if 등급 == "걸림" else 주의)(어디, 글)   # T36 · T37 · T38(12-08) · T39(12-10) · T40(12-14)
    # T8 끝
    끝 = seq.get("끝")
    if not isinstance(끝, dict): 걸림("끝", "「끝」 표가 없다 — 끝 컷 · 가장 센 그림 · 제품(브랜드)이 보이는지 · 로고 멈춤 초를 적는다(2 · 45 · 53)")
    else:
        마지막 = rows[-1][0] if rows else (det[-1].get("cut") if det else None)
        if 빈칸(끝.get("컷")) or 끝.get("컷") != 마지막: 걸림("끝", f"「끝.컷」({끝.get('컷')})이 seq의 마지막 컷({마지막})이 아니다 — 끝 그림은 마지막 컷에 둔다(2 · 45 · 53)")
        if 빈칸(끝.get("가장센그림")): 걸림("끝", "「끝.가장센그림」 칸이 비었다 — 끝에 이 편에서 가장 센 그림을 둔다(2 · 45 · 53)")
        if 끝.get("제품보임") is not True and 끝.get("브랜드보임") is not True: 걸림("끝", "끝에 제품(브랜드)이 안 보인다 — 「끝.제품보임」이나 「끝.브랜드보임」이 true여야 한다(2 · 45 · 53)")
        멈춤 = 끝.get("로고멈춤초")
        if 멈춤 is None:
            if 빈칸(끝.get("로고없음")): 주의("끝", "「끝.로고멈춤초」가 없다 — 로고 없는 편이면 「끝.로고없음」에 까닭을 적는다(2 · 45 · 53)")
        elif 숫자(멈춤) is None: 걸림("끝", f"「끝.로고멈춤초」({멈춤})는 초 숫자로 적는다(2 · 45 · 53)")
        elif 숫자(멈춤) < 2: 걸림("끝", f"로고 멈춤 {숫자(멈춤):g}초 — 2초 이상 멈춘다(2 · 45 · 53)")
    # T9 글자
    글자 = seq.get("글자")
    if not isinstance(글자, list): 걸림("글자", "「글자」 칸이 없다 — 화면에 나오는 글자를 모두 적고 글자 없는 편은 []로 밝힌다(24 · 46 · 55)")
    else:
        날짜 = 편날짜(seq, 폴더); 엄격 = bool(날짜 and 날짜 >= 시안부터)   # 편 날짜가 시안부터 이후면 얹는 말 판정도 엄격(굽는 말이 끝에 와야 센다)과 T19를 함께 본다
        사전표, 사전컨셉, 사전탈 = 글자사전()
        컨셉 = str(seq.get("컨셉") or "").strip()
        T32범위 = bool(날짜 and 날짜 >= 글자부터 and 컨셉)   # T32는 글자부터(그날 포함) 시작한 컨셉 편만
        컨셉줄 = (사전컨셉 or {}).get(컨셉) if T32범위 else None
        컨셉줄 = 컨셉줄 if isinstance(컨셉줄, dict) else None
        if T32범위 and 사전컨셉 is None:   # 사전을 못 읽으면 T32를 건너뛰지 않고 알린다 — 마감(--영상)이면 걸림(2회차 GA1)
            (걸림 if 영상 else 주의)("글자", f"글자 · CG 사전을 못 읽어 {컨셉} 컨셉의 피하는 글자와 말자막 꼴을 보지 못했다 — {사전탈}(T32)")
        # T34 글자참고(12-02) — 비주얼 편은 같은 제품군에서 많이 본 광고 셋 이상의 글자 · CG를 재서 컷표 「글자참고」에 적은 뒤 글자를 짓는다
        #   (컨셉팩/비주얼.json 비주얼-미술-2). 한 줄 = {제목, 주소, 조회(또는 수상), 글자, CG}. 이날부터 시작한 편은 걸림, 앞 편은 주의
        if 컨셉 == "비주얼" and 날짜:
            참 = seq.get("글자참고"); 참 = 참 if isinstance(참, list) else []
            찬 = [r for r in 참 if isinstance(r, dict) and all(not 빈칸(r.get(k)) for k in ("주소", "글자", "CG")) and not (빈칸(r.get("조회")) and 빈칸(r.get("수상")))]
            if len(찬) < 3:
                (걸림 if 날짜 >= 참고부터 else 주의)("글자", f"비주얼 편의 「글자참고」가 {len(찬)}줄이다 — 같은 제품군에서 많이 본 광고 셋 이상을 3~4초마다 멈춰 "
                    "글자(크기 · 굵기 · 자리 · 색)와 CG(장면에 넣은 물체)를 재 {제목, 주소, 조회, 글자, CG}로 적고 그 값으로 글자를 짓는다(24 · 비주얼-미술-2 · 12-02). "
                    "같은 제품군 값이 컨셉팩/비주얼.json 「제품군글자CG」에 있으면 그것부터 옮긴다")
        if os.environ.get("SYNK_TEXT_CG_FILE"):   # 시험이 바꿔 끼운 사전 — 시험 밖에 남은 변수가 보이게 한다
            주의("글자", f"글자 · CG 사전 자리가 SYNK_TEXT_CG_FILE({글자사전경로})로 바뀌어 있다 — 시험 밖에서는 이 변수를 지운다")
        # 사전의 컨셉 줄 꼴이 어긋나면(피함이 글 · 자막이 글) 빈 값으로 읽는다 — 자막 꼴은 「고르기 전」 쪽이다(11-25 GPT 검수 GA5)
        피함 = 컨셉줄.get("피함") if 컨셉줄 and isinstance(컨셉줄.get("피함"), list) else []
        요령 = 컨셉줄.get("요령") if 컨셉줄 and isinstance(컨셉줄.get("요령"), str) else ""
        자막줄 = 컨셉줄.get("자막") if 컨셉줄 and isinstance(컨셉줄.get("자막"), dict) else {}

        def 갈래(g):   # 사전 이름은 옛 여섯 갈래로 읽어 아래 검사를 그대로 탄다. 글이 아닌 종류(목록 등)는 그대로 돌려 종류 걸림으로 낸다(GA3)
            n = g.get("종류")
            return (사전표 or {}).get(n, {}).get("컷표", n) if isinstance(n, str) else n
        for k, g in enumerate(글자):
            if not isinstance(g, dict): 걸림("글자", f"글자 {k + 1}번이 표 꼴({{글, 종류, 어디, 만드는법}})이 아니다"); continue
            누구 = f"글자 「{한칸(g.get('글') or '')[:16] or k + 1}」"; 이름 = g.get("종류"); 종류 = 갈래(g); 법 = g.get("만드는법")
            if 종류 not in 글자종류:
                걸림("글자", f"{누구}의 종류(「{이름}」)가 글자 · CG 사전(영상양식/글자CG.json)의 이름이나 {' · '.join(글자종류)} 가운데 하나가 아니다"
                           + (f" — 사전을 못 읽었다: {사전탈}" if 사전표 is None else ""))
            if 빈칸(법): 걸림("글자", f"{누구}의 「만드는법」 칸이 비었다 — 그린 글자 · 장면과 한 장으로 구움(말자막 · 정보는 자막 도구)처럼 어떻게 만드는지 적는다(24 · 46 · 55)")
            elif 종류 in ("강조", "이름", "끝로고", "장면속") and 글꼴로쳤나(str(법), 엄격) and not (종류 == "강조" and 스티커글자인가(str(법))):
                걸림("글자", f"{누구}({이름}) 만드는법 「{한칸(법)[:40]}」 — 강조 · 이름 · 장면 속 글자는 글꼴로 치지 않는다(24 · 46 · 55). "
                           "장면에 굽는 글자면 참고 원고를 앞에, 「장면과 한 장으로 굽는다」를 끝에 쓰고, 화면에 얹지 않는다는 말은 「얹지 않는다」처럼 그 말에 붙여 쓴다")
            if not 빈칸(법) and 종류 in ("강조", "이름", "끝로고", "장면속", "정보") and (m := 글자효과.search(str(법))):
                (걸림 if (날짜 and 날짜 >= 효과부터) else 주의)("글자", f"{누구}({이름}) 만드는법에 「{m.group(1)}」 — 글자 둘레에 두르는 기성 효과(후광 · 글로우 · 반짝이)는 컨셉 이름을 붙여도 싸 보인다(24 · 12-02). "
                    "정보 글은 효과 없는 가는 글자로, 강조 글은 그 편 그림 엔진으로 그린 재질 글자로 만든다")
            if 종류 == "정보" and re.search(r"구석|왼쪽 ?위|오른쪽 ?위", str(g.get("어디") or "")): 주의("글자", f"{누구}(정보)가 화면 구석 · 위쪽에 있다 — 읽히는 자리인지 본다(40)")
            if 컨셉줄 and isinstance(이름, str) and 이름 in 피함:
                주의("글자", f"{누구}({이름})는 {컨셉} 컨셉이 피하는 글자다 — {한칸(요령)[:80]}(영상양식/글자CG.json)")
            if 컨셉줄 and 사전표 and isinstance(이름, str) and 이름 in 글자종류 and 이름 not in 사전표:   # 옛 갈래 이름으로는 피함을 못 본다(GA4)
                후보 = [n for n, x in 사전표.items() if x.get("컷표") == 이름]
                주의("글자", f"{누구}의 종류를 옛 갈래 이름 「{이름}」으로 적었다 — 사전 이름({' · '.join(후보)})으로 적어야 {컨셉} 컨셉이 피하는 글자인지 본다(영상양식/글자CG.json)")
        # T19 글자 시안(11-16) — 편 날짜가 시안부터 이후인 컷표만(위 「시안부터」 머리말). 날짜를 못 읽으면 돌지 않는다
        # T32(11-25 「자막 · CG 양식」): 말자막 꼴을 아직 고르지 않은 컨셉(사전 「컨셉.<이름>.자막.상태」가 고르심이 아님)의 새 편은 말자막도 시안 둘을 먼저 만든다
        말자막시안 = bool(컨셉줄 and 자막줄.get("상태") != "고르심")
        if 엄격:
            for k, g in enumerate(글자):
                if not isinstance(g, dict) or not (갈래(g) in 시안종류 or (말자막시안 and 갈래(g) == "말자막")): continue
                누구 = f"글자 「{한칸(g.get('글') or '')[:16] or k + 1}」"; 종류 = g.get("종류")
                목록 = 시안목록(g)
                if 폴더 is not None:
                    # 같은 파일을 상대 · 절대 경로로 두 번 적거나 같은 그림을 이름만 바꿔 복사한 것은 하나로 센다 — 내용(바이트)이 같으면 같은 시안이다(11-16 GPT 검수 GA3)
                    있음, 없는것, 겹침, 본내용 = [], [], 0, set()
                    for x in 목록:
                        p = Path(x) if Path(x).is_absolute() else Path(폴더) / x
                        if not p.is_file(): 없는것.append(x); continue
                        try: 열쇠 = _파일내용열쇠(p)
                        except OSError: 없는것.append(x); continue
                        if 열쇠 in 본내용: 겹침 += 1; continue
                        본내용.add(열쇠); 있음.append(x)
                else:   # 편 폴더를 안 넘긴 실행 — 파일은 못 보고 적힌 수만 센다
                    있음, 없는것, 겹침 = 목록, [], 0
                if len(있음) >= 2: continue
                뺌 = g.get("시안없음")
                세기 = (f"「시안」에 {'있는 파일이' if 폴더 is not None else '적힌 그림이'} {len(있음)}개다" + (f"(없는 파일: {' · '.join(없는것[:3])})" if 없는것 else "")
                      + (f"(내용이 같은 그림 {겹침}개는 하나로 셌다)" if 겹침 else ""))
                말자막줄 = 말자막시안 and 갈래(g) == "말자막"   # T32 줄은 「시안없음」으로 넘기지 않는다 — 고르신 꼴을 사전에 적는 것만 이 줄을 푼다(GA1)
                if not 빈칸(뺌) and not 말자막줄:
                    주의("글자", f"{누구}({종류}) {세기} — 「시안없음」 까닭: {한칸(뺌)[:60]}"); continue
                글 = (f"{누구}({종류}) {세기} — 실제 장면 위에 얹은 시안을 둘 이상 만들어 그 그림 경로를 「시안」에 적는다"
                     + (f". {컨셉} 컨셉은 말자막 꼴을 아직 고르지 않았다 — 견본 둘을 보여 드려 고르시게 하고, 고르시면 사전 「컨셉.{컨셉}.자막」에 상태 고르심과 꼴을 적는다"
                        + ("(이 줄은 「시안없음」으로 넘기지 않는다)" if not 빈칸(뺌) else "") + "(영상양식/글자CG.json)"
                        if 말자막줄 else "(점검표 7 · 22 · 24 · 46 — 11-11 서울로 끝 제목은 시안 없이 얹어 기각됐다)"))
                (걸림 if 영상 else 주의)("글자", 글)
            # 정보 글을 화면 위에 조판 · 합성해 얹는 줄(11-11 서울로 연도 꼬리표 HTML) — 작품 편이면 딱지로 읽힌다. 앱 · 화면 시연처럼 일부러 얹는 편도 있어 주의 한 줄
            얹은정보 = [g for g in 글자 if isinstance(g, dict) and 갈래(g) == "정보" and 얹었나(str(g.get("만드는법") or ""), 엄격, 정보얹어침)]
            # 12-02 둘째: 정보 글도 글꼴로 쳐서 얹지 않는다 — 블렌더로 굽거나 그림 지시문에 넣는다. 「얹는까닭」(앱 · 화면 시연)이 있는 줄만 주의로 둔다
            친정보 = [g for g in 글자 if isinstance(g, dict) and 갈래(g) == "정보" and not 빈칸(g.get("만드는법"))
                     and (글꼴로쳤나(str(g.get("만드는법")), 엄격) or 얹었나(str(g.get("만드는법")), 엄격, 정보얹어침))]
            if 친정보:
                막을것 = [g for g in 친정보 if 빈칸(g.get("얹는까닭"))]
                (걸림 if (날짜 and 날짜 >= 글자굽기부터 and 막을것) else 주의)("글자",
                    f"정보 글 {len(친정보)}줄(「{한칸(친정보[0].get('글') or '')[:16]}」{' 외' if len(친정보) > 1 else ''})을 글꼴로 쳐서 화면에 얹는다 — "
                    "때 표시 · 머리줄 · 설명선 · 고지도 블렌더로 장면 판과 함께 굽거나 그림 지시문에 넣어 장면과 한 장으로 굽는다(점검표 24 · 12-02 「왠만하면 일반 텍스트 입력 텍스쳐는 쓰지마」). "
                    "앱 · 화면 시연처럼 일부러 얹는 줄은 「얹는까닭」을 적는다")
                얹은정보 = []
            if 얹은정보:
                주의("글자", f"정보 글 {len(얹은정보)}줄을 화면에 얹는다(「{한칸(얹은정보[0].get('글') or '')[:16]}」{' 외' if len(얹은정보) > 1 else ''}) — "
                           "광고 · 공모 · 포트폴리오 작품이면 정보 글도 얹으면 딱지로 읽힌다. 장면에 굽거나 말로 하고, 앱 · 화면 시연처럼 일부러 얹는 편이면 그대로 둔다(점검표 7 · 40 — 11-11 서울로 연도 꼬리표)")
    # T11 소리
    소리 = seq.get("소리") if isinstance(seq.get("소리"), dict) else {}
    if 빈칸(소리.get("목소리")): 걸림("소리", "「소리.목소리」 칸이 비었다 — 누구 목소리인지(52), 목소리가 없는 편이면 「없음」이라고 적는다")
    첫말 = 소리.get("첫말초")
    if 숫자(첫말) is not None and 숫자(첫말) > 3: 주의("소리", f"첫 말이 {숫자(첫말):g}초 — 처음 3초 안에 말이나 끄는 소리가 나오는지 본다(30)")
    elif 첫말 is None and 빈칸(소리.get("초반을끄는것")): 주의("소리", "첫 말이 없는데 「소리.초반을끄는것」 칸이 비었다 — 처음 3초를 무엇이 끄는지 적는다(30)")
    if not any(x["등급"] in ("걸림", "주의") for x in r.항목들[전:]):
        r.더함("틀", "표", "통과", f"틀 2 — 컷 {len(det)} · 장면 {len(쓰는장면)} · 인물 {len(쓰는인물)} · 빈 칸 없음")


컷표에없는판 = ('컷표에 이 판의 컷을 적고 판 id를 컷 이름으로 맞추거나 컷에 「판」을 적는다. 대안 판은 _순서.json 그 판에 "컷": ["<컷 이름>"], '
              '소리만 쓰는 판은 "소리만": true — 연기 · 구도 · 빛을 못 견줬다')


def 빛대조(seq, 컷들, 글):
    """틀 2 — 판의 지시문에 그 컷 장면의 「빛」 문장이 글자 그대로(공백 · 줄바꿈만 한 칸으로) 들었나, 표의 빛 줄 밖에 앞빛을 따로 적지 않았나(60) → [(등급, 글)].
    표의 빛 칸이 빈 것은 틀 검사(T1)가, 빛 이름이 빈 것은 틀 검사(T16)가 건다."""
    out = []; 장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}; 본 = set(); 정리글 = 한칸(글); det = seq.get("detail") or []
    out += 색감대조(seq, 글, "영상")   # T22 — 크레딧내기.py도 이 함수를 부르니 색감 줄도 여기서 본다
    for d in det:
        이름 = d.get("장면")
        if d.get("cut") not in 컷들 or not isinstance(이름, str) or 이름 in 본: continue
        본.add(이름)
        장면 = 장면표.get(이름) if isinstance(장면표.get(이름), dict) else None
        빛 = (장면 or {}).get("빛")
        if 빈칸(빛): continue
        if 한칸(빛) not in 정리글:
            out.append(("걸림", f"장면의 빛 문장이 표와 다르다 — 표의 빛 줄을 그대로 쓴다(51): 장면 「{이름}」 「{한칸(빛)[:70]}」"))
        # (60) 사람이 나오는 판 · 앞빛 이름을 고르지 않은 장면 — 표의 빛 줄 밖에 앞에서 고르게 비추는 빛을 따로 적으면 표의 빛 이름과 어긋난다
        표, _ = 빛이름표(); 이름들 = 빛이름들(장면)
        사람 = any(컷표읽기().사람있음(x, "컷") for x in det if isinstance(x, dict) and x.get("cut") in 컷들 and x.get("장면") == 이름)
        if 표 and 사람 and 이름들 and not any(n.lower() in 표["앞빛허용"] for n in 이름들):
            나머지 = re.sub(r"\s+".join(re.escape(w) for w in 한칸(빛).split()), " ", str(글))   # 표의 빛 줄(공백 · 줄바꿈만 다른 꼴까지)을 걷고 본다
            m = next((x for x in _앞빛_글.finditer(나머지) if not _크로마뒤.match(나머지[x.end():])), None)
            if m: out.append(("걸림", f"지시문에 앞에서 고르게 비추는 빛 「{한칸(m.group(0))[:60]}」 — 장면 「{이름}」의 빛 이름({' · '.join(이름들)})과 어긋난다(60). 빛은 표의 빛 줄만 쓴다"))
    return out


def 지시문항목(seq, r, 경로들, 실내목록=None, 폴더=None, 검수=False):
    """꾸러미 · 지시문 글 검사 — 내기 도구의 굽기전()과 같은 판정 · 같은 등급이다(웹에서 손으로 내는 판은 이 검사가 관문이다). 걸림은 판 id로 적는다.
    검수(--지시문검수)면 지시문 검수 결과도 내기 도구처럼 판마다 본다(지시문검수결과검사). 꾸러미를 짓는 도구는 검수 없이 이 검사를 부른다 —
    검수자는 지은 꾸러미를 보니, 꾸러미를 짓는 단계에서 막으면 검수를 받을 판이 없다."""
    표실내 = {d["cut"] for d in (seq or {}).get("detail", []) if d.get("실내")}; 준실내 = set(실내목록 or [])
    틀2 = 틀둘(seq)
    판들 = 지시문판들(경로들)
    if not 판들: r.더함("지시문", "파일", "확인", "지시문 파일을 못 찾음"); return
    검수판 = []   # 지시문 검수를 받아야 하는 판 — 틀 2 컷표에 이어진, 그림을 쓰는 판
    for 판 in 판들:
        이름, cut, f, 글, 남길것 = 판["id"], 판["컷"], 판["파일"], 판["글"], 판["남길것"]
        정보 = 판정보(판["판"], seq)   # 판을 컷에 이어 그 컷의 실내 · 인물 · (틀 2) 장면의 빛을 본다
        if 정보["프리비즈"]: r.더함("지시문", 이름, "알림", "프리비즈 판 — 지시문 검사 건너뜀(움직임을 참고 영상에서 받는다)"); continue
        if not 글.strip(): r.더함("지시문", 이름, "걸림", f"지시문이 비었다: {f}"); continue
        컷들 = 정보["컷들"]
        실내 = True if ({cut, 이름} & 표실내 or {cut, 이름, *컷들} & 준실내) else 정보["실내"]
        hits = 지시문검사(글, 실내)
        for 등급, 항목, 말 in hits: r.더함("지시문", 이름, 등급, f"({항목}) {말}")
        for 등급, 항목, 말 in 남길것검사(남길것 or ""): r.더함("지시문", 이름, 등급, f"({항목}) {말}")
        for 등급, 항목, 말 in 사람지시문검사(글, 낼판=True, 인물=정보["인물"], 소리만=정보["소리만"], 박자최소=정보["박자최소"]): r.더함(항목, 이름, 등급, 말)   # 항목 「연기」 — 물건 · 실내 줄(지시문)과 섞지 않는다
        for 등급, 항목, 말 in 대사빠르기검사(글, 소리만=정보["소리만"]): r.더함(항목, 이름, 등급, 말)   # 항목 「대사」(11-18)
        if not 정보["소리만"] and not (틀2 and 컷들):
            기본등급 = _리듬등급(seq, 폴더) if (seq or 폴더) else "걸림"
            판파일들 = [str(x).lower() for x in (판["판"].get("파일") or []) if isinstance(x, str)]
            판견본유무 = any(x.endswith((".wav", ".mp3", ".ogg", ".m4a", ".flac")) for x in 판파일들) or bool(판["판"].get("목소리견본"))
            for 등급, 말 in 립싱크지시문(글, 등급=기본등급, 견본있음=판견본유무, 소리설정=판["판"].get("소리"), 판길이=판["판"].get("길이")):
                r.더함("지시문", 이름, (기본등급 if 등급 == "걸림" else 등급), f"(립싱크) {말}")   # T37 — 컷표에 잇지 못한 판은 글·첨부 소리 파일로 본다(CB2 · GB27 · GC13)
        if 정보["소리만"]: r.더함("지시문", 이름, "알림", "소리만 쓰는 판 — 사람 연기 · 컷표 대조 건너뜀")
        elif 틀2 and not 컷들: r.더함("지시문", 이름, "걸림", f"(컷표) 컷표에 없는 판 — {컷표에없는판}")
        elif 틀2:
            for 등급, 말 in 빛대조(seq, 컷들, 글): r.더함("지시문", 이름, 등급, f"(빛) {말}")
            for 등급, 말 in 시늉대조(seq, 컷들, 글): r.더함("지시문", 이름, 등급, f"(시늉) {말}")   # T30(29) — 크레딧내기.py의 굽기전도 같은 함수
            for 등급, 말 in 둘레대조(seq, 컷들, 글, 폴더): r.더함("지시문", 이름, 등급, f"(둘레) {말}")   # T31(26) — 크레딧내기.py의 굽기전도 같은 함수
            for 등급, 말 in 기법대조(seq, 컷들, 글, 폴더): r.더함("지시문", 이름, 등급, f"(기법) {말}")   # T29 기법(11-25) — 크레딧내기.py의 굽기전도 같은 함수
            for 등급, 말 in 립싱크대조(seq, 컷들, 글, 폴더, 소리설정=판["판"].get("소리"), 판길이=판["판"].get("길이"), 판id=이름): r.더함("지시문", 이름, 등급, f"(립싱크) {말}")   # T37(67 · 12-08 · B2 · CB1 · GB9~GB11)
            검수판.append((이름, 글, 컷들))
        if not hits: r.더함("지시문", 이름, "통과", "물건 · 실내 낱말 없음")
    if 검수 and 검수판 and 폴더 is not None:   # 지시문 검수(11-25) — 내기 도구의 굽기전도 같은 함수
        for 등급, 이름, 말 in 지시문검수결과검사(seq, 폴더, 검수판): r.더함("지시문", 이름, 등급, f"(검수) {말}")
    if 틀2:   # (50) 서로 다른 컷의 판이 같은 시작 그림 파일을 쓴다
        for 등급, 이름, 말 in 꾸러미시작그림(seq, 판들): r.더함("지시문", 이름, 등급, 말)
    if 틀2 and 검수판:   # 꾸러미의 1_시작이 지금 구울 그림인가(11-30) — 내기 도구의 굽기전도 같은 함수
        대조판 = [(판["id"], Path(판["파일"]).parent, 판정보(판["판"], seq)["컷들"]) for 판 in 판들 if Path(판["파일"]).name == "지시문.txt" and 판["id"] in {x[0] for x in 검수판}]
        for 등급, 이름, 말 in 꾸러미그림대조(seq, 폴더, 대조판): r.더함("지시문", 이름, 등급, 말)
    if seq:
        for d in seq.get("detail", []):
            for 등급, 항목, 말 in 남길것검사(" ".join(str(d.get(k, "")) for k in ("keep", "남길 것", "line"))): r.더함("지시문", d["cut"], 등급, f"({항목}) {말}")


# ───────── 방향(점검표 43) — 11-15 서울로 애니 네 지적(신발 · 유모차 · 거꾸로 걷는 사람)은 모두 시작 그림부터 반대쪽을 보고 있었고, 그림 글에 무엇이 어디를 보는지가 빠져 있었다 ─────────
# 컷표 그 컷의 구도 · 연기에 걷기 · 들고 남 · 탈것 · 밀고 끄는 물건이 있는데 그림 지시문(표의 장소 · 빛 · 생김새 문장을 걷어 낸 나머지)에 화면 기준 방향이 한 마디도 없으면 걸림.
# 방향을 부정문(「not backwards」 · 「neither foot is turned around」)으로 적으면 나노바나나가 그림을 거절했다(현장 노트 gemini_사진 11-15) — 주의.
_움직이는컷 = re.compile(r"걷|걸어|걸음|들어오|들어와|들어선|떠나|떠난|달려|달아나|뛰어|돌아서|밀고|밀어|끌고|끌어|지나가|지나간|지나친|유모차|승합차|페리|버스|자전거|택시|오토바이")
# 방향 말: 보는 쪽 · 가는 쪽을 뜻하는 말(facing · turned · toward · walking · pointing · from …) 뒤 서른 자 안의 화면 쪽, 또는 카메라 쪽.
# 「near the left of the frame」처럼 자리만 말하는 문장은 세지 않는다 — 표의 장소 문장이 늘 그렇게 쓰여 있어 옛 판이 그것으로 지나갔다.
_방향말 = re.compile(r"\b(fac(e|es|ing)|turn\w*|towards?|head(s|ed|ing)?|walk\w*|strid\w*|stroll\w*|mov(e|es|ing)|point\w*|look\w*|gaz\w*|eyes|glanc\w*|from|out\s+past|run\w*|slid\w*|roll\w*|swim\w*|lean\w*)\b"
                   r"[^.;]{0,30}?(\b(left|right)\s+((edge|side|half|corner|third)\s+)?of\s+the\s+(frame|picture|photo|image|shot)\b|\bframe's\s+(left|right)\s+(edge|side|corner|half)\b)"
                   r"|\btowards?\s+(the\s+camera|the\s+lens|us)\b|\baway\s+from\s+(the\s+camera|the\s+lens|us)\b"
                   r"|\bfrom\s+behind\b|\bbacks?\s+(is\s+|are\s+)?(turned\s+)?(to|toward|towards)\s+the\s+camera\b|\bfac(e|es|ing)\s+(the\s+camera|the\s+lens|us)\b"
                   r"|\bfrom\s+(the\s+)?(left|right)\s+to\s+(the\s+)?(left|right)\b|\b(left|right)-to-(left|right)\b"
                   r"|\bfacing\s+the\s+(way|direction)\s+(they|she|he|it)\s+(walk|walks|are\s+walking|is\s+walking|move|moves|go|goes|are\s+going|is\s+going)\b", re.I)
_방향부정 = re.compile(r"\b(not|never|no|neither|nor)\b[^.;]{0,40}?\b(backwards?|reversed|turned\s+around|upside[- ]down|the\s+wrong\s+way)\b", re.I)


# 문장마다 볼 것: 걷는 사람과 탈것 · 밀고 끄는 물건을 부르는 문장은 그 문장이나 바로 다음 문장에 방향 말이 있어야 한다(컷 전체에 한 마디만 있으면 나머지가 빠져도 지나갔다).
_움직이는것 = re.compile(r"\b(walk\w*|strid\w*|stroll\w*|march\w*|pram|prams|stroller|pushchair|buggy|ferry|bus|van|taxi|bicycle|bike|scooter|wheelchair|trolley)\b", re.I)
_방향예시 = ("「walking toward the left edge of the frame」 · 「seen from behind, walking away from the camera」 · "
          "「the pram's hood faces the left edge of the frame」처럼 화면 기준으로 보이는 대로 적는다(점검표 43)")


def 방향검사(d, 나머지, 원문, 걷어낼=()):
    """그림 지시문 한 장의 방향 줄 — [(등급, 글)]. d는 컷표 그 컷, 나머지는 표의 장소 · 빛 · 생김새 문장을 걷어 낸 지시문 글,
    걷어낼은 더 걷어 낼 표 문장(인물 묘사 · 옷 — 「leather shoes」 같은 옷 낱말은 방향을 물을 일이 아니다)."""
    out = []
    글 = 나머지
    for v in 걷어낼:
        if not 빈칸(v): 글 = re.sub(r"\s+".join(re.escape(w) for w in 한칸(v).split()), " ", 글)
    # 참고 그림 목록(REFS)과 금지(NOT) 줄은 이름을 늘어놓을 뿐이라 방향으로도 세지 않고 묻지도 않는다(「REFS: [IMG1] Sua facing the camera」는 장면의 방향이 아니다). 「inside the van」 · 「van interior」는 장소다.
    본문 = "\n".join(l for l in 글.splitlines() if not re.match(r"\s*(REFS|NOT)\s*:", l))
    움직임 = " ".join([str(d.get("구도") or "")] + [str(x.get("무엇") or "") for x in (d.get("연기") or []) if isinstance(x, dict)])
    m = _움직이는컷.search(움직임)
    if m and not _방향말.search(본문):
        out.append(("걸림", f"컷표에 「{m.group(0)}」(걷기 · 들고 남 · 탈것 · 밀고 끄는 물건)이 있는데 그림 지시문에 어디를 보고 어느 쪽으로 가는지가 없다 — 사람 · 신발 · 탈것 · 미는 물건마다 {_방향예시}"))
    else:
        문장들 = [s.strip() for s in re.split(r"(?<=[.;!?])\s+|\n+", 본문) if s.strip()]
        # 같은 것(걷는 사람 · 유모차 · 페리 …)은 지시문 어딘가에서 한 번 방향이 적히면 된다 — 다른 문장에서 자리만 다시 부를 때마다 묻지 않는다
        def 갈래(w):
            w = w.lower()
            if re.match(r"(walk|strid|stroll|march)", w): return "걷는 사람"
            if re.match(r"(pram|stroller|pushchair|buggy)", w): return "유모차"
            return w
        첫자리, 적힘 = {}, set()
        for i, s in enumerate(문장들):
            for x in _움직이는것.finditer(s):
                if re.search(r"\binside\s+(the\s+|a\s+|his\s+|her\s+)?$", s[:x.start()], re.I) or re.match(r"['’]?s?\s+(interior|stop|stops|shelter|lane|station|route|timetable|ticket|driver)\b", s[x.end():], re.I): continue
                g = 갈래(x.group(0)); 첫자리.setdefault(g, (x.group(0), s))
                if any(_방향말.search(문장들[k]) for k in (i - 1, i, i + 1) if 0 <= k < len(문장들)): 적힘.add(g)
        빠진 = [f"「{w}」 — 「{s[:70]}」" for g, (w, s) in 첫자리.items() if g not in 적힘]
        if 빠진:   # 낱말로 짐작하는 판정이라 확인 — 그 물건이 화면에서 정말 어느 쪽을 보는지 읽고, 빠졌으면 적는다
            out.append(("확인", f"걷는 사람 · 탈것 · 미는 물건 가운데 어디를 보고 어느 쪽으로 가는지가 한 번도 안 적힌 것: {' / '.join(빠진[:3])}{' …' if len(빠진) > 3 else ''} — {_방향예시}"))
    n = _방향부정.search(원문)
    if n:
        out.append(("주의", f"방향을 부정문으로 적었다 — 「{n.group(0)[:80]}」(그림 엔진이 거절하거나 오히려 그린다 · 「the rounded back of each boot faces the camera」처럼 보이는 대로 적는다 · 점검표 43)"))
    return out


def 그림지시문항목(seq, r, 경로들, 폴더=None):
    """이미지 콘티 지시문(<폴더>/<컷>.txt — 파일 이름이 컷 이름) — 틀 2일 때 그 컷 장면의 장소 · 빛, 인물마다 묘사 · 옷 문장이 글자 그대로 들었나(G11 · 51)."""
    if not 틀둘(seq):
        r.더함("그림지시문", "표", "알림", "옛 틀 컷표 — 이미지 지시문을 표와 견주지 않았다(틀 2로 옮기면 돈다)"); return
    파일 = {}
    for p in map(Path, 경로들):
        if not p.exists(): r.더함("그림지시문", p.name, "확인", f"경로를 못 찾음: {p}"); continue
        for f in (sorted(p.glob("*.txt")) if p.is_dir() else [p]):
            파일.setdefault(f.stem, f)
            파일.setdefault(re.sub(r"^\d+_", "", f.stem), f)   # 「01_C1.txt」처럼 순번을 붙인 이름도 받는다
    if not 파일: r.더함("그림지시문", "파일", "확인", "이미지 지시문 파일(<컷>.txt)을 못 찾음"); return
    det = seq.get("detail") or []
    장면표 = seq.get("장면") if isinstance(seq.get("장면"), dict) else {}
    인물표 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}
    컷들 = list(dict.fromkeys(d["cut"] for d in det))
    쓴파일 = set()
    # (51) 되풀이해 나오는 탈것 · 소품 — 맨 위 「소품」 표의 줄(낱말이 적힌 줄)과 표에 줄이 없는 탈것 낱말
    나옴 = 소품나오는컷(seq)
    소품줄 = {이름: dict(낱말={w.lower() for w in 소품낱말(줄)}, 정규식=낱말정규식(소품낱말(줄)), 색=색낱말들(줄.get("색")) | 색낱말들(줄.get("생김새")), 생김새=줄.get("생김새"))
              for 이름, 줄 in 소품표줄(seq).items() if isinstance(줄, dict) and 소품낱말(줄)}
    생김새걷기 = [re.compile(r"\s+".join(re.escape(w) for w in 한칸(x["생김새"]).split())) for x in 소품줄.values() if not 빈칸(x["생김새"])]
    덮인낱말 = {w for x in 소품줄.values() for w in x["낱말"]}
    줄없는탈것 = {w: 낱말정규식([w]) for w in _탈것낱말 if w not in 덮인낱말}
    탈것색 = {}   # 표에 줄이 없는 탈것 낱말 → {컷: 그 컷의 지시문에서 그 낱말에 붙은 색}
    짝들 = []   # (견줄 이름, 컷 줄, 파일) — 시작 그림 <컷>.txt는 꼭 있어야 하고, 끝 · 가운데 그림 <컷>_끝.txt · <컷>_가운데.txt는 있으면 같은 규칙으로 본다
    for cut in 컷들:
        d = next(x for x in det if x["cut"] == cut); f = 파일.get(cut)
        짝들.append((cut, d, f if f is not None and f.exists() else None))
        for 꼬리 in ("_가운데", "_끝"):
            g = 파일.get(f"{cut}{꼬리}")
            if g is not None and g.exists(): 짝들.append((f"{cut}{꼬리}", d, g))
    for cut, d, f in 짝들:
        if f is None:
            r.더함("그림지시문", cut, "주의", f"이미지 지시문 파일이 없다: {cut}.txt"); continue
        원문 = f.read_text(encoding="utf-8")
        쓴파일.add(f); 글 = 한칸(원문); 빠짐 = []
        장면 = 장면표.get(d.get("장면")) if isinstance(d.get("장면"), str) else None
        for k in ("장소", "빛"):
            v = (장면 or {}).get(k) if isinstance(장면, dict) else None
            if not 빈칸(v) and 한칸(v) not in 글: 빠짐.append(f"장면 「{d.get('장면')}」의 {k}")
        for _, 말 in 색감대조(seq, 원문, "그림"): 빠짐.append(f"색감 「{seq.get('색감').strip()}」의 뼈대")   # T22 — GRADE 줄
        # T22 — 옷 · 벽 · 소품 색. PALETTE 줄의 글에서 찾는다 — 지시문 어디에든 있으면 지나가게 두면 PALETTE를 다른 색으로 적고 표의 문장을 NOTE에 남긴 지시문이 통과한다(11-21 GPT 검수)
        if isinstance(seq.get("세트"), str) and not 빈칸(seq.get("세트")) and not any(한칸(seq["세트"]) in 한칸(t) for l, t in 칸들(원문) if l == "PALETTE"): 빠짐.append("「세트」(PALETTE 줄)")
        맨얼굴 = d.get("그림단계") == "맨얼굴"   # 칠한 얼굴을 두 단계로 굽는 컷 — 1단계 판은 인물의 「맨얼굴묘사」로 견주고, 칠은 편 공통 편집 지시문(_로 시작하는 파일)이 맡는다
        # 그 그림에 실제로 나오는 사람 — 컷 도중에 들어오는 사람은 시작 그림에 없다(「그림인물」), 끝 그림은 「끝그림인물」. 없으면 컷의 「인물」
        사람들 = d.get("인물") if cut.endswith("_가운데") else 컷표읽기().사람(d, "끝" if cut.endswith("_끝") else "시작")   # 읽은 표 — 「그림인물」: []은 그 그림에 사람이 없다
        for 누구 in (사람들 if isinstance(사람들, list) else []):
            p = 인물표.get(누구) if isinstance(누구, str) else None
            for k in ("묘사", "옷"):
                kk = "맨얼굴묘사" if (k == "묘사" and 맨얼굴 and isinstance(p, dict) and not 빈칸(p.get("맨얼굴묘사"))) else k
                v = p.get(kk) if isinstance(p, dict) else None
                if not 빈칸(v) and 한칸(v) not in 글: 빠짐.append(f"인물 「{누구}」의 {kk}")
        # 소품: 표에 그 컷에 나온다고 적은 소품은 생김새 문장이 글자 그대로(인물 옷과 같은 대조). 색은 표의 생김새 줄을 걷어 낸 나머지 글에서 그 이름씨에 붙은 것만 본다
        나머지 = 원문
        for pat in 생김새걷기: 나머지 = pat.sub(" ", 나머지)
        for k in ("장소", "빛"):   # 표의 장소 · 빛 문장은 넓은 그림 기준이라 클로즈업에도 그대로 들어간다 — 그 안의 소품 낱말은 지시문을 쓴 사람의 말이 아니다
            v = (장면 or {}).get(k) if isinstance(장면, dict) else None
            if not 빈칸(v): 나머지 = re.sub(r"\s+".join(re.escape(w) for w in 한칸(v).split()), " ", 나머지)
        그대로 = {이름: not 빈칸(x["생김새"]) and 한칸(x["생김새"]) in 글 for 이름, x in 소품줄.items()}
        확인들 = []
        끝칸 = d.get("끝소품") if cut.endswith("_끝") and isinstance(d.get("끝소품"), dict) else {}   # 컷 도중에 화면을 떠나거나 들어오는 소품 — 끝 그림만 따로 적는다
        나오나 = lambda 이름: (끝칸[이름] not in _소품없음) if 이름 in 끝칸 else d["cut"] in 나옴.get(이름, [])
        for 이름, x in 소품줄.items():
            짝 = [n for n, y in 소품줄.items() if y["낱말"] & x["낱말"]]   # 같은 낱말로 부르는 줄(빨간 차 · 파란 차)은 색을 함께 받아 준다
            색, 구절, n = 붙은색들(나머지, x["정규식"])
            if 나오나(이름):   # 끝 · 가운데 그림도 그 컷의 소품 칸으로 본다(끝 그림은 「끝소품」이 있으면 그것으로)
                if not 그대로[이름] and not 빈칸(x["생김새"]): 빠짐.append(f"소품 「{이름}」의 생김새")
            elif n and not any(그대로[k] for k in 짝):
                확인들.append(f"지시문에 「{x['정규식'].search(나머지).group(0)}」이(가) 나오는데 소품 「{이름}」의 생김새 문장이 없다 — 이 컷에 나오면 표의 생김새 줄을 그대로 쓰고 컷의 「소품」 칸에도 적는다(51)")
            허용 = set().union(*(소품줄[k]["색"] for k in 짝))
            if 색 - 허용:
                확인들.append(f"소품 「{이름}」에 표에 없는 색 「{' · '.join(sorted(색 - 허용))}」 — 「{구절[0]}」(표의 색: {' · '.join(sorted(허용)) or '없음'}). 같은 {이름}이면 색을 따로 적지 않고 표의 생김새 줄만 쓴다(51)")
        for w, pat in 줄없는탈것.items():
            색, _, n = 붙은색들(나머지, pat)   # 장소 · 빛 문장 속 탈것은 모든 컷에 같은 글이라 색이 갈릴 수 없다
            if n: 탈것색.setdefault(w, {})[cut] = 색
        if 빠짐: r.더함("그림지시문", cut, "걸림", f"{' · '.join(빠짐)} 문장이 글자 그대로 들어 있지 않다 — 이미지 지시문은 표의 장소 · 빛 · 인물 · 소품 줄을 그대로 쓴다(G11 · 51)")
        else: r.더함("그림지시문", cut, "통과", "장소 · 빛 · 인물 줄이 표 그대로")
        for 말 in dict.fromkeys(확인들): r.더함("그림지시문", cut, "확인", 말)
        사람문장 = [p.get(k) for p in 인물표.values() if isinstance(p, dict) for k in ("묘사", "맨얼굴묘사", "옷", "기준그림구성")]
        for 등급, 말 in 방향검사(d, 나머지, 원문, 사람문장): r.더함("방향", cut, 등급, 말)
        for 등급, 말 in 렌즈지시문검사(seq, d, cut, 원문, 폴더): r.더함("그림지시문", cut, 등급, f"(렌즈) {말}")
        for 등급, 말 in 기법대조(seq, [d["cut"]], 원문, 폴더, 곳="그림"): r.더함("그림지시문", cut, 등급, f"(기법) {말}")
    for w, 컷색 in 탈것색.items():
        if len(컷색) < 2: continue
        색있는 = [s for s in 컷색.values() if s]
        한줄 = "맨 위 「소품」 표에 한 줄(낱말 · 색 · 생김새 · 기준그림)로 적고 그 생김새 문장을 모든 컷에 쓴다"
        if any(not (a <= b or b <= a) for a in 색있는 for b in 색있는):   # 한쪽이 다른 쪽에 다 들면(cream · blue ⊂ cream · cobalt · blue) 같은 색을 덜 적은 것이다
            컷별 = " / ".join(c + " " + " · ".join(sorted(s)) for c, s in 컷색.items() if s)
            r.더함("그림지시문", "표", "확인", f"탈것 「{w}」의 색이 그림 지시문마다 다르다(51) — {컷별}. 같은 탈것이면 {한줄}")
        else:
            r.더함("그림지시문", "표", "주의", f"탈것 「{w}」이(가) 그림 지시문 {len(컷색)}컷({' · '.join(list(컷색)[:6])}{' …' if len(컷색) > 6 else ''})에 나오는데 소품 표에 줄이 없다 — 같은 탈것이면 {한줄}(색을 안 적은 컷은 모델이 색을 지어낸다 · 51)")
    for f in dict.fromkeys(파일.values()):
        if f in 쓴파일 or not f.exists(): continue
        if f.stem.startswith("_"): r.더함("그림지시문", f.stem, "알림", f"편 공통 지시문(컷과 견주지 않는다): {f.name}")
        else: r.더함("그림지시문", f.stem, "주의", f"컷표에 없는 컷 이름의 지시문 파일: {f.name}")
