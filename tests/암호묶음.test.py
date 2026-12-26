# python -X utf8 -B tests/암호묶음.test.py — 복원 묶음(tools/복원/암호묶음.py)의 왕복 · 증분 · 끊긴 뒤 이어 하기를 가짜 드라이브로 본다. 진짜 드라이브는 건드리지 않는다.
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import stat
import unittest
from unittest import mock
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TOOL = REPO / 'tools' / '복원'
sys.path.insert(0, str(TOOL))
spec = importlib.util.spec_from_file_location('암호묶음', TOOL / '암호묶음.py')
M = importlib.util.module_from_spec(spec)
sys.modules['암호묶음'] = M
spec.loader.exec_module(M)
PASS = '시험용 암호 — 진짜 아님 12345'


class FakeDest:
    needs_confirm = False

    def __init__(self, root):
        self.root = Path(root)
        self.fail = None
        self.puts = []
        self.answer = True

    def put(self, path, folder, name=None):
        if self.fail:
            raise RuntimeError(self.fail)
        target = self.root / folder / (name or Path(path).name)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        self.puts.append(target.name)
        return 'id-' + target.name

    def replace(self, path, folder, name):
        return self.put(path, folder, name)

    def listing(self, folder):
        base = self.root / folder
        return sorted(p.name for p in base.iterdir()) if base.is_dir() else []

    def remove(self, folder, name):
        (self.root / folder / name).unlink()

    def confirm(self, folder, name, md5, size):
        return self.answer


class Slow(FakeDest):
    """G:처럼 복사와 올라감이 따로인 목적지. answer가 True면 넣은 파일만 올라간 것으로 답한다."""
    needs_confirm = True

    def __init__(self, root):
        super().__init__(root)
        self.answer = False

    def confirm(self, folder, name, md5, size):
        return (self.root / folder / name).exists() if self.answer is True else self.answer


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.keydir = Path(tempfile.mkdtemp(prefix='복원열쇠시험'))
        script = ("const a=require(process.argv[1]);const fs=require('fs');const k=a.makeKeys(process.argv[2]);"
                  "fs.writeFileSync(process.argv[3]+'/공개키.pem',k.pubPem);fs.writeFileSync(process.argv[3]+'/비밀키_잠금.json',JSON.stringify(k.locked));")
        subprocess.run(['node', '-e', script, str(TOOL / '암호.js'), PASS, str(cls.keydir)], check=True)
        cls.public = cls.keydir / '공개키.pem'
        cls.passfile = cls.keydir / 'pass.txt'
        cls.passfile.write_text(PASS, encoding='utf-8')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.keydir, ignore_errors=True)

    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix='복원묶음시험'))
        self.home = self.base / 'home'
        self.home.mkdir()
        os.environ['SYNK_복원_임시'] = str(self.base / 'temp')
        self.a, self.b = FakeDest(self.base / 'a'), FakeDest(self.base / 'b')
        self.ctx = M.Context(home=self.home, temp=M.Temp(self.home), unmet23=self.a, yuhbs=self.b, public_key=self.public, log=lambda *_: None, sleep=lambda *_: None)
        up = mock.patch.object(M, 'up_seconds', lambda: float('inf'))  # 막 켠 PC에서 돌려도 기다리지 않게
        up.start()
        self.addCleanup(up.stop)

    def tearDown(self):
        os.environ.pop('SYNK_복원_임시', None)
        shutil.rmtree(self.base, ignore_errors=True)

    def write(self, rel, text='내용'):
        p = self.home / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8')
        return p

    def restore(self, folder, home2, codes=(0,)):
        done = subprocess.run(['node', str(TOOL / '복원풀기.cjs'), '--집', str(home2), '--폴더', str(folder), '--비밀키', str(self.keydir / '비밀키_잠금.json'),
                               '--암호파일', str(self.passfile), '--임시', str(self.base / 'unpack'), '--json'], capture_output=True, text=True, encoding='utf-8')
        self.assertIn(done.returncode, codes, done.stderr)
        return json.loads(done.stdout.strip().splitlines()[-1])


class WholeBundle(Base):
    def setUp(self):
        super().setUp()
        self.ctx.force_now = True  # 최소 간격은 따로 본다(test_min_interval)
        self.keys = self.home / '.synk-backup-key'
        self.keys.mkdir()
        shutil.copyfile(self.public, self.keys / '공개키.pem')
        self.write('.synk-backup-key/비밀키_잠금.json', '{"잠김":1}')

    def bundle(self):
        return M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=2, roots=[M.Root(self.home / 'SYNK_보안')],
                        generated=lambda h: {'.synk-복원/환경변수.json': b'{"A":1}'})

    def enc_names(self, dest):
        return [n for n in dest.listing('열쇠') if n.endswith('.enc')]

    def test_ledger_lists_only_the_latest_version(self):
        self.write('SYNK_보안/가.txt', '가')
        self.write('SYNK_보안/나.txt', '나')
        bundle = self.bundle()
        M.run_bundle(self.ctx, bundle)
        (self.home / 'SYNK_보안' / '나.txt').unlink()
        self.ctx.allow_shrink = True
        M.run_bundle(self.ctx, bundle)
        self.assertEqual(sorted(M.Ledger(self.home, '열쇠').files), ['SYNK_보안/가.txt'])

    def test_lost_whole_part_makes_a_new_version_for_both(self):
        self.write('SYNK_보안/키.txt', 'x')
        bundle = self.bundle()
        self.a.fail = 'UNMET23_G_NOT_MOUNTED'
        M.run_bundle(self.ctx, bundle)
        self.assertEqual((len(self.enc_names(self.a)), len(self.enc_names(self.b))), (0, 1))
        for leftover in (self.base / 'temp' / '열쇠').glob('*.enc*'):
            leftover.unlink()
        self.a.fail = None
        report = M.run_bundle(self.ctx, bundle)  # 지문이 그대로여도 새 판을 만들어 양쪽에 둔다
        self.assertIn('BUNDLE_PART_REQUEUED', report['issues'])
        self.assertEqual(report['made'], 1)
        self.assertEqual((len(self.enc_names(self.a)), len(self.enc_names(self.b))), (1, 2))

    def test_round_trip_restores_same_bytes_and_generated(self):
        self.write('SYNK_보안/클로드키.txt', 'sk-시험값')
        self.write('SYNK_보안/폴더/한글 이름.json', '{"a":1}')
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['made'], 1)
        home2 = self.base / 'home2'
        home2.mkdir()
        result = self.restore(self.base / 'a' / '열쇠', home2)
        self.assertEqual(result['풀림'], 3)
        self.assertEqual((home2 / 'SYNK_보안/클로드키.txt').read_text(encoding='utf-8'), 'sk-시험값')
        self.assertEqual((home2 / 'SYNK_보안/폴더/한글 이름.json').read_text(encoding='utf-8'), '{"a":1}')
        self.assertTrue((home2 / '.synk-복원/환경변수.json').exists())
        self.assertFalse((home2 / '.synk-복원/조각목록').exists())

    def test_ciphertext_has_no_plaintext(self):
        self.write('SYNK_보안/비밀.txt', 'THIS-IS-THE-SECRET-VALUE-0123456789')
        M.run_bundle(self.ctx, self.bundle())
        part = next(p for p in (self.base / 'b' / '열쇠').iterdir() if p.name.endswith('.enc'))
        raw = part.read_bytes()
        self.assertNotIn(b'THIS-IS-THE-SECRET-VALUE', raw)
        self.assertNotIn('SYNK_보안'.encode(), raw)

    def test_unchanged_makes_nothing_and_change_makes_new_version(self):
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        before = len(self.a.puts)
        again = M.run_bundle(self.ctx, self.bundle())
        self.assertTrue(again['unchanged'])
        self.assertEqual(len(self.a.puts), before)  # 조각도 열쇠 파일도 다시 안 올린다
        time.sleep(1.1)
        self.write('SYNK_보안/a.txt', '22')
        self.assertEqual(M.run_bundle(self.ctx, self.bundle())['made'], 1)
        self.assertEqual(len(self.enc_names(self.a)), 2)

    def test_key_files_keep_versioned_copy_and_republish_when_changed(self):
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        key_id = M.key_id_of((self.keys / '공개키.pem').read_text(encoding='utf-8'))
        for dest in (self.a, self.b):
            names = dest.listing('열쇠')
            for name in ('비밀키_잠금.json', '공개키.pem', f'비밀키_잠금-{key_id}.json'):
                self.assertIn(name, names)
        before = len(self.b.puts)
        self.write('.synk-backup-key/비밀키_잠금.json', '{"잠김":2}')
        M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(len(self.b.puts), before + 2)  # 이름 없는 판과 번호 붙은 판

    def test_missing_key_file_is_an_issue(self):
        (self.keys / '공개키.pem').unlink()
        self.write('SYNK_보안/a.txt', '1')
        self.assertIn('KEY_FILE_MISSING', M.run_bundle(self.ctx, self.bundle())['issues'])

    def test_prune_keeps_recent_and_first_of_each_day_and_never_touches_other_names(self):
        (self.base / 'a' / '열쇠').mkdir(parents=True)
        for i in range(4):
            (self.base / 'a' / '열쇠' / f'열쇠-20261101T00000{i}Z-001.tar.zst.enc').write_bytes(b'x')
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        names = self.a.listing('열쇠')
        self.assertIn('비밀키_잠금.json', names)
        self.assertIn('열쇠-20261101T000000Z-001.tar.zst.enc', names)  # 그날 첫 판
        self.assertIn('열쇠-20261101T000003Z-001.tar.zst.enc', names)  # 최근 2판 안
        self.assertNotIn('열쇠-20261101T000001Z-001.tar.zst.enc', names)
        self.assertNotIn('열쇠-20261101T000002Z-001.tar.zst.enc', names)

    def test_whole_keep_limits_daily_firsts_to_days(self):
        names = [f'열쇠-202611{d:02}T000000Z-001.tar.zst.enc' for d in range(1, 11)]
        self.assertEqual(M.whole_keep(names, 2, days=3), set(names[-3:]))

    def test_part_names_are_unique_and_old_names_still_match(self):
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        new = self.enc_names(self.a)[0]
        self.assertRegex(new, r'-001-[0-9a-f]{6}\.tar\.zst\.enc$')
        self.assertEqual(M.PART_NAME.match(new)['bundle'], '열쇠')
        self.assertEqual(M.PART_NAME.match('열쇠-20261109T102348Z-001.tar.zst.enc')['seq'], '001')

    def test_min_interval_limits_versions_but_any_change_goes_up_after_it(self):
        self.ctx.force_now = False
        self.write('SYNK_보안/진짜키.txt', 'k')
        bundle = self.bundle()
        M.run_bundle(self.ctx, bundle)
        before = len(self.enc_names(self.a))
        time.sleep(1.1)
        self.write('SYNK_보안/진짜키.txt', 'k2')
        report = M.run_bundle(self.ctx, bundle)
        self.assertTrue(report['notDue'])
        self.assertEqual(len(self.enc_names(self.a)), before)
        ledger = M.Ledger(self.home, '열쇠')
        ledger.meta['wholeAt'] = '2026-01-01T00:00:00Z'
        ledger.save_meta()
        self.assertEqual(M.run_bundle(self.ctx, bundle)['made'], 1)
        self.assertEqual(M.Ledger(self.home, '열쇠').files['SYNK_보안/진짜키.txt'][0], 2)
        time.sleep(1.1)
        self.write('SYNK_보안/진짜키.txt', 'k33')
        self.ctx.force_now = True  # --지금
        self.assertEqual(M.run_bundle(self.ctx, bundle)['made'], 1)

    def test_list_error_makes_no_new_version_and_keeps_old(self):
        self.write('SYNK_보안/폴더/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        first = self.enc_names(self.a)
        self.write('SYNK_보안/폴더/b.txt', '2')
        real = os.scandir

        def denied(path):
            if str(path).endswith('폴더'):
                raise PermissionError('막힘')
            return real(path)
        M.os.scandir = denied
        try:
            report = M.run_bundle(self.ctx, self.bundle())
        finally:
            M.os.scandir = real
        self.assertIn('WHOLE_BUNDLE_LIST_ERROR', report['issues'])
        self.assertEqual(self.enc_names(self.a), first)

    def test_vanished_folder_is_not_a_list_error(self):
        self.write('SYNK_보안/a.txt', '1')
        problems = []
        root = M.Root(self.home / '없는폴더')
        self.assertEqual(list(M.walk_root(root, self.home, problems)), [])
        self.assertEqual(problems, [])

    def test_required_root_empty_stops_new_version(self):
        self.write('SYNK_보안/a.txt', '1')
        bundle = M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=2, roots=[M.Root(self.home / 'SYNK_보안'), M.Root(self.home / '.ssh', required=True)])
        report = M.run_bundle(self.ctx, bundle)
        self.assertIn('WHOLE_BUNDLE_LIST_ERROR', report['issues'])
        self.assertEqual(self.enc_names(self.a), [])

    def test_shrink_guard_and_allow_flag(self):
        files = [self.write(f'SYNK_보안/{i}.txt', '1') for i in range(10)]
        M.run_bundle(self.ctx, self.bundle())
        first = self.enc_names(self.a)
        for f in files[:5]:
            f.unlink()
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertIn('WHOLE_BUNDLE_SHRANK', report['issues'])
        self.assertEqual(self.enc_names(self.a), first)
        self.ctx.allow_shrink = True
        self.assertEqual(M.run_bundle(self.ctx, self.bundle())['made'], 1)

    def test_too_big_whole_bundle_stops(self):
        big = self.write('SYNK_보안/큰.bin', 'x')
        with open(big, 'wb') as f:
            f.truncate(M.KEYS_RAW_LIMIT + 1)
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertIn('BUNDLE_WHOLE_TOO_BIG', report['issues'])
        self.assertEqual(self.enc_names(self.a), [])

    def test_incomplete_whole_keeps_old_versions_and_retries(self):
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        first = self.enc_names(self.a)
        real_open = M.open_retry

        def fail_one(path, *a, **k):
            if Path(path).name == 'a.txt':
                raise OSError('잠김')
            return real_open(path, *a, **k)
        M.open_retry = fail_one
        try:
            time.sleep(1.1)
            self.write('SYNK_보안/a.txt', '22')
            self.write('SYNK_보안/b.txt', '3')
            report = M.run_bundle(self.ctx, self.bundle())
        finally:
            M.open_retry = real_open
        self.assertIn('WHOLE_BUNDLE_INCOMPLETE', report['issues'])
        self.assertEqual(self.enc_names(self.a), first)  # 온전하지 않은 판은 올리지 않고 옛 판도 그대로다
        self.assertEqual(self.enc_names(self.b), [n for n in self.enc_names(self.b) if n in first])
        self.assertEqual(list((self.base / 'temp' / '열쇠').glob('*.enc')), [])
        again = M.run_bundle(self.ctx, self.bundle())
        self.assertFalse(again['unchanged'])  # 지문을 안 남겨 다시 만든다
        self.assertEqual(again['issues'], [])

    def test_key_files_on_slow_destination_look_at_remote_every_time(self):
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        slow.answer = True  # 조각은 넣는 대로 대조되게
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        ledger = M.Ledger(self.home, '열쇠')
        self.assertIn('unmet23:비밀키_잠금.json', ledger.meta['keyCopies'])  # 복사만 했다
        self.assertIn('77yuhbs:비밀키_잠금.json', ledger.meta['keyFiles'])
        self.assertNotIn('unmet23:비밀키_잠금.json', ledger.meta['keyFiles'])  # unmet23에는 끝 표시를 두지 않는다
        puts = len(slow.puts)
        slow.answer = False
        self.assertEqual(M.run_bundle(self.ctx, self.bundle())['issues'], [])  # 아직 올라가는 중
        self.assertEqual(len(slow.puts), puts)
        slow.answer = True
        M.run_bundle(self.ctx, self.bundle())
        ledger = M.Ledger(self.home, '열쇠')
        self.assertNotIn('unmet23:비밀키_잠금.json', ledger.meta['keyCopies'])
        self.assertEqual(len(slow.puts), puts)
        # 올라간 뒤 원격에서 사라지면 표시가 없으니 다시 넣는다
        slow.answer = False
        M.run_bundle(self.ctx, self.bundle())
        self.assertGreater(len(slow.puts), puts)

    def test_key_files_metadata_unavailable_is_reported_and_copied_again_when_late(self):
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        slow.answer = True
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        slow.answer = None
        puts = len(slow.puts)
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertIn('unmet23:UNMET23_METADATA_UNAVAILABLE', report['issues'])
        self.assertEqual(len(slow.puts), puts)
        ledger = M.Ledger(self.home, '열쇠')
        for row in ledger.meta['keyCopies'].values():
            row['at'] = '2026-01-01T00:00:00Z'
        ledger.save_meta()
        M.run_bundle(self.ctx, self.bundle())
        self.assertGreater(len(slow.puts), puts)

    def test_key_files_never_verified_are_copied_again_and_reported(self):
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        slow.answer = True
        self.write('SYNK_보안/a.txt', '1')
        M.run_bundle(self.ctx, self.bundle())
        ledger = M.Ledger(self.home, '열쇠')
        for row in ledger.meta['keyCopies'].values():
            row['at'] = '2026-01-01T00:00:00Z'
        ledger.save_meta()
        slow.answer = False
        puts = len(slow.puts)
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertIn('unmet23:UNMET23_NOT_VERIFIED', report['issues'])
        self.assertGreater(len(slow.puts), puts)


class Waiting(Base):
    """G: 복사는 올라간 것이 아니다(11-09 GPT 설계 검토)."""

    def setUp(self):
        super().setUp()
        self.ctx.unmet23 = self.slow = Slow(self.base / 'a')
        self.write('projects/a.jsonl', '내용')
        self.bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])

    def temp_parts(self):
        return list((self.base / 'temp' / '비공개문서').glob('*.enc'))

    def test_copied_but_unverified_keeps_part_until_that_destination_is_verified(self):
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['waiting'], 1)
        self.assertEqual(len(self.b.puts), 1)
        self.assertIn('projects/a.jsonl', M.Ledger(self.home, '비공개문서').files)  # 77yuhbs에는 대조됐다
        self.assertEqual(len(self.temp_parts()), 1)

    def test_verified_later_finishes_without_recopying(self):
        M.run_bundle(self.ctx, self.bundle)
        puts = len(self.slow.puts), len(self.b.puts)
        self.slow.answer = True
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['issues'], [])
        self.assertEqual((len(self.slow.puts), len(self.b.puts)), puts)
        self.assertEqual(self.temp_parts(), [])
        self.assertIn('projects/a.jsonl', M.Ledger(self.home, '비공개문서').files)

    def test_waiting_on_one_destination_does_not_stop_the_other(self):
        M.run_bundle(self.ctx, self.bundle)
        self.write('projects/새것.jsonl', '새 파일')
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['made'], 1)
        self.assertEqual(report['waiting'], 2)
        self.assertEqual(len(self.b.puts), 2)
        self.assertIn('projects/새것.jsonl', M.Ledger(self.home, '비공개문서').files)
        self.assertEqual(len(self.temp_parts()), 2)

    def test_ledger_gets_final_destinations_when_the_blocked_side_finishes(self):
        M.run_bundle(self.ctx, self.bundle)
        first = M.Ledger(self.home, '비공개문서').parts()
        self.assertEqual(len(first), 1)
        self.assertFalse(first[0]['dests']['unmet23'].get('done'))
        self.slow.answer = True
        M.run_bundle(self.ctx, self.bundle)
        last = M.Ledger(self.home, '비공개문서').parts()[-1]
        self.assertEqual(last['name'], first[0]['name'])
        self.assertTrue(last['allDone'])
        self.assertTrue(last['dests']['unmet23']['done'])

    def test_part_left_in_another_temp_place_is_still_delivered(self):
        first, second = self.base / 'temp1', self.base / 'temp2'

        class Moved(M.Temp):
            place = first

            def candidates(self):
                return [first, second]

            def root(self):
                self.place.mkdir(parents=True, exist_ok=True)
                return self.place

        self.ctx.temp = Moved(self.home)
        M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(len(list((first / '비공개문서').glob('*.enc'))), 1)
        Moved.place = second  # D: 여유가 줄어 임시 자리가 바뀌었다
        self.slow.answer = True
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['waiting'], 0)
        self.assertEqual(list((first / '비공개문서').glob('*.enc')), [])
        self.assertTrue(M.Ledger(self.home, '비공개문서').parts()[-1]['allDone'])

    def test_lock_stays_put_when_temp_place_moves(self):
        temp = M.Temp(self.home)
        self.assertEqual(temp.lock_file('열쇠'), self.base / 'temp' / '열쇠' / '.묶음잠금')

    def test_lost_temp_part_is_bundled_again_for_both_destinations(self):
        M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(list(M.Ledger(self.home, '비공개문서').meta['미완조각']), [self.temp_parts()[0].name])
        for leftover in (self.base / 'temp' / '비공개문서').glob('*.enc*'):
            leftover.unlink()
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertIn('BUNDLE_PART_REQUEUED', report['issues'])
        self.assertEqual(report['made'], 1)  # 같은 회차에 양쪽으로 다시 묶는다
        self.assertEqual((len(self.slow.puts), len(self.b.puts)), (2, 2))
        self.slow.answer = True
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['waiting'], 0)
        self.assertEqual(self.temp_parts(), [])
        self.assertEqual(M.Ledger(self.home, '비공개문서').meta['미완조각'], {})
        self.assertIn('projects/a.jsonl', M.Ledger(self.home, '비공개문서').files)

    def test_requeue_leaves_files_a_newer_part_already_took(self):
        ledger = M.Ledger(self.home, '비공개문서')
        ledger.files = {'옛것': [1, 1, 0, '잃은조각'], '새것': [1, 1, 0, '다른조각']}
        ledger.meta['미완조각'] = {'잃은조각': 'x', '있는조각': 'x'}
        self.assertEqual(M.requeue_lost_parts(self.bundle, ledger, {'있는조각'}), ['BUNDLE_PART_REQUEUED'])
        self.assertEqual(list(ledger.files), ['새것'])
        self.assertEqual(list(ledger.meta['미완조각']), ['있는조각'])

    def test_backlog_limit_is_checked_inside_the_same_run(self):
        self.write('projects/b.jsonl', '둘째')
        real = M.batches, M.TEMP_BACKLOG_BYTES
        M.batches, M.TEMP_BACKLOG_BYTES = (lambda todo: [[row] for row in todo]), 0
        try:
            report = M.run_bundle(self.ctx, self.bundle)
        finally:
            M.batches, M.TEMP_BACKLOG_BYTES = real
        self.assertIn('BUNDLE_TEMP_BACKLOG', report['issues'])
        self.assertEqual(report['made'], 1)

    def test_copy_failing_on_one_destination_does_not_stop_the_other(self):
        self.slow.fail = 'UNMET23_G_LOW_SPACE'
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['issues'], ['unmet23:UNMET23_G_LOW_SPACE'])
        self.write('projects/새것.jsonl', '새 파일')
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['made'], 1)
        self.assertEqual(len(self.b.puts), 2)
        self.slow.fail = None
        self.slow.answer = True
        report = M.run_bundle(self.ctx, self.bundle)  # 막혔던 쪽이 풀리면 밀린 조각이 다 간다
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['waiting'], 0)
        self.assertEqual(len(self.temp_parts()), 0)
        self.assertEqual(len(self.slow.puts), 2)

    def test_part_that_reached_nowhere_blocks_new_parts_and_stays_out_of_ledger(self):
        self.slow.fail = 'UNMET23_G_NOT_MOUNTED'
        self.b.fail = 'DRIVE_HTTP_500: 시험'
        M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(M.Ledger(self.home, '비공개문서').files, {})
        self.write('projects/새것.jsonl', '새 파일')
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertEqual(report['made'], 0)
        self.assertEqual(len(self.temp_parts()), 1)

    def test_too_much_backlog_stops_new_parts_and_reports(self):
        M.run_bundle(self.ctx, self.bundle)
        original = M.TEMP_BACKLOG_BYTES
        M.TEMP_BACKLOG_BYTES = 0
        try:
            self.write('projects/새것.jsonl', '새 파일')
            report = M.run_bundle(self.ctx, self.bundle)
        finally:
            M.TEMP_BACKLOG_BYTES = original
        self.assertIn('BUNDLE_TEMP_BACKLOG', report['issues'])
        self.assertEqual(report['made'], 0)

    def test_room_check_scales_with_file_size(self):
        g = M.UnmetG(self.base / 'g')
        real = M.shutil.disk_usage

        class Usage:
            free = 5 << 30
        M.shutil.disk_usage = lambda *_: Usage
        try:
            self.assertTrue(g.has_room(1 << 20))
            self.assertFalse(g.has_room(4 << 30))
            Usage.free = 1 << 30
            self.assertFalse(g.has_room(1 << 20))
        finally:
            M.shutil.disk_usage = real

    def test_metadata_unavailable_is_an_issue_not_success(self):
        self.slow.answer = None
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertIn('unmet23:UNMET23_METADATA_UNAVAILABLE', report['issues'])
        self.assertEqual(len(self.temp_parts()), 1)  # 대조 전에는 임시를 안 지운다

    def test_late_copy_is_copied_again_and_reported(self):
        M.run_bundle(self.ctx, self.bundle)
        side = Path(str(self.temp_parts()[0]) + '.json')
        body = json.loads(side.read_text(encoding='utf-8'))
        body['dests']['unmet23']['copiedAt'] = '2026-01-01T00:00:00Z'
        side.write_text(json.dumps(body, ensure_ascii=False), encoding='utf-8')
        before = len(self.slow.puts)
        report = M.run_bundle(self.ctx, self.bundle)
        self.assertIn('unmet23:UNMET23_NOT_VERIFIED', report['issues'])
        self.assertEqual(len(self.slow.puts), before + 1)


