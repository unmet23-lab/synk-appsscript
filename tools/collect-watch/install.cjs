#!/usr/bin/env node
'use strict';
/**
 * 수집 서버 감시 — 회사 주 노드(synk-company-1)에 깔고, 서버를 바꾸지 않고 확인하고, 시험 한 줄을 보내고, 끈다(2026-12-03). 설명은 같은 폴더 README.md.
 *
 *   node tools/collect-watch/install.cjs              미리 보기 — 깔 파일의 자리와 해시만 본다. 원격 0
 *   node tools/collect-watch/install.cjs --확인        원격 읽기만 — 이 판의 watch.py를 깔지 않고 서버에서 읽기 전용으로 한 번 돌려
 *                                                     지금 보낼 글을 보이고(보내지 않음, 장부 · 폴더를 만들지 않음), 깔린 상태를 읽는다
 *   node tools/collect-watch/install.cjs --상태        원격 읽기만 — 타이머 · 깔린 파일 해시 · 텔레그램 자격 파일 권한 · 마지막 회차
 *   node tools/collect-watch/install.cjs --설치 --타이머끔   원격 쓰기 — 타이머를 먼저 끄고 도는 회차가 끝나기를 기다린 뒤 파일 · 단위만 넣는다
 *   node tools/collect-watch/install.cjs --설치        원격 쓰기 — 파일 · 단위를 넣고, 보낼 글을 미리 본 뒤 타이머를 켜고 한 회차를 바로 돌려 본다
 *   node tools/collect-watch/install.cjs --시험        시험 한 줄을 서버에서 유호님 텔레그램으로 보낸다(수집 상태 · 장부와 상관없음)
 *   node tools/collect-watch/install.cjs --끄기        타이머만 끈다(파일 · 장부는 남긴다). 다시 켜기는 --설치
 *
 * 텔레그램 자격은 PULSE 알림이 이미 깐 /etc/synk-pulse-request-alert/telegram.env를 읽기만 한다(설계 6-9). 이 설치기는 열쇠를 다루지 않고,
 * 그 파일이 없거나 이 판의 watch.py가 읽지 못하는 꼴이면(빈 파일 포함) 설치를 멈춘다. 접속은 tools/pulse-request-alert/install.cjs와 같은 고정 서버 신원(Compute 메타데이터 · 호스트 키 고정)이다.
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

const REMOTE = String.raw`import base64,contextlib,hashlib,io,json,os,subprocess,tempfile,time,urllib.request
P=json.loads(base64.b64decode('__PAYLOAD__').decode('utf-8'))
OPT='/opt/synk-collect-watch';CFG='/etc/synk-pulse-request-alert/telegram.env';VAR='/var/lib/synk-collect-watch';UNIT='synk-collect-watch'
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
 if hashlib.sha256(data).hexdigest()!=f['sha256']:raise SystemExit(json.dumps({'error':'PAYLOAD_HASH','path':f['path']}))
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
def settle(limit=100):
 # 도는 회차(oneshot, 90초 안)가 끝나기를 기다린다 → 끝난 뒤의 상태 글, 시간을 넘기면 None
 end=time.monotonic()+limit
 while True:
  state=sh(['systemctl','is-active',UNIT+'.service'])['out']
  if state not in ('active','activating','deactivating','reloading','refreshing'):return state or 'unknown'
  if time.monotonic()>end:return None
  time.sleep(1)
def status():
 return {'timerEnabled':sh(['systemctl','is-enabled',UNIT+'.timer'])['out'],'timerActive':sh(['systemctl','is-active',UNIT+'.timer'])['out'],
  'service':sh(['systemctl','show',UNIT+'.service','-p','Result','-p','ExecMainStatus','-p','ActiveState'])['out'].splitlines(),
  'timer':sh(['systemctl','show',UNIT+'.timer','-p','LastTriggerUSec','-p','NextElapseUSecRealtime'])['out'].splitlines(),
  'files':{f['path']:sha(f['path'])==f['sha256'] for f in P['files']},
  'config':config(),'statePresent':os.path.isfile(VAR+'/state.json'),'latest':watch('--status'),'dryRun':watch('--dry-run')}
def preview():
 # 이 판의 watch.py를 깔지 않고 이 프로세스 안에서 읽기 전용으로 한 번 돌린다 — 보내지 않고 장부 · 상태 폴더를 만들지 않는다.
 ns=watch_ns()
 buf=io.StringIO()
 with contextlib.redirect_stdout(buf):ns['main'](['--dry-run'],state_dir=VAR)
 return last_json(buf.getvalue())
out={'mode':P['mode'],'instanceId':meta('instance/id'),'project':meta('project/project-id')}
# 무엇이든 쓰거나 보내기 전에 이 서버가 그 노드인지 본다 — 메타데이터를 못 읽어도 멈춘다.
if out['instanceId']!=P['expect']['id'] or out['project']!=P['expect']['project']:raise SystemExit(json.dumps({'error':'REMOTE_IDENTITY'}))
if P['mode']=='install':
 # 텔레그램 자격은 PULSE 알림의 파일을 읽기만 한다 — 없거나 이 판의 watch.py가 읽지 못하는 꼴이면(빈 파일 포함) 아무것도 바꾸기 전에 멈춘다.
 c=config()
 if c is None:raise SystemExit(json.dumps({'error':'CONFIG_MISSING'}))
 if c['check']!='OK':raise SystemExit(json.dumps({'error':'CONFIG_INVALID','check':c['check']}))
 if P.get('holdTimer'):
  # 타이머를 먼저 끄고 도는 회차가 끝나기를 기다린 뒤 파일을 바꾼다 — 바꾸는 사이에 새 코드가 돌거나 시험 전에 알림이 나가지 않게
  out['disable']=sh(['systemctl','disable','--now',UNIT+'.timer']);out['settled']=settle()
  if out['disable']['code']!=0 or not out['settled']:raise SystemExit(json.dumps({'error':'TIMER_NOT_SETTLED','disable':out['disable']['code'],'settled':out['settled']}))
 os.makedirs(OPT,exist_ok=True);os.chown(OPT,0,0);os.chmod(OPT,0o755)
 for f in P['files']:put(f['path'],payload(f),int(f['mode'],8))
 out['daemonReload']=sh(['systemctl','daemon-reload'])['code']
 if P.get('holdTimer'):
  out['status']=status()
  print(json.dumps(out,ensure_ascii=False));raise SystemExit(0)
 out['before']=watch('--dry-run')
 out['enable']=sh(['systemctl','enable','--now',UNIT+'.timer'])
 # 타이머가 1분 안에 돌릴 회차를 한 번 당겨 돌려, 서비스가 끝까지 도는지(자격이 틀리면 1로 끝난다) 판정에 싣는다
 out['firstRun']=sh(['systemctl','start',UNIT+'.service'],110)
 out['status']=status()
elif P['mode']=='check':
 out['preview']=preview();out['status']=status()
elif P['mode']=='test':
 out['test']=watch('--test')
elif P['mode']=='off':
 out['disable']=sh(['systemctl','disable','--now',UNIT+'.timer'])
 out['status']=status()
else:
 out['status']=status()
print(json.dumps(out,ensure_ascii=False))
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
    if (!결과 || code !== 0) throw new Error(`REMOTE_FAILED(${code}) ${가리기(stderr).slice(-400)}`);
    if (결과.instanceId !== node.id || 결과.project !== PROJECT) throw new Error('REMOTE_IDENTITY');
    return 결과;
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

/** 서비스의 마지막 회차가 끝까지 돌았나(systemctl show의 Result · ExecMainStatus 줄). */
function 서비스됨(상태) {
  const 줄 = new Set(Array.isArray(상태.service) ? 상태.service : []);
  return 줄.has('Result=success') && 줄.has('ExecMainStatus=0');
}

