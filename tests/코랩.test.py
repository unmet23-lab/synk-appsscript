"""tools/코랩.py: 안전 가드, 구독 읽기, GPU 고르기, 준비와 회수, 익명화, 원격 정리, 노트북을 망과 GPU 없이 시험한다.
python -X utf8 tests/코랩.test.py"""
import ast
import contextlib
import datetime as dt
import importlib.util
import io
import json
import math
import os
import pickle
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("코랩", REPO / "tools" / "코랩.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
from colab import build_notebooks as nbs, common as c, job_specs as j, remote_client as rc  # noqa: E402

try:
    import numpy as np
except ImportError:
    np = None
try:
    import cv2
except ImportError:
    cv2 = None

# 저장소 검사에 진짜 열쇠로 보이지 않게 조각을 이어 만든 가짜 값
FAKE = {"sk": "sk-" + "a1B2" * 6, "aiza": "AI" + "za" + "Q9w8" * 8, "hf": "hf" + "_" + "Zx12" * 6, "gh": "gh" + "p_" + "Kk34" * 8,
        "mail": "hong.gil" + "@" + "example.com", "phone": "010-" + "1234-5678", "phone2": "+82 10 " + "9876 5432",
        "win": "C:" + r"\Users\someone\secret plan\a.txt", "home": "/ho" + "me/someone/x", "rrn": "900101-" + "1234567"}
PAID = {"ok": True, "currentBalance": 2000.0, "eligibleGpus": ["T4", "L4", "A100", "H100", "G4"], "ineligibleGpus": [], "paidUnlocked": True}
FREE = {"ok": True, "currentBalance": 0.0, "eligibleGpus": ["T4"], "ineligibleGpus": ["H100", "G4", "A100", "L4"], "paidUnlocked": False}


def pure(name):
    """노트북에서 계산만 하는 셀을 실제로 돌려 함수를 꺼낸다."""
    ns = {"json": json, "math": math, "re": re, "os": os}
    import hashlib
    ns["hashlib"] = hashlib
    for cell in nbs.build_notebook(name)["cells"]:
        if cell["metadata"]["tags"] == ["pure"]:
            exec(compile("".join(cell["source"]), name, "exec"), ns)
    return ns


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(os.path.realpath(self.temp.name))
        self.drive = self.dir / "drive" / "SYNK_Colab"
        self.drive.parent.mkdir()
        self.src = self.dir / "src"
        self.src.mkdir()
        self.env = patch.dict(os.environ, {"SYNK_COLAB_STATE": str(self.dir / "state"), "SYNK_COLAB_DRIVE_ROOT": str(self.drive)})
        self.env.start()
        for k in ("SYNK_COLAB_ACCESS_TOKEN", "SYNK_COLAB_MCP_URL"):
            os.environ.pop(k, None)

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def file(self, name, data=b"data"):
        p = self.src / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
        return p

    def wav(self, name="corner.wav", seconds=1.0, rate=48000):
        p = self.src / name
        with wave.open(str(p), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(b"\1\0\1\0" * int(seconds * rate))
        return p

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cli.main([str(a) for a in argv])
        return code, out.getvalue(), err.getvalue()

    def assert_no_path(self, value):
        """원본 폴더 경로가 역슬래시, 이스케이프, 빗금 어느 꼴로도 남지 않았는지 본다."""
        blob = json.dumps(value, ensure_ascii=False)
        raw = str(self.src)
        for form in (raw, raw.replace("\\", "\\\\"), raw.replace("\\", "/")):
            self.assertNotIn(form.casefold(), blob.casefold())

    def jobs(self):
        return list(self.drive.glob("jobs/*/*"))


class 경로가드(Base):
    def test_금지이름(self):
        for name in ("학생명단.txt", "고객.mp4", "Student_list.csv", "my_client.mp4", "CUSTOMER.mp4", ".env", "credentials.json", "id_rsa",
                     "a.pem", "b.key", "token.txt", "secret.txt", "여권사본.png", "주민등록.png", "신분증.jpg", "열쇠.txt", "비밀키.txt", "개인정보.txt"):
            with self.subTest(name), self.assertRaises(c.SafetyError) as e:
                c.assert_safe_input_path(self.file(name))
            self.assertEqual(e.exception.exit_code, 2)

    def test_금지폴더(self):
        for folder in ("SYNK_보안", "SYNK_금고", "SYNK_복원", "SYNK_서버백업_라디오", "학생자료", "private_client"):
            with self.subTest(folder), self.assertRaises(c.SafetyError):
                c.assert_safe_input_path(self.file(f"{folder}/a.mp4"))

    def test_풀어쓴한글과_안보이는글자(self):
        import unicodedata
        for name in (unicodedata.normalize("NFD", "학생.mp4"), "학\u200b생.mp4", "ｓtudent.mp4"):
            with self.subTest(ascii(name)):
                self.assertIsNotNone(c.forbidden_hit(Path("x") / name))

    def test_상위경로(self):
        self.file("a.mp4")
        (self.src / "sub").mkdir()
        raw = f"{self.src}/sub/../a.mp4"
        self.assertTrue(os.path.exists(raw))             # 「없는 경로」가 아니라 「..」 때문에 막혀야 한다
        with self.assertRaisesRegex(c.SafetyError, r"상위 경로\(\.\.\)"):
            c.assert_safe_input_path(raw)

    def test_없는경로와_빈경로(self):
        for p in (self.src / "none.mp4", "", "  ", "a\0b"):
            with self.assertRaises(c.SafetyError):
                c.assert_safe_input_path(p)

    def test_폴더속_금지파일(self):
        self.file("frames/1.png")
        self.file("frames/deep/고객.png")
        with self.assertRaises(c.SafetyError):
            c.assert_safe_input_path(self.src / "frames")

    def test_링크와_정션(self):
        self.file("real/a.mp4")
        link = self.src / "link"
        if os.name == "nt":
            r = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.src / "real")], capture_output=True)
            if r.returncode:
                self.skipTest("정션을 못 만듦")
        else:
            link.symlink_to(self.src / "real")
        try:
            for p in (link, link / "a.mp4", self.src):
                with self.subTest(str(p)), self.assertRaises(c.SafetyError):
                    c.assert_safe_input_path(p)
        finally:
            os.rmdir(link) if os.name == "nt" else link.unlink()

    def test_허용폴더밖(self):
        with self.assertRaises(c.SafetyError):
            c.assert_safe_input_path(self.file("a.mp4"), base=self.dir / "drive")

    def test_확인표시없으면_막음(self):
        with self.assertRaises(c.SafetyError):
            c.validate_public_safety([self.file("a.mp4")], False)

    def test_글속_비밀값(self):
        for k, v in FAKE.items():
            with self.subTest(k), self.assertRaises(c.SafetyError) as e:
                c.validate_public_safety([self.file("brief.md", f"내용 {v} 끝")], True)
            self.assertNotIn(v, str(e.exception))
        c.validate_public_safety([self.file("ok.md", "2026년 12월 4일 예산 3,500억 원 1766700000000")], True)

    def test_드라이브_쓰기경계(self):
        c.ensure_drive_layout()
        self.assertEqual(sorted(p.name for p in self.drive.iterdir()), sorted(c.DRIVE_SUBDIRS))
        for p in (self.drive / "other/x", self.drive.parent / "SYNK_원본창고/x", self.drive / "jobs/SYNK_금고/x", self.drive / "jobs/../../x", self.drive):
            with self.subTest(str(p)), self.assertRaises(c.SafetyError):
                c.assert_drive_write_path(p)

    def test_보호폴더를_루트로_못씀(self):
        for name in ("SYNK_원본창고", "SYNK_서버백업_조사/SYNK_Colab"):
            with patch.dict(os.environ, {"SYNK_COLAB_DRIVE_ROOT": str(self.dir / name)}), self.assertRaises(c.SafetyError):
                c.drive_root()

    def test_드라이브앱_꺼짐(self):
        with patch.dict(os.environ, {"SYNK_COLAB_DRIVE_ROOT": str(self.dir / "no" / "SYNK_Colab")}), self.assertRaises(c.ColabError):
            c.ensure_drive_layout()
        self.assertFalse((self.dir / "no").exists())


class 구독읽기(Base):
    RAW = ')]}\'\n[0, null, null, ["T4"], ["H100", "G4", "A100", "L4"], null]'

    def test_무료배열(self):
        r = c.parse_ccu_info(self.RAW)
        self.assertTrue(r["ok"])
        self.assertFalse(r["paidUnlocked"])
        self.assertEqual(r["ineligibleGpus"], ["H100", "G4", "A100", "L4"])
        self.assertEqual(c.parse_ccu_info(self.RAW.encode()), r)

    def test_유료판정(self):
        for raw in ({"currentBalance": 2000, "eligibleGpus": ["T4", "L4", "A100", "H100"], "ineligibleGpus": []}, {"currentBalance": 1, "eligibleGpus": ["T4"]},
                    {"currentBalance": 0, "eligibleGpus": ["T4", "l4"]}, ')]}\'\n[0,null,null,["T4","G4"],[]]', '[12.5,null,null,["T4"],[]]'):
            with self.subTest(raw=raw):
                self.assertTrue(c.parse_ccu_info(raw)["paidUnlocked"])

    def test_깨진응답은_유료아님(self):
        for raw in ("", "  ", ")]}'", "<html>A100</html>", "[", "[5]", "{}", "null", "true", "5", [5, None, None, "A100", []], [True, 0, 0, ["A100"], []], [None, 0, 0, ["A100"], []],
                    {"currentBalance": "2000"}, {"currentBalance": -1}, '{"currentBalance": NaN}', '{"currentBalance": Infinity}', {"eligibleGpus": "A100"},
                    {"eligibleGpus": [1]}, b"\xff\xfe", None, 3, "[" * 100000):
            r = c.parse_ccu_info(raw)
            self.assertFalse(r["ok"])
            self.assertFalse(r["paidUnlocked"])
            self.assertFalse(c.check_paid_unlocked(r))

    def test_저장본(self):
        self.assertFalse(c.load_ccu_snapshot()["paidUnlocked"])
        c.save_ccu_snapshot(c.parse_ccu_info({"currentBalance": 5, "eligibleGpus": ["T4", "A100"]}))
        self.assertTrue(c.load_ccu_snapshot()["paidUnlocked"])
        path = c.state_dir() / "ccu_snapshot.json"
        d = json.loads(path.read_text(encoding="utf-8"))
        d["at"] = (dt.datetime.now(c.KST) - dt.timedelta(days=2)).isoformat()
        path.write_text(json.dumps(d), encoding="utf-8")
        self.assertFalse(c.load_ccu_snapshot()["paidUnlocked"])
        path.write_text("{깨짐", encoding="utf-8")
        self.assertFalse(c.load_ccu_snapshot()["paidUnlocked"])

    def test_열렸나_끝코드(self):
        self.assertEqual(self.run_cli("열렸나", "--응답", self.RAW)[0], 2)
        self.assertEqual(self.run_cli("열렸나", "--응답", '{"currentBalance": 9}')[0], 0)
        self.assertEqual(self.run_cli("열렸나", "--응답", "깨짐")[0], 1)
        self.assertEqual(self.run_cli("열렸나")[0], 0)      # 깨진 답이 좋은 저장본을 덮지 않는다


class GPU고르기(Base):
    def test_무료에서_업스케일_미룸(self):
        p = c.resolve_gpu_plan("auto", FREE, j.POST_STEPS)
        self.assertEqual((p["gpu"], p["active_steps"]), ("T4", ["mask", "color_grade", "rife_blur"]))
        self.assertEqual(p["deferred_steps"], [{"step": "upscale_seedvr2", "reason": "requires_paid_gpu"}])

    def test_유료에서_A100(self):
        p = c.resolve_gpu_plan("auto", PAID, j.POST_STEPS)
        self.assertEqual((p["gpu"], p["deferred_steps"]), ("A100", []))
        self.assertEqual(c.resolve_gpu_plan("auto", PAID, ["finetune_prepare", "finetune_unsloth"])["gpu"], "T4")      # 4B는 T4로 된다
        self.assertEqual(c.resolve_gpu_plan("a100", PAID, ["finetune_prepare", "finetune_unsloth"])["gpu"], "A100")
        for model in ("8b", "14b"):
            self.assertEqual(c.resolve_gpu_plan("auto", PAID, ["finetune_prepare", f"finetune_unsloth_{model}"])["gpu"], "A100")
        self.assertEqual(c.resolve_gpu_plan("auto", PAID, ["mask"])["gpu"], "T4")

    def test_닫힘이면_로컬(self):
        for gpu in ("a100", "h100", "g4", "l4"):
            p = c.resolve_gpu_plan(gpu, FREE, ["mask"])
            self.assertEqual((p["status"], p["exit_code"], p["gpu"]), ("FALLBACK_LOCAL", 2, None))

    def test_잔액과_자격(self):
        self.assertEqual(c.resolve_gpu_plan("a100", {**PAID, "currentBalance": 1.0}, ["upscale_seedvr2"])["reason"], "insufficient_balance")
        self.assertEqual(c.resolve_gpu_plan("a100", PAID, ["mask"], estimated_ccu=3000)["status"], "FALLBACK_LOCAL")
        self.assertEqual(c.resolve_gpu_plan("h100", {**PAID, "eligibleGpus": ["T4", "A100"]}, ["mask"])["reason"], "gpu_not_eligible")
        self.assertEqual(c.resolve_gpu_plan("a100", {**PAID, "currentBalance": 0.0}, ["mask"])["reason"], "insufficient_balance")

    def test_잔액모자라면_auto는_T4(self):
        p = c.resolve_gpu_plan("auto", {**PAID, "currentBalance": 1.0}, j.POST_STEPS)
        self.assertEqual((p["gpu"], len(p["deferred_steps"])), ("T4", 1))

    def test_T4와_L4는_업스케일_못함(self):
        for gpu in ("t4", "l4"):
            self.assertEqual(c.resolve_gpu_plan(gpu, PAID, ["upscale_seedvr2"])["active_steps"], [])

    def test_거짓으로_열린_표시(self):
        self.assertEqual(c.resolve_gpu_plan("a100", {"ok": True, "paidUnlocked": True, "currentBalance": 0, "eligibleGpus": ["T4"]}, ["mask"])["status"], "FALLBACK_LOCAL")
        for ccu in (None, {}, {"paidUnlocked": "true"}):
            self.assertEqual(c.resolve_gpu_plan("a100", ccu, ["mask"])["exit_code"], 2)

    def test_모르는값(self):
        with self.assertRaises(c.ColabError):
            c.resolve_gpu_plan("v100", PAID, [])
        with self.assertRaises(c.ColabError):
            c.resolve_gpu_plan("auto", PAID, ["없는단계"])


class 준비(Base):
    def test_라디오(self):
        r = j.prepare_radio([self.wav("일부.wav", 1), self.wav("이부.wav", 2)], self.file("브리프.md", "예산 3,500억 원"),
                            self.file("용어.json", '{"오퍼스": ["오푸스"]}'), confirmed=True, ccu=FREE)
        m = r["manifest"]
        corners = m["options"]["chapters"]["corners"]
        self.assertEqual([x["id"] for x in corners], ["corner_01", "corner_02"])
        self.assertEqual((corners[0]["jingleStartSample"], corners[0]["audioStartSample"]), (None, 0))
        self.assertEqual((corners[1]["jingleStartSample"], corners[1]["audioStartSample"]), (48000, 48000 + 86400))
        self.assertEqual(m["options"]["chapters"]["totalSamples"], 48000 * 3 + 86400)
        for rec in m["inputs"]:
            self.assertTrue(rec["staged"].isascii())
            self.assertEqual(c.sha256_file(Path(r["job_dir"]) / rec["staged"]), rec["sha256"])
        self.assertIn("일부.wav", [x["original_name"] for x in m["inputs"]])
        self.assert_no_path(m)
        with self.assertRaises(AssertionError):          # 검사 자체가 유출을 잡는지 본다
            self.assert_no_path({"x": str(self.src / "a.wav")})
        with self.assertRaises(AssertionError):
            self.assert_no_path({"x": (self.src / "a.wav").as_posix()})
        self.assertTrue(Path(r["notebook"]).exists())

    def test_챕터(self):
        w = [self.wav("a.wav"), self.wav("b.wav")]
        ok = self.file("ch.json", json.dumps({"corners": [{"audioStartSample": 10}, {"audioStartSample": 200000, "jingleStartSample": 100000}]}))
        r = j.prepare_radio(w, chapters=ok, confirmed=True, ccu=FREE)
        self.assertEqual(r["manifest"]["options"]["chapters"]["corners"][1]["audioStartSample"], 200000)
        for bad in ([{"audioStartSample": 0}], [{"audioStartSample": 0}, {"audioStartSample": 5}], [{"audioStartSample": 0}, {}], "x"):
            with self.subTest(bad=bad), self.assertRaises(c.ColabError):
                j.prepare_radio(w, chapters=self.file("bad.json", json.dumps({"corners": bad})), confirmed=True, ccu=FREE)

    def test_라디오_잘못된_입력(self):
        for kw in ({"language": "../ko"}, {"scripts": [self.file("a.txt", "글"), self.file("b.txt", "글")]}, {"scripts": [self.file("e.txt", " ")]}):
            with self.subTest(kw=kw), self.assertRaises(c.ColabError):
                j.prepare_radio([self.wav()], confirmed=True, ccu=FREE, **kw)
        with self.assertRaises(c.ColabError):
            j.prepare_radio([self.file("x.wav", b"not wav")], confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])

    def test_후반공방(self):
        self.file("프레임/나.png", b"2")
        self.file("프레임/가.png", b"1")
        r = j.prepare_post([self.file("컷 하나.mp4"), self.src / "프레임"], confirmed=True, ccu=FREE)
        o = r["manifest"]["options"]
        self.assertEqual([x["cut"] for x in o["cuts"]], ["input_001", "frames_002"])
        self.assertEqual((Path(r["job_dir"]) / "inputs/frames_002/000001.png").read_bytes(), b"1")
        self.assertEqual(r["gpu_plan"]["deferred_steps"][0]["step"], "upscale_seedvr2")

    def test_후반공방_인자(self):
        v = self.file("a.mp4")
        self.assertEqual(j.prepare_post([v], ["color_grade"], confirmed=True, ccu=FREE)["manifest"]["options"]["steps"], ["mask", "color_grade"])
        for kw in ({"steps": ["x"]}, {"steps": []}, {"target": "dog"}, {"interpolation": "120fps"}, {"exposure": 9}, {"exposure": float("nan")}, {"prompt": FAKE["sk"]}):
            with self.subTest(kw=kw), self.assertRaises(c.ColabError):
                j.prepare_post([v], confirmed=True, ccu=FREE, **kw)

    def test_유료요청_닫힘이면_작업을_안만듦(self):
        r = j.prepare_post([self.file("a.mp4")], gpu="a100", confirmed=True, ccu=FREE)
        self.assertEqual((r["ok"], r["exit_code"], self.jobs()), (False, 2, []))

    def test_자동검수(self):
        self.file("얼굴/a.png")
        r = j.prepare_qa([self.file("후보.mp4"), self.file("후보2.mp4")], self.src / "얼굴", self.file("대본.txt", "안녕"), "5.87,3.9", "노래", confirmed=True, ccu=FREE)
        o = r["manifest"]["options"]
        self.assertEqual((o["cuts"], o["kind"], len(o["videos"]), len(o["face_refs"])), ([3.9, 5.87], "노래", 2, 1))
        for bad in ("a,b", "-1", "nan", "inf"):
            with self.subTest(bad), self.assertRaises(c.ColabError):
                j.parse_cuts(bad)

    def test_CLI_가드_끝코드(self):
        v = self.file("a.mp4")
        self.assertEqual(self.run_cli("준비", "후반공방", v)[0], 2)
        self.assertEqual(self.run_cli("준비", "후반공방", self.file("학생.mp4"), "--공개안전확인")[0], 2)
        self.assertEqual(self.run_cli("준비", "자동검수", self.src / "none.mp4", "--공개안전확인")[0], 2)
        self.assertEqual(self.run_cli("준비", "후반공방", v, "--공개안전확인", "--gpu", "a100")[0], 2)
        self.assertEqual(self.jobs(), [])
        code, out, _ = self.run_cli("준비", "후반공방", v, "--공개안전확인", "--json")
        self.assertEqual((code, json.loads(out)["ok"]), (0, True))
        self.assertEqual(self.run_cli("준비", "없는일")[0], 1)

    def test_복사실패면_작업폴더_치움(self):
        with patch.object(c, "atomic_copy", side_effect=OSError("디스크")), self.assertRaises(OSError):
            j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])

    def test_상태와_사용기록(self):
        j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.assertEqual(self.run_cli("상태", "--json")[0], 0)
        lines = (c.state_dir() / "사용기록.jsonl").read_bytes().splitlines()
        self.assertEqual(json.loads(lines[0])["kind"], "준비")
        self.assertFalse([p for p in c.state_dir().iterdir() if p.suffix in (".tmp", ".lock")])


class 회수(Base):
    def setUp(self):
        Base.setUp(self)
        r = j.prepare_qa([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.job, self.id, self.dst = Path(r["job_dir"]), r["job_id"], self.dir / "받기"

    def result(self, files=None, outputs=None, **kw):
        files = {"qa_report.json": b"{}", "sub/한글.words.json": b"w"} if files is None else files
        outs = []
        for rel, data in files.items():
            p = self.job / "outputs" / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            outs.append({"path": f"outputs/{rel}", "sha256": c.sha256_bytes(data), "size": len(data)})
        value = {"schema": 1, "workflow": "qa", "job_id": self.id, "manifest_sha256": c.sha256_file(self.job / "manifest.json"),
                 "status": "completed", "gpu": {"name": "T4"}, "elapsed_sec": 1, "steps": [], "outputs": outs if outputs is None else outputs, **kw}
        c.atomic_write_json(self.job / "result.json", value)

    def rec(self, *extra):
        return self.run_cli("회수", self.id, "--받을곳", self.dst, *extra)

    def test_왕복(self):
        self.result()
        code, out, _ = self.rec("--json")
        self.assertEqual((code, json.loads(out)["files"]), (0, 2))
        self.assertEqual((self.dst / "sub/한글.words.json").read_bytes(), b"w")
        self.assertFalse([p for p in self.dst.rglob("*") if p.suffix in (".tmp", ".bak")])
        self.assertIn("회수", (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8"))

    def test_네작업_왕복(self):
        """결과 기록을 시험이 흉내 내지 않고, 네 노트북의 준비 셀과 마감 셀을 실제로 돌려 만든다."""
        (self.job / "result.json").unlink(missing_ok=True)
        rs = [(j.prepare_radio([self.wav()], confirmed=True, ccu=FREE), ["transcript_merged.json", "subtitles-ko.srt", "waveform.json"]),
              (j.prepare_post([self.file("b.mp4")], confirmed=True, ccu=FREE), ["input_001_mask.mp4", "mask_metrics.json", "before_after.jpg"]),
              (j.prepare_qa([self.file("c.mp4")], confirmed=True, ccu=FREE), ["qa_report.json", "lip_strip.jpg", "한글 편.words.json"]),
              (j.prepare_pattern(repo=가짜저장소(self.dir / "repo"), ccu=FREE), ["insights.json", "insights_report.md", "lora/adapter.bin"])]
        for i, (r, names) in enumerate(rs):
            job = Path(r["job_dir"])
            res = 노트북준비마감(self, r, names)
            self.assertEqual((res["workflow"], res["job_id"], res["status"]), (r["manifest"]["workflow"], r["job_id"], "completed"))
            self.assertFalse(list(job.glob(".running.lock*")))
            got = j.recover(r["job_id"], self.dir / f"d{i}")
            self.assertEqual(sorted(got["copied"]), sorted(names))
            for n in names:
                self.assertEqual((self.dir / f"d{i}" / n).read_bytes(), f"{n} 내용".encode())
            res["manifest_sha256"] = "0" * 64            # 노트북이 잘못된 해시를 적으면 회수가 막혀야 한다
            c.atomic_write_json(job / "result.json", res)
            with self.assertRaisesRegex(c.ColabError, "manifest"):
                j.recover(r["job_id"], self.dir / f"e{i}")

    def test_검증만(self):
        self.result()
        self.assertEqual(self.rec("--검증만")[0], 0)
        self.assertFalse(self.dst.exists())
        (self.job / "outputs/qa_report.json").write_bytes(b"broken")
        self.assertEqual(self.rec("--검증만")[0], 1)
        self.assertFalse(self.dst.exists())

    def test_해시다름과_누락(self):
        self.result()
        (self.job / "outputs/qa_report.json").write_bytes(b"[]")
        self.assertEqual(self.rec()[0], 1)
        (self.job / "outputs/qa_report.json").unlink()
        self.assertEqual(self.rec()[0], 1)
        self.assertFalse(self.dst.exists())

    def test_경로탈출(self):
        good = {"path": "outputs/a", "sha256": "0" * 64}
        for p in ("../a", "outputs/../../a", "/etc/x", r"C:\x", "C:x", r"outputs\..\..\x", r"\\srv\x", "outputs/a:ads", "outputs/CON", "outputs//a", "outputs/a.", "manifest.json", "", None, 3):
            with self.subTest(p=p):
                self.result(files={}, outputs=[good, {"path": p, "sha256": "0" * 64}])
                self.assertEqual(self.rec()[0], 2)
        self.result(files={}, outputs=[good, {**good, "path": "outputs/A"}])
        self.assertEqual(self.rec()[0], 2)

    def test_산출물_링크(self):
        out = self.job / "outputs"
        outside = self.file("밖/x.json", b"x").parent
        out.mkdir()
        if os.name == "nt":
            if subprocess.run(["cmd", "/c", "mklink", "/J", str(out / "l"), str(outside)], capture_output=True).returncode:
                self.skipTest("정션을 못 만듦")
        else:
            (out / "l").symlink_to(outside)
        self.result(files={}, outputs=[{"path": "outputs/l/x.json", "sha256": c.sha256_bytes(b"x")}])
        self.assertEqual(self.rec()[0], 2)
        os.rmdir(out / "l") if os.name == "nt" else (out / "l").unlink()

    def test_덮어쓰기(self):
        self.result()
        self.dst.mkdir()
        (self.dst / "qa_report.json").write_bytes(b"old")
        self.assertEqual(self.rec()[0], 1)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"old")
        self.assertFalse((self.dst / "sub").exists())
        self.assertEqual(self.rec("--덮어쓰기")[0], 0)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"{}")

    def test_중간실패면_되돌림(self):
        self.result()
        self.dst.mkdir()
        (self.dst / "qa_report.json").write_bytes(b"old")
        with patch.object(c, "append_usage", side_effect=OSError("x")):
            self.assertEqual(self.rec("--덮어쓰기")[0], 1)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"old")
        self.assertEqual([p.name for p in self.dst.rglob("*") if p.is_file()], ["qa_report.json"])

    def test_남의결과와_실패작업(self):
        for kw in ({"job_id": "qa_x"}, {"workflow": "radio"}, {"manifest_sha256": "0" * 64}, {"status": "failed"}, {"outputs": []}, {"outputs": None}):
            with self.subTest(kw=kw):
                self.result()
                d = json.loads((self.job / "result.json").read_text(encoding="utf-8"))
                d.update(kw)
                c.atomic_write_json(self.job / "result.json", d)
                self.assertEqual(self.rec()[0], 1)

    def test_안끝남과_보호폴더(self):
        self.assertEqual(self.rec()[0], 1)
        self.result()
        self.assertEqual(self.run_cli("회수", self.id)[0], 1)
        self.assertEqual(self.run_cli("회수", self.id, "--받을곳", self.dir / "SYNK_원본창고")[0], 2)
        self.assertEqual(self.run_cli("회수", self.id, "--받을곳", f"{self.dir}/a/../b")[0], 2)


def 가짜저장소(root, extra=""):
    perf, style = root / "docs/_ops/게시성과.jsonl", root / "docs/마케팅/제작양식"
    perf.parent.mkdir(parents=True)
    style.mkdir(parents=True)
    now = dt.datetime.now(dt.timezone.utc)
    rows = []
    for i in range(14):
        for point, views in (("24h", 10), ("7d", 100 + i)):
            rows.append({"at": now.isoformat(), "kind": "판정", "post": f"youtube:비밀아이디{i}", "point": point, "url": "https://example.com/x", "account": "acct", "brand": "LAB",
                         "folder": f"LAB_주제{i}{extra}_20261101", "platform": "youtube", "format": "youtube-shorts", "role": "유입", "publishedAt": (now - dt.timedelta(days=8)).isoformat(),
                         "metrics": {"views": views, "averageWatchSeconds": 10, "averageViewPct": 50, "이름": "홍길동"}, "multiple": {"value": 1.2}, "verdict": "보통", "hook": f"훅 {extra}"})
    rows.append({"kind": "화면", "post": "youtube:비밀아이디0", "point": "7d", "metrics": {"stayedToWatchPct": 33.3}})
    rows.append({**rows[0], "post": "youtube:옛날", "publishedAt": "2020-01-01T00:00:00Z", "folder": "LAB_옛날편"})
    perf.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n깨진 줄\n", encoding="utf-8")
    (style / "흠갈래.json").write_text(json.dumps({"묶음": {"G04": "굳음"}, "줄": [{"번호": 26, "묶음": "G04", "판단": f"말 {extra}"}]}, ensure_ascii=False), encoding="utf-8")
    (style / "슬롭점검_모음.json").write_text(json.dumps({"지적": [{"id": "C1", "갈래": "사람", "매체": "영상", "자리": "얼굴", "질문": f"김철수님 얼굴이 굳었나? {extra}", "말씀": "원문말씀", "출처": "세션이름", "점검표행": 26, "묶음": "G04"}],
                                                        "통과": [{"갈래": "사람", "질문": "자연스러우면 통과", "묶음": "G04"}]}, ensure_ascii=False), encoding="utf-8")
    return root


def 노트북준비마감(case, r, names):
    """노트북의 준비, 설치, 마감 셀을 그대로 돌리고 가운데 작업만 파일 몇 개 쓰기로 바꾼다."""
    ns = {"__name__": "nb"}
    nb = nbs.build_notebook(c.WORKFLOWS[c.SLUG_TO_WORKFLOW[r["manifest"]["workflow"]]]["notebook"])
    with 모델없음(case), contextlib.redirect_stdout(io.StringIO()):
        for cell in nb["cells"]:
            tag = cell["metadata"]["tags"][0]
            if tag == "finalize":
                def work():
                    for n in names:
                        p = ns["OUT"] / n
                        p.parent.mkdir(parents=True, exist_ok=True)
                        p.write_bytes(f"{n} 내용".encode())
                ns["run_step"]("work", work)
            if tag in ("setup", "deps", "finalize"):
                src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, case.drive.as_posix()).replace('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"')
                exec(compile(src, tag, "exec"), ns)
    return json.loads((Path(r["job_dir"]) / "result.json").read_text(encoding="utf-8"))


