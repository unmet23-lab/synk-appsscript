"""손님승인.py — PULSE 손님 편은 손님이 제작 시작으로 승인한 판 그대로만 굽는다(2026-12-19 · docs/마케팅/PULSE_의뢰흐름_20261104/컷표연결_설계_20261219.md 8절).

꾸러미만들기.py · 컷연속성검사.py --지시문 · 내기 도구 셋(크레딧내기 · 드리미나내기 · 해피완내기)이 함께 쓴다.
견주는 법은 node tools/PULSE컷표.js 대조 한 곳에만 있다. 여기서 하는 일은 셋이다:
  1) 손님편() — 이 편이 손님 주문인지 정한다(검사기를 못 불러도 정할 수 있게 검사기와 따로 둔다)
  2) 판글()   — 낼 판마다 시작 그림 지문, 할 말(DIALOGUE 줄), 따옴표 글을 지시문에서 뽑는다
  3) 대조()   — 뽑은 것을 넘기고 결과를 받는다. 못 돌렸으면 통과가 아니라 걸림이다
손님 편이 아니면 아무 일도 하지 않는다.
"""
import hashlib, json, os, re, subprocess, tempfile
from pathlib import Path

도구자리 = Path(__file__).resolve().parents[1]
저장소들 = (도구자리.parent, Path.home() / "Documents" / "SYNK-appsscript")   # 캐스팅 사진 · 목소리 견본 같은 공용 자산이 있는 곳
번호꼴 = re.compile(r"P-[0-9]{4}-[0-9A-F]{4}")   # tools/PULSE의뢰.js 번호꼴과 같다(tests/PULSE굽기전.test.mjs가 자리 판정을 Node와 나란히 견준다)
그림꼴 = (".jpg", ".jpeg", ".png", ".webp")
넘기지못함 = "손님이 승인한 판과 다르거나 확인하지 못한 것은 --걸림무시로 넘기지 못한다"


def 보관자리():
    return os.environ.get("SYNK_PULSE_ORDERS") or str(Path.home() / "Documents" / "synk-vendor" / "pulse-orders")


def 안인가(부모, 자식, 같아도=False):
    """링크를 푼 자리로 견준다. 아직 없는 파일은 있는 윗마디까지 풀린다."""
    a, b = (os.path.normcase(os.path.realpath(str(p))) for p in (부모, 자식))
    if a == b: return 같아도
    try: return os.path.commonpath([a, b]) == a
    except ValueError: return False   # 드라이브가 다르다


def 링크들(*자리들):
    """주문 보관 폴더 아래에서 지나가는 링크 · 정션 → [경로]. 풀고 나면 다른 주문이나 우리 편으로 보이니, 적어 준 길 그대로 거슬러 본다(보관 폴더 자체가 링크인 것은 된다)."""
    위, 나온 = os.path.normcase(os.path.realpath(보관자리())), []
    for p in 자리들:
        지나온, 자리 = [], Path(os.path.abspath(str(p)))
        for a in (자리, *자리.parents):
            if os.path.normcase(os.path.realpath(a)) == 위:
                나온 += 지나온; break
            if a.is_symlink() or getattr(os.path, "isjunction", lambda _: False)(a): 지나온.append(str(a))
    return list(dict.fromkeys(나온))


def 아래탈(방):
    """주문 폴더 아래에 있는 링크 · 정션이나 git 작업본 → [글]. tools/PULSE컷표.js 링크없음과 같이 끝까지 본다 — 판 폴더나 영상지시문/이 링크면 다른 손님의 글을 읽어 이 편에 옮기게 되고, 받을 곳이 작업본이면 손님 영상이 저장소에 들어간다."""
    링크, 깃, 볼것 = [], [], [방]
    while 볼것:
        try: 칸들 = list(os.scandir(볼것.pop()))
        except (FileNotFoundError, NotADirectoryError): continue
        for 칸 in 칸들:
            if 칸.is_symlink() or getattr(os.path, "isjunction", lambda _: False)(칸.path): 링크.append(칸.path)
            elif 칸.name.lower() == ".git": 깃.append(칸.path)
            elif 칸.is_dir(follow_symlinks=False): 볼것.append(칸.path)
    return _링크글(링크) + ([f"주문 폴더 아래에 git 작업본이 있다 — 손님 자료가 저장소에 올라갈 수 있어 쓰지 않는다: {' · '.join(깃[:5])}"] if 깃 else [])


