# python -X utf8 -B tests/드라이브로그인.test.py — 백업 전용 드라이브 로그인 도구(tools/복원/드라이브로그인.py)를 가짜 구글 응답과 진짜 루프백 서버로 본다. 진짜 구글은 부르지 않는다.
import base64
import contextlib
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
# 도구는 이 주소를 부르지 않는다. 부르면 그 계정이 이 client_id에 준 동의 전체가 지워지므로, 가짜 구글이 받아 기록만 해 두고 시험이 0건임을 본다.
REVOKE_URL = 'https://oauth2.googleapis.com/revoke'


class Resp:
    def __init__(self, status, body):
        self.status_code, self.body = status, body

    def json(self):
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


class FakeGoogle:
    """토큰 교환 · about · tokeninfo를 흉내 낸다. 바꾸고 싶은 칸만 고쳐 쓴다."""

    def __init__(self, email='backup@example.com', aud=None, scope=L.DRIVE_SCOPE, rt_exp=None, token_status=200, refresh=REFRESH, token_body=None):
        self.email, self.aud, self.scope, self.rt_exp, self.token_status, self.refresh = email, aud or CLIENT['client_id'], scope, rt_exp, token_status, refresh
        self.token_body = token_body
        self.calls = []
        self.token_calls = 0
        self.about_status = 200  # 숫자 대신 예외를 넣으면 about 요청이 연결 오류를 낸다
        self.about_reason = None  # 'accessNotConfigured' · 'userRateLimitExceeded'처럼 Google 오류 본문의 reason

    def post(self, url, data=None, **kw):
        assert 'params' not in kw
        self.calls.append(('POST', url, data))
        if url == L.TOKENINFO_URL:
            assert data == {'access_token': ACCESS}
            return Resp(200, {'aud': self.aud, 'scope': self.scope})
        if url == REVOKE_URL:
            return Resp(200, {})
        assert url == L.TOKEN_URL
        self.token_calls += 1
        if isinstance(self.token_status, Exception):
            raise self.token_status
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
            if isinstance(self.about_status, Exception):
                raise self.about_status
            if self.about_reason is not None:
                return Resp(self.about_status, {'error': {'code': self.about_status, 'message': ACCESS,
                                                          'errors': [{'reason': self.about_reason, 'message': ACCESS}]}})
            return Resp(self.about_status, {'user': {'emailAddress': self.email}, 'irrelevant': ACCESS})
        raise AssertionError(url)


class Base(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix='드라이브로그인시험'))
        self.dest = self.base / '.synk-drive-77yuhbs' / 'drive-oauth.json'

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def assertNoRevoke(self, google):
        self.assertEqual([call for call in google.calls if call[1] == REVOKE_URL], [])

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
        url = L.auth_url(CLIENT['client_id'], 'http://127.0.0.1:5/callback', [L.DRIVE_SCOPE], 'st', 'ch', 'backup@example.com')
        q = parse_qs(urlsplit(url).query)
        self.assertEqual(q['code_challenge_method'], ['S256'])
        self.assertEqual(q['access_type'], ['offline'])
        self.assertEqual(q['prompt'], ['select_account consent'])
        self.assertEqual(q['login_hint'], ['backup@example.com'])
        self.assertNoSecrets(url)


