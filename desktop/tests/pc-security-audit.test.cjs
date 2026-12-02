'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSecurityAudit } = require('../src/pc-security-audit.cjs');

// 모든 OS 응답은 견본이다. runner가 모르는 명령도 실제 셸에 넘기지 않는다.
const now = Date.parse('2026-12-02T00:00:00Z');
const profiles = ['Domain', 'Private', 'Public'].map(name => ({ name, enabled: 'True' }));
const winData = {
  firewall: JSON.stringify(profiles),
  encryption: '{"protection":"On","volume":"FullyEncrypted"}',
  updates: '{"pending":0,"scannedAt":"2026-12-01T00:00:00Z"}',
  ports: '[]', screenLock: '{"inactivity":600,"active":"1","saverSelected":true}', sleep: 'index: 0x384\nindex: 0x12c',
};
const header = 'Active Internet connections (including servers)\nProto Recv-Q Send-Q  Local Address          Foreign Address        (state)';
const macData = {
  firewall: 'Firewall is enabled. (State = 1)', encryption: 'FileVault is On.',
  updates: 'Software Update Tool\nNo new software available.', updatesDate: '2026-12-01 18:47:18 +0000',
  ports: header, portOwners: { code: 1, stdout: '' },
  screenLock: { code: 0, stdout: '', stderr: '2026-12-01 sysadminctl[11:4] screenLock delay is immediate' },
  sleep: 'Battery Power:\n sleep 5\n displaysleep 2\nAC Power:\n sleep 10\n',
};
function mockAudit(platform, responses = {}, options = {}) {
  const fixtures = { ...(platform === 'win32' ? winData : macData), ...responses };
  return collectSecurityAudit({
    platform, now: () => now, ...options,
    runner: async (command, limits) => {
      assert.ok(Object.hasOwn(fixtures, command.id), command.id);
      const fixture = fixtures[command.id];
      if (typeof fixture === 'function') return fixture(command, limits);
      return typeof fixture === 'string' || Buffer.isBuffer(fixture) ? { code: 0, stdout: fixture } : fixture;
    },
  });
}
const check = (report, id) => report.checks.find(row => row.id === id);
const win = (fields, options) => mockAudit('win32', fields, options);
const mac = (fields, options) => mockAudit('darwin', fields, options);

for (const os of ['win32', 'darwin']) {
  test(os + ' 정상 응답은 여섯 항목을 같은 순서로 돌려준다', async () => {
    const report = await mockAudit(os);
    assert.deepEqual(report.checks.map(c => c.id), ['firewall','encryption','updates','ports','screenLock','sleep']);
    assert.deepEqual(report.checks.map(c => c.status), Array(6).fill('ok'));
    assert.equal(report.portsComplete, true);
    assert.deepEqual(report.ports, []);
  });
}
test('지원하지 않는 운영체제는 외부 실행 없이 확인 불가를 돌려준다', async () => {
  let called = false;
  const r = await collectSecurityAudit({ platform:'linux', runner() { called = true; } });
  assert.equal(called, false);
  assert.equal(r.checks.filter(c => c.status === 'unknown').length, 6);
  assert.equal(r.portsComplete, false);
});

const windowsSamples = [
  ['공용 방화벽 꺼짐', 'firewall', profiles.map(r => r.name === 'Public' ? { ...r, enabled: 'False' } : r), 'risk'],
  ['개인 방화벽 미설정', 'firewall', profiles.map(r => r.name === 'Private' ? { ...r, enabled:'NotConfigured' } : r), 'unknown'],
  ['프로필 하나 누락', 'firewall', profiles.slice(0,2), 'unknown'],
  ['프로필 하나 중복', 'firewall', [...profiles, profiles[0]], 'unknown'],
  ['정상 프로필 둘과 명시적으로 꺼진 항목', 'firewall', [{name:'Public',enabled:false}], 'risk'],
  ['암호화됐지만 보호 일시 해제', 'encryption', {protection:'Off',volume:'FullyEncrypted'}, 'risk'],
  ['암호화 진행 중', 'encryption', {protection:'On',volume:'EncryptionInProgress'}, 'warn'],
  ['암호화 중지됨', 'encryption', {protection:'On',volume:'EncryptionPaused'}, 'warn'],
  ['보호 상태 불명', 'encryption', {protection:'Unknown',volume:'FullyEncrypted'}, 'unknown'],
  ['볼륨 상태 누락', 'encryption', {protection:'On'}, 'unknown'],
  ['미설치 보안 업데이트', 'updates', {pending:1,scannedAt:'2026-12-01T00:00:00Z'}, 'warn'],
  ['오래된 검색 기록', 'updates', {pending:0,scannedAt:'2026-11-01T00:00:00Z'}, 'warn'],
  ['앞날을 가리키는 기록', 'updates', {pending:0,scannedAt:'2027-11-01T00:00:00Z'}, 'unknown'],
  ['마지막 검색 날짜 없음', 'updates', {pending:0,scannedAt:null}, 'unknown'],
  ['업데이트 수 빈 값', 'updates', {pending:null,scannedAt:'2026-12-01T00:00:00Z'}, 'unknown'],
  ['음수 업데이트 수', 'updates', {pending:-1}, 'unknown'],
  ['날짜가 없어도 대기는 관찰됨', 'updates', {pending:2}, 'warn'],
  ['암호로 잠기는 화면 보호기', 'screenLock', {inactivity:0,active:'1',secure:'1',seconds:'600',saverSelected:true}, 'ok'],
  ['보호기 선택 없이 시간만 등록됨', 'screenLock', {active:'1',secure:'1',seconds:'600',saverSelected:false}, 'unknown'],
  ['암호 없는 화면 보호기', 'screenLock', {inactivity:0,active:'1',secure:'0',seconds:'600'}, 'warn'],
  ['화면 보호기 실행 안 함', 'screenLock', {inactivity:0,active:'0',secure:'1',seconds:300}, 'warn'],
  ['다른 잠금 정책을 확인하지 못함', 'screenLock', {active:'0'}, 'unknown'],
  ['오래 뒤 잠금', 'screenLock', {inactivity:901,active:'1',saverSelected:true}, 'warn'],
  ['시간 정책은 있지만 화면 보호기 사용을 확인 못 함', 'screenLock', {inactivity:600,active:'0',saverSelected:true}, 'unknown'],
  ['두 잠금 시간은 먼저 오는 쪽을 따름', 'screenLock', {inactivity:1100,active:'1',secure:'1',seconds:900,saverSelected:true}, 'ok'],
  ['빈 잠금 정책을 꺼짐으로 해석하지 않음', 'screenLock', {inactivity:'',active:null,secure:null,seconds:null}, 'unknown'],
];
for (const [label, id, fixture, status] of windowsSamples) {
  test('Windows ' + label, async () => {
    const row = check(await win({ [id]:JSON.stringify(fixture) }), id);
    assert.equal(row.status, status);
    assert.ok(row.message.length > 2);
  });
}
const macSamples = [
  ['방화벽 꺼짐', 'firewall', 'Firewall is disabled. (State = 0)', 'risk'],
  ['필수 외 연결 차단', 'firewall', 'Firewall is set to block all non-essential incoming connections. (State = 2)', 'ok'],
  ['알 수 없는 방화벽 모드', 'firewall', 'State = 3', 'unknown'],
  ['다른 값의 숫자를 상태로 보지 않음', 'firewall', '2 active rules', 'unknown'],
  ['FileVault 꺼짐', 'encryption', 'FileVault is Off.', 'risk'],
  ['FileVault 해제 중', 'encryption', 'FileVault is On.\nDecryption in progress: 30%', 'warn'],
  ['FileVault 암호화 중', 'encryption', 'Encryption in progress: 12%', 'warn'],
  ['FileVault 모호한 출력', 'encryption', 'Deferred enablement appears to be active for user', 'unknown'],
  ['대기 중인 OS 업데이트', 'updates', 'Software Update Tool\n* Label: macOS Example 15.1\n  Title: macOS Example, Recommended: YES,', 'warn'],
  ['대기 중인 신속 보안 대응', 'updates', '* Label: Rapid Security Response 13.1(a)', 'warn'],
  ['분류할 수 없는 업데이트', 'updates', '* Label: Example office tool', 'unknown'],
  ['비어 있는 업데이트 응답', 'updates', '', 'unknown'],
  ['캐시 날짜 오류', 'updatesDate', 'yesterday', 'unknown', 'updates'],
  ['캐시 날짜가 오래됨', 'updatesDate', '2025-12-01 04:30:00 +0000', 'warn', 'updates'],
  ['화면 잠금 꺼짐', 'screenLock', 'sysadminctl[22:3] screenLock is off', 'warn'],
  ['숨 고를 시간 1분', 'screenLock', 'screenLock delay is 60 seconds', 'ok'],
  ['화면 잠금 10분 지연', 'screenLock', 'screenLock delay is 600 seconds', 'warn'],
  ['소수로 표시한 잠금 시간', 'screenLock', 'screenLock delay is 300.000000 seconds', 'ok'],
  ['5분을 조금 넘긴 잠금 시간', 'screenLock', 'screenLock delay is 300.010000 seconds', 'warn'],
  ['잠금 무기한 유예', 'screenLock', 'screenLock delay is 2147483647 seconds', 'warn'],
  ['화면 잠금 값 해독 불가', 'screenLock', 'screenLock delay is unavailable', 'unknown'],
  ['전원 연결 중 절전 없음', 'sleep', 'AC Power:\n sleep 0\nBattery Power:\n sleep 10', 'warn'],
  ['서로 다른 전원 설정의 누락 감지', 'sleep', 'AC Power:\n sleep 5\nBattery Power:\n displaysleep 3', 'unknown'],
  ['디스플레이 절전과 시스템 절전 구분', 'sleep', 'AC Power:\n displaysleep 10', 'unknown'],
];
for (const [label, id, fixture, status, resultId] of macSamples) {
  test('macOS ' + label, async () => {
    assert.equal(check(await mac({ [id]:fixture }), resultId || id).status, status);
  });
}

