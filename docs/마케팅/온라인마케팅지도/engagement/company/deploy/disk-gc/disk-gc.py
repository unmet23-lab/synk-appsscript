#!/usr/bin/python3
"""SYNK 회사 주 노드의 옛 배포본 폴더 정리(2026-12-17).

유호님 12-17 「웅 그렇게 해」: 주 서버에 매일 새벽 옛 배포본을 정리하는 예약을 두어, 최신 20개만 남기고
그보다 오래된 배포본 폴더는 지운다. 원문과 설치는 같은 폴더의 README.md. 설치본은 고치지 말고 원문을 고쳐 다시 설치한다.

- 지우는 것은 <base>/releases 바로 아래 12자리 16진수 이름의 폴더뿐이다. 숨은 이름, 고리, 다른 이름은 세지도 지우지도 않는다.
  이 대본이 되돌리며 남긴 별칭 고리(원장에 적힌 것)만 가리키던 판이 없어지면 치운다.
- 폴더 시각(새 판을 놓을 때 정해지고 그 뒤로 바뀌지 않는다) 순으로 최신 N개를 남긴다. 지금 판(current)이 그 안에 없으면 아무것도 지우지 않는다.
  이 확인은 폴더 하나를 지울 때마다 다시 한다(지난 실행이 남긴 폴더를 마저 지울 때도).
- 고리, 설정 파일, 컨테이너 마운트, 모든 마운트 이름공간, 열린 파일이 가리키는 판은 남긴다. 확인하지 못하면 그날은 지우지 않는다.
- 배포, 백업, 복구 유닛이 돌거나 교체 잠금이 잡혔거나 새 판을 놓는 중이면 조용해질 때까지 기다리고, 끝내 조용해지지 않으면 다음 날로 넘긴다.
  잠금은 쥐지 않는다(교체 잠금을 쥐면 1분 건강 검사가 HA_DEPLOY_IN_PROGRESS로 깨진다).
- 지울 폴더는 원장에 적고 숨은 이름으로 옮긴 뒤 한 번 더 확인하고 지운다. 그 확인에서 걸리면(확인이 깨져도) 원래 이름으로 되돌리고,
  숨은 이름 자리에는 원래 판을 가리키는 고리(별칭)를 남긴다. 원래 자리에 고리를 먼저 놓고 두 자리를 한 번에 맞바꾸므로 숨은 경로는
  한순간도 비지 않고, 숨은 경로를 적어 둔 글도 끊기지 않는다. 다만 되돌리기가 먼저라, 고리를 놓지 못하거나 맞바꾸지 못하면 별칭 없이
  되돌린다(그때만 숨은 경로가 끊긴다). 숨은 이름으로 잡힌 참조는 원래 판 이름의 참조로 접어 세므로, 되돌린 판은
  그 참조가 있는 동안 지워지지 않는다. 별칭은 그 판을 지울 때 함께 치운다.
  끊기면 다음 실행이 맨 먼저 확인을 끝내지 못한 폴더를 조건 없이 되돌리고, 지우던 폴더는 최신 확인 뒤에 마저 지운다.
- 파일 권한은 바꾸지 않는다. 12-17 하드 링크 묶기 뒤로 옛 판과 남길 판이 같은 파일을 나눠 쓰므로, chmod 하면 남길 판의
  0444 검사(verify_release)가 깨진다. root는 0555 폴더 안의 0444 파일도 그대로 지운다.
"""
import argparse
import ctypes
import datetime
import errno
import json
import os
import re
import stat
import subprocess
import sys
import time

# 이름 꼴은 fullmatch로만 본다(정규식의 $는 끝 줄바꿈 앞에서도 맞는다).
HEX12 = re.compile(r'[0-9a-f]{12}')
STAGE_TMP = re.compile(r'\.[0-9a-f]{12}-light-[0-9a-f]{32}')  # .tmp/company-release-light/py/stage.py가 판을 놓는 동안의 임시 폴더
BUSY_UNIT = re.compile(r'[^ ]*(backup|restore|-dr(-|\.)|rearm|release|deploy|maintenance|disarm|light-swap|light-test)')
GC_PREFIX = '.gc-removing-'
STAGED = re.compile(r'\.gc-removing-([0-9a-f]{12})-([0-9]+)')
MIN_KEEP = 5
DEPLOY_LOCK = '/run/lock/synk-ha-deploy.lock'
# 판 경로를 적어 둘 만한 곳: 폴더는 훑고 파일은 그 파일만 본다. 고리는 가리키는 파일의 글까지 본다.
CONFIG_DIRS = ('/etc/synk', '/etc/systemd/system', '/run/systemd/system', '/usr/lib/systemd/system', '/usr/local/sbin',
               '/usr/local/bin', '/etc/docker', '/etc/caddy', '/etc/cron.d', '/etc/crontab', '/var/spool/cron')
# systemd가 유닛의 마운트 이름공간을 짓는 동안 뿌리를 잠깐 붙여 두는 자리. 다 지으면 /로 옮긴다(12-17 주 노드 실측).
UNIT_ROOT = '/run/systemd/unit-root'
NO_TARGET = (errno.ENOENT, errno.ENOTDIR, errno.ELOOP)  # 고리가 가리키는 파일이 없다(끊긴 고리, 고리 고리)
TAG = 'SYNK_COMPANY_DISK_GC'
OWNER_UID = 0  # 판 폴더와 그 위 폴더의 주인. 시험만 root 아닌 리눅스(CI)에서 자기 uid로 바꾼다.


class Stop(Exception):
    """확인하지 못했거나 지우면 안 되는 상태. 더 지우지 않고 멈춘다."""


