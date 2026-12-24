"""tools/허깅페이스.py — 한도 · 예약 · 멈춤 · 남의 Space 확인을 가짜 한도와 가짜 클라이언트로 시험한다(망 · GPU 안 씀).
python -X utf8 tests/허깅페이스.test.py"""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('허깅페이스', REPO / 'tools' / '허깅페이스.py')
hf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hf)


def 원본(남은, 넘친=0, 기본=2400):
    return {'base': 기본, 'current': 남은, 'resetsAt': '2026-11-03T12:00:37.944Z', 'overquotaUsed': 넘친}


class 가짜클라이언트:
    def __init__(self, 일=None):
        self.불림 = []
        self.일 = 일

    def predict(self, *인자, api_name=None, **이름인자):
        self.불림.append((인자, api_name, 이름인자))
        if self.일:
            return self.일()
        return 'ok'


class 바탕(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'SYNK_HF_STATE': self.temp.name, 'SYNK_HF_DISABLE': ''})
        self.env.start()
        self.한도들 = []          # _한도원본이 차례로 돌려줄 값
        self.클라 = 가짜클라이언트()
        self.patches = [
            patch.object(hf, '_토큰', lambda: 'hf_가짜'),
            patch.object(hf, '_한도원본', lambda 토큰: self.한도들.pop(0) if len(self.한도들) > 1 else self.한도들[0]),
            patch.object(hf, '_클라이언트만들기', lambda space, 토큰, 받을곳: self.클라),
            patch.object(hf, '_내이름', lambda 토큰: 'q121235'),
            patch.object(hf, '_space비공개인가', lambda space, 토큰: True),
            patch.object(hf.time, 'sleep', lambda s: None),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.env.stop()
        self.temp.cleanup()

    def 기록(self):
        p = Path(self.temp.name) / '사용기록.jsonl'
        return [json.loads(x) for x in p.read_text(encoding='utf-8').splitlines()] if p.exists() else []


class 한도풀기시험(unittest.TestCase):
    def test_api_꼴을_읽는다(self):
        d = hf.한도풀기(원본(2385.48, 0))
        self.assertEqual(d['기본'], 2400.0)
        self.assertAlmostEqual(d['남은'], 2385.48)
        self.assertEqual(d['넘친'], 0.0)
        self.assertEqual(d['초기화'].isoformat(), '2026-11-03T12:00:37.944000+00:00')

    def test_아직_안_쓴_날은_초기화가_없다(self):
        d = hf.한도풀기({'base': 2400, 'current': 2400, 'resetsAt': None, 'overquotaUsed': None})
        self.assertIsNone(d['초기화'])
        self.assertEqual(d['넘친'], 0.0)


class 예약시험(바탕):
    def test_남들_예약을_빼고_본다(self):
        한도 = hf.한도풀기(원본(300))
        hf.예약하기(200, '가', 한도, 여유초=30)
        with self.assertRaises(hf.한도모자람):
            hf.예약하기(100, '나', 한도, 여유초=30)   # 300 − 200 − 30 = 70 < 100
        hf.예약하기(70, '다', 한도, 여유초=30)

    def test_푼_예약과_만료된_예약은_안_센다(self):
        한도 = hf.한도풀기(원본(300))
        id가 = hf.예약하기(250, '가', 한도, 여유초=0)
        hf.예약풀기(id가)
        hf.예약하기(250, '나', 한도, 여유초=0, 지금=time.time() - hf.예약덤초 - 300)   # 이미 만료된 때로 잡은 것
        hf.예약하기(290, '다', 한도, 여유초=0)

    def test_장부를_다른_프로그램이_잠깐_쥐어도_다시_적는다(self):
        # 값을 치른 뒤 예약을 풀다 멈추면 받은 것까지 잃는다
        진짜, 막힘 = os.replace, {}

        def 잠깐쥠(앞, 뒤):
            이름 = Path(뒤).name
            막힘[이름] = 막힘.get(이름, 0) + 1
            if 막힘[이름] <= 3:
                raise PermissionError(13, '쥐고 있음', str(뒤))
            return 진짜(앞, 뒤)

        id가 = hf.예약하기(250, '가', hf.한도풀기(원본(300)), 여유초=0)
        with patch.object(hf.os, 'replace', 잠깐쥠), patch.object(hf.time, 'sleep'):
            hf.예약풀기(id가)
        self.assertEqual((막힘, hf._장부(hf.상태폴더())), ({'푼예약.json': 4, '예약.json': 4}, (1, set())))
        with patch.object(hf.os, 'replace', side_effect=PermissionError(13, '쥐고 있음')) as 바꿈, patch.object(hf.time, 'sleep'), self.assertRaises(PermissionError):
            hf._json쓰기(hf.상태폴더() / '예약.json', [])
        self.assertEqual(바꿈.call_count, 20, '끝없이 붙들지 않는다')

    def test_장부를_바꿔_놓는_순간에_읽다_거절되면_다시_읽는다(self):
        hf.예약풀기(hf.예약하기(10, '남', hf.한도풀기(원본(300))))
        id가 = hf.예약하기(250, '가', hf.한도풀기(원본(300)), 여유초=0)
        hf.멈추기('시험')
        진짜, 막힘 = Path.read_text, {}

        def 잠깐못읽음(p, *인자, **이름인자):
            막힘[p.name] = 막힘.get(p.name, 0) + 1
            if 막힘[p.name] <= 3:
                raise PermissionError(13, '바꾸는 중', str(p))
            return 진짜(p, *인자, **이름인자)

        with patch.object(Path, 'read_text', 잠깐못읽음):
            self.assertEqual((hf._장부(hf.상태폴더()), hf.멈춤보기()['까닭']), ((1, {id가}), '시험'))
        self.assertEqual(막힘, {'푼예약.json': 4, '예약.json': 4, '멈춤.json': 4})
        with patch.object(Path, 'read_text', side_effect=PermissionError(13, '바꾸는 중')) as 읽기:   # 끝내 못 읽으면 남의 예약이나 멈춤이 없는 것으로 치지 않는다
            for 일 in (lambda: hf.예약하기(10, '나', hf.한도풀기(원본(300)), 여유초=0), hf.멈춤보기):
                읽기.reset_mock()
                with self.assertRaises(PermissionError):
                    일()
                self.assertEqual(읽기.call_count, 20)

    def test_죽은_잠금은_60초_뒤에_걷는다(self):
        자물쇠 = Path(self.temp.name) / '예약.lock'
        자물쇠.write_text('')
        옛 = time.time() - 120
        os.utime(자물쇠, (옛, 옛))
        hf.예약하기(10, '가', hf.한도풀기(원본(300)))
        self.assertFalse(자물쇠.exists())


class 부르기시험(바탕):
    def 부르기(self, **덧):
        인자 = dict(space='q121235/pulse-lora-render', api='/render', 인자=['글'], 예상초=100, 받을곳=self.temp.name)
        인자.update(덧)
        return hf.지키며_부르기(**인자)

    def test_되면_쓴초를_재고_기록한다(self):
        self.한도들 = [원본(1000), 원본(988)]
        out = self.부르기(메모='시험')
        self.assertEqual(out['결과'], 'ok')
        self.assertEqual(out['쓴초'], 12.0)
        self.assertFalse(out['넘침'])
        self.assertEqual(len(self.클라.불림), 1)
        줄 = self.기록()[-1]
        self.assertEqual((줄['결과'], 줄['쓴초'], 줄['메모'], 줄['필요초']), ('됨', 12.0, '시험', 100.0))
        self.assertEqual(json.loads((Path(self.temp.name) / '예약.json').read_text(encoding='utf-8')), [])

    def test_모자라면_부르지_않는다(self):
        self.한도들 = [원본(100)]
        with self.assertRaises(hf.한도모자람):
            self.부르기()                       # 100초 필요, 100 − 30 = 70
        self.assertEqual(self.클라.불림, [])

    def test_한도를_읽는_사이_다른_호출이_끝나면_다시_읽고_잡는다(self):
        for 예상초, 됨 in ((120, False), (60, True)):      # 남이 쓰기 앞의 200초로 보면 둘 다 들지만, 남이 쓴 뒤의 100초에는 뒤엣것만 든다
            남, 읽음 = hf.예약하기(100, '남', hf.한도풀기(원본(1000))), []

            def 읽기(토큰):      # 처음 읽은 값은 남이 쓰기 앞의 것이다. 그 답이 오는 사이 남이 100초를 쓰고 예약을 푼다
                읽음.append(len(self.클라.불림))
                if len(읽음) == 1:
                    hf.예약풀기(남)
                    return 원본(200)
                return 원본(100 - 60 * len(self.클라.불림))

            with patch.object(hf, '_한도원본', 읽기):
                if 됨:
                    self.assertEqual(self.부르기(예상초=예상초)['쓴초'], 60.0)
                else:
                    with self.assertRaisesRegex(hf.한도모자람, '남은 100초'):
                        self.부르기(예상초=예상초)
            self.assertEqual((읽음[:2], len(self.클라.불림)), ([0, 0], int(됨)))
        # 읽는 사이 새로 잡아 쓰고 벌써 푼 것은 앞뒤 어느 목록에도 없다. 푼 예약의 수가 늘어난 것으로 알고 다시 읽는다
        읽음 = []

        def 잡고풂(토큰):
            읽음.append(1)
            if len(읽음) > 1:
                return 원본(100)
            hf.예약풀기(hf.예약하기(100, '남', hf.한도풀기(원본(1000))))
            return 원본(200)

        with patch.object(hf, '_한도원본', 잡고풂), self.assertRaisesRegex(hf.한도모자람, '남은 100초'):
            self.부르기(예상초=120)
        self.assertEqual((len(읽음), len(self.클라.불림)), (2, 1))
        # 수를 세지 않는 옛 판의 도구가 풀었거나 잡아 둔 때가 지나 사라진 예약은 목록에서 없어진 것으로 안다
        hf.예약하기(100, '남', hf.한도풀기(원본(1000)))
        읽음 = []

        def 사라짐(토큰):
            읽음.append(1)
            if len(읽음) > 1:
                return 원본(100)
            hf._json쓰기(hf.상태폴더() / '예약.json', [])
            return 원본(200)

        with patch.object(hf, '_한도원본', 사라짐), self.assertRaisesRegex(hf.한도모자람, '남은 100초'):
            self.부르기(예상초=120)
        self.assertEqual((len(읽음), len(self.클라.불림)), (2, 1))
        # 그사이 새로 잡은 것은 장부에 있으니 다시 읽지 않고 그만큼 뺀다. 남이 넘겨서 멈춤이 걸렸으면 다시 볼 때 멈춘다
        읽음 = []

        def 새로잡음(토큰):
            읽음.append(1)
            hf.예약하기(100, '남', hf.한도풀기(원본(1000)))
            return 원본(200)

        with patch.object(hf, '_한도원본', 새로잡음), self.assertRaisesRegex(hf.한도모자람, '예약 100초'):
            self.부르기(예상초=120)
        self.assertEqual(len(읽음), 1)

        def 넘기고끝남(토큰):
            for x in hf._예약읽기(hf.상태폴더(), time.time()):
                hf.예약풀기(x['id'])
            hf.멈추기('남이 넘김')
            return 원본(200)

        with patch.object(hf, '_한도원본', 넘기고끝남), self.assertRaisesRegex(hf.멈춰있음, '남이 넘김'):
            self.부르기(예상초=60)
        self.assertEqual(len(self.클라.불림), 1)

    def test_배수는_필요초를_곱한다(self):
        self.한도들 = [원본(250), 원본(240)]
        self.부르기(배수=2)                      # 100 × 2 = 200 ≤ 250 − 30
        self.assertEqual(self.기록()[-1]['필요초'], 200.0)
        self.한도들 = [원본(250)]
        with self.assertRaises(hf.한도모자람):
            self.부르기(배수=3)                  # 300 > 220
        self.assertEqual(len(self.클라.불림), 1)

    def test_넘친_초가_늘면_멈춤을_건다(self):
        self.한도들 = [원본(50), 원본(0, 넘친=40)]
        out = self.부르기(예상초=10)
        self.assertTrue(out['넘침'])
        self.assertIn('넘친 초', hf.멈춤보기()['까닭'])
        with self.assertRaises(hf.멈춰있음):   # 다음 호출은 막힌다
            self.부르기(예상초=10)
        self.assertEqual(len(self.클라.불림), 1)

    def test_넘친_뒤에_예약을_못_풀어도_멈춤은_남는다(self):
        self.한도들 = [원본(50), 원본(0, 넘친=40)]
        with patch.object(hf, '예약풀기', side_effect=TimeoutError('장부 잠금을 못 얻음')), self.assertRaises(TimeoutError):
            self.부르기(예상초=10)
        self.assertIn('넘친 초', hf.멈춤보기()['까닭'])

    def test_이미_넘친_초가_있으면_부르지_않고_멈춘다(self):
        self.한도들 = [원본(0, 넘친=5)]
        with self.assertRaises(hf.멈춰있음):
            self.부르기(예상초=10)
        self.assertEqual(self.클라.불림, [])
        self.assertIsNotNone(hf.멈춤보기())

    def test_남의_space에_파일은_확인을_받아야_보낸다(self):
        self.한도들 = [원본(1000), 원본(990)]
        파일 = Path(self.temp.name) / '소리.wav'
        파일.write_bytes(b'RIFF')
        with self.assertRaises(PermissionError):
            hf.지키며_부르기('hf-audio/whisper-large-v3', 인자=[{'$파일': str(파일)}, 'transcribe'], 받을곳=self.temp.name)
        self.assertEqual(self.클라.불림, [])
        with patch.object(hf, '파일풀기', lambda v: v):   # gradio handle_file 없이
            hf.지키며_부르기('hf-audio/whisper-large-v3', 인자=[{'$파일': str(파일)}, 'transcribe'],
                        받을곳=self.temp.name, 남에게보내도됨=True)
        self.assertEqual(len(self.클라.불림), 1)

    def test_내_space에는_확인_없이_보낸다(self):
        self.한도들 = [원본(1000), 원본(990)]
        파일 = Path(self.temp.name) / '그림.png'
        파일.write_bytes(b'png')
        with patch.object(hf, '파일풀기', lambda v: v):
            self.부르기(인자=[{'$파일': str(파일)}])
        self.assertEqual(len(self.클라.불림), 1)

    def test_우리_space라도_공개면_파일을_막는다(self):      # CB9
        self.한도들 = [원본(1000), 원본(990)]
        파일 = Path(self.temp.name) / '그림.png'
        파일.write_bytes(b'png')
        인자 = dict(space='q121235/synk-bg-studio', api='/process', 인자=[{'$파일': str(파일)}])
        with patch.object(hf, '_space비공개인가', lambda space, 토큰: False), patch.object(hf, '파일풀기', lambda v: v):
            with self.assertRaises(PermissionError):
                self.부르기(**인자)
            self.assertEqual(self.클라.불림, [])
            self.부르기(**인자, 남에게보내도됨=True)
            self.부르기(인자=['글만'])                          # 파일이 없으면 보지 않는다
        self.assertEqual(len(self.클라.불림), 2)

    def test_예상초를_모르면_부르지_않는다(self):
        with self.assertRaises(ValueError):
            hf.지키며_부르기('누군가/모르는-space', api='/x')
        self.assertEqual(self.클라.불림, [])

    def test_서버가_한도로_거절하면_한도모자람으로_바꾸고_예약을_푼다(self):
        self.한도들 = [원본(1000), 원본(1000)]
        def 거절():
            raise RuntimeError('You have exceeded your GPU quota (120s requested vs. 80s left).')
        self.클라 = 가짜클라이언트(거절)
        with self.assertRaises(hf.한도모자람):
            self.부르기()
        self.assertTrue(self.기록()[-1]['결과'].startswith('실패: RuntimeError'))
        self.assertEqual(json.loads((Path(self.temp.name) / '예약.json').read_text(encoding='utf-8')), [])

    def test_한도지키기는_남의_스크립트도_감싼다(self):
        self.한도들 = [원본(500), 원본(470)]
        with hf.한도지키기('cpuai/blender-render-studio', 60, 메모='블렌더') as 셈:
            pass
        self.assertEqual((셈['쓴초'], 셈['넘침']), (30.0, False))
        self.assertEqual(self.기록()[-1]['메모'], '블렌더')


class 파일풀기시험(unittest.TestCase):
    def test_없는_파일은_부르기_전에_막는다(self):
        with self.assertRaises(FileNotFoundError):
            hf.파일풀기([{'$파일': 'Z:/없는/파일.wav'}])

    def test_파일이있나는_속까지_본다(self):
        self.assertTrue(hf.파일이있나([['글', {'a': [{'$파일': 'x'}]}], {}]))
        self.assertFalse(hf.파일이있나([['글', {'$파일': 'x', '덤': 1}], {}]))   # 다른 열쇠가 있으면 파일 표시가 아니다


class duration찾기시험(unittest.TestCase):
    def test_숫자_함수_괄호없음을_다_찾는다(self):
        글 = ('@spaces.GPU(duration=120)\ndef a(): pass\n\n'
             '@spaces.GPU\ndef b(): pass\n\n'
             'def _dur(x):\n    return min(90, 14 + x)\n\n'
             '@spaces.GPU(duration=_dur, size="xlarge")\ndef c(x): pass\n')
        줄 = hf.duration찾기('app.py', 글)
        self.assertIn('app.py: @spaces.GPU(duration=120)', 줄)
        self.assertIn('app.py: @spaces.GPU — 괄호 없음 = 기본 60초', 줄)
        self.assertTrue(any('return min(90, 14 + x)' in x for x in 줄))
        self.assertTrue(any('size="xlarge"' in x for x in 줄))


class 목록시험(unittest.TestCase):
    def test_목록의_항목은_부를_수_있는_꼴이다(self):
        목록 = hf.목록읽기()
        self.assertGreater(len(목록), 0)
        for id, x in 목록.items():
            with self.subTest(id=id):
                self.assertRegex(id, r'^[\w.-]+/[\w.-]+$')
                self.assertTrue(x['api'].startswith('/'))
                self.assertGreater(x['예상초'], 0)
                self.assertIn(x.get('배수', 1), (1, 2))
                self.assertTrue(x['용도'])


부르기원본 = hf.지키며_부르기


class 허깅페이스먼저시험(바탕):
    """목소리떼기 · 받아쓰기 — 허깅페이스 먼저, 몫 밖 · 실패 · 확인 없음이면 남은 것만 로컬."""
    def setUp(self):
        super().setUp()
        self.폴더 = Path(self.temp.name)
        self.입력 = []
        for 이름 in ('가', '나', '다'):
            p = self.폴더 / f'{이름}.wav'
            p.write_bytes(b'RIFF')
            self.입력.append(str(p))
        self.불린space, self.불린인자 = [], []
        self.로컬명령 = []
        self.hf결과 = []     # 차례대로: 'ok' · '한도' · '실패'

        def 가짜부르기(space, 인자=None, 받을곳=None, 남에게보내도됨=False, 메모='', **덧):
            self.불린space.append(space)
            self.불린인자.append({'api': 덧.get('api'), '예상초': 덧.get('예상초'), '남에게': 남에게보내도됨})
            일 = self.hf결과.pop(0) if self.hf결과 else 'ok'
            if 일 == '한도':
                raise hf.한도모자람('몫 모자람')
            if 일 == '실패':
                raise RuntimeError('AppError')
            if space in (hf.떼기space, hf.비공개떼기space):
                Path(받을곳).mkdir(parents=True, exist_ok=True)
                v, b = Path(받을곳) / 'v.wav', Path(받을곳) / 'b.wav'
                v.write_bytes(b'v'); b.write_bytes(b'b')
                return {'결과': [str(v), str(b)] + (['요약 글'] if space == hf.비공개떼기space else []), '왕복초': 10.0, '쓴초': 3.0}
            return {'결과': ' 잠이 와요 ', '왕복초': 5.0, '쓴초': 1.0}

        self.patches2 = [
            patch.object(hf, '지키며_부르기', 가짜부르기),
            patch.object(hf, '_소리맞추기', lambda 입력, 출력, *a: Path(출력).write_bytes(Path(입력).read_bytes())),
            patch.object(hf, '_줄서서돌리기', lambda 이름, 할일, 상한, 명령: self.로컬명령.append(('줄', 명령)) or 0),
            patch.object(hf, '_낮게돌리기', lambda 명령: self.로컬명령.append(('cpu', 명령)) or 0),
            patch.object(hf, '_로컬받아쓰기', lambda 파일들, 언어, 모델='large-v3', cpu=False: [
                {'파일': str(f), '글': '로컬 글', '엔진': '로컬', '왕복초': 1.0} for f in 파일들]),
        ]
        for p in self.patches2:
            p.start()

    def tearDown(self):
        for p in self.patches2:
            p.stop()
        super().tearDown()

    def test_다_되면_로컬은_안_돈다_파일이름은_로컬_도구와_같다(self):
        out = hf.목소리떼기(self.폴더 / '떼기', self.입력, 남에게보내도됨=True)
        self.assertEqual(self.로컬명령, [])
        self.assertEqual(len(self.불린space), 3)
        for 이름 in ('가', '나', '다'):
            self.assertTrue((self.폴더 / '떼기' / f'{이름}_목소리.wav').exists())
            self.assertTrue((self.폴더 / '떼기' / f'{이름}_바탕.wav').exists())
        기록 = json.loads((self.폴더 / '떼기' / '떼기기록.json').read_text(encoding='utf-8'))
        self.assertEqual({x['엔진'] for x in 기록}, {'허깅페이스 BS-RoFormer'})
        self.assertEqual(out['코드'], 0)

    def test_몫이_모자라면_그_뒤는_허깅페이스를_안_부르고_줄로(self):
        self.hf결과 = ['ok', '한도']
        with contextlib.redirect_stderr(io.StringIO()):
            out = hf.목소리떼기(self.폴더 / '떼기', self.입력, 남에게보내도됨=True)
        self.assertEqual(len(self.불린space), 2)                       # 셋째는 부르지 않는다
        self.assertEqual(len(self.로컬명령), 1)
        종류, 명령 = self.로컬명령[0]
        self.assertEqual(종류, '줄')
        self.assertEqual(명령[-3:], [self.입력[1], self.입력[2], '--gpu'])   # 남은 둘만 · GPU로
        self.assertIn('몫 밖', out['로컬로간까닭'])

    def test_두_번_잇달아_실패하면_나머지는_로컬로(self):
        self.hf결과 = ['실패', '실패']
        with contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / '떼기', self.입력, 남에게보내도됨=True, cpu=True)
        self.assertEqual(len(self.불린space), 2)
        종류, 명령 = self.로컬명령[0]
        self.assertEqual(종류, 'cpu')
        self.assertEqual(명령[-3:], self.입력)
        self.assertNotIn('--gpu', 명령)

    def test_깃발이_없으면_비공개_space_먼저(self):
        with patch.object(hf, '_소리길이', lambda 파일: 400.0):
            out = hf.목소리떼기(self.폴더 / '떼기', self.입력)
        self.assertEqual(self.불린space, ['q121235/synk-audio-diarize'] * 3)
        self.assertEqual(self.불린인자[0], {'api': '/separate_vocals', '예상초': 185, '남에게': False})
        self.assertEqual((self.로컬명령, out['코드'], out['로컬로간까닭']), ([], 0, ''))
        self.assertEqual({x['엔진'] for x in out['결과']}, {'허깅페이스 q121235/synk-audio-diarize/separate_vocals'})
        self.assertEqual((self.폴더 / '떼기' / '가_목소리.wav').read_bytes(), b'v')
        self.assertEqual((self.폴더 / '떼기' / '가_바탕.wav').read_bytes(), b'b')

    def test_비공개_space가_막히면_남은_곡만_로컬(self):
        for 결과, 부른수, 남은 in ((['ok', '한도'], 2, 2), (['실패', '실패'], 2, 3), (['ok', '실패', 'ok'], 3, 1)):
            self.불린space.clear()
            self.로컬명령.clear()
            self.hf결과 = list(결과)
            with contextlib.redirect_stderr(io.StringIO()):
                hf.목소리떼기(self.폴더 / '떼기', self.입력)
            self.assertEqual(len(self.불린space), 부른수)
            self.assertEqual(len([x for x in self.로컬명령[0][1] if x in self.입력]), 남은)

    def test_로그인이_없어도_로컬로_잇는다(self):
        with patch.object(hf, '지키며_부르기', side_effect=SystemExit('로그인이 없다')), contextlib.redirect_stderr(io.StringIO()):
            out = hf.목소리떼기(self.폴더 / '떼기', self.입력)
        self.assertEqual((out['코드'], len(self.로컬명령)), (0, 1))

    def test_로컬만_꺼짐_개인경로_긴_곡은_비공개_space도_안_부른다(self):
        유호 = self.폴더 / '유호_노래.wav'
        유호.write_bytes(b'RIFF')
        with contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / 'a', self.입력, 로컬만=True)
            with patch.dict(os.environ, {'SYNK_HF_DISABLE': '1'}):
                hf.목소리떼기(self.폴더 / 'b', self.입력)
            for 허락 in (False, True):
                hf.목소리떼기(self.폴더 / 'c', [str(유호)], 남에게보내도됨=허락)
            with patch.object(hf, '_소리길이', lambda 파일: 601.0):
                hf.목소리떼기(self.폴더 / 'd', self.입력)
        self.assertEqual((self.불린space, len(self.로컬명령)), ([], 5))
        with contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / 'e', [self.입력[0], str(유호)])
        self.assertEqual(len(self.불린space), 1)
        self.assertEqual(self.로컬명령[-1][1][-2:], [str(유호), '--gpu'])

    def test_떼기예상초와_소리_두_개_검사(self):
        self.assertEqual([hf.떼기예상초(x) for x in (None, 10, 100, 600)], [120, 60, 80, 240])
        with patch.object(hf, '지키며_부르기', lambda *a, **k: {'결과': ['없음.wav'], '왕복초': 1, '쓴초': 1}), \
                contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / '떼기', self.입력[:1])
        self.assertEqual(len(self.로컬명령), 1)

    def test_떼기갈래는_파일_이름을_먼저_본다(self):                            # core-CA3
        P = Path
        for 준것, 답 in ((['곡_accompaniment.wav', '곡_vocals.wav'], (1, 0)), (['곡_vocals.wav', '곡_accompaniment.wav'], (0, 1)),
                       (['vocals곡_accompaniment.wav', 'vocals곡_vocals.wav'], (1, 0)),
                       (['my_accompaniment_accompaniment.wav', 'my_accompaniment_vocals.wav'], (1, 0)),
                       (['곡_accompaniment.wav', 'x.wav'], (1, 0)), (['x.wav', '곡_vocals.wav'], (1, 0)),
                       (['a.wav', 'b.wav'], (0, 1)), (['x.wav', '곡_accompaniment.wav', '곡_vocals.wav'], (2, 1))):
            소리들 = [P(x) for x in 준것]
            self.assertEqual(hf._떼기갈래(소리들), tuple(소리들[i] for i in 답), 준것)
        for 준것 in ([], ['a.wav'], ['a.wav', 'b.wav', 'c.wav']):
            with self.assertRaises(RuntimeError):
                hf._떼기갈래([P(x) for x in 준것])

    def test_뒤집힌_차례로_와도_목소리가_목소리_자리에(self):
        def 부르기(space, 받을곳=None, **k):
            Path(받을곳).mkdir(parents=True, exist_ok=True)
            b, v = Path(받을곳) / '가_accompaniment.wav', Path(받을곳) / '가_vocals.wav'
            b.write_bytes(b'B'); v.write_bytes(b'V')
            return {'결과': [str(b), str(v)], '왕복초': 1, '쓴초': 1}
        차례, 원래 = [], os.replace
        with patch.object(hf, '지키며_부르기', 부르기), \
                patch.object(hf.os, 'replace', lambda a, b: 차례.append(Path(b).name) or 원래(a, b)):
            hf.목소리떼기(self.폴더 / '떼기', self.입력[:1])
        self.assertEqual([x for x in 차례 if x.endswith('.wav')], ['가_바탕.wav', '가_목소리.wav'])
        self.assertEqual((self.폴더 / '떼기' / '가_목소리.wav').read_bytes(), b'V')
        self.assertEqual(sorted(p.name for p in (self.폴더 / '떼기').iterdir()), ['가_목소리.wav', '가_바탕.wav', '떼기기록.json'])

    def test_쓰다가_죽으면_반쪽_파일을_안_남긴다(self):
        원래 = hf._소리맞추기

        def 죽기(입력, 출력, *a):
            if '.목소리.tmp' in Path(출력).name:
                Path(출력).write_bytes(b'half')
                raise OSError('디스크')
            return 원래(입력, 출력, *a)
        with patch.object(hf, '_소리맞추기', 죽기), contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / '떼기', self.입력[:1])
        self.assertEqual([p.name for p in (self.폴더 / '떼기').iterdir()], ['떼기기록.json'])
        self.assertEqual(len(self.로컬명령), 1)

    def test_보컬_떼기는_300초를_남긴다(self):
        진짜 = 부르기원본
        for 남은, 부른 in ((300 + 119, 0), (300 + 121, 1)):
            self.한도들 = [원본(남은)]
            self.로컬명령.clear()
            self.클라.불림.clear()
            with patch.object(hf, '지키며_부르기', 진짜), patch.object(hf, '_소리길이', lambda 파일: None), \
                    contextlib.redirect_stderr(io.StringIO()):
                hf.목소리떼기(self.폴더 / f'떼기{남은}', self.입력[:1])
            self.assertEqual((len(self.클라.불림), len(self.로컬명령)), (부른, 1))      # 가짜 답에는 소리가 없어 로컬로 잇는다
        with patch.object(hf, '지키며_부르기', side_effect=RuntimeError) as 부름, contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / 'p', self.입력[:1])
            self.assertEqual(부름.call_args.kwargs['여유초'], 300)
            hf.목소리떼기(self.폴더 / 'q', self.입력[:1], 남에게보내도됨=True)
            self.assertNotIn('여유초', 부름.call_args.kwargs)

    def test_곡마다_바로_기록하고_잠기면_끝에_다시_적는다(self):                  # core-GA5
        자리 = self.폴더 / '떼기'
        self.hf결과 = ['ok', '한도']
        with patch.object(hf, '_줄서서돌리기', side_effect=RuntimeError('로컬도 죽음')), \
                contextlib.redirect_stderr(io.StringIO()), self.assertRaises(RuntimeError):
            hf.목소리떼기(자리, self.입력)
        self.assertEqual([x['파일'] for x in json.loads((자리 / '떼기기록.json').read_text(encoding='utf-8'))], self.입력[:1])
        원래, 번 = hf._잠금, []

        def 한번막힘(*a, **k):
            if a[-1] == '떼기기록.lock':
                번.append(1)
                if len(번) == 1:
                    raise TimeoutError('잠김')
            return 원래(*a, **k)
        self.불린space.clear()
        with patch.object(hf, '_잠금', 한번막힘), contextlib.redirect_stderr(io.StringIO()):
            hf.목소리떼기(self.폴더 / '떼기2', self.입력[:2])
        self.assertEqual(len(self.불린space), 2)                           # 기록만 못 했다고 다시 떼지 않는다
        줄 = json.loads((self.폴더 / '떼기2' / '떼기기록.json').read_text(encoding='utf-8'))
        self.assertEqual(sorted(x['파일'] for x in 줄), sorted(self.입력[:2]))

    def test_명령줄은_깃발_없이_비공개_있으면_남의_space(self):
        with contextlib.redirect_stdout(io.StringIO()):
            hf.main(['목소리떼기', str(self.폴더 / 'a'), self.입력[0]])
            hf.main(['목소리떼기', str(self.폴더 / 'b'), self.입력[0], '--남에게보내도됨'])
        self.assertEqual(self.불린space, [hf.비공개떼기space, hf.떼기space])
        self.assertEqual([x['남에게'] for x in self.불린인자], [False, True])

    def test_받아쓰기는_허깅페이스_먼저_남은_것은_로컬_차례는_그대로(self):
        self.hf결과 = ['ok', '한도']
        with contextlib.redirect_stderr(io.StringIO()):
            out = hf.받아쓰기(self.입력, 남에게보내도됨=True)
        self.assertEqual([x['파일'] for x in out['결과']], self.입력)
        self.assertEqual([x['글'] for x in out['결과']], ['잠이 와요', '로컬 글', '로컬 글'])
        self.assertEqual(out['결과'][0]['엔진'], '허깅페이스 whisper-large-v3')

    def test_없는_파일은_아무것도_부르기_전에_막는다(self):
        with self.assertRaises(FileNotFoundError):
            hf.받아쓰기([self.입력[0], 'Z:/없다.wav'], 남에게보내도됨=True)
        self.assertEqual(self.불린space, [])


