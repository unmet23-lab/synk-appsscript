#!/usr/bin/env python3
"""고화질손질 — 키운 영상을 원본 720p에 맞춰 바로잡아 1080×1920 한 편으로 만든다(2026-12-23 Claude, 유호님 「넣어 줘」).

구글 Flow 4K는 벽을 분홍빛으로 돌리고, 얼굴 이마와 볼에 없던 실금을 그린다. 우리 서버(SeedVR2)는 굵은 결을 제멋대로 바꾼다.
둘 다 원본에 있던 것은 원본대로 두고 원본이 담지 못한 고운 결만 받아 온다. 부르는 쪽은 tools/플로우영상.js 「넣기」다.

  python -X utf8 tools/고화질손질.py 구글 <원본 720p.mp4> <구글 4K.mp4> <나올.mp4> [--다시] [--json]
      브라우저도 크레딧도 쓰지 않는다. 원본과 4K가 같은 영상인지(움직임, 장 수, 빠르기) 먼저 보고, 다르면 만들지 않고 멈춘다.
  python -X utf8 tools/고화질손질.py 서버 <원본 720p.mp4> <나올.mp4> [--구간 <처음 장>-<끝 장>] [--메모 <글>] [--있던것만 | --다시] [--json]
      구글이 막혔을 때 쓴다. 우리 비공개 Space(q121235/synk-video-upscale)에서 키운 뒤 원본에 맞춘다. 한 장에 ZeroGPU 몫 2초쯤(하루 2,400초).
      편집이 쓰는 구간만 주면 몫을 아낀다(장 번호는 0부터, 구간 밖은 원본을 그대로 키운 화면). 키운 토막은 사흘 동안 작업 폴더에 남겨,
      끊긴 뒤 다시 부르거나 구간을 바꾸거나 --다시로 맞출 때 이미 키운 장에 몫을 다시 쓰지 않는다.
  python -X utf8 tools/고화질손질.py 원본 <원본 720p.mp4> [--json]
      이 원본으로 손질판을 만들 수 있는지만 본다(빈 화면으로 한 번 묶어 보기까지). 넣기가 구글 값(50크레딧)을 치르기 전에 부른다.
      세 명령 모두 --json의 「지문」은 살펴본 원본의 것이다. 부르는 쪽은 그 뒤에 원본이 바뀌었는지 이것으로 안다.

나온 파일은 원본과 장 수, 빠르기, 소리가 같다(소리는 원본 것을 그대로 옮긴다). 무엇으로 만들었는지를 파일 안(comment)에 적어 두어,
같은 재료면 다시 만들지 않고, 원본이나 4K가 바뀌었거나 손질 방법의 판이 오르면 새로 만든다. --다시는 그래도 새로 만들고, --있던것만은 맞는 판이 없으면 서버를 부르지 않고 끝낸다.
종료 코드: 0 됨 · 1 만들지 못함(까닭을 적음) · 2 사용법(--구간이 틀림) · 3 오늘 서버 몫이 모자람 · 4 서버 쓰기가 멈춰 있음 · 5 --있던것만인데 맞는 판이 없음 ·
6 지금은 못 함(이 PC의 메모리나 디스크가 모자라거나, 다른 프로그램이 파일을 쥐고 있거나, ffmpeg이 뜨지 못함. 파일 탓이 아니니 조금 뒤 그대로 다시 부른다).  시험: python -X utf8 tests/고화질손질.test.py
"""
import argparse
import concurrent.futures as cf
import hashlib
import json
import itertools
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections import deque
from fractions import Fraction
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np

판번호 = 'v1'                       # 손질 방법을 바꾸면 올린다. 옛 판으로 만든 파일은 다시 만든다
W, H = 1080, 1920                   # 나올 크기
w소, h소 = 720, 1280                # Flow가 주는 원본 크기
w사, h사 = 2160, 3840               # 구글 4K의 크기. 이보다 작으면 4K가 아니다
서버주소 = 'q121235/synk-video-upscale'
토막최대, 토막겹침 = 100, 8          # 서버에 한 번에 보내는 장 수(GPU 300초 상한 안)와 이웃한 토막이 적어도 함께 가지는 장 수
묶음최대, 묶음겹침 = 53, 4           # 서버가 한 번에 셈하는 장 수(4의 배수 + 1, 이보다 크면 GPU 메모리가 모자란다)와 묶음끼리 겹치는 장 수
남길초 = 3 * 86400                  # 키운 토막을 작업 폴더에 남겨 두는 동안
때한도 = 0.002                      # 화면의 길이와 소리의 시작이 이만큼(초)까지 다른 것은 파일에 적는 눈금의 차이로 친다
장때한도 = 0.0005                   # 장 하나하나가 놓인 때는 더 좁게 본다(이웃한 두 장의 사이는 이것의 두 배까지 다를 수 있다). 12-24에 실제 원본 300개를 재니 0.0000004초도 안 됐다
모자란장 = 3                        # 4K 끝이 이만큼까지 짧으면 원본을 키운 장으로 채우고 길면 남는 장을 버린다. 더 다르면 멈춘다
# 원본과 키운 판이 같은 영상인지 가리는 한도(짝보기). 12-24에 실제 짝 133개를 재니 셋이 0.11, 0.15, 7.1까지였고(화면의 4분의 1만 보아도 0.22, 0.44, 7.1),
# 같은 칸의 다른 판 89개는 0.15, 0.21, 38부터였다. 다른 판을 또렷이 가르는 것은 마지막이고, 앞의 둘은 윤곽이 옅은 영상과 한 장만 틀린 영상을 맡는다
다름한도, 한장한도, 칸한도 = 0.28, 0.5, 16.0
시작메모리, 바닥메모리 = 3072, 1024   # 이 PC가 더 내줄 수 있는 메모리(MB). 앞은 일을 시작할 때, 뒤는 도는 사이에 적어도 있어야 하는 양이다
결바닥 = 8.0                        # 윤곽이 이보다 옅은 화면(빈 벽, 어두운 방)은 이만큼은 있는 것으로 친다. 옅은 윤곽으로 나누면 제 짝의 작은 차이(실제로 1쯤)도 몇 배로 부푼다


class 손질못함(Exception):
    """만들지 않고 멈춘다. 글은 그대로 부른 사람에게 보인다."""


class 맞는판없음(손질못함):
    """--있던것만으로 불렀는데 지금 원본으로 만든 판이 없다."""


class 사용법틀림(손질못함):
    """부르는 쪽이 인자를 틀리게 줬다."""


class 지금못함(손질못함):
    """파일이나 구글의 탓이 아니라 이 PC의 지금 형편 때문에 못 한다. 조금 뒤 그대로 다시 부르면 된다."""


# ── 이 PC의 지금 형편 ───────────────────────────────────────────────────
# 메모리가 바닥나면 ffmpeg은 온전한 파일도 장을 빠뜨리며 깨졌다고 말하고(종료 0으로 끝나기도 한다), 앱이 닫히는 사이에는 뜨지도 못하고 말없이 죽는다(12-24에 둘 다 겪음).
# 그것을 흠으로 읽으면 이미 키운 토막에 서버 몫을 또 쓰거나 멀쩡한 원본을 물리친다. 흠은 ffmpeg이 제대로 돌았을 때만 흠이다.
모자람말 = "Insufficient memory|allocate memory|malloc of size|can't start new thread|No space left"   # 메모리를 못 얻었거나 디스크가 가득 찬 OpenCV, ffmpeg, 파이썬이 하는 말
쥔말 = 'Permission denied|Illegal byte sequence'   # 다른 프로그램이 쥔 파일을 못 연 ffmpeg이 하는 말. 이름에 한글이 있을 때는 뒤의 말을, 없을 때는 앞의 말을 한다(12-24 윈도에서 확인)

def 남은메모리() -> float:
    """이 PC가 더 내줄 수 있는 메모리(MB). 윈도가 아니면 넉넉한 것으로 친다."""
    if os.name != 'nt':
        return math.inf
    import ctypes
    칸 = (ctypes.c_uint64 * 8)()   # MEMORYSTATUSEX. 첫 칸에 크기를 적어 주면 다섯째 칸에 더 내줄 수 있는 양을 적어 준다
    칸[0] = ctypes.sizeof(칸)
    return 칸[4] / 2 ** 20 if ctypes.windll.kernel32.GlobalMemoryStatusEx(칸) else math.inf


