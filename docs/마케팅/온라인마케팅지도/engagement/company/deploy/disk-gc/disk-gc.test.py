"""disk-gc.py 시험(README 「시험」).
건너뛰는 시험: Windows는 고리, 줄바꿈 이름, 권한, renameat2(맞바꾸기와 별칭 포함), /proc가 드는 시험을 모두 건너뛰고, 리눅스 root는 root 아닌 사용자
전용 하나를, 리눅스 일반 사용자는 root 전용 둘을 건너뛴다. 그래서 설치 전에는 서버에서 root와 일반 사용자로 한 번씩 돌린다."""
import errno
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('disk_gc', os.path.join(HERE, 'disk-gc.py'))
gcmod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gcmod)
POSIX = os.name == 'posix'
LINUX = sys.platform.startswith('linux')
ROOT = POSIX and os.geteuid() == 0
Stop = gcmod.Stop


def later_zombie(d, pid, after=0.1):
    def flip():
        tmp = os.path.join(d, 'stat.tmp')
        with open(tmp, 'w') as f:
            f.write('%s (x) Z 1 1 0\n' % pid)
        os.replace(tmp, os.path.join(d, 'stat'))
    timer = threading.Timer(after, flip)
    timer.daemon = True
    timer.start()


def hexname(i):
    return '%012x' % (0xa00000000000 + i)


class Tree:
    def __init__(self, n=26, files=3):
        self.tmp = tempfile.mkdtemp(prefix='synk-disk-gc-test-')
        if POSIX:
            os.chmod(self.tmp, 0o755)
        self.base = os.path.join(self.tmp, 'synk')
        self.R = os.path.join(self.base, 'releases')
        os.makedirs(self.R)
        if POSIX:
            os.chmod(self.base, 0o755)
            os.chmod(self.R, 0o755)
        self.etc = os.path.join(self.tmp, 'etc')
        os.makedirs(self.etc)
        self.state = os.path.join(self.tmp, 'state')
        self.node = os.path.join(self.tmp, 'node.json')
        self.t0 = time.time() - 86400 * 30
        self.names = []
        for i in range(n):
            name = hexname(i)
            d = os.path.join(self.R, name)
            os.makedirs(os.path.join(d, 'sub'))
            for j in range(files):
                with open(os.path.join(d, 'sub', 'f%d.txt' % j), 'w') as f:
                    f.write(name + str(j))
            with open(os.path.join(d, 'release-manifest.json'), 'w') as f:
                f.write('{}')
            self.touch(name, i)
            self.names.append(name)
        self.set_current(self.names[-1])

    def touch(self, name, i):
        d = os.path.join(self.R, name)
        t = self.t0 + i * 3600
        os.utime(os.path.join(d, 'sub'), (t, t))
        os.utime(d, (t, t))

    def set_current(self, name, node_root=None):
        self.cur = name
        with open(self.node, 'w') as f:
            json.dump({'releaseRoot': node_root or os.path.join(self.R, name)}, f)
        link = os.path.join(self.base, 'current')
        try:
            if os.path.lexists(link):
                os.unlink(link)
            os.symlink(os.path.join(self.R, name), link)
            self.symlink = True
        except (OSError, NotImplementedError):
            self.symlink = False

    def gc(self, keep=20, dry=False, wait=0, **patch):
        argv = ['--keep', str(keep), '--base', self.base, '--node-json', self.node, '--state-dir', self.state,
                '--config-dirs', self.etc, '--wait-minutes', str(wait), '--lock', '']
        g = gcmod.GC(gcmod.parse(argv + (['--dry-run'] if dry else [])))
        g.poll = 0
        g.units_busy = lambda: None
        g.lock_busy = lambda: None
        g.docker_refs = lambda add: None
        g.mount_refs = lambda add: None
        g.proc_refs = lambda add: None
        if not self.symlink:
            g.current_name = lambda: self.cur
        for k, v in patch.items():
            setattr(g, k, v)
        return g

    def stage(self, i, state, pid=999):
        """지난 실행이 남긴 숨은 폴더와 원장 줄을 만든다."""
        name = self.names[i]
        staged = os.path.join(self.R, '%s%s-%d' % (gcmod.GC_PREFIX, name, pid))
        os.rename(os.path.join(self.R, name), staged)
        self.gc().ledger_set(staged, state, name)
        return staged

    def moved(self):
        """지금 숨은 이름으로 옮겨 둔 폴더가 있는가(되돌리며 남긴 별칭 고리는 빼고)."""
        return any(n.startswith(gcmod.GC_PREFIX) and not os.path.islink(os.path.join(self.R, n)) for n in os.listdir(self.R))

    def left(self):
        return sorted(n for n in os.listdir(self.R) if gcmod.HEX12.fullmatch(n))

    def hidden(self):
        """숨은 이름의 진짜 폴더와 파일(별칭 고리는 aliases)."""
        return sorted(n for n in os.listdir(self.R) if n.startswith('.') and not os.path.islink(os.path.join(self.R, n)))

    def aliases(self):
        return sorted(n for n in os.listdir(self.R) if n.startswith(gcmod.GC_PREFIX) and os.path.islink(os.path.join(self.R, n)))

    def cleanup(self):
        for d, ds, fs in os.walk(self.tmp):
            for n in ds + fs:
                p = os.path.join(d, n)
                try:
                    if not os.path.islink(p):
                        os.chmod(p, 0o755 if os.path.isdir(p) else 0o644)
                except OSError:
                    pass
        shutil.rmtree(self.tmp, ignore_errors=True)


class FakeRun:
    def __init__(self, ps='', inspect='', units=''):
        self.ps, self.inspect, self.units = ps, inspect, units

    def __call__(self, cmd, timeout):
        if cmd[0] == 'systemctl':
            return self.units
        if 'ps' in cmd:
            return self.ps
        if 'inspect' in cmd:
            return self.inspect
        return None


