"""감정 자리와 앵글, 렌즈, 카메라 기법을 컷표와 지시문에서 대조한다."""

import json
import re

from .prompt_words import 칸들
from .sheet import 빈칸, 한칸, 구도정리, 편날짜, 열기, _글있음, 같은판밝힘, 컷표읽기
from .visual_rules import 빛이름표경로, 팩앵글검사


# ───────── T28 감정 자리는 가깝게(33) · T29 이웃 컷의 앵글(50) ─────────
# 왜: 11-19 유호님 「너무 엥글이 와이드엥글이 대부분이고 감정표현이 (감정전달)이 너무너무 부족해 … 디테일한 감정표현을 제대로 했으면 좋겠어. 그냥 대충하지말고」.
#   사건 표의 「감정」 칸을 채워 검사는 지났는데 그 컷이 전신 · 허리 위였고, 그림 엔진은 미디엄을 주문해도 넓게 그려 얼굴 폭이 화면의 4~9%였다(공모 두 편의 굽기 전 관문).
#   이를 고치며 감정 컷을 모두 가슴 위 · 눈높이 클로즈로 바꾸자 11-20 「계속 엥글이 똑같아 … 상황에맞춰서 다양한 엥글을 써줘야해 … 개연성이랑 재미도 챙겨서
#   엥글을 맵시있게 구성해야해」. 감정 자리는 그림에서 얼굴 폭으로 재고(T28), 앵글은 크기 · 높이 · 방향 세 칸으로 적어 이웃 컷과 견준다(T29). 글 정본은 점검표 33 · 50.
# T28: 감정 자리 = 사건 표의 「감정」 컷(압축 사건은 뺌) + 컷에 「감정자리」를 적은 컷. 사람이 나오는 편에 하나도 없으면 걸림. 그 컷의 시작 그림에서 가장 큰 얼굴의 폭 ÷ 그림 폭이
#   아래선(가로 그림 25% · 세로 그림 35%)에 못 미치면 걸림(항목 「얼굴」). 아래선 숫자는 Claude가 정한 출발값이다 — 11-19 실측(YuNet 얼굴 상자 폭)에서 얼굴 클로즈로 주문한
#   가로 컷이 23~28%, 세로 컷이 33~58%로 나왔다. 11-30에 그 뒤 열두 편(감정 컷 40개)의 굽기 전 관문과 견줘 그대로 두었다 — 걸림 0, 가장 작게 지난 얼굴은 가로 25.7% · 세로 35.6%이고
#   관문은 가로 25.7% · 27.1%를 이미 얼굴 클로즈로 봤다. 관문이 「감정 자리인데 얼굴이 작다」고 한 컷은 모두 기계가 확인(얼굴 못 찾음 · 사람 둘)으로 넘겼거나 「감정부위」가 몸이었다.
#   손 · 숨으로 보이는 자리(「감정부위」)는 재지 않고, 창이 있으면 받은 뒤 검사와 같은 상자로 잘라 잰다. 얼굴을 못 찾으면 확인.
#   감정 자리의 배역과 선택한 시작 그림의 배역이 일치하는지 본다. 사람이 둘 이상인 컷은 폭을 기록하고 확인으로 보낸다.
#   그림 검사 단계에서는 다인물 컷의 감정부위가 몸이거나 시작 그림이 없어도 감정을 맡은 사람을 확인한다.
#   얼굴이 여럿 잡혔는데 아래선에 못 미치는 얼굴이 섞였으면 확인이다 — 어느 얼굴이 감정을 맡았는지 기계는 모른다(11-20 GPT 검수 GA3). 잡힌 얼굴 수가 컷표의 사람 수와 달라도 확인이다. 잰 값은 반올림하지 않고 견준다.
#   감정 자리는 토막 단위로 본다 — 「감정자리」를 적은 토막과 사건 표의 「감정」이 가리키는 토막(「A11」은 첫 토막 · 「A11#2」는 둘째 토막)의 창 · 감정부위 · 사람 수를 쓴다.
#   그림은 관문 판의 읽은 표에서 받고, 얼굴 검출 입력은 받은 뒤 검사와 같은 창으로 자른다.
# T29: 컷마다 「앵글」 세 칸과 까닭. 이웃 컷과 세 칸이 모두 같으면 걸림(이어 찍은 컷과, 바로 앞 컷과 한 판을 나눠 쓰는 컷은 뺌), 세 컷이 잇달아 같은 두 칸을 쓰면 주의.
#   사람 컷 가운데 「허리 위 · 눈높이 · 정면」이 3분의 1을 넘으면 주의(33 — 11-19 유호님 「내가 원하는 느낌은 지금 엥글이 전혀 아니야. 클로즈업을 자주 활용해서 감정을 보여줬으면 좋겠어.
#   지금은 너무 뻔해 진짜 아니야」 · 제작 규칙 「감정은 가까운 컷과 여러 장치로」 3항). 「인물 가운데」는 앵글 칸에 없어 세지 못한다. 사람 컷 셋부터, 그런 컷이 둘부터 본다(Claude가 정한 출발값).
#   이 주의는 편 날짜 2026-11-20부터만 낸다(앞선 편 · 날짜를 못 읽는 편에는 내지 않는다).
# 둘 다 편 날짜 2026-11-20부터 걸림 — 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 편의 판을 막지 않으려고). 얼굴 폭은 표만 넘기는 내기 도구의 굽기전에서는 재지 않는다.
감정앵글부터 = "20261120"
감정누구부터 = "20261201"   # 「감정자리」의 누구(인물 표의 이름 · 「부름」)를 보는 편 날짜(이 변경을 올린 다음 날) — 앞선 편은 그 컷에 없는 아는 이름만 주의
감정자리아래선 = {"가로": 25.0, "세로": 35.0}   # 얼굴 폭 ÷ 그림 폭(%) — Claude가 정한 출발값, 11-30 열두 편의 굽기 전 관문과 견줘 그대로 두었다(위 머리말)
앵글낱말 = {"크기": ("극접", "클로즈", "가슴 위", "허리 위", "무릎 위", "전신", "넓게"), "높이": ("로우", "눈높이", "하이", "위에서"),
          "방향": ("정면", "비스듬히", "옆", "뒤", "어깨 너머", "시점", "물건 너머")}
