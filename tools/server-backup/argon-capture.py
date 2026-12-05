import sys,os,json,pathlib,stat,hashlib,subprocess,datetime,tarfile,io,errno
try:import pwd
except ImportError:pwd=None
# Fixed source roots. Never read them from the environment or arguments: this runs as root.
H=pathlib.Path('/var/lib/synk-argon-77yuhbs')
ETC_ARGON=pathlib.Path('/etc/synk-argon-77yuhbs')
SYSTEMD_DIR=pathlib.Path('/etc/systemd/system')
OPT_ARGON=pathlib.Path('/opt/synk-argon-77yuhbs')
ROOT_UID=0
# Approved role->Doc mapping. It must equal tools/argon-schedules/configuration/docs.json
# (backup.test.cjs checks it); an approved role change redeploys this file with docs.json.
EXPECTED_DOCS={"full":"10LfWPhwWO1Lzk8V_HddA0a5vVNJ0NVQXZgNyUplcwvk","yt-tt":"1aYwO_1qBcUs5uzeeRoeePBRo_qkWSFBwjr4Xj-LUXmI","meta-brand":"1YTHEzSzgdm76sXUz5hEbwdTiOse575D3_malZz8LWwQ","synkbrief":"16boBqiExm-qjCof8SQsEEpF2-5ckmK27Bc2kxKiFYwM","scan-lab":"1BoDuzB3y8SeCZiPdNu85ycBCRsAWselzsrwe50pN_Ak","scan-ai":"1CZnqJ79Y0rhfrDLmuUwfWzKtwrIzcFLY6ZqfW0Xw8so","scan-platform":"1Z5AVMaA6sgllAE0RSHpN5zE_tN7XgrehHt1giwMTDmo"}
ROLES=tuple(EXPECTED_DOCS)
# Officially paused roles. It must equal the keys of tools/argon-schedules/configuration/paused.json
# (backup.test.cjs checks it). A paused role may have no installed .service/.timer pair at all;
# a half-installed pair, a still-loaded unit or any link is refused.
PAUSED_ROLES=["meta-brand","scan-ai","scan-lab","scan-platform","synkbrief","yt-tt"]
EXCLUDED=['logs and mutable work outputs','run.lock and all temporary/partial files','CLI conversations SQLite, generated brain and caches','gws token_cache and discovery cache','CLI binaries and re-downloadable dependencies','smoke/old repair prompts and readiness markers','alert delivery outbox (owned by independent live alert service)']
# InvocationID changes on every run, so a start-and-finish between two reads is seen even when ActiveState is back to inactive.
UNIT_FIELDS=('ActiveState','SubState','Result','LoadState','InvocationID')
MAX_FILE_BYTES=16*1024*1024
# Linux: walk every path component with O_NOFOLLOW dirfds and read the very fd that was checked.
SAFE_OPEN=hasattr(os,'O_NOFOLLOW') and hasattr(os,'O_DIRECTORY') and os.open in getattr(os,'supports_dir_fd',())
def require(v,c):
 if not v:raise RuntimeError(c)
def instant():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def run_uid():
 require(pwd is not None,'ARGON_REMOTE_FAILED')
 return pwd.getpwnam('synk-argon-ultra').pw_uid
def lstat(p):return os.lstat(p)
def name_of(p):return pathlib.PurePath(p).as_posix().lstrip('/')
def paused_set():
 require(isinstance(PAUSED_ROLES,list) and all(isinstance(r,str) for r in PAUSED_ROLES),'ARGON_PAUSED_ROLE_INVALID')
 require(len(set(PAUSED_ROLES))==len(PAUSED_ROLES) and set(PAUSED_ROLES)<=set(EXPECTED_DOCS),'ARGON_PAUSED_ROLE_INVALID')
 require(len(set(ROLES)-set(PAUSED_ROLES))>=1,'ARGON_PAUSED_ROLE_INVALID')
 return frozenset(PAUSED_ROLES)
def link_or_missing(cur):
 # lstat never follows links, so a dangling link is seen as a link and not as "missing".
 try:s=lstat(cur)
 except FileNotFoundError:return None
 except OSError:raise RuntimeError('ARGON_SOURCE_STAT_FAILED')
 require(not stat.S_ISLNK(s.st_mode),'ARGON_SOURCE_LINK')
 return s
def check_no_symlinks(p):
 # Root to leaf, so a linked parent is reported as a link before a child lstat can fail with ENOTDIR.
 for cur in [*reversed(p.parents),p]:link_or_missing(cur)
def unit_present(p):
 for cur in reversed(p.parents):link_or_missing(cur)
 return link_or_missing(p) is not None