def _링크글(링크):
    return [f"주문 보관 폴더 아래에 링크가 있다 — 다른 주문으로 이어질 수 있어 쓰지 않는다: {' · '.join(링크[:5])}"] if 링크 else []


def 저장소안인가(p):
    """어느 git 작업본 안인가 — 손님 자료는 공개될 수 있는 곳에 두지 않는다."""
    자리 = Path(os.path.realpath(str(p)))
    return any((a / ".git").exists() for a in (자리, *자리.parents))


def 손님편(컷표, *자리들, 표=None):
    """컷표 · 꾸러미 · 편 폴더 가운데 하나라도 주문 보관 폴더 안이거나, 컷표 「의뢰.번호」에 글이 있으면 손님 편이다.
    하나만 맞아도 손님 편으로 본다 — 표를 틀에서 다시 지으며 「의뢰」 칸을 잃거나 다른 편의 표를 주어도 관문이 꺼지지 않게."""
    if any(p and 안인가(보관자리(), p, 같아도=True) for p in (컷표, *자리들)) or 링크들(*(p for p in (컷표, *자리들) if p)): return True
    if 표 is None and 컷표:
        try: 표 = json.loads(Path(컷표).read_text(encoding="utf-8-sig"))
        except (OSError, ValueError): return False   # 주문 폴더 밖의 깨진 표 — 부른 도구가 스스로 멈춘다
    의뢰 = 표.get("의뢰") if isinstance(표, dict) else None
    return isinstance(의뢰, dict) and bool(str(의뢰.get("번호") or "").strip())


def 자리탈(컷표, **자리들):
    """손님 편의 표 · 꾸러미 · 받을곳은 모두 한 편 폴더 안이어야 한다 → [글]. 그 편 폴더는 주문 보관 폴더의 <번호>/편_<YYYYMMDD>여야 한다."""
    if not 컷표: return ["컷표를 찾지 못했다 — 손님 편은 편 폴더의 컷표.json과 함께 낸다"]
    막힘 = _링크글(링크들(컷표, *(p for p in 자리들.values() if p)))
    편 = Path(os.path.realpath(str(컷표))).parent
    if not 막힘 and 번호꼴.fullmatch(편.parent.name): 막힘 = 아래탈(편.parent)   # 무엇이든 읽기 전에 본다
    if 막힘: return 막힘
    if 저장소안인가(보관자리()): return [f"주문 보관 폴더가 공개 저장소 안에 있다 — 손님 자료는 저장소 밖에 둔다: {보관자리()}"]
    탈 = [] if Path(os.path.realpath(str(컷표))).name == "컷표.json" else [f"손님 편은 편 폴더의 컷표.json만 쓴다(지금 {컷표})"]
    if not re.fullmatch(r"편_[0-9]{8}", 편.name) or not 번호꼴.fullmatch(편.parent.name) or os.path.normcase(str(편.parent.parent)) != os.path.normcase(os.path.realpath(보관자리())):
        탈.append(f"컷표가 주문 보관 폴더의 편 폴더(<번호>/편_<YYYYMMDD>) 안에 있지 않다: {편}")   # 파일을 하나라도 옮기기 전에 멈춘다
    return 탈 + [f"{이름}가 이 편 폴더 밖에 있다: {p} (편 {편})" for 이름, p in 자리들.items() if p and not 안인가(편, p, 같아도=이름 in ("편폴더", "지시문폴더", "낼꾸러미"))]   # 이미 지은 꾸러미는 편 폴더 그대로여도 낸다. 새로 짓는 자리(꾸러미)는 편 폴더를 덮지 않게 그 아래여야 한다


def 원본탈(편, 파일들):
    """꾸러미에 담을 원본은 이 편 폴더나 저장소의 공용 자산만 된다 — 다른 손님의 그림 · 목소리가 섞이지 않게 → [글]"""
    return [f"{이름}: {p}" for 이름, p in 파일들 if not 안인가(편, p) and not any(안인가(뿌리, p) for 뿌리 in 저장소들)]


