"""tools/허깅페이스자동.py — 가짜 API·동기화·HTTP로 시험한다(망·토큰 안 씀).
python -X utf8 tests/허깅페이스자동.test.py"""
import contextlib
import email.message
import importlib.util
import io
import json
import os
import tempfile
import unittest
import urllib.request
import urllib.response
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('허깅페이스자동', REPO / 'tools' / '허깅페이스자동.py')
자동 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(자동)

토큰 = 'hf_FAKEtoken12345678'
진단, 미디어, 배경 = 자동.관리스페이스


class 가짜API:
    def __init__(self, 바꿈=None):
        self.바꿈, self.불림 = 바꿈 or {}, []

    def space_info(self, sid, **_):
        self.불림.append(sid)
        x = {'stage': 'RUNNING', 'private': 자동.관리스페이스[sid], **self.바꿈.get(sid, {})}
        if '오류' in x:
            raise RuntimeError(x['오류'])
        return SimpleNamespace(runtime=SimpleNamespace(stage=x['stage']), private=x['private'],
                               host=f'https://{sid.replace("/", "-")}.hf.space')


def 보고(**칸):
    바탕 = {'올릴것': [], '차단': [], '건너뜀': [], '올림': [], '실패': [], '충돌': [], '원격됨': True}
    return {'저장소': {'assets': {**바탕, **칸}, 'loras': dict(바탕)}}


class 가짜웹(urllib.request.HTTPSHandler):
    """나간 요청(주소, Authorization)을 모으고 정해 둔 곳으로 302를 준다."""

    def __init__(self, 넘김=None):
        super().__init__()
        self.넘김, self.요청 = 넘김 or {}, []

    def https_open(self, req):
        self.요청.append((req.full_url, req.get_header('Authorization')))
        머리 = email.message.Message()
        갈곳 = self.넘김.get(req.full_url)
        if 갈곳:
            머리['Location'] = 갈곳
        r = urllib.response.addinfourl(io.BytesIO(b''), 머리, req.full_url, 302 if 갈곳 else 200)
        r.msg = 'x'
        return r


