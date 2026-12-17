#!/usr/bin/env python3
"""Studio media bodies of the company backup, beside the archive in GCS.

  upload   backup node, root, called by company-backup.sh after the archive
           <snapshot name>.tar.gz is in GCS and before its upload marker: every
           body the snapshot lists goes once per content as
           <prefix>/<snapshot name>.media-<sha256>, then a small
           <snapshot name>.media-complete closes the set. GCS ends each object
           30 days after it was created, so bodies created after their archive
           never expire before it. A failed run can leave the archive without
           (all) its bodies and without the completion object; the node then
           writes no upload marker. The node keeps no media copy of its own: the
           disk-hungry part (bodies inside every local archive and recovery
           capsule) is what this replaces. With bytes in the archive (both) the
           bodies are read from the snapshot copy, so they equal the archive.
           It also leaves a local receipt (--receipt, the archive folder) naming
           each sidecar's generation and md5, so the server-only Drive copy
           (tools/server-backup) can carry the same bytes without reading GCS.
  hydrate  restore: fill <snapshot>/company/studio-media (and a prepared company
           volume) for a backup made with --media=manifest. Its own sidecars
           first; a body with the same sha256 from another backup is accepted.
           --from-dir takes the bodies from a local folder instead (bodies
           decrypted from the server-only Drive copy), matched by sha256.
  verify   read only: every listed sha256 has a sidecar of this backup with the
           right size and the set is closed; --download also streams each one
           and checks its sha256.

Studio media cloud (2026-11-16, design 3 in the private .tmp/company-media-cloud-20261116):
a body the server's ledger says is verified in the media bucket is listed in
media-cloud.json beside the manifest. upload sends no sidecar for it; it reads the
object's metadata (exact generation) and counts it as referenced when size and md5
match, and the completion object (schema v2) and the receipt name every referenced
object. hydrate and verify read those bodies from the media bucket. A backup with no
media-cloud.json (or an empty one) behaves exactly as before (schema v1).

The OAuth access token is one line on standard input -- never argv, environment
or output. Failures print only `SYNK_BACKUP_MEDIA <CODE>` on stderr, exit 1.
The upload identity may only create objects: nothing here lists, reads,
overwrites or deletes with it, and every object name is new.
"""
import argparse
import base64
import hashlib
import http.client
import json
import os
import re
import stat
import sys
import time
import urllib.parse

MANIFEST = 'media-manifest.json'
INTEGRATION = 'integration-manifest.json'
MANIFEST_SCHEMA = 'synk-workspace-media/v1'
MEDIA_NAME = re.compile(r'^[0-9a-f-]{36}\.(mp4|webm|png|jpg|mp3|wav|srt|vtt|intake)$', re.I)
SNAPSHOT = re.compile(r'^synk-workspace-[0-9TZ-]+$')
SHA = re.compile(r'^[0-9a-f]{64}$')
SIDECAR = re.compile(r'^(synk-workspace-[0-9TZ-]+)\.media-([0-9a-f]{64})$')
COMPLETE_SCHEMA = 'synk-workspace-media-complete/v1'
COMPLETE_SCHEMA_CLOUD = 'synk-workspace-media-complete/v2'
CLOUD = 'media-cloud.json'
CLOUD_SCHEMA = 'synk-workspace-media-cloud/v1'
CLOUD_BUCKET = re.compile(r'^synk-company-media-([0-9]{6,20})$')
BACKUP_BUCKET = re.compile(r'^synk-company-backups-([0-9]{6,20})$')
CLOUD_OBJECT = re.compile(r'^studio-media/[0-9a-f-]{36}\.(mp4|webm|png|jpg|mp3|wav|srt|vtt|intake)(~[1-9][0-9]{0,3})?$')
MAX_REFERENCED = 8000
MAX_COMPLETE = 4 << 20
RECEIPT_SCHEMA = 'synk-backup-media-receipt/v1'
TOKEN = re.compile(r'^[A-Za-z0-9._~+/-]+={0,2}$')
BUCKET = re.compile(r'^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$')
PREFIX = re.compile(r'^([A-Za-z0-9_-][A-Za-z0-9._-]*/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$')
LOOPBACK = re.compile(r'^http://127\.0\.0\.1:[0-9]{1,5}$')
GCS_HOST = 'storage.googleapis.com'
MAX_JSON = 16 * 1024 * 1024
MAX_FILES = 100000
MAX_BODY = 64 * 1024 ** 3
BLOCK = 1024 * 1024
# Production nodes are Linux. The path-based branch only lets the Windows
# development PC run the tests; any other platform without these flags refuses.
SECURE = hasattr(os, 'O_NOFOLLOW') and os.open in os.supports_dir_fd
BINARY = getattr(os, 'O_BINARY', 0)
_UNSET = object()


class Failure(Exception):
    pass


def need(condition, code):
    if not condition:
        raise Failure(code)


def destination(text):
    need(isinstance(text, str) and text.startswith('gs://'), 'DESTINATION_INVALID')
    location = text[5:].rstrip('/')
    bucket, _, prefix = location.partition('/')
    need(BUCKET.match(bucket) and '..' not in bucket and '.-' not in bucket and '-.' not in bucket, 'DESTINATION_INVALID')
    need(not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+', bucket), 'DESTINATION_INVALID')
    need(prefix == '' or PREFIX.match(prefix), 'DESTINATION_INVALID')
    return bucket, prefix + '/' if prefix else ''


def read_token():
    token = sys.stdin.readline().rstrip('\n')
    need(20 <= len(token) <= 16384 and TOKEN.match(token), 'TOKEN_INVALID')
    return token


class Budget:
    """One deadline for the whole stage, checked between blocks, not only per request."""
    def __init__(self, seconds=None, clock=time.monotonic):
        self.clock = clock
        self.deadline = None if seconds is None else clock() + seconds

    def check(self):
        need(self.deadline is None or self.clock() < self.deadline, 'TIME_BUDGET')

    def timeout(self):
        if self.deadline is None:
            return 600.0
        left = self.deadline - self.clock()
        need(left > 0, 'TIME_BUDGET')
        return max(1.0, min(600.0, left))


# ---- files written by the container: never follow a link, never block -------------

def open_directory(path, parent=None):
    if not SECURE:
        need(os.name == 'nt', 'PLATFORM_UNSUPPORTED')
        target = path if parent is None else os.path.join(parent, path)
        try:
            info = os.lstat(target)
        except OSError:
            raise Failure('DIRECTORY_INVALID')
        need(stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode), 'DIRECTORY_INVALID')
        return target
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
    try:
        return os.open(path, flags, dir_fd=parent) if parent is not None else os.open(path, flags)
    except OSError:
        raise Failure('DIRECTORY_INVALID')


