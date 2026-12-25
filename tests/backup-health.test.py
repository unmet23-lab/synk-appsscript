"""Backup alarms tested with synthetic receipts; no cloud writes or notifications."""
import contextlib
import ctypes
import datetime as dt
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import tempfile
import time
import unittest
import subprocess
import sys
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('health', REPO / 'tools' / 'backup-health.py')
health = importlib.util.module_from_spec(spec); spec.loader.exec_module(health)


def warehouse():
    # The backup tools live beside the common work copy. A worktree under D:\SYNK-worktrees (11-09) has none beside it, so the
    # common git folder names the work copy, the same way install-four-backups.ps1 finds it.
    common = subprocess.run(['git', '-C', str(REPO), 'rev-parse', '--path-format=absolute', '--git-common-dir'],
                            capture_output=True, text=True).stdout.strip()
    for root in (REPO.parent / 'SYNK_원본창고', Path(common).parent.parent / 'SYNK_원본창고' if common else None):
        if root and (root / '백업상태.py').is_file():
            return root
    return REPO.parent / 'SYNK_원본창고'


lib = health.load_legacy(warehouse())
ask_google = health.snapshot_rows


def setUpModule():
    # gather() also reads the settings of the work-backup app on this PC and asks Google for the company server's copies. Every test
    # starts from stand-ins whose last copy is never old, so neither the real app nor the network can change a result;
    # B2CopyTests and ServerDiskTests bring their own.
    health.snapshot_rows = lambda item: [{'status': 'READY', 'creationTimestamp': '2099-01-01T00:00:00Z', 'sourceDisk': 'disks/' + d} for d in item['disks']]
    global app_settings
    app_settings = tempfile.TemporaryDirectory()
    health.B2COPY['settings'] = Path(app_settings.name) / 'settings.json'
    health.B2COPY['settings'].write_text(json.dumps({'lastBackup': {'at': '2099-01-01T00:00:00Z', 'bytes': 1e9}}), encoding='utf-8')


def tearDownModule(): app_settings.cleanup(); health.snapshot_rows = ask_google


spec = importlib.util.spec_from_file_location('command', REPO / 'tools' / 'backup-command.py')
command = importlib.util.module_from_spec(spec); spec.loader.exec_module(command)


class HealthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 10, 18, 4, tzinfo=dt.timezone.utc)
        self.item = {'id': 'onedrive', 'receipt': 'receipt.json', 'maxAgeHours': 2, 'maxRunHours': 1}
        self.ok = {'status': 'healthy', 'lastSuccessAt': lib.stamp(self.now)}
        self.task = {'exists': True, 'enabled': True, 'result': 0}

    def tearDown(self): self.temp.cleanup()

    def evaluate(self, receipt, **kwargs):
        return health.evaluate(self.item, receipt, self.now, lib, kwargs.pop('task', self.task), **kwargs)

    def summary(self, state='failed'):
        return {'status': 'healthy' if state == 'healthy' else 'attention',
                'components': [{'id': 'onedrive', 'label': 'OneDrive', 'status': state, 'codes': ['FIXTURE_FAILED'] if state != 'healthy' else []}], 'issues': []}

    def test_recent_success_does_not_hide_disabled_schedule(self):
        row = self.evaluate(self.ok, task={'exists': True, 'enabled': False, 'result': 0})
        self.assertEqual(row['status'], 'attention')
        self.assertIn('SCHEDULE_MISSING_OR_DISABLED', row['codes'])

    @unittest.skipUnless(os.name == 'nt', 'exercises the Windows PowerShell helper')
    def test_task_status_batches_only_unambiguous_root_names(self):
        # The installed tasks need not include a root task sharing its name with a nested task.
        # Exercise both enumeration orders, plus a partial batch failure and a stale CIM object.
        fixture = self.root / 'mock-scheduler.ps1'
        fixture.write_text(r"""
param($Helper,$Config,$Mode)
$ErrorActionPreference = 'Stop'
$calls = [Collections.Generic.List[string]]::new()
function task($name,$path) {
    [pscustomobject]@{TaskName=$name; TaskPath=$path; Settings=@{Enabled=$true}; State='Ready'}
}
function Get-ScheduledTask([string[]]$TaskName) {
    if ($TaskName.Count -gt 1) {
        $calls.Add('batch')
        task 'Good' '\'
        if ($Mode -eq 'partial') { throw 'query interrupted' }
        task 'Other' '\'
        task 'Both' '\'; task 'Both' '\Nested\'
        task 'Reverse' '\Nested\'; task 'Reverse' '\'
        task 'Nested' '\Nested\'; task 'Stale' '\'
    } else {
        $name = $TaskName[0]
        $calls.Add("name:$name")
        if ($name -eq 'Missing') { return }
        if ($name -eq 'Nested') { task $name '\Nested\'; return }
        task $name '\'
        if ($name -in 'Both','Reverse') { task $name '\Nested\' }
    }
}
function Get-ScheduledTaskInfo($TaskName,$InputObject) {
    if ($InputObject) {
        $calls.Add('object:' + $InputObject.TaskName)
        if ($InputObject.TaskName -eq 'Stale') { throw 'task changed' }
    } else {
        $calls.Add("info:$TaskName")
        if ($Mode -eq 'nested-error' -and $TaskName -eq 'Nested') { throw 'root info missing' }
    }
    [pscustomobject]@{LastTaskResult=[uint32]2147946720; LastRunTime=[datetime]'1999-01-01'; NextRunTime=$null}
}
& $Helper -ConfigPath $Config
ConvertTo-Json -InputObject $calls.ToArray() -Compress
""", encoding='ascii')
        names = ['Good', 'Both', 'Reverse', 'Nested', 'Missing', 'Stale', 'good', 'Other']
        config = self.root / 'query.json'
        config.write_text(json.dumps({'components': [{'id': i, 'taskName': name}
                                                     for i, name in enumerate(names)]}), encoding='utf-8')
        args = ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
                str(fixture), str(REPO / 'tools' / 'backup-task-status.ps1'), str(config)]
        # A nested-only name can be listed while its original root-relative info request fails.
        failed = subprocess.run([*args, 'nested-error'], capture_output=True, timeout=45)
        self.assertEqual((failed.returncode, failed.stdout.strip()), (1, b''))
        self.assertIn(b'root info missing', failed.stderr)
        for mode in ('complete', 'partial'):
            with self.subTest(mode=mode):
                result = subprocess.run([*args, mode], check=True, capture_output=True, timeout=45)
                rows, calls = map(json.loads, result.stdout.decode('utf-8-sig').splitlines())
                self.assertEqual([row['id'] for row in rows], list(range(len(names))))
                self.assertEqual(rows[4], {'id': 4, 'exists': False})
                for index in (0, 1, 2, 3, 5, 6):
                    row = rows[index]
                    self.assertEqual((row['result'], row['lastRunAt'], row['nextRunAt']), (2147946720, None, None))
                self.assertEqual(calls.count('batch'), 1)
                self.assertEqual(calls.count('object:Other'), 1 if mode == 'complete' else 0)
                self.assertEqual([rows[i]['state'] for i in (1, 2)], ['System.Object[]'] * 2)
                for name in ('Both', 'Reverse', 'Nested', 'Stale'):
                    self.assertIn('info:' + name, calls)
                self.assertEqual(calls.count('object:Good'), 2 if mode == 'complete' else 0)
                if mode == 'partial':
                    self.assertIn('info:Good', calls)

    def test_new_scope_does_not_inherit_failure_from_before_installation(self):
        self.item['installedAt'] = lib.stamp(self.now)
        task = dict(self.task, result=1, state='Ready', lastRunAt=lib.stamp(self.now-dt.timedelta(hours=2)))
        self.assertEqual(self.evaluate(None, installed_at=self.now, task=task)['status'], 'pending')
        task['lastRunAt'] = lib.stamp(self.now+dt.timedelta(seconds=1))
        self.assertEqual(self.evaluate(None, installed_at=self.now, task=task)['status'], 'attention')

    def test_disabled_auxiliary_upload_schedule_is_visible(self):
        task=dict(self.task,auxiliaryTasks=[{'id':'gitarchive','exists':True,'enabled':False,'result':0}])
        row=self.evaluate(self.ok,task=task)
        self.assertEqual(row['status'],'attention')
        self.assertIn('SCHEDULE_MISSING_OR_DISABLED',row['codes'])

    def test_stale_success_and_never_ran_become_actionable(self):
        self.assertEqual(self.evaluate({'status':'success','lastSuccessAt':lib.stamp(self.now-dt.timedelta(hours=3))})['status'], 'missed')
        self.assertEqual(self.evaluate(None)['status'], 'unknown')
        self.assertEqual(self.evaluate(None, installed_at=self.now)['status'], 'pending')
        self.assertEqual(self.evaluate(None, installed_at=self.now-dt.timedelta(hours=3))['status'], 'unknown')

    def test_pending_does_not_reset_last_success_deadline(self):
        receipt = {'status':'pending','checkedAt':lib.stamp(self.now),'lastSuccessAt':lib.stamp(self.now-dt.timedelta(hours=3))}
        self.assertEqual(self.evaluate(receipt)['status'], 'missed')

    def test_running_dead_process_is_not_healthy(self):
        with patch.object(lib,'process_alive',return_value=False):
            self.assertEqual(self.evaluate({'status':'running','pid':999,'startedAt':lib.stamp(self.now),'heartbeatAt':lib.stamp(self.now)})['status'], 'interrupted')

    def ago(self, minutes): return self.now - dt.timedelta(minutes=minutes)

    def running(self, heartbeat, start=None, pid=999):
        return {'status': 'running', 'pid': pid, 'startedAt': lib.stamp(self.ago(start or heartbeat)), 'heartbeatAt': lib.stamp(self.ago(heartbeat))}

    @contextlib.contextmanager
    def live(self, started=180, alive=True):
        # The run's process is alive and was created `started` minutes ago.
        with patch.object(lib, 'process_alive', return_value=alive), \
             patch.object(health, 'process_started', return_value=self.ago(started) if started is not None else None):
            yield

    def test_suspended_time_is_left_out_of_the_heartbeat_age(self):
        # 10-20 12:01: the PC slept 46 minutes while the OneDrive run waited on one long call, then it wrote again.
        receipt, slept = self.running(40), [(self.ago(38), self.ago(2))]
        with self.live():
            row = self.evaluate(receipt, suspended=slept)
            self.assertEqual((row['status'], row['codes'], row['suspendedSinceHeartbeatSeconds']), ('running', [], 36 * 60))
            # Without the record, or with no sleep in it, the wall clock judges as before.
            for record in (None, []):
                row = self.evaluate(receipt, suspended=record)
                self.assertEqual((row['status'], row['codes']), ('interrupted', ['PROCESS_OR_HEARTBEAT_MISSING']))
            # null marks a record that could not be read, 0 one with no sleep in it; only running receipts carry it.
            self.assertIsNone(self.evaluate(receipt)['suspendedSinceHeartbeatSeconds']); self.assertEqual(row['suspendedSinceHeartbeatSeconds'], 0)
            self.assertNotIn('suspendedSinceHeartbeatSeconds', self.evaluate(self.ok, suspended=slept))
            # A sleep shorter than the gap, before the heartbeat, or after this check took its time (the PC slept during the
            # check and the record was read on waking) does not hide a run that stopped writing.
            for spans in ([(self.ago(30), self.ago(20))], [(self.ago(70), self.ago(41))], [(self.ago(-1), self.ago(-40))]):
                self.assertEqual(self.evaluate(receipt, suspended=spans)['codes'], ['PROCESS_OR_HEARTBEAT_MISSING'])
        with self.live(alive=False):
            self.assertEqual(self.evaluate(receipt, suspended=slept)['codes'], ['PROCESS_OR_HEARTBEAT_MISSING'])

    def test_suspended_time_is_left_out_of_the_run_length(self):
        receipt = self.running(1, start=90)  # the fixture limit is one hour
        with self.live():
            self.assertEqual(self.evaluate(receipt, suspended=[(self.ago(80), self.ago(40))])['status'], 'running')
            self.assertEqual(self.evaluate(receipt, suspended=[(self.ago(80), self.ago(65))])['codes'], ['RUN_OVERRUN'])
            self.assertEqual(self.evaluate(receipt, suspended=[])['codes'], ['RUN_OVERRUN'])

    def test_backup_age_counts_the_time_the_pc_was_awake(self):
        # A lid closed overnight: OneDrive (2 hours) last succeeded 9 hours ago, 7 awake minutes of them, and the first
        # check after waking must not report 「최신 백업 지연」 before its next half-hour run.
        receipt, night, calls = {'status': 'success', 'lastSuccessAt': lib.stamp(self.ago(540))}, [(self.ago(538), self.ago(5))], []
        record = lambda spans: lambda: calls.append(1) or spans
        row = self.evaluate(receipt, suspended=record(night))
        self.assertEqual((row['status'], row['codes'], calls), ('healthy', [], [1]))
        # Without the record, with no sleep, with more than 2 awake hours, or with the sleep before the success: reported.
        for spans in (None, [], [(self.ago(538), self.ago(180))], [(self.ago(600), self.ago(541))]):
            with self.subTest(spans=spans):
                self.assertEqual(self.evaluate(receipt, suspended=spans)['codes'], ['BACKUP_STALE'])
        calls.clear()  # a fresh success never reads the System log
        self.assertEqual((self.evaluate(self.ok, suspended=record(night))['status'], calls), ('healthy', []))
        # A scope installed before the sleep waits as many awake hours for its first receipt.
        self.assertEqual(self.evaluate(None, installed_at=self.ago(540), suspended=night)['status'], 'pending')
        self.assertEqual(self.evaluate(None, installed_at=self.ago(540))['codes'], ['RECEIPT_MISSING'])

    def kst(self, day, hour): return dt.datetime(2026, 10, day, hour, tzinfo=lib.KST)

    def test_daily_run_counts_awake_hours_after_its_time(self):
        # Asleep 04:00–12:00: the 05:30 run starts on waking, and 13:00 is one awake hour after its time (6 allowed).
        self.item.update(id='server', maxAgeHours=36); self.now = self.kst(18, 13)
        receipt = {'status': 'success', 'lastSuccessAt': lib.stamp(self.kst(17, 6))}
        for spans, codes in (([(self.kst(18, 4), self.kst(18, 12))], []), (None, ['DAILY_RUN_MISSED']), ([], ['DAILY_RUN_MISSED']),
                             ([(self.kst(18, 4), self.kst(18, 6))], ['DAILY_RUN_MISSED'])):  # awake since 06:00: 7 hours
            with self.subTest(spans=spans):
                self.assertEqual(self.evaluate(receipt, suspended=spans)['codes'], codes)

    def test_server_missed_by_its_own_rule_is_asked_again_without_the_sleep(self):
        # 백업상태.py says 'missed' 6 wall-clock hours after the 05:30 run; asked at the same awake time it is not.
        config = {'components': [{'id': 'server', 'receipt': 'backup-status.json', 'maxAgeHours': 36, 'maxRunHours': 6}]}
        tasks = {'server': {'exists': True, 'enabled': True, 'result': 0}}
        lib.atomic_json(self.root / 'backup-status.json', {'status': 'success', 'lastSuccessAt': lib.stamp(self.kst(17, 6))})
        real = lib.derive_status  # this PC's stop file and backup key left out
        summary = lambda root, at=None: real(lib.read_json(Path(root) / 'backup-status.json'), {}, at)
        def server(spans, answer=summary):
            with patch.object(lib, 'local_summary', side_effect=answer):
                return health.gather(self.root, lib, config, tasks, self.kst(18, 13), lambda: spans)['components'][0]
        row = server([(self.kst(18, 4), self.kst(18, 12))])
        self.assertEqual((row['status'], row['codes']), ('healthy', []))
        for spans in (None, [], [(self.kst(18, 4), self.kst(18, 6))]):
            with self.subTest(spans=spans):
                self.assertEqual(server(spans)['codes'], ['BACKUP_MISSED'])
        # The second answer may only clear the wall-clock 'missed', never turn it into another state.
        answers = iter([None, {'status': 'running', 'issues': []}])
        self.assertEqual(server([(self.kst(18, 4), self.kst(18, 12))], lambda root, at: next(answers) or summary(root, at))['codes'],
                         ['BACKUP_MISSED'])

    def test_sleep_record_reaches_past_the_longest_age_judged(self):
        # The weekly archive check allows 8 days; sleep older than the record stays in the ages (stricter).
        window = int(re.search(r'timediff\(@SystemTime\) <= (\d+)', health.SUSPEND_QUERY).group(1))
        self.assertGreaterEqual(window, 8 * 24 * 3600 * 1000)

    def test_sleep_from_before_the_process_started_is_not_taken_off(self):
        # A shutdown with fast startup also resumes from hibernation but ends every program; a later process with the
        # dead run's id did not sleep through that gap. Without the process start time nothing is taken off.
        receipt, slept = self.running(40), [(self.ago(38), self.ago(2))]
        for started in (1, 37, None):
            with self.subTest(started=started), self.live(started):
                self.assertEqual(self.evaluate(receipt, suspended=slept)['codes'], ['PROCESS_OR_HEARTBEAT_MISSING'])
        for started in (38, 45):
            with self.subTest(started=started), self.live(started):
                self.assertEqual(self.evaluate(receipt, suspended=slept)['status'], 'running')

    def test_server_run_is_judged_by_its_own_rule_without_the_suspended_time(self):
        # 백업상태.py says interrupted after 10 wall-clock minutes; it is asked again with the sleep moved out.
        config = {'components': [{'id': 'server', 'receipt': 'backup-status.json', 'maxAgeHours': 36, 'maxRunHours': 6}]}
        tasks = {'server': {'exists': True, 'enabled': True, 'result': 0}}
        def server(heartbeat, spans):
            lib.atomic_json(self.root / 'backup-status.json', self.running(heartbeat, start=60, pid=os.getpid()))
            calls = []
            summary = health.gather(self.root, lib, config, tasks, self.now, lambda: calls.append(1) or spans)
            return summary['components'][0], calls
        with self.live():
            row, calls = server(20, [(self.ago(18), self.ago(3))])
            self.assertEqual((row['status'], row['codes'], calls), ('running', [], [1]))
            for spans in (None, [], [(self.ago(18), self.ago(12))]):  # 14 awake minutes are more than its 10
                with self.subTest(spans=spans):
                    self.assertEqual(server(20, spans)[0]['codes'], ['BACKUP_INTERRUPTED'])
        with self.live(alive=False):
            self.assertEqual(server(20, [(self.ago(18), self.ago(3))])[0]['codes'], ['BACKUP_INTERRUPTED'])
        # The second answer may only clear the wall-clock interruption, never turn it into another state.
        real, answers = lib.derive_status, iter([None, {'status': 'paused', 'issues': [{'code': 'BACKUP_STOPPED'}]}])
        with self.live(), patch.object(lib, 'derive_status', side_effect=lambda *a, **k: next(answers) or real(*a, **k)):
            self.assertEqual(server(20, [(self.ago(18), self.ago(3))])[0]['codes'], ['BACKUP_INTERRUPTED'])
        # Nothing running: the System log is not read.
        lib.atomic_json(self.root / 'backup-status.json', {'status': 'success', 'lastSuccessAt': lib.stamp(self.now)})
        calls = []
        health.gather(self.root, lib, config, tasks, self.now, lambda: calls.append(1))
        self.assertEqual(calls, [])

    def test_sleep_record_is_the_resume_spans_of_the_system_log(self):
        def event(reason, old, new, computer='Guts'):
            return ("<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System>"
                    f"<Provider Name='Microsoft-Windows-Kernel-General'/><EventID>1</EventID><Computer>{computer}</Computer></System>"
                    f"<EventData><Data Name='NewTime'>{new}</Data><Data Name='OldTime'>{old}</Data>"
                    f"<Data Name='Reason'>{reason}</Data><Data Name='CmosTime'>{new}</Data></EventData></Event>")
        out = ''.join([  # newest first, as /rd:true gives them; wevtutil writes the ANSI code page
            event(2, '2026-10-20T07:28:55.8785610Z', '2026-10-20T08:13:00.5000000Z', '작업용-노트북'),
            event(1, '2026-10-20T04:00:00.0000000Z', '2026-10-20T04:30:00.0000000Z'),  # set by a program
            event(2, 'broken', '2026-10-20T04:10:00.5000000Z'),
            event(2, '2026-10-20T03:10:00.0000000Z', '2026-10-20T03:50:00.0000000Z'),  # overlaps the next one
            event(2, '2026-10-20T03:01:59.5301968Z', '2026-10-20T03:47:31.5000000Z'),
            event(2, '2026-10-20T03:01:30.6355543Z', '2026-10-20T03:01:29.5000000Z'),  # just before that sleep
        ]).encode('cp949')
        seen = {}
        def run(args, **kwargs):
            seen.update(args=args, **kwargs)
            return subprocess.CompletedProcess(args, 0, out, b'')
        t = lambda value: dt.datetime.fromisoformat('2026-10-20T' + value + '+00:00')
        self.assertEqual(health.suspensions(run), [(t('03:01:59.530196'), t('03:50:00')), (t('07:28:55.878561'), t('08:13:00.5'))])
        self.assertEqual((seen['args'][:2], seen['args'][3], seen['timeout']), (['wevtutil.exe', 'qe'], '/q:' + health.SUSPEND_QUERY, 20))
        # Normal CPU priority like the schedule query: right after a wake the below-normal task could not read it in time.
        self.assertEqual(seen['creationflags'], health.HELPER_FLAGS)
        self.assertEqual(health.suspensions(lambda *_, **__: subprocess.CompletedProcess([], 0, b'', b'')), [])
        # A failed, slow or broken query is no record, so the wall clock judges.
        def slow(*_, **__): raise subprocess.TimeoutExpired('wevtutil.exe', 20)
        for result in (subprocess.CompletedProcess([], 15007, b'', b''), subprocess.CompletedProcess([], 0, b'<Event', b'')):
            self.assertIsNone(health.suspensions(lambda *_, **__: result))
        self.assertIsNone(health.suspensions(slow))

    @unittest.skipUnless(os.name == 'nt', 'Windows System log and clocks')
    def test_this_pc_gives_its_sleep_record_and_process_start(self):
        now = dt.datetime.now(dt.timezone.utc)
        spans = health.suspensions()
        self.assertIsInstance(spans, list)  # None here would leave every run on the wall clock
        self.assertTrue(all(a < b <= now + dt.timedelta(minutes=1) for a, b in spans))
        self.assertEqual(spans, sorted(spans)); self.assertTrue(all(x[1] < y[0] for x, y in zip(spans, spans[1:])))
        self.assertTrue(now - dt.timedelta(days=1) < health.process_started(os.getpid()) <= now)
        self.assertIsNone(health.process_started(0)); self.assertGreaterEqual(health.suspended_seconds(), 0)

    def main_once(self, attempts, asleep):
        # main() with check() raising or returning as listed and the PC's suspended seconds as listed.
        attempts, calls = list(attempts), []
        def check(root, lib_, now):
            calls.append(now); outcome = attempts.pop(0)
            if isinstance(outcome, Exception): raise outcome
            return outcome
        with patch.object(health, 'load_legacy', return_value=lib), patch.object(health, 'check', side_effect=check), \
             patch.object(health, 'suspended_seconds', side_effect=list(asleep)), \
             patch.object(sys, 'argv', ['backup-health.py', '--root', str(self.root)]), contextlib.redirect_stdout(io.StringIO()):
            code = health.main()
        return code, len(calls), lib.read_json(self.root / 'backup-health.json')

    def test_check_the_pc_slept_through_runs_once_more(self):
        # 10-20 14:02: the check began while the PC was going to sleep and failed 4 seconds after it woke.
        healthy = {'schemaVersion': 1, 'status': 'healthy', 'components': [], 'issues': []}
        code, calls, written = self.main_once([RuntimeError('SCHEDULE_QUERY_FAILED'), healthy], [100.0, 291.0])
        self.assertEqual((code, calls, written['status']), (0, 2, 'healthy'))
        # Awake all along, failing again, or with no clock: the failure is reported as before.
        for attempts, asleep in (([RuntimeError('X')], [100.0, 100.5]), ([RuntimeError('X'), RuntimeError('X')], [100.0, 291.0]),
                                 ([RuntimeError('X')], [None, None])):
            with self.subTest(asleep=asleep):
                code, calls, written = self.main_once(attempts, asleep)
                self.assertEqual((code, calls, written['issues']), (1, len(attempts), [{'component': 'monitor', 'code': 'MONITOR_FAILED'}]))

    def notified_main(self, outcome, at, sent):
        # main() --notify once at `at`, with check() raising or returning `outcome`; delivered titles go to `sent`.
        real = health.update_notifications
        def notify(root, summary, lib_, now, hermes=False):
            return real(root, summary, lib_, now, lambda r, event, l: sent.append(event['title']) or {'accepted': True}, hermes=hermes)
        def check(*_):
            if isinstance(outcome, Exception): raise outcome
            return json.loads(json.dumps(outcome))
        # This PC's real Hermes monitor must not decide the result: without it the PC notice is sent.
        with patch.object(health, 'hermes_watching', return_value=False), \
             patch.object(health, 'load_legacy', return_value=lib), patch.object(health, 'check', side_effect=check), \
             patch.object(lib, 'utcnow', return_value=at), patch.object(health, 'suspended_seconds', return_value=5.0), \
             patch.object(health, 'update_notifications', side_effect=notify), \
             patch.object(sys, 'argv', ['backup-health.py', '--root', str(self.root), '--notify']), contextlib.redirect_stdout(io.StringIO()):
            code = health.main()
        return code, lib.read_json(self.root / 'backup-health.json')

    def test_one_schedule_query_that_does_not_answer_waits_for_the_next_check(self):
        # 10-20 18:47 and 19:17: with the CPU full the query passed its 45 s once; 19:02 answered again.
        # Checks run a round apart, 3 hours since 12-02 (15 minutes before): 12-05 07:02 timed out the same way.
        healthy = {'schemaVersion': 1, 'checkedAt': lib.stamp(self.now), 'status': 'healthy', 'issues': [],
                   'components': [{'id': 'onedrive', 'label': 'OneDrive', 'status': 'healthy', 'codes': []}]}
        timeout, sent, at = health.CheckError('SCHEDULE_QUERY_TIMEOUT'), [], lambda rounds: self.now + rounds * health.MONITOR_INTERVAL
        self.notified_main(healthy, at(0), sent)
        state = (self.root / 'backup-notification-state.json').read_bytes()
        code, written = self.notified_main(timeout, at(1), sent)
        # Not reported: the last result stays with this attempt beside it, and the notification state is untouched.
        self.assertEqual((code, sent), (1, []))
        self.assertEqual(written, dict(healthy, notification=written['notification'],
                         lastAttempt={'at': lib.stamp(at(1)), 'codes': ['MONITOR_FAILED', 'SCHEDULE_QUERY_TIMEOUT']}))
        self.assertEqual((self.root / 'backup-notification-state.json').read_bytes(), state)
        # The check after it also fails: reported as before, now with the reason.
        code, written = self.notified_main(timeout, at(2), sent)
        self.assertEqual((code, sent), (1, ['SYNK 백업 확인 필요']))
        self.assertEqual(written['components'][0]['codes'], ['MONITOR_FAILED', 'SCHEDULE_QUERY_TIMEOUT'])
        self.assertEqual(written['issues'], [{'component': 'monitor', 'code': 'MONITOR_FAILED'},
                                             {'component': 'monitor', 'code': 'SCHEDULE_QUERY_TIMEOUT'}])
        code, written = self.notified_main(timeout, at(3), sent)  # still failing: kept as a failure, no second notice
        self.assertEqual((written['checkedAt'], 'lastAttempt' in written, sent), (lib.stamp(at(3)), False, ['SYNK 백업 확인 필요']))
        self.notified_main(healthy, at(4), sent)
        self.assertEqual(sent, ['SYNK 백업 확인 필요', 'SYNK 백업 정상 복구'])
        # Failing and answering in turn never reports; neither does a failure after the PC slept past two rounds.
        slept = at(7) + 2 * health.MONITOR_INTERVAL + dt.timedelta(minutes=41)
        for when, outcome in ((at(5), timeout), (at(6), healthy), (at(7), health.CheckError('SCHEDULE_QUERY_FAILED')),
                              (slept, health.CheckError('SCHEDULE_QUERY_UNREADABLE'))):
            self.assertEqual(self.notified_main(outcome, when, sent)[0], 1 if outcome is not healthy else 0)
        self.assertEqual(len(sent), 2)

    def test_a_round_is_the_interval_the_installer_gives_the_monitor_task(self):
        # 12-02 stretched 「SYNK 백업 상태 확인」 from 15 minutes to 3 hours, and two rounds stayed 40 minutes.
        installer = (REPO / 'tools' / 'install-four-backups.ps1').read_text(encoding='utf-8-sig')
        minutes = int(re.search(r'^\$monitorMinutes = (\d+)\s*$', installer, re.M).group(1))
        self.assertEqual(health.MONITOR_INTERVAL, dt.timedelta(minutes=minutes))
        self.assertEqual(health.FAILURE_ROUNDS, 2 * health.MONITOR_INTERVAL + dt.timedelta(minutes=40))

    def test_a_round_lands_just_before_the_morning_check(self):
        # 12-05: rounds at 07:02 and 10:02 left the 09:00 morning check reading the 04:20 daily backup a day late.
        def clock(name, pattern):
            hour, minute = re.search(pattern, (REPO / 'tools' / name).read_text(encoding='utf-8-sig'), re.M).groups()
            return int(hour) * 60 + int(minute)
        anchor = clock('install-four-backups.ps1', r"^\$monitorAnchor = '(\d\d):(\d\d)'\s*$")
        morning = clock('아침점검설치.ps1', r"^\s*\[string\]\$DailyAt = '(\d\d):(\d\d)'")
        lead = (morning - anchor) % (health.MONITOR_INTERVAL // dt.timedelta(minutes=1))
        self.assertTrue(5 <= lead <= 20, f'a round runs {lead} minutes before the morning check')

    def test_a_monitor_without_a_previous_result_or_failing_otherwise_reports_at_once(self):
        sent = []
        code, written = self.notified_main(health.CheckError('SCHEDULE_QUERY_TIMEOUT'), self.now, sent)
        self.assertEqual((code, sent, written['components'][0]['codes']), (1, ['SYNK 백업 확인 필요'], ['MONITOR_FAILED', 'SCHEDULE_QUERY_TIMEOUT']))
        (self.root / 'backup-health.json').write_text('{broken', encoding='utf-8')
        code, written = self.notified_main(health.CheckError('SCHEDULE_QUERY_TIMEOUT'), self.now + dt.timedelta(hours=3), sent)
        self.assertEqual((code, written['checkedAt'], written['status'], 'lastAttempt' in written),
                         (1, lib.stamp(self.now + dt.timedelta(hours=3)), 'attention', False))
        healthy = {'schemaVersion': 1, 'status': 'healthy', 'components': [], 'issues': []}
        for error, codes in ((health.CheckError('BACKUP_HEALTH_CONFIG_MISSING'), ['MONITOR_FAILED', 'BACKUP_HEALTH_CONFIG_MISSING']),
                             (KeyError('SECRET=value'), ['MONITOR_FAILED'])):
            with self.subTest(error=type(error).__name__):
                self.notified_main(healthy, self.now, [])
                code, written = self.notified_main(error, self.now + dt.timedelta(minutes=15), sent)
                self.assertEqual((code, written['components'][0]['codes']), (1, codes))
                self.assertNotIn('SECRET', json.dumps(written))
        self.assertEqual(written['components'][0]['error'], 'KeyError')  # the kind of failure only

    def test_schedule_query_keeps_a_code_for_why_it_did_not_answer(self):
        config = self.root / 'backup-health-config.json'
        config.write_text(json.dumps({'components': []}), encoding='utf-8')
        def query(outcome):
            seen = {}
            def run(args, **kwargs):
                seen.update(kwargs, path=Path(args[args.index('-ConfigPath') + 1]))
                if isinstance(outcome, BaseException): raise outcome
                return subprocess.CompletedProcess(args, *outcome)
            with patch.object(health.subprocess, 'run', side_effect=run):
                try:
                    return health.task_snapshot(config, (health.SPACE_GUARD,)), seen
                except health.CheckError as error:
                    return error.args[0], seen
                finally:
                    self.assertFalse(seen['path'].exists())  # the temporary copy is gone either way
        for outcome, expected in ((subprocess.TimeoutExpired('powershell.exe', 45), 'SCHEDULE_QUERY_TIMEOUT'),
                                  (OSError('no powershell'), 'SCHEDULE_QUERY_FAILED'), ((1, b'', b'boom'), 'SCHEDULE_QUERY_FAILED'),
                                  ((0, b'not json', b''), 'SCHEDULE_QUERY_UNREADABLE'), ((0, b'{"id": "space"}', b''), 'SCHEDULE_QUERY_UNREADABLE'),
                                  ((0, b'[{"exists": false}]', b''), 'SCHEDULE_QUERY_UNREADABLE')):
            with self.subTest(expected=expected, outcome=repr(outcome)[:40]):
                self.assertEqual(query(outcome)[0], expected)
        tasks, seen = query((0, json.dumps([{'id': 'space', 'exists': False}]).encode(), b''))
        self.assertEqual((tasks, seen['timeout'], seen['creationflags']), ({'space': {'id': 'space', 'exists': False}}, 45, health.HELPER_FLAGS))
        # The notification starts the same way.
        with patch.object(health.subprocess, 'run', side_effect=lambda args, **kwargs: seen.update(kwargs) or
                          subprocess.CompletedProcess(args, 0, b'{"accepted": true}', b'')):
            health.deliver(self.root, {'id': 'a' * 64}, lib)
        self.assertEqual((seen['timeout'], seen['creationflags']), (20, health.HELPER_FLAGS))

    @unittest.skipUnless(os.name == 'nt', 'Windows priority classes')
    def test_helper_processes_get_normal_cpu_priority_under_the_below_normal_task(self):
        # The scheduled task runs at priority 7 (below normal); a child takes that class unless it asks for another.
        child = ("import ctypes; k = ctypes.WinDLL('kernel32'); k.GetCurrentProcess.restype = ctypes.c_void_p; "
                 "k.GetPriorityClass.argtypes = [ctypes.c_void_p]; print(k.GetPriorityClass(k.GetCurrentProcess()))")
        parent = ("import subprocess, sys; print(subprocess.run([sys.executable, '-c', sys.argv[2]], capture_output=True, "
                  "creationflags=int(sys.argv[1])).stdout.decode().strip())")
        for flags, expected in ((health.HELPER_FLAGS, 0x20), (0x08000000, 0x4000)):
            with self.subTest(flags=hex(flags)):
                result = subprocess.run([sys.executable, '-c', parent, str(flags), child], capture_output=True, timeout=60,
                                        creationflags=0x4000 | 0x08000000)
                self.assertEqual(int(result.stdout.split()[-1]), expected)
        self.assertTrue(health.HELPER_FLAGS & 0x08000000)  # still no console window every 15 minutes

    def test_onedrive_normal_sync_pending_is_not_immediate_failure(self):
        task={'exists':True,'enabled':True,'result':2,'lastRunAt':lib.stamp(self.now)}
        self.assertEqual(self.evaluate({'status':'pending'},task=task,installed_at=self.now)['status'],'pending')

    def test_onedrive_waiting_for_a_protected_source_archive_is_pending_not_an_alert(self):
        # 11-03: 보호 원본이 암호문 보관을 기다리는 회차(onedrive-backup.cjs, 종료 2). 평문 사본은 다 확인돼 마지막 성공 시각이 새롭다.
        task={'exists':True,'enabled':True,'result':2,'state':'Ready','lastRunAt':lib.stamp(self.now)}
        receipt={'status':'pending','exitCode':2,'checkedAt':lib.stamp(self.now),'lastSuccessAt':lib.stamp(self.now),
                 'protectedSources':[{'source':'C:/x/note.md','reason':'binary-control-bytes','preservedBy':'unconfirmed',
                                      'awaiting':{'since':lib.stamp(self.now-dt.timedelta(hours=3)),'runs':6}}]}
        row=self.evaluate(receipt,task=task,installed_at=self.now-dt.timedelta(days=1))
        self.assertEqual((row['status'], row['codes']), ('pending', []))
        # 기한을 넘기면 OneDrive가 failed(종료 1)로 쓰고, 감시는 예전처럼 알린다.
        failed=dict(receipt, status='failed', exitCode=1, error='previously-backed-source-now-protected')
        row=self.evaluate(failed,task=dict(task,result=1),installed_at=self.now-dt.timedelta(days=1))
        self.assertIn(row['status'], ('failed', 'attention'))

    def test_intentional_pause_is_not_overridden_by_old_task_failure(self):
        task={'exists':True,'enabled':True,'result':1,'lastRunAt':lib.stamp(self.now-dt.timedelta(hours=1))}
        row=self.evaluate({'status':'paused','issues':[{'code':'BACKUP_STOPPED'}]},task=task)
        self.assertEqual(row['status'],'paused')
        self.assertNotIn('SCHEDULE_LAST_RUN_FAILED',row['codes'])

    def test_task_failure_cleared_only_by_later_verified_success(self):
        task = {'exists':True,'enabled':True,'result':1,'lastRunAt':lib.stamp(self.now)}
        receipt = {'status':'success','lastSuccessAt':lib.stamp(self.now-dt.timedelta(minutes=1))}
        self.assertEqual(self.evaluate(receipt,task=task)['status'],'attention')
        receipt['lastSuccessAt']=lib.stamp(self.now+dt.timedelta(minutes=1))
        self.assertEqual(self.evaluate(receipt,task=task)['status'],'healthy')

    def test_repair_requires_exact_run_failed_steps_and_all_success(self):
        self.item['id']='server'
        receipt={'runId':'a','status':'partial_failure','finishedAt':lib.stamp(self.now-dt.timedelta(minutes=1)), 'steps':[{'id':'talk','status':'failed'}]}
        repair={'status':'success','repairOfRunId':'other','finishedAt':lib.stamp(self.now),'repairedStepIds':['talk'],'steps':[{'status':'success'}]}
        self.assertEqual(self.evaluate(receipt,repair=repair)['status'],'partial_failure')
        repair['repairOfRunId']='a';repair['repairedStepIds']=[]
        self.assertEqual(self.evaluate(receipt,repair=repair)['status'],'partial_failure')
        repair['repairedStepIds']=['talk'];repair['steps']=[{'status':'failed'}]
        self.assertEqual(self.evaluate(receipt,repair=repair)['status'],'partial_failure')
        repair['steps']=[{'status':'success'}]
        self.assertTrue(self.evaluate(receipt,repair=repair)['repaired'])
        receipt['steps'].append({'id':'uncompleted','status':'running'})
        self.assertFalse(self.evaluate(receipt,repair=repair)['repaired'])

    def test_repaired_daily_run_does_not_hide_tomorrows_missed_run(self):
        self.item.update(id='server',maxAgeHours=36)
        yesterday=self.now-dt.timedelta(hours=24)
        self.assertIn('DAILY_RUN_MISSED',self.evaluate({'status':'success','lastSuccessAt':lib.stamp(yesterday)})['codes'])

    def test_old_repair_never_clears_current_operational_block(self):
        self.item.update(id='server',maxAgeHours=36)
        repair={'status':'success','repairOfRunId':'a','finishedAt':lib.stamp(self.now),
                'repairedStepIds':['talk'],'steps':[{'status':'success'}]}
        for status, code in [('blocked','BACKUP_PUBLIC_KEY_MISSING'),('paused','BACKUP_STOPPED')]:
            with self.subTest(status=status):
                receipt={'runId':'a','status':status,'issues':[{'code':code}],
                         'finishedAt':lib.stamp(self.now-dt.timedelta(minutes=1)),
                         'steps':[{'id':'talk','status':'failed'}]}
                row=self.evaluate(receipt,repair=repair)
                self.assertEqual(row['status'],status)
                self.assertIn(code,row['codes'])
                self.assertFalse(row['repaired'])

    def test_late_partial_repair_preserves_original_data_age(self):
        self.item.update(id='server',maxAgeHours=36)
        original=self.now-dt.timedelta(hours=32)
        receipt={'runId':'a','status':'partial_failure','startedAt':lib.stamp(original),
                 'finishedAt':lib.stamp(original+dt.timedelta(hours=5)),
                 'steps':[{'id':'talk','status':'failed'}]}
        repair={'status':'success','repairOfRunId':'a','finishedAt':lib.stamp(self.now),
                'repairedStepIds':['talk'],'steps':[{'status':'success'}]}
        row=self.evaluate(receipt,repair=repair,task={'exists':True,'enabled':True,'result':1,'lastRunAt':lib.stamp(original)})
        self.assertTrue(row['repaired'])
        self.assertEqual(row['lastSuccessAt'],lib.stamp(original))
        self.assertEqual(row['repairedAt'],lib.stamp(self.now))
        self.assertIn('DAILY_RUN_MISSED',row['codes'])
        self.assertNotIn('SCHEDULE_LAST_RUN_FAILED',row['codes'])

    def test_failed_delivery_retries_and_success_deduplicates(self):
        calls=[]
        def fail(*args): calls.append(1);return {'accepted':False}
        def success(*args): calls.append(1);return {'accepted':True}
        health.update_notifications(self.root,self.summary(),lib,self.now,fail)
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(minutes=15),success)
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(minutes=30),success)
        self.assertEqual(len(calls),2)
        state=lib.read_json(self.root/'backup-notification-state.json')
        self.assertIsNone(state['pendingEvent'])

    def test_hermes_watching_sends_nothing_and_the_fallback_comes_once_it_stops(self):
        calls=[];sender=lambda *_:calls.append(1) or {'accepted':True}
        result=health.update_notifications(self.root,self.summary(),lib,self.now,sender,hermes=True)
        self.assertEqual((calls,result['skipped'],result['accepted']),([],'HERMES_WATCHING',None))
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(minutes=15),sender,hermes=True)
        self.assertEqual(calls,[])
        # The monitor stopped while the same failure is still open: the PC notice is the fallback, once.
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(minutes=30),sender)
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(minutes=45),sender)
        self.assertEqual(len(calls),1)

    def test_failure_solved_while_hermes_watched_gets_a_recovery_notice_only_if_a_warning_was_shown(self):
        calls=[];sender=lambda *_:calls.append(1) or {'accepted':True}
        # Never shown on the PC (Telegram had it): solving it shows nothing there, now or later.
        health.update_notifications(self.root,self.summary(),lib,self.now,sender,hermes=True)
        health.update_notifications(self.root,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=15),sender,hermes=True)
        health.update_notifications(self.root,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=30),sender)
        self.assertEqual(calls,[])
        self.assertFalse(lib.read_json(self.root/'backup-notification-state.json')['hasUnresolved'])
        # A fallback warning was shown while the monitor was stopped: its recovery notice still comes.
        other=self.root/'shown';other.mkdir()
        health.update_notifications(other,self.summary(),lib,self.now,sender)
        health.update_notifications(other,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=15),sender,hermes=True)
        health.update_notifications(other,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=30),sender,hermes=True)
        self.assertEqual(len(calls),2)
        self.assertFalse(lib.read_json(other/'backup-notification-state.json')['hasUnresolved'])

    def test_hermes_watching_needs_a_recent_ok_round(self):
        path=self.root/'health.json'
        self.assertFalse(health.hermes_watching(self.now,path))
        for checked,state,expected in ((self.now-dt.timedelta(minutes=6),'ok',True),(self.now-dt.timedelta(minutes=25),'ok',False),
                                       (self.now-dt.timedelta(minutes=1),'source_contract_changed',False),(self.now+dt.timedelta(hours=2),'ok',False)):
            path.write_text(json.dumps({'checkedAt':checked.isoformat(),'status':state,'noAgent':True}),encoding='utf-8')
            self.assertEqual(health.hermes_watching(self.now,path),expected,(checked,state))
        path.write_text('{"checkedAt":"2026-10-18T03:59:00","status":"ok"}',encoding='utf-8')
        self.assertFalse(health.hermes_watching(self.now,path),'a time without zone is not trusted')

    def test_recovery_notification_failure_retries(self):
        success=lambda *_:{'accepted':True}
        health.update_notifications(self.root,self.summary(),lib,self.now,success)
        health.update_notifications(self.root,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=1),lambda *_:{'accepted':False})
        calls=[]
        health.update_notifications(self.root,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=2),lambda *_:calls.append(1) or {'accepted':True})
        self.assertEqual(len(calls),1)

    def test_resolved_failure_is_not_retried_during_normal_pending(self):
        health.update_notifications(self.root,self.summary(),lib,self.now,lambda *_:{'accepted':False})
        pending={'status':'pending','components':[{'id':'onedrive','label':'OneDrive','status':'pending','codes':[]}],'issues':[]}
        calls=[];sender=lambda *_:calls.append(1) or {'accepted':True}
        health.update_notifications(self.root,pending,lib,self.now+dt.timedelta(minutes=1),sender)
        self.assertEqual(calls,[])
        # The failure was never shown, so its recovery is not announced either (10-20 18:47).
        health.update_notifications(self.root,self.summary('healthy'),lib,self.now+dt.timedelta(minutes=2),sender)
        self.assertEqual(calls,[])

    def test_recovery_is_announced_only_after_a_failure_notice_was_shown(self):
        def run(steps):
            sent = []
            for minute, (state, accepted) in enumerate(steps):
                health.update_notifications(self.root, self.summary(state), lib, self.now + dt.timedelta(minutes=minute),
                                            lambda root, event, _: sent.append(event['title']) or {'accepted': accepted})
            return sent
        shown = run([('failed', True), ('healthy', True)])
        self.assertEqual(shown, ['SYNK 백업 확인 필요', 'SYNK 백업 정상 복구'])
        (self.root / 'backup-notification-state.json').unlink()
        # Shown once, then a changed failure that was not delivered: the owner still waits for the recovery.
        self.assertEqual(run([('failed', True), ('attention', False), ('healthy', True)])[-1], 'SYNK 백업 정상 복구')
        (self.root / 'backup-notification-state.json').unlink()
        self.assertEqual(run([('failed', False), ('failed', False), ('healthy', True)]), ['SYNK 백업 확인 필요'] * 2)
        state = lib.read_json(self.root / 'backup-notification-state.json')
        self.assertEqual((state['hasUnresolved'], state['pendingEvent'], state['schemaVersion']), (False, None, 2))

    def test_state_from_before_reads_the_last_delivered_notice(self):
        # Until 10-20 any failure set hasUnresolved; the live state then had it after the undelivered 18:47 failure.
        saved = {'healthy': 'a' * 64, 'attention': 'b' * 64}
        for status, event_id in saved.items():
            lib.atomic_json(self.root / '상태' / '알림' / (event_id + '.json'), {'id': event_id, 'status': status})
        def recovery(event_id, **state):
            lib.atomic_json(self.root / 'backup-notification-state.json', dict({'lastDeliveredEventId': event_id,
                'fingerprint': 'old', 'hasUnresolved': True, 'pendingEvent': None}, **state))
            sent = []
            health.update_notifications(self.root, self.summary('healthy'), lib, self.now,
                                        lambda root, event, _: sent.append(event['title']) or {'accepted': True})
            return sent
        self.assertEqual(recovery(saved['healthy']), [])
        written = lib.read_json(self.root / 'backup-notification-state.json')
        self.assertEqual((written['schemaVersion'], written['hasUnresolved']), (2, False))
        self.assertEqual(recovery(saved['attention']), ['SYNK 백업 정상 복구'])
        self.assertEqual(recovery('c' * 64), ['SYNK 백업 정상 복구'])  # no saved copy: as before
        lib.atomic_json(self.root / '상태' / 'decoy.json', {'status': 'healthy'})
        self.assertEqual(recovery('../decoy'), ['SYNK 백업 정상 복구'])  # only an event id names a saved notice
        # Read once: a state already in the new form keeps its own answer.
        self.assertEqual(recovery(saved['healthy'], schemaVersion=2), ['SYNK 백업 정상 복구'])

    def test_persistent_failure_reminder_daily_not_every_poll(self):
        calls=[];sender=lambda *_:calls.append(1) or {'accepted':True}
        health.update_notifications(self.root,self.summary(),lib,self.now,sender)
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(hours=23),sender)
        health.update_notifications(self.root,self.summary(),lib,self.now+dt.timedelta(hours=24),sender)
        self.assertEqual(len(calls),2)

    def test_raw_provider_errors_never_enter_notification(self):
        row=self.evaluate({'status':'failed','error':'SECRET','issues':[{'code':'SECRET=value'}, {'code':'AUTH_FAILED'}]})
        self.assertNotIn('SECRET',json.dumps(row))
        self.assertEqual(row['codes'],['AUTH_FAILED'])

    def test_corrupt_notification_state_does_not_silence_failure(self):
        (self.root/'backup-notification-state.json').write_text('{broken',encoding='utf-8')
        calls=[]
        health.update_notifications(self.root,self.summary(),lib,self.now,lambda *_:calls.append(1) or {'accepted':True})
        self.assertEqual(len(calls),1)

    def test_scheduled_command_preserves_child_failure_exit(self):
        config=self.root/'config with spaces.json'
        config.write_text(json.dumps({'components':[{'id':'fixture','command':[sys.executable,'-c','raise SystemExit(7)'],
            'workingDirectory':str(self.root),'maxRunHours':0.01}]}),encoding='utf-8')
        result=subprocess.run([sys.executable,str(REPO/'tools'/'backup-command.py'),'--config',str(config),'--id','fixture'],
            capture_output=True,timeout=10)
        self.assertEqual(result.returncode,7)
        data=json.loads(config.read_text(encoding='utf-8'))
        data['auxiliaryTasks']=data.pop('components');data['components']=[]
        config.write_text(json.dumps(data),encoding='utf-8')
        result=subprocess.run([sys.executable,str(REPO/'tools'/'backup-command.py'),'--config',str(config),'--id','fixture'],
            capture_output=True,timeout=10)
        self.assertEqual(result.returncode,7)

    def test_upload_stop_skips_the_scheduled_run_with_success(self):
        # 10-21: on the phone hotspot the OneDrive and GitHub runs (this wrapper) stop like the media and Git ones do.
        ran = self.root / 'ran.txt'
        config = self.root / 'config.json'
        config.write_text(json.dumps({'components': [{'id': 'fixture', 'command': [sys.executable, '-c',
            f'open({str(ran)!r}, "w").write("x"); raise SystemExit(7)'], 'workingDirectory': str(self.root), 'maxRunHours': 0.01}]}), encoding='utf-8')
        (self.root / 'upload.stop').write_text('', encoding='utf-8')
        run = lambda: subprocess.run([sys.executable, str(REPO / 'tools' / 'backup-command.py'), '--config', str(config), '--id', 'fixture'],
                                     capture_output=True, timeout=60)
        self.assertEqual(run().returncode, 0); self.assertFalse(ran.exists())
        trace = [json.loads(x) for x in (self.root / '상태' / '예약실행' / 'fixture.jsonl').read_text(encoding='utf-8').splitlines()]
        self.assertEqual([x['event'] for x in trace], ['stopped-on-purpose'])
        (self.root / 'upload.stop').unlink()
        self.assertEqual(run().returncode, 7); self.assertTrue(ran.exists())

    def test_a_run_missed_overnight_waits_after_boot_and_is_not_skipped(self):
        # 12-26: on 12-23 sixteen missed runs started together eight minutes after the laptop was switched on.
        for up, item, wait in ((8 * 60, {'afterBootMinutes': 120}, 112 * 60), (120 * 60, {'afterBootMinutes': 120}, 0),
                               (9e5, {'afterBootMinutes': 120}, 0), (60, {}, 0), (None, {'afterBootMinutes': 120}, 0)):
            with self.subTest(up=up, item=item), patch.object(command, 'up_seconds', return_value=up):
                self.assertEqual(command.after_boot_wait(item), wait)
        if os.name == 'nt': self.assertGreater(command.up_seconds(), 0)
        ran, marker, config = self.root / 'ran', self.root / 'upload.stop', self.root / 'config.json'
        config.write_text(json.dumps({'components': [{'id': 'fixture', 'workingDirectory': str(self.root), 'maxRunHours': 1, 'afterBootMinutes': 20,
            'command': [sys.executable, '-c', f'open({str(ran)!r}, "w").close(); raise SystemExit(7)']}]}), encoding='utf-8')
        log = self.root / '상태' / '예약실행' / 'fixture.jsonl'
        def run(nap=0, meanwhile=lambda: None):
            # Both clocks count the time asleep; time.sleep does not. The lid is closed once, half a minute into the wait.
            clock = {'passed': 2.0, 'nap': nap}; log.unlink(missing_ok=True); ran.unlink(missing_ok=True)
            def sleep(seconds):
                self.assertFalse(ran.exists()); meanwhile(); clock['passed'] += seconds + clock.pop('nap', 0)
            with patch.object(command, 'up_seconds', side_effect=lambda: 480 + clock['passed']), patch.object(command.time, 'sleep', side_effect=sleep), \
                 patch.object(command, 'started_seconds_ago', side_effect=lambda: clock['passed']), \
                 patch.object(sys, 'argv', ['backup-command.py', '--config', str(config), '--id', 'fixture']):
                code = command.main()
            return code, 480 + clock['passed'], [json.loads(x) for x in log.read_text(encoding='utf-8').splitlines()]
        # It starts 20 minutes after the boot, awake or not, and only the time awake is taken from its hour.
        for nap, start, spent in ((0, 1200, 720), (300, 1200, 420), (7200, 480 + 2 + 30 + 7200, 32)):
            with self.subTest(nap=nap):
                code, up, trace = run(nap)
                self.assertEqual((code, up, ran.exists()), (7, start, True))
                self.assertEqual([x['event'] for x in trace], ['after-boot-wait', 'start', 'end'])
                self.assertEqual((trace[0]['seconds'], trace[1]['startupSeconds']), (718, spent))
        # Moved to a hotspot while it was waiting: nothing is started.
        self.assertEqual(run(meanwhile=lambda: marker.write_text('', encoding='utf-8'))[0], 0); self.assertFalse(ran.exists())
        marker.unlink()

    def test_a_run_held_back_after_boot_is_not_reported_late(self):
        # The wrapper waits before the backup writes its receipt; the check that runs at the same logon must stay quiet.
        self.item['afterBootMinutes'] = 20
        begun = dict(self.task, state='Running', result=267009, lastRunAt=lib.stamp(self.ago(5)))
        old = {'status': 'success', 'lastSuccessAt': lib.stamp(self.ago(540)), 'finishedAt': lib.stamp(self.ago(540))}
        cut = dict(old, status='running', pid=1, startedAt=lib.stamp(self.ago(500)), heartbeatAt=lib.stamp(self.ago(495)))
        with self.live(alive=False):
            for receipt in (old, cut, None):
                with self.subTest(receipt=receipt):
                    row = self.evaluate(receipt, task=begun); self.assertEqual((row['status'], row['codes']), ('running', []))
            # Reported as before: no run has started, the wait is over, the item has no wait, or this run's own receipt went quiet.
            stale = lambda receipt, **task: self.evaluate(receipt, task=dict(begun, **task))['codes']
            self.assertEqual(stale(old, state='Ready', result=0), ['BACKUP_STALE'])
            self.assertEqual(stale(old, lastRunAt=lib.stamp(self.ago(21))), ['BACKUP_STALE'])
            self.assertEqual(stale(dict(cut, startedAt=lib.stamp(self.ago(4)), heartbeatAt=lib.stamp(self.ago(4)))), ['PROCESS_OR_HEARTBEAT_MISSING'])
            del self.item['afterBootMinutes']; self.assertEqual(stale(old), ['BACKUP_STALE'])

    def test_hotspot_stop_lifts_itself_only_on_another_wifi(self):
        config, marker = self.root / 'config.json', self.root / 'upload.stop'
        hotspot = json.dumps({'reason': 'hotspot', 'ssid': '유호의 S26 Ultra'}, ensure_ascii=False)
        def stopped(text, networks):
            if text is None: marker.unlink(missing_ok=True)
            else: marker.write_text(text, encoding='utf-8')
            with patch.object(command, 'wifi_networks', return_value=networks):
                return command.stopped(config), marker.exists()
        # Still on the hotspot, Wi-Fi unreadable or off: the stop holds.
        for networks in (['유호의 S26 Ultra'], ['유호의 S26 Ultra', '옆집'], None, []):
            with self.subTest(networks=networks):
                self.assertEqual(stopped(hotspot, networks), (True, True))
        # On another Wi-Fi the marker goes, so the media and Git backups that read it run again too.
        self.assertEqual(stopped(hotspot, ['집 와이파이']), (False, False))
        # A plain marker (someone stopping uploads by hand) or another reason never lifts by itself.
        for text in ('', 'stop', json.dumps({'reason': 'manual'}), json.dumps({'reason': 'hotspot'})):
            with self.subTest(text=text):
                self.assertEqual(stopped(text, ['집 와이파이']), (True, True))
        self.assertEqual(stopped(None, ['유호의 S26 Ultra']), (False, False))

    def test_old_success_while_stopped_on_purpose_is_paused_not_missed(self):
        old = {'status': 'success', 'lastSuccessAt': lib.stamp(self.now - dt.timedelta(hours=3))}  # past the 2-hour age
        row = self.evaluate(old, stopped=True)
        self.assertEqual((row['status'], row['codes']), ('paused', ['BACKUP_STOPPED']))
        self.assertEqual(self.evaluate(old)['codes'], ['BACKUP_STALE'])
        # gather reads the marker: the stop is shown, not alarmed.
        lib.atomic_json(self.root / 'onedrive.json', old)
        config = {'components': [{'id': 'onedrive', 'receipt': 'onedrive.json', 'maxAgeHours': 2}]}
        tasks = {'onedrive': {'exists': True, 'enabled': True, 'result': 0}}
        (self.root / 'upload.stop').write_text('', encoding='utf-8')
        summary = health.gather(self.root, lib, config, tasks, self.now)
        self.assertEqual((summary['components'][0]['status'], summary['issues']), ('paused', []))
        (self.root / 'upload.stop').unlink()
        self.assertEqual(health.gather(self.root, lib, config, tasks, self.now)['components'][0]['status'], 'missed')

    def tree_config(self, marker, hours):
        # The child starts a grandchild (as node starts git or pwsh); both would sleep far past the limit.
        child=[sys.executable,'-c','import os, subprocess, sys, time; g=subprocess.Popen([sys.executable,"-c","import time; time.sleep(120)"]); '
               f'open({str(marker)!r},"w").write(str(os.getpid())+" "+str(g.pid)); time.sleep(120)']
        config=self.root/'config.json'
        config.write_text(json.dumps({'components':[{'id':'fixture','command':child,'workingDirectory':str(self.root),'maxRunHours':hours}]}),encoding='utf-8')
        return config

    @unittest.skipUnless(os.name=='nt','Windows job object')
    def test_scheduled_command_limit_ends_the_whole_backup_tree_with_124(self):
        # 10-20: under load taskkill.exe started too slowly, its 20-second timeout escaped and only the wrapper ended.
        # The limit ends the child and its children through the job, without starting a new process.
        marker=self.root/'pids.txt'; started=time.monotonic()
        result=subprocess.run([sys.executable,str(REPO/'tools'/'backup-command.py'),'--config',str(self.tree_config(marker,4/3600)),'--id','fixture'],
            capture_output=True,timeout=60)
        self.assertEqual(result.returncode,124); self.assertLess(time.monotonic()-started,30)
        pids=list(map(int,marker.read_text().split()))
        self.assertTrue(wait_until(lambda: not any(map(alive,pids)),10))
        trace=[json.loads(line) for line in (self.root/'상태'/'예약실행'/'fixture.jsonl').read_text(encoding='utf-8').splitlines()]
        self.assertEqual([x['event'] for x in trace],['start','stopped','end']); self.assertTrue(trace[0]['job'])
        self.assertEqual((trace[-1]['exitCode'],trace[-1]['reason']),(124,'limit'))