def 모델없음(case, **있음):
    """큰 모델 묶음이 없는 척한다. 있음으로 준 것은 가짜 모듈로 바꾼다."""
    saved = {k: os.environ.get(k) for k in ("HF_HOME", "TORCH_HOME", "INSIGHTFACE_HOME", "HF_HUB_DISABLE_SYMLINKS_WARNING")}
    case.addCleanup(lambda: [os.environ.__setitem__(k, v) if v is not None else os.environ.pop(k, None) for k, v in saved.items()])
    blocked = dict.fromkeys(("torch", "faster_whisper", "sentence_transformers", "pyannote", "insightface", "mediapipe", "qwen_asr", "unsloth", "google.colab", "librosa"))
    return patch.dict(sys.modules, {**blocked, **있음})


class 익명화(Base):
    def test_민감정보_0바이트(self):
        extra = " ".join(FAKE.values())
        repo = 가짜저장소(self.dir / "repo", extra)
        card = self.file("cards.json", json.dumps([{"section": "info", "title": f"제목 {extra}", "summary": f"요약 @someone_id {extra}", "organizer": "박영희", "debate": {"motion": extra}}], ensure_ascii=False))
        r = j.export_sanitized_analytics_dataset(repo, [card], 90, self.dir / "out", mode="finetune_prepare")
        blob = b"".join(p.read_bytes() for p in (self.dir / "out").iterdir())
        for secret in (*FAKE.values(), "hong.gil", "1234-5678", "someone", "김철수", "홍길동", "박영희", "원문말씀", "세션이름", "비밀아이디", "acct", "https://"):
            self.assertNotIn(secret.encode("utf-8"), blob, secret)
            self.assertNotIn(json.dumps(secret)[1:-1].encode(), blob, secret)
        self.assertEqual(c.find_sensitive(blob.decode("utf-8")), {})
        self.assertEqual(r["report"]["remaining_sensitive"], 0)
        self.assertGreater(r["report"]["masked"]["email"], 0)

    def test_필요한_지표는_남음(self):
        r = j.export_sanitized_analytics_dataset(가짜저장소(self.dir / "repo"), days=90)
        posts = [x for x in r["records"] if x["type"] == "post"]
        self.assertEqual(len(posts), 14)
        self.assertEqual((posts[0]["point"], posts[0]["duration_sec_est"], posts[0]["brand"]), ("7d", 20.0, "LAB"))
        self.assertEqual([(p["topic"], p["metrics"]["stayedToWatchPct"]) for p in posts if "stayedToWatchPct" in p["metrics"]], [("주제0", 33.3)])
        self.assertNotIn("옛날편", r["dataset"])
        self.assertEqual(r["report"]["skipped_lines"], 1)
        self.assertIn(26, [x.get("flaw_no") for x in r["records"]])

    def test_남으면_쓰지않음(self):
        with patch.object(j, "_clean", lambda text, counts, limit=300: text if isinstance(text, str) else None), self.assertRaises(c.SafetyError):
            j.export_sanitized_analytics_dataset(가짜저장소(self.dir / "repo", FAKE["mail"]), days=90, out_dir=self.dir / "out")
        self.assertFalse((self.dir / "out").exists())

    def test_외부파일은_확인필요(self):
        repo, card = 가짜저장소(self.dir / "repo"), self.file("cards.json", "[]")
        self.assertEqual(self.run_cli("준비", "패턴분석", "--저장소", repo, "--수집파일", card)[0], 2)
        self.assertEqual(self.run_cli("준비", "패턴분석", "--저장소", repo, "--수집파일", self.file("고객.json", "[]"), "--공개안전확인")[0], 2)
        self.assertEqual(self.run_cli("준비", "패턴분석", "--저장소", repo)[0], 0)

    def test_큰모델은_무료에서_미룸(self):
        repo = 가짜저장소(self.dir / "repo")
        for model in ("qwen3-8b", "qwen3-14b"):
            p = j.prepare_pattern("finetune_unsloth", repo, model=model, ccu=FREE)["gpu_plan"]
            self.assertEqual((p["gpu"], p["active_steps"], len(p["deferred_steps"])), ("T4", ["finetune_prepare"], 1))
        self.assertEqual(j.prepare_pattern("finetune_unsloth", repo, model="qwen3-14b", ccu=PAID)["gpu_plan"]["gpu"], "A100")
        self.assertFalse(j.prepare_pattern("finetune_unsloth", repo, model="qwen3-8b", gpu="a100", ccu=FREE)["ok"])

    def test_실제_저장소_자료(self):
        if not (REPO / "docs/_ops/게시성과.jsonl").exists():
            self.skipTest("자료 없음")
        r = j.export_sanitized_analytics_dataset(REPO, days=3650, mode="finetune_prepare")
        self.assertEqual(c.find_sensitive(r["dataset"] + r["chatml"]), {})


class 가짜서버:
    """주입용 전송부. plan[도구] = 답이나 예외의 줄(마지막 것은 되풀이)."""
    TOKEN = "ya29" + ".fake-token-value-1234567890"

    def __init__(self, plan=None, sse=False):
        self.plan, self.sse, self.calls, self.headers, self.timeouts = dict(plan or {}), sse, [], [], []

    def __call__(self, url, headers, body, timeout):
        msg = json.loads(body)
        self.headers.append(headers)
        method = msg["method"]
        if method == "notifications/initialized":
            return 202, {}, b""
        name = msg["params"]["name"] if method == "tools/call" else method
        self.calls.append((name, msg.get("params", {}).get("arguments")))
        self.timeouts.append((name, timeout))
        defaults = {"initialize": {"protocolVersion": "2025-06-18"}, "tools/list": {"tools": [{"name": "create_runtime"}]}, "list_runtimes": {"runtimes": []},
                    "create_runtime": {"name": "runtimes/r1"}, "create_session": {"name": "runtimes/r1/sessions/s1"}, "execute_code": {"stdout": "ok"}, "delete_runtime": {},
                    "get_subscription": {"tier": "SUBSCRIPTION_TIER_FREE"},
                    "list_runtime_specs": {"runtimeSpecs": [{"eligible": True, "key": {"variant": "VARIANT_GPU", "accelerator": "T4"}}, {"key": {"variant": "VARIANT_GPU", "accelerator": "A100"}}]}}
        answer = defaults[name]
        if name in self.plan:
            q = self.plan[name]
            answer = q.pop(0) if len(q) > 1 else q[0]
        if isinstance(answer, BaseException):
            raise answer
        if isinstance(answer, tuple):
            return answer
        result = answer if method != "tools/call" else (answer if "isError" in answer else {"structuredContent": answer, "content": []})
        data = json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result})
        if self.sse:
            return 200, {"content-type": "text/event-stream", "Mcp-Session-Id": "S"}, f"event: message\ndata: {data}\n\n".encode()
        return 200, {"Content-Type": "application/json", "mcp-session-id": "S"}, data.encode()

    def names(self):
        return [n for n, _ in self.calls]


def 도구오류(text):
    return {"isError": True, "content": [{"type": "text", "text": text}]}


class 원격(Base):
    def job(self, server, **kw):
        self.logs = []
        kw.setdefault("code", "print(1)")
        return rc.run_remote_job(rc.ColabMcpClient(server.TOKEN, transport=server), sleep=lambda s: None, log=self.logs.append, **kw)

    def test_성공과_정리(self):
        s = 가짜서버()
        r = self.job(s)
        self.assertEqual((r["ok"], r["cleanup"], r["runtime_id"]), (True, "deleted", "runtimes/r1"))
        self.assertEqual(s.names()[-1], "delete_runtime")
        self.assertEqual(dict(s.calls)["create_runtime"]["runtime"], {"runtimeSpec": {"variant": "VARIANT_GPU", "accelerator": "T4", "shape": "SHAPE_STANDARD"}})
        self.assertEqual(dict(s.calls)["delete_runtime"]["name"], "runtimes/r1")
        self.assertEqual(s.headers[-1]["Mcp-Session-Id"], "S")

    def test_SSE(self):
        self.assertTrue(self.job(가짜서버(sse=True))["ok"])

    def test_실행이_터져도_지움(self):
        for bad in (도구오류("FAILED_PRECONDITION"), {"executionError": {"name": "NameError", "value": "x"}}, (500, {}, b"boom"), (401, {}, b"no")):
            s = 가짜서버({"execute_code": [bad]})
            r = self.job(s)
            self.assertEqual((r["ok"], r["cleanup"]), (False, "deleted"))
            self.assertTrue(r["error"])

    def test_세션실패도_지움(self):
        for bad in (도구오류("x"), {}):
            self.assertEqual(self.job(가짜서버({"create_session": [bad]}))["cleanup"], "deleted")

    def test_시간초과도_지움(self):
        t = iter(range(0, 100000, 50))
        s = 가짜서버({"execute_code": [TimeoutError("slow")]})
        r = self.job(s, timeout=350, clock=lambda: next(t))
        self.assertEqual((r["ok"], r["cleanup"]), (False, "deleted"))
        self.assertEqual(s.names().count("execute_code"), 1)          # 실행까지 간 뒤에 시간이 다 됐다
        self.assertIn("정한 시간을 넘겼다", r["error"])
        self.assertEqual(dict(s.timeouts)["execute_code"], 50)        # 남은 시간이 전송부까지 전달된다
        self.assertEqual(dict(s.timeouts)["create_runtime"], 150)
        self.assertEqual(dict(s.timeouts)["create_session"], 100)
        early = 가짜서버({"create_session": [도구오류("x")]})
        r = self.job(early)
        self.assertEqual((r["cleanup"], early.names().count("execute_code")), ("deleted", 0))
        self.assertNotIn("정한 시간", r["error"])

    def test_중단키에도_지움(self):
        s = 가짜서버({"execute_code": [KeyboardInterrupt()]})
        with self.assertRaises(KeyboardInterrupt):
            self.job(s)
        self.assertEqual(s.names()[-1], "delete_runtime")

    def test_지우기_재시도(self):
        s = 가짜서버({"delete_runtime": [OSError("a"), 도구오류("UNAVAILABLE"), {}]})
        self.assertEqual((self.job(s)["cleanup"], s.names().count("delete_runtime")), ("deleted", 3))

    def test_지우기_실패는_알림(self):
        r = self.job(가짜서버({"delete_runtime": [OSError("a")], "execute_code": [도구오류("x")]}))
        self.assertEqual((r["ok"], r["cleanup"]), (False, "runtime_cleanup_failed"))
        self.assertEqual(r["warnings"], [{"code": "runtime_cleanup_failed", "runtime_id": "runtimes/r1"}])
        self.assertIn("runtimes/r1", self.logs[0])
        self.assertFalse(self.job(가짜서버({"delete_runtime": [OSError("a")]}))["ok"])

    def test_만들기_같은번호로_재시도(self):
        s = 가짜서버({"create_runtime": [도구오류("DEADLINE_EXCEEDED"), TimeoutError("t"), {"name": "runtimes/r1"}]})
        self.assertTrue(self.job(s)["ok"])
        self.assertEqual(len({a["requestId"] for n, a in s.calls if n == "create_runtime"}), 1)

    def test_만들기_응답유실은_늦게_생긴_런타임도_찾아_지움(self):
        old, new = {"name": "runtimes/old"}, {"name": "runtimes/new"}
        rows = [{"runtimes": [old]}, {"runtimes": [old]}, OSError("망"), {"runtimes": [old, {**new, "requestId": "req-1"}, {"name": "runtimes/other"}]}]
        s = 가짜서버({"create_runtime": [TimeoutError("t")], "list_runtimes": rows})
        with patch.object(rc.uuid, "uuid4", return_value="req-1"):
            r = self.job(s)
        self.assertEqual((r["ok"], r["cleanup"], r["runtime_id"]), (False, "deleted", "runtimes/new"))
        self.assertEqual(r["warnings"][0]["code"], "recovered_after_create_error")
        self.assertEqual([a["name"] for n, a in s.calls if n == "delete_runtime"], ["runtimes/new"])

    def test_만들기_끝내_모르면_조용히_묻지않음(self):
        for rows, want in (([], []), ([{"name": "runtimes/a"}, {"name": "runtimes/b"}], ["runtimes/a", "runtimes/b"]),
                           ([{"name": "runtimes/b", "requestId": "남"}], ["runtimes/b"]), ([{"name": "runtimes/b"}], ["runtimes/b"]),   # 하나뿐이어도 남의 것일 수 있다
                           ([{"name": "runtimes/h", "runtimeSpec": {"accelerator": "H100"}}], [])):
            for bad in (TimeoutError("t"), {}, (500, {}, b"x")):
                s = 가짜서버({"create_runtime": [bad], "list_runtimes": [{"runtimes": []}, {"runtimes": rows}]})
                r = self.job(s)
                self.assertEqual((r["cleanup"], r["warnings"][0]["code"], r["warnings"][0]["candidates"]), ("uncertain_manual_check_required",) * 2 + (want,))
                self.assertTrue(self.logs)
                self.assertNotIn("delete_runtime", s.names())
                self.assertGreaterEqual(s.names().count("list_runtimes"), 2)

    def test_기한이_지났으면_런타임을_안만듦(self):
        s = 가짜서버()
        t = iter([0, 5, 5, 5])
        r = self.job(s, timeout=1, clock=lambda: next(t))
        self.assertEqual((r["ok"], r["cleanup"], "create_runtime" in s.names()), (False, "not_created", False))
        s, t = 가짜서버(), iter([0, 0.1, 0.1, 0.1, 0.5, 5, 5])
        r = self.job(s, timeout=1, clock=lambda: next(t))
        self.assertEqual((r["cleanup"], "create_session" in s.names()), ("deleted", False))
        s, t = 가짜서버({"create_runtime": [TimeoutError("t"), {"name": "runtimes/r1"}]}), iter([0, 0.1, 0.1, 0.1, 0.5, 5, 5])
        self.job(s, timeout=1, clock=lambda: next(t))
        self.assertEqual(s.names().count("create_runtime"), 1)

    def test_만들기_거절(self):
        s = 가짜서버({"create_runtime": [도구오류("FAILED_PRECONDITION quota")]})
        self.assertEqual((self.job(s)["cleanup"], s.names().count("create_runtime")), ("not_created", 1))

    def test_실행_이어듣기(self):
        s = 가짜서버({"execute_code": [도구오류("DEADLINE_EXCEEDED"), {"stdout": "끝"}]})
        self.assertTrue(self.job(s)["ok"])
        self.assertEqual(len({a["executionId"] for n, a in s.calls if n == "execute_code"}), 1)

    def test_노트북은_셀차례로(self):
        s = 가짜서버()
        nb = {"cells": [{"cell_type": "markdown", "source": ["# x"]}, {"cell_type": "code", "source": ["a=1\n", "b=2"]}, {"cell_type": "code", "source": "c=3"}]}
        r = self.job(s, code=None, notebook=nb)
        self.assertEqual([a["code"] for n, a in s.calls if n == "execute_code"], ["a=1\nb=2", "c=3"])
        self.assertEqual(len(r["results"]), 2)

    def test_문법틀리면_런타임안켬(self):
        s = 가짜서버()
        with self.assertRaises(SyntaxError):
            self.job(s, code="def (")
        self.assertEqual(s.calls, [])

    def test_토큰이_안샘(self):
        s = 가짜서버()
        for bad in (OSError(f"fail {s.TOKEN}"), (500, {}, s.TOKEN.encode()), 도구오류(s.TOKEN)):
            s.plan = {"execute_code": [도구오류(f"PERMISSION {s.TOKEN}")], "delete_runtime": [bad]}
            r = self.job(s)
            self.assertNotIn(s.TOKEN, json.dumps(r) + "".join(self.logs))
        client = rc.ColabMcpClient(s.TOKEN, transport=s)
        self.assertNotIn(s.TOKEN, repr(client) + repr(client.token) + str(client.token))
        with self.assertRaises(TypeError):
            pickle.dumps(client.token)

    def test_토큰읽기(self):
        with self.assertRaises(c.ColabError):
            rc.load_access_token()
        with self.assertRaises(c.SafetyError):
            rc.load_access_token(REPO / "README.md")
        p = self.file("t", "abc.def\n")
        self.assertEqual(rc.load_access_token(p).header(), "Bearer abc.def")
        for bad in ("", "a b", "a\nX: y", "한글"):
            with self.subTest(bad), self.assertRaises(c.SafetyError):
                rc.AccessToken(bad)

    def test_주소(self):
        self.assertEqual(rc.endpoint_url(), rc.DEFAULT_URL)
        for url, ok in (("https://example.com/mcp", 0), ("https://colaboratory.googleapis.com/other", 1), ("http://colaboratory.googleapis.com/mcp", 0),
                        ("https://colaboratory.googleapis.com.evil.com/mcp", 0), ("https://colaboratory.googleapis.com@evil.com/", 0),
                        ("https://evil.com\\@colaboratory.googleapis.com/", 0), ("https://colaboratory.googleapis.com:x/", 0), ("", 0), ("http://127.0.0.1:9/m", 1), ("http://localhost:1/m", 1), ("http://example.com/m", 0), ("file:///x", 0), ("https://u:p@example.com/", 0)):
            s = 가짜서버()
            if ok:
                self.assertEqual(rc.ColabMcpClient(s.TOKEN, url=url, transport=s).url, url)
            else:
                with self.subTest(url), self.assertRaises(c.SafetyError):
                    rc.ColabMcpClient(s.TOKEN, url=url, transport=s)
                self.assertEqual(s.headers, [])          # 토큰이 한 번도 나가지 않았다
            if not url:
                continue
            with self.subTest(url), patch.dict(os.environ, {"SYNK_COLAB_MCP_URL": url}):
                if ok:
                    self.assertEqual(rc.endpoint_url(), url)
                else:
                    with self.assertRaises(c.SafetyError):
                        rc.endpoint_url()

    def test_구독과_도구목록(self):
        cl = rc.ColabMcpClient(가짜서버.TOKEN, transport=가짜서버())
        cl.initialize()
        info = cl.subscription_info()
        self.assertEqual((info["eligibleGpus"], info["ineligibleGpus"], info["balanceKnown"]), (["T4"], ["A100"], False))
        self.assertFalse(c.parse_ccu_info({k: info[k] for k in ("currentBalance", "eligibleGpus", "ineligibleGpus")})["paidUnlocked"])
        self.assertEqual(cl.list_tools()[0]["name"], "create_runtime")

    def test_답번호가_다르면_실패(self):
        cl = rc.ColabMcpClient("t", transport=lambda *a: (200, {}, b'{"jsonrpc":"2.0","id":99,"result":{}}'))
        with self.assertRaises(rc.RemoteError):
            cl.rpc("tools/list")

    def test_원격실행_가드(self):
        self.assertEqual(self.run_cli("원격", "실행", self.file("a.py", "print(1)"))[0], 2)
        self.assertEqual(self.run_cli("원격", "실행", self.file("b.py", f"k='{FAKE['sk']}'"), "--공개안전확인")[0], 2)
        self.assertEqual(self.run_cli("원격", "실행", self.file("a.py", "print(1)"), "--공개안전확인", "--gpu", "a100")[0], 2)


class 노트북(Base):
    def test_꼴과_문법(self):
        for name in nbs.NOTEBOOKS:
            nb = nbs.build_notebook(name)
            self.assertEqual(nbs.validate_notebook(nb), [])
            tags = [x["metadata"]["tags"][0] for x in nb["cells"]]
            self.assertEqual((tags[:3], tags[-1]), (["markdown", "setup", "deps"], "finalize"))
            for cell in nb["cells"][1:]:
                ast.parse("".join(cell["source"]))
            setup = "".join(nb["cells"][1]["source"])
            for line in ('DRIVE_ROOT = "/content/drive/MyDrive/SYNK_Colab"', 'JOB_ID = ""', "AUTO_PICK_LATEST = True", "nvidia-smi"):
                self.assertIn(line, setup)

    def test_결정적이고_저장본과_같음(self):
        nbs.build_all(self.dir / "a")
        nbs.build_all(self.dir / "b")
        for name in nbs.NOTEBOOKS:
            a = (self.dir / "a" / name).read_bytes()
            self.assertEqual(a, (self.dir / "b" / name).read_bytes())
            self.assertNotIn(b"\r", a)
        self.assertEqual([r for r in nbs.build_all(check_only=True) if r["problems"]], [])

    def test_손댄_노트북을_잡음(self):
        nbs.build_all(self.dir / "a")
        p = self.dir / "a" / "01_synkbrief_radio_post.ipynb"
        p.write_bytes(p.read_bytes().replace(b"import", b"imp ort", 1))
        self.assertTrue(any(r["problems"] for r in nbs.build_all(self.dir / "a", True)))
        nbs.build_all(self.dir / "a")
        p.write_bytes(p.read_bytes().replace("라디오 후반".encode(), "라디오 휴반".encode(), 1))   # 문법은 멀쩡하고 설명만 바뀐 것
        self.assertEqual(nbs.validate_notebook(json.loads(p.read_text(encoding="utf-8"))), [])
        self.assertEqual([r["notebook"] for r in nbs.build_all(self.dir / "a", True) if r["problems"]], [p.name])
        nb = nbs.build_notebook("01_synkbrief_radio_post.ipynb")
        nb["cells"][1]["source"], nb["cells"][2]["id"] = ["def ("], nb["cells"][3]["id"]
        self.assertGreaterEqual(len(nbs.validate_notebook(nb)), 2)

    def test_비밀값_없음(self):
        for name in nbs.NOTEBOOKS:
            self.assertEqual(c.find_sensitive((nbs.OUT_DIR / name).read_text(encoding="utf-8"), include_pii=False), {})

    def run_notebook(self, name, job):
        """코랩 흉내: 작업 폴더를 임시 드라이브로 바꿔 모든 셀을 돌린다(설치와 GPU 없음)."""
        ns = {"__name__": "nb"}
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            for cell in nbs.build_notebook(name)["cells"]:
                if cell["cell_type"] == "code":
                    src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix())
                    exec(compile(src, name, "exec"), ns)
        return json.loads((job / "result.json").read_text(encoding="utf-8"))

    def without_models(self, **있음):
        return 모델없음(self, **있음)

    @unittest.skipIf(np is None, "numpy 없음")
    def test_5번_통째로_돌고_회수(self):
        for mode in ("pattern_analysis", "finetune_prepare", "finetune_unsloth"):
            r = j.prepare_pattern(mode, 가짜저장소(self.dir / f"repo_{mode}"), model="qwen3-8b", ccu=FREE)
            with self.without_models():
                res = self.run_notebook("05_synk_pattern_and_finetune.ipynb", Path(r["job_dir"]))
            self.assertIn(res["status"], ("completed", "partial"), res["steps"])
            got = j.recover(r["job_id"], self.dir / mode)
            self.assertIn("insights.json" if mode == "pattern_analysis" else "train.jsonl", got["copied"])
            if mode == "finetune_unsloth":
                self.assertEqual(res["steps"][-1]["reason"], "skipped_requires_paid_gpu")

    @unittest.skipIf(np is None, "numpy 없음")
    def test_모델이_없어도_결과를_남김(self):
        r = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)
        with self.without_models():
            res = self.run_notebook("01_synkbrief_radio_post.ipynb", Path(r["job_dir"]))
        self.assertEqual((res["status"], res["steps"][0]["status"]), ("failed", "failed"))
        with self.assertRaises(c.ColabError):
            j.recover(r["job_id"], self.dir / "x")

    @unittest.skipIf(cv2 is None, "cv2 없음")
    def test_2번은_GPU없으면_건너뜀(self):
        r = j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        with self.without_models():
            res = self.run_notebook("02_pulse_post_studio.ipynb", Path(r["job_dir"]))
        self.assertEqual({s["name"]: s.get("reason") for s in res["steps"]}["upscale_seedvr2"], "skipped_requires_paid_gpu")

    def test_입력이_바뀌면_멈춤(self):
        r = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)
        (Path(r["job_dir"]) / "inputs/input_001.wav").write_bytes(b"x")
        with self.without_models(), self.assertRaises(ValueError):
            self.run_notebook("01_synkbrief_radio_post.ipynb", Path(r["job_dir"]))


