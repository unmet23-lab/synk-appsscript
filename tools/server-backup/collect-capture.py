#!/usr/bin/env python3
"""Collect server state of the standby node (2026-12-03, docs/수집서버_24시간_설계.md 6-5).

Only cards/, aliases.json, cases/ and state/ under /srv/synk-collect are read. raw/, inbox/, judge/, exports/ and outbox/
are never opened, and nothing under /etc/synk-collect is read (push.token is only stat-ed so that the same file can never
be carried even through a link). When the collect server is not installed yet the manifest says present:false and the
parent records it as absent instead of failing.

Inside the three folders only regular files directly in the folder are taken. Links, special files, files with more than
one link and nested folders are skipped and listed in the manifest, never followed. A listed regular file that cannot be
opened stops the run (COLLECT_FILE_UNREADABLE) instead of being left out. Hidden and temporary names (writers
rename them into place) are ignored. A file that changes while it is read is read again; when the set still moves the
run says COLLECT_SOURCE_CHANGED and the parent starts over.

  python3 -I collect-capture.py inspect                 manifest JSON on stdout
  python3 -I collect-capture.py capture <fingerprint>   tar on stdout, COLLECT_CAPTURE {...} receipt on stderr
"""
import hashlib, io, json, os, stat, sys, tarfile, time
try:
    import grp, pwd
except ImportError:  # tests on Windows only
    grp = pwd = None

ROOT = '/srv/synk-collect'
TOKEN = '/etc/synk-collect/push.token'
DIRS = ('cards', 'cases', 'state')
FILES = ('aliases.json',)
ITEMS = ('cards/', 'aliases.json', 'cases/', 'state/')
EXCLUDED = ['raw/ (90-day originals, kept on the server)', 'inbox/ and judge/ (in-flight work)', 'exports/ (PC copies)',
            'outbox/ (rebuilt by the screen service)', '/etc/synk-collect (push.token and config; never read)']
FILE_LIMIT = 32 * 1024 * 1024
TOTAL_LIMIT = 128 * 1024 * 1024
COUNT_LIMIT = 5000
ATTEMPTS = 5
TEMP_SUFFIXES = ('.tmp', '.part', '.lock', '~')
NOFOLLOW = getattr(os, 'O_NOFOLLOW', 0)
FLAGS = os.O_RDONLY | NOFOLLOW | getattr(os, 'O_NONBLOCK', 0) | getattr(os, 'O_BINARY', 0)
DIRECTORY = getattr(os, 'O_DIRECTORY', 0)
# Linux: every open is relative to an already opened folder and never follows a link (no race with a renamed folder).
AT = bool(NOFOLLOW and DIRECTORY) and os.open in os.supports_dir_fd and os.scandir in os.supports_fd


class Skip(Exception):
    pass


class Changed(Exception):
    pass


def need(ok, code):
    if not ok:
        raise RuntimeError(code)


def instant():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