def 메모리보기(적어도=바닥메모리):
    남음 = 남은메모리()
    if 남음 < 적어도:
        raise 지금못함(f'이 PC의 메모리가 모자람(더 쓸 수 있는 것 {남음:.0f}MB, {적어도}MB는 있어야 함)')


def 모자란탓인가(e) -> bool:
    """이 PC의 메모리나 디스크가 모자라 멈춘 것인가. 파이썬, 윈도, OpenCV, ffmpeg이 저마다 다르게 말하고 딸린 까닭에만 적기도 하니 끝까지 따라가 본다."""
    while e:
        if (isinstance(e, MemoryError) or getattr(e, 'winerror', 0) in (8, 14, 39, 112, 1450, 1455)
                or re.search(모자람말, str(e))):
            return True
        e = e.__cause__ or e.__context__
    return 남은메모리() < 바닥메모리


def 형편탓인가(코드, 말) -> bool:
    """ffmpeg이 멈춘 까닭이 파일이 아니라 이 PC에 있는가: 뜨지 못했거나 도는 사이 죽음, 다른 프로그램이 파일을 쥠, 메모리나 디스크가 모자람.
    죽은 것은 윈도는 0xC0으로 시작하는 코드로, 다른 곳은 음수로 알린다. ffmpeg이 스스로 낸 오류(-22 따위)도 윈도에서는 0xFFFFFFEA처럼 큰 수로 보이니 크기로만 가리지 않는다."""
    return 코드 < 0 or 코드 >> 24 == 0xC0 or bool(re.search(f'{쥔말}|{모자람말}', 말))


def 못읽음(p, e):
    """파일을 못 연 까닭에 맞는 멈춤. 없는 파일은 기다려도 없지만, 있는데 못 여는 것은 다른 프로그램이 쥐고 있는 것이다."""
    return (손질못함 if isinstance(e, FileNotFoundError) else 지금못함)(f'파일을 못 읽음: {p} — {e.strerror or e}')


# ── 파일 재기 ──────────────────────────────────────────────────────────

def 초(글) -> float:
    try:
        return float(글)
    except (TypeError, ValueError):
        return 0.0


def 열어보기(일):
    """ffprobe나 ffmpeg으로 파일 하나를 읽는 일을 한다. 흠을 말하면 한 번 더 해 보고, 다른 프로그램이 쥐고 있어 못 연 것이면 3초쯤까지 다시 연다.
    돌려주는 흠은 파일의 흠이다. 끝내 못 열었거나, ffmpeg이 제대로 못 돌았거나, 메모리가 모자라면 지금못함으로 멈춘다. 깨졌거나 없는 것으로 치면 이미 치른 구글 값이나 서버 몫을 또 쓴다."""
    for i in range(1, 6):
        r = 일()
        말 = r.stderr.strip()
        if not (r.returncode or 말):
            return r
        쥐임 = re.search(쥔말, 말)
        if i == 1 or 쥐임 and i < 5:
            time.sleep(0.3 * i)
            continue
        메모리보기()
        if 형편탓인가(r.returncode, 말):
            raise 지금못함(f'영상을 지금은 못 읽음: {말[-300:] or f"ffmpeg이 뜨지 못했거나 죽음({r.returncode:#x})"}')
        return r


def 돌리기(명령):
    return 열어보기(lambda: subprocess.run(명령, capture_output=True, text=True, encoding='utf-8', errors='replace', stdin=subprocess.DEVNULL))


def 재기(p) -> dict:
    r = 돌리기(['ffprobe', '-v', 'error', '-count_packets', '-show_entries',
             'stream=codec_type,width,height,nb_read_packets,r_frame_rate,start_time,duration:format_tags=comment', '-of', 'json', str(p)])
    if r.returncode:
        raise 손질못함(f'영상을 못 읽음: {p} — {r.stderr.strip()[-200:]}')
    d = json.loads(r.stdout or '{}')
    그림 = next((s for s in d.get('streams', []) if s.get('codec_type') == 'video'), None)
    if not 그림:
        raise 손질못함(f'영상 줄기가 없음: {p}')
    소리들 = [s for s in d['streams'] if s.get('codec_type') == 'audio']
    return {'w': int(그림.get('width') or 0), 'h': int(그림.get('height') or 0), '장': int(그림.get('nb_read_packets') or 0), '빠르기': 그림.get('r_frame_rate', ''),
            '길이': 초(그림.get('duration')),   # 마지막 장이 머무는 시간까지 든 화면의 길이
            '소리': [int(s.get('nb_read_packets') or 0) for s in 소리들],   # 소리 줄기마다의 묶음 수. 잘린 소리는 수가 다르다
            '소리늦음': [round(초(s.get('start_time')) - 초(그림.get('start_time')), 3) for s in 소리들],   # 영상보다 몇 초 늦게 시작하는가
            '적힘': ((d.get('format') or {}).get('tags') or {}).get('comment', '')}


def 빠르기수(글):
    """'24/1' 같은 글을 수로. 못 읽는 값('0/0' 따위)은 0으로 친다."""
    try:
        return Fraction(글)
    except (ValueError, ZeroDivisionError):
        return Fraction(0)


def 자리확인(out, *재료들):
    """나올 자리가 재료와 같은 파일이면 멈춘다. 그대로 두면 하나뿐인 원본을 손질한 판으로 덮어쓴다."""
    나 = Path(out)
    for p in map(Path, 재료들):
        같은이름 = os.path.normcase(os.path.abspath(나)) == os.path.normcase(os.path.abspath(p))
        if 같은이름 or (나.exists() and p.exists() and os.path.samefile(나, p)):
            raise 손질못함(f'나올 자리가 재료와 같은 파일임: {out} — 원본을 덮어쓰지 않게 다른 이름을 준다')


def 자리놓기(p, 자리, 앞서=None, 번=20):
    """다 된 파일을 제 이름으로 바꾼다. 백신이나 미리 보기가 잠깐 열어 둔 파일은 윈도가 바꾸지 못하게 하니, 조금씩 더 기다리며 번만큼 해 본다(20번이면 모두 5초쯤, 80번이면 80초쯤).
    앞서를 주면 바꾸기 바로 앞마다 부른다. 기다리는 사이 놓을 까닭이 없어졌으면 거기서 던진다."""
    for i in range(1, 번 + 1):
        if 앞서:
            앞서()
        try:
            return os.replace(p, 자리)
        except PermissionError as e:
            if i == 번:
                raise 지금못함(f'다른 프로그램이 쓰고 있어 제자리에 못 놓음: {자리}') from e
            time.sleep(0.025 * i)


def 있는가(p) -> bool:
    """있는데 못 여는 파일(다른 프로그램이 쥐고 있다)은 없는 것이 아니라 멈출 일이다. 없다고 치고 새로 만들면 이미 치른 구글 값이나 서버 몫을 또 쓴다."""
    try:
        with open(p, 'rb'):
            return True
    except FileNotFoundError:
        return False
    except OSError as e:
        raise 못읽음(p, e) from e


def 지문(p) -> str:
    셈 = hashlib.sha256()
    try:
        with open(p, 'rb') as f:
            for 덩이 in iter(lambda: f.read(1 << 20), b''):
                셈.update(덩이)
    except OSError as e:
        raise 못읽음(p, e) from e
    return 셈.hexdigest()[:16]


def 풀다난흠(p) -> str:
    """화면과 소리를 끝까지 풀어 보고 깨진 데가 있으면 그 글을, 온전하면 빈 글을 돌려준다. ffmpeg은 깨진 장과 소리를 메우고도 끝까지 가니 오류 글도 본다."""
    r = 돌리기(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(p), '-map', '0:v:0', '-map', '0:a?', '-f', 'null', '-'])
    return r.stderr.strip()[-200:] or (f'종료 {r.returncode}' if r.returncode else '')