def alive(pid):
    k32=ctypes.WinDLL('kernel32'); k32.OpenProcess.restype=ctypes.c_void_p
    k32.GetExitCodeProcess.argtypes=[ctypes.c_void_p,ctypes.POINTER(ctypes.c_ulong)]; k32.CloseHandle.argtypes=[ctypes.c_void_p]
    handle=k32.OpenProcess(0x1000,False,pid)
    if not handle: return False
    try:
        code=ctypes.c_ulong(); return bool(k32.GetExitCodeProcess(handle,ctypes.byref(code))) and code.value==259
    finally: k32.CloseHandle(handle)


def wait_until(test, seconds):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        if test(): return True
        time.sleep(0.2)
    return test()


class SpaceGuardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 10, 19, 12, tzinfo=dt.timezone.utc)
        self.task = {'id': 'space', 'exists': True, 'enabled': True, 'state': 'Ready', 'result': 0,
                     'lastRunAt': lib.stamp(self.now - dt.timedelta(minutes=20, seconds=3))}

    def tearDown(self): self.temp.cleanup()

    def receipt(self, status='ok', age=dt.timedelta(minutes=20), free=386 * 1024**3):
        # The guard counts GB as Explorer does (1024³) since 10-20, so its floor is 300 * 1024³ bytes.
        lib.atomic_json(self.root / health.SPACE_GUARD['receipt'], {'schemaVersion': 1, 'checkedAt': lib.stamp(self.now - age),
            'status': status, 'freeBefore': free, 'freeAfter': free, 'floor': 300 * 1024**3})

    def guard(self, **task):
        return health.space_guard(self.root, lib, dict(self.task, **task), self.now)

    def test_recent_check_is_healthy_even_below_cleanup_start(self):
        self.receipt()
        row = self.guard()
        self.assertEqual((row['status'], row['codes']), ('healthy', []))
        self.assertEqual(row['lastSuccessAt'], lib.stamp(self.now - dt.timedelta(minutes=20)))
        self.receipt('low', free=312 * 1024**3)
        self.assertEqual(self.guard()['status'], 'healthy')

    def test_stalled_check_is_a_problem_unless_a_run_is_still_inside_its_limit(self):
        self.receipt(age=dt.timedelta(hours=2, minutes=1))
        row = self.guard()
        self.assertEqual((row['status'], row['codes'], row['detail']), ('attention', ['SPACE_GUARD_STALE'], '2시간째 점검 없음'))
        self.assertEqual(self.guard(state='Running', lastRunAt=lib.stamp(self.now-dt.timedelta(minutes=50)))['status'], 'healthy')
        self.assertEqual(self.guard(state='Running', lastRunAt=lib.stamp(self.now-dt.timedelta(hours=2, minutes=5)))['status'], 'attention')
        # A failed run after the last receipt is reported before the 2-hour mark.
        self.receipt(age=dt.timedelta(minutes=40))
        row = self.guard(result=1, lastRunAt=lib.stamp(self.now-dt.timedelta(minutes=10)))
        self.assertEqual((row['status'], row['codes']), ('attention', ['SCHEDULE_LAST_RUN_FAILED']))

    def test_check_age_and_run_window_count_awake_hours(self):
        # A night asleep is not a stalled guard; without the record the wall clock judges as before.
        guard = lambda spans, **task: health.space_guard(self.root, lib, dict(self.task, **task), self.now, suspended=spans)
        hours = lambda value: self.now - dt.timedelta(hours=value)
        self.receipt(age=dt.timedelta(hours=9))
        self.assertEqual(guard([(hours(8.8), hours(0.1))])['status'], 'healthy')
        for spans in (None, [], [(hours(8), hours(4))]):
            with self.subTest(spans=spans):
                self.assertEqual(guard(spans)['codes'], ['SPACE_GUARD_STALE'])
        # The whole check hands the guard the same record.
        summary = health.gather(self.root, lib, {'components': []}, {'space': self.task}, self.now, lambda: [(hours(8.8), hours(0.1))])
        self.assertEqual((summary['status'], summary['components'][0]['status']), ('healthy', 'healthy'))
        # A run that slept an hour is still inside its 2-hour limit 2.5 wall-clock hours after it started.
        self.receipt(age=dt.timedelta(hours=5))
        run = dict(state='Running', lastRunAt=lib.stamp(hours(2.5)))
        self.assertEqual(guard([(hours(2), hours(1))], **run)['status'], 'healthy')
        self.assertEqual(guard(None, **run)['codes'], ['SPACE_GUARD_STALE'])

    def test_free_space_below_floor_is_reported_with_the_numbers(self):
        self.receipt('attention', free=285 * 1024**3)  # 10억 바이트로 나누면 306GB(지킬 선 322GB)로 보인다
        row = self.guard()
        self.assertEqual((row['status'], row['codes']), ('attention', ['DISK_FREE_BELOW_FLOOR']))
        event, _, unresolved = health.choose_event({'status': 'attention', 'components': [row], 'issues': []}, {}, self.now, lib)
        self.assertTrue(unresolved)
        self.assertEqual(event['body'], '공간 지킴이(C: 여유): 남은 공간 285GB(지킬 선 300GB)')

    def test_low_line_is_named_only_when_the_guard_says_attention(self):
        def written(status, free):
            lib.atomic_json(self.root / health.SPACE_GUARD['receipt'], {'schemaVersion': 1, 'checkedAt': lib.stamp(self.now - dt.timedelta(minutes=20)),
                'status': status, 'freeBefore': free, 'freeAfter': free, 'floor': 150 * 1024**3, 'low': 30 * 1024**3})
            return self.guard()
        row = written('attention', 17 * 1024**3)
        self.assertEqual((row['status'], row['codes'], row['detail']), ('attention', ['DISK_FREE_BELOW_FLOOR'], '남은 공간 17GB(바닥 선 30GB)'))
        row = written('low', 45 * 1024**3)  # 150 아래여도 바닥 위면 주의가 아니다
        self.assertEqual((row['status'], row['codes'], row['detail']), ('healthy', [], '남은 공간 45GB(지킬 선 150GB)'))

    def test_unregistered_schedule_waits_without_failing_or_blocking_recovery(self):
        self.receipt(age=dt.timedelta(hours=30))  # only the one manual check
        row = health.space_guard(self.root, lib, None, self.now)
        self.assertEqual((row['status'], row['codes']), ('not_ready', ['SPACE_GUARD_SCHEDULE_NOT_REGISTERED']))
        self.assertNotIn('not_ready', health.BAD)
        lib.atomic_json(self.root / 'onedrive.json', {'status': 'healthy', 'lastSuccessAt': lib.stamp(self.now)})
        config = {'components': [{'id': 'onedrive', 'receipt': 'onedrive.json', 'maxAgeHours': 2}]}
        summary = health.gather(self.root, lib, config, {'onedrive': {'exists': True, 'enabled': True, 'result': 0}}, self.now)
        self.assertEqual([x['id'] for x in summary['components']], ['onedrive', 'space', 'capacity', 'vault', 'frozen', 'b2copy', 'serverdisk'])
        self.assertEqual((summary['status'], summary['issues']), ('healthy', []))
        (self.root / health.SPACE_GUARD['receipt']).write_text('{broken', encoding='utf-8')
        self.assertEqual(health.space_guard(self.root, lib, None, self.now)['status'], 'not_ready')
        self.assertEqual(self.guard()['codes'], ['RECEIPT_UNREADABLE'])
        # Registered but disabled means nothing guards the disk.
        self.assertEqual(self.guard(enabled=False)['codes'], ['SCHEDULE_MISSING_OR_DISABLED'])

    def test_just_registered_schedule_waits_for_its_first_run(self):
        self.receipt(age=dt.timedelta(hours=30))  # the old manual check
        first = dict(lastRunAt=None, result=267011, nextRunAt=lib.stamp(self.now + dt.timedelta(minutes=3)))
        row = self.guard(**first)
        self.assertEqual((row['status'], row['codes']), ('not_ready', ['SPACE_GUARD_FIRST_RUN_PENDING']))
        # A task that never ran and has no upcoming run is a stalled guard, not a pending one.
        self.assertEqual(self.guard(**dict(first, nextRunAt=None))['codes'], ['SPACE_GUARD_STALE'])

    def test_ledger_nearing_the_onedrive_limit_warns_first(self):
        self.receipt()
        with (self.root / health.SPACE_GUARD['ledger']).open('wb') as ledger: ledger.truncate(health.SPACE_LEDGER_WARN_BYTES - 1)
        self.assertEqual(self.guard()['status'], 'healthy')
        with (self.root / health.SPACE_GUARD['ledger']).open('ab') as ledger: ledger.write(b'\n')
        self.assertEqual(self.guard()['codes'], ['SPACE_LEDGER_NEAR_ONEDRIVE_LIMIT'])

    def test_ledger_parts_are_each_checked_including_the_one_being_written(self):
        # The guard continues the ledger in 내려놓은목록-002.jsonl, -003… at 4MiB. A part that still grows to 8MiB is reported.
        self.receipt()
        base = self.root / health.SPACE_GUARD['ledger']
        base.write_bytes(b'{}\n')
        part = base.with_name('내려놓은목록-002.jsonl')
        with part.open('wb') as ledger: ledger.truncate(health.SPACE_LEDGER_WARN_BYTES - 1)
        for other in ('내려놓은목록-02.jsonl', '내려놓은목록-002.jsonl.tmp', '점검.log'):  # not ledger parts
            with base.with_name(other).open('wb') as f: f.truncate(health.SPACE_LEDGER_WARN_BYTES)
        self.assertEqual(self.guard()['status'], 'healthy')
        with part.open('ab') as ledger: ledger.write(b'\n')
        row = self.guard()
        self.assertEqual((row['status'], row['codes']), ('attention', ['SPACE_LEDGER_NEAR_ONEDRIVE_LIMIT']))
        self.assertEqual(row['detail'], '내려놓은 장부 내려놓은목록-002.jsonl 8.0MiB(OneDrive 10MiB 한도 전에 나눠야 함)')
        self.assertEqual([p.name for p in sorted(health.ledger_parts(self.root))], ['내려놓은목록-002.jsonl', '내려놓은목록.jsonl'])

    def test_schedule_query_adds_the_guard_to_a_temporary_copy_only(self):
        config = self.root / 'backup-health-config.json'
        original = json.dumps({'components': [{'id': 'onedrive', 'taskName': 'SYNK OneDrive 문서 백업'}]}, ensure_ascii=False)
        config.write_text(original, encoding='utf-8')
        seen = {}
        def run(args, **_):
            seen['path'] = Path(args[args.index('-ConfigPath') + 1])
            seen['query'] = json.loads(seen['path'].read_text(encoding='utf-8'))
            return subprocess.CompletedProcess(args, 0, json.dumps([{'id': 'space', 'exists': False}]).encode(), b'')
        with patch.object(health.subprocess, 'run', side_effect=run):
            tasks = health.task_snapshot(config, (health.SPACE_GUARD,))
        self.assertEqual(seen['query']['additionalChecks'], [{'id': 'space', 'taskName': 'SYNK 공간 지킴이'}])
        self.assertEqual(tasks, {'space': {'id': 'space', 'exists': False}})
        self.assertFalse(seen['path'].exists())
        self.assertEqual(config.read_text(encoding='utf-8'), original)


