"""tools/고화질손질.py — 지어낸 장면으로 색 되돌리기, 얼굴 실금 지우기, 원본 가리기, 서버 토막 고르기를 시험한다(망 · 브라우저 · GPU 안 씀)
python -X utf8 tests/고화질손질.test.py            모두(3분쯤, PC가 붐비면 8분)
python -X utf8 tests/고화질손질.test.py 구글길     한 묶음만(구글길 · 서버길 · 셈)"""
import contextlib
import ctypes
import functools
import hashlib
import importlib.util
import io
import itertools
import json
import math
import os
import random
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import cv2
import numpy as np

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('고화질손질', REPO / 'tools' / '고화질손질.py')
gj = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gj)
진짜남은메모리 = gj.남은메모리
gj.남은메모리 = lambda: math.inf   # 답이 이 PC의 지금 형편에 따라 달라지지 않게 한다. 모자랄 때를 볼 시험은 저마다 값을 준다

얼굴 = (slice(330, 670), slice(380, 700))        # 1080×1920에서 얼굴 한가운데(살빛)
털 = (slice(1120, 1680), slice(220, 860))        # 털 결이 있는 자리
벽 = (slice(60, 220), slice(60, 1000))


def 장면(t, 씨=0):
    """2160×3840 진짜 장면 한 장. 벽, 살빛 얼굴과 눈, 옆으로 움직이는 털 뭉치."""
    난 = np.random.default_rng(씨)
    x = np.linspace(0, 1, 2160, dtype=np.float32)
    그림 = np.empty((3840, 2160, 3), np.float32)
    그림[:] = np.stack([206 + 10 * x, 194 + 6 * x, 176 + 4 * x], -1)
    cv2.ellipse(그림, (1080 + 60 * 씨, 1000), (430, 520), 0, 0, 360, (228, 178, 148), -1, cv2.LINE_AA)
    for 눈 in (900, 1260):
        cv2.circle(그림, (눈 + 60 * 씨, 900), 46, (34, 28, 26), -1, cv2.LINE_AA)
    천 = np.empty((1500, 1700, 3), np.float32)
    천[:] = (222, 104, 92)
    for _ in range(9000):
        a, 각, 길이, 밝 = 난.integers(0, (1700, 1500)), 난.uniform(0, 6.283), 난.uniform(18, 60), 난.uniform(-46, 46)
        끝 = (int(a[0] + 길이 * np.cos(각)), int(a[1] + 길이 * np.sin(각)))
        cv2.line(천, (int(a[0]), int(a[1])), 끝, (222 + 밝, 104 + 밝, 92 + 밝), 3, cv2.LINE_AA)
    그림[2100:3600, 230 + 12 * t:1930 + 12 * t] = 천
    return 그림


def 구글처럼(그림, 씨=0):
    """분홍빛으로 돌리고 얼굴에 없던 실금을 그린다."""
    난, g = np.random.default_rng(90 + 씨), 그림.copy()
    for _ in range(46):
        a = 난.integers((760, 640), (1400, 1360))
        cv2.line(g, (int(a[0]), int(a[1])), (int(a[0] + 난.integers(-130, 130)), int(a[1] + 난.integers(-50, 50))), (176, 126, 100), 4, cv2.LINE_AA)
    return g + np.float32([7, -3, 1])


def 쓰기(장들, p, 소리=False, 빠르기='24', 음=440):
    """Flow처럼 smpte170m으로 쓴다. 음은 소리의 높이(Hz) — 어느 파일의 소리인지 가리는 데 쓴다."""
    h, w = 장들[0].shape[:2]
    명령 = ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', 빠르기, '-i', '-']
    if 소리:
        명령 += ['-f', 'lavfi', '-t', str(float(len(장들) / gj.빠르기수(빠르기))), '-i', f'sine=frequency={음}:sample_rate=48000', '-c:a', 'aac']
    r = subprocess.run([*명령, '-vf', 'scale=out_color_matrix=smpte170m:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=colorspace=smpte170m',
                        '-c:v', 'libx264', '-crf', '8', '-preset', 'ultrafast', str(p)], input=b''.join(gj.여덟비트(x).tobytes() for x in 장들), capture_output=True)
    assert r.returncode == 0, r.stderr.decode('utf-8', 'replace')[-400:]
    return p


def 읽기(p, 폭=1080, 높이=1920):
    r, 장들 = gj.읽개(p, 폭, 높이, 'rgb24', 'area' if 폭 < 720 else 'lanczos'), []
    while (d := r.날것()) is not None:
        장들.append(r.풀기(d).astype(np.float32))
    r.닫기()
    return 장들


def 결(x, 자리):
    y = x[자리] @ gj.밝기몫
    return float(np.abs(y - cv2.GaussianBlur(y, (0, 0), 1.2)).mean())


def 소리지문(p):
    """소리 줄기마다의 지문을 줄기 차례대로. 못 뽑으면 빈 값끼리 같다고 하지 않게 멈춘다."""
    r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(p), '-map', '0:a', '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-'], capture_output=True, text=True)
    assert r.returncode == 0 and 'MD5=' in r.stdout, r.stderr[-400:]
    return r.stdout.split()


def 때맞음(시험, 나온, 원본):
    """나온 파일의 빠르기, 영상과 소리의 시작과 길이가 원본과 같은가."""
    잰 = []
    for p in (나온, 원본):
        d = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,r_frame_rate,start_time,duration', '-of', 'json', str(p)], capture_output=True, text=True).stdout)
        잰.append(d['streams'])
    a, b = 잰
    시험.assertEqual([(x['codec_type'], x['r_frame_rate']) for x in a], [(x['codec_type'], x['r_frame_rate']) for x in b])   # 줄기의 수와 차례까지
    for x, y in zip(a, b):
        for 칸 in ('start_time', 'duration'):
            시험.assertAlmostEqual(float(x[칸]), float(y[칸]), delta=0.005, msg=f'{y["codec_type"]} {칸}')


def 줄이기(x, w, h):
    return cv2.resize(x, (w, h), interpolation=cv2.INTER_AREA)


def 변환(p, out, *옵션):
    r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(p), *옵션, str(out)], capture_output=True)
    assert r.returncode == 0, r.stderr.decode('utf-8', 'replace')[-400:]
    return out


