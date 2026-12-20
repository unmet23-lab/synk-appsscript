#!/usr/bin/env python3
"""Offline agy-account tests: temp HOMEs and a mocked `agy -p /usage`; no network, no real login."""
import contextlib
import datetime
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('agy_account', Path(__file__).with_name('agy-account.py'))
agy = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(agy)

PERMISSIONS = {'allow': [r'command(regex:^/usr/bin/date -u \+%Y-%m-%dT%H:%M:%SZ$)'],
               'deny': ['read_file(/var/lib/synk-argon-unmet29/.gemini/antigravity-cli/antigravity-oauth-token)']}
INVOCATION = '0123456789abcdef' * 2
ARGON_MODELS = ('gemini-4-carbon-high\tGemini 4 Carbon (High)\ngemini-4-argon-medium\tGemini 4 Argon (Medium)\ngemini-4-argon-high\tGemini 4 Argon (High)\n'
                'gemini-3.8-flash-high\tGemini 3.8 Flash (High)\n')
# What the server listed for the old spare on 10-22: no Argon at all.
NO_ARGON_MODELS = ('gemini-3.8-flash-high\tGemini 3.8 Flash (High)\nclaude-opus-4-6-thinking\tClaude Opus 4.6 (Thinking)\n'
                   'gpt-oss-120b-medium\tGPT-OSS 120B (Medium)\n')


NO_WINDOW = object()  # leave the 5-hour bucket out entirely (the old spare on 10-22)


def usage(weekly, five_hour, status='SUCCESS'):
    gemini = [{'id': 'gemini-weekly', 'remaining_fraction': weekly}]
    if five_hour is not NO_WINDOW:
        gemini.append({'id': 'gemini-5h', 'remaining_fraction': five_hour})
    return json.dumps({'conversation_id': '', 'status': status, 'usage': {'total_tokens': 0},
                       'command': {'name': 'usage', 'data': {'groups': [
                           {'name': 'Gemini Models', 'buckets': gemini},
                           {'name': 'Claude and GPT models', 'buckets': [
                               {'id': '3p-weekly', 'remaining_fraction': 1}, {'id': '3p-5h', 'remaining_fraction': 1}]}]}}})


class AgyAccountTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.homes = {'77yuhbs': root / 'home77', 'unmet29': root / 'home29'}
        for home in self.homes.values():
            (home / '.gemini' / 'antigravity-cli').mkdir(parents=True)
            (home / '.gemini' / 'config').mkdir()
        self.status_dir = root / 'run-status'
        self.status_dir.mkdir()
        self.mode_file = root / 'agy-account.json'
        self.write_settings('77yuhbs', {'permissions': PERMISSIONS, 'useG1Credits': False})
        self.write_settings('unmet29', {'permissions': PERMISSIONS, 'useG1Credits': False})
        # account -> (stdout, signed-in email or None, exit code); exceptions are raised as-is
        self.answers = {'77yuhbs': (usage(0.5, 0.9), '77yuhbs@gmail.com', 0),
                        'unmet29': (usage(0.8, 0.95), 'unmet29' + '@gmail.com', 0)}
        # account -> (`agy models` stdout, exit code)
        self.model_lists = {name: (ARGON_MODELS, 0) for name in self.homes}
        self.calls, self.model_calls = [], []
        accounts = {name: {'home': home, 'email': name + '@gmail.com'} for name, home in self.homes.items()}
        # The real mode file is root-owned; a test run owns its temp copy, whatever user runs it.
        owner = os.getuid() if os.name == 'posix' else 0
        self.patches = [patch.object(agy, 'ACCOUNTS', accounts), patch.object(agy, 'RUN_STATUS', self.status_dir),
                        patch.object(agy, 'MODE_FILE', self.mode_file), patch.object(agy, 'MODE_OWNER_UID', owner),
                        patch.object(subprocess, 'run', side_effect=self.fake_run)]
        for item in self.patches:
            item.start()

    def tearDown(self):
        for item in self.patches:
            item.stop()
        self.tmp.cleanup()

    def write_settings(self, account, value):
        (self.homes[account] / '.gemini' / 'antigravity-cli' / 'settings.json').write_text(json.dumps(value))

    def fake_run(self, args, **kwargs):
        account = next(name for name, home in self.homes.items() if kwargs['env']['HOME'] == str(home))
        if args[1:] == ['models']:
            self.model_calls.append(account)
            stdout, code = self.model_lists[account]
            return subprocess.CompletedProcess(args, code, stdout, 'Fetching available models...\n')
        self.calls.append((account, args, kwargs))
        answer = self.answers[account]
        if isinstance(answer, Exception):
            raise answer
        stdout, email, code = answer
        log = args[args.index('--log-file') + 1]
        Path(log).write_text('I1022 startup\n' + ('I1022 authenticated successfully as %s\n' % email if email else ''))
        return subprocess.CompletedProcess(args, code, stdout, '')

    def set_mode(self, text):
        self.mode_file.write_text(text)
        os.chmod(self.mode_file, 0o644)

    def probed(self):
        return [account for account, _, _ in self.calls]

    def add_spares(self):
        for name, fraction in [('unmet25', 0.4), ('yuhobuilds', 0.9), ('unmet23', 0.6)]:
            home = self.homes[name] = Path(self.tmp.name) / name
            agy.ACCOUNTS[name] = {'home': home, 'email': name + '@gmail.com'}
            agy.cli_dir(name).mkdir(parents=True)
            self.write_settings(name, {'permissions': PERMISSIONS})
            self.answers[name] = (usage(fraction, 0.5), agy.ACCOUNTS[name]['email'], 0)
            self.model_lists[name] = (ARGON_MODELS, 0)
        for name in (agy.DEFAULT, agy.SPARE):
            self.answers[name] = (usage(0.02, 0.9), agy.ACCOUNTS[name]['email'], 0)

    def test_auto_best_weekly_and_ties_in_spare_order(self):
        self.add_spares()
        self.assertEqual(agy.SPARE_ORDER, ('unmet29', 'unmet25', 'yuhobuilds', 'unmet23'))
        self.assertEqual(agy.MODES, ('auto', agy.DEFAULT, *agy.SPARE_ORDER))
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), ('yuhobuilds', 'AUTO_SWITCH_YUHOBUILDS'))
        self.assertEqual(self.probed(), [agy.DEFAULT, *agy.SPARE_ORDER])
        self.assertEqual(list(probes), self.probed())
        for name in ('unmet25', 'unmet29'):
            self.answers[name] = (usage(0.9, 0.1), agy.ACCOUNTS[name]['email'], 0)
            self.assertEqual(agy.choose('auto', agy.RUN_MODEL)[:2], (name, 'AUTO_SWITCH_' + name.upper()))
        self.calls.clear()
        self.answers[agy.DEFAULT] = (usage(0.1, 0.1), agy.ACCOUNTS[agy.DEFAULT]['email'], 0)
        self.assertEqual(agy.choose('auto', agy.RUN_MODEL)[:2], (agy.DEFAULT, 'AUTO_77YUHBS_OK'))
        self.assertEqual(self.probed(), [agy.DEFAULT])

    def test_auto_skips_unsafe_wrong_login_missing_model_and_low_five_hour(self):
        self.add_spares()
        self.write_settings('unmet29', {'permissions': {}})
        self.answers['unmet25'] = (usage(1, 1), agy.ACCOUNTS[agy.DEFAULT]['email'], 0)
        self.model_lists['yuhobuilds'] = (NO_ARGON_MODELS, 0)
        self.assertEqual(agy.choose('auto', agy.RUN_MODEL)[:2], ('unmet23', 'AUTO_SWITCH_UNMET23'))
        self.assertNotIn('unmet29', self.probed())
        self.assertEqual(self.model_calls, ['yuhobuilds', 'unmet23'])
        self.answers['unmet23'] = (usage(1, 0.09), agy.ACCOUNTS['unmet23']['email'], 0)
        # CA1: each spare fails for a different reason, so the run reason is the mixed one and probes keep each cause.
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), (agy.DEFAULT, 'AUTO_ALL_SPARES_UNAVAILABLE'))
        self.assertEqual({name: probes[name]['issue'] for name in agy.SPARE_ORDER},
                         {'unmet29': 'SETTINGS_MISMATCH', 'unmet25': 'NOT_READY', 'yuhobuilds': 'NO_MODEL', 'unmet23': 'ALSO_LOW'})
        self.assertNotIn('issue', probes[agy.DEFAULT])

    def test_no_spare_home_keeps_the_two_account_reason(self):
        # CA1: with no spare HOME on disk the reason stays the old two-account one.
        self.answers[agy.DEFAULT] = (usage(0.02, 0.9), agy.ACCOUNTS[agy.DEFAULT]['email'], 0)
        self.homes['unmet29'].rename(self.homes['unmet29'].with_suffix('.offline'))
        self.assertEqual(list(agy.existing_spares()), [])
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), (agy.DEFAULT, 'AUTO_UNMET29_SETTINGS_MISMATCH'))
        self.assertEqual(list(probes), [agy.DEFAULT])

    def test_all_spares_with_unsafe_settings_name_that_reason(self):
        self.add_spares()
        for name in agy.SPARE_ORDER:
            self.write_settings(name, {'permissions': {}})
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), (agy.DEFAULT, 'AUTO_ALL_SPARES_SETTINGS_MISMATCH'))
        self.assertEqual(self.probed(), [agy.DEFAULT])
        for name in agy.SPARE_ORDER:
            self.assertEqual(probes[name], {'ok': False, 'healthy': False, 'error': 'SETTINGS_MISMATCH', 'issue': 'SETTINGS_MISMATCH'})

    def test_all_spares_same_failure_or_mixed_with_low(self):
        self.add_spares()
        for name in agy.SPARE_ORDER:
            self.answers[name] = (usage(0.05, 0.9), agy.ACCOUNTS[name]['email'], 0)
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), (agy.DEFAULT, 'AUTO_ALL_SPARES_LOW'))
        self.assertEqual({probes[name]['issue'] for name in agy.SPARE_ORDER}, {'ALSO_LOW'})
        for name in agy.SPARE_ORDER:
            self.model_lists[name] = (NO_ARGON_MODELS, 0)
            self.answers[name] = (usage(0.9, 0.9), agy.ACCOUNTS[name]['email'], 0)
        self.assertEqual(agy.choose('auto', agy.RUN_MODEL)[1], 'AUTO_ALL_SPARES_NO_MODEL')
        for name in agy.SPARE_ORDER:
            self.answers[name] = (usage(0.9, 0.9), None, 0)
        self.assertEqual(agy.choose('auto', agy.RUN_MODEL)[1], 'AUTO_ALL_SPARES_NOT_READY')
        # SETTINGS_MISMATCH on two spares and low quota on the other two is a mixed failure.
        for name in agy.SPARE_ORDER:
            self.answers[name] = (usage(0.05, 0.9), agy.ACCOUNTS[name]['email'], 0)
            self.model_lists[name] = (ARGON_MODELS, 0)
        for name in ('unmet29', 'yuhobuilds'):
            self.write_settings(name, {'permissions': {}})
        account, reason, probes = agy.choose('auto', agy.RUN_MODEL)
        self.assertEqual((account, reason), (agy.DEFAULT, 'AUTO_ALL_SPARES_UNAVAILABLE'))
        self.assertEqual({name: probes[name]['issue'] for name in agy.SPARE_ORDER},
                         {'unmet29': 'SETTINGS_MISMATCH', 'unmet25': 'ALSO_LOW', 'yuhobuilds': 'SETTINGS_MISMATCH', 'unmet23': 'ALSO_LOW'})

    def test_missing_homes_keep_single_spare_reasons_and_pinned_modes_are_explicit(self):
        self.add_spares()
        for name in agy.SPARE_ORDER[1:]:
            self.set_mode(json.dumps({'mode': name}))
            self.assertEqual(agy.read_mode(), (name, None))
            self.assertEqual(agy.choose(name, agy.RUN_MODEL)[:2], (name, 'MODE_' + name.upper()))
            self.homes[name].rename(self.homes[name].with_suffix('.offline'))
        self.calls.clear()
        self.assertEqual(agy.choose('auto')[:2], (agy.DEFAULT, 'AUTO_UNMET29_ALSO_LOW'))
        self.assertEqual(self.probed(), [agy.DEFAULT, agy.SPARE])

    def test_sync_all_and_single_keep_backups_and_never_copy_other_settings(self):
        self.add_spares()
        self.write_settings(agy.DEFAULT, {'permissions': PERMISSIONS, 'theme': 'base'})
        for name in agy.SPARE_ORDER:
            self.write_settings(name, {'theme': name, 'useG1Credits': True})
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(agy.sync_settings(['unmet25']), 0)
        self.assertTrue(agy.spare_settings_ok('unmet25'))
        self.assertFalse(agy.spare_settings_ok())
        self.homes['unmet23'].rename(self.homes['unmet23'].with_suffix('.offline'))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(agy.sync_settings(['--all']), 0)
        self.assertEqual(list(json.loads(out.getvalue())), list(agy.SPARE_ORDER[:-1]))
        self.assertFalse(self.homes['unmet23'].exists())
        for name in agy.SPARE_ORDER[:-1]:
            self.assertTrue(agy.spare_settings_ok(name))
            file = agy.cli_dir(name) / 'settings.json'
            self.assertEqual(json.loads(file.read_text()), {'theme': name, 'permissions': PERMISSIONS, 'useG1Credits': False})
            self.assertTrue(list(file.parent.glob('settings.json.bak-*')))
            if os.name == 'posix':
                self.assertEqual(stat.S_IMODE(file.stat().st_mode), 0o600)
        with contextlib.redirect_stderr(io.StringIO()):
            for args in (['auto'], [agy.DEFAULT], ['unknown'], ['--all', agy.SPARE]):
                self.assertEqual(agy.sync_settings(args), 2)

    @unittest.skipUnless(os.name == 'posix', 'POSIX symlinks')
    def test_sync_all_rejects_link_and_model_provider_but_updates_safe_spares(self):
        self.add_spares()
        target = agy.cli_dir('yuhobuilds') / 'settings.json'
        outside = target.with_suffix('.private')
        target.rename(outside)
        target.symlink_to(outside)
        self.write_settings('unmet25', {'modelProvider': 'api'})
        self.write_settings('unmet23', {})
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(agy.sync_settings(['--all']), 1)
        self.assertTrue(target.is_symlink())
        self.assertEqual(json.loads(outside.read_text()), {'permissions': PERMISSIONS})
        self.assertFalse(agy.spare_settings_ok('yuhobuilds'))
        self.assertFalse(agy.spare_settings_ok('unmet25'))
        self.assertTrue(agy.spare_settings_ok('unmet23'))
        self.assertEqual(agy.choose('auto')[0], 'unmet23')

    def test_login_hides_all_other_homes_and_dropin_includes_each_spare(self):
        self.add_spares()
        with patch.object(agy, 'runs_as_root', return_value=True), patch.object(os, 'execv') as execv:
            for name, home in self.homes.items():
                agy.login([name])
                args = execv.call_args[0][1]
                self.assertEqual([v for v in args if v.startswith('--property=ReadWritePaths=')],
                                 ['--property=ReadWritePaths=' + str(home)])
                self.assertCountEqual([v for v in args if v.startswith('--property=InaccessiblePaths=')],
                                      ['--property=InaccessiblePaths=-' + str(h) for h in self.homes.values() if h != home]
                                      + ['--property=InaccessiblePaths=-/var/lib/synk-argon-77unmet'])
        # CA5: 77unmet is hidden at every login but never joins the rotation or gets its own login.
        self.assertEqual(agy.EXTRA_HIDDEN_HOMES, {'77unmet': Path('/var/lib/synk-argon-77unmet')})
        for names in (agy.ACCOUNTS, agy.ACCOUNT_HOMES, agy.SPARE_ORDER, agy.MODES):
            self.assertNotIn('77unmet', names)
        with patch.object(agy, 'runs_as_root', return_value=True), patch.object(os, 'execv') as execv, \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(agy.login(['77unmet']), 2)
            execv.assert_not_called()
        dropin = Path(__file__).parent / 'production-dropins' / '60-agy-account.conf'
        paths = [line for line in dropin.read_text().splitlines() if line.startswith('ReadWritePaths=')]
        self.assertEqual(paths, ['ReadWritePaths=' + ' '.join('-/var/lib/synk-argon-' + n for n in agy.SPARE_ORDER)])

    def test_auto_keeps_77yuhbs_while_its_quota_is_fine(self):
        self.assertEqual(agy.choose('auto')[:2], ('77yuhbs', 'AUTO_77YUHBS_OK'))
        self.assertEqual(self.probed(), ['77yuhbs'])

    def test_auto_switches_when_weekly_or_five_hour_drops_below_ten_percent(self):
        for weekly, five_hour in ((0.09, 0.9), (0.5, 0.05), (0.0, 0.0)):
            with self.subTest(weekly=weekly, five_hour=five_hour):
                self.calls.clear()
                self.answers['77yuhbs'] = (usage(weekly, five_hour), '77yuhbs@gmail.com', 0)
                self.assertEqual(agy.choose('auto')[:2], ('unmet29', 'AUTO_SWITCH_UNMET29'))
                self.assertEqual(self.probed(), ['77yuhbs', 'unmet29'])

    def test_exactly_ten_percent_is_still_fine(self):
        self.answers['77yuhbs'] = (usage(0.1, 0.1), '77yuhbs@gmail.com', 0)
        self.assertEqual(agy.choose('auto')[0], '77yuhbs')

    def test_failed_77yuhbs_check_counts_as_blocked(self):
        for answer in [('not json', '77yuhbs@gmail.com', 1), (usage(1, 1, status='ERROR'), None, 1),
                       subprocess.TimeoutExpired(['agy'], 60), OSError('exec failed')]:
            with self.subTest(answer=str(answer)[:20]):
                self.answers['77yuhbs'] = answer
                self.assertEqual(agy.choose('auto')[:2], ('unmet29', 'AUTO_SWITCH_UNMET29'))

    def test_nonzero_exit_is_a_failed_check_even_with_usage_json(self):
        # GPT GA2: agy exiting non-zero must not count as a good check, whatever it printed.
        self.answers['77yuhbs'] = (usage(0.9, 0.9), '77yuhbs@gmail.com', 1)
        self.assertEqual(agy.probe('77yuhbs')['error'], 'PROBE_EXIT_1')
        self.assertEqual(agy.choose('auto')[:2], ('unmet29', 'AUTO_SWITCH_UNMET29'))
        self.answers['77yuhbs'] = (usage(0.05, 0.9), '77yuhbs@gmail.com', 0)
        self.answers['unmet29'] = (usage(0.9, 0.9), 'unmet29' + '@gmail.com', 3)
        self.assertEqual(agy.choose('auto')[:2], ('77yuhbs', 'AUTO_UNMET29_NOT_READY'))

    def test_both_low_or_spare_not_ready_keeps_default(self):
        self.answers['77yuhbs'] = (usage(0.05, 0.9), '77yuhbs@gmail.com', 0)
        cases = [((usage(0.05, 0.9), 'unmet29' + '@gmail.com', 0), 'AUTO_UNMET29_ALSO_LOW'),
                 ((usage(0.9, 0.9), agy.ACCOUNTS[agy.DEFAULT]['email'], 0), 'AUTO_UNMET29_NOT_READY'),
                 ((usage(0.9, 0.9), None, 0), 'AUTO_UNMET29_NOT_READY'),
                 (('', None, 1), 'AUTO_UNMET29_NOT_READY')]
        for answer, reason in cases:
            with self.subTest(reason=reason, email=answer[1]):
                self.answers['unmet29'] = answer
                self.assertEqual(agy.choose('auto')[:2], ('77yuhbs', reason))

    def test_spare_needs_identical_permissions_and_no_paid_fallback(self):
        self.answers['77yuhbs'] = (usage(0.05, 0.9), '77yuhbs@gmail.com', 0)
        changed = {'allow': PERMISSIONS['allow'] + ['command(*)'], 'deny': PERMISSIONS['deny']}
        cases = [{'permissions': changed, 'useG1Credits': False},
                 {'permissions': PERMISSIONS, 'useG1Credits': True},
                 {'permissions': PERMISSIONS, 'useG1Credits': 'false'},
                 {'permissions': PERMISSIONS, 'useG1Credits': False, 'modelProvider': 'gemini'}]
        for value in cases:
            with self.subTest(value=sorted(value)):
                self.calls.clear()
                self.write_settings('unmet29', value)
                self.assertEqual(agy.choose('auto')[:2], ('77yuhbs', 'AUTO_UNMET29_SETTINGS_MISMATCH'))
                self.assertEqual(self.probed(), ['77yuhbs'])
        # agy drops useG1Credits while it is the default false (10-22); a missing key is still off.
        self.write_settings('unmet29', {'permissions': PERMISSIONS})
        self.assertEqual(agy.choose('auto')[:2], ('unmet29', 'AUTO_SWITCH_UNMET29'))
        (self.homes['unmet29'] / '.gemini' / 'config' / 'user_config.json').write_text('{"use_ai_credits": true}')
        self.assertEqual(agy.choose('auto')[1], 'AUTO_UNMET29_SETTINGS_MISMATCH')

    def test_spare_must_list_the_run_model(self):
        # 10-22: the old spare signed in fine but `agy models` had no Argon, so a scheduled run on it would fail.
        self.answers['77yuhbs'] = (usage(0.05, 0.9), '77yuhbs@gmail.com', 0)
        for listing, reason in (((NO_ARGON_MODELS, 0), 'AUTO_UNMET29_NO_MODEL'), (('', 1), 'AUTO_UNMET29_NO_MODEL'),
                                ((ARGON_MODELS, 0), 'AUTO_SWITCH_UNMET29')):
            with self.subTest(reason=reason, code=listing[1]):
                self.model_lists['unmet29'] = listing
                self.assertEqual(agy.choose('auto', 'gemini-4-carbon-high')[1], reason)
        self.model_lists['unmet29'] = (NO_ARGON_MODELS, 0)
        self.assertEqual(agy.choose('unmet29', 'gemini-4-carbon-high')[:2], ('77yuhbs', 'MODE_UNMET29_NO_MODEL'))
        self.model_calls.clear()
        self.answers['77yuhbs'] = (usage(0.5, 0.9), '77yuhbs@gmail.com', 0)
        self.assertEqual(agy.choose('auto', 'gemini-4-carbon-high')[0], '77yuhbs')
        self.assertEqual(self.model_calls, [])  # a healthy 77yuhbs needs no model check

    def test_five_hour_window_is_optional_but_weekly_is_not(self):
        # The old spare's real 10-22 /usage had only the weekly window.
        self.answers['77yuhbs'] = (usage(0.05, NO_WINDOW), '77yuhbs@gmail.com', 0)
        self.answers['unmet29'] = (usage(1, NO_WINDOW), 'unmet29' + '@gmail.com', 0)
        self.assertEqual(agy.choose('auto', 'gemini-4-carbon-high')[:2], ('unmet29', 'AUTO_SWITCH_UNMET29'))
        self.answers['77yuhbs'] = (usage(0.5, NO_WINDOW), '77yuhbs@gmail.com', 0)
        self.assertEqual(agy.choose('auto')[:2], ('77yuhbs', 'AUTO_77YUHBS_OK'))
        no_weekly = json.dumps({'status': 'SUCCESS', 'command': {'name': 'usage', 'data': {'groups': [
            {'buckets': [{'id': 'gemini-5h', 'remaining_fraction': 0.9}]}]}}})
        with self.assertRaises(ValueError):
            agy.remaining(no_weekly)
        # GPT 4차 GA1: a 5-hour window that is shown but unreadable is a failed check, not "no window".
        for bad in (None, 'x', 1.5, True):
            with self.subTest(five_hour=bad):
                with self.assertRaises(ValueError):
                    agy.remaining(usage(0.5, bad))
                self.answers['77yuhbs'] = (usage(0.5, bad), '77yuhbs@gmail.com', 0)
                self.assertEqual(agy.probe('77yuhbs')['error'], 'USAGE_BUCKETS_INVALID')

    def test_mode_file(self):
        self.assertEqual(agy.read_mode(), ('auto', None))
        self.set_mode('{"mode": "77yuhbs"}')
        self.assertEqual(agy.choose(agy.read_mode()[0])[:2], ('77yuhbs', 'MODE_77YUHBS'))
        self.assertEqual(self.calls, [])
        self.set_mode('{"mode": "unmet29"}')
        self.answers['unmet29'] = (usage(0.01, 0.01), 'unmet29' + '@gmail.com', 0)
        self.assertEqual(agy.choose(agy.read_mode()[0])[:2], ('unmet29', 'MODE_UNMET29'))
        self.assertEqual(self.probed(), ['unmet29'])
        for text in ('{"mode": "unmet23"}', 'not json', '["auto"]'):
            with self.subTest(text=text):
                self.set_mode(text)
                self.assertEqual(agy.read_mode(), ('77yuhbs', 'MODE_FILE_INVALID'))
        if os.name == 'posix':
            self.set_mode('{"mode": "auto"}')
            os.chmod(self.mode_file, 0o666)
            self.assertEqual(agy.read_mode(), ('77yuhbs', 'MODE_FILE_UNSAFE'))

    def test_usage_parser_is_strict(self):
        for stdout in (usage(True, 0.5), usage(1.5, 0.5), usage(-0.1, 0.5), usage('0.5', 0.5),
                       json.dumps({'status': 'SUCCESS', 'command': {'name': 'quota'}}), '[]'):
            with self.subTest(stdout=stdout[:40]):
                with self.assertRaises((ValueError, TypeError, AttributeError)):
                    agy.remaining(stdout)

    def test_probe_isolates_stdin_environment_and_log(self):
        with patch.dict(os.environ, {'GEMINI_API_KEY': 'SECRET_KEY', 'INVOCATION_ID': INVOCATION}):
            result = agy.probe('unmet29')
        account, args, kwargs = self.calls[0]
        self.assertEqual((account, result['email'], result['healthy']), ('unmet29', 'unmet29' + '@gmail.com', True))
        self.assertEqual(args[:6], [agy.AGY, '-p', '/usage', '--output-format', 'json', '--print-timeout'])
        self.assertIs(kwargs['stdin'], subprocess.DEVNULL)
        self.assertEqual(kwargs['env']['HOME'], str(self.homes['unmet29']))
        self.assertEqual(kwargs['env']['AGY_CLI_DISABLE_AUTO_UPDATE'], 'true')
        self.assertNotIn('GEMINI_API_KEY', kwargs['env'])
        self.assertNotIn('INVOCATION_ID', kwargs['env'])
        self.assertFalse(Path(args[args.index('--log-file') + 1]).exists())

    def launch(self, argv, environ=None):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.object(os, 'execve') as execve, patch.dict(os.environ, environ or {'INVOCATION_ID': INVOCATION}), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = agy.launch(argv)
        return code, execve, stdout.getvalue(), stderr.getvalue()

    def test_launch_records_the_best_spare_and_uses_its_home(self):
        self.add_spares()
        command = [agy.AGY, '--model', agy.RUN_MODEL]
        _, execve, stdout, stderr = self.launch(['synk-argon-ultra-full', '--', *command])
        self.assertEqual(stdout, '')
        self.assertIn('account=yuhobuilds reason=AUTO_SWITCH_YUHOBUILDS', stderr)
        self.assertEqual(execve.call_args[0][2]['HOME'], str(self.homes['yuhobuilds']))
        decision = json.loads((self.status_dir / 'full.agy-account.json').read_text())
        self.assertEqual(decision['account'], 'yuhobuilds')
        self.assertEqual(set(decision['probes']), set(self.homes))
        self.assertNotIn('issue', decision['probes']['yuhobuilds'])
        # CA1: the record keeps why each spare was passed over.
        self.answers['yuhobuilds'] = (usage(0.05, 0.9), agy.ACCOUNTS['yuhobuilds']['email'], 0)
        self.write_settings('unmet25', {'permissions': {}})
        for name in ('unmet29', 'unmet23'):
            self.answers[name] = (usage(0.05, 0.9), agy.ACCOUNTS[name]['email'], 0)
        _, execve, _, stderr = self.launch(['synk-argon-ultra-full', '--', *command])
        self.assertIn('account=77yuhbs reason=AUTO_ALL_SPARES_UNAVAILABLE', stderr)
        self.assertEqual(execve.call_args[0][2]['HOME'], str(self.homes['77yuhbs']))
        decision = json.loads((self.status_dir / 'full.agy-account.json').read_text())
        self.assertEqual({name: decision['probes'][name].get('issue') for name in self.homes},
                         {'77yuhbs': None, 'unmet29': 'ALSO_LOW', 'unmet25': 'SETTINGS_MISMATCH', 'yuhobuilds': 'ALSO_LOW', 'unmet23': 'ALSO_LOW'})
        self.assertEqual(decision['probes']['unmet25'], {'ok': False, 'healthy': False, 'error': 'SETTINGS_MISMATCH', 'issue': 'SETTINGS_MISMATCH'})

    def test_launch_execs_same_command_with_chosen_home_and_records_choice(self):
        command = [agy.AGY, '--input-format', 'stream-json', '--model', 'gemini-4-carbon-high']
        self.answers['77yuhbs'] = (usage(0.04, 0.9), '77yuhbs@gmail.com', 0)
        _, execve, stdout, stderr = self.launch(['synk-argon-ultra-full', '--'] + command)
        path, argv, env = execve.call_args[0]
        self.assertEqual((path, argv, env['HOME']), (agy.AGY, command, str(self.homes['unmet29'])))
        self.assertEqual(stdout, '')
        self.assertIn('account=unmet29 reason=AUTO_SWITCH_UNMET29', stderr)
        record = self.status_dir / 'full.agy-account.json'
        decision = json.loads(record.read_text())
        self.assertEqual((decision['role'], decision['account'], decision['invocationId']), ('full', 'unmet29', INVOCATION))
        self.assertEqual(decision['probes']['77yuhbs']['gemini-weekly'], 0.04)
        self.assertIs(decision['probes']['unmet29']['model'], True)
        if os.name == 'posix':
            self.assertEqual(stat.S_IMODE(record.stat().st_mode), 0o600)
        self.assertEqual([p.name for p in self.status_dir.iterdir()], ['full.agy-account.json'])
        # The same run with a spare that does not list the model stays on 77yuhbs.
        self.model_lists['unmet29'] = (NO_ARGON_MODELS, 0)
        _, execve, _, stderr = self.launch(['synk-argon-ultra-full', '--'] + command)
        self.assertEqual(execve.call_args[0][2]['HOME'], str(self.homes['77yuhbs']))
        self.assertIn('reason=AUTO_UNMET29_NO_MODEL', stderr)

    def test_launch_falls_back_to_default_when_the_chooser_breaks(self):
        with patch.object(agy, 'choose', side_effect=RuntimeError('boom')):
            _, execve, _, stderr = self.launch(['synk-argon-ultra-yt-tt', '--', agy.AGY, '-x'],
                                               environ={'INVOCATION_ID': '../bad'})
        self.assertEqual(execve.call_args[0][2]['HOME'], str(self.homes['77yuhbs']))
        decision = json.loads((self.status_dir / 'yt-tt.agy-account.json').read_text())
        self.assertEqual((decision['account'], decision['reason'], decision['invocationId']),
                         ('77yuhbs', 'LAUNCHER_ERROR', None))
        self.assertIn('reason=LAUNCHER_ERROR', stderr)

    def check_catchup(self, role='full'):
        out = io.StringIO()
        with patch.object(agy, 'runs_as_root', return_value=False), \
                patch.object(agy, 'now', return_value='2026-12-20T04:05:00+00:00'), \
                contextlib.redirect_stdout(out):
            code = agy.main(['agy-account.py', 'catchup-check', role])
        return code, json.loads(out.getvalue())

    def test_catchup_done_today_kst_never_probes(self):
        for status in ('complete', 'no-change'):
            with self.subTest(status=status):
                record = {'status': status, 'completedAt': '2026-12-19T15:00:00+00:00'}
                (self.status_dir / 'full.json').write_text(json.dumps(record))
                with patch.object(agy, 'read_mode', side_effect=AssertionError('unnecessary account check')):
                    self.assertEqual(self.check_catchup(), (10, {'action': 'skip', 'reason': 'ALREADY_DONE_TODAY', 'role': 'full'}))
        self.assertEqual((self.calls, self.model_calls), ([], []))

    def test_catchup_recent_running_never_probes(self):
        for started in ('2026-12-20T12:45:00+09:00', '2026-12-20T02:25:01+00:00'):
            with self.subTest(started=started):
                (self.status_dir / 'full.json').write_text(json.dumps({'status': 'running', 'startedAt': started}))
                self.assertEqual(self.check_catchup(), (10, {'action': 'skip', 'reason': 'ALREADY_RUNNING', 'role': 'full'}))
        self.assertEqual((self.calls, self.model_calls), ([], []))

    def test_catchup_stale_or_invalid_running_probes_before_restart(self):
        for started in ('2026-12-20T02:25:00+00:00', '2026-12-20T02:05:00+00:00', 'bad', None):
            with self.subTest(started=started):
                record = {'status': 'running'}
                if started is not None:
                    record['startedAt'] = started
                (self.status_dir / 'full.json').write_text(json.dumps(record))
                self.calls.clear()
                self.assertEqual(self.check_catchup(), (0, {'action': 'start', 'role': 'full',
                                                           'account': '77yuhbs', 'reason': 'AUTO_77YUHBS_OK'}))
                self.assertEqual(self.probed(), ['77yuhbs'])

    def test_catchup_missing_or_yesterdays_completion_checks_default(self):
        for record in (None, {'status': 'complete', 'completedAt': '2026-12-19T14:59:59Z'}):
            with self.subTest(record=record):
                if record:
                    (self.status_dir / 'full.json').write_text(json.dumps(record))
                self.assertEqual(self.check_catchup(), (0, {'action': 'start', 'role': 'full',
                                                           'account': '77yuhbs', 'reason': 'AUTO_77YUHBS_OK'}))
        self.assertEqual(self.probed(), ['77yuhbs', '77yuhbs'])

    def test_catchup_after_failure_waits_for_recovered_quota_and_model(self):
        (self.status_dir / 'full.json').write_text(json.dumps({'status': 'failed', 'completedAt': '2026-12-19T20:05:00Z'}))
        self.add_spares()
        for name in self.homes:
            self.answers[name] = (usage(0, 0.9), agy.ACCOUNTS[name]['email'], 0)
        self.assertEqual(self.check_catchup(), (11, {'action': 'skip', 'role': 'full', 'reason': 'AUTO_ALL_SPARES_LOW'}))
        self.assertEqual(self.probed(), [agy.DEFAULT, *agy.SPARE_ORDER])
        self.answers['unmet25'] = (usage(1, 1), agy.ACCOUNTS['unmet25']['email'], 0)
        self.assertEqual(self.check_catchup(), (0, {'action': 'start', 'role': 'full', 'account': 'unmet25',
                                                   'reason': 'AUTO_SWITCH_UNMET25'}))
        self.assertIn('unmet25', self.model_calls)

    def test_catchup_bad_mode_skips_before_account_selection(self):
        self.set_mode('not json')
        with patch.object(agy, 'choose') as choose, patch.object(agy, 'probe') as probe:
            result = self.check_catchup()
            choose.assert_not_called()
            probe.assert_not_called()
        self.assertEqual(result, (11, {'action': 'skip', 'role': 'full', 'reason': 'MODE_FILE_INVALID'}))

    def test_catchup_rejects_unavailable_pinned_login(self):
        self.set_mode('{"mode":"unmet29"}')
        self.model_lists['unmet29'] = (NO_ARGON_MODELS, 0)
        self.assertEqual(self.check_catchup(), (11, {'action': 'skip', 'role': 'full', 'reason': 'MODE_UNMET29_NO_MODEL'}))
        self.model_lists['unmet29'] = (ARGON_MODELS, 0)
        self.assertEqual(self.check_catchup(), (0, {'action': 'start', 'role': 'full', 'account': 'unmet29',
                                                   'reason': 'MODE_UNMET29'}))

    def test_catchup_root_starts_only_on_zero_and_propagates_systemctl_exit(self):
        for check_code, expected in [(10, 0), (11, 0), (2, 1), (-9, 1), (0, 7)]:
            with self.subTest(check_code=check_code), patch.object(agy, 'runs_as_root', return_value=True), \
                    patch.object(agy, 'as_run_user', return_value=check_code) as check, \
                    patch.object(Path, 'read_text', side_effect=AssertionError('root read a file')), \
                    patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 7)) as start:
                self.assertEqual(agy.main(['agy-account.py', 'catchup', 'full']), expected)
                check.assert_called_once_with(['catchup-check', 'full'])
                if check_code == 0:
                    start.assert_called_once_with(['/usr/bin/systemctl', 'start', '--no-block',
                                                   'synk-argon-ultra-full.service'], check=False)
                else:
                    start.assert_not_called()

    def test_catchup_requires_root_and_both_commands_reject_bad_roles(self):
        with patch.object(agy, 'runs_as_root', return_value=False), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as exc:
                agy.main(['agy-account.py', 'catchup', 'full'])
            self.assertEqual(exc.exception.code, 2)
        with patch.object(agy, 'runs_as_root', return_value=True), patch.object(agy, 'as_run_user') as check:
            for command in ('catchup-check', 'catchup'):
                for args in ([], ['../full'], ['full-catchup'], ['full', 'extra']):
                    self.assertEqual(agy.main(['agy-account.py', command, *args]), 2)
            check.assert_not_called()

    def test_root_reruns_status_and_sync_as_run_user(self):
        # GPT GA1: as root these would follow paths the run user owns (a settings.json swapped for a link).
        with patch.object(agy, 'runs_as_root', return_value=True), \
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as run:
            for command in (['status', '--usage'], ['sync-settings'], ['catchup-check', 'full']):
                with self.subTest(command=command):
                    run.reset_mock()
                    self.assertEqual(agy.main(['agy-account.py', *command]), 0)
                    args, kwargs = run.call_args
                    self.assertEqual(args[0], [sys.executable, '-I', os.path.abspath(agy.__file__), *command])
                    self.assertEqual((kwargs['user'], kwargs['group'], kwargs['extra_groups'], kwargs['cwd']),
                                     (agy.RUN_USER, agy.RUN_USER, [], '/'))
            run.reset_mock()
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(agy.main(['agy-account.py', 'launch']), 2)
            run.assert_not_called()

    def test_sync_settings_copies_permissions_and_keeps_the_old_file(self):
        old = {'permissions': {'allow': ['command(*)'], 'deny': []}, 'colorScheme': 'dark'}
        self.write_settings('unmet29', old)
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(agy.sync_settings([]), 0)
        settings_dir = self.homes['unmet29'] / '.gemini' / 'antigravity-cli'
        now = json.loads((settings_dir / 'settings.json').read_text())
        self.assertEqual(now, {'permissions': PERMISSIONS, 'colorScheme': 'dark', 'useG1Credits': False})
        backup, = settings_dir.glob('settings.json.bak-*')
        self.assertEqual(json.loads(backup.read_text()), old)
        self.assertTrue(agy.spare_settings_ok())
        self.write_settings('77yuhbs', {'permissions': PERMISSIONS, 'modelProvider': 'gemini'})
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(agy.sync_settings([]), 1)
        self.assertEqual(json.loads((settings_dir / 'settings.json').read_text()), now)

    def test_two_syncs_in_one_second_keep_both_old_files(self):
        # GPT 2차 GA1: the second backup must not replace the first one.
        class Fixed(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime.datetime(2026, 10, 22, 7, 0, 0, tzinfo=datetime.timezone.utc)
        settings_dir = self.homes['unmet29'] / '.gemini' / 'antigravity-cli'
        first = {'permissions': {'allow': ['command(a)'], 'deny': []}}
        self.write_settings('unmet29', first)
        with patch.object(agy, 'datetime', types.SimpleNamespace(datetime=Fixed, timezone=datetime.timezone)), \
                contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(agy.sync_settings([]), 0)
            self.assertEqual(agy.sync_settings([]), 0)
        backups = sorted(settings_dir.glob('settings.json.bak-*'))
        self.assertEqual([p.name for p in backups], ['settings.json.bak-20261022T070000Z', 'settings.json.bak-20261022T070000Z-2'])
        self.assertEqual(json.loads(backups[0].read_text()), first)

    def test_status_survives_settings_that_are_not_objects(self):
        # GPT 2차 GA2: status is how a broken settings file gets noticed, so it must still print.
        for text in ('[]', 'null', '{"permissions": []}'):
            with self.subTest(text=text):
                (self.homes['unmet29'] / '.gemini' / 'antigravity-cli' / 'settings.json').write_text(text)
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    self.assertEqual(agy.status([]), 0)
                value = json.loads(out.getvalue())
                self.assertEqual((value['spareSettingsOk'], value['accounts']['unmet29']['permissionsSha256']), (False, None))
                self.assertIsNotNone(value['accounts']['77yuhbs']['permissionsSha256'])

    def test_login_hides_the_other_home_and_keeps_only_safe_values(self):
        with patch.object(agy, 'runs_as_root', return_value=True), patch.object(os, 'execv') as execv, \
                patch.dict(os.environ, {'TERM': 'xterm-256color'}):
            agy.login(['unmet29', '203.0.113.5 50000 10.77.0.3 22'])
            path, argv = execv.call_args[0]
            self.assertEqual((path, argv[0], argv[-1]), ('/usr/bin/systemd-run', '/usr/bin/systemd-run', agy.AGY))
            for item in ('--unit=synk-argon-unmet29-login', '--uid=' + agy.RUN_USER, '--pty',
                         '--property=ReadWritePaths=' + str(self.homes['unmet29']),
                         '--property=InaccessiblePaths=-' + str(self.homes['77yuhbs']),
                         '--property=InaccessiblePaths=-/var/lib/synk-argon-unmet25',
                         'HOME=' + str(self.homes['unmet29']), 'SSH_CONNECTION=203.0.113.5 50000 10.77.0.3 22',
                         'AGY_CLI_DISABLE_AUTO_UPDATE=true', 'TERM=xterm-256color'):
                self.assertIn(item, argv)
            execv.reset_mock()
            agy.login(['77yuhbs', 'x; rm -rf /'])
            argv = execv.call_args[0][1]
            self.assertIn('--property=InaccessiblePaths=-' + str(self.homes['unmet29']), argv)
            self.assertIn('--property=InaccessiblePaths=-/var/lib/synk-argon-77unmet', argv)
            self.assertIn('--property=InaccessiblePaths=-/var/lib/synk-argon-unmet25', argv)
            self.assertIn('SSH_CONNECTION=', argv)
            execv.reset_mock()
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(agy.login(['unmet23']), 2)
            execv.assert_not_called()
        with patch.object(agy, 'runs_as_root', return_value=False), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit):
                agy.login(['unmet29'])

    def test_launch_refuses_unknown_unit_or_command_without_exec(self):
        for argv in (['synk-argon-ultra-smoke', '--', agy.AGY], ['synk-argon-ultra-full', agy.AGY],
                     ['synk-argon-ultra-full', '--', '/bin/sh', '-c', 'id'], []):
            with self.subTest(argv=argv):
                code, execve, _, _ = self.launch(argv)
                self.assertEqual(code, 2)
                execve.assert_not_called()


if __name__ == '__main__':
    unittest.main(verbosity=2)