class Exchange(Base):
    def run_ok(self, google, **kw):
        return L.exchange_and_save(CLIENT, 'code-1', 'verifier-1', 'http://127.0.0.1:9/callback', 'BACKUP@example.com', [L.DRIVE_SCOPE], self.dest, session=google, **kw)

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
        self.assertEqual(google.calls[1:], [
            ('POST', 'https://oauth2.googleapis.com/tokeninfo', {'access_token': ACCESS}),
            ('GET', L.ABOUT_URL, {'fields': 'user(emailAddress)'}),
        ])

    def test_expiring_token_refused_by_default(self):
        google = FakeGoogle(rt_exp=604799)
        with self.assertRaises(L.LoginError) as got:
            self.run_ok(google)
        self.assertEqual(str(got.exception), 'REFRESH_TOKEN_EXPIRES')
        self.assertNoRevoke(google)
        self.assertFalse(self.dest.parent.exists() and any(self.dest.parent.iterdir()))

    def test_expiring_token_saved_only_when_allowed(self):
        google = FakeGoogle(rt_exp=604799)
        summary = self.run_ok(google, allow_expiring=True)
        self.assertNoRevoke(google)
        self.assertIs(summary['expiryFieldPresent'], True)
        self.assertEqual(summary['refreshTokenExpiresIn'], 604799)
        self.assertIn('REFRESH_TOKEN_EXPIRES', summary['warning'])
        self.assertNotIn('note', summary)
        saved = json.loads(self.dest.read_text(encoding='utf-8'))
        self.assertIs(saved['expiryFieldPresent'], True)
        self.assertEqual(saved['refreshTokenExpiresIn'], 604799)

    def test_missing_access_token_is_refused_without_revoke(self):
        google = FakeGoogle(token_body={'refresh_token': REFRESH})
        with self.assertRaisesRegex(L.LoginError, '^TOKEN_MISSING$'):
            self.run_ok(google)
        self.assertNoRevoke(google)
        self.assertFalse(self.dest.exists())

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
            (FakeGoogle(token_status=L.requests.ConnectionError('x')), 'TOKEN_EXCHANGE_UNREACHABLE'),
            (FakeGoogle(rt_exp=604799), 'REFRESH_TOKEN_EXPIRES'),
            (FakeGoogle(token_body={'refresh_token': REFRESH}), 'TOKEN_MISSING'),
        ]
        about_down = FakeGoogle()
        about_down.about_status = L.requests.ConnectionError('x')
        about_403 = FakeGoogle()
        about_403.about_status = 403
        api_off = FakeGoogle()
        api_off.about_status, api_off.about_reason = 403, 'accessNotConfigured'
        rate = FakeGoogle()
        rate.about_status, rate.about_reason = 403, 'userRateLimitExceeded'
        cases += [(about_down, 'VERIFY_UNREACHABLE'), (about_403, 'ABOUT_HTTP_403'), (api_off, 'DRIVE_API_DISABLED'),
                  (rate, 'ABOUT_HTTP_403'), (FakeGoogle(), 'SAVE_FAILED')]
        # 범위가 빠진 토큰은 about이 403을 내도 tokeninfo에서 먼저 SCOPE_MISSING으로 걸린다
        narrow = FakeGoogle(scope='https://www.googleapis.com/auth/drive.file')
        narrow.about_status, narrow.about_reason = 403, 'insufficientPermissions'
        cases.append((narrow, 'SCOPE_MISSING'))
        for google, code in cases:
            with self.subTest(code=code):
                save = mock.patch.object(L, 'write_atomic', side_effect=L.LoginError('SAVE_FAILED')) if code == 'SAVE_FAILED' else contextlib.nullcontext()
                with save:
                    with self.assertRaises(L.LoginError) as got:
                        self.run_ok(google)
                self.assertEqual(str(got.exception), code)
                self.assertNoSecrets(str(got.exception))
                self.assertFalse(self.dest.exists())
                self.assertNoRevoke(google)  # 거절 사유와 상관없이 Google revoke는 한 번도 나가지 않는다
                verify = [call[1] for call in google.calls if call[1] in (L.TOKENINFO_URL, L.ABOUT_URL)]
                if verify:
                    self.assertEqual(verify[0], L.TOKENINFO_URL)  # 발급 앱 · 범위를 계정 확인보다 먼저 본다
                if code in ('AUDIENCE_MISMATCH', 'SCOPE_MISSING'):
                    self.assertNotIn(L.ABOUT_URL, verify)

    def test_refusal_preserves_previous_file_without_revoke(self):
        # 이미 운영 중인 정상 토큰이 있는 계정에서 다시 로그인하다 거절돼도 기존 파일과 Google 동의가 그대로 남는다 — CA1
        self.dest.parent.mkdir()
        self.dest.write_text('previous', encoding='utf-8')
        cases = [(FakeGoogle(rt_exp=1), 'REFRESH_TOKEN_EXPIRES'), (FakeGoogle(email='other@example.com'), 'ACCOUNT_MISMATCH'),
                 (FakeGoogle(aud='other-client'), 'AUDIENCE_MISMATCH')]
        for google, code in cases:
            with self.subTest(code=code):
                with self.assertRaises(L.LoginError) as got:
                    self.run_ok(google)
                self.assertEqual(str(got.exception), code)
                self.assertNoRevoke(google)
                self.assertEqual(self.dest.read_text(encoding='utf-8'), 'previous')
                self.assertEqual([p.name for p in self.dest.parent.iterdir()], ['drive-oauth.json'])


