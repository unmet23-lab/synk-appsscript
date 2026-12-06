# python -X utf8 -B tests/드라이브로그인.test.py — 백업 전용 드라이브 로그인 도구(tools/복원/드라이브로그인.py)를 가짜 구글 응답과 진짜 루프백 서버로 본다. 진짜 구글은 부르지 않는다.
import base64
import errno
import hashlib
import http.client
import importlib.util
import io
import json
import os
import shutil
import stat
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, urlencode, urlsplit

REPO = Path(__file__).resolve().parents[1]
TOOL = REPO / 'tools' / '복원'
sys.path.insert(0, str(TOOL))
spec = importlib.util.spec_from_file_location('드라이브로그인', TOOL / '드라이브로그인.py')
L = importlib.util.module_from_spec(spec)
sys.modules['드라이브로그인'] = L
spec.loader.exec_module(L)
spec2 = importlib.util.spec_from_file_location('드라이브_시험', TOOL / '드라이브.py')
D = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(D)

# 모두 시험용 가짜 값이다
CLIENT = {'client_id': '123456-fake.apps.googleusercontent.com', 'client_secret': 'GOCSPX-FakeSecretValue0123456789', 'project_id': 'fake-proj'}
ACCESS = 'ya29.FakeAccessToken0123456789abcdef'
REFRESH = '1//0gFakeRefreshToken0123456789abcdef'
SECRETS = (CLIENT['client_secret'], ACCESS, REFRESH)


class Resp:
    def __init__(self, status, body):
        self.status_code, self.body = status, body

    def json(self):
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


class FakeGoogle:
    """토큰 교환 · about · tokeninfo를 흉내 낸다. 바꾸고 싶은 칸만 고쳐 쓴다."""

    def __init__(self, email='77yuhbs@gmail.com', aud=None, scope=L.DRIVE_SCOPE, rt_exp=None, token_status=200, refresh=REFRESH, token_body=None):
        self.email, self.aud, self.scope, self.rt_exp, self.token_status, self.refresh = email, aud or CLIENT['client_id'], scope, rt_exp, token_status, refresh
        self.token_body = token_body
        self.calls = []
        self.token_calls = 0

    def post(self, url, data=None, **kw):
        self.calls.append(('POST', url, data))
        self.token_calls += 1
        if self.token_body is not None:
            return Resp(self.token_status, self.token_body)
        body = {'access_token': ACCESS, 'expires_in': 3599, 'scope': self.scope, 'token_type': 'Bearer'}
        if self.refresh:
            body['refresh_token'] = self.refresh
        if self.rt_exp is not None:
            body['refresh_token_expires_in'] = self.rt_exp
        return Resp(self.token_status, body)

    def get(self, url, params=None, headers=None, **kw):
        self.calls.append(('GET', url, params))
        if url == L.ABOUT_URL:
            assert headers['Authorization'] == 'Bearer ' + ACCESS
            return Resp(200, {'user': {'emailAddress': self.email}})
        if url == L.TOKENINFO_URL:
            return Resp(200, {'aud': self.aud, 'issued_to': self.aud, 'scope': self.scope, 'expires_in': '3599'})
        raise AssertionError(url)


class Base(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix='드라이브로그인시험'))
        self.dest = self.base / '.synk-drive-77yuhbs' / 'drive-oauth.json'

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def assertNoSecrets(self, text):
        for s in SECRETS:
            self.assertNotIn(s, text)


