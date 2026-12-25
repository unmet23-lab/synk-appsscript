#!/usr/bin/env python3
# PC 받기(tools/서버자동화/받기.cjs)가 synk-ops-pull 열쇠(~/.ssh/synk_ops_pull)로 붙으면 sshd가 강제로 돌리는 프로그램(GA6).
# 읽기만 하고, 쓰는 것은 신청 장부 한 장뿐이다(2026-12-25). 서버의 공모 알림이 이미 낸 공모를 알리지 않으려면 PC의 지금 장부가 있어야 한다.
# root 소유 /opt/synk-ops/app/tools/서버자동화/bin/내보내기읽기.py에 있고, 표준 입력에서는 JSON 요청만 읽는다(코드도 뿌리 경로도 받지 않는다).
#   {"mode":"list"}                                                    정한 폴더의 이름 · 크기 · 바뀐 때
#   {"mode":"read","rels":[…],"fileLimit":…,"cap":…,"maxFiles":…}      고른 파일의 본문(base64)
#   {"mode":"ledger","body":"…"}                                       신청 장부를 받아 inbox-pc/신청현황.json에 둔다. 이름과 자리는 요청이 정하지 못하고, 꼴이 틀리면 앞 장부를 그대로 둔다
# 뿌리는 SYNK_OPS_EXPORTS_DIR(기본 /srv/synk-ops/exports) 하나로 고정이다. sshd 강제 명령은 PC 환경을 넘기지 않으므로 서버에서는 늘 기본값이다(시험만 바꾼다).
# 폴더는 한 단계씩 O_DIRECTORY|O_NOFOLLOW로, 파일은 O_NOFOLLOW|O_NONBLOCK으로 열어 링크를 따라가지 않는다.
import base64
import hashlib
import json
import os
import secrets
import stat
import sys

ROOT = os.environ.get('SYNK_OPS_EXPORTS_DIR') or '/srv/synk-ops/exports'
# 받을 칸과 그 깊이(받기.cjs 칸꼴과 같다). 이 밖의 폴더는 목록에도 올리지 않는다.
DIRS = {'site-visits': 1, 'sns-health': 1, 'reaction-report': 1, 'path': 2, 'contest': 1, 'opensource': 2, 'post-perf': 1, 'channel-followers': 1, 'demand-scan': 2, 'site-visits-ai': 2}
DIRFLAGS = os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0) | getattr(os, 'O_NOFOLLOW', 0)
FLAGS = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0) | getattr(os, 'O_BINARY', 0)
DIR_FD = os.open in os.supports_dir_fd and os.listdir in os.supports_fd
REQUEST_LIMIT = 4 * 1024 * 1024
FILE_LIMIT = 8 * 1024 * 1024
CAP = 24 * 1024 * 1024
MAX_FILES = 2000
MAX_ENTRIES = 20000
LEDGER_DIR = os.environ.get('SYNK_OPS_PC_INBOX') or '/srv/synk-ops/inbox-pc'
LEDGER_NAME = '신청현황.json'
LEDGER_LIMIT = 2 * 1024 * 1024


class Link(Exception):
    """링크라서 열지 않는다(O_NOFOLLOW가 없는 Windows 시험용)."""


def hidden(n):
    return n.startswith('.') or n.endswith(('.tmp', '.part', '~'))


# dir_fd가 없는 Windows(시험)에서는 핸들 자리에 경로를 쓰고, 열기 전에 링크인지 본다. 서버(Linux)는 늘 dir_fd로 내려간다.
def no_link(p):
    st = os.lstat(p)
    if stat.S_ISLNK(st.st_mode) or getattr(st, 'st_reparse_tag', 0):
        raise Link(p)
    return st


def open_dir(name, at=None):
    if DIR_FD:
        return os.open(name, DIRFLAGS, dir_fd=at)
    p = name if at is None else os.path.join(at, name)
    if not stat.S_ISDIR(no_link(p).st_mode):
        raise NotADirectoryError(p)
    return p


def open_file(name, at):
    if DIR_FD:
        return os.open(name, FLAGS, dir_fd=at)
    p = os.path.join(at, name)
    no_link(p)
    return os.open(p, FLAGS)


def lstat_at(name, at):
    return os.stat(name, dir_fd=at, follow_symlinks=False) if DIR_FD else no_link(os.path.join(at, name))


def close_dir(h):
    if DIR_FD:
        os.close(h)


def walk(h, parts, depth, out):
    for n in sorted(os.listdir(h)):
        if hidden(n):
            continue
        try:
            st = lstat_at(n, h)
        except (FileNotFoundError, Link):
            continue
        if stat.S_ISDIR(st.st_mode) and depth > 1:
            try:
                sub = open_dir(n, h)
            except (OSError, Link):
                continue
            try:
                walk(sub, parts + [n], depth - 1, out)
            finally:
                close_dir(sub)
        elif stat.S_ISREG(st.st_mode):
            out.append({'rel': '/'.join(parts + [n]), 'size': st.st_size, 'mtime': int(st.st_mtime * 1000)})
        if len(out) > MAX_ENTRIES:
            raise RuntimeError('TOO_MANY_ENTRIES')


def listing():
    try:
        root = open_dir(ROOT)
    except FileNotFoundError:
        return {'present': False, 'entries': []}
    except (OSError, Link):
        raise RuntimeError('EXPORTS_NOT_FOLDER')
    out = []
    try:
        for d in sorted(DIRS):
            try:
                h = open_dir(d, root)
            except (OSError, Link):
                continue
            try:
                walk(h, [d], DIRS[d], out)
            finally:
                close_dir(h)
    finally:
        close_dir(root)
    return {'present': True, 'entries': out}


