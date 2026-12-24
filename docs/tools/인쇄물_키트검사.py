# -*- coding: utf-8 -*-
"""
SYNK 인쇄물 검사 — 만들어진 PDF 를 직접 열어 브랜드 키트 준수를 판정한다.

「고쳤다」는 소스가 아니라 결과물로 증명한다. 소스 CSS 를 문자열로 검색하면 거짓 음성이
난다(색을 rgb 숫자로 쓰거나 폰트가 조용히 폴백해도 CSS 는 멀쩡하다).

⚠ 단 결과물 검사도 양방향으로 틀린다. 초판이 그랬다 —
   **리소스 목록**을 읽고 Arial·Courier·Type3 를 「폴백 발생」이라 판정했는데, 실제로는
   Tf 로 선택된 적이 없는 미사용 리소스였다(브라우저가 넣어두기만 한 것). 색도 마찬가지로
   `0 g` 같은 초기화 연산이 칠한 적 없는 검정을 92회로 세게 만들었다.
   그래서 이 검사기는 선언이 아니라 **실사용**을 읽는다 — 컨텐츠 스트림을 해석해
   Tf 로 선택되고 Tj/TJ 로 그려진 폰트, 그리고 실제 페인트 연산에 걸린 색만 센다.

   세 번째 결함(08-04 발표물 6종 검사에서 실측): scn 의 **이름 피연산자(Pattern)** 를 몰라
   `/Pattern cs /P117 scn … re f` 를 「초기 상태 검정 페인트」로 오인했다 — 크롬은 CSS
   radial-gradient 도트를 타일링 패턴으로 낸다. 이번엔 「실패」 쪽으로 샜지만(안전한 방향)
   가드가 실작업을 벌주면 사람이 가드를 끈다. 지금은 패턴 정의를 열어 **패턴이 실제로 칠할
   색**을 센다. 회귀 = `--selftest` — 그걸 CI 에서 발화시키던 tests/인쇄물키트검사.test.js(⚠삭제됨 e75fc7fc 2026-08-19 — 지금 없다) 는 걷혔다: 지금은 손으로 부른다.

   네 번째 결함(12-17 앱 소개서 실측): 색 축이 옛 토큰 킷(`docs/디자인_토큰.json` 「색.킷」 — 펠트·코랄과
   Loom 지면 층)만 허용 색으로 알았다. 12-09 부터 새 지면의 바닥선은 대표 홈페이지 시안이다(DESIGN.md 1절과 2절 —
   순수 흑 #0a0a0a·#0b0b0b ↔ 순수 백, 1px 헤어라인, 노랑 #fed027 절제). 그 바닥선으로 지은 나의 서울 드라마
   소개서가 「키트 밖 색 9종」(#0B0B0B·#F4F5F8·#6B6B6B·#8B7BFF…), PATH 소개서가 15종으로 FAIL 이 났다.
   종이는 바닥선 그대로인데 판정만 빨간, 또 하나의 «주인 없는 적색»이었다. 그래서 드라마 소개서는 색 축을
   참고로만 보았고 미리 서울 소개서는 글꼴 축만 판정에 썼다 — 가드가 실작업을 벌주면 사람이 가드를 끈다
   (세 번째 결함과 같은 꼴).
   토큰 킷에 바닥선 값을 더하지 않았다. 토큰 값 개정은 유호님 확정으로만 하고(토큰 `_규약`), 킷 개수는
   tests/브랜드값.test.js 가 잠근다. 그래서 판을 둘로 나눴다(`--판`).
     · 바닥선(기본) — 무채(R=G=B), 바닥선을 정한 날(12-09)의 시안 다섯 파일(base.css ·
       site/site.css · index · ent · shift)의 유채색, 통합 로고 정본 SVG 의 칠, 그리고 이 지면이 앱 정본에서
       가져와 `--앱색` 으로 밝힌 색. 앞의 셋은 정본에서 «캔다» — 손 목록이 없다.
       무채를 R=G=B 로 좁게 잡는 까닭: 바닥선 시안의 중립색이 모두 R=G=B 이고, 「거의 회색」으로 넓히면
       09-19 에 퇴역한 크림 종이 #FBF7F0 같은 베이지가 무채로 샌다(docs/디자인/말씀_원문.md 09-19 「새 바탕에
       크림색이나 베이지색을 덧씌우지 않는다」).
       앱 색을 짐작하지 않는 까닭: 「유채색이 한 가족뿐이면 그게 앱 색」으로 두면 잘못 들어간 색 하나
       (네온·크림)가 그대로 앱 색이 된다. 어느 색이 어느 앱 정본에서 왔는지는 지은 사람만 안다.
       옛 킷의 형광 연두(Lime 줄)는 바닥선이 막는 네온이라 `--앱색` 으로 밝혀도 걸린다.
     · 킷 — 옛 펠트·코랄 킷으로 지은 지면(docs/발표물 01~11, 그 10번 지면을 채워 굽는
       tools/상담결과조판.js 의 종이)을 잴 때. 판정은 전과 같다.
       (12-17 실측: docs/발표물 의 옛 일곱 벌은 09-19 퇴역 종이 #FBF7F0 하나로 이미 FAIL 이었다 — 기본을
       바꿔 새로 깨진 것은 없고, `--판 킷` 출력은 고치기 전 검사기와 열 벌 모두 글자 그대로 같다.)

판정 3축:
  ① 쪽수  — 정해진 쪽수와 정확히 일치하는가
  ② 폰트  — 실제로 그린 서체가 브랜드 3종뿐인가 (Type3·Courier·Malgun = 폴백의 증거)
  ③ 색    — 실제로 칠한 색이 전부 그 판(바닥선 · 킷) 안인가, 금지색이 없는가
            (개수는 여기 적지 않는다 — 정본이 안다. 「19색」을 박아 뒀더니 색이 늘자 거짓이 됐다)

쓰는 법:
  python docs/tools/인쇄물_키트검사.py <file.pdf> [--pages 1] [--판 바닥선|킷] [--앱색 8B7BFF,F4F5F8] [--forbid lime,kc] [-v]
    --앱색 은 # 을 빼고 적어도 된다(셸이 # 뒤를 주석으로 먹지 않게). 밝힌 색의 앱 정본은 보고에 함께 적는다.
  예) SYNK LEVEL(옛 나의 서울 드라마) 소개서 — 드라마 장면 정본(docs/디자인/드라마_장면/README.md)의 글자 #f4f5f8 · 보라 #8b7bff:
      python docs/tools/인쇄물_키트검사.py docs/발표물/앱소개서_LEVEL_16x9.pdf --pages 13 --앱색 8B7BFF,F4F5F8
"""

