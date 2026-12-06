"""일터 체험 현장 데이터의 현직자 영상 자막 수집기.

  python tools/path일터현장/collect-yt.py --job hotel-front|trade-office|pilot [--per-query 3] [--out .tmp/path-reality/yt]

공용 유튜브 차례(synk-vendor/_공용차례/차례.py youtube)를 「기다리기」로 잡고, 검색 한 번과 영상 한 편마다
「살아있음」을 부르며, 끝나거나 실패해도 try...finally에서 「내려놓기」를 한다. 한 차례의 한도는
차례.py가 정한 「검색 20번 · 원본 6편 · 8분」이라 그 안에서 멈춘다.

공개 영상의 한국어 자막(사람이 단 자막이 없으면 자동 자막)만 받는다. 영상과 소리는 받지 않는다.
자막은 시간표와 겹친 줄을 걷어 낸 글(.txt)로 git 밖(.tmp)에 두고, reality/*.json에는 패턴과 재창작한 말만 옮긴다.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUEUE = Path(os.environ.get('SYNK_YT_QUEUE') or Path.home() / 'Documents' / 'synk-vendor' / '_공용차례' / '차례.py')
NAME = f'path-reality-yt-{os.getpid()}'
LIMITS = {'searches': 20, 'videos': 6, 'seconds': 8 * 60}

# profiles.mjs의 ytQueries와 같게 둔다(파이썬에서 ESM을 읽지 않으려고 옮겨 적었다).
QUERIES = {
    'hotel-front': ['호텔 프런트 현실', '호텔리어 브이로그 프론트', '호텔 프런트 신입 실수', '호텔 컴플레인 대처'],
    'trade-office': ['해외영업 현실', '무역회사 신입 브이로그', '무역사무 실수', '포워더 해외영업 일상'],
    'care-home': ['요양보호사 현실', '요양원 신입 하루'],
    'duty-free': ['면세점 판매직 현실', '면세점 브랜드 매니저 브이로그'],
    'medical-coordinator': ['의료관광 코디네이터 현실', '외국인 환자 유치 코디네이터 하루'],
    'customer-care': ['콜센터 상담원 현실', '외국어 상담사 하루'],
}
PILOT = ['hotel-front', 'trade-office']
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
PHONE = re.compile(r'(?<![\d-])(?:\+82[-.\s]?)?0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}(?![\d-])')


def queue(*args: str) -> int:
    """공용 차례를 부른다. 차례 파일이 없으면 이 컴퓨터에 줄이 없는 것이니 바로 돌린다(-1)."""
    if not QUEUE.exists():
        print(f'공용 차례({QUEUE})가 없어 줄 없이 돌립니다.', file=sys.stderr)
        return -1
    return subprocess.run([sys.executable, '-X', 'utf8', str(QUEUE), 'youtube', *args], check=False).returncode


def clean_vtt(text: str) -> str:
    """VTT에서 시간표, 꼬리표, 겹친 줄을 걷어 낸 한 덩어리 글. 이메일과 전화번호는 가린다."""
    lines, last = [], ''
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line == 'WEBVTT' or '-->' in line or re.match(r'^(Kind|Language|NOTE)\b', line) or line.isdigit():
            continue
        line = re.sub(r'<[^>]+>', '', line).replace('&nbsp;', ' ').strip()
        if line and line != last:
            lines.append(line)
            last = line
    joined = re.sub(r'\s+', ' ', ' '.join(lines)).strip()
    return PHONE.sub('[전화번호]', EMAIL.sub('[이메일]', joined))


def ytdlp(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, '-m', 'yt_dlp', '--no-warnings', *args], capture_output=True, text=True, encoding='utf-8', check=False)


def collect(job: str, per_query: int, out: Path, budget: dict) -> list[dict]:
    folder = out / job
    folder.mkdir(parents=True, exist_ok=True)
    found = []
    for query in QUERIES[job]:
        if budget['searches'] >= LIMITS['searches'] or budget['videos'] >= LIMITS['videos'] or time.time() - budget['start'] > LIMITS['seconds']:
            break
        budget['searches'] += 1
        queue('살아있음', NAME)
        listing = ytdlp('--flat-playlist', '--dump-json', f'ytsearch{per_query}:{query}')
        for line in listing.stdout.splitlines():
            if budget['videos'] >= LIMITS['videos'] or time.time() - budget['start'] > LIMITS['seconds']:
                break
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            vid = item.get('id')
            if not vid or (folder / f'{vid}.txt').exists():
                continue
            budget['videos'] += 1
            queue('살아있음', NAME)
            ytdlp('--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'ko', '--sub-format', 'vtt',
                  '-o', str(folder / '%(id)s.%(ext)s'), f'https://www.youtube.com/watch?v={vid}')
            vtt = next(iter(sorted(folder.glob(f'{vid}*.vtt'))), None)
            transcript = clean_vtt(vtt.read_text(encoding='utf-8', errors='replace')) if vtt else ''
            if transcript:
                (folder / f'{vid}.txt').write_text(transcript, encoding='utf-8')
            found.append({'id': vid, 'title': item.get('title', ''), 'duration': item.get('duration'),
                          'query': query, 'hasSubtitle': bool(transcript), 'transcriptLen': len(transcript)})
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description='현직자 공개 영상의 한국어 자막을 .tmp에 모은다.')
    parser.add_argument('--job', required=True, choices=[*QUERIES, 'pilot'])
    parser.add_argument('--per-query', type=int, default=3)
    parser.add_argument('--out', default=str(ROOT / '.tmp' / 'path-reality' / 'yt'))
    args = parser.parse_args()
    out = Path(args.out).resolve()
    if '.tmp' not in out.parts:
        print('--out은 .tmp 아래 폴더여야 해요(자막 원문은 저장소에 올리지 않아요).', file=sys.stderr)
        return 2
    jobs = PILOT if args.job == 'pilot' else [args.job]
    summary, budget = {}, {'searches': 0, 'videos': 0, 'start': time.time()}
    # 기다리는 도중에 끊겨도 번호표가 남지 않게 기다리기부터 try 안에 둔다(내려놓기는 내 줄과 번호표만 지운다).
    try:
        code = queue('기다리기', NAME, f'PATH 일터 현장 자막 {",".join(jobs)}')
        if code not in (0, -1):
            print(f'유튜브 차례를 잡지 못했어요(코드 {code}).', file=sys.stderr)
            return 1
        budget['start'] = time.time()
        for job in jobs:
            summary[job] = collect(job, args.per_query, out, budget)
    finally:
        queue('내려놓기', NAME)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'yt-summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({job: len(rows) for job, rows in summary.items()}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
