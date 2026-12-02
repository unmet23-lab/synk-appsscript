'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collectStartupAudit } = require('../src/pc-startup-audit.cjs');

// 모든 명령 결과와 파일 정보는 견본이다. 테스트 PC의 사용자 폴더나 OS 도구는 사용하지 않는다.
const output = (stdout, code = 0, stderr = '') => ({ code, stdout, stderr });
const json = value => output(JSON.stringify(value));

function assertNoStartupEntries(report) {
  assert.deepEqual(report.items, []);
  assert.ok(report.sources.every(source => source.status !== 'ok'));
}

test('지원하지 않는 운영체제에서는 명령을 실행하지 않는다', async () => {
  const calls = [];
  const report = await collectStartupAudit({
    platform: 'linux',
    runner(command) { calls.push(command); throw Error('unexpected'); },
  });
  assert.deepEqual(calls, []);
  assertNoStartupEntries(report);
});

test('Windows 명령 도구가 없을 때 정상적인 빈 목록으로 판단하지 않는다', async () => {
  const report = await collectStartupAudit({
    platform: 'win32',
    runner() { throw Object.assign(Error('not found'), { code: 'ENOENT' }); },
  });
  assert.ok(report.sources.length > 0);
  assertNoStartupEntries(report);
});

test('명령 뒤에 섞인 경고나 오류의 원문은 공유 결과에 싣지 않는다', async () => {
  const marker = 'PRIVATE-SAMPLE-PC';
  const report = await collectStartupAudit({
    platform: 'win32', redaction: true,
    runner: () => output('', 1, 'Access is denied: ' + marker),
  });
  assertNoStartupEntries(report);
  assert.ok(!JSON.stringify(report).includes(marker));
});

const winSources = ['run-user', 'run-machine', 'folder-user', 'folder-common', 'logon-tasks'];
function row(changes = {}) {
  return {
    key: '64:Sample', name: 'Sample',
    target: 'C:\\Program Files\\Sample\\app.exe',
    pathState: 'present', signature: 'verified', publisher: 'Example Software',
    systemPath: false, driverPath: false, enabled: true, ...changes,
  };
}

async function windows(replies = {}, settings = {}) {
  const calls = [];
  const options = {
    platform: 'win32',
    runner(command, limits) {
      calls.push(command);
      const reply = Object.hasOwn(replies, command.id) ? replies[command.id] : json({ items: [], partial: false });
      return typeof reply === 'function' ? reply(command, limits) : reply;
    },
    ...settings,
  };
  const report = await collectStartupAudit(options);
  assert.deepEqual(calls.map(c => c.id).sort(), [...winSources].sort());
  return { report, calls };
}

const batch = (items, partial = false) => json({ items, partial });
const scriptOf = command => command.input ?? command.args.at(-1);

test('예약 작업의 계정, 등록 파일, 비트 수가 불분명한 경우를 각각 보존한다', async () => {
  const reasons = ['com-context', 'com-registration', 'com-view'];
  const rows = reasons.map((targetReason, index) => row({
    key: 'task-' + index, name: 'PRIVATE-FIXTURE-' + index, target: null, pathState: 'unknown',
    signature: 'unknown', publisher: null, targetReason,
  }));
  const { report } = await windows({ 'logon-tasks': batch(rows) }, { redaction: true });
  assert.deepEqual(report.items.map(item => item.reason), reasons);
  assert.ok(report.items.every(item => item.status === 'unknown' && item.target === null));
  assert.equal(new Set(report.items.map(item => item.message)).size, reasons.length);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-FIXTURE/);
});

test('Windows에 전달하는 로그온 작업 명령줄은 인용과 끝문자를 포함해 32767자 이하다', async () => {
  const { calls } = await windows();
  const command = calls.find(call => call.id === 'logon-tasks');
  const quote = value => '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
  const serialized = [command.file, ...command.args].map(quote).join(' ');
  assert.ok(serialized.length + 1 <= 32767);
  assert.match(command.input, /Get-ScheduledTask/);
  assert.doesNotMatch(serialized, /Get-ScheduledTask/);
});

