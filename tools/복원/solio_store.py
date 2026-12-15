"""Append-only Solio work snapshots. Only authenticated success records are restorable."""
from __future__ import annotations
from contextlib import contextmanager, nullcontext
import hashlib
import hmac
import json
import os
from pathlib import Path, PureWindowsPath
import re
import secrets
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
import time

from solio_work import HIDDEN, safe_path, select, linked

ID = re.compile("[0-9a-f]{64}")
BASE = Path(__file__).resolve().parent
RESTIC = Path(os.environ.get("ProgramFiles", "")) / "SYNK 업무 백업/resources/restic.exe"


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()


def atomic(path, data):
    tmp = path.with_name(path.name + "." + secrets.token_hex(6) + ".part")
    with tmp.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)


@contextmanager
def scratch_space(state, prefix, previous=None):
    """Caller holds that job's lock. Only reclaim our marked, private workspaces."""
    if prefix not in ("capture", "drill"):
        raise ValueError("BAD_JOB")
    safe_path(state)
    root = state.resolve(strict=True)
    tag = ".solio-temporary"
    def reclaim(old):
        safe_path(old)
        marker = old / tag
        if not marker.exists() or safe_path(marker).read_bytes() != old.name.encode():
            return
        if old.resolve(strict=True).parent != root or any(linked(p.lstat()) for p in old.rglob("*")):
            raise ValueError("UNSAFE_SCRATCH")
        shutil.rmtree(old)
    for old in root.glob(prefix + "-*"):
        if re.fullmatch(prefix + "-[a-z0-9_]{8}", old.name):
            reclaim(old)
    if previous:
        # Only the name is reused. Never adopt an existing directory.
        if prefix != "capture" or not re.fullmatch("capture-[a-z0-9_]{8}", previous):
            raise ValueError("UNSAFE_SCRATCH")
        tmp = root / previous
        tmp.mkdir(mode=0o700)
        safe_path(tmp)
        (tmp / tag).write_bytes(tmp.name.encode())
        try:
            yield tmp
        finally:
            reclaim(tmp)
        return
    with tempfile.TemporaryDirectory(dir=root, prefix=prefix + "-") as name:
        tmp = safe_path(Path(name))
        if tmp.resolve(strict=True).parent != root:
            raise ValueError("UNSAFE_SCRATCH")
        (tmp / tag).write_bytes(tmp.name.encode())
        yield tmp


def dpapi(data, decrypt=False):
    """The key goes via private stdin, never via arguments or the console."""
    op = "Unprotect" if decrypt else "Protect"
    script = ("$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;"
              "$v=[Convert]::FromBase64String([Console]::ReadLine());"
              "[Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::"
              + op + "($v,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))")
    import base64
    exe = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    r = subprocess.run([exe, "-NoProfile", "-NonInteractive", "-Command", script],
                       input=base64.b64encode(data) + b"\n", capture_output=True,
                       creationflags=HIDDEN, timeout=30, check=True)
    return base64.b64decode(r.stdout, validate=True)


def key_id(keys):
    from base64 import b64decode
    body = "".join(x for x in safe_path(keys / "공개키.pem").read_text("ascii").splitlines()
                   if not x.startswith("-----"))
    return hashlib.sha256(b64decode(body, validate=True)).hexdigest()[:16]


def portable_key(box):
    with tempfile.TemporaryDirectory(prefix="solio-key-") as tmp:
        out = Path(tmp) / "recovery"
        keys = Path.home() / ".synk-backup-key"
        kid = safe_path(box / "key-id").read_text("ascii")
        if not re.fullmatch("[0-9a-f]{16}", kid):
            raise ValueError("BAD_KEY_ID")
        locked = keys / ("비밀키_잠금-" + kid + ".json")
        if not locked.is_file():
            locked = keys / "비밀키_잠금.json"
        (Path(tmp) / "비밀키_잠금.json").write_bytes(safe_path(locked).read_bytes())
        subprocess.run(["node", BASE / "암호.js", "풀기", box / "recovery.enc", out],
                       env={**os.environ, "SYNK_BACKUP_KEY_DIR": tmp}, check=True)
        return out.read_bytes()