class Pieces(Base):
    def test_pkce_s256(self):
        verifier, challenge = L.pkce_pair()
        self.assertGreaterEqual(len(verifier), 43)
        want = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        self.assertEqual(challenge, want)
        self.assertNotEqual(L.pkce_pair()[0], verifier)

    def test_read_client_both_shapes(self):
        a = self.base / 'a.json'
        a.write_text(json.dumps({'installed': CLIENT}), encoding='utf-8')
        b = self.base / 'b.json'
        b.write_text(json.dumps(CLIENT), encoding='utf-8')
        self.assertEqual(L.read_client(a), CLIENT)
        self.assertEqual(L.read_client(b), CLIENT)
        c = self.base / 'c.json'
        c.write_text(json.dumps({'installed': {'client_id': 'x', 'client_secret': ' '}}), encoding='utf-8')
        with self.assertRaisesRegex(L.LoginError, 'CLIENT_INVALID'):
            L.read_client(c)
        with self.assertRaisesRegex(L.LoginError, 'CLIENT_UNREADABLE'):
            L.read_client(self.base / '없음.json')

    def test_auth_url_has_pkce_offline_and_hint(self):
        url = L.auth_url(CLIENT['client_id'], 'http://127.0.0.1:5/callback', [L.DRIVE_SCOPE], 'st', 'ch', '77yuhbs@gmail.com')
        q = parse_qs(urlsplit(url).query)
        self.assertEqual(q['code_challenge_method'], ['S256'])
        self.assertEqual(q['access_type'], ['offline'])
        self.assertEqual(q['prompt'], ['select_account consent'])
        self.assertEqual(q['login_hint'], ['77yuhbs@gmail.com'])
        self.assertNoSecrets(url)


class Exchange(Base):
    def run_ok(self, google, **kw):
        return L.exchange_and_save(CLIENT, 'code-1', 'verifier-1', 'http://127.0.0.1:9/callback', '77YUHBS@gmail.com', [L.DRIVE_SCOPE], self.dest, session=google, **kw)

    def test_saves_token_without_claiming_permanent(self):
        google = FakeGoogle()
        summary = self.run_ok(google)
        # 만료 칸이 없어도 영구 토큰이라 단정하지 않는다(외부 Testing 앱은 칸을 빼고도 7일 만료를 건다) — GA1 · CA1
        self.assertNotIn('permanentRefreshToken', summary)
        self.assertIs(summary['expiryFieldPresent'], False)
        self.assertIsNone(summary['refreshTokenExpiresIn'])
        self.assertIn('In production', summary['note'])
        self.assertNotIn('warning', summary)
        self.assertNoSecrets(json.dumps(summary))
        saved = json.loads(self.dest.read_text(encoding='utf-8'))
        self.assertEqual(saved['refresh_token'], REFRESH)
        self.assertNotIn('permanentRefreshToken', saved)
        self.assertIs(saved['expiryFieldPresent'], False)
        self.assertIn('refreshTokenExpiresIn', saved)
        self.assertIsNone(saved['refreshTokenExpiresIn'])
        self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])  # 임시 파일이 남지 않는다
        # 백업 도구가 그대로 읽는다
        self.assertEqual(D.read_cred(self.dest, self.base / '없는clasp.json'),
                         {'client_id': CLIENT['client_id'], 'client_secret': CLIENT['client_secret'], 'refresh_token': REFRESH})
        sent = google.calls[0][2]
        self.assertEqual(sent['code_verifier'], 'verifier-1')
        self.assertEqual(sent['grant_type'], 'authorization_code')

    def test_expiring_token_refused_by_default(self):
        google = FakeGoogle(rt_exp=604799)
        with self.assertRaises(L.LoginError) as got:
            self.run_ok(google)
        self.assertEqual(str(got.exception), 'REFRESH_TOKEN_EXPIRES')
        self.assertFalse(self.dest.parent.exists() and any(self.dest.parent.iterdir()))

    def test_expiring_token_saved_only_when_allowed(self):
        summary = self.run_ok(FakeGoogle(rt_exp=604799), allow_expiring=True)
        self.assertIs(summary['expiryFieldPresent'], True)
        self.assertEqual(summary['refreshTokenExpiresIn'], 604799)
        self.assertIn('REFRESH_TOKEN_EXPIRES', summary['warning'])
        self.assertNotIn('note', summary)
        saved = json.loads(self.dest.read_text(encoding='utf-8'))
        self.assertIs(saved['expiryFieldPresent'], True)
        self.assertEqual(saved['refreshTokenExpiresIn'], 604799)

    def test_non_object_token_response_fails_cleanly(self):
        for body in ([], 'ya29.문자열', None, 7):
            with self.subTest(body=body):
                with self.assertRaises(L.LoginError) as got:  # AttributeError가 새지 않는다
                    self.run_ok(FakeGoogle(token_body=body if body is not None else ValueError('json 아님')))
                self.assertEqual(str(got.exception), 'TOKEN_EXCHANGE_INVALID')
                self.assertFalse(self.dest.exists())

    def test_cli_allow_expiring_reaches_exchange(self):
        client = self.base / 'client.json'
        client.write_text(json.dumps({'installed': CLIENT}), encoding='utf-8')
        seen = []
        real = L.make_server

        def spy(flow, **kw):
            seen.append(kw.get('allow_expiring'))
            return real(flow, **kw)

        with mock.patch.object(L, 'make_server', spy):
            L.main(['77yuhbs', '--client', str(client), '--wait', '0'], out=io.StringIO())
            L.main(['77yuhbs', '--client', str(client), '--wait', '0', '--allow-expiring'], out=io.StringIO())
        self.assertEqual(seen, [False, True])

    def test_refusals_do_not_write(self):
        cases = [
            (FakeGoogle(email='someone.else@example.com'), 'ACCOUNT_MISMATCH'),
            (FakeGoogle(aud='999-other.apps.googleusercontent.com'), 'AUDIENCE_MISMATCH'),
            (FakeGoogle(scope='https://www.googleapis.com/auth/drive.file'), 'SCOPE_MISSING'),
            (FakeGoogle(refresh=None), 'TOKEN_MISSING'),
            (FakeGoogle(token_status=400), 'TOKEN_EXCHANGE_HTTP_400'),
        ]
        for google, code in cases:
            with self.subTest(code=code):
                with self.assertRaises(L.LoginError) as got:
                    self.run_ok(google)
                self.assertEqual(str(got.exception), code)
                self.assertNoSecrets(str(got.exception))
                self.assertFalse(self.dest.exists())


