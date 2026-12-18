'use strict';

// 수집 서버 감시(2026-12-03) — 회사 주 노드 스크립트(tools/collect-watch/watch.py)의 파이썬 시험을 돌리고,
// PC 설치 도구(install.cjs)가 짐을 바르게 싸고, 서버 원문이 잠금 · 켜기 앞 검증 · 마무리 문 · 서버 판정을 지키는지 본다. 서버 · 텔레그램은 건드리지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const 폴더 = path.join(__dirname, '..', 'tools', 'collect-watch');
const 설치 = require(path.join(폴더, 'install.cjs'));
const python = process.platform === 'win32' ? 'python' : 'python3';
// 시험에서만 쓰는 가짜 봇 열쇠(watch.test.py와 같은 꼴, 실제 열쇠가 아니다)
const 가짜자격 = `TELEGRAM_BOT_TOKEN=1234567890:${'A'.repeat(35)}\nTELEGRAM_CHAT_ID=6017495834\n`;
const 상수 = "OPT='/opt/synk-collect-watch';CFG='/etc/synk-pulse-request-alert/telegram.env';VAR='/var/lib/synk-collect-watch';UNIT='synk-collect-watch';LOCK='/run/synk-collect-watch-install.lock'";

// 원격 원문을 이 PC에서 그대로 돌린다(GPT collect-server-backend GB3). 서버 신원 · systemctl · 파일 쓰기 · 권한 바꿈 · 기다림 · 신호 걸기 ·
// 잠금(fcntl) · docker 조회만 가짜로 바꿔 끼우고, 무엇을 어떤 차례로 불렀는지의 기록과 서버가 낸 판정 줄을 받는다. 자격 파일 · 잠금 파일은 임시 폴더에 둔다.
// 깔 자리(/opt/… · /etc/systemd/…)는 임시 폴더의 root/ 아래로 옮겨, 원문의 해시 함수(sha)가 디스크에 쓴 파일을 그대로 읽게 한다(4회차 GB4).
// systemctl 흉내는 실제 명령과 같은 끝 코드 · 출력 짝을 돌려준다(GPT collect-server-backend GB5): is-active는 active일 때만 0이고
// 그 밖(inactive · activating · failed)은 3, show는 단위가 없어도 0과 LoadState=not-found, 버스 오류면 1과 빈 출력이다.
// show는 물은 속성(-p)만 싣고, 서비스는 ActiveState를 물었을 때만 다음 상태로 넘어간다. 그때 실은 ActiveState는 「답」 줄로, 그 조회에 준 한도(초)는
// 「한도」 줄로 기록에 남긴다 — 시험이 어느 조회에서 회차가 끝났다고 읽었는지 찾는다(3회차 GA2, 4회차 GB6 · GH3).
//   단위.있음      단위 파일이 이미 깔려 있나(처음 깔 때는 false — disable이 1로 끝나고 daemon-reload 뒤에 읽힌다)
//   단위.타이머    처음 타이머 상태(active면 enabled, 아니면 disabled)
//   단위.켬        처음 타이머의 UnitFileState를 따로 정한다. enabled-runtime이면 링크가 /run에 있어 disable --runtime으로만 지워진다
//   단위.서비스    서비스 상태를 물을 때마다 차례로 돌려줄 ActiveState(마지막 것을 되풀이한다)
//   단위.조회실패  이 단위를 물으면(show · is-active · is-enabled) 늘 버스 오류
//   단위.조회시간  서비스의 ActiveState 조회 한 번이 걸리는 초(가짜 시계를 그만큼 민다)
//   단위.끄기 · 다시읽기 · 돌림 · 켜기   disable · daemon-reload · start · enable의 끝 코드(0이 아니면 실패, 돌림이 실패하면 Result=exit-code).
//                  끄기 · 켜기는 차례 목록도 된다 — [0, 1]이면 첫 끄기는 되고 두 번째부터 실패한다
//   단위.끈상태    끄기가 될 때마다 차례로 남는 타이머의 { enabled(UnitFileState, null이면 속성이 빠짐), active }(마지막 것을 되풀이한다)
//   단위.켠상태    켜기가 된 뒤 타이머의 { enabled, active }
//   단위.돌림결과  start가 0으로 끝난 뒤 서비스가 보이는 [Result, ExecMainStatus]
//   단위.첫회차    start가 돌리는 한 회차. 이 판의 watch.py를 그대로 돌려 장부와 요약을 남기고, 상태 문서와 텔레그램의 답만 가짜다 —
//                  '조용'(보낼 알림이 없다), 'OK' · 'HTTP_401' 같은 답(알림 하나를 보내고 받는 답), '안돎'(0으로 끝났지만 요약을 남기지 않는다)
//   단위.돌린뒤타이머  첫 회차 뒤 타이머의 { enabled, active }(그 사이 남이 손댄 꼴)
//   단위.결과조회실패  서비스의 Result를 물으면 버스 오류
//   단위.켠뒤실패  켠 뒤(--타이머끔은 첫 회차 뒤) 타이머를 물을 때 처음 몇 번 버스 오류
//   단위.켠뒤신호  켠 뒤(--타이머끔은 첫 회차 뒤) 타이머를 처음 물을 때 원문이 건 TERM 처리기를 부른다(처리기가 없으면 실제 TERM처럼 그 자리에서 죽는다)
// 그 밖에: 잠금(남이 쥐고 있으면 그쪽이 적어 둔 글), 잠금주인(잠금 파일 주인 uid — 이 PC가 리눅스 CI여도 서버처럼 0으로 보인다),
//   잠금자리('폴더' · '링크' — 잠금 자리에 일반 파일이 아닌 것이 있다), 권한([mode, uid] — 서버의 자격 파일 권한 · 주인), 뒤권한(첫 회차 뒤의 [mode, uid]),
//   디스크바꿈({자리: '쓴뒤' | '돌린뒤'} — 쓴 직후나 첫 회차 뒤에 디스크의 그 파일을 바꾼다), 읽기예외(이 판의 watch.py를 n번째로 읽을 때 RuntimeError),
//   신원({ id, project } — 짐이 기대하는 서버 신원. 가짜 메타데이터는 fake-node · synk-bake-unmet27이다),
//   방(여러 회차가 함께 쓰는 임시 폴더, 지우기는 부른 쪽이 한다), 멈춤(이 자리에 파일이 생길 때까지 잠금을 쥔 채 첫 systemctl 앞에서 기다린다)
// 가짜 잠금은 커널 flock처럼 여러 프로세스 가운데 하나만 쥐게 한다(잠금 파일 옆 .held). 배타 잠금(LOCK_EX)이 아니면 오류이고, LOCK_NB 없이
// 남이 쥔 잠금을 부르면 실제로는 풀릴 때까지 기다리므로 그것도 오류로 알린다(4회차 GB1). docker 조회는 앱이 없는 꼴로 고정한다(4회차 GB8).
function 흉내짓기(짐, { 자격 = null, 단위 = {}, 잠금 = null, 잠금주인 = 0, 잠금자리 = null, 권한 = [0o600, 0], 뒤권한 = null, 디스크바꿈 = {}, 읽기예외 = 0,
  신원 = {}, 방: 함께방 = null, 멈춤 = null } = {}) {
  const 판 = { 있음: true, 타이머: 'active', 켬: null, 서비스: ['inactive'], 조회실패: [], 조회시간: 0, 끄기: 0, 다시읽기: 0, 돌림: 0, 켜기: 0,
    끈상태: [{ enabled: 'disabled', active: 'inactive' }], 켠상태: { enabled: 'enabled', active: 'active' }, 돌림결과: null, 결과조회실패: false,
    첫회차: '조용', 돌린뒤타이머: null, 켠뒤실패: 0, 켠뒤신호: false, ...단위, 잠금주인, 권한, 뒤권한, 디스크바꿈, 읽기예외, 멈춤 };
  const 방 = 함께방 || fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-remote-'));
  try {
    const 자격파일 = path.join(방, 'telegram.env');
    if (자격 !== null) fs.writeFileSync(자격파일, 자격);
    const 잠금파일 = path.join(방, 'install.lock');
    // 남이 쥔 잠금은 쥔 쪽이 적은 글과, 가짜 flock이 「누가 쥐었음」으로 읽는 옆 파일(.held)로 둔다
    if (잠금 !== null) { fs.writeFileSync(잠금파일, JSON.stringify(잠금)); fs.writeFileSync(잠금파일 + '.held', ''); }
    if (잠금자리 === '폴더') fs.mkdirSync(잠금파일);
    if (잠금자리 === '링크') fs.symlinkSync(path.join(방, '없는-곳'), 잠금파일);
    const 글 = (p) => JSON.stringify(p.replaceAll('\\', '/'));
    let 원문 = 설치.원격원문({ ...짐, expect: { id: 'fake-node', project: 'synk-bake-unmet27', ...신원 } });
    assert.ok(원문.includes(상수) && 원문.includes("out={'mode'"), '바꿔 끼울 자리가 원문에 있다');
    // OPT는 짐의 watch.py를 찾는 열쇠라 그대로 둔다(깔 자리는 아래 가짜 open · put이 root/ 아래로 옮긴다)
    원문 = 원문.replace(상수, `OPT='/opt/synk-collect-watch';CFG=${글(자격파일)};VAR=${글(path.join(방, 'var'))};UNIT='synk-collect-watch';LOCK=${글(잠금파일)}`);
    // os의 쓰기 · 기다림 · 신호 · subprocess.run은 첫 줄(import) 바로 뒤에서, 원문의 함수(meta · sh · put · watch_ns)와 open은 정의가 다 끝난 뒤(out= 앞)에서
    // 바꿔 끼운다. 윈도우에 없는 O_NOFOLLOW · SIGHUP은 채우고, 신호 걸기는 처리기를 _SIG에 받아 두기만 한다
    const 가짜os = String.raw`import sys as _sys,time as _time,types as _types,signal as _signal,atexit as _atexit
def _log(*a):print('LOG '+json.dumps(list(a),ensure_ascii=False),file=_sys.stderr,flush=True)
_REAL={n:getattr(os,n,None) for n in ('makedirs','mkdir','chown','chmod','replace','rename','unlink','remove')}
for _n in _REAL:setattr(os,_n,(lambda n:lambda *a,**k:_log(n,str(a[0]) if a else ''))(_n))
os.O_NOFOLLOW=getattr(os,'O_NOFOLLOW',0)
_SIG={}
_signal.SIGHUP=getattr(_signal,'SIGHUP',1);_signal.signal=lambda n,h:_SIG.__setitem__(n,h)
_rsleep=_time.sleep;_rmono=_time.monotonic;_clock=[0.0]
def _tick():
 _clock[0]+=10
 return _clock[0]
_time.monotonic=_tick
_time.sleep=lambda s:_log('sleep',s)
_rrun=subprocess.run
def _run(a,*r,**k):
 _log('run',*a)
 if list(a[:2])==['docker','inspect']:return subprocess.CompletedProcess(a,1,'[]','Error: No such object: '+str(a[-1]))
 return _rrun(a,*r,**k)
subprocess.run=_run
`;
    const 가짜함수 = String.raw`def meta(p):return {'instance/id':'fake-node','project/project-id':'synk-bake-unmet27'}.get(p)
_SD=json.loads(${JSON.stringify(JSON.stringify(판))})
_ROOT=${글(path.join(방, 'root'))}
_TM={'load':'loaded' if _SD['있음'] else 'not-found','active':_SD['타이머'],'enabled':_SD['켬'] or ('enabled' if _SD['타이머']=='active' else 'disabled'),'armed':False,'fails':0}
_SV={'states':list(_SD['서비스']),'result':'success','status':'0'}
_BUS='Failed to connect to bus: Connection refused'
def _r(code=0,out='',err=''):return {'code':code,'out':out,'err':err}
def _pop(v):return v.pop(0) if len(v)>1 else v[0]
def _next():return _pop(_SV['states'])
def _code(k):
 v=_SD[k]
 return _pop(v) if isinstance(v,list) else v
_PAUSED=[False]
def sh(a,t=120):
 _log('sh',*a)
 if a[:1]!=['systemctl']:return _r()
 if _SD['멈춤'] and not _PAUSED[0]:
  _PAUSED[0]=True;_log('멈춤');e=_rmono()+120
  while not os.path.exists(_SD['멈춤']) and _rmono()<e:_rsleep(0.05)
 v=a[1];u=next((x for x in a[2:] if x.startswith(UNIT+'.')),'');T=u.endswith('.timer');Q=v in ('show','is-active','is-enabled')
 q=[a[i+1] for i in range(2,len(a)-1) if a[i]=='-p'] if v=='show' else []
 if u in _SD['조회실패'] and Q:return _r(1,'',_BUS)
 if v=='show' and not T and 'Result' in q and _SD['결과조회실패']:return _r(1,'',_BUS)
 if T and Q and _TM['armed']:
  if _SD['켠뒤신호']:
   _TM['armed']=False;h=_SIG.get(_signal.SIGTERM)
   if not callable(h):os._exit(143)
   h(_signal.SIGTERM,None)
  if _TM['fails']>0:_TM['fails']-=1;return _r(1,'',_BUS)
 if v=='show':
  A=not q or 'ActiveState' in q
  if T:p={'LoadState':_TM['load'],'ActiveState':_TM['active'],'UnitFileState':_TM['enabled'] if _TM['load']=='loaded' else '','LastTriggerUSec':'n/a','NextElapseUSecRealtime':''}
  else:
   p={'LoadState':_TM['load'],'Result':_SV['result'],'ExecMainStatus':_SV['status']}
   if A:p['ActiveState']=_next();_log('한도',u,t);_clock[0]+=_SD['조회시간']
  if A:_log('답',u,p['ActiveState'])
  return _r(0,'\n'.join(k+'='+p[k] for k in (q or p) if p.get(k) is not None))
 if v=='is-active':
  s=_TM['active'] if T else _next()
  _log('답',u,s)
  return _r(0 if s=='active' else 3,s)
 if v=='is-enabled':
  return _r(1,'','Failed to get unit file state for '+u+': No such file or directory') if _TM['load']!='loaded' else _r(0 if _TM['enabled']=='enabled' else 1,_TM['enabled'] or '')
 if v=='disable':
  if _TM['load']!='loaded':return _r(1,'','Failed to disable unit: Unit file '+u+' does not exist.')
  # disable은 한 번에 한 곳의 켬만 지운다 — --runtime이면 /run(enabled-runtime), 아니면 /etc다. 끄기 · 끈상태는 /etc 쪽만 정한다
  R=_TM['enabled']=='enabled-runtime'
  if '--runtime' in a:
   if R:_TM['enabled']='disabled'
   return _r()
  c=_code('끄기')
  if c:return _r(c,'','Failed to disable unit: Access denied')
  s=_pop(_SD['끈상태']);_TM.update(enabled='enabled-runtime' if R else s['enabled'],active=s['active'],armed=False);return _r()
 if v=='daemon-reload':
  if _SD['다시읽기']:return _r(_SD['다시읽기'],'','Failed to reload daemon: Access denied')
  _TM['load']='loaded';return _r()
 if v=='start':
  c=_SD['돌림'] or _first(_SD['첫회차']);res,st=_SD['돌림결과'] or (('success','0') if c==0 else ('exit-code',str(c)))
  _SV.update(states=['inactive' if res=='success' else 'failed'],result=res,status=st)
  if _SD['뒤권한']:_SD['권한']=_SD['뒤권한']
  for x in [x for x,w in _SD['디스크바꿈'].items() if w=='돌린뒤']:_bump(x)
  _TM.update(_SD['돌린뒤타이머'] or {})
  if P.get('holdTimer'):_TM.update(armed=True,fails=_SD['켠뒤실패'])
  return _r(0 if c==0 else 1,'','' if c==0 else 'Job for '+u+' failed because the control process exited with error code.')
 if v=='enable':
  c=_code('켜기')
  if c:return _r(c,'','Failed to enable unit: Access denied')
  s=_SD['켠상태'];_TM.update(enabled=s['enabled'],active=s['active'],armed=True,fails=_SD['켠뒤실패']);return _r()
 return _r()
def _map(p):return _ROOT+p if isinstance(p,str) and p.startswith(('/opt/','/etc/systemd/')) else p
_ropen=open
def open(p,*a,**k):return _ropen(_map(p),*a,**k)
def _bump(p):
 with _ropen(_map(p),'ab') as f:f.write(b'# changed on disk\n')
def _mkdirs(d):
 # 원문 os.makedirs는 안에서 가짜 mkdir을 부르므로 진짜 mkdir로 한 단씩 만든다
 if os.path.isdir(d):return
 _mkdirs(os.path.dirname(d));_REAL['mkdir'](d)
def put(path,data,mode):
 _log('put',path);q=_map(path);_mkdirs(os.path.dirname(q))
 with _ropen(q,'wb') as f:f.write(data)
 if _SD['디스크바꿈'].get(path)=='쓴뒤':_bump(path)
_rstat=os.stat
def _stat(p,*a,**k):
 s=_rstat(p,*a,**k)
 if p!=CFG:return s
 m,u=_SD['권한']
 return os.stat_result((0o100000|m,s.st_ino,s.st_dev,s.st_nlink,u,0,s.st_size,int(s.st_atime),int(s.st_mtime),int(s.st_ctime)))
os.stat=_stat
_rfstat=os.fstat
def _fstat(fd):
 s=_rfstat(fd)
 return os.stat_result((s.st_mode,s.st_ino,s.st_dev,s.st_nlink,_SD['잠금주인'],0,s.st_size,int(s.st_atime),int(s.st_mtime),int(s.st_ctime)))
os.fstat=_fstat
_ns=watch_ns;_NS=[0]
def watch_ns():
 _NS[0]+=1
 if _NS[0]==_SD['읽기예외']:raise RuntimeError('watch.py를 읽다 뜻밖의 오류')
 return _ns()
def _first(w):
 # 서비스가 도는 한 회차 → 끝 코드. 서비스가 하는 일이라 os의 가짜를 잠깐 걷고 진짜로 쓴다(장부 잠금은 설치 잠금의 흉내와 섞이지 않게 쓰지 않는다)
 if w=='안돎':return 0
 fake={n:getattr(os,n) for n in _REAL}
 for n,f in _REAL.items():setattr(os,n,f)
 try:
  ns=_ns();ns['fcntl']=None
  lane={'state':'idle' if w=='조용' else 'stopped','job':None,'since':None,'stopReason':None if w=='조용' else 'LOGIN_EXPIRED'}
  doc={'version':1,'generatedAt':ns['iso'](ns['utc_now']()),'lanes':{'gpt':lane},'jobs':[],'quotas':{},'screen':{'pendingJudge':0,'lastRunAt':None},'outbox':{},'alerts':[]}
  with contextlib.redirect_stdout(io.StringIO()):
   return ns['main']([],state_dir=VAR,config_path=CFG,reader=lambda:{'ok':True,'body':json.dumps(doc)},sender=lambda c,t:(w=='OK',w))
 finally:
  for n,f in fake.items():setattr(os,n,f)
def _unheld():
 try:_REAL['unlink'](LOCK+'.held')
 except OSError:pass
def _flock(fd,op):
 _log('flock')
 if op not in (2,2|4):raise RuntimeError('배타 잠금(LOCK_EX)이 아니다: %r'%op)
 try:h=os.open(LOCK+'.held',os.O_WRONLY|os.O_CREAT|os.O_EXCL)
 except FileExistsError:
  if not op&4:raise RuntimeError('LOCK_NB 없이 잠그면 남이 쥔 동안 기다린다 — 바로 BUSY로 끝나지 않는다')
  raise BlockingIOError(11,'Resource temporarily unavailable')
 os.close(h);_atexit.register(_unheld)
_sys.modules['fcntl']=_types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,LOCK_UN=8,flock=_flock)
`;
    const 첫줄끝 = 원문.indexOf('\n') + 1;
    원문 = 원문.slice(0, 첫줄끝) + 가짜os + 원문.slice(첫줄끝);
    const 끝 = 원문.indexOf("out={'mode'");
    원문 = 원문.slice(0, 끝) + 가짜함수 + 원문.slice(끝);
    return { 원문, 방, 잠금파일, 지울방: !함께방 };
  } catch (오류) {
    if (!함께방) fs.rmSync(방, { recursive: true, force: true });
    throw 오류;
  }
}
/** 흉내 한 회차가 끝난 뒤 → { r, 기록, 결과, 잠금글, 방목록 }. 기록은 가짜가 남긴 줄, 결과는 서버 판정 줄, 잠금글은 잠금 자리에 남은 것이다. */
function 흉내읽기({ 방, 잠금파일, 지울방 }, r) {
  try {
    const 기록 = String(r.stderr || '').split(/\r?\n/).filter((줄) => 줄.startsWith('LOG ')).map((줄) => JSON.parse(줄.slice(4)));
    // 서버 판정은 성공이든 멈춤이든 stdout 마지막 줄이다
    let 결과 = null;
    try { 결과 = JSON.parse(String(r.stdout || '').trim().split(/\r?\n/).at(-1)); } catch { /* 판정 줄이 없다 */ }
    // 잠금 자리에 남은 것: 일반 파일이면 그 글, 폴더 · 링크면 그 꼴, 없으면 null
    let 잠금글 = null;
    try {
      const 꼴 = fs.lstatSync(잠금파일);
      잠금글 = 꼴.isSymbolicLink() ? '<링크>' : 꼴.isDirectory() ? '<폴더>' : fs.readFileSync(잠금파일, 'utf8');
    } catch { /* 없다 */ }
    return { r, 기록, 결과, 잠금글, 방목록: fs.readdirSync(방).sort() };
  } finally { if (지울방) fs.rmSync(방, { recursive: true, force: true }); }
}
function 원격흉내(짐, 옵션 = {}) {
  const 준비 = 흉내짓기(짐, 옵션);
  const r = spawnSync(python, ['-X', 'utf8', '-B', '-'], { input: 준비.원문, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return 흉내읽기(준비, r);
}
// 같은 흉내를 따로 띄운다 — 한 회차가 잠금을 쥔 채 멈춘 동안 다른 회차를 돌려 보는 시험이 쓴다
function 원격흉내띄움(짐, 옵션 = {}) {
  const 준비 = 흉내짓기(짐, 옵션);
  return new Promise((resolve, reject) => {
    const 자식 = spawn(python, ['-X', 'utf8', '-B', '-'], { windowsHide: true });
    let stdout = '';
    let stderr = '';
    자식.stdout.setEncoding('utf8').on('data', (조각) => { stdout += 조각; });
    자식.stderr.setEncoding('utf8').on('data', (조각) => { stderr += 조각; });
    const 시한 = setTimeout(() => 자식.kill(), 120000);
    자식.on('error', (오류) => { clearTimeout(시한); reject(오류); });
    자식.on('close', (status) => {
      clearTimeout(시한);
      try { resolve(흉내읽기(준비, { status, stdout, stderr })); } catch (오류) { reject(오류); }
    });
    자식.stdin.end(준비.원문);
  });
}
const 쓰기 = (줄) => ['makedirs', 'mkdir', 'chown', 'chmod', 'replace', 'rename', 'unlink', 'remove', 'put'].includes(줄[0]);
const 줄들 = (기록) => 기록.map((줄) => 줄.join(' '));
const 끄기 = 'sh systemctl disable --now synk-collect-watch.timer';
const 런타임끄기 = 'sh systemctl disable --runtime synk-collect-watch.timer';
const 다시읽기 = 'sh systemctl daemon-reload';
const 돌림 = 'sh systemctl start synk-collect-watch.service';
const 켜기 = 'sh systemctl enable --now synk-collect-watch.timer';
const 쓰기줄 = (줄) => /^(?:makedirs|mkdir|chown|chmod|replace|rename|unlink|remove|put) /.test(줄);
// 회차가 끝났는지 서비스 상태를 묻는 줄(돌린 뒤 결과를 읽는 Result 물음은 빼고)
const 서비스물음 = (줄) => /^sh systemctl (?:show|is-active) synk-collect-watch\.service(?: |$)/.test(줄) && !줄.includes('Result');
// 타이머의 켬과 돎을 한 번에 읽는 줄(켜기 앞 · 끝 확인 · 마무리 문 뒤)
const 타이머물음 = (줄) => 줄 === 'sh systemctl show synk-collect-watch.timer -p LoadState -p ActiveState -p UnitFileState';
const 꺼짐 = { load: 'loaded', enabled: 'disabled', active: 'inactive' };
const 켜짐 = { load: 'loaded', enabled: 'enabled', active: 'active' };
/** 명령들이 모두 기록에 있고 이 차례대로 나왔나. 하나라도 없으면(-1) 떨어진다(GPT collect-server-backend GB6). → 각 자리 */
function 차례대로(기록, 명령들) {
  const 글 = 줄들(기록);
  let 앞 = -1;
  return 명령들.map((명령) => {
    const 자리 = typeof 명령 === 'function' ? 글.findIndex((줄, i) => i > 앞 && 명령(줄)) : 글.indexOf(명령, 앞 + 1);
    assert.ok(자리 > 앞, `${typeof 명령 === 'function' ? 명령.name || '조건' : 명령}이(가) ${앞}번 뒤에 없다:\n${글.join('\n')}`);
    앞 = 자리;
    return 자리;
  });
}
const 보임 = (됨) => `${됨.r.stdout}\n${됨.r.stderr}`.slice(-3000);

test('감시 스크립트 파이썬 시험이 통과하고 임시 폴더를 남기지 않는다', (t) => {
  // 파이썬의 임시 자리를 빈 폴더로 돌려, 시험이 만든 DB · 장부 · 설정 폴더가 끝난 뒤 남지 않는지 본다(GPT collect-server-backend GD10)
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-pytest-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const r = spawnSync(python, ['-X', 'utf8', '-B', path.join(폴더, 'watch.test.py')], { encoding: 'utf8', windowsHide: true, timeout: 120000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', TMPDIR: 임시, TEMP: 임시, TMP: 임시 } });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`.slice(-4000));
  assert.match(r.stderr, /\nOK\s*$/);
  assert.deepEqual(fs.readdirSync(임시), []);
});

test('감시 칸 목록이 워크스페이스 수집 칸과 같고, 이 시험이 워크스페이스 목록을 직접 읽는다', () => {
  // 파이썬 시험(test_status_names_match_the_workspace)도 같은 대조를 하지만 파이썬이 연 파일은 관련 시험 지도(tools/ci읽기기록.cjs)에 남지 않아,
  // 워크스페이스에 칸만 더한 push가 이 시험을 고르지 못했다(12-18 「강사 모집」 c4b2768e4 뒤 master 안전 시험이 깨짐). Node에서 읽어 지도에 잇는다.
  const 워크스페이스 = fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'collected.mjs'), 'utf8')
    .match(/export const COLLECTED_SECTIONS=Object\.freeze\(\[([^\]]*)\]\)/);
  assert.ok(워크스페이스, 'collected.mjs에서 COLLECTED_SECTIONS를 찾지 못했다');
  const 감시 = fs.readFileSync(path.join(폴더, 'watch.py'), 'utf8').match(/^SECTIONS = \{([^}]*)\}/m);
  assert.ok(감시, 'watch.py에서 SECTIONS를 찾지 못했다');
  assert.deepEqual([...감시[1].matchAll(/'([a-z]+)':/g)].map((m) => m[1]), [...워크스페이스[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]));
});

