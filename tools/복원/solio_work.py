"""Select files for the short-interval Solio recovery set. No Git index writes."""
from __future__ import annotations
import json
import os
import re
import sqlite3
import stat
import subprocess
import time
from pathlib import Path

DAY = 86400
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
PROJECTS = ("SYNK-appsscript", "SYNK-talk", "synk-policy", "SYNK-website", "synk-tips")
SKIP = {".git", ".tmp", "node_modules", "__pycache__", ".venv", ".ssh", ".gnupg", ".aws",
        ".cache", ".next", ".azure", ".gcloud", ".kube"}
SECRET = re.compile(r"(^|[._-])(id_rsa|id_ed25519|private[-_]?key|credentials?|secret|password|token|"
                    r"oauth|service[-_]?account|apikey|api_key)s?([._-]|$)", re.I)
KEY_FORMATS = {".pem", ".pfx", ".key", ".p12", ".kdbx", ".ppk", ".jks", ".p8", ".keystore", ".pkcs12", ".pk8"}
DATA_FORMATS = {"", ".json", ".toml", ".txt", ".yaml", ".yml", ".ini", ".config", ".dat",
                ".bin", ".csv", ".xml", ".properties", ".conf", ".bak", ".pickle", ".pkl", ".db", ".sqlite", ".sqlite3", ".old"}
NEVER = {".npmrc", ".netrc", ".git-credentials", ".clasprc.json", "auth.json", ".auth.json",
         "google_accounts.json", "oauth_creds.json", ".claude.json", "claude.json"}


def linked(s):
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s, "st_file_attributes", 0) & 1024)


def safe_path(p):
    for d in (*reversed(p.parents), p):
        if linked(d.lstat()):
            raise ValueError("LINK")
    return p


def excluded(rel):
    if any(x.lower() in SKIP or x.lower().startswith(".env") for x in rel.parts):
        return True
    ext = rel.suffix.lower()
    name = rel.name.lower()
    if name in NEVER or ext in KEY_FORMATS or re.search(r"\.env($|[.-])", name):
        return True
    # A renamed credential such as auth.json.bak or credentials.json.20261201
    # still contains the old credentials. Inspect its original extension too.
    base = re.sub(r"(?:\.(?:bak|backup|old|orig|save|copy|tmp|\d{1,14})|~)+$", "", name)
    if base in NEVER or Path(base).suffix in KEY_FORMATS or re.fullmatch(
            r"(?:id_(?:rsa|dsa|ecdsa|ed25519)|private[-_]?key)(?:\..*)?", name):
        return True
    if base != name and SECRET.search(base) and Path(base).suffix in DATA_FORMATS:
        return True
    # Credential words in the name alone cannot identify source code or documentation.
    return ext in DATA_FORMATS and bool(SECRET.search(name) or
                                       any(x.lower() in {"credentials", "secrets"} for x in rel.parts[:-1]))


def git(root, *args):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", GIT_NO_LAZY_FETCH="1")
    r = subprocess.run(["git", "--no-optional-locks", "-c", "core.fsmonitor=false",
                        "-c", "core.hooksPath=", "-c", "diff.external=", *args],
                       cwd=root, env=env, capture_output=True, timeout=55, creationflags=HIDDEN)
    if r.returncode:
        err = RuntimeError("GIT_SCAN")
        err.private = (str(root) + " " + args[0] + " exit=" + str(r.returncode)).encode()
        raise err
    return r.stdout.decode("utf-8")


def went_elsewhere(root, before):
    """HEAD left the listed commit. Moving forward from it is fine, because that commit is still there.

    Many windows commit to one repository, so branches move every few minutes while this runs."""
    now = git(root, "rev-parse", "--verify", "HEAD").strip()
    return now != before and git(root, "merge-base", before, now).strip() != before