뻔한앵글 = ("허리 위", "눈높이", "정면")   # 사람 컷의 3분의 1을 넘으면 주의(33) — 크기 · 높이 · 방향 차례
감정부위낱말 = {"얼굴": ("얼굴", "눈", "입"), "몸": ("손", "숨", "몸", "어깨", "발", "등")}   # 얼굴 갈래는 얼굴 폭을 재고, 몸 갈래는 재지 않는다(관문의 눈이 본다)
# T29 렌즈(11-25 유호님 「카메라감독한테 몇미리(렌즈mm) 이것도 설정하는게 있어야 좋으려나 … 색감 정할때 몇 mm로 장면 구성해갈지도」 → 「지금 해 줘」).
#   맨 위 「렌즈」는 편의 렌즈 묶음(mm 둘~넷 — 색감과 같이 고른다), 컷마다 「앵글.렌즈」는 그 가운데 하나다. 이미지 지시문 FRAME 줄이 그 mm를 그대로 쓴다(그림지시문항목).
#   칸이 비면 편 날짜 2026-11-25부터 걸림이고, 앞선 편 · 날짜를 못 읽는 편에는 묻지 않는다. 적은 값은 날짜와 상관없이 본다(2026-11-25부터 걸림, 그 밖은 주의).
#   얼굴 가까운 사람 컷(극접 · 클로즈)이 35mm 아래면 주의 — 카메라가 얼굴에 바짝 붙어 코 · 이마가 커진다(「앵글.까닭」에 「넓은 렌즈」를 적으면 일부러로 본다).
#   한 장면에서 같은 크기(클로즈 · 가슴 위)의 사람 컷이 렌즈 둘 이상으로 갈리면 주의 — 맞받는 얼굴과 같은 사람은 렌즈를 맞춘다. 까닭과 출발 묶음은 렌즈 계획.
렌즈부터 = "20261125"
렌즈범위 = (8, 400)
렌즈계획 = "docs/마케팅/제작양식/영상양식/렌즈_계획.md"
_초점mm = re.compile(r"(?<![\d.])(\d{1,3}(?:\.\d)?)\s?mm\b(?!\s*(?:film|format|grain|stock|negative|camera|compact|rangefinder|slr|kodak|portra|fuji|cinestill|vision|superia|필름|카메라|소형))", re.I)
# T29 카메라 기법(11-25 유호님 「카메라 감독 앵글 보니까 너무 부족한데? 불릿샷이나 이런거 카메라 앵글 효과가 이것보다 훨씬 많을텐데 너무 없는데?」).
#   컷마다 「앵글.기법」에 카메라 기법 사전(영상양식/카메라기법.json)의 이름을 적는다(여럿이면 목록). 사전에 없는 이름은 편 날짜 2026-11-25부터 걸림, 앞선 편은 주의.
#   큰 움직임 기법이 이웃 컷에 잇달아 오면 주의(멀미 — 11-20 유호님). 한 컷에 카메라 경로(「길」)가 둘이면 주의(모든 도구의 안내와 시험 글이 한 판에 움직임 하나 —
#   카메라기법_조사_20261125.md). 「한번」 기법(불릿 타임 · 돌리 줌 …)을 한 편에 두 번 넘게 쓰면 주의. 「시험먼저」 기법과 컨셉의 「피함」 기법은 주의로 알린다.
#   컨셉 편(편 날짜 2026-11-25부터 · 컷 여섯부터)은 「고정」 말고 다른 기법이 그 컨셉의 「최소」보다 적으면 주의.
#   지시문 대조(기법대조): 「만드는곳」이 영상인 기법은 영상 지시문(--지시문 · 내기 도구 굽기전)에, 그림인 기법은 이미지 지시문(--그림지시문)에 사전의 「낱말」 가운데
#   하나가 있어야 한다(편 날짜 2026-11-25부터 걸림, 그 밖은 주의). 편집에서 만드는 기법은 지시문에서 보지 않는다.
기법부터 = "20261125"
기법사전경로 = 빛이름표경로.parent / "카메라기법.json"
_기법사전캐시 = None


def 감정부위(d):
    """컷의 「감정부위」 → "얼굴" | "몸" | None(정한 낱말이 아님). 비었으면 얼굴. 맨 앞 낱말이 정한 낱말과 꼭 같아야 한다 —
    「손 — 입가를 가린다」는 손이고, 「입가를 가린 손」은 정한 낱말이 아니다(글 속 낱말을 찾아 가르지 않는다 · 11-20 GPT 검수 GA5)."""
    v = d.get("감정부위")
    if v is None or v == "" or v == [] or v == {}: return "얼굴"
    if not isinstance(v, str) or not v.strip(): return None
    첫 = re.split(r"[\s·—–\-,(:]", v.strip(), maxsplit=1)[0]
    return next((갈래 for 갈래, 낱들 in 감정부위낱말.items() if 첫 in 낱들), None)


def _사람컷(seq):
    """사람이 나오는 컷 줄 — 읽은 표의 「컷」 사람(인물 ∪ 그림인물 ∪ 끝그림인물 · 깨진 칸은 사람 있음)으로 가른다"""
    k = 컷표읽기()
    return [d for d in seq.get("detail") or [] if isinstance(d, dict) and k.사람있음(d, "컷")]


def _감정가리킴(seq):
    """사건 표의 「감정」(압축 사건은 뺌) → [(사건 이름, 적은 글)]"""
    return [(한칸(ev.get("이름") or "?")[:16], ev["감정"].strip()) for ev in (seq.get("사건") if isinstance(seq.get("사건"), list) else [])
            if isinstance(ev, dict) and ev.get("압축") is not True and isinstance(ev.get("감정"), str) and ev["감정"].strip()]


def 감정자리컷(seq, 읽은=None):
    """감정 자리 → {컷 이름: 무엇}. 사건 표의 「감정」 컷(「A11#2」는 A11 · 압축 사건은 뺌)과 컷에 「감정자리」를 적은 컷."""
    out = {}; 읽은 = 읽은 or 열기(seq)
    for 이름, 글 in _감정가리킴(seq): out.setdefault(읽은.가리킨토막(글)[0], f"사건 「{이름}」의 감정 컷")
    for d in seq.get("detail") or []:
        if isinstance(d, dict) and _글있음(d.get("감정자리")): out[str(d.get("cut"))] = 한칸(d["감정자리"])[:30]
    return out


def _감정토막(seq, 읽은=None, 대체이유=None):
    """감정 자리인 토막 → {컷: [그 컷의 감정 토막 줄, …]}(컷표 순서 · 사람이 나오는 토막만). 「감정자리」를 적은 토막과 사건 표의 「감정」이 가리키는 토막이다 —
    토막 번호는 읽은 표의 가리킨토막()이 읽는다(「A11」은 첫 토막, 「A11#2」는 둘째 토막 · 없는 번호는 사건 표 검사가 건다).
    가리킨 토막이 없거나 사람이 없는 토막을 가리키면 그 컷의 사람 토막을 다 본다(조용히 빠지지 않는다)."""
    읽은 = 읽은 or 열기(seq); 자리 = 감정자리컷(seq, 읽은); 가리킴 = {}
    for _이름, 글 in _감정가리킴(seq):
        cut, _n, d, 탈 = 읽은.가리킨토막(글)
        가리킴.setdefault(cut, {})[글] = (id(d) if d is not None else None, 탈)
    out = {}
    for cut in dict.fromkeys([*읽은.컷들, *가리킴]):
        if cut not in 자리: continue
        줄들 = 읽은.토막(cut)
        참조 = 가리킴.get(cut, {})
        가리킨 = {토막 for 토막, 탈 in 참조.values()}
        고름 = [d for d in 줄들 if _글있음(d.get("감정자리")) or id(d) in 가리킨]
        사람없는 = [d for d in 고름 if not 읽은.사람있음(d, "컷")]
        if None in 가리킨 or 사람없는:
            # 사람이 없는 감정 자리나 없는 사건 토막은 다른 토막의 얼굴로 입증할 수 없다.
            직접 = {id(d) for d in 고름}
            고름 = [d for d in 줄들 if 읽은.사람있음(d, "컷")]
            if not 고름 and 참조 and 대체이유 is not None:
                근거 = ", ".join(f"「{글}」({탈 or '그 토막에 사람이 없다고 적었다'})" for 글, (_, 탈) in 참조.items())
                대체이유[cut] = (set(), f"사건 표의 감정 참조 {근거}를 컷표와 대조해 감정이 드러나는 자리를 확인한다")
            elif 고름 and 대체이유 is not None:
                원래 = [f"{읽은.몇째(d)}번째 토막" for d in 사람없는]
                if None in 가리킨: 원래.append("컷표에 없는 토막")
                대체이유[cut] = ({id(d) for d in 고름} - 직접, f"감정 자리로 지정한 {', '.join(원래)}의 얼굴을 확인할 수 없다")
        if 고름: out[cut] = 고름
    return out