def close_directory(handle):
    if SECURE and isinstance(handle, int):
        os.close(handle)


def open_file(directory, name, size=None, owner=None, single_link=True):
    """A regular file in `directory`: no link, FIFO or device, and (when given) the
    expected size and owner. O_NONBLOCK keeps a planted FIFO from holding the backup."""
    if SECURE:
        flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
        try:
            fd = os.open(name, flags | getattr(os, 'O_NOATIME', 0), dir_fd=directory)
        except PermissionError:
            fd = os.open(name, flags, dir_fd=directory)
        except OSError:
            raise Failure('MEDIA_FILE_UNREADABLE')
        device = os.fstat(directory).st_dev
    else:
        path = os.path.join(directory, name)
        try:
            before = os.lstat(path)
        except OSError:
            raise Failure('MEDIA_FILE_UNREADABLE')
        need(stat.S_ISREG(before.st_mode), 'MEDIA_FILE_INVALID')
        fd = os.open(path, os.O_RDONLY | BINARY)
        device = os.stat(directory).st_dev
    try:
        info = os.fstat(fd)
        need(stat.S_ISREG(info.st_mode), 'MEDIA_FILE_INVALID')
        need(info.st_dev == device, 'MEDIA_FILE_INVALID')
        need(not single_link or info.st_nlink == 1, 'MEDIA_FILE_INVALID')
        need(owner is None or not SECURE or info.st_uid == owner, 'MEDIA_FILE_INVALID')
        need(size is None or info.st_size == size, 'MEDIA_FILE_SIZE_CHANGED')
        if SECURE:
            import fcntl
            fcntl.fcntl(fd, fcntl.F_SETFL, fcntl.fcntl(fd, fcntl.F_GETFL) & ~os.O_NONBLOCK)
        return fd
    except BaseException:
        os.close(fd)
        raise


def read_json_file(directory, name):
    fd = open_file(directory, name, single_link=False)
    try:
        need(os.fstat(fd).st_size <= MAX_JSON, 'MANIFEST_INVALID')
        chunks = []
        while True:
            block = os.read(fd, BLOCK)
            if not block:
                break
            chunks.append(block)
        return json.loads(b''.join(chunks))
    except (ValueError, UnicodeDecodeError):
        raise Failure('MANIFEST_INVALID')
    finally:
        os.close(fd)


def _exists(path):
    try:
        os.lstat(path)
    except (FileNotFoundError, NotADirectoryError):
        return False
    return True


def company_dr():
    """Keep the standalone Python path available for the 14-day rollback window."""
    mode = os.environ.get('SYNK_COMPANY_DR_NATIVE', 'auto')
    if mode == 'off':
        return None
    if mode not in ('auto', 'require'):
        raise Failure('COMPANY_DR_NATIVE_MODE')
    import runpy
    from pathlib import Path
    override = os.environ.get('SYNK_COMPANY_DR_HOME')
    explicit_home = Path(override) if override else None
    roots = [explicit_home] if explicit_home else []
    checkout = None
    source = globals().get('__file__')
    if source and source != '<stdin>':
        folder = Path(source).resolve().parent
        if folder.name == 'free-space':
            folder = folder.parent
        if folder.name == 'deploy':
            checkout = folder / 'company-dr-rs'
        elif folder.name == 'company-dr-rs':
            checkout = folder
        elif folder.name == 'company-dr':
            roots.append(folder)
    if sys.platform == 'linux':
        roots.append(Path('/opt/synk/company-dr'))
    if checkout:
        roots.append(checkout)
    home_unavailable = False
    if sys.platform == 'linux' and os.geteuid() != 0:
        try:
            roots.append(Path.home() / '.local/share/synk/company-dr')
        except RuntimeError:
            home_unavailable = True
    if os.name == 'nt' and os.environ.get('LOCALAPPDATA'):
        roots.append(Path(os.environ['LOCALAPPDATA']) / 'SYNK/company-dr')

    def trusted(path, kind):
        info = path.lstat()
        return (kind(info.st_mode) and not getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
                and (os.name == 'nt' or (info.st_uid in (0, os.geteuid()) and not info.st_mode & 0o022)))

    for root in dict.fromkeys(roots):
        bridge = root / 'bridge.py'
        pins = root / 'pins.json'
        optional = root == checkout and root != explicit_home and os.name != 'nt'
        try:
            if not _exists(root):
                continue
            # Group-writable checkouts must supply neither code nor pins.
            if optional and root.parent.name == 'deploy' and not trusted(root.parent, stat.S_ISDIR):
                continue
            has_bridge = _exists(bridge)
            has_pins = _exists(pins)
            if (not trusted(root, stat.S_ISDIR)
                    or (has_bridge and not trusted(bridge, stat.S_ISREG))
                    or (has_pins and not trusted(pins, stat.S_ISREG))):
                if optional:
                    continue
                raise Failure('COMPANY_DR_PIN_MISMATCH')
            if not has_bridge:
                if has_pins:
                    import platform
                    machine = platform.machine().lower()
                    arch = {'amd64': 'x64', 'x86_64': 'x64', 'aarch64': 'arm64'}.get(machine, machine)
                    targets = json.loads(pins.read_text(encoding='utf8'))['targets']
                    if not isinstance(targets, dict) or sys.platform + '-' + arch in targets:
                        raise Failure('COMPANY_DR_PIN_MISMATCH')
                continue
        except (OSError, ValueError, TypeError, KeyError):
            raise Failure('COMPANY_DR_PIN_MISMATCH') from None
        try:
            launcher = runpy.run_path(str(bridge))
            resolve = launcher['resolve']
            if home_unavailable and 'roots' in launcher:
                # The installed bridge calls Path.home() again. Keep its Linux search
                # order without the unavailable home, only in this run_path namespace.
                candidates = (explicit_home, launcher['SYSTEM'], launcher['HERE'])
                resolve.__globals__['roots'] = lambda: filter(None, candidates)
            return resolve(mode, Failure)
        except Failure:
            raise
        except Exception:
            raise Failure('COMPANY_DR_PIN_MISMATCH') from None
    if mode == 'require':
        raise Failure('COMPANY_DR_NATIVE_REQUIRED')
    return None