test('Run 등록만 현재 로그인한 사용자의 환경 변수 전체를 사용한다', async () => {
  const { calls } = await windows();
  const expanded = calls.filter(call => scriptOf(call).includes('::ExpandEnvironmentVariables('));
  assert.deepEqual(expanded.map(call => call.id).sort(), ['run-machine', 'run-user']);
  for (const call of expanded) assert.match(scriptOf(call), /RunTarget\s+\(\[Environment\]::ExpandEnvironmentVariables/);
});

test('로그온 작업의 시스템 변수는 Windows 폴더를 기준으로만 해석한다', async () => {
  const { calls } = await windows();
  const task = scriptOf(calls.find(call => call.id === 'logon-tasks'));
  assert.match(task, /GetFolderPath\(\s*'Windows'\s*,\s*'DoNotVerify'\s*\)/i);
  assert.doesNotMatch(task, /::ExpandEnvironmentVariables\(/i);
});

test('COM 동작을 실행하는 대신 등록된 클래스의 정보를 읽는다', async () => {
  const { calls } = await windows();
  const task = scriptOf(calls.find(call => call.id === 'logon-tasks'));
  assert.match(task, /MSFT_TaskComHandlerAction/);
  assert.match(task, /OpenSubKey\(['"]InprocServer32['"]\)/i);
  assert.doesNotMatch(task, /New-Object\s+-ComObject|GetTypeFromCLSID|::CreateInstance\s*\(/i);
});

test('예약 작업의 로컬 속성 조회는 미지원 오류에서만 기존 조회로 복구한다', async () => {
  const { calls } = await windows();
  const script = scriptOf(calls.find(call => call.id === 'logon-tasks'));
  assert.match(script, /Get-CimInstance -Namespace 'root\/Microsoft\/Windows\/TaskScheduler' -ClassName MSFT_ScheduledTask -Property TaskPath,TaskName,State,Triggers,Actions,Principal/);
  const fallback = script.slice(script.indexOf('catch [Microsoft.Management.Infrastructure.CimException]'), script.indexOf(':tasks foreach'));
  assert.match(fallback, /NativeErrorCode -notin '[^\n]+NoSuchProperty[^\n]+\{ throw \}/);
  assert.match(fallback, /Get-ScheduledTask/);
  assert.doesNotMatch(fallback, /AccessDenied|\bStatusCode\b/);
});

test('실행 이력은 로컬 예약 작업의 특정 이벤트와 세 속성으로 제한한다', async () => {
  const { calls } = await windows();
  const script = scriptOf(calls.find(call => call.id === 'logon-tasks'));
  const reader = script.slice(script.indexOf('function ReadTaskHistory'), script.indexOf('$principal=[Security.Principal'));
  assert.match(reader, /Microsoft-Windows-TaskScheduler\/Operational/);
  assert.match(reader, /EventID=129 and Version=0 and TimeCreated/);
  assert.match(reader, /Data\[@Name='TaskName'\]/);
  assert.match(reader, /Data\[@Name='Path'\]/);
  assert.match(reader, /Data\[@Name='ProcessID'\]/);
  assert.match(reader, /Select-Object -First 32/);
  assert.match(reader, /ElapsedMilliseconds -lt 350/);
  assert.doesNotMatch(reader, /\.ToXml\(|\.FormatDescription\(|\.SaveChanges\(|-ComputerName\b/);
});

test('모든 Windows 수집기가 서명을 검사한 파일 안에서만 실행기 이름을 읽는다', async () => {
  const { calls } = await windows();
  for (const call of calls) {
    const script = scriptOf(call);
    const identity = script.match(/function SignatureIdentity\b[\s\S]*?^\}/m)?.[0] ?? '';
    const resource = script.match(/function EmbeddedImageIdentity\b[\s\S]*?^\}/m)?.[0] ?? '';
    assert.match(identity, /EmbeddedImageIdentity \$stream/);
    assert.doesNotMatch(identity, /GetVersionInfo|GetFileName|EndsWith|\.mui\b/i);
    assert.match(script, /SignatureIdentity \$embedded \$stream/);
    assert.match(script, /SignatureIdentity \$result \$stream/);
    assert.match(resource, /VS_VERSION_INFO/);
    assert.match(resource, /StringFileInfo[\s\S]+OriginalFilename/);
    assert.doesNotMatch(resource, /GetVersionInfo|LoadLibrary|File\]::Open/);
  }
});

test('표준 사용자가 볼 수 있는 로그온 작업의 범위와 완전한 열람 실패를 구별한다', async () => {
  const { report } = await windows({ 'logon-tasks': json({ items: [row()], partial: false, limitedVisibility: true }) });
  const source = report.sources.find(s => s.id === 'logon-tasks');
  assert.deepEqual([source.status, source.reason], ['unknown', 'visibility']);
  assert.equal(report.items.length, 1);
});

test('표준 사용자가 볼 수 있는 작업도 모두 못 읽었다면 부분 수집을 우선한다', async () => {
  for (const data of [
    { items: [row()], partial: true, limitedVisibility: true },
    { items: [row(), null], partial: false, limitedVisibility: true },
  ]) {
    const { report } = await windows({ 'logon-tasks': json(data) });
    assert.equal(report.sources.find(s => s.id === 'logon-tasks').reason, 'partial');
    assert.equal(report.items.length, 1);
  }
});
const sourceStatus = (report, id) => report.sources.find(entry => entry.id === id)?.status;
async function single(changes, source = 'run-user', settings = {}) {
  const { report } = await windows({ [source]: batch([row(changes)]) }, settings);
  assert.equal(report.items.length, 1);
  return report.items[0];
}

test('다섯 Windows 원천을 각각 한 번 읽고, 빈 목록과 읽기 실패를 구분한다', async () => {
  const { report, calls } = await windows();
  assert.equal(report.platform, 'win32');
  assert.deepEqual(report.sources.map(s => s.id).sort(), [...winSources].sort());
  assert.ok(report.sources.every(s => s.status === 'ok'));
  assert.deepEqual(report.items, []);
  assert.ok(calls.every(c => /powershell(?:\.exe)?$/i.test(c.file)));
});

for (const source of winSources) {
  test(source + ' 등록 항목에는 해당 원천과 직접 확인할 위치가 있다', async () => {
    const item = await single({ key: 'same-key', name: '샘플 앱' }, source);
    assert.equal(item.source, source);
    assert.equal(item.name, '샘플 앱');
    assert.equal(item.pathState, 'present');
    assert.match(item.location, /[가-힣]/);
    assert.match(item.message, /[가-힣]/);
    assert.ok(item.id.length >= 16);
  });
}

test('같은 레지스트리 값 이름이 사용자와 컴퓨터에 있을 때 둘 다 보인다', async () => {
  const records = batch([row()]);
  const { report } = await windows({ 'run-user': records, 'run-machine': records });
  assert.equal(report.items.length, 2);
  assert.equal(new Set(report.items.map(item => item.id)).size, 2);
});

test('32비트와 64비트 레지스트리에 이름이 같은 항목이 있어도 합치지 않는다', async () => {
  const { report } = await windows({
    'run-machine': batch([row({ key: '32:Sample' }), row({ key: '64:Sample' })]),
  });
  assert.equal(new Set(report.items.map(item => item.id)).size, 2);
});

test('하나의 로그온 작업에 있는 서로 다른 실행 동작을 구분한다', async () => {
  const { report } = await windows({
    'logon-tasks': batch([row({ key: '\\Vendor\\Job#0' }), row({ key: '\\Vendor\\Job#1' })]),
  });
  assert.equal(new Set(report.items.map(item => item.id)).size, 2);
});

test('Windows 등록 키의 대소문자는 스냅숏 식별자를 바꾸지 않는다', async () => {
  const before = await single({ key: '64:Sample' });
  const after = await single({ key: '64:SAMPLE' });
  assert.equal(before.id, after.id);
});

test('대상 파일이 다른 판으로 교체돼도 기존 등록의 스냅숏 식별자를 유지한다', async () => {
  const before = await single({ target: 'C:\\Apps\\app-v1.exe' });
  const after = await single({ target: 'C:\\Apps\\app-v2.exe', publisher: 'Example v2' });
  assert.equal(before.id, after.id);
});

test('검증된 일반 앱에는 게시자와 서명 확인 상태가 남는다', async () => {
  const item = await single({});
  assert.equal(item.signature, 'verified');
  assert.equal(item.publisher, 'Example Software');
  assert.equal(item.status, 'ok');
  assert.notEqual(item.impact, 'protected');
});

test('지워진 바로가기 대상은 주의로, 예상 부팅 영향은 낮게 표시한다', async () => {
  const item = await single({ key: 'old.lnk', pathState: 'missing', signature: 'unknown', publisher: null }, 'folder-common');
  assert.equal(item.pathState, 'missing');
  assert.equal(item.status, 'warn');
  assert.equal(item.impact, 'low');
});

test('대상 파일에 접근할 수 없는 경우 삭제된 파일로 표시하지 않는다', async () => {
  const item = await single({ pathState: 'unknown', signature: 'unknown', publisher: null });
  assert.equal(item.pathState, 'unknown');
  assert.equal(item.status, 'unknown');
});

test('등록은 있지만 명확한 실행 파일이 없으면 항목을 보존한다', async () => {
  const item = await single({ target: null, pathState: 'unknown', signature: 'unknown', publisher: null }, 'logon-tasks');
  assert.equal(item.pathState, 'unknown');
  assert.equal(item.status, 'unknown');
  assert.notEqual(item.impact, 'protected');
});

test('긴 절대 경로 끝에 있는 실행기의 서명을 하위 프로그램에 돌리지 않는다', async () => {
  const target = 'C:/' + ('subdirectory/'.repeat(90)) + 'cmd.exe';
  const item = await single({ target });
  assert.deepEqual([item.target, item.signatureScope, item.reason], [target, 'launcher', 'indirect-target']);
});

for (const base of ['renamed.exe', 'renamed.bin', 'renamed.com', 'renamed.scr', 'renamed']) {
  test(base + '로 이름을 바꾼 실행기의 서명을 하위 파일에 붙이지 않는다', async () => {
    const item = await single({ target: 'C:/Fixtures/' + base, isLauncher: true });
    assert.deepEqual([item.signature, item.reason, item.signatureScope, item.status, item.protected],
      ['verified', 'indirect-target', 'launcher', 'unknown', false]);
  });
}

test('서명된 파일 안에서 원래 이름을 읽지 못하면 게시자와 판정 사유를 따로 보존한다', async () => {
  const { report } = await windows({ 'run-user': batch([row({ identityUncertain: true })]) });
  const [item] = report.items;
  assert.deepEqual([item.signature, item.publisher, item.status, item.reason, item.signatureScope],
    ['verified', 'Example Software', 'unknown', 'launcher-identity-unavailable', undefined]);
  assert.deepEqual(report.unknownReasons, { 'launcher-identity-unavailable': 1 });
  assert.match(item.message, /[가-힣]/);
});

test('보호 프로그램 이름과 게시자가 같아도 실행 파일의 종류가 불분명하면 보호로 판정하지 않는다', async () => {
  const item = await single({ target: 'C:\\Windows\\System32\\SecurityHealthSystray.exe',
    publisher: 'Microsoft Corporation', systemPath: true, identityUncertain: true });
  assert.deepEqual([item.signature, item.reason, item.protected, item.status],
    ['verified', 'launcher-identity-unavailable', false, 'unknown']);
});

test('직접 시작하도록 등록된 라이브러리와 구성 요소로 등록된 라이브러리를 구별한다', async () => {
  const fields = { target: 'C:/Fixtures/component.bin', isLibrary: true };
  const direct = await single(fields);
  const component = await single({ ...fields, targetReason: 'com-handler' }, 'logon-tasks');
  const entrypoint = await single({ ...fields, targetReason: 'dll-entrypoint' }, 'logon-tasks');
  assert.deepEqual([direct.status, direct.reason], ['unknown', 'launcher-identity-unavailable']);
  assert.deepEqual([component.status, component.signature], ['ok', 'verified']);
  assert.deepEqual([entrypoint.status, entrypoint.reason, entrypoint.signatureScope],
    ['unknown', 'dll-entrypoint-unchecked', 'registered-library']);
});

for (const [label, registration, expected, why, verified, overrides = {}, source = 'logon-tasks'] of [
  ['고정 등록', 'dll-entrypoint-verified', 'ok', null, true],
  ['환경 변수 등록', 'dll-environment-cache', 'unknown', 'dll-environment-cache', true],
  ['환경 경로와 함수 미확인', 'dll-environment-unchecked', 'unknown', 'dll-environment-unchecked', false],
  ['다른 함수의 캐시 결과', 'dll-entrypoint', 'unknown', 'dll-entrypoint-unchecked', false, { registeredExport: true }],
  ['환경 경로에서 다른 함수의 캐시 결과', 'dll-environment-unchecked', 'unknown', 'dll-environment-unchecked', false, { registeredExport: true }],
  ['환경 경로의 후보 파일이 사라짐', 'dll-environment-cache', 'unknown', 'system-variable', false, { pathState: 'missing' }],
  ['환경 후보 파일의 상태 변경', 'dll-environment-unchecked', 'unknown', 'system-variable', false, { pathState: 'unknown' }],
  ['고정 등록 파일이 사라짐', 'dll-entrypoint-verified', 'warn', null, false, { pathState: 'missing' }],
  ['고정 등록 파일 상태 미확인', 'dll-entrypoint', 'unknown', 'path-unavailable', false, { pathState: 'unknown' }],
  ['내보내기 검사 미완료', 'dll-entrypoint', 'unknown', 'dll-entrypoint-unchecked', false],
  ['다른 시작 위치', 'dll-entrypoint-verified', 'unknown', 'dll-entrypoint-unchecked', false, {}, 'run-machine'],
  ['DLL 여부 미확인', 'dll-entrypoint-verified', 'unknown', 'dll-entrypoint-unchecked', false, { isLibrary: undefined }],
  ['파일 종류 불명', 'dll-entrypoint-verified', 'unknown', 'launcher-identity-unavailable', false, { identityUncertain: true }],
  ['다른 확장자', 'dll-entrypoint-verified', 'unknown', 'dll-entrypoint-unchecked', false, { target: 'C:/Fixture/one.bin' }],
  ['서명 검증 실패', 'dll-entrypoint-verified', 'risk', null, false, { signature: 'invalid' }],
]) {
  test('DLL 내보내기 근거를 등록과 파일 상태에 맞게 보존한다 (' + label + ')', async () => {
    const input = row({ target: 'C:/Windows/System32/PRIVATE-LIBRARY.dll', isLibrary: true, targetReason: registration, ...overrides });
    const { report } = await windows({ [source]: batch([input]) }, { redaction: true });
    const [item] = report.items;
    assert.deepEqual([item.status, item.reason, item.entryPoint === 'verified'], [expected, why, verified]);
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-LIBRARY/);
    if (item.pathState === 'present') assert.equal(item.signatureScope, 'registered-library');
    else {
      assert.equal(item.signature, 'unknown');
      assert.equal(Object.hasOwn(item, 'signatureScope'), false);
    }
  });
}

test('등록 함수 검사는 서명과 같은 핸들을 쓰고 양쪽 파일을 대조한 뒤 결과를 전달한다', async () => {
  const { calls } = await windows();
  const command = scriptOf(calls.find(call => call.id === 'logon-tasks'));
  const parser = command.match(/function TestRegisteredExport\b[\s\S]*?^\}/m)[0];
  assert.match(command, /TestRegisteredExport \$stream \$entry \$machine/);
  assert.match(command, /\$script:dllExports\[\$key\]=FileSignature \$file \$entry \$machine/);
  assert.match(command, /\$cache\[\$file\]=\$script:dllExports\[\$key\]/);
  assert.match(command, /\$key=\[string\]\$machine\+\[char\]0\+\$file\+\[char\]0\+\$entry/);
  assert.match(command, /\$script:dllExports\.Count -lt 32/);
  assert.match(command, /if \(\$dll\.entryVerified -and \$dll\.knownHosts\)[\s\S]*?'dll-environment-cache'[\s\S]*?'dll-entrypoint-verified'/);
  assert.doesNotMatch(parser, /::Open|LoadLibrary|CreateInstance|GetProcAddress|WriteBytes/);
  assert.match(parser, /-gt 256KB[\s\S]*?-gt 2MB/);
});

// 기본 단위 시험은 셸을 쓰지 않는다. SOLIO_NATIVE_PE_TEST=1일 때만 합성 바이트 배열을 Windows PowerShell에 전달한다.
if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  function runNativeFixture(input) {
    const { spawnSync } = require('node:child_process');
    const { powershellCommand } = require('../src/pc-audit-report.cjs');
    const cmd = powershellCommand('fixture', input, { viaStdin: true });
    const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(result.status, 0);
    return JSON.parse(result.stdout);
  }

  test('VBS는 정해진 바이트 인코딩과 인수 없는 고정 경로 하나만 해석한다', async () => {
    const { calls } = await windows();
    const cmd = scriptOf(calls.find(c => c.id === 'folder-user'));
    const parser = cmd.match(/function LiteralVbsExecutable\b[\s\S]*?^}/m)[0];
    const call = 'CreateObject("WScript.Shell").Run ';
    const clean = call + '"""C:\\Fixture App\\demo.exe""", 0, False';
    const signed = clean + "\r\n'' SIG '' Begin signature block\r\n'' SIG '' Zml4dHVyZQ==\r\n'' SIG '' End signature block\r\n";
    const accepted = [
      [Buffer.from("' ordinary comment\r\n  \r\n"+clean+'\n'), 'C:\\Fixture App\\demo.exe'],
      [Buffer.from(call+'"D:\\Fixture\\demo.exe"'), 'D:\\Fixture\\demo.exe'],
      [Buffer.from(signed), 'C:\\Fixture App\\demo.exe'],
      [Buffer.from('\ufeff'+signed, 'utf16le'), 'C:\\Fixture App\\demo.exe'],
      [Buffer.from('\ufeff'+call+'"""D:\\견본\\앱.exe""", 1, True', 'utf16le'), 'D:\\견본\\앱.exe'],
    ];
    const rejected = [clean+' : x', clean+'\n'+clean, "'@directive\n"+clean, clean.replace('demo.exe', 'demo.exe --x'),
      call+'"C:\\Fixture App\\demo.exe"', call+'"""%TEMP%\\demo.exe"""', call+'"""\\\\server\\share\\demo.exe"""',
      call+'"""D:\\bin\\..\\demo.exe"""', call+'"""D:\\bin~1\\demo.exe"""', call+'"""D:\\aux\\demo.exe"""',
      call+'"""D:\\bin\\demo.exe:extra"""', call+'"""C:\\Apps\\demo.exe""" & suffix', 'Option Explicit\n'+clean,
      ' '.repeat(8200)+clean, clean+'\0', clean+' _\nnext', '\ufeff'+clean, signed+clean, signed.replace('Zml4dHVyZQ==', 'x?')];
    if (process.arch === 'x64' || process.arch === 'arm64') rejected.push(call+'"""C:\\Windows\\System32\\demo.exe"""');
    const cases = [...accepted, ...rejected.map(s => [Buffer.from(s), null]),
      [Buffer.concat([Buffer.from([255,254,0]), Buffer.from(clean,'utf16le')]), null]];
    const data = JSON.stringify(cases.map(([buffer]) => buffer.toString('base64')));
    const actual = runNativeFixture(parser + '\n$cases=ConvertFrom-Json \'' + data + '\'\n' +
      '$answers=[Collections.Generic.List[object]]::new()\nforeach($s in $cases){$answers.Add((LiteralVbsExecutable ([Convert]::FromBase64String($s))))}\n' +
      'ConvertTo-Json -Compress -InputObject $answers');
    assert.deepEqual(actual, cases.map(([, target]) => target));
  });

  test('VBS의 자식이 NT와 Win32에서 모두 사라진 경우만 누락으로 보고 서명은 열린 핸들로 확인한다', async () => {
    const { calls } = await windows();
    const cmd = scriptOf(calls.find(c => c.id === 'folder-user'));
    const helper = cmd.match(/function ReadStartupVbs\b[\s\S]*?^}/m)[0];
    const mock = `
function LiteralVbsExecutable($bytes) { return 'C:\\Fixture\\target.exe' }
function ReferenceNativeType { return 1 }
function ReferenceFile($p,[ref]$missing) {
  if ($p -eq 'wrapper' -or $mode -in 'invalid','verified','unidentified','unsigned') {
    return [IO.MemoryStream]::new([byte[]]@(1,2,3))
  }
  if ($null -ne $missing) { $missing.Value=$mode -ne 'denied' }
  return $null
}
function LocalPathState($p) { if ($mode -eq 'absent') { return 'missing' } elseif ($mode -eq 'case-difference') { return 'present' } else { return 'unknown' } }
function FileSignature($p,$entry,$bits,$stream) {
  if (!$stream -or !$stream.CanRead) { throw 'fixture handle' }
  $s=if ($p -eq 'wrapper') { 'unknown' } elseif ($mode -eq 'invalid') { 'invalid' } elseif ($mode -eq 'unsigned') { 'unknown' } else { 'verified' }
  return @{signature=$s;publisher='Fixture';isLibrary=$false;isLauncher=$false;identityUncertain=$mode -eq 'unidentified'}
}
$answers=[Collections.Generic.List[object]]::new()
foreach ($mode in 'absent','case-difference','linked','denied','invalid','verified','unidentified','unsigned') {
  $row=@{}
  $owner=$null
  $answers.Add((ReadStartupVbs 'wrapper' $row ([ref]$owner)))
}
ConvertTo-Json -Compress -InputObject $answers`;
    assert.deepEqual(runNativeFixture(helper + '\n' + mock),
      ['missing', 'unavailable', 'unavailable', 'unavailable', 'invalid-signature', 'verified-signature', 'present', 'present']);
  });

  test('고정 VBS는 잠근 부모를 한 번만 검증하고 다른 VBS는 기존 서명 검사를 쓴다', async () => {
    const { calls } = await windows();
    const cmd = scriptOf(calls.find(c => c.id === 'folder-user'));
    assert.match(cmd, /-startupVbs:\(\$ext -ieq '\.vbs'\)/);
    const add = cmd.match(/function AddEntry\b[\s\S]*?^}/m)[0];
    const vbs = cmd.match(/function ReadStartupVbs\b[\s\S]*?^}/m)[0];
    const mock = String.raw`
$parent='C:\Fixture\wrapper.vbs'
$child='D:\Fixture\child.exe'
function ReferenceNativeType { return 1 }
function LocalPathState($path) { return 'present' }
function ReferenceFile($path) {
  if ($path -eq $parent -and $mode -eq 'denied') { return $null }
  $size=if ($mode -eq 'large') { 65537 } else { 1 }
  return [IO.MemoryStream]::new([byte[]]::new($size))
}
function LiteralVbsExecutable($bytes) { if ($mode -ne 'dynamic') { return $child } }
function FileSignature($path,$entry,$bits,$stream) {
  if ($path -eq $child) {
    if (!$stream.CanRead) { throw 'child handle' }
    return @{signature='unknown'}
  }
  if ($null -ne $stream) {
    if (!$stream.CanRead) { throw 'parent handle' }
    $script:locked++
    return @{signature='invalid'}
  }
  $script:ordinary++
  return @{signature='verified'; publisher='Fixture'}
}
$answers=foreach ($mode in 'fixed','cached','dynamic','large','denied') {
  $cache=@{}; $items=[Collections.Generic.List[object]]::new()
  $script:locked=$script:ordinary=0
  if ($mode -eq 'cached') { $cache[$parent]=@{signature='verified';publisher='Earlier'} }
  AddEntry 'wrapper' 'wrapper' $parent $null -startupVbs
  $item=$items[0]
  @{locked=$script:locked; ordinary=$script:ordinary; signature=$item.signature; child=$item.scriptExecutable; cached=$cache[$parent].publisher}
}
ConvertTo-Json -Compress -InputObject $answers`;
    const [fixed, cached, ...others] = runNativeFixture([add, vbs, mock].join('\n'));
    assert.deepEqual(fixed, { locked: 1, ordinary: 0, signature: 'invalid', child: 'present', cached: null });
    assert.deepEqual(cached, { ...fixed, cached: 'Earlier' });
    for (const row of others) {
      assert.deepEqual(row, { locked: 0, ordinary: 1, signature: 'verified', child: null, cached: 'Fixture' });
    }
  });

  test('두 비트 수의 합성 PE 파일로 내보내기 검사 자체와 경계를 검증한다', async () => {
    const { calls } = await windows();
    const script = scriptOf(calls.find(call => call.id === 'logon-tasks'));
    const parser = script.match(/function TestRegisteredExport\b[\s\S]*?^\}/m)[0];
    function fixture(machine, kind) {
      const buffer = Buffer.alloc(1536);
      const word = (at, value) => buffer.writeUInt16LE(value, at);
      const dword = (at, value) => buffer.writeUInt32LE(value, at);
      const pe = 128, opt = pe + 24, optSize = machine === 0x8664 ? 240 : 224;
      const directory = opt + optSize - 128, sections = opt + optSize;
      word(0, 0x5a4d); dword(60, pe); dword(pe, 0x4550); word(pe + 4, machine);
      word(pe + 6, 2); word(pe + 20, optSize); word(pe + 22, kind === 'exe' ? 2 : 0x2002);
      word(opt, optSize === 240 ? 0x20b : 0x10b);
      dword(opt + 56, 0x3000); dword(opt + 60, 512); dword(directory - 4, 16);
      dword(directory, 0x2000); dword(directory + 4, kind === 'oversize' ? 300000 : 224);
      if (kind === 'certificate-overlap') { dword(directory + 32, 1024); dword(directory + 36, 224); }
      function section(at, address, offset, flags) {
        dword(at + 8, 512); dword(at + 12, address); dword(at + 16, 512);
        dword(at + 20, offset); dword(at + 36, flags);
      }
      section(sections, 0x1000, 512, kind === 'data' ? 0x40000040 : 0x60000020);
      section(sections + 40, 0x2000, 1024, 0x40000040);
      const exp = 1024, names = ['Middle', kind === 'suffix' ? 'SampleW' : kind === 'duplicate' ? 'Sample' : 'Zulu'];
      names.splice(1, 0, kind === 'case' ? 'sample' : 'Sample');
      dword(exp + 20, 3); dword(exp + 24, 3); dword(exp + 28, 0x2028);
      dword(exp + 32, 0x2038); dword(exp + 36, 0x2048);
      for (const [i, name] of names.entries()) {
        dword(exp + 40 + 4 * i, kind === 'forward' ? 0x20c0 : 0x1004);
        dword(exp + 56 + 4 * i, kind === 'bad-name' ? 0x1000 : 0x2060 + 20 * i);
        word(exp + 72 + 2 * i, kind === 'bad-ordinal' ? 7 : i);
        buffer.write(name, exp + 96 + 20 * i, 'ascii');
      }
      return kind === 'short' ? buffer.subarray(0, 1050) : buffer;
    }
    const cases = [];
    for (const machine of [0x14c, 0x8664]) {
      for (const kind of ['ok','case','suffix','duplicate','forward','data','exe','oversize','certificate-overlap','bad-name','bad-ordinal','wrong-machine','short']) {
        const expectedMachine = kind === 'wrong-machine' ? (machine === 0x14c ? 0x8664 : 0x14c) : machine;
        cases.push({ machine: expectedMachine, bytes: fixture(machine, kind).toString('base64'), expected: kind === 'ok' });
      }
    }
    const input = parser + "\n$values=@(foreach ($c in (ConvertFrom-Json '" + JSON.stringify(cases) + "')) {\n"
      + "  $stream=[IO.MemoryStream]::new([Convert]::FromBase64String($c.bytes))\n"
      + "  try { (TestRegisteredExport $stream 'Sample' $c.machine) -eq $c.expected } finally { $stream.Dispose() }\n"
      + "}); ConvertTo-Json -InputObject $values -Compress";
    assert.deepEqual(runNativeFixture(input), cases.map(() => true));
  });

  test('두 함수를 번갈아 등록해도 첫 확인을 재사용하고 대소문자와 검사 한도를 지킨다', async () => {
    const { calls } = await windows();
    const script = scriptOf(calls.find(call => call.id === 'logon-tasks'));
    const taskDll = script.match(/function TaskDllEntrypoint\b[\s\S]*?^\}/m)[0]
      .replace('[Runtime.InteropServices.RuntimeInformation]::OSArchitecture', "'X64'")
      .replace('[Environment]::Is64BitProcess', '$true');
    const helpers = ['TaskFilePath', 'AddEntry', 'TaskTarget'].map(name =>
      script.match(new RegExp('function ' + name + '\\b[\\s\\S]*?^\\}', 'm'))[0]).join('\n');
    const setup = String.raw`
$cache=[Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
$win='C:\Fixture\Windows'; $launcher=$win+'\System32\rundll32.exe'; $dll=$win+'\System32\fixture.dll'
$script:hostCalls=0; $script:moduleCalls=0
$items=[Collections.Generic.List[object]]::new()
function TaskSid($userId,$sid) { return 'fixture' }
function RegisteredTaskEnvironment($sid,$current,$folder) { return $true }
function PythonScriptTarget($file,$text) { return $null }
function LocalPathState($file,[ref]$failure) {
  if ($null -ne $failure -and $script:finalState) {
    if ($script:finalState -eq 'denied') { $failure.Value='path-access'; return 'unknown' }
    return $script:finalState
  }
  return 'present'
}
function FileSignature($file,$entry,$machine) {
  if ($entry) {
    $script:moduleCalls++
    $expected=if ($file -like '*\SysWOW64\*') { 0x14c } else { 0x8664 }
    return @{signature='verified';publisher=('Publisher '+$entry);certificate='library-cert';isLibrary=$true;
      registeredExport=($machine -eq $expected -and $entry -cne 'alpha')}
  }
  $script:hostCalls++
  return @{signature='verified';publisher='Microsoft Windows';certificate='host-cert';isDllLauncher=$true}
}
function Check($name) {
  $found=TaskDllEntrypoint $launcher ($dll+','+$name) $win
  return $found.entryVerified -eq $true -and $cache[$dll].publisher -ceq ('Publisher '+$name)
}
function CollectRow($key,$exe,$arguments,$finalState) {
  $task=@{Principal=@{}}
  $action=@{CimClass=@{CimClassName='MSFT_TaskExecAction'};Execute=$exe;Arguments=$arguments}
  $target=TaskTarget $task $action $win 'fixture' $null $true
  $script:finalState=$finalState
  AddEntry $key $key $target.path $true $target.reason $target.evidence
  $script:finalState=$null
  return $items[$items.Count-1]
}`;
    const cases = String.raw`
$alternating=@(0..23 | ForEach-Object { $name=if ($_ % 2) {'Beta'} else {'Alpha'}; Check $name })
$afterRepeated=$script:moduleCalls
$lower=Check 'alpha'; $lowerSnapshot=$cache[$dll].publisher -ceq 'Publisher alpha'
0..12 | ForEach-Object { $null=Check ('Extra'+$_) }
$beforeLimit=$script:moduleCalls
$overflow=Check 'OverLimit'; $afterLimit=$script:moduleCalls
$stalePositive=[bool]$cache[$dll].registeredExport
$rows=@(
  CollectRow 'fixed' $launcher ($dll+',OverLimit')
  CollectRow 'variable' '%SystemRoot%\System32\rundll32.exe' '%windir%\System32\fixture.dll,OverLimit'
  CollectRow 'other' '%Unsupported%\System32\rundll32.exe' ($dll+',Alpha')
  CollectRow 'confirmed' $launcher ($dll+',Alpha')
  CollectRow 'removed' $launcher '%windir%\System32\fixture.dll,Alpha' 'missing'
  CollectRow 'directory' $launcher '%windir%\System32\fixture.dll,OverLimit' 'directory'
  CollectRow 'denied' $launcher '%windir%\System32\fixture.dll,Alpha' 'denied'
)
$rejected=@('%Unsupported%\a.dll','%SystemRoot%\%Unsupported%\a.dll','C:\Fixture\%Unsupported%\a.dll')
$allRejected=@($rejected | Where-Object { $null -ne (TaskFilePath $_ $win) }).Count -eq 0
$again=Check 'Alpha'; $againLower=Check 'alpha'; $last=Check 'Beta'
@{allRepeated=($alternating -notcontains $false);afterRepeated=$afterRepeated;lower=$lower;lowerSnapshot=$lowerSnapshot;
  beforeLimit=$beforeLimit;afterLimit=$afterLimit;overflow=$overflow;again=$again;againLower=$againLower;last=$last;
  total=$script:moduleCalls;hostCalls=$script:hostCalls;cacheSize=$script:dllExports.Count;
  stalePositive=$stalePositive;allRejected=$allRejected;rows=$rows} | ConvertTo-Json -Depth 5 -Compress`;
    const { rows, ...counters } = runNativeFixture([setup, helpers, taskDll, cases].join('\n'));
    assert.deepEqual(counters, {
      allRepeated: true, afterRepeated: 4, lower: false, lowerSnapshot: true, beforeLimit: 32, afterLimit: 32,
      overflow: false, again: true, againLower: false, last: true, total: 32, hostCalls: 2, cacheSize: 32,
      stalePositive: true, allRejected: true,
    });
    const { report } = await windows({ 'logon-tasks': batch(rows) }, { redaction: true });
    assert.deepEqual(report.items.map(item => [item.status, item.reason, item.entryPoint]), [
      ['unknown', 'dll-entrypoint-unchecked', undefined], ['unknown', 'dll-environment-unchecked', undefined],
      ['unknown', 'other-variable', undefined], ['ok', null, 'verified'],
      ['unknown', 'system-variable', undefined], ['unknown', 'system-variable', undefined],
      ['unknown', 'path-access', undefined],
    ]);
    assert.ok(report.items.slice(0, 2).every(item => item.signatureScope === 'registered-library'));
    assert.ok(report.items.slice(4).every(item => item.pathState === 'unknown' && item.signature === 'unknown' && !item.signatureScope));
  });
}