class RetentionStepTests(unittest.TestCase):
    """10-21 보존 규칙 단계(../SYNK_원본창고/보존규칙.py)가 남기는 용량·금고 영수증."""
    TB = 1024 ** 4

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 10, 22, 3, tzinfo=dt.timezone.utc)

    def tearDown(self): self.temp.cleanup()

    def capacity(self, used20=0.42, used5=0.40, age=dt.timedelta(hours=20), gcs=30, **extra):
        accounts = [{'email': '77yuhbs@gmail.com', 'limit': 20 * self.TB, 'usage': int(used20 * self.TB)},
                    {'email': 'unmet23@gmail.com', 'limit': 5 * self.TB, 'usage': int(used5 * self.TB)}]
        accounts[0].update(extra)
        lib.atomic_json(self.root / health.CAPACITY['receipt'], {'schemaVersion': 1, 'checkedAt': lib.stamp(self.now - age),
            'accounts': accounts, 'gcs': {'bytes': 1, 'lifecycleDays': gcs}})
        return health.drive_capacity(self.root, lib, self.now)

    def vault(self, age=dt.timedelta(hours=20), **value):
        lib.atomic_json(self.root / health.VAULT['receipt'], {'schemaVersion': 1, 'checkedAt': lib.stamp(self.now - age),
            'status': 'healthy', 'files': 10, 'verified': 10, 'pending': 0, 'missing': 0, 'bytes': 2e9, **value})
        return health.vault_copy(self.root, lib, self.now)

    def test_capacity_states(self):
        self.assertEqual(health.drive_capacity(self.root, lib, self.now)['status'], 'not_ready')
        row = self.capacity(yearsToHalf=7.3)
        self.assertEqual((row['status'], row['codes']), ('healthy', []))
        self.assertEqual(row['detail'], '20TB 2.1%(반까지 약 7.3년), 5TB 8.0%')
        self.assertEqual(self.capacity(used5=2.6)['codes'], ['DRIVE_CAPACITY_HALF'])        # 반을 넘기면 확인
        self.assertEqual(self.capacity(used20=16.5)['status'], 'failed')                      # 80%
        self.assertEqual(self.capacity(gcs=None)['codes'], ['GCS_LIFECYCLE_MISSING'])
        self.assertEqual(self.capacity(error='HTTPError')['codes'], ['CAPACITY_ACCOUNT_UNREADABLE'])
        row = self.capacity(age=dt.timedelta(days=4))
        self.assertEqual((row['codes'], row['detail'].split(', ')[-1]), (['CAPACITY_STALE'], '4일째 측정 없음'))
        # A night or three asleep is not a stopped measurement.
        hours = lambda value: self.now - dt.timedelta(hours=value)
        lib.atomic_json(self.root / health.CAPACITY['receipt'], {'checkedAt': lib.stamp(hours(80)), 'accounts': [], 'gcs': None})
        self.assertEqual(health.drive_capacity(self.root, lib, self.now, suspended=[(hours(70), hours(20))])['status'], 'healthy')

    def test_capacity_shows_upcoming_work_trims_only(self):
        lib.atomic_json(self.root / health.CAPACITY['upcoming'], {'files': 40, 'bytes': 9e9, 'work': {'files': 3, 'bytes': 2.5e9},
                                                                  'server': {'files': 37, 'bytes': 6.5e9}})
        self.assertIn('14일 안에 치울 작업 원본 3개 2.5GB', self.capacity()['detail'])
        lib.atomic_json(self.root / health.CAPACITY['upcoming'], {'files': 37, 'work': {'files': 0}, 'server': {'files': 37}})
        self.assertNotIn('작업 원본', self.capacity()['detail'])

    def test_vault_states(self):
        self.assertEqual(health.vault_copy(self.root, lib, self.now)['status'], 'not_ready')
        self.assertEqual(self.vault()['status'], 'healthy')
        row = self.vault(status='pending', verified=7, pending=3)
        self.assertEqual((row['status'], row['detail']), ('healthy', '7/10개 확인 · 2.0GB, 올라가는 중 3개'))
        row = self.vault(status='attention', verified=9, missing=1)
        self.assertEqual((row['status'], row['codes']), ('attention', ['VAULT_COPY_MISSING']))
        row = self.vault(status='attention', lastSync={'available': False, 'errors': 1})
        self.assertEqual(row['codes'], ['VAULT_COPY_ERRORS', 'VAULT_DRIVE_NOT_MOUNTED'])
        # The codes alone make it a problem, even if the receipt says healthy.
        row = self.vault(status='healthy', lastSync={'errors': 2})
        self.assertEqual((row['status'], row['codes']), ('attention', ['VAULT_COPY_ERRORS']))
        self.assertEqual(self.vault(age=dt.timedelta(days=4))['codes'], ['VAULT_STALE'])
        # 분류를 못 믿는 회사 백업 판의 영상을 금고에 새로 넣지 않은 날은 까닭과 함께 알린다(보존규칙.py closedRuns · closedWhy · unsureFiles).
        row = self.vault(status='attention', closedRuns=2, closedWhy=['legacyDeleted:1', '분류 줄 없음'], unsureFiles=3)
        self.assertEqual((row['status'], row['codes']), ('attention', ['VAULT_COMPANY_MEDIA_WITHHELD']))
        self.assertIn('분류를 못 믿는 회사 백업 2판의 영상을 금고에 새로 넣지 않음(legacyDeleted:1 · 분류 줄 없음)', row['detail'])
        self.assertIn('그 판에 있던 내용 3개는 앞선 판에서도 새로 넣지 않음', row['detail'])
        self.assertEqual(self.vault(status='healthy', closedRuns=0, closedWhy=[], unsureFiles=0)['codes'], [])
        (self.root / health.VAULT['receipt']).write_text('{broken', encoding='utf-8')
        self.assertEqual(health.vault_copy(self.root, lib, self.now)['codes'], ['RECEIPT_UNREADABLE'])

    def test_vault_known_unclassified_company_runs_are_a_note(self):
        # 11-16 05:30 매일 백업의 실제 금고 상태 꼴: 서버 분류를 깔기 전의 46주 금고 판 하나와 앞선 판의 같은 내용 80개.
        known = 'receipt-34d9a12e-eac2-4fcd-a6cd-bff569f464b3.json'
        row46 = {'role': 'company', 'receipt': known, 'at': '2026-11-14T22:25:11.544000Z', 'why': '분류 줄 없음', 'media': 141, 'bundles': 0}

        def withheld(closed=(row46,), files=80, because=(known,), runs=None, unsure=None, **sync):
            closed = [dict(x) for x in closed]
            return self.vault(status='attention', closedRuns=len(closed) if runs is None else runs,
                              closedWhy=sorted({x.get('why') for x in closed if x.get('why')}),
                              unsureFiles=files if unsure is None else unsure,
                              lastSync={'errors': 0, 'available': True, **sync,
                                        'withheld': {'closed': closed, 'marked': 0, 'unsure': {'files': files, 'because': list(because)}}})

        row = withheld()
        self.assertEqual((row['status'], row['codes']), ('healthy', []))
        self.assertIn('서버 분류를 깔기 전의 회사 백업이라 금고에 새로 넣지 않음(알려진 몫, 그 판의 기한에 풀림): 1판의 영상 · 앞선 판의 같은 내용 80개',
                      row['detail'])
        # 앞선 판의 같은 내용만 남은 날(닫힌 판은 아직 금고 판이 아님 — 11-15 저녁의 꼴)도 같다.
        self.assertEqual(withheld(closed=(), files=80)['codes'], [])
        # 같은 날 다른 문제는 전처럼 알린다.
        self.assertEqual(withheld(errors=2)['codes'], ['VAULT_COPY_ERRORS'])
        self.assertEqual(withheld(available=False)['codes'], ['VAULT_DRIVE_NOT_MOUNTED'])
        self.assertEqual(self.vault(status='attention', missing=1, closedRuns=1, closedWhy=['분류 줄 없음'], unsureFiles=0,
                                    lastSync={'withheld': {'closed': [row46], 'unsure': {'files': 0, 'because': []}}})['codes'],
                         ['VAULT_COPY_MISSING'])
        old = self.vault(age=dt.timedelta(days=4), status='attention', closedRuns=1, closedWhy=['분류 줄 없음'], unsureFiles=0,
                         lastSync={'withheld': {'closed': [row46], 'unsure': {'files': 0, 'because': []}}})
        self.assertEqual((old['status'], old['codes']), ('attention', ['VAULT_STALE']))
        # 알려진 넷으로 다 설명되지 않으면 전처럼 알린다.
        later = dict(row46, receipt='receipt-3b0e600d-0ef3-4912-9962-da55f98dd0c9.json', at='2026-11-15T19:22:09Z')
        for case in ({'closed': (row46, later)},                                          # 고친 뒤의 판이 닫힘
                     {'closed': (dict(row46, why='classified:false'),)},                  # 다른 까닭
                     {'closed': (dict(row46, why='legacyDeleted:1'),)},
                     {'closed': (dict(row46, role='research'),)},
                     {'because': (known, 'receipt-3b0e600d-0ef3-4912-9962-da55f98dd0c9.json')},  # 까닭 영수증에 모르는 것
                     {'because': ()},                                                     # 까닭 영수증이 없음
                     {'runs': 2},                                                         # 요약 수와 줄 수가 어긋남
                     {'unsure': 81}):
            with self.subTest(case=case):
                row = withheld(**case)
                self.assertEqual((row['status'], row['codes']), ('attention', ['VAULT_COMPANY_MEDIA_WITHHELD']))
        # 줄이 없는 옛 꼴의 금고 상태(lastSync.withheld 없음)도 전처럼 알린다.
        row = self.vault(status='attention', closedRuns=1, closedWhy=['분류 줄 없음'], unsureFiles=80)
        self.assertEqual((row['status'], row['codes']), ('attention', ['VAULT_COMPANY_MEDIA_WITHHELD']))
        # 설명할 몫도 코드도 없는데 attention인 금고 상태는 그대로 attention이다(모르는 까닭을 정상으로 덮지 않음).
        self.assertEqual(self.vault(status='attention', closedRuns=0, unsureFiles=0, lastSync={'withheld': {}})['status'], 'attention')

    def test_vault_known_unclassified_names_are_the_four_before_the_server_fix(self):
        self.assertEqual(len(health.VAULT_KNOWN_UNCLASSIFIED), 4)
        self.assertNotIn('receipt-3b0e600d-0ef3-4912-9962-da55f98dd0c9.json', health.VAULT_KNOWN_UNCLASSIFIED)  # 고친 뒤 첫 분류 판
        self.assertTrue(all(re.fullmatch(r'receipt-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json', x) for x in health.VAULT_KNOWN_UNCLASSIFIED))

    def test_new_checks_do_not_block_recovery_before_their_first_run(self):
        summary = health.gather(self.root, lib, {'components': []}, {'space': {'exists': False}}, self.now)
        self.assertEqual([(x['id'], x['status']) for x in summary['components']],
                         [('space', 'not_ready'), ('capacity', 'not_ready'), ('vault', 'not_ready'), ('frozen', 'not_ready'),
                          ('b2copy', 'healthy'), ('serverdisk', 'healthy')])
        self.assertEqual(summary['status'], 'healthy')
        self.capacity(used5=2.6)
        summary = health.gather(self.root, lib, {'components': []}, {'space': {'exists': False}}, self.now)
        self.assertEqual((summary['status'], summary['issues']), ('attention', [{'component': 'capacity', 'code': 'DRIVE_CAPACITY_HALF'}]))