def remaining(budget):
    if budget.deadline is None:
        return None
    left = budget.deadline - budget.clock()
    need(left > 0, 'TIME_BUDGET')
    return left


def unpack_digest(row):
    try:
        md5 = base64.b64decode(row['md5'], validate=True)
        need(len(md5) == 16 and SHA.fullmatch(row['sha256']) and type(row['size']) is int
             and 0 <= row['size'] <= MAX_BODY, 'COMPANY_DR_NATIVE_FAILED')
        return row['sha256'], md5, row['size']
    except (KeyError, ValueError, TypeError):
        raise Failure('COMPANY_DR_NATIVE_FAILED') from None


def digests(fd, budget, native=_UNSET):
    if native is _UNSET:
        native = company_dr()
    if native:
        budget.check()
        os.lseek(fd, 0, os.SEEK_SET)
        record = native.run(['media-hash-batch', '--stdin', str(os.fstat(fd).st_size)],
                            stdin=fd, timeout=remaining(budget))
        budget.check()
        return unpack_digest(record)
    sha, md5, size = hashlib.sha256(), hashlib.md5(), 0
    os.lseek(fd, 0, os.SEEK_SET)
    while True:
        budget.check()
        block = os.read(fd, BLOCK)
        if not block:
            return sha.hexdigest(), md5.digest(), size
        sha.update(block)
        md5.update(block)
        size += len(block)