def 감정자리검사(seq, 폴더=None, 읽은=None):
    """T28(표) — 사람이 나오는 편에는 감정 자리가 하나는 있어야 한다(33) → [(등급, 어디, 글)]. 그 자리의 얼굴 폭은 감정자리항목()이 그림에서 잰다."""
    사람컷 = _사람컷(seq)
    읽은 = 읽은 or 열기(seq, 폴더)
    자리 = 감정자리컷(seq, 읽은)
    날짜 = 읽은.편날짜; 등급 = "걸림" if (날짜 and 날짜 >= 감정앵글부터) else "주의"
    out = []; 본 = set()
    if 사람컷 and not any(str(d.get("cut")) in 자리 for d in 사람컷):
        out.append((등급, "표", "사람이 나오는 편인데 감정 자리가 하나도 없다 — 감정이 보여야 하는 컷에 「감정자리」(누가 — 무엇을 느끼나)를 적거나 사건 표의 「감정」 칸에 그 컷을 적는다. "
                 "그 컷의 시작 그림은 얼굴이 가깝게 잡혀야 한다(얼굴 폭이 가로 그림 25% · 세로 그림 35%부터 — 손 · 숨으로 보이는 자리는 「감정부위」)(33)"))
    for d in seq.get("detail") or []:   # 글이 아닌 「감정자리」(배열 · 객체 · 수 · true)는 다른 감정 자리가 있어도 건다 — false는 「감정 자리가 아니다」로 읽는다
        if 사람컷 and isinstance(d, dict) and d.get("감정자리") is not None and d.get("감정자리") is not False and not isinstance(d["감정자리"], str):
            out.append((등급, str(d.get("cut")), "「감정자리」는 글로 적는다(누가 — 무엇을 느끼나) — 배열 · 객체 · 수 · 참거짓은 칸을 채운 것이 아니다(33)"))
    for cut, d in ((cut, d) for cut, 줄들 in _감정토막(seq, 읽은).items() for d in 줄들):   # 감정 토막마다 본다(둘째 토막도)
        if 감정부위(d) is None and (cut, 한칸(d.get("감정부위"))) not in 본:
            본.add((cut, 한칸(d.get("감정부위"))))
            out.append((등급, cut, f"「감정부위」의 「{한칸(d.get('감정부위'))[:20]}」은 정한 낱말이 아니다 — {' · '.join(감정부위낱말['얼굴'])}(얼굴 폭을 잰다) / {' · '.join(감정부위낱말['몸'])}(재지 않는다) "
                        f"가운데 하나로 시작한다. 풀이는 낱말 뒤에 붙인다(「손 — 입가를 가린다」)(33)"))
    # 「감정자리」의 누구(줄표 앞 이름 — 인물 표의 배역 이름이나 그 배역 줄 「부름」)가 그 줄의 사람(인물 ∪ 그림인물 ∪ 끝그림인물)에 없으면 감정을 맡은 얼굴이 판에 없다.
    # 아는 이름이 그 컷에 없으면 새 편은 걸림 · 앞선 편은 주의. 모르는 이름은 새 편만 걸림(「부름」을 적게 한다). 못 읽은 글(누구 None)은 보지 않는다(설계 검토 11-30 지침 8)
    k = 컷표읽기(); 새누구 = bool(날짜 and 날짜 >= 감정누구부터); 누구등급 = "걸림" if 새누구 else "주의"
    인물들 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}
    for d in seq.get("detail") or []:
        if not (isinstance(d, dict) and _글있음(d.get("감정자리"))): continue
        누구, 사람 = k.감정누구(d["감정자리"]), k.사람(d, "컷")
        if not 누구 or not isinstance(사람, list): continue
        모름 = [n for n in 누구 if not k.아는이름(n, 인물들)]
        밖 = k.없는누구([n for n in 누구 if n not in 모름], 사람, 인물들)
        # 사람 없는 편의 사물 이름은 허용한다. 인물 표에 등록한 담당자를 적었으면 아래에서 확인한다.
        if 모름 and 새누구 and 사람컷:
            out.append(("걸림", str(d.get("cut")), f"「감정자리」의 {' · '.join(f'「{n}」' for n in 모름)}은(는) 인물 표의 이름도 「부름」도 아니다 — 그 배역 줄에 "
                        f"\"부름\": [\"{모름[0]}\"]를 적거나 「감정자리」를 인물 표의 이름으로 시작한다(33)"))
        if 밖:
            out.append((누구등급, str(d.get("cut")), f"「감정자리」가 적은 사람({' · '.join(밖)})이 이 컷의 사람(「인물」 {' · '.join(사람) or '없음'})에 없다 — 감정을 맡은 사람을 「인물」에 적거나 "
                        "「감정자리」를 그 컷에 나오는 사람의 이름으로 시작한다(인물 표의 이름이나 그 배역 줄 「부름」 · 33)"))
    return out


def _앵글값(d):
    """컷의 「앵글」 → (값: (크기, 높이, 방향) 낱말 | None, 빠진 칸 목록, 낱말 밖 [(칸, 적은 글)]). 낱말 뒤의 풀이(「시점 — 아이의 눈」)는 떼고 견준다."""
    a = d.get("앵글") if isinstance(d.get("앵글"), dict) else {}
    값, 빠짐, 밖 = [], [], []
    for k in ("크기", "높이", "방향"):
        if 빈칸(a.get(k)): 빠짐.append(k); continue
        v = 구도정리(a[k]); 낱 = next((w for w in sorted(앵글낱말[k], key=len, reverse=True) if v.startswith(구도정리(w))), None)
        if 낱 is None: 밖.append((k, 한칸(a[k])[:14]))
        else: 값.append(낱)
    return (tuple(값) if len(값) == 3 else None), 빠짐, 밖


