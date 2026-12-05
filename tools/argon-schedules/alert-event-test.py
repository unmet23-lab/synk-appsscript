#!/usr/bin/env python3
"""Offline notification safety tests. No metadata, Logging, or systemd calls."""
import contextlib
import copy
import importlib.util
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest import mock

SPEC = importlib.util.spec_from_file_location('alert_event', Path(__file__).with_name('alert-event.py'))
alert = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(alert)


class AlertTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / 'alerts'
        self.state = Path(self.temp.name) / 'run-status'
        self.patchers = [mock.patch.object(alert, 'ROOT', self.root),
                         mock.patch.object(alert, 'RUN_STATE', self.state),
                         mock.patch.object(alert, 'RUN_UID', os.getuid() if hasattr(os, 'getuid') else 0)]
        for patcher in self.patchers:
            patcher.start()
        # POSIX integration runs as root on the deployment host. Local non-root
        # runs check the same permission rules against their own test owner.
        if os.name == 'posix' and os.getuid() != 0:
            original = alert.check_private
            def local_owner(path, directory=False, uid=0):
                return original(path, directory=directory, uid=os.getuid() if uid == 0 else uid)
            owner_patch = mock.patch.object(alert, 'check_private', side_effect=local_owner)
            owner_patch.start()
            self.patchers.append(owner_patch)
        alert.private_dir(self.root)
        alert.private_dir(self.root / 'outbox')
        alert.private_dir(self.root / 'ack')
        self.state.mkdir(mode=0o700)
        self.unit = 'synk-argon-ultra-yt-tt.service'
        self.properties = {'Result': 'exit-code', 'ExecMainStatus': '1', 'ExecMainCode': '1',
                           'InvocationID': '0123456789abcdef' * 2, 'ActiveState': 'failed'}

    def tearDown(self):
        for patcher in reversed(self.patchers):
            patcher.stop()
        self.temp.cleanup()

    def capture(self, unit=None):
        with mock.patch.object(alert, 'show_unit', return_value=self.properties):
            identifier = alert.capture(unit or self.unit)
        return identifier, self.root / 'outbox' / (identifier + '.json')

    def test_unit_injection_never_reaches_subprocess(self):
        with mock.patch.object(alert.subprocess, 'run') as run:
            for value in ('other.service', '--all', '../../a', self.unit + '; id', self.unit + '\nsecret'):
                with self.assertRaises(alert.SafeFailure):
                    alert.show_unit(value)
            run.assert_not_called()

    def test_freeform_state_and_body_never_enter_queue(self):
        secret = 'SECRET_TOKEN_DO_NOT_TRANSMIT'
        source = {'role': 'yt-tt', 'status': 'failed', 'error': secret,
                  'response': secret, 'revisionId': secret, 'token': secret}
        alert.atomic_new(self.state / 'yt-tt.json', source)
        identifier, path = self.capture()
        event = alert.read_json(path)
        self.assertEqual(event['error'], 'RUN_CHECK_FAILED')
        self.assertNotIn(secret, path.read_text())
        self.assertEqual(set(event), alert.KEYS)
        self.assertEqual(event['eventId'], identifier)

    def test_known_error_and_test_scope(self):
        alert.atomic_new(self.state / 'yt-tt.json', {'role': 'yt-tt', 'status': 'failed', 'error': 'DOC_SHA_MISMATCH'})
        _, path = self.capture()
        self.assertEqual(alert.read_json(path)['error'], 'DOC_SHA_MISMATCH')
        _, test_path = self.capture('synk-argon-alert-test.service')
        event = alert.read_json(test_path)
        self.assertEqual(event['role'], 'alert-test')
        self.assertIs(event['test'], True)
        self.assertEqual(event['testId'], 'SYNK_ARGON_ALERT_TEST_20261018')
        event['test'] = False
        with self.assertRaises(alert.SafeFailure):
            alert.validate_event(event)

    def test_previous_invocation_error_is_not_reported_as_current_failure(self):
        invocation = self.properties['InvocationID']
        alert.atomic_new(self.state / 'yt-tt.json', {'role': 'yt-tt', 'status': 'failed',
                         'invocationId': invocation, 'error': 'DOC_SHA_MISMATCH'})
        self.assertEqual(alert.error_code('yt-tt', invocation), 'DOC_SHA_MISMATCH')
        self.assertEqual(alert.error_code('yt-tt', 'f' * 32), 'RUN_STATE_UNAVAILABLE')

    def test_queue_mutations_and_extra_content_are_rejected(self):
        _, path = self.capture()
        valid = alert.read_json(path)
        for key, value in [('response', 'secret'), ('unit', 'x.service'), ('error', 'SECRET'),
                           ('testId', 'arbitrary'), ('eventId', 'a' * 64), ('execMainStatus', True)]:
            event = copy.deepcopy(valid)
            event[key] = value
            path.write_text(json.dumps(event), encoding='utf-8')
            with mock.patch.object(alert, 'send') as send:
                result = alert.drain()
                self.assertEqual(result['rejected'], 1)
                send.assert_not_called()
            self.assertTrue(path.exists())

    def test_failed_delivery_retries_same_event_and_ack_prevents_resend(self):
        identifier, path = self.capture()
        original = path.read_bytes()
        with mock.patch.object(alert, 'send', side_effect=alert.SafeFailure('HTTP_FAILED')) as send:
            self.assertEqual(alert.drain()['retained'], 1)
            send.assert_called_once()
        self.assertEqual(path.read_bytes(), original)
        self.assertFalse(alert.acknowledged(identifier))
        with mock.patch.object(alert, 'send') as send:
            self.assertEqual(alert.drain()['delivered'], 1)
            send.assert_called_once()
            self.assertTrue(alert.acknowledged(identifier))
            self.capture()
            self.assertEqual(alert.drain()['delivered'], 0)
            self.assertEqual(send.call_count, 1)
        self.assertFalse(path.exists())

    def test_ack_after_remote_success_before_unlink_recovers_without_send(self):
        identifier, path = self.capture()
        alert.atomic_new(self.root / 'ack' / path.name, {'eventId': identifier, 'deliveredAt': alert.utc_now()})
        with mock.patch.object(alert, 'send') as send:
            self.assertEqual(alert.drain()['alreadyAcknowledged'], 1)
            send.assert_not_called()
        self.assertFalse(path.exists())

    def test_symlink_or_hardlink_queue_is_not_sent(self):
        _, path = self.capture()
        alias = self.root / 'duplicate'
        os.link(path, alias)
        with mock.patch.object(alert, 'send') as send:
            self.assertEqual(alert.drain()['rejected'], 1)
            send.assert_not_called()
        alias.unlink()
        target = self.root / 'target.json'
        path.replace(target)
        try:
            path.symlink_to(target)
        except OSError:
            self.skipTest('Local OS does not permit symlink creation; hardlink case passed')
        with mock.patch.object(alert, 'send') as send:
            self.assertEqual(alert.drain()['rejected'], 1)
            send.assert_not_called()

    def test_http_contract_fixed_destination_and_token_only_in_header(self):
        _, path = self.capture()
        event = alert.read_json(path)
        token = 'private-metadata-access-token'
        missing = Path(self.temp.name) / 'no-logging-sa.json'
        with mock.patch.object(alert, 'LOGGING_SA', missing), \
                mock.patch.object(alert.subprocess, 'run') as run, \
                mock.patch.object(alert, 'request_json', side_effect=[{'access_token': token}, {}]) as request:
            alert.send(event)
        run.assert_not_called()
        self.assertEqual(request.call_count, 2)
        self.assertEqual(request.call_args_list[0].args, (alert.METADATA_URL, {'Metadata-Flavor': 'Google'}))
        url, headers, encoded = request.call_args_list[1].args
        self.assertEqual(url, alert.LOGGING_URL)
        self.assertEqual(headers['Authorization'], 'Bearer ' + token)
        payload = json.loads(encoded)
        self.assertNotIn(token, encoded.decode())
        self.assertIs(payload['partialSuccess'], False)
        self.assertEqual(payload['entries'][0]['insertId'], event['eventId'])
        self.assertEqual(payload['entries'][0]['jsonPayload'], event)
        self.assertEqual(payload['resource'], {'type': 'global', 'labels': {'project_id': 'synk-bake-unmet27'}})

    def test_metadata_fallback_rejects_bad_token(self):
        missing = Path(self.temp.name) / 'no-logging-sa.json'
        for bad in ('', 'a b', 'a\nb', 'x' * 8193, None, 'tok\x00en', 'tok\x7fen', 'tok\ten', 't\u00f6k', 'tok\u3000en'):
            with mock.patch.object(alert, 'LOGGING_SA', missing), \
                    mock.patch.object(alert, 'request_json', return_value={'access_token': bad}):
                with self.assertRaises(alert.SafeFailure) as caught:
                    alert.fetch_token()
            self.assertEqual(str(caught.exception), 'METADATA_TOKEN_INVALID')

    # --- synk-auto-1: logging service-account key via sa-token.mjs ---

    def sa_layout(self):
        base = Path(self.temp.name) / 'sa'
        base.mkdir(mode=0o700)
        key = base / 'logging-sa.json'
        key.write_text('{"private_key":"SECRET_KEY_MATERIAL"}', encoding='utf-8')
        os.chmod(key, 0o600)
        script = base / 'sa-token.mjs'
        script.write_text('// token printer\n', encoding='utf-8')
        os.chmod(script, 0o755)
        owner = os.getuid() if hasattr(os, 'getuid') else 0
        patches = [mock.patch.object(alert, 'LOGGING_SA', key), mock.patch.object(alert, 'SA_TOKEN', script),
                   mock.patch.object(alert, 'NODE_BIN', base / 'missing-node'),
                   mock.patch.object(alert, 'TOKEN_OWNER_UID', owner)]
        for patcher in patches:
            patcher.start()
            self.addCleanup(patcher.stop)
        return key, script

    @staticmethod
    def completed(code=0, stdout=b'', stderr=b''):
        return alert.subprocess.CompletedProcess(args=[], returncode=code, stdout=stdout, stderr=stderr)

    def test_logging_sa_token_used_only_in_header_and_metadata_not_called(self):
        _, script = self.sa_layout()
        _, path = self.capture()
        event = alert.read_json(path)
        token = 'ya29.private-sa-access-token'
        fallback = self.fake_node('path-node')
        with mock.patch.object(alert.shutil, 'which', return_value=str(fallback)) as which, \
                mock.patch.object(alert.subprocess, 'run',
                                  return_value=self.completed(stdout=(token + '\n').encode())) as run, \
                mock.patch.object(alert, 'request_json', return_value={}) as request:
            alert.send(event)
        which.assert_called_once_with('node', path=alert.TOKEN_ENV['PATH'])
        run.assert_called_once()
        command = run.call_args.args[0]
        self.assertEqual(command, [str(fallback.resolve()), str(script)])
        kwargs = run.call_args.kwargs
        self.assertEqual(kwargs['timeout'], 45)
        self.assertIs(kwargs['check'], False)
        self.assertTrue(kwargs['capture_output'])
        self.assertNotIn('text', kwargs)
        self.assertEqual(kwargs['env'], {'PATH': '/opt/synk-auto/bin:/usr/bin:/bin', 'LANG': 'C.UTF-8',
                                         'SYNK_LOGGING_SA_FILE': str(alert.LOGGING_SA)})
        self.assertEqual(request.call_count, 1)
        for call in request.call_args_list:
            self.assertNotEqual(call.args[0], alert.METADATA_URL)
        url, headers, encoded = request.call_args.args
        self.assertEqual(url, alert.LOGGING_URL)
        self.assertEqual(headers['Authorization'], 'Bearer ' + token)
        self.assertNotIn(token, encoded.decode())
        self.assertEqual(json.loads(encoded)['resource'], {'type': 'global', 'labels': {'project_id': 'synk-bake-unmet27'}})

    def test_bundled_node_is_preferred_when_present(self):
        _, script = self.sa_layout()
        node = Path(self.temp.name) / 'sa' / 'node'
        node.write_text('', encoding='utf-8')
        os.chmod(node, 0o755)
        with mock.patch.object(alert, 'NODE_BIN', node), \
                mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
            self.assertEqual(alert.fetch_token(), 'tok')
        self.assertEqual(run.call_args.args[0], [str(node.resolve()), str(script)])

    def test_sa_token_failure_or_malformed_token_is_safe_failure_without_secret(self):
        self.sa_layout()
        node_patch = mock.patch.object(alert, 'NODE_BIN', self.fake_node())
        node_patch.start()
        self.addCleanup(node_patch.stop)
        secret = 'ya29.SECRET_LEAK'
        raw = secret.encode()
        cases = [(self.completed(1, stdout=raw, stderr=b'boom ' + raw), 'SA_TOKEN_FAILED'),
                 # GA3: undecodable stderr bytes are never decoded; a failure stays a fixed code.
                 (self.completed(1, stdout=b'', stderr=b'\xff\xfe'), 'SA_TOKEN_FAILED'),
                 (self.completed(0, stdout=b'\xff\xfe' + raw), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout='t\u00f6k'.encode()), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=None), 'SA_TOKEN_INVALID'),
                 # GA4: NUL and control characters inside the token are refused.
                 (self.completed(0, stdout=b'tok\x00en\n'), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=b'tok\x1ben'), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=raw + b'\nsecond-line'), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=raw + b' extra'), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=b'   \n'), 'SA_TOKEN_INVALID'),
                 (self.completed(0, stdout=b'x' * 8193), 'SA_TOKEN_INVALID')]
        for result, code in cases:
            with mock.patch.object(alert.subprocess, 'run', return_value=result), \
                    mock.patch.object(alert, 'request_json') as request:
                with self.assertRaises(alert.SafeFailure) as caught:
                    alert.fetch_token()
                request.assert_not_called()
            self.assertEqual(str(caught.exception), code)
            self.assertNotIn('SECRET', repr(caught.exception))
        with mock.patch.object(alert.subprocess, 'run', side_effect=alert.subprocess.TimeoutExpired(['node'], 45)):
            with self.assertRaises(alert.SafeFailure) as caught:
                alert.fetch_token()
        self.assertEqual(str(caught.exception), 'SA_TOKEN_FAILED')

    def test_symlinked_logging_sa_is_refused_without_running_node(self):
        key, _ = self.sa_layout()
        real = key.with_name('real-sa.json')
        key.replace(real)
        try:
            key.symlink_to(real)
        except OSError:
            self.skipTest('Local OS does not permit symlink creation')
        with mock.patch.object(alert.subprocess, 'run') as run, mock.patch.object(alert, 'request_json') as request:
            with self.assertRaises(alert.SafeFailure):
                alert.fetch_token()
            run.assert_not_called()
            request.assert_not_called()
        # A dangling symlink must not silently fall back to the metadata server either.
        real.unlink()
        with mock.patch.object(alert.subprocess, 'run') as run, mock.patch.object(alert, 'request_json') as request:
            with self.assertRaises((alert.SafeFailure, OSError)):
                alert.fetch_token()
            run.assert_not_called()
            request.assert_not_called()

    def test_unsafe_sa_token_script_is_refused(self):
        _, script = self.sa_layout()
        alias = script.with_name('alias.mjs')
        os.link(script, alias)
        with mock.patch.object(alert.subprocess, 'run') as run:
            with self.assertRaises(alert.SafeFailure) as caught:
                alert.fetch_token()
            run.assert_not_called()
        self.assertEqual(str(caught.exception), 'SA_TOKEN_UNSAFE')
        alias.unlink()
        if os.name == 'posix':
            os.chmod(script, 0o777)
            with mock.patch.object(alert.subprocess, 'run') as run:
                with self.assertRaises(alert.SafeFailure) as caught:
                    alert.fetch_token()
                run.assert_not_called()
            self.assertEqual(str(caught.exception), 'SA_TOKEN_UNSAFE')
            os.chmod(script, 0o755)
            with mock.patch.object(alert, 'TOKEN_OWNER_UID', 0 if os.getuid() else 65534):
                with mock.patch.object(alert.subprocess, 'run') as run:
                    with self.assertRaises(alert.SafeFailure):
                        alert.fetch_token()
                    run.assert_not_called()
        script.unlink()
        with mock.patch.object(alert.subprocess, 'run') as run:
            with self.assertRaises(alert.SafeFailure) as caught:
                alert.fetch_token()
            run.assert_not_called()
        self.assertEqual(str(caught.exception), 'SA_TOKEN_UNSAFE')

    def fake_node(self, name='node'):
        node = Path(self.temp.name) / 'sa' / name
        node.write_text('', encoding='utf-8')
        os.chmod(node, 0o755)
        return node

    def assert_node_refused(self, **patches):
        with contextlib.ExitStack() as stack:
            for name, value in patches.items():
                stack.enter_context(mock.patch.object(alert, name, value))
            run = stack.enter_context(mock.patch.object(alert.subprocess, 'run'))
            request = stack.enter_context(mock.patch.object(alert, 'request_json'))
            with self.assertRaises(alert.SafeFailure) as caught:
                alert.fetch_token()
            run.assert_not_called()
            request.assert_not_called()
        self.assertEqual(str(caught.exception), 'NODE_BIN_UNSAFE')

    def test_logging_sa_owner_check_uses_token_owner_uid(self):
        key, _ = self.sa_layout()
        node = self.fake_node()
        seen = []
        current = alert.check_private
        def spy(path, directory=False, uid=0):
            seen.append((path, uid))
            return current(path, directory=directory, uid=uid)
        with mock.patch.object(alert, 'NODE_BIN', node), mock.patch.object(alert, 'check_private', side_effect=spy), \
                mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')):
            self.assertEqual(alert.fetch_token(), 'tok')
        self.assertEqual(seen, [(key, alert.TOKEN_OWNER_UID)])

    def test_node_bin_hardlink_is_refused(self):
        self.sa_layout()
        node = self.fake_node()
        os.link(node, node.with_name('node-alias'))
        self.assert_node_refused(NODE_BIN=node)

    def test_node_bin_dangling_symlink_is_refused(self):
        self.sa_layout()
        link = Path(self.temp.name) / 'sa' / 'node-link'
        try:
            link.symlink_to(Path(self.temp.name) / 'sa' / 'node-gone')
        except OSError:
            self.skipTest('Local OS does not permit symlink creation')
        self.assert_node_refused(NODE_BIN=link)

    def test_missing_node_bin_never_runs_unverified_path_node(self):
        self.sa_layout()
        # No node on the fixed PATH at all: refuse instead of running the bare name 'node'.
        with mock.patch.object(alert.shutil, 'which', return_value=None) as which:
            self.assert_node_refused()
        which.assert_called_once_with('node', path=alert.TOKEN_ENV['PATH'])
        # A PATH node that is hardlinked elsewhere gets the same check as the bundled node.
        fallback = self.fake_node('path-node')
        os.link(fallback, fallback.with_name('path-node-alias'))
        with mock.patch.object(alert.shutil, 'which', return_value=str(fallback)):
            self.assert_node_refused()
        # A PATH entry that has vanished between lookup and check is refused too.
        with mock.patch.object(alert.shutil, 'which', return_value=str(fallback.with_name('vanished'))):
            self.assert_node_refused()

    def posix_lstat(self, overrides):
        """Report POSIX type/owner/mode for chosen paths so the POSIX branch runs on any host.

        An override is (mode, uid) for a regular file or (kind, mode, uid) for any file type.
        """
        original = Path.lstat
        def fake(path, *args, **kwargs):
            override = overrides.get(str(path))
            if override is None:
                return original(path, *args, **kwargs)
            kind, mode, uid = override if len(override) == 3 else (stat.S_IFREG, *override)
            try:
                fields = list(original(path, *args, **kwargs)[:10])
            except OSError:
                fields = [0, 1, 1, 1, 0, 0, 0, 0, 0, 0]
            fields[0] = kind | mode
            fields[4] = uid
            return os.stat_result(fields)
        return mock.patch.object(Path, 'lstat', autospec=True, side_effect=fake)

    @staticmethod
    def trusted_parents(*paths):
        """Every ancestor directory as a root-owned 0o755 POSIX directory."""
        return {str(parent): (stat.S_IFDIR, 0o755, 0) for path in paths for parent in Path(path).parents}

    def test_node_bin_posix_owner_and_write_bits_are_refused(self):
        _, script = self.sa_layout()
        node = self.fake_node()
        owner = alert.TOKEN_OWNER_UID
        other = owner + 1
        for fallback in (False, True):
            def layout(mode, uid):
                return {**self.trusted_parents(script, node),
                        str(script): (0o755, owner), str(node): (mode, uid)}
            patches = {'NODE_BIN': node.with_name('absent')} if fallback else {'NODE_BIN': node}
            with mock.patch.object(alert, 'IS_POSIX', True), \
                    mock.patch.object(alert.shutil, 'which', return_value=str(node)):
                for mode, uid in ((0o775, owner), (0o757, owner), (0o777, owner), (0o755, other)):
                    with self.posix_lstat(layout(mode, uid)):
                        self.assert_node_refused(**patches)
                with self.posix_lstat(layout(0o755, owner)), mock.patch.dict(alert.__dict__, patches), \
                        mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
                    self.assertEqual(alert.fetch_token(), 'tok')
                self.assertEqual(run.call_args.args[0], [str(node), str(script)])

    def test_node_bin_untrusted_parent_dir_is_refused(self):
        """GA1: a writable ancestor directory would let a non-root account swap node after the check."""
        self.assertNotIn('/usr/local/bin', alert.TOKEN_ENV['PATH'].split(':'))
        self.assertEqual(alert.TOKEN_ENV['PATH'], '/opt/synk-auto/bin:/usr/bin:/bin')
        _, script = self.sa_layout()
        owner = alert.TOKEN_OWNER_UID
        # Kept apart from the key directory so only the node path's ancestors change below.
        base = Path(self.temp.name) / 'opt'
        bin_dir = base / 'bin'
        bin_dir.mkdir(mode=0o755, parents=True)
        node = bin_dir / 'node'
        node.write_text('', encoding='utf-8')
        os.chmod(node, 0o755)
        DIR, LNK = stat.S_IFDIR, stat.S_IFLNK

        def layout(**dirs):
            entries = {**self.trusted_parents(script, node),
                       str(script): (0o755, owner), str(node): (0o755, owner)}
            for where, value in dirs.items():
                entries[str({'bin': bin_dir, 'base': base}[where])] = value
            return entries

        refused = [{'bin': (DIR, 0o775, 0)},            # group-writable, like a loose /usr/local/bin
                   {'bin': (DIR, 0o777, 0)},            # other-writable, not sticky
                   {'bin': (DIR, 0o755, 1000)},         # owned by a non-root account
                   {'base': (DIR, 0o777, 0)},           # a writable grandparent can swap bin itself
                   {'base': (DIR, 0o755, 1000)},
                   {'bin': (stat.S_IFREG, 0o755, 0)},   # an ancestor that is not a directory
                   {'base': (DIR, 0o1777, 1000)},       # sticky but owned by a non-root account
                   {'base': (DIR, 0o1777, 0), 'bin': (DIR, 0o755, owner + 1000)}]  # sticky, foreign child
        trusted = [{},                                   # plain 0o755 root chain
                   {'base': (DIR, 0o1777, 0), 'bin': (DIR, 0o755, owner)}]  # /tmp-like sticky parent
        for fallback in (False, True):
            patches = {'NODE_BIN': base / 'absent'} if fallback else {'NODE_BIN': node}
            with mock.patch.object(alert, 'IS_POSIX', True), \
                    mock.patch.object(alert.shutil, 'which', return_value=str(node)):
                for dirs in refused:
                    with self.subTest(fallback=fallback, refused=dirs), self.posix_lstat(layout(**dirs)):
                        self.assert_node_refused(**patches)
                for dirs in trusted:
                    with self.subTest(fallback=fallback, trusted=dirs), self.posix_lstat(layout(**dirs)), \
                            mock.patch.dict(alert.__dict__, patches), \
                            mock.patch.object(alert.subprocess, 'run',
                                              return_value=self.completed(stdout=b'tok')) as run:
                        self.assertEqual(alert.fetch_token(), 'tok')
                        self.assertEqual(run.call_args.args[0], [str(node), str(script)])

        # The key file and the token script get the same ancestor check with their own codes.
        key = alert.LOGGING_SA
        with mock.patch.object(alert, 'IS_POSIX', True), mock.patch.object(alert, 'NODE_BIN', node):
            with self.posix_lstat({**layout(), str(key.parent): (DIR, 0o777, 0)}), \
                    mock.patch.object(alert.subprocess, 'run') as run:
                with self.assertRaises(alert.SafeFailure) as caught:
                    alert.fetch_token()
                run.assert_not_called()
            self.assertEqual(str(caught.exception), 'UNSAFE_PATH')
            self.assertEqual(script.parent, key.parent)
            with self.posix_lstat(layout()), mock.patch.object(alert, 'walk_trusted',
                                                              wraps=alert.walk_trusted) as spy, \
                    mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')):
                self.assertEqual(alert.fetch_token(), 'tok')
            checked = [(Path(call.args[0]), call.args[1]) for call in spy.call_args_list]
            self.assertIn((key, 'UNSAFE_PATH'), checked)
            self.assertIn((script, 'SA_TOKEN_UNSAFE'), checked)
            self.assertIn((node, 'NODE_BIN_UNSAFE'), checked)

    def test_node_bin_symlink_chain_checks_every_hop(self):
        """Each symlink hop and the directories it crosses are checked; loops and deep chains are refused."""
        base = Path(self.temp.name)
        owner = alert.TOKEN_OWNER_UID
        DIR, LNK = stat.S_IFDIR, stat.S_IFLNK
        real_dir, hop_dir, link_dir = base / 'real', base / 'hop', base / 'link'
        for directory in (real_dir, hop_dir, link_dir):
            directory.mkdir()
        target = real_dir / 'node'
        target.write_text('', encoding='utf-8')
        hop, link = hop_dir / 'node-current', link_dir / 'node'
        try:
            # Relative link text, as a versioned node install would use.
            hop.symlink_to(Path('..', 'real', 'node'))
            link.symlink_to(Path('..', 'hop', 'node-current'))
        except OSError:
            self.skipTest('Local OS does not permit symlink creation')

        def layout(**changes):
            entries = {**self.trusted_parents(target, hop, link),
                       str(target): (0o755, owner), str(hop): (LNK, 0o777, owner), str(link): (LNK, 0o777, owner)}
            names = {'hop_dir': hop_dir, 'hop': hop, 'link': link, 'real_dir': real_dir}
            entries.update({str(names[name]): value for name, value in changes.items()})
            return entries

        with mock.patch.object(alert, 'IS_POSIX', True):
            with self.posix_lstat(layout()):
                self.assertEqual(alert.check_root_executable(link, 'NODE_BIN_UNSAFE', follow=True), target)
            for changes in ({'hop_dir': (DIR, 0o777, 0)},        # middle hop sits in a writable directory
                            {'hop_dir': (DIR, 0o755, 1000)},
                            {'hop': (LNK, 0o777, owner + 1000)},  # middle link owned by another account
                            {'link': (LNK, 0o777, owner + 1000)},
                            {'real_dir': (DIR, 0o775, 0)}):       # final target in a writable directory
                with self.subTest(changes=changes), self.posix_lstat(layout(**changes)):
                    with self.assertRaises(alert.SafeFailure) as caught:
                        alert.check_root_executable(link, 'NODE_BIN_UNSAFE', follow=True)
                    self.assertEqual(str(caught.exception), 'NODE_BIN_UNSAFE')
            # A loop between two links and a chain deeper than MAX_LINK_DEPTH are refused.
            loop_a, loop_b = link_dir / 'loop-a', link_dir / 'loop-b'
            loop_a.symlink_to(loop_b.name)
            loop_b.symlink_to(loop_a.name)
            chain = [link_dir / ('deep-%d' % index) for index in range(alert.MAX_LINK_DEPTH + 2)]
            for here, there in zip(chain, chain[1:]):
                here.symlink_to(there.name)
            chain[-1].symlink_to(Path('..', 'real', 'node'))
            links = {str(path): (LNK, 0o777, owner) for path in [loop_a, loop_b, *chain]}
            with self.posix_lstat({**layout(), **links}):
                for start in (loop_a, chain[0]):
                    with self.subTest(start=start.name), self.assertRaises(alert.SafeFailure) as caught:
                        alert.check_root_executable(start, 'NODE_BIN_UNSAFE', follow=True)
                    self.assertEqual(str(caught.exception), 'NODE_BIN_UNSAFE')
                # One hop fewer than the limit still resolves.
                self.assertEqual(alert.walk_trusted(chain[2], 'NODE_BIN_UNSAFE', follow_final=True), target)

    @contextlib.contextmanager
    def virtual_tree(self, entries, links):
        """A POSIX tree that exists only in lstat/readlink, so link layouts run on any host.

        entries maps a path to an lstat override; links maps a symlink path to its raw link text.
        """
        original = os.readlink
        def fake_readlink(path, *args, **kwargs):
            raw = links.get(str(path))
            return raw if raw is not None else original(path, *args, **kwargs)
        LNK = stat.S_IFLNK
        overrides = {**entries, **{where: entries.get(where, (LNK, 0o777, 0)) for where in links}}
        with mock.patch.object(alert, 'IS_POSIX', True), self.posix_lstat(overrides), \
                mock.patch.object(alert.os, 'readlink', side_effect=fake_readlink):
            yield

    def test_node_under_root_owned_symlinked_directory_is_trusted(self):
        """GA1: /opt/synk-auto/bin -> /opt/node-v22/bin and /bin -> usr/bin are normal root layouts."""
        _, script = self.sa_layout()
        owner = alert.TOKEN_OWNER_UID
        DIR, LNK = stat.S_IFDIR, stat.S_IFLNK
        root = Path(self.temp.name) / 'virtual'
        opt = root / 'opt'
        bundled_link, bundled_real = opt / 'synk-auto' / 'bin', opt / 'node-v22' / 'bin'
        usr_link, usr_real = root / 'bin', root / 'usr' / 'bin'
        cases = {'bundled': (bundled_link / 'node', bundled_real / 'node', bundled_link, str(bundled_real)),
                 'usr-merge': (usr_link / 'node', usr_real / 'node', usr_link, 'usr/bin')}

        def tree(name, changes=None):
            path, real, link, raw = cases[name]
            entries = {**self.trusted_parents(script, real, link),
                       str(script): (0o755, owner), str(real.parent): (DIR, 0o755, 0),
                       str(real): (0o755, owner), str(link): (LNK, 0o777, 0)}
            entries.update({str(where): value for where, value in (changes or {}).items()})
            return self.virtual_tree(entries, {str(link): raw})

        for name, (path, real, link, _) in cases.items():
            with self.subTest(case=name):
                with tree(name):
                    self.assertEqual(alert.check_root_executable(path, 'NODE_BIN_UNSAFE', follow=True), real)
                # Bundled NODE_BIN through the symlinked directory, and the PATH fallback, both run real.
                with tree(name), mock.patch.object(alert, 'NODE_BIN', path), \
                        mock.patch.object(alert.os.path, 'lexists', return_value=True):
                    self.assertEqual(alert.resolve_node(), real)
                with tree(name), mock.patch.object(alert, 'NODE_BIN', root / 'absent'), \
                        mock.patch.object(alert.shutil, 'which', return_value=str(path)), \
                        mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
                    self.assertEqual(alert.fetch_token(), 'tok')
                    self.assertEqual(run.call_args.args[0], [str(real), str(script)])
                refused = [{link: (LNK, 0o777, owner + 1000)},       # directory symlink owned by another account
                           {link.parent: (DIR, 0o777, 0)},           # symlink sits in a writable, non-sticky dir
                           {link.parent: (DIR, 0o1777, 0), link: (LNK, 0o777, owner + 1000)},
                           {real.parent.parent: (DIR, 0o777, 0)},    # link target crosses a writable directory
                           {real.parent: (DIR, 0o775, 0)},           # final directory group-writable
                           {real.parent: (DIR, 0o755, owner + 1000)},
                           {real.parent: (stat.S_IFREG, 0o755, 0)}]  # link target is not a directory
                for changes in refused:
                    with self.subTest(case=name, refused={str(k): v for k, v in changes.items()}), \
                            tree(name, changes), self.assertRaises(alert.SafeFailure) as caught:
                        alert.check_root_executable(path, 'NODE_BIN_UNSAFE', follow=True)
                    self.assertEqual(str(caught.exception), 'NODE_BIN_UNSAFE')
                    with tree(name, changes), mock.patch.object(alert.shutil, 'which', return_value=str(path)):
                        self.assert_node_refused(NODE_BIN=root / 'absent')
        # A root-owned sticky directory holding the symlink is fine when the link is trusted-owned.
        with tree('bundled', {bundled_link.parent: (DIR, 0o1777, 0)}):
            self.assertEqual(alert.check_root_executable(cases['bundled'][0], 'NODE_BIN_UNSAFE', follow=True),
                             bundled_real / 'node')
        # GA4: the key and the token script still refuse a final symlink, even one that points at a
        # real, correctly owned regular file reached through the trusted symlinked directory.
        key = alert.LOGGING_SA
        script_real, key_real = bundled_real / 'sa-token-real.mjs', bundled_real / 'logging-sa-real.json'
        script_link, key_link = bundled_real / 'sa-token.mjs', bundled_real / 'logging-sa.json'
        final_links = {str(script_link): str(script_real), str(key_link): key_real.name}
        entries = {**self.trusted_parents(script, key, bundled_real / 'x', bundled_link),
                   str(script): (0o755, owner), str(key): (0o600, owner),
                   str(bundled_real): (DIR, 0o755, 0), str(bundled_link): (LNK, 0o777, 0),
                   str(script_real): (0o755, owner), str(key_real): (0o600, owner),
                   str(script_link): (LNK, 0o777, 0), str(key_link): (LNK, 0o777, 0)}
        links = {str(bundled_link): str(bundled_real), **final_links}
        via_script, via_key = bundled_link / 'sa-token.mjs', bundled_link / 'logging-sa.json'
        with self.virtual_tree(entries, links):
            # Followed, both links land on genuine regular files, so only the final-link rule refuses them.
            self.assertEqual(alert.check_root_executable(via_script, 'SA_TOKEN_UNSAFE', follow=True), script_real)
            self.assertEqual(alert.walk_trusted(via_key, 'UNSAFE_PATH', follow_final=True), key_real)
            for target, code, check in ((via_script, 'SA_TOKEN_UNSAFE', alert.check_root_executable),
                                        (script_link, 'SA_TOKEN_UNSAFE', alert.check_root_executable),
                                        (via_key, 'UNSAFE_PATH', alert.walk_trusted),
                                        (key_link, 'UNSAFE_PATH', alert.walk_trusted)):
                with self.subTest(final_link=str(target)), self.assertRaises(alert.SafeFailure) as caught:
                    check(target, code)
                self.assertEqual(str(caught.exception), code)
            node = bundled_real / 'node'
            for name, value, code in (('SA_TOKEN', via_script, 'SA_TOKEN_UNSAFE'),
                                      ('LOGGING_SA', via_key, 'UNSAFE_PATH')):
                with self.subTest(fetch=name), mock.patch.object(alert, name, value), \
                        mock.patch.object(alert, 'NODE_BIN', node), \
                        mock.patch.object(alert.os.path, 'lexists', return_value=True), \
                        mock.patch.object(alert.subprocess, 'run') as run, \
                        mock.patch.object(alert, 'request_json') as request:
                    with self.assertRaises(alert.SafeFailure) as caught:
                        alert.fetch_token()
                    run.assert_not_called()
                    request.assert_not_called()
                self.assertEqual(str(caught.exception), code)

    def test_logging_sa_under_root_symlinked_directory_hands_on_resolved_path(self):
        """GA1: the key and script are checked and handed on by their resolved real paths.

        After walk_trusted resolves the key, the ancestor symlink is repointed at another directory;
        check_private, SYNK_LOGGING_SA_FILE and the node argument must all keep the first real path.
        """
        self.sa_layout()
        owner = alert.TOKEN_OWNER_UID
        DIR, LNK = stat.S_IFDIR, stat.S_IFLNK
        root = Path(self.temp.name) / 'virtual'
        etc_link, keys_real, keys_evil = root / 'etc' / 'synk-server-backup', root / 'srv' / 'keys', root / 'srv' / 'evil'
        opt_link, opt_real = root / 'opt' / 'synk-server-backup', root / 'opt' / 'sbk-real'
        key, script = etc_link / 'logging-sa.json', opt_link / 'sa-token.mjs'
        key_real, script_real = keys_real / 'logging-sa.json', opt_real / 'sa-token.mjs'
        node = root / 'usr' / 'bin' / 'node'
        entries = {**self.trusted_parents(key_real, script_real, keys_evil / 'x', node, etc_link, opt_link),
                   str(keys_real): (DIR, 0o755, 0), str(keys_evil): (DIR, 0o755, 0), str(opt_real): (DIR, 0o755, 0),
                   str(key_real): (0o600, owner), str(keys_evil / 'logging-sa.json'): (0o600, owner),
                   str(script_real): (0o755, owner), str(node): (0o755, owner)}
        links = {str(etc_link): str(keys_real), str(opt_link): 'sbk-real'}
        seen = []
        current_check = alert.check_private
        def check_spy(path, directory=False, uid=0):
            seen.append((Path(path), uid))
            return current_check(path, directory=directory, uid=uid)
        real_walk = alert.walk_trusted
        def walk_then_swap(path, code, **kwargs):
            result = real_walk(path, code, **kwargs)
            if code == 'UNSAFE_PATH':
                links[str(etc_link)] = str(keys_evil)  # the ancestor link changes after the check
            return result
        with self.virtual_tree(entries, links), mock.patch.object(alert, 'LOGGING_SA', key), \
                mock.patch.object(alert, 'SA_TOKEN', script), mock.patch.object(alert, 'NODE_BIN', node), \
                mock.patch.object(alert.os.path, 'lexists', return_value=True), \
                mock.patch.object(alert, 'check_private', side_effect=check_spy), \
                mock.patch.object(alert, 'walk_trusted', side_effect=walk_then_swap), \
                mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
            self.assertEqual(alert.fetch_token(), 'tok')
        self.assertEqual(links[str(etc_link)], str(keys_evil))
        self.assertEqual(seen, [(key_real, alert.TOKEN_OWNER_UID)])
        self.assertEqual(run.call_args.args[0], [str(node), str(script_real)])
        self.assertEqual(run.call_args.kwargs['env']['SYNK_LOGGING_SA_FILE'], str(key_real))

    def test_dotdot_leaving_sticky_root_directory_is_trusted(self):
        """GA2: /tmp/../opt/... leaves a root-owned sticky 1777 directory; a non-sticky one is refused."""
        _, script = self.sa_layout()
        owner = alert.TOKEN_OWNER_UID
        DIR = stat.S_IFDIR
        root = Path(self.temp.name) / 'virtual'
        node = root / 'opt' / 'node-v22' / 'bin' / 'node'
        def via(name):
            path = Path(str(root / name) + os.sep + os.path.join('..', 'opt', 'node-v22', 'bin', 'node'))
            self.assertIn('..', path.parts)
            return path
        def tree(name, value):
            entries = {**self.trusted_parents(script, node), str(script): (0o755, owner),
                       str(node): (0o755, owner), str(root / name): value}
            return self.virtual_tree(entries, {})
        for value in ((DIR, 0o1777, 0), (DIR, 0o1777, owner)):
            with self.subTest(trusted=value):
                with tree('tmp', value):
                    self.assertEqual(alert.check_root_executable(via('tmp'), 'NODE_BIN_UNSAFE', follow=True), node)
                with tree('tmp', value), mock.patch.object(alert, 'NODE_BIN', root / 'absent'), \
                        mock.patch.object(alert.shutil, 'which', return_value=str(via('tmp'))), \
                        mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
                    self.assertEqual(alert.fetch_token(), 'tok')
                    self.assertEqual(run.call_args.args[0], [str(node), str(script)])
        for name, value in (('writable', (DIR, 0o777, 0)),        # world-writable but not sticky
                            ('writable', (DIR, 0o775, 0)),
                            ('tmp', (DIR, 0o1777, owner + 1000)),  # sticky but owned by another account
                            ('tmp', (DIR, 0o755, owner + 1000))):
            with self.subTest(refused=(name, value)):
                with tree(name, value), self.assertRaises(alert.SafeFailure) as caught:
                    alert.check_root_executable(via(name), 'NODE_BIN_UNSAFE', follow=True)
                self.assertEqual(str(caught.exception), 'NODE_BIN_UNSAFE')
                with tree(name, value), mock.patch.object(alert.shutil, 'which', return_value=str(via(name))):
                    self.assert_node_refused(NODE_BIN=root / 'absent')

    def test_non_posix_resolve_failure_is_safe_failure(self):
        """GA3: a self-referencing symlink makes resolve() raise RuntimeError on Windows Python 3.12."""
        path = Path(self.temp.name) / 'loop.json'
        with mock.patch.object(alert, 'IS_POSIX', False):
            for error in (RuntimeError('Symlink loop'), OSError('loop')):
                for follow in (False, True):
                    with self.subTest(error=type(error).__name__, follow=follow), \
                            mock.patch.object(Path, 'resolve', side_effect=error), \
                            self.assertRaises(alert.SafeFailure) as caught:
                        alert.walk_trusted(path, 'UNSAFE_PATH', follow_final=follow)
                    self.assertEqual(str(caught.exception), 'UNSAFE_PATH')
            try:
                path.symlink_to(path.name)
            except OSError:
                return
            # Whether resolve() raises (3.12) or returns the loop itself (3.13+), it is a SafeFailure.
            for follow in (False, True):
                with self.subTest(real_loop=follow):
                    with self.assertRaises(alert.SafeFailure) as caught:
                        alert.walk_trusted(path, 'UNSAFE_PATH', follow_final=follow)
                    self.assertEqual(str(caught.exception), 'UNSAFE_PATH')

    def test_dotdot_after_symlinked_directory_follows_kernel_semantics(self):
        """GA2: '..' after a symlinked directory climbs from the link target, never lexically."""
        _, script = self.sa_layout()
        owner = alert.TOKEN_OWNER_UID
        DIR, LNK = stat.S_IFDIR, stat.S_IFLNK
        node_root = Path(self.temp.name) / 'virtual' / 'opt' / 'node'
        current = node_root / 'current'
        v22 = node_root / 'versions' / 'v22'
        kernel, lexical = v22 / 'bin' / 'node', node_root / 'bin' / 'node'
        path = Path(str(current) + os.sep + os.path.join('..', 'bin', 'node'))
        self.assertIn('..', path.parts)

        def tree(raw, changes=None):
            entries = {**self.trusted_parents(script, kernel, lexical),
                       str(script): (0o755, owner), str(v22 / 'lib'): (DIR, 0o755, 0),
                       str(kernel): (0o755, owner), str(lexical): (0o755, owner),
                       str(current): (LNK, 0o777, 0)}
            entries.update({str(where): value for where, value in (changes or {}).items()})
            return self.virtual_tree(entries, {str(current): raw})

        relative = os.path.join('versions', 'v22', 'lib')
        for raw in (str(v22 / 'lib'), relative):
            with self.subTest(raw=raw):
                with tree(raw):
                    self.assertEqual(alert.check_root_executable(path, 'NODE_BIN_UNSAFE', follow=True), kernel)
                with tree(raw), mock.patch.object(alert, 'NODE_BIN', node_root / 'absent'), \
                        mock.patch.object(alert.shutil, 'which', return_value=str(path)), \
                        mock.patch.object(alert.subprocess, 'run', return_value=self.completed(stdout=b'tok')) as run:
                    self.assertEqual(alert.fetch_token(), 'tok')
                    self.assertEqual(run.call_args.args[0], [str(kernel), str(script)])
                    self.assertNotEqual(run.call_args.args[0][0], str(lexical))
                # The kernel's directory being writable is refused even though the lexical one is clean.
                for changes in ({v22 / 'bin': (DIR, 0o777, 0)},
                                {v22 / 'bin': (DIR, 0o755, owner + 1000)},
                                {v22 / 'lib': (DIR, 0o777, 0)},        # '..' leaves a writable directory
                                {v22: (DIR, 0o775, 0)},
                                {kernel: (0o775, owner)}):
                    with self.subTest(raw=raw, refused={str(k): v for k, v in changes.items()}), \
                            tree(raw, changes), mock.patch.object(alert.shutil, 'which', return_value=str(path)):
                        self.assert_node_refused(NODE_BIN=node_root / 'absent')
        # Writable lexical directory does not matter: it is never on the kernel's path.
        with tree(relative, {node_root / 'bin': (DIR, 0o777, 1000)}):
            self.assertEqual(alert.check_root_executable(path, 'NODE_BIN_UNSAFE', follow=True), kernel)

    def test_run_uid_none_resolves_run_user_dynamically(self):
        invocation = self.properties['InvocationID']
        alert.atomic_new(self.state / 'yt-tt.json', {'role': 'yt-tt', 'status': 'failed',
                         'invocationId': invocation, 'error': 'DOC_SHA_MISMATCH'})
        uid = os.getuid() if hasattr(os, 'getuid') else 4242
        fake_pwd = mock.Mock()
        fake_pwd.getpwnam.return_value = mock.Mock(pw_uid=uid)
        seen = []
        current = alert.check_private
        def spy(path, directory=False, uid=0):
            seen.append(uid)
            return current(path, directory=directory, uid=uid)
        with mock.patch.object(alert, 'RUN_UID', None), mock.patch.object(alert, 'IS_POSIX', True), \
                mock.patch.object(alert, 'pwd', fake_pwd), mock.patch.object(alert, 'check_private', side_effect=spy):
            self.assertEqual(alert.resolve_run_uid(), uid)
            self.assertEqual(alert.error_code('yt-tt', invocation), 'DOC_SHA_MISMATCH')
        fake_pwd.getpwnam.assert_called_with('synk-argon-ultra')
        self.assertEqual(seen, [uid, uid])
        fake_pwd.getpwnam.side_effect = KeyError('synk-argon-ultra')
        with mock.patch.object(alert, 'RUN_UID', None), mock.patch.object(alert, 'IS_POSIX', True), \
                mock.patch.object(alert, 'pwd', fake_pwd):
            with self.assertRaises(alert.SafeFailure) as caught:
                alert.resolve_run_uid()
            self.assertEqual(str(caught.exception), 'RUN_USER_UNKNOWN')
            self.assertEqual(alert.error_code('yt-tt', invocation), 'RUN_STATE_UNAVAILABLE')

    def test_run_uid_integer_override_and_bool_rejected(self):
        with mock.patch.object(alert, 'RUN_UID', 1234):
            self.assertEqual(alert.resolve_run_uid(), 1234)
        with mock.patch.object(alert, 'RUN_UID', True), mock.patch.object(alert, 'IS_POSIX', False):
            self.assertEqual(alert.resolve_run_uid(), 0)

if __name__ == '__main__':
    unittest.main(verbosity=2)