def read_one(rel, file_limit, budget):
    parts = rel.split('/') if isinstance(rel, str) else []
    if not parts or parts[0] not in DIRS or len(parts) != DIRS[parts[0]] + 1 or any(x in ('', '.', '..') or '\\' in x or ':' in x or '\x00' in x or hidden(x) for x in parts):
        return {'rel': rel if isinstance(rel, str) else None, 'error': 'BAD_PATH'}
    try:
        cur = open_dir(ROOT)
    except FileNotFoundError:
        return {'rel': rel, 'error': 'GONE'}
    except (OSError, Link):
        return {'rel': rel, 'error': 'UNREADABLE'}
    fd = None
    try:
        for x in parts[:-1]:
            try:
                nxt = open_dir(x, cur)
            except FileNotFoundError:
                return {'rel': rel, 'error': 'GONE'}
            except (OSError, Link):
                return {'rel': rel, 'error': 'NOT_FOLDER'}
            close_dir(cur)
            cur = nxt
        try:
            fd = open_file(parts[-1], cur)
        except FileNotFoundError:
            return {'rel': rel, 'error': 'GONE'}
        except (OSError, Link):
            return {'rel': rel, 'error': 'UNREADABLE'}
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            return {'rel': rel, 'error': 'NOT_REGULAR'}
        if st.st_size > file_limit or st.st_size > budget:
            return {'rel': rel, 'error': 'TOO_LARGE'}
        blocks, n = [], 0
        while True:
            b = os.read(fd, 1 << 20)
            if not b:
                break
            n += len(b)
            if n > file_limit or n > budget:
                return {'rel': rel, 'error': 'CHANGED'}
            blocks.append(b)
    finally:
        if fd is not None:
            os.close(fd)
        close_dir(cur)
    data = b''.join(blocks)
    return {'rel': rel, 'size': len(data), 'mtime': int(st.st_mtime * 1000), 'sha256': hashlib.sha256(data).hexdigest(), 'body': base64.b64encode(data).decode('ascii')}


def put_ledger(body):
    if not isinstance(body, str):
        raise RuntimeError('BAD_REQUEST')
    try:
        data = body.encode('utf-8')
        v = json.loads(body)
    except (ValueError, RecursionError):
        raise RuntimeError('LEDGER_INVALID')
    if len(data) > LEDGER_LIMIT:
        raise RuntimeError('LEDGER_TOO_LARGE')
    ledger = v.get('ledger') if isinstance(v, dict) and v.get('schema') == 'synk-contest-ledger/v1' else None
    items = ledger.get('items') if isinstance(ledger, dict) else None
    if not isinstance(items, list) or not items or not all(isinstance(x, dict) and isinstance(x.get('id'), str) for x in items):
        raise RuntimeError('LEDGER_INVALID')
    try:
        box = open_dir(LEDGER_DIR)
    except (OSError, Link):
        raise RuntimeError('LEDGER_INBOX_MISSING')
    tmp = '.ledger.%s.tmp' % secrets.token_hex(8)
    at = {'dir_fd': box} if DIR_FD else {}
    name = (lambda n: n) if DIR_FD else (lambda n: os.path.join(box, n))
    try:
        fd = os.open(name(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_BINARY', 0), 0o640, **at)
        try:
            with os.fdopen(fd, 'wb') as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            # 받을 자리가 링크여도 따라가지 않고 링크 자체를 새 파일로 바꾼다.
            os.replace(name(tmp), name(LEDGER_NAME), **({'src_dir_fd': box, 'dst_dir_fd': box} if DIR_FD else {}))
        except BaseException:
            os.unlink(name(tmp), **at)
            raise
    finally:
        close_dir(box)
    return {'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def limit(v, most):
    """요청이 준 상한. 서버가 정한 상한보다 커지지 못한다."""
    if v is None:
        return most
    if isinstance(v, bool) or not isinstance(v, int) or v < 0:
        raise RuntimeError('BAD_REQUEST')
    return min(v, most)


def request():
    raw = sys.stdin.buffer.read(REQUEST_LIMIT + 1)
    if len(raw) > REQUEST_LIMIT:
        raise RuntimeError('REQUEST_TOO_LARGE')
    try:
        v = json.loads(raw.decode('utf-8'))
    except (ValueError, RecursionError):
        raise RuntimeError('BAD_REQUEST')
    if not isinstance(v, dict):
        raise RuntimeError('BAD_REQUEST')
    return v


def main():
    q = request()
    if q.get('mode') == 'list':
        return listing()
    if q.get('mode') == 'ledger':
        return put_ledger(q.get('body'))
    if q.get('mode') != 'read' or not isinstance(q.get('rels'), list):
        raise RuntimeError('BAD_REQUEST')
    file_limit, budget, files = limit(q.get('fileLimit'), FILE_LIMIT), limit(q.get('cap'), CAP), []
    for rel in q['rels'][:limit(q.get('maxFiles'), MAX_FILES)]:
        row = read_one(rel, file_limit, budget)
        budget -= row.get('size', 0)
        files.append(row)
    return {'files': files}


if __name__ == '__main__':
    try:
        out = main()
    except Exception as error:
        t = str(error)
        out = {'error': t if t.replace('_', '').isalnum() and t.isupper() else 'REMOTE_FAILED'}
    sys.stdout.write(json.dumps(out))