def 뭉개기(p, 줄기='v:0', 몇째=-1):
    """묶음 하나(그대로 두면 마지막 장)의 가운데를 0으로 덮는다. 묶음 수는 그대로지만 끝까지 온전히 풀리지 않는다."""
    자리 = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 줄기, '-show_entries', 'packet=pos,size', '-of', 'json', str(p)], capture_output=True, text=True).stdout)['packets'][몇째]
    with open(p, 'r+b') as f:
        f.seek(int(자리['pos']) + int(자리['size']) // 3)
        f.write(bytes(int(자리['size']) // 2))
    assert subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-map', f'0:{줄기}', '-f', 'null', '-'], capture_output=True).stderr, f'뭉갠 것이 티가 나지 않음: {p}'


def 명령(*인자):
    """명령으로 부른다 → (종료 코드, JSON 답)"""
    글 = io.StringIO()
    with contextlib.redirect_stdout(글):
        코드 = gj.main([*map(str, 인자), '--json'])
    return 코드, json.loads(글.getvalue())


def 재고_바뀜(진짜):
    """원본보기를 갈음한다. 제대로 잰 바로 뒤에 원본의 내용이 바뀐다(다른 실행이 같은 이름으로 다시 구웠다)."""
    def 보기(p):
        s = 진짜(p)
        덧붙이기(p)
        return s
    return 보기


def 덧붙이기(p):
    """영상으로는 그대로 읽히지만 내용 지문은 달라지게 mp4 끝에 빈 상자를 붙인다(같은 이름으로 다시 구운 판이 놓인 흉내)."""
    with open(p, 'ab') as f:
        f.write((64).to_bytes(4, 'big') + b'free' + bytes(56))


def 바꿔풀기(폭, 바꿀):
    """이 폭으로 장을 푸는 것만 바꿀 파일에서 풀게 한다. 앞서 살필 때는 온전하던 파일이 만드는 사이에 잘못 풀리는 모습이다."""
    진짜 = gj.읽개
    return patch.object(gj, '읽개', lambda p, w, *a, **k: 진짜(바꿀 if w == 폭 else p, w, *a, **k))


@contextlib.contextmanager
def 쥐고(p, 놓을때=4):
    """다른 프로그램처럼 p를 혼자 쓰겠다고 쥔다(윈도). 도구가 다시 열기 전에 쉬는 것이 놓을때번째면 놓는다. → 쉰 초들"""
    k, 쉰 = ctypes.windll.kernel32, []
    k.CreateFileW.restype, k.CloseHandle.argtypes = ctypes.c_void_p, [ctypes.c_void_p]
    쥔것 = [k.CreateFileW(str(p), 0x80000000, 0, None, 3, 0, None)]
    assert 쥔것[0] not in (None, ctypes.c_void_p(-1).value), f'못 쥠: {p}'

    def 쉼(초):
        쉰.append(round(초, 1))
        if len(쉰) == 놓을때:
            k.CloseHandle(쥔것.pop())

    try:
        with patch.object(gj.time, 'sleep', 쉼):
            yield 쉰
    finally:
        if 쥔것:
            k.CloseHandle(쥔것.pop())


class 구글길(unittest.TestCase):
    장 = 7

    @classmethod
    def setUpClass(cls):
        cls.칸 = Path(tempfile.mkdtemp(prefix='손질시험-'))
        진짜 = [장면(t) for t in range(cls.장)]
        cls.참 = [줄이기(x, 1080, 1920) for x in 진짜]
        cls.구글장 = [구글처럼(x) for x in 진짜]
        cls.원본 = 쓰기([줄이기(x, 720, 1280) for x in 진짜], cls.칸 / 's1_a.mp4', 소리=True)
        cls.사케 = 쓰기(cls.구글장, cls.칸 / 's1_a_4k.mp4', 소리=True, 음=990)   # 4K에는 다른 소리를 넣어 원본 소리가 가는지 본다

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.칸, ignore_errors=True)

    def test_색과_얼굴은_원본대로_털은_구글의_고운_결로(self):
        out = self.칸 / 's1_a_손질.mp4'
        r = gj.구글손질(self.원본, self.사케, out)
        self.assertEqual((r['ok'], r['재사용'], r['장'], r['채운장'], r['지문']), (True, False, self.장, 0, gj.지문(self.원본)))
        self.assertLess(r['다름'], gj.다름한도)
        for 잰, 넣은 in zip(r['색차이전'], (7, -3, 1)):
            self.assertAlmostEqual(잰, 넣은, delta=1.5)
        self.assertLess(max(abs(x) for x in r['색차이뒤']), 0.7, r)
        self.assertLess(r['얼굴금뒤'], 0.5 * r['얼굴금전'], r)
        나온, 원, 구 = 읽기(out)[3], gj.원본키움(읽기(self.원본, 720, 1280)[3]), 줄이기(self.구글장[3], 1080, 1920)
        참 = self.참[3]
        # 얼굴: 구글이 그은 금이 거의 사라진다(진짜 장면과의 차이가 구글판의 셋째 밑)
        self.assertLess(결(나온, 얼굴), 0.35 * 결(구, 얼굴))
        # 털: 원본을 그냥 늘린 것보다 또렷하고, 진짜 장면에 더 가깝다
        self.assertGreater(결(나온, 털), 1.1 * 결(원, 털))
        self.assertLess(np.abs(나온[털] - 참[털]).mean(), np.abs(원[털] - 참[털]).mean())
        # 벽: 분홍빛이 남지 않는다
        self.assertLess(np.abs(gj.평균색(나온[벽]) - gj.평균색(참[벽])).max(), 1.2)
        # 파일: 크기, 장 수, 소리는 원본과 같고 색 꼬리표는 bt709
        d = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,color_space,color_transfer,color_primaries,color_range',
                                       '-of', 'json', str(out)], capture_output=True, text=True).stdout)['streams'][0]
        self.assertEqual((d['width'], d['height'], d['color_space'], d['color_transfer'], d['color_primaries'], d['color_range']), (1080, 1920, 'bt709', 'bt709', 'bt709', 'tv'))
        self.assertEqual(소리지문(out), 소리지문(self.원본))
        self.assertNotEqual(소리지문(out), 소리지문(self.사케))
        때맞음(self, out, self.원본)
        self.assertFalse(list(self.칸.glob('*.tmp.mp4')))
        # 같은 재료면 다시 만들지 않고, 4K가 바뀌면 새로 만든다
        때 = out.stat().st_mtime_ns
        r1 = gj.구글손질(self.원본, self.사케, out)
        self.assertEqual((r1['재사용'], r1['지문']), (True, gj.지문(self.원본)))
        self.assertEqual(out.stat().st_mtime_ns, 때)
        다른4k = 쓰기(self.구글장[:-1], self.칸 / '짧은_4k.mp4')
        r2 = gj.구글손질(self.원본, 다른4k, out)
        self.assertEqual((r2['재사용'], r2['장'], r2['채운장']), (False, self.장, 1))

    def test_이름과_장_수가_그대로여도_내용이_바뀌면_새로_만든다(self):
        원본, 사케, out = (self.칸 / x for x in ('새.mp4', '새_4k.mp4', '새_손질.mp4'))
        for 진짜, p in ((self.원본, 원본), (self.사케, 사케)):
            덧붙이기(shutil.copy(진짜, p))
        self.assertFalse(gj.구글손질(원본, 사케, out)['재사용'])
        for 바뀐 in (사케, 원본):
            self.assertTrue(gj.구글손질(원본, 사케, out)['재사용'])
            크기 = 바뀐.stat().st_size
            with open(바뀐, 'r+b') as f:   # 끝에 붙여 둔 빈 상자의 한 바이트만 바꾼다. 파일 크기까지 그대로다
                f.seek(-1, os.SEEK_END)
                f.write(b'x')
            self.assertEqual(바뀐.stat().st_size, 크기)
            self.assertFalse(gj.구글손질(원본, 사케, out)['재사용'], 바뀐.name)
            제지문 = [hashlib.sha256(p.read_bytes()).hexdigest()[:16] for p in (원본, 사케)]
            self.assertEqual(gj.재기(out)['적힘'], f'synk-polish {gj.판번호} google src={제지문[0]} up={제지문[1]}')

    def test_장_수가_조금_다른_4K는_모자란_끝을_원본으로_채우고_남는_장을_버린다(self):
        out = self.칸 / '장수_손질.mp4'
        늘린 = [gj.원본키움(x) for x in 읽기(self.원본, 720, 1280)]
        for 몇장, 채움 in ((self.장 - 3, 3), (self.장 + 3, 0)):
            장들 = [self.구글장[min(t, self.장 - 1)] for t in range(몇장)]
            r = gj.구글손질(self.원본, 쓰기(장들, self.칸 / '장수_4k.mp4'), out)
            self.assertEqual((r['장'], r['채운장'], gj.재기(out)['장']), (self.장, 채움, self.장))
            나온 = 읽기(out)
            for t in (0, 3, 6):   # 번호가 같은 장끼리 맞춘다. 채운 장은 원본을 늘린 것 그대로고 나머지는 구글의 고운 결이 있다
                차 = [float(np.abs(나온[t][털] - self.참[k][털]).mean()) for k in range(self.장)]
                self.assertEqual(int(np.argmin(차)), t)
                (self.assertLess if t >= self.장 - 채움 else self.assertGreater)(결(나온[t], 털), 1.05 * 결(늘린[t], 털), (몇장, t))
        for 몇장 in (self.장 - 4, self.장 + 4):
            장들 = [self.구글장[min(t, self.장 - 1)] for t in range(몇장)]
            with self.assertRaisesRegex(gj.손질못함, '장 수가 맞지 않음'):
                gj.구글손질(self.원본, 쓰기(장들, self.칸 / '장수_4k.mp4'), out)

    def test_다른_영상과_모자란_4K는_만들지_않는다(self):
        out = self.칸 / '안됨.mp4'
        다른 = 쓰기([구글처럼(장면(t, 1), 1) for t in range(3)] * 2 + [구글처럼(장면(3, 1), 1)], self.칸 / '다른_4k.mp4')
        with self.assertRaisesRegex(gj.손질못함, '다른 영상'):
            gj.구글손질(self.원본, 다른, out)
        with self.assertRaisesRegex(gj.손질못함, '9:16 4K가 아님'):
            gj.구글손질(self.원본, self.원본, out)
        늘린 = 쓰기(self.참, self.칸 / '늘린_4k.mp4')   # 1080×1920은 4K가 아니다
        with self.assertRaisesRegex(gj.손질못함, r'9:16 4K가 아님\(1080×1920'):
            gj.구글손질(self.원본, 늘린, out)
        with self.assertRaisesRegex(gj.손질못함, '세로 판이 아님'):
            gj.구글손질(self.사케, self.사케, out)
        self.assertFalse(out.exists())
        코드, 답 = 명령('구글', self.원본, 다른, out)
        self.assertEqual((코드, 답['ok'], 답['코드']), (1, False, 1))
        self.assertIn('다른 영상', 답['까닭'])

    def test_어둡고_밋밋한_화면도_제_짝이면_손질한다(self):
        """윤곽이 거의 없는 화면에 구글이 옅은 결을 지어 넣은 꼴. 실제 720p의 가장 밋밋한 4분의 1에서도 제 짝의 차이는 0.6~1.0이었다(12-24)."""
        y = np.linspace(0, 1, 3840, dtype=np.float32)[:, None]
        벽만 = np.broadcast_to((34 + 9 * y)[..., None] + np.float32([2, 0, -3]), (3840, 2160, 3))
        얼룩 = cv2.GaussianBlur(np.random.default_rng(7).normal(0, 1, (240, 135)).astype(np.float32), (0, 0), 1.2)
        얼룩 = cv2.resize(얼룩 * (2.6 / 얼룩.std()), (2160, 3840), interpolation=cv2.INTER_CUBIC)[..., None]
        원 = 쓰기([줄이기(벽만, 720, 1280)] * 3, self.칸 / '벽.mp4', 소리=True)
        큰 = 쓰기([벽만 + 얼룩] * 3, self.칸 / '벽_4k.mp4')
        차 = np.abs(gj.작은장들(원) - gj.작은장들(큰)).mean()
        self.assertGreater(차, 0.8)
        self.assertGreater(차 / np.abs(gj.작은장들(원)).mean(), 1, '윤곽보다 차이가 큰 화면이어야 이 시험이 뜻이 있다')
        r = gj.구글손질(원, 큰, self.칸 / '벽_손질.mp4')
        self.assertEqual((r['ok'], r['장']), (True, 3))

    def test_나올_자리가_재료와_같으면_덮어쓰지_않는다(self):
        앞 = (gj.지문(self.원본), gj.지문(self.사케))
        이은 = self.칸 / '이은.mp4'
        os.link(self.원본, 이은)   # 이름만 다른 같은 파일
        self.addCleanup(이은.unlink)
        for out in (self.원본, self.사케, self.칸 / '.' / self.원본.name.upper(), 이은):
            with self.assertRaisesRegex(gj.손질못함, '재료와 같은 파일'):
                gj.구글손질(self.원본, self.사케, out)
        for out in (self.원본, 이은):
            with self.assertRaisesRegex(gj.손질못함, '재료와 같은 파일'):
                gj.서버손질(self.원본, out, 부르기=lambda *_: self.fail('서버를 부르면 안 된다'))
        self.assertEqual((gj.지문(self.원본), gj.지문(self.사케)), 앞)

    def test_임시_파일은_새로_만든_이름만_쓰고_지운다(self):
        칸 = self.칸 / '임시'
        칸.mkdir()
        사케, out = Path(shutil.copy(self.사케, 칸 / f'나올.{os.getpid()}.tmp.mp4')), 칸 / '나올.mp4'   # 이 실행이 지을 법한 이름의 재료
        처음 = gj.지문(사케)
        self.assertTrue(gj.구글손질(self.원본, 사케, out)['ok'])
        앞 = {p.name: gj.지문(p) for p in 칸.iterdir()}
        self.assertEqual((앞[사케.name], sorted(앞)), (처음, sorted([사케.name, out.name])))
        with patch.object(gj, '구글한장', side_effect=RuntimeError('끊김')), self.assertRaisesRegex(RuntimeError, '끊김'):
            gj.구글손질(self.원본, 사케, out, 다시=True)
        self.assertEqual({p.name: gj.지문(p) for p in 칸.iterdir()}, 앞, '재료도, 먼저 만든 판도 그대로여야 한다')

    def test_잘린_손질판은_적힌_글이_맞아도_다시_만든다(self):
        out = self.칸 / '잘린_손질.mp4'
        적힐글 = f'synk-polish {gj.판번호} google src={gj.지문(self.원본)} up={gj.지문(self.사케)}'
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(self.사케), '-frames:v', '3', '-vf', 'scale=1080:1920', '-c:v', 'libx264', '-preset', 'ultrafast',
                        '-c:a', 'copy', '-metadata', f'comment={적힐글}', str(out)], check=True)
        본 = gj.재기(out)
        self.assertEqual((본['적힘'], 본['장']), (적힐글, 3))
        r = gj.구글손질(self.원본, self.사케, out)
        self.assertEqual((r['재사용'], gj.재기(out)['장']), (False, self.장))
        # 장 수는 맞는데 소리만 앞에서 잘린 판도 마찬가지다
        짧은소리 = 변환(out, self.칸 / '짧은소리.mp4', '-map', '0', '-c:v', 'copy', '-af', 'atrim=0:0.1', '-c:a', 'aac', '-map_metadata', '0')
        본 = gj.재기(짧은소리)
        self.assertEqual((본['적힘'], 본['장']), (적힐글, self.장))
        self.assertLess(본['소리'], gj.재기(self.원본)['소리'])
        os.replace(짧은소리, out)
        self.assertFalse(gj.구글손질(self.원본, self.사케, out)['재사용'])
        # 묶음 수까지 다 맞는데 소리가 0.2초 밀린 판도 마찬가지다
        밀린소리 = 변환(out, self.칸 / '밀린소리.mp4', '-itsoffset', '0.2', '-i', str(out), '-map', '0:v', '-map', '1:a', '-c', 'copy', '-map_metadata', '0')
        본 = gj.재기(밀린소리)
        self.assertEqual((본['적힘'], 본['장'], 본['소리']), (적힐글, self.장, gj.재기(self.원본)['소리']))
        os.replace(밀린소리, out)
        self.assertFalse(gj.구글손질(self.원본, self.사케, out)['재사용'])
        self.assertEqual(소리지문(out), 소리지문(self.원본))
        # 묶음 수도 소리도 맞는데 마지막 장만 오래 머무는 판도 마찬가지다
        끝이긴 = 변환(out, self.칸 / '끝이긴_손질.mp4', '-c:v', 'libx264', '-preset', 'ultrafast', '-bf', '0', '-c:a', 'copy', '-map_metadata', '0',
                   '-bsf:v', f"setts=duration='if(eq(N,{self.장 - 1}),12*DURATION,DURATION)'")
        본, 제것 = gj.재기(끝이긴), gj.재기(out)
        self.assertEqual(({**본, '길이': 0}, gj.풀다난흠(끝이긴)), ({**제것, '길이': 0}, ''))   # 길이 말고는 모두 같고 온전히 풀린다
        self.assertGreater(본['길이'], 제것['길이'] + 0.2)
        os.replace(끝이긴, out)
        self.assertFalse(gj.구글손질(self.원본, self.사케, out)['재사용'])
        # 재는 폭은 원본 검사와 같다. 길이나 소리의 시작이 0.01초만 달라도 이 원본의 판이 아니고, 재는 끝자리만큼은 봐준다
        것, 원 = gj.재기(out), gj.재기(self.원본)
        for 어긋남, 맞나 in ((0.01, False), (-0.01, False), (0.0005, True)):
            둘 = ({**것, '길이': 것['길이'] + 어긋남}, {**것, '소리늦음': [x + 어긋남 for x in 것['소리늦음']]})
            self.assertEqual([gj.나온것맞음(x, 원) for x in 둘], [맞나, 맞나], 어긋남)
        # 크기도 묶음 수도 그대로인데 화면이나 소리의 속이 깨진 판도 마찬가지다
        for 줄기 in ('v:0', 'a:0'):
            self.assertTrue(gj.구글손질(self.원본, self.사케, out)['재사용'])
            뭉개기(out, 줄기, 3)
            self.assertEqual((gj.재기(out)['적힘'], gj.나온것맞음(gj.재기(out), gj.재기(self.원본))), (적힐글, True))
            self.assertFalse(gj.구글손질(self.원본, self.사케, out)['재사용'], 줄기)

    def test_깨진_4K와_없는_파일은_만들지_않는다(self):
        out = self.칸 / '깨진_손질.mp4'
        깨진 = Path(shutil.copy(self.사케, self.칸 / '깨진_4k.mp4'))
        뭉개기(깨진)
        self.assertEqual(gj.재기(깨진)['장'], self.장)
        with self.assertRaisesRegex(gj.손질못함, '깨져'):
            gj.구글손질(self.원본, 깨진, out)
        with self.assertRaisesRegex(gj.손질못함, '파일을 못 읽음') as 본:
            gj.구글손질(self.칸 / '없는.mp4', self.사케, out)
        self.assertNotIsInstance(본.exception, gj.지금못함, '없는 파일은 기다려도 생기지 않는다')
        self.assertFalse(out.exists())

    def test_온전하던_영상이_푸는_사이_흠을_말하거나_끊기면_넣지_않고_다시_부르게_한다(self):
        out = self.칸 / '푸는사이_손질.mp4'
        for 재료, 폭 in ((self.사케, gj.W), (self.원본, gj.w소)):
            깨진, 짧은 = Path(shutil.copy(재료, self.칸 / '푸는사이.mp4')), 변환(재료, self.칸 / '푸는사이짧은.mp4', '-map', '0:v', '-c', 'copy', '-frames:v', '4')
            딴색 = 변환(재료, self.칸 / '푸는사이딴색.mp4', '-map', '0:v', '-vf', "lutrgb=r=val/4:g=val/4:b=val/4", '-c:v', 'libx264', '-preset', 'ultrafast')
            for p in (깨진, 딴색):
                뭉개기(p)   # 장 수는 그대로고 마지막 장의 그림만 뭉개진다
            for 바꿀, 말 in ((깨진, '흠이 생김'), (딴색, '흠이 생김'), (짧은, '4장에서 끊김')):
                with 바꿔풀기(폭, 바꿀), self.assertRaisesRegex(gj.지금못함, f'^온전하던 영상.*{말}'):
                    gj.구글손질(self.원본, self.사케, out)
                self.assertFalse(out.exists())

    def test_소리와_어긋나거나_깨진_원본은_값이_드는_일_앞에서_멈춘다(self):
        def 다시싸기(이름, *옵션):
            return 변환(self.원본, self.칸 / f'{이름}.mp4', *옵션)

        하나만긴 = 다시싸기('하나만긴', '-vf', "setpts='if(lt(N,3),N,N+1)/24/TB'", '-fps_mode', 'vfr', '-c:v', 'libx264', '-bf', '0', '-c:a', 'copy')
        깨진, 깨진소리 = (Path(shutil.copy(self.원본, self.칸 / f'{이름}.mp4')) for 이름 in ('깨진', '깨진소리'))
        뭉개기(깨진)
        뭉개기(깨진소리, 'a:0', 6)
        늦은화면 = [다시싸기(f'늦은화면{x}', '-itsoffset', x, '-i', str(self.원본), '-map', '1:v', '-map', '0:a', '-c', 'copy') for x in ('0.3', '0.02', '0.005')]
        늦은첫장 = 다시싸기('늦은첫장', '-an', '-c:v', 'copy', '-output_ts_offset', '0.5')   # 견줄 소리도 없이 화면이 0.5초에 시작한다
        끝이긴 = 다시싸기('끝이긴', '-c', 'copy', '-bsf:v', f"setts=duration='if(eq(N,{self.장 - 1}),12*DURATION,DURATION)'")
        self.assertEqual(gj.재기(끝이긴)['장'], self.장)
        # 반 장(0.021초)이 안 되게만 어긋난 무음 원본. 화면은 0초부터 고르게 다시 놓이니 이만큼도 달라진다
        조금늦은 = 다시싸기('조금늦은', '-an', '-c:v', 'copy', '-output_ts_offset', '0.01')
        끝이조금긴 = 다시싸기('끝이조금긴', '-an', '-c:v', 'copy', '-bsf:v', f"setts=duration='if(eq(N,{self.장 - 1}),DURATION+0.01/TB,DURATION)'")
        self.assertAlmostEqual(gj.재기(끝이조금긴)['길이'], self.장 / 24 + 0.01, delta=0.0005)
        # 이웃한 두 장이 0.0015초씩 다가섰다. 제자리에서는 저마다 0.002초 안이지만 두 장의 사이는 0.003초 짧다
        다가선 = 다시싸기('다가선', '-an', '-c:v', 'copy', '-bsf:v', "setts=ts='TS+if(eq(N,3),0.0015,if(eq(N,4),-0.0015,0))/TB'")
        앞을숨긴 = self.칸 / '앞을숨긴.mp4'   # 앞 두 장을 보이지 않게만 한 파일. 묶음은 일곱인데 보이는 것은 다섯 장이다
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', str(2 / 24 + 0.01), '-i', str(self.원본), '-c', 'copy', str(앞을숨긴)], check=True)
        self.assertEqual((gj.재기(앞을숨긴)['장'], len(gj.작은장들(앞을숨긴)) < self.장), (self.장, True))
        못옮길소리 = 변환(self.원본, self.칸 / '못옮길소리.mov', '-c:v', 'copy', '-c:a', 'pcm_mulaw')   # mp4에는 담을 수 없는 소리
        out, 진짜 = self.칸 / '안됨.mp4', gj.작은장들
        for p, 말 in ((하나만긴, '고르게'), (끝이긴, '고르게'), (늦은첫장, '0초부터'), (조금늦은, '0초부터'), (끝이조금긴, '고르게'), (다가선, '고르게'), (깨진, '깨져'), (깨진소리, '깨져'),
                     *((x, '0초부터|소리보다 늦게') for x in 늦은화면), (앞을숨긴, '0초부터'), (self.사케, '세로 판이 아님'), (못옮길소리, '영상을 못 씀|쓰다 끊김')):
            코드, 답 = 명령('원본', p)
            self.assertEqual((코드, 답['ok'], 답['코드']), (1, False, 1), p.name)
            self.assertRegex(답['까닭'], 말)
            부름들 = [lambda: gj.서버손질(p, out, 부르기=lambda *_: self.fail('서버를 부르면 안 된다'), 남은초=lambda: self.fail('몫을 보기 전에 멈춰야 한다'))]
            if p != 못옮길소리:   # 소리를 옮겨 보는 일은 값을 치르기 앞(원본 명령, 서버)에서만 따로 한다. 구글 판은 어차피 제대로 묶는다
                부름들.append(lambda: gj.구글손질(p, self.사케, out))
            for 부름 in 부름들:
                with patch.object(gj, '작은장들', lambda q: 진짜(q) if q == p else self.fail('4K를 풀기 전에 멈춰야 한다')), patch.object(gj, '자리확인', lambda *_: None), \
                        patch.dict('os.environ', {'SYNK_KIUM': str(self.칸 / '중간')}), self.assertRaisesRegex(gj.손질못함, 말):
                    부름()
        self.assertFalse(out.exists())
        # 멀쩡한 원본은 지난다. Flow의 720p는 B프레임이 있어 묶음이 보이는 차례대로 놓이지 않는다
        섞인 = 다시싸기('섞인', '-c:v', 'libx264', '-preset', 'medium', '-bf', '3', '-b_strategy', '0', '-c:a', 'copy')
        때들 = [float(x.strip(',')) for x in subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', str(섞인)], capture_output=True, text=True).stdout.split()]
        self.assertNotEqual(때들, sorted(때들))
        소리없는 = 다시싸기('소리없는', '-an', '-c:v', 'copy')
        for p in (self.원본, 섞인, 소리없는):
            self.assertEqual(명령('원본', p), (0, {'ok': True, '방식': '원본', '지문': hashlib.sha256(p.read_bytes()).hexdigest()[:16], '장': self.장}), p.name)
        # 살펴보는 사이 바뀌었으면 어느 판을 살펴봤는지 말할 수 없으니 됐다고 하지 않는다
        바뀔 = Path(shutil.copy(self.원본, self.칸 / '보다바뀔.mp4'))
        for 자리 in ('원본보기', '묶어보기'):
            진짜일 = getattr(gj, 자리)
            with patch.object(gj, 자리, lambda *a: (진짜일(*a), 덧붙이기(바뀔))[0]):
                코드, 답 = 명령('원본', 바뀔)
            self.assertEqual((코드, 답['ok'], '재료가 바뀜' in 답['까닭']), (1, False, True), 자리)
        with patch.object(gj, '작은장들', lambda p: 진짜(p)[:-1]), self.assertRaisesRegex(gj.손질못함, '보이는 장 수'):   # 묶음은 다 있는데 한 장이 풀려 나오지 않는다
            gj.원본보기(self.원본)
        진짜재기 = gj.재기
        with patch.object(gj, '재기', lambda p: {**진짜재기(p), '소리늦음': [-0.01]}), self.assertRaisesRegex(gj.손질못함, '소리보다 늦게'):   # 화면은 0초부터 고른데 소리가 그보다 먼저 시작한다
            gj.원본보기(self.원본)
        # 묶어 본 것이 원본과 다르면 무엇이 다른지 한 줄로 알린다
        with self.assertRaisesRegex(gj.손질못함, r'^나온 영상이 원본과 다름: .{1,300}$'):
            gj.묶어보기(self.원본, {**gj.원본보기(self.원본), '소리': [1]})

    @unittest.skipUnless(os.name == 'nt', '파일을 혼자 쓰겠다고 쥐는 것은 윈도에서만 된다')
    def test_다른_프로그램이_잠깐_쥔_영상은_깨진_것으로_보지_않고_다시_연다(self):
        with tempfile.TemporaryDirectory(prefix='polish-') as 칸:   # 이름에 한글이 있을 때와 없을 때 ffmpeg이 하는 말이 다르다
            for p in (self.원본, Path(칸, 'plain.mp4')):
                if p != self.원본:
                    shutil.copyfile(self.원본, p)
                for 읽기 in (gj.재기, gj.풀다난흠, gj.작은장들):
                    바른 = 읽기(p)
                    with 쥐고(p) as 쉰:
                        self.assertTrue(np.array_equal(읽기(p), 바른), (p.name, 읽기.__name__))
                    self.assertEqual(쉰, [.3, .6, .9, 1.2], (p.name, 읽기.__name__))
                with 쥐고(p, 놓을때=99) as 쉰, self.assertRaisesRegex(gj.지금못함, '영상을 지금은 못 읽음'):   # 내내 쥐고 있으면 멈춘다
                    gj.재기(p)
                self.assertEqual(len(쉰), 4)
        진짜 = gj.재기
        with contextlib.ExitStack() as 쥔:   # 크기를 잰 바로 뒤부터 쥔다. 장이 놓인 때를 못 읽은 것을 고르지 않다고 하지 않는다
            with patch.object(gj, '재기', lambda p: (진짜(p), 쥔.enter_context(쥐고(p)))[0]):
                self.assertEqual(gj.원본보기(self.원본)['장'], self.장)

    def test_묶어_본_것을_못_지워도_멀쩡한_원본을_물리치지_않는다(self):
        진짜, 연 = gj.재기, []

        def 재고쥠(p):   # 백신 같은 다른 프로그램이 막 만든 파일을 열어 두면, 윈도에서는 그동안 이름을 바꾸지도 지우지도 못한다
            본 = 진짜(p)
            if Path(p).name.startswith('검은'):
                연.append(open(p, 'rb'))
            return 본

        self.addCleanup(lambda: [f.close() for f in 연])
        with patch.object(gj, '재기', 재고쥠), patch.object(tempfile, 'tempdir', str(self.칸)):
            self.assertEqual(명령('원본', self.원본), (0, {'ok': True, '방식': '원본', '지문': gj.지문(self.원본), '장': self.장}))
            with self.assertRaisesRegex(gj.손질못함, '^나온 영상이 원본과 다름'):   # 멈출 때도 못 지웠다는 말이 아니라 멈춘 까닭을 말한다
                gj.묶어보기(self.원본, {**gj.원본보기(self.원본), '소리': [1]})
        self.assertEqual(len(연), 2)

    def test_소리가_늦게_시작하는_원본은_그_차이까지_옮긴다(self):
        src, out = 변환(self.원본, self.칸 / '소리늦음.mp4', '-itsoffset', '0.3', '-i', str(self.원본), '-map', '0:v', '-map', '1:a', '-c', 'copy'), self.칸 / '소리늦음_손질.mp4'
        늦음 = gj.재기(src)['소리늦음'][0]
        self.assertAlmostEqual(늦음, 0.3, delta=0.03)
        gj.구글손질(src, self.사케, out)
        본 = gj.재기(out)
        self.assertAlmostEqual(본['소리늦음'][0], 늦음, delta=0.002)
        self.assertEqual((본['소리'], 소리지문(out)), (gj.재기(self.원본)['소리'], 소리지문(self.원본)))   # 영상이 끝난 뒤의 소리도 자르지 않는다
        때맞음(self, out, src)

    def test_소리_없는_원본에는_4K의_소리를_넣지_않는다(self):
        src, out = 변환(self.원본, self.칸 / '무음.mp4', '-an', '-c:v', 'copy'), self.칸 / '무음_손질.mp4'
        self.assertEqual((gj.재기(src)['소리'], len(gj.재기(self.사케)['소리'])), ([], 1))
        gj.구글손질(src, self.사케, out)
        self.assertEqual((gj.재기(out)['장'], gj.재기(out)['소리']), (self.장, []))
        때맞음(self, out, src)
        self.assertTrue(gj.구글손질(src, self.사케, out)['재사용'])

    def test_초당_24장이_아닌_원본도_제_빠르기로_만든다(self):
        src, out = 쓰기([줄이기(x, 720, 1280) for x in self.참], self.칸 / '서른.mp4', 소리=True, 빠르기='30'), self.칸 / '서른_손질.mp4'
        사케 = 쓰기(self.구글장, self.칸 / '서른_4k.mp4', 빠르기='30')
        self.assertFalse(gj.구글손질(src, 사케, out)['재사용'])
        self.assertEqual((gj.재기(out)['빠르기'], 소리지문(out)), ('30/1', 소리지문(src)))
        때맞음(self, out, src)
        self.assertTrue(gj.구글손질(src, 사케, out)['재사용'])
        with self.assertRaisesRegex(gj.손질못함, '빠르기가 다름'):
            gj.구글손질(src, self.사케, out)

    def test_만드는_사이_재료가_바뀌면_남기지_않는다(self):
        진짜 = gj.구글한장
        for 어느 in ('원본', '사케'):
            재료 = {'원본': Path(shutil.copy(self.원본, self.칸 / '바뀔.mp4')), '사케': Path(shutil.copy(self.사케, self.칸 / '바뀔_4k.mp4'))}
            out, 한번 = self.칸 / f'바뀐_{어느}_손질.mp4', []

            def 한장(l, g):
                if not 한번:
                    한번.append(1)
                    덧붙이기(재료[어느])
                return 진짜(l, g)

            with patch.object(gj, '구글한장', 한장), patch.object(gj, '일꾼수', lambda: 1), self.assertRaisesRegex(gj.손질못함, '재료가 바뀜'):
                gj.구글손질(재료['원본'], 재료['사케'], out)
            self.assertFalse(out.exists())
            self.assertFalse(list(self.칸.glob('*.tmp.mp4')))
        # 다 만들어 제자리에 놓으려다 거절되고 기다리는 사이에 바뀌어도 같다. 있던 판은 그대로 둔다
        for 어느 in ('원본', '사케'):
            재료 = {'원본': Path(shutil.copy(self.원본, self.칸 / '끝에바뀔.mp4')), '사케': Path(shutil.copy(self.사케, self.칸 / '끝에바뀔_4k.mp4'))}
            out, 진짜놓기, 거절 = self.칸 / f'끝에바뀐_{어느}_손질.mp4', os.replace, []
            out.write_bytes('있던 판'.encode())

            def 한번거절(p, 자리):
                if Path(자리) == out and not 거절:
                    거절.append(1)
                    raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
                진짜놓기(p, 자리)

            with patch.object(gj.os, 'replace', 한번거절), patch.object(gj.time, 'sleep', lambda _: 거절 and 덧붙이기(재료[어느])), self.assertRaisesRegex(gj.손질못함, '재료가 바뀜'):
                gj.구글손질(재료['원본'], 재료['사케'], out)
            self.assertEqual((거절, out.read_bytes().decode(), list(self.칸.glob('*.tmp.mp4'))), ([1], '있던 판', []), 어느)
        # 이미 만든 판을 다시 쓰는 길도 같다. 지문을 잰 뒤에 원본이 바뀌었으면 옛 판을 됐다고 하지 않는다
        원본, out = Path(shutil.copy(self.원본, self.칸 / '또바뀔.mp4')), self.칸 / '또바뀐_손질.mp4'
        gj.구글손질(원본, self.사케, out)
        with patch.object(gj, '원본보기', 재고_바뀜(gj.원본보기)), self.assertRaisesRegex(gj.손질못함, '재료가 바뀜'):
            gj.구글손질(원본, self.사케, out)


class 서버길(unittest.TestCase):
    장 = 14

    @classmethod
    def setUpClass(cls):
        cls.밑 = Path(tempfile.mkdtemp(prefix='손질서버-'))
        cls.그림 = [줄이기(장면(t), 720, 1280) for t in range(cls.장)]
        cls.원본 = 쓰기(cls.그림, cls.밑 / 's1_a.mp4', 소리=True)
        cls.작은 = gj.작은장들(cls.원본)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.밑, ignore_errors=True)

    def setUp(self):
        self.칸 = Path(tempfile.mkdtemp(prefix='손질칸-'))
        self.addCleanup(shutil.rmtree, self.칸, True)
        환 = patch.dict('os.environ', {'SYNK_KIUM': str(self.칸 / '중간')})
        환.start()
        self.addCleanup(환.stop)
        self.중간 = self.칸 / '중간'
        self.assertEqual(gj.작업폴더(), self.중간, '시험이 진짜 작업 폴더를 건드리면 안 된다')
        self.불림, self.실패할, self.몫, self.뭉갤 = [], set(), math.inf, False
        self.out = self.칸 / 's1_a_서버.mp4'

    def 가짜서버(self, 클립, 묶음, 상한초, 받을곳, 메모):
        """보낸 토막을 1080p로 늘리고 결을 세운 mkv를 받을곳 안의 새 폴더에 둔다(gradio가 그렇게 받는다)."""
        r = gj.재기(클립)
        self.불림.append({'장': r['장'], '빠르기': r['빠르기'], '묶음': 묶음, '상한초': 상한초, '메모': 메모})
        if len(self.불림) in self.실패할:
            raise RuntimeError('서버가 끊김')
        if 상한초 > self.몫:   # 허깅페이스.py 예약하기처럼 상한만큼 잡지 못하면 거절한다
            raise RuntimeError(f'몫이 모자람({상한초}초를 잡으려는데 {self.몫:.0f}초 남음)')
        self.몫 -= gj.서버예상초(r['장'])
        p = Path(받을곳) / 'a1b2' / 'upscaled.mkv'
        p.parent.mkdir(parents=True)
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(클립), '-vf', f'scale=1080:1920:flags=lanczos,unsharp=5:5:1.5{getattr(self, "더", "")}',
                        '-c:v', 'libx264rgb', '-crf', '5', '-preset', 'ultrafast', str(p)], check=True)
        if self.뭉갤:
            뭉개기(p)
        return 12.5, 900.0 - len(self.불림)

    def 키우기(self, **더):
        return gj.서버손질(self.원본, self.out, 부르기=self.가짜서버, 남은초=lambda: 2400, **더)

    def 키우기2(self, 남은):
        return gj.서버손질(self.원본, self.out, 부르기=self.가짜서버, 남은초=lambda: 남은)

    def test_토막으로_나눠_키우고_이어_붙인다(self):
        with patch.object(gj, '토막최대', 8), patch.object(gj, '토막겹침', 3):
            r = self.키우기(메모='시험')
        self.assertEqual((r['ok'], r['재사용'], r['장'], r['구간'], r['토막'], r['지문']), (True, False, 14, [0, 13], 3, gj.지문(self.원본)))
        self.assertEqual(len(self.불림), 3)
        self.assertEqual((r['쓴초'], r['남은초']), (37.5, 897.0))
        for x in self.불림:
            self.assertLessEqual(x['장'], 8)
            self.assertEqual((x['묶음'], x['메모']), (gj.묶음고르기(x['장'])[0], '시험'))
        self.assertLess(max(abs(x) for x in r['색차이뒤']), 0.7)
        본 = gj.재기(self.out)
        self.assertEqual((본['w'], 본['h'], 본['장'], 본['소리']), (1080, 1920, 14, gj.재기(self.원본)['소리']))
        self.assertEqual(소리지문(self.out), 소리지문(self.원본))
        때맞음(self, self.out, self.원본)
        나온, 원 = 읽기(self.out), 읽기(self.원본, 720, 1280)
        for t in (0, 6, 13):   # 장이 밀리지 않고, 원본을 그냥 늘린 것보다 또렷하다
            늘린 = [gj.확(x, cv2.INTER_LANCZOS4) for x in 원]
            차 = [float(np.abs(나온[t][털] - 늘린[k][털]).mean()) for k in range(14)]
            self.assertEqual(int(np.argmin(차)), t)
            self.assertGreater(결(나온[t], 털), 1.05 * 결(늘린[t], 털))
        self.assertEqual({p.name.split('_')[0] for p in (self.칸 / '중간').iterdir()}, {'키움'}, '키운 토막만 남기고 보낸 것과 받은 폴더는 지운다')
        # --다시로 맞추기를 새로 해도 남겨 둔 토막을 써서 서버 몫은 들지 않는다
        with patch.object(gj, '토막최대', 8), patch.object(gj, '토막겹침', 3):
            r2 = self.키우기(다시=True)
        self.assertEqual((r2['재사용'], r2['토막'], r2['쓴초'], len(self.불림)), (False, 3, 0.0, 3))

    def test_구간만_키우고_밖은_원본을_늘린다_맞는_판은_다시_부르지_않는다(self):
        r = self.키우기(구간='4-9')
        self.assertEqual((r['구간'], len(self.불림), self.불림[0]['장']), ([4, 9], 1, 6))
        나온, 원 = 읽기(self.out), 읽기(self.원본, 720, 1280)
        늘린 = gj.확(원[1], cv2.INTER_LANCZOS4)
        self.assertLess(np.abs(나온[1] - 늘린).mean(), 1.2)
        self.assertAlmostEqual(결(나온[1], 털) / 결(늘린, 털), 1, delta=0.05)
        self.assertGreater(결(나온[6], 털), 1.05 * 결(gj.확(원[6], cv2.INTER_LANCZOS4), 털))
        self.assertTrue(self.키우기(구간='5-8')['재사용'], '더 넓게 키운 판이 있으면 그대로 쓴다')
        self.assertTrue(self.키우기(구간='4-9', 있던것만=True)['재사용'])
        with self.assertRaises(gj.맞는판없음):
            self.키우기(있던것만=True)
        self.assertEqual(len(self.불림), 1, '맞는 판을 찾기만 할 때는 서버를 부르지 않는다')
        # 같은 자리에 같은 이름으로 다시 구운 원본이면 같은 구간을 달라고 해도 옛 서버 판을 쓰지 않는다
        원본 = Path(shutil.copy(self.원본, self.칸 / 's1_a.mp4'))

        맞는것 = ('서버', 원본, self.out, '--구간', '4-9', '--있던것만')
        코드, 답 = 명령(*맞는것)
        self.assertEqual((코드, 답['재사용'], 답['구간'], 답['지문']), (0, True, [4, 9], gj.지문(원본)))
        with patch.object(gj, '원본보기', 재고_바뀜(gj.원본보기)):   # 지문을 잰 뒤에 바뀌었으면 옛 판을 됐다고 하지 않는다
            코드, 답 = 명령(*맞는것)
        self.assertEqual((코드, 답['ok']), (1, False))
        self.assertIn('재료가 바뀜', 답['까닭'])
        쓰기(self.그림[::-1], 원본, 소리=True)
        코드, 답 = 명령(*맞는것)
        self.assertEqual((코드, 답['ok'], 답['코드']), (5, False, 5))
        with self.assertRaises(gj.맞는판없음):
            gj.서버손질(원본, self.out, '4-9', 부르기=self.가짜서버, 있던것만=True)

    def test_초당_24장이_아닌_원본도_제_빠르기로_키운다(self):
        src = 쓰기(self.그림[:8], self.칸 / '서른.mp4', 소리=True, 빠르기='30')
        gj.서버손질(src, self.out, '2-6', 부르기=self.가짜서버, 남은초=lambda: 2400)
        self.assertEqual((self.불림[0]['장'], self.불림[0]['빠르기'], gj.재기(self.out)['빠르기']), (5, '30/1', '30/1'))
        self.assertEqual(소리지문(self.out), 소리지문(src))
        때맞음(self, self.out, src)

    def test_소리_없는_원본도_소리_없이_키운다(self):
        src = 변환(self.원본, self.칸 / '무음.mp4', '-an', '-c:v', 'copy')
        gj.서버손질(src, self.out, '4-9', 부르기=self.가짜서버, 남은초=lambda: 2400)
        self.assertEqual((gj.재기(self.out)['장'], gj.재기(self.out)['소리']), (14, []))
        때맞음(self, self.out, src)

    def test_끊긴_뒤_다시_부르면_받은_토막은_다시_쓰지_않는다(self):
        self.실패할 = {2}
        with patch.object(gj, '토막최대', 8), patch.object(gj, '토막겹침', 3):
            with self.assertRaisesRegex(RuntimeError, '끊김'):
                self.키우기()
            self.assertFalse(self.out.exists())
            self.assertEqual(sorted(p.suffix for p in (self.칸 / '중간').iterdir()), ['.mkv'], '받은 첫 토막만 남는다')
            r = self.키우기()
        self.assertEqual((r['토막'], len(self.불림), r['쓴초']), (3, 4, 25.0))

    def test_구간을_넓히면_빈_곳만_새로_키운다(self):
        with patch.object(gj, '토막겹침', 2):
            self.키우기(구간='0-8')
            r = self.키우기()
            self.assertEqual([x['장'] for x in self.불림], [9, 7], '0~8장은 다시 키우지 않고 7~13장만 키운다')
            self.assertEqual((r['재사용'], r['구간'], r['토막'], r['쓴초']), (False, [0, 13], 2, 12.5))
            나온, 원 = 읽기(self.out), 읽기(self.원본, 720, 1280)
            for t in (2, 7, 8, 13):   # 이음매에서도 장이 맞고 또렷하다
                늘린 = [gj.확(x, cv2.INTER_LANCZOS4) for x in 원]
                self.assertEqual(int(np.argmin([float(np.abs(나온[t][털] - 늘린[k][털]).mean()) for k in range(14)])), t)
                self.assertGreater(결(나온[t], 털), 1.05 * 결(늘린[t], 털))
            # 잘린 완성본은 적힌 글이 맞아도 다시 쓰지 않는다(남은 토막으로 새로 맞춘다)
            적힌 = gj.재기(self.out)['적힘']
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(self.원본), '-frames:v', '9', '-vf', 'scale=1080:1920', '-c:v', 'libx264', '-preset', 'ultrafast',
                            '-c:a', 'copy', '-metadata', f'comment={적힌}', str(self.out)], check=True)
            with self.assertRaises(gj.맞는판없음):
                self.키우기(있던것만=True)
            r = self.키우기()
            self.assertEqual((r['재사용'], r['쓴초'], gj.재기(self.out)['장'], len(self.불림)), (False, 0.0, 14, 2))

    def test_구간을_좁히거나_옮겨도_키워_둔_토막에서_겹치는_장은_다시_쓴다(self):
        def 맞나(장들):
            나온, 원 = 읽기(self.out), 읽기(self.원본, 720, 1280)
            늘린 = [gj.확(x, cv2.INTER_LANCZOS4) for x in 원]
            for t, 키운 in 장들.items():
                self.assertEqual(int(np.argmin([float(np.abs(나온[t][털] - 늘린[k][털]).mean()) for k in range(14)])), t)
                (self.assertGreater if 키운 else self.assertLess)(결(나온[t], 털), 1.25 * 결(늘린[t], 털), t)

        with patch.object(gj, '토막겹침', 2):
            self.키우기(구간='2-9')
            r = self.키우기(구간='5-12')   # 뒤로 옮기면 뒤의 다섯 장(두 장은 겹침) 몫만 든다
            self.assertEqual(([x['장'] for x in self.불림], r['구간'], r['토막']), ([8, 5], [5, 12], 2))
            맞나({1: False, 5: True, 8: True, 9: True, 12: True, 13: False})
            r = self.키우기(구간='4-6', 다시=True)   # 키운 토막보다 좁아도 다시 키우지 않는다
            self.assertEqual((len(self.불림), r['쓴초'], r['구간'], r['토막'], r['재사용']), (2, 0.0, [4, 6], 1, False))
            맞나({3: False, 4: True, 6: True, 7: False})

    def test_구간_밖까지_뻗은_토막에서도_고운_결은_같은_장의_것을_받는다(self):
        # 굵은 결은 원본에서 오니 화면만 견주면 토막의 다른 장에서 결을 받아도 안 보인다. 토막의 몇째 장으로 만든 것과 가장 가까운지 잰다
        토막 = 변환(self.원본, self.칸 / '토막.mkv', '-vf', "select='between(n\\,2\\,9)',setpts=N/24/TB,scale=1080:1920:flags=lanczos,unsharp=5:5:1.5", '-an', '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast')
        gj.서버맞추기(self.원본, gj.원본보기(self.원본), [(2, 9, 토막)], (5, 7), self.out, '시험', 앞뒤=0)
        나온, 원, 키운 = 읽기(self.out), 읽기(self.원본, 720, 1280), 읽기(토막)
        for t in (5, 6, 7):
            바탕 = gj.여덟비트(gj.확(원[t], cv2.INTER_LANCZOS4))
            차 = [round(float(np.abs(나온[t][털] - gj.서버한장(원[t], x, 바탕)[털].astype(np.float32)).mean()), 3) for x in 키운]
            self.assertEqual(int(np.argmin(차)), t - 2, 차)
            self.assertLess(min(차), 0.7 * sorted(차)[1], 차)

    def test_키우는_사이_원본이_바뀌면_남기지_않고_토막은_제_원본의_것만_남긴다(self):
        원본 = Path(shutil.copy(self.원본, self.칸 / 's1_a.mp4'))
        부르기, 이름 = self.가짜서버, gj.지문(원본)

        def 바꾸며(*인자):
            답 = 부르기(*인자)
            덧붙이기(원본)
            return 답

        with self.assertRaisesRegex(gj.손질못함, '재료가 바뀜'):
            gj.서버손질(원본, self.out, 부르기=바꾸며)
        self.assertFalse(self.out.exists())
        self.assertEqual(gj.키워둔것(gj.작업폴더(), 이름, self.작은), [(0, 13)], '바뀌기 전에 뜬 토막이라 옛 원본의 것이 맞다')
        shutil.copy(self.원본, 원본)
        self.assertEqual((gj.서버손질(원본, self.out, 부르기=self.가짜서버)['쓴초'], len(self.불림)), (0.0, 1))
        # 지문을 잰 뒤 토막을 뜨기 전에 바뀌면 보내지도 않는다
        shutil.rmtree(self.중간)
        진짜 = gj.키워둔것
        with patch.object(gj, '키워둔것', lambda *a: (덧붙이기(원본), 진짜(*a))[1]), self.assertRaisesRegex(gj.손질못함, '재료가 바뀜'):
            gj.서버손질(원본, self.out, 다시=True, 부르기=self.가짜서버)
        self.assertEqual((len(self.불림), list(gj.작업폴더().iterdir())), (1, []))

    def test_겹친_장에서는_앞_토막에서_뒤_토막으로_서서히_넘어간다(self):
        토막들 = []
        for a, b, 세기 in ((0, 8, 0.5), (5, 13, 3)):   # 뒤 토막의 결이 훨씬 세다
            p = self.칸 / f'토막_{a}.mkv'
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(self.원본), '-vf',
                            f"select='between(n\\,{a}\\,{b})',setpts=N/24/TB,scale=1080:1920:flags=lanczos,unsharp=5:5:{세기}",
                            '-an', '-c:v', 'libx264rgb', '-crf', '5', '-preset', 'ultrafast', str(p)], check=True)
            토막들.append((a, b, p))
        gj.서버맞추기(self.원본, gj.원본보기(self.원본), 토막들, (0, 13), self.out, '시험', 앞뒤=0)   # 옆 장과 섞는 일은 끄고 이음매만 잰다
        원 = [gj.확(x, cv2.INTER_LANCZOS4) for x in 읽기(self.원본, 720, 1280)]
        센정도 = [결(x, 털) / 결(y, 털) for x, y in zip(읽기(self.out), 원)]
        앞, 뒤 = np.mean(센정도[:5]), np.mean(센정도[9:])
        self.assertGreater(뒤, 앞 + 0.1, 센정도)
        걸음 = np.diff([앞, *센정도[5:9], 뒤]) / (뒤 - 앞)
        self.assertTrue(all(0.05 < x < 0.4 for x in 걸음), (걸음.round(2).tolist(), np.round(센정도, 3).tolist()))

    def test_남은_토막이_잘렸으면_없는_것으로_치고_다시_키운다(self):
        칸, 이름 = gj.작업폴더(), gj.지문(self.원본)
        (칸 / f'키움_{이름}_0_13.mkv').write_bytes(b'x' * 999)
        shutil.copy(self.원본, 칸 / f'키움_{이름}_4_9.mkv')   # 장 수가 이름과 다르다
        변환(self.원본, 칸 / f'키움_{이름}_1_13.mkv', '-vf', "select='gt(n,0)',setpts=N/24/TB", '-an', '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast')   # 키우지 않은 720p
        self.assertEqual([(본['w'], 본['장'], gj.다른영상인가(gj.짝보기(self.작은[1:], gj.작은장들(p)))) for p in 칸.glob('*_1_13.mkv') for 본 in [gj.재기(p)]], [(720, 13, False)])
        (칸 / f'키움_{이름}_0_13 (1).mkv').write_bytes(b'x')
        self.assertEqual(gj.키워둔것(칸, 이름, self.작은), [])
        r = self.키우기()
        self.assertEqual((r['쓴초'], [x['장'] for x in self.불림]), (12.5, [14]))
        self.assertEqual(gj.키워둔것(칸, 이름, self.작은), [(0, 13)])
        # 크기와 장 수는 그대로인데 속이 깨진 토막도 다시 키운다
        뭉개기(칸 / f'키움_{이름}_0_13.mkv', 몇째=6)
        본 = gj.재기(칸 / f'키움_{이름}_0_13.mkv')
        self.assertEqual((본['w'], 본['h'], 본['장']), (1080, 1920, 14))
        self.assertEqual(gj.키워둔것(칸, 이름, self.작은), [])
        r = self.키우기(다시=True)
        self.assertEqual((r['쓴초'], [x['장'] for x in self.불림]), (12.5, [14, 14]))
        self.assertEqual(gj.키워둔것(칸, 이름, self.작은), [(0, 13)])
        # 온전히 풀리는데 원본의 그 장들이 아닌 토막(살피기 전에 끊겨 남은 것)도 쓰지 않는다
        토막 = 칸 / f'키움_{이름}_0_13.mkv'
        os.replace(변환(토막, self.칸 / '뒤집힌.mkv', '-vf', 'hflip', '-c:v', 'libx264rgb', '-crf', '5', '-preset', 'ultrafast'), 토막)
        self.assertEqual(gj.키워둔것(칸, 이름, self.작은), [])

    def test_받은_뒤에_넘어지거나_살피다_끊겨도_다시_부르면_그_토막을_쓴다(self):
        def 넘어짐(*인자):   # 허깅페이스.py는 토막을 받은 뒤에 한도 장부를 정리하다 넘어질 수 있다
            self.가짜서버(*인자)
            raise TimeoutError('장부 잠금을 못 얻음')

        for 끊기, 까닭 in ((lambda: gj.서버손질(self.원본, self.out, '4-9', 부르기=넘어짐), TimeoutError),
                         (lambda: self.키우기(구간='4-9'), KeyboardInterrupt)):
            with patch.object(gj, '토막흠', side_effect=KeyboardInterrupt), self.assertRaises(까닭):
                끊기()
            self.assertEqual([p.name for p in self.중간.iterdir()], [f'키움_{gj.지문(self.원본)}_4_9.mkv'])
            self.assertEqual((len(self.불림), self.out.exists()), (1, False))
            r = self.키우기(구간='4-9')
            self.assertEqual((len(self.불림), r['쓴초'], r['구간']), (1, 0.0, [4, 9]))
            shutil.rmtree(self.중간)
            self.out.unlink()
            self.불림.clear()

    def test_몫이_빠듯한_날에는_되는_차례로_키운다(self):
        # 120장은 스물여덟 장과 백 장으로 나뉜다. 앞에서부터 키우면 잡을 초가 모자라지만 백 장부터 키우면 된다
        길이들 = [y - x + 1 for x, y in gj.토막고르기(0, 119)]
        필요 = lambda 차례: max(sum(map(gj.서버예상초, 차례[:i])) + gj.서버상한초(차례[i]) for i in range(len(차례)))  # noqa: E731
        가장적은 = min(map(필요, itertools.permutations(길이들)))
        self.assertLess(가장적은, 필요(길이들))
        차례 = []

        def 받기(src, s, x, y, *_):
            차례.append(y - x + 1)
            return 0.0, None

        with patch.multiple(gj, 원본보기=lambda p: {'장': 120, '작은': []}, 묶어보기=lambda *_: None, 토막받기=받기, 서버맞추기=lambda *_: {}):
            with self.assertRaisesRegex(Exception, '쓸 수 있는 서버 몫'):
                self.키우기2(가장적은 - 1)
            self.assertEqual(차례, [])
            self.키우기2(가장적은)
        self.assertEqual((sorted(차례), 필요(차례)), (sorted(길이들), 가장적은))

    def test_묵은_중간_파일만_하나씩_치운다(self):
        칸, 이름, 사흘 = gj.작업폴더(), '0123456789abcdef', 3 * 86400
        옛칸 = [Path(tempfile.mkdtemp(prefix=f'오감_{이름}_', dir=칸)).name for _ in range(2)]   # 끊긴 실행이 남긴 칸. 앞엣것에는 몫을 치르고 받은 토막이 있다
        치울 = [f'키움_{이름}_0_9.mkv', *(f'{x}/보냄.mkv' for x in 옛칸)]
        # 이름의 꼴, 종류, 놓인 자리가 조금이라도 다르면 이 도구가 둔 것이 아니다
        남을 = [f'{옛칸[0]}/받음/a1/키운.mkv', '남의것.mkv', '오감_원본.mp4', '오감_백업/보냄.mkv', '키움_aaaa_0_9.mkv', f'키움_{이름}_0_9 (1).mkv', f'키움_{이름}_0_9.mp4', f'키움_{이름}_٣_٤.mkv',
               f'키움_{이름}_1_2.mkv/원본.mp4', f'오감_{이름}_abcd1234', f'오감_{이름}_0_9/보냄.mkv', f'오감_{이름}_최종원본영상모음/보냄.mkv', f'오감_{이름}_abcd5678/원본.mp4',
               f'오감_{이름}_abcd5679/보냄.mkv/원본.mp4', f'오감_{이름}_abcd567a/안/보냄.mkv']
        새것 = [f'키움_{이름}_10_19.mkv', f'오감_{이름}_abcd567b/보냄.mkv', f'키움_{이름}_20_29.mkv']   # 막 만든 것 둘과 사흘에서 한 시간 모자란 것
        for 글 in (*치울, *남을, *새것):
            (칸 / 글).parent.mkdir(parents=True, exist_ok=True)
            (칸 / 글).write_bytes(b'x')
        for p in 칸.rglob('*'):
            if p.relative_to(칸).as_posix() not in 새것[:2]:
                묵은초 = 사흘 - 3600 if p.name == 새것[2] else 사흘 + 60
                os.utime(p, (time.time() - 묵은초,) * 2)
        # 칸의 이름을 단 바로가기가 다른 폴더로 이어져 있으면 그 안의 파일은 남의 것이다
        남의칸, 이은칸 = self.칸 / '남의 칸', 칸 / f'오감_{이름}_abcd567c'
        남의칸.mkdir()
        shutil.copy2(칸 / 치울[0], 남의칸 / '보냄.mkv')
        subprocess.run(['cmd', '/c', 'mklink', '/J', str(이은칸), str(남의칸)], check=True, capture_output=True) if os.name == 'nt' else 이은칸.symlink_to(남의칸, target_is_directory=True)
        gj.묵은것치우기(칸)
        self.assertTrue((남의칸 / '보냄.mkv').exists())
        os.rmdir(이은칸) if os.name == 'nt' else 이은칸.unlink()   # 이은 것만 떼어 낸다
        self.assertEqual(sorted(p.relative_to(칸).as_posix() for p in 칸.rglob('*') if p.is_file()), sorted([*남을, *새것]))
        self.assertEqual([(칸 / x).exists() for x in 옛칸], [True, False], '비워진 칸만 없앤다')

    def test_원본이나_나올_자리가_작업_폴더_안이면_아무것도_하지_않고_멈춘다(self):
        # 그 안의 파일은 이 도구가 이름만 보고 새 토막으로 바꾸거나(키움_…) 지운다(오감_…/보냄.mkv)
        중간, 이름 = gj.작업폴더(), gj.지문(self.원본)
        칸 = 중간 / f'오감_{이름}_abcd1234'
        칸.mkdir()
        안 = [Path(shutil.copy(self.원본, p)) for p in (gj.토막이름(중간, 이름, 4, 9), 칸 / '보냄.mkv', 중간 / '원본.mp4')]
        for p in 안:
            os.utime(p, (time.time() - 4 * 86400,) * 2)
        for 원본, out in (*((p, self.out) for p in 안), (self.칸 / '다른' / '..' / '중간' / 안[0].name, self.out), (self.원본, 중간 / '나올.mp4'), (self.원본, 칸 / '나올.mp4')):
            with self.subTest(원본=원본, out=out), self.assertRaisesRegex(gj.손질못함, '작업 폴더 안'):
                gj.서버손질(원본, out, '4-9', 부르기=self.가짜서버, 남은초=lambda: 2400)
        self.assertEqual((self.불림, [gj.지문(p) for p in 안]), ([], [이름] * 3))
        gj.작업폴더밖(중간, self.칸 / '중간2' / '원본.mp4', self.칸 / '중간.mp4')   # 이름이 비슷할 뿐인 자리는 안이 아니다

    def test_몫이_모자라면_한_토막도_쓰지_않고_멈춘다(self):
        with patch.object(gj, '토막최대', 8), patch.object(gj, '토막겹침', 3):
            with self.assertRaises(Exception) as 본:
                gj.서버손질(self.원본, self.out, 부르기=self.가짜서버, 남은초=lambda: 100)
        self.assertEqual(type(본.exception).__name__, '한도모자람')
        self.assertEqual(self.불림, [])
        with patch.object(gj, '서버손질', side_effect=본.exception):
            코드, 답 = 명령('서버', self.원본, self.out)
        self.assertEqual((코드, 답['코드']), (3, 3))

    def test_처음에_보는_몫은_실제로_잡을_때와_같은_잣대다(self):
        hf = SimpleNamespace(한도읽기=lambda: {'남은': 1000.0}, _예약읽기=lambda 폴더, 지금: [{'초': 200}, {'초': 50.5}], 상태폴더=lambda: None, 기본여유초=30)
        with patch.object(gj, '_허깅페이스', lambda: hf):
            self.assertEqual(gj._서버남은초(), 719.5)
        with patch.object(gj, '토막최대', 8), patch.object(gj, '토막겹침', 3):
            길이들 = [y - x + 1 for x, y in gj.토막고르기(0, 13)]
            필요 = min(max(sum(map(gj.서버예상초, 차례[:i])) + gj.서버상한초(차례[i]) for i in range(len(차례))) for 차례 in itertools.permutations(길이들))
            self.assertGreater(len(길이들), 2)
            with self.assertRaisesRegex(Exception, '쓸 수 있는 서버 몫'):
                self.키우기2(필요 - 1)
            self.assertEqual(self.불림, [])
            self.몫 = 필요   # 처음에 된다고 봤으면 토막마다 잡을 때도 끝까지 모자라지 않는다
            self.assertTrue(self.키우기2(필요)['ok'])
            self.assertEqual(sorted(x['상한초'] for x in self.불림), sorted(gj.서버상한초(n) for n in 길이들))

    def test_실제_연결부는_우리_비공개_서버에만_상한만큼_잡고_보낸다(self):
        hf, 클립, 부른 = gj._허깅페이스(), self.칸 / '보냄.mkv', []
        클립.write_bytes(b'x')

        def 클라이언트(주소, 토큰, 받을곳):
            def predict(*인자, **더):
                부른.append((주소, 인자, 더, [x['초'] for x in hf._예약읽기(hf.상태폴더(), time.time())]))
                (Path(받을곳) / '키운.mkv').write_bytes(b'y')
                return [str(Path(받을곳) / '키운.mkv'), '요약']
            return SimpleNamespace(predict=predict)

        def 부르기():
            shutil.rmtree(self.칸 / '받음', ignore_errors=True)
            답 = gj._서버부르기(클립, 25, 120, self.칸 / '받음', '메모')
            return 답, [p.name for p in (self.칸 / '받음').iterdir()]
        가짜 = {'_토큰': lambda: 'x', '_한도원본': lambda 토큰: {'base': 2400, 'current': 1000, 'resetsAt': None, 'overquotaUsed': 0}, '_클라이언트만들기': 클라이언트,
              '_내이름': lambda 토큰: 'q121235', '파일풀기': lambda v: v, '_space비공개인가': lambda 주소, 토큰: 비공개}
        with patch.dict('os.environ', {'SYNK_HF_STATE': str(self.칸 / '상태')}), patch.multiple(hf, **가짜), patch.object(hf.time, 'sleep', lambda s: None):
            비공개 = True
            self.assertEqual(부르기(), ((0.0, 1000.0), ['키운.mkv']))
            self.assertEqual(부른, [('q121235/synk-video-upscale', ({'$파일': str(클립)}, 1080, 25, 4, 1024, 42, 120), {'api_name': '/upscale_clip'}, [120.0])])
            self.assertEqual(gj._서버남은초(), 1000 - 30)
            with patch.object(hf, '한도읽기', side_effect=[hf.한도읽기(), OSError('망')]), contextlib.redirect_stderr(io.StringIO()):   # 부른 뒤 몫을 못 읽어도 받은 토막은 살린다
                self.assertEqual(부르기(), ((None, None), ['키운.mkv']))
            부른.pop()
            비공개 = False   # 비공개인 것을 확인하지 못하면 보내지 않는다
            with self.assertRaises(PermissionError):
                부르기()
            비공개 = True
            hf.멈추기('시험')   # 넘친 초를 보고 멈춰 둔 동안에도 보내지 않고, 부른 쪽에는 종료 4로 알린다
            with self.assertRaises(hf.멈춰있음) as 본:
                부르기()
        self.assertEqual(len(부른), 1)
        with contextlib.redirect_stderr(io.StringIO()), patch.object(gj, '서버손질', side_effect=본.exception):
            self.assertEqual(gj.main(['서버', str(self.원본), str(self.out)]), 4)

    def 못쓸토막만(self):
        """작업 폴더에 받은 토막만 남았고(보낸 것과 받는 칸은 치웠다), 그 토막은 쓰지 않는다."""
        이름 = gj.지문(self.원본)
        self.assertEqual([p.name for p in self.중간.iterdir()], [f'키움_{이름}_4_9.mkv'])
        self.assertEqual(gj.키워둔것(self.중간, 이름, self.작은), [])

    def test_다른_프로그램이_잠깐_쥔_파일은_조금_기다렸다가_놓는다(self):
        진짜, 막힌 = os.replace, {}

        def 쥠(p, 자리):   # 받은 토막도 나올 판도 세 번씩 거절된다. 윈도가 다른 프로그램이 연 파일에 하는 대로다
            막힌[Path(자리).name] = 막힌.get(Path(자리).name, 0) + 1
            if 막힌[Path(자리).name] <= 3:
                raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
            진짜(p, 자리)

        with patch.object(gj.os, 'replace', 쥠):
            r = self.키우기(구간='4-9')
        self.assertEqual((r['ok'], len(self.불림), 막힌), (True, 1, {f'키움_{gj.지문(self.원본)}_4_9.mkv': 4, self.out.name: 4}))
        # 끝내 놓지 못하면 까닭을 말하고, 있던 파일과 폴더에 군것을 남기지 않는다
        앞, 막힌 = gj.지문(self.out), {}

        def 계속쥠(p, 자리):   # 있던 완성본만 다른 프로그램이 내내 쥐고 있다
            막힌[Path(자리).name] = 막힌.get(Path(자리).name, 0) + 1
            if Path(자리) == self.out:
                raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
            진짜(p, 자리)

        shutil.rmtree(self.중간)
        with patch.object(gj.os, 'replace', 계속쥠), patch.object(gj.time, 'sleep', lambda _: None):
            with self.assertRaisesRegex(gj.지금못함, '다른 프로그램이 쓰고 있어'):
                self.키우기(구간='4-9', 다시=True)
        self.assertEqual(막힌, {f'키움_{gj.지문(self.원본)}_4_9.mkv': 1, self.out.name: 20})
        self.assertEqual((gj.지문(self.out), [p.name for p in self.칸.glob('*.mp4')], len(self.불림)), (앞, [self.out.name], 2))

    def test_못_쓰는_옛_토막이_붙들려_있으면_몫을_쓰기_앞에서_멈춘다(self):
        토막, 진짜 = gj.토막이름(gj.작업폴더(), gj.지문(self.원본), 4, 9), os.replace
        토막.write_bytes(b'x' * 999)

        def 쥠(p, 자리):
            if Path(자리) == 토막:
                raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
            진짜(p, 자리)

        with patch.object(gj.os, 'replace', 쥠), patch.object(gj.time, 'sleep', lambda _: None), self.assertRaisesRegex(gj.지금못함, '다른 프로그램이 쓰고 있어'):
            self.키우기(구간='4-9')
        self.assertEqual((self.불림, 토막.read_bytes(), [p.name for p in self.중간.iterdir()]), ([], b'x' * 999, [토막.name]))
        r = self.키우기(구간='4-9')   # 놓아주면 새로 키워 그 자리에 놓는다
        self.assertEqual((r['쓴초'], len(self.불림), gj.키워둔것(self.중간, gj.지문(self.원본), self.작은)), (12.5, 1, [(4, 9)]))

    def test_받은_토막은_오래_기다려_놓고_끝내_못_놓아도_지우지_않는다(self):
        토막, 진짜 = gj.토막이름(gj.작업폴더(), gj.지문(self.원본), 4, 9), os.replace
        for 거절, 됨 in ((79, True), (80, False)):
            남은 = [거절]

            def 쥠(p, 자리):
                if Path(자리) == 토막 and 남은[0]:
                    남은[0] -= 1
                    raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
                진짜(p, 자리)

            with patch.object(gj.os, 'replace', 쥠), patch.object(gj.time, 'sleep', lambda _: None):
                if 됨:
                    self.assertEqual(self.키우기(구간='4-9')['쓴초'], 12.5)
                    self.assertEqual([p.name for p in self.중간.iterdir()], [토막.name])
                    토막.unlink()
                else:
                    with self.assertRaisesRegex(gj.지금못함, '다른 프로그램이 쓰고 있어'):
                        self.키우기(구간='4-9', 다시=True)
        [받은] = [p for p in self.중간.rglob('*') if p.is_file() and p.name != '보냄.mkv']
        self.assertEqual((gj.토막흠(받은, self.작은[4:10]), 토막.exists(), len(self.불림)), ('', False, 2))

    def test_있는데_못_여는_파일은_없는_것으로_치지_않는다(self):
        self.키우기(구간='4-9')
        토막 = gj.토막이름(self.중간, gj.지문(self.원본), 4, 9)
        for 쥔것, 더 in ((self.out, {'구간': '4-9', '있던것만': True}), (self.out, {'구간': '4-9'}), (토막, {'구간': '5-8', '다시': True})):
            def 열기(p, *a, **k):   # 다른 프로그램이 혼자 쓰겠다고 열어 둔 파일
                if Path(p) == 쥔것:
                    raise PermissionError(13, '다른 프로세스가 사용 중', str(p))
                return open(p, *a, **k)

            with patch.object(gj, 'open', 열기, create=True), self.assertRaisesRegex(gj.지금못함, '파일을 못 읽음'):   # 없다고 하면 부르는 쪽이 구글 값을 치른다
                self.키우기(**더)
            self.assertEqual((len(self.불림), 토막.exists(), self.out.exists()), (1, True, True))
        self.assertTrue(self.키우기(구간='4-9', 있던것만=True)['재사용'])

    @unittest.skipUnless(os.name == 'nt', '파일을 혼자 쓰겠다고 쥐는 것은 윈도에서만 된다')
    def test_남겨_둔_토막과_서버_판을_잠깐_못_열어도_몫을_또_쓰지_않는다(self):
        self.키우기(구간='4-9')
        토막, 진짜 = gj.토막이름(self.중간, gj.지문(self.원본), 4, 9), gj.있는가
        for 쥘것, 더 in ((self.out, {'구간': '4-9', '있던것만': True}), (토막, {'구간': '5-8', '다시': True})):
            쉰것 = []
            with contextlib.ExitStack() as 쥔:
                def 보고쥠(p):   # 있는 것을 본 바로 뒤에 다른 프로그램이 쥔다
                    있음 = 진짜(p)
                    if Path(p) == 쥘것 and not 쉰것:
                        쉰것.append(쥔.enter_context(쥐고(p)))
                    return 있음

                with patch.object(gj, '있는가', 보고쥠):
                    self.키우기(**더)
            self.assertEqual(([len(x) for x in 쉰것], len(self.불림)), ([4], 1), 쥘것.name)

    def test_받은_토막을_못_살폈거나_흠이_있다고_나와도_남겨_다음에_쓴다(self):
        진짜 = gj.재기
        for 던질것, 말 in ((gj.지금못함, '^잘못 잼'), (gj.손질못함, '토막을 못 씀: 잘못 잼')):
            def 잘못잼(p):
                if Path(p).name.startswith('키움_'):
                    raise 던질것('잘못 잼')
                return 진짜(p)

            with patch.object(gj, '재기', 잘못잼), self.assertRaisesRegex(gj.손질못함, 말) as 본:
                self.키우기(구간='4-9')
            self.assertIs(type(본.exception), 던질것)
            r = self.키우기(구간='4-9')
            self.assertEqual((len(self.불림), r['쓴초'], r['구간']), (1, 0.0, [4, 9]))
            shutil.rmtree(self.중간)
            self.out.unlink()
            self.불림.clear()

    def test_메모리가_모자라_깨져_보이는_토막과_판은_없다고_하지도_다시_키우지도_않고_멈춘다(self):
        self.키우기(구간='4-9')
        토막 = gj.토막이름(self.중간, gj.지문(self.원본), 4, 9)
        for p, 몇째 in ((토막, -1), (self.out, 3)):   # 메모리가 모자라면 ffmpeg은 온전한 파일도 이렇게 깨졌다고 한다
            뭉개기(p, 몇째=몇째)
        with patch.object(gj, '남은메모리', lambda: gj.바닥메모리 - 1):
            for 더 in ({'다시': True}, {'있던것만': True}):
                with self.assertRaisesRegex(gj.지금못함, '메모리가 모자람'):
                    self.키우기(구간='4-9', **더)
        self.assertEqual((len(self.불림), 토막.exists(), self.out.exists()), (1, True, True))
        with self.assertRaises(gj.맞는판없음):   # 메모리가 넉넉한데도 그러면 정말 깨진 것이다
            self.키우기(구간='4-9', 있던것만=True)
        self.assertEqual((self.키우기(구간='4-9')['쓴초'], len(self.불림)), (12.5, 2))

    def test_온전한_원본에서_보낼_토막을_못_뜨면_몫을_쓰지_않고_다시_부르게_한다(self):
        진짜 = subprocess.run
        for 코드, 말, 나옴 in ((0xC0000142, b'', '종료 0xc0000142'), (0, b'no frame!\n', 'no frame!')):
            def 돌림(명령줄, **k):
                if 명령줄[0] == 'ffmpeg' and str(명령줄[-1]).endswith('보냄.mkv'):
                    return SimpleNamespace(returncode=코드, stdout=b'', stderr=말)  # noqa: B023
                return 진짜(명령줄, **k)

            with patch.object(gj.subprocess, 'run', 돌림), self.assertRaisesRegex(gj.지금못함, f'보낼 토막을 못 만듦: {나옴}$'):
                self.키우기(구간='4-9')
            self.assertEqual((self.불림, list(self.중간.iterdir())), ([], []))

    def test_온전하던_토막이나_원본이_푸는_사이_흠을_말하거나_끊기면_넣지_않고_다시_부르게_한다(self):
        self.키우기(구간='4-9')
        토막 = gj.토막이름(self.중간, gj.지문(self.원본), 4, 9)
        self.out.unlink()
        for 재료, 폭 in ((토막, gj.W), (self.원본, gj.w소)):
            깨진, 짧은 = Path(shutil.copy(재료, self.칸 / f'푸는사이{재료.suffix}')), 변환(재료, self.칸 / f'푸는사이짧은{재료.suffix}', '-map', '0:v', '-c', 'copy', '-frames:v', '4')
            뭉개기(깨진)
            for 바꿀, 말 in ((깨진, '흠이 생김'), (짧은, '장에서 끊김')):
                with 바꿔풀기(폭, 바꿀), self.assertRaisesRegex(gj.지금못함, f'^온전하던 .*{말}'):
                    self.키우기(구간='4-9')
                self.assertEqual((len(self.불림), self.out.exists()), (1, False))

    def test_보낼_토막이_잘못되거나_서버가_다른_토막을_주면_넣지_않는다(self):
        진짜재기 = gj.재기
        with patch.object(gj, '재기', lambda p: {**진짜재기(p), '장': 1} if Path(p).name == '보냄.mkv' else 진짜재기(p)):
            with self.assertRaisesRegex(gj.손질못함, '보낼 토막이 다름'):
                self.키우기(구간='4-9')
        self.assertEqual((self.불림, list((self.칸 / '중간').iterdir())), ([], []), '몫을 쓰기 전에 멈춘다')
        for 더, 말 in ((',hflip', '다른 영상'),   # 좌우가 뒤집힌 판
                      (",drawbox=c=white:t=fill:enable='eq(n,3)'", r'차이 0\.1\d*, 가장 다른 장 0\.[5-9]')):   # 가운데 한 장만 허옇게 날아간 판. 고른 차이로는 한도 안이다
            self.더 = 더
            with self.assertRaisesRegex(gj.손질못함, 말):
                self.키우기(구간='4-9')
            self.못쓸토막만()
        self.assertFalse(self.out.exists())

    def test_서버가_장_수를_틀리게_돌려주거나_깨진_토막을_주면_넣지_않는다(self):
        for 더, 뭉갤, 말 in ((",select='gt(n,0)'", False, '1080×1920 5장'), (',scale=720:1280:flags=area', False, '720×1280 6장'),   # 앞은 장 수만, 뒤는 크기만 다르다
                         ('', True, '깨져')):   # 크기와 장 수가 맞는데 끝까지 풀리지 않는다
            self.더, self.뭉갤 = 더, 뭉갤
            with self.assertRaisesRegex(gj.손질못함, 말):
                self.키우기(구간='4-9')
            self.assertFalse(self.out.exists())
            self.못쓸토막만()


