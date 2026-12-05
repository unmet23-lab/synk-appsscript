"""허깅페이스 비공개 저장소 보관(--보관 hf)과 무팝업 노트북을 망과 실제 허깅페이스 없이 시험한다.
python -X utf8 tests/코랩HF.test.py

가짜 HfApi(FakeHfApi)는 임시 폴더를 저장소처럼 쓴다. 실제 망 호출은 0건이다.
"""
import ast
import contextlib
import fnmatch
import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("코랩", REPO / "tools" / "코랩.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
from colab import build_notebooks as nbs, common as c, hf_storage as hf, integrations as g, job_specs as j  # noqa: E402

_연동spec = importlib.util.spec_from_file_location("코랩연동시험", REPO / "tests" / "코랩연동.test.py")
연동 = importlib.util.module_from_spec(_연동spec)
_연동spec.loader.exec_module(연동)

FREE = {"ok": True, "currentBalance": 0.0, "eligibleGpus": ["T4"], "ineligibleGpus": ["H100", "G4", "A100", "L4"], "paidUnlocked": False}
REPO_ID = "tester/synk-colab-jobs"
# 저장소 검사에 진짜 열쇠로 보이지 않게 조각을 이어 만든 가짜 토큰
FAKE_TOKEN = "hf" + "_" + "Tq7Lm" * 6
LOCAL_ROOT = '"/content/synk_work"'
SETTLE = "HF_LOCK_SEC, HF_LOCK_BEAT_SEC, HF_LOCK_SETTLE_SEC = 1800, 600, 3"
MODELS = ("torch", "faster_whisper", "sentence_transformers", "pyannote", "insightface", "mediapipe", "qwen_asr", "unsloth", "librosa", "cv2")


class RepositoryNotFoundError(Exception):
    pass


class EntryNotFoundError(Exception):
    pass


class Conflict(Exception):
    """parent_commit이 머리가 아니면 허깅페이스 서버가 돌려주는 412."""

    def __init__(self, text):
        super().__init__(text)
        self.response = types.SimpleNamespace(status_code=412)


class FakeHfApi:
    """허깅페이스 HfApi에서 우리가 쓰는 것만 흉내 낸다. 저장소마다 임시 폴더 하나다.

    커밋마다 머리 sha가 바뀌고 그때의 파일 전체를 스냅숏으로 남긴다. parent_commit이 머리가 아니면 412로 거절하고,
    revision을 주면 그 스냅숏에서 읽는다.
    """

    def __init__(self, root, created_private=True):
        self.root = Path(root)
        self.repos = {}
        self.created_private = created_private
        self.commits = []
        self.extra_files = []
        self.fail_download = None
        self.heads, self.snapshots, self.seq = {}, {}, 0
        self.downloads = []

    def _dir(self, repo_id):
        return self.root / repo_id.replace("/", "__")

    def _commit(self, repo_id):
        d = self._dir(repo_id)
        self.seq += 1
        sha = hashlib.sha1(f"{repo_id}:{self.seq}".encode()).hexdigest()      # 실제처럼 앞자리도 고르게 퍼진 40자
        self.heads[repo_id] = sha
        self.snapshots[(repo_id, sha)] = {p.relative_to(d).as_posix(): p.read_bytes() for p in d.rglob("*") if p.is_file()}
        return sha

    def _check_parent(self, repo_id, parent_commit):
        if parent_commit is not None and parent_commit != self.heads.get(repo_id):
            raise Conflict("412 Precondition Failed: parent commit is not the head")

    def add_repo(self, repo_id, private=True):
        self.repos[repo_id] = {"private": private}
        self._dir(repo_id).mkdir(parents=True, exist_ok=True)
        self._commit(repo_id)

    def dataset_info(self, repo_id, **kw):
        if repo_id not in self.repos:
            raise RepositoryNotFoundError(f"404 {repo_id}")
        return types.SimpleNamespace(id=repo_id, private=self.repos[repo_id]["private"], sha=self.heads.get(repo_id))

    def create_repo(self, repo_id, repo_type=None, private=False, exist_ok=False, **kw):
        assert repo_type == "dataset" and private is True
        if repo_id not in self.repos:
            self.add_repo(repo_id, self.created_private)

    def list_repo_files(self, repo_id, repo_type=None, revision=None, **kw):
        assert repo_type == "dataset"
        if revision is not None:
            files = list(self.snapshots[(repo_id, revision)])
        else:
            d = self._dir(repo_id)
            files = [p.relative_to(d).as_posix() for p in d.rglob("*") if p.is_file()] if d.exists() else []
        return sorted(files + list(self.extra_files))

    def _put(self, repo_id, path, data):
        p = self._dir(repo_id) / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
        return p

    def write(self, repo_id, path, data):
        """시험이 원격을 직접 고칠 때 쓴다. 커밋 하나로 센다."""
        p = self._put(repo_id, path, data)
        self._commit(repo_id)
        return p

    def read(self, repo_id, path):
        return (self._dir(repo_id) / path).read_bytes()

    def exists(self, repo_id, path):
        return (self._dir(repo_id) / path).is_file()

    def upload_folder(self, repo_id, folder_path, path_in_repo="", repo_type=None, commit_message=None,
                      allow_patterns=None, ignore_patterns=None, parent_commit=None, delete_patterns=None, **kw):
        assert repo_type == "dataset" and repo_id in self.repos
        self._check_parent(repo_id, parent_commit)
        folder, sent, deleted = Path(folder_path), [], []
        staged = []
        for p in sorted(folder.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(folder).as_posix()
            if allow_patterns and not any(fnmatch.fnmatch(rel, pat) for pat in allow_patterns):
                continue
            if ignore_patterns and any(fnmatch.fnmatch(rel, pat) for pat in ignore_patterns):
                continue
            staged.append((rel, p.read_bytes()))
        if delete_patterns:                            # 같은 커밋에서 올리는 파일은 지우지 않는다(허깅페이스와 같은 뜻)
            base = self._dir(repo_id) / path_in_repo if path_in_repo else self._dir(repo_id)
            keep = {rel for rel, _ in staged}
            for p in sorted(base.rglob("*")) if base.exists() else []:
                rel = p.relative_to(base).as_posix()
                if p.is_file() and rel not in keep and any(fnmatch.fnmatch(rel, pat) for pat in delete_patterns):
                    p.unlink()
                    deleted.append(rel)
        for rel, data in staged:                       # 한 커밋: 다 읽은 뒤 한 번에 놓는다
            self._put(repo_id, f"{path_in_repo}/{rel}" if path_in_repo else rel, data)
            sent.append(rel)
        self._commit(repo_id)
        self.commits.append({"kind": "folder", "message": commit_message, "files": sent, "deleted": deleted,
                             "parent_commit": parent_commit, "delete_patterns": delete_patterns})

    def create_commit(self, repo_id, operations, commit_message=None, repo_type=None, parent_commit=None, **kw):
        """CommitOperationAdd와 CommitOperationDelete를 한 커밋으로 처리한다. parent_commit이 머리가 아니면 412."""
        assert repo_type == "dataset" and repo_id in self.repos
        self._check_parent(repo_id, parent_commit)
        staged, deleted = [], []
        for op in operations:
            if type(op).__name__ == "CommitOperationDelete":
                if not (self._dir(repo_id) / op.path_in_repo).is_file():
                    raise EntryNotFoundError(op.path_in_repo)
                deleted.append(op.path_in_repo)
                continue
            src = op.path_or_fileobj
            staged.append((op.path_in_repo, src if isinstance(src, bytes) else Path(src).read_bytes()))
        for path in deleted:
            (self._dir(repo_id) / path).unlink()
        for path, data in staged:
            self._put(repo_id, path, data)
        self._commit(repo_id)
        self.commits.append({"kind": "commit", "message": commit_message, "files": [p for p, _ in staged], "deleted": deleted,
                             "parent_commit": parent_commit})

    def upload_file(self, path_or_fileobj, path_in_repo, repo_id, repo_type=None, commit_message=None, parent_commit=None, **kw):
        assert repo_type == "dataset" and repo_id in self.repos
        self._check_parent(repo_id, parent_commit)
        data = path_or_fileobj if isinstance(path_or_fileobj, bytes) else Path(path_or_fileobj).read_bytes()
        self._put(repo_id, path_in_repo, data)
        self._commit(repo_id)
        self.commits.append({"kind": "file", "message": commit_message, "files": [path_in_repo], "parent_commit": parent_commit})

    def delete_file(self, path_in_repo, repo_id, repo_type=None, commit_message=None, parent_commit=None, **kw):
        self._check_parent(repo_id, parent_commit)
        p = self._dir(repo_id) / path_in_repo
        if not p.is_file():
            raise EntryNotFoundError(path_in_repo)
        p.unlink()
        self._commit(repo_id)
        self.commits.append({"kind": "delete", "message": commit_message, "files": [path_in_repo], "parent_commit": parent_commit})

    def hf_hub_download(self, repo_id, filename, repo_type=None, local_dir=None, force_download=False, revision=None, **kw):
        assert repo_type == "dataset" and force_download
        self.downloads.append((filename, revision))
        if self.fail_download and self.fail_download(filename):
            raise RuntimeError(f"망이 끊겼다 {filename}")
        if revision is not None:
            data = self.snapshots[(repo_id, revision)].get(filename)
            if data is None:
                raise EntryNotFoundError(filename)
        else:
            src = self._dir(repo_id) / filename
            if not src.is_file():
                raise EntryNotFoundError(filename)
            data = src.read_bytes()
        dst = Path(local_dir) / filename
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(data)
        return str(dst)

    def snapshot_download(self, repo_id, repo_type=None, local_dir=None, allow_patterns=None, **kw):
        for f in self.list_repo_files(repo_id, repo_type=repo_type):
            if allow_patterns is None or any(fnmatch.fnmatch(f, pat) for pat in allow_patterns):
                self.hf_hub_download(repo_id, f, repo_type=repo_type, local_dir=local_dir, force_download=True)
        return str(local_dir)


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(os.path.realpath(self.temp.name))
        self.drive = self.dir / "drive" / "SYNK_Colab"                 # 드라이브 앱이 꺼진 PC: 부모 폴더가 없다
        self.src = self.dir / "src"
        self.src.mkdir()
        self.env = patch.dict(os.environ, {"SYNK_COLAB_STATE": str(self.dir / "state"), "SYNK_COLAB_DRIVE_ROOT": str(self.drive),
                                           "SYNK_ORIGIN_COLAB_DIR": str(self.dir / "origin_out")})
        self.env.start()
        for k in ("SYNK_COLAB_STORAGE", "SYNK_COLAB_HF_REPO", "SYNK_COLAB_HF_TOKEN", "HF_TOKEN", "HUGGING_FACE_HUB_TOKEN",
                  "HUGGINGFACEHUB_API_TOKEN", "HF_MODEL_TOKEN"):
            os.environ.pop(k, None)
        self.api = FakeHfApi(self.dir / "hub")
        self.mk = patch.object(hf, "_make_api", lambda: self.api)
        self.mk.start()
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.env.stop)
        self.addCleanup(self.mk.stop)

    def file(self, name, data=b"data"):
        p = self.src / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
        return p

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cli.main([str(a) for a in argv])
        return code, out.getvalue(), err.getvalue()

    def prep_qa(self, name="a.mp4"):
        return j.prepare_qa([self.file(name, b"video " + name.encode())], confirmed=True, ccu=FREE, storage="hf", hf_repo=REPO_ID)

    def finish_remote(self, r, files, status="completed"):
        """코랩이 끝낸 것처럼 허깅페이스 저장소에 outputs와 result.json을 놓는다."""
        slug, jid = r["manifest"]["workflow"], r["job_id"]
        base, outs = f"jobs/{slug}/{jid}", []
        for rel, data in files.items():
            p = self.api.write(REPO_ID, f"{base}/outputs/{rel}", data)
            outs.append({"path": f"outputs/{rel}", "sha256": c.sha256_file(p), "size": p.stat().st_size})
        result = {"schema": 1, "workflow": slug, "job_id": jid, "manifest_sha256": c.sha256_bytes(self.api.read(REPO_ID, f"{base}/manifest.json")),
                  "status": status, "gpu": {"name": "T4"}, "elapsed_sec": 1, "steps": [], "outputs": outs}
        self.api.write(REPO_ID, f"{base}/result.json", json.dumps(result, ensure_ascii=False))
        return base


# ── 1. 비공개 저장소만 ─────────────────────────────────────────────────

class 비공개저장소(Base):
    def test_공개저장소는_끝코드2로_막는다(self):
        self.api.add_repo(REPO_ID, private=False)
        with self.assertRaises(c.SafetyError) as e:
            hf.ensure_private_dataset(REPO_ID, api=self.api)
        self.assertEqual(e.exception.exit_code, 2)
        self.assertIn("비공개(private)만", str(e.exception))
        with self.assertRaises(c.SafetyError):
            hf.list_jobs(REPO_ID, api=self.api)
        with self.assertRaises(c.SafetyError):
            self.prep_qa()
        self.assertEqual([x for x in self.api.list_repo_files(REPO_ID, repo_type="dataset")], [])      # 아무것도 안 올렸다
        self.assertEqual(self.run_cli("회수", "qa_20261205_101010_abcdef12", "--검증만", "--보관", "hf", "--hf레포", REPO_ID)[0], 2)

    def test_없으면_비공개로_만들고_다시_확인한다(self):
        self.assertIsNone(hf.ensure_private_dataset(REPO_ID, api=self.api, create=False))
        self.assertEqual(hf.list_jobs(REPO_ID, api=self.api), [])
        info = hf.ensure_private_dataset(REPO_ID, api=self.api)
        self.assertTrue(info.private)
        bad = FakeHfApi(self.dir / "hub2", created_private=False)        # private=True로 만들라 했는데 공개로 생긴 경우
        with self.assertRaises(c.SafetyError):
            hf.ensure_private_dataset(REPO_ID, api=bad)

    def test_저장소_이름_꼴(self):
        for bad in ("../evil", "a/b/c", "a/..b", "", "/x", "a/", "-a/b", "a b/c", "a/b\\c", None):
            with self.subTest(bad=bad), self.assertRaises(c.SafetyError):
                hf.validate_repo_id(bad)
        self.assertEqual(hf.validate_repo_id("q121235/synk-colab-jobs"), "q121235/synk-colab-jobs")

    def test_오류글의_토큰을_가린다(self):
        other = "hf" + "_" + "Zx9Kp" * 5                                # 넘겨받지 않은 다른 진짜 꼴 토큰(20자 넘음)
        text = hf._scrub(f"401 Unauthorized {FAKE_TOKEN} Authorization: Bearer abc.def-123 other {other}", FAKE_TOKEN)
        self.assertNotIn(FAKE_TOKEN, text)
        self.assertNotIn("abc.def-123", text)
        self.assertNotIn(other, text)
        self.assertIn("[토큰 가림]", text)

        class Leaky(FakeHfApi):
            def dataset_info(self, repo_id, **kw):
                raise RuntimeError(f"401 Client Error token={FAKE_TOKEN}")
        with patch.dict(os.environ, {"HF_TOKEN": FAKE_TOKEN}), self.assertRaises(c.ColabError) as e:
            hf.ensure_private_dataset(REPO_ID, api=Leaky(self.dir / "hub3"))
        self.assertNotIn(FAKE_TOKEN, str(e.exception))
        self.assertIn("[토큰 가림]", str(e.exception))
        self.assertEqual(hf.describe_error(RuntimeError(f"x {FAKE_TOKEN}")).count(FAKE_TOKEN), 0)

    def test_토큰이_없으면_분명히_알린다(self):
        with patch.object(hf, "_known_token", lambda: None), self.assertRaises(c.ColabError) as e:
            hf.get_hf_token()
        self.assertIn("허깅페이스 로그인 토큰이 없다", str(e.exception))


# ── 2. 올리기, 목록, 받기, 검증 ───────────────────────────────────────

class 왕복(Base):
    def test_준비하면_노트북과_작업을_올리고_목록에_기다림(self):
        r = self.prep_qa()
        self.assertEqual((r["ok"], r["storage"], r["hf_repo"], r["notebook"], r["notebook_differs"]), (True, "hf", REPO_ID, j.ALL_NOTEBOOK, False))
        files = self.api.list_repo_files(REPO_ID, repo_type="dataset")
        base = f"jobs/qa/{r['job_id']}"
        self.assertIn(f"{base}/manifest.json", files)
        self.assertIn(f"{base}/inputs/input_001.mp4", files)
        self.assertIn(f"notebooks/{j.ALL_NOTEBOOK}", files)
        self.assertIn("notebooks/03_gpu_quality_gate.ipynb", files)
        job_commits = [x for x in self.api.commits if x["message"] == f"stage {r['job_id']}"]
        self.assertEqual(len(job_commits), 1)
        job_commit = job_commits[0]
        self.assertEqual(job_commit["kind"], "commit")                                                # create_commit 한 번
        self.assertEqual(sorted(f.split(base + "/", 1)[1] for f in job_commit["files"]), ["inputs/input_001.mp4", "manifest.json"])
        nb_commits = [i for i, x in enumerate(self.api.commits) if x["message"].startswith("notebook")]
        self.assertLess(max(nb_commits), self.api.commits.index(job_commit))                          # 노트북이 작업보다 먼저
        self.assertFalse((self.dir / "drive").exists())                                               # 드라이브는 건드리지 않는다
        self.assertFalse(list((c.state_dir() / "hf_stage").iterdir()))                                # 스테이징은 치운다
        self.assertIn('"storage": "hf"', (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8"))
        self.assertEqual(hf.list_jobs(REPO_ID, api=self.api), [{"job_id": r["job_id"], "workflow": "qa", "status": "waiting", "storage": "hf", "repo_id": REPO_ID}])
        n = len(self.api.commits)
        self.prep_qa("b.mp4")                                                                         # 같은 노트북은 다시 올리지 않는다
        self.assertFalse([x for x in self.api.commits[n:] if x["message"].startswith("notebook")])

    def test_상태_명령은_허깅페이스_목록도_본다(self):
        r = self.prep_qa()
        self.api.write(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock", json.dumps({"lock_id": "x", "expires_at": time.time() + 600}))
        code, out, _ = self.run_cli("상태", "--보관", "hf", "--hf레포", REPO_ID, "--json")
        v = json.loads(out)
        self.assertEqual((code, v["storage"], v["hf_jobs"][0]["status"]), (0, "hf", "running"))
        self.assertNotIn("hf_error", v)
        with patch.object(hf, "_make_api", side_effect=c.ColabError("허깅페이스 로그인 토큰이 없다")):
            code, out, _ = self.run_cli("상태", "--보관", "hf", "--json")
        v = json.loads(out)
        self.assertEqual((code, v["hf_jobs"]), (0, []))
        self.assertIn("토큰이 없다", v["hf_error"])
        with patch.object(hf, "_make_api", side_effect=AssertionError("묻지 않아야 한다")):
            code, out, _ = self.run_cli("상태", "--json")                                             # 보관 설정이 drive면 망에 묻지 않는다
        self.assertEqual(code, 0)
        self.assertNotIn("hf_jobs", json.loads(out))

    def test_회수는_해시를_검증하고_변조를_잡는다(self):
        r = self.prep_qa()
        base = self.finish_remote(r, {"qa_report.json": '{"ok": 1}', "sub/a.txt": "가"})
        self.assertEqual(hf.list_jobs(REPO_ID, api=self.api)[0]["status"], "completed")
        job = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.assertEqual(job, c.state_dir() / "hf_jobs" / hf._repo_dir_name(REPO_ID) / self.api.heads[REPO_ID][:12] / "qa" / r["job_id"])
        self.assertFalse((job / "inputs").exists())                                                  # 입력 영상은 회수 때 다시 받지 않는다
        manifest, result, items = j.verify_result(job)
        self.assertEqual((manifest["job_id"], len(items)), (r["job_id"], 2))
        got = j.recover(r["job_id"], self.dir / "받음", storage="hf", hf_repo=REPO_ID)
        self.assertEqual((sorted(got["copied"]), got["storage"]), (["qa_report.json", "sub/a.txt"], "hf"))
        self.assertEqual((self.dir / "받음" / "sub" / "a.txt").read_text(encoding="utf-8"), "가")
        code, out, err = self.run_cli("회수", r["job_id"], "--검증만", "--보관", "hf", "--hf레포", REPO_ID, "--json")
        self.assertEqual(code, 0, err)
        self.api.write(REPO_ID, f"{base}/outputs/qa_report.json", '{"ok": 2}')                       # 변조
        with self.assertRaisesRegex(c.ColabError, "해시가 다르다"):
            j.recover(r["job_id"], verify_only=True, storage="hf", hf_repo=REPO_ID)
        self.api.write(REPO_ID, f"{base}/manifest.json", self.api.read(REPO_ID, f"{base}/manifest.json") + b" ")
        with self.assertRaisesRegex(c.ColabError, "manifest가 바뀌었다"):
            j.recover(r["job_id"], verify_only=True, storage="hf", hf_repo=REPO_ID)

    def test_보관_우선순위와_드라이브_고정(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        with self.assertRaisesRegex(c.ColabError, "작업이 없다"):
            j.recover(r["job_id"], verify_only=True)                     # 기본은 drive라 허깅페이스에 묻지 않는다
        with self.assertRaisesRegex(c.ColabError, "작업이 없다"):
            j.recover(r["job_id"], verify_only=True, storage="drive", hf_repo=REPO_ID)
        self.assertEqual(j.recover(r["job_id"], verify_only=True, storage="auto", hf_repo=REPO_ID)["files"], 1)
        with patch.dict(os.environ, {"SYNK_COLAB_STORAGE": "hf", "SYNK_COLAB_HF_REPO": REPO_ID}):
            self.assertEqual(j.recover(r["job_id"], verify_only=True)["files"], 1)
        with self.assertRaises(c.ColabError):
            j.find_job(r["job_id"], storage="ftp")

    def test_원자적_캐시와_경로탈출(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}", "b.json": "1"})
        job = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        before = sorted(p.relative_to(job).as_posix() for p in job.rglob("*"))
        self.api.fail_download = lambda name: name.endswith("b.json")
        self.assertEqual(hf.download_job(r["job_id"], REPO_ID, api=self.api), job)      # 같은 커밋은 다시 받지 않는다
        self.finish_remote(r, {"qa_report.json": "{}", "b.json": "2"})                 # 새 커밋을 받다가 끊긴다
        with self.assertRaises(c.ColabError):
            hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.api.fail_download = None
        self.assertEqual(sorted(p.relative_to(job).as_posix() for p in job.rglob("*")), before)      # 반쪽 캐시가 없다
        self.assertEqual([p.name for p in job.parents[2].iterdir() if p.name.startswith(".tmp_")], [])       # 저장소별 폴더
        for evil in ("outputs/../evil", "outputs/CON", "outputs/a:b", "outputs//x"):
            with self.subTest(evil=evil):
                self.api.extra_files = [f"jobs/qa/{r['job_id']}/{evil}"]
                with self.assertRaises(c.SafetyError):
                    hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.api.extra_files = []
        for bad in ("../evil", "qa_x", "qa_20261205_101010_ABCDEF12", "post_20261205_101010_abcdef1"):
            with self.subTest(bad=bad), self.assertRaises(c.SafetyError):
                hf.download_job(bad, REPO_ID, api=self.api)
        with self.assertRaisesRegex(c.ColabError, "HF 저장소에 작업이 없다"):
            hf.download_job("qa_20261205_101010_abcdef12", REPO_ID, api=self.api)

    def test_올리기_가드(self):
        stage = self.dir / "stage"
        stage.mkdir()
        with self.assertRaisesRegex(c.ColabError, "manifest.json이 없다"):
            hf.upload_job(stage, "qa", "qa_20261205_101010_abcdef12", REPO_ID, api=self.api)
        for slug, jid in (("qa", "../x"), ("evil", "qa_20261205_101010_abcdef12"), ("post", "qa_20261205_101010_abcdef12")):
            with self.subTest(slug=slug, jid=jid), self.assertRaises(c.SafetyError):
                hf.upload_job(stage, slug, jid, REPO_ID, api=self.api)
        with self.assertRaises(c.ColabError):
            hf.upload_notebooks([self.file("x.txt", "a")], REPO_ID, api=self.api)


# ── 3. 연동 명령이 job_id 하나로 허깅페이스에서 회수해 적용 ─────────────

def 허깅페이스로_준비(parent):
    """연동 시험의 준비를 그대로 쓰되, 보관 설정(환경변수)을 hf로 두어 작업이 가짜 허깅페이스 저장소로 가게 한다."""
    def setUp(self):
        self.api = FakeHfApi(Path(tempfile.mkdtemp()) / "hub")
        self.addCleanup(shutil.rmtree, self.api.root.parent, True)
        for p in (patch.object(hf, "_make_api", lambda: self.api), patch.dict(os.environ, {"SYNK_COLAB_STORAGE": "hf", "SYNK_COLAB_HF_REPO": REPO_ID})):
            p.start()
            self.addCleanup(p.stop)
        parent.setUp(self)
    return setUp


class 연동_검수적용(연동.검수적용틀):
    setUp = 허깅페이스로_준비(연동.검수적용틀)

    def test_job_id만으로_허깅페이스에서_받아_적용(self):
        self.assertEqual(self.r["storage"], "hf")
        Base.finish_remote(self, self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        code, out, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행", "--json")
        self.assertEqual(code, 0, err)
        info = json.loads(out)
        self.assertEqual(sorted(p.name for p in (self.ep / "게시" / "코랩검수").iterdir()), ["colab_qa_import_meta.json", "qa_report.json", "최종.words.json"])
        self.assertEqual(info["counts"], {"걸림": 0, "확인": 1, "통과": 2})
        self.assertEqual(g.load_outputs(self.r["job_id"], "qa")["source"], "hf")


class 연동_라디오적용(연동.라디오적용틀):
    setUp = 허깅페이스로_준비(연동.라디오적용틀)

    def test_job_id만으로_허깅페이스에서_받아_적용(self):
        self.assertEqual(self.r["storage"], "hf")
        Base.finish_remote(self, self.r, self.outputs)
        code, out, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(len(json.loads(out)["corners"]), 2)


class 연동_오리진반영(Base):
    def test_job_id만으로_허깅페이스에서_받아_적용(self):
        jid = "pattern_20261205_101010_abcdef12"
        stage = self.dir / "stage" / jid
        manifest = {"schema": 1, "workflow": "pattern", "job_id": jid, "inputs": [], "options": {"mode": "pattern_analysis"}}
        c.atomic_write_json(stage / "manifest.json", manifest)
        hf.upload_job(stage, "pattern", jid, REPO_ID, api=self.api)
        Base.finish_remote(self, {"job_id": jid, "manifest": manifest}, {"insights.json": json.dumps(연동.인사이트(), ensure_ascii=False),
                                                                       "insights_report.md": "# 성과 패턴 보고\n", "cluster_performance.png": b"\x89PNG fake"})
        code, out, err = self.run_cli("오리진반영", jid, "--실행", "--보관", "hf", "--hf레포", REPO_ID, "--json")
        self.assertEqual(code, 0, err)
        v = json.loads((self.dir / "origin_out" / "latest.json").read_text(encoding="utf-8"))
        self.assertEqual((v["job_id"], v["records_count"]), (jid, 120))
        self.assertTrue(json.loads(out)["verified"])


# ── 4. 설정과 우선순위 ─────────────────────────────────────────────────

class 설정(Base):
    def test_설정_저장과_우선순위(self):
        self.assertEqual((c.resolve_storage(), c.resolve_hf_repo()), ("drive", "q121235/synk-colab-jobs"))
        code, out, err = self.run_cli("설정", "--보관", "hf", "--hf레포", REPO_ID, "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual((json.loads(out)["storage"], json.loads(out)["hf_repo"]), ("hf", REPO_ID))
        self.assertEqual(c.read_json(c.state_dir() / "config.json"), {"storage": "hf", "hf_repo": REPO_ID})
        self.assertEqual(c.resolve_storage(), "hf")
        with patch.dict(os.environ, {"SYNK_COLAB_STORAGE": "drive", "SYNK_COLAB_HF_REPO": "env/repo"}):
            self.assertEqual((c.resolve_storage(), c.resolve_storage("hf"), c.resolve_hf_repo(), c.resolve_hf_repo("arg/repo")),
                             ("drive", "hf", "env/repo", "arg/repo"))
            self.assertEqual(c.resolve_storage("auto"), "drive")
        with patch.dict(os.environ, {"SYNK_COLAB_STORAGE": "ftp"}), self.assertRaises(c.ColabError):
            c.resolve_storage()
        self.assertEqual(self.run_cli("설정", "--hf레포", "../evil")[0], 2)
        self.assertEqual(self.run_cli("설정", "--보관", "auto")[0], 1)
        self.assertEqual(self.run_cli("설정")[0], 0)
        self.assertEqual(self.run_cli("설정", "--초기화")[0], 0)
        self.assertEqual(c.resolve_storage(), "drive")
        (c.state_dir() / "config.json").write_text("{깨짐", encoding="utf-8")
        self.assertEqual((c.load_storage_config(), c.resolve_storage()), ({}, "drive"))

    def test_설정이_hf면_준비도_hf로(self):
        self.run_cli("설정", "--보관", "hf", "--hf레포", REPO_ID)
        code, out, err = self.run_cli("준비", "자동검수", self.file("a.mp4"), "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["storage"], "hf")
        code, out, err = self.run_cli("준비", "자동검수", self.file("b.mp4"), "--공개안전확인", "--보관", "drive", "--json")
        self.assertEqual(code, 1, err)                                     # --보관 drive가 설정보다 앞서고, 드라이브 앱이 꺼져 있다
        self.assertIn("구글 드라이브 폴더가 없다", err)

    def test_노트북동기화_hf는_다섯개(self):
        code, out, err = self.run_cli("노트북동기화", "--보관", "hf", "--hf레포", REPO_ID, "--json")
        self.assertEqual(code, 0, err)
        names = sorted(f for f in self.api.list_repo_files(REPO_ID, repo_type="dataset") if f.startswith("notebooks/"))
        self.assertEqual(names, sorted(f"notebooks/{n}" for n in [*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]))


# ── 5. 노트북: 무팝업과 허깅페이스 백엔드 실제 실행 ───────────────────

def 셀(name, tag):
    return "".join(next(x for x in nbs.build_notebook(name)["cells"] if x["metadata"]["tags"] == [tag])["source"])


class 노트북_정적(unittest.TestCase):
    def test_다섯개_모두_문법과_공개검사(self):
        names = [*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]
        self.assertEqual(len(names), 5)
        self.assertEqual([r for r in nbs.build_all(check_only=True) if r["problems"]], [])
        self.assertEqual(sorted(r["notebook"] for r in nbs.build_all(check_only=True)), sorted(names))
        for name in names:
            with self.subTest(name):
                text = (nbs.OUT_DIR / name).read_text(encoding="utf-8")
                c.check_public_text(text, name, code=True)
                nb = json.loads(text)
                self.assertEqual(nbs.validate_notebook(nb, name != nbs.ALL_NOTEBOOK), [])
                for cell in nb["cells"]:
                    if cell["cell_type"] == "code":
                        ast.parse("".join(cell["source"]))
                first = "".join(nb["cells"][1]["source"])
                self.assertRegex(first, r'(?m)^STORAGE = "hf" ')
                self.assertIn('HF_REPO_ID = "q121235/synk-colab-jobs"', first)
                self.assertNotIn(FAKE_TOKEN, text)
                self.assertFalse(re.search(r"hf_[A-Za-z0-9]{20,}", text))

    def test_hf분기에서는_마운트를_부르지_않는다(self):
        for name in nbs.NOTEBOOKS:
            tree = ast.parse(셀(name, "setup"))
            parents = {}
            for node in ast.walk(tree):
                for child in ast.iter_child_nodes(node):
                    parents[child] = node
            mounts = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "mount"]
            self.assertEqual(len(mounts), 1, name)
            guards, cur = [], mounts[0]
            while cur in parents:
                cur = parents[cur]
                if isinstance(cur, ast.If):
                    guards.append(ast.unparse(cur.test))
            self.assertIn("STORAGE != 'hf'", guards)
            imports = [n for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module == "google.colab" and any(a.name == "drive" for a in n.names)]
            self.assertTrue(imports)
            for imp in imports:                                 # 드라이브 모듈을 부르는 줄도 hf가 아닐 때만 돈다
                cur, ok = imp, False
                while cur in parents:
                    cur = parents[cur]
                    ok = ok or (isinstance(cur, ast.If) and ast.unparse(cur.test) == "STORAGE != 'hf'")
                self.assertTrue(ok, name)
        runner = 셀(nbs.ALL_NOTEBOOK, "runner")
        self.assertNotIn("mount(", runner)
        self.assertNotIn("import drive", runner)


class 노트북틀(Base):
    """첫 칸, 설치 칸, 마지막 칸을 가짜 HfApi로 실제로 돌린다. 가운데 작업 칸은 파일 몇 개 쓰기로 바꾼다."""

    def setUp(self):
        super().setUp()
        self.local = self.dir / "colab_local"
        self.mounts = []
        colab = types.ModuleType("google.colab")
        colab.drive = types.SimpleNamespace(mount=lambda *a, **k: self.mounts.append(a), flush_and_unmount=lambda: None)
        self.colab = colab
        self.modules = patch.dict(sys.modules, {**dict.fromkeys(MODELS), "google": types.ModuleType("google"), "google.colab": colab})
        self.modules.start()
        self.addCleanup(self.modules.stop)
        envp = patch.dict(os.environ, {})
        envp.start()
        self.addCleanup(envp.stop)

    def cell(self, name, tag, *바꿈):
        text = 셀(name, tag).replace(LOCAL_ROOT, json.dumps(self.local.as_posix())).replace(SETTLE, SETTLE[:-1] + "0").replace(
            'HF_REPO_ID = "q121235/synk-colab-jobs"', f'HF_REPO_ID = "{REPO_ID}"')
        for a, b in 바꿈:
            self.assertIn(a, text)
            text = text.replace(a, b)
        return text

    def ns(self):
        return {"__name__": "nb", "HF_API": self.api, "_HF_STORE_TOKEN": FAKE_TOKEN}

    def run_job(self, r, outputs=("qa_report.json",), *바꿈, ns=None, name="03_gpu_quality_gate.ipynb"):
        ns = ns or self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell(name, "setup", *바꿈), "setup", "exec"), ns)
            exec(compile(self.cell(name, "deps"), "deps", "exec"), ns)

            def work():
                for n in outputs:
                    p = ns["OUT"] / n
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_bytes(f"{n} 내용".encode())
            ns["run_step"]("work", work)
            exec(compile(self.cell(name, "finalize"), "finalize", "exec"), ns)
        return ns

    def patch_notebook_for_test(self, runner, name):
        """시험에서는 받은 작업 노트북의 로컬 폴더와 대기 시간만 바꾼다. 그 바이트의 해시를 통합 노트북의 기대값에도 넣는다."""
        remote = f"notebooks/{name}"
        before = self.api.read(REPO_ID, remote)
        nb = json.loads(before)
        for cell in nb["cells"]:
            cell["source"] = "".join(cell["source"]).replace(LOCAL_ROOT, json.dumps(self.local.as_posix())).replace(SETTLE, SETTLE[:-1] + "0")
        data = json.dumps(nb, ensure_ascii=False).encode("utf-8")
        self.api.write(REPO_ID, remote, data)
        old = nbs.canonical_notebook_sha256(before)
        self.assertIn(repr(old), runner)
        return runner.replace(repr(old), repr(nbs.canonical_notebook_sha256(data)))


class 노트북_실행(노트북틀):
    def test_고르기_잠금_입력검증_결과올리기_잠금해제_왕복(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        ns = self.run_job(r, ("qa_report.json", "sub/x.json"))
        self.assertEqual(self.mounts, [])                                                   # 팝업을 띄우는 마운트를 한 번도 부르지 않았다
        self.assertIsNone(ns["_drive"])
        self.assertEqual((ns["STORAGE"], ns["JOB"].name), ("hf", r["job_id"]))
        self.assertTrue(str(ns["JOB"]).startswith(str(self.local)))
        self.assertEqual(ns["RESULT"]["status"], "completed")
        self.assertTrue(self.api.exists(REPO_ID, f"{base}/result.json"))
        self.assertTrue(self.api.exists(REPO_ID, f"{base}/outputs/sub/x.json"))
        self.assertFalse(self.api.exists(REPO_ID, f"{base}/.running.lock"))                 # 잠금을 풀었다
        finish = [x for x in self.api.commits if (x["message"] or "").startswith(f"finish {r['job_id']}")]
        self.assertEqual(len(finish), 1)
        self.assertEqual(sorted(finish[0]["files"]), [f"{base}/outputs/qa_report.json", f"{base}/outputs/sub/x.json", f"{base}/result.json"])      # 한 커밋
        self.assertEqual([x["message"].split()[0] for x in self.api.commits[-3:]], ["lock", "finish", "unlock"])
        self.assertNotIn(FAKE_TOKEN, json.dumps(ns["RESULT"], ensure_ascii=False))
        self.assertFalse({"HF_TOKEN", "HUGGING_FACE_HUB_TOKEN"} & set(os.environ))
        got = j.recover(r["job_id"], self.dir / "받음", storage="hf", hf_repo=REPO_ID)       # PC가 같은 해시 검증으로 받는다
        self.assertEqual(sorted(got["copied"]), ["qa_report.json", "sub/x.json"])
        self.assertEqual(hf.list_jobs(REPO_ID, api=self.api)[0]["status"], "completed")
        stop = lambda text, *b: self.assertRaisesRegex(Exception, text, self.run_job, r, ("a",), *b)
        stop("새로 돌릴 작업이 없다")                                                      # 끝난 작업은 저절로 다시 돌리지 않는다
        stop("이미 끝난 작업", ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'))
        ns = self.run_job(r, ("again.json",), ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'), ("ALLOW_RERUN = False", "ALLOW_RERUN = True"))
        self.assertEqual([o["path"] for o in ns["RESULT"]["outputs"]], ["outputs/again.json"])

    def test_남이_잡은_작업과_끊긴_잠금(self):
        r = self.prep_qa()
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        self.api.write(REPO_ID, lock, json.dumps({"lock_id": "남", "expires_at": time.time() + 600}))
        with self.assertRaisesRegex(Exception, "모두 다른 런타임이 돌리고"):
            self.run_job(r)
        with self.assertRaisesRegex(Exception, "다른 런타임이 이 작업을 돌리고"):
            self.run_job(r, ("a",), ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'))
        self.api.write(REPO_ID, lock, json.dumps({"lock_id": "남", "expires_at": time.time() - 1}))       # 30분 넘게 소식 없는 잠금
        self.assertEqual(self.run_job(r)["RESULT"]["status"], "completed")

    def test_잠금을_뺏기면_결과를_올리지_않는다(self):
        r = self.prep_qa()
        lock, ns = f"jobs/qa/{r['job_id']}/.running.lock", self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        (ns["OUT"] / "a.json").write_bytes(b"1")
        ns["STEPS"].append({"name": "x", "status": "completed"})
        self.api.write(REPO_ID, lock, json.dumps({"lock_id": "남", "expires_at": time.time() + 600}))
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(Exception, "잠금이 내 것이 아니라 결과를 올리지 않았다"):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "finalize"), "finalize", "exec"), ns)
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))
        self.assertTrue(self.api.exists(REPO_ID, lock))                                   # 남의 잠금은 지우지 않는다
        self.assertTrue((ns["JOB"] / "result.json").exists())                             # 결과는 런타임에 남는다

    def test_입력이_바뀌면_멈추고_잠금을_푼다(self):
        r = self.prep_qa()
        self.api.write(REPO_ID, f"jobs/qa/{r['job_id']}/inputs/input_001.mp4", b"other")
        with self.assertRaisesRegex(ValueError, "받은 입력 파일이 준비 때와 다르다"):
            self.run_job(r)
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))

    def test_토큰이_없거나_공개저장소면_멈춤(self):
        r = self.prep_qa()
        ns = {"__name__": "nb"}
        with self.assertRaisesRegex(Exception, "HF_TOKEN이 없다") as e:
            self.run_job(r, ns=ns)
        self.assertEqual(type(e.exception).__name__, "NotebookStop")
        self.api.repos[REPO_ID]["private"] = False
        with self.assertRaisesRegex(Exception, "공개 허깅페이스 저장소는 쓰지 않는다"):
            self.run_job(r)
        self.assertEqual(self.mounts, [])

    def test_환경변수_토큰은_빼서_쓰고_남기지_않는다(self):
        r = self.prep_qa()
        made = []

        class HfApi:
            def __new__(cls, token=None):
                made.append(token)
                return self.api
        hub = types.ModuleType("huggingface_hub")
        hub.HfApi = HfApi
        with patch.dict(sys.modules, {"huggingface_hub": hub}), patch.dict(os.environ, {"HF_TOKEN": FAKE_TOKEN}):
            ns = self.run_job(r, ns={"__name__": "nb"})
            self.assertNotIn("HF_TOKEN", os.environ)
        self.assertEqual(made, [FAKE_TOKEN])
        self.assertEqual(ns["HF_TOKEN"], FAKE_TOKEN)                                    # 설치 칸도 같은 토큰을 쓴다(환경에는 없다)

    def test_drive를_고르면_예전처럼_마운트한다(self):
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(FileNotFoundError):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup", ('STORAGE = "hf"', 'STORAGE = "drive"')), "setup", "exec"), self.ns())
        self.assertEqual(self.mounts, [("/content/drive",)])

    def test_통합노트북이_대기작업을_모두_차례대로(self):
        qa1 = self.prep_qa("a.mp4")
        qa2 = self.prep_qa("b.mp4")
        done = self.prep_qa("c.mp4")
        Base.finish_remote(self, done, {"qa_report.json": "{}"})
        post = j.prepare_post([self.file("p.mp4", b"pp")], confirmed=True, ccu=FREE, storage="hf", hf_repo=REPO_ID)
        self.api.delete_file("notebooks/02_pulse_post_studio.ipynb", REPO_ID)
        runner = self.patch_notebook_for_test(self.cell(nbs.ALL_NOTEBOOK, "runner"), "03_gpu_quality_gate.ipynb")
        ns, out = self.ns(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()), \
                self.assertRaisesRegex(RuntimeError, r"실패한 작업 [0-9]+건: .*no_notebook"):       # 하나라도 실패하면 셀이 실패로 끝난다(GB5)
            exec(compile(runner, "all", "exec"), ns)
        self.assertEqual(self.mounts, [])
        rows = {x["job_id"]: x for x in ns["SUMMARY"]}
        order = [x["job_id"] for x in ns["SUMMARY"]]
        self.assertEqual((order[0], sorted(order[1:])), (post["job_id"], sorted([qa1["job_id"], qa2["job_id"]])))     # post 다음 qa
        self.assertEqual(order[1:], sorted(order[1:], key=lambda k: k.split("_", 1)[1]))                            # 먼저 준비한 것부터
        self.assertEqual(rows[post["job_id"]]["status"], "no_notebook")
        for r in (qa1, qa2):
            self.assertIn(rows[r["job_id"]]["status"], ("completed", "partial", "failed"), rows[r["job_id"]])
            self.assertTrue(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))      # 실패해도 결과 기록은 올라간다
            self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))
        self.assertNotIn(done["job_id"], rows)
        self.assertIn("작업별 결과", out.getvalue())
        self.assertIn("끝: 작업 3개", out.getvalue())
        with self.assertRaisesRegex(Exception, "허깅페이스 비공개 저장소 전용"):
            exec(compile(runner.replace('STORAGE = "hf"', 'STORAGE = "drive"', 1), "all", "exec"), self.ns())


