# argon-capture.py 단위 시험. Linux와 Windows에서 모두 돈다: python3 -X utf8 -B tools/server-backup/argon-capture.test.py
# 실제 경로 상수는 이 시험 안에서만 임시 폴더로 바꾼다(스크립트에는 환경변수·인자 우회가 없다).
import hashlib,importlib.util,io,json,os,pathlib,re,shutil,stat,sys,tarfile,tempfile,types,unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('argon_capture',pathlib.Path(__file__).with_name('argon-capture.py'));cap=importlib.util.module_from_spec(spec);spec.loader.exec_module(cap)
POSIX=os.name=='posix'
TEST_UID=os.getuid() if hasattr(os,'getuid') else 1000
# Root-owned sources and service-account sources must be told apart, so the fixture uses two different uids.
ROOT_UID=0
SERVICE_UID=991
OPT_FILES=('docs-io.py','docs-io-test.py','run-check.py','alert-event.py')
CONTRACT_FILES=('creative-research.mjs','organization.mjs','validate-report.mjs','manifest.json')
def proc_fd_available():return os.path.isdir('/proc/self/fd')
def open_fds():return set(os.listdir('/proc/self/fd')) if proc_fd_available() else None
class FdTracker:
 """Remembers fd -> absolute path for every os.open the script makes, so tests do not need /proc/self/fd (macOS has none)."""
 def __init__(self):self.fds={}
 def path(self,fd):
  p=self.fds.get(fd)
  if p is not None:return p
  return os.readlink('/proc/self/fd/'+str(fd))
 def open(self,path,flags,mode=0o777,*,dir_fd=None):
  fd=os.open(path,flags,mode,dir_fd=dir_fd);p=os.fspath(path)
  if dir_fd is not None and not os.path.isabs(p):
   base=self.fds.get(dir_fd);p=os.path.normpath(os.path.join(base,p)) if base is not None else None
  self.fds[fd]=p;return fd
 def close(self,fd):
  try:os.close(fd)
  finally:self.fds.pop(fd,None)
class TrackedOs(types.ModuleType):
 # Only the script under test sees this os: open/close are tracked, everything else is the real module.
 def __init__(self,tracker):super().__init__('os');self.open=tracker.open;self.close=tracker.close
 def __getattr__(self,name):return getattr(os,name)
def track_fds(case):
 tracker=FdTracker();p=patch.object(cap,'os',TrackedOs(tracker));p.start();case.addCleanup(p.stop);return tracker
def assert_no_fd_leak(case,tracker,before):
 # Every fd the script opened was closed; on Linux the process fd table is also unchanged.
 case.assertEqual(tracker.fds,{})
 if before is not None and proc_fd_available():case.assertEqual(open_fds(),before)
PAUSED=['meta-brand','scan-ai','scan-lab','scan-platform','synkbrief','yt-tt']
def can_symlink(base):
 try:os.symlink(base/'nowhere',base/'.probe');os.unlink(base/'.probe');return True
 except (OSError,NotImplementedError,AttributeError):return False
def fake_stat(s,**changes):
 fields={k:getattr(s,k) for k in ('st_mode','st_nlink','st_uid','st_gid','st_size','st_dev','st_ino','st_mtime_ns','st_ctime_ns')};fields.update(changes)
 return types.SimpleNamespace(**fields)
