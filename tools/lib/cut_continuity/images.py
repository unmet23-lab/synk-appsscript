"""시작 그림과 받은 판의 재사용, 파일과 꾸러미의 굽기 전 설정 검사."""

import json
import os
import re
import struct
import unicodedata
import zlib
from pathlib import Path

from .sheet import 빈칸, 편날짜, 열기, _그림열쇠, 같은판밝힘, 컷표읽기
from .transitions import 개연성강화부터
from .review import 판정보


def _파일지문(p):
    """파일 내용의 sha1(못 읽으면 None) — 이름이 달라도 같은 그림인지 본다(tools/lib/컷표읽기.py 파일지문)"""
    return 컷표읽기().파일지문(p)


def 시작그림들(d):
    """컷 한 줄의 「시작그림」 → 목록(글 하나 · 목록 모두 받는다)"""
    v = d.get("시작그림") if isinstance(d, dict) else None
    if isinstance(v, str): v = [v]
    return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def 옛틀잇단같은판(seq):
    """옛 틀 컷순서(SNS 편 · detail에 「영상」이나 「판」) — 이웃한 두 컷이 같은 받은 영상을 잘라 붙였나(50) → [(컷, 글)].
    2026-11-13 synkbrief B44 최종 확인 미흡: V7 한 판을 1.0 → 1.2 → 1.4배로, V4 한 판을 전체 → 1.15 → 1.3배로 잘라 이어
    「같은 구도로 사람이 갑자기 커지는 점프컷」이 됐는데, 옛 틀은 T17(같은 시작 그림 · 같은 판)을 돌지 않아 걸림 0으로 지나갔다.
    사이에 다른 판(인서트)을 끼운 되쓰기(V1 → V2 → V1)는 막지 않는다. 일부러 이은 컷은 같은판: "<까닭>"이나 이어찍기: true로 밝힌다."""
    det = [d for d in seq.get("detail") or [] if isinstance(d, dict)]
    out = []
    for p, d in zip(det, det[1:]):
        판 = lambda x: next((x[k].strip() for k in ("영상", "판") if isinstance(x.get(k), str) and x[k].strip()), None)
        a, b = 판(p), 판(d)
        if not a or a != b or p.get("cut") == d.get("cut") or 같은판밝힘(d) or d.get("이어찍기") is True: continue
        out.append((d.get("cut", "?"), f"앞 컷 {p.get('cut', '?')}과 같은 받은 영상 「{b}」를 잇달아 잘라 붙였다(50) — 같은 판을 배율만 바꿔 이으면 "
                    "사람이 갑자기 커지는 점프컷이다. 한 배율로 길게 두고 천천히 다가가거나, 사이에 각도가 다른 판(손 · 화면 · 다른 각도 근접)을 끼운다. "
                    "한 방을 일부러 둘로 자른 컷이면 같은판: \"<까닭>\"을 적는다"))
    return out


