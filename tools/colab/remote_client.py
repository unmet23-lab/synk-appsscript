"""구글 코랩 원격 MCP를 부르는 작은 클라이언트(JSON-RPC 2.0).

2026-12-04에 공개 tools/list로 확인한 도구: create_runtime, create_session, delete_session, execute_code,
get_subscription, list_sessions, delete_runtime, get_runtime, list_runtimes, list_runtime_specs.
run_notebook 도구는 없어서 노트북은 한 세션에서 코드 셀을 차례로 돌린다.
get_subscription은 요금 등급만 주고 잔액은 주지 않는다.

토큰은 SYNK_COLAB_ACCESS_TOKEN이나 저장소 밖 파일, 또는 원격 로그인으로 저장한 OAuth 토큰(oauth.py)에서만 읽고,
어떤 글에도 그대로 찍지 않는다. OAuth 토큰은 token_provider로 받아 401이 오면 한 번 강제 갱신해 다시 보낸다.
런타임을 만들었으면 실패하든 멈추든 반드시 지운다(쉬는 런타임도 단위를 쓴다).
"""
import ast
import inspect
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from .common import REPO_ROOT, ColabError, SafetyError, python_view

DEFAULT_URL = "https://colaboratory.googleapis.com/mcp"
PROTOCOL_VERSION = "2025-06-18"
ALLOWED_HOSTS = ("colaboratory.googleapis.com",)          # 토큰은 여기와 내 PC 시험 서버로만 보낸다
LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")
SCOPES = ("https://www.googleapis.com/auth/colaboratory", "https://www.googleapis.com/auth/colaboratory.readonly")
RETRYABLE = ("DEADLINE_EXCEEDED", "UNAVAILABLE")


class RemoteError(ColabError):
    def __init__(self, message, code=None, retryable=False):
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class AccessToken:
    """값을 감싸 로그와 repr에 나오지 않게 한다. subject는 저장한 OAuth 토큰의 구글 계정 주체(sub 해시)이고, 모르면 None이다."""
    __slots__ = ("_value", "subject")

    def __init__(self, value, subject=None):
        value = (value or "").strip()
        if not value or any(ord(c) < 33 or ord(c) > 126 for c in value):
            raise SafetyError("접근 토큰 형식이 잘못됐다")
        self._value = value
        self.subject = subject if isinstance(subject, str) and subject else None

    def header(self):
        return f"Bearer {self._value}"

    def scrub(self, text):
        return str(text).replace(self._value, "[토큰 가림]")

    def __repr__(self):
        return "AccessToken(***)"

    __str__ = __repr__

    def __reduce__(self):
        raise TypeError("토큰은 저장하지 않는다")


def load_access_token(token_file=None):
    """--토큰파일이 주어지면 그 파일만, 아니면 SYNK_COLAB_ACCESS_TOKEN만 쓴다. 둘 다 없을 때만 저장한 OAuth 토큰을 쓴다.

    파일이나 환경변수를 주었는데 비어 있으면 OAuth로 몰래 넘어가지 않고 오류를 낸다(무엇을 쓰는지 사람이 헷갈리지 않게).
    """
    if token_file is not None:
        if not str(token_file).strip():
            raise ColabError("토큰 파일 자리가 비었다")
        real = Path(os.path.realpath(token_file))
        try:
            real.relative_to(Path(os.path.realpath(REPO_ROOT)))
        except ValueError:
            pass
        else:
            raise SafetyError("토큰 파일은 공개 저장소 밖에 둔다")
        try:
            value = real.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeDecodeError):
            raise ColabError("토큰 파일을 읽지 못했다") from None
        if not value.strip():
            raise ColabError("토큰 파일이 비어 있다")
        return AccessToken(value)
    value = os.environ.get("SYNK_COLAB_ACCESS_TOKEN")
    if value is not None:
        if not value.strip():
            raise ColabError("SYNK_COLAB_ACCESS_TOKEN 환경변수가 비어 있다. 저장한 OAuth 토큰을 쓰려면 그 환경변수를 지운다")
        return AccessToken(value)
    from . import oauth
    if oauth.default_token_path().exists():         # 원격 로그인으로 저장한 토큰이 있으면 그것을 쓴다(만료 임박이면 갱신)
        return oauth.load_or_refresh_token()
    raise ColabError(NO_TOKEN_MESSAGE)


NO_TOKEN_MESSAGE = "SYNK_COLAB_ACCESS_TOKEN이나 --토큰파일이 필요하다 (또는 tools/코랩.py 원격 로그인으로 로그인한다)"


def build_client(token_file=None, client_path=None, url=None, transport=None, timeout=660, account=None, background=False):
    """원격 명령이 쓰는 클라이언트.

    background면 run_remote_job이 긴 셀을 커널 안 백그라운드 스레드와 짧은 폴링으로 돌리도록 표시해 둔다. 통합 노트북을 돌리는
    자동실행만 켜고, 일반 원격 실행은 --백그라운드를 줄 때만 켠다. 백그라운드 셀은 주 스레드가 아니라 signal.signal을 못 쓰고
    Jupyter의 execute_result나 display() 출력도 받지 못하므로, 기본은 셀을 그대로(동기로) 돌린다.
    """
    client = _build_client(token_file, client_path, url, transport, timeout, account)
    try:
        client.background_cells = bool(background)
    except AttributeError:
        pass
    return client


