"""코랩 공식 MCP OAuth 로그인·자동 갱신과 원클릭 무인 실행(자동실행)을 망 없이 시험한다.
python -X utf8 tests/코랩원격인증.test.py

실제 구글·코랩·허깅페이스 호출은 0건이다. 토큰 주소는 가짜 전송부로, 콜백은 127.0.0.1의 실제 HTTP 서버로 시험한다.
상태 폴더(SYNK_COLAB_STATE)와 보안 폴더(_secure_dir)는 모두 임시 폴더로 바꿔, 이 PC의 실제 토큰이나 클라이언트 JSON을 읽지 않는다.
"""
import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("코랩", REPO / "tools" / "코랩.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
from colab import build_notebooks as nbs, common as c, hf_storage as hf, oauth, remote_client as rc  # noqa: E402

_hfspec = importlib.util.spec_from_file_location("코랩HF시험", REPO / "tests" / "코랩HF.test.py")
HFT = importlib.util.module_from_spec(_hfspec)
_hfspec.loader.exec_module(HFT)

WINDOWS = os.name == "nt"
# 저장소 검사에 진짜 비밀로 보이지 않게 조각을 이어 만든 가짜 값
CLIENT_ID_A = "1234-" + "a" * 12 + ".apps.example"
CLIENT_ID_B = "5678-" + "b" * 12 + ".apps.example"
CLIENT_SECRET = "sec" + "-fake-" + "Q" * 14
ACCESS_1 = "acc1-" + "A" * 26
ACCESS_2 = "acc2-" + "B" * 26
REFRESH_1 = "ref1-" + "R" * 26
REFRESH_2 = "ref2-" + "S" * 26
MODEL_TOKEN = "hf" + "_" + "Mz9Kp" * 6
OWN_PROJECT = "synk-colab-only-proj"          # 업무 백업 공용 파일(synk-test-proj)과 다른 코랩 전용 프로젝트
REPO_ID = HFT.REPO_ID


def lock_free(path):
    """그 잠금을 지금 바로(기다리지 않고) 잡을 수 있나."""
    try:
        with oauth.PidFileLock(path, wait=0):
            return True
    except c.ColabError:
        return False


def s256(verifier):
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")


class FakeToken:
    """구글 토큰 주소 흉내. 응답을 차례로 돌려주고 마지막 응답은 계속 쓴다."""

    def __init__(self, *responses, delay=0):
        self.responses, self.calls, self.delay = list(responses), [], delay
        self.lock = threading.Lock()

    def __call__(self, url, data, timeout):
        with self.lock:
            self.calls.append((url, dict(data)))
            r = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if self.delay:
            time.sleep(self.delay)
        if isinstance(r, BaseException):
            raise r
        status, body = r
        return status, json.dumps(body).encode("utf-8")


def granted(access=ACCESS_1, refresh=REFRESH_1, scope=oauth.COLAB_SCOPE, expires_in=3599):
    body = {"access_token": access, "expires_in": expires_in, "token_type": "Bearer", "scope": scope}
    if refresh is not None:
        body["refresh_token"] = refresh
    return 200, body


class FakeMcp:
    def __init__(self, provider, fail=None, tier="SUBSCRIPTION_TIER_FREE"):
        self.provider, self.fail, self.tier = provider, fail, tier
        self.tokens = []

    def initialize(self, *a, **k):
        self.tokens.append(self.provider(False))
        if self.fail:
            raise self.fail

    def subscription_info(self):
        return {"tier": self.tier, "currentBalance": 0, "balanceKnown": False, "eligibleGpus": ["T4"], "ineligibleGpus": ["A100", "L4"]}


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(os.path.realpath(self.temp.name))
        self.secure = self.dir / "secure"
        self.secure.mkdir()
        self.env = patch.dict(os.environ, {"SYNK_COLAB_STATE": str(self.dir / "state")})
        self.env.start()
        for k in ("SYNK_COLAB_ACCESS_TOKEN", "SYNK_COLAB_OAUTH_CLIENT", "SYNK_COLAB_MCP_URL"):
            os.environ.pop(k, None)
        self.sd = patch.object(oauth, "_secure_dir", lambda: self.secure)
        self.sd.start()
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.env.stop)
        self.addCleanup(self.sd.stop)
        self.client_a = self.write_client("client_a.json", CLIENT_ID_A)
        self.client_b = self.write_client("client_b.json", CLIENT_ID_B, project=OWN_PROJECT)      # 공용과 프로젝트도 다른 전용
        self.token_path = c.state_dir() / oauth.TOKEN_FILE
        self.threads = []

    def write_client(self, name, cid=CLIENT_ID_A, kind="installed", folder=None, project="synk-test-proj"):
        p = (folder or self.dir) / name
        p.write_text(json.dumps({kind: {"client_id": cid, "client_secret": CLIENT_SECRET, "project_id": project}}), encoding="utf-8")
        return p

    def save(self, expires_in=3600, client=None, access=ACCESS_1, refresh=REFRESH_1):
        now = time.time()
        return oauth._save(self.token_path, oauth.load_client_config(client or self.client_a), access, refresh, now + expires_in, now,
                           oauth.COLAB_SCOPE)

    def saved_secrets(self):
        return oauth._secrets_of(oauth._read_record(self.token_path))

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cli.main([str(a) for a in argv])
        return code, out.getvalue(), err.getvalue()

    def login(self, transport, plan=None, factory=None, client=None, timeout=10, **kw):
        """콜백 서버에 plan(redirect, state)이 준 주소를 차례로 GET한다. 응답 상태를 self.statuses에 모은다."""
        self.statuses, self.auth_q = [], None

        def cb(auth_url):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(auth_url).query)
            self.auth_q = q
            redirect, state = q["redirect_uri"][0], q["state"][0]
            urls = plan(redirect, state) if plan else [f"{redirect}?state={state}&code=GOODCODE"]

            def go():
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                for url in urls:
                    try:
                        with opener.open(url, timeout=5) as r:
                            self.statuses.append(r.status)
                    except urllib.error.HTTPError as e:
                        with e:
                            self.statuses.append(e.code)
                    except OSError:
                        self.statuses.append(None)
            t = threading.Thread(target=go, daemon=True)
            t.start()
            self.threads.append(t)
        self.mcp = []

        def default_factory(provider):
            m = FakeMcp(provider)
            self.mcp.append(m)
            return m
        try:
            return oauth.login(client_path=client or self.client_a, token_path=None if kw.get("account") else self.token_path,
                               open_browser=False, timeout=timeout, transport=transport, client_factory=factory or default_factory,
                               auth_callback=cb, log=lambda s: None, **kw)
        finally:
            for t in self.threads:
                t.join(5)


# ── 1. DPAPI ──────────────────────────────────────────────────────────

@unittest.skipUnless(WINDOWS, "윈도우 DPAPI 시험")
class DPAPI(Base):
    def test_실제_왕복(self):
        blob = oauth.protect_secret("가나다 secret-123")
        self.assertTrue(blob.startswith("dpapi:"))
        self.assertNotIn("secret-123", blob)
        self.assertEqual(oauth.unprotect_secret(blob), "가나다 secret-123")

    def test_토큰_파일은_암호문만_담는다(self):
        self.save()
        text = self.token_path.read_text(encoding="utf-8")
        for v in (ACCESS_1, REFRESH_1, CLIENT_SECRET):
            self.assertNotIn(v, text)
        self.assertIn('"secret": "dpapi:', text)
        self.assertEqual(self.saved_secrets()["refresh_token"], REFRESH_1)

    def test_변조된_암호문은_OAuthDecryptError이고_파일을_건드리지_않는다(self):
        self.save()
        rec = json.loads(self.token_path.read_text(encoding="utf-8"))
        raw = bytearray(base64.b64decode(rec["secret"][6:]))
        raw[len(raw) // 2] ^= 0xFF
        rec["secret"] = "dpapi:" + base64.b64encode(bytes(raw)).decode("ascii")
        self.token_path.write_text(json.dumps(rec), encoding="utf-8")
        names_now = lambda: sorted(p.name for p in self.token_path.parent.iterdir() if p.name != oauth.LOCK_FILE)    # 커널 잠금 파일은 남는다
        before, names = self.token_path.read_bytes(), names_now()
        for fn in (lambda: oauth.load_or_refresh_token(token_path=self.token_path),
                   lambda: oauth.load_or_refresh_token(token_path=self.token_path, force_refresh=True, transport=FakeToken(granted()))):
            with self.assertRaises(oauth.OAuthDecryptError) as e:
                fn()
            self.assertIn("원격 로그인", str(e.exception))
        self.assertEqual(self.token_path.read_bytes(), before)
        self.assertEqual(names_now(), names)      # 평문 파일이나 임시 파일이 생기지 않았다
        st = oauth.token_status(token_path=self.token_path)
        self.assertEqual((st["exists"], st["decrypt_ok"]), (True, False))

    def test_윈도우는_평문_꼴을_읽지_않는다(self):
        with self.assertRaises(oauth.OAuthDecryptError):
            oauth.unprotect_secret("plain:" + base64.b64encode(b'{"access_token":"x","refresh_token":"y"}').decode())
        with self.assertRaises(oauth.OAuthDecryptError):
            oauth.unprotect_secret("dpapi:@@깨진글")


# ── 2. PKCE와 루프백 로그인 ───────────────────────────────────────────

class PKCE와로그인(Base):
    def test_PKCE_S256(self):
        v, ch = oauth.make_pkce()
        self.assertTrue(43 <= len(v) <= 128)
        self.assertRegex(v, r"^[A-Za-z0-9_-]+$")
        self.assertEqual(ch, s256(v))
        self.assertNotIn("=", ch)
        self.assertNotEqual(oauth.make_pkce()[0], v)

    def test_정상_로그인(self):
        c.atomic_write_json(c.state_dir() / "ccu_snapshot.json", {"schema": 1, "at": c.now_iso(), "ok": True, "currentBalance": 7.0,
                                                                "eligibleGpus": ["T4"], "ineligibleGpus": [], "paidUnlocked": True})
        t = FakeToken(granted())
        r = self.login(t)
        self.assertTrue(r["verified"], r)
        self.assertEqual(self.statuses, [200])
        url, data = t.calls[0]
        self.assertEqual((url, data["grant_type"], data["code"]), (oauth.TOKEN_URL, "authorization_code", "GOODCODE"))
        q = self.auth_q
        self.assertEqual(q["code_challenge"][0], s256(data["code_verifier"]))
        self.assertEqual((q["code_challenge_method"][0], q["access_type"][0], q["scope"][0].split()), ("S256", "offline", [oauth.COLAB_SCOPE, "openid"]))
        self.assertEqual(q["prompt"][0], "select_account consent")                    # 계정 선택 창을 늘 띄운다
        self.assertEqual(data["redirect_uri"], q["redirect_uri"][0])
        self.assertTrue(q["redirect_uri"][0].startswith("http://127.0.0.1:"))
        rec = json.loads(self.token_path.read_text(encoding="utf-8"))
        self.assertEqual(rec["client_id_sha256"], hashlib.sha256(CLIENT_ID_A.encode()).hexdigest())
        self.assertEqual((rec["shared_client"], rec["project_id"]), (False, "synk-test-proj"))
        self.assertGreater(rec["expires_at"], time.time() + 3000)
        self.assertEqual(self.saved_secrets(), {"access_token": ACCESS_1, "refresh_token": REFRESH_1})
        self.assertEqual(self.mcp[0].tokens[0].header(), f"Bearer {ACCESS_1}")      # 저장한 토큰으로 실제로 불러 봤다
        snap = c.read_json(c.state_dir() / "ccu_snapshot.json")
        self.assertEqual((snap["eligibleGpus"], snap["ineligibleGpus"], snap["paidUnlocked"], snap["currentBalance"], snap["balanceKnown"]),
                         (["T4"], ["A100", "L4"], False, 0.0, False))             # 옛 잔액은 옮기지 않고, 무료 등급이라 닫힘
        self.assertNotIn(ACCESS_1, json.dumps(r) + repr(r))

    def test_state가_다르면_막고_계속_기다린다(self):
        t = FakeToken(granted())
        r = self.login(t, lambda red, st: [f"{red}?state=WRONG&code=EVILCODE", f"{red}?state={st}&code=GOODCODE"])
        self.assertTrue(r["verified"])
        self.assertEqual(self.statuses, [400, 200])
        self.assertEqual([d["code"] for _, d in t.calls], ["GOODCODE"])           # 남이 보낸 코드는 바꾸지 않았다

    def test_favicon과_다른_길은_무시한다(self):
        t = FakeToken(granted())
        r = self.login(t, lambda red, st: [red.replace("/callback", "/favicon.ico"), f"{red}?state={st}&code=GOODCODE"])
        self.assertTrue(r["verified"])
        self.assertEqual(self.statuses, [404, 200])

    def test_access_denied(self):
        t = FakeToken(granted())
        with self.assertRaises(c.ColabError) as e:
            self.login(t, lambda red, st: [f"{red}?state={st}&error=access_denied"])
        self.assertIn("access_denied", str(e.exception))
        self.assertEqual(self.statuses, [400])
        self.assertEqual(t.calls, [])
        self.assertFalse(self.token_path.exists())

    def test_refresh_token이_없으면_거부(self):
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(refresh=None)))
        self.assertIn("refresh_token", str(e.exception))
        self.assertFalse(self.token_path.exists())

    def test_코랩_스코프가_없으면_거부(self):
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(scope="openid email")))
        self.assertIn("colaboratory", str(e.exception))
        self.assertFalse(self.token_path.exists())

    def test_토큰_교환_오류는_비밀을_가린다(self):
        t = FakeToken((400, {"error": "invalid_request", "error_description": f"bad client_secret={CLIENT_SECRET} code=GOODCODE"}))
        with self.assertRaises(c.ColabError) as e:
            self.login(t)
        for v in (CLIENT_SECRET, "GOODCODE"):
            self.assertNotIn(v, str(e.exception))

    def test_API가_꺼져_있으면_켜는_주소를_알려_주고_토큰은_둔다(self):
        fail = rc.RemoteError("HTTP 403: SERVICE_DISABLED Colab API has not been used in project", code=403)
        r = self.login(FakeToken(granted()), factory=lambda prov: FakeMcp(prov, fail=fail))
        self.assertFalse(r["verified"])
        self.assertTrue(r["api_disabled"])
        self.assertIn("colaboratory.googleapis.com?project=synk-test-proj", r["enable_url"])
        self.assertIn(r["enable_url"], r["hint"])
        self.assertTrue(self.token_path.exists())


# ── 3. 클라이언트 JSON ─────────────────────────────────────────────────

class 클라이언트(Base):
    def test_installed만_받는다(self):
        cl = oauth.load_client_config(self.client_a)
        self.assertEqual((cl.client_id, cl.project_id, cl.shared_client), (CLIENT_ID_A, "synk-test-proj", False))
        self.assertNotIn(CLIENT_SECRET, repr(cl) + str(cl))
        with self.assertRaises(c.SafetyError):
            oauth.load_client_config(self.write_client("web.json", kind="web"))
        bad = self.dir / "empty.json"
        bad.write_text(json.dumps({"installed": {"client_id": CLIENT_ID_A}}), encoding="utf-8")
        with self.assertRaises(c.ColabError):
            oauth.load_client_config(bad)

    def test_저장소_안은_거부(self):
        for p in (REPO / "tools" / "colab" / "없는_클라이언트.json", REPO / "README.md"):
            with self.subTest(p.name), self.assertRaises(c.SafetyError):
                oauth.load_client_config(p)
        with self.assertRaises(c.SafetyError):
            oauth.load_or_refresh_token(token_path=REPO / "tests" / "없는_토큰.json")

    def test_찾는_순서와_공용_표시(self):
        with self.assertRaises(c.ColabError):
            oauth.find_client_path()
        shared = self.write_client(oauth.SHARED_CLIENT, folder=self.secure)
        self.assertEqual(oauth.find_client_path(), (shared, True))
        own = self.write_client(oauth.DEDICATED_CLIENT, CLIENT_ID_B, folder=self.secure, project=OWN_PROJECT)   # client_id도 프로젝트도 다른 진짜 전용
        self.assertEqual(oauth.find_client_path(), (own, False))
        with patch.dict(os.environ, {"SYNK_COLAB_OAUTH_CLIENT": str(self.client_b)}):
            self.assertEqual(oauth.find_client_path(), (self.client_b, False))
        self.assertEqual(oauth.find_client_path(shared), (shared, True))                # 명시해도 백업 클라이언트면 공용이다

    def test_다른_클라이언트로는_갱신하지_않는다(self):
        self.save(expires_in=10)
        t = FakeToken(granted(ACCESS_2))
        with self.assertRaises(c.ColabError) as e:
            oauth.load_or_refresh_token(token_path=self.token_path, client_path=self.client_b, transport=t)
        self.assertIn("원격 로그인", str(e.exception))
        self.assertEqual(t.calls, [])


# ── 4. 자동 갱신과 잠금 ────────────────────────────────────────────────