def W(*items, host="host_left", corner="c1", step=0.5):
    return [{"word": w, "start": i * step, "end": i * step + step * 0.8, "host": host, "corner": corner} for i, w in enumerate(items)]


class 라디오계산(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("01_synkbrief_radio_post.ipynb")

    def test_화자고정(self):
        f = self.n["assign_hosts"]
        self.assertEqual(f({"a": 210.0, "b": 110.0}), {"a": "host_right", "b": "host_left"})
        self.assertEqual(f({"a": 120.0, "b": 135.0}), {"a": "host_left", "b": "host_right"})
        for x in ({"a": 120.0, "b": 134.9}, {"a": 120.0}, {"a": 120.0, "b": None}, {"a": float("nan"), "b": 100.0}, {"a": 100.0, "b": 150.0, "c": 200.0}):
            self.assertEqual(set(f(x).values()), {"host_shared"})
        self.assertEqual(f({}), {})

    def test_용어치환과_시각보존(self):
        out, log = self.n["apply_glossary"](W("오", "푸스는", "좋다", "에이", "아이가", "왔다."), {"오퍼스": ["오푸스"], "AI": ["에이아이"]})
        self.assertEqual([w["word"] for w in out], ["오퍼스는", "좋다", "AI가", "왔다."])
        self.assertEqual((out[0]["start"], out[0]["end"]), (0.0, 0.9))
        self.assertEqual((log[0]["startMs"], log[0]["endMs"]), (0, 900))

    def test_숫자와_법안은_치환안함(self):
        words = W("삼십", "퍼센트", "3,500억", "원", "인공지능기본법은", "12월", "4일")
        out, log = self.n["apply_glossary"](words, {"40%": ["삼십퍼센트"], "5000억": ["3,500억"], "데이터기본법": ["인공지능기본법"], "십이월": ["12월"], "방송통신위원회": ["인공"]})
        self.assertEqual((out, log), (words, []))

    def test_수치환각(self):
        brief = "예산은 3,500억 원이고 2026년 1월 22일에 인공지능기본법이 시행된다. 비율은 30%다."
        f = self.n["fact_mismatches"]
        ok = f(W("예산은", "3500억", "원", "2026년", "1월", "22일", "인공지능기본법이", "30퍼센트", "삼십", "퍼센트"), brief)
        self.assertEqual(ok["items"], [], ok)
        bad = f(W("예산은", "4,500억", "원", "40%", "데이터특별법이", "오십", "퍼센트"), brief)
        self.assertTrue(bad["hold_publish"])
        values = {i["value"] for i in bad["items"]}
        self.assertTrue({"40%", "50%", "데이터특별법"} <= values, values)
        self.assertTrue(any("450000000000" in v or "4.5e+11" in v for v in values), values)
        self.assertEqual(f(W("a"), "")["status"], "not_checked")

    def test_한글숫자(self):
        self.assertEqual([self.n["ko_number"](x) for x in ("삼십", "이천이십육", "삼천오백억", "백만", "일억이천만")], [30, 2026, 350000000000, 1000000, 120000000])

    def test_쇼츠경계(self):
        words = []
        for i in range(120):
            for k in range(4):
                words.append({"word": f"왜{k}?" if k == 3 else "말", "start": i * 4 + k, "end": i * 4 + k + 0.9, "host": ("host_left", "host_right")[i % 2], "corner": "c1" if i < 60 else "c2"})
        sents = self.n["group_sentences"](words)
        got = self.n["shorts_candidates"](sents)
        starts, ends = {round(s["start"], 3) for s in sents}, {round(s["end"], 3) for s in sents}
        self.assertEqual(len(got), 5)
        for x in got:
            self.assertTrue(35 <= x["durationSec"] <= 55)
            self.assertIn(x["startSec"], starts)
            self.assertIn(x["endSec"], ends)
            self.assertEqual(x["startSec"] < 240, x["endSec"] <= 240)
        self.assertEqual(self.n["shorts_candidates"](sents[:5]), [])

    def test_정렬조각은_300초이하(self):
        words = [{"word": f"w{i}", "start": i * 1.0, "end": i + (0.4 if i % 50 == 49 else 0.9)} for i in range(1000)]
        chunks = self.n["plan_chunks"](words, 1000.0)
        self.assertTrue(all(e - s <= 300 + 1e-9 for s, e in chunks))
        self.assertEqual((chunks[0][0], chunks[-1][1]), (0.0, 1000.0))
        self.assertTrue(all(a[1] == b[0] for a, b in zip(chunks, chunks[1:])))
        script = " ".join(f"w{i}" for i in range(1000))
        parts = self.n["split_script"](script, words, chunks)
        self.assertEqual(" ".join(p for p in parts if p), script)
        self.assertEqual(parts[0].split()[-1], f"w{int(chunks[0][1]) - (chunks[0][1] % 1 < 0.5)}")
        self.assertTrue(all(e - s <= 300 for s, e in self.n["plan_chunks"]([], 700.0)))

    def test_자막(self):
        srt = self.n["make_srt"](W(*["말"] * 30))
        self.assertTrue(srt.startswith("1\n00:00:00,000 --> "))
        times = re.findall(r"(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})$", srt, re.M)
        self.assertTrue(times)
        self.assertEqual(len(times), srt.count("-->"))
        self.assertTrue(all(a < b for a, b in times))
        self.assertTrue(all(x[1] <= y[0] for x, y in zip(times, times[1:])))
        self.assertEqual(self.n["srt_time"](3661.2345), "01:01:01,234")

    @unittest.skipIf(np is None, "numpy 없음")
    def test_파형(self):
        lv = self.n["frame_levels"](np.ones(48000) * 0.5, 48000)
        self.assertEqual(len(lv), 30)
        wf = self.n["build_waveform"]([(0, lv, [(0, 1, "host_left")]), (48000 + 86400, lv, [(0, 1, "host_right")])], 48000 * 2 + 86400)
        self.assertEqual(wf["totalFrames"], round((96000 + 86400) / 48000 * 30))
        self.assertEqual((wf["host_left"][0], wf["host_right"][0], wf["host_right"][84], wf["host_left"][40]), (1.0, 0.0, 1.0, 0.0))
        self.assertTrue(all(0 <= x <= 1 for k in ("host_left", "host_right", "host_shared") for x in wf[k]))


@unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
class 후반계산(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("02_pulse_post_studio.ipynb")

    def masks(self, present, size=200):
        out = []
        for i in range(20):
            m = np.zeros((600, 600), bool)
            m[:300, :200] = True
            if i in present:
                m[350:350 + size, 350:350 + size] = True
            out.append(m)
        return out

    def test_들락날락_덩어리(self):
        f = self.n["drop_intermittent_blobs"]
        out, removed = f(self.masks((3, 4, 8, 9, 13, 14, 18)))             # 같은 자리에서 네 번 들락날락
        self.assertEqual((int(out[8].sum()), len(removed), removed[0]["segments"]), (60000, 1, 4))
        for present, size in ((range(20), 200), (range(5, 12), 200), (range(10, 20), 200), ((3, 8, 13, 18), 100)):   # 늘 있거나, 한 번 들어와 이어지거나, 작은 것은 둔다
            out, removed = f(self.masks(present, size))
            self.assertEqual(removed, [])
            self.assertEqual(int(out[present[-1]].sum()), 60000 + size * size)
        self.assertEqual(f([]), ([], []))

    def test_마스크값(self):
        m = self.n["mask_metrics"](self.masks([]))
        self.assertEqual((m["overlap_min"], m["warning"]), (1.0, None))
        self.assertEqual(self.n["mask_metrics"](self.masks([3]))["warning"], "overlap_below_threshold")

    def test_부분보정(self):
        img = np.full((40, 40, 3), 100, np.uint8)
        alpha = np.zeros((40, 40), np.float32)
        alpha[:20] = 1
        out = self.n["grade_frame"](img, alpha, 0.25)
        self.assertTrue((out[20:] == 100).all())
        self.assertTrue((out[:20] > 103).all())
        self.assertEqual(float(self.n["smooth_alpha"]([0.0, 1.0, 0.0], 1)), 0.5)
        self.assertEqual(float(self.n["smooth_alpha"]([1.0, 0.0], 0)), 0.75)

    def test_보간설정(self):
        p = self.n["rife_plan"](24.0, "24fps_shutter_blur")
        self.assertEqual((p["mult"], p["out_rate"], p["suffix"]), (10, 24.0, "shutter24"))
        self.assertIn("tmix=frames=5", p["filter"])
        self.assertEqual(self.n["rife_plan"](24, "30fps")["out_rate"], 30)
        self.assertEqual(self.n["rife_plan"](30, "60fps")["out_rate"], 60)
        self.assertEqual(self.n["rife_plan"](24000 / 1001, "24fps_shutter_blur")["mult"], 10)
        self.assertIsNone(self.n["rife_plan"](25, "30fps"))


def 상수(source):
    """파일 맨 바깥의 숫자 대입을 실제 값으로 읽는다. 뒤에 붙은 사칙연산까지 계산한다."""
    import operator
    ops = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}

    def value(node):
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            return node.value
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            return -value(node.operand)
        if isinstance(node, ast.BinOp) and type(node.op) in ops:
            return ops[type(node.op)](value(node.left), value(node.right))
        raise ValueError
    out = {}
    for node in ast.parse(source).body:
        if not isinstance(node, ast.Assign):
            continue
        for t in node.targets:
            pairs = zip(t.elts, node.value.elts) if isinstance(t, ast.Tuple) and isinstance(node.value, ast.Tuple) else [(t, node.value)]
            for name, v in pairs:
                try:
                    out[name.id] = value(v)
                except (ValueError, AttributeError):
                    pass
    return out


class 검수계산(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("03_gpu_quality_gate.ipynb")

    def test_말구간은_한칸쉼만_이음(self):
        f = self.n["speech_runs"]
        self.assertEqual(len(f([0.9] * 10 + [0.1] + [0.9] * 10)), 1)      # 0.032초
        self.assertEqual(len(f([0.9] * 10 + [0.1] * 2 + [0.9] * 10)), 2)  # 0.064초
        self.assertEqual(len(f([0.9] * 10 + [0.4] * 5 + [0.9] * 10)), 1)  # 0.35 위는 아직 말
        self.assertEqual(f([0.9] * 2), [])
        self.assertEqual(f([]), [])

    def test_말넘김(self):
        f = self.n["speech_cut_hits"]
        self.assertEqual(f([5.0], [(4.0, 5.467)])[0]["overSec"], 0.467)
        self.assertEqual(f([5.0], [(4.0, 5.467)])[0]["level"], "SOFT")
        for runs in ([(4.0, 5.45)], [(5.0, 8.0)], [(1.0, 4.9)], []):
            self.assertEqual(f([5.0], runs), [])

    def test_최종본검사와_문턱이_같음(self):
        final = 상수((REPO / "tools/최종본검사.py").read_text(encoding="utf-8"))
        for key in ("SPEECH_CUT_SEC", "SPEECH_CUT_JOIN"):
            self.assertEqual(final[key], self.n[key])
        self.assertEqual(상수((REPO / "tools/입모양검사.py").read_text(encoding="utf-8"))["STUCK"], self.n["LIP_STUCK_SEC"])
        self.assertEqual(상수("A = 0.45 * 2\nB, C = 1, -2\nA2 = f(1)"), {"A": 0.9, "B": 1, "C": -2})     # 뒤에 붙은 계산도 읽는다

    def test_얼굴요약과_순위(self):
        s = self.n["face_summary"]([(0, 0.8), (1, None), (2, 0.5), (3, 0.7)])
        self.assertEqual((s["min"], s["minSec"], len(s["drops"]), s["detected"]), (0.5, 2, 1, 3))
        self.assertIsNone(self.n["face_summary"]([(0, None)])["mean"])
        rows = [{"video": "a", "face": 0.5, "sharpness": 1.0, "stability": 0.9}, {"video": "b", "face": 0.9, "sharpness": 0.9, "stability": 0.9}, {"video": "c", "face": None, "sharpness": 0.5, "stability": 0.1}]
        self.assertEqual([r["video"] for r in self.n["rank_videos"](rows)], ["b", "a", "c"])

    def test_얼굴시각(self):
        t = self.n["sample_times"](4.0, [1.5])
        for want in (0.05, 0.75, 1.45, 1.55, 2.75, 3.95, 0.5, 3.5):
            self.assertIn(want, t)
        self.assertTrue(all(0 <= x < 4 for x in t))

    def test_입굳음(self):
        f = self.n["longest_stuck"]
        move = [0.1 + 0.1 * math.sin(i) for i in range(60)]
        got = f(move + [0.15] * 40 + move, [True] * 160, 30)
        self.assertTrue(got["stuck"])
        self.assertTrue(0.85 <= got["sec"] < 1.5)
        self.assertFalse(f(move * 3, [True] * 180, 30)["stuck"])
        self.assertFalse(f(move + [0.15] * 40 + move, [False] * 160, 30)["stuck"])
        self.assertIsNone(f([None] * 100, [True] * 100, 30))

    @unittest.skipIf(np is None, "numpy 없음")
    def test_입밀림(self):
        rng = np.random.default_rng(0)
        s = np.convolve(rng.random(300), np.ones(5) / 5, "same")
        self.assertAlmostEqual(self.n["best_lag"](list(s[6:]) + [0] * 6, list(s), 30)["lagSec"], 0.2, places=2)
        self.assertEqual(self.n["best_lag"](list(s), list(s), 30)["lagSec"], 0)
        self.assertIsNone(self.n["best_lag"]([None] * 100, [0.1] * 100, 30))

    @unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
    def test_낱말표를_최종본검사가_읽음(self):
        sp = importlib.util.spec_from_file_location("final_check", REPO / "tools" / "최종본검사.py")
        mod = importlib.util.module_from_spec(sp)
        with contextlib.redirect_stdout(io.StringIO()):
            sp.loader.exec_module(mod)
        with tempfile.TemporaryDirectory() as d:
            video = Path(d) / "편.mp4"
            video.write_bytes(b"fake video")
            doc = self.n["words_document"](video.name, c.sha256_file(video), [{"word": "안녕", "start": 0.1, "end": 0.5}, {"word": "하세요", "start": 0.5, "end": 1.0}])
            path = Path(d) / "편.words.json"
            path.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
            words, error, _ = mod.transcript_timing(str(video), str(path), 2.0, "자동")
        self.assertIsNone(error)
        self.assertTrue(words)


class 패턴계산(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("05_synk_pattern_and_finetune.ipynb")

    def test_ChatML(self):
        ok = {"messages": [{"role": "user", "content": "a"}, {"role": "assistant", "content": "b"}]}
        bad = ['{"messages": []}', "x", json.dumps({"messages": [{"role": "user", "content": "a"}]}), json.dumps({"messages": [{"role": "assistant", "content": "a"}, {"role": "user", "content": "b"}]}),
               json.dumps({"messages": [{"role": "user", "content": " "}, {"role": "assistant", "content": "b"}]}), "[]", "3"]
        good, errors = self.n["check_chatml"]([json.dumps(ok), *bad])
        self.assertEqual((len(good), len(errors)), (1, len(bad)))

    def test_나누기는_새지않음(self):
        rows = [{"messages": [{"role": "user", "content": f"q{i % 50}"}, {"role": "assistant", "content": str(i)}]} for i in range(200)]
        train, val = self.n["split_train_val"](rows)
        q = lambda rs: {r["messages"][0]["content"] for r in rs}
        self.assertTrue(train and val)
        self.assertEqual((q(train) & q(val), len(train) + len(val)), (set(), 200))

    def test_무리집계(self):
        post = {"type": "post", "metrics": {"views": 10, "completionRatePct": 20}, "multiple": 2, "verdict": "상위 25%", "topic": "t", "brand": "LAB"}
        out = self.n["summarize_clusters"]([post, {"type": "flaw"}, {**post, "multiple": None}], [0, 0, 1])
        self.assertEqual((out[0]["multiple_median"], out[0]["related_flaw_rate"], out[1]["multiple_median"]), (2.0, 0.5, None))

    @unittest.skipIf(np is None, "numpy 없음")
    def test_대체묶기(self):
        X = np.r_[np.zeros((10, 4)), np.ones((10, 4)) * 9]
        lab = self.n["simple_kmeans"](X, 2)
        self.assertEqual((len(set(lab[:10])), len(set(lab[10:])), lab[0] != lab[-1]), (1, 1, True))
        self.assertEqual(self.n["hash_embedding"](["가", ""]).shape, (2, 512))


def 정션(link, target):
    """폴더 정션(윈도우)이나 심볼릭 링크를 만든다. 못 만들면 False."""
    if os.name == "nt":
        return subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True).returncode == 0
    link.symlink_to(target)
    return True


def 정션지움(link):
    os.rmdir(link) if os.name == "nt" else link.unlink()


class 회귀_공통(Base):
    def test_GB3_잠금은_하나만_쥔다(self):
        path = self.dir / "a.lock"
        path.write_bytes(b"")
        os.utime(path, (1, 1))                           # 예전 방식이 「오래됐다」며 지우던 잠금 파일
        inside, most, count, gate = [0], [0], [0], threading.Barrier(6)

        def work():
            gate.wait()
            for _ in range(15):
                with c.FileLock(path, wait=60):
                    inside[0] += 1
                    most[0] = max(most[0], inside[0])
                    seen = count[0]
                    time.sleep(0.001)
                    count[0] = seen + 1
                    inside[0] -= 1
        ts = [threading.Thread(target=work) for _ in range(6)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual((most[0], count[0]), (1, 90))
        self.assertFalse(path.exists())

    def test_GB3_오래_쥔_잠금도_남이_못_깬다(self):
        path = self.dir / "a.lock"
        with c.FileLock(path):
            os.utime(path, (1, 1))
            with self.assertRaises(c.ColabError), c.FileLock(path, wait=0.2):
                pass
        with c.FileLock(path, wait=0.2):
            pass

    def test_GB3_여러_프로세스가_적어도_기록이_안_사라짐(self):
        code = "import sys; sys.path.insert(0, sys.argv[1]); from colab import common as c\nfor i in range(8): c.append_usage({'n': i})"
        ps = [subprocess.Popen([sys.executable, "-X", "utf8", "-c", code, str(REPO / "tools")]) for _ in range(4)]
        self.assertEqual([p.wait() for p in ps], [0] * 4)
        self.assertEqual(len((c.state_dir() / "사용기록.jsonl").read_bytes().splitlines()), 32)

    def test_GB4_공백이_든_비밀값(self):
        for text, secret in (('{"password": "rose garden blue"}', "garden blue"), ('{"password":"red green blue"}', "green blue"), ('api_key="a b c"', "a b c"),
                             ("secret = 'my dog rex'", "dog rex"), ('{\\"password\\": \\"rose garden blue\\"}', "garden blue"), ('password: "a \\" b c"', "b c"),
                             ('password = "rose garden', "garden"), ("비밀번호: “장미 정원 파랑”", "정원"), ("password=abcd1234", "abcd1234")):
            with self.subTest(text):
                self.assertTrue(c.find_sensitive(text))
                masked, _ = c.mask_sensitive(text)
                self.assertNotIn(secret, masked)
        self.assertEqual(c.mask_sensitive("secret sauce")[0], "secret sauce")
        self.assertEqual(c.find_sensitive('{"password": null}'), {})
        for text in ('{"password": "", "name": "길동"}', "secret sauce", "password:", '{"password": null}', '{"password":null,"a":1}', "password = None", "password = ''",
                     "f(api_key=None)", "secret: null # 없음", '{\\"password\\": null}'):
            with self.subTest(text):
                self.assertEqual(c.mask_sensitive(text), (text, {}))
                self.assertEqual(c.find_sensitive(text), {})
        for text in ("password = nullified99", "password = None or 'abcd1234'"):
            self.assertEqual(c.find_sensitive(text), {"assigned_secret": 1}, text)
        self.assertEqual(c.mask_sensitive('{"password": "rose garden blue", "name": "keep"}')[0], '{"[assigned_secret 가림], "name": "keep"}')
        self.assertEqual(c.find_sensitive('{"password": "", "name": "keep"}'), {})

    def test_CB11_모든_글파일을_검사(self):
        for name in ("a.log", "a.tsv", "a.ini", "a.toml", "a.py", "a.ass", "a.xml", "a.ipynb", "메모", "a.이상한"):
            with self.subTest(name), self.assertRaises(c.SafetyError):
                c.validate_public_safety([self.file(name, f"k {FAKE['sk']}")], True)
        self.file("묶음/notes.log", FAKE["mail"])
        with self.assertRaises(c.SafetyError):
            c.validate_public_safety([self.src / "묶음"], True)
        with self.assertRaises(c.SafetyError):           # UTF-16으로 저장해도 NUL 때문에 빠져나가지 못한다
            c.validate_public_safety([self.file("u16.log", f"k {FAKE['sk']}".encode("utf-16"))], True)
        with self.assertRaises(c.SafetyError):
            c.validate_public_safety([self.file("nul.txt", b"a\0b")], True)
        c.validate_public_safety([self.file("b.mp4", FAKE["sk"]), self.file("c.dat", b"\0" + FAKE["sk"].encode()), self.file("ok.log", "괜찮다")], True)

    def test_CB11_코랩코드의_흔한_글은_막지않음(self):
        code = "x = open('/content/drive/a.txt')\n@torch.no_grad()\ndef f(a, b):\n    return a @ b.mean()\n"
        c.validate_public_safety([self.file("a.py", code)], True, code=True)
        for bad in (FAKE["win"], FAKE["mail"], FAKE["sk"], FAKE["home"]):
            with self.subTest(bad), self.assertRaises(c.SafetyError):
                c.validate_public_safety([self.file("b.py", f"x = r'{bad}'")], True, code=True)

    def test_CC11_상태는_진짜_최근_20개(self):
        base = dt.datetime(2026, 1, 1, tzinfo=c.KST)
        for i in range(25):
            c.atomic_write_json(self.drive / f"jobs/radio/radio_old{i:02d}/manifest.json", {"created_at": (base + dt.timedelta(hours=i)).isoformat()})
        c.atomic_write_json(self.drive / "jobs/pattern/pattern_new/manifest.json", {"created_at": (base + dt.timedelta(days=9)).isoformat()})
        c.atomic_write_json(self.drive / "jobs/post/post_utc/manifest.json", {"created_at": "2026-01-09T00:00:00+00:00"})
        bad = self.drive / "jobs/qa/qa_nodate/manifest.json"
        c.atomic_write_json(bad, {"created_at": None})
        os.utime(bad, (base.timestamp() - 9,) * 2)
        ids = [x["job_id"] for x in json.loads(self.run_cli("상태", "--json")[1])["jobs"]]
        self.assertEqual((ids[:3], len(ids)), (["pattern_new", "post_utc", "radio_old24"], 20))
        self.assertNotIn("qa_nodate", ids)
        os.utime(bad, (base.timestamp() + 99 * 86400,) * 2)
        self.assertEqual(json.loads(self.run_cli("상태", "--json")[1])["jobs"][0]["job_id"], "qa_nodate")

    def test_GC16_오류도_JSON(self):
        for argv in (("열렸나", "--응답파일", self.src / "없는파일", "--json"), ("열렸나", "--응답파일", self.file("bad.txt", b"\xff\xff\xff"), "--json")):
            code, out, err = self.run_cli(*argv)
            d = json.loads(out)
            self.assertEqual((code, d["ok"], d["exit_code"]), (1, False, 1))
            self.assertTrue(d["error"] and err)
        with patch.object(cli.common, "load_ccu_snapshot", side_effect=SyntaxError("x")):
            self.assertFalse(json.loads(self.run_cli("상태", "--json")[1])["ok"])

    def test_CA3_응답파일(self):
        raw = 구독읽기.RAW
        paid = '{"currentBalance": 9, "eligibleGpus": ["T4", "A100"]}'
        for name, data, code in (("a", raw.encode(), 2), ("b", b"\xef\xbb\xbf" + paid.encode(), 0), ("c", paid.encode(), 0), ("d", b"", 1), ("e", "깨짐".encode(), 1)):
            with self.subTest(name):
                self.assertEqual(self.run_cli("열렸나", "--응답파일", self.file(name, data))[0], code)
        self.assertEqual(self.run_cli("열렸나", "--응답파일", self.src / "없음")[0], 1)
        self.assertEqual(self.run_cli("열렸나")[0], 0)   # 깨진 응답 뒤에도 직전 유효한 저장본이 남는다

    def test_안내문이_동작과_같음(self):
        doc = (REPO / "docs/코랩_자동화_가이드.md").read_text(encoding="utf-8")
        for text in ("깨진 응답은 오류로 거부하고 직전 유효한 저장본을 덮지 않습니다", "확인한 지 하루가 지나면 무료로 봅니다", "단위가 모자라면 T4로", "수집 파일을 더하지 않은 패턴 분석은", "ALLOW_RERUN"):
            self.assertIn(text, doc)
        self.assertNotIn("응답이 깨졌거나 확인한 지 하루가 지났으면 무료로 봅니다", doc)


class 회귀_원격(Base):
    job = 원격.job

    def test_GC2_먼저_가리고_자름(self):
        s = 가짜서버()
        for pad in (280, 290, 299, 0):
            body = (b"x" * pad) + s.TOKEN.encode()
            s.plan = {"execute_code": [(403, {}, body)]}
            text = json.dumps(self.job(s))
            for n in range(8, len(s.TOKEN)):
                self.assertNotIn(s.TOKEN[:n], text)

        def notify(url, headers, data, timeout):
            if json.loads(data)["method"] == "notifications/initialized":
                return 500, {}, b"y" * 285 + s.TOKEN.encode()
            return s(url, headers, data, timeout)
        with self.assertRaises(rc.RemoteError) as e:
            rc.ColabMcpClient(s.TOKEN, transport=notify).initialize()
        self.assertNotIn(s.TOKEN[:8], str(e.exception))

    def test_GC13_코랩_전용줄(self):
        good = ["%matplotlib inline", "!pip install -q x", "!pip install a \\\n  b", "x = 1\n%cd /content\ny = 2", "if True:\n    !ls\nprint(1)", "files = !ls", "t = %timeit -o f()",
                "%%capture\nimport os", "%%bash\necho 'hi", "%%time\n!ls\nx=1", "print?", "s = '''\n%d 개\n!중요\n'''", "a = (10\n% 3)", "!echo \"it's\""]
        for src in good:
            with self.subTest(src):
                s = 가짜서버()
                self.assertTrue(self.job(s, code=None, notebook={"cells": [{"cell_type": "code", "source": src}]})["ok"])
                self.assertEqual(dict(s.calls)["execute_code"]["code"], src)      # 보내는 코드는 바꾸지 않는다
        for src in ("def (", "%matplotlib inline\ndef (", "%%capture\ndef (", "x = = 1"):
            s = 가짜서버()
            nb = {"cells": [{"cell_type": "markdown", "source": "#"}, {"cell_type": "code", "source": "a=1"}, {"cell_type": "code", "source": src}]}
            with self.subTest(src), self.assertRaisesRegex(c.ColabError, "노트북 3번째 셀.*2번째"):
                self.job(s, code=None, notebook=nb)
            self.assertEqual(s.calls, [])
        with self.assertRaises(c.ColabError):
            rc.notebook_code_cells({"cells": [None]})


class 회귀_준비(Base):
    def test_CC1_이름_호칭_조사(self):
        for text, name in (("홍길동님께서 추천", "홍길동"), ("김철수 대표님은 말했다", "김철수"), ("홍길동씨에게 물었다", "홍길동"), ("김철수 원장님이 왔다", "김철수")):
            with self.subTest(text):
                counts = {}
                self.assertNotIn(name, j._clean(text, counts))
                self.assertEqual(counts["name"], 1)
        josa = ("께서 에게 한테 으로 로는 과는 와는 이랑 이나 부터 까지 처럼 만큼 보다 라도 마저 조차 은 는 이 가 을 를 의 에 도 만 와 과 로 께 야 께서는 에게만은 들이 이라고 입니다").split()
        for title in ("님", " 님", "씨", "군", " 대표", " 대표님", " 강사님", " 원장", " 선생님"):
            for x in ["", *josa]:
                for end in ("", " 말했다", ".", ","):
                    text = f"어제 김철수{title}{x}{end}"
                    self.assertNotIn("김철수", j._clean(text, {}), text)
        for text in ("오늘날씨는 맑다", "좋은 솜씨가 있다", "손글씨에 담다", "고객님께서 주신 글", "선생님한테 배우다", "여러분께서 본 것", "국가대표로 뛰다", "해군은 바다",
                     "국가 대표팀 경기", "요즘 님비 현상", "자료 조사 위원회", "대표작을 보다", "대조군과 비교", "원장님은 안내했다", "시청자님들이 좋아한다", "화면 대표 그림", "갑자기 선생님이 웃는다", "컷을 대표 사진으로"):
            with self.subTest(text):
                self.assertEqual(j._clean(text, {}), text)

    def test_GC3_저장소_밖_장부는_안읽음(self):
        for sub in ("docs/_ops", "docs/마케팅/제작양식", "docs"):
            repo = 가짜저장소(self.dir / f"repo_{sub.replace('/', '_')}")
            outside = self.dir / f"밖_{sub.replace('/', '_')}"
            shutil.move(str(repo / sub), str(outside))
            if not 정션(repo / sub, outside):
                self.skipTest("정션을 못 만듦")
            try:
                with self.subTest(sub), self.assertRaises(c.SafetyError):
                    j.export_sanitized_analytics_dataset(repo)
                self.assertEqual(self.run_cli("준비", "패턴분석", "--저장소", repo)[0], 2)
            finally:
                정션지움(repo / sub)
        self.assertEqual(self.jobs(), [])

    def test_GC9_화면지표는_같은_시점만(self):
        now = dt.datetime.now(dt.timezone.utc)
        pub = now - dt.timedelta(days=9)
        at = lambda h: (pub + dt.timedelta(hours=h)).isoformat()
        judge = {"kind": "판정", "post": "p", "publishedAt": pub.isoformat(), "brand": "LAB", "folder": "LAB_주제", "at": at(168)}

        def metrics(point, m, *screens):
            rows = [{"kind": "화면", "post": "p", **s} for s in screens] + [{**judge, "point": point, "metrics": m}]
            return j._post_records(rows, now - dt.timedelta(days=30), {})[0]["metrics"]
        day1 = {"ageHours": 24, "metrics": {"views": 100, "reach": 50}}
        day7 = {"at": at(170), "metrics": {"views": 990, "reach": 700}}
        self.assertEqual(metrics("7d", {"views": 1000}, day1), {"views": 1000})
        self.assertEqual(metrics("7d", {"views": 1000}, day1, day7), {"views": 1000, "reach": 700})
        self.assertEqual(metrics("7d", {"views": 1000}, day7, day1), {"views": 1000, "reach": 700})
        self.assertEqual(metrics("24h", {"views": 90}, day1, day7), {"views": 90, "reach": 50})
        self.assertEqual(metrics("7d", {"views": 1000}, {"point": "24h", "metrics": {"reach": 1}}, {"point": "7d", "metrics": {"reach": 2}}), {"views": 1000, "reach": 2})
        self.assertEqual(metrics("7d", {"views": 1000}, {"ageHours": 160, "metrics": {"reach": 9}}, {"ageHours": 300, "metrics": {"reach": 10}})["reach"], 9)
        self.assertEqual(metrics("7d", {"views": 1000, "reach": None}, day7)["reach"], 700)

    def test_GC10_프레임_자연정렬(self):
        names = ["frame_1.png", "Frame_2.png", "frame_10.png", "frame_11.PNG", "frame_100.png"]
        for n in reversed(names):
            self.file(f"f/{n}", n)
        r = j.prepare_post([self.src / "f"], confirmed=True, ccu=FREE)
        self.assertEqual([x["original_name"] for x in r["manifest"]["inputs"]], names)
        self.file("g/b.png"), self.file("g/1.png"), self.file("g/a2.png")           # 글자와 숫자가 섞여도 터지지 않는다
        self.assertEqual([x["original_name"] for x in j.prepare_post([self.src / "g"], confirmed=True, ccu=FREE)["manifest"]["inputs"]], ["1.png", "a2.png", "b.png"])

    def test_GC11_징글_겹침(self):
        infos = [{"rate": 48000, "frames": 480000}] * 2
        ch = lambda start, jingle: {"corners": [{"audioStartSample": 0}, {"audioStartSample": start, "jingleStartSample": jingle}]}
        ok = j.check_chapters(ch(480000 + 86400, 480000), infos)
        self.assertEqual(ok["corners"][1]["jingleStartSample"], 480000)
        for start, jingle in ((480000, 480000), (480000 + 86399, 480000), (600000, 479999), (600000, 0), (600000, 513601), (600000, True)):
            with self.subTest(start=start, jingle=jingle), self.assertRaises(c.ColabError):
                j.check_chapters(ch(start, jingle), infos)

    def test_GC12_빈_학습자료(self):
        repo = self.dir / "empty"
        repo.mkdir()
        card = self.file("cards.json", json.dumps([{"title": "제목"}]))
        for mode in ("finetune_prepare", "finetune_unsloth"):
            with self.subTest(mode), self.assertRaisesRegex(c.ColabError, "학습할 대화"):
                j.prepare_pattern(mode, repo, [card], confirmed=True, ccu=PAID)
        self.assertEqual(self.jobs(), [])
        self.assertTrue(j.prepare_pattern("pattern_analysis", repo, [card], confirmed=True, ccu=FREE)["ok"])

    def test_CC6_학습문장에_None_없음(self):
        post = {"type": "post", "verdict": "보통", "metrics": {"views": 1}, "multiple": None}
        rows = [{**post, "channel_type": None, "brand": None, "topic": None}, {**post, "channel_type": None, "brand": "LAB", "topic": None}, {**post, "channel_type": "", "brand": "None", "topic": "주제"},
                {"type": "flaw", "question": "굳었나?", "category": None, "medium": None}]
        out = j.make_chatml(rows)
        self.assertEqual(len(out), 3)
        self.assertNotIn("None", json.dumps(out))
        self.assertIn("형식 미분류, 브랜드 LAB, 주제 알 수 없음", out[0]["messages"][1]["content"])
        self.assertIn("미분류 흠", out[2]["messages"][1]["content"])

    def test_CC3_노트북복사와_기록실패도_되돌림(self):
        real = c.atomic_copy

        def broken(src, dst):
            if Path(dst).suffix == ".ipynb":
                raise OSError("드라이브 잠김")
            return real(src, dst)
        with patch.object(c, "atomic_copy", broken), self.assertRaises(OSError):
            j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])
        for bad in (OSError("x"), KeyboardInterrupt()):
            with patch.object(c, "append_usage", side_effect=bad), self.assertRaises(type(bad)):
                j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
            self.assertEqual(self.jobs(), [])

    def test_CC4_노트북이_없으면_실패(self):
        with patch.object(j, "NOTEBOOK_DIR", self.dir / "none"):
            code, out, err = self.run_cli("준비", "후반공방", self.file("a.mp4"), "--공개안전확인")
        self.assertEqual((code, self.jobs()), (1, []))
        self.assertIn("노트북빌드", err)

    def test_CC9_사용기록_같은_꼴(self):
        r = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)
        노트북준비마감(self, r, ["a.json"])
        j.recover(r["job_id"], self.dir / "d")
        rows = [json.loads(x) for x in (c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual([(x["kind"], x["workflow"], x["workflow_label"]) for x in rows], [("준비", "radio", "라디오"), ("회수", "radio", "라디오")])

    def test_CC12_float_WAV(self):
        def wav(name, tag, bits, frames=2400, rate=48000, ch=2, ext=False, size=None):
            align = ch * bits // 8
            fmt = struct.pack("<HHIIHH", 0xFFFE if ext else tag, ch, rate, rate * align, align, bits)
            if ext:
                fmt += struct.pack("<HHI", 22, bits, 3) + struct.pack("<H", tag) + b"\0\0\0\0\x10\0\x80\0\0\xaa\0\x38\x9b\x71"
            data = b"\0" * (frames * align)
            body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt + b"LIST" + struct.pack("<I", 3) + b"abc\0" + b"data" + struct.pack("<I", len(data) if size is None else size) + data
            return self.file(name, b"RIFF" + struct.pack("<I", len(body)) + body)
        want = {"rate": 48000, "frames": 2400}
        self.assertEqual(j.wav_info(wav("f.wav", 3, 32)), want)
        self.assertEqual(j.wav_info(wav("e.wav", 3, 32, ext=True)), want)
        self.assertEqual(j.wav_info(wav("d.wav", 3, 64, ch=1)), want)
        self.assertEqual(j.wav_info(wav("s.wav", 3, 32, size=0xFFFFFFFF)), want)    # 흘려 쓴 파일은 크기 칸이 비어 있다
        for bad in (wav("z.wav", 3, 32, frames=0), wav("m.wav", 0x55, 16), self.file("t.wav", b"RIFF\0\0\0\0WAVEfmt ")):
            with self.subTest(bad.name), self.assertRaises(c.ColabError):
                j.wav_info(bad)
        self.assertTrue(j.prepare_radio([wav("ok.wav", 3, 32)], confirmed=True, ccu=FREE)["ok"])


class 회귀_회수(회수):
    """기존 회수 시험도 같은 자리에서 함께 돈다."""

    def test_GC4_동시_회수는_하나만_됨(self):
        self.result({f"f{i}.bin": b"x" * 5000 for i in range(8)})
        gate, got = threading.Barrier(4), []

        def work():
            gate.wait()
            try:
                j.recover(self.id, self.dst)
                got.append("ok")
            except c.ColabError as e:
                got.append(f"ColabError {e}")
            except BaseException as e:                   # 스레드가 터진 것을 막힌 것으로 세지 않는다
                got.append(f"충돌 {type(e).__name__}: {e}")
        ts = [threading.Thread(target=work) for _ in range(4)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual((len(got), got.count("ok")), (4, 1), got)
        self.assertEqual(sum(x.startswith("ColabError 이미 있는 파일") for x in got), 3, got)
        self.assertEqual(len(list(self.dst.iterdir())), 8)

    def test_GC4_잠긴_목적지와_끼어든_파일(self):
        self.result()
        self.dst.mkdir()
        init = c.FileLock.__init__                       # 진짜 잠금을 쓰고 기다리는 시간만 없앤다
        with c.FileLock(j.recover_lock_path(self.dst)), patch.object(c.FileLock, "__init__", lambda s, p, wait=0: init(s, p, 0)):
            code, _, err = self.rec()
        self.assertEqual(code, 1)
        self.assertIn("다른 작업이 쓰고 있어 멈췄다(잠금)", err)
        self.assertFalse((self.dst / "qa_report.json").exists())
        real = j._place

        def sneak(tmp, dst, overwrite):                  # 잠금을 모르는 다른 프로그램이 그 순간 파일을 만든 경우
            dst.write_bytes(b"theirs")
            return real(tmp, dst, overwrite)
        with patch.object(j, "_place", sneak):
            self.assertEqual(self.rec()[0], 1)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"theirs")
        self.assertFalse([p for p in self.dst.rglob("*") if p.suffix in (".tmp", ".bak", ".lock")])

    def test_GC5_어느_줄에서_끊겨도_되돌림(self):
        self.result()

        def count():
            self.dst.mkdir()
            (self.dst / "qa_report.json").write_bytes(b"old")
            real, n = os.replace, [0]

            def one(a, b):
                n[0] += str(self.dst) in str(b)
                return real(a, b)
            with patch.object(j.os, "replace", one):
                j.recover(self.id, self.dst, overwrite=True)
            return n[0]
        total = count()
        self.assertGreaterEqual(total, 3)                # 백업 하나와 새 파일 둘
        for stop_at in range(1, total + 1):
            for after in (False, True):
                shutil.rmtree(self.dst, ignore_errors=True)
                self.dst.mkdir()
                (self.dst / "qa_report.json").write_bytes(b"old")
                real, n = os.replace, [0]

                def cut(a, b):
                    if str(self.dst) not in str(b):
                        return real(a, b)
                    n[0] += 1
                    if n[0] == stop_at and not after:
                        raise KeyboardInterrupt
                    real(a, b)
                    if n[0] == stop_at:
                        raise KeyboardInterrupt
                with self.subTest(stop_at=stop_at, after=after), patch.object(j.os, "replace", cut):
                    with self.assertRaises(KeyboardInterrupt):
                        j.recover(self.id, self.dst, overwrite=True)
                    self.assertEqual({p.name: p.read_bytes() for p in self.dst.rglob("*") if p.is_file()}, {"qa_report.json": b"old"})
                    self.assertFalse(j.recover_journal_path(self.dst).exists())

    def test_GC6_요청한_번호와_다르면_막음(self):
        self.result()
        other = self.job.with_name(j.new_job_id("자동검수"))
        shutil.copytree(self.job, other)
        self.assertEqual(self.run_cli("회수", other.name, "--검증만")[0], 1)
        self.assertEqual(self.run_cli("회수", other, "--받을곳", self.dst)[0], 1)
        self.assertFalse(self.dst.exists())
        plain = self.dir / "옮긴폴더"
        shutil.copytree(self.job, plain)                 # 이름이 작업 번호 꼴이 아닌 폴더는 그대로 받는다
        self.assertEqual(self.run_cli("회수", plain, "--검증만")[0], 0)

    def test_CC8_실패_까닭을_먼저(self):
        steps = [{"name": "transcribe", "status": "failed", "reason": "out_of_memory"}]
        for outs in ([], [{"path": "outputs/a", "sha256": "0" * 64}]):
            self.result(files={}, outputs=outs, status="failed", steps=steps)
            code, _, err = self.rec()
            self.assertEqual(code, 1)
            self.assertIn("failed (transcribe: out_of_memory)", err)
            self.assertNotIn("산출물이 없다", err)


class 회귀_노트북(Base):
    NAME = "01_synkbrief_radio_post.ipynb"

    def setUp(self):
        Base.setUp(self)
        self.r = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)
        self.job = Path(self.r["job_dir"])

    def setup_cell(self, *바꿈, name=None, deps=False):
        ns = {"__name__": "nb"}
        with 모델없음(self), contextlib.redirect_stdout(io.StringIO()):
            for cell in nbs.build_notebook(name or self.NAME)["cells"][1:3 if deps else 2]:
                src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix())
                for a, b in 바꿈:
                    self.assertIn(a, src) if cell["metadata"]["tags"] == ["setup"] else None
                    src = src.replace(a, b)
                exec(compile(src, "setup", "exec"), ns)
        if "release_lock" in ns:
            self.addCleanup(ns["release_lock"])
        return ns

    def stops(self, text, *바꿈):
        with self.assertRaisesRegex(Exception, text) as e:
            self.setup_cell(*바꿈)
        self.assertEqual(type(e.exception).__name__, "NotebookStop")
        self.assertIn(str(e.exception), e.exception._render_traceback_()[0])

    def test_GB1_끝난_작업을_저절로_다시_안돌림(self):
        노트북준비마감(self, self.r, ["a.json"])
        before = (self.job / "result.json").read_bytes()
        pick = ('JOB_ID = ""', f'JOB_ID = "{self.r["job_id"]}"')
        allow = ("ALLOW_RERUN = False", "ALLOW_RERUN = True")
        self.stops("새로 돌릴 작업이 없다")
        self.stops("새로 돌릴 작업이 없다", allow)        # 번호 없이 허용만 해도 고르지 않는다
        self.stops("이미 끝난 작업", pick)
        self.assertEqual((self.job / "result.json").read_bytes(), before)
        self.assertTrue((self.job / "outputs/a.json").exists())
        self.assertFalse(list(self.job.glob("outputs_prev_*")))
        ns = self.setup_cell(pick, allow)
        prev = next(self.job.glob("outputs_prev_*"))
        self.assertEqual((prev / "result_prev.json").read_bytes(), before)
        self.assertTrue((prev / "a.json").exists())
        self.assertFalse((self.job / "result.json").exists())
        ns["release_lock"]()
        new = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)          # 새 작업이 있으면 그것을 고른다
        self.assertEqual(self.setup_cell(("AUTO_PICK_LATEST = True", "AUTO_PICK_LATEST = True"))["JOB"].name, new["job_id"])

    def lock(self, beat, **kw):
        value = {"token": "남", "runtime_id": "다른런타임", "pid": 1, "beat": beat, **kw}
        p = self.job / ".running.lock"
        p.write_text(json.dumps(value), encoding="utf-8")
        os.utime(p, (beat, beat))
        return p

    def test_GB2_돌고있는_작업은_안집음(self):
        p = self.lock(time.time())
        (self.job / "outputs").mkdir()
        (self.job / "outputs/x").write_bytes(b"1")
        self.stops("다른 런타임이 돌리고 있다")
        self.stops("다른 런타임이 이 작업을 돌리고 있다", ('JOB_ID = ""', f'JOB_ID = "{self.r["job_id"]}"'))
        self.assertEqual(json.loads(p.read_text(encoding="utf-8"))["token"], "남")
        self.assertTrue((self.job / "outputs/x").exists())
        p.write_bytes(b"")                               # 막 만들어져 아직 빈 잠금도 살아 있는 것으로 본다
        self.stops("다른 런타임이 돌리고 있다")
        self.lock(time.time() - 7200)                    # 끊긴 런타임의 잠금은 넘겨받는다
        ns = self.setup_cell()
        info = json.loads(p.read_text(encoding="utf-8"))
        self.assertEqual((info["token"], info["pid"]), (ns["LOCK_TOKEN"], os.getpid()))
        self.assertTrue(info["runtime_id"] and info["started_at"])
        ns["release_lock"]()
        self.assertEqual(list(self.job.glob(".running.lock*")), [])

    def test_GB2_동시에_잡으면_하나만_됨(self):
        for stale in (False, True):
            spaces = []
            for i in range(4):
                ns = self.setup_cell()
                ns["release_lock"]()
                ns["RUNTIME_ID"], ns["LOCK_TOKEN"] = f"런타임{i}", f"열쇠{i}"
                spaces.append(ns)
            if stale:
                self.lock(time.time() - 7200)
            gate, got = threading.Barrier(4), []

            def work(ns):
                gate.wait()
                try:
                    ns["acquire_lock"](self.job)
                    got.append(ns["LOCK_TOKEN"])
                except Exception as e:
                    got.append(type(e).__name__)
            ts = [threading.Thread(target=work, args=(ns,)) for ns in spaces]
            [t.start() for t in ts]
            [t.join() for t in ts]
            winners = [g for g in got if g.startswith("열쇠")]
            self.assertEqual(len(winners), 1, got)
            self.assertFalse(list(self.job.glob(".running.takeover*")))
            for p in self.job.glob(".running.lock*"):
                p.unlink()

    def test_GB2_심장박동과_해제(self):
        ns = self.setup_cell(("LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 120", "LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 0.05"))
        p = self.job / ".running.lock"
        first = json.loads(p.read_text(encoding="utf-8"))["beat"]
        end = time.time() + 10
        while time.time() < end and ns["read_lock"](p).get("beat", first) == first:
            time.sleep(0.02)
        self.assertGreater(ns["read_lock"](p)["beat"], first)
        ns["release_lock"]()
        self.assertFalse(p.exists())
        self.lock(time.time())                           # 남의 잠금은 풀지 않는다
        ns["release_lock"]()
        self.assertTrue(p.exists())

    def test_GB5_토큰은_환경에_없음(self):
        secret = FAKE["hf"]
        colab = types.ModuleType("google.colab")
        colab.userdata = types.SimpleNamespace(get=lambda k: secret)
        with patch.dict(os.environ, {"HF_TOKEN": "old", "HUGGING_FACE_HUB_TOKEN": "old"}):
            ns = self.setup_cell()
            src = "".join(nbs.build_notebook(self.NAME)["cells"][2]["source"])
            with 모델없음(self, **{"google": types.ModuleType("google"), "google.colab": colab}), contextlib.redirect_stdout(io.StringIO()):
                ns["subprocess"] = types.SimpleNamespace(run=lambda *a, **k: types.SimpleNamespace(returncode=0, stderr="", stdout=""))
                exec(compile(src, "deps", "exec"), ns)
            self.assertEqual(ns["HF_TOKEN"], secret)
            self.assertNotIn(secret, os.environ.values())
            self.assertFalse({"HF_TOKEN", "HUGGING_FACE_HUB_TOKEN"} & set(os.environ))
            child = subprocess.run([sys.executable, "-c", "import os;print(os.environ.get('HF_TOKEN'))"], capture_output=True, text=True).stdout.strip()
            self.assertEqual(child, "None")
        self.assertEqual(ns["hf_auth"](lambda a, token=None: 0), {"token": secret})
        self.assertEqual(ns["hf_auth"](lambda a, use_auth_token=None: 0), {"use_auth_token": secret})
        self.assertEqual(ns["hf_auth"](lambda a, **kw: 0), {})
        for name in nbs.NOTEBOOKS:
            blob = "".join("".join(x["source"]) for x in nbs.build_notebook(name)["cells"])
            self.assertNotIn('os.environ["HF_TOKEN"]', blob)
            self.assertNotIn('os.environ.get("HF_TOKEN")', blob)

    @unittest.skipIf(np is None or not shutil.which("ffmpeg"), "numpy나 ffmpeg 없음")
    def test_GB6_정렬해도_실제로_말한것과_브리프를_견줌(self):
        r = j.prepare_radio([self.wav("b.wav", 3)], self.file("brief.md", "오늘 조사한 비율은 20%다."), scripts=[self.file("s.txt", "오늘 조사한 비율은 20%다.")], align=True, confirmed=True, ccu=FREE)
        word = lambda w, s: types.SimpleNamespace(word=w, start=s, end=s + 0.5, probability=0.9)
        fw = types.ModuleType("faster_whisper")
        fw.WhisperModel = type("M", (), {"__init__": lambda self, *a, **k: None, "transcribe": lambda self, *a, **k: ([types.SimpleNamespace(words=[word("오늘", 0.0), word("조사한", 0.1), word("비율은", 0.2), word("25%다.", 1.0)])], None)})
        qa = types.ModuleType("qwen_asr")
        items = [types.SimpleNamespace(text=t, start_time=s, end_time=s + 0.4) for t, s in (("오늘", 0.0), ("조사한", 0.1), ("비율", 0.2), ("은", 0.6), ("20다", 1.1))]
        qa.Qwen3ForcedAligner = types.SimpleNamespace(from_pretrained=lambda *a, **k: types.SimpleNamespace(align=lambda **k: [items]))
        torch = types.ModuleType("torch")
        torch.cuda, torch.float32 = types.SimpleNamespace(is_available=lambda: False), "f32"
        sf = types.ModuleType("soundfile")
        sf.read = lambda *a, **k: (np.zeros((48000 * 3, 2), np.float32), 48000)
        with 모델없음(self, faster_whisper=fw, qwen_asr=qa, torch=torch, soundfile=sf):
            ns = {"__name__": "nb"}
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                for cell in nbs.build_notebook(self.NAME)["cells"][1:]:
                    src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix()).replace('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"')
                    exec(compile(src, "nb", "exec"), ns)
        out = Path(r["job_dir"]) / "outputs"
        read = lambda n: json.loads((out / n).read_text(encoding="utf-8"))
        doc, fact = read("transcript_merged.json"), read("fact_mismatch.json")
        self.assertEqual([w["word"] for w in doc["words"]], ["오늘", "조사한", "비율은", "20%다."])       # 자막은 대본 어절
        self.assertEqual([w["word"] for w in doc["raw_asr_words"]], ["오늘", "조사한", "비율은", "25%다."])
        self.assertTrue(fact["hold_publish"])
        self.assertIn("25%", [x["value"] for x in fact["items"]])
        self.assertTrue(doc["corners"][0]["aligned"])

    @unittest.skipIf(not shutil.which("git"), "git 없음")
    def test_CB12_커밋고정(self):
        ns = self.setup_cell(deps=True)
        src = self.dir / "up"
        git = lambda *a: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t.invalid", "-C", str(src), *a], check=True, capture_output=True, text=True).stdout.strip()
        src.mkdir()
        git("init", "-q")
        (src / "a").write_text("1")
        git("add", "."), git("commit", "-qm", "1")
        pin = git("rev-parse", "HEAD")
        git("config", "uploadpack.allowAnySHA1InWant", "true")
        (src / "a").write_text("2")
        git("commit", "-qam", "2")
        got = ns["clone_pinned"](src.as_uri(), pin, self.dir / "clone")
        self.assertEqual((got / "a").read_text(), "1")
        (got / "a").write_text("손댐")
        self.assertEqual((ns["clone_pinned"](src.as_uri(), pin, self.dir / "clone") / "a").read_text(), "1")
        with self.assertRaises(RuntimeError):
            ns["clone_pinned"](src.as_uri(), "0" * 40, self.dir / "clone2")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual((ns["clone_pinned"](src.as_uri(), "", self.dir / "clone3") / "a").read_text(), "2")
        self.assertIn("커밋을 정하지 않아", out.getvalue())

    def test_CB12_고정값이_들어있음(self):
        post = 상수글(nbs.POST_RUN)
        for key in ("RIFE_COMMIT", "SEEDVR_COMMIT", "RIFE_REVISION"):
            self.assertRegex(post[key], r"^[0-9a-f]{40}$")
        self.assertRegex(post["RIFE_SHA256"], r"^[0-9a-f]{64}$")
        self.assertRegex(nbs.QA_RUN, r'face_landmarker\.task",\s+sha256="[0-9a-f]{64}"')
        self.assertNotIn('"clone", "--depth"', nbs.POST_RUN)
        ns = self.setup_cell(deps=True)
        f = self.file("m.task", b"bad")
        with self.assertRaises(RuntimeError):
            ns["fetch"]("http://127.0.0.1:9/x", f, "0" * 64)
        self.assertFalse(f.exists())
        calls = []

        def download(url, tmp):                          # 가짜 HTTP 응답. 다운로드 길을 실제로 탄다
            calls.append(Path(tmp).name)
            Path(tmp).write_bytes(b"model")
        with patch("urllib.request.urlretrieve", download):
            with self.assertRaisesRegex(RuntimeError, "해시"):
                ns["fetch"]("http://x/m", f, "0" * 64)
            self.assertEqual((len(calls), list(f.parent.glob("m.task*"))), (1, []))
            self.assertEqual(ns["fetch"]("http://x/m", f, c.sha256_bytes(b"model")).read_bytes(), b"model")
            f.unlink()
            ns["fetch"]("http://x/m", f, c.sha256_bytes(b"model"))
        self.assertEqual(len(set(calls)), 3)             # 임시 이름이 늘 다르다

        def racing(url, tmp):                            # 같은 모델을 받던 다른 작업이 먼저 끝냄
            Path(tmp).write_bytes(b"model")
            if not f.exists():
                with patch("urllib.request.urlretrieve", download):
                    ns["fetch"](url, f, c.sha256_bytes(b"model"))
        f.unlink()
        with patch("urllib.request.urlretrieve", racing):
            self.assertEqual(ns["fetch"]("http://x/m", f, c.sha256_bytes(b"model")).read_bytes(), b"model")
        self.assertEqual([p.name for p in f.parent.glob("m.task*")], ["m.task"])

    def test_GB23_셀이_객체가_아니어도_끝까지(self):
        for cells in ([None], [None, 3], ["x"], [{"source": 5}], [{"source": [1]}]):
            self.assertTrue(nbs.validate_notebook({"cells": cells, "nbformat": 4, "nbformat_minor": 5, "metadata": {}}))
        nbs.build_all(self.dir / "a")
        first, second = list(nbs.NOTEBOOKS)[:2]
        (self.dir / "a" / first).write_text('{"cells": [null]}', encoding="utf-8")
        (self.dir / "a" / second).write_text("{", encoding="utf-8")
        bad = {r["notebook"]: r["problems"] for r in nbs.build_all(self.dir / "a", True)}
        self.assertIn("셀 0: 객체가 아니다", bad[first])
        self.assertIn("JSON이 깨졌다", bad[second])
        self.assertEqual([len(bad[n]) for n in list(nbs.NOTEBOOKS)[2:]], [0, 0])

    def test_GB24_줄끝까지_같은지(self):
        nbs.build_all(self.dir / "a")
        p = self.dir / "a" / self.NAME
        p.write_bytes(p.read_bytes().replace(b"\n", b"\r\n"))
        self.assertIn("CRLF", next(r for r in nbs.build_all(self.dir / "a", True) if r["notebook"] == self.NAME)["problems"][0])
        self.assertRegex((REPO / ".gitattributes").read_text(encoding="utf-8"), r"(?m)^tools/colab/notebooks/\*\.ipynb text eol=lf$")