def 보관탈(파일들):
    """손님 편이 아닌 꾸러미에는 주문 보관 폴더 안의 파일을 담지 않는다 → [글]"""
    return [f"{이름}: {p}" for 이름, p in 파일들 if 안인가(보관자리(), p)]


# ───────── 지시문에서 뽑기 ─────────
_대사줄 = re.compile(r"^\s*(?:DIALOGUE|대사)\s*:(.*)$", re.I)
_목소리줄 = re.compile(r"^\s*VOICE\s*:(.*)$", re.I)
_글자칸 = re.compile(r"^\s*(?:TEXT|SIGN)\s*:(.*)$", re.I)
_금지줄 = re.compile(r"^\s*NOT\s*:", re.I)
_단위 = r"(?:seconds?\b|secs?\b|s\b|초)"   # 긴 것부터 — 「2 seconds」에서 s만 떼지 않게
_초 = rf"\d+(?:\.\d+)?\s*{_단위}?"
_초구간 = re.compile(rf"(?:\b(?:from|at|between)\s+)?{_초}\s*(?:부터|에서|to|through|until|and|[-~–])\s*{_초}\s*(?:까지|에)?|(?:\bat\s+)?\d+(?:\.\d+)?\s*{_단위}(?:에|부터)?", re.I)
_남은따옴 = re.compile(r"[\"“”「」『』‘]|(?<![A-Za-z0-9])’|(?<![A-Za-z0-9])'(?=\S)(?!\d0s\b|(?:til|tis|em|cause)\b)|(?<=[가-힣.!?…])'", re.I)   # 영어의 줄임표(she's, neighbours')는 따옴표로 보지 않는다
# 글자를 넣지 말라는 말은 목적어까지 걷는다(「자막 표시 없음」, 「글자를 넣지 않는다」). 부정하는 말이 글자를 넣는 말이 아니면 그 말만 걷어, 앞에 적은 글자 지시는 남긴다
_부정 = re.compile(r"\b(?:no|without|never|nor|not)\b[^.,;\n]*|(?:글자|문구|글씨|자막|카피|텍스트)\S*\s+(?:\S+\s+){0,2}?(?:없\S*|(?:넣|적|쓰|띄|띄우|새기|보이|나타나|표시하|있)지\s*(?:않|마|말)\S*)|\S+지\s*(?:않|마|말)\S*|없(?:음|이|다|고|는)\b", re.I)
_빈자리말 = re.compile(r"(?:화면|배경|벽|장면|컷|제품|병)\S*|아무|어떤|새로?|다른|모든")   # 글자 칸에서 부정을 걷고 이것만 남으면 글자를 넣으라는 말이 아니다
_글자지시 = re.compile(
    r"(?:이?라고|(?:글자|문구|글씨|자막|카피)[을를이가]?)\s*(?:크게\s*|작게\s*|또렷이\s*)?(?:표시|적(?:는|어|힌|혀|고|은|기)|쓰(?:고|여|인|기)|쓴|써|띄|새[기긴겨]|인쇄|나타나)"
    r"|\b(?:it|sign|label|poster|banner|board|book|screen|text|card|badge|tag|neon|caption|title|headline|display|package|packaging|box|bottle|can(?!\s+(?:clearly\s+)?(?:read|say)\b)|logo|letters?|lettering|words?)(?:\s+(?:on|in|at|above|behind|over|near|beside|of)(?:\s+[\w']+){1,4}?)?\s+(?:that\s+|which\s+)?(?:clearly\s+)?(?:reads?|reading|says?|saying)\b"
    r"|\bwritten\b(?!\s+by\b)", re.I)


def _따옴(검사, 글):
    """→ ([따옴표 안의 글], 따옴표를 걷은 글)"""
    return [next(g for g in m.groups() if g is not None).strip() for m in 검사._따옴가사.finditer(글)], 검사._따옴가사.sub(" ", 글)


def _빈값(검사, 값):
    """none · 없음 · 무음이거나 빈 줄인가. 따옴표로 묶은 글이 있으면 빈칸이 아니다(<"오늘만 반값"> 같은 줄을 빈칸으로 넘기지 않는다)."""
    return not 값 or bool(검사._빈보이스값.match(값)) and not _따옴(검사, 값)[0]


