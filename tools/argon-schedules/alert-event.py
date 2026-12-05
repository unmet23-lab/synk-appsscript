#!/usr/bin/env python3
"""Queue sanitized systemd failures and deliver them to Cloud Logging; no AI calls."""
import contextlib
import datetime as dt
import hashlib
import json
import os
try:
    import pwd
except ImportError:  # non-POSIX test hosts
    pwd = None
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

ROOT = Path('/var/lib/synk-argon-alerts')
RUN_STATE = Path('/var/lib/synk-argon-77yuhbs/run-status')
RUN_USER = 'synk-argon-ultra'
IS_POSIX = os.name == 'posix'
RUN_UID = None  # resolved from RUN_USER at run time (synk-auto-1: 991); an int overrides
PROJECT = 'synk-bake-unmet27'
LOG_NAME = 'projects/' + PROJECT + '/logs/synk_argon_ops'
METADATA_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token'
# synk-auto-1 has no VM service account (serviceAccounts: []); the metadata server has
# no token there. The least-privilege logging key shared with synk-server-backup is used.
LOGGING_SA = Path('/etc/synk-server-backup/logging-sa.json')
SA_TOKEN = Path('/opt/synk-server-backup/sa-token.mjs')
NODE_BIN = Path('/opt/synk-auto/bin/node')
TOKEN_OWNER_UID = 0
# Only root-managed system directories: /usr/local/bin is left out because some hosts make it
# group- or other-writable, which would let a non-root account swap the node root runs.
TOKEN_ENV = {'PATH': '/opt/synk-auto/bin:/usr/bin:/bin', 'LANG': 'C.UTF-8'}
MAX_LINK_DEPTH = 10
LOGGING_URL = 'https://logging.googleapis.com/v2/entries:write'
UNITS = {'synk-argon-ultra-' + role + '.service': role
         for role in ('full', 'yt-tt', 'meta-brand', 'synkbrief',
                      'scan-lab', 'scan-ai', 'scan-platform')}
UNITS['synk-argon-alert-test.service'] = 'alert-test'
RESULTS = {'success', 'resources', 'timeout', 'exit-code', 'signal', 'core-dump',
           'watchdog', 'start-limit-hit', 'protocol', 'exec-condition', 'oom-kill', 'unknown'}
STATES = {'active', 'inactive', 'failed', 'activating', 'deactivating', 'reloading',
          'maintenance', 'unknown'}
ERRORS = {'DOC_READ_FAILED', 'BEGIN_DOC_READ_FAILED', 'BEGIN_INVOCATION_ID_INVALID', 'SERVICE_FAILED',
          'MISSING_OR_MULTIPLE_RUNS', 'MODEL_MISMATCH', 'CONVERSATION_MISMATCH',
          'CLI_FAILED_OR_DENIED', 'MISSING_DELIVERY_MARKER', 'DOC_SHA_MISMATCH',
          'NO_CHANGE_DOC_CHANGED_OR_NO_BASELINE', 'RUN_CHECK_FAILED',
          'RUN_STATE_UNAVAILABLE', 'SYSTEMD_FAILURE', 'SYNTHETIC_ALERT_TEST'}
KEYS = {'event', 'schemaVersion', 'eventId', 'role', 'unit', 'test', 'testId', 'occurredAt',
        'error', 'systemdResult', 'execMainStatus', 'execMainCode', 'activeState',
        'invocationId'}
HEX64 = re.compile(r'[a-f0-9]{64}')
HEX32 = re.compile(r'[a-f0-9]{32}')


class SafeFailure(Exception):
    """Only fixed error codes, never HTTP bodies, state text, or credentials."""


def utc_now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')


def valid_time(value):
    if not isinstance(value, str) or len(value) != 25:
        return False
    try:
        parsed = dt.datetime.fromisoformat(value)
        return parsed.utcoffset() == dt.timedelta(0) and parsed.isoformat(timespec='seconds') == value
    except ValueError:
        return False


def check_private(path, directory=False, uid=0):
    info = path.lstat()
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if not expected(info.st_mode) or (not directory and info.st_nlink != 1):
        raise SafeFailure('UNSAFE_FILE')
    if os.name == 'posix' and (info.st_uid != uid or stat.S_IMODE(info.st_mode) != (0o700 if directory else 0o600)):
        raise SafeFailure('UNSAFE_PERMISSIONS')
    if path.resolve() != path.absolute():
        raise SafeFailure('UNSAFE_PATH')
    return info