def check_file_stat(s,uid,private):
 require(stat.S_ISREG(s.st_mode) and s.st_nlink==1,'ARGON_SOURCE_NOT_REGULAR')
 require(s.st_uid==uid and not stat.S_IMODE(s.st_mode)&(0o077 if private else 0o022),'ARGON_SOURCE_PERMISSIONS')
 require(s.st_size<=MAX_FILE_BYTES,'ARGON_SOURCE_TOO_LARGE')
 return s
def safe_file(p,uid,private,missing_code='ARGON_SOURCE_MISSING'):
 check_no_symlinks(p)
 try:s=lstat(p)
 except FileNotFoundError:raise RuntimeError(missing_code)
 except OSError:raise RuntimeError('ARGON_SOURCE_STAT_FAILED')
 return check_file_stat(s,uid,private)
def fstat(fd):return os.fstat(fd)
def open_error(error,name,dir_fd,missing_code):
 if isinstance(error,FileNotFoundError):return RuntimeError(missing_code)
 if error.errno==errno.ELOOP:return RuntimeError('ARGON_SOURCE_LINK')
 if error.errno==errno.ENOTDIR and dir_fd is not None:
  # Linux reports O_DIRECTORY|O_NOFOLLOW on a link as ENOTDIR; look at the entry itself without following it.
  try:
   if stat.S_ISLNK(os.stat(name,dir_fd=dir_fd,follow_symlinks=False).st_mode):return RuntimeError('ARGON_SOURCE_LINK')
  except FileNotFoundError:return RuntimeError(missing_code)
  except OSError:pass
 return RuntimeError('ARGON_SOURCE_STAT_FAILED')
def open_parent_dirfd(p,missing_code):
 parts=pathlib.PurePosixPath(p).parts
 require(len(parts)>=2 and parts[0]=='/','ARGON_SOURCE_STAT_FAILED')
 # O_PATH needs only search permission on each directory, like ordinary path resolution.
 flags=getattr(os,'O_PATH',os.O_RDONLY)|os.O_DIRECTORY|os.O_NOFOLLOW|getattr(os,'O_CLOEXEC',0)
 try:cur=os.open('/',flags)
 except OSError as error:raise open_error(error,'/',None,missing_code)
 try:
  for part in parts[1:-1]:
   try:nxt=os.open(part,flags,dir_fd=cur)
   except OSError as error:raise open_error(error,part,cur,missing_code)
   os.close(cur);cur=nxt
 except BaseException:
  os.close(cur);raise
 return cur,parts[-1]
def read_fd(fd):
 chunks=[];size=0
 while size<=MAX_FILE_BYTES:
  chunk=os.read(fd,min(1024*1024,MAX_FILE_BYTES+1-size))
  if not chunk:break
  chunks.append(chunk);size+=len(chunk)
 require(size<=MAX_FILE_BYTES,'ARGON_SOURCE_TOO_LARGE')
 return b''.join(chunks)
def read_safe_file(p,uid,private,missing_code='ARGON_SOURCE_MISSING'):
 """Open once, check that open file and read it from the same descriptor. Returns (stat, bytes)."""
 if not SAFE_OPEN:
  s=safe_file(p,uid,private,missing_code)
  try:raw=p.read_bytes();after=lstat(p)
  except FileNotFoundError:raise RuntimeError(missing_code)
  except OSError:raise RuntimeError('ARGON_SOURCE_STAT_FAILED')
  require(len(raw)<=MAX_FILE_BYTES,'ARGON_SOURCE_TOO_LARGE')
  require(identity(after)==identity(s),'ARGON_SOURCE_CHANGED')
  return s,raw
 parent_fd=file_fd=None
 try:
  parent_fd,name=open_parent_dirfd(p,missing_code)
  try:file_fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|getattr(os,'O_NOCTTY',0)|getattr(os,'O_CLOEXEC',0),dir_fd=parent_fd)
  except OSError as error:raise open_error(error,name,parent_fd,missing_code)
  try:
   s=check_file_stat(fstat(file_fd),uid,private)
   raw=read_fd(file_fd)
   again=fstat(file_fd)
  except OSError:raise RuntimeError('ARGON_SOURCE_STAT_FAILED')
  # An unlink during the read leaves the fd readable but drops st_nlink to 0 (ctime may not tick).
  require(identity(again)==identity(s) and again.st_nlink==1 and len(raw)==s.st_size,'ARGON_SOURCE_CHANGED')
  return s,raw
 finally:
  for fd in (file_fd,parent_fd):
   if fd is not None:os.close(fd)