def 원본보기(src) -> dict:
    """손질판을 만들 수 있는 원본인지 다 보고 잰 값을 돌려준다(「작은」은 짝을 볼 때 쓸 작은 장들). 값(크레딧, 서버 몫)이 드는 일보다 먼저 부른다.
    나올 영상은 0초부터 장마다 같은 시간을 주고 소리는 그대로 옮기니, 화면이 그렇게 놓인 원본만 소리와 어긋나지 않는다."""
    s = 재기(src)
    빠 = 빠르기수(s['빠르기'])
    if (s['w'], s['h']) != (w소, h소):
        raise 손질못함(f'원본이 {w소}×{h소} 세로 판이 아님({s["w"]}×{s["h"]}): {src}')
    if s['장'] < 1 or 빠 <= 0:
        raise 손질못함(f'원본의 장 수나 빠르기를 못 읽음: {src}')
    r = 돌리기(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', str(src)])
    때들 = sorted(초(x.strip().rstrip(',')) for x in r.stdout.split())   # 묶음은 푸는 차례로 놓여 보이는 차례와 다르다
    if len(때들) != s['장'] or any(abs(t - i / 빠) > 장때한도 for i, t in enumerate(때들)) or abs(s['길이'] - s['장'] / 빠) > 때한도:
        raise 손질못함(f'원본의 화면이 0초부터 고르게 놓이지 않음({s["빠르기"]}, {s["장"]}장, {s["길이"]:.3f}초): {src}')
    if any(x < 0 for x in s['소리늦음']):   # 나올 영상의 화면은 0초부터라, 늦게 시작하던 화면은 소리보다 앞당겨진다
        raise 손질못함(f'원본의 화면이 소리보다 늦게 시작함({s["소리늦음"]}초): {src}')
    흠 = 풀다난흠(src)
    if 흠:
        raise 손질못함(f'원본의 화면이나 소리가 깨져 끝까지 못 풂: {src} — {흠}')
    s['작은'] = 작은장들(src)
    if len(s['작은']) != s['장']:   # 앞을 잘라 둔 mp4는 보이지 않는 장도 묶음으로 센다
        raise 손질못함(f'원본의 묶음 수와 보이는 장 수가 다름({s["장"]}, {len(s["작은"])}): {src}')
    return s


def 그대로인가(재료들):
    """재료들 [(파일, 처음에 잰 지문)]이 만드는 사이 바뀌었으면 멈춘다. 같은 이름으로 다시 구운 판이 놓이면 두 판이 섞인 영상이 옛 지문을 달고 남는다."""
    for p, 처음지문 in 재료들:
        if 지문(p) != 처음지문:
            raise 손질못함(f'만드는 사이 재료가 바뀜: {p} — 다시 부르면 새 재료로 만든다')


def 잰글(r) -> str:
    """재기가 잰 값을 까닭 글에 적을 한 줄로."""
    return f'{r["w"]}×{r["h"]} {r["장"]}장 {r["길이"]:.3f}초({r["빠르기"]}), 소리 묶음 {r["소리"]}, 소리가 늦는 초 {r["소리늦음"]}'


def 나온것맞음(r, 원본) -> bool:
    """나온 파일의 크기, 장 수, 빠르기, 길이, 소리와 그 시작이 이 원본의 손질판다운가. 새로 만든 것과 다시 쓸 것을 같은 잣대로 본다."""
    return ((r['w'], r['h'], r['장'], 빠르기수(r['빠르기']), r['소리']) == (W, H, 원본['장'], 빠르기수(원본['빠르기']), 원본['소리'])
            and all(abs(x - y) <= 때한도 for x, y in zip([r['길이'], *r['소리늦음']], [원본['길이'], *원본['소리늦음']])))


# ── 읽고 쓰기 ──────────────────────────────────────────────────────────

class 읽개:
    """ffmpeg로 한 장씩 푼다. 받은 판은 smpte170m, 손본 판은 bt709라 표시된 행렬대로 RGB로 바꾼다.
    크기를 바꾸지 않고 풀 때 area를 쓰면 안 된다. ffmpeg 9.0.2에서 area+accurate_rnd로 1:1을 풀면 초록이 무너진다(평균 157 → 27, 12-23)."""

    def __init__(self, p, 폭, 높이, 꼴='rgb48le', 줄이기='lanczos'):
        self.폭, self.높이, self.꼴 = 폭, 높이, 꼴
        self.한장크기 = 폭 * 높이 * {'rgb48le': 6, 'rgb24': 3, 'gray': 1}[꼴]
        self.오류 = tempfile.TemporaryFile()
        self.p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-threads', '3', '-i', str(p), '-map', '0:v:0', '-vf',
                                   f'scale={폭}:{높이}:flags={줄이기}+accurate_rnd+full_chroma_int+full_chroma_inp,format={꼴}',
                                   '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, stderr=self.오류, stdin=subprocess.DEVNULL)

    def 날것(self):
        d = self.p.stdout.read(self.한장크기)
        return d if len(d) == self.한장크기 else None

    def 풀기(self, d):
        if self.꼴 == 'rgb48le':
            return np.frombuffer(d, np.uint16).reshape(self.높이, self.폭, 3).astype(np.float32) / 257.0
        return np.frombuffer(d, np.uint8).reshape((self.높이, self.폭) + ((3,) if self.꼴 == 'rgb24' else ()))

    def 흠보기(self):
        """앞서 온전히 풀린 파일인데 이번에 푸는 사이 흠을 말했으면 멈춘다. 메모리가 모자라면 장을 빠뜨리거나 뭉갠다."""
        if os.fstat(self.오류.fileno()).st_size:
            raise 지금못함(f'온전하던 영상을 푸는 사이 흠이 생김: {self.닫기()[-200:]}')

    def 닫기(self):
        if self.오류.closed:
            return ''
        try:
            self.p.stdout.close()
        except OSError:
            pass
        if self.p.poll() is None:
            self.p.kill()
        self.p.wait()
        self.오류.seek(0)
        글 = self.오류.read().decode('utf-8', 'replace').strip()
        self.오류.close()
        return 글


class 쓰개:
    """rgb24 장을 받아 1080×1920 H.264(bt709)로 쓴다. 소리는 원본 파일에서 다시 굽지 않고 옮긴다. 다 맞고 재료가 그대로일 때만 제 이름으로 바꾼다."""

    def __init__(self, out, 소리원본, 빠르기, 적을글, 재료들=(), crf=10):
        self.out, self.재료들 = Path(out), 재료들
        self.out.parent.mkdir(parents=True, exist_ok=True)
        칸, 이름 = tempfile.mkstemp(prefix=f'{self.out.stem}.', suffix='.tmp.mp4', dir=self.out.parent)   # 없던 이름이라 재료나 남의 파일일 수 없다
        os.close(칸)
        self.임시 = Path(이름)
        self.오류 = tempfile.TemporaryFile()
        self.p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', 빠르기, '-i', '-',
                                   '-i', str(소리원본), '-map', '0:v:0', '-map', '1:a?', '-c:a', 'copy',
                                   '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p,'
                                          'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',   # 출력 옵션만 주면 ffmpeg 9가 원색과 감마를 비워 둔다
                                   '-c:v', 'libx264', '-crf', str(crf), '-preset', 'fast', '-threads', '4', '-metadata', f'comment={적을글}', '-movflags', '+faststart', str(self.임시)],
                                  stdin=subprocess.PIPE, stderr=self.오류)

    def 쓰기(self, 장):
        try:
            self.p.stdin.write(장.tobytes())
        except (BrokenPipeError, OSError) as e:
            raise self._못씀('영상을 쓰다 끊김') from e

    def _못씀(self, 말):
        코드 = self.p.wait()
        self.오류.seek(0)
        글 = self.오류.read().decode('utf-8', 'replace').strip()
        return (지금못함 if 형편탓인가(코드, 글) else 손질못함)(f'{말}: {글[-300:] or f"종료 {코드:#x}"}')

    def 버리기(self):
        try:
            self.p.stdin.close()
        except OSError:
            pass
        if self.p.poll() is None:
            self.p.kill()
        self.p.wait()
        self.오류.close()
        try:
            self.임시.unlink(missing_ok=True)
        except OSError:   # 다른 프로그램이 쥐고 있으면 남겨 둔다. 여기서 던지면 멈춘 까닭을 가린다
            pass

    def 살피기(self, 원본):
        """다 쓴 영상을 닫고, 이 원본의 손질판다운지 본다. 제 이름으로 놓지는 않는다."""
        self.p.stdin.close()
        if self.p.wait():
            raise self._못씀('영상을 못 씀')
        r = 재기(self.임시)
        if not 나온것맞음(r, 원본):
            raise 손질못함(f'나온 영상이 원본과 다름: {잰글(r)} / 원본 {잰글(원본)}')

    def 마치기(self, 원본):
        self.살피기(원본)
        자리놓기(self.임시, self.out, lambda: 그대로인가(self.재료들))
        self.오류.close()