test('깔 파일 셋의 자리와 해시가 저장소 바이트와 같고 LF다', () => {
  const 파일 = 설치.깔파일();
  assert.deepEqual(파일.map((f) => f.path), ['/opt/synk-collect-watch/watch.py', '/etc/systemd/system/synk-collect-watch.service', '/etc/systemd/system/synk-collect-watch.timer']);
  for (const f of 파일) {
    const 바이트 = fs.readFileSync(path.join(폴더, f.로컬));
    assert.equal(f.sha256, crypto.createHash('sha256').update(바이트).digest('hex'));
    assert.equal(Buffer.from(f.b64, 'base64').equals(바이트), true);
    assert.equal(f.mode, '644');
    assert.equal(바이트.includes(13), false, `${f.로컬}은 LF여야 서버에 그대로 깔린다`);
  }
});

test('짐에는 깔 파일만 있고 열쇠 · 장부가 없다', () => {
  for (const 방식 of ['install', 'check', 'test', 'off', 'status']) {
    const 짐 = 설치.짐만들기(방식);
    assert.deepEqual(Object.keys(짐).sort(), ['files', 'mode']);
    assert.doesNotMatch(설치.원격원문(짐), /TELEGRAM_BOT_TOKEN=|\d{5,20}:[A-Za-z0-9_-]{30,80}/);
  }
  assert.equal(설치.짐만들기('install', { 타이머끔: true }).holdTimer, true);
  assert.equal(설치.짐만들기('status', { 타이머끔: true }).holdTimer, undefined);
});

