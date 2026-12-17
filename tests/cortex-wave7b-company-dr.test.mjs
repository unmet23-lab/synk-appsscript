import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs, {readFileSync, existsSync, readdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const deploy = fileURLToPath(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/deploy/', import.meta.url));
const crate = join(deploy, 'company-dr-rs');
const {home, key, exe, cargoRemap, sourceHash} = createRequire(import.meta.url)(join(crate, 'install.cjs'));
const pin = JSON.parse(readFileSync(join(crate, 'pins.json'))).targets[key];
const binary = join(home, pin?.sha256 || 'uninstalled', exe);
const mode = process.env.SYNK_COMPANY_DR_NATIVE?.trim().toLowerCase() || 'auto';
const native = { skip: !(pin && existsSync(binary)) && mode === 'auto' && ('Install the pinned company DR CLI for ' + key) };
const env = {...process.env, PYTHONDONTWRITEBYTECODE:'1', PYTHONUTF8:'1'};
const python = [env.PYTHON, 'python3', 'python',
  join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe')]
  .filter(Boolean).find(name => spawnSync(name, ['-c',
    'import sqlite3, sys; assert sys.version_info >= (3,11) and hasattr(sqlite3.Connection, "serialize")'],
  {windowsHide:true, env, stdio:'ignore'}).status === 0);

function run(source) {
  assert.ok(pin && existsSync(binary), 'Install the pinned company DR CLI for ' + key);
  return JSON.parse(runPython(source));
}

function runPython(source) {
  assert.ok(python, 'Python 3.11+ with sqlite3.serialize is required');
  const result = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', setup + source, deploy, binary],
    {env, encoding:'utf8', timeout:240_000, windowsHide:true, stdio:['ignore','pipe','pipe']});
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout;
}

const setup = String.raw`
import base64, contextlib, gzip, hashlib, importlib.util, io, json, os, pathlib, sqlite3, struct
import subprocess, sys, tarfile, tempfile
from unittest.mock import patch
P = pathlib.Path
deploy, exe = map(P, sys.argv[1:])
def load(path):
    spec = importlib.util.spec_from_file_location('fixture', deploy / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
def mode(value):
    os.environ['SYNK_COMPANY_DR_NATIVE'] = value
def cli(*args, code=0):
    child = subprocess.run([exe, *args], capture_output=True, timeout=90)
    assert child.returncode == code and not child.stderr
    return json.loads(child.stdout)
`;

test('독립 패키지와 설치 파일의 SHA-256 핀이 일치한다', native, () => {
  assert.ok(pin && existsSync(binary), key);
  const hash = createHash('sha256');
  const sources = readdirSync(join(crate,'src'), {recursive:true})
    .filter(f => f.endsWith('.rs')).map(f => 'src/' + f.replaceAll('\\','/')).sort();
  for (const file of ['Cargo.toml','Cargo.lock',...sources]) hash.update(readFileSync(join(crate,file),'utf8').replace(/\r\n/g,'\n'));
  assert.equal(hash.digest('hex'),pin.sourceSha256);
  assert.deepEqual(JSON.parse(readFileSync(join(home,'pins.json'))).targets[key],pin);
  assert.match(readFileSync(join(crate,'Cargo.toml'),'utf8'),/^rust-version = "\d+\.\d+"/m);
  assert.equal(cargoRemap(''),'--remap-path-prefix='+join(homedir(),'.cargo')+'=/cargo');
  assert.equal(cargoRemap(crate),'--remap-path-prefix='+crate+'=/cargo');
  const bytes = readFileSync(binary);
  for (const dir of [homedir(),env.CARGO_HOME,crate].filter(Boolean)) {
    for (const path of [dir,dir.replaceAll('\\','/')]) assert.ok(!bytes.includes(path), 'build path leaked');
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256);
  assert.equal(bytes.length, pin.bytes);
  assert.doesNotMatch(readFileSync(join(crate,'Cargo.toml'),'utf8'), /\bpath\s*=|memmap2/);
  assert.doesNotMatch(readFileSync(join(crate,'Cargo.lock'),'utf8'), /memmap2/);
});

test('체크아웃 줄끝이 CRLF여도 같은 소스 핀을 계산한다', t => {
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (path, encoding) => {
    const data = read(path, encoding);
    return typeof data === 'string' ? data.replace(/\r?\n/g, '\r\n') : data;
  });
  assert.equal(sourceHash(), pin.sourceSha256);
});

test('복구 파일, 영수증과 멤버 해시, 경로, 권한, 크기 및 개수 제한이 Python과 일치한다', native, () => {
  const result = run(String.raw`
fixture = load('disaster-restore.test.py')
case = fixture.RecoveryTests()
case.setUp()
restore = fixture.RESTORE
def check(path, trusted, expected):
    outcomes = []
    for choice in ('off', 'require', 'auto'):
        mode(choice)
        try:
            result = restore.verify_archive(path, trusted)
        except restore.Rejected as error:
            result = str(error)
        outcomes.append(result)
    assert outcomes[0] == outcomes[1] == outcomes[2] == expected, str(expected)[:50]
    direct = cli('dr-archive-verify', path, '--sha256', trusted, code=2 if isinstance(expected,str) else 0)
    if isinstance(expected,str):
        assert direct == {'status':'rejected','code':expected}
    else:
        assert direct['status']=='archive-verified' and 'files' not in direct
try:
    path, sha, manifest = case.bundle()
    check(path, sha, manifest)
    check(path, '0'*64, 'ARCHIVE_SHA256_MISMATCH')
    for options, code in [
        ({'extra':[('../outside',b'x')]}, 'UNSAFE_ARCHIVE_PATH'),
        ({'extra':[('special',b'',tarfile.SYMTYPE)]}, 'LINK_OR_SPECIAL_FILE'),
        ({'mutate_manifest':lambda m:m['files'][0].update(sha256='f'*64)}, 'PAYLOAD_SHA256_MISMATCH'),
        ({'mutate_manifest':lambda m:m['files'][0].update(size=999999)}, 'PAYLOAD_SIZE_MISMATCH'),
        ({'mutate_manifest':lambda m:m['files'][0].update(mode=0o4777)}, 'INVALID_FILE_MODE'),
        ({'mutate_manifest':lambda m:m.update(haRecovery={})}, 'HA_RECOVERY_CONTRACT_INVALID')]:
        archive, digest, _ = case.bundle(**options)
        check(archive, digest, code)
    header = tarfile.TarInfo('too-large')
    header.size = (16 << 30) + 1
    huge = gzip.compress(header.tobuf(format=tarfile.GNU_FORMAT))
    path.write_bytes(huge)
    check(path,fixture.sha(huge),'ARCHIVE_LIMIT_EXCEEDED')
    many = fixture.tar_bytes((('entry/%05d'%i,b'') for i in range(25001)))
    path.write_bytes(many)
    check(path,fixture.sha(many),'ARCHIVE_LIMIT_EXCEEDED')
    print('true')
finally:
    case.doCleanups()
`);
  assert.equal(result, true);
});

test('병렬 미디어 해시가 단일 패스 Python 결과와 같고 일반 파일만 허용한다', native, () => {
  const rows = run(String.raw`
m = load('backup-media.py')
with tempfile.TemporaryDirectory(suffix='-w7b') as folder:
    root = P(folder)
    paths = [root / ('미디어-%d.mp4'%i) for i in range(4)]
    for i, path in enumerate(paths):
        path.write_bytes(bytes([i]) * [0, (1<<20)-1, 1<<20, (3<<20)+5][i])
    expected = []
    for p in paths:
        data = p.read_bytes()
        expected.append([len(data),hashlib.sha256(data).hexdigest(),base64.b64encode(hashlib.md5(data).digest()).decode()])
    outputs = []
    for choice in ('off','require'):
        mode(choice)
        items = [{'diskName':p.name} for p in paths]
        with contextlib.ExitStack() as stack:
            directory = m.open_directory(folder)
            stack.callback(m.close_directory,directory)
            fds=[]
            for p in paths:
                fd=m.open_file(directory,p.name)
                stack.callback(os.close,fd)
                fds.append(fd)
            rows=m.media_hash_batch(directory,items,fds,m.Budget(),m.company_dr())
            outputs.append([[n,sha,base64.b64encode(md5).decode()] for sha,md5,n in rows])
            assert [m.digests(fd,m.Budget()) for fd in fds] == rows
    assert outputs[0]==outputs[1]==expected
    link=root/'link.mp4'
    link.symlink_to(paths[1])
    for invalid in (link,root):
        assert cli('media-hash-batch',paths[0],invalid,code=2)['code']=='MEDIA_FILE_INVALID'
    print(json.dumps([row[0] for row in expected]))
`);
  assert.deepEqual(rows, [0,(1<<20)-1,1<<20,(3<<20)+5]);
});

// These launcher checks also run on workers without the pinned Rust binary.
const mediaRoots = String.raw`
import errno, types, unittest
m = load('backup-media.py')
mode('auto')
check = unittest.TestCase()
P = type(deploy)
if os.name == 'posix':
    os.umask(0o077)
with tempfile.TemporaryDirectory() as tmp:
    root = P(tmp).resolve()
    explicit = root / 'override'
    system = root / 'opt/synk/company-dr'
    checkout = root / 'deploy/company-dr-rs'
    for folder in (explicit, system, checkout):
        folder.mkdir(parents=True)
        (folder / 'bridge.py').write_text(f'def resolve(mode, error): return {folder.name!r}')
    m.__file__ = str(checkout.parent / 'backup-media.py')
    uid = root.stat().st_uid or 1000
    m.os = types.SimpleNamespace(name='posix', environ=os.environ, path=os.path, lstat=os.lstat, geteuid=lambda:uid)
    def select(path):
        return system if str(path) == '/opt/synk/company-dr' else P(path)
    # Windows reports group/other write bits even on private temporary files.
    lstat = P.lstat
    def private_info(path):
        info = lstat(path)
        if os.name != 'nt':
            return info
        # The stat tuple omits the Windows attributes used to reject reparse points.
        return os.stat_result((info.st_mode & ~0o022, *info[1:]),
                              {'st_file_attributes': info.st_file_attributes})
    with patch.object(sys, 'platform', 'linux'), patch.object(pathlib, 'Path', side_effect=select) as paths, \
         patch.object(P, 'lstat', private_info), \
         patch.dict(os.environ, SYNK_COMPANY_DR_HOME=str(explicit), SYNK_DR_TELEMETRY_DIR=str(root / 'usage')):
        paths.home.return_value = root
`;

test('미디어 백업은 설치 경로와 브리지, 핀의 조회 오류를 미설치로 처리하지 않는다', () => {
  runPython(mediaRoots + String.raw`
        for choice in ('auto', 'require'):
            mode(choice)
            for target in (explicit, explicit / 'bridge.py', explicit / 'pins.json'):
                for code in (errno.EACCES, errno.ELOOP, errno.EIO):
                    def probe(path):
                        if path == target:
                            raise OSError(code, 'lookup failed')
                        return os.lstat(path)
                    with patch.object(m.os, 'lstat', probe), check.assertRaisesRegex(m.Failure, '^COMPANY_DR_PIN_MISMATCH$'):
                        m.company_dr()
`);
});

test('미디어 백업은 지정 경로와 Linux 시스템 설치본을 먼저 찾고 명시한 체크아웃도 엄격히 검사한다', () => {
  runPython(mediaRoots + String.raw`
        assert m.company_dr() == explicit.name
        del os.environ['SYNK_COMPANY_DR_HOME']
        assert m.company_dr() == system.name
        (checkout / 'pins.json').mkdir()
        os.environ['SYNK_COMPANY_DR_HOME'] = str(checkout)
        with check.assertRaisesRegex(m.Failure, '^COMPANY_DR_PIN_MISMATCH$'):
            m.company_dr()
`);
});

test('미디어 백업은 일반 사용자의 홈을 알 수 없어도 시스템 설치본과 Python 폴백을 사용한다', () => {
  runPython(mediaRoots + String.raw`
        del os.environ['SYNK_COMPANY_DR_HOME']
        os.environ.pop('HOME', None)
        paths.home.side_effect = RuntimeError('no home')
        assert m.company_dr() == system.name
        # The shipped bridge enumerates the installation paths again during resolve.
        (system / 'bridge.py').write_bytes((deploy / 'company-dr-rs/bridge.py').read_bytes())
        with patch.object(os, 'geteuid', return_value=uid, create=True), patch('platform.machine', return_value='x86_64'):
            assert m.company_dr() is None
            mode('require')
            with check.assertRaisesRegex(m.Failure, '^COMPANY_DR_NATIVE_REQUIRED$'):
                m.company_dr()
            data = b'fixture'
            digest = hashlib.sha256(data).hexdigest()
            target = system / digest / exe.name
            target.parent.mkdir()
            target.write_bytes(data)
            target.chmod(0o700)
            pin = dict(sha256=digest, bytes=len(data))
            (system / 'pins.json').write_text(json.dumps(dict(version=1, targets={'linux-x64':pin})))
            assert m.company_dr().path == target
            target.write_bytes(b'tamper!')
            with check.assertRaisesRegex(m.Failure, '^COMPANY_DR_PIN_MISMATCH$'):
                m.company_dr()
            (system / 'pins.json').unlink()
            mode('auto')
        (system / 'bridge.py').unlink()
        assert m.company_dr() == checkout.name
        (checkout / 'bridge.py').unlink()
        assert m.company_dr() is None
`);
});

test('미디어 백업은 브리지 로드와 실행 오류를 핀 오류로 바꾸고 기존 실패 코드는 보존한다', () => {
  runPython(mediaRoots + String.raw`
        for source in ('raise PermissionError()', 'def resolve(', 'pass', 'def resolve(mode, error): raise OSError()'):
            (explicit / 'bridge.py').write_text(source)
            with check.assertRaisesRegex(m.Failure, '^COMPANY_DR_PIN_MISMATCH$'):
                m.company_dr()
        (explicit / 'bridge.py').write_text("def resolve(mode, error): raise error('COMPANY_DR_NATIVE_REQUIRED')")
        with check.assertRaisesRegex(m.Failure, '^COMPANY_DR_NATIVE_REQUIRED$'):
            m.company_dr()
`);
});

test('미디어 해시 묶음은 폴백 결정을 재사용하고 단독 해시는 실행기를 한 번만 선택한다', () => {
  runPython(String.raw`
m = load('backup-media.py')
with tempfile.TemporaryFile() as a, tempfile.TemporaryFile() as b, patch.object(m, 'company_dr', return_value=None) as resolve:
    fds, expected = [], []
    for file, data in ((a, b'one'), (b, b'two')):
        file.write(data)
        file.flush()
        fds.append(file.fileno())
        expected.append((hashlib.sha256(data).hexdigest(), hashlib.md5(data).digest(), len(data)))
    assert m.media_hash_batch(None, [{}, {}], fds, m.Budget(), None) == expected
    resolve.assert_not_called()
    assert m.digests(fds[0], m.Budget()) == expected[0]
    resolve.assert_called_once_with()
`);
});

test('미설치 auto는 Python으로 돌아가고 require와 변조된 핀은 실패한다', native, () => {
  assert.equal(run(String.raw`
m = load('backup-media.py')
bridge = load('company-dr-rs/bridge.py')
# The fixture represents a trusted checkout, even when the worker inherits umask 0002.
if os.name=='posix': os.umask(0o077)
with tempfile.TemporaryDirectory(suffix='-w7b') as folder, patch.object(bridge,'roots',lambda:[P(folder)]), \
     patch.object(bridge,'HERE',P(folder)):
    assert bridge.resolve('auto', m.Failure) is None
    try:
        bridge.resolve('require',m.Failure)
        assert False
    except m.Failure as e:
        assert str(e)=='COMPANY_DR_NATIVE_REQUIRED'
    (P(folder)/'pins.json').write_bytes((deploy/'company-dr-rs/pins.json').read_bytes())
    for choice in ('require','auto'):
        try:
            bridge.resolve(choice,m.Failure)
            assert False
        except m.Failure as e:
            assert str(e)=='COMPANY_DR_PIN_MISMATCH'
    fake = P(folder)/exe.parent.name/exe.name
    fake.parent.mkdir()
    data = exe.read_bytes()
    fake.write_bytes(bytes([data[0]^1]) + data[1:])
    fake.chmod(0o755)
    for choice in ('require','auto'):
        try:
            bridge.resolve(choice, m.Failure).run(['media-hash-batch',str(fake)])
            assert False
        except m.Failure as e:
            assert str(e)=='COMPANY_DR_PIN_MISMATCH'
print('true')
`), true);
});

test('150MiB 초과 DB와 WAL을 실제 프로세스로 감사해 모든 잔여 수치와 피크 RSS를 검증한다', native, t => {
  const stats = run(String.raw`
node = load('free-space/free-space-node.py')
# Windows retains PeakWorkingSetSize on the child handle after exit. On Linux
# wait4 reports the child's high water mark. Do this before the Python fallback.
def peak(proc):
    if sys.platform=='win32':
        import ctypes as c
        from ctypes import wintypes as w
        class Counters(c.Structure):
            _fields_ = [('cb',w.DWORD),('faults',w.DWORD),('peak',c.c_size_t),('rest',c.c_size_t*7)]
        info=Counters()
        info.cb=c.sizeof(info)
        assert c.windll.psapi.GetProcessMemoryInfo(w.HANDLE(int(proc._handle)),c.byref(info),info.cb)
        return info.peak
    import resource
    return resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss * (1 if sys.platform=='darwin' else 1024)
secret='SyntheticPrivateDraft'
payload='SYNTHETICpayloadSYNTHETICabc'
def body(i):
    return json.dumps({'payload':payload+str(i),'replyDraft':secret+str(i)+'"\\'+'가'*45},separators=(',',':'),ensure_ascii=False)
with tempfile.TemporaryDirectory(suffix='-w7b') as folder:
    db=str(P(folder)/'company.sqlite')
    con=sqlite3.connect(db)
    con.executescript("""
        PRAGMA page_size=4096;
        PRAGMA secure_delete=OFF;
        PRAGMA synchronous=OFF;
        CREATE TABLE documents(kind TEXT,id INTEGER PRIMARY KEY,body TEXT);
        CREATE TABLE bulk(data BLOB);
    """)
    con.executemany("INSERT INTO documents VALUES ('websiteInquiries',?,?)",((i,body(i)) for i in range(2300)))
    con.executemany('INSERT INTO bulk VALUES(zeroblob(?))',((1<<20,) for _ in range(157)))
    con.execute('DELETE FROM bulk WHERE rowid%3=0')
    con.execute('DELETE FROM documents WHERE id%5=2')
    con.commit()
    assert con.execute('PRAGMA journal_mode=WAL').fetchone()[0]=='wal'
    con.execute('PRAGMA wal_autocheckpoint=0')
    for i in (100,101,100,103):
        con.execute('UPDATE documents SET body=? WHERE id=?',(body(i+5000),i))
        con.commit()
    con.execute("INSERT INTO documents VALUES ('socialInbox',9999,?)",
                (json.dumps({'replyDraft':secret+'가'*5000},ensure_ascii=False,separators=(',',':')),))
    con.commit()
    length=os.stat(db).st_size
    assert 150<<20 < length < 200<<20
    observed=[]
    close=node.NativeScan.close
    def measure(self):
        observed.append(peak(self.proc))
        close(self)
    mode('require')
    with patch.object(node.NativeScan,'close',measure), patch.object(node,'mem_available',lambda:1024):
        fast=node.scan(db,local=True)
    assert len(observed)==1 and 0<observed[0]<32000000, observed
    raw=cli('sqlite-free-space-scan',db)
    def numeric(value):
        return all(numeric(x) for x in value.values()) if isinstance(value,dict) else type(value) is int and value>=0
    assert numeric(raw)
    assert raw['freeTrunks']>1 and raw['freeLeaves']>0 and raw['freeblockBytes']>0
    assert raw['freeTrunks']+raw['freeLeaves']==raw['freePages']
    assert raw['unusedBytes']+raw['freeblockBytes']==raw['inPage']['bytes']
    assert raw['validFrames']==raw['committedFrames']==raw['walFile']['regions']>0
    assert raw['validPayloadFrames']>0 and raw['validDraftFrames']>0
    assert raw['dbFile']['payloadRegions'] and raw['dbFile']['draftRegions']
    mode('off')
    slow=node.scan(db,local=True)
    for report in (fast,slow):
        report.pop('seconds')
        assert not report['residue']['changedDuringScan']
        assert report['residue']['logical']['draftLive']>0
        assert report['residue']['dbFile']['draftResidue']>0
    assert fast==slow, {k:(v,slow['residue'].get(k)) for k,v in fast['residue'].items() if v!=slow['residue'].get(k)}
    encoded=json.dumps([fast,slow,raw])
    for value in (secret,payload,hashlib.sha256(secret.encode()).hexdigest()):
        assert value not in encoded
    # Damage only a separate synthetic sidecar, never the open SQLite files.
    wal=bytearray(P(db+'-wal').read_bytes())
    torn=P(folder)/'fixture.wal'
    wal[32+16]^=1
    torn.write_bytes(wal + b'abc"replyDraft":"partial')
    broken=cli('sqlite-free-space-scan',db,'--wal',torn)
    assert broken['validFrames']==0 and broken['walTorn']['markedRegions']==1
    assert broken['walFile']['regions']==raw['walFile']['regions']
    con.close()
    print(json.dumps({'bytes':length,'peak':observed[0],'pages':raw['pages'],'free':raw['freePages'],'frames':raw['validFrames']}))
`);
  assert.ok(stats.peak > 0 && stats.peak < 32_000_000);
  assert.ok(stats.bytes > 150 * 2 ** 20);
  t.diagnostic(JSON.stringify(stats));
});

test('HA 의존 파일과 릴리스가 맞고 긴 PAX 경로와 마지막 매니페스트가 있는 복구 묶음을 검증한다', native, () => {
  assert.equal(run(String.raw`
fixture=load('disaster-restore.test.py')
case=fixture.RecoveryTests()
case.setUp()
dr=fixture.RESTORE
try:
    path,_,manifest=case.bundle()
    with tarfile.open(path,'r:gz') as archive:
        files={m.name:archive.extractfile(m).read() for m in archive if m.name!=dr.MANIFEST}
    def put(name,data):
        files['host'+name]=data
        return {'path':name,'sha256':fixture.sha(data)}
    runtime={name:put(name,b'synthetic')['sha256'] for name in dr.HA_RUNTIME}
    put(dr.HA_UNIT,b'ExecStart=/opt/synk/ha/node-host.py')
    guards=[put('/opt/synk/ha/guards/0123456789abcdef/'+n,b'# offline') for n in dr.HA_GUARD_NAMES]
    env=[put('/etc/synk/company.env',b'synthetic'),put('/etc/synk/spaceship.env',b'synthetic')]
    release=manifest['releaseManifestSha256']
    node=dict(schema='synk-ha-node/v1',nodeId='n1',nodeName='primary',zone='z',planPath=dr.HA_PRIVATE[1],
        helperPath=dr.HA_RUNTIME[3],releaseRoot=manifest['releaseRoot'],companyVolume=manifest['companyVolume'],
        releaseSha256=release,mount='/srv/synk',diskId='d',diskName='data',filesystemUuid='u',
        originalKeySha256='a'*64,guardFiles=guards,envFiles=env)
    plan=dict(schema='synk-ha-plan/v1',nodes={'primary':dict(instanceId='n1',name='primary',zone='z')},
        release={'manifestSha256':release},data=dict(diskId='d',name='data'))
    marker=dict(diskId='d',filesystemUuid='u')
    put('/extra/'+'보관'*60,b'PAX')
    manifest['captureSchema']=dr.CAPTURE_SCHEMA
    manifest['haRecovery']=dict(schema='synk-ha-recovery/v1',automaticActivationAllowed=False,
        cloudAuthorityRestored=False,runtimeSha256=runtime,releaseSha256=release,nodeId='n1',
        originalKeySha256='a'*64,requiredFiles=sorted([*runtime,*dr.HA_PRIVATE,dr.HA_UNIT,*[i['path'] for i in guards+env]]))
    def check(expected=None):
        for name,data in zip(dr.HA_PRIVATE,[node,plan,marker]):
            put(name,fixture.json_bytes(data))
        manifest['files']=[dict(path=k,sha256=fixture.sha(v),size=len(v),uid=0,gid=0,mode=0o600) for k,v in files.items()]
        with tarfile.open(path,'w:gz',format=tarfile.PAX_FORMAT) as tar:
            for name,data in [*reversed(files.items()),(dr.MANIFEST,fixture.json_bytes(manifest))]:
                member=tarfile.TarInfo(name)
                member.size=len(data)
                tar.addfile(member,io.BytesIO(data))
        for choice in ('require','off'):
            mode(choice)
            try:
                assert dr.verify_archive(path,dr.file_sha(path))==manifest
                assert not expected
            except dr.Rejected as e:
                assert str(e)==expected, (str(e),expected)
    check()
    primary=plan['nodes']['primary']
    missing=object()
    for standby in (missing,None,[],42,'invalid'):
        with patch.dict(plan['nodes']):
            if standby is not missing:
                plan['nodes']['standby']=standby
            check()
            with patch.dict(primary,instanceId='wrong'):
                check('HA_NODE_IDENTITY')
            with patch.dict(primary,name='other'):
                check('HA_NODE_IDENTITY')
    for bad in (None,[],42,'invalid'):
        with patch.dict(plan,nodes=bad):
            check('HA_NODE_IDENTITY')
        with patch.dict(plan,data=bad):
            check('HA_DISK_IDENTITY')
        with patch.dict(plan,release=bad):
            check('HA_RELEASE_CONTRACT')
    for fields in ([(node,'diskId'),(plan['data'],'diskId'),(marker,'diskId')],
                   [(node,'diskName'),(plan['data'],'name')],
                   [(node,'filesystemUuid'),(marker,'filesystemUuid')]):
        for bad in (missing,None,'',42,False):
            with contextlib.ExitStack() as stack:
                for obj,field in fields:
                    stack.enter_context(patch.dict(obj))
                    if bad is missing:
                        obj.pop(field)
                    else:
                        obj[field]=bad
                check('HA_DISK_IDENTITY')
        for obj,field in fields:
            with patch.dict(obj,{field:'other'}):
                check('HA_DISK_IDENTITY')
    for field in ('releaseRoot','companyVolume'):
        for bad in (None,'',42,False):
            with patch.dict(node,{field:bad}),patch.dict(manifest,{field:bad}):
                check('HA_RELEASE_CONTRACT')
    for bad in (None,'','A'*64,'f'*63,'g'*64,42):
        with patch.dict(node,releaseSha256=bad),patch.dict(manifest,releaseManifestSha256=bad), \
             patch.dict(plan['release'],manifestSha256=bad),patch.dict(manifest['haRecovery'],releaseSha256=bad):
            check('HA_RELEASE_CONTRACT')
    plan['nodes']['standby']={'instanceId':'n2','name':'standby','zone':'z'}
    for left,right in [('nodeId','instanceId'),('nodeName','name'),('zone','zone')]:
        fields=[(node,left),(primary,right)]
        if left=='nodeId':
            fields.append((manifest['haRecovery'],'nodeId'))
        for bad in (missing,None,'',42,False):
            with contextlib.ExitStack() as stack:
                for obj,field in fields:
                    stack.enter_context(patch.dict(obj))
                    if bad is missing:
                        obj.pop(field)
                    else:
                        obj[field]=bad
                check('HA_NODE_IDENTITY')
    for obj,field in [(primary,'instanceId'),(primary,'zone'),(primary,'name'),(manifest['haRecovery'],'nodeId')]:
        with patch.dict(obj):
            obj.pop(field)
            check('HA_CAPTURE_IDENTITY' if obj is manifest['haRecovery'] else 'HA_NODE_IDENTITY')
    with patch.dict(plan['nodes']['standby'],instanceId='n1'):
        check('HA_NODE_IDENTITY')
    put(dr.HA_UNIT,b'ExecStart=/opt/synk/ha/missing.py')
    check('HA_ENTRYPOINT_REFERENCE_MISSING')
    print('true')
finally:
    case.doCleanups()
`), true);
});

test('512바이트와 64KiB 페이지에서 4MiB 경계를 넘는 WAL의 커밋과 표식 수가 일치한다', native, () => {
  assert.equal(run(String.raw`
node=load('free-space/free-space-node.py')
with tempfile.TemporaryDirectory(suffix='-w7b') as folder:
    for page in (512,65536):
        db=str(P(folder)/str(page))
        with contextlib.closing(sqlite3.connect(db)) as con:
            con.execute('PRAGMA page_size='+str(page))
            con.execute('PRAGMA secure_delete=OFF')
            con.execute('CREATE TABLE documents(kind TEXT,id INTEGER PRIMARY KEY,body TEXT)')
            con.execute('CREATE TABLE bulk(data BLOB)')
            con.execute('PRAGMA journal_mode=WAL')
            con.execute('PRAGMA wal_autocheckpoint=0')
            con.execute("INSERT INTO documents VALUES('websiteInquiries',1,?)",
                (json.dumps(dict(replyDraft='x'*4200,payload='A'*30),separators=(',',':')),))
            con.execute('INSERT INTO bulk VALUES(zeroblob(4400000))')
            con.commit()
            con.execute("UPDATE documents SET body=? WHERE id=1",('{"payload":"BBBBBBBBBBBBBBBBBBBBBBBBBB","replyDraft":"edited"}',))
            con.commit()
            assert os.stat(db+'-wal').st_size>4<<20
            reports=[]
            for choice in ('require','off'):
                mode(choice)
                reports.append(node.scan(db,local=True)['residue'])
            assert reports[0]==reports[1] and reports[0]['pageSize']==page
            assert reports[0]['walFile']['draftResidue']>0 and reports[0]['logical']['draftLive']==1, (page,reports[0]['walFile'],reports[0]['logical'])
print('true')
`), true);
});

test('모드와 VACUUM 삽입 위치가 사라지거나 중복되면 원격 실행 전에 중단한다', () => {
  const {prepareScript} = createRequire(import.meta.url)(join(deploy,'free-space/scan.cjs'));
  const source = readFileSync(join(deploy,'free-space/free-space-node.py'),'utf8');
  const slot = '\nVACUUM_JS = None';
  for (const bad of [source.replace(slot,''), source + slot, source.replace(slot,slot+'x')]) {
    assert.throws(() => prepareScript(bad,'require'),/DR_MODE_SLOT_MISSING/);
    assert.throws(() => prepareScript(bad,undefined,'code'),/VACUUM_SLOT_MISSING/);
  }
  const payload = 'js\n$&';
  const result = prepareScript(source,'off',payload);
  assert.ok(result.includes("os.environ['SYNK_COMPANY_DR_NATIVE'] = \"off\"\nVACUUM_JS = "+JSON.stringify(payload)));
  assert.ok(!result.includes(slot));
});

test('저장소 핀 우선순위와 미등록 플랫폼의 호스트 핀, 세 진입점의 설치 경로가 일치한다', native, () => {
  assert.equal(run(String.raw`
bridge=load('company-dr-rs/bridge.py')
mode('require')
# Keep both the synthetic host and checkout private to this Python child.
if os.name=='posix': os.umask(0o077)
with tempfile.TemporaryDirectory(suffix='-w7br2') as tmp:
    root=P(tmp)
    host=root/'company-dr'
    source=root/'deploy/company-dr-rs'
    source.mkdir(parents=True)
    host.mkdir()
    installed=host/exe.parent.name/exe.name
    installed.parent.mkdir()
    import shutil
    shutil.copy2(exe,installed)
    original=deploy/'company-dr-rs'
    for folder in (source,host):
        shutil.copy2(original/'bridge.py',folder/'bridge.py')
    pins=json.loads((original/'pins.json').read_bytes())
    (host/'pins.json').write_text(json.dumps(pins))
    (source/'pins.json').write_text(json.dumps(dict(version=1,targets={})))
    with patch.dict(os.environ,SYNK_COMPANY_DR_HOME=str(host)):
        for script in ('backup-media.py','disaster-restore.py','free-space/free-space-node.py'):
            module=load(script)
            for location in (str(root/'deploy'/script),'<stdin>',str(host/P(script).name)):
                with patch.object(module,'__file__',location):
                    native=module.company_dr()
                    assert native.path==installed
                    assert native.run(['media-hash-batch',str(installed)])[0]['sha256']==exe.parent.name
        with patch.object(bridge,'HERE',source),patch.object(bridge,'roots',lambda:[host,source]):
            for digest in ('f'*64,'bad'):
                (source/'pins.json').write_text(json.dumps(pins).replace(exe.parent.name,digest))
                for choice in ('auto','require'):
                    try:
                        bridge.resolve(choice,RuntimeError)
                        assert False
                    except RuntimeError as e:
                        assert str(e)=='COMPANY_DR_PIN_MISMATCH'
print('true')
`),true);
});

test('Linux 공유 체크아웃을 건너뛰고 신뢰한 설치본의 핀 오류만 즉시 거부한다', native, () => {
  assert.equal(run(String.raw`
import runpy, stat, types
bridge=load('company-dr-rs/bridge.py')
scripts=[(path,load(path)) for path in ('backup-media.py','disaster-restore.py','free-space/free-space-node.py')]
def outcome(fn,choice):
    mode(choice)
    try:
        result=fn()
        return result.path if result else None
    except (RuntimeError,scripts[0][1].Failure,scripts[1][1].Rejected) as error:
        return str(error)

with tempfile.TemporaryDirectory(suffix='-w7br3') as tmp:
    root=P(tmp).resolve()
    source=root/'deploy/company-dr-rs'
    source.mkdir(parents=True)
    host=root/'opt/synk/company-dr'
    host.mkdir(parents=True)
    binary=host/exe.parent.name/'synk-company-dr'
    binary.parent.mkdir()
    blob=exe.read_bytes()
    binary.write_bytes(blob)
    binary.chmod(0o755)
    pin=dict(sha256=exe.parent.name,bytes=len(blob))
    pins=json.dumps(dict(version=1,targets={'linux-x64':pin}))
    (host/'pins.json').write_text(pins)
    (source/'pins.json').write_text('untrusted')
    for folder in (source,host):
        (folder/'bridge.py').write_text('raise AssertionError')
    # Simulate Linux ownership, umask and /opt paths without touching the host.
    changes={}
    def info(actual,path):
        default=0o755 if stat.S_ISDIR(actual.st_mode) or path==binary else 0o644
        uid,permissions=changes.get(path,(0,default))
        return types.SimpleNamespace(st_mode=stat.S_IFMT(actual.st_mode)|permissions,st_uid=uid,
                    st_size=actual.st_size,st_dev=actual.st_dev,st_ino=actual.st_ino)
    lstat=P.lstat
    fstat=os.fstat
    posix=types.SimpleNamespace(name='posix',path=os.path,lstat=os.lstat,environ=os.environ,geteuid=lambda:0)
    def select(path):
        return host if str(path)=='/opt/synk/company-dr' else P(path)
    def dispatch(path):
        assert P(path)==host/'bridge.py', path
        def resolve(choice,error):
            with patch.object(bridge,'HERE',host):
                return bridge.resolve(choice,error)
        return {'resolve':resolve}
    def check(choice,expected):
        assert outcome(lambda:bridge.resolve(choice,RuntimeError),choice)==expected
        for script,module in scripts:
            with patch.object(module,'__file__',str(root/'deploy'/script)),patch.object(module,'os',posix), \
                 patch.object(pathlib,'Path',select),patch.object(runpy,'run_path',dispatch):
                actual=outcome(module.company_dr,choice)
                assert actual==expected,(script,actual,expected)
    with patch.object(bridge,'HERE',source),patch.object(bridge,'SYSTEM',host),patch.object(bridge,'WINDOWS',False), \
         patch.object(sys,'platform','linux'),patch.object(bridge.platform,'machine',lambda:'x86_64'), \
         patch.object(os,'geteuid',lambda:0,create=True),patch.dict(os.environ,SYNK_COMPANY_DR_HOME='',LOCALAPPDATA=''), \
         patch.object(P,'lstat',lambda path:info(lstat(path),path)),patch.object(os,'fstat',lambda fd:info(fstat(fd),binary)):
        for path,uid,bits in [(source.parent,0,0o775),(source,0,0o775),(source,501,0o755),
                              (source/'bridge.py',0,0o664),(source/'pins.json',501,0o644)]:
            changes.clear()
            changes[path]=(uid,bits)
            for choice in ('auto','require'):
                check(choice,binary)
        changes.clear()
        changes[source]=(0,0o775)
        for choice in ('auto','require'):
            for path in (host,host/'pins.json',binary.parent,binary):
                changes[path]=(0,0o775)
                check(choice,'COMPANY_DR_PIN_MISMATCH')
                del changes[path]
            binary.write_bytes(bytes([blob[0]^1])+blob[1:])
            check(choice,'COMPANY_DR_PIN_MISMATCH')
            binary.unlink()
            check(choice,'COMPANY_DR_PIN_MISMATCH')
            binary.write_bytes(blob)
            binary.chmod(0o755)
        (host/'pins.json').write_text(json.dumps(dict(version=1,targets={})))
        check('auto',None)
        check('require','COMPANY_DR_NATIVE_REQUIRED')
        (host/'bridge.py').unlink()
        check('auto',None)
        check('require','COMPANY_DR_NATIVE_REQUIRED')
        (host/'pins.json').unlink()
        check('auto',None)
        check('require','COMPANY_DR_NATIVE_REQUIRED')
        changes.clear()
        (source/'pins.json').write_text(pins)
        assert bridge.resolve('require',RuntimeError).path==binary
        binary.unlink()
        for choice in ('auto','require'):
            assert outcome(lambda:bridge.resolve(choice,RuntimeError),choice)=='COMPANY_DR_PIN_MISMATCH'
        binary.write_bytes(blob)
        binary.chmod(0o755)
        (source/'pins.json').write_text(json.dumps(dict(version=1,targets={'win32-x64':pin})))
        (host/'pins.json').write_text(pins)
        assert bridge.resolve('require',RuntimeError).path==binary
print('true')
`),true);
});

test('해시 묶음의 두 번째 업로드 실패에도 첫 번째 영수증을 보존한다', native, () => {
  assert.equal(run(String.raw`
import threading
m=load('backup-media.py')
with tempfile.TemporaryDirectory(suffix='-w7br2') as folder:
    files=[]
    for i in range(4):
        blob=('media-%d'%i).encode()
        name='%d.mp4'%i
        (P(folder)/name).write_bytes(blob)
        files.append(dict(diskName=name,bytes=len(blob),sha256=hashlib.sha256(blob).hexdigest()))
    class Storage:
        def create(self,bucket,name,reader,size):
            assert threading.current_thread() is threading.main_thread()
            calls.append(name)
            if len(calls)==2:
                assert summary['uploaded']==len(summary['_objects'])==1
                raise m.Failure('SECOND_FAILED')
            data=reader.read()
            return dict(name=name,generation='7',size=size,md5Hash=base64.b64encode(hashlib.md5(data).digest()).decode())
    directory=m.open_directory(folder)
    try:
        for choice in ('require','off'):
            mode(choice)
            calls=[]
            summary=dict(_objects=[],uploaded=0,uploadedBytes=0)
            with patch.object(m,'media_hash_batch',wraps=m.media_hash_batch) as batches:
                try:
                    m.send_bodies(Storage(),'bucket','prefix',dict(name='backup',files=files,cloud={}),directory,None,m.Budget(),summary)
                    assert False
                except m.Failure as e:
                    assert str(e)=='SECOND_FAILED'
                assert len(batches.call_args_list[0].args[1])==(4 if choice=='require' else 1)
            assert len(calls)==2 and summary['uploadedBytes']==files[0]['bytes']
            assert summary['_objects'][0]['object']==calls[0] and summary['_objects'][0]['generation']=='7'
    finally:
        m.close_directory(directory)
print('true')
`),true);
});

test('산 값과 종료 바이트 전송 중 파이프가 닫혀도 자식의 거부 코드와 종료 상태를 읽는다', native, () => {
  assert.equal(run(String.raw`
import errno
from unittest.mock import Mock
node=load('free-space/free-space-node.py')
bridge=load('company-dr-rs/bridge.py')
for failure in (BrokenPipeError(),OSError(errno.EINVAL,'pipe'),OSError(errno.EPIPE,'pipe')):
    for stage in range(4):
        proc=Mock(returncode=2)
        proc.stdin.closed=False
        proc.stdin.write.side_effect=[None]*stage+[failure]
        if stage==3:
            proc.stdin.flush.side_effect=failure
        proc.communicate.return_value=(b'{"code":"RAW_READ_FAILED"}',None)
        native=bridge.Native(exe,{},RuntimeError)
        native.start=lambda *a,**k:proc
        request=node.NativeScan(native,'unused')
        try:
            node.stream_live(([b'A'*24],[]),request)
            request.read()
            assert False
        except RuntimeError as e:
            assert node.failure_code(e)=='RAW_READ_FAILED'
            assert proc.returncode==2 and proc.stdin is None
            proc.communicate.assert_called_once()
        finally:
            request.close()
print('true')
`),true);
});

test('1GiB를 WAL로 넘어갈 때 잠금 페이지만 0으로 세고 다른 누락 페이지는 거부한다', native, () => {
  assert.equal(run(String.raw`
node=load('free-space/free-space-node.py')
page=4096
locked=(1<<30)//page+1
with tempfile.TemporaryDirectory(suffix='-w7br2') as tmp:
    db=P(tmp)/'lock.sqlite'
    with contextlib.closing(sqlite3.connect(db)) as con:
        con.execute('pragma page_size=4096')
        con.execute('create table documents(kind,body)')
    # Leave the middle sparse. SQLite itself allocates the next table in WAL.
    with db.open('r+b') as file:
        file.seek(28)
        file.write(struct.pack('>I',locked-1))
        file.truncate(1<<30)
    with contextlib.closing(sqlite3.connect(db)) as con:
        assert con.execute('pragma journal_mode=WAL').fetchone()[0]=='wal'
        con.execute('pragma wal_autocheckpoint=0')
        con.execute('BEGIN')
        con.execute('create table more(x)')
        con.execute('insert into more values (?)',('{"replyDraft":"post-lock-marker"}',))
        con.commit()
        pages=con.execute('pragma page_count').fetchone()[0]
        wal=P(str(db)+'-wal').read_bytes()
        frames=node.wal_regions(wal)
        assert pages==locked+1 and [n for a,b,n in frames]==[1,pages]
        assert db.stat().st_size==1<<30
        report=cli('sqlite-free-space-scan',db)
        logical=report['logical']
        assert report['pages']==logical['regions']==pages
        assert report['dbFile']['regions']==locked-1 and logical['bytes']==pages*page
        with db.open('rb') as file:
            file.seek(page)
            second=file.read(page)
        expected=second+b''.join(wal[a:b] for a,b,n in frames)
        assert logical['nonzeroBytes']==len(expected)-expected.count(0)
        assert logical['draftResidue']==1 and report['dbFile']['draftResidue']==0
        # A single committed frame also exercises the early length guard.
        def one_frame(number):
            a,b,_=frames[-1]
            header=struct.pack('>II',number,number)
            x,y=struct.unpack_from('>II',wal,24)
            for u,v in struct.iter_unpack('<II' if wal[3]==0x82 else '>II',header+wal[a:b]):
                x=(x+u+y)&0xffffffff
                y=(y+v+x)&0xffffffff
            side=P(tmp)/'single.wal'
            side.write_bytes(wal[:32]+header+wal[16:24]+struct.pack('>II',x,y)+wal[a:b])
            return side
        single=cli('sqlite-free-space-scan',db,'--wal',one_frame(pages))
        assert single['committedFrames']==1 and single['logical']['draftResidue']==1
        assert cli('sqlite-free-space-scan',db,'--wal',one_frame(pages+1),code=2)['code']=='RAW_READ_FAILED'
print('true')
`),true);
});

test('FULL과 INCREMENTAL의 포인터맵, 넘침 페이지, 64KiB 빈 페이지를 Python과 대조한다', native, () => {
  assert.equal(run(String.raw`
node=load('free-space/free-space-node.py')
with tempfile.TemporaryDirectory(suffix='-w7br2') as tmp:
    for vacuum in ('FULL','INCREMENTAL'):
        for page in (512,4096,65536):
            db=str(P(tmp)/(vacuum+str(page)))
            with contextlib.closing(sqlite3.connect(db)) as con:
                con.execute('pragma page_size='+str(page))
                con.execute('pragma auto_vacuum='+vacuum)
                con.execute('pragma secure_delete=OFF')
                con.execute('create table documents(kind,body)')
                con.execute('create table empty(x)')
                con.execute('pragma journal_mode=WAL')
                con.execute('pragma wal_autocheckpoint=0')
                for i in range(12):
                    body=json.dumps(dict(replyDraft=str(i)+'z'*12000,payload='A'*30),separators=(',',':'))
                    con.execute("insert into documents values('websiteInquiries',?)",(body,))
                con.commit()
                con.execute('delete from documents where rowid%3=0')
                con.commit()
                results=[]
                for choice in ('off','require'):
                    mode(choice)
                    results.append(node.scan(db,local=True)['residue'])
                assert results[0]==results[1] and results[0]['pageSize']==page
                # secure_delete=OFF can leave copies in gaps after rebalancing.
                assert con.execute('select count(*) from documents').fetchone()[0]==8
                assert results[0]['logical']['draftLive']>=8
                if page==65536:
                    assert results[0]['inPage']['bytes']>=page-8
    # Explicitly mimic a B-tree tag in a pointer map and an overflow page.
    page=512
    data=bytearray(page*4)
    data[:16]=b'SQLite format 3\0'
    struct.pack_into('>H',data,16,page)
    struct.pack_into('>I',data,52,4)
    data[page]=3
    data[page+5]=5
    for n in (3,4):
        struct.pack_into('>BHHHB',data,(n-1)*page,13,0,0,0 if n==4 else page,9)
    path=P(tmp)/'headers'
    path.write_bytes(data)
    report=cli('sqlite-free-space-scan',path)
    assert report['inPage']['bytes']==report['fragmentBytes']==0
    assert node.free_and_inpage(data,page)[2:]==([],0)
    # A freelist entry takes priority even with a stale pointer map.
    for trunk,leaf,kind in [(4,2,3),(4,3,4),(3,4,3),(2,4,4)]:
        raw=bytearray(data)
        raw[page]=kind
        struct.pack_into('>II',raw,32,trunk,2)
        struct.pack_into('>III',raw,(trunk-1)*page,0,1,leaf)
        path.write_bytes(raw)
        result=cli('sqlite-free-space-scan',path)
        pages,regions,_,_=node.free_and_inpage(raw,page)
        assert len(pages)==result['freePages']==2
        assert result['freelist']['bytes']==sum(b-a for a,b in regions)==2*page-12
print('true')
`),true);
});

test('첫 바이트가 테이블 잎처럼 보이는 비정형 WAL도 청크 경계까지 한 구역으로 센다', native, () => {
  assert.equal(run(String.raw`
node=load('free-space/free-space-node.py')
with tempfile.TemporaryDirectory(suffix='-w7br2') as tmp:
    db=P(tmp)/'raw.sqlite'
    with contextlib.closing(sqlite3.connect(db)) as con:
        con.execute('create table documents(kind,body)')
    raw=bytearray((4<<20)+150000)
    struct.pack_into('>BHHHBH',raw,0,13,0,1,64,0,64)
    raw[64:66]=bytes([17,1])
    marker=b'"replyDraft":"not-a-cell"'
    raw[66:66+len(marker)]=marker
    boundary=(4<<20)-65537-len(node.DRAFT)
    # A value longer than the lookahead closes beyond 4 MiB. A second
    # copy wholly within a chunk must deduplicate against the streamed hash.
    long=node.DRAFT+b'x'*80000+b'"'
    raw[1024:1024+len(long)]=long
    raw[boundary-100:boundary-100+len(long)]=long
    raw[boundary-200:boundary-200+len(marker)]=marker
    wal=P(tmp)/'unframed'
    wal.write_bytes(raw)
    result=cli('sqlite-free-space-scan',db,'--wal',wal)['walFile']
    expected=node.count(bytes(raw),node.wal_regions(raw),set(),set(),4096)
    assert expected['draftShort']==0 and expected['draftResidue']==2
    assert {k:result[k] for k in expected}==expected
print('true')
`),true);
});

test('잘린 초안과 닫힌 초안을 구분하고 긴 초안의 평문을 출력하지 않는다', native, () => {
  const values = readFileSync(join(crate,'src/scan/values.rs'),'utf8');
  assert.match(values,/getrandom::fill\(&mut seed\)/);
  assert.match(values,/type Key = \[u8; 32\]/);
  assert.match(values,/Self::crypt\(seed, offset, 0, tail\);\s*self\.bodies\.write_all\(tail\)/);
  assert.equal(run(String.raw`
node=load('free-space/free-space-node.py')
with tempfile.TemporaryDirectory(suffix='-w7br2') as tmp:
    db=P(tmp)/'digest.sqlite'
    with contextlib.closing(sqlite3.connect(db)) as con:
        con.execute('create table documents(kind,body)')
    prefix=b'customer-prefix-012345'
    payload=b'P'*24
    draft=prefix+b'live'
    entries=io.BytesIO()
    node.stream_live(([payload],[bytes([k])*65537 for k in (65,66,67)]+[draft,draft]),entries)
    wal=P(tmp)/'raw'
    raw=b'"payload":"'+payload+b'" "replyDraft":"'+prefix+b'" "replyDraft":"'+draft+b'" "replyDraft":"'+prefix
    wal.write_bytes(raw)
    child=subprocess.run([exe,'sqlite-free-space-scan',db,'--wal',wal,'--live'],input=entries.getvalue()+b'\0',
                         capture_output=True,timeout=90)
    assert child.returncode==0 and not child.stderr and prefix not in child.stdout and payload not in child.stdout
    got=json.loads(child.stdout)['walFile']
    assert (got['draftLive'],got['draftResidue'],got['payloadLive'])==(2,1,1)
print('true')
`),true);
});

test('실제 resolve가 고른 실행기만 기록하고 관측 실패나 핀 거절로 가짜 횟수를 만들지 않는다', () => {
  assert.equal(runPython(`
bridge = load('company-dr-rs/bridge.py')
with tempfile.TemporaryDirectory() as folder:
    root = P(folder)
    os.environ['SYNK_DR_TELEMETRY_DIR'] = folder
    with patch.object(bridge, 'HERE', root), patch.object(bridge, 'roots', return_value=[root]):
        assert bridge.resolve('auto', RuntimeError) is None
        try:
            bridge.resolve('require', RuntimeError)
        except RuntimeError as exc:
            assert str(exc) == 'COMPANY_DR_NATIVE_REQUIRED'
        else:
            raise AssertionError()
        binary = b'fixture'
        digest = hashlib.sha256(binary).hexdigest()
        key = sys.platform + '-' + {'amd64':'x64','x86_64':'x64','aarch64':'arm64'}.get(
            bridge.platform.machine().lower(), bridge.platform.machine().lower())
        (root / 'pins.json').write_text(json.dumps({'version':1,'targets':{key:{'sha256':digest,'bytes':len(binary)}}}))
        (root / digest).mkdir()
        target = root / digest / ('synk-company-dr.exe' if bridge.WINDOWS else 'synk-company-dr')
        target.write_bytes(binary)
        target.chmod(0o700)
        assert bridge.resolve('require', RuntimeError).path == target
        os.environ['SYNK_DR_TELEMETRY_DIR'] = str(target)
        assert bridge.resolve('require', RuntimeError).path == target
        os.environ['SYNK_DR_TELEMETRY_DIR'] = folder
        target.write_bytes(b'tamper!')
        try:
            bridge.resolve('auto', RuntimeError)
        except RuntimeError as exc:
            assert str(exc) == 'COMPANY_DR_PIN_MISMATCH'
        else:
            raise AssertionError()
        rows = bridge.read_evidence()
        assert sum(r['native'] for r in rows) == sum(r['fallback'] for r in rows) == 1
    del os.environ['SYNK_DR_TELEMETRY_DIR']
    with patch.object(bridge.sys, 'platform', 'win32'), patch.object(P, 'mkdir', side_effect=AssertionError) as mkdir:
        bridge.record_usage('native')
        assert not mkdir.called and bridge.read_evidence() == []
`), '');
});