def working_set(root):
    """Include the actual worktree, even when HEAD has not reached the tracking remote."""
    before = git(root, "rev-parse", "--verify", "HEAD").strip()
    # %(HEAD) is '*' only on the checked-out branch, blank on detached HEAD.
    refs = git(root, "for-each-ref", "--format=%(HEAD)%00%(refname)%00%(objectname)%00%(upstream)",
               "refs/heads", "refs/remotes").splitlines()
    commits = {}
    branch = upstream = ""
    for row in refs:
        marker, name, oid, tracking = row.split("\0")
        commits[name] = oid
        if marker == "*" and name.startswith("refs/heads/"):
            branch, upstream = name[len("refs/heads/"):], tracking
    base = next((commits[x] for x in [upstream, "refs/remotes/origin/HEAD",
                 "refs/remotes/origin/master", "refs/remotes/origin/main"] if x in commits), None)
    changed = set(git(root, "ls-files", "--others", "--exclude-standard", "-z").split("\0"))
    changed.update(git(root, "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
                       "--name-only", "-z", before, "--").split("\0"))
    changed.update(git(root, "diff", "--cached", "--no-ext-diff", "--no-textconv",
                       "--no-renames", "--name-only", "-z", before, "--").split("\0"))
    if base and base != before:
        # Comparing just with the upstream tip misses a local change when upstream made
        # the same edit, and on a stale checkout would list upstream-only work.
        common = git(root, "merge-base", base, before).strip()
        changed.update(git(root, "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
                           "--name-only", "-z", common, before, "--").split("\0"))
    elif not base:
        changed.update(git(root, "ls-files", "-z").split("\0"))
    if went_elsewhere(root, before):
        raise RuntimeError("GIT_MOVED")
    return {"head": before, "branch": branch, "upstream": base, "deleted": []}, sorted(changed - {""})


def pack_local(root, stage, info, changed):
    # Save original Git object IDs for every local ref and the whole stash reflog.
    rows = git(root, "for-each-ref", "--format=%(objectname) %(refname)",
               "refs/heads", "refs/remotes").splitlines()
    refs = [r for r in rows if r.partition(" ")[2].startswith("refs/heads/")]
    remotes = [r.partition(" ")[0] for r in rows if r.partition(" ")[2].startswith("refs/remotes/")]
    stashes = git(root, "stash", "list", "--format=%H").splitlines()
    info.update(refs=refs, stash=stashes)
    # The index may hold a different revision from both the worktree and HEAD.
    staged = {}
    for line in git(root, "ls-files", "--stage", "-z").split("\0"):
        if not line:
            continue
        head, name = line.split("\t", 1)
        mode, oid, slot = head.split()
        if name in changed and not excluded(Path(name)) and mode != "160000":
            staged.setdefault(name, []).append([mode, oid, slot])
    info["index"] = staged
    revs = list(dict.fromkeys([info["head"], *(row.split()[0] for row in refs), *stashes]))
    revs.extend(oid for items in staged.values() for mode, oid, slot in items if oid.strip("0"))
    if not all(re.fullmatch("[0-9a-f]{40,64}", r) for r in revs):
        raise RuntimeError("GIT_REVISION")
    # Existing private Git history may itself contain secrets. Never export patches
    # to a public repo or commands. The pack is only ever stored inside encrypted data.
    info["remoteBases"] = sorted(set(remotes))
    dest = stage / (root.name + ".pack")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0")
    with dest.open("xb") as out:
        proc = subprocess.run(["git", "--no-lazy-fetch", "-c", "core.hooksPath=",
                               "pack-objects", "--stdout", "--revs", "--threads=1",
                               "--window-memory=48m", "--no-progress"], stdout=out, stderr=subprocess.PIPE,
                              input=("\n".join(revs + ["^" + r for r in remotes]) + "\n").encode(),
                              env=env, cwd=root, timeout=480, creationflags=HIDDEN)
    if proc.returncode or dest.stat().st_size < 32:
        err = RuntimeError("GIT_PACK")
        err.private = (str(root) + " pack exit=" + str(proc.returncode)).encode()
        raise err
    # The pack holds the object IDs listed above, so a branch or stash that moves meanwhile
    # takes nothing out of it. Its newer commits go into the next round.
    if went_elsewhere(root, info["head"]):
        raise RuntimeError("GIT_MOVED")
    return dest