def _build_client(token_file=None, client_path=None, url=None, transport=None, timeout=660, account=None):
    """정적 토큰(--토큰파일, SYNK_COLAB_ACCESS_TOKEN)이 있으면 그것을, 없으면 저장한 OAuth 토큰을 저절로 갱신하며 쓰는 클라이언트.

    account를 주면 그 별명의 토큰(oauth_accounts/<별명>.json)만 쓴다. SYNK_COLAB_ACCESS_TOKEN이 남아 있어도 밝힌 계정이 먼저이고,
    --토큰파일과는 함께 쓰지 않는다. 주지 않았는데 이름 있는 계정이 풀에 있으면 쓸 수 있는 첫 후보(활성 계정부터)를,
    없으면 예전처럼 oauth_token.json을 쓴다.
    """
    kw = {k: v for k, v in (("url", url), ("transport", transport)) if v is not None}
    if timeout != 660:
        kw["timeout"] = timeout
    if account is not None and token_file is not None:
        raise ColabError("--계정과 --토큰파일은 함께 쓸 수 없다")
    if token_file is not None or (account is None and os.environ.get("SYNK_COLAB_ACCESS_TOKEN") is not None):
        return ColabMcpClient(load_access_token(token_file), **kw)
    from . import oauth

    if account is None:
        account = oauth.default_account()
    if account is not None:
        name = oauth._resolve_existing_alias(account)
        if not oauth.account_token_path(name).is_file():
            raise ColabError(f"계정 '{name}' 로그인 토큰이 없다. tools/코랩.py 원격 로그인 --계정 {name}를 먼저 실행한다")

        def account_provider(force_refresh=False, failed_token=None):
            return oauth.load_or_refresh_token(client_path=client_path, force_refresh=force_refresh, failed_token=failed_token,
                                               account=name)
        return ColabMcpClient(token_provider=account_provider, **kw)

    def provider(force_refresh=False, failed_token=None):
        return oauth.load_or_refresh_token(client_path=client_path, force_refresh=force_refresh, failed_token=failed_token)
    if oauth.default_token_path().exists():
        return ColabMcpClient(token_provider=provider, **kw)
    token = load_access_token(token_file)        # 저장한 토큰이 없으면 NO_TOKEN_MESSAGE로 끝난다
    # 확인과 읽기 사이에 원격 로그인이 끼어들어 토큰 파일이 생겼으면, 갱신 없는 정적 토큰 대신 자동 갱신 클라이언트로 간다
    if oauth.default_token_path().exists():
        return ColabMcpClient(token_provider=provider, **kw)
    return ColabMcpClient(token, **kw)


def check_url(url):
    """토큰을 보내도 되는 주소인지 본다. 아니면 SafetyError."""
    try:
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname
        parts.port                       # 잘못된 포트면 여기서 걸린다
    except (ValueError, TypeError, AttributeError):
        raise SafetyError("MCP 주소를 읽을 수 없다") from None
    ok = (parts.scheme == "https" and host in ALLOWED_HOSTS) or (parts.scheme in ("http", "https") and host in LOCAL_HOSTS)
    if not ok or parts.username or parts.password or "\\" in url or any(ord(ch) < 33 for ch in url):
        raise SafetyError("MCP 주소는 코랩 공식 주소(https)나 내 PC 시험 서버만 쓴다")
    return url


def endpoint_url():
    return check_url(os.environ.get("SYNK_COLAB_MCP_URL") or DEFAULT_URL)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None          # 다른 주소로 토큰이 따라가지 않게 한다


def _sse_data(event):
    return "\n".join(line[5:].lstrip(" ") for line in event.split("\n") if line.startswith("data:"))


def _sse_watcher(rid):
    """받은 조각을 넣으면, 이 요청의 답 이벤트(data와 빈 줄)가 다 왔는지 알려 준다."""
    parts = []

    def feed(chunk):
        parts.append(chunk)
        if b"\n" not in chunk:
            return False
        *events, rest = b"".join(parts).replace(b"\r\n", b"\n").split(b"\n\n")
        parts[:] = [rest]
        for event in events:
            try:
                msg = json.loads(_sse_data(event.decode("utf-8", "replace")))
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("id") == rid and ("result" in msg or "error" in msg):
                return True
        return False
    return feed


def _read_until(r, end, done=None):
    """본문을 조금씩 읽으며 남은 시간을 본다. 하트비트가 계속 와도 정한 때에 끊고, done이 참이면 연결이 닫히길 기다리지 않는다."""
    chunks = []
    while True:
        left = end - time.monotonic()
        if left <= 0:
            raise TimeoutError("본문을 읽다가 정한 시간을 넘겼다")
        sock = getattr(getattr(getattr(r, "fp", None), "raw", None), "_sock", None)
        if sock is not None:
            sock.settimeout(left)
        chunk = r.read1(4096)            # read는 4096바이트가 찰 때까지 기다려서, 온 만큼만 받는 read1을 쓴다
        if not chunk:
            return b"".join(chunks)
        chunks.append(chunk)
        if done is not None and done(chunk):
            return b"".join(chunks)


def urllib_transport(url, headers, body, timeout):
    """(상태, 머리글, 본문)을 돌려준다. timeout은 연결부터 본문 끝까지 통틀어 쓰는 시간이다."""
    end = time.monotonic() + timeout
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    handlers = [_NoRedirect]
    if urllib.parse.urlsplit(url).hostname in LOCAL_HOSTS:
        handlers.append(urllib.request.ProxyHandler({}))      # 내 PC로 가는 토큰이 프록시로 새지 않게 한다
    try:
        with urllib.request.build_opener(*handlers).open(req, timeout=timeout) as r:
            rid = None
            if "text/event-stream" in (r.headers.get("Content-Type") or "").lower():
                try:
                    rid = json.loads(body).get("id")
                except (ValueError, AttributeError):
                    pass
            return r.status, dict(r.headers), _read_until(r, end, None if rid is None else _sse_watcher(rid))
    except urllib.error.HTTPError as e:
        with e:
            return e.code, dict(e.headers or {}), _read_until(e.fp, end)