class Locking(Base):
    def test_second_run_on_same_bundle_is_skipped_and_leaves_parts_alone(self):
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('대화기록', 'incremental', ('77yuhbs',), roots=[M.Root(self.home / 'projects')])
        temp = self.base / 'temp' / '대화기록'
        temp.mkdir(parents=True)
        other_partial = temp / '다른회차.tar.zst.enc.part'
        other_partial.write_bytes(b'x')
        with M.BundleLock(temp / '.묶음잠금'):
            done = subprocess.run([sys.executable, '-X', 'utf8', '-B', '-c', (
                'import importlib.util,sys;from pathlib import Path;'
                f'sys.path.insert(0,r"{TOOL}");s=importlib.util.spec_from_file_location("m",r"{TOOL / "암호묶음.py"}");m=importlib.util.module_from_spec(s);sys.modules["m"]=s.name and m;s.loader.exec_module(m);'
                f'lock=m.BundleLock(Path(r"{temp / ".묶음잠금"}"))\n'
                'try:\n    lock.__enter__();print("잡음")\nexcept m.BundleBusy:\n    print("바쁨")')], capture_output=True, text=True, encoding='utf-8')
            self.assertEqual(done.stdout.strip(), '바쁨', done.stderr)
        self.assertTrue(other_partial.exists())


class Incremental(Base):
    def bundle(self, **kw):
        return M.Bundle('대화기록', 'incremental', ('77yuhbs',), roots=[M.Root(self.home / 'projects', skip_dirs=('memory',))], **kw)

    def test_second_run_sends_only_changes_and_newest_wins_on_restore(self):
        one = self.write('projects/a.jsonl', '첫째')
        self.write('projects/b.jsonl', '둘째')
        self.write('projects/memory/메모.md', '안 올림')
        first = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(first['files'], 2)
        time.sleep(1.1)
        one.write_text('첫째 더 긴 판', encoding='utf-8')
        second = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(second['files'], 1)
        third = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(third['made'], 0)
        ledger = M.Ledger(self.home, '대화기록')
        self.assertTrue(ledger.files['projects/a.jsonl'][3].startswith('대화기록-'))  # 어느 조각에 있는지 색인
        home2 = self.base / 'home2'
        home2.mkdir()
        result = self.restore(self.base / 'b' / '대화기록', home2)
        self.assertEqual((home2 / 'projects/a.jsonl').read_text(encoding='utf-8'), '첫째 더 긴 판')
        self.assertEqual((home2 / 'projects/b.jsonl').read_text(encoding='utf-8'), '둘째')
        self.assertFalse((home2 / 'projects/memory/메모.md').exists())
        self.assertEqual(result['건너뜀'], 1)  # 옛 판은 건너뛴다

    def test_failed_destination_keeps_part_and_state_then_resumes_without_reencrypting(self):
        self.write('projects/a.jsonl', '내용')
        two = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        self.b.fail = 'DRIVE_HTTP_500: 시험'
        report = M.run_bundle(self.ctx, two)
        self.assertEqual(report['issues'], ['77yuhbs:DRIVE_HTTP_500'])
        ledger = M.Ledger(self.home, '비공개문서')
        self.assertIn('projects/a.jsonl', ledger.files)  # 한 곳에는 갔으니 장부에 적는다
        self.assertEqual(len(self.a.puts), 1)
        made = list((self.base / 'temp' / '비공개문서').glob('*.enc'))
        self.assertEqual(len(made), 1)  # 막힌 쪽으로 보내려고 임시는 남긴다
        self.b.fail = None
        report = M.run_bundle(self.ctx, two)
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['made'], 0)  # 다시 암호화하지 않고 남은 조각만 올렸다
        self.assertEqual(len(self.a.puts), 1)  # 이미 올라간 쪽은 다시 안 올린다
        self.assertEqual(len(self.b.puts), 1)
        ledger = M.Ledger(self.home, '비공개문서')
        self.assertIn('projects/a.jsonl', ledger.files)
        self.assertEqual(list((self.base / 'temp' / '비공개문서').glob('*.enc')), [])

    def test_failed_leftover_blocks_new_parts(self):
        self.write('projects/a.jsonl', '내용')
        self.b.fail = 'DRIVE_HTTP_500: 시험'
        M.run_bundle(self.ctx, self.bundle())
        self.write('projects/c.jsonl', '새 파일')
        report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['made'], 0)
        self.assertEqual(len(list((self.base / 'temp' / '대화기록').glob('*.enc'))), 1)

    def test_quiet_defers_recent_files_but_force_after_takes_them(self):
        row = (Path('x'), 'x', 5, int(time.time() * 1e9))
        bundle = self.bundle(quiet=3600, force_after=7200)
        ledger = M.Ledger(self.home, '대화기록')
        picked, deferred = M.changed_files([row], ledger, bundle, time.time())
        self.assertEqual((picked, deferred), ([], 1))
        ledger.files['x'] = [1, 1, time.time() - 8000]
        picked, deferred = M.changed_files([row], ledger, bundle, time.time())
        self.assertEqual((picked, deferred), ([row], 0))
        ledger.files['x'] = [1, 1, time.time() - 100]
        self.assertEqual(M.changed_files([row], ledger, bundle, time.time())[1], 1)

    def test_force_after_also_covers_brand_new_files_that_never_go_quiet(self):
        bundle = self.bundle(quiet=3600, force_after=7200)
        ledger = M.Ledger(self.home, '대화기록')
        start = time.time()
        row = (Path('x'), 'x', 5, int(start * 1e9))
        self.assertEqual(M.changed_files([row], ledger, bundle, start)[1], 1)
        later = start + 7300
        row2 = (Path('x'), 'x', 9, int(later * 1e9))  # 그사이에도 계속 자랐다
        self.assertEqual(M.changed_files([row2], ledger, bundle, later)[0], [row2])
        ledger.commit([('x', 9, row2[3])], later, 'p')
        self.assertNotIn('x', ledger.meta.get('처음본때', {}))

    def test_files_restored_on_a_new_pc_are_not_uploaded_again(self):
        # 실제 흐름: 묶기 → 올리기 → 새 집에 풀기 → 새 집에서 다시 고르기. 시각이 소수 초를 거쳐도 장부와 같은 파일로 봐야 수십 GB를 다시 안 올린다.
        for index, moment in enumerate((1794169865764624639, 1794169865999999999, 1600000000123456789, 1794169865000000000)):
            p = self.write(f'projects/시각{index}.jsonl', f'내용 {index}')
            os.utime(p, ns=(moment, moment))
        bundle = self.bundle()
        M.run_bundle(self.ctx, bundle)
        home2 = self.base / 'home2'
        home2.mkdir()
        self.assertEqual(self.restore(self.base / 'b' / '대화기록', home2)['풀림'], 4)
        rows = M.select(M.Bundle('대화기록', 'incremental', ('77yuhbs',), roots=[M.Root(home2 / 'projects', skip_dirs=('memory',))]), home2)
        self.assertEqual(len(rows), 4)
        self.assertEqual(M.changed_files(rows, M.Ledger(self.home, '대화기록'), bundle, time.time()), ([], 0))

    def test_restored_file_with_rounded_mtime_is_not_uploaded_again(self):
        bundle = self.bundle()
        ledger = M.Ledger(self.home, '대화기록')
        ledger.files['x'] = [5, 1794169865764624600, 0, 'p']
        rounded = int(1794169865764624600 / 1e9 * 1e9)
        self.assertEqual(M.changed_files([(Path('x'), 'x', 5, rounded)], ledger, bundle, time.time()), ([], 0))
        later = (Path('x'), 'x', 5, 1794169865764624600 + 5_000_000)
        self.assertEqual(M.changed_files([later], ledger, bundle, time.time())[0], [later])

    def test_batches_cut_by_raw_limit(self):
        rows = [(Path(str(i)), str(i), 40, 0) for i in range(5)]
        self.assertEqual([len(b) for b in M.batches(rows, limit=100)], [2, 2, 1])
        self.assertEqual([len(b) for b in M.batches([(Path('x'), 'x', 500, 0)], limit=100)], [1])

    def test_file_changing_size_while_reading_small_is_still_captured_with_real_bytes(self):
        p = self.write('projects/바뀜.jsonl', 'abc')
        rows = [(p, 'projects/바뀜.jsonl', 100000, 1)]
        out = self.base / 'part.tar.zst.enc'
        info, captured, skipped = M.seal(rows, None, out, self.public)
        self.assertEqual(skipped, ['projects/바뀜.jsonl'])  # 읽은 바이트는 묶음에 두되 장부에는 안 적어 다음 회차가 다시 넣는다
        self.assertEqual(captured, [])
        home2 = self.base / 'home2'
        home2.mkdir()
        folder = self.base / 'parts'
        folder.mkdir()
        shutil.copyfile(out, folder / '대화기록-20261109T000000Z-001.tar.zst.enc')
        self.assertEqual(self.restore(folder, home2)['풀림'], 1)
        self.assertEqual((home2 / 'projects/바뀜.jsonl').read_text(encoding='utf-8'), 'abc')

    def test_big_shrinking_file_keeps_archive_valid_and_is_not_recorded(self):
        p = self.write('projects/줄어듦.jsonl', 'abc')
        ok = self.write('projects/정상.jsonl', '정상')
        original = M.READ_WHOLE_LIMIT
        M.READ_WHOLE_LIMIT = 1
        try:
            rows = [(p, 'projects/줄어듦.jsonl', 100000, 1), (ok, 'projects/정상.jsonl', len('정상'.encode()), 1)]
            out = self.base / 'part.tar.zst.enc'
            info, captured, skipped = M.seal(rows, None, out, self.public)
        finally:
            M.READ_WHOLE_LIMIT = original
        self.assertEqual(skipped, ['projects/줄어듦.jsonl'])
        self.assertEqual([r[0] for r in captured], ['projects/정상.jsonl'])
        home2 = self.base / 'home2'
        home2.mkdir()
        folder = self.base / 'parts'
        folder.mkdir()
        shutil.copyfile(out, folder / '대화기록-20261109T000000Z-001.tar.zst.enc')
        result = self.restore(folder, home2, codes=(2,))  # 빠진 파일이 있으니 살펴볼 것으로 알린다
        self.assertEqual(result['풀림'], 1)
        self.assertEqual(result['손상'], 1)
        self.assertFalse((home2 / 'projects/줄어듦.jsonl').exists())  # 0으로 채운 파일은 풀지 않고 옛 조각에 맡긴다
        self.assertEqual((home2 / 'projects/정상.jsonl').read_text(encoding='utf-8'), '정상')

    @unittest.skipUnless(os.name == 'nt', 'junction은 Windows에서만')
    def test_inner_junction_is_not_followed_but_root_junction_is(self):
        outside = self.base / '바깥'
        outside.mkdir()
        (outside / '비밀.txt').write_text('x', encoding='utf-8')
        self.write('projects/a.jsonl', '내용')
        subprocess.run(['cmd', '/c', 'mklink', '/J', str(self.home / 'projects' / '연결'), str(outside)], check=True, capture_output=True)
        self.assertEqual([r[1] for r in M.select(self.bundle(), self.home)], ['projects/a.jsonl'])
        subprocess.run(['cmd', '/c', 'mklink', '/J', str(self.home / '위'), str(outside)], check=True, capture_output=True)
        top = M.Bundle('x', 'whole', ('77yuhbs',), roots=[M.Root(self.home / '위')])
        self.assertEqual([r[1] for r in M.select(top, self.home)], ['위/비밀.txt'])

    def test_file_outside_home_is_kept_under_its_own_folder(self):
        outside = self.base / '바깥' / '글.md'
        outside.parent.mkdir()
        outside.write_text('x', encoding='utf-8')
        bundle = M.Bundle('x', 'whole', ('77yuhbs',), roots=[M.Root(outside)])
        problems = []
        rows = M.select(bundle, self.home, problems)
        self.assertEqual(problems, [])
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0][1].startswith('SYNK복원_집밖/'))
        self.assertTrue(rows[0][1].endswith('바깥/글.md'))



def link_dir(link, target):
    """디렉터리 링크. 심볼릭 링크 권한이 없으면 junction으로 만든다."""
    try:
        os.symlink(target, link, target_is_directory=True)
    except OSError:
        if os.name != 'nt':
            raise
        subprocess.run(['cmd', '/c', 'mklink', '/J', str(link), str(target)], check=True, capture_output=True)


def can_symlink_file(base):
    probe, aim = Path(base) / '심링크시험', Path(base) / '심링크대상'
    aim.write_text('x', encoding='utf-8')
    try:
        os.symlink(aim, probe)
    except OSError:
        return False
    finally:
        aim.unlink()
    probe.unlink()
    return True


class Lineage(Base):
    """노트북을 잃어도 회사 서버에 다음 판을 올릴 수 있게, 배포 도구와 판 기록이 매일 묶음에 들어간다(12-25: 도구가 어느 백업에도 없었다)."""
    TMP = 'Documents/SYNK-appsscript/.tmp/'

    def picked(self):
        return {arc.split('.tmp/', 1)[1] for _, arc, _, _ in M.select(M.define_bundles(self.home)['릴리스계보'], self.home)}

    def test_release_tool_is_always_in_without_its_runs(self):
        for rel in ('올리기.cjs', 'py/swap-job.py', 'parent.json', 'runs/20261225-0002/log.txt'):
            self.write(self.TMP + 'company-release-light/' + rel)
        self.assertEqual(self.picked(), {'company-release-light/올리기.cjs', 'company-release-light/py/swap-job.py', 'company-release-light/parent.json'})

    def test_line_with_trailing_note_is_read_and_light_release_leaves_candidate_out(self):
        self.write(self.TMP + '_정리제외.txt', '# 설명\ncompany-old-release\ncompany-light241-20261225-0002  # 가벼운 배포 판 241 부모 기록(다음 판이 읽는다)\n../밖\n')
        for rel in ('company-old-release/candidate/a.js', 'company-light241-20261225-0002/completed-release.json',
                    'company-light241-20261225-0002/candidate/server.mjs', 'company-light240-20261224-2032/completed-release.json'):
            self.write(self.TMP + rel)
        self.assertEqual(self.picked(), {'company-old-release/candidate/a.js', 'company-light241-20261225-0002/completed-release.json'})


class FollowTargets(Base):
    """.claude/projects 아래 D:로 옮긴 대화 기록 링크는 따라가고, 그 밖으로 가는 링크는 안 따라간다."""

    def setUp(self):
        super().setUp()
        self.archive = self.base / 'D' / 'SYNK-claude-history' / 'projects'
        self.archive.mkdir(parents=True)
        self.projects = self.home / '.claude' / 'projects'
        self.projects.mkdir(parents=True)

    def root(self):
        return M.Root(self.projects, skip_dirs=('memory',), follow_targets=(self.archive,))

    def arcs(self, problems=None):
        return sorted(r[1] for r in M.walk_root(self.root(), self.home, problems))

    def test_default_is_empty_and_real_bundle_uses_archive_constant(self):
        self.assertEqual(M.Root(self.projects).follow_targets, ())
        root = next(r for r in M.define_bundles(self.home)['대화기록'].roots if Path(r.path) == self.projects)
        self.assertEqual(root.follow_targets, (M.CLAUDE_HISTORY_ARCHIVE,))

    def test_follows_dir_and_file_links_into_archive_and_restores_to_logical_place(self):
        old = self.archive / '옛프로젝트'
        (old / '하위').mkdir(parents=True)
        (old / 'a.jsonl').write_text('옛 대화', encoding='utf-8')
        (old / '하위' / 'b.jsonl').write_text('옛 하위', encoding='utf-8')
        (old / 'memory').mkdir()
        (old / 'memory' / '메모.md').write_text('메모는 작업 방식 층', encoding='utf-8')
        self.write('.claude/projects/새프로젝트/c.jsonl', '새 대화')
        link_dir(self.projects / '옛프로젝트', old)
        expected = ['.claude/projects/새프로젝트/c.jsonl', '.claude/projects/옛프로젝트/a.jsonl', '.claude/projects/옛프로젝트/하위/b.jsonl']
        if can_symlink_file(self.base):
            (self.archive / '단독.jsonl').write_text('단독 파일', encoding='utf-8')
            os.symlink(self.archive / '단독.jsonl', self.projects / '단독.jsonl')
            expected.append('.claude/projects/단독.jsonl')
        problems = []
        self.assertEqual(self.arcs(problems), sorted(expected))
        self.assertEqual(problems, [])
        bundle = M.Bundle('대화기록', 'incremental', ('77yuhbs',), roots=[self.root()])
        self.assertEqual(M.run_bundle(self.ctx, bundle)['files'], len(expected))
        home2 = self.base / 'home2'
        home2.mkdir()
        self.restore(self.base / 'b' / '대화기록', home2)
        self.assertEqual((home2 / '.claude/projects/옛프로젝트/a.jsonl').read_text(encoding='utf-8'), '옛 대화')
        self.assertEqual((home2 / '.claude/projects/옛프로젝트/하위/b.jsonl').read_text(encoding='utf-8'), '옛 하위')
        self.assertEqual((home2 / '.claude/projects/새프로젝트/c.jsonl').read_text(encoding='utf-8'), '새 대화')
        self.assertFalse((home2 / '.claude/projects/옛프로젝트/memory').exists())
        self.assertFalse((home2 / 'D').exists())
        if '.claude/projects/단독.jsonl' in expected:
            self.assertEqual((home2 / '.claude/projects/단독.jsonl').read_text(encoding='utf-8'), '단독 파일')
            self.assertFalse((home2 / '.claude/projects/단독.jsonl').is_symlink())

    def test_link_outside_allowed_targets_is_not_followed(self):
        outside = self.base / '바깥'
        outside.mkdir()
        (outside / '비밀.txt').write_text('x', encoding='utf-8')
        # 이름이 비슷한 이웃 폴더(projects-other)도 허용 대상의 하위가 아니다
        neighbour = self.archive.parent / 'projects-other'
        neighbour.mkdir()
        (neighbour / '이웃.jsonl').write_text('x', encoding='utf-8')
        self.write('.claude/projects/a.jsonl', '내용')
        link_dir(self.projects / '바깥연결', outside)
        link_dir(self.projects / '이웃연결', neighbour)
        if can_symlink_file(self.base):
            os.symlink(outside / '비밀.txt', self.projects / '비밀.txt')
        self.assertEqual(self.arcs(), ['.claude/projects/a.jsonl'])
        # 따라간 폴더 안의 다른 바깥 링크도 건너뛴다
        old = self.archive / '옛'
        old.mkdir()
        (old / 'x.jsonl').write_text('x', encoding='utf-8')
        link_dir(old / '바깥', outside)
        link_dir(self.projects / '옛', old)
        self.assertEqual(self.arcs(), ['.claude/projects/a.jsonl', '.claude/projects/옛/x.jsonl'])

    def test_cyclic_links_finish_without_loop(self):
        old = self.archive / '옛'
        old.mkdir()
        (old / 'a.jsonl').write_text('x', encoding='utf-8')
        link_dir(old / '고리', self.archive)   # 보관 뿌리로 되돌아간다
        link_dir(old / '제자리', old)          # 자기 자신
        link_dir(self.projects / '옛', old)
        done = []
        worker = __import__('threading').Thread(target=lambda: done.append(self.arcs()), daemon=True)
        worker.start()
        worker.join(20)
        self.assertTrue(done, '순환 링크에서 끝나지 않았다')
        arcs = done[0]
        self.assertIn('.claude/projects/옛/a.jsonl', arcs)
        self.assertEqual(len(arcs), len(set(arcs)))
        self.assertLessEqual(len(arcs), 2)

    def test_broken_link_is_skipped_without_error(self):
        gone = self.archive / '사라짐'
        gone.mkdir()
        link_dir(self.projects / '사라짐', gone)
        if can_symlink_file(self.base):
            os.symlink(self.archive / '없는파일.jsonl', self.projects / '없는파일.jsonl')
        gone.rmdir()
        self.write('.claude/projects/a.jsonl', '내용')
        problems = []
        self.assertEqual(self.arcs(problems), ['.claude/projects/a.jsonl'])
        self.assertEqual(problems, [])

    def test_missing_follow_target_root_is_reported_once(self):
        # 대상 뿌리(D:/SYNK-claude-history/projects) 자체가 사라지면 조용히 넘어가지 않고 한 번만 적는다
        for name in ('옛1', '옛2'):
            (self.archive / name).mkdir()
            link_dir(self.projects / name, self.archive / name)
        self.write('.claude/projects/a.jsonl', '내용')
        shutil.rmtree(self.archive)
        self.assertFalse(self.archive.exists())
        problems = []
        self.assertEqual(self.arcs(problems), ['.claude/projects/a.jsonl'])
        self.assertEqual(problems, ['FOLLOW_TARGET_MISSING'])
        self.assertEqual(self.arcs(), ['.claude/projects/a.jsonl'])  # problems 없이 불러도 터지지 않는다

    def test_single_broken_link_inside_existing_target_is_not_reported(self):
        (self.archive / '남음').mkdir()
        (self.archive / '남음' / 'b.jsonl').write_text('x', encoding='utf-8')
        link_dir(self.projects / '남음', self.archive / '남음')
        gone = self.archive / '사라짐'
        gone.mkdir()
        link_dir(self.projects / '사라짐', gone)
        shutil.rmtree(gone)
        self.assertTrue(self.archive.exists())
        problems = []
        self.assertEqual(self.arcs(problems), ['.claude/projects/남음/b.jsonl'])
        self.assertEqual(problems, [])