def 앵글검사(seq, 폴더=None, 그림폴더=None, 읽은=None):
    """T29 — 컷마다 「앵글」(크기 · 높이 · 방향 · 까닭)을 적고, 이웃 컷과 세 칸이 모두 같으면 걸림(50) → [(등급, 어디, 글)]. 까닭과 낱말은 위 머리말.
    한 판은 읽은 표에서 본다(판이 같거나 콘티 그림이 같다 — 파일 지문). 틀검사가 편 폴더 · 그림 폴더로 연 표를 넘긴다(관문 판 도구가 여는 그림과 같은 그림)."""
    det = [d for d in seq.get("detail") or [] if isinstance(d, dict)]
    if not det: return []
    읽은 = 읽은 or 열기(seq, 폴더, 그림폴더)
    날짜 = 읽은.편날짜; 센 = "걸림" if (날짜 and 날짜 >= 감정앵글부터) else "주의"
    낱말글 = " / ".join(f"{k}: {' · '.join(v)}" for k, v in 앵글낱말.items())
    읽음 = [_앵글값(d) for d in det]; out = []
    없는 = [d.get("cut", "?") for d, (값, 빠짐, 밖) in zip(det, 읽음) if 빠짐]
    if 없는:
        out.append((센, "표", f"컷 {len(없는)}개({' · '.join(map(str, 없는[:6]))}{' …' if len(없는) > 6 else ''})에 「앵글」의 크기 · 높이 · 방향 칸이 없다 — 컷마다 세 칸과 「까닭」을 적는다"
                    f"({낱말글}). 이웃 컷과 세 칸이 모두 같으면 같은 앵글이 이어진다(50)"))
    for d, (값, 빠짐, 밖) in zip(det, 읽음):
        cut = d.get("cut", "?")
        for k, 글 in 밖: out.append((센, cut, f"「앵글.{k}」의 「{글}」은 정한 낱말이 아니다 — {' · '.join(앵글낱말[k])} 가운데 하나로 시작한다(뒤에 풀이를 붙여도 된다)(50)"))
        if 값 is not None and not _글있음((d.get("앵글") or {}).get("까닭")):
            out.append((센, cut, "「앵글.까닭」 칸이 비었다 — 왜 이 크기 · 높이 · 방향인지 한 줄로 적는다(누구의 눈으로 보나 · 앞뒤 컷과 무엇을 잇나 · 그 순간 무엇을 크게 보이나)(50)"))
    판 = 읽은.판
    def 한판(a, b):
        if 판(a) == 판(b): return True
        if not (isinstance(a.get("cut"), str) and isinstance(b.get("cut"), str)): return False
        ka, kb = 읽은.토막열쇠(a), 읽은.토막열쇠(b)   # 경계의 두 토막이 쓰는 판의 그림(한 컷이 판을 둘 쓰면 판마다 — GB5)
        return ka is not None and ka == kb   # 폴더를 모르는 실행은 글 열쇠로 견준다 — 같은 그림이어도 다르게 보면 걸림 쪽이다
    # 이어 찍은 컷이거나, 「같은판」을 밝힌 컷이 바로 앞 컷과 한 판(같은 판 · 같은 콘티 그림 — 관문 판 도구가 여는 그림)을 나눠 쓸 때만 뺀다 — 떨어진 컷과 판을 나누는 것은 이웃 비교를 건너뛸 까닭이 아니다(GA2)
    이어 = lambda 앞, d: d.get("이어찍기") is True or (같은판밝힘(d) and 한판(앞, d))
    # 같은 컷의 이은 토막은 한 컷이다 — 컷 덩이(첫 줄 · 끝 줄 · 첫 값 · 끝 값)로 이웃을 견주고 비율을 센다(11-20 GPT 검수 다시2 GA1 · 타당성 다시1 GA8)
    덩이 = []
    for d, 값 in zip(det, (x[0] for x in 읽음)):
        if 덩이 and 덩이[-1]["컷"] == d.get("cut"): 덩이[-1].update(끝줄=d, 끝값=값 if 값 is not None else 덩이[-1]["끝값"]); 덩이[-1]["값들"].append(값)
        else: 덩이.append({"컷": d.get("cut"), "첫줄": d, "끝줄": d, "첫값": 값, "끝값": 값, "값들": [값]})
    for x in 덩이:
        if x["첫값"] is None: x["첫값"] = next((v for v in x["값들"] if v is not None), None)
    둘같음 = []
    for i in range(1, len(덩이)):
        앞, 뒤 = 덩이[i - 1], 덩이[i]; a, b = 앞["끝값"], 뒤["첫값"]
        if a is None or b is None or 이어(앞["끝줄"], 뒤["첫줄"]): continue
        if a == b:
            out.append((센, 뒤["컷"] or "?", f"앵글이 앞 컷 {앞['컷']}과 크기 · 높이 · 방향 모두 같다({' · '.join(b)}) — 셋 가운데 적어도 하나를 그 순간에 맞게 바꾼다"
                        f"(맞받는 두 사람은 로우 · 하이로, 보는 것과 보는 얼굴은 물건 너머로, 힘을 쓰는 순간은 아래에서). 이어 찍은 컷이면 이어찍기: true(50)"))
        elif i >= 2 and 덩이[i - 2]["끝값"] is not None and 앞["첫값"] is not None and not 이어(덩이[i - 2]["끝줄"], 앞["첫줄"]):
            c, a0 = 덩이[i - 2]["끝값"], 앞["첫값"]
            같은칸 = [k for n, k in enumerate(("크기", "높이", "방향")) if c[n] == a0[n] and a[n] == b[n] and a0[n] == a[n]]
            if len(같은칸) == 2: 둘같음.append((덩이[i - 2]["컷"], 뒤["컷"], 같은칸))
    if 둘같음:
        x = 둘같음[0]
        out.append(("주의", "표", f"세 컷이 잇달아 같은 두 칸을 쓴다 — {x[0]}~{x[1]}({' · '.join(x[2])}){f' 외 {len(둘같음) - 1}곳' if len(둘같음) > 1 else ''}. 한 칸만 바꾼 앵글이 이어지면 같은 그림으로 읽힌다(50)"))
    if 날짜 and 날짜 >= 감정앵글부터:   # 뻔한 구도 비율(33) — 주의만. 까닭과 출발값은 위 머리말. 컷마다 한 번 센다(토막이 여럿이어도)
        사람id = {id(d) for d in _사람컷(seq)}; 컷값 = {}
        for d, (값, _빠짐, _밖) in zip(det, 읽음):
            if id(d) in 사람id and 값 is not None: 컷값.setdefault(d.get("cut", "?"), []).append(값)
        사람 = [(c, 뻔한앵글 if 뻔한앵글 in 값들 else 값들[0]) for c, 값들 in 컷값.items()]
        뻔 = [c for c, 값 in 사람 if 값 == 뻔한앵글]
        if len(사람) >= 3 and len(뻔) >= 2 and len(뻔) * 3 > len(사람):
            out.append(("주의", "표", f"사람 컷 {len(사람)}개 가운데 {len(뻔)}개({' · '.join(map(str, 뻔[:6]))}{' …' if len(뻔) > 6 else ''})가 허리 위 · 눈높이 · 정면이다 — 3분의 1을 넘는다. "
                        "감정이 움직이는 컷은 그 부위가 화면을 채우게 가까이 잡고, 올려다봄 · 내려다봄 · 옆얼굴 · 어깨 너머 · 물건 너머를 섞는다(33 · 제작 규칙 「감정은 가까운 컷과 여러 장치로」)"))
    out += 팩앵글검사(seq, [값 for 값, _빠짐, _밖 in 읽음])
    out += 렌즈검사(seq, 폴더, det, 읽음)
    out += 기법검사(seq, 폴더, det)
    return out