class ColabMcpClient:
    def __init__(self, token=None, url=None, transport=None, timeout=660, token_provider=None):
        """token이나 token_provider 가운데 하나는 꼭 준다. token_provider(force_refresh)는 그때 쓸 AccessToken을 돌려준다."""
        if token is None and token_provider is None:
            raise ColabError(NO_TOKEN_MESSAGE)
        self.url = endpoint_url() if url is None else check_url(url)
        self.token_provider = token_provider
        self._seen_tokens = []
        self._bound_subject = None       # 첫 토큰의 구글 계정 주체. 실행 도중 같은 별명에 다른 계정이 로그인돼도 갈아타지 않는다
        self.token = self._remember(token) if token is not None else self._get_token(False)
        self._bound_subject = getattr(self.token, "subject", None)
        self.transport = transport or urllib_transport
        self.timeout = timeout
        self.session_id = None
        self.protocol = PROTOCOL_VERSION
        self._id = 0
        self._ready = False

    def __repr__(self):
        return f"ColabMcpClient({self.url}, token=***)"

    def _remember(self, token):
        token = token if isinstance(token, AccessToken) else AccessToken(token)
        if not any(t.header() == token.header() for t in self._seen_tokens):
            self._seen_tokens.append(token)
        return token

    def _get_token(self, force_refresh, failed_token=None):
        if force_refresh and failed_token is not None and self._takes_failed_token():
            return self._remember(self.token_provider(True, failed_token=failed_token))
        return self._remember(self.token_provider(force_refresh))

    def _other_subject(self, token):
        """처음 고정한 구글 계정과 다른 계정의 토큰인가(어느 한쪽이라도 주체를 모르면 아니라고 본다)."""
        sub = getattr(token, "subject", None)
        return self._bound_subject is not None and sub is not None and sub != self._bound_subject

    def _takes_failed_token(self):
        """token_provider가 failed_token을 받나(옛 provider(force_refresh)도 그대로 쓴다)."""
        try:
            params = inspect.signature(self.token_provider).parameters.values()
        except (TypeError, ValueError):
            return False
        return any(p.name == "failed_token" or p.kind is inspect.Parameter.VAR_KEYWORD for p in params)

    def _scrub_all(self, text):
        """지금 토큰과 이 클라이언트가 한 번이라도 쓴 토큰을 모두 가린다."""
        text = str(text)
        for t in sorted(self._seen_tokens, key=lambda t: len(t.header()), reverse=True):
            text = t.scrub(text)
        return text

    def _post(self, payload, timeout=None, use_current=False):
        """use_current면 캐시를 다시 묻지 않고 지금 토큰(방금 강제 갱신한 토큰)으로 보낸다."""
        if self.token_provider is not None and not use_current:
            try:
                fresh = self._get_token(False)
            except Exception:  # noqa: BLE001 - 도중 로그아웃, 파일 잠금, 망 오류여도 쥔 토큰으로 정리와 삭제를 끝낸다
                if self.token is None:
                    raise
            else:
                # 같은 별명에 다른 구글 계정이 다시 로그인됐으면 그 토큰으로 갈아타지 않는다. 지금 런타임의 정리와 삭제는
                # 런타임을 만든 원래 계정의 토큰으로 끝낸다
                if not self._other_subject(fresh):
                    self.token = fresh
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
                   "Authorization": self.token.header(), "User-Agent": "colab-mcp-client/1.0"}
        if self._ready:
            headers["MCP-Protocol-Version"] = self.protocol
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id
        try:
            status, resp_headers, body = self.transport(
                self.url, headers, json.dumps(payload, ensure_ascii=False).encode("utf-8"), timeout or self.timeout)
        except Exception as e:  # noqa: BLE001 - 주입한 전송부가 던진 망 오류도 같은 꼴로 바꾼다
            raise RemoteError(self._scrub_all(f"요청 실패({type(e).__name__}): {e}"), retryable=True) from None
        sid = next((v for k, v in (resp_headers or {}).items() if k.lower() == "mcp-session-id"), None)
        if sid:
            self.session_id = sid
        return status, resp_headers or {}, body or b""

    def _post_auth(self, payload, timeout=None):
        """401이면 토큰을 한 번만 강제로 갱신해 같은 요청을 다시 보낸다(서버가 받기 전에 거절한 요청이라 두 번 돌지 않는다).

        다시 보낼 때는 처음 요청과 갱신에 쓴 시간을 뺀 남은 시간만 준다. 남은 시간이 없으면 TIMEOUT이다.
        """
        end = time.monotonic() + (timeout or self.timeout)
        status, headers, body = self._post(payload, timeout)
        if status == 401 and self.token_provider is not None:
            # 방금 거절된 토큰을 넘겨, 다른 프로세스가 이미 갱신했으면 구글을 다시 부르지 않고 그 토큰을 받는다
            fresh = self._get_token(True, failed_token=self.token)
            if self._other_subject(fresh):
                raise RemoteError("실행 도중 같은 계정 별명에 다른 구글 계정이 다시 로그인돼, 처음 계정의 토큰을 새로 받지 못했다. "
                                  "코랩의 실행 중 목록을 직접 확인한다", code=401)
            self.token = fresh
            rem = end - time.monotonic()
            if rem <= 0:
                raise RemoteError("정한 시간을 넘겼다", code="TIMEOUT")
            status, headers, body = self._post(payload, rem, use_current=True)
        return status, headers, body

    def _decode(self, headers, body, request_id):
        text = body.decode("utf-8", "replace")
        ctype = next((v for k, v in headers.items() if k.lower() == "content-type"), "")
        if "text/event-stream" in ctype.lower():
            for event in text.replace("\r\n", "\n").split("\n\n"):
                data = _sse_data(event)
                if not data:
                    continue
                msg = json.loads(data)
                if isinstance(msg, dict) and msg.get("id") == request_id and ("result" in msg or "error" in msg):
                    return msg
            raise ValueError("이벤트에 답이 없다")
        msg = json.loads(text)
        if not isinstance(msg, dict) or msg.get("id") != request_id or not ("result" in msg or "error" in msg):
            raise ValueError("JSON-RPC 답의 번호나 꼴이 다르다")
        return msg

    def _raise(self, message, code=None):
        text = self._scrub_all(message)[:500]
        raise RemoteError(text, code=code, retryable=any(r in text for r in RETRYABLE))

    def _http_error(self, status, body):
        # 먼저 다 가리고 나서 자른다. 순서가 바뀌면 잘린 토큰 조각이 남는다.
        return f"HTTP {status}: {self._scrub_all(body.decode('utf-8', 'replace'))[:300]}"

    def rpc(self, method, params=None, timeout=None):
        self._id += 1
        rid = self._id
        payload = {"jsonrpc": "2.0", "id": rid, "method": method}
        if params is not None:
            payload["params"] = params
        status, headers, body = self._post_auth(payload, timeout)
        if not 200 <= status < 300:
            raise RemoteError(self._http_error(status, body), code=status, retryable=status in (408, 502, 503, 504))
        try:
            msg = self._decode(headers, body, rid)
        except ValueError as e:
            raise RemoteError(f"답을 해석하지 못했다: {e}", retryable=True) from None
        if "error" in msg:
            err = msg["error"] if isinstance(msg["error"], dict) else {"message": msg["error"]}
            self._raise(f"{method}: {err.get('message')}", err.get("code"))
        return msg["result"]

    def initialize(self, left=None):
        """left는 남은 시간(초)을 주는 함수다. 주면 두 요청 모두 그 안에서만 기다린다."""
        limit = lambda: 60 if left is None else min(60, left())
        result = self.rpc("initialize", {"protocolVersion": PROTOCOL_VERSION, "capabilities": {},
                                         "clientInfo": {"name": "colab-mcp-client", "version": "1.0"}}, limit())
        if isinstance(result, dict) and isinstance(result.get("protocolVersion"), str):
            self.protocol = result["protocolVersion"]
        self._ready = True
        status, _, body = self._post_auth({"jsonrpc": "2.0", "method": "notifications/initialized"}, limit())
        if not 200 <= status < 300:
            raise RemoteError(self._http_error(status, body), code=status)
        return result

    def list_tools(self):
        tools, cursor = [], None
        for _ in range(20):
            result = self.rpc("tools/list", {"cursor": cursor} if cursor else {}, 60)
            tools += result.get("tools") or []
            cursor = result.get("nextCursor")
            if not cursor:
                return tools
        raise RemoteError("도구 목록 쪽이 너무 많다")

    def call_tool(self, name, arguments=None, timeout=None):
        result = self.rpc("tools/call", {"name": name, "arguments": arguments or {}}, timeout)
        if not isinstance(result, dict):
            raise RemoteError(f"{name}: 답 꼴이 다르다")
        texts = [c.get("text", "") for c in result.get("content") or [] if isinstance(c, dict) and c.get("type") == "text"]
        if result.get("isError"):
            self._raise(f"{name}: {' '.join(texts) or '도구 오류'}")
        if isinstance(result.get("structuredContent"), dict):
            return result["structuredContent"]
        joined = "\n".join(texts).strip()
        if not joined:
            return {}
        try:
            value = json.loads(joined)
        except ValueError:
            return {"text": joined}
        return value if isinstance(value, dict) else {"value": value}

    # 도구별
    def get_subscription(self):
        return self.call_tool("get_subscription", timeout=60)

    def list_runtimes(self, timeout=60):
        return self.call_tool("list_runtimes", timeout=timeout).get("runtimes") or []

    def list_runtime_specs(self):
        return self.call_tool("list_runtime_specs", timeout=60).get("runtimeSpecs") or []

    def subscription_info(self):
        """등급과 열린 GPU를 구독 응답 꼴로 바꾼다. MCP는 잔액을 주지 않아 balanceKnown이 False다."""
        tier = self.get_subscription().get("tier")
        ok_gpus, no_gpus = [], []
        for spec in self.list_runtime_specs():
            key = spec.get("key") or {}
            acc = str(key.get("accelerator") or "").upper()
            if key.get("variant") == "VARIANT_GPU" and acc:
                (ok_gpus if spec.get("eligible") is True else no_gpus).append(acc)
        return {"tier": tier, "currentBalance": 0, "balanceKnown": False, "eligibleGpus": sorted(set(ok_gpus)),
                "ineligibleGpus": sorted(set(no_gpus) - set(ok_gpus))}

    def create_runtime(self, accelerator="T4", request_id=None, high_mem=False, timeout=None):
        acc = str(accelerator).upper()
        cpu = acc in ("NONE", "CPU")
        spec = {"variant": "VARIANT_CPU" if cpu else "VARIANT_GPU", "accelerator": "NONE" if cpu else acc,
                "shape": "SHAPE_HIGHMEM" if high_mem else "SHAPE_STANDARD"}
        return self.call_tool("create_runtime", {"runtime": {"runtimeSpec": spec}, "requestId": request_id or str(uuid.uuid4())}, timeout)

    def create_session(self, runtime, timeout=120):
        return self.call_tool("create_session", {"parent": runtime}, timeout)

    def execute_code(self, code, runtime=None, session=None, execution_id=None, timeout=None):
        if bool(runtime) == bool(session):
            raise ColabError("runtime과 session 가운데 하나만 준다")
        args = {"code": code}
        if session:
            args["session"] = session
            if execution_id:
                args["executionId"] = execution_id
        else:
            args["runtime"] = runtime
        return self.call_tool("execute_code", args, timeout)

    def delete_runtime(self, runtime):
        return self.call_tool("delete_runtime", {"name": runtime, "allowMissing": True}, 60)