class 갱신(Base):
    def test_유효하면_부르지_않는다(self):
        self.save(expires_in=3600)
        t = FakeToken(granted(ACCESS_2))
        tok = oauth.load_or_refresh_token(token_path=self.token_path, transport=t)
        self.assertEqual((tok.header(), t.calls), (f"Bearer {ACCESS_1}", []))

    def test_만료_임박이면_갱신하고_refresh_token을_지킨다(self):
        self.save(expires_in=60)
        t = FakeToken(granted(ACCESS_2, refresh=None))
        tok = oauth.load_or_refresh_token(token_path=self.token_path, transport=t)
        self.assertEqual(tok.header(), f"Bearer {ACCESS_2}")
        self.assertEqual(t.calls[0][1]["grant_type"], "refresh_token")
        self.assertEqual(t.calls[0][1]["refresh_token"], REFRESH_1)
        self.assertEqual(self.saved_secrets(), {"access_token": ACCESS_2, "refresh_token": REFRESH_1})
        self.assertTrue(lock_free(self.token_path.parent / oauth.LOCK_FILE))         # 잠금은 풀렸다(파일은 남는다)
        self.assertEqual([p.name for p in self.token_path.parent.iterdir() if p.name.endswith(".tmp")], [])
        t2 = FakeToken(granted(ACCESS_1, refresh=REFRESH_2))                          # 새 refresh_token이 오면 바꾼다
        oauth.load_or_refresh_token(token_path=self.token_path, transport=t2, force_refresh=True)
        self.assertEqual(self.saved_secrets()["refresh_token"], REFRESH_2)

    def test_invalid_grant는_다시_로그인을_안내한다(self):
        self.save(expires_in=10)
        before = self.token_path.read_bytes()
        with self.assertRaises(c.ColabError) as e:
            oauth.load_or_refresh_token(token_path=self.token_path, transport=FakeToken((400, {"error": "invalid_grant"})))
        self.assertIn("코랩 OAuth 인증이 만료되거나 취소됐다. tools/코랩.py 원격 로그인을 다시 실행한다", str(e.exception))
        self.assertEqual(self.token_path.read_bytes(), before)

    def test_오류에_비밀이_남지_않는다(self):
        self.save(expires_in=10)
        for resp in (RuntimeError(f"boom refresh_token={REFRESH_1} {CLIENT_SECRET} {ACCESS_1}"),
                     (400, {"error": "invalid_request", "error_description": f"bad {REFRESH_1} {CLIENT_SECRET} access_token: {ACCESS_1}"})):
            with self.subTest(type(resp).__name__), self.assertRaises(c.ColabError) as e:
                oauth.load_or_refresh_token(token_path=self.token_path, transport=FakeToken(resp))
            for v in (REFRESH_1, CLIENT_SECRET, ACCESS_1):
                self.assertNotIn(v, str(e.exception))

    def test_동시에_갱신해도_한_번만_부른다(self):
        self.save(expires_in=30)
        t = FakeToken(granted(ACCESS_2), delay=0.4)
        got, errors = [], []

        def run():
            try:
                got.append(oauth.load_or_refresh_token(token_path=self.token_path, transport=t).header())
            except Exception as e:  # noqa: BLE001
                errors.append(e)
        threads = [threading.Thread(target=run) for _ in range(3)]
        for th in threads:
            th.start()
        for th in threads:
            th.join(20)
        self.assertEqual(errors, [])
        self.assertEqual(got, [f"Bearer {ACCESS_2}"] * 3)
        self.assertEqual(len(t.calls), 1)

    def test_잠금은_쥐고_있으면_기다리다_실패하고_풀리면_잡는다(self):
        lock = self.dir / "x.lock"
        with oauth.PidFileLock(lock, wait=0):
            t0 = time.monotonic()
            with self.assertRaises(c.ColabError):
                with oauth.PidFileLock(lock, wait=0.3):
                    pass
            self.assertGreaterEqual(time.monotonic() - t0, 0.25)
        with oauth.PidFileLock(lock, wait=0, stale_after=90):
            if not WINDOWS:                                                              # 윈도우는 잠근 바이트를 남이 못 읽는다
                info = json.loads(lock.read_text(encoding="utf-8"))
                self.assertEqual(info["pid"], os.getpid())
                self.assertAlmostEqual(info["expires_at"] - info["created_at"], 90, delta=1)
        self.assertTrue(lock.exists())                                                   # 파일은 지우지 않는다(교체 경합이 없다)

    def test_진단_글이_낡아_보여도_잠금_판정에_쓰지_않는다(self):
        lock = self.dir / "x.lock"
        lock.write_text(json.dumps({"pid": os.getpid(), "created_at": time.time()}), encoding="utf-8")   # 아무도 커널 잠금을 쥐지 않았다
        with oauth.PidFileLock(lock, wait=0):
            pass
        p = subprocess.Popen([sys.executable, "-c", "pass"])
        p.wait()
        self.assertFalse(oauth.pid_alive(p.pid))

    def test_죽은_프로세스의_잠금은_커널이_풀어_준다(self):
        lock = self.dir / "x.lock"
        code = ("import sys,time;sys.path.insert(0,sys.argv[1]);from colab import oauth;"
                "l=oauth.PidFileLock(sys.argv[2],wait=0);l.__enter__();print('held',flush=True);time.sleep(30)")
        p = subprocess.Popen([sys.executable, "-c", code, str(REPO / "tools"), str(lock)], stdout=subprocess.PIPE, text=True)
        try:
            self.assertEqual(p.stdout.readline().strip(), "held")
            self.assertFalse(lock_free(lock))                                           # 살아 있는 남의 프로세스가 쥐었다
        finally:
            p.kill()
            p.wait()
            p.stdout.close()
        with oauth.PidFileLock(lock, wait=2):                                           # 죽자마자 커널이 풀었다
            pass

    def test_긴_실행은_짧은_stale_after_두번째_명령에_뺏기지_않는다(self):
        lock = self.dir / "autorun.lock"
        with oauth.PidFileLock(lock, stale_after=14400 + 1800, wait=0):                 # 4시간짜리 실행
            for stale in (0, 0.01, 5400):
                with self.subTest(stale), self.assertRaises(c.ColabError):
                    with oauth.PidFileLock(lock, stale_after=stale, wait=0.2, clock=lambda: time.time() + 10 ** 6):
                        pass
        self.assertTrue(lock_free(lock))

    def test_여러_스레드가_겨뤄도_하나만_잡는다(self):
        lock = self.dir / "race.lock"
        inside, peak, got, busy = [0], [0], [], []
        guard, start = threading.Lock(), threading.Barrier(8)

        def run():
            start.wait()
            try:
                with oauth.PidFileLock(lock, wait=0):
                    with guard:
                        inside[0] += 1
                        peak[0] = max(peak[0], inside[0])
                    got.append(1)
                    time.sleep(0.3)
                    with guard:
                        inside[0] -= 1
            except c.ColabError:
                busy.append(1)
        threads = [threading.Thread(target=run) for _ in range(8)]
        for th in threads:
            th.start()
        for th in threads:
            th.join(10)
        self.assertEqual((len(got), len(busy), peak[0]), (1, 7, 1))

    def test_진단_글만_남은_토큰_잠금이_있어도_갱신한다(self):
        self.save(expires_in=10)
        lk = self.token_path.parent / oauth.LOCK_FILE
        lk.write_text(json.dumps({"pid": os.getpid(), "created_at": time.time() - 999}), encoding="utf-8")
        tok = oauth.load_or_refresh_token(token_path=self.token_path, transport=FakeToken(granted(ACCESS_2)))
        self.assertEqual(tok.header(), f"Bearer {ACCESS_2}")
        self.assertTrue(lock_free(lk))

    def test_교체가_실패하면_기존_파일을_둔다(self):
        self.save(expires_in=10)
        before = self.token_path.read_bytes()
        with patch.object(oauth.os, "replace", side_effect=PermissionError("잠김")), patch.object(oauth.time, "sleep", lambda s: None):
            with self.assertRaises(PermissionError):
                oauth.load_or_refresh_token(token_path=self.token_path, transport=FakeToken(granted(ACCESS_2)))
        self.assertEqual(self.token_path.read_bytes(), before)
        self.assertEqual([p.name for p in self.token_path.parent.iterdir() if p.name.endswith(".tmp")], [])

    def test_load_access_token이_저장한_토큰을_쓴다(self):
        with self.assertRaises(c.ColabError) as e:
            rc.load_access_token()
        self.assertIn("원격 로그인", str(e.exception))
        self.save()
        self.assertEqual(rc.load_access_token().header(), f"Bearer {ACCESS_1}")
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            self.assertEqual(rc.load_access_token().header(), "Bearer env" + "E" * 20)


# ── 5. ColabMcpClient의 token_provider와 401 재시도 ───────────────────

class Provider:
    def __init__(self):
        self.calls, self.current = [], ACCESS_1

    def __call__(self, force_refresh=False):
        self.calls.append(force_refresh)
        if force_refresh:
            self.current = ACCESS_2
        return rc.AccessToken(self.current)


def mcp_transport(bad, log, tool_results=None, on_tool=None):
    def t(url, headers, body, timeout):
        auth = headers["Authorization"].split(" ", 1)[1]
        msg = json.loads(body)
        log.append((auth, msg.get("method"), (msg.get("params") or {}).get("name")))
        if auth in bad:
            return 401, {}, json.dumps({"error": f"expired {auth}"}).encode()
        if "id" not in msg:
            return 202, {}, b""
        result = {"protocolVersion": rc.PROTOCOL_VERSION}
        if msg["method"] == "tools/call":
            name = msg["params"]["name"]
            if on_tool:
                on_tool(name, auth)
            result = {"structuredContent": (tool_results or {}).get(name, {})}
        return 200, {"Content-Type": "application/json"}, json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result}).encode()
    return t


class 클라이언트갱신(Base):
    def test_옛_호출은_그대로(self):
        cl = rc.ColabMcpClient("tok" + "T" * 20, transport=lambda *a: (200, {}, b"{}"))
        self.assertIsNone(cl.token_provider)
        with self.assertRaises(c.ColabError):
            rc.ColabMcpClient()

    def test_401이면_한_번_갱신해_다시_보낸다(self):
        prov, log = Provider(), []
        cl = rc.ColabMcpClient(token_provider=prov, transport=mcp_transport({ACCESS_1}, log))
        cl.initialize()
        self.assertEqual([a for a, _, _ in log], [ACCESS_1, ACCESS_2, ACCESS_2])
        self.assertEqual(prov.calls.count(True), 1)
        self.assertEqual(cl.token.header(), f"Bearer {ACCESS_2}")

    def test_갱신해도_401이면_한_번만_더_보내고_멈춘다(self):
        prov, log = Provider(), []
        cl = rc.ColabMcpClient(token_provider=prov, transport=mcp_transport({ACCESS_1, ACCESS_2}, log))
        with self.assertRaises(rc.RemoteError) as e:
            cl.rpc("tools/list", {})
        self.assertEqual(e.exception.code, 401)
        self.assertEqual(len(log), 2)
        self.assertEqual(prov.calls.count(True), 1)
        for v in (ACCESS_1, ACCESS_2):                                                # 옛 토큰과 새 토큰 모두 가린다
            self.assertNotIn(v, str(e.exception))

    def test_정적_토큰은_401을_다시_보내지_않는다(self):
        log = []
        cl = rc.ColabMcpClient(ACCESS_1, transport=mcp_transport({ACCESS_1}, log))
        with self.assertRaises(rc.RemoteError):
            cl.rpc("tools/list", {})
        self.assertEqual(len(log), 1)

    def test_긴_작업_막바지에_만료돼도_정리와_삭제가_새_토큰으로_된다(self):
        prov, log, bad = Provider(), [], set()

        def on_tool(name, auth):
            if name == "execute_code" and not bad:
                bad.add(ACCESS_1)                                                       # 본문을 돌리는 사이 토큰이 만료됐다
        results = {"list_runtimes": {"runtimes": []}, "create_runtime": {"name": "rt1"}, "create_session": {"name": "s1"},
                   "execute_code": {"outputs": []}, "delete_runtime": {}}
        cl = rc.ColabMcpClient(token_provider=prov, transport=mcp_transport(bad, log, results, on_tool))
        out = rc.run_remote_job(cl, code="x = 1", cleanup_code="y = 2", sleep=lambda s: None, log=lambda s: None)
        self.assertTrue(out["ok"], out)
        self.assertEqual((out["cleanup"], out["warnings"]), ("deleted", []))
        tail = [(a, n) for a, m, n in log if m == "tools/call"][-3:]
        self.assertEqual(tail, [(ACCESS_1, "execute_code"), (ACCESS_2, "execute_code"), (ACCESS_2, "delete_runtime")])

    def test_build_client는_저장한_토큰이면_자동_갱신을_단다(self):
        with self.assertRaises(c.ColabError) as e:
            rc.build_client()
        self.assertIn("원격 로그인", str(e.exception))
        self.save()
        cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"))
        self.assertIsNotNone(cl.token_provider)
        self.assertEqual(cl.token.header(), f"Bearer {ACCESS_1}")
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"))
            self.assertIsNone(cl.token_provider)
            self.assertEqual(cl.token.header(), "Bearer env" + "E" * 20)


# ── 6. 원격 로그아웃 · 상태 ────────────────────────────────────────────

class 로그아웃상태(Base):
    def test_공용_클라이언트는_원격폐기를_막고_로컬은_지운다(self):
        self.save(client=self.write_client(oauth.SHARED_CLIENT, folder=self.secure))
        sent = []
        with patch.object(oauth, "urllib_form_post", lambda *a: sent.append(a) or (200, b"{}")):
            code, _, err = self.run_cli("원격", "로그아웃", "--원격폐기")
            self.assertEqual(code, 2, err)
            self.assertIn("원격 폐기를 막았다", err)
            self.assertTrue(self.token_path.exists())
            code, out, _ = self.run_cli("원격", "로그아웃", "--json")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), {"ok": True, "removed": True, "revoked": False})
        self.assertFalse(self.token_path.exists())
        self.assertEqual(sent, [])
        self.assertEqual(json.loads(self.run_cli("원격", "로그아웃", "--json")[1])["removed"], False)

    def test_전용_클라이언트만_원격폐기를_보낸다(self):
        self.save()
        sent = []
        with patch.object(oauth, "urllib_form_post", lambda url, data, timeout=30: sent.append((url, dict(data))) or (200, b"{}")):
            code, out, err = self.run_cli("원격", "로그아웃", "--원격폐기", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["revoked"], True)
        self.assertEqual(sent, [(oauth.REVOKE_URL, {"token": REFRESH_1})])
        self.assertFalse(self.token_path.exists())

    def test_상태는_비밀없이_환경변수_가림을_경고한다(self):
        self.save()
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            code, out, err = self.run_cli("원격", "상태", "--오프라인", "--클라이언트", self.client_a, "--json")
            self.assertEqual(code, 0, err)
            s = json.loads(out)["token"]
            self.assertEqual((s["exists"], s["decrypt_ok"], s["env_shadowed"], s["shared_client"], s["client_match"]),
                             (True, True, True, False, True))
            self.assertFalse(s["needs_refresh"])
            code, out, _ = self.run_cli("원격", "상태", "--오프라인", "--클라이언트", self.client_a)
        self.assertIn("SYNK_COLAB_ACCESS_TOKEN 환경변수", out)
        for v in (ACCESS_1, REFRESH_1, CLIENT_SECRET, "env" + "E" * 20):
            self.assertNotIn(v, out)
        code, out, _ = self.run_cli("원격", "상태", "--오프라인", "--클라이언트", self.client_b)
        self.assertIn("다르다", out)


# ── 7. 노트북 치환과 hf토큰 감싸기 ─────────────────────────────────────

class 노트북치환(Base):
    def nb(self):
        return json.loads((nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes().decode("utf-8"))

    def runner(self, nb):
        cell = next(x for x in nb["cells"] if "runner" in x["metadata"]["tags"])
        return "".join(cell["source"])

    def test_작업번호와_다시돌리기를_리터럴로_넣는다(self):
        ids = ["qa_20261205_101010_0123abcd", "post_20261205_101011_89abcdef"]
        out = nbs.adapt_notebook_dict(self.nb(), storage="hf", hf_repo=REPO_ID, only_job_ids=ids, allow_rerun=True)
        src = self.runner(out)
        self.assertIn(f"ONLY_JOB_IDS = {json.dumps(ids)}", src)
        self.assertRegex(src, r"(?m)^ALLOW_RERUN = True\b")
        self.assertIn(f'HF_REPO_ID = "{REPO_ID}"', src)
        compile(src, "<runner>", "exec")
        self.assertEqual(self.runner(nbs.adapt_notebook_dict(self.nb(), hf_repo=REPO_ID)), self.runner(self.nb()).replace(
            f'HF_REPO_ID = "{nbs.DEFAULT_HF_REPO}"', f'HF_REPO_ID = "{REPO_ID}"'))          # 주지 않으면 그대로

    def test_작업번호_꼴이_틀리면_막는다(self):
        for bad in (["x\"]; import os #"], ["qa_1"], "qa_20261205_101010_0123abcd", [1]):
            with self.subTest(bad), self.assertRaises(c.SafetyError):
                nbs.adapt_notebook_dict(self.nb(), only_job_ids=bad)
        with self.assertRaises(c.ColabError):
            nbs.adapt_notebook_dict(self.nb(), allow_rerun="yes")

    def test_빌드_산출물은_그대로다(self):
        self.assertTrue(all(not r["problems"] for r in nbs.build_all(check_only=True)))

    def test_모델토큰도_넣고_가린다(self):
        old = cli.hf토큰_감싸기({"code": "print(1)"}, HFT.FAKE_TOKEN)
        self.assertNotIn("HF_MODEL_TOKEN", json.dumps(old))
        new = cli.hf토큰_감싸기({"code": "print(1)"}, HFT.FAKE_TOKEN, MODEL_TOKEN)
        first = new["notebook"]["cells"][0]["source"]
        self.assertIn(f"_synk_os.environ['HF_MODEL_TOKEN'] = {MODEL_TOKEN!r}", first)
        self.assertIn(f"_synk_os.environ['HF_TOKEN'] = {HFT.FAKE_TOKEN!r}", first)
        masked = cli._토큰가림({"a": [f"x {MODEL_TOKEN} {HFT.FAKE_TOKEN}"]}, HFT.FAKE_TOKEN, MODEL_TOKEN)
        self.assertNotIn(MODEL_TOKEN, json.dumps(masked))
        self.assertNotIn(HFT.FAKE_TOKEN, json.dumps(masked))


# ── 8. 자동실행 ────────────────────────────────────────────────────────

class AutoClient:
    timeout = 60

    def __init__(self, on_runner=None):
        self.log, self.on_runner = [], on_runner
        self.token = types.SimpleNamespace(scrub=lambda s: s)

    def initialize(self, *a, **k):
        self.log.append("init")

    def list_runtimes(self, *a, **k):
        return []

    def create_runtime(self, accelerator, request_id, timeout=None):
        self.log.append(("create", accelerator))
        return {"name": "rt1"}

    def create_session(self, runtime, timeout=None):
        return {"name": "s1"}

    def execute_code(self, code, session=None, execution_id=None, timeout=None):
        self.log.append(("exec", code))
        if "WORKFLOWS_ORDER" in code and self.on_runner:
            self.on_runner(code)
        return {"outputs": [{"text": f"echo {HFT.FAKE_TOKEN}"}]}

    def delete_runtime(self, runtime):
        self.log.append("delete")

    def execs(self):
        return [x[1] for x in self.log if isinstance(x, tuple) and x[0] == "exec"]


class 자동실행틀(HFT.Base):
    def setUp(self):
        super().setUp()
        for k in ("SYNK_COLAB_ACCESS_TOKEN", "SYNK_COLAB_HF_MODEL_TOKEN"):
            os.environ.pop(k, None)
        sd = patch.object(oauth, "_secure_dir", lambda: self.dir / "secure")
        sd.start()
        self.addCleanup(sd.stop)
        self.prepared = {}

    def prep(self, name):
        r = self.prep_qa(name)
        self.prepared[r["job_id"]] = r
        return r["job_id"]

    def finisher(self):
        def on_runner(code):
            ids = json.loads(re.search(r"(?m)^ONLY_JOB_IDS = (\[.*\])", code).group(1))
            for jid in ids:
                self.finish_remote(self.prepared[jid], {"qa_report.json": json.dumps({"job": jid})})
        return on_runner

    def autorun(self, *extra, client=None, built=None):
        built = built if built is not None else []

        def build(*a, **k):
            built.append(a)
            if client is None:
                raise AssertionError("런타임 클라이언트를 만들면 안 된다")
            return client
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN, "SYNK_COLAB_HF_MODEL_TOKEN": MODEL_TOKEN}), \
                patch.object(cli.remote_client, "build_client", build):
            return self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID, *extra, "--json")