test('원격 원문은 서버 신원을 확인하기 전에 잠금도 쓰기도 하지 않고, 확인 방식은 쓰는 명령 없이 읽기 전용으로만 돈다', () => {
  const 원문 = 설치.원격원문({ ...설치.짐만들기('install'), expect: { id: '0', project: 'nope' } });
  // 이 PC · CI에는 GCE 메타데이터가 없어 신원이 맞지 않는다 — 잠금 · 파일 · 단위를 쓰기 전에 멈춰야 한다.
  const r = spawnSync(python, ['-X', 'utf8', '-'], { input: 원문, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /REMOTE_IDENTITY/);
  assert.equal(r.stdout.trim(), '');
  const 신원 = 원문.indexOf("'REMOTE_IDENTITY'");
  assert.ok(신원 > 0 && 신원 < 원문.indexOf('HELD=hold_lock()') && 신원 < 원문.indexOf("if P['mode']=='install':install()"), '신원 확인이 잠금 · 설치보다 앞');
  // 확인 방식은 쓰는 명령 없이 이 판의 watch.py를 읽기 전용(--dry-run)으로만 돌린다.
  const 확인 = 원문.slice(원문.indexOf("elif P['mode']=='check':"), 원문.indexOf("elif P['mode']=='test':"));
  assert.match(확인, /preview\(\)/);
  assert.doesNotMatch(확인, /put\(|enable|disable|daemon-reload|hold_lock/);
  const 미리 = 원문.slice(원문.indexOf('def preview():'), 원문.indexOf("out={'mode'"));
  assert.match(미리, /ns\['main'\]\(\['--dry-run'\],state_dir=VAR\)/);
  assert.doesNotMatch(미리, /put\(|makedirs|systemctl/);
});

test('자격 파일이 없거나 읽지 못하는 꼴(빈 파일 포함)이거나 root 0600이 아니면, 잠금 말고는 systemctl · 폴더 · 파일을 하나도 건드리지 않고 멈춘다(GPT collect-server-backend GB3 · GC1, 3회차 GC1)', () => {
  for (const 타이머끔 of [false, true]) {
    const 짐 = 설치.짐만들기('install', { 타이머끔 });
    const 없음 = 원격흉내(짐, { 자격: null });
    assert.equal(없음.r.status, 1, 보임(없음));
    assert.deepEqual([없음.결과.ok, 없음.결과.stage, 없음.결과.config, 없음.결과.at, 없음.결과.timer], [false, 'CONFIG_MISSING', null, 'config', undefined]);
    assert.deepEqual(없음.기록, [['flock']], '잠금을 쥔 뒤 자격을 보기 전에는 systemctl도 쓰기도 없다');
    assert.match(설치.끝글('install', 없음.결과, { 타이머끔 }, false), /CONFIG_MISSING · config.*타이머에 손대기 전에 멈춰 아무것도 바꾸지 않았다.*깔려 있던 판과 타이머가 그대로다/);
    for (const [자격, 코드] of [['', 'CONFIG_TOKEN_INVALID'], ['TELEGRAM_BOT_TOKEN=abc\nTELEGRAM_CHAT_ID=6017495834\n', 'CONFIG_TOKEN_INVALID'],
      [`TELEGRAM_BOT_TOKEN=1234567890:${'A'.repeat(35)}\nTELEGRAM_CHAT_ID=방\n`, 'CONFIG_CHAT_INVALID']]) {
      const 틀림 = 원격흉내(짐, { 자격 });
      assert.equal(틀림.r.status, 1, 보임(틀림));
      assert.deepEqual([틀림.결과.stage, 틀림.결과.config.check], ['CONFIG_INVALID', 코드]);
      assert.deepEqual(틀림.기록, [['flock']], `${코드}: 타이머도 끄지 않고 아무것도 쓰지 않는다`);
      assert.doesNotMatch(틀림.r.stdout + 틀림.r.stderr, /1234567890:A/, '열쇠 값은 찍지 않는다');
    }
    // 내용이 맞아도 root 0600이 아니면(그룹 · 남이 읽거나 주인이 root가 아님) 켠 뒤가 아니라 아무것도 바꾸기 전에 멈춘다
    for (const 권한 of [[0o644, 0], [0o640, 0], [0o600, 1000]]) {
      const 느슨 = 원격흉내(짐, { 자격: 가짜자격, 권한 });
      assert.equal(느슨.r.status, 1, 보임(느슨));
      assert.deepEqual([느슨.결과.stage, 느슨.결과.config], ['CONFIG_NOT_ROOT_0600', { mode: '0o' + 권한[0].toString(8), uid: 권한[1], gid: 0, check: 'OK' }]);
      assert.deepEqual(느슨.기록, [['flock']]);
      assert.equal(설치.판정('install', 느슨.결과, { 타이머끔 }, 느슨.r.status), false);
    }
  }
  // 맞는 자격이면 그제야 타이머를 끄고 폴더를 만들고 파일을 쓴다
  const 됨 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격 });
  assert.equal(됨.r.status, 0, 보임(됨));
  assert.ok(됨.기록.some(쓰기));
  assert.equal(됨.결과.config.check, 'OK');
});

test('설치는 두 방식 모두 한 차례를 따른다 — 잠금을 쥐고 타이머를 끄고, 서비스가 쉰다고 읽은 뒤에야 처음 쓰고, 타이머를 끈 채 돌린 한 회차와 켜기 앞 검증을 지나야 켠다. 판정은 서버가 낸다(GPT collect-server-backend GD1 · GB5 · GB6, 3회차 GC1 · GA2)', () => {
  for (const 타이머끔 of [false, true]) {
    // 기존 타이머가 켜져 있고 그 타이머가 시작한 회차가 아직 돈다(activating 둘 뒤 inactive). 흉내의 is-active는 실제처럼
    // inactive에 3을 돌려주므로, 끝 코드를 조회 실패로 읽는 회귀가 있으면 여기서 떨어진다(GB5)
    const 됨 = 원격흉내(설치.짐만들기('install', { 타이머끔 }), { 자격: 가짜자격, 단위: { 타이머: 'active', 서비스: ['activating', 'activating', 'inactive'] } });
    assert.equal(됨.r.status, 0, 보임(됨));
    const 글 = 줄들(됨.기록);
    // 단계가 하나도 빠지지 않고 이 차례다 — 빠지면 자리가 -1이라 떨어진다(GB6). --타이머끔은 켜지 않고 꺼져 있음을 읽는다
    차례대로(됨.기록, ['flock', 끄기, 서비스물음, 서비스물음, 서비스물음, 쓰기줄, 다시읽기, 돌림, ...(타이머끔 ? [타이머물음] : [켜기, 타이머물음])]);
    // 기록 전체의 첫 쓰기가 「타이머를 끈 뒤 서비스가 쉰다(inactive)고 읽은 조회」보다 뒤다 — 몇 번째 조회 뒤의 쓰기만 보지 않는다(3회차 GA2)
    const 끈자리 = 글.indexOf(끄기);
    const 쉼 = 글.findIndex((줄, i) => i > 끈자리 && 줄 === '답 synk-collect-watch.service inactive');
    const 첫쓰기 = 글.findIndex(쓰기줄);
    assert.ok(끈자리 > 0 && 쉼 > 끈자리, `타이머를 끈 뒤 서비스가 쉰다고 읽었다:\n${글.join('\n')}`);
    assert.ok(첫쓰기 > 쉼, `서비스가 쉰다고 읽기 전에는 기록 어디에도 쓰기가 없다:\n${글.join('\n')}`);
    assert.deepEqual(글.slice(끈자리, 쉼 + 1).filter((줄) => 줄.startsWith('답 synk-collect-watch.service')),
      ['답 synk-collect-watch.service activating', '답 synk-collect-watch.service activating', '답 synk-collect-watch.service inactive'], '도는 회차가 끝날 때까지 물었다');
    // 답 하나마다 ActiveState를 실은 서비스 조회가 하나 있고(4회차 GB6), 조회마다 기다림 한도(100초)에서 남은 시간만 준다(4회차 GH3)
    assert.equal(글.slice(끈자리, 쉼 + 1).filter(서비스물음).length, 3);
    const 한도 = 됨.기록.slice(끈자리, 쉼 + 1).filter((줄) => 줄[0] === '한도').map((줄) => 줄[2]);
    assert.ok(한도.length === 3 && 한도.every((초, i) => 초 > 0 && 초 <= 100 && (i === 0 || 초 < 한도[i - 1])), `조회 한도: ${한도}`);
    assert.equal(글.filter((줄) => 줄 === 돌림).length, 1);
    assert.equal(글.filter((줄) => 줄 === 켜기).length, 타이머끔 ? 0 : 1);
    assert.equal(글.filter((줄) => 줄 === 끄기).length, 1, '마무리 문은 끄지 않았다');
    // 서버 판정과 그 근거
    assert.deepEqual([됨.결과.ok, 됨.결과.stage, 됨.결과.mode, 됨.결과.holdTimer, 됨.결과.closed, 됨.결과.at], [true, 'done', 'install', 타이머끔, undefined, undefined]);
    assert.deepEqual(됨.결과.timerOff, { disable: 0, ...꺼짐 });
    assert.equal(됨.결과.settled, 'inactive');
    assert.deepEqual([됨.결과.firstRun.code, 됨.결과.firstRun.service.includes('Result=success')], [0, true]);
    assert.deepEqual(Object.keys(됨.결과.files), 설치.깔파일().map((f) => f.path));
    assert.ok(Object.values(됨.결과.written).every(Boolean) && Object.values(됨.결과.files).every(Boolean), '쓴 뒤와 켜기 앞에 다시 읽은 해시가 짐과 같다');
    assert.deepEqual(됨.결과.config, { mode: '0o600', uid: 0, gid: 0, check: 'OK' });
    assert.deepEqual(됨.결과.timer, 타이머끔 ? 꺼짐 : 켜짐);
    assert.deepEqual(타이머끔 ? 됨.결과.timerHeld : 됨.결과.timerOn, 타이머끔 ? 꺼짐 : 켜짐, '끝 확인은 켬과 돎을 함께 읽는다');
    assert.equal(설치.판정('install', 됨.결과, { 타이머끔 }, 됨.r.status), true);
    assert.equal(설치.판정('install', 됨.결과, { 타이머끔: !타이머끔 }, 됨.r.status), false, '다른 물음의 답으로 읽지 않는다');
    // 잠금 파일에는 누가(명령 · pid) 언제부터 쥐었는지 적는다
    const 쥔 = JSON.parse(됨.잠금글);
    assert.deepEqual([쥔.mode, 쥔.holdTimer, Number.isInteger(쥔.pid), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(쥔.since)], ['install', 타이머끔, true, true]);
  }
});

test('처음 깔 때는 끌 타이머가 없다 — disable이 1로 끝나도 단위가 없음(not-found)을 읽었으면 같은 차례로 깔고 한 회차를 돌린다', () => {
  const 처음 = 원격흉내(설치.짐만들기('install', { 타이머끔: true }), { 자격: 가짜자격, 단위: { 있음: false, 타이머: 'inactive' } });
  assert.equal(처음.r.status, 0, 보임(처음));
  assert.deepEqual(처음.결과.timerOff, { disable: 1, load: 'not-found', enabled: '', active: 'inactive' });
  차례대로(처음.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림, 타이머물음]);
  assert.ok(!줄들(처음.기록).includes(켜기));
  assert.deepEqual([처음.결과.ok, 처음.결과.timer], [true, 꺼짐]);
});