class FrozenArchiveTests(unittest.TestCase):
    """11-10 얼린 보관 묶음 다시 대조(../SYNK_원본창고/창고증분.verify_frozen)가 남기는 영수증."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 11, 10, 4, tzinfo=dt.timezone.utc)

    def tearDown(self): self.temp.cleanup()

    def group(self, name, planned=10, **value):
        return {'group': name, 'status': 'failed' if any(value.values()) else 'success', 'planned': planned,
                'missing_or_bad': 0, 'historicalBad': 0, 'retiredElsewhere': 0, **value}

    def frozen(self, status='success', age=dt.timedelta(hours=20), groups=None, **value):
        at = lib.stamp(self.now - age)
        groups = groups if groups is not None else [self.group('다운로드-20261102', 3994), self.group('옛릴리스-20261103', 230442)]
        issues = [{'code': 'FROZEN_ARCHIVE_MISSING', 'label': 'x'}] if any(g.get('missing_or_bad') for g in groups) else []
        lib.atomic_json(self.root / health.FROZEN['receipt'], {'schemaVersion': 1, 'kind': 'frozen-archive', 'status': status,
            'startedAt': at, 'heartbeatAt': at, 'checkedAt': at, 'finishedAt': at,
            'lastSuccessAt': at if status == 'success' else None, 'groups': groups, 'issues': issues, **value})
        return health.frozen_archive(self.root, lib, self.now)

    def test_frozen_states(self):
        row = health.frozen_archive(self.root, lib, self.now)
        self.assertEqual((row['status'], row['codes'], row['detail']), ('not_ready', ['FROZEN_FIRST_CHECK_PENDING'], '첫 대조 전'))
        row = self.frozen()
        self.assertEqual((row['status'], row['codes'], row['detail']), ('healthy', [], '2묶음 234,436개 맞음'))
        self.assertEqual(row['label'], '20TB 얼린 보관 묶음')
        # 지금 목록이 없어진 사본은 실패로, 어느 묶음에 몇 개인지가 알림 본문(detail)에 간다.
        row = self.frozen('failed', groups=[self.group('서울행-원본-20261105', 1185, missing_or_bad=1185),
                                            self.group('다운로드-20261102', 3994, historicalBad=3, retiredElsewhere=2),
                                            self.group('옛릴리스-20261103', 230442)])
        self.assertEqual((row['status'], row['codes']), ('failed', ['FROZEN_ARCHIVE_MISSING']))
        self.assertEqual(row['detail'], '서울행-원본-20261105 1,185개 없음, 다운로드-20261102 지난 판 3개 · 남이 치운 사본 2개')
        self.assertIn(row['status'], health.BAD)
        # 일주일에 한 번 도는 대조가 8일(깨어 있던 시간) 넘게 없으면 그것도 문제다 — 휴지통은 30일 뒤 비워진다.
        row = self.frozen(age=dt.timedelta(days=9))
        self.assertEqual((row['status'], row['codes']), ('missed', ['BACKUP_STALE']))
        hours = lambda value: self.now - dt.timedelta(hours=value)
        self.frozen(age=dt.timedelta(days=9))
        self.assertEqual(health.frozen_archive(self.root, lib, self.now, suspended=[(hours(9 * 24 - 1), hours(2 * 24))])['status'],
                         'healthy')
        # 도는 중인데 프로세스가 없으면 중단, 살아 있으면 실행 중.
        row = self.frozen('running', age=dt.timedelta(minutes=5), pid=2 ** 30)
        self.assertEqual((row['status'], row['codes']), ('interrupted', ['PROCESS_OR_HEARTBEAT_MISSING']))
        row = self.frozen('running', age=dt.timedelta(minutes=5), pid=os.getpid())
        self.assertEqual(row['status'], 'running')
        (self.root / health.FROZEN['receipt']).write_text('{broken', encoding='utf-8')
        self.assertEqual(health.frozen_archive(self.root, lib, self.now)['codes'], ['RECEIPT_UNREADABLE'])

    def test_many_failing_groups_keep_the_detail_short(self):
        groups = [self.group(f'town-{n}', missing_or_bad=n) for n in range(1, 7)]
        self.assertEqual(self.frozen('failed', groups=groups)['detail'].split(', ')[-1], '외 2묶음')

    def test_signature_and_trash_reach_the_notice(self):
        # 같은 실패 동안에도 실패한 묶음 · 수(지문)가 바뀌면 Windows 알림 지문도 바뀐다. 지문 없는 칸의 지문은 예전 그대로다.
        groups = [self.group('다운로드-20261102', 3994, historicalBad=149, recheck={'trashed': 149})]
        row = self.frozen('failed', groups=groups, signature='a1b2c3d4e5f60718')
        self.assertEqual((row['signature'], row['detail']), ('a1b2c3d4e5f60718', '다운로드-20261102 지난 판 149개, 그중 휴지통 149개(30일 안에 되살림)'))
        self.assertNotIn('signature', self.frozen('success', signature='a1b2c3d4e5f60718'))
        self.assertNotIn('signature', self.frozen('failed', groups=groups, signature='NOT-HEX'))
        other = {'id': 'onedrive', 'label': 'OneDrive', 'status': 'failed', 'codes': ['X']}
        summary = lambda *rows: {'status': 'attention', 'components': list(rows), 'issues': []}
        old = health.hashlib.sha256(json.dumps([('onedrive', 'failed', ['X'])], sort_keys=True).encode()).hexdigest()
        self.assertEqual(health.choose_event(summary(other), {}, self.now, lib)[1], old)
        frozen = dict(self.frozen('failed', groups=groups, signature='a1b2c3d4e5f60718'))
        first = health.choose_event(summary(other, frozen), {}, self.now, lib)[1]
        again = health.choose_event(summary(other, frozen), {'fingerprint': first, 'lastNotifiedAt': lib.stamp(self.now)}, self.now, lib)
        self.assertEqual((again[0], again[1]), (None, first))
        moved = health.choose_event(summary(other, {**frozen, 'signature': 'ffffffff00000000'}),
                                    {'fingerprint': first, 'lastNotifiedAt': lib.stamp(self.now)}, self.now, lib)
        self.assertIsNotNone(moved[0])
        self.assertIn('다운로드-20261102 지난 판 149개', moved[0]['body'])

    def test_failed_check_is_an_issue_in_the_summary(self):
        self.frozen('failed', groups=[self.group('다운로드-20261102', missing_or_bad=149)])
        summary = health.gather(self.root, lib, {'components': []}, {'space': {'exists': False}}, self.now)
        self.assertEqual((summary['status'], summary['issues']), ('attention', [{'component': 'frozen', 'code': 'FROZEN_ARCHIVE_MISSING'}]))

class B2CopyTests(unittest.TestCase):
    """The work-backup app's copy outside Google, judged from the app's settings file alone."""
    CAP = 'client.PutObject: Cannot upload files, storage cap exceeded. See the Caps & Alerts page to increase your cap.'

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 12, 24, 13, tzinfo=dt.timezone.utc)
        self.file = self.root / 'settings.json'
        self.patch = patch.dict(health.B2COPY, {'settings': self.file}); self.patch.start()

    def tearDown(self): self.patch.stop(); self.temp.cleanup()

    def ago(self, hours): return self.now - dt.timedelta(hours=hours)

    def settings(self, hours=1, **value):
        # The app writes Windows round-trip times: seven decimals and the local offset.
        at = self.ago(hours).astimezone(dt.timezone(dt.timedelta(hours=9))).strftime('%Y-%m-%dT%H:%M:%S.8324997+09:00')
        self.file.write_text(json.dumps({'lastBackup': {'id': 'x', 'at': at, 'files': 3, 'bytes': 112.5e9}, 'lastPartial': None,
            'health': {'status': 'ok', 'checkedAt': lib.stamp(self.ago(24 * 20))}, **value}), encoding='utf-8')

    def row(self, **options): return health.b2_copy(self.root, lib, self.now, **options)

    def test_a_copy_within_a_day_is_healthy_even_while_the_last_try_failed(self):
        self.settings(23, lastError=self.CAP)
        row = self.row()
        self.assertEqual((row['status'], row['codes'], row['detail']), ('healthy', [], '112.5GB'))
        self.assertEqual(lib.instant(row['lastSuccessAt']).replace(microsecond=0), self.ago(23))

    def test_a_day_without_a_copy_is_missed_and_names_the_cap(self):
        self.settings(26)
        self.assertEqual((self.row()['status'], self.row()['codes'], self.row()['detail']), ('missed', ['BACKUP_STALE'], '25시간째 새 사본 없음'))
        for where in ('lastError', 'warning'):
            self.settings(26, **{where: self.CAP})
            row = self.row()
            self.assertEqual((row['status'], row['codes']), ('missed', ['B2_DAILY_CAP', 'BACKUP_STALE']))
            self.assertEqual(row['detail'], '25시간째 새 사본 없음, 저장소의 하루 한도에 막힘')
        self.assertIsNotNone(row['lastSuccessAt'])
        # The capacity of a drive is not a daily cap.
        self.settings(26, lastError='backup capacity exceeded somewhere')
        self.assertEqual(self.row()['codes'], ['BACKUP_STALE'])
        self.file.write_text('{}', encoding='utf-8')
        self.assertEqual((self.row()['status'], self.row()['detail'], self.row()['lastSuccessAt']), ('missed', '끝난 사본이 아직 없음', None))

    def test_a_night_asleep_is_not_a_missed_copy(self):
        self.settings(30)
        self.assertEqual(self.row(suspended=[(self.ago(20), self.ago(10))])['status'], 'healthy')
        self.assertEqual(self.row(suspended=[(self.ago(20), self.ago(18))])['status'], 'missed')
        self.assertEqual(self.row(suspended=lambda: None)['status'], 'missed')

    def test_a_partial_copy_counts_until_the_whole_one_is_three_days_old(self):
        self.settings(30, lastPartial={'at': lib.stamp(self.ago(1)), 'unreadable': 2})
        self.assertEqual((self.row()['status'], self.row()['codes']), ('healthy', []))
        self.assertEqual(lib.instant(self.row()['lastSuccessAt']), self.ago(1))
        self.settings(80, lastPartial={'at': lib.stamp(self.ago(1)), 'unreadable': 2})
        self.assertEqual((self.row()['status'], self.row()['codes']), ('attention', ['B2_COPY_PARTIAL']))
        # An old partial note beside a newer whole copy says nothing.
        self.settings(2, lastPartial={'at': lib.stamp(self.ago(90)), 'unreadable': 2})
        self.assertEqual(self.row()['status'], 'healthy')

    def test_a_failed_whole_check_and_a_pause(self):
        self.settings(1, health={'status': 'attention', 'checkedAt': lib.stamp(self.ago(1))})
        self.assertEqual((self.row()['status'], self.row()['codes']), ('attention', ['B2_COPY_CHECK_FAILED']))
        self.settings(1, health=None)
        self.assertEqual(self.row()['status'], 'healthy')
        self.settings(50, pausedUntil=lib.stamp(self.ago(-3)))
        self.assertEqual((self.row()['status'], self.row()['codes']), ('paused', []))
        self.settings(50, pausedUntil=lib.stamp(self.ago(3)))
        self.assertEqual(self.row()['status'], 'missed')

    def test_a_missing_or_broken_settings_file_is_told(self):
        self.assertEqual((self.row()['status'], self.row()['codes']), ('unknown', ['RECEIPT_MISSING']))
        for text in ('{broken', '[1]', ''):
            self.file.write_text(text, encoding='utf-8')
            self.assertEqual((self.row()['status'], self.row()['codes']), ('unknown', ['RECEIPT_UNREADABLE']))
        # Fields of another shape do not stop the whole check.
        self.file.write_text(json.dumps({'lastBackup': 'x', 'lastPartial': [1], 'health': 'ok', 'pausedUntil': 5}), encoding='utf-8')
        self.assertEqual(self.row()['status'], 'missed')

    def test_the_alarm_carries_the_label_and_reason_but_none_of_the_apps_text(self):
        self.settings(26, lastError=self.CAP + ' C:/Users/someone/private', sources=['C:/Users/someone/private'], accountKey='K004secret')
        summary = health.gather(self.root, lib, {'components': []}, {'space': {'exists': False}}, self.now)
        self.assertEqual((summary['status'], summary['issues']),
                         ('attention', [{'component': 'b2copy', 'code': 'B2_DAILY_CAP'}, {'component': 'b2copy', 'code': 'BACKUP_STALE'}]))
        event = health.choose_event(summary, {}, self.now, lib)[0]
        self.assertIn('구글 밖 사본(업무 백업 앱): 25시간째 새 사본 없음, 저장소의 하루 한도에 막힘', event['body'])
        self.assertNotRegex(json.dumps([summary, event], ensure_ascii=False), 'someone|private|K004secret|PutObject')
        # The digest reads at most 20 rows, and an id it accepts.
        self.assertRegex(health.B2COPY['id'], r'^[a-z][a-z0-9-]{0,30}$')


class ServerDiskTests(unittest.TestCase):
    """The hourly copies of the company server's two disks, which Google makes and lists."""
    BOOT, DATA = health.SERVERDISK['disks']

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 12, 25, 4, tzinfo=dt.timezone.utc)
        self.answer = [self.copy(self.BOOT, 1), self.copy(self.DATA, 1)]
        self.patch = patch.object(health, 'snapshot_rows', self.listed); self.patch.start()

    def tearDown(self): self.patch.stop(); self.temp.cleanup()

    def listed(self, item):
        if isinstance(self.answer, Exception): raise self.answer
        return self.answer

    def ago(self, hours): return self.now - dt.timedelta(hours=hours)

    def copy(self, disk, hours, status='READY'):
        # Google writes Pacific time with its offset, and the disk as a whole address.
        at = self.ago(hours).astimezone(dt.timezone(dt.timedelta(hours=-8))).isoformat(timespec='milliseconds')
        return {'status': status, 'creationTimestamp': at,
                'sourceDisk': 'https://www.googleapis.com/compute/v1/projects/p/zones/z/disks/' + disk}

    def row(self, **options): return health.server_disk(self.root, lib, options.pop('now', self.now), **options)

    def brief(self, **options): return tuple(self.row(**options)[x] for x in ('status', 'codes', 'detail'))

    def test_both_disks_copied_within_three_hours_is_healthy_as_old_as_the_older_one(self):
        self.answer = [self.copy(self.DATA, 0.5), self.copy(self.BOOT, 2.9), self.copy(self.DATA, 1.5), self.copy(self.BOOT, 20)]
        self.assertEqual(self.brief(), ('healthy', [], None))
        self.assertEqual(lib.instant(self.row()['lastSuccessAt']), self.ago(2.9))
        # The newer copies removed by hand: the last one was still made less than three hours ago.
        self.answer = [self.copy(self.DATA, 0.5), self.copy(self.BOOT, 20)]
        self.assertEqual(self.brief(), ('healthy', [], None))

    def test_a_disk_without_a_new_copy_for_three_hours_is_missed_and_named(self):
        self.answer = [self.copy(self.BOOT, 1), self.copy(self.DATA, 5.2)]
        self.assertEqual(self.brief(), ('missed', ['BACKUP_STALE'], '자료 디스크 5시간째 새 사본 없음'))
        self.assertEqual(lib.instant(self.row()['lastSuccessAt']), self.ago(5.2))
        later = self.now + dt.timedelta(hours=2.1)
        self.answer = [self.copy(self.BOOT, 1), self.copy(self.DATA, -1.1)]
        self.assertEqual(self.brief(now=later), ('missed', ['BACKUP_STALE'], '부팅 디스크 3시간째 새 사본 없음'))
        # Google copies while this PC sleeps, so its sleep does not excuse an old copy.
        self.assertEqual(self.brief(now=later, suspended=[(self.ago(9), self.ago(-2))])[0], 'missed')

    def test_only_finished_copies_of_the_two_disks_count(self):
        self.answer = [self.copy(self.BOOT, 1), self.copy(self.DATA, 1, 'UPLOADING'), self.copy(self.DATA, 1, 'FAILED'), self.copy('synk-company-data', 1),
                       self.copy(self.DATA, 7)]
        self.assertEqual(self.brief(), ('missed', ['BACKUP_STALE'], '자료 디스크 7시간째 새 사본 없음'))
        # A row without a disk or a readable time is passed over; the others still count.
        self.answer = [{'status': 'READY'}, {**self.copy(self.DATA, 1), 'creationTimestamp': 'x'}, self.copy(self.BOOT, 1), self.copy(self.DATA, 2)]
        self.assertEqual(self.brief(), ('healthy', [], None))

    def test_an_unanswered_question_is_not_a_stopped_copy_until_a_day_awake(self):
        self.row()
        self.answer = subprocess.TimeoutExpired('node', 45)
        later = lambda hours: self.now + dt.timedelta(hours=hours)
        self.assertEqual(self.brief(now=later(3)), ('pending', [], '이번에는 사본 목록을 못 읽음'))
        self.assertNotIn('pending', health.BAD)
        self.assertEqual(self.brief(now=later(26))[0], 'pending')
        self.assertEqual(lib.instant(self.row(now=later(26))['lastSuccessAt']), self.ago(1))
        self.assertEqual(self.brief(now=later(28)), ('unknown', ['SNAPSHOT_LIST_UNREADABLE'], '하루 넘게 사본 목록을 못 읽음'))
        self.assertEqual(self.brief(now=later(28), suspended=[(later(4), later(14))])[0], 'pending')
        # One answer starts the count again.
        self.answer = [self.copy(self.BOOT, -28), self.copy(self.DATA, -28)]
        self.assertEqual(self.brief(now=later(29))[0], 'healthy')
        self.answer = OSError()
        self.assertEqual(self.brief(now=later(30))[0], 'pending')

    def test_an_open_alarm_stands_until_an_answer_says_otherwise(self):
        alarm = lambda hours: {x: self.row(now=self.now + dt.timedelta(hours=hours)).get(x) for x in ('status', 'codes', 'signature', 'lastSuccessAt')}
        self.answer = [self.copy(self.BOOT, 0), self.copy(self.DATA, 5)]
        told = alarm(0)
        self.assertEqual((told['status'], told['lastSuccessAt']), ('missed', lib.stamp(self.ago(5))))
        self.answer = ValueError()
        self.assertEqual(alarm(1), told)
        self.assertEqual(self.brief(now=self.now + dt.timedelta(hours=1))[2], '자료 디스크 6시간째 새 사본 없음, 이번에는 사본 목록을 못 읽음')
        # A copy taken by hand long ago stays on the list when the hourly ones are gone. It is not the last one that was made.
        self.answer = [self.copy(self.BOOT, 700)]
        self.assertEqual(alarm(25)['lastSuccessAt'], told['lastSuccessAt'])
        self.assertEqual(self.brief(now=self.now + dt.timedelta(hours=25))[2], '부팅 디스크 25시간째 새 사본 없음, 자료 디스크 사본이 하나도 없음')
        # A day after the copies stop Google has deleted them all. When the last one was made is still known, and a round without
        # an answer does not solve it.
        self.answer = []
        gone = alarm(25)
        self.assertEqual((gone['status'], gone['lastSuccessAt']), ('missed', told['lastSuccessAt']))
        self.assertEqual(self.brief(now=self.now + dt.timedelta(hours=25))[2], '부팅 디스크 사본이 하나도 없음, 자료 디스크 사본이 하나도 없음')
        self.answer = ValueError()
        self.assertEqual(alarm(26), gone)
        # More than a day of them is noted in the same alarm. Neither that nor the answer after it tells the same stop again.
        self.assertEqual(alarm(60), gone)
        self.assertTrue(self.brief(now=self.now + dt.timedelta(hours=60))[2].endswith(', 하루 넘게 사본 목록을 못 읽음'))
        self.answer = []
        self.assertEqual(alarm(61), gone)
        self.answer = [self.copy(self.BOOT, -61), self.copy(self.DATA, -61)]
        self.assertEqual(alarm(61), {'status': 'healthy', 'codes': [], 'signature': None, 'lastSuccessAt': lib.stamp(self.ago(-61))})

    def test_a_worse_stop_is_told_again_but_the_same_one_is_not(self):
        seen = []
        # Hours from the start: this round, the last copy of the boot disk and of the data disk.
        for hours, boot, data in ((0, -1, -5), (3, 2, -5), (6, 2, -5), (20, 2, None), (27, None, None), (28, 27, 27), (33, 27, 32)):
            self.answer = [self.copy(disk, -at) for disk, at in ((self.BOOT, boot), (self.DATA, data)) if at is not None]
            seen.append(self.row(now=self.now + dt.timedelta(hours=hours)).get('signature'))
        self.assertEqual(seen[0], seen[1])
        self.assertIsNone(seen[5])
        self.assertEqual(len(set(seen)), 6)
        self.assertTrue(all(re.fullmatch('[0-9a-f]{16}', x) for x in seen if x))

    def test_a_question_never_answered_is_told_too_and_a_broken_note_is_written_anew(self):
        for text in (None, '{broken', '[1]', '{"stopped": 5, "lastCopy": [2], "unreadSince": 7}', '{"stopped": {"x": "old"}, "lastCopy": {"x": 1}}'):
            path = self.root / health.SERVERDISK['receipt']
            if text: path.write_text(text, encoding='utf-8')
            for answer in (ValueError(), [5], {'x': 1}, None):
                self.answer = answer
                self.assertEqual((self.brief()[0], self.row()['lastSuccessAt']), ('pending', None), (text, answer))
            self.assertEqual(self.brief(now=self.now + dt.timedelta(hours=25))[0], 'unknown')
            self.answer = [self.copy(self.BOOT, 1), self.copy(self.DATA, 1)]
            self.assertEqual(self.brief()[0], 'healthy')

    def test_the_question_keeps_the_token_inside_node_and_a_refusal_is_an_error(self):
        seen = {}
        def run(outcome):
            def call(args, **options):
                seen.update(options, args=args)
                return subprocess.CompletedProcess(args, *outcome)
            return call
        self.assertEqual(ask_google(health.SERVERDISK, run((0, b'[]', b''))), [])
        self.assertEqual((seen['timeout'], seen['creationflags']), (45, health.HELPER_FLAGS))
        self.assertTrue(Path(seen['args'][3]).is_file())
        self.assertEqual(seen['args'][4], health.SERVERDISK['project'])
        for outcome in ((1, b'[]', b''), (0, b'', b'')):
            with self.assertRaises(ValueError): ask_google(health.SERVERDISK, run(outcome))
        # The real script, with stand-ins for the token and the network: what it prints is the list and nothing else.
        policy = self.root / 'policy.js'
        policy.write_text("exports.벌텍스토큰 = async () => 'SECRET-TOKEN'; const ok = !__filename.includes('refused');\n"
            "globalThis.fetch = async (url, o) => ({ ok, status: 403, json: async () => ({ items: [{ url, sent: o.headers.authorization === 'Bearer SECRET-TOKEN' }] }) });\n",
            encoding='utf-8')
        refused = self.root / 'refused.js'; refused.write_bytes(policy.read_bytes())
        ask = lambda file: subprocess.run([*seen['args'][:3], str(file), 'some-project'], capture_output=True, stdin=subprocess.DEVNULL, timeout=60)
        answered, denied = ask(policy), ask(refused)
        row = json.loads(answered.stdout)[0]
        self.assertTrue(row['sent'])
        self.assertTrue(row['url'].startswith('https://compute.googleapis.com/compute/v1/projects/some-project/global/snapshots?orderBy=creationTimestamp%20desc&'))
        self.assertNotIn(b'SECRET-TOKEN', answered.stdout + answered.stderr + denied.stdout + denied.stderr)
        self.assertEqual((denied.returncode, denied.stdout), (1, b''))

    def test_the_alarm_names_the_server_copy(self):
        self.answer = [self.copy(self.BOOT, 6), self.copy(self.DATA, 6)]
        summary = health.gather(self.root, lib, {'components': []}, {'space': {'exists': False}}, self.now)
        self.assertEqual((summary['status'], summary['issues']), ('attention', [{'component': 'serverdisk', 'code': 'BACKUP_STALE'}]))
        self.assertIn('회사 서버 한 시간 사본: 부팅 디스크 6시간째 새 사본 없음, 자료 디스크 6시간째 새 사본 없음',
                      health.choose_event(summary, {}, self.now, lib)[0]['body'])
        # The digest reads at most 20 rows, and an id it accepts.
        self.assertRegex(health.SERVERDISK['id'], r'^[a-z][a-z0-9-]{0,30}$')