def 지시문뽑기(검사, 글):
    """손님 편의 지시문은 인물이 할 말을 DIALOGUE 줄에만, 따옴표로 묶은 말과 말하는 초 구간으로만 적는다. 자유로운 문장에서 말을 골라내지 않으려는 자리다.
    → {발화, 발성따옴표, 따옴표글, 말지시, 탈}. 어느 갈래로 잘못 나뉘어도 승인한 글과 달라 걸리는 쪽이지 지나가는 쪽이 아니다."""
    out = dict(발화=[], 발성따옴표=[], 따옴표글=[], 탈=[]); 나머지 = []
    짧게 = lambda s: " ".join(s.split())[:60]
    for 줄 in str(글).splitlines():
        m = _대사줄.match(줄)
        if m:
            값 = m.group(1).strip()
            if _빈값(검사, 값): continue
            말들, 남 = _따옴(검사, 값)
            if not 말들 or re.sub(r"[\s,.;:/|()\[\]~–—-]+|\b(?:then|and)\b", "", _초구간.sub(" ", 남), flags=re.I):
                out["탈"].append(f"DIALOGUE 줄에는 따옴표로 묶은 말과 말하는 초 구간만 적는다 — 「{짧게(값)}」")
            out["발화"] += 말들; continue
        나머지.append(줄)
        m = _목소리줄.match(줄)
        if m:
            if not _빈값(검사, m.group(1).strip()):
                말들, 남 = _따옴(검사, m.group(1)); out["발성따옴표"] += 말들
                if _남은따옴.search(남): out["탈"].append(f"따옴표가 한 줄 안에서 닫히지 않는다 — 「{짧게(줄)}」")
            continue
        for 문장 in 검사._문장나누기(줄):
            말들, 남 = _따옴(검사, 문장)
            if _남은따옴.search(남): out["탈"].append(f"따옴표가 한 줄 안에서 닫히지 않는다 — 「{짧게(문장)}」")
            if 말들:
                간판, 밖 = [], 문장
                if not 검사._비발성줄.match(줄):
                    for g in 검사._간판따옴.finditer(문장): 간판 += _따옴(검사, g.group(0))[0]
                    밖 = 검사._간판따옴.sub(" ", 문장)
                말 = _따옴(검사, 밖)[0]
                out["따옴표글"] += 간판
                out["발성따옴표" if not 검사._비발성줄.match(줄) and 검사._지시문발성있나(밖) else "따옴표글"] += 말
            elif not _금지줄.match(줄) and not _글자칸.match(줄) and _글자지시.search(_부정.sub(" ", 남)):
                out["탈"].append(f"화면에 글자를 넣으라는 지시에 넣을 글이 따옴표로 적혀 있지 않다 — 「{짧게(문장)}」")
        m = _글자칸.match(줄)
        if m and not _따옴(검사, m.group(1))[0]:
            값 = _부정.sub(" ", m.group(1)); 값 = _빈자리말.sub(" ", 값) if 값 != m.group(1) else 값
            if re.sub(r"[\W_]+", "", 값) and not 검사._빈보이스값.match(m.group(1).strip()) and not re.search(r"시작\s*그림|start(?:ing)?\s+image|first\s+frame|@\s*이미지", 값, re.I):
                out["탈"].append(f"화면에 글자를 넣으라는 지시에 넣을 글이 따옴표로 적혀 있지 않다 — 「{짧게(줄)}」")
    out["말지시"] = bool(검사._지시문발성있나("\n".join(나머지)))
    return out


