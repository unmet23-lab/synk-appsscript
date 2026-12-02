"""컷표를 디스크에 쓰고 실제 연속성 검사 진입점으로 읽는다. 모든 그림은 시험이 만든 PNG다."""
import hashlib
import importlib.util
import io
import json
import ntpath
import os
import random
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path, PureWindowsPath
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
                self.assertEqual(얼굴["등급"], "확인", 진단)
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
        지도 = self.편 / "소품지도.json"
        지도.write_text("{}", encoding="utf-8")
        seq["지도"] = 지도.name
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
                지도.unlink()
                # 실제 자식 프로세스와 같은 표·그림 입력을 표식 검출기로도 재서 픽셀까지 대조한다.
                화면 = io.StringIO()
                with redirect_stdout(화면), patch.object(검사, "그림읽기", wraps=검사.그림읽기) as 읽기:
                    검사.main([str(파일), "--그림", str(self.정지), "--항목", "얼굴", "--json"],
                            관문입력=json.loads(입력))
                읽기.assert_called_once()
                검사.얼굴상자들.assert_called_once()
                얼굴폭.extend(v["값"]["얼굴폭"] for v in json.loads(화면.getvalue()) if v["항목"] == "얼굴")
            return 돌리기(명령, 시간, 입력)

        with patch.object(관문.컷표읽기().읽은표, "관문칸열쇠기록", 교체후기록), \
                patch.object(관문, "돌리기", side_effect=교체후실행), io.TextIOWrapper(io.BytesIO()) as 숨김:
            with redirect_stdout(숨김):
                관문.main([str(파일), "--관문", "굽기전", "--출력", str(출력)])
        self.assertEqual(얼굴폭, [20.0, 20.0])
        결과 = json.loads((출력 / "연속성" / "결과.json").read_text(encoding="utf-8"))["항목"]
        self.assertEqual([v["컷"] for v in 결과 if v["항목"] == "얼굴"], ["C1", "C2"])
        self.assertTrue(any(v["항목"] == "지도" and v["등급"] == "확인" and 지도.name in v["글"] for v in 결과))
        self.assertFalse(any("앵글이 앞 컷" in v["글"] for v in 결과))
        # C2의 두 장은 판을 만들 당시 같았고 C3은 달랐다. 원본을 교체하면 두 경우 모두 뒤집힌다.
        충돌컷 = [v["컷"] for v in 결과 if "시작그림」을 달리 적었다" in v["글"]]
        self.assertEqual(충돌컷, ["C3"])

    def test_다른_판의_선택과_별도_표기의_누락_디코딩을_함께_고정(self):
        spec = importlib.util.spec_from_file_location("관문", 도구 / "영상관문판.py")
        관문 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(관문)
        A, B = self.정지 / "C1.png", self.정지 / "C2.png"
        별도, 복제 = self.정지 / "승인.png", self.정지 / "복제.png"
        없음, 깨짐, 깨짐복제 = [self.정지 / 이름 for 이름 in ("누락.png", "깨짐.png", "깨짐복제.png")]
        깨짐.write_bytes(b"not an image")
        깨짐복제.write_bytes(깨짐.read_bytes())
        원래A, 원래B = A.read_bytes(), B.read_bytes()
        seq = 표(*(줄(c, t=i, dur=1, 판=p, 시작그림=str(f)) for i, (c, p, f) in enumerate([
            ("C1", "C1", A), ("C1", "C1", B), ("C1", "C1b", B),
            ("C2", "C2", A), ("C2", "C2", 복제),
            ("C3", "C3", A), ("C3", "C3", 별도),
            ("C4", "C4", A), ("C4", "C4", 없음), ("C4", "C4b", 없음),
            ("C5", "C5", 깨짐), ("C5", "C5", 깨짐복제),
        ])))
        파일, 출력 = self.편 / "컷표.json", self.편 / "원본고정"
        파일.write_text(json.dumps(seq), encoding="utf-8")
        저장, 돌리기 = 관문.저장, 관문.돌리기
        교체, 읽은원본 = [], []
        바이트읽기 = Path.read_bytes

        def 원본세기(경로):
            if 경로.parent == self.정지:
                읽은원본.append(경로)
            return 바이트읽기(경로)

        def 첫판뒤교체(im, 경로, *args):
            if 경로.name == "그림_C1.jpg":
                B.write_bytes(원래A)
                복제.write_bytes(원래B)
                for 후보 in (별도, 없음, 깨짐, 깨짐복제):
                    후보.write_bytes(원래A)
                교체.append(True)
            return 저장(im, 경로, *args)

        def 자식실행(명령, 시간=1200, 입력=None):
            if "--관문입력" in 명령:
                전달 = json.loads(입력)
                그림 = 전달["그림"]
                self.assertEqual(Path(그림["C1"]["C1b"]["사본"]).read_bytes(), 원래B)
                for 컷, 판값 in (("C4", "C4b"), ("C5", "C5")):
                    self.assertIsNone(그림[컷][판값]["경로"])
                    self.assertIsNone(그림[컷][판값]["사본"])
                self.assertIn("파일이 없다", 그림["C4"]["C4b"]["탈"])
                self.assertIn("못 엶", 그림["C5"]["C5"]["탈"])
                읽기 = 관문.컷표읽기()
                읽은 = 읽기.열기(전달["표"], self.편)
                읽은.관문그림받기(그림)
                with patch.object(읽기, "그림열쇠", side_effect=AssertionError("자식이 원본을 다시 읽었다")):
                    self.assertEqual([컷 for 컷, _ in 읽은.불변식()], ["C1", "C3", "C4", "C5"])
            return 돌리기(명령, 시간, 입력)

        with patch.object(Path, "read_bytes", 원본세기), patch.object(관문, "저장", side_effect=첫판뒤교체), \
                patch.object(관문, "돌리기", side_effect=자식실행):
            with io.TextIOWrapper(io.BytesIO()) as 숨김, redirect_stdout(숨김):
                관문.main([str(파일), "--관문", "굽기전", "--컷", "C1", "--출력", str(출력)])
        self.assertEqual(교체, [True])
        self.assertCountEqual(읽은원본, [A, B, 별도, 복제, 깨짐, 깨짐복제])
        판목록 = json.loads((출력 / "판목록.json").read_text(encoding="utf-8"))
        self.assertEqual([c["cut"] for c in 판목록["컷"]], ["C1", "C2"])
        결과 = json.loads((출력 / "연속성" / "결과.json").read_text(encoding="utf-8"))["항목"]
        self.assertEqual([v["컷"] for v in 결과 if "시작그림」을 달리 적었다" in v["글"]], ["C1", "C3", "C4", "C5"])

    def test_대소문자_구분_폴더의_두_그림과_관문사본(self):
        읽기 = 검사.컷표읽기()
        이름들 = ("End.png", "end.png")
        대문자, 소문자 = self.정지 / "C1.png", self.정지 / "C2.png"
        대상 = {}

        class 구분폴더경로(type(Path())):
            # Windows의 Path 키는 대소문자를 접지만, 대소문자 구분 폴더의 파일 열기는 철자를 그대로 쓴다.
            def __eq__(self, other):
                return PureWindowsPath(str(self)) == PureWindowsPath(str(other))

            def __hash__(self):
                return hash(PureWindowsPath(str(self)))

            def is_file(self):
                if self.name in 이름들: return self.name in 대상
                return super().is_file()

            def resolve(self, *args, **kwargs):
                if self.name in 이름들: return self
                return super().resolve(*args, **kwargs)

            def read_bytes(self):
                if self.name in 이름들: return 대상[self.name].read_bytes()
                return super().read_bytes()

        def 파일열기(p, mode):
            return open(대상.get(p.name, p), mode)

        seq = 표(줄("C1", 판="P", 시작그림="End.png", 끝그림="End.png", 둘레=박자),
                줄("C1", 판="P", 시작그림="end.png"),
                줄("C2", 판="P", 시작그림="end.png", 끝그림="end.png", 끝그림까닭="마지막 동작을 맞춘다"))
        self.assertEqual(len({구분폴더경로(n) for n in 이름들}), 1)
        with patch.object(읽기, "Path", 구분폴더경로), patch.object(읽기, "open", 파일열기, create=True), \
                patch.object(읽기.os.path, "normcase", ntpath.normcase):
            for 이름, 파일들, 같은 in [("다른 내용", (대문자, 소문자), False), ("같은 내용", (대문자, 대문자), True),
                                 ("선택 그림만 없음", (None, 소문자), False), ("후보만 없음", (대문자, None), False),
                                 ("둘 다 없음", (None, None), True)]:
                with self.subTest(이름=이름):
                    대상.clear()
                    대상.update({n: p for n, p in zip(이름들, 파일들) if p is not None})
                    판 = 읽기.열기(seq, self.편)
                    예상까닭 = "마지막 동작을 맞춘다" if 같은 and 파일들[0] is not None else ""
                    self.assertEqual(판.끝그림까닭("C1", "P"), 예상까닭)
                    사본 = self.편 / 이름
                    사본.mkdir()
                    명세 = 판.관문시작그림모으기(사본, Image.open)
                    판.관문칸열쇠기록(명세)
                    for 컷, 파일 in zip(("C1", "C2"), 파일들):
                        보존 = 명세[컷]["P"]["사본"]
                        self.assertEqual(보존.read_bytes() if 보존 else None, 파일.read_bytes() if 파일 else None)
                    자식 = 읽기.열기(seq, self.편)
                    자식.관문그림받기(json.loads(json.dumps(명세, default=str)))
                    self.assertEqual(자식.끝그림까닭("C1", "P"), 예상까닭)
                    self.assertEqual(bool(자식.불변식()), not 같은)

    def test_T31_같은_이름이어도_다른_토막의_명시_그림은_지문으로만_인정(self):
        읽기 = 검사.컷표읽기()
        까닭 = "끝에서 각자 손을 내리는지 본다"
        실제, 없음, 못읽음 = "정지/C1.png", "정지/없는.png", "정지/차단.png"
        (self.편 / 못읽음).write_bytes((self.편 / 실제).read_bytes())
        예상지문 = hashlib.sha1((self.편 / 실제).read_bytes()).hexdigest()
        원래읽기 = Path.read_bytes

        def 파일열기(p, mode):
            if p.name == "차단.png": raise PermissionError("읽기 실패 주입")
            return open(p, mode)

        def 바이트읽기(p):
            if p.name == "차단.png": raise PermissionError("읽기 실패 주입")
            return 원래읽기(p)

        with patch.object(읽기, "open", 파일열기, create=True), patch.object(Path, "read_bytes", 바이트읽기):
            for 이름, 편, 원본, 첫까닭, 옆그림, 옆까닭, 기대 in [
                ("다른 줄 같은 파일", self.편, 실제, "", 실제, 까닭, 까닭),
                ("같은 이름 모두 누락", self.편, 없음, "", 없음, 까닭, ""),
                ("편 폴더 모름", None, 실제, "", 실제, 까닭, ""),
                ("같은 이름 읽기 실패", self.편, 못읽음, "", 못읽음, 까닭, ""),
                ("선택 원천 줄의 까닭", self.편, 못읽음, 까닭, 실제, "", 까닭),
                ("빈 이름은 그림 상속", self.편, 없음, "", [" ", ""], 까닭, 까닭),
                ("빈 까닭은 상속 없음", self.편, 없음, "", "", "  ", ""),
            ]:
                with self.subTest(이름=이름):
                    seq = 표(줄("C1", 판="P", 둘레=박자, 끝그림=원본, 끝그림까닭=첫까닭),
                            줄("C2", 판="P", 끝그림=옆그림, 끝그림까닭=옆까닭))
                    판 = 읽기.열기(seq, 편)
                    self.assertEqual(판.끝그림까닭("C1", "P"), 기대)
                    사본 = self.편 / 이름
                    사본.mkdir()
                    명세 = 판.관문시작그림모으기(사본, Image.open)
                    if 옆그림 == 원본 and 옆까닭.strip():
                        값 = 예상지문 if 기대 else None
                        self.assertEqual(명세["C1"]["P"]["끝그림비교"], {"선택": 값, "후보": {원본: 값}})
                    판.관문칸열쇠기록(명세)
                    자식 = 읽기.열기(seq, 편)
                    자식.관문그림받기(json.loads(json.dumps(명세, default=str)))
                    self.assertEqual(자식.끝그림까닭("C1", "P"), 기대)
                    self.assertEqual(any("끝그림까닭" in 글 for _, _, 글 in 검사.둘레검사(seq, 읽은=자식)), not 기대)

    def test_T31_선택_지문이_없으면_후보를_조회하지_않고_후보_stat_실패는_모름(self):
        읽기 = 검사.컷표읽기()
        후보 = "정지/권한없는후보.png"
        후보경로 = self.편 / 후보
        상태조회, 파일열기 = Path.is_file, open
        for 선택, 선택지문 in [("정지/누락.png", None), ("정지/C1.png", hashlib.sha1((self.정지 / "C1.png").read_bytes()).hexdigest())]:
            for 관문 in (False, True):
                with self.subTest(선택=선택, 관문=관문):
                    seq = 표(줄("C1", 판="P", 둘레=박자, 끝그림=선택), 줄("C2", 판="P", 끝그림=후보, 끝그림까닭="끝의 손짓"))
                    접근 = []

                    def 파일인지(p):
                        if p == 후보경로:
                            접근.append("stat")
                            raise PermissionError("후보 상태 조회 거부")
                        return 상태조회(p)

                    def 열어보기(p, mode):
                        if p == 후보경로: self.fail("상태를 모르는 후보를 열었다")
                        return 파일열기(p, mode)

                    with patch.object(Path, "is_file", 파일인지), patch.object(읽기, "open", 열어보기, create=True):
                        판 = 읽기.열기(seq, self.편)
                        if 관문:
                            사본 = self.편 / Path(선택).stem
                            사본.mkdir()
                            명세 = 판.관문시작그림모으기(사본, Image.open)
                            self.assertEqual(명세["C1"]["P"]["끝그림비교"], {"선택": 선택지문, "후보": {후보: None}})
                            판.관문칸열쇠기록(명세)
                            판 = 읽기.열기(seq, self.편)
                            판.관문그림받기(json.loads(json.dumps(명세, default=str)))
                        self.assertEqual(판.끝그림까닭("C1", "P"), "")
                    self.assertEqual(접근, [] if 선택지문 is None else ["stat"])

    def test_관문_사본을_못_쓰면_그_판만_못_엶으로_남고_쓰다_만_사본은_없다(self):
        # 사본 폴더가 차거나 잠겨도 판 도구가 멈추지 않는다. 쓰다 만 사본이 내용 이름으로 남지 않고, 다른 판은 그대로 고정된다.
        읽기 = 검사.컷표읽기()
        seq = 표(줄("C1", 시작그림="정지/C1.png"), 줄("C2", 시작그림="정지/C2.png"))
        사본 = self.편 / "사본"
        사본.mkdir()
        원래쓰기 = Path.write_bytes
        막을 = hashlib.sha1((self.정지 / "C1.png").read_bytes()).hexdigest()

        def 쓰기(p, 내용):
            if p.parent == 사본 and p.name.startswith(막을):
                원래쓰기(p, 내용[:1])
                raise OSError(28, "No space left on device")
            return 원래쓰기(p, 내용)

        판 = 읽기.열기(seq, self.편)
        with patch.object(Path, "write_bytes", 쓰기):
            명세 = 판.관문시작그림모으기(사본, Image.open)
        판.관문칸열쇠기록(명세)
        (막힘,), (열림,) = 명세["C1"].values(), 명세["C2"].values()
        self.assertIsNone(막힘["사본"])
        self.assertIsNone(막힘["경로"])
        self.assertIn("관문 사본을 쓰지 못했다", 막힘["탈"])
        self.assertEqual(열림["사본"].read_bytes(), (self.정지 / "C2.png").read_bytes())
        self.assertEqual([p.name for p in 사본.iterdir()], [열림["사본"].name])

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

    def test_다인물의_몸_연기와_없는_그림을_확인하는_단계(self):
        seq = 표(줄("C1", 인물=["수아", "엄마"], 그림인물=["엄마"], 감정자리="수아 — 놀람", 감정부위="손"))

        def 얼굴등급(항목=None, 그림=False):
            return [r["등급"] for r in self.실행(seq, 항목, 그림) if r["항목"] == "얼굴"]

        self.assertEqual(얼굴등급(), ["확인"])  # 기본 폴더에서 시작 그림을 찾은 다인물 손 연기
        seq["detail"][0]["시작그림"] = "정지/없음.png"
        for 부위 in ("얼굴", "손"):
            with self.subTest(부위=부위):
                seq["detail"][0]["감정부위"] = 부위
                self.assertEqual(얼굴등급(그림=True), ["확인"])
        self.편 = self.편 / "콘티"
        self.편.mkdir()
        self.정지 = self.편 / "정지"
        for 폴더있음 in (False, True):
            if 폴더있음: self.정지.mkdir()
            for 부위 in ("얼굴", "손"):
                with self.subTest(부위=부위, 폴더있음=폴더있음):
                    seq["detail"][0]["감정부위"] = 부위
                    self.assertEqual(얼굴등급(), [])
                    self.assertEqual(얼굴등급("얼굴"), ["확인"])
                    self.assertEqual(얼굴등급(그림=True), ["확인"])
        seq["detail"][0].update(인물=["수아"], 그림인물=["수아"], 감정부위="얼굴")
        self.assertEqual(얼굴등급("얼굴"), ["확인"])
        self.assertEqual(얼굴등급("얼굴", 그림=True), ["확인"])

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

    def test_같은_화소를_한_번_재고_인물과_창은_토막마다_판정(self):
        감정 = {"시작그림": "정지/C2.png", "감정자리": "수아 — 놀람"}
        seq = 표(줄("A", **감정), 줄("B", **감정, 인물=["수아", "엄마"]),
                줄("C", **감정, 창={"배율": 2}),
                줄("D", **감정, 창={"배율": 2, "가로": [0.5, 1], "세로": [0.5, 1]}))
        얼굴 = [v for v in self.실행(seq, "얼굴") if v["항목"] == "얼굴"]
        self.assertEqual(검사.얼굴상자들.call_count, 2)
        self.assertEqual([(v["컷"], v["값"]["얼굴폭"], v["등급"]) for v in 얼굴],
                         [("A", 40, "통과"), ("B", 40, "확인"), ("C", 80, "통과"), ("D", 80, "확인")])
        self.assertIn("2명", 얼굴[1]["글"])
        self.assertIn("움직이는 창", 얼굴[3]["글"])

    def test_실패한_검출은_재시도하고_교체된_원본은_새로_잰다(self):
        경로 = self.정지 / "C1.png"
        seq = 표(*(줄(c, 시작그림="정지/C1.png", 감정자리="수아 — 놀람") for c in "ABCD"))

        def 검출(rgb, **옵션):
            if 호출.call_count == 1:
                raise OSError("일시 검출 실패")
            if 호출.call_count == 2:
                표식그리기(경로, 40)
            return 표식찾기(rgb, **옵션)

        with patch.object(검사, "얼굴상자들", side_effect=검출) as 호출:
            얼굴 = [v for v in self.실행(seq, "얼굴") if v["항목"] == "얼굴"]
        self.assertEqual(호출.call_count, 3)
        self.assertEqual([(v["컷"], v.get("값", {}).get("얼굴폭"), v["등급"]) for v in 얼굴],
                         [("A", None, "확인"), ("B", 20, "걸림"), ("C", 40, "통과"), ("D", 40, "통과")])
        self.assertIn("일시 검출 실패", 얼굴[0]["글"])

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

        for 칸, 탈, 사유 in [
                ({"감정부위": "손"}, None, "얼굴 폭을 재지 않았다"),
                ({"시작그림": "정지/없는.png"}, None, "시작 그림"),
                ({"창": True}, None, "칸을 고친 뒤"),
                ({}, "_얼굴검출기", "검출기를 못 불러"),
                ({}, "얼굴상자들", "얼굴 폭을 못 쟀다")]:
            seq = 표(첫토막, {**엄마, **칸})
            seq["편"]["만든날"] = "2026-11-01"
            with self.subTest(칸=칸, 탈=탈):
                if 탈:
                    with patch.object(검사, 탈, side_effect=ValueError("시험 오류")):
                        결과 = self.실행(seq, 항목="얼굴", 그림=False)
                else:
                    결과 = self.실행(seq, 항목="얼굴", 그림=False)
                얼굴, = [x for x in 결과 if x["항목"] == "얼굴"]
                self.assertEqual(얼굴["등급"], "확인")
                self.assertIn("1번째 토막의 얼굴을 확인할 수 없다", 얼굴["글"])
                self.assertIn(사유, 얼굴["글"])

        for 만든날, 등급 in [("2026-12-01", "걸림"), ("2026-11-30", "주의")]:
            seq = 표(첫토막)
            seq["편"]["만든날"] = 만든날
            결과 = self.실행(seq)
            담당 = [x for x in 결과 if "「감정자리」가 적은 사람(수아)" in x["글"]]
            self.assertEqual([(x["컷"], x["등급"]) for x in 담당], [("C1", 등급)])
            self.assertFalse(any(x["항목"] == "얼굴" for x in 결과))
        for 칸 in [{}, {"감정자리": "찬 기운"}, {"감정자리": "찻잔 — 남은 온기"}]:
            seq = 표(줄("C1", 인물=[], **칸))
            seq["사건"] = [{"이름": "빈 방", "감정": "C1"}]
            self.assertEqual(검사.감정자리검사(seq), [])

        실제그림 = self.정지 / "C2.png"
        self.편 = self.편 / "콘티"
        self.편.mkdir()
        self.정지 = self.편 / "정지"
        for 원래 in ("사람 없는 토막", "없는 사건 토막"):
            직접줄 = dict(직접)
            seq = 표(첫토막, 직접줄) if 원래 == "사람 없는 토막" else 표(직접줄)
            if 원래 == "없는 사건 토막":
                seq["사건"] = [{"이름": "놀람", "감정": "C1#3"}]
            with self.subTest(원래=원래):
                def 얼굴등급(항목=None):
                    return sorted(x["등급"] for x in self.실행(seq, 항목, 그림=False) if x["항목"] == "얼굴")
                self.assertEqual(얼굴등급(), [])
                self.assertEqual(얼굴등급("얼굴"), ["확인", "확인"])
                직접줄["시작그림"] = str(실제그림)
                self.assertEqual(얼굴등급(), ["통과", "확인"])

        빈줄 = 줄("C1", 인물=[])
        실측줄 = 줄("C2", 감정자리="수아 — 놀람", 시작그림=str(실제그림))
        for 참조, 사람토막 in [("C1#1", [직접]), ("C1#1", []), ("C1#3", []), ("C9#1", [])]:
            for 다른그림 in ([], [실측줄]):
                seq = 표(빈줄, *사람토막, *다른그림)
                seq["사건"] = [{"이름": "놀람", "감정": 참조}]
                for 명시 in (False, True):
                    with self.subTest(참조=참조, 직접=bool(사람토막), 실측=bool(다른그림), 명시=명시):
                        결과 = self.실행(seq, "얼굴" if 명시 else None, 그림=False)
                        얼굴 = [x for x in 결과 if x["항목"] == "얼굴"]
                        원래 = [x for x in 얼굴 if x["컷"] == 참조.split("#")[0]]
                        self.assertEqual([x["등급"] for x in 원래], ["확인"] * (1 + len(사람토막)) if 명시 or 다른그림 else [])
                        if 원래 and 사람토막:
                            self.assertTrue(any("시작 그림" in x["글"] for x in 원래))
                            self.assertTrue(any("1번째 토막의 얼굴" in x["글"] for x in 원래))
                        if 원래 and not 사람토막:
                            self.assertIn("사건 표의 감정 참조", 원래[0]["글"])
                            self.assertIn(참조, 원래[0]["글"])
                        if 다른그림:
                            실측, = [x for x in 얼굴 if x["컷"] == "C2"]
                            self.assertEqual((실측["등급"], 실측["값"]["얼굴폭"]), ("통과", 40))

        self.정지.mkdir()
        def 기록단계():
            기록 = json.loads((self.편 / "검사_연속성" / "결과.json").read_text(encoding="utf-8"))
            return 기록["단계"], 기록["얼굴검사출처"]

        사물표 = 표({**빈줄, "감정자리": "찻잔 — 남은 온기"})
        self.assertFalse(any(x["항목"] == "얼굴" for x in self.실행(사물표, None, 그림=False)))
        사물표["사건"] = [{"이름": "빈 방", "감정": "C1#1"}]
        self.assertFalse(any(x["항목"] == "얼굴" for x in self.실행(사물표, None, 그림=False)))
        표식그리기(self.정지 / "미선택.png", 25)
        self.assertFalse(any(x["항목"] == "얼굴" for x in self.실행(사물표, None, 그림=False)))
        self.assertEqual(기록단계(), ("콘티", "대기"))
        for 항목, 그림 in [(None, True), ("얼굴", False)]:
            참조, = [x for x in self.실행(사물표, 항목, 그림) if x["항목"] == "얼굴"]
            self.assertEqual(참조["등급"], "확인")
            self.assertIn("사건 표의 감정 참조", 참조["글"])
            self.assertEqual(기록단계(), ("이미지 콘티", "명시"))
        사물표["detail"][0]["시작그림"] = "정지/미선택.png"
        참조, = [x for x in self.실행(사물표, None, 그림=False) if x["항목"] == "얼굴"]
        self.assertEqual(기록단계(), ("이미지 콘티", "선택 그림"))
        self.assertEqual(참조["등급"], "확인")
        self.assertIn("사건 표의 감정 참조", 참조["글"])
        for 옵션, 단계 in [("--영상", "편집"), ("--받음", "받은 뒤")]:
            with redirect_stdout(io.StringIO()):
                검사.main([str(self.편 / "컷표.json"), 옵션, str(self.편 / "자료없음"), "--json"])
            self.assertEqual(기록단계(), (단계, "미요청"))
        지시문 = self.편 / "지시문"
        지시문.mkdir()
        for 옵션 in ("--지시문", "--그림지시문"):
            for 추가, 관문, 기대 in [
                    ([], None, ("지시문", "선택 그림")),
                    (["--항목", "얼굴"], None, ("지시문", "명시")),
                    (["--그림", str(self.정지)], None, ("이미지 콘티", "명시")),
                    ([], {"표": 사물표, "그림": {}}, ("이미지 콘티", "관문")),
                    (["--받음", str(self.편), "--그림", str(self.정지)], None, ("받은 뒤", "미요청")),
                    (["--영상", str(self.편 / "없음.mp4"), "--받음", str(self.편)], None, ("편집", "미요청"))]:
                with self.subTest(옵션=옵션, 기대=기대), redirect_stdout(io.StringIO()):
                    검사.main([str(self.편 / "컷표.json"), 옵션, str(지시문), *추가, "--json"], 관문입력=관문)
                    self.assertEqual(기록단계(), 기대)

    def test_끝그림은_그림_단계의_근거이고_시작_얼굴을_대신하지_않는다(self):
        파일 = self.편 / "컷표.json"
        def 실제실행(seq, 도구명, 추가):
            출력 = Path(tempfile.mkdtemp(prefix="끝그림확인-", dir=self.편))
            파일.write_text(json.dumps(seq), encoding="utf-8")
            명령 = [sys.executable, "-I", "-X", "utf8", str(도구 / 도구명), str(파일), "--출력", str(출력), *추가]
            과정 = subprocess.run(명령, capture_output=True, encoding="utf-8", timeout=60)
            self.assertFalse(과정.stderr, 과정.stderr)
            기록폴더 = 출력 / "연속성" if 도구명 == "영상관문판.py" else 출력
            기록 = json.loads((기록폴더 / "결과.json").read_text(encoding="utf-8"))
            코드 = 기록["코드"]
            if 도구명 == "영상관문판.py":
                코드 = json.loads((출력 / "판목록.json").read_text(encoding="utf-8"))["끝코드"]
            self.assertEqual(과정.returncode, 코드)
            return 기록, [x for x in 기록["항목"] if x["항목"] == "얼굴"]

        seq = 표(줄("A1", 인물=[], 끝그림="정지/C2.png", t=0, dur=1),
                줄("A2", 감정자리="수아 — 놀람", 끝그림="정지/C2.png", t=1, dur=1))
        seq["사건"] = [{"이름": "놀람", "감정": "A1#1"}]
        for 도구명, 추가, 단계, 출처 in [
                ("컷연속성검사.py", ["--json"], "이미지 콘티", "선택 그림"),
                ("컷연속성검사.py", ["--지시문", str(self.편), "--json"], "지시문", "선택 그림"),
                ("컷연속성검사.py", ["--항목", "틀", "--json"], "콘티", "미요청"),
                ("영상관문판.py", ["--관문", "굽기전"], "이미지 콘티", "관문")]:
            with self.subTest(도구=도구명, 추가=추가):
                기록, 얼굴 = 실제실행(seq, 도구명, 추가)
                self.assertEqual((기록["단계"], 기록["얼굴검사출처"]), (단계, 출처))
                if 출처 == "미요청":
                    self.assertEqual(얼굴, [])
                else:
                    self.assertEqual([(x["컷"], x["등급"]) for x in 얼굴], [("A1", "확인"), ("A2", "확인")])
                    self.assertIn("사건 표의 감정 참조", 얼굴[0]["글"])
                    self.assertIn("시작 그림", 얼굴[1]["글"])
                    self.assertFalse(any("얼굴폭" in x.get("값", {}) for x in 얼굴))

        for 판들 in [("P", "P"), ("A1", "A2")]:
            for 위치 in (0, 1):
                seq = 표(*(줄(cut, 판=판, 감정자리="수아 — 놀람", t=i, dur=1)
                          for i, (cut, 판) in enumerate(zip(("A1", "A2"), 판들))))
                seq["detail"][위치]["끝그림"] = "정지/C2.png"
                for 도구명, 추가 in [("컷연속성검사.py", ["--json"]), ("영상관문판.py", ["--관문", "굽기전"])]:
                    with self.subTest(판들=판들, 끝=위치, 도구=도구명):
                        기록, 얼굴 = 실제실행(seq, 도구명, 추가)
                        self.assertEqual(기록["단계"], "이미지 콘티")
                        self.assertEqual([(x["컷"], x["등급"]) for x in 얼굴], [("A1", "확인"), ("A2", "확인")])
                        for x in 얼굴:
                            self.assertIn("시작 그림", x["글"])
                            self.assertNotIn("얼굴폭", x.get("값", {}))
        for 부위 in ("얼굴", "손", "몸"):
            seq = 표(줄("A1", 감정자리="수아 — 놀람", 감정부위=부위))
            for 명시 in (False, True):
                with self.subTest(부위=부위, 명시=명시):
                    기록, 얼굴 = 실제실행(seq, "컷연속성검사.py", ["--항목", "얼굴", "--json"] if 명시 else ["--json"])
                    self.assertEqual(기록["얼굴검사출처"], "명시" if 명시 else "대기")
                    기대 = ["확인" if 부위 == "얼굴" else "알림"] if 명시 else []
                    self.assertEqual([x["등급"] for x in 얼굴], 기대)
                    if 얼굴:
                        self.assertIn("시작 그림" if 부위 == "얼굴" else "얼굴 폭을 재지 않았다", 얼굴[0]["글"])
                        self.assertNotIn("얼굴폭", 얼굴[0].get("값", {}))

        for 부위 in ("손", "몸"):
            seq = 표(줄("A1", 감정자리="수아 — 놀람", 감정부위=부위, 끝그림="정지/C2.png"))
            for 이름, 추가, 출처 in [("컷연속성검사.py", ["--json"], "선택 그림"),
                                     ("영상관문판.py", ["--관문", "굽기전"], "관문")]:
                with self.subTest(부위=부위, 출처=출처):
                    기록, 얼굴 = 실제실행(seq, 이름, 추가)
                    self.assertEqual((기록["단계"], 기록["얼굴검사출처"]), ("이미지 콘티", 출처))
                    self.assertEqual([(x["컷"], x["등급"]) for x in 얼굴], [("A1", "알림")])
                    self.assertNotIn("얼굴폭", 얼굴[0].get("값", {}))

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
                if 낱말 == "그림인물":
                    얼굴, = [v for v in 결과 if v["항목"] == "얼굴"]
                    self.assertEqual(얼굴["등급"], "확인")
                    self.assertIn("그림인물", 얼굴["글"])

    def test_판공유와_모르는_이름의_얼굴폭_경계(self):
        for 그림, 판값, 감정, 등급 in [
                ("C1.png", "C1", "수아 — 놀람", "걸림"),
                ("C2.png", "C1", "수아 — 놀람", "확인"),
                ("C1.png", "C2", "불안 — 놀람", "걸림"),
                ("C2.png", "C2", "불안 — 놀람", "통과")]:
            with self.subTest(그림=그림, 판=판값, 감정=감정):
                seq = 표(줄("C1"), 줄("C2", 판=판값, 감정자리=감정, 시작그림=f"정지/{그림}"))
                얼굴, = [x for x in self.실행(seq, 항목="얼굴") if x["항목"] == "얼굴"]
                self.assertEqual(얼굴["등급"], 등급)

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

    def test_관문판은_칸꼴을_먼저_확인한다(self):
        파일 = self.편 / "컷표.json"
        출력 = self.편 / "관문출력"
        for 관문, 칸, seq in [
                ("굽기전", "시작그림", 표(줄("C1", 시작그림=True))),
                ("마감", "타당성", 표(줄("C1", 타당성=[]))),
                ("굽기전", "틀", {"틀": []})]:
            with self.subTest(관문=관문, 칸=칸):
                파일.write_text(json.dumps(seq), encoding="utf-8")
                result = subprocess.run(
                    [sys.executable, "-X", "utf8", str(도구 / "영상관문판.py"), str(파일),
                     "--관문", 관문, "--출력", str(출력)],
                    capture_output=True, encoding="utf-8", timeout=30)
                self.assertEqual(result.returncode, 1)
                self.assertIn(f"「{칸}」", result.stderr)
                self.assertIn("칸 형식을 고친 뒤", result.stderr)
                self.assertFalse(출력.exists())

    def test_받은뒤검사는_판을_가리킬_수_있는_컷줄을_요구한다(self):
        파일 = self.편 / "컷표.json"
        seq = 표(줄("C1"))
        seq["detail"] = [{"cut": []}]
        파일.write_text(json.dumps(seq), encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-X", "utf8", str(도구 / "받은뒤검사.py"), str(self.편)],
            capture_output=True, encoding="utf-8", timeout=30)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("「cut」", result.stderr)
        self.assertNotIn("Traceback", result.stderr)

    def test_무리토막이_물려받은_끝그림(self):
        무리 = 줄("C1", 둘레=박자)
        끝 = 줄("C1", 끝그림="정지/별도.png")
        for 판, 경고 in [("C1", True), ("C1b", False)]:
            with self.subTest(판=판):
                결과 = self.실행(표(무리, {**끝, "판": 판}))
                self.assertEqual(any(v["등급"] == "걸림" and "끝그림까닭" in v["글"] for v in 결과), 경고)


if __name__ == "__main__":
    unittest.main()