def unit_state(unit):
 p=subprocess.run(['systemctl','show',unit,*[x for f in UNIT_FIELDS for x in ('-p',f)]],capture_output=True,text=True,timeout=15)
 require(p.returncode==0,'ARGON_SERVICE_READ_FAILED')
 return dict(line.split('=',1) for line in p.stdout.splitlines() if '=' in line)
def services_raw():
 # Read first: a running Argon service wins over any file change it may be making.
 out={}
 for role in ROLES:
  svc=unit_state('synk-argon-ultra-'+role+'.service');tmr=unit_state('synk-argon-ultra-'+role+'.timer')
  require(svc.get('ActiveState') in ('inactive','failed'),'ARGON_SERVICE_BUSY')
  out[role]={'service':svc,'timer':tmr}
 return out
def verify_omitted_states(states,omitted_paused):
 for role in omitted_paused:
  svc=states[role]['service'];tmr=states[role]['timer']
  require(svc.get('LoadState')=='not-found' and tmr.get('LoadState')=='not-found' and tmr.get('ActiveState') in ('inactive','failed'),'ARGON_UNIT_STATE_MISMATCH')
def selected(uid,missing_code='ARGON_SOURCE_MISSING'):
 paused=paused_set();out=[];omitted_paused=[]
 def add(p,private=True,root=False):
  owner=ROOT_UID if root else uid
  safe_file(p,owner,private,missing_code);out.append((p,private,owner,root))
 for directory in ('docs-backups','docs-backup','run-status'):
  base=H/directory;check_no_symlinks(base);require(base.is_dir(),'ARGON_SOURCE_DIRECTORY_MISSING')
  if directory=='run-status':link_or_missing(base/'history')
  for p in sorted(base.rglob('*.json')):
   relative=p.relative_to(base)
   require(len(relative.parts)<=2 and (len(relative.parts)==1 or directory=='run-status' and relative.parts[0]=='history'),'ARGON_UNEXPECTED_STATE_LAYOUT')
   if p.name.startswith('.') or p.name.endswith('.tmp.json'):continue
   add(p)
 for role in ROLES:add(H/'prompts'/(role+'.input.jsonl'))
 for role in ROLES:
  # The first three human-readable prompts are required; later roles' copies are kept when present.
  p=H/'prompts'/(role+'.prompt.txt')
  if role in ('full','yt-tt','meta-brand') or unit_present(p):add(p)
 add(H/'work'/'yt-tt-format-repair-receipt-20261018.json')
 for relative in ('.config/gws-docs/client_secret.json','.config/gws-docs/credentials.enc','.config/gws-docs/.encryption_key','.gemini/antigravity-cli/antigravity-oauth-token','.gemini/antigravity-cli/settings.json','.gemini/antigravity-cli/jetski_state.pbtxt','.gemini/antigravity-cli/installation_id','.gemini/config/projects/default-cli-project.json'):
  add(H/relative)
 add(ETC_ARGON/'docs.json',False,True)
 # Capture readiness only as evidence; RESTORE.json forbids restoring it active.
 add(ETC_ARGON/'production-ready',True,True)
 for role in ROLES:
  svc=SYSTEMD_DIR/('synk-argon-ultra-'+role+'.service');tmr=SYSTEMD_DIR/('synk-argon-ultra-'+role+'.timer')
  if role not in paused:
   add(svc,False,True);add(tmr,False,True);continue
  has_svc=unit_present(svc);has_tmr=unit_present(tmr)
  require(has_svc==has_tmr,'ARGON_UNIT_PAIR_MISMATCH')
  if has_svc:add(svc,False,True);add(tmr,False,True)
  else:omitted_paused.append(role)
 add(SYSTEMD_DIR/'synk-argon-ultra.slice',False,True)
 for name in ('docs-io.py','docs-io-test.py','run-check.py','alert-event.py'):add(OPT_ARGON/name,False,True)
 for name in ('creative-research.mjs','organization.mjs','validate-report.mjs','manifest.json'):add(OPT_ARGON/'report-contract'/name,False,True)
 return sorted(out,key=lambda x:str(x[0])),sorted(omitted_paused)
