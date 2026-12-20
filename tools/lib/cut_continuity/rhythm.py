"""컷 호흡과 화면 속 발성, 목소리 견본 출처와 자막 검사."""

import json
import re
import unicodedata
from pathlib import Path

from .sheet import 유한수, 빈칸, 한칸, 편날짜, _글있음, 컷표읽기


# ───────── T36 호흡 · T37 립싱크 결합 · T38 노래방 자막 — 12-08 공모전 세 편 시사 ─────────
# 왜: 유호님 「엥글이 너무 정적이야. 클로즈업을 자주 써주고 박진감있게 … 긴장감있는 장면이라면 눈을 클로즈업해주던지 손을 클로즈업해서 …
#   처음 스토리보드나오고 이미지 제작할때 장면마다 분석해서 … 짧게짧게 가져가야해」 — 뮤직비디오 편 평균 6.59초/컷(극접 0), 극 영상 편 18컷 전부 7~8초였는데 막지 못했다(점검표 33 · 50).
#   「입 모양이랑 노래랑 따로놀아」 — 극 영상 18컷을 「SOUND: No sound.」로 구운 뒤 성우 대사 여덟을 덮었고, 뮤직비디오 편은 립싱크 컷을 5~10초 통째로 굽고
#   지시문에 가사 · 초 없이 「sings in lip-sync with @오디오 1」만 적어 0.48~2.0초 밀렸다(점검표 67).
#   「노란색 자막은 지금 ai 슬롭느낌이 강하게 나거든, ai쓰면 저렇게 노래방처럼 나오더라」 — 말자막 핵심 어절을 줄마다 노랑 · 금색으로 칠했다(점검표 61).
# 날짜 문: 이 변경을 올린 날(12-08)부터 시작한 편은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(진행 중인 옛 편과 옛 컷표를 막지 않는다).
# 빠져나갈 칸: 편 맨 위 「호흡예외」(이 편은 일부러 긴 호흡 — 까닭 글) · 컷 「장컷까닭」(그 컷만 길게) · 「직접발성」(엔진이 그 목소리를 직접 낸다 true) ·
#   「화면밖소리」(화면 속 인물이 말하지 않는 소리 true) · 글자 줄 「강조예외」(색 강조를 일부러 쓰는 까닭 글).
리듬립싱크부터 = "20261208"
호흡평균최대, 호흡단일최대, 호흡뮤직최대, 호흡짧은컷 = 4.0, 5.0, 4.5, 2.8
립싱크최대, 립싱크판최대 = 5.0, 6.0
_발성말 = re.compile(
    r"립싱크|lip[- ]?sync|노래한|노래해|노래했|노래하|노래를\s*부|노래\s*부|부르는|부른다|부르며|합창|열창|대사(?!관|령|부|성|당|원|적)|외친|외치|소리친|소리치|말한다|말하며|말하듯|말하고|말을\s*건|중얼|속삭"
    r"|\bsings?\b|\bsinging\b|\bspeaks?\b|\bspeaking\b|\bsays?\b|\bsaying\b|\btalks?\b|\btalking\b|\bshouts?\b|\bshouting\b|\bwhispers?\b|\bwhispering\b",
    re.I,
)
_목록발성부정 = re.compile(
    r"(?:대사|말|노래|보컬|목소리|립싱크)(?:\s*(?:[·,/]|및|와|과|이나|나)\s*(?:대사|말|노래|보컬|목소리|립싱크))*"
    r"\s*(?::\s*)?(?:이|가|은|는|을|를)?\s*(?:없음|없이|없다|없고|안\s*함|안\s*한|안\s*부르|미포함|아님|아니라|(?:부르지|하지|말하지)\s*않)",
    re.I,
)
_영발성명사 = r"(?:dialogue|speech|vocals?|singing|lip[- ]?sync|voices?|talking|speaking|shouting|whispering)"
_발성부정 = re.compile(
    r"(?:대사|말|노래|보컬|목소리|립싱크)(?:이|가|은|는|을|를)?\s*(?:없음|없이|없다|없고|안\s*함|안\s*한|안\s*부르|미포함|아님|아니라)"
    r"|(?:노래|말|대사|립싱크)(?:를|을|이|가)?\s*(?:부르지|하지|말하지)\s*않"
    r"|(?:노래|음악|보컬|대사|말|목소리)(?:를|을|가|이|에)?\s*(?:듣|들으며|들으면서|듣고|들린|들려|들리|감상|흐르|흘러)"
    r"|배경\s*(?:노래|음악|보컬|대사)"
    r"|\blisten(?:s|ing)?\s+to\b[^.,;\n]{0,24}\b(?:dialogue|speech|vocals?|singing|voice|lines?)\b"
    rf"|\b(?:no|without)\s+(?:any\s+)?(?:human\s+)?{_영발성명사}(?:\s*(?:[,/]|or|and|nor)\s*(?:no\s+)?(?:any\s+)?(?:human\s+)?{_영발성명사})*\b"
    r"|\b(?:not|never)\s+(?:singing|speaking|talking|shouting|whispering|lip[- ]?syncing|saying)(?:\s*(?:,|or|and|nor)\s*(?:singing|speaking|talking|shouting|whispering|lip[- ]?syncing|saying))*\b"
    r"|\b(?:does|do|did)\s+not\s+(?:sing|speak|talk|say|shout|whisper|lip[- ]?sync)\b"
    r"|\b(?:doesn't|don't|didn't)\s+(?:sing|speak|talk|say|shout|whisper|lip[- ]?sync)\b"
    r"|\b(?:says?|speaks?|talks?|sings?)\s+nothing\b"
    r"|\b(?:sign|label|poster|banner|board|book|screen|text|card|badge|tag|neon)\s+(?:that\s+)?(?:reads?|says?|saying|reading|showing)\b",
    re.I,
)
_밖소리말 = re.compile(r"내레이션|나레이션|보이스 ?오버|voice[- ]?over|화면 밖 (?:목소리|말|대사)|off[- ]?screen|속말|독백|마음속|inner voice|internal monologue", re.I)
_밖소리배경절 = re.compile(
    r"(?:성우\s*)?(?:내레이션|나레이션|보이스 ?오버|voice[- ]?over|화면 밖 (?:목소리|말|대사)|off[- ]?screen(?:\s+narrat(?:or|ion))?)"
    r"\s*(?:이|가|은|는|을|를|으로|로)?\s*(?:없음|없이|없고|없다|이어지는\s*동안|흐르는\s*동안|깔리는\s*동안|나오는\s*동안|진행되는\s*동안|깔리고|깔리며|이어지고|흐르고|중에도?)",
    re.I,
)
_혼합발성명사 = re.compile(r"보컬|노래|목소리|발성|대사(?!관|령|부|성|당|원|적)|\b(?:vocals?|singing|dialogue|speech|voice)\b", re.I)
_절나눔 = re.compile(r"[.,;/\n·+]|(?<![가-힣])(?:끝나면|끝난\s*뒤|끝나고|뒤에|후에|뒤|후|다음|그리고|및)(?![가-힣])|(?<=[가-힣])(?:과|와)\s+")
_춤말 = re.compile(r"칼춤|(?<![가-힣])춤|군무|안무|댄스|dance|dancing", re.I)
_감정부위인서트 = re.compile(r"^\s*(?:눈가|눈동자|눈빛|동공|손끝|손가락|두\s*손|입술|입가|소품|발걸음|발끝|(?:눈|손|입|발)(?=$|[\s,·./을를이가의은는에과와]))")
_인서트비대상 = re.compile(r"입구|입장|입력|출입|입원|입학|손님|발견|발표|발생|발사|발성|발휘|출발|눈부신|눈앞|눈길")
_인서트단어 = re.compile(r"눈빛|눈동자|동공|눈가|눈물|눈매|손끝|손가락|두\s*손|손목|손바닥|입술|입가|발걸음|발끝|소품|보자기|도자기|꿀병|거울|(?<![가-힣])(?:눈|손|입|발|잔)(?=[을를이가의은는에과와\s,·.]|$)")
_노랑말 = re.compile(
    r"노란|노랑|연노랑|금색|골드|옐로|금빛 ?(?:글|강조|어절)|노래방|카라오케|karaoke|yellow|\bcolor\s*:\s*(?:yellow|gold|amber)\b|gold(?:en)? (?:highlight|accent)"
    r"|#(?:f[0-9a-f][b-f][0-9a-f][0-9a-b][0-9a-f]|(?:d[4-9a-f]|e[0-9a-f])[9a-f][0-9a-f][0-3][0-9a-f])(?:[0-9a-f]{2})?(?![0-9a-f])|#f[a-f][0-9a-b](?![0-9a-f])"
    r"|rgba?\(\s*2[2-5]\d\s*,\s*(?:1[7-9]\d|2[0-5]\d)\s*,\s*(?:[0-9]|[1-8]\d)(?:\s*,\s*[\d.]+)?\s*\)",
    re.I,
)
_노랑배경맥락 = re.compile(r"^\s*(?:색|빛)?\s*(?:배경|바탕|벽|조명|등불|화면)")
_노랑금지절 = re.compile(
    r"(?:(?:노란색?|노랑|연노랑|금색|골드|옐로|금빛|노래방|카라오케|karaoke|yellow|gold(?:en)?|#f[0-9a-f][b-f][0-9a-f][0-9a-b][0-9a-f](?:[0-9a-f]{2})?(?![0-9a-f])|#f[a-f][0-9a-b](?![0-9a-f]))"
    r"(?:\s*(?:[·/]|및|와|과|이나|나|처럼|같이|으로|로)?\s*(?:노란색?|노랑|연노랑|금색|골드|옐로|금빛|노래방|카라오케|어절|글자?|자막|강조|색상?|하이라이트|스타일|표시|효과|느낌|은|는|을|를|도|만|처럼|같이|으로|로))*"
    r"\s*(?:금지|제외|제거|빼고|뺀다|빼서|없음|없다|없이|(?:사용하?|넣|쓰|하|칠하?|입히|강조하?)지\s*않(?:는다|음|고|게|도록)?|보이지\s*않(?:게|도록|는다)?|안\s*(?:씀|함|넣)|말고|불가|미사용|피하|피한|피해))"
    r"|(?:\b(?:no|without|avoid|never|do\s+not\s+use|don't\s+use)\s+(?:(?:yellow|gold(?:en)?|karaoke)(?:\s*(?:,|/|or|and)\s*(?:yellow|gold(?:en)?|karaoke))*)(?:\s+(?:highlights?|accents?|text|subtitles?|color|style))?\b)",
    re.I,
)


