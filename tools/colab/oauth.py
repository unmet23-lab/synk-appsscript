"""구글 코랩 공식 MCP를 부를 OAuth 2.0 토큰을 한 번 로그인으로 받아 두고 저절로 갱신한다(표준 라이브러리만 쓴다).

흐름:
  1. tools/코랩.py 원격 로그인: 내 PC(127.0.0.1)에 잠깐 콜백 서버를 띄우고 브라우저로 구글 동의를 받는다(PKCE S256, state 확인).
  2. 받은 access_token과 refresh_token은 윈도우 DPAPI로 암호화해 상태 폴더(oauth_token.json)에 원자 교체로 저장한다.
  3. 원격 명령은 만료 2분 전부터 refresh_token으로 새 토큰을 받는다. 여러 프로세스가 겹쳐도 oauth_token.lock으로 한 번만 갱신한다.

안전 경계:
  - OAuth 클라이언트는 데스크톱(installed) 유형만 받는다. 웹(web) 유형은 거부한다.
  - 업무 백업과 같이 쓰는 공용 클라이언트(shared_client)는 원격 폐기(revoke)를 막는다. 폐기하면 같은 클라이언트의 백업 토큰까지 끊긴다.
  - 토큰 파일은 공개 저장소 밖, 링크나 정션을 거치지 않는 자리에만 둔다. 복호화에 실패하면 덮거나 지우지 않고 평문으로도 읽지 않는다.
  - 어떤 오류 글에도 access_token, refresh_token, client_secret, 인가 코드가 남지 않게 가린다.

여러 구글 계정(계정 풀):
  - 원격 로그인 --계정 <별명>은 상태 폴더 oauth_accounts/<별명>.json에 계정마다 따로 DPAPI로 암호화해 두고,
    잠금(oauth_accounts/<별명>.lock)과 구독 저장본(ccu_snapshot_<별명>.json)도 계정마다 따로 쓴다.
  - 풀 순서와 활성 계정, 한도 대기(쿨다운)는 oauth_pool.json에 비밀값 없이 적는다. 별명과 순서는 이 PC에만 있고 코드에는 없다.
  - 로그인 때 받은 id_token에서 구글 고유 번호(sub)의 SHA-256만 남겨, 같은 구글 계정을 다른 별명으로 또 고르는 실수를 막는다.
  - 별명 없이 쓰던 oauth_token.json 한 개짜리 길은 그대로 둔다.
"""
import base64
import datetime as _dt
import hashlib
import hmac
import html
import json
import os
import re
import secrets
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from . import common
from .common import REPO_ROOT, ColabError, SafetyError

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
COLAB_SCOPE = "https://www.googleapis.com/auth/colaboratory"
ALLOWED_POST_URLS = (TOKEN_URL, REVOKE_URL)

TOKEN_FILE = "oauth_token.json"
LOCK_FILE = "oauth_token.lock"
CLIENT_ENV = "SYNK_COLAB_OAUTH_CLIENT"
DEDICATED_CLIENT = "colab_oauth_client.json"
SHARED_CLIENT = "workbackup-google-desktop-20261109.json"      # 업무 백업과 같이 쓰는 데스크톱 클라이언트
FALLBACK_CLIENT_GLOB = "workbackup-google-desktop-*.json"     # 보안 폴더에 있는 업무 백업 공용 클라이언트 파일들
SECURE_DIR_NAME = "SYNK_보안"
REFRESH_MARGIN_SEC = 120
LOCK_STALE_SEC = 60
LOCK_WAIT_SEC = 15
CALLBACK_SOCKET_TIMEOUT = 5        # 로그인 콜백 연결 하나가 아무것도 안 보내도 이 초 뒤에 끊는다
SCHEMA = 1
ENTROPY = b"synk-colab-oauth/v1"
CRYPTPROTECT_UI_FORBIDDEN = 0x01
ENABLE_API_URL = "https://console.cloud.google.com/apis/library/colaboratory.googleapis.com?project={project_id}"
RELOGIN = "tools/코랩.py 원격 로그인을 다시 실행한다"

OIDC_SCOPE = "openid"                 # 같은 구글 계정을 가리려고 sub만 받는 표준 비민감 스코프
LOGIN_PROMPT = "select_account consent"
ACCOUNTS_DIR = "oauth_accounts"
POOL_FILE = "oauth_pool.json"
POOL_LOCK_FILE = "oauth_pool.lock"
ACCOUNT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$")
RESERVED_ACCOUNTS = ("default", ".", "..")
_WINDOWS_DEVICE_RE = re.compile(r"(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])$")
COOLDOWN_QUOTA_SEC = 7200            # 한도 · 용량 거절은 두 시간 쉰다
COOLDOWN_AUTH_SEC = 86400            # 인증 거절은 하루 쉰다(다시 로그인하면 바로 풀린다)


class OAuthDecryptError(ColabError):
    """저장한 토큰을 이 PC, 이 윈도우 계정으로 풀지 못했다. 파일은 그대로 둔다."""


# ── 가리기 ─────────────────────────────────────────────────────────────

_SECRET_FIELD_RE = re.compile(r"(?i)((?:access_token|refresh_token|id_token|client_secret|code_verifier|code|token)"
                              r"[\"']?\s*[:=]\s*[\"']?)([^\"'&\s,}]+)")
_GOOGLE_TOKEN_RE = re.compile(r"(?:ya29\.[\w.-]+|1//[\w.-]+|GOCSPX-[\w-]+)")


def mask(text, *values):
    """알려진 비밀값과 비밀처럼 보이는 칸을 모두 가린다."""
    out = str(text)
    for v in sorted((str(v) for v in values if v), key=len, reverse=True):
        out = out.replace(v, "***")
    out = _SECRET_FIELD_RE.sub(lambda m: m.group(1) + "***", out)
    return _GOOGLE_TOKEN_RE.sub("***", out)


# ── 경로 ───────────────────────────────────────────────────────────────

def _assert_outside_repo_no_link(path):
    """공개 저장소 안이거나 링크·정션을 거치는 자리면 SafetyError."""
    raw = str(path or "")
    if not raw.strip() or "\0" in raw:
        raise SafetyError("빈 경로는 쓰지 않는다")
    p = Path(os.path.abspath(raw))
    for cand in (p, Path(os.path.realpath(p))):
        try:
            cand.relative_to(Path(os.path.realpath(REPO_ROOT)))
        except ValueError:
            continue
        raise SafetyError("OAuth 클라이언트와 토큰 파일은 공개 저장소 밖에 둔다")
    for part in [p, *p.parents]:
        if common.is_link(part):
            raise SafetyError(f"링크나 정션을 거친 자리는 쓰지 않는다: {part.name or part}")
    return p


def default_token_path():
    return common.state_dir() / TOKEN_FILE


def _secure_dir():
    return Path.home() / SECURE_DIR_NAME


def _token_path(token_path=None):
    return _assert_outside_repo_no_link(token_path or default_token_path())


def validate_account_name(name):
    """계정 별명을 확인한다. None은 별명 없는 기본 토큰(oauth_token.json)이다. 꼴이 틀리면 SafetyError."""
    if name is None:
        return None
    if not isinstance(name, str):
        raise SafetyError("계정 별명은 글자로 준다")
    shown = name[:40]
    if (not name or any(ch.isspace() for ch in name) or not ACCOUNT_RE.fullmatch(name)
            or name.lower() in RESERVED_ACCOUNTS or _WINDOWS_DEVICE_RE.fullmatch(name.split(".", 1)[0])):
        raise SafetyError(f"계정 별명 꼴이 잘못됐다: {shown!r} (영문이나 숫자로 시작하고 영문 · 숫자 · 점 · 밑줄 · 붙임표로 40자 안, "
                          "default는 쓰지 않는다)")
    return name


def _is_account_name(value):
    try:
        return isinstance(value, str) and validate_account_name(value) == value
    except SafetyError:
        return False


def _accounts_dir():
    return _assert_outside_repo_no_link(common.state_dir() / ACCOUNTS_DIR)


