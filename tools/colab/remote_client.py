"""구글 코랩 원격 MCP를 부르는 작은 클라이언트(JSON-RPC 2.0).

2026-12-04에 공개 tools/list로 확인한 도구: create_runtime, create_session, delete_session, execute_code,
get_subscription, list_sessions, delete_runtime, get_runtime, list_runtimes, list_runtime_specs.
run_notebook 도구는 없어서 노트북은 한 세션에서 코드 셀을 차례로 돌린다.
get_subscription은 요금 등급만 주고 잔액은 주지 않는다.

토큰은 SYNK_COLAB_ACCESS_TOKEN이나 저장소 밖 파일에서만 읽고, 어떤 글에도 그대로 찍지 않는다.
런타임을 만들었으면 실패하든 멈추든 반드시 지운다(쉬는 런타임도 단위를 쓴다).
"""
import ast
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
    """값을 감싸 로그와 repr에 나오지 않게 한다."""
    __slots__ = ("_value",)

    def __init__(self, value):
        value = (value or "").strip()
        if not value or any(ord(c) < 33 or ord(c) > 126 for c in value):
            raise SafetyError("접근 토큰 형식이 잘못됐다")
        self._value = value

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
    value = os.environ.get("SYNK_COLAB_ACCESS_TOKEN")
    if token_file:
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
    if not value:
        raise ColabError("SYNK_COLAB_ACCESS_TOKEN이나 --토큰파일이 필요하다")
    return AccessToken(value)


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
    def __init__(self, token, url=None, transport=None, timeout=660):
        self.token = token if isinstance(token, AccessToken) else AccessToken(token)
        self.url = endpoint_url() if url is None else check_url(url)
        self.transport = transport or urllib_transport
        self.timeout = timeout
        self.session_id = None
        self.protocol = PROTOCOL_VERSION
        self._id = 0
        self._ready = False

    def __repr__(self):
        return f"ColabMcpClient({self.url}, token=***)"

    def _post(self, payload, timeout=None):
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
            raise RemoteError(self.token.scrub(f"요청 실패({type(e).__name__}): {e}"), retryable=True) from None
        sid = next((v for k, v in (resp_headers or {}).items() if k.lower() == "mcp-session-id"), None)
        if sid:
            self.session_id = sid
        return status, resp_headers or {}, body or b""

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
        text = self.token.scrub(message)[:500]
        raise RemoteError(text, code=code, retryable=any(r in text for r in RETRYABLE))

    def _http_error(self, status, body):
        # 먼저 다 가리고 나서 자른다. 순서가 바뀌면 잘린 토큰 조각이 남는다.
        return f"HTTP {status}: {self.token.scrub(body.decode('utf-8', 'replace'))[:300]}"

    def rpc(self, method, params=None, timeout=None):
        self._id += 1
        rid = self._id
        payload = {"jsonrpc": "2.0", "id": rid, "method": method}
        if params is not None:
            payload["params"] = params
        status, headers, body = self._post(payload, timeout)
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
        status, _, body = self._post({"jsonrpc": "2.0", "method": "notifications/initialized"}, limit())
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
                cells.append(src)
    if not cells:
        raise ColabError("돌릴 코드 셀이 없다")
    return cells


def _left(deadline, clock):
    left = deadline - clock()
    if left <= 0:
        raise RemoteError("정한 시간을 넘겼다", code="TIMEOUT")
    return left


def _execute(client, session, code, deadline, sleep, clock, sent=None):
    """서버가 600초에서 끊어도 같은 번호로 다시 불러 이어 듣는다. 코드가 두 번 돌지 않는다.

    sent(dict)를 주면 마감 확인을 통과해 실제로 요청을 보내기 바로 앞에서 sent["code_sent"]를 켠다.
    """
    execution_id, wait = str(uuid.uuid4()), 1
    while True:
        try:
            left = min(client.timeout, _left(deadline, clock))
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


def run_notebook(client, session, notebook, deadline, sleep=time.sleep, clock=time.monotonic, sent=None):
    results = []
    for i, src in enumerate(notebook_code_cells(notebook)):
        out = _execute(client, session, src, deadline, sleep, clock, sent)
        results.append(out)
        _raise_execution(out, f"코드 셀 {i + 1} 실행 오류")
    return results


def run_remote_job(client, accelerator="T4", code=None, notebook=None, timeout=3600, create_attempts=3,
                   delete_attempts=3, sleep=time.sleep, clock=time.monotonic, log=None, cleanup_code=None):
    """런타임을 만들고 일을 돌린 뒤 반드시 지운다.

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
            out["results"] = run_notebook(client, session, notebook, deadline, sleep, clock, sent=out)
        else:
            result = _execute(client, session, code, deadline, sleep, clock, sent=out)
            out["results"] = [result]
            _raise_execution(result, "실행 오류")
        out["ok"] = True
    except Exception as e:  # noqa: BLE001 - 무엇이 나든 아래에서 지우고 결과로 알린다
        out["error"] = client.token.scrub(f"{type(e).__name__}: {e}")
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
                out["cleanup_error"] = client.token.scrub(f"{type(e).__name__}: {e}")
                if attempt + 1 < attempts:
                    sleep(2 ** attempt)
        out["ok"] = False
        out["warnings"].append({"code": "runtime_cleanup_failed", "runtime_id": runtime})
        log(f"[주의] 런타임을 지우지 못했다. 코랩에서 직접 지운다: {runtime}")
