#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""최상급 대조 — 우리 편을 같은 분야 실제 최상급 광고 사이에 섞어 눈가림으로 줄 세운다(2026-11-18).

왜: 유호님 11-18 「최상급과 겨룰만한지 검수도 추가하자」. 슬롭 점검표 3번(「비싸 보이나, 이야기가 있나. 명품 광고 사이에 끼운 눈가림 시험으로 잰다」)에
    적혀만 있고 도구 · 비교 광고가 없었다. 지금까지의 검수는 거의 모두 「지적받은 흠을 다시 내지 않기」라서 흠이 없는 광고까지만 데려갔다.
    이 시험은 기준을 「최상급과 나란히 놓아도 꼴찌가 아닌가 · 우리만 AI로 보이지 않는가」로 올린다.

    python -I -X utf8 tools/최상급대조.py 판 <편 폴더> --우리 <최종.mp4 | 그림…> [--기준 <영상 | 그림>]… [--장 8] [--출력 <폴더>] [--씨 <수>]
    python -I -X utf8 tools/최상급대조.py 눈gpt <회차 폴더>
    python -I -X utf8 tools/최상급대조.py 적기 <회차 폴더> --누가 <눈 이름> (--답 <답.md> | --비싸 C,A,B --다시 A,C,B --AI B|없음)
    python -I -X utf8 tools/최상급대조.py 보기 <편 폴더> [--최종 <최종.mp4>]

판: 우리와 기준 광고(최대 셋)를 한 편에 한 장씩 — 영상은 5%~95% 사이에서 고르게 --장 장(기본 8)을 뽑아 시간 순서로 4칸씩 묶고, 그림은 그대로 묶는다.
    판 이름(A · B · C · D)은 섞어서 붙이고 파일 이름 · 크기 표시 · 메타데이터는 남기지 않는다. 판 넷 = 카본(Gemini 웹) 한 대화 그림 넷 한도.
    --기준을 안 주면 컷표 「최상급」 줄의 「파일」을 쓴다(편 폴더 기준 · 절대 경로). 기준 광고 파일은 저장소 밖에 둔다(공개 저장소 — 남의 광고를 올리지 않는다).
    만드는 것(<출력>, 기본 <편>/검수/최상급_<YYYYMMDD-HHMM>): 판_A.jpg … · 질문.md(눈에게 그대로 줄 글) · 카본작업.json(아르곤웹.js 보내기 작업 파일) ·
    정답.json(어느 판이 우리인가 — 눈에게 주지 않는다).
적기: 눈 하나의 답을 받아 우리 판의 순위를 정답과 맞춰 기록.json에 더한다. --답을 주면 답 끝의 「순위: 비싸=…; 다시=…; AI=…」 줄을 읽는다.
    통과(눈 하나) = 비싸 보이는 순서와 다시 보고 싶은 순서에서 우리가 꼴찌가 아니고, 「AI · CG로 보이는 판」에 우리만 홀로 꼽히지 않았다.
    회차 통과 = 서로 답을 모르는 눈 둘 이상이 모두 통과. 못 넘으면 답의 4번(가장 모자란 것)을 고칠 것 후보로 유호님께 보인다.
보기: 편의 회차마다 눈 · 순위 · 통과를 적고, --최종을 주면 그 파일(해시)로 만든 회차가 통과했는지 끝 코드로 돌려준다(0 통과 · 1 못 넘음 · 2 기록 없음).
시점: 이미지 콘티 대표 장(그림 판 — 영상 크레딧 전에 가장 싸게 막는다)과 최종본(영상 판) 두 번. 광고 · 공모전 · 포트폴리오는 /마감작업이 최종본 회차를 본다.
"""
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import time
import unicodedata
import uuid
from contextlib import contextmanager
from pathlib import Path

영상꼴 = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
그림꼴 = {".png", ".jpg", ".jpeg", ".webp"}
판한도 = 4
칸폭 = 360
타사교차부터 = "20261201"
컨셉주전경로 = Path(__file__).resolve().parent.parent / "docs" / "마케팅" / "제작양식" / "영상양식" / "컨셉주전.json"

질문글 = """너는 광고 회사의 크리에이티브 디렉터다. 판 {n}장({판들})은 서로 다른 광고 {n}편에서 고른 장면이다 — 판 하나가 광고 한 편이고, 한 판 안은 왼쪽 위부터 시간 순서다.
어느 판이 어느 회사 것인지는 모른다. 판만 보고, 겉치레 칭찬 없이 답해라. 판에 보이는 글자 · 로고로 회사를 짐작하지 말고 화면의 만듦새만 본다.

