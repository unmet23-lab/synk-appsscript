'use strict';
// 서버에 접속하거나 보호 설정을 바꾸지 않고, 현재 사용자에게 보이는 운영체제 값만 읽는다.
const { readCommand, powershellCommand } = require('./pc-audit-report.cjs');
const {
  readSecurityPortsAsync,
  readSecurityScreenLockAsync,
  readSecuritySleepAsync,
  readSecurityFirewallAsync,
  readSecurityEncryptionAsync,
} = require('./pc-audit-native.cjs');

const TITLES = {
  firewall: '방화벽', encryption: '시스템 디스크 보호', updates: '보안 업데이트',
  ports: '외부 연결을 기다리는 프로그램', screenLock: '화면 잠금', sleep: '자동 절전',
};
const REASONS = {
  permission: '확인 불가(관리자 권한 필요)',
  timeout: '정해진 시간 안에 확인하지 못했습니다.',
  'output-limit': '운영체제의 응답이 너무 커서 확인하지 못했습니다.',
  'invalid-output': '운영체제의 응답을 읽을 수 없습니다.',
  unavailable: '이 PC에서 설정을 확인하지 못했습니다.',
};
const DAY = 86400000;
const REVIEW_PORTS = new Set([21, 23, 135, 137, 138, 139, 445, 2375, 3389, 5900, 6379, 9200, 27017]);
// RPC와 파일 공유는 기본 시스템 서비스도 연다. 포트 목록에 표시하고 용도를 확인하도록 안내한다.
const SYSTEM_SHARING = new Set([135, 137, 138, 139, 445]);

