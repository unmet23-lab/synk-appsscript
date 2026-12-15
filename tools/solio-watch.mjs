// Reuse the audited read-only aggregate. No PC session, customer identifiers or network listener.
import {readRequest} from './solio-monitor.mjs';

export function watchProgram(){
  const snippet=readRequest().trimEnd(), end='print(json.dumps(data))';
  if(!snippet.endsWith(end))throw Error('Unknown aggregate transport');
  const body=snippet.slice(0,-end.length)+'return data';
  return `import json,os,pathlib,tempfile,time,signal,sys
KEYS=('orders','verified','refunded','pending','exceptions','delayed','partial','review','invalidAnswers')
def read():
${body.split('\n').map(line=>'    '+line).join('\n')}

def on_timeout(*_):
    raise TimeoutError()

def timed_read():
    signal.signal(signal.SIGALRM,on_timeout)
    signal.alarm(60)
    try:return read()
    finally:signal.alarm(0)

def number(value):
    if type(value) is not int or not 0<=value<2**53:raise ValueError()
    return value

def summary(report):
    result={mode:{k:number(report[mode][k]) for k in KEYS} for mode in ('LIVE','TEST')}
    result['freeMB']=number(report['freeMB'])
    for mode in ('LIVE','TEST'):
        a=result[mode]
        if max(a['verified'],a['pending'],a['refunded'])>a['orders']:raise ValueError()
    return result

def sample(reader,previous,at,pause):
    data=None
    for attempt in range(2):
        try:
            data=summary(reader())
            break
        except Exception:
            if not attempt:pause(3)
    last=previous.get('lastGood') if type(previous)==dict else None
    if type(last)!=int or not 0<last<=at:last=None
    gap=bool(last and at-last>900)
    signal=[]
    if not data:signal.append('unavailable')
    else:
        signal=[k for k in ('exceptions','delayed','partial','review','invalidAnswers') if data['LIVE'][k]]
        if data['freeMB']<2048:signal.append('disk')
        if gap:signal.append('gap')
    return dict(checked=at,lastGood=at if data else last,attempts=attempt+1,
        recovered=bool(data and (attempt or gap or (type(previous)==dict and previous.get('ok') is False))),
        ok=bool(data),issues=signal,totals=data)

def run(folder,reader=timed_read,pause=time.sleep):
    import fcntl
    folder=pathlib.Path(folder)
    dest=folder/'status.json'
    with (folder/'job.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:prev=json.loads(dest.read_text())
        except (OSError,ValueError):prev={}
        state=sample(reader,prev,int(time.time()),pause)
        print(json.dumps(state),flush=True)
        fd,tmp=tempfile.mkstemp(dir=folder)
        try:
            with os.fdopen(fd,'w') as f:
                json.dump(state,f);f.flush();os.fsync(f.fileno())
            os.replace(tmp,dest)
        finally:pathlib.Path(tmp).unlink(missing_ok=True)
        return state['ok']
if __name__=='__main__':
    try:ok=run('/var/lib/solio-watch')
    except Exception as exc:
        print('solio-watch status unavailable:',type(exc).__name__,getattr(exc,'errno',None),file=sys.stderr)
        ok=False
    if not ok:raise SystemExit(1)
`;
}

export function units(){
  return {
    'solio-watch.service':`[Unit]
Description=Solio order and refund aggregate heartbeat
After=docker.service
StartLimitIntervalSec=240
StartLimitBurst=5

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I -B /usr/local/lib/solio-watch/run.py
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
NoNewPrivileges=yes
StateDirectory=solio-watch
StateDirectoryMode=0700
UMask=0077
TimeoutStartSec=150
Restart=on-failure
RestartSec=60
`,
    'solio-watch.timer':`[Unit]
Description=Independent Solio health check
[Timer]
OnCalendar=*-*-* *:00/5:00
AccuracySec=10s
Persistent=true
[Install]
WantedBy=timers.target
`
  };
}