test('원래 이름이 누락된 파일도 명시적으로 등록된 실행기면 간접 실행 사유를 표시한다', async () => {
  const item = await single({ target: 'C:/Fixtures/cmd.exe', identityUncertain: true });
  assert.deepEqual([item.reason, item.signatureScope, item.status], ['indirect-target', 'launcher', 'unknown']);
});

test('Python의 별도 빌드와 디버그 실행기에도 하위 파일의 게시자를 붙이지 않는다', async () => {
  for (const base of ['python3.13t.exe', 'pythonw3.13t_d.exe']) {
    const item = await single({ target: 'C:/Fixtures/' + base });
    assert.equal(item.signatureScope, 'launcher');
    assert.equal(item.reason, 'indirect-target');
  }
});

test('두 직접 등록의 서명이 일치하면 하나의 실행 경로나 게시자 이름을 추정하지 않는다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: true };
  const item = await single({ target: null, targetReason: 'com-views-verified', evidence }, 'logon-tasks');
  assert.deepEqual([item.status, item.signature, item.signatureScope], ['ok', 'verified', 'registered-views']);
  assert.deepEqual([item.target, item.publisher, item.pathState, item.protected], [null, null, 'unknown', false]);
  assert.deepEqual(item.evidence, evidence);
});

test('직접 등록된 두 파일의 인증서가 달라도 각각의 서명 검증 결과는 보존한다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: null };
  const item = await single({ target: null, targetReason: 'com-views-signed', evidence }, 'logon-tasks');
  assert.deepEqual([item.status, item.signature, item.publisher, item.signatureScope], ['ok', 'verified', null, 'registered-views']);
  assert.deepEqual(item.evidence, evidence);
  assert.doesNotMatch(item.message, /게시자가 같습니다/);
});

test('한쪽 보기에만 파일이 등록된 경우 그 파일의 서명만으로 등록 전체를 양호로 보지 않는다', async () => {
  const evidence = { registeredViews: 1, verifiedViews: 1, samePublisher: null };
  const item = await single({ target: null, targetReason: 'com-single-view', evidence }, 'logon-tasks');
  assert.deepEqual([item.status, item.signature, item.reason, item.evidence], ['unknown', 'unknown', 'com-single-view', evidence]);
});

test('확인한 파일 수와 맞지 않는 단일 보기·복수 보기 결과는 판정을 보류한다', async () => {
  const entries = [
    { targetReason: 'com-single-view', evidence: { registeredViews: 2, verifiedViews: 2, samePublisher: null } },
    { targetReason: 'com-views-signed', evidence: { registeredViews: 2, verifiedViews: 1, samePublisher: null } },
  ];
  for (const entry of entries) {
    const item = await single({ ...entry, target: null }, 'logon-tasks');
    assert.deepEqual([item.status, item.signature, item.reason], ['unknown', 'unknown', 'com-view']);
  }
});

test('꺼진 그룹 작업에서 확인한 파일 후보는 설정을 보존하고 실제 사용될 경로로 승격하지 않는다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: true };
  const item = await single({ enabled: false, target: null, targetReason: 'com-context', evidence }, 'logon-tasks');
  assert.deepEqual([item.enabled, item.impact, item.status, item.reason, item.evidence], [false, 'low', 'unknown', 'com-context', evidence]);
});

test('위임된 앱 등록에 서명된 파일이 둘 있어도 실제 실행 대상의 게시자는 미확인이다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: true };
  const item = await single({ target: null, targetReason: 'com-delegated', evidence }, 'logon-tasks');
  assert.deepEqual([item.status, item.reason, item.signature, item.publisher, item.evidence], ['unknown', 'com-delegated', 'unknown', null, evidence]);
});

for (const [why, value] of [
  ['한 파일만 검증됨', { registeredViews: 2, verifiedViews: 1, samePublisher: true }],
  ['인증서가 다름', { registeredViews: 2, verifiedViews: 2, samePublisher: null }],
  ['잘못된 수', { registeredViews: 1, verifiedViews: 2, samePublisher: true }],
]) {
  test('두 등록이 모두 확인됐다는 표지만으로 판정을 높이지 않는다 (' + why + ')', async () => {
    const item = await single({ target: null, targetReason: 'com-views-verified', evidence: value }, 'logon-tasks');
    assert.deepEqual([item.status, item.signature, item.reason], ['unknown', 'unknown', 'com-view']);
  });
}

test('두 후보의 서명이 같아도 등록이 환경 변수에 달렸다면 판정을 보류한다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: true };
  const item = await single({ target: null, targetReason: 'com-context', evidence }, 'logon-tasks');
  assert.deepEqual([item.status, item.reason, item.evidence], ['unknown', 'com-context', evidence]);
});

test('로컬과 공유 보고서에 확인된 후보 파일과 실제 로그인에서 모르는 점을 함께 표시한다', async () => {
  const { buildAuditReport } = require('../src/pc-audit-report.cjs');
  const security = { platform: 'win32', checks: [], ports: [] };
  const cases = [
    ['com-context', 2, /파일 2개의 서명/, /계정/],
    ['com-delegated', 1, /파일 1개의 서명/, /실제로 사용할 파일/],
    ['com-view', 1, /파일 1개의 서명/, /실행 환경/],
    ['system-variable', 0, /현재 설정이 가리키는 파일의 서명을 확인/, /로그인할 때/],
  ];
  const inputs = cases.map(([reason, count], i) => row({ key: 'fixture-' + i, targetReason: reason,
    ...(count && { target: null, evidence: { registeredViews: 2, verifiedViews: count, path: 'PRIVATE-FILE' } }) }));
  const { report } = await windows({ 'logon-tasks': batch(inputs) });
  for (const redaction of [false, true]) {
    const items = buildAuditReport(security, report, { redaction }).startup.items;
    for (const [i, item] of items.entries()) {
      assert.equal(item.status, 'unknown');
      assert.match(item.message, cases[i][2]);
      assert.match(item.message, cases[i][3]);
      assert.doesNotMatch(item.message, /PRIVATE-FILE/);
    }
  }
});

test('공유본에서 파일이나 유효한 등록 근거가 사라지면 서명 확인 문구도 거둔다', async () => {
  const { buildAuditReport } = require('../src/pc-audit-report.cjs');
  const security = { platform: 'win32', checks: [], ports: [] };
  const { report } = await windows({ 'logon-tasks': batch([row({ targetReason: 'system-variable' })]) });
  const base = report.items[0];
  report.items = [
    { ...base, pathState: 'missing', message: 'PRIVATE-MESSAGE' },
    { ...base, signature: 'unknown' },
    { ...base, reason: 'com-single-view', evidence: { registeredViews: 1, verifiedViews: 2 } },
  ];
  const items = buildAuditReport(security, report, { redaction: true }).startup.items;
  assert.deepEqual(items.map(item => item.reason), ['system-variable', 'task-environment-cache', 'com-view']);
  for (const item of items) assert.doesNotMatch(item.message, /서명.*확인했습니다|PRIVATE-MESSAGE/);
});

test('스크립트가 있으면 해석기의 서명을 상속하지 않고, 파일이 사라졌으면 주의를 표시한다', async () => {
  const fields = { target: 'C:/Fixtures/task.py', targetReason: 'python-script' };
  const present = await single(fields, 'logon-tasks');
  const missing = await single({ ...fields, pathState: 'missing' }, 'logon-tasks');
  assert.deepEqual([present.pathState, present.signature, present.publisher, present.reason],
    ['present', 'unknown', null, 'script-publisher-unverified']);
  assert.deepEqual([missing.pathState, missing.status], ['missing', 'warn']);
});

test('서명이 확인된 실행기와 현재 환경의 후보 파일을 최종 실행 대상과 구별한다', async () => {
  const launcher = await single({ target: 'C:/Apps/cmd.exe' });
  const candidate = await single({ targetReason: 'system-variable' }, 'logon-tasks');
  assert.deepEqual([launcher.signatureScope, candidate.signatureScope], ['launcher', 'current-environment-file']);
});

test('서명이 확인된 보호 프로그램도 로그인 시작이 꺼져 있으면 해당 설정을 안내한다', async () => {
  const item = await single({ target: 'C:/Windows/System32/SecurityHealthSystray.exe'.replaceAll('/', '\\'),
    publisher: 'Microsoft Corporation', systemPath: true, enabled: false }, 'logon-tasks');
  assert.deepEqual([item.protected, item.status, item.impact], [true, 'warn', 'protected']);
  assert.match(item.message, /로그인할 때 시작하지 않/);
});

test('서명을 확인할 수 없을 때 서명 없는 파일이라고 단정하지 않는다', async () => {
  const item = await single({ signature: 'unknown', publisher: null });
  assert.equal(item.signature, 'unknown');
  assert.equal(item.status, 'unknown');
});

test('서명이 없는 파일은 점검할 대상으로 남긴다', async () => {
  const item = await single({ signature: 'unsigned', publisher: null });
  assert.equal(item.signature, 'unsigned');
  assert.equal(item.status, 'warn');
});

for (const exe of ['node.exe', 'pythonw.exe', 'python3.12.exe', 'msiexec.exe', 'dllhost.exe', 'pyw.exe', 'javaw.exe']) {
  test(exe + '의 정상 서명만으로 하위 작업의 게시자를 확인했다고 하지 않는다', async () => {
    const item = await single({ target: 'C:/Example/' + exe });
    assert.equal(item.signature, 'verified');
    assert.equal(item.status, 'unknown');
    assert.equal(item.reason, 'indirect-target');
    assert.equal(item.protected, false);
  });
}

for (const signature of ['verified','invalid','unknown']) {
  test('예약 작업의 환경이 다를 수 있으면 후보 파일 ' + signature + ' 판정을 작업 전체에 적용하지 않는다', async () => {
    const item = await single({ targetReason: 'system-variable', signature }, 'logon-tasks');
    assert.equal(item.signature, signature);
    assert.equal(item.status, 'unknown');
    assert.equal(item.reason, 'task-environment-cache');
    assert.equal(item.protected, false);
  });
}

test('예약 작업의 실행기 후보에서 서명 오류가 나도 실제 실행 파일이 다를 수 있다', async () => {
  const item = await single({ target: 'C:/Example/cmd.exe', targetReason: 'system-variable', signature: 'invalid' }, 'logon-tasks');
  assert.equal(item.signature, 'invalid');
  assert.equal(item.status, 'unknown');
  assert.equal(item.reason, 'task-environment-cache');
});

test('실행 환경마다 파일이 다르면 서명 확인 수만 공유하고 작업 전체는 확인 불가로 둔다', async () => {
  const evidence = { registeredViews: 2, verifiedViews: 2, samePublisher: true };
  const record = row({ target: null, pathState: 'unknown', targetReason: 'com-view',
    evidence: { ...evidence, subject: 'PRIVATE-CERTIFICATE', path: 'PRIVATE-PATH' } });
  const { report } = await windows({ 'logon-tasks': batch([record]) }, { redaction: true });
  assert.equal(report.items[0].status, 'unknown');
  assert.deepEqual(report.items[0].evidence, evidence);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-/);
});

test('Windows 실행기와 DLL 서명을 확인해도 등록된 함수를 검증한 것은 아니다', async () => {
  const item = await single({ target: 'C:/Example/entry.dll', targetReason: 'dll-entrypoint' }, 'logon-tasks');
  assert.equal(item.signature, 'verified');
  assert.equal(item.status, 'unknown');
  assert.equal(item.reason, 'dll-entrypoint-unchecked');
});

test('일반 카탈로그에서 서명을 찾지 못한 경우와 서명 검사 한도를 구분한다', async () => {
  for (const signatureReason of ['no-system-catalog-signature','signature-budget','signature-trust']) {
    const item = await single({ signature: 'unknown', signatureReason });
    assert.equal(item.reason, signatureReason);
    assert.equal(item.status, 'unknown');
    assert.equal(item.signature, 'unknown');
  }
});

test('검증에 실패한 서명은 별도로 점검이 필요하다', async () => {
  const item = await single({ signature: 'invalid', publisher: null });
  assert.equal(item.signature, 'invalid');
  assert.equal(item.status, 'risk');
});

test('이미 비활성인 등록의 예상 부팅 영향은 낮다', async () => {
  const item = await single({ enabled: false }, 'logon-tasks');
  assert.equal(item.impact, 'low');
});

test('보안 프로그램과 같은 이름도 일반 앱 경로만으로는 보호 대상이 되지 않는다', async () => {
  const item = await single({
    name: 'Windows Security', target: 'C:\\Users\\Example\\Tools\\SecurityHealthSystray.exe',
    signature: 'unsigned', publisher: null,
  });
  assert.notEqual(item.impact, 'protected');
  assert.equal(item.status, 'warn');
});

test('파일이 주장하는 게시자 이름만으로 보호 여부를 판단하지 않는다', async () => {
  const item = await single({
    target: 'C:\\Windows\\System32\\SecurityHealthSystray.exe', systemPath: true,
    signature: 'invalid', publisher: 'Microsoft Corporation',
  });
  assert.notEqual(item.impact, 'protected');
  assert.equal(item.status, 'risk');
});

test('접근 거부된 예약 작업이 다른 원천에서 찾은 등록을 가리지 않는다', async () => {
  const { report } = await windows({
    'logon-tasks': output('', 1, 'Access is denied'),
    'run-user': batch([row({ name: '읽을 수 있는 앱' })]),
  });
  assert.equal(sourceStatus(report, 'logon-tasks'), 'unknown');
  assert.equal(sourceStatus(report, 'run-user'), 'ok');
  assert.equal(report.items[0].name, '읽을 수 있는 앱');
});

test('한 원천의 일부만 읽었을 때 읽은 항목은 남기고 완전한 수집으로 표시하지 않는다', async () => {
  const { report } = await windows({ 'folder-user': batch([row()], true) });
  assert.notEqual(sourceStatus(report, 'folder-user'), 'ok');
  assert.equal(report.items.length, 1);
});

for (const [label, reply] of [
  ['손상된 JSON', output('{"items": [')],
  ['비어 있는 출력', output('')],
  ['예상과 다른 최상위 배열', json([row()])],
  ['숫자로 온 항목 배열', json({ items: 0, partial: false })],
  ['잘못된 UTF-8 바이트', output(Buffer.from([0xc3, 0x28]))],
  ['명령의 실패 종료', output('{"items":[],"partial":false}', 1, 'failed')],
]) {
  test(label + ' 때문에 진단 전체가 중단되지 않는다', async () => {
    const { report } = await windows({ 'run-user': reply, 'folder-common': batch([row()]) });
    assert.equal(sourceStatus(report, 'run-user'), 'unknown');
    assert.equal(sourceStatus(report, 'folder-common'), 'ok');
    assert.equal(report.items.length, 1);
  });
}

test('시간 제한을 넘긴 원천만 확인 불가로 분류한다', async () => {
  const { report } = await windows({
    'run-machine': () => new Promise(() => {}),
    'folder-user': batch([row()]),
  }, { timeoutMs: 25 });
  assert.equal(sourceStatus(report, 'run-machine'), 'unknown');
  assert.equal(report.items.length, 1);
});

test('출력 한도를 넘긴 목록을 정상적인 빈 목록으로 판단하지 않는다', async () => {
  const { report } = await windows({
    'run-machine': batch([row({ name: 'A'.repeat(64 * 1024) })]),
  }, { maxOutputBytes: 4096 });
  assert.equal(sourceStatus(report, 'run-machine'), 'unknown');
  assert.deepEqual(report.items, []);
});

test('공유 결과에서 작업 경로, 사용자명, 호스트명, 게시자, 등록 이름을 가린다', async () => {
  const marker = 'PRIVATE_FIXTURE';
  const raw = row({
    key: '\\' + marker + '\\login', name: marker + '-HOST',
    target: 'C:\\Users\\' + marker + '\\Private Folder\\watched.exe',
    publisher: marker + ' Publisher', arguments: '--private=' + marker,
  });
  const reply = { 'logon-tasks': batch([raw]) };
  const local = (await windows(reply)).report;
  const shared = (await windows(reply, { redaction: true })).report;
  assert.match(JSON.stringify(local), /PRIVATE_FIXTURE/);
  assert.doesNotMatch(JSON.stringify(shared), /PRIVATE_FIXTURE|Private Folder|watched\.exe/);
  assert.equal(shared.items[0].id, local.items[0].id);
  assert.equal(shared.items[0].status, local.items[0].status);
});

test('애플리케이션의 임의 인자는 로컬 보고서에도 노출하지 않는다', async () => {
  const item = await single({ arguments: '--session=PRIVATE-SAMPLE-ARG', unrelated: 'PRIVATE-SAMPLE-ARG' });
  assert.doesNotMatch(JSON.stringify(item), /PRIVATE-SAMPLE-ARG/);
});

test('예약 작업을 확인한 계정과 COM 등록 원문은 항목에 남기지 않는다', async () => {
  const item = await single({
    target: 'C:\\Example\\Handler.dll',
    classId: '{11111111-2222-4333-8444-555555555555}',
    principal: 'S-1-5-21-111-222-333-1200',
    registryValue: 'FIXTURE_INTERNAL_VALUE',
  }, 'logon-tasks');
  assert.equal(item.target, 'C:\\Example\\Handler.dll');
  assert.doesNotMatch(JSON.stringify(item), /11111111-2222|S-1-5-21-111|FIXTURE_INTERNAL_VALUE/);
});