const WINDOWS = {
  firewall: `
$profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore | ForEach-Object {
  [pscustomobject]@{ name = [string]$_.Name; enabled = [string]$_.Enabled }
})
ConvertTo-Json -Compress -InputObject $profiles`,
  encryption: String.raw`
$state = $null; $failure = $null
try {
  $volume = Get-BitLockerVolume -MountPoint $env:SystemDrive
  if ([string]$volume.ProtectionStatus) { $state = [pscustomobject]@{ protection = [string]$volume.ProtectionStatus; volume = [string]$volume.VolumeStatus } }
} catch { $failure = $_ }
if (!$state) {
  # 일반 권한에서는 파일 탐색기가 드라이브에 표시하는 BitLocker 보호 값만 읽는다. 설정은 바꾸지 않는다.
  $shell = $null
  try {
    $shell = New-Object -ComObject Shell.Application
    $value = $shell.NameSpace($env:SystemDrive + '\').Self.ExtendedProperty('System.Volume.BitLockerProtection')
    if ($value -is [int] -or $value -is [uint32] -or $value -is [int16] -or $value -is [uint16] -or $value -is [byte]) { $state = [pscustomobject]@{ shell = [int]$value } }
  } catch {} finally {
    if ($shell -and [Runtime.InteropServices.Marshal]::IsComObject($shell)) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
  }
}
# 두 방법 모두 읽지 못하면 원래 오류(권한 부족 등)를 그대로 알린다.
if (!$state -and $failure) { throw $failure }
if (!$state) { $state = [pscustomobject]@{ protection = ''; volume = '' } }
$state | ConvertTo-Json -Compress`,
  updates: `
$session = New-Object -ComObject Microsoft.Update.Session
$searcher = $session.CreateUpdateSearcher()
$searcher.Online = $false
$searcher.CanAutomaticallyUpgradeService = $false
# 보안 업데이트 분류. 숨겨 둔 미설치 업데이트도 포함한다.
$result = $searcher.Search("IsInstalled=0 and Type='Software' and CategoryIDs contains '0FA1201D-4330-4FA8-8AE9-B877473B6441'")
if ([int]$result.ResultCode -ne 2) { throw 'Incomplete update history' }
$date = (New-Object -ComObject Microsoft.Update.AutoUpdate).Results.LastSearchSuccessDate
$scan = if ($date -and $date.Year -ge 2000) { [DateTime]::SpecifyKind($date, 'Utc').ToString('o') }
[pscustomobject]@{ pending = $result.Updates.Count; scannedAt = $scan } | ConvertTo-Json -Compress`,
  ports: `
$owners = @{}
$listeners = @(Get-CimInstance -Namespace root/StandardCimv2 -ClassName MSFT_NetTCPConnection -Filter "State=2 AND (LocalAddress='0.0.0.0' OR LocalAddress='::')" -Property LocalAddress,LocalPort,OwningProcess | ForEach-Object {
  $owner = [int]$_.OwningProcess
  $owners[$owner] = $null
  [pscustomobject]@{ address = [string]$_.LocalAddress; port = [int]$_.LocalPort; pid = $owner; process = $null }
})
if ($owners.Count) {
  Get-Process -Id ([int[]]$owners.Keys) -ErrorAction SilentlyContinue | ForEach-Object { $owners[[int]$_.Id] = $_.ProcessName }
  foreach ($row in $listeners) { $row.process = $owners[$row.pid] }
}
ConvertTo-Json -Compress -InputObject $listeners`,
  sleep: String.raw`
$result = @(& "$env:SystemRoot\System32\powercfg.exe" /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE)
if ($LASTEXITCODE -ne 0) { throw 'Power settings unavailable' }
$tail = @($result | Where-Object { $_ -match '\S' } | Select-Object -Last 2)
if ($tail.Count -ne 2) { throw 'Incomplete power settings' }
# 번역된 설명과 OEM 코드 페이지 문자는 내보내지 않는다. 마지막 두 현재 값이 AC와 DC다.
foreach ($line in $tail) {
  if ($line -notmatch ':\s*(0x[0-9a-f]{1,8})\s*$') { throw 'Missing power setting' }
  Write-Output ("index: " + $Matches[1])
}`,
  screenLock: String.raw`
function Read-Settings($key) {
  try { Get-ItemProperty -LiteralPath $key } catch [System.Management.Automation.ItemNotFoundException] { $null }
}
$machine = Read-Settings 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$policy = Read-Settings 'HKCU:\Software\Policies\Microsoft\Windows\Control Panel\Desktop'
$user = Read-Settings 'HKCU:\Control Panel\Desktop'
function Value($name) { if ($null -ne $policy.$name) { $policy.$name } else { $user.$name } }
# 기본 시스템 폴더에 실제로 있는 보호기만 확인한다. 미지정, 사용자 지정 경로, 읽기 실패는 잠금을 보장하지 않는다.
$exe = [Environment]::ExpandEnvironmentVariables([string](Value 'SCRNSAVE.EXE')).Trim().Trim('"')
$sys = [Environment]::SystemDirectory
if ($exe -match '^[\w .-]+\.scr$') { $exe = [IO.Path]::Combine($sys,$exe) }
$saver = $false
if ($exe -match '^[A-Za-z]:\\[^:*?"<>|]+\.scr$' -and [IO.Path]::GetDirectoryName($exe) -ieq $sys -and [IO.File]::Exists($exe)) {
  $saver = !([IO.File]::GetAttributes($exe) -band [IO.FileAttributes]::ReparsePoint)
}
[pscustomobject]@{ inactivity = $machine.InactivityTimeoutSecs; active = Value 'ScreenSaveActive'; secure = Value 'ScreenSaverIsSecure'; seconds = Value 'ScreenSaveTimeOut'; saverSelected = $saver } | ConvertTo-Json -Compress`,
};