def _렌즈값(v):
    """「렌즈」 값 → mm(수) | None. 수 칸이라 컷표읽기가 숫자 글을 수로 바꿔 넘긴다 — 참거짓 · 글 · 목록은 값이 아니다."""
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf") else None


def _mm(x):
    return f"{x:g}mm"


def 렌즈검사(seq, 폴더, det, 읽음):
    """T29 렌즈 → [(등급, 어디, 글)]. det · 읽음은 앵글검사의 컷 줄과 _앵글값(). 까닭은 렌즈부터 위 머리말."""
    날짜 = 편날짜(seq, 폴더); 센 = "걸림" if (날짜 and 날짜 >= 렌즈부터) else "주의"
    묶음 = [x for x in map(_렌즈값, seq["렌즈"]) if x is not None] if isinstance(seq.get("렌즈"), list) else []
    컷렌즈 = {id(d): _렌즈값((d.get("앵글") if isinstance(d.get("앵글"), dict) else {}).get("렌즈")) for d in det}
    out = []
    if 날짜 and 날짜 >= 렌즈부터:
        if not 묶음:
            out.append(("걸림", "표", f"맨 위 「렌즈」(편의 렌즈 묶음)가 없다 — 색감과 같이 mm 둘~넷을 고른다(예: [35, 50, 85]). 컷마다 「앵글.렌즈」는 이 가운데 하나다({렌즈계획})"))
        없는 = [d.get("cut", "?") for d in det if 컷렌즈[id(d)] is None]
        if 없는:
            out.append(("걸림", "표", f"컷 {len(없는)}개({' · '.join(map(str, 없는[:6]))}{' …' if len(없는) > 6 else ''})에 「앵글.렌즈」(mm 숫자)가 없다 — 컷마다 편의 렌즈 묶음 가운데 하나를 적는다. "
                        f"이미지 지시문 FRAME 줄이 그 mm를 그대로 쓴다({렌즈계획})"))
    밖 = [x for x in 묶음 if not 렌즈범위[0] <= x <= 렌즈범위[1]]
    if 밖: out.append((센, "표", f"맨 위 「렌즈」의 {' · '.join(map(_mm, 밖))}는 렌즈 값으로 읽히지 않는다 — {렌즈범위[0]}~{렌즈범위[1]} 사이 mm 숫자로 적는다"))
    if len(set(묶음)) > 4:
        out.append(("주의", "표", f"렌즈 묶음이 {len(set(묶음))}개다({' · '.join(map(_mm, sorted(set(묶음))))}) — 한 편은 둘~넷으로 찍는다. 렌즈가 많으면 컷마다 다른 세계로 보인다({렌즈계획})"))
    사람id = {id(d) for d in _사람컷(seq)}; 무리 = {}
    for d, (값, _빠짐, _밖) in zip(det, 읽음):
        mm = 컷렌즈[id(d)]; cut = d.get("cut", "?")
        if mm is None: continue
        if not 렌즈범위[0] <= mm <= 렌즈범위[1]:
            out.append((센, cut, f"「앵글.렌즈」 {_mm(mm)}는 렌즈 값으로 읽히지 않는다 — {렌즈범위[0]}~{렌즈범위[1]} 사이 mm 숫자로 적는다")); continue
        if 묶음 and mm not in 묶음:
            out.append((센, cut, f"「앵글.렌즈」 {_mm(mm)}가 편의 렌즈 묶음({' · '.join(map(_mm, 묶음))})에 없다 — 묶음 가운데 하나를 쓰거나, 꼭 필요한 렌즈면 묶음에 더한다({렌즈계획})"))
        if 값 is None or id(d) not in 사람id: continue
        까닭 = (d.get("앵글") or {}).get("까닭")
        if 값[0] in ("극접", "클로즈") and mm < 35 and not re.search(r"넓은 렌즈|광각", 까닭 if isinstance(까닭, str) else ""):
            out.append(("주의", cut, f"얼굴 가까운 컷({값[0]})을 {_mm(mm)}로 잡았다 — 35mm 아래로 얼굴에 다가가면 코 · 이마가 커지고 얼굴이 길어져 다른 사람처럼 보인다. "
                        f"일부러면(코믹 · B급의 넓은 렌즈 얼굴) 「앵글.까닭」에 「넓은 렌즈」를 적는다({렌즈계획})"))
        if 값[0] in ("클로즈", "가슴 위") and isinstance(d.get("장면"), str) and d["장면"].strip():
            무리.setdefault((d["장면"].strip(), 값[0]), {}).setdefault(mm, []).append(str(cut))
    for (장면, 크기), 갈래 in 무리.items():
        if len(갈래) > 1:
            out.append(("주의", "표", f"장면 「{장면}」의 {크기} 사람 컷이 렌즈 {len(갈래)}개로 갈린다({' / '.join(_mm(mm) + ' ' + ' · '.join(cs[:4]) for mm, cs in 갈래.items())}) — "
                        f"맞받는 얼굴과 같은 사람의 같은 크기는 렌즈를 맞춘다. 렌즈가 다르면 얼굴 비율이 달라져 다른 사람처럼 보인다({렌즈계획})"))
    return out


def 기법사전():
    """카메라 기법 사전 → ({이름: 줄}, {컨셉: 줄}, None). 못 읽으면 (None, None, 까닭)."""
    global _기법사전캐시
    if _기법사전캐시 is None:
        try:
            raw = json.loads(기법사전경로.read_text(encoding="utf-8"))
            표 = {x["이름"]: x for x in raw.get("기법", []) if isinstance(x, dict) and isinstance(x.get("이름"), str)}
            _기법사전캐시 = (표, raw.get("컨셉") if isinstance(raw.get("컨셉"), dict) else {}, None)
        except (OSError, ValueError, TypeError, AttributeError) as e:
            _기법사전캐시 = (None, None, f"{기법사전경로.name}: {e}")
    return _기법사전캐시


def _기법들(d):
    """컷의 「앵글.기법」 → 이름 목록(글 하나 · 글 목록). 다른 꼴은 빈 목록이다(꼴 관문이 걸림으로 낸다)."""
    a = d.get("앵글") if isinstance(d.get("앵글"), dict) else {}
    v = a.get("기법")
    if isinstance(v, str): v = [v]
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def _가까운기법(n, 표):
    import difflib
    비슷 = difflib.get_close_matches(n, list(표), n=2, cutoff=0.5)
    return f"(「{'」 · 「'.join(비슷)}」?)" if 비슷 else ""


