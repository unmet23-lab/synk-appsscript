"""tools/colab/integrations.py: 코랩 결과를 오리진 기획, 라디오 회차 폴더, 영상 편 폴더에 잇는 다리를 망, GPU, 실제 드라이브 없이 시험한다.
python -X utf8 tests/코랩연동.test.py"""
import base64
import contextlib
import errno
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("코랩", REPO / "tools" / "코랩.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
from colab import common as c, integrations as g, job_specs as j  # noqa: E402

FREE = {"ok": True, "currentBalance": 0.0, "eligibleGpus": ["T4"], "ineligibleGpus": ["H100", "G4", "A100", "L4"], "paidUnlocked": False}
PHONE = "010-" + "1234-5678"
JINGLE = 86400
ALIGN_OK = {"chunks": 1, "anchors": 0, "match": 0.95, "unverified": False, "method": "single", "warning": None}


def 정션(link, target):
    """폴더 정션(윈도우)이나 심볼릭 링크를 만든다. 못 만들면 False."""
    try:
        if os.name == "nt":
            return subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True).returncode == 0
        link.symlink_to(target)
        return True
    except OSError:
        return False


def 정션지움(link):
    os.rmdir(link) if os.name == "nt" else link.unlink()


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(os.path.realpath(self.temp.name))
        self.drive = self.dir / "drive" / "SYNK_Colab"
        self.drive.parent.mkdir()
        self.env = patch.dict(os.environ, {"SYNK_COLAB_STATE": str(self.dir / "state"), "SYNK_COLAB_DRIVE_ROOT": str(self.drive),
                                           "SYNK_ORIGIN_COLAB_DIR": str(self.dir / "origin_out")})
        self.env.start()
        # 정리는 나중에 등록한 것부터 돈다. 시험이 만든 정션을 먼저 지운 뒤 임시 폴더를 치운다.
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.env.stop)

    def write(self, path, data):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(data, (dict, list)):
            data = json.dumps(data, ensure_ascii=False)
        path.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
        return path

    def wav(self, path, seconds=1.0, rate=48000, fill=b"\1\0\1\0"):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(path), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(fill * int(seconds * rate))
        return path

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cli.main([str(a) for a in argv])
        return code, out.getvalue(), err.getvalue()

    def finish_job(self, r, files, status="completed"):
        """준비한 작업에 노트북이 낸 것처럼 outputs와 result.json을 놓는다."""
        job = Path(r["job_dir"])
        outs = []
        for rel, data in files.items():
            p = self.write(job / "outputs" / rel, data)
            outs.append({"path": f"outputs/{rel}", "sha256": c.sha256_file(p), "size": p.stat().st_size})
        c.atomic_write_json(job / "result.json", {"schema": 1, "workflow": r["manifest"]["workflow"], "job_id": r["job_id"],
                                                  "manifest_sha256": c.sha256_file(job / "manifest.json"), "status": status,
                                                  "gpu": {"name": "T4"}, "elapsed_sec": 1, "steps": [], "outputs": outs})
        return job

    def jobs(self):
        return list(self.drive.glob("jobs/*/*"))

    def usage(self):
        p = c.state_dir() / "사용기록.jsonl"
        return p.read_text(encoding="utf-8") if p.exists() else ""


# ── 1. 오리진반영 ───────────────────────────────────────────────────────

def 인사이트(**kw):
    clusters = [
        {"cluster": 0, "size": 10, "posts": 6, "multiple_median": 1.8, "early_retention_3s_median": 62, "completion_median": 30, "examples": ["눈치 퀴즈", "막차 첫차"], "brands": ["lab"]},
        {"cluster": 1, "size": 8, "posts": 5, "multiple_median": 1.0, "examples": ["평범"]},
        {"cluster": 2, "size": 7, "posts": 4, "multiple_median": 0.7, "examples": ["안됨"]},
        {"cluster": 3, "size": 9, "posts": 2, "multiple_median": 2.5, "examples": ["작은 무리"]},
        {"cluster": 4, "size": 3, "posts": 0, "multiple_median": None, "examples": []},
        {"cluster": 5, "size": 9, "posts": 7, "multiple_median": 1.2, "examples": ["방빵팡"]},
    ]
    flaws = [{"group": f"G{i}", "category": f"갈래{i}", "count": c_} for i, c_ in enumerate((3, 9, 1, 7, 7, 2, 5))]
    return {"embedding": "x", "clustering": "kmeans", "records": 120, "noise_count": 4, "clusters": clusters, "flaws": flaws, **kw}


class 오리진반영틀(Base):
    def local(self, insights=None, charts=("cluster_performance.png",), name="받은패턴"):
        folder = self.dir / name
        self.write(folder / "insights.json", insights or 인사이트())
        self.write(folder / "insights_report.md", "# 성과 패턴 보고\n")
        for ch in charts:
            self.write(folder / ch, b"\x89PNG fake")
        return folder


class 오리진반영(오리진반영틀):
    def test_미리보기는_쓰지_않는다(self):
        r = g.reflect_origin(self.local())
        self.assertTrue(r["dry_run"])
        self.assertFalse((self.dir / "origin_out").exists())
        self.assertEqual(r["files"], ["cluster_performance.png", "latest.json", "latest.md"])
        self.assertNotIn("오리진반영", self.usage())

    def test_실행하면_스키마대로_쓴다(self):
        r = g.reflect_origin(self.local(), execute=True)
        out = self.dir / "origin_out"
        v = json.loads((out / "latest.json").read_text(encoding="utf-8"))
        for k in ("schema", "job_id", "generated_at", "records_count", "noise_count", "top_clusters", "watch_flaws", "source_sha256", "charts"):
            self.assertIn(k, v)
        self.assertEqual(v["schema"], "synk-origin-colab-pattern/v1")
        self.assertEqual((v["records_count"], v["noise_count"]), (120, 4))
        self.assertEqual(v["source_sha256"], c.sha256_file(self.dir / "받은패턴" / "insights.json"))
        self.assertEqual(v["charts"], ["cluster_performance.png"])
        self.assertEqual((out / "cluster_performance.png").read_bytes(), b"\x89PNG fake")
        md = (out / "latest.md").read_text(encoding="utf-8")
        self.assertIn("이 요약은 참고 곁자료이며 RSI 근거 관문의 외부 출처 요건을 대신하지 않는다", md)
        self.assertIn("## 결론", md)
        self.assertIn("| 무리 |", md)
        self.assertIn("| 묶음 |", md)
        self.assertFalse([p for p in out.iterdir() if p.suffix == ".tmp"])
        self.assertIn("오리진반영", self.usage())
        self.assertFalse(r["dry_run"])

    def test_평소_이하_무리는_뺀다(self):
        v, _ = g.build_origin_summary(인사이트(), "x", "0" * 64, [])
        self.assertEqual([x["cluster"] for x in v["top_clusters"]], [3, 0, 5])
        self.assertTrue(all(x["multiple_median"] > 1.0 for x in v["top_clusters"]))
        self.assertEqual([x["small_sample"] for x in v["top_clusters"]], [True, False, False])
        many = 인사이트(clusters=[{"cluster": i, "posts": 5, "multiple_median": 1.1 + i / 10} for i in range(8)])
        self.assertEqual(len(g.build_origin_summary(many, None, "0" * 64, [])[0]["top_clusters"]), 5)

    def test_반복흠_상위_다섯(self):
        v, _ = g.build_origin_summary(인사이트(), "x", "0" * 64, [])
        self.assertEqual([f["count"] for f in v["watch_flaws"]], [9, 7, 7, 5, 3])
        self.assertEqual(v["watch_flaws"][1]["group"], "G3")

    def test_잘된_무리가_없으면_그렇게_적는다(self):
        _, md = g.build_origin_summary(인사이트(clusters=[{"cluster": 0, "posts": 9, "multiple_median": 0.9}]), None, "0" * 64, [])
        self.assertIn("평소보다 잘된 무리가 없다", md)

    def test_민감정보가_있으면_쓰지_않는다(self):
        bads = (PHONE, "hong" + "@" + "example.com", "C:" + r"\Users\someone\a.txt", "415-" + "555-0132", "415." + "555.0132", "415 " + "555 0132",
                "sk-" + "test1234567890", "900101-" + "1234567")
        for i, bad in enumerate(bads):
            for where in ("examples", "group", "category"):
                with self.subTest(bad=bad, where=where):
                    ins = 인사이트()
                    if where == "examples":
                        ins["clusters"][0]["examples"] = [f"연락 {bad}"]
                    else:
                        ins["flaws"][1][where] = f"연락 {bad}"
                    folder = self.local(ins, name=f"민감{i}_{where}")
                    code, out, err = self.run_cli("오리진반영", folder, "--실행", "--json")
                    self.assertEqual(code, 2, err)
                    self.assertFalse((self.dir / "origin_out").exists())

    def test_날짜와_소수는_전화번호로_보지_않는다(self):
        for ok in ("2026-12-04", "2026-12-04T19:30:00+09:00", "3.141 592 6535", "v1.2.3", "1234-567-8901", "12.345.6789",
                   "2026.12.04", "21:53:36", "2026-12-04 21:53:36", "3.13.15", "0.125", "1,234,567", "20261204"):
            with self.subTest(ok=ok):
                self.assertFalse(any(rx.search(ok) for rx in g.EXTRA_PHONE_RES))
        ins = 인사이트()
        ins["clusters"][0]["examples"] = ["2026-12-04 발표", "1.25배"]
        self.assertTrue(g.reflect_origin(self.local(ins), execute=True)["ok"])

    def test_보호폴더로는_쓰지_않는다(self):
        with self.assertRaises(c.SafetyError):
            g.reflect_origin(self.local(), self.dir / "SYNK_금고" / "out", execute=True)
        self.assertFalse((self.dir / "SYNK_금고").exists())

    def test_정션_출력폴더를_막는다(self):
        real = self.dir / "elsewhere"
        real.mkdir()
        link = self.dir / "링크출력"
        if not 정션(link, real):
            self.skipTest("정션을 만들 수 없다")
        self.addCleanup(정션지움, link)
        for dest in (link, link / "안쪽"):
            with self.subTest(dest=dest.name), self.assertRaises(c.SafetyError):
                g.reflect_origin(self.local(), dest, execute=True)
        self.assertEqual(list(real.iterdir()), [])

    def test_회수폴더_안의_정션을_막는다(self):
        folder = self.local()
        outside = self.dir / "밖"
        outside.mkdir()
        if not 정션(folder / "sub", outside):
            self.skipTest("정션을 만들 수 없다")
        self.addCleanup(정션지움, folder / "sub")
        with self.assertRaises(c.SafetyError):
            g.reflect_origin(folder)

    def test_공용작업본_밖의_기본자리를_막는다(self):
        os.environ.pop("SYNK_ORIGIN_COLAB_DIR")
        repo = self.dir / "repo"
        repo.mkdir()
        with patch.object(g, "shared_repo", return_value=repo):
            dest, base = g.default_origin_dir()
            self.assertEqual(dest, repo / ".tmp" / "오리진" / "코랩패턴")
            g.reflect_origin(self.local(), execute=True)
            self.assertTrue((dest / "latest.md").exists())
            outside = self.dir / "outside"
            outside.mkdir()
            shutil.rmtree(repo / ".tmp")
            if not 정션(repo / ".tmp", outside):
                self.skipTest("정션을 만들 수 없다")
            self.addCleanup(정션지움, repo / ".tmp")
            with self.assertRaises(c.SafetyError):
                g.reflect_origin(self.local(name="둘째"), execute=True)

    def test_공용작업본_찾기(self):
        main = self.dir / "main"
        (main / ".git" / "worktrees" / "w").mkdir(parents=True)
        (main / ".git" / "worktrees" / "w" / "commondir").write_text("../..", encoding="utf-8")
        wt = self.dir / "wt"
        wt.mkdir()
        (wt / ".git").write_text(f"gitdir: {main / '.git' / 'worktrees' / 'w'}", encoding="utf-8")
        self.assertEqual(g.shared_repo(wt), main.resolve())
        self.assertEqual(g.shared_repo(main), main)

    def test_덮어쓰기_허락(self):
        folder = self.local()
        g.reflect_origin(folder, execute=True)
        code, _, err = self.run_cli("오리진반영", folder, "--실행")
        self.assertEqual(code, 1, err)
        self.assertEqual(self.run_cli("오리진반영", folder, "--실행", "--덮어쓰기")[0], 0)

    def test_드라이브_작업은_해시를_검증한다(self):
        repo = self.dir / "repo"
        self.write(repo / "docs" / "_ops" / "게시성과.jsonl", "")
        (repo / "docs" / "마케팅" / "제작양식").mkdir(parents=True)
        self.write(repo / "docs" / "마케팅" / "제작양식" / "흠갈래.json", {"묶음": {"A": "소리"}, "줄": [{"번호": 1, "묶음": "A"}]})
        r = j.prepare_pattern(repo=repo, ccu=FREE)
        job = self.finish_job(r, {"insights.json": json.dumps(인사이트()), "insights_report.md": "# 보고\n", "flaw_frequency.png": b"png"})
        got = g.reflect_origin(r["job_id"], execute=True)
        self.assertTrue(got["verified"])
        self.assertEqual(json.loads((self.dir / "origin_out" / "latest.json").read_text(encoding="utf-8"))["job_id"], r["job_id"])
        (job / "outputs" / "insights.json").write_text("{}", encoding="utf-8")
        with self.assertRaises(c.ColabError):
            g.reflect_origin(r["job_id"])

    def test_다른_작업의_결과는_받지_않는다(self):
        self.write(self.dir / "v.mp4", b"video")
        r = j.prepare_qa([self.dir / "v.mp4"], confirmed=True, ccu=FREE)
        self.finish_job(r, {"insights.json": json.dumps(인사이트()), "insights_report.md": "# 보고\n"})
        with self.assertRaises(c.ColabError):
            g.reflect_origin(r["job_id"])

    def test_깨진_인사이트(self):
        for bad in ({"clusters": "x"}, {"clusters": [{"multiple_median": "많음"}]}, {"clusters": [], "flaws": [{"group": "A"}]}):
            with self.subTest(bad=bad), self.assertRaises(c.ColabError):
                g.reflect_origin(self.local(bad, name=f"깨짐{len(json.dumps(bad))}"))


# ── 2. 라디오 ──────────────────────────────────────────────────────────

def 낱말(corner, offset, *items):
    return [{"word": w, "start": offset + s, "end": offset + e, "corner": corner, "host": h} for w, s, e, h in items]


