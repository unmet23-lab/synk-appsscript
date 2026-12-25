import datetime, importlib.util, json, pathlib, sys, tempfile, unittest
from unittest.mock import patch
spec = importlib.util.spec_from_file_location('evening_db', pathlib.Path(__file__).with_name('evening-db.py'))
evening = importlib.util.module_from_spec(spec); spec.loader.exec_module(evening)


class EveningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.place = pathlib.Path(self.temp.name) / 'evening'
        self.calls, self.sent, self.waits = [], [], []

    def run_once(self, failing='', tables=234, day=26):
        def client(tool, *args):
            self.calls.append((tool, *args))
            if tool == 'pg_dump': pathlib.Path(args[-1]).write_bytes(b'x' * day)
            if tool == failing: raise RuntimeError(f'EVENING_{tool.upper()}_FAILED')
            return '1; 0 1 TABLE DATA public t postgres\n' * tables if '-l' in args else ''
        def request(url, data=None, headers=None):
            if data: self.sent.append(data['entries'][0]['jsonPayload'])
            return {'access_token': 'test_fixture_only'}
        with patch.object(evening, 'PLACE', self.place), patch.object(evening, 'client', client), \
             patch.object(evening.watch, 'request', request), patch.object(evening.time, 'sleep', self.waits.append), \
             patch.object(evening.watch, 'read', return_value={'dbHost': 'h', 'dbUser': 'u'}), patch('builtins.print'), \
             patch.object(evening.watch, 'now', return_value=datetime.datetime(2026, 12, day, 10, 10, tzinfo=datetime.timezone.utc)):
            return evening.main()

    def names(self): return sorted(p.name for p in self.place.iterdir())
    def state(self): return json.loads((self.place / 'state.json').read_text())

    def test_a_week_of_copies_is_kept_without_the_run_logs(self):
        for day in range(20, 29): self.assertEqual(self.run_once(day=day), 0)
        self.assertEqual(self.names(), [f'db-202612{d}.dump' for d in range(22, 29)] + ['state.json'])
        self.assertEqual((self.state()['status'], self.state()['file'], self.state()['tables'], self.sent), ('success', 'db-20261228.dump', 234, []))
        dump = next(c for c in self.calls if c[0] == 'pg_dump')
        self.assertEqual([a for a in dump if a.startswith('--exclude')], ['--exclude-table-data=cron.job_run_details', '--exclude-table-data=ops.cron_runs'])

    def test_a_failure_is_tried_three_times_mailed_once_and_leaves_the_last_copy(self):
        self.run_once(day=25); before = (self.place / 'db-20261225.dump').read_bytes()
        for wrong, code in (({'failing': 'pg_dump'}, 'EVENING_PG_DUMP_FAILED'), ({'failing': 'pg_restore'}, 'EVENING_PG_RESTORE_FAILED'),
                            ({'tables': 3}, 'EVENING_DUMP_INVALID')):
            with self.subTest(code=code):
                self.waits.clear(); self.sent.clear()
                self.assertEqual((self.run_once(**wrong), self.waits, self.state()['error']), (1, [0, 600, 3600], code))
                self.assertEqual([(e['event'], e['role'], e['error']) for e in self.sent], [('SYNK_SERVER_BACKUP_FAILED', 'company', code)])
                self.assertFalse((self.place / 'db-20261226.dump').exists())
                self.assertEqual((self.place / 'db-20261225.dump').read_bytes(), before)


if __name__ == '__main__': unittest.main()