def account_token_path(account=None):
    """계정별 토큰 파일 자리. 별명이 없으면 기존 oauth_token.json이다."""
    name = validate_account_name(account)
    if name is None:
        return default_token_path()
    folder = _accounts_dir()
    path = _assert_outside_repo_no_link(folder / f"{name}.json")
    try:
        rel = path.relative_to(folder)
    except ValueError:
        raise SafetyError("계정 토큰은 oauth_accounts 폴더 안에만 둔다") from None
    if len(rel.parts) != 1:
        raise SafetyError("계정 토큰은 oauth_accounts 폴더 바로 아래에만 둔다")
    return path


def account_snapshot_path(account=None):
    """계정별 구독 저장본 자리. 별명이 없으면 기존 ccu_snapshot.json이다."""
    name = validate_account_name(account)
    if name is None:
        return common.state_dir() / "ccu_snapshot.json"
    return _assert_outside_repo_no_link(common.state_dir() / f"ccu_snapshot_{name}.json")


def _resolve_token_path(token_path=None, account=None):
    if account is not None:
        if token_path is not None:
            raise ColabError("토큰 자리와 계정 별명은 함께 주지 않는다")
        return account_token_path(account)
    return _token_path(token_path)


# ── 망 ─────────────────────────────────────────────────────────────────

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None          # 다른 주소로 비밀값이 따라가지 않게 한다


def urllib_form_post(url, data, timeout=30):
    """(상태, 본문 바이트)를 돌려준다. 정해진 구글 주소로만 보낸다."""
    if url not in ALLOWED_POST_URLS:
        raise SafetyError("OAuth 요청은 구글 공식 토큰 주소로만 보낸다")
    body = urllib.parse.urlencode(data).encode("ascii")
    req = urllib.request.Request(url, data=body, method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "synk-colab-oauth/1.0"})
    try:
        with urllib.request.build_opener(_NoRedirect).open(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        with e:
            return e.code, e.read()


def _post(url, data, transport=None, timeout=30, secrets_=()):
    send = transport or urllib_form_post
    try:
        status, body = send(url, data, timeout)
    except SafetyError:
        raise
    except Exception as e:  # noqa: BLE001 - 망 오류를 같은 꼴로 바꾸고 비밀값을 가린다
        raise ColabError(mask(f"OAuth 요청 실패({type(e).__name__}): {e}", *secrets_, *data.values())) from None
    try:
        value = json.loads((body or b"{}").decode("utf-8", "replace") or "{}")
    except ValueError:
        value = {}
    return status, value if isinstance(value, dict) else {}


# ── 암호화(윈도우 DPAPI) ───────────────────────────────────────────────

def _is_windows():
    return os.name == "nt"


_DPAPI = None


def _dpapi():
    """crypt32, kernel32 함수의 인자와 반환 꼴을 모두 정해 64비트 포인터가 잘리지 않게 한다."""
    global _DPAPI
    if _DPAPI is None:
        import ctypes
        from ctypes import wintypes

        class DATA_BLOB(ctypes.Structure):
            _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]
        P = ctypes.POINTER(DATA_BLOB)
        crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        protect = crypt32.CryptProtectData
        protect.argtypes = [P, wintypes.LPCWSTR, P, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, P]
        protect.restype = wintypes.BOOL
        unprotect = crypt32.CryptUnprotectData
        unprotect.argtypes = [P, ctypes.POINTER(wintypes.LPWSTR), P, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, P]
        unprotect.restype = wintypes.BOOL
        local_free = kernel32.LocalFree
        local_free.argtypes = [ctypes.c_void_p]
        local_free.restype = ctypes.c_void_p
        _DPAPI = (ctypes, DATA_BLOB, protect, unprotect, local_free)
    return _DPAPI


def _dpapi_call(data, encrypt):
    ctypes, DATA_BLOB, protect, unprotect, local_free = _dpapi()

    def blob(raw):
        buf = ctypes.create_string_buffer(raw, len(raw))
        return DATA_BLOB(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), buf
    src, _src_buf = blob(data)
    ent, _ent_buf = blob(ENTROPY)
    out = DATA_BLOB()
    fn = protect if encrypt else unprotect
    try:
        ok = fn(ctypes.byref(src), None, ctypes.byref(ent), None, None, CRYPTPROTECT_UI_FORBIDDEN, ctypes.byref(out))
        if not ok:
            raise OSError(ctypes.get_last_error(), "DPAPI 호출 실패")
        return ctypes.string_at(out.pbData, out.cbData)
    finally:
        if out.pbData:
            local_free(ctypes.cast(out.pbData, ctypes.c_void_p))


def protect_secret(text):
    data = str(text).encode("utf-8")
    if _is_windows():
        try:
            return "dpapi:" + base64.b64encode(_dpapi_call(data, True)).decode("ascii")
        except OSError as e:
            raise ColabError(f"토큰을 암호화하지 못했다(DPAPI 오류 {e.errno})") from None
    return "plain:" + base64.b64encode(data).decode("ascii")


def unprotect_secret(blob):
    text = str(blob or "")
    try:
        if text.startswith("dpapi:"):
            if not _is_windows():
                raise OAuthDecryptError("윈도우에서 암호화한 토큰은 이 운영체제에서 풀 수 없다. " + RELOGIN)
            return _dpapi_call(base64.b64decode(text[6:], validate=True), False).decode("utf-8")
        if text.startswith("plain:") and not _is_windows():
            return base64.b64decode(text[6:], validate=True).decode("utf-8")
    except OAuthDecryptError:
        raise
    except (OSError, ValueError, UnicodeDecodeError):
        raise OAuthDecryptError("저장한 코랩 토큰을 풀지 못했다(다른 PC나 다른 윈도우 계정에서 만들었거나 파일이 손상됐다). "
                                "파일은 그대로 두었다. " + RELOGIN) from None
    raise OAuthDecryptError("저장한 코랩 토큰의 암호화 꼴을 받을 수 없다(윈도우는 평문 토큰을 읽지 않는다). " + RELOGIN)


# ── 클라이언트 JSON ────────────────────────────────────────────────────

class OAuthClient:
    __slots__ = ("client_id", "client_secret", "project_id", "client_id_sha256", "shared_client", "path")

    def __init__(self, client_id, client_secret, project_id, shared_client, path):
        self.client_id, self.client_secret, self.project_id = client_id, client_secret, project_id
        self.client_id_sha256 = hashlib.sha256(client_id.encode("utf-8")).hexdigest()
        self.shared_client, self.path = bool(shared_client), str(path)

    def __repr__(self):
        return (f"OAuthClient(project_id={self.project_id!r}, client_id_sha256={self.client_id_sha256[:12]}…, "
                f"shared_client={self.shared_client}, client_secret=***)")

    __str__ = __repr__

    def __reduce__(self):
        raise TypeError("OAuth 클라이언트는 저장하지 않는다")


def _fallback_client_paths():
    """이 PC 보안 폴더에 실제로 있는 업무 백업 공용 클라이언트 파일들."""
    try:
        return sorted(p for p in _secure_dir().glob(FALLBACK_CLIENT_GLOB) if p.is_file())
    except OSError:
        return []


def _client_id_sha256_of(path):
    """클라이언트 JSON의 installed.client_id SHA-256. 읽지 못하면 None이다."""
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        cid = raw["installed"]["client_id"]
    except (OSError, ValueError, UnicodeDecodeError, KeyError, TypeError):
        return None
    if not isinstance(cid, str) or not cid.strip():
        return None
    return hashlib.sha256(cid.strip().encode("utf-8")).hexdigest()


def _project_id_of(path):
    """클라이언트 JSON의 installed.project_id. 없거나 읽지 못하면 None이다(공개 소스에는 어떤 프로젝트 ID도 적지 않는다)."""
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        pid = raw["installed"]["project_id"]
    except (OSError, ValueError, UnicodeDecodeError, KeyError, TypeError):
        return None
    return pid.strip() if isinstance(pid, str) and pid.strip() else None


def _norm_real(path):
    try:
        return os.path.normcase(os.path.realpath(path))
    except (OSError, ValueError):
        return None