def load_manifest(snapshot_path):
    """The snapshot's media list, checked as untrusted input against integration-manifest.json."""
    name = os.path.basename(os.path.normpath(snapshot_path))
    need(SNAPSHOT.match(name), 'SNAPSHOT_INVALID')
    snapshot = open_directory(snapshot_path)
    try:
        fd = open_file(snapshot, MANIFEST, single_link=False)
        try:
            manifest_sha = digests(fd, Budget())[0]
        finally:
            os.close(fd)
        manifest = read_json_file(snapshot, MANIFEST)
        integration = read_json_file(snapshot, INTEGRATION)
    finally:
        close_directory(snapshot)
    need(isinstance(manifest, dict) and manifest.get('schema') == MANIFEST_SCHEMA, 'MANIFEST_INVALID')
    need(type(manifest.get('bytesIncluded')) is bool, 'MANIFEST_INVALID')
    need(isinstance(manifest.get('createdAt'), str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z', manifest['createdAt']), 'MANIFEST_INVALID')
    files = manifest.get('files')
    need(isinstance(files, list) and len(files) <= MAX_FILES, 'MANIFEST_INVALID')
    seen = set()
    for item in files:
        need(isinstance(item, dict) and set(item) == {'diskName', 'sha256', 'bytes'}, 'MANIFEST_INVALID')
        need(isinstance(item['diskName'], str) and MEDIA_NAME.match(item['diskName']) and item['diskName'] not in seen, 'MANIFEST_INVALID')
        need(isinstance(item['sha256'], str) and SHA.match(item['sha256']), 'MANIFEST_INVALID')
        need(type(item['bytes']) is int and 0 <= item['bytes'] <= MAX_BODY, 'MANIFEST_INVALID')
        seen.add(item['diskName'])
    need(isinstance(integration, dict) and integration.get('version') == 1 and integration.get('mediaCount') == len(files)
         and integration.get('createdAt') == manifest['createdAt']
         and integration.get('mediaManifest') == MANIFEST and integration.get('mediaBytesIncluded') is manifest['bytesIncluded'], 'MANIFEST_INVALID')
    contents = {}
    for item in files:
        previous = contents.setdefault(item['sha256'], item['bytes'])
        need(previous == item['bytes'], 'MANIFEST_INVALID')
    cloud = load_cloud(snapshot_path, files, manifest_sha, integration)
    return {'name': name, 'bytesIncluded': manifest['bytesIncluded'], 'files': files, 'contents': contents, 'sha256': manifest_sha,
            'createdAt': manifest['createdAt'], 'cloud': cloud}


def load_cloud(snapshot_path, files, manifest_sha, integration):
    """diskName -> media bucket row, for bodies the server ledger said are verified (untrusted input, checked here)."""
    listed = integration.get('mediaCloud')
    body = None
    if os.path.lexists(os.path.join(snapshot_path, CLOUD)):
        snapshot = open_directory(snapshot_path)
        try:
            body = read_json_file(snapshot, CLOUD)
        finally:
            close_directory(snapshot)
    if body is None:
        need(listed is None, 'CLOUD_LIST_INVALID')
        return {}
    need(listed == CLOUD and isinstance(body, dict) and body.get('schema') == CLOUD_SCHEMA and body.get('manifestSha256') == manifest_sha, 'CLOUD_LIST_INVALID')
    rows = body.get('files')
    need(isinstance(rows, list) and len(rows) <= MAX_REFERENCED, 'CLOUD_LIST_INVALID')
    by_name = {item['diskName']: item for item in files}
    cloud = {}
    for row in rows:
        need(isinstance(row, dict) and set(row) == {'diskName', 'sha256', 'bytes', 'bucket', 'object', 'generation', 'md5'}, 'CLOUD_LIST_INVALID')
        item = by_name.get(row['diskName'])
        need(item is not None and row['diskName'] not in cloud and row['sha256'] == item['sha256'] and row['bytes'] == item['bytes'], 'CLOUD_LIST_INVALID')
        need(isinstance(row['bucket'], str) and CLOUD_BUCKET.match(row['bucket']) and isinstance(row['object'], str) and CLOUD_OBJECT.match(row['object'])
             and row['object'].split('/', 1)[1].split('~', 1)[0] == row['diskName']
             and isinstance(row['generation'], str) and row['generation'].isdigit(), 'CLOUD_LIST_INVALID')
        try:
            need(isinstance(row['md5'], str) and len(base64.b64decode(row['md5'], validate=True)) == 16, 'CLOUD_LIST_INVALID')
        except (ValueError, TypeError):
            raise Failure('CLOUD_LIST_INVALID')
        cloud[row['diskName']] = row
    return cloud


def cloud_bucket_matches(cloud, backup_bucket):
    """The media bucket must belong to the same project as the backup bucket (same number in both names)."""
    if not cloud:
        return
    match = BACKUP_BUCKET.match(backup_bucket)
    need(match is not None, 'CLOUD_BUCKET_MISMATCH')
    for row in cloud.values():
        need(CLOUD_BUCKET.match(row['bucket']).group(1) == match.group(1), 'CLOUD_BUCKET_MISMATCH')


def reference_list(cloud):
    """The sorted, de-duplicated reference list a backup of this list writes (no network): what its completion object names."""
    refs, seen = [], set()
    for disk_name in sorted(cloud):
        row = cloud[disk_name]
        key = (row['bucket'], row['object'], row['generation'])
        if key not in seen:
            seen.add(key)
            refs.append({'bucket': row['bucket'], 'object': row['object'], 'generation': row['generation'], 'sha256': row['sha256'],
                         'bytes': row['bytes'], 'md5Hash': row['md5']})
    return refs


def reference_present(storage, ref):
    """The referenced object, read at its exact generation, has the listed size and md5."""
    meta = storage.stat(ref['bucket'], ref['object'], ref['generation'])
    return (meta is not None and str(meta.get('generation')) == ref['generation'] and str(meta.get('size')) == str(ref['bytes'])
            and meta.get('md5Hash') == ref['md5Hash'])


def check_referenced(storage, cloud, budget):
    """Each referenced object, read at its exact generation, has the listed size and md5. Returns the sorted reference list."""
    refs = reference_list(cloud)
    for ref in refs:
        budget.check()
        need(reference_present(storage, ref), 'MEDIA_CLOUD_MISSING')
    return refs


# ---- GCS JSON API over one HTTPS host ---------------------------------------------

class Storage:
    def __init__(self, token, endpoint=None, budget=None):
        self.token = token
        self.budget = budget or Budget()
        if endpoint is None:
            self.connect = lambda timeout: http.client.HTTPSConnection(GCS_HOST, timeout=timeout, blocksize=BLOCK)
        else:
            need(LOOPBACK.match(endpoint), 'ENDPOINT_INVALID')  # tests only
            port = int(endpoint.rsplit(':', 1)[1])
            self.connect = lambda timeout: http.client.HTTPConnection('127.0.0.1', port, timeout=timeout, blocksize=BLOCK)

    def request(self, method, path, body=None, headers=None, stream=False):
        connection = self.connect(self.budget.timeout())
        sent = {'Authorization': 'Bearer ' + self.token}
        sent.update(headers or {})
        try:
            connection.request(method, path, body=body, headers=sent)
            response = connection.getresponse()
        except Failure:
            connection.close()
            raise
        except Exception:
            connection.close()
            raise Failure('STORAGE_REQUEST_FAILED')
        if stream:
            return connection, response
        try:
            data = response.read(MAX_JSON + 1)
        except Exception:
            raise Failure('STORAGE_REQUEST_FAILED')
        finally:
            connection.close()
        self.budget.check()
        return response.status, data

    def list(self, bucket, prefix):
        items, page = [], None
        for _ in range(1000):
            query = {'prefix': prefix, 'maxResults': '1000', 'fields': 'items(name,generation,size,md5Hash,timeCreated),nextPageToken'}
            if page:
                query['pageToken'] = page
            status, data = self.request('GET', '/storage/v1/b/' + urllib.parse.quote(bucket, safe='') + '/o?' + urllib.parse.urlencode(query))
            need(status == 200 and len(data) <= MAX_JSON, 'STORAGE_LIST_FAILED')
            try:
                body = json.loads(data)
            except ValueError:
                raise Failure('STORAGE_LIST_FAILED')
            items += body.get('items', [])
            page = body.get('nextPageToken')
            if not page:
                return items
        raise Failure('STORAGE_LIST_TOO_LONG')

    def stat(self, bucket, name, generation):
        """One object's metadata at an exact generation; None when it is not there."""
        path = ('/storage/v1/b/' + urllib.parse.quote(bucket, safe='') + '/o/' + urllib.parse.quote(name, safe='')
                + '?generation=' + str(generation) + '&fields=' + urllib.parse.quote('name,generation,size,md5Hash', safe=''))
        status, data = self.request('GET', path)
        if status == 404:
            return None
        need(status == 200 and len(data) <= MAX_JSON, 'STORAGE_REQUEST_FAILED')
        try:
            return json.loads(data)
        except ValueError:
            raise Failure('STORAGE_REQUEST_FAILED')

    def create(self, bucket, name, reader, size):
        path = ('/upload/storage/v1/b/' + urllib.parse.quote(bucket, safe='') + '/o?uploadType=media&name='
                + urllib.parse.quote(name, safe='') + '&ifGenerationMatch=0')
        status, data = self.request('POST', path, body=reader, headers={'Content-Type': 'application/octet-stream', 'Content-Length': str(size)})
        need(status != 412, 'MEDIA_OBJECT_EXISTS')
        need(status in (200, 201) and len(data) <= MAX_JSON, 'MEDIA_UPLOAD_FAILED')
        try:
            return json.loads(data)
        except ValueError:
            raise Failure('MEDIA_UPLOAD_FAILED')

    def download(self, bucket, item, write, size):
        """Stream one exact generation; returns (sha256 hex, md5 bytes)."""
        path = ('/storage/v1/b/' + urllib.parse.quote(bucket, safe='') + '/o/' + urllib.parse.quote(item['name'], safe='')
                + '?alt=media&generation=' + str(item['generation']))
        connection, response = self.request('GET', path, stream=True)
        try:
            need(response.status == 200 and response.getheader('x-goog-generation') == str(item['generation']), 'MEDIA_DOWNLOAD_FAILED')
            sha, md5, total = hashlib.sha256(), hashlib.md5(), 0
            while True:
                self.budget.check()
                try:
                    block = response.read(BLOCK)
                except Exception:
                    raise Failure('MEDIA_DOWNLOAD_FAILED')
                if not block:
                    break
                total += len(block)
                need(total <= size, 'MEDIA_DOWNLOAD_TOO_LARGE')
                sha.update(block)
                md5.update(block)
                write(block)
            need(total == size, 'MEDIA_DOWNLOAD_SIZE')
            return sha.hexdigest(), md5.digest()
        finally:
            connection.close()


class HashingReader:
    """http.client body: reads the open file once, exactly `size` bytes, hashing as it goes."""
    def __init__(self, fd, size, budget):
        self.fd, self.left, self.budget = fd, size, budget
        self.sha, self.md5 = hashlib.sha256(), hashlib.md5()
        os.lseek(fd, 0, os.SEEK_SET)

    def read(self, amount=BLOCK):
        self.budget.check()
        if self.left <= 0:
            return b''
        block = os.read(self.fd, min(amount, self.left, BLOCK))
        need(block, 'MEDIA_FILE_SIZE_CHANGED')
        self.left -= len(block)
        self.sha.update(block)
        self.md5.update(block)
        return block


def sidecars(items, prefix):
    """sha256 -> listed sidecar objects [(backup name, item)], newest first."""
    result = {}
    for item in items:
        name = item.get('name', '')
        if not name.startswith(prefix):
            continue
        match = SIDECAR.match(name[len(prefix):])
        if not match or not str(item.get('generation', '')).isdigit() or not str(item.get('size', '')).isdigit():
            continue
        result.setdefault(match.group(2), []).append((match.group(1), item))
    for rows in result.values():
        rows.sort(key=lambda row: (row[1].get('timeCreated', ''), int(row[1]['generation'])), reverse=True)
    return result


def upload(args, token):
    bucket, prefix = destination(args.destination)
    manifest = load_manifest(args.snapshot)
    need(not os.path.lexists(args.receipt), 'RECEIPT_EXISTS')
    budget = Budget(args.budget_seconds)
    storage = Storage(token, args.endpoint, budget)
    owner = None if args.owner_uid < 0 else args.owner_uid
    summary = {'status': 'complete', 'mode': 'both' if manifest['bytesIncluded'] else 'manifest', 'files': len(manifest['files']),
               'contents': len(manifest['contents']), 'bytes': sum(manifest['contents'].values()), 'uploaded': 0, 'uploadedBytes': 0,
               '_objects': []}
    cloud = manifest['cloud']
    if cloud:
        need(not manifest['bytesIncluded'], 'CLOUD_WITH_BYTES')
        cloud_bucket_matches(cloud, bucket)
        summary['_referenced'] = check_referenced(storage, cloud, budget)
        summary['referenced'] = len(summary['_referenced'])
    if [item for item in manifest['files'] if item['diskName'] not in cloud]:
        # both: the snapshot's own copy, the same bytes as the archive. manifest: the live
        # volume (container-written folders either way: never follow a link).
        media = media_directory(args.snapshot if manifest['bytesIncluded'] else args.volume, manifest['bytesIncluded'])
        try:
            send_bodies(storage, bucket, prefix, manifest, media, owner, budget, summary)
        finally:
            close_directory(media)
    close_set(storage, bucket, prefix, manifest, summary)
    budget.check()
    write_receipt(args.receipt, bucket, prefix, manifest, summary)
    return summary


def write_receipt(path, bucket, prefix, manifest, summary):
    """Host-only record of the closed set, written once (never over an old one)."""
    folder = os.path.dirname(os.path.abspath(path))
    if os.name == 'posix':
        info = os.stat(folder)
        need(info.st_uid == os.geteuid() and not info.st_mode & 0o022, 'RECEIPT_FOLDER_INVALID')
    body = {'schema': RECEIPT_SCHEMA, 'backup': manifest['name'], 'createdAt': manifest['createdAt'], 'manifestSha256': manifest['sha256'],
            'bytesIncluded': manifest['bytesIncluded'], 'bucket': bucket, 'prefix': prefix,
            'files': [{'diskName': item['diskName'], 'sha256': item['sha256'], 'bytes': item['bytes']} for item in manifest['files']],
            'objects': summary.pop('_objects'), 'complete': summary.pop('_complete')}
    if '_referenced' in summary:
        body['referenced'] = summary.pop('_referenced')
    data = json.dumps(body, sort_keys=True).encode()
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0) | BINARY, 0o600)
    except FileExistsError:
        raise Failure('RECEIPT_EXISTS')
    try:
        os.write(fd, data)
        os.fsync(fd)
    finally:
        os.close(fd)


