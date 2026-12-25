"""Dedicated GPT slot supervisor. Installed by 일꾼서버.js; SSH stdio is the only transport."""
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import select
import shutil
import signal
import stat
import subprocess as sp
import sys
import tempfile
import time
import uuid

BASE = Path('/opt/synk-worker')
MIRROR = BASE / 'gpt-repo.git'
# Reboot clears the per-boot quarantine together with the RAM homes.
LOCK = BASE / 'gpt-lock'
MARKS = Path('/run/synk-gpt-lock')
RAM = Path('/dev/shm/synk-gpt')
CLI = '/usr/local/bin/codex'
PATH = '/usr/local/bin:/usr/bin:/bin'
GIT = '/usr/local/bin/git'
MB = 1024 * 1024


def require(ok):
    if not ok:
        raise ValueError('invalid')


def send(**fields):
    print(json.dumps(fields, separators=(',', ':')), flush=True)


def live(user):
    r = sp.run(['/usr/bin/pgrep', '-u', user], stdout=sp.DEVNULL)
    return r.returncode != 1


def available(user):
    return not live(user) and not any((d / (user + '.dirty')).exists() for d in (MARKS, LOCK)) and not any(RAM.glob(user + '-*'))


def ready():
    require(Path('/run/synk-gpt.ready').read_text().strip() == '4')
    require(not LOCK.is_symlink() and LOCK.stat().st_uid == 0 and LOCK.stat().st_mode & 0o777 == 0o700)
    require(not MARKS.is_symlink() and MARKS.stat().st_uid == 0 and MARKS.stat().st_mode & 0o777 == 0o700)
    require(not RAM.is_symlink() and RAM.stat().st_uid == 0 and RAM.stat().st_mode & 0o777 == 0o711)
    require(sp.check_output(['stat', '-f', '-c', '%T', RAM]).strip() == b'tmpfs')
    require(not sp.check_output(['/usr/sbin/swapon', '--noheadings']).strip())
    require((MIRROR / 'objects').is_dir())
    require('nameserver 127.0.0.53' in Path('/run/systemd/resolve/stub-resolv.conf').read_text())
    version = sp.check_output([CLI, '--version'], text=True).strip()
    for i in range(1, 5):
        name = 'gpt-worker-' + str(i)
        account = pwd.getpwnam(name)
        require(account.pw_uid > 0 and account.pw_shell == '/usr/sbin/nologin')
        require(os.getgrouplist(name, account.pw_gid) == [account.pw_gid])
        for ipt, dst in [('iptables', '169.254.169.254'), ('ip6tables', 'fd20:ce::254')]:
            sp.check_call(['/usr/sbin/' + ipt, '-C', 'OUTPUT', '-m', 'owner',
                           '--uid-owner', name, '-d', dst, '-j', 'REJECT'])
    return version