def check_cell_syntax(src):
    """코랩 전용 줄은 빼고 파이썬 문법만 본다. 보내는 코드는 바꾸지 않는다."""
    view = python_view(src)
    if view is not None:
        check_compiles(view)


def check_compiles(code):
    """함수 밖의 break나 return처럼 구문 나무에는 들어가도 돌릴 수 없는 코드를 미리 막는다. 코랩이 받는 바깥 await는 둔다."""
    compile(code, "<remote>", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT, dont_inherit=True)


def notebook_code_cells(notebook):
    return [src for src, _ in _code_cells(notebook)]


def _left(deadline, clock):
    left = deadline - clock()
    if left <= 0:
        raise RemoteError("정한 시간을 넘겼다", code="TIMEOUT")
    return left


def _execute(client, session, code, deadline, sleep, clock, sent=None, cap=None):
    """서버가 600초에서 끊어도 같은 번호로 다시 불러 이어 듣는다. 코드가 두 번 돌지 않는다.

    sent(dict)를 주면 마감 확인을 통과해 실제로 요청을 보내기 바로 앞에서 sent["code_sent"]를 켠다. cap은 호출 하나의 최대 대기(초)다.
    """
    execution_id, wait = str(uuid.uuid4()), 1
    while True:
        try:
            left = min(client.timeout, _left(deadline, clock), *([cap] if cap else []))
            if sent is not None:
                sent["code_sent"] = True
            return client.execute_code(code, session=session, execution_id=execution_id, timeout=left)
        except RemoteError as e:
            if not e.retryable:
                raise
            sleep(min(wait, _left(deadline, clock)))      # 기다리다 마감을 넘기지 않는다
            wait = min(wait * 2, 30)