// 일반 권한에서는 Get-BitLockerVolume이 거부된다. 탐색기의 BitLocker 보호 값만 대신 읽는다.
for (const [value, status] of [[1, 'ok'], [2, 'risk'], [3, 'warn'], [4, 'warn'], [5, 'risk'],
  [0, 'unknown'], [6, 'unknown'], [8, 'unknown'], [-1, 'unknown'], [1.5, 'unknown'], ['1', 'unknown'], [null, 'unknown']]) {
  test('Windows BitLocker 탐색기 보호 값 ' + JSON.stringify(value) + '은 ' + status + '로 판정한다', async () => {
    const row = check(await win({ encryption: JSON.stringify({ shell: value }) }), 'encryption');
    assert.equal(row.status, status);
    assert.match(row.message, /[가-힣]/);
    if (status === 'unknown') assert.equal(row.reason, 'unavailable');
  });
}

test('BitLocker 대체 확인은 관리자 조회가 실패하거나 빈 값일 때만 탐색기 값을 읽고 설정을 바꾸지 않는다', async () => {
  let script;
  await win({ encryption: ({ args }) => { script = args.at(-1); return { code: 0, stdout: winData.encryption }; } });
  const primary = script.indexOf('Get-BitLockerVolume -MountPoint $env:SystemDrive');
  const fallback = script.indexOf("ExtendedProperty('System.Volume.BitLockerProtection')");
  assert.ok(primary >= 0 && fallback > primary);
  assert.match(script, /if \(!\$state\) \{[\s\S]*New-Object -ComObject Shell\.Application/);
  assert.match(script, /if \(!\$state -and \$failure\) \{ throw \$failure \}/);
  assert.doesNotMatch(script, /(?:Enable|Disable|Suspend|Resume|Unlock|Lock|Add|Remove)-BitLocker|manage-bde|\bSet-|InvokeVerb|\.Run\(/i);
});

test('BitLocker 관리자 조회가 권한 때문에 실패하고 탐색기 값도 없으면 기존처럼 권한 안내를 유지한다', async () => {
  const row = check(await win({ encryption: { code: 5, stdout: '' } }), 'encryption');
  assert.deepEqual([row.status, row.reason], ['unknown', 'permission']);
});

if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  test('BitLocker 대체 확인을 실제 PowerShell에서 모의 응답으로 실행한다', async () => {
    const { spawnSync } = require('node:child_process');
    let script;
    await win({ encryption: ({ args }) => { script = args.at(-1); return { code: 0, stdout: winData.encryption }; } });
    const body = script.slice(script.indexOf('try {') + 'try {'.length, script.lastIndexOf('} catch {'));
    function run(mode, value) {
      const fixture = String.raw`
function Get-BitLockerVolume {
  if ($script:mode -eq 'admin') { return [pscustomobject]@{ ProtectionStatus='On'; VolumeStatus='FullyEncrypted' } }
  if ($script:mode -eq 'empty') { return $null }
  if ($script:mode -eq 'category') { Write-Error -Message 'fixture denied' -Category PermissionDenied -ErrorAction Stop }
  throw [UnauthorizedAccessException]::new('fixture denied')
}
function New-Object {
  $self = [pscustomobject]@{}
  $self | Add-Member ScriptMethod ExtendedProperty { param($name) if ($name -ne 'System.Volume.BitLockerProtection') { throw 'fixture name' }; if ($script:value -eq 'throw') { throw 'fixture shell' }; return $script:value }
  $folder = [pscustomobject]@{ Self = $self }
  $shell = [pscustomobject]@{}
  $shell | Add-Member NoteProperty Folder $folder
  $shell | Add-Member ScriptMethod NameSpace { param($path) if ($path -ne ($env:SystemDrive + '\')) { throw 'fixture path' }; return $this.Folder }
  return $shell
}
$script:mode = '${mode}'
$script:value = ${value}
` + body;
      const cmd = auditV1.powershellCommand('fixture', fixture, { viaStdin: true });
      const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', timeout: 15000, windowsHide: true });
      return { code: result.status, stdout: result.stdout.trim() };
    }
    const cases = [
      ['denied', '[int]1', 0, { shell: 1 }], ['denied', '[int]2', 0, { shell: 2 }], ['denied', '[int]3', 0, { shell: 3 }],
      ['denied', '[uint32]5', 0, { shell: 5 }], ['category', '[int]1', 0, { shell: 1 }], ['empty', '[int]2', 0, { shell: 2 }],
      ['admin', '[int]2', 0, { protection: 'On', volume: 'FullyEncrypted' }],
      ['denied', '$null', 5, null], ['denied', "'1'", 5, null], ['denied', "'throw'", 5, null], ['category', '$null', 5, null],
      ['empty', '$null', 0, { protection: '', volume: '' }],
    ];
    for (const [mode, value, code, expected] of cases) {
      const result = run(mode, value);
      assert.equal(result.code, code, mode + ' ' + value);
      if (expected) {
        assert.deepEqual(JSON.parse(result.stdout), expected);
        const parsed = check(await win({ encryption: result.stdout }), 'encryption');
        if (expected.shell === 1 || expected.protection === 'On') assert.equal(parsed.status, 'ok');
        else assert.notEqual(parsed.status, 'ok');
      }
    }
  });
}

test('PowerShell 수집기는 사용자 모듈 폴더 대신 기본 모듈 폴더만 쓰고 다른 문장보다 먼저 고정한다', () => {
  for (const viaStdin of [false, true]) {
    const cmd = auditV1.powershellCommand('fixture', "'body'", { viaStdin });
    const script = viaStdin ? cmd.input : cmd.args.at(-1);
    assert.equal(script.split('\n')[0], "$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')");
    assert.match(cmd.env.PSModulePath, /[\\/]System32[\\/]WindowsPowerShell[\\/]v1\.0[\\/]Modules$/i);
    if (viaStdin) assert.doesNotMatch(cmd.args.at(-1), /PSModulePath|body/);
  }
  const env = auditV1.commandEnvironment({ PSModulePath: 'C:\\Fixture\\Modules' });
  assert.deepEqual(Object.keys(env).filter(key => key.toUpperCase() === 'PSMODULEPATH'), ['PSModulePath']);
  assert.equal(env.PSModulePath, 'C:\\Fixture\\Modules');
  assert.deepEqual([env.LC_ALL, env.LANG], ['C', 'C']);
});

if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  test('사용자 모듈 폴더에 같은 이름의 모듈을 두어도 수집기는 불러오지 않는다', () => {
    const { spawnSync } = require('node:child_process');
    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-modules-'));
    try {
      const module = path.join(folder, 'SolioShadowFixture');
      fs.mkdirSync(module);
      fs.writeFileSync(path.join(module, 'SolioShadowFixture.psm1'), "function Get-SolioShadowFixture { 'shadowed' }\nExport-ModuleMember -Function Get-SolioShadowFixture\n");
      // 기본 실행 정책은 스크립트 모듈을 막는다. 정책과 상관없는 바이너리 모듈 가로채기를 재현하도록 이 프로세스에서만 풀어 둔다.
      const env = { ...process.env, PSModulePath: folder, PSExecutionPolicyPreference: 'Bypass' };
      const probe = '[bool](Get-Command Get-SolioShadowFixture -ErrorAction SilentlyContinue)';
      // 고정하지 않은 PowerShell은 같은 환경에서 이 모듈을 찾는다. 시험 환경이 실제로 가로채기를 재현하는지 먼저 본다.
      const bare = spawnSync(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', probe], { encoding: 'utf8', env, timeout: 15000, windowsHide: true });
      assert.equal(bare.stdout.trim(), 'True');
      for (const viaStdin of [true, false]) {
        const cmd = auditV1.powershellCommand('fixture', "[ordered]@{found=" + probe
          + ";blocked=$(try { $null=Get-SolioShadowFixture; $false } catch { $true });path=$env:PSModulePath;expected=[IO.Path]::Combine($PSHOME,'Modules')} | ConvertTo-Json -Compress", { viaStdin });
        const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', env, timeout: 15000, windowsHide: true });
        assert.equal(result.status, 0, result.stderr);
        const answer = JSON.parse(result.stdout);
        assert.deepEqual([answer.found, answer.blocked], [false, true]);
        assert.equal(answer.path, answer.expected);
      }
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });
}

test('Windows 전원 설정의 두 현재 값과 초 단위를 보존한다', async () => {
  assert.deepEqual(check(await win(), 'sleep').details.seconds, {ac:900,battery:300});
});
test('Windows 배터리 사용 중 자동 절전 해제', async () => {
  const r = await win({sleep:'index: 0x3C\nindex: 0x0'});
  assert.equal(check(r,'sleep').status, 'warn');
});
test('Windows 전원 설정 일부만 받으면 확인 불가', async () => {
  assert.equal(check(await win({sleep:'index: 0x3c'}), 'sleep').status, 'unknown');
});
test('macOS 전원 설정의 분 단위를 초로 통일한다', async () => {
  assert.deepEqual(check(await mac(),'sleep').details.seconds, {battery:300,ac:600});
});
const windowsPorts = [
  { address:'0.0.0.0', port:5021, pid:57, process:'Helper' }, { address:'::', port:445, pid:4, process:'System' },
  { address:'127.0.0.1', port:3389, pid:10, process:'Private' }, { address:'::1', port:23, pid:11, process:'Private' },
  { address:'192.0.2.5', port:135, pid:13, process:'Bound' },
];
test('Windows 전체 주소에서 열린 포트와 프로그램만 남기고 위험 포트를 표시한다', async () => {
  const r = await win({ports:JSON.stringify(windowsPorts)});
  assert.deepEqual(r.ports.map(p=>[p.address,p.port,p.process,p.risk]), [['::',445,'System',true],['0.0.0.0',5021,'Helper',false]]);
  assert.equal(check(r,'ports').status, 'warn');
  assert.equal(r.portsComplete, true);
});
test('소유 프로세스 이름을 읽지 못해도 포트는 남는다', async () => {
  const r = await win({ports:'[{"address":"::","port":8181,"pid":39,"process":null}]'});
  assert.equal(r.ports[0].process, null);
  assert.equal(check(r,'ports').details.processMappingComplete, false);
  assert.equal(r.portsComplete, true);
  assert.equal(check(r,'ports').status, 'warn');
});
test('잘못된 포트 번호와 불완전한 행은 목록 완전성을 낮춘다', async () => {
  const r = await win({ports:JSON.stringify([{address:'::',port:65536},{address:'::',port:0},{}])});
  assert.deepEqual(r.ports, []);
  assert.equal(check(r,'ports').status, 'unknown');
  assert.equal(r.portsComplete, false);
});
test('중복 소켓은 한 번만 센다', async () => {
  const r = await win({ports:JSON.stringify([windowsPorts[0],windowsPorts[0]])});
  assert.equal(r.ports.length, 1);
});

if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  test('Windows는 소유자를 한 번에 조회하고 종료된 프로세스와 빈 포트 목록을 보존한다', async () => {
    const { spawnSync } = require('node:child_process');
    let script;
    await win({ ports: command => { script = command.args.at(-1); return { code: 0, stdout: '[]' }; } });
    const fixture = `
function Get-CimInstance {
  if ($script:empty) { return }
  foreach ($owner in (@(1..64) + 1)) {
    [pscustomobject]@{ OwningProcess = $owner; LocalPort = 8100 + $owner; LocalAddress = '::' }
  }
}
function Get-Process {
  [CmdletBinding()] param([int[]]$Id)
  $script:calls++
  foreach ($owner in $Id) {
    if ($owner -eq 64) { Write-Error 'Fixture process exited'; continue }
    [pscustomobject]@{ Id = $owner; ProcessName = "fixture-$owner" }
  }
}
foreach ($script:empty in @($false, $true)) {
  $script:calls = 0
  & { ${script} }
  Write-Output $script:calls
}`;
    const cmd = auditV1.powershellCommand('fixture', fixture, { viaStdin: true });
    const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(result.status, 0);
    const [rows, calls, emptyRows, emptyCalls] = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
    assert.equal(rows.length, 65);
    assert.deepEqual(rows.filter(row => row.pid === 1).map(row => row.process), ['fixture-1', 'fixture-1']);
    assert.ok(rows.filter(row => row.pid !== 64).every(row => row.process === 'fixture-' + row.pid));
    assert.equal(rows.find(row => row.pid === 64).process, null);
    assert.deepEqual(emptyRows, []);
    assert.deepEqual([calls, emptyCalls], [1, 0]);
  });
}
const socketTable = header + '\ntcp46  0  0 *.5900        *.*          LISTEN\ntcp4 0 0 127.0.0.1.22 *.* LISTEN\ntcp6 0 0 ::1.6379 *.* LISTEN\ntcp4 0 0 192.0.2.3.321 198.51.100.9.80 ESTABLISHED';
const ownerFields = 'p124\ncDesk App\nf11\ntIPv6\nn*:5900\n';
test('macOS에서 반복된 소켓 행을 한 번만 대조하면서 같은 포트를 쓰는 모든 프로세스를 보존한다', async () => {
  const ports = header + '\n' + 'tcp6 0 0 *.5900 *.* LISTEN\n'.repeat(300);
  const portOwners = Array.from({ length: 80 }, (_, i) => `p${i + 1}\ncFixture\nf11\ntIPv6\nn*:5900\n`).join('');
  const result = await mac({ ports, portOwners });
  assert.equal(result.ports.length, 80);
  assert.deepEqual(result.ports.map(row => row.pid), Array.from({ length: 80 }, (_, i) => i + 1));
  assert.deepEqual(check(result, 'ports').details, { count: 1, processMappingComplete: true });
  const shared = await mac({ ports, portOwners }, { redaction: true });
  assert.equal(shared.ports.length, 1);
  assert.equal(shared.ports[0].process, null);
});

test('macOS 소켓 조회가 불완전할 때 lsof의 유효한 주소와 포트만 한 번 포함한다', async () => {
  const portOwners = 'p5\ncFixture\nf1\ntIPv4\nn[::]:5900\nn*:0\nn*:99999\nn*:5000\n';
  const ports = header + '\ntcp4 0 0 *.5000 *.* LISTEN\ntruncated';
  const result = await mac({ ports, portOwners });
  assert.equal(result.portsComplete, false);
  assert.deepEqual(result.ports.map(p => [p.address, p.port, p.pid]), [['0.0.0.0', 5000, 5]]);
});

test('macOS에서 프로세스 번호만 보이면 공유 전후 모두 이름 매핑을 미완료로 표시한다', async () => {
  for (const redaction of [true, false]) {
    const result = await mac({ ports: header + '\ntcp6 0 0 *.5000 *.* LISTEN', portOwners: 'p5\nf1\ntIPv6\nn*:5000\n' }, { redaction });
    assert.equal(result.portsComplete, true);
    assert.equal(check(result, 'ports').details.processMappingComplete, false);
  }
});
test('macOS에서 종료 중인 연결이 섞여도 수신 대기 포트의 차이를 비교할 수 있다', async () => {
  const lines = ['FIN_WAIT_1', 'FIN_WAIT_2'].map(state => 'tcp4 0 0 192.0.2.1.56789 192.0.2.2.443 ' + state);
  const r = await mac({ ports: [header, ...lines, 'tcp4 0 0 *.8020 *.* LISTEN'].join('\n') });
  assert.equal(r.portsComplete, true);
  assert.deepEqual(r.ports.map(p => p.port), [8020]);
});
test('macOS 양쪽 주소에서 듣는 소켓의 보이는 소유자만 매핑한다', async () => {
  const r = await mac({ports:socketTable,portOwners:ownerFields});
  assert.deepEqual(r.ports.map(p=>[p.address,p.port,p.process]).sort(), [['0.0.0.0',5900,null],['::',5900,'Desk App']].sort());
  assert.equal(r.portsComplete,true);
  assert.equal(check(r,'ports').details.processMappingComplete,false);
  assert.equal(check(r,'ports').status,'risk');
});
test('macOS netstat 권한이 없으면 lsof로 본 일부 결과를 모두로 오인하지 않는다', async () => {
  const r = await mac({ports:{code:1,stderr:'Operation not permitted'},portOwners:ownerFields});
  assert.equal(r.portsComplete,false);
  assert.equal(r.ports[0].process,'Desk App');
  assert.equal(check(r,'ports').status,'risk');
});
test('macOS lsof 권한만 없어도 소켓 목록은 비교할 수 있다', async () => {
  const r = await mac({ports:socketTable,portOwners:{code:1,stderr:'Permission denied'}});
  assert.equal(r.portsComplete,true);
  assert.ok(r.ports.every(p=>p.process===null));
  assert.equal(check(r,'ports').details.processMappingComplete,false);
});
test('macOS 소유자 전용 실패는 비어 있는 미확인 목록을 안전으로 바꾸지 않는다', async () => {
  const r = await mac({ports:{code:1,stderr:'Permission denied'}});
  assert.equal(check(r,'ports').reason,'permission');
  assert.equal(r.portsComplete,false);
});
test('macOS 소켓 목록에서 깨진 한 줄이 보이면 차이 기준으로 삼지 않는다', async () => {
  const r = await mac({ports:header + '\ntcp4  0  0 *.8100 *.* LISTEN\ntruncated'});
  assert.equal(r.ports.length,1);
  assert.equal(r.portsComplete,false);
  assert.equal(check(r,'ports').status,'unknown');
});
test('macOS 로컬 호스트와 특정 주소의 리스너는 보고서에서 제외한다', async () => {
  const r = await mac({ports:header+'\ntcp4 0 0 127.0.0.2.445 *.* LISTEN\ntcp4 0 0 192.0.2.3.23 *.* LISTEN'});
  assert.equal(check(r,'ports').status,'ok');
  assert.deepEqual(r.ports,[]);
});

test('부분 권한 거부는 해당 항목에만 쉬운 안내를 붙인다', async () => {
  const r = await win({updates:{code:5,stderr:'secret from host'}});
  assert.equal(check(r,'updates').message,'확인 불가(관리자 권한 필요)');
  assert.equal(r.checks.filter(c=>c.status==='ok').length,5);
  assert.ok(!JSON.stringify(r).includes('secret'));
});
test('macOS 업데이트 목록 권한 거부를 날짜 값으로 덮지 않는다', async () => {
  const r = await mac({updates:{code:1,stderr:'Permission denied'}});
  assert.equal(check(r,'updates').reason,'permission');
});
test('업데이트가 없지만 마지막 점검 시각의 권한이 없으면 확인 불가', async () => {
  const r = await mac({updatesDate:{code:1,stderr:'Operation not permitted'}});
  assert.equal(check(r,'updates').reason,'permission');
});
test('오래 걸리는 읽기는 제한 시간에 멈추고 나머지를 돌려준다', async () => {
  let aborted = false;
  const r = await win({updates:(_command, {signal}) => new Promise(() => {
    signal.addEventListener('abort', () => { aborted = true; });
  })}, {timeoutMs:35});
  assert.equal(aborted,true);
  assert.equal(check(r,'updates').reason,'timeout');
  assert.equal(check(r,'ports').status,'ok');
});
test('표준 출력과 오류 출력의 합이 한도를 넘으면 읽지 않는다', async () => {
  const r = await win({screenLock:{code:0,stdout:'x'.repeat(800),stderr:'y'.repeat(300)}}, {maxOutputBytes:1024});
  assert.equal(check(r,'screenLock').reason,'output-limit');
});
test('손상된 JSON 단일 오류는 크래시를 일으키지 않는다', async () => {
  const r = await win({firewall:'{"incomplete"'});
  assert.equal(check(r,'firewall').reason,'invalid-output');
  assert.equal(check(r,'encryption').status,'ok');
});
test('잘못된 UTF-8 바이트를 사용자 안내에 흘리지 않는다', async () => {
  const r = await win({firewall:Buffer.from([0xc3,0x28])});
  assert.equal(check(r,'firewall').reason,'invalid-output');
});
test('UTF-16LE BOM이 붙은 JSON도 읽는다', async () => {
  const r = await win({encryption:Buffer.from('\uFEFF'+winData.encryption,'utf16le')});
  assert.equal(check(r,'encryption').status,'ok');
});
test('깨진 프로세스 필드와 예상 밖 이름은 공유 보고서에 남지 않는다', async () => {
  const marker = 'fictional-host-private-name';
  const r = await win({
    ports:JSON.stringify([{ address:'::',port:5022,pid:55,process:'C:\\Users\\'+marker+'\\app.exe' }]),
    firewall:JSON.stringify([...profiles,{name:marker,enabled:true}]),
    screenLock:{code:1,stderr:'Access denied for '+marker},
  }, {redaction:true});
  assert.ok(!JSON.stringify(r).includes(marker));
  assert.equal(r.ports[0].pid,null);
  assert.equal(r.ports[0].process,null);
  assert.equal(r.ports[0].port,5022);
});
test('macOS 공유용 결과는 프로그램 이름과 PID를 지운다', async () => {
  const r = await mac({ports:socketTable,portOwners:ownerFields}, {redaction:true});
  assert.ok(r.ports.every(p => p.pid === null && p.process === null));
  assert.ok(!JSON.stringify(r).includes('Desk App'));
});
test('Windows 업데이트는 오프라인 기록만 찾고 자동 업그레이드를 끈다', async () => {
  let script;
  await win({updates:({args}) => { script = args.at(-1); return {code:0,stdout:winData.updates}; }});
  assert.match(script,/\$searcher\.Online\s*=\s*\$false/i);
  assert.match(script,/\$searcher\.CanAutomaticallyUpgradeService\s*=\s*\$false/i);
  assert.match(script,/ResultCode -ne 2/);
  assert.doesNotMatch(script,/\.(?:Install|Download|AcceptEula)\(/i);
});
test('macOS 업데이트와 화면 잠금은 조회 인자만 넘긴다', async () => {
  const calls = {};
  await mac(Object.fromEntries(['updates','screenLock'].map(id => [id, c => {
    calls[id]=c.args;
    return { code:0, stdout:'unavailable' };
  }])));
  assert.deepEqual(calls.updates,['--list','--no-scan']);
  assert.deepEqual(calls.screenLock,['-screenLock','status']);
});


// 리포트 계약은 수집 원문 대신 수집기가 반환할 작은 결과로 시험한다.
const auditV1 = require('../src/pc-audit-report.cjs');
const stamp = () => Date.UTC(2026, 0, 21, 12);
function v1Fixtures() {
  const checks = [
    { id: 'firewall', title: '방화벽', status: 'risk', message: '방화벽 확인', details: { profiles: { Private: false } } },
    { id: 'encryption', title: '암호화', status: 'unknown', reason: 'permission', message: '확인 불가(관리자 권한 필요)' },
    { id: 'updates', title: '업데이트', status: 'ok', message: '최근 확인' },
  ];
  const ports = [{ address: '0.0.0.0', port: 443, pid: 120, process: 'FixtureApp', protocol: 'tcp', risk: false }];
  const sources = [{ id: 'run-user', status: 'ok', location: '내 시작 앱' }, { id: 'run-machine', status: 'unknown', location: '공용 시작 앱' }];
  const items = [{ id: '1'.repeat(64), source: 'run-user', name: 'FixtureApp', status: 'warn',
    impact: 'low', pathState: 'missing', enabled: null, message: '실행 파일을 찾지 못했습니다.', location: '내 시작 앱' }];
  return [{ platform: 'win32', checks, ports, portsComplete: true }, { platform: 'win32', sources, items }];
}
function v1Report(change = () => {}, redaction = false) {
  const [security, startup] = v1Fixtures();
  change(security, startup);
  return auditV1.buildAuditReport(security, startup, { now: stamp, redaction });
}

test('시작 스크립트 서명이 손상되면 하위 파일도 없어도 원본 확인 카드를 우선한다', () => {
  for (const redaction of [false, true]) {
    const report = v1Report((s, a) => {
      a.items = [{ ...a.items[0], source: 'folder-user', pathState: 'present', status: 'risk',
        target: 'C:/Fixture/example.vbs', signature: 'invalid', scriptExecutable: 'missing' }];
    }, redaction);
    const [card] = report.actions.filter(row => row.id.startsWith('startup-'));
    assert.equal(card.id, 'startup-folder-user-risk-original');
    assert.equal(card.status, 'risk');
  }
});

test('공유본은 시작 스크립트와 지정된 실행 파일의 확인 결과를 구분한다', () => {
  const outcomes = [
    ['missing', 'warn', 'unknown', null, /실행 파일을 찾지 못/],
    ['invalid-signature', 'risk', 'unknown', null, /프로그램의 서명이 맞지/],
    ['present', 'unknown', 'unknown', 'match', /프로그램의 출처는 따로/],
    ['verified-signature', 'unknown', 'unknown', null, /시작 스크립트의 출처는 따로/],
    ['verified-signature', 'ok', 'unknown', 'match', /실행 파일의 서명은 확인했지만.*대조하지 못/],
    ['verified-signature', 'ok', 'verified', null, /서명을 모두 확인/],
    ['present', 'risk', 'invalid', null, /스크립트의 서명이 맞지/],
  ];
  const r = v1Report((s, a) => {
    a.items = outcomes.map(([scriptExecutable, status, signature, reference], i) => ({
      ...a.items[0], id: String(i).repeat(64), pathState: 'present', source: 'folder-user',
      target: 'C:/Fixture/PRIVATE-START.vbs', message: 'PRIVATE-MESSAGE', scriptDigest: 'PRIVATE-DIGEST',
      scriptExecutable, status, signature, reference,
    }));
  }, true);
  for (const [i, item] of r.startup.items.entries()) {
    assert.equal(item.scriptExecutable, outcomes[i][0]);
    assert.match(item.message, outcomes[i][4]);
  }
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE-/);
});

test('공유본은 다른 등록 위치와 사라진 스크립트, 허용되지 않은 대상 정보를 제외한다', () => {
  const r = v1Report((s, a) => {
    const base = { ...a.items[0], source: 'folder-user', pathState: 'present', status: 'unknown',
      scriptExecutable: 'present', reason: 'script-executable-unverified' };
    a.items = [{ ...base, source: 'run-user' }, { ...base, pathState: 'missing' },
      { ...base, target: 'C:/Fixture/PRIVATE-FILE.exe' }, { ...base, scriptExecutable: 'PRIVATE-STATE' }];
  }, true);
  assert.ok(r.startup.items.every(row => !Object.hasOwn(row, 'scriptExecutable')));
  assert.ok(r.startup.items.every(row => row.reason === 'target-unresolved'));
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE-/);
});