class KeyBundleScope(Base):
    """열쇠 묶음에 새로 든 제미나이 · 추가 Claude 계정 · 솔리오 AI 구독 폴더는 인증 · 설정 파일만 고른다."""

    def test_new_key_roots_pick_only_auth_and_settings(self):
        subs = 'AppData/Roaming/SYNK Desktop/im.synk.platform.preview/AiSubscriptions'
        wanted = [
            '.gemini/oauth_creds.json', '.gemini/google_accounts.json', '.gemini/installation_id', '.gemini/settings.json',
            # 하위 어느 자리에 놓여도 제미나이 인증 · 설정 파일은 열쇠 묶음이 맡는다(평문 층은 settings.json을 고르지 않는다)
            '.gemini/profiles/work/google_accounts.json', '.gemini/config/oauth_creds.json', '.gemini/skills/installation_id', '.gemini/config/settings.json',
            '.gemini/antigravity/antigravity_state.pbtxt', '.gemini/antigravity/installation_id',
            '.solio/accounts/claude-a/.credentials.json', '.solio/accounts/claude-a/.claude.json',
            '.claude-accounts/work/.credentials.json', '.claude-accounts/work/settings.json',
            f'{subs}/board.json', f'{subs}/prices.json', f'{subs}/opus-worker-active.sqlite', f'{subs}/history.jsonl',
            f'{subs}/accounts/claude-x/.credentials.json', f'{subs}/accounts/claude-x/.claude.json', f'{subs}/accounts/claude-x/settings.json',
            f'{subs}/accounts/gemini-y/oauth/antigravity-oauth-token', f'{subs}/accounts/gemini-y/installation_id',
            f'{subs}/accounts/gpt-z/auth.json', f'{subs}/accounts/gpt-z/config.toml', f'{subs}/accounts/gpt-z/synk-account.json',
            f'{subs}/accounts/higgsfield-abc/.config/higgsfield/credentials.json', f'{subs}/accounts/higgsfield-abc/.config/higgsfield/config.json',
            f'{subs}/accounts/gemini-cli/.gemini/oauth_creds.json', f'{subs}/accounts/gemini-cli/.gemini/google_accounts.json',
            f'{subs}/accounts/gemini-cli/.gemini/antigravity_state.pbtxt',
        ]
        unwanted = [
            '.gemini/GEMINI.md', '.gemini/antigravity/brain/x.json', '.gemini/history/a.json',
            '.gemini/projects.json', '.gemini/skills/x/SKILL.md', '.gemini/antigravity/cache/settings.json', '.gemini/antigravity/cache/oauth_creds.json',
            '.gemini/history/oauth_creds.json', '.gemini/tmp/installation_id', '.gemini/sandbox/settings.json',
            '.solio/accounts/claude-a/projects/p/s.jsonl', '.solio/accounts/claude-a/skills/x/settings.json',
            '.claude-accounts/work/logs/settings.json', '.claude-accounts/work/debug.log',
            f'{subs}/token-usage.json', f'{subs}/board.json.bak-20261201', f'{subs}/run/board.json',
            f'{subs}/accounts/claude-x/projects/p/settings.json', f'{subs}/accounts/claude-x/skills/s/settings.json',
            f'{subs}/accounts/claude-x/logs/auth.json', f'{subs}/accounts/claude-x/x.log', f'{subs}/accounts/claude-x/history.jsonl',
            f'{subs}/accounts/claude-x/AppData/Roaming/settings.json', f'{subs}/accounts/gpt-z/sandbox/auth.json',
            f'{subs}/accounts/gemini-y/presence/settings.json', f'{subs}/accounts/gpt-z/backups/auth.json',
        ]
        for rel in wanted + unwanted:
            self.write(rel, '{}')
        self.write(f'{subs}/accounts/claude-x/big/.credentials.json', 'x' * (3 << 20))  # 2MiB 넘는 파일은 안 넣는다
        prefixes = ('.gemini', '.solio', '.claude-accounts', 'AppData')
        roots = [r for r in M.define_bundles(self.home)['열쇠'].roots
                 if Path(r.path).relative_to(self.home).as_posix().startswith(prefixes)
                 and not Path(r.path).relative_to(self.home).as_posix().startswith('AppData/Roaming/postgresql')]
        picked = sorted(r[1] for r in M.select(M.Bundle('열쇠', 'whole', ('77yuhbs',), roots=roots), self.home))
        self.assertEqual(picked, sorted(wanted))


class AntigravityCliScope(Base):
    """.gemini/antigravity-cli는 인증 · 설정 파일만 고르고 대화 · 지식 · 데몬 같은 런타임 폴더는 걷지 않는다(12-07 걷기만 10~21초)."""

    def test_runtime_folders_are_not_walked(self):
        base = '.gemini/antigravity-cli'
        wanted = [f'{base}/settings.json', f'{base}/installation_id', f'{base}/oauth/antigravity-oauth-token', f'{base}/config/settings.json']
        skipped_dirs = ('brain', 'conversations', 'annotations', 'daemon', 'implicit', 'knowledge', 'persistent_terminals', 'scratch',
                        'updater', 'log', 'crashes', 'cache', 'browser_recordings', 'code_tracker')
        unwanted = [f'{base}/{d}/{name}' for d in skipped_dirs for name in ('settings.json', 'installation_id', 'antigravity-oauth-token')]
        for rel in wanted + unwanted + [f'{base}/notes.md']:
            self.write(rel, '{}')
        roots = [r for r in M.define_bundles(self.home)['열쇠'].roots if Path(r.path) == self.home / '.gemini' / 'antigravity-cli']
        self.assertEqual(len(roots), 1)
        for name in skipped_dirs:
            self.assertTrue(name in roots[0].skip_dirs or name in M.SKIP_DIR_NAMES, name)
        walked = []
        real_scandir = M.os.scandir

        def spy(path):
            walked.append(Path(path).name)
            return real_scandir(path)
        with mock.patch.object(M.os, 'scandir', spy):
            picked = sorted(r[1] for r in M.select(M.Bundle('열쇠', 'whole', ('77yuhbs',), roots=roots), self.home))
        self.assertEqual(picked, sorted(wanted))
        self.assertFalse(set(walked) & set(skipped_dirs), walked)


class ShiftyStat:
    """진짜 stat 결과에서 st_mode만 바꿔 보여 준다(링크 · 재분석 지점으로 바뀐 것처럼)."""

    def __init__(self, real, mode):
        self._real, self.st_mode = real, mode

    def __getattr__(self, name):
        return getattr(self._real, name)


class AttrStat:
    """진짜 stat 결과에서 st_file_attributes만 바꿔 보여 준다(리눅스에서도 Windows 특성 비트를 흉내 낸다)."""

    def __init__(self, real, attrs):
        self._real, self.st_file_attributes = real, attrs

    def __getattr__(self, name):
        return getattr(self._real, name)


class CloudOnly(unittest.TestCase):
    """Windows 11 + Python 3.14 os.stat이 순수 로컬 파일에 0x40020(RECALL_ON_OPEN | ARCHIVE)을 주는 일(12-07 실제 PC
    installation_id 3건)을 클라우드 자리표시자로 보지 않는다. 진짜 자리표시자(OFFLINE · RECALL_ON_DATA_ACCESS ·
    재분석 지점과 함께인 RECALL_ON_OPEN)는 여전히 거부한다."""

    def test_is_cloud_only_bits(self):
        cases = {0x20: False, 0x40020: False, 0x40420: True, 0x1020: True, 0x400020: True}
        for attrs, want in cases.items():
            with self.subTest(attrs=hex(attrs)):
                self.assertIs(M.is_cloud_only(AttrStat(None, attrs)), want)

    def test_read_stable_whole_file_with_mocked_attributes(self):
        base = Path(tempfile.mkdtemp(prefix='복원클라우드시험'))
        self.addCleanup(shutil.rmtree, base, True)
        p = base / 'installation_id'
        body = b'0123456789abcdef0123456789abcdef0123'
        p.write_bytes(body)
        real_stat = os.stat

        def stat_with(attrs):
            def fake(path, *a, **k):
                st = real_stat(path, *a, **k)
                return AttrStat(st, attrs) if os.fspath(path) == os.fspath(p) else st
            return fake

        with mock.patch.object(M.os, 'stat', stat_with(0x40020)):
            data, mtime = M.read_stable_whole_file(p, expected_size=len(body), sleep=self.fail)
        self.assertEqual(data, body)
        self.assertEqual(mtime, real_stat(p).st_mtime_ns)
        for attrs in (0x400020, 0x1020, 0x40420):
            with self.subTest(attrs=hex(attrs)), mock.patch.object(M.os, 'stat', stat_with(attrs)):
                self.assertIsNone(M.read_stable_whole_file(p, expected_size=len(body), sleep=self.fail))