class Refs(dict):
    """쓰는 곳 표 {판 이름: 까닭(4개까지)}. 숨은 이름(옮겨 둔 판)으로 잡힌 참조는 원래 판 이름으로 접어 적는다.
    그래서 옮긴 판을 되돌리면 그 참조가 있는 동안 원래 이름으로 지켜진다."""

    def add(self, name, why):
        m = STAGED.fullmatch(name)
        if m:
            name = m.group(1)
        reasons = self.setdefault(name, [])
        if len(reasons) < 4 and why not in reasons:
            reasons.append(why)


def newer_count(rows, name, mtime):
    """판 줄(최신 순)에서 (시각, 이름)이 이 판보다 새 것의 수. keep보다 작으면 이 판은 최신 keep 안이다."""
    return sum(1 for n, m in rows if (m, n) > (mtime, name))


def proc_gone(base):
    """프로세스가 그사이 끝났거나 좀비(붙든 것이 없다)인가. 확인하지 못하면 OSError를 그대로 올린다."""
    try:
        with open(os.path.join(base, 'stat'), 'rb') as f:
            s = f.read()
    except (FileNotFoundError, ProcessLookupError):
        return True
    i = s.rfind(b')')
    return i >= 0 and s[i + 2:i + 3] in (b'Z', b'X')


def gone_soon(base, tries=10, pause=0.05):
    """proc_gone과 같되, 아직 살아 있으면 잠깐씩 다시 본다(최대 약 0.5초). 끝나는 중인 프로세스는 연 파일, 작업 폴더,
    마운트 이름공간을 먼저 놓고 조금 뒤에 좀비가 되므로, 그 틈에 읽으면 ENOENT 말고도 EINVAL(좀비의 mountinfo)이나
    EACCES(거둬진 뒤의 고리)가 난다. 그동안 끝났거나 좀비가 되면 True. 확인하지 못하면 OSError를 그대로 올린다."""
    for i in range(tries):
        if proc_gone(base):
            return True
        if i + 1 < tries:
            time.sleep(pause)
    return False


def same_release(a, b):
    """두 폴더가 같은 판인가(판 기록 바이트가 같다). 판 이름이 판 기록의 해시라 같은 이름이면 같아야 한다."""
    try:
        if not stat.S_ISDIR(os.lstat(b).st_mode):
            return False
        with open(os.path.join(a, 'release-manifest.json'), 'rb') as f, \
                open(os.path.join(b, 'release-manifest.json'), 'rb') as g:
            return f.read() == g.read()
    except FileNotFoundError:
        return False


def utc(ts=None):
    t = datetime.datetime.fromtimestamp(time.time() if ts is None else ts, datetime.timezone.utc)
    return t.strftime('%Y-%m-%dT%H:%M:%SZ')


def unesc(s):
    """mountinfo가 8진수로 적은 공백·탭·줄바꿈·역슬래시를 푼다."""
    return re.sub(r'\\([0-7]{3})', lambda m: chr(int(m.group(1), 8)), s)


def under(path, top):
    """path가 top 아래면 top 바로 밑의 이름, 아니면 None."""
    if path.endswith(' (deleted)'):
        path = path[:-len(' (deleted)')]
    if not path.startswith(top + '/'):
        return None
    return path[len(top) + 1:].split('/', 1)[0] or None


def ancestor_or_same(a, b):
    """a가 b 자신이거나 b의 조상 폴더인가(/ 포함)."""
    a = a.rstrip('/') or '/'
    return a == b or a == '/' or b.startswith(a + '/')


def lock_held(locks_text, key):
    return any((' ' + key + ' ') in line for line in locks_text.splitlines())


def names_in_file(path, names):
    """파일 글에 든 판 이름. 크기와 상관없이 1MiB씩 읽고, 조각 경계에 걸친 이름도 잡도록 앞 조각 끝 11글자를 잇는다."""
    found, tail = set(), ''
    with open(path, 'rb') as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                return found
            text = tail + chunk.decode('latin-1')
            found.update(n for n in names if n not in found and n in text)
            tail = text[-11:]


def releases_mount(text, releases):
    """우리 이름공간의 mountinfo 글에서 판 폴더가 든 마운트(같은 자리에 겹쳐 붙었으면 맨 위)의 장치와,
    그 파일시스템 안에서 판 폴더의 경로. 판 폴더가 따로 붙인 볼륨, tmpfs, btrfs 서브볼륨 위에 있어도 맞게 낸다."""
    best = None
    for line in text.splitlines():
        f = line.split(' ')
        if len(f) < 5:
            continue
        at = unesc(f[4])
        if at == '/' or releases == at or releases.startswith(at.rstrip('/') + '/'):
            if best is None or len(at) >= len(best[1]):
                best = (f, at)
    if best is None:
        raise Stop('NO_MOUNT_FOR_RELEASES')
    f, at = best
    tail = releases if at == '/' else releases[len(at):]
    return f[2], (unesc(f[3]).rstrip('/') + tail) or '/'


def settled(path):
    """systemd가 이름공간을 짓는 동안 잠깐 쓰는 자리(UNIT_ROOT 아래)의 경로를 다 지은 뒤의 경로로 바꾼다."""
    if path == UNIT_ROOT or path.startswith(UNIT_ROOT + '/'):
        return path[len(UNIT_ROOT):] or '/'
    return path


def exposed_at(root, at, rel):
    """마운트 한 줄(파일시스템 안의 root를 at에 붙임)에서 파일시스템 안의 경로 rel이 보이는 자리. rel이 root 아래가 아니면 None."""
    r = root.rstrip('/')
    if rel != root and not rel.startswith(r + '/'):
        return None
    return (at.rstrip('/') + rel[len(r):]).rstrip('/') or '/'