def 상수글(source):
    """맨 바깥의 글자 대입을 읽는다."""
    out = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign):
            for t in node.targets:
                pairs = zip(t.elts, node.value.elts) if isinstance(t, ast.Tuple) and isinstance(node.value, ast.Tuple) else [(t, node.value)]
                for name, v in pairs:
                    if isinstance(name, ast.Name) and isinstance(v, ast.Constant) and isinstance(v.value, str):
                        out[name.id] = v.value
    return out


class 회귀_라디오(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("01_synkbrief_radio_post.ipynb")

    def nums(self, text):
        return {(v, u) for k, v, u in self.n["extract_facts"](text) if k == "num"}

    def laws(self, text):
        return {v for k, v, u in self.n["extract_facts"](text) if k == "law"}

    def hold(self, words, brief):
        return self.n["fact_mismatches"](W(*words.split()), brief)["hold_publish"]

    def test_GB7_큰수를_반올림하지_않음(self):
        self.assertEqual(self.nums("1,234,561원"), {("1234561", "원")})
        self.assertTrue(self.hold("총 1,234,562원 이다", "총 1,234,561원"))
        self.assertTrue(self.hold("총 51,751,100명", "총 51,751,065명"))
        self.assertFalse(self.hold("총 3.50%", "총 3.5%"))
        self.assertFalse(self.hold("총 1억 2천만 원", "총 1억 2,000만 원"))
        self.assertEqual(self.nums("123456789012345678901원"), {("123456789012345678901", "원")})

    def test_GB8_단위가_다르면_잡음(self):
        brief = "자료 12. 신고는 12건이다."
        self.assertTrue(self.hold("신고는 12명이다.", brief))
        self.assertTrue(self.hold("신고는 12 명 이다.", brief))
        self.assertTrue(self.hold("신고는 12명이다.", "자료 12"))
        self.assertFalse(self.hold("신고는 12건이다.", brief))
        self.assertFalse(self.hold("신고는 12 건 이다.", brief))
        self.assertFalse(self.hold("자료 12 신고는 12건", brief))
        self.assertFalse(self.hold("예산은 3,500억 원이고 2026년 1월 22일에", "예산 3,500억 원, 2026년 1월 22일"))

    def test_GB9_법이름_뒤_긴_조사(self):
        for tail in ("", "은", "으로는", "에서는", "으로부터", "이라는", "에서부터", "상", "에도", "이다"):
            with self.subTest(tail):
                self.assertEqual(self.laws(f"근로기준법{tail} 정한다"), {"근로기준법"})
                self.assertEqual(self.laws(f"인공지능기본법{tail}"), {"인공지능기본법"})
        self.assertTrue(self.hold("이는 근로기준법으로는 안 된다", "저작권법을 본다"))
        self.assertFalse(self.hold("이는 근로기준법으로는 안 된다", "근로기준법을 본다"))
        for text in ("이 방법으로는", "사용방법에서는", "행정법원에서", "사단법인이"):
            self.assertEqual(self.laws(text), set(), text)

    def test_CB3_흔한_낱말은_수가_아님(self):
        for text in ("조사 위원회", "구조 개혁", "이사 일정", "그 사이 시간", "공사 일정", "구조 원인", "이사 시간", "공공 위원회"):
            with self.subTest(text):
                self.assertEqual(self.nums(text), set())
                self.assertFalse(self.hold(text, "아무 말"))
        self.assertEqual(self.nums("3 프로그램"), {("3", "")})
        self.assertEqual(self.nums("3 위원회"), {("3", "")})
        self.assertTrue(self.hold("위원 3 위원회", "위원 5"))     # 뒤 낱말이 단위처럼 시작해도 수를 건너뛰지 않는다
        self.assertEqual(self.nums("삼십 퍼센트가"), {("30", "%")})
        self.assertEqual(self.nums("이공이육년에"), {("2026", "년")})
        self.assertEqual(self.nums("오십명이라고 12개월간 30%다 5천만 원 2만명"), {("50", "명"), ("12", "개월"), ("30", "%"), ("50000000", "원"), ("20000", "명")})

    def test_GB11_용어는_코너와_문장을_안건넘(self):
        g = self.n["apply_glossary"]
        words = W("오픈", host="host_shared", corner="c1") + [{**w, "start": 9.0, "end": 9.4} for w in W("에이아이", host="host_shared", corner="c2")]
        self.assertEqual(g(words, {"OpenAI": ["오픈 에이아이"]}), (words, []))
        self.assertEqual([w["word"] for w in g(W("오픈", "에이아이는"), {"OpenAI": ["오픈 에이아이"]})[0]], ["OpenAI는"])
        for end in (".", "?", "!", ".”"):
            words = W("오픈" + end, "에이아이")
            self.assertEqual(g(words, {"OpenAI": ["오픈 에이아이"]}), (words, []))
        self.assertEqual([w["word"] for w in g(W("코랩.", "이", "기능은"), {"Colab": ["코랩"]})[0]], ["Colab.", "이", "기능은"])
        self.assertEqual([w["word"] for w in g(W("코랩", "이", "기능은"), {"Colab": ["코랩"]})[0]], ["Colab", "이", "기능은"])

    def test_GB10_맞는_낱말이_없으면_시간에_비례(self):
        f = self.n["split_script_report"]
        chunks = [(0.0, 200.0), (200.0, 400.0), (400.0, 600.0)]
        heard = [{"word": f"x{i}", "start": i * 6.0, "end": i * 6.0 + 1} for i in range(100)]
        script = " ".join(f"대본{i}" for i in range(90))
        parts, rep = f(script, heard, chunks)
        self.assertEqual([len(p.split()) for p in parts], [30, 30, 30])
        self.assertEqual((rep["method"], rep["warning"]), ("proportional", "low_alignment_confidence"))
        parts, rep = f("あ" * 300, heard, chunks)        # 띄어쓰기 없는 대본
        self.assertEqual([len(p) for p in parts], [100, 100, 100])
        self.assertTrue(rep["warning"])
        heard = [{"word": f"대본{i}", "start": i * 6.0, "end": i * 6.0 + 1} for i in range(10)]     # 앞부분만 맞음
        parts, rep = f(script, heard, chunks)
        self.assertEqual(" ".join(parts), script)
        self.assertTrue(all(parts))
        good = [{"word": f"대본{i}", "start": i * 6.6, "end": i * 6.6 + 1} for i in range(90)]
        self.assertIsNone(f(script, good, chunks)[1]["warning"])
        ja = "".join(chr(0x3042 + i % 80) for i in range(300))
        words = [{"word": ja[i * 10:i * 10 + 10], "start": i * 20.0, "end": i * 20.0 + 20} for i in range(30)]
        parts, rep = f(ja, words, chunks)
        self.assertEqual((("".join(parts), [len(p) for p in parts], rep["warning"])), (ja, [100, 100, 100], None))

    def test_CB13_조각을_어절로_되돌림(self):
        f = self.n["map_to_script"]
        it = lambda *xs: [{"word": w, "start": float(i), "end": i + 0.5} for i, w in enumerate(xs)]
        out = f("“학교에서, 배운다.” - 그래!", it("학교", "에서", "배운", "다", "그래"))
        self.assertEqual([(w["word"], w["start"], w["end"]) for w in out], [("“학교에서,", 0.0, 1.5), ("배운다.”-", 2.0, 3.5), ("그래!", 4.0, 4.5)])
        self.assertEqual([w["word"] for w in f("비율은 20%다.", it("비율", "은", "20다"))], ["비율은", "20%다."])
        ja = "これは日本語の文です。そしてこれもとても長い文章です。"
        self.assertEqual([w["word"] for w in f(ja, it("これは", "日本語の文です", "そしてこれもとても長い文章です"))], ["これは", "日本語の文です。", "そしてこれもとても長い文章です。"])
        self.assertEqual(len(f("가 나 다", it("가", "다"))), 3)
        self.assertIn("학교에서 배운다.", self.n["make_srt"](f("학교에서 배운다.", it("학교", "에서", "배운다"))))


@unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
class 회귀_후반(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("02_pulse_post_studio.ipynb")

    def test_GB12_나중에_들어온_손도_잡음(self):
        ns = {**self.n, "np": np, "cv2": types.SimpleNamespace(imread=lambda p: p)}
        tree = ast.parse(nbs.POST_RUN)
        for node in tree.body:
            if isinstance(node, ast.FunctionDef) and node.name in ("find_seeds", "track_seeds") or isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "MAX_SEEDS":
                exec(compile(ast.Module([node], []), "post", "exec"), ns)
        face, hand = [10, 10, 60, 60], [100, 100, 150, 150]
        ns["detect_boxes"] = lambda f, text: [face] if int(f) < 12 else [face, hand]
        found = ns["find_seeds"]([str(i) for i in range(24)], "t", True)
        self.assertEqual([i for i, _ in found], [0, 6, 12, 18])
        self.assertEqual(len(ns["find_seeds"]([str(i) for i in range(24)], "t", False)), 1)
        masks, calls = [np.zeros((200, 200), bool) for _ in range(24)], []

        def track(start, boxes):
            calls.append((start, boxes))
            for x0, y0, x1, y1 in boxes:
                for m in masks[0 if boxes[0] == face else 12:]:
                    m[y0:y1, x0:x1] = True
        seeds = ns["track_seeds"](found, masks, track)
        self.assertEqual(calls, [(0, [face]), (12, [hand])])
        self.assertTrue(masks[20][120, 120])
        self.assertEqual([s["frame"] for s in seeds], [0, 12])
        ns["detect_boxes"] = lambda f, text: []
        with self.assertRaises(RuntimeError):
            ns["find_seeds"](["0"], "t", True)

    def test_GB13_움직이는_손과_재등장은_남김(self):
        f = self.n["drop_intermittent_blobs"]

        def clip(boxes):
            out = []
            for t in range(20):
                m = np.zeros((600, 900), bool)
                m[:300, :200] = True
                if t in boxes:
                    x = boxes[t]
                    m[350:550, x:x + 200] = True
                out.append(m)
            return out
        fast = {t: 210 + (t - 5) * 60 for t in range(5, 15)}           # 빠르게 지나가는 손
        twice = {t: 400 for t in [*range(2, 8), *range(12, 18)]}       # 두 번 나오는 손
        for boxes in (fast, twice):
            src = clip(boxes)
            out, removed = f(src)
            self.assertEqual(removed, [])
            self.assertTrue(all((a == b).all() for a, b in zip(src, out)))
        self.assertEqual(len(f(clip({t: 400 for t in (2, 6, 10, 14)}))[1]), 1)
        src = clip({t: 400 for t in (2, 6, 10, 14)})
        f(src)
        self.assertTrue(src[2][400, 450])                # 받은 마스크는 바꾸지 않는다

    def test_GB14_메모리_한도(self):
        ram, share, avail = self.n["mask_ram_bytes"], self.n["RAM_SHARE"], 12 * 2**30
        self.assertGreater(ram(192, 2160, 3840), avail * share)        # 4K 8초는 무료 런타임에서 거절
        self.assertLess(ram(240, 1080, 1920), avail * share)           # 1080p 10초는 된다
        self.assertLessEqual(share, 0.6)
        self.assertGreater(self.n["available_ram"](), 0)
        self.assertNotIn("bgr = [", nbs.POST_RUN)


class 회귀_검수(Base):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("03_gpu_quality_gate.ipynb")

    def test_GB16_적은_컷을_남김(self):
        f = self.n["merge_cuts"]
        self.assertEqual(f([1.067, 5.0], [1.0]), [1.0, 5.0])
        self.assertEqual(f([1.1], [1.0]), [1.0])
        self.assertEqual(f([1.11], [1.0]), [1.0, 1.11])
        self.assertEqual(f([], [2.0]), [2.0])
        self.assertTrue(self.n["speech_cut_hits"](f([1.067], [1.0]), [(0.5, 1.472)]))

    def test_GB17_얼굴을_적게_찾으면_확인(self):
        f = lambda seen, total, s=0.9: self.n["face_verdict"](self.n["face_summary"]([(i, s if i < seen else None) for i in range(total)]))
        self.assertEqual(f(1, 20)[:2], ("확인", "low_face_coverage"))
        self.assertEqual(f(9, 20)[:2], ("확인", "low_face_coverage"))
        self.assertEqual(f(10, 20)[:2], ("통과", "face_identity"))
        self.assertEqual(f(0, 20)[:2], ("확인", "face_not_detected"))
        self.assertEqual(f(1, 20, 0.1)[0], "걸림")
        self.assertEqual(self.n["face_verdict"](self.n["face_summary"]([(0, 0.9), (1, 0.6)]))[1], "face_identity_drop")

    @unittest.skipIf(np is None, "numpy 없음")
    def test_GB18_VAD_두_모양(self):
        def two(x):
            assert x.ndim == 2 and x.shape[1] % 512 == 0
            return np.ones((1, x.shape[1] // 512), np.float32)

        def one(x):
            assert x.ndim == 1 and x.shape[0] % 512 == 0
            return np.ones((x.shape[0] // 512, 1), np.float32)
        for model in (one, two):
            self.assertEqual(self.n["vad_probs"](model, np.zeros(1000, np.float32)).shape, (2,))

    @unittest.skipIf(np is None or not importlib.util.find_spec("faster_whisper"), "faster_whisper 없음")
    def test_GB18_실제_VAD(self):
        from faster_whisper.vad import get_vad_model
        self.assertEqual(len(self.n["vad_probs"](get_vad_model(), np.zeros(16000, np.float32))), 32)

    def test_GB19_입을_못재면_확인(self):
        f, ok = self.n["lip_verdict"], {"stuck": False, "sec": 0.1}
        sync = {"corr": 0.5, "best": 0.5, "lagSec": 0.0}
        full = [0.1] * 18
        self.assertEqual(f(ok, None, [True] * 18, full, False)[:2], ("확인", "insufficient_lip_frames"))
        self.assertEqual(f(ok, sync, [True] * 18, full, False)[:2], ("통과", "lip"))
        self.assertEqual(f(None, sync, [True] * 18, full, False)[1], "lip_not_measured")
        self.assertEqual(f(ok, sync, [False] * 18, full, False)[1], "lip_not_measured")
        self.assertEqual(f({"stuck": True}, None, [True] * 18, full, False)[0], "걸림")
        self.assertEqual(f({"stuck": True}, None, [True] * 18, full, True)[0], "확인")
        self.assertEqual(f(ok, sync, [True] * 20, [0.1] * 5 + [None] * 15, False)[1], "low_face_coverage")
        self.assertEqual(f(ok, {"corr": 0.1, "best": 0.6, "lagSec": 0.2}, [True] * 18, full, False)[1], "lip_sync_shift")

    def test_GB15_시작시각_차이(self):
        f = self.n["video_offset"]
        self.assertEqual((f("0.500000", "0.000000"), f("0.0", "0.0"), f("N/A", "0"), f(None, None), f("1.0", "1.0")), (0.5, 0.0, 0.0, 0.0, 0.0))

    def nb(self, r, *until):
        """검수 노트북을 작업 정의까지 실행한 이름칸. 단계를 돌리는 줄은 빼고 돌린다."""
        ns = {"__name__": "nb"}
        with 모델없음(self), contextlib.redirect_stdout(io.StringIO()):
            for cell in nbs.build_notebook("03_gpu_quality_gate.ipynb")["cells"]:
                if cell["cell_type"] == "code" and cell["metadata"]["tags"] != ["finalize"]:
                    src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix())
                    exec(compile(re.sub(r"(?m)^run_pipeline\(.*$", "", src), "qa", "exec"), ns)
        self.addCleanup(ns["release_lock"])
        return ns

    @unittest.skipIf(np is None or cv2 is None or not shutil.which("ffmpeg"), "numpy, cv2나 ffmpeg 없음")
    def test_GB15_영상이_늦게_시작해도_소리와_맞음(self):
        v = self.src / "late.mkv"
        # 소리는 0초부터, 영상은 0.5초부터. 파일 시각 1.5초에 화면이 검정에서 하양으로 바뀌고 그 순간 소리가 난다.
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=black:s=64x64:r=30:d=1", "-f", "lavfi", "-i", "color=white:s=64x64:r=30:d=1",
                        "-f", "lavfi", "-i", "sine=440:r=16000:d=2.5", "-filter_complex", "[0][1]concat=n=2:v=1[a];[a]setpts=PTS+0.5/TB[v];[2]volume=0:enable='lt(t,1.5)'[s]",
                        "-map", "[v]", "-map", "[s]", "-fps_mode", "passthrough", "-c:v", "ffv1", "-c:a", "pcm_s16le", str(v)], check=True)
        r = j.prepare_qa([v], confirmed=True, ccu=FREE)
        ns = self.nb(r)
        frames = list(ns["read_video"](ns["JOB"] / ns["VIDEOS"][0], 64))
        self.assertAlmostEqual(len(frames), 60, delta=1)
        cut = next(t for t, f in frames if f.mean() > 128)
        x = ns["get_audio"](ns["VIDEOS"][0])
        sound = int(np.argmax(np.abs(x) > 0.02)) / 16000
        self.assertAlmostEqual(cut, 1.0, delta=0.05)
        self.assertAlmostEqual(sound, cut, delta=0.05)

    @unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
    def test_CB6_단계_머리에서_터져도_확인에_남음(self):
        self.file("얼굴/a.png")
        r = j.prepare_qa([self.file("a.mp4"), self.file("b.mp4")], self.src / "얼굴", self.file("s.txt", "글"), confirmed=True, ccu=FREE)
        with 모델없음(self):
            ns = {"__name__": "nb"}
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                for cell in nbs.build_notebook("03_gpu_quality_gate.ipynb")["cells"][1:]:
                    exec(compile("".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix()), "qa", "exec"), ns)
        rep = json.loads((Path(r["job_dir"]) / "outputs/qa_report.json").read_text(encoding="utf-8"))
        got = {(x["video"], x["step"]) for x in rep["확인"] if x["item"] == "step_failed"}
        self.assertEqual(got, {(v, s) for v in ("a.mp4", "b.mp4") for s in ("face", "speech", "lip", "align")})
        self.assertTrue(all(x["reason"] for x in rep["확인"]))
        self.assertEqual({x["step"] for x in rep["확인"] if x["item"] == "not_measured"}, {"video_basics"})
        self.assertEqual(rep["통과"], [])


class 회귀_패턴(Base):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("05_synk_pattern_and_finetune.ipynb")

    def test_GB20_잡음은_무리가_아님(self):
        post = {"type": "post", "metrics": {}, "multiple": 9, "verdict": "보통"}
        out = self.n["summarize_clusters"]([post] * 7, [0, 1, 2, -1, -1, -1, -1])
        self.assertEqual([x["cluster"] for x in out], [0, 1, 2])
        self.assertEqual(self.n["summarize_clusters"]([post], [-1]), [])

    @unittest.skipIf(np is None, "numpy 없음")
    def test_GB20_보고에는_잡음_수만(self):
        r = j.prepare_pattern(repo=가짜저장소(self.dir / "repo"), ccu=FREE)
        ns = {"__name__": "nb"}
        with 모델없음(self), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            for cell in nbs.build_notebook("05_synk_pattern_and_finetune.ipynb")["cells"][1:]:
                src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix())
                src = src.replace("def charts(", "cluster = lambda X: ([0, 1, 2] + [-1] * (len(X) - 3), 'hdbscan')\n\n\ndef charts(")
                exec(compile(src, "nb", "exec"), ns)
        out = Path(r["job_dir"]) / "outputs"
        ins = json.loads((out / "insights.json").read_text(encoding="utf-8"))
        self.assertEqual(([x["cluster"] for x in ins["clusters"]], ins["noise_count"]), ([0, 1, 2], ins["records"] - 3))
        md = (out / "insights_report.md").read_text(encoding="utf-8")
        self.assertNotIn("-1번 무리", md)
        self.assertIn("3무리", md)

    def test_GB21_같은_첫질문은_한쪽에만(self):
        f = self.n["split_train_val"]
        row = lambda q, s="s", a="a": {"messages": [{"role": "system", "content": s}, {"role": "user", "content": q}, {"role": "assistant", "content": a}]}
        for q in ("hello", "foo", "bar", "질문", "x"):
            train, val = f([row(q, "s1"), row(q, "s2"), row(f" {q.upper()} ", "s3")])
            self.assertEqual((len(train), val), (3, []))
        for a in range(40):
            rows = [row(f"q{a}", "s1"), row(f"q{a}", "s2"), row(f"w{a}")]
            train, val = f(rows)
            q = lambda rs: {r["messages"][1]["content"] for r in rs}
            self.assertTrue(train and val)
            self.assertEqual((q(train) & q(val), len(train) + len(val)), (set(), 3))
        self.assertEqual(f([]), ([], []))
        self.assertTrue(f([row("a"), row("b")], ratio=1.0)[0])

    def test_GB22_GGUF는_작업폴더에서만(self):
        work, since = self.dir / "work", time.time() - 5
        f = self.n["find_gguf"]
        work.mkdir()
        (self.dir / "남의.gguf").write_bytes(b"x" * 999)
        self.assertIsNone(f(work, since))
        for rel, size in (("gguf/a.gguf", 10), ("gguf_gguf/b.gguf", 50), ("llama.cpp/models/vocab.gguf", 500), ("old.gguf", 900)):
            p = work / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(b"x" * size)
        os.utime(work / "old.gguf", (1, 1))
        self.assertEqual(f(work, since).name, "b.gguf")
        self.assertNotIn('Path(".")', nbs.PATTERN_RUN)
        self.assertIn("find_gguf(WORK, STARTED)", nbs.PATTERN_RUN)


class 재검수_공통(Base):
    def test_GA1_이어쓴_전화번호(self):
        for t in ("0212345678", "021234567", "0311234567", "03112345678", "01012345678", "0101234567", "07012345678", "(02)12345678", "02-12345678", "02-1234-5678"):
            with self.subTest(t):
                self.assertEqual(c.find_sensitive(f"문의 {t} 입니다"), {"phone": 1})
                self.assertNotIn(t[-4:], c.mask_sensitive(f"문의{t}번")[0])
        for t in ("12.0212345678", "0.01012345678", "1766700000000", "3,021,234,567", "20261204", "00212345678901"):
            self.assertEqual(c.find_sensitive(t), {}, t)
        repo = 가짜저장소(self.dir / "repo", "문의 0212345678 과 021234567")
        blob = j.export_sanitized_analytics_dataset(repo, mode="finetune_prepare")
        self.assertNotIn("21234567", blob["dataset"] + blob["chatml"])

    def test_GC9_한글_계정(self):
        for t in ("@가나다채널", "문의는@가나다채널", "@abc_1.x", "좋다.@가나", "@монгол", "＠가나다", "@ab-cd"):
            got = j._clean(f"글 {t} 끝", {})
            self.assertIn("[계정 가림]", got)
            self.assertNotRegex(got, "[@＠]|가나|монгол|cd")
        repo = 가짜저장소(self.dir / "repo", "@가나다채널")
        card = self.file("c.json", json.dumps([{"title": "t", "summary": "요약 @다라마채널 끝"}], ensure_ascii=False))
        r = j.export_sanitized_analytics_dataset(repo, [card])
        self.assertNotRegex(r["dataset"], "가나다채널|다라마채널")
        with patch.object(j, "_clean", lambda text, counts, limit=300: text if isinstance(text, str) else None), self.assertRaisesRegex(c.SafetyError, "handle"):
            j.export_sanitized_analytics_dataset(repo)

    def nb(self, *cells, ascii=False, **extra):
        value = {"cells": [{"cell_type": k, "source": s.splitlines(True), "metadata": {}, **({"outputs": [], "execution_count": None} if k == "code" else {})} for k, s in cells],
                 "metadata": {}, "nbformat": 4, "nbformat_minor": 5, **extra}
        return self.file("n.ipynb", json.dumps(value, ensure_ascii=ascii, indent=1))

    def test_CC1_GC8_노트북은_풀어서_검사(self):
        check = lambda p: c.validate_public_safety([p], True, code=True)
        check(self.nb(("code", "try:\n    x = 1\nexcept Exception as e:\n    pass\nwith open(p) as f:\n    pass\nif x:\n    pass\n"), ("markdown", "# 제목:\n")))
        check(self.nb(("code", "!pip install -q hf_transfer\n@torch.no_grad()\ndef f(a, b):\n    return a @ b.mean()\n"), ("code", "%%bash\nls /content/x\n")))
        for src in ("비밀번호 = 'abcd1234'", "x = 'editor @ example.com'", f"k = '{FAKE['sk']}'", "# 문의 editor@example.com", "!echo editor@example.com"):
            for ascii in (False, True):
                for kind in ("code", "markdown"):
                    with self.subTest(src=src, ascii=ascii, kind=kind), self.assertRaises(c.SafetyError):
                        check(self.nb((kind, src), ascii=ascii))
        for bad in ({"metadata": {"password": "abcd1234"}}, {"metadata": {"x": ["hong@example", ".com"]}}):
            with self.assertRaises(c.SafetyError):
                check(self.nb(("code", "x = 1"), **bad))
        with self.assertRaises(c.SafetyError):
            check(self.file("broken.ipynb", '{"cells": ['))

    def test_GC8_파이썬은_보내는_그대로(self):
        ok = ("@torch.no_grad()\ndef f(a, b):\n    return a @ b.mean()\n", "a @= b.mean()", "!pip install x\n@app.route('/x')\ndef f(): pass")
        for i, src in enumerate(ok):
            c.validate_public_safety([self.file(f"ok{i}.py", src)], True, code=True)
        for i, src in enumerate(("x = 'editor @ example.com'", "# editor @ example.com", "x = \"\"\"a\neditor@example.com\"\"\"", "def (\n@ editor @ example.com", "x = f'editor @ example.com {a @ b.mean()}'")):
            with self.subTest(src), self.assertRaises(c.SafetyError):
                c.validate_public_safety([self.file(f"bad{i}.py", src)], True, code=True)

    def test_GC8_검사한_글을_그대로_보냄(self):
        sent = []
        with patch.object(cli.remote_client, "load_access_token", return_value=rc.AccessToken("t" * 20)), \
                patch.object(cli.remote_client, "run_remote_job", lambda cl, gpu, timeout, **kw: sent.append(kw) or {"ok": True, "cleanup": "deleted", "runtime_id": "r"}):
            self.assertEqual(self.run_cli("원격", "실행", self.file("a.py", "x = 1\r\n"), "--공개안전확인")[0], 0)
            p = self.nb(("code", "x = 1"))
            self.assertEqual(self.run_cli("원격", "실행", p, "--공개안전확인")[0], 0)
            for bad in (self.file("b.py", "x = 'editor @ example.com'"), self.nb(("code", "비밀번호 = 'abcd1234'"), ascii=True)):
                self.assertEqual(self.run_cli("원격", "실행", bad, "--공개안전확인")[0], 2)
        self.assertEqual(sent[0], {"code": "x = 1\n"})
        self.assertEqual(len(sent), 2)

    def test_CC2_CC5_오탐(self):
        for t in ("pip install hf_transfer", "import hf_tokenizer", "hf_pipeline = 1", "hf_datasets", '{"averageWatchSeconds": 12.9501011234567}'):
            self.assertEqual(c.find_sensitive(t), {}, t)
        self.assertEqual(c.find_sensitive(FAKE["hf"]), {"api_key": 1})
        self.assertEqual(c.find_sensitive(FAKE["rrn"]), {"resident_number": 1})

    def test_GC6_파일이름(self):
        for name in ("editor" + "@example.com.wav", "01012345678.wav", "02-1234-5678.wav", FAKE["sk"] + ".wav", "０１０-1234-5678.wav"):
            with self.subTest(ascii(name)), self.assertRaisesRegex(c.SafetyError, "파일 이름") as e:
                j.prepare_radio([self.wav(name)], confirmed=True, ccu=FREE)
            self.assertNotIn("1234", str(e.exception))
        self.assertEqual(self.jobs(), [])
        b = j.JobBuilder("라디오")
        with self.assertRaises(c.SafetyError):           # 앞 검사를 거치지 않아도 담는 자리에서 막는다
            b.add(self.src / ("editor" + "@example.com.wav"), "corner")
        self.assertEqual(list(b.dir.rglob("*")), [])

    def test_GC7_올라간_바이트를_검사(self):
        real = c.validate_public_safety
        brief, gloss = self.file("brief.md", "깨끗하다"), self.file("g.json", "{}")

        def swap(path, text):
            def f(*a, **k):
                out = real(*a, **k)
                path.write_text(text, encoding="utf-8")  # 검사 직후 다른 편집기가 저장
                return out
            return f
        with patch.object(c, "validate_public_safety", swap(brief, f"연락처 {FAKE['mail']}")), self.assertRaisesRegex(c.SafetyError, "brief.md"):
            j.prepare_radio([self.wav()], brief, confirmed=True, ccu=FREE)
        with patch.object(c, "validate_public_safety", swap(gloss, json.dumps({FAKE["mail"]: ["오타"]}))), self.assertRaises(c.SafetyError):
            j.prepare_radio([self.wav("w.wav")], glossary=gloss, confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])

    def test_GC11_깨진응답_안내와_동작(self):
        self.run_cli("열렸나", "--응답", '{"currentBalance": 9, "eligibleGpus": ["T4", "A100"]}')
        before = (c.state_dir() / "ccu_snapshot.json").read_bytes()
        code, out, _ = self.run_cli("열렸나", "--응답", "<html>로그인</html>")
        self.assertEqual(code, 1)
        self.assertIn("응답이 깨져 저장하지 않았습니다(직전 저장본 유지)", out)
        self.assertIn("유료 코랩이 열렸다", out)
        self.assertNotIn("무료 T4로 본다", out)
        self.assertEqual((c.state_dir() / "ccu_snapshot.json").read_bytes(), before)
        d = json.loads(self.run_cli("열렸나", "--응답", "x", "--json")[1])
        self.assertEqual((d["saved"], d["kept_snapshot"]["paidUnlocked"]), (False, True))
        self.assertEqual(self.run_cli("열렸나", "--초기화")[0], 2)
        self.assertFalse(c.load_ccu_snapshot()["paidUnlocked"])

    def test_GC12_빈_GPU목록(self):
        c.save_ccu_snapshot(c.parse_ccu_info({"currentBalance": 50, "eligibleGpus": [], "ineligibleGpus": []}))
        for gpu in ("a100", "l4"):
            self.assertEqual(c.resolve_gpu_plan(gpu, c.load_ccu_snapshot(), ["mask"])["reason"], "gpu_not_eligible")
        self.assertEqual(c.resolve_gpu_plan("auto", c.load_ccu_snapshot(), j.POST_STEPS)["gpu"], "T4")
        self.assertEqual(self.run_cli("원격", "실행", self.file("a.py", "x=1"), "--공개안전확인", "--gpu", "a100")[0], 2)
        c.save_ccu_snapshot(c.parse_ccu_info({"currentBalance": 50}))       # 목록이 아예 없던 응답은 제한을 모르는 것
        self.assertEqual(c.resolve_gpu_plan("a100", c.load_ccu_snapshot(), ["mask"])["status"], "OK")

    def test_GC13_시간만큼_잔액(self):
        run = lambda gpu, sec, *x: self.run_cli("원격", "실행", self.file("a.py", "x=1"), "--공개안전확인", "--gpu", gpu, "--시간", sec, *x)
        c.save_ccu_snapshot(c.parse_ccu_info({"currentBalance": 7.5, "eligibleGpus": ["T4", "L4", "A100"]}))
        code, out, _ = run("a100", 3600, "--json")
        d = json.loads(out)
        self.assertEqual((code, d["reason"], d["estimated_ccu"]), (2, "insufficient_balance", 15.0))
        self.assertEqual(json.loads(run("l4", 7200, "--json")[1])["estimated_ccu"], 10.0)
        for gpu, sec in (("a100", 1800), ("t4", 36000), ("auto", 36000)):     # 잔액은 되어, 토큰이 없다는 다음 단계까지 간다
            code, _, err = run(gpu, sec)
            self.assertEqual(code, 1)
            self.assertIn("TOKEN", err)
        self.assertIn("1초 이상", run("t4", 0)[2])