test('설치 첫 단계는 타이머의 영구 · 런타임 켬을 다 끄고, 켬이 남지 않았고 돌지도 않음을 읽은 뒤에야 처음 쓴다. 확인하지 못하면 아무것도 쓰지 않고 TIMER_NOT_OFF로 멈춘다(5회차 GM1)', () => {
  // enabled-runtime은 링크가 /run에 있어 disable --now만으로는 켬이 남는다 — 예전에는 파일을 바꾸고 첫 회차까지 돌린 뒤에야 TIMER_NOT_HELD로 멈췄다
  const 런타임 = 원격흉내(설치.짐만들기('install', { 타이머끔: true }), { 자격: 가짜자격, 단위: { 켬: 'enabled-runtime' } });
  assert.equal(런타임.r.status, 0, 보임(런타임));
  assert.deepEqual([런타임.결과.timerOff, 런타임.결과.timer], [{ disable: 0, ...꺼짐 }, 꺼짐]);
  차례대로(런타임.기록, [끄기, 런타임끄기, 타이머물음, 쓰기줄, 돌림]);
  // 끄기가 0으로 끝났어도 켬이 남았거나, 켬을 읽지 못했거나, 아직 돌면 꺼진 것이 아니다
  for (const 끈 of [{ enabled: 'enabled', active: 'inactive' }, { enabled: 'bad', active: 'inactive' }, { enabled: null, active: 'inactive' }, { enabled: 'disabled', active: 'active' }]) {
    const 남음 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 끈상태: [끈] } });
    assert.equal(남음.r.status, 1, 보임(남음));
    assert.deepEqual([남음.결과.stage, 남음.결과.timerOff], ['TIMER_NOT_OFF', { disable: 0, load: 'loaded', enabled: 끈.enabled ?? '', active: 끈.active }]);
    assert.ok(!남음.기록.some(쓰기) && !줄들(남음.기록).some((줄) => [다시읽기, 돌림, 켜기].includes(줄)), JSON.stringify(끈));
  }
});