def scan_mountinfo(namespaces, own_ns, dev, rel, releases, add):
    """namespaces: {이름공간: mountinfo 글}. dev와 rel은 판 폴더가 든 파일시스템과 그 안의 경로다.
    판 하나(나 그 안)를 물린 곳은 add로 남기고, 판 폴더 전체나 그 조상을 판 폴더와 다른 자리에 보여 주는 마운트가 있으면 Stop.
    판 폴더를 같은 자리에 보여 주는 마운트(뿌리 파일시스템, 따로 붙인 /opt나 /opt/synk 볼륨, btrfs 서브볼륨, systemd 격리 설정이
    제자리에 다시 붙인 것)는 같은 모습이라 본다. systemd가 유닛을 띄우며 이름공간을 짓는 동안 UNIT_ROOT 아래에 잠깐 붙인 것은
    다 지은 뒤의 자리로 본다. 다른 이름공간에서 판 폴더 자리를 다른 파일시스템으로 덮은 것(InaccessiblePaths 등)은
    이 노드의 파일을 건드리지 않으므로 넘기고, 판 안쪽 자리를 마운트 자리로 쓰는 것은 어느 이름공간이든 그 판을 남긴다."""
    for ns, text in namespaces.items():
        for line in text.splitlines():
            f = line.split(' ')
            if len(f) < 5:
                continue
            mdev, root, at = f[2], unesc(f[3]), unesc(f[4])
            if mdev == dev:
                name = under(root, rel)
                if name:
                    add(name, 'mount')
                else:
                    seen = exposed_at(root, settled(at), rel)
                    if seen is not None and seen != releases:
                        raise Stop('RELEASES_OR_ANCESTOR_BIND_MOUNTED ' + root + ' -> ' + at)
            if ns == own_ns and at == releases:
                raise Stop('RELEASES_IS_A_MOUNTPOINT')
            # 판 안쪽 자리를 마운트 자리로 쓰는 판은 어느 이름공간이든 남긴다(지우면 커널이 그 마운트를 뗀다).
            name = under(settled(at), releases)
            if name:
                add(name, 'mountpoint')


RENAME_NOREPLACE, RENAME_EXCHANGE = 1, 2


def renameat2(src, dst, flags):
    lib = ctypes.CDLL(None, use_errno=True)
    fn = lib.renameat2
    fn.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    fn.restype = ctypes.c_int
    if fn(-100, os.fsencode(src), -100, os.fsencode(dst), flags) != 0:  # AT_FDCWD
        e = ctypes.get_errno()
        raise OSError(e, os.strerror(e), dst)


def rename_noreplace(src, dst):
    if sys.platform.startswith('linux'):
        renameat2(src, dst, RENAME_NOREPLACE)
    else:
        if os.path.lexists(dst):
            raise FileExistsError(errno.EEXIST, os.strerror(errno.EEXIST), dst)
        os.rename(src, dst)


def points_to(p, target):
    """p가 글 target을 가리키는 고리인가(고리가 아니거나 없으면 False)."""
    try:
        return os.readlink(p) == target
    except OSError:
        return False


def put_back(staged, dst):
    """옮겨 둔 폴더(staged)를 원래 자리(dst)로 되돌리고 staged 자리에는 원래 판을 가리키는 고리(별칭)를 남긴다.
    원래 자리에 자기 이름을 가리키는 고리(자리 고리)를 먼저 놓아 자리를 차지한 뒤 두 자리를 한 번에 맞바꾸므로, staged 경로는
    한순간도 비지 않는다(그 경로를 적어 둔 글이 끊기지 않게). 지난 실행이 맞바꾸기 전에 끊겨 남긴 자리 고리는 이어서 쓴다.
    되돌리기가 별칭보다 먼저다: 자리 고리를 놓지 못하거나(디스크가 참 등) 맞바꾸지 못하면 자리 고리를 치우고 별칭 없이 옮기기만 한다
    (그때만 staged 경로가 끊긴다). 원래 자리에 다른 것이 있으면 FileExistsError, 별칭 없이 옮기기마저 못 하면 OSError.
    별칭을 남겼으면 True. 리눅스 밖(시험)에서는 고리 없이 옮기기만 하고 False."""
    if not sys.platform.startswith('linux'):
        rename_noreplace(staged, dst)
        return False
    name = os.path.basename(dst)
    try:
        os.symlink(name, dst)
    except FileExistsError:
        if not points_to(dst, name):
            raise  # 자리 충돌: 원래 자리에 진짜 것이 있다
    except OSError:
        rename_noreplace(staged, dst)
        return False
    try:
        renameat2(staged, dst, RENAME_EXCHANGE)
        return True
    except OSError:
        pass
    if points_to(dst, name):
        os.unlink(dst)
    rename_noreplace(staged, dst)
    return False


def run(cmd, timeout):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    return p.stdout if p.returncode == 0 else None