class 재검수_원격(Base):
    job = 원격.job

    def serve(self, handler):
        import http.server
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        srv.daemon_threads, srv.block_on_close = True, False
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        return f"http://127.0.0.1:{srv.server_port}"

    def test_GC10_내PC는_프록시를_안거침(self):
        import http.server
        seen = {"direct": [], "proxy": []}

        def maker(name):
            class H(http.server.BaseHTTPRequestHandler):
                def do_POST(self):
                    seen[name].append(self.headers.get("Authorization"))
                    self.rfile.read(int(self.headers.get("Content-Length") or 0))
                    self.send_response(200)
                    self.send_header("Content-Length", "2")
                    self.end_headers()
                    self.wfile.write(b"{}")

                def log_message(self, *a):
                    pass
            return H
        direct, proxy = self.serve(maker("direct")), self.serve(maker("proxy"))
        with patch.dict(os.environ, {"http_proxy": proxy, "no_proxy": "x.invalid"}):
            self.assertEqual(rc.urllib_transport(direct + "/mcp", {"Authorization": "Bearer x"}, b"{}", 5)[2], b"{}")
        self.assertEqual(seen, {"direct": ["Bearer x"], "proxy": []})

    def test_GC14_하트비트가_와도_제때_끊음(self):
        import http.server

        class H(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.send_response(500 if self.path == "/err" else 200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                try:
                    for _ in range(80):
                        self.wfile.write(b"3\r\n:\n\n\r\n")
                        self.wfile.flush()
                        time.sleep(0.1)
                except OSError:
                    pass

            def log_message(self, *a):
                pass
        base = self.serve(H)
        for path in ("/mcp", "/err"):
            t = time.monotonic()
            with self.subTest(path), self.assertRaises(TimeoutError):
                rc.urllib_transport(base + path, {}, b"{}", 0.6)
            self.assertLess(time.monotonic() - t, 3)
        fake, real = 가짜서버(), rc.urllib_transport

        def transport(url, headers, body, timeout):
            return real(base + "/mcp", headers, body, timeout) if b'"execute_code"' in body else fake(url, headers, body, timeout)
        t = time.monotonic()
        r = rc.run_remote_job(rc.ColabMcpClient(fake.TOKEN, transport=transport), code="print(1)", timeout=1, log=lambda s: None, sleep=lambda s: None)
        self.assertLess(time.monotonic() - t, 4)
        self.assertEqual((r["ok"], r["cleanup"], fake.names()[-1]), (False, "deleted", "delete_runtime"))

    def test_GC1_남의_런타임은_안지움(self):
        other = {"name": "runtimes/B", "runtimeSpec": {"accelerator": "T4"}}
        s = 가짜서버({"create_runtime": [OSError("끊김")], "list_runtimes": [{"runtimes": []}, {"runtimes": [other]}]})
        r = self.job(s)
        self.assertEqual((r["ok"], r["cleanup"], r["runtime_id"]), (False, "uncertain_manual_check_required", None))
        self.assertEqual(r["warnings"][0]["candidates"], ["runtimes/B"])
        self.assertNotIn("delete_runtime", s.names())
        self.assertIn("runtimes/B", self.logs[0])


class 재검수_준비(Base):
    def test_GC5_공개한_작업은_안지움(self):
        real = j.JobBuilder.finish

        def published(b, plan, options):
            real(b, plan, options)
            raise KeyboardInterrupt
        with patch.object(j.JobBuilder, "finish", published), self.assertRaises(KeyboardInterrupt):
            j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.assertTrue((self.jobs()[0] / "manifest.json").exists())
        self.assertTrue((self.jobs()[0] / "inputs/input_001.mp4").exists())

    def test_GC5_기록을_쓸때는_아직_공개전(self):
        seen = []
        with patch.object(c, "append_usage", lambda rec: seen.append([list(p.glob("manifest.json")) for p in self.jobs()])):
            j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        self.assertEqual(seen, [[[]]])

    def test_GC15_빈칸이_실제값을_안가림(self):
        pub = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=3)
        rows = [{"kind": "화면", "post": "p", "point": "24h", "metrics": {"earlyRetention3sPct": 42}},
                {"kind": "화면", "post": "p", "point": "24h", "metrics": {"earlyRetention3sPct": None, "reach": 5}},
                {"kind": "판정", "post": "p", "point": "24h", "publishedAt": pub.isoformat(), "brand": "LAB", "folder": "LAB_a", "metrics": {"views": 1}}]
        self.assertEqual(j._post_records(rows, pub - dt.timedelta(days=1), {})[0]["metrics"], {"views": 1, "reach": 5, "earlyRetention3sPct": 42})

    def test_GC16_잘린_WAV(self):
        p = self.wav("a.wav", 1)
        data = p.read_bytes()
        self.assertEqual(j.wav_info(p), {"rate": 48000, "frames": 48000})
        for cut in (len(data) // 2, len(data) - 1, len(data) - 4, 44):
            with self.subTest(cut), self.assertRaisesRegex(c.ColabError, "잘렸다"):
                j.wav_info(self.file("cut.wav", data[:cut]))
        with self.assertRaises(c.ColabError):
            j.prepare_radio([self.file("cut.wav", data[:-100])], confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])
        self.assertEqual(j.wav_info(self.file("tail.wav", data + b"LIST\4\0\0\0abcd"))["frames"], 48000)

    def test_CB6_U2028(self):
        repo = 가짜저장소(self.dir / "repo", "앞\u2028뒤\u0085끝")
        r = j.export_sanitized_analytics_dataset(repo)
        self.assertEqual((r["report"]["skipped_lines"], r["report"]["by_type"]["post"]), (1, 14))

    def test_만든_차례가_같은_초라도_갈림(self):
        a, b = (j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)["manifest"]["created_at"] for _ in range(2))
        self.assertLess(a, b)