test('공유본은 스크립트 원본과 실행 파일 원본의 대조 결과를 따로 표시한다', () => {
  const r = v1Report((s, a) => {
    const base = { ...a.items[0], source: 'folder-common', pathState: 'present', scriptExecutable: 'present',
      signature: 'unknown', reference: 'match', target: null, childPath: 'PRIVATE-CHILD', childDigest: 'PRIVATE-HASH' };
    a.items = [
      { ...base, status: 'ok', scriptExecutableReference: 'match' },
      { ...base, status: 'warn', scriptExecutableReference: 'different' },
      { ...base, status: 'unknown', scriptExecutableReference: 'unavailable' },
      { ...base, status: 'unknown', reference: 'unavailable', scriptExecutableReference: 'match' },
      { ...base, status: 'unknown', scriptExecutableReference: 'PRIVATE-RESULT' },
    ];
  }, true);
  const [both, changed, unreadable, parentMissing, malformed] = r.startup.items;
  assert.match(both.message, /각각 신뢰하는 원본과 일치/);
  assert.match(changed.message, /프로그램은 원본과 다릅니다/);
  assert.match(unreadable.message, /출처는 따로/);
  assert.equal(parentMissing.scriptExecutableReference, undefined);
  assert.equal(malformed.scriptExecutableReference, undefined);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE-/);
});