test('첫 회차가 알림을 보내지 못했으면 서비스가 0으로 끝났어도 켜지 않고 멈춘다. 보낼 알림이 없어 보내지 않은 것은 실패가 아니다(5회차 GM2)', (t) => {
  for (const 타이머끔 of [false, true]) {
    const 짐 = 설치.짐만들기('install', { 타이머끔 });
    const 못보냄 = 원격흉내(짐, { 자격: 가짜자격, 단위: { 첫회차: 'HTTP_401' } });
    assert.equal(못보냄.r.status, 1, 보임(못보냄));
    assert.deepEqual([못보냄.결과.stage, 못보냄.결과.firstRun.code, 못보냄.결과.firstRun.failed, 못보냄.결과.timer], ['FIRST_RUN_NOT_SENT', 0, 'HTTP_401', 꺼짐]);
    assert.ok(못보냄.결과.firstRun.service.includes('Result=success') && !줄들(못보냄.기록).includes(켜기));
    for (const 첫회차 of ['조용', 'OK']) {
      const 됨 = 원격흉내(짐, { 자격: 가짜자격, 단위: { 첫회차 } });
      assert.deepEqual([됨.r.status, 됨.결과.firstRun.failed, 됨.결과.timer], [0, null, 타이머끔 ? 꺼짐 : 켜짐], 보임(됨));
    }
  }
  // start가 0으로 끝났는데 새 요약이 없으면 회차가 돌지 않은 것이다 — 앞 회차가 남긴 좋은 요약을 이 회차의 것으로 읽지 않는다
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-latest-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  assert.equal(원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 방 }).r.status, 0);
  const 안돎 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 방, 단위: { 첫회차: '안돎' } });
  assert.deepEqual([안돎.r.status, 안돎.결과.stage, 안돎.결과.timer], [1, 'FIRST_RUN_FAILED', 꺼짐], 보임(안돎));
});

test('서비스 상태를 읽지 못하면(버스 오류) 회차가 끝났다고 보지 않고, 아무것도 바꾸지 않은 채 타이머를 끈 채로 멈춘다(GPT collect-server-backend GD3)', () => {
  for (const 타이머끔 of [false, true]) {
    const 막힘 = 원격흉내(설치.짐만들기('install', { 타이머끔 }), { 자격: 가짜자격, 단위: { 조회실패: ['synk-collect-watch.service'] } });
    assert.equal(막힘.r.status, 1, 보임(막힘));
    assert.deepEqual([막힘.결과.ok, 막힘.결과.stage, 막힘.결과.timer], [false, 'RUN_NOT_SETTLED', 꺼짐], '타이머는 꺼진 채로 남는다');
    assert.ok(!막힘.기록.some(쓰기), '파일을 바꾸지 않는다');
    assert.ok(!줄들(막힘.기록).some((줄) => [다시읽기, 돌림, 켜기].includes(줄)));
  }
});

test('daemon-reload나 타이머를 끈 채 돌린 첫 회차가 실패하면 타이머를 켜지 않고 꺼진 채로 멈춘다 — start가 0으로 끝나도 서비스 결과가 실패이거나 결과를 읽지 못하면 실패다(GPT collect-server-backend GD2, 4회차 GB5)', () => {
  const 못읽힘 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 다시읽기: 1 } });
  assert.equal(못읽힘.r.status, 1, 보임(못읽힘));
  assert.deepEqual([못읽힘.결과.stage, 못읽힘.결과.daemonReload, 못읽힘.결과.timer], ['DAEMON_RELOAD_FAILED', 1, 꺼짐]);
  차례대로(못읽힘.기록, ['flock', 끄기, 쓰기줄, 다시읽기]);
  assert.ok(!줄들(못읽힘.기록).some((줄) => 줄 === 돌림 || 줄 === 켜기), '단위를 다시 읽지 못하면 돌리지도 켜지도 않는다');
  const 첫회차실패 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 돌림: 1 } });
  assert.equal(첫회차실패.r.status, 1, 보임(첫회차실패));
  assert.deepEqual([첫회차실패.결과.stage, 첫회차실패.결과.firstRun.code, 첫회차실패.결과.timer], ['FIRST_RUN_FAILED', 1, 꺼짐]);
  assert.ok(첫회차실패.결과.firstRun.service.includes('Result=exit-code'));
  차례대로(첫회차실패.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림]);
  assert.ok(!줄들(첫회차실패.기록).includes(켜기), '실패한 판을 매분 돌리지 않는다');
  // start의 끝 코드는 0인데 서비스가 실패로 끝났거나(Result · ExecMainStatus 중 하나라도) 그 결과를 읽지 못했다 — 끝 코드만으로 통과시키지 않는다
  for (const 단위 of [{ 돌림결과: ['exit-code', '1'] }, { 돌림결과: ['success', '1'] }, { 결과조회실패: true }]) {
    const 결과틀림 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위 });
    assert.equal(결과틀림.r.status, 1, 보임(결과틀림));
    assert.deepEqual([결과틀림.결과.stage, 결과틀림.결과.firstRun.code, 결과틀림.결과.timer], ['FIRST_RUN_FAILED', 0, 꺼짐], JSON.stringify(단위));
    if (단위.돌림결과) assert.ok(결과틀림.결과.firstRun.service.includes(`Result=${단위.돌림결과[0]}`) && 결과틀림.결과.firstRun.service.includes(`ExecMainStatus=${단위.돌림결과[1]}`));
    else assert.equal(결과틀림.결과.firstRun.service, null, '결과를 읽지 못했다');
    차례대로(결과틀림.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림]);
    assert.ok(!줄들(결과틀림.기록).includes(켜기), JSON.stringify(단위));
  }
});

test('타이머를 끄지 못했거나 도는 회차가 기다림 한도 안에 끝나지 않으면 파일을 바꾸지 않고, 켜기 자체가 실패하면 마무리 문이 다시 끈다', () => {
  const 안꺼짐 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 끄기: 1 } });
  assert.equal(안꺼짐.r.status, 1, 보임(안꺼짐));
  assert.deepEqual([안꺼짐.결과.stage, 안꺼짐.결과.closed], ['TIMER_NOT_OFF', undefined], '켜기 전이라 마무리 문은 돌지 않는다(옛 판이 그대로 돈다)');
  assert.ok(!안꺼짐.기록.some(쓰기));
  assert.ok(!줄들(안꺼짐.기록).some((줄) => [다시읽기, 돌림, 켜기].includes(줄)));
  const 안끝남 = 원격흉내(설치.짐만들기('install', { 타이머끔: true }), { 자격: 가짜자격, 단위: { 서비스: ['activating'] } });
  assert.equal(안끝남.r.status, 1, 보임(안끝남));
  assert.deepEqual([안끝남.결과.stage, 안끝남.결과.timer], ['RUN_NOT_SETTLED', 꺼짐]);
  assert.ok(!안끝남.기록.some(쓰기), '기다림이 끝나지 않으면 아무것도 쓰지 않는다');
  const 안켜짐 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 켜기: 1 } });
  assert.equal(안켜짐.r.status, 1, 보임(안켜짐));
  assert.deepEqual([안켜짐.결과.stage, 안켜짐.결과.closed.disable, 안켜짐.결과.closed.off, 안켜짐.결과.timer], ['TIMER_NOT_ON', 0, true, 꺼짐]);
  차례대로(안켜짐.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림, 켜기, 끄기]);
});

test('켜기 앞에서 모두 서버가 검증한다 — 쓴 뒤 디스크에서 다시 읽은 해시가 짐과 다르거나, 첫 회차 뒤 다시 읽은 해시 · 자격 파일이 달라졌으면 켜지 않고 꺼진 채 멈춘다(3회차 GC1, 4회차 GB4)', () => {
  // 해시는 원문의 sha가 임시 폴더로 옮긴 깔 자리의 파일을 실제로 읽어 셈한다 — 시험은 디스크의 파일만 바꾼다
  const watch자리 = '/opt/synk-collect-watch/watch.py';
  const 타이머자리 = '/etc/systemd/system/synk-collect-watch.timer';
  for (const 타이머끔 of [false, true]) {
    const 짐 = 설치.짐만들기('install', { 타이머끔 });
    // 쓴 직후 디스크의 파일이 바뀌었다 — 그 판으로 첫 회차를 돌리지도 않는다
    const 쓰자틀림 = 원격흉내(짐, { 자격: 가짜자격, 디스크바꿈: { [watch자리]: '쓴뒤' } });
    assert.equal(쓰자틀림.r.status, 1, 보임(쓰자틀림));
    assert.deepEqual([쓰자틀림.결과.stage, 쓰자틀림.결과.at, 쓰자틀림.결과.written[watch자리], 쓰자틀림.결과.timer], ['FILES_MISMATCH', 'files', false, 꺼짐]);
    assert.ok(!줄들(쓰자틀림.기록).some((줄) => [다시읽기, 돌림, 켜기].includes(줄)));
    // 첫 회차 뒤에 디스크의 파일이 바뀌어 켜기 앞에서 다시 읽은 해시가 다르다
    const 켜기앞틀림 = 원격흉내(짐, { 자격: 가짜자격, 디스크바꿈: { [타이머자리]: '돌린뒤' } });
    assert.equal(켜기앞틀림.r.status, 1, 보임(켜기앞틀림));
    assert.deepEqual([켜기앞틀림.결과.stage, 켜기앞틀림.결과.at, 켜기앞틀림.결과.written[타이머자리], 켜기앞틀림.결과.files[타이머자리], 켜기앞틀림.결과.timer],
      ['FILES_MISMATCH', 'verify', true, false, 꺼짐]);
    차례대로(켜기앞틀림.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림]);
    // 첫 회차 뒤 자격 파일이 root 0600이 아니게 됐다
    const 자격바뀜 = 원격흉내(짐, { 자격: 가짜자격, 뒤권한: [0o644, 0] });
    assert.equal(자격바뀜.r.status, 1, 보임(자격바뀜));
    assert.deepEqual([자격바뀜.결과.stage, 자격바뀜.결과.config.mode, 자격바뀜.결과.timer], ['CONFIG_CHANGED', '0o644', 꺼짐]);
    for (const 멈춤 of [쓰자틀림, 켜기앞틀림, 자격바뀜]) {
      assert.ok(!줄들(멈춤.기록).includes(켜기), '검증을 마치지 못한 판은 켜지 않는다');
      assert.equal(멈춤.결과.closed, undefined, '켜기 전에 멈췄으니 끌 것이 없다');
      assert.equal(설치.판정('install', 멈춤.결과, { 타이머끔 }, 멈춤.r.status), false);
    }
  }
});