def media_directory(root, in_snapshot):
    parts = ['company', 'studio-media'] if in_snapshot else ['studio-media']
    if not SECURE:
        return open_directory(os.path.join(os.path.realpath(root), *parts))
    handle = open_directory(os.path.realpath(root))
    for part in parts:
        try:
            child = open_directory(part, handle)
        finally:
            close_directory(handle)
        handle = child
    return handle


def close_set(storage, bucket, prefix, manifest, summary):
    """The last object of a backup's media set: only a run that sent every body writes it."""
    name = prefix + manifest['name'] + '.media-complete'
    body = json.dumps(complete_body(manifest, summary.get('_referenced')), sort_keys=True).encode()
    need(len(body) <= MAX_COMPLETE, 'MEDIA_CLOUD_TOO_MANY')
    reply = storage.create(bucket, name, body, len(body))
    try:
        remote_md5 = base64.b64decode(reply.get('md5Hash', ''), validate=True)
    except (ValueError, TypeError):
        raise Failure('MEDIA_UPLOAD_MISMATCH')
    need(reply.get('name') == name and str(reply.get('size')) == str(len(body)) and remote_md5 == hashlib.md5(body).digest()
         and str(reply.get('generation', '')).isdigit(), 'MEDIA_UPLOAD_MISMATCH')
    summary['_complete'] = {'object': name, 'generation': str(reply['generation'])}
    summary['setClosed'] = True