class 블렌더시험(바탕):
    """블렌더렌더 — 몫 안의 앞쪽 장은 Space, 뒤쪽 · 못 그린 장은 로컬. 망 · 블렌더 안 씀."""
    def setUp(self):
        super().setUp()
        self.폴더 = Path(self.temp.name)
        self.장면 = self.폴더 / '장면.blend'
        self.장면.write_bytes(b'BLENDER')
        self.출력 = self.폴더 / '출력'
        self.허깅부름, self.로컬부름 = [], []
        self.허깅못함 = set()          # Space가 못 그릴 프레임
        self.허깅오류 = None

        def 가짜허깅(장면, 출력폴더, 프레임, a, 메모):
            self.허깅부름.append(list(프레임))
            해냄 = [f for f in 프레임 if f not in self.허깅못함]
            for f in 해냄:
                (Path(출력폴더) / f'frame_{f:06d}.png').write_bytes(b'hf')
            return 해냄, self.허깅오류

        def 가짜로컬(장면, 출력폴더, 프레임, a, cpu):
            self.로컬부름.append((list(프레임), cpu))
            for f in 프레임:
                (Path(출력폴더) / f'frame_{f:06d}.png').write_bytes(b'local')
            return 0

        self.patches3 = [patch.object(hf, '_허깅페이스블렌더', 가짜허깅), patch.object(hf, '_로컬블렌더돌리기', 가짜로컬)]
        for p in self.patches3:
            p.start()

    def tearDown(self):
        for p in self.patches3:
            p.stop()
        super().tearDown()

    def 렌더(self, **덧):
        인자 = dict(장면=self.장면, 출력폴더=self.출력, 프레임=hf.프레임풀기('1-8'), 장당초=10, 묶음=2, 남에게보내도됨=True)
        인자.update(덧)
        with contextlib.redirect_stderr(io.StringIO()):
            return hf.블렌더렌더(**인자)

    def test_프레임풀기(self):
        self.assertEqual(hf.프레임풀기('3'), [3])
        self.assertEqual(hf.프레임풀기('1-5'), [1, 2, 3, 4, 5])
        self.assertEqual(hf.프레임풀기('1-9:4'), [1, 5, 9])
        for 틀림 in ('5-1', '1-4:0', 'a'):
            with self.assertRaises(ValueError):
                hf.프레임풀기(틀림)

    def test_몫이_넉넉하면_모두_허깅페이스(self):
        self.한도들 = [원본(2000)]
        out = self.렌더()
        self.assertEqual(self.허깅부름, [list(range(1, 9))])
        self.assertEqual(self.로컬부름, [])
        self.assertEqual((out['허깅페이스장수'], out['로컬장수'], out['코드']), (8, 0, 0))
        기록 = json.loads((self.출력 / '렌더기록.json').read_text(encoding='utf-8'))
        self.assertTrue(all(x['엔진'].startswith('허깅페이스') and x['있음'] for x in 기록))

    def test_몫이_모자라면_앞은_허깅페이스_뒤는_로컬로_나눈다(self):
        # 조각 선언 = 10×2+25 = 45초, 실제 셈 = 10×2+8 = 28초. 쓸 초 = 150 − 30 = 120 → 1 + (120−45)//28 = 3조각 = 6장
        self.한도들 = [원본(150)]
        out = self.렌더()
        self.assertEqual(self.허깅부름, [[1, 2, 3, 4, 5, 6]])
        self.assertEqual(self.로컬부름, [([7, 8], False)])
        self.assertEqual(out['빠진프레임'], [])

    def test_허깅페이스가_중간에_멈추면_못_그린_장만_로컬로(self):
        self.한도들 = [원본(2000)]
        self.허깅못함 = {5, 6, 7, 8}
        self.허깅오류 = hf.한도모자람('몫 모자람')
        out = self.렌더(cpu=True)
        self.assertEqual(self.로컬부름, [([5, 6, 7, 8], True)])
        self.assertIn('몫 밖', out['로컬로간까닭'])
        self.assertEqual((out['허깅페이스장수'], out['로컬장수']), (4, 4))

    def test_확인이_없거나_멈춤이면_모두_로컬(self):
        self.한도들 = [원본(2000)]
        self.렌더(남에게보내도됨=False)
        hf.멈추기('시험')
        self.렌더()
        self.assertEqual(self.허깅부름, [])
        self.assertEqual([x[0] for x in self.로컬부름], [list(range(1, 9))] * 2)

    def test_허깅페이스최대는_앞쪽_장수만_허깅페이스로(self):
        self.한도들 = [원본(2000)]
        self.렌더(허깅페이스최대=3)
        self.assertEqual(self.허깅부름, [[1, 2, 3]])
        self.assertEqual(self.로컬부름, [([4, 5, 6, 7, 8], False)])

    def test_로컬_명령은_space와_같은_설정을_건다(self):
        a = {'가로': 640, '세로': 360, '샘플': 32, '장당초': 10, '묶음': 2, '엔진': 'CYCLES', '카메라': None}
        명령 = hf._로컬블렌더명령(self.장면, self.출력, [7, 8], a, cpu=False)
        설정 = json.loads(명령[-1])
        self.assertEqual(명령[1:3], ['-b', str(self.장면)])
        self.assertEqual((설정['프레임'], 설정['장치'], 설정['seed'], 설정['adaptive_threshold'], 설정['denoise']),
                         ([7, 8], 'OPTIX', 0, 0.02, True))
        space = hf._블렌더설정([7, 8], a)
        self.assertEqual((space['seed'], space['adaptive_threshold'], space['denoise'], space['samples']), (0, 0.02, True, 32))
        self.assertEqual((space['mode'], space['frame_start'], space['frame_end'], space['frame_step']), ('frames', 7, 8, 1))
        self.assertEqual(space['gpu_seconds'], 10 * 2 + hf.블렌더띄우기초)