test('검증된 Windows 보안 구성 요소는 보호 목록에 두고 그대로 두도록 안내한다', async () => {
  const item = await single({
    name: 'Windows Security', target: 'C:\\Windows\\System32\\SecurityHealthSystray.exe',
    systemPath: true, publisher: 'Microsoft Windows',
  });
  assert.equal(item.impact, 'protected');
  assert.match(item.message, /끄지|그대로|유지|켜 둔/);
});

test('검증된 오디오 드라이버 보조 프로그램도 보호한다', async () => {
  const item = await single({
    name: '오디오 서비스', target: 'C:\\Windows\\System32\\DriverStore\\FileRepository\\audio\\RtkAudUService64.exe',
    driverPath: true, publisher: 'Realtek Semiconductor Corp.',
  });
  assert.equal(item.impact, 'protected');
});

test('보호 대상의 파일과 인증서를 확인할 수 없으면 보호 표식을 붙이지 않는다', async () => {
  const item = await single({
    target: 'C:\\Windows\\System32\\SecurityHealthSystray.exe', systemPath: true,
    pathState: 'unknown', signature: 'unknown', publisher: 'Microsoft Windows',
  });
  assert.notEqual(item.impact, 'protected');
  assert.equal(item.pathState, 'unknown');
});

test('알려진 동기화 앱의 예상 부팅 영향은 높음으로 표시한다', async () => {
  const item = await single({ name: '동기화', target: 'C:\\Example\\OneDrive.exe', publisher: 'Microsoft Corporation' });
  assert.equal(item.impact, 'high');
});

test('동기화 앱과 같은 표시 이름만 가진 작은 도구는 일반 항목으로 분류한다', async () => {
  const item = await single({ name: 'OneDrive.exe', target: 'C:\\Example\\TinyHelper.exe' });
  assert.equal(item.impact, 'medium');
});

const macSources = ['agent-user', 'agent-system', 'daemon-system'];
const macHome = '/Users/MacFixtureOnly';
const macTarget = '/Applications/Example Tool.app/Contents/MacOS/Example Tool';
const samplePlist = { Label: 'com.example.tool', Program: macTarget, RunAtLoad: true };
const verified = publisher => json({ trust: 0, publisher });

async function mac(listings = {}, overrides = {}, settings = {}) {
  const calls = [];
  const unexpected = [];
  const replies = {
    ...Object.fromEntries(macSources.map(id => [id, output('')])),
    plist: json(samplePlist), 'mac-path': output('present'),
    'mac-verify': verified('Developer ID Application: Example Software (ABCDE12345)'), ...listings, ...overrides,
  };
  const report = await collectStartupAudit({
    platform: 'darwin', home: macHome,
    runner(command, limits) {
      calls.push(command);
      if (!Object.hasOwn(replies, command.id)) {
        unexpected.push(command.id);
        return output('', 1, 'unexpected fixture request');
      }
      const reply = replies[command.id];
      return typeof reply === 'function' ? reply(command, limits) : reply;
    },
    ...settings,
  });
  assert.deepEqual(unexpected, []);
  return { report, calls };
}

const macListing = { 'agent-user': output('com.example.tool.plist\0') };

test('macOS 서명 스크립트는 불투명한 CF 참조에서 첫 인증서의 유니코드 게시자를 읽는다', async () => {
  const publisher = '시험 제작사 🐾';
  const ref = name => Symbol(name);
  const dict = ref('dictionary'), chain = ref('chain'), leaf = ref('leaf'), summary = ref('text');
  const cf = Object.assign(s => s, {
    NSURL: { fileURLWithPath: p => p }, kSecCodeInfoCertificates: ref('key'),
    SecStaticCodeCreateWithPath: (_p, _flags, out) => { out[0] = ref('code'); return 0; },
    SecRequirementCreateWithString: (_s, _flags, out) => { out[0] = ref('rule'); return 0; },
    SecStaticCodeCheckValidity: (_code, flags) => flags === 1 << 29 ? 0 : -1,
    SecCodeCopySigningInformation: (_code, flags, out) => { out[0] = dict; return flags === 2 ? 0 : -1; },
    CFDictionaryGetValue: (d, k) => d === dict && k === cf.kSecCodeInfoCertificates ? chain : null,
    CFArrayGetCount: c => c === chain ? 1 : 0,
    CFArrayGetValueAtIndex: (c, i) => c === chain && i === 0 ? leaf : null,
    SecCertificateCopySubjectSummary: c => c === leaf ? summary : null,
    CFStringGetLength: s => s === summary ? publisher.length : 0,
    CFStringGetCharacterAtIndex: (s, i) => s === summary ? publisher.charCodeAt(i) : 0,
  });
  const { report } = await mac(macListing, {
    'mac-verify': command => {
      const context = { $: cf, ObjC: { import() {} }, Ref: () => [], argv: [macTarget] };
      const result = require('node:vm').runInNewContext(command.args[3] + '\nrun(argv)', context);
      return output(result);
    },
  });
  assert.equal(report.items[0].signature, 'verified');
  assert.equal(report.items[0].publisher, publisher);
});

test('macOS의 세 시작 폴더가 비면 경로나 서명을 조사할 도구를 부르지 않는다', async () => {
  const { report, calls } = await mac();
  assert.equal(report.platform, 'darwin');
  assert.deepEqual(report.items, []);
  assert.deepEqual(calls.map(c => c.id).sort(), [...macSources].sort());
  assert.ok(report.sources.every(s => s.status === 'ok'));
});

for (const [id, prefix] of [
  ['agent-user', macHome + '/Library/LaunchAgents/'],
  ['agent-system', '/Library/LaunchAgents/'],
  ['daemon-system', '/Library/LaunchDaemons/'],
]) {
  test(id + ' 폴더의 plist가 해당 원천과 확인 위치를 갖는다', async () => {
    const { report, calls } = await mac({ [id]: output('demo.plist\0') });
    assert.deepEqual(calls.filter(c => c.id === 'plist').map(c => c.args.at(-1)), [prefix + 'demo.plist']);
    assert.equal(report.items.length, 1);
    const item = report.items[0];
    assert.equal(item.source, id);
    assert.equal(item.signature, 'verified');
    assert.equal(item.pathState, 'present');
    assert.match(item.location, /[가-힣]|Library/);
  });
}

test('plist의 Program과 ProgramArguments가 모두 있으면 Program 파일을 확인한다', async () => {
  const { report } = await mac(macListing, {
    plist: json({ ...samplePlist, ProgramArguments: ['/example/other', '--flag'] }),
  });
  assert.equal(report.items[0].target, macTarget);
});

test('Program 키가 없는 plist는 ProgramArguments의 첫 실행 파일만 확인한다', async () => {
  const { report } = await mac(macListing, {
    plist: json({ Label: 'org.example', ProgramArguments: [macTarget, '--session=PRIVATE_ARG'] }),
  });
  assert.equal(report.items[0].target, macTarget);
  assert.doesNotMatch(JSON.stringify(report.items[0]), /PRIVATE_ARG/);
});

test('상대 경로는 삭제된 절대 경로로 해석하지 않는다', async () => {
  const { report, calls } = await mac(macListing, {
    plist: json({ Label: 'org.example', ProgramArguments: ['unknown-tool', '-v'] }),
  });
  assert.equal(report.items[0].pathState, 'unknown');
  assert.equal(calls.filter(c => c.id === 'mac-path' || c.id === 'mac-verify').length, 0);
});

test('macOS의 지워진 실행 파일에는 서명을 조회할 필요가 없다', async () => {
  const { report, calls } = await mac(macListing, { 'mac-path': output('', 4) });
  const item = report.items[0];
  assert.equal(item.pathState, 'missing');
  assert.equal(item.status, 'warn');
  assert.equal(item.impact, 'low');
  assert.ok(calls.every(c => c.id !== 'mac-verify'));
});

test('macOS에서 경로 정보를 읽지 못해도 해당 프로그램의 등록은 남는다', async () => {
  const { report } = await mac(macListing, { 'mac-path': output('', 2) });
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].pathState, 'unknown');
  assert.equal(report.items[0].status, 'unknown');
});

test('macOS가 서명 없음을 확인하면 게시자를 확인한 것으로 보고하지 않는다', async () => {
  const { report } = await mac(macListing, {
    'mac-verify': json({ trust: -67062 }),
  });
  assert.equal(report.items[0].signature, 'unsigned');
  assert.equal(report.items[0].status, 'warn');
});

test('macOS 서명 도구 자체의 실패는 서명이 깨진 파일과 구별한다', async () => {
  const { report } = await mac(macListing, { 'mac-verify': output('', 2, 'tool error') });
  assert.equal(report.items[0].signature, 'unknown');
  assert.equal(report.items[0].status, 'unknown');
});

test('시스템 시작 폴더의 등록 이름이 Apple처럼 보여도 사용자 앱을 보호하지 않는다', async () => {
  const { report } = await mac({ 'daemon-system': output('com.apple.example.plist\0') }, {
    plist: json({ ...samplePlist, Label: 'com.apple.example' }),
  });
  assert.notEqual(report.items[0].impact, 'protected');
});

test('Apple이 발급한 개발자 인증서로 서명한 타사 앱은 해당 개발자를 게시자로 표시한다', async () => {
  const { report } = await mac(macListing);
  assert.match(report.items[0].publisher, /Example Software/);
  assert.notEqual(report.items[0].impact, 'protected');
});

test('서로 다른 폴더에 같은 plist 파일과 Label이 있어도 등록 둘을 유지한다', async () => {
  const { report } = await mac({ ...macListing, 'agent-system': macListing['agent-user'] });
  assert.equal(report.items.length, 2);
  assert.equal(new Set(report.items.map(item => item.id)).size, 2);
});

test('폴더 접근 거부와 빈 폴더를 따로 표시하고, 나머지 폴더는 계속 읽는다', async () => {
  const { report } = await mac({ ...macListing, 'daemon-system': output('', 1, 'Permission denied') });
  assert.equal(sourceStatus(report, 'daemon-system'), 'unknown');
  assert.equal(sourceStatus(report, 'agent-user'), 'ok');
  assert.equal(sourceStatus(report, 'agent-system'), 'ok');
  assert.equal(report.items.length, 1);
});

test('폴더 안의 plist 하나가 깨져도 같은 폴더의 정상 등록을 보존한다', async () => {
  const { report } = await mac({ 'agent-user': output('bad.plist\0good.plist\0') }, {
    plist: c => c.args.at(-1).endsWith('/bad.plist') ? output('{bad json') : json(samplePlist),
  });
  assert.notEqual(sourceStatus(report, 'agent-user'), 'ok');
  assert.ok(report.items.some(item => item.target === macTarget));
});

test('공유용 macOS 결과에서 plist 이름, Label, 실행 파일 경로와 개발자 이름을 가린다', async () => {
  const marker = 'PRIVATE_MAC_FIXTURE';
  const listing = { 'agent-user': output(marker + '.plist\0') };
  const overrides = {
    plist: json({ Label: marker, Program: macHome + '/' + marker, ProgramArguments: [marker, marker] }),
    'mac-verify': verified('Developer ID Application: ' + marker + ' (ABCDE12345)'),
  };
  const local = (await mac(listing, overrides)).report;
  const shared = (await mac(listing, overrides, { redaction: true })).report;
  assert.match(JSON.stringify(local), /PRIVATE_MAC_FIXTURE/);
  assert.doesNotMatch(JSON.stringify(shared), /PRIVATE_MAC_FIXTURE|MacFixtureOnly|ABCDE12345/);
  assert.equal(shared.items[0].id, local.items[0].id);
  assert.equal(shared.items[0].status, local.items[0].status);
});

test('시스템 폴더의 PowerShell 서명을 그 안에서 실행할 프로그램에 돌리지 않는다', async () => {
  const item = await single({
    target: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    signature: 'verified', publisher: 'Microsoft Windows', systemPath: true,
  });
  assert.equal(item.protected, false);
  assert.equal(item.status, 'unknown');
});

test('Apple이 서명한 쉘이 사용자 작업을 시작할 때 Apple 시스템 작업으로 보호하지 않는다', async () => {
  const { report } = await mac(macListing, {
    plist: json({ Label: 'org.example.worker', ProgramArguments: ['/bin/sh', '/Users/Fixture/work.sh'] }),
    'mac-verify': verified('Software Signing'),
  });
  assert.equal(report.items[0].protected, false);
  assert.equal(report.items[0].status, 'unknown');
});

test('Apple 서명과 보호된 시스템 경로를 함께 확인한 서비스만 보호한다', async () => {
  const { report } = await mac({ 'daemon-system': output('example.plist\0') }, {
    plist: json({ Label: 'org.example.trust', Program: '/usr/libexec/trustd' }),
    'mac-verify': verified('Software Signing'),
  });
  assert.equal(report.items[0].protected, true);
  assert.equal(report.items[0].impact, 'protected');
});

test('macOS 시작 폴더 등록을 확인할 때 진단 대상 프로그램을 직접 실행하지 않는다', async () => {
  const { calls } = await mac(macListing);
  for (const command of calls) assert.notEqual(command.file, macTarget);
});

test('macOS 서명이 손상됐다는 검사 결과는 파일을 열기 전 점검을 권한다', async () => {
  const { report, calls } = await mac(macListing, { 'mac-verify': json({ trust: -67061 }) });
  assert.equal(report.items[0].signature, 'invalid');
  assert.equal(report.items[0].status, 'risk');
  assert.equal(calls.filter(c => c.id === 'mac-verify').length, 1);
});

test('검증한 파일에서 게시자를 읽지 못하면 보호 대상이나 서명이 확인된 앱으로 세지 않는다', async () => {
  const { report } = await mac(macListing, { 'mac-verify': verified(null) });
  assert.equal(report.items[0].signature, 'unknown');
  assert.equal(report.items[0].publisher, null);
  assert.equal(report.items[0].protected, false);
});

test('존재하지 않는 시작 폴더와 접근 권한이 없는 폴더는 다른 결과다', async () => {
  const { report } = await mac({
    'agent-user': output('', 4), 'agent-system': output('', 1, 'Permission denied'),
  });
  assert.equal(sourceStatus(report, 'agent-user'), 'ok');
  assert.equal(sourceStatus(report, 'agent-system'), 'unknown');
  assert.deepEqual(report.items, []);
});

test('NUL 구분자가 중간에 끊긴 macOS 파일 목록은 빈 성공이 아니다', async () => {
  const { report } = await mac({ 'agent-system': output('truncated.plist') });
  assert.equal(sourceStatus(report, 'agent-system'), 'unknown');
  assert.deepEqual(report.items, []);
});

test('시작 폴더 밖을 가리키는 plist 이름은 열지 않고 같은 폴더의 다른 등록은 확인한다', async () => {
  const { report, calls } = await mac({ 'agent-user': output('../elsewhere.plist\0ordinary.plist\0') });
  const plistFiles = calls.filter(c => c.id === 'plist').map(c => c.args.at(-1));
  assert.deepEqual(plistFiles, [macHome + '/Library/LaunchAgents/ordinary.plist']);
  assert.notEqual(sourceStatus(report, 'agent-user'), 'ok');
  assert.equal(report.items.length, 1);
});

test('네트워크 볼륨을 가리키는 plist는 실행 파일을 읽으러 가지 않는다', async () => {
  const { report, calls } = await mac(macListing, {
    plist: json({ Label: 'example-remote', Program: '/Volumes/Shared/Example' }),
  });
  assert.ok(calls.every(c => c.id !== 'mac-path' && c.id !== 'mac-verify'));
  assert.equal(report.items[0].pathState, 'unknown');
});