def lease(accounts):
    until = time.monotonic() + 20
    acct = None
    held = False
    waiting = None
    while time.monotonic() < until:
        if not held:
            for account in accounts:
                acct = open(LOCK / ('acct-' + account), 'a')
                try:
                    fcntl.flock(acct, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    held = True
                    break
                except BlockingIOError:
                    acct.close()
        if not held:
            if waiting != 'account':
                send(wait='account')
                waiting = 'account'
            time.sleep(.2)
            continue
        for i in range(1, 5):
            name = 'gpt-worker-' + str(i)
            fd = open(LOCK / name, 'a')
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                if available(name):
                    return name, fd, acct, account
            except BlockingIOError:
                pass
            fd.close()
        if waiting != 'slot':
            send(wait='slot')
            waiting = 'slot'
        time.sleep(.2)
    send(error='slot_busy_timeout' if held else 'account_lease_timeout')
    sys.exit(1)


def as_user(name, home):
    entry = pwd.getpwnam(name)
    return dict(user=entry.pw_uid, group=entry.pw_gid, extra_groups=[],
                env={'HOME': str(home), 'PATH': PATH, 'LANG': 'C.UTF-8', 'GIT_TERMINAL_PROMPT': '0'})


def path_in(root, rel):
    require(isinstance(rel, str) and not rel.startswith('/') and '\\' not in rel)
    p = root
    for s in rel.split('/'):
        require(s and s not in ('.', '..') and s.casefold() != '.git')
        p = p / s
        require(not p.is_symlink())
    return p


def inventory(root):
    result = {}
    def walk(p):
        with os.scandir(p) as entries:
            for entry in entries:
                if entry.name == 'node_modules' or p == root and entry.name == '.git':
                    continue
                f = Path(entry.path)
                if entry.is_dir(follow_symlinks=False):
                    walk(f)
                else:
                    st = entry.stat(follow_symlinks=False)
                    result[str(f.relative_to(root))] = [st.st_ino, st.st_ctime_ns, st.st_mode]
    walk(root)
    return result


def changes(root, before):
    after = inventory(root)
    files = []
    skipped = []
    total = 0
    # Only new build caches can be ignored. Always inspect existing and tracked files.
    new = set(after) - set(before)
    ignored = set()
    if new:
        check = sp.run([GIT, 'check-ignore', '-z', '--stdin'], cwd=root,
                       input=b''.join(os.fsencode(p) + b'\0' for p in new), stdout=sp.PIPE)
        require(check.returncode in (0, 1))
        ignored = {os.fsdecode(p) for p in check.stdout.split(b'\0') if p}
    for rel in sorted((set(before) | set(after)) - ignored):
        if before.get(rel) == after.get(rel):
            continue
        f = root / rel
        if rel not in after:
            # A folder swapped for a link hides its files. That is not a deletion.
            if os.path.realpath(f.parent) == str(f.parent):
                files.append(dict(path=rel, status='D'))
            else:
                skipped.append(rel)
            continue
        # One link or oversized file must not cost the rest of the work.
        st = f.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1 or st.st_size > 20 * MB or total + st.st_size > 50 * MB:
            skipped.append(rel)
            continue
        total += st.st_size
        data = path_in(root, rel).read_bytes()
        mode = '100755' if st.st_mode & 0o111 else '100644'
        files.append(dict(path=rel, status='M' if rel in before else 'A', size=len(data), mode=mode,
                          data=base64.b64encode(data).decode(), sha256=hashlib.sha256(data).hexdigest()))
    return dict(files=files, skipped=skipped)


def stage(kind):
    # All Git and workspace file operations run unprivileged, including collection.
    root = Path.cwd()
    data = json.load(sys.stdin)
    if kind == 'prepare':
        sp.check_call([GIT, 'clone', '-q', '--shared', '--no-checkout', MIRROR, '.'])
        sp.check_call([GIT, 'checkout', '-q', '--detach', data['head']])
        for rel in data['deletes']:
            path_in(root, rel).unlink(missing_ok=True)
        for f in data['writes']:
            target = path_in(root, f['path'])
            buf = base64.b64decode(f['data'], validate=True)
            require(hashlib.sha256(buf).hexdigest() == f['sha256'])
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(buf)
            target.chmod(0o755 if f['mode'] == '100755' else 0o644)
        sub = path_in(root, data['sub']) if data['sub'] else root
        require(sub.is_dir())
        send(before=inventory(root), git=inventory(root / '.git'))
    else:
        send(committed=inventory(root / '.git') != data['git'], **changes(root, data['before']))


def execute(user, root, home, task, unit):
    effort = task['effort']
    require(effort in ('low', 'medium', 'high', 'xhigh', 'max', 'ultra'))
    wall, idle = task['wall'], task['idle']
    require(0 <= wall <= 21600 and 60 <= idle <= 7200)
    cwd = root / task['sub']
    args = ['systemd-run', '--quiet', '--wait', '--pipe', '--collect', '--unit=' + unit,
            '--uid=' + user, '--gid=' + user, '--working-directory=' + str(cwd),
            '-p', 'KillMode=control-group', '-p', 'TimeoutStopSec=5', '-p', 'NoNewPrivileges=yes',
            # GCE's default resolver shares the metadata address, denied to every worker UID.
            # Use the loopback stub for this mount namespace only; keep both firewall rules intact.
            '-p', 'BindReadOnlyPaths=/run/systemd/resolve/stub-resolv.conf:/etc/resolv.conf',
            '-p', 'ProtectHome=yes', '-p', 'PrivateTmp=yes', '-p', 'ProtectSystem=strict',
            '-p', 'ReadWritePaths=' + str(root) + ' ' + str(home),
            '-p', 'ReadOnlyPaths=' + str(root / '.git'), '-p', 'LimitCORE=0',
            '/usr/bin/env', '-i', 'HOME=' + str(home), 'CODEX_HOME=' + str(home / '.codex'),
            'PATH=' + PATH, 'LANG=C.UTF-8', 'GIT_OPTIONAL_LOCKS=0', 'PYTHONDONTWRITEBYTECODE=1', 'USER=' + user,
            CLI, 'exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check',
            '--json', '-o', str(home / 'last.txt'), '-s', 'workspace-write', '-C', str(cwd), '-m', 'gpt-6.3-astra',
            '-c', 'approval_policy="never"', '-c', 'model_reasoning_effort="' + effort + '"', '-']
    start = last = time.monotonic()
    with tempfile.TemporaryFile(dir=home) as prompt:
        prompt.write(task['prompt'].encode())
        prompt.seek(0)
        proc = sp.Popen(args, stdin=prompt, stdout=sp.PIPE, stderr=sp.STDOUT)
        output = bytearray()
        try:
            while True:
                now = time.monotonic()
                if now - last > idle or (wall and now - start > wall):
                    return dict(code=1, error='timeout')
                readable = select.select([proc.stdout, sys.stdin.buffer], [], [], 1)[0]
                if sys.stdin.buffer in readable and not os.read(0, 1):
                    raise EOFError()
                if proc.stdout in readable:
                    chunk = os.read(proc.stdout.fileno(), 65536)
                    if not chunk:
                        break
                    last = time.monotonic()
                    output.extend(chunk)
                    if len(output) > 4 * MB:
                        del output[:MB]
            rc = proc.wait(timeout=10)
        finally:
            if proc.poll() is None:
                sp.run(['systemctl', 'stop', unit], timeout=20, stdout=sp.DEVNULL)
                proc.wait(timeout=15)
        messages = []
        for line in output.splitlines():
            try:
                event = json.loads(line)
            except (ValueError, UnicodeError):
                continue
            item = event.get('item') or {}
            if event.get('type') == 'item.completed' and item.get('type') == 'agent_message':
                messages.append(item.get('text', ''))
        if not rc and not messages:
            out = sp.run(['/usr/bin/head', '-c', '65536', home / 'last.txt'], stdout=sp.PIPE,
                         timeout=5, **as_user(user, home))
            if out.returncode == 0 and out.stdout:
                messages.append(out.stdout.decode(errors='replace'))
        if rc or not messages:
            err = output.decode(errors='ignore').lower()
            reason = next((x for x in ['usage limit', 'rate limit', 'unauthorized', 'not supported',
                                       '403', '401', '429', '400 bad request', '503', '502', 'unexpected status',
                                       'websocket', 'failed to connect', 'name resolution', 'timed out',
                                       'disconnected', 'stream closed', 'cloudflare', 'sandbox',
                                       'unsupported', 'authentication', 'permission denied',
                                       'not found', 'invalid', 'failed to start'] if x in err), 'exec')
            return dict(code=3 if 'limit' in reason else 1, error=reason, rc=rc)
        return dict(code=0, message=messages[-1][:65536])


def job(user, head, key):
    dirty = MARKS / (user + '.dirty')
    dirty.touch(exist_ok=False)
    unit = 'synk-gpt-' + uuid.uuid4().hex
    root = home = None
    try:
        root = Path(tempfile.mkdtemp(dir=BASE / 'gpt-jobs', prefix=user + '-'))
        home = Path(tempfile.mkdtemp(dir=RAM, prefix=user + '-'))
        account = pwd.getpwnam(user)
        kwargs = as_user(user, home)
        require(not live(user))
        for p in (root, home):
            os.chown(p, account.pw_uid, account.pw_gid)
        def workspace(kind, data):
            return json.loads(sp.check_output(['/usr/bin/python3', '-I', __file__, kind],
                cwd=root, input=json.dumps(data).encode(), timeout=600, **kwargs))
        send(ready=True, slot=int(user[-1]), account=key)
        signal.alarm(180)
        payload = json.loads(sys.stdin.buffer.readline(150 * MB))
        signal.alarm(0)
        payload['head'] = head
        before = workspace('prepare', payload)
        send(prepared=True)
        signal.alarm(90)
        task = json.loads(sys.stdin.buffer.readline(8 * MB))
        signal.alarm(0)
        task['sub'] = payload['sub']
        # The slot is still empty. Materialize the login only at exec time.
        require(not live(user))
        auth = base64.b64decode(task.pop('auth'), validate=True)
        require(0 < len(auth) < MB)
        sp.run(['/usr/bin/python3', '-I', '-c',
                'import sys,os;os.umask(0o077);os.mkdir(".codex");open(".codex/auth.json","xb").write(sys.stdin.buffer.read())'],
               cwd=home, input=auth, check=True, **kwargs)
        try:
            result = execute(user, root, home, task, unit)
        finally:
            if live(user):
                sp.run(['systemctl', 'stop', unit], timeout=20, stdout=sp.DEVNULL)
            shutil.rmtree(home)
            require(not live(user))
        # Unfinished work comes back too. The PC keeps it as a patch instead of applying it.
        result.update(workspace('collect', before))
        return result
    finally:
        signal.alarm(0)
        if home and home.exists():
            shutil.rmtree(home)
        require(not live(user))
        if root and root.exists():
            shutil.rmtree(root)
        require(not (home and home.exists()) and not (root and root.exists()))
        dirty.unlink()


def abort(*_):
    raise InterruptedError()


def main():
    os.umask(0o077)
    require(os.getuid() == 0)
    for sig in (signal.SIGALRM, signal.SIGHUP, signal.SIGTERM):
        signal.signal(sig, abort)
    version = ready()
    if sys.argv[1] == 'check':
        send(version=version, cli=CLI, slots=4, free=sum(available('gpt-worker-' + str(i)) for i in range(1, 5)))
        return
    head, account = sys.argv[1:]
    require(re.fullmatch('[0-9a-f]{40}', head) and re.fullmatch('[0-9a-f]{64}(,[0-9a-f]{64}){0,31}', account))
    runner = dict(as_user('runner', '/nonexistent'), umask=0o022)
    git = [GIT, '-C', MIRROR]
    def exists():
        return sp.run([*git, 'cat-file', '-e', head + '^{commit}'], **runner).returncode == 0
    if not exists():
        sp.run([*git, 'fetch', '-q', '--no-tags', 'origin', '+refs/heads/master:refs/remotes/origin/master'],
               timeout=15, **runner)
        if not exists():
            send(error='head_unavailable')
            return
    # Use the same shared power-off interlock as the existing eight slots.
    power = os.open(BASE / 'claude-lock' / 'coding.lock', os.O_RDONLY | os.O_NOFOLLOW)
    require(stat.S_ISREG(os.fstat(power).st_mode))
    fcntl.flock(power, fcntl.LOCK_SH | fcntl.LOCK_NB)
    user, slot_fd, account_fd, key = lease(account.split(','))
    result = job(user, head, key)
    send(clean=True, **result)


if __name__ == '__main__':
    if len(sys.argv) == 2 and sys.argv[1] in ('prepare', 'collect') and os.getuid() != 0:
        stage(sys.argv[1])
    else:
        try:
            main()
        except Exception:
            send(error='supervisor_failed')
            sys.exit(1)
