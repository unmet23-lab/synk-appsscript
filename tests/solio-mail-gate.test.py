"""Run the real credential selection logic against a simulated file tree."""
import hashlib
import json
import os
import runpy
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

def digest(v):
    return hashlib.sha256(v.encode()).hexdigest()

class GateTest(unittest.TestCase):
    def test_gate(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            fake = lambda name: root / name.lstrip('/')
            (root / 'run').mkdir()
            conf = fake('/etc/solio-brief')
            conf.mkdir(parents=True)
            store = fake('/etc/synk-auto/secrets')
            store.mkdir(parents=True)
            approval = dict(mail=digest('actor@example.test'), chat=digest('12345'), bot=digest('123'))
            (conf / 'approval.json').write_text(json.dumps(approval))
            (store / 'telegram.env').write_text('TELEGRAM_ALLOWED_USERS=12345\nTELEGRAM_BOT_TOKEN=123:test\n')
            chosen = dict(email='actor@example.test', refreshToken='notlive', clientId='dedicated')
            all_accounts = dict(client={'id':'general','secret':'unused'}, accounts=[chosen,dict(email='other@example.test',refreshToken='other')])
            (store / 'mail-accounts.json').write_text(json.dumps(all_accounts))
            group = types.SimpleNamespace(getgrnam=lambda name:types.SimpleNamespace(gr_gid=12))
            fake_stat = types.SimpleNamespace(st_mode=0o40750,st_uid=0)
            with patch.dict(sys.modules, {'grp':group}):
                gate = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'tools/solio-mail-gate.py'))['gate']
            out = fake('/run/solio-mail-run')
            with patch.dict(gate.__globals__, {'Path':fake}), patch.object(os,'chown',create=True), patch.object(Path,'lstat',return_value=fake_stat):
                import shutil
                shutil.move(store / 'mail-accounts.json', store / 'accounts-unavailable')
                gate('watch','prepare')
                watch = fake('/run/solio-mail-watch')
                self.assertEqual(sorted(f.name for f in watch.iterdir()), ['approval.json', 'telegram.json'])
                if os.name == 'nt':
                    for f in watch.iterdir():
                        self.assertEqual(f.stat().st_mode & 0o200,0)
                        f.chmod(0o600)
                gate('watch','clean')
                self.assertFalse(list(watch.iterdir()))
                shutil.move(store / 'accounts-unavailable', store / 'mail-accounts.json')
                gate('run','prepare')
                self.assertEqual(json.loads((out / 'account.json').read_text()),dict(chosen,clientSecret=''))
                self.assertEqual(len(list(out.iterdir())),3)
                if os.name != 'nt':
                    self.assertEqual((out / 'account.json').stat().st_mode & 0o777,0o440)
                else:
                    for f in out.iterdir():
                        self.assertEqual(f.stat().st_mode & 0o200,0)
                        f.chmod(0o600)
                gate('run','clean')
                self.assertEqual(list(out.iterdir()),[])
                (store / 'telegram.env').write_text('TELEGRAM_ALLOWED_USERS=999\nTELEGRAM_BOT_TOKEN=123:test\n')
                with self.assertRaises(ValueError):
                    gate('run','prepare')
                self.assertEqual(list(out.iterdir()),[])
                with self.assertRaises(ValueError):
                    gate('../','clean')

if __name__=='__main__':
    unittest.main()