class 자동실행(자동실행틀):
    def test_공개안전확인이_없으면_막는다(self):
        code, _, err = self.run_cli("자동실행", "--hf레포", REPO_ID)
        self.assertEqual(code, 2)
        self.assertIn("--공개안전확인", err)

    def test_기다리는_작업이_없으면_런타임을_켜지_않는다(self):
        built = []
        code, out, err = self.autorun(built=built)
        self.assertEqual(code, 0, err)
        self.assertEqual((json.loads(out)["targets"], json.loads(out)["ran"]), ([], False))
        jid = self.prep("a.mp4")
        self.finish_remote(self.prepared[jid], {"qa_report.json": "{}"})
        code, out, err = self.autorun(built=built)
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["targets"], [])
        code, out, _ = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID)
        self.assertIn("기다리는 작업이 없어 GPU 런타임을 켜지 않았다", out)
        self.assertEqual(built, [])

    def test_전체_흐름_토큰_주입_정리_회수_검증(self):
        a, b = self.prep("a.mp4"), self.prep("b.mp4")
        disk = (nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes()
        client = AutoClient(self.finisher())
        dest = self.dir / "받을곳"
        code, out, err = self.autorun("--회수", "--받을곳", dest, client=client)
        self.assertEqual(code, 0, err + out)
        r = json.loads(out)
        self.assertEqual(sorted(r["targets"]), sorted([a, b]))
        self.assertEqual(sorted(x["job_id"] for x in r["recovered"]), sorted([a, b]))
        self.assertEqual(r["recover_errors"], [])
        for jid in (a, b):
            self.assertEqual(json.loads((dest / jid / "qa_report.json").read_text(encoding="utf-8")), {"job": jid})
        execs = client.execs()
        self.assertIn(f"_synk_os.environ['HF_TOKEN'] = {HFT.FAKE_TOKEN!r}", execs[0])
        self.assertIn(f"_synk_os.environ['HF_MODEL_TOKEN'] = {MODEL_TOKEN!r}", execs[0])
        self.assertEqual(execs[-1], cli.HF_BURN_CELL)                                   # 지우기 직전에 토큰을 태운다
        self.assertEqual(client.log[-1], "delete")
        self.assertIn(("create", "T4"), client.log)
        for v in (HFT.FAKE_TOKEN, MODEL_TOKEN):
            self.assertNotIn(v, out + err)
        self.assertEqual((nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes(), disk)         # 추적 노트북은 그대로
        usage = [json.loads(x) for x in (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").splitlines()]
        auto = [u for u in usage if u["kind"] == "자동실행"]
        self.assertEqual((len(auto), auto[0]["gpu"], auto[0]["cleanup"], auto[0]["hf_token_passed"]), (1, "T4", "deleted", True))
        self.assertTrue(self.api.exists(REPO_ID, f"notebooks/{nbs.ALL_NOTEBOOK}"))      # 최신 노트북을 저장소에 맞췄다
        self.assertTrue(lock_free(c.state_dir() / "autorun.lock"))                     # 잠금은 풀렸다

    def test_회수_기본_자리는_상태폴더(self):
        a = self.prep("a.mp4")
        code, out, err = self.autorun("--회수", client=AutoClient(self.finisher()))
        self.assertEqual(code, 0, err + out)
        self.assertTrue((c.state_dir() / "recovered" / a / "qa_report.json").is_file())

    def test_작업번호를_골라_넣는다(self):
        a, b = self.prep("a.mp4"), self.prep("b.mp4")
        client = AutoClient(self.finisher())
        code, out, err = self.autorun("--작업번호", a, client=client)
        self.assertEqual(code, 0, err + out)
        runner = next(x for x in client.execs() if "WORKFLOWS_ORDER" in x)
        self.assertIn(f"ONLY_JOB_IDS = {json.dumps([a])}", runner)
        self.assertNotIn(b, runner)
        self.assertRegex(runner, r"(?m)^ALLOW_RERUN = False\b")

    def test_작업번호_검증(self):
        self.prep("a.mp4")
        for bad, want in (("qa_1;rm", 2), ('x"]', 2), ("qa_20261205_101010_0123abcd", 1)):
            with self.subTest(bad):
                code, _, err = self.autorun("--작업번호", bad)
                self.assertEqual(code, want, err)
        code, _, err = self.autorun("--재실행")
        self.assertEqual(code, 1)
        self.assertIn("--작업번호", err)

    def test_끝난_작업은_재실행일_때만_다시_돈다(self):
        a = self.prep("a.mp4")
        self.finish_remote(self.prepared[a], {"qa_report.json": "{}"})
        code, out, err = self.autorun("--작업번호", a)
        self.assertEqual(code, 0, err)
        self.assertEqual((json.loads(out)["targets"], json.loads(out)["skipped"][0]["job_id"]), ([], a))
        client = AutoClient(self.finisher())
        code, out, err = self.autorun("--작업번호", a, "--재실행", client=client)
        self.assertEqual(code, 0, err + out)
        self.assertRegex(next(x for x in client.execs() if "WORKFLOWS_ORDER" in x), r"(?m)^ALLOW_RERUN = True\b")

    def test_auto는_유료가_열려도_T4다(self):
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100", "H100"], "ineligibleGpus": [], "paidUnlocked": True})
        self.prep("a.mp4")
        client = AutoClient(self.finisher())
        code, out, err = self.autorun("--gpu", "auto", client=client)
        self.assertEqual(code, 0, err + out)
        self.assertEqual([x for x in client.log if isinstance(x, tuple) and x[0] == "create"], [("create", "T4")])

    def test_유료_GPU는_열렸을_때만(self):
        self.prep("a.mp4")
        code, out, err = self.autorun("--gpu", "A100")
        self.assertEqual(code, 2, err)
        self.assertIn("paid_locked", out)
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [], "paidUnlocked": True})
        client = AutoClient(self.finisher())
        code, out, err = self.autorun("--gpu", "a100", client=client)
        self.assertEqual(code, 0, err + out)
        self.assertIn(("create", "A100"), client.log)

    def test_동시에_두_번_돌지_않는다(self):
        self.prep("a.mp4")
        lock = c.state_dir() / "autorun.lock"
        with oauth.PidFileLock(lock, stale_after=14400 + 1800, wait=0):                  # 다른 자동실행이 쥐고 있다
            code, _, err = self.autorun()
        self.assertEqual(code, 1)
        self.assertIn("다른 자동실행이 이미 돌고 있다", err)
        lock.write_text(json.dumps({"pid": os.getpid(), "created_at": time.time() - 99999}), encoding="utf-8")     # 진단 글만 남은 잠금
        code, out, err = self.autorun(client=AutoClient(self.finisher()))
        self.assertEqual(code, 0, err + out)
        self.assertTrue(lock_free(lock))

    def test_받을곳은_저장소_밖만(self):
        self.prep("a.mp4")
        code, _, err = self.autorun("--회수", "--받을곳", REPO / "docs" / "회수시험")
        self.assertEqual(code, 2, err)
        self.assertFalse((REPO / "docs" / "회수시험").exists())

    def test_원격이_실패하면_회수하지_않는다(self):
        self.prep("a.mp4")

        class Boom(AutoClient):
            def execute_code(self, code, **kw):
                r = super().execute_code(code, **kw)
                return {"executionError": {"name": "RuntimeError", "value": f"실패 {HFT.FAKE_TOKEN}"}} if "WORKFLOWS_ORDER" in code else r
        client = Boom()
        code, out, err = self.autorun("--회수", client=client)
        self.assertEqual(code, 1)
        r = json.loads(out)
        self.assertNotIn("recovered", r)
        self.assertEqual(client.execs()[-1], cli.HF_BURN_CELL)
        self.assertEqual(client.log[-1], "delete")
        self.assertNotIn(HFT.FAKE_TOKEN, out + err)


# ── 9. 1차 교차 검수 지적 회귀 시험 ────────────────────────────────────

class 공용판정(Base):
    """GA1 · GA2 · CA3: 공용 클라이언트 판정과 단조 유지, refresh_token 누락 안내."""

    def test_대소문자_사본_프로젝트로도_공용이다(self):
        for name in (oauth.SHARED_CLIENT.upper(), "my-WorkBackup-copy.json"):
            with self.subTest(name):
                p = self.write_client(name)
                self.assertTrue(oauth.find_client_path(p)[1])
                self.assertTrue(oauth.load_client_config(p).shared_client)
        own_dir = self.dir / "own"
        own_dir.mkdir()
        own = self.write_client(oauth.DEDICATED_CLIENT, CLIENT_ID_A, folder=own_dir)
        self.assertFalse(oauth.load_client_config(own).shared_client)                # 이 PC에 공용 파일이 없으면 전용
        self.assertFalse(oauth.load_client_config(self.client_b).shared_client)

    def test_한_번_공용이면_다른_이름_사본으로_갱신해도_공용이다(self):
        self.save(expires_in=10, client=self.write_client(oauth.SHARED_CLIENT.upper()))
        self.assertTrue(json.loads(self.token_path.read_text(encoding="utf-8"))["shared_client"])
        plain = self.write_client("plain_copy.json", CLIENT_ID_A)                    # 같은 client_id, 공용 표시가 없는 이름
        self.assertFalse(oauth.load_client_config(plain).shared_client)
        tok = oauth.load_or_refresh_token(token_path=self.token_path, client_path=plain, force_refresh=True,
                                          transport=FakeToken(granted(ACCESS_2)))
        self.assertEqual(tok.header(), f"Bearer {ACCESS_2}")
        self.assertIs(json.loads(self.token_path.read_text(encoding="utf-8"))["shared_client"], True)
        with self.assertRaises(c.SafetyError):
            oauth.logout(token_path=self.token_path, revoke_remote=True, transport=FakeToken((200, {})))
        self.assertTrue(self.token_path.exists())

    def test_공용으로_적힌_토큰은_같은_클라이언트로_다시_로그인해도_공용이다(self):
        self.save(client=self.write_client("WORKBACKUP-old.json"))
        r = self.login(FakeToken(granted(ACCESS_2)), client=self.write_client("plain_copy.json", CLIENT_ID_A))
        self.assertTrue(r["verified"], r)
        self.assertIs(r["shared_client"], True)
        self.assertIs(json.loads(self.token_path.read_text(encoding="utf-8"))["shared_client"], True)

    def test_공용_클라이언트_refresh_token_누락은_앱_접근을_지우라고_하지_않는다(self):
        shared = self.write_client(oauth.SHARED_CLIENT.upper())
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(refresh=None)), client=shared)
        text = str(e.exception)
        self.assertNotIn("myaccount.google.com", text)
        self.assertIn("업무 백업과 공유 중", text)
        self.assertIn(oauth.DEDICATED_CLIENT, text)
        self.assertFalse(self.token_path.exists())
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(refresh=None)))                              # 전용 클라이언트는 예전 안내 그대로
        self.assertIn("myaccount.google.com", str(e.exception))


class 로그아웃잠금(Base):
    """GA3 · GA4 · CA2: 로그인·로그아웃도 토큰 잠금 안에서, 원격 폐기 실패면 로컬을 남기고 끝 코드 1."""

    def hold(self):
        return oauth.PidFileLock(self.token_path.parent / oauth.LOCK_FILE, wait=0)

    def test_로그아웃은_토큰_잠금을_기다린다(self):
        self.save()
        with patch.object(oauth, "LOCK_WAIT_SEC", 0.2), self.hold():
            with self.assertRaises(c.ColabError) as e:
                oauth.logout(token_path=self.token_path)
            self.assertIn("갱신하고 있어", str(e.exception))
        self.assertTrue(self.token_path.exists())
        self.assertEqual(oauth.logout(token_path=self.token_path)["removed"], True)

    def test_로그인_저장도_토큰_잠금을_기다린다(self):
        with patch.object(oauth, "LOCK_WAIT_SEC", 0.2), self.hold():
            with self.assertRaises(c.ColabError) as e:
                self.login(FakeToken(granted()))
            self.assertIn("갱신하고 있어", str(e.exception))
        self.assertFalse(self.token_path.exists())

    def test_갱신과_로그아웃이_겹쳐도_지운_파일이_되살아나지_않는다(self):
        self.save(expires_in=10)
        t = FakeToken(granted(ACCESS_2), delay=0.4)
        errors = []

        def refresh():
            try:
                oauth.load_or_refresh_token(token_path=self.token_path, transport=t)
            except Exception as e:  # noqa: BLE001
                errors.append(e)
        th = threading.Thread(target=refresh)
        th.start()
        time.sleep(0.15)                                                                 # 갱신이 잠금을 쥔 사이에 로그아웃
        r = oauth.logout(token_path=self.token_path)
        th.join(10)
        self.assertEqual((r["removed"], errors), (True, []))
        self.assertFalse(self.token_path.exists())                                      # 갱신이 끝난 뒤에 지웠다

    def test_원격폐기가_503이면_로컬을_남기고_끝_코드_1(self):
        self.save()
        with patch.object(oauth, "urllib_form_post", lambda url, data, timeout=30: (503, b'{"error": "backend"}')):
            code, out, err = self.run_cli("원격", "로그아웃", "--원격폐기")
        self.assertEqual(code, 1, out + err)
        self.assertIn("구글 원격 폐기에 실패해 로컬 토큰을 남겼다", err)
        self.assertTrue(self.token_path.exists())
        self.assertEqual(self.saved_secrets()["refresh_token"], REFRESH_1)

    def test_원격폐기_망_오류와_복호화_실패도_로컬을_남긴다(self):
        self.save()
        with self.assertRaises(c.ColabError) as e:
            oauth.logout(token_path=self.token_path, revoke_remote=True, transport=FakeToken(OSError("망 끊김")))
        self.assertIn("로컬 토큰을 남겼다", str(e.exception))
        self.assertTrue(self.token_path.exists())
        rec = json.loads(self.token_path.read_text(encoding="utf-8"))
        rec["secret"] = "dpapi:@@깨진글"
        self.token_path.write_text(json.dumps(rec), encoding="utf-8")
        sent = []
        with patch.object(oauth, "urllib_form_post", lambda *a, **k: sent.append(a) or (200, b"{}")):
            code, _, err = self.run_cli("원격", "로그아웃", "--원격폐기")
        self.assertEqual(code, 1, err)
        self.assertEqual(sent, [])
        self.assertTrue(self.token_path.exists())


class 캐시와동시갱신(Base):
    """GA5 · GA15: 캐시 반환 전 클라이언트 확인, 401 동시 강제 갱신은 구글을 한 번만 부른다."""

    def test_캐시가_유효해도_다른_클라이언트면_바로_거절한다(self):
        self.save(expires_in=3600)
        t = FakeToken(granted(ACCESS_2))
        with self.assertRaises(c.ColabError) as e:
            oauth.load_or_refresh_token(token_path=self.token_path, client_path=self.client_b, transport=t)
        self.assertIn("다르다", str(e.exception))
        with patch.dict(os.environ, {"SYNK_COLAB_OAUTH_CLIENT": str(self.client_b)}), self.assertRaises(c.ColabError):
            oauth.load_or_refresh_token(token_path=self.token_path, transport=t)
        self.assertEqual(t.calls, [])
        self.assertEqual(oauth.load_or_refresh_token(token_path=self.token_path, client_path=self.client_a).header(), f"Bearer {ACCESS_1}")

    def test_401_동시_강제_갱신은_구글을_한_번만_부른다(self):
        self.save(expires_in=3600)
        t = FakeToken(granted(ACCESS_2), delay=0.4)
        got, errors = [], []

        def run():
            try:
                got.append(oauth.load_or_refresh_token(token_path=self.token_path, force_refresh=True, failed_token=rc.AccessToken(ACCESS_1),
                                                       transport=t).header())
            except Exception as e:  # noqa: BLE001
                errors.append(e)
        threads = [threading.Thread(target=run) for _ in range(3)]
        for th in threads:
            th.start()
        for th in threads:
            th.join(20)
        self.assertEqual(errors, [])
        self.assertEqual(got, [f"Bearer {ACCESS_2}"] * 3)
        self.assertEqual(len(t.calls), 1)
        oauth.load_or_refresh_token(token_path=self.token_path, force_refresh=True, transport=t)      # failed_token이 없으면 늘 갱신
        self.assertEqual(len(t.calls), 2)

    def test_클라이언트는_401에_실패한_토큰을_넘기고_남이_갱신한_토큰을_쓴다(self):
        self.save(expires_in=3600)
        t, log = FakeToken(granted("acc3-" + "C" * 26)), []

        def provider(force_refresh=False, failed_token=None):
            return oauth.load_or_refresh_token(token_path=self.token_path, client_path=self.client_a, force_refresh=force_refresh,
                                               failed_token=failed_token, transport=t)
        inner = mcp_transport({ACCESS_1}, log)

        def transport(url, headers, body, timeout):
            if headers["Authorization"] == f"Bearer {ACCESS_1}" and not any(a == ACCESS_2 for a, _, _ in log):
                self.save(expires_in=3600, access=ACCESS_2)                              # 그사이 다른 프로세스가 갱신했다
            return inner(url, headers, body, timeout)
        cl = rc.ColabMcpClient(token_provider=provider, transport=transport)
        cl.initialize()
        self.assertEqual([a for a, _, _ in log], [ACCESS_1, ACCESS_2, ACCESS_2])
        self.assertEqual(t.calls, [])                                                   # 구글 토큰 주소는 부르지 않았다