class 재검수_회수(Base):
    setUp, result, rec = 회수.setUp, 회수.result, 회수.rec

    def test_GC2_조합된_보호경로(self):
        for rel in ("SYNK_금고/report.json", "a/SYNK_원본창고_2/x.json", "SYNK_복원/x", "SYNK_서버백업/x", "SYNK_보안/x"):
            self.result({rel: b"x"})
            guard = self.dst / rel
            guard.parent.mkdir(parents=True, exist_ok=True)
            guard.write_bytes(b"old")
            with self.subTest(rel):
                self.assertEqual(self.rec("--덮어쓰기")[0], 2)
                self.assertEqual(guard.read_bytes(), b"old")
            shutil.rmtree(self.job / "outputs")

    def test_GC4_받을곳의_같은이름_파일을_안건드림(self):
        self.result()
        self.dst.mkdir()
        mine = self.dst / ".synk_recover.lock"
        mine.write_bytes(b"mine")
        self.assertEqual(self.rec()[0], 0)
        self.assertEqual(mine.read_bytes(), b"mine")
        self.assertTrue(j.recover_lock_path(self.dst).is_relative_to(c.state_dir() / "locks"))
        self.assertEqual([p for p in c.state_dir().rglob("*") if p.suffix == ".lock" or p.name == "recover_journal.json"], [])

    def crash(self, stop_at, overwrite=True):
        """목적지에서 stop_at번째 이름 바꾸기 직후 프로세스가 통째로 죽은 것처럼 만든다(되돌리기도 못 돈다)."""
        n, real = [0], {"replace": os.replace, "rename": os.rename, "link": os.link}

        def wrap(name):
            def f(a, b, *x, **k):
                out = real[name](a, b, *x, **k)
                if str(self.dst) in str(b):
                    n[0] += 1
                    if n[0] == stop_at:
                        raise KeyboardInterrupt
                return out
            return f
        with patch.object(j, "_rollback", lambda *a: False), contextlib.ExitStack() as stack:
            for name in real:
                stack.enter_context(patch.object(j.os, name, wrap(name)))
            try:
                j.recover(self.id, self.dst, overwrite=overwrite)
                return False
            except KeyboardInterrupt:
                return True

    def files(self):
        return {p.name: p.read_bytes() for p in self.dst.rglob("*") if p.is_file()}

    def old(self):
        shutil.rmtree(self.dst, ignore_errors=True)
        self.dst.mkdir()
        (self.dst / "qa_report.json").write_bytes(b"old")

    def test_GC3_죽은뒤_다음_회수가_되돌림(self):
        self.result()
        want = {"qa_report.json": b"{}", "한글.words.json": b"w"}
        for stop_at in (1, 2, 3):                        # 백업, 새 파일 하나, 새 파일 둘
            with self.subTest(stop_at):
                self.old()
                self.assertTrue(self.crash(stop_at))
                self.assertTrue(j.recover_journal_path(self.dst).exists())
                self.assertEqual(self.rec()[0], 1)       # 덮어쓰기 없이 부르면 옛 파일만 되돌리고 멈춘다
                self.assertEqual(self.files(), {"qa_report.json": b"old"})
                self.assertTrue(self.crash(stop_at))
                self.assertEqual(self.rec("--덮어쓰기")[0], 0)
                self.assertEqual(self.files(), want)
                self.assertFalse(j.recover_journal_path(self.dst).exists())
        self.old()
        self.assertFalse(self.crash(4))
        shutil.rmtree(self.dst)
        self.assertTrue(self.crash(1, overwrite=False))  # 새로 받다가 죽어도 다음 회수가 처음부터 다시 된다
        self.assertEqual(self.rec()[0], 0)
        self.assertEqual(self.files(), want)

    def test_GC3_복사하다_죽으면_임시파일만_치움(self):
        self.result()
        self.old()
        with patch.object(j, "_rollback", lambda *a: False), patch.object(j, "_place", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            j.recover(self.id, self.dst, overwrite=True)
        self.assertEqual(self.rec()[0], 1)
        self.assertEqual(self.files(), {"qa_report.json": b"old"})
        with patch.object(j, "_rollback", lambda *a: False), patch.object(j.c, "sha256_file", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            j._copy_outputs([(self.job / "outputs/qa_report.json", self.dst / "n.json", "0" * 64, "n.json")], False, {"job_id": self.id, "workflow": "qa"}, {}, {"copied": []},
                            j.recover_journal_path(self.dst))
        self.assertEqual(len(self.files()), 2)
        self.assertEqual(self.rec("--덮어쓰기")[0], 0)
        self.assertEqual(sorted(self.files()), ["qa_report.json", "한글.words.json"])

    def test_GC3_사람이_새로_둔_파일은_안덮음(self):
        self.result()
        self.old()
        self.assertTrue(self.crash(1))                   # 옛 파일이 .bak로 옮겨진 직후
        self.assertFalse((self.dst / "qa_report.json").exists())
        (self.dst / "qa_report.json").write_bytes(b"new by hand")
        self.assertEqual(self.rec()[0], 1)
        files = self.files()
        self.assertEqual(files.pop("qa_report.json"), b"new by hand")
        self.assertEqual(list(files.values()), [b"old"])

    def test_GC3_다끝난뒤_백업만_남은_경우(self):
        self.result()
        self.old()
        with patch.object(j, "_finish_journal", lambda *a: None):
            self.assertEqual(self.rec("--덮어쓰기")[0], 0)
        self.assertTrue(list(self.dst.rglob("*.bak")))
        self.assertEqual(self.rec("--덮어쓰기")[0], 0)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"{}")
        self.assertEqual(list(self.dst.rglob("*.bak")), [])
        j.recover_journal_path(self.dst).write_text("{", encoding="utf-8")       # 못 읽는 기록은 어림하지 않고 멈춘다
        self.assertEqual(self.rec("--덮어쓰기")[0], 1)
        self.assertEqual((self.dst / "qa_report.json").read_bytes(), b"{}")


class 재검수_노트북(Base):
    NAME = 회귀_노트북.NAME
    setUp, setup_cell, lock, stops = 회귀_노트북.setUp, 회귀_노트북.setup_cell, 회귀_노트북.lock, 회귀_노트북.stops

    def test_GB1_늦게_본쪽이_새잠금을_안지움(self):
        spaces = []
        for i in range(2):
            ns = self.setup_cell()
            ns["release_lock"]()
            ns["RUNTIME_ID"], ns["LOCK_TOKEN"] = f"런타임{i}", f"열쇠{i}"
            spaces.append(ns)
        a, b = spaces
        path = self.lock(time.time() - 7200)
        real = b["take_over"]

        def late(p):                                     # B가 만료를 확인한 직후 A가 먼저 잡는다
            a["acquire_lock"](self.job)
            return real(p)
        b["take_over"] = late
        with self.assertRaisesRegex(Exception, "다른 런타임"):
            b["acquire_lock"](self.job)
        self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["token"], "열쇠0")
        # B가 만료 잠금을 읽은 뒤 A가 끝까지 바꿔 끼운 경우
        path = self.lock(time.time() - 7200)
        reads, orig = [0], b["read_lock"]

        def read(p):
            out = orig(p)
            reads[0] += 1
            if reads[0] == 1:
                a["acquire_lock"](self.job)
            return out
        b["read_lock"] = read
        self.assertFalse(real(path))
        b["read_lock"] = orig
        self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["token"], "열쇠0")
        self.assertEqual(list(self.job.glob(".running.takeover*")), [])
        path.unlink()

    def test_GB1_넘겨받다_죽은_런타임이_있어도_풀림(self):
        import hashlib
        path = self.lock(time.time() - 7200)
        dead = self.job / f".running.takeover.{hashlib.sha256('남'.encode()).hexdigest()[:16]}.0.lock"
        dead.write_bytes(b"")
        self.stops("잠금을 잡지 못했다")                 # 지금 넘겨받는 중이면 양보
        os.utime(dead, (1, 1))
        ns = self.setup_cell()
        self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["token"], ns["LOCK_TOKEN"])

    def test_CB3_읽기가_실패해도_심장이_안멈춤(self):
        ns = self.setup_cell(("LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 120", "LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 0.05"))
        p, real, fail = self.job / ".running.lock", Path.read_text, [12]

        def flaky(self_, *a, **k):
            if self_.name == ".running.lock" and fail[0] > 0:
                fail[0] -= 1
                raise OSError("드라이브 끊김")
            return real(self_, *a, **k)

        def beat():
            try:
                return json.loads(real(p, encoding="utf-8"))["beat"]
            except (OSError, ValueError):
                return None

        def until(ok):
            end = time.time() + 10
            while time.time() < end and not ok():
                time.sleep(0.01)
            return ok()
        with patch.object(Path, "read_text", flaky):
            self.assertTrue(until(lambda: fail[0] == 0))
        first = []
        self.assertTrue(until(lambda: first.append(beat()) or first[-1] is not None))
        self.assertTrue(until(lambda: (beat() or 0) > first[-1]))
        ns["release_lock"]()
        p = self.lock(time.time())
        done = ns["start_heartbeat"](p)
        time.sleep(0.4)
        self.assertEqual(json.loads(real(p, encoding="utf-8"))["token"], "남")      # 남의 열쇠면 덮지 않는다
        done()

    def test_CB4_죽은_커널의_잠금(self):
        ns = self.setup_cell()
        ns["release_lock"]()
        self.lock(time.time(), runtime_id=ns["RUNTIME_ID"], pid=4242)
        f = ns["pid_alive"]
        for alive in (True, False):
            ns["pid_alive"] = lambda pid: alive
            self.assertEqual(ns["lock_alive"](self.job), alive)
        self.lock(time.time(), pid=4242)                 # 다른 런타임의 pid는 따지지 않는다
        self.assertTrue(ns["lock_alive"](self.job))
        for error, want in ((ProcessLookupError, False), (PermissionError, True), (None, True)):
            def kill(pid, sig, e=error):
                if e:
                    raise e()
            with patch.dict(f.__globals__, {"os": types.SimpleNamespace(name="posix", kill=kill)}):
                self.assertEqual(f(4242), want)
                self.assertTrue(f(None))

    def test_GB12_어디서_끊겨도_짝이_맞음(self):
        노트북준비마감(self, self.r, ["a.json"])
        before = (self.job / "result.json").read_bytes()
        pick = (('JOB_ID = ""', f'JOB_ID = "{self.r["job_id"]}"'), ("ALLOW_RERUN = False", "ALLOW_RERUN = True"))
        backup = self.dir / "백업"
        shutil.copytree(self.job, backup)
        real_replace, real_rename, real_mkdir = os.replace, Path.rename, Path.mkdir
        for stop in range(1, 5):                         # 기록 빼기, 산출물 옮기기, 기록 넣기, 새 폴더
            shutil.rmtree(self.job)
            shutil.copytree(backup, self.job)
            n = [0]

            def tick(match):
                n[0] += match
                if match and n[0] == stop:
                    raise KeyboardInterrupt

            def replace(a, b):
                real_replace(a, b)
                tick(Path(a).name.startswith("result"))

            def rename(a, b):
                out = real_rename(a, b)
                tick(a.name == "outputs")
                return out

            def mkdir(a, *x, **k):
                real_mkdir(a, *x, **k)
                tick(a.name == "outputs")
            with self.subTest(stop):
                with patch.object(os, "replace", replace), patch.object(Path, "rename", rename), patch.object(Path, "mkdir", mkdir), self.assertRaises(KeyboardInterrupt):
                    self.setup_cell(*pick)
                self.assertEqual(n[0], stop)
                ns = self.setup_cell(*pick)              # 다시 실행하면 옛 결과와 옛 산출물이 같은 폴더에 있다
                kept = [p for p in self.job.glob("outputs_prev_*") if (p / "a.json").exists()]
                self.assertEqual(len(kept), 1)
                self.assertEqual((kept[0] / "result_prev.json").read_bytes(), before)
                self.assertEqual(list(self.job.glob("result_moving_*")), [])
                ns["release_lock"]()

    def test_GB14_GB15_검증기(self):
        def nb(**kw):
            x = nbs.build_notebook(self.NAME)
            x["cells"][1].update(kw)
            return nbs.validate_notebook(x)
        for cid in (["a"], {"a": 1}, 3, None):
            self.assertIn("셀 1: id가 없거나 겹친다", nb(id=cid))
        x = nbs.build_notebook(self.NAME)
        x["cells"][-1]["source"] = ["# result.json\n", "return"]
        self.assertTrue(any("문법 오류" in p for p in nbs.validate_notebook(x)))
        self.assertTrue(any(p.startswith("셀 1: 문법 오류") and "continue" in p for p in nb(source=["continue\n"])))

    def test_CB8_드라이브_마무리(self):
        for auto, drive, want in ((True, True, "모두 올렸다"), (False, True, "drive.google.com"), (False, False, "끝: ok")):
            r = j.prepare_radio([self.wav()], confirmed=True, ccu=FREE)
            calls, out = [], io.StringIO()
            ns = self.setup_cell(('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"'), ("AUTO_UNMOUNT = False", f"AUTO_UNMOUNT = {auto}"), deps=True)
            ns["_drive"] = types.SimpleNamespace(flush_and_unmount=lambda: calls.append(1)) if drive else None
            (ns["OUT"] / "a").write_bytes(b"1")
            ns["STEPS"].append({"name": "x", "status": "completed"})
            with contextlib.redirect_stdout(out):
                exec(compile(nbs.FINALIZE, "fin", "exec"), ns)
            self.assertEqual(len(calls), int(auto))
            self.assertTrue(out.getvalue().strip().split("\n")[-1].startswith("끝: ok"))
            self.assertIn(want, out.getvalue())

    def test_GA3_GA4_GA5_안내문(self):
        ns, out = self.setup_cell(deps=True), io.StringIO()
        with contextlib.redirect_stdout(out):
            exec(compile(nbs.FINALIZE, "fin", "exec"), ns)
        self.assertIn("끝: failed", out.getvalue())
        doc = (REPO / "docs/코랩_자동화_가이드.md").read_text(encoding="utf-8")
        for text in ("`끝: ok`", "`끝: failed`", 'JOB_ID = "', "`finetune_metrics.json`", "학습을 시키면 `insights_report.md`는 나오지 않습니다", "4B 모델의 짧은 학습은 T4로 되므로"):
            self.assertIn(text, doc)

    def test_CB7_학습모드는_dataset이_없어도_됨(self):
        if np is None:
            self.skipTest("numpy 없음")
        for mode in ("finetune_prepare", "pattern_analysis"):
            r = j.prepare_pattern(mode, 가짜저장소(self.dir / f"repo_{mode}"), ccu=FREE)
            job, ns = Path(r["job_dir"]), {"__name__": "nb"}
            (job / "inputs/dataset.jsonl").unlink()
            m = json.loads((job / "manifest.json").read_text(encoding="utf-8"))
            m["inputs"] = [x for x in m["inputs"] if x["role"] != "dataset"]
            c.atomic_write_json(job / "manifest.json", m)
            with 모델없음(self), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                for cell in nbs.build_notebook("05_synk_pattern_and_finetune.ipynb")["cells"][1:]:
                    exec(compile("".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix()), "nb", "exec"), ns)
            res = json.loads((job / "result.json").read_text(encoding="utf-8"))
            self.assertEqual(res["status"], "completed" if mode == "finetune_prepare" else "failed")

    def test_CB6_노트북_JSONL(self):
        ns = {"Path": Path}
        for node in ast.parse(nbs.PATTERN_RUN).body:
            if isinstance(node, ast.FunctionDef) and node.name == "jsonl_lines":
                exec(compile(ast.Module([node], []), "p", "exec"), ns)
        rows = [{"a": "가 나 다\u0085라"}, {"a": "b"}]
        p = self.file("x.jsonl", "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
        self.assertEqual([json.loads(x) for x in ns["jsonl_lines"](p) if x.strip()], rows)
        self.assertNotIn("splitlines()", nbs.PATTERN_RUN)


class 재검수_라디오(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("01_synkbrief_radio_post.ipynb")

    def facts(self, t):
        return self.n["extract_facts"](t)

    def check(self, t, b):
        return self.n["fact_mismatches"](W(*t.split()), b)

    def pairs(self, rows):
        for heard, brief, want in rows:
            with self.subTest(heard=heard, brief=brief):
                r = self.check(heard, brief)
                self.assertEqual(r["hold_publish"], want, r["items"])

    def test_GB2_CB1_짧은_소리도_대본을_견줌(self):
        f, one = self.n["split_script_report"], [(0.0, 30.0)]
        heard = [{"word": f"말{i}", "start": i, "end": i + 0.5} for i in range(20)]
        parts, rep = f("전혀 다른 대본 글", heard, one)
        self.assertEqual((parts, rep["match"], rep["warning"], rep["unverified"]), (["전혀 다른 대본 글"], 0.0, "low_alignment_confidence", False))
        rep = f(" ".join(w["word"] for w in heard), heard, one)[1]
        self.assertEqual((rep["match"], rep["warning"]), (1.0, None))
        rep = f("아무 대본", [], one)[1]
        self.assertEqual((rep["match"], rep["warning"], rep["unverified"]), (None, "alignment_unverified", True))
        self.assertTrue(f("말1 말2", heard, one)[1]["warning"])             # 말의 일부만 적힌 대본
        for n, want in ((6, "low_alignment_confidence"), (11, "low_alignment_confidence"), (12, None)):
            rep = f(" ".join([f"말{i}" for i in range(n)] + [f"딴{i}" for i in range(20 - n)]), heard, one)[1]
            self.assertEqual((rep["match"], rep["warning"]), (n / 20, want))

    def test_GB8_짧은_일본어_낱말(self):
        f = self.n["map_to_script"]
        it = lambda *xs: [{"word": w, "start": float(i), "end": i + 0.5} for i, w in enumerate(xs)]
        self.assertEqual(f("今日は雨です。", it("今日", "は", "雨", "です")),
                         [{"word": w, "start": float(i), "end": i + 0.5} for i, w in enumerate(("今日", "は", "雨", "です。"))])
        self.assertEqual([w["word"] for w in f("今天下雨。 明天好。", it("今天", "下雨", "明天", "好"))], ["今天", "下雨。", "明天", "好。"])
        self.assertEqual([w["word"] for w in f("학교에서", it("학교", "에서"))], ["학교에서"])
        self.assertEqual([w["word"] for w in f("Hello", it("Hel", "lo"))], ["Hello"])
        self.assertEqual(self.n["split_script_report"]("今日は雨です。", [{"word": "今日は雨です", "start": 0, "end": 2}], [(0.0, 3.0)])[1]["match"], 1.0)

    def test_GB3_부호와_퍼센트포인트(self):
        for t, want in (("-12%", ("-12", "%")), ("−12%", ("-12", "%")), ("마이너스 12%", ("-12", "%")), ("마이너스 십이 퍼센트", ("-12", "%")), ("0.5%포인트", ("0.5", "%p")), ("0.5%p", ("0.5", "%p")),
                        ("0.5퍼센트포인트가", ("0.5", "%p")), ("0.5 퍼센트 포인트", ("0.5", "%p")), ("삼 퍼센트포인트", ("3", "%p")), ("12프로", ("12", "%")), ("A-12", ("12", ""))):
            with self.subTest(t):
                self.assertEqual(self.facts(t), {("num", *want)})
        self.assertEqual(self.facts("10-12%"), {("num", "10", ""), ("num", "12", "%")})
        self.pairs([("비율은 -12% 이다", "12%", True), ("비율은 12%", "-12%", True), ("비율은 마이너스 12 퍼센트", "-12%", False), ("비율은 0.5%포인트", "0.5%", True),
                    ("비율은 0.5%", "0.5%p", True), ("비율은 0.5 퍼센트 포인트", "0.5%p", False)])

    def test_GB4_날짜는_한덩어리(self):
        for t in ("2026-12-04", "2026.12.04", "2026. 12. 4.", "2026/12/4", "2026년 12월 4일", "2026년12월4일에", "이천이십육년 십이월 사일"):
            with self.subTest(t):
                self.assertEqual(self.facts(t), {("date", "2026-12-04", "")})
        self.assertEqual(self.facts("오월 오일"), {("date", "05-05", "")})
        self.assertEqual(self.facts("이월 삼일에"), {("date", "02-03", "")})
        self.assertNotIn("date", {k for k, _, _ in self.facts("2026-13-40")})
        self.pairs([("2026-04-12", "2026-12-04", True), ("2026년 4월 12일에", "2026-12-04", True), ("2026년 12월 4일에", "2026.12.04", False), ("12월 4일에", "2026-12-04", False),
                    ("4월 12일에", "2026-12-04", True), ("2025년 12월 4일", "2026년 12월 4일", True), ("2026년 12월 4일", "2026년 일정. 12월 4일 시행", False), ("2026년 12월", "2026년 12월 4일", False)])

    def test_GB5_띄어쓴_법이름(self):
        law = lambda t: {v for k, v, _ in self.facts(t) if k == "law"}
        self.assertEqual(law("민간 투자법"), {"민간투자법"})
        self.assertEqual(law("외국인 투자법은"), {"외국인투자법"})
        self.assertEqual(law("인공 지능 기본법"), law("인공지능기본법"))
        self.assertEqual(law("정부가 만든 민간 투자법"), {"민간투자법"})
        self.assertEqual(law("이는 현행 근로기준법"), {"근로기준법"})
        self.pairs([("외국인 투자법은", "민간 투자법", True), ("민간투자법은", "외국인 투자법", True), ("외국인투자법은", "민간 투자법", True), ("외국인 투자법", "투자법", True), ("외국인 투자촉진법", "민간 투자촉진법", True),
                    ("민간 투자법이", "민간투자법", False), ("인공 지능 기본법은", "인공지능기본법", False), ("인공지능기본법은", "인공 지능 기본법", False), ("인공지능 기본법", "인공 지능기본법", False),
                    ("투자법은", "민간 투자법", False), ("중대 재해 처벌법", "중대재해처벌법", False), ("오늘 저작권법은", "저작권법", False)])

    def test_GB6_한글자_수(self):
        for t, want in (("십 명입니다", ("10", "명")), ("백 원", ("100", "원")), ("천 명이", ("1000", "명")), ("만 원", ("10000", "원")), ("억 원", ("100000000", "원")), ("조 원", ("1000000000000", "원")),
                        ("오 명", ("5", "명")), ("삼 퍼센트", ("3", "%")), ("칠 년", ("7", "년")), ("구월에", ("9", "월")), ("백조 원", ("100000000000000", "원")), ("오 배", ("5", "배"))):
            with self.subTest(t):
                self.assertEqual(self.facts(t), {("num", *want)})
        for t in ("이 분은", "이 일은", "이 시간에", "이 건은", "사건은", "조건이", "조명을", "사원이", "구분을", "일명", "천만에요", "만일", "십분 활용", "조 원칙", "이 프로는", "할 일 월요일", "몇 천 명", "수 백 명", "오명을", "백일의"):
            with self.subTest(t):
                self.assertEqual(self.facts(t), set())
        self.pairs([("십 명입니다", "5명", True), ("십 명입니다", "10명", False), ("백 원", "100원", False)])

    def test_GB7_이어_읽은_금액(self):
        for t in ("1억 2,000만 원", "1.2억원", "1억 2천만 원", "1억2천만원", "일억 이천만 원", "120,000,000원", "1억 이천만 원"):
            with self.subTest(t):
                self.assertEqual(self.facts(t), {("num", "120000000", "원")})
        self.assertEqual(self.facts("3조 5,000억 원"), {("num", "3500000000000", "원")})
        self.assertEqual(self.facts("3천5백만 원"), {("num", "35000000", "원")})
        self.assertEqual(self.facts("1억 2,345만 6,789원"), {("num", "123456789", "원")})
        self.assertEqual(self.facts("1억 2026년"), {("num", "100000000", ""), ("num", "2026", "년")})
        self.assertEqual(self.facts("2만 5천 명과 3천 원"), {("num", "25000", "명"), ("num", "3000", "원")})
        self.pairs([("1억 2,000만 원", "1.2억원", False), ("1억 2,000만 원", "1억 2,500만 원", True), ("1억 2,000만 원", "1억원, 2,000만원", True)])

    def test_CB2_한번만_제자리에서(self):
        r = self.check("앞말 예산은 3,500억 원이다 비율은 삼십 퍼센트다", "예산 1원")
        self.assertEqual([(x["value"], x["startMs"], x["endMs"]) for x in r["items"]], [("350000000000원", 1000, 1900), ("30%", 2500, 3400)])
        r = self.n["fact_mismatches"](W("삼십") + [{**w, "start": 1.0, "end": 1.4} for w in W("퍼센트", corner="c2")], "20%")
        self.assertEqual(r["items"], [])                  # 코너가 바뀌는 자리는 한 수로 잇지 않는다


@unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
class 재검수_검수(Base):
    nb = 회귀_검수.nb

    def test_GB13_전원_결측(self):
        f = pure("03_gpu_quality_gate.ipynb")["rank_videos"]
        none = lambda v: {"video": v, "face": None, "sharpness": None, "stability": None}
        both = f([none("a"), none("b")])
        self.assertEqual([r["video"] for r in both], ["a", "b"])
        for r in both:
            self.assertEqual((r["score"], r["rank"], r["unranked"]), (None, None, True))
        out = f([none("a"), {"video": "b", "face": None, "sharpness": 3.0, "stability": None}])
        self.assertEqual([(r["video"], r["rank"], r.get("unranked")) for r in out], [("b", 1, None), ("a", None, True)])
        out = f([{"video": "a", "face": None, "sharpness": 1.0, "stability": None}, {"video": "b", "face": None, "sharpness": 1.0, "stability": 0.5}])
        self.assertEqual([r["video"] for r in out], ["b", "a"])              # 못 잰 칸은 만점이 아니다
        self.assertEqual(f([]), [])

    def test_GB9_디코더_끝코드(self):
        ns = self.nb(j.prepare_qa([self.file("a.mp4")], confirmed=True, ccu=FREE))
        frame = np.zeros((36, 64, 3), np.uint8)
        _, png = cv2.imencode(".png", frame)
        meta = {"streams": [{"width": 64, "height": 36, "duration": "0.066"}], "format": {"duration": "0.066"}}
        ns["sh"] = lambda name, *a, **k: json.dumps(meta).encode() if name == "ffprobe" else png.tobytes()
        real, size = subprocess.Popen, frame.size

        def popen(n, code, err=""):
            script = f"import sys; sys.stdout.buffer.write(bytes({n})); sys.stdout.flush(); sys.stderr.write({err!r}); sys.exit({code})"
            return patch.object(subprocess, "Popen", lambda cmd, **k: real([sys.executable, "-c", script], **k))

        def run(*a):
            with popen(*a):
                return list(ns["read_video"]("x", 64))
        self.assertEqual(len(run(size * 2, 0)), 2)
        with self.assertRaisesRegex(RuntimeError, "끝 코드 1.*broken"):
            run(size * 2, 1, "broken")
        with self.assertRaisesRegex(RuntimeError, "끊겼다"):
            run(size * 2 + 5, 0)                         # 마지막 장이 반쪽
        meta["streams"][0]["duration"] = "6.0"
        with self.assertRaisesRegex(RuntimeError, "짧게"):
            run(size * 2, 0, "decode error")
        with popen(size * 50, 1):                        # 부르는 쪽이 일찍 그만둔 것은 실패가 아니다
            g = ns["read_video"]("x", 64)
            next(g)
            g.close()

    @unittest.skipIf(not shutil.which("ffmpeg"), "ffmpeg 없음")
    def test_GB9_잘린_영상은_통과_안함(self):
        v = self.src / "full.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=4", "-c:v", "libx264", "-movflags", "+faststart", str(v)], check=True)
        data = v.read_bytes()
        cut = self.file("cut.mp4", data[:len(data) * 6 // 10])
        ns = self.nb(j.prepare_qa([v, cut], confirmed=True, ccu=FREE))
        self.assertEqual(len(list(ns["read_video"](v, 64))), 120)
        with self.assertRaises(RuntimeError):
            list(ns["read_video"](cut, 64))

    def test_GB2_검수는_대본이_다르면_확인(self):
        r = j.prepare_qa([self.file("a.mp4")], script=self.file("s.txt", "비율은 이십 퍼센트다"), confirmed=True, ccu=FREE)
        ns = self.nb(r)
        v = ns["VIDEOS"][0]
        ns["get_audio"] = lambda v: np.zeros(16000 * 3, np.float32)
        items = [types.SimpleNamespace(text=t, start_time=i, end_time=i + 0.5) for i, t in enumerate(("비율은", "이십", "퍼센트다"))]
        ns["load_aligner"] = lambda: types.SimpleNamespace(align=lambda **k: [items])
        word = lambda t, i: types.SimpleNamespace(word=t, start=float(i), end=i + 0.5)
        for heard, level, item, name in ((["비율은", "이십", "퍼센트다"], "통과", "word_alignment", "a.words.json"), (["전혀", "다른", "말이다"], "확인", "word_alignment_low_confidence", "a.words.unverified.json"),
                                         (None, "확인", "word_alignment_unverified", "a.words.unverified.json")):
            with self.subTest(item):
                ns["REPORT"][v].update({"통과": [], "확인": []})
                ns["WHISPER"][:] = []
                fw = None
                if heard is not None:
                    fw = types.ModuleType("faster_whisper")
                    segs = [types.SimpleNamespace(words=[word(t, i) for i, t in enumerate(heard)])]
                    fw.WhisperModel = type("M", (), {"__init__": lambda s, *a, **k: None, "transcribe": lambda s, *a, **k: (segs, None)})
                for p in ns["OUT"].glob("*.json"):
                    p.unlink()
                with 모델없음(self, faster_whisper=fw), contextlib.redirect_stdout(io.StringIO()):
                    ns["step_align"]()
                self.assertEqual([x["item"] for x in ns["REPORT"][v][level]], [item])
                self.assertEqual([p.name for p in ns["OUT"].glob("*.json")], [name])
                if level == "확인":
                    self.assertEqual(ns["REPORT"][v]["통과"], [])

    @unittest.skipIf(not shutil.which("ffmpeg"), "ffmpeg 없음")
    def test_GB11_영상_스트림_길이(self):
        ns = {"sh": lambda *a, **k: subprocess.run([str(x) for x in a], capture_output=True, check=True).stdout}
        for node in ast.parse(nbs.POST_RUN).body:
            if isinstance(node, ast.FunctionDef) and node.name == "video_duration":
                exec(compile(ast.Module([node], []), "post", "exec"), ns)
        for ext, sound in (("mp4", 3), ("mkv", 2.5)):
            v = self.src / f"long_audio.{ext}"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=white:s=64x64:r=24:d=2.5", "-f", "lavfi", "-i", f"sine=d={sound}", "-c:v", "libx264", str(v)], check=True)
            d = ns["video_duration"](v)
            self.assertAlmostEqual(d, 2.5 if ext == "mp4" else 2.3, delta=0.08)
            raw = ns["sh"]("ffmpeg", "-v", "error", "-ss", f"{d * 0.85:.3f}", "-i", v, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-")
            self.assertIsNotNone(cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR))


class 마감_공통(Base):
    junction = staticmethod(lambda link, target: os.name == "nt" and not subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True).returncode)

    def test_GA1_고친_노트북을_안덮음(self):
        r = j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE)
        nb = Path(r["notebook"])
        fresh = nb.read_bytes()
        self.assertFalse(r["notebook_differs"])
        nb.write_bytes(b"mine")
        code, out, _ = self.run_cli("준비", "후반공방", self.src / "a.mp4", "--공개안전확인")
        self.assertEqual((code, nb.read_bytes()), (0, b"mine"))
        self.assertIn("--노트북갱신", out)
        self.assertEqual(self.run_cli("준비", "후반공방", self.src / "a.mp4", "--공개안전확인", "--노트북갱신")[0], 0)
        self.assertEqual(nb.read_bytes(), fresh)
        nb.write_bytes(b"mine")
        self.assertEqual(self.run_cli("노트북동기화")[0], 0)
        self.assertEqual(nb.read_bytes(), fresh)
        self.assertEqual(sorted(p.name for p in nb.parent.iterdir()), sorted(nbs.NOTEBOOKS))
        doc = (REPO / "docs/코랩_자동화_가이드.md").read_text(encoding="utf-8")
        for text in ("--노트북갱신", "노트북동기화", "덮지 않습니다"):
            self.assertIn(text, doc)

    def test_GA2_괄호_전화번호(self):
        for t in ("+1 (415) 555-0132", "+1(415)555-0132", "(+1) 415-555-0132", "(415) 555-0132", "(02) 1234-5678", "(031)123-4567", "(010) 1234-5678", "+44 (0)20 7946 0958"):
            with self.subTest(t):
                self.assertIn("phone", c.find_sensitive(f"연락 {t} 로"))
        for t in ("(2026) 12-04", "값은 (123) 456개", "f(415) + 555", "(12) 345-6789"):
            self.assertEqual(c.find_sensitive(t), {}, t)
        with self.assertRaises(c.SafetyError):
            j.prepare_radio([self.wav()], self.file("b.md", "+1 (415) 555-0132"), confirmed=True, ccu=FREE)

    def test_GE9_환경변수_조회는_비밀값이_아님(self):
        for t in ('api_key = os.getenv("APP_PASSWORD")', "password = os.environ.get('PW')", 'secret = os.environ["SECRET"]', 'f(api_key=os.getenv("K"), x=1)',
                  'password = os.getenv("PW", "")', 'password = os.environ.get("PW", None)  # 설명', 'api_key = os.getenv(NAME).strip()', 'secret = os.getenv("S") or None'):
            self.assertEqual(c.find_sensitive(t), {}, t)
        for t in ('api_key = os.getenv("K", "realsecret99")', 'password = os.environ["PW"] + "realsecret"', 'secret = os.getenv("S") or "realsecret"', 'password = "os.getenv"', "password = hunter2hunter"):
            self.assertIn("assigned_secret", c.find_sensitive(t), t)
        s = 가짜서버()
        with patch.object(rc, "load_access_token", lambda f=None: rc.AccessToken(s.TOKEN)), patch.object(rc, "urllib_transport", s):
            self.assertEqual(self.run_cli("원격", "실행", self.file("a.py", 'import os\napi_key = os.getenv("APP_PASSWORD")\n'), "--공개안전확인")[0], 0)

    def test_GE5_상태폴더도_보호폴더를_안씀(self):
        real = self.dir / "SYNK_보안"
        real.mkdir()
        (real / "ccu_snapshot.json").write_text("{}", encoding="utf-8")
        places = [real, real / "sub"]
        link = self.dir / "link"
        if self.junction(link, real):
            self.addCleanup(lambda: os.path.lexists(link) and os.rmdir(link))
            places.append(link)
        for p in places:
            with self.subTest(p.name), patch.dict(os.environ, {"SYNK_COLAB_STATE": str(p)}):
                with self.assertRaises(c.SafetyError):
                    c.state_dir()
                self.assertEqual(self.run_cli("열렸나", "--초기화")[0], 2)
        self.assertEqual([p.name for p in real.iterdir()], ["ccu_snapshot.json"])

    def test_GE4_저장소의_실제자리도_봄(self):
        real = 가짜저장소(self.dir / "SYNK_원본창고" / "repo")
        link = self.dir / "link"
        if not self.junction(link, real.parent):
            self.skipTest("정션을 못 만듦")
        self.addCleanup(lambda: os.path.lexists(link) and os.rmdir(link))
        for p in (real, link / "repo", link):
            with self.subTest(str(p)), self.assertRaises(c.SafetyError):
                j.prepare_pattern(repo=p, ccu=FREE)
        with self.assertRaises(c.SafetyError):
            j.export_sanitized_analytics_dataset(link / "repo")
        self.assertEqual(self.jobs(), [])

    def test_GE6_돌릴_단계가_없으면_막음(self):
        for gpu, ccu in (("auto", FREE), ("t4", PAID), ("l4", PAID)):
            p = c.resolve_gpu_plan(gpu, ccu, ["upscale_seedvr2"])
            self.assertEqual((p["status"], p["exit_code"], p["gpu"], p["reason"], len(p["deferred_steps"])), ("FALLBACK_LOCAL", 2, None, "requires_paid_gpu", 1))
        code, out, _ = self.run_cli("준비", "후반공방", self.file("a.mp4"), "--작업", "upscale_seedvr2", "--공개안전확인")
        self.assertEqual((code, self.jobs()), (2, []))
        self.assertIn("FALLBACK_LOCAL", out)
        self.assertEqual(c.resolve_gpu_plan("auto", PAID, ["upscale_seedvr2"])["gpu"], "A100")
        self.assertEqual(c.resolve_gpu_plan("auto", FREE, [])["status"], "OK")

    def test_CE3_아주_큰_잔액(self):
        big = "1" + "0" * 400
        for raw in (f"[{big},0,0,[],[]]", '{"currentBalance": %s}' % big, [10 ** 400, 0, 0, [], []]):
            info = c.parse_ccu_info(raw)
            self.assertEqual((info["ok"], info["paidUnlocked"]), (False, False))
        self.assertFalse(c.check_paid_unlocked({"ok": True, "currentBalance": 10 ** 400, "eligibleGpus": ["A100"]}))
        self.assertEqual(self.run_cli("열렸나", "--응답", f"[{big},0,0,[],[]]")[0], 1)

    def test_GE1_검사한_바이트만_드라이브에_닿음(self):
        brief, seen, real = self.file("brief.md", "깨끗하다"), [], c.atomic_write_bytes
        b, check = j.JobBuilder("라디오"), c.check_public_bytes

        def watch(path, data):
            seen.append(bytes(data))
            return real(path, data)

        def swap(data, name, code=False):
            check(data, name, code)
            brief.write_text(f"연락처 {FAKE['mail']}", encoding="utf-8")     # 검사 직후 다른 편집기가 저장
        with patch.object(c, "check_public_bytes", swap), patch.object(c, "atomic_write_bytes", watch):
            rec = b.add(brief, "brief")
        self.assertEqual((seen, rec["sha256"]), (["깨끗하다".encode()], c.sha256_bytes("깨끗하다".encode())))
        self.assertEqual((b.dir / rec["staged"]).read_text(encoding="utf-8"), "깨끗하다")
        before = [p for p in self.drive.rglob("*") if p.is_file()]
        with patch.object(c, "atomic_write_bytes", side_effect=AssertionError("검사 전에 썼다")), patch.object(c, "atomic_copy", side_effect=AssertionError("검사 전에 썼다")):
            with self.assertRaises(c.SafetyError):
                b.add(brief, "brief")
        self.assertEqual([p for p in self.drive.rglob("*") if p.is_file()], before)

    def test_GE7_시점_모르는_화면기록은_안섞음(self):
        pub = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=9)
        for point in ("24h", "72h", "7d"):
            rows = [{"kind": "화면", "post": "p", "metrics": {"completionRatePct": 80}},
                    {"kind": "화면", "post": "p", "at": "깨짐", "metrics": {"completionRatePct": 81}},
                    {"kind": "판정", "post": "p", "point": point, "publishedAt": pub.isoformat(), "brand": "LAB", "folder": "LAB_a", "metrics": {"views": 1}}]
            self.assertEqual(j._post_records(rows, pub - dt.timedelta(days=1), {})[0]["metrics"], {"views": 1})

    def test_GE8_챕터_샘플속도(self):
        infos = [{"rate": 44100, "frames": 44100}, {"rate": 44100, "frames": 44100}]
        ch = lambda rate, corners: j.check_chapters({"sampleRate": rate, "corners": corners}, infos)
        two = [{"audioStartSample": 44100}, {"audioStartSample": 44100 * 2 + 79380, "jingleStartSample": 44100 * 2}]
        got = ch(44100, two)
        a, b = got["corners"]
        self.assertEqual((a["audioStartSec"], a["audioStartSample"]), (1.0, 48000))
        self.assertEqual((b["jingleStartSec"], b["jingleStartSample"], b["audioStartSample"]), (2.0, 96000, 96000 + 86400))
        self.assertAlmostEqual(b["audioStartSec"], 3.8)
        self.assertEqual(got["sampleRate"], 48000)            # 노트북은 늘 48kHz 자리로 읽는다
        self.assertEqual(ch(48000, [{"audioStartSample": 48000}, {"audioStartSample": 96000}])["corners"][0]["audioStartSec"], 1.0)
        for n in range(1, 60):                                # 딱 붙은 코너가 반올림 때문에 겹쳤다고 나오지 않는다
            j.check_chapters({"sampleRate": 44100, "corners": [{"audioStartSample": n}, {"audioStartSample": n + 44100 + n}]}, [{"rate": 44100, "frames": 44100 + n}, infos[1]])
        for bad in (0, -1, True, 44100.0, "44100", None):
            with self.subTest(bad=bad), self.assertRaises(c.ColabError):
                ch(bad, two)
        with self.assertRaises(c.ColabError):
            ch(44100, [{"audioStartSample": 0}, {"audioStartSample": 44000}])

    def test_CE2_역슬래시는_경로가_아님(self):
        extra = r"a\b\c 그리고 line1\nline2\nline3"
        self.assertEqual(c.find_sensitive(extra), {})
        r = j.prepare_pattern("finetune_prepare", 가짜저장소(self.dir / "repo", extra), ccu=FREE)
        self.assertTrue(r["ok"])
        rows = [json.loads(x) for x in (Path(r["job_dir"]) / "inputs/dataset.jsonl").read_text(encoding="utf-8").split("\n") if x]
        self.assertTrue(any(r"a\b\c" in x["text"] for x in rows))
        self.assertIn("local_path", c.find_sensitive_data({"a": ["\\\\srv\\share\\x"]}))
        self.assertIn("assigned_secret", c.find_sensitive_data({"password": "hunter2hunter"}))
        self.assertIn("email", c.find_sensitive_data([{FAKE["mail"]: 1}]))
        g = j.prepare_radio([self.wav()], glossary=self.file("g.json", json.dumps({"바른 말": ["틀린 말"]})), confirmed=True, ccu=FREE)
        self.assertTrue(g["ok"])

    def test_GE3_이름_한계를_적음(self):
        r = j.prepare_pattern(repo=가짜저장소(self.dir / "repo"), ccu=FREE)
        rep = json.loads((Path(r["job_dir"]) / "inputs/anonymization_report.json").read_text(encoding="utf-8"))
        self.assertEqual(rep["plain_name_note"], "호칭 없는 일반 이름은 자동 가림 한계로 사람 확인 필요")
        doc = (REPO / "docs/코랩_자동화_가이드.md").read_text(encoding="utf-8")
        self.assertIn("연락처와 경로, 호칭이 붙은 이름을 가린 뒤 한 번 더 검사합니다", doc)

    def test_가이드_마감(self):
        doc = (REPO / "docs/코랩_자동화_가이드.md").read_text(encoding="utf-8")
        self.assertEqual(doc.count("`--gpu a100`을 붙이면"), 2)
        for text in ("L4는 메모리가 24GB", "소리가 없는 영상은", "아직 끝나지 않았고 다른 코랩이 돌리고 있지 않은 작업 가운데"):
            self.assertIn(text, doc)
        for text in ("유료가 열리면 속도가 빨라집니다", "유료가 열리면 후보가 많을 때 빨라집니다", "비슷한 글끼리 묶인 정도"):
            self.assertNotIn(text, doc)