function item(id, status, message, details = {}) {
  return { id, status, title: TITLES[id], message, details };
}
function unknown(id, reason = 'invalid-output', details = {}) {
  return { ...item(id, 'unknown', REASONS[reason] || REASONS.unavailable, details), reason };
}
const int = v => Number.isSafeInteger(v) && v >= 0;
const flag = v => [true, 'True', '1', 1].includes(v) ? true : [false, 'False', '0', 0].includes(v) ? false : null;
const seconds = v => int(v) ? v : typeof v === 'string' && /^\d{1,10}$/.test(v) ? Number(v) : null;
function parseWinFirewall(raw) {
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) return unknown('firewall');
  const profiles = {};
  for (const name of ['Domain', 'Private', 'Public']) {
    const matches = rows.filter(r => r?.name === name);
    profiles[name] = matches.length === 1 ? flag(matches[0].enabled) : null;
  }
  const values = Object.values(profiles);
  if (values.includes(false)) return item('firewall', 'risk', '방화벽이 꺼진 네트워크 설정이 있습니다.', { profiles });
  if (values.includes(null)) return unknown('firewall', 'unavailable', { profiles });
  return item('firewall', 'ok', '세 가지 네트워크 설정에서 모두 방화벽이 켜져 있습니다.', { profiles });
}
function parseMacFirewall(raw) {
  const state = raw.match(/\bState\s*=\s*([012])\s*\)/i);
  if (!state) return unknown('firewall');
  return state[1] === '0' ? item('firewall', 'risk', 'Mac 방화벽이 꺼져 있습니다.')
    : item('firewall', 'ok', state[1] === '2' ? 'Mac 방화벽이 불필요한 외부 연결을 모두 차단합니다.' : 'Mac 방화벽이 켜져 있습니다.');
}

// 탐색기의 System.Volume.BitLockerProtection 값. 1 켜짐, 2 꺼짐, 3 암호화 중, 4 해독 중, 5 보호 일시 중지다.
// 그 밖의 값은 뜻을 단정하지 않고 확인 불가로 둔다.
const SHELL_PROTECTION = {
  1: ['ok', '시스템 디스크의 암호화 보호가 켜져 있습니다.'],
  2: ['risk', '시스템 디스크의 암호화 보호가 꺼져 있습니다.'],
  3: ['warn', '디스크 암호화 상태가 바뀌는 중이거나 일시 정지되어 있습니다.'],
  4: ['warn', '디스크 암호화 상태가 바뀌는 중이거나 일시 정지되어 있습니다.'],
  5: ['risk', '시스템 디스크의 암호화 보호가 일시 중지되어 있습니다.'],
};
function parseEncryption(raw, mac) {
  let on, off, changing;
  if (mac) {
    on = /^FileVault is On\.\s*$/im.test(raw);
    off = /^FileVault is Off\.\s*$/im.test(raw);
    changing = /(?:decryption|encryption) in progress/i.test(raw);
  } else {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object' && Object.hasOwn(v, 'shell')) {
      const known = Number.isSafeInteger(v.shell) && Object.hasOwn(SHELL_PROTECTION, v.shell) ? SHELL_PROTECTION[v.shell] : null;
      return known ? item('encryption', known[0], known[1]) : unknown('encryption', 'unavailable');
    }
    on = v?.protection === 'On' && v?.volume === 'FullyEncrypted';
    off = v?.protection === 'Off';
    changing = ['EncryptionInProgress', 'DecryptionInProgress', 'EncryptionPaused', 'DecryptionPaused'].includes(v?.volume);
  }
  if (changing) return item('encryption', 'warn', '디스크 암호화 상태가 바뀌는 중이거나 일시 정지되어 있습니다.');
  if (on && !off) return item('encryption', 'ok', '시스템 디스크의 암호화 보호가 켜져 있습니다.');
  if (off && !on) return item('encryption', 'risk', '시스템 디스크의 암호화 보호가 꺼져 있습니다.');
  return unknown('encryption');
}

