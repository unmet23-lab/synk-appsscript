"""Reuse restic's own immutable chunks. No database cache or new restore format."""
from __future__ import annotations
import ctypes
import hashlib
import hmac
import json
import os
import re
import sqlite3
import time
from contextlib import ExitStack, contextmanager

from solio_work import safe_path


def available_memory():
    status = (ctypes.c_uint64 * 8)()
    status[0] = ctypes.sizeof(status)
    return status[2] if ctypes.windll.kernel32.GlobalMemoryStatusEx(status) else 0


def view_digest(db):
    """Hash the read transaction, including committed WAL pages. No mtime shortcut."""
    pages = db.execute("PRAGMA page_count").fetchone()[0]
    size = pages * db.execute("PRAGMA page_size").fetchone()[0]
    # serialize can require both a native buffer and a Python bytes object.
    # Under memory pressure take the ordinary streaming backup instead.
    if not 0 < size <= 1024**3 or not hasattr(db, "serialize"):
        return None
    if available_memory() < (4 << 30) + 3 * size:
        return None
    try:
        image = db.serialize()
    except (sqlite3.Error, MemoryError, OverflowError):
        return None
    if len(image) != size:
        return None
    return hashlib.sha256(image).hexdigest()


@contextmanager
def locked_entry(path, size, mtime):
    """Match the parent's NTFS metadata, but prevent reading any placeholder data.

    Restic can stat this file and reuse its parent. If it needs to read a byte,
    Windows must reject the read and the capture must retry without reuse.
    """
    import msvcrt
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    with path.open("xb") as f:
        handle = ctypes.c_void_p(msvcrt.get_osfhandle(f.fileno()))
        if not k.DeviceIoControl(handle, 0x900C4, None, 0, None, 0,
                                 ctypes.byref(ctypes.c_ulong()), None):  # FSCTL_SET_SPARSE
            raise ctypes.WinError(ctypes.get_last_error())
        # Extending via the C runtime can explicitly write every zero byte.
        # Set the file's logical end directly, then check NTFS allocation.
        if not (k.SetFilePointerEx(handle, ctypes.c_int64(size), None, 0) and k.SetEndOfFile(handle)):
            raise ctypes.WinError(ctypes.get_last_error())
    high = ctypes.c_ulong()
    if k.GetCompressedFileSizeW(str(path), ctypes.byref(high)) != 0 or high.value:
        raise RuntimeError("DB_NOT_SPARSE")
    os.utime(path, ns=(mtime, mtime))
    k.CreateFileW.restype = ctypes.c_void_p
    handle = k.CreateFileW(str(path), 0x80000000, 0, None, 3, 0x80, None)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    # Retain native, non-inheritable handles, not one CRT descriptor per DB.
    try:
        yield
    finally:
        k.CloseHandle(ctypes.c_void_p(handle))


def chunks(node):
    ids = node.get("content")
    if (node.get("type") != "file" or not isinstance(ids, list) or not ids
            or not all(isinstance(i, str) and re.fullmatch("[0-9a-f]{64}", i) for i in ids)):
        raise RuntimeError("DB_TREE")
    return hashlib.sha256("".join(ids).encode("ascii")).hexdigest()


class DatabasePlan(ExitStack):
    """A local, disposable authenticated hint tied to one completed snapshot."""

    def __init__(self, store, state):
        super().__init__()
        self.key = hmac.digest(store.password, b"solio-db-view-v1", "sha256")
        self.path = state / "sqlite-hints.json"
        self.stage = self.parent = None
        self.previous_time = self.latest_time = 0
        self.prior = {}
        self.current = {}
        self.reused = {}
        self.new_bytes = self.reused_bytes = 0
        try:
            raw = safe_path(self.path).read_bytes()
            sig, data = raw[:32], raw[32:]
            if not hmac.compare_digest(sig, hmac.digest(self.key, data, "sha256")):
                return
            hints = json.loads(data)
            rows = store.rounds()
            if (rows and hints["snapshot"] == rows[0]["snapshot"]
                    and re.fullmatch("capture-[a-z0-9_]{8}", hints["stage"])
                    and hints["lastWrite"] < time.time_ns()
                    and hints["sqlite"] == sqlite3.sqlite_version):
                self.previous_time = hints["lastWrite"]
                self.stage, self.parent, self.prior = hints["stage"], hints["snapshot"], hints["items"]
        except (OSError, ValueError, KeyError, TypeError):
            pass  # missing or unreadable hints never prevent a fresh backup

    def reuse(self, db, source, output):
        name = hmac.digest(self.key, str(source).encode("utf-8"), "sha256").hex()
        digest = view_digest(db)
        if digest:
            digest = hmac.digest(self.key, digest.encode("ascii"), "sha256").hex()
        self.current[output] = (name, digest)
        old = self.prior.get(name)
        if not digest or not old or old["view"] != digest:
            return False
        self.enter_context(locked_entry(output, old["size"], old["mtime"]))
        self.reused[output] = old
        self.reused_bytes += old["size"]
        return True

    def before_save(self, paths, stage):
        # Reusing the directory must not let restic assume a same-size new
        # copy (including a Git pack) is unchanged after clock rollback.
        for path in paths:
            if path.parent == stage:
                stamp = path.lstat().st_mtime_ns
                if self.parent and path not in self.reused and stamp <= self.previous_time:
                    raise RuntimeError("DB_STAGE_TIME")
                self.latest_time = max(stamp, self.latest_time)

    def verify(self, store, sid, stage, archive_path):
        # Never sign a round on the strength of timestamps, summary counts or
        # successful restic exit alone. Check the exact ordered content IDs.
        try:
            tree = json.loads(store.run("cat", "tree", sid + ":" + archive_path))
            nodes = {n["name"]: n for n in tree["nodes"]}
        except (ValueError, KeyError, TypeError) as exc:
            raise RuntimeError("DB_TREE") from exc
        if len(nodes) != len(tree["nodes"]):
            raise RuntimeError("DB_TREE")
        items = {}
        for path, (name, digest) in self.current.items():
            meta = path.lstat()
            node = nodes.get(path.name)
            if not node or node.get("size") != meta.st_size or node.get("type") != "file":
                raise RuntimeError("DB_TREE")
            if path not in self.reused:
                self.new_bytes += meta.st_size
            if digest:
                item = dict(view=digest, mtime=meta.st_mtime_ns, size=meta.st_size, chunks=chunks(node))
                if path in self.reused and item != self.reused[path]:
                    raise RuntimeError("DB_REUSE_MISMATCH")
                items[name] = item
        body = json.dumps(dict(snapshot=sid, stage=stage.name, lastWrite=self.latest_time, sqlite=sqlite3.sqlite_version,
                               items=items), sort_keys=True).encode()
        self.hints = hmac.digest(self.key, body, "sha256") + body

    def report(self):
        return dict(copied=len(self.current) - len(self.reused), reused=len(self.reused),
                    copiedBytes=self.new_bytes, reusedBytes=self.reused_bytes,
                    unchecked=sum(not digest for _, digest in self.current.values()))