class 마감_회수(Base):
    setUp, result, rec = 회수.setUp, 회수.result, 회수.rec

    def test_GE2_끼어든_폴더를_안덮음(self):
        for moment in ("앞", "사이"):
            with self.subTest(moment):
                shutil.rmtree(self.dst, ignore_errors=True)
                self.result(files={"qa_report.json": b"{}"})
                self.dst.mkdir()
                dst = self.dst / "qa_report.json"
                dst.write_bytes(b"old")

                def to_dir():
                    if dst.is_file():
                        dst.unlink()
                        dst.mkdir()
                        (dst / "중요.txt").write_bytes(b"x")
                copy, replace = shutil.copyfile, os.replace

                def copyfile(a, b, **k):
                    out = copy(a, b, **k)
                    to_dir()
                    return out

                def swap(a, b):
                    if Path(a) == dst and str(b).endswith(".bak"):
                        to_dir()
                    return replace(a, b)
                with patch.object(j.shutil, "copyfile", copyfile) if moment == "앞" else patch.object(j.os, "replace", swap):
                    code, _, err = self.rec("--덮어쓰기")
                self.assertEqual(code, 1)
                self.assertIn("폴더가 생겨", err)
                self.assertEqual((dst / "중요.txt").read_bytes(), b"x")
                self.assertEqual([p.name for p in self.dst.iterdir()], ["qa_report.json"])

    def test_CE4_gpu칸의_꼴(self):
        for i, (gpu, want) in enumerate((("T4", "T4"), ({"name": "A100"}, "A100"), (None, None), ([1], None), (3, None))):
            self.result(gpu=gpu)
            self.assertEqual(j.recover(self.id, self.dir / f"g{i}")["files"], 2)
            last = json.loads((c.state_dir() / "사용기록.jsonl").read_text(encoding="utf-8").strip().split("\n")[-1])
            self.assertEqual((last["kind"], last["gpu"]), ("회수", want))