import argparse
import functools
import json
import re
import sys
from collections import Counter
from pathlib import Path

from pypdf import PdfReader
from pypdf.generic import IndirectObject

# 킷 색은 **여기 적지 않는다** — `docs/디자인_토큰.json` 에서 파생한다.
# 2026-08-07 실증: 이 파일이 손으로 19색을 들고 있는 사이 킷이 23색이 됐고(Slate 2색·Lime 2·
# Emerald), 새 회색으로 조판한 PDF 가 「키트 밖 색 2종」으로 **거짓 FAIL** 이 났다.
# 같은 드리프트를 `tools/브랜드렌더린트.js` 가 먼저 밟아 파생으로 고쳤는데 이 파이썬 사본만
# 남아 있었다 — 토큰의 `_규약` 소비자 목록에도 빠져 있다.
_토큰 = json.loads((Path(__file__).resolve().parents[1] / "디자인_토큰.json").read_text(encoding="utf-8"))
KIT = {c["hex"].upper(): c["이름"] for c in _토큰["색"]["킷"]}
NEUTRAL = {"#FFFFFF": "백지"}          # 종이 자체 — 잉크가 아니다

# 직책(전용 구역)은 파생하지 않는다 — 「어디에 쓰나」는 토큰의 `직책` 산문에만 있고,
# Lime 2·Emerald 의 구역 경계는 아직 미결이다(F153: 구역 선택자가 없어 렌더린트도 Lime 을
# 일부러 뺐다). 손 목록이되 킷 밖을 가리키면 아래 정합 검사가 죽인다.
GROUPS = {
    "lime": ["#C8FF3D"],                                    # 앱 전용(성장·획득)
    "kc": ["#FF3E88", "#FF6BA8", "#FFD447", "#4E7CFF"],     # Part 6 · 모드 C 전용
}
_미아 = [h for g in GROUPS.values() for h in g if h not in KIT]
if _미아:
    raise SystemExit("[키트검사] GROUPS 가 킷에 없는 색을 가리킨다(이름이 바뀌었거나 킷에서 빠졌다): "
                     + ", ".join(_미아))

# ── 바닥선 판 (2026-12-17 · 머리 주석 「네 번째 결함」) ──
# 바닥선 색도 «여기 적지 않는다» — 바닥선을 정한 날(12-09)의 시안 파일과 통합 로고 정본 SVG 에서 캔다.
# 시안이 옮겨지면 아래 경로를 고친다(못 읽으면 바닥선() 이 죽는다 — 빈 판으로 조용히 재지 않는다).
_문서 = Path(__file__).resolve().parents[1]
바닥선_시안 = _문서 / "디자인" / "synk.im_두줄기_리디자인_20261208" / "시안"
바닥선_파일 = ("base.css", "site/site.css", "site/index.html", "site/ent.html", "site/shift.html")
로고_정본 = _문서 / "디자인" / "브랜드로고_정본_20261209" / "svg"
# 옛 킷의 형광 연두 줄(Lime·Lime 2 — Loom 지면 층의 「성장(다크)」)은 바닥선이 막는 네온이다(DESIGN.md 2절
# 「네온 … 쓰지 않는다」). 이름으로 킷에서 캔다 — `--앱색` 으로 밝혀도 바닥선 판에서는 걸린다.
네온 = {h: n for h, n in KIT.items() if n.startswith("Lime")}
판이름 = {
    "바닥선": "바닥선 (DESIGN.md 2절 · 대표 홈페이지 시안과 로고 정본에서 캔 값)",
    "킷": "킷 (docs/디자인_토큰.json 「색.킷」 · 옛 펠트·코랄로 지은 지면)",
}

_HEX = re.compile(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9A-Za-z_-])")
_RGB = re.compile(r"rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)", re.I)
_SVG칠 = re.compile(r"""(?:fill|stroke|stop-color|color)\s*[=:]\s*["']?\s*#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b""", re.I)


def _정규(h):
    """'#fff' · '0a0a0a' → '#FFFFFF' · '#0A0A0A'. 그 꼴이 아니면 None."""
    h = (h or "").strip().lstrip("#")
    if not re.fullmatch(r"[0-9a-fA-F]{3}|[0-9a-fA-F]{6}", h):
        return None
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return "#" + h.upper()


def 무채(h):
    """R=G=B — 바닥선의 「순수 흑백」. 「거의 회색」은 넣지 않는다(크림 #FBF7F0 이 샌다)."""
    return h[1:3] == h[3:5] == h[5:7]