def 묶어보기(src, 원본):
    """검은 화면을 원본의 소리와 묶어 보고 버린다. 나올 영상과 같은 쓰개를 지나니, 소리를 옮기지 못하거나 길이가 달라지는 원본이 값을 치르기 전에 걸린다."""
    with tempfile.TemporaryDirectory(prefix='손질_', ignore_cleanup_errors=True) as 칸:   # 못 지운 것 때문에 멀쩡한 원본을 물리치지 않는다
        쓸, 검은 = 쓰개(Path(칸, '검은.mp4'), src, 원본['빠르기'], ''), np.zeros((H, W, 3), np.uint8)
        try:
            for _ in range(원본['장']):
                쓸.쓰기(검은)
            쓸.살피기(원본)
        finally:
            쓸.버리기()


def 있던글(out, 원본) -> str:
    """이미 있는 나온 파일에 적힌 재료 글. 없거나, 못 읽거나, 이 원본의 손질판답지 않거나(잘린 파일 따위), 끝까지 풀리지 않으면 빈 글."""
    if not 있는가(out):
        return ''
    try:
        r = 재기(out)
    except 지금못함:
        raise
    except 손질못함:
        return ''
    return r['적힘'] if 나온것맞음(r, 원본) and not 풀다난흠(out) else ''


# ── 한 장 손질 (RGB 0~255 float32, l은 원본 720p, g는 4K를 1080p로 줄인 것) ─────────────────

M = np.array([[.2126, .7152, .0722], [-.114572, -.385428, .5], [.5, -.454153, -.045847]], np.float32)
Mi = np.linalg.inv(M).astype(np.float32)
밝기몫 = M[0]
셋 = np.ones((3, 3), np.uint8)
둥근 = {n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)) for n in (5, 9)}


def 축(x):
    """1080p를 원본 크기로 줄인다. 원본이 만들어질 때의 흐림에 맞춘 값(0.5)이다."""
    return cv2.resize(cv2.GaussianBlur(x, (0, 0), 0.5), (w소, h소), interpolation=cv2.INTER_AREA)


def 확(x, 방식=cv2.INTER_CUBIC):
    return cv2.resize(x, (W, H), interpolation=방식)


def 매끈단(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def 원본키움(l):
    s = 확(l, cv2.INTER_LANCZOS4)
    return s + 확(l - 축(s))


def 되비추기(l, o, 번=2):
    """줄이면 원본과 같아지도록 차이를 되돌려 준다. 원본에 담긴 굵은 결, 색, 밝기는 원본 것이 되고 고운 결만 o의 것이 남는다."""
    for _ in range(번):
        o = o + 확(l - 축(o))
    return o


def 결세기(l):
    y = l @ 밝기몫
    hp = y - cv2.GaussianBlur(y, (0, 0), 1.5)
    return 확(np.sqrt(np.maximum(cv2.GaussianBlur(hp * hp, (0, 0), 2.5), 0)))


def 묶기(l, o, 여유):
    """원본 둘레가 가진 밝기 폭을 여유만큼까지만 넘게 한다. 새로 그어진 선과 물건 둘레의 흰 테두리를 막는다."""
    q = np.clip(확(l, cv2.INTER_LANCZOS4), 0, 255)
    여 = 여유[..., None] if isinstance(여유, np.ndarray) else 여유
    return np.clip(o, cv2.erode(q, 셋) - 여, cv2.dilate(q, 셋) + 여)


def 색맞춤(l, g, 색번짐=2.0, 밝기번짐=10.0):
    """색은 살짝, 밝기는 넓게 번지게 한 차이만 더해 원본의 색으로 되돌린다. 결은 g의 것이 그대로 남는다."""
    X, G = cv2.transform(l, M), cv2.transform(g, M)
    d = X - cv2.resize(G, (w소, h소), interpolation=cv2.INTER_AREA)
    G[..., 0] += 확(cv2.GaussianBlur(d[..., 0], (0, 0), 밝기번짐))
    G[..., 1:] += 확(cv2.GaussianBlur(d[..., 1:], (0, 0), 색번짐))
    return cv2.transform(G, Mi)


def 지어냄(l, A, 창=3.0, 넓=3.0):
    """(지어낸 결의 세기, 밝기 결의 닮음). 앞은 원본 결에 배율을 곱해도 설명되지 않는 몫, 뒤는 원본 결과의 상관이다."""
    번 = lambda y, s: cv2.GaussianBlur(y, (0, 0), s)  # noqa: E731
    X, G = cv2.transform(l, M), cv2.transform(축(A), M)
    합, 닮음 = 0, None
    for c, 무게 in ((0, 1.0), (1, 1.6), (2, 1.6)):
        x, g = X[..., c], G[..., c]
        x, g = x - 번(x, 넓), g - 번(g, 넓)
        xx, gg, xg = 번(x * x, 창), 번(g * g, 창), 번(x * g, 창)
        기울 = np.clip(xg / (xx + 1.0), 0, 2.0)
        합 = 합 + 무게 ** 2 * np.maximum(gg - 2 * 기울 * xg + 기울 * 기울 * xx, 0)
        if c == 0:
            닮음 = xg / np.sqrt(np.maximum(xx * gg, 0) + 1.0)
    return np.sqrt(합), 닮음


def 살빛(l, 메움=11000):
    """얼굴, 목, 손의 살빛 언저리를 넉넉히 잡은 가림판(720p, 0~1). 눈, 볼, 입처럼 작은 구멍은 메운다.
    나무나 베이지 벽이 섞여 들어도 그 자리의 결을 원본에 더 가깝게 둘 뿐이라 해가 없다."""
    q = cv2.cvtColor(np.clip(cv2.GaussianBlur(l, (0, 0), 2.0) / 255.0, 0, 1), cv2.COLOR_RGB2HSV)
    h, s, v = q[..., 0], q[..., 1], q[..., 2]
    m = ((h > 13) & (h < 38) & (s > .17) & (s < .62) & (v > .42)).astype(np.uint8)
    m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, 둥근[5]), cv2.MORPH_CLOSE, 둥근[9])
    _, 표, 통, _ = cv2.connectedComponentsWithStats(1 - m, connectivity=4)
    작은 = 통[:, cv2.CC_STAT_AREA] < 메움
    작은[0] = False
    m[작은[표]] = 1
    _, 표, 통, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    잔 = 통[:, cv2.CC_STAT_AREA] < 150
    잔[0] = False
    m[잔[표]] = 0
    return cv2.GaussianBlur(cv2.dilate(m, 둥근[5]).astype(np.float32), (0, 0), 3.0)


def 구글한장(l, g):
    """매끈한 바탕은 색만 되돌린 구글 판, 살빛 자리는 원본과 닮은 결만, 털과 옷은 원본의 굵은 결 위에 구글의 고운 결."""
    A, S = 색맞춤(l, g), 원본키움(l)
    지어낸, 닮음 = 지어냄(l, A)
    키움 = lambda x: 확(x.astype(np.float32), cv2.INTER_LINEAR)[..., None]  # noqa: E731
    B = 묶기(l, 되비추기(l, g), np.clip(0.5 + 결세기(l), 0.5, 9.0))
    받을 = 1 - 살빛(l) * (1 - 매끈단(닮음, .6, .92))
    O = S + 키움(받을) * (B - S)
    return O + 키움(1 - 매끈단(지어낸, .8, 2.0)) * (묶기(l, A, 6.0) - O)


def 여덟비트(x):
    return np.clip(x + 0.5, 0, 255).astype(np.uint8)