class WholeLiveChange(Base):
    """통째 묶음(열쇠): select와 seal 사이에 활성 세션이 고쳐 쓴 작은 파일은 seal 때 안정된 판을 다시 재어 담는다(12-07 WHOLE_BUNDLE_INCOMPLETE)."""

    def setUp(self):
        super().setUp()
        self.ctx.force_now = True
        self.keys = self.home / '.synk-backup-key'
        self.keys.mkdir()
        shutil.copyfile(self.public, self.keys / '공개키.pem')
        self.write('.synk-backup-key/비밀키_잠금.json', '{"잠김":1}')
        self.real_select = M.select

    def tearDown(self):
        M.select = self.real_select
        super().tearDown()

    def bundle(self, extra_roots=(), max_file=0):
        return M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=5, roots=[M.Root(self.home / 'SYNK_보안', max_file=max_file), *extra_roots],
                        generated=lambda h: {'.synk-복원/환경변수.json': b'{"A":1}'})

    def enc_names(self, dest):
        return [n for n in dest.listing('열쇠') if n.endswith('.enc')]

    def after_select(self, change):
        self.changed_before_select()
        real = self.real_select

        def wrapped(*a, **k):
            rows = real(*a, **k)
            change()
            return rows
        M.select = wrapped

    def changed_before_select(self):
        """지난 판 뒤에 다른 열쇠도 바뀌었다 — 그래야 이 회차가 새 판을 만들려 든다(바뀜 없음이면 seal까지 안 간다)."""
        self.write('SYNK_보안/키.txt', '열쇠가 바뀜')

    def first_version(self, bundle=None):
        self.write('SYNK_보안/키.txt', '열쇠')
        self.write('SYNK_보안/.claude.json', '{"v":1}')
        report = M.run_bundle(self.ctx, bundle or self.bundle())
        self.assertEqual(report['issues'], [])
        return self.enc_names(self.a), M.Ledger(self.home, '열쇠').meta.get('fingerprint')

    def assert_rejected_and_old_kept(self, report, first, fingerprint, issue='WHOLE_BUNDLE_INCOMPLETE'):
        self.assertIn(issue, report['issues'])
        self.assertEqual(self.enc_names(self.a), first)
        self.assertEqual(self.enc_names(self.b), first)
        self.assertEqual(M.Ledger(self.home, '열쇠').meta.get('fingerprint'), fingerprint)
        self.assertEqual(list((self.base / 'temp' / '열쇠').glob('*.enc')), [])

    def restored(self, first):
        """first(지난 판) 뒤에 새로 올라간 판 하나만 푼다. 같은 초에 만든 판은 이름 순으로 못 가리므로 새로 생긴 이름으로 고른다."""
        home2 = self.base / 'home2'
        shutil.rmtree(home2, ignore_errors=True)
        home2.mkdir()
        fresh = [n for n in self.enc_names(self.a) if n not in first]
        self.assertEqual(len(fresh), 1)
        newest = fresh[0]
        folder = self.base / 'newest'
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir()
        shutil.copyfile(self.base / 'a' / '열쇠' / newest, folder / newest)
        self.restore(folder, home2)
        return home2

    def check_live_change_is_captured(self, change, expected):
        first, _ = self.first_version()
        self.after_select(change)
        report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual(report['made'], 1)
        self.assertEqual(len(self.enc_names(self.a)), len(first) + 1)
        home2 = self.restored(first)
        self.assertEqual((home2 / 'SYNK_보안/.claude.json').read_bytes(), expected)
        again = M.run_bundle(self.ctx, self.bundle())
        self.assertTrue(again['unchanged'])  # 실제로 담은 판으로 지문을 남겨 다시 올리지 않는다
        self.assertEqual(again['issues'], [])

    def test_overwrite_between_select_and_seal_is_captured_with_new_bytes(self):
        new = '{"v":2,"길어짐":"' + 'x' * 50 + '"}'
        self.check_live_change_is_captured(lambda: self.write('SYNK_보안/.claude.json', new), new.encode('utf-8'))

    def test_atomic_replace_between_select_and_seal_is_captured_with_new_bytes(self):
        new = b'{"v":3}'

        def swap():
            tmp = self.home / 'SYNK_보안' / '.claude.json.새것'
            tmp.write_bytes(new)
            os.replace(tmp, self.home / 'SYNK_보안' / '.claude.json')
        self.check_live_change_is_captured(swap, new)

    def growing_open(self, target, times):
        """target을 읽을 때마다(처음 times번) 읽은 뒤 꼬리를 붙인다 — 읽는 도중 쓰기가 이어지는 것처럼."""
        real_open = M.open_retry
        state = {'left': times, 'reads': 0}

        class Growing:
            def __init__(self, fh):
                self.fh = fh

            def fileno(self):
                return self.fh.fileno()

            def read(self, n=-1):
                data = self.fh.read(n)
                state['reads'] += 1
                if state['left'] > 0:
                    state['left'] -= 1
                    with open(target, 'ab') as f:
                        f.write(b'+')
                return data

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.fh.close()

        def opener(path, *a, **k):
            fh = real_open(path, *a, **k)
            return Growing(fh) if Path(path) == Path(target) else fh
        return opener, state

    def test_reader_retries_once_after_a_write_and_then_succeeds(self):
        p = self.write('SYNK_보안/기록.txt', 'abc')  # 구조와 무관한 되읽기 시험 — .jsonl이면 'abc+'가 구조 검사에 걸린다(r3 GA5)
        opener, state = self.growing_open(p, 1)
        sleeps = []
        with mock.patch.object(M, 'open_retry', opener):
            data, mtime = M.read_stable_whole_file(p, sleep=sleeps.append)
        self.assertEqual(data, b'abc+')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(sleeps, [M.WHOLE_STABLE_WAIT])
        self.assertEqual(state['reads'], 2)

    def test_whole_bundle_survives_one_write_during_reading(self):
        first, _ = self.first_version()
        p = self.home / 'SYNK_보안' / '키.txt'  # 일반 텍스트 — 꼬리 '+'가 붙어도 구조 검사와 상관없다
        opener, _ = self.growing_open(p, 1)
        with mock.patch.object(M, 'open_retry', opener), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            self.changed_before_select()
            report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / 'SYNK_보안/키.txt').read_bytes(), '열쇠가 바뀜+'.encode('utf-8'))
        self.assertEqual((self.restored(first) / 'SYNK_보안/.claude.json').read_bytes(), b'{"v":1}')
        self.assertTrue(M.run_bundle(self.ctx, self.bundle())['unchanged'])

    def test_file_that_never_settles_is_rejected(self):
        first, fingerprint = self.first_version()
        p = self.home / 'SYNK_보안' / '.claude.json'
        opener, state = self.growing_open(p, 10 ** 6)
        with mock.patch.object(M, 'open_retry', opener), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            self.assertIsNone(M.read_stable_whole_file(p))
            self.assertEqual(state['reads'], M.WHOLE_STABLE_TRIES)
            self.changed_before_select()
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint)

    def test_file_vanished_after_select_is_rejected(self):
        first, fingerprint = self.first_version()
        self.after_select(lambda: (self.home / 'SYNK_보안' / '.claude.json').unlink())
        report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint)

    def test_file_turned_into_link_after_select_is_rejected(self):
        first, fingerprint = self.first_version()
        target = str(self.home / 'SYNK_보안' / '.claude.json')
        real_stat = os.stat

        def fake_stat(path, *a, **k):
            st = real_stat(path, *a, **k)
            if str(path) == target and k.get('follow_symlinks') is False:
                return ShiftyStat(st, stat.S_IFLNK | 0o777)
            return st
        patcher = mock.patch.object(M.os, 'stat', fake_stat)
        self.after_select(patcher.start)
        try:
            report = M.run_bundle(self.ctx, self.bundle())
        finally:
            patcher.stop()
        self.assert_rejected_and_old_kept(report, first, fingerprint)

    @unittest.skipIf(os.name == 'nt', '파일 심볼릭 링크는 Windows 권한에 따라 다르다(위 stat 시험이 같은 길을 본다)')
    def test_file_replaced_by_real_symlink_after_select_is_rejected(self):
        first, fingerprint = self.first_version()
        outside = self.base / '바깥.json'
        outside.write_text('{"남의":1}', encoding='utf-8')

        def relink():
            p = self.home / 'SYNK_보안' / '.claude.json'
            p.unlink()
            p.symlink_to(outside)
        self.after_select(relink)
        report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint)

    def test_file_grown_past_read_limit_after_select_is_rejected(self):
        first, fingerprint = self.first_version()
        self.after_select(lambda: self.write('SYNK_보안/.claude.json', 'x' * 200))
        with mock.patch.object(M, 'READ_WHOLE_LIMIT', 100):
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        self.assertIsNone(M.read_stable_whole_file(self.home / 'SYNK_보안' / '.claude.json', max_bytes=100))

    def test_growth_past_keys_limit_after_select_is_too_big_and_not_uploaded(self):
        first, fingerprint = self.first_version()
        puts_a, puts_b = list(self.a.puts), list(self.b.puts)
        self.after_select(lambda: self.write('SYNK_보안/.claude.json', '{"x":"' + 'x' * 400 + '"}'))
        with mock.patch.object(M, 'KEYS_RAW_LIMIT', 300), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint, issue='BUNDLE_WHOLE_TOO_BIG')
        self.assertNotIn('WHOLE_BUNDLE_INCOMPLETE', report['issues'])
        self.assertEqual([n for n in self.a.puts if n.endswith('.enc')], [n for n in puts_a if n.endswith('.enc')])
        self.assertEqual([n for n in self.b.puts if n.endswith('.enc')], [n for n in puts_b if n.endswith('.enc')])
        self.assertEqual(list((self.base / 'temp' / '열쇠').glob('*.enc.json')), [])  # 임시 조각과 곁 파일을 남기지 않는다

    def test_default_seal_contract_is_unchanged(self):
        p = self.write('SYNK_보안/바뀜.jsonl', 'abc')
        info, captured, skipped = M.seal([(p, 'SYNK_보안/바뀜.jsonl', 100000, 1)], None, self.base / 'part.tar.zst.enc', self.public)
        self.assertEqual(skipped, ['SYNK_보안/바뀜.jsonl'])  # 기본값은 예전 그대로 — 잰 크기와 다르면 못 담은 것으로 센다
        self.assertEqual(captured, [])


    # ---- GA4: 읽는 도중 같은 크기 · 같은 수정 시각 원자 교체는 파일 ID(st_ino/st_dev)로만 가려진다
    def swapping_open(self, target, new):
        """target을 처음 읽을 때, 옛 바이트를 다 읽은 직후 같은 길이 · 같은 mtime_ns의 new로 원자 교체한다(핸들은 옛 파일을 쥔 채)."""
        real_open = M.open_retry
        state = {'swaps': 0, 'opens': 0}

        class Swapping:
            def __init__(self, fh):
                self.fh = fh

            def fileno(self):
                return self.fh.fileno()

            def read(self, n=-1):
                data = self.fh.read(n)
                if state['swaps'] == 0:
                    state['swaps'] += 1
                    mt = os.stat(target).st_mtime_ns
                    tmp = Path(str(target) + '.교체')
                    tmp.write_bytes(new)
                    os.utime(tmp, ns=(mt, mt))
                    os.replace(tmp, target)
                return data

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.fh.close()

        def opener(path, *a, **k):
            fh = real_open(path, *a, **k)
            if Path(path) == Path(target):
                state['opens'] += 1
                return Swapping(fh)
            return fh
        return opener, state

    @unittest.skipIf(os.name == 'nt', 'Windows는 연 파일 위로 os.replace를 못 한다(아래 ino 바꿔 보이기 시험이 같은 길을 본다)')
    def test_same_size_same_mtime_replace_during_reading_is_caught_by_file_id(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        old_mt = os.stat(p).st_mtime_ns
        new = b'{"v":9}'
        opener, state = self.swapping_open(p, new)
        sleeps = []
        with mock.patch.object(M, 'open_retry', opener):
            data, mtime = M.read_stable_whole_file(p, expected_size=len(new), sleep=sleeps.append)
        self.assertEqual(state['swaps'], 1)
        self.assertEqual(os.stat(p).st_size, len(new))
        self.assertEqual(os.stat(p).st_mtime_ns, old_mt)  # 크기 · 시각으로는 못 가린다 — 파일 ID만 다르다
        self.assertEqual(data, new)
        self.assertEqual(mtime, old_mt)
        self.assertEqual(sleeps, [M.WHOLE_STABLE_WAIT])
        self.assertEqual(state['opens'], 2)

    def test_file_id_mismatch_alone_forces_a_retry(self):
        """Windows에서도 도는 짝 시험: 크기 · 시각은 같고 이름 쪽 st_ino만 한 번 달라 보이면 다시 읽는다."""
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        target = str(p)
        real_stat = os.stat
        state = {'name_looks': 0}

        class OtherIno:
            def __init__(self, real):
                self._real = real
                self.st_ino = (real.st_ino or 0) + 1
                self.st_dev = real.st_dev

            def __getattr__(self, name):
                return getattr(self._real, name)

        def fake_stat(path, *a, **k):
            st = real_stat(path, *a, **k)
            if str(path) == target:
                state['name_looks'] += 1
                if state['name_looks'] == 2:  # 1회차 읽은 뒤의 이름 쪽(st_after)
                    return OtherIno(st)
            return st
        if not real_stat(p).st_ino:
            self.skipTest('이 파일 시스템은 파일 ID를 주지 않는다')
        sleeps = []
        with mock.patch.object(M.os, 'stat', fake_stat):
            data, _ = M.read_stable_whole_file(p, expected_size=7, sleep=sleeps.append)
        self.assertEqual(data, b'{"v":1}')
        self.assertEqual(sleeps, [M.WHOLE_STABLE_WAIT])
        self.assertEqual(state['name_looks'], 4)

    # ---- GA1: 덮어쓰려고 막 비운(0바이트) 순간은 온전한 판으로 치지 않는다
    def test_truncated_file_waits_for_new_bytes(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        p.write_bytes(b'')  # open(..., 'w') 직후 — 새 내용을 아직 안 썼다
        sleeps = []

        def refill(wait):
            sleeps.append(wait)
            if len(sleeps) == 2:
                p.write_bytes(b'{"v":2}')
        data, mtime = M.read_stable_whole_file(p, expected_size=7, sleep=refill)
        self.assertEqual(data, b'{"v":2}')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(len(sleeps), 2)

    def test_truncated_while_opening_is_not_taken_as_empty(self):
        """이름 쪽은 아직 7바이트였는데 연 순간 비워져 0바이트를 읽었다(st1 == st2 == st_after == 0) — 다시 읽는다."""
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        real_open = M.open_retry
        state = {'opens': 0}

        def opener(path, *a, **k):
            state['opens'] += 1
            if state['opens'] == 1:
                Path(path).write_bytes(b'')
            return real_open(path, *a, **k)
        sleeps = []

        def refill(wait):
            sleeps.append(wait)
            if p.stat().st_size == 0:
                p.write_bytes(b'{"v":3,"x":1}')
        with mock.patch.object(M, 'open_retry', opener):
            data, _ = M.read_stable_whole_file(p, expected_size=7, sleep=refill)
        self.assertEqual(data, b'{"v":3,"x":1}')
        self.assertEqual(len(sleeps), 2)  # 비운 뒤 다시 읽기 1회 + 달라진 판의 안정화 대기 1회
        self.assertEqual(state['opens'], 2)

    def test_truncated_and_never_refilled_is_rejected_then_taken_next_run(self):
        """비운 채 안 채워진 파일: select 뒤 비우면 그 회차는 거부. 다음 회차에는 일반 텍스트(note.txt)는 0바이트로 받지만,
        내용 있던 .claude.json은 select 전에 비워졌어도 계속 거부한다(r2 GA2). 원래 빈 mcp_config.json · keep.txt는 언제나 통과."""
        self.write('SYNK_보안/keep.txt', '')
        self.write('SYNK_보안/note.txt', '메모')
        self.write('SYNK_보안/config/mcp_config.json', '')
        first, fingerprint = self.first_version()
        self.assertEqual(M.Ledger(self.home, '열쇠').files['SYNK_보안/config/mcp_config.json'][0], 0)
        keep = self.home / 'SYNK_보안' / 'keep.txt'
        self.assertEqual(M.read_stable_whole_file(keep, expected_size=0, sleep=self.fail)[0], b'')  # 원래 빈 파일은 곧바로 통과
        mcp = self.home / 'SYNK_보안' / 'config' / 'mcp_config.json'
        self.assertEqual(M.read_stable_whole_file(mcp, expected_size=0, expected_mtime=mcp.stat().st_mtime_ns, prev_size=0,
                                                  sleep=self.fail)[0], b'')  # 원래 빈 .json도 기다림 없이 통과
        note = self.home / 'SYNK_보안' / 'note.txt'
        self.after_select(lambda: note.write_bytes(b''))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        # 정말 비운 것이라면 다음 회차 select가 0바이트로 재어 그대로 담는다(일반 텍스트 · 원래 빈 .json)
        again = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(again['issues'], [])
        self.assertEqual(again['skipped'], 0)
        home2 = self.restored(first)
        self.assertEqual((home2 / 'SYNK_보안/note.txt').read_bytes(), b'')
        self.assertEqual((home2 / 'SYNK_보안/keep.txt').read_bytes(), b'')
        self.assertEqual((home2 / 'SYNK_보안/config/mcp_config.json').read_bytes(), b'')
        self.assertEqual((home2 / 'SYNK_보안/.claude.json').read_bytes(), b'{"v":1}')
        # 내용 있던 .claude.json이 다음 회차 select 전에 이미 비워져 있다 — 장부의 지난 크기(7) 덕에 0바이트 판으로 덮지 않는다
        second = self.enc_names(self.a)
        fingerprint2 = M.Ledger(self.home, '열쇠').meta.get('fingerprint')
        claude = self.home / 'SYNK_보안' / '.claude.json'
        claude.write_bytes(b'')
        self.assertEqual(M.Ledger(self.home, '열쇠').files['SYNK_보안/.claude.json'][0], 7)
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            for _ in range(2):  # 다음 회차에도 그대로 거부
                report = M.run_bundle(self.ctx, self.bundle())
                self.assert_rejected_and_old_kept(report, second, fingerprint2)
        self.assertIsNone(M.read_stable_whole_file(claude, expected_size=0, prev_size=7, sleep=lambda _: None))
        self.assertEqual(M.read_stable_whole_file(claude, expected_size=0, prev_size=None, sleep=self.fail)[0], b'')  # 지난 크기가 없으면 예전대로

    def test_truncated_then_refilled_during_retry_is_captured(self):
        first, _ = self.first_version()
        p = self.home / 'SYNK_보안' / '.claude.json'
        self.after_select(lambda: p.write_bytes(b''))
        real_read = M.read_stable_whole_file

        def refill(wait):
            if p.stat().st_size == 0:
                p.write_bytes(b'{"v":4}')

        def reader(path, *a, **k):
            k.setdefault('sleep', refill)
            return real_read(path, *a, **k)
        with mock.patch.object(M, 'read_stable_whole_file', reader), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / 'SYNK_보안/.claude.json').read_bytes(), b'{"v":4}')

    def test_originally_empty_file_passes_at_once(self):
        p = self.write('SYNK_보안/.migrated', '')
        data, mtime = M.read_stable_whole_file(p, expected_size=0, sleep=lambda *_: self.fail('기다릴 까닭이 없다'))
        self.assertEqual(data, b'')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(M.read_stable_whole_file(p, sleep=lambda *_: self.fail('기다릴 까닭이 없다'))[0], b'')

    # ---- GA2: 단일 파일 뿌리가 링크면 링크 자리를 다시 따라가 읽는다
    def link_root(self):
        target = self.base / '대상' / 'claude.json'
        target.parent.mkdir()
        target.write_bytes(b'{"link":1}')
        link = self.home / '.claude.json'
        try:
            link.symlink_to(target)
        except OSError as error:  # Windows 개발자 모드 · 관리자 권한이 없으면 파일 심볼릭 링크를 못 만든다
            self.skipTest(f'파일 심볼릭 링크를 만들 수 없다: {error}')
        return link, target

    def test_single_file_root_link_is_yielded_at_its_own_place_and_noted(self):
        link, target = self.link_root()
        root = M.Root(link, max_file=16 << 20)
        links = set()
        rows = list(M.walk_root(root, self.home, root_links=links))
        self.assertEqual(rows, [(link, '.claude.json', target.stat().st_size, target.stat().st_mtime_ns)])
        self.assertEqual(links, {'.claude.json'})
        meta = {}
        picked = M.select(self.bundle(extra_roots=[root]), self.home, meta=meta)
        self.assertEqual(len(picked[0]), 4)
        self.assertEqual(meta['root_links'], {'.claude.json'})
        self.assertEqual(meta['max_file'], {'.claude.json': 16 << 20})
        self.assertEqual(M.read_stable_whole_file(link, allow_root_link=True, expected_size=10)[0], b'{"link":1}')
        self.assertIsNone(M.read_stable_whole_file(link))  # 보통 파일 자리에서 링크는 여전히 곧바로 거부

    def test_link_root_replaced_by_new_file_after_select_takes_new_bytes(self):
        link, target = self.link_root()
        bundle = self.bundle(extra_roots=[M.Root(link)])
        first, _ = self.first_version(bundle)

        def swap():
            tmp = self.home / '.claude.json.새것'
            tmp.write_bytes(b'{"new":1}')
            os.replace(tmp, link)  # 링크 자리를 새 정규 파일로 바꾸고 옛 대상은 남긴다
        self.after_select(swap)
        report = M.run_bundle(self.ctx, bundle)
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertFalse(link.is_symlink())
        self.assertEqual(target.read_bytes(), b'{"link":1}')
        self.assertEqual((self.restored(first) / '.claude.json').read_bytes(), b'{"new":1}')

    def test_link_root_target_rewritten_after_select_takes_new_target_bytes(self):
        link, target = self.link_root()
        bundle = self.bundle(extra_roots=[M.Root(link)])
        first, _ = self.first_version(bundle)
        self.after_select(lambda: target.write_bytes(b'{"link":2,"x":1}'))
        report = M.run_bundle(self.ctx, bundle)
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual((self.restored(first) / '.claude.json').read_bytes(), b'{"link":2,"x":1}')

    # ---- GA3: 뿌리별 max_file 상한은 seal의 실시간 읽기에도 건다
    def test_growth_past_root_max_file_after_select_is_rejected(self):
        bundle = self.bundle(max_file=100)
        first, fingerprint = self.first_version(bundle)
        puts_a, puts_b = list(self.a.puts), list(self.b.puts)
        meta = {}
        M.select(bundle, self.home, meta=meta)
        self.assertEqual(meta['max_file'].get('SYNK_보안/.claude.json'), 100)
        self.after_select(lambda: self.write('SYNK_보안/.claude.json', '{"x":"' + 'x' * 101 + '"}'))
        report = M.run_bundle(self.ctx, bundle)
        M.select = self.real_select
        self.assertLess(101 + 100, M.KEYS_RAW_LIMIT)  # 합계 상한과는 상관없이 걸린다
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        self.assertNotIn('BUNDLE_WHOLE_TOO_BIG', report['issues'])
        self.assertEqual([n for n in self.a.puts if n.endswith('.enc')], [n for n in puts_a if n.endswith('.enc')])
        self.assertEqual([n for n in self.b.puts if n.endswith('.enc')], [n for n in puts_b if n.endswith('.enc')])
        self.assertIsNone(M.read_stable_whole_file(self.home / 'SYNK_보안' / '.claude.json', max_bytes=100))


    # ---- r2 GA2: 덮어쓰는 도중의 반쪽 JSON · 선별 전에 비워진 JSON · 안정화 대기
    def test_valid_live_structured_rules(self):
        ok = M._valid_live_structured
        self.assertFalse(ok('a.json', b''))
        self.assertFalse(ok('a.json', b'{"v":'))
        self.assertTrue(ok('a.json', b'{"v":1}'))
        self.assertTrue(ok('a.json', '﻿{"v":1}'.encode('utf-8')))
        self.assertTrue(ok('a.json', b'{"a":1}\n{"b":2}\n'))  # 줄마다 JSON인 .json(실제 클로드_사용기록.json 꼴)
        self.assertFalse(ok('a.json', b'{"a":1}\n{"b":'))
        self.assertFalse(ok('a.json', b'\xff\xfe{'))
        self.assertFalse(ok('a.JSONL', b''))
        self.assertTrue(ok('a.jsonl', b'{"a":1}\n\n{"b":2}\n'))
        self.assertFalse(ok('a.jsonl', b'{"a":1}\n{"b":'))
        self.assertTrue(ok('a.txt', b''))
        self.assertTrue(ok('a.txt', b'{"v":'))

    def half_json(self, p):
        p.write_bytes(b'{"v":')
        return os.stat(p).st_mtime_ns

    def test_half_json_that_looks_stable_is_not_taken(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        old = (7, os.stat(p).st_mtime_ns)
        time.sleep(0.01)
        self.half_json(p)
        sleeps = []
        self.assertIsNone(M.read_stable_whole_file(p, expected_size=old[0], expected_mtime=old[1], sleep=sleeps.append))
        self.assertEqual(len(sleeps), M.WHOLE_STABLE_TRIES - 1)  # st1 == st2 == st_after인데도 받지 않고 끝까지 다시 본다

    def test_half_json_after_select_rejects_whole_bundle_and_keeps_old(self):
        first, fingerprint = self.first_version()
        p = self.home / 'SYNK_보안' / '.claude.json'
        self.after_select(lambda: self.half_json(p))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_rejected_and_old_kept(report, first, fingerprint)

    def test_half_json_completed_during_retry_is_taken_after_settling(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        old = (7, os.stat(p).st_mtime_ns)
        time.sleep(0.01)
        self.half_json(p)
        sleeps = []

        def finish(wait):
            sleeps.append(wait)
            if p.read_bytes() == b'{"v":':
                p.write_bytes(b'{"v":2}')
        data, mtime = M.read_stable_whole_file(p, expected_size=old[0], expected_mtime=old[1], sleep=finish)
        self.assertEqual(data, b'{"v":2}')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(len(sleeps), 2)  # 반쪽이라 다시 읽기 1회 + 완성본의 안정화 대기 1회

    def test_half_json_completed_during_retry_goes_into_whole_bundle(self):
        first, _ = self.first_version()
        p = self.home / 'SYNK_보안' / '.claude.json'
        self.after_select(lambda: self.half_json(p))
        real_read = M.read_stable_whole_file

        def finish(wait):
            if p.read_bytes() == b'{"v":':
                p.write_bytes(b'{"v":2}')

        def reader(path, *a, **k):
            k.setdefault('sleep', finish)
            return real_read(path, *a, **k)
        with mock.patch.object(M, 'read_stable_whole_file', reader):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / 'SYNK_보안/.claude.json').read_bytes(), b'{"v":2}')

    def test_changed_text_written_again_while_settling_drops_first_chunk(self):
        p = self.write('SYNK_보안/note.txt', '옛 메모')
        old = (p.stat().st_size, os.stat(p).st_mtime_ns)
        time.sleep(0.01)
        p.write_bytes(b'first-chunk')  # select 뒤 쓰기가 잠깐 멈춘 순간
        sleeps = []

        def more(wait):
            sleeps.append(wait)
            if len(sleeps) == 1:
                with open(p, 'ab') as f:
                    f.write(b'+rest-of-file')  # 안정화 대기 중 뒷부분이 쓰인다
        data, mtime = M.read_stable_whole_file(p, expected_size=old[0], expected_mtime=old[1], sleep=more)
        self.assertEqual(data, b'first-chunk+rest-of-file')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(len(sleeps), 2)  # 대기 뒤 바뀜을 보고 다시 읽음(중복 쉼 없음) + 최종본 안정화 대기

    def test_unchanged_file_is_taken_without_settling(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        st = os.stat(p)
        data, _ = M.read_stable_whole_file(p, expected_size=st.st_size, expected_mtime=st.st_mtime_ns, prev_size=7, sleep=self.fail)
        self.assertEqual(data, b'{"v":1}')

    def test_jsonl_shaped_json_appended_line_passes_but_half_line_is_rejected(self):
        log = 'SYNK_보안/클로드_사용기록.json'
        self.write(log, '{"a":1}\n{"b":2}\n')
        first, fingerprint = self.first_version()
        p = self.home / log
        self.after_select(lambda: p.write_bytes(p.read_bytes() + b'{"d":'))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        p.write_bytes(b'{"a":1}\n{"b":2}\n')
        self.after_select(lambda: p.write_bytes(p.read_bytes() + b'{"c":3}\n'))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / log).read_bytes(), b'{"a":1}\n{"b":2}\n{"c":3}\n')

    # ---- r2 GA1: 큰 파일(READ_WHOLE_LIMIT 초과)이 select 뒤 커지거나 교체되면 앞부분만 잘라 담지 않는다
    def big_setup(self, bundle=None):
        big = self.write('SYNK_보안/큰.bin', 'b' * 11)
        first, fingerprint = self.first_version(bundle)
        return big, first, fingerprint

    def assert_big_rejected(self, report, first, fingerprint, puts):
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        self.assertEqual([n for n in self.a.puts if n.endswith('.enc')], puts[0])
        self.assertEqual([n for n in self.b.puts if n.endswith('.enc')], puts[1])

    def enc_puts(self):
        return ([n for n in self.a.puts if n.endswith('.enc')], [n for n in self.b.puts if n.endswith('.enc')])

    def test_big_file_grown_after_select_rejects_whole_bundle(self):
        big, first, fingerprint = self.big_setup()
        puts = self.enc_puts()
        self.after_select(lambda: big.write_bytes(b'B' * 15))
        with mock.patch.object(M, 'READ_WHOLE_LIMIT', 10), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_big_rejected(report, first, fingerprint, puts)

    def test_big_file_growing_while_streaming_rejects_whole_bundle(self):
        big, first, fingerprint = self.big_setup()
        puts = self.enc_puts()
        real_open = M.open_retry

        def opener(path, *a, **k):
            fh = real_open(path, *a, **k)
            if Path(path) == big:
                with open(big, 'ab') as f:
                    f.write(b'more')  # 열고 나서(이름 쪽 확인 뒤) 꼬리가 붙는다
            return fh
        with mock.patch.object(M, 'open_retry', opener), mock.patch.object(M, 'READ_WHOLE_LIMIT', 10), \
                mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            self.changed_before_select()
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_big_rejected(report, first, fingerprint, puts)

    def test_big_file_same_size_rewrite_while_streaming_rejects_whole_bundle(self):
        big, first, fingerprint = self.big_setup()
        puts = self.enc_puts()
        real_open = M.open_retry

        def opener(path, *a, **k):
            fh = real_open(path, *a, **k)
            if Path(path) == big:
                st = os.stat(big)
                os.utime(big, ns=(st.st_atime_ns, st.st_mtime_ns + 10 ** 9))  # 같은 크기로 고쳐 써 시각만 달라진다
            return fh
        with mock.patch.object(M, 'open_retry', opener), mock.patch.object(M, 'READ_WHOLE_LIMIT', 10), \
                mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            self.changed_before_select()
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_big_rejected(report, first, fingerprint, puts)

    def test_unchanged_big_file_still_goes_into_whole_bundle(self):
        big, first, _ = self.big_setup()
        with mock.patch.object(M, 'READ_WHOLE_LIMIT', 10), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            self.changed_before_select()
            report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / 'SYNK_보안/큰.bin').read_bytes(), b'b' * 11)

    def test_big_link_root_replaced_by_bigger_file_rejects_whole_bundle(self):
        target = self.base / '대상' / 'big.json'
        target.parent.mkdir()
        target.write_bytes(b'{"big":"xx"}')  # 12바이트 > 10
        link = self.home / '.claude.json'
        try:
            link.symlink_to(target)
        except OSError as error:
            self.skipTest(f'파일 심볼릭 링크를 만들 수 없다: {error}')
        bundle = self.bundle(extra_roots=[M.Root(link)])
        first, fingerprint = self.first_version(bundle)
        puts = self.enc_puts()

        def swap():
            tmp = self.home / '.claude.json.새것'
            tmp.write_bytes(b'{"big":"xxxxxxxx"}')
            os.replace(tmp, link)
        self.after_select(swap)
        with mock.patch.object(M, 'READ_WHOLE_LIMIT', 10), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, bundle)
        M.select = self.real_select
        self.assert_big_rejected(report, first, fingerprint, puts)
        self.assertEqual(target.read_bytes(), b'{"big":"xx"}')

    def test_big_file_grown_is_skipped_even_without_live_retry(self):
        p = self.write('SYNK_보안/큰.bin', 'b' * 11)
        ok = self.write('SYNK_보안/정상.txt', '정상')
        st = os.stat(p)
        with open(p, 'ab') as f:
            f.write(b'tail')  # select 뒤 11 → 15바이트
        rows = [(p, 'SYNK_보안/큰.bin', 11, st.st_mtime_ns), (ok, 'SYNK_보안/정상.txt', ok.stat().st_size, ok.stat().st_mtime_ns)]
        with mock.patch.object(M, 'READ_WHOLE_LIMIT', 10):
            _, captured, skipped = M.seal(rows, None, self.base / 'part.tar.zst.enc', self.public)
        self.assertEqual(skipped, ['SYNK_보안/큰.bin'])
        self.assertEqual([r[0] for r in captured], ['SYNK_보안/정상.txt'])

    # ---- r3 GA1: 정상적으로 비워진 .jsonl(마지막 계정을 지운 history.jsonl)은 0바이트 그대로 받는다
    def test_jsonl_emptied_before_select_is_taken_but_emptied_after_select_is_rejected(self):
        log = 'SYNK_보안/history.jsonl'
        self.write(log, '{"계정":"a"}\n')
        first, fingerprint = self.first_version()
        p = self.home / log
        self.assertGreater(M.Ledger(self.home, '열쇠').files[log][0], 0)
        # select 뒤 seal 전에 비워진 .jsonl은 덮어쓰려고 막 비운 순간일 수 있다 — 여전히 거부한다
        self.after_select(lambda: p.write_bytes(b''))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        # select 전에 이미 0바이트인 .jsonl은 정상적인 빈 기록이다 — 지난 크기가 있어도 기다림 없이 받는다
        self.assertEqual(M.read_stable_whole_file(p, expected_size=0, expected_mtime=p.stat().st_mtime_ns,
                                                  prev_size=12, sleep=self.fail)[0], b'')
        self.changed_before_select()
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            for _ in range(2):  # 회차가 거듭돼도 영구 거부되지 않는다
                report = M.run_bundle(self.ctx, self.bundle())
                self.assertNotIn('WHOLE_BUNDLE_INCOMPLETE', report['issues'])
                self.assertEqual(report['issues'], [])
                self.assertEqual(report['skipped'], 0)
        self.assertEqual(M.Ledger(self.home, '열쇠').files[log][0], 0)
        self.assertEqual((self.restored(first) / log).read_bytes(), b'')

    # ---- r3 GA2: 안정화 대기 중에는 핸들을 닫아 두어 앱의 원자 저장(os.replace · fs.renameSync)을 막지 않는다
    def test_settling_sleep_holds_no_handle_and_atomic_replace_is_picked_up(self):
        p = self.write('SYNK_보안/board.json', '{"v":1}')
        old = (7, os.stat(p).st_mtime_ns)
        time.sleep(0.01)
        p.write_bytes(b'{"v":2,"x":1}')  # select 뒤 고쳐 쓴 판 — 안정화 대기를 거친다
        real_open = M.open_retry
        handles, sleeps = [], []

        def opener(path, *a, **k):
            fh = real_open(path, *a, **k)
            handles.append(fh)
            return fh

        def swap(wait):
            # Windows라면 열린 핸들이 있을 때 os.replace가 PermissionError다 — 여기서는 열린 핸들이 없어야 한다
            self.assertTrue(handles and all(h.closed for h in handles), '안정화 대기 중 읽기 핸들이 열려 있다')
            sleeps.append(wait)
            if len(sleeps) == 1:
                tmp = p.with_name('board.json.새것')
                tmp.write_bytes(b'{"v":3}')
                os.replace(tmp, p)
        with mock.patch.object(M, 'open_retry', opener):
            data, mtime = M.read_stable_whole_file(p, expected_size=old[0], expected_mtime=old[1], sleep=swap)
        self.assertEqual(data, b'{"v":3}')  # 대기 중 교체를 알아채고 새 판을 다시 읽었다
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(len(sleeps), 2)  # 교체 전 판의 대기(교체됨) + 새 판의 대기
        self.assertEqual(len(handles), 2)

    # ---- r3 GA3: JSON 문자열 안의 U+2028 · U+2029 · U+0085는 레코드 경계가 아니다
    def test_jsonl_with_unicode_line_separators_inside_strings_is_valid(self):
        ok = M._valid_live_structured
        rec = json.dumps({'메모': 'a b c\u0085d'}, ensure_ascii=False) + '\n'
        self.assertIn(' ', rec)
        for name in ('a.jsonl', 'a.json'):
            self.assertTrue(ok(name, (rec + rec).encode('utf-8')))  # .json도 줄마다 JSON 꼴이면 같은 규칙
            self.assertTrue(ok(name, (rec + rec).replace('\n', '\r\n').encode('utf-8')))
            self.assertFalse(ok(name, (rec + '{"b":').encode('utf-8')))
        log = 'SYNK_보안/history.jsonl'
        p = self.home / log
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b'{"a":1}\n')  # 바이트로 LF 그대로 — write_text는 Windows에서 \r\n으로 바꿔 쓴다
        first, _ = self.first_version()
        self.after_select(lambda: p.write_bytes(p.read_bytes() + rec.encode('utf-8')))
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / log).read_bytes(), b'{"a":1}\n' + rec.encode('utf-8'))

    # ---- r3 GA4: 깊이 중첩된 JSON이 RecursionError를 흘려 seal의 자식 프로세스 · 파이프 정리를 건너뛰지 않는다
    def deep(self, n):
        return b'[' * n + b']' * n

    def test_deeply_nested_json_is_rejected_without_recursion_error(self):
        ok = M._valid_live_structured
        for name in ('a.json', 'a.jsonl'):
            # 3,000겹: 인터프리터 · 스택에 따라 json.loads가 RecursionError를 낸다 — 어느 쪽이든 새지 않고, 내면 False다
            try:
                json.loads(self.deep(3000))
                parses = True
            except RecursionError:
                parses = False
            self.assertEqual(ok(name, self.deep(3000)), parses)
            self.assertFalse(ok(name, self.deep(100000)))  # 어디서든 RecursionError가 나는 깊이
        with mock.patch.object(M.json, 'loads', side_effect=RecursionError):
            self.assertFalse(ok('a.json', b'[[]]'))
            self.assertFalse(ok('a.jsonl', b'[[]]\n'))

    def spy_popen(self):
        procs, real = [], subprocess.Popen

        def popen(*a, **k):
            proc = real(*a, **k)
            if any('암호흐름' in str(x) for x in (a[0] if a else k.get('args', ()))):
                procs.append(proc)  # seal이 띄운 암호 자식만 센다
            return proc
        return procs, popen

    def assert_no_leak(self, procs):
        self.assertEqual(len(procs), 1)
        proc = procs[0]
        self.assertIsNotNone(proc.returncode)  # 기다려 거뒀다
        self.assertTrue(proc.stdin.closed and proc.stdout.closed and proc.stderr.closed)

    def test_deeply_nested_json_in_seal_is_skipped_without_leaking_child(self):
        deep = self.write('SYNK_보안/깊음.json', '')
        deep.write_bytes(self.deep(100000))
        ok = self.write('SYNK_보안/정상.txt', '정상')
        rows = [(p, 'SYNK_보안/' + p.name, p.stat().st_size, p.stat().st_mtime_ns) for p in (deep, ok)]
        procs, popen = self.spy_popen()
        out = self.base / 'part.tar.zst.enc'
        with mock.patch.object(M.subprocess, 'Popen', popen), mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            _, captured, skipped = M.seal(rows, None, out, self.public, whole_live_retry=True)
        self.assertEqual(skipped, ['SYNK_보안/깊음.json'])
        self.assertEqual([r[0] for r in captured], ['SYNK_보안/정상.txt'])
        self.assert_no_leak(procs)

    def test_unexpected_exception_in_seal_still_reaps_child_and_removes_part(self):
        ok = self.write('SYNK_보안/정상.txt', '정상')
        rows = [(ok, 'SYNK_보안/정상.txt', ok.stat().st_size, ok.stat().st_mtime_ns)]
        procs, popen = self.spy_popen()
        out = self.base / 'part.tar.zst.enc'
        for error in (RecursionError, KeyboardInterrupt):
            procs.clear()
            with mock.patch.object(M.subprocess, 'Popen', popen), \
                    mock.patch.object(M, 'read_stable_whole_file', side_effect=error):
                with self.assertRaises(error):
                    M.seal(rows, None, out, self.public, whole_live_retry=True)
            self.assert_no_leak(procs)
            self.assertFalse(out.exists())

    # ---- r3 GA5: select 전부터 반쪽인 JSON(바뀜 없음)도 구조를 보고 받지 않는다
    def test_half_json_already_there_at_select_is_not_taken(self):
        p = self.write('SYNK_보안/.claude.json', '{"v":1}')
        self.half_json(p)
        st = os.stat(p)
        sleeps = []
        self.assertIsNone(M.read_stable_whole_file(p, expected_size=st.st_size, expected_mtime=st.st_mtime_ns, prev_size=7,
                                                   sleep=sleeps.append))
        self.assertEqual(len(sleeps), M.WHOLE_STABLE_TRIES - 1)  # 바뀜 없음인데도 곧바로 받지 않고 끝까지 다시 본다
        sleeps.clear()

        def finish(wait):
            sleeps.append(wait)
            if p.read_bytes() == b'{"v":':
                p.write_bytes(b'{"v":2}')
        data, mtime = M.read_stable_whole_file(p, expected_size=st.st_size, expected_mtime=st.st_mtime_ns, prev_size=7, sleep=finish)
        self.assertEqual(data, b'{"v":2}')
        self.assertEqual(mtime, os.stat(p).st_mtime_ns)
        self.assertEqual(len(sleeps), 2)  # 반쪽이라 다시 읽기 1회 + 완성본의 안정화 대기 1회

    def test_half_json_before_select_rejects_whole_bundle_then_completed_is_taken(self):
        first, fingerprint = self.first_version()
        p = self.home / 'SYNK_보안' / '.claude.json'
        self.half_json(p)  # select 전에 이미 반쪽 — select가 잰 크기 · 시각과 같아 changed == False
        self.changed_before_select()
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        real_read = M.read_stable_whole_file

        def finish(wait):
            if p.read_bytes() == b'{"v":':
                p.write_bytes(b'{"v":2}')

        def reader(path, *a, **k):
            k.setdefault('sleep', finish)
            return real_read(path, *a, **k)
        with mock.patch.object(M, 'read_stable_whole_file', reader):
            report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertEqual((self.restored(first) / 'SYNK_보안/.claude.json').read_bytes(), b'{"v":2}')

    # ---- Fable P1-1: 오래 안 바뀐 지속 상태 파일은 엄격한 JSON이 아니어도 영구 거절하지 않는다(WHOLE_LIVE_GRACE)
    def age(self, p, seconds=300):
        t = time.time() - seconds
        os.utime(p, (t, t))
        return p

    def persistent_files(self):
        """디스크에 굳은 지속 상태들 — 모두 WHOLE_LIVE_GRACE보다 오래(300초 전) 고친 것으로 돌린다. {arc: 바이트}."""
        bodies = {
            'SYNK_보안/settings.json': '// 주석\n{"a": 1}\n'.encode('utf-8'),        # JSONC
            'SYNK_보안/history.jsonl': b'{"a":1}\n{"b":\n{"c":3}\n',                 # 강제 종료로 깨진 줄 하나
            'SYNK_보안/공백.json': b'  \n\t\n',                                        # 공백뿐
            'SYNK_보안/utf16.json': '{"a":1}'.encode('utf-16'),                      # PowerShell UTF-16
            'SYNK_보안/깊음.json': self.deep(100000),                                  # RecursionError
        }
        for arc, body in bodies.items():
            p = self.home / arc
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(body)
            self.age(p)
        return bodies

    def test_old_persistent_non_strict_json_is_taken_by_reader(self):
        for arc, body in self.persistent_files().items():
            p = self.home / arc
            st = os.stat(p)
            why = {}
            got = M.read_stable_whole_file(p, expected_size=st.st_size, expected_mtime=st.st_mtime_ns, prev_size=st.st_size,
                                           sleep=self.fail, reason=why)
            self.assertEqual(got, (body, st.st_mtime_ns), arc)
            self.assertEqual(why, {}, arc)  # 받았으면 사유를 적지 않는다
        claude = self.write('SYNK_보안/.claude.json', '')  # 지난 판 7바이트였는데 오래 0바이트로 굳었다
        self.age(claude)
        st = os.stat(claude)
        self.assertEqual(M.read_stable_whole_file(claude, expected_size=0, expected_mtime=st.st_mtime_ns, prev_size=7,
                                                  sleep=self.fail), (b'', st.st_mtime_ns))
        self.assertEqual(M.read_stable_whole_file(claude, prev_size=7, sleep=self.fail), (b'', st.st_mtime_ns))

    def test_old_persistent_non_strict_json_does_not_block_whole_bundle(self):
        first, _ = self.first_version()
        self.assertEqual(M.Ledger(self.home, '열쇠').files['SYNK_보안/.claude.json'][0], 7)
        bodies = self.persistent_files()
        claude = self.home / 'SYNK_보안' / '.claude.json'
        claude.write_bytes(b'')  # 지난 판(prev_size 7) 뒤 오래 전에 비워진 채 굳었다
        self.age(claude)
        bodies['SYNK_보안/.claude.json'] = b''
        self.changed_before_select()
        logs = []
        self.ctx.log = logs.append
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(report['issues'], [])
        self.assertEqual(report['skipped'], 0)
        self.assertNotIn('skippedFiles', report)
        self.assertFalse(any('보류' in line for line in logs))
        home2 = self.restored(first)
        for arc, body in bodies.items():
            self.assertEqual((home2 / arc).read_bytes(), body, arc)
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):  # 다음 회차도 막히지 않는다(바뀜 없음)
            again = M.run_bundle(self.ctx, self.bundle())
        self.assertEqual(again['issues'], [])
        self.assertTrue(again['unchanged'])

    # ---- 최근 파일 보호는 그대로(r2 GA2 · r3 GA5 회귀 방지) — 보류한 파일과 사유를 보고한다(Fable P2-2)
    def test_recent_or_changed_broken_json_is_still_rejected_and_named(self):
        settings = self.write('SYNK_보안/설정.json', '{"ok":1}')
        first, fingerprint = self.first_version()
        half = self.write('SYNK_보안/반쪽.json', '')
        half.write_bytes(b'{"v":')  # 방금(WHOLE_LIVE_GRACE 안) 쓴 반쪽 — select 때와 같아도 거절
        claude = self.home / 'SYNK_보안' / '.claude.json'
        claude.write_bytes(b'')  # 지난 판 7바이트 — 방금 비웠다
        old = time.time() - 300

        def broken_with_old_mtime():
            settings.write_bytes(b'{"x":')  # select 뒤 바뀌었다 — 시각을 오래전으로 돌려도 changed라 그대로 본다
            os.utime(settings, (old, old))
        self.after_select(broken_with_old_mtime)
        logs = []
        self.ctx.log = logs.append
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            report = M.run_bundle(self.ctx, self.bundle())
        M.select = self.real_select
        self.assert_rejected_and_old_kept(report, first, fingerprint)
        self.assertEqual(report['skipped'], 3)
        expected = {'SYNK_보안/반쪽.json': '구조', 'SYNK_보안/.claude.json': '비움', 'SYNK_보안/설정.json': '구조'}
        self.assertEqual({row['file']: row['reason'] for row in report['skippedFiles']}, expected)
        held = [json.loads(line) for line in logs if '"보류"' in line]
        self.assertEqual(len(held), 1)
        self.assertEqual(held[0]['묶음'], '열쇠')
        self.assertEqual({row['파일']: row['사유'] for row in held[0]['보류']}, expected)
        self.assertNotIn('{\\"v\\":', logs[-1])  # 경로 · 사유만 — 파일 내용은 찍지 않는다
        self.assertNotIn('{\\"x\\":', ''.join(logs))

    # ---- Fable P2-2: 거절 사유 코드
    def test_reason_codes(self):
        def code(p, **k):
            why = {}
            k.setdefault('sleep', lambda _: None)
            self.assertIsNone(M.read_stable_whole_file(p, reason=why, **k))
            return why.get('code')
        self.assertEqual(code(self.home / 'SYNK_보안' / '없음.json'), '사라짐')
        big = self.write('SYNK_보안/큼.txt', '0123456789')
        self.assertEqual(code(big, max_bytes=5), '상한')
        half = self.write('SYNK_보안/반쪽.json', '')
        half.write_bytes(b'{"v":')
        st = os.stat(half)
        self.assertEqual(code(half, expected_size=st.st_size, expected_mtime=st.st_mtime_ns), '구조')
        empty = self.write('SYNK_보안/빈.json', '')
        self.assertEqual(code(empty, expected_size=0, prev_size=7), '비움')  # 최근에 비운 내용 있던 .json
        self.age(empty)
        self.assertEqual(code(empty, expected_size=5), '비움')  # select 뒤 비워진 것은 오래된 시각이어도 언제나 거절(GA1)
        live = self.write('SYNK_보안/쓰는중.txt', 'a')
        grow = lambda _: live.write_bytes(live.read_bytes() + b'+')  # 쉴 때마다 또 바뀐다
        self.assertEqual(code(live, expected_size=99, sleep=grow), '불안정')
        if os.name != 'nt':
            link = self.home / 'SYNK_보안' / '링크.json'
            os.symlink(half, link)
            self.assertEqual(code(link), '링크')
            os.mkfifo(self.home / 'SYNK_보안' / '관.json')
            self.assertEqual(code(self.home / 'SYNK_보안' / '관.json'), '비정규')
        # reason을 안 주면 예전과 같고, 받은 파일은 사유를 적지 않는다
        self.assertIsNone(M.read_stable_whole_file(big, max_bytes=5))
        why = {}
        self.assertEqual(M.read_stable_whole_file(big, reason=why)[0], b'0123456789')
        self.assertEqual(why, {})

    def test_seal_reports_skip_reasons_without_changing_its_result(self):
        half = self.write('SYNK_보안/반쪽.json', '')
        half.write_bytes(b'{"v":')
        ok = self.write('SYNK_보안/정상.txt', '정상')
        gone = self.home / 'SYNK_보안' / '사라진.txt'
        rows = [(p, 'SYNK_보안/' + p.name, p.stat().st_size, p.stat().st_mtime_ns) for p in (half, ok)]
        rows.append((gone, 'SYNK_보안/사라진.txt', 3, 1))
        reasons = {}
        with mock.patch.object(M, 'WHOLE_STABLE_WAIT', 0):
            result = M.seal(rows, None, self.base / 'part.tar.zst.enc', self.public, whole_live_retry=True, skip_reasons=reasons)
        self.assertEqual(len(result), 3)
        _, captured, skipped = result
        self.assertEqual([c[0] for c in captured], ['SYNK_보안/정상.txt'])
        self.assertEqual(sorted(skipped), ['SYNK_보안/반쪽.json', 'SYNK_보안/사라진.txt'])
        self.assertEqual(reasons, {'SYNK_보안/반쪽.json': '구조', 'SYNK_보안/사라진.txt': '사라짐'})