class WriteAtomic(Base):
    def test_creates_private_unique_tmp_with_excl(self):
        real_open = os.open
        opened = []

        def spy(path, flags, mode=0o777, *a, **k):
            opened.append((Path(path).name, flags, mode))
            return real_open(path, flags, mode, *a, **k)

        with mock.patch.object(L.os, 'open', spy):
            L.write_atomic(self.dest, {'a': 1})
            L.write_atomic(self.dest, {'a': 2})
        self.assertEqual(len(opened), 2)
        names = [n for n, _, _ in opened]
        self.assertNotEqual(names[0], names[1])
        for name, flags, mode in opened:
            self.assertRegex(name, rf'^drive-oauth\.json\.{os.getpid()}\.[0-9a-f]{{12}}\.tmp$')
            self.assertEqual(mode, 0o600)
            self.assertTrue(flags & os.O_EXCL and flags & os.O_CREAT)
        self.assertEqual(json.loads(self.dest.read_text(encoding='utf-8')), {'a': 2})
        self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])
        if os.name != 'nt':
            self.assertEqual(stat.S_IMODE(self.dest.stat().st_mode), 0o600)

    def test_concurrent_writers_do_not_collide(self):
        errors = []

        def write(i):
            try:
                L.write_atomic(self.dest, {'n': i})
            except Exception as e:  # noqa: BLE001
                errors.append(repr(e))

        threads = [threading.Thread(target=write, args=(i,)) for i in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        self.assertIn(json.loads(self.dest.read_text(encoding='utf-8'))['n'], range(8))
        self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])

    def test_replace_retries_on_windows_sharing_violation(self):
        real = os.replace
        fails = [PermissionError(13, '잠김'), OSError(errno.EBUSY, '바쁨'), OSError(errno.EACCES, '거절')]
        waits = []

        def flaky(a, b):
            if fails:
                raise fails.pop(0)
            return real(a, b)

        with mock.patch.object(L.os, 'replace', flaky):
            L.write_atomic(self.dest, {'ok': True}, sleep=waits.append)
        self.assertEqual(waits, [L.REPLACE_WAIT] * 3)
        self.assertEqual(json.loads(self.dest.read_text(encoding='utf-8')), {'ok': True})
        self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])

    def test_oserror_becomes_save_failed_and_cleans_tmp(self):
        self.dest.parent.mkdir(parents=True)
        self.dest.write_text('옛 판', encoding='utf-8')
        cases = [
            ('replace-locked-forever', 'replace', lambda *a: (_ for _ in ()).throw(PermissionError(13, '잠김'))),
            ('disk-full', 'replace', lambda *a: (_ for _ in ()).throw(OSError(errno.ENOSPC, '꽉 참'))),
            ('fsync', 'fsync', lambda *a: (_ for _ in ()).throw(OSError(errno.EIO, '입출력'))),
        ]
        for label, name, fn in cases:
            with self.subTest(label), mock.patch.object(L.os, name, fn):
                with self.assertRaises(L.LoginError) as got:
                    L.write_atomic(self.dest, {'새': 1}, sleep=lambda s: None)
                self.assertEqual(str(got.exception), 'SAVE_FAILED')
                self.assertIsNone(got.exception.__cause__)
                self.assertEqual(self.dest.read_text(encoding='utf-8'), '옛 판')
                self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])
        # 폴더 자리에 파일이 있어 mkdir가 실패해도 SAVE_FAILED
        blocker = self.base / '막힘'
        blocker.write_text('x', encoding='utf-8')
        with self.assertRaisesRegex(L.LoginError, 'SAVE_FAILED'):
            L.write_atomic(blocker / 'drive-oauth.json', {'a': 1})