def _글속색(글):
    """CSS 글에서 칠 색을 모은다 — #rgb·#rrggbb 와 rgb()/rgba() 의 바탕색.
    알파는 세지 않는다: 크롬은 rgba 를 바탕색 + ExtGState(ca/CA) 로 싣고, 이 검사기도 바탕색을 센다."""
    색 = {_정규(m.group(1)) for m in _HEX.finditer(글)}
    for m in _RGB.finditer(글):
        r, g, b = (max(0, min(255, round(float(x)))) for x in m.groups())
        색.add("#%02X%02X%02X" % (r, g, b))
    색.discard(None)
    return 색


def _스타일만(html):
    """HTML 은 <style> 과 style="…" 안만 읽는다 — href="#add" 같은 고리 이름을 색으로 읽지 않게."""
    조각 = re.findall(r"<style[^>]*>(.*?)</style>", html, re.S | re.I)
    조각 += re.findall(r'style\s*=\s*"([^"]*)"', html, re.I)
    조각 += re.findall(r"style\s*=\s*'([^']*)'", html, re.I)
    return "\n".join(조각)


@functools.lru_cache(maxsize=None)
def 바닥선():
    """바닥선 정본에서 허용 색을 캔다 → (악센트{hex: 근거}, 로고{hex: 근거}, 무채표본{hex}).
    무채는 규칙(R=G=B)으로 재고, 무채표본은 그 규칙이 시안을 덮는지 selftest 가 보는 데만 쓴다."""
    악센트, 로고, 무채표본 = {}, {}, set()
    for 이름 in 바닥선_파일:
        p = 바닥선_시안 / 이름
        try:
            글 = p.read_text(encoding="utf-8")
        except OSError as e:
            raise SystemExit("[키트검사] 바닥선 정본을 못 읽었다: %s (%s) — 시안 자리가 바뀌었으면 바닥선_파일을 고친다"
                             % (p, e))
        if p.suffix == ".html":
            글 = _스타일만(글)
        for h in sorted(_글속색(글)):
            if 무채(h):
                무채표본.add(h)
            else:
                악센트.setdefault(h, "바닥선 " + 이름)
    svgs = sorted(로고_정본.glob("*.svg"))
    if not svgs:
        raise SystemExit("[키트검사] 로고 정본 SVG 를 못 찾았다: %s" % 로고_정본)
    for p in svgs:
        for m in _SVG칠.finditer(p.read_text(encoding="utf-8")):
            h = _정규(m.group(1))
            if h:
                로고.setdefault(h, "로고 정본 " + p.name)
    return 악센트, 로고, frozenset(무채표본)


def 색판정(칠, 판="바닥선", 앱색=(), 금지=None):
    """칠한 색 Counter → (줄[(hex, 횟수, 꼬리표)], 실패[str], 밖[(hex, 횟수)]).
    출력과 떼어 둔 까닭: selftest 가 PDF 없이 판정만 물을 수 있게."""
    금지 = 금지 or {}
    앱색 = set(앱색)
    줄, 실패, 밖 = [], [], []
    악센트, 로고 = (바닥선()[:2] if 판 == "바닥선" else ({}, {}))
    for h, cnt in 칠.most_common():
        if 판 == "킷":
            if h in KIT:
                tag = KIT[h]
                if h in 금지:
                    실패.append("이 문서에 금지된 색 %s %s (%s 전용) x%d" % (h, tag, 금지[h], cnt))
                    tag += "  ← 금지"
            elif h in NEUTRAL:
                tag = NEUTRAL[h]
            else:
                tag = "← 키트 밖"
                밖.append((h, cnt))
        else:
            # 순서가 판정을 가른다 — 막는 색을 먼저 거른다(밝혀 둔 앱 색이라도 네온·금지는 걸린다).
            if h in 네온:
                tag = "← 네온 %s (바닥선이 막는다)" % 네온[h]
                실패.append("바닥선이 막는 네온 %s %s x%d — --앱색 으로도 열리지 않는다" % (h, 네온[h], cnt))
            elif h in 금지:
                tag = "← 금지 (%s 전용)" % 금지[h]
                실패.append("이 문서에 금지된 색 %s (%s 전용) x%d" % (h, 금지[h], cnt))
            elif 무채(h):
                tag = "무채"
            elif h in 악센트:
                tag = 악센트[h]
            elif h in 로고:
                tag = 로고[h]
            elif h in 앱색:
                tag = "앱 색 (--앱색 으로 밝힘)"
            else:
                tag = "← 바닥선 밖"
                밖.append((h, cnt))
        줄.append((h, cnt, tag))
    if 밖:
        실패.append("%s 밖 색 %d종: %s" % ("키트" if 판 == "킷" else "바닥선", len(밖),
                                         ", ".join("%s(x%d)" % o for o in 밖)))
    return 줄, 실패, 밖

BRAND_FONTS = ("intertight", "suit", "dmmono")