# ── 6. 원격 실행에 토큰 넘기기 ─────────────────────────────────────────

class 원격토큰(Base):
    def test_토큰은_첫칸에만_있고_끝에_지우며_어디에도_안남는다(self):
        wrapped = cli.hf토큰_감싸기({"code": "print(1)"}, FAKE_TOKEN)
        cells = ["".join(x["source"]) for x in wrapped["notebook"]["cells"]]
        self.assertEqual(len(cells), 2)                                 # 지우는 코드는 셀이 아니라 cleanup_code로 따로 넘긴다
        self.assertIn(FAKE_TOKEN, cells[0])
        self.assertNotIn(FAKE_TOKEN, cells[1])
        self.assertIn('environ.pop(_synk_k, None)', cli.HF_BURN_CELL)
        seen = {}

        def fake_run(client, gpu, timeout=None, **일):
            seen.update(일)
            return {"ok": False, "error": f"boom {FAKE_TOKEN}", "cleanup": "deleted", "runtime_id": "rt", "outputs": [FAKE_TOKEN]}
        code_file = self.file("job.py", "print('hi')")
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": FAKE_TOKEN}), \
                patch.object(cli.remote_client, "load_access_token", lambda f=None: "x"), \
                patch.object(cli.remote_client, "ColabMcpClient", lambda t: object()), \
                patch.object(cli.remote_client, "run_remote_job", fake_run):
            code, out, err = self.run_cli("원격", "실행", code_file, "--공개안전확인", "--hf토큰전달", "--json")
        self.assertEqual(code, 1)
        self.assertNotIn(FAKE_TOKEN, out + err)
        self.assertIn("[토큰 가림]", out)
        self.assertIn(FAKE_TOKEN, "".join(seen["notebook"]["cells"][0]["source"]))
        self.assertIn("print('hi')", "".join(seen["notebook"]["cells"][1]["source"]))
        self.assertEqual(seen["cleanup_code"], cli.HF_BURN_CELL)
        self.assertNotIn(FAKE_TOKEN, (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8"))

        def crash(client, gpu, timeout=None, **일):
            raise RuntimeError(f"401 {FAKE_TOKEN}")
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": FAKE_TOKEN}), \
                patch.object(cli.remote_client, "load_access_token", lambda f=None: "x"), \
                patch.object(cli.remote_client, "ColabMcpClient", lambda t: object()), \
                patch.object(cli.remote_client, "run_remote_job", crash):
            code, out, err = self.run_cli("원격", "실행", code_file, "--공개안전확인", "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertNotIn(FAKE_TOKEN, out + err)

    def test_토큰이_없으면_런타임을_켜지_않는다(self):
        with patch.object(hf, "_known_token", lambda: None), \
                patch.object(cli.remote_client, "ColabMcpClient", side_effect=AssertionError("켜면 안 된다")):
            code, _, err = self.run_cli("원격", "실행", self.file("job.py", "print(1)"), "--공개안전확인", "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertIn("토큰이 없다", err)


# ── 7. 1차 교차 검수 지적 회귀 시험 ────────────────────────────────────

def 설정줄(nb_bytes):
    """노트북 바이트에서 첫 설정 칸의 (STORAGE, HF_REPO_ID) 값."""
    nb = json.loads(nb_bytes)
    cell = next(x for x in nb["cells"] if x["cell_type"] == "code")
    src = "".join(cell["source"])
    return re.search(r'(?m)^STORAGE = "([^"]*)"', src).group(1), re.search(r'(?m)^HF_REPO_ID = "([^"]*)"', src).group(1)


class 저장소별_노트북설정(Base):
    """GA2 · GA3 · GB3 · CA1 · CA4: 올리는 곳에 맞춰 STORAGE와 HF_REPO_ID를 저절로 맞춘다."""

    def test_hf업로드는_고른_저장소로_다섯개_모두(self):
        other = "other/repo"
        code, out, err = self.run_cli("노트북동기화", "--보관", "hf", "--hf레포", other, "--json")
        self.assertEqual(code, 0, err)
        names = [*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]
        for name in names:
            with self.subTest(name):
                self.assertEqual(설정줄(self.api.read(other, f"notebooks/{name}")), ("hf", other))
        self.assertFalse(self.api.exists(REPO_ID, f"notebooks/{nbs.ALL_NOTEBOOK}"))
        v = json.loads(out)
        self.assertEqual((v["storage"], v["hf_repo"]), ("hf", other))           # GB8: 실제로 올린 곳을 알린다
        n = len(self.api.commits)
        self.run_cli("노트북동기화", "--보관", "hf", "--hf레포", other)           # 맞춘 바이트끼리 견주어 다시 올리지 않는다
        self.assertEqual(len(self.api.commits), n)

    def test_준비_hf레포도_통합과_작업노트북이_같은_저장소를_읽는다(self):
        other = "other/repo"
        j.prepare_qa([self.file("a.mp4")], confirmed=True, ccu=FREE, storage="hf", hf_repo=other)
        for name in (nbs.ALL_NOTEBOOK, "03_gpu_quality_gate.ipynb"):
            self.assertEqual(설정줄(self.api.read(other, f"notebooks/{name}")), ("hf", other))

    def test_드라이브에는_drive로_맞춰_둔다(self):
        self.drive.parent.mkdir(parents=True)                                  # 드라이브 앱이 켜진 PC
        code, out, err = self.run_cli("노트북동기화", "--보관", "drive", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["storage"], "drive")
        self.assertIn("드라이브의 노트북을 새 판으로 바꿨다", self.run_cli("노트북동기화", "--보관", "drive")[1])
        for name in nbs.NOTEBOOKS:
            with self.subTest(name):
                self.assertEqual(설정줄((self.drive / "notebooks" / name).read_bytes())[0], "drive")
        self.assertFalse((self.drive / "notebooks" / nbs.ALL_NOTEBOOK).exists())
        r = j.prepare_qa([self.file("a.mp4")], confirmed=True, ccu=FREE, storage="drive")
        self.assertFalse(r["notebook_differs"])                                 # 드라이브용 기준 바이트와 견준다
        shutil.rmtree(self.drive / "notebooks")
        code, _, err = self.run_cli("노트북빌드", "--검증만", "--드라이브복사")
        self.assertEqual(code, 0, err)
        for name in nbs.NOTEBOOKS:
            self.assertEqual(설정줄((self.drive / "notebooks" / name).read_bytes())[0], "drive")
        self.assertEqual(설정줄(j.drive_notebook_bytes(nbs.OUT_DIR / nbs.ALL_NOTEBOOK)), ("hf", c.resolve_hf_repo()))

    def test_맞춤_가드(self):
        data = (nbs.OUT_DIR / "03_gpu_quality_gate.ipynb").read_bytes()
        self.assertEqual(nbs.adapt_notebook_bytes(data), data)                  # 바꿀 것이 없으면 바이트가 그대로다
        with self.assertRaises(c.SafetyError):
            nbs.adapt_notebook_bytes(data, hf_repo="../evil")
        with self.assertRaises(c.ColabError):
            nbs.adapt_notebook_bytes(data, storage="ftp")
        with self.assertRaises(c.ColabError):
            nbs.adapt_notebook_bytes((nbs.OUT_DIR / nbs.ALL_NOTEBOOK).read_bytes(), storage="drive")
        bare = json.dumps({"cells": [{"cell_type": "code", "source": "x = 1", "metadata": {}}]}).encode()
        with self.assertRaises(c.ColabError):
            nbs.adapt_notebook_bytes(bare, hf_repo="a/b")
        self.assertEqual(nbs.adapt_notebook_dict(json.loads(bare), hf_repo="a/b", strict=False)["cells"][0]["source"], "x = 1")


class 드라이브_오류에도_허깅페이스(Base):
    """CA10 · GB8."""

    def test_drive_root_오류면_None이고_hf로_넘어간다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        with patch.object(c, "drive_root", side_effect=c.ColabError("드라이브 자리를 정할 수 없다")):
            self.assertIsNone(j._drive_job(r["job_id"]))
            self.assertEqual(j.recover(r["job_id"], verify_only=True, storage="auto", hf_repo=REPO_ID)["files"], 1)

    def test_설정이_hf여도_보관_drive면_드라이브라고_알린다(self):
        self.drive.parent.mkdir(parents=True)
        self.run_cli("설정", "--보관", "hf", "--hf레포", REPO_ID)
        code, out, err = self.run_cli("노트북동기화", "--보관", "drive")
        self.assertEqual(code, 0, err)
        self.assertIn("드라이브의 노트북", out)
        code, out, err = self.run_cli("노트북동기화")
        self.assertEqual(code, 0, err)
        self.assertIn(f"허깅페이스 저장소({REPO_ID})의 노트북", out)


class 받기_리비전과_캐시(Base):
    """GA10 · CA8."""

    def test_받는_도중_새_커밋이_와도_고정한_커밋에서_받는다(self):
        r = self.prep_qa()
        base = self.finish_remote(r, {"qa_report.json": '{"v": 1}', "z.json": "옛"})
        api, fired = self.api, []

        def racing(repo_id, filename, **kw):
            if not fired:                                              # 첫 파일을 받는 순간 코랩이 다시 돌려 새 결과를 올린 것처럼
                fired.append(1)
                self.finish_remote(r, {"qa_report.json": '{"v": 2}', "z.json": "새"})
            return FakeHfApi.hf_hub_download(api, repo_id, filename, **kw)
        with patch.object(api, "hf_hub_download", racing):
            job = hf.download_job(r["job_id"], REPO_ID, api=api)
        self.assertTrue(fired)
        self.assertEqual((job / "outputs" / "z.json").read_text(encoding="utf-8"), "옛")
        j.verify_result(job)                                           # 섞이지 않아 해시 검증이 통한다
        revs = {rev for name, rev in api.downloads if name.startswith(base)}
        self.assertEqual(len(revs), 1)
        self.assertIsNotNone(revs.pop())

    def test_오래된_찌꺼기와_넘치는_캐시를_치운다(self):
        root = hf.hf_cache_root()
        old_tmp, new_tmp = root / ".tmp_old", root / ".tmp_new"
        old_swap = root / "qa" / ".qa_20261201_101010_abcdef12.old.1234abcd"
        for p in (old_tmp, new_tmp, old_swap):
            p.mkdir(parents=True)
        past = time.time() - 7200
        os.utime(old_tmp, (past, past))
        os.utime(old_swap, (past, past))
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.assertFalse(old_tmp.exists())
        self.assertFalse(old_swap.exists())
        self.assertTrue(new_tmp.exists())                              # 한 시간 안 된 것은 다른 받기가 쓰는 중일 수 있다
        olds, repo = [], root / hf._repo_dir_name(REPO_ID)
        for i in range(7):
            p = repo / "qa" / f"qa_20261101_10101{i}_abcdef1{i}"
            p.mkdir(parents=True)
            t = past - i * 10
            os.utime(p, (t, t))
            olds.append(p.name)
        removed = hf.prune_cache(root, keep_latest=5)
        left = sorted(p.name for p in repo.rglob("qa_*") if p.is_dir() and hf.JOB_RE.match(p.name))      # 리비전 폴더를 합쳐 센다
        self.assertEqual(len(left), 5)
        self.assertIn(r["job_id"], left)
        self.assertEqual(sorted(removed), sorted(olds[4:]))


class 목록의_끊긴잠금(Base):
    """GA11 · CA5."""

    def test_만료되거나_깨진_잠금은_stale_lock(self):
        r = self.prep_qa()
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        status = lambda: hf.list_jobs(REPO_ID, api=self.api)[0]["status"]
        for body, want in ((json.dumps({"expires_at": time.time() + 600}), "running"),
                           (json.dumps({"expires_at": "2999-01-01T00:00:00Z"}), "running"),
                           (json.dumps({"expires_at": time.time() - 1}), "stale_lock"),
                           (json.dumps({"expires_at": "2020-01-01T00:00:00+00:00"}), "stale_lock"),
                           (json.dumps({"expires_at": "언제"}), "stale_lock"),
                           ("{}", "stale_lock"), ("깨짐", "stale_lock")):
            with self.subTest(body=body):
                self.api.write(REPO_ID, lock, body)
                self.assertEqual(status(), want)
        self.assertTrue(hf.lock_expired({"expires_at": float("nan")}))
        self.assertTrue(hf.lock_expired(None))


class 준비_기록과_한커밋(Base):
    """GA12 · CA7."""

    def test_올리기에_실패하면_준비기록을_남기지_않는다(self):
        usage = c.state_dir() / "사용기록.jsonl"
        with patch.object(hf, "upload_job", side_effect=c.ColabError("망이 끊겼다")), self.assertRaisesRegex(c.ColabError, "망이 끊겼다"):
            self.prep_qa()
        self.assertFalse(usage.exists() and '"준비"' in usage.read_text(encoding="utf-8"))
        r = self.prep_qa("b.mp4")
        line = [json.loads(x) for x in usage.read_text(encoding="utf-8").splitlines() if '"준비"' in x]
        self.assertEqual([(x["job_id"], x["storage"], x["hf_repo"]) for x in line], [(r["job_id"], "hf", REPO_ID)])

    def test_create_commit이_없으면_upload_folder로(self):
        self.api.create_commit = None
        r = self.prep_qa()
        job_commit = next(x for x in self.api.commits if x["message"] == f"stage {r['job_id']}")
        self.assertEqual(job_commit["kind"], "folder")
        self.assertEqual(sorted(job_commit["files"]), ["inputs/input_001.mp4", "manifest.json"])


class 가림_오탐(unittest.TestCase):
    """CA6."""

    def test_이름은_두고_진짜_토큰과_넘긴_토큰만_가린다(self):
        text = "pip install hf_transfer hf_xet; from huggingface_hub import hf_hub_download; hf_jobs(); hf_stage hf_api"
        self.assertEqual(hf._scrub(text), text)
        self.assertNotIn(FAKE_TOKEN, hf._scrub(f"x {FAKE_TOKEN} y"))
        self.assertEqual(hf._scrub("짧은열쇠 abc123secret", "abc123secret"), "짧은열쇠 [토큰 가림]")


class 노트북_무결성과_실패보고(노트북틀):
    """GA4 · GB5."""

    def test_00의_해시는_같은_판의_작업노트북과_맞다(self):
        runner = 셀(nbs.ALL_NOTEBOOK, "runner")
        ns = {}
        tree = ast.parse(runner)
        keep = [n for n in tree.body if isinstance(n, ast.Assign) and any(getattr(t, "id", "") in ("EXPECTED_NOTEBOOK_SHA256", "REPO_LINE", "REPO_PLACEHOLDER") for t in n.targets)
                or isinstance(n, ast.FunctionDef) and n.name == "canonical_sha256"]
        exec(compile(ast.Module(body=[ast.parse("import hashlib, re").body[0], *keep], type_ignores=[]), "x", "exec"), ns)
        for name in nbs.NOTEBOOKS:
            data = (nbs.OUT_DIR / name).read_bytes()
            other = nbs.adapt_notebook_bytes(data, storage="hf", hf_repo="other/repo")
            self.assertEqual(ns["EXPECTED_NOTEBOOK_SHA256"][name], nbs.canonical_notebook_sha256(data))
            self.assertEqual(ns["canonical_sha256"](other), nbs.canonical_notebook_sha256(other))
            self.assertEqual(ns["canonical_sha256"](other), ns["EXPECTED_NOTEBOOK_SHA256"][name])
            self.assertNotEqual(nbs.canonical_notebook_sha256(other.replace(b"STARTED = time.time()", b"STARTED = time.time( )", 1)),
                                ns["EXPECTED_NOTEBOOK_SHA256"][name])

    def test_변조된_작업노트북은_한줄도_돌리지_않고_실패로_끝난다(self):
        jid = "pattern_20261205_101010_abcdef12"
        stage = self.dir / "stage" / jid
        c.atomic_write_json(stage / "manifest.json", {"schema": 1, "workflow": "pattern", "job_id": jid, "inputs": [], "options": {}})
        hf.upload_job(stage, "pattern", jid, REPO_ID, api=self.api)
        name = "05_synk_pattern_and_finetune.ipynb"
        hf.upload_notebooks([nbs.OUT_DIR / name], REPO_ID, api=self.api)
        remote = f"notebooks/{name}"
        data = self.api.read(REPO_ID, remote)
        self.assertIn(b"STARTED = time.time()", data)
        self.api.write(REPO_ID, remote, data.replace(b"STARTED = time.time()", b"STARTED = time.time( )", 1))      # 1바이트 덧붙임
        n = len(self.api.commits)
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError, r"실패한 작업 1건: .*integrity_failed"):
            exec(compile(self.cell(nbs.ALL_NOTEBOOK, "runner"), "all", "exec"), ns)
        self.assertEqual([(x["job_id"], x["status"]) for x in ns["SUMMARY"]], [(jid, "integrity_failed")])
        self.assertIn("해시 불일치", ns["SUMMARY"][0]["note"])
        self.assertEqual(self.api.commits[n:], [])                     # 잠금조차 쓰지 않았다: 받은 코드를 돌리지 않았다
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/pattern/{jid}/result.json"))

    def test_할일이_없으면_실패가_아니다(self):
        self.api.add_repo(REPO_ID)
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell(nbs.ALL_NOTEBOOK, "runner"), "all", "exec"), ns)
        self.assertEqual(ns["SUMMARY"], [])


class 노트북_보안_마감(노트북틀):
    """GA5 · GA6 · GA13."""

    def test_올리기_직전_공개로_바뀌면_막는다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        (ns["OUT"] / "a.json").write_bytes(b"1")
        ns["STEPS"].append({"name": "x", "status": "completed"})
        self.api.repos[REPO_ID]["private"] = False                   # 도는 사이 누가 공개로 바꿨다
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(Exception, "공개 허깅페이스 저장소는 쓰지 않는다"):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "finalize"), "finalize", "exec"), ns)
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/outputs/a.json"))

    def test_pip에는_토큰_환경변수를_넘기지_않고_토큰을_먼저_뺀다(self):
        r = self.prep_qa()
        calls = []
        hub = types.ModuleType("huggingface_hub")
        hub.HfApi = lambda token=None: self.api

        def fake_run(cmd, **kw):
            calls.append((list(cmd), kw.get("env"), "HF_TOKEN" in os.environ))
            sys.modules["huggingface_hub"] = hub                       # 설치가 끝난 것처럼
            return types.SimpleNamespace(returncode=0, stdout=b"", stderr="")
        import subprocess
        with patch.dict(sys.modules, {"huggingface_hub": None}), patch.object(subprocess, "run", fake_run), \
                patch.dict(os.environ, {"HF_TOKEN": FAKE_TOKEN, "SYNK_COLAB_HF_TOKEN": FAKE_TOKEN}):
            ns = {"__name__": "nb"}
            with contextlib.redirect_stdout(io.StringIO()):
                exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            pip = [x for x in calls if "pip" in x[0]]
            self.assertEqual(len(pip), 1)
            cmd, env, token_in_env = pip[0]
            self.assertIsNotNone(env)
            self.assertFalse({"HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "SYNK_COLAB_HF_TOKEN"} & set(env))
            self.assertFalse(token_in_env)                             # 설치를 부를 때 이미 환경에서 뺐다
            ns["_drive"] = object()                                    # 코랩인 척: pip_install과 sh도 깨끗한 환경을 넘기나
            with contextlib.redirect_stdout(io.StringIO()):
                exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
            calls.clear()
            os.environ["HUGGING_FACE_HUB_TOKEN"] = FAKE_TOKEN
            ns["pip_install"]("pkg")
            ns["sh"]("echo", "1")
            self.assertEqual(len(calls), 2)
            for _, env, _ in calls:
                self.assertFalse({"HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "SYNK_COLAB_HF_TOKEN"} & set(env))
            ns["release_lock"]()
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))

    def test_노트북액세스가_꺼졌는지_비밀이_없는지_구분해_알린다(self):
        self.prep_qa()
        for name, want in (("NotebookAccessError", "노트북 액세스」가 꺼져 있다"), ("SecretNotFoundError", "HF_TOKEN이 없다")):
            err = type(name, (Exception,), {})

            def get(key, _err=err):
                raise _err(key)
            self.colab.userdata = types.SimpleNamespace(get=get)
            with self.subTest(name), contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(Exception, want):
                exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), {"__name__": "nb"})