def private_dir(path):
    path.mkdir(mode=0o700, exist_ok=True)
    check_private(path, directory=True)


def read_json(path, uid=0, max_size=8192):
    before = check_private(path, uid=uid)
    if before.st_size > max_size:
        raise SafeFailure('FILE_TOO_LARGE')
    fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
    try:
        opened = os.fstat(fd)
        if (opened.st_dev, opened.st_ino) != (before.st_dev, before.st_ino):
            raise SafeFailure('FILE_CHANGED')
        with os.fdopen(fd, 'rb', closefd=False) as handle:
            raw = handle.read(max_size + 1)
        if len(raw) > max_size:
            raise SafeFailure('FILE_TOO_LARGE')
        return json.loads(raw)
    finally:
        os.close(fd)


def atomic_new(path, value):
    """Publish one complete immutable record without overwriting a prior record."""
    fd, temporary = tempfile.mkstemp(prefix='.new-', dir=path.parent)
    temp = Path(temporary)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as handle:
            json.dump(value, handle, sort_keys=True, separators=(',', ':'))
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        try:
            os.link(temp, path)
            created = True
        except FileExistsError:
            created = False
    finally:
        temp.unlink(missing_ok=True)
    if os.name == 'posix':
        directory_fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    return created


def event_id(unit, invocation):
    return hashlib.sha256((unit + '\n' + invocation).encode('ascii')).hexdigest()


def validate_event(event, filename=None):
    if not isinstance(event, dict) or set(event) != KEYS:
        raise SafeFailure('INVALID_EVENT')
    unit = event['unit']
    if not isinstance(unit, str) or unit not in UNITS or event['role'] != UNITS[unit]:
        raise SafeFailure('INVALID_UNIT')
    if event['event'] != 'SYNK_ARGON_RUN_FAILED' or type(event['schemaVersion']) is not int or event['schemaVersion'] != 1:
        raise SafeFailure('INVALID_EVENT')
    if type(event['test']) is not bool or event['test'] != (UNITS[unit] == 'alert-test'):
        raise SafeFailure('INVALID_TEST')
    if event['testId'] != ('SYNK_ARGON_ALERT_TEST_20261018' if event['test'] else 'none'):
        raise SafeFailure('INVALID_TEST')
    invocation = event['invocationId']
    if not isinstance(invocation, str) or not HEX32.fullmatch(invocation):
        raise SafeFailure('INVALID_INVOCATION')
    if event['eventId'] != event_id(unit, invocation) or (filename is not None and filename != event['eventId'] + '.json'):
        raise SafeFailure('INVALID_EVENT_ID')
    if not valid_time(event['occurredAt']):
        raise SafeFailure('INVALID_TIME')
    for name, allowed in [('error', ERRORS), ('systemdResult', RESULTS), ('activeState', STATES)]:
        if not isinstance(event[name], str) or event[name] not in allowed:
            raise SafeFailure('INVALID_CODE')
    if (event['error'] == 'SYNTHETIC_ALERT_TEST') != event['test']:
        raise SafeFailure('INVALID_TEST')
    for name in ('execMainStatus', 'execMainCode'):
        if type(event[name]) is not int or not 0 <= event[name] <= 65535:
            raise SafeFailure('INVALID_EXIT_STATUS')
    return event


def show_unit(unit):
    if unit not in UNITS:
        raise SafeFailure('INVALID_UNIT')
    properties = ('Result', 'ExecMainStatus', 'ExecMainCode', 'InvocationID', 'ActiveState')
    command = ['/usr/bin/systemctl', 'show', unit, '--no-pager']
    command += ['--property=' + name for name in properties]
    result = subprocess.run(command, capture_output=True, text=True, timeout=5, check=False)
    if result.returncode or len(result.stdout) > 4096:
        raise SafeFailure('SYSTEMCTL_FAILED')
    parsed = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
    if set(parsed) != set(properties):
        raise SafeFailure('SYSTEMCTL_INVALID')
    return parsed


def resolve_run_uid():
    if isinstance(RUN_UID, int) and not isinstance(RUN_UID, bool):
        return RUN_UID
    if not IS_POSIX or pwd is None:
        return 0
    try:
        return pwd.getpwnam(RUN_USER).pw_uid
    except KeyError:
        raise SafeFailure('RUN_USER_UNKNOWN') from None