# 🔴 킷이 «일부러» 시스템 글꼴에 맡기는 가족 하나 — 그 두 글자에 한해서만 통과시킨다.
#   유호 확정 2026-08-31 「낫표 그거 킷에 박아줘」 · 정본 = docs/디자인_토큰.json 「서체.낫표교정」:
#     @font-face{font-family:'SYNK Bracket';src:local('Malgun Gothic'),…;unicode-range:U+300C-300D;}
#   낫표 「 」 는 Inter Tight 에 글리프가 없고 SUIT 이 그리면 0.396em 이라 옆 글자에 붙어
#   여는 따옴표로 오독된다(08-31 헤드리스 크롬 34px 실측 · 교정 뒤 0.571em).
#   ⇒ 이 가족이 그 두 글자를 그리는 것은 «폴백»이 아니라 킷 그대로다.
# ⚠ 그래서 이름만으로 통과시키지 않는다 — **그린 글자가 「」 안일 때만** 통과다.
#   이름만 보고 넘기면 이 가족이 다른 글자를 그리는 날(unicode-range 를 잘못 고친 날)
#   진짜 폴백이 이 문으로 조용히 지나간다.
# 실측 09-03: 이 칸이 없어 발표물 7벌 «전량»이 08-31 부터 FAIL 이었다 — 종이는 멀쩡한데
#   판정만 빨간, 주인 없는 적색이다.
# 🔴 이름을 «토큰에서 캔다» — 손으로 적으면 하나만 알게 된다(09-03 실측).
#   낫표교정은 `src:local('Malgun Gothic'),local('Apple SD Gothic Neo'),…` 로 «시스템 글꼴을 빌린다».
#   그 빌린 이름 중 어느 것이 PDF 에 적히는지는 그 기계에 무엇이 깔렸느냐로 갈린다 —
#   같은 지면이 SYNKBracket 으로 적히기도 하고 MalgunGothic 으로 적히기도 한다.
#   손 목록에 「synkbracket」 하나만 있었더니, 부품을 입힌 덱이 MalgunGothic 으로 적혀 빨개졌다.
#   종이는 멀쩡한데 판정만 빨간, 또 하나의 «주인 없는 적색»이었다.
#   ⚠ 넓히되 «글자 안일 때만» 통과다 — 이 가족이 낫표 밖을 그리면 그대로 적색이다.
def _낫표가족():
    이름들 = {"synkbracket"}
    try:
        교정 = _토큰.get("서체", {}).get("낫표교정", "")
        for m in re.finditer(r"local\(['\"]([^'\"]+)['\"]\)", 교정):
            이름들.add(m.group(1).replace(" ", "").replace("-", "").lower())
    except Exception:
        pass          # 토큰을 못 읽어도 검사는 돌아야 한다 — 그때는 좁은 목록으로 잰다
    return 이름들


SYSTEM_BY_DESIGN = {이름: set("「」") for 이름 in _낫표가족()}

DELIMS = " \t\r\n\f\x00/[]<>(){}%"


def tokens(data):
    i, n = 0, len(data)
    while i < n:
        c = data[i]
        if c in " \t\r\n\f\x00":
            i += 1
        elif c == "%":
            j = data.find("\n", i)
            i = n if j < 0 else j + 1
        elif c == "(":
            depth, j = 1, i + 1
            while j < n and depth:
                if data[j] == "\\":
                    j += 2
                    continue
                depth += (data[j] == "(") - (data[j] == ")")
                j += 1
            yield ("lit", data[i + 1:j - 1])
            i = j
        elif c == "<":
            if data[i:i + 2] == "<<":
                yield ("op", "<<")
                i += 2
            else:
                j = data.find(">", i)
                yield ("hex", data[i + 1:(n if j < 0 else j)])
                i = (n if j < 0 else j + 1)
        elif c == ">":
            yield ("op", ">>")
            i += 2 if data[i:i + 2] == ">>" else 1
        elif c in "[]{}":
            yield ("op", c)
            i += 1
        elif c == "/":
            j = i + 1
            while j < n and data[j] not in DELIMS:
                j += 1
            yield ("name", data[i + 1:j])
            i = j
        else:
            j = i
            while j < n and data[j] not in DELIMS:
                j += 1
            tok = data[i:j]
            i = j if j > i else i + 1
            try:
                yield ("num", float(tok))
            except ValueError:
                yield ("op", tok)


def hexof(*v):
    return "#" + "".join("%02X" % max(0, min(255, round(x * 255))) for x in v)


def cmyk(c, m, y, k):
    return hexof(*[(1 - x) * (1 - k) for x in (c, m, y)])


def basefont(fdict):
    bf = fdict.get("/BaseFont")
    if bf:
        return re.sub(r"^[A-Z]{6}\+", "", str(bf).lstrip("/"))
    if fdict.get("/Subtype") == "/Type3":
        # Type3 = 글리프를 그리는 절차. 패스면 진짜 윤곽선, 이미지면 래스터라 화질이 죽는다.
        return "Type3(벡터)" if type3_is_vector(fdict) else "Type3(래스터)"
    return "?"


def type3_is_vector(fdict):
    cp = fdict.get("/CharProcs")
    if not cp:
        return False
    try:
        for k in list(cp.keys())[:6]:
            s = cp[k].get_object().get_data().decode("latin-1", "replace")
            if "BI " in s or ("/Im" in s and "Do" in s):
                return False
    except Exception:
        return False
    return True


def _u16be(h):
    """UTF-16BE 16진 문자열 → 파이썬 문자열.

    코드유닛마다 chr() 하면 BMP 밖 글자(이모지)가 **lone surrogate 두 개**로 남는다. 그러면
    판정은 나오는데 위반 사유를 print 하는 순간 UnicodeEncodeError 로 죽는다 — 2026-08-07
    실측(인쇄본 16종 중 2종). 🔑 재는 층이 값을 깨뜨리면 「무엇이 위반인지」가 통째로 사라진다.
    """
    h = h[:len(h) - len(h) % 4]                       # 4자리 = 1 코드유닛 단위로만
    return bytes.fromhex(h).decode("utf-16-be", "replace")


def tounicode(fdict):
    """코드 → 유니코드 표. 이게 있어야 「그 폰트가 실제로 무슨 글자를 그렸나」를 읽을 수 있다."""
    m = {}
    tu = fdict.get("/ToUnicode")
    if tu is None:
        return m
    try:
        data = tu.get_object().get_data().decode("latin-1", "replace")
    except Exception:
        return m
    for blk in re.findall(r"beginbfchar(.*?)endbfchar", data, re.S):
        for a, b in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
            try:
                m[int(a, 16)] = _u16be(b)
            except Exception:
                pass
    for blk in re.findall(r"beginbfrange(.*?)endbfrange", data, re.S):
        for lo, hi, dst in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
            lo_i, hi_i, d = int(lo, 16), int(hi, 16), int(dst, 16)
            for k in range(lo_i, min(hi_i, lo_i + 512) + 1):
                m[k] = chr(d + (k - lo_i))
    if not m:   # 블록 표기가 아닌 CMap 도 있다 — 못 읽으면 판정을 못 하므로 느슨하게 한 번 더
        for a, b in re.findall(r"<([0-9A-Fa-f]{2,4})>\s*<([0-9A-Fa-f]{4,})>", data):
            try:
                m[int(a, 16)] = _u16be(b)
            except Exception:
                pass
    return m