class Loopback(Base):
    """진짜 127.0.0.1 서버에 콜백을 보낸다. 구글 쪽만 가짜다."""

    def start(self, google, email='77yuhbs@gmail.com', **kw):
        self.flow = L.Flow('77yuhbs', email, self.dest, CLIENT, [L.DRIVE_SCOPE])
        self.server = L.make_server(self.flow, session=google, **kw)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def hit(self, path, method='GET', host=None):
        conn = http.client.HTTPConnection(L.HOST, self.flow.port, timeout=10)
        conn.putrequest(method, path, skip_host=True)
        conn.putheader('Host', host or f'{L.HOST}:{self.flow.port}')
        conn.endheaders()
        r = conn.getresponse()
        body = r.read().decode('utf-8')
        conn.close()
        self.assertNoSecrets(body)
        return r.status, body

    def callback(self, state=None, code='code-1'):
        return CALLBACK_PATH + '?' + urlencode({'state': self.flow.state if state is None else state, 'code': code})

    def test_good_callback_saves_and_page_has_no_secrets(self):
        google = FakeGoogle()
        self.start(google)
        self.assertIn('redirect_uri=http%3A%2F%2F127.0.0.1%3A' + str(self.flow.port), self.flow.url())
        status, body = self.hit(self.callback())
        self.assertEqual(status, 200, body)
        self.assertTrue(self.flow.done.wait(5))
        self.assertIs(self.flow.result['expiryFieldPresent'], False)
        self.assertTrue(self.dest.exists())

    def test_revisit_does_not_exchange_or_rewrite(self):
        # 같은 주소로 다시 와도(새로고침 · 뒤로 가기) 토큰 교환은 한 번, 파일은 그대로다 — GA9 · CA5
        google = FakeGoogle()
        self.start(google)
        self.assertEqual(self.hit(self.callback())[0], 200)
        self.assertTrue(self.flow.done.wait(5))
        before = self.dest.read_bytes()
        mtime = self.dest.stat().st_mtime_ns
        for code in ('code-1', 'code-2'):
            status, body = self.hit(self.callback(code=code))
            self.assertEqual(status, 200)
            self.assertIn('이미 저장했습니다', body)
        self.assertEqual(google.token_calls, 1)
        self.assertEqual(self.dest.read_bytes(), before)
        self.assertEqual(self.dest.stat().st_mtime_ns, mtime)

    def test_callback_after_closing_is_refused_without_writing(self):
        google = FakeGoogle()
        self.start(google)
        self.dest.parent.mkdir(parents=True)
        self.dest.write_text('옛 판', encoding='utf-8')
        with self.flow.lock:
            self.flow.closing = True
        status, body = self.hit(self.callback())
        self.assertEqual(status, 408)
        self.assertIn('TIMEOUT', body)
        self.assertEqual(google.token_calls, 0)
        self.assertEqual(self.dest.read_text(encoding='utf-8'), '옛 판')
        self.assertFalse(self.flow.done.is_set())

    def test_done_is_set_only_after_reply_and_on_done(self):
        # 메인 스레드가 done을 보고 끝내기 전에 응답과 저장 알림이 끝나 있어야 한다 — GA5 · CA3
        gate, seen = threading.Event(), []

        def on_done(flow):
            seen.append(flow.done.is_set())
            gate.wait(5)

        self.start(FakeGoogle(), on_done=on_done)
        status, _ = self.hit(self.callback())  # on_done이 막혀 있는 동안에도 응답은 이미 왔다
        self.assertEqual(status, 200)
        self.assertFalse(self.flow.done.is_set())
        gate.set()
        self.assertTrue(self.flow.done.wait(5))
        self.assertEqual(seen, [False])

    def test_closing_waits_for_exchange_in_progress(self):
        # 마감은 lock을 잡으므로 교환 중인 콜백이 끝날 때까지 기다리고, 그 결과가 보고에 들어간다
        started, release = threading.Event(), threading.Event()

        def slow_exchange(*a, **k):
            started.set()
            release.wait(5)
            return L.exchange_and_save(*a, **k)

        self.start(FakeGoogle(), exchange=slow_exchange)
        got = {}
        caller = threading.Thread(target=lambda: got.setdefault('r', self.hit(self.callback())))
        caller.start()
        self.assertTrue(started.wait(5))
        closed = {}

        def close():
            with self.flow.lock:
                self.flow.closing = True
                closed['done'] = self.flow.done.is_set()

        closer = threading.Thread(target=close)
        closer.start()
        closer.join(0.2)
        self.assertTrue(closer.is_alive())  # 교환이 끝날 때까지 마감이 기다린다
        release.set()
        closer.join(5)
        caller.join(5)
        self.assertEqual(closed, {'done': True})
        self.assertEqual(got['r'][0], 200)
        self.assertTrue(self.dest.exists())

    def test_duplicate_params_rejected(self):
        google = FakeGoogle()
        self.start(google)
        for extra in ({'code': ['a', 'b']}, {'state': [self.flow.state, self.flow.state]}, {'error': ['x', 'y']}):
            q = {'state': [self.flow.state], 'code': ['c'], **extra}
            status, body = self.hit(CALLBACK_PATH + '?' + urlencode(q, doseq=True))
            with self.subTest(extra=list(extra)):
                self.assertEqual(status, 400)
                self.assertIn('DUPLICATE_PARAM', body)
        self.assertEqual(google.token_calls, 0)
        self.assertFalse(self.dest.exists())

    def test_unexpected_error_is_500_without_details(self):
        def boom(*a, **k):
            raise RuntimeError('비밀 ' + REFRESH)

        self.start(FakeGoogle(), exchange=boom)
        status, body = self.hit(self.callback())  # hit이 본문에 비밀값이 없음을 본다
        self.assertEqual(status, 500)
        self.assertIn('UNEXPECTED_ERROR', body)
        self.assertNotIn('Traceback', body)
        self.assertEqual(self.flow.errors, ['UNEXPECTED_ERROR'])
        self.assertFalse(self.flow.done.is_set())

    def test_state_mismatch_rejected(self):
        google = FakeGoogle()
        self.start(google)
        status, body = self.hit(self.callback(state='남의-state'))
        self.assertEqual(status, 400)
        self.assertIn('STATE_MISMATCH', body)
        self.assertEqual(google.calls, [])
        self.assertFalse(self.dest.exists())
        self.assertFalse(self.flow.done.is_set())

    def test_email_mismatch_rejected_without_file(self):
        self.start(FakeGoogle(email='wrong@example.com'))
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('ACCOUNT_MISMATCH', body)
        self.assertFalse(self.dest.exists())
        self.assertFalse(self.flow.done.is_set())

    def test_audience_mismatch_rejected(self):
        self.start(FakeGoogle(aud='999-other.apps.googleusercontent.com'))
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('AUDIENCE_MISMATCH', body)
        self.assertFalse(self.dest.exists())

    def test_wrong_path_method_and_host(self):
        google = FakeGoogle()
        self.start(google)
        self.assertEqual(self.hit('/other?' + urlencode({'state': self.flow.state, 'code': 'c'}))[0], 404)
        self.assertEqual(self.hit(self.callback(), method='POST')[0], 405)
        self.assertEqual(self.hit(self.callback(), host=f'localhost:{self.flow.port}')[0], 400)
        self.assertEqual(self.hit(self.callback(), host='evil.example')[0], 400)
        self.assertEqual(google.calls, [])
        self.assertFalse(self.dest.exists())