def _raise_execution(out, where):
    err = out.get("executionError")
    if err:
        raise RemoteError(f"{where}: {err.get('name')}: {err.get('value')}", code="EXECUTION_ERROR")


# 긴 셀은 한 번의 execute_code로 몇 분씩 기다리면 중간 연결이 닫히고, 그 취소가 커널 인터럽트(KeyboardInterrupt)로 이어진다
# (2026-12-05 무료 T4, 통합 노트북 런너 셀이 4~5분 만에 멈춤). 그래서 셀을 커널 안 백그라운드 스레드로 돌리고,
# PC는 60초 안쪽의 짧은 호출로 새 출력과 끝 여부만 받아 간다. 출력은 순번(since)으로 받아, 답을 잃고 다시 물어도 빠지거나 겹치지 않는다.
BG_MARK = "@@SYNK_BG@@"
BG_POLL_SEC = 30                 # 폴링 간격
BG_CALL_TIMEOUT = 60             # 시작과 폴링 호출 하나가 기다리는 가장 긴 시간
BG_POLL_RETRIES = 5              # 폴링이 잇달아 실패해도 버티는 횟수
BG_CHUNK_LIMIT = 200_000         # 폴링 답 하나에 싣는 출력 글자 수(넘치면 바로 다음 폴링으로 이어 받는다)
SYNC_CELL_KEY = "synk_run"       # 셀 metadata에 {"synk_run": "sync"}가 있으면 백그라운드 없이 바로 돌린다(토큰 셀처럼 짧은 셀)

# 커널 안에서 도는 준비 코드. 여러 번 돌아도 같은 상태를 쓴다. 테스트 흉내가 본문 낱말을 찾으므로 영어 이름만 쓴다.
_BG_SETUP = r'''
def _synk_bg_setup(_g):
    import json, sys, threading, traceback
    st = _g.get("_SYNK_BG")
    if not isinstance(st, dict) or st.get("v") != 1:
        st = {"v": 1, "lock": threading.Lock(), "bufs": {}, "jobs": {}}
        _g["_SYNK_BG"] = st
    mark = __MARK__

    class Tee:
        _synk_bg = True

        def __init__(self, orig):
            self._orig = orig

        def write(self, s):
            cur = _g.get("_SYNK_BG") or {}
            buf = (cur.get("bufs") or {}).get(threading.get_ident())
            if buf is None:
                return self._orig.write(s)
            s = str(s)
            with cur["lock"]:
                buf.append(s)
            return len(s)

        def flush(self):
            cur = _g.get("_SYNK_BG") or {}
            if threading.get_ident() not in (cur.get("bufs") or {}):
                try:
                    self._orig.flush()
                except Exception:
                    pass

        def __getattr__(self, name):
            return getattr(self._orig, name)

    for name in ("stdout", "stderr"):
        cur = getattr(sys, name)
        if not getattr(cur, "_synk_bg", False):
            setattr(sys, name, Tee(cur))

    def say(obj):
        out = sys.stdout
        out = getattr(out, "_orig", out) if getattr(out, "_synk_bg", False) else out
        out.write(mark + json.dumps(obj, ensure_ascii=True) + "\n")
        try:
            out.flush()
        except Exception:
            pass

    def start(key, src, name):
        if key in st["jobs"]:
            say({"started": key, "again": True})
            return
        ip = _g.get("get_ipython")
        try:
            ip = ip() if callable(ip) else None
        except Exception:
            ip = None
        if ip is not None and hasattr(ip, "transform_cell"):
            src = ip.transform_cell(src)
        try:
            code = compile(src, "<" + name + ">", "exec")
        except SyntaxError:
            import ast
            code = compile(src, "<" + name + ">", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
        job = {"chunks": [], "done": False, "error": None}

        def run():
            tid = threading.get_ident()
            st["bufs"][tid] = job["chunks"]
            try:
                res = eval(code, _g)
                if hasattr(res, "__await__"):
                    import asyncio
                    asyncio.run(res)
            except BaseException as e:
                job["error"] = {"name": type(e).__name__, "value": str(e), "traceback": traceback.format_exc()}
            finally:
                st["bufs"].pop(tid, None)
                job["done"] = True
        st["jobs"][key] = job
        # 시작 표시는 셀 스레드를 띄우기 전에 낸다. 띄운 뒤에 내면 셀이 바로 sys.stdout을 바꿔(redirect_stdout 등) 표시를 가로챌 수 있다
        say({"started": key})
        try:
            threading.Thread(target=run, name=name, daemon=True).start()
        except BaseException as e:
            job["error"] = {"name": type(e).__name__, "value": str(e), "traceback": traceback.format_exc()}
            job["done"] = True

    def poll(key, since, limit):
        job = st["jobs"].get(key)
        if job is None:
            say({"key": key, "missing": True})
            return
        limit = max(1, int(limit))
        done = job["done"]
        with st["lock"]:
            chunks = job["chunks"]
            out, size, i = [], 0, since
            while i < len(chunks):
                c = chunks[i]
                if size + len(c) > limit:
                    if out:
                        break
                    # 한 조각이 limit보다 크면 그 자리에서 둘로 나눠 앞쪽만 보낸다. 나머지는 다음 순번으로 이어 받는다
                    chunks[i:i + 1] = [c[:limit], c[limit:]]
                    c = chunks[i]
                out.append(c)
                size += len(c)
                i += 1
            more = i < len(chunks)
        res = {"key": key, "since": since, "chunks": out, "done": done and not more, "more": more}
        if res["done"]:
            res["error"] = job["error"]
        say(res)

    st["start"], st["poll"] = start, poll
    return st


_synk_bg_setup(globals())
del _synk_bg_setup
'''.replace("__MARK__", repr(BG_MARK))