def decode(raw, kind, tu):
    """PDF 문자열을 그 폰트의 ToUnicode 로 푼다. 못 풀면 U+FFFD 로 남겨 드러낸다."""
    if kind == "hex":
        h = re.sub(r"[^0-9A-Fa-f]", "", raw)
        codes = [int(h[i:i + 4], 16) for i in range(0, len(h) - 3, 4)]
    else:
        codes = [ord(c) for c in raw]
    return "".join(tu.get(c, "�") for c in codes)


def pattern_colors(po, resources, fonts_used, fills, strokes, depth, cache):
    """패턴이 실제로 칠할 색을 센다 — 타일링(1)은 내용 스트림 재귀, 셰이딩(2)은 함수 C0/C1."""
    try:
        pt = po.get("/PatternType")
        if pt == 1:
            run(po.get_data().decode("latin-1", "replace"),
                po.get("/Resources") or resources, fonts_used, fills, strokes, depth + 1, cache)
        elif pt == 2:
            sh = po.get("/Shading")
            if isinstance(sh, IndirectObject):
                sh = sh.get_object()
            fn = (sh or {}).get("/Function")
            if isinstance(fn, IndirectObject):
                fn = fn.get_object()
            fns = fn if isinstance(fn, list) else [fn] if fn is not None else []
            flat = []
            for f in fns:
                if isinstance(f, IndirectObject):
                    f = f.get_object()
                subs = f.get("/Functions") if hasattr(f, "get") else None
                flat.extend([s.get_object() if isinstance(s, IndirectObject) else s for s in subs] if subs else [f])
            for f in flat:
                for key in ("/C0", "/C1"):
                    arr = f.get(key) if hasattr(f, "get") else None
                    if arr is not None and len(arr) >= 3:
                        fills[hexof(*[float(x) for x in arr[:3]])] += 1
    except Exception:
        pass


def run(stream, resources, fonts_used, fills, strokes, depth=0, cache=None,
        init_fill="#000000", init_stroke="#000000"):
    """컨텐츠 스트림을 해석해 실제로 쓰인 폰트·색만 모은다. 폼 XObject 는 재귀(색 상태 상속)."""
    if depth > 6:
        return
    cache = {} if cache is None else cache
    fdict = (resources or {}).get("/Font") or {}
    xobjs = (resources or {}).get("/XObject") or {}

    st = []                            # 피연산자 (kind, val)
    fill, stroke = init_fill, init_stroke   # 페이지 스트림 = PDF 초기 검정 · XObject = 호출자 상태
    font, ftu = None, {}
    gstack = []
    # 크롬은 패턴 타일 이음새에 폭 ~0.00006유닛(0.00002mm) 짜리 봉합 rect 를 임의 색으로
    # 채운다 — 잉크 면적 0 이라 실체가 없다(05 로드맵에서 #333355·#404040 로 실측).
    # 경로가 「퇴화 rect 뿐」인 채우기는 세지 않는다. 스트로크는 퇴화 rect 라도 선이 찍히므로 그대로 센다.
    EPS = 0.05                         # PDF 유닛 · 실컨텐츠 최소 두께(≈0.3mm=0.85u)보다 훨씬 작다
    degen = None                       # None=경로 없음 · True=퇴화 rect 뿐 · False=실경로 있음

    for kind, val in tokens(stream):
        if kind in ("num", "name", "lit", "hex"):
            st.append((kind, val))
            continue
        op = val
        nums = [v for k, v in st if k == "num"]
        strs = [(k, v) for k, v in st if k in ("lit", "hex")]
        try:
            if op == "q":
                gstack.append((fill, stroke, font, ftu))
            elif op == "Q":
                if gstack:
                    fill, stroke, font, ftu = gstack.pop()
            elif op in ("rg", "RG") and len(nums) >= 3:
                c = hexof(*nums[-3:])
                fill, stroke = (c, stroke) if op == "rg" else (fill, c)
            elif op in ("g", "G") and len(nums) >= 1:
                c = hexof(nums[-1], nums[-1], nums[-1])
                fill, stroke = (c, stroke) if op == "g" else (fill, c)
            elif op in ("k", "K") and len(nums) >= 4:
                c = cmyk(*nums[-4:])
                fill, stroke = (c, stroke) if op == "k" else (fill, c)
            elif op in ("sc", "scn", "SC", "SCN"):
                # 이름 피연산자 = Pattern 색공간. 잉크는 패턴 정의 안에 있으므로 거기서 세고,
                # 현재 색은 센티널로 바꿔 페인트 연산에서 이중 계수·검정 오인을 막는다(3번째 결함).
                pname = next((v for k, v in st if k == "name"), None)
                if pname is not None:
                    pats = (resources or {}).get("/Pattern") or {}
                    po = pats.get("/" + str(pname))
                    if isinstance(po, IndirectObject):
                        po = po.get_object()
                    if po is not None:
                        pattern_colors(po, resources, fonts_used, fills, strokes, depth, cache)
                    c = "(pattern)"
                    fill, stroke = (c, stroke) if op in ("sc", "scn") else (fill, c)
                elif nums:
                    c = hexof(*nums[-3:]) if len(nums) >= 3 else hexof(nums[0], nums[0], nums[0])
                    fill, stroke = (c, stroke) if op in ("sc", "scn") else (fill, c)
            elif op == "Tf":
                key = next((v for k, v in st if k == "name"), None)
                d = fdict.get("/" + str(key))
                if isinstance(d, IndirectObject):
                    d = d.get_object()
                if d is not None:
                    cid = id(d)
                    if cid not in cache:
                        cache[cid] = (basefont(d), tounicode(d))
                    font, ftu = cache[cid]
                else:
                    font, ftu = "?", {}
            elif op in ("Tj", "TJ", "'", '"'):
                if font:
                    rec = fonts_used.setdefault(font, {"runs": 0, "chars": set()})
                    rec["runs"] += 1
                    for k, v in strs:
                        rec["chars"].update(decode(v, k, ftu))
                if fill != "(pattern)":   # 패턴 잉크는 정의에서 이미 셌다
                    fills[fill] += 1      # 텍스트는 채우기 색으로 그려진다(렌더모드 0)
            elif op == "re" and len(nums) >= 4:
                d = abs(nums[-2]) < EPS or abs(nums[-1]) < EPS
                degen = d if degen is None else (degen and d)
            elif op in ("m", "l", "c", "v", "y"):
                degen = False
            elif op in ("f", "F", "f*"):
                if fill != "(pattern)" and degen is not True:
                    fills[fill] += 1
                degen = None
            elif op in ("b", "b*", "B", "B*"):
                if fill != "(pattern)":
                    fills[fill] += 1
                if stroke != "(pattern)":
                    strokes[stroke] += 1
                degen = None
            elif op in ("S", "s"):
                if stroke != "(pattern)":
                    strokes[stroke] += 1
                degen = None
            elif op == "n":
                degen = None
            elif op == "Do":
                key = next((v for k, v in st if k == "name"), None)
                xo = xobjs.get("/" + str(key))
                if isinstance(xo, IndirectObject):
                    xo = xo.get_object()
                if xo is not None and xo.get("/Subtype") == "/Form":
                    run(xo.get_data().decode("latin-1", "replace"),
                        xo.get("/Resources") or resources,
                        fonts_used, fills, strokes, depth + 1, cache,
                        init_fill=fill, init_stroke=stroke)
        except Exception:
            pass
        st = []