class 빈토큰(Base):
    """GA6: 빈 --토큰파일이나 빈 환경변수는 저장한 OAuth로 몰래 넘어가지 않는다."""

    def test_빈_토큰파일과_빈_환경변수는_오류다(self):
        self.save()
        for text in ("", "  \n"):
            with self.subTest(repr(text)):
                f = self.dir / "empty_token.txt"
                f.write_text(text, encoding="utf-8")
                with self.assertRaises(c.ColabError) as e:
                    rc.load_access_token(str(f))
                self.assertIn("비어 있다", str(e.exception))
                with self.assertRaises(c.ColabError):
                    rc.build_client(str(f), transport=lambda *a: (200, {}, b"{}"))
        with self.assertRaises(c.ColabError):
            rc.load_access_token("")
        for value in ("", "   "):
            with self.subTest(env=repr(value)), patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": value}):
                with self.assertRaises(c.ColabError) as e:
                    rc.load_access_token()
                self.assertIn("SYNK_COLAB_ACCESS_TOKEN", str(e.exception))
                with self.assertRaises(c.ColabError):
                    rc.build_client(transport=lambda *a: (200, {}, b"{}"))
        self.assertEqual(rc.load_access_token().header(), f"Bearer {ACCESS_1}")         # 둘 다 없을 때만 OAuth


class 잔액저장본(Base):
    """GA7 · CA7: MCP 구독 확인은 옛 잔액을 옮기지 않는다."""

    def test_옛_잔액을_이월하지_않는다(self):
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [], "paidUnlocked": True})
        snap = oauth._update_snapshot({"tier": "SUBSCRIPTION_TIER_PRO", "eligibleGpus": ["T4", "A100"], "ineligibleGpus": ["H100"]})
        self.assertEqual((snap["currentBalance"], snap["balanceKnown"], snap["paidUnlocked"]), (0.0, False, True))
        saved = c.read_json(c.state_dir() / "ccu_snapshot.json")
        self.assertEqual((saved["currentBalance"], saved["balanceKnown"]), (0.0, False))
        ccu = c.load_ccu_snapshot()
        self.assertNotEqual(c.resolve_gpu_plan("a100", ccu, (), estimated_ccu=15.0)["status"], "OK")   # 잔액을 모르면 유료는 막힌다
        self.assertEqual(c.resolve_gpu_plan("t4", ccu, ())["status"], "OK")                          # 무료 T4는 된다
        free = oauth._update_snapshot({"tier": "SUBSCRIPTION_TIER_FREE", "eligibleGpus": ["T4"], "ineligibleGpus": []})
        self.assertFalse(free["paidUnlocked"])


class 콜백과오류(Base):
    """GA12 · CA4 · GA13 · GA14 · CA5."""

    def test_처리기_소켓_시간은_5초다(self):
        self.assertEqual(oauth._make_handler("s", {}).timeout, 5)

    def idle_login(self, send_code, timeout):
        socks = []

        def cb(auth_url):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(auth_url).query)
            redirect, state = q["redirect_uri"][0], q["state"][0]
            port = urllib.parse.urlsplit(redirect).port
            socks.append(socket.create_connection(("127.0.0.1", port)))              # 연결만 열고 아무것도 보내지 않는다
            if send_code:
                def go():
                    time.sleep(0.2)
                    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                    with opener.open(f"{redirect}?state={state}&code=GOODCODE", timeout=10) as r:
                        r.read()
                th = threading.Thread(target=go, daemon=True)
                th.start()
                self.threads.append(th)
        try:
            with patch.object(oauth, "CALLBACK_SOCKET_TIMEOUT", 0.5):
                return oauth.login(client_path=self.client_a, token_path=self.token_path, open_browser=False, timeout=timeout,
                                   transport=FakeToken(granted()), client_factory=lambda p: FakeMcp(p), auth_callback=cb, log=lambda s: None)
        finally:
            for th in self.threads:
                th.join(10)
            for s in socks:
                s.close()

    def test_말없는_연결이_있어도_정상_콜백을_받는다(self):
        r = self.idle_login(True, 10)
        self.assertTrue(r["verified"], r)
        self.assertTrue(self.token_path.exists())

    def test_말없는_연결만_있어도_마감에_끝난다(self):
        t0 = time.monotonic()
        with self.assertRaises(c.ColabError) as e:
            self.idle_login(False, 1)
        self.assertLess(time.monotonic() - t0, 4)
        self.assertIn("1초 안에", str(e.exception))
        self.assertFalse(self.token_path.exists())

    def test_오류_설명은_가린_뒤에_자른다(self):
        self.save(expires_in=10)
        desc = "x" * 190 + f" {CLIENT_SECRET} {REFRESH_1}"                              # 비밀값이 200자 경계에 걸친다
        with self.assertRaises(c.ColabError) as e:
            oauth.load_or_refresh_token(token_path=self.token_path,
                                        transport=FakeToken((400, {"error": "invalid_request", "error_description": desc})))
        text = str(e.exception)
        for v in (CLIENT_SECRET[:6], REFRESH_1[:6]):
            self.assertNotIn(v, text)

    def test_일반_403은_API_꺼짐이_아니다(self):
        for e, want in ((rc.RemoteError("HTTP 403: PERMISSION_DENIED: The caller does not have permission", code=403), False),
                        (rc.RemoteError("HTTP 403: forbidden", code=403), False),
                        (rc.RemoteError("HTTP 403: SERVICE_DISABLED", code=403), True),
                        (rc.RemoteError("Colab API has not been used in project 1 before or it is disabled", code=403), True),
                        (rc.RemoteError("colaboratory.googleapis.com is disabled for this project", code=403), True)):
            with self.subTest(str(e)):
                self.assertIs(oauth._is_api_disabled(e), want)
        fail = rc.RemoteError("HTTP 403: PERMISSION_DENIED: The caller does not have permission", code=403)
        r = self.login(FakeToken(granted()), factory=lambda prov: FakeMcp(prov, fail=fail))
        self.assertFalse(r["verified"])
        self.assertIs(r["api_disabled"], False)
        self.assertNotIn("enable_url", r)


class 자동실행검증(자동실행틀):
    """GA10 · CA9 · GA11 · CA1 · CA6."""

    def test_list_jobs는_limit_None이면_모두_준다(self):
        ids = [self.prep(f"{n}.mp4") for n in range(3)]
        self.assertEqual(len(hf.list_jobs(REPO_ID, api=self.api, limit=1)), 1)
        self.assertEqual(len(hf.list_jobs(REPO_ID, api=self.api)), 3)                     # 기본값은 그대로
        for limit in (None, 0, -1):
            self.assertEqual(sorted(j["job_id"] for j in hf.list_jobs(REPO_ID, api=self.api, limit=limit)), sorted(ids))

    def test_200건이_넘어도_대기_작업을_찾는다(self):
        a = self.prep("a.mp4")
        real, limits = hf.list_jobs, []
        filler = [{"job_id": f"qa_20991231_{n:06d}_0123abcd", "workflow": "qa", "status": "completed", "storage": "hf", "repo_id": REPO_ID}
                  for n in range(250)]

        def many(repo_id=None, api=None, limit=20):
            limits.append(limit)
            rows = filler + real(repo_id, api=api, limit=None)
            return rows if limit is None or limit <= 0 else rows[:limit]
        with patch.object(cli.hf_storage, "list_jobs", many):
            code, out, err = self.autorun(client=AutoClient(self.finisher()))
        self.assertEqual(code, 0, err + out)
        self.assertEqual(json.loads(out)["targets"], [a])
        self.assertTrue(limits and all(x is None for x in limits), limits)

    def test_회수_없이도_작업이_안_끝났으면_끝_코드_1(self):
        a = self.prep("a.mp4")
        client = AutoClient()                                                            # 셀은 다 돌았지만 결과를 올리지 않았다
        code, out, err = self.autorun(client=client)
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertFalse(r["ok"])
        self.assertIn("대상 작업이 완료되지 않았다", r["error"])
        self.assertEqual((r["after_status"], r["incomplete"][0]["job_id"]), ({a: "waiting"}, a))
        self.assertEqual(client.log[-1], "delete")

    def test_failed로_끝난_작업은_회수하지_않고_실패다(self):
        a = self.prep("a.mp4")
        client = AutoClient(lambda code: self.finish_remote(self.prepared[a], {"qa_report.json": "{}"}, status="failed"))
        code, out, err = self.autorun("--회수", client=client)
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertEqual((r["recovered"], r["after_status"]), ([], {a: "failed"}))
        self.assertFalse((c.state_dir() / "recovered" / a).exists())

    def test_재실행_뒤_result가_그대로면_실패다(self):
        a = self.prep("a.mp4")
        self.finish_remote(self.prepared[a], {"qa_report.json": "{}"})
        code, out, err = self.autorun("--작업번호", a, "--재실행", "--회수", client=AutoClient())
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertIn("result.json이 실행 전과 같아", r["error"])
        self.assertEqual(r["recovered"], [])
        code, out, err = self.autorun("--작업번호", a, "--재실행", "--회수", client=AutoClient(self.finisher()))
        self.assertEqual(code, 0, err + out)                                            # 새 결과가 올라오면 된다
        self.assertEqual([x["job_id"] for x in json.loads(out)["recovered"]], [a])

    def test_HF_BURN_CELL은_모델_토큰_환경변수와_전역을_지운다(self):
        g = {"_HF_MODEL_TOKEN": MODEL_TOKEN, "_HF_MODEL_TOKEN_FROM_RUNNER": MODEL_TOKEN, "_HF_STORE_TOKEN": HFT.FAKE_TOKEN,
             "HF_TOKEN": HFT.FAKE_TOKEN}
        env = {"HF_TOKEN": HFT.FAKE_TOKEN, "HF_MODEL_TOKEN": MODEL_TOKEN, "HUGGING_FACE_HUB_TOKEN": HFT.FAKE_TOKEN}
        with patch.dict(os.environ, env):
            exec(compile(cli.HF_BURN_CELL, "<burn>", "exec"), g)  # noqa: S102 - 시험용으로 정리 셀을 그대로 돌린다
            for k in env:
                self.assertNotIn(k, os.environ)
        for k in ("_HF_MODEL_TOKEN", "_HF_MODEL_TOKEN_FROM_RUNNER", "_HF_STORE_TOKEN", "HF_TOKEN"):
            self.assertNotIn(k, g)
        self.assertNotIn(MODEL_TOKEN, repr({k: v for k, v in g.items() if k != "__builtins__"}))


# ── 10. 2차 교차 검수 지적 회귀 시험 ───────────────────────────────────

def make_link(link, target):
    """디렉터리 정션(윈도우)이나 심볼릭 링크를 만든다. 못 만들면 False."""
    if os.name == "nt":
        return subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True).returncode == 0
    try:
        os.symlink(target, link)
        return True
    except OSError:
        return False


class 원격토큰2차(Base):
    """GA1 · CA2 · GA7 · GA5: 도중 로그아웃, 401 뒤 강제 갱신 토큰 유지, build_client 비경합."""

    def test_작업_중_로그아웃돼도_쥔_토큰으로_정리와_삭제를_끝낸다(self):
        self.save(expires_in=3600)
        log = []

        def provider(force_refresh=False, failed_token=None):
            return oauth.load_or_refresh_token(token_path=self.token_path, force_refresh=force_refresh, failed_token=failed_token)

        def on_tool(name, auth):
            if name == "execute_code" and self.token_path.exists():
                oauth.logout(token_path=self.token_path)                                   # 본문이 도는 사이 로컬 로그아웃
        results = {"list_runtimes": {"runtimes": []}, "create_runtime": {"name": "rt1"}, "create_session": {"name": "s1"},
                   "execute_code": {"outputs": []}, "delete_runtime": {}}
        cl = rc.ColabMcpClient(token_provider=provider, transport=mcp_transport(set(), log, results, on_tool))
        out = rc.run_remote_job(cl, code="x = 1", cleanup_code=cli.HF_BURN_CELL, sleep=lambda s: None, log=lambda s: None)
        self.assertTrue(out["ok"], out)
        self.assertEqual((out["cleanup"], out["warnings"]), ("deleted", []))
        self.assertFalse(self.token_path.exists())
        tail = [(a, n) for a, m, n in log if m == "tools/call"][-3:]
        self.assertEqual(tail, [(ACCESS_1, "execute_code"), (ACCESS_1, "execute_code"), (ACCESS_1, "delete_runtime")])

    def test_처음부터_토큰이_없으면_오류를_그대로_올린다(self):
        def provider(force_refresh=False):
            raise c.ColabError("저장한 코랩 OAuth 토큰이 없다")
        with self.assertRaises(c.ColabError):
            rc.ColabMcpClient(token_provider=provider, transport=lambda *a: (200, {}, b"{}"))

    def test_401_재시도는_방금_강제_갱신한_토큰을_보낸다(self):
        class Stale:                                                                     # 일반 조회는 낡은 캐시를 준다
            def __init__(self):
                self.calls = []

            def __call__(self, force_refresh=False):
                self.calls.append(force_refresh)
                return rc.AccessToken(ACCESS_2 if force_refresh else ACCESS_1)
        prov, log = Stale(), []
        cl = rc.ColabMcpClient(token_provider=prov, transport=mcp_transport({ACCESS_1}, log))
        cl.rpc("tools/list", {})
        self.assertEqual([a for a, _, _ in log], [ACCESS_1, ACCESS_2])
        self.assertEqual(prov.calls.count(True), 1)

    def test_build_client는_확인_뒤_끼어든_로그인에도_자동_갱신으로_간다(self):
        with self.assertRaises(c.ColabError) as e:
            rc.build_client(transport=lambda *a: (200, {}, b"{}"))
        self.assertEqual(str(e.exception), rc.NO_TOKEN_MESSAGE)

        def racing_login(token_file=None):
            self.save(access=ACCESS_2)                                                   # 파일 확인 직후 다른 창에서 로그인이 끝났다
            return oauth.load_or_refresh_token(token_path=self.token_path)              # 갱신 없는 정적 토큰
        with patch.object(rc, "load_access_token", racing_login):
            cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"))
        self.assertIsNotNone(cl.token_provider)                                         # 정적 클라이언트로 떨어지지 않았다
        self.assertEqual(cl.token.header(), f"Bearer {ACCESS_2}")


class 잠금과공용2차(Base):
    """GA2 · GA3 · CA1 · CA4 · GA4 · GA6 · GA8."""

    def test_잠금_파일이나_부모가_링크면_막는다(self):
        target = self.dir / "real_dir"
        target.mkdir()
        lock = self.dir / "x.lock"
        if not make_link(lock, target):
            self.skipTest("링크를 만들 수 없다")
        with self.assertRaises(c.SafetyError):
            with oauth.PidFileLock(lock, wait=0):
                pass
        parent = self.dir / "linked_parent"
        self.assertTrue(make_link(parent, target))
        with self.assertRaises(c.SafetyError):
            with oauth.PidFileLock(parent / "y.lock", wait=0):
                pass
        self.assertEqual(list(target.iterdir()), [])                                     # 링크 너머에 잠금 파일을 만들지 않았다

    def test_공용_JSON을_전용_이름으로_복사해도_공용이다(self):
        fallback = self.write_client(oauth.SHARED_CLIENT, CLIENT_ID_A, folder=self.secure)
        own_dir = self.dir / "own"
        own_dir.mkdir()
        copy = own_dir / oauth.DEDICATED_CLIENT
        copy.write_bytes(fallback.read_bytes())
        self.assertTrue(oauth.find_client_path(copy)[1])
        self.assertTrue(oauth.load_client_config(copy).shared_client)
        self.assertFalse(oauth.load_client_config(self.client_b).shared_client)          # client_id가 다르면 전용
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(refresh=None)), client=copy)
        self.assertIn("업무 백업과 공유 중", str(e.exception))
        self.assertNotIn("myaccount.google.com", str(e.exception))
        self.save(client=copy)
        self.assertIs(json.loads(self.token_path.read_text(encoding="utf-8"))["shared_client"], True)
        with self.assertRaises(c.SafetyError):
            oauth.logout(token_path=self.token_path, revoke_remote=True, transport=FakeToken((200, {})))
        self.assertTrue(self.token_path.exists())

    def test_기존_토큰이_공용이면_refresh_token_누락도_공용_안내다(self):
        self.save(client=self.write_client("workbackup-old.json", CLIENT_ID_A))
        with self.assertRaises(c.ColabError) as e:
            self.login(FakeToken(granted(refresh=None)), client=self.client_b)
        self.assertIn("업무 백업과 공유 중", str(e.exception))
        self.assertNotIn("myaccount.google.com", str(e.exception))

    def test_oauth_소스에_프로젝트_ID가_없다(self):
        src = (REPO / "tools" / "colab" / "oauth.py").read_text(encoding="utf-8")
        self.assertFalse(hasattr(oauth, "SHARED_PROJECT_ID"))
        self.assertIsNone(re.search(r"project_id\s*==\s*[\"']", src))
        self.assertIsNone(re.search(r"[\"'][a-z0-9-]*unmet\d+[\"']", src))

    def test_MCP_확인이_실패해도_옛_유료_잔액을_지운다(self):
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [], "paidUnlocked": True})
        fail = rc.RemoteError("HTTP 503: UNAVAILABLE", code=503)
        r = self.login(FakeToken(granted()), factory=lambda prov: FakeMcp(prov, fail=fail))
        self.assertFalse(r["verified"])
        snap = c.read_json(c.state_dir() / "ccu_snapshot.json")
        self.assertEqual((snap["currentBalance"], snap["balanceKnown"], snap["paidUnlocked"]), (0.0, False, False))
        ccu = c.load_ccu_snapshot()
        self.assertNotEqual(c.resolve_gpu_plan("a100", ccu, (), estimated_ccu=15.0)["status"], "OK")
        self.assertEqual(c.resolve_gpu_plan("t4", ccu, ())["status"], "OK")

    def test_1초_마감은_5초_소켓_시간과_상관없이_지킨다(self):
        socks = []

        def cb(auth_url):
            port = urllib.parse.urlsplit(urllib.parse.parse_qs(urllib.parse.urlsplit(auth_url).query)["redirect_uri"][0]).port
            socks.append(socket.create_connection(("127.0.0.1", port)))                  # 말 없는 연결
        self.assertEqual(oauth.CALLBACK_SOCKET_TIMEOUT, 5)
        t0 = time.monotonic()
        try:
            with self.assertRaises(c.ColabError) as e:
                oauth.login(client_path=self.client_a, token_path=self.token_path, open_browser=False, timeout=1,
                            transport=FakeToken(granted()), client_factory=lambda p: FakeMcp(p), auth_callback=cb, log=lambda s: None)
        finally:
            for s in socks:
                s.close()
        self.assertLess(time.monotonic() - t0, 2.5)
        self.assertIn("1초 안에", str(e.exception))

    def test_브라우저_완료_문구는_터미널_확인을_안내한다(self):
        self.assertIn("인증 코드를 받았습니다. 터미널에서 로그인 완료 여부를 확인한 뒤 이 창을 닫아 주세요.", oauth._DONE_HTML)
        self.assertNotIn("끝났습니다", oauth._DONE_HTML)