def 기법검사(seq, 폴더, det):
    """T29 카메라 기법 → [(등급, 어디, 글)]. det는 앵글검사의 컷 줄. 까닭은 기법부터 위 머리말."""
    표, 컨셉표, 탈 = 기법사전()
    날짜 = 편날짜(seq, 폴더); 새편 = bool(날짜 and 날짜 >= 기법부터); 센 = "걸림" if 새편 else "주의"
    if 표 is None:   # 사전을 못 읽으면 새 편은 막는다 — 이름도 낱말도 대조하지 못한 채 지나가지 않게(GA2)
        return [(센, "표", f"카메라 기법 사전을 못 읽어 「앵글.기법」을 보지 못했다 — {탈}")] if any(_기법들(d) for d in det) else []
    컨셉 = seq["컨셉"].strip() if isinstance(seq.get("컨셉"), str) else ""
    줄 = 컨셉표.get(컨셉) if isinstance(컨셉표.get(컨셉), dict) else {}
    피함 = set(줄.get("피함") or [])
    out = []; 큰 = []; 쓴 = []
    for d in det:
        cut = d.get("cut", "?"); 이름들 = _기법들(d)
        없음 = [n for n in 이름들 if n not in 표]
        if 없음:
            out.append((센, cut, f"「앵글.기법」의 {' · '.join('「' + n + '」' for n in 없음)}은 카메라 기법 사전에 없다 — 사전의 이름으로 적는다{_가까운기법(없음[0], 표)}(영상양식/카메라기법.json)"))
        아는 = [표[n] for n in dict.fromkeys(이름들) if n in 표]
        쓴 += [x["이름"] for x in 아는]
        큰.append([x["이름"] for x in 아는 if x.get("큰움직임")])
        for x in 아는:
            if x.get("시험먼저"):
                out.append(("주의", cut, f"「{x['이름']}」은 시험부터 — 그 판을 480p로 먼저 굽고 얼굴 · 몸 · 배경이 무너지지 않는지 본 뒤 키운다"
                            + (f". {x['조심']}" if isinstance(x.get("조심"), str) and x["조심"].strip() else "")))
            if x["이름"] in 피함:
                out.append(("주의", cut, f"「{x['이름']}」은 {컨셉} 컨셉이 피하는 기법이다 — {줄.get('피함까닭') or '영상양식/카메라기법.json의 컨셉 줄'}"))
        길 = [x["이름"] for x in 아는 if x.get("길")]
        if len(길) > 1:
            out.append(("주의", cut, f"한 컷에 카메라 경로가 둘이다({' · '.join(길)}) — 한 판에는 움직임을 하나만 쓴다(둘을 함께 걸면 모델이 하나를 버리거나 경로를 벗어난다). "
                        "둘 다 필요하면 컷을 나누거나 시간 구간(0–3s · 3–5s)으로 차례를 준다"))
    여러번 = [n for n in dict.fromkeys(쓴) if 표[n].get("한번") and 쓴.count(n) > 1]
    if 여러번:
        out.append(("주의", "표", f"{' · '.join('「' + n + '」 ' + str(쓴.count(n)) + '번' for n in 여러번)} — 한 편에 한 번만 쓰는 기법이다. 볼거리가 정점에 이르는 한 박에 남기고 나머지는 바꾼다"))
    for i in range(1, len(det)):
        if 큰[i] and 큰[i - 1] and det[i].get("이어찍기") is not True:
            out.append(("주의", det[i].get("cut", "?"), f"큰 움직임이 앞 컷 {det[i - 1].get('cut')}에 이어 또 온다({' · '.join(큰[i - 1])} → {' · '.join(큰[i])}) — "
                        "사이에 고정이나 느린 컷을 끼운다(멀미 — 11-20 유호님)"))
    if 새편 and 줄 and len(det) >= 6:
        다른 = sorted({n for n in 쓴 if n != "고정"})
        최소 = 줄["최소"] if isinstance(줄.get("최소"), int) and not isinstance(줄.get("최소"), bool) else 2
        if len(다른) < 최소:
            out.append(("주의", "표", f"카메라 기법이 {len(다른)}가지뿐이다({' · '.join(다른) or '없음'}) — {컨셉} 컨셉은 컷 {len(det)}개에 고정 말고 {최소}가지부터 쓴다. "
                        f"자주 쓰는 것: {' · '.join(줄.get('자주') or [])}(영상양식/카메라기법.json)"))
    return out


def _기법글(s):
    """낱말 대조용 — 소문자로 바꾸고 글자 · 숫자가 아닌 것은 띄어 쓴 한 칸으로(「whip-pan」 = 「whip pan」).
    문장 끝(. ; ! ? 줄바꿈 · 칸 경계 「|」)은 「||」, 쉼표 · 쌍점 · 줄표는 「|」로 남긴다. 둘 다 낱말이 건너 붙지 않게 막고(「… a time. Stops …」 → time stops · r2 GA3),
    부정은 「||」 사이 한 문장에서 본다(_낱말있음). 숫자 사이의 점(1.5 s)은 문장 끝이 아니다(Fable 설계 검토 11-25).
    줄임 부정(don't · can't)과 cannot은 「not」으로 푼다 — 낱자 t를 부정어로 두면 「t=1.5 s」의 t까지 부정으로 읽었다(r4 GA1)."""
    t = re.sub(r"(?<=\d)\.(?=\d)", " ", str(s).lower()).replace("|", "\n")
    t = re.sub(r"\bcannot\b", "can not", re.sub(r"n['’]t\b", " not", t))
    t = re.sub(r"[,:—–]+", " | ", re.sub(r"[.;!?\n]+", " || ", t))
    return " " + re.sub(r"[^0-9a-z가-힣|]+", " ", t).strip() + " "


_기법부정 = {"no", "not", "never", "without", "avoid", "avoids", "avoiding", "nor", "instead", "rather"}
_찾는칸 = {"카메라": ("CAMERA",), "그림": ("FRAME", ""), "연기": ("ACTION",), "머리": ("",), "샷": ("", "CAMERA")}   # 「전체」는 모든 칸 · ""는 첫 라벨 앞의 머리 글(샷 머리 · 매체 첫 문장)
_찾는자리말 = {"카메라": "CAMERA 줄", "그림": "FRAME 줄(이나 첫 문장)", "연기": "ACTION 줄", "머리": "샷 머리(첫 라벨 앞)", "샷": "샷 머리나 CAMERA 줄", "전체": "지시문"}


def _낱말있음(본글, w):
    """정리한 글(_기법글)에 낱말 w가 부정어 없는 문장에 나오나 — 낱말이 든 문장(「||」 사이)에 no · not · never · without · instead …가 하나라도 있으면
    낱말 앞이든 뒤든 그 자리는 세지 않는다(「No whip pan」 · 「No pans, including whip pans」 · 「Do not zoom but use a whip pan」 — GA5 · r3 · Fable 설계 검토 11-25).
    「No zoom. Whip pan right.」의 휩 팬은 센다(r2 GA2). 부정어 없이 금하는 문장(「Whip pans are forbidden」)은 보지 않는다 — 검수자 몫(지시문 흠 표 지17)."""
    키 = _기법글(w); i = 본글.find(키)
    while i != -1:
        앞, 뒤 = 본글[:i].split(), 본글[i + len(키):].split()
        a = max((j for j, x in enumerate(앞) if x == "||"), default=-1)
        b = next((j for j, x in enumerate(뒤) if x == "||"), len(뒤))
        if not set(앞[a + 1:] + 뒤[:b]) & _기법부정: return True
        i = 본글.find(키, i + 1)
    return False