class _FakeStream(dict):
    """selftest 용 최소 패턴 객체 — pypdf 스트림처럼 get()·get_data() 만 흉내낸다."""
    def __init__(self, d, data):
        super().__init__(d)
        self._d = data

    def get_data(self):
        return self._d.encode("latin-1")


def selftest():
    """3번째 결함(Pattern → 검정 오인) 회귀 픽스처. 탐지력은 여기가 지고,
    이걸 CI 에서 발화시키던 tests/인쇄물키트검사.test.js(⚠삭제됨 e75fc7fc 2026-08-19 — 지금 없다) 는 걷혔다 — 지금 이 픽스처를 돌리는 것은 손 `--selftest` 하나다.
    4번째 결함(바닥선 지면의 거짓 FAIL · 12-17) 픽스처도 여기 있다 — 판정은 PDF 없이 색판정() 으로 묻는다."""
    fonts, fills, strokes = {}, Counter(), Counter()
    tile = _FakeStream({"/PatternType": 1, "/Resources": {}}, "1 0 0 rg 0 0 5 5 re f")
    res = {"/Pattern": {"/P1": tile}, "/Font": {}, "/XObject": {}}
    run("/Pattern cs /P1 scn 0 0 10 10 re f 0 1 0 rg 0 0 1 1 re f", res, fonts, fills, strokes)
    assert fills.get("#FF0000") == 1, "타일링 패턴 안의 빨강을 못 셌다: %r" % dict(fills)
    assert "#000000" not in fills, "패턴 칠을 초기 검정으로 오인했다(3번째 결함 재발): %r" % dict(fills)
    assert fills.get("#00FF00") == 1, "패턴 뒤 일반 색 복원이 깨졌다: %r" % dict(fills)
    # 거짓양성만 없애고 탐지력은 유지 — 진짜 검정 페인트는 여전히 잡는다
    fonts2, fills2, strokes2 = {}, Counter(), Counter()
    run("0 0 10 10 re f", {}, fonts2, fills2, strokes2)
    assert fills2.get("#000000") == 1, "진짜 검정 페인트를 놓치게 됐다: %r" % dict(fills2)
    # 크롬의 타일 이음새 슬리버(면적 0 rect 채우기)는 세지 않는다 — 단 스트로크·실경로는 여전히 센다
    fonts3, fills3, strokes3 = {}, Counter(), Counter()
    run(".2 .2 .3333 rg 0 0 157 .00006 re f  1 0 0 RG 0 0 157 .00006 re S  0 0 1 rg 0 0 157 .00006 re 0 0 5 5 re f",
        {}, fonts3, fills3, strokes3)
    assert "#333355" not in fills3, "면적 0 슬리버 채우기를 세고 있다: %r" % dict(fills3)
    assert strokes3.get("#FF0000") == 1, "퇴화 rect 스트로크(실제로 선이 찍힌다)를 놓쳤다"
    assert fills3.get("#0000FF") == 1, "퇴화+실경로 혼합 채우기를 놓쳤다"
    # ToUnicode 의 서로게이트 페어 — 깨지면 「무엇이 위반인지」가 사라진다(판정은 FAIL 인 채로)
    assert _u16be("D83DDE00") == "\U0001F600", "이모지가 lone surrogate 로 남는다: %r" % _u16be("D83DDE00")
    assert _u16be("AC00") == "가"
    assert _u16be("AC0") == "", "잘린 코드유닛을 버리지 않는다"
    # 킷은 파생이라 손 목록과 갈라질 수 없다 — GROUPS 만 손이고 그건 로드 때 정합을 본다
    assert KIT == {c["hex"].upper(): c["이름"] for c in _토큰["색"]["킷"]}, "KIT 파생이 끊겼다"

    # ── 바닥선 판(네 번째 결함, 12-17) — 바닥선으로 지은 지면이 거짓 FAIL 을 안 내고, 진짜 틀린 색은 잡는다 ──
    악센트, 로고, 무채표본 = 바닥선()
    m = re.search(r":root\s*\{([^}]*)\}", (바닥선_시안 / "base.css").read_text(encoding="utf-8"))
    root = dict(re.findall(r"(--[\w-]+)\s*:\s*([^;]+);", m.group(1))) if m else {}
    솔리오 = _정규(root.get("--solio"))
    assert 솔리오 and 솔리오 in 악센트, "base.css --solio(%r)가 바닥선 악센트로 안 캐졌다 — 파생이 끊겼다" % root.get("--solio")
    for v in ("--ink", "--paper", "--soft"):
        h = _정규(root.get(v))
        assert h and 무채(h), "base.css %s=%r 가 R=G=B 가 아니다 — 무채 규칙이 바닥선 바탕을 못 덮는다" % (v, root.get(v))
    assert 로고, "로고 정본 SVG 에서 칠을 하나도 못 캤다"
    자기 = Counter({h: 1 for h in set(무채표본) | set(악센트) | set(로고)})
    assert not 색판정(자기, "바닥선")[1], "바닥선 시안·로고 정본의 색이 바닥선 판에서 걸린다: %r" % 색판정(자기, "바닥선")[1]
    # 12-17 나의 서울 드라마 소개서의 꼴: 흑백 + 로고 + 앱 정본 두 색. 밝히면 통과, 안 밝히면 그 둘만 밖이다
    로고잉크 = next((h for h in sorted(로고) if not 무채(h)), "#FFFFFF")
    덱 = Counter({"#0B0B0B": 2253, "#6B6B6B": 202, "#FFFFFF": 116, "#000000": 20, 로고잉크: 2,
                 "#F4F5F8": 1182, "#8B7BFF": 20})
    assert not 색판정(덱, "바닥선", {"#8B7BFF", "#F4F5F8"})[1], "앱 색을 밝힌 바닥선 지면이 FAIL 이다(거짓 FAIL 재발)"
    assert sorted(색판정(덱, "바닥선")[2]) == [("#8B7BFF", 20), ("#F4F5F8", 1182)], "밝히지 않은 앱 색을 못 짚는다"
    # 진짜 틀린 색: 형광 연두(옛 킷 Lime)는 밝혀도 막힌다 · 킷 밖 네온 · 크림 바탕은 무채로 새지 않는다
    라임 = GROUPS["lime"][0]
    assert set(GROUPS["lime"]) <= set(네온), "--forbid lime 이 막던 색이 바닥선 네온 목록에서 빠졌다"
    assert 색판정(Counter({라임: 1}), "바닥선", {라임})[1], "형광 연두 %s 가 --앱색 으로 바닥선을 통과한다" % 라임
    assert 색판정(Counter({"#39FF14": 1}), "바닥선")[2], "밝히지 않은 네온 #39FF14 가 바닥선을 통과한다"
    assert 색판정(Counter({"#FBF7F0": 1}), "바닥선")[2], "크림 #FBF7F0(09-19 퇴역 종이)이 무채로 샌다 — 무채는 R=G=B 만"
    # 옛 킷 판은 그대로다 — Coral 은 킷 판에서 통과, 바닥선 판에서는 밖
    코랄 = next(h for h, n in KIT.items() if n == "Coral")
    assert not 색판정(Counter({코랄: 1}), "킷")[1] and 색판정(Counter({코랄: 1}), "바닥선")[2], "판 나눔이 끊겼다"
    assert 색판정(Counter({라임: 1}), "킷", 금지={라임: "lime"})[1], "킷 판의 --forbid lime 이 안 듣는다"
    print("selftest OK — 패턴 3건 + 검정 탐지력 1건 + 슬리버 3건 + 서로게이트 3건 + 킷 파생 1건"
          " + 바닥선 파생 4건 + 바닥선 판정 8건")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?")
    ap.add_argument("--pages", type=int, default=None)
    ap.add_argument("--판", choices=("바닥선", "킷"), default="바닥선",
                    help="색을 잴 판 — 바닥선(기본 · 12-09 부터 새 지면) · 킷(옛 펠트·코랄로 지은 지면)")
    ap.add_argument("--앱색", default="",
                    help="이 지면이 앱 정본에서 가져온 색(쉼표로, # 은 빼도 된다) — 예: 8B7BFF,F4F5F8 · 바닥선 판에서만")
    ap.add_argument("--forbid", default="")
    ap.add_argument("-v", "--verbose", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()

    if a.selftest:
        selftest()
        return
    if not a.pdf:
        ap.error("pdf 경로가 필요하다 (--selftest 제외)")
    앱색 = []
    for x in re.split(r"[,\s]+", a.앱색.strip()):
        if x:
            h = _정규(x)
            if not h:
                ap.error("--앱색 의 %r 는 #rgb · #rrggbb 꼴이 아니다" % x)
            앱색.append(h)
    if 앱색 and a.판 != "바닥선":
        ap.error("--앱색 은 바닥선 판에서만 쓴다(킷 판은 토큰 킷이 앱 색까지 안다)")

    r = PdfReader(a.pdf)
    fails = []

    # ── ① 쪽수 ──
    n = len(r.pages)
    ok = a.pages is None or n == a.pages
    if not ok:
        fails.append("쪽수 %d — 기대 %d" % (n, a.pages))
    print("① 쪽수 : %d  %s" % (n, "" if a.pages is None else ("OK" if ok else "FAIL")))

    fonts_used, fills, strokes = {}, Counter(), Counter()
    for p in r.pages:
        run(p.get_contents().get_data().decode("latin-1", "replace"),
            p.get("/Resources"), fonts_used, fills, strokes)

    # ── ② 폰트 (실제로 그린 것만) ──
    # ⚠ 「브랜드 밖 폰트가 있다」와 「브랜드 밖 글자가 보인다」는 다르다.
    #    브라우저는 단어 사이 공백을 시스템 폰트로 흘려보낸다(잉크 0). 그걸 폴백이라
    #    부르면 영원히 빨간 불이고, 그렇다고 이름만 보고 넘기면 진짜 폴백을 놓친다.
    #    → 그 폰트가 **잉크 있는 글자**를 그렸는지로 가른다.
    print("② 폰트 : 실제 렌더 %d종" % len(fonts_used))
    bad = []
    for f in sorted(fonts_used, key=lambda k: -fonts_used[k]["runs"]):
        rec = fonts_used[f]
        ink = {c for c in rec["chars"] if not c.isspace() and c != "�"}
        unknown = "�" in rec["chars"]
        평평한이름 = f.replace(" ", "").replace("-", "").lower()
        brand = any(b in 평평한이름 for b in BRAND_FONTS)
        # 킷이 일부러 시스템 글꼴에 맡긴 가족 — **그 글자 안일 때만** 통과다(위 SYSTEM_BY_DESIGN).
        맡긴글자 = next((v for k, v in SYSTEM_BY_DESIGN.items() if k in 평평한이름), None)
        킷대로 = 맡긴글자 is not None and ink and ink <= 맡긴글자
        벗어남 = 맡긴글자 is not None and not (ink <= 맡긴글자)
        vector3 = f == "Type3(벡터)"
        # 순서가 판정을 가른다 — 「못 읽었다」가 「무해」로 새지 않게 먼저 거른다.
        if brand:
            note = ""
        elif 킷대로:
            note = "← 킷이 시스템 글꼴에 맡긴 자리(낫표) · 토큰 「서체.낫표교정」"
        elif 벗어남:
            note = "← 🔴 맡긴 글자 밖까지 그린다"
            bad.append("%s(%s · 맡긴 것은 %s 뿐)" % (f, "".join(sorted(ink))[:20] or "?", "".join(sorted(맡긴글자))))
        elif vector3:
            note = "← 윤곽선을 패스로 그림 · 자형 보존"
        elif f == "Type3(래스터)":
            note = "← 래스터 · 화질 손실"
            bad.append("%s(이미지 글리프)" % f)
        elif rec["runs"] and not rec["chars"]:
            # 그리긴 그렸는데 무슨 글자인지 못 읽었다 = 무해를 증명 못 한 상태다.
            note = "← 판독 불가 · 무해를 증명 못 함"
            bad.append("%s(판독불가)" % f)
        elif not ink and not unknown:
            note = "← 잉크 0 (공백만) · 무해"
        else:
            note = "← 브랜드 밖 · 폴백"
            bad.append("%s(%s)" % (f, "".join(sorted(ink))[:20] or "?"))
        print("     %-22s runs=%-5d 잉크글자=%-3d %s" % (f, rec["runs"], len(ink), note))
        if a.verbose and not brand:
            print("        그린 글자: %s" % (" ".join(sorted(rec["chars"])) or "(없음)"))
    if bad:
        fails.append("브랜드 밖 서체가 잉크를 그린다: %s" % ", ".join(sorted(set(bad))))
    else:
        print("     OK — 잉크는 브랜드 3종만")

    # ── ③ 색 (실제로 칠한 것만) ──
    forbid_hex = {}
    for grp in [x.strip() for x in a.forbid.split(",") if x.strip()]:
        for h in GROUPS.get(grp, []):
            forbid_hex[h] = grp

    print("③ 색   : 실제 페인트 · 판 %s" % 판이름[a.판])
    both = fills + strokes
    if 앱색:
        print("     앱 색(밝힘): %s" % ", ".join(앱색))
    줄, 실패, outside = 색판정(both, a.판, 앱색, forbid_hex)
    for h, cnt, tag in 줄:
        print("     %-8s x%-5d %s" % (h, cnt, tag))
    안칠함 = [h for h in 앱색 if h not in both]
    if 안칠함:
        print("     밝혔지만 칠하지 않은 앱 색: %s (판정에는 안 든다)" % ", ".join(안칠함))
    fails.extend(실패)

    print()
    if fails:
        print("판정: FAIL")
        for f in fails:
            print("  · %s" % f)
        if outside and a.판 == "바닥선":
            # 밖 색을 통째로 --앱색 에 붙여 넣으라고 하지 않는다 — 그러면 네온·크림도 「앱 색」이 된다.
            print("  ↳ 이 가운데 앱 정본(예: docs/디자인/드라마_장면/README.md)에서 가져온 색만 --앱색 으로 밝히고,")
            print("    그 정본 파일을 보고에 적는다. 정본에 없는 색이면 지면을 고친다.")
            print("  ↳ 옛 펠트·코랄 킷으로 지은 지면(docs/발표물 01~11 · 상담결과 종이)이면 --판 킷 으로 잰다.")
        sys.exit(1)
    print("판정: PASS — 쪽수·서체·색 전부 %s 안%s" % ("키트" if a.판 == "킷" else "바닥선",
                                              (" (앱 색 %s 밝힘)" % ", ".join(앱색)) if 앱색 else ""))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