class 노트북치환2차(Base):
    """GA9 · CA3."""

    def nb(self):
        return json.loads((nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes().decode("utf-8"))

    def test_제너레이터는_한_번만_꺼내_치환한다(self):
        ids = ["qa_20261205_101010_0123abcd", "post_20261205_101011_89abcdef"]
        out = nbs.adapt_notebook_dict(self.nb(), only_job_ids=(x for x in ids))
        src = "".join(next(x for x in out["cells"] if "runner" in x["metadata"]["tags"])["source"])
        self.assertIn(f"ONLY_JOB_IDS = {json.dumps(ids)}", src)

    def test_빈_목록과_끝_줄바꿈은_거부한다(self):
        for empty in ([], (x for x in ())):
            with self.assertRaises(ValueError):
                nbs.adapt_notebook_dict(self.nb(), only_job_ids=empty)
        for bad in (["qa_20261205_101010_0123abcd\n"], (x for x in ["qa_20261205_101010_0123abcd\n"])):
            with self.assertRaises(c.SafetyError):
                nbs.adapt_notebook_dict(self.nb(), only_job_ids=bad)


class 원격상태2차(Base):
    """GB5 · CB2."""

    def test_망_호출_뒤_최신_만료를_다시_읽는다(self):
        self.save(expires_in=10)

        class Fake:
            def initialize(inner):
                self.save(expires_in=3600, access=ACCESS_2)                              # 망 호출 중 갱신됐다

            def subscription_info(inner):
                return {"tier": "SUBSCRIPTION_TIER_FREE", "eligibleGpus": ["T4"]}
        with patch.object(cli.remote_client, "build_client", lambda *a, **k: Fake()):
            code, out, err = self.run_cli("원격", "상태", "--클라이언트", self.client_a, "--json")
        self.assertEqual(code, 0, err)
        s = json.loads(out)["token"]
        self.assertFalse(s["needs_refresh"])
        self.assertGreater(s["expires_in_sec"], 3000)

    def test_망_오류여도_로컬_진단을_함께_내고_끝_코드_1(self):
        self.save()
        leaked = "ya29." + "Z" * 24                                                      # 구글 접근 토큰 꼴은 가린다

        def boom(*a, **k):
            raise rc.RemoteError(f"HTTP 503: down {leaked}", code=503)
        with patch.object(cli.remote_client, "build_client", boom):
            code, out, err = self.run_cli("원격", "상태", "--클라이언트", self.client_a)
        self.assertEqual(code, 1, err)
        self.assertIn("저장한 코랩 OAuth 토큰: 있음", out)
        self.assertIn("코랩을 부르지 못했다", out)
        self.assertNotIn(leaked, out + err)

    def test_복호화_실패면_망을_부르지_않고_진단만_낸다(self):
        self.save()
        rec = json.loads(self.token_path.read_text(encoding="utf-8"))
        rec["secret"] = "dpapi:@@깨진글"
        self.token_path.write_text(json.dumps(rec), encoding="utf-8")
        called = []
        with patch.object(cli.remote_client, "build_client", lambda *a, **k: called.append(a)):
            code, out, err = self.run_cli("원격", "상태", "--클라이언트", self.client_a)
        self.assertEqual(code, 0, err)
        self.assertIn("풀지 못함", out)
        self.assertEqual(called, [])


class 자동실행2차(자동실행틀):
    """GB1 · GB2 · GB3 · GB4 · GB6 · GB7."""

    def test_빈_작업번호는_오류다(self):
        self.prep("a.mp4")
        built = []
        code, _, err = self.autorun("--작업번호=", built=built)
        self.assertEqual(code, 1, err)
        self.assertIn("--작업번호가 비었다", err)
        self.assertEqual(built, [])

    def test_재실행_전_result를_못_읽으면_실행_전에_멈춘다(self):
        a = self.prep("a.mp4")
        self.finish_remote(self.prepared[a], {"qa_report.json": "{}"})
        built, jobs = [], hf.list_jobs(REPO_ID, api=self.api, limit=None)
        self.assertEqual(next(x for x in jobs if x["job_id"] == a)["status"], "completed")

        def broken(*args, **kw):
            raise OSError("망 끊김")
        with patch.object(cli.hf_storage, "list_jobs", lambda *a, **k: jobs),                 patch.object(cli.hf_storage, "_read_remote_json", broken):
            code, _, err = self.autorun("--작업번호", a, "--재실행", built=built)
        self.assertEqual(code, 1, err)
        self.assertIn("재실행 전 기존 result.json을 읽지 못해 실행을 멈췄다", err)
        self.assertEqual(built, [])

    def test_섞어_돌리면_대기_작업은_덮어쓰지_않는다(self):
        a, b = self.prep("a.mp4"), self.prep("b.mp4")
        self.finish_remote(self.prepared[b], {"qa_report.json": "{}"})
        real, seen = cli.job_specs.recover, {}

        def recover(job, dest, overwrite=False, *rest, **kw):
            seen[job] = overwrite
            return real(job, dest, overwrite, *rest, **kw)
        with patch.object(cli.job_specs, "recover", recover):
            code, out, err = self.autorun("--작업번호", f"{a},{b}", "--재실행", "--회수", client=AutoClient(self.finisher()))
        self.assertEqual(code, 0, err + out)
        self.assertEqual(seen, {a: False, b: True})

    def test_일부만_끝나면_끝난_작업은_받고_끝_코드_1(self):
        a, b = self.prep("a.mp4"), self.prep("b.mp4")

        class Half(AutoClient):
            def execute_code(inner, code, **kw):
                r = AutoClient.execute_code(inner, code, **kw)
                if "WORKFLOWS_ORDER" in code:
                    self.finish_remote(self.prepared[a], {"qa_report.json": json.dumps({"job": a})})
                    return {"executionError": {"name": "RuntimeError", "value": "b 실패"}}
                return r
        code, out, err = self.autorun("--회수", client=Half())
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertFalse(r["ok"])
        self.assertEqual([x["job_id"] for x in r["recovered"]], [a])
        self.assertEqual([m["job_id"] for m in r["incomplete"]], [b])
        self.assertTrue((c.state_dir() / "recovered" / a / "qa_report.json").is_file())
        self.assertFalse((c.state_dir() / "recovered" / b).exists())

    def test_검증_실패면_사용기록도_실패다(self):
        self.prep("a.mp4")
        code, out, err = self.autorun(client=AutoClient())                              # 셀은 다 돌았지만 결과가 없다
        self.assertEqual(code, 1, err + out)
        self.assertFalse(json.loads(out)["ok"])
        usage = [json.loads(x) for x in (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").splitlines()]
        auto = [u for u in usage if u["kind"] == "자동실행"]
        self.assertEqual((len(auto), auto[-1]["ok"], auto[-1]["remote_ok"]), (1, False, True))
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN}), \
                patch.object(cli.remote_client, "build_client", lambda *a, **k: AutoClient()):
            code, out, _ = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID)
        self.assertEqual(code, 1)
        self.assertTrue(out.startswith("실패: "), out)

    def test_기본_회수_자리가_정션이면_GPU를_켜기_전에_막는다(self):
        self.prep("a.mp4")
        outside = self.dir / "outside"
        outside.mkdir()
        c.state_dir().mkdir(parents=True, exist_ok=True)
        if not make_link(c.state_dir() / "recovered", outside):
            self.skipTest("링크를 만들 수 없다")
        built = []
        code, _, err = self.autorun("--회수", built=built)
        self.assertEqual(code, 2, err)
        self.assertIn("링크나 정션", err)
        self.assertEqual(built, [])
        self.assertEqual(list(outside.iterdir()), [])



# ── 10. 여러 구글 계정 풀 · 같은 계정 막음 · 한도 자동 전환 ────────────

ACC_TOKENS = {f"acc{i}": f"tok{i}-" + "K" * 26 for i in range(1, 5)}


def id_token(sub):
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode("utf-8")).rstrip(b"=").decode("ascii")
    return f"{enc({'alg': 'RS256', 'typ': 'JWT'})}.{enc({'sub': sub, 'iss': 'https://accounts.google.com'})}.c2lnbmF0dXJl"


def granted_oidc(sub, access=ACCESS_1, refresh=REFRESH_1):
    status, body = granted(access, refresh, scope=f"{oauth.COLAB_SCOPE} openid")
    if sub is not None:
        body["id_token"] = id_token(sub)
    return status, body