function updateCheck(pending, scannedAt, now) {
  if (!int(pending)) return unknown('updates');
  const scan = typeof scannedAt === 'string' ? Date.parse(scannedAt) : NaN;
  const ageDays = Number.isFinite(scan) && scan > 0 && now >= scan ? Math.floor((now - scan) / DAY) : null;
  const info = { pending, ageDays };
  if (pending > 0) return item('updates', 'warn', '이 PC의 기록에 설치를 기다리는 업데이트가 있습니다.', info);
  if (ageDays === null) return unknown('updates', 'unavailable', info);
  if (ageDays > 14) return item('updates', 'warn', '마지막으로 업데이트를 확인한 지 2주가 넘었습니다.', info);
  return item('updates', 'ok', '최근 이 PC가 확인한 기록에는 대기 중인 업데이트가 없습니다.', info);
}
function parseMacPending(raw) {
  if (/^\s*No new software available\.?\s*$/im.test(raw) && !/^\s*\*\s+Label:/im.test(raw)) return 0;
  const labels = [...raw.matchAll(/^\s*\*\s+Label:\s*(\S[^\r\n]*)$/gim)];
  if (!labels.length) return null;
  // 운영체제/보안 패치만 센다. 이름만으로 종류를 가를 수 없는 목록은 최신으로 표시하지 않는다.
  const os = labels.filter(m => /\b(?:macOS|OS X|Security Update|Rapid Security Response)\b/i.test(m[1]));
  return os.length || null;
}
async function macUpdates(opts, now) {
  const [list, date] = await Promise.all([
    readCommand(opts, { id: 'updates', file: '/usr/sbin/softwareupdate', args: ['--list', '--no-scan'] }),
    readCommand(opts, { id: 'updatesDate', file: '/usr/bin/defaults', args: ['read', '/Library/Preferences/com.apple.SoftwareUpdate', 'LastFullSuccessfulDate'] }),
  ]);
  if (!list.ok) return unknown('updates', list.reason);
  const pending = parseMacPending(list.stdout + '\n' + list.stderr);
  if (!date.ok && !pending) return unknown('updates', date.reason);
  return updateCheck(pending, date.ok ? date.stdout.trim() : null, now);
}

function winLock(raw) {
  const v = JSON.parse(raw);
  const policy = seconds(v?.inactivity);
  const saver = seconds(v?.seconds);
  const enabled = flag(v?.active), locked = flag(v?.secure);
  // Windows의 비활성 잠금 정책도 화면 보호기를 호출한다. 정책 시간만으로 실제 잠금을 단정하지 않는다.
  const saverReady = enabled === true && v?.saverSelected === true;
  const policyTimer = policy > 0 && policy <= 599940 ? policy : null;
  const timers = saverReady ? [policyTimer, locked ? saver : null].filter(n => n > 0) : [];
  if (timers.length) {
    const after = Math.min(...timers);
    return item('screenLock', after > 900 ? 'warn' : 'ok', `PC를 쓰지 않으면 늦어도 ${after}초 뒤 화면이 잠기도록 설정되어 있습니다.`, { seconds: after });
  }
  if (policy === 0 && (enabled === false || locked === false || saver === 0)) {
    return item('screenLock', 'warn', '확인한 설정에는 자리를 비울 때 화면을 자동으로 잠그는 시간이 없습니다.');
  }
  return unknown('screenLock', 'unavailable');
}
async function macLock(opts) {
  // 최근 macOS에서는 screensaver 설정 키가 비어 있어도 실제 화면 잠금이 켜져 있을 수 있다.
  const reply = await readCommand(opts, { id: 'screenLock', file: '/usr/sbin/sysadminctl', args: ['-screenLock', 'status'] });
  if (!reply.ok) return unknown('screenLock', reply.reason);
  const output = reply.stdout + '\n' + reply.stderr;
  if (/\bscreenLock is off\.?\s*$/im.test(output)) return item('screenLock', 'warn', '화면이 꺼졌다가 켜질 때 암호를 요구하는 설정이 꺼져 있습니다.');
  const match = /\bscreenLock delay is (immediate|\d{1,10}(?:\.\d{1,9})?)(?:\s+seconds?)?\.?\s*$/im.exec(output);
  if (!match) return unknown('screenLock');
  const grace = match[1].toLowerCase() === 'immediate' ? 0 : Math.ceil(Number(match[1]));
  if (grace === 2147483647) return item('screenLock', 'warn', '화면이 꺼진 뒤 암호를 요구하지 않도록 설정되어 있습니다.');
  return item('screenLock', grace > 300 ? 'warn' : 'ok', grace === 0 ? '화면이 꺼지거나 화면 보호기가 켜지면 바로 암호를 요구합니다.' : `화면이 꺼지거나 화면 보호기가 켜지면 ${grace}초 뒤 암호를 요구합니다.`, { seconds: grace });
}