def _리듬등급(seq, 폴더=None):
    날짜 = 편날짜(seq, 폴더)
    return "걸림" if (날짜 and 날짜 >= 리듬립싱크부터) else "주의"


def _사람컷인가(d):
    return any(isinstance(d.get(k), list) and any(isinstance(x, str) and x.strip() for x in d.get(k)) for k in ("인물", "그림인물", "끝그림인물"))


def _발성절있나(글, 명사허용=False):
    """한 칸 글에서 목록 부정 · 배경 내레이션 구문을 먼저 걷어 낸 뒤 절 단위로 화면 속 발성 동사·표현이 남는지 본다(B3 · CB3 · GB13 · GB14 · C4 · C6)."""
    s = str(글 or "")
    if not s.strip():
        return False
    s = _목록발성부정.sub(" ", s)
    s = _밖소리배경절.sub(" ", s)
    for 절 in _절나눔.split(s):
        절 = 절.strip()
        if not 절 or _밖소리말.search(절):
            continue
        깨끗 = _발성부정.sub(" ", 절)
        if _발성말.search(깨끗) or (명사허용 and _혼합발성명사.search(깨끗)):
            return True
    return False


def _원고컷들(seq):
    """소리.원고에 줄이 있는 컷 이름 — [컷, 글] · [컷, 초, 글] · {컷, 글} 꼴 모두. 내레이션 전용(현장 대사·노래 언급 없음)이면 빈 집합(C6 · GC10 · CC3 · C8)"""
    소리 = seq.get("소리") if isinstance(seq.get("소리"), dict) else {}
    목소리글 = str(소리.get("목소리") or "")
    밖확인 = _밖소리배경절.sub(" ", 목소리글)
    현장혼합 = bool(re.search(r"보컬|노래|립싱크|직접\s*발성|현장\s*(?:음성|목소리|대사)|대사(?!관|령|부|성|당|원|적)|\b(?:vocals?|singing|dialogue|on[- ]?camera)\b", 밖확인, re.I)) or _발성절있나(목소리글, 명사허용=False)
    if _밖소리말.search(밖확인) and not 현장혼합: return set()
    out = set()
    for 줄 in 소리.get("원고") or []:
        if isinstance(줄, list) and len(줄) >= 2 and isinstance(줄[0], str):
            글 = str(줄[2]) if len(줄) > 2 else str(줄[1]); 컷 = 줄[0]
        elif isinstance(줄, dict) and isinstance(줄.get("컷"), str):
            글 = str(줄.get("글") or ""); 컷 = 줄["컷"]
        else: continue
        if not str(글 or "").strip(): continue
        if _밖소리말.search(_밖소리배경절.sub(" ", 글)) and not _발성절있나(글, 명사허용=True): continue
        out.add(컷.strip())
    return out