class 셈(unittest.TestCase):
    def test_평균색은_큰_그림에서도_정확하다(self):
        x = np.empty((1920, 1080, 3), np.float32)
        x[:] = (214.5, 163.7, 148.1)
        self.assertLess(np.abs(gj.평균색(x) - (214.5, 163.7, 148.1)).max(), 0.01)

    def 토막맞나(self, a, b, 있는, 토막):
        본 = (a, b, 있는, 토막)
        self.assertTrue(토막[0][0] <= a and b <= 토막[-1][1], 본)
        for x, y in 토막:
            self.assertTrue(x <= y and x <= b and a <= y and y - x + 1 <= gj.토막최대, 본)
            self.assertTrue((x, y) in 있는 or (a <= x and y <= b), 본)   # 새로 키우는 것은 구간 안만
        for (앞x, 앞y), (x, y) in zip(토막, 토막[1:]):   # 이웃끼리: 앞으로만 나아가고, 구간 안에서 실제로 함께 가진 장이 모자라지 않다
            self.assertLess(min(앞y, b), min(y, b), 본)
            self.assertGreaterEqual(앞y - max(앞x, x, a) + 1, gj.토막겹침, 본)

    def test_토막은_빈틈없이_이어지고_앞서_키운_것을_살린다(self):
        self.assertEqual(gj.토막고르기(0, 95), [(0, 95)])
        for n in (1, 53, 100, 101, 192, 193, 240, 360):
            self.토막맞나(3, 2 + n, [], gj.토막고르기(3, 2 + n))
        self.assertEqual(gj.토막고르기(0, 95, [(0, 47)]), [(0, 47), (40, 95)])
        self.assertEqual(gj.토막고르기(0, 95, [(0, 47), (50, 57)]), [(0, 47), (40, 95)], '사이에 낀 짧은 토막을 살리려다 더 쓰지 않는다')
        self.assertEqual(gj.토막고르기(0, 95, [(30, 35)]), [(0, 95)])
        self.assertEqual(gj.토막고르기(24, 47, [(0, 95)]), [(0, 95)], '더 넓게 키운 토막이 있으면 그것만 쓴다')
        for 섞인 in ([(0, 95), (0, 47), (40, 95)], [(0, 47), (40, 95), (0, 95)]):
            self.assertEqual(gj.토막고르기(0, 95, 섞인), [(0, 95)], '몫이 같으면 이음매가 적은 쪽을 쓴다')
        self.assertEqual(gj.토막고르기(10, 90, [(0, 63)]), [(0, 63), (56, 90)])
        self.assertEqual(gj.토막고르기(15, 75, [(10, 60), (70, 95)]), [(10, 60), (53, 75)])

    def test_토막_고르기는_모든_경우를_세어_본_가장_싼_몫과_같다(self):
        난 = random.Random(1224)

        def 가장싼(a, b, 있는):
            """시작 장을 못 박지 않고 놓을 수 있는 토막을 모두 놓아 본 (몫, 토막 수)."""
            @functools.lru_cache(None)
            def 뒤(끝):
                if 끝 >= b:
                    return 0.0, 0
                답 = []
                for x in range(-5, (a if 끝 < a else 끝 + 1 - gj.토막겹침) + 1):   # 첫 토막만 겹칠 앞 토막이 없다
                    for y in range(max(끝 + 1, x), x + gj.토막최대):
                        if (x, y) in 있는 or (a <= x and y <= b):
                            몫, 수 = 뒤(y)
                            답.append((몫 + (0.0 if (x, y) in 있는 else gj.서버예상초(y - x + 1)), 수 + 1))
                return min(답, default=(math.inf, 0))
            return 뒤(a - 1)

        with patch.object(gj, '토막최대', 14), patch.object(gj, '토막겹침', 3), patch.object(gj, '묶음최대', 9):
            for _ in range(400):
                a = 난.randrange(0, 6)
                b = a + 난.randrange(0, 34)
                있는 = [(x, x + 난.randrange(0, gj.토막최대)) for x in (난.randrange(-5, 38) for _ in range(난.randrange(0, 6)))]
                토막 = gj.토막고르기(a, b, 있는)
                self.토막맞나(a, b, 있는, 토막)
                self.assertEqual((sum(gj.서버예상초(y - x + 1) for x, y in 토막 if (x, y) not in 있는), len(토막)), 가장싼(a, b, 있는), (a, b, 있는, 토막))

    def test_멈춘_장면에서_한_장만_조금_다른_것은_같은_영상이다(self):
        한장 = np.random.default_rng(3).normal(0, 12, (160, 90)).astype(np.float32)
        온 = np.stack([한장] * 8)
        self.assertEqual(gj.짝보기(온, 온), {'다름': 0.0, '한장': 0.0, '칸': 0.0})
        짝 = gj.짝보기(온, np.stack([한장 * 1.14, *[한장 * 1.05] * 7]))   # 첫 장의 차이 0.14, 나머지 0.05
        self.assertAlmostEqual(짝['한장'], 0.14, delta=0.002)
        self.assertFalse(gj.다른영상인가(짝), 짝)

    def test_가운데_한_장만_틀려도_다른_영상으로_본다(self):
        가 = np.random.default_rng(4).normal(0, 12, (160, 90)).astype(np.float32)
        온 = np.stack([가] * 8 + [-가] * 8 + [가] * 8)
        짝 = gj.짝보기(온, np.stack([가] * 9 + [-가] * 7 + [가] * 8))   # 장면이 바뀌는 자리에서 한 장이 겹치고 한 장이 빠졌다
        self.assertLess(짝['다름'], gj.다름한도)
        self.assertTrue(gj.다른영상인가(짝), 짝)
        self.assertFalse(gj.다른영상인가(gj.짝보기(온, 온 * 1.1)))
        # 어둡다가 불이 켜지는 장면: 켜진 네 장의 조금(한 할) 다른 것은 제 짝이고, 켜진 한 장이나 어두운 한 장이 통째로 다르면 다른 영상이다
        켜짐 = np.stack([가 * 0.3] * 20 + [가] * 4)
        self.assertFalse(gj.다른영상인가(gj.짝보기(켜짐, 켜짐 * 1.1)), gj.짝보기(켜짐, 켜짐 * 1.1))
        번쩍 = np.stack([가 * 0.05] * 20 + [가 * 5] * 2)   # 켜진 장의 결이 아주 세면 온 영상의 결로는 제 짝도 다르게 보이니, 그 장은 제 결로 잰다
        self.assertFalse(gj.다른영상인가(gj.짝보기(번쩍, 번쩍 * 1.1)), gj.짝보기(번쩍, 번쩍 * 1.1))
        for 자리 in (5, 22):
            틀린 = 켜짐.copy()
            틀린[자리] *= -1
            self.assertTrue(gj.다른영상인가(gj.짝보기(켜짐, 틀린)), (자리, gj.짝보기(켜짐, 틀린)))

    def test_한도를_조금이라도_넘으면_다른_영상이다(self):
        원 = np.zeros((10, 160, 90), np.float32)   # 윤곽이 없는 화면이라 차이를 결바닥(8)으로 나눈다
        for 어느, 값, 자리 in (('다름', gj.다름한도, np.s_[:]), ('한장', gj.한장한도, np.s_[4]), ('칸', gj.칸한도, np.s_[4, 20:30, 10:20])):
            for 더, 다른가 in ((0.0004, True), (-0.0004, False)):
                큰 = 원.copy()
                큰[자리] = (값 + 더) * (1 if 어느 == '칸' else gj.결바닥)
                짝 = gj.짝보기(원, 큰)
                self.assertAlmostEqual(짝[어느], 값 + 더, delta=0.00005)
                self.assertEqual((gj.다른영상인가(짝), all(짝[x] < y for x, y in (('다름', gj.다름한도), ('한장', gj.한장한도), ('칸', gj.칸한도)) if x != 어느)), (다른가, True), (어느, 짝))

    def test_윤곽이_옅은_화면의_작은_차이는_같은_영상이다(self):
        난 = np.random.default_rng(5)
        for 세기 in (0.0, 0.5, 2.0, 4.0):   # 완전히 고른 화면부터 어두운 방까지. 제 짝의 차이는 윤곽이 옅어도 1쯤 난다
            온 = np.stack([난.normal(0, 1, (160, 90)) * 세기] * 6)
            짝 = gj.짝보기(온, 온 + 난.normal(0, 1.3, 온.shape))
            self.assertFalse(gj.다른영상인가(짝), (세기, 짝))
        짝 = gj.짝보기(*(np.stack([난.normal(0, 3, (160, 90))] * 6) for _ in range(2)))   # 둘 다 옅지만 전혀 다른 화면. 고른 차이만 한도를 넘는다
        self.assertTrue(gj.다른영상인가(짝), 짝)
        self.assertTrue(짝['한장'] < gj.한장한도 and 짝['칸'] < gj.칸한도, 짝)

    def test_같은_바탕에서_한_자리만_다르게_움직인_판은_다른_영상이다(self):
        """같은 시작 그림으로 다시 구운 판. 화면을 고루 재면 차이가 바탕에 묻힌다."""
        바탕 = np.random.default_rng(6).normal(0, 20, (160, 90)).astype(np.float32)
        가, 나 = np.stack([바탕] * 8), np.stack([바탕] * 8)
        가[5:, 60:80, 30:50] += 40   # 앞의 다섯 장은 똑같고, 그 뒤에 손이 이쪽으로 가는 판
        나[5:, 60:80, 50:70] += 40
        짝 = gj.짝보기(가, 나)
        self.assertLess(짝['다름'], gj.다름한도)
        self.assertLess(짝['한장'], gj.한장한도)
        self.assertTrue(gj.다른영상인가(짝), 짝)

    def test_묶음은_장_수에_맞게_고른다(self):
        self.assertEqual(gj.묶음고르기(24), (25, 25))
        self.assertEqual(gj.묶음고르기(70), (37, 74))
        for n in range(1, gj.토막최대 + 1):
            묶음, 셈할장 = gj.묶음고르기(n)
            self.assertEqual(묶음 % 4, 1)
            self.assertLessEqual(묶음, gj.묶음최대)
            self.assertEqual(셈할장 % 묶음, 0)
            self.assertGreaterEqual(셈할장 - (셈할장 // 묶음 - 1) * gj.묶음겹침, n)   # 묶음끼리 겹치는 장을 다 빼고도 덮는다
            self.assertLess(gj.서버예상초(n), gj.서버상한초(n))

    def test_구간_글(self):
        self.assertEqual(gj.구간풀기(None, 72), (0, 71))
        self.assertEqual(gj.구간풀기('10-900', 72), (10, 71))
        for 틀린 in ('10', '9-3', '80-90', 'a-b'):
            with self.assertRaises(gj.사용법틀림):
                gj.구간풀기(틀린, 72)
        # 명령으로 부르면 종료 2와 JSON 답이 나온다
        with patch.object(gj, '원본보기', lambda p: {'장': 72}), patch.object(gj, '지문', lambda p: '0' * 16), patch.object(gj, '자리확인', lambda *_: None):
            코드, 답 = 명령('서버', 'a.mp4', 'b.mp4', '--구간', '9-3')
        self.assertEqual((코드, 답['ok'], 답['코드']), (2, False, 2))
        self.assertIn('거꾸로', 답['까닭'])

    def test_ffmpeg이_말한_흠은_제대로_돌았을_때만_파일의_흠이다(self):
        온전, 흠, 틀림, 쥠, 쥠2, 죽음, 꺼짐, 모자람 = (SimpleNamespace(returncode=코드, stderr=말) for 코드, 말 in (
            (0, ''), (0, 'no frame!\n'), (0xFFFFFFEA, 'Invalid argument'), (1, 'x.mp4: Permission denied'), (1, '가.mp4: Illegal byte sequence'), (0xC0000142, ''), (-9, ''), (0, 'get_buffer() failed\nCannot allocate memory')))
        넉넉, 모자 = math.inf, gj.바닥메모리 - 1
        for 답들, 메모리, 나옴, 쉴것 in (
                ([온전], 모자, 온전, []), ([흠, 온전], 모자, 온전, [.3]), ([죽음, 온전], 모자, 온전, [.3]),   # 한 번 더 해 보아 되면 그만이다
                ([흠, 흠], 넉넉, 흠, [.3]), ([틀림, 틀림], 넉넉, 틀림, [.3]), ([흠, 흠], 모자, '메모리가 모자람', [.3]),
                ([죽음, 죽음], 넉넉, '뜨지 못했거나 죽음', [.3]), ([꺼짐, 꺼짐], 넉넉, '뜨지 못했거나 죽음', [.3]), ([모자람, 모자람], 넉넉, 'allocate memory', [.3]),
                *(([*[x] * 4, 온전], 넉넉, 온전, [.3, .6, .9, 1.2]) for x in (쥠, 쥠2)), *(([x] * 5, 넉넉, '지금은 못 읽음: ' + x.stderr, [.3, .6, .9, 1.2]) for x in (쥠, 쥠2)),
                ([쥠, 쥠, 흠], 넉넉, 흠, [.3, .6])):
            남은, 쉰 = list(답들), []
            with patch.object(gj, '남은메모리', lambda: 메모리), patch.object(gj.time, 'sleep', lambda 초: 쉰.append(round(초, 1))):
                if isinstance(나옴, str):
                    with self.assertRaisesRegex(gj.지금못함, 나옴):
                        gj.열어보기(lambda: 남은.pop(0))
                else:
                    self.assertIs(gj.열어보기(lambda: 남은.pop(0)), 나옴)
            self.assertEqual((남은, 쉰), ([], 쉴것), (답들, 메모리))

    def test_이_PC의_형편_탓은_무엇으로_던져도_종료_6이고_파일의_탓은_1이다(self):
        딸린, 페이징, 가득 = SystemError('returned a result with an exception set'), OSError(22, '페이징 파일이 너무 작습니다'), OSError(22, '디스크 공간이 부족합니다')
        딸린.__cause__, 페이징.winerror, 가득.winerror = MemoryError(), 1455, 112
        형편탓 = (MemoryError(), 딸린, 페이징, 가득, OSError(28, 'No space left on device'), cv2.error('(-4:Insufficient memory) Failed to allocate 24883200 bytes'), RuntimeError("can't start new thread"),
               gj.손질못함('영상을 못 씀: malloc of size 8421376 failed'), gj.손질못함('영상을 못 씀: Cannot allocate memory'), gj.지금못함('쥐고 있음'))
        깨짐, 딴것 = gj.손질못함('깨져 끝까지 못 풂'), ValueError('딴 까닭')
        for 남은들, e, 코드 in (*(((math.inf, math.inf), e, 6) for e in 형편탓), *(((gj.시작메모리, gj.바닥메모리), e, 1) for e in (깨짐, 딴것)),
                            ((gj.시작메모리 - 1,), 깨짐, 6), ((math.inf, gj.바닥메모리 - 1), 딴것, 6)):   # 시작 앞에 모자란 것과, 도는 사이에 모자라진 것
            with patch.object(gj, '남은메모리', side_effect=남은들), patch.object(gj, '지문', side_effect=e):
                나온코드, 답 = 명령('원본', 'x.mp4')
            self.assertEqual((나온코드, 답['ok'], 답['코드']), (코드, False, 코드), (남은들, e))

    def test_남은_메모리는_윈도가_더_내줄_수_있다는_양이다(self):
        if os.name != 'nt':
            return self.assertEqual(진짜남은메모리(), math.inf)

        class 형편(ctypes.Structure):
            _fields_ = [('길이', ctypes.c_uint32), ('쓰임', ctypes.c_uint32), *((x, ctypes.c_uint64) for x in ('실제모두', '실제남음', '모두', '남음', '주소모두', '주소남음', '더남음'))]

        본 = 형편(ctypes.sizeof(형편))
        self.assertTrue(ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(본)))
        self.assertAlmostEqual(진짜남은메모리(), 본.남음 / 2 ** 20, delta=4096)

    def test_못_살핀_판을_없다고_하지_않는다(self):
        with patch.object(gj, '있는가', lambda p: True), patch.object(gj, '재기', side_effect=gj.지금못함('못 살핌')), self.assertRaisesRegex(gj.지금못함, '못 살핌'):
            gj.있던글('x.mp4', {})

    def test_쓰던_ffmpeg이_이_PC_탓에_멈춘_것은_영상의_탓이_아니다(self):
        못담음, 쥠, 가득 = 'Could not find tag for codec', '가.mp4: Permission denied', 'av_interleaved_write_frame(): No space left on device'
        # 윈도에서는 ffmpeg이 스스로 낸 오류(-22, -13, -28)도 0xC0000000보다 큰 수로 온다. 234는 같은 -22를 리눅스가 알리는 수다
        for 코드, 말, 탓 in ((0xC0000142, '', gj.지금못함), (-9, '', gj.지금못함), (0xFFFFFFEA, 못담음, gj.손질못함), (234, 못담음, gj.손질못함),
                         (0xFFFFFFF3, 쥠, gj.지금못함), (0xFFFFFFE4, 가득, gj.지금못함)):
            e = gj.쓰개._못씀(SimpleNamespace(p=SimpleNamespace(wait=lambda: 코드), 오류=io.BytesIO(말.encode())), '영상을 못 씀')
            self.assertEqual((type(e), str(e)), (탓, f'영상을 못 씀: {말 or f"종료 {코드:#x}"}'))

    def test_못_읽는_값은_0으로_친다(self):
        self.assertEqual([gj.빠르기수(x) for x in ('24/1', '30000/1001', '0/0', '', 'x')], [24, gj.Fraction(30000, 1001), 0, 0, 0])
        with tempfile.TemporaryDirectory(prefix='손질셈-') as 칸:   # 머리만 있고 폭 · 높이를 못 읽는 파일. ffprobe가 그 칸을 빼고도 됐다고 한다
            p = Path(칸, '키움.mkv')
            p.write_bytes(b'x')
            답 = json.dumps({'streams': [{'codec_type': 'video'}], 'format': {}})
            with patch.object(gj.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=0, stdout=답, stderr='')):
                self.assertEqual((gj.재기(p)['w'], gj.재기(p)['장'], bool(gj.토막흠(p, np.zeros((9, 160, 90), np.float32))), gj.있던글(p, {'장': 9, '빠르기': '24/1', '소리': [], '소리늦음': []})), (0, 0, True, ''))
                with self.assertRaisesRegex(gj.손질못함, r'세로 판이 아님\(0×0\)'):
                    gj.원본보기(p)


if __name__ == '__main__':
    unittest.main(verbosity=2)
