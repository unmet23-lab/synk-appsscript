# 지시문 검수 판 — 굽기 전에 영상 지시문을 판마다 다른 눈(.claude/agents/video-prompt-review.md 또는 타사 구독 눈)이 보게 판을 짓고, 그 판정을 결과로 적는다(2026-11-25).
# 왜: 유호님 11-25 「지시문도 자체 검수자가 있어야할것같아 … 지시문 검수자의 역할이 정말 클거라고 생각해. 그래야 영상만들때 토큰을 낭비하지않을테니까」.
#   받은 뒤 · 마감에서 다시 구운 까닭의 절반은 굽기 전에 지시문 글에서 이미 보였다. 뜻을 읽어야 보이는 자리라 기계 검사는 못 잡았다.
#   잣대는 docs/마케팅/제작양식/영상양식/지시문_흠표.md(지1~ — 컨셉과 상관없이 모든 편). 설계: docs/마케팅/제작양식/영상양식/지시문검수_설계_20261125.md
#
#   python -I -X utf8 tools/지시문검수판.py 판 <편 폴더> [--작성자 <claude|gemini|gpt|gemini,gpt>] [--판 C3,C5] [--꾸러미 <폴더>] [--출력 <폴더>]
#       → <편>/검수/지시문검수_<YYYYMMDD-HHmm>/판.json — 판마다 지시문 · 지문 · 그림 지문 · 컷표 줄 · 앞뒤 컷 · 기계 검사 줄
#   python -I -X utf8 tools/지시문검수판.py 적기 <출력 폴더>
#       → 검수자가 쓴 <출력>/판정.json을 판.json과 대 보고 <출력>/결과.json을 쓴다. 끝 코드 0 모두 그대로 · 2 고침 · 나눔 · 시험 먼저가 하나라도 · 1 판정.json을 고친다
#   python -I -X utf8 tools/지시문검수판.py 검수 <편 폴더> [--작성자 <claude|gemini|gpt|gemini,gpt>] [--눈 <gpt|claude>] [--판 C3,C5] [--꾸러미 <폴더>] [--출력 <폴더>] [--API크레딧안씀]
#       → 타사 세션에서 굽기 전 지시문 검수를 바로 부른다. 같은 회사 자기 검수는 거절하며 그림 20장 이내 묶음으로 나눠 모든 판의 그림을 다 보고 판정.json과 결과.json까지 쓴다(끝 코드 0 그대로 · 2 고침 등 · 1 판정 꼴 오류 · 3 구독 한도 막힘 · 4 호출 실패 · 시간 초과).
#         구독 계정이 모두 한도면 무료 API 크레딧으로 잇는다(--API크레딧안씀이면 잇지 않고 끝 코드 3).
#
# 내기 도구(크레딧내기 · 드리미나내기)와 컷연속성검사.py --지시문검수가 결과.json을 읽는다(컷연속성검사.지시문검수결과검사).
# 판정.json 꼴: {"검수자": {"모델": "claude-fable-5-2"}, "판": {"C3": {"판정": "고침", "흠": ["지7"],
#                "고칠것": [{"흠": "지7", "무엇": "…", "고칠문장": "…"}], "새흠": [{"무엇": "표에 없는 흠", "고칠문장": "…"}]},
#                "C4": {"판정": "그대로", "흠": [], "고칠것": []}}}   「새흠」은 없어도 된다
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import 컷연속성검사 as 검사  # noqa: E402
from 컨셉주전 import 컨셉배정

뿌리 = Path(__file__).resolve().parent.parent
틀 = 뿌리 / "docs" / "마케팅" / "제작양식" / "영상양식" / "지시문_흠표.md"
지시문틀경로 = 뿌리 / "docs" / "마케팅" / "제작양식" / "영상양식" / "지시문_틀.md"
컨셉팩폴더 = 뿌리 / "docs" / "마케팅" / "제작양식" / "영상양식" / "컨셉팩"
컨셉주전경로 = 뿌리 / "docs" / "마케팅" / "제작양식" / "영상양식" / "컨셉주전.json"
판정들 = ("그대로", "고침", "나눔", "시험 먼저")
컷칸 = ("cut", "in", "out", "장면", "인물", "실내", "구도", "앵글", "카메라", "연기", "소품", "소품행동", "둘레", "넘어옴", "감정자리", "타당성", "소리", "line")
묶음그림한도 = 20
단일판그림한도 = 20
묶음판한도 = 8
타사검수부터 = "20261201"
컨셉이름꼴 = re.compile(r"^[\w가-힣]{1,20}$")


def 회사들뽑기(값):
    return 검사._회사들찾기(값)


def 회사정규화(이름):
    return 검사._단일회사(이름)