test('시작 항목의 확인 불가 사유만 집계하고 원천 권한 제한은 섞지 않는다', () => {
  const report = v1Report((s, a) => {
    const first = a.items[0];
    a.items = ['com-handler','com-handler','signature-trust','private-error-text'].map((reason, i) => ({
      ...first, id: String(i).repeat(64), status: 'unknown', reason, message: 'private-error-text',
    }));
    a.items.push({ ...first, status: 'ok', id: 'f'.repeat(64), reason: 'com-handler' });
  }, true);
  assert.deepEqual(report.startup.unknownReasons, { 'com-handler': 2, 'signature-trust': 1, unspecified: 1 });
  assert.equal(report.summary.unknown, 6); // 시작 항목 4개, 시작 위치 1개, 보안 설정 1개
  assert.ok(!JSON.stringify(report).includes('private-error-text'));
});

test('공유 보고서는 구성 요소 확인 수만 보존하고 불가능한 수와 인증서 정보는 제외한다', () => {
  const report = v1Report((s, a) => {
    const base = { ...a.items[0], status: 'unknown', source: 'logon-tasks', reason: 'com-view' };
    a.items = [
      { registeredViews: 2, verifiedViews: 1, samePublisher: true, file: 'PRIVATE-FILE' },
      { registeredViews: 1, verifiedViews: 2, publisher: 'PRIVATE-NAME' },
      { registeredViews: 2, verifiedViews: 2, samePublisher: 'PRIVATE-SUBJECT' },
    ].map((evidence, i) => ({ ...base, id: String(i).repeat(64), evidence }));
  }, true);
  assert.deepEqual(report.startup.items.map(item => item.evidence), [
    { registeredViews: 2, verifiedViews: 1, samePublisher: null }, undefined,
    { registeredViews: 2, verifiedViews: 2, samePublisher: null },
  ]);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-/);
});