def _판견본맵(폴더):
    """<편>/영상지시문/_판.json에서 목소리견본이 적힌 판 id → 컷 목록 맵 — 대안 판의 컷 이름을 현재 판으로 섞지 않으면서 <편>-<컷>과 공유 컷 목록을 지원한다(GA16 · GB11 · GB17 · B5 · CB9)."""
    if not 폴더: return {}
    p = Path(폴더) / "영상지시문" / "_판.json"
    if not p.is_file(): return {}
    try:
        j = json.loads(p.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    if not isinstance(j, dict): return {}
    지시문폴더 = p.parent
    존재글 = {f.stem for f in 지시문폴더.glob("*.txt")} if 지시문폴더.is_dir() else set()
    out = {}
    for pid, v in j.items():
        if not isinstance(v, dict): continue
        견본 = v.get("목소리견본")
        있음 = (isinstance(견본, str) and bool(견본.strip())) or (isinstance(견본, list) and any(isinstance(x, str) and x.strip() for x in 견본))
        if 있음:
            컷목록 = v.get("컷")
            컷들 = [컷목록.strip()] if isinstance(컷목록, str) and 컷목록.strip() else ([str(x).strip() for x in 컷목록 if isinstance(x, str) and x.strip()] if isinstance(컷목록, list) else [])
            out[str(pid).strip()] = (컷들, 존재글)
    return out


def _컷견본있음(d, 판견본=None, 판id=None):
    """컷 d 자체의 목소리견본 또는 지정된 판id(또는 d['판']/d['cut'])의 _판.json 견본 유무 — 양쪽 경로 모두 정확·접미·컷목록 일치 규칙을 동일 적용(C5 · CB9 · GB11 · GC12)."""
    견본 = d.get("목소리견본")
    if (isinstance(견본, str) and bool(견본.strip())) or (isinstance(견본, list) and any(isinstance(x, str) and x.strip() for x in 견본)):
        return True
    if not 판견본:
        return False
    키들 = set(판견본.keys()) if isinstance(판견본, dict) else set(판견본)
    후보들 = []
    명시판 = str(d.get("판") or "").strip()
    컷 = str(d.get("cut") or "").strip()
    for raw in (판id, 명시판, 컷 if not (판id or 명시판) else ""):
        p = str(raw or "").strip()
        if not p:
            continue
        후보들.append(p)
        p0 = re.sub(r"__\d+$", "", p)
        if p0 != p:
            후보들.append(p0)
        p_num = re.sub(r"^\d+_", "", p0)
        if p_num and p_num != p0:
            후보들.append(p_num)
        if "-" in p0:
            후보들.append(p0.rsplit("-", 1)[-1])
    for t in 후보들:
        if t in 키들 or any(k.endswith(f"-{t}") or t.endswith(f"-{k}") for k in 키들):
            return True
    if isinstance(판견본, dict) and not 명시판 and 컷:
        for pid, (컷들, 존재글) in 판견본.items():
            if 컷 in 컷들 and 컷 not in 존재글:
                return True
    return False


def 직접발성컷(seq, d, 원고컷=None, 판견본=None, 판id=None):
    """화면 속 인물이 입으로 노래 · 말을 하는 컷인가 — 「화면밖소리」가 아니고, 명시 표식(직접발성 · 발성컷 · 목소리견본/_판.json)이 있거나
    사람 컷(인물∪그림인물∪끝그림인물)으로서 line · 연기 · 소리 절에 화면 속 발성이 있거나 소리.원고에 그 컷 줄이 있다(GC10 · GC11 · C7)."""
    if not isinstance(d, dict) or d.get("화면밖소리") is True: return False
    if d.get("직접발성") is True or d.get("발성컷") is True or _컷견본있음(d, 판견본, 판id=판id): return True
    if d.get("발성컷") is False: return False
    if not _사람컷인가(d): return False
    연 = d.get("연기") if isinstance(d.get("연기"), list) else []
    글들 = [d.get("line"), d.get("소리")] + [x.get("무엇") for x in 연 if isinstance(x, dict)]
    if any(_발성절있나(g) for g in 글들): return True
    원고컷 = _원고컷들(seq) if 원고컷 is None else 원고컷
    컷 = str(d.get("cut") or "").strip()
    if 컷 and 컷 in 원고컷:
        소리글 = str(d.get("소리") or "")
        if not (_밖소리말.search(_밖소리배경절.sub(" ", 소리글)) and not _발성절있나(소리글)):
            return True
    return False


def _컷길이들(det):
    return [(d, 유한수(d.get("dur"))) for d in det if isinstance(d, dict)]


def _컷띠맵(seq):
    """seq[i][2]에서 컷 이름 → 띠 앞글자(기/승/전/결) 맵(GA18)."""
    out = {}
    for row in (seq.get("seq") or []):
        if isinstance(row, (list, tuple)) and len(row) >= 3 and isinstance(row[0], str):
            b = str(row[2] or "").strip()
            if b: out[row[0].strip()] = b[0]
    return out


def _컷띠(d, 띠맵):
    b = str(d.get("band") or "").strip()
    if b: return b[0]
    return 띠맵.get(str(d.get("cut") or "").strip(), "")


def _크기이름(d):
    ang = d.get("앵글")
    if not isinstance(ang, dict): return ""
    return re.split(r"\s*(?:[—–-]|\()\s*", str(ang.get("크기") or "").strip())[0].strip()


def _크기꼬리(d):
    ang = d.get("앵글")
    if not isinstance(ang, dict): return ""
    s = str(ang.get("크기") or "").strip()
    조각 = re.split(r"\s*(?:[—–-]|\()\s*", s, maxsplit=1)
    return 조각[1].rstrip(")").strip() if len(조각) > 1 else ""


def _연속컷합침(길이들):
    """GC1: 같은 판·같은 컷의 연속 이어찍기 토막(0~3초 + 3~6초)을 한 화면 컷으로 합산한다."""
    out = []
    for d, x in 길이들:
        cut = str(d.get("cut") or "").strip()
        판 = str(d.get("판") or cut).strip()
        t = 유한수(d.get("t"))
        if out:
            pd, px, pt = out[-1]
            pcut = str(pd.get("cut") or "").strip()
            p판 = str(pd.get("판") or pcut).strip()
            인접 = (t is None or pt is None or abs((pt + px) - t) <= 0.05)
            같은화면 = (cut and cut == pcut and (not 판 or not p판 or 판 == p판)) or (d.get("이어찍기") is True and 판 and 판 == p판)
            if 같은화면 and 인접:
                out[-1] = (pd, round(px + x, 4), pt)
                continue
        out.append((d, x, t))
    return [(d, x) for d, x, _ in out]


def 호흡인서트검사(seq, 폴더=None):
    """T36 — 스토리보드 호흡(50 · 33): 단일 5초 초과(전 편) · 극접/클로즈 25%(6컷 이상) · 평균 4초 초과 · 균일 루즈 · 승전결 짧은 컷 · 긴장 인서트 → [(등급, 어디, 글)]"""
    out = []
    det = [d for d in (seq.get("detail") or []) if isinstance(d, dict)]
    길이들 = _연속컷합침([(d, x) for d, x in _컷길이들(det) if x is not None and x > 0])
    if not 길이들: return out
    총 = round(sum(x for _, x in 길이들), 4)
    등급 = _리듬등급(seq, 폴더)
    예외 = seq.get("호흡예외")
    호흡등급 = "주의" if _글있음(예외) else 등급
    예외말 = f" — 「호흡예외」: {한칸(예외)[:60]}" if _글있음(예외) else ""
    컨셉 = str(seq.get("컨셉") or "")
    뮤직 = "뮤직" in 컨셉
    원고컷 = _원고컷들(seq)
    판견본 = _판견본맵(폴더)
    띠맵 = _컷띠맵(seq)
    # (b) 단일 컷 5초 초과 · 뮤직 립싱크/춤 4.5초 초과 — 컷 수·총 길이와 무관하게 전 편 적용(CA9 · GA17 · GC26)
    for d, x in 길이들:
        if _글있음(d.get("장컷까닭")): continue
        cut = str(d.get("cut", "?"))
        한도 = 호흡단일최대
        연기목록 = d.get("연기") if isinstance(d.get("연기"), list) else []
        if 뮤직 and _사람컷인가(d) and (직접발성컷(seq, d, 원고컷, 판견본) or any(_춤말.search(str(d.get(k) or "")) for k in ("line", "움직임", "구도"))
                                      or any(_춤말.search(str(b.get("무엇") or "")) for b in 연기목록 if isinstance(b, dict))):
            한도 = 호흡뮤직최대
        if x > 한도:
            out.append((등급, cut, f"한 컷 {x:g}초 — {'뮤직비디오 립싱크 · 춤 컷은 ' if 한도 == 호흡뮤직최대 else ''}{한도:g}초를 넘는다(50 · T36). "
                                   "짧은 컷 둘 이상과 표정 · 손 · 소품 인서트로 쪼개거나, 꼭 길어야 하면 「장컷까닭」을 적는다(12-08 5~10초 루즈 호흡 지적)"))
    # (d) 극접 · 클로즈 비율(6컷 이상 · 사람 4컷 이상 — 12초 미만 짧은 컷 편도 검사 · GB24)
    합친컷 = [d for d, _ in 길이들]
    사람수 = sum(1 for d in 합친컷 if _사람컷인가(d))
    가까운 = [d for d in 합친컷 if _크기이름(d) in ("극접", "클로즈")]
    if len(합친컷) >= 6 and 사람수 >= 4:
        몫 = len(가까운) / len(합친컷)
        if 몫 < 0.25:
            out.append((호흡등급, "표", f"극접 · 클로즈 컷이 {len(가까운)}/{len(합친컷)}({몫 * 100:.0f}%)다 — 4분의 1 넘게 둔다(33 · 50 · T36). "
                                   f"감정 · 사건 박자마다 눈 · 손 · 입 · 소품 가까운 인서트를 끼운다(12-08 「클로즈업을 자주 써주고」){예외말}"))
    if len(길이들) < 2 or 총 < 12.0: return out
    평균 = 총 / len(길이들)
    # (a) 평균 컷 길이(2컷 이상 · 총 12초 이상 — GA17)
    if 평균 > 호흡평균최대:
        out.append((호흡등급, "표", f"컷 {len(길이들)}개 평균 {평균:.2f}초 — 평균 {호흡평균최대:g}초 아래로 쪼갠다(50 · 33 · T36). 긴장 · 클라이맥스는 1.2~2.8초 컷과 눈 · 손 · 소품 극접 인서트로 나눈다"
                               f"(12-08 「엥글이 너무 정적이야 … 짧게짧게 가져가야해」){예외말}"))
    # (c) 균일 루즈 호흡 · 긴장 구간 짧은 컷(seq와 detail.band 모두 읽음 — GA17 · GA18 · CC8)
    띠들 = {_컷띠(d, 띠맵) for d, _ in 길이들}
    if len(길이들) >= 4 and 총 >= 15.0 and (띠들 & {"승", "전"}):
        값 = [x for _, x in 길이들]
        if min(값) >= 4.0 and max(값) - min(값) < 1.0:
            out.append((호흡등급, "표", f"모든 컷이 {min(값):g}~{max(값):g}초로 같은 호흡이다 — 기승전결마다 컷 길이가 달라야 한다(50 · T36){예외말}"))
        짧은 = [d for d, x in 길이들 if _컷띠(d, 띠맵) in ("승", "전", "결") and x <= 호흡짧은컷]
        if 총 > 15.0 and not 짧은 and not _글있음(예외):   # 15초 이하 4컷 기본 편(컷표_틀.json 포함)은 짧은 컷 의무에서 면제
            out.append((등급, "표", f"승 · 전 · 결 구간에 {호흡짧은컷:g}초 아래 짧은 컷이 하나도 없다(50 · 33 · T36) — 긴장 · 클라이맥스 장면은 콘티 단계에서 "
                                   "1.2~2.8초 컷(눈 극접 · 떨리는 손 · 소품 인서트)으로 쪼갠다. 일부러 긴 호흡이면 편 맨 위 「호흡예외」에 까닭을 적는다"))
    # (e) 긴장 · 고조 편 승·전·결 눈·손·입·소품 인서트(A9 · GA20 · GB21 · GB22 · GB23 · GC21)
    if len(합친컷) >= 6 and 사람수 >= 4:
        흐름 = seq.get("감정흐름") if isinstance(seq.get("감정흐름"), dict) else {}
        기세기 = 유한수((흐름.get("기") or {}).get("세기")) if isinstance(흐름.get("기"), dict) else None
        전세기 = 유한수((흐름.get("전") or {}).get("세기")) if isinstance(흐름.get("전"), dict) else None
        긴장 = any(isinstance(v, dict) and str(v.get("갈래") or "") == "긴장" for v in 흐름.values()) or (기세기 is not None and 전세기 is not None and 전세기 > 기세기)
        def _핵심인서트(d):
            if _컷띠(d, 띠맵) not in ("승", "전", "결"): return False
            부위 = _인서트비대상.sub(" ", str(d.get("감정부위") or "")).strip()
            if 부위 and (_감정부위인서트.search(부위) or _인서트단어.search(부위)): return True
            꼬리 = _인서트비대상.sub(" ", _크기꼬리(d)).strip()
            if 꼬리 and (_감정부위인서트.search(꼬리) or _인서트단어.search(꼬리)): return True
            if _크기이름(d) in ("극접", "클로즈"):
                설명 = " ".join(str(d.get(k) or "") for k in ("line", "구도")) + " " + str((d.get("앵글") or {}).get("까닭") or "")
                설명 = _인서트비대상.sub(" ", 설명)
                return bool(_인서트단어.search(설명))
            return False
        인서트 = [d for d in 가까운 if _핵심인서트(d)]
        if 총 >= 30.0 and 긴장 and not 인서트:
            out.append((호흡등급, "표", f"긴장 · 고조가 있는 편인데 승 · 전 · 결에 눈 · 손 · 입 · 소품 극접/클로즈 인서트가 하나도 없다(33 · T36) — "
                                   f"「앵글.크기」 극접 또는 클로즈 + 「감정부위」 눈 · 손 · 소품 컷을 긴장 박자마다 하나 넘게 둔다{예외말}"))
    return out


def 립싱크결합검사(seq, 폴더=None):
    """T37 — 화면 속 인물이 노래 · 말하는 컷의 소리 결합(67): 목소리견본도 직접발성도 없으면(무음으로 굽고 더빙) 걸림,
    립싱크 · 발성 컷 사용 구간 > 5.0초 또는 판 길이 > 6.0초면 걸림(A7 · B5 · CB3 · GA15 · GA16 · GB16 · GB17) → [(등급, 어디, 글)]"""
    out = []
    등급 = _리듬등급(seq, 폴더)
    원고컷 = _원고컷들(seq)
    판견본 = _판견본맵(폴더)
    for i, d in enumerate(d for d in (seq.get("detail") or []) if isinstance(d, dict)):
        if d.get("화면밖소리") is True and (d.get("직접발성") is True or d.get("발성컷") is True):
            cut = str(d.get("cut", f"#{i + 1}")).strip()
            out.append((등급, cut, "「화면밖소리」: true와 「직접발성」/「발성컷」: true가 함께 적혀 모순이다(67 · T37 · GB12) — "
                                   "화면 속 인물이 직접 말하면 「화면밖소리」를 빼고, 화면 밖 내레이션이면 「직접발성」 · 「발성컷」을 뺀다"))
            continue
        if not 직접발성컷(seq, d, 원고컷, 판견본): continue
        cut = str(d.get("cut", f"#{i + 1}")).strip()
        있음 = _컷견본있음(d, 판견본)
        직접 = d.get("직접발성") is True
        if not 있음 and not 직접:
            out.append((등급, cut, "화면 속 인물이 노래 · 말하는 컷인데 「목소리견본」도 「직접발성」: true도 없다(67 · T37) — 무음으로 굽고 성우 소리를 덮으면 입과 소리가 따로 논다"
                                   "(12-08 무음 생성 후 더빙 금지). 목소리 · 노래 조각을 견본으로 붙여 같이 굽거나, 엔진이 직접 말하게 하고 「직접발성」: true, "
                                   "화면 밖 소리면 「화면밖소리」: true를 적는다"))
        x = 유한수(d.get("dur"))
        판길이 = 유한수(d.get("길이"))
        장컷등급 = "주의" if _글있음(d.get("장컷까닭")) else 등급
        if not (있음 or 직접):
            continue
        if 있음 and x is not None and x > 립싱크최대:
            out.append((장컷등급, cut, f"목소리견본 립싱크 사용 구간이 {x:g}초다 — {립싱크최대:g}초를 넘으면 시댄스가 소리와 0.5~2초 밀린다(67 · T37). "
                                       "5초 아래 컷으로 나눠 조각마다 0.4초 여유를 두고 굽거나, 꼭 길어야 하면 「장컷까닭」을 적는다"))
        elif 판길이 is not None and 판길이 > 립싱크판최대:
            out.append((장컷등급, cut, f"발성 · 립싱크 판 길이가 {판길이:g}초다 — 앞뒤 0.4초 여유 포함 {립싱크판최대:g}초까지만 굽는다(67 · T37). 꼭 길어야 하면 「장컷까닭」을 적는다"))
    return out


# ───────── T40 견본 출처(11) — 실사 인물의 대사에 낭독용 합성 음성을 견본으로 붙여 구운 편들이 게시 뒤 모두 내려졌다(12-09 · 12-10) ─────────
# 소리를 알아맞히지 않는다 — 만든 사람이 「견본출처」에 밝히게 하고, 낭독 도구가 견본 옆에 남긴 곁 .json이 있으면 그 기록과 맞대 본다.
# 날짜 문: 이날부터 시작한 편은 걸림, 앞선 편 · 날짜를 못 읽는 편은 주의(이미 구운 편의 결과를 뒤집지 않는다).
견본출처부터 = "20261214"
견본출처값 = {
    "육성": "영상 모델이 영상과 함께 직접 낸 목소리에서 딴 소리",
    "노래": "노래 조각",
    "녹음": "사람이 녹음한 소리",
    "낭독합성": "타입캐스트 같은 낭독형 TTS가 낸 소리",
}


def _컷이름들(d):
    """컷에 나오는 이름(인물 ∪ 그림인물 ∪ 끝그림인물)"""
    칸들 = [d.get(k) for k in ("인물", "그림인물", "끝그림인물")]
    return list(dict.fromkeys(x.strip() for v in 칸들 if isinstance(v, list) for x in v if isinstance(x, str) and x.strip()))


def _컷견본글들(d, 판견본, 폴더):
    """컷 d가 쓰는 견본 파일 글 — 컷 줄의 「목소리견본」과 영상지시문/_판.json의 그 판 견본(어느 판이 이 컷의 것인지는 _컷견본있음의 규칙 그대로) → (글들, 못읽은 까닭 | None).
    _판.json을 다시 읽다 실패해도(그 사이 저장 중 · 깨짐) 컷 줄의 견본은 그대로 돌려준다(GPT 아스트라 GA1)."""
    글들 = 컷표읽기().그림글들(d, "목소리견본")
    견본뺀컷 = {k: v for k, v in d.items() if k != "목소리견본"}
    판들 = [pid for pid, v in 판견본.items() if _컷견본있음(견본뺀컷, {pid: v})]
    오류 = None
    if 판들:
        try:
            덮음 = json.loads((Path(폴더) / "영상지시문" / "_판.json").read_text(encoding="utf-8-sig"))
            if not isinstance(덮음, dict):
                오류 = "_판.json 표가 아님"
            else:
                for pid, v in 덮음.items():
                    if str(pid).strip() in 판들: 글들 += 컷표읽기().그림글들(v, "목소리견본")
        except Exception as e:
            오류 = f"_판.json {type(e).__name__}"
    return list(dict.fromkeys(글들)), 오류


def _낭독흔적(글, 폴더):
    """견본 파일 옆 같은 이름의 .json이 낭독 도구의 기록인가 — 견본 파일이나 곁 파일이 없거나 JSON으로 읽히지 않으면 False(흔적이 없는 것으로 본다).
    그 밖의 예외는 그대로 올려 부르는 쪽이 그 견본만 「읽지 못했다」 주의로 낸다(GPT 아스트라 GA2)."""
    p = 컷표읽기().그림경로(글.replace("\\", "/"), 폴더)
    if p is None: return False
    try:
        if not p.is_file(): return False   # 견본이 사라지고 곁 기록만 남은 것은 보지 않는다
        j = json.loads(p.with_suffix(".json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError, RecursionError):   # 없음 · 깨진 JSON · 글자 깨짐 · 너무 깊은 JSON — 이 견본만 흔적 없음
        return False
    return isinstance(j, dict) and (j.get("tool") == "tools/나레이션굽기.mjs" or j.get("engine") == "Typecast")


def 견본출처검사(seq, 폴더=None):
    """T40 — 화면 속 발성 컷에 붙인 「목소리견본」의 출처(11): 「견본출처」가 없거나 네 값 밖이면, 실사 인물에 낭독합성이면, 적은 출처와 곁 .json의 흔적이 다르면
    걸림(편 날짜 2026-12-14부터 · 앞선 편은 주의) → [(등급, 어디, 글)]. 읽기만 하고, 예상 밖 예외는 그 컷만 건너뛰어 주의 한 줄로 낸다."""
    out, 못읽음 = [], []
    try:
        날짜 = 편날짜(seq, 폴더)
        등급 = "걸림" if (날짜 and 날짜 >= 견본출처부터) else "주의"
        인물표 = seq.get("인물") if isinstance(seq.get("인물"), dict) else {}
        원고컷 = _원고컷들(seq)
        판견본 = _판견본맵(폴더)
        컷들 = [d for d in (seq.get("detail") or []) if isinstance(d, dict)]
    except Exception as e:
        return [("주의", "표", f"견본 출처 흔적을 읽지 못했다(11 · T40) — {type(e).__name__}. 「목소리견본」을 쓴 컷의 출처를 눈으로 확인한다")]
    for i, d in enumerate(컷들):
        cut = str(d.get("cut", f"#{i + 1}")).strip()
        try:
            if not (직접발성컷(seq, d, 원고컷, 판견본) and _컷견본있음(d, 판견본)): continue
            적힘 = d.get("견본출처")
            출처 = unicodedata.normalize("NFC", 적힘).strip() if isinstance(적힘, str) else ""
            if 출처 not in 견본출처값:
                앞 = "「목소리견본」을 붙인 발성 컷인데 「견본출처」가 없다" if 빈칸(적힘) else f"「견본출처」에 적은 「{한칸(적힘)[:20]}」은 받는 값이 아니다"
                out.append((등급, cut, f"{앞}(11 · T40) — 이 소리가 어디서 나왔는지 넷 가운데 하나로 적는다: " + " · ".join(f"{k}({v})" for k, v in 견본출처값.items())))
            elif 출처 == "낭독합성":
                이름들 = _컷이름들(d)
                실사 = [n for n in 이름들 if not (isinstance(인물표.get(n), dict) and 인물표[n].get("실사") is False)]
                if 실사 or not 이름들:
                    누구 = " · ".join(실사) or "인물 칸이 비어 실사로 본다"
                    out.append((등급, cut, f"실사 인물({누구})의 화면 속 말에 낭독용 합성 음성을 견본으로 붙였다(11 · T40) — 실사 인물의 화면 속 말에는 영상 모델이 직접 낸 목소리를 쓴다. "
                                           "견본을 빼고 「직접발성」: true로 굽거나, 승인된 육성 컷에서 딴 소리를 견본으로 쓰고 「견본출처」를 「육성」으로 적는다. "
                                           "만화 · 마스코트 배역이면 인물 표에 「실사」: false를 적는다"))
            else:
                글들, 판오류 = _컷견본글들(d, 판견본, 폴더)
                if 판오류: 못읽음.append(f"{cut}({판오류})")
                흔적 = []
                for g in 글들:   # 견본마다 따로 받아, 한 견본의 예외가 다른 견본의 흔적을 지우지 않게 한다
                    try:
                        if _낭독흔적(g, 폴더): 흔적.append(g)
                    except Exception as e:
                        못읽음.append(f"{cut} {g}({type(e).__name__})")
                if 흔적:
                    out.append((등급, cut, f"적은 출처와 파일 흔적이 다르다(11 · T40) — 「견본출처」는 「{출처}」인데 {' · '.join(흔적)} 옆의 .json에는 낭독 도구(타입캐스트)가 낸 소리로 적혀 있다. "
                                           "견본을 바꾸거나 「견본출처」를 「낭독합성」으로 바로 적는다"))
        except Exception as e:
            못읽음.append(f"{cut}({type(e).__name__})")
    if 못읽음:
        out.append(("주의", "표", f"견본 출처 흔적을 읽지 못했다(11 · T40) — {' · '.join(못읽음)}. 이 컷의 「목소리견본」 출처를 눈으로 확인한다"))
    return out


def _노랑금지인가(법, m):
    """매치 m이 속한 괄호/문장 절에서 m 자체가 노랑·금색 강조 금지·제외 부정 구문 안에 드는지 본다(CA4 · A3 · GA21)."""
    구분 = ".;\n()"
    a = max((법.rfind(ch, 0, m.start()) for ch in 구분), default=-1) + 1
    b_vals = [법.find(ch, m.end()) for ch in 구분 if 법.find(ch, m.end()) != -1]
    b = min(b_vals) if b_vals else len(법)
    절 = 법[a:b]
    rel_s, rel_e = m.start() - a, m.end() - a
    return any(nm.start() <= rel_s and rel_e <= nm.end() for nm in _노랑금지절.finditer(절))


def 노래방자막검사(seq, 폴더=None):
    """T38 — 말자막 · 내레이션 자막 · 노랫말 줄의 만드는법에 노랑 · 금색 · 노래방 강조가 있으면 걸림(61) → [(등급, 어디, 글)]"""
    out = []
    등급 = _리듬등급(seq, 폴더)
    글자 = seq.get("글자") if isinstance(seq.get("글자"), list) else []
    뮤직 = "뮤직" in str(seq.get("컨셉") or "")
    for i, g in enumerate(글자):
        if not isinstance(g, dict) or _글있음(g.get("강조예외")): continue
        종류 = re.sub(r"\s+", "", str(g.get("종류") or ""))
        if not (re.search(r"말자막|내레이션|나레이션|노랫말|가사", 종류) or (뮤직 and 종류 == "강조")): continue
        법 = str(g.get("만드는법") or "")
        m = next((m for m in _노랑말.finditer(법) if not _노랑금지인가(법, m) and not _노랑배경맥락.match(법[m.end():])), None)
        if not m: continue
        out.append((등급, f"글자 {i + 1}", f"{g.get('종류')} 「{한칸(g.get('글') or '')[:16]}」의 만드는법에 「{m.group(0)}」 — 줄마다 어절을 노랑 · 금색으로 칠한 자막은 AI 노래방 자막으로 읽힌다"
                                          "(61 · T38 · 12-08 「노란색 자막은 지금 ai 슬롭느낌이 강하게 나거든」). 단색 흰색 · 미색으로 통일한다. 꼭 칠해야 하면 「강조예외」에 까닭을 적는다"))
    return out