class 라디오(Base):
    def episode(self, name="ep_20261204", state=True, chapters=True, brief=True, glossary=True, seconds=(1.0, 1.0)):
        ep = self.dir / name
        corners, cursor = [], 0
        for i, sec in enumerate(seconds, 1):
            w = self.wav(ep / "corners" / f"corner_{i:02d}.wav", sec, fill=bytes([i, 0, i, 0]))
            jingle = None if i == 1 else cursor
            if i > 1:
                cursor += JINGLE
            corners.append({"index": i, "title": f"{i}부", "state": "normalized", "wavPath": f"corners/corner_{i:02d}.wav",
                            "wavSha256": c.sha256_file(w), "samples": int(sec * 48000), "jingleStartSample": jingle, "audioStartSample": cursor})
            cursor += int(sec * 48000)
        if state:
            self.write(ep / "episode_state.json", {"schema": "x", "corners": [{k: x[k] for k in ("index", "title", "state", "wavPath", "wavSha256", "samples")} for x in corners]})
        if chapters:
            self.write(ep / "chapters.json", {"schema": "synkbrief-radio-chapters/v1", "sampleRate": 48000, "totalSamples": cursor, "briefSha256": "a" * 64,
                                              "corners": [{"index": x["index"], "title": x["title"], "jingleStartSample": x["jingleStartSample"],
                                                           "audioStartSample": x["audioStartSample"], "audioStartSec": x["audioStartSample"] / 48000,
                                                           "samples": x["samples"], "wavSha256": x["wavSha256"]} for x in corners]})
        if brief:
            self.write(ep / "brief.json", {"schema": "synkbrief-radio-brief/v1", "corners": [
                {"index": 1, "title": "글로벌 테크", "card": {"debate": {"motion": "AI 칩 수출", "keyFacts": [{"text": "예산 3,500억 원", "url": "https://x.go.kr/a", "date": "2026-11-30"}],
                                                                      "policy": [{"where": "한국", "text": "AI 기본법 시행", "url": "https://x.go.kr/b"}],
                                                                      "sideA": [{"text": "속도가 먼저다", "url": "https://a.com"}], "sideB": [{"text": "안전망이 먼저다", "url": "https://b.com"}]}}},
                {"index": 2, "title": "정책", "card": None}]})
        if glossary:
            self.write(ep / "glossary.json", {"schema": "synkbrief-radio-glossary/v1", "pronunciationMap": {"오푸스": "오퍼스", "오프스": "오퍼스", "젬나이": "제미나이"}, "factAnchors": {}})
        return ep

    def staged(self, r, role):
        job = Path(r["job_dir"])
        return [job / x["staged"] for x in r["manifest"]["inputs"] if x["role"] == role]


class 라디오준비(라디오):
    def test_회차_폴더를_읽어_작업을_놓는다(self):
        ep = self.episode()
        r = g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        self.assertTrue(r["ok"])
        m = r["manifest"]
        corners = m["options"]["chapters"]["corners"]
        self.assertEqual([x["audioStartSample"] for x in corners], [0, 48000 + JINGLE])
        self.assertEqual(corners[1]["jingleStartSample"], 48000)
        self.assertEqual([x["original_name"] for x in m["inputs"] if x["role"] == "corner"], ["corner_01.wav", "corner_02.wav"])
        brief = self.staged(r, "brief")[0].read_text(encoding="utf-8")
        for text in ("예산 3,500억 원", "AI 기본법 시행", "속도가 먼저다", "안전망이 먼저다", "안건: AI 칩 수출"):
            self.assertIn(text, brief)
        self.assertNotIn("https://", brief)
        gloss = json.loads(self.staged(r, "glossary")[0].read_text(encoding="utf-8"))
        self.assertEqual(gloss, {"오퍼스": ["오푸스", "오프스"], "제미나이": ["젬나이"]})
        self.assertEqual(r["episode"]["glossary_terms"], 2)
        self.assertFalse(list((c.state_dir() / "스테이징").iterdir()))
        self.assertNotIn("briefSha256", json.dumps(m, ensure_ascii=False))

    def test_용어사전_뒤집기(self):
        self.assertEqual(g.glossary_for_colab({"pronunciationMap": {"오푸스": "오퍼스"}}), {"오퍼스": ["오푸스"]})
        self.assertEqual(g.glossary_for_colab({"pronunciationMap": {"오퍼스": ["오푸스", "오푸스"]}}), {"오퍼스": ["오푸스"]})
        self.assertEqual(g.glossary_for_colab({"schema": "x"}), {})
        self.assertEqual(g.glossary_for_colab({"a": "B", "c": "B"}), {"B": ["a", "c"]})
        for bad in ({"pronunciationMap": []}, {"pronunciationMap": {"a": 3}}, {"pronunciationMap": {"a": " "}}):
            with self.subTest(bad=bad), self.assertRaises(c.ColabError):
                g.glossary_for_colab(bad)

    def test_상태만_있어도_된다(self):
        ep = self.episode(chapters=False, brief=False, glossary=False)
        r = g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        self.assertEqual(r["episode"]["chapters"], "built")
        self.assertEqual(self.staged(r, "brief"), [])

    def test_챕터만_있으면_기본_자리의_wav를_쓴다(self):
        ep = self.episode(state=False)
        r = g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        self.assertEqual([x["wav"] for x in r["episode"]["corners"]], ["corners/corner_01.wav", "corners/corner_02.wav"])

    def test_정규화_안된_코너(self):
        ep = self.episode(chapters=False)
        self.write(ep / "episode_state.json", {"corners": [{"index": 1, "state": "pending"}]})
        with self.assertRaises(c.ColabError):
            g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        shutil.rmtree(ep)
        (self.dir / "빈회차").mkdir()
        with self.assertRaises(c.ColabError):
            g.prepare_radio_episode(self.dir / "빈회차", confirmed=True, ccu=FREE)

    def test_개인자료_경로를_막는다(self):
        for name in ("학생_회차", "고객_1", "녹음본_ep", "실사_ep", "실존인물"):
            with self.subTest(name=name):
                ep = self.episode(name=name)
                code, _, err = self.run_cli("라디오준비", ep, "--공개안전확인")
                self.assertEqual(code, 2, err)
        self.assertEqual(self.jobs(), [])

    def test_상위경로_탈출을_막는다(self):
        ep = self.episode(chapters=False)
        self.wav(self.dir / "outside.wav")
        state = json.loads((ep / "episode_state.json").read_text(encoding="utf-8"))
        for rel in ("../outside.wav", str(self.dir / "outside.wav"), "corners/../../outside.wav"):
            with self.subTest(rel=rel):
                state["corners"][0]["wavPath"] = rel
                self.write(ep / "episode_state.json", state)
                with self.assertRaises(c.SafetyError):
                    g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        with self.assertRaises(c.SafetyError):
            g.prepare_radio_episode(str(ep) + "/../" + ep.name, confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])

    def test_정션_코너폴더를_막는다(self):
        ep = self.episode(chapters=False)
        outside = self.dir / "밖소리"
        shutil.move(str(ep / "corners"), str(outside))
        if not 정션(ep / "corners", outside):
            self.skipTest("정션을 만들 수 없다")
        self.addCleanup(정션지움, ep / "corners")
        with self.assertRaises(c.SafetyError):
            g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)

    def test_브리프_폴더의_corner_json도_읽는다(self):
        ep = self.episode()
        self.write(ep / "brief.json", {"corners": [{"index": 2, "title": "정책", "sourcesDir": "brief/corner_02"}]})
        self.write(ep / "brief" / "corner_02" / "corner.json", {"card": {"debate": {"keyFacts": [{"text": "반도체 20조 원", "url": "https://motie.go.kr/a", "date": "2026-11-28"}]}}})
        r = g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        self.assertIn("반도체 20조 원", self.staged(r, "brief")[0].read_text(encoding="utf-8"))

    def test_브리프에_연락처가_있으면_막는다(self):
        ep = self.episode()
        self.write(ep / "brief.json", {"corners": [{"index": 1, "card": {"debate": {"keyFacts": [{"text": f"문의 {PHONE}", "url": "https://x.go.kr/c", "date": "2026-11-30"}]}}}]})
        with self.assertRaises(c.SafetyError):
            g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        self.assertEqual(self.jobs(), [])
        self.assertFalse(list((c.state_dir() / "스테이징").iterdir()))

    def test_공개안전확인이_없으면_막는다(self):
        code, _, err = self.run_cli("라디오준비", self.episode())
        self.assertEqual(code, 2, err)
        self.assertEqual(self.jobs(), [])


class 라디오적용틀(라디오):
    def setUp(self):
        라디오.setUp(self)
        self.ep = self.episode()
        self.r = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
        self.off2 = (48000 + JINGLE) / 48000
        words = 낱말("corner_01", 0.0, ("안녕하세요", 0.1, 0.4, "host_left"), ("오퍼스", 0.5, 0.8, "host_right")) + \
            낱말("corner_02", self.off2, ("예산은", 0.2, 0.5, "host_left"), ("3,500억", 0.6, 0.9, "host_left"))
        self.merged = {"language": "ko", "corners": [{"id": "corner_01", "audioStartSec": 0.0}, {"id": "corner_02", "audioStartSec": self.off2}],
                       "words": words, "raw_asr_words": words, "glossaryChanges": []}
        self.outputs = {"transcript_merged.json": json.dumps(self.merged, ensure_ascii=False), "fact_mismatch.json": '{"status": "ok", "hold_publish": false, "items": []}',
                        "shorts_candidates.json": '{"candidates": []}', "waveform.json": '{"fps": 30}', "subtitles-ko.srt": "1\n00:00:00,100 --> 00:00:00,800\n안녕하세요\n",
                        "chapters.json": json.dumps({"sampleRate": 48000, "totalSamples": 48000 + JINGLE + 48000, "corners": [{"id": f"corner_0{i}", "audioSamples": 48000, "audioStartSample": 0 if i == 1 else 48000 + JINGLE,
                                                                  "jingleStartSample": None if i == 1 else 48000,
                                                                  "wavSha256": c.sha256_file(self.ep / "corners" / f"corner_0{i}.wav")} for i in (1, 2)]})}

    def key(self, i):
        return g.scribe_cache_key(c.sha256_file(self.ep / "corners" / f"corner_{i:02d}.wav"))


