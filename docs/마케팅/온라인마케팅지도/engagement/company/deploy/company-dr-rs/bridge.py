"""Shared launcher. No PATH search, inherited credentials or retry after a native rejection."""
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import stat
import subprocess
import sys
import tempfile
import time

SYSTEM = Path('/opt/synk/company-dr')
HERE = Path(__file__).resolve().parent
WINDOWS = os.name == 'nt'


def roots():
    override = os.environ.get('SYNK_COMPANY_DR_HOME')
    if override:
        yield Path(override)
    if sys.platform == 'linux':
        yield SYSTEM
        if os.geteuid() != 0:
            yield Path.home() / '.local/share/synk/company-dr'
    if WINDOWS and os.environ.get('LOCALAPPDATA'):
        yield Path(os.environ['LOCALAPPDATA']) / 'SYNK/company-dr'
    yield HERE


def checked(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError
    if not WINDOWS and (info.st_uid not in (0, os.geteuid()) or info.st_mode & 0o022):
        raise ValueError
    return info


def read_pin(root, key):
    path = root / 'pins.json'
    if not os.path.lexists(path):
        return None
    checked(root, directory=True)
    checked(path)
    pins = json.loads(path.read_text(encoding='utf8'))
    targets = pins['targets']
    if pins['version'] != 1 or not isinstance(targets, dict):
        raise ValueError
    if key not in targets:
        return None
    pin = targets[key]
    if (not re.fullmatch('[a-f0-9]{64}', pin['sha256']) or type(pin['bytes']) is not int or pin['bytes'] <= 0
            or ('sourceSha256' in pin and not re.fullmatch('[a-f0-9]{64}', pin['sourceSha256']))):
        raise ValueError
    return pin


class Native:
    def __init__(self, path, pin, error):
        self.path, self.pin, self.error = path, pin, error

    @contextmanager
    def verified(self):
        try:
            checked(self.path.parent.parent, directory=True)
            checked(self.path.parent, directory=True)
            info = checked(self.path)
            if info.st_size != self.pin['bytes'] or (not WINDOWS and not os.access(self.path, os.X_OK)):
                raise ValueError
            fd = os.open(self.path, os.O_RDONLY | getattr(os, 'O_BINARY', 0) |
                         getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
            with os.fdopen(fd, 'rb') as binary:
                actual = os.fstat(fd)
                if not stat.S_ISREG(actual.st_mode) or not os.path.samestat(actual, info):
                    raise ValueError
                if not WINDOWS and (actual.st_uid not in (0, os.geteuid()) or actual.st_mode & 0o022):
                    raise ValueError
                digest = hashlib.sha256()
                for block in iter(lambda: binary.read(256 << 10), b''):
                    digest.update(block)
                if digest.hexdigest() != self.pin['sha256']:
                    raise ValueError
                yield fd
        except (ValueError, OSError):
            raise self.error('COMPANY_DR_PIN_MISMATCH') from None

    def start(self, args, stdin=subprocess.DEVNULL, fds=()):
        # Recheck at execution and use that same open file on Linux.
        with self.verified() as fd:
            command = str(self.path)
            if sys.platform == 'linux':
                command = '/proc/self/fd/' + str(fd)
                fds = (*fds, fd)
            env = {k: os.environ[k] for k in ('SystemRoot', 'TEMP', 'TMP', 'TMPDIR') if k in os.environ}
            try:
                return subprocess.Popen([command, *args], stdin=stdin, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, pass_fds=fds, env=env)
            except OSError:
                raise self.error('COMPANY_DR_NATIVE_FAILED') from None

    def finish(self, proc, timeout=None):
        try:
            stdout, _ = proc.communicate(timeout=timeout)
            result = json.loads(stdout)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            raise self.error('TIME_BUDGET') from None
        except (ValueError, OSError):
            raise self.error('COMPANY_DR_NATIVE_FAILED') from None
        if proc.returncode:
            code = result.get('code') if isinstance(result, dict) else None
            if proc.returncode == 2 and isinstance(code, str) and re.fullmatch('[A-Z0-9_]+', code):
                raise self.error(code)
            raise self.error('COMPANY_DR_NATIVE_FAILED')
        return result

    def run(self, args, *, timeout=None, **kwargs):
        with self.start(args, **kwargs) as proc:
            return self.finish(proc, timeout)


SOURCE = 'company/dr-python'
DAY_MS = 86_400_000


def _telemetry_dir():
    override = os.environ.get('SYNK_DR_TELEMETRY_DIR')
    if override:
        return Path(override)
    ops = Path('/var/lib/synk-company-ops')
    if sys.platform == 'linux' and os.geteuid() == 0 and ops.is_dir():
        return ops / 'dr-telemetry'
    return None


def _date(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat()


def _read_day(root, date):
    target = root / ('dr-' + date + '.json')
    try:
        info = checked(target)
    except FileNotFoundError:
        return None
    if info.st_nlink != 1 or info.st_size > 4096:
        raise ValueError('INVALID_DR_TELEMETRY')
    row = json.loads(target.read_text(encoding='utf8'))
    if (row['source'] != SOURCE or row['date'] != date or
            any(type(row[k]) is not int or row[k] < 0 for k in
                ('native', 'fallback', 'firstObservedAtMs', 'lastObservedAtMs')) or
            row['firstObservedAtMs'] > row['lastObservedAtMs'] or
            any(_date(row[k]) != date for k in ('firstObservedAtMs', 'lastObservedAtMs'))):
        raise ValueError('INVALID_DR_TELEMETRY')
    return row


def record_usage(engine, now_ms=None):
    """Count real dispatches only. Telemetry must never change the outcome of DR."""
    try:
        root = _telemetry_dir()
        if root is None or engine not in ('native', 'fallback'):
            return
        now = time.time_ns() // 1_000_000 if now_ms is None else now_ms
        date = _date(now)
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        checked(root, directory=True)
        flags = os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
        with os.fdopen(os.open(root / '.lock', flags, 0o600), 'r+b') as lock:
            info = os.fstat(lock.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                return
            if WINDOWS:
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX)
            row = _read_day(root, date) or {
                'date': date, 'source': SOURCE, 'native': 0, 'fallback': 0,
                'firstObservedAtMs': now, 'lastObservedAtMs': now,
            }
            row[engine] += 1
            row['firstObservedAtMs'] = min(row['firstObservedAtMs'], now)
            row['lastObservedAtMs'] = max(row['lastObservedAtMs'], now)
            fd, temp = tempfile.mkstemp(dir=root)
            try:
                with os.fdopen(fd, 'w', encoding='utf8') as out:
                    json.dump(row, out)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temp, root / ('dr-' + date + '.json'))
            finally:
                Path(temp).unlink(missing_ok=True)
    except Exception:
        pass


def read_evidence(now_ms=None):
    """Read UTC days without creating files or dispatching a backup."""
    root = _telemetry_dir()
    if root is None or not root.exists():
        return []
    checked(root, directory=True)
    now = time.time_ns() // 1_000_000 if now_ms is None else now_ms
    uptime = float(Path('/proc/uptime').read_text().split()[0]) if sys.platform == 'linux' else time.monotonic()
    boot = now - int(uptime * 1000)
    evidence = []
    for i in range(20, -1, -1):
        start = (now // DAY_MS - i) * DAY_MS
        row = _read_day(root, _date(start))
        if not row or row['lastObservedAtMs'] > now or not (row['native'] or row['fallback']):
            continue
        seconds = max(0, (min(now, start + DAY_MS) - max(boot, start)) // 1000)
        evidence.append({k: row[k] for k in ('source', 'date', 'native', 'fallback')} |
                        {'coveredSeconds': seconds})
    return evidence


def resolve(mode, error):
    native = _resolve(mode, error)
    record_usage('native' if native is not None else 'fallback')
    return native


def _resolve(mode, error):
    machine = platform.machine().lower()
    arch = {'amd64': 'x64', 'x86_64': 'x64', 'aarch64': 'arm64'}.get(machine, machine)
    key = sys.platform + '-' + arch
    try:
        # Only a trusted checkout can constrain binaries installed elsewhere.
        # An installed bridge instead pairs each host pin with its own binary.
        override = os.environ.get('SYNK_COMPANY_DR_HOME')
        installed_here = HERE == SYSTEM or HERE.name == 'company-dr' or (override and HERE == Path(override))
        source = None if installed_here and HERE.name != 'company-dr-rs' else HERE
        skip_source = False
        if source and not WINDOWS:
            try:
                if source.parent.name == 'deploy':
                    checked(source.parent, directory=True)
                checked(source, directory=True)
                for name in ('bridge.py', 'pins.json'):
                    if os.path.lexists(source / name):
                        checked(source / name)
            except (ValueError, OSError):
                skip_source = True
        preferred = read_pin(source, key) if source and not skip_source else None
        for root in dict.fromkeys(roots()):
            if (skip_source and root == source) or not os.path.lexists(root):
                continue
            checked(root, directory=True)
            installed = read_pin(root, key) if root != source else None
            if preferred and installed and any(preferred[k] != installed[k] for k in ('sha256', 'bytes')):
                raise ValueError
            pin = preferred or installed
            if pin is None:
                continue
            binary = root / pin['sha256'] / ('synk-company-dr.exe' if WINDOWS else 'synk-company-dr')
            if installed is None and not os.path.lexists(binary):
                continue
            native = Native(binary, pin, error)
            with native.verified():
                return native
        if preferred:
            raise ValueError
    except (ValueError, TypeError, KeyError, AttributeError, OSError):
        raise error('COMPANY_DR_PIN_MISMATCH') from None
    if mode == 'require':
        raise error('COMPANY_DR_NATIVE_REQUIRED')
    return None