class GC:
    def __init__(self, a):
        self.base = a.base.rstrip('/') or '/'
        self.R = os.path.join(self.base, 'releases')
        self.current = os.path.join(self.base, 'current')
        self.node_json = a.node_json or None
        self.state = a.state_dir
        self.ledger = os.path.join(a.state_dir, 'staged.tsv')
        self.keep = a.keep
        self.dry = a.dry_run
        self.config_dirs = [d for d in a.config_dirs.split(os.pathsep) if d]  # 리눅스는 쌍점, Windows는 쌍반점
        self.docker = a.docker
        self.proc = '/proc'
        self.poll = 60
        self.deadline = time.monotonic() + a.wait_minutes * 60
        self.rep = {'startedAt': utc(), 'keep': a.keep, 'dryRun': a.dry_run, 'deleted': [], 'skipped': {},
                    'leftovers': [], 'aliasesRemoved': [], 'status': 'running'}

    # ---- 바쁨: 기다리고, 끝내 바쁘면 다음 날로 넘긴다
    def units_busy(self):
        out = run(['systemctl', 'list-units', '--no-legend', '--plain', '--all',
                   '--state=active,activating,deactivating,reloading', 'synk-*.service'], 30)
        if out is None:
            return 'UNITS_UNREADABLE'
        for line in out.splitlines():
            u = line.strip().split(' ', 1)[0]
            # 백업 신선도 감시(-watch)는 몇 초 읽기만 하므로 바쁨으로 치지 않는다.
            if BUSY_UNIT.match(u) and not u.endswith('-watch.service'):
                return 'unit ' + u
        return None

    def lock_busy(self):
        try:
            s = os.stat(DEPLOY_LOCK)
        except FileNotFoundError:
            return None
        key = '%02x:%02x:%d' % (os.major(s.st_dev), os.minor(s.st_dev), s.st_ino)
        try:
            with open('/proc/locks', encoding='utf-8', errors='surrogateescape') as f:
                text = f.read()
        except OSError:
            return 'LOCKS_UNREADABLE'
        return 'deploy lock' if lock_held(text, key) else None

    def staging_busy(self):
        for n in os.listdir(self.R):
            if STAGE_TMP.fullmatch(n):
                return 'staging ' + n
        return None

    def busy(self):
        return self.units_busy() or self.lock_busy() or self.staging_busy()

    def wait_quiet(self):
        while True:
            why = self.busy()
            if not why:
                return True
            self.rep['lastBusy'] = why
            if time.monotonic() + self.poll > self.deadline:
                if why.endswith('_UNREADABLE'):  # 유닛이나 잠금을 끝내 읽지 못한 것은 바쁨이 아니라 점검 장애다
                    raise Stop(why)
                return False
            time.sleep(self.poll)

    # ---- 모양: 하나라도 어긋나면 지우지 않는다
    def check_layout(self):
        if self.keep < MIN_KEEP:
            raise Stop('KEEP_TOO_SMALL %d' % self.keep)
        for p in (self.base, self.R):
            s = os.lstat(p)
            if not stat.S_ISDIR(s.st_mode):
                raise Stop('NOT_A_REAL_DIR ' + p)
            if os.name == 'posix' and (s.st_uid != OWNER_UID or s.st_mode & 0o022):
                raise Stop('UNSAFE_DIR ' + p)

    def current_name(self):
        target = os.path.realpath(self.current)
        name = os.path.basename(target)
        if os.path.dirname(target) != os.path.realpath(self.R) or not HEX12.fullmatch(name):
            raise Stop('CURRENT_SHAPE ' + target)
        try:
            s = os.lstat(os.path.join(self.R, name))
        except FileNotFoundError:
            raise Stop('CURRENT_MISSING ' + name)
        if not stat.S_ISDIR(s.st_mode):
            raise Stop('CURRENT_NOT_A_DIR ' + name)
        return name

    def node_check(self, cur):
        if not self.node_json:
            return
        try:
            with open(self.node_json, encoding='utf-8') as f:
                node = json.load(f)
        except (OSError, ValueError) as e:
            raise Stop('NODE_JSON_UNREADABLE ' + type(e).__name__)
        if node.get('releaseRoot') != os.path.join(self.R, cur):
            raise Stop('NODE_NOT_ON_CURRENT ' + str(node.get('releaseRoot')))

    def release_rows(self):
        rows = []
        for e in os.scandir(self.R):
            if HEX12.fullmatch(e.name) and e.is_dir(follow_symlinks=False):
                rows.append((e.name, e.stat(follow_symlinks=False).st_mtime))
        if any(m > time.time() + 3600 for _, m in rows):
            raise Stop('FUTURE_MTIME')
        rows.sort(key=lambda r: (r[1], r[0]), reverse=True)
        return rows

    def newest_check(self):
        """모양, 지금 판, 노드 기록을 보고 지금 판이 최신 keep 안인지 확인한다. (판 줄, 지금 판)을 낸다."""
        self.check_layout()
        rows = self.release_rows()
        cur = self.current_name()
        self.node_check(cur)
        names = [n for n, _ in rows]
        if cur not in names[:self.keep]:
            raise Stop('CURRENT_NOT_AMONG_NEWEST %d' % (names.index(cur) if cur in names else -1))
        return rows, cur

    # ---- 쓰는 곳: {이름: 까닭} — 확인하지 못하면 Stop
    def link_refs(self, add):
        for e in os.scandir(self.base):
            if e.is_symlink():
                real = os.path.realpath(e.path)
                if ancestor_or_same(real, self.R):
                    raise Stop('LINK_TO_RELEASES_OR_ANCESTOR ' + e.name)
                name = under(real, os.path.realpath(self.R))
                if name:
                    add(name, 'link ' + e.name)

    def config_refs(self, add, names):
        real_r = os.path.realpath(self.R)

        def check(p):
            try:
                s = os.lstat(p)
                if stat.S_ISLNK(s.st_mode):
                    real = os.path.realpath(p)
                    name = under(real, real_r) or under(real, self.R)
                    if name:
                        add(name, 'config link ' + p)
                    target = os.readlink(p)
                    for n in names:
                        if n in target:
                            add(n, 'config ' + p)
                    try:
                        ts = os.stat(p)  # 고리가 가리키는 대상(검사 폴더 밖이라도)
                    except OSError as e:
                        if e.errno in NO_TARGET:  # 끊긴 고리, 고리 고리: 읽을 글이 없다
                            return
                        raise
                    if not stat.S_ISREG(ts.st_mode):
                        return
                    found = names_in_file(p, names)  # 가리키는 파일의 글
                elif stat.S_ISREG(s.st_mode):
                    found = names_in_file(p, names)
                else:
                    return
            except FileNotFoundError:  # 훑는 사이 사라진 파일
                return
            except OSError as e:
                raise Stop('CONFIG_UNREADABLE ' + p + ' ' + type(e).__name__)
            for n in found:
                add(n, 'config ' + p)

        for top in self.config_dirs:
            try:
                ls = os.lstat(top)
                is_dir = stat.S_ISDIR((os.stat(top) if stat.S_ISLNK(ls.st_mode) else ls).st_mode)
            except OSError as e:
                if e.errno in NO_TARGET:
                    if os.path.islink(top):
                        check(top)  # 끊긴 고리라도 그 글은 본다
                    continue
                raise Stop('CONFIG_UNREADABLE ' + top + ' ' + type(e).__name__)
            if stat.S_ISLNK(ls.st_mode):
                check(top)  # 시작점이 고리면 그 글과(파일이면) 가리키는 파일의 글을 본다
            if is_dir:
                # 시작점이 폴더나 폴더를 가리키는 고리면 그 안을 훑는다. 안쪽의 폴더 고리는 따라 들어가지 않고
                # (/나 /proc를 가리키면 끝없이 훑게 된다) 고리 자체의 글과 가리키는 자리만 본다.
                for d, dirs, files in os.walk(top, onerror=self._walk_error):
                    for fn in dirs + files:
                        check(os.path.join(d, fn))
            elif not stat.S_ISLNK(ls.st_mode):
                check(top)

    @staticmethod
    def _walk_error(e):
        if isinstance(e, FileNotFoundError):  # 훑는 사이 사라진 폴더(임시 유닛 등)
            return
        raise Stop('CONFIG_UNREADABLE ' + str(getattr(e, 'filename', '')) + ' ' + type(e).__name__)

    def docker_refs(self, add):
        out = run([self.docker, 'ps', '-aq', '--no-trunc'], 60)
        if out is None:
            raise Stop('DOCKER_PS_UNREADABLE')
        ids = out.split()
        if not ids:
            return
        out = run([self.docker, 'inspect', '--type', 'container', '--format',
                   '{{range .Mounts}}{{println .Source}}{{end}}', *ids], 60)
        if out is None:
            raise Stop('DOCKER_INSPECT_UNREADABLE')
        links = [e.path for e in os.scandir(self.base) if e.is_symlink()]
        real_r = os.path.realpath(self.R)
        for src in out.splitlines():
            src = src.strip()
            if not src:
                continue
            for p in {src.rstrip('/') or '/', os.path.realpath(src)}:
                if ancestor_or_same(p, self.R) or ancestor_or_same(p, real_r):
                    raise Stop('CONTAINER_MOUNTS_RELEASES_OR_ANCESTOR ' + p)
                for link in links:
                    if p == link or p.startswith(link + '/'):
                        # 고리를 물린 컨테이너는 만들 때 가리키던 옛 판을 계속 붙들 수 있는데, 지금 고리로는 어느 판인지 알 수 없다.
                        raise Stop('CONTAINER_MOUNTS_A_LINK ' + p)
                name = under(p, self.R) or under(p, real_r)
                if name:
                    add(name, 'container')

    def releases_fs(self):
        """우리 이름공간에서 판 폴더가 든 마운트의 장치(major:minor)와 그 파일시스템 안의 경로."""
        with open('/proc/self/mountinfo', encoding='utf-8', errors='surrogateescape') as f:
            dev, rel = releases_mount(f.read(), self.R)
        s = os.stat(self.R)
        if dev != '%d:%d' % (os.major(s.st_dev), os.minor(s.st_dev)):
            raise Stop('RELEASES_DEVICE_MISMATCH')
        return dev, rel

    def mount_refs(self, add):
        dev, rel = self.releases_fs()
        own = os.readlink('/proc/self/ns/mnt')
        namespaces = {}
        for pid in os.listdir(self.proc):
            if not pid.isdigit():
                continue
            base = os.path.join(self.proc, pid)
            try:
                ns = os.readlink(os.path.join(base, 'ns', 'mnt'))
                if ns in namespaces:
                    continue
                with open(os.path.join(base, 'mountinfo'), encoding='utf-8', errors='surrogateescape') as f:
                    namespaces[ns] = f.read()
            except ProcessLookupError:
                continue
            except OSError as e:
                # 오류 종류와 상관없이(좀비의 mountinfo는 EINVAL, 거둬진 뒤의 고리는 EACCES) 곧 끝났거나 좀비로 확인되는 것만 넘긴다.
                try:
                    gone = gone_soon(base)
                except OSError:
                    gone = False
                if gone:  # 마운트를 붙들지 않는다
                    continue
                raise Stop('MOUNTINFO_UNREADABLE %s %s' % (pid, type(e).__name__))
        if own not in namespaces:
            raise Stop('OWN_MOUNTINFO_UNREAD')
        scan_mountinfo(namespaces, own, dev, rel, self.R, add)

    def proc_refs(self, add):
        """모든 프로세스의 작업 폴더, 뿌리, 실행 파일, 연 파일, 물린 파일. 그사이 끝났거나 좀비인 프로세스(stat으로 확인)와
        그사이 닫힌 fd만 넘기고, 그 밖에 읽지 못한 것은 확인하지 못한 것이라 멈춘다."""
        me = str(os.getpid())
        for pid in os.listdir(self.proc):
            if not pid.isdigit() or pid == me:
                continue
            base = os.path.join(self.proc, pid)
            paths = []
            try:
                for n in ('cwd', 'root', 'exe'):
                    try:
                        paths.append(os.readlink(os.path.join(base, n)))
                    except FileNotFoundError:
                        # 커널 스레드는 exe가 없다. 작업 폴더나 뿌리가 없으면 끝났거나 좀비여야 한다.
                        if n != 'exe' and not gone_soon(base):
                            raise Stop('PROC_UNREADABLE %s %s' % (pid, n))
                try:
                    fds = os.listdir(os.path.join(base, 'fd'))
                except FileNotFoundError:
                    if not gone_soon(base):
                        raise Stop('PROC_UNREADABLE %s fd' % pid)
                    fds = []
                for fd in fds:
                    try:
                        paths.append(os.readlink(os.path.join(base, 'fd', fd)))
                    except FileNotFoundError:  # 그사이 닫힌 fd
                        pass
                try:
                    with open(os.path.join(base, 'maps'), encoding='utf-8', errors='surrogateescape') as f:
                        for line in f:
                            i = line.find(' /')
                            if i >= 0:
                                paths.append(line[i + 1:].rstrip('\n'))
                except FileNotFoundError:
                    if not gone_soon(base):
                        raise Stop('PROC_UNREADABLE %s maps' % pid)
            except ProcessLookupError:
                continue
            except OSError as e:
                try:
                    gone = gone_soon(base)
                except OSError:  # 끝났는지조차 확인하지 못했다
                    gone = False
                if gone:
                    continue
                raise Stop('PROC_UNREADABLE %s %s' % (pid, type(e).__name__))
            for p in paths:
                name = under(settled(p), self.R)
                if name:
                    add(name, 'process ' + pid)

    def refs(self):
        prot = Refs()
        # 설정 글에서 찾을 이름: 판 이름과 숨은 이름으로 옮겨 둔 폴더의 원래 이름. 숨은 경로를 적은 글도 원래 이름을 품으므로
        # 원래 이름으로 잡힌다(그래서 12자 이름만 찾고, 조각 경계 잇기도 11글자로 맞는다).
        names = set()
        for n in os.listdir(self.R):
            m = STAGED.fullmatch(n)
            if HEX12.fullmatch(n) or m:
                names.add(m.group(1) if m else n)
        self.link_refs(prot.add)
        self.config_refs(prot.add, names)
        self.docker_refs(prot.add)
        self.mount_refs(prot.add)
        self.proc_refs(prot.add)
        return prot

    def state_check(self):
        """지울 때마다 다시 본다: 모양, 지금 판, 노드 기록, 지금 판이 최신 keep 안인지, 쓰는 곳.
        (쓰는 곳 표, 지금 판, 최신 순 판 줄)을 낸다."""
        rows, cur = self.newest_check()
        return self.refs(), cur, rows

    # ---- 원장: 옮긴 폴더와 되돌린 뒤 남긴 별칭을 「상태 이름 자리」로 적는다(root 전용). 상태는 checking, deleting, alias.
    def ledger_read(self):
        try:
            with open(self.ledger, encoding='utf-8') as f:
                return [line.split('\t') for line in f.read().splitlines() if line]
        except FileNotFoundError:
            return []

    def ledger_write(self, rows):
        os.makedirs(self.state, mode=0o700, exist_ok=True)
        tmp = self.ledger + '.tmp'
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(''.join('\t'.join(r) + '\n' for r in rows))
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self.ledger)
        if os.name == 'posix':  # 바꿔 넣은 이름까지 디스크에 남긴다(옮기기 전에 원장 줄이 남아 있게)
            dfd = os.open(self.state, os.O_RDONLY)
            try:
                os.fsync(dfd)
            finally:
                os.close(dfd)

    def ledger_set(self, staged, state=None, name=None):
        rows = [r for r in self.ledger_read() if len(r) != 3 or r[2] != staged]
        if state:
            rows.append([state, name, staged])
        self.ledger_write(rows)

    def ledger_drop_bad(self):
        """원장 꼴이 아니거나 적힌 자리가 맞지 않는(폴더가 이미 없거나, 별칭이 그 판을 가리키지 않는) 줄은 디스크를 건드리지 않고
        줄만 뺀다. 맞바꾼 뒤 원장을 고쳐 적기 전에 끊겨 checking으로 남은 별칭은 alias 줄로 고쳐 적는다."""
        good, bad, fixed = [], [], False
        for r in self.ledger_read():
            ok = len(r) == 3 and r[0] in ('checking', 'deleting', 'alias') and HEX12.fullmatch(r[1])
            if ok:
                m = STAGED.fullmatch(os.path.basename(r[2]))
                ok = os.path.dirname(r[2]) == self.R and m is not None and m.group(1) == r[1]
            if ok and r[0] == 'checking' and points_to(r[2], r[1]):
                r, fixed = ['alias', r[1], r[2]], True
            if ok:
                ok = points_to(r[2], r[1]) if r[0] == 'alias' else os.path.isdir(r[2]) and not os.path.islink(r[2])
            (good if ok else bad).append(r)
        if bad:
            self.rep['leftovers'].append({'dropped': len(bad)})
        if bad or fixed:
            self.ledger_write(good)
        return good

    def unstage(self, name, staged):
        """옮긴 폴더를 원래 이름으로 되돌리고(put_back) 원장 줄을 별칭 줄로 바꾼다. 원래 자리에 같은 이름이 다시 생겼으면 원장에
        남기고, 그 밖의 까닭으로 되돌리지 못하면 멈춘다(온전한 폴더를 자리 충돌로 잘못 보고 지우지 않게)."""
        try:
            aliased = put_back(staged, os.path.join(self.R, name))
        except OSError as e:
            if e.errno in (errno.EEXIST, errno.ENOTEMPTY):
                return 'left-slot-taken'
            raise Stop('RESTORE_FAILED %s %s' % (name, errno.errorcode.get(e.errno, e.errno)))
        self.ledger_set(staged, 'alias' if aliased else None, name)
        return 'restored'

    def prune_aliases(self):
        """가리키던 판이 없어진 별칭을 치운다(그 판을 이 대본이 지웠거나 다른 까닭으로 사라졌다). 판이 있거나 옮겨 둔 중이면 둔다."""
        rows = self.ledger_drop_bad()
        moving = {r[1] for r in rows if r[0] != 'alias'}
        keep = []
        for state, name, path in rows:
            if state == 'alias' and name not in moving and not os.path.lexists(os.path.join(self.R, name)):
                os.unlink(path)
                self.rep['aliasesRemoved'].append(name)
                continue
            keep.append([state, name, path])
        if len(keep) != len(rows):
            self.ledger_write(keep)

    def remove_tree(self, top):
        """아래에서 위로 지운다. 고리는 따라가지 않고, 다른 파일시스템을 만나면 멈추며, 권한은 바꾸지 않는다."""
        s = os.lstat(top)
        if not stat.S_ISDIR(s.st_mode):
            raise Stop('NOT_A_DIR ' + top)
        dev = s.st_dev
        stack = [(top, False)]
        while stack:
            d, done = stack.pop()
            if done:
                os.rmdir(d)
                continue
            stack.append((d, True))
            with os.scandir(d) as it:
                entries = list(it)
            for e in entries:
                es = os.lstat(e.path)  # DirEntry.stat()은 Windows에서 st_dev를 0으로 둔다
                if stat.S_ISDIR(es.st_mode):
                    if es.st_dev != dev:
                        raise Stop('OTHER_FILESYSTEM ' + e.path)
                    stack.append((e.path, False))
                else:
                    os.unlink(e.path)

    def finish(self, staged, name, mtime=None):
        self.ledger_set(staged, 'deleting', name)
        self.remove_tree(staged)
        self.ledger_set(staged)
        self.rep['deleted'].append(name)
        print(TAG, 'RELEASE_REMOVED', json.dumps({'name': name, 'mtime': utc(mtime) if mtime else None}), flush=True)
        self.prune_aliases()  # 지운 판을 가리키던 별칭(지운 기록을 먼저 남긴다)

    def blocked(self, name, mtime=None):
        """옮겨 둔 판 하나를 지금 지워도 되는지의 판정(옮긴 직후 다시 보기와 남은 폴더 마저 지우기가 함께 쓴다).
        걸린 까닭을 내고 걸림이 없으면 None. 확인이 깨지면 예외를 그대로 올린다(부른 쪽이 되돌리거나 남기고 멈춘다).
        순서: 바쁨 → 모양, 지금 판, 노드 기록, 지금 판이 최신 keep 안인지 → (mtime을 주면) 이 판이 최신 keep 안으로 들어왔는지
        → 지금 판이거나 쓰는 곳이 있는지(숨은 이름으로 잡힌 참조도 원래 이름으로 접혀 있다)."""
        b = self.busy()
        if b:
            return 'busy ' + b
        prot, cur, rows = self.state_check()
        if mtime is not None and newer_count(rows, name, mtime) < self.keep:
            return 'now among newest'
        if name == cur or name in prot:
            return 'in use ' + ', '.join(prot.get(name, ['current']))
        return None

    def staged_path(self, name):
        """옮길 숨은 이름 자리 .gc-removing-<이름>-<pid>. 지난 별칭(같은 pid)이 차지했으면 뒤에 두 자리 번호를 붙여 빈 자리를 찾는다."""
        base = '%s%s-%d' % (GC_PREFIX, name, os.getpid())
        for k in range(100):
            p = os.path.join(self.R, base + ('%02d' % k if k else ''))
            if not os.path.lexists(p):
                return p
        return None

    def restore_checking(self):
        """지난 실행이 옮긴 뒤 확인을 끝내지 못한 폴더는 맨 먼저, 조건 없이 원래 이름으로 되돌린다(숨은 자리에는 별칭이 남는다).
        되돌리기는 아무것도 지우지 않으므로 바쁨이나 쓰는 곳 탐지를 기다리지 않는다(탐지가 깨진 날에도 숨은 채 남지 않게).
        아래 후보 차례에서 처음부터 다시 본다."""
        for state, name, staged in self.ledger_drop_bad():
            if state == 'checking':
                self.rep['leftovers'].append({'name': name, 'state': state, 'result': self.unstage(name, staged)})

    def finish_leftovers(self):
        """최신 확인 뒤에, 지난 실행이 지우다 끊긴 폴더(deleting)와 원래 자리가 다시 차서 되돌리지 못한 폴더(checking)를
        하나마다 blocked 판정을 거쳐 마저 지운다. 걸리면 그대로 둔다(반쯤 지운 폴더는 되살리지 않는다). 끝내 바쁘면 False."""
        for state, name, staged in self.ledger_drop_bad():
            if state == 'alias':
                continue
            if not self.wait_quiet():
                return False
            why = self.blocked(name)
            if why:
                result = 'left-busy' if why.startswith('busy') else 'left-in-use'
            elif state == 'checking' and not same_release(staged, os.path.join(self.R, name)):
                result = 'left-slot-differs'  # 원래 자리에 다른 것이 있다: 온전한 폴더라 지우지 않는다
            else:
                self.finish(staged, name)
                result = 'removed'
            self.rep['leftovers'].append({'name': name, 'state': state, 'result': result})
        return True

    # ---- 한 번 돌기
    def run(self):
        if os.name == 'posix':
            os.chdir('/')
        self.check_layout()
        self.rep['availBefore'] = self.avail()
        if not self.dry:
            self.restore_checking()
            if not self.wait_quiet():
                self.rep['status'] = 'skipped-busy'
                return 0
        rows, cur = self.newest_check()  # 여기서부터 지우는 일은 모두 이 확인 뒤에 한다
        if not self.dry:
            if not self.finish_leftovers():
                self.rep['status'] = 'stopped-busy'
                return 0
            self.prune_aliases()
            rows, cur = self.newest_check()
        self.rep.update({'current': cur, 'total': len(rows),
                         'kept': [[n, utc(m)] for n, m in rows[:self.keep]]})
        candidates = list(reversed(rows[self.keep:]))  # 가장 오래된 것부터
        self.rep['candidates'] = len(candidates)
        if self.dry:
            self.rep['busyNow'] = self.busy()
            prot, _, _ = self.state_check()
            self.rep['protected'] = {n: prot[n] for n, _ in candidates if n in prot}
            self.rep['wouldDelete'] = [[n, utc(m)] for n, m in candidates if n not in prot]
            self.rep['ledger'] = self.ledger_read()
            self.rep['status'] = 'dry-run'
            return 0
        for name, mtime in candidates:
            if not self.wait_quiet():
                self.rep['status'] = 'stopped-busy'
                return 0
            prot, cur, rows = self.state_check()
            if newer_count(rows, name, mtime) < self.keep:  # 그사이 더 새 판이 사라져 최신 keep 안으로 들어왔다
                self.rep['skipped'][name] = ['now among newest']
                continue
            if name == cur or name in prot:
                self.rep['skipped'][name] = prot.get(name, ['current'])
                continue
            src = os.path.join(self.R, name)
            if not os.path.isdir(src) or os.path.islink(src):
                self.rep['skipped'][name] = ['gone']
                continue
            staged = self.staged_path(name)
            if staged is None:
                self.rep['skipped'][name] = ['staged-name-taken']
                continue
            self.ledger_set(staged, 'checking', name)
            try:
                rename_noreplace(src, staged)
            except OSError as e:
                self.ledger_set(staged)
                self.rep['skipped'][name] = ['rename ' + type(e).__name__]
                continue
            # 옮긴 직후 한 번 더 본다. 걸리면 원래 이름으로 되돌린다(옮긴 자리를 이미 붙든 프로세스와 마운트도 원래 경로로
            # 다시 찾을 수 있게, 숨은 이름으로 잡힌 참조는 원래 이름으로 접혀 그 판을 계속 지킨다).
            err = None
            try:
                why = self.blocked(name, mtime)
            except Exception as e:  # 확인이 깨지면(지금 판 고리가 옮긴 폴더를 가리키는 경우 포함) 되돌리고 멈춘다
                why, err = 'stop ' + type(e).__name__ + ' ' + str(e)[:200], e
            if why:
                self.rep['skipped'][name] = [why, self.unstage(name, staged)]
                if err:
                    raise err
                continue
            # 여기부터는 되돌리지 않는다(반쯤 지운 폴더를 원래 이름으로 되살리지 않게). 끊기면 다음 실행이 마저 지운다.
            self.finish(staged, name, mtime)
        self.rep['status'] = 'complete'
        return 0

    def avail(self):
        try:
            v = os.statvfs(self.R)
            return v.f_bavail * v.f_frsize
        except (AttributeError, OSError):
            return None