@contextmanager
def 출력잠금(출력폴더, 이미잠금=False, 한계초=30.0):
    if 이미잠금:
        yield
        return
    잠금경로 = Path(출력폴더) / ".검수.lock"
    잠금경로.parent.mkdir(parents=True, exist_ok=True)
    파일 = open(잠금경로, "a+b")
    잠김 = False
    마감 = time.monotonic() + 한계초
    try:
        파일.seek(0, os.SEEK_END)
        if 파일.tell() == 0:
            파일.write(b"0")
            파일.flush()
        while True:
            try:
                if os.name == "nt":
                    import msvcrt
                    파일.seek(0)
                    msvcrt.locking(파일.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(파일.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                잠김 = True
                break
            except OSError:
                if time.monotonic() >= 마감:
                    raise SystemExit(f"출력 폴더 잠금을 {int(한계초)}초 동안 얻지 못했다: {잠금경로}")
                time.sleep(0.05)
        yield
    finally:
        if 잠김:
            try:
                if os.name == "nt":
                    import msvcrt
                    파일.seek(0)
                    msvcrt.locking(파일.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(파일.fileno(), fcntl.LOCK_UN)
            except OSError:
                pass
        try:
            파일.close()
        except OSError:
            pass


def 명시작성파싱(값):
    if 값 is None:
        return set()
    조각들 = [x.strip() for x in (값 if isinstance(값, list) else str(값).split(",")) if str(x).strip()]
    if not 조각들:
        raise SystemExit(f"--작성자는 claude · gemini · gpt 가운데 하나이거나 공동 주전 목록이다(받은 값: {값})")
    결과 = set()
    for 조각 in 조각들:
        c = 회사정규화(조각)
        if not c:
            raise SystemExit(f"--작성자는 claude · gemini · gpt 가운데 하나다(받은 값: {값})")
        결과.add(c)
    return 결과


def 컷표원천작성(seq):
    편칸 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    out = set()
    for k in ("지시문작성자", "전반주전"):
        raw = 편칸.get(k)
        if raw is not None and str(raw).strip():
            뽑음 = 회사들뽑기(raw)
            if not 뽑음:
                raise SystemExit(f"컷표 편.{k}({raw})에서 작성 회사를 판별할 수 없다 — claude · gemini · gpt로 적는다")
            out |= 뽑음
    return out


def 컨셉사전작성정보(seq, 날):
    컨셉 = str(seq.get("컨셉") or "").strip()
    if not 컨셉 or not 컨셉주전경로.is_file():
        return set(), False
    try:
        사전 = json.loads(컨셉주전경로.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set(), False
    항목 = 컨셉배정(사전, 컨셉, 날)
    지시문주전 = 항목.get("지시문주전")
    후보 = {회사정규화(x) for x in 지시문주전 if 회사정규화(x)} if isinstance(지시문주전, list) else 회사들뽑기(항목.get("전반전"))
    공동 = len(후보) > 1 and ("공동" in str(항목.get("방식") or ""))
    return 후보, 공동


def 편작성회사들추론(seq, 편, 명시작성자=None, 필수=True):
    명시 = 명시작성파싱(명시작성자)
    표작성 = 컷표원천작성(seq)
    날 = 검사.편날짜(seq, 편)
    배정대상 = not 날 or 날 >= 타사검수부터
    사전주전, 공동 = 컨셉사전작성정보(seq, 날) if 배정대상 else (set(), False)
    허용공동 = 사전주전 if (공동 and 표작성 and 표작성.issubset(사전주전)) else 표작성
    if 표작성 and 명시 and not 명시.issubset(허용공동):
        raise SystemExit(
            f"컷표에 적힌 작성 회사({', '.join(sorted(표작성))})와 --작성자({', '.join(sorted(명시))})가 다르다 — "
            "컷표 편.지시문작성자를 먼저 맞추거나 맞는 작성자를 준다"
        )
    현재 = 표작성 | 명시
    if 배정대상:
        if 공동:
            if not 현재 or 현재.issubset(사전주전):
                현재 = set(사전주전)
            elif not 표작성:
                raise SystemExit(
                    f"공동 주전 컨셉({seq.get('컨셉')})의 지시문 작성 회사는 {', '.join(sorted(사전주전))}이다(받은 값: {', '.join(sorted(현재))})"
                )
        elif not 현재:
            if len(사전주전) == 1:
                현재 = set(사전주전)
            elif 필수 and 날:
                raise SystemExit(
                    "12-01 이후 편은 지시문 작성 회사를 기록해 타사 눈과 대조한다 — "
                    "--작성자 <claude|gemini|gpt>를 주거나 컷표 편.지시문작성자에 적는다"
                )
    return sorted(현재)


def 흠표(경로=틀):
    글 = Path(경로).read_text(encoding="utf-8")
    return {m.group(1): m.group(2).strip() for m in re.finditer(r"^\|\s*(지\d+)\s*\|([^|]*)\|", 글, re.M)}


def 그림목록해석(편, d, 칸):
    k = 검사.컷표읽기()
    결과 = []
    for 글 in k.그림글들(d, 칸):
        p = k.그림경로(글, 편)
        if p is None:
            continue
        실재 = p.is_file()
        항목 = {"경로": str(p), "있음": 실재}
        if 실재:
            지문 = k.파일지문(p)
            if 지문:
                항목["지문"] = 지문
        결과.append(항목)
    return 결과


def 컷줄(편, d):
    if not d:
        return None
    out = {k: d[k] for k in 컷칸 if k in d}
    시작들 = 그림목록해석(편, d, "시작그림")
    끝들 = 그림목록해석(편, d, "끝그림")
    out["시작그림"] = 시작들[0] if 시작들 else None
    out["끝그림"] = 끝들[0] if 끝들 else None
    if len(시작들) > 1:
        out["시작그림들"] = 시작들
    if len(끝들) > 1:
        out["끝그림들"] = 끝들
    return out


def 판그림지문사전(편, seq, 컷들):
    return 검사.판그림슬롯지문사전(편, seq, 컷들)


def 자동출력폴더만들기(편):
    검수상위 = Path(편).resolve() / "검수"
    검수상위.mkdir(parents=True, exist_ok=True)
    이름 = "지시문검수_" + datetime.datetime.now().strftime("%Y%m%d-%H%M")
    후보 = 검수상위 / 이름
    n = 2
    while True:
        try:
            후보.mkdir(exist_ok=False)
            return 후보
        except FileExistsError:
            후보 = 검수상위 / f"{이름}-{n}"
            n += 1


def 판짓기(편, 고름=None, 꾸러미=None, 출력=None, 작성자=None, _이미잠금=False):
    편 = Path(편).resolve()
    표경로 = 편 / "컷표.json"
    if not 표경로.is_file():
        raise SystemExit(f"컷표가 없다: {표경로}")
    출력폴더 = Path(출력).resolve() if 출력 else 자동출력폴더만들기(편)
    출력폴더.mkdir(parents=True, exist_ok=True)
    with 출력잠금(출력폴더, 이미잠금=_이미잠금):
        seq = 검사.장면실내채움(json.loads(표경로.read_text(encoding="utf-8-sig")))
        if not 검사.틀둘(seq):
            raise SystemExit("틀 2 컷표가 아니다 — 지시문 검수는 틀 2 컷표에 이어진 판만 본다")
        작성회사들 = 편작성회사들추론(seq, 편, 작성자)
        표작성원천 = sorted(컷표원천작성(seq))
        편날짜값 = 검사.편날짜(seq, 편)
        꾸 = Path(꾸러미).resolve() if 꾸러미 else 편 / "꾸러미"
        if not (꾸 / "_순서.json").is_file():
            raise SystemExit(f"꾸러미가 없다: {꾸} — tools/꾸러미만들기.py <편> --실행으로 먼저 짓는다")
        흠 = 흠표()
        if not 흠:
            raise SystemExit(f"지시문 흠 표(| 지1 | …)가 없다: {틀}")
        판들 = 검사.지시문판들([꾸])
        if 고름:
            없는 = set(고름) - {p["id"] for p in 판들}
            if 없는:
                raise SystemExit(f"꾸러미에 없는 판: {' · '.join(sorted(없는))}")
        r = 검사.결과()
        검사.지시문항목(seq, r, [꾸], 폴더=편)
        기계 = {}
        for x in r.항목들:
            if x["등급"] in ("걸림", "확인", "주의"):
                기계.setdefault(str(x["컷"]), []).append([x["등급"], x["글"]])
        det = [d for d in seq.get("detail") or [] if isinstance(d, dict)]
        차례 = [d.get("cut") for d in det]
        인물표, 장면표, 소품표 = (seq.get(k) if isinstance(seq.get(k), dict) else {} for k in ("인물", "장면", "소품"))
        판목록, 건너뜀 = [], []
        for p in 판들:
            if 고름 and p["id"] not in 고름:
                continue
            정보 = 검사.판정보(p["판"], seq)
            if 정보["소리만"] or 정보["프리비즈"]:
                건너뜀.append({"id": p["id"], "까닭": "소리만 쓰는 판" if 정보["소리만"] else "프리비즈 판"})
                continue
            컷들 = [c for c in 정보["컷들"] if c in 차례]
            if not 컷들:
                건너뜀.append({"id": p["id"], "까닭": "컷표에 없는 판 — 기계 검사가 걸림으로 막는다"})
                continue
            행 = [d for d in det if d.get("cut") in 컷들]
            처음, 끝 = 차례.index(컷들[0]), 차례.index(컷들[-1])
            사람 = [n for n in (정보["인물"] or []) if isinstance(n, str)]
            소품이름 = list(dict.fromkeys(k for d in 행 if isinstance(d.get("소품"), dict) for k in d["소품"]))
            판목록.append({
                "id": p["id"], "컷들": 컷들, "지시문파일": str(p["파일"]), "지문": 검사.지시문지문(p["글"]), "지시문": p["글"],
                "그림지문": 판그림지문사전(편, seq, 컷들),
                "길이": p["판"].get("길이"), "소리": p["판"].get("소리"), "인물": 사람,
                "인물표": {n: 인물표[n] for n in 사람 if n in 인물표},
                "장면표": {k: 장면표[k] for k in dict.fromkeys(d.get("장면") for d in 행) if isinstance(k, str) and k in 장면표},
                "소품표": {k: 소품표[k] for k in 소품이름 if k in 소품표},
                "컷표": [컷줄(편, d) for d in 행],
                "앞컷": 컷줄(편, det[처음 - 1]) if 처음 > 0 else None,
                "뒤컷": 컷줄(편, det[끝 + 1]) if 끝 + 1 < len(det) else None,
                "기계": 기계.get(p["id"], []),
            })
        if not 판목록:
            raise SystemExit("검수할 판이 없다 — " + (" · ".join(f"{x['id']}({x['까닭']})" for x in 건너뜀) or "꾸러미가 비었다"))
        판 = {
            "판본": 2,
            "편": str(편), "컷표": str(표경로), "꾸러미": str(꾸), "컨셉": seq.get("컨셉"),
            "편날짜": 편날짜값, "컷표작성원천": 표작성원천, "명시작성자있음": 작성자 is not None,
            "때": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
            **({"작성자": ",".join(작성회사들), "작성자들": 작성회사들} if 작성회사들 else {}),
            "흠표": str(틀), "흠": 흠, "판": 판목록, "건너뜀": 건너뜀,
        }
        임시판 = 출력폴더 / f"판.json.{os.getpid()}.tmp"
        임시판.write_text(json.dumps(판, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(임시판, 출력폴더 / "판.json")
        print(f"지시문 검수 판: 판 {len(판목록)}개" + (f" · 건너뜀 {len(건너뜀)}({' · '.join(x['id'] for x in 건너뜀)})" if 건너뜀 else "") + f" → {출력폴더 / '판.json'}")
        print(f"다음: 검수자가 {출력폴더 / '판정.json'}을 쓰고 python -I -X utf8 tools/지시문검수판.py 적기 \"{출력폴더}\"")
        return 출력폴더


def 현재그림지문맞나(판데이터, p):
    기대 = p.get("그림지문")
    if not isinstance(기대, dict):
        return True
    편폴더 = Path(판데이터.get("편") or "")
    표경로 = Path(판데이터.get("컷표") or "")
    기대정규 = {}
    for 슬롯키, 값 in 기대.items():
        조각 = str(슬롯키).split("\t", 4)
        if len(조각) != 5:
            return False
        정규경로 = 검사.그림지문열쇠(편폴더, 조각[4]) if 편폴더.exists() else 조각[4]
        기대정규[f"{조각[0]}\t{조각[1]}\t{조각[2]}\t{조각[3]}\t{정규경로}"] = 값
    if 표경로.is_file() and 편폴더.is_dir():
        try:
            seq = 검사.장면실내채움(json.loads(표경로.read_text(encoding="utf-8-sig")))
            return 판그림지문사전(편폴더, seq, p.get("컷들") or []) == 기대정규
        except (OSError, ValueError):
            return False
    k = 검사.컷표읽기()
    for 열쇠, 해시값 in 기대정규.items():
        경로글 = 열쇠.split("\t", 4)[4]
        q = Path(경로글)
        if not q.is_absolute() and 편폴더.exists():
            q = (편폴더 / q).resolve()
        지금해시 = k.파일지문(q) if q.is_file() else None
        if 지금해시 != 해시값:
            return False
    return True


def 상위모델들뽑기(검수자):
    토큰들 = []
    if isinstance(검수자, dict):
        모델들칸 = 검수자.get("모델들")
        if isinstance(모델들칸, list):
            토큰들.extend(str(m).strip() for m in 모델들칸 if str(m).strip())
        모델글 = str(검수자.get("모델") or "").strip()
        if 모델글:
            토큰들.extend(s.strip() for s in 모델글.split(",") if s.strip())
    return list(dict.fromkeys(토큰들))


def 모델토큰들뽑기(검수자, 받은판):
    토큰들 = 상위모델들뽑기(검수자)
    if isinstance(받은판, dict):
        for x in 받은판.values():
            if isinstance(x, dict) and str(x.get("모델") or "").strip():
                토큰들.append(str(x["모델"]).strip())
    return list(dict.fromkeys(토큰들))


def 적기(출력, _이미잠금=False):
    출력 = Path(출력).resolve()
    with 출력잠금(출력, 이미잠금=_이미잠금):
        판원문 = (출력 / "판.json").read_text(encoding="utf-8")
        판 = json.loads(판원문)
        판해시 = hashlib.sha256(판원문.encode("utf-8")).hexdigest()[:16]
        try:
            받음 = json.loads((출력 / "판정.json").read_text(encoding="utf-8-sig"))
        except FileNotFoundError:
            print(f"판정.json이 없다: {출력 / '판정.json'}")
            return 1
        except ValueError as e:
            print(f"판정.json을 JSON으로 읽지 못했다: {e}")
            return 1
        흠 = set(판.get("흠") or {})
        틀림 = []
        받은판 = 받음.get("판") if isinstance(받음, dict) else None
        검수자 = dict(받음.get("검수자")) if isinstance(받음, dict) and isinstance(받음.get("검수자"), dict) else {}
        상위모델들 = 상위모델들뽑기(검수자)
        모델목록 = 모델토큰들뽑기(검수자, 받은판)

        판날짜 = 판.get("편날짜")
        현재seq = None
        표경로 = Path(판.get("컷표") or "")
        편경로 = Path(판.get("편") or "")
        if 표경로.is_file() and 편경로.exists():
            try:
                현재seq = json.loads(표경로.read_text(encoding="utf-8-sig"))
                판날짜 = 검사.편날짜(현재seq, 편경로)
            except (OSError, ValueError):
                현재seq = None

        그림지문모두유효 = bool(판.get("판")) and all(
            isinstance(p.get("그림지문"), dict) and all(len(str(k).split("\t", 4)) == 5 for k in p["그림지문"])
            for p in 판["판"]
        )
        if not 그림지문모두유효 and 판날짜 and 판날짜 >= 타사검수부터:
            틀림.append("12-01 이후 편은 슬롯별 그림 지문이 담긴 새 판.json이 필요하다 — 판을 다시 만든다(tools/지시문검수판.py 판 <편>)")

        if not 모델목록:
            틀림.append("「검수자」.「모델」에 판정한 모델 id를 적는다")
        else:
            판작성 = set(회사들뽑기(판.get("작성자들") or 판.get("작성자")))
            if 현재seq is not None:
                try:
                    지금표원천 = 컷표원천작성(현재seq)
                except SystemExit as e:
                    틀림.append(str(e))
                    지금표원천 = set()
                예전표원천 = set(회사들뽑기(판.get("컷표작성원천"))) if "컷표작성원천" in 판 else None
                컨셉바뀜 = ("컨셉" in 판) and (현재seq.get("컨셉") != 판.get("컨셉"))
                날짜바뀜 = ("편날짜" in 판) and (판날짜 != 판.get("편날짜"))
                원천바뀜 = (예전표원천 is not None and 지금표원천 != 예전표원천) or (지금표원천 and not 지금표원천.issubset(판작성))
                사전추론바뀜 = False
                if not 판.get("명시작성자있음") and 편경로.is_dir():
                    try:
                        지금추론 = set(편작성회사들추론(현재seq, 편경로, 필수=False))
                        if 지금추론 and 지금추론 != 판작성:
                            사전추론바뀜 = True
                    except SystemExit:
                        사전추론바뀜 = True
                if 컨셉바뀜 or 날짜바뀜 or 원천바뀜 or 사전추론바뀜:
                    틀림.append("판을 만든 뒤 컷표나 컨셉 주전 배정이 바뀌었다 — 판을 다시 만든다(tools/지시문검수판.py 판 <편>)")
            판정작성원시 = None
            if 검수자.get("작성자들") is not None:
                판정작성원시 = 검수자.get("작성자들")
            elif 검수자.get("작성자") is not None:
                판정작성원시 = 검수자.get("작성자")
            판정작성 = 회사들뽑기(판정작성원시) if 판정작성원시 is not None else set()
            if 판작성 and 판정작성원시 is not None and 판정작성 != 판작성:
                틀림.append(
                    f"판.json의 작성자({', '.join(sorted(판작성))})와 판정.json의 작성자({판정작성원시})가 다르다 — "
                    "판정.json이 판.json의 작성자를 덮어쓸 수 없다"
                )
            유효작성 = 판작성 if 판작성 else 판정작성
            검수필요 = bool(판작성) or (판정작성원시 is not None) or bool(판날짜 and 판날짜 >= 타사검수부터)
            if 검수필요:
                if not 유효작성:
                    틀림.append(f"지시문 작성 회사를 확인할 수 없다(「작성자」는 claude · gemini · gpt 가운데 하나다 — 「{판정작성원시 or 판.get('작성자')}」)")
                else:
                    for m in 모델목록:
                        검수회사 = 회사정규화(m)
                        if not 검수회사:
                            틀림.append(f"「검수자」.「모델」({m})의 회사를 판별할 수 없다 — claude · gemini · gpt 모델 id를 적는다")
                        elif 검수회사 in 유효작성:
                            틀림.append(f"같은 회사 모델({m})로 {', '.join(sorted(유효작성))} 작성 지시문을 자기 검수할 수 없다 — 타사 눈을 쓴다")
            if 유효작성:
                검수자["작성자들"] = sorted(유효작성)
                검수자["작성자"] = ",".join(sorted(유효작성))
            if not 검수자.get("모델") and 모델목록:
                검수자["모델"] = ", ".join(모델목록)
                검수자["모델들"] = 모델목록
        if not isinstance(받은판, dict):
            틀림.append("판정.json에 「판」 표가 없다")
            받은판 = {}
        결과판 = {}
        for p in 판["판"]:
            이름 = p["id"]
            x = 받은판.get(이름)
            if not isinstance(x, dict):
                틀림.append(f"{이름}: 판정이 없다")
                continue
            판개별모델 = str(x.get("모델") or "").strip()
            if len(상위모델들) != 1 and not 판개별모델:
                틀림.append(f"{이름}: 판정한 단일 모델 id가 없다(상위 모델이 비었거나 여럿이면 판마다 단일 「모델」을 적는다)")
            elif 판개별모델 and not 회사정규화(판개별모델):
                틀림.append(f"{이름}: 판별 모델({판개별모델})의 회사를 판별할 수 없다")
            g = x.get("판정")
            hs = x.get("흠") if isinstance(x.get("흠"), list) else None
            고칠 = x.get("고칠것") if isinstance(x.get("고칠것"), list) else None
            새흠 = x.get("새흠", []) if isinstance(x.get("새흠", []), list) else None
            if g not in 판정들:
                틀림.append(f"{이름}: 판정은 {' · '.join(판정들)} 가운데 하나다 — 「{g}」")
                continue
            if hs is None or 고칠 is None or 새흠 is None:
                틀림.append(f"{이름}: 「흠」 · 「고칠것」 · 「새흠」은 목록이다(없으면 [])")
                continue
            모름 = [h for h in hs if h not in 흠]
            if 모름:
                틀림.append(f"{이름}: 흠은 지시문 흠 표의 번({' · '.join(sorted(흠, key=lambda s: int(s[1:])))})으로 적는다 — 모르는 번 {모름}")
            if g == "그대로":
                if hs or 고칠 or 새흠:
                    틀림.append(f"{이름}: 「그대로」인데 흠이나 고칠 것이 있다 — 고칠 것이 있으면 「고침」이다")
            else:
                if not (hs or 새흠):
                    틀림.append(f"{이름}: 「{g}」는 걸린 흠의 번을 적는다(표에 없는 흠이면 「새흠」에)")
                줄 = 고칠 + 새흠
                나쁜 = [c for c in 줄 if not (isinstance(c, dict) and str(c.get("무엇") or "").strip() and (g != "고침" or str(c.get("고칠문장") or "").strip()))]
                if not 줄 or 나쁜:
                    틀림.append(f"{이름}: 「{g}」는 고칠것 · 새흠마다 「무엇」을 적고, 「고침」은 「고칠문장」(넣거나 바꿀 문장 그대로)까지 적는다")
            f = Path(p["지시문파일"])
            if 검사.지시문지문(f.read_text(encoding="utf-8") if f.is_file() else "") != p["지문"]:
                틀림.append(f"{이름}: 판을 만든 뒤 지시문이 바뀌었다 — 판을 다시 만든다(tools/지시문검수판.py 판 <편> --판 {이름})")
            if not 현재그림지문맞나(판, p):
                틀림.append(f"{이름}: 판을 만든 뒤 시작 · 끝 그림이 바뀌었다 — 판을 다시 만든다(tools/지시문검수판.py 판 <편> --판 {이름})")
            판최종모델 = 판개별모델 or (상위모델들[0] if len(상위모델들) == 1 else "")
            결과판[이름] = {
                "컷들": p["컷들"], "지문": p["지문"], "판정": g, "흠": hs, "고칠것": 고칠,
                **({"모델": 판최종모델} if 판최종모델 else {}),
                **({"그림지문": p["그림지문"]} if isinstance(p.get("그림지문"), dict) else {}),
                **({"새흠": 새흠} if 새흠 else {}), **({"메모": x["메모"]} if x.get("메모") else {}),
            }
        남은 = sorted(set(받은판) - {p["id"] for p in 판["판"]})
        if 남은:
            틀림.append(f"판.json에 없는 판의 판정: {' · '.join(남은)}")
        if 틀림:
            print("판정.json을 고친다:")
            for t in 틀림:
                print(f"  ✗ {t}")
            return 1
        셈 = Counter(x["판정"] for x in 결과판.values())
        새흠수 = sum(len(x.get("새흠") or []) for x in 결과판.values())
        결과경로 = 출력 / "결과.json"
        결과판본 = 2 if 그림지문모두유효 else 1
        결과 = {
            "판본": 결과판본, "판해시": 판해시,
            "때": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
            "편": 판["편"], "컷표": 판["컷표"], "꾸러미": 판["꾸러미"],
            "검수자": 검수자, "판": 결과판, "건너뜀": 판.get("건너뜀") or [],
            "요약": {**dict(셈), **({"새흠": 새흠수} if 새흠수 else {})},
        }
        임시결과 = 출력 / f"결과.json.{os.getpid()}.tmp"
        임시결과.write_text(json.dumps(결과, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(임시결과, 결과경로)
        if any(not 현재그림지문맞나(판, p) for p in 판["판"]):
            결과경로.unlink(missing_ok=True)
            print("판정.json을 고친다:\n  ✗ 결과를 쓰는 사이 시작 · 끝 그림이 바뀌었다 — 판을 다시 만든다")
            return 1
        print(f"지시문 검수 결과 — {' · '.join(f'{k} {셈[k]}' for k in 판정들 if 셈[k])} → {결과경로}")
        for 이름, x in 결과판.items():
            if x["판정"] == "그대로":
                continue
            for c in x["고칠것"] + (x.get("새흠") or []):
                print(f"  {이름} {x['판정']} [{c.get('흠') or ('표에 없음' if c in (x.get('새흠') or []) else ' · '.join(x['흠']))}] {str(c.get('무엇'))[:90]}" + (f" → {str(c.get('고칠문장'))[:120]}" if c.get("고칠문장") else ""))
        if 새흠수:
            print(f"표에 없는 흠 {새흠수}개 — 주 세션이 docs/마케팅/제작양식/영상양식/지시문_흠표.md에 줄을 더할지 정한다")
        return 0 if set(셈) == {"그대로"} else 2


def 컷줄그림칸들(줄, 칸):
    if not isinstance(줄, dict):
        return []
    다중 = 줄.get(f"{칸}들")
    if isinstance(다중, list):
        return [x for x in 다중 if isinstance(x, dict)]
    단일 = 줄.get(칸)
    return [단일] if isinstance(단일, dict) else []


def 단일판그림모으기(p, 편폴더=None):
    목록, 자리, 기대 = [], {}, {}
    kio = 검사.컷표읽기()

    def 넣기(그림칸, 설명):
        if not (isinstance(그림칸, dict) and 그림칸.get("있음") and 그림칸.get("경로")):
            return
        경로 = str(Path(그림칸["경로"]).resolve())
        if not Path(경로).is_file():
            raise ValueError(f"{p.get('id')}: 검수할 그림 파일이 사라졌다 — {경로}")
        if 경로 in 자리:
            자리[경로].append(설명)
            return
        자리[경로] = [설명]
        기대[경로] = 그림칸.get("지문") or kio.파일지문(Path(경로))
        목록.append(경로)

    pid = p.get("id")
    앞 = p.get("앞컷")
    if isinstance(앞, dict):
        앞끝 = [x for x in 컷줄그림칸들(앞, "끝그림") if x.get("있음")]
        앞칸들 = 앞끝 if 앞끝 else 컷줄그림칸들(앞, "시작그림")
        for x in 앞칸들:
            넣기(x, f"{pid} 앞컷({앞.get('cut')})")
    for d in p.get("컷표") or []:
        if not isinstance(d, dict):
            continue
        for x in 컷줄그림칸들(d, "시작그림"):
            넣기(x, f"{pid}/{d.get('cut')} 시작그림")
        for x in 컷줄그림칸들(d, "끝그림"):
            넣기(x, f"{pid}/{d.get('cut')} 끝그림")
    뒤 = p.get("뒤컷")
    if isinstance(뒤, dict):
        for x in 컷줄그림칸들(뒤, "시작그림"):
            넣기(x, f"{pid} 뒤컷({뒤.get('cut')}) 시작그림")
    return [(경로, ", ".join(자리[경로]), 기대.get(경로)) for 경로 in 목록]


def 판묶음나누기(판목록, 편폴더=None):
    묶음들 = []
    현재판, 현재경로, 현재설명, 현재지문 = [], [], {}, {}
    for p in 판목록:
        판그림 = 단일판그림모으기(p, 편폴더=편폴더)
        if len(판그림) > 단일판그림한도:
            raise ValueError(f"{p.get('id')}: 한 판에 붙은 그림이 {len(판그림)}장이라 상한({단일판그림한도}장)을 넘는다 — 판을 나눠 검수한다")
        새경로수 = len(set(현재경로) | {경로 for 경로, _, _ in 판그림})
        if 현재판 and (새경로수 > 묶음그림한도 or len(현재판) >= 묶음판한도):
            묶음들.append((현재판, [(경로, ", ".join(현재설명[경로]), 현재지문.get(경로)) for 경로 in 현재경로]))
            현재판, 현재경로, 현재설명, 현재지문 = [], [], {}, {}
        현재판.append(p)
        for 경로, 설명, 지문 in 판그림:
            if 경로 not in 현재설명:
                현재경로.append(경로)
                현재설명[경로] = [설명]
                현재지문[경로] = 지문
            else:
                현재설명[경로].append(설명)
    if 현재판:
        묶음들.append((현재판, [(경로, ", ".join(현재설명[경로]), 현재지문.get(경로)) for 경로 in 현재경로]))
    return 묶음들


def 그림변조확인(그림목록):
    k = 검사.컷표읽기()
    for 경로, _, 기대지문 in 그림목록:
        if not 기대지문:
            continue
        지금 = k.파일지문(Path(경로))
        if 지금 != 기대지문:
            return f"검수 중 그림이 바뀌었다: {경로}"
    return None


def json꺼내기(글):
    글 = str(글 or "").strip()
    if not 글:
        return None
    후보들 = [m.group(1).strip() for m in re.finditer(r"```(?:json)?\s*([\s\S]*?)```", 글, re.I)] + [글]
    해석기 = json.JSONDecoder()
    첫객체 = None
    for 후보 in 후보들:
        for m in re.finditer(r"\{", 후보):
            try:
                obj, _ = 해석기.raw_decode(후보[m.start():])
            except ValueError:
                continue
            if isinstance(obj, dict):
                if isinstance(obj.get("판"), dict):
                    return obj
                if 첫객체 is None:
                    첫객체 = obj
    return 첫객체


def 안전한컨셉팩읽기(컨셉):
    컨셉 = str(컨셉 or "").strip()
    if not 컨셉 or not 컨셉이름꼴.fullmatch(컨셉):
        return None
    기준폴더 = 컨셉팩폴더.resolve()
    팩경로 = (기준폴더 / f"{컨셉}.json").resolve()
    if 팩경로.parent != 기준폴더 or not 팩경로.is_file():
        return None
    try:
        return json.loads(팩경로.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


_절대경로식 = re.compile(r"(?:\\\\[^\r\n\"'`)\],]+|[A-Za-z]:[\\/][^\r\n\"'`)\],]+|/(?:Users|home|tmp|var|private|mnt)/[^\s\"'`)\],]+)")


def _경로마스킹(글, 편문자열=""):
    s = str(글 or "")
    if not s:
        return s
    if 편문자열:
        for 후보 in (편문자열, 편문자열.replace("\\", "/")):
            if 후보:
                s = s.replace(후보, "<편>")
    홈 = str(Path.home())
    for 후보 in (홈, 홈.replace("\\", "/")):
        if 후보:
            s = s.replace(후보, "~")
    return _절대경로식.sub(lambda m: Path(m.group(0).replace("\\", "/")).name or "<경로>", s)


def _질문용그림칸(칸):
    if not isinstance(칸, dict):
        return 칸
    파일명 = Path(str(칸.get("경로") or "")).name if 칸.get("경로") else None
    return {**({"파일": 파일명} if 파일명 else {}), "있음": bool(칸.get("있음"))}


def _질문용컷줄(줄, 편문자열=""):
    if not isinstance(줄, dict):
        return 줄
    사본 = {}
    for k, v in 줄.items():
        if k in ("시작그림", "끝그림"):
            사본[k] = _질문용그림칸(v)
        elif k in ("시작그림들", "끝그림들") and isinstance(v, list):
            사본[k] = [_질문용그림칸(x) for x in v]
        elif isinstance(v, str):
            사본[k] = _경로마스킹(v, 편문자열)
        else:
            사본[k] = v
    return 사본


def 검수질문(판, 그림표시, 작성표시, 모델표시):
    흠원문 = 틀.read_text(encoding="utf-8") if 틀.is_file() else ""
    틀원문 = ""
    if 지시문틀경로.is_file():
        전체 = 지시문틀경로.read_text(encoding="utf-8")
        자리 = 전체.find("## 영상 지시문")
        틀원문 = 전체[자리:] if 자리 >= 0 else 전체
    팩줄 = ""
    컨셉 = str(판.get("컨셉") or "").strip()
    팩 = 안전한컨셉팩읽기(컨셉)
    if isinstance(팩, dict):
        발췌 = {k: 팩[k] for k in ("컨셉", "이기는것", "촬영", "캐스팅") if k in 팩}
        팩줄 = f"\n\n## 이 편의 컨셉 팩 발췌 ({컨셉})\n```json\n{json.dumps(발췌, ensure_ascii=False, indent=1)}\n```"
    편문자열 = str(판.get("편") or "")
    판요약 = []
    for p in 판.get("판") or []:
        사본 = {k: v for k, v in p.items() if k not in ("지시문파일", "그림지문")}
        if isinstance(사본.get("컷표"), list):
            사본["컷표"] = [_질문용컷줄(d, 편문자열) for d in 사본["컷표"]]
        if "앞컷" in 사본:
            사본["앞컷"] = _질문용컷줄(사본["앞컷"], 편문자열)
        if "뒤컷" in 사본:
            사본["뒤컷"] = _질문용컷줄(사본["뒤컷"], 편문자열)
        if isinstance(사본.get("기계"), list):
            사본["기계"] = [[g, _경로마스킹(msg, 편문자열)] for g, msg in 사본["기계"] if isinstance(msg, str)]
        판요약.append(사본)
    그림안내 = "\n".join(f"- {이름}: {_경로마스킹(설명, 편문자열)}" for 이름, 설명 in 그림표시) if 그림표시 else "- 첨부된 그림 파일 없음"
    return (
        "너는 SYNK 영상 제작의 굽기 전 「지시문 검수」 전담 타사 검수자다. "
        f"지시문을 쓴 쪽({작성표시})과 다른 회사의 눈으로 처음 읽고, 구웠을 때 틀어질 곳을 굽기 전에 잡는다.\n\n"
        "## 판정 규칙\n"
        "1. 각 판의 시작그림 · 끝그림 · 앞뒤 컷 그림을 확인한다. 컷표의 시작그림이 없거나(`있음: false`) 열리지 않으면 그 판은 `고침`이고 `무엇`에 시작 그림이 없다고 적는다.\n"
        "2. 아래 「지시문 흠 표」(지1~)의 줄 차례대로 뜻을 대조한다. `기계` 칸이 이미 짚은 꼴은 중복해서 적지 않고 뜻과 그림 대조만 본다.\n"
        "3. 판정은 `그대로` · `고침` · `나눔` · `시험 먼저` 넷 가운데 하나다:\n"
        "   - `그대로`: 흠 표의 어느 줄에도, 표에 없는 흠에도 걸리지 않는다(`흠: []`, `고칠것: []`).\n"
        "   - `고침`: 지시문 글을 고치면 막힌다. `고칠문장`에는 줄 전체가 아니라 넣거나 바꿀 문장만 앞에 줄 이름(`ACTION: …`, `AROUND: …`, `CAMERA: …`, `LOOK: …`, `PHYSICS: …`)을 붙여 쓴다. 컷표 초나 길이까지 바꿔야 하면 `무엇` 끝에 `컷표 <컷> <칸>도 바꾼다`를 적는다.\n"
        "   - `나눔`: 한 판에 동작이 너무 많다(지14). 컷표에서 어떻게 나눌지 `무엇`에 적는다.\n"
        "   - `시험 먼저`: 글은 맞지만 모델이 해낼지 모른다(지14 등). 480p 한 판으로 먼저 볼 까닭을 `무엇`에 적는다.\n"
        "4. 표에 없는 흠은 `새흠` 배열(`{\"무엇\": \"…\", \"고칠문장\": \"…\"}`)에 적는다.\n"
        "5. 다른 설명이나 인사말 없이 아래 JSON 객체 하나만 출력한다:\n"
        f'{{"검수자": {{"모델": "{모델표시}", "작성자": "{작성표시}"}}, "판": {{"<판id>": {{"판정": "그대로", "흠": [], "고칠것": []}}}}}}\n\n'
        f"## 그림 대응표\n{그림안내}\n\n"
        f"## 지시문 흠 표\n{흠원문}\n\n"
        f"## 영상 지시문 작성 틀\n{틀원문}"
        f"{팩줄}\n\n"
        f"## 검수할 판 목록 (판.json)\n```json\n{json.dumps(판요약, ensure_ascii=False, indent=1)}\n```\n"
    )


def 깨끗한환경():
    env = dict(os.environ)
    for k in list(env):
        up = k.upper()
        if up.startswith(("OPENAI_", "ANTHROPIC_", "CLAUDE", "GEMINI_", "GOOGLE_", "AWS_", "AZURE_")):
            if up != "SYNK_CLAUDE_BIN":
                env.pop(k, None)
    return env


_CLAUDE_허용환경 = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC",
    "USERPROFILE", "HOME", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA",
    "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "TZ",
    "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE",
}


_CLAUDE_한도꼴 = re.compile(r"hit your (?:[\w-]+ )?limit|usage limit|5-hour limit|weekly limit|session limit|rate[_ ]limit|out of extra usage|quota|resource_exhausted", re.I)
_CLAUDE_로그인꼴 = re.compile(r"not logged in|please log in|please run /login|claude login|login required|authentication_error|oauth.*expired|oauth authentication is (?:currently )?not allowed", re.I)
_클로드구독계정 = 뿌리 / "tools" / "lib" / "클로드구독계정.js"


def claude깨끗한환경(config_dir=None):
    out = {}
    for k, v in os.environ.items():
        if k.upper() in _CLAUDE_허용환경:
            out[k] = v
    if config_dir:
        out["CLAUDE_CONFIG_DIR"] = str(config_dir)
    return out


def claude구독계정조회():
    """차례로 돌 Claude 구독 계정 조회 → {계정들: [{이름, configDir}], 전체확인됨, 사유}.
    node 실행 실패 · 시간 초과 · 깨진 JSON · 전체확인됨 거짓이면 기본 로그인 하나만 돌고, 다른 계정의 몫을 모르는 것이라
    부르는 쪽은 무료 API로 넘기지 않는다."""
    기본 = [{"이름": "기본", "configDir": None}]
    try:
        r = subprocess.run(["node", str(_클로드구독계정), "목록상세"], capture_output=True, text=True, encoding="utf-8", timeout=60)
    except subprocess.TimeoutExpired:
        return {"계정들": 기본, "전체확인됨": False, "사유": "계정 목록 조회 시간 초과(60s)"}
    except (OSError, subprocess.SubprocessError) as e:
        return {"계정들": 기본, "전체확인됨": False, "사유": f"계정 목록 조회 실행 실패({e})"}
    if r.returncode != 0:
        return {"계정들": 기본, "전체확인됨": False, "사유": f"계정 목록 조회 실패(종료 {r.returncode}): {(r.stderr or '').strip()[:200]}"}
    try:
        상세 = json.loads(r.stdout)
    except ValueError:
        상세 = None
    if not isinstance(상세, dict) or not isinstance(상세.get("계정들"), list):
        return {"계정들": 기본, "전체확인됨": False, "사유": "계정 목록 조회 결과가 JSON 객체가 아니다"}
    계정들 = [
        {"이름": str(a.get("이름") or "기본"), "configDir": a.get("configDir")}
        for a in 상세["계정들"] if isinstance(a, dict)
    ]
    if not 계정들:
        return {"계정들": 기본, "전체확인됨": False, "사유": "계정 목록이 비었다"}
    return {"계정들": 계정들, "전체확인됨": 상세.get("전체확인됨") is True, "사유": 상세.get("사유")}


def claude구독계정들():
    """차례로 돌 Claude 구독 계정들 [{이름, configDir}] — 호환용. 목록을 못 읽으면 기본 로그인 하나."""
    return claude구독계정조회()["계정들"]


def claude무료API부르기(질문, 그림들):
    """결제 수단 없는 무료 Claude API 키로 한 번 묻는다 → (답글, 모델, 코드). 코드 3은 무료 키까지 모두 소진.
    모델은 무료 API가 돌려준 selectedModel(「claude-opus-5-6 (무료 API 크레딧 · <키이름>)」)이라 구독 Opus와 기록에서 구별된다."""
    모델 = "claude-opus-5-6"
    print(f"지시문검수판: Claude 구독 계정이 모두 한도다 — 무료 Claude API 크레딧({모델})으로 이어 간다", file=sys.stderr)
    입력 = json.dumps({"prompt": 질문, "images": 그림들, "model": 모델, "용도": "prompt-review-fallback"}, ensure_ascii=False)
    try:
        r = subprocess.run(["node", str(_클로드구독계정), "api-검수"], input=입력, capture_output=True,
                           text=True, encoding="utf-8", env=깨끗한환경(), timeout=960)
    except subprocess.TimeoutExpired:
        print("지시문검수판 Claude 무료 API 막힘: 시간 초과(960s)", file=sys.stderr)
        return None, None, 4
    except (OSError, subprocess.SubprocessError) as e:
        print(f"지시문검수판 Claude 무료 API 막힘: 실행 실패({e})", file=sys.stderr)
        return None, None, 4
    try:
        응답 = json.loads(r.stdout or "")
    except ValueError:
        응답 = {}
    if not isinstance(응답, dict):
        print(f"지시문검수판 Claude 무료 API 막힘: 답이 JSON 객체가 아니다(종료 {r.returncode})", file=sys.stderr)
        return None, None, 4
    답글 = str(응답.get("text") or "")
    if r.returncode == 0 and 답글.strip():
        실제모델 = str(응답.get("selectedModel") or "").strip()
        return 답글, (실제모델 if 회사정규화(실제모델) == "claude" else 모델), 0
    까닭 = str(응답.get("오류") or (r.stderr or "").strip() or f"답이 비었다(종료 {r.returncode})")[:300]
    if r.returncode == 3:
        print(f"지시문검수판 Claude 한도 막힘: 모든 Claude 구독 계정과 무료 API 크레딧이 바닥났다({까닭})", file=sys.stderr)
        return None, None, 3
    print(f"지시문검수판 Claude 무료 API 막힘: {까닭}", file=sys.stderr)
    return None, None, 4


def gpt검수부르기(판, 그림목록, 작성표시, 출력, 묶음번호=1, api_allowed=True):
    변조 = 그림변조확인(그림목록)
    if 변조:
        print(f"지시문검수판: {변조}", file=sys.stderr)
        return None, None, 1
    그림경로 = [p for p, _, _ in 그림목록]
    그림표시 = [(Path(p).name, 설명) for p, 설명, _ in 그림목록]
    답경로 = 출력 / (f"답_gpt_{묶음번호}.txt" if 묶음번호 > 1 else "답_gpt.txt")
    스크립트 = (
        "const fs=require('node:fs');"
        "const { GPT묻기 }=require(process.argv[1]);"
        "const { GPT검수 }=require(process.argv[2]);"
        "const cfg=JSON.parse(fs.readFileSync(0,'utf8'));"
        "const prompt=cfg.prompt.replace('__GPT_MODEL__', GPT검수.모델);"
        "GPT묻기({ 그림들: cfg.images, 글: prompt, 답파일: cfg.out, API크레딧허용: cfg.apiAllowed }).then(r=>{"
        "  console.log(JSON.stringify({ ...r, 모델: GPT검수.모델 }));"
        "  process.exit(r.결과==='받음'?0:r.꼴==='계정 없음'?3:4);"
        "});"
    )
    질문 = 검수질문(판, 그림표시, 작성표시, "__GPT_MODEL__")
    입력 = json.dumps({"images": 그림경로, "prompt": 질문, "out": str(답경로), "apiAllowed": bool(api_allowed)}, ensure_ascii=False)
    try:
        r = subprocess.run(
            ["node", "-e", 스크립트, str(뿌리 / "tools" / "lib" / "그림눈.js"), str(뿌리 / "tools" / "lib" / "GPT검수모델.js")],
            input=입력, capture_output=True, text=True, encoding="utf-8", env=깨끗한환경(), timeout=960,
        )
    except subprocess.TimeoutExpired:
        print("지시문검수판 GPT 막힘: 시간 초과(960s)", file=sys.stderr)
        return None, None, 4
    메타 = {}
    for 줄 in reversed((r.stdout or "").splitlines()):
        try:
            메타 = json.loads(줄)
            break
        except ValueError:
            pass
    if r.returncode != 0:
        까닭 = 메타.get("첫줄") or (r.stderr or r.stdout or "").strip() or f"종료 {r.returncode}"
        print(f"지시문검수판 GPT 막힘: {까닭}", file=sys.stderr)
        return None, None, (3 if r.returncode == 3 else 4)
    변조후 = 그림변조확인(그림목록)
    if 변조후:
        print(f"지시문검수판: {변조후}", file=sys.stderr)
        return None, None, 1
    답글 = 답경로.read_text(encoding="utf-8") if 답경로.is_file() else str(메타.get("답") or "")
    return 답글, str(메타.get("모델") or "gpt-6.3-astra"), 0


def claude검수부르기(판, 그림목록, 작성표시, 출력, 묶음번호=1, api_allowed=True):
    지정 = os.environ.get("SYNK_CLAUDE_BIN")
    후보 = [지정] if 지정 else [str(Path.home() / ".local" / "bin" / "claude.exe"), shutil.which("claude")]
    실행파일 = next((p for p in 후보 if p and Path(p).is_file()), None)
    if not 실행파일:
        print("지시문검수판 Claude 막힘: 공식 claude CLI를 찾지 못했다", file=sys.stderr)
        return None, None, 4
    방 = Path(tempfile.mkdtemp(prefix="synk-prompt-claude-"))
    k = 검사.컷표읽기()
    try:
        복사표시 = []
        for idx, (원본, 설명, 기대지문) in enumerate(그림목록, 1):
            확장자 = Path(원본).suffix or ".png"
            사본이름 = f"img_{idx:02d}_{re.sub(r'[^A-Za-z0-9_.-]', '_', Path(원본).stem)[:24]}{확장자}"
            사본경로 = 방 / 사본이름
            shutil.copyfile(원본, 사본경로)
            if 기대지문 and k.파일지문(사본경로) != 기대지문:
                print(f"지시문검수판: 검수 중 그림이 바뀌었다: {원본}", file=sys.stderr)
                return None, None, 1
            복사표시.append((사본이름, 설명))
        머리 = (
            "작업 폴더 안의 `img_*` 그림 파일들을 Read 도구로 열어 확인한 뒤 JSON만 답한다. 다른 파일이나 도구는 쓰지 않는다.\n\n"
            if 복사표시 else "도구를 쓰지 말고 아래 글만으로 판단해 JSON만 답한다.\n\n"
        )
        도구인자 = ["--tools", "Read", "--allowedTools", "Read"] if 복사표시 else ["--tools", ""]

        def 답저장(답글):
            저장명 = f"답_claude_{묶음번호}.txt" if 묶음번호 > 1 else "답_claude.txt"
            (출력 / 저장명).write_text(답글, encoding="utf-8")

        def 한번(모델, 계정):
            """구독 계정 하나로 한 번 부른다 → (꼴, 답글, 실제 모델). 꼴: 받음 · 한도 · 로그인 · 실패"""
            명령 = ([shutil.which("node") or "node", 실행파일] if 실행파일.endswith((".js", ".mjs", ".cjs")) else [실행파일]) + [
                "-p", "--restricted", "--strict-mcp-config", "--permission-prompts", "none",
                "--model", 모델, *도구인자, "--output-format", "json", "--max-turns", "24", "--no-session-persistence",
            ]
            표시 = f"{모델} · {계정['이름']}"
            try:
                r = subprocess.run(명령, input=머리 + 검수질문(판, 복사표시, 작성표시, 모델), cwd=str(방), capture_output=True,
                                   text=True, encoding="utf-8", env=claude깨끗한환경(계정.get("configDir")), timeout=900)
            except subprocess.TimeoutExpired:
                print(f"지시문검수판 Claude 막힘({표시}): 시간 초과(900s)", file=sys.stderr)
                return "실패", None, None
            출력글 = (r.stdout or "").strip()
            뒷줄 = 출력글.splitlines()[-1] if 출력글 else ""
            응답 = None
            try:
                응답 = json.loads(뒷줄)
            except ValueError:
                pass
            if not isinstance(응답, dict):
                응답 = None
            답글 = str(응답.get("result") or "") if 응답 and not 응답.get("is_error") else (출력글 if r.returncode == 0 and not 응답 else "")
            응답모델 = str((응답 or {}).get("model") or "").strip()
            if 답글.strip():
                return "받음", 답글, (응답모델 if 회사정규화(응답모델) == "claude" else 모델)
            합친말 = f"{(응답 or {}).get('result') or ''}\n{r.stderr or ''}\n{출력글[-1000:]}".strip()
            꼴 = "한도" if _CLAUDE_한도꼴.search(합친말) else "로그인" if _CLAUDE_로그인꼴.search(합친말) else "실패"
            까닭 = 합친말.splitlines()[-1][:200] if 합친말 else f"종료 {r.returncode}"
            print(f"지시문검수판 Claude {'막힘' if 꼴 == '실패' else 꼴 + ' 막힘'}({표시}): {까닭}", file=sys.stderr)
            return 꼴, None, None

        # 1) 모든 구독 계정으로 Fable → 2) 한도였던 계정으로 Opus. 한도 · 로그인 막힘만 다음 계정으로 넘어간다
        조회 = claude구독계정조회()
        if not 조회["전체확인됨"]:
            print(f"지시문검수판 경고: Claude 구독 계정을 모두 확인하지 못했다({조회.get('사유') or '까닭 모름'}) — "
                  "확인된 계정(" + ", ".join(a["이름"] for a in 조회["계정들"]) + ")만 시도하고, 한도여도 무료 Claude API 크레딧으로 넘기지 않는다", file=sys.stderr)
        fable한도계정 = []
        for 계정 in 조회["계정들"]:
            꼴, 답글, 실제모델 = 한번("claude-fable-5-2", 계정)
            if 꼴 == "받음":
                답저장(답글)
                return 답글, 실제모델, 0
            if 꼴 == "실패":
                return None, None, 4
            if 꼴 == "한도":
                fable한도계정.append(계정)
        if not fable한도계정:
            return None, None, 4  # 로그인만 막혔다 — API 크레딧으로 넘기지 않는다
        opus한도계정, opus로그인실패 = [], []
        for 계정 in fable한도계정:
            꼴, 답글, 실제모델 = 한번("claude-opus-5-6", 계정)
            if 꼴 == "받음":
                답저장(답글)
                return 답글, 실제모델, 0
            if 꼴 == "실패":
                return None, None, 4
            (opus한도계정 if 꼴 == "한도" else opus로그인실패).append(계정)
        # Opus 단계에 로그인 실패가 섞였거나 Opus 한도를 확인한 계정이 없으면 그 계정의 몫을 모른다 — 무료 API · 한도 생략으로 넘기지 않는다
        if not opus한도계정 or opus로그인실패:
            print("지시문검수판 Claude 로그인 막힘: Opus 단계에서 로그인으로 막힌 계정("
                  + (", ".join(a["이름"] for a in opus로그인실패) or "없음")
                  + ")이 있어 모든 계정의 한도를 확인하지 못했다 — 무료 Claude API 크레딧으로 넘기지 않는다", file=sys.stderr)
            return None, None, 4
        if not 조회["전체확인됨"]:
            print("지시문검수판 Claude 미확인 한도 막힘: 확인한 계정은 한도지만 다른 구독 계정의 몫을 확인하지 못해 무료 API 크레딧으로 넘기지 않는다", file=sys.stderr)
            return None, None, 4

        # 3) 로그인된 구독 계정이 모두 한도일 때만 무료 Claude API 크레딧
        if not api_allowed:
            print("지시문검수판 Claude 한도 막힘: 구독 계정이 모두 한도다(--API크레딧안씀이라 무료 API 크레딧은 쓰지 않는다)", file=sys.stderr)
            return None, None, 3
        if os.environ.get("NODE_TEST_CONTEXT") and not (os.environ.get("SYNK_CLAUDE_REVIEW_KEYS") or os.environ.get("SYNK_CLAUDE_KEYS")):
            return None, None, 3  # 가짜 키를 주지 않은 시험은 실제 보안 폴더를 읽지 않는다
        답글, 실제모델, 코드 = claude무료API부르기(
            (
                "이 메시지에 첨부된 그림들을 아래 「그림 대응표」 차례대로 직접 보고 JSON만 답한다.\n\n"
                if 복사표시 else "아래 글만으로 판단해 JSON만 답한다.\n\n"
            ) + 검수질문(판, 복사표시, 작성표시, "claude-opus-5-6"),
            [str(방 / 이름) for 이름, _ in 복사표시],
        )
        if 코드 == 0:
            답저장(답글)
        return 답글, 실제모델, 코드
    finally:
        shutil.rmtree(방, ignore_errors=True)


def 검수돌리기(편, 작성자, 눈=None, 고름=None, 꾸러미=None, 출력=None, API크레딧허용=True):
    편경로 = Path(편).resolve()
    표경로 = 편경로 / "컷표.json"
    if not 표경로.is_file():
        raise SystemExit(f"컷표가 없다: {표경로}")
    seq = 검사.장면실내채움(json.loads(표경로.read_text(encoding="utf-8-sig")))
    작성회사들 = 편작성회사들추론(seq, 편경로, 작성자, 필수=True)
    if not 작성회사들:
        raise SystemExit("쓰는 법: tools/지시문검수판.py 검수 <편 폴더> --작성자 <claude|gemini|gpt> [--눈 <gpt|claude>] [--판 C3,C5] [--꾸러미 <폴더>] [--출력 <폴더>] [--API크레딧안씀]")
    눈회사 = 회사정규화(눈) if 눈 else ("claude" if "gpt" in 작성회사들 else "gpt")
    if 눈회사 not in ("gpt", "claude"):
        raise SystemExit(f"--눈은 gpt 또는 claude다(받은 값: {눈})")
    if 눈회사 in 작성회사들:
        남은후보 = [c for c in ("gpt", "claude") if c not in 작성회사들]
        추천안내 = f"타사 눈(--눈 {남은후보[0]})을 쓴다" if 남은후보 else "타사 눈을 쓴다"
        raise SystemExit(f"같은 회사 모델({눈회사})로 {', '.join(작성회사들)} 작성 자기 지시문을 검수할 수 없다 — {추천안내}")
    출력폴더 = Path(출력).resolve() if 출력 else 자동출력폴더만들기(편경로)
    출력폴더.mkdir(parents=True, exist_ok=True)
    with 출력잠금(출력폴더):
        작성표시 = ",".join(작성회사들)
        판짓기(편경로, 고름, 꾸러미, 출력=출력폴더, 작성자=작성자, _이미잠금=True)
        판 = json.loads((출력폴더 / "판.json").read_text(encoding="utf-8"))
        try:
            묶음들 = 판묶음나누기(판.get("판") or [], 편폴더=편경로)
        except ValueError as e:
            print(f"지시문검수판: {e}", file=sys.stderr)
            return 4
        합친판 = {}
        모델목록 = []
        for 번호, (부분판목록, 그림목록) in enumerate(묶음들, 1):
            부분판 = {**판, "판": 부분판목록}
            답글, 실제모델, 코드 = (
                gpt검수부르기(부분판, 그림목록, 작성표시, 출력폴더, 묶음번호=번호, api_allowed=API크레딧허용)
                if 눈회사 == "gpt" else
                claude검수부르기(부분판, 그림목록, 작성표시, 출력폴더, 묶음번호=번호, api_allowed=API크레딧허용)
            )
            if 코드 != 0 or not 답글:
                return 코드 if 코드 in (1, 3, 4) else 4
            객체 = json꺼내기(답글)
            if not isinstance(객체, dict) or not isinstance(객체.get("판"), dict):
                print(f"지시문검수판: 검수 응답에서 JSON 판정을 찾지 못했다 ({출력폴더}, 묶음 {번호})", file=sys.stderr)
                return 1
            이번모델 = str(실제모델 or "").strip()
            if 이번모델 and 이번모델 not in 모델목록:
                모델목록.append(이번모델)
            for p in 부분판목록:
                pid = p["id"]
                if pid in 객체["판"] and isinstance(객체["판"][pid], dict):
                    합친판[pid] = {**객체["판"][pid], "모델": 이번모델}
        최종판정 = {
            "검수자": {
                "모델": ", ".join(모델목록),
                "모델들": 모델목록,
                "작성자": 작성표시,
                "작성자들": 작성회사들,
            },
            "판": 합친판,
        }
        임시판정 = 출력폴더 / f"판정.json.{os.getpid()}.tmp"
        임시판정.write_text(json.dumps(최종판정, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(임시판정, 출력폴더 / "판정.json")
        return 적기(출력폴더, _이미잠금=True)


def main(argv):
    if not argv or argv[0] not in ("판", "적기", "검수"):
        print(Path(__file__).read_text(encoding="utf-8").split("import datetime")[0])
        return 1
    if argv[0] == "적기":
        if len(argv) != 2:
            raise SystemExit("쓰는 법: tools/지시문검수판.py 적기 <출력 폴더>")
        return 적기(argv[1])
    편, 고름, 꾸러미, 출력, 작성자, 눈 = None, None, None, None, None, None
    API크레딧안씀 = False
    허용선택 = ("--판", "--꾸러미", "--출력", "--작성자") + (("--눈",) if argv[0] == "검수" else ())
    i = 1
    while i < len(argv):
        a = argv[i]
        if a in 허용선택:
            if i + 1 >= len(argv):
                raise SystemExit(f"{a} 뒤에 값이 없다")
            v = argv[i + 1]
            # 다음 인자가 다른 선택이면 값으로 삼키지 않는다(예: --출력 --API크레딧안씀)
            if v.startswith("--"):
                raise SystemExit(f"{a} 뒤에 값이 없다(다음 인자 {v}는 선택이다)")
            if a == "--판":
                고름 = [s.strip() for s in v.split(",") if s.strip()]
            elif a == "--꾸러미":
                꾸러미 = v
            elif a == "--출력":
                출력 = v
            elif a == "--작성자":
                작성자 = v
            elif a == "--눈":
                눈 = v
            i += 2
        elif a == "--API크레딧안씀" and argv[0] == "검수":
            API크레딧안씀 = True
            i += 1
        elif a.startswith("--"):
            raise SystemExit(f"모르는 선택: {a}")
        elif 편 is None:
            편 = a
            i += 1
        else:
            raise SystemExit(f"편 폴더는 하나다: {a}")
    if not 편:
        raise SystemExit(
            "쓰는 법: tools/지시문검수판.py 검수 <편 폴더> [--작성자 <claude|gemini|gpt>] [--눈 <gpt|claude>] [--판 C3,C5] [--꾸러미 <폴더>] [--출력 <폴더>] [--API크레딧안씀]"
            if argv[0] == "검수" else
            "쓰는 법: tools/지시문검수판.py 판 <편 폴더> [--작성자 <claude|gemini|gpt>] [--판 C3,C5] [--꾸러미 <폴더>] [--출력 <폴더>]"
        )
    if argv[0] == "검수":
        return 검수돌리기(편, 작성자, 눈, 고름, 꾸러미, 출력, API크레딧허용=not API크레딧안씀)
    판짓기(편, 고름, 꾸러미, 출력, 작성자=작성자)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
