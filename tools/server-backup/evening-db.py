#!/usr/bin/env python3
"""The evening copy of the customers' data in Supabase (2026-12-26).

backup.cjs sends a complete dump to Drive every morning. This one, twelve hours later, halves what an accident in the
evening can lose. It stays on this server for seven days, readable by root only, and the disk's hourly snapshots carry it.
The rows of the two run logs are left out: they are most of what Supabase sends (41 of 57 MB), nobody needs them back, and
two complete dumps a day would take more than half of the free plan's 5 GB a month. A failed run leaves the earlier copies
alone and is mailed the way a failed morning backup is.
"""
import contextlib
import datetime as dt
import json
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))  # python -I leaves it out
import watch

PLACE = watch.ROOT / 'evening'
RUN_LOGS = ('cron.job_run_details', 'ops.cron_runs')
KEEP = 7
KST = dt.timezone(dt.timedelta(hours=9))


def client(tool, *args):
    """What one PostgreSQL client prints. Its error text can quote data, so only the tool is named."""
    result = subprocess.run(['/usr/bin/python3', '-I', str(HERE / 'pg-client.py'), tool, *args],
                            stdin=subprocess.DEVNULL, capture_output=True, timeout=1800)
    if result.returncode: raise RuntimeError(f'EVENING_{tool.upper()}_FAILED')
    return result.stdout.decode()


def copy(started):
    config = watch.read(pathlib.Path('/etc/synk-server-backup/config.json'))
    PLACE.mkdir(mode=0o700, exist_ok=True)
    part = PLACE / 'db.part'
    client('pg_dump', '-h', config['dbHost'], '-p', '5432', '-U', config['dbUser'], '-d', 'postgres', '-w', '-Fc', '-Z', '6',
           *(f'--exclude-table-data={table}' for table in RUN_LOGS), '-f', str(part))
    client('pg_restore', '-f', '/dev/null', str(part))  # reads every block, so a cut file does not pass
    tables = client('pg_restore', '-l', str(part)).count(' TABLE DATA ')
    if tables < 50: raise RuntimeError('EVENING_DUMP_INVALID')
    target, size = PLACE / f'db-{started.astimezone(KST):%Y%m%d}.dump', part.stat().st_size
    part.replace(target)  # nothing after this may fail: it would count tonight's copy as missing and dump again over it
    with contextlib.suppress(OSError):
        for old in sorted(PLACE.glob(f'db-{"[0-9]" * 8}.dump'))[:-KEEP]: old.unlink()  # not one set aside under another name
    return {'status': 'success', 'file': target.name, 'bytes': size, 'tables': tables}


def report(failure):
    """The event the morning backup's alert policy mails. The policy's text names the morning's files, so the error names ours."""
    error = failure['error'] + ' (see evening/state.json and synk-server-backup-evening.service)'
    token = watch.request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
                          headers={'Metadata-Flavor': 'Google'})['access_token']
    watch.request('https://logging.googleapis.com/v2/entries:write', {
        'logName': f'projects/{watch.PROJECT}/logs/synk_server_backup',
        'resource': {'type': 'global', 'labels': {'project_id': watch.PROJECT}},
        'entries': [{'severity': 'ERROR', 'jsonPayload': dict(failure, error=error, event='SYNK_SERVER_BACKUP_FAILED', role='company')}]},
        {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})


def main():
    started, unsent, saved = watch.now(), PLACE / 'unsent.json', False
    for wait in (0, 600, 3600):  # a short network fault must not cost the evening
        time.sleep(wait)
        try: state = copy(started); break
        except Exception as e:  # its text can quote the configuration, so only a code of ours is told
            state = {'status': 'failed', 'error': str(e) if type(e) is RuntimeError else 'EVENING_COPY_FAILED'}
    print(json.dumps(state))
    failed = state['status'] == 'failed'
    owed = watch.read(unsent) or []  # failures no mail has told yet
    if failed: owed.append({'error': state['error'], 'runId': f'evening-{started:%Y%m%d}', 'occurredAt': watch.now().isoformat()})
    with contextlib.suppress(OSError): (PLACE / 'db.part').unlink(missing_ok=True)
    with contextlib.suppress(OSError):  # a full disk must not keep the failure from being mailed
        watch.save(PLACE / 'state.json', dict(state, startedAt=started.isoformat(), completedAt=watch.now().isoformat()))
        saved = True
    if owed:
        with contextlib.suppress(OSError): watch.save(unsent, owed)
        for failure in owed: report(failure)
        unsent.unlink(missing_ok=True)
    return int(failed or not saved)


if __name__ == '__main__': sys.exit(main())