test('공유 보고서는 등록된 파일에서 찾은 기능의 확인 여부만 남긴다', () => {
  const report = v1Report((s, a) => {
    const base = { ...a.items[0], source: 'logon-tasks', status: 'ok', entryPoint: 'verified',
      pathState: 'present', signature: 'verified', signatureScope: 'registered-library', message: 'PRIVATE-SYMBOL' };
    a.items = [base, { ...base, status: 'unknown', reason: 'dll-environment-cache' },
      { ...base, source: 'run-user' }, { ...base, entryPoint: 'PRIVATE-SYMBOL' },
      { ...base, status: 'unknown', reason: 'dll-environment-cache', signature: 'unknown' },
      { ...base, status: 'unknown', reason: 'dll-environment-unchecked' },
      { ...base, status: 'unknown', reason: 'dll-environment-unchecked', pathState: 'unknown' }];
  }, true);
  const [confirmed, currentFile, wrongSource, rawName, incomplete, unchecked, missingFile] = report.startup.items;
  assert.equal(confirmed.message, auditV1.DLL_ENTRY_VERIFIED);
  assert.equal(confirmed.entryPoint, 'verified');
  assert.equal(currentFile.entryPoint, 'verified');
  assert.equal(currentFile.status, 'unknown');
  assert.match(currentFile.message, /같은 경로/);
  assert.equal(incomplete.reason, 'target-unresolved');
  assert.equal(unchecked.reason, 'dll-environment-unchecked');
  assert.match(unchecked.message, /로그인할 때 사용할 경로/);
  assert.equal(missingFile.reason, 'target-unresolved');
  for (const row of [wrongSource, rawName, incomplete, unchecked, missingFile]) assert.equal(row.entryPoint, undefined);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-SYMBOL/);
});

