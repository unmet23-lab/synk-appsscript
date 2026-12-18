#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""수집 서버 감시 — 회사 주 노드의 systemd 타이머 synk-collect-watch.timer가 1분마다 부른다(2026-12-03, 설계 docs/수집서버_24시간_설계.md 6-9).

예비 노드의 수집 서버는 5분마다 「수집 상태」 문서를 회사 DB에 올린다(collectedStatus/server, 워크스페이스 collected.mjs).
이 감시는 그 문서 하나만 읽고, 사람이 봐야 할 때만 유호님 텔레그램으로 소리 없이 한 통을 보낸다. 수집 서버는 텔레그램 자격을 갖지 않는다.

- 회사 DB(company.sqlite)는 PULSE 알림(tools/pulse-request-alert/alert.py)과 같은 법으로 읽기만 한다. 앱 컨테이너가 돌고 -wal · -shm이
  이미 있을 때만 mode=ro · query_only로 열고, documents 표의 kind=collectedStatus · id=server 본문 하나만 읽는다.
- 바로 알림(같은 까닭은 풀릴 때까지 한 번, 풀리면 「다시 돎」 한 번):
  소식 끊김(문서가 30분 넘게 없거나 generatedAt이 30분 넘게 묵음), 줄이 멈춤(stopReason LOGIN_EXPIRED · BILLING · MODEL_UNAVAILABLE ·
  CONFIG_INVALID는 사람 손이 든다,
  QUOTA는 풀리는 시각이 있어 멈출 때 한 번만 알리고 풀린 소식은 보내지 않는다), 칸의 판 올리기가 3번 넘게 실패했거나 30분 넘게 밀림,
  문서 alerts에 새로 생긴 까닭 코드(다시 돎 소식 없음), 문서 꼴이 틀림(「못 읽음」 한 번), 회사 DB를 30분 넘게 못 읽음.
- 아침 09:00(KST) 한 통, 문제 있을 때만: 전날 09:00부터 그날 09:00까지 마감(deadlineAt)이 지났는데 끝나지 않았거나 실패 · 늦음 · 건너뜀인 회차,
  Gemini 태스크가 돌지 않은 회차, 판정을 기다리는 카드가 50장을 넘음. 그날 09:00 뒤에 만들어진 문서로 마감하고, 09:30까지 그런 문서가
  오지 않으면 가진 문서로 보내되 어느 소식까지 봤는지 적는다.
- 글에는 일 id · 시각 · 까닭 코드만 넣는다. 카드 내용 · 주소 · 계정 이름 · 문서 alerts의 detail은 넣지 않는다.
  id와 코드도 정해진 글자 꼴이 아니면 싣지 않는다. 장부에는 까닭의 열쇠 · 코드 · 시각만 남긴다.
- 보내지 못하면 장부에 적지 않고 다음 회차(1분 뒤)에 다시 보낸다. 한 회차의 새 알림과 다시 돎은 한 통으로 묶되, 텔레그램 한 통의
  한도(4,096자)를 넘으면 줄 단위로 나눠 보내고 보낸 통에 든 것만 장부에 적는다.

  python3 -I watch.py                 한 회차(타이머가 부른다)
  python3 -I watch.py --dry-run       보낼 글만 보인다(보내지 않고 장부 · 상태 폴더도 만들지 않는다)
  python3 -I watch.py --status        마지막 회차 요약(열쇠 · 시각 · 까닭 코드만)
  python3 -I watch.py --test          시험 한 줄을 보낸다(수집 상태 · 장부와 상관없음)