def _sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def 판글(검사, seq, 판들, 편):
    """판들: [(_순서.json의 그 판 줄, 지시문 글, 판 폴더 | None[, {파일: 지문}])] → PULSE컷표.js 판견주기에 넘길 것. 판 폴더가 None이면 아직 꾸러미가 아닌 글이라 그림은 보지 않는다.
    내기 도구는 글과 함께 그때 읽은 파일의 지문을 준다 — 여기서 다시 읽지 않아, 견준 그림이 내는 그림이다."""
    나온, 만든것 = [], {}
    for b, 글, 폴더, *본 in 판들:
        정보 = 검사.판정보(b, seq); 판 = dict(판=str(b["id"]), 컷들=정보["컷들"], 소리만=정보["소리만"], 그림없음=폴더 is None, 시작지문="", 시작글="", 재료=[], **지시문뽑기(검사, 글))
        if 폴더 is not None:
            폴더 = Path(폴더)
            이름들 = list(b["파일"] or []) if "파일" in b else sorted(n for n in 본[0] if n != "지시문.txt") if 본 else sorted(p.name for p in 폴더.iterdir() if p.is_file() and p.name != "지시문.txt")   # 크레딧내기 _판파일목록과 같다
            시작 = [n for n in 이름들 if n.startswith("1_") and n.lower().endswith(그림꼴)]
            if len(시작) > 1: 판["탈"].append(f"시작 그림이 둘이다({' · '.join(시작)}) — 손님이 승인한 그림 한 장만 둔다")
            if 시작: 판["시작지문"] = 본[0][시작[0]] if 본 else _sha(폴더 / 시작[0])
            판["재료"] = [n for n in 이름들 if n not in 시작]
            if 폴더.parent not in 만든것:
                try: 만든것[폴더.parent] = json.loads((폴더.parent / "_만든것.json").read_text(encoding="utf-8-sig"))["원천"]["시작"]
                except (OSError, ValueError, KeyError, TypeError): 만든것[폴더.parent] = {}
            기록 = 만든것[폴더.parent].get(판["판"]) if isinstance(만든것[폴더.parent], dict) else None
            if isinstance(기록, dict) and isinstance(기록.get("글"), str): 판["시작글"] = 기록["글"]
        나온.append(판)
    # 이번에 내지 않는 토막의 말은 같은 꾸러미에서, 없으면 편의 영상지시문/에서 읽는다 — 한 컷의 말을 토막 차례로 이어 승인한 줄과 견주려는 것
    낸 = {x["판"] for x in 나온}; 편글 = {}; 형제 = {}; 형제줄 = {}   # 같은 꾸러미에 이미 지어 둔 토막이 먼저다 — 실제로 굽는 글은 그쪽이고 편의 원고는 다음 판을 쓰는 중일 수 있다
    for 꾸러미 in 만든것:
        try: 줄들 = {str(x["id"]): (x, 꾸러미 / str(x["폴더"]) / "지시문.txt") for x in json.loads((꾸러미 / "_순서.json").read_text(encoding="utf-8-sig"))}
        except (OSError, ValueError, KeyError, TypeError): continue
        형제.update({이름: 자리 for 이름, (_, 자리) in 줄들.items()}); 형제줄.update({이름: x for 이름, (x, _) in 줄들.items()})
    for d in seq.get("detail") or []:
        이름 = (검사.컷표읽기().판기준이름(d["판"]) if isinstance(d.get("판"), str) and d["판"].strip() else d.get("cut")) if isinstance(d, dict) else None
        if not isinstance(이름, str) or 이름 in 낸 or 이름 in 편글: continue
        f = 형제.get(이름) or Path(편) / "영상지시문" / f"{이름}.txt"
        if f.is_file(): 편글[이름] = {"발화": 지시문뽑기(검사, f.read_text(encoding="utf-8-sig"))["발화"]}
    # 꾸러미에 있는 다른 대안 판도 넘긴다 — 몇 판만 골라 내도, 그 대안과 이어 붙인 말까지 승인한 줄이어야 한다
    대안 = []
    for 이름, x in 형제줄.items():
        if 이름 in 낸 or 이름 in 편글 or not 형제[이름].is_file(): continue
        정보 = 검사.판정보(x, seq)
        if not 정보["소리만"]: 대안.append(dict(판=이름, 컷들=정보["컷들"], 발화=지시문뽑기(검사, 형제[이름].read_text(encoding="utf-8-sig"))["발화"]))
    return {"판들": 나온, "편지시문": 편글, "다른대안": 대안}