class DiskGcTest(unittest.TestCase):
    def setUp(self):
        # 바꿔 끼울 함수는 시험 폴더를 만들기 전에 붙들어 둔다(옛 대본과 견줄 때 없는 함수가 있어도 폴더가 새지 않게).
        self.real = {k: getattr(gcmod, k, None) for k in ('run', 'rename_noreplace', 'put_back', 'renameat2')}
        if POSIX:  # CI 리눅스는 root가 아니라 시험 폴더의 주인이 자기 uid다
            gcmod.OWNER_UID = os.geteuid()
        self.t = Tree()

    def tearDown(self):
        for k, v in self.real.items():
            if v is not None:
                setattr(gcmod, k, v)
        gcmod.OWNER_UID = 0
        self.t.cleanup()

    def assertAliases(self, g, t, *names):
        """되돌린 판마다 숨은 이름 자리에 그 판을 가리키는 별칭 고리와 alias 원장 줄이 남는다(리눅스).
        리눅스 밖(시험)에서는 고리 없이 되돌리므로 원장이 빈다."""
        rows = g.ledger_read()
        if LINUX:
            self.assertEqual(sorted(r[1] for r in rows if r[0] == 'alias'), sorted(names))
            self.assertEqual([r for r in rows if r[0] != 'alias'], [])
            self.assertEqual(len(t.aliases()), len(names))
            for r in rows:
                self.assertEqual(os.readlink(r[2]), r[1])
                self.assertTrue(os.path.isfile(os.path.join(r[2], 'sub', 'f0.txt')))  # 숨은 경로로도 판 파일이 열린다
        else:
            self.assertEqual(rows, [])
            self.assertEqual(t.aliases(), [])

    @unittest.skipUnless(POSIX and not ROOT, 'non-root POSIX')
    def test_releases_not_owned_by_root_stop_on_the_server(self):
        gcmod.OWNER_UID = 0
        g = self.t.gc()
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('UNSAFE_DIR', str(cm.exception))
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_keeps_newest_twenty_and_deletes_oldest_first(self):
        g = self.t.gc()
        self.assertEqual(g.run(), 0)
        self.assertEqual(g.rep['status'], 'complete')
        self.assertEqual(self.t.left(), sorted(self.t.names[-20:]))
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        self.assertEqual(g.ledger_read(), [])
        self.assertEqual(self.t.hidden(), [])
        g2 = self.t.gc()
        g2.run()
        self.assertEqual(g2.rep['deleted'], [])

    def test_dry_run_changes_nothing(self):
        staged = self.t.stage(0, 'checking')
        g = self.t.gc(dry=True)
        self.assertEqual(g.run(), 0)
        self.assertEqual(g.rep['status'], 'dry-run')
        self.assertEqual([n for n, _ in g.rep['wouldDelete']], self.t.names[1:6])
        self.assertEqual(self.t.left(), sorted(self.t.names[1:]))
        self.assertTrue(os.path.isdir(staged))
        self.assertEqual(len(g.ledger_read()), 1)

    def test_other_entries_are_not_counted_or_touched(self):
        R = self.t.R
        os.makedirs(os.path.join(R, '.hidden'))
        os.makedirs(os.path.join(R, 'not-a-release'))
        os.makedirs(os.path.join(R, 'ABCDEF012345'))
        with open(os.path.join(R, 'b00000000001'), 'w') as f:
            f.write('x')
        extra = ['.hidden', 'not-a-release', 'ABCDEF012345', 'b00000000001']
        if self.t.symlink:
            os.symlink(os.path.join(R, self.t.names[0]), os.path.join(R, 'c00000000001'))
            extra.append('c00000000001')
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        for n in extra:
            self.assertTrue(os.path.lexists(os.path.join(R, n)), n)

    @unittest.skipUnless(POSIX, 'newline in a file name')
    def test_name_with_trailing_newline_is_not_a_release(self):
        odd = os.path.join(self.t.R, 'b00000000000\n')
        os.makedirs(odd)
        t = time.time() - 60
        os.utime(odd, (t, t))  # 가장 새 폴더라도 판으로 세지 않는다
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        self.assertTrue(os.path.isdir(odd))

    def test_config_reference_keeps_release(self):
        with open(os.path.join(self.t.etc, 'unit.conf'), 'w') as f:
            f.write('ExecStart=/x /opt/synk/releases/' + self.t.names[2] + '/y\n')
        g = self.t.gc()
        g.run()
        self.assertIn(self.t.names[2], self.t.left())
        self.assertNotIn(self.t.names[2], g.rep['deleted'])
        self.assertTrue(any('config' in w for w in g.rep['skipped'][self.t.names[2]]))
        self.assertEqual(len(g.rep['deleted']), 5)

    def test_big_config_file_is_read_to_the_end(self):
        # 4MiB를 넘는 파일 끝, 1MiB 조각 경계에 걸친 이름도 찾는다.
        with open(os.path.join(self.t.etc, 'big.conf'), 'w') as f:
            f.write('x' * ((5 << 20) - 6) + self.t.names[2] + '\n')
        g = self.t.gc()
        g.run()
        self.assertIn(self.t.names[2], self.t.left())
        self.assertEqual(len(g.rep['deleted']), 5)

    def test_single_file_entry_in_config_dirs(self):
        crontab = os.path.join(self.t.tmp, 'crontab')
        with open(crontab, 'w') as f:
            f.write('0 4 * * * root /opt/synk/releases/%s/x\n' % self.t.names[1])
        g = self.t.gc(config_dirs=[self.t.etc, crontab])
        g.run()
        self.assertIn(self.t.names[1], self.t.left())

    def test_container_mount_keeps_release(self):
        gcmod.run = FakeRun(ps='id1\nid2\n', inspect='%s/%s/docs/Caddyfile\n/srv/synk/backups\n\n' % (self.t.R, self.t.names[1]))
        g = self.t.gc()
        del g.docker_refs
        g.run()
        self.assertIn(self.t.names[1], self.t.left())
        self.assertEqual(g.rep['skipped'][self.t.names[1]], ['container'])

    def test_container_mounting_releases_or_ancestor_stops(self):
        # 서버 경로는 /로 나뉜다. Windows 시험에서는 판 폴더 자신만 본다.
        for src in ((self.t.R, self.t.base, '/') if POSIX else (self.t.R,)):
            gcmod.run = FakeRun(ps='id1\n', inspect=src + '\n')
            g = self.t.gc()
            del g.docker_refs
            with self.assertRaises(Stop):
                g.run()
            self.assertEqual(self.t.left(), sorted(self.t.names))

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_container_mounting_a_link_stops(self):
        gcmod.run = FakeRun(ps='id1\n', inspect=os.path.join(self.t.base, 'current', 'Caddyfile') + '\n')
        g = self.t.gc()
        del g.docker_refs
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('CONTAINER_MOUNTS_A_LINK', str(cm.exception))
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_docker_unreadable_stops(self):
        gcmod.run = FakeRun(ps=None)
        g = self.t.gc()
        del g.docker_refs
        with self.assertRaises(Stop):
            g.run()
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_current_outside_newest_stops(self):
        self.t.set_current(self.t.names[3])
        g = self.t.gc()
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('CURRENT_NOT_AMONG_NEWEST', str(cm.exception))
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_current_rolled_back_mid_run_stops_before_the_next_delete(self):
        calls = {'n': 0}

        def units():
            calls['n'] += 1
            if self.t.moved() and calls['n'] < 100:  # 첫 후보를 옮긴 직후 지금 판이 가장 오래된 남은 판으로 돌아간다
                calls['n'] = 100
                self.t.set_current(self.t.names[1])
        g = self.t.gc(units_busy=units)
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('CURRENT_NOT_AMONG_NEWEST', str(cm.exception))
        self.assertEqual(g.rep['deleted'], [])
        self.assertEqual(self.t.left(), sorted(self.t.names))
        self.assertEqual(self.t.hidden(), [])

    def test_node_json_not_on_current_stops(self):
        self.t.set_current(self.t.names[-1], node_root=os.path.join(self.t.R, self.t.names[-2]))
        g = self.t.gc()
        with self.assertRaises(Stop):
            g.run()
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_keep_too_small_stops(self):
        g = self.t.gc(keep=4)
        with self.assertRaises(Stop):
            g.run()
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_future_mtime_stops(self):
        d = os.path.join(self.t.R, self.t.names[0])
        t = time.time() + 86400
        os.utime(d, (t, t))
        g = self.t.gc()
        with self.assertRaises(Stop):
            g.run()
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_busy_unit_skips_everything(self):
        g = self.t.gc(units_busy=lambda: 'unit synk-company-backup.service')
        self.assertEqual(g.run(), 0)
        self.assertEqual(g.rep['status'], 'skipped-busy')
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_unreadable_units_or_locks_stop_at_the_deadline(self):
        # 끝내 읽지 못한 것은 바쁨으로 넘기지 않고 멈춘다(종료 코드 1로 드러나게).
        for patch in ({'units_busy': lambda: 'UNITS_UNREADABLE'}, {'lock_busy': lambda: 'LOCKS_UNREADABLE'}):
            g = self.t.gc(**patch)
            with self.assertRaises(Stop) as cm:
                g.run()
            self.assertIn('_UNREADABLE', str(cm.exception))
            self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_unreadable_that_clears_while_waiting_goes_on(self):
        seq = ['UNITS_UNREADABLE']
        g = self.t.gc(wait=1, units_busy=lambda: seq.pop() if seq else None)
        self.assertEqual(g.run(), 0)
        self.assertEqual(g.rep['status'], 'complete')
        self.assertEqual(g.rep['deleted'], self.t.names[:6])

    def test_staging_temp_dir_counts_as_busy(self):
        os.makedirs(os.path.join(self.t.R, '.0123456789ab-light-' + 'f' * 32))
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['status'], 'skipped-busy')
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_units_busy_reads_systemctl(self):
        g = self.t.gc()
        del g.units_busy
        gcmod.run = FakeRun(units='synk-company-backup-watch.service loaded active exited x\nsynk-company-health.service loaded activating start x\n')
        self.assertIsNone(g.units_busy())
        gcmod.run = FakeRun(units='synk-company-backup.service loaded activating start-pre x\n')
        self.assertEqual(g.units_busy(), 'unit synk-company-backup.service')
        gcmod.run = FakeRun(units='synk-light-swap-abc.service loaded active running x\n')
        self.assertEqual(g.units_busy(), 'unit synk-light-swap-abc.service')
        gcmod.run = FakeRun(units='synk-company-disk-gc.service loaded activating start x\n')
        self.assertIsNone(g.units_busy())
        gcmod.run = FakeRun(units=None)
        self.assertEqual(g.units_busy(), 'UNITS_UNREADABLE')

    def test_in_use_right_after_rename_is_restored(self):
        first = self.t.names[0]

        def docker(add):
            if self.t.moved():
                add(first, 'container')
        g = self.t.gc(docker_refs=docker)
        g.run()
        self.assertIn(first, self.t.left())
        self.assertEqual(g.rep['skipped'][first], ['in use container', 'restored'])
        self.assertEqual(g.rep['deleted'], self.t.names[1:6])
        self.assertAliases(g, self.t, first)
        self.assertEqual(self.t.hidden(), [])

    def test_staged_name_in_use_right_after_rename_is_restored_and_retried_next_run(self):
        # 옮긴 자리를 이미 붙든 프로세스가 있어도 원래 이름으로 되돌려, 그 프로세스가 원래 경로로 다시 찾을 수 있게 한다.
        first = self.t.names[0]
        staged_name = '%s%s-%d' % (gcmod.GC_PREFIX, first, os.getpid())

        def docker(add):
            if self.t.moved():
                add(staged_name, 'process 1')
        g = self.t.gc(docker_refs=docker)
        g.run()
        self.assertEqual(g.rep['skipped'][first], ['in use process 1', 'restored'])
        self.assertAliases(g, self.t, first)
        self.assertEqual(self.t.hidden(), [])
        self.assertIn(first, self.t.left())
        g2 = self.t.gc()  # 같은 pid라 첫 숨은 이름은 별칭이 차지했다: 뒤에 번호를 붙인 자리로 옮긴다
        g2.run()
        self.assertEqual(g2.rep['deleted'], [first])
        self.assertEqual(self.t.left(), sorted(self.t.names[-20:]))
        self.assertEqual(self.t.aliases(), [])  # 지운 판을 가리키던 별칭도 치웠다
        self.assertEqual(g2.ledger_read(), [])

    def test_candidate_that_becomes_newest_right_after_rename_is_restored(self):
        # 21개 가운데 가장 오래된 하나만 후보다. 옮긴 직후 더 새 판 하나가 사라지면 그 후보가 최신 20개 안으로 들어온다.
        t = self.t
        for n in t.names[:5]:
            shutil.rmtree(os.path.join(t.R, n))
        names = t.names[5:]
        gone = names[3]

        def units():
            if t.moved() and os.path.isdir(os.path.join(t.R, gone)):
                shutil.rmtree(os.path.join(t.R, gone))
        g = t.gc(units_busy=units)
        g.run()
        self.assertEqual(g.rep['skipped'][names[0]], ['now among newest', 'restored'])
        self.assertEqual(g.rep['deleted'], [])
        self.assertEqual(t.left(), sorted(n for n in names if n != gone))
        self.assertEqual(t.hidden(), [])
        self.assertAliases(g, t, names[0])

    def test_hidden_path_named_in_config_restores_and_keeps_the_release(self):
        # 숨은 경로를 글로 적은 설정이 옮긴 직후 생기면 되돌린다. 숨은 자리에는 별칭 고리가 남아 그 글의 경로도 그대로 열린다(리눅스).
        # 그 글은 원래 판 이름을 품으므로 판은 원래 이름으로 지켜지고 지워지지 않는다. 바쁨이나 순위 바뀜과 겹쳐도 같다.
        def scenario(t, extra):
            first = t.names[0]
            staged_name = '%s%s-%d' % (gcmod.GC_PREFIX, first, os.getpid())
            conf = os.path.join(t.etc, 'report.conf')

            def units():
                if t.moved() and not os.path.exists(conf):
                    with open(conf, 'w') as f:
                        f.write('/opt/synk/releases/%s/report.conf\n' % staged_name)
                    return extra(t)
                return None
            g = t.gc(units_busy=units)
            g.run()
            self.assertEqual(g.rep['skipped'][first][1], 'restored')
            self.assertNotIn(first, g.rep['deleted'])
            self.assertIn(first, t.left())
            self.assertEqual(t.hidden(), [])
            self.assertAliases(g, t, first)
            if LINUX:  # 설정에 적힌 숨은 경로가 그대로 판 파일을 연다
                self.assertTrue(os.path.isfile(os.path.join(t.R, staged_name, 'sub', 'f0.txt')))
            if len(t.left()) > 20:  # 아직 후보면 다음 실행도 그 설정 글 때문에 남긴다
                g2 = t.gc()
                g2.run()
                why2 = g2.rep['skipped'][first]  # Windows에서는 설정 폴더 목록을 쌍점으로 나눠 드라이브 글자가 떨어진다
                self.assertTrue(len(why2) == 1 and why2[0].startswith('config ') and why2[0].endswith('report.conf'), why2)
                self.assertIn(first, t.left())
                self.assertAliases(g2, t, first)  # 판이 남는 동안 별칭도 남는다
            return g.rep['skipped'][first][0]

        def vanish(t):
            shutil.rmtree(os.path.join(t.R, t.names[10]))  # 더 새 판 하나가 사라져 후보가 최신 20개 안으로 들어온다
            return None
        cases = ((26, lambda t: None, 'in use config '), (26, lambda t: 'unit synk-light-swap-x.service', 'busy unit '),
                 (21, vanish, 'now among newest'))
        for n, extra, why in cases:
            t = Tree(n=n)
            try:
                self.assertTrue(scenario(t, extra).startswith(why), why)
            finally:
                t.cleanup()

    def test_checking_leftover_is_restored_first_even_when_detection_fails_or_busy(self):
        first = self.t.names[0]
        self.t.stage(0, 'checking')

        def docker_down(add):
            raise Stop('DOCKER_PS_UNREADABLE')
        g = self.t.gc(docker_refs=docker_down)
        with self.assertRaises(Stop):
            g.run()
        self.assertEqual(g.rep['leftovers'], [{'name': first, 'state': 'checking', 'result': 'restored'}])
        self.assertEqual(self.t.left(), sorted(self.t.names))
        self.assertEqual(self.t.hidden(), [])
        self.assertAliases(g, self.t, first)
        self.t.stage(0, 'checking', 998)  # 999 자리는 첫 되돌리기의 별칭이 차지했다
        g2 = self.t.gc(units_busy=lambda: 'unit synk-company-backup.service')
        self.assertEqual(g2.run(), 0)
        self.assertEqual(g2.rep['status'], 'skipped-busy')
        self.assertEqual(g2.rep['leftovers'], [{'name': first, 'state': 'checking', 'result': 'restored'}])
        self.assertEqual(self.t.left(), sorted(self.t.names))
        self.assertEqual(self.t.hidden(), [])
        self.assertAliases(g2, self.t, first, first)

    def test_restore_failure_other_than_a_taken_slot_stops(self):
        staged = self.t.stage(0, 'checking')

        def fail(src, dst):
            raise OSError(errno.EIO, 'I/O error', dst)
        gcmod.put_back = fail
        g = self.t.gc()
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('RESTORE_FAILED', str(cm.exception))
        self.assertTrue(os.path.isdir(staged))
        self.assertEqual([r[0] for r in g.ledger_read()], ['checking'])
        self.assertEqual(g.rep['deleted'], [])

    def keep_by_config(self, name):
        with open(os.path.join(self.t.etc, 'keep.conf'), 'w') as f:
            f.write(name)  # 되돌린 뒤 후보 차례에서 지우지 않게

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_exchange_failure_restores_without_an_alias(self):
        # 되돌리기가 별칭보다 먼저다: 맞바꾸지 못하면 자리 고리를 치우고 별칭 없이 되돌린다(그때만 숨은 경로가 끊긴다).
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        self.keep_by_config(first)
        real = gcmod.renameat2

        def fail(src, dst, flags):
            if flags == gcmod.RENAME_EXCHANGE:
                raise OSError(errno.EINVAL, 'Invalid argument', dst)
            return real(src, dst, flags)
        gcmod.renameat2 = fail
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['status'], 'complete')
        self.assertEqual(g.rep['leftovers'][0], {'name': first, 'state': 'checking', 'result': 'restored'})
        dst = os.path.join(self.t.R, first)
        self.assertTrue(os.path.isdir(dst) and not os.path.islink(dst))
        self.assertFalse(os.path.lexists(staged))
        self.assertEqual(self.t.aliases(), [])
        self.assertEqual(g.ledger_read(), [])
        self.assertEqual(g.rep['deleted'], self.t.names[1:6])

    @unittest.skipUnless(LINUX, 'symlinks')
    def test_slot_link_that_cannot_be_placed_restores_without_an_alias(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        self.keep_by_config(first)
        real_symlink = os.symlink

        def full(src, dst, *a, **k):
            if os.path.dirname(dst) == self.t.R:
                raise OSError(errno.ENOSPC, 'No space left on device', dst)
            return real_symlink(src, dst, *a, **k)
        os.symlink = full
        try:
            g = self.t.gc()
            g.run()
        finally:
            os.symlink = real_symlink
        self.assertEqual(g.rep['leftovers'][0], {'name': first, 'state': 'checking', 'result': 'restored'})
        dst = os.path.join(self.t.R, first)
        self.assertTrue(os.path.isdir(dst) and not os.path.islink(dst))
        self.assertFalse(os.path.lexists(staged))
        self.assertEqual(g.ledger_read(), [])

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_restore_that_fails_both_ways_takes_back_the_slot_link_and_stops(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')

        def fail(src, dst, flags):
            raise OSError(errno.EIO, 'I/O error', dst)
        gcmod.renameat2 = fail
        g = self.t.gc()
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('RESTORE_FAILED', str(cm.exception))
        self.assertFalse(os.path.lexists(os.path.join(self.t.R, first)))  # 놓았던 자리 고리를 치웠다
        self.assertTrue(os.path.isdir(staged) and not os.path.islink(staged))
        self.assertEqual([r[0] for r in g.ledger_read()], ['checking'])

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_put_back_swaps_in_one_step_and_leaves_an_alias(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        dst = os.path.join(self.t.R, first)
        self.assertTrue(gcmod.put_back(staged, dst))
        self.assertTrue(os.path.isdir(dst) and not os.path.islink(dst))
        self.assertEqual(os.readlink(staged), first)
        with open(os.path.join(staged, 'sub', 'f0.txt')) as f:
            self.assertEqual(f.read(), first + '0')
        other = os.path.join(self.t.tmp, 'x')
        os.makedirs(other)
        with self.assertRaises(FileExistsError):  # 원래 자리에 진짜 폴더가 있으면 맞바꾸지 않는다
            gcmod.put_back(other, dst)
        self.assertTrue(os.path.isdir(other) and os.path.isdir(dst) and not os.path.islink(dst))

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_slot_link_left_before_the_exchange_is_reused(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        os.symlink(first, os.path.join(self.t.R, first))  # 자리 고리를 놓은 뒤 맞바꾸기 전에 끊겼다
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['leftovers'][0], {'name': first, 'state': 'checking', 'result': 'restored'})
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        self.assertFalse(os.path.lexists(staged))
        self.assertEqual(self.t.aliases(), [])
        self.assertEqual(g.ledger_read(), [])

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_checking_line_whose_place_is_already_an_alias_is_read_as_one(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        gcmod.put_back(staged, os.path.join(self.t.R, first))  # 맞바꾼 뒤 원장을 고치기 전에 끊겼다
        g = self.t.gc(dry=True)
        g.run()
        self.assertEqual(g.rep['ledger'], [['checking', first, staged]])  # 미리 보기는 원장도 고치지 않는다
        g = self.t.gc()
        g.run()
        self.assertNotIn({'dropped': 1}, g.rep['leftovers'])
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        self.assertFalse(os.path.lexists(staged))
        self.assertEqual(g.ledger_read(), [])

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_alias_whose_release_vanished_is_removed_and_foreign_links_are_left(self):
        first, second = self.t.names[0], self.t.names[1]
        staged = self.t.stage(0, 'checking')
        gcmod.put_back(staged, os.path.join(self.t.R, first))
        g = self.t.gc()
        g.ledger_set(staged, 'alias', first)
        shutil.rmtree(os.path.join(self.t.R, first))  # 다른 까닭으로 판이 사라졌다
        foreign = os.path.join(self.t.R, '%s%s-7' % (gcmod.GC_PREFIX, second))
        os.symlink('elsewhere', foreign)  # 원장에는 그 판의 별칭으로 적혔지만 다른 곳을 가리키는 고리
        with open(g.ledger, 'a', encoding='utf-8') as f:
            f.write('alias\t%s\t%s\n' % (second, foreign))
        g.run()
        self.assertEqual(g.rep['aliasesRemoved'], [first])
        self.assertIn({'dropped': 1}, g.rep['leftovers'])
        self.assertFalse(os.path.lexists(staged))
        self.assertEqual(os.readlink(foreign), 'elsewhere')
        self.assertEqual(g.ledger_read(), [])

    def test_config_reference_that_appears_right_after_rename_restores(self):
        first = self.t.names[0]

        def units():
            if self.t.moved():
                with open(os.path.join(self.t.etc, 'late.conf'), 'w') as f:
                    f.write('/opt/synk/releases/' + first)
        g = self.t.gc(units_busy=units)
        g.run()
        self.assertIn(first, self.t.left())
        self.assertEqual(g.rep['skipped'][first][1], 'restored')
        self.assertAliases(g, self.t, first)

    def test_any_error_right_after_rename_restores_then_stops(self):
        first = self.t.names[0]
        cur = self.t.cur

        def current():
            if self.t.moved():
                raise RuntimeError('boom')
            return cur
        g = self.t.gc(current_name=current)
        with self.assertRaises(RuntimeError):
            g.run()
        self.assertIn(first, self.t.left())
        self.assertEqual(g.rep['skipped'][first][1], 'restored')
        self.assertAliases(g, self.t, first)
        self.assertEqual(self.t.hidden(), [])

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_config_symlink_into_a_release_keeps_it(self):
        os.makedirs(os.path.join(self.t.etc, 'sub'))
        os.symlink(os.path.join(self.t.R, self.t.names[3], 'sub'), os.path.join(self.t.etc, 'sub', 'dirlink'))
        os.symlink(os.path.join(self.t.R, self.t.names[4], 'sub', 'f0.txt'), os.path.join(self.t.etc, 'unit.service'))
        g = self.t.gc()
        g.run()
        for i in (3, 4):
            self.assertIn(self.t.names[i], self.t.left())
            self.assertTrue(any('config' in w for w in g.rep['skipped'][self.t.names[i]]))
        self.assertEqual(len(g.rep['deleted']), 4)

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_config_dir_that_is_a_link_is_walked(self):
        real = os.path.join(self.t.tmp, 'company-config')
        os.makedirs(os.path.join(real, 'conf.d'))
        with open(os.path.join(real, 'conf.d', 'worker.conf'), 'w') as f:
            f.write('root=/opt/synk/releases/%s\n' % self.t.names[2])
        top = os.path.join(self.t.tmp, 'etc-synk')
        os.symlink(real, top)
        g = self.t.gc(config_dirs=[top])
        g.run()
        self.assertIn(self.t.names[2], self.t.left())
        self.assertEqual(len(g.rep['deleted']), 5)

    @unittest.skipUnless(POSIX and not ROOT, 'permission denied needs a non-root user')
    def test_config_link_whose_target_cannot_be_checked_stops(self):
        locked = os.path.join(self.t.tmp, 'locked')
        os.makedirs(locked)
        with open(os.path.join(locked, 'report.service'), 'w') as f:
            f.write('ExecStart=/opt/synk/releases/%s/bin/report\n' % self.t.names[2])
        os.symlink(os.path.join(locked, 'report.service'), os.path.join(self.t.etc, 'report.service'))
        os.chmod(locked, 0)
        try:
            g = self.t.gc()
            with self.assertRaises(Stop) as cm:
                g.run()
            self.assertIn('CONFIG_UNREADABLE', str(cm.exception))
            self.assertEqual(self.t.left(), sorted(self.t.names))
        finally:
            os.chmod(locked, 0o755)

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_config_link_loops_and_dangling_links_are_only_read_as_text(self):
        os.symlink('loop-b', os.path.join(self.t.etc, 'loop-a'))
        os.symlink('loop-a', os.path.join(self.t.etc, 'loop-b'))
        os.symlink('/nonexistent/x', os.path.join(self.t.etc, 'gone.service'))
        os.symlink('/nonexistent/opt/synk/releases/%s/x' % self.t.names[1], os.path.join(self.t.etc, 'old.service'))
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['status'], 'complete')
        self.assertIn(self.t.names[1], self.t.left())
        self.assertEqual(len(g.rep['deleted']), 5)

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_config_link_to_a_file_outside_reads_its_content(self):
        lib = os.path.join(self.t.tmp, 'usrlib')
        os.makedirs(lib)
        with open(os.path.join(lib, 'report.service'), 'w') as f:
            f.write('ExecStart=/opt/synk/releases/%s/bin/report\n' % self.t.names[2])
        os.makedirs(os.path.join(self.t.etc, 'multi-user.target.wants'))
        os.symlink(os.path.join(lib, 'report.service'), os.path.join(self.t.etc, 'multi-user.target.wants', 'report.service'))
        g = self.t.gc()
        g.run()
        self.assertIn(self.t.names[2], self.t.left())
        self.assertTrue(any('config' in w for w in g.rep['skipped'][self.t.names[2]]))
        self.assertEqual(len(g.rep['deleted']), 5)

    @unittest.skipUnless(LINUX, '/proc')
    def test_mount_scan_skips_processes_that_exit_mid_read_and_stops_on_live_ones(self):
        own = os.readlink('/proc/self/ns/mnt')
        with open('/proc/self/mountinfo', encoding='utf-8', errors='surrogateescape') as f:
            mi = f.read()
        proc = os.path.join(self.t.tmp, 'proc')

        def pid_dir(pid, state, ns, readable=True):
            d = os.path.join(proc, pid)
            os.makedirs(os.path.join(d, 'ns'))
            with open(os.path.join(d, 'stat'), 'w') as f:
                f.write('%s (x) %s 1 1 0\n' % (pid, state))
            os.symlink(ns, os.path.join(d, 'ns', 'mnt'))
            if readable:
                with open(os.path.join(d, 'mountinfo'), 'w', encoding='utf-8', errors='surrogateescape') as f:
                    f.write(mi)
            else:  # 열면 OSError(EISDIR): 좀비의 EINVAL, 거둬진 뒤의 EACCES 자리
                os.makedirs(os.path.join(d, 'mountinfo'))
            return d
        pid_dir('1', 'S', own)
        pid_dir('300', 'Z', 'mnt:[1]', readable=False)  # 이름공간을 읽은 뒤 좀비가 됐다
        later_zombie(pid_dir('301', 'R', 'mnt:[2]', readable=False), '301')  # 끝나는 중
        live = pid_dir('302', 'S', 'mnt:[3]', readable=False)  # 살아 있는데 읽지 못한다
        before = self.t.left()
        g = self.t.gc(proc=proc)
        del g.mount_refs
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('MOUNTINFO_UNREADABLE 302 IsADirectoryError', str(cm.exception))
        self.assertEqual(self.t.left(), before)
        shutil.rmtree(live)
        g2 = self.t.gc(proc=proc)
        del g2.mount_refs
        g2.run()
        self.assertEqual(g2.rep['status'], 'complete')
        self.assertEqual(g2.rep['deleted'], self.t.names[:6])

    def test_config_dirs_are_split_on_the_os_path_separator(self):
        # Windows 경로의 드라이브 쌍점(C:)에서 자르지 않는다. 리눅스는 그대로 쌍점이다.
        other = os.path.join(self.t.tmp, 'other-etc')
        argv = ['--keep', '20', '--base', self.t.base, '--node-json', self.t.node, '--state-dir', self.t.state,
                '--config-dirs', self.t.etc + os.pathsep + other, '--lock', '']
        g = gcmod.GC(gcmod.parse(argv))
        self.assertEqual(g.config_dirs, [self.t.etc, other])
        self.assertEqual(gcmod.GC(gcmod.parse(argv[:8] + ['--lock', ''])).config_dirs, list(gcmod.CONFIG_DIRS))

    @unittest.skipUnless(POSIX, 'symlinks')
    def test_proc_refs_protect_and_stop_on_unreadable(self):
        proc = os.path.join(self.t.tmp, 'proc')

        def pid_dir(pid, state='S', links=True):
            d = os.path.join(proc, pid)
            os.makedirs(d)
            if state:  # comm에 괄호와 띄어쓰기가 들어도 마지막 괄호 뒤의 상태 글자를 읽는다
                with open(os.path.join(d, 'stat'), 'w') as f:
                    f.write('%s (a b) c) %s 1 1 0\n' % (pid, state))
            if links:
                os.symlink('/', os.path.join(d, 'cwd'))
                os.symlink('/', os.path.join(d, 'root'))
            return d
        p100 = os.path.join(proc, '100')
        os.makedirs(os.path.join(p100, 'fd'))
        with open(os.path.join(p100, 'stat'), 'w') as f:
            f.write('100 (srv) S 1 1 0\n')
        os.symlink(os.path.join(self.t.R, self.t.names[2]), os.path.join(p100, 'cwd'))
        os.symlink('/', os.path.join(p100, 'root'))
        os.symlink(os.path.join(self.t.R, self.t.names[3], 'sub', 'f0.txt'), os.path.join(p100, 'fd', '3'))
        with open(os.path.join(p100, 'maps'), 'w') as f:
            f.write('7f00-7f01 r-xp 00000000 08:01 123 %s/%s/sub/f1.txt (deleted)\n' % (self.t.R, self.t.names[4]))
        pid_dir('102', state=None, links=False)  # 그사이 끝난 프로세스: stat도 고리도 없다
        pid_dir('103', state='Z', links=False)  # 좀비: 작업 폴더도 fd도 maps도 없다
        d106 = pid_dir('106', state='R', links=False)  # 끝나는 중: 작업 폴더를 놓았고 조금 뒤 좀비가 된다
        later_zombie(d106, '106')
        g = self.t.gc(proc=proc)
        del g.proc_refs
        g.run()
        for i in (2, 3, 4):
            self.assertIn(self.t.names[i], self.t.left())
            self.assertEqual(g.rep['skipped'][self.t.names[i]], ['process 100'])
        self.assertEqual(len(g.rep['deleted']), 3)
        before = self.t.left()

        def fd_is_a_file():
            d = pid_dir('101')
            with open(os.path.join(d, 'fd'), 'w') as f:
                f.write('x')
            return '101', d

        def no_cwd():
            d = pid_dir('104', links=False)
            os.makedirs(os.path.join(d, 'fd'))
            return '104', d

        def no_maps():
            d = pid_dir('105')
            os.makedirs(os.path.join(d, 'fd'))
            return '105', d
        # 살아 있는데 읽지 못한 프로세스는 멈춘다. 한 번에 하나씩 만들어 본다(훑는 순서가 정해져 있지 않다).
        for make in (fd_is_a_file, no_cwd, no_maps):
            pid, d = make()
            g2 = self.t.gc(proc=proc)
            del g2.proc_refs
            with self.assertRaises(Stop) as cm:
                g2.run()
            self.assertIn('PROC_UNREADABLE ' + pid, str(cm.exception))
            self.assertEqual(self.t.left(), before)
            shutil.rmtree(d)

    def test_leftover_deleting_is_finished(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'deleting')
        os.unlink(os.path.join(staged, 'sub', 'f0.txt'))
        g = self.t.gc()
        g.run()
        self.assertFalse(os.path.exists(staged))
        self.assertEqual(g.rep['leftovers'], [{'name': first, 'state': 'deleting', 'result': 'removed'}])
        self.assertEqual(g.ledger_read(), [])
        self.assertEqual(self.t.left(), sorted(self.t.names[-20:]))

    def test_leftover_checking_is_restored_then_rechecked(self):
        s0 = self.t.stage(0, 'checking', 991)
        s1 = self.t.stage(1, 'checking', 992)
        with open(os.path.join(self.t.etc, 'x.conf'), 'w') as f:
            f.write(self.t.names[0])
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['leftovers'], [{'name': self.t.names[0], 'state': 'checking', 'result': 'restored'},
                                              {'name': self.t.names[1], 'state': 'checking', 'result': 'restored'}])
        self.assertFalse(os.path.lexists(s1))  # 지운 판의 별칭은 치웠다
        self.assertEqual(os.path.islink(s0), LINUX)  # 남긴 판의 별칭은 남는다
        self.assertIn(self.t.names[0], self.t.left())
        self.assertTrue(any('config' in w for w in g.rep['skipped'][self.t.names[0]]))
        self.assertEqual(g.rep['deleted'], self.t.names[1:6])
        self.assertEqual(g.rep['aliasesRemoved'], [self.t.names[1]] if LINUX else [])
        self.assertAliases(g, self.t, self.t.names[0])

    def test_leftovers_are_not_deleted_when_current_is_outside_newest(self):
        s0 = self.t.stage(0, 'deleting', 991)
        s1 = self.t.stage(1, 'checking', 992)
        self.t.set_current(self.t.names[2])  # 지금 판이 남은 판 가운데 가장 오래된 쪽으로 돌아갔다
        g = self.t.gc()
        with self.assertRaises(Stop) as cm:
            g.run()
        self.assertIn('CURRENT_NOT_AMONG_NEWEST', str(cm.exception))
        self.assertTrue(os.path.isdir(s0))
        self.assertEqual(os.path.islink(s1), LINUX)  # 되돌린 자리는 별칭이고 진짜 폴더가 아니다
        self.assertFalse(os.path.isdir(s1) and not os.path.islink(s1))
        self.assertIn(self.t.names[1], self.t.left())  # 확인 중이던 폴더는 지우지 않고 되돌린다
        self.assertEqual([r[0] for r in g.ledger_read()], ['deleting', 'alias'] if LINUX else ['deleting'])
        self.assertEqual(g.rep['deleted'], [])

    def test_leftover_checking_whose_slot_was_taken_is_removed_when_unused(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        shutil.copytree(staged, os.path.join(self.t.R, first))  # 같은 바이트의 판을 다시 놓아 원래 자리가 다시 생겼다
        self.t.touch(first, 0)
        g = self.t.gc()
        g.run()
        self.assertFalse(os.path.exists(staged))
        self.assertEqual(g.rep['leftovers'], [{'name': first, 'state': 'checking', 'result': 'left-slot-taken'},
                                              {'name': first, 'state': 'checking', 'result': 'removed'}])
        self.assertEqual(g.ledger_read(), [])
        self.assertEqual(self.t.left(), sorted(self.t.names[-20:]))

    def test_leftover_checking_whose_slot_holds_something_else_is_kept(self):
        first = self.t.names[0]
        staged = self.t.stage(0, 'checking')
        os.makedirs(os.path.join(self.t.R, first, 'sub'))  # 원래 자리에 판 기록 없는 빈 폴더가 생겼다
        self.t.touch(first, 0)
        g = self.t.gc()
        g.run()
        self.assertTrue(os.path.isdir(staged))
        self.assertEqual(g.rep['leftovers'], [{'name': first, 'state': 'checking', 'result': 'left-slot-taken'},
                                              {'name': first, 'state': 'checking', 'result': 'left-slot-differs'}])
        self.assertEqual([r[0] for r in g.ledger_read()], ['checking'])

    def test_bad_ledger_lines_are_dropped_without_touching_disk(self):
        first = self.t.names[0]
        outside = os.path.join(self.t.tmp, 'outside', '%s%s-1' % (gcmod.GC_PREFIX, first))
        os.makedirs(outside)
        wrong_name = os.path.join(self.t.R, '%s%s-1' % (gcmod.GC_PREFIX, self.t.names[1]))
        os.makedirs(wrong_name)
        os.makedirs(self.t.state)
        with open(os.path.join(self.t.state, 'staged.tsv'), 'w') as f:
            f.write('deleting\t%s\t%s\n' % (first, outside))
            f.write('bogus\n')
            f.write('deleting\t%s\t%s\n' % (first, wrong_name))
            f.write('removing\t%s\t%s/%s%s-2\n' % (first, self.t.R, gcmod.GC_PREFIX, first))
        g = self.t.gc()
        g.run()
        self.assertTrue(os.path.isdir(outside))
        self.assertTrue(os.path.isdir(wrong_name))
        self.assertEqual(g.ledger_read(), [])

    @unittest.skipUnless(ROOT, 'root on POSIX')
    def test_hardlinked_files_of_kept_releases_keep_mode_and_content(self):
        kept = os.path.join(self.t.R, self.t.names[-1], 'sub', 'f0.txt')
        with open(kept) as f:
            body = f.read()
        for i in range(6):
            old = os.path.join(self.t.R, self.t.names[i], 'sub', 'f0.txt')
            os.unlink(old)
            os.link(kept, old)
        self.assertEqual(os.stat(kept).st_nlink, 7)
        self._read_only_everywhere()
        g = self.t.gc()
        g.run()
        self.assertEqual(g.rep['deleted'], self.t.names[:6])
        s = os.stat(kept)
        self.assertEqual(s.st_mode & 0o7777, 0o444)
        self.assertEqual(s.st_nlink, 1)
        with open(kept) as f:
            self.assertEqual(f.read(), body)
        self.assertEqual(os.stat(os.path.dirname(kept)).st_mode & 0o7777, 0o555)

    def _read_only_everywhere(self):
        for n in self.t.names:
            d = os.path.join(self.t.R, n)
            for dd, ds, fs in os.walk(d, topdown=False):
                for fn in fs:
                    os.chmod(os.path.join(dd, fn), 0o444)
                os.chmod(dd, 0o555)
            self.t.touch(n, self.t.names.index(n))

    @unittest.skipUnless(LINUX, 'renameat2')
    def test_rename_noreplace_refuses_an_existing_empty_dir(self):
        a = os.path.join(self.t.tmp, 'a')
        b = os.path.join(self.t.tmp, 'b')
        os.makedirs(a)
        os.makedirs(b)
        with self.assertRaises(OSError):
            gcmod.rename_noreplace(a, b)
        self.assertTrue(os.path.isdir(a))

    @unittest.skipUnless(LINUX and ROOT, 'real /proc scanners need Linux root')
    def test_real_scanners_on_this_host(self):
        g = self.t.gc()
        del g.mount_refs
        del g.proc_refs
        if shutil.which('docker'):
            del g.docker_refs
        self._read_only_everywhere()
        g.run()
        self.assertEqual(g.rep['status'], 'complete')
        self.assertEqual(g.rep['deleted'], self.t.names[:6])

    def run_main(self, extra=(), lock=''):
        saved = {k: getattr(gcmod.GC, k) for k in ('units_busy', 'lock_busy', 'docker_refs', 'mount_refs', 'proc_refs', 'current_name')}
        try:
            gcmod.GC.units_busy = lambda self: None
            gcmod.GC.lock_busy = lambda self: None
            gcmod.GC.docker_refs = lambda self, add: None
            gcmod.GC.mount_refs = lambda self, add: None
            gcmod.GC.proc_refs = lambda self, add: None
            if not self.t.symlink:
                cur = self.t.cur
                gcmod.GC.current_name = lambda self: cur
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = gcmod.main(['--base', self.t.base, '--node-json', self.t.node, '--state-dir', self.t.state,
                                   '--config-dirs', self.t.etc, '--wait-minutes', '0', '--lock', lock, *extra])
        finally:
            for k, v in saved.items():
                setattr(gcmod.GC, k, v)
        return code, [l for l in buf.getvalue().splitlines() if 'RELEASE_GC_' in l]

    def test_main_writes_last_json_and_one_event_line(self):
        code, lines = self.run_main()
        self.assertEqual(code, 0)
        self.assertEqual(len(lines), 1)
        self.assertTrue(lines[0].startswith('SYNK_COMPANY_DISK_GC RELEASE_GC_COMPLETE '))
        with open(os.path.join(self.t.state, 'last.json'), encoding='utf-8') as f:
            last = json.load(f)
        self.assertEqual(last['status'], 'complete')
        self.assertEqual(last['deleted'], self.t.names[:6])

    @unittest.skipUnless(POSIX, 'flock')
    def test_dry_run_takes_no_lock_and_a_lock_error_fails(self):
        lock = os.path.join(self.t.tmp, 'gc.lock')
        held = gcmod.single_instance(lock)  # 돌고 있는 정리가 잠금을 쥔 상태
        self.assertIsNotNone(held)
        try:
            code, lines = self.run_main(['--dry-run'], lock=lock)
            self.assertEqual(code, 0)
            self.assertTrue(lines[0].startswith(gcmod.TAG + ' RELEASE_GC_DRY_RUN '))
            self.assertFalse(os.path.exists(os.path.join(self.t.state, 'last.json')))
            code, lines = self.run_main(lock=lock)
            self.assertEqual((code, lines), (0, [gcmod.TAG + ' RELEASE_GC_ALREADY_RUNNING {}']))
        finally:
            os.close(held)
        self.assertEqual(self.t.left(), sorted(self.t.names))
        code, lines = self.run_main(lock=os.path.join(self.t.tmp, 'no-such-dir', 'gc.lock'))
        self.assertEqual(code, 1)
        self.assertTrue(lines[0].startswith(gcmod.TAG + ' RELEASE_GC_FAILED '))
        self.assertEqual(self.t.left(), sorted(self.t.names))

    def test_main_fails_and_says_so_when_last_json_cannot_be_written(self):
        os.makedirs(os.path.join(self.t.state, 'last.json', 'x'))  # 기록 자리에 폴더가 있어 바꿔 쓸 수 없다
        code, lines = self.run_main()
        self.assertEqual(code, 1)
        self.assertEqual(len(lines), 1)
        brief = json.loads(lines[0].split(' ', 2)[2])
        self.assertIn('lastJsonError', brief)
        self.assertEqual(brief['deleted'], 6)


class PureTest(unittest.TestCase):
    R = '/opt/synk/releases'

    def test_names_are_matched_whole(self):
        self.assertTrue(gcmod.HEX12.fullmatch('0123456789ab'))
        for bad in ('0123456789ab\n', '0123456789abc', '0123456789aB', '.0123456789ab'):
            self.assertIsNone(gcmod.HEX12.fullmatch(bad), repr(bad))
        self.assertIsNone(gcmod.STAGED.fullmatch('.gc-removing-0123456789ab-1\n'))
        self.assertIsNone(gcmod.STAGE_TMP.fullmatch('.0123456789ab-light-' + 'f' * 32 + '\n'))

    def test_names_in_file_across_chunk_boundary(self):
        d = tempfile.mkdtemp(prefix='synk-disk-gc-names-')
        try:
            p = os.path.join(d, 'f')
            with open(p, 'wb') as f:
                f.write(b'y' * ((1 << 20) - 5) + b'0123456789ab' + b'z' * 10 + b'ba9876543210')
            self.assertEqual(gcmod.names_in_file(p, {'0123456789ab', 'ba9876543210', 'aaaaaaaaaaaa'}),
                             {'0123456789ab', 'ba9876543210'})
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_under_and_ancestor(self):
        u, a = gcmod.under, gcmod.ancestor_or_same
        self.assertEqual(u('/opt/synk/releases/abc/x', self.R), 'abc')
        self.assertEqual(u('/opt/synk/releases/abc/x (deleted)', self.R), 'abc')
        self.assertIsNone(u('/opt/synk/releases', self.R))
        self.assertIsNone(u('/opt/synk/releasesX/a', self.R))
        for p in ('/', '/opt', '/opt/synk', '/opt/synk/releases', '/opt/synk/releases/'):
            self.assertTrue(a(p, self.R), p)
        for p in ('/op', '/opt/sy', '/opt/synk/releases/a', '/srv'):
            self.assertFalse(a(p, self.R), p)

    def test_lock_held(self):
        text = '1: FLOCK  ADVISORY  WRITE 123 00:19:4 0 EOF\n2: -> FLOCK  ADVISORY  WRITE 9 08:11:99 0 EOF\n'
        self.assertTrue(gcmod.lock_held(text, '00:19:4'))
        self.assertTrue(gcmod.lock_held(text, '08:11:99'))
        self.assertFalse(gcmod.lock_held(text, '00:19:44'))
        self.assertFalse(gcmod.lock_held(text, '08:11:9'))

    def scan(self, namespaces, own='mnt:[1]'):
        prot = {}
        gcmod.scan_mountinfo(namespaces, own, '8:17', self.R, self.R, lambda n, w: prot.setdefault(n, []).append(w))
        return prot

    def test_scan_mountinfo(self):
        own = '27 1 8:17 / / rw,relatime shared:1 - ext4 /dev/sdb1 rw\n'
        service = (own + '500 27 0:25 /systemd/inaccessible/dir /opt/synk/releases ro - tmpfs tmpfs ro\n'
                   '501 27 8:17 /opt /opt ro - ext4 /dev/sdb1 ro\n'
                   '502 27 8:17 /opt/synk/workbackup/resolv.conf /etc/resolv.conf ro - ext4 /dev/sdb1 ro\n')
        caddy = ('600 1 0:99 / / rw - overlay overlay rw\n'
                 '601 600 8:17 /opt/synk/releases/aaaaaaaaaaaa/docs/x\\040y/Caddyfile /etc/caddy/Caddyfile ro - ext4 /dev/sdb1 rw\n')
        self.assertEqual(self.scan({'mnt:[1]': own, 'mnt:[2]': service, 'mnt:[3]': caddy}), {'aaaaaaaaaaaa': ['mount']})
        for bad in ('602 1 8:17 /opt/synk /data rw - ext4 /dev/sdb1 rw\n',
                    '603 1 8:17 / /host rw - ext4 /dev/sdb1 rw\n',
                    '604 1 8:17 /opt/synk/releases /r ro - ext4 /dev/sdb1 rw\n'):
            with self.assertRaises(Stop, msg=bad):
                self.scan({'mnt:[1]': own, 'mnt:[3]': bad})
        mounted_on = own + '700 27 8:17 /srv/data /opt/synk/releases/bbbbbbbbbbbb/data rw - ext4 /dev/sdb1 rw\n'
        self.assertEqual(self.scan({'mnt:[1]': mounted_on}), {'bbbbbbbbbbbb': ['mountpoint']})
        # 다른 이름공간에서 판 안쪽 자리를 마운트 자리로 쓴 것도 남긴다(다른 장치여도, systemd가 짓는 중이어도).
        self.assertEqual(self.scan({'mnt:[1]': own, 'mnt:[2]': mounted_on}), {'bbbbbbbbbbbb': ['mountpoint']})
        other_dev = (own + '702 27 0:40 / /opt/synk/releases/cccccccccccc/tmp rw - tmpfs tmpfs rw\n'
                     '703 1 0:41 / /run/systemd/unit-root/opt/synk/releases/dddddddddddd/x rw - tmpfs tmpfs rw\n')
        self.assertEqual(self.scan({'mnt:[1]': own, 'mnt:[5]': other_dev}),
                         {'cccccccccccc': ['mountpoint'], 'dddddddddddd': ['mountpoint']})
        with self.assertRaises(Stop):
            self.scan({'mnt:[1]': own + '701 27 8:33 / /opt/synk/releases rw - ext4 /dev/sdc1 rw\n'})

    def test_namespace_that_systemd_is_still_setting_up(self):
        # 12-17 주 노드 실측: 유닛을 띄우는 순간 그 이름공간에는 뿌리가 /run/systemd/unit-root에 잠깐 붙어 있다.
        own = '27 1 8:17 / / rw,relatime shared:1 - ext4 /dev/sdb1 rw\n'
        setup = ('800 1 8:17 / /run/systemd/unit-root rw - ext4 /dev/sdb1 rw\n'
                 '801 800 8:17 /opt /run/systemd/unit-root/opt ro - ext4 /dev/sdb1 ro\n'
                 '802 800 0:25 /systemd/inaccessible/dir /run/systemd/unit-root/opt/synk/releases ro - tmpfs tmpfs ro\n')
        self.assertEqual(self.scan({'mnt:[1]': own, 'mnt:[4]': setup}), {})
        self.assertEqual(self.scan({'mnt:[1]': own, 'mnt:[4]': setup + '803 800 8:17 /opt/synk/releases/aaaaaaaaaaaa/x '
                                    '/run/systemd/unit-root/etc/x ro - ext4 /dev/sdb1 ro\n'}), {'aaaaaaaaaaaa': ['mount']})
        for bad in ('804 800 8:17 /opt/synk /run/systemd/unit-root/data rw - ext4 /dev/sdb1 rw\n',
                    '805 1 8:17 / /run/systemd/unit-rootx rw - ext4 /dev/sdb1 rw\n'):
            with self.assertRaises(Stop, msg=bad):
                self.scan({'mnt:[1]': own, 'mnt:[4]': setup + bad})
        self.assertEqual(gcmod.settled('/run/systemd/unit-root/opt/synk/releases/a/b'), '/opt/synk/releases/a/b')
        self.assertEqual(gcmod.settled('/run/systemd/unit-root'), '/')
        self.assertEqual(gcmod.settled('/run/systemd/unit-rootx/a'), '/run/systemd/unit-rootx/a')

    def test_releases_on_their_own_volume_subvolume_or_tmpfs(self):
        root = '27 1 8:17 / / rw - ext4 /dev/sdb1 rw\n'
        cases = (
            # 따로 붙인 /opt/synk 볼륨
            (root + '30 27 8:33 / /opt/synk rw - ext4 /dev/sdc1 rw\n', self.R, ('8:33', '/releases'),
             '601 600 8:33 /releases/aaaaaaaaaaaa/docs/Caddyfile /etc/caddy/Caddyfile ro - ext4 /dev/sdc1 rw\n',
             '501 27 8:33 / /opt/synk ro - ext4 /dev/sdc1 ro\n', ('602 600 8:33 / /data rw - ext4 /dev/sdc1 rw\n',
                                                                 '603 600 8:33 /releases /r ro - ext4 /dev/sdc1 rw\n')),
            # btrfs 서브볼륨을 뿌리에 붙인 노드
            ('27 1 0:45 /@ / rw - btrfs /dev/sdb2 rw\n', self.R, ('0:45', '/@/opt/synk/releases'),
             '601 600 0:45 /@/opt/synk/releases/aaaaaaaaaaaa/x /x ro - btrfs /dev/sdb2 rw\n',
             '501 27 0:45 /@/opt /opt ro - btrfs /dev/sdb2 ro\n', ('602 600 0:45 / /host rw - btrfs /dev/sdb2 rw\n',
                                                                  '603 600 0:45 /@ /host rw - btrfs /dev/sdb2 rw\n')),
            # tmpfs인 /tmp 아래(시험 폴더)
            (root + '40 27 0:35 / /tmp rw - tmpfs tmpfs rw\n', '/tmp/t1/synk/releases', ('0:35', '/t1/synk/releases'),
             '601 600 0:35 /t1/synk/releases/aaaaaaaaaaaa/f /f ro - tmpfs tmpfs rw\n',
             '501 27 0:35 / /tmp rw - tmpfs tmpfs rw\n', ('602 600 0:35 /t1 /t1 rw - tmpfs tmpfs rw\n',)),
        )
        for own, releases, want, container, service, bad in cases:
            dev, rel = gcmod.releases_mount(own, releases)
            self.assertEqual((dev, rel), want)

            def scan(ns):
                prot = {}
                gcmod.scan_mountinfo(ns, 'mnt:[1]', dev, rel, releases, lambda n, w: prot.setdefault(n, []).append(w))
                return prot
            self.assertEqual(scan({'mnt:[1]': own, 'mnt:[2]': own + service}), {}, own)
            self.assertEqual(scan({'mnt:[1]': own, 'mnt:[3]': '600 1 0:99 / / rw - overlay overlay rw\n' + container}),
                             {'aaaaaaaaaaaa': ['mount']}, own)
            for b in bad:
                with self.assertRaises(Stop, msg=b):
                    scan({'mnt:[1]': own, 'mnt:[3]': b})


if __name__ == '__main__':
    unittest.main(verbosity=2)
