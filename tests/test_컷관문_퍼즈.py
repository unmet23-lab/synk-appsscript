"""컷표를 디스크에 쓰고 실제 연속성 검사 진입점으로 읽는다. 모든 그림은 시험이 만든 PNG다."""
import hashlib
import importlib.util
import io
import json
import os
import random
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image


도구 = Path(__file__).resolve().parents[1] / "tools"
spec = importlib.util.spec_from_file_location("연속성", 도구 / "컷연속성검사.py")
검사 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(검사)

앵글 = {"크기": "클로즈", "높이": "눈높이", "방향": "정면", "까닭": "눈을 본다"}
박자 = [{"t": 0.3, "누가": "앞줄", "무엇": "손을 든다"},
      {"t": 1.1, "누가": "뒷줄", "무엇": "고개를 돌린다"}]
시드 = 20261120
케이스수 = 640


def 줄(cut, **칸):
    return {"cut": cut, "인물": ["수아"], "앵글": dict(앵글), **칸}


def 표(*줄들):
    return {
        "틀": 2, "편": {"비율": "1:1", "만든날": "2026-12-02"},
        "인물": {"수아": {}, "엄마": {}}, "사건": [], "detail": list(줄들),
        "seq": [[c, i, "기", "시험"] for i, c in enumerate(dict.fromkeys(d["cut"] for d in 줄들))],
        "end": len(줄들)
    }


