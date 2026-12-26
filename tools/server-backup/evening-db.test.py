import datetime, importlib.util, json, pathlib, tempfile, unittest
from unittest.mock import patch
spec = importlib.util.spec_from_file_location('evening_db', pathlib.Path(__file__).with_name('evening-db.py'))
evening = importlib.util.module_from_spec(spec); spec.loader.exec_module(evening)
CONFIG = {'dbHost': 'h', 'dbUser': 'u'}


class EveningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.place = pathlib.Path(self.temp.name) / 'evening'
        self.calls, self.sent, self.waits = [], [], []

    def run_once(self, day=26, failing='', tables=234, configs=(CONFIG,), offline=False, save=evening.watch.save):
        configs, read = list(configs), evening.watch.read
        def client(tool, *args):
            self.calls.append((tool, *args))
            if tool == 'pg_dump': pathlib.Path(args[-1]).write_bytes(b'x' * day)
            if tool == failing: raise RuntimeError(f'EVENING_{tool.upper()}_FAILED')
            return '1; 0 1 TABLE DATA public t postgres\n' * tables if '-l' in args else ''
        def request(url, data=None, headers=None):
            if offline: raise TimeoutError
            if data: self.sent.append(data['entries'][0]['jsonPayload'])
            return {'access_token': 'test_fixture_only'}
        def reader(path): return (configs.pop(0) if len(configs) > 1 else configs[0]) if path.name == 'config.json' else read(path)
        with patch.object(evening, 'PLACE', self.place), patch.object(evening, 'client', client), patch('builtins.print'), \
             patch.object(evening.time, 'sleep', self.waits.append), patch.multiple(evening.watch, request=request, read=reader, save=save,
             now=lambda: datetime.datetime(2026, 12, day, 10, 10, tzinfo=datetime.timezone.utc)):
            return evening.main()

    def names(self): return sorted(p.name for p in self.place.iterdir())
    def state(self): return json.loads((self.place / 'state.json').read_text())
    def mailed(self): return [(e['event'], e['role'], e['error'].removesuffix(' (see evening/state.json and synk-server-backup-evening.service)'), e['runId']) for e in self.sent]

    def test_a_week_of_copies_is_kept_without_the_run_logs(self):
        self.place.mkdir(); (self.place / 'db-20261219-before-restore.dump').write_bytes(b'set aside by hand')
        for day in range(20, 29): self.assertEqual(self.run_once(day), 0)
        self.assertEqual(self.names(), ['db-20261219-before-restore.dump'] + [f'db-202612{d}.dump' for d in range(22, 29)] + ['state.json'])
        self.assertEqual((self.state()['status'], self.state()['file'], self.state()['tables'], self.sent), ('success', 'db-20261228.dump', 234, []))
        dump = next(c for c in self.calls if c[0] == 'pg_dump')
        self.assertEqual([a for a in dump if a.startswith('--exclude')], ['--exclude-table-data=cron.job_run_details', '--exclude-table-data=ops.cron_runs'])

    def test_a_failure_is_tried_three_times_mailed_once_and_leaves_the_last_copy(self):
        self.run_once(25); before = (self.place / 'db-20261225.dump').read_bytes()
        for wrong, code in (({'failing': 'pg_dump'}, 'EVENING_PG_DUMP_FAILED'), ({'failing': 'pg_restore'}, 'EVENING_PG_RESTORE_FAILED'),
                            ({'tables': 3}, 'EVENING_DUMP_INVALID'), ({'configs': [None]}, 'EVENING_COPY_FAILED')):
            with self.subTest(code=code):
                self.waits.clear(); self.sent.clear()
                self.assertEqual((self.run_once(**wrong), self.waits, self.state()['error']), (1, [0, 600, 3600], code))
                self.assertEqual(self.mailed(), [('SYNK_SERVER_BACKUP_FAILED', 'company', code, 'evening-20261226')])
                self.assertIn('evening/state.json', self.sent[0]['error'])
                self.assertEqual((self.names(), (self.place / 'db-20261225.dump').read_bytes()), (['db-20261225.dump', 'state.json'], before))

    def test_a_fault_that_passes_costs_nothing(self):
        self.assertEqual((self.run_once(configs=[{}, CONFIG]), self.waits, self.sent, self.state()['status']), (0, [0, 600], [], 'success'))

    def test_a_disk_that_takes_no_more_stops_neither_the_mail_nor_the_copy(self):
        def full(path, value): raise OSError(28, 'No space left on device')
        self.assertEqual((self.run_once(26, failing='pg_dump', save=full), len(self.mailed())), (1, 1))
        self.assertEqual((self.run_once(27, save=full), len(self.mailed()), self.names()), (1, 1, ['db-20261227.dump']))

    def test_a_copy_in_place_is_not_dumped_again_when_an_old_one_cannot_be_deleted(self):
        for day in range(19, 26): self.run_once(day)
        self.calls.clear()
        with patch.object(pathlib.Path, 'unlink', side_effect=OSError(5, 'Input/output error')): self.assertEqual(self.run_once(26), 0)
        self.assertEqual((len(self.calls), len(self.names()), self.state()['bytes']), (3, 9, 26))

    def test_failures_that_could_not_be_mailed_go_out_the_next_evening(self):
        with self.assertRaises(TimeoutError): self.run_once(26, failing='pg_dump', offline=True)
        self.assertEqual([self.run_once(27, failing='pg_restore'), self.run_once(28)], [1, 0])
        self.assertEqual([(error, run) for _, _, error, run in self.mailed()], [('EVENING_PG_DUMP_FAILED', 'evening-20261226'), ('EVENING_PG_RESTORE_FAILED', 'evening-20261227')])
        self.assertEqual((self.state()['status'], self.names()), ('success', ['db-20261228.dump', 'state.json']))


if __name__ == '__main__': unittest.main()