def _is_shared_client(client_path, client_id_sha256, existing_rec=None, project_id=None):
    """업무 백업과 같이 쓰는 클라이언트인가. 로그인 · 갱신 · 로그아웃 · 클라이언트 읽기가 모두 이 판정 하나만 쓴다.

    1. 기존 토큰 기록에 shared_client=True가 이미 있으면 공용이다(한 번 공용이면 계속 공용).
    2. 파일 이름에 workbackup이 들었거나 보안 폴더의 공용 파일과 같은 자리면 공용이다.
    3. 이 PC 보안 폴더의 공용 파일과 client_id가 같으면, 이름을 colab_oauth_client.json으로 바꾼 사본이어도 공용이다.
    4. 구글 원격 폐기는 구글 클라우드 프로젝트 단위로 권한을 끊을 수 있어, 공용 파일과 project_id가 같아도 공용이다.
       프로젝트 ID는 이 PC의 공용 파일에서 그때그때 읽어 견주고 코드에는 적지 않는다.
    """
    if isinstance(existing_rec, dict) and existing_rec.get("shared_client") is True:
        return True
    fallbacks = _fallback_client_paths()
    if client_path:
        p = Path(str(client_path))
        if "workbackup" in p.name.lower():
            return True
        real = _norm_real(p)
        if real is not None and any(real == _norm_real(fb) for fb in fallbacks):
            return True
    if client_id_sha256:
        for fb in fallbacks:
            sha = _client_id_sha256_of(fb)
            if sha and hmac.compare_digest(sha, str(client_id_sha256)):
                return True
    projects = {p.strip() for p in (project_id, existing_rec.get("project_id") if isinstance(existing_rec, dict) else None,
                                    _project_id_of(client_path) if client_path else None)
                if isinstance(p, str) and p.strip()}
    if projects:
        for fb in fallbacks:
            pid = _project_id_of(fb)
            if pid and any(hmac.compare_digest(pid, p) for p in projects):
                return True
    return False


def find_client_path(client_path=None):
    """(경로, 공용 클라이언트인가). 명시 → 환경변수 → 전용 → 업무 백업 공용 순서다."""
    given = client_path or os.environ.get(CLIENT_ENV)
    if given:
        p = _assert_outside_repo_no_link(given)
        if not p.is_file():
            raise ColabError(f"OAuth 클라이언트 JSON이 없다: {p.name}")
        return p, _is_shared_client(p, _client_id_sha256_of(p))
    for name in (DEDICATED_CLIENT, SHARED_CLIENT):
        p = _secure_dir() / name
        if p.is_file():
            p = _assert_outside_repo_no_link(p)
            return p, _is_shared_client(p, _client_id_sha256_of(p))
    raise ColabError(f"OAuth 클라이언트 JSON이 없다. 구글 클라우드에서 데스크톱 앱 클라이언트를 만들어 ~/{SECURE_DIR_NAME}/{DEDICATED_CLIENT}에 두거나 "
                     f"--클라이언트나 {CLIENT_ENV}로 자리를 준다")


def load_client_config(client_path=None):
    path, _ = find_client_path(client_path)
    try:
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError, UnicodeDecodeError):
        raise ColabError(f"OAuth 클라이언트 JSON을 읽지 못했다: {path.name}") from None
    if not isinstance(raw, dict) or "installed" not in raw:
        if isinstance(raw, dict) and "web" in raw:
            raise SafetyError("웹(web) 유형 OAuth 클라이언트는 쓰지 않는다. 데스크톱 앱(installed) 유형을 만든다")
        raise ColabError("OAuth 클라이언트 JSON에 installed 칸이 없다(데스크톱 앱 유형이어야 한다)")
    conf = raw["installed"]
    cid, csec = (conf.get("client_id") if isinstance(conf, dict) else None), (conf.get("client_secret") if isinstance(conf, dict) else None)
    if not isinstance(cid, str) or not cid.strip() or not isinstance(csec, str) or not csec.strip():
        raise ColabError("OAuth 클라이언트 JSON에 client_id나 client_secret이 없다")
    pid = conf.get("project_id") if isinstance(conf.get("project_id"), str) else None
    sha = hashlib.sha256(cid.strip().encode("utf-8")).hexdigest()
    return OAuthClient(cid.strip(), csec.strip(), pid, _is_shared_client(path, sha, project_id=pid), path)


# ── 토큰 파일 ──────────────────────────────────────────────────────────

def _replace_retry(src, dst, attempts=5, wait=0.05):
    for i in range(attempts):
        try:
            os.replace(src, dst)
            return
        except PermissionError:          # 윈도우: 다른 프로세스가 잠깐 읽고 있다
            if i + 1 >= attempts:
                raise
            time.sleep(wait)