# ───────── 대조 부르기 ─────────
def 대조(편, 낼것=None, 서버만=False, 서버없으면주의=False, 제한=150):
    """→ [(컷, 등급, 글)]. 노드가 없거나, 파일이 깨졌거나, 시간이 넘었거나, 답의 꼴이 다르면 걸림이다."""
    명령 = ["node", str(도구자리 / "PULSE컷표.js"), "대조", str(편), "--json", "--검사"] + (["--서버만"] if 서버만 else []) + (["--서버없으면주의"] if 서버없으면주의 else [])
    try:
        with tempfile.TemporaryDirectory(prefix="검사중-", dir=편, ignore_cleanup_errors=True) as 임시:   # 손님 글이라 편 폴더 안에만 잠깐 둔다
            if 낼것 is not None:
                f = Path(임시) / "낼판.json"; f.write_text(json.dumps(낼것, ensure_ascii=False), encoding="utf-8"); 명령 += ["--판", str(f)]
            r = subprocess.run(명령, capture_output=True, text=True, encoding="utf-8", timeout=제한, stdin=subprocess.DEVNULL,
                               creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        답 = json.loads(r.stdout)
        if not isinstance(답, dict) or not isinstance(답.get("항목"), list): raise ValueError("답에 항목이 없다")
        줄 = [(str(x["컷"]), x["등급"], str(x["글"])) for x in 답["항목"]]
        걸림 = any(등급 == "걸림" for _, 등급, _ in 줄)
        if 답.get("도구") != "PULSE컷표 대조" or any(등급 not in ("걸림", "주의", "알림") for _, 등급, _ in 줄) or r.returncode != (1 if 걸림 else 0):
            raise ValueError(f"답의 꼴이 다르다(끝 코드 {r.returncode})")
        if not 걸림 and 답.get("서버확인") is not True and not 서버없으면주의: raise ValueError("서버의 지금 상태를 확인했다는 표시가 없다")
        if not 걸림 and 낼것 is not None and 답.get("판확인") is not True: raise ValueError("낼 판을 견줬다는 표시가 없다")
        return 줄
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as e:
        return [("대조", "걸림", f"손님이 승인한 판과 견주지 못했다 — {e}. node tools/PULSE컷표.js 대조 \"{편}\"을 직접 돌려 까닭을 본다")]


def 검사(검사기, 컷표, seq, 판들, 서버없으면주의=False, 꾸러미들=()):
    """손님 편의 낼 판을 모두 본다 → [(컷, 등급, 글)]. 걸린 것이 없으면 「통과」 한 줄을 더해, 부른 쪽이 검사가 돌았는지 알 수 있게 한다."""
    줄 = [("표", "걸림", 글) for 글 in dict.fromkeys(글 for p in (꾸러미들 or (None,)) for 글 in 자리탈(컷표, 지시문폴더=p))]
    if 줄: return 줄   # 자리가 어긋나면 손님 글을 읽지도, 그 컷표 옆에 임시 파일을 쓰지도 않는다
    편 = Path(os.path.realpath(str(컷표))).parent
    try: 낼것 = 판글(검사기, seq, 판들, 편)
    except Exception as e:   # noqa: BLE001 — 무엇이 실패해도 통과로 끝나지 않는다
        return 줄 + [("대조", "걸림", f"낼 판의 그림과 글을 읽지 못했다 — {e}")]
    줄 += 대조(편, 낼것, 서버없으면주의=서버없으면주의)
    return 줄 if any(등급 == "걸림" for _, 등급, _ in 줄) else 줄 + [("표", "통과", "손님이 승인한 판과 같다")]


def 승인지문(컷표):
    """굳힌 손님승인.json의 지문. 없으면 빈 글 — 굽기 전 검사가 견준 승인이 내기 직전에도 그것인지 보려는 것"""
    try: return _sha(Path(os.path.realpath(str(컷표))).parent / "손님승인.json")
    except OSError: return ""


def 지금승인(컷표, 본지문=None):
    """내기 직전 — 서버의 지금 승인 · 결제 · 뒤에 나간 판만 처음부터 다시 묻는다 → 걸림 글들. 앞 판 때 받은 답을 다시 쓰지 않는다.
    본지문: 굽기 전 검사 때의 승인지문. 기다리는 사이 새로 승인받은 판을 굳혔으면 이 꾸러미는 그 판과 견준 적이 없으니 걸림이다."""
    if not 컷표: return 자리탈(컷표)
    줄 = [f"{컷}: {글}" for 컷, 등급, 글 in 대조(Path(os.path.realpath(str(컷표))).parent, 서버만=True) if 등급 == "걸림"]
    if 본지문 is not None and 승인지문(컷표) != 본지문: 줄.append("판: 굽기 전 검사 뒤에 손님승인.json이 바뀌었다 — 꾸러미를 새로 승인한 판과 다시 견준 뒤 낸다")
    return 줄