def make_account(alias, client_path, access=None, sub=None, register=True):
    """브라우저 없이 계정 토큰 파일을 만들어 풀에 올린다(시험용)."""
    now = time.time()
    oauth._save(oauth.account_token_path(alias), oauth.load_client_config(client_path), access or ACC_TOKENS.get(alias, ACCESS_1),
                REFRESH_1, now + 3600, now, oauth.COLAB_SCOPE,
                sub_sha256=hashlib.sha256(sub.encode()).hexdigest() if sub else None, account=alias)
    if register:
        oauth.register_account(alias)


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class 다중계정(Base):
    def login_as(self, alias, sub, access=None, allow=False, tier="SUBSCRIPTION_TIER_FREE"):
        return self.login(FakeToken(granted_oidc(sub, access=access or ACC_TOKENS.get(alias, ACCESS_1))),
                          factory=lambda prov: FakeMcp(prov, tier=tier), account=alias, allow_duplicate_subject=allow)

    def test_네_계정_로그인_풀_순서_활성_독립토큰_독립저장본(self):
        tiers = {"acc1": "SUBSCRIPTION_TIER_FREE", "acc2": "SUBSCRIPTION_TIER_PRO", "acc3": "SUBSCRIPTION_TIER_FREE", "acc4": "SUBSCRIPTION_TIER_FREE"}
        for i, alias in enumerate(ACC_TOKENS, 1):
            r = self.login_as(alias, f"google-sub-{i}", tier=tiers[alias])
            self.assertTrue(r["verified"], r)
            self.assertEqual((r["account"], r["subject_known"]), (alias, True))
            self.assertEqual(self.auth_q["prompt"][0], "select_account consent")
            self.assertEqual(self.auth_q["scope"][0].split(), [oauth.COLAB_SCOPE, "openid"])
        self.assertEqual(oauth.list_accounts(), ["acc1", "acc2", "acc3", "acc4"])
        pool = json.loads((c.state_dir() / "oauth_pool.json").read_text(encoding="utf-8"))
        self.assertEqual((pool["order"], pool["active"], pool["cooldowns"]), (["acc1", "acc2", "acc3", "acc4"], "acc1", {}))
        self.assertFalse(self.token_path.exists())                                     # 기본 토큰은 건드리지 않는다
        self.assertFalse((c.state_dir() / "ccu_snapshot.json").exists())               # 기본 저장본도 건드리지 않는다
        for i, alias in enumerate(ACC_TOKENS, 1):
            path = c.state_dir() / "oauth_accounts" / f"{alias}.json"
            self.assertEqual(oauth.account_token_path(alias), path)
            text = path.read_text(encoding="utf-8")
            rec = json.loads(text)
            self.assertEqual((rec["sub_sha256"], rec["account"]), (sha(f"google-sub-{i}"), alias))
            self.assertNotIn(f"google-sub-{i}", text)                                  # sub 원문은 남기지 않는다
            self.assertNotIn(ACC_TOKENS[alias], text)
            if WINDOWS:
                self.assertIn('"secret": "dpapi:', text)
            self.assertEqual(oauth.load_or_refresh_token(account=alias).header(), f"Bearer {ACC_TOKENS[alias]}")
            self.assertTrue((c.state_dir() / "oauth_accounts" / f"{alias}.lock").exists())   # 계정마다 따로 잠근다
        snaps = {a: c.read_json(c.state_dir() / f"ccu_snapshot_{a}.json") for a in ACC_TOKENS}
        self.assertEqual({a: s["paidUnlocked"] for a, s in snaps.items()}, {"acc1": False, "acc2": True, "acc3": False, "acc4": False})
        self.assertTrue(all((s["currentBalance"], s["balanceKnown"]) == (0.0, False) for s in snaps.values()))
        self.assertEqual(oauth.load_account_snapshot("acc2")["tier"], "SUBSCRIPTION_TIER_PRO")
        self.login_as("acc3", "google-sub-3")                                          # 한 계정을 다시 로그인해도 다른 계정 저장본은 그대로
        self.assertEqual(c.read_json(c.state_dir() / "ccu_snapshot_acc2.json"), snaps["acc2"])
        self.assertEqual(oauth.candidate_accounts(), ["acc1", "acc2", "acc3", "acc4"])
        oauth.set_active_account("acc3")
        self.assertEqual(oauth.candidate_accounts(), ["acc3", "acc4", "acc1", "acc2"])
        self.assertEqual(oauth.candidate_accounts("acc2"), ["acc2"])
        cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"))                       # 별명 없이 부르면 활성 계정 토큰을 쓴다
        self.assertEqual(cl.token.header(), f"Bearer {ACC_TOKENS['acc3']}")
        cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"), account="acc4")
        self.assertEqual(cl.token.header(), f"Bearer {ACC_TOKENS['acc4']}")
        with self.assertRaises(c.ColabError) as e:
            rc.build_client(account="nope")
        self.assertIn("계정 'nope' 로그인 토큰이 없다", str(e.exception))

    def test_기본_토큰만_있으면_예전_한_계정_동작이다(self):
        self.assertEqual((oauth.list_accounts(), oauth.candidate_accounts(), oauth.default_account()), ([], [], None))
        self.save()
        self.assertEqual((oauth.list_accounts(), oauth.candidate_accounts(), oauth.has_legacy_token()), ([], [None], True))
        self.assertEqual(oauth.account_token_path(None), self.token_path)
        self.assertEqual(oauth.account_snapshot_path(None), c.state_dir() / "ccu_snapshot.json")

    def test_같은_구글_계정은_다른_별명으로_막고_같은_별명은_다시_받는다(self):
        self.login_as("acc1", "same-person")
        with self.assertRaises(c.ColabError) as e:
            self.login_as("acc2", "same-person")
        self.assertIn("이미 'acc1' 계정으로 로그인된 같은 구글 계정이다. 다른 구글 계정을 선택한다", str(e.exception))
        self.assertFalse((c.state_dir() / "oauth_accounts" / "acc2.json").exists())
        self.assertEqual(oauth.list_accounts(), ["acc1"])
        oauth.mark_cooldown("acc1", 7200, "RESOURCE_EXHAUSTED")
        self.assertEqual(oauth.candidate_accounts(), [])
        self.login_as("acc1", "same-person")                                           # 같은 별명은 다시 로그인되고 한도 대기가 풀린다
        self.assertEqual(oauth._read_pool()["cooldowns"], {})
        self.assertEqual(oauth.candidate_accounts(), ["acc1"])
        r = self.login_as("acc2", "same-person", allow=True)                           # --같은계정허용
        self.assertTrue(r["verified"])
        self.assertEqual(oauth.list_accounts(), ["acc1", "acc2"])
        r = self.login_as("acc3", None)                                                # id_token이 없어도 안전하게 저장한다
        self.assertEqual((r["verified"], r["subject_known"]), (True, False))
        self.assertNotIn("sub_sha256", json.loads((c.state_dir() / "oauth_accounts" / "acc3.json").read_text(encoding="utf-8")))
        for bad in (None, "", "x.y", "a.b.c", "!!!.@@@.###", f"a.{base64.urlsafe_b64encode(b'[1]').decode()}.c"):
            self.assertIsNone(oauth._extract_sub_sha256(bad))
        self.assertEqual(oauth._extract_sub_sha256(id_token("abc")), sha("abc"))

    def test_위험한_별명은_막는다(self):
        for bad in ("../x", "default", "Default", "a b", " a", "a ", "a/b", "a\\b", "", ".", "..", "con", "NUL.x", "-a", "_a",
                    "x" * 41, "가나", "a:b"):
            with self.subTest(bad=bad):
                with self.assertRaises(c.SafetyError):
                    oauth.validate_account_name(bad)
                with self.assertRaises(c.SafetyError):
                    oauth.account_token_path(bad)
        for good in ("acc1", "A", "work.main", "x_y-z", "a" * 40):
            self.assertEqual(oauth.validate_account_name(good), good)
        self.assertIsNone(oauth.validate_account_name(None))
        code, _, err = self.run_cli("원격", "로그인", "--계정", "../x", "--브라우저안열기", "--시간", "1")
        self.assertEqual(code, 2, err)
        code, _, err = self.run_cli("원격", "상태", "--계정", "a/b", "--오프라인")
        self.assertEqual(code, 2, err)
        self.assertFalse((c.state_dir() / "oauth_accounts").exists())
        make_account("Acc1", self.client_a)
        with self.assertRaises(c.SafetyError):                                         # 대소문자만 다른 별명은 한 파일을 나눠 쓰게 된다
            self.login_as("acc1", "s")

    def test_원격_로그인_계정목록은_차례로_하고_막힌_계정만_알린다(self):
        calls = []

        def fake_login(**kw):
            calls.append((kw.get("account"), kw.get("allow_duplicate_subject")))
            if kw.get("account") == "acc3":
                raise c.ColabError("이미 'acc1' 계정으로 로그인된 같은 구글 계정이다. 다른 구글 계정을 선택한다")
            make_account(kw["account"], self.client_a)
            return {"ok": True, "verified": True, "account": kw["account"], "token_path": "x", "subscription": {"tier": "T", "eligibleGpus": ["T4"]}}
        with patch.object(cli.oauth, "login", fake_login):
            code, out, err = self.run_cli("원격", "로그인", "--계정목록", "acc1, acc2,acc3,acc4,acc1", "--같은계정허용", "--json")
            self.assertEqual(code, 1, err)
            self.assertEqual(calls, [("acc1", True), ("acc2", True), ("acc3", True), ("acc4", True)])
            for i, a in enumerate(("acc1", "acc2", "acc3", "acc4"), 1):
                self.assertIn(f"[{i}/4] {a} 로그인...", err)
            r = json.loads(out)
            self.assertEqual(([x["account"] for x in r["accounts"]], r["active"], r["order"]),
                             (["acc1", "acc2", "acc3", "acc4"], "acc1", ["acc1", "acc2", "acc4"]))
            self.assertIn("이미 'acc1'", r["accounts"][2]["error"])
            calls.clear()
            code, _, err = self.run_cli("원격", "로그인", "--계정", "acc1", "--계정목록", "acc2")
            self.assertEqual((code, calls), (1, []))
            self.assertIn("함께 쓰지 않는다", err)
            code, _, err = self.run_cli("원격", "로그인", "--계정목록", "acc1,../x")
            self.assertEqual((code, calls), (2, []))                                   # 브라우저를 열기 전에 모든 별명을 본다

    def test_원격_상태_표_계정선택_로그아웃(self):
        for a in ("acc1", "acc2", "acc3"):
            make_account(a, self.client_a, sub=f"s-{a}")
        oauth.mark_cooldown("acc3", 7200, "create_runtime: RESOURCE_EXHAUSTED")
        code, out, err = self.run_cli("원격", "상태", "--오프라인")
        self.assertEqual(code, 0, err)
        lines = out.splitlines()
        self.assertIn("코랩 계정 3개", lines[0])
        self.assertTrue(lines[1].startswith("* acc1: "), out)
        self.assertTrue(lines[2].startswith("  acc2: "), out)
        self.assertIn("한도 대기 없음", lines[1])
        self.assertIn("한도 대기", lines[3])
        self.assertIn("RESOURCE_EXHAUSTED", lines[3])
        for v in ACC_TOKENS.values():
            self.assertNotIn(v, out)
        seen = []

        class Fake:
            def __init__(self, account):
                self.account = account

            def initialize(self):
                pass

            def subscription_info(self):
                tier = "SUBSCRIPTION_TIER_PRO" if self.account == "acc2" else "SUBSCRIPTION_TIER_FREE"
                return {"tier": tier, "currentBalance": 0, "balanceKnown": False, "eligibleGpus": ["T4"], "ineligibleGpus": []}

        def build(*a, account=None, **k):
            seen.append(account)
            return Fake(account)
        with patch.object(cli.remote_client, "build_client", build):
            code, out, err = self.run_cli("원격", "상태", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertEqual((seen, r["active"], list(r["accounts"])), (["acc1", "acc2", "acc3"], "acc1", ["acc1", "acc2", "acc3"]))
        self.assertEqual(r["accounts"]["acc2"]["subscription"]["tier"], "SUBSCRIPTION_TIER_PRO")
        self.assertTrue(c.read_json(c.state_dir() / "ccu_snapshot_acc2.json")["paidUnlocked"])
        self.assertFalse(c.read_json(c.state_dir() / "ccu_snapshot_acc1.json")["paidUnlocked"])
        self.assertIsNotNone(r["accounts"]["acc3"]["cooldown"])
        with patch.object(cli.remote_client, "build_client", build):                   # --계정이면 그 계정 하나만 자세히 본다
            code, out, err = self.run_cli("원격", "상태", "--계정", "acc2")
        self.assertEqual((code, seen[-1]), (0, "acc2"), err)
        self.assertIn("코랩 계정 'acc2'의 OAuth 토큰: 있음", out)
        code, out, err = self.run_cli("원격", "계정선택", "acc3", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["active"], "acc3")
        self.assertEqual(oauth._read_pool()["cooldowns"], {})                          # 고르면 한도 대기도 풀린다
        code, _, err = self.run_cli("원격", "계정선택", "nope")
        self.assertEqual(code, 1)
        self.assertIn("로그인 토큰이 없다", err)
        oauth.set_active_account("acc1")
        code, out, err = self.run_cli("원격", "로그아웃", "--계정", "acc1", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertEqual((r["removed"], r["account"], r["active"]), (True, "acc1", "acc2"))
        self.assertFalse((c.state_dir() / "oauth_accounts" / "acc1.json").exists())
        self.assertFalse((c.state_dir() / "ccu_snapshot_acc1.json").exists())
        self.assertEqual(oauth.list_accounts(), ["acc2", "acc3"])
        self.assertTrue((c.state_dir() / "oauth_accounts" / "acc2.json").exists())     # 다른 계정은 그대로
        self.assertFalse(self.token_path.exists())

    def test_한도_대기는_활성을_옮기고_풀리는_때를_알린다(self):
        for a in ("acc1", "acc2"):
            make_account(a, self.client_a)
        now = time.time()
        oauth.mark_cooldown("acc1", 7200, "x" * 500, clock=lambda: now)
        pool = oauth._read_pool()
        self.assertEqual((pool["active"], len(pool["cooldowns"]["acc1"]["reason"])), ("acc2", 160))
        oauth.mark_cooldown("acc2", 86400, "UNAUTHENTICATED", clock=lambda: now)
        self.assertEqual(oauth.candidate_accounts(clock=lambda: now + 1), [])
        self.assertAlmostEqual(oauth.next_available_at(clock=lambda: now + 1), now + 7200, places=3)
        self.assertEqual(oauth.candidate_accounts(clock=lambda: now + 7201), ["acc1"])  # 시간이 지나면 저절로 풀린다
        text = (c.state_dir() / "oauth_pool.json").read_text(encoding="utf-8")
        for v in (*ACC_TOKENS.values(), REFRESH_1, CLIENT_SECRET):
            self.assertNotIn(v, text)
        bad = c.state_dir() / "oauth_accounts" / "acc2.json"                            # 풀지 못하는 토큰은 후보에서 뺀다
        rec = json.loads(bad.read_text(encoding="utf-8"))
        rec["secret"] = "dpapi:" + base64.b64encode(b"broken").decode() if WINDOWS else "zzz:"
        bad.write_text(json.dumps(rec), encoding="utf-8")
        oauth.set_active_account("acc2")                                                # 고르면 acc2의 대기는 풀리지만 토큰을 못 푼다
        self.assertEqual(oauth.candidate_accounts(clock=lambda: now + 7201), ["acc1"])

    def test_소스에_개인_계정이나_프로젝트_ID를_적지_않는다(self):
        for rel in ("tools/colab/oauth.py", "tools/코랩.py", "tools/colab/remote_client.py"):
            src = (REPO / rel).read_text(encoding="utf-8")
            with self.subTest(rel):
                self.assertIsNone(re.search(r"[A-Za-z0-9._%+-]+@(?:gmail|googlemail|naver|daum|kakao)\.[a-z.]+", src))
                self.assertIsNone(re.search(r"[\"'][a-z][a-z0-9-]{3,}-\d{5,}[\"']", src))     # 구글 클라우드 프로젝트 ID 꼴
                self.assertIsNone(re.search(r"(?m)^\s*(?!RESERVED_)[A-Z_]*ACCOUNTS?\s*=\s*[\[(]\s*[\"']", src))   # 별명 목록을 박아 두지 않는다
                self.assertIsNone(re.search(r"[\"']acc\d[\"']", src))


class 다중계정자동실행(자동실행틀):
    def setUp(self):
        super().setUp()
        self.client_json = self.dir / "client.json"
        self.client_json.write_text(json.dumps({"installed": {"client_id": CLIENT_ID_A, "client_secret": CLIENT_SECRET}}), encoding="utf-8")

    def accounts(self, *names):
        for n in names:
            make_account(n, self.client_json)

    def autorun_pool(self, *extra, clients=None, no_sleep=False):
        built, clients = [], clients or {}

        def build(*a, account=None, **k):
            built.append(account)
            if account not in clients:
                raise AssertionError(f"{account} 클라이언트를 만들면 안 된다")
            return clients[account]
        orig = rc.run_remote_job
        run = (lambda *a, **k: orig(*a, **{**k, "sleep": lambda s: None})) if no_sleep else orig
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN, "SYNK_COLAB_HF_MODEL_TOKEN": MODEL_TOKEN}), \
                patch.object(cli.remote_client, "build_client", build), patch.object(cli.remote_client, "run_remote_job", run):
            code, out, err = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID, *extra, "--json")
        return code, out, err, built

    def usage(self):
        path = c.state_dir() / "사용기록.jsonl"
        return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []

    def test_한도에_걸린_계정은_쉬게_하고_곧바로_다음_계정으로_끝낸다(self):
        self.accounts("acc1", "acc2", "acc3")
        a = self.prep("a.mp4")

        class Exhausted(AutoClient):
            def create_runtime(self, accelerator, request_id, timeout=None):
                self.log.append(("create", accelerator))
                raise rc.RemoteError("create_runtime: RESOURCE_EXHAUSTED: GPU quota exceeded")
        first, second = Exhausted(), AutoClient(self.finisher())
        t0 = time.time()
        code, out, err, built = self.autorun_pool("--회수", clients={"acc1": first, "acc2": second})
        self.assertEqual(code, 0, err + out)
        self.assertEqual(built, ["acc1", "acc2"])
        self.assertEqual(first.execs(), [])                                             # 막힌 계정에는 코드가 한 줄도 가지 않았다
        self.assertIn(("create", "T4"), second.log)
        self.assertEqual((second.execs()[-1], second.log[-1]), (cli.HF_BURN_CELL, "delete"))
        r = json.loads(out)
        self.assertEqual((r["account"], r["ok"]), ("acc2", True))
        self.assertEqual([(t["account"], t["result"], t.get("kind")) for t in r["tried_accounts"]],
                         [("acc1", "switched", "quota"), ("acc2", "ok", None)])
        self.assertEqual([x["job_id"] for x in r["recovered"]], [a])
        self.assertTrue((c.state_dir() / "recovered" / a / "qa_report.json").is_file())
        pool = oauth._read_pool()
        self.assertEqual(pool["active"], "acc2")                                        # 런타임을 잡은 계정을 고정한다
        self.assertAlmostEqual(pool["cooldowns"]["acc1"]["until"], t0 + oauth.COOLDOWN_QUOTA_SEC, delta=60)
        self.assertIn("RESOURCE_EXHAUSTED", pool["cooldowns"]["acc1"]["reason"])
        auto = [u for u in self.usage() if u["kind"] == "자동실행"]
        self.assertEqual((auto[-1]["account"], [t["account"] for t in auto[-1]["tried_accounts"]]), ("acc2", ["acc1", "acc2"]))
        for v in (HFT.FAKE_TOKEN, MODEL_TOKEN):
            self.assertNotIn(v, out + err)
        self.prep("b.mp4")                                                              # 다음 자동실행은 고정된 acc2부터 쓴다
        code, out, err, built = self.autorun_pool(clients={"acc2": AutoClient(self.finisher())})
        self.assertEqual((code, built), (0, ["acc2"]), err + out)

    def test_인증_거절은_하루_쉬고_다시_로그인하면_풀린다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")

        class Denied(AutoClient):
            def initialize(self, *a, **k):
                raise rc.RemoteError("HTTP 401: UNAUTHENTICATED", code=401)
        t0 = time.time()
        code, out, err, built = self.autorun_pool(clients={"acc1": Denied(), "acc2": AutoClient(self.finisher())})
        self.assertEqual((code, built), (0, ["acc1", "acc2"]), err + out)
        cd = oauth._read_pool()["cooldowns"]["acc1"]
        self.assertAlmostEqual(cd["until"], t0 + oauth.COOLDOWN_AUTH_SEC, delta=60)
        oauth.register_account("acc1")                                                 # 다시 로그인하면 register_account가 대기를 푼다
        self.assertNotIn("acc1", oauth._read_pool()["cooldowns"])

    def test_코드를_보낸_뒤의_실패는_다른_계정으로_다시_돌리지_않는다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")

        class Boom(AutoClient):
            def execute_code(self, code, **kw):
                r = super().execute_code(code, **kw)
                if "WORKFLOWS_ORDER" in code:
                    return {"executionError": {"name": "RuntimeError", "value": "RESOURCE_EXHAUSTED quota limit"}}
                return r
        boom = Boom()
        code, out, err, built = self.autorun_pool(clients={"acc1": boom})
        self.assertEqual(code, 1, err + out)
        self.assertEqual(built, ["acc1"])                                               # acc2는 만들지도 않았다
        r = json.loads(out)
        self.assertTrue(r["remote"]["code_sent"])
        self.assertEqual([t["result"] for t in r["tried_accounts"]], ["failed"])
        self.assertEqual(oauth._read_pool()["cooldowns"], {})
        self.assertEqual(boom.log[-1], "delete")

    def test_런타임이_남았는지_모르면_다른_계정으로_넘어가지_않는다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")

        class Lost(AutoClient):
            def create_runtime(self, accelerator, request_id, timeout=None):
                self.log.append(("create", accelerator))
                raise rc.RemoteError("create_runtime: INTERNAL quota limit", code=500)
        lost = Lost()
        code, out, err, built = self.autorun_pool(clients={"acc1": lost}, no_sleep=True)
        self.assertEqual(code, 1, err + out)
        self.assertEqual(built, ["acc1"])
        r = json.loads(out)
        self.assertEqual(r["remote"]["cleanup"], "uncertain_manual_check_required")
        self.assertEqual(oauth._read_pool()["cooldowns"], {})
        self.assertNotIn("delete", lost.log)

    def test_모든_계정이_한도_대기면_런타임을_켜지_않고_풀리는_때를_알린다(self):
        self.accounts("acc1", "acc2")
        code, out, err, built = self.autorun_pool()                                    # 대기 작업이 없으면 그냥 끝난다
        self.assertEqual((code, built), (0, []), err)
        now = time.time()
        oauth.mark_cooldown("acc1", 7200, "RESOURCE_EXHAUSTED")
        oauth.mark_cooldown("acc2", 3600, "RESOURCE_EXHAUSTED")
        self.prep("a.mp4")
        code, out, err, built = self.autorun_pool()
        self.assertEqual((code, built), (1, []), err)
        self.assertIn("모든 코랩 계정이 한도 대기(쿨다운) 중이다. 가장 빨리 풀리는 시각: ", err)
        self.assertIn(cli._시각글(now + 3600)[:13], err)
        self.assertFalse(any(u["kind"] == "자동실행" for u in self.usage()))
        code, out, err, built = self.autorun_pool("--계정", "acc1", clients={"acc1": AutoClient(self.finisher())})
        self.assertEqual((code, built), (0, ["acc1"]), err + out)                    # 직접 고른 계정은 그 계정만 쓴다

    def test_유료_GPU는_계정마다_자기_저장본으로만_본다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [], "paidUnlocked": True})
        code, out, err, built = self.autorun_pool("--gpu", "A100")                     # 기본 저장본이 열려 있어도 계정 저장본이 닫혀 있다
        self.assertEqual((code, built), (2, []), err + out)
        self.assertEqual([t["result"] for t in json.loads(out)["tried_accounts"]], ["gpu_unavailable", "gpu_unavailable"])
        oauth.save_account_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [],
                                     "paidUnlocked": True}, "acc2")
        client = AutoClient(self.finisher())
        code, out, err, built = self.autorun_pool("--gpu", "A100", clients={"acc2": client})
        self.assertEqual((code, built), (0, ["acc2"]), err + out)
        self.assertIn(("create", "A100"), client.log)
        self.prep("b.mp4")
        client = AutoClient(self.finisher())
        code, out, err, built = self.autorun_pool("--gpu", "auto", clients={"acc2": client})   # auto는 어느 계정이든 무료 T4만
        self.assertEqual((code, built), (0, ["acc2"]), err + out)
        self.assertEqual([x for x in client.log if isinstance(x, tuple) and x[0] == "create"], [("create", "T4")])

    def test_정적_토큰이면_계정_풀을_쓰지_않는다(self):
        self.accounts("acc1")
        self.prep("a.mp4")
        seen = []

        def build(*a, **k):
            seen.append((a, k))
            return AutoClient(self.finisher())
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN, "SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}), \
                patch.object(cli.remote_client, "build_client", build):
            code, out, err = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID, "--json")
        self.assertEqual(code, 0, err + out)
        self.assertEqual(len(seen), 1)
        self.assertNotIn("account", seen[0][1])
        self.assertNotIn("tried_accounts", json.loads(out))


class _KernelOut:
    """원격 커널의 sys.stdout 흉내. 주 스레드(execute_code 호출)가 쓴 글은 그 호출의 답으로, 다른 스레드 글은 따로 모은다."""

    def __init__(self):
        self.cur, self.stray = None, []

    def write(self, s):
        main = threading.current_thread() is threading.main_thread()
        (self.cur if main and self.cur is not None else self.stray).append(s)
        return len(s)

    def flush(self):
        pass


class KernelClient:
    """받은 코드를 한 이름공간에서 실제로 돌리는 MCP 흉내(백그라운드 스레드와 출력 가로채기까지 진짜로 돈다)."""
    timeout = 660
    TOKEN = "mcp-" + "T" * 24

    def __init__(self):
        self.ns = {"__name__": "__main__", "threading": threading}
        self.calls, self.log, self.fail_polls = [], [], 0
        self.token = rc.AccessToken(self.TOKEN)
        self.out = _KernelOut()

    def _scrub_all(self, text):
        return self.token.scrub(text)

    def initialize(self, *a, **k):
        return {}

    def list_runtimes(self, *a, **k):
        return []

    def create_runtime(self, accelerator, request_id, timeout=None):
        return {"name": "rt"}

    def create_session(self, runtime, timeout=None):
        return {"name": "s"}

    def delete_runtime(self, runtime):
        self.log.append("delete")

    def kinds(self):
        return [k for k, *_ in self.calls]

    def execute_code(self, code, session=None, execution_id=None, timeout=None):
        kind = "poll" if "_SYNK_BG['poll']" in code else "start" if "_SYNK_BG['start']" in code else "sync"
        self.calls.append((kind, code, execution_id, timeout))
        if kind == "poll" and self.fail_polls:
            self.fail_polls -= 1
            raise rc.RemoteError("요청 실패(URLError): UNAVAILABLE", retryable=True)
        buf = []
        self.out.cur = buf
        try:
            exec(compile(code, "<cell>", "exec"), self.ns)
        except Exception as e:  # noqa: BLE001
            return {"executionError": {"name": type(e).__name__, "value": str(e)}}
        finally:
            self.out.cur = None
        return {"outputs": [{"output_type": "stream", "text": "".join(buf)}]}


def _nb(*sources):
    return {"cells": [{"cell_type": "code", "metadata": {}, "source": s} for s in sources]}


