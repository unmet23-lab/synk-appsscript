#!/usr/bin/env node
'use strict';
/**
 * 수집 서버 감시 — 회사 주 노드(synk-company-1)에 깔고, 서버를 바꾸지 않고 확인하고, 시험 한 줄을 보내고, 끈다(2026-12-03). 설명은 같은 폴더 README.md.
 *
 *   node tools/collect-watch/install.cjs              미리 보기 — 깔 파일의 자리와 해시만 본다. 원격 0
 *   node tools/collect-watch/install.cjs --확인        원격 읽기만 — 이 판의 watch.py를 깔지 않고 서버에서 읽기 전용으로 한 번 돌려
 *                                                     지금 보낼 글을 보이고(보내지 않음, 장부 · 폴더를 만들지 않음), 깔린 상태를 읽는다
 *   node tools/collect-watch/install.cjs --상태        원격 읽기만 — 타이머 · 깔린 파일 해시 · 텔레그램 자격 파일 권한 · 마지막 회차
 *   node tools/collect-watch/install.cjs --설치        원격 쓰기 — 모든 설치가 한 차례를 따른다: 자격 파일을 본다 → 타이머를 끈다 → 도는 회차가
 *                                                     끝나기를 기다린다 → 파일 · 단위를 바꾸고 다시 읽어 해시를 본다 → daemon-reload → 타이머를 끈 채
 *                                                     한 회차를 돌려 끝을 본다 → 켜기 앞 검증(깐 파일 해시 · 자격 파일) → 켜고 켜짐 · 돎을 읽어 끝을 확인한다.
 *                                                     꺼짐을 확인한 뒤 켜기 앞에서 멈추면 타이머는 꺼진 채이고, 켠 뒤 끝 확인 전에 멈추면 서버가 한 번 끄고 다시 읽어 꺼졌는지를 싣는다
 *   node tools/collect-watch/install.cjs --설치 --타이머끔   원격 쓰기 — 위와 같은 차례에서 켜지 않고, 꺼져 있음(disabled)과 돌지 않음을 읽어 끝으로 본다(한 회차는 돈다)
 *   node tools/collect-watch/install.cjs --시험        시험 한 줄을 서버에서 유호님 텔레그램으로 보낸다(수집 상태 · 장부와 상관없음)
 *   node tools/collect-watch/install.cjs --끄기        타이머만 끈다(파일 · 장부는 남긴다). 다시 켜기는 --설치
 *
 * 됐는지는 서버가 판정한다(ok와 멈춘 단계 stage). PC는 그 판정과 서버 신원만 본다. 설치 · 끄기 · 시험은 서버의 잠금
 * (/run/synk-collect-watch-install.lock)을 쥔 채 돌아 한 번에 하나만 돈다 — 누가 쥐고 있으면 아무것도 바꾸지 않고 누가 언제부터 쥐었는지 보인다.
 * 텔레그램 자격은 PULSE 알림이 이미 깐 /etc/synk-pulse-request-alert/telegram.env를 읽기만 한다(설계 6-9). 이 설치기는 열쇠를 다루지 않고,
 * 그 파일이 없거나 이 판의 watch.py가 읽지 못하는 꼴이거나(빈 파일 포함) root 0600이 아니면 아무것도 바꾸기 전에 멈춘다.
 * 접속은 tools/pulse-request-alert/install.cjs와 같은 고정 서버 신원(Compute 메타데이터 · 호스트 키 고정)이다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const 여기 = __dirname;
const PROJECT = 'synk-bake-unmet27';
const 파일들 = [
  { 원격: '/opt/synk-collect-watch/watch.py', 로컬: 'watch.py', mode: '644' },
  { 원격: '/etc/systemd/system/synk-collect-watch.service', 로컬: 'synk-collect-watch.service', mode: '644' },
  { 원격: '/etc/systemd/system/synk-collect-watch.timer', 로컬: 'synk-collect-watch.timer', mode: '644' },
];

function 깔파일() {
  return 파일들.map((f) => {
    const 바이트 = fs.readFileSync(path.join(여기, f.로컬));
    // 윈도우 체크아웃이 CRLF로 풀었으면 systemd · 파이썬이 서버에서 다르게 읽는다 — 올리지 않는다(.gitattributes가 LF로 받게 한다).
    if (바이트.includes(13)) throw new Error(`CRLF_IN_${f.로컬}`);
    return { path: f.원격, mode: f.mode, sha256: crypto.createHash('sha256').update(바이트).digest('hex'), b64: 바이트.toString('base64'), 로컬: f.로컬, 크기: 바이트.length };
  });
}

// 원격 원문은 끝에 서버 판정 한 줄(JSON: ok · stage와 그때의 값)을 낸다. 성공이면 끝 코드 0, 멈추면 1이다(GPT collect-server-backend 3회차 GC1).
const REMOTE = String.raw`import base64,contextlib,hashlib,io,json,os,signal,stat,subprocess,tempfile,time,traceback,urllib.request
P=json.loads(base64.b64decode('__PAYLOAD__').decode('utf-8'))
OPT='/opt/synk-collect-watch';CFG='/etc/synk-pulse-request-alert/telegram.env';VAR='/var/lib/synk-collect-watch';UNIT='synk-collect-watch';LOCK='/run/synk-collect-watch-install.lock'
class Stop(Exception):
 # 멈춘 단계(서버 판정의 stage)와 덧붙일 값 — 맨 아래 한 곳이 받아 판정에 싣는다
 def __init__(self,stage,**more):
  super().__init__(stage);self.stage=stage;self.more=more
def meta(p):
 try:return urllib.request.urlopen(urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+p,headers={'Metadata-Flavor':'Google'}),timeout=3).read(200).decode()
 except Exception:return None
def sh(a,t=120):
 try:
  r=subprocess.run(a,capture_output=True,text=True,timeout=t)
  return {'code':r.returncode,'out':r.stdout.strip()[-3000:],'err':r.stderr.strip()[-600:]}
 except Exception as e:return {'code':-1,'out':'','err':type(e).__name__}
def last_json(text):
 for line in reversed((text or '').splitlines()):
  try:return json.loads(line)
  except ValueError:pass
 return None
def sha(p):
 try:
  with open(p,'rb') as f:return hashlib.sha256(f.read()).hexdigest()
 except OSError:return None
def put(path,data,mode):
 fd,t=tempfile.mkstemp(prefix='.synk-',dir=os.path.dirname(path))
 try:
  with os.fdopen(fd,'wb') as f:
   f.write(data);f.flush();os.fsync(f.fileno())
  os.chown(t,0,0);os.chmod(t,mode);os.replace(t,path)
 except BaseException:
  try:os.unlink(t)
  except OSError:pass
  raise
def payload(f):
 data=base64.b64decode(f['b64'])
 if hashlib.sha256(data).hexdigest()!=f['sha256']:raise Stop('PAYLOAD_HASH',path=f['path'])
 return data
def watch(*a):
 if not os.path.isfile(OPT+'/watch.py'):return None
 r=sh(['/usr/bin/python3','-I',OPT+'/watch.py',*a])
 return last_json(r['out']) or {'code':r['code'],'err':r['err'][-200:]}
def watch_ns():
 # 이 판의 watch.py를 깔지 않고 이 프로세스 안에 읽어 들인다(main은 돌리지 않는다)
 data=payload(next(f for f in P['files'] if f['path']==OPT+'/watch.py'))
 ns={'__name__':'synk_collect_watch_preview'}
 exec(compile(data.decode('utf-8'),'watch.py','exec'),ns)
 return ns
CONFIG_CODES=('CONFIG_MISSING','CONFIG_UNREADABLE','CONFIG_TOKEN_INVALID','CONFIG_CHAT_INVALID')
def config():
 if not os.path.isfile(CFG):return None
 st=os.stat(CFG)
 # 이 판의 watch.py가 읽는 법 그대로 읽어 본다 — 결과 코드만 싣고 값은 싣지 않는다(빈 파일이면 CONFIG_TOKEN_INVALID)
 try:watch_ns()['read_config'](CFG);check='OK'
 except ValueError as e:check=str(e) if str(e) in CONFIG_CODES else 'CONFIG_UNREADABLE'
 return {'mode':oct(st.st_mode&0o777),'uid':st.st_uid,'gid':st.st_gid,'check':check}
def config_ok(c):
 # 자격 파일은 root 0600이면서 이 판의 watch.py가 읽을 수 있는 꼴이어야 한다(빈 파일은 CONFIG_TOKEN_INVALID)
 return bool(c) and c['check']=='OK' and c['mode']=='0o600' and c['uid']==0
DONE=('inactive','failed');RUNNING=('active','activating','deactivating','reloading','refreshing')
def unit(name,props=('LoadState','ActiveState'),t=120):
 # 단위의 LoadState · ActiveState(와 props의 다른 값)를 systemctl show로 읽는다 — 단위가 없어도 0과 not-found를 돌려준다. 조회가 실패하면
 # (버스 오류 · 시간 넘김 · 빈 출력) None — 상태를 모르는 것을 끝난 것으로 보지 않는다(GPT collect-server-backend GD3). t는 이 조회 한 번의 한도(초)다
 r=sh(['systemctl','show',name]+[x for p in props for x in ('-p',p)],t)
 v=dict(l.split('=',1) for l in r['out'].splitlines() if '=' in l)
 return v if r['code']==0 and v.get('LoadState') and v.get('ActiveState') else None
def timer():
 # 타이머의 켬(UnitFileState)과 돎(ActiveState)을 한 번에 읽는다 — 켬은 is-enabled의 끝 코드가 아니라 이 값으로 본다. 조회가 실패하면 None(모름)
 t=unit(UNIT+'.timer',('LoadState','ActiveState','UnitFileState'))
 return t and {'load':t['LoadState'],'enabled':t.get('UnitFileState',''),'active':t['ActiveState']}
def timer_on(t):return bool(t) and t['enabled']=='enabled' and t['active']=='active'
# 꺼짐은 단위 파일 상태를 disabled로 읽었고 돌지 않을 때뿐이다. systemd가 상태를 읽지 못한 bad, 속성이 빠진 빈 값, enabled 꼴은 꺼짐이 아니다(4회차 GH1).
# 처음 깔 때 아직 단위가 없는 것(not-found)은 타이머를 끄는 단계(install의 timerOff)가 따로 본다
def timer_off(t):return bool(t) and t['enabled']=='disabled' and t['active'] in DONE
def disable():
 # 타이머 켬은 /etc(enabled)와 /run(enabled-runtime) 두 곳에 남을 수 있고 disable은 한 번에 한 곳의 링크만 지운다 — 두 곳을 다 끈다(5회차 GM1).
 # 실패한 쪽이 있으면 그 결과를 돌려준다
 a=sh(['systemctl','disable','--now',UNIT+'.timer']);b=sh(['systemctl','disable','--runtime',UNIT+'.timer'])
 return a if a['code']!=0 else b
def settle(limit=100):
 # 도는 회차(oneshot, 90초 안)가 끝나기를 기다린다 → 끝난 상태(inactive · failed). 조회 실패 · 모르는 상태 · 시간 넘김은 None.
 # 조회 한 번에는 남은 시간만 주고, 조회가 돌아온 뒤에도 기한을 본다 — 기한을 넘겨 돌아온 「끝남」으로 파일을 바꾸러 가지 않는다(4회차 GH3)
 end=time.monotonic()+limit
 while True:
  left=end-time.monotonic()
  if left<=0:return None
  s=unit(UNIT+'.service',t=left)
  if s is None or time.monotonic()>end:return None
  if s['ActiveState'] in DONE:return s['ActiveState']
  if s['ActiveState'] not in RUNNING:return None
  time.sleep(1)
def ran():
 # 서비스의 마지막 회차가 어떻게 끝났나(Result · ExecMainStatus · ActiveState 줄). 조회가 실패하면 None
 r=sh(['systemctl','show',UNIT+'.service','-p','Result','-p','ExecMainStatus','-p','ActiveState'])
 return r['out'].splitlines() if r['code']==0 else None
def latest():
 # 감시가 회차를 끝낼 때 남기는 요약(latest.json). 없거나 읽지 못하면 None
 try:
  with open(VAR+'/latest.json',encoding='utf-8') as f:v=json.load(f)
 except (OSError,ValueError):return None
 return v if isinstance(v,dict) else None
def status():
 return {'timerEnabled':sh(['systemctl','is-enabled',UNIT+'.timer'])['out'],'timerActive':sh(['systemctl','is-active',UNIT+'.timer'])['out'],
  'service':ran(),
  'timer':sh(['systemctl','show',UNIT+'.timer','-p','LastTriggerUSec','-p','NextElapseUSecRealtime'])['out'].splitlines(),
  'files':{f['path']:sha(f['path'])==f['sha256'] for f in P['files']},
  'config':config(),'statePresent':os.path.isfile(VAR+'/state.json'),'latest':watch('--status'),'dryRun':watch('--dry-run')}
def files_ok():
 # 깐 파일을 다시 읽어 짐의 해시와 견준다 → {자리: 맞음}
 return {f['path']:sha(f['path'])==f['sha256'] for f in P['files']}
def hold_lock():
 # 설치 · 끄기 · 시험은 한 번에 하나만 돈다(수집 서버 설치 GD1과 같은 겹침을 막는다). 자리는 root만 쓰는 /run 바로 아래다(누구나 쓰는 /run/lock이
 # 아니다). 잠금은 이 프로세스가 끝나면 커널이 풀고, os.open의 fd는 자식에게 물려주지 않는다(파이썬 기본, PEP 446).
 # 못 잡으면 아무것도 바꾸지 않고, 쥔 쪽이 적어 둔 명령 · pid · 시작 시각을 싣고 끝난다(BUSY).
 import fcntl
 try:fd=os.open(LOCK,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
 except OSError:
  # 잠금 자리에 심볼릭 링크(ELOOP) · 폴더(EISDIR) 같은 것이 있어 열지 못했다 — 뜻밖의 예외가 아니라 자리가 틀린 것이다(4회차 GH4).
  # 자리에 일반 파일 아닌 것이 있을 때만 그렇게 보고, 그 밖의 실패는 그대로 올린다
  try:odd=not stat.S_ISREG(os.lstat(LOCK).st_mode)
  except OSError:odd=False
  if odd:raise Stop('LOCK_PLACE')
  raise
 st=os.fstat(fd)
 if not stat.S_ISREG(st.st_mode) or st.st_uid!=0:
  os.close(fd);raise Stop('LOCK_PLACE')
 try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:
  try:holder=json.loads(os.read(fd,4096).decode('utf-8') or 'null')
  except (OSError,ValueError):holder=None
  os.close(fd);raise Stop('BUSY',holder=holder if isinstance(holder,dict) else None)
 os.ftruncate(fd,0)
 os.write(fd,json.dumps({'mode':P['mode'],'holdTimer':bool(P.get('holdTimer')),'pid':os.getpid(),'since':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}).encode('utf-8'))
 return fd
def install():
 # 모든 설치가 한 차례를 따른다(GPT collect-server-backend GD1 · GD2 · GD3, 3회차 GC1). 켜기 앞에서 모두 서버가 검증한다: 자격 파일(내용 · root 0600)
 # → 타이머를 끈다 → 도는 회차가 끝나기를 기다린다 → 파일을 바꾸고 다시 읽어 해시를 본다 → daemon-reload → 타이머를 끈 채 한 회차를 돌려 끝을 본다
 # → 깐 파일 해시와 자격 파일을 한 번 더 본다 → 켠다 → 끝 확인(enabled이고 active). --타이머끔은 켜지 않고 꺼져 있음을 끝 확인으로 읽는다.
 # 꺼짐을 확인한 뒤 켜기 앞에서 멈추면 타이머는 꺼진 채다. 끝 확인이 참이 되기 전에 무엇으로든(조회 실패 · 뜻밖의 예외 · TERM) 빠져나가면 마무리 문이 한 번 끄고
 # 다시 읽어 꺼졌는지를 판정해 싣는다(closed.off). 처음 깔 때는 끌 타이머가 없다 — disable이 실패해도 단위가 없음(not-found)을 읽었으면 꺼진 것이다.
 # armed: 켜기를 불렀는데 끝 확인이 아직 참이 아니다(마무리 문이 끈다). changed: 타이머에 손을 댔다(그 뒤로는 어디서 끝나든 타이머 상태를 싣는다)
 armed=False;changed=False
 try:
  out['at']='config'
  # 텔레그램 자격은 PULSE 알림의 파일을 읽기만 한다 — 없거나 읽지 못하는 꼴(빈 파일 포함)이거나 root 0600이 아니면 아무것도 바꾸기 전에 멈춘다
  c=out['config']=config()
  if c is None:raise Stop('CONFIG_MISSING')
  if c['check']!='OK':raise Stop('CONFIG_INVALID')
  if not config_ok(c):raise Stop('CONFIG_NOT_ROOT_0600')
  out['at']='timerOff';changed=True
  d=disable()['code'];t=timer();out['timerOff']=dict(t or {},disable=d)
  # 처음 깔 때(not-found)만 빼고, 켬이 하나도 남지 않았고(disabled) 돌지도 않음을 읽은 뒤에야 파일을 바꾸러 간다(5회차 GM1)
  first=bool(t) and t['load']=='not-found' and t['active'] in DONE
  if not first and (d!=0 or not timer_off(t)):raise Stop('TIMER_NOT_OFF')
  out['at']='settle';out['settled']=settle()
  if not out['settled']:raise Stop('RUN_NOT_SETTLED')
  out['at']='files'
  os.makedirs(OPT,exist_ok=True);os.chown(OPT,0,0);os.chmod(OPT,0o755)
  for f in P['files']:put(f['path'],payload(f),int(f['mode'],8))
  # 쓴 뒤 다시 읽어 본다 — 짐과 다른 판으로 첫 회차를 돌리지 않는다
  out['written']=files_ok()
  if not all(out['written'].values()):raise Stop('FILES_MISMATCH')
  out['at']='daemonReload';out['daemonReload']=sh(['systemctl','daemon-reload'])['code']
  if out['daemonReload']!=0:raise Stop('DAEMON_RELOAD_FAILED')
  out['at']='firstRun';out['before']=watch('--dry-run');was=latest()
  # 타이머가 꺼져 있고 돌던 회차도 끝났으니, 이 start는 새 단위로 새 회차를 돌린다(이전 판의 회차에 끼지 않는다)
  r=sh(['systemctl','start',UNIT+'.service'],110);out['firstRun']={'code':r['code'],'service':ran()}
  if r['code']!=0 or not {'Result=success','ExecMainStatus=0'}<=set(out['firstRun']['service'] or ()):raise Stop('FIRST_RUN_FAILED')
  # 알림을 보내지 못해도 감시는 0으로 끝난다(1분 뒤 다시 보낸다) — 이 회차가 새로 남긴 요약까지 본다. 보낼 알림이 없었으면 failed는 비어 있다.
  # 새 요약이 없으면 회차가 돌지 않은 것이다(5회차 GM2)
  now=latest()
  if now is None or now==was:raise Stop('FIRST_RUN_FAILED')
  out['firstRun']['failed']=now.get('failed')
  if now.get('failed'):raise Stop('FIRST_RUN_NOT_SENT')
  # 켜기 앞 검증 — 타이머가 돌릴 것이 방금 검증한 그 판인가(깐 파일을 다시 읽은 해시, 자격 파일의 내용 · 권한 · 주인)
  out['at']='verify';out['files']=files_ok();out['config']=config()
  if not all(out['files'].values()):raise Stop('FILES_MISMATCH')
  if not config_ok(out['config']):raise Stop('CONFIG_CHANGED')
  out['at']='timer';armed=True
  if P.get('holdTimer'):
   # 켜지 않는다 — 꺼져 있고(enable이 아님) 돌지 않음을 읽어야 끝이다
   out['timerHeld']=timer()
   if not timer_off(out['timerHeld']):raise Stop('TIMER_NOT_HELD')
  else:
   out['enable']=sh(['systemctl','enable','--now',UNIT+'.timer'])
   if out['enable']['code']!=0:raise Stop('TIMER_NOT_ON')
   # 끝 확인 — 켰고(enabled) 돈다(active)를 한 번에 읽는다. 읽지 못하면 모르는 것이니 켜진 채 두지 않는다
   out['timerOn']=timer()
   if not timer_on(out['timerOn']):raise Stop('TIMER_NOT_CONFIRMED')
  armed=False
 finally:
  if armed:
   # 마무리 문 — 끝 확인이 참이 되기 전에 빠져나간다. 한 번 끄고 그 결과를 싣는다(끄기가 실패하면 아래 타이머 상태가 켜진 채로 그대로 실린다)
   r=disable();out['closed']={'disable':r['code'],'err':r['err'][-200:]}
  # 타이머에 손을 댄 뒤로는 어디서 끝나든 그때의 타이머 상태를 싣는다(읽지 못하면 null). 자격에서 멈추면 systemctl을 부르지 않는다
  if changed:out['timer']=timer()
  # 다시 껐는지는 끄기의 끝 코드가 아니라 다시 읽은 타이머 상태로 서버가 판정한다 — disable --now는 멈추기가 실패해도 0으로 끝날 수 있다(4회차 GH2)
  if armed:out['closed']['off']=timer_off(out['timer'])
def preview():
 # 이 판의 watch.py를 깔지 않고 이 프로세스 안에서 읽기 전용으로 한 번 돌린다 — 보내지 않고 장부 · 상태 폴더를 만들지 않는다.
 ns=watch_ns()
 buf=io.StringIO()
 with contextlib.redirect_stdout(buf):ns['main'](['--dry-run'],state_dir=VAR)
 return last_json(buf.getvalue())
out={'mode':P['mode'],'holdTimer':bool(P.get('holdTimer')),'instanceId':meta('instance/id'),'project':meta('project/project-id'),'ok':False,'stage':None}
# 무엇이든 쓰거나 보내기 전에 이 서버가 그 노드인지 본다 — 메타데이터를 못 읽어도 멈춘다.
if out['instanceId']!=P['expect']['id'] or out['project']!=P['expect']['project']:raise SystemExit(json.dumps({'error':'REMOTE_IDENTITY'}))
# 연결이 끊겨도(PC의 시간 한도 등) 이 프로세스는 정해진 끝까지 간다 — HUP은 무시한다. 끄라는 신호(TERM)는 예외로 바꿔 설치의 마무리 문을 지나게 한다
def _term(n,f):raise SystemExit('SIGTERM')
signal.signal(signal.SIGHUP,signal.SIG_IGN);signal.signal(signal.SIGTERM,_term)
try:
 # 바꾸거나 보내는 방식(설치 · 끄기 · 시험)은 잠금을 먼저 쥔다. 확인 · 상태는 읽기만 해서 쥐지 않는다
 if P['mode'] in ('install','off','test'):HELD=hold_lock()
 if P['mode']=='install':install()
 elif P['mode']=='check':
  out['preview']=preview();out['status']=status()
  if not (isinstance(out['preview'],dict) and out['preview'].get('event')=='SYNK_COLLECT_WATCH_DRY_RUN'):raise Stop('PREVIEW_FAILED')
 elif P['mode']=='test':
  out['test']=watch('--test')
  if not (isinstance(out['test'],dict) and out['test'].get('ok') is True):raise Stop('TEST_NOT_SENT')
 elif P['mode']=='off':
  out['disable']=disable();out['timer']=timer()
  if out['disable']['code']!=0 or not timer_off(out['timer']):raise Stop('TIMER_NOT_OFF')
 else:
  out['status']=status()
 out.pop('at',None);out['ok']=True;out['stage']='done'
except Stop as e:
 out.update(e.more);out['ok']=False;out['stage']=e.stage
except BaseException as e:
 # 뜻밖의 예외(TERM 포함)도 판정으로 남긴다 — 설치였다면 그 앞에서 마무리 문이 이미 지났다
 out['ok']=False;out['stage']='CRASH';out['crash']=type(e).__name__
 traceback.print_exc()
print(json.dumps(out,ensure_ascii=False))
raise SystemExit(0 if out['ok'] else 1)
`;

/** 원격 파이썬 원문 — 짐(깔 파일)은 base64 JSON 한 덩어리로 넣는다. 열쇠는 없다. */
function 원격원문(짐) {
  const 넣을 = Buffer.from(JSON.stringify(짐), 'utf8').toString('base64');
  if (!/^[A-Za-z0-9+/=]+$/.test(넣을)) throw new Error('PAYLOAD_ENCODING');
  return REMOTE.replace('__PAYLOAD__', 넣을);
}