class 블렌더space시험(바탕):
    """_허깅페이스블렌더 — 가짜 Space: 조각마다 한도지키기 · 다 그린 장을 묶음에서 꺼낸다 · 실패해도 그린 장은 받는다."""
    def 가짜space(self, 조각결과):
        시험 = self
        class 가짜:
            def __init__(self):
                self.그림 = []
                self.조각 = list(조각결과)
            def predict(self, *인자, api_name=None, **이름):
                if api_name == '/prepare_job':
                    return 'job1', {'status': 'prepared'}
                if api_name == '/inspect_job':
                    return {'status': 'ready', 'inspection': {'ok': True}}
                if api_name == '/render_chunk':
                    상태, 새장 = self.조각.pop(0)
                    self.그림 += 새장
                    return {'status': 상태, 'last_render': {'ok': 상태 != 'failed'}, 'error': 'x' if 상태 == 'failed' else None}
                if api_name == '/finalize_job':
                    import zipfile
                    z경로 = Path(시험.temp.name) / 'render-output.zip'
                    with zipfile.ZipFile(z경로, 'w') as z:
                        z.writestr('manifest.json', '{}')
                        for f in self.그림:
                            z.writestr(f'frames/frame_{f:06d}.png', b'png')
                    return {'status': 'x'}, [str(z경로)], None, None
        return 가짜()

    def setUp(self):
        super().setUp()
        self.장면 = Path(self.temp.name) / '장면.blend'
        self.장면.write_bytes(b'BLENDER')
        self.출력 = Path(self.temp.name) / '출력'
        self.출력.mkdir()
        self.a = {'가로': 64, '세로': 64, '샘플': 4, '장당초': 5, '묶음': 2, '엔진': 'CYCLES', '카메라': None}
        self.p = patch('gradio_client.handle_file', lambda x: x)
        self.p.start()

    def tearDown(self):
        self.p.stop()
        super().tearDown()

    def test_조각마다_한도를_보고_다_그린_장을_꺼낸다(self):
        self.클라 = self.가짜space([('partial', [1, 2]), ('complete', [3, 4])])
        self.한도들 = [원본(1000), 원본(990), 원본(990), 원본(980)]
        해냄, 오류 = hf._허깅페이스블렌더(self.장면, self.출력, [1, 2, 3, 4], self.a, '시험')
        self.assertEqual((해냄, 오류), ([1, 2, 3, 4], None))
        self.assertTrue((self.출력 / 'frame_000004.png').exists())
        self.assertEqual(len([x for x in self.기록() if x['space'] == hf.블렌더space]), 2)   # 조각 둘 다 기록

    def test_두_번_잇단_실패여도_그린_장은_받는다(self):
        self.클라 = self.가짜space([('partial', [1, 2]), ('failed', []), ('failed', [])])
        self.한도들 = [원본(1000)]
        해냄, 오류 = hf._허깅페이스블렌더(self.장면, self.출력, [1, 2, 3, 4], self.a, '시험')
        self.assertEqual(해냄, [1, 2])
        self.assertIn('두 번 잇단 실패', str(오류))


class 명령줄시험(바탕):
    def test_한도_모자람은_끝_코드_2(self):
        self.한도들 = [원본(10)]
        err = io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
            코드 = hf.main(['부르기', 'q121235/pulse-lora-render', '--인자', '["글"]', '--받을곳', self.temp.name])
        self.assertEqual(코드, 2)
        self.assertIn('한도 모자람', err.getvalue())

    def test_넘침은_끝_코드_3(self):
        self.한도들 = [원본(500), 원본(0, 넘친=3)]
        with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            코드 = hf.main(['부르기', 'q121235/pulse-lora-render', '--인자', '["글"]', '--예상초', '10', '--받을곳', self.temp.name])
        self.assertEqual(코드, 3)

    def test_풀기는_확인이_있어야_푼다(self):
        hf.멈추기('시험')
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(hf.main(['풀기']), 2)
            self.assertIsNotNone(hf.멈춤보기())
            self.assertEqual(hf.main(['풀기', '--확인']), 0)
        self.assertIsNone(hf.멈춤보기())


def _모듈(이름, 경로):
    s = importlib.util.spec_from_file_location(이름, 경로)
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


추론 = _모듈('허깅페이스추론', REPO / 'tools' / 'lib' / '허깅페이스추론.py')
보관 = _모듈('허깅페이스보관', REPO / 'tools' / 'lib' / '허깅페이스보관.py')


# ── 2026-12-04 우리 비공개 Space: 화자분리 · 누끼 · 업스케일 ───────────────