function sleepResult(profiles) {
  const values = Object.values(profiles);
  if (values.includes(0)) return item('sleep', 'warn', '자동 절전 시간이 꺼진 전원 설정이 있습니다.', { seconds: profiles });
  if (!values.length || values.includes(null)) return unknown('sleep', 'invalid-output', { seconds: profiles });
  return item('sleep', 'ok', '사용하지 않을 때 PC가 자동으로 절전 상태에 들어가도록 설정되어 있습니다.', { seconds: profiles });
}
function parseSleep(raw, mac) {
  if (!mac) {
    // 전원 설정의 단위/범위 줄은 건너뛰고 끝의 AC, DC 현재 값만 받는다.
    const lines = raw.trimEnd().split(/\r?\n/).slice(-2);
    const indexes = lines.map(line => /:\s*0x([\da-f]{1,8})\s*$/i.exec(line));
    if (indexes.length !== 2 || indexes.some(i => !i)) return unknown('sleep');
    return sleepResult({ ac: parseInt(indexes[0][1], 16), battery: parseInt(indexes[1][1], 16) });
  }
  let source;
  const profiles = {};
  const names = { 'AC Power': 'ac', 'Battery Power': 'battery', 'UPS Power': 'ups' };
  for (const line of raw.trim().split(/\r?\n/)) {
    const heading = /^([\w ]+):\s*$/.exec(line.trim());
    if (heading) {
      source = names[heading[1]];
      if (source) profiles[source] = null;
      continue;
    }
    const timer = /^\s*sleep\s+(\d{1,8})\s*$/.exec(line);
    if (timer && source) profiles[source] = Number(timer[1]) * 60;
  }
  return sleepResult(profiles);
}

const wildcard = address => address === '0.0.0.0' || address === '::';
const portNumber = n => Number.isInteger(n) && n > 0 && n <= 65535;
function cleanProcessName(name) {
  return typeof name === 'string' ? name.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 256) : '';
}
function listener(address, port, pid, processName, redact) {
  return { address, port, protocol: 'tcp', pid: !redact && int(pid) ? pid : null, process: !redact && processName ? processName : null, risk: REVIEW_PORTS.has(port) };
}
function portResult(rows, complete, mappingComplete, reason) {
  const unique = new Map(rows.map(p => [JSON.stringify([p.address, p.port, p.pid, p.process]), p]));
  const ports = [...unique.values()].sort((a,b) => a.port-b.port || a.address.localeCompare(b.address) || (a.pid ?? 0)-(b.pid ?? 0));
  const details = { count: new Set(ports.map(p => p.address + '/' + p.port)).size, processMappingComplete: mappingComplete };
  let check;
  if (ports.some(p => p.risk && !SYSTEM_SHARING.has(p.port))) check = item('ports', 'risk', '원격 접속이나 데이터 전송에 자주 쓰이는 연결이 열려 있습니다. 필요한 기능인지 먼저 확인해 주세요.', details);
  else if (!complete) check = unknown('ports', reason || 'unavailable', details);
  else if (ports.length) check = item('ports', 'warn', '다른 기기의 연결을 기다리는 프로그램이 있습니다. 사용 중인 프로그램인지 확인해 주세요.', details);
  else check = item('ports', 'ok', '모든 네트워크 주소에서 연결을 기다리는 TCP 포트가 없습니다.', details);
  return { check, ports, portsComplete: complete };
}
function winPorts(raw, redact) {
  const records = JSON.parse(raw);
  if (!Array.isArray(records)) return portResult([], false, false, 'invalid-output');
  let complete = true, mapped = true;
  const rows = [];
  for (const row of records) {
    if (typeof row?.address !== 'string' || !portNumber(row?.port)) { complete = false; continue; }
    if (!wildcard(row.address)) continue;
    const name = cleanProcessName(row.process);
    if (!name || !int(row.pid)) mapped = false;
    rows.push(listener(row.address, row.port, row.pid, name, redact));
  }
  return portResult(rows, complete, mapped);
}