test('macOS 경로와 파일명을 셸 변수 리터럴로 잘못 인용하지 않는다', async () => {
  const { calls } = await mac(macListing);
  const listing = calls.find(c => c.id === 'agent-user');
  const script = listing.args[listing.args.indexOf('-c') + 1];
  // String.raw에서 변수 앞에 남은 역슬래시는 이름 대신 달러 기호 자체를 반환한다.
  assert.doesNotMatch(script, /\\\$\{(?:p|f|rest)[#%]/);
  assert.equal(listing.args.at(-1), macHome + '/Library/LaunchAgents');
});

test('등록이 한 번에 읽을 한도를 넘으면 읽은 항목만 비교 가능한 완전한 결과로 세지 않는다', async () => {
  const files = Array.from({ length: 130 }, (_, index) => 'sample' + index + '.plist\0').join('');
  const { report } = await mac({ 'agent-system': output(files) }, {
    plist: json({ Label: 'demo', Program: 'unresolved-program' }),
  });
  assert.equal(sourceStatus(report, 'agent-system'), 'unknown');
  assert.ok(report.items.length > 0 && report.items.length < 130);
  assert.equal(new Set(report.items.map(item => item.id)).size, report.items.length);
});

const locationsGroup = winSources.filter(id => id !== 'logon-tasks');
const emptyLocations = () => Object.fromEntries(locationsGroup.map(id => [id, { items: [], partial: false }]));

async function groupedWindows(reply, settings = {}) {
  const calls = [];
  const report = await collectStartupAudit({
    platform: 'win32', batchWindowsSources: true, ...settings,
    runner(command, limits) { calls.push(command); return reply(command, limits); },
  });
  return { calls, report };
}

test('Windows 기본 묶음과 스케줄러 두 호출로 원천별 등록, 순서, 공유용 식별자를 보존한다', async () => {
  const data = emptyLocations();
  for (const id of locationsGroup) data[id].items.push(row());
  const { report: individual } = await windows(Object.fromEntries(locationsGroup.map(id => [id, json(data[id])])), { redaction: true });
  const { calls, report } = await groupedWindows(cmd => cmd.id === 'startup-locations' ? json(data) : batch([]), { redaction: true });
  assert.deepEqual(report, individual);
  assert.deepEqual(calls.map(cmd => cmd.id).sort(), ['logon-tasks', 'startup-locations']);
  const command = calls.find(cmd => cmd.id === 'startup-locations');
  const quote = value => '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
  assert.ok([command.file, ...command.args].map(quote).join(' ').length + 1 <= 32767);
});

test('한 묶음에서 권한 부족, 일부 결과, 잘못된 자료, 비어 있는 등록을 구별한다', async () => {
  const data = emptyLocations();
  data['run-user'].reason = 'permission';
  data['run-machine'] = { items: [row()], partial: true, reason: 'unavailable' };
  data['folder-user'].reason = 'PRIVATE-ERROR';
  const { report } = await groupedWindows(cmd => cmd.id === 'startup-locations' ? json(data) : batch([]), { redaction: true });
  assert.deepEqual(report.sources.map(source => source.reason), ['permission', 'partial', 'invalid-output', null, null]);
  assert.deepEqual(report.items.map(item => item.source), ['run-machine']);
  assert.ok(!JSON.stringify(report).includes('PRIVATE-ERROR'));
});

test('묶음에서 한 위치가 빠져도 읽은 세 위치와 스케줄러 결과를 살린다', async () => {
  const data = emptyLocations();
  delete data['folder-common'];
  const { report } = await groupedWindows(cmd => cmd.id === 'startup-locations' ? json(data) : batch([row()]));
  assert.deepEqual(report.sources.map(source => source.reason), [null, null, null, 'invalid-output', null]);
  assert.deepEqual(report.items.map(item => item.source), ['logon-tasks']);
});

for (const code of ['ETIMEDOUT', 'ENOBUFS']) {
  test('묶음이 ' + code + ' 한도에 닿으면 위치별로 한 번씩 재조회하고 스케줄러를 반복하지 않는다', async () => {
    const { calls, report } = await groupedWindows(cmd => {
      if (cmd.id === 'startup-locations') throw Object.assign(new Error('fixture'), { code });
      if (cmd.id === 'run-user') return output('', 5);
      return batch([row()]);
    });
    assert.deepEqual(calls.map(cmd => cmd.id).sort(), [...winSources, 'startup-locations'].sort());
    assert.equal(report.sources[0].reason, 'permission');
    assert.equal(report.items.length, 4);
  });
}

test('한 위치가 깨진 JSON을 내면 독립 조회로 나머지 세 위치와 스케줄러 결과를 살린다', async () => {
  const { calls, report } = await groupedWindows(cmd => ['startup-locations','run-user'].includes(cmd.id) ? output('{') : batch([row()]));
  assert.deepEqual(calls.map(cmd => cmd.id).sort(), [...winSources, 'startup-locations'].sort());
  assert.deepEqual(report.sources.map(source => source.reason), ['invalid-output', null, null, null, null]);
  assert.equal(report.items.length, 4);
});

test('각 위치의 응답만 한도에 들어가는 경우 실제 바이트 제한으로 분리해서 읽는다', async () => {
  const each = { items: [row()], partial: false };
  const grouped = Object.fromEntries(locationsGroup.map(id => [id, each]));
  const { calls, report } = await groupedWindows(cmd => json(cmd.id === 'startup-locations' ? grouped : each), {
    maxOutputBytes: Buffer.byteLength(JSON.stringify(each)),
  });
  assert.equal(calls.length, 6);
  assert.equal(report.items.length, 5);
  assert.ok(report.sources.every(source => source.status === 'ok'));
});

const referenceTarget = 'C:\\Fixture\\Quoted$;& App\\example.py';
const referenceRow = changes => row({ key: 'fixture-ref', target: referenceTarget, pathState: 'present',
  targetReason: 'python-script', signature: 'unknown', publisher: null, ...changes });
function fixtureReference(raw, extra) {
  const { classifyStartupItem } = require('../src/pc-startup-audit.cjs');
  return { id: classifyStartupItem('win32', 'logon-tasks', raw).id, path: raw.target, sha256: 'a'.repeat(64), ...extra };
}
async function withReferences(rows, references, reply) {
  return groupedWindows(cmd => {
    if (cmd.id === 'startup-references') return reply(cmd);
    return cmd.id === 'logon-tasks' ? batch(rows) : json(emptyLocations());
  }, { redaction: true, trustedReferences: references });
}

test('신뢰한 원본과 바이트가 일치해도 서명과 게시자를 추정하지 않는다', async () => {
  const raw = referenceRow();
  const { report, calls } = await withReferences([raw], [fixtureReference(raw)], cmd => {
    assert.equal(cmd.args.at(-1).includes(referenceTarget), false);
    assert.deepEqual(JSON.parse(cmd.input), [{ path: referenceTarget, sha256: 'a'.repeat(64) }]);
    return json(['match']);
  });
  assert.equal(calls.length, 3);
  const item = report.items[0];
  assert.deepEqual([item.reference, item.status, item.signature, item.publisher, item.target],
    ['match', 'ok', 'unknown', null, null]);
  assert.match(item.message, /원본/);
  assert.doesNotMatch(JSON.stringify(report), /Quoted|example\.py|a{64}/);
  assert.deepEqual(report.unknownReasons, {});
});

test('서명 목록에서 찾지 못한 직접 파일도 지정한 원본의 차이만 주의로 안내한다', async () => {
  const raw = referenceRow({ target: 'C:\\Fixture\\app.exe', targetReason: null,
    signatureReason: 'no-system-catalog-signature' });
  const { report } = await withReferences([raw], [fixtureReference(raw)], () => json(['different']));
  const item = report.items[0];
  assert.deepEqual([item.reference, item.status, item.signature, item.protected], ['different', 'warn', 'unknown', false]);
  assert.match(item.message, /원본/);
});

for (const [label, state, signature, comparison, sameBytes, expected, reason, reference] of [
  ['고정 실행 파일 누락', 'missing', 'unknown', null, true, 'warn', null, undefined],
  ['고정 실행 파일 서명 손상', 'invalid-signature', 'unknown', null, true, 'risk', null, undefined],
  ['스크립트 자체의 서명 손상 우선', 'missing', 'invalid', null, true, 'risk', null, undefined],
  ['실행 파일만 확인', 'present', 'unknown', null, true, 'unknown', 'no-embedded-signature', undefined],
  ['실행 파일만 서명됨', 'verified-signature', 'unknown', null, true, 'unknown', 'no-embedded-signature', undefined],
  ['스크립트만 서명됨', 'present', 'verified', null, true, 'unknown', 'script-executable-unverified', undefined],
  ['서명된 스크립트가 열 파일의 접근이 거부됨', 'unavailable', 'verified', null, true, 'unknown', 'script-executable-unavailable', undefined],
  ['두 파일 각각 서명됨', 'verified-signature', 'verified', null, true, 'ok', null, undefined],
  ['스크립트 원본만 일치', 'present', 'unknown', 'match', true, 'unknown', 'script-executable-unverified', 'match'],
  ['스크립트 원본은 일치하고 자식은 접근 불가', 'unavailable', 'verified', 'match', true, 'unknown', 'script-executable-unavailable', 'match'],
  ['스크립트 원본과 자식 서명만 확인', 'verified-signature', 'unknown', 'match', true, 'unknown', 'script-executable-reference-unavailable', 'match'],
  ['서명된 자식이지만 스크립트 다름', 'verified-signature', 'unknown', 'different', true, 'warn', null, 'different'],
  ['원본 대조 전에 스크립트 교체', 'verified-signature', 'unknown', 'match', false, 'unknown', 'target-unresolved', 'unavailable'],
]) {
  test('시작 폴더 스크립트와 고정 실행 파일의 근거를 따로 판정한다 (' + label + ')', async () => {
    const { classifyStartupItem } = require('../src/pc-startup-audit.cjs');
    const raw = row({ target: 'C:\\Fixture\\PRIVATE-WRAPPER.vbs', signature, signatureReason: 'no-embedded-signature',
      scriptExecutable: state, scriptDigest: (sameBytes ? 'a' : 'b').repeat(64) });
    const source = 'folder-user';
    const ref = { id: classifyStartupItem('win32', source, raw).id, path: raw.target, sha256: 'a'.repeat(64) };
    const { report, calls } = await groupedWindows(cmd => {
      if (cmd.id === 'startup-references') return json([comparison]);
      if (cmd.id === 'logon-tasks') return batch([]);
      return json({ ...emptyLocations(), [source]: { items: [raw], partial: false } });
    }, { redaction: true, trustedReferences: comparison ? [ref] : [] });
    const item = report.items[0];
    assert.deepEqual([item.status, item.reason, item.reference, item.signature], [expected, reason, reference, signature]);
    assert.equal(item.scriptExecutable, sameBytes && comparison !== 'different' ? state : undefined);
    assert.equal(calls.some(c => c.id === 'startup-references'), !!comparison);
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-WRAPPER|scriptDigest|a{64}|b{64}/);
    if (signature === 'invalid') assert.match(item.message, /스크립트의 서명/);
  });
}

test('확인한 VBS가 없으면 다른 원천이나 경로에 자식 파일 판정을 옮기지 않는다', async () => {
  const { classifyStartupItem } = require('../src/pc-startup-audit.cjs');
  for (const [source, target, pathState] of [
    ['run-user','C:\\Fixture\\one.vbs','present'], ['folder-common','C:\\Fixture\\one.cmd','present'],
    ['folder-user','C:\\Fixture\\one.vbs','missing'],
  ]) {
    const item = classifyStartupItem('win32', source, row({ target, pathState, signature: 'unknown', scriptExecutable: 'invalid-signature' }));
    assert.equal(item.scriptExecutable, undefined);
    assert.notEqual(item.status, 'risk');
  }
});

const pairSource = 'folder-user';
const scriptSha256 = 'a'.repeat(64);
const executableSha256 = 'b'.repeat(64);

function pairedScriptRow(changes = {}) {
  return row({
    key: 'reference-pair', name: 'PRIVATE-STARTUP-NAME', target: 'C:\\Fixture\\Quoted$;& Folder\\PRIVATE-START.vbs',
    signature: 'unknown', signatureReason: 'no-embedded-signature', publisher: null, scriptExecutable: 'present',
    scriptExecutablePath: 'D:\\Fixture\\PRIVATE-CHILD.exe', scriptDigest: scriptSha256, ...changes,
  });
}

function pairedReference(raw, changes = {}, source = pairSource) {
  const { classifyStartupItem } = require('../src/pc-startup-audit.cjs');
  return { id: classifyStartupItem('win32', source, raw).id, path: raw.target, sha256: scriptSha256,
    scriptExecutable: { path: raw.scriptExecutablePath, sha256: executableSha256 }, ...changes };
}

async function withPairedReferences(rows, references, reply, { source = pairSource, redaction = true } = {}) {
  return groupedWindows(cmd => {
    if (cmd.id === 'startup-references') return reply(cmd);
    if (cmd.id === 'logon-tasks') return batch([]);
    return json({ ...emptyLocations(), [source]: { items: rows, partial: false } });
  }, { redaction, trustedReferences: references });
}

test('원본 쌍의 두 경로와 서로 다른 해시는 JSON 입력으로만 전달하고 확인 결과만 보고한다', async () => {
  const { buildAuditReport } = require('../src/pc-audit-report.cjs');
  const raw = pairedScriptRow();
  const ref = pairedReference(raw, { sha256: scriptSha256.toUpperCase(),
    scriptExecutable: { path: raw.scriptExecutablePath, sha256: executableSha256.toUpperCase() } });
  const { calls, report } = await withPairedReferences([raw], [ref], () => json([['match', 'match']]));
  const command = calls.find(call => call.id === 'startup-references');
  const { id, ...expectedInput } = pairedReference(raw);
  assert.deepEqual(JSON.parse(command.input), [expectedInput]);
  const quote = value => '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
  const serialized = [command.file, ...command.args].map(quote).join(' ');
  assert.ok(serialized.length + 1 <= 32767);
  assert.doesNotMatch(serialized, /PRIVATE-|a{64}|b{64}/i);
  const item = report.items[0];
  assert.equal(item.id, id);
  assert.deepEqual([item.status, item.reason, item.signature, item.publisher, item.reference, item.scriptExecutableReference],
    ['ok', null, 'unknown', null, 'match', 'match']);
  const shared = buildAuditReport({ platform: 'win32', checks: [], ports: [] }, report, { redaction: true });
  assert.equal(shared.startup.items[0].scriptExecutableReference, 'match');
  assert.equal(shared.startup.items[0].message, item.message);
  assert.match(item.message, /각각 .*원본과 일치/);
  assert.doesNotMatch(JSON.stringify([report, shared]), /PRIVATE-|scriptDigest|scriptExecutablePath|a{64}|b{64}/);
});

for (const { label, scriptExecutable = 'present', result, status, reason, reference, child, childState = scriptExecutable } of [
  { label: '하위 차이', result: ['match', 'different'], status: 'warn', reason: null, reference: 'match', child: 'different' },
  { label: '부모 차이', result: ['different', 'unavailable'], status: 'warn', reason: null, reference: 'different' },
  { label: '부모 미확인', result: ['unavailable', 'unavailable'], status: 'unknown', reason: 'no-embedded-signature', reference: 'unavailable' },
  { label: '하위 미확인', result: ['match', 'unavailable'], status: 'unknown', reason: 'script-executable-unverified',
    reference: 'match', child: 'unavailable' },
  { label: '서명만 확인한 하위 원본 미확인', scriptExecutable: 'verified-signature', result: ['match', 'unavailable'],
    status: 'unknown', reason: 'script-executable-reference-unavailable', reference: 'match', child: 'unavailable' },
  { label: '대조 도중 확인한 하위 서명 손상', result: ['match', 'invalid-signature'], status: 'risk', reason: null,
    reference: 'match', childState: 'invalid-signature' },
]) {
  test('시작 파일 두 개의 원본 대조를 해당 결과에만 반영한다 (' + label + ')', async () => {
    const { buildAuditReport } = require('../src/pc-audit-report.cjs');
    const raw = pairedScriptRow({ scriptExecutable });
    const { report, calls } = await withPairedReferences([raw], [pairedReference(raw)], () => json([result]));
    assert.equal(calls.filter(call => call.id === 'startup-references').length, 1);
    const [item] = report.items;
    assert.deepEqual([item.status, item.reason, item.reference, item.scriptExecutable],
      [status, reason, reference, reference === 'different' ? undefined : childState]);
    if (child) assert.equal(item.scriptExecutableReference, child);
    else assert.ok([undefined, 'unavailable'].includes(item.scriptExecutableReference));
    const shared = buildAuditReport({ platform: 'win32', checks: [], ports: [] }, report, { redaction: true });
    assert.deepEqual([shared.startup.items[0].status, shared.startup.items[0].reference, shared.startup.items[0].scriptExecutableReference],
      [status, reference, child]);
    if (childState === 'invalid-signature') assert.match(shared.startup.items[0].message, /프로그램의 서명이 맞지/);
  });
}

test('원본 쌍이 단독 응답이거나 비정상 조합이면 검증된 하위 결과를 만들지 않는다', async () => {
  const raw = pairedScriptRow();
  for (const reply of [output('{'), json([]), json(['match']), json([['match']]), json([['match', 'match', 'match']]),
    json([['match', 'PRIVATE-RESULT']]), json([['unavailable', 'match']]), json([['different', 'invalid-signature']])]) {
    const { report, calls } = await withPairedReferences([raw], [pairedReference(raw)], () => reply);
    assert.equal(calls.filter(call => call.id === 'startup-references').length, 1);
    const [item] = report.items;
    assert.deepEqual([item.status, item.reason, item.reference, item.scriptExecutable],
      ['unknown', 'no-embedded-signature', 'unavailable', 'present']);
    assert.ok([undefined, 'unavailable'].includes(item.scriptExecutableReference));
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-RESULT/);
  }
});

test('부모 경로나 등록 ID가 다르거나 자식 원본 정보가 잘못되면 비교를 요청하지 않는다', async () => {
  const raw = pairedScriptRow();
  const ref = pairedReference(raw);
  const differentChild = changes => ({ ...ref, scriptExecutable: { ...ref.scriptExecutable, ...changes } });
  const otherRefs = [
    [{ ...ref, path: ref.path.replace('PRIVATE', 'private') }],
    [pairedReference(raw, {}, 'folder-common')],
    [differentChild({ sha256: 'b'.repeat(63) })],
    [differentChild({ path: '\\\\server\\share\\child.exe' })],
    [differentChild({ path: 'D:\\Fixture\\child.dll' })],
    [ref, differentChild({ sha256: 'c'.repeat(64) })],
  ];
  for (const refs of otherRefs) {
    const { calls, report } = await withPairedReferences([raw], refs, () => json([['match', 'match']]));
    assert.ok(calls.every(call => call.id !== 'startup-references'));
    assert.deepEqual([report.items[0].status, report.items[0].reference, report.items[0].scriptExecutableReference],
      ['unknown', undefined, undefined]);
  }
});

for (const [label, fields, matchedReference, matchedReason] of [
  ['정적 경로가 지정한 자식 원본 경로와 다름', { signature: 'verified', scriptExecutable: 'verified-signature' },
    'match', 'script-reference-target-unresolved'],
  ['동적 스크립트의 자식 경로 미확인', { scriptExecutablePath: undefined, scriptExecutable: undefined, scriptDigest: undefined },
    'unavailable', 'target-unresolved'],
]) {
  test('쌍을 대조할 수 없으면 부모 원본만 확인한다 (' + label + ')', async () => {
    const { buildAuditReport } = require('../src/pc-audit-report.cjs');
    const raw = pairedScriptRow(fields);
    const ref = pairedReference(raw, { scriptExecutable: { path: 'D:\\Fixture\\private-CHILD.exe', sha256: executableSha256 } });
    for (const result of ['different', 'match', 'unavailable']) {
      const { calls, report } = await withPairedReferences([raw], [ref], () => json([result]));
      const references = calls.filter(call => call.id === 'startup-references');
      assert.equal(references.length, 1);
      assert.deepEqual(JSON.parse(references[0].input), [{ path: ref.path, sha256: ref.sha256 }]);
      const status = result === 'different' ? 'warn' : 'unknown';
      const reference = result === 'match' ? matchedReference : result;
      const shared = buildAuditReport({ platform: 'win32', checks: [], ports: [] }, report, { redaction: true });
      for (const item of [report.items[0], shared.startup.items[0]]) {
        assert.deepEqual([item.status, item.reference, item.scriptExecutableReference], [status, reference, undefined]);
        if (result === 'match') assert.equal(item.reason, matchedReason);
        if (result === 'different') assert.match(item.message, /원본과 다릅니다/);
      }
    }
  });
}

test('시작 폴더의 동적 VBS는 부모 원본 일치만으로 양호가 되지 않는다', async () => {
  for (const source of ['folder-user', 'folder-common']) {
    const raw = pairedScriptRow({ scriptExecutable: undefined, scriptExecutablePath: undefined, scriptDigest: undefined });
    const { id, path, sha256 } = pairedReference(raw, {}, source);
    const ref = { id, path, sha256 };
    const { calls, report } = await withPairedReferences([raw], [ref], () => json(['match']), { source });
    const command = calls.find(call => call.id === 'startup-references');
    assert.deepEqual(JSON.parse(command.input), [{ path: ref.path, sha256: ref.sha256 }]);
    const [item] = report.items;
    assert.deepEqual([item.status, item.reason, item.reference, item.scriptExecutable, item.scriptExecutableReference],
      ['unknown', 'target-unresolved', 'unavailable', undefined, undefined]);
  }
});

test('원본을 다시 읽어 부모가 바뀐 것이 확인되면 이전 서명과 게시자, 자식 근거를 거둔다', async () => {
  for (const scriptExecutable of ['present', 'verified-signature']) {
    const raw = pairedScriptRow({ signature: 'verified', publisher: 'PRIVATE-OLD-PUBLISHER', scriptDigest: 'c'.repeat(64), scriptExecutable });
    const { id, path, sha256 } = pairedReference(raw);
    for (const [result, status, reason, reference] of [
      ['match', 'unknown', 'target-unresolved', 'unavailable'], ['different', 'warn', null, 'different'],
    ]) {
      const { calls, report } = await withPairedReferences([raw], [{ id, path, sha256 }], () => json([result]), { redaction: false });
      const command = calls.find(call => call.id === 'startup-references');
      assert.deepEqual(JSON.parse(command.input), [{ path, sha256 }]);
      const [item] = report.items;
      assert.deepEqual([item.status, item.reason, item.signature, item.publisher, item.reference, item.scriptExecutable, item.scriptExecutableReference],
        [status, reason, 'unknown', null, reference, undefined, undefined]);
      assert.doesNotMatch(JSON.stringify(item), /PRIVATE-OLD-PUBLISHER/);
    }
  }
});

test('스크립트 바이트만 확인되고 실행 대상을 읽지 못한 경우 보고서에 남은 확인 작업을 표시한다', async () => {
  const raw = pairedScriptRow({ scriptExecutable: undefined, scriptExecutablePath: undefined });
  const { id, path, sha256 } = pairedReference(raw);
  const { report } = await withPairedReferences([raw], [{ id, path, sha256 }], () => json(['match']));
  const { buildAuditReport } = require('../src/pc-audit-report.cjs');
  for (const redaction of [false, true]) {
    const output = buildAuditReport({ platform: 'win32', checks: [], ports: [] }, report, { redaction });
    const [item] = output.startup.items;
    assert.deepEqual([item.reference, item.reason, item.status], ['match', 'script-executable-unavailable', 'unknown']);
    assert.match(item.message, /파일 상태를 확인할 수 없/);
    assert.ok(output.actions.some(a => a.id === 'startup-folder-user-unknown-original'));
  }
});

test('스크립트를 읽었을 때의 해시가 원본과 다르면 하위 원본을 요청하지 않는다', async () => {
  const raw = pairedScriptRow({ scriptDigest: 'c'.repeat(64), scriptExecutable: 'verified-signature' });
  const ref = pairedReference(raw);
  for (const result of ['match', 'different']) {
    const { calls, report } = await withPairedReferences([raw], [ref], () => json([result]));
    const command = calls.find(call => call.id === 'startup-references');
    assert.deepEqual(JSON.parse(command.input), [{ path: ref.path, sha256: ref.sha256 }]);
    const [item] = report.items;
    assert.equal(item.scriptExecutableReference, undefined);
    if (result === 'match') {
      assert.deepEqual([item.reference, item.status, item.reason, item.scriptExecutable], ['unavailable', 'unknown', 'target-unresolved', undefined]);
    } else assert.deepEqual([item.reference, item.status], ['different', 'warn']);
  }
});

test('이미 확인한 서명 손상은 원본 대조 결과로 덮어쓰지 않는다', async () => {
  for (const [fields, status] of [
    [{ signature: 'invalid' }, 'risk'], [{ scriptExecutable: 'invalid-signature' }, 'risk'],
  ]) {
    const raw = pairedScriptRow(fields);
    const { calls, report } = await withPairedReferences([raw], [pairedReference(raw)], () => json([['match', 'match']]));
    assert.ok(calls.every(call => call.id !== 'startup-references'));
    assert.deepEqual([report.items[0].status, report.items[0].reference, report.items[0].scriptExecutableReference],
      [status, undefined, undefined]);
  }
});

test('실행 파일이 없어도 시작 스크립트의 원본은 대조한다', async () => {
  const raw = pairedScriptRow({ scriptExecutable: 'missing' });
  for (const state of ['match', 'different', 'unavailable']) {
    const { calls, report } = await withPairedReferences([raw], [pairedReference(raw)], cmd => {
      assert.equal(JSON.parse(cmd.input)[0].scriptExecutable, undefined);
      return json([state]);
    });
    const [item] = report.items;
    assert.ok(calls.some(c => c.id === 'startup-references'));
    assert.equal(item.status, 'warn');
    assert.equal(item.reference, state);
    assert.equal(item.scriptExecutable, state === 'different' ? undefined : 'missing');
    assert.match(item.message, state === 'different' ? /원본과 다릅니다/ : /실행 파일을 찾지 못/);
  }
});

test('두 파일의 경로가 같아도 하위 해시가 다르면 다른 원본 요청으로 보존한다', async () => {
  const rows = ['first', 'second', 'third'].map(key => pairedScriptRow({ key }));
  const refs = rows.map(raw => pairedReference(raw));
  refs[2].scriptExecutable.sha256 = 'c'.repeat(64);
  const { calls, report } = await withPairedReferences(rows, refs, () => json([['match', 'match'], ['match', 'different']]));
  const requests = JSON.parse(calls.find(call => call.id === 'startup-references').input);
  assert.deepEqual(requests.map(request => request.sha256), [scriptSha256, scriptSha256]);
  assert.deepEqual(requests.map(request => request.scriptExecutable.sha256), [executableSha256, 'c'.repeat(64)]);
  assert.deepEqual(report.items.map(item => [item.status, item.scriptExecutableReference]),
    [['ok', 'match'], ['ok', 'match'], ['warn', 'different']]);
});

test('쌍을 지정한 등록도 64개까지 받고 65개는 파일 요청을 만들지 않는다', async () => {
  const rows = Array.from({ length: 65 }, (_, i) => pairedScriptRow({ key: 'entry-' + i,
    target: 'C:\\Fixture\\script-' + i + '.vbs', scriptExecutablePath: 'D:\\Fixture\\child-' + i + '.exe' }));
  const refs = rows.map(raw => pairedReference(raw));
  const maximum = await withPairedReferences(rows, refs.slice(0, 64), () => json(refs.slice(0, 64).map(() => ['match', 'unavailable'])));
  const requests = JSON.parse(maximum.calls.find(call => call.id === 'startup-references').input);
  assert.equal(requests.length, 64);
  assert.ok(requests.every(request => request.scriptExecutable));
  assert.equal(maximum.report.items.filter(item => item.reference === 'match').length, 64);
  assert.equal(maximum.report.items[64].reference, undefined);
  const oversized = await withPairedReferences(rows, refs, () => json([]));
  assert.ok(oversized.calls.every(call => call.id !== 'startup-references'));
  assert.ok(oversized.report.items.every(item => item.status === 'unknown' && item.reference === undefined));
});

if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  test('쌍 비교는 부모가 일치할 때만 핸들을 보존해 하위를 읽고 전체 파일 64개를 넘기지 않는다', async () => {
    const { spawnSync } = require('node:child_process');
    const { powershellCommand } = require('../src/pc-audit-report.cjs');
    const raw = pairedScriptRow();
    const { calls } = await withPairedReferences([raw], [pairedReference(raw)], () => json([['match', 'match']]));
    const script = calls.find(call => call.id === 'startup-references').args.at(-1);
    const start = '$requests=ConvertFrom-Json ([Console]::In.ReadToEnd())';
    const end = 'ConvertTo-Json -InputObject $results.ToArray() -Compress';
    const firstLine = script.indexOf(start), lastLine = script.indexOf(end);
    assert.ok(firstLine >= 0 && lastLine > firstLine);
    const flow = script.slice(firstLine + start.length, lastLine + end.length);
    const setup = String.raw`
function ReferenceNativeType { return 1 }
function ReferenceFile($path) {
  $file=[IO.MemoryStream]::new()
  $script:parents[$path]=$file
  return $file
}
function CompareReferenceStream($file,$sha,$clock,$remaining,$buffer) {
  if (!$file.CanRead) { throw 'closed fixture parent' }
  if ($sha -eq 'different') { return 'different' }
  return 'match'
}
function CompareScriptExecutable($ref,$clock,$remaining,$buffer) {
  if (!$script:parents[$ref.parent].CanRead) { throw 'closed fixture parent' }
  $script:children.Add($ref.parent)
  return 'match'
}
function RunFixture([int]$count) {
  $script:parents=@{}
  $script:children=[Collections.Generic.List[string]]::new()
  $requests=@(for ($i=0;$i -lt $count;$i++) {
    $name=[string]$i
    @{path=$name;sha256=$(if ($i -eq 1) { 'different' } else { 'match' });scriptExecutable=@{parent=$name}}
  })
  $encoded=& {`;
    const finish = String.raw`
  }
  @{serialized=$encoded; parents=$script:parents.Count; children=$script:children.ToArray();
    stillOpen=@($script:parents.Values | Where-Object CanRead).Count}
}
@{one=(RunFixture 1); boundary=(RunFixture 33)} | ConvertTo-Json -Depth 4 -Compress`;
    const command = powershellCommand('fixture', setup + flow + finish, { viaStdin: true });
    const result = spawnSync(command.file, command.args, { input: command.input, encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(result.status, 0);
    const { one, boundary } = JSON.parse(result.stdout);
    assert.deepEqual(JSON.parse(one.serialized), [['match', 'match']]);
    assert.deepEqual([one.parents, one.children, one.stillOpen], [1, ['0'], 0]);
    assert.deepEqual([boundary.parents, boundary.children.length, boundary.stillOpen], [33, 31, 0]);
    assert.ok(!boundary.children.includes('1') && !boundary.children.includes('32'));
    assert.deepEqual(JSON.parse(boundary.serialized), Array.from({ length: 33 }, (_, i) => {
      if (i === 1) return ['different', 'unavailable'];
      return ['match', i === 32 ? 'unavailable' : 'match'];
    }));
  });
}

for (const [label, make] of [
  ['원본 미지정', () => []],
  ['경로 변경', raw => [fixtureReference(raw, { path: referenceTarget + '.other' })]],
  ['다른 등록', raw => [fixtureReference(raw, { id: 'f'.repeat(64) })]],
  ['잘못된 해시', raw => [fixtureReference(raw, { sha256: 'z'.repeat(64) })]],
  ['충돌한 기준', raw => [fixtureReference(raw), fixtureReference(raw, { sha256: 'b'.repeat(64) })]],
  ['원본 수 한도 초과', raw => Array.from({ length: 65 }, () => fixtureReference(raw))],
]) {
  test(label + '에는 원본 대조를 실행하지 않는다', async () => {
    const raw = referenceRow();
    const { report, calls } = await withReferences([raw], make(raw), () => { throw Error('unexpected'); });
    assert.deepEqual(calls.map(c => c.id).sort(), ['logon-tasks', 'startup-locations']);
    assert.deepEqual([report.items[0].status, report.items[0].reference], ['unknown', undefined]);
  });
}

test('지정한 경로와 등록이 같더라도 네트워크·특수 경로나 후보 실행 파일은 열지 않는다', async () => {
  for (const raw of [
    referenceRow({ target: '\\\\server\\private\\sample.py' }),
    referenceRow({ target: 'C:\\Fixture\\..\\other\\sample.py' }),
    referenceRow({ target: 'C:\\Fixture\\sample.py:extra' }),
    referenceRow({ target: 'C:\\Fixture\\NUL.py' }),
    referenceRow({ targetReason: 'system-variable' }),
    referenceRow({ pathState: 'missing' }),
  ]) {
    const { calls, report } = await withReferences([raw], [fixtureReference(raw)], () => { throw Error('unexpected'); });
    assert.equal(calls.length, 2);
    assert.equal(report.items[0].reference, undefined);
  }
});

test('같은 원본과 경로를 참조하는 두 등록은 한 번 해시하고 각각의 결과를 남긴다', async () => {
  const rows = [referenceRow(), referenceRow({ key: 'second' })];
  const { report } = await withReferences(rows, rows.map(raw => fixtureReference(raw)), cmd => {
    assert.equal(JSON.parse(cmd.input).length, 1);
    return json(['match']);
  });
  assert.deepEqual(report.items.map(item => item.reference), ['match', 'match']);
});

for (const [label, reply] of [
  ['명령 거부', () => output('', 5)],
  ['한도 초과', () => { throw Object.assign(new Error('fixture'), { code: 'ETIMEDOUT' }); }],
  ['깨진 응답', () => output('{')],
  ['응답 수 불일치', () => json([])],
  ['알 수 없는 응답', () => json(['PRIVATE-TEXT'])],
  ['파일 접근 제한', () => json(['unavailable'])],
]) {
  test('원본 대조 ' + label + '여도 기존 항목과 미확인 사유를 보존한다', async () => {
    const raw = referenceRow();
    const { report } = await withReferences([raw], [fixtureReference(raw)], reply);
    assert.deepEqual([report.items[0].reference, report.items[0].status, report.items[0].reason],
      ['unavailable', 'unknown', 'script-publisher-unverified']);
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-TEXT/);
  });
}

test('서로 다른 대상의 결과는 해시를 요청한 순서대로 해당 등록에만 반영한다', async () => {
  const rows = [referenceRow(), referenceRow({ key: 'second', target: 'C:\\Fixture\\another.py' })];
  const { calls, report } = await withReferences(rows, rows.map(raw => fixtureReference(raw)), cmd => {
    assert.deepEqual(JSON.parse(cmd.input).map(ref => ref.path), rows.map(raw => raw.target));
    return json(['different', 'match']);
  });
  assert.equal(calls.filter(cmd => cmd.id === 'startup-references').length, 1);
  assert.deepEqual(report.items.map(item => [item.reference, item.status]), [['different', 'warn'], ['match', 'ok']]);
});

test('원본 대조는 재분석과 회수를 거부한 같은 파일 핸들에서 속성, 최종 경로, 크기와 해시를 읽는다', async () => {
  const raw = referenceRow();
  const { report, calls } = await withReferences([raw], [fixtureReference(raw)], () => json(['unavailable']));
  const script = calls.find(cmd => cmd.id === 'startup-references').args.at(-1);
  assert.match(script, /QueryDosDeviceW\(\$drive,\$device,512\)/);
  assert.match(script, /GetDriveTypeW\(\$volumePath\) -ne 3/);
  assert.match(script, /WriteInt32\(\$attrs,3\*\$ptrSize,0x1000\)/);
  assert.match(script, /NtOpenFile\(\$out,0x100081,\$attrs,\$ioStatus,1,0x600060\)/);
  assert.match(script, /GetFileInformationByHandleEx\(\$handle,9,\$flags,8\)/);
  assert.match(script, /GetFinalPathNameByHandleW\(\$handle/);
  assert.match(script, /\[IO.FileStream\]::new\(\$safe,\[IO.FileAccess\]::Read\)/);
  assert.match(script, /\$state=CompareReferenceStream \$file \$request.sha256 \$clock \(\[ref\]\$remaining\) \$buffer/);
  assert.match(script, /\$remaining=256MB/);
  assert.match(script, /\$buffer=\[byte\[\]\]::new\(256KB\)/);
  assert.doesNotMatch(script, /\[IO.File\]::(?:Open|ReadAllBytes)|Add-Type|New-Item/i);
  assert.deepEqual([report.items[0].status, report.items[0].reference], ['unknown', 'unavailable']);
});

if (process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1') {
  test('원본 대조는 256MiB까지 끝까지 읽고 시간·바이트 예산이나 조기 EOF가 걸리면 판정을 보류한다', async () => {
    const { createHash } = require('node:crypto');
    const { spawnSync } = require('node:child_process');
    const { powershellCommand } = require('../src/pc-audit-report.cjs');
    const raw = referenceRow();
    const { calls } = await withReferences([raw], [fixtureReference(raw)], () => json(['unavailable']));
    const script = calls.find(cmd => cmd.id === 'startup-references').args.at(-1);
    const compare = script.match(/function CompareReferenceStream\b[\s\S]*?^\}/m)[0];
    const zeros = Buffer.alloc(1024 * 1024);
    const full = createHash('sha256');
    for (let i = 0; i < 256; i++) full.update(zeros);
    const fullDigest = full.digest('hex');
    const emptyDigest = createHash('sha256').digest('hex');
    const sample = Buffer.alloc(256 * 1024 + 1);
    sample[0] = 1;
    sample[sample.length - 1] = 2;
    const sampleDigest = createHash('sha256').update(sample).digest('hex');
    const fixture = `
${compare}
# 실제 파일을 만들지 않고 버퍼에 0 바이트가 채워진 합성 스트림을 사용한다.
function FixtureStream([long]$size,[long]$available,[bool]$expire) {
  $file=[pscustomobject]@{ Length=$size; Position=0L; Available=$available; Expire=$expire }
  $file | Add-Member ScriptMethod Read {
    param($data,$offset,$take)
    $count=[int][Math]::Min([long]$take,$this.Available-$this.Position)
    $this.Position+=$count
    if ($this.Expire) { $clock.ElapsedMilliseconds=3000 }
    return $count
  }
  return $file
}
$buffer=[byte[]]::new(256KB)
$clock=[pscustomobject]@{ ElapsedMilliseconds=0 }
$budget=256MB
$max=FixtureStream 256MB 256MB $false
$oversized=FixtureStream (256MB+1) (256MB+1) $false
$small=FixtureStream 1 1 $false
$answer=@{}
$answer.oversized=CompareReferenceStream $oversized '${fullDigest}' $clock ([ref]$budget) $buffer
$answer.complete=CompareReferenceStream $max '${fullDigest}' $clock ([ref]$budget) $buffer
$answer.budgetLeft=$budget
$answer.overBudget=CompareReferenceStream $small '${emptyDigest}' $clock ([ref]$budget) $buffer
$answer.unread=@($oversized.Position,$small.Position)
$budget=256MB
$short=FixtureStream 10 3 $false
$answer.shortRead=CompareReferenceStream $short '${emptyDigest}' $clock ([ref]$budget) $buffer
$answer.charged=256MB-$budget
$sample=[byte[]]::new(256KB+1)
$sample[0]=1
$sample[-1]=2
$stream=[IO.MemoryStream]::new($sample,$false)
$answer.boundaryBytes=CompareReferenceStream $stream '${sampleDigest}' $clock ([ref]$budget) $buffer
$stream.Dispose()
$empty=[IO.MemoryStream]::new()
$answer.emptyMatch=CompareReferenceStream $empty '${emptyDigest}' $clock ([ref]$budget) $buffer
$answer.emptyMismatch=CompareReferenceStream $empty '${fullDigest}' $clock ([ref]$budget) $buffer
$late=FixtureStream 1 1 $true
$answer.late=CompareReferenceStream $late '${emptyDigest}' $clock ([ref]$budget) $buffer
$clock.ElapsedMilliseconds=0
$slow=FixtureStream 1MB 1MB $true
$answer.stopped=CompareReferenceStream $slow '${emptyDigest}' $clock ([ref]$budget) $buffer
$answer.slowRead=$slow.Position
$answer | ConvertTo-Json -Compress`;
    const cmd = powershellCommand('fixture', fixture, { viaStdin: true });
    const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      oversized: 'unavailable', complete: 'match', budgetLeft: 0, overBudget: 'unavailable', unread: [0, 0],
      shortRead: 'unavailable', charged: 3, boundaryBytes: 'match', emptyMatch: 'match', emptyMismatch: 'different',
      late: 'unavailable', stopped: 'unavailable', slowRead: 256 * 1024,
    });
  });
}