class Extract(Base):
    def archive(self, entries, name='x.tar.zst'):
        out = self.base / name
        with tarfile.open(out, 'w:zst') as tar:
            for arc, data in entries:
                info = tarfile.TarInfo(arc)
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
        return out

    def test_fetch_uses_restored_dedicated_credential_for_all_large_bundles(self):
        prefix = '.synk-drive-77yuhbs/'
        clasp = {'tokens': {'default': DriveCred.CLASP}}
        self.write(prefix + '.clasprc.json', json.dumps(clasp))
        oauth = json.dumps(DriveCred.OAUTH).encode()
        client = b'{"installed":{}}'
        files = [(prefix + 'drive-oauth.json', oauth), (prefix + 'client.json', client)]
        manifest = [[name, len(data), M.hashlib.sha256(data).hexdigest()] for name, data in files]
        keys = self.archive([*files, (M.MANIFEST_DIR + 'keys.json', json.dumps(manifest).encode())])
        names = ['비공개문서', '창고장부', '대화기록']
        downloaded = []

        def drive(cred, email, rate=None):
            api = mock.Mock(cred=cred, email=email, rate=rate)
            api.folder.side_effect = lambda root, name, make: name
            api.children.side_effect = lambda name: [{'name': f'{name}-20261206T120000Z-001.tar.zst.enc', 'id': name}]
            api.download.side_effect = lambda name, *args: downloaded.append((name, cred['client_id']))
            return api

        fetch_args = ['--집', str(self.home), '--폴더', str(self.base / '받기')]
        with mock.patch.object(M.드라이브, 'Drive', side_effect=drive), mock.patch('sys.stdout', new_callable=io.StringIO):
            reader = M.connect_yuhbs(self.home)
            original = reader.drive
            self.assertEqual(M.fetch(reader, ['열쇠'], self.base / '받기'), {'열쇠': 1})
            self.assertEqual(M.main(['풀기', str(keys), '--집', str(self.home)]), 0)
            self.assertEqual((self.home / prefix / 'client.json').read_bytes(), client)
            self.assertEqual(M.fetch(reader, names[:2], self.base / '받기'), dict.fromkeys(names[:2], 1))
            original.check_account.assert_called_once()
            self.assertIsNot(reader.drive, original)
            reader.drive.check_account.assert_called_once()
            self.assertEqual(M.main(['받기', names[2], *fetch_args]), 0)
            self.assertEqual(downloaded, [('열쇠', DriveCred.CLASP['client_id']),
                                          *((name, DriveCred.OAUTH['client_id']) for name in names)])
            self.write(prefix + 'drive-oauth.json', '{broken')
            with self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID'):
                M.fetch(reader, names, self.base / '받기')
            self.assertEqual(len(downloaded), 4)

    def test_refuses_paths_outside_home(self):
        out = self.archive([('../바깥.txt', b'x'), ('C:/Windows/x.txt', b'x'), ('/abs.txt', b'x'), ('a/../../b.txt', b'x'), ('정상/파일.txt', b'ok')])
        counts = M.extract(out, self.home)
        self.assertEqual(counts['거절'], 4)
        self.assertEqual(counts['풀림'], 1)
        self.assertFalse((self.base / '바깥.txt').exists())
        self.assertEqual((self.home / '정상/파일.txt').read_bytes(), b'ok')

    def test_onedrive_copy_is_not_restored_into_onedrive_folder(self):
        counts = M.extract(self.archive([('OneDrive/SYNK/시스템/글.md', b'x'), (M.MANIFEST_DIR + 'y.json', json.dumps([['OneDrive/SYNK/시스템/글.md', 1, 'f' * 64]]).encode('utf-8'))]), self.home)
        self.assertFalse((self.home / 'OneDrive').exists())
        self.assertEqual(counts['손상'], 1)  # 조각 목록과의 대조는 원래 이름으로 한다
        counts = M.extract(self.archive([('OneDrive/SYNK/시스템/글2.md', b'y')]), self.home)
        self.assertEqual((self.home / 'SYNK복원_작업기록' / 'SYNK' / '시스템' / '글2.md').read_bytes(), b'y')

    def test_work_record_bundle_has_no_onedrive_roots(self):
        bundles = M.define_bundles(self.home)
        for root in bundles['작업기록'].roots:
            self.assertNotIn('OneDrive', root.path.parts)

    def test_never_overwrites_existing_file(self):
        self.write('있는파일.txt', '내 것')
        counts = M.extract(self.archive([('있는파일.txt', b'old')]), self.home)
        self.assertEqual(counts['건너뜀'], 1)
        self.assertEqual((self.home / '있는파일.txt').read_text(encoding='utf-8'), '내 것')

    def test_file_where_folder_is_needed_counts_as_failure_and_goes_on(self):
        self.write('자리', '파일이 먼저 있다')
        counts = M.extract(self.archive([('자리/안.txt', b'x'), ('다른.txt', b'y')]), self.home)
        self.assertEqual(counts['실패'], 1)
        self.assertEqual(counts['풀림'], 1)

    def test_file_created_while_extracting_is_not_overwritten(self):
        target = self.write('경쟁.txt', '먼저 온 판')
        partial = self.base / '임시'
        partial.write_text('늦은 판', encoding='utf-8')
        with self.assertRaises(FileExistsError):
            M.place_no_clobber(partial, target)
        self.assertEqual(target.read_text(encoding='utf-8'), '먼저 온 판')
        self.assertTrue(partial.exists())

    def test_partial_is_created_private_with_excl(self):
        # 복원 임시 파일은 처음부터 0600 · O_EXCL로 만든다(POSIX umask 022에서 비밀 파일이 0644로 보이는 순간이 없게, GA4)
        real_open, real_fchmod = os.open, getattr(os, 'fchmod', None)
        opened, chmods = [], []

        def spy_open(path, flags, mode=0o777, *a, **k):
            if str(path).endswith('.part'):
                opened.append((Path(path), flags, mode))
            return real_open(path, flags, mode, *a, **k)

        def spy_fchmod(fd, mode):
            chmods.append(mode)
            if real_fchmod:
                real_fchmod(fd, mode)

        with mock.patch.object(M.os, 'open', spy_open), mock.patch.object(M.os, 'fchmod', spy_fchmod, create=True):
            counts = M.extract(self.archive([('.synk-drive-77yuhbs/drive-oauth.json', b'{"refresh_token": "x"}'), ('b.txt', b'y')]), self.home)
        self.assertEqual(counts['풀림'], 2)
        self.assertEqual(len(opened), 2)
        for path, flags, mode in opened:
            self.assertEqual(mode, 0o600)
            self.assertTrue(flags & os.O_CREAT and flags & os.O_EXCL and flags & os.O_WRONLY)
            self.assertRegex(path.name, r'\.복원\d+\.[0-9a-f]{8}\.part$')
            self.assertFalse(path.exists())
        self.assertEqual(chmods, [0o600, 0o600])
        self.assertEqual((self.home / '.synk-drive-77yuhbs' / 'drive-oauth.json').read_bytes(), b'{"refresh_token": "x"}')
        if os.name != 'nt':
            self.assertEqual(stat.S_IMODE((self.home / 'b.txt').stat().st_mode), 0o600)

    def test_manifest_mismatch_removes_file_so_older_part_can_fill(self):
        import hashlib
        manifest = json.dumps([['좋음.txt', 2, hashlib.sha256(b'ok').hexdigest()], ['나쁨.txt', 3, 'f' * 64]]).encode('utf-8')
        out = self.archive([('좋음.txt', b'ok'), ('나쁨.txt', b'bad'), (M.MANIFEST_DIR + 'x.json', manifest)])
        counts = M.extract(out, self.home)
        self.assertEqual((counts['풀림'], counts['손상']), (1, 1))
        self.assertTrue((self.home / '좋음.txt').exists())
        self.assertFalse((self.home / '나쁨.txt').exists())
        self.assertFalse((self.home / '.synk-복원').exists())


