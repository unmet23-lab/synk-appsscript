"""Google AI ZIP은 확인한 속성과 날짜 범위만 집계한다."""
import csv
import importlib.util
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from zipfile import ZipFile


source = Path(__file__).resolve().parents[1] / "tools" / "사이트방문" / "구글AI보고서.py"
spec = importlib.util.spec_from_file_location("google_ai_report", source)
report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(report)


class GoogleAiReportTest(unittest.TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)

    def archive(self, days, filters=None):
        path = self.root / "https___synk.im_-Performance-on-Search-Generative-AI-Features-2026-11-30.zip"
        with ZipFile(path, "w") as output:
            for name, rows in [("차트.csv", [["날짜", "노출"], *days]),
                                ("필터.csv", filters or [["필터", "값"], ["날짜", "지난 28일"], ["검색 유형", "웹(텍스트 기반)"]])]:
                text = io.StringIO()
                csv.writer(text).writerows(rows)
                output.writestr(name, text.getvalue().encode("utf-8-sig"))
        return path

    def test_source_range_and_filters(self):
        days = [[str(date(2026, 11, 1) + timedelta(days=n)), str(n)] for n in range(28)]
        self.assertEqual(report.observation(self.archive(days))["노출"], sum(range(28)))
        for invalid in [days[:-1], [*days[:-1], days[0]], [*days[:-1], ["2026-11-30", "3"]]]:
            with self.assertRaises(ValueError):
                report.observation(self.archive(invalid))
        with self.assertRaises(ValueError):
            report.observation(self.archive(days, [["필터", "값"], ["날짜", "지난 28일"], ["검색 유형", "이미지"]]))

    def test_concurrent_import_and_damaged_summary(self):
        dest = self.root / "google-ai-search.json"
        dest.write_text("broken", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "보존"):
            report.save({"확인일": "2026-11-29", "노출": 29}, self.root)
        self.assertEqual(dest.read_text("utf-8"), "broken")
        dest.unlink()
        def store(day):
            try:
                report.save({"확인일": f"2026-11-{day:02d}", "노출": day}, self.root)
            except ValueError:
                pass  # A newer export has already been stored.
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(store, [26, 29, 28, 30, 27]))
        self.assertEqual(json.loads(dest.read_text("utf-8"))["노출"], 30)
        dest.write_text(dest.read_text("utf-8"), encoding="utf-8-sig")
        with self.assertRaises(ValueError):
            report.save({"확인일": "2026-11-29", "노출": 29}, self.root)


if __name__ == "__main__":
    unittest.main()