// netstat에서 소켓을 읽고, 현재 권한으로 lsof에 보이는 프로그램 이름만 붙인다.
function macSockets(raw) {
  const lines = raw.trim().split(/\r?\n/);
  const header = lines.findIndex(l => /^Proto\s+Recv-Q\s+Send-Q\s+Local Address\s+Foreign Address/i.test(l.trim()));
  const sockets = new Set();
  if (header < 0) return { complete: false, sockets };
  let complete = true;
  for (const line of lines.slice(header+1)) {
    if (!line.trim()) continue;
    const row = /^tcp(46|4|6)\s+\d+\s+\d+\s+(\S+)\s+\S+\s+([A-Z][A-Z0-9_]*)(?:\s|$)/.exec(line.trim());
    if (!row) { complete = false; continue; }
    if (row[3] !== 'LISTEN') continue;
    const endpoint = /^(.+)\.(\d+)$/.exec(row[2]);
    if (!endpoint || !portNumber(Number(endpoint[2]))) { complete = false; continue; }
    const bind = endpoint[1], port = Number(endpoint[2]);
    if (bind === '*' || wildcard(bind)) {
      if (bind === '0.0.0.0' || (bind === '*' && row[1].includes('4'))) sockets.add('0.0.0.0|' + port);
      if (bind === '::' || (bind === '*' && row[1].includes('6'))) sockets.add('::|' + port);
    }
  }
  return { complete, sockets };
}

function macOwners(raw) {
  const owners = new Map();
  let pid, name, family;
  for (const line of raw.split(/\r?\n/)) {
    const val = line.slice(1);
    switch (line[0]) {
      case 'p': pid = /^\d+$/.test(val) ? Number(val) : null; name = null; family = null; break;
      case 'c': name = cleanProcessName(val); break;
      case 'f': family = null; break;
      case 't': family = val; break;
      case 'n': {
        const m = /^(?:\*|0\.0\.0\.0|\[::\]):(\d+)$/.exec(val);
        if (!m || !portNumber(Number(m[1])) || !int(pid) || !['IPv4','IPv6'].includes(family)) break;
        if ((val.startsWith('0.0.0.0:') && family !== 'IPv4') || (val.startsWith('[::]:') && family !== 'IPv6')) break;
        const key = `${family === 'IPv4' ? '0.0.0.0' : '::'}|${Number(m[1])}`;
        if (!owners.has(key)) owners.set(key, []);
        owners.get(key).push({ pid, name });
        break;
      }
    }
  }
  return owners;
}
async function collectPorts(opts, mac) {
  if (!mac) {
    if (!opts.runner) {
      const native = await readSecurityPortsAsync({ timeoutMs: opts.timeoutMs || 20000 });
      if (Array.isArray(native)) {
        try { return winPorts(JSON.stringify(native), opts.redact || opts.redaction); }
        catch {}
      }
    }
    const reply = await readCommand(opts, powershellCommand('ports', WINDOWS.ports));
    if (!reply.ok) return portResult([], false, false, reply.reason);
    try { return winPorts(reply.stdout, opts.redact || opts.redaction); }
    catch { return portResult([], false, false, 'invalid-output'); }
  }
  const [net, lsof] = await Promise.all([
    readCommand(opts, { id: 'ports', file: '/usr/sbin/netstat', args: ['-an', '-p', 'tcp'] }),
    readCommand(opts, { id: 'portOwners', file: '/usr/sbin/lsof', args: ['-nP', '-a', '-iTCP', '-sTCP:LISTEN', '-Fpcftn'], acceptExitCodes: [0,1] }),
  ]);
  const inventory = net.ok ? macSockets(net.stdout) : { complete: false, sockets: new Set() };
  const owners = lsof.ok ? macOwners(lsof.stdout) : new Map();
  // 소켓 목록이 불완전하면 lsof에서 확인한 주소도 표시한다. 같은 주소의 소유자는 한 번만 결합한다.
  if (!inventory.complete) for (const key of owners.keys()) inventory.sockets.add(key);
  const rows = [];
  let mapped = true;
  for (const key of inventory.sockets) {
    const [address, port] = key.split('|');
    const matches = owners.get(key);
    if (!matches?.length || matches.some(owner => !owner.name)) mapped = false;
    for (const owner of matches || [{}]) rows.push(listener(address, Number(port), owner.pid, owner.name, opts.redaction || opts.redact));
  }
  return portResult(rows, inventory.complete, inventory.complete && mapped, net.ok ? 'invalid-output' : net.reason);
}