for (const redaction of [false, true]) {
  test((redaction ? '공유' : '로컬') + ' 보고서는 현재 파일이 있을 때만 파일 서명 범위를 보존한다', () => {
    const [security, startup] = v1Fixtures();
    const scopes = ['launcher', 'registered-library', 'current-environment-file'];
    const states = ['missing', 'unknown', undefined, 'present'];
    const base = { ...startup.items[0], source: 'logon-tasks', status: 'unknown', signature: 'unknown' };
    startup.items = scopes.flatMap((signatureScope, i) => states.map((pathState, j) => Object.freeze({
      ...base, id: (i * states.length + j).toString(16).padStart(64, '0'), signatureScope, pathState,
    })));
    const report = auditV1.buildAuditReport(security, startup, { redaction, now: stamp });
    assert.deepEqual(report.startup.items.map(row => row.signatureScope),
      startup.items.map(row => row.pathState === 'present' ? row.signatureScope : undefined));
    assert.ok(report.startup.items.filter(row => row.pathState !== 'present').every(row => !Object.hasOwn(row, 'signatureScope')));
  });
}

test('로그인 시 꺼진 보호 프로그램은 안전한 확인 카드 한 장으로 묶는다', () => {
  const r = v1Report((s, a) => {
    const protectedItem = { ...a.items[0], protected: true, impact: 'protected', enabled: false, status: 'warn' };
    a.items = [protectedItem, { ...protectedItem, id: '2'.repeat(64) }];
  }, true);
  const card = r.actions.find(x => x.id.endsWith('protected-disabled'));
  assert.equal(card.count, 2);
  assert.match(card.instruction, /보호 프로그램에서/);
  assert.match(r.startup.items[0].message, /시작하지 않/);
});

test('로그인 시작 여부 집계는 확인 불가 항목만 세고 설정을 읽지 못한 경우를 구분한다', () => {
  const r = v1Report((s, a) => {
    const first = a.items[0];
    a.items = [true, false, null, undefined].map((enabled, i) => ({
      ...first, id: String(i).repeat(64), status: 'unknown', enabled,
    }));
    a.items.push({ ...first, id: 'f'.repeat(64), status: 'warn', enabled: false });
  }, true);
  assert.deepEqual(r.startup.unknownByLoginSetting, { enabled: 1, disabled: 1, unconfirmed: 2 });
});