def error_code(role, invocation=None):
    if role == 'alert-test':
        return 'SYNTHETIC_ALERT_TEST'
    try:
        uid = resolve_run_uid()
        check_private(RUN_STATE, directory=True, uid=uid)
        record = read_json(RUN_STATE / (role + '.json'), uid=uid, max_size=512 * 1024)
        if not isinstance(record, dict) or record.get('role') != role:
            return 'RUN_STATE_UNAVAILABLE'
        if 'invocationId' in record and record['invocationId'] != invocation:
            return 'RUN_STATE_UNAVAILABLE'
        if record.get('status') != 'failed':
            return 'SYSTEMD_FAILURE'
        error = record.get('error')
        return error if isinstance(error, str) and error in ERRORS - {'SYNTHETIC_ALERT_TEST'} else 'RUN_CHECK_FAILED'
    except (OSError, ValueError, SafeFailure):
        return 'RUN_STATE_UNAVAILABLE'


def capture(unit):
    properties = show_unit(unit)
    def bounded_number(value):
        return int(value) if re.fullmatch(r'[0-9]{1,5}', value) and int(value) <= 65535 else 0
    role = UNITS[unit]
    event = {'event': 'SYNK_ARGON_RUN_FAILED', 'schemaVersion': 1,
             'eventId': event_id(unit, properties['InvocationID']), 'unit': unit, 'role': role,
             'test': role == 'alert-test', 'occurredAt': utc_now(), 'error': error_code(role, properties['InvocationID']),
             'testId': 'SYNK_ARGON_ALERT_TEST_20261018' if role == 'alert-test' else 'none',
             'systemdResult': properties['Result'] if properties['Result'] in RESULTS else 'unknown',
             'execMainStatus': bounded_number(properties['ExecMainStatus']),
             'execMainCode': bounded_number(properties['ExecMainCode']),
             'activeState': properties['ActiveState'] if properties['ActiveState'] in STATES else 'unknown',
             'invocationId': properties['InvocationID']}
    validate_event(event)
    if acknowledged(event['eventId']):
        return event['eventId']
    destination = ROOT / 'outbox' / (event['eventId'] + '.json')
    if not atomic_new(destination, event):
        validate_event(read_json(destination), destination.name)
    return event['eventId']


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        raise SafeFailure('HTTP_REDIRECT_REJECTED')


def request_json(url, headers, body=None):
    # Neither proxy environment variables nor redirects may receive the token.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    request = urllib.request.Request(url, headers=headers, data=body)
    try:
        with opener.open(request, timeout=10) as response:
            if not 200 <= response.status < 300:
                raise SafeFailure('HTTP_FAILED')
            data = response.read(65537)
            if len(data) > 65536:
                raise SafeFailure('HTTP_RESPONSE_TOO_LARGE')
            return json.loads(data) if data else {}
    except (OSError, ValueError, urllib.error.URLError):
        raise SafeFailure('HTTP_FAILED') from None


def valid_token(token):
    # Printable ASCII only: no NUL, control characters, whitespace, or non-ASCII.
    return (isinstance(token, str) and bool(token) and len(token) <= 8192
            and all(33 <= ord(c) <= 126 for c in token))


def trusted_dir_owner(uid):
    """Root, or the account that owns the token files, may own a directory on a trusted path."""
    return uid in (0, TOKEN_OWNER_UID)


def check_trusted_dir(directory, child_uid, code):
    """A directory on a trusted path must be one no other account can rewrite.

    It must be a real directory owned by root or TOKEN_OWNER_UID. If it is group/other
    writable it must be sticky and the entry below it (child_uid) must be trusted-owned:
    the sticky bit stops other accounts from renaming or unlinking that entry.
    """
    try:
        info = directory.lstat()
    except OSError:
        raise SafeFailure(code) from None
    if not stat.S_ISDIR(info.st_mode) or not trusted_dir_owner(info.st_uid):
        raise SafeFailure(code)
    if info.st_mode & 0o022:
        if not (info.st_mode & stat.S_ISVTX and child_uid is not None and trusted_dir_owner(child_uid)):
            raise SafeFailure(code)


