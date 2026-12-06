# python -X utf8 -B tools/복원/드라이브로그인.py [77yuhbs|unmet23|all] [--client <경로>] [--wait <초>] [--open] [--allow-expiring]
# 백업 · 복원 전용 구글 OAuth 앱(데스크톱 클라이언트)으로 드라이브 토큰을 받아 ~/.synk-drive-<계정>/drive-oauth.json에 둔다.
# 새 PC에서 토큰을 다시 받으려면 먼저 열쇠 묶음의 client.json을 복원하거나 --client로 데스크톱 클라이언트 파일을 지정한다.
# 받는 쪽은 127.0.0.1 루프백만 열고 PKCE(S256) · state로 확인한다. client_secret · access_token · refresh_token 값은 화면 · 응답 어디에도 찍지 않는다.
import argparse
import base64
import errno
import hashlib
import hmac
import html
import json
import os
import secrets
import sys
import threading
import time
import webbrowser
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

import requests

AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
ABOUT_URL = 'https://www.googleapis.com/drive/v3/about'
TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo'
LOGIN_HINTS = {
    'DRIVE_API_DISABLED': '프로젝트에서 Google Drive API가 켜져 있는지 확인해 주세요.',
    'REFRESH_TOKEN_EXPIRES': 'OAuth 앱을 프로덕션으로 전환한 뒤 다시 실행해 주세요.',
}
# 클라이언트 · 콘솔 설정을 고쳐야만 풀리는 오류. 이것만 흐름을 끝내고, 나머지 LoginError는 같은 흐름에서 다시 로그인할 수 있다.
# about의 403 가운데 API가 꺼진 경우만 콘솔 설정 문제다. 호출 한도(userRateLimitExceeded) · 범위 부족 같은 403은 다시 로그인하면 풀릴 수 있다.
TERMINAL_ERRORS = frozenset({'REFRESH_TOKEN_EXPIRES', 'AUDIENCE_MISMATCH', 'DRIVE_API_DISABLED'})
API_DISABLED_REASONS = frozenset({'accessNotConfigured', 'serviceDisabled'})
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
HOST = '127.0.0.1'
CALLBACK = '/callback'
HOME = Path.home()
ACCOUNTS = {
    '77yuhbs': ('77yuhbs@gmail.com', HOME / '.synk-drive-77yuhbs' / 'drive-oauth.json'),
    'unmet23': ('unmet23@gmail.com', HOME / '.synk-drive-unmet23' / 'drive-oauth.json'),
}
DEFAULT_CLIENT = HOME / '.synk-drive-77yuhbs' / 'client.json'


class LoginError(Exception):
    """사용자에게 보여도 되는 짧은 코드만 싣는다(값 · 응답 본문을 싣지 않는다)."""


def emit(obj, out=None):
    print(json.dumps(obj, ensure_ascii=False), file=out or sys.stdout, flush=True)


def read_client(path):
    """구글 콘솔에서 받은 데스크톱 클라이언트 JSON. {"installed": {...}} 꼴과 값만 든 꼴 둘 다 읽는다."""
    try:
        body = json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError, UnicodeDecodeError):
        raise LoginError('CLIENT_UNREADABLE') from None
    if isinstance(body, dict) and isinstance(body.get('installed'), dict):
        body = body['installed']
    if not isinstance(body, dict):
        raise LoginError('CLIENT_INVALID')
    client = {key: body.get(key) for key in ('client_id', 'client_secret')}
    if any(not isinstance(v, str) or not v.strip() for v in client.values()):
        raise LoginError('CLIENT_INVALID')
    project = body.get('project_id')
    client['project_id'] = project if isinstance(project, str) else None
    return client


def pkce_pair():
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(48)).rstrip(b'=').decode('ascii')
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode('ascii')).digest()).rstrip(b'=').decode('ascii')
    return verifier, challenge


def auth_url(client_id, redirect_uri, scopes, state, challenge, login_hint=None):
    params = {'client_id': client_id, 'redirect_uri': redirect_uri, 'response_type': 'code', 'scope': ' '.join(scopes),
              'state': state, 'code_challenge': challenge, 'code_challenge_method': 'S256',
              'access_type': 'offline', 'prompt': 'select_account consent'}  # consent여야 매번 refresh_token을 주고, select_account로 여러 계정이 로그인된 브라우저에서도 계정을 고르게 한다
    if login_hint:
        params['login_hint'] = login_hint
    return AUTH_URL + '?' + urlencode(params)