class 바탕(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.폴더 = Path(t.name)
        for p in (patch.dict(os.environ, {'SYNK_HF_STATE': t.name}),
                  patch.dict(os.environ, {'SYNK_HF_ASSETS_ROOT': ''}), patch.object(자동, '_토큰읽기', lambda: 토큰)):
            p.start()
            self.addCleanup(p.stop)
        self.동기화불림, self.깨움불림 = [], []

    def 주입(self, **덮기):
        def 동기화(대상, 실행):
            self.동기화불림.append((대상, 실행))
            return 보고()

        def 깨움(url, tok=None):
            self.깨움불림.append((url, tok))
            return {'보냄': True, '코드': 200}

        return {'api': 가짜API(), '동기화함수': 동기화, '깨우기함수': 깨움,
                '한도함수': lambda: {'기본': 2400.0, '남은': 2000.0, '넘친': 0.0, '초기화': None}, '멈춤함수': lambda: None,
                '추론상태함수': lambda: {'누적usd': 0.1, '상한usd': 1.8, '남은usd': 1.7, '호출수': 3, '멈춤': False, '멈춤까닭': None},
                **덮기}

    def 돌리기(self, *인자, **덮기):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            코드 = 자동.main([*인자, '--json'], **self.주입(**덮기))
        글 = out.getvalue() + err.getvalue()
        self.assertNotIn(토큰, 글)
        return 코드, (json.loads(out.getvalue()) if out.getvalue() else 글)


class 회차(바탕):
    def test_정상_실행(self):
        코드, r = self.돌리기('--실행')
        self.assertEqual((코드, r['문제들']), (0, []))
        self.assertEqual(self.동기화불림, [('all', True)])
        self.assertEqual([t for _, t in self.깨움불림], [토큰, 토큰, None])
        self.assertEqual(json.loads((self.폴더 / '자동운영.json').read_text('utf-8')), r)
        self.assertEqual(len((self.폴더 / '자동운영.jsonl').read_text('utf-8').splitlines()), 1)
        self.assertEqual(r['zerogpu'], {'남은초': 2000.0, '기본초': 2400.0, '넘친초': 0.0, '멈춤': None})
        self.assertEqual(r['추론'], {'이번달USD': 0.1, '상한USD': 1.8, '남은USD': 1.7, '호출수': 3, '멈춤': None})
        self.돌리기('--실행')
        self.assertEqual(len((self.폴더 / '자동운영.jsonl').read_text('utf-8').splitlines()), 2)
        self.assertEqual(sorted(p.name for p in self.폴더.iterdir()), ['자동운영.json', '자동운영.jsonl'])

    def test_미리보기는_올리지도_깨우지도_쓰지도_않는다(self):
        코드, _ = self.돌리기()
        self.assertEqual(코드, 0)
        self.assertEqual(self.동기화불림, [('all', False)])
        self.assertEqual(self.깨움불림, [])
        self.assertEqual(list(self.폴더.iterdir()), [])

    def test_동기화안함과_깨우기안함(self):
        코드, _ = self.돌리기('--실행', '--동기화안함', '--깨우기안함')
        self.assertEqual((코드, self.동기화불림, self.깨움불림), (0, [], []))

    def test_관리_대상은_3곳뿐이다(self):
        api = 가짜API()
        self.돌리기('--실행', api=api)
        self.assertEqual(api.불림, ['q121235/synk-audio-diarize', 'q121235/synk-media-studio', 'q121235/synk-bg-studio'])

    def 문제확인(self, 글, **덮기):
        코드, r = self.돌리기('--실행', **덮기)
        self.assertEqual(코드, 2)
        self.assertTrue(any(글 in x for x in r['문제들']), r['문제들'])
        저장 = (self.폴더 / '자동운영.json').read_text('utf-8') + (self.폴더 / '자동운영.jsonl').read_text('utf-8')
        self.assertNotIn(토큰, 저장)
        return r

    def test_고장난_space는_적고_깨우지_않는다(self):
        for 단계 in sorted(자동.고장단계):
            self.깨움불림.clear()
            self.문제확인(단계, api=가짜API({미디어: {'stage': 단계}}))
            self.assertEqual(len(self.깨움불림), 2)

    def test_비공개_space가_열리면_맨앞에_적고_토큰을_안_보낸다(self):
        r = self.문제확인('공개로 열림', api=가짜API({진단: {'private': False}}))
        self.assertTrue(r['문제들'][0].startswith('심각'))
        self.assertEqual([t for _, t in self.깨움불림], [None, 토큰, None])

    def test_공개_space가_비공개면_적는다(self):
        self.문제확인('공개 여부', api=가짜API({배경: {'private': True}}))

    def test_조회_실패여도_나머지를_끝내고_토큰을_가린다(self):
        r = self.문제확인('조회 실패', api=가짜API({진단: {'오류': f'Bearer {토큰} 거절'}}))
        self.assertEqual(len(self.깨움불림), 2)
        self.assertEqual(r['zerogpu']['남은초'], 2000.0)

    def test_동기화_예외와_실패(self):
        def 죽음(**_):
            raise RuntimeError(f'망 오류 {토큰}')
        r = self.문제확인('동기화 오류', 동기화함수=죽음)
        self.assertIn('RuntimeError', r['동기화']['오류'])
        self.assertEqual(len(self.깨움불림), 3)
        self.문제확인('동기화 실패 1건', 동기화함수=lambda **_: 보고(실패=[{'원격': 'a', '오류': f'x {토큰}'}]))
        self.문제확인('읽지 못함', 동기화함수=lambda **_: 보고(원격됨=False))

    def test_추론_85퍼센트와_멈춤(self):
        상태 = {'누적usd': 1.54, '상한usd': 1.8, '남은usd': 0.26, '호출수': 9, '멈춤': False, '멈춤까닭': None}
        self.문제확인('85%', 추론상태함수=lambda: 상태)
        self.assertEqual(self.돌리기('--실행', 추론상태함수=lambda: {**상태, '누적usd': 1.52})[0], 0)
        self.문제확인('추론 멈춤: 402', 추론상태함수=lambda: {**상태, '누적usd': 0.1, '멈춤': True, '멈춤까닭': '402'})

    def test_zerogpu_멈춤과_넘침(self):
        self.문제확인('ZeroGPU 멈춤: 넘침', 멈춤함수=lambda: {'까닭': '넘침'})
        self.문제확인('12초 넘겨', 한도함수=lambda: {'기본': 2400.0, '남은': 0.0, '넘친': 12.0})
        (self.폴더 / '멈춤.json').write_text('{깨짐', 'utf-8')
        self.문제확인('ZeroGPU 멈춤', 멈춤함수=None)      # 실제 도구의 멈춤보기가 깨진 파일에 던지는 오류

    def test_한도_조회_오류는_회차를_막지_않는다(self):
        def 죽음():
            raise SystemExit('로그인이 없다')
        r = self.문제확인('ZeroGPU 한도 조회 실패', 한도함수=죽음, 추론상태함수=죽음)
        self.assertTrue(any('추론 상태 조회 실패' in x for x in r['문제들']))
        self.assertEqual((len(r['문제들']), len(r['스페이스'])), (2, 3))
        self.assertIn('로그인', r['zerogpu']['오류'])
        self.assertIn('로그인', r['추론']['오류'])

    def test_조회_오류의_토큰을_가린다(self):
        def 죽음():
            raise RuntimeError(f'Bearer {토큰}')
        self.문제확인('추론 상태 조회 실패', 추론상태함수=죽음)
        self.문제확인('ZeroGPU 한도 조회 실패', 한도함수=죽음)

    def test_자산_폴더가_없으면_적는다(self):
        파일 = self.폴더 / '파일.txt'
        파일.write_text('x', 'utf-8')
        for 값 in (self.폴더 / '없음', 파일):
            with patch.dict(os.environ, {'SYNK_HF_ASSETS_ROOT': str(값)}):
                r = self.문제확인('SYNK_HF_ASSETS_ROOT')
            self.assertIn('SYNK_HF_ASSETS_ROOT', r['동기화']['오류'])
            self.assertIsNone(r['마지막동기화때'])
        with patch.dict(os.environ, {'SYNK_HF_ASSETS_ROOT': str(self.폴더)}):
            self.assertEqual(self.돌리기('--실행')[0], 0)

    def test_깨우기_실패를_적는다(self):
        for 답, 글 in (({'보냄': True, '코드': 403}, 'HTTP 403'), ({'보냄': True, '코드': 503}, 'HTTP 503'),
                     ({'보냄': False, '오류': '시간 초과'}, '시간 초과'), ({'보냄': True, '코드': None}, '응답 없음')):
            r = self.문제확인(f'{미디어} 깨우기 실패({글}', 깨우기함수=lambda url, tok=None: 답)
            self.assertEqual(len(r['문제들']), 3)
        self.assertEqual(self.돌리기('--실행', 깨우기함수=lambda url, tok=None: {'보냄': True, '코드': 302})[0], 0)

    def test_마지막동기화때는_성공했을_때만_바뀐다(self):
        파일 = self.폴더 / '자동운영.json'
        저장 = lambda: json.loads(파일.read_text('utf-8'))
        self.assertIsNone(self.돌리기('--실행', '--동기화안함')[1]['마지막동기화때'])
        r = self.돌리기('--실행')[1]
        self.assertEqual(r['마지막동기화때'], r['때'])
        옛 = '2026-01-01T06:10:00+09:00'

        def 죽음(**_):
            raise RuntimeError('망')
        파일.write_text(json.dumps({'마지막동기화때': 옛}), 'utf-8')
        for 인자, 덮기 in ((['--동기화안함'], {}), ([], {'동기화함수': 죽음}), ([], {'동기화함수': lambda **_: 보고(실패=[{}])}),
                        ([], {'동기화함수': lambda **_: 보고(원격됨=False)})):
            self.돌리기('--실행', *인자, **덮기)
            self.assertEqual(저장()['마지막동기화때'], 옛)
        with patch.object(자동, '_한도단계', side_effect=RuntimeError('치명')):
            self.assertEqual(self.돌리기('--실행')[0], 1)
        self.assertEqual(저장()['마지막동기화때'], 옛)
        파일.write_text('{깨짐', 'utf-8')
        self.assertIsNone(self.돌리기('--실행', '--동기화안함')[1]['마지막동기화때'])

    def test_저장을_못하면_치명_오류(self):
        막힘 = self.폴더 / '파일'
        막힘.write_text('x', 'utf-8')
        코드, _ = self.돌리기('--실행', 상태폴더경로=막힘)
        self.assertEqual(코드, 1)

    def test_운영_사본에서는_메인_작업본을_찾는다(self):
        메인, 사본 = self.폴더 / 'main', self.폴더 / 'ops'
        깃 = 메인 / '.git' / 'worktrees' / 'ops'
        깃.mkdir(parents=True)
        사본.mkdir()
        (깃 / 'commondir').write_text('../..\n', 'utf-8')
        (사본 / '.git').write_text(f'gitdir: {깃}\n', 'utf-8')
        self.assertEqual(자동.공용작업본(사본), 메인.resolve())
        self.assertEqual(자동.공용작업본(메인), 메인)


class 깨우기HTTP(바탕):
    def 실제깨움(self, 웹):
        return lambda url, tok=None: 자동.깨우기(url, tok, 처리기들=(웹,))

    def test_공개_space에는_토큰을_안_붙인다(self):
        웹 = 가짜웹()
        self.돌리기('--실행', 깨우기함수=self.실제깨움(웹))
        self.assertEqual([a for _, a in 웹.요청], [f'Bearer {토큰}', f'Bearer {토큰}', None])
        self.assertEqual(웹.요청[2][0], 'https://q121235-synk-bg-studio.hf.space/')

    def test_다른_호스트로_넘겨지면_토큰을_뗀다(self):
        시작 = 'https://q121235-synk-media-studio.hf.space/'
        for 갈곳, 기대 in (('https://evil.example/', None), ('https://other.hf.space/', None),
                      (시작[:-1] + ':8443/', None), (시작 + 'ok', f'Bearer {토큰}')):
            웹 = 가짜웹({시작: 갈곳})
            자동.깨우기(시작, 토큰, 처리기들=(웹,))
            self.assertEqual(웹.요청, [(시작, f'Bearer {토큰}'), (갈곳, 기대)])

    def test_https_밖으로_넘겨져도_뗀다(self):
        req = urllib.request.Request('https://a.hf.space/', headers={'Authorization': 'Bearer x'})
        새 = 자동.토큰안새는리다이렉트().redirect_request(req, None, 302, '', {}, 'http://a.hf.space/')
        self.assertIsNone(새.get_header('Authorization'))

    def test_오류에_토큰이_안_샌다(self):
        class 터짐(urllib.request.HTTPSHandler):
            def https_open(self, req):
                raise OSError(f'실패 Bearer {토큰}')
        r = 자동.깨우기('https://a.hf.space/', 토큰, 처리기들=(터짐(),))
        self.assertFalse(r['보냄'])
        self.assertNotIn(토큰, json.dumps(r))

    def test_주소(self):
        기본 = 'https://me-a-b.hf.space/'
        for host in (None, 'http://x.hf.space', 'https://evil.example', 'https://u@x.hf.space', 'https://x.hf.space.evil.com', 'https://['):
            self.assertEqual(자동.스페이스주소('Me/A_b', host), 기본)
        self.assertEqual(자동.스페이스주소('Me/A_b', 'https://x.hf.space'), 'https://x.hf.space/')


if __name__ == '__main__':
    unittest.main()
