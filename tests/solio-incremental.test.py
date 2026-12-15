"""Encrypted, local-only recovery drills. No live profile or network access."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import secrets
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "복원"))
import solio_incremental as delta
import solio_store as store
import solio_work as work


@unittest.skipUnless(os.name == "nt" and store.RESTIC.is_file(), "requires Windows Solio restic")
class Incremental(unittest.TestCase):
    def setUp(self):
        # Simulate a known memory budget for our small fixtures. Runtime
        # fallback under memory pressure has its own check below.
        ram = patch.object(delta, "available_memory", return_value=8 << 30)
        self.ram = ram.start()
        self.addCleanup(ram.stop)
        tmp = tempfile.TemporaryDirectory(prefix="db-delta-")
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.state = self.home / "state"
        self.box = self.state / "writer"
        (self.box / "rounds").mkdir(parents=True)
        self.store = store.Store(self.box, secrets.token_hex(32).encode())
        self.store.run("init")
        self.dbs = self.home / ".gemini/antigravity/conversations"
        self.dbs.mkdir(parents=True)
        self.profile = self.home / ".codex"
        self.profile.mkdir()
        self.live = self.profile / "state_1.sqlite"
        self.writer = sqlite3.connect(self.live)
        self.addCleanup(self.writer.close)
        self.writer.execute("PRAGMA journal_mode=WAL")
        self.writer.execute("PRAGMA wal_autocheckpoint=0")
        self.writer.execute("CREATE TABLE t(x)")
        self.writer.execute("INSERT INTO t VALUES(1)")
        self.writer.commit()
        self.fixed = self.dbs / "stable.db"
        self.plain(self.fixed, 3)
        self.hint = self.state / "sqlite-hints.json"

    def plain(self, path, value):
        db = sqlite3.connect(path)
        try:
            db.execute("CREATE TABLE IF NOT EXISTS t(x)")
            db.execute("DELETE FROM t")
            db.execute("INSERT INTO t VALUES(?)", (value,))
            db.commit()
        finally:
            db.close()

    def capture(self, drill=False):
        def select(home, stage, **kw):
            return work.select(home, stage, projects=[], **kw)
        with patch.object(store, "select", select):
            return self.store.capture(self.home, self.state, drill=drill)

    def expected(self):
        with tempfile.TemporaryDirectory(dir=self.home) as tmp:
            files, _, _ = work.select(self.home, Path(tmp), [])
            return {f.name: hashlib.sha256(f.read_bytes()).digest() for f in files if f.suffix != ".json"}

    def test_new_round_is_standalone_even_without_parent_or_hints(self):
        before = self.expected()
        self.assertEqual(self.capture()["databases"]["copied"], 2)
        self.assertNotIn(b"stable.db", self.hint.read_bytes())
        with patch.object(delta, "locked_entry", wraps=delta.locked_entry) as locked:
            report = self.capture(drill=True)
        self.assertEqual(locked.call_count, 2)
        self.assertEqual(report["databases"]["copiedBytes"], 0)
        # The main file is identical, only committed WAL pages have changed.
        main = self.live.read_bytes()
        self.writer.execute("UPDATE t SET x=2")
        self.writer.commit()
        self.assertEqual(self.live.read_bytes(), main)
        report = self.capture()
        self.assertEqual((report["databases"]["copied"], report["databases"]["reused"]), (1, 1))
        after = self.expected()
        self.assertNotEqual(before[self.live.name], after[self.live.name])
        # A same-size database edit with restored mtime is still a new view.
        stamp = self.fixed.stat()
        self.plain(self.fixed, 4)
        os.utime(self.fixed, ns=(stamp.st_atime_ns, stamp.st_mtime_ns))
        self.assertEqual(self.fixed.stat().st_size, stamp.st_size)
        self.assertEqual(self.capture()["databases"]["copied"], 1)
        latest = self.expected()
        self.assertNotEqual(after[self.fixed.name], latest[self.fixed.name])
        self.writer.close()
        self.profile.rename(self.home / "offline")
        self.dbs.rename(self.home / "hidden")
        self.hint.unlink()
        self.assertFalse(list(self.state.glob("capture-*")))
        rows = self.store.rounds()
        self.assertEqual(len(rows), 4)
        for row, expected in zip(reversed(rows), [before, before, after, latest]):
            # Remove the preceding snapshot metadata after each restore. Only
            # the encrypted shared data packs and current snapshot are needed.
            restored = self.store.restore(row, self.home)
            result = {}
            for path in restored.rglob("*"):
                if path.suffix in (".db", ".sqlite"):
                    result[path.name] = hashlib.sha256(path.read_bytes()).digest()
                    db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
                    try:
                        self.assertEqual(db.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                    finally:
                        db.close()
            self.assertEqual(result, expected)
            (self.box / "repository/snapshots" / row["snapshot"]).rename(self.home / row["snapshot"])

    def test_bad_tree_cannot_complete_and_existing_retry_uses_full_copy(self):
        self.capture()
        signed = self.hint.read_bytes()
        run = self.store.run

        def corrupt(*args, **kw):
            data = run(*args, **kw)
            if args[:2] == ("cat", "tree"):
                tree = json.loads(data)
                for node in tree["nodes"]:
                    if node["name"] == self.fixed.name:
                        node["content"] = ["0" * 64]
                return json.dumps(tree).encode()
            return data

        with patch.object(self.store, "run", corrupt), self.assertRaisesRegex(RuntimeError, "DB_REUSE_MISMATCH"):
            self.capture()
        self.assertEqual(self.hint.read_bytes(), signed)
        self.assertEqual(len(self.store.rounds()), 1)
        self.assertFalse(list(self.state.glob("capture-*")))
        with patch.object(delta, "locked_entry", side_effect=AssertionError):
            retry = self.capture(drill=True)
            self.assertNotIn("databases", retry)
            self.assertEqual(retry["retryAfter"], "DB_REUSE_MISMATCH")
            self.assertEqual(self.hint.read_bytes(), b"")
        self.assertEqual(len(self.store.rounds()), 2)
        self.hint.write_bytes(signed)
        self.assertEqual(self.capture()["databases"]["copied"], 2)  # stale hints

    def test_bad_hints_expired_files_and_unavailable_fingerprint(self):
        self.capture()
        self.hint.write_bytes(self.hint.read_bytes() + b"x")
        self.assertEqual(self.capture()["databases"]["copied"], 2)
        os.utime(self.fixed, (1000000000, 1000000000))
        self.plain(self.dbs / "new.db", 5)
        self.plain(self.dbs / "credentials.db", 6)
        report = self.capture(drill=True)
        self.assertEqual(report["counts"], {"codex-db": 1, "gemini-db": 1})
        self.assertEqual(report["databases"]["reused"], 1)
        restored = self.store.restore(self.store.rounds()[0], self.home)
        self.assertEqual([f.name for f in restored.rglob("*.db")], ["new.db"])
        self.ram.return_value = 3 << 30
        report = self.capture()["databases"]
        self.assertEqual((report["copied"], report["unchecked"]), (2, 2))

    def test_stage_clock_rollback_including_pack(self):
        self.capture()
        with patch.object(delta.time, "time_ns", return_value=1):
            with delta.DatabasePlan(self.store, self.state) as plan:
                self.assertIsNone(plan.parent)
        with delta.DatabasePlan(self.store, self.state) as plan:
            self.assertIsNotNone(plan.parent)
            with store.scratch_space(self.state, "capture", plan.stage) as stage:
                for name in ("work.pack", "stable.db", "solio-work.json"):
                    f = stage / name
                    f.write_bytes(b"new contents")
                    t = plan.previous_time
                    os.utime(f, ns=(t, t))
                    with self.assertRaisesRegex(RuntimeError, "DB_STAGE_TIME"):
                        plan.before_save([f], stage)
        self.assertEqual(len(self.store.rounds()), 1)

    def test_git_retry_rereads_the_database(self):
        self.capture()
        with patch.object(self.store, "save", side_effect=RuntimeError("GIT_MOVED")):
            with self.assertRaisesRegex(RuntimeError, "GIT_MOVED"):
                self.capture()
        self.writer.execute("UPDATE t SET x=42")
        self.writer.commit()
        result = self.capture(drill=True)
        self.assertEqual(result["retryAfter"], "GIT_MOVED")
        self.assertEqual(result["databases"]["copied"], 1)
        self.assertEqual(result["databases"]["reused"], 1)
        restored = self.store.restore(self.store.rounds()[0], self.home)
        self.assertEqual(hashlib.sha256(next(restored.rglob("*.sqlite")).read_bytes()).digest(),
                         self.expected()[self.live.name])

    def test_sparse_entry_cannot_be_read(self):
        import msvcrt
        path = self.home / "empty.db"
        with patch.object(msvcrt, "open_osfhandle", side_effect=AssertionError), \
                delta.locked_entry(path, 2**20, self.fixed.stat().st_mtime_ns):
            self.assertEqual(path.stat().st_size, 2**20)
            with self.assertRaises(OSError):
                path.read_bytes()
        self.assertEqual(ctypes.windll.kernel32.GetCompressedFileSizeW(str(path), None), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