class 라디오적용(라디오적용틀):
    def test_캐시키가_자막_mjs와_같다(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node가 없다")
        sha = "ab" * 32
        url = (REPO / "tools" / "라디오제작" / "lib" / "자막.mjs").as_uri()
        code = (f"import {{ scribeCacheKey, SCRIBE_SETTINGS }} from {json.dumps(url)};"
                f"const colab = {json.dumps(g.COLAB_SETTINGS)};"
                f"console.log(JSON.stringify([scribeCacheKey({json.dumps(sha)}), scribeCacheKey({json.dumps(sha)}, colab), SCRIBE_SETTINGS]));")
        out = subprocess.run([node, "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        scribe, colab, settings = json.loads(out.stdout.strip().splitlines()[-1])
        self.assertEqual(settings, g.SCRIBE_SETTINGS)
        self.assertEqual(g.scribe_cache_key(sha, g.SCRIBE_SETTINGS), scribe)
        self.assertEqual(g.scribe_cache_key(sha), colab)
        self.assertNotEqual(scribe, colab)

    def test_캐시키_공식(self):
        import hashlib
        sha = "cd" * 32
        self.assertEqual(g.scribe_cache_key(sha), hashlib.sha256(f"{sha}colab_whisper_dirizekortrue2word".replace("dirize", "diarize").encode()).hexdigest())
        self.assertEqual(g.transcript_name(3, "k"), "transcript_03_k.json")

    def test_미리보기는_쓰지_않는다(self):
        self.finish_job(self.r, self.outputs)
        info = g.apply_radio(self.ep, self.r["job_id"])
        self.assertTrue(info["dry_run"] and info["verified"])
        self.assertFalse((self.ep / "transcripts").exists())
        self.assertFalse((self.ep / "colab_post").exists())

    def test_코너_오프셋을_빼서_scribe_꼴로_쓴다(self):
        self.finish_job(self.r, self.outputs)
        code, out, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행", "--json")
        self.assertEqual(code, 0, err)
        f2 = self.ep / "transcripts" / f"transcript_02_{self.key(2)}.json"
        d2 = json.loads(f2.read_text(encoding="utf-8"))
        self.assertEqual([(w["text"], w["start"], w["end"]) for w in d2["words"]], [("예산은", 0.2, 0.5), ("3,500억", 0.6, 0.9)])
        self.assertEqual(d2["words"][0], {"text": "예산은", "start": 0.2, "end": 0.5, "speaker_id": "host_left", "type": "word"})
        self.assertEqual((d2["source"], d2["job_id"], d2["cacheKey"]), ("colab_whisper_diarize", self.r["job_id"], self.key(2)))
        self.assertEqual(d2["settings"], g.COLAB_SETTINGS)
        self.assertEqual(d2["wavSha256"], c.sha256_file(self.ep / "corners" / "corner_02.wav"))
        self.assertTrue(g.usable_transcript(d2))
        for n in ("subtitles-ko.srt", "fact_mismatch.json", "shorts_candidates.json", "waveform.json", "colab_import_meta.json"):
            self.assertTrue((self.ep / "colab_post" / n).exists(), n)
        self.assertFalse((self.ep / "subtitles-ko.srt").exists())
        meta = json.loads((self.ep / "colab_post" / "colab_import_meta.json").read_text(encoding="utf-8"))
        self.assertEqual([x["cacheKey"] for x in meta["corners"]], [self.key(1), self.key(2)])
        self.assertIn("라디오적용", self.usage())

    def test_기존_scribe_파일은_건드리지_않는다(self):
        self.finish_job(self.r, self.outputs)
        sha = c.sha256_file(self.ep / "corners" / "corner_01.wav")
        scribe = self.write(self.ep / "transcripts" / g.transcript_name(1, g.scribe_cache_key(sha, g.SCRIBE_SETTINGS)), '{"words": [{"text": "원본"}]}')
        mine = self.write(self.ep / "subtitles-ko.srt", "사람이 고친 자막")
        facts = self.write(self.ep / "fact_mismatch.json", '{"status": "scribe"}')
        g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertEqual(scribe.read_text(encoding="utf-8"), '{"words": [{"text": "원본"}]}')
        self.assertEqual(mine.read_text(encoding="utf-8"), "사람이 고친 자막")
        self.assertEqual(facts.read_text(encoding="utf-8"), '{"status": "scribe"}')
        self.assertEqual(len(list((self.ep / "transcripts").glob("transcript_01_*.json"))), 2)

    def test_덮어쓰기가_없으면_두번째는_멈춘다(self):
        self.finish_job(self.r, self.outputs)
        g.apply_radio(self.ep, self.r["job_id"], execute=True)
        f1 = self.ep / "transcripts" / f"transcript_01_{self.key(1)}.json"
        before = f1.read_bytes()
        code, _, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 1, err)
        self.assertEqual(f1.read_bytes(), before)
        self.assertEqual(self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행", "--덮어쓰기")[0], 0)

    def test_깨진_낱말_시각을_거부한다(self):
        for bad in ({"start": 0.5, "end": 0.2}, {"start": "0.1", "end": 0.4}, {"start": None, "end": 0.4}, {"start": -1.0, "end": -0.5}):
            with self.subTest(bad=bad):
                m = json.loads(json.dumps(self.merged))
                m["raw_asr_words"][0].update(bad)
                r = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
                self.finish_job(r, {**self.outputs, "transcript_merged.json": json.dumps(m, ensure_ascii=False)})
                with self.assertRaises(c.ColabError):
                    g.apply_radio(self.ep, r["job_id"], execute=True)
                self.assertFalse((self.ep / "transcripts").exists())

    def test_낱말이_없는_코너는_거부한다(self):
        m = json.loads(json.dumps(self.merged))
        m["raw_asr_words"] = [w for w in m["raw_asr_words"] if w["corner"] == "corner_01"]
        self.finish_job(self.r, {**self.outputs, "transcript_merged.json": json.dumps(m, ensure_ascii=False)})
        with self.assertRaises(c.ColabError):
            g.apply_radio(self.ep, self.r["job_id"], execute=True)

    def test_다른_회차_소리면_막는다(self):
        self.finish_job(self.r, self.outputs)
        self.wav(self.ep / "corners" / "corner_02.wav", 1.0, fill=b"\x09\0\x09\0")
        state = json.loads((self.ep / "episode_state.json").read_text(encoding="utf-8"))
        for x in state["corners"]:
            x.pop("wavSha256")
        self.write(self.ep / "episode_state.json", state)
        (self.ep / "chapters.json").unlink()
        code, _, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertFalse((self.ep / "transcripts").exists())

    def test_기록과_다른_소리면_막는다(self):
        self.finish_job(self.r, self.outputs)
        self.wav(self.ep / "corners" / "corner_01.wav", 1.0, fill=b"\7\0\7\0")
        with self.assertRaises(c.SafetyError):
            g.apply_radio(self.ep, self.r["job_id"])

    def test_로컬_회수폴더는_코너_지문과_길이로_견준다(self):
        folder = self.dir / "회수본"
        for n, data in self.outputs.items():
            self.write(folder / n, data)
        info = g.apply_radio(self.ep, folder, execute=True)
        self.assertFalse(info["verified"])
        self.assertTrue((self.ep / "transcripts" / f"transcript_01_{self.key(1)}.json").exists())
        bad = self.dir / "회수본2"
        ch = json.loads(self.outputs["chapters.json"])
        ch["corners"][0]["audioSamples"] = 1
        for n, data in {**self.outputs, "chapters.json": json.dumps(ch)}.items():
            self.write(bad / n, data)
        with self.assertRaises(c.SafetyError):
            g.apply_radio(self.ep, bad)
        (bad / "chapters.json").unlink()
        with self.assertRaises(c.ColabError):
            g.apply_radio(self.ep, bad)

    def test_코너_수가_다르면_막는다(self):
        m = json.loads(json.dumps(self.merged))
        m["corners"] = m["corners"][:1]
        self.finish_job(self.r, {**self.outputs, "transcript_merged.json": json.dumps(m, ensure_ascii=False)})
        with self.assertRaises(c.SafetyError):
            g.apply_radio(self.ep, self.r["job_id"])

    def test_쓸만한_받아쓰기_기준(self):
        ok = {"words": [{"text": "가", "start": 0, "end": 0.1}, {"text": "", "start": None}, {"type": "audio_event", "text": "(웃음)"}]}
        self.assertTrue(g.usable_transcript(ok))
        for bad in ({}, {"words": []}, {"words": [{"type": "audio_event", "text": "(웃음)", "start": 0, "end": 1}]},
                    {"words": [{"text": "가", "start": 1, "end": 0.5}]}, {"words": [{"text": "가", "start": "x", "end": 1}]}):
            with self.subTest(bad=bad):
                self.assertFalse(g.usable_transcript(bad))


# ── 3. 영상 편 폴더 ────────────────────────────────────────────────────

class 편준비틀(Base):
    def make(self, name="PULSE_편_20261204"):
        ep = self.dir / name
        ep.mkdir()
        return ep


class 편준비(편준비틀):
    def test_대표영상_찾기(self):
        ep = self.make()
        final = self.write(ep / "최종.mp4", b"final")
        post = self.write(ep / "게시" / "ko" / "video.mp4", b"post")
        os.utime(final, (time.time() - 100, time.time() - 100))
        self.assertEqual(g.find_main_video(ep), post)
        os.utime(post, (time.time() - 200, time.time() - 200))
        self.assertEqual(g.find_main_video(ep), final)
        with self.assertRaises(c.ColabError):
            g.find_main_video(self.make("빈편"))

    def test_컷표_경계_뽑기(self):
        real = {"seq": [["C0", "0.0"]], "detail": [{"cut": "C0", "t": 0, "dur": 0.3}, {"cut": "S1", "t": 0.3, "dur": 5.9}, {"cut": "S2", "t": 6.2, "dur": 6}]}
        self.assertEqual(g.cut_seconds(real)[0], [0.3, 6.2])
        self.assertEqual(g.cut_seconds({"cuts": [{"duration": 2}, {"duration": "1.5"}, {"duration": 3}]})[0], [2.0, 3.5])
        self.assertEqual(g.cut_seconds({"장면": [{"길이": 4}, {"길이": 4}]})[0], [4.0])
        self.assertEqual(g.cut_seconds({"shots": [{"시작": 0}, {"시작": 1.25}, {"start": "3"}]})[0], [1.25, 3.0])
        self.assertEqual(g.cut_seconds([{"sec": 1}, {"sec": 2}])[0], [1.0])
        for bad in ({}, {"cuts": "x"}, {"cuts": [{"이름": "a"}]}, {"cuts": [{"dur": -1}, {"dur": 2}]}, "글"):
            with self.subTest(bad=bad):
                cuts, meta = g.cut_seconds(bad)
                self.assertEqual(cuts, [])
                self.assertTrue(meta["error"])

    def test_검수는_컷표_경계를_넘긴다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        self.write(ep / "컷표.json", {"detail": [{"t": 0, "dur": 2}, {"t": 2, "dur": 3.9}, {"t": 5.9, "dur": 1}]})
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual(r["manifest"]["workflow"], "qa")
        self.assertEqual(r["manifest"]["options"]["cuts"], [2.0, 5.9])
        self.assertEqual(r["episode"]["cut_table"]["cuts"], [2.0, 5.9])
        self.assertEqual(r["manifest"]["inputs"][0]["original_name"], "최종.mp4")

    def test_깨진_컷표는_빈_경계로_진행한다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        self.write(ep / "컷표.json", {"틀": 2})
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual(r["manifest"]["options"]["cuts"], [])
        self.assertTrue(r["episode"]["cut_table"]["error"])

    def test_후반은_후반공방_작업이다(self):
        ep = self.make()
        v = self.write(ep / "컷A.mp4", b"a")
        code, out, err = self.run_cli("편준비", ep, "--후반", "--영상", v, "--대상", "face", "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertEqual(r["manifest"]["workflow"], "post")
        self.assertEqual(r["manifest"]["options"]["target"], "face")
        self.assertIsNone(r["episode"]["cut_table"])

    def test_검수나_후반을_골라야_한다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        self.assertEqual(self.run_cli("편준비", ep, "--공개안전확인")[0], 1)
        self.assertEqual(self.run_cli("편준비", ep, "--검수", "--후반", "--공개안전확인")[0], 1)
        self.assertEqual(self.jobs(), [])

    def test_보호폴더와_상위경로를_막는다(self):
        bad = self.make("SYNK_보안_편")
        self.write(bad / "최종.mp4", b"x")
        for ep in (bad, str(self.make("편2")) + "/../편2"):
            with self.subTest(ep=str(ep)), self.assertRaises(c.SafetyError):
                g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)


class 검수적용틀(Base):
    def setUp(self):
        Base.setUp(self)
        self.ep = self.dir / "PULSE_편_20261204"
        self.video = self.write(self.ep / "최종.mp4", b"final video bytes")
        self.script = self.write(self.dir / "대본.txt", "안녕 반갑습니다.\n")
        self.r = self.prep()

    def prep(self, videos=None, ep=None, script=True):
        return g.prepare_episode_video(ep or self.ep, "qa", videos, script=self.script if script else None, confirmed=True, ccu=FREE)

    def words(self, sha=None, timebase="video"):
        return json.dumps({"source": "최종.mp4", "source_sha256": sha or c.sha256_file(self.video), "timebase": timebase,
                           "words": [{"word": "안녕", "start": 0.1, "end": 0.4}]}, ensure_ascii=False)

    def report(self, *videos, alignment=ALIGN_OK):
        videos = videos or (self.video,)
        metrics = {f"inputs/input_{i:03d}.mp4": {"video": Path(v).name, "sha256": c.sha256_file(v), **({"alignment": alignment} if alignment is not None else {})}
                   for i, v in enumerate(videos, 1)}
        return json.dumps({"걸림": [], "확인": [{"video": "최종.mp4", "item": "x"}], "통과": [{"item": "y"}, {"item": "z"}], "ranking": [], "metrics": metrics})


class 검수적용(검수적용틀):
    def test_지문이_맞으면_최종본검사에_넘긴다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        info = g.apply_qa(self.ep, self.r["job_id"])
        self.assertTrue(info["dry_run"] and info["would_be_ready_for_final_check"])
        self.assertFalse(info["ready_for_final_check"])
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())
        self.assertEqual(info["counts"], {"걸림": 0, "확인": 1, "통과": 2})
        code, out, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행", "--json")
        self.assertEqual(code, 0, err)
        info = json.loads(out)
        dest = self.ep / "게시" / "코랩검수"
        self.assertEqual(sorted(p.name for p in dest.iterdir()), ["colab_qa_import_meta.json", "qa_report.json", "최종.words.json"])
        meta = json.loads((dest / "colab_qa_import_meta.json").read_text(encoding="utf-8"))
        self.assertEqual((meta["schema"], meta["managed_files"]), ("synk-qa-colab-import/v1",
                         {"qa_report.json": c.sha256_file(dest / "qa_report.json"), "최종.words.json": c.sha256_file(dest / "최종.words.json")}))
        self.assertIn("게시/코랩검수/colab_qa_import_meta.json", info["files"])
        self.assertEqual(len(info["commands"]), 1)
        self.assertIn("python -I -X utf8 tools/최종본검사.py", info["commands"][0])
        self.assertIn("--받아쓰기", info["commands"][0])
        self.assertIn(str(dest / "최종.words.json"), info["commands"][0])
        self.assertEqual(info["words"][0]["video"], str(self.video))
        self.assertIn("검수적용", self.usage())

    def test_지문이_다르면_막는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words(sha="0" * 64)})
        code, _, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    def test_영상이_바뀌면_막는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        self.video.write_bytes(b"re-rendered")
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, self.r["job_id"], execute=True)

    def test_timebase가_video가_아니면_막는다(self):
        for tb in ("audio", None):
            with self.subTest(tb=tb):
                r = self.prep()
                self.finish_job(r, {"qa_report.json": self.report(), "최종.words.json": self.words(timebase=tb)})
                self.assertEqual(self.run_cli("검수적용", self.ep, r["job_id"], "--실행")[0], 2)

    def test_미검증_낱말은_승격하지_않는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.unverified.json": self.words()})
        info = g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        self.assertEqual(sorted(p.name for p in dest.iterdir()), ["colab_qa_import_meta.json", "qa_report.json"])
        self.assertFalse(list(self.ep.rglob("*.words.json")))
        self.assertFalse(info["ready_for_final_check"])
        self.assertEqual(info["commands"], [])
        self.assertEqual([u["file"] for u in info["unverified_words"]], ["최종.words.unverified.json"])

    def test_검증본과_미검증본이_함께_있어도_미검증본은_빠진다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words(), "다른.words.unverified.json": self.words(sha="1" * 64)})
        info = g.apply_qa(self.ep, self.r["job_id"], execute=True)
        self.assertTrue(info["ready_for_final_check"])
        self.assertEqual(sorted(p.name for p in (self.ep / "게시" / "코랩검수").iterdir()), ["colab_qa_import_meta.json", "qa_report.json", "최종.words.json"])

    def test_게시_폴더의_영상과도_견준다(self):
        post = self.write(self.ep / "게시" / "ko" / "video.mp4", b"post render")
        r = self.prep([post])
        words = json.dumps({**json.loads(self.words(sha=c.sha256_file(post))), "source": "video.mp4"})
        self.finish_job(r, {"qa_report.json": self.report(post), "video.words.json": words})
        info = g.apply_qa(self.ep, r["job_id"])
        self.assertEqual(info["words"][0]["video"], str(post))

    def test_덮어쓰기_규칙(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        self.assertEqual(self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행")[0], 1)
        self.assertEqual(self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행", "--덮어쓰기")[0], 0)

    def test_깨진_낱말_파일(self):
        bad = json.dumps({"source_sha256": c.sha256_file(self.video), "timebase": "video", "words": [{"word": "가", "start": 1, "end": 0}]})
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": bad})
        with self.assertRaises(c.ColabError):
            g.apply_qa(self.ep, self.r["job_id"])


# ── 4. 1차 교차 검수(GA1~GA13, CA1~CA8) 회귀 ───────────────────────────

def 바꿔치기복사(target):
    """이름이 target으로 끝나는 파일을 복사할 때만 한 바이트를 덧붙인다(복사하는 사이 원본이 바뀐 꼴)."""
    real = shutil.copyfile

    def fake(src, dst, *a, **k):
        out = real(src, dst, *a, **k)
        if str(src).endswith(target):
            with open(dst, "ab") as f:
                f.write(b"!")
        return out
    return patch.object(g.shutil, "copyfile", fake)


def 남은_임시(folder):
    folder = Path(folder)
    return [p.name for p in folder.rglob("*") if p.name.endswith((".tmp", ".bak"))] if folder.exists() else []


def 둘이_동시에(test, fn):
    """같은 일을 두 스레드에서 동시에 돌려 (성공 수, 오류 목록). 멈춘 스레드가 시험을 붙잡지 않게 데몬으로 돌리고 끝났는지 본다."""
    barrier, errors, ok = threading.Barrier(2), [], []

    def run():
        barrier.wait()
        try:
            fn()
            ok.append(1)
        except c.ColabError as e:
            errors.append(e)
    ts = [threading.Thread(target=run, daemon=True) for _ in range(2)]
    for t in ts:
        t.start()
    for t in ts:
        t.join(60)
        test.assertFalse(t.is_alive(), "동시 적용 스레드가 60초 안에 끝나지 않았다")
    return len(ok), errors


class 검수적용_지문(검수적용틀):
    def test_대본없는_검수도_다시_구운_영상은_막는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report()})
        self.video.write_bytes(b"final video byteZ")          # 같은 크기로 다시 구웠다
        code, _, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    def test_대본없는_검수를_다른_편에_적용하면_막는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.unverified.json": self.words()})
        other = self.dir / "다른편"
        self.write(other / "최종.mp4", b"another episode")
        with self.assertRaises(c.SafetyError):
            g.apply_qa(other, self.r["job_id"], execute=True)
        self.assertFalse((other / "게시").exists())
        self.assertTrue(g.apply_qa(self.ep, self.r["job_id"])["dry_run"])

    def test_보고서_지문이_올린_영상과_다르면_막는다(self):
        stranger = self.write(self.dir / "남.mp4", b"stranger")
        self.finish_job(self.r, {"qa_report.json": self.report(self.video, stranger)})
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, self.r["job_id"])
        bad = json.dumps({"걸림": [], "metrics": {"a": {"sha256": "xyz"}}})
        r = g.prepare_episode_video(self.ep, "qa", confirmed=True, ccu=FREE)
        self.finish_job(r, {"qa_report.json": bad})
        with self.assertRaises(c.ColabError):
            g.apply_qa(self.ep, r["job_id"])

    def test_로컬_회수폴더는_보고서_지문이_있어야_한다(self):
        folder = self.dir / "회수QA"
        self.write(folder / "qa_report.json", json.dumps({"걸림": [], "metrics": {}}))
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, folder)
        self.write(folder / "qa_report.json", json.dumps({"걸림": [], "metrics": {"inputs/input_001.mp4": {"video": "최종.mp4"}}}))
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, folder)
        self.write(folder / "qa_report.json", self.report())
        self.assertFalse(g.apply_qa(self.ep, folder, execute=True)["verified"])
        self.video.write_bytes(b"re-rendered again")
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, folder, execute=True, overwrite=True)

    def test_같은_바이트_영상이_여럿이면_원본_이름으로_고른다(self):
        twin = self.write(self.ep / "게시" / "ko" / "video.mp4", self.video.read_bytes())
        r = self.prep([self.video, twin])
        self.finish_job(r, {"qa_report.json": self.report(self.video, twin), "최종.words.json": self.words(),
                            "video.words.json": json.dumps({**json.loads(self.words()), "source": "video.mp4"})})
        info = g.apply_qa(self.ep, r["job_id"], execute=True)
        by = {w["file"]: w for w in info["words"]}
        self.assertEqual(by["최종.words.json"]["video"], str(self.video))
        self.assertEqual(by["video.words.json"]["video"], str(twin))
        self.assertTrue(all(w["final_check_compatible"] for w in info["words"]))
        self.assertEqual(len(info["commands"]), 2)
        self.assertTrue(any(f"'{self.video}'" in cmd and "최종.words.json" in cmd for cmd in info["commands"]))
        try:
            fspec = importlib.util.spec_from_file_location("최종본검사_시험", REPO / "tools" / "최종본검사.py")
            final = importlib.util.module_from_spec(fspec)
            fspec.loader.exec_module(final)
        except ImportError as e:
            self.skipTest(f"최종본검사를 불러올 수 없다: {e}")
        doc = json.loads((self.ep / "게시" / "코랩검수" / "최종.words.json").read_text(encoding="utf-8"))
        self.assertIsNone(final.TranscriptSource(Path(by["최종.words.json"]["video"])).problem(doc))
        self.assertIsNotNone(final.TranscriptSource(twin).problem(doc))

    def test_이름이_맞는_영상이_없으면_명령에서_뺀다(self):
        twin = self.write(self.ep / "게시" / "ko" / "video.mp4", self.video.read_bytes())
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        self.video.unlink()
        info = g.apply_qa(self.ep, self.r["job_id"])
        self.assertEqual(info["commands"], [])
        self.assertFalse(info["ready_for_final_check"])
        self.assertFalse(info["words"][0]["final_check_compatible"])
        self.assertEqual(info["words"][0]["video"], str(twin))
        self.assertIn("최종본검사가 제외한다", info["words"][0]["note"])
        code, out, err = self.run_cli("검수적용", self.ep, self.r["job_id"])
        self.assertEqual(code, 0, err)
        self.assertIn("경고: 최종.words.json은 최종본검사 명령에서 뺐다", out)

    def test_하위폴더_영상도_찾는다(self):
        ep = self.dir / "하위편"
        nested = self.write(ep / "out" / "최종.mp4", b"nested final")
        self.write(ep / "게시" / "코랩검수" / "옛.mp4", b"nested final")      # 검수 보관 폴더는 보지 않는다
        self.assertEqual(g.episode_videos(ep), [nested])
        code, out, err = self.run_cli("편준비", ep, "--검수", "--영상", nested, "--대본", self.script, "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        words = json.dumps({"source": "최종.mp4", "source_sha256": c.sha256_file(nested), "timebase": "video", "words": [{"word": "가", "start": 0, "end": 0.2}]})
        self.finish_job(r, {"qa_report.json": self.report(nested), "최종.words.json": words})
        info = g.apply_qa(ep, r["job_id"], execute=True)
        self.assertEqual(info["words"][0]["video"], str(nested))
        self.assertTrue(info["ready_for_final_check"])

    def test_동시에_적용하면_하나만_된다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        ok, errors = 둘이_동시에(self, lambda: g.apply_qa(self.ep, self.r["job_id"], execute=True))
        self.assertEqual((ok, len(errors)), (1, 1), errors)
        self.assertIn("이미 있는 파일", str(errors[0]))
        dest = self.ep / "게시" / "코랩검수"
        self.assertEqual((dest / "최종.words.json").read_text(encoding="utf-8"), self.words())
        self.assertEqual(남은_임시(dest), [])

    def test_복사하는_사이_바뀌면_아무것도_바꾸지_않는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        with 바꿔치기복사("최종.words.json"), self.assertRaises(c.ColabError):
            g.apply_qa(self.ep, self.r["job_id"], execute=True)
        self.assertEqual(list((self.ep / "게시" / "코랩검수").glob("*")) if (self.ep / "게시" / "코랩검수").exists() else [], [])
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        before = {p.name: p.read_bytes() for p in dest.iterdir()}
        with 바꿔치기복사("최종.words.json"), self.assertRaises(c.ColabError):
            g.apply_qa(self.ep, self.r["job_id"], execute=True, overwrite=True)
        self.assertEqual({p.name: p.read_bytes() for p in dest.iterdir()}, before)
        self.assertEqual(남은_임시(dest), [])

    def test_검증한_뒤_바뀐_드라이브_파일은_막는다(self):
        job = self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        real = g.load_outputs

        def tampered(*a, **k):
            out = real(*a, **k)
            (job / "outputs" / "최종.words.json").write_text(self.words().replace("안녕", "안냥"), encoding="utf-8")
            return out
        with patch.object(g, "load_outputs", tampered), self.assertRaises(c.ColabError) as cm:
            g.apply_qa(self.ep, self.r["job_id"], execute=True)
        self.assertIn("검증한 뒤 바뀌었다", str(cm.exception))
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())