test('마무리 문 — 켠 뒤 끝 확인(켜짐이고 돎)이 참이 되기 전에 무엇으로든 빠져나가면 한 번 끄고 다시 읽어 꺼졌는지를 싣고, 끄기도 실패하면 타이머 상태를 그대로 싣는다(3회차 GC1, 4회차 GB2 · GH2)', () => {
  const 짐 = 설치.짐만들기('install');
  // 켠 뒤 조회가 한 번 버스 오류 — 켜졌는지 모르니 켜진 채 두지 않는다
  const 조회실패 = 원격흉내(짐, { 자격: 가짜자격, 단위: { 켠뒤실패: 1 } });
  assert.equal(조회실패.r.status, 1, 보임(조회실패));
  assert.deepEqual([조회실패.결과.ok, 조회실패.결과.stage, 조회실패.결과.timerOn, 조회실패.결과.closed.disable, 조회실패.결과.closed.off, 조회실패.결과.timer],
    [false, 'TIMER_NOT_CONFIRMED', null, 0, true, 꺼짐]);
  차례대로(조회실패.기록, ['flock', 끄기, 쓰기줄, 다시읽기, 돌림, 켜기, 타이머물음, 끄기, 타이머물음]);
  assert.equal(줄들(조회실패.기록).filter((줄) => 줄 === 끄기).length, 2, '마무리 문은 한 번 끈다');
  assert.match(설치.끝글('install', 조회실패.결과, {}, false), /TIMER_NOT_CONFIRMED.*disabled · inactive.*서버가 타이머를 다시 껐고, 꺼진 것까지 다시 읽었다/);
  // 끝 확인 중 끄라는 신호(TERM) — 원문이 건 TERM 처리기를 그대로 불러, 처리기가 바꾼 예외로 같은 문을 지나는지 본다(4회차 GB2).
  // 처리기를 걸지 않았다면 흉내는 실제 TERM처럼 그 자리에서 죽어 판정 줄도 마무리 끄기도 없다
  const 신호 = 원격흉내(짐, { 자격: 가짜자격, 단위: { 켠뒤신호: true } });
  assert.equal(신호.r.status, 1, 보임(신호));
  assert.deepEqual([신호.결과.stage, 신호.결과.crash, 신호.결과.at, 신호.결과.closed.disable, 신호.결과.closed.off, 신호.결과.timer], ['CRASH', 'SystemExit', 'timer', 0, true, 꺼짐]);
  차례대로(신호.기록, [켜기, 타이머물음, 끄기, 타이머물음]);
  assert.equal(줄들(신호.기록).filter((줄) => 줄 === 끄기).length, 2, '마무리 문은 한 번 끈다');
  // 마무리 끄기도 실패하면 켜진 채인 타이머 상태를 그대로 싣고, PC는 상태를 보고 끄라고 알린다
  const 못끔 = 원격흉내(짐, { 자격: 가짜자격, 단위: { 켠뒤실패: 1, 끄기: [0, 1] } });
  assert.equal(못끔.r.status, 1, 보임(못끔));
  assert.deepEqual([못끔.결과.stage, 못끔.결과.closed.disable, 못끔.결과.closed.off, 못끔.결과.timer], ['TIMER_NOT_CONFIRMED', 1, false, 켜짐]);
  assert.match(설치.끝글('install', 못끔.결과, {}, false), /enabled · active.*꺼진 것을 확인하지 못했다\(끄기 끝 코드 1\).*--상태로 보고 --끄기로 끈다/);
  // 켜기 앞 검증에서 이 판의 watch.py를 다시 읽다 뜻밖의 예외가 나면(예전에는 켠 뒤의 status()에서 나 타이머가 켜진 채 남았다) 켜지 않은 채 멈춘다
  const 읽다죽음 = 원격흉내(짐, { 자격: 가짜자격, 읽기예외: 2 });
  assert.equal(읽다죽음.r.status, 1, 보임(읽다죽음));
  assert.deepEqual([읽다죽음.결과.stage, 읽다죽음.결과.crash, 읽다죽음.결과.at, 읽다죽음.결과.closed, 읽다죽음.결과.timer], ['CRASH', 'RuntimeError', 'verify', undefined, 꺼짐]);
  assert.ok(!줄들(읽다죽음.기록).includes(켜기));
  // 자격을 처음 보다 뜻밖의 예외가 나면 타이머에 손대기 전이라 systemctl을 부르지 않고, 아무것도 바꾸지 않았다고 알린다
  const 처음읽다죽음 = 원격흉내(짐, { 자격: 가짜자격, 읽기예외: 1 });
  assert.deepEqual([처음읽다죽음.r.status, 처음읽다죽음.결과.stage, 처음읽다죽음.결과.at, 처음읽다죽음.결과.timer], [1, 'CRASH', 'config', undefined], 보임(처음읽다죽음));
  assert.deepEqual(처음읽다죽음.기록, [['flock']]);
  assert.match(설치.끝글('install', 처음읽다죽음.결과, {}, false), /CRASH · RuntimeError · config.*아무것도 바꾸지 않았다/);
  for (const 멈춤 of [조회실패, 신호, 못끔, 읽다죽음, 처음읽다죽음]) assert.equal(설치.판정('install', 멈춤.결과, {}, 멈춤.r.status), false);
});

test('마무리 문이 다시 껐는지는 끄기의 끝 코드가 아니라 서버가 다시 읽은 타이머로 판정하고, 꺼짐을 확인하지 못했으면 PC가 --상태 · --끄기를 알린다(4회차 GH2)', () => {
  // disable --now가 0으로 끝났는데 타이머가 아직 돈다(멈추기가 실패해도 0으로 끝날 수 있다)
  const 덜꺼짐 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 켠뒤실패: 1, 끈상태: [{ enabled: 'disabled', active: 'inactive' }, { enabled: 'disabled', active: 'active' }] } });
  assert.equal(덜꺼짐.r.status, 1, 보임(덜꺼짐));
  assert.deepEqual([덜꺼짐.결과.stage, 덜꺼짐.결과.closed.disable, 덜꺼짐.결과.closed.off, 덜꺼짐.결과.timer],
    ['TIMER_NOT_CONFIRMED', 0, false, { load: 'loaded', enabled: 'disabled', active: 'active' }]);
  const 글 = 설치.끝글('install', 덜꺼짐.결과, {}, false);
  assert.match(글, /disabled · active.*꺼진 것을 확인하지 못했다\(끄기 끝 코드 0\).*--상태로 보고 --끄기로 끈다/);
  assert.doesNotMatch(글, /다시 껐고/);
  assert.equal(설치.판정('install', 덜꺼짐.결과, {}, 덜꺼짐.r.status), false);
  // PC는 서버 판정(closed.off)이 참일 때만 껐다고 말한다 — 판정이 빠진 결과나 다시 읽지 못한 타이머도 확인하지 못한 것으로 알린다
  for (const closed of [{ disable: 0, err: '' }, { disable: 0, err: '', off: false }, { disable: 0, err: '', off: 'true' }]) {
    for (const timer of [{ load: 'loaded', enabled: 'disabled', active: 'active' }, null]) {
      const 끝 = 설치.끝글('install', { ok: false, stage: 'TIMER_NOT_CONFIRMED', at: 'timer', timer, closed }, {}, false);
      assert.match(끝, /꺼진 것을 확인하지 못했다\(끄기 끝 코드 0\).*--상태로 보고 --끄기로 끈다/, JSON.stringify({ closed, timer }));
    }
  }
});

test('--타이머끔에서 마지막 꺼짐 확인만 실패했으면, 켰다가 되돌렸다고 말하지 않고 켜지 않았다고 말한다(5회차 GM6)', () => {
  const 짐 = 설치.짐만들기('install', { 타이머끔: true });
  // 끝 확인 조회만 한 번 실패하고 마무리 조회는 된다 → 꺼진 것을 확인했다. 마무리 끄기까지 실패하면 켜지 않았어도 꺼짐을 모른다
  for (const [단위, off, 글] of [[{ 켠뒤실패: 1 }, true, /켜지 않았다\. .*꺼진 것을 다시 읽었다/],
    [{ 돌린뒤타이머: { enabled: 'enabled', active: 'active' }, 끄기: [0, 1] }, false, /켜지 않았지만, .*꺼진 것을 확인하지 못했다\(끄기 끝 코드 1\).*--상태로 보고 --끄기로 끈다/]]) {
    const 모름 = 원격흉내(짐, { 자격: 가짜자격, 단위 });
    assert.equal(모름.r.status, 1, 보임(모름));
    assert.deepEqual([모름.결과.stage, 모름.결과.closed.off, 줄들(모름.기록).includes(켜기)], ['TIMER_NOT_HELD', off, false]);
    const 끝 = 설치.끝글('install', 모름.결과, { 타이머끔: true }, false);
    assert.match(끝, 글);
    assert.doesNotMatch(끝, /켠 뒤|다시 껐고/);
  }
});

test('끝 확인은 켬과 돎이 둘 다 맞아야 참이다 — 켠 뒤 한쪽만 맞으면 마무리 문이 끄고, --타이머끔과 --끄기는 단위 파일 상태를 disabled로 읽었을 때만 꺼짐이다(bad · 빈 값 · 빠진 속성은 아니다)(4회차 GH1 · GB3)', () => {
  for (const 켠상태 of [{ enabled: 'enabled', active: 'inactive' }, { enabled: 'enabled-runtime', active: 'active' }]) {
    const 반쪽 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 켠상태 } });
    assert.equal(반쪽.r.status, 1, 보임(반쪽));
    assert.deepEqual([반쪽.결과.stage, 반쪽.결과.timerOn, 반쪽.결과.closed.disable, 반쪽.결과.closed.off, 반쪽.결과.timer],
      ['TIMER_NOT_CONFIRMED', { load: 'loaded', ...켠상태 }, 0, true, 꺼짐], JSON.stringify(켠상태));
    assert.equal(설치.판정('install', 반쪽.결과, {}, 반쪽.r.status), false);
  }
  // --타이머끔: 끝에 읽은 UnitFileState가 bad(systemd가 읽지 못함)이거나 빠졌으면 꺼짐을 확인한 것이 아니다 — 마무리 문이 다시 끄고 다시 읽는다
  for (const enabled of ['bad', null]) {
    const 모름 = 원격흉내(설치.짐만들기('install', { 타이머끔: true }), { 자격: 가짜자격, 단위: { 돌린뒤타이머: { enabled, active: 'inactive' } } });
    assert.equal(모름.r.status, 1, 보임(모름));
    assert.deepEqual([모름.결과.stage, 모름.결과.timerHeld, 모름.결과.closed.off, 모름.결과.timer],
      ['TIMER_NOT_HELD', { load: 'loaded', enabled: enabled ?? '', active: 'inactive' }, true, 꺼짐], String(enabled));
    assert.equal(설치.판정('install', 모름.결과, { 타이머끔: true }, 모름.r.status), false);
  }
  // --끄기: disable이 0으로 끝나도 다시 읽은 UnitFileState가 disabled가 아니면 꺼지지 않은 것이다
  for (const enabled of ['bad', '']) {
    const 끔 = 원격흉내(설치.짐만들기('off'), { 자격: 가짜자격, 단위: { 끈상태: [{ enabled, active: 'inactive' }] } });
    assert.deepEqual([끔.r.status, 끔.결과.ok, 끔.결과.stage, 끔.결과.disable.code, 끔.결과.timer], [1, false, 'TIMER_NOT_OFF', 0, { load: 'loaded', enabled, active: 'inactive' }], 보임(끔));
    assert.equal(설치.판정('off', 끔.결과, {}, 끔.r.status), false);
  }
});

