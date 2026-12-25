# -*- coding: utf-8 -*-
"""Python 영상 도구용 초경량 현장 지식 카드 주입 도우미(2026-12-01).

docs/현장카드/*.json 원장에서 현재 단계·도구에 맞는 「활성」 카드만 최대 5장(1,500자 안쪽)
읽어 바로 출력하거나 리스트로 돌려준다. Node를 띄우지 않고 표준 라이브러리만 써서 1~2ms 안에 끝난다.
환경변수 SYNK_FIELD_CARDS=off면 아무것도 내지 않는다.
"""
from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path

기본최대 = 5
기본최대글자 = 1500
기본유통일 = 45
KST = timezone(timedelta(hours=9))


def _오늘():
    return datetime.now(KST).date()


def _날파싱(s):
    if not isinstance(s, str) or len(s) != 10:
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def _기본뿌리():
    env = os.environ.get("SYNK_FIELD_CARDS_ROOT")
    if env:
        return Path(env).resolve()
    return Path(__file__).resolve().parent.parent.parent


def _목록(v):
    if not v:
        return []
    if isinstance(v, str):
        return [x.strip() for x in v.split(",") if x.strip()]
    out = []
    for item in v:
        for part in str(item or "").split(","):
            if part.strip():
                out.append(part.strip())
    return out


def 한줄(카드):
    return f"- [{카드['id']}] {카드['제목']} → {카드['행동']}"


def 뽑기(단계=None, 도구=None, 최대=기본최대, 최대글자=기본최대글자, 뿌리=None, 기준일=None):
    if os.environ.get("SYNK_FIELD_CARDS") == "off":
        return []
    단계들 = set(_목록(단계))
    도구들 = {x.lower() for x in _목록(도구)}
    if not 단계들 and not 도구들:
        return []
    폴더 = (Path(뿌리) if 뿌리 else _기본뿌리()) / "docs" / "현장카드"
    if not 폴더.is_dir():
        return []
    오늘 = _날파싱(기준일) if isinstance(기준일, str) else (기준일 or _오늘())
    if 오늘 is None:
        오늘 = _오늘()

    후보 = []
    for 경로 in sorted(폴더.glob("*.json")):
        try:
            원장 = json.loads(경로.read_text(encoding="utf-8-sig"))
        except Exception:
            continue
        활성스택 = set((원장.get("활성스택") or {}).values())
        은퇴스택 = set(원장.get("은퇴스택") or [])
        원장유통 = 원장.get("기본유통일") if isinstance(원장.get("기본유통일"), int) and 원장.get("기본유통일") > 0 else 기본유통일

        for c in 원장.get("카드") or []:
            if not isinstance(c, dict) or c.get("상태") != "활성":
                continue
            스택 = str(c.get("스택") or "").strip()
            if not 스택 or 스택 in 은퇴스택 or (활성스택 and 스택 not in 활성스택):
                continue
            확인 = _날파싱(c.get("확인일"))
            유통 = c.get("유통일") if isinstance(c.get("유통일"), int) and c.get("유통일") > 0 else 원장유통
            if 확인 is None or (오늘 - 확인).days > 유통:
                continue

            if "실패" in (c.get("단계") or []) and "실패" not in 단계들:
                continue  # 오류가 난 뒤에만 쓸모가 있어 훅이 그때 넣는다

            점수 = 0
            for t in c.get("도구") or []:
                if str(t).lower() in 도구들:
                    점수 += 10
            for s in c.get("단계") or []:
                if s in 단계들:
                    점수 += 5
            if 점수 <= 0:
                continue
            if c.get("중요도") == "높음":
                점수 += 2
            elif c.get("중요도") == "보통":
                점수 += 1
            후보.append((점수, 확인.toordinal(), str(c.get("id") or ""), c))

    후보.sort(key=lambda x: (-x[0], -x[1], x[2]))
    결과 = []
    글자 = 0
    for _, _, _, c in 후보:
        if len(결과) >= 최대:
            break
        줄길이 = len(한줄(c)) + 1
        if 결과 and 글자 + 줄길이 > 최대글자:
            break
        결과.append(c)
        글자 += 줄길이
    return 결과


def 줄목록(단계=None, 도구=None, 최대=기본최대, 뿌리=None, 기준일=None):
    return [f"[{c['id']}] {c['제목']} → {c['행동']}" for c in 뽑기(단계=단계, 도구=도구, 최대=최대, 뿌리=뿌리, 기준일=기준일)]


def 줄글(단계=None, 도구=None, 최대=기본최대, 머리말="", 뿌리=None, 기준일=None):
    카드들 = 뽑기(단계=단계, 도구=도구, 최대=최대, 뿌리=뿌리, 기준일=기준일)
    if not 카드들:
        return ""
    머리 = f"[현장 지식 카드] {머리말} ({len(카드들)}건)" if 머리말 else f"[현장 지식 카드] 지금 작업에 맞는 살아있는 함정 ({len(카드들)}건)"
    return "\n".join([머리, *(한줄(c) for c in 카드들)])


def 출력(단계=None, 도구=None, 최대=기본최대, 머리말="", 뿌리=None, 기준일=None):
    글 = 줄글(단계=단계, 도구=도구, 최대=최대, 머리말=머리말, 뿌리=뿌리, 기준일=기준일)
    if 글:
        print(글, flush=True)
    return 글
