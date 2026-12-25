"""Four-store backup health, schedule checks and durable Windows notifications."""
import argparse
import ctypes
import datetime as dt
import functools
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

TOOLS = Path(__file__).resolve().parent
DEFAULT_ROOT = TOOLS.parent.parent / 'SYNK_원본창고'
BAD = {'failed', 'partial_failure', 'attention', 'blocked', 'unknown', 'missed', 'interrupted', 'unconfigured'}
GOOD = {'healthy', 'success'}
LABELS = {'onedrive': 'OneDrive 문서·소스', 'github': 'GitHub 커밋',
          'server': '20TB 서버·DB', 'media': '20TB 미디어 원본', 'archive': '5TB 기존 원본',
          'workspace': '20TB 업무 문서·첨부·조사 상태', 'space': '공간 지킴이(C: 여유)',
          'capacity': '드라이브 용량', 'vault': '금고 두 번째 사본(5TB)',
          'workmethod': '작업 방식 꾸러미(GitHub 비공개 · 두 드라이브)', 'restorebundle': '복원 묶음(비공개 문서 · 장부 · 기록 · 대화)',
          'frozen': '20TB 얼린 보관 묶음', 'b2copy': '구글 밖 사본(업무 백업 앱)',
          'serverdisk': '회사 서버 한 시간 사본'}
STATUS_LABELS = {'healthy': '정상', 'pending': '동기화 대기', 'running': '실행 중', 'paused': '의도적 중지',
                 'attention': '확인 필요', 'failed': '실패', 'missed': '최신 백업 지연', 'interrupted': '실행 중단',
                 'partial_failure': '일부 실패', 'unknown': '상태 확인 불가', 'blocked': '준비 미완료',
                 'not_ready': '준비 전'}
# The space guard (../SYNK_원본창고/공간지킴이.py, 10-19) is not a backup store but a 30-minute task that keeps
# 300GB free on C:. It is checked here, not in backup-health-config.json, which the installer rewrites whole.
SPACE_GUARD = {'id': 'space', 'taskName': 'SYNK 공간 지킴이', 'receipt': '상태/공간지킴이/latest.json',
               'ledger': '상태/공간지킴이/내려놓은목록.jsonl', 'maxStaleHours': 2, 'maxRunHours': 2}
# The ledger is also copied to OneDrive (10MiB limit in 이어하기꾸러미.js). Once over it, the copied file turns into
# previously-backed-source-now-protected and every OneDrive run fails, so warn while it can still be split.
# The guard continues the ledger in 내려놓은목록-002.jsonl, -003… at 4MiB; a part reaching this size means that stopped.
SPACE_LEDGER_WARN_BYTES = 8 * 1024 * 1024
# The retention step (../SYNK_원본창고/보존규칙.py, 10-21) ends the daily backup: it measures both Drive accounts and the company
# GCS bucket, and fills the vault — the second copy of what cannot be made again — in unmet23 through Google Drive for desktop
# (G:), where the servers' clasp keys can neither read nor delete. Both have no task of their own, so they are checked here like
# the space guard. Capacity warns at half of an account (the owner's 10-21 rule: look at more space only past 50%).
CAPACITY = {'id': 'capacity', 'receipt': '상태/용량/latest.json', 'upcoming': '상태/보존규칙/다가오는것.json',
            'attentionRatio': 0.5, 'failedRatio': 0.8, 'maxStaleHours': 72}
VAULT = {'id': 'vault', 'receipt': '상태/금고/latest.json', 'maxStaleHours': 72}
# 회사 서버 직접 백업에 인물 분류 두 파일을 깔기 전(2026-11-16 04:07 KST)에 생긴, 분류 줄 없는 회사 영수증 넷이다. 회사 판 61 무장
# (2026-11-10 23:12Z) 뒤의 11-12 ~ 11-15 07:10 KST 실행이다. 서버는 이미 고쳤으니 사람이 더 고칠 것이 없다. 그런데 그중 46주 금고 판(34d9a12e)이
# 금고 판으로 사는 90일 동안(2027-02-13 무렵까지) 보존규칙.py가 그 판을 닫힌 쪽으로 잡는다. 금고 칸은 이 넷으로 모두 설명되는 몫만 알림 없이
# 메모로 남긴다. 다른 영수증, 다른 까닭, 복사 문제는 전처럼 알린다(결정 표 2026-11-16, 현장 노트 #vault-unclassified-company-runs).
VAULT_KNOWN_UNCLASSIFIED = frozenset({
    'receipt-3899d06c-bf11-4a3a-953b-71ddd766da26.json',
    'receipt-299c2f91-05b4-47db-9346-b0d5bd31272a.json',
    'receipt-2e8a999f-7147-4009-95dc-171aa47db8be.json',
    'receipt-34d9a12e-eac2-4fcd-a6cd-bff569f464b3.json',
})
# The frozen archive groups (창고.frozen_groups: 옛 릴리스 · 다운로드 · 공모전 · town …) were uploaded once and most local copies
# deleted, so their Drive file is often the only copy; the daily media run does not look at them. On 11-07 a hand deletion trashed
# 160 of them and it showed only by chance (11-10). 원본백업.py re-verifies them weekly, and daily while the last result is not a
# success, with `창고.py verify-frozen`. Drive empties its trash after 30 days, so a check older than 8 awake days is a problem too.
# No task of its own: checked here like capacity and vault, so the installer cannot drop it.
FROZEN = {'id': 'frozen', 'receipt': '상태/얼린대조/latest.json', 'maxAgeHours': 192, 'maxRunHours': 3,
          'scope': '로컬을 지운 얼린 보관 묶음(옛 릴리스 · 다운로드 · 공모전 · town 등)의 Drive 사본을 주 1회 다시 대조(휴지통 30일 안에 잡는다).'}
# The work-backup app (experiences/solo-backup-rust) keeps this PC's work outside Google, hourly while the PC is awake. When a store
# refuses it, the app itself speaks up only after three days, so a day without a new copy is reported here (12-24). Only the times
# and results in the app's settings file are read: asking the store would need another key, and the two daily key audits compare
# that list. No task or installer entry of its own, like capacity and vault. Remove this item together with that backup.
B2COPY = {'id': 'b2copy', 'settings': Path(os.environ.get('APPDATA') or Path.home() / 'AppData' / 'Roaming') / 'SynkWorkBackup' /
          'cloud-vault' / 'settings.json', 'receipt': '%APPDATA%/SynkWorkBackup/cloud-vault/settings.json',
          'maxAgeHours': 24, 'maxPartialHours': 72,
          'scope': '이 노트북 작업 폴더의 구글 밖 사본(업무 백업 앱). 앱 설정 파일의 날짜와 결과만 읽고 저장소에는 묻지 않는다.'}
# Google copies both disks of the company server at seven minutes past every hour and keeps each copy for a day. They are the first
# way back after an accident (a server was started whole from them on 12-25: CLOUD-DATA-MIGRATION.md #hourly-disk-copy-1224), yet
# nothing told when they stopped. The copies leave no file on this PC, so Google is asked for the list. A question without an answer
# is not a stopped copy; only a day of them, awake, is reported. After the server is rebuilt on new disks, change the names here.
SERVERDISK = {'id': 'serverdisk', 'project': 'synk-bake-unmet27', 'receipt': '상태/회사서버사본/latest.json',
              'disks': {'synk-company-boot-balanced': '부팅 디스크', 'synk-company-data-ha': '자료 디스크'},
              'maxAgeHours': 3, 'maxUnreadHours': 24,
              'scope': '구글이 한 시간마다 찍는 회사 서버 두 디스크의 사본. 끝난 사본의 시각만 묻고 내용은 열지 않는다.'}