def 평균색(x):
    """채널마다의 평균. float32로 200만 점을 더하면 반올림이 쌓여 2쯤 틀리니 float64로 더한다(12-23)."""
    return x.reshape(-1, 3).mean(0, dtype=np.float64)


# ── 원본과 4K가 같은 영상인가 ─────────────────────────────────────────

def 작은장들(p) -> np.ndarray:
    def 풀기():
        r, 장들 = 읽개(p, 90, 160, 'gray', 'area'), []
        while (d := r.날것()) is not None:
            장들.append(np.frombuffer(d, np.uint8).reshape(160, 90).astype(np.float32))
        return SimpleNamespace(장들=장들, returncode=r.p.wait(), stderr=r.닫기())

    본 = 열어보기(풀기)
    if 본.returncode or 본.stderr or not 본.장들:   # ffmpeg은 깨진 장을 건너뛰거나 메우고도 끝까지 간다. 장 수가 조금 모자란 멀쩡한 4K와 가린다
        raise 손질못함(f'영상이 깨져 끝까지 못 풂: {p} — {본.stderr[-200:] or f"종료 {본.returncode}, {len(본.장들)}장"}')
    x = np.stack(본.장들)
    return np.stack([f - cv2.GaussianBlur(f, (0, 0), 6.0) for f in x])


def 짝보기(원, 큰) -> dict:
    """두 작은 판의 같은 번호 장끼리 잰 윤곽 차이. {'다름': 고른 차이, '한장': 가장 다른 한 장의 차이, '칸': 가장 다른 한 칸의 차이}
    앞의 둘은 원본 윤곽의 세기에 견준 값이고, 칸은 한 장을 세로 16, 가로 9로 나눈 자리 하나의 밝기 차이(0~255)다.
    같은 시작 그림으로 다시 구운 판은 바탕이 같아 앞의 둘이 작을 수 있지만, 다르게 움직인 자리는 크게 다르다.
    한두 장 밀린 4K는 차이가 작아 여기서 가리지 못하지만, 굵은 결과 밝기는 원본 둘레로 묶어 두니(묶기) 해도 작다. 실제 짝 133개에는 밀린 것이 없었다(12-24)."""
    n = min(len(원), len(큰))
    차, 장결 = np.abs(원[:n] - 큰[:n]), np.abs(원[:n]).mean((1, 2))
    장차, 온결 = 차.mean((1, 2)), max(장결.mean(), 결바닥)
    return {'다름': float(장차.mean() / 온결),
            '한장': float((장차 / np.maximum(장결, 온결)).max()),   # 결이 센 장은 제 결로 잰다. 어둡다가 불이 켜지는 장면에서 켜진 장의 작은 차이가 부풀지 않게
            '칸': float(차.reshape(n, 16, 10, 9, 10).mean((2, 4)).max())}


def 다른영상인가(짝) -> bool:
    return 짝['다름'] > 다름한도 or 짝['한장'] > 한장한도 or 짝['칸'] > 칸한도


def 짝글(짝) -> str:
    return f'차이 {짝["다름"]:.3f}, 가장 다른 장 {짝["한장"]:.3f}, 가장 다른 칸 {짝["칸"]:.2f}. 한도는 {다름한도}, {한장한도}, {칸한도:.0f}'


# ── 구글 4K 손질 ─────────────────────────────────────────────────────

