"""Local only. No account, production password or network required."""
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "복원"))
import solio_work as work
import solio_store as store
import solio_cloud as cloud
import solio_resume as entry
from 암호묶음 import BundleLock, BundleBusy


class Drive:
    def __init__(self):
        self.files = {}
        self.cut = False

    def children(self, _):
        return [self.meta(k) for k in self.files]

    def meta(self, name):
        return {"id": name, "name": name, "size": len(self.files[name]),
                "md5Checksum": hashlib.md5(self.files[name]).hexdigest()}

    def upload(self, path, parent, name):
        if self.cut and name.startswith("snapshots-"):
            raise OSError("interrupted")
        self.files[name] = path.read_bytes()
        return self.meta(name), "", ""

    def download(self, key, target, md5, size):
        target.write_bytes(self.files[key])


class Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="solio-drill-")
        self.d = Path(self.temp.name).resolve()
        self.assertEqual(self.d.parent, Path(tempfile.gettempdir()).resolve())
        self.addCleanup(self.temp.cleanup)

    def test_half_day_logon_and_missed_slots(self):
        start = 1797400000
        stamp = {"ok": True, "key": "test", "time": (start + 70) * 10**9}
        with patch.object(entry, "STATE", self.d), patch.object(entry, "run", return_value=0) as run, \
                patch.object(entry.time, "time") as clock:
            clock.return_value = start
            self.assertEqual(entry.scheduled(start), 0)
            self.assertEqual(run.call_args_list, [call("backup"), call("sync")])
            for name in ("backup", "sync"):
                (self.d / (name + ".json")).write_text(json.dumps(stamp))
            run.reset_mock()
            clock.return_value = start + 12 * 3600 - 1
            self.assertEqual(entry.scheduled(start), 0)
            run.assert_not_called()
            for elapsed in (12 * 3600, 49 * 3600):
                clock.return_value = start + elapsed
                self.assertEqual(entry.scheduled(start), 0)
                self.assertEqual(run.call_args_list, [call("backup"), call("sync")])
                run.reset_mock()

    def test_half_day_retry_only_unfinished_work(self):
        start = 1797400000
        stamp = {"ok": True, "key": "test", "time": (start + 70) * 10**9}
        with patch.object(entry, "STATE", self.d), patch.object(entry, "run", return_value=1) as run, \
                patch.object(entry.time, "time", return_value=start + 1800):
            self.assertEqual(entry.scheduled(start), 1)
            run.assert_called_once_with("backup")
            (self.d / "backup.json").write_text(json.dumps(stamp))
            for report in ({}, dict(stamp, ok=False), dict(stamp, key="old"), dict(stamp, time=1)):
                (self.d / "sync.json").write_text(json.dumps(report))
                run.reset_mock()
                self.assertEqual(entry.scheduled(start), 1)
                run.assert_called_once_with("sync")

    def test_half_day_status(self):
        start = 1797400000
        for name in ("backup", "sync", "check"):
            (self.d / (name + ".json")).write_text(json.dumps({
                "ok": True, "time": start * 10**9, "completed": start}))
        with patch.object(entry, "STATE", self.d), patch.object(entry, "protected", return_value=True), \
                patch.object(entry.time, "time") as clock, patch("sys.stdout", new=io.StringIO()):
            clock.return_value = start + 12 * 3600
            self.assertEqual(entry.summary(), 0)
            clock.return_value += 20 * 60
            self.assertEqual(entry.summary(), 1)
            (self.d / "backup.json").write_text(json.dumps({"ok": True, "time": int(clock.return_value * 1e9)}))
            self.assertEqual(entry.summary(), 0)
            clock.return_value += 10 * 60
            self.assertEqual(entry.summary(), 1)

    def test_unsafe(self):
        for bad in ["../bad", "D:/bad", "a/b:c", "d/../x", "x\\y", "//bad", "con.txt", "NUL"]:
            with self.assertRaises(ValueError, msg=bad):
                store.safe_member(bad)
        with self.assertRaises(ValueError):
            cloud.local_name("../outside")
        data = io.BytesIO()
        with tarfile.open(mode="w", fileobj=data) as tar:
            f = tarfile.TarInfo("link")
            f.type = tarfile.SYMTYPE
            f.linkname = "../a"
            tar.addfile(f)
        data.seek(0)
        with self.assertRaises(ValueError):
            store.extract(data, self.d)
        with BundleLock(self.d / "busy"):
            with self.assertRaises(BundleBusy):
                with BundleLock(self.d / "busy"):
                    pass

    def test_temp_and_failure(self):
        other = self.d / "capture-12345678"
        other.mkdir()
        old = self.d / "capture-abcdefgh"
        old.mkdir()
        (old / ".solio-temporary").write_bytes(old.name.encode())
        with store.scratch_space(self.d, "capture") as new:
            self.assertTrue(new.is_dir())
            self.assertFalse(old.exists())
            self.assertTrue(other.is_dir())
        self.assertFalse(new.exists())
        (self.d / "rounds").mkdir()
        v = store.Store(self.d, secrets.token_hex(32).encode())
        first = v.record("a"*64, 1)
        (self.d / "rounds" / ("b"*64 + ".json")).write_bytes(b"{")
        with self.assertRaises(ValueError):
            v.rounds()
        with self.assertRaises(RuntimeError), patch.object(v, "run", side_effect=RuntimeError("RESTIC_BACKUP_3")):
            v.save([other], other)
        with self.assertRaises(RuntimeError), patch.object(v, "run", return_value=json.dumps(
                {"total_files_processed": 0, "snapshot_id": "c"*64}).encode()):
            v.save([other], other)
        self.assertEqual(v.rounds(True)[0]["snapshot"], first["snapshot"])
        args = type("Args", (), dict(cloud=False, key_id="0"*16, source=None, target=self.d, list=True, snapshot=None))
        (self.d / "device.dpapi").touch()
        with patch.object(entry, "RESTIC", Path(sys.executable)), patch.object(entry, "STATE", self.d), \
                patch.object(entry, "box_path", return_value=self.d), patch.object(entry, "local", return_value=v):
            self.assertEqual(entry.recover(args), 0)

    def test_key_and_settings(self):
        kid = "0" * 16
        other = "1" * 16
        with patch.object(entry, "STATE", self.d), patch.object(entry, "KEYS", self.d):
            (self.d / "writer").mkdir()
            (self.d / "writer/key-id").write_text(kid)
            (self.d / ("비밀키_잠금-" + kid + ".json")).touch()
            self.assertEqual(entry.recovery_id(None), kid)
            self.assertEqual(entry.recovery_id(other), other)
            self.assertNotEqual(entry.vault_state(kid), entry.vault_state(other))
            with self.assertRaises(RuntimeError):
                entry.local(kid=other)
            with self.assertRaises(ValueError):
                entry.recovery_id("../bad")
        for data in ({}, {"lastBackup": None}, {"lastBackup": {"at": "bad"}}):
            with patch.object(entry, "load", return_value=data):
                self.assertFalse(entry.protected())
        (self.d / "key-id").write_text(kid)
        (self.d / ".synk-backup-key").mkdir()
        (self.d / ".synk-backup-key/비밀키_잠금.json").write_bytes(b"fiction")
        def unlock(cmd, **kwargs):
            self.assertEqual((cmd[-1].parent / "비밀키_잠금.json").read_bytes(), b"fiction")
            cmd[-1].write_bytes(b"test")
        with patch.object(Path, "home", return_value=self.d), patch.object(subprocess, "run", side_effect=unlock):
            self.assertEqual(store.portable_key(self.d), b"test")

    def test_notification_receipt(self):
        replies = iter([{"eventId": "other"}, {"code": "OS_HISTORY_UNCONFIRMED"}, {"accepted": False},
                        {"status": 1}, {}])
        def respond(cmd, **kwargs):
            self.assertEqual(cmd[cmd.index("-ExecutionPolicy") + 1], "RemoteSigned")
            event = json.loads(cmd[-1].read_bytes())
            output = dict(accepted=True, eventId=event["id"], code="OS_HISTORY_CONFIRMED")
            output.update(next(replies))
            return subprocess.CompletedProcess(cmd, output.pop("status", 0), json.dumps(output).encode())
        with patch.object(entry, "STATE", self.d), patch.object(subprocess, "run") as runner, \
                patch.dict(os.environ, {"SystemRoot": str(self.d)}):
            runner.side_effect = respond
            with patch.dict(os.environ):
                del os.environ["SystemRoot"]
                self.assertFalse(entry.notify("sync"))
                runner.assert_not_called()
            for _ in range(4):
                self.assertFalse(entry.notify("sync"))
            self.assertTrue(entry.notify("sync"))
            self.assertTrue(entry.notify("sync"))
            self.assertEqual(runner.call_count, 5)

    def test_select(self):
        p = self.d / "Documents/project"
        p.mkdir(parents=True)
        def git(*args):
            return subprocess.check_output(["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                                            "-c", "core.hooksPath=", *args], cwd=p, stderr=subprocess.PIPE,
                                           env={k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")})
        git("init", "-b", "main")
        def commit(body):
            (p / "local.js").write_text(body)
            git("add", "local.js")
            git("commit", "-m", "test")
        commit("base")
        git("update-ref", "refs/remotes/origin/main", "HEAD")
        commit("local")
        (p / "local.js").write_text("in stash")
        git("stash", "push")
        git("switch", "-c", "other")
        commit("other")
        git("switch", "main")
        for name in ["draft.js", ".env", ".env.test", "auth.json", ".credentials.json", "id_rsa"]:
            (p / name).write_text("fiction")
        for name in ["password-reset.js", "token.ts", "oauth.py", "oauth-plan.md", "oauth.sql", "reset-password.ps1", "token-util.sh",
                     "credentials/schema.rb", "env.ps1", "env.sh", "env-schema.json", "env-dev/code.rb",
                     "cli-password-setup.cmd", "a-token-b.jsonl", "oauth-setup.ps1", "token-check.cmd"]:
            self.assertFalse(work.excluded(Path("src/cache") / name))
        for name in ["prod.env", "google-credentials.json", "credentials-prod.json", "id_rsa", ".env.local",
                     "token.pickle", "credentials.db", "id_rsa.old", "credentials.json.20261201",
                     "AuthKey_X.p8", "release.keystore", "auth.json.bak"]:
            self.assertTrue(work.excluded(Path(name)), name)
        git("add", "draft.js")
        staged_oid = git("rev-parse", ":draft.js").decode().strip()
        (p / "draft.js").write_text("new local version")
        with (p / "large.bin").open("wb") as f:
            f.truncate(2 * 1024**3 + 1)
        docs = self.d / ".claude/plans/test-token-version"
        docs.mkdir(parents=True)
        (docs / "oauth-plan.md").write_text("safe")
        skill = self.d / ".claude/skills/a/scripts"
        skill.mkdir(parents=True)
        (skill / "run.py").write_text("pass")
        (skill / "token.pickle").write_text("excluded")
        stage = self.d / "tmp"
        stage.mkdir()
        dbs = self.d / ".gemini/antigravity/conversations"
        dbs.mkdir(parents=True)
        db = sqlite3.connect(dbs / "a.db")
        try:
            db.execute("pragma journal_mode=wal")
            db.execute("create table t(x)")
            db.execute("insert into t values(42)")
            db.commit()
            files, notes, _ = work.select(self.d, stage, ["project"])
        finally:
            db.close()
        self.assertEqual({x.name for x in files}, {"draft.js", "run.py", "oauth-plan.md", "large.bin", "local.js", "project.pack", "a.db", "solio-work.json"})
        self.assertIn([str(skill / "token.pickle"), "excluded"], notes["omitted"])
        self.assertEqual(notes["counts"]["skills"], 1)
        self.assertIn([str(p / ".env"), "excluded"], notes["omitted"])
        self.assertEqual(notes["repos"]["project"]["index"]["draft.js"][0][1], staged_oid)
        self.assertEqual(len(notes["repos"]["project"]["stash"]), 1)
        self.assertEqual(len(notes["repos"]["project"]["refs"]), 2)
        self.assertGreater((stage / "project.pack").stat().st_size, 32)
        db = sqlite3.connect(stage / "a.db")
        self.assertEqual(db.execute("select * from t").fetchone(), (42,))
        db.close()
        retry = self.d / "new-attempt"
        retry.mkdir()
        with patch.object(work, "working_set", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                work.select(self.d, retry, ["project"])

    @unittest.skipUnless(store.RESTIC.is_file(), "needs Solio's Windows restic")
    def test_cold_restore(self):
        state = self.d / "state"
        state.mkdir()
        keys = self.d / "keys"
        keys.mkdir()
        script = """
        const a=require('./암호.js'), fs=require('fs'), path=require('path'), d=process.argv[1];
        const x=a.makeKeys('only local testing here');
        fs.writeFileSync(path.join(d,'비밀키_잠금.json'),JSON.stringify(x.locked));
        fs.writeFileSync(path.join(d,'공개키.pem'),x.pubPem);
        """
        subprocess.run(["node", "-e", script, keys], cwd=store.BASE, check=True)
        writer = state / "writer"
        pwd = store.setup(writer, state, keys)
        self.assertEqual(store.dpapi((state / "device.dpapi").read_bytes(), True), pwd)
        with self.assertRaises(FileExistsError):
            store.setup(writer, state, keys)
        v = store.Store(writer, pwd)
        f = self.d / "project.txt"
        f.write_bytes(b"first")
        first = v.save([f], f)
        dest = self.d / "copy"
        cloud.stage_copy(v, dest)
        mirror = store.Store(dest, pwd)
        self.assertFalse((dest / "비밀키_잠금.json").exists())
        drive = Drive()
        report, cache = cloud.publish(mirror, drive, "x")
        self.assertTrue(report["sent"])
        self.assertFalse(any("project" in k for k in drive.files))
        self.assertEqual(cloud.publish(mirror, drive, "x", cache)[0]["sent"], 0)
        drive.files["unrelated"] = b"ignored"
        self.assertEqual(cloud.publish(mirror, drive, "x", cache)[0]["sent"], 0)
        f.write_bytes(b"second version")
        second = v.save([f], f)
        with patch.object(v, "run", side_effect=OSError):
            with self.assertRaises(OSError):
                v.save([f], f)
        self.assertEqual(len(v.rounds()), 2)
        cloud.stage_copy(v, dest)
        drive.cut = True
        with self.assertRaises(OSError):
            cloud.publish(mirror, drive, "x")
        self.assertNotIn("rounds-" + second["snapshot"], drive.files)
        drive.cut = False
        cloud.publish(mirror, drive, "x")
        f.unlink()
        state.rename(self.d / "old")
        dest.rename(self.d / "unavailable")
        new = self.d / "download"
        cloud.fetch(drive, "x", new)
        with self.assertRaises(ValueError):
            store.Store(new, secrets.token_hex(32).encode()).rounds()
        unlock = """
        const a=require('./암호.js'), fs=require('fs');
        const priv=a.unlockPrivate(JSON.parse(fs.readFileSync(process.argv[1])), 'only local testing here');
        a.decryptFile(priv,process.argv[2],process.argv[3]).catch(()=>process.exit(1))
        """
        subprocess.run(["node", "-e", unlock, keys / "비밀키_잠금.json", new / "recovery.enc", self.d / "test-key"],
                       cwd=store.BASE, check=True)
        fresh = store.Store(new, (self.d / "test-key").read_bytes())
        f.write_bytes(b"never overwrite")
        for row, expected in zip(fresh.rounds(), [b"second version", b"first"]):
            output = fresh.restore(row, self.d)
            self.assertEqual(next(output.rglob(f.name)).read_bytes(), expected)
            self.assertEqual(f.read_bytes(), b"never overwrite")
        args = type("Args", (), dict(source=None, cloud=True, target=self.d, list=True,
                                     snapshot=None, key_id=(new / "key-id").read_text()))
        (keys / "공개키.pem").unlink()
        with patch.object(entry, "KEYS", keys), patch.object(cloud, "connect", return_value=(drive, "x")), \
                patch.object(entry, "portable_key", return_value=fresh.password):
            self.assertEqual(entry.recover(args), 0)
            with patch.object(cloud, "fetch", side_effect=OSError):
                with self.assertRaises(OSError):
                    entry.recover(args)
        self.assertFalse(list(self.d.glob("Solio-download-*")))
        (new / "repository/data").rename(self.d / "missing")
        before = set(self.d.glob("Solio-*"))
        with self.assertRaises(Exception):
            fresh.restore(fresh.rounds()[0], self.d)
        self.assertEqual(before, set(self.d.glob("Solio-*")))


if __name__ == "__main__":
    unittest.main(verbosity=2)