class Folder:
    """A folder opened without following links. names() lists (name, kind); read(name) returns (bytes, stat)."""

    def __init__(self, path, fd=None):
        self.path, self.fd = path, fd

    @classmethod
    def open(cls, path, parent=None, name=None):
        """→ Folder, or None when missing. A link or a non-folder in its place stops the run."""
        if AT:
            try:
                fd = os.open(name if parent else path, os.O_RDONLY | DIRECTORY | NOFOLLOW, **({'dir_fd': parent.fd} if parent else {}))
            except FileNotFoundError:
                return None
            except OSError as error:
                raise RuntimeError('COLLECT_SOURCE_LINK' if os.path.islink(path) else 'COLLECT_SOURCE_NOT_DIRECTORY') from error
            return cls(path, fd)
        try:
            s = os.lstat(path)
        except FileNotFoundError:
            return None
        need(not stat.S_ISLNK(s.st_mode), 'COLLECT_SOURCE_LINK')
        need(stat.S_ISDIR(s.st_mode), 'COLLECT_SOURCE_NOT_DIRECTORY')
        return cls(path)

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None

    def names(self):
        out = []
        with os.scandir(self.fd if self.fd is not None else self.path) as entries:
            for entry in entries:
                if entry.is_symlink():
                    kind = 'link'
                elif entry.is_dir(follow_symlinks=False):
                    kind = 'folder'
                elif entry.is_file(follow_symlinks=False):
                    kind = 'file'
                else:
                    kind = 'other'
                out.append((entry.name, kind))
        return sorted(out)

    def read(self, name, token):
        path = os.path.join(self.path, name)
        if self.fd is None:
            try:
                before = os.lstat(path)
            except FileNotFoundError:
                raise Skip('GONE') from None
            if stat.S_ISLNK(before.st_mode):
                raise Skip('LINK')
        try:
            fd = os.open(name, FLAGS, dir_fd=self.fd) if self.fd is not None else os.open(path, FLAGS)
        except FileNotFoundError:
            raise Skip('GONE') from None
        except OSError:
            # Only a link is skipped. A regular file that fails to open would otherwise drop out of both reads alike and
            # pass as a steady copy, so the run stops instead (GPT collect-server-backend GD8).
            if os.path.islink(path):
                raise Skip('LINK') from None
            raise RuntimeError('COLLECT_FILE_UNREADABLE') from None
        try:
            s = os.fstat(fd)
            if self.fd is None and (s.st_ino, s.st_dev) != (before.st_ino, before.st_dev):
                raise Changed()
            if not stat.S_ISREG(s.st_mode):
                raise Skip('NOT_REGULAR')
            if s.st_nlink != 1:
                raise Skip('MULTIPLE_LINKS')
            if token and (s.st_dev, s.st_ino) == token:
                raise Skip('PUSH_TOKEN')
            need(s.st_size <= FILE_LIMIT, 'COLLECT_FILE_TOO_LARGE')
            parts, size = [], 0
            while True:
                block = os.read(fd, 1024 * 1024)
                if not block:
                    break
                size += len(block)
                need(size <= FILE_LIMIT, 'COLLECT_FILE_TOO_LARGE')
                parts.append(block)
            after = os.fstat(fd)
            if size != s.st_size or identity(after) != identity(s):
                raise Changed()
            return b''.join(parts), s
        finally:
            os.close(fd)


def identity(s):
    return [s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns, stat.S_IMODE(s.st_mode), s.st_uid, s.st_gid]


def token_identity():
    try:
        s = os.stat(TOKEN)  # stat only — the token is never opened
    except OSError:
        return None
    return (s.st_dev, s.st_ino)


def owner(uid, gid):
    def name(lookup, value):
        try:
            return lookup(value)[0] if lookup else str(value)
        except KeyError:
            return str(value)
    return name(pwd and pwd.getpwuid, uid), name(grp and grp.getgrgid, gid)


def ignored(name):
    return name.startswith('.') or name.endswith(TEMP_SUFFIXES)


def collect_once():
    """→ (manifest, payload). Raises Changed when a file moves while it is read."""
    token, files, payload, skipped, missing, total = token_identity(), [], {}, [], [], 0
    root = Folder.open(ROOT)
    if root is None:
        return {'present': False, 'missing': sorted(ITEMS), 'files': [], 'skipped': []}, {}
    try:
        def take(folder, name, relative):
            nonlocal total
            try:
                data, s = folder.read(name, token)
            except Skip as why:
                if str(why) != 'GONE':
                    skipped.append({'path': relative, 'why': str(why)})
                return
            total += len(data)
            need(total <= TOTAL_LIMIT, 'COLLECT_SNAPSHOT_TOO_LARGE')
            need(len(files) < COUNT_LIMIT, 'COLLECT_TOO_MANY_FILES')
            user, group = owner(s.st_uid, s.st_gid)
            files.append({'path': relative, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                          'mode': stat.S_IMODE(s.st_mode), 'owner': user, 'group': group})
            payload[relative] = data
        names = dict(root.names())
        for name in FILES:
            kind = names.get(name)
            if kind is None:
                missing.append(name)
            elif kind == 'file':
                take(root, name, name)
            else:
                skipped.append({'path': name, 'why': 'LINK' if kind == 'link' else 'NOT_REGULAR'})
        for name in DIRS:
            folder = Folder.open(os.path.join(ROOT, name), root, name)
            if folder is None:
                missing.append(name + '/')
                continue
            try:
                for entry, kind in folder.names():
                    relative = name + '/' + entry
                    if ignored(entry):
                        continue
                    if kind == 'file':
                        take(folder, entry, relative)
                    else:
                        skipped.append({'path': relative + ('/' if kind == 'folder' else ''),
                                        'why': {'link': 'LINK', 'folder': 'NESTED_FOLDER'}.get(kind, 'NOT_REGULAR')})
            finally:
                folder.close()
    finally:
        root.close()
    files.sort(key=lambda row: row['path'])
    skipped.sort(key=lambda row: row['path'])
    present = len(missing) < len(ITEMS)
    return {'present': present, 'missing': sorted(missing), 'files': files, 'skipped': skipped}, payload