"""
import copy
import json
import os
import pathlib
import re
import sqlite3
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

try:
    import fcntl
except ImportError:  # 윈도우에서 시험만 돌릴 때 — 서버(리눅스)에는 늘 있다
    fcntl = None

CONTAINER = 'synk-company-company-1'
CONFIG = '/etc/synk-pulse-request-alert/telegram.env'  # PULSE 알림과 같은 봇 · 대화방(읽기만, 설계 6-9)
STATE_DIR = '/var/lib/synk-collect-watch'
TOKEN = re.compile(r'^\d{5,20}:[A-Za-z0-9_-]{30,80}$')
CHAT = re.compile(r'^-?\d{5,20}$')
SEND_TIMEOUT = 10
KST = timezone(timedelta(hours=9))
ZERO = timedelta(0)

STALE_AFTER = timedelta(minutes=30)       # generatedAt이 이보다 묵으면 소식 끊김
MISSING_AFTER = timedelta(minutes=30)     # 문서가 아예 없으면 감시가 처음 본 때부터 이만큼 뒤에 알린다(설치 직후 헛알림을 막는다)
DB_TROUBLE_AFTER = timedelta(minutes=30)  # 배포 때 앱이 몇 분 멈추는 것은 알리지 않는다
OUTBOX_FAILURES = 3
OUTBOX_WAIT = timedelta(minutes=30)
ALERT_FRESH = timedelta(hours=24)         # 문서 alerts는 지난 24시간 것만 새 까닭으로 본다
FUTURE_SLACK = timedelta(minutes=10)
DIGEST_HOUR = 9
DIGEST_WINDOW = timedelta(hours=24)
DIGEST_WAIT = timedelta(minutes=30)       # 아침 모음은 09:00 뒤에 만들어진 문서로 마감한다 — 09:30까지 오지 않으면 가진 문서로 보내고 그 사실을 적는다
PENDING_JUDGE_MAX = 50
MAX_BODY = 256 * 1024
MAX_LISTED = 8
TEXT_LIMIT = 4000                         # 텔레그램 한 통은 4,096자(UTF-16 단위)까지 — 묶은 글이 길면 줄 단위로 이보다 짧게 나눈다

LANES = ('gpt', 'grok', 'docs', 'muse')
LANE_NAMES = {'gpt': 'GPT', 'grok': '그록', 'docs': 'Gemini 문서 읽기', 'muse': 'Muse'}
SECTIONS = {'contest': '공모전과 지원사업', 'content': '콘텐츠 소재', 'info': '정보', 'benchmark': '벤치마킹',
            'design': '디자인 참고', 'opensource': '오픈소스와 도구', 'lecturer': '강사 모집'}
LANE_STATES = ('idle', 'running', 'stopped')
WHO = ('gpt', 'grok', 'gemini', 'muse')
RESULTS = ('ok', 'empty', 'failed', 'skipped', 'late', 'pending')
BAD_RESULTS = ('failed', 'late', 'skipped')
STOP = re.compile(r'^(LOGIN_EXPIRED|BILLING|QUOTA|MODEL_UNAVAILABLE|CONFIG_INVALID)(?![A-Za-z0-9])')
# 글에 싣는 id · 코드의 꼴 — 이 꼴이 아니면 싣지 않는다(주소 · 메일 · 띄어 쓴 글이 섞여 나가지 않게).
SAFE_ID = re.compile('^[0-9A-Za-z가-힣][0-9A-Za-z가-힣_.:-]{0,47}$')
SAFE_CODE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.:-]{0,47}$')
KEY = re.compile(r'^(db|doc|feed|lane:(gpt|grok|docs|muse):(LOGIN_EXPIRED|BILLING|QUOTA|MODEL_UNAVAILABLE|CONFIG_INVALID)|outbox:[a-z]{2,12}|alert:[A-Za-z0-9][A-Za-z0-9_.:-]{0,47})$')
CATEGORIES = ('db', 'doc', 'feed', 'lane', 'outbox', 'alert')

TEST_TEXT = '수집 서버 감시 시험이에요. 회사 서버에서 보냈고, 수집 상태와는 상관없어요.'


def utc_now():
    return datetime.now(timezone.utc)


def iso(moment):
    return moment.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def parse_time(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if moment.tzinfo is None:
            return None
        # UTC나 KST로 바꿀 수 없는 끝 시각(0001-01-01T00:00+09:00, 9999-12-31T23:00Z)도 틀린 시각이다 — 회차가 OverflowError로
        # 죽지 않고 「못 읽음」이 되게 여기서 거른다(글에는 KST로 싣는다, GPT collect-server-backend GE4)
        moment = moment.astimezone(timezone.utc)
        moment.astimezone(KST)
    except (ValueError, OverflowError):
        return None
    return moment


def kst_clock(moment):
    """→ 「12-03 10:30」(KST)."""
    return moment.astimezone(KST).strftime('%m-%d %H:%M')


def kst_time(moment):
    return moment.astimezone(KST).strftime('%H:%M')


def minutes(span):
    return max(0, int(span.total_seconds() // 60))


def safe_id(value):
    return value if isinstance(value, str) and SAFE_ID.match(value) else '(이름 꼴 다름)'


def safe_code(value):
    return value if isinstance(value, str) and SAFE_CODE.match(value) else 'CODE_UNREADABLE'


def stop_reason(text):
    # 수집 서버는 상태 문서에 화면용 바깥 코드(login-expired · quota-low · billing)를 싣고, 서버 안 기록은 LOGIN_EXPIRED 꼴이다.
    # 두 꼴을 같은 까닭으로 읽도록 대문자 · 밑줄로 맞춘 뒤 본다.
    found = STOP.match(text.strip().upper().replace('-', '_')) if isinstance(text, str) else None
    return found.group(1) if found else None


# ---- 설정 · 보내기(PULSE 알림과 같은 꼴, 보내기만 소리 없이) ----

def read_config(path=CONFIG):
    """TELEGRAM_BOT_TOKEN · TELEGRAM_CHAT_ID 두 줄. 틀리면 ValueError(코드만)."""
    values = {}
    try:
        with open(path, encoding='utf-8') as handle:
            for line in handle:
                line = line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    except FileNotFoundError:
        raise ValueError('CONFIG_MISSING') from None
    except OSError:
        raise ValueError('CONFIG_UNREADABLE') from None
    token, chat = values.get('TELEGRAM_BOT_TOKEN', ''), values.get('TELEGRAM_CHAT_ID', '')
    if not TOKEN.match(token):
        raise ValueError('CONFIG_TOKEN_INVALID')
    if not CHAT.match(chat):
        raise ValueError('CONFIG_CHAT_INVALID')
    return {'token': token, 'chat': chat}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # 열쇠가 든 주소를 다른 곳으로 넘기지 않는다
        return None


def send_telegram(config, text, opener=None):
    """→ (보냄, 코드). 소리 없이 보낸다. 코드에는 주소 · 열쇠를 넣지 않는다."""
    body = json.dumps({'chat_id': config['chat'], 'text': text, 'disable_notification': True,
                       'link_preview_options': {'is_disabled': True}}).encode('utf-8')
    request = urllib.request.Request(f'https://api.telegram.org/bot{config["token"]}/sendMessage', data=body,
                                     headers={'content-type': 'application/json'}, method='POST')
    open_url = opener or urllib.request.build_opener(_NoRedirect).open
    try:
        with open_url(request, timeout=SEND_TIMEOUT) as response:
            data = json.loads(response.read(65536).decode('utf-8', 'replace') or '{}')
    except urllib.error.HTTPError as error:
        code = f'HTTP_{int(error.code)}'
        error.close()
        return False, code
    except Exception as error:  # noqa: BLE001 — URLError · OSError · ValueError · IncompleteRead까지 모두 코드로
        return False, type(error).__name__.upper()[:40]
    return (True, 'OK') if isinstance(data, dict) and data.get('ok') is True else (False, 'TELEGRAM_NOT_OK')


def _safe(send, text):
    try:
        result = send(text)
    except Exception as error:  # noqa: BLE001 — 보내기가 던져도 회차를 끝까지 적는다
        return False, type(error).__name__.upper()[:40]
    if not (isinstance(result, tuple) and len(result) == 2):
        return False, 'SEND_RESULT_INVALID'
    return bool(result[0]), str(result[1])[:40]


def text_width(text):
    """텔레그램이 세는 글자 수(UTF-16 단위)."""
    return len(text.encode('utf-16-le')) // 2


def batches(items, limit=TEXT_LIMIT):
    """[(종류, 열쇠, 줄)] → 한 통에 들어갈 만큼씩 줄 단위로 나눈 묶음들. 줄은 자르지 않는다
    (id · 코드가 48자 꼴이라 한 줄은 한도보다 훨씬 짧다, GPT collect-server-backend GE3)."""
    groups, size = [], 0
    for item in items:
        need = text_width(item[2]) + 1  # 줄바꿈 하나
        if not groups or size + need > limit:
            groups.append([])
            size = 0
        groups[-1].append(item)
        size += need
    return groups


# ---- 읽기 ----

def open_db(db, connect, exists):
    """앱이 열어 둔 DB만 읽기 전용으로 연다. → (연결, None) 또는 (None, 코드)"""
    if not all(exists(db + side) for side in ('', '-wal', '-shm')):
        return None, 'DB_NOT_OPEN_BY_APP'
    try:
        return connect(pathlib.Path(db).as_uri() + '?mode=ro', uri=True, timeout=5), None
    except sqlite3.Error:
        return None, 'DB_OPEN_FAILED'


def read_status(run=subprocess.run, connect=sqlite3.connect, exists=os.path.isfile):
    """→ {'ok': True, 'body': 글 또는 None(문서 없음)} 또는 {'ok': False, 'code': …}. 다른 표 · 문서는 읽지 않는다."""
    try:
        inspected = run(['docker', 'inspect', CONTAINER], capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return {'ok': False, 'code': 'DOCKER_INSPECT_FAILED'}
    try:
        info = json.loads(inspected.stdout or '[]')
    except ValueError:
        return {'ok': False, 'code': 'DOCKER_INSPECT_INVALID'}
    app = info[0] if isinstance(info, list) and info and isinstance(info[0], dict) else None
    if not app or (app.get('State') or {}).get('Running') is not True:
        return {'ok': False, 'code': 'APP_NOT_RUNNING'}
    mount = next((m.get('Source') for m in app.get('Mounts') or [] if isinstance(m, dict) and m.get('Destination') == '/data'), None)
    if not isinstance(mount, str) or not os.path.isabs(mount):
        return {'ok': False, 'code': 'DATA_MOUNT_MISSING'}
    connection, code = open_db(os.path.join(mount, 'company.sqlite'), connect, exists)
    if code:
        return {'ok': False, 'code': code}
    try:
        connection.execute('PRAGMA query_only=ON')
        found = connection.execute("SELECT body FROM documents WHERE kind='collectedStatus' AND id='server'").fetchone()
    except sqlite3.Error:
        return {'ok': False, 'code': 'DB_READ_FAILED'}
    finally:
        connection.close()
    return {'ok': True, 'body': found[0] if found else None}


class Shape(ValueError):
    pass


def _need(ok):
    if not ok:
        raise Shape('STATUS_SHAPE')


def _time(value, nullable=False):
    if value is None and nullable:
        return None
    moment = parse_time(value)
    _need(moment is not None)
    return moment


def _count(value):
    _need(isinstance(value, int) and not isinstance(value, bool) and value >= 0)
    return value


def _text(value, limit, nullable=False):
    if value is None and nullable:
        return None
    _need(isinstance(value, str) and 0 < len(value) <= limit)
    return value


def _has(value, keys):
    _need(isinstance(value, dict) and all(key in value for key in keys))
    return value


def check_doc(raw):
    """워크스페이스가 받은 꼴(collectedStatusDoc)에 받은 때(receivedAt)를 더한 것. 알아야 할 칸이 빠졌거나 꼴이 틀리면 Shape.
    모르는 칸이 더 있는 것은 괜찮다(워크스페이스가 칸을 더해도 감시가 멈추지 않게)."""
    _has(raw, ('version', 'generatedAt', 'lanes', 'jobs', 'quotas', 'screen', 'outbox', 'alerts'))
    _need(raw['version'] == 1)
    doc = {'generatedAt': _time(raw['generatedAt']), 'lanes': {}, 'jobs': [], 'outbox': {}, 'alerts': []}
    _need(isinstance(raw['lanes'], dict) and set(raw['lanes']) <= set(LANES))
    for name, lane in raw['lanes'].items():
        _has(lane, ('state', 'job', 'since', 'stopReason'))
        _need(lane['state'] in LANE_STATES)
        doc['lanes'][name] = {'state': lane['state'], 'job': _text(lane['job'], 200, True), 'since': _time(lane['since'], True),
                              'stopReason': _text(lane['stopReason'], 200, True)}
    _need(isinstance(raw['jobs'], list) and len(raw['jobs']) <= 200)
    for job in raw['jobs']:
        _has(job, ('id', 'section', 'who', 'scheduledAt', 'deadlineAt', 'startedAt', 'finishedAt', 'result', 'newCards', 'code'))
        # section이 배열 · 객체면 사전 찾기가 TypeError로 회차를 죽이니 글자인지 먼저 본다(GPT collect-server-backend GC6)
        _need(isinstance(job['section'], str) and job['section'] in SECTIONS and job['who'] in WHO and job['result'] in RESULTS)
        doc['jobs'].append({'id': _text(job['id'], 200), 'section': job['section'], 'who': job['who'],
                            'scheduledAt': _time(job['scheduledAt']), 'deadlineAt': _time(job['deadlineAt']),
                            'startedAt': _time(job['startedAt'], True), 'finishedAt': _time(job['finishedAt'], True),
                            'result': job['result'], 'newCards': _count(job['newCards']), 'code': _text(job['code'], 200, True)})
    _need(isinstance(raw['quotas'], dict))
    screen = _has(raw['screen'], ('pendingJudge', 'lastRunAt'))
    doc['screen'] = {'pendingJudge': _count(screen['pendingJudge']), 'lastRunAt': _time(screen['lastRunAt'], True)}
    _need(isinstance(raw['outbox'], dict) and set(raw['outbox']) <= set(SECTIONS))
    for section, box in raw['outbox'].items():
        _has(box, ('pendingSince', 'lastOkAt', 'failures'))
        doc['outbox'][section] = {'pendingSince': _time(box['pendingSince'], True), 'lastOkAt': _time(box['lastOkAt'], True),
                                  'failures': _count(box['failures'])}
    _need(isinstance(raw['alerts'], list) and len(raw['alerts']) <= 200)
    for alert in raw['alerts']:
        _has(alert, ('code', 'at', 'detail'))
        _need(isinstance(alert['detail'], str))  # detail은 읽지도 싣지도 않는다 — 꼴만 본다
        doc['alerts'].append({'code': _text(alert['code'], 200), 'at': _time(alert['at'])})
    return doc


def parse_status(body):
    """→ (문서, None) 또는 (None, 코드). 문서가 없으면 STATUS_MISSING."""
    if body is None:
        return None, 'STATUS_MISSING'
    if not isinstance(body, str) or len(body.encode('utf-8', 'surrogatepass')) > MAX_BODY:
        return None, 'STATUS_TOO_LARGE'
    try:
        raw = json.loads(body)
    except ValueError:
        return None, 'STATUS_JSON'
    try:
        return check_doc(raw), None
    except Shape:
        return None, 'STATUS_SHAPE'


# ---- 까닭 찾기 ----

def cause(cat, code, delay=ZERO, recover=True, **more):
    return {'cat': cat, 'code': code, 'delay': delay, 'recover': recover, **more}


def stamp(alert):
    """문서 알림 하나를 장부에 적는 꼴(코드와 시각)."""
    return f'{safe_code(alert["code"])} {iso(alert["at"])}'


def same_stop(alert, info):
    """문서 알림이 이 줄 멈춤과 같은 것인가. 수집 서버는 줄을 멈출 때 그 줄의 since를 at으로 단 알림도 싣는다. 같은 까닭 코드라도
    때가 다르면 다른 줄의 장애라 따로 알린다(GPT collect-server-backend GC3). since가 없는 멈춤만 코드로 견준다."""
    return info['cat'] == 'lane' and info['code'] == stop_reason(safe_code(alert['code'])) and info['since'] in (None, alert['at'])


def doc_conditions(doc, now, told=()):
    """읽힌 문서에서 바로 알릴 까닭 → {열쇠: 까닭}. told는 줄 멈춤으로 이미 알린 문서 알림(stamp 꼴)이다."""
    out = {}
    if now - doc['generatedAt'] > STALE_AFTER:
        out['feed'] = cause('feed', 'STATUS_STALE', last=doc['generatedAt'])
    for name in LANES:
        lane = doc['lanes'].get(name)
        reason = stop_reason(lane['stopReason']) if lane and lane['state'] == 'stopped' else None
        if reason:
            # QUOTA는 풀리는 시각이 있어 멈출 때 한 번만 알린다(풀린 소식은 보내지 않는다).
            out[f'lane:{name}:{reason}'] = cause('lane', reason, recover=reason != 'QUOTA', lane=name, since=lane['since'])
    for section, box in doc['outbox'].items():
        waited = box['pendingSince'] is not None and now - box['pendingSince'] > OUTBOX_WAIT
        if box['failures'] >= OUTBOX_FAILURES or waited:
            out['outbox:' + section] = cause('outbox', 'OUTBOX_FAILING' if box['failures'] >= OUTBOX_FAILURES else 'OUTBOX_WAITING',
                                             section=section, failures=box['failures'], pending=box['pendingSince'])
    for alert in doc['alerts']:
        if now - alert['at'] > ALERT_FRESH or alert['at'] > now + FUTURE_SLACK:
            continue
        if stamp(alert) in told or any(same_stop(alert, info) for info in out.values()):
            continue  # 줄 멈춤으로 이미 알렸거나 지금 알리는 까닭이다
        code = safe_code(alert['code'])
        key = 'alert:' + code
        if key not in out or alert['at'] > out[key]['at']:
            out[key] = cause('alert', code, recover=False, at=alert['at'])
    return out


def alert_line(key, info, entry, now):
    code = info['code']
    if key == 'db':
        since = parse_time(entry['since']) or now
        return f'수집 감시가 회사 DB에서 수집 상태를 {minutes(now - since)}분째 읽지 못해요(까닭 {safe_code(code)}).'
    if key == 'doc':
        return f'수집 상태 문서를 읽지 못했어요(까닭 {safe_code(code)}). 다시 읽힐 때까지 수집 서버의 다른 알림은 판단하지 못해요.'
    if key == 'feed' and code == 'STATUS_MISSING':
        since = parse_time(entry['since']) or now
        return f'수집 서버 소식이 {minutes(now - since)}분째 없어요(까닭 STATUS_MISSING).'
    if key == 'feed':
        return f'수집 서버 소식이 {minutes(now - info["last"])}분째 끊겼어요. 마지막 소식은 {kst_clock(info["last"])}이에요(까닭 STATUS_STALE).'
    if info['cat'] == 'lane':
        lane = LANE_NAMES[info['lane']]
        when = f'{kst_clock(info["since"])}부터, ' if info.get('since') else ''
        if code == 'LOGIN_EXPIRED':
            return f'수집 서버 {lane} 줄이 로그인이 풀려 멈췄어요({when}까닭 LOGIN_EXPIRED). 서버에서 다시 로그인해 주세요.'
        if code == 'BILLING':
            return f'수집 서버 {lane} 줄이 한도나 결제 오류로 멈췄어요({when}까닭 BILLING). 계정의 결제 상태를 봐 주세요.'
        if code == 'MODEL_UNAVAILABLE':
            return f'수집 서버 {lane} 줄이 이 계정으로 쓸 수 없는 모델이라 멈췄어요({when}까닭 MODEL_UNAVAILABLE). 서버 설정에서 쓸 모델을 바꿔 주세요.'
        if code == 'CONFIG_INVALID':
            return f'수집 서버 {lane} 줄이 설정이 맞지 않아 멈췄어요({when}까닭 CONFIG_INVALID). 설치 도구로 설정을 고쳐 다시 올려 주세요.'
        return f'수집 서버 {lane} 줄이 몫을 다 써서 쉬어요({when}까닭 QUOTA). 몫이 풀리면 저절로 다시 돌아요.'
    if info['cat'] == 'outbox':
        label = SECTIONS.get(info['section'], '?')
        wait = f', {kst_clock(info["pending"])}부터 밀림' if info.get('pending') else ''
        return f'수집 서버가 워크스페이스 {label} 칸에 판을 올리지 못하고 있어요(실패 {info["failures"]}번{wait}, 까닭 {code}).'
    return f'수집 서버가 알린 까닭 {code}({kst_clock(info["at"])}).'


def recovery_line(key):
    if key == 'db':
        return '수집 감시가 회사 DB에서 수집 상태를 다시 읽어요.'
    if key == 'doc':
        return '수집 상태 문서를 다시 읽어요.'
    if key == 'feed':
        return '수집 서버 소식이 다시 와요.'
    kind, name = key.split(':')[:2]
    if kind == 'lane':
        return f'수집 서버 {LANE_NAMES.get(name, "?")} 줄이 다시 돌아요.'
    return f'수집 서버가 워크스페이스 {SECTIONS.get(name, "?")} 칸에 판을 다시 올려요.'


# ---- 아침 모음 ----

def digest_end(now):
    """그날 아침 모음이 덮는 끝 — 그날 09:00(KST). 늦게 보내거나 다시 보내도 범위가 밀리지 않게 시각이 아니라 날로 정한다(GPT collect-server-backend GC5)."""
    return now.astimezone(KST).replace(hour=DIGEST_HOUR, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def digest_text(doc, now):
    """그날 09:00(KST)까지 24시간의 문제 회차와 판정 대기. 문제가 없으면 None.
    마감을 조금 넘겼어도 문서를 볼 때 이미 잘 끝난 회차는 문제가 아니다 — 결과가 제자리에 있어 알릴 일이 없다.
    09:00 뒤 문서를 끝내 받지 못해 그 전 문서로 보낼 때는 어느 소식까지 봤는지 첫 줄에 적고(문제가 없어도 보낸다),
    그 문서가 만들어진 뒤에 마감된 회차는 그 문서가 모르니 판단하지 않는다(GPT collect-server-backend GE1)."""
    end = digest_end(now)
    start = end - DIGEST_WINDOW
    seen = min(end, doc['generatedAt'])
    missed, gemini = [], []
    for job in sorted(doc['jobs'], key=lambda job: job['scheduledAt']):
        if not (start < job['deadlineAt'] <= seen):
            continue
        if job['finishedAt'] is not None and job['result'] not in BAD_RESULTS:
            continue
        if job['who'] == 'gemini' and (job['startedAt'] is None or job['result'] == 'skipped'):
            gemini.append((job, 'NOT_RUN'))
        elif job['finishedAt'] is None:
            missed.append((job, 'NOT_FINISHED'))
        else:
            missed.append((job, job['result'].upper()))
    lines = []

    def listed(title, rows):
        shown = [f'{safe_id(job["id"])} {kst_clock(job["scheduledAt"])} {safe_code(job["code"]) if job["code"] else fallback}'
                 for job, fallback in rows[:MAX_LISTED]]
        rest = f', 그 밖 {len(rows) - MAX_LISTED}개' if len(rows) > MAX_LISTED else ''
        lines.append(f'{title} {len(rows)}개: ' + ', '.join(shown) + rest)
    if seen < end:
        lines.append(f'09:00 뒤 수집 상태 소식이 오지 않아 {kst_clock(seen)} 소식까지만 봤어요.')
    if missed:
        listed('마감을 넘기거나 실패한 회차', missed)
    if gemini:
        listed('Gemini 태스크가 돌지 않은 회차', gemini)
    if doc['screen']['pendingJudge'] > PENDING_JUDGE_MAX:
        lines.append(f'판정을 기다리는 카드가 {doc["screen"]["pendingJudge"]}장 쌓였어요.')
    if not lines:
        return None
    day = end.astimezone(KST)
    return f'수집 서버 아침 점검({day.month}월 {day.day}일)\n' + '\n'.join(lines)


def kst_day(now):
    return now.astimezone(KST).date().isoformat()


# ---- 장부 ----

def empty_state():
    return {'version': 1, 'active': {}, 'toldAlerts': [], 'lastDigestDay': None, 'reopen': None, 'lastFailure': None}


def normalize(state):
    base = empty_state()
    if not isinstance(state, dict):
        return base
    active = state.get('active') if isinstance(state.get('active'), dict) else {}
    for key, entry in active.items():
        # cat은 열쇠의 앞머리와 같아야 한다 — feed 열쇠에 cat이 lane이면 회차가 줄 이름을 찾다 죽고 장부가 그대로라 매번 죽는다(5회차 GM5)
        if isinstance(key, str) and KEY.match(key) and isinstance(entry, dict) and parse_time(entry.get('since')) \
                and entry.get('cat') == key.split(':')[0]:
            base['active'][key] = {'since': entry['since'], 'notified': entry.get('notified') if parse_time(entry.get('notified')) else None,
                                   'code': safe_code(entry.get('code')), 'cat': entry['cat'], 'recover': entry.get('recover') is True}
    told = state.get('toldAlerts')
    base['toldAlerts'] = [item for item in told if isinstance(item, str)] if isinstance(told, list) else []
    day = state.get('lastDigestDay')
    base['lastDigestDay'] = day if isinstance(day, str) and re.match(r'^\d{4}-\d{2}-\d{2}$', day) else None
    base['reopen'] = state.get('reopen') if parse_time(state.get('reopen')) else None
    base['lastFailure'] = state.get('lastFailure') if isinstance(state.get('lastFailure'), dict) else None
    return base


def opened_state(now):
    """장부가 없거나 깨졌을 때. 켠 때(reopen)보다 앞선 alerts는 첫 문서에서 알린 것으로 적고(옛 까닭을 한꺼번에 보내지 않게),
    09시가 지났으면 오늘 아침 모음도 건너뛴다(설치한 날 낮에 모음이 가지 않게)."""
    state = empty_state()
    state['reopen'] = iso(now)
    if now.astimezone(KST).hour >= DIGEST_HOUR:
        state['lastDigestDay'] = kst_day(now)
    return state


def tick(state, read, now, send):
    """한 회차. send(text) → (보냄, 코드). → (새 장부, 요약)"""
    state = normalize(state)
    summary = {'checkedAt': iso(now), 'read': 'ok', 'sent': [], 'recovered': [], 'failed': None, 'digest': None}
    current, evaluated, doc = {}, {'db'}, None
    if not read.get('ok'):
        summary['read'] = safe_code(read.get('code') or 'UNKNOWN')
        current['db'] = cause('db', summary['read'], delay=DB_TROUBLE_AFTER)
    else:
        doc, code = parse_status(read.get('body'))
        if code == 'STATUS_MISSING':
            summary['read'] = code
            evaluated.add('feed')
            current['feed'] = cause('feed', code, delay=MISSING_AFTER)
        elif code:
            summary['read'] = code
            evaluated.add('doc')
            current['doc'] = cause('doc', code)
        else:
            evaluated.update(CATEGORIES)
            current.update(doc_conditions(doc, now, state['toldAlerts']))
    active, alerts, recoveries = state['active'], [], []
    reopened = parse_time(state['reopen'])
    quiet_open = reopened is not None and 'alert' in evaluated
    for key, info in current.items():
        entry = active.get(key)
        if entry is None:
            entry = active[key] = {'since': iso(now), 'notified': None, 'code': info['code'], 'cat': info['cat'], 'recover': info['recover']}
            if quiet_open and info['cat'] == 'alert' and info['at'] <= reopened:
                # 감시를 켜기 전부터 문서에 있던 까닭만 보내지 않는다 — 켠 뒤에 생긴 까닭은 첫 문서에 실려 와도 보낸다(GPT collect-server-backend GC4)
                entry['notified'] = iso(now)
        entry['code'], entry['recover'] = info['code'], info['recover']
        if not entry['notified'] and now - (parse_time(entry['since']) or now) >= info['delay']:
            alerts.append((key, alert_line(key, info, entry, now)))
    if quiet_open:
        state['reopen'] = None
    for key, entry in list(active.items()):
        if key in current or entry['cat'] not in evaluated:
            continue  # 지금 그대로이거나, 이번에 판단할 수 없는 까닭(DB · 문서를 못 읽음)은 그대로 둔다
        if entry['cat'] == 'lane':
            name = key.split(':')[1]
            lane = doc['lanes'].get(name)
            if lane is None or lane['state'] == 'stopped':
                # 줄이 멈춘 채 까닭만 바뀌었거나(새 까닭은 따로 알린다) 문서에 그 줄이 없다 — 멈춤에서 벗어난 것을 본 게 아니니
                # 「다시 돌아요」를 보내지 않는다(GPT collect-server-backend GE2). 옛 까닭의 장부 줄은 여기서 지우지 않고,
                # 새 까닭의 알림이 나간 것을 확인한 뒤에 지운다(아래, 3회차 GC2)
                continue
        if entry['notified'] and entry['recover']:
            recoveries.append((key, recovery_line(key)))
        else:
            del active[key]
    # 한 통으로 묶되 텔레그램 한도를 넘으면 줄 단위로 나눠 보내고, 보낸 통에 든 것만 장부에 적는다. 한 통이 실패하면 남은 통은
    # 이번에 보내지 않는다(다음 회차에 그것만 다시 보낸다, GPT collect-server-backend GE3)
    for group in batches([('alert', key, text) for key, text in alerts] + [('recover', key, text) for key, text in recoveries]):
        ok, code = _safe(send, '\n'.join(text for _, _, text in group))
        if not ok:
            summary['failed'] = code
            state['lastFailure'] = {'code': code, 'at': iso(now)}
            break
        for kind, key, _ in group:
            if kind == 'alert':
                active[key]['notified'] = iso(now)
                summary['sent'].append(key)
            else:
                del active[key]
                summary['recovered'].append(key)
        state['lastFailure'] = None
    # 줄이 멈춘 채 까닭만 바뀌었으면 새 까닭의 알림이 나간 것을 확인한 뒤에야 옛 까닭의 장부 줄을 지운다(GPT collect-server-backend 3회차 GC2).
    # 새 알림이 나가지 못한 채 줄이 다시 돌면 옛 줄이 남아 있어 「다시 돌아요」가 간다. 문서를 못 읽은 회차에는 current에 줄 까닭이 없어 지우지 않는다
    told = {key.split(':')[1] for key in current if key.startswith('lane:') and active[key]['notified']}
    for key in [key for key in active if key.startswith('lane:') and key not in current and key.split(':')[1] in told]:
        del active[key]
    if doc is not None:
        # 줄 멈춤을 알렸으면 코드와 시각이 같은 문서 알림도 보낸 것으로 적는다 — 수집 서버는 줄이 다시 돈 뒤에도 그 알림을 문서에 남기므로,
        # 적어 두지 않으면 같은 멈춤이 새 알림으로 또 간다(5회차 GM4). 문서에서 빠진 알림은 여기서 함께 지운다
        state['toldAlerts'] = sorted({stamp(alert) for alert in doc['alerts'] if stamp(alert) in state['toldAlerts']
                                      or any(same_stop(alert, info) for info in current.values() if info.get('lane') in told)})
    end = digest_end(now)
    if doc is not None and not summary['failed'] and now >= end and state['lastDigestDay'] != kst_day(now):
        if doc['generatedAt'] < end and now < end + DIGEST_WAIT:
            # 09:00 전 문서는 그 뒤에 마감된 회차의 끝을 아직 모른다 — 09:00 뒤에 만들어진 문서를 기다려 마감한다(GPT collect-server-backend GE1)
            summary['digest'] = 'waiting'
        else:
            text = digest_text(doc, now)
            if text is None:
                state['lastDigestDay'], summary['digest'] = kst_day(now), 'quiet'
            else:
                ok, code = _safe(send, text)
                if ok:
                    state['lastDigestDay'], summary['digest'] = kst_day(now), 'sent'
                else:
                    summary['failed'], summary['digest'] = code, 'failed'
                    state['lastFailure'] = {'code': code, 'at': iso(now)}
    return state, summary


def load_state(directory=STATE_DIR):
    """→ 장부 dict, 없으면 None, 읽을 수 없거나 꼴이 틀리면 'BROKEN'."""
    try:
        with open(os.path.join(directory, 'state.json'), encoding='utf-8') as handle:
            loaded = json.load(handle)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        return 'BROKEN'
    if not isinstance(loaded, dict) or loaded.get('version') != 1 or not isinstance(loaded.get('active'), dict):
        return 'BROKEN'
    return loaded


def write_json(path, value):
    directory = os.path.dirname(path)
    fd, temp = tempfile.mkstemp(prefix='.tmp-', dir=directory)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as handle:
            json.dump(value, handle, ensure_ascii=False, indent=1, sort_keys=True)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temp, 0o600)
        os.replace(temp, path)
    except BaseException:
        try:
            os.unlink(temp)
        except OSError:
            pass
        raise


def latest_of(state, summary):
    return {**summary, 'active': {key: {k: entry[k] for k in ('since', 'notified', 'code')} for key, entry in sorted(state['active'].items())},
            'lastDigestDay': state['lastDigestDay'], 'lastFailure': state['lastFailure']}


def emit(event, **fields):
    print(json.dumps({'event': event, **fields}, ensure_ascii=False, sort_keys=True), flush=True)


def main(argv, *, state_dir=STATE_DIR, config_path=CONFIG, reader=read_status, sender=send_telegram, clock=utc_now):
    mode = argv[0] if argv else ''
    if len(argv) > 1 or mode not in ('', '--dry-run', '--status', '--test'):
        emit('SYNK_COLLECT_WATCH_USAGE')
        return 2
    if mode == '--status':
        try:
            with open(os.path.join(state_dir, 'latest.json'), encoding='utf-8') as handle:
                emit('SYNK_COLLECT_WATCH_STATUS', state='ok', latest=json.load(handle))
        except (OSError, ValueError):
            emit('SYNK_COLLECT_WATCH_STATUS', state='none')
        return 0
    if mode == '--dry-run':
        # 읽기만 — 보내지 않고 잠금 · 장부 폴더를 만들지 않는다. 보낼 글을 그대로 보인다(id · 시각 · 코드만 든다).
        now, loaded = clock(), load_state(state_dir)
        texts = []
        start = copy.deepcopy(loaded) if isinstance(loaded, dict) else opened_state(now)
        _, summary = tick(start, reader(), now, lambda text: (texts.append(text), (True, 'DRY_RUN'))[1])
        emit('SYNK_COLLECT_WATCH_DRY_RUN', state='ok' if isinstance(loaded, dict) else (loaded or 'none'), read=summary['read'],
             wouldSend=texts, digest=summary['digest'])
        return 0
    os.makedirs(state_dir, mode=0o700, exist_ok=True)
    with open(os.path.join(state_dir, 'lock'), 'a') as lock:
        try:
            if fcntl:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            emit('SYNK_COLLECT_WATCH_BUSY')
            return 0
        try:
            config = read_config(config_path)
        except ValueError as error:
            emit('SYNK_COLLECT_WATCH_CONFIG', code=str(error))
            return 1
        send = lambda text: sender(config, text)  # noqa: E731
        if mode == '--test':
            ok, code = _safe(send, TEST_TEXT)
            emit('SYNK_COLLECT_WATCH_TEST', ok=ok, code=code)
            return 0 if ok else 1
        now = clock()
        loaded = load_state(state_dir)
        if loaded is None or loaded == 'BROKEN':
            emit('SYNK_COLLECT_WATCH_STATE_REOPENING', was=loaded or 'none')
            loaded = opened_state(now)
        state, summary = tick(loaded, reader(), now, send)
        write_json(os.path.join(state_dir, 'state.json'), state)
        write_json(os.path.join(state_dir, 'latest.json'), latest_of(state, summary))
        if summary['sent'] or summary['recovered'] or summary['failed'] or summary['digest'] == 'sent' or summary['read'] != 'ok':
            emit('SYNK_COLLECT_WATCH', **{k: summary[k] for k in ('read', 'sent', 'recovered', 'failed', 'digest')})
        return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