class 편준비_검수(편준비틀):
    def test_언어를_고른다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        code, out, err = self.run_cli("편준비", ep, "--검수", "--언어", "en", "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertEqual(r["manifest"]["options"]["language"], "en")
        self.assertEqual(r["episode"]["language"], "en")
        self.assertEqual(self.run_cli("편준비", ep, "--검수", "--언어", "EN!", "--공개안전확인")[0], 1)

    def test_문법이_깨진_컷표도_경계_없이_진행한다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        self.write(ep / "컷표.json", "{broken")
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual(r["manifest"]["options"]["cuts"], [])
        self.assertIn("컷표.json", r["episode"]["cut_table"]["error"])

    def test_정션_컷표는_막는다(self):
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        target = self.dir / "밖컷표"
        target.mkdir()
        if not 정션(ep / "컷표.json", target):
            self.skipTest("정션을 만들 수 없다")
        self.addCleanup(정션지움, ep / "컷표.json")
        code, _, err = self.run_cli("편준비", ep, "--검수", "--공개안전확인")
        self.assertEqual(code, 2, err)
        self.assertEqual(self.jobs(), [])

    def test_천초가_넘는_경계도_밀리초까지_남긴다(self):
        self.assertEqual([g._fmt_sec(v) for v in (2.0, 5.87, 1234.567, 12345.678)], ["2", "5.87", "1234.567", "12345.678"])
        ep = self.make()
        self.write(ep / "최종.mp4", b"final")
        self.write(ep / "컷표.json", {"detail": [{"t": 0}, {"t": 1234.567}, {"t": 12345.678}]})
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual(r["manifest"]["options"]["cuts"], [1234.567, 12345.678])


class 라디오준비_검수(라디오):
    def staged_ok(self, ep):
        return g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)

    def test_코너_지문을_매니페스트에_싣는다(self):
        ep = self.episode()
        r = self.staged_ok(ep)
        got = [x["wavSha256"] for x in r["manifest"]["options"]["chapters"]["corners"]]
        self.assertEqual(got, [c.sha256_file(ep / "corners" / f"corner_0{i}.wav") for i in (1, 2)])

    def test_합본뒤_코너만_다시_만들면_막는다(self):
        ep = self.episode()
        new = self.wav(ep / "corners" / "corner_02.wav", 1.0, fill=b"\x09\0\x09\0")
        state = json.loads((ep / "episode_state.json").read_text(encoding="utf-8"))
        state["corners"][1]["wavSha256"] = c.sha256_file(new)
        self.write(ep / "episode_state.json", state)
        code, _, err = self.run_cli("라디오준비", ep, "--공개안전확인")
        self.assertEqual(code, 2, err)
        self.assertIn("지문(wavSha256)이 다르다", err)
        self.assertEqual(self.jobs(), [])

    def test_기록과_실제_소리가_다르면_준비하지_않는다(self):
        for kw in ({}, {"state": False}, {"chapters": False}):
            with self.subTest(**kw):
                ep = self.episode(name=f"ep_{len(kw)}_{'_'.join(kw)}", **kw)
                self.wav(ep / "corners" / "corner_01.wav", 1.0, fill=b"\x07\0\x07\0")
                with self.assertRaises(c.SafetyError):
                    self.staged_ok(ep)
        self.assertEqual(self.jobs(), [])

    def test_길이_기록이_다르면_막는다(self):
        ep = self.episode()
        new = self.wav(ep / "corners" / "corner_01.wav", 0.5, fill=b"\x07\0\x07\0")
        for name in ("episode_state.json", "chapters.json"):
            v = json.loads((ep / name).read_text(encoding="utf-8"))
            v["corners"][0]["wavSha256"] = c.sha256_file(new)
            self.write(ep / name, v)
        with self.assertRaises(c.SafetyError):
            self.staged_ok(ep)

    def test_합본_소리가_기록과_다르면_막는다(self):
        ep = self.episode()
        full = self.wav(ep / "episode_full.wav", 0.2)
        ch = json.loads((ep / "chapters.json").read_text(encoding="utf-8"))
        ch["episodeWavSha256"] = c.sha256_file(full)
        self.write(ep / "chapters.json", ch)
        self.staged_ok(ep)
        self.wav(ep / "episode_full.wav", 0.3)
        with self.assertRaises(c.SafetyError):
            self.staged_ok(ep)

    def test_다시_만드는_중인_코너는_막는다(self):
        for chapters in (True, False):
            with self.subTest(chapters=chapters):
                ep = self.episode(name=f"ep_pending_{chapters}", chapters=chapters)
                state = json.loads((ep / "episode_state.json").read_text(encoding="utf-8"))
                state["corners"][1]["state"] = "pending"            # 옛 wavPath와 지문은 남아 있다
                self.write(ep / "episode_state.json", state)
                with self.assertRaises(c.ColabError) as cm:
                    self.staged_ok(ep)
                self.assertNotIsInstance(cm.exception, c.SafetyError)
                self.assertIn("정규화 안 된 코너", str(cm.exception))
                state["corners"][1].pop("state")
                self.write(ep / "episode_state.json", state)
                with self.assertRaises(c.ColabError):
                    self.staged_ok(ep)

    def test_두_기록의_코너_목록이나_자리가_다르면_막는다(self):
        ep = self.episode()
        state = json.loads((ep / "episode_state.json").read_text(encoding="utf-8"))
        self.write(ep / "episode_state.json", {**state, "corners": state["corners"][:1]})
        with self.assertRaises(c.ColabError):
            self.staged_ok(ep)
        self.write(ep / "episode_state.json", state)
        ch = json.loads((ep / "chapters.json").read_text(encoding="utf-8"))
        self.wav(ep / "corners" / "other.wav", 1.0)
        ch["corners"][0]["wavPath"] = "corners/other.wav"
        self.write(ep / "chapters.json", ch)
        with self.assertRaises(c.SafetyError):
            self.staged_ok(ep)

    def test_카드_사실도_브리프에_넣는다(self):
        ep = self.episode()
        self.write(ep / "brief.json", {"corners": [
            {"index": 1, "title": "글로벌", "card": {"debate": {}, "facts": [
                {"name": "예산", "value": "3500억 원", "sourceUrl": "https://x.go.kr/budget", "quote": "q"},
                {"name": "미정", "value": None, "sourceUrl": "https://x.go.kr/none"}, {"name": "참", "value": True}]}},
            {"index": 2, "title": "정책", "sourcesDir": "brief/corner_02"}]})
        self.write(ep / "brief" / "corner_02" / "corner.json", {"card": {"facts": [{"name": "투자", "value": 20, "sourceUrl": "https://y.kr"}]}})
        r = self.staged_ok(ep)
        brief = self.staged(r, "brief")[0].read_text(encoding="utf-8")
        self.assertIn("예산: 3500억 원", brief)
        self.assertIn("투자: 20", brief)
        self.assertNotIn("https://", brief)
        self.assertNotIn("미정", brief)
        self.assertNotIn("참:", brief)

    def test_정렬은_대본이_있어야_한다(self):
        ep = self.episode()
        code, _, err = self.run_cli("라디오준비", ep, "--정렬", "--공개안전확인")
        self.assertEqual(code, 1, err)
        self.assertEqual(self.jobs(), [])
        s1 = self.write(self.dir / "s1.txt", "안녕하세요 첫 코너입니다.\n")
        s2 = self.write(self.dir / "s2.txt", "두 번째 코너입니다.\n")
        code, out, err = self.run_cli("라디오준비", ep, "--정렬", "--대본", s1, s2, "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertIs(r["manifest"]["options"]["align"], True)
        scripts = [x["script"] for x in r["manifest"]["options"]["chapters"]["corners"]]
        self.assertTrue(all(scripts), scripts)
        self.assertEqual(r["episode"]["scripts"], 2)
        self.assertEqual(sorted(x["original_name"] for x in r["manifest"]["inputs"] if x["role"] == "script"), ["s1.txt", "s2.txt"])


class 라디오적용_검수(라디오적용틀):
    def local(self, name, **over):
        folder = self.dir / name
        for n, data in {**self.outputs, **over}.items():
            if data is not None:
                self.write(folder / n, data)
        return folder

    def test_로컬_회수본은_같은_길이로_바뀐_소리를_막는다(self):
        old = self.local("옛회수본")
        new = self.wav(self.ep / "corners" / "corner_02.wav", 1.0, fill=b"\x09\0\x09\0")     # 같은 48000샘플
        for name in ("episode_state.json", "chapters.json"):
            v = json.loads((self.ep / name).read_text(encoding="utf-8"))
            v["corners"][1]["wavSha256"] = c.sha256_file(new)
            self.write(self.ep / name, v)
        with self.assertRaises(c.SafetyError):
            g.apply_radio(self.ep, old, execute=True)
        self.assertFalse((self.ep / "transcripts").exists())

    def test_로컬_회수본에_코너_지문이_없으면_막는다(self):
        ch = {"corners": [{"id": "corner_01", "audioSamples": 48000}, {"id": "corner_02", "audioSamples": 48000}]}
        folder = self.local("지문없는회수본", **{"chapters.json": json.dumps(ch)})
        with self.assertRaises(c.SafetyError) as cm:
            g.apply_radio(self.ep, folder)
        self.assertIn("wavSha256", str(cm.exception))
        ch1 = json.loads(self.outputs["chapters.json"])
        folder2 = self.local("코너하나회수본", **{"chapters.json": json.dumps({"corners": ch1["corners"][:1]})})
        with self.assertRaises(c.SafetyError):
            g.apply_radio(self.ep, folder2)

    def test_합본뒤_코너만_다시_만들면_적용도_막는다(self):
        self.finish_job(self.r, self.outputs)
        new = self.wav(self.ep / "corners" / "corner_02.wav", 1.0, fill=b"\x09\0\x09\0")
        state = json.loads((self.ep / "episode_state.json").read_text(encoding="utf-8"))
        state["corners"][1]["wavSha256"] = c.sha256_file(new)
        self.write(self.ep / "episode_state.json", state)
        code, _, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertFalse((self.ep / "transcripts").exists())

    def test_부분_결과를_덮어쓰면_옛_보관본을_지우고_경고한다(self):
        self.finish_job(self.r, self.outputs)
        g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertTrue((self.ep / "colab_post" / "fact_mismatch.json").exists())
        r2 = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
        self.finish_job(r2, {k: v for k, v in self.outputs.items() if k != "fact_mismatch.json"})
        code, _, err = self.run_cli("라디오적용", self.ep, r2["job_id"], "--실행")
        self.assertEqual(code, 1, err)
        self.assertTrue((self.ep / "colab_post" / "fact_mismatch.json").exists())
        code, out, err = self.run_cli("라디오적용", self.ep, r2["job_id"], "--실행", "--덮어쓰기")
        self.assertEqual(code, 0, err)
        self.assertFalse((self.ep / "colab_post" / "fact_mismatch.json").exists())
        self.assertIn("주의: 사실 대조 결과(fact_mismatch.json)가 없어 발행 보류 여부를 확인하지 못했다", out)
        self.assertIn("빠진 결과 파일: fact_mismatch.json", out)
        meta = json.loads((self.ep / "colab_post" / "colab_import_meta.json").read_text(encoding="utf-8"))
        self.assertIsNone(meta["hold_publish"])
        self.assertEqual(meta["job_id"], r2["job_id"])
        info = g.apply_radio(self.ep, r2["job_id"])
        self.assertIsNone(info["hold_publish"])
        self.assertEqual(info["stale"], [])
        self.assertEqual(남은_임시(self.ep), [])

    def test_옛_보관본만_남아도_허락_없이는_건드리지_않는다(self):
        stale = self.write(self.ep / "colab_post" / "fact_mismatch.json", '{"hold_publish": true}')
        r2 = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
        self.finish_job(r2, {k: v for k, v in self.outputs.items() if k != "fact_mismatch.json"})
        info = g.apply_radio(self.ep, r2["job_id"])
        self.assertIn("colab_post/fact_mismatch.json", info["conflicts"])
        with self.assertRaises(c.ColabError):
            g.apply_radio(self.ep, r2["job_id"], execute=True)
        self.assertEqual(stale.read_text(encoding="utf-8"), '{"hold_publish": true}')
        self.assertFalse((self.ep / "transcripts").exists())
        info = g.apply_radio(self.ep, r2["job_id"], execute=True, overwrite=True)
        self.assertEqual(info["removed_stale"], ["colab_post/fact_mismatch.json"])
        self.assertFalse(stale.exists())

    def test_사실대조_꼴이_다르면_막는다(self):
        for bad in ('[]', '{"status": "ok"}', '{"hold_publish": "false"}'):
            with self.subTest(bad=bad):
                r = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
                self.finish_job(r, {**self.outputs, "fact_mismatch.json": bad})
                with self.assertRaises(c.ColabError):
                    g.apply_radio(self.ep, r["job_id"])

    def test_동시에_적용하면_하나만_된다(self):
        self.finish_job(self.r, self.outputs)
        ok, errors = 둘이_동시에(self, lambda: g.apply_radio(self.ep, self.r["job_id"], execute=True))
        self.assertEqual((ok, len(errors)), (1, 1), errors)
        meta = json.loads((self.ep / "colab_post" / "colab_import_meta.json").read_text(encoding="utf-8"))
        self.assertEqual(meta["job_id"], self.r["job_id"])
        self.assertEqual(남은_임시(self.ep), [])

    def test_복사하는_사이_바뀌면_아무것도_바꾸지_않는다(self):
        self.finish_job(self.r, self.outputs)
        with 바꿔치기복사("waveform.json"), self.assertRaises(c.ColabError):
            g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertFalse((self.ep / "transcripts").exists() and list((self.ep / "transcripts").iterdir()))
        self.assertFalse((self.ep / "colab_post").exists() and list((self.ep / "colab_post").iterdir()))
        g.apply_radio(self.ep, self.r["job_id"], execute=True)
        snap = lambda: {p.relative_to(self.ep).as_posix(): p.read_bytes() for p in self.ep.rglob("*") if p.is_file()}
        before = snap()
        with 바꿔치기복사("subtitles-ko.srt"), self.assertRaises(c.ColabError):
            g.apply_radio(self.ep, self.r["job_id"], execute=True, overwrite=True)
        self.assertEqual(snap(), before)

    def test_검증한_뒤_바뀐_드라이브_파일은_막는다(self):
        job = self.finish_job(self.r, self.outputs)
        real = g.load_outputs

        def tampered(*a, **k):
            out = real(*a, **k)
            (job / "outputs" / "shorts_candidates.json").write_text('{"candidates": [1]}', encoding="utf-8")
            return out
        with patch.object(g, "load_outputs", tampered), self.assertRaises(c.ColabError) as cm:
            g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertIn("검증한 뒤 바뀌었다", str(cm.exception))
        self.assertFalse((self.ep / "transcripts").exists())


class 오리진반영_검수(오리진반영틀):
    def test_잘된_무리가_다섯을_넘으면_전체_수를_적는다(self):
        many = 인사이트(clusters=[{"cluster": i, "posts": 5, "multiple_median": 1.1 + i / 10} for i in range(8)])
        v, md = g.build_origin_summary(many, None, "0" * 64, [])
        self.assertEqual(v["top_clusters_total"], 8)
        self.assertEqual(len(v["top_clusters"]), 5)
        self.assertIn("평소보다 잘된 무리가 8개 있다(아래 표는 상위 5개)", md)
        v, md = g.build_origin_summary(인사이트(), None, "0" * 64, [])
        self.assertEqual(v["top_clusters_total"], 3)
        self.assertIn("평소보다 잘된 무리가 3개 있다. 가장", md)

    def test_깨진_인사이트는_모두_ColabError(self):
        bads = [{"clusters": [{"posts": 5, "multiple_median": 1.5}]},
                {"clusters": [{"cluster": True, "multiple_median": 1.5}]},
                {"clusters": [{"cluster": 0, "posts": "많음", "multiple_median": 1.5}]},
                {"clusters": [{"cluster": 0, "views_median": float("nan")}]},
                {"clusters": [], "flaws": [{"group": "A", "category": {"x": 1}, "count": 2}]},
                {"clusters": [], "flaws": [{"group": ["A"], "category": "b", "count": 2}]}]
        for bad in bads:
            with self.subTest(bad=bad), self.assertRaises(c.ColabError):
                g.build_origin_summary(bad, None, "0" * 64, [])

    def test_표_칸의_세로줄과_줄바꿈을_막는다(self):
        ins = 인사이트(clusters=[{"cluster": "a|b\nc", "posts": 3, "multiple_median": 1.5, "examples": ["x|y\nz"]}],
                       flaws=[{"group": "g|1", "category": "c\nd", "count": 2}])
        v, md = g.build_origin_summary(ins, None, "0" * 64, [])
        self.assertTrue(v["top_clusters"][0]["small_sample"])
        rows = [line for line in md.splitlines() if line.startswith("| ")]
        self.assertTrue(all(line.count("|") in (7, 4) for line in rows), rows)
        self.assertIn("a/b c", md)
        self.assertIn("| g/1 | c d | 2 |", md)

    def test_동시에_적용하면_하나만_된다(self):
        folder = self.local()
        ok, errors = 둘이_동시에(self, lambda: g.reflect_origin(folder, execute=True))
        self.assertEqual((ok, len(errors)), (1, 1), errors)
        self.assertEqual(남은_임시(self.dir / "origin_out"), [])

    def test_다른_프로세스가_먼저_만들면_되돌린다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        real = os.link

        def racing(src, dst, *a, **k):
            if Path(dst).name == "latest.md":
                Path(dst).write_text("다른 프로세스", encoding="utf-8")
            return real(src, dst, *a, **k)
        with patch.object(g.os, "link", racing), self.assertRaises(c.ColabError):
            g.reflect_origin(folder, execute=True)
        self.assertEqual(sorted(p.name for p in out.iterdir()), ["latest.md"])
        self.assertEqual((out / "latest.md").read_text(encoding="utf-8"), "다른 프로세스")

    def test_복사하는_사이_바뀌면_아무것도_바꾸지_않는다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        with 바꿔치기복사("cluster_performance.png"), self.assertRaises(c.ColabError):
            g.reflect_origin(folder, execute=True)
        self.assertEqual(list(out.iterdir()) if out.exists() else [], [])
        g.reflect_origin(folder, execute=True)
        before = {p.name: p.read_bytes() for p in out.iterdir()}
        ins = 인사이트()
        ins["records"] = 999
        self.write(folder / "insights.json", ins)
        with 바꿔치기복사("cluster_performance.png"), self.assertRaises(c.ColabError):
            g.reflect_origin(folder, execute=True, overwrite=True)
        self.assertEqual({p.name: p.read_bytes() for p in out.iterdir()}, before)

    def test_검증한_뒤_바뀐_드라이브_파일은_막는다(self):
        repo = self.dir / "repo"
        self.write(repo / "docs" / "_ops" / "게시성과.jsonl", "")
        self.write(repo / "docs" / "마케팅" / "제작양식" / "흠갈래.json", {"묶음": {"A": "소리"}, "줄": [{"번호": 1, "묶음": "A"}]})
        r = j.prepare_pattern(repo=repo, ccu=FREE)
        job = self.finish_job(r, {"insights.json": json.dumps(인사이트()), "insights_report.md": "# 보고\n"})
        real = g.load_outputs

        def tampered(*a, **k):
            got = real(*a, **k)
            (job / "outputs" / "insights_report.md").write_text("# 바뀜\n", encoding="utf-8")
            return got
        with patch.object(g, "load_outputs", tampered), self.assertRaises(c.ColabError) as cm:
            g.reflect_origin(r["job_id"], execute=True)
        self.assertIn("검증한 뒤 바뀌었다", str(cm.exception))
        self.assertFalse((self.dir / "origin_out").exists())


# ── 5. 2차 교차 검수(GA1~GA7, GB1~GB10, CA1~CA4, CB1~CB3) 회귀 ──────────

def 두번째_바꿔끼우기_실패(watch):
    """임시 파일을 최종 자리로 바꿔 끼우는 두 번째 os.replace에서 실패를 넣는다. 첫 번째 직전에 watch 파일이 그대로 있는지 적는다."""
    real, seen = os.replace, {"tmp": 0}

    def fake(src, dst, *a, **k):
        if str(src).endswith(".tmp"):
            seen["tmp"] += 1
            if seen["tmp"] == 1:
                seen["before"] = {str(p): Path(p).exists() for p in watch}
            if seen["tmp"] == 2:
                raise OSError(errno.EIO, "주입한 실패")
        return real(src, dst, *a, **k)
    return patch.object(g.os, "replace", fake), seen


def 폴더사진(folder):
    folder = Path(folder)
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


def 링크안됨(before=None):
    """os.link가 하드링크를 못 거는 볼륨처럼 EPERM을 낸다. before(dst)가 있으면 실패 직전에 부른다."""
    def fake(src, dst, *a, **k):
        if before:
            before(Path(dst))
        raise OSError(errno.EPERM, "unsupported")
    return patch.object(g.os, "link", fake)


class 검수적용_2차(검수적용틀):
    def local(self, name, files):
        folder = self.dir / name
        for n, data in files.items():
            self.write(folder / n, data)
        return folder

    def test_정렬_기록과_어긋나는_낱말은_막는다(self):
        for i, align in enumerate(({**ALIGN_OK, "warning": "low_match"}, {**ALIGN_OK, "unverified": True}, None)):
            with self.subTest(align=align):
                folder = self.local(f"회수정렬{i}", {"qa_report.json": self.report(alignment=align), "최종.words.json": self.words()})
                code, _, err = self.run_cli("검수적용", self.ep, folder, "--실행")
                self.assertEqual(code, 2, err)
                self.assertIn("정렬 기록이 검증 통과가 아니다", err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    def test_옛_검증본과_새_미검증본이_섞이면_막는다(self):
        folder = self.local("섞인회수", {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}),
                                      "최종.words.json": self.words(), "최종.words.unverified.json": self.words()})
        code, _, err = self.run_cli("검수적용", self.ep, folder, "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("정렬 기록이 검증 통과가 아니다", err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    def test_대본없는_드라이브_작업에_낱말이_섞이면_막는다(self):
        r = self.prep(script=False)
        self.assertIsNone(r["manifest"]["options"]["script"])
        self.finish_job(r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        code, _, err = self.run_cli("검수적용", self.ep, r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())
        r2 = self.prep(script=False)
        self.finish_job(r2, {"qa_report.json": self.report(alignment=None)})
        self.assertEqual(self.run_cli("검수적용", self.ep, r2["job_id"], "--실행")[0], 0)

    def test_덮어쓰면_옛_낱말만_치우고_사람_파일은_둔다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        memo = self.write(dest / "메모.txt", "사람이 둔 메모")
        old_unverified = self.write(dest / "참고.words.unverified.json", "{}")
        r2 = self.prep()
        self.finish_job(r2, {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}), "최종.words.unverified.json": self.words()})
        info = g.apply_qa(self.ep, r2["job_id"])
        self.assertEqual(info["stale"], ["게시/코랩검수/최종.words.json"])
        self.assertIn("게시/코랩검수/최종.words.json", info["conflicts"])
        code, out, err = self.run_cli("검수적용", self.ep, r2["job_id"])
        self.assertIn("이번 결과에 없는 옛 낱말 시각(--덮어쓰기로 적용하면 지운다)", out)
        self.assertEqual(self.run_cli("검수적용", self.ep, r2["job_id"], "--실행")[0], 1)
        self.assertTrue((dest / "최종.words.json").exists())
        code, out, err = self.run_cli("검수적용", self.ep, r2["job_id"], "--실행", "--덮어쓰기", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["removed_stale"], ["게시/코랩검수/최종.words.json"])
        self.assertFalse((dest / "최종.words.json").exists())
        self.assertEqual(memo.read_text(encoding="utf-8"), "사람이 둔 메모")
        self.assertTrue(old_unverified.exists())
        self.assertEqual(남은_임시(dest), [])

    def test_덮어쓰다_실패하면_옛_파일과_치울_파일을_모두_되돌린다(self):
        old_words = json.dumps({**json.loads(self.words()), "words": [{"word": "옛", "start": 0, "end": 0.1}]}, ensure_ascii=False)
        old_video = self.write(self.ep / "옛.mp4", b"old cut video")
        r1 = self.prep([self.video, old_video])
        self.finish_job(r1, {"qa_report.json": self.report(self.video, old_video), "최종.words.json": old_words,
                             "옛.words.json": json.dumps({**json.loads(self.words(sha=c.sha256_file(old_video))), "source": "옛.mp4"})})
        g.apply_qa(self.ep, r1["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        self.write(dest / "메모.txt", "사람이 둔 메모")
        before = 폴더사진(dest)
        r2 = self.prep()
        self.finish_job(r2, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        injected, seen = 두번째_바꿔끼우기_실패([dest / "qa_report.json", dest / "최종.words.json", dest / "옛.words.json", dest / "colab_qa_import_meta.json"])
        with injected, self.assertRaises(OSError):
            g.apply_qa(self.ep, r2["job_id"], execute=True, overwrite=True)
        self.assertTrue(all(seen["before"].values()), seen)
        self.assertEqual(폴더사진(dest), before)
        self.assertEqual(남은_임시(dest), [])

    def test_명령은_달러가_든_경로도_글자_그대로_넘긴다(self):
        ep = self.dir / "예산 $1"
        video = self.write(ep / "최종.mp4", b"budget video")
        r = self.prep(ep=ep)
        words = json.dumps({**json.loads(self.words(sha=c.sha256_file(video)))}, ensure_ascii=False)
        self.finish_job(r, {"qa_report.json": self.report(video), "최종.words.json": words})
        code, out, err = self.run_cli("검수적용", ep, r["job_id"], "--실행", "--json")
        self.assertEqual(code, 0, err)
        info = json.loads(out)
        dest = ep / "게시" / "코랩검수" / "최종.words.json"
        argv = ["python", "-I", "-X", "utf8", "tools/최종본검사.py", str(video), "--받아쓰기", str(dest)]
        self.assertEqual(info["command_argv"], [argv])
        cmd = info["commands"][0]
        self.assertIn(f"'{video}'", cmd)
        self.assertIn(f"'{dest}'", cmd)
        self.assertEqual(g._ps_quote("it's"), "'it''s'")
        for bad in ("a\nb", "a\rb", "a\0b"):
            with self.subTest(bad=repr(bad)), self.assertRaises(c.SafetyError):
                g._ps_quote(bad)
        ps = shutil.which("pwsh") or shutil.which("powershell")
        if not ps:
            self.skipTest("PowerShell이 없다")
        script = ("[Console]::OutputEncoding = [Text.Encoding]::UTF8\n"
                  "function python { foreach ($a in $args) { [Console]::Out.WriteLine($a) } }\n" + cmd + "\n")
        run = subprocess.run([ps, "-NoProfile", "-NonInteractive", "-EncodedCommand", base64.b64encode(script.encode("utf-16-le")).decode("ascii")],
                             capture_output=True, timeout=120)
        self.assertEqual(run.returncode, 0, run.stderr.decode("utf-8", "replace"))
        lines = [x.strip() for x in run.stdout.decode("utf-8-sig").splitlines() if x.strip()]
        self.assertEqual(lines[-3:], [str(video), "--받아쓰기", str(dest)])
        self.assertIn("tools/최종본검사.py", lines)

    def test_사용기록이_실패해도_들인_결과는_성공이다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        with patch.object(g.c, "append_usage", side_effect=c.ColabError("잠금")):
            code, out, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 0, err)
        self.assertIn("사용기록 저장 건너뜀: 잠금", out)
        self.assertTrue((self.ep / "게시" / "코랩검수" / "최종.words.json").exists())

    def test_미리보기는_적용_뒤에_돌릴_명령으로_보여준다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        info = g.apply_qa(self.ep, self.r["job_id"])
        self.assertIs(info["ready_for_final_check"], False)
        self.assertIs(info["would_be_ready_for_final_check"], True)
        code, out, err = self.run_cli("검수적용", self.ep, self.r["job_id"])
        self.assertEqual(code, 0, err)
        self.assertIn("적용 뒤 최종본검사(--실행 필요): ", out)
        self.assertIn("쓰려면 --실행을 붙인다", out)
        info = g.apply_qa(self.ep, self.r["job_id"], execute=True)
        self.assertIs(info["ready_for_final_check"], True)


class 라디오_2차(라디오적용틀):
    def local(self, name, **over):
        folder = self.dir / name
        for n, data in {**self.outputs, **over}.items():
            self.write(folder / n, data)
        return folder

    def test_합본_자리가_밀린_작업은_막는다(self):
        ch = json.loads((self.ep / "chapters.json").read_text(encoding="utf-8"))
        ch["corners"][1]["audioStartSample"] += 48000          # 같은 코너 소리, 1초 밀린 합본
        ch["totalSamples"] += 48000
        shifted = self.write(self.dir / "밀린챕터.json", ch)
        wavs = [self.ep / "corners" / f"corner_0{i}.wav" for i in (1, 2)]
        r = j.prepare_radio(wavs, chapters=shifted, confirmed=True, ccu=FREE)
        self.finish_job(r, self.outputs)
        code, _, err = self.run_cli("라디오적용", self.ep, r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("합본 코너 시작 위치", err)
        local_ch = json.loads(self.outputs["chapters.json"])
        local_ch["corners"][1]["audioStartSample"] += 48000
        folder = self.local("밀린회수본", **{"chapters.json": json.dumps(local_ch)})
        self.assertEqual(self.run_cli("라디오적용", self.ep, folder, "--실행")[0], 2)
        for drop in ("audioStartSample", "jingleStartSample"):
            with self.subTest(drop=drop):
                ch2 = json.loads(self.outputs["chapters.json"])
                ch2["corners"][1].pop(drop)
                with self.assertRaises(c.SafetyError):
                    g.apply_radio(self.ep, self.local(f"자리없는회수본_{drop}", **{"chapters.json": json.dumps(ch2)}))
        m = json.loads(json.dumps(self.merged))
        m["corners"][1]["audioStartSec"] += 1.0
        with self.assertRaises(c.SafetyError) as cm:
            g.apply_radio(self.ep, self.local("시각밀린회수본", **{"transcript_merged.json": json.dumps(m, ensure_ascii=False)}))
        self.assertIn("transcript_merged.json의 코너 시작 시각", str(cm.exception))
        self.assertFalse((self.ep / "transcripts").exists())

    def test_챕터가_없는_회차는_기본_징글_자리와_견준다(self):
        (self.ep / "chapters.json").unlink()
        r = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
        self.finish_job(r, self.outputs)
        self.assertTrue(g.apply_radio(self.ep, r["job_id"], execute=True)["ok"])

    def test_발행보류가_오면_알린다(self):
        self.finish_job(self.r, {**self.outputs, "fact_mismatch.json": '{"status": "fact_mismatch", "hold_publish": true, "items": [{"x": 1}]}'})
        info = g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertIs(info["hold_publish"], True)
        code, out, err = self.run_cli("라디오적용", self.ep, self.r["job_id"], "--실행", "--덮어쓰기")
        self.assertEqual(code, 0, err)
        self.assertIn("사실 불일치가 있어 사람이 들어 보기 전에는 올리지 않는다", out)

    def test_덮어쓰다_실패하면_옛_보관본까지_되돌린다(self):
        self.finish_job(self.r, self.outputs)
        g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.write(self.ep / "colab_post" / "메모.txt", "사람이 둔 메모")
        before = 폴더사진(self.ep)
        r2 = g.prepare_radio_episode(self.ep, confirmed=True, ccu=FREE)
        self.finish_job(r2, {**{k: v for k, v in self.outputs.items() if k != "fact_mismatch.json"}, "waveform.json": '{"fps": 60}'})
        watch = [self.ep / "transcripts" / f"transcript_0{i}_{self.key(i)}.json" for i in (1, 2)] + [self.ep / "colab_post" / "fact_mismatch.json"]
        injected, seen = 두번째_바꿔끼우기_실패(watch)
        with injected, self.assertRaises(OSError):
            g.apply_radio(self.ep, r2["job_id"], execute=True, overwrite=True)
        self.assertTrue(all(seen["before"].values()), seen)
        self.assertEqual(폴더사진(self.ep), before)
        self.assertEqual(남은_임시(self.ep), [])

    def test_사용기록이_실패해도_들인_결과는_성공이다(self):
        self.finish_job(self.r, self.outputs)
        with patch.object(g.c, "append_usage", side_effect=OSError("디스크")):
            info = g.apply_radio(self.ep, self.r["job_id"], execute=True)
        self.assertTrue(info["ok"])
        self.assertIn("사용기록 저장 건너뜀", info["usage_warning"])
        self.assertTrue((self.ep / "colab_post" / "colab_import_meta.json").exists())


class 라디오준비_2차(라디오):
    def test_브리프는_출처_있는_항목만_넘긴다(self):
        ep = self.episode()
        self.write(ep / "brief.json", {"corners": [{"index": 1, "title": "정책", "card": {"debate": {
            "motion": "AI 지원",
            "keyFacts": [{"text": "공식 발표 예산", "url": "https://msit.go.kr/a", "date": "2026-11-30"},
                         {"text": "커뮤니티 소문", "url": "https://www.reddit.com/r/x", "date": "2026-11-30"},
                         {"text": "날짜 없는 사실", "url": "https://msit.go.kr/b"},
                         {"text": "가짜 날짜 사실", "url": "https://msit.go.kr/c", "date": "2026-02-30"},
                         "주소 없는 글 사실"],
            "policy": [{"where": "kr", "text": "지원 비율 70%", "url": None}, {"where": "kr", "text": "지원 한도 1억", "url": "https://msit.go.kr/p"},
                       {"text": "주소 꼴이 아닌 정책", "url": "msit.go.kr/p"}],
            "sideA": [{"text": "출처 없는 찬성"}, {"text": "출처 있는 찬성", "url": "https://a.example.com/x"}],
            "sideB": [{"text": "빈 호스트 반대", "url": "https://"}, {"text": "출처 있는 반대", "url": "http://192.168.0.1/b"}]}}}]})
        r = g.prepare_radio_episode(ep, confirmed=True, ccu=FREE)
        brief = self.staged(r, "brief")[0].read_text(encoding="utf-8")
        for text in ("공식 발표 예산", "지원 한도 1억", "출처 있는 찬성", "출처 있는 반대"):
            self.assertIn(text, brief)
        for text in ("지원 비율 70%", "커뮤니티 소문", "날짜 없는 사실", "가짜 날짜 사실", "주소 없는 글 사실", "주소 꼴이 아닌 정책", "출처 없는 찬성", "빈 호스트 반대"):
            self.assertNotIn(text, brief)
        self.assertNotIn("https://", brief)

    def test_출처_기준이_브리프_mjs와_같다(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node가 없다")
        urls = ["https://msit.go.kr/a", "https://www.reddit.com/r/x", "https://youtu.be/x", "http://192.168.0.1/b", "https://[::1]/x", "https://",
                "msit.go.kr/a", "https://localhost/x", "https://한국.kr/x", "ftp://a.com/x", "https://a.com x", None, "https://news.ycombinator.com/item",
                "https://msit.go.kr:99999/a", "https://msit.go.kr:65536/a", "https://msit.go.kr:65535/a", "https://msit.go.kr:abc/a", "https://msit.go.kr:/a",
                "https://%6dsit.go.kr/a", "https://%72eddit.com/r/ai", "https://www.%72eddit.com/r/a", "https://%4D%53IT.go.kr/a", "https://%zzsit.go.kr/a",
                "https://%2fsit.go.kr/a", "https://ms%20it.go.kr/a", "https://%ED%95%9C%EA%B5%AD.kr/x", "https://%ff.com/a", "https://%31%39%32.168.0.1/a",
                "https://%E2%80%8Ba.com/x", "https://%E2%80%AEa.com/x", "https://%31%39%32.168.0.999/a", "https://192.168.0.999/a",
                "https://127.1/a", "https://0x7f.0.0.1/a", "https://0177.0.0.1/a", "https://1.2.3.4.5/a", "https://a.0x/a", "https://a.123/a",
                "https://a.b.0x1g/a", "https://4294967296/a", "https://4294967295/a", "https://msit.go.kr./a", "https://1.2.3.4./a"]
        dates = ["2026-11-30", "2026-02-30", "2026-1-3", "20261130", None]
        url = (REPO / "tools" / "라디오제작" / "lib" / "브리프.mjs").as_uri()
        code = (f"import {{ isSourceUrl, isOfficialUrl, isIsoDate }} from {json.dumps(url)};"
                f"const u = {json.dumps(urls, ensure_ascii=False)}, d = {json.dumps(dates)};"
                "console.log(JSON.stringify([u.map(isSourceUrl), u.map(isOfficialUrl), d.map(isIsoDate)]));")
        out = subprocess.run([node, "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode != 0:
            self.skipTest(f"브리프.mjs를 불러오지 못했다: {out.stderr[-200:]}")
        src, off, iso = json.loads(out.stdout.strip().splitlines()[-1])
        self.assertEqual([g._is_source_url(x) for x in urls], src)
        self.assertEqual([g._is_official_url(x) for x in urls], off)
        self.assertEqual([g._is_iso_date(x) for x in dates], iso)


class 편준비_2차(Base):
    def test_직접_고른_영상에는_컷표를_기본_적용하지_않는다(self):
        ep = self.dir / "컷표편"
        self.write(ep / "최종.mp4", b"final")
        other = self.write(ep / "out" / "다른편집본.mp4", b"other cut")
        self.write(ep / "컷표.json", {"detail": [{"t": 0, "dur": 2}, {"t": 2, "dur": 3}]})
        code, out, err = self.run_cli("편준비", ep, "--검수", "--영상", other, "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertEqual(r["manifest"]["options"]["cuts"], [])
        self.assertEqual(r["episode"]["cut_table"]["cuts"], [])
        self.assertIs(r["episode"]["cut_table"]["applied"], False)
        self.assertIn("--컷표적용", r["episode"]["cut_table"]["note"])
        code, out, err = self.run_cli("편준비", ep, "--검수", "--영상", other, "--공개안전확인")
        self.assertIn("직접 고른 영상에는 컷표.json을 자동 적용하지 않았다", out)
        code, out, err = self.run_cli("편준비", ep, "--검수", "--영상", other, "--컷표적용", "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["manifest"]["options"]["cuts"], [2.0])
        self.assertEqual(g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)["manifest"]["options"]["cuts"], [2.0])

    def test_대본을_작업에_싣는다(self):
        ep = self.dir / "대본편"
        self.write(ep / "최종.mp4", b"final")
        script = self.write(self.dir / "script.txt", "안녕하세요 반갑습니다.\n")
        code, out, err = self.run_cli("편준비", ep, "--검수", "--대본", script, "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        r = json.loads(out)
        self.assertTrue(r["manifest"]["options"]["script"])
        staged = [x for x in r["manifest"]["inputs"] if x["role"] == "script"]
        self.assertEqual([x["original_name"] for x in staged], ["script.txt"])
        self.assertEqual(r["manifest"]["options"]["script"], staged[0]["staged"])

    def test_seq와_길이로_컷_시작을_채운다(self):
        self.assertEqual(g.cut_seconds({"seq": [["C2", "5.0"]], "detail": [{"cut": "C1", "t": 0}, {"cut": "C2"}]})[0], [5.0])
        self.assertEqual(g.cut_seconds({"detail": [{"t": 0, "dur": 2}, {"dur": 3}, {"dur": 1}]})[0], [2.0, 5.0])
        self.assertEqual(g.cut_seconds({"seq": [["A", 0], ["B", 1.5], ["C", "4"]], "detail": [{"cut": "A"}, {"cut": "B"}, {"cut": "C"}]})[0], [1.5, 4.0])


class 오리진반영_2차(오리진반영틀):
    def test_덮어쓰다_실패하면_옛_요약을_되돌린다(self):
        folder = self.local()
        g.reflect_origin(folder, execute=True)
        out = self.dir / "origin_out"
        before = 폴더사진(out)
        ins = 인사이트()
        ins["records"] = 999
        self.write(folder / "insights.json", ins)
        injected, seen = 두번째_바꿔끼우기_실패([out / n for n in ("cluster_performance.png", "latest.json", "latest.md")])
        with injected, self.assertRaises(OSError):
            g.reflect_origin(folder, execute=True, overwrite=True)
        self.assertTrue(all(seen["before"].values()), seen)
        self.assertEqual(폴더사진(out), before)
        self.assertEqual(남은_임시(out), [])

    def test_하드링크가_안_되는_볼륨에서도_배타적으로_만든다(self):
        out = self.dir / "origin_out"
        with 링크안됨():
            g.reflect_origin(self.local(), execute=True)
        self.assertEqual(sorted(p.name for p in out.iterdir()), ["cluster_performance.png", "latest.json", "latest.md"])
        self.assertEqual((out / "cluster_performance.png").read_bytes(), b"\x89PNG fake")
        shutil.rmtree(out)

        def racing(dst):
            if dst.name == "latest.md" and not dst.exists():
                dst.write_text("다른 프로세스", encoding="utf-8")
        with 링크안됨(racing), self.assertRaises(c.ColabError) as cm:
            g.reflect_origin(self.local(name="둘째"), execute=True)
        self.assertIn("이미 있는 파일", str(cm.exception))
        self.assertEqual(sorted(p.name for p in out.iterdir()), ["latest.md"])
        self.assertEqual((out / "latest.md").read_text(encoding="utf-8"), "다른 프로세스")

    def test_사용기록이_실패해도_들인_결과는_성공이다(self):
        with patch.object(g.c, "append_usage", side_effect=c.ColabError("잠금")):
            code, out, err = self.run_cli("오리진반영", self.local(), "--실행")
        self.assertEqual(code, 0, err)
        self.assertIn("사용기록 저장 건너뜀: 잠금", out)
        self.assertTrue((self.dir / "origin_out" / "latest.md").exists())


# ── 6. 3차 교차 검수(GA1~GA14) 회귀 ─────────────────────────────────────

CRASH_CHILD = r"""
import errno, os, sys
sys.path.insert(0, sys.argv[1])
from colab import integrations as g
mode, folder = sys.argv[2], sys.argv[3]
if mode == "overwrite":
    real = os.replace
    def fake(src, dst, *a, **k):
        # latest.json까지 바꿔 끼운 뒤 latest.md를 바꾸기 직전에 프로세스를 죽인다(강제 종료와 같다).
        if str(src).endswith(".tmp") and str(dst).endswith("latest.md"):
            os._exit(9)
        return real(src, dst, *a, **k)
    os.replace = fake
    g.reflect_origin(folder, execute=True, overwrite=True)
else:
    def nolink(*a, **k):
        raise OSError(errno.EPERM, "unsupported")
    os.link = nolink
    def die(*a, **k):
        os._exit(9)                    # O_CREAT|O_EXCL로 빈 파일을 만든 직후, 바이트를 채우기 전에 죽는다
    g.shutil.copyfileobj = die
    g.reflect_origin(folder, execute=True)
"""


def 강제종료(test, mode, folder):
    run = subprocess.run([sys.executable, "-X", "utf8", "-c", CRASH_CHILD, str(REPO / "tools"), mode, str(folder)],
                         capture_output=True, timeout=120, env=dict(os.environ))
    test.assertEqual(run.returncode, 9, run.stderr.decode("utf-8", "replace"))


class 오리진반영_3차(오리진반영틀):
    def journal(self):
        return g._lock_paths(self.dir / "origin_out")[1]

    def test_덮어쓰다_강제로_끊겨도_다음_적용이_저널로_되돌린다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        g.reflect_origin(folder, execute=True)
        before = 폴더사진(out)
        ins = 인사이트()
        ins["records"] = 999
        self.write(folder / "insights.json", ins)
        강제종료(self, "overwrite", folder)
        self.assertTrue(self.journal().exists())
        self.assertIn('"records_count": 999', (out / "latest.json").read_text(encoding="utf-8"))      # latest.json만 새 판
        self.assertEqual((out / "latest.md").read_bytes(), before["latest.md"])                       # latest.md는 옛 판
        self.assertTrue(g.reflect_origin(folder)["pending_journal"])
        self.assertEqual(g._recover_pending(out), "replacing")
        self.assertEqual(폴더사진(out), before)
        self.assertEqual(남은_임시(out), [])
        self.assertFalse(self.journal().exists())
        강제종료(self, "overwrite", folder)
        code, text, err = self.run_cli("오리진반영", folder, "--실행", "--덮어쓰기")
        self.assertEqual(code, 0, err)
        self.assertIn("그 적용 전 상태로 되돌린 뒤 적용했다", text)
        self.assertIn('"records_count": 999', (out / "latest.json").read_text(encoding="utf-8"))
        self.assertIn("기록 999건", (out / "latest.md").read_text(encoding="utf-8"))
        self.assertEqual(남은_임시(out), [])
        self.assertFalse(self.journal().exists())

    def test_하드링크_없는_볼륨에서_강제로_끊긴_빈_파일을_치운다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        강제종료(self, "create", folder)
        self.assertTrue(self.journal().exists())
        self.assertEqual((out / "cluster_performance.png").stat().st_size, 0)
        preview = g.reflect_origin(folder)
        self.assertTrue(preview["pending_journal"])
        self.assertIn("cluster_performance.png", preview["conflicts"])
        info = g.reflect_origin(folder, execute=True)
        self.assertEqual(info["recovered_journal"], "creating")
        self.assertEqual(sorted(p.name for p in out.iterdir()), ["cluster_performance.png", "latest.json", "latest.md"])
        self.assertEqual((out / "cluster_performance.png").read_bytes(), b"\x89PNG fake")
        self.assertEqual(남은_임시(out), [])
        self.assertFalse(self.journal().exists())

    def test_끊긴_자리에_남이_쓴_파일은_지우지_않는다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        강제종료(self, "create", folder)
        (out / "cluster_performance.png").write_bytes(b"someone else")
        self.assertEqual(g._recover_pending(out), "creating")
        self.assertEqual((out / "cluster_performance.png").read_bytes(), b"someone else")
        with self.assertRaises(c.ColabError):
            g.reflect_origin(folder, execute=True)

    def test_백업_복사가_디스크_부족으로_끊겨도_반쪽_복사본을_남기지_않는다(self):
        folder = self.local()
        out = self.dir / "origin_out"
        g.reflect_origin(folder, execute=True)
        before = 폴더사진(out)
        ins = 인사이트()
        ins["records"] = 999
        self.write(folder / "insights.json", ins)

        def half(src, dst, *a, **k):
            Path(dst).write_bytes(Path(src).read_bytes()[:3])
            raise OSError(errno.ENOSPC, "no space")
        with patch.object(g.shutil, "copy2", half), self.assertRaises(OSError) as cm:
            g.reflect_origin(folder, execute=True, overwrite=True)
        self.assertEqual(cm.exception.errno, errno.ENOSPC)
        self.assertEqual(폴더사진(out), before)
        self.assertEqual(남은_임시(out), [])
        self.assertFalse(self.journal().exists())

    def test_해외_전화번호도_막고_날짜와_시각은_통과한다(self):
        for i, bad in enumerate(("1-" + "415-555-0132", "020 " + "7946 0958", "020-" + "7946-0958", "0117 " + "496 0123", "03 " + "1234 5678")):
            with self.subTest(bad=bad):
                ins = 인사이트()
                ins["clusters"][0]["examples"] = [f"연락 {bad}"]
                code, _, err = self.run_cli("오리진반영", self.local(ins, name=f"해외{i}"), "--실행")
                self.assertEqual(code, 2, err)
                self.assertIn("phone", err)
        self.assertFalse((self.dir / "origin_out").exists())
        ins = 인사이트()
        ins["clusters"][0]["examples"] = ["2026-12-04 21:53:36 발표", "2026.12.04", "판 3.13.15", "1.25배"]
        self.assertTrue(g.reflect_origin(self.local(ins, name="날짜"), execute=True)["ok"])


class 검수적용_3차(검수적용틀):
    def local(self, name, files):
        folder = self.dir / name
        for n, data in files.items():
            self.write(folder / n, data)
        return folder

    def test_메타에_적힌_도구_파일만_치우고_수동교정은_둔다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        manual = self.write(dest / "수동교정.words.json", self.words().replace("안녕", "안녕하세요"))
        r2 = self.prep()
        self.finish_job(r2, {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}), "최종.words.unverified.json": self.words()})
        self.assertEqual(g.apply_qa(self.ep, r2["job_id"])["stale"], ["게시/코랩검수/최종.words.json"])
        code, out, err = self.run_cli("검수적용", self.ep, r2["job_id"], "--실행", "--덮어쓰기", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["removed_stale"], ["게시/코랩검수/최종.words.json"])
        self.assertFalse((dest / "최종.words.json").exists())
        self.assertTrue(manual.exists())
        meta = json.loads((dest / "colab_qa_import_meta.json").read_text(encoding="utf-8"))
        self.assertEqual(meta["managed_files"], {"qa_report.json": c.sha256_file(dest / "qa_report.json")})
        self.assertEqual(meta["job_id"], r2["job_id"])

    def test_메타가_없으면_있던_낱말은_사람_파일로_둔다(self):
        dest = self.ep / "게시" / "코랩검수"
        human = self.write(dest / "최종.words.json", self.words().replace("안녕", "사람"))
        self.finish_job(self.r, {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}), "최종.words.unverified.json": self.words()})
        info = g.apply_qa(self.ep, self.r["job_id"], execute=True, overwrite=True)
        self.assertEqual((info["stale"], info["removed_stale"]), ([], []))
        self.assertIn("사람", human.read_text(encoding="utf-8"))
        r2 = self.prep()
        (dest / "colab_qa_import_meta.json").unlink()
        self.finish_job(r2, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        self.assertIn("게시/코랩검수/최종.words.json", g.apply_qa(self.ep, r2["job_id"])["conflicts"])
        self.assertEqual(self.run_cli("검수적용", self.ep, r2["job_id"], "--실행")[0], 1)
        self.assertIn("사람", human.read_text(encoding="utf-8"))

    def test_정렬_통과_보고서면_옛_미검증본이_옆에_남아도_들인다(self):
        folder = self.local("다시회수", {"qa_report.json": self.report(), "최종.words.json": self.words(), "최종.words.unverified.json": self.words()})
        code, out, err = self.run_cli("검수적용", self.ep, folder, "--실행", "--json")
        self.assertEqual(code, 0, err)
        info = json.loads(out)
        self.assertEqual([w["file"] for w in info["words"]], ["최종.words.json"])
        self.assertEqual([u["file"] for u in info["unverified_words"]], ["최종.words.unverified.json"])
        self.assertTrue(info["ready_for_final_check"])
        dest = self.ep / "게시" / "코랩검수"
        self.assertEqual(sorted(p.name for p in dest.iterdir()), ["colab_qa_import_meta.json", "qa_report.json", "최종.words.json"])
        for i, bad in enumerate(({**ALIGN_OK, "unverified": True}, {**ALIGN_OK, "warning": "low_match"}, None)):
            with self.subTest(bad=bad):
                folder = self.local(f"미검증회수{i}", {"qa_report.json": self.report(alignment=bad), "최종.words.json": self.words()})
                with self.assertRaises(c.SafetyError):
                    g.apply_qa(self.ep, folder)

    def test_같은_지문의_낱말이_보고서보다_많으면_막는다(self):
        video = self.write(self.ep / "게시" / "ko" / "video.mp4", b"second cut")
        sha = c.sha256_file(video)
        doc = lambda: json.dumps({**json.loads(self.words(sha=sha)), "source": "video.mp4"}, ensure_ascii=False)
        folder = self.local("동명회수", {"qa_report.json": self.report(video), "video.words.json": doc(), "video_2.words.json": doc()})
        code, _, err = self.run_cli("검수적용", self.ep, folder, "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("보고서의 검증된 영상 수보다 많은 낱말 파일", err)
        folder = self.local("엉뚱회수", {"qa_report.json": self.report(video), "다른이름.words.json": doc()})
        with self.assertRaises(c.SafetyError) as cm:
            g.apply_qa(self.ep, folder)
        self.assertIn("어느 정렬 통과 영상 이름과도 맞지 않는다", str(cm.exception))
        folder = self.local("옛편회수", {"qa_report.json": self.report(video), "video.words.json": doc(),
                                       "video_2.words.json": json.dumps({**json.loads(self.words()), "source": "video.mp4"})})
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, folder)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    def test_동명_영상_둘은_노트북이_지은_이름대로_들인다(self):
        a = self.write(self.ep / "게시" / "ko" / "video.mp4", b"ko cut")
        b = self.write(self.ep / "게시" / "en" / "video.mp4", b"en cut")
        doc = lambda v: json.dumps({**json.loads(self.words(sha=c.sha256_file(v))), "source": "video.mp4"}, ensure_ascii=False)
        folder = self.local("동명둘", {"qa_report.json": self.report(a, b), "video.words.json": doc(a), "video_2.words.json": doc(b)})
        info = g.apply_qa(self.ep, folder)
        self.assertEqual({w["file"]: w["video"] for w in info["words"]}, {"video.words.json": str(a), "video_2.words.json": str(b)})
        swapped = self.local("동명뒤바뀜", {"qa_report.json": self.report(a, b), "video.words.json": doc(b), "video_2.words.json": doc(a)})
        with self.assertRaises(c.SafetyError):
            g.apply_qa(self.ep, swapped)

    def test_곡선_작은따옴표와_달러가_든_경로를_PowerShell이_글자_그대로_넘긴다(self):
        self.assertEqual(g._ps_quote("Today’s"), "'Today’’s'")
        self.assertEqual(g._ps_quote("‘q’ ‚‛ O'B"), "'‘‘q’’ ‚‚‛‛ O''B'")
        shells = [p for p in (shutil.which("powershell"), shutil.which("pwsh")) if p]
        cases = []
        for name in ("Today’s Cut", "‘quote’", "예산 $1", "O'Brien"):
            ep = self.dir / name
            video = self.write(ep / "최종.mp4", f"video {name}".encode("utf-8"))
            r = self.prep(ep=ep)
            self.finish_job(r, {"qa_report.json": self.report(video), "최종.words.json": self.words(sha=c.sha256_file(video))})
            code, out, err = self.run_cli("검수적용", ep, r["job_id"], "--실행", "--json")
            self.assertEqual(code, 0, err)
            info = json.loads(out)
            self.assertEqual(len(info["commands"]), 1)
            cases.append((name, info["commands"][0], info["command_argv"][0]))
        if not shells:
            self.skipTest("PowerShell이 없다")
        py = sys.executable
        self.assertNotIn("'", py)
        for ps in shells:
            for name, cmd, argv in cases:
                with self.subTest(shell=Path(ps).name, path=name):
                    # 진짜 파이썬 프로세스로 넘겨 sys.argv를 그대로 받아 본다(PowerShell의 바깥 프로그램 인자 전달까지 거친다).
                    script = (f"function python {{ & '{py}' -c 'import sys, json; print(json.dumps(sys.argv[1:]))' @args }}\n" + cmd + "\n")
                    run = subprocess.run([ps, "-NoProfile", "-NonInteractive", "-EncodedCommand", base64.b64encode(script.encode("utf-16-le")).decode("ascii")],
                                         capture_output=True, timeout=120)
                    self.assertEqual(run.returncode, 0, run.stderr.decode("utf-8", "replace"))
                    got = json.loads(run.stdout.decode("utf-8", "replace").strip().splitlines()[-1])
                    self.assertEqual(got, argv[1:])
                    self.assertEqual(got[-3], str(self.dir / name / "최종.mp4"))


class 라디오적용_3차(라디오적용틀):
    def test_합본_전체_길이만_달라도_막는다(self):
        ch = json.loads((self.ep / "chapters.json").read_text(encoding="utf-8"))
        ch["totalSamples"] += 48000                     # 코너 소리와 시작 위치는 같고 끝 무음만 1초 길다
        longer = self.write(self.dir / "긴챕터.json", ch)
        wavs = [self.ep / "corners" / f"corner_0{i}.wav" for i in (1, 2)]
        r = j.prepare_radio(wavs, chapters=longer, confirmed=True, ccu=FREE)
        self.finish_job(r, self.outputs)
        code, _, err = self.run_cli("라디오적용", self.ep, r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("totalSamples", err)
        local_ch = json.loads(self.outputs["chapters.json"])
        local_ch["totalSamples"] += 48000
        folder = self.dir / "긴회수본"
        for n, data in {**self.outputs, "chapters.json": json.dumps(local_ch)}.items():
            self.write(folder / n, data)
        code, _, err = self.run_cli("라디오적용", self.ep, folder, "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("totalSamples", err)
        local_ch.pop("totalSamples")
        self.write(folder / "chapters.json", json.dumps(local_ch))
        with self.assertRaises(c.SafetyError) as cm:
            g.apply_radio(self.ep, folder)
        self.assertIn("totalSamples", str(cm.exception))
        self.assertFalse((self.ep / "transcripts").exists())
        self.finish_job(self.r, self.outputs)
        self.assertTrue(g.apply_radio(self.ep, self.r["job_id"], execute=True)["ok"])


class 라디오준비_3차(라디오):
    def test_포트와_퍼센트_인코딩_호스트를_new_URL처럼_본다(self):
        self.assertFalse(g._is_source_url("https://msit.go.kr:99999/a"))
        self.assertFalse(g._is_source_url("https://msit.go.kr:abc/a"))
        self.assertTrue(g._is_source_url("https://%6dsit.go.kr/a"))
        self.assertTrue(g._is_official_url("https://%6dsit.go.kr/a"))
        self.assertTrue(g._is_source_url("https://%72eddit.com/r/ai"))
        self.assertFalse(g._is_official_url("https://%72eddit.com/r/ai"))
        ep = self.episode()
        self.write(ep / "brief.json", {"corners": [{"index": 1, "title": "정책", "card": {"debate": {"keyFacts": [
            {"text": "인코딩 공식 사실", "url": "https://%6dsit.go.kr/a", "date": "2026-11-30"},
            {"text": "인코딩 커뮤니티 사실", "url": "https://%72eddit.com/r/ai", "date": "2026-11-30"},
            {"text": "포트 넘친 사실", "url": "https://msit.go.kr:99999/a", "date": "2026-11-30"}]}}}]})
        brief = self.staged(g.prepare_radio_episode(ep, confirmed=True, ccu=FREE), "brief")[0].read_text(encoding="utf-8")
        self.assertIn("인코딩 공식 사실", brief)
        self.assertNotIn("인코딩 커뮤니티 사실", brief)
        self.assertNotIn("포트 넘친 사실", brief)


class 편준비_3차(Base):
    def test_게시본이_자동으로_골리면_컷표를_기본_적용하지_않는다(self):
        ep = self.dir / "게시본편"
        final = self.write(ep / "최종.mp4", b"final")
        post = self.write(ep / "게시" / "ko" / "video.mp4", b"post")
        self.write(ep / "컷표.json", {"detail": [{"t": 0, "dur": 2}, {"t": 2, "dur": 3}]})
        os.utime(final, (time.time() - 100, time.time() - 100))
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual(r["episode"]["videos"], [str(post)])
        self.assertEqual(r["manifest"]["options"]["cuts"], [])
        self.assertEqual(r["episode"]["cut_table"]["cuts"], [])
        self.assertIs(r["episode"]["cut_table"]["applied"], False)
        self.assertIn("게시본 영상이나 직접 고른 영상", r["episode"]["cut_table"]["note"])
        code, out, err = self.run_cli("편준비", ep, "--검수", "--컷표적용", "--공개안전확인", "--json")
        self.assertEqual(code, 0, err)
        self.assertEqual(json.loads(out)["manifest"]["options"]["cuts"], [2.0])
        os.utime(post, (time.time() - 200, time.time() - 200))
        r = g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)
        self.assertEqual((r["episode"]["videos"], r["manifest"]["options"]["cuts"]), ([str(final)], [2.0]))


class 마감_r4(검수적용틀):
    """4차 재검수(r4)에서 고친 일곱 가지."""

    def local(self, name, files):
        folder = self.dir / name
        for n, data in files.items():
            self.write(folder / n, data)
        return folder

    # GA1
    def test_끊긴_뒤_사람이_고친_파일은_저널이_되돌리지_않는다(self):
        folder = self.dir / "받은패턴"
        self.write(folder / "insights.json", 인사이트())
        self.write(folder / "insights_report.md", "# 성과 패턴 보고\n")
        self.write(folder / "cluster_performance.png", b"\x89PNG fake")
        out = self.dir / "origin_out"
        g.reflect_origin(folder, execute=True)
        before = 폴더사진(out)
        ins = 인사이트()
        ins["records"] = 999
        self.write(folder / "insights.json", ins)
        강제종료(self, "overwrite", folder)
        journal = g._lock_paths(out)[1]
        rec = json.loads(journal.read_text(encoding="utf-8"))
        item = next(x for x in rec["items"] if x["rel"].endswith("latest.json"))
        self.assertEqual(item["new_sha256"], item["sha256"])
        self.assertEqual(item["old_sha256"], c.sha256_bytes(before["latest.json"]))
        (out / "latest.json").write_text('{"사람": "고침"}', encoding="utf-8")
        self.assertEqual(g._recover_pending(out), "replacing")
        self.assertEqual((out / "latest.json").read_text(encoding="utf-8"), '{"사람": "고침"}')
        self.assertEqual((out / "latest.md").read_bytes(), before["latest.md"])
        self.assertEqual(남은_임시(out), [])
        self.assertFalse(journal.exists())

    def test_원래_없던_자리는_새_지문일_때만_지운다(self):
        out = self.dir / "직접저널"
        out.mkdir()
        journal = g._lock_paths(out)[1]
        journal.parent.mkdir(parents=True, exist_ok=True)
        ours, human = out / "ours.json", out / "human.json"
        ours.write_bytes(b"new")
        human.write_bytes(b"person")
        item = lambda dst: {"dst": str(dst), "rel": dst.name, "tmp": None, "bak": None, "existed": False,
                            "sha256": c.sha256_bytes(b"new"), "size": 3, "old_sha256": None, "new_sha256": c.sha256_bytes(b"new")}
        g._write_journal(journal, {"schema": 1, "mode": "overwrite", "state": "replacing", "items": [item(ours), item(human)], "removes": []})
        self.assertEqual(g._recover_pending(out), "replacing")
        self.assertFalse(ours.exists())
        self.assertEqual(human.read_bytes(), b"person")

    # GA2
    def test_보고서_지문이_빠진_정렬_통과는_이름만으로_믿지_않는다(self):
        rep = json.loads(self.report())
        for m in rep["metrics"].values():
            del m["sha256"]
        self.finish_job(self.r, {"qa_report.json": json.dumps(rep), "최종.words.json": self.words()})
        code, _, err = self.run_cli("검수적용", self.ep, self.r["job_id"], "--실행")
        self.assertEqual(code, 2, err)
        self.assertIn("원본 지문이 qa_report.json에 적힌", err)
        self.assertFalse((self.ep / "게시" / "코랩검수").exists())

    # GA3
    def test_끝_라벨이_숫자인_잘못된_IPv4는_원문_주소가_아니다(self):
        for u in ("https://%31%39%32.168.0.999/a", "https://192.168.0.999/a", "https://1.2.3.4.5/a", "https://a.123/a"):
            with self.subTest(u=u):
                self.assertFalse(g._is_source_url(u))
        for u in ("https://192.168.0.1/a", "https://127.1/a", "https://0x7f.0.0.1/a", "https://msit.go.kr/a"):
            with self.subTest(u=u):
                self.assertTrue(g._is_source_url(u))

    # GA4
    def test_미리보기의_저널_확인은_상태_폴더를_만들지_않는다(self):
        state = self.dir / "없는상태"
        with patch.dict(os.environ, {"SYNK_COLAB_STATE": str(state)}):
            self.assertFalse(g._pending_journal(self.ep))
        self.assertFalse(state.exists())

    # GA5
    def test_국제_번호를_막고_날짜와_버전은_두며_미리보기에_본문을_보인다(self):
        for t in ("문의 +33 1 23 45 67 89", "+44 20 7946 0958", "+1 415 555 0132", "+82 10-1234-5678"):
            with self.subTest(t=t):
                self.assertGreaterEqual(g._sensitive_in_summary({}, t).get("phone", 0), 1)
        for t in ("2026-12-04 21:53:36", "버전 3.13.15", "+1 2 3 4", "1.2.3.4.5", "2026.12.04", "점수 +3 1 2 3", "v1.2.3.4"):
            with self.subTest(t=t):
                self.assertEqual(g._sensitive_in_summary({}, t), {})
        folder = self.dir / "받은패턴"
        self.write(folder / "insights.json", 인사이트())
        self.write(folder / "insights_report.md", "# 성과 패턴 보고\n")
        code, out, err = self.run_cli("오리진반영", folder)
        self.assertEqual(code, 0, err)
        self.assertIn("쓸 요약 본문(latest.md)", out)
        self.assertIn(g.reflect_origin(folder)["markdown"].strip().splitlines()[0], out)
        code, out, err = self.run_cli("오리진반영", folder, "--json")
        self.assertEqual(code, 0, err)
        self.assertNotIn("쓸 요약 본문", out)
        self.assertIn("markdown", json.loads(out))

    # GA6
    def test_영상을_직접_고르면_최종_mp4의_링크는_보지_않는다(self):
        ep = self.dir / "링크편"
        clip = self.write(ep / "컷A.mp4", b"clip")
        outside = self.dir / "밖"
        outside.mkdir()
        if not 정션(ep / "최종.mp4", outside):
            self.skipTest("정션을 만들 수 없다")
        self.addCleanup(정션지움, ep / "최종.mp4")
        r = g.prepare_episode_video(ep, "qa", [clip], confirmed=True, ccu=FREE)
        self.assertEqual(r["episode"]["videos"], [str(clip)])
        with self.assertRaises(c.SafetyError):
            g.prepare_episode_video(ep, "qa", confirmed=True, ccu=FREE)

    # GA7
    def test_들인_뒤_사람이_고친_낱말은_덮어써도_지우지_않는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        edited = self.write(dest / "최종.words.json", self.words().replace("안녕", "안녕하세요"))
        r2 = self.prep()
        self.finish_job(r2, {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}), "최종.words.unverified.json": self.words()})
        info = g.apply_qa(self.ep, r2["job_id"])
        self.assertEqual((info["stale"], info["kept_modified"]), ([], ["게시/코랩검수/최종.words.json"]))
        code, out, err = self.run_cli("검수적용", self.ep, r2["job_id"], "--실행", "--덮어쓰기")
        self.assertEqual(code, 0, err)
        self.assertIn("지우지 않고 남긴 옛 낱말 시각: 게시/코랩검수/최종.words.json", out)
        self.assertIn("안녕하세요", edited.read_text(encoding="utf-8"))

    def test_옛_판_목록_메타는_고쳤는지_몰라_지우지_않는다(self):
        self.finish_job(self.r, {"qa_report.json": self.report(), "최종.words.json": self.words()})
        g.apply_qa(self.ep, self.r["job_id"], execute=True)
        dest = self.ep / "게시" / "코랩검수"
        meta_path = dest / "colab_qa_import_meta.json"
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        meta["managed_files"] = ["qa_report.json", "최종.words.json"]
        self.write(meta_path, meta)
        r2 = self.prep()
        self.finish_job(r2, {"qa_report.json": self.report(alignment={**ALIGN_OK, "warning": "low_match"}), "최종.words.unverified.json": self.words()})
        info = g.apply_qa(self.ep, r2["job_id"], execute=True, overwrite=True)
        self.assertEqual((info["removed_stale"], info["kept_modified"]), ([], ["게시/코랩검수/최종.words.json"]))
        self.assertTrue((dest / "최종.words.json").exists())


class 노트북_출력_계약(unittest.TestCase):
    def test_라디오는_chapters_json을_검수는_영상_지문을_남긴다(self):
        text = (REPO / "tools" / "colab" / "build_notebooks.py").read_text(encoding="utf-8")
        self.assertIn('write_json(OUT / "chapters.json", OPT["chapters"])', text)
        self.assertIn('"metrics": {r["staged"]: {"video": r["video"], "sha256": r["sha256"], **r["metrics"]}', text)
        self.assertIn("""REPORT[v]["metrics"]["alignment"] = report""", text)
        self.assertIn(""".words{'.unverified' if report['warning'] else ''}.json""", text)


if __name__ == "__main__":
    unittest.main()