class 노트북_잠금_CAS(노트북틀):
    """GA7 · CA2 · CA3."""

    def test_빈_잠금을_동시에_잡으면_하나만_얻는다(self):
        r = self.prep_qa()
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        api, raced = self.api, []
        other = json.dumps({"lock_id": "B런타임", "expires_at": time.time() + 600})

        def racing(repo_id, filename, **kw):
            if filename == lock and not raced and not api.exists(repo_id, lock):
                raced.append(1)                                        # A가 빈 잠금을 본 바로 그 순간 B가 먼저 커밋한다
                api.write(repo_id, lock, other)
                raise EntryNotFoundError(filename)
            return FakeHfApi.hf_hub_download(api, repo_id, filename, **kw)
        with patch.object(api, "hf_hub_download", racing), self.assertRaisesRegex(Exception, "다른 런타임이 이 작업을 먼저 잡았다"):
            self.run_job(r)
        self.assertTrue(raced)
        self.assertEqual(api.read(REPO_ID, lock).decode(), other)      # B의 잠금이 그대로다
        self.assertFalse([x for x in api.commits if x["message"] == f"lock {r['job_id']}"])     # A의 늦은 커밋은 412로 거절됐다

    def test_잠금쓰기에_parent_commit을_건다(self):
        r = self.prep_qa()
        self.run_job(r)
        lock_commits = [x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"]
        finish = next(x for x in self.api.commits if x["message"].startswith(f"finish {r['job_id']}"))
        self.assertTrue(lock_commits[0]["parent_commit"])
        self.assertTrue(finish["parent_commit"])
        self.assertEqual(finish["kind"], "commit")                     # create_commit 한 번(upload_folder가 아니다)

    def test_잠금_읽기_망오류는_없음과_다르고_심장박동은_살아남는다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        fails = {"left": 6}

        def flaky(name):
            if name == lock and fails["left"] > 0:
                fails["left"] -= 1
                return True
            return False
        self.api.fail_download = flaky
        with self.assertRaises(ns["HfLockReadError"]):                 # 망 오류를 「잠금 없음(None)」으로 착각하지 않는다
            ns["hf_read_lock"](r["job_id"])
        self.assertEqual(fails["left"], 3)
        ns["HF_STOP_BEAT"]()
        before = len([x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"])
        ns["HF_LOCK_BEAT_SEC"] = 0.02
        stop = ns["hf_start_beat"](r["job_id"])
        try:
            deadline = time.time() + 10
            while time.time() < deadline and len([x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"]) == before:
                time.sleep(0.02)
        finally:
            stop()
        self.api.fail_download = None
        self.assertEqual(fails["left"], 0)                             # 못 읽은 주기를 넘기고
        self.assertGreater(len([x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"]), before)      # 다음 주기에 다시 썼다
        ns["HF_STOP_BEAT"] = lambda: None
        ns["release_lock"]()
        self.assertFalse(self.api.exists(REPO_ID, lock))

    def test_심장박동은_남의_잠금을_확인했을_때만_멈춘다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        ns["HF_STOP_BEAT"]()
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        self.api.write(REPO_ID, lock, json.dumps({"lock_id": "남", "expires_at": time.time() + 600}))
        ns["HF_LOCK_BEAT_SEC"] = 0.02
        stop = ns["hf_start_beat"](r["job_id"])
        time.sleep(0.3)
        stop()
        self.assertEqual(json.loads(self.api.read(REPO_ID, lock))["lock_id"], "남")
        ns["HF_STOP_BEAT"] = lambda: None
        ns["release_lock"]()
        self.assertTrue(self.api.exists(REPO_ID, lock))                # 남의 잠금은 지우지 않는다

    def test_첫칸_나머지에서_실패해도_원격잠금을_푼다(self):
        r = self.prep_qa()
        with self.assertRaisesRegex(RuntimeError, "초기화 실패"):
            self.run_job(r, ("a",), ("    GPU = detect_gpu()\n", "    GPU = detect_gpu()\n    raise RuntimeError('초기화 실패')\n"))
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))
        self.assertEqual(self.api.commits[-1]["message"], f"unlock {r['job_id']}")

    def test_통합노트북도_작업이_첫칸에서_멈추면_잠금을_푼다(self):
        r = self.prep_qa()
        runner = self.patch_notebook_for_test(self.cell(nbs.ALL_NOTEBOOK, "runner"), "03_gpu_quality_gate.ipynb")
        nb = json.loads(self.api.read(REPO_ID, "notebooks/03_gpu_quality_gate.ipynb"))
        old = nbs.canonical_notebook_sha256(self.api.read(REPO_ID, "notebooks/03_gpu_quality_gate.ipynb"))
        for cell in nb["cells"]:
            if "setup" in cell["metadata"]["tags"]:
                cell["source"] = cell["source"].replace("    GPU = detect_gpu()\n", "    GPU = detect_gpu()\n    raise RuntimeError('초기화 실패')\n")
        data = json.dumps(nb, ensure_ascii=False).encode("utf-8")
        self.api.write(REPO_ID, "notebooks/03_gpu_quality_gate.ipynb", data)
        runner = runner.replace(repr(old), repr(nbs.canonical_notebook_sha256(data)))
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()), \
                self.assertRaisesRegex(RuntimeError, "실패한 작업 1건"):
            exec(compile(runner, "all", "exec"), ns)
        self.assertIn("초기화 실패", ns["SUMMARY"][0]["note"])
        self.assertFalse(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))


class 노트북_재실행과_미업로드보존(노트북틀):
    """GA8 · CA11 · GA9."""

    def test_재실행은_원격의_옛_outputs를_새_결과로_바꾼다(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        self.run_job(r, ("qa_report.json", "old.json"))
        self.assertTrue(self.api.exists(REPO_ID, f"{base}/outputs/old.json"))
        self.run_job(r, ("again.json",), ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'), ("ALLOW_RERUN = False", "ALLOW_RERUN = True"))
        files = sorted(f for f in self.api.list_repo_files(REPO_ID, repo_type="dataset") if f.startswith(f"{base}/outputs/"))
        self.assertEqual(files, [f"{base}/outputs/again.json"])
        got = j.recover(r["job_id"], verify_only=True, storage="hf", hf_repo=REPO_ID)
        self.assertEqual(got["files"], 1)

    def test_세번_다_못_올리면_잠금은_풀고_결과는_남기며_다음_실행이_옮겨둔다(self):
        r = self.prep_qa()
        api = self.api

        def down(*a, **k):
            raise RuntimeError("허깅페이스 503")
        quick = ("time.sleep(5 * (n + 1))", "time.sleep(0)")
        with patch.object(api, "create_commit", down), self.assertRaisesRegex(RuntimeError, "503"):
            self.run_job(r, ("qa_report.json",), quick)
        job = self.local / "jobs" / "qa" / r["job_id"]
        self.assertTrue((job / "result.json").exists())
        self.assertTrue((job / "outputs" / "qa_report.json").exists())
        self.assertFalse((job / ".hf_synced").exists())
        self.assertFalse(api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))        # 다른 런타임이 30분 갇히지 않는다
        self.assertFalse(api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))
        ns = self.run_job(r, ("qa_report.json",))                                            # 같은 런타임에서 다시: 남은 결과를 옮겨 두고 새로 받는다
        self.assertEqual(ns["RESULT"]["status"], "completed")
        backups = list((self.local / "unsynced_backup").iterdir())
        self.assertEqual(len(backups), 1)
        self.assertTrue(backups[0].name.startswith(r["job_id"] + "_"))
        self.assertTrue((backups[0] / "outputs" / "qa_report.json").exists())
        self.assertTrue((backups[0] / "result.json").exists())
        self.assertTrue(api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))
        self.run_job(r, ("x.json",), ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'), ("ALLOW_RERUN = False", "ALLOW_RERUN = True"))
        self.assertEqual(len(list((self.local / "unsynced_backup").iterdir())), 1)            # 이미 올린 결과는 옮기지 않는다


class FakeClient:
    """원격 MCP 클라이언트 흉내. 본문에 boom이 있으면 실행 오류를 돌려준다."""
    timeout = 60
    token = types.SimpleNamespace(scrub=lambda s: s)

    def __init__(self, fail_init=False):
        self.log, self.fail_init = [], fail_init

    def initialize(self, *a, **k):
        if self.fail_init:
            raise RuntimeError("401 Unauthorized")

    def list_runtimes(self, *a, **k):
        return []

    def create_runtime(self, accelerator, request_id, timeout=None):
        self.log.append("create")
        return {"name": "rt1"}

    def create_session(self, runtime, timeout=None):
        return {"name": "s1"}

    def execute_code(self, code, session=None, execution_id=None, timeout=None):
        self.log.append(("exec", code))
        if "boom" in code:
            return {"executionError": {"name": "RuntimeError", "value": "boom"}}
        return {"outputs": []}

    def delete_runtime(self, runtime):
        self.log.append("delete")


class 원격실행_마감(Base):
    """GB1 · GB2 · GB4 · GB6 · GB7 · CB1 · CB3."""

    def remote(self, path, client, *extra, env=None):
        with patch.dict(os.environ, env if env is not None else {"SYNK_COLAB_HF_TOKEN": FAKE_TOKEN}), \
                patch.object(cli.remote_client, "load_access_token", lambda f=None: "x"), \
                patch.object(cli.remote_client, "ColabMcpClient", lambda t: client):
            return self.run_cli("원격", "실행", path, "--공개안전확인", *extra, "--json")

    def usage(self):
        return [json.loads(x) for x in (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").splitlines()]

    def nb(self, *cells):
        nb = {"cells": [{"cell_type": kind, "metadata": {}, "source": src, **({"outputs": [], "execution_count": None} if kind == "code" else {})}
                        for kind, src in cells], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}
        return self.file(f"nb{len(list(self.src.iterdir()))}.ipynb", json.dumps(nb, ensure_ascii=False))

    def test_설명만_있는_노트북은_토큰과_런타임_전에_막는다(self):
        asked = []
        with patch.object(hf, "_known_token", lambda: asked.append(1)), \
                patch.object(cli.remote_client, "ColabMcpClient", side_effect=AssertionError("켜면 안 된다")):
            code, _, err = self.run_cli("원격", "실행", self.nb(("markdown", "# 설명만"), ("code", "   \n")), "--공개안전확인", "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertIn("돌릴 코드 셀이 없다", err)
        self.assertEqual(asked, [])
        code, _, err = self.run_cli("원격", "실행", self.file("empty.py", "\n\n"), "--공개안전확인", "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertIn("돌릴 코드가 없다", err)

    def test_본문이_실패해도_정리코드가_돌고_런타임을_지운다(self):
        client = FakeClient()
        code, out, err = self.remote(self.nb(("code", "raise RuntimeError('boom')")), client, "--hf토큰전달")
        self.assertEqual(code, 1, err)
        execs = [x[1] for x in client.log if isinstance(x, tuple)]
        self.assertEqual(len(execs), 3)
        self.assertIn(FAKE_TOKEN, execs[0])
        self.assertIn("boom", execs[1])
        self.assertEqual(execs[2], cli.HF_BURN_CELL)                   # 본문 실패 뒤에도 토큰을 지웠다
        self.assertEqual(client.log[-1], "delete")
        self.assertNotIn(FAKE_TOKEN, out + err)
        self.assertNotIn(FAKE_TOKEN, (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8"))
        self.assertIs(self.usage()[-1]["hf_token_passed"], True)

    def test_인증에_실패해_런타임이_없으면_토큰전달을_기록하지_않는다(self):
        client = FakeClient(fail_init=True)
        code, out, err = self.remote(self.file("job.py", "print(1)"), client, "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertEqual([x for x in client.log if isinstance(x, tuple)], [])
        self.assertIs(self.usage()[-1]["hf_token_passed"], False)

    def test_HF_REPO_ID를_지금_설정한_저장소로_맞춰_보낸다(self):
        client = FakeClient()
        path = self.file("03.ipynb", (nbs.OUT_DIR / "03_gpu_quality_gate.ipynb").read_bytes())
        code, _, err = self.remote(path, client, env={"SYNK_COLAB_HF_REPO": "other/repo"})
        self.assertEqual(code, 0, err)
        sent = "".join(cli.remote_client.cell_source(x[1]) for x in client.log if isinstance(x, tuple))      # 긴 셀은 백그라운드 시작 코드에 담겨 간다
        self.assertIn('HF_REPO_ID = "other/repo"', sent)
        self.assertNotIn('HF_REPO_ID = "q121235/synk-colab-jobs"', sent)

    def test_토큰없음과_꼴오류를_나눠_알린다(self):
        with patch.object(hf, "_known_token", lambda: None):
            code, _, err = self.remote(self.file("a.py", "print(1)"), FakeClient(), "--hf토큰전달", env={})
        self.assertEqual(code, 1)
        self.assertIn("허깅페이스 토큰이 없다", err)
        for bad in (FAKE_TOKEN + "\n", " " + FAKE_TOKEN, "hf_x"):
            with self.subTest(bad=repr(bad)):
                code, _, err = self.remote(self.file("b.py", "print(1)"), FakeClient(), "--hf토큰전달", env={"SYNK_COLAB_HF_TOKEN": bad})
                self.assertEqual(code, 1)
                self.assertIn("허깅페이스 토큰 꼴이 잘못됐다", err)
                self.assertNotIn(FAKE_TOKEN, err)

    def test_막음은_끝코드2를_지키고_토큰을_가린다(self):
        for exc, want in ((c.SafetyError(f"막음 {FAKE_TOKEN}"), 2), (c.ColabError(f"실패 {FAKE_TOKEN}"), 1), (KeyError(f"k {FAKE_TOKEN}"), 1)):
            with self.subTest(exc=type(exc).__name__), patch.object(cli.remote_client, "run_remote_job", side_effect=exc):
                code, out, err = self.remote(self.file("c.py", "print(1)"), FakeClient(), "--hf토큰전달")
            self.assertEqual(code, want)
            self.assertNotIn(FAKE_TOKEN, out + err)
            if isinstance(exc, KeyError):
                self.assertIn("KeyError", err)                         # 뜻밖의 오류도 종류를 남긴다


# ── 7. 2차 교차 검수 지적(GPT P1/P2 · Claude P2) 회귀 ─────────────────

def _jid_flag(r):
    return ('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"')


RERUN = ("ALLOW_RERUN = False", "ALLOW_RERUN = True")
QUICK = ("time.sleep(5 * (n + 1))", "time.sleep(0)")


class 결과게시_원자커밋(노트북틀):
    """GA1 · GB2 · GA4 · GB3 · GA12 · CA2 · CB1 · GC8."""

    def test_재실행은_단일_create_commit으로_옛출력을_지우고_새출력을_올린다(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        self.run_job(r, ("qa_report.json", "old.json"))
        n = len(self.api.commits)
        with patch.object(self.api, "upload_folder", side_effect=AssertionError("upload_folder를 쓰면 안 된다")):
            self.run_job(r, ("again.json",), _jid_flag(r), RERUN)
        finish = [x for x in self.api.commits[n:] if (x["message"] or "").startswith(f"finish {r['job_id']}")]
        self.assertEqual(len(finish), 1)
        self.assertEqual(finish[0]["kind"], "commit")
        self.assertTrue(finish[0]["parent_commit"])
        self.assertEqual(sorted(finish[0]["deleted"]), [f"{base}/outputs/old.json", f"{base}/outputs/qa_report.json"])
        self.assertEqual(sorted(finish[0]["files"]), [f"{base}/outputs/again.json", f"{base}/result.json"])

    def test_create_commit이_없으면_upload_folder로_올린다(self):
        r = self.prep_qa()
        self.api.create_commit = None
        self.run_job(r)
        finish = next(x for x in self.api.commits if (x["message"] or "").startswith(f"finish {r['job_id']}"))
        self.assertEqual(finish["kind"], "folder")
        self.assertEqual(finish["delete_patterns"], ["outputs/**"])

    def test_산출물_없이_실패한_재실행은_앞선_성공을_지우지_않는다(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        self.run_job(r, ("qa_report.json",))
        before = self.api.read(REPO_ID, f"{base}/result.json")
        with self.assertRaisesRegex(RuntimeError, "재실행 실패로 기존 성공 결과를 보존했다"):
            self.run_job(r, (), _jid_flag(r), RERUN)
        self.assertEqual(self.api.read(REPO_ID, f"{base}/result.json"), before)
        self.assertEqual(json.loads(before)["status"], "completed")
        self.assertTrue(self.api.exists(REPO_ID, f"{base}/outputs/qa_report.json"))
        self.assertFalse(self.api.exists(REPO_ID, f"{base}/.running.lock"))                 # 잠금은 풀었다

    def test_올리기_직전_비공개확인의_일시오류는_다시_한다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup", QUICK), "setup", "exec"), ns)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        (ns["OUT"] / "a.json").write_bytes(b"1")
        ns["STEPS"].append({"name": "x", "status": "completed"})
        real, fails = self.api.dataset_info, {"left": 1}

        def flaky(repo_id, **kw):
            if fails["left"]:
                fails["left"] -= 1
                raise RuntimeError("허깅페이스 502")
            return real(repo_id, **kw)
        with patch.object(self.api, "dataset_info", flaky), contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "finalize"), "finalize", "exec"), ns)
        self.assertEqual(fails["left"], 0)
        self.assertTrue(self.api.exists(REPO_ID, f"jobs/qa/{r['job_id']}/result.json"))


class 잠금_경계(노트북틀):
    """GA2 · GB1 · GC1 · CC2 · GA3 · GB6 · GC2 · GB7."""

    def test_고른_뒤_다른_런타임이_끝내면_잠그지_않고_멈춘다(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        api, real, fired = self.api, self.api.list_repo_files, []

        def racing(repo_id, repo_type=None, revision=None, **kw):
            files = real(repo_id, repo_type=repo_type, revision=revision, **kw)
            if revision is None and not fired:                       # 고르기 목록을 돌려준 바로 뒤 남이 끝냈다
                fired.append(1)
                api.write(repo_id, f"{base}/result.json", json.dumps({"status": "completed"}))
            return files
        with patch.object(api, "list_repo_files", racing), self.assertRaisesRegex(Exception, "이미 다른 런타임이 완료한 작업이다"):
            self.run_job(r)
        self.assertFalse([x for x in api.commits if x["message"] == f"lock {r['job_id']}"])
        self.assertFalse(api.exists(REPO_ID, f"{base}/.running.lock"))

    def test_잠금쓰기와_완료커밋이_엇갈리면_412뒤_새머리에서_멈춘다(self):
        r = self.prep_qa()
        base, lock = f"jobs/qa/{r['job_id']}", f"jobs/qa/{r['job_id']}/.running.lock"
        api, fired = self.api, []

        def racing(repo_id, filename, **kw):
            if filename == lock and not fired:                        # 같은 머리에서 빈 잠금을 본 순간 남이 결과를 올린다
                fired.append(1)
                api.write(repo_id, f"{base}/result.json", json.dumps({"status": "completed"}))
            return FakeHfApi.hf_hub_download(api, repo_id, filename, **kw)
        with patch.object(api, "hf_hub_download", racing), self.assertRaisesRegex(Exception, "이미 다른 런타임이 완료한 작업이다"):
            self.run_job(r)
        self.assertTrue(fired)
        self.assertFalse(api.exists(REPO_ID, lock))
        self.assertFalse([x for x in api.commits if x["message"] == f"lock {r['job_id']}"])     # 늦은 잠금은 412로 거절됐다

    def test_잠금풀기는_parent_commit을_걸고_남의_잠금은_지우지_않는다(self):
        r = self.prep_qa()
        lock = f"jobs/qa/{r['job_id']}/.running.lock"
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        ns["HF_STOP_BEAT"]()
        api, fired = self.api, []
        other = json.dumps({"lock_id": "남", "expires_at": time.time() + 600})

        def racing(repo_id, filename, **kw):
            got = FakeHfApi.hf_hub_download(api, repo_id, filename, **kw)
            if filename == lock and not fired:                        # 내 잠금을 읽은 바로 뒤 남이 이어받았다
                fired.append(1)
                api.write(repo_id, lock, other)
            return got
        with patch.object(api, "hf_hub_download", racing), contextlib.redirect_stdout(io.StringIO()):
            ns["hf_release"]()
        self.assertTrue(fired)
        self.assertEqual(api.read(REPO_ID, lock).decode(), other)      # 412로 거절되고, 새 머리에서 남의 것임을 보고 멈췄다
        self.assertFalse([x for x in api.commits if x["kind"] == "delete"])
        ns["HF_JOB_ID"] = r["job_id"]
        api.write(REPO_ID, lock, json.dumps({"lock_id": ns["HF_LOCK_ID"], "expires_at": time.time() + 600}))
        ns["hf_release"]()
        delete = [x for x in api.commits if x["kind"] == "delete"]
        self.assertEqual(len(delete), 1)
        self.assertTrue(delete[0]["parent_commit"])
        ns["HF_JOB_ID"] = r["job_id"]
        ns["hf_release"]()                                             # 이미 없으면(404) 조용히 끝낸다
        self.assertEqual(len([x for x in api.commits if x["kind"] == "delete"]), 1)

    def test_심장박동은_받기_전에_켜고_최대시간에_멈춘다(self):
        src = 셀("03_gpu_quality_gate.ipynb", "setup")
        flow = src[src.index("    hf_take_lock(JOB_ID)\n"):]
        self.assertLess(flow.index("HF_STOP_BEAT = hf_start_beat(JOB_ID)"), flow.index("hf_download(JOB_ID)"))
        self.assertIn("HF_MAX_BEAT_SEC = 4 * 3600", src)
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        ns["HF_STOP_BEAT"]()
        before = len([x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"])
        ns["HF_LOCK_BEAT_SEC"], ns["HF_MAX_BEAT_SEC"] = 0.02, 0
        with contextlib.redirect_stdout(io.StringIO()):
            stop = ns["hf_start_beat"](r["job_id"])
            time.sleep(0.3)
            stop()
        self.assertEqual(len([x for x in self.api.commits if x["message"] == f"lock {r['job_id']}"]), before)
        ns["HF_STOP_BEAT"] = lambda: None
        ns["release_lock"]()


class 첫칸_재실행과_토큰(노트북틀):
    """GA9 · CA1 · CC1 · GC6 · GB10 · GA10 · CA6."""

    def test_같은_런타임에서_첫칸을_다시_돌리면_옛_잠금을_풀고_시작한다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            old_id = ns["HF_LOCK_ID"]
            n = len(self.api.commits)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        msgs = [x["message"].split()[0] for x in self.api.commits[n:]]
        self.assertEqual(msgs[:2], ["unlock", "lock"])                 # 옛 잠금을 풀고 새로 잡았다(남의 것으로 보여 멈추지 않는다)
        lock = json.loads(self.api.read(REPO_ID, f"jobs/qa/{r['job_id']}/.running.lock"))
        self.assertNotEqual(lock["lock_id"], old_id)
        self.assertEqual(lock["lock_id"], ns["HF_LOCK_ID"])
        ns["release_lock"]()

    def test_검증에_실패한_연결은_담지_않고_다시_돌리면_새_토큰을_읽는다(self):
        self.prep_qa()
        made = []

        class HfApi:
            def __new__(cls, token=None):
                made.append(token)
                return self.api
        hub = types.ModuleType("huggingface_hub")
        hub.HfApi = HfApi
        second = "hf" + "_" + "Rw3Nb" * 6
        ns = {"__name__": "nb"}
        self.api.repos[REPO_ID]["private"] = False
        with patch.dict(sys.modules, {"huggingface_hub": hub}), patch.dict(os.environ, {"HF_TOKEN": FAKE_TOKEN}), \
                contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(Exception, "공개 허깅페이스 저장소는 쓰지 않는다"):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        self.assertIsNone(ns["HF_API"])
        self.assertNotIn("_HF_STORE_TOKEN", ns)
        self.api.repos[REPO_ID]["private"] = True
        with patch.dict(sys.modules, {"huggingface_hub": hub}), patch.dict(os.environ, {"HF_TOKEN": second}), \
                contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        self.assertEqual(made, [FAKE_TOKEN, second])
        self.assertIs(ns["HF_API"], self.api)
        ns["release_lock"]()

    def test_HF_TOKEN이_다른_환경변수보다_앞서고_셋_다_뺀다(self):
        self.prep_qa()
        made, other = [], "hf" + "_" + "Pz8Qc" * 6

        class HfApi:
            def __new__(cls, token=None):
                made.append(token)
                return self.api
        hub = types.ModuleType("huggingface_hub")
        hub.HfApi = HfApi
        env = {"HF_TOKEN": FAKE_TOKEN, "HUGGINGFACEHUB_API_TOKEN": other, "HUGGING_FACE_HUB_TOKEN": other}
        with patch.dict(sys.modules, {"huggingface_hub": hub}), patch.dict(os.environ, env), contextlib.redirect_stdout(io.StringIO()):
            ns = {"__name__": "nb"}
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            self.assertFalse(set(env) & set(os.environ))
        self.assertEqual(made, [FAKE_TOKEN])
        ns["release_lock"]()
        for src in (셀(nbs.ALL_NOTEBOOK, "runner"), 셀("03_gpu_quality_gate.ipynb", "setup")):
            self.assertIn("if val and not tok:", src)

    def test_모델받기는_HF_MODEL_TOKEN을_먼저_쓴다(self):
        self.prep_qa()
        model = "hf" + "_" + "Mm4Kd" * 6
        ns = self.ns()
        with patch.dict(os.environ, {"HF_MODEL_TOKEN": model}), contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
            self.assertNotIn("HF_MODEL_TOKEN", ns["clean_env"]())
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
            self.assertNotIn("HF_MODEL_TOKEN", os.environ)
        self.assertEqual(ns["HF_TOKEN"], model)
        self.assertEqual(ns["_HF_STORE_TOKEN"], FAKE_TOKEN)            # 저장소 연결은 그대로 저장소 토큰
        with contextlib.redirect_stdout(io.StringIO()):
            self.colab.userdata = types.SimpleNamespace(get=lambda k: {"HF_MODEL_TOKEN": "비밀모델"}.get(k))
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        self.assertEqual(ns["HF_TOKEN"], "비밀모델")
        self.assertNotIn("_HF_MODEL_TOKEN", ns)                         # GA2: 단독 노트북은 보안 비밀 값을 전역에 남기지 않는다
        del self.colab.userdata
        with contextlib.redirect_stdout(io.StringIO()):                # 비밀 액세스를 끄고 설치 칸만 다시 돌린다(전역을 손으로 지우지 않는다)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        self.assertEqual(ns["HF_TOKEN"], FAKE_TOKEN)                   # 없으면 저장소 토큰
        ns["_HF_MODEL_TOKEN"] = "옛모델"                                # 통합 실행기 표식 없이 남은 옛 전역은 쓰지 않는다
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        self.assertEqual(ns["HF_TOKEN"], FAKE_TOKEN)
        ns["_HF_MODEL_TOKEN_FROM_RUNNER"] = True                        # 통합 실행기가 넘긴 것은 쓴다
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        self.assertEqual(ns["HF_TOKEN"], "옛모델")
        ns["release_lock"]()


class 입력경로와_미업로드(노트북틀):
    """GA5 · GA6."""

    def test_options_경로가_inputs_밖이면_첫칸에서_막고_잠금을_푼다(self):
        r = self.prep_qa()
        base = f"jobs/qa/{r['job_id']}"
        for evil in ("../../etc/passwd", "inputs/../manifest.json", "inputs/../../x"):
            with self.subTest(evil=evil):
                m = json.loads(self.api.read(REPO_ID, f"{base}/manifest.json"))
                m["options"]["videos"] = [evil]
                self.api.write(REPO_ID, f"{base}/manifest.json", json.dumps(m, ensure_ascii=False))
                with self.assertRaisesRegex(ValueError, "허용되지 않은 입력 경로"):
                    self.run_job(r)
                self.assertFalse(self.api.exists(REPO_ID, f"{base}/.running.lock"))

    def test_safe_job_path(self):
        self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        job = ns["JOB"]
        self.assertEqual(ns["safe_job_path"]("inputs/input_001.mp4"), job / "inputs/input_001.mp4")
        for bad in ("../x", "/etc/passwd", "inputs/../manifest.json", "outputs/x", "manifest.json", "inputs\\..\\x", "", None, 3):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "허용되지 않은 입력 경로"):
                ns["safe_job_path"](bad)
        outside = self.dir / "outside"
        outside.mkdir()
        link = job / "inputs" / "link"
        try:
            if os.name == "nt":
                import _winapi
                _winapi.CreateJunction(str(outside), str(link))
            else:
                os.symlink(outside, link)
        except (OSError, AttributeError):
            link = None
        if link is not None:
            with self.assertRaisesRegex(ValueError, "허용되지 않은 입력 경로"):
                ns["safe_job_path"]("inputs/link/a.mp4")
            os.rmdir(link) if os.name == "nt" else os.unlink(link)
        ns["release_lock"]()

    def test_result_없는_중간산출물도_옮겨_둔다(self):
        r = self.prep_qa()
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        (ns["OUT"] / "half.json").write_bytes(b"half")                # 결과를 쓰기 전에 멈췄다
        ns["release_lock"]()
        ns = self.run_job(r)
        self.assertEqual(ns["RESULT"]["status"], "completed")
        backups = list((self.local / "unsynced_backup").iterdir())
        self.assertEqual(len(backups), 1)
        self.assertEqual((backups[0] / "outputs" / "half.json").read_bytes(), b"half")
        self.assertFalse((backups[0] / "result.json").exists())


class 통합노트북_판정(노트북틀):
    """GA7 · GA8 · GB11 · GB12."""

    def runner(self, *바꿈):
        text = self.cell(nbs.ALL_NOTEBOOK, "runner")
        for a, b in 바꿈:
            self.assertIn(a, text)
            text = text.replace(a, b)
        return text

    def test_partial은_완료가_아니라_실패다(self):
        r = self.prep_qa()
        text = self.runner(("    SUMMARY.append(run_job(wf, job_id, NOTEBOOKS[wf]))",
                            '    SUMMARY.append({"job_id": job_id, "workflow": wf, "status": "partial", "sec": 0.0, "note": ""})'))
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError, rf"실패한 작업 1건: {r['job_id']}\(partial\)"):
            exec(compile(text, "all", "exec"), ns)
        self.assertEqual(ns["OK"], 0)

    def test_실행중인_작업은_건너뛰고_실패로_세지_않는다(self):
        live, stale = self.prep_qa("a.mp4"), self.prep_qa("b.mp4")
        self.api.write(REPO_ID, f"jobs/qa/{live['job_id']}/.running.lock", json.dumps({"lock_id": "남", "expires_at": time.time() + 600}))
        self.api.write(REPO_ID, f"jobs/qa/{stale['job_id']}/.running.lock", json.dumps({"lock_id": "남", "expires_at": time.time() - 1}))
        ns, out = self.ns(), io.StringIO()
        with contextlib.redirect_stdout(out):
            exec(compile(self.runner(("for wf, job_id in PLAN:", "for wf, job_id in []:")), "all", "exec"), ns)
        self.assertEqual(ns["SKIPPED_LOCKED"], [live["job_id"]])
        self.assertEqual(ns["PLAN"], [("qa", stale["job_id"])])
        self.assertIn(f"다른 런타임이 실행 중이라 건너뜀: {live['job_id']}", out.getvalue())

    def test_없는_ONLY_JOB_IDS는_오류로_알린다(self):
        r = self.prep_qa()
        ghost = "qa_20261205_101010_abcdef12"
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError, f"지정한 작업을 저장소에서 찾지 못했다: {ghost}"):
            exec(compile(self.runner(("ONLY_JOB_IDS = []", f"ONLY_JOB_IDS = [{r['job_id']!r}, {ghost!r}]")), "all", "exec"), self.ns())
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.runner(("ONLY_JOB_IDS = []", f"ONLY_JOB_IDS = [{r['job_id']!r}]"), ("for wf, job_id in PLAN:", "for wf, job_id in []:")),
                         "all", "exec"), ns)
        self.assertEqual(ns["PLAN"], [("qa", r["job_id"])])


class 저장소쪽_강화(Base):
    """GB4 · GB5 · GB9 · GB8 · CB2 · CB3."""

    def test_준비하면_다섯_노트북을_한_커밋으로_올린다(self):
        self.prep_qa()
        nb = [x for x in self.api.commits if (x["message"] or "").startswith("notebook")]
        self.assertEqual(len(nb), 1)
        self.assertEqual(nb[0]["kind"], "commit")
        self.assertEqual(sorted(nb[0]["files"]), sorted(f"notebooks/{n}" for n in [*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]))

    def test_커밋_뒤_공개로_바뀌면_끝코드2(self):
        api = self.api
        api.add_repo(REPO_ID)
        real = api.create_commit

        def flip(*a, **k):
            real(*a, **k)
            api.repos[REPO_ID]["private"] = False                      # 올리는 사이 누가 공개로 바꿨다
        jid = "qa_20261205_101010_abcdef12"
        stage = self.dir / "stage" / jid
        c.atomic_write_json(stage / "manifest.json", {"job_id": jid})
        with patch.object(api, "create_commit", flip), self.assertRaises(c.SafetyError) as e:
            hf.upload_job(stage, "qa", jid, REPO_ID, api=api)
        self.assertEqual(e.exception.exit_code, 2)
        api.repos[REPO_ID]["private"] = True
        with patch.object(api, "create_commit", flip), self.assertRaises(c.SafetyError):
            hf.upload_notebooks([nbs.OUT_DIR / "03_gpu_quality_gate.ipynb"], REPO_ID, api=api)

    def test_캐시는_저장소마다_나눈다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        other = "other/repo"
        self.api.add_repo(other)
        for f in self.api.list_repo_files(REPO_ID, repo_type="dataset"):
            if f.startswith(f"jobs/qa/{r['job_id']}/"):
                self.api.write(other, f, self.api.read(REPO_ID, f))
        a = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        b = hf.download_job(r["job_id"], other, api=self.api)
        self.assertNotEqual(a, b)
        self.assertEqual(a.parents[2].name, hf._repo_dir_name(REPO_ID))
        self.assertEqual(b.parents[2].name, hf._repo_dir_name(other))
        self.assertTrue(a.is_dir() and b.is_dir())
        self.assertNotEqual(hf._repo_dir_name("a/b-c"), hf._repo_dir_name("a-b/c"))      # 같은 글자로 줄어도 해시로 갈린다

    def test_보호폴더와_정션은_받지_않는다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        with self.assertRaisesRegex(c.SafetyError, "보호 폴더"):
            hf.download_job(r["job_id"], REPO_ID, api=self.api, cache_root=self.dir / "SYNK_금고" / "cache")
        root = self.dir / "cache"
        outside = self.dir / "outside"
        outside.mkdir()
        root.mkdir()
        link = root / hf._repo_dir_name(REPO_ID)
        try:
            if os.name == "nt":
                import _winapi
                _winapi.CreateJunction(str(outside), str(link))
            else:
                os.symlink(outside, link)
        except (OSError, AttributeError):
            self.skipTest("링크를 만들 수 없는 환경")
        with self.assertRaisesRegex(c.SafetyError, "링크나 정션"):
            hf.download_job(r["job_id"], REPO_ID, api=self.api, cache_root=root)
        self.assertEqual(list(outside.iterdir()), [])

    def test_보관_drive는_드라이브_오류를_그대로_올린다(self):
        jid = "qa_20261205_101010_abcdef12"
        with patch.object(c, "drive_root", side_effect=c.ColabError("드라이브 자리를 정할 수 없다")):
            with self.assertRaisesRegex(c.ColabError, "드라이브 자리를 정할 수 없다"):
                j.find_job(jid, storage="drive")
            self.assertIsNone(j._drive_job(jid))                       # auto(넘어가기)는 None
        with patch.object(c, "drive_root", side_effect=c.SafetyError("보호 폴더는 코랩 루트로 쓸 수 없다")):
            for storage in ("auto", "drive"):
                with self.subTest(storage=storage), self.assertRaises(c.SafetyError):
                    j.find_job(jid, storage=storage)


class 원격실행_정리(Base):
    """GC4 · CC5 · GC5 · CC3 · GC7 · GC9."""

    def remote(self, path, client, *extra, env=None):
        return 원격실행_마감.remote(self, path, client, *extra, env=env)

    def usage(self):
        return 원격실행_마감.usage(self)

    def test_기본_저장소도_노트북_HF_REPO_ID를_맞춘다(self):
        client = FakeClient()
        data = nbs.adapt_notebook_bytes((nbs.OUT_DIR / "03_gpu_quality_gate.ipynb").read_bytes(), hf_repo="old/repo")
        code, _, err = self.remote(self.file("03.ipynb", data), client, env={})
        self.assertEqual(code, 0, err)
        sent = "".join(cli.remote_client.cell_source(x[1]) for x in client.log if isinstance(x, tuple))      # 긴 셀은 백그라운드 시작 코드에 담겨 간다
        self.assertIn(f'HF_REPO_ID = "{c.DEFAULT_HF_REPO}"', sent)
        self.assertNotIn('HF_REPO_ID = "old/repo"', sent)

    def test_정리셀은_HF_API와_출력기록까지_지운다(self):
        api = types.SimpleNamespace(token=FAKE_TOKEN)
        ns = {"HF_API": api, "_HF_STORE_TOKEN": FAKE_TOKEN, "HF_TOKEN": FAKE_TOKEN, "In": ["x"], "_ih": ["x"], "Out": {1: FAKE_TOKEN}, "_oh": {1: FAKE_TOKEN}}
        with patch.dict(os.environ, {"HF_TOKEN": FAKE_TOKEN, "HF_MODEL_TOKEN": FAKE_TOKEN}):
            exec(cli.HF_BURN_CELL, ns)
            self.assertFalse({"HF_TOKEN", "HF_MODEL_TOKEN"} & set(os.environ))
        self.assertIsNone(api.token)
        for k in ("HF_API", "_HF_STORE_TOKEN", "HF_TOKEN"):
            self.assertNotIn(k, ns)
        self.assertEqual((ns["In"], ns["_ih"], ns["Out"], ns["_oh"]), ([], [], {}, {}))

    def test_정리코드_실행오류는_경고로_남긴다(self):
        for bad in ({"executionError": {"name": "NameError", "value": "x"}}, {"isError": True}, {"ok": False}, None):
            client = FakeClient()
            real = client.execute_code
            client.execute_code = lambda code, _bad=bad, **kw: _bad if code == "정리" else real(code, **kw)
            with self.subTest(bad=bad):
                out = cli.remote_client.run_remote_job(client, code="print(1)", cleanup_code="정리", sleep=lambda s: None)
                self.assertTrue(out["ok"])
                self.assertIn("cleanup_code_failed", out["warnings"])

    def test_코드를_보내기_전에_멈추면_토큰전달로_적지_않는다(self):
        client = FakeClient()
        client.create_session = lambda runtime, timeout=None: (_ for _ in ()).throw(RuntimeError("세션 실패"))
        out = cli.remote_client.run_remote_job(client, code="print(1)", sleep=lambda s: None)
        self.assertEqual((out["ok"], out["runtime_id"], out["code_sent"]), (False, "rt1", False))
        code, _, _ = self.remote(self.file("job.py", "print(1)"), client, "--hf토큰전달")
        self.assertEqual(code, 1)
        self.assertIs(self.usage()[-1]["hf_token_passed"], False)       # 런타임은 켰지만 코드를 보내지 않았다
        ok = cli.remote_client.run_remote_job(FakeClient(), code="print(1)", sleep=lambda s: None)
        self.assertIs(ok["code_sent"], True)



# ── 8. 3차 교차 검수 지적(GPT P1 · 핵심 P2) 회귀 ──────────────────────

def _link(target, link, test):
    """정션(윈도우)이나 심볼릭 링크를 만든다. 못 만드는 환경이면 시험을 건너뛴다."""
    try:
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(target), str(link))
        else:
            os.symlink(target, link)
    except (OSError, AttributeError):
        test.skipTest("링크를 만들 수 없는 환경")


def _def_source(name):
    """만든 노트북 칸에서 함수 정의 하나의 소스."""
    for nb_name in nbs.NOTEBOOKS:
        for cell in nbs.build_notebook(nb_name)["cells"]:
            src = "".join(cell["source"])
            if f"def {name}(" in src:
                node = next(n for n in ast.parse(src).body if isinstance(n, ast.FunctionDef) and n.name == name)
                return ast.get_source_segment(src, node)
    raise KeyError(name)


class 캐시_정션과_리비전(Base):
    """GB1 · GB7 · CB5 · GB4."""

    def test_부모가_정션이면_들어가지_않고_받는중인_tmp는_남긴다(self):
        root = hf.hf_cache_root()
        repo = root / hf._repo_dir_name(REPO_ID)
        repo.mkdir(parents=True)
        outside, past = self.dir / "outside", time.time() - 7200
        jobs = [outside / "qa" / f"qa_20261101_10101{i}_abcdef1{i}" for i in range(3)]
        for d in jobs:
            d.mkdir(parents=True)
            os.utime(d, (past, past))
        _link(outside, repo / "0123456789ab", self)                   # 리비전 자리에 바깥을 가리키는 정션
        _link(outside / "qa", root / "qa", self)                       # 옛 종류 폴더 자리에도
        self.assertEqual(hf.prune_cache(root, keep_latest=0), [])
        self.assertTrue(all(d.is_dir() for d in jobs))                # 정션 너머는 하나도 지우지 않았다
        active, dead = repo / ".tmp_active", repo / ".tmp_dead"
        for d in (active, dead):
            (d / "big.part").parent.mkdir(parents=True)
            (d / "big.part").write_bytes(b"x")
        os.utime(dead / "big.part", (past, past))
        for d in (active, dead):
            os.utime(d, (past, past))                                  # 맨 위 폴더 시각은 둘 다 오래됐다
        hf._sweep_stale(root)
        self.assertTrue(active.exists())                               # 안의 파일이 아직 바뀌는 중이다
        self.assertFalse(dead.exists())

    def test_리비전마다_따로_받아_서로_덮지_않는다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": '{"v": 1}'})
        a = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.finish_remote(r, {"qa_report.json": '{"v": 2}'})
        b = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.assertNotEqual(a.parents[1], b.parents[1])
        self.assertEqual((a.name, b.name), (r["job_id"], r["job_id"]))
        self.assertEqual((a / "outputs" / "qa_report.json").read_text(encoding="utf-8"), '{"v": 1}')
        self.assertEqual((b / "outputs" / "qa_report.json").read_text(encoding="utf-8"), '{"v": 2}')
        j.verify_result(a)
        j.verify_result(b)
        self.assertEqual(j.job_source(b), "hf")


class 커밋뒤_비공개와_노트북CAS(Base):
    """GB2 · GB3 · GB5."""

    def test_커밋_뒤_재확인이_망오류면_경고만_남긴다(self):
        api = self.api
        api.add_repo(REPO_ID)
        real_c, real_i, done = api.create_commit, api.dataset_info, []

        def commit(*a, **k):
            real_c(*a, **k)
            done.append(1)

        def info(repo_id, **k):
            if done:
                raise RuntimeError("읽기 시간 초과")
            return real_i(repo_id, **k)
        jid = "qa_20261205_101010_abcdef12"
        stage = self.dir / "stage" / jid
        c.atomic_write_json(stage / "manifest.json", {"job_id": jid})
        with patch.object(api, "create_commit", commit), patch.object(api, "dataset_info", info), \
                contextlib.redirect_stderr(io.StringIO()) as err:
            out = hf.upload_job(stage, "qa", jid, REPO_ID, api=api)
        self.assertTrue(api.exists(REPO_ID, f"jobs/qa/{jid}/manifest.json"))
        self.assertIn("비공개인지 다시 보지 못했다", out["warnings"][0])
        self.assertIn("경고", err.getvalue())
        with patch.object(api, "dataset_info", lambda repo_id, **k: types.SimpleNamespace(id=repo_id)):
            self.assertEqual(hf._check_after_commit(api, REPO_ID).id, REPO_ID)      # private 값이 없으면 막지 않는다(공개 확인 때만 막는다)

    def test_노트북은_머리커밋에_걸고_412면_다시_하며_00이면_다섯개(self):
        api = self.api
        api.add_repo(REPO_ID)
        real, calls = api.create_commit, []

        def racing(*a, **k):
            calls.append(k.get("parent_commit"))
            if len(calls) == 1:
                api.write(REPO_ID, "other.txt", "남의 커밋")            # 읽은 뒤 남이 먼저 커밋했다
            return real(*a, **k)
        with patch.object(api, "create_commit", racing):
            sent = hf.upload_notebooks([nbs.OUT_DIR / nbs.ALL_NOTEBOOK], REPO_ID, api=api)
        self.assertEqual(len(calls), 2)
        self.assertTrue(all(calls))
        self.assertEqual(sorted(sent), sorted([*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]))       # 00만 줘도 다섯 개를 함께
        api.write(REPO_ID, "notebooks/03_gpu_quality_gate.ipynb", b"{}")
        every = [nbs.OUT_DIR / n for n in [*nbs.NOTEBOOKS, nbs.ALL_NOTEBOOK]]
        self.assertEqual(hf.upload_notebooks(every, REPO_ID, api=api), ["03_gpu_quality_gate.ipynb"])
        api.write(REPO_ID, f"notebooks/{nbs.ALL_NOTEBOOK}", b"{}")
        self.assertEqual(len(hf.upload_notebooks(every, REPO_ID, api=api)), 5)


class 노트북_3차(노트북틀):
    """GB2 · GC1 · GD1 · GB6 · GC3 · GC2 · GD3 · GC4 · GD4 · CB2 · GC5."""

    def finalize_with(self, r, **patches):
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup", QUICK), "setup", "exec"), ns)
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "deps"), "deps", "exec"), ns)
        (ns["OUT"] / "a.json").write_bytes(b"1")
        ns["STEPS"].append({"name": "x", "status": "completed"})
        buf = io.StringIO()
        with contextlib.ExitStack() as st:
            st.enter_context(contextlib.redirect_stdout(buf))
            for k, v in patches.items():
                st.enter_context(patch.object(self.api, k, v))
            exec(compile(self.cell("03_gpu_quality_gate.ipynb", "finalize"), "finalize", "exec"), ns)
        ns["_printed"] = buf.getvalue()
        return ns

    def test_결과를_올린_뒤_공개면_멈추고_망오류면_경고만(self):
        r = self.prep_qa()
        api, real_c, real_i = self.api, self.api.create_commit, self.api.dataset_info

        def flip(*a, **k):
            real_c(*a, **k)
            api.repos[REPO_ID]["private"] = False
        with self.assertRaisesRegex(Exception, "결과를 올리는 사이 저장소가 공개로 바뀌었다"):
            self.finalize_with(r, create_commit=flip)
        self.assertFalse(list(self.local.rglob(".hf_synced")))
        api.repos[REPO_ID]["private"] = True
        r2, state = self.prep_qa("b.mp4"), []

        def commit(*a, **k):
            real_c(*a, **k)
            state.append("committed")

        def info(repo_id, **k):
            if state == ["committed"]:
                state.append("failed once")
                raise RuntimeError("읽기 시간 초과")
            return real_i(repo_id, **k)
        ns = self.finalize_with(r2, create_commit=commit, dataset_info=info)
        self.assertFalse((ns["JOB"] / ".hf_synced").exists())          # GA7: 비공개를 확인하지 못했으니 올린 것으로 적지 않는다
        self.assertIn("비공개 사후 확인이 망 오류로 실패해 로컬 결과도 함께 보존했다", ns["_printed"])
        self.assertNotIn("허깅페이스 비공개 저장소에 결과를 올렸다", ns["_printed"])
        self.assertEqual(len([x for x in api.commits if (x["message"] or "").startswith(f"finish {r2['job_id']}")]), 1)       # 다시 올리지 않았다
        r3 = self.prep_qa("c.mp4")
        ns = self.finalize_with(r3)
        self.assertTrue((ns["JOB"] / ".hf_synced").exists())           # 사후 조회가 비공개를 확인하면 적는다

    def test_목록을_묶은_뒤_쓰기_바로_앞에서_공개로_바뀌면_올리지_않는다(self):
        r = self.prep_qa()
        api, real_l = self.api, self.api.list_repo_files

        def listing(*a, **k):                                          # 목록을 읽은 바로 뒤 공개로 바뀐다
            out = real_l(*a, **k)
            api.repos[REPO_ID]["private"] = False
            return out
        before = len(api.commits)
        with self.assertRaisesRegex(Exception, "공개 허깅페이스 저장소는 쓰지 않는다"):
            self.finalize_with(r, list_repo_files=listing)
        self.assertFalse([x for x in api.commits[before:] if (x["message"] or "").startswith(f"finish {r['job_id']}")])
        self.assertFalse(list(self.local.rglob(".hf_synced")))

    def test_스스로_만든_연결은_다시_돌릴때_새_토큰으로(self):
        self.prep_qa()
        made = []

        class HfApi:
            def __new__(cls, token=None):
                made.append(token)
                return self.api
        hub = types.ModuleType("huggingface_hub")
        hub.HfApi = HfApi
        second, ns = "hf" + "_" + "Wr1Te" * 6, {"__name__": "nb"}
        for tok in (FAKE_TOKEN, second):                               # 읽기 전용 토큰을 쓰기 토큰으로 바꾼 뒤 같은 런타임에서 다시
            with patch.dict(sys.modules, {"huggingface_hub": hub}), patch.dict(os.environ, {"HF_TOKEN": tok}), \
                    contextlib.redirect_stdout(io.StringIO()):
                exec(compile(self.cell("03_gpu_quality_gate.ipynb", "setup"), "setup", "exec"), ns)
        self.assertEqual(made, [FAKE_TOKEN, second])
        self.assertEqual(ns["_HF_STORE_TOKEN"], second)
        ns["release_lock"]()

    def test_저절로_고른_작업은_ALLOW_RERUN이어도_남이_끝냈으면_멈춘다(self):
        r = self.prep_qa()
        ns = self.ns()
        ns["FINISH"] = lambda jid: Base.finish_remote(self, r, {"qa_report.json": "{}"})
        with self.assertRaisesRegex(Exception, "이미 다른 런타임이 완료한 작업이다"):
            self.run_job(r, ("a",), RERUN, ("    JOB_ID = pick_hf_job()\n", "    JOB_ID = pick_hf_job()\n    FINISH(JOB_ID)\n"), ns=ns)
        self.assertIs(ns["EXPLICIT_JOB_ID"], False)

    def test_00은_적은_작업만_다시_돌리고_모델토큰을_작업마다_넘긴다(self):
        a, b = self.prep_qa("a.mp4"), self.prep_qa("b.mp4")
        model = "hf" + "_" + "Mm4Kd" * 6
        runner = self.cell(nbs.ALL_NOTEBOOK, "runner", ("ALLOW_RERUN = False", "ALLOW_RERUN = True"),
                           ("ONLY_JOB_IDS = []", f"ONLY_JOB_IDS = [{a['job_id']!r}, {b['job_id']!r}]"),
                           ('            exec(compile(src, f"{NOTEBOOK_FOR[wf]}#{i}", "exec"), ns)',
                            '            SEEN.append(ns.get("_HF_MODEL_TOKEN")); break'))
        ns = {**self.ns(), "SEEN": []}
        with patch.dict(os.environ, {"HF_MODEL_TOKEN": model}), contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(RuntimeError, "실패한 작업 2건"):
                exec(compile(runner, "all", "exec"), ns)
            self.assertNotIn("HF_MODEL_TOKEN", os.environ)             # GA5: 예외 블록 밖이라 실제로 돈다
        self.assertEqual(ns["SEEN"], [model, model])                  # 첫 작업이 환경에서 빼 가도 뒤 작업이 쓴다
        nb = nbs.build_notebook("03_gpu_quality_gate.ipynb")
        rerun = lambda jid: re.search(r"(?m)^ALLOW_RERUN = (\w+)", ns["job_cells"](nb, jid)[0]).group(1)
        self.assertEqual((rerun(a["job_id"]), rerun("qa_20261205_101010_abcdef12")), ("True", "False"))

    def test_00은_다른_런타임에_양보한_작업을_실패로_세지_않는다(self):
        self.prep_qa()
        runner = self.cell(nbs.ALL_NOTEBOOK, "runner", ('            exec(compile(src, f"{NOTEBOOK_FOR[wf]}#{i}", "exec"), ns)',
                                                        '            raise NotebookStop("이미 다른 런타임이 완료한 작업이다: x")'))
        ns = self.ns()
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(runner, "all", "exec"), ns)                   # 셀이 실패로 끝나지 않는다
        self.assertEqual([x["status"] for x in ns["SUMMARY"]], ["skipped"])
        self.assertIn("최신 00 노트북을 다시 열거나", runner)

    def test_partial이던_앞선_결과도_산출물없는_재실행이_지우지_않는다(self):
        r = self.prep_qa()
        base = Base.finish_remote(self, r, {"a.json": "1"}, status="partial")
        with self.assertRaisesRegex(RuntimeError, "기존 성공 결과를 보존했다"):
            self.run_job(r, (), _jid_flag(r), RERUN)
        self.assertEqual(json.loads(self.api.read(REPO_ID, f"{base}/result.json"))["status"], "partial")
        self.assertTrue(self.api.exists(REPO_ID, f"{base}/outputs/a.json"))

    def test_02_프레임은_manifest에_적힌_파일만_읽는다(self):
        job = self.dir / "job"
        folder = job / "inputs" / "frames_001"
        folder.mkdir(parents=True)
        for name in ("000001.png", "끼어든.png"):
            (folder / name).write_bytes(b"png")
        read = []
        cv2 = types.SimpleNamespace(imread=lambda f: read.append(Path(f).name) or types.SimpleNamespace(shape=(2, 2, 3)),
                                    imwrite=lambda f, img: Path(f).write_bytes(b"x"))
        ns = {"Path": Path, "cv2": cv2, "JOB": job, "WORK": self.dir / "work",
              "CUTS": {"frames_001": {"kind": "frames", "path": "inputs/frames_001", "fps": 24}},
              "MANIFEST": {"inputs": [{"staged": "inputs/frames_001/000001.png"}]}}
        exec(_def_source("safe_job_path") + "\n\n" + _def_source("prepare_cut"), ns)
        ns["prepare_cut"]("frames_001")
        self.assertEqual(read, ["000001.png"])


class 원격실행_3차(Base):
    """GD2 · CD2 · GD6 · CD1 · GD7 · CD3 · GD8."""

    def test_정리셀은_잠금부터_풀고_입력기록과_linecache까지_지운다(self):
        import linecache
        api, seen = types.SimpleNamespace(token=FAKE_TOKEN), []
        hm = types.SimpleNamespace(input_hist_raw=["tok"], input_hist_parsed=["tok"])
        linecache.cache["<ipython-input-1-abc>"] = (1, None, [FAKE_TOKEN], "<ipython-input-1-abc>")
        ns = {"HF_API": api, "HF_JOB_ID": "qa_x", "hf_abort": lambda: seen.append(api.token), "_HF_MODEL_TOKEN": FAKE_TOKEN,
              "_i": "t", "_ii": "t", "_iii": "t", "_i1": "t", "_i23": "t", "_ignore": 1, "get_ipython": lambda: types.SimpleNamespace(history_manager=hm)}
        exec(cli.HF_BURN_CELL, ns)
        self.assertEqual(seen, [FAKE_TOKEN])                           # 토큰을 지우기 전에 잠금을 풀었다
        self.assertFalse({"_i", "_ii", "_iii", "_i1", "_i23", "_HF_MODEL_TOKEN", "HF_API"} & set(ns))
        self.assertIn("_ignore", ns)
        self.assertNotIn("<ipython-input-1-abc>", linecache.cache)
        self.assertEqual((hm.input_hist_raw, hm.input_hist_parsed), ([], []))

    def test_노트북이_끝_failed면_끝코드1이고_경고를_보인다(self):
        client = FakeClient()
        real = client.execute_code

        def run(code, **kw):
            if code == cli.HF_BURN_CELL:
                return {"executionError": {"name": "NameError", "value": "x"}}
            out = real(code, **kw)
            return {"outputs": [{"text": "끝: failed | 산출물 0 개"}]} if "끝" in code else out
        client.execute_code = run
        path = self.file("job.ipynb", json.dumps(_작업노트북("print(1)", "print('끝')")))
        with patch.dict(os.environ, {"SYNK_COLAB_HF_TOKEN": FAKE_TOKEN}), \
                patch.object(cli.remote_client, "load_access_token", lambda f=None: "x"), \
                patch.object(cli.remote_client, "ColabMcpClient", lambda t: client):
            code, out, err = self.run_cli("원격", "실행", path, "--공개안전확인", "--hf토큰전달")
        self.assertEqual(code, 1, out + err)
        self.assertIn("노트북 작업 미완료(끝: failed)", out)
        self.assertIn("경고: cleanup_code_failed", out)
        usage = [json.loads(x) for x in (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").splitlines()][-1]
        self.assertEqual((usage["ok"], usage["warnings"]), (False, ["cleanup_code_failed"]))

    def test_시간이_다해_보내지_못했으면_code_sent는_거짓(self):
        client, late = FakeClient(), []
        real = client.create_session
        client.create_session = lambda runtime, timeout=None: (late.append(1), real(runtime, timeout))[1]
        out = cli.remote_client.run_remote_job(client, code="print(1)", sleep=lambda s: None, clock=lambda: 10 ** 9 if late else 0)
        self.assertEqual((out["ok"], out["code_sent"]), (False, False))
        self.assertIn("정한 시간을 넘겼다", out["error"])
        self.assertFalse([x for x in client.log if isinstance(x, tuple)])


def _작업노트북(*sources, finalize=True):
    """마지막 칸에 finalize 표시가 붙은 SYNK 작업 노트북 꼴(finalize=False면 표시 없는 일반 노트북)."""
    cells = [{"cell_type": "code", "metadata": {"tags": ["pipeline"]}, "source": src, "outputs": [], "execution_count": None}
             for src in sources]
    if finalize:
        cells[-1]["metadata"] = {"tags": ["finalize"]}
    return {"cells": cells, "metadata": {}, "nbformat": 4, "nbformat_minor": 5}


class 원격실행_4차(Base):
    """GA1 · GA14 · GA8 · GA4 · GA6 · GA3 · GA9."""

    def remote(self, path, outputs):
        """마지막 셀이 outputs[-1]을, 그 앞 셀이 차례로 앞 출력을 찍은 것처럼 돌린다."""
        client, seen = FakeClient(), []
        real = client.execute_code

        def run(code, **kw):
            out = real(code, **kw)
            if code == cli.HF_BURN_CELL:
                return out
            seen.append(code)
            return {"outputs": [{"text": outputs[min(len(seen), len(outputs)) - 1]}]}
        client.execute_code = run
        with patch.object(cli.remote_client, "load_access_token", lambda f=None: "x"), \
                patch.object(cli.remote_client, "ColabMcpClient", lambda t: client):
            return self.run_cli("원격", "실행", path, "--공개안전확인")

    def test_일반_py가_끝_failed를_찍어도_실패로_보지_않는다(self):
        path = self.file("plain.py", 'print("끝: failed")\nprint("이전 실행 기록: 끝: failed")\n')
        code, out, err = self.remote(path, ["끝: failed\n이전 실행 기록: 끝: failed\n"])
        self.assertEqual(code, 0, out + err)
        self.assertNotIn("미완료", out)

    def test_일반_노트북도_끝_failed를_실패로_보지_않는다(self):
        path = self.file("plain.ipynb", json.dumps(_작업노트북("print(1)", "print(2)", finalize=False)))
        code, out, err = self.remote(path, ["", "끝: failed"])
        self.assertEqual(code, 0, out + err)

    def test_작업노트북_마지막칸의_끝_partial과_failed는_끝코드1(self):
        path = self.file("job.ipynb", json.dumps(_작업노트북("print(1)", "print(2)")))
        for line, status in (("끝: partial(일부 단계를 건너뛰거나 실패함) | 산출물 1 개", "partial"), ("끝: failed | 산출물 0 개", "failed")):
            with self.subTest(status=status):
                code, out, err = self.remote(path, ["준비", f"드라이브 마무리\n{line}\n"])
                self.assertEqual(code, 1, out + err)
                self.assertIn(f"노트북 작업 미완료(끝: {status})", out)
        code, out, err = self.remote(path, ["끝: failed", "끝: ok | 산출물 1 개"])     # 앞 칸 출력이나 ok는 실패가 아니다
        self.assertEqual(code, 0, out + err)
        code, out, err = self.remote(path, ["", "이전 실행 기록: 끝: failed"])           # 줄 첫머리가 아니면 실패가 아니다
        self.assertEqual(code, 0, out + err)

    def test_같은_리비전을_다_받아_둔_캐시는_덮지_않고_그대로_쓴다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}"})
        a = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.assertEqual((a / hf.REV_MARK).read_text(encoding="utf-8"), self.api.heads[REPO_ID])
        mtime, n = os.stat(a / "result.json").st_mtime_ns, len(self.api.downloads)
        with patch.object(hf, "_swap_dir", side_effect=AssertionError("덮어썼다")):
            b = hf.download_job(r["job_id"], REPO_ID, api=self.api)
        self.assertEqual(a, b)
        self.assertEqual(len(self.api.downloads), n)                   # 다시 받지도 않았다
        self.assertEqual(os.stat(b / "result.json").st_mtime_ns, mtime)
        j.verify_result(b)

    def test_받는_사이_다른_받기가_같은_커밋을_채웠으면_임시폴더만_버린다(self):
        r = self.prep_qa()
        self.finish_remote(r, {"qa_report.json": "{}", "b.json": "1"})
        api, done = self.api, []
        first = {}

        def racing(repo_id, filename, **kw):
            if not done:                                               # 첫 파일을 받는 사이 다른 프로세스가 같은 커밋을 다 받았다
                done.append(1)
                first["job"] = hf.download_job(r["job_id"], REPO_ID, api=types.SimpleNamespace(
                    dataset_info=api.dataset_info, list_repo_files=api.list_repo_files,
                    hf_hub_download=lambda *a, **k: FakeHfApi.hf_hub_download(api, *a, **k)))
                marker = first["job"] / "result.json"
                first["mtime"] = os.stat(marker).st_mtime_ns
            if filename.endswith("b.json"):
                raise RuntimeError("망이 끊겼다")
            return FakeHfApi.hf_hub_download(api, repo_id, filename, **kw)
        with patch.object(api, "hf_hub_download", racing):
            job = hf.download_job(r["job_id"], REPO_ID, api=api)      # 끊겼지만 이미 완성된 같은 커밋이 있어 그대로 돌려준다
        self.assertEqual(job, first["job"])
        self.assertEqual(os.stat(job / "result.json").st_mtime_ns, first["mtime"])
        j.verify_result(job)
        self.assertFalse(list((hf.hf_cache_root() / hf._repo_dir_name(REPO_ID)).glob(".tmp_*")))

    def test_safe_under는_리비전_위_어느_폴더든_정션이면_막는다(self):
        root = self.dir / "cache"
        repo = root / "r_12345678"
        target = repo / "0123456789ab" / "qa" / "qa_20261101_101010_abcdef10"
        target.mkdir(parents=True)
        self.assertTrue(hf._safe_under(root, target))
        self.assertFalse(hf._safe_under(root, root))
        self.assertFalse(hf._safe_under(root, self.dir / "elsewhere"))
        outside = self.dir / "outside"
        (outside / "qa" / "qa_20261101_101010_abcdef10").mkdir(parents=True)
        shutil.rmtree(repo / "0123456789ab")
        _link(outside, repo / "0123456789ab", self)                   # 리비전 자리를 바깥 정션으로 바꿔치기
        self.assertFalse(hf._safe_under(root, target))
        self.assertFalse(hf._safe_under(root, repo / "0123456789ab" / "qa"))
        self.assertFalse(hf._safe_under(self.dir / "SYNK_금고", self.dir / "SYNK_금고" / "x"))      # 보호 폴더

    def test_sweep_stale은_tmp_안의_정션을_따라가지_않고_정션너머를_지우지_않는다(self):
        root = hf.hf_cache_root()
        repo = root / hf._repo_dir_name(REPO_ID)
        dead = repo / ".tmp_dead"
        dead.mkdir(parents=True)
        outside = self.dir / "outside"
        outside.mkdir()
        (outside / "fresh.bin").write_bytes(b"x")                     # 정션 너머의 새 파일: 따라가면 '받는 중'으로 잘못 본다
        _link(outside, dead / "link", self)
        past = time.time() - 7200
        os.utime(dead, (past, past))
        self.assertLess(hf._newest_mtime(dead), time.time() - 3600)    # 정션 안의 시각은 재지 않는다
        hf._sweep_stale(root)
        self.assertFalse(dead.exists())
        self.assertTrue((outside / "fresh.bin").is_file())             # 정션 너머는 그대로

    def test_빈_리비전_부모는_한_시간이_지난_것만_치운다(self):
        root = hf.hf_cache_root()
        repo = root / hf._repo_dir_name(REPO_ID)
        fresh, old = repo / "aaaaaaaaaaaa" / "qa", repo / "bbbbbbbbbbbb" / "qa"
        for d in (fresh, old):
            d.mkdir(parents=True)
        past = time.time() - 7200
        for d in (old, old.parent):
            os.utime(d, (past, past))
        hf.prune_cache(root)
        self.assertTrue(fresh.is_dir())                                # 다른 받기가 방금 만든 부모는 남긴다
        self.assertFalse(old.exists())
        self.assertTrue(old.parent.exists())                           # 종류 폴더를 지워 시각이 새로 바뀐 리비전 폴더는 다음에
        hf.prune_cache(root, now=time.time() + 7200)
        self.assertFalse(old.parent.exists())

    def test_create_commit이_없으면_파일마다_앞_커밋에_이어_올리고_412면_다시_맞춘다(self):
        self.api.add_repo(REPO_ID)
        api, real_up, raced = self.api, self.api.upload_file, []

        def upload(*a, **k):
            if not raced:                                              # 첫 파일을 올리는 사이 남이 커밋한다
                raced.append(1)
                api.write(REPO_ID, "other.txt", "x")
            return real_up(*a, **k)
        names = [nbs.ALL_NOTEBOOK, *nbs.NOTEBOOKS]
        with patch.object(api, "create_commit", None), patch.object(api, "upload_file", upload):
            sent = hf.upload_notebooks([nbs.OUT_DIR / nbs.ALL_NOTEBOOK], REPO_ID, api=api)
        self.assertEqual(sorted(sent), sorted(names))
        files = [x for x in api.commits if x["kind"] == "file"]
        self.assertTrue(all(x["parent_commit"] for x in files))        # 매 파일에 parent_commit을 걸었다
        self.assertEqual(len(files), len(names))                       # 412로 멈춘 첫 시도는 아무것도 올리지 않았다
        for n in names:
            self.assertTrue(api.exists(REPO_ID, f"notebooks/{n}"))


if __name__ == "__main__":
    unittest.main()