def collect():
    started = instant()
    for attempt in range(ATTEMPTS):
        try:
            first, payload = collect_once()
            again, _ = collect_once()  # the set and every hash must hold still across two full reads
        except Changed:
            first = again = None
        if first is not None and first == again:
            break
        time.sleep(0.2 * (attempt + 1))
    else:
        raise RuntimeError('COLLECT_SOURCE_CHANGED')
    files = first['files']
    # The version stands for the whole listing (files, missing, skipped): the parent reuses a stored copy of the same
    # version, so a new empty folder or a new skip must make a new copy whose manifest says so (GPT collect-server-backend GD7).
    listing = {'files': files, 'missing': first['missing'], 'skipped': first['skipped']}
    fingerprint = hashlib.sha256(json.dumps(listing, sort_keys=True, separators=(',', ':')).encode()).hexdigest() if first['present'] else None
    manifest = {'schemaVersion': 1, 'kind': 'collect-state', 'root': ROOT, 'startedAt': started, 'finishedAt': instant(),
                'present': first['present'], 'missing': first['missing'], 'skipped': first['skipped'], 'files': files,
                'fileCount': len(files), 'sourceBytes': sum(row['bytes'] for row in files), 'sourceFingerprint': fingerprint,
                'excluded': EXCLUDED}
    return manifest, payload


class HashedWriter:
    def __init__(self):
        self.sha = hashlib.sha256()
        self.bytes = 0

    def write(self, data):
        self.sha.update(data)
        self.bytes += len(data)
        sys.stdout.buffer.write(data)
        return len(data)

    def flush(self):
        sys.stdout.buffer.flush()


RESTORE = {'schemaVersion': 1, 'steps': [
    'Decrypt into a separate new directory and verify every manifest path, byte count and SHA256.',
    'Turn the collect server off first (node tools/수집서버/설치.mjs --끄기) so no lane, screen or push service writes /srv/synk-collect.',
    'Put cards/, aliases.json, cases/ and state/ back under /srv/synk-collect with the owner, group and mode in the manifest.',
    'raw/, inbox/, judge/, exports/ and outbox/ are not in this copy; the screen service rebuilds outbox/ and the next runs refill the rest.',
    'push.token is not in this copy: make a new token on the standby node and register its hash on the main node before turning the timers on.']}


def main(argv):
    mode = argv[0] if argv else ''
    need(mode in ('inspect', 'capture'), 'COLLECT_USAGE')
    manifest, payload = collect()
    if mode == 'inspect':
        print(json.dumps(manifest))
        return
    need(len(argv) == 2 and manifest['present'] and manifest['sourceFingerprint'] == argv[1], 'COLLECT_SOURCE_CHANGED')
    writer = HashedWriter()
    members = {'RESTORE.json': json.dumps({**RESTORE, 'excluded': EXCLUDED}, sort_keys=True).encode(),
               'manifest.json': json.dumps(manifest, sort_keys=True).encode()}
    members.update({'snapshot/' + name: body for name, body in payload.items()})
    with tarfile.open(fileobj=writer, mode='w|', format=tarfile.PAX_FORMAT) as archive:
        for name, body in sorted(members.items()):
            info = tarfile.TarInfo(name)
            info.size, info.mode, info.mtime, info.uid, info.gid = len(body), 0o600, 0, 0, 0
            archive.addfile(info, io.BytesIO(body))
    writer.flush()
    print('COLLECT_CAPTURE ' + json.dumps({'manifest': manifest, 'archiveBytes': writer.bytes, 'archiveSha256': writer.sha.hexdigest()}), file=sys.stderr)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Exception as error:  # noqa: BLE001 — only a code leaves this script
        text = str(error)
        code = text if text.startswith('COLLECT_') and text.replace('_', '').isalnum() else 'COLLECT_REMOTE_FAILED'
        print('COLLECT_ERROR ' + code, file=sys.stderr)
        sys.exit(1)
