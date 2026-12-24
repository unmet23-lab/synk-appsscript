"""Isolated regression checks for the short-interval Windows backup."""
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "복원"))
import solio_work as work


class LoadTests(unittest.TestCase):
    def test_no_delay_on_slow_io_or_expired_budget(self):
        with patch.object(work.time, "monotonic", return_value=0) as clock, \
                patch.object(work.time, "sleep") as wait:
            pace = work._SnapshotPacer()
            pace.budget = 2.25
            pace.before_next()
            pace.copied(500 << 20)
            clock.return_value = 3
            pace.before_next()
            wait.assert_not_called()
            for _ in range(4):
                pace.copied(500 << 20)
                pace.before_next()
            self.assertEqual([c.args[0] for c in wait.call_args_list], [2, .25])
            clock.return_value = 62
            pace.budget = 22
            pace.before_next()
            pace.copied(500 << 20)
            pace.before_next()
            self.assertEqual(wait.call_count, 2)

    def test_only_wait_between_completed_copies(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp).resolve()
            dbs = home / ".gemini/antigravity/conversations"
            dbs.mkdir(parents=True)
            stage = home / "stage"
            stage.mkdir()
            for name in ["one.db", "two.db"]:
                db = sqlite3.connect(dbs / name)
                try:
                    db.execute("CREATE TABLE x(v)")
                finally:
                    db.close()
            events = []
            snapshot = work.snapshot_db

            def copy(src, dest):
                events.append("open")
                snapshot(src, dest)
                events.append("closed")

            pacer = work._SnapshotPacer()
            pacer.budget = 22
            with patch.object(work, "_SnapshotPacer", return_value=pacer), \
                    patch.object(work.time, "monotonic", return_value=pacer.started), \
                    patch.object(work.time, "sleep", side_effect=lambda _: events.append("wait")), \
                    patch.object(work, "snapshot_db", copy):
                work.select(home, stage, [])
            self.assertEqual(events, ["open", "closed", "wait", "open", "closed"])

            # An excluded or expired file after the last real DB must not
            # trigger a wait. Codex is always considered before Gemini.
            (home / ".codex").mkdir()
            (dbs / "one.db").rename(home / ".codex/state_1.sqlite")
            os.utime(dbs / "two.db", (1000000000, 1000000000))
            (dbs / "credentials.db").touch()
            second = home / "next"
            second.mkdir()
            with patch.object(work._SnapshotPacer, "before_next", autospec=True) as before:
                _, notes, _ = work.select(home, second, [])
            self.assertEqual(notes["counts"], {"codex-db": 1})
            self.assertEqual(before.call_count, 1)

    def test_wal_snapshot_between_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp).resolve()
            dbs = home / ".gemini/antigravity/conversations"
            dbs.mkdir(parents=True)
            writer = sqlite3.connect(dbs / "live.db")
            try:
                writer.execute("PRAGMA journal_mode=WAL")
                writer.execute("CREATE TABLE t(v)")
                for n in [1, 2]:
                    writer.execute("INSERT INTO t VALUES(?)", (n,))
                    writer.commit()
                    stage = home / str(n)
                    stage.mkdir()
                    _, notes, _ = work.select(home, stage, [])
                    self.assertEqual(notes["counts"], {"gemini-db": 1})
                    snapshot = sqlite3.connect(stage / "live.db")
                    try:
                        self.assertEqual(snapshot.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                        self.assertEqual(snapshot.execute("SELECT max(v) FROM t").fetchone(), (n,))
                    finally:
                        snapshot.close()
            finally:
                writer.close()

    def test_tracking_branch_detach_and_ref_movement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}

            def run(*args):
                return subprocess.check_output(["git", "-c", "core.hooksPath=", "-c", "user.name=t",
                    "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", *args],
                    cwd=root, env=env, stderr=subprocess.PIPE).decode().strip()

            run("init", "-b", "topic/local")
            run("commit", "--allow-empty", "-m", "start")
            base = run("rev-parse", "HEAD")
            run("remote", "add", "other", ".")
            run("update-ref", "refs/remotes/other/base", base)
            run("branch", "--set-upstream-to=other/base")
            (root / "draft.txt").write_bytes(b"saved")
            run("add", "draft.txt")
            run("commit", "-m", "second")
            run("update-ref", "refs/remotes/origin/main", "HEAD")
            info, paths = work.working_set(root)
            self.assertEqual((info["branch"], info["upstream"], paths), ("topic/local", base, ["draft.txt"]))
            run("switch", "--detach")
            detached, _ = work.working_set(root)
            self.assertEqual((detached["branch"], detached["upstream"]), ("", info["head"]))
            git = work.git

            def meanwhile(*command):
                # Another window runs one command while the listing is under way.
                left = [command]

                def moving(repo, *args):
                    result = git(repo, *args)
                    if args[0] == "ls-files" and left:
                        run(*left.pop())
                    return result
                return patch.object(work, "git", moving)

            with meanwhile("branch", "moved"):
                work.pack_local(root, root, detached, set()).unlink()
            self.assertEqual(detached["remoteBases"], sorted([info["head"], base]))
            self.assertEqual(detached["refs"], [info["head"] + " refs/heads/topic/local"])

            # A commit that exists only here is in the pack even if its branch is gone by the end.
            run("switch", "-c", "only-here")
            (root / "only.txt").write_bytes(b"not pushed")
            run("add", "only.txt")
            run("commit", "-m", "only here")
            kept = run("rev-parse", "HEAD")
            run("switch", "--detach", info["head"])
            listed, _ = work.working_set(root)
            with meanwhile("branch", "-D", "only-here"):
                pack = work.pack_local(root, root, listed, set())
            self.assertIn(kept + " refs/heads/only-here", listed["refs"])
            run("index-pack", str(pack))
            self.assertIn(kept, run("verify-pack", "-v", str(pack)))
            for f in root.glob(pack.stem + ".*"):
                f.chmod(0o600)
                f.unlink()

            # A commit on top keeps the listing valid. Going back to another commit does not.
            with meanwhile("commit", "--allow-empty", "-m", "from another window"):
                listed, _ = work.working_set(root)
            with meanwhile("commit", "--allow-empty", "-m", "one more"):
                work.pack_local(root, root, listed, set()).unlink()
            now, _ = work.working_set(root)
            with meanwhile("reset", "--hard", base), self.assertRaisesRegex(RuntimeError, "GIT_MOVED"):
                work.pack_local(root, root, now, set())
            run("reset", "--hard", now["head"])
            with meanwhile("reset", "--hard", base), self.assertRaisesRegex(RuntimeError, "GIT_MOVED"):
                work.working_set(root)


if __name__ == "__main__":
    unittest.main(verbosity=2)