class 백그라운드_셀(unittest.TestCase):
    """긴 셀은 커널 안 스레드로 돌고 PC는 60초 안쪽의 짧은 폴링만 한다(2026-12-05 런너 셀 KeyboardInterrupt)."""

    def setUp(self):
        self.client = KernelClient()
        self.gates = []
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.object(sys, "stdout", self.client.out))       # 커널의 출력 자리를 흉내 낸다
        stack.enter_context(patch.object(sys, "stderr", self.client.out))
        self.addCleanup(lambda: [g.set() for g in self.gates])       # 남은 셀 스레드를 풀어 준다

    def gate(self, name):
        ev = threading.Event()
        self.gates.append(ev)
        self.client.ns[name] = ev
        return ev

    def run_job(self, notebook=None, code=None, **kw):
        kw.setdefault("sleep", lambda s: time.sleep(0.01))
        kw.setdefault("poll_every", 1)
        return rc.run_remote_job(self.client, notebook=notebook, code=code, background=True, log=lambda s: None, **kw)

    def text(self, result):
        return "".join(o.get("text", "") for o in result.get("outputs") or [])

    def test_a_긴_셀이_폴링_여러_번_뒤_끝난다(self):
        steps = [self.gate(f"step{i}") for i in range(3)]
        acks = [self.gate(f"ack{i}") for i in range(3)]
        polls = []

        def sleep(sec):        # 폴링 사이마다 셀을 한 걸음씩 나아가게 한다
            polls.append(sec)
            i = len(polls) - 1
            if i < 3:
                steps[i].set()
                acks[i].wait(5)
        src = "for i in range(3):\n    globals()[f'step{i}'].wait(5)\n    print(f'걸음 {i}')\n    globals()[f'ack{i}'].set()\n"
        out = self.run_job(_nb("x = 1", src, "print('끝: partial | 산출물 2 개')"), sleep=sleep)
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][1]), "걸음 0\n걸음 1\n걸음 2\n")
        self.assertGreaterEqual(self.client.kinds().count("poll"), 4)
        self.assertEqual(self.client.kinds()[:1], ["start"])
        polls_calls = [c for c in self.client.calls if c[0] in ("poll", "start")]
        self.assertTrue(all(c[3] <= rc.BG_CALL_TIMEOUT for c in polls_calls))           # 호출 하나는 60초 안쪽
        ids = [c[2] for c in self.client.calls if c[0] == "poll"]
        self.assertEqual(len(ids), len(set(ids)))                                       # 폴링마다 새 실행 번호
        self.assertEqual(cli._작업노트북_끝상태(out), "partial")                         # 마지막 셀 출력 전체로 끝 상태를 본다
        starts = [c[1] for c in self.client.calls if c[0] == "start"]
        self.assertEqual([rc.cell_source(s) for s in starts], ["x = 1", src, "print('끝: partial | 산출물 2 개')"])

    def test_b_셀_안_예외는_코드_셀_N_실행_오류(self):
        out = self.run_job(_nb("x = 1", "print('앞')\nraise ValueError('나쁜 값')", "print('안 돈다')"))
        self.assertFalse(out["ok"])
        self.assertIn("코드 셀 2 실행 오류: ValueError: 나쁜 값", out["error"])
        self.assertEqual(self.client.kinds().count("start"), 2)                      # 오류 난 셀 뒤로는 띄우지 않는다
        self.assertEqual(out["cleanup"], "deleted")
        out = self.run_job(code="raise KeyError('k')")
        self.assertIn("실행 오류: KeyError", out["error"])

    def test_c_전체_시간을_넘기면_멈추고_정리코드와_삭제는_돈다(self):
        self.gate("never")
        now = [0.0]
        out = self.run_job(_nb("never.wait(30)"), timeout=100, clock=lambda: now[0], poll_every=30,
                           sleep=lambda s: now.__setitem__(0, now[0] + s), cleanup_code="globals().pop('never', None)\nprint('정리')")
        self.assertFalse(out["ok"])
        self.assertIn("정한 시간을 넘겼다", out["error"])
        self.assertEqual(out["cleanup"], "deleted")
        self.assertNotIn("cleanup_code_failed", out["warnings"])         # 셀 스레드가 아직 돌아도 정리 셀은 바로 돈다
        self.assertEqual(self.client.kinds()[-1], "sync")
        self.assertNotIn("never", self.client.ns)
        # 마감이 폴링 간격보다 가까워지면 남은 시간의 절반씩만 쉬며 마감 전에 다시 묻는다(GB11). 그래도 폴링은 몇 번에 그친다
        self.assertLessEqual(self.client.kinds().count("poll"), 10)

    def test_d_폴링_일시_오류는_다시_묻는다(self):
        self.client.fail_polls = 2
        out = self.run_job(_nb("print('하나')\nprint('둘')"))
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][0]), "하나\n둘\n")
        self.client.fail_polls = rc.BG_POLL_RETRIES + 1
        out = self.run_job(_nb("print('셋')"))
        self.assertFalse(out["ok"])
        self.assertIn("코드 셀 1 진행 확인이", out["error"])
        self.assertEqual(out["cleanup"], "deleted")

    def test_e_출력_조각_순서를_지킨다(self):
        src = ("import sys\nfor i in range(40):\n    print(f'줄 {i}')\n    if i % 7 == 0:\n        print(f'오류줄 {i}', file=sys.stderr)\n")
        want = "".join(f"줄 {i}\n" + (f"오류줄 {i}\n" if i % 7 == 0 else "") for i in range(40))
        with patch.object(rc, "BG_CHUNK_LIMIT", 25):           # 답 하나에 조금씩만 실어 여러 번 이어 받게 한다
            out = self.run_job(_nb(src))
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][0]), want)
        self.assertGreater(self.client.kinds().count("poll"), 5)
        self.assertNotIn(rc.BG_MARK, self.text(out["results"][0]))        # 표시 줄이 셀 출력에 섞이지 않는다

    def test_f_토큰은_시작_코드와_결과와_오류에_남지_않는다(self):
        hf_tok = HFT.FAKE_TOKEN
        with patch.dict(os.environ, {}):
            일 = cli.hf토큰_감싸기({"notebook": _nb("import os\nprint('값', os.environ['HF_TOKEN'])",
                                                f"raise RuntimeError('실패 {KernelClient.TOKEN} ' + __import__('os').environ['HF_TOKEN'])")},
                                hf_tok)
            out = cli._토큰가림(self.run_job(**일, cleanup_code=cli.HF_BURN_CELL), hf_tok)
        self.assertFalse(out["ok"])
        self.assertIn("코드 셀 3 실행 오류: RuntimeError", out["error"])
        dump = json.dumps(out, ensure_ascii=False)
        self.assertNotIn(hf_tok, dump)
        self.assertNotIn(KernelClient.TOKEN, dump)
        self.assertIn("[토큰 가림]", out["error"])
        kinds = self.client.kinds()
        self.assertEqual(kinds[0], "sync")                                   # 토큰 셀은 바로 돈다
        self.assertIn(hf_tok, self.client.calls[0][1])
        self.assertFalse([c for c in self.client.calls[1:] if hf_tok in c[1]])     # 시작 · 폴링 코드에는 토큰이 없다
        self.assertEqual(kinds[-1], "sync")

    def test_시작_표시가_없으면_끝난_것으로_보지_않고_오류다(self):
        fake = HFT.FakeClient()                                                         # 준비 코드를 돌리지 않는 서버
        out = rc.run_remote_job(fake, notebook=_nb("print(1)", "boom()"), background=True, sleep=lambda s: None, log=lambda s: None)
        self.assertFalse(out["ok"])
        self.assertIn("코드 셀 1: 백그라운드 실행 시작 표시를 받지 못했다", out["error"])
        self.assertEqual(out["cleanup"], "deleted")

    def test_build_client는_밝힐_때만_백그라운드고_직접_만든_클라이언트는_동기다(self):
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            self.assertIs(rc.build_client(url="http://127.0.0.1:9/mcp").background_cells, False)       # 원격 실행 기본은 동기
            self.assertIs(rc.build_client(url="http://127.0.0.1:9/mcp", background=True).background_cells, True)
        self.assertFalse(getattr(rc.ColabMcpClient("x" * 20, url="http://127.0.0.1:9/mcp"), "background_cells", False))
        out = rc.run_remote_job(self.client, notebook=_nb("print(1)"), sleep=lambda s: None, log=lambda s: None)
        self.assertEqual(self.client.kinds(), ["sync"])
        self.assertTrue(out["ok"])
        self.client.background_cells = True
        rc.run_remote_job(self.client, notebook=_nb("print(2)"), sleep=lambda s: None, log=lambda s: None, poll_every=0)
        self.assertEqual(self.client.kinds()[1], "start")

    def test_바깥_await_셀도_백그라운드로_돈다(self):
        out = self.run_job(code="import asyncio\nawait asyncio.sleep(0)\nprint('기다림')")
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][0]), "기다림\n")

    def test_문법이_틀린_셀_시작은_셀_오류로_알린다(self):
        out = self.run_job(_nb("%matplotlib inline\nx = 1"))        # 코랩 전용 줄은 커널 변환기가 없으면 컴파일에서 걸린다
        self.assertFalse(out["ok"])
        self.assertIn("코드 셀 1 실행 오류: SyntaxError", out["error"])
        self.assertEqual(self.client.kinds(), ["start"])


# ── 11. 3차 교차 검수 지적 회귀 시험(GPT 6.2 P1 16건 · 핵심 P2) ─────────

class 인증3차(Base):
    """GA1 · GB1 · CB2 · GB2 · GB3 · GB4 · CB3 · GB5 · GB12."""

    def test_GA1_공용과_같은_프로젝트면_전용_이름이어도_공용이다(self):
        self.write_client(oauth.SHARED_CLIENT, CLIENT_ID_A, folder=self.secure)          # 이 PC의 업무 백업 공용 파일
        same_proj = self.write_client(oauth.DEDICATED_CLIENT, CLIENT_ID_B)               # client_id는 다르지만 같은 프로젝트
        own_dir = self.dir / "own"
        own_dir.mkdir()
        own = self.write_client(oauth.DEDICATED_CLIENT, CLIENT_ID_B, folder=own_dir, project=OWN_PROJECT)
        self.assertTrue(oauth.find_client_path(same_proj)[1])
        self.assertTrue(oauth.load_client_config(same_proj).shared_client)
        self.assertFalse(oauth.load_client_config(own).shared_client)                    # 프로젝트까지 다르면 전용
        self.save(client=same_proj)                                                      # 같은 프로젝트 토큰은 원격 폐기를 막는다
        sent = []
        with self.assertRaises(c.SafetyError):
            oauth.logout(token_path=self.token_path, revoke_remote=True, transport=lambda *a: sent.append(a) or (200, b"{}"))
        self.assertEqual(sent, [])
        self.assertTrue(self.token_path.exists())
        rec = {"shared_client": False, "project_id": "synk-test-proj"}                     # 기록에 적힌 프로젝트로도 본다
        self.assertTrue(oauth._is_shared_client(None, None, existing_rec=rec))
        self.assertFalse(oauth._is_shared_client(None, None, existing_rec={**rec, "project_id": OWN_PROJECT}))

    def test_GB1_build_client는_밝힌_계정이_환경변수보다_먼저고_토큰파일과_함께_받지_않는다(self):
        make_account("acc1", self.client_a, sub="p1")
        make_account("acc2", self.client_a, sub="p2")
        env = "env" + "E" * 20
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": env}):
            cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"), account="acc2")
            self.assertEqual(cl.token.header(), f"Bearer {ACC_TOKENS['acc2']}")
            self.assertIsNotNone(cl.token_provider)
            cl = rc.build_client(transport=lambda *a: (200, {}, b"{}"))                  # 밝히지 않으면 예전처럼 환경변수
            self.assertEqual(cl.token.header(), f"Bearer {env}")
            tok = self.dir / "tok.txt"
            tok.write_text("file" + "F" * 20, encoding="utf-8")
            with self.assertRaises(c.ColabError) as e:
                rc.build_client(token_file=tok, account="acc1")
            self.assertIn("--계정과 --토큰파일은 함께 쓸 수 없다", str(e.exception))
            self.assertFalse(oauth.token_status(account="acc1")["env_shadowed"])         # 밝힌 계정은 환경변수에 가려지지 않는다
            self.assertTrue(oauth.token_status()["env_shadowed"])

    def test_GB2_실행_도중_같은_별명에_다른_구글_계정이_로그인돼도_원래_토큰으로_끝낸다(self):
        make_account("acc1", self.client_a, sub="person-1")
        log, bad = [], set()
        cl = rc.build_client(transport=mcp_transport(bad, log), account="acc1")
        self.assertEqual(cl._bound_subject, sha("person-1"))
        make_account("acc1", self.client_a, access=ACCESS_2, sub="person-2", register=False)      # 다른 사람이 같은 별명으로 로그인
        cl.rpc("tools/list", {})
        self.assertEqual(log[-1][0], ACC_TOKENS["acc1"])                                 # 새 계정 토큰으로 갈아타지 않았다
        self.assertEqual(cl.token.header(), f"Bearer {ACC_TOKENS['acc1']}")
        make_account("acc1", self.client_a, access=ACCESS_1, sub="person-1", register=False)      # 같은 사람의 재로그인은 받는다
        cl.rpc("tools/list", {})
        self.assertEqual(log[-1][0], ACCESS_1)
        make_account("acc1", self.client_a, access=ACCESS_2, sub="person-2", register=False)
        bad.add(ACCESS_1)                                                                 # 원래 토큰이 만료돼 강제 갱신하면 다른 계정 토큰이 온다
        with self.assertRaises(rc.RemoteError) as e:
            cl.rpc("tools/list", {})
        self.assertEqual(e.exception.code, 401)
        self.assertIn("다른 구글 계정이 다시 로그인", str(e.exception))
        self.assertNotIn(ACCESS_2, [a for a, _, _ in log])                               # 다른 계정 토큰은 한 번도 보내지 않았다

    def test_GB2_주체를_모르는_토큰은_예전처럼_새_토큰을_쓴다(self):
        prov, log = Provider(), []
        cl = rc.ColabMcpClient(token_provider=prov, transport=mcp_transport({ACCESS_1}, log))
        self.assertIsNone(cl._bound_subject)
        cl.rpc("tools/list", {})
        self.assertEqual([a for a, _, _ in log], [ACCESS_1, ACCESS_2])

    def test_GB3_같은_구글_계정_검사와_저장과_풀_올리기는_풀_잠금_안에서_한다(self):
        with patch.object(oauth, "LOCK_WAIT_SEC", 0.2), oauth.PidFileLock(c.state_dir() / oauth.POOL_LOCK_FILE, wait=0):
            with self.assertRaises(c.ColabError) as e:                                   # 다른 로그인이 풀 잠금을 쥐고 있다
                self.login(FakeToken(granted_oidc("person-x", access=ACC_TOKENS["acc2"])), account="acc2")
        self.assertIn("계정 풀을 고치고 있어", str(e.exception))
        self.assertFalse((c.state_dir() / "oauth_accounts" / "acc2.json").exists())     # 검사 전에 저장하지 않았다
        order = []
        real_lock, real_tok = oauth._pool_lock, oauth._token_lock

        class Spy:
            def __init__(self, name, inner):
                self.name, self.inner = name, inner

            def __enter__(self):
                order.append(("in", self.name))
                return self.inner.__enter__()

            def __exit__(self, *a):
                order.append(("out", self.name))
                return self.inner.__exit__(*a)
        with patch.object(oauth, "_pool_lock", lambda: Spy("pool", real_lock())), \
                patch.object(oauth, "_token_lock", lambda p: Spy("token", real_tok(p))):
            r = self.login(FakeToken(granted_oidc("person-x", access=ACC_TOKENS["acc2"])), account="acc2")
        self.assertTrue(r["verified"], r)
        self.assertEqual(order[:4], [("in", "pool"), ("in", "token"), ("out", "token"), ("out", "pool")])    # 잠금 순서: 풀 → 계정
        self.assertEqual(oauth.list_accounts(), ["acc2"])

    def test_GB4_대소문자만_다른_별명은_실제_파일_이름으로_맞춘다(self):
        make_account("paid", self.client_a, sub="p")
        make_account("free", self.client_a, sub="f")
        self.assertEqual(oauth._resolve_existing_alias("PAID"), "paid")
        self.assertEqual(oauth._resolve_existing_alias("newone"), "newone")
        self.assertIsNone(oauth._resolve_existing_alias(None))
        oauth.set_active_account("PAID")
        self.assertEqual(oauth._read_pool()["active"], "paid")
        oauth.mark_cooldown("Free", 7200, "RESOURCE_EXHAUSTED")
        self.assertEqual(list(oauth._read_pool()["cooldowns"]), ["free"])
        self.assertEqual(oauth.candidate_accounts("PAID"), ["paid"])
        self.assertEqual(oauth.token_status(account="PAID")["account"], "paid")
        self.assertEqual(oauth.load_or_refresh_token(account="PaId").header(), f"Bearer {ACCESS_1}")
        self.assertEqual(rc.build_client(transport=lambda *a: (200, {}, b"{}"), account="PAID").token.header(), f"Bearer {ACCESS_1}")
        out = oauth.logout(account="PAID")
        self.assertEqual((out["removed"], out["account"]), (True, "paid"))
        self.assertNotIn("paid", oauth._read_pool()["order"])
        self.assertEqual(oauth.list_accounts(), ["free"])

    def test_GB5_느린_로그인은_그사이_저장된_다른_로그인의_저장본을_덮지_않는다(self):
        other = {"ok": True, "currentBalance": 0.0, "balanceKnown": False, "eligibleGpus": ["T4"], "ineligibleGpus": [],
                 "paidUnlocked": False, "tier": "SUBSCRIPTION_TIER_FREE", "source": "mcp"}

        class Slow(FakeMcp):
            def subscription_info(inner):
                # 이 로그인이 구독을 묻는 사이 다른 창에서 같은 별명으로 다른 구글 계정이 로그인을 끝냈다
                make_account("acc1", self.client_a, access=ACCESS_2, sub="person-b", register=False)
                oauth.save_account_snapshot(other, "acc1")
                return {**FakeMcp.subscription_info(inner), "tier": "SUBSCRIPTION_TIER_PRO"}
        r = self.login(FakeToken(granted_oidc("person-a", access=ACC_TOKENS["acc1"])), factory=lambda p: Slow(p), account="acc1")
        self.assertTrue(r["verified"], r)
        self.assertTrue(r.get("snapshot_skipped"))
        self.assertNotIn("snapshot", r)
        saved = c.read_json(c.state_dir() / "ccu_snapshot_acc1.json")
        self.assertEqual({k: saved[k] for k in other}, other)                            # 나중 로그인의 저장본 그대로
        r = self.login(FakeToken(granted_oidc("person-c", access=ACC_TOKENS["acc1"])),             # 끼어든 로그인이 없으면 적는다
                       factory=lambda p: FakeMcp(p, tier="SUBSCRIPTION_TIER_PRO"), account="acc1")
        self.assertIn("snapshot", r)
        saved = c.read_json(c.state_dir() / "ccu_snapshot_acc1.json")
        self.assertEqual((saved["tier"], saved["paidUnlocked"]), ("SUBSCRIPTION_TIER_PRO", True))

    def test_GB12_401_갱신_뒤_다시_보낼_때는_남은_시간만_준다(self):
        now, timeouts = [1000.0], []

        def fake_mono():
            return now[0]

        class SlowRefresh:
            def __call__(self, force_refresh=False):
                if force_refresh:
                    now[0] += 10                                                          # 갱신에 10초가 걸렸다
                    return rc.AccessToken(ACCESS_2)
                return rc.AccessToken(ACCESS_1)
        log = []
        inner = mcp_transport({ACCESS_1}, log)

        def t(url, headers, body, timeout):
            timeouts.append(timeout)
            return inner(url, headers, body, timeout)
        cl = rc.ColabMcpClient(token_provider=SlowRefresh(), transport=t)
        with patch.object(rc.time, "monotonic", fake_mono):
            cl.rpc("tools/list", {}, timeout=60)
            self.assertEqual(timeouts, [60, 50])
            cl.token = rc.AccessToken(ACCESS_1)
            timeouts.clear()
            log.clear()
            with self.assertRaises(rc.RemoteError) as e:
                cl.rpc("tools/list", {}, timeout=5)                                      # 갱신만으로 마감을 넘겼다
        self.assertEqual((e.exception.code, timeouts, len(log)), ("TIMEOUT", [5], 1))