def _기법샷들(글):
    """지시문 → (머리 칸들, [샷마다의 칸들]). 「SHOT n」 라벨이 없으면 샷 하나(빈 목록)다."""
    머리, 샷 = [], []
    for l, t in 칸들(글):
        if l.startswith("SHOT "): 샷.append([(l, t)])
        elif 샷: 샷[-1].append((l, t))
        else: 머리.append((l, t))
    return 머리, (샷 or [[]])


def 기법대조(seq, 컷들, 글, 폴더=None, 곳="영상"):
    """지시문에 컷표 「앵글.기법」의 낱말이 들었나(11-25 · 기법부터 위 머리말) → [(등급, 글)].
    곳: 「영상」이면 영상 지시문(만드는곳이 영상인 기법), 「그림」이면 이미지 지시문(만드는곳이 그림인 기법). 사전의 낱말 가운데 하나만 있으면 된다.
    찾는 자리는 기법의 「찾는곳」(없으면 영상은 CAMERA 칸, 그림은 FRAME 칸과 첫 문장)이다 — 지시문 어디든 보면 사람 동작(moves closer)이 카메라 기법으로 읽힌다(GA3).
    낱말은 부정어 없는 문장에 있어야 센다(_낱말있음). 사전을 못 읽으면 새 편은 걸림(GA2).
    컷이 여럿인 판은 SHOT 1 · SHOT 2로 나눠 컷마다 제 SHOT만 본다(SHOT 1 = 첫 컷 · GA4). SHOT을 썼으면 컷 수만큼 1부터 차례여야 하고(r4 GA2),
    컷마다 영상 기법이 다른데 나누지 않았으면 새 편은 걸림이다(r3 GA5) — 한 번에 이어 찍는 판(컷표 뒤 컷이 모두 이어찍기: true)만 나눌 수 없어 주의다.
    지시문 글의 continuous는 이어 찍는 표시로 믿지 않는다(「continuous room tone」 · r4 GA6).
    이 대조는 낱말의 꼴과 자리만 보는 형식 관문이다 — 부정어 없이 금하는 문장, 이어 찍는 판 안의 기법 차례, 낱말은 맞지만 다른 움직임을 그린 문장,
    약어의 점(e.g. · incl.)에서 끊긴 부정과 따옴표 없는 줄임(Dont)은 지시문 검수자가 흠 표 지17로 본다(GPT 검수 세 회차 뒤 Fable 설계 검토 11-25 · r4 덧붙임).
    약어 목록이나 부정어 목록을 늘려 닫지 않는다 — 늘릴 때마다 반대쪽이 샜다."""
    표, _컨셉표, 탈 = 기법사전()
    날짜 = 편날짜(seq, 폴더); 센 = "걸림" if (날짜 and 날짜 >= 기법부터) else "주의"
    줄들 = {d.get("cut"): d for d in (seq.get("detail") or []) if isinstance(d, dict)}
    if not any(_기법들(줄들[c]) for c in 컷들 if c in 줄들): return []
    if 표 is None: return [(센, f"카메라 기법 사전을 못 읽어 컷표 「앵글.기법」을 지시문과 대조하지 못했다 — {탈}")]
    머리, 샷 = _기법샷들(글)
    샷수 = sum(1 for s in 샷 if s)
    이름 = " · ".join(map(str, 컷들))
    이어 = len(컷들) > 1 and all((줄들.get(c) or {}).get("이어찍기") is True for c in 컷들[1:])   # 한 번에 이어 찍는 판 — 컷표 칸만 믿는다(r4 GA6)
    if len(컷들) > 1 and 샷수 and not (이어 and 샷수 == 1):   # SHOT을 썼으면 컷 수만큼 1부터 차례로 — 빠지거나 뒤집히면 나온 차례로 잘못 짝짓는다(Fable 설계 검토 · r4 GA2). 이어 찍는 판의 SHOT 하나는 나누지 않은 판이다(r5 GA1)
        번호 = [int(m.group(1)) for s in 샷 for m in [re.match(r"SHOT (\d+)", s[0][0])] if m]
        if 번호 != list(range(1, len(컷들) + 1)):
            return [(센, f"컷 {이름}의 판에서 SHOT 번호가 1부터 차례가 아니다({' · '.join(f'SHOT {k}' for k in 번호)}) — 컷 차례대로 SHOT 1부터 컷 수만큼 쓴다")]
    나눔 = len(컷들) > 1 and 샷수 == len(컷들)
    out = []
    if len(컷들) > 1 and not 나눔:   # SHOT 없이 컷 둘 이상을 한 판에 — 컷마다 영상 기법이 다르면 어느 샷의 것인지 가를 수 없다(r2 GA6 · r3 GA5)
        갈래 = {tuple(sorted(n for n in _기법들(줄들[c]) if (표.get(n) or {}).get("만드는곳") == 곳)) for c in 컷들 if c in 줄들}
        if len(갈래) > 1:
            if 이어:
                out.append(("주의", f"컷 {이름}의 판은 한 번에 이어 찍는 샷이라 컷마다 기법을 가를 수 없다 — 기법 차례는 지시문 검수자가 본다(지시문 흠 표 지17)"))
            else:
                return [(센, f"컷 {이름}의 판이 SHOT으로 나뉘지 않아 컷마다 기법을 가를 수 없다 — 샷 머리 아래를 SHOT 1 (0–2 s) · SHOT 2 (2–4 s)로 나눠 SHOT마다 ACTION · CAMERA를 쓴다. "
                            "한 번에 이어 찍어 컷 둘로 쓰는 판이면 컷표 뒤 컷에 이어찍기: true를 적는다")]
    for i, c in enumerate(컷들):
        d = 줄들.get(c)
        if d is None: continue
        칸목록 = 머리 + (샷[i] if 나눔 else [x for s in 샷 for x in s])
        for n in _기법들(d):
            x = 표.get(n)
            if not x or x.get("만드는곳") != 곳: continue
            낱말 = [w for w in x.get("낱말") or [] if isinstance(w, str) and w.strip()]
            찾는곳 = x.get("찾는곳") if x.get("찾는곳") in _찾는자리말 else ("카메라" if 곳 == "영상" else "그림")
            본글 = _기법글("\n".join(t for l, t in 칸목록 if 찾는곳 == "전체" or l in _찾는칸[찾는곳]))   # 칸 사이는 문장 끝이다(r2 GA3)
            if not 낱말 or any(_낱말있음(본글, w) for w in 낱말):
                continue
            자리 = _찾는자리말[찾는곳] + (f"(SHOT {i + 1})" if 나눔 else "")
            if any(_기법글(w) in 본글 for w in 낱말):
                out.append((센, f"컷 {c}의 기법 「{n}」 낱말이 {자리}에서 부정어(no · not · never · without · instead)가 든 문장에만 있다 — "
                            "기법은 부정어 없는 한 문장으로 쓰고 금지는 다른 문장으로 뗀다(「Locked-off. No zoom.」 · 지시문 흠 표 지17)"))
            else:
                out.append((센, f"컷 {c}의 기법 「{n}」이 {자리}에 없다 — 「{낱말[0]}」{('(또는 ' + ' · '.join(낱말[1:3]) + ')') if len(낱말) > 1 else ''}를 쓴다(영상양식/카메라기법.json)"))
    return out