test('도는 회차를 기다릴 때 조회 한 번에 남은 시간만 주고, 조회가 기한을 넘겨 「끝남」을 돌려줘도 파일을 바꾸러 가지 않는다(4회차 GH3)', () => {
  // 서비스 조회 한 번이 200초 걸린다 — 기다림 한도(100초)를 넘겨 돌아온 inactive다
  const 늦음 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 단위: { 조회시간: 200 } });
  assert.equal(늦음.r.status, 1, 보임(늦음));
  assert.deepEqual([늦음.결과.stage, 늦음.결과.settled, 늦음.결과.timer], ['RUN_NOT_SETTLED', null, 꺼짐]);
  assert.ok(!늦음.기록.some(쓰기), '기한을 넘긴 조회로는 아무것도 쓰지 않는다');
  assert.ok(!줄들(늦음.기록).some((줄) => [다시읽기, 돌림, 켜기].includes(줄)));
  const 한도 = 늦음.기록.filter((줄) => 줄[0] === '한도').map((줄) => 줄[2]);
  assert.ok(한도.length === 1 && 한도[0] > 0 && 한도[0] <= 100, `조회 한도는 남은 시간이다: ${한도}`);
});

test('잠금 — 설치 · 끄기 · 시험은 서버 잠금을 쥔 채 돈다. 남이 쥐고 있으면 자격도 타이머도 건드리지 않고 누가 언제부터 쥐었는지 싣고 끝나며, 상태 보기는 잠금 없이 읽기만 한다(3회차 GC1)', () => {
  const 쥔쪽 = { mode: 'install', holdTimer: false, pid: 4242, since: '2026-12-04T01:02:03Z' };
  for (const [방식, 옵션] of [['install', {}], ['install', { 타이머끔: true }], ['off', {}], ['test', {}]]) {
    const 막힘 = 원격흉내(설치.짐만들기(방식, 옵션), { 자격: 가짜자격, 잠금: 쥔쪽 });
    assert.equal(막힘.r.status, 1, 보임(막힘));
    assert.deepEqual([막힘.결과.ok, 막힘.결과.stage, 막힘.결과.holder], [false, 'BUSY', 쥔쪽]);
    assert.deepEqual(막힘.기록, [['flock']], `${방식}: 잠금을 못 잡으면 systemctl도 쓰기도 없다`);
    assert.equal(막힘.잠금글, JSON.stringify(쥔쪽), '쥔 쪽이 적어 둔 글을 지우지 않는다');
    assert.equal(설치.판정(방식, 막힘.결과, 옵션, 막힘.r.status), false);
    assert.match(설치.끝글(방식, 막힘.결과, 옵션, false), /다른 회차\(install, pid 4242, 2026-12-04T01:02:03Z부터\)가 서버 잠금을 쥐고 있어 아무것도 바꾸지 않았다/);
  }
  // 잠금 자리가 root의 일반 파일이 아니면(남이 미리 만들어 둔 파일) 잠그지도 바꾸지도 않는다
  const 남의자리 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 잠금주인: 1000 });
  assert.equal(남의자리.r.status, 1, 보임(남의자리));
  assert.deepEqual([남의자리.결과.stage, 남의자리.결과.timer], ['LOCK_PLACE', undefined]);
  assert.deepEqual(남의자리.기록, [], 'flock도 systemctl도 쓰기도 없다');
  assert.match(설치.끝글('install', 남의자리.결과, {}, false), /잠금 자리.*root의 일반 파일이 아니라 아무것도 바꾸지 않았다/);
  // 상태 보기는 잠금을 쥐지 않고 쓰지도 않는다(설치 도중에도 읽힌다)
  const 상태 = 원격흉내(설치.짐만들기('status'), { 자격: 가짜자격, 잠금: 쥔쪽 });
  assert.equal(상태.r.status, 0, 보임(상태));
  assert.deepEqual([상태.결과.ok, 상태.결과.stage, 상태.결과.status.config.check], [true, 'done', 'OK']);
  assert.ok(!상태.기록.some((줄) => 줄[0] === 'flock' || 쓰기(줄)));
  assert.ok(!줄들(상태.기록).some((줄) => /^sh systemctl (?:enable|disable|start|daemon-reload)/.test(줄)));
  // 끄기는 잠금을 쥐고 끈 뒤 꺼짐을 읽어 판정한다
  const 끔 = 원격흉내(설치.짐만들기('off'), { 자격: 가짜자격 });
  assert.deepEqual([끔.r.status, 끔.결과.ok, 끔.결과.timer], [0, true, 꺼짐], 보임(끔));
  차례대로(끔.기록, ['flock', 끄기, 타이머물음]);
  assert.equal(설치.판정('off', 끔.결과, {}, 끔.r.status), true);
  const 못끔 = 원격흉내(설치.짐만들기('off'), { 자격: 가짜자격, 단위: { 끄기: 1 } });
  assert.deepEqual([못끔.r.status, 못끔.결과.stage, 못끔.결과.timer], [1, 'TIMER_NOT_OFF', 켜짐], 보임(못끔));
});

test('잠금 — 한 회차가 잠금을 쥔 채 도는 동안 다음 회차는 기다리지 않고 바로 BUSY로 끝나며, 쥔 회차가 잠금 파일에 적은 명령 · pid · 시각을 싣는다(4회차 GB1)', async (t) => {
  // 두 회차가 같은 임시 폴더(같은 잠금 자리)를 쓴다. 첫 회차는 잠금을 쥐고 첫 systemctl 앞에서 「가자」 파일을 기다린다
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-two-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 가자 = path.join(방, 'go');
  const 첫째 = 원격흉내띄움(설치.짐만들기('off'), { 자격: 가짜자격, 방, 멈춤: 가자 });
  let 첫끝 = false;
  첫째.then(() => { 첫끝 = true; }, () => { 첫끝 = true; });
  let 쥔 = null;
  try {
    for (const 그만 = Date.now() + 120_000; !쥔 && !첫끝 && Date.now() < 그만;) {
      await new Promise((r) => setTimeout(r, 100));
      try { const j = JSON.parse(fs.readFileSync(path.join(방, 'install.lock'), 'utf8')); if (Number.isInteger(j.pid)) 쥔 = j; } catch { /* 아직 쥐지 않았다 */ }
    }
    assert.ok(쥔, '첫 회차가 잠금을 쥐고 쥔 쪽 글을 적었다');
    assert.deepEqual([쥔.mode, 쥔.holdTimer], ['off', false]);
    for (const [방식, 옵션] of [['install', {}], ['test', {}]]) {
      const 둘째 = await 원격흉내띄움(설치.짐만들기(방식, 옵션), { 자격: 가짜자격, 방 });
      assert.equal(둘째.r.status, 1, 보임(둘째));
      assert.deepEqual([둘째.결과.stage, 둘째.결과.holder], ['BUSY', 쥔], `${방식}: 쥔 회차가 적은 글 그대로`);
      assert.deepEqual(둘째.기록, [['flock']], `${방식}: 기다리지도 바꾸지도 않는다`);
    }
  } finally { fs.writeFileSync(가자, ''); }
  const 첫 = await 첫째;
  assert.deepEqual([첫.r.status, 첫.결과.ok, 첫.결과.timer], [0, true, 꺼짐], 보임(첫));
  차례대로(첫.기록, ['flock', 끄기, '멈춤', 타이머물음]);
});

test('잠금 자리에 폴더나 심볼릭 링크가 있어 열지 못하면 뜻밖의 예외(CRASH)가 아니라 LOCK_PLACE로 멈추고, 잠그지도 바꾸지도 않는다(4회차 GH4)', (t) => {
  for (const 자리 of ['폴더', '링크']) {
    // 윈도우에는 O_NOFOLLOW가 없어 링크를 따라가 버린다 — 링크 자리는 서버와 같은 리눅스에서만 본다
    if (자리 === '링크' && process.platform === 'win32') { t.diagnostic('윈도우에서는 심볼릭 링크 자리를 건너뛴다'); continue; }
    const 막힘 = 원격흉내(설치.짐만들기('install'), { 자격: 가짜자격, 잠금자리: 자리 });
    assert.equal(막힘.r.status, 1, 보임(막힘));
    assert.deepEqual([막힘.결과.stage, 막힘.결과.crash, 막힘.결과.timer], ['LOCK_PLACE', undefined, undefined], 자리);
    assert.deepEqual(막힘.기록, [], `${자리}: flock도 systemctl도 쓰기도 없다`);
    assert.equal(막힘.잠금글, `<${자리}>`, '그 자리를 지우거나 바꾸지 않는다');
    assert.match(설치.끝글('install', 막힘.결과, {}, false), /잠금 자리.*root의 일반 파일이 아니라 아무것도 바꾸지 않았다/);
  }
});

test('서버 신원이 짐이 기대한 것과 다르면 잠금 파일도 만들지 않고 systemctl · 쓰기 없이 판정 줄 없이 끝난다 — 흉내가 기록으로 본다(4회차 GB7)', () => {
  for (const [방식, 옵션, 신원] of [['install', {}, { id: 'other-node' }], ['install', { 타이머끔: true }, { project: 'other-project' }], ['off', {}, { id: 'other-node' }], ['check', {}, { id: 'other-node' }]]) {
    const 남 = 원격흉내(설치.짐만들기(방식, 옵션), { 자격: 가짜자격, 신원 });
    assert.equal(남.r.status, 1, 보임(남));
    assert.match(남.r.stderr, /REMOTE_IDENTITY/);
    assert.equal(남.r.stdout.trim(), '', '판정 줄도 없다');
    assert.deepEqual(남.기록, [], `${방식}: 잠금 · systemctl · 쓰기가 하나도 없다`);
    assert.deepEqual([남.잠금글, 남.방목록], [null, ['telegram.env']], `${방식}: 잠금 파일도 깔 자리도 만들지 않는다`);
  }
});