class Workmethod(Base):
    def mirror(self):
        mirror = self.base / 'mirror'
        mirror.mkdir()
        subprocess.run(['git', 'init', '-q', '-b', 'master', str(mirror)], check=True)
        for k, v in (('user.name', 't'), ('user.email', 't@example.com'), ('commit.gpgsign', 'false'), ('core.autocrlf', 'false')):
            subprocess.run(['git', '-C', str(mirror), 'config', k, v], check=True)
        self.commit(mirror, '처음')
        return mirror

    def commit(self, mirror, text):
        (mirror / 'README.md').write_text(text, encoding='utf-8')
        subprocess.run(['git', '-C', str(mirror), 'add', '-A'], check=True)
        subprocess.run(['git', '-C', str(mirror), 'commit', '-qm', 'a'], check=True)

    def test_publishes_plain_zip_and_encrypted_tar_once_per_head(self):
        mirror = self.mirror()
        report = M.publish_workmethod(self.ctx, mirror)
        self.assertEqual(report['issues'], [])
        names = self.a.listing('작업방식')
        self.assertIn('작업방식-최신.zip', names)
        self.assertTrue(any(M.DATED_ZIP.match(n) for n in names))
        self.assertIn('작업방식-최신.zip.enc', self.b.listing('작업방식'))
        self.assertTrue(any(M.DATED_ENC.match(n) for n in self.b.listing('작업방식')))
        enc = (self.base / 'b' / '작업방식' / '작업방식-최신.zip.enc').read_bytes()
        self.assertTrue(enc.startswith(b'SYNK-ENC-1'))
        self.assertNotIn(b'README.md', enc[600:])
        self.assertTrue(M.publish_workmethod(self.ctx, mirror)['unchanged'])

    def test_dated_copy_is_made_once_a_day(self):
        mirror = self.mirror()
        M.publish_workmethod(self.ctx, mirror)
        dated = [n for n in self.a.puts if M.DATED_ZIP.match(n)]
        self.assertEqual(len(dated), 1)
        self.commit(mirror, '둘째')
        M.publish_workmethod(self.ctx, mirror, interval=0)
        self.assertEqual(len([n for n in self.a.puts if M.DATED_ZIP.match(n)]), 1)
        self.assertEqual(self.a.puts.count('작업방식-최신.zip'), 2)
        self.assertEqual(self.b.puts.count('작업방식-최신.zip.enc'), 2)

    def test_failed_destination_retries_only_that_one(self):
        mirror = self.mirror()
        self.b.fail = 'DRIVE_HTTP_500: 시험'
        report = M.publish_workmethod(self.ctx, mirror)
        self.assertEqual(report['issues'], ['77yuhbs:DRIVE_HTTP_500'])
        puts = len(self.a.puts)
        self.b.fail = None
        report = M.publish_workmethod(self.ctx, mirror)
        self.assertEqual(report['issues'], [])
        self.assertEqual(len(self.a.puts), puts)
        self.assertIn('작업방식-최신.zip.enc', self.b.listing('작업방식'))

    def test_new_head_waits_for_interval_then_publishes(self):
        mirror = self.mirror()
        M.publish_workmethod(self.ctx, mirror)
        puts = len(self.a.puts)
        self.commit(mirror, '둘째')
        self.assertTrue(M.publish_workmethod(self.ctx, mirror)['notDue'])
        self.assertEqual(len(self.a.puts), puts)
        report = M.publish_workmethod(self.ctx, mirror, interval=0)
        self.assertEqual(report['issues'], [])
        self.assertGreater(len(self.a.puts), puts)

    def test_zip_counts_only_after_remote_confirms(self):
        mirror = self.mirror()
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        first = M.publish_workmethod(self.ctx, mirror)
        self.assertFalse(first['dests'].get('unmet23'))
        puts = len(slow.puts)
        second = M.publish_workmethod(self.ctx, mirror)
        self.assertTrue(second.get('waiting'))
        self.assertEqual(len(slow.puts), puts)  # 다시 넣지 않는다
        slow.answer = True
        third = M.publish_workmethod(self.ctx, mirror)
        self.assertTrue(third['unchanged'])

    def rewrite_state(self, **changes):
        file = M.state_root(self.home) / '작업방식_드라이브.json'
        state = json.loads(file.read_text(encoding='utf-8'))
        for key, value in changes.items():
            state[key].update(value) if isinstance(value, dict) else state.__setitem__(key, value)
        file.write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')

    def test_zip_never_verified_on_same_head_is_copied_again_and_reported(self):
        mirror = self.mirror()
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        M.publish_workmethod(self.ctx, mirror)
        puts = slow.puts.count('작업방식-최신.zip')
        self.rewrite_state(unmet23Pending={'at': '2026-01-01T00:00:00Z'}, unmet23PendingSince='2026-01-01T00:00:00Z')
        report = M.publish_workmethod(self.ctx, mirror)
        self.assertIn('unmet23:UNMET23_NOT_VERIFIED', report['issues'])
        self.assertEqual(slow.puts.count('작업방식-최신.zip'), puts + 1)

    def test_zip_never_verified_across_new_heads_is_still_reported(self):
        mirror = self.mirror()
        self.ctx.unmet23 = Slow(self.base / 'a')
        M.publish_workmethod(self.ctx, mirror)
        self.rewrite_state(unmet23PendingSince='2026-01-01T00:00:00Z')
        self.commit(mirror, '둘째')
        report = M.publish_workmethod(self.ctx, mirror, interval=0)  # pending의 시각은 새 판으로 계속 새로워진다
        self.assertIn('unmet23:UNMET23_NOT_VERIFIED', report['issues'])

    def test_after_failure_a_new_head_retries_without_waiting_for_interval(self):
        mirror = self.mirror()
        M.publish_workmethod(self.ctx, mirror)  # 첫 판은 시각을 남긴다
        self.rewrite_state(at='2026-01-01T00:00:00Z')  # 마지막 성공이 오래됐다
        self.commit(mirror, '둘째')
        self.b.fail = 'DRIVE_HTTP_500: 시험'
        report = M.publish_workmethod(self.ctx, mirror)
        self.assertEqual(report['issues'], ['77yuhbs:DRIVE_HTTP_500'])
        state = json.loads((M.state_root(self.home) / '작업방식_드라이브.json').read_text(encoding='utf-8'))
        self.assertEqual(state['at'], '2026-01-01T00:00:00Z')  # 실패 회차는 시각을 안 남긴다
        self.b.fail = None
        self.commit(mirror, '셋째')
        report = M.publish_workmethod(self.ctx, mirror)  # 3시간을 기다리지 않고 바로 다시 간다
        self.assertFalse(report.get('notDue'))
        self.assertEqual(report['issues'], [])

    def test_prune_dated_keeps_recent_and_month_firsts(self):
        folder = self.base / 'a' / '작업방식'
        folder.mkdir(parents=True)
        for day in ('20260901', '20260915', '20261001', '20261002', '20261003', '20261004'):
            (folder / f'작업방식-{day}.zip').write_bytes(b'x')
        M.prune_dated(self.a, M.DATED_ZIP, 2, 12)
        self.assertEqual(self.a.listing('작업방식'), ['작업방식-20260901.zip', '작업방식-20261001.zip', '작업방식-20261003.zip', '작업방식-20261004.zip'])


class Receipt(Base):
    def test_write_retries_when_windows_refuses_the_rename_for_a_moment(self):
        file = self.base / 'r.json'
        real, calls = M.os.replace, []

        def flaky(src, dst):
            calls.append(1)
            if len(calls) <= 2:
                raise PermissionError(5, '다른 프로세스가 열어 둠')
            return real(src, dst)
        M.os.replace = flaky
        try:
            M.write_json(file, {'a': 1}, wait=0)
        finally:
            M.os.replace = real
        self.assertEqual(json.loads(file.read_text(encoding='utf-8')), {'a': 1})
        self.assertEqual(len(calls), 3)
        self.assertEqual(list(self.base.glob('r.json.*.tmp')), [])

    def test_write_gives_up_without_leaving_temp_files(self):
        file = self.base / 'r.json'
        real = M.os.replace

        def refuse(src, dst):
            raise PermissionError(5, '다른 프로세스가 열어 둠')
        M.os.replace = refuse
        try:
            with self.assertRaises(PermissionError):
                M.write_json(file, {'a': 1}, tries=3, wait=0)
        finally:
            M.os.replace = real
        self.assertEqual(list(self.base.glob('r.json.*.tmp')), [])

    def test_heartbeat_survives_a_failed_write_but_the_final_receipt_does_not_hide_it(self):
        file = self.base / 'r.json'
        r = M.Receipt(file)
        real = M.write_json

        def broken(*_a, **_k):
            raise PermissionError(5, '다른 프로세스가 열어 둠')
        M.write_json = broken
        try:
            r.save()  # 숨소리는 넘어간다
            with self.assertRaises(PermissionError):
                r.finish([], {})
        finally:
            M.write_json = real
            r.stop.set()

    def test_success_and_failure_shape_for_health_monitor(self):
        file = self.base / 'r.json'
        r = M.Receipt(file)
        self.assertEqual(json.loads(file.read_text(encoding='utf-8'))['status'], 'running')
        r.finish([], {})
        body = json.loads(file.read_text(encoding='utf-8'))
        self.assertEqual(body['status'], 'success')
        self.assertTrue(body['lastSuccessAt'])
        r2 = M.Receipt(file)
        r2.finish(['77yuhbs:DRIVE_HTTP_500'], {})
        body = json.loads(file.read_text(encoding='utf-8'))
        self.assertEqual(body['status'], 'partial_failure')
        self.assertEqual(body['issues'], [{'code': 'DRIVE_HTTP_500'}])
        self.assertTrue(body['lastSuccessAt'])

    def test_waiting_or_busy_is_pending_and_keeps_last_success(self):
        file = self.base / 'r.json'
        r = M.Receipt(file)
        r.finish([], {'a': {'waiting': 1}})
        body = json.loads(file.read_text(encoding='utf-8'))
        self.assertEqual(body['status'], 'pending')
        self.assertIsNone(body['lastSuccessAt'])
        r2 = M.Receipt(file)
        r2.finish([], {'a': {'busy': True}})
        self.assertEqual(json.loads(file.read_text(encoding='utf-8'))['status'], 'pending')

    def test_only_stop_issues_are_paused(self):
        file = self.base / 'r.json'
        r = M.Receipt(file)
        r.finish(['BUNDLE_STOPPED', 'BUNDLE_STOPPED'], {})
        self.assertEqual(json.loads(file.read_text(encoding='utf-8'))['status'], 'paused')

    def test_other_pc_marker_stops_uploads(self):
        os.environ['SYNK_복원_집'] = str(self.home)
        try:
            M.state_root(self.home).mkdir(parents=True)
            (M.state_root(self.home) / M.OTHER_PC_MARKER).write_text('x', encoding='utf-8')
            original = M.make_context
            M.make_context = lambda *a, **k: self.ctx
            try:
                self.assertEqual(M.main(['열쇠']), 1)
            finally:
                M.make_context = original
            self.assertEqual(self.a.puts, [])
        finally:
            os.environ.pop('SYNK_복원_집', None)