def walk_trusted(path, code, *, follow_final=False):
    """Resolve an absolute path the way the POSIX kernel does, checking every step.

    Components are taken left to right. Each directory crossed (including the root, every
    directory reached through a symlink, and every directory left by '..') must pass
    check_trusted_dir, and every symlink must be trusted-owned. Link text is spliced in front of
    the remaining components without folding '..' first, so '..' after a symlinked directory
    climbs from the link's target exactly as the kernel would. A symlink as the final component
    is refused unless follow_final; more than MAX_LINK_DEPTH symlinks are refused. Returns the
    final real path; the caller checks the file itself.
    """
    path = Path(path)
    if not IS_POSIX:
        if follow_final:
            try:
                return path.resolve(strict=True)
            except (OSError, RuntimeError):
                raise SafeFailure(code) from None
        try:
            resolved = path.resolve()
        except (OSError, RuntimeError):
            # A self-referencing symlink raises RuntimeError on Windows Python 3.12.
            raise SafeFailure(code) from None
        # Newer Pythons resolve a self-referencing link to itself without raising, so a final
        # symlink is refused outright, as on POSIX.
        if resolved != path.absolute() or path.is_symlink():
            raise SafeFailure(code)
        return path
    if not path.is_absolute():
        raise SafeFailure(code)
    current = Path(path.anchor)
    queue = list(path.parts[1:])
    links = 0
    check_trusted_dir(current, None, code)
    while queue:
        part = queue.pop(0)
        if not part or part == '.':
            continue
        if part == '..':
            # The '..' entry belongs to the directory itself, so a sticky world-writable directory
            # such as /tmp (root-owned, 1777) may be left; a non-sticky or untrusted one may not.
            try:
                dir_uid = current.lstat().st_uid
            except OSError:
                raise SafeFailure(code) from None
            check_trusted_dir(current, dir_uid, code)
            current = current.parent
            continue
        nxt = current / part
        try:
            info = nxt.lstat()
        except OSError:
            raise SafeFailure(code) from None
        # The directory holding nxt must stop other accounts from replacing it.
        check_trusted_dir(current, info.st_uid, code)
        is_last = not queue
        if stat.S_ISLNK(info.st_mode):
            if is_last and not follow_final:
                raise SafeFailure(code)
            if not trusted_dir_owner(info.st_uid):
                raise SafeFailure(code)
            links += 1
            if links > MAX_LINK_DEPTH:
                raise SafeFailure(code)
            try:
                raw = os.readlink(nxt)
            except OSError:
                raise SafeFailure(code) from None
            link = Path(raw)  # pathlib keeps '..' components; nothing is folded here
            if link.is_absolute() or link.anchor:
                current = Path(link.anchor)
                check_trusted_dir(current, None, code)
                extra = list(link.parts[1:])
            else:
                extra = list(link.parts)
            queue = extra + queue
            continue
        if not is_last and not stat.S_ISDIR(info.st_mode):
            raise SafeFailure(code)
        current = nxt
    return current


def check_root_executable(path, code, follow=False):
    """Root-owned, not group/other writable, regular, single link, no path tricks.

    On POSIX walk_trusted checks every directory and symlink on the way, so no non-root account
    can swap an entry after the check; the returned path is the one to execute.
    """
    target = walk_trusted(path, code, follow_final=follow)
    try:
        info = target.lstat()
    except OSError:
        raise SafeFailure(code) from None
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise SafeFailure(code)
    if IS_POSIX and (info.st_uid != TOKEN_OWNER_UID or info.st_mode & 0o022):
        raise SafeFailure(code)
    return target


def resolve_node():
    """The bundled node, else the PATH node; either way the final target must be root-owned."""
    if os.path.lexists(NODE_BIN):
        # The bundled node may be a version symlink; its final target must still be root-owned.
        return check_root_executable(NODE_BIN, 'NODE_BIN_UNSAFE', follow=True)
    found = shutil.which('node', path=TOKEN_ENV['PATH'])
    if not found:
        raise SafeFailure('NODE_BIN_UNSAFE')
    return check_root_executable(Path(found), 'NODE_BIN_UNSAFE', follow=True)