def identity(s):return [s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns,stat.S_IMODE(s.st_mode),s.st_uid,s.st_gid]
def collect():
 # Services are read three times: before selection (a running Argon wins over file errors), right after
 # selection and before the first read (a run that started or ended while selecting stops here), and at the end.
 started=instant();uid=run_uid();before=services_raw()
 chosen,omitted_paused=selected(uid);verify_omitted_states(before,omitted_paused)
 mid=services_raw();verify_omitted_states(mid,omitted_paused);require(before==mid,'ARGON_SERVICE_CHANGED')
 files=[];payload={};identities={};total=0
 for p,private,owner,root in chosen:
  s,raw=read_safe_file(p,owner,private,'ARGON_SOURCE_CHANGED')
  total+=len(raw);require(total<=128*1024*1024,'ARGON_SNAPSHOT_TOO_LARGE');name=name_of(p);payload[name]=raw;identities[name]=identity(s)
  files.append({'path':name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'mode':stat.S_IMODE(s.st_mode),'owner':'root' if root else 'synk-argon-ultra','private':private})
 again,again_omitted=selected(uid,'ARGON_SOURCE_CHANGED')
 require([str(x[0]) for x in chosen]==[str(x[0]) for x in again] and omitted_paused==again_omitted,'ARGON_SOURCE_SET_CHANGED')
 for p,private,owner,root in chosen:
  name=name_of(p);s,raw=read_safe_file(p,owner,private,'ARGON_SOURCE_CHANGED')
  require(identity(s)==identities[name] and hashlib.sha256(raw).hexdigest()==hashlib.sha256(payload[name]).hexdigest(),'ARGON_SOURCE_CHANGED')
 after=services_raw();verify_omitted_states(after,omitted_paused);require(before==after,'ARGON_SERVICE_CHANGED')
 docs=json.loads(payload[name_of(ETC_ARGON/'docs.json')]);require(docs==EXPECTED_DOCS,'ARGON_DOC_MAPPING_CHANGED')
 fingerprint=hashlib.sha256(json.dumps(files,sort_keys=True,separators=(',',':')).encode()).hexdigest()
 return {'schemaVersion':1,'kind':'argon-recovery','startedAt':started,'finishedAt':instant(),'files':files,'fileCount':len(files),'sourceBytes':total,'sourceFingerprint':fingerprint,'docs':docs,'omittedPausedRoles':sorted(omitted_paused),'servicesInactive':True,'sourceStable':True,'excluded':EXCLUDED,'restoreMode':'disabled-only; do not restore production-ready as active'},payload
class HashedWriter:
 def __init__(self):self.sha=hashlib.sha256();self.bytes=0
 def write(self,data):self.sha.update(data);self.bytes+=len(data);sys.stdout.buffer.write(data);return len(data)
 def flush(self):sys.stdout.buffer.flush()
def parse_args(argv):
 require(len(argv)>=1 and argv[0] in ('inspect','capture'),'ARGON_INVALID_ARGS')
 require(len(argv)==(1 if argv[0]=='inspect' else 2),'ARGON_INVALID_ARGS')
 return argv[0],(argv[1] if len(argv)>1 else None)
def run(argv):
 MODE,EXPECTED=parse_args(argv);paused_set()
 manifest,payload=collect()
 if MODE=='inspect':print(json.dumps(manifest));return
 require(manifest['sourceFingerprint']==EXPECTED,'ARGON_SOURCE_CHANGED_SINCE_INSPECT')
 writer=HashedWriter()
 members={'RESTORE.json':json.dumps({'schemaVersion':1,'steps':['Decrypt into a separate new directory and verify every manifest path, byte count and SHA256.','Do not overwrite an existing server. Install the official CLI/gws versions from the source guide.','Map owner synk-argon-ultra to its local service account; preserve private modes.','Restore files only with every synk-argon-ultra timer disabled and no active service.','Keep production-ready out of its live location until explicit reactivation and account/Docs checks.'],'excluded':EXCLUDED},sort_keys=True).encode(),'manifest.json':json.dumps(manifest,sort_keys=True).encode()}
 members.update({'snapshot/'+k:v for k,v in payload.items()})
 with tarfile.open(fileobj=writer,mode='w|',format=tarfile.USTAR_FORMAT) as archive:
  for name,body in sorted(members.items()):
   info=tarfile.TarInfo(name);info.size=len(body);info.mode=0o600;info.mtime=0;info.uid=0;info.gid=0
   archive.addfile(info,io.BytesIO(body))
 writer.flush();print('ARGON_CAPTURE '+json.dumps({'manifest':manifest,'archiveBytes':writer.bytes,'archiveSha256':writer.sha.hexdigest()}),file=sys.stderr)
def main(argv=None):
 try:run(sys.argv[1:] if argv is None else list(argv));return 0
 except Exception as error:
  # Only fixed ARGON_ codes leave this process; upstream messages and paths never do.
  code=str(error) if str(error).startswith('ARGON_') and str(error).replace('_','').isalnum() and str(error).isascii() else 'ARGON_REMOTE_FAILED'
  print('ARGON_ERROR '+code,file=sys.stderr);return 1
if __name__=='__main__':sys.exit(main())
