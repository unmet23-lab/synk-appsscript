#!/usr/bin/env python3
"""Pick the Ultra login for one scheduled Argon run, then exec the official CLI; no LLM calls.

The run user keeps agy logins in separate 0700 HOMEs. Auto keeps 77yuhbs unless a Gemini
window falls below 10% or the check fails. Eligible spares must match the login, tool
permissions and requested model, with paid fallback off. Highest weekly remaining wins.

  agy-account.py launch UNIT -- /opt/synk-argon-77yuhbs/bin/agy ...   role service ExecStart
  agy-account.py status [--usage]                                     mode, logins, last choices
  agy-account.py catchup-check ROLE                                   run user, 0 ready, 10 busy/done, 11 unavailable
  agy-account.py catchup ROLE                                         root, start the role only when ready
  agy-account.py mode auto|ACCOUNT                                    root
  agy-account.py sync-settings [--all|SPARE]                          defaults to unmet29
  agy-account.py login ACCOUNT [SSH_CONNECTION]                       root, from an ssh -tt session: sign-in
                                                                      screen with other HOMEs hidden

When invoked by root, status, sync-settings and catchup-check drop to the run user
before accessing any path that user could swap for a link.
"""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

ROLES = ('full', 'yt-tt', 'meta-brand', 'synkbrief', 'scan-lab', 'scan-ai', 'scan-platform')
UNIT_PREFIX = 'synk-argon-ultra-'
AGY = '/opt/synk-argon-77yuhbs/bin/agy'
RUN_USER = 'synk-argon-ultra'
DEFAULT = '77yuhbs'
SPARE = 'unmet29'
SPARE_ORDER = (SPARE, 'unmet25', 'yuhobuilds', 'unmet23')
ACCOUNT_HOMES = {name: Path('/var/lib/synk-argon-' + name) for name in (DEFAULT, *SPARE_ORDER)}
ACCOUNTS = {name: {'home': home, 'email': name + '@gmail.com'} for name, home in ACCOUNT_HOMES.items()}
# HOMEs that never rotate (not in ACCOUNTS / SPARE_ORDER / MODES) but must stay hidden during another account's login.
EXTRA_HIDDEN_HOMES = {'77unmet': Path('/var/lib/synk-argon-77unmet')}
RUN_STATUS = Path('/var/lib/synk-argon-77yuhbs/run-status')
MODE_FILE = Path('/etc/synk-argon-77yuhbs/agy-account.json')
MODE_OWNER_UID = 0
MODES = ('auto', *ACCOUNTS)
# 2026-10-22 rule: move off 77yuhbs only when a Gemini window is under 10% or the check fails.
# Every account shows the weekly window; the 5-hour one only on some plans (the old spare had none on 10-22).
MIN_REMAINING = {'gemini-weekly': 0.10, 'gemini-5h': 0.10}
REQUIRED_WINDOWS = ('gemini-weekly',)
RUN_MODEL = 'gemini-4-carbon-high'  # the role services' --model; status shows whether each login lists it (2026-11-11: argon -> carbon, agy has no carbon max)
PROBE_TIMEOUT = 60
KST = datetime.timezone(datetime.timedelta(hours=9))
AUTH = re.compile(r'authenticated successfully as ([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)')


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def cli_dir(account):
    return ACCOUNTS[account]['home'] / '.gemini' / 'antigravity-cli'


def valid_mode(mode):
    return mode in MODES and (mode == 'auto' or mode in ACCOUNTS)


def existing_spares():
    for name in SPARE_ORDER:
        if name not in ACCOUNTS:
            continue
        try:
            home = ACCOUNTS[name]['home'].lstat()
        except OSError:
            continue
        if stat.S_ISDIR(home.st_mode):
            yield name


