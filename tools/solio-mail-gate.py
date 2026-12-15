"""Runs only as the systemd pre/post hook. Never pass the other accounts to the reporting process."""
import grp
import hashlib
import json
import os
import stat
import sys
from pathlib import Path

def check(ok):
    if not ok:
        raise ValueError()

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()

def gate(mode, task):
    check(mode in ('check', 'run', 'watch', 'urgent') and task in ('prepare', 'clean'))
    base = Path('/run/solio-mail-' + mode)
    gid = grp.getgrnam('solio-brief').gr_gid
    base.mkdir(mode=0o700, exist_ok=True)
    info = base.lstat()
    check(stat.S_ISDIR(info.st_mode) and not info.st_uid and not info.st_mode & 0o027)
    os.chown(base, 0, gid)
    base.chmod(0o750)
    for key in ('account', 'telegram', 'approval'):
        (base / (key + '.json')).unlink(missing_ok=True)
    if task == 'clean':
        return
    secrets = Path('/etc/synk-auto/secrets')
    approvals = json.loads(Path('/etc/solio-brief/approval.json').read_text())
    outputs = []
    if mode != 'watch':
        accounts = json.loads((secrets / 'mail-accounts.json').read_text())
        account, = (a for a in accounts['accounts'] if digest(a['email'].lower()) == approvals['mail'])
        client = accounts.get('client') or {}
        if account.get('clientId') and account['clientId'] != client.get('id'):
            client = {}
        entry = dict(email=account['email'].lower(), refreshToken=account['refreshToken'],
                     clientId=account.get('clientId') or client.get('id'),
                     clientSecret=account.get('clientSecret') or client.get('secret') or '')
        outputs.append(('account', entry))
    telegram = {}
    for line in (secrets / 'telegram.env').read_text().splitlines():
        key, sep, val = line.partition('=')
        if key in ('TELEGRAM_ALLOWED_USERS', 'TELEGRAM_BOT_TOKEN'):
            check(sep and key not in telegram)
            telegram[key] = val
    check(digest(telegram['TELEGRAM_ALLOWED_USERS']) == approvals['chat'])
    check(digest(telegram['TELEGRAM_BOT_TOKEN'].split(':')[0]) == approvals['bot'])
    for key, obj in outputs + [('telegram', telegram), ('approval', approvals)]:
        target = base / (key + '.json')
        with target.open('x') as out:
            json.dump(obj, out)
        os.chown(target, 0, gid)
        target.chmod(0o440)

if __name__ == '__main__':
    os.umask(0o077)
    try:
        gate(*sys.argv[1:])
    except Exception:
        sys.exit('SOLIO_MAIL_NOT_APPROVED')