def 시작그림검사(seq, 폴더=None, 그림폴더=None, 읽은=None):
    """T17 — 서로 다른 두 컷이 같은 시작 그림 · 같은 받은 영상(판)을 쓰나(50) → [(등급, 컷, 글)].
    폴더(컷표가 있는 편 폴더)를 알면 칸에 적힌 파일을 읽어 이름이 달라도 같은 파일인지까지 보고(~ · 절대 경로는 폴더 없이도 읽는다 — 읽은 표의 그림경로),
    그림폴더(--그림)를 주면 칸이 빈 컷은 관문 판 도구가 여는 폴더 그림(<컷> · 파일 이름으로 바꾼 컷 · 가장 새 판)으로 견준다.
    같은 묶음에서 같은판으로 밝히지 않은 컷이 둘 이상이면 둘째부터 걸린다(누가 원래 컷인지는 묻지 않는다)."""
    k = 컷표읽기(); 읽은 = 읽은 or 열기(seq, 폴더, 그림폴더)
    컷들 = 읽은.컷들
    줄 = {c: 읽은.토막(c) for c in 컷들}
    밝힘 = {c: any(같은판밝힘(d) for d in 줄[c]) for c in 컷들}
    그림묶음, 판묶음, 빈 = {}, {}, []
    for c in 컷들:
        값 = list(dict.fromkeys(v for d in 줄[c] for v in 시작그림들(d)))
        후보 = []
        for v in 값:
            p = k.그림경로(v, 읽은.편)
            후보.append((p if p is not None and p.is_file() else None, v))
        if not 값:
            if not 밝힘[c]: 빈.append(c)
            g = 읽은.콘티그림(c)
            if g.경로 is not None: 후보.append((g.경로, g.경로.name))
        for f, 이름 in 후보:
            지문 = _파일지문(f) if f else None
            쓴 = 그림묶음.setdefault(("지문", 지문) if 지문 else ("이름", _그림열쇠(이름)), [])
            if not any(x[0] == c for x in 쓴): 쓴.append((c, 이름))   # 한 컷이 같은 그림을 두 번 적어도(첫 장 · 끝 장) 제 자신과 겹치는 것은 아니다
        for 판 in dict.fromkeys(읽은.판(d) for d in 줄[c]):   # 한 컷이 판을 둘 쓰면 둘 다 본다 — 다른 컷과 실제로 나눠 쓰는 판을 놓치지 않게(GB3)
            판묶음.setdefault(판, []).append((c, 판))
    까닭 = {}
    for 묶음, 무엇 in ((그림묶음, "시작 그림"), (판묶음, "받은 영상(판)")):
        for 쓴 in 묶음.values():
            안밝힘 = [(c, 이름) for c, 이름 in 쓴 if not 밝힘[c]]
            if len({c for c, _ in 쓴}) < 2 or len(안밝힘) < 2: continue
            첫컷, 첫이름 = 안밝힘[0]
            for c, 이름 in 안밝힘[1:]:
                같음 = f"「{이름}」" if _그림열쇠(이름) == _그림열쇠(첫이름) else f"「{이름}」 = 「{첫이름}」(이름만 다른 같은 파일)"
                까닭.setdefault(c, []).append(f"{첫컷} 컷과 같은 {무엇} {같음}")
    out = []
    for c in 컷들:
        if c not in 까닭: continue
        글꼴 = "(같은판은 true가 아니라 까닭을 글로 적는다) " if any(d.get("같은판") is True for d in 줄[c]) else ""
        out.append(("걸림", c, f"같은 시작 그림을 두 컷이 쓴다(50) — {' · '.join(dict.fromkeys(까닭[c]))}. 관객에겐 같은 장면이 되풀이된다: 뜻이 다른 새 구도의 그림으로 굽거나, "
                    f"한 판을 일부러 이어 쓰는 컷(한 방을 둘로 자른 컷)이면 {글꼴}같은판: \"<까닭>\"을 적는다"))
    if 빈:
        out.append(("주의", "표", f"「시작그림」 칸이 빈 컷 {len(빈)}개({' · '.join(빈[:6])}{' …' if len(빈) > 6 else ''}) — 이미지 콘티를 고른 뒤 컷마다 시작 그림 파일을 적는다(같은 시작 그림을 두 컷이 쓰는지 이 칸으로 본다 · 50)"))
    return out


# ───────── T39 굽기 전 전수 세팅(69 · 12-10) — 전 컷 기준 이미지와 얼굴 일관성을 확정하기 전에 영상을 굽거나 옛 시험본을 되쓰지 않는다 ─────────
_그림없는종류 = ("전환", "암전", "블랙", "끝카드", "엔드카드")
_옛시험본 = re.compile(r"시험굽기|시험판|(?<![a-z0-9])(?:test_|old_)", re.I)   # latest_ · gold_ 같은 이름은 시험본이 아니다


_판깨짐 = object()   # _판.json이 있는데 못 읽었다(GA6)


def _판덮음표(폴더):
    """<편>/영상지시문/_판.json → {판 id: 덮음 dict}. 없으면 {}, 있는데 못 읽거나 맨 위가 객체가 아니면 _판깨짐(GA6 — 빈 표로 삼키지 않는다)"""
    f = Path(폴더) / "영상지시문" / "_판.json"
    if not f.exists(): return {}
    try: v = json.loads(f.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError): return _판깨짐
    return {str(n): x for n, x in v.items() if isinstance(x, dict)} if isinstance(v, dict) else _판깨짐