def 표식그리기(경로, 얼굴폭, 크기=(100, 100)):
    w, h = 크기
    그림 = np.zeros((h, w, 3), dtype=np.uint8)
    x = (w - 얼굴폭) // 2
    그림[h//2-5:h//2+5, x:x+얼굴폭] = 255
    Image.fromarray(그림).save(경로)


def 표식찾기(rgb, 긴변=720, 소수=False):
    assert 소수, "T28은 소수 좌표를 요청해야 한다"
    y, x = np.nonzero(rgb[:, :, 0])
    상자 = [(float(x.min()), float(y.min()), float(x.max() + 1), float(y.max() + 1))] if len(x) else []
    return 상자, rgb


class 컷관문시험(unittest.TestCase):
    def setUp(self):
        임시 = tempfile.TemporaryDirectory()
        self.addCleanup(임시.cleanup)
        self.편 = Path(임시.name)
        self.정지 = self.편 / "정지"
        self.정지.mkdir()
        self.폭 = {"C1.png": 20, "C2.png": 40, "승인.png": 12, "별도.png": 36, "복제.png": 20}
        for 이름, 폭 in self.폭.items():
            표식그리기(self.정지 / 이름, 폭)
        self.enter(patch.dict(os.environ, {"SYNK_검사이력": "끔"}))
        self.enter(patch.object(검사, "_얼굴검출기", return_value=None))
        self.enter(patch.object(검사, "얼굴상자들", side_effect=표식찾기))

    def enter(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    def 실행(self, seq, 항목="틀,얼굴", 그림=True):
        경로 = self.편 / "컷표.json"
        경로.write_text(json.dumps(seq, ensure_ascii=False), encoding="utf-8")
        인자 = [str(경로), "--json"]
        if 항목 is not None:
            인자.extend(["--항목", 항목])
        if 그림:
            인자.extend(["--그림", str(self.정지)])
        출력 = io.StringIO()
        with redirect_stdout(출력):
            검사.main(인자)
        return json.loads(출력.getvalue())

    def 그림칸(self, rng, 이름):
        if 이름 is None:
            return rng.choice([None, "", "  ", []])
        상대 = f"정지/{이름}"
        return rng.choice([상대, str(self.정지 / 이름), ["", 상대, "보조.png"]])

    def test_무작위_컷표_640개(self):
        for 번호 in range(케이스수):
            rng = random.Random(시드 + 번호)
            개수 = rng.randint(1, 4)
            감정번호 = rng.randrange(개수)
            판들 = [rng.choice(["C1", "C1b"]) for _ in range(개수)]
            이름들 = [rng.choice([None, None, "C1.png", "복제.png", "승인.png", "별도.png", "없음.png"])
                  for _ in range(개수)]
            # 표를 만들기 전 뽑은 목표 파일 이름이 기대값이다. 검사기의 그림 찾기나 지문 함수는 부르지 않는다.
            판그림 = dict.fromkeys(판들, "C1.png")
            for 판값 in 판그림:
                판그림[판값] = next((이름 for 판, 이름 in zip(판들, 이름들)
                                    if 판 == 판값 and 이름 is not None), "C1.png")
            둘 = rng.choice([True, False])
            인물 = ["수아", "엄마"] if 둘 else ["수아"]
            시작인물 = rng.choice([인물, [인물[-1]], ["수아"]])
            배율 = rng.choice([None, 1, 2])
            타당 = rng.choice([True, False])
            컷들 = []
            for i in range(개수):
                d = 줄("C1", 판=판들[i], 시작그림=self.그림칸(rng, 이름들[i]),
                      인물=인물, 그림인물=시작인물, t=i, dur=1)
                if 타당:
                    d["타당성"] = "둘이 건넛자리에 앉았다"
                if i == 감정번호 and 배율 is not None:
                    d["창"] = {"배율": 배율}
                컷들.append(d)
            C2파일 = rng.choice([None, "복제.png", "승인.png", "별도.png", "없음.png"])
            무리 = rng.choice([True, False])
            박자씀 = rng.choice([True, False])
            같은판 = rng.choice([True, False])
            이웃 = 줄("C2", 시작그림=self.그림칸(rng, C2파일), t=개수, dur=1)
            if 무리:
                이웃["구도"] = "광장 뒤에 관중이 모여 있다"
                if 박자씀:
                    이웃["둘레"] = 박자
            if 같은판:
                이웃["같은판"] = "같은 시작 화면을 이어 쓴다"
            seq = 표(*컷들, 이웃)
            seq["사건"] = [{"이름": "돌아보기", "감정": f"C1#{감정번호+1}"}]
            if rng.choice([True, False]):
                컷들[감정번호]["감정자리"] = "수아 — 놀람"
            결과 = self.실행(seq)
            진단 = f"case={번호}, seed={시드+번호}, seq={json.dumps(seq, ensure_ascii=False)}"
            얼굴, = [v for v in 결과 if v["항목"] == "얼굴"]
            그림 = 판그림[판들[감정번호]]
            # C1.png와 복제.png만 같은 그림이다. 충돌 여부를 실제 파일 경로나 검사기 지문에 의존하지 않고 계산한다.
            충돌 = any(len({self.폭.get(이름, 이름) for 판, 이름 in zip(판들, 이름들)
                          if 판 == 판값 and 이름 is not None}) > 1 for 판값 in 판그림)
            self.assertEqual(any("시작그림」을 달리 적었다" in v["글"] and v["등급"] == "걸림" for v in 결과),
                             충돌, 진단)
            if 그림 in self.폭:
                self.assertEqual(Path(얼굴["값"]["그림"]), self.정지 / 그림, 진단)
                예상폭 = self.폭[그림] * (배율 or 1)
                self.assertAlmostEqual(얼굴["값"]["얼굴폭"], 예상폭, delta=0.01, msg=진단)
                예상등급 = "확인" if 둘 else ("걸림" if 예상폭 < 25 else "통과")
                self.assertEqual(얼굴["등급"], 예상등급, 진단)
            else:
                self.assertNotIn("그림", 얼굴.get("값", {}), 진단)
                self.assertNotEqual(얼굴["등급"], "통과", 진단)
            타당성 = [v for v in 결과 if "두 사람 이상이 한 화면인데" in v["글"]]
            self.assertEqual(len(타당성), 개수 if 둘 and not 타당 else 0, 진단)
            같은픽셀 = self.폭.get(판그림[판들[-1]]) == self.폭.get(C2파일 or "C2.png")
            같은픽셀 = 같은픽셀 and 판그림[판들[-1]] in self.폭
            앵글걸림 = any("앵글이 앞 컷" in v["글"] and v["컷"] == "C2" for v in 결과)
            self.assertEqual(앵글걸림, not (같은판 and 같은픽셀), 진단)
            둘레걸림 = any("T31" in v["글"] and v["컷"] == "C2" and v["등급"] == "걸림" for v in 결과)
            self.assertEqual(둘레걸림, 무리 and not 박자씀, 진단)

    def test_관문판_실제선택과_얼굴_이웃앵글(self):
        # GA2, GA3 및 T27 후속 GA7. 폴더 기본값, 명시된 첫 장, 다른 이름에 같은 내용.
        seq = 표(줄("C1", t=0, dur=1), 줄("C2", t=1, dur=1, 시작그림="정지/복제.png", 같은판="같은 시작 그림"),
                줄("C2", t=2, dur=1, 감정자리="수아 — 놀람"), 줄("C2", t=3, dur=1, 시작그림="정지/복제.png"),
                줄("C2", 판="C2b", t=4, dur=1, 시작그림="정지/별도.png", 감정자리="수아 — 놀람"))
        결과 = self.실행(seq, 그림=False)
        파일 = self.편 / "컷표.json"
        출력 = self.편 / "관문판"
        실행 = subprocess.run([sys.executable, "-X", "utf8", str(도구 / "영상관문판.py"), str(파일),
                             "--관문", "굽기전", "--출력", str(출력)],
                            capture_output=True, encoding="utf-8", timeout=90)
        숫자파일 = 출력 / "숫자.json"
        self.assertTrue(숫자파일.exists(), 실행.stderr)
        숫자 = json.loads(숫자파일.read_text(encoding="utf-8"))["컷"]
        for 컷, 판, 이름 in [("C1", "C1", "C1.png"), ("C2", "C2", "복제.png"), ("C2", "C2b", "별도.png")]:
            슬롯 = 숫자[컷]["판들"][판]
            self.assertEqual(Path(슬롯["원본파일"]), self.정지 / 이름)
            self.assertEqual(슬롯["원본지문"], hashlib.sha1((self.정지 / 이름).read_bytes()).hexdigest())
        얼굴 = [v for v in 결과 if v["항목"] == "얼굴"]
        self.assertEqual([(Path(v["값"]["그림"]).name, v["등급"]) for v in 얼굴],
                         [("복제.png", "걸림"), ("별도.png", "통과")])
        self.assertFalse(any("앵글이 앞 컷" in v["글"] for v in 결과))

    def test_관문이_열고_난_뒤_원본_교체(self):
        spec = importlib.util.spec_from_file_location("관문", 도구 / "영상관문판.py")
        관문 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(관문)
        표식그리기(self.정지 / "넓은.png", 45)
        seq = 표(줄("C1", t=0, dur=1, 감정자리="수아 — 놀람"),
                줄("C2", t=1, dur=1, 시작그림="정지/C1.png", 같은판="같은 시작 화면"),
                줄("C2", t=2, dur=1, 시작그림="정지/복제.png", 감정자리="수아 — 놀람"),
                줄("C2", t=2.5, dur=0.5, 시작그림=str(self.정지 / "C1.png")),
                줄("C3", t=3, dur=1, 시작그림="정지/C1.png", 이어찍기=True),
                줄("C3", t=4, dur=1, 시작그림="정지/넓은.png"))
        파일 = self.편 / "컷표.json"
        파일.write_text(json.dumps(seq), encoding="utf-8")
        출력 = self.편 / "교체시험"
        돌리기 = 관문.돌리기
        얼굴폭 = []
        기록 = 관문.컷표읽기().읽은표.관문칸열쇠기록

        def 교체후기록(읽은, 선택):
            표식그리기(self.정지 / "C1.png", 45)
            기록(읽은, 선택)

        def 교체후실행(명령, 시간=1200, 입력=None):
            if "--관문입력" in 명령:
                파일.write_text(json.dumps(표(줄("다른컷"))), encoding="utf-8")
                # 실제 자식 프로세스와 같은 표·그림 입력을 표식 검출기로도 재서 픽셀까지 대조한다.
                화면 = io.StringIO()
                with redirect_stdout(화면):
                    검사.main([str(파일), "--그림", str(self.정지), "--항목", "얼굴", "--json"],
                            관문입력=json.loads(입력))
                얼굴폭.extend(v["값"]["얼굴폭"] for v in json.loads(화면.getvalue()) if v["항목"] == "얼굴")
            return 돌리기(명령, 시간, 입력)

        with patch.object(관문.컷표읽기().읽은표, "관문칸열쇠기록", 교체후기록), \
                patch.object(관문, "돌리기", side_effect=교체후실행), io.TextIOWrapper(io.BytesIO()) as 숨김:
            with redirect_stdout(숨김):
                관문.main([str(파일), "--관문", "굽기전", "--출력", str(출력)])
        self.assertEqual(얼굴폭, [20.0, 20.0])
        결과 = json.loads((출력 / "연속성" / "결과.json").read_text(encoding="utf-8"))["항목"]
        self.assertEqual([v["컷"] for v in 결과 if v["항목"] == "얼굴"], ["C1", "C2"])
        self.assertFalse(any("앵글이 앞 컷" in v["글"] for v in 결과))
        # C2의 두 장은 판을 만들 당시 같았고 C3은 달랐다. 원본을 교체하면 두 경우 모두 뒤집힌다.
        충돌컷 = [v["컷"] for v in 결과 if "시작그림」을 달리 적었다" in v["글"]]
        self.assertEqual(충돌컷, ["C3"])

    def test_다인물은_얼굴이_작거나_감정인물만_보여도_확인(self):
        for 보임 in (["수아"], ["엄마"], ["수아", "엄마"]):
            for 그림 in ("승인.png", "별도.png"):
                with self.subTest(보임=보임, 그림=그림):
                    seq = 표(줄("C1", 인물=["수아", "엄마"], 그림인물=보임, 감정자리="수아 — 놀람", 시작그림=f"정지/{그림}"))
                    얼굴, = [v for v in self.실행(seq) if v["항목"] == "얼굴"]
                    self.assertEqual(얼굴["등급"], "확인")
                    self.assertIn("2명", 얼굴["글"])
        seq = 표(줄("C1", 인물=["엄마"], 그림인물=["엄마"], 감정자리="수아 — 놀람", 시작그림="정지/별도.png"))
        결과 = self.실행(seq)
        얼굴, = [v for v in 결과 if v["항목"] == "얼굴"]
        self.assertEqual(얼굴["등급"], "확인")
        self.assertTrue(any(v["항목"] == "틀" and v["등급"] == "걸림" and "수아" in v["글"]
                            and "감정자리" in v["글"] for v in 결과))

    def test_다인물의_몸_연기와_없는_그림은_알림이고_콘티_단계는_조용하다(self):
        # 11-20 설계 검토 6: 다인물 확인은 얼굴을 재는 토막에만 붙는다. 몸 갈래와 그림이 없는 토막은 사람 수와 관계없이 알림이다.
        seq = 표(줄("C1", 인물=["수아", "엄마"], 그림인물=["엄마"], 감정자리="수아 — 놀람", 감정부위="손"))

        def 얼굴줄(항목=None, 그림=False):
            return [(r["등급"], r["글"]) for r in self.실행(seq, 항목, 그림) if r["항목"] == "얼굴"]

        def 얼굴등급(항목=None, 그림=False):
            return [등급 for 등급, _ in 얼굴줄(항목, 그림)]

        (등급, 글), = 얼굴줄()  # 기본 폴더에서 시작 그림을 찾은 다인물 손 연기
        self.assertEqual(등급, "알림")
        self.assertIn("관문의 눈", 글)
        seq["detail"][0]["시작그림"] = "정지/없음.png"
        for 부위 in ("얼굴", "손"):
            with self.subTest(부위=부위):
                seq["detail"][0]["감정부위"] = 부위
                self.assertEqual(얼굴등급(그림=True), ["알림"])
        self.편 = self.편 / "콘티"
        self.편.mkdir()
        self.정지 = self.편 / "정지"  # 그림도 폴더도 준비되지 않은 콘티 단계
        for 부위 in ("얼굴", "손"):
            with self.subTest(부위=부위):
                seq["detail"][0]["감정부위"] = 부위
                self.assertEqual(얼굴등급(), [])
                self.assertEqual(얼굴등급("얼굴"), [])
        seq["detail"][0].update(인물=["수아"], 그림인물=["수아"], 감정부위="얼굴")
        self.assertEqual(얼굴등급("얼굴"), [])
        self.assertEqual(얼굴등급("얼굴", 그림=True), ["알림"])

    def test_그림에만_있는_감정인물과_소수폭(self):
        # T27 후속 GA5, GA6. 얼굴 검출기 원래 형식 (x, y, w, h)의 소수를 입력한다.
        seq = 표(줄("C1", 인물=[], 그림인물=["수아"], 감정자리="수아 — 놀람"))
        표식그리기(self.정지 / "C1.png", 180, (720, 400))
        class 검출기:
            def setInputSize(self, size):
                self.size = size

            def detect(self, bgr):
                return None, np.array([[100.8, 12.0, 179.5, 80]])
        with patch.object(검사, "얼굴상자들", self.원래상자), patch.object(검사, "_얼굴검출기", return_value=검출기()):
            얼굴, = [v for v in self.실행(seq) if v["항목"] == "얼굴"]
        self.assertEqual(얼굴["등급"], "걸림")
        self.assertAlmostEqual(얼굴["값"]["얼굴폭"], 24.93, places=2)

    원래상자 = staticmethod(검사.얼굴상자들)

    def test_크롭의_실제_화소와_배율1(self):
        seq = 표(줄("C1", 감정자리="수아 — 놀람"))
        seq["편"]["비율"] = "9:16"
        표식그리기(self.정지 / "C1.png", 86, (432, 768))
        그림 = np.asarray(Image.open(self.정지 / "C1.png"))
        for 창, 예상 in [(None, 그림), ({"배율": 1}, 그림),
                       ({"배율": 2, "가로": 0, "세로": 0}, 그림[:384, :216]),
                       ({"배율": 2, "가로": 1, "세로": 1}, 그림[384:, 216:])]:
            with self.subTest(창=창):
                seq["detail"][0]["창"] = 창
                with patch.object(검사, "얼굴상자들", side_effect=표식찾기) as 검출:
                    얼굴, = [v for v in self.실행(seq) if v["항목"] == "얼굴"]
                검출.assert_called_once()
                np.testing.assert_array_equal(검출.call_args.args[0], 예상)
                self.assertEqual(얼굴["등급"], "걸림")
                self.assertAlmostEqual(얼굴["값"]["얼굴폭"], 19.9, delta=0.02)

        seq["detail"][0]["창"] = {"배율": 2, "가로": [1, 0], "세로": [1, 0]}
        with patch.object(검사, "얼굴상자들", side_effect=표식찾기) as 검출:
            얼굴, = [v for v in self.실행(seq) if v["항목"] == "얼굴"]
        np.testing.assert_array_equal(검출.call_args.args[0], 그림[384:, 216:])
        self.assertEqual(얼굴["등급"], "확인")

        왼쪽얼굴 = np.zeros_like(그림)
        왼쪽얼굴[400:450, 10:200] = 255
        Image.fromarray(왼쪽얼굴).save(self.정지 / "C1.png")
        seq["detail"][0]["창"] = {"배율": 2, "가로": 1, "세로": 1}
        얼굴, = [v for v in self.실행(seq) if v["항목"] == "얼굴"]
        self.assertEqual(얼굴["등급"], "확인")
        self.assertNotIn("얼굴폭", 얼굴.get("값", {}))

    def test_감정토막을_대신해_잰_다른_사람의_얼굴(self):
        첫토막 = 줄("C1", 인물=[], 감정자리="수아 — 놀람")
        엄마 = 줄("C1", 인물=["엄마"], 시작그림="정지/C2.png")
        없는토막 = 표(엄마)
        없는토막["사건"] = [{"이름": "놀람", "감정": "C1#2"}]
        자기토막 = 표({**엄마, "감정자리": "엄마 — 놀람"})
        for seq, 등급 in [(표(첫토막, 엄마), "확인"), (없는토막, "확인"), (자기토막, "통과")]:
            with self.subTest(seq=seq):
                얼굴, = [x for x in self.실행(seq, 항목="얼굴") if x["항목"] == "얼굴"]
                self.assertEqual(얼굴["값"]["얼굴폭"], 40)
                self.assertEqual(얼굴["등급"], 등급)
                if 등급 == "확인":
                    self.assertIn("대신 다른 토막", 얼굴["글"])
        직접 = {**엄마, "감정자리": "엄마 — 놀람"}
        for 뒷토막 in ([], [엄마]):
            결과 = self.실행(표(첫토막, 직접, *뒷토막), 항목="얼굴")
            얼굴 = [x for x in 결과 if x["항목"] == "얼굴"]
            self.assertEqual(sorted(x["등급"] for x in 얼굴), ["통과", "확인"])
            맞는 = next(x for x in 얼굴 if x["등급"] == "통과")
            self.assertIn("2번째 토막", 맞는["글"])
            self.assertNotIn("대신", 맞는["글"])
            미확인 = next(x for x in 얼굴 if x["등급"] == "확인")
            self.assertIn("1번째 토막", 미확인["글"])
            self.assertEqual("값" in 미확인, bool(뒷토막))

    def test_토막_중복은_앵글비율에_한번(self):
        흔함 = {**앵글, "크기": "허리 위"}
        seq = 표(줄("C1", 앵글=흔함), 줄("C1", 앵글=흔함), 줄("C2"), 줄("C3"))
        def 비율():
            return [v for v in self.실행(seq) if "3분의 1을 넘는다" in v["글"]]
        self.assertEqual(비율(), [])
        seq["detail"][-1]["앵글"] = 흔함
        줄하나, = 비율()
        self.assertIn("사람 컷 3개 가운데 2개", 줄하나["글"])

    def test_얼굴만_요청해도_꼴과_그림충돌을_진단(self):
        for 이상, 낱말 in [({"그림인물": "수아"}, "그림인물"), ({"시작그림": "정지/별도.png"}, "달리 적었다")]:
            with self.subTest(이상=이상):
                seq = 표(줄("C1", 시작그림="정지/승인.png"), 줄("C1", 감정자리="수아 — 놀람", **이상))
                결과 = self.실행(seq, 항목="얼굴")
                self.assertTrue(any(v["항목"] == "틀" and v["등급"] == "걸림" and 낱말 in v["글"] for v in 결과))

    def test_무작위_깨진칸_96개(self):
        # 해당 컷과 칸에 난 오류를 요구한다. 예시 표의 다른 누락 때문에 전체 종료 코드만 보면 통과할 수 있다.
        칸들 = ("타당성", "시작그림", "그림인물", "감정부위", "같은판", "둘레", "끝그림까닭", "앵글")
        for 번호 in range(96):
            rng = random.Random(시드 + 케이스수 + 번호)
            컷들 = [줄(f"C{i}", t=i, dur=1, 감정자리="수아 — 놀람") for i in range(rng.randint(1, 5))]
            대상 = rng.choice(컷들)
            어떤칸 = 칸들[번호 % len(칸들)]
            대상[어떤칸] = rng.choice([True, False, 2.25, -1])
            항목 = rng.choice(["얼굴", "틀,얼굴"]) if 어떤칸 in ("시작그림", "그림인물", "감정부위") else "틀,얼굴"
            결과 = self.실행(표(*컷들), 항목=항목)
            self.assertTrue(any(v["항목"] == "틀" and v["컷"] == 대상["cut"] and v["등급"] == "걸림"
                                and f"「{어떤칸}」" in v["글"] for v in 결과),
                            (번호, 대상["cut"], 어떤칸, 대상[어떤칸]))

    def test_무리토막이_물려받은_끝그림(self):
        무리 = 줄("C1", 둘레=박자)
        끝 = 줄("C1", 끝그림="정지/별도.png")
        for 판, 경고 in [("C1", True), ("C1b", False)]:
            with self.subTest(판=판):
                결과 = self.실행(표(무리, {**끝, "판": 판}))
                self.assertEqual(any(v["등급"] == "걸림" and "끝그림까닭" in v["글"] for v in 결과), 경고)


if __name__ == "__main__":
    unittest.main()