REPLACE_RETRIES = 10
REPLACE_WAIT = 0.1
_BUSY = {errno.EACCES, errno.EBUSY, errno.EPERM}


def _replace_retrying(tmp, dest, sleep=time.sleep):
    """Windows에서 백신 · 색인이 dest를 잠깐 쥐면 os.replace가 거절된다. 그런 거절만 잠깐 쉬고 다시 한다."""
    for attempt in range(REPLACE_RETRIES):
        try:
            os.replace(tmp, dest)
            return
        except OSError as e:
            busy = isinstance(e, PermissionError) or e.errno in _BUSY
            if not busy or attempt == REPLACE_RETRIES - 1:
                raise
            sleep(REPLACE_WAIT)


def write_atomic(dest, body, sleep=time.sleep):
    """0600 임시 파일로 교체한다. 실패하면 이번 호출이 만든 파일을 정리하고 입출력 오류는 SAVE_FAILED로 알린다."""
    dest = Path(dest)
    tmp = dest.with_name(f'{dest.name}.{os.getpid()}.{secrets.token_hex(6)}.tmp')
    owns_tmp = False
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_BINARY', 0), 0o600)
        owns_tmp = True
        try:
            if hasattr(os, 'fchmod'):
                os.fchmod(fd, 0o600)  # umask와 상관없이 0600
            f = os.fdopen(fd, 'w', encoding='utf-8', newline='\n')
        except BaseException:
            os.close(fd)
            raise
        with f:
            json.dump(body, f, ensure_ascii=False, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        _replace_retrying(tmp, dest, sleep)
        owns_tmp = False
    except OSError:
        raise LoginError('SAVE_FAILED') from None
    finally:
        if owns_tmp:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass


def exchange_and_save(client, code, verifier, redirect_uri, expected_email, scopes, dest, session=None, now=None, allow_expiring=False):
    """받은 code를 토큰으로 바꾸고, 계정 · 클라이언트 · 범위가 맞을 때만 dest에 쓴다. 돌려주는 요약에는 비밀값이 없다.
    구글이 refresh_token_expires_in을 내려 주면(시험 판 앱의 7일 토큰) allow_expiring일 때만 저장한다."""
    http = session or requests
    try:
        r = http.post(TOKEN_URL, timeout=60, data={
            'client_id': client['client_id'], 'client_secret': client['client_secret'], 'code': code,
            'code_verifier': verifier, 'redirect_uri': redirect_uri, 'grant_type': 'authorization_code'})
    except requests.RequestException:
        raise LoginError('TOKEN_EXCHANGE_UNREACHABLE') from None
    if r.status_code != 200:
        raise LoginError(f'TOKEN_EXCHANGE_HTTP_{r.status_code}')
    try:
        token = r.json()
    except ValueError:
        raise LoginError('TOKEN_EXCHANGE_INVALID') from None
    if not isinstance(token, dict):
        raise LoginError('TOKEN_EXCHANGE_INVALID')
    refresh = token.get('refresh_token')
    if not isinstance(refresh, str) or not refresh:
        raise LoginError('TOKEN_MISSING')  # refresh_token이 없으면 myaccount.google.com/permissions에서 앱 접근을 지우고 다시 한다

    # 검증 · 저장에 실패하면 dest에 쓰지 않고 오류만 올린다. Google revoke는 부르지 않는다:
    # revoke는 이 토큰 하나가 아니라 그 계정이 이 client_id에 준 동의 전체를 지워, 이미 쓰던 정상 drive-oauth.json까지 죽인다.
    return verify_and_save(http, token, client, expected_email, scopes, dest, now, allow_expiring)


def error_reasons(response):
    """Google 오류 본문의 error.errors[].reason 문자열만 모은다. 본문 자체는 어디에도 싣지 않는다."""
    try:
        items = response.json()['error']['errors']
    except Exception:
        return set()
    if not isinstance(items, list):
        return set()
    return {item['reason'] for item in items if isinstance(item, dict) and isinstance(item.get('reason'), str)}


def verify_and_save(http, token, client, expected_email, scopes, dest, now, allow_expiring):
    access = token.get('access_token')
    if not isinstance(access, str) or not access:
        raise LoginError('TOKEN_MISSING')
    try:
        info = http.post(TOKENINFO_URL, timeout=60, data={'access_token': access}, allow_redirects=False)
    except requests.RequestException:
        raise LoginError('VERIFY_UNREACHABLE') from None
    if info.status_code != 200:
        raise LoginError(f'TOKENINFO_HTTP_{info.status_code}')
    try:
        meta = info.json()
    except ValueError:
        raise LoginError('TOKENINFO_INVALID') from None
    if not isinstance(meta, dict):
        raise LoginError('TOKENINFO_INVALID')
    audience = meta.get('aud') or meta.get('issued_to')
    if not isinstance(audience, str) or not hmac.compare_digest(audience, client['client_id']):
        raise LoginError('AUDIENCE_MISMATCH')
    granted = set(str(meta.get('scope') or '').split())
    if not set(scopes) <= granted:
        raise LoginError('SCOPE_MISSING')

    # tokeninfo(발급 앱 · 범위)를 먼저 본 뒤에 about으로 계정을 확인한다. 범위를 뺀 토큰이 about 403으로 잘못 분류되지 않게 한다.
    try:
        about = http.get(ABOUT_URL, timeout=60, params={'fields': 'user(emailAddress)'},
                         headers={'Authorization': 'Bearer ' + access})
    except requests.RequestException:
        raise LoginError('VERIFY_UNREACHABLE') from None
    if about.status_code == 403:
        if error_reasons(about) & API_DISABLED_REASONS:
            raise LoginError('DRIVE_API_DISABLED')
        raise LoginError('ABOUT_HTTP_403')
    if about.status_code != 200:
        raise LoginError(f'ABOUT_HTTP_{about.status_code}')
    try:
        email = about.json()['user']['emailAddress']
    except (ValueError, KeyError, TypeError):
        raise LoginError('ABOUT_INVALID') from None
    if not isinstance(email, str) or email.casefold() != expected_email.casefold():
        raise LoginError('ACCOUNT_MISMATCH')

    # 시험 판(Testing) 앱은 refresh_token_expires_in을 준다. 다만 이 칸이 없다고 영구 토큰이라 단정할 수는 없다
    # (외부 Testing 앱은 칸을 빼고도 7일 만료를 걸 수 있다). 그래서 칸이 있었는지만 정직하게 남긴다.
    rt_exp = token.get('refresh_token_expires_in')
    if rt_exp is not None and not allow_expiring:
        raise LoginError('REFRESH_TOKEN_EXPIRES')  # 저장하지 않는다. 콘솔에서 앱을 프로덕션으로 올리고 다시 받거나 --allow-expiring
    stamp = (now or datetime.now(timezone.utc)).isoformat(timespec='seconds')
    write_atomic(dest, {
        'client_id': client['client_id'], 'client_secret': client['client_secret'], 'refresh_token': token['refresh_token'],
        'email': email, 'project_id': client.get('project_id'), 'scope': ' '.join(sorted(granted)),
        'obtainedAt': stamp, 'refreshTokenExpiresIn': rt_exp, 'expiryFieldPresent': rt_exp is not None,
    })
    summary = {'email': email, 'saved': str(dest), 'scope': sorted(granted),
               'refreshTokenExpiresIn': rt_exp, 'expiryFieldPresent': rt_exp is not None}
    if rt_exp is not None:
        summary['warning'] = 'REFRESH_TOKEN_EXPIRES: OAuth 앱이 시험(Testing) 판이라 토큰이 곧 끝난다. 콘솔에서 앱을 프로덕션으로 올리고 다시 받는다.'
    else:
        summary['note'] = '응답에 만료 필드가 없으나 Google Cloud Console에서 앱이 프로덕션(In production) 상태인지 확인한다.'
    return summary


class Flow:
    """한 계정의 로그인 대기. 비밀값(verifier)은 이 객체 안에만 둔다."""

    def __init__(self, name, email, dest, client, scopes, closed=None):
        self.name, self.email, self.dest, self.client, self.scopes = name, email, Path(dest), client, list(scopes)
        self.state = secrets.token_urlsafe(32)
        self.verifier, self.challenge = pkce_pair()
        self.port = None
        self.lock = threading.Lock()
        self.done = threading.Event()
        self.closing = False  # 마감한 뒤 온 콜백은 교환 · 저장하지 않는다(lock 안에서만 읽고 쓴다)
        self.closed = closed if closed is not None else threading.Event()  # 전체 마감 즉시 신호(다른 계정 교환 대기 중 새 로그인 차단)
        self.result = None
        self.error = None  # 다시 시작해야 하는 오류. errors에는 재시도 가능한 콜백 오류도 들어간다.
        self.errors = []

    @property
    def redirect_uri(self):
        return f'http://{HOST}:{self.port}{CALLBACK}'

    def url(self):
        return auth_url(self.client['client_id'], self.redirect_uri, self.scopes, self.state, self.challenge, self.email)


PAGE = '<!doctype html><meta charset="utf-8"><title>SYNK 드라이브 로그인</title><body style="font-family:sans-serif;padding:2em"><h2>{title}</h2><p>{body}</p></body>'


def make_server(flow, port=0, exchange=exchange_and_save, session=None, on_done=None, allow_expiring=False):
    """flow 하나를 받는 루프백 서버. 만든 뒤 flow.port가 정해진다. serve_forever는 부르는 쪽이 돌린다."""

    class Handler(BaseHTTPRequestHandler):
        server_version = 'SYNK'
        sys_version = ''

        def log_message(self, *args):  # 요청 줄(code · state가 든 주소)을 stderr에 남기지 않는다
            pass

        def reply(self, status, title, body=''):
            data = PAGE.format(title=html.escape(title), body=html.escape(body)).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(data)

        def refuse(self):
            self.reply(405, '허용하지 않는 요청')

        do_POST = do_PUT = do_DELETE = do_PATCH = do_HEAD = do_OPTIONS = refuse

        def do_GET(self):
            if self.headers.get('Host') != f'{HOST}:{flow.port}':
                return self.reply(400, '잘못된 주소')
            parts = urlsplit(self.path)
            if parts.path != CALLBACK:
                return self.reply(404, '없는 주소')
            query = parse_qs(parts.query)
            if any(len(query.get(key, [])) > 1 for key in ('state', 'code', 'error')):
                flow.errors.append('DUPLICATE_PARAM')
                return self.reply(400, '로그인 확인 실패', 'DUPLICATE_PARAM')
            got_state = (query.get('state') or [''])[0]
            if not hmac.compare_digest(got_state.encode('utf-8'), flow.state.encode('utf-8')):
                flow.errors.append('STATE_MISMATCH')
                return self.reply(400, '로그인 확인 실패', 'STATE_MISMATCH')
            if query.get('error'):
                flow.errors.append('CONSENT_DENIED')
                return self.reply(400, '로그인이 취소됐습니다', 'CONSENT_DENIED')
            code = (query.get('code') or [''])[0]
            if not code:
                flow.errors.append('CODE_MISSING')
                return self.reply(400, '로그인 확인 실패', 'CODE_MISSING')
            # 교환 · 저장 · 응답 · 알림을 모두 lock 안에서 끝낸 뒤 done을 세운다. main은 마감 때 이 lock을 잡아 closing을 세우므로
            # 진행 중인 콜백이 끝나기를 기다리고, 그 뒤 온 콜백은 저장하지 않는다. 디스크와 마지막 보고가 어긋나지 않는다.
            with flow.lock:
                if flow.closing or flow.closed.is_set():
                    return self.reply(408, '대기 시간이 끝났습니다', 'TIMEOUT')
                if flow.done.is_set():
                    if flow.error:
                        return self.reply(400, '저장하지 않았습니다', flow.error)
                    return self.reply(200, '이미 저장했습니다', f'{flow.email} 계정은 끝났습니다. 이 창을 닫아도 됩니다.')
                try:
                    flow.result = exchange(flow.client, code, flow.verifier, flow.redirect_uri, flow.email, flow.scopes, flow.dest,
                                           session=session, allow_expiring=allow_expiring)
                except LoginError as e:
                    flow.errors.append(str(e))
                    if str(e) not in TERMINAL_ERRORS:
                        # 계정 선택 실수, 일시 오류, 이미 쓴 code(새로고침) 등은 흐름을 끝내지 않고 다시 로그인하게 둔다.
                        if str(e) == 'ACCOUNT_MISMATCH':
                            return self.reply(400, '저장하지 않았습니다', f'{e} {flow.email} 계정으로 다시 로그인해 주세요.')
                        hint = ' '.join(filter(None, [str(e), LOGIN_HINTS.get(str(e)), '처음 로그인 주소로 다시 시도해 주세요.']))
                        return self.reply(400, '저장하지 않았습니다', hint)
                    flow.error = str(e)
                except Exception:  # 값 · 트레이스백을 화면에 싣지 않는다
                    flow.error = 'UNEXPECTED_ERROR'
                    flow.errors.append(flow.error)
                try:
                    if flow.error:
                        status = 500 if flow.error == 'UNEXPECTED_ERROR' else 400
                        self.reply(status, '저장하지 않았습니다', f'{flow.error} {LOGIN_HINTS.get(flow.error, "")}'.strip())
                    else:
                        self.reply(200, '드라이브 연결 완료', f'{flow.email} 계정 토큰을 저장했습니다. 이 창을 닫아도 됩니다.')
                except Exception:
                    pass  # 브라우저 응답을 보내지 못해도 저장 또는 거절 결과는 이미 정해졌다.
                finally:
                    try:
                        if on_done:
                            on_done(flow)
                    finally:
                        flow.done.set()

    server = ThreadingHTTPServer((HOST, port), Handler)
    server.daemon_threads = True
    flow.port = server.server_address[1]
    return server


def main(argv=None, out=None, opener=webbrowser.open):
    ap = argparse.ArgumentParser(description='백업 전용 구글 드라이브 OAuth 토큰 받기')
    ap.add_argument('target', nargs='?', default='77yuhbs', choices=[*ACCOUNTS, 'all'])
    ap.add_argument('--client', default=str(DEFAULT_CLIENT))
    ap.add_argument('--wait', type=float, default=600, help='기다릴 초(기본 600)')
    ap.add_argument('--open', action='store_true', help='브라우저를 직접 연다(기본은 주소만 찍는다)')
    ap.add_argument('--scope', action='append', default=[], help='드라이브 말고 더 받을 범위(여러 번 줄 수 있다)')
    ap.add_argument('--port', type=int, action='append', default=[], help='받을 포트(대상 순서대로, 없으면 OS가 정한다)')
    ap.add_argument('--allow-expiring', action='store_true', help='만료가 정해진(시험 판 앱의 7일) 토큰도 경고와 함께 저장한다')
    args = ap.parse_args(argv)
    try:
        client = read_client(args.client)
    except LoginError as e:
        emit({'status': 'error', 'error': str(e), 'client': args.client}, out)
        return 2
    names = list(ACCOUNTS) if args.target == 'all' else [args.target]
    if args.port and len(args.port) != len(names):
        emit({'status': 'error', 'error': 'PORT_COUNT_MISMATCH'}, out)
        return 2
    scopes = list(dict.fromkeys([DRIVE_SCOPE, *args.scope]))
    printing = threading.Lock()

    def finished(flow):
        with printing:
            if flow.error:
                event = {'status': 'error', 'account': flow.name, 'error': flow.error}
                if flow.error in LOGIN_HINTS:
                    event['hint'] = LOGIN_HINTS[flow.error]
                emit(event, out)
            else:
                emit({'status': 'saved', 'account': flow.name, **flow.result}, out)

    flows, servers = [], []
    closed = threading.Event()
    try:
        for i, name in enumerate(names):
            email, dest = ACCOUNTS[name]
            flow = Flow(name, email, dest, client, scopes, closed=closed)
            server = make_server(flow, port=args.port[i] if args.port else 0, on_done=finished, allow_expiring=args.allow_expiring)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            flows.append(flow)
            servers.append(server)
        with printing:
            emit({'status': 'READY', 'scope': scopes, 'project_id': client['project_id'],
                  'accounts': [{'account': f.name, 'email': f.email, 'port': f.port, 'save': str(f.dest), 'url': f.url()} for f in flows]}, out)
        if args.open:
            for f in flows:
                opener(f.url())
        deadline = time.monotonic() + args.wait
        for f in flows:
            f.done.wait(max(0, deadline - time.monotonic()))
    finally:
        # 전체 마감 신호를 먼저 세워 다른 계정이 잠금 해제 대기 중에도 마감 뒤 새로 온 콜백을 바로 막는다.
        closed.set()
        for f in flows:
            with f.lock:
                f.closing = True
        for server in servers:
            server.shutdown()
            server.server_close()
    results = [{'account': f.name, 'email': f.email, 'ok': f.result is not None,
                **({'saved': f.result['saved'], 'expiryFieldPresent': f.result['expiryFieldPresent'],
                    'refreshTokenExpiresIn': f.result['refreshTokenExpiresIn']} if f.result is not None else {'errors': f.errors or ['TIMEOUT']})}
               for f in flows]
    ok = all(r['ok'] for r in results)
    status = 'error' if any(f.error for f in flows) else 'done' if ok else 'incomplete'
    emit({'status': status, 'results': results}, out)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