async function collectSecurityAudit(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== 'win32' && platform !== 'darwin') return { platform: 'unsupported', checks: Object.keys(TITLES).map(id => unknown(id, 'unavailable')), ports: [], portsComplete: false };
  const mac = platform === 'darwin';
  const now = typeof options.now === 'function' ? Number(options.now()) : Date.now();
  async function run(id, file, args, parse) {
    const command = file ? { id, file, args } : powershellCommand(id, WINDOWS[id]);
    const reply = await readCommand(options, command);
    if (!reply.ok) return unknown(id, reply.reason);
    try { return parse(reply.stdout); } catch { return unknown(id); }
  }
  const nativeTimeoutMs = options.timeoutMs || 20000;
  async function runWin(id, nativeFn, parse) {
    if (!options.runner && typeof nativeFn === 'function') {
      const native = await nativeFn({ timeoutMs: nativeTimeoutMs });
      if (native != null) {
        try {
          const raw = id === 'sleep' && typeof native?.raw === 'string'
            ? native.raw
            : typeof native === 'string' ? native : JSON.stringify(native);
          const result = parse(raw);
          if ((result && result.status !== 'unknown') || id === 'screenLock') return result;
        } catch {}
      }
    }
    return run(id, null, null, parse);
  }
  const checks = await Promise.all([
    mac ? run('firewall', '/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate'], parseMacFirewall)
      : runWin('firewall', readSecurityFirewallAsync, parseWinFirewall),
    mac ? run('encryption', '/usr/bin/fdesetup', ['status'], raw => parseEncryption(raw, true))
      : runWin('encryption', readSecurityEncryptionAsync, raw => parseEncryption(raw, false)),
    mac ? macUpdates(options, now) : run('updates', null, null, raw => {
      const state = JSON.parse(raw);
      return updateCheck(state?.pending, state?.scannedAt, now);
    }),
    collectPorts(options, mac),
    mac ? macLock(options) : runWin('screenLock', readSecurityScreenLockAsync, winLock),
    mac ? run('sleep', '/usr/bin/pmset', ['-g', 'custom'], raw => parseSleep(raw, true))
      : runWin('sleep', readSecuritySleepAsync, raw => parseSleep(raw, false)),
  ]);
  const { check, ports, portsComplete } = checks[3];
  checks[3] = check;
  return { platform, checks, ports, portsComplete };
}

module.exports = { collectSecurityAudit };