class 마감_원격(Base):
    job, serve = 원격.job, 재검수_원격.serve

    def test_GE10_돌릴수없는_코드는_런타임을_안켬(self):
        for src in ("break", "return 1", "x = 1\ncontinue\n", "def f():\n    nonlocal q\n"):
            s = 가짜서버()
            with self.subTest(src), self.assertRaises(SyntaxError):
                self.job(s, code=src)
            with self.subTest(src), self.assertRaisesRegex(c.ColabError, "문법 오류"):
                self.job(s, code=None, notebook={"cells": [{"cell_type": "code", "source": "%time x = 1\n" + src}]})
            self.assertEqual(s.calls, [])
        self.assertTrue(self.job(가짜서버(), code="import asyncio\nawait asyncio.sleep(0)\n")["ok"])      # 코랩에서는 되는 코드

    def test_GE11_마감을_모든_요청에_적용(self):
        now, sleeps = [0.0], []

        class 느림(가짜서버):
            slow = {"initialize": 6, "notifications/initialized": 6}

            def __call__(self, url, headers, body, timeout):
                method = json.loads(body)["method"]
                if method == "notifications/initialized":
                    self.timeouts.append((method, timeout))
                now[0] += self.slow.get(method, 0)
                return super().__call__(url, headers, body, timeout)

        def run(s, **kw):
            now[0] = 0.0
            return rc.run_remote_job(rc.ColabMcpClient(s.TOKEN, transport=s), code="x=1", log=lambda t: None, clock=lambda: now[0],
                                     sleep=lambda t: (sleeps.append(t), now.__setitem__(0, now[0] + t)), **kw)
        s = 느림()
        r = run(s, timeout=10)
        self.assertEqual((r["ok"], r["cleanup"], s.names()), (False, "not_created", ["initialize"]))
        self.assertEqual(s.timeouts, [("initialize", 10), ("notifications/initialized", 4)])
        s = 느림()
        run(s, timeout=30)
        self.assertEqual(dict(s.timeouts)["list_runtimes"], 18)
        s = 가짜서버({"execute_code": [도구오류("UNAVAILABLE")]})
        r = run(s, timeout=10)
        self.assertEqual((r["ok"], r["cleanup"]), (False, "deleted"))
        self.assertEqual((sum(sleeps), now[0]), (10, 10))
        sleeps.clear()
        run(가짜서버({"create_runtime": [도구오류("UNAVAILABLE")]}), timeout=1.5)
        self.assertEqual(sleeps[:2], [1, 0.5])

    def test_GE12_답이_오면_연결을_안기다림(self):
        import http.server

        class H(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self):
                rid = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["id"]
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                answer = json.dumps({"jsonrpc": "2.0", "id": rid, "result": {"v": "가" * 3000}}, ensure_ascii=False).encode()
                parts = [b": ping\r\n\r\n", b'data: {"jsonrpc":"2.0","method":"n"}\n\n', b'data: {"id":999,"result":{}}\n\n', b"data: " + answer[:501], answer[501:] + b"\r", b"\n\r\n"]
                try:
                    for p in parts:
                        self.wfile.write(b"%x\r\n" % len(p) + p + b"\r\n")
                        self.wfile.flush()
                        time.sleep(0.02)
                    time.sleep(8)                        # 답을 다 보내고도 연결을 잡고 있는다
                except OSError:
                    pass

            def log_message(self, *a):
                pass
        client = rc.ColabMcpClient("t", url=self.serve(H) + "/mcp")
        t = time.monotonic()
        self.assertEqual(client.rpc("x", {}, 6)["v"], "가" * 3000)
        self.assertLess(time.monotonic() - t, 4)


class 마감_노트북(Base):
    NAME = 회귀_노트북.NAME
    setUp, setup_cell, lock = 회귀_노트북.setUp, 회귀_노트북.setup_cell, 회귀_노트북.lock

    def fin(self, ns):
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(nbs.FINALIZE, "fin", "exec"), ns)

    def test_GD1_잠금을_뺏기면_남의_결과를_안덮음(self):
        lock, res = self.job / ".running.lock", self.job / "result.json"
        for when in ("먼저", "해시중", "사라짐"):
            with self.subTest(when):
                ns = self.setup_cell(('JOB_ID = ""', f'JOB_ID = "{self.r["job_id"]}"'), ("ALLOW_RERUN = False", "ALLOW_RERUN = True"), deps=True)
                (ns["OUT"] / "a.json").write_bytes(b"1")
                ns["STEPS"].append({"name": "x", "status": "completed"})

                def steal():
                    lock.unlink() if when == "사라짐" else lock.write_text(json.dumps({"token": "B", "runtime_id": "B", "pid": 1, "beat": time.time()}), encoding="utf-8")
                    res.write_bytes(b"B")
                if when == "해시중":
                    real = ns["sha256_file"]
                    ns["sha256_file"] = lambda p: (real(p), steal())[0]
                else:
                    steal()
                with self.assertRaisesRegex(Exception, "잠금이 내 것이 아니라"):
                    self.fin(ns)
                self.assertEqual(res.read_bytes(), b"B")
                self.assertEqual(lock.exists(), when != "사라짐")      # 남의 잠금도 안 푼다
                self.assertFalse(list(self.job.glob("result.json.*")))
                lock.unlink(missing_ok=True)
                res.unlink()

    def test_GD1_잠깐_못읽은_것은_뺏긴_것이_아님(self):
        ns = self.setup_cell(("LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 120", "LOCK_BEAT_SEC, LOCK_STALE_SEC, LOCK_SETTLE_SEC = 0.1"), deps=True)
        (ns["OUT"] / "a.json").write_bytes(b"1")
        ns["STEPS"].append({"name": "x", "status": "completed"})
        real, n = ns["read_lock"], [0]

        def flaky(p):
            n[0] += 1
            return {} if n[0] in (1, 2) else real(p)
        ns["read_lock"] = flaky
        self.fin(ns)
        self.assertEqual(ns["RESULT"]["status"], "completed")

    def test_CD2_준비코드가_터져도_결과와_잠금해제(self):
        makers = {"01_synkbrief_radio_post.ipynb": lambda: j.prepare_radio([self.wav("z.wav")], confirmed=True, ccu=FREE),
                  "02_pulse_post_studio.ipynb": lambda: j.prepare_post([self.file("a.mp4")], confirmed=True, ccu=FREE),
                  "03_gpu_quality_gate.ipynb": lambda: j.prepare_qa([self.file("a.mp4")], confirmed=True, ccu=FREE),
                  "05_synk_pattern_and_finetune.ipynb": lambda: j.prepare_pattern(repo=가짜저장소(Path(tempfile.mkdtemp(dir=self.dir)) / "repo"), ccu=FREE)}
        for name, make in makers.items():
            for tail in (False, True):
                with self.subTest(name, tail=tail):
                    r = make()
                    job, ns = Path(r["job_dir"]), {"__name__": "nb"}
                    with 모델없음(self), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        for cell in nbs.build_notebook(name)["cells"][1:]:
                            tag = cell["metadata"]["tags"][0]
                            src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix()).replace('JOB_ID = ""', f'JOB_ID = "{r["job_id"]}"')
                            if tag == "pipeline" and "def run_all" in src:
                                if tail:                 # 단계 사이의 코드가 터진다
                                    src = src.replace("def run_all():\n", 'def run_all():\n    raise KeyError("boom")\n')
                                else:                    # 맨 위 준비 코드가 터진다
                                    self.assertEqual(len(re.findall(r"(?m)^try:$", src)), 1)
                                    src = re.sub(r"(?m)^try:\n", 'try:\n    raise ImportError("boom")\n', src, count=1)
                            exec(compile(src, tag, "exec"), ns)
                    res = json.loads((job / "result.json").read_text(encoding="utf-8"))
                    self.assertEqual((res["status"], [s["name"] for s in res["steps"]]), ("failed", ["pipeline" if tail else "pipeline_prepare"]))
                    self.assertIn("boom", res["steps"][0]["reason"])
                    self.assertFalse(list(job.glob(".running.lock*")))
                    with self.assertRaisesRegex(c.ColabError, "boom"):
                        j.recover(r["job_id"], self.dir / "none")

    def test_GD6_일부만_된_단계는_partial(self):
        ns = self.setup_cell(deps=True)
        (ns["OUT"] / "a.json").write_bytes(b"1")

        def some():
            raise ns["PartialStep"]("no_audio: 영상 2개 가운데 1개를 재지 못했다")
        with contextlib.redirect_stdout(io.StringIO()):
            ns["run_step"]("speech", some)
        self.fin(ns)
        self.assertEqual((ns["RESULT"]["status"], ns["RESULT"]["steps"][0]["status"]), ("partial", "partial"))
        self.assertEqual(j.recover(self.r["job_id"], self.dir / "d")["job_status"], "partial")

    def test_GD10_마지막_칸은_코드여야_함(self):
        def check(**kw):
            x = nbs.build_notebook(self.NAME)
            x["cells"][-1].update(kw)
            return any("result.json을 쓰지" in p for p in nbs.validate_notebook(x))
        self.assertFalse(check())
        md = nbs.build_notebook(self.NAME)
        md["cells"][-1] = {"id": "m", "cell_type": "markdown", "metadata": {}, "source": ["result.json finalize()"]}
        self.assertTrue(any("result.json을 쓰지" in p for p in nbs.validate_notebook(md)))
        self.assertTrue(check(source=["# result.json\n", "print('finalize()')\n"]))
        self.assertTrue(check(source=[nbs.FINALIZE.replace("RESULT = finalize()", "RESULT = None  # finalize()")]))
        self.assertTrue(check(source=[nbs.FINALIZE.replace('os.replace(tmp, JOB / "result.json")', "pass")]))


class 마감_라디오(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("01_synkbrief_radio_post.ipynb")
    check, pairs = 재검수_라디오.check, 재검수_라디오.pairs

    def test_GD2_고유어_수(self):
        f = self.n["extract_facts"]
        for t, v, u in (("서른 명", "30", "명"), ("한 시간", "1", "시간"), ("두 배", "2", "배"), ("세 곳", "3", "곳"), ("네 개월", "4", "개월"), ("다섯 건", "5", "건"), ("스무 명", "20", "명"), ("스물다섯 명이", "25", "명"),
                        ("서른 두 개", "32", "개"), ("아흔아홉 명은", "99", "명"), ("백서른 명", "130", "명"), ("백 서른 명", "130", "명"), ("열명", "10", "명")):
            with self.subTest(t):
                self.assertEqual(f(t), {("num", v, u)})
        tens = {v: k for k, v in self.n["NATIVE_TEN"].items() if k != "스무"}
        ones = {v: k for k, v in self.n["NATIVE_ONE"].items()}
        for k in range(1, 100):
            word = "스무" if k == 20 else tens.get(k // 10 * 10, "") + ones.get(k % 10, "")
            self.assertEqual(f(word + " 명"), {("num", str(k), "명")}, word)
        for t in ("두세 명", "서너 개", "유명한 곳", "편한 명소", "한 배를 탔다", "한 건물", "네 개인", "두 배경", "한곳에", "새해 세배를", "수백 서른 명", "열 개발자"):
            with self.subTest(t):
                self.assertEqual({x for x in f(t) if x[0] == "num"}, set())
        self.pairs([("참석자는 서른 명이었다", "참석자는 20명이었다", True), ("참석자는 서른 명이었다", "참석자는 30명이었다", False), ("참석자는 30명이었다", "참석자는 서른 명이었다", False),
                    ("스물다섯 개를", "25개를", False), ("스물다섯 개를", "26개를", True)])

    def test_GD3_한글자_법(self):
        law = lambda t: {v for k, v, _ in self.n["extract_facts"](t) if k == "law"}
        for t in ("상법", "민법", "형법", "헌법", "세법"):
            with self.subTest(t):
                self.assertEqual((law(t), law(f"여당이 {t}을 개정한다"), law(f"여당 {t}상")), ({t},) * 3)
        for t in ("방법", "문법", "수법", "기법", "화법", "용법", "비법", "불법", "합법", "편법", "악법", "사법", "입법", "준법", "적법", "위법", "어법", "필법", "주법", "도법", "검법", "권법", "보법", "심법", "전법", "병법", "마법", "해법", "요법", "제법", "이 법", "새 법"):
            with self.subTest(t):
                self.assertEqual(law(f"좋은 {t}을 찾았다"), set())
        self.assertEqual(law("민법적 해석"), set())
        self.pairs([("민법을 개정한다", "상법을 개정한다", True), ("상법을 개정한다", "상법을 개정한다", False), ("여당 상법은", "상법", False)])

    def test_GD4_대본_일부만_맞으면_확인(self):
        f, heard = self.n["split_script_report"], [{"word": f"말{i}", "start": i, "end": i + 0.5} for i in range(10)]
        for n, want in ((3, "low_alignment_confidence"), (5, "low_alignment_confidence"), (6, None), (10, None)):
            self.assertEqual(f(" ".join(w["word"] for w in heard), heard[:n], [(0.0, 10.0)])[1]["warning"], want, n)


class 마감_검수(Base):
    nb = 회귀_검수.nb

    @unittest.skipIf(np is None or cv2 is None or not shutil.which("ffmpeg"), "numpy, cv2나 ffmpeg 없음")
    def test_GD5_첫_영상트랙만_읽음(self):
        v = self.src / "two.mkv"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=white:s=64x36:r=30:d=1", "-f", "lavfi", "-i", "color=black:s=1280x720:r=30:d=2",
                        "-map", "0:v", "-map", "1:v", "-c:v", "ffv1", "-disposition:v", "0", str(v)], check=True)
        ns = self.nb(j.prepare_qa([v], confirmed=True, ccu=FREE))
        frames = list(ns["read_video"](v, 64))
        self.assertEqual(len(frames), 30)
        self.assertGreater(min(f.mean() for _, f in frames), 200)

    @unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
    def test_GD6_소리없는_영상이_섞이면_partial(self):
        ns = self.nb(j.prepare_qa([self.file("a.mp4"), self.file("b.mp4")], confirmed=True, ccu=FREE))
        first = ns["VIDEOS"][0]

        def step(bad):
            def one(v):
                if v in bad:
                    raise ns["SkipStep"]("no_audio")
            with contextlib.redirect_stdout(io.StringIO()):
                ns["run_qa_step"]("speech", lambda: ns["each_video"](one))
            return ns["STEPS"][-1]["status"]
        self.assertEqual((step([first]), step([]), step(ns["VIDEOS"])), ("partial", "completed", "skipped"))
        self.assertIn("no_audio", ns["STEPS"][-3]["reason"])
        self.assertEqual([x["reason"] for x in ns["REPORT"][first]["확인"]], ["no_audio"] * 2)

    @unittest.skipIf(np is None, "numpy 없음")
    def test_CD4_소리와_영상의_시각이_안밀림(self):
        n = pure("03_gpu_quality_gate.ipynb")
        hop, frames = 533 / 16000, 200 * 30
        t = np.arange(math.ceil(200 / hop) + 1) * hop
        env = n["sound_at_frames"](np.abs((t % 10) - 5), frames, hop)      # 10초마다 꺾이는 소리
        self.assertEqual(len(env), frames)
        for sec in (5, 95, 195):
            self.assertAlmostEqual(int(np.argmin(env[(sec - 2) * 30:(sec + 2) * 30])) / 30 + sec - 2, sec, delta=0.034)
        short = n["sound_at_frames"]([5.0, 1.0, 3.0], 30, hop)
        self.assertEqual((len(short), short[-1]), (30, 1.0))
        self.assertEqual(n["sound_at_frames"]([], 3, hop).tolist(), [0, 0, 0])


class 마감_후반(Base):
    def post(self, *names):
        ns = {"np": np, "cv2": cv2, "os": os, "subprocess": subprocess, "Path": Path}
        for node in ast.parse(nbs.POST_RUN).body:
            if getattr(node, "name", "") in names:
                exec(compile(ast.Module([node], []), "post", "exec"), ns)
        return ns

    @unittest.skipIf(np is None, "numpy 없음")
    def test_CD3_ffmpeg가_죽은_까닭을_남김(self):
        ns, real = self.post("VideoWriter"), subprocess.Popen
        dead = [sys.executable, "-c", "import sys; sys.stderr.write('No space left on device'); sys.stderr.flush(); sys.exit(5)"]
        with patch.object(subprocess, "Popen", lambda cmd, **k: real(dead, **k)):
            with self.assertRaisesRegex(RuntimeError, "끝 코드 5.*No space left") as e:
                with ns["VideoWriter"](self.dir / "o.mp4", 640, 360, 24) as vw:
                    for _ in range(200):
                        vw.write(np.zeros((360, 640, 3), np.uint8))
        self.assertIsInstance(e.exception.__cause__, OSError)
        self.assertEqual([p for p in self.dir.iterdir() if p.suffix in (".mp4", ".log")], [])

    @unittest.skipIf(np is None or cv2 is None, "numpy나 cv2 없음")
    def test_GD7_상자는_하나씩_넣음(self):
        ns, calls = self.post("make_masks"), []

        class Proc:                                      # 4.56.0처럼 상자가 여럿이면 실패하고, 넣을 때마다 앞 대상의 새 입력 표시가 지워진다
            def init_video_session(self, **k):
                return {"new": [], "done": []}

            def add_inputs_to_inference_session(self, inference_session, frame_idx, obj_ids, input_boxes):
                if not isinstance(obj_ids, int) or np.array(input_boxes).shape != (1, 1, 4):
                    raise RuntimeError("Sizes of tensors must match")
                calls.append(obj_ids)
                inference_session["new"] = [obj_ids]

            def post_process_masks(self, m, original_sizes, binarize):
                tensor = lambda a: types.SimpleNamespace(any=lambda dim: [types.SimpleNamespace(cpu=lambda: types.SimpleNamespace(numpy=lambda: a.any(axis=dim)[0]))])
                return [type("T", (), {"__gt__": lambda s, k: tensor(np.ones((2, 1, 8, 8)) > k)})()]

        class Model:
            def __call__(self, inference_session, frame_idx):
                inference_session["done"] += inference_session["new"]
                inference_session["new"] = []

            def propagate_in_video_iterator(self, sess, start_frame_idx, reverse):
                if sess["done"] != [1, 2]:
                    raise RuntimeError(f"입력이 빠진 대상이 있다: {sess}")
                yield types.SimpleNamespace(pred_masks=0, frame_idx=0)
        torch, tr = types.ModuleType("torch"), types.ModuleType("transformers")
        torch.inference_mode = contextlib.nullcontext
        tr.Sam2VideoModel = tr.Sam2VideoProcessor = None
        img = self.dir / "1.png"
        cv2.imwrite(str(img), np.zeros((8, 8, 3), np.uint8))
        boxes, out = [[0, 0, 4, 4], [4, 4, 8, 8]], types.SimpleNamespace(write=lambda f: None)
        ns.update({**pure("02_pulse_post_studio.ipynb"), **ns})
        ns.update(OPT={"prompt": None, "target": "person"}, TARGET_TEXT={"person": "a person."}, MASK_INFO={}, OUT=self.dir, WORK=self.dir, SAM_ID="",
                  _MODELS={"sam": (Proc(), Model(), None)}, prepare_cut=lambda cut: ({"rate": "24"}, [img]), find_seeds=lambda *a: [(0, boxes)], release_memory=lambda: None,
                  track_seeds=lambda found, masks, track: [track(i, b) or {"frame": i, "boxes": len(b)} for i, b in found], VideoWriter=lambda *a: contextlib.nullcontext(out))
        (self.dir / "c").mkdir()
        with patch.dict(sys.modules, {"torch": torch, "transformers": tr}):
            ns["make_masks"]("c")
        self.assertEqual((calls, ns["MASK_INFO"]["c"]["areas"]), ([1, 2], [64]))


class 마감_패턴(Base):
    @classmethod
    def setUpClass(cls):
        cls.n = pure("05_synk_pattern_and_finetune.ipynb")

    def test_GD8_GGUF_복사가_끊기면_안남음(self):
        src, dst = self.file("a.gguf", b"12345678"), self.dir / "synk.gguf"

        def broken(a, b):
            Path(b).write_bytes(b"1234")
            raise OSError("I/O")
        with patch.object(shutil, "copyfile", broken), self.assertRaises(OSError):
            self.n["place_file"](src, dst)
        self.assertEqual(list(self.dir.glob("synk.gguf*")), [])
        self.n["place_file"](src, dst)
        self.assertEqual(dst.read_bytes(), b"12345678")
        self.assertIn("place_file(found, OUT", nbs.PATTERN_RUN)

    def test_CD5_양자화된_것을_먼저(self):
        work = self.dir / "w"
        work.mkdir()
        for name, size in (("m-F16.gguf", 900), ("m.BF16.gguf", 800), ("m-q8_0.gguf", 300), ("m.Q4_K_M.gguf", 100)):
            (work / name).write_bytes(b"x" * size)
        f = lambda: self.n["find_gguf"](work, time.time() - 60).name
        self.assertEqual(f(), "m.Q4_K_M.gguf")
        (work / "m.Q4_K_M.gguf").unlink()
        self.assertEqual(f(), "m-q8_0.gguf")
        (work / "m-q8_0.gguf").unlink()
        self.assertEqual(f(), "m-F16.gguf")

    def test_GD11_평소보다_낮은_무리는_뺌(self):
        row = lambda k, m, posts=5: {"cluster": k, "multiple_median": m, "posts": posts}
        got = self.n["good_clusters"]([row(0, 0.7), row(1, 1.0), row(2, 1.3), row(3, 2.0), row(4, 9.0, 3), row(5, None)])
        self.assertEqual([x["cluster"] for x in got], [3, 2])
        self.assertIn("good_clusters(clusters)", nbs.PATTERN_RUN)

    @unittest.skipIf(np is None, "numpy 없음")
    def test_GC5_실제로_읽을때도_U2028에서_안끊음(self):
        r = j.prepare_pattern("finetune_prepare", 가짜저장소(self.dir / "repo"), ccu=FREE)
        job, ns = Path(r["job_dir"]), {"__name__": "nb"}
        with 모델없음(self), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            for cell in nbs.build_notebook("05_synk_pattern_and_finetune.ipynb")["cells"][1:-1]:
                src = "".join(cell["source"]).replace(c.COLAB_DRIVE_ROOT, self.drive.as_posix())
                exec(compile(re.sub(r"(?m)^run_pipeline\(.*$", "", src), "nb", "exec"), ns)
            self.addCleanup(ns["release_lock"])
            lines = lambda rows: "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in rows)
            texts = [f"앞 뒤\u0085끝 {i}" for i in range(12)]
            (job / "inputs/dataset.jsonl").write_text(lines({"type": "flaw", "text": t} for t in texts), encoding="utf-8")
            (job / "inputs/chatml.jsonl").write_text(lines({"messages": [{"role": "user", "content": t}, {"role": "assistant", "content": t}]} for t in texts), encoding="utf-8")
            ns["step_pattern"]()
            ns["step_prepare"]()
        self.assertEqual([x["text"] for x in ns["RECORDS"]], texts)
        rep = json.loads((ns["OUT"] / "finetune_check.json").read_text(encoding="utf-8"))
        self.assertEqual((rep["good"], rep["bad"]), (12, []))


if __name__ == "__main__":
    unittest.main()