def complete_body(manifest, referenced):
    """v1 without references (exactly as before); v2 names every referenced object (the PC cleanup job keeps them)."""
    body = {'schema': COMPLETE_SCHEMA, 'backup': manifest['name'], 'manifestSha256': manifest['sha256'],
            'files': len(manifest['files']), 'contents': len(manifest['contents']), 'bytes': sum(manifest['contents'].values())}
    if referenced:
        body['schema'] = COMPLETE_SCHEMA_CLOUD
        body['referenced'] = [{'bucket': ref['bucket'], 'object': ref['object'], 'generation': ref['generation']} for ref in referenced]
    return body


def send_bodies(storage, bucket, prefix, manifest, media, owner, budget, summary):
    # Bodies in the media bucket send no sidecar. A content that some other, unreferenced name also holds is still sent
    # (from that name). Every file that is sent must be a plain file of its listed size before anything is sent.
    local = [item for item in manifest['files'] if item['diskName'] not in manifest['cloud']]
    for item in local:
        os.close(open_file(media, item['diskName'], item['bytes'], owner))
    native = company_dr()
    unique = {}
    for item in local:
        unique.setdefault(item['sha256'], item)
    items = list(unique.values())

    def send_one(task):
        item, fd, first = task
        sha256, size = item['sha256'], item['bytes']
        first_sha, first_md5, first_size = first
        need(first_sha == sha256 and first_size == size, 'MEDIA_CHANGED')
        name = prefix + manifest['name'] + '.media-' + sha256
        reader = HashingReader(fd, size, budget)
        body = storage.create(bucket, name, reader, size)
        need(reader.left == 0 and os.read(fd, 1) == b'', 'MEDIA_FILE_SIZE_CHANGED')
        try:
            remote_md5 = base64.b64decode(body.get('md5Hash', ''), validate=True)
        except (ValueError, TypeError):
            raise Failure('MEDIA_UPLOAD_MISMATCH')
        need(body.get('name') == name and str(body.get('size')) == str(size) and str(body.get('generation', '')).isdigit()
             and reader.sha.hexdigest() == sha256 and reader.md5.digest() == first_md5 == remote_md5, 'MEDIA_UPLOAD_MISMATCH')
        return {'sha256': sha256, 'bytes': size, 'object': name, 'generation': str(body['generation']), 'md5Hash': body['md5Hash']}

    # Keep checked descriptors until upload finishes. Only the parent mutates
    # the receipt, in manifest order. Never re-send after a failed create.
    width = 4 if native else 1
    for start in range(0, len(items), width):
        group = items[start:start + width]
        fds = []
        try:
            for item in group:
                if native:
                    budget.check()
                fds.append(open_file(media, item['diskName'], item['bytes'], owner))
            hashes = media_hash_batch(media, group, fds, budget, native)
            for item, (digest, _, length) in zip(group, hashes):
                if native:
                    budget.check()
                need(digest == item['sha256'] and length == item['bytes'], 'MEDIA_CHANGED')
            # Only hashing runs in parallel. Record each verified upload before
            # the next create can fail on the shared storage connection.
            for task in zip(group, fds, hashes):
                obj = send_one(task)
                summary['uploaded'] += 1
                summary['uploadedBytes'] += obj['bytes']
                summary['_objects'].append(obj)
        finally:
            for fd in fds:
                os.close(fd)


def media_hash_batch(directory, items, fds, budget, native):
    if native is None:
        return [digests(fd, budget, native) for fd in fds]
    budget.check()
    if SECURE:
        rows = native.run(['media-hash-batch', '--fds', *map(str, fds)], fds=tuple(fds), timeout=remaining(budget))
    else:
        paths = [os.path.join(directory, item['diskName']) for item in items]
        rows = native.run(['media-hash-batch', *paths], timeout=remaining(budget))
        for fd, path in zip(fds, paths):
            need(os.path.samestat(os.fstat(fd), os.lstat(path)), 'MEDIA_FILE_INVALID')
    budget.check()
    need(isinstance(rows, list) and len(rows) == len(items), 'COMPANY_DR_NATIVE_FAILED')
    return [unpack_digest(row) for row in rows]


def make_directory(path):
    try:
        os.mkdir(path, 0o700)
    except FileExistsError:
        info = os.lstat(path)
        need(stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode), 'TARGET_INVALID')


def place(source, target, link):
    """A hard link when asked and the file system allows it, else a private copy; never overwrite."""
    need(not os.path.lexists(target), 'TARGET_EXISTS')
    if link:
        try:
            os.link(source, target)
            return True
        except OSError:
            pass
    fd_in = os.open(source, os.O_RDONLY | BINARY)
    fd_out = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0) | BINARY, 0o600)
    try:
        while True:
            block = os.read(fd_in, BLOCK)
            if not block:
                break
            os.write(fd_out, block)
        os.fsync(fd_out)
    finally:
        os.close(fd_in)
        os.close(fd_out)
    return False