class 노트북치환3차(Base):
    """GB6."""

    def nb_with(self, old, new):
        nb = json.loads((nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes().decode("utf-8"))
        cell = next(x for x in nb["cells"] if "runner" in x["metadata"]["tags"])
        src = "".join(cell["source"])
        self.assertIn(old, src)
        cell["source"] = src.replace(old, new, 1).splitlines(keepends=True)
        return nb

    def test_변형_식은_반쪽만_바꾸지_않는다(self):
        ids = ["qa_20261205_101010_0123abcd"]
        for old, new, kw, name in (("ONLY_JOB_IDS = []", "ONLY_JOB_IDS = [] + EXTRA_IDS", {"only_job_ids": ids}, "ONLY_JOB_IDS"),
                                   ("ALLOW_RERUN = False", "ALLOW_RERUN = False or FORCE", {"allow_rerun": True}, "ALLOW_RERUN")):
            with self.subTest(name):
                nb = self.nb_with(old, new)
                with self.assertRaises(c.ColabError) as e:
                    nbs.adapt_notebook_dict(nb, **kw)
                self.assertIn(name, str(e.exception))
                loose = nbs.adapt_notebook_dict(nb, strict=False, **kw)
                src = "".join(next(x for x in loose["cells"] if "runner" in x["metadata"]["tags"])["source"])
                self.assertIn(new, src)                                                   # 바꾸지 않고 그대로 둔다
        nb = self.nb_with("ALLOW_RERUN = False", "ALLOW_RERUN = False\t")                 # 끝 공백과 주석만 있는 줄은 바꾼다
        src = "".join(next(x for x in nbs.adapt_notebook_dict(nb, allow_rerun=True)["cells"]
                           if "runner" in x["metadata"]["tags"])["source"])
        self.assertRegex(src, r"(?m)^ALLOW_RERUN = True\t")


class 백그라운드3차(unittest.TestCase):
    """GB7 · CB1 · GB10 · GB11 · GB13 · CA1 · GA4 · GA6."""
    setUp, gate, run_job, text = 백그라운드_셀.setUp, 백그라운드_셀.gate, 백그라운드_셀.run_job, 백그라운드_셀.text

    def test_GB7_시작_표시는_셀_스레드를_띄우기_전에_낸다(self):
        seen, real = [], threading.Thread.start

        def start(th):
            if th.name.startswith("synk-cell-"):
                seen.append("".join(self.client.out.cur or []))                          # 스레드를 띄우는 순간 이미 나간 출력
            return real(th)
        src = "import contextlib, io\nwith contextlib.redirect_stdout(io.StringIO()):\n    pass\nprint('뒤')"
        with patch.object(threading.Thread, "start", start):
            out = self.run_job(_nb(src))
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(len(seen), 1)
        self.assertIn(rc.BG_MARK + '{"started": ', seen[0])
        self.assertEqual(self.text(out["results"][0]), "뒤\n")

    def test_CA1_GA4_시작_응답을_잃어도_같은_실행번호로_다시_물어_한_번만_돈다(self):
        client = self.client
        real = client.execute_code
        lost = []

        def flaky(code, session=None, execution_id=None, timeout=None):
            res = real(code, session=session, execution_id=execution_id, timeout=timeout)
            if "_SYNK_BG['start']" in code and not lost:
                lost.append(execution_id)                                                 # 커널은 돌렸지만 답이 끊겼다
                raise rc.RemoteError("요청 실패(TimeoutError): DEADLINE_EXCEEDED", retryable=True)
            return res
        client.execute_code = flaky
        out = self.run_job(_nb("print('한 번')"))
        self.assertTrue(out["ok"], out["error"])
        starts = [c for c in client.calls if c[0] == "start"]
        self.assertEqual([c[2] for c in starts], lost * 2)                                # 같은 실행 번호로 다시 물었다
        self.assertEqual(len(client.ns["_SYNK_BG"]["jobs"]), 1)                           # 셀은 한 번만 떴다
        self.assertEqual(self.text(out["results"][0]), "한 번\n")

    def test_GB10_유니코드_줄_구분자가_표시_JSON을_자르지_않는다(self):
        out = self.run_job(_nb("print('가\\u2028나\\u2029다\\x85라')"))
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][0]), "가 나 다\x85라\n")
        raw = rc.BG_MARK + json.dumps({"key": "k", "chunks": ["a b"]}, ensure_ascii=False)        # 옛 꼴 답도 읽는다
        self.assertEqual(list(rc._bg_marks({"text": raw + "\r\n뒤"})), [{"key": "k", "chunks": ["a b"]}])
        self.assertNotIn("ensure_ascii=False", rc._BG_SETUP)                             # 커널이 내는 표시 JSON은 ASCII만 쓴다

    def test_GB11_마감_직전에는_짧게_쉬고_마지막으로_한_번_더_묻는다(self):
        self.assertEqual(rc._poll_gap(30, 100), 30)
        self.assertEqual(rc._poll_gap(30, 10), 5)
        self.assertEqual(rc._poll_gap(30, 0.6), 0.3)
        self.assertEqual((rc._poll_gap(30, 0.4), rc._poll_gap(30, 0.4, final=True)), (0, 0.4))
        fin = self.gate("fin")
        now = [0.0]

        def sleep(s):
            now[0] += s
            if now[0] >= 93 and not fin.is_set():                                         # 셀이 마감 7초 전에 끝난다
                fin.set()
                for th in threading.enumerate():
                    if th.name.startswith("synk-cell-"):
                        th.join(5)
        out = self.run_job(_nb("fin.wait(30)\nprint('막판')"), timeout=100, clock=lambda: now[0], poll_every=30, sleep=sleep)
        self.assertTrue(out["ok"], out["error"])                                          # 예전에는 10초를 통째로 자다 TIMEOUT이었다
        self.assertEqual(self.text(out["results"][0]), "막판\n")
        self.assertLess(now[0], 100)

    def test_GB13_한_조각이_한도보다_커도_폴링_답은_한도를_넘지_않는다(self):
        sizes, real = [], self.client.execute_code

        def spy(code, **kw):
            res = real(code, **kw)
            if "_SYNK_BG['poll']" in code:
                sizes.extend(sum(len(x) for x in m.get("chunks") or []) for m in rc._bg_marks(res) if "chunks" in m)
            return res
        self.client.execute_code = spy
        out = self.run_job(_nb("print('x' * 200001)"))
        self.assertTrue(out["ok"], out["error"])
        self.assertEqual(self.text(out["results"][0]), "x" * 200001 + "\n")
        self.assertTrue(sizes and max(sizes) <= rc.BG_CHUNK_LIMIT, sizes)
        self.assertIn(rc.BG_CHUNK_LIMIT, sizes)                                            # 20만 1자 조각은 20만 자와 나머지로 나뉘었다
        with patch.object(rc, "BG_CHUNK_LIMIT", 7):                                       # 아주 작은 한도에서도 순서와 내용이 그대로다
            sizes.clear()
            out = self.run_job(_nb("print('가나다라마바사아자차카타파하' * 3)"))
        self.assertEqual(self.text(out["results"][0]), "가나다라마바사아자차카타파하" * 3 + "\n")
        self.assertTrue(max(sizes) <= 7, sizes)


class 자동실행3차(자동실행틀):
    """GA2 · GC1 · GC2 · CC1 · GC3 · GC4 · GC5 · GC6 · GC7 · CC2 · GB8 · GB9 · CB4."""
    accounts, autorun_pool, usage = 다중계정자동실행.accounts, 다중계정자동실행.autorun_pool, 다중계정자동실행.usage

    def setUp(self):
        super().setUp()
        self.client_json = self.dir / "client.json"
        self.client_json.write_text(json.dumps({"installed": {"client_id": CLIENT_ID_A, "client_secret": CLIENT_SECRET}}), encoding="utf-8")

    def test_GB8_자동실행만_백그라운드를_켠다(self):
        self.prep("a.mp4")
        seen = []

        def build(*a, **k):
            seen.append(k.get("background"))
            return AutoClient(self.finisher())
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN}), patch.object(cli.remote_client, "build_client", build):
            code, out, err = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID, "--json")
        self.assertEqual((code, seen), (0, [True]), err + out)

    def test_GB9_원격_실행은_기본_동기이고_백그라운드는_밝힐_때만(self):
        py = self.dir / "job.py"
        py.write_text("print(1)\n", encoding="utf-8")
        seen = []

        def build(*a, **k):
            seen.append(k.get("background"))
            return AutoClient()
        ok = {"ok": True, "cleanup": "deleted", "runtime_id": "rt1", "warnings": [], "code_sent": True, "results": [], "error": None}
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}), \
                patch.object(cli.remote_client, "build_client", build), \
                patch.object(cli.remote_client, "run_remote_job", lambda *a, **k: ok):
            for extra in ((), ("--백그라운드",)):
                code, out, err = self.run_cli("원격", "실행", py, "--공개안전확인", *extra)
                self.assertEqual(code, 0, err + out)
        self.assertEqual(seen, [False, True])

    def test_GC1_코드를_보내지_못한_실패는_남의_결과를_회수하지_않는다(self):
        a = self.prep("a.mp4")
        outer = self

        class Refused(AutoClient):
            def create_runtime(self, accelerator, request_id, timeout=None):
                outer.finish_remote(outer.prepared[a], {"qa_report.json": json.dumps({"job": "남의 PC"})})   # 다른 PC가 끝냈다
                raise rc.RemoteError("create_runtime: HTTP 400: bad request", code=400)
        code, out, err = self.autorun("--회수", client=Refused())
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertFalse(r["remote"]["code_sent"])
        self.assertNotIn("recovered", r)
        self.assertFalse((c.state_dir() / "recovered" / a).exists())

    def test_GC4_부분_완료도_산출물은_받고_끝_코드는_1이다(self):
        a = self.prep("a.mp4")
        client = AutoClient(lambda code: self.finish_remote(self.prepared[a], {"qa_report.json": json.dumps({"job": a})}, status="partial"))
        code, out, err = self.autorun("--회수", client=client)
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertFalse(r["ok"])
        self.assertEqual([(x["job_id"], x["job_status"]) for x in r["recovered"]], [(a, "partial")])
        self.assertEqual([(m["job_id"], m["status"]) for m in r["incomplete"]], [(a, "partial")])
        self.assertIn("부분 완료", r["incomplete"][0]["reason"])
        self.assertTrue((c.state_dir() / "recovered" / a / "qa_report.json").is_file())

    def test_GC2_CC1_계정을_밝히면_환경변수가_있어도_그_계정이다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            code, out, err, built = self.autorun_pool("--계정", "ACC2", clients={"acc2": AutoClient(self.finisher())})
            self.assertEqual((code, built), (0, ["acc2"]), err + out)
            self.assertEqual(json.loads(out)["account"], "acc2")
            tok = self.dir / "tok.txt"
            tok.write_text("file" + "F" * 20, encoding="utf-8")
            self.prep("b.mp4")
            code, out, err, built = self.autorun_pool("--계정", "acc1", "--토큰파일", tok)
        self.assertEqual((code, built), (1, []), err + out)
        self.assertIn("--계정과 --토큰파일은 함께 쓸 수 없다", err)

    def test_GC3_정적_토큰의_유료_GPU는_기본_저장본_잔액을_믿지_않는다(self):
        self.prep("a.mp4")
        c.save_ccu_snapshot({"ok": True, "currentBalance": 500.0, "eligibleGpus": ["T4", "A100"], "ineligibleGpus": [], "paidUnlocked": True})
        built = []
        with patch.dict(os.environ, {"SYNK_COLAB_ACCESS_TOKEN": "env" + "E" * 20}):
            code, out, err = self.autorun("--gpu", "A100", built=built)
            self.assertEqual((code, built), (2, []), err + out)
            self.assertIn("paid_locked", out)
            client = AutoClient(self.finisher())
            code, out, err = self.autorun("--gpu", "T4", client=client)                  # 무료 T4는 그대로 된다
        self.assertEqual(code, 0, err + out)
        self.assertIn(("create", "T4"), client.log)

    def test_GC5_긴_실행_도중_사람이_고른_활성_계정은_덮지_않는다(self):
        self.accounts("acc1", "acc2", "acc3")
        self.prep("a.mp4")
        fin = self.finisher()

        def pick(name):
            def on_runner(code):
                fin(code)
                oauth.set_active_account(name)                                           # 다른 터미널에서 원격 계정선택
            return on_runner
        code, out, err, built = self.autorun_pool(clients={"acc1": AutoClient(pick("acc2"))})
        self.assertEqual((code, built), (0, ["acc1"]), err + out)
        self.assertEqual(oauth._read_pool()["active"], "acc2")                           # 쓴 계정(acc1)으로 되돌리지 않았다

        class Exhausted(AutoClient):
            def create_runtime(self, accelerator, request_id, timeout=None):
                raise rc.RemoteError("create_runtime: RESOURCE_EXHAUSTED: GPU quota exceeded")
        self.prep("b.mp4")
        code, out, err, built = self.autorun_pool(clients={"acc2": Exhausted(), "acc3": AutoClient(pick("acc1"))})
        self.assertEqual((code, built), (0, ["acc2", "acc3"]), err + out)
        self.assertEqual(oauth._read_pool()["active"], "acc1")                           # 전환한 acc3이 사람의 선택을 덮지 않았다

    def test_GC6_일반_연결_오류면_계정을_넘기지_않고_바로_멈춘다(self):
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")
        built = []

        def build(*a, account=None, **k):
            built.append(account)
            raise c.ColabError("OAuth 요청 실패(URLError): 연결이 끊겼다")
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": HFT.FAKE_TOKEN}), patch.object(cli.remote_client, "build_client", build):
            code, out, err = self.run_cli("자동실행", "--공개안전확인", "--hf레포", REPO_ID, "--json")
        self.assertEqual((code, built), (1, ["acc1"]), err + out)
        self.assertIn("연결이 끊겼다", err)
        self.assertEqual(oauth._read_pool()["cooldowns"], {})

    def test_GC7_분명한_한도_문구만_한도로_본다(self):
        for text, want in (("HTTP 400: request size limit exceeded", None), ("payload limit", None), ("rt-14290 down", None),
                           ("HTTP 429: Too Many Requests", "quota"), ("Rate limit exceeded", "quota"), ("daily usage limit", "quota"),
                           ("quota exceeded", "quota"), ("status 429", "quota"), ("RESOURCE_EXHAUSTED", "quota"),
                           ("HTTP 401: UNAUTHENTICATED", "auth")):
            with self.subTest(text):
                self.assertEqual(cli._한도오류종류(text), want)
        self.accounts("acc1", "acc2")
        self.prep("a.mp4")

        class TooBig(AutoClient):
            def create_runtime(self, accelerator, request_id, timeout=None):
                raise rc.RemoteError("create_runtime: HTTP 400: request size limit exceeded", code=400)
        code, out, err, built = self.autorun_pool(clients={"acc1": TooBig()})
        self.assertEqual((code, built), (1, ["acc1"]), err + out)
        self.assertEqual([t["result"] for t in json.loads(out)["tried_accounts"]], ["failed"])
        self.assertEqual(oauth._read_pool()["cooldowns"], {})

    def test_CC2_회수_중_어떤_예외든_결과에_남기고_사용기록은_한_번_남긴다(self):
        a = self.prep("a.mp4")

        def locked(*args, **kw):
            raise PermissionError("파일이 잠겨 있다")
        with patch.object(cli.job_specs, "recover", locked):
            code, out, err = self.autorun("--회수", client=AutoClient(self.finisher()))
        self.assertEqual(code, 1, err + out)
        r = json.loads(out)
        self.assertEqual(r["recover_errors"][0]["job_id"], a)
        self.assertIn("PermissionError", r["recover_errors"][0]["error"])
        auto = [u for u in self.usage() if u["kind"] == "자동실행"]
        self.assertEqual((len(auto), auto[-1]["ok"]), (1, False))
        self.prep("b.mp4")

        def stop(*args, **kw):
            raise KeyboardInterrupt
        with patch.object(cli.job_specs, "recover", stop), self.assertRaises(KeyboardInterrupt):
            self.autorun("--회수", client=AutoClient(self.finisher()))
        auto = [u for u in self.usage() if u["kind"] == "자동실행"]
        self.assertEqual((len(auto), auto[-1]["ok"]), (2, False))                       # 멈춰도 실패로 한 번 남겼다
        self.assertTrue(lock_free(c.state_dir() / "autorun.lock"))

    def test_GA2_GA8_안내서가_부분_완료_회수와_별명_규칙을_적는다(self):
        doc = (REPO / "docs" / "코랩_자동화_가이드.md").read_text(encoding="utf-8")
        self.assertIn("일부 단계만 끝난(`partial`) 작업에 산출물이 있으면", doc)
        self.assertIn("끝 코드 1로 알려 드립니다", doc)
        for word in ("점(`.`)", "밑줄(`_`)", "붙임표(`-`)", "`con`", "`nul`", "공백, 슬래시"):
            self.assertIn(word, doc)


if __name__ == "__main__":
    unittest.main()