def bg_start_code(key, src, name):
    """셀을 백그라운드 스레드로 띄우는 짧은 코드. 셀 본문은 json 문자열 리터럴로 넣어 따옴표나 줄바꿈이 깨지지 않게 한다."""
    return _BG_SETUP + f"_SYNK_BG['start']({key!r}, {json.dumps(src, ensure_ascii=False)}, {name!r})\n"


def cell_source(code):
    """백그라운드 시작 코드면 그 안에 넣은 셀 본문을, 아니면 받은 코드를 그대로 돌려준다(시험 흉내와 진단용)."""
    if not isinstance(code, str) or not code.startswith(_BG_SETUP) or "_SYNK_BG['start'](" not in code:
        return code
    try:
        call = ast.parse(code[len(_BG_SETUP):]).body[-1].value
        return ast.literal_eval(call.args[1])
    except (SyntaxError, ValueError, AttributeError, IndexError):
        return code


def bg_poll_code(key, since, limit=None):
    limit = BG_CHUNK_LIMIT if limit is None else limit
    return _BG_SETUP + f"_SYNK_BG['poll']({key!r}, {int(since)}, {int(limit)})\n"


def _texts(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _texts(v)
    elif isinstance(value, list):
        for v in value:
            yield from _texts(v)


def _bg_marks(value):
    """execute_code 답 안의 모든 글에서 표시 줄(BG_MARK + JSON 한 줄)을 꺼낸다.

    splitlines는 \\u2028 같은 유니코드 줄 구분자에서도 끊어 JSON 한가운데를 자르므로, 줄바꿈(\\n, \\r\\n)으로만 나눈다.
    """
    for text in _texts(value):
        for line in text.replace("\r\n", "\n").split("\n"):
            i = line.find(BG_MARK)
            if i < 0:
                continue
            try:
                msg = json.loads(line[i + len(BG_MARK):])
            except ValueError:
                continue
            if isinstance(msg, dict):
                yield msg


def _execute_background(client, session, src, number, deadline, sleep, clock, sent=None, poll_every=BG_POLL_SEC):
    """셀을 백그라운드로 띄우고 짧은 폴링으로 끝을 기다린다. 결과는 동기 실행과 같은 꼴(출력 글, executionError)이다."""
    key = f"c{number}-{uuid.uuid4().hex[:12]}"
    out = _execute(client, session, bg_start_code(key, src, f"synk-cell-{number}"), deadline, sleep, clock, sent,
                   cap=BG_CALL_TIMEOUT)
    if not isinstance(out, dict) or out.get("executionError"):
        return out if isinstance(out, dict) else {"value": out}          # 셀 문법 오류처럼 띄우기 전에 난 오류
    if not any(m.get("started") == key for m in _bg_marks(out)):
        # 시작 표시 없이 끝난 것으로 보면 셀이 돌지 않았거나 아직 도는데도 성공으로 넘어간다. 끝났다고 보지 않고 멈춘다
        raise RemoteError(f"코드 셀 {number}: 백그라운드 실행 시작 표시를 받지 못했다", code="BG_NO_START")
    chunks, fails, final = [], 0, False
    while True:
        try:
            left = min(BG_CALL_TIMEOUT, client.timeout, _left(deadline, clock))
            res = client.execute_code(bg_poll_code(key, len(chunks)), session=session, execution_id=str(uuid.uuid4()),
                                      timeout=left)
            err = res.get("executionError") if isinstance(res, dict) else None
            if err:
                raise RemoteError(f"폴링 실행 오류: {err.get('name')}: {err.get('value')}", retryable=True)
            info = next((m for m in _bg_marks(res) if m.get("key") == key), None)
            if info is None:
                raise RemoteError("폴링 답에 셀 상태가 없다", retryable=True)
        except RemoteError as e:
            if e.code == "TIMEOUT":
                raise
            fails += 1
            if fails > BG_POLL_RETRIES:
                raise RemoteError(f"코드 셀 {number} 진행 확인이 {fails}번 잇달아 실패했다: {e}", code=e.code) from None
            sleep(min(2 ** fails, _left(deadline, clock)))
            continue
        fails = 0
        if info.get("missing"):
            raise RemoteError(f"코드 셀 {number}의 실행 기록이 원격 커널에서 사라졌다(커널이 다시 시작됐을 수 있다)")
        if info.get("since") == len(chunks):      # 늦게 온 옛 답이면 버리고 다시 묻는다
            chunks += [str(c) for c in info.get("chunks") or []]
            if info.get("done"):
                result = {"outputs": [{"output_type": "stream", "name": "stdout", "text": "".join(chunks)}], "background": True}
                if info.get("error"):
                    result["executionError"] = info["error"]
                return result
            if info.get("more"):
                continue
        sleep(_poll_gap(poll_every, _left(deadline, clock), final))
        final = final or _left(deadline, clock) <= 0.5


def _poll_gap(poll_every, left, final=False):
    """다음 폴링까지 쉴 시간. 마감이 폴링 간격보다 가까우면 남은 시간의 절반만 쉬어(최소 0.1초) 마감 전에 다시 묻는다.
    남은 시간이 0.5초 안이면 쉬지 않고 마지막으로 한 번 더 묻고, 그 뒤에도 끝나지 않았으면 남은 시간을 다 쉬어 TIMEOUT으로 끝낸다."""
    if left <= 0.5:
        return left if final else 0
    if left > poll_every:
        return poll_every
    return max(0.1, left / 2)


def _code_cells(notebook):
    """(셀 본문, 바로 돌릴 셀인가)의 목록."""
    cells = []
    for number, cell in enumerate((notebook.get("cells") if isinstance(notebook, dict) else None) or [], 1):
        if not isinstance(cell, dict):
            raise ColabError(f"노트북 {number}번째 셀의 꼴이 잘못됐다")
        if cell.get("cell_type") == "code":
            src = cell.get("source") or ""
            src = "".join(src) if isinstance(src, list) else src
            if src.strip():
                try:
                    check_cell_syntax(src)
                except SyntaxError as e:
                    raise ColabError(f"노트북 {number}번째 셀(코드로는 {len(cells) + 1}번째) {e.lineno}줄 문법 오류: {e.msg}") from None
                meta = cell.get("metadata") if isinstance(cell.get("metadata"), dict) else {}
                cells.append((src, meta.get(SYNC_CELL_KEY) == "sync"))
    if not cells:
        raise ColabError("돌릴 코드 셀이 없다")
    return cells


def run_notebook(client, session, notebook, deadline, sleep=time.sleep, clock=time.monotonic, sent=None, background=False,
                 poll_every=BG_POLL_SEC):
    """background면 metadata에 synk_run: sync가 없는 셀을 백그라운드 스레드와 짧은 폴링으로 돌린다."""
    results = []
    for i, (src, sync) in enumerate(_code_cells(notebook)):
        if background and not sync:
            out = _execute_background(client, session, src, i + 1, deadline, sleep, clock, sent, poll_every)
        else:
            out = _execute(client, session, src, deadline, sleep, clock, sent)
        results.append(out)
        _raise_execution(out, f"코드 셀 {i + 1} 실행 오류")
    return results


def run_remote_job(client, accelerator="T4", code=None, notebook=None, timeout=3600, create_attempts=3,
                   delete_attempts=3, sleep=time.sleep, clock=time.monotonic, log=None, cleanup_code=None, background=None,
                   poll_every=BG_POLL_SEC):
    """런타임을 만들고 일을 돌린 뒤 반드시 지운다.

    background를 주지 않으면 client.background_cells를 따른다(build_client(background=True)로 만든 클라이언트만 켜져 있다). 켜져 있으면 긴 셀을 커널 안 백그라운드 스레드로 돌리고 짧은 폴링(poll_every초 간격, 호출 하나 60초 안쪽)으로 끝을 기다린다.
    한 호출을 몇 분씩 열어 두다 중간 연결이 끊겨 커널이 인터럽트되는 일을 막는다. 정리 코드는 늘 바로(동기로) 돈다.

    cleanup_code를 주면 본문이 성공하든 오류나 시간 초과로 멈추든, 런타임을 지우기 바로 앞에서 그 세션에 한 번 돌린다
    (예: 메모리에 넣은 토큰 지우기). 이 정리 코드의 결과와 오류는 돌려주지 않는다.

    돌려주는 것: ok, runtime_id, results, error, warnings, code_sent(세션을 만든 뒤 코드를 실제로 보내기 시작했나),
    cleanup(deleted | not_created | runtime_cleanup_failed | uncertain_manual_check_required)
    """
    if (code is None) == (notebook is None):
        raise ColabError("code와 notebook 가운데 하나만 준다")
    if notebook is not None:
        notebook_code_cells(notebook)      # 문법이 틀린 노트북 때문에 런타임을 켜지 않는다
    else:
        ast.parse(code)
        check_compiles(code)
    log = log or (lambda text: print(text, file=sys.stderr))
    if background is None:
        background = getattr(client, "background_cells", False) is True
    out = {"ok": False, "runtime_id": None, "results": [], "error": None, "cleanup": "not_created", "warnings": [], "code_sent": False}
    request_id = str(uuid.uuid4())
    deadline = clock() + timeout
    before, asked, refused, session = set(), False, False, None
    try:
        client.initialize(lambda: _left(deadline, clock))
        before = {r.get("name") for r in client.list_runtimes(min(60, _left(deadline, clock)))}
        for attempt in range(create_attempts):
            left = _left(deadline, clock)  # 이미 시간이 다 됐으면 단위를 쓰는 런타임을 만들지 않는다
            try:
                asked = True
                out["runtime_id"] = client.create_runtime(accelerator, request_id, timeout=min(client.timeout, left)).get("name")
                break
            except RemoteError as e:       # 같은 requestId로 다시 부르면 새로 만들지 않고 이어 기다린다
                refused = attempt == 0 and _is_refused(e)
                if not e.retryable or attempt + 1 >= create_attempts:
                    raise
                sleep(min(2 ** attempt, _left(deadline, clock)))
        if not out["runtime_id"]:
            raise RemoteError("런타임을 만들었다는 답에 이름이 없다")
        session = client.create_session(out["runtime_id"], timeout=min(120, _left(deadline, clock))).get("name")
        if not session:
            raise RemoteError("세션 이름이 없다")
        if notebook is not None:            # code_sent는 첫 execute_code 요청을 실제로 보내기 바로 앞에서 켠다
            out["results"] = run_notebook(client, session, notebook, deadline, sleep, clock, sent=out, background=background,
                                          poll_every=poll_every)
        elif background:
            result = _execute_background(client, session, code, 1, deadline, sleep, clock, out, poll_every)
            out["results"] = [result]
            _raise_execution(result, "실행 오류")
        else:
            result = _execute(client, session, code, deadline, sleep, clock, sent=out)
            out["results"] = [result]
            _raise_execution(result, "실행 오류")
        out["ok"] = True
    except Exception as e:  # noqa: BLE001 - 무엇이 나든 아래에서 지우고 결과로 알린다
        out["error"] = _scrub(client, f"{type(e).__name__}: {e}")
    finally:                # KeyboardInterrupt에도 돈다
        try:
            if cleanup_code and session:
                try:
                    res = client.execute_code(cleanup_code, session=session, timeout=15)
                    if not isinstance(res, dict) or res.get("executionError") or res.get("isError") or not res.get("ok", True):
                        out["warnings"].append("cleanup_code_failed")
                except Exception:  # noqa: BLE001 - 정리 코드가 실패해도 런타임은 아래에서 지운다
                    out["warnings"].append("cleanup_code_failed")
        finally:
            _cleanup(client, out, asked and not refused, before, accelerator, request_id, delete_attempts, sleep, log)
    return out


def _scrub(client, text):
    """클라이언트가 쓴 모든 토큰을 가린다(시험용 가짜 클라이언트는 token.scrub만 있다)."""
    fn = getattr(client, "_scrub_all", None)
    return fn(text) if callable(fn) else client.token.scrub(text)


def _is_refused(e):
    """서버가 「만들지 않았다」고 분명히 답했나. 그 밖의 오류는 만들어졌을 수도 있다고 본다."""
    if isinstance(e.code, int) and 400 <= e.code < 500 and e.code not in (408, 409):
        return True
    return not e.retryable and any(k in str(e) for k in (
        "FAILED_PRECONDITION", "INVALID_ARGUMENT", "PERMISSION_DENIED", "RESOURCE_EXHAUSTED", "UNAUTHENTICATED", "UNIMPLEMENTED"))


def _accelerator_of(runtime):
    spec = runtime.get("runtimeSpec") if isinstance(runtime.get("runtimeSpec"), dict) else {}
    return str(spec.get("accelerator") or runtime.get("accelerator") or "").upper()


def _is_mine(runtime, request_id):
    """목록에 내 요청 번호가 적혀 있어야만 내가 만든 런타임으로 본다."""
    meta = runtime.get("metadata") if isinstance(runtime.get("metadata"), dict) else {}
    return request_id in (runtime.get("requestId"), meta.get("requestId"))


def _find_lost(client, before, accelerator, request_id, sleep, polls=3):
    """만들기 응답을 잃었을 때 새로 생긴 런타임을 찾는다. (내 것이 확실한 이름, 후보들, 목록을 한 번이라도 읽었나)"""
    mine, found, seen = None, [], False
    for i in range(polls):
        try:
            rows = [r for r in client.list_runtimes() if isinstance(r, dict) and r.get("name") and r["name"] not in before]
            seen = True
        except Exception:  # noqa: BLE001
            rows = []
        mine = next((r["name"] for r in rows if _is_mine(r, request_id)), None)
        # GPU 종류가 적혀 있고 다르면 다른 세션이 만든 것이다.
        found = sorted(r["name"] for r in rows if _accelerator_of(r) in ("", str(accelerator).upper()))
        if mine:
            break
        if i + 1 < polls:
            sleep(2 * (i + 1))
    return mine, found, seen


def _cleanup(client, out, uncertain, before, accelerator, request_id, attempts, sleep, log):
    if not out["runtime_id"] and uncertain:
        mine, found, seen = _find_lost(client, before, accelerator, request_id, sleep)
        if mine:
            out["runtime_id"] = mine
            out["warnings"].append({"code": "recovered_after_create_error", "runtime_id": mine, "request_id": request_id})
            log(f"[주의] 만들기 응답을 잃어 요청 번호가 같은 런타임을 찾아 지운다: {mine}")
        else:                              # 하나뿐이어도 같은 계정의 다른 작업일 수 있어 지우지 않고 후보만 알린다
            out["cleanup"] = "uncertain_manual_check_required"
            out["warnings"].append({"code": "uncertain_manual_check_required", "request_id": request_id, "candidates": found if seen else None})
            log(f"[주의] 런타임이 만들어졌는지 알 수 없어 아무것도 지우지 않았다. 코랩의 실행 중 목록을 직접 확인한다. 후보: {', '.join(found) or '없음'}")
            return
    runtime = out["runtime_id"]
    if runtime:
        for attempt in range(attempts):
            try:
                client.delete_runtime(runtime)
                out["cleanup"] = "deleted"
                return
            except Exception as e:  # noqa: BLE001
                out["cleanup"] = "runtime_cleanup_failed"
                out["cleanup_error"] = _scrub(client, f"{type(e).__name__}: {e}")
                if attempt + 1 < attempts:
                    sleep(2 ** attempt)
        out["ok"] = False
        out["warnings"].append({"code": "runtime_cleanup_failed", "runtime_id": runtime})
        log(f"[주의] 런타임을 지우지 못했다. 코랩에서 직접 지운다: {runtime}")