test('공유 보고서는 양쪽 서명 범위만 보존하고 인증서와 임의 문자열은 버린다', () => {
  const r = v1Report((s, a) => {
    const row = { ...a.items[0], status: 'ok', source: 'logon-tasks', signature: 'verified',
      signatureScope: 'registered-views', evidence: { registeredViews: 2, verifiedViews: 2, samePublisher: true, cert: 'PRIVATE-CERT' } };
    a.items = [row, { ...row, id: '2'.repeat(64), signatureScope: 'PRIVATE-SCOPE' }];
  }, true);
  assert.equal(r.startup.items[0].signatureScope, 'registered-views');
  assert.match(r.startup.items[0].message, /게시자가 같습니다/);
  assert.equal(r.startup.items[1].signatureScope, undefined);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE-/);
});

test('공유본은 원본 대조 상태와 과거 경로 일치 범위만 내보낸다', () => {
  const r = v1Report((s, a) => {
    const base = { ...a.items[0], source: 'logon-tasks', status: 'unknown', reason: 'relative-target', pathState: 'unknown' };
    a.items = [
      { ...base, reference: 'unavailable', history: 'executable-name', pastPath: 'PRIVATE-HISTORY' },
      { ...base, id: '2'.repeat(64), reference: 'different', status: 'warn', history: 'PRIVATE-EVENT', digest: 'PRIVATE-DIGEST' },
      { ...base, id: '3'.repeat(64), reference: 'PRIVATE-ORIGIN', history: 'launcher-path', source: 'run-user' },
    ];
  }, true);
  assert.deepEqual(r.startup.items.map(x => [x.reference, x.history]), [
    ['unavailable', 'executable-name'], ['different', undefined], [undefined, undefined],
  ]);
  assert.ok(r.actions.some(card => card.id.endsWith('-version') && card.instruction.includes('공식 원본')));
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE-/);
});

test('해결에 필요한 증거가 다른 항목은 카드와 건수를 구분하고 꺼진 작업을 다시 켜도록 안내하지 않는다', () => {
  const r = v1Report((s, a) => {
    const first = { ...a.items[0], source: 'logon-tasks', status: 'unknown', pathState: 'unknown' };
    a.items = ['com-view', 'script-publisher-unverified', 'relative-target', 'relative-target'].map((reason, i) => ({
      ...first, id: String(i).repeat(64), reason, enabled: i !== 3,
    }));
  }, true);
  const cards = r.actions.filter(card => card.id.startsWith('startup-'));
  assert.deepEqual(cards.map(c => c.id.split('-').at(-1)), ['component', 'execution', 'original']);
  assert.deepEqual(cards.map(c => c.count), [1,1,1]);
});

test('기존 v1 수집 결과에 사유가 없어도 확인 불가 항목 수를 보존한다', () => {
  const report = v1Report((s, a) => { a.items[0].status = 'unknown'; });
  assert.deepEqual(report.startup.unknownReasons, { unspecified: 1 });
});

test('시작 프로그램별 판정 사유는 로컬과 공유 집계에서 동일하고 한 항목은 한 번만 센다', async () => {
  const { collectStartupAudit } = require('../src/pc-startup-audit.cjs');
  const rows = [
    { targetReason: 'com-handler', pathState: 'unknown' },
    { targetReason: 'relative-target', pathState: 'unknown' },
    { target: 'C:/Demo/widget.exe', pathState: 'present', signature: 'unknown', signatureReason: 'signature-access' },
    { target: 'C:/Demo/cmd.exe', pathState: 'present', signature: 'unknown', signatureReason: 'signature-access' },
    { target: 'C:/Demo/missing.exe', pathState: 'missing' },
  ].map((row, i) => ({ ...row, key: 'demo-' + i, name: 'TestItem' }));
  const runner = ({id}) => ({code:0,stdout:JSON.stringify({items:id === 'logon-tasks' ? rows : [], partial:false})});
  const both = await Promise.all([false,true].map(redaction => collectStartupAudit({ platform:'win32', runner, redaction })));
  for (const startup of both) {
    const counts = { 'com-handler': 1, 'relative-target': 1, 'signature-access': 1, 'indirect-target': 1 };
    assert.deepEqual(startup.unknownReasons, counts);
    assert.deepEqual(auditV1.buildAuditReport(v1Fixtures()[0], startup, { redaction: true }).startup.unknownReasons, counts);
  }
  assert.ok(!JSON.stringify(both[1]).includes('TestItem'));
});