function 짐만들기(방식, { 타이머끔 = false } = {}) {
  const files = 깔파일().map(({ path: p, mode, sha256, b64 }) => ({ path: p, mode, sha256, b64 }));
  return { mode: 방식, files, ...(방식 === 'install' && 타이머끔 && { holdTimer: true }) };
}

async function 노드주소() {
  const { NODES } = require('../server-backup/read-status.cjs');
  const policy = require('../모델정책.js');
  const node = NODES.find((row) => row.role === 'company');
  if (!node || policy.벌텍스프로젝트() !== PROJECT) throw new Error('WORKSPACE_IDENTITY');
  const response = await fetch(`https://compute.googleapis.com/compute/v1/projects/${PROJECT}/zones/${node.zone}/instances/${node.name}`, {
    headers: { authorization: 'Bearer ' + await policy.벌텍스토큰() }, redirect: 'error', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('WORKSPACE_METADATA');
  const instance = await response.json();
  const nic = instance.networkInterfaces?.find((row) => row.name === 'nic0');
  const address = nic?.accessConfigs?.[0]?.natIP;
  if (instance.id !== node.id || instance.name !== node.name || instance.status !== 'RUNNING' || nic?.networkIP !== node.privateIp
    || nic.accessConfigs?.length !== 1 || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address || '')) throw new Error('WORKSPACE_IDENTITY');
  return { node, address };
}

/** → { 결과, 끝코드, 오류글 }. 서버는 성공이든 멈춤이든 끝에 판정 한 줄을 낸다 — 그 줄이 없을 때만(신원 불일치 · 원문이 죽음 · 연결 끊김) 던진다. */
async function 원격실행(짐, { 시간제한ms = 180_000 } = {}) {
  const { node, address } = await 노드주소();
  짐 = { ...짐, expect: { id: node.id, project: PROJECT } };
  const known = path.join(os.tmpdir(), 'synk-collect-watch-' + crypto.randomUUID());
  fs.writeFileSync(known, node.alias + ' ' + node.hostKey + '\n', { flag: 'wx', mode: 0o600 });
  try {
    const { code, stdout, stderr } = await new Promise((resolve) => {
      const child = execFile('ssh', ['-i', path.join(os.homedir(), '.ssh', node.key), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
        '-o', 'UserKnownHostsFile=' + known.replaceAll('\\', '/'), '-o', 'HostKeyAlias=' + node.alias, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=10',
        'synk@' + address, 'sudo -n python3 -'], { shell: false, windowsHide: true, timeout: 시간제한ms, maxBuffer: 4_000_000, encoding: 'utf8' },
      (error, out, err) => resolve({ code: error ? (error.code ?? 1) : 0, stdout: out || '', stderr: err || '' }));
      child.stdin.end(원격원문(짐));
    });
    const 줄 = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || '';
    let 결과 = null;
    try { 결과 = JSON.parse(줄); } catch { /* 아래에서 */ }
    // 판정 줄을 받지 못했다 — 연결이 끊긴 것이면 서버는 정해진 끝까지 가니 --상태로 본다
    if (!결과 || typeof 결과 !== 'object' || Array.isArray(결과)) throw new Error(`REMOTE_FAILED(${code}) 서버 판정을 받지 못했다(--상태로 본다) ${가리기(stderr).slice(-400)}`);
    if (결과.instanceId !== node.id || 결과.project !== PROJECT) throw new Error('REMOTE_IDENTITY');
    return { 결과, 끝코드: code, 오류글: stderr };
  } finally { try { fs.unlinkSync(known); } catch { /* 이미 없음 */ } }
}

/** 오류 글에 봇 열쇠 꼴이 섞여도 찍지 않는다(서버 쪽 오류가 설정 파일 줄을 되돌려 줄 때를 막는다). */
function 가리기(글) {
  return String(글 || '').replace(/\d{5,20}:[A-Za-z0-9_-]{30,80}/g, '<열쇠>');
}

function 미리보기() {
  return {
    파일: 깔파일().map((f) => ({ 원격: f.path, 로컬: f.로컬, sha256: f.sha256, 크기: f.크기 })),
    텔레그램자격: '/etc/synk-pulse-request-alert/telegram.env(PULSE 알림이 깐 파일을 읽기만 한다)',
    다음: 'node tools/collect-watch/install.cjs --확인 (원격 읽기만) → --설치 --타이머끔 → --시험 → --설치 → --상태',
  };
}

const 방식들 = { '--설치': 'install', '--확인': 'check', '--시험': 'test', '--끄기': 'off', '--상태': 'status' };

/** 인자를 엄격하게 읽는다 — 모르는 옵션 · 방식 둘 · 설치 밖의 --타이머끔은 멈춘다. → { 방식, 옵션 } */
function 인자읽기(argv) {
  const 옵션 = {};
  const 고른 = [];
  for (const a of argv) {
    if (Object.hasOwn(방식들, a)) 고른.push(방식들[a]); // constructor · toString 같은 이름이 방식으로 읽히지 않게
    else if (a === '--타이머끔') 옵션.타이머끔 = true;
    else throw new Error(`USAGE: 모르는 인자 ${a} — 쓰는 법은 이 파일 머리말`);
  }
  if (고른.length > 1) throw new Error('USAGE: 방식은 하나만(--설치 · --확인 · --시험 · --끄기 · --상태)');
  if (옵션.타이머끔 && 고른[0] !== 'install') throw new Error('USAGE: --타이머끔은 --설치와만 쓴다');
  return { 방식: 고른[0] || null, 옵션 };
}

/** 서버가 낸 판정을 읽는다(GPT collect-server-backend 3회차 GC1). 켜고 끄는 손과 됐는지 보는 눈을 서버 한 곳에 둔다 — PC는 파일 · 자격 · 타이머
 *  값을 다시 판정하지 않고, 서버가 이 물음(방식 · 타이머끔)에 ok와 끝(done)으로 답했고 끝 코드도 0인지만 본다. 서버 신원은 원격실행이 먼저 본다. */
function 판정(방식, 결과, 옵션 = {}, 끝코드 = 0) {
  return 끝코드 === 0 && 결과?.ok === true && 결과.stage === 'done' && 결과.mode === 방식
    && 결과.holdTimer === (방식 === 'install' && 옵션.타이머끔 === true);
}

/** 사람에게 보이는 끝 글 — 서버 판정과 그때의 타이머 상태로만 쓴다. */
function 끝글(방식, 결과, 옵션 = {}, 됨 = false) {
  if (결과?.stage === 'BUSY') {
    const 쥔 = 결과.holder || {};
    return `다른 회차(${쥔.mode || '모름'}, pid ${쥔.pid ?? '모름'}, ${쥔.since || '시각 모름'}부터)가 서버 잠금을 쥐고 있어 아무것도 바꾸지 않았다 — 그 회차가 끝난 뒤 다시 한다.`;
  }
  if (결과?.stage === 'LOCK_PLACE') return '서버의 잠금 자리(/run/synk-collect-watch-install.lock)가 root의 일반 파일이 아니라 아무것도 바꾸지 않았다 — 서버에서 그 자리를 본다.';
  if (방식 === 'install') {
    if (됨) {
      return 옵션.타이머끔 ? '깔았고 타이머를 끈 채 돌린 한 회차가 끝까지 돌았다. 서버가 타이머가 꺼져 있음까지 읽었다 — 다음: --시험 → --설치'
        : '설치됨 — 타이머를 끈 채 돌린 첫 회차와 켜기 앞 검증을 지난 뒤 타이머를 켰고, 서버가 켜짐 · 돎을 읽었다. --상태로 다음 회차를 본다.';
    }
    const t = 결과?.timer;
    const 타이머 = t ? `${t.enabled || '?'} · ${t.active}` : '읽지 못함';
    const 단계 = [결과?.stage || '모름', 결과?.crash, 결과?.at].filter(Boolean).join(' · ');
    // 잠금을 잡다 멈췄거나 자격 파일을 보다 멈췄으면 타이머에 손대기 전이다(서버가 타이머 상태도 읽지 않았다)
    if (결과 && (!결과.at || 결과.at === 'config')) return `설치가 멈췄다(${단계}). 타이머에 손대기 전에 멈춰 아무것도 바꾸지 않았다 — 깔려 있던 판과 타이머가 그대로다. 위 결과를 본다.`;
    let 닫음 = '';
    if (결과?.closed) {
      // 다시 껐는지는 끄기의 끝 코드가 아니라 서버가 다시 읽고 낸 판정(closed.off)으로만 말한다(4회차 GH2). 판정이 없거나 거짓이면 꺼짐을 모르는 것이다
      const 껐다 = 결과.closed.off === true;
      const 모름 = `타이머가 꺼진 것을 확인하지 못했다(끄기 끝 코드 ${결과.closed.disable}). 검증을 마치지 못한 판이 켜진 채일 수 있으니 --상태로 보고 --끄기로 끈다.`;
      // 켠 뒤 되돌린 것과, 켜지 않았고(--타이머끔) 꺼짐 확인만 마치지 못한 것을 나눠 말한다(5회차 GM6)
      if (결과.holdTimer === true) 닫음 = 껐다 ? ' 이 설치는 타이머를 켜지 않았다. 꺼져 있는지 읽는 마지막 확인만 마치지 못했고, 서버가 한 번 더 끈 뒤 꺼진 것을 다시 읽었다.' : ` 이 설치는 타이머를 켜지 않았지만, 서버가 한 번 더 끈 뒤에도 ${모름}`;
      else 닫음 = 껐다 ? ' 켠 뒤 끝 확인 전에 멈춰 서버가 타이머를 다시 껐고, 꺼진 것까지 다시 읽었다.' : ` 켠 뒤 끝 확인 전에 멈췄는데, 서버가 다시 끈 뒤 ${모름}`;
    }
    return `설치가 멈췄다(${단계}). 지금 타이머는 ${타이머}.${닫음} 위 결과를 본다.`;
  }
  if (방식 === 'check') return 됨 ? '서버를 바꾸지 않고 확인했다 — 위 preview.wouldSend가 지금 깔면 보낼 글이다.' : '확인을 끝내지 못했다 — 위 결과를 본다.';
  if (방식 === 'off') return 됨 ? '타이머를 껐다.' : '타이머가 꺼지지 않았다 — 위 결과를 본다.';
  if (방식 === 'test') return 됨 ? '시험 한 줄을 보냈다.' : '시험 한 줄을 보내지 못했다 — 위 결과를 본다.';
  return 됨 ? '' : '상태를 다 읽지 못했다 — 위 결과를 본다.';
}

async function main(argv) {
  const { 방식, 옵션 } = 인자읽기(argv);
  if (!방식) { console.log(JSON.stringify(미리보기(), null, 2)); return 0; }
  // 설치는 도는 회차를 기다리고(100초 안) 타이머를 끈 채 한 회차를 돌려(90초 안) 끝을 보므로 다른 방식보다 오래 붙어 있는다
  const { 결과, 끝코드, 오류글 } = await 원격실행(짐만들기(방식, 옵션), { 시간제한ms: 방식 === 'install' ? 300_000 : 180_000 });
  console.log(가리기(JSON.stringify(결과, null, 2)));
  const 됨 = 판정(방식, 결과, 옵션, 끝코드);
  if (!됨 && 오류글.trim()) console.log('\n서버 오류 글(끝 400자):\n' + 가리기(오류글).slice(-400));
  const 글 = 끝글(방식, 결과, 옵션, 됨);
  if (글) console.log('\n' + 글);
  return 됨 ? 0 : 1;
}

module.exports = { 원격원문, 짐만들기, 가리기, 미리보기, 깔파일, 인자읽기, 판정, 끝글 };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (오류) => { console.error(가리기(오류.message)); process.exitCode = /^USAGE/.test(오류.message) ? 2 : 1; });
}