def 일꾼수() -> int:
    return max(2, min(4, (os.cpu_count() or 4) // 4))


def 구글손질(src, four, out, 다시=False) -> dict:
    t0 = time.time()
    자리확인(out, src, four)
    재료들 = [(src, 지문(src)), (four, 지문(four))]   # 무엇보다 먼저 잰다. 이 뒤에 바뀌면 끝에서 걸린다
    s = 원본보기(src)
    적을글 = f'synk-polish {판번호} google src={재료들[0][1]} up={재료들[1][1]}'
    if not 다시 and 있던글(out, s) == 적을글:
        그대로인가(재료들)
        return {'ok': True, '방식': '구글', '재사용': True, '나옴': str(out), '지문': 재료들[0][1], '장': s['장']}
    f = 재기(four)
    if f['w'] < w사 or f['h'] < h사 or abs(f['w'] / f['h'] - 9 / 16) > 0.002:
        raise 손질못함(f'키운 판이 9:16 4K가 아님({f["w"]}×{f["h"]}, {w사}×{h사}이어야 함): {four}')
    if 빠르기수(f['빠르기']) != 빠르기수(s['빠르기']):
        raise 손질못함(f'원본과 4K의 빠르기가 다름({s["빠르기"]} · {f["빠르기"]})')
    n, 큰 = s['장'], 작은장들(four)
    짝수 = min(n, len(큰))
    if abs(len(큰) - n) > 모자란장:
        raise 손질못함(f'장 수가 맞지 않음(원본 {n}, 4K {len(큰)})')
    짝 = 짝보기(s['작은'], 큰)
    if 다른영상인가(짝):
        raise 손질못함(f'원본과 4K가 다른 영상으로 보임({짝글(짝)}) — 다른 판의 4K가 아닌지 본다')
    뽑을 = {int(i) for i in np.linspace(0, 짝수 - 1, min(짝수, 6))}

    def 한장(t, 원날것, 큰날것):
        l = 원읽개.풀기(원날것)
        if 큰날것 is None:
            return 여덟비트(원본키움(l)), None
        g = 큰읽개.풀기(큰날것)
        o = 구글한장(l, g)
        본 = None
        if t in 뽑을:
            살 = 살빛(l) > .5
            금 = [float(지어냄(l, x)[0][살].mean()) if 살.any() else 0.0 for x in (색맞춤(l, g), o)]
            본 = (평균색(g) - 평균색(l), 평균색(o) - 평균색(l), 금)
        return 여덟비트(o), 본

    원읽개, 큰읽개 = 읽개(src, w소, h소), 읽개(four, W, H, 줄이기='area')
    쓸 = 쓰개(out, src, s['빠르기'], 적을글, 재료들)
    잰, 줄, 일꾼 = [], deque(), 일꾼수()
    앞선 = cv2.getNumThreads()
    cv2.setNumThreads(2)
    try:
        with cf.ThreadPoolExecutor(일꾼) as 일:
            for t in range(n):
                a = 원읽개.날것()
                b = 큰읽개.날것() if t < 짝수 else None
                if a is None or (t < 짝수 and b is None):
                    raise 지금못함(f'온전하던 영상이 푸는 사이 {t}장에서 끊김')
                줄.append(일.submit(한장, t, a, b))
                while len(줄) > 일꾼 + 1:
                    장, 본 = 줄.popleft().result()
                    쓸.쓰기(장)
                    if 본:
                        잰.append(본)
            while 줄:
                장, 본 = 줄.popleft().result()
                쓸.쓰기(장)
                if 본:
                    잰.append(본)
        원읽개.흠보기()   # 색보다 먼저 본다. 뭉개진 장이 섞이면 색도 틀려 파일 탓이 된다
        큰읽개.흠보기()
        앞색, 뒤색, 금 = (np.mean([x[i] for x in 잰], 0) for i in range(3))
        if np.abs(앞색).max() > 40:   # 구글이 돌리는 색은 10 안쪽이다. 이만큼 다르면 다른 영상이거나 잘못 푼 것이다
            raise 손질못함(f'원본과 4K의 색이 너무 다름({np.round(앞색, 1).tolist()})')
        if np.abs(뒤색).max() > 2.0:
            raise 손질못함(f'손질한 색이 원본과 맞지 않음({np.round(뒤색, 1).tolist()})')
        쓸.마치기(s)
    except BaseException:
        쓸.버리기()
        raise
    finally:
        cv2.setNumThreads(앞선)
        원읽개.닫기()
        큰읽개.닫기()
    한자리 = lambda x: [round(float(v), 1) + 0.0 for v in x]  # noqa: E731
    return {'ok': True, '방식': '구글', '재사용': False, '나옴': str(out), '지문': 재료들[0][1], '장': n, '색차이전': 한자리(앞색), '색차이뒤': 한자리(뒤색),
            '얼굴금전': round(float(금[0]), 2), '얼굴금뒤': round(float(금[1]), 2), '채운장': n - 짝수, '다름': round(짝['다름'], 3), '초': round(time.time() - t0)}


# ── 우리 서버로 키우기 ────────────────────────────────────────────────

def 토막고르기(a, b, 있는=()) -> list:
    """a~b장을 다 덮는 토막들. 앞서 키워 둔 토막(있는)에는 몫이 들지 않는다. 서버 몫이 가장 적게 드는 것을, 같으면 토막이 적은 것을 고른다.
    이웃한 토막은 적어도 토막겹침 장을 함께 가져 이음매가 보이지 않게 한다. 있는 토막은 a~b 밖까지 뻗은 것도 그대로 준다(맞출 때 안쪽 장만 읽는다)."""
    길 = {a - 1: (0.0, 0, ())}   # 여기까지 덮었다 → 그때까지 가장 싼 (몫, 토막 수, 토막들)
    for 끝 in range(a - 1, b):
        if 끝 not in 길:
            continue
        몫, 수, 토막 = 길[끝]
        시작 = max(a, 끝 + 1 - 토막겹침)
        쓸것 = [(t, 0.0) for t in 있는 if t[0] <= 시작 and t[1] > 끝]
        새것 = [((시작, y), 서버예상초(y - 시작 + 1)) for y in range(끝 + 1, min(b, 시작 + 토막최대 - 1) + 1)]
        for t, 초수 in itertools.chain(쓸것, 새것):
            다음, 값 = min(t[1], b), (몫 + 초수, 수 + 1, (*토막, t))
            if 다음 not in 길 or 값[:2] < 길[다음][:2]:
                길[다음] = 값
    return list(길[b][2])


def 묶음고르기(n) -> tuple:
    """토막 n장에 맞는 가장 작은 묶음 → (묶음, 서버가 실제로 셈하는 장 수).
    서버는 모자란 묶음을 묶음 길이까지 채워 셈한다. 늘 53으로 주면 24장에도 53장 몫이 들어 시간을 넘긴다(12-23)."""
    몇 = 1 if n <= 묶음최대 else 2
    길이 = math.ceil((n + 묶음겹침 * (몇 - 1)) / 몇)
    묶음 = max(5, math.ceil((길이 - 1) / 4) * 4 + 1)
    return 묶음, 묶음 * 몇


def 서버예상초(n) -> float:
    """한 토막에 들 GPU 초를 넉넉한 쪽으로 어림한 값. 12-23에 22~95장 열세 번을 재니 셈하는 장마다 1.7~2.0초에 17초쯤이 더 들었다."""
    return 2.0 * 묶음고르기(n)[1] + 20


def 서버상한초(n) -> int:
    """한 토막에 잡을 GPU 초(예상보다 넉넉히, 서버가 받는 가장 긴 300초까지)."""
    return int(min(300, max(60, 2.4 * 묶음고르기(n)[1] + 60)))


def _허깅페이스():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import importlib
    return importlib.import_module('허깅페이스')


def _서버부르기(클립, 묶음, 상한초, 받을곳, 메모) -> tuple:
    """키운 토막을 받을곳 안에 받아 둔다. → (쓴 초, 남은 초)"""
    r = _허깅페이스().지키며_부르기(서버주소, api='/upscale_clip', 인자=[{'$파일': str(클립)}, min(W, H), 묶음, 묶음겹침, 1024, 42, 상한초],
                          예상초=상한초, 배수=1, 받을곳=받을곳, 메모=메모)
    return r.get('쓴초'), r.get('남은초')


def _서버남은초():
    """지금 새로 잡을 수 있는 초. 실제로 잡을 때(허깅페이스.py 예약하기)와 같이 다른 세션이 잡아 둔 초와 늘 남기는 여유를 뺀다."""
    hf = _허깅페이스()
    잡힌 = sum(x['초'] for x in hf._예약읽기(hf.상태폴더(), time.time()))
    return hf.한도읽기()['남은'] - 잡힌 - hf.기본여유초


def 작업폴더() -> Path:
    적힌 = os.environ.get('SYNK_KIUM')
    뿌리 = Path(적힌) if 적힌 else (Path('D:/SYNK-tmp') if Path('D:/SYNK-tmp').is_dir() else Path(tempfile.gettempdir())) / '고화질손질'
    뿌리.mkdir(parents=True, exist_ok=True)
    return 뿌리


def 작업폴더밖(폴더, *것들):
    """원본이나 나올 자리가 작업 폴더 안이면 멈춘다. 그 안의 파일은 이 도구가 이름만 보고 새 토막으로 바꾸거나 지운다."""
    for p in 것들:
        if 폴더.resolve() in Path(p).resolve().parents:
            raise 손질못함(f'원본이나 나올 자리가 이 도구의 작업 폴더 안임: {p} — 그 안의 파일은 바꾸거나 지우니 다른 폴더에 둔다')


def 묵은것치우기(폴더):
    """이 도구가 이름 붙여 작업 폴더에 둔 파일 가운데 남길초가 지난 것만 하나씩 지운다: 키운 토막(키움_<지문>_<장>_<장>.mkv)과, 끊긴 실행의 칸(오감_<지문>_<임의의 여덟 글자>)에 남은 보냄.mkv.
    폴더는 비었을 때만 없앤다. 받은 것이 남은 칸은 몫을 치른 것이라 그대로 둔다. 바로가기를 따라가면 다른 폴더인 것도 남의 것이라 둔다."""
    참 = 폴더.resolve()
    for p in [*폴더.glob('키움_*.mkv'), *폴더.glob('오감_*/보냄.mkv')]:
        try:
            안 = p.relative_to(폴더)
            if (re.fullmatch(r'키움_[0-9a-f]{16}_[0-9]+_[0-9]+\.mkv|오감_[0-9a-f]{16}_[a-z0-9_]{8}/보냄\.mkv', 안.as_posix())
                    and p.is_file() and p.resolve() == 참 / 안 and time.time() - p.stat().st_mtime > 남길초):
                p.unlink()
                if p.parent != 폴더:
                    p.parent.rmdir()   # 비지 않았으면 지워지지 않는다
        except OSError:   # 다른 실행이 쓰는 중이거나 먼저 지웠다
            pass


def 토막이름(폴더, 이름, a, b) -> Path:
    return 폴더 / f'키움_{이름}_{a}_{b}.mkv'


def 토막흠(p, 원작은) -> str:
    """원작은(원본의 그 장들을 줄인 것)을 온전히 키운 1080×1920 토막이면 빈 글, 아니면 왜 못 쓰는지. 방금 받은 토막도 앞서 남겨 둔 토막도 이것 하나로 본다."""
    try:
        r, 작은 = 재기(p), 작은장들(p)
    except 지금못함:
        raise
    except 손질못함 as e:
        return str(e)
    if (r['w'], r['h'], r['장'], len(작은)) != (W, H, len(원작은), len(원작은)):
        return f'크기나 장 수가 다름({r["w"]}×{r["h"]} {r["장"]}장, 풀린 것 {len(작은)}장, {W}×{H} {len(원작은)}장이어야 함)'
    짝 = 짝보기(원작은, 작은)
    return f'원본의 그 장들과 다른 영상임({짝글(짝)})' if 다른영상인가(짝) else ''


def 키워둔것(폴더, 이름, 원작은) -> list:
    """이 원본으로 앞서 키워 남겨 둔 토막들의 (처음 장, 끝 장). 흠이 있는 것은 없는 것으로 친다."""
    찾은 = (re.fullmatch(rf'키움_{이름}_(\d+)_(\d+)', p.stem) for p in 폴더.glob(f'키움_{이름}_*.mkv'))
    장들 = ((int(m[1]), int(m[2])) for m in 찾은 if m)
    return [(a, b) for a, b in 장들 if a <= b < len(원작은) and 있는가(p := 토막이름(폴더, 이름, a, b)) and not 토막흠(p, 원작은[a:b + 1])]


def 토막받기(src, 원본, a, b, 이름, 폴더, 메모, 부르기) -> tuple:
    """원본의 a~b장을 무손실로 떠 보내고, 키운 1080p 토막을 받는다. 그사이 다른 실행이 받아 둔 토막이면 그대로 쓴다. → (쓴 초, 남은 초)"""
    n, 키움, 원작은 = b - a + 1, 토막이름(폴더, 이름, a, b), 원본['작은'][a:b + 1]
    if 있는가(키움):
        if not 토막흠(키움, 원작은):
            return 0.0, None
        자리놓기(키움, 키움)   # 못 쓰는 옛 토막을 다른 프로그램이 쥐고 있으면 새 토막을 놓을 수 없다. 제자리에 바꿔 놓아 보아 몫을 쓰기 전에 안다
    칸 = Path(tempfile.mkdtemp(prefix=f'오감_{이름}_', dir=폴더))   # 보낼 것과 받은 것을 두는 새 칸. 끝나면 칸째 지운다
    보냄, 빠 = 칸 / '보냄.mkv', 빠르기수(원본['빠르기'])
    try:
        r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(src), '-map', '0:v:0', '-vf',
                            f"select='between(n\\,{a}\\,{b})',setpts=N*{빠.denominator}/{빠.numerator}/TB,scale=flags=accurate_rnd+full_chroma_int,format=gbrp",
                            '-an', '-r', 원본['빠르기'], '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'veryfast', str(보냄)],
                           capture_output=True, stdin=subprocess.DEVNULL)
        오류 = r.stderr.decode('utf-8', 'replace').strip()
        if r.returncode or 오류:   # 원본은 앞에서 끝까지 풀어 보았으니 무슨 까닭이든 원본 탓이 아니다
            raise 지금못함(f'보낼 토막을 못 만듦: {오류[-300:] or f"종료 {r.returncode:#x}"}')
        본 = 재기(보냄)
        if (본['w'], 본['h'], 본['장']) != (w소, h소, n):
            raise 손질못함(f'보낼 토막이 다름({본["w"]}×{본["h"]} {본["장"]}장, {n}장이어야 함)')
        그대로인가([(src, 이름)])   # 다른 판에서 뜬 토막이 이 지문의 이름으로 남지 않게
        try:
            쓴, 남은 = 부르기(보냄, 묶음고르기(n)[0], 서버상한초(n), 칸 / '받음', 메모)
        finally:   # 받은 것은 곧바로 제 이름으로 놓는다. 부르기가 받은 뒤에 넘어지거나 아래에서 살피다 끊겨도, 다음에 같은 잣대로 살펴 쓰니 몫이 다시 들지 않는다
            for p in [p for p in (칸 / '받음').rglob('*') if p.is_file()]:
                자리놓기(p, 키움, 번=80)
    finally:
        if not any(p.is_file() for p in (칸 / '받음').rglob('*')):   # 몫을 치르고 받은 것은 끝내 못 놓았어도 지우지 않는다
            shutil.rmtree(칸, ignore_errors=True)
    흠 = 토막흠(키움, 원작은)
    if 흠:   # 지우지는 않는다. 살피는 도구가 잠깐 못 뜬 것이면 다음에 그대로 쓰고, 정말 틀린 것이면 새로 받은 것이 덮는다
        raise 손질못함(f'서버가 돌려준 토막을 못 씀: {흠}')
    return 쓴 or 0.0, 남은


class 흐름재기:
    """스레드마다 제 것을 가진 DIS 움직임 재기(같은 것을 나눠 쓰면 값이 섞인다)."""

    def __init__(self):
        self.칸 = threading.local()

    def __call__(self, a, b):
        if not hasattr(self.칸, 'dis'):
            self.칸.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        return self.칸.dis.calc(a, b, None)


def 서버한장(l, o, 바탕, 세기=0.9):
    """키운 판에서 고운 결만 받는다. 원본 둘레의 밝기 폭으로 묶어 흰 테두리를 막는다."""
    s = 확(l, cv2.INTER_LANCZOS4)
    s = s + 확(l - 축(s))
    r = s + 세기 * (되비추기(l, o) - s)
    return 여덟비트(np.clip(r, cv2.erode(바탕, 셋).astype(np.float32) - 5, cv2.dilate(바탕, 셋).astype(np.float32) + 5))


def 서버맞추기(src, 원본, 토막들, 구간, out, 적을글, 재료들=(), 앞뒤=3) -> dict:
    """토막들 [(a, b, 파일)]에서 구간 (처음 장, 끝 장)을 원본에 맞추고, 더해진 결의 떨림을 앞뒤 장과 섞어 줄인 뒤 원본과 같은 길이로 쓴다.
    결은 원본에서 잰 움직임을 따라 옮겨 섞고, 움직임이 맞지 않는 자리는 섞지 않는다."""
    n, (처음, 마지막) = 원본['장'], 구간
    원읽개 = 읽개(src, w소, h소, 'rgb24')
    큰 = [(a, b, 읽개(p, W, H, 'rgb24')) for a, b, p in 토막들]
    쓸 = 쓰개(out, src, 원본['빠르기'], 적을글, 재료들, crf=8)
    흐름, gx, gy = 흐름재기(), *np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    바탕, 회색, 결, 섞인, 색, 읽은 = {}, {}, {}, [], [], 0
    앞선 = cv2.getNumThreads()
    cv2.setNumThreads(2)

    def 채우기(끝):
        nonlocal 읽은
        while 읽은 <= min(끝, n - 1):
            t = 읽은
            d = 원읽개.날것()
            if d is None:
                raise 지금못함(f'온전하던 원본이 푸는 사이 {t}장에서 끊김')
            l = 원읽개.풀기(d).astype(np.float32)
            바탕[t] = 여덟비트(확(l, cv2.INTER_LANCZOS4))
            if 처음 <= t <= 마지막:
                합, 몫 = 0, 0.0
                for a, b, r in 큰:
                    if not a <= t <= b:
                        continue
                    u = r.날것()
                    if u is None:
                        raise 지금못함(f'온전하던 토막 {a}~{b}이 푸는 사이 {t}장에서 끊김')
                    # 겹친 자리는 뒤 토막으로 서서히 넘긴다. 토막의 처음과 끝일수록 덜 믿는다
                    무게 = min(t - a + 1 if a > 처음 else 토막겹침 + 1, b - t + 1 if b < 마지막 else 토막겹침 + 1, 토막겹침 + 1)
                    합 = 합 + 무게 * 서버한장(l, r.풀기(u).astype(np.float32), 바탕[t]).astype(np.float32)
                    몫 += 무게
                if not 몫:
                    raise 손질못함(f'{t}장을 가진 키운 토막이 없음')
                결[t] = (합 / 몫 - 바탕[t]).astype(np.float32)
                회색[t] = cv2.resize(cv2.cvtColor(바탕[t], cv2.COLOR_RGB2GRAY), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
            읽은 += 1

    def 옆장(t, s):
        f = cv2.resize(흐름(회색[t], 회색[s]), (W, H), interpolation=cv2.INTER_LINEAR) * 2.0
        mx, my = gx + f[..., 0], gy + f[..., 1]
        d = cv2.remap(결[s], mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        c = cv2.remap(바탕[s], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        w = cv2.GaussianBlur(cv2.absdiff(c, 바탕[t]).max(2).astype(np.float32), (0, 0), 3)
        w = cv2.exp(-(w / 5.0) ** 2)
        w[(mx < 0) | (mx > W - 1) | (my < 0) | (my > H - 1)] = 0
        return d * w[..., None], w

    try:
        for a, _, r in 큰:   # 구간보다 먼저 시작하는 토막은 앞 장을 건너뛴다
            for _ in range(처음 - a):
                r.날것()
        with cf.ThreadPoolExecutor(일꾼수()) as 일:
            for t in range(n):
                채우기(t + 앞뒤)
                if not 처음 <= t <= 마지막:
                    쓸.쓰기(바탕[t])
                else:
                    합, 무게 = 결[t].copy(), np.ones((H, W), np.float32)
                    for d, w in 일.map(lambda s: 옆장(t, s), [s for s in range(max(처음, t - 앞뒤), min(마지막, t + 앞뒤) + 1) if s != t]):
                        합 += d
                        무게 += w
                    m = 합 / 무게[..., None]
                    섞인.append(float(무게.mean()))
                    색.append(평균색(m))
                    쓸.쓰기(여덟비트(바탕[t].astype(np.float32) + m))
                for 칸 in (바탕, 회색, 결):
                    칸.pop(t - 앞뒤, None)
        for r in (원읽개, *(x[2] for x in 큰)):   # 색보다 먼저 본다
            r.흠보기()
        뒤색 = np.mean(색, 0)
        if np.abs(뒤색).max() > 2.0:
            raise 손질못함(f'맞춘 색이 원본과 맞지 않음({np.round(뒤색, 1).tolist()})')
        쓸.마치기(원본)
    except BaseException:
        쓸.버리기()
        raise
    finally:
        cv2.setNumThreads(앞선)
        for r in (원읽개, *(x[2] for x in 큰)):
            r.닫기()
    return {'색차이뒤': [round(float(v), 1) + 0.0 for v in 뒤색], '섞인장': round(float(np.mean(섞인)), 1)}


def 구간풀기(글, n) -> tuple:
    if 글 is None:
        return 0, n - 1
    try:
        a, b = (int(x) for x in 글.split('-'))
    except ValueError:
        raise 사용법틀림(f'--구간은 「처음 장-끝 장」으로 쓴다(지금 {글})') from None
    b = min(b, n - 1)
    if not 0 <= a <= b:
        raise 사용법틀림(f'--구간이 영상 밖이거나 거꾸로임(지금 {글}, 영상은 0-{n - 1})')
    return a, b


def 서버손질(src, out, 구간=None, 메모='', 다시=False, 부르기=None, 남은초=None, 있던것만=False) -> dict:
    t0, 폴더 = time.time(), 작업폴더()
    자리확인(out, src)
    작업폴더밖(폴더, src, out)
    이름 = 지문(src)   # 무엇보다 먼저 잰다. 이 뒤에 바뀌면 보내기 앞과 끝에서 걸린다
    s = 원본보기(src)
    a, b = 구간풀기(구간, s['장'])
    뿌리글 = f'synk-polish {판번호} server src={이름} span='
    적힌 = '' if 다시 else 있던글(out, s)
    if 적힌.startswith(뿌리글):
        c, d = (int(x) for x in 적힌[len(뿌리글):].split('-'))
        if c <= a and b <= d:   # 더 넓게 키워 둔 판이면 그대로 쓴다
            그대로인가([(src, 이름)])
            return {'ok': True, '방식': '서버', '재사용': True, '나옴': str(out), '지문': 이름, '장': s['장'], '구간': [c, d]}
    if 있던것만:
        raise 맞는판없음(f'지금 원본으로 만든 서버 판이 없음: {out}')
    묵은것치우기(폴더)
    있는 = 키워둔것(폴더, 이름, s['작은'])
    토막 = 토막고르기(a, b, 있는)
    부르기 = 부르기 or _서버부르기
    # 잡는 초(상한)는 실제로 쓰는 초보다 크다. 그 차이가 큰 토막부터 키워야 몫이 적게 남은 날에도 끝까지 잡을 수 있다
    새로 = sorted((t for t in 토막 if t not in 있는), key=lambda t: 서버예상초(t[1] - t[0] + 1) - 서버상한초(t[1] - t[0] + 1))
    if 새로:
        묶어보기(src, s)
    if len(새로) > 1:   # 한 토막만 쓰고 모자라 멈추지 않게 처음에 다 되는지 본다
        길이들, 있음 = [y - x + 1 for x, y in 새로], (남은초 or _서버남은초)()
        필요 = max(sum(map(서버예상초, 길이들[:i])) + 서버상한초(n) for i, n in enumerate(길이들))   # 앞 토막들을 쓴 뒤에도 이 토막의 상한만큼 잡을 수 있어야 한다
        if 필요 > 있음:
            raise _허깅페이스().한도모자람(f'지금 쓸 수 있는 서버 몫 {있음:.0f}초가 이 영상에 들 {필요:.0f}초보다 적음(새로 키울 {sum(길이들)}장)')
    쓴, 남 = 0.0, None
    for x, y in 새로:
        쓴초, 남은 = 토막받기(src, s, x, y, 이름, 폴더, 메모 or f'{Path(src).stem} 업스케일', 부르기)
        쓴, 남 = 쓴 + 쓴초, 남은 if 남은 is not None else 남
    본 = 서버맞추기(src, s, [(x, y, 토막이름(폴더, 이름, x, y)) for x, y in 토막], (a, b), out, f'{뿌리글}{a}-{b}', [(src, 이름)])
    return {'ok': True, '방식': '서버', '재사용': False, '나옴': str(out), '지문': 이름, '장': s['장'], '구간': [a, b], '토막': len(토막), '쓴초': round(쓴, 1), '남은초': 남, **본, '초': round(time.time() - t0)}


# ── 명령 ───────────────────────────────────────────────────────────────

def 사람글(r) -> str:
    if r['방식'] == '원본':
        return f'쓸 수 있는 원본({r["장"]}장)'
    if r['재사용']:
        return f'이미 있음 {r["나옴"]}'
    if r['방식'] == '구글':
        색 = lambda x: '/'.join(f'{v:+.1f}' for v in x)  # noqa: E731
        return (f'만듦 {r["나옴"]} ({r["장"]}장, {r["초"]}초) — 색 차이(RGB) {색(r["색차이전"])} → {색(r["색차이뒤"])}, 얼굴에 지어낸 결 {r["얼굴금전"]} → {r["얼굴금뒤"]}'
                + (f', 원본으로 채운 장 {r["채운장"]}' if r['채운장'] else ''))
    return f'만듦 {r["나옴"]} ({r["장"]}장 중 {r["구간"][0]}~{r["구간"][1]}장, {r["초"]}초) — 서버 몫 {r["쓴초"]}초' + (f', 남은 몫 {r["남은초"]:.0f}초' if r['남은초'] is not None else '')


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description='키운 영상을 원본 720p에 맞춰 바로잡는다', formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='명령', required=True)
    구 = sub.add_parser('구글')
    구.add_argument('원본'); 구.add_argument('사케'); 구.add_argument('나올')
    서 = sub.add_parser('서버')
    서.add_argument('원본'); 서.add_argument('나올'); 서.add_argument('--구간'); 서.add_argument('--메모', default=''); 서.add_argument('--있던것만', action='store_true')
    볼 = sub.add_parser('원본')
    볼.add_argument('원본')
    for x in (구, 서):
        x.add_argument('--다시', action='store_true')
    for x in (구, 서, 볼):
        x.add_argument('--json', action='store_true')
    a = ap.parse_args(argv)
    if os.name == 'nt':   # 다른 일을 밀어내지 않게 낮은 우선순위로 돈다(딸린 ffmpeg도 물려받는다)
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
    try:
        메모리보기(시작메모리)
        if a.명령 == '원본':
            이름 = 지문(a.원본)
            본 = 원본보기(a.원본)
            묶어보기(a.원본, 본)
            그대로인가([(a.원본, 이름)])
            r = {'ok': True, '방식': '원본', '지문': 이름, '장': 본['장']}
        elif a.명령 == '구글':
            r = 구글손질(a.원본, a.사케, a.나올, a.다시)
        else:
            r = 서버손질(a.원본, a.나올, a.구간, a.메모, a.다시, 있던것만=a.있던것만)
    except Exception as e:  # noqa: BLE001
        이름 = type(e).__name__
        코드 = {'사용법틀림': 2, '한도모자람': 3, '멈춰있음': 4, '맞는판없음': 5, '지금못함': 6}.get(이름, 1)
        글 = str(e) if isinstance(e, 손질못함) or 코드 > 2 else f'{이름}: {e}'
        if 코드 == 1 and 모자란탓인가(e):
            코드, 글 = 6, f'이 PC의 메모리나 디스크가 모자람({글})'
        print(json.dumps({'ok': False, '코드': 코드, '까닭': 글[:600]}, ensure_ascii=False) if a.json else f'✗ {글}', file=sys.stdout if a.json else sys.stderr)
        return 코드
    print(json.dumps(r, ensure_ascii=False) if a.json else 사람글(r))
    return 0


if __name__ == '__main__':
    for 흐름줄 in (sys.stdout, sys.stderr):
        흐름줄.reconfigure(encoding='utf-8')
    raise SystemExit(main())