def 렌즈지시문검사(seq, d, cut, 원문, 폴더=None):
    """이미지 지시문의 렌즈 mm가 컷표 「앵글.렌즈」와 같은가(11-25 · 렌즈부터 위 머리말) → [(등급, 글)].
    FRAME 줄에 그 mm가 있어야 하고 지시문 어디에도 다른 mm가 없어야 한다 — 첫 문장의 카메라 줄에 렌즈를 박으면 컷마다 다른 FRAME과 부딪친다(지시문 흠 표 지16).
    필름 · 카메라 판형을 뜻하는 mm(「35mm film」 · 「35mm compact camera」)는 렌즈로 세지 않는다. 끝 · 가운데 그림은 줌으로 렌즈가 바뀌는 컷이 있어 주의로 낮춘다."""
    mm = _렌즈값((d.get("앵글") if isinstance(d.get("앵글"), dict) else {}).get("렌즈"))
    if mm is None: return []   # 칸이 빈 것은 T29가 묻는다
    날짜 = 편날짜(seq, 폴더); 센 = "걸림" if (날짜 and 날짜 >= 렌즈부터 and not cut.endswith(("_끝", "_가운데"))) else "주의"
    틀에 = {float(x) for l, t in 칸들(원문) if l == "FRAME" for x in _초점mm.findall(t)}
    다른 = sorted({float(x) for x in _초점mm.findall(원문)} - {mm})
    if mm not in 틀에 and 다른:
        return [(센, f"지시문의 렌즈 {' · '.join(map(_mm, 다른))}가 컷표 렌즈 {_mm(mm)}와 다르다 — FRAME 줄에 「{_mm(mm)} lens」 하나만 쓰고 다른 mm는 지운다(지시문 흠 표 지16)")]
    if mm not in 틀에: return [(센, f"FRAME 줄에 컷표 렌즈 {_mm(mm)}가 없다 — FRAME 줄에 「{_mm(mm)} lens」와 거리 · 화면 안 자리를 숫자로 적는다({렌즈계획})")]
    if 다른: return [(센, f"지시문에 컷표 렌즈 {_mm(mm)} 말고 {' · '.join(map(_mm, 다른))}가 있다 — 렌즈 숫자는 FRAME 줄에 하나만 쓴다. 둘이면 모델이 하나를 고른다(지시문 흠 표 지16)")]
    return []


def 감정자리판정(잰, 세로, 새편, 사람수=None, 막음=(), 걸림없음=False):
    """T28(그림) — 감정 자리 시작 그림에서 잡힌 얼굴 폭들(% — 수 하나 · 목록, 못 찾았으면 None · 빈 목록) → (등급, 글).
    새편: 편 날짜가 감정앵글부터 이후인가(앞선 편은 걸림 → 주의, 확인 → 알림). 사람수: 그 토막의 사람 수(읽은 표의 「컷」 사람 — 모르면 None).
    막음: 통과로 두지 못하는 까닭들(감정자리항목()이 정한다 — 판을 나눠 쓰는 컷 · 옮기는 창 · 못 읽은 창 · 시작 그림의 사람이 다름 …).
    걸림없음: 잘라 쓰는 창을 그림 전체로 잰 토막 — 아래선에 못 미쳐도 실제 화면에서는 클 수 있어 걸림 대신 확인이다(11-29 GPT 검수 GB2).
    잰 값 그대로 아래선과 견준다 — 반올림해 넘기지 않는다(34.954%는 35%에 못 미친다). 적을 때는 소수 한 자리, 그 자리에서 판정과 어긋나 보이면 자릿수를 늘린다.
    다인물 컷이나 검출된 얼굴이 여럿인 그림은 폭과 관계없이 확인한다. 한 사람의 얼굴로 판정할 수 있을 때 아래선을 적용한다."""
    쪽 = "세로" if 세로 else "가로"; 선 = 감정자리아래선[쪽]; 무름 = "확인" if 새편 else "알림"
    폭들 = sorted((float(x) for x in (잰 if isinstance(잰, (list, tuple)) else [] if 잰 is None else [잰])), reverse=True)
    막음 = list(막음)
    다인물 = (isinstance(사람수, int) and 사람수 >= 2) or len(폭들) >= 2
    if 다인물: 무름 = "확인"
    if not isinstance(사람수, int) or isinstance(사람수, bool): 막음.insert(0, "컷표에서 이 컷의 사람 수를 못 읽었다")
    elif 사람수 != 1: 막음.insert(0, f"이 컷의 사람은 {사람수}명이다 — 감정을 맡은 얼굴이 어느 것인지 기계가 모른다")
    if not 폭들:
        return 무름, ("감정 자리인데 얼굴을 못 찾았다 — 얼굴이 아주 작거나 돌아선 그림인지 눈으로 본다. 손 · 숨으로 보이는 자리면 컷에 「감정부위」를 적는다(33)"
                    + (f" · {' / '.join(막음)}" if 막음 else ""))
    def 한(w):
        for 자리 in (1, 2, 3, 4):
            s = f"{w:.{자리}f}"
            if (float(s) < 선) == (w < 선): return s + "%"
        return f"{int(w * 10) / 10:.1f}%"   # 아래선에 아주 조금 못 미치는 값 — 올려 적지 않고 내려 적는다
    적음 = " · ".join(한(w) for w in 폭들)
    if 폭들[0] < 선 and not 다인물 and not 걸림없음:
        return ("걸림" if 새편 else "주의"), (f"감정 자리인데 얼굴 폭이 그림 폭의 {적음}다 — {쪽} 그림의 아래선 {선:g}%에 못 미쳐 표정이 안 읽힌다. 그림 엔진은 미디엄을 주문해도 넓게 그린다 — "
                                         f"이미지 지시문 FRAME 줄에 어디서 자르는지와 얼굴 폭을 적어 다시 굽거나 가깝게 잘라 쓴다(33)")
    if len(폭들) == 1 and 폭들[0] < 선:
        막음.append(f"검출된 얼굴 폭은 {쪽} 그림의 아래선 {선:g}%에 못 미친다")
    elif len(폭들) > 1 and 폭들[-1] < 선:
        막음.insert(0, f"감정 자리에 얼굴이 {len(폭들)}개 잡혔다({적음}) — {쪽} 그림의 아래선 {선:g}%에 못 미치는 얼굴이 있다")
    elif len(폭들) > 1:
        막음.insert(0, f"감정 자리에 얼굴이 {len(폭들)}개 잡혔다({적음})")
    if isinstance(사람수, int) and not isinstance(사람수, bool) and len(폭들) != 사람수:
        막음.append(f"사람은 {사람수}명인데 얼굴은 {len(폭들)}개{'만' if len(폭들) < 사람수 else '가'} 잡혔다({적음})")
    if 막음:
        return 무름, (f"감정 자리 얼굴 폭 {적음} — 통과로 두지 않는다: {' / '.join(dict.fromkeys(막음))}. 감정을 맡은 인물의 얼굴이 어느 것인지 눈으로 보고, "
                    f"그 얼굴이 작거나 가렸으면 다시 굽는다(33)")
    return "통과", f"감정 자리 얼굴 폭 {적음} — {쪽} 그림의 아래선 {선:g}% 이상"