def snapshot_db(source, output, plan=None):
    try:
        return copy_db(source, output, plan)
    except sqlite3.Error as exc:
        exc.private = str(source).encode()
        raise


def copy_db(source, output, plan=None):
    # Read the committed SQLite view, not a live .db without its WAL.
    deadline = time.monotonic() + 180

    def progress(*_):
        if time.monotonic() > deadline:
            raise TimeoutError("SQLITE_BUSY")
    db = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=3)
    try:
        db.execute('BEGIN')
        db.execute('SELECT count(*) FROM sqlite_master').fetchone()
        # The digest and any fresh copy must see the same committed WAL view.
        if plan is not None and plan.reuse(db, source, output):
            return True
        if os.name == "nt":
            import ctypes
            output.touch(exist_ok=False)
            ctypes.windll.kernel32.SetFileAttributesW(str(output), 0x100)
        target = sqlite3.connect(output)
        try:
            db.backup(target, pages=4096, progress=progress, sleep=0.1)
        finally:
            target.close()
    finally:
        db.close()
    return False


class _SnapshotPacer:
    """Space out Windows scratch writes, never sleep inside a SQLite transaction."""

    def __init__(self):
        self.started = self.ready = time.monotonic()
        self.budget = 22.0 if os.name == "nt" else 0.0

    def before_next(self):
        now = time.monotonic()
        delay = min(self.ready - now, self.budget, self.started + 60 - now)
        if delay > 0:
            time.sleep(delay)
            self.budget -= delay
        self.ready = time.monotonic()

    def copied(self, size):
        # Account for time already spent copying. Never delay a single file by
        # more than two seconds or wait after the last DB.
        self.ready += min(2.0, size / (72 * 1024 * 1024))


