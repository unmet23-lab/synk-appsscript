"""Second copy. Only complete, authenticated, append-only restic rounds are published."""
from pathlib import Path
import hashlib
import re

from solio_work import safe_path
from solio_store import ID

ROOT = "Solio-AI-Work-v1"
FIXED = {"repository/config": "config", "key-id": "key-id", "recovery.enc": "recovery.enc"}


def local_name(remote):
    for rel, name in FIXED.items():
        if remote == name:
            return rel
    match = re.fullmatch(r"(keys|data|index|snapshots|rounds)-([a-f0-9]{64})", remote)
    if not match:
        raise ValueError("BAD_REMOTE_NAME")
    kind, key = match.groups()
    if kind == "rounds":
        return "rounds/" + key + ".json"
    if kind == "data":
        return f"repository/data/{key[:2]}/{key}"
    return f"repository/{kind}/{key}"


def objects(store, rows):
    paths = list(FIXED.values())
    repo = safe_path(store.box / "repository")
    for kind in ("keys", "data", "index"):
        folder = safe_path(repo / kind)
        for path in folder.glob("*/*" if kind == "data" else "*"):
            if ID.fullmatch(path.name):
                paths.append(kind + "-" + path.name)
    paths.extend("snapshots-" + row["snapshot"] for row in rows)
    paths.extend("rounds-" + row["snapshot"] for row in reversed(rows))
    return paths


def stage_copy(store, dest):
    """Atomic links on the same NTFS volume. The active writer is never in Solio's scope."""
    import os
    rows = store.rounds()
    if not rows:
        raise RuntimeError("NO_ROUNDS")
    safe_path(dest.parent)
    dest.mkdir(exist_ok=True)
    safe_path(dest)
    for k in objects(store, rows):
        rel = local_name(k)
        source = safe_path(store.box / rel)
        target = dest / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        safe_path(target.parent)
        if target.exists():
            if not safe_path(target).samefile(source):
                raise RuntimeError("STAGE_CONFLICT")
        else:
            os.link(source, target, follow_symlinks=False)


def get_index(drive, folder):
    index = {}
    for obj in drive.children(folder):
        k = obj["name"]
        try:
            local_name(k)
        except ValueError:
            continue
        if not obj.get("md5Checksum") or (k in index and (
                index[k]["md5Checksum"] != obj["md5Checksum"] or
                int(index[k]["size"]) != int(obj["size"]))):
            raise RuntimeError("DUPLICATE_OR_INVALID")
        index[k] = obj
    return index


def digests(path):
    md5, sha = hashlib.md5(), hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            md5.update(chunk)
            sha.update(chunk)
    return md5.hexdigest(), sha.hexdigest()


def publish(store, drive, folder, previous=None):
    rows = store.rounds()
    if not rows:
        raise RuntimeError("NO_ROUNDS")
    expected = objects(store, rows)
    index = get_index(drive, folder)
    sent, total, cache = 0, 0, {}
    for k in expected:
        path = safe_path(store.box / local_name(k))
        s = path.stat()
        stamp = [s.st_size, s.st_mtime_ns, s.st_ctime_ns]
        old = (previous or {}).get(k)
        if old and old[:3] == stamp:
            md5 = old[3]
        else:
            md5, sha = digests(path)
            if k not in FIXED.values() and not k.startswith("rounds-") and sha != k.split("-")[1]:
                raise RuntimeError("DAMAGED_LOCAL_OBJECT")
        if k not in index:
            result, _, _ = drive.upload(path, folder, k)
            sent += 1
            total += s.st_size
        else:
            result = index[k]
        if result.get("md5Checksum") != md5 or int(result["size"]) != s.st_size:
            raise RuntimeError("WRONG_OBJECT")
        cache[k] = stamp + [md5]
    return {"objects": len(expected), "sent": sent, "bytes": total,
            "time": rows[0]["time"], "files": rows[0]["files"]}, cache


def connect(home, kid, writing=False):
    if not re.fullmatch("[a-f0-9]{16}", kid):
        raise ValueError("BAD_KEY_ID")
    import 암호묶음 as bundle
    import 드라이브 as api
    if api.on_hotspot() or (home / "Documents/SYNK_원본창고/upload.stop").exists():
        raise RuntimeError("NETWORK_PAUSED")
    rate = api.Rate(home / "Documents/SYNK_원본창고/upload.mbps", start=12, hold=api.on_hotspot)
    if writing:
        rate.start()
    y = bundle.connect_yuhbs(home, rate)
    parent = y.folder(ROOT + "-" + kid, make=writing)
    if not parent:
        raise RuntimeError("NO_CLOUD")
    return y.drive, parent


def fetch(drive, parent, dest):
    safe_path(dest.parent)
    dest.mkdir()
    index = get_index(drive, parent)
    if not all(x in index for x in FIXED.values()) or not any(k.startswith("rounds-") for k in index):
        raise RuntimeError("NO_RECOVERY_SET")
    for k in sorted(index, key=lambda name: name.startswith("rounds-")):
        obj = index[k]
        target = dest / local_name(k)
        target.parent.mkdir(parents=True, exist_ok=True)
        safe_path(target.parent)
        drive.download(obj["id"], target, obj["md5Checksum"], int(obj["size"]))
    for name in ("locks", "data", "index", "snapshots", "keys"):
        (dest / "repository" / name).mkdir(parents=True, exist_ok=True)
