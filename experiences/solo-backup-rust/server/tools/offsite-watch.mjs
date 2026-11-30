// Install only the observer on the same pinned host as host-install.mjs.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = fileURLToPath(new URL('../host/', import.meta.url));
const helper = process.env.SYNK_REMOTE_TOOL || path.join(homedir(), 'Documents/SYNK-appsscript/.tmp/platform-ha-20261011/remote-app-current-v1.cjs');
const [mode, flag, ...extra] = process.argv.slice(2);
if (!['상태', '설치'].includes(mode) || extra.length || (mode === '설치' ? flag !== '--실행' : !!flag)) {
  throw new Error('offsite-watch.mjs 상태 | 설치 --실행');
}

const names = ['offsite-watch.py', 'synk-wb-offsite-watch.service', 'synk-wb-offsite-watch.timer'];
const sources = Object.fromEntries(names.map(name => [name, fs.readFileSync(path.join(host,name),'utf8').replace(/\r\n/g,'\n')]));
const version = createHash('sha256').update(sources['offsite-watch.py']).digest('hex');
sources['synk-wb-offsite-watch.service']=sources['synk-wb-offsite-watch.service'].replace('@SCRIPT_SHA256@',version);
const payload = Object.fromEntries(Object.entries(sources).map(([name,source]) => [name, Buffer.from(source).toString('base64')]));
const request = Buffer.from(JSON.stringify({install:mode==='설치', files:payload})).toString('base64');
const script = [
  "import base64,hashlib,importlib.util,io,json,os,subprocess,tempfile,time",
  "from pathlib import Path",
  "request=json.loads(base64.b64decode('" + request + "'))",
  "unit='synk-wb-offsite-watch'",
  "folder=Path('/opt/synk-wb-offsite-watch')",
  "version=hashlib.sha256(base64.b64decode(request['files']['offsite-watch.py'],validate=True)).hexdigest()",
  "targets={'offsite-watch.py':folder/('watch-'+version+'.py'), **{unit+x:Path('/etc/systemd/system')/(unit+x) for x in ('.service','.timer')}}",
  "def cmd(args,check=True):",
  " return subprocess.run(args,capture_output=True,text=True,timeout=90,check=check).stdout.strip()",
  "def fingerprint(data): return hashlib.sha256(data).hexdigest()",
  "installStarted=None; startOK=True",
  "if request['install']:",
  " if not Path('/opt/synk-pulse-request-alert/alert.py').is_file() or not Path('/etc/synk-pulse-request-alert/telegram.env').is_file(): raise RuntimeError('operator notification is unavailable')",
  " spec=importlib.util.spec_from_file_location('operator_alert','/opt/synk-pulse-request-alert/alert.py'); module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)",
  " config=module.read_config()",
  " if not callable(getattr(module,'send_telegram',None)) or not config.get('token') or not config.get('chat'): raise RuntimeError('operator notification is incomplete')",
  " probe=module.send_telegram({'token':'local-check','chat':'local-check'},'local check',opener=lambda *a,**k:io.BytesIO(b'{\"ok\":true}'))",
  " if probe!=(True,'OK'): raise RuntimeError('operator notification contract failed')",
  " if cmd(['systemctl','is-enabled','synk-wb-offsite.timer'])!='enabled': raise RuntimeError('expected offsite timer is not installed here')",
  " folder.mkdir(mode=0o755,exist_ok=True)",
  " staged=[]; installed=[]",
  " try:",
  "  for name,target in targets.items():",
  "   data=base64.b64decode(request['files'][name],validate=True); old=target.read_bytes() if target.is_file() else None",
  "   if old==data: continue",
  "   fd,tmp=tempfile.mkstemp(dir=target.parent,prefix='.synk-watch-'); staged.append((tmp,target,old))",
  "   with os.fdopen(fd,'wb') as stream: stream.write(data); stream.flush(); os.fsync(stream.fileno())",
  "   os.chmod(tmp,0o644)",
  "  for tmp,target,old in staged: os.replace(tmp,target); installed.append((target,old))",
  " except Exception:",
  "  for target,old in reversed(installed):",
  "   if old is None: target.unlink()",
  "   else:",
  "    fd,restore=tempfile.mkstemp(dir=target.parent,prefix='.synk-watch-restore-')",
  "    try:",
  "     with os.fdopen(fd,'wb') as stream: stream.write(old); stream.flush(); os.fsync(stream.fileno())",
  "     os.chmod(restore,0o644); os.replace(restore,target)",
  "    finally:",
  "     if os.path.exists(restore): os.unlink(restore)",
  "  raise",
  " finally:",
  "  for tmp,_,_ in staged:",
  "   if os.path.exists(tmp): os.unlink(tmp)",
  " cmd(['systemctl','daemon-reload']); cmd(['systemctl','enable','--now',unit+'.timer'])",
  " cmd(['systemctl','start',unit+'.service'],False)",
  " installStarted=time.time_ns(); startOK=subprocess.run(['systemctl','start',unit+'.service'],capture_output=True,timeout=90).returncode==0",
  "state=Path('/var/lib/synk-wb-offsite-watch/status.json')",
  "try: status=json.loads(state.read_text())",
  "except (OSError,ValueError): status=None",
  "ran=startOK and isinstance(status,dict) and status.get('observerVersion')==version and (installStarted is None or state.is_file() and state.stat().st_mtime_ns>=installStarted)",
  "print(json.dumps({'active':cmd(['systemctl','is-active',unit+'.timer'],False),'enabled':cmd(['systemctl','is-enabled',unit+'.timer'],False),'serviceResult':cmd(['systemctl','show','-p','Result','--value',unit+'.service'],False),'ran':ran,'filesMatch':all(t.is_file() and fingerprint(t.read_bytes())==fingerprint(base64.b64decode(request['files'][n])) for n,t in targets.items()),'status':status}))",
].join('\n');
const remote = createRequire(import.meta.url)(helper);
const result = await remote('primary',script,120000);
console.log(JSON.stringify(result));
const age = Date.now() - Date.parse(result.status?.checkedAt);
const observed = age >= -120000 && age <= 25 * 60000;
const delivered = ['정상', '전달'].includes(result.status?.delivery);
if (!result.filesMatch || result.active !== 'active' || result.enabled !== 'enabled' || result.serviceResult !== 'success' || !result.ran || !observed || !delivered) process.exitCode=1;