def fetch_token():
    if os.path.lexists(LOGGING_SA):
        # Every ancestor (root-owned directory symlinks included) is checked; a symlinked key is
        # refused. Only the resolved real path is checked and handed on, so a later change to an
        # ancestor symlink cannot swap in a different file between the check and the use.
        sa_file = walk_trusted(LOGGING_SA, 'UNSAFE_PATH', follow_final=False)
        check_private(sa_file, uid=TOKEN_OWNER_UID)
        sa_script = check_root_executable(SA_TOKEN, 'SA_TOKEN_UNSAFE')
        node = str(resolve_node())
        # sa-token.mjs must read exactly the key file validated above.
        env = {**TOKEN_ENV, 'SYNK_LOGGING_SA_FILE': str(sa_file)}
        try:
            # Bytes, not text: undecodable stderr must not escape as UnicodeDecodeError.
            result = subprocess.run([node, str(sa_script)], capture_output=True, timeout=45,
                                    check=False, env=env)
        except (OSError, subprocess.SubprocessError):
            raise SafeFailure('SA_TOKEN_FAILED') from None
        if result.returncode != 0:
            raise SafeFailure('SA_TOKEN_FAILED')
        if not isinstance(result.stdout, bytes):
            raise SafeFailure('SA_TOKEN_INVALID')
        try:
            token = result.stdout.decode('ascii').strip()
        except UnicodeDecodeError:
            raise SafeFailure('SA_TOKEN_INVALID') from None
        if not valid_token(token):
            raise SafeFailure('SA_TOKEN_INVALID')
        return token
    metadata = request_json(METADATA_URL, {'Metadata-Flavor': 'Google'})
    token = metadata.get('access_token') if isinstance(metadata, dict) else None
    if not valid_token(token):
        raise SafeFailure('METADATA_TOKEN_INVALID')
    return token


def send(event):
    validate_event(event)
    token = fetch_token()
    payload = {'logName': LOG_NAME, 'resource': {'type': 'global', 'labels': {'project_id': PROJECT}},
        'partialSuccess': False, 'entries': [{'insertId': event['eventId'],
        'timestamp': event['occurredAt'], 'severity': 'ERROR', 'jsonPayload': event}]}
    request_json(LOGGING_URL, {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
                 json.dumps(payload, sort_keys=True, separators=(',', ':')).encode('utf-8'))


def acknowledged(identifier):
    path = ROOT / 'ack' / (identifier + '.json')
    try:
        value = read_json(path)
    except FileNotFoundError:
        return False
    if (not isinstance(value, dict) or set(value) != {'eventId', 'deliveredAt'}
            or value['eventId'] != identifier or not valid_time(value['deliveredAt'])):
        raise SafeFailure('INVALID_ACK')
    return True


def drain(limit=4):
    counts = {'delivered': 0, 'retained': 0, 'rejected': 0, 'alreadyAcknowledged': 0}
    for path in sorted((ROOT / 'outbox').iterdir()):
        if path.name.startswith('.new-'):
            continue
        if counts['delivered'] + counts['retained'] >= limit:
            break
        try:
            if not path.name.endswith('.json') or not HEX64.fullmatch(path.stem):
                raise SafeFailure('INVALID_QUEUE_NAME')
            event = validate_event(read_json(path), path.name)
            if acknowledged(event['eventId']):
                path.unlink()
                counts['alreadyAcknowledged'] += 1
                continue
            try:
                send(event)
            except SafeFailure:
                counts['retained'] += 1
                continue
            ack = ROOT / 'ack' / path.name
            atomic_new(ack, {'eventId': event['eventId'], 'deliveredAt': utc_now()})
            if not acknowledged(event['eventId']):
                raise SafeFailure('ACK_NOT_SAVED')
            path.unlink()
            counts['delivered'] += 1
        except (OSError, ValueError, SafeFailure):
            counts['rejected'] += 1
    return counts


@contextlib.contextmanager
def delivery_lock():
    import fcntl
    path = ROOT / '.delivery.lock'
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        check_private(path)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            acquired = True
        except BlockingIOError:
            acquired = False
        yield acquired
    finally:
        os.close(fd)


def main(argv):
    if sys.platform != 'linux' or os.geteuid() != 0:
        raise SafeFailure('ROOT_LINUX_REQUIRED')
    if not (argv == ['drain'] or len(argv) == 2 and argv[0] == 'capture' and argv[1] in UNITS):
        raise SafeFailure('INVALID_ARGUMENTS')
    private_dir(ROOT)
    private_dir(ROOT / 'outbox')
    private_dir(ROOT / 'ack')
    identifier = capture(argv[1]) if argv[0] == 'capture' else None
    with delivery_lock() as acquired:
        result = drain(limit=1 if identifier else 4) if acquired else {'queued': True}
    if identifier:
        result['eventId'] = identifier
    print(json.dumps(result, sort_keys=True))
    return 1 if result.get('retained') or result.get('rejected') else 0


if __name__ == '__main__':
    try:
        raise SystemExit(main(sys.argv[1:]))
    except Exception:
        # The exception may originate in untrusted JSON or an HTTP body.
        print('{"error":"ALERT_OPERATION_FAILED"}', file=sys.stderr)
        raise SystemExit(1)