class 우리space시험(바탕):
    def setUp(self):
        super().setUp()
        self.폴더 = Path(self.temp.name)
        self.불림 = []           # (space, api, 인자)
        self.hf결과 = []          # 'ok' · '한도' · '실패'
        self.답 = None           # 가짜 Space가 돌려줄 결과 만들기

        def 가짜부르기(space, api=None, 인자=None, 받을곳=None, 남에게보내도됨=False, 메모='', 예상초=None, **덧):
            self.불림.append((space, api, 인자, 예상초, 남에게보내도됨))
            일 = self.hf결과.pop(0) if self.hf결과 else 'ok'
            if 일 == '한도':
                raise hf.한도모자람('몫 모자람')
            if 일 == '실패':
                raise RuntimeError('AppError')
            Path(받을곳).mkdir(parents=True, exist_ok=True)
            return {'결과': self.답(Path(받을곳), api), '왕복초': 3.0, '쓴초': 2.0, '남은초': 900, '넘침': False}

        self.p4 = [
            patch.object(hf, '지키며_부르기', 가짜부르기),
            patch.object(hf, '_소리맞추기', lambda 입력, 출력, *a: Path(출력).write_bytes(b'RIFF')),
            patch.object(hf, '_소리길이', lambda 파일: 100.0),
        ]
        for p in self.p4:
            p.start()

    def tearDown(self):
        for p in self.p4:
            p.stop()
        super().tearDown()

    def 그림(self, 이름='물건.png'):
        from PIL import Image
        p = self.폴더 / 이름
        Image.new('RGB', (40, 30), (200, 10, 10)).save(p)
        return p

    def test_화자분리_space가_되면_srt와_json을_만든다(self):
        오디오 = self.폴더 / '대화.mp3'
        오디오.write_bytes(b'ID3')

        def 답(받을곳, api):
            j = 받을곳 / 'out.json'
            j.write_text(json.dumps({'segments': [
                {'start': 0.0, 'end': 1.5, 'speaker': 'SPEAKER_00', 'text': '안녕하세요'},
                {'start': 1.6, 'end': 3.25, 'speaker': 'SPEAKER_01', 'text': '반가워요'}]}), encoding='utf-8')
            s = 받을곳 / 'out.srt'
            s.write_text('1\n00:00:00,000 --> 00:00:01,500\n안녕하세요\n', encoding='utf-8')
            return [str(s), str(j)]
        self.답 = 답
        out = hf.화자분리(오디오, self.폴더 / '자막', 화자라벨표시=True)
        space, api, 인자, 예상초, 남에게 = self.불림[0]
        self.assertEqual((space, api, 인자[1:], 예상초, 남에게), (hf.화자분리space, '/diarize', ['ko', 2, True], 75, False))
        srt = (self.폴더 / '자막' / 'subtitles-ko.srt').read_text(encoding='utf-8')
        self.assertIn('00:00:01,600 --> 00:00:03,250', srt)
        self.assertIn('[SPEAKER_01] 반가워요', srt)
        기록 = json.loads((self.폴더 / '자막' / '대화.diarize.json').read_text(encoding='utf-8'))
        self.assertEqual((기록['화자수'], len(기록['segments'])), (2, 2))
        self.assertTrue(out['엔진'].startswith('허깅페이스'))

    def test_화자분리_예상초는_길이로(self):
        self.assertEqual(hf.화자분리예상초(None), 180)
        self.assertEqual(hf.화자분리예상초(10), 60)
        self.assertEqual(hf.화자분리예상초(100), 75)
        self.assertEqual(hf.화자분리예상초(3600), 300)

    def test_화자분리_한도가_모자라면_로컬_한_화자로(self):
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        self.hf결과 = ['한도']
        로컬 = [{'start': 0.0, 'end': 2.0, 'speaker': 'host_shared', 'text': '로컬 글'}]
        with patch.object(hf, '_로컬자막받아쓰기', lambda 파일, 언어, 모델='large-v3', cpu=False: 로컬), \
                contextlib.redirect_stderr(io.StringIO()):
            out = hf.화자분리(오디오, self.폴더 / '자막')
        self.assertIn('몫 밖', out['로컬로간까닭'])
        self.assertTrue((self.폴더 / '자막' / 'subtitles-ko.srt').read_text(encoding='utf-8').count('로컬 글'))
        기록 = json.loads((self.폴더 / '자막' / '대화.diarize.json').read_text(encoding='utf-8'))
        self.assertEqual({x['speaker'] for x in 기록['segments']}, {'host_shared'})

    def test_화자분리_로컬만은_space를_안_부른다(self):
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        with patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: []), contextlib.redirect_stderr(io.StringIO()):
            hf.화자분리(오디오, 로컬만=True)
        self.assertEqual(self.불림, [])
        self.assertTrue((self.폴더 / '대화.subtitles-ko.srt').exists())

    def test_누끼_space가_되면_remove_bg_비율이면_studio_cut(self):
        def 답(받을곳, api):
            p = 받을곳 / 'cut.png'
            p.write_bytes(b'\x89PNG-hf')
            return (str(p), {'info': 'x'})
        self.답 = 답
        a, b = self.그림('가.png'), self.그림('나.png')
        out = hf.누끼([a], self.폴더 / '누끼')
        self.assertEqual(self.불림[0][:2], (hf.미디어space, '/remove_bg'))
        self.assertEqual((self.폴더 / '누끼' / '가_누끼.png').read_bytes(), b'\x89PNG-hf')
        self.assertEqual(out['코드'], 0)
        hf.누끼([b], self.폴더 / '누끼', 배경='cream', 비율='4:5', 여백=12)
        self.assertEqual(self.불림[1][1], '/studio_cut')
        self.assertEqual(self.불림[1][2][1:], ['cream', '#FFFFFF', '4:5', 12.0, 2048])

    def test_누끼_한도가_모자라면_로컬_AI누끼로(self):
        self.hf결과 = ['ok', '한도']
        self.답 = lambda 받을곳, api: (받을곳 / 'c.png').write_bytes(b'png') and str(받을곳 / 'c.png')
        그림들 = [self.그림('가.png'), self.그림('나.png'), self.그림('다.png')]
        로컬 = []

        def 가짜로컬(입력, 출력, 배경, 비율, 여백, 해상도, 세션값=None):
            로컬.append(Path(입력).name)
            Path(출력).write_bytes(b'local')
            return {'엔진': '로컬 rembg isnet-general-use'}
        가짜모듈 = type('m', (), {'세션': staticmethod(lambda: 'sess')})
        with patch.object(hf, '_로컬누끼', 가짜로컬), patch.object(hf, '_AI누끼모듈', lambda: 가짜모듈), \
                contextlib.redirect_stderr(io.StringIO()):
            out = hf.누끼(그림들, self.폴더 / '누끼')
        self.assertEqual(len(self.불림), 2)                   # 셋째는 부르지 않는다
        self.assertEqual(로컬, ['나.png', '다.png'])
        self.assertEqual([x['엔진'].split()[0] for x in out['결과']], ['허깅페이스', '로컬', '로컬'])
        self.assertIn('몫 밖', out['로컬로간까닭'])

    def test_배경합성은_비율과_단색을_맞춘다(self):
        from PIL import Image
        im = Image.new('RGBA', (100, 100), (0, 0, 0, 0))
        im.paste((255, 0, 0, 255), (40, 20, 60, 80))        # 20×60 물건
        out = hf._배경합성(im, 'white', '1:1', 10)
        self.assertEqual(out.size[0], out.size[1])
        self.assertEqual(out.getpixel((0, 0)), (255, 255, 255, 255))
        self.assertEqual(hf._배경합성(im).size, (100, 100))

    def test_업스케일_space_되면_저장_한도면_그_뒤는_안_부른다(self):
        def 답(받을곳, api):
            p = 받을곳 / 'up.png'
            p.write_bytes(b'big')
            return str(p)
        self.답 = 답
        a, b, c = self.그림('가.png'), self.그림('나.png'), self.그림('다.png')
        out = hf.업스케일([a], self.폴더 / '큰', 배율='2x')
        self.assertEqual(self.불림[0][1:3], ('/upscale', [{'$파일': str(a)}, '2x']))
        self.assertEqual((self.폴더 / '큰' / '가_업스케일2x.png').read_bytes(), b'big')
        self.assertEqual(out['코드'], 0)
        self.hf결과 = ['한도']
        out = hf.업스케일([b, c], self.폴더 / '큰')
        self.assertEqual(len(self.불림), 2)
        self.assertEqual(out['코드'], 2)
        self.assertTrue(all(x['출력'] is None for x in out['결과']))

    def test_새_space는_목록에_있고_멈춘_space는_표시만(self):
        목록 = hf.목록읽기()
        for id in (hf.화자분리space, hf.미디어space, 'q121235/synk-bg-studio'):
            self.assertIn(id, 목록)
        self.assertEqual(목록[hf.화자분리space]['api'], '/diarize')
        self.assertEqual(목록[hf.미디어space]['apis'], ['/remove_bg', '/upscale', '/studio_cut'])
        for id in ('q121235/me2-qwen2511', 'q121235/me2-firered11', 'q121235/me2-longcat'):
            self.assertEqual(목록[id]['상태'], '일시정지(2026-12-04)')

    def test_스페이스상태는_zerogpu_활성을_센다(self):
        rt = lambda hw, st: type('rt', (), {'hardware': hw, 'stage': st})()
        sp = [type('s', (), {'id': f'q121235/{i}', 'private': i != 'c', 'runtime': r, 'last_modified': None})()
              for i, r in (('a', rt('zero-a10g', 'RUNNING')), ('b', rt('zero-a10g', 'PAUSED')), ('c', rt('cpu-basic', 'SLEEPING')))]
        가짜api = type('api', (), {'__init__': lambda self, token=None: None, 'list_spaces': lambda self, author=None: sp})
        with patch('huggingface_hub.HfApi', 가짜api):
            out = hf.스페이스상태()
        self.assertEqual((out['ZeroGPU활성'], out['ZeroGPU최대'], len(out['space'])), (1, 10, 3))

    # ── 교차 검수 지적(2026-12-04) ──
    def 대화답(self, 원본값, srt=None):
        def 답(받을곳, api):
            j = 받을곳 / 'out.json'
            j.write_text(json.dumps(원본값), encoding='utf-8')
            return [srt, str(j)]
        return 답

    def 한조각(self, 글='안녕', **덧):
        return {'segments': [{'start': 0, 'end': 1, 'speaker': 'speaker_0', 'text': 글}], **덧}

    def test_폴더를_안_주면_같은_폴더의_다른_자막을_안_덮는다(self):      # GB1 · CB1
        for 이름 in ('가', '나'):
            (self.폴더 / f'{이름}.wav').write_bytes(b'RIFF')
            self.답 = self.대화답(self.한조각(이름))
            hf.화자분리(self.폴더 / f'{이름}.wav')
        for 이름 in ('가', '나'):
            self.assertIn(이름, (self.폴더 / f'{이름}.subtitles-ko.srt').read_text(encoding='utf-8'))
        self.assertFalse((self.폴더 / 'subtitles-ko.srt').exists())

    def test_로컬로_강등되면_있던_화자분리_결과를_안_덮는다(self):       # GB1
        오디오, 자막 = self.폴더 / '대화.wav', self.폴더 / '자막'
        오디오.write_bytes(b'RIFF')
        self.답 = self.대화답(self.한조각('좋은 결과'))
        hf.화자분리(오디오, 자막)
        로컬 = [{'start': 0.0, 'end': 2.0, 'speaker': 'host_shared', 'text': '로컬 글'}]
        err = io.StringIO()
        with patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: 로컬), contextlib.redirect_stderr(err):
            self.hf결과 = ['실패']
            out = hf.화자분리(오디오, 자막)
            self.assertEqual(Path(out['srt']).name, '대화.subtitles-ko.srt')
            self.assertIn('좋은 결과', (자막 / 'subtitles-ko.srt').read_text(encoding='utf-8'))
            self.assertIn('좋은 결과', (자막 / '대화.diarize.json').read_text(encoding='utf-8'))
            self.assertIn('--덮어쓰기', err.getvalue())
            self.hf결과 = ['실패']
            hf.화자분리(오디오, 자막, 덮어쓰기=True)
        self.assertIn('로컬 글', (자막 / 'subtitles-ko.srt').read_text(encoding='utf-8'))

    def test_해상도는_space_선택지로_맞춘다(self):                    # GB2 · GA18 · CA7
        self.답 = lambda 받을곳, api: (받을곳 / 'c.png').write_bytes(b'png') and str(받을곳 / 'c.png')
        a = self.그림('가.png')
        for 준것, 보낸것 in ((4096, 2048), (1500, 2048), (1024, 1024), (512, 1024), (0, 2048)):
            hf.누끼([a], self.폴더 / '누끼', 해상도=준것)
            self.assertEqual(self.불림[-1][2][1:], [보낸것])
            hf.누끼([a], self.폴더 / '누끼', 배경='white', 해상도=준것)
            self.assertEqual(self.불림[-1][2][-1], 보낸것)
            self.assertEqual(len(self.불림[-1][2]), 6)

    def test_등록부의_인자_설명은_보내는_인자_수와_같다(self):          # GA18 · CA7
        목록 = hf.목록읽기()
        self.assertIn('화자라벨표시', 목록[hf.화자분리space]['인자'])
        컷 = 목록[hf.미디어space]['인자'].split('/studio_cut [')[1].split(']')[0]
        self.assertEqual(컷.count(',') + 1, 6)

    def test_묶음_호출에서_출력이_겹치면_번호를_붙인다(self):           # GB3 · GB4 · CB2
        (self.폴더 / 'a').mkdir()
        (self.폴더 / 'b').mkdir()
        그림들 = [self.그림('a/1.png'), self.그림('b/1.png'), self.그림('a/1.jpg')]
        번 = iter(range(99))

        def 답(받을곳, api):
            p = 받을곳 / 'c.png'
            p.write_bytes(f'결과{next(번)}'.encode())
            return str(p)
        self.답 = 답
        for out in (hf.누끼(그림들, self.폴더 / 'o'), hf.업스케일(그림들, self.폴더 / 'o')):
            경로들 = [x['출력'] for x in out['결과']]
            self.assertEqual(len(set(경로들)), 3)
            self.assertEqual(len({Path(x).read_bytes() for x in 경로들}), 3)
            self.assertTrue(경로들[1].endswith('_2.png') and 경로들[2].endswith('_3.png'))
        원래 = self.그림('물건.png')
        다른입력 = self.그림('물건_누끼.png')                          # 다른 입력 파일 자리에도 쓰지 않는다
        전 = 다른입력.read_bytes()
        hf.누끼([원래, 다른입력])
        self.assertEqual(다른입력.read_bytes(), 전)

    def test_빈_세그먼트는_정상이고_조각_없는_답은_실패다(self):          # CB3 · CB8
        오디오 = self.폴더 / '연주.wav'
        오디오.write_bytes(b'RIFF')
        self.답 = self.대화답({'segments': [], 'srt': ''})
        with patch.object(hf, '_로컬자막받아쓰기', side_effect=AssertionError('로컬을 부르면 안 된다')):
            out = hf.화자분리(오디오, self.폴더 / '자막')
        self.assertEqual((out['segments'], out['화자수'], out['로컬로간까닭']), ([], 0, ''))
        self.assertEqual((self.폴더 / '자막' / 'subtitles-ko.srt').read_text(encoding='utf-8'), '')
        self.답 = self.대화답({'error': 'x'})
        with self.assertRaises(RuntimeError):
            hf._space화자분리(오디오, 'ko', 2, 60, self.폴더 / '받음', '')

    def test_메타_srt는_꼴이_맞을_때만_쓴다(self):                     # CB8
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        좋은 = '1\n00:00:00,000 --> 00:00:01,000\n줄바꿈된 안녕\n'
        for srt, 기대 in (('', '안녕'), ('/tmp/x.srt', '안녕'), (None, '안녕'), (좋은, '줄바꿈된 안녕')):
            self.답 = self.대화답(self.한조각(srt=srt))
            with contextlib.redirect_stderr(io.StringIO()):
                글 = Path(hf.화자분리(오디오, self.폴더 / '자막')['srt']).read_text(encoding='utf-8')
            self.assertIn('-->', 글)
            self.assertIn(기대, 글)

    def test_srt풀기는_화자만_떼고_지문은_남긴다(self):                  # GB5 · CB4
        글들 = ['[진행자 1] 안녕', '[SPEAKER_00] 네', '[speaker_0] 예', '[host_left] 음', '[박수]', '[음악] 잔잔하게', '[진행자 2]']
        srt = '\n'.join(f'{i}\n00:00:0{i},000 --> 00:00:0{i},900\n{x}\n' for i, x in enumerate(글들, 1))
        self.assertEqual([(x['speaker'], x['text']) for x in hf.srt풀기(srt)],
                         [('진행자 1', '안녕'), ('SPEAKER_00', '네'), ('speaker_0', '예'), ('host_left', '음'),
                          (None, '[박수]'), (None, '[음악] 잔잔하게'), (None, '[진행자 2]')])

    def test_모듈_읽기가_죽으면_반쪽을_안_남긴다(self):                   # CB5
        (self.폴더 / 'lib').mkdir()
        for 자리 in ('AI누끼.py', 'lib/받아쓰기장치.py', 'lib/시험모듈.py'):
            (self.폴더 / 자리).write_text('값 = 1\nraise ImportError("반쪽")\n', encoding='utf-8')
        with patch.object(hf, '여기', self.폴더), patch.dict(sys.modules):
            for 이름, 읽기 in (('AI누끼', hf._AI누끼모듈), ('받아쓰기장치', hf._받아쓰기장치), ('시험모듈', lambda: hf._lib모듈('시험모듈'))):
                sys.modules.pop(이름, None)
                for _ in range(2):
                    with self.assertRaises(ImportError):
                        읽기()
                self.assertNotIn(이름, sys.modules)

    def test_스페이스상태는_못_읽은_것을_공개로_안_적는다(self):           # GB6 · CB6
        sp = [type('s', (), {'id': 'q121235/a', 'private': None, 'runtime': None, 'last_modified': None})()]

        def 죽음(self, id):
            raise ConnectionError('망')
        가짜api = type('api', (), {'__init__': lambda self, token=None: None, 'list_spaces': lambda self, author=None: sp, 'space_info': 죽음})
        out = io.StringIO()
        with patch('huggingface_hub.HfApi', 가짜api), contextlib.redirect_stdout(out):
            self.assertEqual(hf.스페이스상태()['확인실패'], 1)
            hf.main(['스페이스상태'])
        self.assertIn('미확인', out.getvalue())
        self.assertNotIn('공개 ·', out.getvalue())

    # ── 2차 교차 검수(2026-12-04) ──
    def test_화자분리는_몇_번을_해도_있던_파일을_안_덮는다(self):              # GB11 · GB12
        오디오, 자막 = self.폴더 / '대화.wav', self.폴더 / '자막'
        오디오.write_bytes(b'RIFF')
        로컬 = [{'start': 0.0, 'end': 2.0, 'speaker': 'host_shared', 'text': '로컬'}]
        for 폴더, 이름들 in ((자막, ['subtitles-ko', '대화.subtitles-ko', '대화.subtitles-ko_2', '대화.subtitles-ko_3']),
                          (None, ['대화.subtitles-ko', '대화.subtitles-ko_2', '대화.subtitles-ko_3', '대화.subtitles-ko_4'])):
            나온것 = []
            with patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: 로컬), contextlib.redirect_stderr(io.StringIO()):
                for i, 일 in enumerate(('ok', 'ok', '실패', '실패')):
                    self.hf결과, self.답 = [일], self.대화답(self.한조각(f'글{i}'))
                    나온것.append(hf.화자분리(오디오, 폴더))
            self.assertEqual([Path(x['srt']).stem for x in 나온것], 이름들)
            self.assertEqual(len({x['json'] for x in 나온것}), 4)
            for x, 글 in zip(나온것, ('글0', '글1', '로컬', '로컬')):
                self.assertIn(글, Path(x['srt']).read_text(encoding='utf-8'))
                self.assertIn(글, Path(x['json']).read_text(encoding='utf-8'))
        self.hf결과, self.답 = ['ok'], self.대화답(self.한조각('덮은 글'))
        hf.화자분리(오디오, 자막, 덮어쓰기=True)
        self.assertIn('덮은 글', (자막 / 'subtitles-ko.srt').read_text(encoding='utf-8'))

    def test_링크로_가리킨_입력_자리도_안_덮는다(self):                        # GB13 · GB14
        import subprocess
        진짜, 링크 = self.폴더 / '진짜', self.폴더 / '링크'
        진짜.mkdir()
        if os.name == 'nt':
            subprocess.run(['cmd', '/c', 'mklink', '/J', str(링크), str(진짜)], check=True, capture_output=True)
        else:
            링크.symlink_to(진짜, target_is_directory=True)
        try:
            물건, 다른 = self.그림('진짜/물건.png'), self.그림('진짜/물건_누끼.png')
            전 = 다른.read_bytes()
            self.답 = lambda 받을곳, api: (받을곳 / 'c.png').write_bytes(b'png') and str(받을곳 / 'c.png')
            hf.누끼([물건, 다른], 링크)                 # 출력 폴더가 링크라 글자로만 견주면 다른 자리로 보인다
            self.assertEqual(다른.read_bytes(), 전)
            self.assertTrue((진짜 / '물건_누끼_2.png').exists())
            전번 = len(self.불림)                         # 링크로 가리킨 같은 파일도 한 번만
            hf.누끼([물건, 링크 / '물건.png'], self.폴더 / 'o')
            self.assertEqual(len(self.불림) - 전번, 1)
        finally:
            링크.rmdir() if os.name == 'nt' else 링크.unlink()

    def test_같은_그림을_두_번_주면_한_번만_보낸다(self):                      # GB14
        self.답 = lambda 받을곳, api: (받을곳 / 'c.png').write_bytes(b'png') and str(받을곳 / 'c.png')
        a, b = self.그림('가.png'), self.그림('나.png')
        같은것 = os.path.join(str(self.폴더), '.', '가.png')
        for 일 in (hf.누끼, hf.업스케일):
            self.불림.clear()
            out = 일([a, 같은것, b, str(a)], self.폴더 / 'o')
            self.assertEqual((len(self.불림), [x['파일'] for x in out['결과']], out['코드']), (2, [str(a), str(b)], 0))

    # ── 기본값 전환(2026-12-04) ──
    def 긴대화(self, 수=27):
        return {'segments': [{'start': i, 'end': i + 0.9, 'speaker': 'speaker_0', 'label': '진행자 1', 'text': f'글{i}'} for i in range(수)]}

    def test_영어자막은_시각이_같다(self):
        오디오, 자막 = self.폴더 / '대화.wav', self.폴더 / '자막'
        오디오.write_bytes(b'RIFF')
        묶음들 = []

        def 묻기(질문, **k):
            글들 = json.loads(질문)
            묶음들.append(len(글들))
            return {'답': '```json\n' + json.dumps([f'line {x[1:]}' for x in 글들]) + '\n```', '비용usd': 0.001, '모델': 'm'}
        srt = '\n'.join(f'{i + 1}\n00:00:{i:02d},017 --> 00:00:{i:02d},903\n[진행자 1] 글{i}\n' for i in range(27))
        self.답 = self.대화답({**self.긴대화(), 'srt': srt})
        가짜 = type('m', (), {'묻기': staticmethod(묻기)})
        with patch.object(hf, '_lib모듈', lambda 이름: 가짜), contextlib.redirect_stderr(io.StringIO()):
            out = hf.화자분리(오디오, 자막, 화자라벨표시=True, 영어자막=True)
            둘째 = hf.화자분리(오디오, 자막, 영어자막=True)
            옆 = hf.화자분리(오디오, 영어자막=True)
        self.assertEqual(묶음들[:2], [25, 2])
        self.assertEqual(Path(out['en_srt']), 자막 / 'subtitles-en.srt')
        self.assertEqual(Path(둘째['en_srt']).name, '대화.subtitles-en.srt')       # 있던 영어 자막을 안 덮는다
        self.assertEqual(Path(옆['en_srt']), self.폴더 / '대화.subtitles-en.srt')
        en = Path(out['en_srt']).read_text(encoding='utf-8')
        시각 = lambda 글: [x for x in 글.splitlines() if '-->' in x]
        self.assertEqual(시각(en), 시각(Path(out['srt']).read_text(encoding='utf-8')))
        self.assertIn('[Speaker 1] line 26', en)
        self.assertEqual(out['영어번역'], {'모델': 'm', '줄수': 27, '비용usd': 0.002})
        self.assertIn('영어번역', json.loads(Path(out['json']).read_text(encoding='utf-8')))

    def test_영어자막이_실패해도_한국어는_남고_끝_코드_0(self):
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        for i, 일 in enumerate((추론.추론한도초과('한도'), SystemExit('토큰 없음'), OSError('망'), '["하나"]', '배열 아님', '["a", ""]')):
            def 묻기(*a, **k):
                if isinstance(일, str):
                    return {'답': 일}
                raise 일
            self.답 = self.대화답(self.긴대화(2))
            err = io.StringIO()
            with patch.object(hf, '_lib모듈', lambda 이름: type('m', (), {'묻기': staticmethod(묻기)})), \
                    contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()) as 밖:
                self.assertEqual(hf.main(['화자분리', str(오디오), '--출력폴더', str(self.폴더 / f'o{i}'), '--영어자막', '--json']), 0)
            out = json.loads(밖.getvalue())
            self.assertIn('영어번역오류', out)
            self.assertNotIn('en_srt', out)
            self.assertIn('영어 자막', err.getvalue())
            self.assertIn('글1', Path(out['srt']).read_text(encoding='utf-8'))
            self.assertEqual(list((self.폴더 / f'o{i}').glob('*en*')), [])

    def test_개인경로와_꺼짐이면_화자분리도_번역도_누끼도_안_보낸다(self):
        오디오, 사진 = self.폴더 / '학생_대화.wav', self.그림('유호.png')
        오디오.write_bytes(b'RIFF')
        로컬 = [{'start': 0.0, 'end': 2.0, 'speaker': 'host_shared', 'text': '로컬 글'}]

        def 가짜로컬(입력, 출력, *a):
            Path(출력).write_bytes(b'local')
            return {'엔진': '로컬'}
        with patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: 로컬), patch.object(hf, '_로컬누끼', 가짜로컬), \
                patch.object(hf, '_AI누끼모듈', lambda: type('m', (), {'세션': staticmethod(lambda: 's')})), \
                patch.object(hf, '_lib모듈', side_effect=AssertionError('추론을 부르면 안 된다')), contextlib.redirect_stderr(io.StringIO()):
            out = hf.화자분리(오디오, self.폴더 / 'o', 영어자막=True)
            self.assertIn('PermissionError', out['영어번역오류'])
            self.assertEqual(hf.누끼([사진], self.폴더 / 'o')['코드'], 0)
            보통 = self.폴더 / '대화.wav'
            보통.write_bytes(b'RIFF')
            with patch.dict(os.environ, {'SYNK_HF_DISABLE': 'on'}):
                self.assertEqual(hf.화자분리(보통, self.폴더 / 'o', 영어자막=True)['로컬로간까닭'], 'SYNK_HF_DISABLE')
                hf.누끼([self.그림('물건.png')], self.폴더 / 'o')
                out = hf.업스케일([self.그림('물건.png')], self.폴더 / 'o')
        self.assertEqual((out['코드'], out['결과'][0]['출력'], self.불림), (2, None, []))

    # ── 교차 검수 통합 패치(2026-12-04) ──
    def test_같은_파일을_고객_링크로도_주면_차례와_상관없이_로컬(self):            # core-GA1
        import subprocess
        진짜, 링크 = self.폴더 / '진짜', self.폴더 / '고객'
        진짜.mkdir()
        if os.name == 'nt':
            subprocess.run(['cmd', '/c', 'mklink', '/J', str(링크), str(진짜)], check=True, capture_output=True)
        else:
            링크.symlink_to(진짜, target_is_directory=True)
        로컬 = []

        def 가짜로컬(입력, 출력, *a):
            로컬.append(Path(입력).name)
            Path(출력).write_bytes(b'local')
            return {'엔진': '로컬'}
        try:
            그림 = self.그림('진짜/portrait.png')
            with patch.object(hf, '_로컬누끼', 가짜로컬), contextlib.redirect_stderr(io.StringIO()), \
                    patch.object(hf, '_AI누끼모듈', lambda: type('m', (), {'세션': staticmethod(lambda: 's')})):
                for 차례 in ([그림, 링크 / 'portrait.png'], [링크 / 'portrait.png', 그림]):
                    self.assertEqual(hf.누끼(차례, self.폴더 / 'o')['코드'], 0)
                    self.assertEqual(hf.업스케일(차례, self.폴더 / 'o')['코드'], 2)
            self.assertEqual((self.불림, 로컬), ([], ['portrait.png'] * 2))
        finally:
            링크.rmdir() if os.name == 'nt' else 링크.unlink()

    def test_업스케일은_개인_경로를_안_보낸다(self):
        self.답 = lambda 받을곳, api: (받을곳 / 'c.png').write_bytes(b'png') and str(받을곳 / 'c.png')
        유호, 물건 = self.그림('유호.png'), self.그림('물건.png')
        out = hf.업스케일([유호, 물건], self.폴더 / 'o')
        self.assertEqual((out['코드'], len(self.불림)), (2, 1))
        self.assertEqual(out['결과'][0]['엔진'], '안 함: 실존 인물 · 학생 · 고객 경로는 밖으로 보내지 않는다')
        self.assertIsNone(out['결과'][0]['출력'])
        self.assertTrue(out['결과'][1]['출력'])

    def test_언어_auto는_로컬에_None으로(self):                                # core-GA4
        오디오, 받은 = self.폴더 / '학생.wav', []
        오디오.write_bytes(b'RIFF')
        조각 = type('s', (), {'start': 0.0, 'end': 1.0, 'text': '글'})
        모델 = type('m', (), {'transcribe': lambda self, f, language=None, beam_size=5: 받은.append(language) or ([조각], None)})()
        장치 = type('d', (), {'모델열기': staticmethod(lambda *a, **k: (모델, 'CPU')), '놓기': staticmethod(lambda: None)})
        with patch.object(hf, '_받아쓰기장치', lambda: 장치), contextlib.redirect_stderr(io.StringIO()), \
                contextlib.redirect_stdout(io.StringIO()):
            for 언어 in ('auto', 'AUTO', '', 'ko'):
                self.assertEqual(hf.main(['화자분리', str(오디오), '--출력폴더', str(self.폴더 / f'o{언어}'), '--언어', 언어]), 0)
        self.assertEqual((받은, self.불림), ([None, None, None, 'ko'], []))

    def 추론답(self, 답):
        def 묻기(질문, **k):
            if isinstance(답, BaseException):
                raise 답
            return {'답': json.dumps([답] * len(json.loads(질문))), '비용usd': 0.0, '모델': 'm'}
        return patch.object(hf, '_lib모듈', lambda 이름: type('m', (), {'묻기': staticmethod(묻기)}))

    def test_덮어쓰기인데_번역을_못_하면_옛_영어_자막을_지운다(self):              # core-GA3
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        로컬 = patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: [{'start': 0, 'end': 1, 'speaker': 'x', 'text': '글'}])
        for 자막, 이름 in ((self.폴더 / '자막', 'subtitles-en.srt'), (None, '대화.subtitles-en.srt')):
            en = (자막 or self.폴더) / 이름
            for 답, 조각, 덧 in ((OSError('망'), self.한조각(), {}), ('x', {'segments': []}, {}), ('x', self.한조각(), {'로컬만': True})):
                en.parent.mkdir(exist_ok=True)
                en.write_text('옛 영어', encoding='utf-8')
                self.답 = self.대화답(조각)
                with self.추론답(답), 로컬, contextlib.redirect_stderr(io.StringIO()):
                    out = hf.화자분리(오디오, 자막, 덮어쓰기=True, 영어자막=True, **덧)
                self.assertFalse(en.exists())
                self.assertTrue(Path(out['srt']).exists())
            en.write_text('옛 영어', encoding='utf-8')
            self.답 = self.대화답(self.한조각())
            with self.추론답(OSError('망')), contextlib.redirect_stderr(io.StringIO()):
                hf.화자분리(오디오, 자막, 영어자막=True)                             # 덮어쓰기가 아니면 그대로
                self.assertEqual(en.read_text(encoding='utf-8'), '옛 영어')
            with self.추론답('new'), contextlib.redirect_stderr(io.StringIO()):
                hf.화자분리(오디오, 자막, 덮어쓰기=True, 영어자막=True)
                self.assertIn('new', en.read_text(encoding='utf-8'))
                hf.화자분리(오디오, 자막, 언어='en', 덮어쓰기=True, 영어자막=True)      # 영어 소리의 원문 자막은 지우지 않는다
                self.assertIn('안녕', en.read_text(encoding='utf-8'))

    def test_로컬만이면_영어자막도_밖으로_안_보낸다(self):
        오디오 = self.폴더 / '대화.wav'
        오디오.write_bytes(b'RIFF')
        로컬 = [{'start': 0.0, 'end': 2.0, 'speaker': 'host_shared', 'text': '로컬 글'}]
        with patch.object(hf, '_로컬자막받아쓰기', lambda *a, **k: 로컬), contextlib.redirect_stderr(io.StringIO()), \
                patch.object(hf, '_lib모듈', side_effect=AssertionError('추론을 부르면 안 된다')):
            out = hf.화자분리(오디오, self.폴더 / 'o', 로컬만=True, 영어자막=True)
        self.assertEqual(out['영어번역오류'], '--로컬만에서는 외부 번역을 보내지 않는다')
        self.assertEqual(json.loads(Path(out['json']).read_text(encoding='utf-8'))['영어번역오류'], out['영어번역오류'])
        self.assertNotIn('en_srt', out)

    def test_있는지_본_뒤_남이_먼저_만들어도_안_덮는다(self):                     # core-GA2
        오디오, 자막 = self.폴더 / '대화.wav', self.폴더 / '자막'
        오디오.write_bytes(b'RIFF')
        자막.mkdir()
        남것 = ['subtitles-ko.srt', '대화.subtitles-ko.srt', '대화.diarize.json', 'subtitles-en.srt', '대화.subtitles-en.srt']
        for 이름 in 남것:
            (자막 / 이름).write_text('남의 것', encoding='utf-8')
        self.답 = self.대화답(self.한조각())
        with patch.object(hf.os.path, 'lexists', lambda p: False), self.추론답('mine'), contextlib.redirect_stderr(io.StringIO()):
            out = hf.화자분리(오디오, 자막, 영어자막=True)                           # 확인할 때는 없던 것으로 보인다
        self.assertEqual([Path(out[k]).name for k in ('srt', 'json', 'en_srt')],
                         ['대화.subtitles-ko_2.srt', '대화.diarize_2.json', '대화.subtitles-en_2.srt'])
        for 이름 in 남것:
            self.assertEqual((자막 / 이름).read_text(encoding='utf-8'), '남의 것')
        self.assertIn('mine', Path(out['en_srt']).read_text(encoding='utf-8'))

    def test_고유열기쓰기는_여럿이_겨뤄도_하나씩(self):
        import threading
        나온것 = []
        일꾼들 = [threading.Thread(target=lambda i=i: 나온것.append((hf._고유열기쓰기(self.폴더, '자막', '.srt', f'{i}\n'), i))) for i in range(12)]
        for x in 일꾼들:
            x.start()
        for x in 일꾼들:
            x.join()
        self.assertEqual({p.name for p, _ in 나온것}, {'자막.srt', *(f'자막_{n}.srt' for n in range(2, 13))})
        for p, i in 나온것:
            self.assertEqual(p.read_bytes(), f'{i}{os.linesep}'.encode())

    def test_개인자료_낱말은_노래검수와_같다(self):
        self.assertEqual(hf.개인자료낱말, 노래.PRIVATE_WORDS)

    def test_추론_보관_명령은_그_도구로_넘긴다(self):
        with patch.object(추론, 'main', lambda argv: 7), patch.object(보관, 'main', lambda argv: 8), \
                patch.dict(sys.modules, {'허깅페이스추론': 추론, '허깅페이스보관': 보관}):
            self.assertEqual(hf.main(['추론', '상태']), 7)
            self.assertEqual(hf.main(['보관', '목록', '--저장소', 'loras']), 8)