_그림머리 = (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF87a", b"GIF89a", b"BM")


_PNG깊이 = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}
_PNG채널 = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
_Adam7 = ((0, 8, 0, 8), (4, 8, 0, 8), (0, 4, 4, 8), (2, 4, 0, 4), (0, 2, 2, 4), (1, 2, 0, 2), (0, 1, 1, 2))   # (x0, dx, y0, dy)


def _png온전한가(속):
    """r4 GA3 — PNG 바이트가 끝까지 온전한가: 청크 CRC · IHDR 값 · IEND · IDAT를 끝까지 풀어 나온 길이가 가로 · 세로 · 깊이로 센 길이와 꼭 같은가.
    PIL load()는 픽셀 행이 모자라거나 IDAT 도중 잘린 PNG를 0으로 채워 통과시키기도 해서 따로 센다. IEND 뒤 꼬리 바이트는 보지 않는다."""
    if not isinstance(속, (bytes, bytearray)) or not 속.startswith(b"\x89PNG\r\n\x1a\n"): return False
    자리, 끝, 첫, 머리, idats, 닫힘 = 8, len(속), True, None, [], False
    while 자리 + 8 <= 끝:
        길이, 종류 = struct.unpack(">I", 속[자리:자리 + 4])[0], 속[자리 + 4:자리 + 8]
        if 자리 + 12 + 길이 > 끝: return False
        자료 = 속[자리 + 8:자리 + 8 + 길이]
        if zlib.crc32(종류 + 자료) & 0xffffffff != struct.unpack(">I", 속[자리 + 8 + 길이:자리 + 12 + 길이])[0]: return False
        자리 += 12 + 길이
        if 첫:
            if 종류 != b"IHDR" or 길이 != 13: return False
            머리 = struct.unpack(">IIBBBBB", 자료); 첫 = False
        elif 종류 == b"IDAT": idats.append(자료)
        elif 종류 == b"IEND":
            if 길이 != 0: return False
            닫힘 = True; break
    if 머리 is None or not 닫힘 or not idats: return False
    w, h, 깊이, 색, 압축, 거름, 엮음 = 머리
    if not (w > 0 and h > 0 and 압축 == 0 and 거름 == 0 and 엮음 in (0, 1) and 깊이 in _PNG깊이.get(색, ())): return False
    try:
        dz = zlib.decompressobj(); raw = dz.decompress(b"".join(idats)) + dz.flush()
    except zlib.error:
        return False
    if not dz.eof: return False
    spp = _PNG채널[색]
    줄 = lambda pw: 1 + (pw * spp * 깊이 + 7) // 8
    if 엮음 == 0: 기대 = h * 줄(w)
    else: 기대 = sum(((h - y0 + dy - 1) // dy) * 줄((w - x0 + dx - 1) // dx) for x0, dx, y0, dy in _Adam7 if w > x0 and h > y0)
    return len(raw) == 기대


def 그림파일인가(q):
    """GA5 · GA12 — 크기가 0보다 크고 PNG · JPEG · WEBP · GIF · BMP 머리 바이트로 시작하며, 실제로 끝까지 풀리고 가로 · 세로가 0보다 큰 그림인가.
    머리 바이트만 맞고 본문이 잘린 파일(5바이트 JPEG · 8바이트 BMP · 깨진 PNG)은 그림이 아니다. PIL로 load()까지 풀고, PIL이 없으면 cv2로 푼다."""
    try:
        q = Path(q)
        if not q.is_file() or q.stat().st_size <= 0: return False
        with open(q, "rb") as fh: 머리 = fh.read(16)
    except (OSError, TypeError, ValueError):
        return False
    if not (any(머리.startswith(m) for m in _그림머리) or (머리[:4] == b"RIFF" and 머리[8:12] == b"WEBP")): return False
    if 머리.startswith(_그림머리[0]):
        try:
            if not _png온전한가(q.read_bytes()): return False   # r4 GA3 — 행이 모자라거나 IDAT 도중 잘린 PNG
        except OSError:
            return False
    try:
        from PIL import Image
    except ImportError:
        Image = None
    if Image is not None:
        try:
            with Image.open(q) as im:
                im.verify()
            with Image.open(q) as im:
                im.load()
                return im.size[0] > 0 and im.size[1] > 0
        except Exception:
            return False
    try:
        import cv2, numpy as np
    except ImportError:
        return False   # 풀어 볼 도구가 없으면 그림으로 믿지 않는다
    try:
        im = cv2.imdecode(np.fromfile(str(q), dtype=np.uint8), cv2.IMREAD_UNCHANGED)   # cv2.imread는 한글 경로를 못 연다 — 바이트로 읽어 푼다
    except Exception:
        return False
    return im is not None and im.shape[0] > 0 and im.shape[1] > 0


def _같은바이트(f, 후보들):
    """f가 후보 그림(있는 · 진짜 그림 파일) 가운데 하나와 바이트까지 같은가"""
    try: 속 = Path(f).read_bytes()
    except OSError: return False
    for q in 후보들:
        try:
            if q is not None and q.is_file() and 그림파일인가(q) and q.read_bytes() == 속: return True
        except OSError:
            continue
    return False


def _꾸러미폴더들(지시문):
    """--지시문 경로들 → _만든것.json이 든 꾸러미 폴더(경로 자체 · 판 폴더나 지시문.txt면 그 위)"""
    out = []
    for v in 지시문 or []:
        if not isinstance(v, (str, os.PathLike)): continue
        q = Path(os.path.abspath(str(v)))
        for c in ((q, q.parent) if q.is_dir() else (q.parent, q.parent.parent)):
            if (c / "_만든것.json").is_file() and c not in out: out.append(c); break
    return out


def 굽기전세팅검사(seq, 폴더=None, 읽은=None, 파일누락주의=False, 지시문=None):
    """T39 — 새 편(개연성강화부터)의 모든 장면 컷에 실제 있는 시작 그림이 있나, 옛 시험본을 까닭 없이 되쓰나(69) → [(등급, 컷, 글)].
    한 컷을 여러 토막으로 적었으면 같은 판인 토막 가운데 하나에만 적어도 된다(같은 컷이라도 판이 다르면 판마다 적는다 — GA5).
    <편>/영상지시문/_판.json이 그 판의 「시작그림」을 덮어쓰면 그 그림도 같은 기준으로 본다(꾸러미가 실제로 굽는 그림 — GA4).
    _판.json 항목은 판 주인 컷이 있거나 「컷」(글 · 목록)이 컷표의 컷을 가리키면 본다(GA2). _판.json이 있는데 깨졌으면 걸림(GA6).
    지시문(--지시문 꾸러미 경로들)을 주면 꾸러미 _만든것.json이 적은 실제 시작 그림도 본다(GA1).
    파일은 크기가 있고 그림 머리 바이트(PNG · JPEG · WEBP · GIF · BMP)로 시작해야 있는 것으로 본다(GA5).
    폴더를 모르거나 폴더가 디스크에 없으면 파일이 있는지는 보지 않는다.
    「재활용까닭」은 옛 시험본을 쓰는 까닭이지 없는 파일의 까닭이 아니다 — 파일이 없으면 까닭이 있어도 걸림.
    컷표 줄의 「재활용까닭」은 그 줄의 그림과 같은 경로일 때만 덮어쓴 그림에 이어진다 — 다른 경로로 덮어쓰면 덮음 항목에 까닭을 따로 적는다(GA3).
    사람 없는 전환 · 끝카드 예외는 인물 · 그림인물 · 끝그림인물이 모두 빈 컷만이다(GA4).
    파일누락주의: 그림을 굽기 전 단계(CLI에서 표만 보거나 --그림지시문만 준 실행 — 콘티 · 이미지 지시문 단계)는 「파일이 없다」만 주의로 낮춘다(GA2).
    칸 누락 · 옛 시험본은 그대로 걸림이고, 기본값(크레딧내기 · 드리미나내기의 굽기전, --그림 · --지시문 · --받음 · --영상 · 관문)은 파일 누락도 걸림이다."""
    날짜 = 편날짜(seq, 폴더)
    if not (날짜 and 날짜 >= 개연성강화부터): return []
    k = 컷표읽기(); 편 = Path(os.path.abspath(str(폴더))) if 폴더 is not None and Path(폴더).is_dir() else None
    편앞 = {f"{q.as_posix()}/" for q in ((편, 편.resolve()) if 편 is not None else ())}
    det = [d for d in (seq.get("detail") or []) if isinstance(d, dict)]
    판열쇠 = lambda d: (d.get("cut"), k.판(d))
    있는판 = {판열쇠(d) for d in det if isinstance(d.get("cut"), str) and 시작그림들(d)}
    컷들 = {d.get("cut") for d in det if isinstance(d.get("cut"), str)}

    def 자리(v):
        """그림 글 → 견줄 열쇠(같은 파일이면 같다)"""
        글 = unicodedata.normalize("NFC", str(v)).strip().replace("\\", "/")
        q = k.그림경로(글, 편) if 편 is not None else None
        return os.path.normcase(os.path.abspath(str(q))) if q is not None else 글

    def 그림탈(그림들, 까닭):
        """까닭: bool 또는 그림 글 → bool"""
        탈, 없음 = [], []
        for v in 그림들:
            글 = unicodedata.normalize("NFC", v).replace("\\", "/")
            견줄글 = next((글[len(a):] for a in 편앞 if 글.startswith(a)), 글)   # 절대 경로면 편 폴더 안쪽 이름만 본다
            있는까닭 = 까닭(v) if callable(까닭) else 까닭
            if not 있는까닭 and _옛시험본.search(견줄글): 탈.append(f"「{v}」 옛 시험본인데 「재활용까닭」이 없다")
            if 편 is None:
                continue
            후보 = [q for q in (k.그림경로(v, 편), k.그림경로(v.replace("\\", "/"), 편)) if q is not None]
            if not any(q.is_file() for q in 후보):
                (없음 if 파일누락주의 else 탈).append(f"「{v}」 파일이 없다")
            elif not any(그림파일인가(q) for q in 후보):
                탈.append(f"「{v}」 그림 파일이 아니다(빈 파일이거나 PNG · JPEG · WEBP · GIF · BMP가 아니다)")
        return 탈, 없음

    def 낼(cut, 탈, 없음, 어디=""):
        if 탈:
            out.append(("걸림", cut, f"시작그림 누락 또는 미검증 옛 시험본 임의 재활용(69 · T39){어디} — {' · '.join(탈)}. 이 편의 전 컷 기준 이미지를 새로 확정하고, "
                        "검증을 마친 시험본을 일부러 쓰면 「재활용까닭」을 적는다"))
        if 없음:
            out.append(("주의", cut, f"시작그림 파일이 아직 없다(69 · T39){어디} — {' · '.join(없음)}. 콘티 · 이미지 지시문 단계라 주의로 두고, 굽고 나면 --그림으로 다시 본다(그때는 걸림)"))

    까닭있음 = lambda d: isinstance(d.get("재활용까닭"), str) and not 빈칸(d.get("재활용까닭"))
    사람있음 = lambda d: bool(d.get("인물") or d.get("그림인물") or d.get("끝그림인물"))
    out, 본, 본그림 = [], set(), set()
    for i, d in enumerate(det):
        cut = str(d.get("cut", f"#{i + 1}")); 그림들 = 시작그림들(d)
        if not 그림들:
            카드 = not 사람있음(d) and isinstance(d.get("종류"), str) and any(w in d["종류"] for w in _그림없는종류)
            열쇠 = 판열쇠(d)
            if 열쇠 in 있는판 or 카드 or 열쇠 in 본: continue
            본.add(열쇠)
            out.append(("걸림", cut, "굽기 전 전수 시작그림 누락(69 · T39) — 영상 출력 전 전 컷 기준 이미지와 얼굴 일관성 대조를 먼저 마친다"
                        + (f"(판 「{열쇠[1]}」)" if 열쇠[1] != d.get("cut") else "")))
            continue
        본그림.update((str(k.판(d)), 자리(v)) for v in 그림들)   # r4 GA1 · A1 — 판마다(C2가 본 그림을 C2b가 빌리지 않는다)
        낼(cut, *그림탈(그림들, 까닭있음(d)))
    if 편 is None: return out

    def 판줄(판id):
        """그 판의 컷표 줄 — k.판(d)가 판 id인 줄만(다른 판 C2의 까닭을 대안 판 C2b가 빌려 쓰지 않는다 · GA7)"""
        return [d for d in det if k.판(d) == 판id]

    def 표까닭(판id, 판컷=(), 덮음=None):
        """GA3 · GA7 — 덮음 항목 자체의 까닭, 아니면 같은 판 · 같은 경로 그림을 적은 컷표 줄의 까닭만"""
        줄들 = 판줄(판id)
        def 까닭(v):
            if 덮음 is not None and 까닭있음(덮음): return True
            열쇠 = 자리(v)
            return any(까닭있음(d) and any(자리(x) == 열쇠 for x in 시작그림들(d)) for d in 줄들)
        return 까닭

    def 컷목록(v):
        v = [v] if isinstance(v, str) else v
        return [x.strip() for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []

    # GA4 · GA2 · GA6 — _판.json이 판의 시작 그림을 덮어쓰면 꾸러미는 그 그림을 굽는다. 컷표에 있는 판(주인 컷 · 「컷」이 가리키는 컷)만 본다
    덮음표 = _판덮음표(편)
    if 덮음표 is _판깨짐:
        out.append(("걸림", "표", "영상지시문/_판.json이 깨져 시작그림 덮어쓰기를 확인할 수 없다(69 · T39) — JSON을 고친다"))
        덮음표 = {}
    읽은 = 읽은 or (열기(seq, 폴더) if 덮음표 or 지시문 else None)
    for 판id, 덮음 in 덮음표.items():
        판컷 = [c for c in 컷목록(덮음.get("컷")) if c in 컷들]
        주인 = 읽은.판주인(판id) or (판컷[0] if 판컷 else None)
        if 주인 is None or 덮음.get("소리만") is True: continue
        그림들 = k.그림글들(덮음)
        if not 그림들: continue
        본그림.update((str(판id), 자리(v)) for v in 그림들)
        낼(str(주인), *그림탈(그림들, 표까닭(판id, 판컷, 덮음)), 어디=f" · 영상지시문/_판.json 「{판id}」")
    # GA1 — 꾸러미 _만든것.json이 적은 실제 시작 그림(꾸러미를 지은 때의 그림)
    for 꾸러미 in _꾸러미폴더들(지시문):
        try: 기록 = (json.loads((꾸러미 / "_만든것.json").read_text(encoding="utf-8-sig")).get("원천") or {}).get("시작") or {}
        except (OSError, ValueError, AttributeError): 기록 = None
        if not isinstance(기록, dict):
            out.append(("걸림", "표", f"꾸러미 {꾸러미.name}/_만든것.json을 읽지 못해 실제 시작그림을 확인할 수 없다(69 · T39) — 꾸러미를 다시 짓는다")); continue
        try: 순서 = {str(b.get("id")): b for b in json.loads((꾸러미 / "_순서.json").read_text(encoding="utf-8-sig")) if isinstance(b, dict)}
        except (OSError, ValueError, TypeError, AttributeError): 순서 = {}
        for 판id, 한 in 기록.items():
            if not isinstance(한, dict): continue
            줄 = 순서.get(str(판id)) or {}
            덮음 = 덮음표.get(str(판id))
            판폴더 = 꾸러미 / str(줄.get("폴더")) if isinstance(줄.get("폴더"), str) and 줄.get("폴더").strip() else None
            꾸러미그림 = None
            if 판폴더 is not None and 판폴더.is_dir():
                꾸러미그림 = next((g for g in sorted(판폴더.iterdir()) if g.is_file() and "시작" in g.stem and g.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp")), None)
            글 = 한.get("글") if isinstance(한.get("글"), str) and 한["글"].strip() else None
            # GA11 — 꾸러미에 시작 그림 파일이 있거나 _만든것.json에 시작 그림 원본이 적혀 있으면, 지금 _판.json · _순서.json이 소리만이어도 본다
            #   (예전에는 소리만이면 건너뛰었다. 적힌 원본 글이 없으면 견줄 그림 경로가 없어 넘어간다 — 그림 없는 소리만 판이 여기 든다)
            if 글 is None: continue
            판컷 = [c for c in 컷목록(줄.get("컷")) + 컷목록((덮음 or {}).get("컷")) if c in 컷들]
            주인 = 읽은.판주인(str(판id)) or (판컷[0] if 판컷 else None)
            if 주인 is None: continue
            if (str(판id), 자리(글)) in 본그림: continue   # 같은 판을 컷표 · _판.json으로 이미 본 그림(r4 GA1 — 판 열쇠)
            # GA8 · r4 GA2 — 덮지 않은 그림이고 꾸러미에 복사된 시작 그림이 지금 컷표의 정상 시작 그림과 바이트까지 같으면 지나간다
            #   (옛 경로에 무엇이 남아 있든 상관없다 — 실제로 구울 그림이 지금 정상 그림과 같다. 옛 시험본 이름은 편 폴더 안쪽 이름으로 본다)
            글정규 = unicodedata.normalize("NFC", 글).replace("\\", "/")
            견줄글 = next((글정규[len(a):] for a in 편앞 if 글정규.startswith(a)), 글정규)
            if (한.get("덮음") is not True and 꾸러미그림 is not None and not _옛시험본.search(견줄글)
                    and _같은바이트(꾸러미그림, [k.그림경로(v, 편) for d in (판줄(str(판id)) or [d for d in det if d.get("cut") in ([주인] + 판컷)]) for v in 시작그림들(d)])):
                continue
            본그림.add((str(판id), 자리(글)))
            같은덮음 = 덮음 if isinstance(덮음, dict) and any(자리(x) == 자리(글) for x in k.그림글들(덮음)) else None
            낼(str(주인), *그림탈([글], 표까닭(str(판id), 판컷, 같은덮음)), 어디=f" · 꾸러미 {꾸러미.name}/_만든것.json 「{판id}」")
    return out


def 꾸러미시작그림(seq, 판들):
    """--지시문 <꾸러미> — 판 폴더의 시작 그림 파일(1_시작.png처럼 이름에 「시작」이 든 그림)이 서로 다른 컷의 판 사이에 같은가(50) → [(등급, 판 id, 글)].
    같은 컷의 대안 판(C2 · C2b)끼리는 같은 시작 그림이 맞다. 컷표 그 컷에 같은판을 밝혔으면 지나간다. 소리만 쓰는 판 · 프리비즈 판 · 컷표에 없는 판은 보지 않는다."""
    밝힘 = {d.get("cut") for d in seq.get("detail") or [] if 같은판밝힘(d)}
    본, out = {}, []
    for 판 in 판들:
        f = Path(판["파일"])
        if f.name != "지시문.txt" or not f.parent.is_dir(): continue   # 판 폴더가 따로 없는 글 파일
        정보 = 판정보(판["판"], seq)
        if 정보["소리만"] or 정보["프리비즈"] or not 정보["컷들"]: continue
        for g in sorted(f.parent.iterdir()):
            if not (g.is_file() and "시작" in g.stem and g.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")): continue
            지문 = _파일지문(g)
            if not 지문: continue
            for 앞id, 앞컷 in 본.get(지문, []):
                if set(앞컷) & set(정보["컷들"]) or 밝힘 & (set(앞컷) | set(정보["컷들"])): continue
                out.append(("걸림", 판["id"], f"(시작 그림) 판 {앞id}(컷 {' · '.join(앞컷)})와 시작 그림 파일이 같다({g.name}) — 같은 시작 그림에서 서로 다른 두 컷을 뽑으면 관객에겐 같은 장면이다(50). "
                            f"뜻이 다른 새 구도의 그림으로 굽거나, 한 판을 일부러 이어 쓰는 컷이면 컷표 그 컷에 같은판: \"<까닭>\""))
                break
            본.setdefault(지문, []).append((판["id"], 정보["컷들"]))
    return out


def 꾸러미그림대조(seq, 폴더, 판들):
    """꾸러미의 시작 그림(판 폴더의 1_시작.*)이 지금 구울 그림과 같은가 → [(등급, 판 id, 글)](11-30 — 설계 검토가 미룬 넷의 하나).
    판들: [(판 id, 판 폴더, 컷들)]. 구울 그림은 꾸러미 도구와 같은 곳에서 고른다 — 꾸러미의 _만든것.json이 _판.json 덮음으로 적었다고 한 판은 그 그림,
    기록이 없으면 <편>/영상지시문/_판.json의 「시작그림」, 둘 다 없으면 읽은 표의 구울그림(판 주인 컷의 콘티 그림 · 칸에 적은 그림만).
    꾸러미를 지은 뒤 그림을 다시 굽거나 컷표가 다른 그림을 가리키면 꾸러미는 옛 그림을 굽는다 — 걸림이고, 꾸러미를 다시 지으면 풀린다.
    --지시문 <꾸러미>(지시문항목)와 크레딧내기.py의 굽기전이 같은 함수를 부른다."""
    if not 판들 or 폴더 is None: return []   # 편 폴더를 모르면 칸의 상대 경로를 풀지 못한다 — 견주지 않는다
    k = 컷표읽기(); 폴더 = Path(폴더); 읽은 = 열기(seq, 폴더)
    덮음표 = {}
    if (폴더 / "영상지시문" / "_판.json").is_file():
        try: 덮음표 = json.loads((폴더 / "영상지시문" / "_판.json").read_text(encoding="utf-8-sig"))
        except (OSError, ValueError): 덮음표 = {}
    기록들, out = {}, []
    for 판id, 판폴더, 컷들 in 판들:
        판폴더 = Path(판폴더)
        시작 = next((g for g in sorted(판폴더.glob("1_시작.*")) if g.is_file() and g.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")), None) if 판폴더.is_dir() else None
        if 시작 is None: continue   # 시작 그림이 없는 판은 꾸러미 도구 · 다른 검사가 건다
        if 판폴더.parent not in 기록들:
            try: 기록들[판폴더.parent] = ((json.loads((판폴더.parent / "_만든것.json").read_text(encoding="utf-8-sig")).get("원천") or {}).get("시작") or {})
            except (OSError, ValueError, AttributeError): 기록들[판폴더.parent] = {}
        기록 = 기록들[판폴더.parent].get(str(판id)) if isinstance(기록들[판폴더.parent], dict) else None
        덮음 = 덮음표.get(str(판id)) if isinstance(덮음표, dict) else None
        if isinstance(기록, dict) and 기록.get("덮음") and isinstance(기록.get("글"), str):
            글 = 기록["글"]; 기대 = k.그림경로(글, 폴더); 어디 = "_판.json 「시작그림」"
        elif not (isinstance(기록, dict) and "덮음" in 기록) and isinstance(덮음, dict) and k.그림글들(덮음):   # 꾸러미 기록이 「덮음 아님」이면 기본 폴더의 _판.json을 따르지 않는다(GA6)
            글 = k.그림글들(덮음)[0]; 기대 = k.그림경로(글, 폴더); 어디 = "_판.json 「시작그림」"
        else:
            g = 읽은.구울그림(str(판id), (list(컷들) or [None])[0])
            글 = g.글; 기대 = g.경로 if g.어디서 == "칸" else None; 어디 = "컷표 「시작그림」"
        기대지문 = k.파일지문(기대) if 기대 is not None and Path(기대).is_file() else None
        if 기대지문 is None:
            out.append(("걸림", str(판id), f"(꾸러미 그림) 꾸러미의 시작 그림({시작.name})과 견줄 구울 그림이 없다 — {어디}{f'의 {글}' if 글 else '이 비었다'}. "
                        "표의 그림을 고친 뒤 tools/꾸러미만들기.py <편> --실행으로 꾸러미를 다시 짓는다"))
        elif k.파일지문(시작) != 기대지문:
            out.append(("걸림", str(판id), f"(꾸러미 그림) 꾸러미의 시작 그림({시작.name})이 지금 구울 그림({Path(기대).name} · {어디})과 다르다 — 꾸러미를 지은 뒤 그림을 다시 굽었거나 "
                        "컷표가 다른 그림을 가리킨다. 이대로 내면 옛 그림을 굽는다 — tools/꾸러미만들기.py <편> --실행으로 꾸러미를 다시 짓는다"))
    return out