test('v1 진단은 JSON으로 왕복하고 같은 수집값과 시계에서 같은 결과가 나온다', () => {
  const report = v1Report();
  assert.equal(report.version, 1);
  assert.equal(report.checkedAt, '2026-01-21T12:00:00.000Z');
  assert.deepEqual(JSON.parse(JSON.stringify(report)), v1Report());
});
test('안전, 주의, 점검 필요, 확인 불가를 겹치지 않게 센다', () => {
  const { conclusion, ...counts } = v1Report().summary;
  assert.deepEqual(counts, { safe: 1, caution: 1, needsAttention: 1, unknown: 2, total: 5 });
  assert.match(conclusion, /1건/);
});
test('위험을 먼저 안내하고 계정 보안 작업은 본인이 한다고 알린다', () => {
  const { actions } = v1Report();
  assert.equal(actions[0].id, 'firewall');
  assert.deepEqual(actions.map(c => c.priority), actions.map(c => c.priority).sort((a, b) => a - b));
  assert.match(actions.at(-1).instruction, /비밀번호.*2단계 인증.*직접/);
  assert.ok(actions.every(c => c.location && c.instruction));
});
test('모르는 보안 상태만 있으면 결과를 모두 양호하다고 하지 않는다', () => {
  const r = v1Report((s, a) => { s.checks = [s.checks[1]]; a.items = []; a.sources = []; });
  assert.equal(r.summary.unknown, 1);
  assert.match(r.summary.conclusion, /판단하기 어렵/);
});
test('같은 위치에서 실행 파일이 사라진 항목을 한 카드에 묶는다', () => {
  const r = v1Report((s, a) => a.items.push({ ...a.items[0], id: '2'.repeat(64) }));
  assert.equal(r.actions.find(x => x.id.startsWith('startup-')).count, 2);
});
test('보호 항목과 이미 꺼진 항목은 시작 설정 조치 카드에서 제외한다', () => {
  const r = v1Report((s, a) => a.items.push({ ...a.items[0], id: '2'.repeat(64), protected: true },
    { ...a.items[0], id: '3'.repeat(64), impact: 'protected' }, { ...a.items[0], id: '4'.repeat(64), enabled: false }));
  assert.equal(r.actions.find(x => x.id.startsWith('startup-')).count, 1);
});
test('지원하지 않는 OS의 한 문장은 확인을 못 했다고 알린다', async () => {
  let calls = 0;
  const report = await auditV1.collectAuditReport({ platform: 'linux', runner: () => { calls++; } });
  assert.equal(calls, 0);
  assert.equal(report.platform, 'unsupported');
  assert.equal(report.summary.safe, 0);
});
test('서로 다른 운영체제의 수집 결과를 한 보고서에 섞지 않는다', () => {
  const [s, a] = v1Fixtures();
  assert.throws(() => auditV1.buildAuditReport(s, { ...a, platform: 'darwin' }), TypeError);
});
test('공유 옵션은 추가된 임의 필드와 명령 원문도 제외하며 원본을 바꾸지 않는다', () => {
  const marker = 'PRIVATE_SNAPSHOT_SAMPLE';
  const [s, a] = v1Fixtures();
  s.ports[0].process = marker;
  s.checks[0].details.private = marker;
  s.checks[0].details.profiles[marker] = false;
  for (const row of [...s.checks, ...a.sources, ...a.items]) {
    Object.assign(row, { name: marker, title: marker, target: marker, publisher: marker, message: marker, location: marker, raw: marker });
  }
  const r = auditV1.buildAuditReport(s, a, { redaction: true });
  assert.ok(!JSON.stringify(r).includes(marker));
  assert.equal(r.security.checks[0].details.profiles.Private, false);
  assert.equal(r.security.checks[1].message, '확인 불가(관리자 권한 필요)');
  assert.equal(r.security.ports[0].pid, null);
  assert.equal(r.startup.items[0].target, null);
  assert.equal(s.ports[0].process, marker);
});
test('첫 진단이나 다른 버전은 신규 항목으로 알리지 않는다', () => {
  const r = v1Report();
  for (const old of [null, {}, { ...r, version: 2 }, { ...r, platform: 'darwin' }]) {
    const d = auditV1.diff(old, r);
    assert.equal(d.comparable, false);
    assert.deepEqual(d.startup.added, []);
    assert.deepEqual(d.ports.added, []);
  }
});
test('이전과 현재에 읽은 시작 위치에서만 새 항목을 알린다', () => {
  const current = v1Report((s, a) => {
    a.sources[1].status = 'ok';
    a.items.push({ ...a.items[0], id: '2'.repeat(64) }, { ...a.items[0], source: 'run-machine', id: '3'.repeat(64) });
  });
  const d = auditV1.diff(v1Report(), current);
  assert.deepEqual(d.startup.added.map(x => x.id), ['2'.repeat(64)]);
  assert.deepEqual(d.startup.skippedSources, ['run-machine']);
});
test('등록 이름을 가리거나 프로세스 번호가 바뀌어도 같은 등록과 소켓을 신규로 세지 않는다', () => {
  const diff = auditV1.diff(v1Report(), v1Report((s, a) => { s.ports[0].pid++; a.items[0].name = '새 표시 이름'; }, true));
  assert.deepEqual(diff.startup.added, []);
  assert.deepEqual(diff.ports.added, []);
});
test('같은 일반 계정이 볼 수 있는 로그온 작업의 차이와 그 범위를 함께 알린다', () => {
  function snapshot(count, status, reason) {
    return v1Report((s, a) => {
      a.sources = [{ id: 'logon-tasks', status, reason, location: '작업 스케줄러' }];
      a.items = Array.from({ length: count }, (_, i) => ({ ...a.items[0], source: 'logon-tasks', id: String(i).repeat(64) }));
    }, true);
  }
  const old = snapshot(1, 'unknown', 'visibility');
  const current = snapshot(2, 'unknown', 'visibility');
  const d = auditV1.diff(old, current);
  assert.deepEqual(d.startup.limitedSources, ['logon-tasks']);
  assert.deepEqual(d.startup.added.map(r => r.id), ['1'.repeat(64)]);
  for (const other of [snapshot(1, 'ok'), snapshot(1, 'unknown', 'timeout'), snapshot(1, 'unknown', 'partial')]) {
    assert.deepEqual(auditV1.diff(other, current).startup.added, []);
    assert.deepEqual(auditV1.diff(current, other).startup.skippedSources, ['logon-tasks']);
  }
});
test('깨진 이전 스냅숏의 행을 빈 목록으로 해석하지 않는다', () => {
  const r = v1Report(), broken = v1Report();
  broken.startup.items[0] = {};
  broken.security.ports[0] = { port: 'unknown' };
  const result = auditV1.diff(broken, r);
  assert.equal(result.comparable, false);
  assert.deepEqual(result.ports.added, []);
  assert.deepEqual(result.startup.added, []);
});
test('새 포트는 주소 체계를 구분하고 여러 프로세스가 공유해도 한 번만 알린다', () => {
  const current = v1Report(s => s.ports.push({ ...s.ports[0], address: '::' }, { ...s.ports[0], address: '::', pid: 42 }));
  const added = auditV1.diff(v1Report(), current).ports.added;
  assert.deepEqual(added.map(p => [p.address, p.port]), [['::', 443]]);
});
test('직전 또는 현재 포트 조회가 불완전하면 열렸다는 결론을 보류한다', () => {
  const partial = v1Report(s => { s.portsComplete = false; s.ports = []; });
  for (const [before, after] of [[partial, v1Report()], [v1Report(), partial]]) {
    assert.deepEqual(auditV1.diff(before, after).ports, { comparable: false, added: [] });
  }
});
test('명령 실행기는 UTF-8 BOM과 UTF-16 BOM 응답을 모두 읽는다', async () => {
  for (const stdout of [Buffer.from('\uFEFF테스트'), Buffer.from('\uFEFF테스트', 'utf16le')]) {
    const r = await auditV1.readCommand({ runner: () => ({ code: 0, stdout }) }, { id: 'fixture' });
    assert.equal(r.stdout, '테스트');
  }
});
test('stdout과 stderr를 합친 바이트가 제한을 넘으면 부분 출력을 쓰지 않는다', async () => {
  const r = await auditV1.readCommand({ maxOutputBytes: 5, runner: () => ({ code: 0, stdout: '가', stderr: '나' }) }, { id: 'fixture' });
  assert.deepEqual(r, { ok: false, reason: 'output-limit' });
});
test('응답을 끝내지 않는 runner에도 제한 시간과 중단 신호가 전달된다', async () => {
  let signal;
  const r = await auditV1.readCommand({ timeoutMs: 15, runner(cmd, controls) { signal = controls.signal; return new Promise(() => {}); } }, { id: 'fixture' });
  assert.equal(signal.aborted, true);
  assert.deepEqual(r, { ok: false, reason: 'timeout' });
});

for (const platform of ['win32', 'darwin']) {
  test(platform + ' 통합 진단은 주입한 명령만 쓰고 JSON을 한 번에 만든다', async () => {
    const data = platform === 'win32' ? winData : macData;
    const report = await auditV1.collectAuditReport({ platform, home: '/Users/fixture', now: () => now, redaction: true,
      runner: ({ id }) => {
        if (!Object.hasOwn(data, id)) return { code: 0, stdout: platform === 'darwin' ? '' : '{"items":[],"partial":false}' };
        return typeof data[id] === 'object' ? data[id] : { code: 0, stdout: data[id] };
      },
    });
    assert.equal(report.security.checks.length, 6);
    assert.equal(report.summary.safe, 6);
    assert.equal(report.startup.sources.length, platform === 'win32' ? 5 : 3);
    assert.ok(report.startup.sources.every(row => row.status === 'ok'));
    assert.ok(report.redacted);
  });
}
test('같은 포트를 여러 프로세스가 쓰더라도 공유 경로 두 가지의 건수와 목록이 같다', async () => {
  const rows = [{ address: '::', port: 23, pid: 501, process: 'First' }, { address: '::', port: 23, pid: 502, process: 'Second' }];
  const fixtures = { ports: JSON.stringify(rows) };
  const local = await win(fixtures), shared = await win(fixtures, { redaction: true });
  assert.equal(check(local, 'ports').status, 'risk');
  assert.equal(local.ports.length, 2);
  assert.equal(check(local, 'ports').details.count, 1);
  const a = v1Fixtures()[1];
  assert.deepEqual(auditV1.buildAuditReport(local, a, { now: stamp, redaction: true }),
    auditV1.buildAuditReport(shared, a, { now: stamp, redaction: true }));
});
