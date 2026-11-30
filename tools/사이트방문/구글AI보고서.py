"""솔리오용 Google 검색 생성형 AI 노출. Search Console에서 CSV로 내보낸 ZIP을 읽는다."""
import argparse
import csv
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
import io
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

NAME = re.compile(r"https___synk\.im_-Performance-on-Search-Generative-AI-Features-(\d{4}-\d{2}-\d{2})\.zip")
KST = timezone(timedelta(hours=9))


def table(archive, *names):
    entries = [item for item in archive.infolist() if item.filename in names]
    if len(entries) != 1 or entries[0].file_size > 131072:
        raise ValueError("필요한 CSV를 한 개씩 담은 공식 보고서를 사용해 주세요.")
    return list(csv.reader(io.StringIO(archive.read(entries[0]).decode("utf-8-sig"))))


def observation(source):
    match = NAME.fullmatch(source.name)
    if not match:
        raise ValueError("synk.im 생성형 AI 실적 보고서의 원래 ZIP 이름을 사용해 주세요.")
    measured = date.fromisoformat(match[1])
    if measured > datetime.now(KST).date():
        raise ValueError("보고서를 받은 날짜가 미래입니다.")
    with zipfile.ZipFile(source) as archive:
        filters = table(archive, "필터.csv", "Filters.csv")
        chart = table(archive, "차트.csv", "Chart.csv")
    if not filters or len(filters) != 3 or filters[0] not in (["필터", "값"], ["Filter", "Value"]):
        raise ValueError("검색 유형과 지난 28일 외에 필터가 없는 보고서를 사용해 주세요.")
    choices = {tuple(row) for row in filters[1:]}
    if not choices.intersection({("날짜", "지난 28일"), ("Date", "Last 28 days")}) or not choices.intersection({
        ("검색 유형", "웹(텍스트 기반)"), ("Search type", "Web (text-based)"), ("Search type", "Web: text-based")}):
        raise ValueError("웹(텍스트 기반), 지난 28일로 설정해 주세요.")
    if len(chart) != 29 or chart[0] not in (["날짜", "노출"], ["Date", "Impressions"]):
        raise ValueError("28일의 일별 노출이 모두 있어야 합니다.")
    daily = {}
    for row in chart[1:]:
        if len(row) != 2 or not re.fullmatch(r"[0-9]{1,12}", row[1]):
            raise ValueError("일별 노출을 숫자로 읽지 못했습니다.")
        day = date.fromisoformat(row[0])
        if day in daily:
            raise ValueError("같은 날짜가 두 번 있습니다.")
        daily[day] = int(row[1])
    first, last = min(daily), max(daily)
    if last-first != timedelta(days=27) or last > measured:
        raise ValueError("날짜 범위가 맞지 않습니다.")
    return {"속성": "https://synk.im/", "시작": first.isoformat(), "끝": last.isoformat(),
            "노출": sum(daily.values()), "확인일": measured.isoformat()}


@contextmanager
def import_lock(folder):
    # 파일은 두고 OS 잠금만 푼다. 작업이 중단되어도 다음 가져오기가 가능하다.
    with (folder / "google-ai-search.lock").open("a+b") as handle:
        handle.seek(0)
        if os.name == "nt":
            import msvcrt
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            if os.name == "nt":
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle, fcntl.LOCK_UN)


def save(record, folder):
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder / "google-ai-search.json"
    with import_lock(folder):
        try:
            previous = json.loads(dest.read_text("utf-8-sig"))
            prior_date = date.fromisoformat(previous["확인일"])
        except FileNotFoundError:
            prior_date = None
        except (ValueError, TypeError, KeyError) as error:
            raise ValueError("기존 보고서의 확인일을 읽을 수 없어 보존했습니다. 공식 내보내기 원본과 대조해 주세요.") from error
        if prior_date and prior_date > date.fromisoformat(record["확인일"]):
            raise ValueError("이미 더 최근에 받은 보고서가 있습니다.")
        text = json.dumps(record, ensure_ascii=False)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile("w", delete=False, dir=folder, encoding="utf-8") as handle:
                temporary = Path(handle.name)
                handle.write(text)
            os.replace(temporary, dest)
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("보고서", type=Path)
    args = parser.parse_args()
    record = observation(args.보고서)
    summary = os.environ.get("SYNK_SITE_VISITS_SUMMARY")
    folder = Path(summary).parent if summary else Path(os.environ["LOCALAPPDATA"]) / "synk" / "site-visits"
    save(record, folder)
    print(f"{record['시작']} ~ {record['끝']} · Google 검색 생성형 AI 노출 {record['노출']}회")


if __name__ == "__main__":
    main()