1. 비싸 보이는 순서 — 판 이름을 1등부터 줄 세우고, 판마다 한 줄 까닭(빛 · 색 · 구도 · 연기 · 미술 · 글자 가운데 무엇 때문인지).
2. 다시 보고 싶은 순서 — 1번과 따로 줄 세우고 판마다 한 줄 까닭.
3. 실제로 찍지 않고 AI · CG로 만든 것 같은 판 — 판 이름과 그렇게 보인 자리(몇째 칸, 무엇이). 없으면 「없음」.
4. 꼴찌 판이 1등 판을 따라가려면 가장 모자란 것 한 가지와 무엇을 바꾸면 되는지 한 줄.

답 맨 끝에는 아래 꼴 한 줄을 그대로 쓴다(판 이름만, 쉼표로):
순위: 비싸=<1등>,<2등>,…; 다시=<1등>,<2등>,…; AI=<판 이름들 또는 없음>
"""


def 오류(글):
    print(f"최상급대조: {글}", file=sys.stderr)
    sys.exit(3)


def 해시(p):
    h = hashlib.sha1()
    with open(p, "rb") as f:
        for 덩이 in iter(lambda: f.read(1 << 20), b""):
            h.update(덩이)
    return h.hexdigest()


def 파일상태스냅샷(경로들):
    out = []
    for p in 경로들:
        q = Path(p)
        st = q.stat()
        out.append((해시(q), st.st_size, st.st_mtime_ns))
    return out


def 경로같나(a, b):
    try:
        pa = unicodedata.normalize("NFC", Path(a).resolve().as_posix())
        pb = unicodedata.normalize("NFC", Path(b).resolve().as_posix())
        return pa.lower() == pb.lower() if os.name == "nt" else pa == pb
    except OSError:
        return False


def 길이(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        오류(f"영상 길이를 못 읽음: {p}")


def 영상장들(p, n):
    from PIL import Image
    import io
    d = 길이(p)
    장들 = []
    for i in range(n):
        t = d * (0.05 + 0.90 * i / max(1, n - 1))
        r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{t:.3f}", "-i", str(p), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
        if r.stdout:
            장들.append(Image.open(io.BytesIO(r.stdout)).convert("RGB"))
    if not 장들:
        오류(f"장면을 못 뽑음: {p}")
    return 장들


def 판짓기(장들, 이름, 밖):
    from PIL import Image, ImageDraw, ImageFont
    칸들 = []
    for im in 장들:
        im = im.copy()
        im.thumbnail((칸폭, 칸폭))
        칸들.append(im)
    w = max(c.width for c in 칸들)
    h = max(c.height for c in 칸들)
    열 = min(4, len(칸들))
    행 = -(-len(칸들) // 열)
    머리 = 56
    틈 = 8
    판 = Image.new("RGB", (열 * w + (열 + 1) * 틈, 머리 + 행 * h + (행 + 1) * 틈), (32, 32, 32))
    for i, c in enumerate(칸들):
        x = 틈 + (i % 열) * (w + 틈) + (w - c.width) // 2
        y = 머리 + 틈 + (i // 열) * (h + 틈) + (h - c.height) // 2
        판.paste(c, (x, y))
    try:
        글꼴 = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 36)
    except OSError:
        글꼴 = ImageFont.load_default()
    ImageDraw.Draw(판).text((틈 + 4, 10), f"{이름}", fill=(240, 240, 240), font=글꼴)
    판.save(밖, format="JPEG", quality=90)


def 재료(인자, 이름):
    ps = [Path(x) for x in 인자]
    for p in ps:
        if not p.exists():
            오류(f"{이름} 파일이 없다: {p}")
    영상 = [p for p in ps if p.suffix.lower() in 영상꼴]
    그림 = [p for p in ps if p.suffix.lower() in 그림꼴]
    if 영상 and 그림 or len(영상) > 1:
        오류(f"{이름}은 영상 하나 또는 그림 여럿이다: {' · '.join(map(str, ps))}")
    if not 영상 and not 그림:
        오류(f"{이름}에 영상 · 그림이 없다")
    return ("영상", 영상[0]) if 영상 else ("그림", 그림)


def 판지문계산(정답, 난수글):
    원료 = {
        "편": str(정답.get("편") or ""),
        "씨": 정답.get("씨"),
        "장": 정답.get("장"),
        "난수": 난수글,
        "판": {k: {"누구": v.get("누구"), "종류": v.get("종류"), "해시": v.get("해시")} for k, v in sorted((정답.get("판") or {}).items())},
        "판그림해시": 정답.get("판그림해시") or {},
    }
    return hashlib.sha256(json.dumps(원료, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]


def 판그림해시일치(회차, 정답):
    기대 = 정답.get("판그림해시")
    if not isinstance(기대, dict):
        return True
    for 이름, 해시값 in 기대.items():
        p = Path(회차) / f"판_{이름}.jpg"
        if not p.is_file() or 해시(p) != 해시값:
            return False
    return True


def 판(argv):
    a = 인자들(argv, 여럿={"--우리", "--기준"})
    if not a["_"]:
        오류("판 <편 폴더> --우리 <최종.mp4 | 그림…> [--기준 <영상 | 그림>]…")
    편 = Path(a["_"][0]).resolve()
    if not 편.is_dir():
        오류(f"편 폴더가 아니다: {편}")
    if not a.get("--우리"):
        오류("--우리가 없다")
    n = int(a.get("--장", 8))
    씨 = int(a.get("--씨", int(time.time())))
    기준들 = a.get("--기준") or []
    if not 기준들:
        표경로 = 편 / "컷표.json"
        표 = json.loads(표경로.read_text(encoding="utf-8-sig")) if 표경로.exists() else {}
        for x in 표.get("최상급") or []:
            if isinstance(x, dict) and x.get("파일"):
                p = Path(x["파일"])
                기준들.append(str(p if p.is_absolute() else 편 / p))
    if len(기준들) < 2:
        오류(f"기준 광고가 {len(기준들)}편이다 — 둘 이상(--기준 또는 컷표 「최상급」의 「파일」). 받기 전에 파일 이름 · 출처 · 크기를 유호님께 여쭙는다")
    if 1 + len(기준들) > 판한도:
        오류(f"판은 {판한도}장까지다(카본 한 대화 그림 넷) — 기준은 {판한도 - 1}편까지")
    우리 = 재료(a["--우리"], "우리")
    편들 = [("우리", 우리)] + [(f"기준{i + 1}", 재료([x], f"기준{i + 1}")) for i, x in enumerate(기준들)]
    random.Random(씨).shuffle(편들)
    밖 = Path(a.get("--출력") or 편 / "검수" / f"최상급_{time.strftime('%Y%m%d-%H%M')}").resolve()
    밖.mkdir(parents=True, exist_ok=True)
    정답 = {"편": str(편), "만든때": time.strftime("%Y-%m-%d %H:%M"), "씨": 씨, "장": n, "판": {}, "판그림해시": {}}
    판들 = []
    토큰 = uuid.uuid4().hex[:8]
    with 회차잠금(밖):
        임시그림들 = []
        try:
            for i, (누구, (종류, 것)) in enumerate(편들):
                이름 = "ABCD"[i]
                출처경로들 = [것] if 종류 == "영상" else list(것)
                앞상태 = 파일상태스냅샷(출처경로들)
                if 종류 == "영상":
                    장들 = 영상장들(것, n)
                else:
                    from PIL import Image
                    장들 = []
                    for p in 출처경로들:
                        with Image.open(p) as im:
                            장들.append(im.convert("RGB"))
                뒤상태 = 파일상태스냅샷(출처경로들)
                if 앞상태 != 뒤상태:
                    오류(f"판을 만드는 사이 원본 파일이 바뀌었다({', '.join(map(str, 출처경로들))}) — 렌더링이 끝난 뒤 다시 실행한다")
                출처 = [str(p) for p in 출처경로들]
                임시파일 = 밖 / f".판_{이름}.{토큰}.tmp.jpg"
                최종파일 = 밖 / f"판_{이름}.jpg"
                판짓기(장들, 이름, 임시파일)
                임시그림들.append((임시파일, 최종파일))
                판들.append(최종파일.name)
                정답["판그림해시"][이름] = 해시(임시파일)
                정답["판"][이름] = {"누구": 누구, "종류": 종류, "출처": 출처, "해시": [h for h, _, _ in 앞상태]}
            정답["판지문"] = 판지문계산(정답, uuid.uuid4().hex[:12])
            임시정답 = 밖 / f"정답.json.{os.getpid()}.{토큰}.tmp"
            임시정답.write_text(json.dumps(정답, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(임시정답, 밖 / "정답.json")
            for 임시파일, 최종파일 in 임시그림들:
                os.replace(임시파일, 최종파일)
            임시그림들.clear()
            (밖 / "질문.md").write_text(질문글.format(n=len(판들), 판들=" · ".join(판들)), encoding="utf-8")
            (밖 / "카본작업.json").write_text(json.dumps({"files": 판들, "promptFile": "질문.md", "out": "답_카본.md"}, ensure_ascii=False, indent=1), encoding="utf-8")
        finally:
            for 임시파일, _ in 임시그림들:
                임시파일.unlink(missing_ok=True)
    참여 = 회차참여회사(편, 우리[0])
    print(f"판 {len(판들)}장 → {밖}")
    if "gemini" not in 참여:
        print(f"  눈 하나(카본): node tools/아르곤웹.js 보내기 \"{밖 / '카본작업.json'}\" --여러줄  → 답_카본.md")
        print(f"  적기: python -I -X utf8 tools/최상급대조.py 적기 \"{밖}\" --누가 카본 --답 \"{밖 / '답_카본.md'}\"")
    if "gpt" not in 참여:
        print(f"  눈 하나(GPT 구독): python -I -X utf8 tools/최상급대조.py 눈gpt \"{밖}\"  → 답_gpt.md + 적기")
    print("  눈 둘: 이 대화 맥락이 없는 새 타사 하위 에이전트에게 질문.md와 판_*.jpg만 주고(정답.json은 주지 않는다) 답을 답_<눈>.md로")
    return 0


_순위줄 = re.compile(r"순위\s*[:：]\s*비싸\s*=\s*([^\r\n;；]+?)\s*[;；]\s*다시\s*=\s*([^\r\n;；]+?)\s*[;；]\s*AI\s*=\s*([^\r\n]+)", re.I)


def 줄세움(글):
    return [x for x in re.split(r"[\s,·]+", 글.strip().upper()) if x]


def 판정(정답, 비싸, 다시, ai):
    우리 = next(k for k, v in 정답["판"].items() if v["누구"] == "우리")
    n = len(정답["판"])
    유효판 = set(정답["판"])
    for 이름, 줄 in (("비싸", 비싸), ("다시", 다시)):
        if sorted(줄) != sorted(정답["판"]):
            오류(f"{이름} 순서가 판 {n}장을 한 번씩 다 세우지 않았다: {','.join(줄)}")
    모르는ai = [x for x in ai if x not in 유효판]
    if 모르는ai:
        오류(f"AI 목록에 없는 판 이름이 있다: {','.join(모르는ai)}")
    ai고유 = list(dict.fromkeys(ai))
    등비싸 = 비싸.index(우리) + 1
    등다시 = 다시.index(우리) + 1
    우리만AI = set(ai고유) == {우리}
    통과 = 등비싸 < n and 등다시 < n and not 우리만AI
    까닭 = [
        글 for 글, 걸 in (
            (f"비싸 보이는 순서 꼴찌({등비싸}/{n})", 등비싸 == n),
            (f"다시 보고 싶은 순서 꼴찌({등다시}/{n})", 등다시 == n),
            ("우리 판만 AI · CG로 꼽힘", 우리만AI),
        ) if 걸
    ]
    return dict(우리=우리, 비싸=f"{등비싸}/{n}", 다시=f"{등다시}/{n}", AI=ai고유 or ["없음"], 통과=통과, 까닭=까닭)


def 적기(argv):
    a = 인자들(argv)
    if not a["_"] or not a.get("--누가"):
        오류("적기 <회차 폴더> --누가 <눈 이름> (--답 <답.md> | --비싸 … --다시 … --AI …)")
    회차 = Path(a["_"][0]).resolve()
    답파일경로 = None
    if a.get("--답"):
        답객체 = Path(a["--답"]).resolve()
        답파일경로 = str(답객체)
        글 = 답객체.read_text(encoding="utf-8")
        m = None
        for m in _순위줄.finditer(글):
            pass
        if not m:
            오류(f"답에 「순위: 비싸=…; 다시=…; AI=…」 줄이 없다 — 답을 읽고 --비싸 · --다시 · --AI로 적는다: {a['--답']}")
        비싸, 다시 = 줄세움(m.group(1)), 줄세움(m.group(2))
        ai꼬리 = re.sub(r"[\s.*`]+$", "", m.group(3).strip())
        if not ai꼬리 or ";" in ai꼬리 or "；" in ai꼬리:
            오류(f"답의 AI 항목 형식이 올바르지 않다: {m.group(3).strip()!r}")
        ai = [] if ai꼬리 == "없음" else 줄세움(ai꼬리)
    else:
        if not (a.get("--비싸") and a.get("--다시") and a.get("--AI") is not None):
            오류("--답이 없으면 --비싸 · --다시 · --AI를 다 준다")
        비싸, 다시 = 줄세움(a["--비싸"]), 줄세움(a["--다시"])
        ai꼬리 = a["--AI"].strip()
        if not ai꼬리:
            오류("--AI 값이 비었다(없으면 「없음」)")
        ai = [] if ai꼬리 == "없음" else 줄세움(ai꼬리)

    기대판지문 = a.get("--기대판지문")
    기록경로 = 회차 / "기록.json"
    with 회차잠금(회차):
        정답 = json.loads((회차 / "정답.json").read_text(encoding="utf-8"))
        if 기대판지문 and 정답.get("판지문") != 기대판지문:
            오류("답을 기다리는 사이 같은 회차 폴더에 새 판이 만들어졌다 — 새 판으로 다시 실행한다")
        if not 판그림해시일치(회차, 정답):
            오류("회차의 판 그림(판_*.jpg)과 정답.json이 일치하지 않는다 — 판을 다시 만든다")
        편폴더 = 회차편폴더(회차, 정답)
        if not 편폴더 or not 편폴더.is_dir():
            오류(f"정답.json에 기록된 편 폴더를 찾을 수 없다({편폴더}) — 편을 옮겼으면 새 위치에서 판을 다시 만든다")
        종류 = 회차종류(정답)
        날짜 = 편날짜읽기(편폴더, JSON안전읽기(편폴더 / "컷표.json")) if 편폴더 and 편폴더.is_dir() else ""
        참여 = 회차참여회사(편폴더, 종류)
        타사필수 = bool(날짜 >= 타사교차부터) or bool(참여)
        if 타사필수 and not 참여:
            오류(f"12-01 이후 편의 {종류} 회차 제작 회사를 확인할 수 없다 — 컷표에 컨셉 또는 주전 회사를 먼저 적는다")
        소속 = 눈회사(a["--누가"])
        이번신원 = 눈신원(a["--누가"])
        if 타사필수 and (not 소속 or not 이번신원):
            오류(f"눈 이름({a['--누가']})의 단일 회사를 판별할 수 없다 — claude · gemini · gpt 계열 단일 모델 이름을 적는다")
        if 소속 and 소속 in 참여:
            단계글 = "전반 콘티 · 지시문 제작" if 종류 == "그림" else "후반 편집"
            오류(f"이 편은 {소속}가 {단계글}에 참여해 {종류} 회차 최상급 대조의 독립 눈이 될 수 없다(--누가 {a['--누가']})")
        결과 = 판정(정답, 비싸, 다시, ai)
        기록 = json.loads(기록경로.read_text(encoding="utf-8-sig")) if 기록경로.exists() else {"눈": []}
        if "판지문" in 정답 and 기록.get("판지문") != 정답["판지문"]:
            기록 = {"판지문": 정답["판지문"], "눈": []}
        elif "판지문" in 정답:
            기록["판지문"] = 정답["판지문"]
        기존눈 = [x for x in (기록.get("눈") or []) if isinstance(x, dict) and 눈신원(x.get("누가")) != 이번신원]
        기록["눈"] = 기존눈 + [dict(누가=a["--누가"], 때=time.strftime("%Y-%m-%d %H:%M"), 답=답파일경로, **결과)]
        유효 = 독립눈목록(기록["눈"], 참여, 타사필수=타사필수)
        기록["통과"] = len(유효) >= 2 and all(x.get("통과") for x in 유효)
        임시경로 = 회차 / f"기록.json.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp"
        임시경로.write_text(json.dumps(기록, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(임시경로, 기록경로)
    print(f"{a['--누가']}: 비싸 {결과['비싸']} · 다시 {결과['다시']} · AI {'·'.join(결과['AI'])} → {'통과' if 결과['통과'] else '못 넘음 — ' + ' · '.join(결과['까닭'])}")
    print(f"회차: 독립 눈 {len(유효)} · {'통과' if 기록['통과'] else ('독립 눈이 둘 이상 필요' if len(유효) < 2 else '못 넘음')}")
    return 0 if 결과["통과"] else 1


def 보기(argv):
    a = 인자들(argv)
    if not a["_"]:
        오류("보기 <편 폴더> [--최종 <최종.mp4>]")
    편 = Path(a["_"][0]).resolve()
    찾을 = 해시(a["--최종"]) if a.get("--최종") else None
    날짜 = 편날짜읽기(편, JSON안전읽기(편 / "컷표.json")) if 편.is_dir() else ""
    맞은 = []
    for 회차 in sorted((편 / "검수").glob("최상급_*")):
        정답경로 = 회차 / "정답.json"
        if not 정답경로.exists():
            continue
        정답 = json.loads(정답경로.read_text(encoding="utf-8"))
        기록편 = 정답.get("편")
        if isinstance(기록편, str) and 기록편.strip() and not 경로같나(기록편, 편):
            continue
        우리 = next((v for v in (정답.get("판") or {}).values() if isinstance(v, dict) and v.get("누구") == "우리"), None)
        if not 우리:
            continue
        종류 = str(우리.get("종류") or "영상")
        참여 = 회차참여회사(편, 종류)
        타사필수 = bool(날짜 >= 타사교차부터) or bool(참여)
        기록 = json.loads((회차 / "기록.json").read_text(encoding="utf-8-sig")) if (회차 / "기록.json").exists() else {"눈": [], "통과": False}
        지문일치 = (("판지문" not in 정답) or (기록.get("판지문") == 정답["판지문"])) and 판그림해시일치(회차, 정답)
        참여확인됨 = (not 타사필수) or bool(참여)
        유효 = 독립눈목록(기록.get("눈") or [], 참여, 타사필수=타사필수) if (지문일치 and 참여확인됨) else []
        통과여부 = 지문일치 and 참여확인됨 and bool(기록.get("통과")) and len(유효) >= 2 and all(x.get("통과") for x in 유효)
        눈 = " / ".join(f"{x['누가']} 비싸 {x['비싸']} 다시 {x['다시']}{' ✓' if x['통과'] else ' ✗'}" for x in 유효) or "답 없음"
        print(f"{회차.name} · {종류} · {눈} → {'통과' if 통과여부 else '아직'}")
        if 찾을 and 찾을 in (우리.get("해시") or []):
            맞은.append(통과여부)
    if not 찾을:
        return 0
    if not 맞은:
        print("이 최종본으로 만든 최상급 대조 회차가 없다")
        return 2
    return 0 if any(맞은) else 1


def 인자들(argv, 여럿=frozenset()):
    o = {"_": []}
    i = 0
    while i < len(argv):
        x = argv[i]
        if x.startswith("--"):
            값들 = []
            while i + 1 < len(argv) and not argv[i + 1].startswith("--"):
                값들.append(argv[i + 1])
                i += 1
            if x in 여럿:
                o.setdefault(x, []).extend(값들)
            else:
                o[x] = " ".join(값들)
        else:
            o["_"].append(x)
        i += 1
    return o


_영문회사표 = {
    "gemini": "gemini", "carbon": "gemini", "neon": "gemini", "argon": "gemini", "flash": "gemini", "google": "gemini",
    "gpt": "gpt", "codex": "gpt", "openai": "gpt", "sol": "gpt", "astra": "gpt", "o1": "gpt", "o3": "gpt", "o4": "gpt",
    "claude": "claude", "opus": "claude", "fable": "claude", "sonnet": "claude", "haiku": "claude", "anthropic": "claude",
}
_한글회사식 = (
    ("gemini", re.compile(r"(?:제미나이|카본|네온|아르곤|플래시)")),
    ("gpt", re.compile(r"(?:오픈에이아이|코덱스)")),
    ("claude", re.compile(r"(?:클로드|오퍼스|페이블|소넷|하이쿠|앤트로픽)")),
)
_클로드계통 = (
    ("claude-opus", ("opus",), re.compile(r"오퍼스")),
    ("claude-fable", ("fable",), re.compile(r"페이블")),
    ("claude-sonnet", ("sonnet",), re.compile(r"소넷")),
    ("claude-haiku", ("haiku",), re.compile(r"하이쿠")),
)


def 문자열회사들(글):
    s = str(글 or "").strip().lower()
    if not s:
        return set()
    out = set()
    for t in re.findall(r"[a-z]+[0-9]*", s):
        if t in _영문회사표:
            out.add(_영문회사표[t])
        else:
            base = re.sub(r"[0-9]+$", "", t)
            if base in _영문회사표 and base not in ("o", "sol"):
                out.add(_영문회사표[base])
    for 회사, 식 in _한글회사식:
        if 식.search(s):
            out.add(회사)
    return out


def 회사들뽑기(값):
    목록 = 값 if isinstance(값, list) else ([값] if isinstance(값, str) and 값.strip() else [])
    out = set()
    for 항목 in 목록:
        out |= 문자열회사들(항목)
    return out


def 눈회사(누가):
    뽑음 = list(문자열회사들(누가))
    return 뽑음[0] if len(뽑음) == 1 else None


def 눈신원(누가):
    s = re.sub(r"\s+", " ", str(누가 or "").strip().lower())
    if not s:
        return ""
    회사들 = 문자열회사들(s)
    if len(회사들) > 1:
        return ""
    영문토큰 = {re.sub(r"[0-9]+$", "", t) for t in re.findall(r"[a-z]+[0-9]*", s)} | set(re.findall(r"[a-z]+[0-9]*", s))
    매칭계통 = []
    for 이름, 영문들, 한글식 in _클로드계통:
        if (영문토큰 & set(영문들)) or 한글식.search(s):
            매칭계통.append(이름)
    if len(매칭계통) > 1:
        return ""
    if len(매칭계통) == 1:
        return 매칭계통[0]
    if len(회사들) == 1:
        return next(iter(회사들))
    return s


def 회차편폴더(회차, 정답=None):
    if isinstance(정답, dict) and isinstance(정답.get("편"), str) and 정답["편"].strip():
        return Path(정답["편"]).resolve()
    회차 = Path(회차).resolve()
    return 회차.parent.parent if 회차.parent.name == "검수" else 회차.parent


def 회차종류(정답):
    우리 = next((v for v in (정답.get("판") or {}).values() if isinstance(v, dict) and v.get("누구") == "우리"), None)
    종류 = str((우리 or {}).get("종류") or "").strip()
    return 종류 if 종류 in ("영상", "그림") else "영상"


def 편날짜읽기(편, seq):
    날짜m = re.search(r"(20\d{6})$", Path(편).name)
    if 날짜m:
        return 날짜m.group(1)
    만든날 = re.sub(r"\D", "", str((seq.get("편") or {}).get("만든날") or ""))[:8] if isinstance(seq.get("편"), dict) else ""
    return 만든날 if re.fullmatch(r"20\d{6}", 만든날) else ""


def JSON안전읽기(p):
    if not p.is_file():
        return {}
    try:
        obj = json.loads(p.read_text(encoding="utf-8-sig"))
        return obj if isinstance(obj, dict) else {}
    except (OSError, ValueError):
        return {}


def 편집참여회사(편):
    if not 편 or not Path(편).is_dir():
        return set()
    편 = Path(편).resolve()
    준비 = JSON안전읽기(편 / "게시" / "준비.json")
    seq = JSON안전읽기(편 / "컷표.json")
    편칸 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    합 = 회사들뽑기(준비.get("편집주전")) | 회사들뽑기(편칸.get("편집주전"))
    날짜 = 편날짜읽기(편, seq)
    컨셉 = str(seq.get("컨셉") or "").strip()
    if 날짜 >= 타사교차부터 and 컨셉 and 컨셉주전경로.is_file():
        사전 = JSON안전읽기(컨셉주전경로)
        줄 = ((사전.get("컨셉") or {}).get(컨셉)) or {}
        합 |= 회사들뽑기(줄.get("편집참여"))
    return 합


def 콘티참여회사(편):
    """3단계 이미지 콘티(그림 판) 회차는 전반전 콘티 · 지시문 제작에 참여한 회사를 제외한다."""
    if not 편 or not Path(편).is_dir():
        return set()
    편 = Path(편).resolve()
    seq = JSON안전읽기(편 / "컷표.json")
    편칸 = seq.get("편") if isinstance(seq.get("편"), dict) else {}
    명시 = 회사들뽑기(편칸.get("전반주전")) | 회사들뽑기(편칸.get("지시문작성자"))
    날짜 = 편날짜읽기(편, seq)
    컨셉 = str(seq.get("컨셉") or "").strip()
    if 날짜 >= 타사교차부터 and 컨셉 and 컨셉주전경로.is_file():
        사전 = JSON안전읽기(컨셉주전경로)
        줄 = ((사전.get("컨셉") or {}).get(컨셉)) or {}
        기본 = 회사들뽑기(줄.get("지시문주전")) or 회사들뽑기(줄.get("전반전"))
        공동 = len(기본) > 1 and "공동" in str(줄.get("방식") or "")
        if 공동 and (not 명시 or 명시.issubset(기본)):
            return 명시 | 기본
        if not 명시 and len(기본) == 1:
            return 기본
    return 명시


def 회차참여회사(편, 종류="영상"):
    return 콘티참여회사(편) if 종류 == "그림" else 편집참여회사(편)


def 답파일열쇠(답):
    if not isinstance(답, str) or not 답.strip():
        return None
    try:
        글 = unicodedata.normalize("NFC", Path(답).resolve().as_posix())
        return 글.lower() if os.name == "nt" else 글
    except OSError:
        return 답.strip()


def 독립눈목록(눈들, 참여회사, 타사필수=False):
    본신원 = set()
    본답파일 = set()
    역순선택 = []
    for x in reversed(눈들 or []):
        if not isinstance(x, dict) or not str(x.get("누가") or "").strip():
            continue
        c = 눈회사(x["누가"])
        신원 = 눈신원(x["누가"])
        if (참여회사 or 타사필수) and (not c or not 신원):
            continue
        if c and c in 참여회사:
            continue
        if not 신원 or 신원 in 본신원:
            continue
        답열쇠 = 답파일열쇠(x.get("답"))
        if 답열쇠 and 답열쇠 in 본답파일:
            continue
        본신원.add(신원)
        if 답열쇠:
            본답파일.add(답열쇠)
        역순선택.append(x)
    역순선택.reverse()
    return 역순선택


@contextmanager
def 회차잠금(회차, 한계초=30.0):
    잠금경로 = Path(회차) / ".기록.lock"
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
                    오류(f"기록 잠금을 {int(한계초)}초 동안 얻지 못했다: {잠금경로}")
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


def 깨끗한환경():
    env = dict(os.environ)
    for k in list(env):
        if k.upper().startswith(("OPENAI_", "ANTHROPIC_", "GEMINI_", "GOOGLE_")):
            env.pop(k, None)
    return env


def 눈gpt(argv):
    a = 인자들(argv)
    if not a["_"]:
        오류("눈gpt <회차 폴더>")
    회차 = Path(a["_"][0]).resolve()
    정답경로, 질문경로 = 회차 / "정답.json", 회차 / "질문.md"
    if not 정답경로.is_file() or not 질문경로.is_file():
        오류(f"회차 폴더에 정답.json · 질문.md가 없다: {회차}")
    정답 = json.loads(정답경로.read_text(encoding="utf-8"))
    if not 판그림해시일치(회차, 정답):
        오류("회차의 판 그림(판_*.jpg)과 정답.json이 일치하지 않는다 — 판을 다시 만든다")
    기대판지문 = 정답.get("판지문")
    편폴더 = 회차편폴더(회차, 정답)
    종류 = 회차종류(정답)
    참여 = 회차참여회사(편폴더, 종류)
    if "gpt" in 참여:
        단계글 = "전반 콘티 · 지시문 제작" if 종류 == "그림" else "후반 편집"
        오류(f"이 편은 GPT가 {단계글}에 참여해 {종류} 회차 최상급 대조의 독립 눈이 될 수 없다: {회차}")
    판그림 = [str(회차 / f"판_{이름}.jpg") for 이름 in sorted(정답.get("판") or {})]
    if not 판그림 or any(not Path(p).is_file() for p in 판그림):
        오류(f"판_*.jpg 그림이 빠졌다: {회차}")
    앞판그림상태 = 파일상태스냅샷(판그림)
    답경로 = 회차 / "답_gpt.md"
    뿌리 = Path(__file__).resolve().parent.parent
    스크립트 = (
        "const fs=require('node:fs'), { GPT묻기 }=require(process.argv[1]);"
        "const cfg=JSON.parse(fs.readFileSync(0,'utf8'));"
        "GPT묻기({ 그림들: cfg.images, 글: cfg.prompt, 답파일: cfg.out }).then(r=>{ console.log(JSON.stringify(r)); process.exit(r.결과==='받음'?0:r.꼴==='계정 없음'?3:4); });"
    )
    입력 = json.dumps({"images": 판그림, "prompt": 질문경로.read_text(encoding="utf-8"), "out": str(답경로)}, ensure_ascii=False)
    try:
        r = subprocess.run(["node", "-e", 스크립트, str(뿌리 / "tools" / "lib" / "그림눈.js")], input=입력, capture_output=True, text=True, encoding="utf-8", env=깨끗한환경(), timeout=960)
    except subprocess.TimeoutExpired:
        print("최상급대조 눈gpt 막힘: 시간 초과(960s)", file=sys.stderr)
        return 4
    if r.returncode != 0:
        요약 = r.stdout.strip().splitlines()[-1] if r.stdout.strip() else (r.stderr.strip() or f"종료 {r.returncode}")
        print(f"최상급대조 눈gpt 막힘: {요약}", file=sys.stderr)
        return 3 if r.returncode == 3 else 4
    if any(not Path(p).is_file() for p in 판그림) or 파일상태스냅샷(판그림) != 앞판그림상태:
        오류("눈gpt 실행 중 판_*.jpg 그림이 바뀌었다 — 새 판으로 다시 실행한다")
    적기인자 = [str(회차), "--누가", "gpt", "--답", str(답경로)]
    if 기대판지문:
        적기인자.extend(["--기대판지문", str(기대판지문)])
    return 적기(적기인자)


def main(argv):
    if not argv or argv[0] not in ("판", "눈gpt", "적기", "보기"):
        print(__doc__)
        return 3
    return {"판": 판, "눈gpt": 눈gpt, "적기": 적기, "보기": 보기}[argv[0]](argv[1:])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