def fetch(storage, bucket, rows, size, sha256, target):
    """Newest verified copy into `target`; returns the backup it came from (None: no good copy)."""
    for backup, row in rows:
        if str(row.get('size')) != str(size):
            continue
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0) | BINARY, 0o600)
        good = False
        try:
            got_sha, got_md5 = storage.download(bucket, row, lambda block: os.write(fd, block), size)
            good = got_sha == sha256 and got_md5 == base64.b64decode(row.get('md5Hash', '') or '', validate=True)
            os.fsync(fd)
        except Failure as error:
            if str(error) == 'TIME_BUDGET':
                raise
        except (ValueError, TypeError):
            pass
        finally:
            os.close(fd)
            if not good:
                os.unlink(target)
        if good:
            return backup
    return None


def ordered(rows, own):
    """This backup's own sidecars first, then the same content kept for other backups."""
    return [row for row in rows if row[0] == own] + [row for row in rows if row[0] != own]


def local_bodies(folder, wanted):
    """sha256 -> a regular file in `folder` (not below it) with those bytes; names do not matter."""
    found = {}
    sizes = set(wanted.values())
    for entry in sorted(os.listdir(folder)):
        path = os.path.join(folder, entry)
        info = os.lstat(path)
        if not stat.S_ISREG(info.st_mode) or info.st_size not in sizes:
            continue
        fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | BINARY)
        try:
            digest = digests(fd, Budget())[0]
        finally:
            os.close(fd)
        if wanted.get(digest) == info.st_size:
            found.setdefault(digest, path)
    return found


def placed_before(path, sha256, size):
    """A rerun after a partial failure keeps a file an earlier run placed when its bytes are right; anything else at the name stops."""
    try:
        info = os.lstat(path)
    except FileNotFoundError:
        return False
    need(stat.S_ISREG(info.st_mode) and info.st_size == size, 'TARGET_EXISTS')
    fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | BINARY)
    try:
        need(digests(fd, Budget())[0] == sha256, 'TARGET_EXISTS')
    finally:
        os.close(fd)
    return True


def hydrate(args, token):
    manifest = load_manifest(args.snapshot)
    need(not manifest['bytesIncluded'], 'BYTES_ALREADY_INCLUDED')
    if manifest['cloud'] and not args.from_dir:
        cloud_bucket_matches(manifest['cloud'], destination(args.source)[0])
    if args.from_dir:
        local = local_bodies(args.from_dir, manifest['contents'])
        bucket = storage = None
        listed = {}
    else:
        local = None
        bucket, prefix = destination(args.source)
        storage = Storage(token, args.endpoint)
        listed = sidecars(storage.list(bucket, prefix + 'synk-workspace-'), prefix)
    snapshot_media = os.path.join(args.snapshot, 'company', 'studio-media')
    targets = [snapshot_media] + ([os.path.join(args.prepared, 'studio-media')] if args.prepared else [])
    if args.prepared:
        info = os.lstat(args.prepared)
        need(stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode), 'TARGET_INVALID')
    for folder in targets:
        make_directory(folder)
    lock = one_run(args.snapshot)
    try:
        return hydrate_locked(args, manifest, local, storage, bucket, listed, snapshot_media, targets)
    finally:
        release(*lock)


def one_run(snapshot):
    """One hydrate per snapshot at a time (GPT GA1): a second run stops before it can touch the first run's staging."""
    path = os.path.join(snapshot, '.hydrate.lock')
    fd = os.open(path, os.O_RDWR | os.O_CREAT | getattr(os, 'O_NOFOLLOW', 0) | BINARY, 0o600)
    try:
        if os.name == 'posix':
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        else:
            import msvcrt
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
    except OSError:
        os.close(fd)
        raise Failure('HYDRATE_BUSY')
    if os.name == 'posix':  # GPT r2 GA1: a lock won on a file the holder already unlinked is no lock
        held = os.fstat(fd)
        try:
            now = os.lstat(path)
        except FileNotFoundError:
            now = None
        if now is None or (now.st_dev, now.st_ino) != (held.st_dev, held.st_ino):
            os.close(fd)
            raise Failure('HYDRATE_BUSY')
    return fd, path


def release(fd, path):
    if os.name == 'posix':  # unlink while still holding it, so no later run locks the old file
        os.unlink(path)
        os.close(fd)
    else:
        os.close(fd)
        os.unlink(path)