class WriteAtomic(Base):
    def test_non_oserror_after_writing_cleans_only_own_tmp(self):
        self.dest.parent.mkdir()
        self.dest.write_text('previous', encoding='utf-8')
        with mock.patch.object(L, '_replace_retrying', side_effect=RuntimeError('interrupted')):
            with self.assertRaises(RuntimeError):
                L.write_atomic(self.dest, {'refresh_token': REFRESH})
        self.assertEqual(list(self.dest.parent.iterdir()), [self.dest])
        self.assertEqual(self.dest.read_text(encoding='utf-8'), 'previous')
        existing = self.dest.with_name(f'{self.dest.name}.{os.getpid()}.collision.tmp')
        existing.write_text('other writer', encoding='utf-8')
        with mock.patch.object(L.secrets, 'token_hex', return_value='collision'):
            with self.assertRaisesRegex(L.LoginError, 'SAVE_FAILED'):
                L.write_atomic(self.dest, {})
        self.assertEqual(existing.read_text(encoding='utf-8'), 'other writer')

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

    def start(self, google, email='backup@example.com', **kw):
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

    def test_saved_result_is_reported_even_if_browser_reply_raises(self):
        notified = []
        self.start(FakeGoogle(), on_done=lambda flow: notified.append(flow.result))
        handler = self.server.RequestHandlerClass
        reply = handler.reply

        def broken_reply(request, *args):
            reply(request, *args)
            raise RuntimeError('response interrupted')

        with mock.patch.object(handler, 'reply', broken_reply):
            self.assertEqual(self.hit(self.callback())[0], 200)
            self.assertTrue(self.flow.done.wait(2))
        self.assertTrue(self.dest.exists())
        self.assertEqual(notified, [self.flow.result])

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
        self.assertTrue(self.flow.done.wait(2))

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
        google = FakeGoogle(email='wrong@example.com')
        self.start(google)
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('ACCOUNT_MISMATCH', body)
        self.assertFalse(self.dest.exists())
        self.assertFalse(self.flow.done.is_set())
        google.email = self.flow.email
        self.assertEqual(self.hit(self.callback(code='correct-account'))[0], 200)
        self.assertTrue(self.flow.done.wait(2))
        self.assertTrue(self.dest.exists())

    def test_account_mismatch_refresh_does_not_end_flow(self):
        # 잘못된 계정 화면을 새로고침하면 이미 쓴 code가 다시 와서 400이 난다. 그래도 흐름은 살아 있어 올바른 계정으로 끝낼 수 있다 — CA2
        google = FakeGoogle(email='wrong@example.com')
        self.start(google)
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('ACCOUNT_MISMATCH', body)
        google.email, google.token_status = self.flow.email, 400  # 같은 code 재사용을 구글이 거절한다
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('TOKEN_EXCHANGE_HTTP_400', body)
        self.assertFalse(self.flow.done.is_set())
        self.assertIsNone(self.flow.error)
        google.token_status = 200
        self.assertEqual(self.hit(self.callback(code='correct-account'))[0], 200)
        self.assertTrue(self.flow.done.wait(2))
        self.assertTrue(self.dest.exists())
        self.assertEqual(self.flow.errors, ['ACCOUNT_MISMATCH', 'TOKEN_EXCHANGE_HTTP_400'])
        self.assertNoRevoke(google)

    def test_transient_errors_do_not_end_flow(self):
        google = FakeGoogle()
        self.start(google)
        google.about_status = L.requests.ConnectionError('x')
        status, body = self.hit(self.callback(code='c1'))
        self.assertEqual((status, 'VERIFY_UNREACHABLE' in body), (400, True))
        google.about_status = 200
        google.token_status = L.requests.ConnectionError('x')
        status, body = self.hit(self.callback(code='c2'))
        self.assertEqual((status, 'TOKEN_EXCHANGE_UNREACHABLE' in body), (400, True))
        self.assertFalse(self.flow.done.is_set())
        self.assertIsNone(self.flow.error)
        self.assertFalse(self.dest.exists())
        google.token_status = 200
        self.assertEqual(self.hit(self.callback(code='c3'))[0], 200)
        self.assertTrue(self.flow.done.wait(2))
        self.assertTrue(self.dest.exists())
        self.assertEqual(self.flow.errors, ['VERIFY_UNREACHABLE', 'TOKEN_EXCHANGE_UNREACHABLE'])
        self.assertNoRevoke(google)

    def test_rate_limited_about_does_not_end_flow(self):
        # about의 호출 한도 403은 API가 꺼진 것이 아니다. 흐름을 끝내지 않고, 한도가 풀린 뒤 다시 오면 저장한다 — GA1
        google = FakeGoogle()
        google.about_status, google.about_reason = 403, 'userRateLimitExceeded'
        self.start(google)
        status, body = self.hit(self.callback(code='c1'))
        self.assertEqual(status, 400)
        self.assertIn('ABOUT_HTTP_403', body)
        self.assertNotIn('Drive API가 켜져', body)
        self.assertFalse(self.flow.done.is_set())
        self.assertIsNone(self.flow.error)
        self.assertFalse(self.dest.exists())
        google.about_status, google.about_reason = 200, None
        self.assertEqual(self.hit(self.callback(code='c2'))[0], 200)
        self.assertTrue(self.flow.done.wait(2))
        self.assertTrue(self.dest.exists())
        self.assertEqual(self.flow.errors, ['ABOUT_HTTP_403'])
        self.assertNoRevoke(google)

    def test_missing_drive_scope_is_scope_missing_not_about_403(self):
        # 동의 화면에서 Drive 범위를 빼면 about도 403을 내지만, tokeninfo가 먼저 SCOPE_MISSING으로 거른다 — GA1 · CA1
        google = FakeGoogle(scope='openid email')
        google.about_status, google.about_reason = 403, 'insufficientPermissions'
        self.start(google)
        status, body = self.hit(self.callback(code='c1'))
        self.assertEqual(status, 400)
        self.assertIn('SCOPE_MISSING', body)
        self.assertNotIn('ABOUT_HTTP_403', body)
        self.assertFalse(self.flow.done.is_set())
        self.assertIsNone(self.flow.error)
        self.assertFalse(self.dest.exists())
        self.assertNotIn(L.ABOUT_URL, [call[1] for call in google.calls])
        google.scope, google.about_status, google.about_reason = L.DRIVE_SCOPE, 200, None
        self.assertEqual(self.hit(self.callback(code='c2'))[0], 200)
        self.assertTrue(self.flow.done.wait(2))
        self.assertEqual(self.flow.errors, ['SCOPE_MISSING'])

    def test_audience_mismatch_rejected(self):
        google = FakeGoogle(aud='999-other.apps.googleusercontent.com')
        self.start(google)
        status, body = self.hit(self.callback())
        self.assertEqual(status, 400)
        self.assertIn('AUDIENCE_MISMATCH', body)
        self.assertFalse(self.dest.exists())
        self.assertTrue(self.flow.done.wait(2))
        self.assertEqual(self.hit(self.callback(code='again'))[0], 400)
        self.assertEqual(google.token_calls, 1)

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
    def test_terminal_error_ends_wait_and_other_account_can_finish(self):
        client = self.base / 'client.json'
        client.write_text(json.dumps(CLIENT), encoding='utf-8')
        accounts = {'77yuhbs': ('backup@example.com', self.dest),
                    'unmet23': ('second@example.com', self.base / 'second.json')}
        make_server = L.make_server
        for error in ('REFRESH_TOKEN_EXPIRES', 'AUDIENCE_MISMATCH', 'DRIVE_API_DISABLED'):
            google = FakeGoogle()
            if error == 'REFRESH_TOKEN_EXPIRES':
                google.rt_exp = 10
            elif error == 'AUDIENCE_MISMATCH':
                google.aud = 'other-client'
            else:
                google.about_status, google.about_reason = 403, 'accessNotConfigured'
            out = io.StringIO()
            flows = []

            def server(flow, **kw):
                flows.append(flow)
                http = google if flow.name == '77yuhbs' else FakeGoogle(email=flow.email)
                return make_server(flow, session=http, **kw)

            def callback(url):
                query = parse_qs(urlsplit(url).query)
                target = urlsplit(query['redirect_uri'][0])
                conn = http.client.HTTPConnection(target.hostname, target.port, timeout=3)
                try:
                    conn.request('GET', target.path + '?' + urlencode({'state': query['state'][0], 'code': 'test'}))
                    response = conn.getresponse()
                    page = response.read().decode()
                finally:
                    conn.close()
                self.assertNoSecrets(page)
                index = 0 if query['login_hint'][0] == accounts['77yuhbs'][0] else 1
                self.assertTrue(flows[index].done.wait(2), '완료된 계정이 --wait까지 대기 중')
                if index == 0:
                    self.assertEqual(response.status, 400)
                    event = json.loads(out.getvalue().splitlines()[-1])
                    self.assertEqual((event['status'], event['error']), ('error', error))
                    if error == 'DRIVE_API_DISABLED':
                        self.assertIn('프로젝트에서 Google Drive API가 켜져 있는지 확인', event['hint'])
                        self.assertIn(event['hint'], page)
                else:
                    self.assertEqual(response.status, 200)

            with self.subTest(error=error), mock.patch.object(L, 'ACCOUNTS', accounts), mock.patch.object(L, 'make_server', server):
                code = L.main(['all', '--client', str(client), '--open', '--wait', '600'], out=out, opener=callback)
                self.assertEqual(code, 1)
                self.assertNoSecrets(out.getvalue())
                final = json.loads(out.getvalue().splitlines()[-1])
                self.assertEqual(final['status'], 'error')
                failed, saved = final['results']
                self.assertFalse(failed['ok'])
                self.assertEqual(failed['errors'], [error])
                self.assertTrue(saved['ok'])
                self.assertFalse(self.dest.exists())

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