class ServerStatusTests(unittest.TestCase):
    """read-status.cjs healthOf: research receipts that checked collect and found it absent are failed (GB1)."""

    def judge(self, source_checks):
        now = '2026-12-05T03:00:00Z'
        script = r"""
const { healthOf } = require(process.argv[1]);
const now = Date.parse(process.argv[2]);
const checks = JSON.parse(process.argv[3]);
const iso = (ms) => new Date(ms).toISOString();
const unit = { ActiveState: 'active', UnitFileState: 'enabled' };
const last = { status: 'success', completedAt: iso(now - 3600e3), receipt: { remoteVerifiedAt: iso(now - 3600e3) }, ...(checks === null ? {} : { sourceChecks: checks }) };
const value = { current: { status: 'success', role: 'research' }, lastSuccess: last, timer: unit, watchTimer: unit,
  heartbeat: { event: 'SYNK_SERVER_BACKUP_HEALTHY', role: 'research', checkedAt: iso(now - 600e3) } };
process.stdout.write(healthOf({ role: 'research' }, value, now));
"""
        out = subprocess.run(['node', '-e', script, str(REPO / 'tools' / 'server-backup' / 'read-status.cjs'), now, json.dumps(source_checks)],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        return out.stdout

    def test_research_receipt_with_absent_collect_is_failed(self):
        self.assertEqual(self.judge([{'kind': 'collect', 'present': False}]), 'failed')

    def test_research_receipt_with_present_collect_is_healthy(self):
        self.assertEqual(self.judge([{'kind': 'collect', 'present': True}, {'kind': 'argon'}]), 'healthy')

    def test_old_research_receipt_without_collect_check_stays_healthy(self):
        self.assertEqual(self.judge([{'kind': 'argon'}]), 'healthy')
        self.assertEqual(self.judge(None), 'healthy')


if __name__ == '__main__': unittest.main()