// ── 해석기·LOLBin·인수·환경 변수 위장 (P1-1) ─────────────────────────────────────────────
const nativeWindows = process.platform === 'win32' && process.env.SOLIO_NATIVE_PE_TEST === '1';
function runPowerShellFixture(input) {
  const { spawnSync } = require('node:child_process');
  const { powershellCommand } = require('../src/pc-audit-report.cjs');
  const cmd = powershellCommand('fixture', input, { viaStdin: true });
  const result = spawnSync(cmd.file, cmd.args, { input: cmd.input, encoding: 'utf8', timeout: 30000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const psFunction = (script, name) => script.match(new RegExp('^function ' + name + '\\b[\\s\\S]*?^\\}', 'm'))[0];

for (const [label, target, publisher, fields] of [
  ['forfiles /c 명령', 'C:\\Windows\\System32\\forfiles.exe', 'Microsoft Windows', { systemPath: true, windowsPath: true }],
  ['certutil 내려받기와 해독', 'C:\\Windows\\System32\\certutil.exe', 'Microsoft Windows', { systemPath: true, windowsPath: true }],
  ['MSBuild 프로젝트 실행', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\MSBuild.exe', 'Microsoft Corporation', { windowsPath: true }],
  ['AutoHotkey64 스크립트 실행', 'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe', 'AutoHotkey Foundation LLC', {}],
]) {
  for (const hasArguments of [true, false]) {
    test('서명된 ' + label + ' 도구는 인수 ' + (hasArguments ? '있음' : '없음') + '에서도 양호로 보지 않는다', async () => {
      for (const source of ['run-user', 'logon-tasks', 'folder-user']) {
        const item = await single({ target, publisher, hasArguments, ...fields }, source);
        assert.deepEqual([item.status, item.reason, item.signatureScope, item.protected, item.signature],
          ['unknown', 'indirect-target', 'launcher', false, 'verified'], source);
      }
    });
  }
}

test('다른 코드를 실행하는 Windows 기본 도구와 해석기 이름은 모두 실행기로 보류한다', async () => {
  const names = ['cmstp.exe', 'InstallUtil.exe', 'RegAsm.exe', 'RegSvcs.exe', 'regsvr32.exe', 'rundll32.exe', 'mshta.exe', 'msiexec.exe',
    'WMIC.exe', 'pcalua.exe', 'conhost.exe', 'wsl.exe', 'bash.exe', 'sh.exe', 'node.exe', 'deno.exe', 'bun.exe', 'perl.exe', 'perl5.38.exe',
    'ruby.exe', 'php.exe', 'java.exe', 'javaw.exe', 'dotnet.exe', 'pwsh.exe', 'AutoHotkey.exe', 'AutoHotkeyU64.exe', 'AutoIt3_x64.exe',
    'python3.13.exe', 'schtasks.exe', 'odbcconf.exe', 'hh.exe', 'electron.exe', 'tclsh86.exe', 'wish.exe', 'lua54.exe'];
  for (const name of names) {
    const item = await single({ target: 'C:\\Tools\\' + name });
    assert.deepEqual([item.status, item.reason, item.signatureScope], ['unknown', 'indirect-target', 'launcher'], name);
  }
  for (const name of ['notepad.exe', 'Discord.exe', 'OneDrive.exe', 'nodejs-helper.exe', 'shelper.exe', 'javascript.exe']) {
    assert.equal((await single({ target: 'C:\\Apps\\' + name })).status, 'ok', name);
  }
});

test('인수가 붙은 운영체제 실행 파일과 코드를 불러오는 옵션은 보류하고 인수만 있는 일반 서명 앱은 그대로 둔다', async () => {
  const system = { target: 'C:\\Windows\\System32\\notepad.exe', publisher: 'Microsoft Windows', systemPath: true, windowsPath: true };
  const cases = [
    ['운영체제 파일, 인수 없음', { ...system }, 'ok'],
    ['운영체제 파일, 인수 있음', { ...system, hasArguments: true }, 'unknown'],
    ['Windows 폴더의 다른 파일, 인수 있음', { target: 'C:\\Windows\\Fixture\\vendor.exe', windowsPath: true, hasArguments: true }, 'unknown'],
    ['다른 위치로 옮긴 Windows 서명 파일, 인수 있음', { target: 'C:\\Fixture\\copied.exe', publisher: 'Microsoft Windows Publisher', hasArguments: true }, 'unknown'],
    ['일반 서명 앱, 인수 있음', { target: 'C:\\Program Files\\Vendor\\app.exe', hasArguments: true }, 'ok'],
    ['일반 서명 앱, 확장 기능 불러오기', { target: 'C:\\Program Files\\Vendor\\browser.exe', hasArguments: true, untrustedArguments: true }, 'unknown'],
    ['보호 프로그램 이름, 인수 있음', { target: 'C:\\Windows\\System32\\SecurityHealthSystray.exe', publisher: 'Microsoft Windows',
      systemPath: true, windowsPath: true, hasArguments: true }, 'unknown'],
  ];
  for (const [label, fields, status] of cases) {
    for (const source of ['run-machine', 'logon-tasks']) {
      const item = await single(fields, source);
      assert.equal(item.status, status, label + ' ' + source);
      if (status === 'unknown') {
        assert.deepEqual([item.reason, item.signatureScope, item.protected, item.impact === 'protected'], ['indirect-target', 'launcher', false, false], label);
      }
    }
  }
});

test('인수 여부는 판정에만 쓰고 공유 보고서와 로컬 보고서에 인수 원문을 싣지 않는다', async () => {
  const fields = { target: 'C:\\Windows\\System32\\notepad.exe', publisher: 'Microsoft Windows', systemPath: true, windowsPath: true,
    hasArguments: true, untrustedArguments: false, arguments: '--PRIVATE-ARGUMENT' };
  for (const redaction of [false, true]) {
    const { report } = await windows({ 'run-user': batch([row(fields)]) }, { redaction });
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-ARGUMENT|hasArguments|untrustedArguments|windowsPath/);
  }
});

if (nativeWindows) {
  test('Run 명령줄의 실행 파일 뒤 인수를 버리지 않고 인수 여부와 코드 불러오기 옵션을 등록 정보에 남긴다', async () => {
    const { calls } = await windows();
    const script = scriptOf(calls.find(c => c.id === 'run-user'));
    const mock = String.raw`
$cache=@{}; $items=[Collections.Generic.List[object]]::new()
function LocalPathState($p,[ref]$reason) { return 'present' }
function FileSignature($p) { return @{signature='verified';publisher='Fixture Publisher';isLauncher=$false;isLibrary=$false;identityUncertain=$false} }
$win=$env:SystemRoot
$commands=@(
  ('"'+$win+'\System32\forfiles.exe" /p C:\ /c "cmd /c start calc"'),
  ($win+'\System32\certutil.exe -urlcache -split -f https://example.invalid/a b'),
  ('"'+$win+'\System32\notepad.exe"'),
  ('"'+$win+'\System32\notepad.exe" C:\Fixture\note.txt'),
  '"C:\Program Files\Vendor\app.exe"   ',
  '"C:\Program Files\Vendor\app.exe" --minimized',
  '"C:\Program Files\Vendor\browser.exe" --load-extension=C:\Fixture\ext',
  'C:\Fixture\electron-app.exe --inspect=9229',
  '"C:\Fixture\space app.exe"--glued'
)
foreach ($command in $commands) { $t=RunTarget $command; AddEntry ('k'+$items.Count) 'fixture' $t.path $null -arguments $t.arguments }
AddEntry 'held' 'fixture' 'C:\Program Files\Vendor\app.exe' $null -heldArguments
ConvertTo-Json -Compress -Depth 4 -InputObject $items.ToArray()`;
    const rows = runPowerShellFixture([psFunction(script, 'AddEntry'), psFunction(script, 'RunTarget'), mock].join('\n'));
    const win = process.env.SystemRoot;
    assert.deepEqual(rows.map(r => [r.target, r.hasArguments, r.untrustedArguments]), [
      [win + '\\System32\\forfiles.exe', true, false], [win + '\\System32\\certutil.exe', true, false],
      [win + '\\System32\\notepad.exe', false, false], [win + '\\System32\\notepad.exe', true, false],
      ['C:\\Program Files\\Vendor\\app.exe', false, false], ['C:\\Program Files\\Vendor\\app.exe', true, false],
      ['C:\\Program Files\\Vendor\\browser.exe', true, true], ['C:\\Fixture\\electron-app.exe', true, true],
      [null, false, false], ['C:\\Program Files\\Vendor\\app.exe', true, true],
    ]);
    assert.ok(rows.slice(0, 4).every(r => r.systemPath === true && r.windowsPath === true));
    assert.doesNotMatch(JSON.stringify(rows), /calc|9229|minimized|note\.txt/);
    const { report } = await windows({ 'run-user': batch(rows) });
    assert.deepEqual(report.items.map(item => [item.status, item.reason]), [
      ['unknown', 'indirect-target'], ['unknown', 'indirect-target'], ['ok', null], ['unknown', 'indirect-target'],
      ['ok', null], ['ok', null], ['unknown', 'indirect-target'], ['unknown', 'indirect-target'],
      ['unknown', 'target-unresolved'], ['unknown', 'indirect-target'],
    ]);
  });
}

test('로그온 작업의 실행 인수도 같은 기준으로 넘기고 DLL·Python 해석 결과에는 붙이지 않는다', async () => {
  const { calls } = await windows();
  const script = scriptOf(calls.find(c => c.id === 'logon-tasks'));
  assert.match(script, /return @\{path=\$p;reason=\$reason;arguments=\[string\]\$action\.Arguments\}/);
  assert.match(script, /AddEntry \$key \$t\.TaskName \$target\.path \$enabled \$target\.reason \$target\.evidence -arguments \$target\.arguments/);
  assert.match(script, /return @\{path=\$scriptFile;reason='python-script'\}/);
  assert.match(script, /return @\{path=\$dll\.path;reason=\$why;differentPublisher=\$dll\.differentPublisher\}/);
});

const developer = 'Developer ID Application: Example Software (ABCDE12345)';
for (const [label, plist, publisher] of [
  ['/bin/ksh 셸 명령', { Label: 'org.fixture.ksh', ProgramArguments: ['/bin/ksh', '-c', 'echo PRIVATE-COMMAND'] }, 'Software Signing'],
  ['/usr/bin/caffeinate가 대신 실행하는 명령', { Label: 'org.fixture.awake', ProgramArguments: ['/usr/bin/caffeinate', '-i', '/Users/Fixture/PRIVATE-COMMAND'] }, 'Software Signing'],
  ['인수 없는 /bin/tcsh', { Label: 'org.fixture.tcsh', Program: '/bin/tcsh' }, 'Software Signing'],
  ['/usr/bin/nohup', { Label: 'org.fixture.nohup', ProgramArguments: ['/usr/bin/nohup', '/Users/Fixture/PRIVATE-COMMAND'] }, 'Software Signing'],
  ['Python 해석기', { Label: 'org.fixture.py', ProgramArguments: ['/usr/local/bin/python3.12', '/Users/Fixture/PRIVATE-COMMAND.py'] }, developer],
  ['ELECTRON_RUN_AS_NODE로 바꾼 Electron 앱', { Label: 'org.fixture.node', ProgramArguments: [macTarget, '/Users/Fixture/PRIVATE-COMMAND.js'],
    EnvironmentVariables: { ELECTRON_RUN_AS_NODE: '1' } }, developer],
  ['DYLD_INSERT_LIBRARIES 주입', { Label: 'org.fixture.dyld', Program: macTarget,
    EnvironmentVariables: { DYLD_INSERT_LIBRARIES: '/Users/Fixture/PRIVATE-COMMAND.dylib' } }, developer],
  ['NODE_OPTIONS 주입', { Label: 'org.fixture.options', Program: macTarget, EnvironmentVariables: { NODE_OPTIONS: '--require /Users/Fixture/PRIVATE-COMMAND.js' } }, developer],
  ['BASH_ENV 주입', { Label: 'org.fixture.bashenv', Program: macTarget, EnvironmentVariables: { LANG: 'C', BASH_ENV: '/Users/Fixture/PRIVATE-COMMAND' } }, developer],
  ['배열로 적힌 환경 변수', { Label: 'org.fixture.envlist', Program: macTarget, EnvironmentVariables: ['DYLD_INSERT_LIBRARIES=/PRIVATE-COMMAND'] }, developer],
  ['실행 루트 변경', { Label: 'org.fixture.root', Program: macTarget, RootDirectory: '/Users/Fixture/PRIVATE-COMMAND' }, developer],
  ['확장 기능 불러오기 옵션', { Label: 'org.fixture.ext', ProgramArguments: [macTarget, '--load-extension=/Users/Fixture/PRIVATE-COMMAND'] }, developer],
  ['원격 디버깅 옵션', { Label: 'org.fixture.debug', ProgramArguments: [macTarget, '--remote-debugging-port=9222'] }, developer],
  ['문자열이 아닌 인수', { Label: 'org.fixture.object', ProgramArguments: [macTarget, { PRIVATE: 'COMMAND' }] }, developer],
  ['Apple 시스템 파일에 붙은 인수', { Label: 'org.fixture.trustd', ProgramArguments: ['/usr/libexec/trustd', '--PRIVATE-COMMAND'] }, 'Software Signing'],
]) {
  test('macOS ' + label + '은 서명이 맞아도 양호나 보호로 보지 않는다', async () => {
    for (const redaction of [false, true]) {
      const { report } = await mac({ 'daemon-system': output('fixture.plist\0') }, { plist: json(plist), 'mac-verify': verified(publisher) }, { redaction });
      const [item] = report.items;
      assert.deepEqual([item.status, item.reason, item.protected, item.impact === 'protected'], ['unknown', 'indirect-target', false, false]);
      assert.doesNotMatch(JSON.stringify(report), /PRIVATE|ELECTRON_RUN_AS_NODE|DYLD_|NODE_OPTIONS|BASH_ENV|9222/);
    }
  });
}

test('macOS의 일반 서명 앱은 평범한 인수와 언어·시간대 환경 변수만 있으면 그대로 양호로 둔다', async () => {
  for (const plist of [
    { Label: 'org.fixture.plain', ProgramArguments: [macTarget, '--background'] },
    { Label: 'org.fixture.locale', Program: macTarget, EnvironmentVariables: { LANG: 'ko_KR.UTF-8', LC_ALL: 'ko_KR.UTF-8', TZ: 'Asia/Seoul' } },
    { Label: 'org.fixture.trustd', Program: '/usr/libexec/trustd' },
  ]) {
    const publisher = plist.Program === '/usr/libexec/trustd' ? 'Software Signing' : developer;
    const { report } = await mac({ 'daemon-system': output('fixture.plist\0') }, { plist: json(plist), 'mac-verify': verified(publisher) });
    assert.equal(report.items[0].status, 'ok', plist.Label);
  }
});

// ── 바로가기(.lnk) 대상 파싱 우회 방지 (P1-2) ─────────────────────────────────────────────
test('시작 폴더 수집기는 바로가기의 보류 사유와 인수 표시를 등록 정보로 넘긴다', async () => {
  const { calls } = await windows();
  for (const id of ['folder-user', 'folder-common']) {
    const script = scriptOf(calls.find(c => c.id === id));
    assert.match(script, /\$shortcut=ShortcutTarget \$file\n\s*\$target=\$shortcut\.path; \$why=\$shortcut\.reason; \$held=\[bool\]\$shortcut\.arguments/);
    assert.match(script, /AddEntry \$n \$n \$target \(StartupApproval '(?:CurrentUser|LocalMachine)' 'StartupFolder' \$n\) \$why -heldArguments:\$held -startupVbs:\(\$ext -ieq '\.vbs'\)/);
    const parser = ['ShortcutLongName', 'ShortcutIdList', 'ShortcutFolderMatches', 'ShortcutTarget'].map(name => psFunction(script, name)).join('\n');
    // Shell의 바로가기 해석은 다른 이름 공간의 구성 요소를 불러올 수 있다. 바이트만 읽는다.
    assert.doesNotMatch(parser, /WScript\.Shell|Shell\.Application|CreateShortcut|IShellLink|SHGetPathFromIDList|ILCreateFromPath|::Resolve/);
  }
});

if (nativeWindows) {
  const fs = require('node:fs'), os = require('node:os'), pathWin = require('node:path').win32;
  const MY_COMPUTER = '20d04fe0-3aea-1069-a2d8-08002b30309d', USERS_FILES = '59031a47-3f72-44a7-89c5-5595fe6b30ee';
  const guidBytes = text => {
    const h = text.replace(/-/g, '');
    return Buffer.from(h.slice(6, 8) + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2) + h.slice(10, 12) + h.slice(8, 10)
      + h.slice(14, 16) + h.slice(12, 14) + h.slice(16), 'hex');
  };
  // 파일 항목 끝에 붙는 0xBEEF0004 판 9 확장 블록. 긴 이름은 46번째 바이트에서 시작한다.
  function extension(name, at) {
    const text = Buffer.from(name + '\0', 'utf16le');
    const ext = Buffer.alloc(46 + text.length + 2);
    ext.writeUInt16LE(ext.length, 0); ext.writeUInt16LE(9, 2); ext.writeUInt32LE(0xbeef0004, 4); ext.writeUInt16LE(46, 16);
    text.copy(ext, 46); ext.writeUInt16LE(at, ext.length - 2);
    return ext;
  }
  function shortName(name) {
    const text = Buffer.from(name.toUpperCase().replace(/[^A-Z0-9.]/g, '_').slice(0, 12) + '\0', 'latin1');
    return text.length % 2 ? Buffer.concat([text, Buffer.alloc(1)]) : text;
  }
  function fileItem(name, type) {
    const head = Buffer.alloc(14);
    head[2] = type; head.writeUInt16LE(type & 1 ? 0x10 : 0x20, 12);
    const primary = shortName(name);
    const item = Buffer.concat([head, primary, extension(name, 14 + primary.length)]);
    item.writeUInt16LE(item.length, 0);
    return item;
  }
  // 사용자 폴더 아래 첫 폴더는 Windows가 'CFSF' 위임 항목으로 저장한다.
  function delegateItem(name) {
    const inner = Buffer.concat([Buffer.alloc(14), shortName(name)]);
    inner[2] = 0x31; inner.writeUInt16LE(0x10, 12); inner.writeUInt16LE(inner.length, 0);
    const sub = Buffer.concat([Buffer.from('CFSF', 'latin1'), inner, Buffer.alloc(2)]);
    const head = Buffer.alloc(6); head[2] = 0x74; head.writeUInt16LE(sub.length, 4);
    const before = Buffer.concat([head, sub, guidBytes('5e591a74-df96-48d3-8d67-1733bcee28ba'), guidBytes('dffacdc5-679f-4156-8947-c5c76bc0b67f')]);
    const item = Buffer.concat([before, extension(name, before.length)]);
    item.writeUInt16LE(item.length, 0);
    return item;
  }
  function rootItem(clsid) {
    const item = Buffer.alloc(20);
    item.writeUInt16LE(20, 0); item[2] = 0x1f; item[3] = 0x50; guidBytes(clsid).copy(item, 4);
    return item;
  }
  function idList(target, root, delegate) {
    const items = [rootItem(root)];
    let names = target.split('\\');
    if (root === USERS_FILES) names = pathWin.relative(process.env.USERPROFILE, target).split('\\');
    else {
      const drive = Buffer.alloc(25);
      drive.writeUInt16LE(25, 0); drive[2] = 0x2f; drive.write(names[0] + '\\', 3, 'latin1');
      items.push(drive); names = names.slice(1);
    }
    names.forEach((name, i) => items.push(delegate && i === 0 ? delegateItem(name) : fileItem(name, i === names.length - 1 ? 0x32 : 0x31)));
    const starts = [];
    let at = 0;
    for (const item of items) { starts.push(at); at += item.length; }
    starts.push(at);
    const body = Buffer.concat([...items, Buffer.alloc(2)]);
    const size = Buffer.alloc(2); size.writeUInt16LE(body.length);
    return { buffer: Buffer.concat([size, body]), starts };
  }
  // VolumeID와 ANSI LocalBasePath만 둔 최소 LinkInfo.
  function linkInfo(target) {
    const volume = Buffer.alloc(17);
    volume.writeUInt32LE(17, 0); volume.writeUInt32LE(3, 4); volume.writeUInt32LE(0x1234abcd, 8); volume.writeUInt32LE(16, 12);
    const base = Buffer.from(target + '\0', 'latin1'), suffix = Buffer.alloc(1);
    const head = Buffer.alloc(28);
    head.writeUInt32LE(28 + volume.length + base.length + suffix.length, 0); head.writeUInt32LE(28, 4); head.writeUInt32LE(1, 8);
    head.writeUInt32LE(28, 12); head.writeUInt32LE(28 + volume.length, 16); head.writeUInt32LE(28 + volume.length + base.length, 24);
    return Buffer.concat([head, volume, base, suffix]);
  }
  function block(signature, body) {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(8 + body.length, 0); head.writeUInt32LE(signature, 4);
    return Buffer.concat([head, body]);
  }
  function knownFolder(guid, offset) {
    const body = Buffer.alloc(20); guidBytes(guid).copy(body); body.writeUInt32LE(offset, 16);
    return block(0xa000000b, body);
  }
  function specialFolder(csidl, offset) {
    const body = Buffer.alloc(8); body.writeInt32LE(csidl, 0); body.writeUInt32LE(offset, 4);
    return block(0xa0000005, body);
  }
  function shortcut({ target, id = target, root = MY_COMPUTER, delegate = false, flags = 0, args, blocks = () => [] }) {
    const header = Buffer.alloc(76);
    header.writeUInt32LE(76, 0);
    Buffer.from('0114020000000000c000000000000046', 'hex').copy(header, 4);
    const list = id ? idList(id, root, delegate) : null;
    header.writeUInt32LE(0x02 | 0x80 | flags | (list ? 0x01 : 0) | (args === undefined ? 0 : 0x20), 20);
    header.writeUInt32LE(0x20, 24); header.writeUInt32LE(1, 60);
    const strings = [];
    if (args !== undefined) { const count = Buffer.alloc(2); count.writeUInt16LE(args.length); strings.push(count, Buffer.from(args, 'utf16le')); }
    return Buffer.concat([header, ...(list ? [list.buffer] : []), linkInfo(target), ...strings, ...blocks(list?.starts), Buffer.alloc(4)]);
  }

  const notepad = 'C:\\Fixture\\App\\notepad.exe';
  const system = process.env.SystemRoot + '\\System32\\notepad.exe';
  const profileApp = process.env.USERPROFILE + '\\Fixture\\Programs\\app.exe';
  const FOLDERID_SYSTEM = '1ac14e77-02e7-4e5d-b744-2eb1ae5198b7', FOLDERID_WINDOWS = 'f38bf404-1d43-42f2-9305-67de0b28fc23';
  const FOLDERID_USERS_FILES = 'f3ce0f7c-4901-4acc-8648-d5d44b04ef8f';
  const held = { path: null, reason: 'indirect-target', arguments: false };
  const lnkCases = [
    ['① 대상 목록과 LinkInfo가 같은 정상 바로가기', { target: notepad }, { path: notepad, reason: null, arguments: false }],
    ['② LinkInfo 무시(ForceNoLinkInfo) 표시를 켠 조작 바로가기', { target: notepad, flags: 0x100 }, held],
    ['③ 실행 인수(HasArguments)가 있는 바로가기', { target: notepad, args: '/c PRIVATE-ARGUMENT' }, { path: notepad, reason: null, arguments: true }],
    ['④ LinkInfo는 notepad.exe인데 대상 목록은 다른 exe인 조작 바로가기', { target: notepad, id: 'C:\\Fixture\\App\\evil.exe' }, held],
    ['대상 목록이 다른 폴더의 같은 이름 파일', { target: notepad, id: 'C:\\Fixture\\Other\\notepad.exe' }, held],
    ['환경 변수 경로(HasExpString) 표시', { target: notepad, flags: 0x200, blocks: () => [block(0xa0000001, Buffer.alloc(0x314 - 8))] }, held],
    ['표시 없이 넣은 환경 변수 경로 블록', { target: notepad, blocks: () => [block(0xa0000001, Buffer.alloc(0x314 - 8))] }, held],
    ['설치 관리자 경로(HasDarwinID) 표시', { target: notepad, flags: 0x1000 }, held],
    ['Vista 이후 대체 대상 목록 블록', { target: notepad, blocks: () => [block(0xa000000c, Buffer.alloc(2))] }, held],
    ['지금 위치와 같은 시스템 폴더 블록', { target: system, blocks: s => [specialFolder(37, s[4]), knownFolder(FOLDERID_SYSTEM, s[4])] },
      { path: system, reason: null, arguments: false }],
    ['다른 폴더로 바꿔 끼우는 특수 폴더 블록', { target: notepad, blocks: s => [knownFolder(FOLDERID_WINDOWS, s[3])] }, held],
    ['다른 폴더로 바꿔 끼우는 이전 형식 특수 폴더 블록', { target: notepad, blocks: s => [specialFolder(36, s[3])] }, held],
    ['항목 경계가 아닌 특수 폴더 위치', { target: system, blocks: s => [knownFolder(FOLDERID_SYSTEM, s[4] + 1)] }, held],
    ['앱이 따로 등록할 수 있는 알려진 폴더 블록', { target: system, blocks: s => [knownFolder('11111111-2222-4333-8444-555555555555', s[4])] }, held],
    ['대상 목록 없이 LinkInfo만 있는 바로가기', { target: notepad, id: null }, { path: notepad, reason: null, arguments: false }],
    ['해석하지 않는 이름 공간에서 시작하는 대상 목록', { target: notepad, root: 'd3162b92-9365-467a-956b-92703aca08af' }, held],
    ['내 사용자 폴더에서 시작하는 대상 목록', { target: profileApp, root: USERS_FILES, delegate: true,
      blocks: s => [specialFolder(-1, s[1]), knownFolder(FOLDERID_USERS_FILES, s[1])] }, { path: profileApp, reason: null, arguments: false }],
    ['내 사용자 폴더 대상 목록과 다른 LinkInfo', { target: profileApp, id: process.env.USERPROFILE + '\\Fixture\\Programs\\other.exe', root: USERS_FILES }, held],
    ['끝이 잘린 추가 블록', { target: notepad, blocks: () => [Buffer.from([0, 1, 0, 0, 1, 0, 0, 0xa0])] }, { path: null, reason: null, arguments: false }],
  ];

  test('바로가기는 대상 목록과 LinkInfo가 일치하고 실행 대상을 바꾸는 표시가 없을 때만 경로를 믿는다', async () => {
    const { calls } = await windows();
    const script = scriptOf(calls.find(c => c.id === 'folder-user'));
    const functions = ['ShortcutLongName', 'ShortcutIdList', 'ShortcutKnownFolder', 'ShortcutFolderMatches', 'ShortcutTarget']
      .map(name => psFunction(script, name)).join('\n');
    const folder = fs.mkdtempSync(pathWin.join(os.tmpdir(), 'solio-lnk-'));
    try {
      const files = lnkCases.map(([, spec], i) => {
        const file = pathWin.join(folder, 'case-' + i + '.lnk');
        fs.writeFileSync(file, shortcut(spec));
        return file;
      });
      const list = Buffer.from(JSON.stringify(files)).toString('base64');
      const answers = runPowerShellFixture(functions
        + "\n$files=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + list + "')))\n"
        + '$answers=foreach ($file in $files) { $r=ShortcutTarget $file; [ordered]@{path=$r.path;reason=$r.reason;arguments=[bool]$r.arguments} }\n'
        + 'ConvertTo-Json -Compress -InputObject @($answers)');
      for (const [i, [label, , expected]] of lnkCases.entries()) assert.deepEqual(answers[i], expected, label);

      // 수집 결과로 넘어간 뒤에도 보류한 바로가기는 확인 불가(indirect-target)로 남고 가짜 LinkInfo 경로를 실행 대상으로 쓰지 않는다.
      const rows = answers.slice(0, 4).map((answer, i) => row({ key: 'case-' + i + '.lnk', target: answer.path, targetReason: answer.reason,
        pathState: answer.path ? 'present' : 'unknown', signature: answer.path ? 'verified' : 'unknown', publisher: answer.path ? 'Microsoft Windows' : null,
        hasArguments: answer.arguments, untrustedArguments: answer.arguments }));
      const { report } = await windows({ 'folder-user': batch(rows) });
      assert.deepEqual(report.items.map(item => [item.status, item.reason, item.target]), [
        ['ok', null, notepad], ['unknown', 'indirect-target', null], ['unknown', 'indirect-target', notepad], ['unknown', 'indirect-target', null],
      ]);
      assert.doesNotMatch(JSON.stringify(report), /evil\.exe|PRIVATE-ARGUMENT/);
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });
}

// ── 작업 관리자의 시작 앱 켜기·끄기(StartupApproved) 반영 (P2-3) ─────────────────────────
test('시작 앱 켜짐 여부는 등록 위치에 맞는 StartupApproved 값에서 읽고 값을 바꾸지 않는다', async () => {
  const { calls } = await windows();
  const script = id => scriptOf(calls.find(c => c.id === id));
  assert.match(script('run-user'), /StartupApproval 'CurrentUser' \$approved \$n/);
  assert.match(script('run-machine'), /StartupApproval 'LocalMachine' \$approved \$n/);
  assert.match(script('run-machine'), /\$approved = if \(\$view -eq 'Registry32' -and \[Environment\]::Is64BitOperatingSystem\) \{ 'Run32' \} else \{ 'Run' \}/);
  assert.match(script('folder-user'), /StartupApproval 'CurrentUser' 'StartupFolder' \$n/);
  assert.match(script('folder-common'), /StartupApproval 'LocalMachine' 'StartupFolder' \$n/);
  const tasks = script('logon-tasks');
  assert.doesNotMatch(tasks.slice(tasks.indexOf('$principal=[Security.Principal')), /StartupApproval /);
  const reader = psFunction(script('run-user'), 'StartupApproval');
  assert.match(reader, /Explorer\\StartupApproved\\'\+\$list,\$false\)/);
  assert.match(reader, /GetValueKind\(\$name\) -ne 'Binary'/);
  assert.doesNotMatch(reader, /SetValue|DeleteValue|CreateSubKey|DeleteSubKey|,\$true\)/);
});

test('작업 관리자에서 끈 시작 앱은 결과에 남기되 조치 카드에서 뺀다', async () => {
  const { buildAuditReport } = require('../src/pc-audit-report.cjs');
  const security = { platform: 'win32', checks: [], ports: [] };
  const rows = [
    row({ key: 'approved-off', signature: 'unsigned', publisher: null, enabled: false }),
    row({ key: 'approved-off-launcher', target: 'C:\\Windows\\System32\\cmd.exe', enabled: false }),
    row({ key: 'approved-off-missing', pathState: 'missing', signature: 'unknown', publisher: null, enabled: false }),
    row({ key: 'no-approval-data', signature: 'unsigned', publisher: null, enabled: null }),
    row({ key: 'approved-on', signature: 'unsigned', publisher: null, enabled: true }),
  ];
  for (const source of ['run-user', 'run-machine', 'folder-user', 'folder-common']) {
    const { report } = await windows({ [source]: batch(rows) });
    assert.deepEqual(report.items.map(item => [item.enabled, item.impact]), [[false, 'low'], [false, 'low'], [false, 'low'], [null, 'medium'], [true, 'medium']]);
    for (const redaction of [false, true]) {
      const built = buildAuditReport(security, report, { redaction });
      const cards = built.actions.filter(action => action.id.startsWith('startup-'));
      assert.deepEqual(cards.map(card => [card.id, card.count]), [['startup-' + source + '-warn-review', 2]], source);
      assert.equal(built.startup.items.length, 5);
    }
  }
});

if (nativeWindows) {
  test('StartupApproved 첫 바이트의 마지막 비트로 켜짐과 꺼짐을 가르고 값이 없으면 기존처럼 모른다고 둔다', async () => {
    const { calls } = await windows();
    const script = scriptOf(calls.find(c => c.id === 'run-user'));
    const missing = 'SolioFixtureMissing-' + process.pid + '-' + Date.now();
    const fixture = [psFunction(script, 'StartupApprovedState'), psFunction(script, 'StartupApproval'), String.raw`
$answers=[Collections.Generic.List[object]]::new()
foreach ($data in @([byte[]]@(2,0,0,0), [byte[]]@(3,0,0,0), [byte[]]@(6), [byte[]]@(7), [byte[]]@(4), [byte[]]@(0), [byte[]]@(1))) { $answers.Add((StartupApprovedState $data)) }
$answers.Add((StartupApprovedState ([byte[]]@())))
$answers.Add((StartupApprovedState 'x'))
$answers.Add((StartupApprovedState $null))
$answers.Add((StartupApprovedState 2))
$answers.Add((StartupApproval 'CurrentUser' 'Run' '${missing}'))
$answers.Add((StartupApproval 'CurrentUser' '${missing}' 'x'))
$answers.Add((StartupApproval 'LocalMachine' 'StartupFolder' ''))
ConvertTo-Json -Compress -InputObject $answers.ToArray()`].join('\n');
    assert.deepEqual(runPowerShellFixture(fixture), [true, false, true, false, true, true, false, null, null, null, null, null, null, null]);
  });
}

// ── PowerShell 명령줄 길이 여유 (P3-3) ─────────────────────────────────────────────────────
test('모든 PowerShell 수집 명령줄은 Windows 한도 32,767자보다 충분히 짧고 긴 수집기는 표준 입력으로 보낸다', async () => {
  const { collectSecurityAudit } = require('../src/pc-security-audit.cjs');
  const quote = value => '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
  const individual = await windows();
  const grouped = await groupedWindows(cmd => cmd.id === 'startup-locations' ? json(emptyLocations()) : batch([]));
  const fallback = await groupedWindows(cmd => {
    if (cmd.id === 'startup-locations') throw Object.assign(new Error('fixture'), { code: 'ETIMEDOUT' });
    return batch([]);
  });
  const reference = referenceRow();
  const unpaired = await withReferences([reference], [fixtureReference(reference)], () => json(['unavailable']));
  const pairedRow = pairedScriptRow();
  const paired = await withPairedReferences([pairedRow], [pairedReference(pairedRow)], () => json([['unavailable', 'unavailable']]));
  const security = [];
  await collectSecurityAudit({ platform: 'win32', runner: cmd => { security.push(cmd); return { code: 1, stdout: '' }; } });
  const commands = [...individual.calls, ...grouped.calls, ...fallback.calls, ...unpaired.calls, ...paired.calls, ...security];
  assert.deepEqual([...new Set(commands.map(cmd => cmd.id))].sort(), [...winSources, 'startup-locations', 'startup-references',
    'firewall', 'encryption', 'updates', 'ports', 'screenLock', 'sleep'].sort());
  assert.ok(paired.calls.some(cmd => cmd.id === 'startup-references' && /CompareScriptExecutable/.test(cmd.args.at(-1))));
  for (const cmd of commands) {
    assert.match(cmd.file, /powershell\.exe$/i);
    const length = [cmd.file, ...cmd.args].map(quote).join(' ').length + 1;
    assert.ok(length <= 31000, cmd.id + ' 명령줄 ' + length + '자');
  }
  // 대체 경로로 다시 읽는 개별 시작 위치와 예약 작업도 고정 스크립트를 명령줄에 싣지 않는다.
  for (const cmd of [...individual.calls, ...fallback.calls.filter(c => winSources.includes(c.id))]) {
    assert.ok(cmd.input && /function AddEntry/.test(cmd.input), cmd.id);
    assert.doesNotMatch(cmd.args.at(-1), /function AddEntry|PLACEHOLDER/);
  }
});