class Settle(Base):
    def test_waits_for_remote_then_finishes_in_same_run(self):
        self.ctx.unmet23 = slow = Slow(self.base / 'a')
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        self.assertEqual(reports['비공개문서']['waiting'], 1)
        calls = []

        def sleep(_):
            calls.append(1)
            if len(calls) >= 2:
                slow.answer = True
        self.ctx.sleep = sleep
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=5, wait=0)
        self.assertEqual(reports['비공개문서']['waiting'], 0)
        self.assertIn('projects/a.jsonl', M.Ledger(self.home, '비공개문서').files)

    def test_gives_up_after_tries_and_stays_waiting(self):
        self.ctx.unmet23 = Slow(self.base / 'a')
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=2, wait=0)
        self.assertEqual(reports['비공개문서']['waiting'], 1)

    def test_late_delivery_in_same_run_clears_the_earlier_error(self):
        # 12-04: 77yuhbs 조각 전송이 05:30~05:53 403을 받다가 05:55에 같은 회차에서 올라갔는데 영수증은 partial_failure로 남았다
        self.b.fail = 'DRIVE_UPLOAD_HTTP_403'
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        self.assertEqual(reports['비공개문서']['issues'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'])
        self.assertEqual(reports['비공개문서']['waiting'], 1)
        calls = []

        def sleep(_):
            calls.append(1)
            if len(calls) >= 2:
                self.b.fail = None
        self.ctx.sleep = sleep
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=5, wait=0)
        report = reports['비공개문서']
        self.assertEqual(report['waiting'], 0)
        self.assertEqual(report['issues'], [], '첫 settle 회차의 같은 403도 함께 지운다')
        self.assertEqual(report['lateDelivered'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'])
        self.assertEqual(len(self.b.puts), 1)
        file = self.base / 'r.json'
        M.Receipt(file).finish([i for r in reports.values() for i in r['issues']], reports)
        self.assertEqual(json.loads(file.read_text(encoding='utf-8'))['status'], 'success')

    def test_cut_short_run_keeps_the_error_even_if_the_part_goes_later(self):
        # 한 곳에도 못 간 조각에서 멈춰 다음 조각을 못 만든 회차는 남은 파일을 오늘 못 묶었다 — 조각이 뒤늦게 올라가도 실패로 남긴다
        self.b.fail = 'DRIVE_UPLOAD_HTTP_403'
        self.write('projects/a.jsonl', '내용')
        self.write('projects/b.jsonl', '내용둘')
        bundle = M.Bundle('작업기록', 'incremental', ('77yuhbs',), roots=[M.Root(self.home / 'projects')])
        real = M.batches
        M.batches = lambda todo: [[row] for row in todo]
        try:
            reports = {'작업기록': M.run_bundle(self.ctx, bundle)}
        finally:
            M.batches = real
        self.assertTrue(reports['작업기록']['cutShort'])
        self.assertEqual(reports['작업기록']['made'], 1, '첫 조각에서 멈췄다')
        self.ctx.sleep = lambda *_: setattr(self.b, 'fail', None)
        M.settle(self.ctx, {'작업기록': bundle}, reports, tries=3, wait=0)
        self.assertEqual(reports['작업기록']['waiting'], 0)
        self.assertEqual(reports['작업기록']['issues'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'])
        self.assertNotIn('lateDelivered', reports['작업기록'])

    def test_last_part_that_reached_nowhere_clears_once_it_goes_later(self):
        # 마지막 조각이 첫 전송에서 어디에도 못 갔어도 묶을 것은 다 묶었다 — settle이 늦게 보내면 실패로 남기지 않는다(GPT 검수 GA3)
        self.b.fail = 'DRIVE_UPLOAD_HTTP_403'
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('작업기록', 'incremental', ('77yuhbs',), roots=[M.Root(self.home / 'projects')])
        reports = {'작업기록': M.run_bundle(self.ctx, bundle)}
        self.assertNotIn('cutShort', reports['작업기록'])
        self.assertEqual(reports['작업기록']['waiting'], 1)
        self.ctx.sleep = lambda *_: setattr(self.b, 'fail', None)
        M.settle(self.ctx, {'작업기록': bundle}, reports, tries=3, wait=0)
        self.assertEqual(reports['작업기록']['waiting'], 0)
        self.assertEqual(reports['작업기록']['issues'], [])
        self.assertEqual(reports['작업기록']['lateDelivered'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'])
        self.assertIn('projects/a.jsonl', M.Ledger(self.home, '작업기록').files)

    def test_part_lost_while_waiting_keeps_the_error(self):
        # settle 대기 중에 임시 조각이 없어지고 다른 회차가 장부에서 되돌렸다 — 남은 조각이 0이어도 배달된 것이 아니다(GPT 검수 GA1)
        self.b.fail = 'DRIVE_UPLOAD_HTTP_403'
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        self.assertEqual(len(reports['비공개문서']['waitingParts']), 1)
        requeued = []

        def sleep(_):
            for part in M.temp_parts(self.ctx, bundle):
                part.unlink()
                Path(str(part) + '.json').unlink(missing_ok=True)
            requeued.extend(M.requeue_lost_parts(bundle, M.Ledger(self.home, '비공개문서'), set()))  # 다른 회차의 정리
            self.b.fail = None
        self.ctx.sleep = sleep
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=3, wait=0)
        self.assertEqual(requeued, ['BUNDLE_PART_REQUEUED'])
        self.assertEqual(reports['비공개문서']['waiting'], 0)
        self.assertEqual(reports['비공개문서']['issues'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403', 'BUNDLE_PART_REQUEUED'])
        self.assertNotIn('lateDelivered', reports['비공개문서'])
        self.assertNotIn('projects/a.jsonl', M.Ledger(self.home, '비공개문서').files, '되돌린 파일은 다음 회차가 다시 묶는다')

    def test_part_waiting_only_for_g_drive_that_is_lost_is_not_a_success(self):
        # 77yuhbs에는 갔고 G: 대조만 기다리던 조각은 오류가 없다 — 그 조각을 잃고 다른 회차가 되돌렸으면 오늘 판을 성공으로 적지 않는다(GPT 검수 b GA1)
        self.ctx.unmet23 = Slow(self.base / 'a')
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        self.assertEqual((reports['비공개문서']['issues'], reports['비공개문서']['waiting']), ([], 1))

        def sleep(_):
            for part in M.temp_parts(self.ctx, bundle):
                part.unlink()
                Path(str(part) + '.json').unlink(missing_ok=True)
            M.requeue_lost_parts(bundle, M.Ledger(self.home, '비공개문서'), set())
        self.ctx.sleep = sleep
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=3, wait=0)
        self.assertEqual(reports['비공개문서']['waiting'], 0)
        self.assertEqual(reports['비공개문서']['issues'], ['BUNDLE_PART_REQUEUED'])
        file = self.base / 'r.json'
        M.Receipt(file).finish(reports['비공개문서']['issues'], reports)
        self.assertNotEqual(json.loads(file.read_text(encoding='utf-8'))['status'], 'success')

    def test_broken_ledger_line_does_not_turn_a_late_delivery_into_a_requeue(self):
        # 꺼진 PC가 남긴 반쪽 줄 하나 때문에 장부 전체를 빈 것으로 읽어 정상 배달을 재대기로 적지 않는다(GPT 검수 c GA1)
        ledger = M.Ledger(self.home, '비공개문서')
        ledger.parts_file.write_text('{"name": "old.enc", "at": "x", "allDone": true}\n{"name": "broken.e', encoding='utf-8')
        self.b.fail = 'DRIVE_UPLOAD_HTTP_403'
        self.write('projects/a.jsonl', '내용')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(self.home / 'projects')])
        reports = {'비공개문서': M.run_bundle(self.ctx, bundle)}
        [part] = reports['비공개문서']['waitingParts']
        self.ctx.sleep = lambda *_: setattr(self.b, 'fail', None)
        M.settle(self.ctx, {'비공개문서': bundle}, reports, tries=3, wait=0)
        self.assertEqual(reports['비공개문서']['waiting'], 0)
        self.assertEqual(reports['비공개문서']['issues'], [])
        self.assertEqual(reports['비공개문서']['lateDelivered'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'])
        rows = M.Ledger(self.home, '비공개문서').parts()
        self.assertEqual([row['name'] for row in rows], ['old.enc', part, part], '반쪽 줄은 건너뛰고, 그 뒤 줄은 새 줄에서 적어 둘 다 읽힌다')
        self.assertTrue(rows[-1]['allDone'])

    def test_ledger_reads_around_bad_lines_and_starts_a_new_line_after_a_half_line(self):
        ledger = M.Ledger(self.home, '작업기록')
        self.assertEqual(ledger.parts(), [], '장부가 없으면 빈 목록')
        ledger.parts_file.write_bytes(b'{"name": "p1.enc"}\n\n[1, 2]\n{"name": "p2.\xea\xb0')  # 마지막은 한글 한 자가 잘린 반쪽 줄
        ledger.append({'name': 'p3.enc'})
        self.assertEqual([row['name'] for row in ledger.parts()], ['p1.enc', 'p3.enc'], '배열 줄 · 잘린 글자가 든 반쪽 줄은 건너뛴다')
        self.assertTrue(ledger.parts_file.read_bytes().endswith(b'\n{"name": "p3.enc"}\n'))
        ledger.append({'name': 'p4.enc'})
        self.assertTrue(ledger.parts_file.read_bytes().endswith(b'"p3.enc"}\n{"name": "p4.enc"}\n'), '줄바꿈으로 끝난 장부에는 빈 줄을 더하지 않는다')

    def test_clearing_keeps_g_drive_checks_other_issues_and_key_files(self):
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[])
        ledger = M.Ledger(self.home, '비공개문서')
        ledger.append({'name': 'p1.enc', 'at': 'x', 'dests': {'unmet23': {'done': True}}})
        ledger.append({'name': 'p1.enc', 'at': 'x', 'allDone': True, 'dests': {'unmet23': {'done': True}, '77yuhbs': {'done': True}}})
        ledger.append({'name': 'p2.enc', 'at': 'x', 'dests': {'unmet23': {'done': True}, '77yuhbs': None}})
        issues = ['77yuhbs:DRIVE_UPLOAD_HTTP_403_userRateLimitExceeded', 'unmet23:UNMET23_NOT_VERIFIED', 'unmet23:UNMET23_METADATA_UNAVAILABLE',
                  'BUNDLE_LIST_ERROR', '비공개문서:OSError', 'unmet23:OSError', '77yuhbs:DRIVE_UPLOAD_HTTP_403_userRateLimitExceeded']
        for parts in (None, [], ['p2.enc'], ['p1.enc', 'p2.enc'], ['p3.enc']):
            unproven = {'issues': list(issues), **({} if parts is None else {'waitingParts': parts})}
            M.clear_late_deliveries(self.ctx, bundle, unproven, ledger)
            self.assertEqual(unproven['issues'], issues, f'장부가 모든 목적지 도착을 보이지 않으면 지우지 않는다: {parts}')
        report = {'issues': list(issues), 'waitingParts': ['p1.enc']}
        M.clear_late_deliveries(self.ctx, bundle, report, ledger)
        self.assertEqual(report['issues'], ['unmet23:UNMET23_NOT_VERIFIED', 'unmet23:UNMET23_METADATA_UNAVAILABLE', 'BUNDLE_LIST_ERROR', '비공개문서:OSError'])
        self.assertEqual(report['lateDelivered'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403_userRateLimitExceeded', 'unmet23:OSError'])
        keys = M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), roots=[])
        key_report = {'issues': ['77yuhbs:DRIVE_UPLOAD_HTTP_403']}
        M.clear_late_deliveries(self.ctx, keys, key_report)
        self.assertEqual(key_report['issues'], ['77yuhbs:DRIVE_UPLOAD_HTTP_403'], '열쇠 파일 오류는 settle이 다시 보내지 않으므로 남긴다')


class FakeResponse:
    def __init__(self, status, body=None, headers=None):
        self.status_code, self._body, self.headers = status, body, headers or {}
        self.text = json.dumps(body) if isinstance(body, dict) else (body or '')

    def json(self):
        if isinstance(self._body, dict):
            return self._body
        raise ValueError('JSON 아님')


class FakeSession:
    """토큰 · 올리기 열기는 늘 통과하고, 조각 PUT(이어 갈 자리 묻기 포함)에는 answers를 차례로 준다."""

    def __init__(self, answers):
        self.answers, self.ranges, self.urls, self.starts = list(answers), [], [], 0

    def post(self, url, **kw):
        return FakeResponse(200, {'access_token': '시험', 'expires_in': 3600})

    def request(self, method, url, **kw):
        self.starts += 1
        return FakeResponse(200, {}, {'Location': f'https://upload.invalid/session{self.starts}'})

    def put(self, url, **kw):
        self.ranges.append(kw['headers']['Content-Range'])
        self.urls.append(url.rsplit('/', 1)[-1])
        return self.answers.pop(0)


class DriveDownload(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.D = M.드라이브

    def test_fetch_hashes_only_cached_parts_with_the_expected_size_and_md5(self):
        bundle = '비공개문서'
        folder = self.root / bundle
        folder.mkdir()
        reader = mock.Mock()
        rows = []
        for seq, (data, size, md5) in enumerate([
            (b'good', '4', M.hashlib.md5(b'good').hexdigest()),
            (b'old!', '4', M.hashlib.md5(b'new!').hexdigest()),
            (b'truncated', '1000', M.hashlib.md5(b'x').hexdigest()),
            (b'unknown', '7', None),
        ]):
            name = f'{bundle}-20261206T120000Z-{seq:03d}.tar.zst.enc'
            (folder / name).write_bytes(data)
            rows.append({'id': seq, 'name': name, 'md5Checksum': md5, 'size': size})
        reader.drive.children.return_value = rows
        with mock.patch.object(self.D.hashlib, 'file_digest', wraps=self.D.hashlib.file_digest) as digest:
            self.assertEqual(M.fetch(reader, [bundle], self.root), {bundle: 4})
        self.assertEqual([call.args[1] for call in digest.call_args_list], ['md5', 'md5'])
        self.assertEqual([call.args[0] for call in reader.drive.download.call_args_list], [1, 2, 3])

    def test_resume_416_only_promotes_part_after_verification(self):
        dest = self.root / 'bundle.enc'
        part = self.root / 'bundle.enc.part'
        dest.write_bytes(b'previous')
        session = mock.Mock()
        response = mock.MagicMock()
        response.__enter__.return_value.status_code = 416
        session.get.return_value = response
        drive = self.D.Drive({}, 'test@example.com', session=session)
        drive.token = mock.Mock(return_value='fixture')
        for md5, size in [(None, '100'), (M.hashlib.md5(b'other').hexdigest(), '4')]:
            part.write_bytes(b'data')
            with self.assertRaisesRegex(RuntimeError, '^DRIVE_DOWNLOAD_MISMATCH$'):
                drive.download('part-id', dest, md5, size)
            self.assertFalse(part.exists())
            self.assertEqual(dest.read_bytes(), b'previous')
        part.write_bytes(b'data')
        drive.download('part-id', dest, M.hashlib.md5(b'data').hexdigest(), '4')
        self.assertEqual(dest.read_bytes(), b'data')

    def test_416_without_size_or_md5_drops_stale_part_and_refetches(self):
        # 크기 · md5를 모르면 416이 와도 남은 .part를 믿지 않는다. 버리고 Range 없이 처음부터 받는다 — GA3
        dest = self.root / 'bundle.enc'
        part = self.root / 'bundle.enc.part'
        dest.write_bytes(b'previous')
        part.write_bytes(b'stale')
        first, second = mock.MagicMock(), mock.MagicMock()
        first.__enter__.return_value.status_code = 416
        second.__enter__.return_value.status_code = 200
        second.__enter__.return_value.iter_content.return_value = [b'fresh ', b'body']
        session = mock.Mock()
        session.get.side_effect = [first, second]
        drive = self.D.Drive({}, 'test@example.com', session=session)
        drive.token = mock.Mock(return_value='fixture')
        drive.download('part-id', dest, None, None)
        self.assertEqual(dest.read_bytes(), b'fresh body')
        self.assertFalse(part.exists())
        headers = [call.kwargs['headers'] for call in session.get.call_args_list]
        self.assertEqual(len(headers), 2)
        self.assertEqual(headers[0].get('Range'), 'bytes=5-')
        self.assertNotIn('Range', headers[1])

    def test_keys_fetch_only_the_latest_matching_part(self):
        reader = mock.Mock()
        names = ['열쇠-20261207T120000Z-001.tar.zst.enc', '열쇠-20261206T120000Z-001.tar.zst.enc', 'memo.txt']
        reader.drive.children.return_value = [{'name': name, 'id': name} for name in names]
        self.assertEqual(M.fetch(reader, ['열쇠'], self.root), {'열쇠': 1})
        reader.drive.download.assert_called_once_with(names[0], self.root / '열쇠' / names[0], None, None)
        reader.drive.children.return_value = []
        self.assertEqual(M.fetch(reader, ['열쇠'], self.root), {'열쇠': 0})


class DriveRefusal(unittest.TestCase):
    """조각 전송의 403: 호출 한도는 기다렸다 이어 올리고, 그 밖의 사유는 코드에 붙여 바로 멈춘다(12-04)."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix='드라이브403시험'))
        self.file = self.dir / '조각.enc'
        self.file.write_bytes(b'abc' * 100)
        self.md5 = M.드라이브.file_hashes(self.file)[0]
        self.slept = []

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def drive(self, answers):
        session = FakeSession(answers)
        return M.드라이브.Drive({'client_id': 'a', 'client_secret': 'b', 'refresh_token': 'c'}, '시험@example.com', session=session,
                               sleep=self.slept.append), session

    def refusal(self, reason):
        return FakeResponse(403, {'error': {'code': 403, 'message': '거절', 'errors': [{'domain': 'usageLimits', 'reason': reason}]}})

    def test_rate_limit_waits_and_resumes(self):
        done = FakeResponse(200, {'id': 'x', 'size': str(self.file.stat().st_size), 'md5Checksum': self.md5})
        drive, session = self.drive([self.refusal('userRateLimitExceeded'), FakeResponse(308), done])
        finished, md5, _ = drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual((finished['id'], md5), ('x', self.md5))
        self.assertEqual(session.ranges, ['bytes 0-299/300', 'bytes */300', 'bytes 0-299/300'])
        self.assertEqual(len(self.slept), 1)

    def test_other_reasons_stop_at_once_with_the_reason_in_the_code(self):
        drive, session = self.drive([self.refusal('storageQuotaExceeded')])
        with self.assertRaises(RuntimeError) as caught:
            drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual(M.error_code(caught.exception), 'DRIVE_UPLOAD_HTTP_403_storageQuotaExceeded')
        self.assertEqual(self.slept, [])
        newer = FakeResponse(403, {'error': {'code': 403, 'status': 'PERMISSION_DENIED', 'details': [{'reason': 'ACCESS:DENIED'}]}})
        self.assertEqual(M.드라이브.refusal_reason(newer), 'ACCESSDENIED', '코드에 붙일 수 있게 영문 · 숫자만 남긴다')

    def test_unreadable_refusal_is_tried_three_more_times(self):
        blank = FakeResponse(403, '<html>Forbidden</html>')
        drive, session = self.drive([blank, FakeResponse(308), blank, FakeResponse(308), blank, FakeResponse(308), blank])
        with self.assertRaises(RuntimeError) as caught:
            drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual(str(caught.exception), 'DRIVE_UPLOAD_HTTP_403')
        self.assertEqual(len(self.slept), 3)
        self.assertEqual(session.answers, [])

    def test_expired_session_restarts_from_the_beginning_twice_at_most(self):
        # 호출 한도를 기다리는 사이 이어 올리기 세션이 끝나면(404) 새 세션으로 처음부터 보낸다(GPT 검수 GA2, Drive 안내)
        done = FakeResponse(200, {'id': 'x', 'size': str(self.file.stat().st_size), 'md5Checksum': self.md5})
        drive, session = self.drive([self.refusal('rateLimitExceeded'), FakeResponse(404), done])
        self.assertEqual(drive.upload(self.file, 'p', '조각.enc')[0]['id'], 'x')
        self.assertEqual(session.ranges, ['bytes 0-299/300', 'bytes */300', 'bytes 0-299/300'])
        self.assertEqual(session.urls, ['session1', 'session1', 'session2'], '다시 연 세션으로 보낸다')
        # 일부를 받은 뒤 끝난 세션도 새 세션의 처음부터 보낸다
        drive, session = self.drive([FakeResponse(308, headers={'Range': 'bytes=0-99'}), FakeResponse(404), done])
        self.assertEqual(drive.upload(self.file, 'p', '조각.enc')[0]['id'], 'x')
        self.assertEqual(session.ranges, ['bytes 0-299/300', 'bytes 100-299/300', 'bytes 0-299/300'])
        self.assertEqual(session.urls, ['session1', 'session1', 'session2'])
        drive, session = self.drive([FakeResponse(404), FakeResponse(404), FakeResponse(404)])
        with self.assertRaises(RuntimeError) as caught:
            drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual(str(caught.exception), 'DRIVE_UPLOAD_HTTP_404')
        self.assertEqual(session.starts, 3)

    def test_expired_session_on_the_status_check_after_two_restarts_stops_with_404(self):
        # 두 번 다시 연 뒤에도 자리 묻기가 404면 끝난 세션에 본문을 또 보내지 않고 404로 멈춘다(GPT 검수 b GA3)
        rate, gone = self.refusal('rateLimitExceeded'), FakeResponse(404)
        extra = FakeResponse(403, {'error': {'code': 403, 'status': 'PERMISSION_DENIED'}})
        drive, session = self.drive([rate, gone, rate, gone, rate, gone, extra])
        with self.assertRaises(RuntimeError) as caught:
            drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual(str(caught.exception), 'DRIVE_UPLOAD_HTTP_404')
        self.assertEqual((session.starts, len(session.answers)), (3, 1))

    def test_refusal_reason_skips_fields_that_are_not_lists(self):
        # errors가 배열이 아니어도 사유를 읽다 회차가 예외로 끝나지 않는다(GPT 검수 GA4)
        odd = FakeResponse(403, {'error': {'errors': True, 'details': [{'reason': 'RATE_LIMIT_EXCEEDED'}]}})
        self.assertEqual(M.드라이브.refusal_reason(odd), 'RATELIMITEXCEEDED')
        self.assertTrue(M.드라이브.passes_with_time(M.드라이브.refusal_reason(odd)))
        odder = FakeResponse(403, {'error': {'errors': 'x', 'details': None, 'status': 'PERMISSION_DENIED'}})
        self.assertEqual(M.드라이브.refusal_reason(odder), 'PERMISSIONDENIED')

    def test_rate_limit_that_never_clears_names_the_reason(self):
        answers = [x for _ in range(13) for x in (self.refusal('rateLimitExceeded'), FakeResponse(308))]
        drive, session = self.drive(answers)
        with self.assertRaises(RuntimeError) as caught:
            drive.upload(self.file, 'p', '조각.enc')
        self.assertEqual(str(caught.exception), 'DRIVE_UPLOAD_HTTP_403_rateLimitExceeded')
        self.assertEqual(len(self.slept), 12)


class Hotspot(Base):
    def setUp(self):
        super().setUp()
        os.environ['SYNK_복원_집'] = str(self.home)
        self.original = M.make_context
        self.hold = None

        def fake(home, public_key=None, big=True):
            self.ctx.hold = self.hold if big else None
            return self.ctx
        M.make_context = fake

    def tearDown(self):
        M.make_context = self.original
        os.environ.pop('SYNK_복원_집', None)
        super().tearDown()

    def test_wifi_names_read_both_encodings(self):
        drive = sys.modules['드라이브']

        class Out:
            def __init__(self, raw):
                self.stdout = raw
        if os.name == 'nt':
            sample = '    SSID                   : 유호의 S26 Ultra\r\n    BSSID                  : aa:bb\r\n'
            self.assertEqual(drive.wifi_names(lambda *a, **k: Out(sample.encode('utf-8'))), ['유호의 S26 Ultra'])
            self.assertEqual(drive.wifi_names(lambda *a, **k: Out(sample.encode('cp949'))), ['유호의 S26 Ultra'])
            self.assertTrue(drive.on_hotspot(lambda *a, **k: Out(sample.encode('utf-8'))))
            self.assertFalse(drive.on_hotspot(lambda *a, **k: Out(b'    SSID : Hollys_2Floor 5G\r\n')))

    def test_rate_waits_while_holding(self):
        import threading
        drive = sys.modules['드라이브']
        rate = drive.Rate(hold=lambda: True)
        rate.hold_poll = 0.01
        rate.holding = True
        done = threading.Event()
        worker = threading.Thread(target=lambda: (rate.take(1), done.set()), daemon=True)
        worker.start()
        self.assertFalse(done.wait(0.2))
        rate.holding = False
        self.assertTrue(done.wait(2))

    def test_big_run_pauses_on_hotspot(self):
        self.hold = lambda: True
        self.write('Documents/SYNK-보관함/a.md', '내용')
        self.assertEqual(M.main(['전부']), 0)
        body = json.loads((M.state_root(self.home) / '묶음.json').read_text(encoding='utf-8'))
        self.assertEqual(body['status'], 'paused')
        self.assertEqual(self.a.puts + self.b.puts, [])

    def test_workmethod_drive_skips_on_hotspot_without_failing(self):
        self.hold = lambda: True
        self.assertEqual(M.main(['작업방식', '--거울', str(self.base / '없는거울')]), 0)
        self.assertEqual(self.a.puts + self.b.puts, [])

    def test_keys_still_go_on_hotspot(self):
        self.hold = lambda: True
        for rel in ('SYNK_보안/a.txt', '.ssh/id', '.synk-drive-77yuhbs/.clasprc.json', '.synk-backup-key/비밀키_잠금.json'):
            self.write(rel, '{"값":1}' if rel.endswith('.json') else '값')  # 비어 있지 않은 .json은 언제나 구조를 본다(r3 GA5)
        shutil.copyfile(self.public, self.home / '.synk-backup-key' / '공개키.pem')
        self.assertEqual(M.main(['열쇠']), 0)
        self.assertTrue(any(n.startswith('열쇠-') for n in self.a.puts))

    def test_small_context_does_not_hold_uploads_on_hotspot(self):
        M.make_context = self.original
        drive_dir = self.home / '.synk-drive-77yuhbs'
        drive_dir.mkdir()
        (drive_dir / '.clasprc.json').write_text(json.dumps({'tokens': {'default': {'client_id': 'a', 'client_secret': 'b', 'refresh_token': 'c'}}}), encoding='utf-8')
        real = sys.modules['드라이브'].on_hotspot
        sys.modules['드라이브'].on_hotspot = lambda *a, **k: True
        try:
            small = M.make_context(self.home, big=False)
            big = M.make_context(self.home)
        finally:
            sys.modules['드라이브'].on_hotspot = real
        for ctx in (small, big):
            ctx.yuhbs.drive.rate.stop.set()
        self.assertIsNone(small.yuhbs.drive.rate.hold)
        self.assertFalse(small.yuhbs.drive.rate.holding)
        self.assertIsNone(small.hold)
        self.assertTrue(big.yuhbs.drive.rate.holding)
        self.assertIsNotNone(big.hold)


class Damage(Base):
    def make_part(self, name, entries):
        out = self.base / 'parts' / name
        out.parent.mkdir(exist_ok=True)
        rows = []
        for arc, data in entries:
            p = self.base / 'src' / arc.replace('/', '_')
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(data)
            rows.append((p, arc, len(data), 1))
        M.seal(rows, None, out, self.public)

    def test_damaged_newest_filled_by_older_part_is_not_counted(self):
        self.make_part('대화기록-20261101T000000Z-001.tar.zst.enc', [('a.jsonl', b'old')])
        original = M.READ_WHOLE_LIMIT
        M.READ_WHOLE_LIMIT = 1
        try:
            big = self.base / 'src' / 'b'
            big.parent.mkdir(exist_ok=True)
            big.write_bytes(b'xx')
            out = self.base / 'parts' / '대화기록-20261102T000000Z-001.tar.zst.enc'
            M.seal([(big, 'a.jsonl', 100000, 1)], None, out, self.public)  # 묶는 사이 줄어든 큰 파일
        finally:
            M.READ_WHOLE_LIMIT = original
        home2 = self.base / 'home2'
        home2.mkdir()
        result = self.restore(self.base / 'parts', home2)
        self.assertEqual(result['손상'], 0)
        self.assertEqual((home2 / 'a.jsonl').read_bytes(), b'old')

    def test_damaged_with_no_older_part_is_counted_and_named(self):
        original = M.READ_WHOLE_LIMIT
        M.READ_WHOLE_LIMIT = 1
        try:
            big = self.base / 'src' / 'b'
            big.parent.mkdir(exist_ok=True)
            big.write_bytes(b'xx')
            out = self.base / 'parts' / '대화기록-20261102T000000Z-001.tar.zst.enc'
            out.parent.mkdir(exist_ok=True)
            M.seal([(big, 'a.jsonl', 100000, 1)], None, out, self.public)
        finally:
            M.READ_WHOLE_LIMIT = original
        home2 = self.base / 'home2'
        home2.mkdir()
        result = self.restore(self.base / 'parts', home2, codes=(2,))
        self.assertEqual(result['손상'], 1)
        self.assertEqual(result['손상목록'], ['a.jsonl'])


class TwoDrives(Base):
    """두 드라이브는 서로 독립이라 한쪽에만 간 조각이 있을 수 있다 — 복원은 둘을 합쳐 본다(11-09)."""

    def part(self, drive, name, arc, text):
        source = self.base / 'src' / name
        source.parent.mkdir(exist_ok=True)
        source.write_text(text, encoding='utf-8')
        out = self.base / drive / '비공개문서' / name
        out.parent.mkdir(parents=True, exist_ok=True)
        M.seal([(source, arc, source.stat().st_size, 1_000_000_000_000)], None, out, self.public)
        return out

    def unpack(self, *folders, extra=()):
        home2 = self.base / 'home2'
        home2.mkdir(exist_ok=True)
        args = ['node', str(TOOL / '복원풀기.cjs'), '--집', str(home2), '--비밀키', str(self.keydir / '비밀키_잠금.json'),
                '--암호파일', str(self.passfile), '--임시', str(self.base / 'unpack'), '--json', *extra]
        for folder in folders:
            args += ['--폴더', str(self.base / folder / '비공개문서')]
        done = subprocess.run(args, capture_output=True, text=True, encoding='utf-8')
        return done, home2, json.loads(done.stdout.strip().splitlines()[-1])

    def test_newest_part_wins_across_drives_whichever_folder_comes_first(self):
        self.part('g', '비공개문서-20261101T000000Z-001-aaaaaa.tar.zst.enc', 'x.txt', '옛 판')
        self.part('받음', '비공개문서-20261102T000000Z-001-bbbbbb.tar.zst.enc', 'x.txt', '새 판')
        self.part('g', '비공개문서-20261103T000000Z-001-cccccc.tar.zst.enc', 'y.txt', 'unmet23에만 간 조각')
        done, home2, result = self.unpack('g', '받음')
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual((home2 / 'x.txt').read_text(encoding='utf-8'), '새 판')
        self.assertEqual((home2 / 'y.txt').read_text(encoding='utf-8'), 'unmet23에만 간 조각')
        self.assertEqual(result['묶음']['비공개문서']['조각'], 3)

    def test_same_part_in_both_drives_is_read_once(self):
        name = '비공개문서-20261101T000000Z-001-aaaaaa.tar.zst.enc'
        self.part('받음', name, 'x.txt', '내용')
        (self.base / 'g' / '비공개문서').mkdir(parents=True)
        shutil.copyfile(self.base / '받음' / '비공개문서' / name, self.base / 'g' / '비공개문서' / name)
        done, _, result = self.unpack('받음', 'g')
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual((result['조각'], result['풀림'], result['건너뜀']), (1, 1, 0))

    def test_failed_download_unpacks_nothing_so_a_rerun_still_gets_the_newest(self):
        self.part('g', '비공개문서-20261101T000000Z-001-aaaaaa.tar.zst.enc', 'x.txt', '옛 판')
        self.part('받는곳', '비공개문서-20261102T000000Z-001-bbbbbb.tar.zst.enc', 'x.txt', '새 판')
        # 가짜 집에는 77yuhbs 자격이 없어 받기가 실패한다
        done, home2, result = self.unpack('g', extra=('--받기', '비공개문서', '--받는곳', str(self.base / '받는곳')))
        self.assertEqual(done.returncode, 3, done.stderr)
        self.assertTrue(result['받기실패'])
        self.assertEqual(result['풀림'], 0)
        self.assertFalse((home2 / 'x.txt').exists())  # 옛 판이 자리를 차지하면 다음 회차의 새 판이 건너뛰어진다
        done, home2, _ = self.unpack('받는곳', 'g')  # 받기가 된 뒤의 회차
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual((home2 / 'x.txt').read_text(encoding='utf-8'), '새 판')

    def test_one_drive_only_unpacks_just_that_drive(self):
        self.part('g', '비공개문서-20261101T000000Z-001-aaaaaa.tar.zst.enc', 'x.txt', 'unmet23 판')
        done, home2, result = self.unpack('g')  # restore.ps1 -드라이브앱만은 --받기 없이 G:만 넘긴다
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertNotIn('받기실패', result)
        self.assertEqual((home2 / 'x.txt').read_text(encoding='utf-8'), 'unmet23 판')


class Order(Base):
    def test_ledger_bundle_goes_last_after_others_settled(self):
        self.assertEqual(M.DAILY[-1], '창고장부')
        os.environ['SYNK_복원_집'] = str(self.home)
        calls = []
        real = M.make_context, M.run_bundle, M.settle
        M.make_context = lambda *a, **k: self.ctx
        M.run_bundle = lambda ctx, bundle, beat=None: calls.append(bundle.name) or {'bundle': bundle.name, 'issues': []}
        M.settle = lambda *a, **k: calls.append('대조대기')
        try:
            self.assertEqual(M.main(['전부']), 0)
        finally:
            M.make_context, M.run_bundle, M.settle = real
            os.environ.pop('SYNK_복원_집', None)
        self.assertEqual(calls[-3:], ['대조대기', '창고장부', '대조대기'])

    def test_daily_run_starts_two_hours_after_the_pc_is_switched_on(self):
        root = M.state_root(self.home)
        stop, marker = self.base / 'upload.stop', root / M.OTHER_PC_MARKER
        self.ctx.stop_file = stop

        def status(name='묶음.json'):
            return json.loads((root / name).read_text(encoding='utf-8'))['status']

        def run(up, *argv, nap=0, code=0, meanwhile=lambda now: None):
            """켠 지 up초에 부른다. 묶음이 시작한 때(켠 뒤 초), 기다리는 동안 감시가 볼 상태, 끝난 뒤의 상태를 준다. meanwhile은 기다리는 사이 일어난 일이다."""
            clock, started, seen = [up], [], set()

            def sleep(seconds):
                seen.add(status())
                clock[0] += seconds + (nap if clock[0] == up else 0)
                meanwhile(clock[0])
            self.ctx.sleep = sleep
            with mock.patch.dict(os.environ, {'SYNK_복원_집': str(self.home)}), mock.patch.object(M, 'make_context', lambda *a, **k: self.ctx), \
                    mock.patch.object(M, 'run_bundle', lambda ctx, b, beat=None: started.append(clock[0]) or {'bundle': b.name, 'issues': []}), \
                    mock.patch.object(M, 'settle', lambda *a, **k: None), mock.patch.object(M, 'up_seconds', lambda: clock[0]):
                self.assertEqual(M.main(list(argv)), code)
            return (started or [None])[0], seen, status('열쇠.json' if argv[0] == '열쇠' else '묶음.json')

        self.assertEqual(run(480, '전부'), (7200, {'running'}, 'success'))              # 켜고 8분
        self.assertEqual(run(480, '전부', nap=3600), (7200, {'running'}, 'success'))    # 기다리다 한 시간 잠
        self.assertEqual(run(480, '전부', nap=9000), (9510, {'running'}, 'success'))    # 두 시간을 넘겨 잠
        self.assertEqual(run(7200, '전부'), (7200, set(), 'success'))
        self.assertEqual(run(480, '전부', '--지금'), (480, set(), 'success'))
        self.assertEqual(run(480, '열쇠'), (480, set(), 'success'))
        # 기다리는 사이 바뀐 것은 시작할 때 새로 본다: 잠깐 핫스팟이었다 돌아옴, 핫스팟인 채로 있음, 다른 PC가 먼저 올림
        self.assertEqual(run(480, '전부', meanwhile=lambda now: stop.write_text('{}') if now < 900 else stop.unlink(missing_ok=True)), (7200, {'running'}, 'success'))
        self.assertEqual(run(480, '전부', meanwhile=lambda now: stop.write_text('{}')), (None, {'running'}, 'paused'))
        stop.unlink()
        self.assertEqual(run(480, '전부', code=1, meanwhile=lambda now: marker.write_text('')), (None, {'running'}, 'running'))
        marker.unlink()

        after = []  # 기다리는 사이 손으로 돌린 회차의 결과는 숨소리가 덮지 않는다
        def by_hand(now):
            if now == 510:
                self.assertEqual(M.main(['전부', '--지금']), 0)
            after.append(status())
        run(480, '전부', meanwhile=by_hand)
        self.assertEqual((len(after), set(after)), (224, {'success'}))

    def export(self, body):
        """가짜 원본창고 도구를 두고 매일 회차를 돌린다. 창고장부가 나가는 순간 폴더에 있던 복원 목록의 글을 준다(없으면 None)."""
        vault = self.home / 'Documents' / 'SYNK_원본창고'
        vault.mkdir(parents=True, exist_ok=True)
        (vault / '창고.py').write_text('import json, sys, time\nfrom pathlib import Path\nout = Path(__file__).with_name("원본_복원목록.json")\n' + body, encoding='utf-8')
        seen = {}
        def run_bundle(ctx, bundle, beat=None):
            index = vault / '원본_복원목록.json'
            seen[bundle.name] = index.read_text(encoding='utf-8') if index.exists() else None
            return {'bundle': bundle.name, 'issues': []}
        with mock.patch.dict(os.environ, {'SYNK_복원_집': str(self.home)}), mock.patch.object(M, 'make_context', lambda *a, **k: self.ctx), \
                mock.patch.object(M, 'run_bundle', run_bundle), mock.patch.object(M, 'settle', lambda *a, **k: None):
            self.assertEqual(M.main(['전부']), 0)
        return seen

    def test_ledger_goes_out_with_a_restore_index_written_just_before(self):
        seen = self.export('out.write_text(json.dumps(sys.argv[1:], ensure_ascii=False), encoding="utf-8")\n')
        self.assertEqual(json.loads(seen.pop('창고장부')), ['복원목록', '600'])
        self.assertEqual(set(seen), set(M.DAILY[:-1]))
        self.assertEqual(set(seen.values()), {None})  # 앞 묶음이 다 나간 뒤 한 번만 쓴다

    def test_ledger_goes_out_even_when_the_restore_index_cannot_be_written(self):
        self.assertIn('창고장부', self.export('sys.exit(1)\n'))
        with mock.patch.object(M, 'INDEX_LIMIT', 1):  # 전송 잠금에 걸려 끝나지 않는 때
            began = time.monotonic()
            self.assertIn('창고장부', self.export('time.sleep(60)\n'))
            self.assertLess(time.monotonic() - began, 30)


class Drill(Base):
    """복원 시험 도구 — 받은 폴더로 실제로 풀어 원본과 대조한다."""

    def run_drill(self, folder, parts, home=None):
        return subprocess.run(['node', str(TOOL / '복원시험.cjs'), '--폴더', str(folder), '--묶음', '열쇠', '--받은곳', str(parts), '--집', str(home or self.home),
                               '--암호파일', str(self.passfile), '--비밀키', str(self.keydir / '비밀키_잠금.json')], capture_output=True, text=True, encoding='utf-8')

    def prepare(self):
        self.write('SYNK_보안/a.txt', '값')
        bundle = M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=2, roots=[M.Root(self.home / 'SYNK_보안')])
        M.run_bundle(self.ctx, bundle)

    def test_pass_and_plaintext_removed(self):
        self.prepare()
        folder = self.base / '시험'
        done = self.run_drill(folder, self.base / 'a')
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertFalse(folder.exists())
        body = json.loads((M.state_root(self.home) / '복원시험.json').read_text(encoding='utf-8'))
        self.assertTrue(body['성공'])
        self.assertEqual(body['대조']['같음'], 1)
        self.assertTrue(body['평문지움'])

    def test_remapped_onedrive_copy_is_compared_with_the_original(self):
        self.write('OneDrive/SYNK/시스템/글.md', '원본')
        bundle = M.Bundle('열쇠', 'whole', ('unmet23', '77yuhbs'), keep=2, roots=[M.Root(self.home / 'OneDrive')])
        M.run_bundle(self.ctx, bundle)
        done = self.run_drill(self.base / '시험', self.base / 'a')
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        body = json.loads((M.state_root(self.home) / '복원시험.json').read_text(encoding='utf-8'))
        self.assertEqual((body['대조']['같음'], body['대조']['없음']), (1, 0))
        self.assertEqual(body['장부누락']['열쇠']['없음'], 0)

    def test_ledger_check_finds_missing_file(self):
        self.prepare()
        ledger = M.Ledger(self.home, '열쇠')
        ledger.files['SYNK_보안/없는파일.txt'] = [1, 1, 0, 'p']
        M.write_json(ledger.state_file, ledger.files)
        done = self.run_drill(self.base / '시험', self.base / 'a')
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        body = json.loads((M.state_root(self.home) / '복원시험.json').read_text(encoding='utf-8'))
        self.assertEqual(body['장부누락']['열쇠']['없음'], 1)

    def test_refuses_folder_it_did_not_make(self):
        self.prepare()
        folder = self.base / '내문서'
        folder.mkdir()
        (folder / '소중한파일.txt').write_text('x', encoding='utf-8')
        done = self.run_drill(folder, self.base / 'a')
        self.assertNotEqual(done.returncode, 0)
        self.assertTrue((folder / '소중한파일.txt').exists())

    def test_corrupted_part_fails_but_keeps_going(self):
        self.prepare()
        part = next(p for p in (self.base / 'a' / '열쇠').iterdir() if p.name.endswith('.enc'))
        raw = bytearray(part.read_bytes())
        raw[-100] ^= 1
        part.write_bytes(bytes(raw))
        folder = self.base / '시험'
        done = self.run_drill(folder, self.base / 'a')
        self.assertNotEqual(done.returncode, 0)
        self.assertFalse(folder.exists())
        self.assertFalse(json.loads((M.state_root(self.home) / '복원시험.json').read_text(encoding='utf-8'))['성공'])


class DriveCred(Base):
    """전용 OAuth 토큰(drive-oauth.json)이 먼저고, 없을 때만 .clasprc.json. 전용 파일에 흠이 있으면 clasp로 넘어가지 않고 멈춘다(시험용 가짜 값)."""
    OAUTH = {'client_id': 'oid.apps.googleusercontent.com', 'client_secret': 'osecret', 'refresh_token': 'orefresh'}
    CLASP = {'client_id': 'cid', 'client_secret': 'csecret', 'refresh_token': 'crefresh'}

    def setUp(self):
        super().setUp()
        self.D = sys.modules['드라이브']

    def oauth(self, rel, body):
        return self.write(rel, body if isinstance(body, str) else json.dumps(body))

    def clasp(self, rel):
        return self.write(rel, json.dumps({'tokens': {'default': {**self.CLASP, 'access_token': 'x'}}}))

    def test_read_oauth_ok_and_broken(self):
        good = self.oauth('a/drive-oauth.json', {**self.OAUTH, 'email': 'backup@example.com'})
        self.assertEqual(self.D.read_oauth(good), self.OAUTH)
        bad = [{k: v for k, v in self.OAUTH.items() if k != 'refresh_token'}, {**self.OAUTH, 'client_secret': '   '},
               {**self.OAUTH, 'client_id': ''}, {**self.OAUTH, 'refresh_token': 123}, {**self.OAUTH, 'client_secret': None}, ['배열'], '{깨진 json']
        for i, body in enumerate(bad):
            with self.subTest(i=i):
                with self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID') as got:
                    self.D.read_oauth(self.oauth(f'b{i}/drive-oauth.json', body))
                self.assertEqual(str(got.exception), 'DRIVE_OAUTH_INVALID')

    def test_read_cred_prefers_oauth_then_falls_back(self):
        primary = self.home / 'p' / 'drive-oauth.json'
        fallback = self.clasp('p/.clasprc.json')
        self.assertEqual(self.D.read_cred(primary, fallback), self.CLASP)
        self.oauth('p/drive-oauth.json', self.OAUTH)
        self.assertEqual(self.D.read_cred(primary, fallback), self.OAUTH)
        self.assertEqual(self.D.read_clasp(fallback), self.CLASP)  # 옛 함수는 그대로다
        with self.assertRaises(FileNotFoundError):
            self.D.read_cred(self.home / '없음' / 'drive-oauth.json')
        with self.assertRaises(FileNotFoundError):
            self.D.read_cred(self.home / '없음' / 'drive-oauth.json', self.home / '없음' / '.clasprc.json')

    def test_broken_oauth_never_falls_back(self):
        fallback = self.clasp('p/.clasprc.json')
        for i, body in enumerate(['', '{깨짐', {**self.OAUTH, 'refresh_token': ''}]):
            primary = self.oauth(f'p{i}/drive-oauth.json', body)
            with self.subTest(i=i), self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID'):
                self.D.read_cred(primary, fallback)

    def test_unreadable_oauth_never_falls_back(self):
        # 3.14의 Path.exists()는 PermissionError를 False로 삼킨다. lstat이 권한 오류면 clasp로 넘어가지 않고 멈춘다(GA6)
        fallback = self.clasp('p/.clasprc.json')
        primary = self.oauth('p/drive-oauth.json', self.OAUTH)
        real = os.lstat
        for err in (PermissionError(13, '권한 없음'), NotADirectoryError(20, '폴더 아님')):
            def fake(path, *a, **k):
                if Path(path) == primary:
                    raise err
                return real(path, *a, **k)
            with self.subTest(err=type(err).__name__), mock.patch.object(self.D.os, 'lstat', fake):
                with self.assertRaises(ValueError) as got:
                    self.D.read_cred(primary, fallback)
                self.assertEqual(str(got.exception), 'DRIVE_OAUTH_INVALID')

    def test_broken_symlink_never_falls_back(self):
        fallback = self.clasp('p/.clasprc.json')
        link = self.home / 'p' / 'drive-oauth.json'
        try:
            os.symlink(self.home / '사라진곳' / 'drive-oauth.json', link)
        except (OSError, NotImplementedError) as e:
            self.skipTest(f'심볼릭 링크를 만들 수 없다: {e}')
        self.assertFalse(link.exists())
        with self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID'):
            self.D.read_cred(link, fallback)

    def context_creds(self):
        Drive = self.D.Drive
        real_check, real_hotspot = Drive.check_account, self.D.on_hotspot
        Drive.check_account = lambda drive: None
        self.D.on_hotspot = lambda *a, **k: False
        try:
            ctx = M.make_context(self.home, big=False)
            ctx.yuhbs.drive.rate.stop.set()
            unmet = ctx.unmet23.drive_factory()
            return ctx.yuhbs.drive.cred, unmet.cred if unmet else None
        finally:
            Drive.check_account, self.D.on_hotspot = real_check, real_hotspot

    def test_make_context_uses_oauth_first_and_clasp_otherwise(self):
        self.clasp('.synk-drive-77yuhbs/.clasprc.json')
        self.clasp('.clasprc.json')
        self.assertEqual(self.context_creds(), (self.CLASP, self.CLASP))
        other = {**self.OAUTH, 'refresh_token': 'unmet-refresh'}
        self.oauth('.synk-drive-77yuhbs/drive-oauth.json', self.OAUTH)
        self.oauth('.synk-drive-unmet23/drive-oauth.json', other)
        self.assertEqual(self.context_creds(), (self.OAUTH, other))

    def test_make_context_fails_closed_on_broken_oauth(self):
        self.clasp('.synk-drive-77yuhbs/.clasprc.json')
        self.clasp('.clasprc.json')
        self.oauth('.synk-drive-77yuhbs/drive-oauth.json', {**self.OAUTH, 'client_secret': ''})
        with self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID'):
            self.context_creds()
        # unmet23도 전용 파일이 깨지면 공용 자격으로 넘어가지 않는다.
        (self.home / '.synk-drive-77yuhbs' / 'drive-oauth.json').unlink()
        self.oauth('.synk-drive-unmet23/drive-oauth.json', '{깨짐')
        with self.assertRaisesRegex(ValueError, 'DRIVE_OAUTH_INVALID'):
            self.context_creds()

    def test_unmet_invalid_token_reaches_bundle_receipt_and_pending_zip(self):
        self.clasp('.synk-drive-77yuhbs/.clasprc.json')
        self.clasp('.clasprc.json')
        self.oauth('.synk-drive-unmet23/drive-oauth.json', '{broken')
        ctx = M.make_context(self.home, big=False)
        self.addCleanup(ctx.yuhbs.drive.rate.stop.set)
        ctx.unmet23.root = self.base / 'mounted' / M.REMOTE_ROOT
        ctx.unmet23.root.parent.mkdir()
        ctx.unmet23.has_room = lambda size: True
        ctx.yuhbs, ctx.public_key = self.b, self.public
        source = self.write('문서/a.txt')
        bundle = M.Bundle('비공개문서', 'incremental', ('unmet23', '77yuhbs'), roots=[M.Root(source.parent)])
        report = M.run_bundle(ctx, bundle)
        issue = 'unmet23:DRIVE_OAUTH_INVALID'
        self.assertEqual(report['issues'], [issue])
        self.assertEqual(len(self.b.puts), 1)
        self.assertTrue((ctx.unmet23.root / bundle.name / self.b.puts[0]).exists())
        receipt = M.Receipt(self.base / 'receipt.json')
        receipt.finish(report['issues'], {bundle.name: report})
        self.assertEqual(receipt.body['issues'], [{'code': 'DRIVE_OAUTH_INVALID'}])
        self.assertEqual(receipt.body['status'], 'partial_failure')
        state = {'unmet23Pending': {'md5': 'fake', 'size': 1, 'at': M.stamp(), 'head': 'test'}}
        zip_report = {'issues': []}
        M.confirm_zip(ctx, state, zip_report)
        self.assertEqual(zip_report['issues'], [issue])
        self.assertIn('unmet23Pending', state)

    def drive_roots(self):
        return [r for r in M.define_bundles(self.home)['열쇠'].roots
                if Path(r.path).relative_to(self.home).as_posix().startswith('.synk-drive-')]

    def test_key_bundle_takes_dedicated_oauth_files(self):
        wanted = ['.synk-drive-77yuhbs/.clasprc.json', '.synk-drive-77yuhbs/client.json', '.synk-drive-77yuhbs/drive-oauth.json',
                  '.synk-drive-unmet23/drive-oauth.json']
        for rel in wanted:
            self.write(rel, '{}')
        roots = self.drive_roots()
        self.assertEqual([Path(r.path).name for r in roots], ['.synk-drive-77yuhbs', '.synk-drive-unmet23'])
        self.assertFalse(next(r for r in roots if Path(r.path).name == '.synk-drive-unmet23').required)
        problems = []
        picked = sorted(r[1] for r in M.select(M.Bundle('열쇠', 'whole', ('77yuhbs',), roots=roots), self.home, problems))
        self.assertEqual(picked, sorted(wanted))
        self.assertEqual(problems, [])
        self.assertIn('**/drive-oauth.json', M.SECRET_LIKE_GLOBS)

    def test_key_bundle_ok_without_unmet23_folder(self):
        self.write('.synk-drive-77yuhbs/drive-oauth.json', '{}')
        problems = []
        picked = [r[1] for r in M.select(M.Bundle('열쇠', 'whole', ('77yuhbs',), roots=self.drive_roots()), self.home, problems)]
        self.assertEqual(picked, ['.synk-drive-77yuhbs/drive-oauth.json'])
        self.assertEqual(problems, [])

    def test_yuhbs_refresh_credentials_with_real_drive(self):
        # 가짜 Mock이 아니라 실제 드라이브.Drive로 cred · email · rate 속성 계약을 본다 — CA3
        Drive = M.드라이브.Drive
        cred1 = dict(self.OAUTH)
        cred2 = {**self.OAUTH, 'refresh_token': 'orefresh-2'}
        rate = object()
        current = [cred1]
        first = Drive(cred1, '77yuhbs@gmail.com', rate=rate)
        yuhbs = M.Yuhbs(first, read_credentials=lambda: current[0])
        yuhbs.checked = True
        yuhbs.refresh_credentials()
        self.assertIs(yuhbs.drive, first)  # 같은 자격이면 그대로 둔다
        self.assertTrue(yuhbs.checked)
        current[0] = cred2
        yuhbs.refresh_credentials()
        second = yuhbs.drive
        self.assertIsNot(second, first)
        self.assertIsInstance(second, Drive)
        self.assertEqual(second.cred, cred2)
        self.assertEqual(second.email, '77yuhbs@gmail.com')
        self.assertIs(second.rate, rate)
        self.assertFalse(yuhbs.checked)
        yuhbs.checked = True
        yuhbs.refresh_credentials()  # 같은 cred2로 다시 불러도 바꾸지 않는다
        self.assertIs(yuhbs.drive, second)
        self.assertTrue(yuhbs.checked)


if __name__ == '__main__':
    unittest.main(verbosity=1)