class 비공개확인시험(unittest.TestCase):                                # CB9
    def test_true만_비공개로_보고_매번_다시_본다(self):                      # GB2
        불림 = []

        def 정보(self, space):
            불림.append(space)
            if space == 'q/죽음':
                raise ConnectionError('망')
            return type('i', (), {'private': {'q/비공개': True, 'q/공개': False}.get(space)})()
        가짜api = type('api', (), {'__init__': lambda self, token=None: None, 'space_info': 정보})
        with patch('huggingface_hub.HfApi', 가짜api), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual([hf._space비공개인가(x, 't') for x in ('q/비공개', 'q/비공개', 'q/공개', 'q/모름', 'q/죽음')],
                             [True, True, False, False, False])
        self.assertEqual(불림.count('q/비공개'), 2)


class AI누끼시험(unittest.TestCase):                                  # CA12
    def test_해상도는_선택지로_결과는_크기로(self):
        from PIL import Image
        누 = _모듈('AI누끼시험판', REPO / 'tools' / 'AI누끼.py')
        받은 = []

        class 가짜hf:
            개인경로인가 = staticmethod(hf.개인경로인가)

            @staticmethod
            def _누끼space한장(입력, 출력, 해상도=2048, 메모=''):
                받은.append(해상도)
                Image.new('RGBA', (3000, 1500), (9, 9, 9, 255)).save(출력)
        with tempfile.TemporaryDirectory() as d, patch.object(누, '_허깅페이스모듈', lambda: 가짜hf):
            출력 = str(Path(d) / 'o.png')
            for 긴변, 해상도, 크기 in ((4096, 2048, (3000, 1500)), (1500, 2048, (1500, 750)), (800, 1024, (800, 400)), (0, 2048, (3000, 1500))):
                self.assertEqual(누.허깅페이스로걷기('x.png', 출력, 긴변).size, 크기)
                self.assertEqual(받은[-1], 해상도)
                with Image.open(출력) as im:
                    self.assertEqual(im.size, 크기)