def _atomic_write_private(path, text):
    """같은 폴더 임시 파일 + os.replace. 실패하면 기존 파일은 그대로 남는다."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        fd = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(text.encode("utf-8"))
            f.flush()
            os.fsync(f.fileno())
        if not _is_windows():
            os.chmod(tmp, 0o600)
        _replace_retry(tmp, path)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


def _read_record(path):
    try:
        rec = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ColabError("저장한 코랩 OAuth 토큰이 없다. tools/코랩.py 원격 로그인을 먼저 실행한다") from None
    except (OSError, ValueError, UnicodeDecodeError):
        raise ColabError("코랩 OAuth 토큰 파일을 읽지 못했다(파일은 그대로 두었다). " + RELOGIN) from None
    if not isinstance(rec, dict) or rec.get("schema") != SCHEMA or not isinstance(rec.get("secret"), str):
        raise ColabError("코랩 OAuth 토큰 파일 꼴이 다르다(파일은 그대로 두었다). " + RELOGIN)
    if not _is_windows():
        mode = os.stat(path).st_mode & 0o777
        if mode & 0o077:
            raise SafetyError("코랩 OAuth 토큰 파일 권한이 너무 넓다. chmod 600으로 줄인다")
    return rec


def _secrets_of(rec):
    try:
        value = json.loads(unprotect_secret(rec["secret"]))
    except ValueError:
        raise OAuthDecryptError("풀어 낸 코랩 토큰의 꼴이 다르다(파일은 그대로 두었다). " + RELOGIN) from None
    if not isinstance(value, dict) or not isinstance(value.get("access_token"), str) or not isinstance(value.get("refresh_token"), str):
        raise OAuthDecryptError("풀어 낸 코랩 토큰에 칸이 모자라다(파일은 그대로 두었다). " + RELOGIN)
    return value


def _save(path, client, access_token, refresh_token, expires_at, obtained_at, scope, shared=None, sub_sha256=None, account=None):
    """shared를 주면 그 값(한 번 공용이던 토큰을 계속 공용으로 두는 단조 값)을, 아니면 클라이언트 판정을 적는다.

    sub_sha256(구글 고유 번호의 해시, 원문 아님)와 account(별명)는 있을 때만 적는다.
    """
    shared = client.shared_client if shared is None else bool(shared)
    rec = {"schema": SCHEMA, "client_id_sha256": client.client_id_sha256, "shared_client": shared,
           "project_id": client.project_id, "client_path": client.path, "scope": scope,
           "expires_at": float(expires_at), "obtained_at": float(obtained_at),
           "secret": protect_secret(json.dumps({"access_token": access_token, "refresh_token": refresh_token}))}
    if isinstance(sub_sha256, str) and re.fullmatch(r"[0-9a-f]{64}", sub_sha256):
        rec["sub_sha256"] = sub_sha256
    if _is_account_name(account):
        rec["account"] = account
    _atomic_write_private(path, json.dumps(rec, ensure_ascii=False, indent=2) + "\n")
    return rec


def _access(value, rec=None):
    """AccessToken으로 감싼다. rec(토큰 기록)에 구글 고유 번호 해시가 있으면 그 계정 주체를 함께 달아,
    긴 실행 도중 같은 별명에 다른 구글 계정이 다시 로그인돼도 클라이언트가 그 토큰으로 갈아타지 않게 한다."""
    from .remote_client import AccessToken
    sub = rec.get("sub_sha256") if isinstance(rec, dict) else None
    return AccessToken(value, subject=sub if isinstance(sub, str) and re.fullmatch(r"[0-9a-f]{64}", sub) else None)


# ── 잠금(PID와 시각) ───────────────────────────────────────────────────

def pid_alive(pid):
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    if pid == os.getpid():
        return True
    if _is_windows():
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        k.OpenProcess.restype = wintypes.HANDLE
        k.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        k.GetExitCodeProcess.restype = wintypes.BOOL
        k.CloseHandle.argtypes = [wintypes.HANDLE]
        k.CloseHandle.restype = wintypes.BOOL
        h = k.OpenProcess(0x1000, False, pid)          # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return ctypes.get_last_error() == 5          # 권한이 없으면 살아 있는 남의 프로세스다
        try:
            code = wintypes.DWORD()
            return bool(k.GetExitCodeProcess(h, ctypes.byref(code))) and code.value == 259     # STILL_ACTIVE
        finally:
            k.CloseHandle(h)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


class PidFileLock:
    """운영체제 커널 파일 잠금(윈도우 msvcrt.locking, 그 밖 fcntl.flock)으로 한 프로세스만 들어가게 한다.

    잠금을 쥔 프로세스가 죽거나 PC가 꺼지면 커널이 바로 풀어 주므로 낡은 잠금을 넘겨받는 교체 경합이 없고,
    살아 있는 긴 실행은 뒤에 온 명령의 stale_after와 상관없이 끝까지 잠금을 지킨다.
    파일에 적는 {pid, created_at, expires_at}은 사람이 보는 진단용이고 판정에 쓰지 않는다. 파일은 지우지 않는다.
    wait초 안에 못 잡으면 busy_message로 ColabError다. wait=0이면 한 번만 시도한다.
    """

    def __init__(self, path, stale_after=LOCK_STALE_SEC, wait=LOCK_WAIT_SEC, busy_message=None, clock=time.time):
        self.path, self.stale_after, self.wait, self.clock = Path(path), stale_after, wait, clock
        self.busy_message = busy_message or f"다른 프로세스가 잠금을 쥐고 있다: {self.path.name}"
        self._fd = None

    @staticmethod
    def _lock(fd):
        try:
            if _is_windows():
                import msvcrt
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)          # 0번 바이트 비차단 배타 잠금
            else:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            return False

    @staticmethod
    def _unlock(fd):
        try:
            if _is_windows():
                import msvcrt
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_UN)
        except OSError:
            pass

    def _open(self):
        _assert_outside_repo_no_link(self.path)          # 잠금 파일 자체나 부모가 링크·정션이면 열기 전에 막는다
        try:
            return os.open(self.path, os.O_RDWR | os.O_CREAT | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0), 0o600)
        except PermissionError:          # 윈도우: 다른 프로세스가 잠깐 지우거나 바꾸는 중이다
            return None

    def _note(self, fd):
        _assert_outside_repo_no_link(self.path)
        now = self.clock()
        info = {"pid": os.getpid(), "created_at": now, "expires_at": now + float(self.stale_after or 0)}
        try:
            os.lseek(fd, 0, os.SEEK_SET)
            os.ftruncate(fd, 0)
            os.write(fd, json.dumps(info).encode("utf-8"))
        except OSError:
            pass                          # 진단 글을 못 써도 잠금은 쥐고 있다

    def __enter__(self):
        _assert_outside_repo_no_link(self.path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        end = time.monotonic() + max(0.0, float(self.wait or 0))
        while True:
            fd = self._open()
            if fd is not None:
                if self._lock(fd):
                    try:
                        self._note(fd)    # 기록 전에도 자리를 다시 본다. 막히면 잡은 잠금을 풀고 닫는다
                    except SafetyError:
                        self._unlock(fd)
                        os.close(fd)
                        raise
                    self._fd = fd
                    return self
                os.close(fd)
            if time.monotonic() >= end:
                raise ColabError(self.busy_message)
            time.sleep(0.05)

    def __exit__(self, *_):
        fd, self._fd = self._fd, None
        if fd is None:
            return
        try:
            try:
                _assert_outside_repo_no_link(self.path)
                os.lseek(fd, 0, os.SEEK_SET)
                os.ftruncate(fd, 0)       # 풀린 잠금에 옛 진단 글이 남지 않게 비운다
            except (OSError, SafetyError):
                pass
            self._unlock(fd)
        finally:
            os.close(fd)


# ── PKCE와 로그인 ──────────────────────────────────────────────────────

def make_pkce():
    verifier = secrets.token_urlsafe(64)[:96]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    return verifier, challenge


_DONE_HTML = """<!doctype html><html lang="ko"><meta charset="utf-8"><title>SYNK 코랩 로그인</title>
<body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;line-height:1.6">
<h2>SYNK 코랩 로그인</h2><p>인증 코드를 받았습니다. 터미널에서 로그인 완료 여부를 확인한 뒤 이 창을 닫아 주세요.</p></body></html>"""
_ERR_HTML = """<!doctype html><html lang="ko"><meta charset="utf-8"><title>SYNK 코랩 로그인</title>
<body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;line-height:1.6">
<h2>코랩 로그인이 끝나지 않았습니다</h2><p>{msg}</p><p>터미널로 돌아가 다시 시도해 주세요.</p></body></html>"""


def _make_handler(expected_state, box):
    class Handler(BaseHTTPRequestHandler):
        timeout = CALLBACK_SOCKET_TIMEOUT       # setup()이 연결에 settimeout을 건다. 말 없는 연결이 마감을 막지 못한다

        def handle(self):
            try:
                super().handle()
            except (socket.timeout, ConnectionError, OSError):
                self.close_connection = True

        def _send(self, code, body):
            data = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):  # noqa: N802
            parts = urllib.parse.urlsplit(self.path)
            if parts.path != "/callback":
                self._send(404, "<!doctype html><title>404</title>")
                return
            q = urllib.parse.parse_qs(parts.query, keep_blank_values=True)
            state = (q.get("state") or [""])[0]
            if not hmac.compare_digest(state.encode("utf-8"), expected_state.encode("utf-8")):
                self._send(400, _ERR_HTML.format(msg="요청 확인값(state)이 맞지 않아 무시했습니다."))
                return                       # 남이 보낸 요청일 수 있어 계속 기다린다
            if q.get("error"):
                err = (q.get("error") or [""])[0][:100]
                self._send(400, _ERR_HTML.format(msg=html.escape(f"구글이 거절했습니다: {err}")))
                box["error"] = err
                return
            code = (q.get("code") or [""])[0]
            if not code:
                self._send(400, _ERR_HTML.format(msg="인가 코드가 없습니다."))
                return
            self._send(200, _DONE_HTML)
            box["code"] = code

        def log_message(self, *a):
            pass
    return Handler


def _check_token_response(status, value, secrets_):
    if status != 200 or "error" in value:
        # 먼저 비밀값을 가리고 나서 자른다. 순서가 바뀌면 잘린 비밀 조각이 가림을 피해 남는다.
        err = mask(str(value.get("error") or f"HTTP {status}"), *secrets_)[:80]
        desc = mask(str(value.get("error_description") or ""), *secrets_)[:200]
        if err == "invalid_grant":
            raise ColabError("코랩 OAuth 인증이 만료되거나 취소됐다. " + RELOGIN)
        raise ColabError(mask(f"구글 토큰 요청이 거절됐다: {err} {desc}".strip(), *secrets_))
    if not isinstance(value.get("access_token"), str) or not value["access_token"]:
        raise ColabError("구글 토큰 응답에 access_token이 없다")


def _expires_in(value):
    try:
        n = int(value.get("expires_in", 3600))
    except (TypeError, ValueError):
        n = 3600
    return max(60, min(n, 86400))


def _is_api_disabled(e):
    """API가 꺼진 경우만 참이다. 권한 부족 같은 일반 403이나 PERMISSION_DENIED는 API를 켠다고 풀리지 않는다."""
    text = str(e)
    low = text.lower()
    return ("SERVICE_DISABLED" in text or "has not been used in project" in low or "api has not been used" in low
            or ("colaboratory.googleapis.com" in low and "disabled" in low))


def save_account_snapshot(snap, account=None):
    """구독 저장본을 계정별로 적는다. 별명이 없으면 기존 ccu_snapshot.json이다."""
    name = validate_account_name(account)
    if name is None:
        common.save_ccu_snapshot(snap)
        return
    if not snap.get("ok"):
        raise ColabError(snap.get("error") or "잘못된 구독 응답은 저장하지 않는다")
    common.atomic_write_json(account_snapshot_path(name), {"schema": common.SCHEMA_VERSION, "at": common.now_iso(), **snap})


def load_account_snapshot(account=None, max_age_hours=24):
    """계정별 구독 저장본. 없거나 깨졌거나 오래되면 무료로 본다(다른 계정 저장본은 읽지 않는다)."""
    name = validate_account_name(account)
    if name is None:
        return common.load_ccu_snapshot(max_age_hours)
    closed = {"ok": False, "currentBalance": 0.0, "eligibleGpus": [], "ineligibleGpus": [], "paidUnlocked": False}
    path = account_snapshot_path(name)
    if not path.exists():
        return {**closed, "error": "아직 확인한 적 없음"}
    try:
        saved = common.read_json(path)
        info = common.parse_ccu_info(saved)
        at = _dt.datetime.fromisoformat(saved["at"])
        age = (_dt.datetime.now(common.KST) - at).total_seconds() / 3600
    except (ValueError, TypeError, KeyError, OverflowError, OSError) as e:
        return {**closed, "error": f"저장본을 못 읽음({type(e).__name__})"}
    if not info["ok"]:
        return info
    info["tier"] = saved.get("tier") if isinstance(saved.get("tier"), str) else None
    if age > max_age_hours or age < -1:
        return {**info, "paidUnlocked": False, "stale": True, "at": saved["at"], "error": "확인한 지 하루가 넘음"}
    return {**info, "at": saved["at"], "stale": False}


def _update_snapshot(info, account=None):
    """MCP가 준 GPU 목록과 등급을 (계정별) 구독 저장본에 적는다.

    MCP는 잔액을 주지 않으므로(balanceKnown False) 예전 저장본의 잔액을 옮겨 적지 않는다. 다른 계정이거나 오래된 값을
    방금 확인한 것처럼 남기지 않으려는 것이다. 잔액 0이면 유료 GPU 실행은 막히고 무료 T4는 그대로 된다.
    """
    tier = str(info.get("tier") or "")
    snap = {"ok": True, "currentBalance": 0.0, "balanceKnown": False, "eligibleGpus": list(info.get("eligibleGpus") or []),
            "ineligibleGpus": list(info.get("ineligibleGpus") or []), "paidUnlocked": bool(tier and "FREE" not in tier.upper()),
            "tier": tier or None, "source": "mcp"}
    save_account_snapshot(snap, account)
    return snap


def _reset_snapshot(account=None):
    """새 로그인 직후 (그 계정의) 구독 저장본을 잔액 0, 무료 T4로 덮는다. 쓰지 못하면 저장본을 지워 무료로 보게 한다."""
    try:
        save_account_snapshot({"ok": True, "currentBalance": 0.0, "balanceKnown": False, "eligibleGpus": ["T4"], "ineligibleGpus": [],
                               "paidUnlocked": False, "tier": None, "source": "login_reset"}, account)
    except Exception:  # noqa: BLE001 - 덮지 못하면 지운다. 지우지도 못하면 아래 MCP 확인이 덮는다
        try:
            account_snapshot_path(account).unlink(missing_ok=True)
        except (OSError, ColabError):
            pass


def _extract_sub_sha256(id_token):
    """id_token(JWT)의 payload에서 구글 고유 번호 sub를 꺼내 SHA-256만 돌려준다. 원문은 어디에도 남기지 않는다.

    구글 공식 토큰 주소가 HTTPS로 바로 준 응답이라 서명 키는 따로 조회하지 않는다. 없거나 꼴이 틀리면 None이다.
    """
    if not isinstance(id_token, str) or id_token.count(".") != 2:
        return None
    try:
        part = id_token.split(".")[1]
        payload = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    sub = payload.get("sub") if isinstance(payload, dict) else None
    if not isinstance(sub, str) or not sub.strip():
        return None
    return hashlib.sha256(sub.strip().encode("utf-8")).hexdigest()


def _same_subject_account(sub_sha256, except_account):
    """같은 sub 해시를 이미 가진 다른 별명. 없으면 None이다."""
    for name in _account_files():
        if name == except_account:
            continue
        rec = _peek_record(account_token_path(name))
        saved = rec.get("sub_sha256") if isinstance(rec, dict) else None
        if isinstance(saved, str) and hmac.compare_digest(saved, sub_sha256):
            return name
    return None


def _peek_record(path):
    """잠금 없이 기존 토큰 기록을 읽는다. 없거나 못 읽으면 None이다(판정 보조용, 파일은 건드리지 않는다)."""
    try:
        return _read_record(path)
    except ColabError:
        return None


def _still_my_login(path, my_obtained, sub_sha256):
    """토큰 자리에 아직 이 로그인이 저장한 토큰이 있나. obtained_at이 그대로면 참이다.
    그사이 확인용 호출이 토큰을 갱신해 obtained_at이 바뀌었어도 같은 구글 계정(sub 해시)이면 참이다."""
    rec = _peek_record(path)
    if not isinstance(rec, dict):
        return False
    try:
        if float(rec.get("obtained_at")) == float(my_obtained):
            return True
    except (TypeError, ValueError):
        pass
    saved = rec.get("sub_sha256")
    return bool(sub_sha256) and isinstance(saved, str) and hmac.compare_digest(saved, sub_sha256)


def login(client_path=None, token_path=None, open_browser=True, timeout=300, transport=None, client_factory=None,
          auth_callback=None, clock=time.time, log=None, account=None, allow_duplicate_subject=False):
    """브라우저 동의로 토큰을 받아 저장하고 코랩 MCP로 실제로 불러 본다. 결과 dict를 돌려준다(비밀값 없음).

    account를 주면 그 별명 자리(oauth_accounts/<별명>.json)에 저장하고 계정 풀에 올린다(한도 대기도 바로 푼다).
    같은 구글 계정(sub 해시)이 이미 다른 별명으로 있으면 allow_duplicate_subject가 아닌 한 저장하지 않고 ColabError다.
    """
    log = log or (lambda text: print(text, file=sys.stderr))
    account = validate_account_name(account)
    if account is not None:
        twin = next((n for n in _account_files() if n.lower() == account.lower() and n != account), None)
        if twin:                         # 윈도우 파일 이름은 대소문자를 가리지 않아 한 파일을 두 별명이 나눠 쓰게 된다
            raise SafetyError(f"대소문자만 다른 계정 별명 '{twin}'이 이미 있다. 그 이름을 그대로 쓴다")
    client = load_client_config(client_path)
    path = _resolve_token_path(token_path, account)
    verifier, challenge = make_pkce()
    state = secrets.token_urlsafe(32)
    box = {}
    handler = _make_handler(state, box)
    server = HTTPServer(("127.0.0.1", 0), handler)
    try:
        port = server.server_address[1]
        redirect_uri = f"http://127.0.0.1:{port}/callback"
        auth_url = AUTH_URL + "?" + urllib.parse.urlencode({
            "client_id": client.client_id, "redirect_uri": redirect_uri, "response_type": "code",
            "scope": f"{COLAB_SCOPE} {OIDC_SCOPE}", "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
            "access_type": "offline", "prompt": LOGIN_PROMPT})
        log("브라우저에서 구글 계정으로 코랩 사용을 허락해 주세요. 창이 안 뜨면 아래 주소를 직접 엽니다."
            + (f" (계정 별명 '{account}': 계정 선택 창에서 이 별명에 쓸 구글 계정을 고릅니다)" if account else ""))
        log(auth_url)
        if auth_callback is not None:
            auth_callback(auth_url)
        elif open_browser:
            import webbrowser
            try:
                webbrowser.open(auth_url)
            except Exception:  # noqa: BLE001 - 창을 못 열어도 주소는 위에 찍었다
                pass
        deadline = time.monotonic() + timeout
        while "code" not in box and "error" not in box:
            rem = deadline - time.monotonic()
            if rem <= 0:
                raise ColabError(f"{timeout}초 안에 구글 로그인이 끝나지 않았다. 다시 실행한다")
            # 대기와 말 없는 연결 모두 남은 마감 시간까지만 기다린다(짧은 --시간에서도 마감을 크게 넘기지 않게)
            server.timeout = min(0.5, max(0.05, rem))
            handler.timeout = min(float(CALLBACK_SOCKET_TIMEOUT), max(0.1, rem))
            server.handle_request()
    finally:
        server.server_close()
    if "error" in box:
        raise ColabError(f"구글 로그인이 거절됐다: {box['error']}")
    code = box["code"]
    secrets_ = (code, verifier, client.client_secret)
    status, value = _post(TOKEN_URL, {"grant_type": "authorization_code", "code": code, "code_verifier": verifier,
                                      "client_id": client.client_id, "client_secret": client.client_secret,
                                      "redirect_uri": redirect_uri}, transport, secrets_=secrets_)
    _check_token_response(status, value, secrets_)
    access, refresh = value["access_token"], value.get("refresh_token")
    secrets_ += (access, refresh, value.get("id_token") if isinstance(value.get("id_token"), str) else None)
    if not isinstance(refresh, str) or not refresh:
        # 공용 클라이언트의 앱 접근을 지우면 업무 백업 토큰까지 끊긴다. 기존 토큰이 공용으로 적혀 있어도 공용으로 안내한다
        if _is_shared_client(client.path, client.client_id_sha256, existing_rec=_peek_record(path)):
            raise ColabError("구글이 refresh_token을 주지 않았다. 이 클라이언트는 업무 백업과 공유 중이므로 계정 화면에서 앱 접근을 지우지 말고, "
                             f"코랩 전용 Desktop 클라이언트(~/{SECURE_DIR_NAME}/{DEDICATED_CLIENT})를 만들어 로그인한다")
        raise ColabError("구글이 refresh_token을 주지 않았다. myaccount.google.com의 「서드파티 연결」에서 이 앱 접근을 지운 뒤 다시 로그인한다")
    scopes = str(value.get("scope") or "").split()
    if COLAB_SCOPE not in scopes:
        raise ColabError("코랩 권한(colaboratory)을 허락받지 못했다. 동의 화면에서 코랩 항목을 체크하고 다시 로그인한다")
    _access(access)                      # 꼴이 이상한 토큰은 저장 전에 거른다
    sub_sha256 = _extract_sub_sha256(value.get("id_token"))

    def save_token():
        with _token_lock(path):          # 갱신·로그아웃과 같은 잠금 안에서 쓴다(옛 토큰이 새 로그인을 덮지 않게)
            old = _peek_record(path)
            same = isinstance(old, dict) and hmac.compare_digest(str(old.get("client_id_sha256") or ""), client.client_id_sha256)
            # 같은 클라이언트로 한 번 공용이던 토큰은 계속 공용이다
            shared_ = _is_shared_client(client.path, client.client_id_sha256, existing_rec=old if same else None,
                                        project_id=client.project_id)
            now_ = clock()
            _save(path, client, access, refresh, now_ + _expires_in(value), now_, " ".join(scopes), shared=shared_,
                  sub_sha256=sub_sha256, account=account)
            return shared_, now_

    if account is None:
        shared, my_obtained = save_token()
    else:
        # 같은 구글 계정 검사, 토큰 저장, 풀 올리기를 풀 잠금 하나 안에서 한다. 두 별명이 같은 구글 계정으로 동시에 로그인해도
        # 둘 다 검사를 통과해 저장하는 일이 없다. 잠금 순서는 늘 oauth_pool.lock 다음 oauth_accounts/<별명>.lock이다.
        with _pool_lock():
            if sub_sha256 and not allow_duplicate_subject:
                other = _same_subject_account(sub_sha256, account)
                if other:
                    raise ColabError(f"이미 '{other}' 계정으로 로그인된 같은 구글 계정이다. 다른 구글 계정을 선택한다")
            shared, my_obtained = save_token()
            _register_locked(account)    # 풀에 올리고, 다시 로그인했으니 한도 대기도 바로 푼다
    access = refresh = value = None
    # MCP 확인이 실패해도 이전 계정의 유료 잔액이 남지 않게, 부르기 전에 (이 계정의) 구독 저장본을 잔액 0으로 먼저 덮는다
    _reset_snapshot(account)
    result = {"ok": True, "token_path": str(path), "project_id": client.project_id, "shared_client": shared,
              "verified": False, "account": account, "subject_known": bool(sub_sha256)}

    def provider(force_refresh=False, failed_token=None):
        return load_or_refresh_token(token_path=path, client_path=client.path, force_refresh=force_refresh,
                                     failed_token=failed_token, transport=transport, clock=clock)
    try:
        if client_factory is None:
            from .remote_client import ColabMcpClient
            mcp = ColabMcpClient(token_provider=provider)
        else:
            mcp = client_factory(provider)
        mcp.initialize()
        info = mcp.subscription_info()
        result.update(verified=True, subscription={k: info.get(k) for k in ("tier", "eligibleGpus", "ineligibleGpus")})
        if _still_my_login(path, my_obtained, sub_sha256):
            result["snapshot"] = _update_snapshot(info, account)
        else:                            # 확인하는 사이 같은 자리에 다른 로그인이 저장됐다. 그 로그인의 저장본을 덮지 않는다
            result["snapshot_skipped"] = True
    except Exception as e:  # noqa: BLE001 - 토큰은 이미 저장했으니 까닭을 알려 주고 끝낸다
        text = mask(str(e), *secrets_)[:300]
        result["error"] = text
        result["api_disabled"] = _is_api_disabled(e)
        if result["api_disabled"]:
            if client.project_id:
                result["enable_url"] = ENABLE_API_URL.format(project_id=urllib.parse.quote(client.project_id, safe=""))
            result["hint"] = ("토큰은 저장했지만 이 구글 클라우드 프로젝트에서 Colab API가 꺼져 있다. "
                              + (f"{result['enable_url']} 에서 「사용」을 한 번 누른 뒤 " if result.get("enable_url") else "")
                              + "tools/코랩.py 원격 상태로 다시 확인한다")
    return result


# ── 갱신 ───────────────────────────────────────────────────────────────

def _valid(rec, clock):
    try:
        return float(rec.get("expires_at")) - clock() > REFRESH_MARGIN_SEC
    except (TypeError, ValueError):
        return False


def _token_lock(path):
    path = Path(path)
    # 이름 있는 계정은 계정마다 따로 잠근다(한 계정 갱신이 다른 계정을 막지 않게). 기본 토큰은 예전 이름 그대로다
    lock = path.with_suffix(".lock") if path.parent.name == ACCOUNTS_DIR else path.with_name(LOCK_FILE)
    return PidFileLock(lock, wait=LOCK_WAIT_SEC,
                       busy_message="다른 프로세스가 코랩 토큰을 갱신하고 있어 15초를 기다렸지만 끝나지 않았다")


def _token_text(token):
    if token is None:
        return None
    if hasattr(token, "header"):
        return token.header().split(" ", 1)[1]
    return str(token)


def _check_client(client, rec):
    if not hmac.compare_digest(client.client_id_sha256, str(rec.get("client_id_sha256") or "")):
        raise ColabError("저장한 코랩 토큰을 만든 OAuth 클라이언트와 지금 고른 클라이언트 JSON이 다르다. " + RELOGIN)


def load_or_refresh_token(token_path=None, client_path=None, force_refresh=False, transport=None, clock=time.time, failed_token=None,
                          account=None):
    """쓸 수 있는 AccessToken을 돌려준다. 만료가 2분 안이거나 force_refresh면 잠금 안에서 한 번만 갱신한다.

    client_path나 SYNK_COLAB_OAUTH_CLIENT로 클라이언트를 골랐으면 유효한 캐시를 돌려주기 전에도 토큰을 만든 클라이언트와 같은지 본다.
    failed_token(방금 401을 받은 토큰)을 주면, 잠금을 잡고 다시 읽은 저장 토큰이 그와 다르고 아직 유효할 때
    다른 프로세스가 이미 갱신한 것으로 보고 구글을 다시 부르지 않고 그 토큰을 돌려준다.
    account를 주면 그 별명의 토큰만 쓴다.
    """
    path = _resolve_token_path(token_path, _resolve_existing_alias(account))
    explicit = client_path or os.environ.get(CLIENT_ENV)
    explicit_client = load_client_config(explicit) if explicit else None
    rec = _read_record(path)
    if explicit_client is not None:
        _check_client(explicit_client, rec)
    if not force_refresh and _valid(rec, clock):
        return _access(_secrets_of(rec)["access_token"], rec)
    failed = _token_text(failed_token)
    with _token_lock(path):
        rec = _read_record(path)          # 기다리는 사이 다른 프로세스가 이미 갱신했을 수 있다
        if explicit_client is not None:
            _check_client(explicit_client, rec)
        if _valid(rec, clock):
            if not force_refresh:
                return _access(_secrets_of(rec)["access_token"], rec)
            if failed is not None:
                current = _secrets_of(rec)["access_token"]
                if not hmac.compare_digest(current.encode("utf-8"), failed.encode("utf-8")):
                    return _access(current, rec)
        saved = _secrets_of(rec)
        client = explicit_client or load_client_config(rec.get("client_path"))
        _check_client(client, rec)
        secrets_ = (saved["access_token"], saved["refresh_token"], client.client_secret)
        status, value = _post(TOKEN_URL, {"grant_type": "refresh_token", "refresh_token": saved["refresh_token"],
                                          "client_id": client.client_id, "client_secret": client.client_secret},
                              transport, secrets_=secrets_)
        _check_token_response(status, value, secrets_)
        access = value["access_token"]
        refresh = value.get("refresh_token") if isinstance(value.get("refresh_token"), str) and value.get("refresh_token") else saved["refresh_token"]
        token = _access(access, rec)
        now = clock()
        scope = value.get("scope") if isinstance(value.get("scope"), str) else rec.get("scope")
        # 한 번 공용으로 적힌 토큰은 다른 이름의 사본으로 갱신해도 공용으로 남긴다(원격 폐기 막음이 풀리지 않게)
        _save(path, client, access, refresh, now + _expires_in(value), now, scope,
              shared=_is_shared_client(client.path, client.client_id_sha256, existing_rec=rec, project_id=client.project_id),
              sub_sha256=rec.get("sub_sha256"), account=rec.get("account"))
        return token


REVOKE_FAILED = "구글 원격 폐기에 실패해 로컬 토큰을 남겼다(다시 시도하거나 로컬만 지우려면 --원격폐기 없이 실행한다)"


def logout(token_path=None, revoke_remote=False, transport=None, account=None):
    """로컬 토큰을 지운다. revoke_remote면 구글이 HTTP 200으로 폐기를 받아 준 뒤에만 지우고, 실패하면 남기고 ColabError다.

    account를 주면 그 별명의 토큰을 지우고 풀에서 빼며(활성이었으면 남은 계정으로 옮긴다) 그 계정의 구독 저장본도 지운다.
    """
    account = _resolve_existing_alias(account)
    path = _resolve_token_path(token_path, account)
    out = _logout_path(path, revoke_remote, transport)
    if account is not None:
        unregister_account(account)
        try:
            account_snapshot_path(account).unlink(missing_ok=True)
        except OSError:
            pass
        out.update(account=account, active=_read_pool()["active"])
    return out


def _logout_path(path, revoke_remote, transport):
    with _token_lock(path):              # 갱신이 지운 파일을 되살리거나 새 로그인을 지우지 않게 같은 잠금 안에서 한다
        if not path.exists():
            return {"ok": True, "removed": False, "revoked": False}
        try:
            rec = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError, UnicodeDecodeError):
            rec = None
        shared = (not isinstance(rec, dict) or rec.get("shared_client") is not False      # 모르면 공용으로 본다
                  or _is_shared_client(rec.get("client_path") if isinstance(rec.get("client_path"), str) else None,
                                       rec.get("client_id_sha256") if isinstance(rec.get("client_id_sha256"), str) else None,
                                       existing_rec=rec))
        revoked = False
        if revoke_remote:
            if shared:
                raise SafetyError("업무 백업과 같이 쓰는 OAuth 클라이언트라 원격 폐기를 막았다. 폐기하면 업무 백업 토큰까지 끊긴다. "
                                  "--원격폐기 없이 로컬 토큰만 지운다")
            try:
                saved = _secrets_of(_read_record(path))
                status, _ = _post(REVOKE_URL, {"token": saved["refresh_token"]}, transport,
                                  secrets_=(saved["refresh_token"], saved["access_token"]))
            except ColabError:
                status = None
            if status != 200:
                raise ColabError(REVOKE_FAILED)
            revoked = True
        path.unlink()
    return {"ok": True, "removed": True, "revoked": revoked}


def token_status(token_path=None, client_path=None, clock=time.time, account=None):
    """비밀값 없이 토큰 상태만 알려 준다. account를 주면 그 별명의 토큰을 본다."""
    out = {"exists": False, "decrypt_ok": None, "decrypt_error": None, "project_id": None, "shared_client": None,
           "expires_at": None, "expires_in_sec": None, "needs_refresh": None,
           "env_shadowed": os.environ.get("SYNK_COLAB_ACCESS_TOKEN") is not None}
    account = _resolve_existing_alias(account)
    if account is not None:
        out["account"] = account
        out["env_shadowed"] = False          # 별명을 밝혀 부르면 환경변수 토큰보다 그 계정 토큰을 쓴다
    path = _resolve_token_path(token_path, account)
    out["token_path"] = str(path)
    if not path.exists():
        return out
    out["exists"] = True
    try:
        rec = _read_record(path)
    except ColabError as e:
        out.update(decrypt_ok=False, decrypt_error=str(e))
        return out
    out.update(project_id=rec.get("project_id"), shared_client=rec.get("shared_client"),
               subject_known=isinstance(rec.get("sub_sha256"), str))
    try:
        out["expires_at"] = float(rec.get("expires_at"))
        out["expires_in_sec"] = int(out["expires_at"] - clock())
        out["needs_refresh"] = not _valid(rec, clock)
    except (TypeError, ValueError):
        out["needs_refresh"] = True
    try:
        _secrets_of(rec)
        out["decrypt_ok"] = True
    except ColabError as e:
        out.update(decrypt_ok=False, decrypt_error=str(e))
    try:
        client = load_client_config(client_path or os.environ.get(CLIENT_ENV) or rec.get("client_path"))
        out["client_match"] = hmac.compare_digest(client.client_id_sha256, str(rec.get("client_id_sha256") or ""))
    except ColabError as e:
        out["client_match"], out["client_error"] = None, str(e)
    return out


# ── 여러 계정 풀 ───────────────────────────────────────────────────────
# oauth_pool.json: {"order": [별명…], "active": 별명, "cooldowns": {별명: {"until": 초, "reason": 글}}}. 비밀값은 없다.

def _pool_path():
    return _assert_outside_repo_no_link(common.state_dir() / POOL_FILE)


def _pool_lock():
    return PidFileLock(common.state_dir() / POOL_LOCK_FILE, wait=LOCK_WAIT_SEC,
                       busy_message="다른 프로세스가 코랩 계정 풀을 고치고 있어 15초를 기다렸지만 끝나지 않았다")


def _read_pool():
    """풀 상태를 읽는다. 없거나 깨졌으면 빈 풀이다(순서는 계정 파일에서 다시 채운다)."""
    pool = {"order": [], "active": None, "cooldowns": {}}
    try:
        raw = json.loads(_pool_path().read_text(encoding="utf-8"))
    except (OSError, ValueError, UnicodeDecodeError):
        return pool
    if not isinstance(raw, dict):
        return pool
    for name in raw.get("order") if isinstance(raw.get("order"), list) else []:
        if _is_account_name(name) and name not in pool["order"]:
            pool["order"].append(name)
    if _is_account_name(raw.get("active")):
        pool["active"] = raw["active"]
    for name, cd in (raw.get("cooldowns") if isinstance(raw.get("cooldowns"), dict) else {}).items():
        if not _is_account_name(name) or not isinstance(cd, dict):
            continue
        try:
            until = float(cd.get("until"))
        except (TypeError, ValueError):
            continue
        pool["cooldowns"][name] = {"until": until, "reason": str(cd.get("reason") or "")[:160]}
    return pool


def _write_pool(pool):
    value = {"order": list(pool["order"]), "active": pool["active"], "cooldowns": dict(pool["cooldowns"])}
    _atomic_write_private(_pool_path(), json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def _account_files():
    """oauth_accounts 폴더에 실제로 있는 계정 토큰 별명들(링크와 꼴이 틀린 이름은 뺀다)."""
    folder = common.state_dir() / ACCOUNTS_DIR
    if common.is_link(folder) or not folder.is_dir():
        return []
    names = []
    for p in folder.glob("*.json"):
        name = p.name[:-len(".json")]
        if _is_account_name(name) and not common.is_link(p) and p.is_file():
            names.append(name)
    return sorted(names)


def _has_token(name):
    try:
        p = account_token_path(name)
    except ColabError:
        return False
    return p.is_file() and not common.is_link(p)


def _usable(name):
    """토큰 파일이 있고 이 PC, 이 윈도우 계정에서 풀리나."""
    try:
        _secrets_of(_read_record(account_token_path(name)))
        return True
    except ColabError:
        return False


def _cooling(pool, name, now):
    cd = pool["cooldowns"].get(name)
    return bool(cd) and cd["until"] > now


def _rotation(start, names):
    i = names.index(start) if start in names else 0
    return names[i:] + names[:i]


def has_legacy_token():
    """별명 없이 쓰던 oauth_token.json이 있나."""
    p = default_token_path()
    return p.is_file() and not common.is_link(p)


def list_accounts():
    """등록된 이름 있는 계정들. 풀 순서를 따르고, 풀에 없는 토큰 파일은 이름순으로 뒤에 붙인다. 기본 토큰은 넣지 않는다."""
    files = set(_account_files())
    order = [n for n in _read_pool()["order"] if n in files]
    return order + sorted(files - set(order))


def _resolve_existing_alias(name):
    """별명을 실제 토큰 파일 이름의 별명으로 맞춘다. 윈도우 파일 이름은 대소문자를 가리지 않아 "PAID"가 paid.json을 열므로,
    풀과 저장본도 같은 "paid"로 적고 읽게 한다. 대소문자 무시로 맞는 파일이 없으면 받은 별명 그대로다. None은 None이다."""
    name = validate_account_name(name)
    if name is None:
        return None
    names = list_accounts()
    if name in names:
        return name
    low = name.casefold()
    hits = [n for n in names if n.casefold() == low]
    return hits[0] if len(hits) == 1 else name


def candidate_accounts(account=None, clock=time.time):
    """자동실행이 차례로 써 볼 계정들.

    account를 주면 그 계정 하나다. 아니면 활성 계정부터 풀 순서를 돌며, 한도 대기 중이거나 토큰이 없거나 풀리지 않는 계정은 뺀다.
    이름 있는 계정이 없고 기본 토큰만 있으면 [None](예전 한 계정 동작)이다. 모두 대기 중이면 []이고 next_available_at()으로 풀리는 때를 본다.
    """
    if account is not None:
        return [_resolve_existing_alias(account)]
    names = list_accounts()
    if not names:
        return [None] if has_legacy_token() else []
    pool, now = _read_pool(), clock()
    return [n for n in _rotation(pool["active"], names) if not _cooling(pool, n, now) and _usable(n)]


def next_available_at(clock=time.time):
    """한도 대기 중인 계정 가운데 가장 빨리 풀리는 시각(초). 대기 중인 계정이 없으면 None이다."""
    pool, now, names = _read_pool(), clock(), set(list_accounts())
    times = [cd["until"] for n, cd in pool["cooldowns"].items() if n in names and cd["until"] > now]
    return min(times) if times else None


def default_account(clock=time.time):
    """별명 없이 부르는 원격 명령이 쓸 계정. 쓸 수 있는 첫 후보, 없으면 활성 계정, 이름 있는 계정이 없으면 None이다."""
    names = list_accounts()
    if not names:
        return None
    cands = candidate_accounts(clock=clock)
    if cands:
        return cands[0]
    active = _read_pool()["active"]
    return active if active in names else names[0]


def register_account(alias):
    """풀 끝에 올린다(이미 있으면 자리를 지킨다). 활성 계정이 없으면 이 계정이 활성이다. 이 계정의 한도 대기는 푼다."""
    name = validate_account_name(alias)
    if name is None:
        raise ColabError("풀에는 이름 있는 계정만 올린다")
    with _pool_lock():
        return _register_locked(name)


def _register_locked(name):
    """register_account의 본문. 부르는 쪽이 oauth_pool.lock을 이미 쥐고 있어야 한다."""
    pool = _read_pool()
    if name not in pool["order"]:
        pool["order"].append(name)
    if pool["active"] not in pool["order"] or not _has_token(pool["active"]):
        pool["active"] = name
    pool["cooldowns"].pop(name, None)
    _write_pool(pool)
    return pool


def unregister_account(alias):
    """풀에서 뺀다. 활성이었으면 남은 계정(한도 대기가 아닌 것 먼저)으로 옮긴다."""
    name = validate_account_name(alias)
    if name is None:
        return _read_pool()
    with _pool_lock():
        pool = _read_pool()
        pool["order"] = [n for n in pool["order"] if n != name]
        pool["cooldowns"].pop(name, None)
        if pool["active"] == name or pool["active"] not in pool["order"]:
            rest = [n for n in pool["order"] if _has_token(n)]
            now = time.time()
            pool["active"] = next((n for n in rest if not _cooling(pool, n, now)), rest[0] if rest else None)
        _write_pool(pool)
    return pool


_UNSET = object()


def set_active_account(alias, expect=_UNSET):
    """활성 계정을 고정하고 그 계정의 한도 대기를 푼다. 토큰이 없으면 ColabError다.

    expect를 주면 잠금 안에서 지금 활성 계정이 expect일 때만 바꾼다(그사이 사람이 원격 계정선택으로 바꾼 값을 덮지 않는다).
    """
    name = _resolve_existing_alias(alias)
    if name is None:
        raise ColabError("활성 계정은 이름 있는 계정만 고른다")
    if not _has_token(name):
        raise ColabError(f"계정 '{name}' 로그인 토큰이 없다. tools/코랩.py 원격 로그인 --계정 {name}를 먼저 실행한다")
    with _pool_lock():
        pool = _read_pool()
        if expect is not _UNSET and pool["active"] != expect:
            return pool
        if name not in pool["order"]:
            pool["order"].append(name)
        pool["active"] = name
        pool["cooldowns"].pop(name, None)
        _write_pool(pool)
    return pool


def mark_cooldown(alias, seconds, reason, clock=time.time):
    """계정을 seconds초 동안 한도 대기로 적는다. 활성 계정이었으면 대기가 아닌 다음 계정으로 활성을 옮긴다."""
    name = _resolve_existing_alias(alias)
    if name is None:
        raise ColabError("한도 대기는 이름 있는 계정에만 적는다")
    now = clock()
    with _pool_lock():
        pool = _read_pool()
        if name not in pool["order"] and _has_token(name):
            pool["order"].append(name)
        pool["cooldowns"][name] = {"until": now + float(seconds), "reason": mask(str(reason))[:160]}
        if pool["active"] in (name, None):
            names = [n for n in pool["order"] if _has_token(n)]
            nxt = next((n for n in _rotation(name, names)[1:] if not _cooling(pool, n, now)), None)
            if nxt:
                pool["active"] = nxt
        _write_pool(pool)
    return dict(pool["cooldowns"][name])


def pool_status(clock=time.time):
    """계정마다 토큰 상태, 한도 대기, 구독 저장본 요약을 비밀값 없이 모은다."""
    pool, names, now = _read_pool(), list_accounts(), clock()
    accounts = {}
    for name in names:
        st = token_status(account=name, clock=clock)
        cd = pool["cooldowns"].get(name)
        snap = load_account_snapshot(name)
        accounts[name] = {**st,
                          "cooldown": ({**cd, "remaining_sec": int(cd["until"] - now)} if cd and cd["until"] > now else None),
                          "snapshot": {k: snap.get(k) for k in ("tier", "eligibleGpus", "paidUnlocked", "at", "error")}}
    active = pool["active"] if pool["active"] in names else (names[0] if names else None)
    return {"active": active, "order": names, "accounts": accounts, "legacy": has_legacy_token(),
            "next_available_at": next_available_at(clock)}


__all__ = ["AUTH_URL", "TOKEN_URL", "REVOKE_URL", "COLAB_SCOPE", "OAuthDecryptError", "OAuthClient", "PidFileLock",
           "protect_secret", "unprotect_secret", "find_client_path", "load_client_config", "make_pkce", "login",
           "load_or_refresh_token", "logout", "token_status", "default_token_path", "urllib_form_post", "mask",
           "ACCOUNT_RE", "validate_account_name", "account_token_path", "account_snapshot_path", "load_account_snapshot",
           "save_account_snapshot", "list_accounts", "has_legacy_token", "pool_status", "register_account", "unregister_account",
           "set_active_account", "mark_cooldown", "candidate_accounts", "next_available_at", "default_account"]