def setup(box, state, keys, exe=RESTIC):
    safe_path(box.parent)
    safe_path(state)
    local = state / "device.dpapi"
    if local.exists() or box.exists():
        raise FileExistsError("EXISTING_VAULT")
    locked = safe_path(keys / "비밀키_잠금.json").read_bytes()
    if json.loads(locked).get("format") != "SYNK-KEY-1":
        raise ValueError("INVALID_LOCKED_KEY")
    safe_path(keys / "공개키.pem")
    password = secrets.token_hex(32).encode()
    protected = dpapi(password)
    if dpapi(protected, True) != password:
        raise ValueError("DPAPI")
    with tempfile.TemporaryDirectory(dir=state, prefix="init-") as name:
        scratch = Path(name)
        subprocess.run(["node", BASE / "암호흐름.cjs", scratch / "recovery.enc", "solio",
                        "--공개키", keys / "공개키.pem"], input=password, check=True, timeout=90,
                       creationflags=HIDDEN, capture_output=True)
        (scratch / "key-id").write_text(key_id(keys), encoding="ascii")
        Store(scratch, password, exe).run("init")
        (scratch / "rounds").mkdir()
        # All first-run setup happens before publication. Never reset an existing repository.
        with local.open("xb") as f:
            f.write(protected)
        try:
            scratch.rename(box)
        except OSError:
            local.unlink()
            raise
    return password


def restic_path(p):
    path = p.as_posix()
    return "/" + path[0] + path[2:] if p.drive else path


def safe_member(name):
    parts = name.rstrip("/").split("/")
    if (not parts or any(not x or x in (".", "..") or x[-1] in " ."
                         or re.search(r'[\\:<>"|?*\x00-\x1f]', x)
                         or (os.path.isreserved(x) if hasattr(os.path, "isreserved") else PureWindowsPath(x).is_reserved()) for x in parts)):
        raise ValueError("UNSAFE_ARCHIVE_PATH")
    return Path(*parts)


def extract(stream, output):
    count = 0
    with tarfile.open(fileobj=stream, mode="r|*") as tar:
        for item in tar:
            rel = safe_member(item.name)
            if item.isdir():
                continue
            if not item.isreg() or item.linkname:
                raise ValueError("LINK_IN_ARCHIVE")
            target = output / rel
            target.parent.mkdir(exist_ok=True, parents=True)
            safe_path(target.parent)
            with tar.extractfile(item) as src, target.open("xb") as dest:
                shutil.copyfileobj(src, dest, 1024 * 1024)
                if dest.tell() != item.size:
                    raise ValueError("SHORT_FILE")
            count += 1
    # The restic process must terminate successfully as well as emit a complete tar.
    while stream.read(65536):
        pass
    return count