def hydrate_locked(args, manifest, local, storage, bucket, listed, snapshot_media, targets):
    by_sha, borrowed, kept = {}, 0, 0
    cloud_by_sha = {}
    for disk_name in sorted(manifest['cloud']):
        row = manifest['cloud'][disk_name]
        cloud_by_sha.setdefault(row['sha256'], []).append(row)
    for item in manifest['files']:
        by_sha.setdefault(item['sha256'], []).append(item)
    for sha256, items in by_sha.items():
        missing = [(item, folder) for item in items for folder in targets
                   if not placed_before(os.path.join(folder, item['diskName']), sha256, item['bytes'])]
        kept += len(items) * len(targets) - len(missing)
        if not missing:
            continue
        rows = ordered(listed.get(sha256, []), manifest['name'])
        staging = os.path.join(snapshot_media, '.' + sha256 + '.part')
        if os.path.lexists(staging):  # left by a run that stopped mid-body; only this tool writes the name
            need(stat.S_ISREG(os.lstat(staging).st_mode), 'TARGET_INVALID')
            os.unlink(staging)
        if args.from_dir:
            need(sha256 in local, 'MEDIA_OFFSITE_MISSING')
            place(local[sha256], staging, link=False)
            fd = os.open(staging, os.O_RDONLY | BINARY)
            try:
                need(digests(fd, Budget())[0] == sha256, 'MEDIA_COPY_MISMATCH')
            finally:
                os.close(fd)
            source = manifest['name']
        else:
            # A body in the media bucket is read at its exact generation, checked like a sidecar. Every media bucket object that
            # holds this content is tried, then the sidecars (this backup's first), so one damaged copy does not stop the restore (카본 끝 판 A3).
            source, clouds = None, cloud_by_sha.get(sha256, [])
            for row in clouds:
                got = fetch(storage, row['bucket'], [(manifest['name'], {'name': row['object'], 'generation': row['generation'], 'size': str(row['bytes']),
                                                                          'md5Hash': row['md5']})], items[0]['bytes'], sha256, staging)
                if got is not None:
                    source = manifest['name']
                    break
            if source is None and rows:
                source = fetch(storage, bucket, rows, items[0]['bytes'], sha256, staging)
            need(source is not None, 'MEDIA_CLOUD_MISSING' if clouds else 'MEDIA_OFFSITE_MISSING')
        need(source is not None, 'MEDIA_OFFSITE_MISSING')
        borrowed += source != manifest['name']
        try:
            for item, folder in missing:
                place(staging, os.path.join(folder, item['diskName']), link=True)
        finally:
            os.unlink(staging)
    return {'status': 'hydrated', 'files': len(manifest['files']), 'contents': len(by_sha),
            'bytes': sum(manifest['contents'].values()), 'targets': len(targets), 'fromOtherBackups': borrowed, 'alreadyPlaced': kept}


def verify(args, token):
    bucket, prefix = destination(args.source)
    manifest = load_manifest(args.snapshot)
    storage = Storage(token, args.endpoint)
    own = prefix + manifest['name'] + '.media-'
    items = storage.list(bucket, own)
    # The completion object must close this exact list, not just exist: its body names the list sha256 and its counts.
    closed = False
    complete = [item for item in items if item.get('name') == own + 'complete']
    cloud = manifest['cloud']
    cloud_bucket_matches(cloud, bucket)
    # The completion object names the reference list taken from the ledger rows (카본 끝 판 A4): it is compared without the network, and each
    # referenced object is then checked on its own, so one lost object counts once and the others are still read.
    referenced = reference_list(cloud)
    if len(complete) == 1 and str(complete[0].get('size', '')).isdigit() and int(complete[0]['size']) <= MAX_COMPLETE:
        chunks = []
        try:
            storage.download(bucket, complete[0], chunks.append, int(complete[0]['size']))
            closed = json.loads(b''.join(chunks)) == complete_body(manifest, referenced)
        except (Failure, ValueError, TypeError):
            closed = False
    listed = sidecars(items, prefix)
    missing = mismatched = 0
    cloud_contents = {row['sha256'] for row in cloud.values()}
    local_contents = {item['sha256'] for item in manifest['files'] if item['diskName'] not in cloud}
    for ref in referenced:
        if not reference_present(storage, ref):
            missing += 1
            continue
        if args.download:  # every referenced object, also one whose content another name sends as a sidecar (카본 끝 판 A3)
            try:
                got_sha, got_md5 = storage.download(ref['bucket'], {'name': ref['object'], 'generation': ref['generation']}, lambda block: None, ref['bytes'])
                good = got_sha == ref['sha256'] and got_md5 == base64.b64decode(ref['md5Hash'], validate=True)
            except (Failure, ValueError, TypeError):
                good = False
            mismatched += not good
    for sha256, size in manifest['contents'].items():
        if sha256 in cloud_contents and sha256 not in local_contents:
            continue
        rows = [row for row in listed.get(sha256, []) if row[0] == manifest['name'] and str(row[1].get('size')) == str(size)]
        if not rows:
            missing += 1
            continue
        if args.download:
            good = False
            for _, row in rows:
                try:
                    got_sha, got_md5 = storage.download(bucket, row, lambda block: None, size)
                    good = got_sha == sha256 and got_md5 == base64.b64decode(row.get('md5Hash', '') or '', validate=True)
                except (Failure, ValueError, TypeError):
                    good = False
                if good:
                    break
            mismatched += not good
    return {'status': 'verified' if not (missing or mismatched) and closed else 'incomplete', 'mode': 'both' if manifest['bytesIncluded'] else 'manifest',
            'files': len(manifest['files']), 'contents': len(manifest['contents']), 'bytes': sum(manifest['contents'].values()),
            'missing': missing, 'downloaded': bool(args.download), 'mismatched': mismatched, 'setClosed': closed}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    up = commands.add_parser('upload')
    up.add_argument('--snapshot', required=True)
    up.add_argument('--volume', required=True)
    up.add_argument('--destination', required=True)
    up.add_argument('--receipt', required=True)
    up.add_argument('--owner-uid', type=int, default=1000)
    up.add_argument('--budget-seconds', type=float, default=1200)
    for name in ('hydrate', 'verify'):
        sub = commands.add_parser(name)
        sub.add_argument('--snapshot', required=True)
        if name == 'hydrate':
            source = sub.add_mutually_exclusive_group(required=True)
            source.add_argument('--source')
            source.add_argument('--from-dir')
            sub.add_argument('--prepared')
        else:
            sub.add_argument('--source', required=True)
            sub.add_argument('--download', action='store_true')
    for sub in commands.choices.values():
        sub.add_argument('--endpoint', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        os.umask(0o077)
        token = None if getattr(args, 'from_dir', None) else read_token()
        if args.command == 'upload':
            result = upload(args, token)
        elif args.command == 'hydrate':
            result = hydrate(args, token)
        else:
            result = verify(args, token)
        print(json.dumps(result, sort_keys=True))
        return 0 if result['status'] in ('complete', 'hydrated', 'verified') else 1
    except Failure as error:
        print('SYNK_BACKUP_MEDIA ' + str(error), file=sys.stderr)
    except Exception:
        # Paths, names and response bodies stay out of the journal.
        print('SYNK_BACKUP_MEDIA FAILED', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