class AI누끼기본값시험(unittest.TestCase):
    def setUp(self):
        from PIL import Image
        self.Image = Image
        self.누 = 누 = _모듈('AI누끼기본판', REPO / 'tools' / 'AI누끼.py')
        self.temp = tempfile.TemporaryDirectory()
        self.폴더 = Path(self.temp.name)
        self.보냄, self.로컬, self.실패, self.크기 = [], [], None, None
        시험 = self

        class 가짜hf:
            개인경로인가 = staticmethod(hf.개인경로인가)

            @staticmethod
            def _누끼space한장(입력, 출력, 해상도=2048, 메모=''):
                시험.보냄.append(입력)
                if 시험.실패:
                    raise 시험.실패
                with Image.open(입력) as im:
                    크기 = 시험.크기 or im.size
                Image.new('RGBA', 크기, (1, 2, 3, 255)).save(출력)

        def 로컬걷기(im, 세션값, 긴변=0):
            시험.로컬.append((im.size, 세션값))
            return Image.new('RGBA', im.size, (9, 9, 9, 255))
        self.p = [patch.object(누, '_허깅페이스모듈', lambda: 가짜hf), patch.object(누, '로컬걷기', 로컬걷기),
                  patch.object(누, '세션', lambda: '새세션'), patch.dict(os.environ, {'SYNK_HF_DISABLE': ''}),
                  patch.object(sys, 'argv', ['x']), contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO())]
        for p in self.p:
            p.__enter__()
        self.원본 = self.폴더 / '물건.png'
        Image.new('RGB', (40, 30), (5, 5, 5)).save(self.원본)

    def tearDown(self):
        for p in reversed(self.p):
            p.__exit__(None, None, None)
        self.temp.cleanup()

    def 명령(self, *덧, 원본=None):
        self.보냄.clear()
        self.로컬.clear()
        with patch.object(sys, 'argv', ['AI누끼.py', str(원본 or self.원본), *덧]):
            self.누.main()
        return len(self.보냄), len(self.로컬)

    def test_명령줄은_기본이_space_실패면_로컬(self):
        self.assertEqual(self.명령(), (1, 0))
        self.assertEqual(self.명령('--허깅페이스'), (1, 0))
        self.assertEqual(self.명령('--로컬만'), (0, 1))
        self.assertEqual(self.명령('--로컬만', '--허깅페이스'), (0, 1))
        for 값 in ('1', 'true', 'YES', 'on'):
            with patch.dict(os.environ, {'SYNK_HF_DISABLE': 값}):
                self.assertEqual(self.명령(), (0, 1))
        for 오류 in (hf.한도모자람('몫'), SystemExit('로그인 없음'), RuntimeError('x')):
            self.실패 = 오류
            self.assertEqual(self.명령(), (1, 1))
        self.실패 = None
        유호 = self.폴더 / '유호.png'
        self.Image.new('RGB', (4, 4)).save(유호)
        self.assertEqual(self.명령(원본=유호), (0, 1))

    def test_걷기는_기본이_space_실패면_로컬(self):
        im = self.Image.open(self.원본)
        self.addCleanup(im.close)
        im.load()
        out = self.누.걷기(im)
        self.assertEqual((out.mode, out.size, len(self.보냄), self.로컬), ('RGBA', (40, 30), 1, []))
        self.assertEqual(self.누.걷기(im, 's', 20).size, (20, 15))
        self.assertEqual(im.size, (40, 30))                      # 넘긴 그림은 그대로
        self.누.걷기(im, 's', 허깅페이스=False)
        with patch.dict(os.environ, {'SYNK_HF_DISABLE': '1'}):
            self.누.걷기(im)
        self.assertEqual((len(self.보냄), self.로컬), (2, [((40, 30), 's'), ((40, 30), '새세션')]))
        self.크기 = (7, 7)                                         # 크기가 다른 답은 쓰지 않는다
        self.assertEqual(self.누.걷기(im, 's').size, (40, 30))
        self.크기, self.실패 = None, hf.한도모자람('몫')
        전 = len(self.보냄)
        for _ in range(4):
            self.누.걷기(im, 's')
        self.assertEqual(len(self.보냄) - 전, 2)                    # 두 번 잇달아 실패하면 더 안 부른다

    def test_걷기는_개인_그림을_안_보낸다(self):
        유호 = self.폴더 / '유호.png'
        self.Image.new('RGB', (4, 4)).save(유호)
        with self.Image.open(유호) as im:
            for _ in range(3):
                self.누.걷기(im, 's')
        with patch.object(sys, 'argv', ['도구.py', '학생/사진.png']):
            self.누.걷기(self.Image.new('RGB', (4, 4)), 's', 허깅페이스=True)
        self.assertEqual((self.보냄, len(self.로컬)), ([], 4))
        self.누.걷기(self.Image.new('RGB', (4, 4)), 's', 허깅페이스=True)             # 일부러 안 보낸 것은 실패로 안 센다
        self.assertEqual(len(self.보냄), 1)

    def test_경로를_모르는_그림은_기본이_로컬(self):                          # new-GA1 · CA1
        유호 = self.폴더 / '유호.png'
        self.Image.new('RGB', (4, 4)).save(유호)
        with self.Image.open(유호) as im:
            self.누.걷기(im.convert('RGB'), 's')
            self.누.걷기(im.crop((0, 0, 2, 2)), 's')
            self.누.걷기(im.convert('RGB'), 's', 원본경로=유호)
            self.누.걷기(im.convert('RGB'), 's', 허깅페이스=True, 원본경로=유호)
            self.누.걷기(im, 's', 원본경로=self.원본)                          # 둘 중 하나라도 개인 경로면 막는다
        with self.Image.open(self.원본) as im:
            self.누.걷기(im.convert('RGB'), 's')
            self.누.걷기(im.convert('RGB'), 's', 원본경로=self.폴더 / '없음.png')
            self.assertEqual((self.보냄, len(self.로컬)), ([], 7))
            self.누.걷기(im.convert('RGB'), 's', 원본경로=self.원본)
            self.누.걷기(im.convert('RGB'), 's', 허깅페이스=True)
        self.assertEqual((len(self.보냄), len(self.로컬)), (2, 7))

    def test_임시_폴더나_png_저장이_죽어도_로컬(self):                          # new-GA7
        with self.Image.open(self.원본) as im:
            for 오류 in (OSError(28, '가득 참'), PermissionError('권한'), SystemExit('x')):
                with patch.object(self.누.tempfile, 'TemporaryDirectory', side_effect=오류):
                    self.assertEqual(self.누.걷기(im, 's').size, (40, 30))
            with patch.object(self.Image.Image, 'save', side_effect=OSError(28, '가득 참')):
                self.assertEqual(self.누.걷기(im, 's').size, (40, 30))
            self.assertEqual((self.보냄, len(self.로컬)), ([], 4))
            with patch.object(self.누.tempfile, 'TemporaryDirectory', side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
                self.누.걷기(im, 's')

    def test_로컬누끼는_로컬걷기만_불러_되돌지_않는다(self):
        with patch.object(hf, '_AI누끼모듈', lambda: self.누), patch.object(self.누, '걷기', side_effect=AssertionError('되돌았다')):
            self.assertIn('로컬', hf._로컬누끼(self.원본, self.폴더 / 'o.png')['엔진'])
        self.assertEqual((self.보냄, len(self.로컬)), ([], 1))


class 보컬분리앱시험(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.앱 = _모듈('synk_audio_diarize_app', REPO / 'tools' / 'hf-spaces' / 'synk-audio-diarize' / 'app.py')
        cls.np = cls.앱.np

    def 나누기(self, 소리, 수=None):
        길이들 = []

        def run(조각):
            길이들.append(조각.shape)
            return self.np.stack([조각, 조각 * 0.5])
        return self.앱.separate_chunks(소리, run, sr=100), 길이들

    def test_이은_자리가_튀지_않고_길이가_같다(self):
        np = self.np
        for n in (1, 99, 999, 1000, 1001, 1900, 1901, 2345, 2800, 2801):      # 조각 1000 · 겹침 100
            소리 = np.random.default_rng(n).normal(0, 0.2, (2, n)).astype('float32')
            out, 길이들 = self.나누기(소리)
            self.assertEqual(out.shape, (2, 2, n))
            np.testing.assert_allclose(out[0], 소리, atol=1e-5)
            self.assertEqual(set(길이들), {(2, 1000)})
            self.assertEqual(len(길이들), 1 if n <= 1000 else 1 + -(-(n - 1000) // 900))

    def test_무음과_일정한_신호와_좌우_반대(self):
        np = self.np
        for 값 in (np.zeros((2, 2500)), np.full((2, 2500), 0.25), np.array([[0.3], [-0.3]]) * np.sin(np.arange(2500))):
            out, _ = self.나누기(값.astype('float32'))
            self.assertTrue(np.isfinite(out).all())
            np.testing.assert_allclose(out[0], 값, atol=1e-5)

    def test_겹친_곳은_선형으로_섞인다(self):
        np, 번 = self.np, iter(range(9))
        소리 = np.tile(np.array([1.0, -1.0], 'float32'), (2, 950))           # 평균 0 · 표준편차 1
        out = self.앱.separate_chunks(소리, lambda c: np.full((1, 2, 1000), next(번), 'float32'), sr=100)[0, 0]
        np.testing.assert_allclose(out[:900], 0, atol=1e-6)
        np.testing.assert_allclose(out[900:1000], np.arange(1, 101) / 101, atol=1e-5)
        np.testing.assert_allclose(out[1000:], 1, atol=1e-6)

    def test_잘못된_모양은_막는다(self):
        np = self.np
        for 소리 in (np.zeros((2, 0)), np.zeros(5), np.zeros((1, 5))):
            with self.assertRaises(ValueError):
                self.나누기(소리)
        with self.assertRaises(ValueError):
            self.앱.separate_chunks(np.zeros((2, 5)), lambda c: c, sr=100)

    def test_예상_시간은_도구와_같다(self):
        for 길이 in (None, 10.0, 43.0, 100.0, 333.3, 600.0):
            with patch.object(self.앱, 'probe_duration_sec', lambda p: 길이):
                self.assertEqual(self.앱._calc_sep_duration('a.wav', None), hf.떼기예상초(길이))
        self.assertEqual(self.앱._calc_sep_duration(None), 120)
        self.assertEqual(self.앱.MAX_SEP_SEC, hf.비공개떼기최대초)

    def test_푼_소리는_스테레오이고_긴_곡은_막는다(self):
        import shutil
        import wave
        if not shutil.which('ffmpeg'):
            self.skipTest('ffmpeg 없음')
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'a.wav'
            with wave.open(str(p), 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050)
                w.writeframes(b'\x00\x10' * 22050 * 3)
            소리 = self.앱.decode_stereo_audio(str(p))
            self.assertEqual((소리.shape[0], 소리.dtype.name), (2, 'float32'))
            self.assertAlmostEqual(소리.shape[1] / 44100, 3, places=1)
            with self.assertRaises(ValueError):
                self.앱.decode_stereo_audio(str(p), max_sec=1)


# ── 허깅페이스추론.py ─────────────────────────────────────────────────────

분류사례 = [      # (모델 답, 후보, 골라야 할 것)
    ('```json\n{"분류": "비정상", "까닭": "정상 아님"}\n```', ['정상', '비정상'], '비정상'),
    ('답은 {"분류": "품질", "까닭": "가격 {아님}"} 입니다', ['가격', '품질'], '품질'),
    ('생각 {중} {"분류": "품질"}', ['가격', '품질'], '품질'),
    ('비정상', ['정상', '비정상'], '비정상'),
    ('비정상입니다', ['정상', '비정상'], None),
    ('분류: 품질\n까닭: 가격 이야기가 아니다', ['가격', '품질'], '품질'),
    ('{"분류": "품질", "까닭": "가격 말고', ['가격', '품질'], '품질'),
    ('{\n "분류": "품질",\n "까닭": "가격 말고', ['가격', '품질'], '품질'),
    ('가격 문의', ['가격', '가격 문의'], '가격 문의'),
    ('분류는 가격 또는 품질', ['가격', '품질'], None),
    ('"광고"', ['광고', '일상'], '광고'),
    ('{"분류": "딴것", "까닭": "광고"}', ['광고', '일상'], None),
    ('C++ (언어)', ['C', 'C++ (언어)'], 'C++ (언어)'),
    ('{"분류": 0}', ['0', '1'], '0'),                                      # GA17 · GB16
    ('{"분류": null}', ['0', 'None', 'null'], None),
    ('{"분류": true}', ['true', 'True'], 'true'),
    ('환불 요청 처리 상태', ['환불 요청', '요청 처리 상태'], None),
    ('분류는 환불 요청', ['환불 요청', '요청 처리 상태'], '환불 요청'),
]


class 추론시험(unittest.TestCase):
    가짜토큰 = 'hf_SECRETtoken1234567890abcdef'

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'SYNK_HF_STATE': self.temp.name, 'HF_TOKEN': self.가짜토큰})
        self.env.start()
        os.environ.pop('SYNK_HF_INFER_MONTHLY_CAP_USD', None)
        self.요청 = []
        self.답들 = []

        def 가짜http(방법, url, 토큰, 본문=None, 시간초=180):
            self.요청.append((방법, url, 토큰, 본문))
            return self.답들.pop(0) if self.답들 else (200, self.정상답())

        self.p = patch.object(추론, '_http요청', 가짜http)
        self.p.start()

    def tearDown(self):
        self.p.stop()
        self.env.stop()
        self.temp.cleanup()

    @staticmethod
    def 정상답(cost=None, 입=1000, 출=500, 글='답이다'):
        사용 = {'prompt_tokens': 입, 'completion_tokens': 출}
        if cost is not None:
            사용['cost'] = cost
        return {'model': 'google/gemma-4-26B-A4B-it', 'choices': [{'message': {'content': 글}}], 'usage': 사용}

    def 장부(self):
        p = Path(self.temp.name) / '추론장부.jsonl'
        return [json.loads(x) for x in p.read_text(encoding='utf-8').splitlines()] if p.exists() else []

    def test_usage_cost를_그대로_장부에(self):
        self.답들 = [(200, self.정상답(cost=0.0123))]
        out = 추론.묻기('안녕', 메모='시험')
        self.assertEqual((out['답'], out['비용usd'], out['비용출처']), ('답이다', 0.0123, 'api'))
        줄 = self.장부()[-1]
        self.assertEqual(list(줄), ['때', '월', '모델', '입력토큰', '출력토큰', '비용usd', '비용출처', '왕복초', '메모', '결과'])
        self.assertEqual((줄['비용usd'], 줄['비용출처'], 줄['메모'], 줄['결과'], 줄['모델']),
                         (0.0123, 'api', '시험', '됨', 'google/gemma-4-26B-A4B-it'))
        self.assertTrue(줄['때'].endswith('+09:00'))
        self.assertEqual(self.요청[0][3]['model'], 'google/gemma-4-26B-A4B-it')

    def test_cost가_없으면_단가표로_추정(self):
        self.답들 = [(200, self.정상답(입=1_000_000, 출=1_000_000))]
        out = 추론.묻기('x', 모델='고품질')
        self.assertEqual((out['비용usd'], out['비용출처']), (1.114, '추정'))
        self.assertEqual(self.요청[0][3]['model'], 'Qwen/Qwen3.6-35B-A3B')
        self.assertEqual(추론.비용셈('누군가/모르는', 1_000_000, 0)[0], 0.5)

    def test_월_상한에_닿으면_부르지_않는다(self):
        with open(Path(self.temp.name) / '추론장부.jsonl', 'w', encoding='utf-8') as f:
            f.write(json.dumps({'때': 'x', '월': 추론._이번달(), '비용usd': 1.80}) + '\n')
            f.write(json.dumps({'때': 'x', '월': '2000-01', '비용usd': 9.0}) + '\n')   # 다른 달은 안 센다
        self.assertEqual(추론.상태()['누적usd'], 1.8)
        with self.assertRaises(추론.추론한도초과):
            추론.묻기('x')
        self.assertEqual(self.요청, [])
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(추론.main(['묻기', 'x']), 2)

    def test_최악_비용이_넘칠_것_같아도_막는다(self):
        with open(Path(self.temp.name) / '추론장부.jsonl', 'w', encoding='utf-8') as f:
            f.write(json.dumps({'월': 추론._이번달(), '비용usd': 1.7999}) + '\n')
        with self.assertRaises(추론.추론한도초과):
            추론.묻기('x', 모델='고품질', 최대토큰=4096)
        self.assertEqual(self.요청, [])

    def test_상한은_환경으로_낮추되_2달러_위로는_못_올린다(self):
        with patch.dict(os.environ, {'SYNK_HF_INFER_MONTHLY_CAP_USD': '0.5'}):
            self.assertEqual(추론.월상한읽기(), 0.5)
        with patch.dict(os.environ, {'SYNK_HF_INFER_MONTHLY_CAP_USD': '50'}):
            self.assertEqual(추론.월상한읽기(), 2.0)
        with patch.dict(os.environ, {'SYNK_HF_INFER_MONTHLY_CAP_USD': '글자'}):
            self.assertEqual(추론.월상한읽기(), 1.8)

    def test_402면_멈추고_풀기_확인으로_푼다(self):
        self.답들 = [(402, {'error': 'payment required'})]
        with self.assertRaises(추론.추론멈춤):
            추론.묻기('x')
        self.assertTrue((Path(self.temp.name) / '추론멈춤.json').exists())
        self.assertEqual(self.장부()[-1]['결과'], '402 멈춤')
        with self.assertRaises(추론.추론멈춤):      # 다시 불러도 망에 나가지 않는다
            추론.묻기('x')
        self.assertEqual(len(self.요청), 1)
        with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(추론.main(['묻기', 'x']), 3)
            self.assertEqual(추론.main(['풀기']), 2)
            self.assertTrue(추론.상태()['멈춤'])
            self.assertEqual(추론.main(['풀기', '--확인']), 0)
        self.assertFalse(추론.상태()['멈춤'])
        추론.묻기('x')
        self.assertEqual(len(self.요청), 2)

    def test_토큰은_어디에도_찍히지_않는다(self):
        self.답들 = [(500, f'echo Bearer {self.가짜토큰}'), (200, self.정상답(cost=0.001))]
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            self.assertEqual(추론.main(['묻기', 'x']), 1)
            self.assertEqual(추론.main(['묻기', 'x', '--json']), 0)
            추론.main(['상태', '--json'])
        모두 = out.getvalue() + err.getvalue() + (Path(self.temp.name) / '추론장부.jsonl').read_text(encoding='utf-8')
        self.assertNotIn(self.가짜토큰, 모두)
        self.assertNotIn('SECRETtoken', 모두)
        self.assertEqual(self.요청[0][2], self.가짜토큰)   # 헤더로는 보낸다

    def test_분류는_후보_밖_답을_버린다(self):
        self.답들 = [(200, self.정상답(글='{"분류": "광고", "까닭": "x"}')), (200, self.정상답(글='{"분류": "딴것"}'))]
        self.assertEqual(추론.분류하기('글', ['광고', '일상'])['분류'], '광고')
        self.assertIsNone(추론.분류하기('글', ['광고', '일상'])['분류'])
        self.assertEqual(self.요청[0][3]['response_format'], {'type': 'json_object'})

    # ── 교차 검수 지적(2026-12-04) ──
    def 쓰기(self, 이름, 글):
        (Path(self.temp.name) / 이름).write_text(글, encoding='utf-8')

    def test_등록_안_된_모델과_provider_지정은_막는다(self):              # CA2 · GA7
        for 모델 in ('누군가/모르는', 'google/gemma-4-26B-A4B-it:fireworks-ai', '빠름:cerebras', 'constructor'):
            with self.assertRaises(추론.추론모델미등록):
                추론.묻기('x', 모델=모델)
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(추론.main(['묻기', 'x', '--모델', 모델]), 2)
        self.assertEqual(self.요청, [])
        self.assertTrue(issubclass(추론.추론모델미등록, ValueError))
        추론.묻기('x', 모델='openai/gpt-oss-120b')
        self.assertTrue(set(추론.프리셋.values()) <= set(추론.단가표))

    def test_zerogpu_넘침이면_추론도_막는다(self):                       # GA6
        self.쓰기('멈춤.json', '{}')
        with self.assertRaisesRegex(추론.추론멈춤, '결제 화면'):
            추론.묻기('x')
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(추론.main(['풀기', '--확인']), 2)          # 이 멈춤은 허깅페이스.py가 푼다
        (Path(self.temp.name) / '멈춤.json').unlink()
        달 = 추론._이번달()
        self.쓰기('사용기록.jsonl', json.dumps({'때': '2000-01-01T00:00:00+09:00', '넘친초': 9}) + '\n')
        추론.묻기('x')                                                # 지난달 넘침은 안 본다
        줄 = json.dumps({'때': f'{달}-01T00:00:01+09:00', '넘친초': 3.5}) + '\n'
        self.쓰기('사용기록.jsonl', 줄)
        with self.assertRaisesRegex(추론.추론멈춤, '결제 화면'):
            추론.묻기('x')
        self.assertTrue(추론.상태()['멈춤'])
        self.assertTrue(추론.풀기(확인=True, 남은잔액=1.0)['풀었다'])
        추론.묻기('x')
        self.쓰기('사용기록.jsonl', 줄 + json.dumps({'때': f'{달}-01T00:00:02+09:00', '넘친초': 1}) + '\n')
        with self.assertRaises(추론.추론멈춤):                           # 확인한 뒤 새로 넘치면 다시 막는다
            추론.묻기('x')
        self.assertEqual(len(self.요청), 2)

    def test_과금됐을_수_있는_실패는_최악_비용으로(self):                   # CA3 · GA8
        최악 = round(추론._최악비용('google/gemma-4-26B-A4B-it', [{'content': 'x'}], 1024), 8)
        for 답, 비용 in (((500, 'x'), 최악), ((504, ''), 최악), ((200, '깨진 글'), 최악), ((429, 'x'), 0.0), ((401, 'x'), 0.0)):
            self.답들 = [답]
            with self.assertRaises(추론.추론오류):
                추론.묻기('x')
            self.assertEqual(self.장부()[-1]['비용usd'], 비용, 답)
        self.assertEqual(self.장부()[0]['비용출처'], '보수추정')
        for 오류, 잡힘 in ((TimeoutError('늦음'), 추론.추론오류), (KeyboardInterrupt(), KeyboardInterrupt)):
            with patch.object(추론, '_http요청', side_effect=오류), self.assertRaises(잡힘):
                추론.묻기('x')
            self.assertEqual((self.장부()[-1]['비용usd'], self.장부()[-1]['비용출처']), (최악, '보수추정'))

    def test_usage가_없으면_글_길이로_어림한다(self):                      # CA3 · GA8
        for 사용 in (None, {}, {'prompt_tokens': 0, 'completion_tokens': 0}, {'prompt_tokens': 'x'}, []):
            답 = self.정상답(글='나' * 100)
            답['usage'] = 사용
            self.답들 = [(200, 답)]
            out = 추론.묻기('가' * 1000)
            self.assertEqual((out['입력토큰'], out['출력토큰'], out['비용출처']), (1000, 100, '보수추정'))     # GB8 · CB4
            self.assertEqual(out['비용usd'], 0.00021)

    def test_402는_장부보다_멈춤이_먼저다(self):                         # GA11
        self.답들 = [(402, 'x')]
        with patch.object(추론, '_장부쓰기', side_effect=PermissionError('잠김')), self.assertRaises(추론.추론멈춤):
            추론.묻기('x')
        self.assertTrue((Path(self.temp.name) / '추론멈춤.json').exists())

    def test_못_읽거나_깨진_상태면_부르지_않는다(self):                     # GA10
        for 글 in ('{깨짐', 'null', '[]', ''):
            self.쓰기('추론멈춤.json', 글)
            with self.assertRaises(추론.추론멈춤):
                추론.묻기('x')
        self.assertTrue(추론.풀기(확인=True)['풀었다'])
        for 이름 in ('추론멈춤.json', '추론장부.jsonl', '사용기록.jsonl'):      # 폴더를 글로 읽으면 권한 · 입출력 오류다
            (Path(self.temp.name) / 이름).mkdir()
            with self.assertRaises(OSError):
                추론.묻기('x')
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(추론.main(['묻기', 'x']), 1)
            (Path(self.temp.name) / 이름).rmdir()
        self.assertEqual(self.요청, [])

    def test_줄구분자가_든_메모도_한_줄로_센다(self):                      # GA12
        메모 = '가\u2028나\u2029다\x85라'
        self.답들 = [(200, self.정상답(cost=0.25))]
        추론.묻기('x', 메모=메모)
        글 = (Path(self.temp.name) / '추론장부.jsonl').read_text(encoding='utf-8')
        self.assertNotIn('\u2028', 글)
        self.assertNotIn('\u2029', 글)
        self.assertEqual(추론._장부읽기()[0]['메모'], 메모)
        self.쓰기('추론장부.jsonl', json.dumps({'월': 추론._이번달(), '비용usd': 0.5, '메모': 메모}, ensure_ascii=False) + '\n')
        self.assertEqual(추론.상태()['누적usd'], 0.5)                   # 옛 장부의 날 글자도 끊지 않는다

    def test_새로_잡힌_잠금은_치우지_않는다(self):                         # CA5 · GA9
        자물쇠 = Path(self.temp.name) / '추론.lock'
        추론._낡은잠금치우기(자물쇠)                                     # 남이 이미 치웠으면 그냥 지나간다
        자물쇠.write_text('new')                                       # 낡음을 본 뒤 남이 새로 잡은 때
        추론._낡은잠금치우기(자물쇠)
        self.assertEqual(자물쇠.read_text(), 'new')
        자물쇠.unlink()
        with 추론._잠금():
            자물쇠.write_text('other')
        self.assertTrue(자물쇠.exists())                                # 내 것이 아니면 풀 때도 지우지 않는다
        self.assertEqual([x.name for x in Path(self.temp.name).glob('*.stale.*')], [])

    def test_잠금은_여럿이_겨뤄도_하나씩(self):                            # CA5 · GA9
        import threading
        자물쇠 = Path(self.temp.name) / '추론.lock'
        자물쇠.write_text('')
        os.utime(자물쇠, (time.time() - 120,) * 2)
        안, 최대, 끝남 = [], [], []

        def 일():
            with 추론._잠금(30):
                안.append(1)
                최대.append(len(안))
                time.sleep(0.02)
                안.pop()
            끝남.append(1)
        일꾼들 = [threading.Thread(target=일) for _ in range(8)]
        for x in 일꾼들:
            x.start()
        for x in 일꾼들:
            x.join()
        self.assertEqual((max(최대), len(끝남)), (1, 8))

    def test_빈_답은_비용을_적고_실패한다(self):                           # GA21
        for 글 in (None, '', '  \n'):
            self.답들 = [(200, self.정상답(cost=0.002, 글=글))]
            with self.assertRaises(추론.추론오류):
                추론.묻기('x')
            self.assertEqual((self.장부()[-1]['결과'], self.장부()[-1]['비용usd']), ('실패: 빈응답', 0.002))
        self.답들 = [(200, self.정상답(글=None))]
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(추론.main(['묻기', 'x']), 1)

    def test_분류고르기는_펜스를_벗기고_짧은_후보에_안_속는다(self):          # CA6 · GA22
        for 답, 후보, 기대 in 분류사례:
            with self.subTest(답=답):
                self.assertEqual(추론.분류고르기(답, 후보), 기대)

    def test_파이썬과_노드가_같은_단가와_분류를_쓴다(self):                  # CA2 · CA6
        import subprocess
        코드 = ("const m=require(process.argv[1]);const c=JSON.parse(require('fs').readFileSync(0,'utf8'));"
              "console.log(JSON.stringify({단가표:m.단가표,프리셋:m.프리셋,분류:c.map(([a,b])=>m.분류고르기(a,b))}))")
        r = subprocess.run(['node', '-e', 코드, str(REPO / 'tools' / 'lib' / '허깅페이스추론.js')], capture_output=True,
                           input=json.dumps(분류사례).encode(), check=True)
        노드 = json.loads(r.stdout.decode('utf-8'))
        self.assertEqual(노드['단가표'], {k: list(v) for k, v in 추론.단가표.items()})
        self.assertEqual(노드['프리셋'], 추론.프리셋)
        self.assertEqual(노드['분류'], [x[2] for x in 분류사례])

    # ── 2차 교차 검수(2026-12-04) ──
    def 최악(self):
        return round(추론._최악비용('google/gemma-4-26B-A4B-it', [{'content': 'x'}], 1024), 8)

    def test_낡은_잠금은_청소_차례를_맡은_하나만_걷는다(self):                 # GA6 · GB3 · CB7
        자물쇠, 청소 = Path(self.temp.name) / '추론.lock', Path(self.temp.name) / '추론.lock.gc'

        def 낡게(p, 초):
            os.utime(p, (time.time() - 초,) * 2)
        자물쇠.write_text('old')
        낡게(자물쇠, 120)
        청소.mkdir()                                                  # 남이 청소 중이면 손대지 않는다
        self.assertFalse(추론._낡은잠금치우기(자물쇠))
        self.assertTrue(자물쇠.exists() and 청소.exists())
        낡게(청소, 40)                                                 # 청소하던 쪽이 죽었으면 걷고 다시
        self.assertFalse(추론._낡은잠금치우기(자물쇠))
        self.assertFalse(청소.exists())
        원래 = os.mkdir

        def 사이에새주인(경로, *a, **k):                                 # 낡음을 본 뒤 청소를 맡기 전에 남이 새로 잡았다
            원래(경로, *a, **k)
            자물쇠.unlink()
            자물쇠.write_text('new')
        with patch.object(추론.os, 'mkdir', 사이에새주인), patch.object(추론.os, 'replace', side_effect=AssertionError('옮기면 안 된다')):
            self.assertTrue(추론._낡은잠금치우기(자물쇠))
        self.assertEqual(자물쇠.read_text(), 'new')
        self.assertFalse(청소.exists())

    def test_장부를_못_쓰면_부르지_않고_부른_뒤_못_쓰면_멈춘다(self):            # GA4 · GB4 · CB2
        장부 = Path(self.temp.name) / '추론장부.jsonl'
        장부.write_text('', encoding='utf-8')
        장부.chmod(0o444)
        try:
            with self.assertRaises(PermissionError):
                추론.묻기('x')
        finally:
            장부.chmod(0o666)
        self.assertEqual(self.요청, [])
        멈춤 = Path(self.temp.name) / '추론멈춤.json'
        for 답 in ((200, self.정상답()), (200, self.정상답(글='')), (500, 'x')):
            self.답들 = [답]
            with patch.object(추론, '_장부쓰기', side_effect=OSError('디스크 꽉 참')), self.assertRaises(추론.추론상태오류):
                추론.묻기('x')
            self.assertIn('과금 누락', json.loads(멈춤.read_text(encoding='utf-8'))['까닭'])
            번 = len(self.요청)
            with self.assertRaises(추론.추론멈춤):
                추론.묻기('x')
            self.assertEqual(len(self.요청), 번)
            멈춤.unlink()
        with patch.object(추론, '_http요청', side_effect=TimeoutError('늦음')), \
                patch.object(추론, '_장부쓰기', side_effect=OSError('x')), self.assertRaises(추론.추론상태오류):
            추론.묻기('x')
        self.assertTrue(멈춤.exists())

    def test_깨진_장부면_막고_끊긴_줄에는_안_붙인다(self):                      # GA5 · GB5 · CB1
        장부 = Path(self.temp.name) / '추론장부.jsonl'
        줄 = json.dumps({'월': 추론._이번달(), '비용usd': 0.5})
        for 글 in (줄 + '\n{"월":"2026\n', 줄 + 줄 + '\n', '[]\n', '5\n', '\x00\x00\n'):
            self.쓰기('추론장부.jsonl', 글)
            with self.assertRaisesRegex(추론.추론상태오류, '추론 장부 손상'):
                추론.묻기('x')
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(추론.main(['상태']), 1)
        self.쓰기('추론장부.jsonl', '')
        self.쓰기('사용기록.jsonl', '{깨짐\n')
        with self.assertRaises(추론.추론상태오류):
            추론.묻기('x')
        (Path(self.temp.name) / '사용기록.jsonl').unlink()
        self.assertEqual(self.요청, [])
        self.쓰기('추론장부.jsonl', 줄)                                    # 개행 없이 끝난 장부
        추론.묻기('x', 메모='\ud800')                                      # 글자표에 못 담는 글자도 장부를 깨지 않는다
        추론.묻기('x')
        self.assertEqual(len(추론._장부읽기()), 3)
        self.assertNotIn(b'\n\n', 장부.read_bytes())

    def test_풀기는_zerogpu_멈춤이_먼저고_402만_지운다(self):                  # GA7 · GB6 · GB7 · CB3
        폴더 = Path(self.temp.name)
        self.쓰기('추론멈춤.json', json.dumps({'까닭': '402', '때': 'x'}))
        self.쓰기('멈춤.json', '{}')
        self.assertEqual(추론.풀기(True), {'멈춤': True, '풀었다': False, '까닭': '먼저 허깅페이스.py 풀기 --확인으로 ZeroGPU 멈춤을 풀어라'})
        self.assertTrue((폴더 / '추론멈춤.json').exists())
        (폴더 / '멈춤.json').unlink()
        원래, 잡음 = 추론._잠금, []

        @contextlib.contextmanager
        def 엿보기(*a):
            with 원래(*a):
                잡음.append((폴더 / '추론.lock').exists())
                self.쓰기('추론멈춤.json', json.dumps({'까닭': '402', '때': '새것'}))      # 잠금을 얻은 뒤에 읽어야 이것이 보인다
                yield
        with patch.object(추론, '_잠금', 엿보기):
            self.assertEqual(추론.풀기(False)['때'], '새것')
            self.assertTrue(추론.풀기(True)['풀었다'])
        self.assertEqual(잡음, [True, True])
        self.assertFalse((폴더 / '추론멈춤.json').exists())
        self.assertFalse((폴더 / '추론넘침확인.json').exists())               # 402만 풀 때는 넘침 확인을 안 만든다
        self.assertEqual(추론.풀기(True), {'멈춤': False, '풀었다': False})

    def test_넘침을_풀면_확인한_잔액이_상한이다(self):                         # GB6 · CB3
        폴더 = Path(self.temp.name)
        때 = f'{추론._이번달()}-01T00:00:01+09:00'
        self.쓰기('사용기록.jsonl', json.dumps({'때': 때, '넘친초': 3}) + '\n')
        self.assertTrue(추론.풀기(True)['풀었다'])
        확인 = json.loads((폴더 / '추론넘침확인.json').read_text(encoding='utf-8'))
        self.assertEqual((확인['까지'], 확인['남은잔액usd']), (때, 0.0))
        with self.assertRaises(추론.추론한도초과):                            # 잔액을 안 적었으면 0
            추론.묻기('x')
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(추론.main(['풀기', '--확인', '--남은잔액', '0.0001']), 0)      # 다시 적을 수 있다
            for 틀림 in ('nan', '-1', 'inf'):
                self.assertEqual(추론.main(['풀기', '--확인', f'--남은잔액={틀림}']), 1)
        self.assertEqual(추론.상태()['상한usd'], 0.0001)
        with self.assertRaises(추론.추론한도초과):
            추론.묻기('x')
        self.assertEqual(self.요청, [])
        추론.풀기(True, 50)
        self.assertEqual(추론._유효월상한(), 1.8)                            # 큰 값을 적어도 월 상한은 그대로
        추론.묻기('x')
        for 글, 기대 in (('{깨짐', 0.0), (json.dumps({'까지': 때}), 0.0), (json.dumps({'까지': 때, '남은잔액usd': 'x', '때': 때}), 0.0),
                       (json.dumps({'까지': '2000-01-01', '남은잔액usd': 0, '때': '2000-01-02'}), 1.8)):
            self.쓰기('추론넘침확인.json', 글)
            self.assertEqual(추론._유효월상한(), 기대, 글)

    # ── 3차 교차 검수(2026-12-04) ──
    def test_남은_잔액은_이미_쓴_돈을_다시_빼지_않는다(self):                    # GA7 · GB6
        self.쓰기('추론장부.jsonl', json.dumps({'월': 추론._이번달(), '비용usd': 0.5}) + '\n')
        추론.풀기(True, 0.3)
        확인 = json.loads((Path(self.temp.name) / '추론넘침확인.json').read_text(encoding='utf-8'))
        self.assertEqual((확인['기준누적usd'], 확인['남은잔액usd']), (0.5, 0.3))
        self.assertEqual((추론.상태()['상한usd'], 추론.상태()['남은usd']), (0.8, 0.3))
        self.답들 = [(200, self.정상답(cost=0.3))]
        추론.묻기('x')
        with self.assertRaises(추론.추론한도초과):                            # 딱 0.3까지만
            추론.묻기('x')
        self.쓰기('추론넘침확인.json', json.dumps({'때': f'{추론._이번달()}-01', '남은잔액usd': 0.3}))
        self.assertEqual(추론._유효월상한(), 0.3)                            # 옛 기록

    def test_토큰_수가_한쪽만_오면_빠진_쪽을_어림한다(self):                      # GA6 · GB4
        def 묻고(사용, 끝='stop'):
            답 = self.정상답(글='나' * 10)
            답['choices'][0]['finish_reason'] = 끝
            답['usage'] = 사용
            self.답들 = [(200, 답)]
            out = 추론.묻기('가' * 20, 최대토큰=100)
            return out['입력토큰'], out['출력토큰'], out['비용출처'], out['비용usd']
        self.assertEqual(묻고({'prompt_tokens': 5}), (5, 10, '보수추정', round(5e-6 * .15 + 10e-6 * .6, 8)))
        self.assertEqual(묻고({'prompt_tokens': 5, 'completion_tokens': 0}, 'length')[:3], (5, 100, '보수추정'))
        self.assertEqual(묻고({'completion_tokens': 7})[:3], (20, 7, '보수추정'))
        self.assertEqual(묻고({'prompt_tokens': 5, 'cost': 0.01})[2:], ('api', 0.01))

    def test_장부_비용이_숫자가_아니면_막는다(self):                            # GB5
        for 값 in ('NaN', 'Infinity', '-Infinity', '-0.1', '"0.1"', 'null', 'true', '1e999', '1' + '0' * 400):
            self.쓰기('추론장부.jsonl', f'{{"월":"{추론._이번달()}","비용usd":{값}}}\n')
            with self.subTest(값=값[:12]), self.assertRaises(추론.추론상태오류):
                추론.묻기('x')
        self.쓰기('추론장부.jsonl', f'{{"월":"{추론._이번달()}"}}\n')
        with self.assertRaises(추론.추론상태오류):
            추론.묻기('x')
        self.assertEqual(self.요청, [])

    def test_다른_호스트로_넘겨지면_토큰을_뗀다(self):                           # GB8
        import http.server
        import threading
        받은 = []

        class 처리(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                받은.append((self.path, self.headers.get('Authorization')))
                if self.path in ('/other', '/same'):
                    self.send_response(302)
                    호스트 = 'localhost' if self.path == '/other' else '127.0.0.1'
                    self.send_header('Location', f'http://{호스트}:{self.server.server_port}/end')
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{}')

            def log_message(self, *a):
                pass
        서버 = http.server.ThreadingHTTPServer(('127.0.0.1', 0), 처리)
        self.addCleanup(서버.server_close)
        self.addCleanup(서버.shutdown)
        threading.Thread(target=서버.serve_forever, daemon=True).start()
        self.p.stop()
        for 길 in ('/other', '/same'):
            self.assertEqual(추론._http요청('GET', f'http://127.0.0.1:{서버.server_port}{길}', 't', None, 20), (200, {}))
        self.assertEqual(받은, [('/other', 'Bearer t'), ('/end', None), ('/same', 'Bearer t'), ('/end', 'Bearer t')])

    def test_토큰은_첫_줄만_쓰고_어떤_오류에도_가린다(self):                      # GB9
        self.쓰기('token', '\n  plainSecret-1 \r\nplainSecret-2\n')
        with patch.dict(os.environ, {'HF_TOKEN': '', 'HF_TOKEN_PATH': str(Path(self.temp.name) / 'token')}):
            self.assertEqual(추론._토큰(), 'plainSecret-1')
            for 오류 in (추론.추론한도초과, 추론.추론멈춤, 추론.추론모델미등록, ValueError, 추론.추론오류, OSError, RuntimeError):
                err = io.StringIO()
                with patch.object(추론, '상태', side_effect=오류('앞 plainSecret-1 뒤')), contextlib.redirect_stderr(err):
                    self.assertGreater(추론.main(['상태']), 0)
                self.assertEqual(err.getvalue(), '앞 *** 뒤\n')

    def test_닿기_전_실패는_0원_닿은_뒤는_최악(self):                          # CA5
        import socket
        import urllib.error
        for 오류, 비용, 출처 in ((urllib.error.URLError(socket.gaierror(11001, 'x')), 0.0, '연결전실패'),
                             (urllib.error.URLError(ConnectionRefusedError('x')), 0.0, '연결전실패'),
                             (ConnectionRefusedError('x'), 0.0, '연결전실패'),
                             (urllib.error.URLError(TimeoutError('x')), self.최악(), '보수추정'),
                             (ConnectionResetError('x'), self.최악(), '보수추정')):
            with patch.object(추론, '_http요청', side_effect=오류), self.assertRaises(추론.추론오류):
                추론.묻기('x')
            self.assertEqual((self.장부()[-1]['비용usd'], self.장부()[-1]['비용출처']), (비용, 출처), 오류)

    def test_잘린_답과_usage_없는_답은_넉넉히_센다(self):                       # GB8 · CB4
        def 답(글, 끝='length', 사용=None):
            d = self.정상답(글=글)
            d['choices'][0]['finish_reason'] = 끝
            d['usage'] = 사용
            return 200, d
        self.답들 = [답('가나')]
        out = 추론.묻기('다라마', 최대토큰=100)
        self.assertEqual((out['입력토큰'], out['출력토큰'], out['비용출처'], out['잘림']), (3, 100, '보수추정', True))
        self.답들 = [답('가나', 'stop')]
        out = 추론.묻기('다라마', 최대토큰=100)
        self.assertEqual((out['출력토큰'], out.get('잘림')), (2, None))
        for 빈 in ('', None, ' '):
            self.답들 = [답(빈, 'stop')]
            with self.assertRaises(추론.추론오류):
                추론.묻기('x', 최대토큰=100)
            self.assertEqual((self.장부()[-1]['출력토큰'], self.장부()[-1]['비용출처']), (100, '보수추정'))
        self.답들 = [답('가', 'length', {'prompt_tokens': 5, 'completion_tokens': 7, 'cost': 0.01})]
        out = 추론.묻기('x')
        self.assertEqual((out['출력토큰'], out['비용출처'], out['잘림']), (7, 'api', True))
        self.답들 = [답('가', 'stop', {'cost': 0.5})]                       # 토큰 수는 없지만 API 비용이 더 크면 그쪽
        self.assertEqual(추론.묻기('x')['비용usd'], 0.5)

    def test_전체_시간을_넘기면_끊는다(self):                                # GA20 · GB17
        import socket
        import threading
        서버 = socket.create_server(('127.0.0.1', 0))
        self.addCleanup(서버.close)
        주소 = f'http://127.0.0.1:{서버.getsockname()[1]}/'
        self.p.stop()

        def 흘리기(첫글):
            def 일():
                c, _ = 서버.accept()
                with c, contextlib.suppress(OSError):
                    c.recv(65536)
                    c.sendall(첫글)
                    for _ in range(30):
                        time.sleep(0.1)
                        c.sendall(b'x')
            threading.Thread(target=일, daemon=True).start()
            시작 = time.monotonic()
            try:
                return 추론._http요청('POST', 주소, 't', {}, 0.6)
            finally:
                self.assertLess(time.monotonic() - 시작, 2)
        for 첫글 in (b'HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n', b'HTTP/1.1 200 OK\r\nX-A: '):   # 본문 · 머리글을 흘린다
            with self.assertRaises(TimeoutError):
                흘리기(첫글)
        self.assertEqual(흘리기(b'HTTP/1.1 402 Payment Required\r\nContent-Length: 1000\r\n\r\n')[0], 402)

        class 느린답:
            닫힘 = False

            def read(self, n):
                return b'x'

            def close(self):
                self.닫힘 = True
        r = 느린답()
        with self.assertRaisesRegex(TimeoutError, '전체 응답 제한 시간'):
            추론._나눠읽기(r, time.monotonic() - 1)
        self.assertTrue(r.닫힘)

    def test_토큰_자리는_허깅페이스_표준과_같다(self):                          # GA9
        폴더 = Path(self.temp.name)
        self.쓰기('따로', 'hf_path\n')
        self.쓰기('token', 'hf_home\n')
        with patch.dict(os.environ, {'HF_TOKEN': 'hf_env', 'HF_TOKEN_PATH': str(폴더 / '따로'), 'HF_HOME': str(폴더)}):
            self.assertEqual(추론._토큰(), 'hf_env')
            os.environ['HF_TOKEN'] = ''
            self.assertEqual(추론._토큰(), 'hf_path')
            os.environ['HF_TOKEN_PATH'] = ''
            self.assertEqual(추론._토큰(), 'hf_home')

    def test_골뱅이_글은_파일로_안_읽고_파일은_깃발로만(self):                  # GB15 · CA4 · CB6
        p = Path(self.temp.name) / '비밀.env'
        p.write_text('SECRET=1', encoding='utf-8')
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            for 명령, 덧 in (('묻기', []), ('요약', []), ('분류', ['--후보', '가,나']), ('번역', [])):
                with self.subTest(명령=명령):
                    self.assertEqual(추론.main([명령, f'@{p}', *덧]), 0)
                    self.assertEqual(self.요청[-1][3]['messages'][-1]['content'], f'@{p}')
                    self.assertEqual(추론.main([명령, '--파일', str(p), *덧]), 0)
                    self.assertEqual(self.요청[-1][3]['messages'][-1]['content'], 'SECRET=1')
                    번 = len(self.요청)
                    for 나쁨 in (['--파일', str(p) + '없음'], ['--파일', self.temp.name], [], ['글', '--파일', str(p)]):
                        self.assertEqual(추론.main([명령, *나쁨, *덧]), 2)
                    self.assertEqual(len(self.요청), 번)

    def test_잠금은_낡으면_걷는다(self):
        자물쇠 = Path(self.temp.name) / '추론.lock'
        자물쇠.write_text('')
        옛 = time.time() - 120
        os.utime(자물쇠, (옛, 옛))
        추론.묻기('x')
        self.assertFalse(자물쇠.exists())


# ── 허깅페이스보관.py ─────────────────────────────────────────────────────

class 가짜허브:
    """원격 = {경로: 내용 bytes}. lfs면 sha256, 아니면 git blob id를 준다."""
    def __init__(self, 비공개=True, 원격=None, lfs=True):
        self.비공개 = 비공개
        self.원격 = dict(원격 or {})
        self.lfs = lfs
        self.올림 = []

    def repo_info(self, repo_id, repo_type=None, files_metadata=False):
        파일 = [type('RepoSibling', (), {
            'rfilename': k, 'size': len(v), 'blob_id': hashlib.sha1(b'blob %d\0' % len(v) + v).hexdigest() if not self.lfs else '포인터',
            'lfs': type('l', (), {'sha256': hashlib.sha256(v).hexdigest()})() if self.lfs else None})() for k, v in self.원격.items()]
        return type('i', (), {'private': self.비공개, 'siblings': 파일 if files_metadata else None})()

    def upload_file(self, path_or_fileobj=None, path_in_repo=None, repo_id=None, repo_type=None, commit_message=None):
        self.올림.append((repo_id, path_in_repo))


class 보관시험(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.폴더 = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def 파일(self, 상대, 내용=b'x'):
        p = self.폴더 / 상대
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(내용)
        return p

    def test_실존_인물_학생_비밀값은_원천_차단(self):
        api = 가짜허브()
        for 이름 in ('m03_yuho_v3.safetensors', '유호_얼굴.png', 'student_data.zip', '.env', '고객명단.csv',
                   '보안/키.txt', 'clasprc.json', 'oauth_client.json', 'my_token.txt'):
            with self.subTest(이름=이름):
                p = self.파일(이름)
                self.assertIsNotNone(보관.차단검사(p))
                with self.assertRaises(보관.업로드차단):
                    보관.올리기(p, f'x/{p.name}', api=api)
        with self.assertRaises(보관.업로드차단):                       # 원격 경로에 있어도
            보관.올리기(self.파일('a.glb'), 'yuho/a.glb', api=api)
        self.assertEqual(api.올림, [])

    def test_비공개가_아니면_올리지_않는다(self):
        p = self.파일('F09/f09_idol_visual_v9.safetensors')
        for api in (가짜허브(비공개=False), 가짜허브(비공개=None)):
            with self.assertRaises(보관.보관차단오류):
                보관.올리기(p, 'F09/f09_idol_visual_v9.safetensors', 'loras', api=api)
            self.assertEqual(api.올림, [])

        class 못읽음(가짜허브):
            def repo_info(self, *a, **k):
                raise ConnectionError('망')
        api = 못읽음()
        with self.assertRaises(보관.보관차단오류):
            보관.올리기(p, 'F09/x.safetensors', 'loras', api=api)
        self.assertEqual(api.올림, [])

    def test_중간_체크포인트는_건너뛰고_최종은_올린다(self):
        self.assertTrue(보관.중간체크포인트인가('f09_idol_visual_v9_000001500.safetensors'))
        self.assertFalse(보관.중간체크포인트인가('f09_idol_visual_v9.safetensors'))
        api = 가짜허브()
        중간 = self.파일('f09_idol_visual_v9_000001500.safetensors')
        self.assertEqual(보관.올리기(중간, 'F09/' + 중간.name, 'loras', api=api)['결과'], '건너뜀')
        최종 = self.파일('f09_idol_visual_v9.safetensors')
        self.assertIsNone(보관.차단검사(최종))
        self.assertEqual(보관.올리기(최종, 'F09/' + 최종.name, 'loras', api=api)['결과'], '올림')
        self.assertEqual(api.올림, [('q121235/pulse-idol-loras', 'F09/f09_idol_visual_v9.safetensors')])

    def test_동기화는_기본_미리보기_실행해야_올린다(self):
        로라 = self.폴더 / 'outputs'
        for 이름 in ('f09/f09_idol_visual_v9.safetensors', 'f09/f09_idol_visual_v9_000001500.safetensors',
                   'm03/m03_yuho_v3.safetensors', 'f10/f10_dance_v2.safetensors', 'misc/쓰레기.safetensors'):
            self.파일(f'outputs/{이름}')
        자산 = self.폴더 / 'scene'
        self.파일('scene/room/desk.glb')
        self.파일('scene/room/desk.blend')
        self.파일('scene/room/notes.txt')
        api = 가짜허브(원격={'F10/f10_dance_v2.safetensors': b'x'})
        d = 보관.동기화('all', api=api, 자산뿌리=자산, 로라뿌리=로라)
        self.assertEqual(api.올림, [])
        로 = d['저장소']['loras']
        self.assertEqual([x['원격'] for x in 로['올릴것']], ['F09/f09_idol_visual_v9.safetensors'])
        self.assertEqual(len(로['차단']), 1)
        self.assertIn('m03_yuho_v3', 로['차단'][0]['로컬'])
        self.assertEqual({x['까닭'] for x in 로['건너뜀']}, {'중간 체크포인트', '원격에 이미 있다', '모델 코드(f09_ 같은 앞머리)를 모름'})
        self.assertEqual(sorted(x['원격'] for x in d['저장소']['assets']['올릴것']),
                         ['3d-assets/room/desk.blend', '3d-assets/room/desk.glb'])
        d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=로라)
        self.assertEqual(api.올림, [('q121235/pulse-idol-loras', 'F09/f09_idol_visual_v9.safetensors')])

    # ── 교차 검수 지적(2026-12-04) ──
    def test_열쇠_파일과_허용_밖_확장자는_막는다(self):                     # GA3
        api = 가짜허브()
        for 이름 in ('.ssh/config.json', 'id_rsa', 'id_ed25519.txt', 'id_ecdsa.md', 'id_dsa.md', '.gnupg/a.txt', '.aws/a.json', '.kube/a.json',
                   'a.pem', 'a.key', 'a.p12', 'a.pfx', 'SYNK_보안/a.txt', 'credentials.json', 'auth.json', '확장자없음', 'a.exe', 'a.safetensors'):
            with self.subTest(이름=이름), self.assertRaises(보관.업로드차단):
                보관.올리기(self.파일(이름), 'x/ok.txt', api=api)
        with self.assertRaises(보관.업로드차단):
            보관.올리기(self.파일('b.png'), 'F09/b.png', 'loras', api=api)
        with self.assertRaises(보관.업로드차단):
            보관.올리기(self.파일('b.png'), 'x/b', api=api)
        self.assertEqual(api.올림, [])
        self.assertEqual(보관.올리기(self.파일('b.png'), 'x/b.png', api=api)['결과'], '올림')

    def test_크기가_같아도_내용이_다르면_다시_올린다(self):                  # GA5 · CA8
        같음, 다름 = self.파일('a.glb', b'1234'), self.파일('b.glb', b'1234')
        for lfs in (True, False):
            api = 가짜허브(원격={'x/a.glb': b'1234', 'x/b.glb': b'9999'}, lfs=lfs)
            self.assertEqual(보관.올리기(같음, 'x/a.glb', api=api)['결과'], '건너뜀')
            self.assertEqual(보관.올리기(다름, 'x/b.glb', api=api)['결과'], '올림')
        api = 가짜허브()
        self.assertEqual(보관.올리기(같음, 'x/a.glb', api=api, 원격목록={'x/a.glb': 4})['결과'], '건너뜀')   # 크기만 아는 옛 꼴
        self.assertEqual(보관.올리기(같음, 'x/a.glb', api=api, 원격목록={'x/a.glb': 5})['결과'], '올림')
        self.파일('outputs/f09_v1.safetensors', b'new!')
        d = 보관.동기화('loras', api=가짜허브(원격={'F09/f09_v1.safetensors': b'old!'}), 로라뿌리=self.폴더 / 'outputs')
        self.assertEqual(len(d['저장소']['loras']['올릴것']), 1)

    def test_같은_이름_로라는_충돌로_빼고_끝_코드_1(self):                   # GA4 · CA9 · GA19
        for 자리, 내용 in (('가', b'1'), ('나', b'2')):
            self.파일(f'outputs/{자리}/f09_v1.safetensors', 내용)
        api = 가짜허브()
        d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
        self.assertEqual((len(d['올림']), len(d['올릴것']), len(d['충돌']), api.올림), (0, 0, 2, []))       # GA1: 첫 파일도 안 올린다
        api = 가짜허브(원격={'F09/f09_v1.safetensors': b'1'})             # 하나가 이미 올라가 있어도 아무것도 안 덮는다
        d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
        self.assertEqual((len(d['충돌']), api.올림), (2, []))
        self.assertEqual(self.동기화코드(api), [1, 1])

    def 동기화코드(self, api):
        with patch.object(보관, '_api', lambda: api), patch.dict(os.environ, {'SYNK_LORA_OUTPUTS': str(self.폴더 / 'outputs')}), \
                contextlib.redirect_stdout(io.StringIO()):
            return [보관.main(['동기화', '--대상', 'loras', '--실행', *덧]) for 덧 in ([], ['--json'])]

    def test_올릴_때마다_원격_목록을_새로_한다(self):                        # CA9
        self.파일('outputs/f09_v1.safetensors', b'1')
        self.파일('outputs/f10_v1.safetensors', b'2')
        본것 = []
        원래 = 보관.올리기

        def 엿보기(*a, 원격목록=None, **k):
            본것.append(dict(원격목록))
            return 원래(*a, 원격목록=원격목록, **k)
        with patch.object(보관, '올리기', 엿보기):
            보관.동기화('loras', 실행=True, api=가짜허브(), 로라뿌리=self.폴더 / 'outputs')
        self.assertEqual(본것[0], {})
        self.assertEqual(본것[1]['F09/f09_v1.safetensors']['sha256'], hashlib.sha256(b'1').hexdigest())

    def test_일부_실패면_끝_코드_1(self):                                  # GA19
        self.파일('outputs/f09_v1.safetensors')

        class 실패허브(가짜허브):
            def upload_file(self, **k):
                raise ConnectionError('망')
        self.assertEqual(self.동기화코드(실패허브()), [1, 1])
        self.assertEqual(self.동기화코드(가짜허브()), [0, 0])

    # ── 2차 교차 검수(2026-12-04) ──
    def test_os_권한_오류는_그_파일만_실패하고_계속한다(self):                  # CA3
        for 이름 in ('f09_v1', 'f10_v1', 'f11_v1'):
            self.파일(f'outputs/{이름}.safetensors')
        self.assertFalse(issubclass(보관.보관차단오류, PermissionError))
        원래 = 보관.같은파일인가

        def 잠김(로컬, 메타):
            if 로컬.name.startswith('f11'):
                raise PermissionError(13, '공유 위반')
            return 원래(로컬, 메타)

        class 잠긴허브(가짜허브):
            def upload_file(self, path_or_fileobj=None, **k):
                if 'f09' in path_or_fileobj:
                    raise PermissionError(13, '액세스 거부')
                return super().upload_file(path_or_fileobj=path_or_fileobj, **k)
        api = 잠긴허브()
        with patch.object(보관, '같은파일인가', 잠김):
            d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
            self.assertEqual((len(d['실패']), [x['원격'] for x in d['올림']]), (2, ['F10/f10_v1.safetensors']))
            self.assertEqual(self.동기화코드(api), [1, 1])
        with patch.object(보관, '_api', lambda: 가짜허브(비공개=False)), contextlib.redirect_stderr(io.StringIO()):
            for 이름 in ('a.png', '유호.png', 'a.exe'):                        # 공개 저장소 · 차단 낱말 · 확장자
                self.assertEqual(보관.main(['올리기', str(self.파일(이름)), 'x/a.png']), 2)
        with patch.object(보관, '올리기', side_effect=PermissionError(13, 'x')), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(보관.main(['올리기', 'a', 'b']), 1)

    def test_읽은_때의_커밋_위에만_올린다(self):                              # GA2
        class 커밋허브(가짜허브):
            머리, 끼어듦 = 'c0', False

            def repo_info(self, *a, **k):
                i = super().repo_info(*a, **k)
                i.sha = self.머리
                return i

            def upload_file(self, *, parent_commit=None, path_in_repo=None, **k):
                if parent_commit != self.머리:
                    raise RuntimeError('412 Precondition Failed')
                self.올림.append((parent_commit, path_in_repo))
                self.머리 = f'c{len(self.올림)}'
                답 = type('CommitInfo', (), {'oid': self.머리})()
                if self.끼어듦:
                    self.머리 = '남의커밋'
                return 답
        for 이름 in ('f09_v1', 'f10_v1', 'f11_v1'):
            self.파일(f'outputs/{이름}.safetensors')
        api = 커밋허브()
        self.assertEqual(보관.원격상태('loras', api), ({}, 'c0'))
        self.assertEqual(보관._원격파일들('loras', api), {})
        d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
        self.assertEqual((len(d['올림']), [x[0] for x in api.올림]), (3, ['c0', 'c1', 'c2']))
        api = 커밋허브()
        api.끼어듦 = True
        d = 보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
        self.assertEqual((len(d['올림']), len(d['실패'])), (1, 2))            # 남이 끼어들면 나머지는 덮지 않는다
        api = 커밋허브()
        보관.올리기(self.파일('a.png'), 'x/a.png', api=api)                   # 하나만 올릴 때도 읽은 커밋 위에
        self.assertEqual(api.올림[0][0], 'c0')

    def test_zip은_속까지_본다(self):                                       # GA3
        import zipfile

        def 만들기(이름, 멤버들):
            p = self.폴더 / 이름
            with zipfile.ZipFile(p, 'w') as z:
                for k, v in 멤버들:
                    z.writestr(k, v)
            return p
        api = 가짜허브()
        for i, 멤버 in enumerate(('m03_yuho/a.png', '학생.png', 'a/.env', 'a.exe', '확장자없음', '안.zip', 'a/TOKEN.txt', 'id_rsa.txt')):
            for 미리 in (False, True):
                with self.subTest(멤버=멤버), self.assertRaises(보관.보관차단오류):
                    보관.올리기(만들기(f'{i}.zip', [('ok.png', b'x'), (멤버, b'x')]), 'x/a.zip', api=api, 미리보기=미리)
        옛글자표 = 만들기('cp949.zip', [('abcd.png', b'x')])                   # UTF-8 표시 없이 cp949로 적힌 「유호.png」
        옛글자표.write_bytes(옛글자표.read_bytes().replace(b'abcd.png', '유호'.encode('cp949') + b'.png'))
        깨진 = self.파일('깨진.zip', b'PK not zip')
        내용깨진 = 만들기('내용깨진.zip', [('a.txt', b'abcdefgh')])
        내용깨진.write_bytes(내용깨진.read_bytes().replace(b'abcdefgh', b'abcdefgX'))
        for p in (옛글자표, 깨진, 내용깨진):
            with self.subTest(p=p.name), self.assertRaises(보관.보관차단오류):
                보관.올리기(p, 'x/a.zip', api=api)
        self.assertEqual(api.올림, [])
        좋은 = 만들기('좋은.zip', [('폴더/', b''), ('폴더/a.glb', b'x'), ('b.PNG', b'x')])
        self.assertEqual(보관.올리기(좋은, 'x/a.zip', api=api)['결과'], '올림')

    def test_원격을_못_읽으면_후보가_없어도_끝_코드_1(self):                   # GA19
        class 못읽음(가짜허브):
            def repo_info(self, *a, **k):
                raise ConnectionError('망')
        (self.폴더 / 'outputs').mkdir()
        self.assertEqual(self.동기화코드(못읽음()), [1, 1])
        d = 보관.동기화('loras', api=못읽음(), 로라뿌리=self.폴더 / 'outputs')['저장소']['loras']
        self.assertIs(d['원격됨'], False)
        self.파일('outputs/f09_v1.safetensors')
        api = 못읽음()
        self.assertEqual(self.동기화코드(api), [1, 1])
        self.assertEqual(api.올림, [])

    def test_읽은_그때_공개면_막고_다시_올림도_커밋을_댄다(self):               # GA1 · GA2
        for 값 in (False, None):
            with self.assertRaises(보관.보관차단오류):
                보관.원격상태('assets', 가짜허브(비공개=값))

        class 허브(가짜허브):
            def repo_info(self, *a, **k):
                i = super().repo_info(*a, **k)
                i.sha = 'c7'
                return i

            def upload_file(self, *, parent_commit=None, **k):
                self.올림.append(parent_commit)
        api = 허브()
        for 덧 in ({}, {'기준커밋': 'c3'}):
            보관.올리기(self.파일('a.png'), 'x/a.png', 같으면건너뛰기=False, api=api, **덧)
        self.assertEqual(api.올림, ['c7', 'c3'])

    def test_동기화_실행도_공개_저장소면_멈춘다(self):
        self.파일('outputs/f09_idol_visual_v9.safetensors')
        api = 가짜허브(비공개=False)
        with self.assertRaises(보관.보관차단오류):
            보관.동기화('loras', 실행=True, api=api, 로라뿌리=self.폴더 / 'outputs')
        self.assertEqual(api.올림, [])


# ── 노래검수.py separate — 허깅페이스 먼저 · 무음 함정 · --로컬만 ──────────────

노래 = _모듈('노래검수', REPO / 'tools' / '노래검수.py')


class 노래검수떼기시험(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.폴더 = Path(self.temp.name)
        self.곡 = []
        for 이름 in ('가', '나'):
            p = self.폴더 / f'{이름}.mp3'
            p.write_bytes(b'ID3')
            self.곡.append(str(p))
        self.out = self.폴더 / '떼기'
        self.hf불림 = []
        self.로컬불림 = []
        self.피크 = {}            # 파일 이름 → dBFS
        self.hf오류 = None
        self.로컬실패 = False
        시험 = self

        class 가짜hf:
            @staticmethod
            def 목소리떼기(출력폴더, 입력들, 남에게보내도됨=False, 메모='', **덧):
                시험.hf불림.append((list(입력들), 남에게보내도됨, 메모))
                if 시험.hf오류:
                    raise 시험.hf오류
                for x in 입력들:
                    (Path(출력폴더) / f'{Path(x).stem}_목소리.wav').write_bytes(b'v')
                    (Path(출력폴더) / f'{Path(x).stem}_바탕.wav').write_bytes(b'b')
                결과 = [{'파일': str(x), '엔진': '허깅페이스 BS-RoFormer'} for x in 입력들]
                (Path(출력폴더) / '떼기기록.json').write_text(json.dumps(결과), encoding='utf-8')
                return {'결과': 결과}

        def 가짜run(cmd, **k):
            남은 = [x for x in cmd if x in 시험.곡]
            시험.로컬불림.append(남은)
            if 시험.로컬실패:
                return type('r', (), {'returncode': 1})()
            낼곳 = Path(cmd[cmd.index(str(노래.DEMUCS_SCRIPT)) + 1])
            for x in 남은:
                (낼곳 / f'{Path(x).stem}_목소리.wav').write_bytes(b'local-v')
                (낼곳 / f'{Path(x).stem}_바탕.wav').write_bytes(b'local-b')
            return type('r', (), {'returncode': 0})()

        self.patches = [
            patch.object(노래, '_hf_module', lambda: 가짜hf),
            patch.object(노래.subprocess, 'run', 가짜run),
            patch.object(노래, 'peak_dbfs', lambda p: 시험.피크.get(Path(p).name, -3.0)),
            patch.dict(os.environ, {'SYNK_HF_DISABLE': '', 'SYNK_HF_PUBLIC_OK': ''}),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.temp.cleanup()

    def test_허깅페이스를_먼저_부르고_되면_로컬은_안_돈다(self):
        out = 노래.separate(self.out, self.곡, allow_external=True)
        self.assertEqual(self.hf불림, [(self.곡, True, '노래검수')])
        self.assertEqual(self.로컬불림, [])
        self.assertEqual(out['가'][0].read_bytes(), b'v')

    def test_목소리가_무음이고_바탕에_소리면_그_곡만_로컬_demucs로(self):
        self.피크 = {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0, '가_목소리.wav': -40.0, '가_바탕.wav': -40.0}
        with contextlib.redirect_stderr(io.StringIO()):
            out = 노래.separate(self.out, self.곡, allow_external=True)
        self.assertEqual(self.로컬불림, [[self.곡[1]]])           # 가는 바탕도 조용해 그대로
        self.assertEqual(out['나'][0].read_bytes(), b'local-v')
        self.assertEqual(out['가'][0].read_bytes(), b'v')

    def test_허깅페이스가_죽어도_로컬로_잇는다(self):
        self.hf오류 = SystemExit('허깅페이스 로그인이 없다')
        with contextlib.redirect_stderr(io.StringIO()):
            out = 노래.separate(self.out, self.곡, allow_external=True)
        self.assertEqual(self.로컬불림, [self.곡])
        self.assertTrue(out['나'][1].exists())

    def test_로컬만이면_허깅페이스를_안_부른다(self):
        노래.separate(self.out, self.곡, local_only=True, allow_external=True)
        self.assertEqual(self.hf불림, [])
        self.assertEqual(self.로컬불림, [self.곡])
        with patch.dict(os.environ, {'SYNK_HF_DISABLE': '1'}):
            노래.separate(self.폴더 / '떼기2', self.곡, allow_external=True)
        self.assertEqual(self.hf불림, [])

    def test_이미_뗀_곡은_건너뛴다(self):
        self.out.mkdir()
        (self.out / '가_목소리.wav').write_bytes(b'old')
        노래.separate(self.out, self.곡, allow_external=True)
        self.assertEqual(self.hf불림[0][0], [self.곡[1]])

    # ── 교차 검수 지적(2026-12-04) ──
    def test_깃발이_없으면_비공개_space를_먼저_부른다(self):
        노래.separate(self.out, self.곡)
        self.assertEqual((self.hf불림, self.로컬불림), ([(self.곡, False, '노래검수')], []))

    def test_비공개_space가_죽거나_무음이면_로컬(self):
        self.hf오류 = RuntimeError('Space')
        with contextlib.redirect_stderr(io.StringIO()):
            노래.separate(self.out, self.곡)
            self.assertEqual(self.로컬불림, [self.곡])
            self.hf오류, self.피크 = None, {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0}
            노래.separate(self.폴더 / '떼기2', self.곡)
        self.assertEqual(self.로컬불림[1:], [[self.곡[1]]])

    def test_사람_소리로_보이는_곡은_허락해도_로컬(self):                     # GA1 · CA14
        for 낱말 in ('yuho', '유호', '학생', 'Student', '고객', 'customer', '녹음', '실사', '실존 인물'):
            p = self.폴더 / 낱말 / '소리.mp3'
            p.parent.mkdir()
            p.write_bytes(b'ID3')
            self.곡 = [str(p)]
            for 허락 in (True, False):
                with contextlib.redirect_stderr(io.StringIO()):
                    노래.separate(self.폴더 / f'떼기-{len(self.로컬불림)}', self.곡, allow_external=허락)
                self.assertEqual(self.로컬불림[-1], self.곡)
        self.assertEqual(self.hf불림, [])

    def test_명령줄_깃발만_허락이고_환경_변수는_아니다(self):                  # GA1 · GB1
        받은 = []
        with patch.object(노래, 'separate', lambda out, songs, local_only=False, allow_external=False: 받은.append(allow_external) or {}):
            for 덧, 환경 in (([], ''), (['--남에게보내도됨'], ''), ([], '1')):
                with patch.object(sys, 'argv', ['x', '떼기', 'o', 'a.mp3', *덧]), patch.dict(os.environ, {'SYNK_HF_PUBLIC_OK': 환경}):
                    노래.main()
        self.assertEqual(받은, [False, True, False])

    def test_다시_떼기가_실패하면_있던_파일이_남고_다음에_또_해_본다(self):       # GA23
        self.피크 = {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0}
        self.로컬실패 = True
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit):
                노래.separate(self.out, self.곡, allow_external=True)
            self.assertEqual((self.out / '나_바탕.wav').read_bytes(), b'b')
            self.assertEqual((self.out / '나_목소리.wav').read_bytes(), b'v')
            self.assertEqual(list(self.out.glob('다시떼기-*')), [])
            self.로컬실패 = False
            노래.separate(self.out, self.곡)
        self.assertEqual((self.out / '나_목소리.wav').read_bytes(), b'local-v')
        self.assertEqual((self.out / '나_바탕.wav').read_bytes(), b'local-b')
        노래.separate(self.out, self.곡)                                  # 로컬로 고친 곡은 다시 안 뗀다
        self.assertEqual(len(self.로컬불림), 2)

    def test_떼다_죽어도_로컬_곡에_space_엔진을_안_적는다(self):                 # core-GA5
        def 죽는떼기(출력폴더, 입력들, **k):                                   # 가 = Space(바로 기록) · 나 = 로컬(기록 전에 잠금 초과)
            for x in 입력들:
                for 갈래 in ('목소리', '바탕'):
                    (Path(출력폴더) / f'{Path(x).stem}_{갈래}.wav').write_bytes(b'x')
            (Path(출력폴더) / '떼기기록.json').write_text(json.dumps([{'파일': 입력들[0], '엔진': '허깅페이스 S'}]), encoding='utf-8')
            raise TimeoutError('떼기기록.lock')
        가짜 = type('m', (), {'목소리떼기': staticmethod(죽는떼기)})
        for 허락 in (False, True):
            자리 = self.폴더 / f'떼기{허락}'
            with patch.object(노래, '_hf_module', lambda: 가짜), contextlib.redirect_stderr(io.StringIO()):
                노래.separate(자리, self.곡, allow_external=허락)
            self.assertEqual(노래.separation_engine(자리 / '가_목소리.wav'), '허깅페이스 S')
            self.assertIsNone(노래.separation_engine(자리 / '나_목소리.wav'))
            self.assertEqual(len(노래._engine_rows(자리)), 1)
        self.assertEqual(self.로컬불림, [])
        self.피크 = {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0}              # 엔진을 모르는 곡도 목소리가 비었으면 로컬로
        with patch.object(노래, '_hf_module', lambda: 가짜), contextlib.redirect_stderr(io.StringIO()):
            노래.separate(self.폴더 / '떼기3', self.곡)
        self.assertEqual(self.로컬불림, [[self.곡[1]]])

    # ── 2차 교차 검수(2026-12-04) ──
    def test_바꾸다_실패하면_두_파일_모두_옛_것으로(self):                      # GB9
        self.피크 = {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0}
        원래 = os.replace
        with contextlib.redirect_stderr(io.StringIO()):
            for 막을것 in ('나_바탕.wav', '나_목소리.wav', '나_바탕.wav.bak.'):

                def 막기(a, b):
                    if (Path(b).name == 막을것 or 막을것.endswith('.') and Path(b).name.startswith(막을것)) and '.bak.' not in Path(a).name:
                        raise PermissionError('열려 있다')
                    return 원래(a, b)
                with patch.object(노래.os, 'replace', 막기), self.assertRaises(PermissionError):
                    노래.separate(self.out, self.곡, allow_external=True)
                self.assertEqual(((self.out / '나_목소리.wav').read_bytes(), (self.out / '나_바탕.wav').read_bytes()), (b'v', b'b'), 막을것)
                self.assertEqual(list(self.out.glob('*.bak*')), [])
            노래.separate(self.out, self.곡)
        self.assertEqual(((self.out / '나_목소리.wav').read_bytes(), (self.out / '나_바탕.wav').read_bytes()), (b'local-v', b'local-b'))
        self.assertEqual(list(self.out.glob('*.bak*')), [])
        a, 옛 = self.폴더 / '새v', self.폴더 / '옛v'                            # 원래 없던 자리에 반쪽만 남기지 않는다
        a.write_bytes(b'1')
        with self.assertRaises(FileNotFoundError):
            노래._swap_pair([(a, 옛), (self.폴더 / '없음', self.폴더 / '옛b')])
        self.assertFalse(옛.exists())

    def test_있던_bak은_덮지도_지우지도_않는다(self):                         # GB12
        새, 옛 = self.폴더 / '새', self.폴더 / '옛.wav'
        bak = self.폴더 / '옛.wav.bak'
        새.write_bytes(b'new')
        옛.write_bytes(b'old')
        bak.write_bytes(b'mine')
        노래._swap_pair([(새, 옛)])
        self.assertEqual((옛.read_bytes(), bak.read_bytes()), (b'new', b'mine'))
        self.assertEqual(list(self.폴더.glob('*.bak.*')), [])

    def test_떼기기록은_여럿이_이어도_줄이_안_사라진다(self):                    # GB10
        import threading
        self.out.mkdir()
        자물쇠 = self.out / '떼기기록.lock'
        자물쇠.write_text('죽은 주인', encoding='utf-8')
        os.utime(자물쇠, (time.time() - 120,) * 2)
        일꾼들 = [threading.Thread(target=노래._record_engine, args=(self.out, [f'{i}.mp3'], '엔진')) for i in range(8)]
        for x in 일꾼들:
            x.start()
        for x in 일꾼들:
            x.join()
        self.assertEqual({r['파일'] for r in 노래._engine_rows(self.out)}, {f'{i}.mp3' for i in range(8)})
        self.assertFalse(자물쇠.exists())
        자물쇠.write_text('산 주인', encoding='utf-8')
        with self.assertRaises(TimeoutError), 노래._record_lock(self.out, wait=0.2):
            pass
        self.assertEqual(자물쇠.read_text(encoding='utf-8'), '산 주인')
        시작 = time.time()                                                   # 허깅페이스.py 목소리떼기도 같은 잠금을 본다
        with self.assertRaises(TimeoutError), hf._잠금(self.out, 0.2, '떼기기록.lock'):
            pass
        self.assertLess(time.time() - 시작, 2)

    def test_검수_json에_분리엔진을_남긴다(self):                            # CA13
        self.피크 = {'나_목소리.wav': -35.0, '나_바탕.wav': -6.0}
        with contextlib.redirect_stderr(io.StringIO()):
            노래.separate(self.폴더 / '떼기', self.곡, allow_external=True)
        소리 = 노래.np.random.default_rng(0).normal(0, 0.1, 노래.SR * 3).astype('float32')
        엔진들 = []
        with patch.object(노래, 'load', lambda p, sr=노래.SR: 소리), \
                patch.object(노래, 'beat_grid', lambda a: {'bpm': 100.0, '박': 0.6, '첫박': 0.0, '눈금뚜렷함': 1.0}):
            for 곡 in self.곡:
                노래.measure(곡, {'prompt': '안녕'}, self.폴더, ears=())
                엔진들.append(json.loads((self.폴더 / f'{Path(곡).stem}.검수.json').read_text(encoding='utf-8'))['분리엔진'])
        self.assertEqual(엔진들, ['허깅페이스 BS-RoFormer', 노래.LOCAL_ENGINE])


if __name__ == '__main__':
    unittest.main(verbosity=1)