# Only the list leaves the node process; the access token stays inside it.
SNAPSHOT_QUERY = '''
const { 벌텍스토큰 } = require(process.argv[1]), project = process.argv[2];
(async () => {
  const headers = { authorization: 'Bearer ' + await 벌텍스토큰(), 'x-goog-user-project': project };
  const answer = await fetch(`https://compute.googleapis.com/compute/v1/projects/${project}/global/snapshots`
    + '?orderBy=creationTimestamp%20desc&maxResults=100&fields=items(status,creationTimestamp,sourceDisk)',
    { headers, signal: AbortSignal.timeout(20000) });
  if (!answer.ok) throw new Error('HTTP');
  process.stdout.write(JSON.stringify((await answer.json()).items || []));
})().catch(() => { process.exitCode = 1; });
'''
# A suspended PC runs no backup, yet a running receipt's heartbeat and run ages are wall-clock times (10-20: five
# sleeps, 46 minutes the longest). Each resume from sleep or hibernation sets the clock again from the hardware clock and
# logs Kernel-General 1 with reason 2 at once: OldTime is when the clock stopped, NewTime when it was set again, and
# nothing ran in between. Power-Troubleshooter 1 is not used: it is logged 5–25 s after the resume (the 14:02 check on
# 10-20 ran before it), its span also covers the sleep entry and wake while programs still run, and it gave the hour
# of sleep before the 10-17 hibernation as zero. The last 9 days are read, past the longest age judged here (8 days,
# the weekly archive check); older sleep stays in the ages (stricter). One day or 30 cost the same 0.1–0.3 s (10-20).
SUSPEND_QUERY = ("*[System[Provider[@Name='Microsoft-Windows-Kernel-General'] and EventID=1 and "
                 "TimeCreated[timediff(@SystemTime) <= 777600000]]]")
EVENT_DATA = '{http://schemas.microsoft.com/win/2004/08/events/event}Data'
# The schedule query and the notification are short PowerShell runs. Started from this priority-7 task they would take
# its below-normal CPU class, and with the CPU full (10-20 18:47 and 19:17: other sessions' find and git, Defender) the
# query took 24–54 s against its 45 s limit and the notification up to 78 s against its 20 s, where the same runs at
# normal CPU priority took 7–10 s and 1–5 s. Both start at normal CPU priority; I/O and memory priority stay the task's.
HELPER_FLAGS = (0x08000000 | 0x00000020) if os.name == 'nt' else 0  # CREATE_NO_WINDOW, NORMAL_PRIORITY_CLASS
# A schedule query that does not answer once is not yet a broken monitor: after the 18:47 timeout the 19:02 check
# answered. Its failure is reported when the check before it, within two rounds, also failed.
# A round is this task's interval ($monitorMinutes in install-four-backups.ps1): 15 minutes until 12-02, 3 hours since.
# Two rounds stayed at 40 minutes after that, so every failure, 3 hours after the one before, counted as the first and
# none was ever reported (12-05 07:02 SCHEDULE_QUERY_TIMEOUT while the daily backup and other sessions filled the PC).
SCHEDULE_QUERY_CODES = {'SCHEDULE_QUERY_TIMEOUT', 'SCHEDULE_QUERY_FAILED', 'SCHEDULE_QUERY_UNREADABLE'}
MONITOR_INTERVAL = dt.timedelta(minutes=180)
FAILURE_ROUNDS = 2 * MONITOR_INTERVAL + dt.timedelta(minutes=40)


class CheckError(RuntimeError):
    """A check that could not finish. args[0] is the code kept in the summary; exception text is never kept."""