CALLBACK_PATH = L.CALLBACK


class Main(Base):
    def test_ready_output_and_timeout_print_no_secrets(self):
        client = self.base / 'client.json'
        client.write_text(json.dumps({'installed': CLIENT}), encoding='utf-8')
        out = io.StringIO()
        opened = []
        code = L.main(['all', '--client', str(client), '--wait', '0.2', '--open'], out=out, opener=opened.append)
        self.assertEqual(code, 1)
        lines = [json.loads(x) for x in out.getvalue().splitlines()]
        self.assertEqual(lines[0]['status'], 'READY')
        self.assertEqual([a['account'] for a in lines[0]['accounts']], ['77yuhbs', 'unmet23'])
        ports = [a['port'] for a in lines[0]['accounts']]
        self.assertEqual(len(set(ports)), 2)
        self.assertEqual(len(opened), 2)
        self.assertEqual(lines[-1]['status'], 'incomplete')
        self.assertEqual([r['errors'] for r in lines[-1]['results']], [['TIMEOUT'], ['TIMEOUT']])
        self.assertNoSecrets(out.getvalue())

    def test_main_marks_flows_closing_before_shutdown(self):
        client = self.base / 'client.json'
        client.write_text(json.dumps({'installed': CLIENT}), encoding='utf-8')
        flows, order = [], []
        real_flow, real_make = L.Flow, L.make_server

        def flow_spy(*a, **k):
            f = real_flow(*a, **k)
            flows.append(f)
            return f

        def make_spy(flow, **kw):
            server = real_make(flow, **kw)
            real_shutdown = server.shutdown

            def shutdown():
                order.append(('shutdown', flow.closing))
                real_shutdown()
            server.shutdown = shutdown
            return server

        with mock.patch.object(L, 'Flow', flow_spy), mock.patch.object(L, 'make_server', make_spy):
            L.main(['all', '--client', str(client), '--wait', '0'], out=io.StringIO())
        self.assertEqual(order, [('shutdown', True), ('shutdown', True)])
        self.assertTrue(all(f.closing for f in flows))

    def test_bad_client_reports_without_values(self):
        client = self.base / 'client.json'
        client.write_text('{깨짐', encoding='utf-8')
        out = io.StringIO()
        self.assertEqual(L.main(['77yuhbs', '--client', str(client), '--wait', '0'], out=out), 2)
        self.assertIn('CLIENT_UNREADABLE', out.getvalue())


if __name__ == '__main__':
    unittest.main(verbosity=1)