test('확인 방식을 원격 진입점부터 흉내로 돌리면 잠금 · 단위를 바꾸는 명령 · 파일 쓰기 없이 미리 보기와 상태만 싣는다(4회차 GB8)', () => {
  const 확인 = 원격흉내(설치.짐만들기('check'), { 자격: 가짜자격 });
  assert.equal(확인.r.status, 0, 보임(확인));
  assert.deepEqual([확인.결과.ok, 확인.결과.stage, 확인.결과.preview?.event, 확인.결과.preview?.read], [true, 'done', 'SYNK_COLLECT_WATCH_DRY_RUN', 'APP_NOT_RUNNING']);
  assert.equal(확인.결과.status.config.check, 'OK');
  const 글 = 줄들(확인.기록);
  assert.ok(!확인.기록.some((줄) => 줄[0] === 'flock' || 쓰기(줄)), `잠금도 쓰기도 없다:\n${글.join('\n')}`);
  const 명령 = 글.filter((줄) => /^(?:sh|run) /.test(줄));
  assert.ok(명령.includes('run docker inspect synk-company-company-1'), '미리 보기가 회사 DB 자리를 물었다');
  assert.ok(명령.every((줄) => 줄 === 'run docker inspect synk-company-company-1' || /^sh systemctl (?:show|is-active|is-enabled) synk-collect-watch\.(?:service|timer)(?: |$)/.test(줄)),
    `읽는 명령만 부른다:\n${명령.join('\n')}`);
  assert.deepEqual([확인.잠금글, 확인.방목록], [null, ['telegram.env']], '잠금 파일 · 상태 폴더 · 깔 자리를 만들지 않는다');
  assert.equal(설치.판정('check', 확인.결과, {}, 확인.r.status), true);
});

test('확인 방식은 감시 스크립트를 깔지 않고 읽기 전용으로 돌려 보낼 글을 돌려준다 — docker 조회는 시험이 고정한다(GPT collect-server-backend GB7)', (t) => {
  // 원격 원문의 preview()만 떼어 이 PC에서 돌린다. docker inspect는 임시 DB를 /data로 단 컨테이너로 고정해, 이 컴퓨터에 docker와
  // 진짜 컨테이너가 있든 없든 같은 문서(GPT 줄이 로그인 풀림으로 멈춤)를 읽고 같은 글을 돌려주는지, 장부 · 상태 폴더를 만들지 않는지 본다.
  const 원문 = 설치.원격원문({ ...설치.짐만들기('check'), expect: { id: '0', project: 'nope' } });
  const 머리 = 원문.slice(0, 원문.indexOf("out={'mode'"));
  const 빈방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-preview-'));
  const 자료방 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-watch-preview-data-'));
  t.after(() => { fs.rmSync(빈방, { recursive: true, force: true }); fs.rmSync(자료방, { recursive: true, force: true }); });
  const 고정 = [
    'import sqlite3 as _sq',
    'from datetime import datetime as _dt, timedelta as _td, timezone as _tz',
    `_MOUNT=${JSON.stringify(자료방.replaceAll('\\', '/'))}`,
    "_iso=lambda m:m.isoformat(timespec='milliseconds').replace('+00:00','Z')",
    "_lane=lambda s,r:{'state':s,'job':None,'since':None,'stopReason':r}",
    "_doc={'version':1,'generatedAt':_iso(_dt.now(_tz.utc)-_td(minutes=1)),'lanes':{'gpt':_lane('stopped','LOGIN_EXPIRED'),'grok':_lane('idle',None),'docs':_lane('idle',None)},"
      + "'jobs':[],'quotas':{},'screen':{'pendingJudge':0,'lastRunAt':None},'outbox':{},'alerts':[]}",
    "_w=_sq.connect(_MOUNT+'/company.sqlite');_w.execute('PRAGMA journal_mode=WAL')",
    "_w.execute('CREATE TABLE documents (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id))')",
    "_w.execute('INSERT INTO documents VALUES (?,?,?)',('collectedStatus','server',json.dumps(_doc)));_w.commit()",
    '_DOCKER=[];_run=subprocess.run',
    'def _fixed(a,*r,**k):',
    " if list(a[:2])==['docker','inspect']:",
    "  _DOCKER.append(list(a));return subprocess.CompletedProcess(a,0,json.dumps([{'State':{'Running':True},'Mounts':[{'Destination':'/data','Source':_MOUNT}]}]),'')",
    ' return _run(a,*r,**k)',
    'subprocess.run=_fixed',
    "try:print(json.dumps({**preview(),'docker':_DOCKER},ensure_ascii=False))",
    'finally:_w.close()',
  ].join('\n');
  const 시험 = 머리.replace("VAR='/var/lib/synk-collect-watch'", `VAR=${JSON.stringify(path.join(빈방, 'state').replaceAll('\\', '/'))}`) + '\n' + 고정 + '\n';
  const r = spawnSync(python, ['-X', 'utf8', '-'], { input: 시험, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const 결과 = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(결과.event, 'SYNK_COLLECT_WATCH_DRY_RUN');
  assert.deepEqual(결과.docker, [['docker', 'inspect', 'synk-company-company-1']], 'docker 조회는 시험이 고정한 결과다');
  assert.deepEqual([결과.read, 결과.state], ['ok', 'none']);
  assert.deepEqual(결과.wouldSend, ['수집 서버 GPT 줄이 로그인이 풀려 멈췄어요(까닭 LOGIN_EXPIRED). 서버에서 다시 로그인해 주세요.']);
  assert.deepEqual(fs.readdirSync(빈방), [], '장부 · 상태 폴더를 만들지 않는다');
});

test('인자는 엄격하게 읽는다 — 모르는 옵션 · 방식 둘 · 설치 밖의 --타이머끔은 멈춘다', () => {
  assert.deepEqual(설치.인자읽기([]), { 방식: null, 옵션: {} });
  assert.equal(설치.인자읽기(['--확인']).방식, 'check');
  assert.equal(설치.인자읽기(['--상태']).방식, 'status');
  assert.deepEqual(설치.인자읽기(['--설치', '--타이머끔']), { 방식: 'install', 옵션: { 타이머끔: true } });
  for (const 틀린 of [['--시험', '--타이머끔'], ['--확인', '--타이머끔'], ['constructor'], ['toString'], ['__proto__'], ['--status'], ['--dry-run'], ['--설치', '--끄기'], ['--설치', '--열쇠바꿈']]) {
    assert.throws(() => 설치.인자읽기(틀린), /^Error: USAGE/, 틀린.join(' '));
  }
});

test('판정은 서버가 낸 것만 읽는다 — 그 물음(방식 · 타이머끔)에 ok와 done으로 답했고 끝 코드가 0일 때만 성공이고, PC가 파일 · 자격 · 타이머 값을 다시 판정하지 않는다(3회차 GC1)', () => {
  const 답 = (더 = {}) => ({ mode: 'install', holdTimer: false, instanceId: 'x', project: 'synk-bake-unmet27', ok: true, stage: 'done', ...더 });
  assert.equal(설치.판정('install', 답(), {}, 0), true);
  assert.equal(설치.판정('install', 답(), {}, 1), false, '끝 코드가 0이 아니면 ok여도 실패');
  assert.equal(설치.판정('install', 답({ ok: false, stage: 'TIMER_NOT_CONFIRMED' }), {}, 0), false);
  assert.equal(설치.판정('install', 답({ stage: 'TIMER_NOT_ON' }), {}, 0), false, 'ok와 done이 함께여야 한다');
  assert.equal(설치.판정('install', 답({ ok: 'true' }), {}, 0), false);
  assert.equal(설치.판정('install', 답({ ok: undefined }), {}, 0), false);
  // --타이머끔은 서버가 꺼 둔 채 끝났다고 답한 것만 성공이다 — PC가 enable 칸이 없는지로 보지 않는다
  assert.equal(설치.판정('install', 답({ holdTimer: true }), { 타이머끔: true }, 0), true);
  assert.equal(설치.판정('install', 답({ holdTimer: true }), {}, 0), false, '켜는 설치의 답이 아니다');
  assert.equal(설치.판정('install', 답(), { 타이머끔: true }, 0), false, '꺼 두는 설치의 답이 아니다');
  assert.equal(설치.판정('install', 답({ holdTimer: undefined }), {}, 0), false, '물음을 되받지 못했다');
  // 서버 값이 좋아 보여도 서버 판정이 실패면 실패다 — PC가 두 번째 눈이 되지 않는다
  const 좋아보임 = 답({ ok: false, stage: 'CRASH', timer: 켜짐, files: { a: true }, config: { mode: '0o600', uid: 0, gid: 0, check: 'OK' }, enable: { code: 0 } });
  assert.equal(설치.판정('install', 좋아보임, {}, 0), false);
  for (const 방식 of ['check', 'test', 'off', 'status']) {
    assert.equal(설치.판정(방식, 답({ mode: 방식 }), {}, 0), true, 방식);
    assert.equal(설치.판정(방식, 답({ mode: 방식, ok: false, stage: 'X' }), {}, 1), false, 방식);
    assert.equal(설치.판정(방식, 답(), {}, 0), false, `${방식}: 다른 방식의 답으로 읽지 않는다`);
  }
  assert.equal(설치.판정('install', null, {}, 0), false);
});

test('원격 원문은 파이썬으로 읽히고, 짐은 한 번만 들어간다', () => {
  const 원문 = 설치.원격원문(설치.짐만들기('status'));
  assert.equal((원문.match(/__PAYLOAD__/g) || []).length, 0);
  assert.doesNotMatch(원문, /set -x|print\(P|print\(json\.dumps\(P/);
  const r = spawnSync(python, ['-X', 'utf8', '-c', 'import ast,sys;ast.parse(sys.stdin.read());print("ok")'], { input: 원문, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(r.stdout.trim(), 'ok', r.stderr);
});

test('미리 보기는 원격에 닿지 않고, 오류 글에 열쇠 꼴이 찍히지 않는다', () => {
  const 글 = JSON.stringify(설치.미리보기());
  assert.match(글, /synk-pulse-request-alert\/telegram\.env/);
  assert.equal(설치.가리기('실패 bot1234567890:' + 'B'.repeat(35) + '/sendMessage'), '실패 bot<열쇠>/sendMessage');
});