/** 원격 결과가 그 방식대로 끝났나(기존 타이머가 살아 있다는 것만으로 설치 · 끄기를 성공으로 보지 않는다). */
function 판정(방식, 결과, 옵션 = {}) {
  const 상태 = 결과.status || {};
  const 파일됨 = Object.keys(상태.files || {}).length === 파일들.length && Object.values(상태.files).every(Boolean);
  // 자격 파일은 root 0600이면서 이 판의 watch.py가 읽을 수 있는 꼴이어야 한다(빈 파일은 CONFIG_TOKEN_INVALID로 실패)
  const 자격됨 = 상태.config?.mode === '0o600' && 상태.config?.uid === 0 && 상태.config?.check === 'OK';
  if (방식 === 'install' && 옵션.타이머끔) {
    return 결과.disable?.code === 0 && Boolean(결과.settled) && 결과.daemonReload === 0 && 상태.timerActive !== 'active' && 상태.timerEnabled !== 'enabled' && 파일됨 && 자격됨;
  }
  if (방식 === 'install') {
    // 켠 뒤 당겨 돌린 한 회차가 끝까지 돌았는지도 본다(서비스가 1로 끝났으면 실패)
    return 결과.daemonReload === 0 && 결과.enable?.code === 0 && 결과.firstRun?.code === 0 && 서비스됨(상태)
      && 상태.timerEnabled === 'enabled' && 상태.timerActive === 'active' && 파일됨 && 자격됨;
  }
  if (방식 === 'check') return 결과.preview?.event === 'SYNK_COLLECT_WATCH_DRY_RUN';
  if (방식 === 'off') return 결과.disable?.code === 0 && 상태.timerActive !== 'active';
  if (방식 === 'test') return 결과.test?.ok === true;
  return true;
}

async function main(argv) {
  const { 방식, 옵션 } = 인자읽기(argv);
  if (!방식) { console.log(JSON.stringify(미리보기(), null, 2)); return 0; }
  const 결과 = await 원격실행(짐만들기(방식, 옵션));
  console.log(가리기(JSON.stringify(결과, null, 2)));
  const 됨 = 판정(방식, 결과, 옵션);
  if (방식 === 'install' && 옵션.타이머끔) console.log(됨 ? '\n깔았고 타이머는 꺼 두었다 — 다음: --시험 → --설치' : '\n확인이 다 맞지 않았다 — 위 결과를 본다.');
  else if (방식 === 'install') console.log(됨 ? '\n설치됨 — 타이머가 켜졌고 당겨 돌린 첫 회차가 끝까지 돌았다. --상태로 다음 회차를 본다.' : '\n설치 확인이 다 맞지 않았다 — 위 결과를 본다.');
  else if (방식 === 'check') console.log(됨 ? '\n서버를 바꾸지 않고 확인했다 — 위 preview.wouldSend가 지금 깔면 보낼 글이다.' : '\n확인을 끝내지 못했다 — 위 결과를 본다.');
  if (방식 === 'off' && !됨) console.log('\n타이머가 꺼지지 않았다 — 위 결과를 본다.');
  return 됨 ? 0 : 1;
}

module.exports = { 원격원문, 짐만들기, 가리기, 미리보기, 깔파일, 인자읽기, 판정 };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (오류) => { console.error(가리기(오류.message)); process.exitCode = /^USAGE/.test(오류.message) ? 2 : 1; });
}