class Store:
    def __init__(self, box, password, exe=RESTIC):
        if not ID.fullmatch(password.decode("ascii")):
            raise ValueError("BAD_KEY")
        self.box = safe_path(box)
        if (box / "repository").exists():
            safe_path(box / "repository")
        self.password = password
        self.exe = exe

    def start(self, *args, stream=False, data=None):
        env = {k: v for k, v in os.environ.items() if not k.upper().startswith("RESTIC_")}
        env.update(RESTIC_PASSWORD=self.password.decode(), GOMAXPROCS="4", GOMEMLIMIT="768MiB")
        cmd = [self.exe, "-r", self.box / "repository", "--no-lock", "--no-cache", *args]
        opts = dict(env=env, creationflags=HIDDEN, stdout=subprocess.PIPE)
        if stream:
            return subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **opts)
        proc = subprocess.run(cmd, input=data, stderr=subprocess.PIPE, timeout=1800, **opts)
        if proc.returncode:
            err = RuntimeError("RESTIC_" + args[0].upper() + "_" + str(proc.returncode))
            if args[0] == "backup":
                err.private = proc.stderr[-8192:]
            raise err
        return proc.stdout

    def run(self, *args, data=None):
        return self.start(*args, data=data)

    def record(self, sid, count):
        if not ID.fullmatch(sid) or count < 1:
            raise ValueError("BAD_RESULT")
        row = {"snapshot": sid, "files": count, "time": time.time_ns()}
        row["mac"] = hmac.digest(self.password, canonical(row), "sha256").hex()
        atomic(self.box / "rounds" / (sid + ".json"), canonical(row))
        return row

    def rounds(self, tolerate_damage=False):
        rows = []
        damaged = 0
        for p in safe_path(self.box / "rounds").glob("*.json"):
            try:
                row = json.loads(safe_path(p).read_bytes())
                sig = row.pop("mac")
                if not (ID.fullmatch(p.stem) and row["snapshot"] == p.stem and
                        hmac.compare_digest(hmac.digest(self.password, canonical(row), "sha256").hex(), sig)):
                    raise ValueError("INVALID_RECORD")
                rows.append(row)
            except (ValueError, TypeError, KeyError, AttributeError, OSError):
                if not tolerate_damage:
                    raise ValueError("INVALID_RECORD") from None
                damaged += 1
        if damaged:
            print("손상됐거나 열 수 없는 완료 기록", damaged, "개를 제외했습니다.")
            if not rows:
                raise ValueError("INVALID_RECORD")
        return sorted(rows, key=lambda row: row["time"], reverse=True)

    def restore(self, row, parent):
        safe_path(parent)
        result = Path(tempfile.mkdtemp(dir=parent, prefix="Solio-"))
        if safe_path(result).resolve(strict=True).parent != parent.resolve(strict=True):
            raise ValueError("UNSAFE_TARGET")
        # A partial extraction cannot be confused with a successful result.
        try:
            with tempfile.TemporaryDirectory(dir=result, prefix="incomplete-") as tmp:
                pending = safe_path(Path(tmp))
                if pending.resolve(strict=True).parent != result.resolve(strict=True):
                    raise ValueError("UNSAFE_TARGET")
                with self.start("dump", row["snapshot"], "/", stream=True) as proc:
                    try:
                        files = extract(proc.stdout, pending)
                    except BaseException:
                        proc.kill()
                        raise
                    if proc.wait(timeout=120) or files != row["files"]:
                        raise RuntimeError("RESTORE_INCOMPLETE")
                ready = result / "작업 파일"
                pending.rename(ready)
                return ready
        except BaseException:
            if not any(result.iterdir()):
                result.rmdir()
            raise

    def save(self, paths, manifest, drill=None, *, plan=None):
        if plan:
            plan.before_save(paths, manifest.parent)
        raw = b"".join(p.as_posix().encode("utf-8") + b"\0" for p in paths)
        parent = ["--parent", plan.parent] if plan and plan.parent else []
        result = self.run("backup", *parent, "--json", "--files-from-raw", "-", "--group-by", "host",
                          "--host", "solio", "--read-concurrency", "4", "--pack-size", "32", "--exclude-cloud-files", data=raw)
        info = json.loads(result.splitlines()[-1])
        sid = info["snapshot_id"]
        if not ID.fullmatch(sid) or info["total_files_processed"] != len(paths):
            raise RuntimeError("PARTIAL")
        if self.run("dump", sid, restic_path(manifest)) != manifest.read_bytes():
            raise RuntimeError("SAMPLE_MISMATCH")
        if plan:
            plan.verify(self, sid, manifest.parent, restic_path(manifest.parent))
        if drill:
            self.restore({"snapshot": sid, "files": len(paths)}, drill)
        return self.record(sid, len(paths))

    def capture(self, home, state, drill=False):
        # solio_resume already retries once on the same Store. Keep only a
        # short error code for that receipt, never paths or database names.
        retry = getattr(self, "_retry", None)
        self._retry = None
        try:
            result = self._capture(home, state, drill, retry)
        except (OSError, RuntimeError, sqlite3.Error, subprocess.TimeoutExpired) as exc:
            self._retry = str(exc) if re.fullmatch("[A-Z_0-9]{2,60}", str(exc)) else type(exc).__name__
            raise
        if retry:
            result["retryAfter"] = retry
        return result

    def _capture(self, home, state, drill, retry):
        if shutil.disk_usage(state).free < (20 << 30):
            raise RuntimeError("LOW_SPACE")
        plan = None
        # A moving Git ref does not invalidate verified DB chunks. Re-read
        # each SQLite view on retry. For a reuse failure take a fresh copy.
        if os.name == "nt" and retry in (None, "GIT_MOVED"):
            from solio_incremental import DatabasePlan
            plan = DatabasePlan(self, state)
        with scratch_space(state, "capture", plan.stage if plan else None) as stage:
            with plan or nullcontext():
                files, info, manifest = select(home, stage, plan=plan)
                if shutil.disk_usage(state).free < (15 << 30) + (sum(p.stat().st_size for p in files) if drill else 0):
                    raise RuntimeError("LOW_SPACE")
                row = self.save(files, manifest, stage if drill else None, plan=plan)
        result = {"time": row["time"], "files": row["files"], "counts": info["counts"],
                  "filtered": info["filtered"], "excludedFiles": info["excludedFiles"],
                  "older": info["older"], "drill": drill}
        if plan:
            try:
                atomic(plan.path, plan.hints)
            except OSError:
                pass  # Disposable. A stale hint cannot match the latest signed round.
            result["databases"] = plan.report()
        elif retry and os.name == "nt":
            # A clock rollback can leave the previous round first by timestamp.
            # Invalidate its hints only after the fresh retry has completed.
            try:
                atomic(safe_path(state / "sqlite-hints.json"), b"")
            except (OSError, ValueError):
                pass
        return result