def select(home, stage, projects=PROJECTS, now=None, *, plan=None):
    now = time.time() if now is None else now
    pacer = _SnapshotPacer()
    selected = set()
    notes = {"schema": 1, "started": now, "days": 3, "repos": {}, "counts": {}, "filtered": 0, "older": 0}
    # Paths are kept inside the encrypted manifest only, never in console or cloud metadata.
    omitted = {}
    visited = set()
    def omit(path, reason):
        name = str(path)
        if reason != "depth" or name not in visited:
            omitted[name] = reason

    def add(p, group, s=None, days=None):
        if excluded(p):
            omit(p, "excluded")
            return
        s = s or p.lstat()
        if linked(s) or not stat.S_ISREG(s.st_mode):
            omit(p, "link-or-special")
            return
        if days and s.st_mtime < now - days * DAY:
            notes["older"] += 1
            return
        if p not in selected:
            selected.add(p)
            notes["counts"][group] = notes["counts"].get(group, 0) + 1

    def folder(rel, group, suffixes, days=None, depth=8):
        start = home / rel
        try:
            safe_path(start)
        except FileNotFoundError:
            return
        def visit(d, remaining):
            visited.add(str(d))
            omitted.pop(str(d), None)
            with os.scandir(d) as it:
                for e in it:
                    try:
                        s = e.stat(follow_symlinks=False)
                    except FileNotFoundError:
                        raise RuntimeError("FILE_MOVED")
                    if linked(s):
                        omit(e.path, "link")
                        continue
                    if stat.S_ISDIR(s.st_mode):
                        if e.name.lower() in SKIP or e.name.lower().startswith(".env"):
                            omit(e.path, "excluded-directory")
                        elif remaining:
                            visit(Path(e.path), remaining - 1)
                        else:
                            omit(e.path, "depth")
                    elif suffixes is None or e.name.lower().endswith(suffixes):
                        add(Path(e.path), group, s, days)
        visit(start, depth)

    def database(source, group):
        output = stage / source.name
        reused = snapshot_db(source, output, plan) if plan else snapshot_db(source, output)
        meta = output.lstat()
        add(output, group, meta)
        if not reused:
            pacer.copied(meta.st_size)

    for rel in (".claude/CLAUDE.md", ".claude/공통작업선호.md", ".claude/history.jsonl", ".codex/AGENTS.md",
                ".codex/session_index.jsonl", ".gemini/GEMINI.md"):
        try:
            add(safe_path(home / rel), "instructions")
        except FileNotFoundError:
            pass
    for rel in (".agents/skills", ".codex/skills", ".claude/skills", ".gemini/antigravity/skills"):
        folder(rel, "skills", None, depth=24)
    for rel in (".codex/memories_v2", ".codex/memories", ".claude/plans", ".codex/automations"):
        folder(rel, "knowledge", (".md", ".toml", ".txt"))
    for rel in (".codex/sessions", ".codex/archived_sessions"):
        folder(rel, "codex", (".jsonl",), 3)
    folder(".codex/generated_images", "images", (".png", ".jpg", ".webp"), 3)
    folder(".claude/projects", "claude", (".jsonl",), 3, 3)
    folder(".claude/projects", "memory", (".md",), None, 2)
    if home == Path.home():
        from 암호묶음 import CLAUDE_HISTORY_ARCHIVE
        # Each location has its own restore path. Never follow a link from the live tree.
        folder(CLAUDE_HISTORY_ARCHIVE, "claude-archive", (".jsonl",), 3, 4)
        folder(CLAUDE_HISTORY_ARCHIVE, "memory-archive", (".md",), None, 2)
        local = home / "AppData/Local/Claude-Data"
        if local.is_dir():
            for profile in safe_path(local).glob("claude_*"):
                for name in ("claude-code-sessions", "side-session-notes", "local-agent-mode-sessions"):
                    folder(profile / name, "claude-desktop", (".json", ".jsonl", ".md", ".txt"), 3)
    folder(".gemini/antigravity/brain", "gemini", (".md", ".txt", ".json", ".html"), 3, 1)
    for f in safe_path(home / ".codex").glob("state_*.sqlite") if (home / ".codex").is_dir() else ():
        if not re.fullmatch(r"state_[0-9]+\.sqlite", f.name):
            continue
        pacer.before_next()
        safe_path(f)
        for suffix in ("-shm", "-wal", "-journal"):
            try:
                safe_path(Path(str(f) + suffix))
            except FileNotFoundError:
                pass
        database(f, "codex-db")
    dbs = home / ".gemini/antigravity/conversations"
    if dbs.is_dir():
        safe_path(dbs)
        for f in dbs.glob("*.db"):
            s = f.lstat()
            if linked(s) or excluded(Path(f.name)):
                omit(f, "link-or-excluded")
                continue
            wal = Path(str(f) + "-wal")
            try:
                modified = max(s.st_mtime, safe_path(wal).stat().st_mtime)
            except FileNotFoundError:
                modified = s.st_mtime
            if modified < now - 3 * DAY:
                notes["older"] += 1
                continue
            pacer.before_next()
            # Recheck the source and its sidecars after any wait.
            safe_path(f)
            for suffix in ("-wal", "-shm", "-journal"):
                try:
                    safe_path(Path(str(f) + suffix))
                except FileNotFoundError:
                    pass
            database(f, "gemini-db")

    for name in projects:
        root = home / "Documents" / name
        if not root.is_dir():
            raise RuntimeError("PROJECT_MISSING")
        safe_path(root)
        info, names = working_set(root)
        notes["repos"][name] = info
        add(pack_local(root, stage, info, set(names)), "git-pack")
        checked = {root}
        for item in names:
            rel = Path(item)
            if rel.anchor or ".." in rel.parts:
                raise ValueError("GIT_PATH")
            if excluded(rel):
                omit(root / rel, "excluded")
                continue
            p = root / rel
            try:
                if p.parent not in checked:
                    safe_path(p.parent)
                    checked.add(p.parent)
                add(p, "work")
            except FileNotFoundError:
                info["deleted"].append(rel.as_posix())
    if not selected:
        raise RuntimeError("NO_SOURCES")
    notes["omitted"] = [list(pair) for pair in sorted(omitted.items())]
    notes["filtered"] = len(omitted)
    notes["excludedFiles"] = sum(reason == "excluded" for reason in omitted.values())
    manifest = stage / "solio-work.json"
    manifest.write_text(json.dumps(notes, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    selected.add(manifest)
    return sorted(selected), notes, manifest