class Base(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.mkdtemp(prefix='argon-capture-');self.root=pathlib.Path(self.temp).resolve()
  self.h=self.root/'var-lib';self.etc=self.root/'etc-argon';self.sysd=self.root/'systemd';self.opt=self.root/'opt-argon'
  self.overrides={};self.stat_changes={};self.unit_calls=0
  self.build();self.fds=track_fds(self)
  real_lstat=os.lstat;real_fstat=os.fstat
  def view(p,s):
   # The same owner/mode view for lstat (selection) and fstat (the opened fd), so both checks see one file.
   if stat.S_ISREG(s.st_mode):
    owner=SERVICE_UID if self.h in pathlib.Path(p).parents else ROOT_UID
    s=fake_stat(s,st_uid=owner,**({} if POSIX else {'st_mode':stat.S_IFREG|0o600}))
   change=self.stat_changes.get(str(pathlib.Path(p)))
   return change(s) if change else s
  def lstat(p):return view(p,real_lstat(p))
  def fstat(fd):self.fstat_calls+=1;return view(self.fds.path(fd),real_fstat(fd))
  self.fstat_calls=0
  def unit_state(unit):
   self.unit_calls+=1
   present=(self.sysd/unit).exists()
   value={'ActiveState':('active' if unit.endswith('.timer') else 'inactive') if present else 'inactive','SubState':'waiting' if present and unit.endswith('.timer') else 'dead','Result':'success','LoadState':'loaded' if present else 'not-found','InvocationID':hashlib.md5(unit.encode()).hexdigest() if present else ''}
   change=self.overrides.get(unit)
   value.update(change(self.unit_calls) if callable(change) else change or {})
   # systemctl show -p returns only the asked fields.
   return {k:v for k,v in value.items() if k in cap.UNIT_FIELDS}
  for target,value in (('H',self.h),('ETC_ARGON',self.etc),('SYSTEMD_DIR',self.sysd),('OPT_ARGON',self.opt),('ROOT_UID',ROOT_UID),('PAUSED_ROLES',list(PAUSED))):
   p=patch.object(cap,target,value);p.start();self.addCleanup(p.stop)
  for target,fn in (('run_uid',lambda:SERVICE_UID),('lstat',lstat),('fstat',fstat),('unit_state',unit_state)):
   p=patch.object(cap,target,side_effect=fn);p.start();self.addCleanup(p.stop)
 def tearDown(self):shutil.rmtree(self.temp,ignore_errors=True)
 def write(self,p,body=b'{}'):
  p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(body if isinstance(body,bytes) else body.encode())
  if POSIX:os.chmod(p,0o600)
  return p
 def unit(self,role):return self.sysd/('synk-argon-ultra-'+role+'.service'),self.sysd/('synk-argon-ultra-'+role+'.timer')
 def build(self,unit_roles=('full',)):
  for rel in ('docs-backups/a.json','docs-backup/b.json','run-status/latest.json','run-status/history/1.json'):self.write(self.h/rel,'{"x":1}')
  self.write(self.h/'docs-backups/.hidden.json');self.write(self.h/'run-status/part.tmp.json')
  for role in cap.ROLES:
   self.write(self.h/'prompts'/(role+'.input.jsonl'),role+'\n');self.write(self.h/'prompts'/(role+'.prompt.txt'),'prompt '+role)
  self.write(self.h/'work/yt-tt-format-repair-receipt-20261018.json')
  for rel in ('.config/gws-docs/client_secret.json','.config/gws-docs/credentials.enc','.config/gws-docs/.encryption_key','.gemini/antigravity-cli/antigravity-oauth-token','.gemini/antigravity-cli/settings.json','.gemini/antigravity-cli/jetski_state.pbtxt','.gemini/antigravity-cli/installation_id','.gemini/config/projects/default-cli-project.json'):self.write(self.h/rel,'secret')
  self.write(self.etc/'docs.json',json.dumps(cap.EXPECTED_DOCS));self.write(self.etc/'production-ready','ready')
  self.sysd.mkdir(parents=True,exist_ok=True)
  for role in unit_roles:self.add_unit(role)
  self.write(self.sysd/'synk-argon-ultra.slice','[Slice]')
  for name in OPT_FILES:self.write(self.opt/name,'# '+name)
  for name in CONTRACT_FILES:self.write(self.opt/'report-contract'/name,'// '+name)
 def add_unit(self,role,which=('service','timer')):
  svc,tmr=self.unit(role)
  if 'service' in which:self.write(svc,'[Service]')
  if 'timer' in which:self.write(tmr,'[Timer]')
 def run_main(self,*argv,raw=False):
  self.unit_calls=0;out=io.TextIOWrapper(io.BytesIO(),encoding='utf-8');err=io.StringIO()
  before=open_fds()
  with patch.object(cap.sys,'stdout',out),patch.object(cap.sys,'stderr',err):code=cap.main(None if raw else list(argv));out.flush()
  assert_no_fd_leak(self,self.fds,before)
  return code,out.buffer.getvalue(),err.getvalue()
 def inspect(self):
  code,stdout,stderr=self.run_main('inspect');self.assertEqual((code,stderr),(0,''));return json.loads(stdout)
 def fails(self,code):
  status,stdout,stderr=self.run_main('inspect');self.assertEqual((status,stderr),(1,'ARGON_ERROR '+code+'\n'));self.assertEqual(stdout,b'')
 def on_reads(self,reads,change):
  # services_raw reads two units per role; turn the unit call count into the 1st/2nd/3rd service read.
  return lambda n:change if (n-1)//(2*len(cap.ROLES))+1 in reads else {}
 def paths(self,manifest):return {f['path'] for f in manifest['files']}
 def has(self,manifest,p):return cap.name_of(p) in self.paths(manifest)

class CaptureTests(Base):
 def test_01_all_units_present_inspect_and_capture(self):
  for role in PAUSED:self.add_unit(role)
  m=self.inspect();self.assertEqual(m['omittedPausedRoles'],[])
  for role in cap.ROLES:
   for p in self.unit(role):self.assertTrue(self.has(m,p))
  self.assertFalse(self.has(m,self.h/'docs-backups/.hidden.json'));self.assertFalse(self.has(m,self.h/'run-status/part.tmp.json'))
  self.assertEqual(m['fileCount'],len(m['files']));self.assertEqual(m['docs'],cap.EXPECTED_DOCS)
  self.assertEqual(m['sourceFingerprint'],hashlib.sha256(json.dumps(m['files'],sort_keys=True,separators=(',',':')).encode()).hexdigest())
  owners={f['path']:f['owner'] for f in m['files']}
  self.assertEqual(owners[cap.name_of(self.etc/'docs.json')],'root');self.assertEqual(owners[cap.name_of(self.h/'docs-backup/b.json')],'synk-argon-ultra')
  code,stdout,stderr=self.run_main('capture',m['sourceFingerprint']);self.assertEqual(code,0)
  receipt=[x for x in stderr.splitlines() if x.startswith('ARGON_CAPTURE ')];self.assertEqual(len(receipt),1);r=json.loads(receipt[0][14:])
  self.assertEqual(r['archiveBytes'],len(stdout));self.assertEqual(r['archiveSha256'],hashlib.sha256(stdout).hexdigest());self.assertEqual(r['manifest']['sourceFingerprint'],m['sourceFingerprint'])
  with tarfile.open(fileobj=io.BytesIO(stdout),mode='r:') as archive:
   members={i.name:archive.extractfile(i).read() for i in archive.getmembers()}
  manifest=json.loads(members['manifest.json']);self.assertEqual(manifest['files'],m['files']);self.assertEqual(manifest['omittedPausedRoles'],[])
  self.assertEqual(len(json.loads(members['RESTORE.json'])['steps']),5)
  for f in m['files']:
   body=members['snapshot/'+f['path']];self.assertEqual((len(body),hashlib.sha256(body).hexdigest()),(f['bytes'],f['sha256']))
  self.assertEqual(len(members),len(m['files'])+2)

 def test_02_paused_units_not_installed(self):
  m=self.inspect();self.assertEqual(m['omittedPausedRoles'],sorted(PAUSED))
  for p in self.unit('full'):self.assertTrue(self.has(m,p))
  for role in cap.ROLES:
   self.assertTrue(self.has(m,self.h/'prompts'/(role+'.input.jsonl')));self.assertTrue(self.has(m,self.h/'prompts'/(role+'.prompt.txt')))
  for p in (self.etc/'docs.json',self.etc/'production-ready',self.sysd/'synk-argon-ultra.slice',self.opt/'run-check.py',self.opt/'report-contract/manifest.json',self.h/'run-status/history/1.json',self.h/'.gemini/antigravity-cli/settings.json'):self.assertTrue(self.has(m,p))
  self.assertFalse(any('synk-argon-ultra-yt-tt' in x for x in self.paths(m)))

 def test_03_some_paused_units_present(self):
  self.add_unit('yt-tt');m=self.inspect()
  self.assertEqual(m['omittedPausedRoles'],sorted(set(PAUSED)-{'yt-tt'}))
  for p in self.unit('yt-tt'):self.assertTrue(self.has(m,p))

 def test_04_active_unit_missing(self):
  for which in ('service','timer'):
   with self.subTest(which=which):
    svc,tmr=self.unit('full');(svc if which=='service' else tmr).unlink();self.fails('ARGON_SOURCE_MISSING');self.add_unit('full')

 def test_04b_other_required_items_stay_required(self):
  for p in (self.h/'prompts/yt-tt.prompt.txt',self.h/'prompts/scan-ai.input.jsonl',self.etc/'production-ready',self.opt/'report-contract/organization.mjs',self.sysd/'synk-argon-ultra.slice'):
   with self.subTest(p=p.name):
    body=p.read_bytes();p.unlink();self.fails('ARGON_SOURCE_MISSING');self.write(p,body)
  shutil.rmtree(self.h/'docs-backup');self.fails('ARGON_SOURCE_DIRECTORY_MISSING')

 def test_04c_optional_late_prompt_is_skipped_only_when_absent(self):
  (self.h/'prompts/scan-lab.prompt.txt').unlink();m=self.inspect();self.assertFalse(self.has(m,self.h/'prompts/scan-lab.prompt.txt'))

 def test_05_paused_half_installed(self):
  for which in (('service',),('timer',)):
   with self.subTest(which=which):
    for p in self.unit('synkbrief'):
     if p.exists():p.unlink()
    self.add_unit('synkbrief',which);self.fails('ARGON_UNIT_PAIR_MISMATCH')

 def test_06_links_refused_on_real_filesystem(self):
  if not can_symlink(self.root):self.skipTest('symlinks unavailable here; covered by test_06b mocks')
  target=self.write(self.root/'elsewhere.service','[Service]')
  svc,tmr=self.unit('yt-tt')
  for case in ('link-service','dangling-service','dangling-timer'):
   with self.subTest(case=case):
    for p in (svc,tmr):
     if os.path.lexists(p):os.unlink(p)
    if case=='link-service':os.symlink(target,svc);self.write(tmr,'[Timer]')
    elif case=='dangling-service':os.symlink(self.root/'missing.service',svc)
    else:os.symlink(self.root/'missing.timer',tmr)
    self.fails('ARGON_SOURCE_LINK')
  for p in (svc,tmr):
   if os.path.lexists(p):os.unlink(p)
  prompt=self.h/'prompts/scan-lab.prompt.txt';prompt.unlink();os.symlink(self.root/'missing.txt',prompt);self.fails('ARGON_SOURCE_LINK');prompt.unlink()
  moved=self.root/'systemd-real';self.sysd.rename(moved);os.symlink(moved,self.sysd,target_is_directory=True);self.fails('ARGON_SOURCE_LINK')

 def test_06b_links_refused_with_mocked_lstat(self):
  svc,tmr=self.unit('scan-ai')
  for p in (svc,tmr,self.sysd,self.h/'prompts/scan-lab.prompt.txt',self.etc/'docs.json'):
   with self.subTest(p=p.name):
    self.stat_changes={str(p):lambda s:fake_stat(s,st_mode=stat.S_IFLNK|0o777)}
    real=cap.lstat.side_effect
    def lstat(q,p=p,real=real):
     if str(pathlib.Path(q))==str(p):return fake_stat(os.lstat(self.root),st_mode=stat.S_IFLNK|0o777)
     return real(q)
    with patch.object(cap,'lstat',side_effect=lstat):self.fails('ARGON_SOURCE_LINK')
  self.stat_changes={}

 def test_06c_stat_errors_and_file_checks(self):
  svc,_=self.unit('yt-tt');real=cap.lstat.side_effect
  def broken(q):
   if str(pathlib.Path(q))==str(svc):raise PermissionError('denied /secret')
   return real(q)
  with patch.object(cap,'lstat',side_effect=broken):self.fails('ARGON_SOURCE_STAT_FAILED')
  target=self.h/'docs-backup/b.json'
  for change,code in ((lambda s:fake_stat(s,st_nlink=2),'ARGON_SOURCE_NOT_REGULAR'),(lambda s:fake_stat(s,st_mode=stat.S_IFREG|0o640),'ARGON_SOURCE_PERMISSIONS'),(lambda s:fake_stat(s,st_uid=ROOT_UID),'ARGON_SOURCE_PERMISSIONS'),(lambda s:fake_stat(s,st_size=16*1024*1024+1),'ARGON_SOURCE_TOO_LARGE')):
   with self.subTest(code=code):self.stat_changes={str(target):change};self.fails(code)
  self.stat_changes={str(self.etc/'docs.json'):lambda s:fake_stat(s,st_mode=stat.S_IFREG|0o664)};self.fails('ARGON_SOURCE_PERMISSIONS')
  self.stat_changes={str(self.etc/'docs.json'):lambda s:fake_stat(s,st_mode=stat.S_IFREG|0o644)};self.inspect()
  self.stat_changes={}
  if POSIX:
   os.link(target,self.root/'hard.json');self.fails('ARGON_SOURCE_NOT_REGULAR');os.unlink(self.root/'hard.json')
   os.chmod(target,0o640);self.fails('ARGON_SOURCE_PERMISSIONS');os.chmod(target,0o600)
  self.inspect()

 def test_07_omitted_unit_still_loaded(self):
  for unit,change in (('synk-argon-ultra-yt-tt.service',{'LoadState':'loaded'}),('synk-argon-ultra-yt-tt.timer',{'LoadState':'loaded'}),('synk-argon-ultra-scan-ai.timer',{'ActiveState':'active'})):
   with self.subTest(unit=unit,change=change):self.overrides={unit:change};self.fails('ARGON_UNIT_STATE_MISMATCH')
  self.overrides={'synk-argon-ultra-meta-brand.timer':lambda n:{'LoadState':'loaded'} if n>14 else {}};self.fails('ARGON_UNIT_STATE_MISMATCH')
  for reads in ({2},{3}):
   with self.subTest(reads=reads):self.overrides={'synk-argon-ultra-scan-ai.timer':self.on_reads(reads,{'ActiveState':'active'})};self.fails('ARGON_UNIT_STATE_MISMATCH')

 def test_08_paused_service_busy(self):
  for role in ('yt-tt','full'):
   with self.subTest(role=role):self.overrides={'synk-argon-ultra-'+role+'.service':{'ActiveState':'activating'}};self.fails('ARGON_SERVICE_BUSY')
  self.add_unit('scan-lab');self.overrides={'synk-argon-ultra-scan-lab.service':{'ActiveState':'activating'}};self.fails('ARGON_SERVICE_BUSY')
  self.overrides={'synk-argon-ultra-full.service':{'ActiveState':'failed','Result':'exit-code'}};self.inspect()
  self.overrides={'synk-argon-ultra-full.service':lambda n:{'Result':'exit-code'} if n>14 else {}};self.fails('ARGON_SERVICE_CHANGED')

 def second_pass(self,hook):
  real=cap.selected;calls=[]
  def wrapped(uid,*rest):
   calls.append(1)
   if len(calls)==2:hook()
   return real(uid,*rest)
  return patch.object(cap,'selected',side_effect=wrapped)

 def test_09_changes_during_second_check(self):
  target=self.h/'docs-backup/b.json'
  def tamper():
   self.write(target,'{"x":2}');st=os.stat(target);os.utime(target,ns=(st.st_atime_ns,st.st_mtime_ns+5*10**9))
  fixed=self.opt/'run-check.py'
  for hook,code in ((tamper,'ARGON_SOURCE_CHANGED'),(lambda:fixed.unlink(),'ARGON_SOURCE_CHANGED'),(lambda:target.unlink(),'ARGON_SOURCE_SET_CHANGED'),(lambda:self.add_unit('yt-tt'),'ARGON_SOURCE_SET_CHANGED'),(lambda:self.write(self.h/'docs-backups/new.json'),'ARGON_SOURCE_SET_CHANGED')):
   with self.subTest(code=code,hook=hook):
    with self.second_pass(hook):self.fails(code)
    if not target.exists():self.write(target,'{"x":1}')
    if not fixed.exists():self.write(fixed,'# run-check.py')
    for p in self.unit('yt-tt'):
     if p.exists():p.unlink()
    if (self.h/'docs-backups/new.json').exists():(self.h/'docs-backups/new.json').unlink()
  self.add_unit('scan-platform')
  with self.second_pass(lambda:[p.unlink() for p in self.unit('scan-platform')]):self.fails('ARGON_SOURCE_SET_CHANGED')

 def test_10_capture_expected_mismatch(self):
  code,stdout,stderr=self.run_main('capture','0'*64);self.assertEqual((code,stdout,stderr),(1,b'','ARGON_ERROR ARGON_SOURCE_CHANGED_SINCE_INSPECT\n'))

 def test_10b_doc_mapping_changed(self):
  self.write(self.etc/'docs.json',json.dumps({**cap.EXPECTED_DOCS,'full':'x'*44}));self.fails('ARGON_DOC_MAPPING_CHANGED')

 def test_11_paused_roles_invalid(self):
  for value in (['full-x'],['yt-tt','yt-tt'],list(cap.ROLES),('yt-tt',),[1],'yt-tt'):
   with self.subTest(value=value):
    with patch.object(cap,'PAUSED_ROLES',value):
     self.fails('ARGON_PAUSED_ROLE_INVALID')
     with self.assertRaisesRegex(RuntimeError,'^ARGON_PAUSED_ROLE_INVALID$'):cap.paused_set()

 def test_12_cli_args_and_hidden_errors(self):
  for argv in ((),('bogus',),('inspect','extra'),('capture',),('capture','a','b'),('INSPECT',)):
   with self.subTest(argv=argv):self.assertEqual(self.run_main(*argv),(1,b'','ARGON_ERROR ARGON_INVALID_ARGS\n'))
  for error in (ValueError('/var/lib/synk-argon-77yuhbs/secret boom'),FileNotFoundError(2,'No such file','/etc/systemd/system/x.service'),RuntimeError('ARGON_ bad code'),RuntimeError('ARGON_비밀')):
   with self.subTest(error=error):
    with patch.object(cap,'collect',side_effect=error):self.assertEqual(self.run_main('inspect'),(1,b'','ARGON_ERROR ARGON_REMOTE_FAILED\n'))
  with patch.object(cap.sys,'argv',['argon-capture.py','capture']):self.assertEqual(self.run_main(raw=True),(1,b'','ARGON_ERROR ARGON_INVALID_ARGS\n'))
  with patch.object(cap.sys,'argv',['argon-capture.py','inspect']):self.assertEqual(self.run_main(raw=True)[0],0)

 def test_13_running_service_wins_over_file_changes(self):
  # Services are read before any file is selected: a running Argon is reported, not the files it is changing.
  (self.opt/'alert-event.py').unlink();self.add_unit('synkbrief',('service',))
  self.overrides={'synk-argon-ultra-full.service':{'ActiveState':'activating'}};self.fails('ARGON_SERVICE_BUSY')
  self.overrides={'synk-argon-ultra-yt-tt.service':{'ActiveState':'deactivating'}};self.fails('ARGON_SERVICE_BUSY')
  order=[];real_sel=cap.selected;real_srv=cap.services_raw
  with patch.object(cap,'selected',side_effect=lambda *a:(order.append('selected'),real_sel(*a))[1]),patch.object(cap,'services_raw',side_effect=lambda:(order.append('services'),real_srv())[1]):
   self.overrides={};self.write(self.opt/'alert-event.py','# alert-event.py')
   for p in self.unit('synkbrief'):
    if p.exists():p.unlink()
   self.inspect()
  self.assertEqual(order,['services','selected','services','selected','services'])

 def no_file_reads(self):
  calls=[];real=cap.read_safe_file
  return calls,patch.object(cap,'read_safe_file',side_effect=lambda *a:(calls.append(a[0]),real(*a))[1])

 def test_13b_service_woken_during_selection_is_busy_before_any_read(self):
  # Inactive before selection and again at the end, but deactivating right after selection: stop before reading files.
  for unit in ('synk-argon-ultra-full.service','synk-argon-ultra-yt-tt.service'):
   with self.subTest(unit=unit):
    self.overrides={unit:self.on_reads({2},{'ActiveState':'deactivating','SubState':'stop-sigterm'})};calls,p=self.no_file_reads()
    with p:self.fails('ARGON_SERVICE_BUSY')
    self.assertEqual(calls,[])
  self.overrides={};self.inspect()

 def test_13c_run_between_reads_changes_invocation_id(self):
  # ActiveState stays inactive at every read, but the service ran once in between: InvocationID gives it away.
  self.assertIn('InvocationID',cap.UNIT_FIELDS)
  unit='synk-argon-ultra-full.service';run={'InvocationID':'0123456789abcdef0123456789abcdef'}
  self.overrides={unit:self.on_reads({2,3},run)};calls,p=self.no_file_reads()
  with p:self.fails('ARGON_SERVICE_CHANGED')
  self.assertEqual(calls,[])
  self.overrides={unit:self.on_reads({3},run)};self.fails('ARGON_SERVICE_CHANGED')
  self.add_unit('yt-tt');self.overrides={'synk-argon-ultra-yt-tt.timer':self.on_reads({2,3},run)};self.fails('ARGON_SERVICE_CHANGED')
  self.overrides={};self.inspect()

 def test_14_root_and_service_owners_are_separate(self):
  self.assertNotEqual(ROOT_UID,SERVICE_UID)
  m=self.inspect();owners={f['path']:f['owner'] for f in m['files']}
  for p in (self.etc/'docs.json',self.sysd/'synk-argon-ultra-full.service',self.opt/'run-check.py'):self.assertEqual(owners[cap.name_of(p)],'root')
  for p in (self.h/'prompts/full.input.jsonl',self.h/'.config/gws-docs/credentials.enc'):self.assertEqual(owners[cap.name_of(p)],'synk-argon-ultra')
  for p,uid in ((self.sysd/'synk-argon-ultra-full.service',SERVICE_UID),(self.etc/'docs.json',SERVICE_UID),(self.opt/'report-contract/manifest.json',SERVICE_UID),(self.h/'prompts/full.input.jsonl',ROOT_UID),(self.h/'run-status/history/1.json',ROOT_UID)):
   with self.subTest(p=p.name,uid=uid):self.stat_changes={str(p):lambda s,uid=uid:fake_stat(s,st_uid=uid)};self.fails('ARGON_SOURCE_PERMISSIONS')
  self.stat_changes={};self.inspect()

 def test_15_all_eight_opt_files_are_captured(self):
  expected={cap.name_of(self.opt/n) for n in OPT_FILES}|{cap.name_of(self.opt/'report-contract'/n) for n in CONTRACT_FILES}
  self.assertEqual(len(expected),8)
  m=self.inspect();self.assertEqual({x for x in self.paths(m) if x.startswith(cap.name_of(self.opt)+'/')},expected)
  code,stdout,stderr=self.run_main('capture',m['sourceFingerprint']);self.assertEqual(code,0)
  with tarfile.open(fileobj=io.BytesIO(stdout),mode='r:') as archive:names={i.name for i in archive.getmembers()}
  self.assertTrue({'snapshot/'+x for x in expected}<=names)
  self.assertEqual({x for x in names if x.startswith('snapshot/'+cap.name_of(self.opt)+'/')},{'snapshot/'+x for x in expected})
  for p in [self.opt/n for n in OPT_FILES]+[self.opt/'report-contract'/n for n in CONTRACT_FILES]:
   with self.subTest(p=p.name):body=p.read_bytes();p.unlink();self.fails('ARGON_SOURCE_MISSING');self.write(p,body)
  self.inspect()

 def test_16_linked_parent_is_a_link_not_a_stat_failure(self):
  if not can_symlink(self.root):self.skipTest('symlinks unavailable here; covered by HelperTests mocks')
  plain=self.write(self.root/'plain-file','x')
  contract=self.opt/'report-contract';moved=self.root/'contract-real';contract.rename(moved)
  os.symlink(plain,contract);self.fails('ARGON_SOURCE_LINK')
  os.unlink(contract);os.symlink(moved,contract,target_is_directory=True);self.fails('ARGON_SOURCE_LINK')
  os.unlink(contract);moved.rename(contract);self.inspect()
  history=self.h/'run-status/history';real=self.root/'history-real';history.rename(real)
  os.symlink(real,history,target_is_directory=True);self.fails('ARGON_SOURCE_LINK')
  os.unlink(history);os.mkdir(real/'empty');os.symlink(real/'empty',history,target_is_directory=True);self.fails('ARGON_SOURCE_LINK')
  os.unlink(history);real.rename(history);self.inspect()

 def test_17_posix_reads_the_checked_fd_without_reopening_paths(self):
  if not cap.SAFE_OPEN:self.skipTest('O_NOFOLLOW dirfd path is Linux/POSIX only')
  def no_reopen(*a,**k):raise AssertionError('path reopened')
  with patch.object(pathlib.Path,'read_bytes',no_reopen),patch.object(pathlib.Path,'open',no_reopen):m=self.inspect()
  self.assertEqual(self.fstat_calls,4*len(m['files']))

 def test_17b_safe_open_without_proc_self_fd(self):
  # macOS and other POSIX systems have no /proc/self/fd: fd paths come from the tracked os.open calls.
  if not cap.SAFE_OPEN:self.skipTest('O_NOFOLLOW dirfd path is POSIX only')
  def no_proc(*a,**k):raise FileNotFoundError(2,'No such file or directory','/proc/self/fd')
  with patch.object(os,'readlink',side_effect=no_proc),patch.object(sys.modules[__name__],'proc_fd_available',lambda:False):
   self.assertIsNone(open_fds())
   m=self.inspect();self.assertEqual(self.fstat_calls,4*len(m['files']))
   code,stdout,stderr=self.run_main('capture',m['sourceFingerprint']);self.assertEqual(code,0)
   self.stat_changes={str(self.h/'docs-backup/b.json'):lambda s:fake_stat(s,st_uid=ROOT_UID)};self.fails('ARGON_SOURCE_PERMISSIONS')
  self.assertEqual(self.fds.fds,{})

 def test_18_file_removed_while_second_pass_reads_is_source_changed(self):
  target=self.h/'docs-backup/b.json';real=cap.read_safe_file;calls=[]
  def gone(p,*rest):
   calls.append(p)
   if p==target and calls.count(target)==2:target.unlink()
   return real(p,*rest)
  with patch.object(cap,'read_safe_file',side_effect=gone):self.fails('ARGON_SOURCE_CHANGED')

class FallbackCaptureTests(CaptureTests):
 """The same capture cases through the non-O_NOFOLLOW path (Windows unit tests use it)."""
 def setUp(self):
  super().setUp();p=patch.object(cap,'SAFE_OPEN',False);p.start();self.addCleanup(p.stop)

class HelperTests(unittest.TestCase):
 def test_run_uid_without_pwd_is_a_fixed_code(self):
  with patch.object(cap,'pwd',None),self.assertRaisesRegex(RuntimeError,'^ARGON_REMOTE_FAILED$'):cap.run_uid()
  fake=types.SimpleNamespace(getpwnam=lambda name:types.SimpleNamespace(pw_uid=4242 if name=='synk-argon-ultra' else -1))
  with patch.object(cap,'pwd',fake):self.assertEqual(cap.run_uid(),4242)
 def test_fixed_paths_have_no_overrides(self):
  source=pathlib.Path(cap.__file__).read_text(encoding='utf-8')
  self.assertFalse(re.search(r'os\.environ|getenv|argparse',source),'no environment or option overrides')
  self.assertEqual(str(cap.H),str(pathlib.Path('/var/lib/synk-argon-77yuhbs')));self.assertEqual(str(cap.SYSTEMD_DIR),str(pathlib.Path('/etc/systemd/system')))
  self.assertEqual(cap.name_of(pathlib.PurePosixPath('/etc/synk-argon-77yuhbs/docs.json')),'etc/synk-argon-77yuhbs/docs.json')
 def test_unit_state_reads_systemctl(self):
  result=types.SimpleNamespace(returncode=0,stdout='ActiveState=inactive\nSubState=dead\nResult=success\nLoadState=not-found\nInvocationID=\n')
  with patch.object(cap.subprocess,'run',return_value=result) as run:
   self.assertEqual(cap.unit_state('u.service'),{'ActiveState':'inactive','SubState':'dead','Result':'success','LoadState':'not-found','InvocationID':''})
  self.assertEqual(run.call_args[0][0],['systemctl','show','u.service','-p','ActiveState','-p','SubState','-p','Result','-p','LoadState','-p','InvocationID'])
  with patch.object(cap.subprocess,'run',return_value=types.SimpleNamespace(returncode=1,stdout='')),self.assertRaisesRegex(RuntimeError,'^ARGON_SERVICE_READ_FAILED$'):cap.unit_state('u.service')
 def test_unit_present_and_missing_code(self):
  with tempfile.TemporaryDirectory() as d:
   base=pathlib.Path(d).resolve();(base/'a.service').write_text('x')
   self.assertTrue(cap.unit_present(base/'a.service'));self.assertFalse(cap.unit_present(base/'b.service'));self.assertFalse(cap.unit_present(base/'missing'/'c.service'))
   with self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_CHANGED$'):cap.safe_file(base/'b.service',0,False,'ARGON_SOURCE_CHANGED')
   with self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_MISSING$'):cap.safe_file(base/'b.service',0,False)
   if can_symlink(base):
    os.symlink(base/'nowhere',base/'dangling.service')
    with self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_LINK$'):cap.unit_present(base/'dangling.service')
    with self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_LINK$'):cap.check_no_symlinks(base/'dangling.service')
   link=lambda q:fake_stat(os.stat(base),st_mode=stat.S_IFLNK|0o777)
   with patch.object(cap,'lstat',side_effect=link),self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_LINK$'):cap.unit_present(base/'x.service')
   with patch.object(cap,'lstat',side_effect=OSError('io /secret')),self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_STAT_FAILED$'):cap.unit_present(base/'x.service')

 def test_safe_open_is_used_on_linux(self):
  if sys.platform.startswith('linux'):self.assertTrue(cap.SAFE_OPEN)
 def test_linked_parent_to_regular_file_is_reported_first_with_mocks(self):
  base=pathlib.PurePosixPath('/srv/a/link/file.json');link=str(pathlib.Path(base.parent))
  def lstat(q):
   q=pathlib.Path(q)
   if str(q)==link:return fake_stat(os.lstat(os.curdir),st_mode=stat.S_IFLNK|0o777)
   if link in [str(x) for x in q.parents]:raise NotADirectoryError(20,'Not a directory')
   return fake_stat(os.lstat(os.curdir),st_mode=stat.S_IFDIR|0o755)
  with patch.object(cap,'lstat',side_effect=lstat):
   for fn in (cap.check_no_symlinks,cap.unit_present):
    with self.subTest(fn=fn.__name__),self.assertRaisesRegex(RuntimeError,'^ARGON_SOURCE_LINK$'):fn(pathlib.Path(str(base)))

class ReadSafeFileTests(unittest.TestCase):
 def setUp(self):
  self.base=pathlib.Path(tempfile.mkdtemp(prefix='argon-read-')).resolve();self.addCleanup(shutil.rmtree,self.base,True);self.fds=track_fds(self)
  self.file=self.base/'d'/'f.json';self.file.parent.mkdir();self.file.write_bytes(b'{"ok":1}')
  if POSIX:os.chmod(self.file,0o600)
  if not POSIX:
   real=os.lstat
   p=patch.object(cap,'lstat',side_effect=lambda q:(lambda s:fake_stat(s,st_mode=stat.S_IFREG|0o600,st_uid=TEST_UID) if stat.S_ISREG(s.st_mode) else s)(real(q)));p.start();self.addCleanup(p.stop)
 def code(self,code,p=None,uid=TEST_UID,private=True,missing='ARGON_SOURCE_MISSING'):
  with self.assertRaisesRegex(RuntimeError,'^'+code+'$'):cap.read_safe_file(p or self.file,uid,private,missing)
 def both(self):
  for mode in ((True,False) if cap.SAFE_OPEN else (False,)):
   with self.subTest(safe_open=mode),patch.object(cap,'SAFE_OPEN',mode):yield mode
 def test_reads_bytes_and_stat(self):
  for _ in self.both():
   s,raw=cap.read_safe_file(self.file,TEST_UID,True);self.assertEqual(raw,b'{"ok":1}');self.assertEqual(s.st_size,len(raw))
 def test_missing_uses_the_given_code(self):
  for _ in self.both():
   for p in (self.base/'d'/'none.json',self.base/'nodir'/'x.json'):
    self.code('ARGON_SOURCE_MISSING',p);self.code('ARGON_SOURCE_CHANGED',p,missing='ARGON_SOURCE_CHANGED')
 def test_links_anywhere_in_the_path(self):
  if not can_symlink(self.base):self.skipTest('symlinks unavailable')
  plain=self.base/'plain';plain.write_bytes(b'x');os.symlink(self.file,self.base/'final.json');os.symlink(self.base/'nowhere',self.base/'dangling.json')
  os.symlink(plain,self.base/'pfile');os.symlink(self.file.parent,self.base/'pdir')
  for _ in self.both():
   for p in (self.base/'final.json',self.base/'dangling.json',self.base/'pfile'/'f.json',self.base/'pdir'/'f.json',self.base/'pdir'/'none.json'):
    with self.subTest(p=str(p.relative_to(self.base))):self.code('ARGON_SOURCE_LINK',p)
 def test_file_checks(self):
  for _ in self.both():
   self.code('ARGON_SOURCE_PERMISSIONS',uid=TEST_UID+1)
   with patch.object(cap,'MAX_FILE_BYTES',4):self.code('ARGON_SOURCE_TOO_LARGE')
  if POSIX:
   for _ in self.both():
    os.chmod(self.file,0o640);self.code('ARGON_SOURCE_PERMISSIONS');os.chmod(self.file,0o600)
    os.link(self.file,self.base/'hard');self.code('ARGON_SOURCE_NOT_REGULAR');os.unlink(self.base/'hard')
    self.code('ARGON_SOURCE_NOT_REGULAR',self.file.parent)
 def test_posix_fifo_does_not_block(self):
  if not cap.SAFE_OPEN or not hasattr(os,'mkfifo'):self.skipTest('POSIX only')
  fifo=self.base/'d'/'pipe';os.mkfifo(fifo,0o600);self.code('ARGON_SOURCE_NOT_REGULAR',fifo)
 def test_posix_growth_while_reading_is_too_large(self):
  if not cap.SAFE_OPEN:self.skipTest('POSIX only')
  # fstat says 4 bytes but the fd yields more: the read itself stops at the limit.
  real=os.fstat
  with patch.object(cap,'MAX_FILE_BYTES',6),patch.object(cap,'fstat',side_effect=lambda fd:fake_stat(real(fd),st_size=4)):self.code('ARGON_SOURCE_TOO_LARGE')
 def test_posix_change_on_the_open_fd(self):
  if not cap.SAFE_OPEN:self.skipTest('POSIX only')
  real=os.fstat;calls=[]
  def moved(fd):calls.append(fd);s=real(fd);return fake_stat(s,st_mtime_ns=s.st_mtime_ns+(len(calls)>1))
  with patch.object(cap,'fstat',side_effect=moved):self.code('ARGON_SOURCE_CHANGED')
  real_read=cap.read_fd
  def unlink_then_read(fd):self.file.unlink();return real_read(fd)
  with patch.object(cap,'read_fd',side_effect=unlink_then_read):self.code('ARGON_SOURCE_CHANGED')
 def test_posix_other_errors_and_no_fd_leak(self):
  if not cap.SAFE_OPEN:self.skipTest('POSIX only')
  before=open_fds();real_open=cap.os.open
  def denied(name,*a,**k):
   if name=='f.json':raise PermissionError(13,'denied /secret')
   return real_open(name,*a,**k)
  with patch.object(cap.os,'open',side_effect=denied):self.code('ARGON_SOURCE_STAT_FAILED')
  def denied_dir(name,*a,**k):
   if name=='d':raise PermissionError(13,'denied')
   return real_open(name,*a,**k)
  with patch.object(cap.os,'open',side_effect=denied_dir):self.code('ARGON_SOURCE_STAT_FAILED')
  with patch.object(cap,'read_fd',side_effect=OSError(5,'io')):self.code('ARGON_SOURCE_STAT_FAILED')
  self.code('ARGON_SOURCE_PERMISSIONS',uid=TEST_UID+1);self.code('ARGON_SOURCE_MISSING',self.base/'d'/'none.json');cap.read_safe_file(self.file,TEST_UID,True)
  if can_symlink(self.base):os.symlink(self.file.parent,self.base/'pdir');self.code('ARGON_SOURCE_LINK',self.base/'pdir'/'f.json')
  assert_no_fd_leak(self,self.fds,before)
 def test_posix_no_fd_leak_without_proc_self_fd(self):
  if not cap.SAFE_OPEN:self.skipTest('POSIX only')
  def no_proc(*a,**k):raise FileNotFoundError(2,'No such file or directory','/proc/self/fd')
  with patch.object(os,'readlink',side_effect=no_proc),patch.object(sys.modules[__name__],'proc_fd_available',lambda:False):
   before=open_fds();self.assertIsNone(before)
   cap.read_safe_file(self.file,TEST_UID,True);self.code('ARGON_SOURCE_PERMISSIONS',uid=TEST_UID+1);self.code('ARGON_SOURCE_MISSING',self.base/'d'/'none.json')
   with patch.object(cap,'read_fd',side_effect=OSError(5,'io')):self.code('ARGON_SOURCE_STAT_FAILED')
   assert_no_fd_leak(self,self.fds,before)
 def test_fallback_missing_during_read_and_change(self):
  with patch.object(cap,'SAFE_OPEN',False):
   with patch.object(pathlib.Path,'read_bytes',side_effect=FileNotFoundError(2,'gone')):self.code('ARGON_SOURCE_CHANGED',missing='ARGON_SOURCE_CHANGED')
   real_read=pathlib.Path.read_bytes
   def touched(path):
    raw=real_read(path);st=os.stat(path);os.utime(path,ns=(st.st_atime_ns,st.st_mtime_ns+10**9));return raw
   with patch.object(pathlib.Path,'read_bytes',touched):self.code('ARGON_SOURCE_CHANGED')

if __name__=='__main__':unittest.main()