def single_instance(path):
    import fcntl
    fd = os.open(path, os.O_WRONLY | os.O_CREAT, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        return None
    return fd


def parse(argv):
    p = argparse.ArgumentParser(description='SYNK 회사 노드 옛 배포본 폴더 정리')
    p.add_argument('--keep', type=int, default=20)
    p.add_argument('--dry-run', action='store_true')
    p.add_argument('--wait-minutes', type=float, default=150)
    p.add_argument('--base', default='/opt/synk')
    p.add_argument('--node-json', default='/etc/synk/ha/node.json')
    p.add_argument('--state-dir', default='/var/lib/synk-company-disk-gc')
    p.add_argument('--config-dirs', default=os.pathsep.join(CONFIG_DIRS))
    p.add_argument('--docker', default='docker')
    p.add_argument('--lock', default='/run/synk-company-disk-gc.lock')
    return p.parse_args(argv)


def main(argv=None):
    a = parse(sys.argv[1:] if argv is None else argv)
    gc = GC(a)
    lock = None
    t0 = time.monotonic()
    code = 0
    try:
        # 미리 보기는 아무것도 바꾸지 않으므로 잠금을 잡지 않는다(돌고 있는 정리를 막거나 그 정리에 막히지 않게).
        if os.name == 'posix' and a.lock and not a.dry_run:
            lock = single_instance(a.lock)
            if lock is None:
                print(TAG, 'RELEASE_GC_ALREADY_RUNNING', '{}', flush=True)
                return 0
        code = gc.run()
    except Stop as e:
        gc.rep['status'], gc.rep['stop'], code = 'stopped', str(e)[:300], 1
    except Exception as e:  # 지우다 끊긴 것은 원장에 남아 다음 실행이 마저 지운다
        gc.rep['status'], gc.rep['error'], code = 'failed', (type(e).__name__ + ': ' + str(e))[:300], 1
    gc.rep.update({'finishedAt': utc(), 'seconds': round(time.monotonic() - t0, 1), 'availAfter': gc.avail()})
    if not a.dry_run:
        try:
            os.makedirs(a.state_dir, mode=0o700, exist_ok=True)
            tmp = os.path.join(a.state_dir, 'last.json.tmp')
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                json.dump(gc.rep, f, ensure_ascii=False)
            os.replace(tmp, os.path.join(a.state_dir, 'last.json'))
        except OSError as e:  # 기록을 못 남겼으면 저널 요약에 적고 실패로 끝낸다
            gc.rep['lastJsonError'] = type(e).__name__ + ': ' + str(e)[:200]
            code = 1
    event = {'complete': 'RELEASE_GC_COMPLETE', 'dry-run': 'RELEASE_GC_DRY_RUN', 'skipped-busy': 'RELEASE_GC_SKIPPED_BUSY',
             'stopped-busy': 'RELEASE_GC_STOPPED_BUSY', 'stopped': 'RELEASE_GC_STOPPED'}.get(gc.rep['status'], 'RELEASE_GC_FAILED')
    brief = {k: gc.rep.get(k) for k in ('status', 'current', 'total', 'candidates', 'lastBusy', 'stop', 'error', 'lastJsonError',
                                        'seconds', 'availBefore', 'availAfter') if gc.rep.get(k) is not None}
    brief['deleted'] = len(gc.rep['deleted'])
    brief['skipped'] = len(gc.rep['skipped'])
    print(TAG, event, json.dumps(brief, ensure_ascii=False), flush=True)
    if a.dry_run:
        print(json.dumps(gc.rep, ensure_ascii=False), flush=True)
    if lock is not None:
        os.close(lock)
    return code


if __name__ == '__main__':
    sys.exit(main())