def load_legacy(root):
    spec = importlib.util.spec_from_file_location('synk_backup_status', Path(root) / '백업상태.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def safe_codes(receipt):
    return sorted(set(x.get('code') for x in receipt.get('issues', [])
        if isinstance(x, dict) and re.fullmatch(r'[A-Z][A-Z0-9_]{0,99}', str(x.get('code', '')))))


def suspensions(run=subprocess.run):
    """Merged (stopped, resumed) spans of the last 9 days in which the PC was suspended; None when unreadable.

    Started at normal CPU priority like the other helpers: the catch-up check after the 10-21 08:29–09:26 sleep spent
    114 s just starting Python under the task's below-normal class, and its wevtutil, below normal too, gave no record."""
    try:
        result = run(['wevtutil.exe', 'qe', 'System', '/q:' + SUSPEND_QUERY, '/f:xml', '/rd:true', '/c:500'],
            capture_output=True, stdin=subprocess.DEVNULL, timeout=20, creationflags=HELPER_FLAGS)
        if result.returncode: return None
        # wevtutil writes the ANSI code page (CP949 here); the times and reason read below are ASCII.
        events = ET.fromstring('<events>' + result.stdout.decode('utf-8', 'replace') + '</events>')
    except (OSError, subprocess.SubprocessError, ET.ParseError):
        return None
    spans = []
    for event in events:
        data = {x.get('Name'): x.text for x in event.iter(EVENT_DATA)}
        if data.get('Reason') != '2': continue
        try:
            stopped, resumed = (dt.datetime.fromisoformat(data[x].replace('Z', '+00:00')) for x in ('OldTime', 'NewTime'))
        except (KeyError, AttributeError, ValueError):
            continue
        # Reason 2 also comes just before a sleep, setting the clock back by a second or two.
        if stopped.tzinfo and resumed.tzinfo and stopped < resumed: spans.append((stopped, resumed))
    merged = []
    for stopped, resumed in sorted(spans):
        if merged and stopped <= merged[-1][1]: merged[-1] = (merged[-1][0], max(merged[-1][1], resumed))
        else: merged.append((stopped, resumed))
    return merged


def process_started(pid):
    """When the process with this id was created (UTC), or None."""
    if os.name != 'nt' or not isinstance(pid, int) or pid < 1: return None
    from ctypes import wintypes
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.OpenProcess.restype = wintypes.HANDLE
    k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = k32.OpenProcess(0x1000, False, pid)
    if not handle: return None
    try:
        times = [wintypes.FILETIME() for _ in range(4)]
        if not k32.GetProcessTimes(handle, *map(ctypes.byref, times)): return None
    finally:
        k32.CloseHandle(handle)
    ticks = (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime
    return dt.datetime(1601, 1, 1, tzinfo=dt.timezone.utc) + dt.timedelta(microseconds=ticks // 10)


def paused(spans, pid):
    """The suspended spans that began after this process started, so they stopped it too.

    A shutdown with fast startup also resumes from hibernation, but ends every program: a later process that got the
    same id must not have that gap taken off a dead run's ages."""
    started = process_started(pid) if spans else None
    return [x for x in spans if x[0] >= started] if started else []


def awake(since, now, spans):
    """The time from since to now minus the suspended spans inside it."""
    span = now - since
    for stopped, resumed in spans:
        overlap = min(resumed, now) - max(stopped, since)
        if overlap > dt.timedelta(): span -= overlap
    return span


def overdue(since, now, limit, suspended):
    """Whether more than limit has passed since `since` while the PC was awake.

    `suspended` is the sleep record or a function that reads it; it is read only once the wall clock passes the limit.
    Without the record the wall clock decides, as it did before."""
    if now - since <= limit: return False
    spans = suspended() if callable(suspended) else suspended
    return spans is None or awake(since, now, spans) > limit


def suspended_seconds():
    """Seconds this PC has been suspended since it started (interrupt time with and without sleep), or None."""
    if os.name != 'nt': return None
    interrupt, unbiased = ctypes.c_ulonglong(), ctypes.c_ulonglong()
    try:
        ctypes.WinDLL('kernelbase').QueryInterruptTime(ctypes.byref(interrupt))
        if not ctypes.WinDLL('kernel32').QueryUnbiasedInterruptTime(ctypes.byref(unbiased)): return None
    except (OSError, AttributeError):
        return None
    return (interrupt.value - unbiased.value) / 1e7


def evaluate(item, receipt, now, lib, task=None, installed_at=None, repair=None, suspended=None, stopped=False):
    # suspended: the sleep record (spans, or None when unreadable), or a function that reads it when an age needs it.
    record = suspended if callable(suspended) else lambda: suspended
    receipt = receipt or {}
    state = receipt.get('status', 'unknown')
    checked = lib.instant(receipt.get('checkedAt') or receipt.get('finishedAt') or receipt.get('heartbeatAt'))
    success = lib.instant(receipt.get('lastSuccessAt'))
    codes = safe_codes(receipt)
    repaired = False
    repaired_at = None
    # The failed original run remains immutable. Only its exact, fully verified repair clears it.
    if item['id'] == 'server' and state in ('failed', 'partial_failure') and repair and repair.get('status') == 'success':
        repair_time = lib.instant(repair.get('finishedAt'))
        steps = repair.get('steps', [])
        failed = [x for x in receipt.get('steps', []) if x.get('status') == 'failed']
        covered = set(repair.get('repairedStepIds', []))
        if (repair.get('repairOfRunId') == receipt.get('runId') and failed and
            all(x.get('status') in ('success', 'failed') for x in receipt.get('steps', [])) and
            all(x.get('id') in covered for x in failed) and steps and
            all(x.get('status') == 'success' for x in steps) and repair_time and
            lib.instant(receipt.get('finishedAt')) and repair_time >= lib.instant(receipt.get('finishedAt'))):
            # Repairing one step does not refresh data from the other steps.
            source_time = lib.instant(receipt.get('startedAt')) or lib.instant(receipt.get('finishedAt'))
            state, success, checked, codes, repaired = 'success', source_time, repair_time, [], True
            repaired_at = repair_time
    if state in GOOD:
        state = 'healthy'
        success = success or checked
    elif state in ('first_run_pending',):
        state = 'pending'
    max_age = dt.timedelta(hours=item['maxAgeHours'])
    if not receipt:
        state = 'pending' if installed_at and not overdue(installed_at, now, max_age, record) else 'unknown'
        if state == 'unknown': codes.append('RECEIPT_MISSING')
    # backup-command.py holds a run back for afterBootMinutes once the PC is started. That run is under way, and until it
    # writes its own receipt the last one (old, or cut off when the PC hung) is not a backup that is late or broken.
    ran = lib.instant((task or {}).get('lastRunAt'))
    written = [t for t in (lib.instant(receipt.get(k)) for k in ('startedAt', 'heartbeatAt', 'checkedAt', 'finishedAt')) if t]
    if ((task or {}).get('state') == 'Running' and ran and now - ran < dt.timedelta(minutes=item.get('afterBootMinutes') or 0)
            and all(t < ran for t in written)):
        state, codes, receipt = 'running', [], {}
    slept, was_running = None, state == 'running' and bool(receipt)
    if was_running:
        heartbeat = lib.instant(receipt.get('heartbeatAt') or receipt.get('checkedAt') or receipt.get('startedAt'))
        start = lib.instant(receipt.get('startedAt'))
        # Both ages leave out the time the PC was suspended while this run was alive; without the record, the wall clock.
        sleep = record()
        spans = paused(sleep or [], receipt.get('pid'))
        if sleep is not None: slept = round((now - heartbeat - awake(heartbeat, now, spans)).total_seconds()) if heartbeat else 0
        if not lib.process_alive(receipt.get('pid')) or not heartbeat or awake(heartbeat, now, spans) > dt.timedelta(minutes=15):
            state = 'interrupted'; codes.append('PROCESS_OR_HEARTBEAT_MISSING')
        elif not start or awake(start, now, spans) > dt.timedelta(hours=item.get('maxRunHours', 6)):
            state = 'interrupted'; codes.append('RUN_OVERRUN')
    if state in ('healthy', 'pending'):
        # The age of the last success and the 6 hours after the 04:20 run count the time the PC was awake. Asleep it
        # runs no backup, and on waking every task runs again: the 10-20 12:30 media run started 5.6 minutes after the
        # 12:47 wake, the 30-minute OneDrive run at its next half hour. A schedule that does not run while the PC is
        # awake is reported at the same moment as before, since that time has no sleep to leave out.
        baseline = success or installed_at
        if baseline and overdue(baseline, now, max_age, record):
            # While upload.stop holds the backups on purpose (10-21: on the phone hotspot), an old success is the stop.
            if stopped: state = 'paused'; codes.append('BACKUP_STOPPED')
            else: state = 'missed'; codes.append('BACKUP_STALE')
        if item['id'] == 'server' and success and overdue(lib.next_daily(success), now, dt.timedelta(hours=6), record):
            state = 'missed'; codes.append('DAILY_RUN_MISSED')
    if state not in GOOD | BAD | {'pending', 'running', 'paused'}:
        state = 'unknown'; codes.append('STATE_UNKNOWN')
    schedules = [] if task is None else [task] + task.get('auxiliaryTasks', [])
    for schedule in schedules:
        if not schedule.get('exists') or not schedule.get('enabled'):
            state = 'attention'; codes.append('SCHEDULE_MISSING_OR_DISABLED')
        elif state != 'paused' and schedule.get('result') not in (0, 267009, 267011, None) and not (
                item['id'] == 'onedrive' and schedule.get('result') == 2 and state == 'pending'):
            task_time = lib.instant(schedule.get('lastRunAt'))
            observed_from = lib.instant(item.get('installedAt'))
            if observed_from and task_time and task_time < observed_from:
                continue  # This added scope was not part of the earlier scheduled run.
            # A later verified manual repair clears a failed scheduled attempt.
            verified_at = repaired_at or success
            if schedule.get('state') != 'Running' and (not verified_at or not task_time or task_time > verified_at):
                if state not in BAD: state = 'attention'
                codes.append('SCHEDULE_LAST_RUN_FAILED')
    row = {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
           'checkedAt': lib.stamp(checked) if checked else None,
           'lastSuccessAt': lib.stamp(success) if success else None, 'repaired': repaired,
           'repairedAt': lib.stamp(repaired_at) if repaired_at else None,
           'codes': sorted(set(codes)), 'task': task,
           'scope': item.get('scope'), 'receiptPath': item['receipt']}
    # A running receipt's seconds of suspension left out of its heartbeat age; null when the System log could not be read.
    if was_running: row['suspendedSinceHeartbeatSeconds'] = slept
    return row


def ledger_parts(root, item=SPACE_GUARD):
    # Same naming as 공간지킴이.py ledger_parts: the original name, then -002, -003… (three or more digits).
    base = Path(root) / item['ledger']
    pattern = re.compile(re.escape(base.stem) + r'(?:-[0-9]{3,})?' + re.escape(base.suffix))
    try:
        names = os.listdir(base.parent)
    except FileNotFoundError:
        return []
    return [base.parent / n for n in names if pattern.fullmatch(n) and (base.parent / n).is_file()]


def space_guard(root, lib, task, now, item=SPACE_GUARD, suspended=None):
    # Not registered yet means waiting for the owner's go-ahead (10-19 「예약은 아직 등록하지 마」), not a failure.
    task = task or {'exists': False}
    try:
        receipt = lib.read_json(root / item['receipt'])
        if receipt is None: receipt = {}
        elif not isinstance(receipt, dict): raise ValueError('SPACE_RECEIPT_SHAPE')
    except (OSError, ValueError):
        receipt = None
    guard = (receipt or {}).get('status')
    checked = lib.instant((receipt or {}).get('checkedAt'))
    last_run = lib.instant(task.get('lastRunAt'))
    codes, notes = [], []
    if not task.get('exists'):
        state = 'not_ready'; codes.append('SPACE_GUARD_SCHEDULE_NOT_REGISTERED'); notes.append('예약 등록 전(확인 대기)')
    elif not task.get('enabled'):
        state = 'attention'; codes.append('SCHEDULE_MISSING_OR_DISABLED'); notes.append('예약이 꺼져 있음')
    elif not last_run and lib.instant(task.get('nextRunAt')) and (
            lib.instant(task.get('nextRunAt')) - now <= dt.timedelta(hours=item['maxStaleHours'])):
        # Just registered: until the first scheduled run, the old manual receipt is not a stalled guard.
        state = 'not_ready'; codes.append('SPACE_GUARD_FIRST_RUN_PENDING'); notes.append('첫 예약 실행 대기')
    elif receipt is None:
        state = 'unknown'; codes.append('RECEIPT_UNREADABLE')
    elif not receipt:
        state = 'unknown'; codes.append('RECEIPT_MISSING')
    elif guard not in ('ok', 'low', 'attention'):
        state = 'unknown'; codes.append('STATE_UNKNOWN')
    else:
        state = 'attention' if guard == 'attention' else 'healthy'
        if guard == 'attention': codes.append('DISK_FREE_BELOW_FLOOR')
        free, floor = receipt.get('freeAfter'), receipt.get('floor')
        if guard != 'ok' and isinstance(free, (int, float)) and isinstance(floor, (int, float)):
            # GB as Explorer counts it (1024³), the unit of the guard's floor and of its own notice (10-20).
            # From 11-04 the guard says attention only below its low line, so that is the line this note names.
            low = receipt.get('low')
            line = f'바닥 선 {low / 1024 ** 3:.0f}GB' if guard == 'attention' and isinstance(low, (int, float)) else f'지킬 선 {floor / 1024 ** 3:.0f}GB'
            notes.append(f'남은 공간 {free / 1024 ** 3:.0f}GB({line})')
        # A scheduled run may hold the receipt for up to its 2-hour limit; wait for it before calling the guard stalled.
        # Both ages count the time the PC was awake, as the backups' do.
        running = task.get('state') == 'Running' and last_run and not overdue(
            last_run, now, dt.timedelta(hours=item['maxRunHours']), suspended)
        if not running and (not checked or overdue(checked, now, dt.timedelta(hours=item['maxStaleHours']), suspended)):
            state = 'attention'; codes.append('SPACE_GUARD_STALE')
            notes.append(f'{int((now - checked).total_seconds() // 3600)}시간째 점검 없음' if checked else '점검 시각 없음')
        # The task ran after the last receipt and failed (the check raised): report it without waiting for staleness.
        if (task.get('state') != 'Running' and task.get('result') not in (0, 267009, 267011, None)
                and last_run and (not checked or last_run > checked)):
            state = 'attention'; codes.append('SCHEDULE_LAST_RUN_FAILED'); notes.append('마지막 점검 실패')
    # Every part is checked, so the part being written now (the last one) is always covered.
    size, name = max(((p.stat().st_size, p.name) for p in ledger_parts(root, item)), default=(0, None))
    if size >= SPACE_LEDGER_WARN_BYTES:
        if state not in BAD: state = 'attention'
        codes.append('SPACE_LEDGER_NEAR_ONEDRIVE_LIMIT')
        notes.append(f'내려놓은 장부 {name} {size / 1048576:.1f}MiB(OneDrive 10MiB 한도 전에 나눠야 함)')
    good_check = guard in ('ok', 'low') and checked
    return {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
            'checkedAt': lib.stamp(checked) if checked else None,
            'lastSuccessAt': lib.stamp(checked) if good_check else None, 'repaired': False, 'repairedAt': None,
            'codes': sorted(set(codes)), 'detail': ', '.join(notes) or None, 'task': task,
            'freeBytes': (receipt or {}).get('freeAfter'), 'floorBytes': (receipt or {}).get('floor'),
            'scope': 'C: 여유 지킴이의 마지막 점검과 예약. 내려놓은 원본의 Drive 대조는 지킴이 장부가 맡는다.',
            'receiptPath': item['receipt']}


def read_receipt(root, lib, name):
    """(receipt, problem): {} when not written yet, None with RECEIPT_UNREADABLE when it cannot be read."""
    try:
        receipt = lib.read_json(root / name)
    except (OSError, ValueError):
        return None, 'RECEIPT_UNREADABLE'
    if receipt is None: return {}, None
    return (receipt, None) if isinstance(receipt, dict) else (None, 'RECEIPT_UNREADABLE')


def stale_note(checked, now, item, suspended):
    # The measurement runs once a day inside the daily backup; three awake days without one means that step stopped.
    if not checked or overdue(checked, now, dt.timedelta(hours=item['maxStaleHours']), suspended):
        return f'{int((now - checked).total_seconds() // 86400)}일째 측정 없음' if checked else '측정 시각 없음'
    return None


def drive_capacity(root, lib, now, item=CAPACITY, suspended=None):
    receipt, problem = read_receipt(root, lib, item['receipt'])
    checked = lib.instant((receipt or {}).get('checkedAt'))
    codes, notes = [], []
    if problem:
        state = 'unknown'; codes.append(problem)
    elif not receipt:
        state = 'not_ready'; codes.append('CAPACITY_FIRST_MEASURE_PENDING'); notes.append('첫 측정 전')
    else:
        state, worst = 'healthy', 0.0
        for account in receipt.get('accounts') or []:
            if account.get('error') or not account.get('limit'):
                state = 'attention'; codes.append('CAPACITY_ACCOUNT_UNREADABLE'); notes.append(f"{account.get('email')} 용량을 못 읽음")
                continue
            ratio = account['usage'] / account['limit']
            worst = max(worst, ratio)
            years = account.get('yearsToHalf')
            notes.append(f"{account['limit'] / 1024 ** 4:.0f}TB {ratio * 100:.1f}%" + (f'(반까지 약 {years:g}년)' if years is not None else ''))
        if worst >= item['failedRatio']:
            state = 'failed'; codes.append('DRIVE_CAPACITY_CRITICAL')
        elif worst >= item['attentionRatio']:
            state = 'attention'; codes.append('DRIVE_CAPACITY_HALF')
        gcs = receipt.get('gcs')
        if gcs and not gcs.get('lifecycleDays'):
            if state == 'healthy': state = 'attention'
            codes.append('GCS_LIFECYCLE_MISSING'); notes.append('회사 GCS 백업 30일 규칙이 없음')
        late = stale_note(checked, now, item, suspended)
        if late:
            if state == 'healthy': state = 'attention'
            codes.append('CAPACITY_STALE'); notes.append(late)
    upcoming, _ = read_receipt(root, lib, item['upcoming'])
    # The list counts server backups too; only the work originals are worth a look before they go.
    work = (upcoming or {}).get('work') or {}
    if work.get('files'):
        notes.append(f"14일 안에 치울 작업 원본 {work['files']}개 {work.get('bytes', 0) / 1e9:.1f}GB(목록 {item['upcoming']})")
    good = state == 'healthy' and checked
    return {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
            'checkedAt': lib.stamp(checked) if checked else None, 'lastSuccessAt': lib.stamp(checked) if good else None,
            'repaired': False, 'repairedAt': None, 'codes': sorted(set(codes)), 'detail': ', '.join(notes) or None,
            'accounts': [{k: a.get(k) for k in ('email', 'limit', 'usage', 'ratio', 'yearsToHalf', 'error')}
                         for a in (receipt or {}).get('accounts') or []],
            'scope': '20TB·5TB Drive 사용률(반이 넘으면 확인)과 회사 GCS 백업의 30일 규칙. 매일 백업의 마지막 단계가 잰다.',
            'receiptPath': item['receipt']}


def known_withheld(receipt, sync, known=VAULT_KNOWN_UNCLASSIFIED):
    """금고 상태의 닫힌 쪽 몫(closedRuns · unsureFiles)이 모두 서버를 고치기 전의 알려진 회사 영수증으로 설명되면 (판 수, 내용 수), 아니면 None.
    닫힌 판은 회사 역할 · 까닭 「분류 줄 없음」 · 알려진 영수증이어야 하고, 앞선 판의 같은 내용은 그 까닭 영수증이 모두 알려진 것이어야 한다.
    요약 수와 lastSync.withheld의 줄 수가 어긋나거나, 설명할 몫이 없으면 None이다."""
    withheld = sync.get('withheld') if isinstance(sync.get('withheld'), dict) else {}
    closed = withheld.get('closed') if isinstance(withheld.get('closed'), list) else []
    unsure = withheld.get('unsure') if isinstance(withheld.get('unsure'), dict) else {}
    files, because = unsure.get('files') or 0, unsure.get('because') if isinstance(unsure.get('because'), list) else []
    if len(closed) != (receipt.get('closedRuns') or 0) or files != (receipt.get('unsureFiles') or 0) or not (closed or files):
        return None
    if any(not isinstance(row, dict) or row.get('role') != 'company' or row.get('why') != '분류 줄 없음' or row.get('receipt') not in known
           for row in closed):
        return None
    if files and (not because or any(name not in known for name in because)):
        return None
    return len(closed), files


def vault_copy(root, lib, now, item=VAULT, suspended=None):
    receipt, problem = read_receipt(root, lib, item['receipt'])
    checked = lib.instant((receipt or {}).get('checkedAt'))
    sync = (receipt or {}).get('lastSync') or {}
    codes, notes = [], []
    if problem:
        state = 'unknown'; codes.append(problem)
    elif not receipt:
        state = 'not_ready'; codes.append('VAULT_FIRST_COPY_PENDING'); notes.append('첫 채움 전')
    elif receipt.get('status') not in ('healthy', 'pending', 'attention'):
        state = 'unknown'; codes.append('STATE_UNKNOWN')
    else:
        # Files copied within the grace hours are still being uploaded by Drive for desktop: normal, not a pending backup.
        state = 'attention' if receipt['status'] == 'attention' else 'healthy'
        notes.append(f"{receipt.get('verified', 0)}/{receipt.get('files', 0)}개 확인 · {receipt.get('bytes', 0) / 1e9:.1f}GB")
        if receipt.get('pending'): notes.append(f"올라가는 중 {receipt['pending']}개")
        if receipt.get('missing'): codes.append('VAULT_COPY_MISSING'); notes.append(f"{receipt['missing']}개가 하루 넘게 안 올라감")
        if sync and not sync.get('available', True): codes.append('VAULT_DRIVE_NOT_MOUNTED'); notes.append('G: 드라이브가 연결되지 않음')
        if sync.get('errors'): codes.append('VAULT_COPY_ERRORS'); notes.append(f"복사 실패 {sync['errors']}개")
        if sync.get('deferred'): notes.append(f"남은 {sync['deferred']}개는 다음 날 이어서")
        # 보존규칙.py(PULSE 고객 전용 인물 금고 제외, 2026-11-11): 분류를 못 믿는 회사 백업 판은 영상 본문을 금고에 새로 넣지 않는다 — 사람이
        # 회사 서버 판이나 해시 없는 인물 묘비를 고칠 때까지 이어지므로 까닭과 함께 알린다(판 4 설계 11-2).
        # 서버를 고치기 전의 알려진 영수증(VAULT_KNOWN_UNCLASSIFIED)만으로 모두 설명되는 몫은 고칠 사람이 없으니 메모로만 남긴다(11-16).
        known = known_withheld(receipt, sync)
        if known:
            runs, files = known
            notes.append('서버 분류를 깔기 전의 회사 백업이라 금고에 새로 넣지 않음(알려진 몫, 그 판의 기한에 풀림): '
                         + ' · '.join(([f'{runs}판의 영상'] if runs else []) + ([f'앞선 판의 같은 내용 {files}개'] if files else [])))
        else:
            if receipt.get('closedRuns'):
                codes.append('VAULT_COMPANY_MEDIA_WITHHELD')
                notes.append(f"분류를 못 믿는 회사 백업 {receipt['closedRuns']}판의 영상을 금고에 새로 넣지 않음({' · '.join(receipt.get('closedWhy') or []) or '까닭 미상'})")
            if receipt.get('unsureFiles'):
                codes.append('VAULT_COMPANY_MEDIA_WITHHELD')
                notes.append(f"그 판에 있던 내용 {receipt['unsureFiles']}개는 앞선 판에서도 새로 넣지 않음")
        # A missing copy, an unmounted G: or a failed copy is a problem whatever status the receipt itself carries.
        if codes: state = 'attention'
        # 보존규칙.py는 빠진 사본 · 복사 실패 · G: 끊김 · 닫힌 쪽 몫 때문에만 attention을 낸다. 앞의 셋은 위 코드가 잡으니, 코드가 없고
        # 닫힌 쪽 몫이 모두 알려진 것이면 그 attention은 다 설명된 것이다.
        elif known: state = 'healthy'
        late = stale_note(checked, now, item, suspended)
        if late:
            state = 'attention'; codes.append('VAULT_STALE'); notes.append(late)
    good = state == 'healthy' and checked
    return {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
            'checkedAt': lib.stamp(checked) if checked else None, 'lastSuccessAt': lib.stamp(checked) if good else None,
            'repaired': False, 'repairedAt': None, 'codes': sorted(set(codes)), 'detail': ', '.join(notes) or None,
            'scope': '다시 못 만드는 것(만족 사례·최종본·LoRA·얼굴·산 음성·열쇠·서버 백업 주·달 판)을 unmet23에 드라이브 데스크톱으로 둔 사본의 원격 대조.',
            'receiptPath': item['receipt']}


def frozen_archive(root, lib, now, item=FROZEN, suspended=None):
    receipt, problem = read_receipt(root, lib, item['receipt'])
    if problem or not receipt:
        return {'id': item['id'], 'label': LABELS[item['id']], 'status': 'unknown' if problem else 'not_ready',
                'checkedAt': None, 'lastSuccessAt': None, 'repaired': False, 'repairedAt': None,
                'codes': [problem or 'FROZEN_FIRST_CHECK_PENDING'], 'detail': None if problem else '첫 대조 전',
                'scope': item['scope'], 'receiptPath': item['receipt']}
    # Same rules as a scheduled store: success → healthy, failed stays failed, a running check needs its process and a fresh
    # heartbeat, and a success older than 8 awake days is stale.
    row = evaluate(item, receipt, now, lib, suspended=suspended, stopped=(root / 'upload.stop').exists())
    groups = [g for g in receipt.get('groups') or [] if isinstance(g, dict)]
    notes = []
    for g in groups:
        parts = [text.format(g[key]) for key, text in (('missing_or_bad', '{:,}개 없음'), ('historicalBad', '지난 판 {:,}개'),
                                                       ('retiredElsewhere', '남이 치운 사본 {:,}개')) if g.get(key)]
        if parts:
            notes.append(f"{g.get('group')} " + ' · '.join(parts))
    if len(notes) > 4:
        notes = notes[:4] + [f'외 {len(notes) - 4}묶음']
    if not notes and groups and receipt.get('status') == 'success':
        notes.append(f"{len(groups)}묶음 {sum(g.get('planned') or 0 for g in groups):,}개 맞음")
    trashed = sum((g.get('recheck') or {}).get('trashed', 0) for g in groups)
    if trashed:
        notes.append(f'그중 휴지통 {trashed:,}개(30일 안에 되살림)')
    row['detail'] = ', '.join(notes) or None
    # The failing groups and counts: a new loss while another group still fails changes it, so it is told again (11-10).
    if re.fullmatch(r'[0-9a-f]{8,32}', str(receipt.get('signature') or '')) and row['status'] in BAD:
        row['signature'] = receipt['signature']
    return row


def b2_copy(root, lib, now, item=B2COPY, suspended=None):
    settings, problem = None, None
    try:
        # The app replaces this file while it runs, so a refused read is tried again for a few seconds.
        settings = lib.read_json(item['settings'], retry=True)
        if settings is None: problem = 'RECEIPT_MISSING'
        elif not isinstance(settings, dict): raise ValueError('B2_SETTINGS_SHAPE')
    except (OSError, ValueError):
        problem = 'RECEIPT_UNREADABLE'
    settings = settings if not problem else {}
    part = lambda key: settings[key] if isinstance(settings.get(key), dict) else {}
    whole, some = lib.instant(part('lastBackup').get('at')), lib.instant(part('lastPartial').get('at'))
    # A partial copy is a copy too: it left out only the files another program held open at that moment.
    newest = max((x for x in (whole, some) if x), default=None)
    until = lib.instant(settings.get('pausedUntil'))
    codes, notes, state = [], [], 'healthy'
    if problem:
        state = 'unknown'; codes.append(problem)
        notes.append('업무 백업 앱의 설정 파일이 없음' if problem == 'RECEIPT_MISSING' else '업무 백업 앱의 설정 파일을 못 읽음')
    elif until and until > now:
        state = 'paused'; notes.append('업무 백업 앱에서 잠시 멈춰 둠')
    elif not newest or overdue(newest, now, dt.timedelta(hours=item['maxAgeHours']), suspended):
        state = 'missed'; codes.append('BACKUP_STALE')
        notes.append(f'{int((now - newest).total_seconds() // 3600)}시간째 새 사본 없음' if newest else '끝난 사본이 아직 없음')
        # Only whether a daily cap refused it is taken from the app's own words; the text itself may hold paths and is not kept.
        if re.search(r'\bcap exceeded|cap_exceeded', f"{settings.get('lastError')} {settings.get('warning')}", re.I):
            codes.append('B2_DAILY_CAP'); notes.append('저장소의 하루 한도에 막힘')
    else:
        if some and some == newest and (not whole or overdue(whole, now, dt.timedelta(hours=item['maxPartialHours']), suspended)):
            state = 'attention'; codes.append('B2_COPY_PARTIAL'); notes.append('사흘 넘게 일부 파일을 못 담음')
        if part('health').get('status') not in ('ok', None):
            state = 'attention'; codes.append('B2_COPY_CHECK_FAILED'); notes.append('앱의 전체 점검이 통과하지 못함')
        if not notes and isinstance(part('lastBackup').get('bytes'), (int, float)):
            notes.append(f"{part('lastBackup')['bytes'] / 1e9:.1f}GB")
    return {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
            'checkedAt': lib.stamp(newest) if newest else None, 'lastSuccessAt': lib.stamp(newest) if newest else None,
            'repaired': False, 'repairedAt': None, 'codes': sorted(set(codes)), 'detail': ', '.join(notes) or None,
            'scope': item['scope'], 'receiptPath': item['receipt']}


def snapshot_rows(item, run=subprocess.run):
    result = run([shutil.which('node') or 'node', '-e', SNAPSHOT_QUERY, str(TOOLS / '모델정책.js'), item['project']],
        capture_output=True, stdin=subprocess.DEVNULL, timeout=45, creationflags=HELPER_FLAGS)
    if result.returncode: raise ValueError('SNAPSHOT_LIST_UNREADABLE')
    return json.loads(result.stdout.decode('utf-8'))


def server_disk(root, lib, now, item=SERVERDISK, suspended=None):
    path, disks = root / item['receipt'], item['disks']
    try:
        kept = lib.read_json(path)
    except (OSError, ValueError):
        kept = None
    part = lambda key: kept[key] if isinstance(kept, dict) and isinstance(kept.get(key), dict) else {}
    last = {d: lib.instant(part('lastCopy').get(d)) for d in disks}
    stopped = {d: how for d, how in part('stopped').items() if d in disks and how in ('old', 'none')}
    try:
        made = [(str(x.get('sourceDisk')).rsplit('/', 1)[-1], lib.instant(x.get('creationTimestamp')))
                for x in snapshot_rows(item) if x.get('status') == 'READY']
        newest = {d: max((at for name, at in made if name == d and at), default=None) for d in disks}
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError):
        # What the last answer found stands until the next one, so an alarm already given is not taken for solved.
        unread = lib.instant(kept.get('unreadSince') if isinstance(kept, dict) else None) or now
    else:
        # The copies are made at Google whether this PC sleeps or not, so their age is judged on the wall clock. Google deletes
        # them after a day; the time of the last one made is kept here past that. An older copy that stays on the list, such as
        # the one of the boot disk taken by hand on 11-27, does not take its place.
        limit, unread = dt.timedelta(hours=item['maxAgeHours']), None
        last = {d: max(filter(None, (newest[d], last[d])), default=None) for d in disks}
        stopped = {d: 'old' if newest[d] else 'none' for d in disks if not newest[d] or now - last[d] > limit}
    try:
        lib.atomic_json(path, {'schemaVersion': 1, 'checkedAt': lib.stamp(now), 'unreadSince': lib.stamp(unread) if unread else None,
                               'stopped': stopped, 'lastCopy': {d: lib.stamp(at) if at else None for d, at in last.items()}})
    except OSError:
        pass  # Only what the next unanswered round would have known is lost; this row still stands.
    codes, state = ['BACKUP_STALE'] if stopped else [], 'missed' if stopped else 'pending' if unread else 'healthy'
    notes = [disks[d] + (' 사본이 하나도 없음' if how == 'none' or not last[d] else
                         f' {int((now - last[d]).total_seconds() // 3600)}시간째 새 사본 없음') for d, how in stopped.items()]
    if unread and overdue(unread, now, dt.timedelta(hours=item['maxUnreadHours']), suspended):
        notes.append('하루 넘게 사본 목록을 못 읽음')
        # Beside a stopped copy this is only a note: a code coming and going would tell the same stop twice more.
        if not stopped: state, codes = 'unknown', ['SNAPSHOT_LIST_UNREADABLE']
    elif unread:
        notes.append('이번에는 사본 목록을 못 읽음')
    # A server needs both disks, so the older of the two last copies is how far back it can go.
    copied = min(last.values()) if all(last.values()) else None
    row = {'id': item['id'], 'label': LABELS[item['id']], 'status': state,
           'checkedAt': lib.stamp(now), 'lastSuccessAt': lib.stamp(copied) if copied else None,
           'repaired': False, 'repairedAt': None, 'codes': codes, 'detail': ', '.join(notes) or None,
           'scope': item['scope'], 'receiptPath': item['receipt']}
    # The second disk stopping too, or the last copy being gone, is told again although the first alarm is still open.
    if codes: row['signature'] = hashlib.sha256(json.dumps([sorted(stopped.items()), codes]).encode()).hexdigest()[:16]
    return row


def task_snapshot(config_path, extra=()):
    query, temp = Path(config_path), None
    if extra:
        # Built-in checks are queried from a temporary copy; the installer owns the config file itself.
        config = json.loads(query.read_text(encoding='utf-8-sig'))
        config['additionalChecks'] = list(config.get('additionalChecks') or []) + [
            {'id': x['id'], 'taskName': x['taskName']} for x in extra]
        handle, temp = tempfile.mkstemp(prefix='backup-task-query-', suffix='.json')
        with os.fdopen(handle, 'wb') as output: output.write(json.dumps(config, ensure_ascii=False).encode('utf-8'))
        query = Path(temp)
    try:
        result = subprocess.run(['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', str(TOOLS / 'backup-task-status.ps1'), '-ConfigPath', str(query)],
            capture_output=True, timeout=45, creationflags=HELPER_FLAGS)
    except subprocess.TimeoutExpired:
        raise CheckError('SCHEDULE_QUERY_TIMEOUT') from None
    except OSError:
        raise CheckError('SCHEDULE_QUERY_FAILED') from None
    finally:
        if temp: os.unlink(temp)
    if result.returncode: raise CheckError('SCHEDULE_QUERY_FAILED')
    try:
        return {x['id']: x for x in json.loads(result.stdout.decode('utf-8-sig'))}
    except (ValueError, TypeError, KeyError):
        raise CheckError('SCHEDULE_QUERY_UNREADABLE') from None


def gather(root, lib, config, tasks, now, sleep_record=lambda: None):
    # The System log is read at most once, and only while a run is in progress or an age passes its limit.
    sleep_record = functools.cache(sleep_record)
    components, stopped = [], (root / 'upload.stop').exists()
    for item in config['components'] + config.get('additionalChecks', []):
        try:
            receipt = lib.read_json(root / item['receipt'])
            if item['id'] == 'onedrive' and receipt and receipt.get('status') == 'running' and not receipt.get('pid'):
                owner = lib.read_json(root / '상태' / 'OneDrive' / 'run.lock') or {}
                if owner.get('runId') == receipt.get('runId'):
                    receipt = dict(receipt, pid=owner.get('pid'))
            running = (receipt or {}).get('status') == 'running'
            repair = lib.read_json(root / 'backup-repair-status.json') if item['id'] == 'server' else None
            if item['id'] == 'server':
                derived = lib.local_summary(root, now)
                if running and derived['status'] == 'interrupted' and sleep_record():
                    # 백업상태.py judges a running run's heartbeat (10 minutes) and length on the wall clock. Ask it again
                    # with the suspended time moved out of both; only its 'running' answer replaces the first one.
                    spans, moved = paused(sleep_record(), receipt.get('pid')), dict(receipt)
                    for key in ('heartbeatAt', 'startedAt'):
                        moment = lib.instant(receipt.get(key))
                        if moment: moved[key] = lib.stamp(now - awake(moment, now, spans))
                    again = lib.derive_status(moved, {}, now, alive=lib.process_alive)
                    if again['status'] == 'running': derived = again
                elif derived['status'] == 'missed' and lib.instant(derived.get('nextExpectedAt')) and sleep_record():
                    # It also counts the 6 hours after the 04:20 run on the wall clock. Ask it again at the moment as many
                    # awake hours after that run as have passed; only a state the wall clock had turned into 'missed'
                    # (success, or a first run still to come) replaces the first answer.
                    due = lib.instant(derived['nextExpectedAt'])
                    again = lib.local_summary(root, due + awake(due, now, sleep_record()))
                    if again['status'] in ('success', 'first_run_pending'): derived = again
                receipt = dict(receipt or {}, status=derived['status'], issues=derived['issues'])
            task = dict(tasks.get(item['id'], {'exists': False}))
            auxiliary = [x for x in config.get('auxiliaryTasks', []) if x.get('component') == item['id']]
            if auxiliary:
                task['auxiliaryTasks'] = [tasks.get(x['id'], {'id':x['id'], 'exists':False}) for x in auxiliary]
            component = evaluate(item, receipt, now, lib, task,
                lib.instant(item.get('installedAt') or config.get('installedAt')), repair, sleep_record, stopped)
        except (OSError, ValueError, TypeError, KeyError):
            component = {'id': item['id'], 'label': LABELS[item['id']], 'status': 'unknown',
                         'codes': ['RECEIPT_UNREADABLE'], 'lastSuccessAt': None}
        components.append(component)
    try:
        components.append(space_guard(root, lib, tasks.get(SPACE_GUARD['id']), now, suspended=sleep_record))
    except (OSError, ValueError, TypeError, KeyError):
        components.append({'id': SPACE_GUARD['id'], 'label': LABELS[SPACE_GUARD['id']], 'status': 'unknown',
                           'codes': ['RECEIPT_UNREADABLE'], 'lastSuccessAt': None})
    for item, check in ((CAPACITY, drive_capacity), (VAULT, vault_copy), (FROZEN, frozen_archive), (B2COPY, b2_copy),
                        (SERVERDISK, server_disk)):
        try:
            components.append(check(root, lib, now, suspended=sleep_record))
        except (OSError, ValueError, TypeError, KeyError):
            components.append({'id': item['id'], 'label': LABELS[item['id']], 'status': 'unknown',
                               'codes': ['RECEIPT_UNREADABLE'], 'lastSuccessAt': None})
    bad = [x for x in components if x['status'] in BAD]
    # A guard waiting for registration must not turn the backups into 'pending'; that would block recovery notices.
    state = 'attention' if bad else ('pending' if any(x['status'] not in ('healthy', 'not_ready') for x in components) else 'healthy')
    return {'schemaVersion': 1, 'checkedAt': lib.stamp(now), 'status': state, 'components': components,
            'issues': [{'component': x['id'], 'code': c} for x in bad for c in (x['codes'] or ['BACKUP_FAILED'])],
            'scope': '예약·최근 실행·원격 검증 영수증. 실제 복호화·전체 복원 성공과 구분한다.'}


# The Hermes monitor (tools/hermes-synk, 5-minute rounds on this PC) sends these same failures to Telegram, the one
# place the owner reads (10-22). The Windows notification is only the fallback while that monitor is not running.
HERMES_HEALTH = Path(os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local') / 'hermes' / 'runtime' / 'synk-automation' / 'health.json'
HERMES_FRESH = dt.timedelta(minutes=20)


def hermes_watching(now, path=HERMES_HEALTH):
    try:
        record = json.loads(Path(path).read_text(encoding='utf-8'))
        checked = dt.datetime.fromisoformat(record['checkedAt'])
    except (OSError, ValueError, KeyError, TypeError):
        return False
    if checked.tzinfo is None or record.get('status') != 'ok': return False
    return -dt.timedelta(minutes=5) <= now - checked <= HERMES_FRESH


def choose_event(summary, previous, now, lib):
    bad = [x for x in summary['components'] if x['status'] in BAD]
    # A component's own signature (the frozen archive's failing groups and counts) joins it only when present, so the
    # digests of the other components stay what they were.
    signature = [(x['id'], x['status'], x['codes']) + ((x['signature'],) if x.get('signature') else ()) for x in bad]
    digest = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
    last_reminder = lib.instant(previous.get('lastNotifiedAt'))
    repeat_due = bad and last_reminder and now - last_reminder >= dt.timedelta(hours=24)
    waiting_recovery = (previous.get('pendingEvent') or {}).get('status') == 'healthy'
    recovery = not bad and summary['status'] == 'healthy' and previous.get('hasUnresolved') and not waiting_recovery
    changed = digest != previous.get('fingerprint')
    if not ((bad and (changed or repeat_due)) or recovery): return None, digest, bool(bad)
    title = 'SYNK 백업 확인 필요' if bad else 'SYNK 백업 정상 복구'
    body = ' · '.join(x['label'] + ': ' + (x.get('detail') or STATUS_LABELS.get(x['status'], '확인 필요')) for x in bad)
    body = body or '네 저장소의 예약과 최근 백업 검증이 정상으로 돌아왔습니다.'
    event_id = hashlib.sha256((digest + lib.stamp(now)).encode()).hexdigest()
    return {'schemaVersion': 1, 'id': event_id, 'at': lib.stamp(now), 'title': title, 'body': body,
            'status': summary['status'], 'issues': summary['issues']}, digest, bool(bad)


def deliver(root, event, lib):
    event_path = root / '상태' / '알림' / (event['id'] + '.json')
    lib.atomic_json(event_path, event)
    try:
        result = subprocess.run(['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', str(TOOLS / 'backup-notify.ps1'), '-EventPath', str(event_path)],
            capture_output=True, timeout=20, creationflags=HELPER_FLAGS)
        receipt = json.loads(result.stdout.decode('utf-8-sig'))
        if result.returncode: receipt['accepted'] = False
    except (OSError, ValueError, subprocess.TimeoutExpired):
        receipt = {'channel': 'windows-notification', 'accepted': False, 'code': 'NOTIFICATION_DELIVERY_FAILED'}
    receipt['eventId'] = event['id']
    receipt['checkedAt'] = lib.stamp()
    lib.atomic_json(event_path.with_suffix('.delivery.json'), receipt)
    return receipt


def last_delivered(root, state, lib):
    """The status of the last event that reached the owner, from its saved copy, or None."""
    event_id = state.get('lastDeliveredEventId')
    if not isinstance(event_id, str) or not re.fullmatch(r'[a-f0-9]{64}', event_id): return None
    try:
        event = lib.read_json(root / '상태' / '알림' / (event_id + '.json'))
    except (OSError, ValueError):
        return None
    return event.get('status') if isinstance(event, dict) else None


def update_notifications(root, summary, lib, now, sender=deliver, hermes=False):
    path = root / 'backup-notification-state.json'
    try:
        previous = lib.read_json(path) or {}
        if not isinstance(previous, dict): previous = {}
    except (OSError, ValueError):
        previous = {}
    # hasUnresolved: the last notice that reached the owner told of a problem, so a recovery notice is owed. Until 10-20
    # any failure set it, delivered or not: the 18:47 failure was never shown, was dropped once resolved, and still left
    # a 「정상 복구」 due. A state from then is read again from the last notice delivered.
    if previous.get('schemaVersion') != 2 and previous.get('hasUnresolved') and last_delivered(root, previous, lib) == 'healthy':
        previous['hasUnresolved'] = False
    previous['schemaVersion'] = 2
    event, digest, unresolved = choose_event(summary, previous, now, lib)
    # Telegram carries it. While a problem is open the old fingerprint stays, so the fallback notice still comes if the
    # monitor stops before it is solved. A solved state is only recorded, unless a fallback notice was shown: then its
    # recovery notice still follows below, so the PC does not keep an unanswered warning.
    if hermes and (unresolved or not previous.get('hasUnresolved')):
        if not unresolved: previous.update(fingerprint=digest, hasUnresolved=False)
        notification = {'channel': 'hermes-telegram', 'accepted': None, 'newEvent': bool(event), 'skipped': 'HERMES_WATCHING'}
        previous.update(checkedAt=lib.stamp(now), pendingEvent=None, delivery=notification)
        lib.atomic_json(path, previous)
        return notification
    pending = previous.get('pendingEvent')
    # A changed/recovered state supersedes an undelivered obsolete failure.
    if event: pending = event
    elif pending:
        if pending.get('status') == 'attention' and not unresolved:
            pending = None
        elif pending.get('status') == 'healthy' and summary['status'] != 'healthy':
            pending = None
    notification = {'channel': 'windows-notification', 'accepted': None, 'newEvent': bool(event)}
    if pending:
        notification = sender(root, pending, lib)
        notification['newEvent'] = bool(event)
        if notification.get('accepted'):
            previous['lastNotifiedAt'] = lib.stamp(now)
            previous['lastDeliveredEventId'] = pending['id']
            previous['hasUnresolved'] = pending.get('status') != 'healthy'
            pending = None
    previous.update(fingerprint=digest, hasUnresolved=bool(previous.get('hasUnresolved')), checkedAt=lib.stamp(now),
                    pendingEvent=pending, delivery=notification)
    lib.atomic_json(path, previous)
    return notification


def check(root, lib, now):
    lib.monitor(root, now)
    config_path = root / 'backup-health-config.json'
    config = lib.read_json(config_path)
    if not config: raise CheckError('BACKUP_HEALTH_CONFIG_MISSING')
    tasks = task_snapshot(config_path, (SPACE_GUARD,))
    return gather(root, lib, config, tasks, now, suspensions)


def failed_before(previous, now, lib):
    """Whether the check before this one failed too, within two rounds. Without a readable result, it did."""
    if not isinstance(previous, dict) or not isinstance(previous.get('components'), list): return True
    attempt = previous.get('lastAttempt') if isinstance(previous.get('lastAttempt'), dict) else {}
    failed_at = lib.instant(attempt.get('at'))
    if not failed_at and any(isinstance(x, dict) and x.get('id') == 'monitor' for x in previous['components']):
        failed_at = lib.instant(previous.get('checkedAt'))
    return bool(failed_at) and now - failed_at <= FAILURE_ROUNDS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=DEFAULT_ROOT)
    parser.add_argument('--notify', action='store_true')
    parser.add_argument('--test-notification', action='store_true')
    args = parser.parse_args()
    root = args.root.resolve(); lib = load_legacy(root); now = lib.utcnow()
    if args.test_notification:
        event = {'id': hashlib.sha256(('test-' + lib.stamp(now)).encode()).hexdigest(), 'at': lib.stamp(now),
                 'title': 'SYNK 백업 알림 시험', 'body': '실제 장애가 아닙니다. 백업 실패·누락 알림의 Windows 전달을 확인합니다.'}
        result = deliver(root, event, lib)
        print(json.dumps(result, ensure_ascii=False)); return 0 if result.get('accepted') else 1
    try:
        with lib.LocalLock(root / '.backup-health.lock'):
            asleep = suspended_seconds()
            try:
                summary = check(root, lib, now)
            except Exception:
                # A check the PC slept through can fail on its own timers: the 14:02 check on 10-20 started while the PC
                # was going to sleep and sent 「백업 감시: 상태 확인 불가」 4 seconds after it woke. It runs once more.
                later = suspended_seconds()
                if asleep is None or later is None or later - asleep < 1: raise
                now = lib.utcnow()
                summary = check(root, lib, now)
            if args.notify: summary['notification'] = update_notifications(root, summary, lib, now, hermes=hermes_watching(now))
            lib.atomic_json(root / 'backup-health.json', summary)
            if sys.stdout: print(json.dumps(summary, ensure_ascii=False))
            return 1 if summary['status'] == 'attention' or summary.get('notification', {}).get('accepted') is False else 0
    except BlockingIOError:
        return 0
    except Exception as error:
        code = error.args[0] if isinstance(error, CheckError) else None
        try:
            previous = lib.read_json(root / 'backup-health.json')
        except (OSError, ValueError):
            previous = None
        if code in SCHEDULE_QUERY_CODES and not failed_before(previous, now, lib):
            # The first one is not reported: the last result stays, with this attempt beside it, and the notification
            # state is left as it was (a short gap must not drop an undelivered failure or reset its fingerprint).
            record = dict(previous, lastAttempt={'at': lib.stamp(now), 'codes': ['MONITOR_FAILED', code]})
            lib.atomic_json(root / 'backup-health.json', record)
            if sys.stdout: print(json.dumps(record, ensure_ascii=False))
            return 1
        monitor = {'id': 'monitor', 'label': '백업 감시', 'status': 'unknown', 'codes': ['MONITOR_FAILED'] + ([code] if code else [])}
        if not code: monitor['error'] = type(error).__name__  # the kind of failure, never its text
        summary = {'schemaVersion': 1, 'checkedAt': lib.stamp(now), 'status': 'attention', 'components': [monitor],
                   'issues': [{'component': 'monitor', 'code': x} for x in monitor['codes']]}
        if args.notify: summary['notification'] = update_notifications(root, summary, lib, now, hermes=hermes_watching(now))
        lib.atomic_json(root / 'backup-health.json', summary)
        if sys.stdout: print(json.dumps(summary, ensure_ascii=False))
        return 1


if __name__ == '__main__':
    sys.exit(main())