def read_mode():
    """Root-owned mode file. Missing means auto; anything unexpected keeps today's 77yuhbs run."""
    try:
        info = MODE_FILE.lstat()
    except FileNotFoundError:
        return 'auto', None
    except OSError:
        return DEFAULT, 'MODE_FILE_UNREADABLE'
    if (not stat.S_ISREG(info.st_mode) or info.st_size > 1024
            or (os.name == 'posix' and (info.st_uid != MODE_OWNER_UID or info.st_mode & 0o022))):
        return DEFAULT, 'MODE_FILE_UNSAFE'
    try:
        value = json.loads(MODE_FILE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return DEFAULT, 'MODE_FILE_INVALID'
    mode = value.get('mode') if isinstance(value, dict) else None
    return (mode, None) if valid_mode(mode) else (DEFAULT, 'MODE_FILE_INVALID')


def signed_in(log):
    try:
        text = Path(log).read_text(encoding='utf-8', errors='replace')
    except OSError:
        return None
    found = AUTH.findall(text[-1024 * 1024:])
    return found[-1] if found else None


def remaining(stdout):
    value = json.loads(stdout)
    if not isinstance(value, dict) or value.get('status') != 'SUCCESS':
        raise ValueError('USAGE_NOT_SUCCESS')
    command = value.get('command') if isinstance(value.get('command'), dict) else {}
    data = command.get('data') if isinstance(command.get('data'), dict) else {}
    if command.get('name') != 'usage':
        raise ValueError('USAGE_NOT_SUCCESS')
    found = {}
    for group in data.get('groups') or []:
        for bucket in (group.get('buckets') or []) if isinstance(group, dict) else []:
            if not isinstance(bucket, dict) or bucket.get('id') not in MIN_REMAINING:
                continue
            fraction = bucket.get('remaining_fraction')
            if not (type(fraction) in (int, float) and 0 <= fraction <= 1):
                raise ValueError('USAGE_BUCKETS_INVALID')  # a window that is shown must be readable
            found[bucket['id']] = float(fraction)
    if any(key not in found for key in REQUIRED_WINDOWS):
        raise ValueError('USAGE_BUCKETS_MISSING')
    return found


def probe(account):
    """One `/usage` call in that account's HOME: quota windows and the email the login really is."""
    home = ACCOUNTS[account]['home']
    result = {'ok': False, 'healthy': False}
    env = {'HOME': str(home), 'USER': RUN_USER, 'LOGNAME': RUN_USER, 'PATH': '/usr/local/bin:/usr/bin:/bin',
           'LANG': 'C.UTF-8', 'TZ': os.environ.get('TZ', 'Asia/Seoul'), 'AGY_CLI_DISABLE_AUTO_UPDATE': 'true'}
    with tempfile.TemporaryDirectory(prefix='agy-account-') as scratch:
        log = os.path.join(scratch, 'usage.log')
        try:
            done = subprocess.run([AGY, '-p', '/usage', '--output-format', 'json', '--print-timeout', '30s',
                                   '--log-file', log], env=env, cwd=str(home), stdin=subprocess.DEVNULL,
                                  capture_output=True, text=True, timeout=PROBE_TIMEOUT, check=False)
        except (OSError, subprocess.SubprocessError):
            result['error'] = 'PROBE_FAILED'
            return result
        result['email'] = signed_in(log)
    if done.returncode != 0:
        result['error'] = 'PROBE_EXIT_%d' % done.returncode if -255 <= done.returncode <= 255 else 'PROBE_FAILED'
        return result
    try:
        result.update(remaining(done.stdout))
    except (ValueError, TypeError, AttributeError) as exc:
        result['error'] = str(exc) if str(exc).startswith('USAGE_') else 'USAGE_UNREADABLE'
        return result
    result['ok'] = True
    result['healthy'] = all(result[key] >= floor for key, floor in MIN_REMAINING.items() if key in result)
    return result


def models(account):
    """Model slugs `agy models` lists for that login (no tokens); None when the call fails.

    A spare login can sign in fine yet not offer the run's model: on 10-22 the old spare (Ultra family)
    listed only Gemini 3.8 Flash, Claude 4.6 and GPT-OSS, so a run on it would fail at start.
    """
    home = ACCOUNTS[account]['home']
    env = {'HOME': str(home), 'USER': RUN_USER, 'LOGNAME': RUN_USER, 'PATH': '/usr/local/bin:/usr/bin:/bin',
           'LANG': 'C.UTF-8', 'TZ': os.environ.get('TZ', 'Asia/Seoul'), 'AGY_CLI_DISABLE_AUTO_UPDATE': 'true'}
    try:
        done = subprocess.run([AGY, 'models'], env=env, cwd=str(home), stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=PROBE_TIMEOUT, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    if done.returncode != 0:
        return None
    return {line.split('\t', 1)[0].strip() for line in done.stdout.splitlines() if line.strip()}


def config_file(account, folder='antigravity-cli', filename='settings.json'):
    home = ACCOUNTS[account]['home']
    path = home / '.gemini' / folder / filename
    if any(part.is_symlink() for part in (home, home / '.gemini', path.parent, path)):
        raise ValueError('CONFIG_SYMLINK')
    if path.exists() and not path.is_file():
        raise ValueError('CONFIG_NOT_FILE')
    return path


def spare_settings_ok(account=SPARE):
    """A spare runs only with 77yuhbs's exact tool permissions and no paid fallback.

    agy rewrites settings.json and drops `useG1Credits` while it holds the default false (seen 10-22),
    so a missing key counts as off; true or an API `modelProvider` does not.
    """
    if account not in SPARE_ORDER or account not in ACCOUNTS:
        return False
    try:
        base = json.loads(config_file(DEFAULT).read_text(encoding='utf-8'))
        spare = json.loads(config_file(account).read_text(encoding='utf-8'))
        config = config_file(account, 'config', 'user_config.json')
        credits = json.loads(config.read_text(encoding='utf-8') or '{}') if config.exists() else {}
    except (OSError, ValueError):
        return False
    return (isinstance(base, dict) and isinstance(spare, dict) and isinstance(credits, dict)
            and spare.get('useG1Credits', False) is False and 'modelProvider' not in spare
            and credits.get('use_ai_credits') in (None, False)
            and isinstance(base.get('permissions'), dict) and base.get('permissions') == spare.get('permissions'))


def check_spare(name, model, probes):
    if not spare_settings_ok(name):
        probes[name] = {'ok': False, 'healthy': False, 'error': 'SETTINGS_MISMATCH', 'issue': 'SETTINGS_MISMATCH'}
        return 'SETTINGS_MISMATCH'
    probes[name] = spare = probe(name)
    if not spare['ok'] or spare.get('email') != ACCOUNTS[name]['email']:
        spare['issue'] = 'NOT_READY'
        return 'NOT_READY'
    if model:
        listed = models(name)
        spare['model'] = bool(listed and model in listed)
        if not spare['model']:
            spare['issue'] = 'NO_MODEL'
            return 'NO_MODEL'
    return None


def choose(mode, model=None):
    """Return (account, reason, probes). A pinned spare still needs valid settings, login and model."""
    probes = {}
    if mode == DEFAULT:
        return DEFAULT, 'MODE_77YUHBS', probes
    if not valid_mode(mode):
        return DEFAULT, 'MODE_FILE_INVALID', probes
    if mode != 'auto':
        reason = 'MODE_' + mode.upper()
        issue = check_spare(mode, model, probes)
        if issue:
            return DEFAULT, reason + '_' + issue, probes
        return mode, reason, probes

    probes[DEFAULT] = probe(DEFAULT)
    if probes[DEFAULT]['healthy']:
        return DEFAULT, 'AUTO_77YUHBS_OK', probes
    candidates = list(existing_spares())
    if not candidates:
        # No spare HOME at all reads as the old two-account setup with an unusable spare.
        return DEFAULT, 'AUTO_' + SPARE.upper() + '_SETTINGS_MISMATCH', probes
    best = None
    reasons = []
    for name in candidates:
        issue = check_spare(name, model, probes)
        if issue or not probes[name]['healthy']:
            if not issue:
                probes[name]['issue'] = 'ALSO_LOW'
            reasons.append(issue or 'ALSO_LOW')
            continue
        # Strict comparison preserves SPARE_ORDER on a tie.
        if best is None or probes[name]['gemini-weekly'] > probes[best]['gemini-weekly']:
            best = name
    if best is not None:
        return best, 'AUTO_SWITCH_' + best.upper(), probes
    if len(candidates) == 1:
        return DEFAULT, 'AUTO_' + candidates[0].upper() + '_' + reasons[0], probes
    if set(reasons) == {'ALSO_LOW'}:
        return DEFAULT, 'AUTO_ALL_SPARES_LOW', probes
    if len(set(reasons)) == 1:
        return DEFAULT, 'AUTO_ALL_SPARES_' + reasons[0], probes
    return DEFAULT, 'AUTO_ALL_SPARES_UNAVAILABLE', probes


def write_json(path, value, mode=0o600, owner=None):
    fd, name = tempfile.mkstemp(prefix='.' + path.name + '-', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as handle:
            json.dump(value, handle, ensure_ascii=False, indent=1, sort_keys=True)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        if owner:
            shutil.chown(name, *owner)
        os.chmod(name, mode)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def launch(argv):
    if (len(argv) < 3 or argv[1] != '--' or argv[2] != AGY or not argv[0].startswith(UNIT_PREFIX)
            or argv[0][len(UNIT_PREFIX):] not in ROLES):
        print('agy-account: usage: launch synk-argon-ultra-ROLE -- ' + AGY + ' ...', file=sys.stderr)
        return 2
    role, command = argv[0][len(UNIT_PREFIX):], argv[2:]
    model = command[command.index('--model') + 1] if '--model' in command[:-1] else None
    mode, account, reason, probes = DEFAULT, DEFAULT, 'LAUNCHER_ERROR', {}
    try:
        mode, issue = read_mode()
        account, reason, probes = (DEFAULT, issue, {}) if issue else choose(mode, model)
    except Exception:  # never block the run on the chooser; today's login is the fallback
        account = DEFAULT
    invocation = os.environ.get('INVOCATION_ID', '')
    decision = {'schemaVersion': 1, 'role': role, 'decidedAt': now(), 'mode': mode, 'account': account,
                'reason': reason, 'probes': {name: {key: value for key, value in result.items()
                                                    if key in ('ok', 'healthy', 'email', 'error', 'model', 'issue', *MIN_REMAINING)}
                                             for name, result in probes.items()},
                'invocationId': invocation if re.fullmatch(r'[a-f0-9]{32}', invocation) else None}
    try:
        write_json(RUN_STATUS / (role + '.agy-account.json'), decision)
    except OSError:
        pass
    # stdout is the run's event stream; only stderr may carry this line.
    parts = []
    for name, result in probes.items():
        shown = ','.join('%s:%.2f' % (key, result[key]) for key in MIN_REMAINING if key in result)
        parts.append('%s=%s' % (name, shown or result.get('error', 'no-usage')))
    print('agy-account: role=%s mode=%s account=%s reason=%s %s' % (role, mode, account, reason, ' '.join(parts)),
          file=sys.stderr, flush=True)
    env = dict(os.environ)
    env['HOME'] = str(ACCOUNTS[account]['home'])
    os.execve(AGY, command, env)


def runs_as_root():
    return os.name == 'posix' and os.geteuid() == 0


def require_root():
    if not runs_as_root():
        print('agy-account: run as root', file=sys.stderr)
        raise SystemExit(2)


def permissions_sha(account):
    value = json.loads(config_file(account).read_text(encoding='utf-8'))
    permissions = value.get('permissions') if isinstance(value, dict) else None
    if not isinstance(permissions, dict):
        return None
    return hashlib.sha256(json.dumps(permissions, sort_keys=True).encode()).hexdigest()


def status(argv):
    mode, issue = read_mode()
    out = {'mode': mode, 'modeIssue': issue, 'spareSettingsOk': spare_settings_ok(), 'accounts': {}, 'lastChoices': {}}
    for name in ACCOUNTS:
        cli = cli_dir(name)
        try:
            log = cli / 'cli.log'
            last = signed_in(log.resolve()) if log.exists() else None
        except OSError:
            last = None
        entry = {'home': str(ACCOUNTS[name]['home']), 'tokenPresent': (cli / 'antigravity-oauth-token').exists(),
                 'lastSignedIn': last}
        try:
            entry['permissionsSha256'] = permissions_sha(name)
        except (OSError, ValueError):
            entry['permissionsSha256'] = None
        if '--usage' in argv:
            entry['usage'] = probe(name)
            listed = models(name)
            entry['runModelListed'] = None if listed is None else RUN_MODEL in listed
        out['accounts'][name] = entry
    for role in ROLES:
        try:
            value = json.loads((RUN_STATUS / (role + '.agy-account.json')).read_text(encoding='utf-8'))
            out['lastChoices'][role] = {key: value.get(key) for key in ('decidedAt', 'account', 'reason')}
        except (OSError, ValueError, AttributeError):
            out['lastChoices'][role] = None
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


def set_mode(argv):
    require_root()
    if len(argv) != 1 or not valid_mode(argv[0]):
        print('agy-account: mode auto|' + '|'.join(ACCOUNTS), file=sys.stderr)
        return 2
    before = read_mode()
    write_json(MODE_FILE, {'mode': argv[0], 'changedAt': now()}, mode=0o644, owner=('root', 'root'))
    print(json.dumps({'before': before[0], 'beforeIssue': before[1], 'after': read_mode()[0]}))
    return 0


def sync_spare(account, permissions):
    target = config_file(account)
    spare = json.loads(target.read_text(encoding='utf-8')) if target.exists() else {}
    if not isinstance(spare, dict) or 'modelProvider' in spare:
        raise ValueError('UNSAFE_SETTINGS')
    backup = None
    if target.exists():
        name = 'settings.json.bak-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        backup, number = target.with_name(name), 1
        while os.path.lexists(backup):  # two runs in one second must not overwrite the older copy
            number += 1
            backup = target.with_name('%s-%d' % (name, number))
        write_json(backup, spare)
    else:
        target.parent.parent.mkdir(mode=0o700, exist_ok=True)
        target.parent.mkdir(mode=0o700, exist_ok=True)
    spare['useG1Credits'] = False
    spare['permissions'] = permissions
    write_json(target, spare)
    return {'backup': str(backup) if backup else None, 'spareSettingsOk': spare_settings_ok(account),
            'permissionsEqual': permissions_sha(DEFAULT) == permissions_sha(account)}


def sync_settings(argv):
    """Copy permissions only. Keep the original single-account response and per-home backups."""
    choice = argv[0] if argv else SPARE
    if len(argv) > 1 or (choice != '--all' and (choice not in SPARE_ORDER or choice not in ACCOUNTS)):
        print('agy-account: sync-settings [--all|SPARE]', file=sys.stderr)
        return 2
    targets = [name for name in existing_spares() if choice in ('--all', name)]
    if not targets:
        print('agy-account: no eligible spare HOME', file=sys.stderr)
        return 1
    try:
        base = json.loads(config_file(DEFAULT).read_text(encoding='utf-8'))
        if not isinstance(base, dict) or 'modelProvider' in base or not isinstance(base.get('permissions'), dict):
            raise ValueError('UNSAFE_SETTINGS')
    except (OSError, ValueError):
        print('agy-account: refuse - unsafe or unreadable default settings', file=sys.stderr)
        return 1
    results = {}
    for name in targets:
        try:
            results[name] = sync_spare(name, base['permissions'])
        except (OSError, ValueError):
            print('agy-account: refuse - unsafe or unreadable settings for ' + name, file=sys.stderr)
            results[name] = {'error': 'SYNC_FAILED'}
    print(json.dumps(results if choice == '--all' else results[choice]))
    return int(any('error' in result for result in results.values()))


def login(argv):
    """Interactive agy sign-in for one account's HOME (2026-10-22). The person opens the printed URL,
    picks that Google account and pastes the code back. All other HOMEs stay hidden."""
    require_root()
    if len(argv) not in (1, 2) or argv[0] not in ACCOUNTS:
        print('agy-account: login ' + '|'.join(ACCOUNTS) + ' [SSH_CONNECTION]', file=sys.stderr)
        return 2
    home = ACCOUNTS[argv[0]]['home']
    if home.is_symlink():
        print('agy-account: refuse linked HOME', file=sys.stderr)
        return 1
    # A login may remain on disk after its account leaves the rotation.
    # 77unmet is outside the rotation but its HOME may exist on the host; hide it too.
    homes = {**EXTRA_HIDDEN_HOMES, **ACCOUNT_HOMES, **{name: info['home'] for name, info in ACCOUNTS.items()}}
    connection = argv[1] if len(argv) == 2 and re.fullmatch(r'[0-9A-Fa-f:. ]{1,200}', argv[1]) else ''
    term = os.environ.get('TERM', '') if re.fullmatch(r'[A-Za-z0-9.+-]{1,40}', os.environ.get('TERM', '')) else 'xterm-256color'
    command = ['/usr/bin/systemd-run', '--unit=synk-argon-%s-login' % argv[0], '--uid=' + RUN_USER, '--gid=' + RUN_USER,
               '--working-directory=' + str(home), '--pty', '--wait', '--collect',
               '--property=NoNewPrivileges=yes', '--property=ProtectSystem=strict', '--property=ProtectHome=yes',
               '--property=PrivateTmp=yes', '--property=ReadWritePaths=' + str(home),
               # Driveless defaults (/var/lib/synk-argon-*) keep POSIX slashes even when tests run on Windows.
               *['--property=InaccessiblePaths=-' + (str(other) if other.drive else other.as_posix())
                 for name, other in homes.items() if name != argv[0]],
               '--property=UMask=0077',
               '/usr/bin/env', '-i', 'HOME=' + str(home), 'USER=' + RUN_USER, 'LOGNAME=' + RUN_USER,
               'PATH=/usr/local/bin:/usr/bin:/bin', 'TERM=' + term, 'LANG=C.UTF-8', 'AGY_CLI_DISABLE_AUTO_UPDATE=true',
               'SSH_CONNECTION=' + connection, AGY]
    os.execv(command[0], command)


def as_run_user(argv):
    """Rerun this command as the run user (root never reads or writes the run user's own paths)."""
    done = subprocess.run([sys.executable, '-I', os.path.abspath(__file__), *argv], user=RUN_USER, group=RUN_USER,
                          extra_groups=[], cwd='/', check=False,
                          env={'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'TZ': os.environ.get('TZ', 'Asia/Seoul')})
    return done.returncode


def completed_today(record):
    if record.get('status') not in ('complete', 'no-change'):
        return False
    try:
        stamp = datetime.datetime.fromisoformat(record['completedAt'])
        today = datetime.datetime.fromisoformat(now()).astimezone(KST).date()
        return stamp.tzinfo is not None and stamp.astimezone(KST).date() == today
    except (KeyError, TypeError, ValueError, OverflowError):
        return False


def recently_running(record):
    if record.get('status') != 'running':
        return False
    try:
        started = datetime.datetime.fromisoformat(record['startedAt'])
        elapsed = datetime.datetime.fromisoformat(now()) - started
    except (KeyError, TypeError, ValueError, OverflowError):
        return False
    # Allow for the role's 85-minute start and 4-minute stop timeouts.
    return datetime.timedelta(0) <= elapsed < datetime.timedelta(minutes=100)


def catchup_check(argv):
    if len(argv) != 1 or argv[0] not in ROLES:
        return 2
    role = argv[0]
    if runs_as_root():
        return as_run_user(['catchup-check', role])

    try:
        record = json.loads((RUN_STATUS / (role + '.json')).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        record = {}
    if isinstance(record, dict):
        if completed_today(record):
            print(json.dumps({'action': 'skip', 'reason': 'ALREADY_DONE_TODAY', 'role': role}))
            return 10
        if recently_running(record):
            print(json.dumps({'action': 'skip', 'reason': 'ALREADY_RUNNING', 'role': role}))
            return 10

    mode, issue = read_mode()
    if issue:
        print(json.dumps({'action': 'skip', 'reason': issue, 'role': role}))
        return 11
    account, reason, _ = choose(mode, RUN_MODEL)
    if mode == 'auto':
        ready = reason == 'AUTO_77YUHBS_OK' or reason.startswith('AUTO_SWITCH_')
    else:
        ready = reason == 'MODE_' + mode.upper()
    if not ready:
        print(json.dumps({'action': 'skip', 'reason': reason, 'role': role}))
        return 11
    print(json.dumps({'action': 'start', 'account': account, 'reason': reason, 'role': role}))
    return 0


def catchup(argv):
    require_root()
    if len(argv) != 1 or argv[0] not in ROLES:
        return 2
    role = argv[0]
    # Trust only the check's exit code. The unit name always comes from ROLES.
    code = as_run_user(['catchup-check', role])
    if code in (10, 11):
        return 0
    if code != 0:
        return 1
    return subprocess.run(['/usr/bin/systemctl', 'start', '--no-block', UNIT_PREFIX + role + '.service'],
                          check=False).returncode


def main(argv):
    commands = {'launch': launch, 'status': status, 'mode': set_mode, 'sync-settings': sync_settings, 'login': login,
                'catchup-check': catchup_check, 'catchup': catchup}
    if len(argv) < 2 or argv[1] not in commands:
        print(__doc__, file=sys.stderr)
        return 2
    if argv[1] in ('status', 'sync-settings') and runs_as_root():
        return as_run_user(argv[1:])
    return commands[argv[1]](argv[2:])


if __name__ == '__main__':
    sys.exit(main(sys.argv))
