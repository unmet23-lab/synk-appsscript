"""네트워크·실물 영상 없이 공개 CLI와 동일한 입력으로 영상 검사를 확인한다."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

import numpy as np
from PIL import Image, ImageDraw

TOOLS = Path(__file__).resolve().parents[1] / "tools"


def load(name):
    spec = importlib.util.spec_from_file_location(name, TOOLS / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


final = load("최종본검사")
subtitles = load("자막검사")


def report(main, args, status):
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        actual = main([str(arg) for arg in args] + ["--json"])
    assert actual == status, (actual, output.getvalue())
    return json.loads(output.getvalue())


class VideoChecks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        env = patch.dict(os.environ, {"SYNK_검사이력": "끔", "SYNK_최종본캐시": "끔", "SYNK_말시각": ""})
        env.start()
        self.addCleanup(env.stop)

    def video(self, frames, fps, audio=None):
        path = self.folder / "clip.mkv"
        inputs = ["-f", "rawvideo", "-pixel_format", "gray", "-video_size", "96x64", "-framerate", str(fps), "-i", "pipe:0"]
        if audio is not None:
            wav = self.folder / "voice.wav"
            with wave.open(str(wav), "wb") as out:
                out.setparams((1, 2, 16000, 0, "NONE", "NONE"))
                out.writeframes((audio * 32767).astype("<i2").tobytes())
            inputs += ["-i", str(wav)]
        subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-c:v", "ffv1", "-c:a", "pcm_s16le", str(path)],
                       input=frames.tobytes(), check=True)
        return path

    def test_pick_matches_decoded_frames(self):
        frames = np.broadcast_to(np.arange(24, dtype=np.uint8)[:, None, None], (24, 64, 96))
        path = self.video(frames, 24)
        decoded = final.decode(path, (96, 64))
        for indices, expected in [([1, 3, 1], [1, 3]), ([23, 30], [23]), ([], [])]:
            chosen = final.pick(path, (96, 64), indices)
            self.assertEqual(list(chosen), expected)
            for i in expected:
                np.testing.assert_array_equal(chosen[i], decoded[i])

    def test_cut_diffs_match_pixel_means(self):
        rng = np.random.default_rng(17)
        scene = rng.integers(0, 25, size=(64, 96), dtype=np.uint8)
        frames = np.repeat(scene[None], 48, axis=0)
        frames[10:20] += 180
        frames[30:, :3] += 200  # 한 모서리에서만 튀는 빛은 컷이 아니다.
        frames[40:] = 255
        reference = np.abs(np.diff(frames.astype(np.float32), axis=0)).mean(axis=(1, 2))
        measured = final.frame_diffs(frames)
        np.testing.assert_array_equal(measured, reference)
        self.assertEqual(final.find_cuts(frames, 24, measured), [10, 20, 40])
        for count in (0, 1):
            self.assertEqual(final.find_cuts(frames[:count], 24), [])

    def test_caption_coverage_with_overlaps_and_unsorted_speech(self):
        cues = [(2, 3, ["둘"]), (.5, 2, ["하나"]), (1, 1.5, ["겹침"]),
                (4, 5, ["넷"]), (3, 4, ["<i></i>"])]
        hits = subtitles.말자막누락([(4.5, 5.5), (0, 4.5), (1, 3)], cues)
        self.assertEqual([row[1] for row in hits], ["5.00~5.50초", "0.00~0.50초", "3.00~4.00초"])

    def test_faces_by_frame(self):
        lips = load("입모양검사")
        path = self.folder / "faces.npz"
        rows = np.zeros((7, 12), np.float32)
        rows[:, 0] = [4, 1, 4, 1, -1, .5, 5]
        rows[:, 4:6] = [[5, 4], [2, 2], [4, 5], [3, 3], [8, 8], [8, 8], [8, 8]]
        rows[:, 6] = np.arange(len(rows)) + 1
        np.savez(path, rows=rows, n=5)
        actual = lips.입줄(path)
        self.assertTrue(np.isnan(actual[[0, 2, 3]]).all())
        np.testing.assert_array_equal(actual[1], [4, 0, 0, 3, 0, 2, 0, 0, 3, 3])
        np.testing.assert_array_equal(actual[4], [1, 0, 0, 4, 0, 2, 0, 0, 5, 4])
        for no_faces in (rows[:0], rows[4:]):
            np.savez(path, rows=no_faces, n=5)
            self.assertTrue(np.isnan(lips.입줄(path)).all())

    def test_native_transitions(self):
        fps = 60
        # 이웃 장이 일정하게 움직이는 컷. 한 장짜리 결함이 24fps 표본 사이에도 놓인다.
        yy, xx = np.indices((64, 96))
        frames = np.array([70 + ((xx + yy + 4 * i) % 32) + 50 * ((i // fps) % 2) for i in range(240)], dtype=np.uint8)
        args = ["--항목", "전환", "--컷초", "1,2,3"]
        path = self.video(frames, fps)
        self.assertEqual(report(final.main, [path, *args], 0)["걸림"], [])
        frames[60] = 240
        frames[119:121] = 0
        frames[181:183] = frames[180]
        path = self.video(frames, fps)
        hits = report(final.main, [path, *args], 0)["걸림"]
        self.assertEqual([(h["값"]["종류"], h["값"]["프레임수"]) for h in hits],
                         [("밝기 튐", 1), ("검은 장", 2), ("정지 중복", 2)])
        for h, n in zip(hits, [60, 119, 181]):
            self.assertAlmostEqual(h["초"], n / fps, places=2)

    def test_speech_text_and_events(self):
        frames = np.full((144, 64, 96), 110, np.uint8)
        audio = np.zeros(16000 * 6)
        audio[32000:32800] = .4 * np.sin(np.arange(800) * .2)
        path = self.video(frames, 24, audio)
        srt = self.folder / "talk.srt"
        sheet = self.folder / "sheet.json"
        words = self.folder / "words.json"
        cuts = [{"cut": str(i), "t": t} for i, t in enumerate([0, 1, 3, 3.5, 5])]
        def write_events(t):
            sheet.write_text(json.dumps({"detail": cuts, "end": 6, "소리": {"줄파일": srt.name},
                                         "소리사건": [{"t": t, "이름": "종"}, {"t": 4.5, "소리없음": True}]}), encoding="utf-8")
        def write_words(spans):
            words.write_text(json.dumps({"words": [{"word": "말.", "start": s, "end": e} for s, e in spans]}), encoding="utf-8")
        args = [path, "--항목", "말자리,자막읽기,소리사건", "--컷표", sheet, "--받아쓰기", words]
        write_events(2)
        write_words([(1.1, 1.5), (3.05, 3.38), (3.6, 4.4)])
        srt.write_text("1\n00:00:03,000 --> 00:00:03,500\n안녕\n", encoding="utf-8")
        with patch.object(final, "load_vad", return_value=(None, "합성 전사")):
            self.assertEqual(report(final.main, args, 0)["걸림"], [])
            write_events(4)
            write_words([(2, 2.4), (2.75, 3.3), (3.52, 5.3)])
            srt.write_text("1\n00:00:03,000 --> 00:00:03,500\n읽기에는 너무 짧은 컷에 들어간 긴 말자막\n", encoding="utf-8")
            hits = report(final.main, args, 0)["걸림"]
            # 일반 마감 명령(--컷표, 항목 생략)에서도 같은 시각의 새 확인 항목을 낸다.
            with patch.object(final, "measure_motion", return_value=[]):
                default = report(final.main, [path, "--컷표", sheet, "--받아쓰기", words], 0)
            self.assertTrue({(h["항목"], h["초"]) for h in hits} <= {(h["항목"], h["초"]) for h in default["걸림"]})
        self.assertEqual(sorted((h["항목"], h["초"]) for h in hits),
                         sorted([("컷뒤첫말", 1), ("컷앞말", 3), ("말보다짧은컷", 3.5),
                                 ("자막보다짧은컷", 3), ("소리사건", 4)]))
        # 컷을 넘어 계속 읽을 수 있는 문장은 짧은 컷의 자막으로 세지 않는다.
        self.assertEqual(final.reading_hits([(0, 12), (12, 60)], 24, [(0, 2.4, ["긴 글" * 8])]), [])
        self.assertEqual(len(final.reading_hits([(0, 12), (12, 60)], 24, [(0, .58, ["긴 글" * 8])])), 1)
        # 파일 이름과 컷 경계가 같아도 글과 소리사건이 바뀌면 앞 판정을 재사용하지 않는다.
        spec = {"detail": cuts, "end": 6, "글자": [{"종류": "말자막", "어디": "2", "글": "긴 문장" * 8}],
                "소리사건": [{"t": 4, "이름": "종"}]}
        cache_key = final.캐시자리
        def cache_file(*args):
            return str(self.folder / Path(cache_key(*args)).name)
        with patch.dict(os.environ, {"SYNK_최종본캐시": ""}), patch.object(final, "캐시자리", cache_file):
            args = [path, "--컷표", sheet, "--항목", "자막읽기,소리사건"]
            sheet.write_text(json.dumps(spec), encoding="utf-8")
            self.assertEqual({h["항목"] for h in report(final.main, args, 0)["걸림"]}, {"자막보다짧은컷", "소리사건"})
            spec["글자"][0]["글"], spec["소리사건"][0]["t"] = "짧게", 2
            sheet.write_text(json.dumps(spec), encoding="utf-8")
            self.assertEqual(report(final.main, args, 0)["걸림"], [])

    def test_caption_coverage_and_position(self):
        srt = self.folder / "talk.srt"
        speech = self.folder / "voice.json"
        speech.write_text("[[0.2,2.85],[3.4,4.1]]", encoding="utf-8")
        args = ["자막검사", srt, "--말구간", speech, "--그림", self.folder]
        def write_cues(middle, raised=False):
            text = f"1\n00:00:00,100 --> 00:00:01,000\n하나\n\n2\n00:00:0{middle} --> 00:00:02,900\n둘\n\n3\n00:00:03,350 --> 00:00:04,100\n셋\n"
            srt.write_text(text, encoding="utf-8")
            for i in range(1, 4):
                folder = self.folder / str(i)
                folder.mkdir(exist_ok=True)
                image = Image.new("RGBA", (200, 100))
                y = 40 if i == 2 and raised else 80
                ImageDraw.Draw(image).rectangle((80, y - 12, 119, y), fill="white")
                image.save(folder / "0001.png")
        write_cues("1,100")
        self.assertEqual(report(subtitles.main, args, 0)["항목"], [])
        write_cues("1,800", True)
        rows = report(subtitles.main, args, 2)["항목"]
        self.assertEqual([x["화면"] for x in rows], ["1.00~1.80초", "2"])
        self.assertTrue(all(x["등급"] == "확인" for x in rows))

    def test_mouth_and_silence(self):
        frames = np.full((90, 64, 96), 110, np.uint8)
        path = self.video(frames, 30)
        args = [path, "--종류", "말", "--밖", self.folder]
        import hashlib
        def write_meta(video_path):
            h = hashlib.sha256(Path(video_path).read_bytes()).hexdigest()
            (self.folder / "입.npz.meta.json").write_text(json.dumps({"영상sha256": h}), encoding="utf-8")
        def face(moving, video_path=None):
            rows = np.zeros((90, 12), np.float32)
            rows[:, 0] = np.arange(90)
            rows[:, 2:6] = [320, 160, 200, 200]
            rows[:, 6] = .05
            if moving:
                rows[:30, 6] += .04 * np.sin(np.arange(30) * .75)
            np.savez(self.folder / "입.npz", rows=rows, n=90)
            write_meta(video_path or path)
        def run_lips(args, expected=None):
            proc = subprocess.run([sys.executable, "-I", "-X", "utf8", str(TOOLS / "입모양검사.py"),
                                   *map(str, args), "--json"], capture_output=True, encoding="utf-8")
            if expected is not None:
                self.assertEqual(proc.returncode, expected, proc.stderr or proc.stdout)
            return json.loads(proc.stdout)
        face(False)
        self.assertEqual(run_lips(args, 0)["확인"], 0)
        face(True)
        hit = run_lips(args, 2)["컷"][0]
        self.assertTrue(hit["무음입"])
        self.assertEqual(hit["판정"], "확인")
        # 노래와 말 양쪽에서 실제 목소리가 있는 장은 무음으로 세지 않는다.
        voiced = .2 * np.sin(np.arange(48000) * .15)
        for kind in ["노래", "말"]:
            path = self.video(frames, 30, voiced)
            face(True, path)
            out = run_lips([path, "--종류", kind, "--목소리", self.folder / "voice.wav", "--밖", self.folder])
            self.assertNotIn("무음입", out["컷"][0])

        # 같은 컷의 앞쪽에만 목소리가 있고, 실제 오디오 트랙이 끝난 뒤에만 입이 움직인다.
        path = self.video(frames, 30, voiced[:24000])
        face(False, path)
        z = np.load(self.folder / "입.npz")
        rows = z["rows"]
        z.close()
        rows[60:, 6] += .04 * np.sin(np.arange(30) * .75)
        np.savez(self.folder / "입.npz", rows=rows, n=90)
        write_meta(path)
        out = run_lips([path, "--종류", "말", "--밖", self.folder])
        self.assertGreaterEqual(out["컷"][0]["무음입"][0][0], 1.5)


if __name__ == "__main__":
    unittest.main()
