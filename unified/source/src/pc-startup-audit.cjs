'use strict';

// 등록 정보와 로컬 실행 파일의 서명만 읽는다. 명령줄 인수와 plist 환경 변수는 보고서에 넣지 않는다.
const { createHash } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { readCommand, powershellCommand, startupScope, STARTUP_UNKNOWN, startupReason, startupUnknownMessage, startupUnknownCounts,
  startupViewEvidence, verifiedViewsMessage, startupHistory, scriptExecutableMessage, DLL_ENTRY_VERIFIED, REFERENCE_MATCH, REFERENCE_DIFFERENT } = require('./pc-audit-report.cjs');
const { readStartupRunKeysAsync } = require('./pc-audit-native.cjs');

const locations = Object.freeze({
  'run-user': '작업 관리자 > 시작 앱 (현재 사용자)',
  'run-machine': '작업 관리자 > 시작 앱 (모든 사용자)',
  'folder-user': '파일 탐색기 주소창에 shell:startup 입력',
  'folder-common': '파일 탐색기 주소창에 shell:common startup 입력',
  'logon-tasks': '작업 스케줄러 > 작업 스케줄러 라이브러리',
  'agent-user': 'Finder > 이동 > 폴더로 이동 > ~/Library/LaunchAgents',
  'agent-system': 'Finder > 이동 > 폴더로 이동 > /Library/LaunchAgents',
  'daemon-system': 'Finder > 이동 > 폴더로 이동 > /Library/LaunchDaemons',
});
const PATH_STATES = ['present', 'missing', 'unknown'];
const SIGNATURES = ['verified', 'unsigned', 'invalid', 'unknown'];
const WINDOWS_CORE = new Set(['securityhealthsystray.exe', 'securityhealthservice.exe', 'sgrmbroker.exe', 'ctfmon.exe']);
const APPLE_CORE = new Set(['securityd', 'trustd', 'loginwindow', 'softwareupdated', 'coreaudiod']);
const HEAVIER = new Set(['teams.exe', 'ms-teams.exe', 'onedrive.exe', 'dropbox.exe', 'steam.exe', 'discord.exe',
  'microsoft teams', 'onedrive', 'dropbox', 'steam', 'discord']);
// 다른 파일이나 명령을 대신 실행하는 셸, 스크립트 해석기, 운영체제 실행 도구(LOLBin)다.
// 이 파일의 서명은 실제로 시작할 프로그램의 서명이 아니다. Windows는 .exe가 붙은 이름도 같게 본다.
const LAUNCHER_NAMES = [
  'cmd', 'command', 'powershell', 'powershell_ise', 'pwsh', 'wscript', 'cscript', 'mshta', 'rundll32', 'regsvr32', 'msiexec',
  'explorer', 'conhost', 'svchost', 'dllhost', 'taskhostw', 'taskeng', 'mmc', 'forfiles', 'certutil', 'msbuild', 'cmstp',
  'installutil', 'regasm', 'regsvcs', 'wmic', 'pcalua', 'pcwrun', 'wsl', 'wslhost', 'schtasks', 'at', 'sc', 'runas', 'control',
  'hh', 'odbcconf', 'msdt', 'presentationhost', 'ieexec', 'infdefaultinstall', 'syncappvpublishingserver', 'scriptrunner',
  'mavinject', 'atbroker', 'ftp', 'msxsl', 'xwizard', 'verclsid', 'bitsadmin', 'diskshadow', 'register-cimprovider', 'csi',
  'rcsi', 'dnx', 'electron', 'busybox', 'git-bash', 'mintty', 'py', 'pyw', 'node', 'deno', 'bun', 'wperl', 'php-win', 'php-cgi',
  'java', 'javaw', 'jshell', 'dotnet', 'mono', 'rscript', 'osascript', 'osacompile', 'automator', 'swift',
  'sh', 'bash', 'zsh', 'ksh', 'mksh', 'tcsh', 'csh', 'dash', 'fish', 'env', 'open', 'launchctl', 'caffeinate', 'arch', 'nohup',
  'xargs', 'nice', 'sudo', 'su', 'script', 'time', 'timeout', 'login', 'screen', 'tmux', 'expect', 'find', 'awk',
];
const LAUNCHER = new RegExp('^(?:' + LAUNCHER_NAMES.join('|') + '|pythonw?(?:\\d+(?:\\.\\d+)*)?t?(?:_d)?|perl[\\d.]*|ruby[\\d.]*w?'
  + '|php[\\d.]*|lua(?:jit)?[\\d.]*|tclsh[\\d.]*|wish[\\d.]*|autohotkey\\w*|autoit3\\w*)(?:\\.exe)?$', 'i');
// 서명된 앱에 다른 코드를 불러오게 하는 Chromium·Electron 계열 옵션이다. 인수 원문은 보고서에 넣지 않는다.
const CODE_FLAGS = /(?:^|[\s"])--?(?:inspect(?:-brk|-port)?|remote-debugging-[a-z]+|load-extension|js-flags|[a-z-]*cmd-prefix|gpu-launcher|browser-subprocess-path|ms-enable-electron-run-as-node)(?=[=\s"]|$)/i;
// launchd 환경 변수 가운데 언어와 시간대 말고는 동적 라이브러리, 해석기, 셸 시작 파일을 바꿀 수 있다.
const SAFE_LAUNCH_ENV = /^(?:LANG|LANGUAGE|LC_[A-Z]+|TZ)$/;

function cleanText(value, limit = 1024) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, limit) : '';
}

function isProtected(platform, base, row, publisher) {
  if (platform === 'darwin') {
    return APPLE_CORE.has(base) && /^\/(?:System\/Library\/|usr\/(?:libexec|sbin)\/)/.test(row.target) &&
      ['Software Signing', 'Apple Mac OS Application Signing'].includes(publisher);
  }
  if (row.systemPath === true && /\\system32\\[^\\]+$/i.test(row.target) && WINDOWS_CORE.has(base)) {
    return /^(?:Microsoft Windows(?: Publisher)?|Microsoft Corporation)$/i.test(publisher);
  }
  if (row.driverPath !== true) return false;
  if (base === 'rtkauduservice64.exe') return /^Realtek Semiconductor Corp\.?$/i.test(publisher);
  if (base === 'nvcontainer.exe') return /^NVIDIA Corporation$/i.test(publisher);
  if (base === 'igfxcuiservice.exe') return /^Intel Corporation$/i.test(publisher);
  return false;
}

// 운영체제에 딸린 실행 파일은 인수만으로 다른 파일이나 명령을 다룰 수 있다. 인수가 붙으면 그 서명을 시작 프로그램에 돌리지 않는다.
function systemBinary(platform, row, target, publisher) {
  if (platform === 'darwin') return /^\/(?:bin|sbin|usr\/(?:bin|sbin|libexec)|System|Library\/Apple)\//.test(target) || publisher === 'Software Signing';
  return row.systemPath === true || row.windowsPath === true || /^Microsoft Windows(?: Publisher)?$/i.test(publisher);
}

// id는 등록 위치와 등록 이름에서 만든다. 앱을 업데이트해 실행 경로나 서명이 달라져도 유지된다.
// 공유용은 동적 이름, 발행자, 경로를 숨기고 고정된 위치 안내, 상태와 식별용 해시만 남긴다.
function classifyStartupItem(platform, source, row, { redaction = false } = {}) {
  if (!Object.hasOwn(locations, source) || !row || typeof row.key !== 'string' || !row.key.trim()) return null;
  const windows = platform === 'win32';
  const key = windows ? row.key.toLowerCase() : row.key;
  const id = createHash('sha256').update(JSON.stringify([platform, source, key])).digest('hex');
  // 긴 경로의 마지막 파일 이름도 실행기 판정에 사용한다.
  const pathLimit = windows ? 32767 : 4096;
  const target = typeof row.target === 'string' && row.target.length <= pathLimit ? cleanText(row.target, pathLimit) : '';
  const base = (windows ? path.win32 : path.posix).basename(target).toLowerCase();
  const dllEnvironment = ['dll-environment-cache', 'dll-environment-unchecked'].includes(row.targetReason);
  const pathState = target && PATH_STATES.includes(row.pathState) && !(dllEnvironment && row.pathState === 'missing')
    ? row.pathState : 'unknown';
  const evidence = startupViewEvidence(source, row.targetReason, row.evidence);
  const bothViews = ['com-views-verified', 'com-views-signed'].includes(row.targetReason);
  const acrossViews = windows && bothViews && !!evidence && row.target == null;
  const history = windows && startupHistory(source, row.history);
  const script = windows && row.targetReason === 'python-script';
  const signature = acrossViews ? 'verified' : !script && pathState === 'present' && SIGNATURES.includes(row.signature) ? row.signature : 'unknown';
  const scriptExecutable = windows && ['folder-user', 'folder-common'].includes(source) && pathState === 'present'
    && base.endsWith('.vbs') && ['missing', 'invalid-signature', 'present', 'verified-signature', 'unavailable'].includes(row.scriptExecutable) ? row.scriptExecutable : null;
  const publisher = signature === 'verified' && !acrossViews ? cleanText(row.publisher) : '';
  // 서명된 해석기가 다른 파일이나 명령을 실행할 때 그 서명을 실제 시작 프로그램에 돌리지 않는다.
  // 코드를 불러오는 인수, 실행 환경을 바꾸는 변수, 운영체제 실행 파일에 붙은 인수도 같은 이유로 판정을 보류한다.
  const heldLaunch = row.untrustedArguments === true || row.untrustedEnvironment === true
    || (row.hasArguments === true && systemBinary(platform, row, target, publisher));
  const wrapper = LAUNCHER.test(base) || (windows && row.isLauncher === true) || heldLaunch;
  const dllAction = dllEnvironment || ['dll-entrypoint', 'dll-entrypoint-verified'].includes(row.targetReason);
  const registeredLibrary = row.targetReason === 'com-handler' || dllAction;
  const verifiedEntry = windows && source === 'logon-tasks' && ['dll-entrypoint-verified', 'dll-environment-cache'].includes(row.targetReason)
    && base.endsWith('.dll') && row.isLibrary === true && signature === 'verified' && !wrapper && row.identityUncertain !== true;
  const uncertainImage = windows && signature === 'verified' && (row.identityUncertain === true ||
    (typeof row.isLibrary === 'boolean' && row.isLibrary !== registeredLibrary));
  const protectedItem = signature === 'verified' && !wrapper && !uncertainImage && row.targetReason !== 'system-variable'
    && isProtected(platform, base, row, publisher);
  const enabled = typeof row.enabled === 'boolean' ? row.enabled : null;
  let impact = 'medium';
  if (protectedItem) impact = 'protected';
  else if (enabled === false || pathState === 'missing' || row.onDemand === true) impact = 'low';
  else if (HEAVIER.has(base)) impact = 'high';

  let status, message, reason = null;
  // 작업 엔진은 예전 환경을 보관할 수 있다. 현재 등록 기준의 파일 정보와 실제 실행 대상의 판정은 별개다.
  if (acrossViews) {
    status = 'ok'; message = verifiedViewsMessage(evidence);
  } else if (bothViews || (row.targetReason === 'com-single-view' && !evidence)) {
    status = 'unknown'; reason = 'com-view'; message = STARTUP_UNKNOWN[reason];
  } else if (script && pathState === 'present') {
    status = 'unknown'; reason = 'script-publisher-unverified'; message = STARTUP_UNKNOWN[reason];
  } else if (row.targetReason === 'system-variable' && pathState === 'present' && (!wrapper || signature === 'invalid')) {
    status = 'unknown'; reason = 'task-environment-cache';
    message = startupUnknownMessage(reason, null, windows && source === 'logon-tasks' && signature === 'verified');
  } else if (protectedItem) {
    status = enabled === false ? 'warn' : 'ok';
    message = enabled === false ? '이 보호 프로그램은 로그인할 때 시작하지 않도록 설정되어 있어요. 보호 프로그램에서 현재 설정을 확인하세요.'
      : '운영체제나 장치를 보호하는 프로그램이므로 켜 둔 채로 사용하세요.';
  } else if (pathState === 'missing') {
    status = 'warn'; message = '등록된 실행 파일을 찾지 못했어요. 앱을 지운 뒤 남은 항목인지 확인하세요.';
  } else if (signature === 'invalid') {
    status = 'risk'; message = '파일의 서명이 맞지 않아요. 앱을 열기 전에 게시자에게 확인하세요.';
  } else if (scriptExecutable === 'invalid-signature') {
    status = 'risk';
  } else if (scriptExecutable === 'missing') {
    status = 'warn';
  } else if (scriptExecutable === 'unavailable') {
    status = 'unknown'; reason = 'script-executable-unavailable';
  } else if (scriptExecutable && signature === 'verified') {
    if (scriptExecutable === 'verified-signature') status = 'ok';
    else { status = 'unknown'; reason = 'script-executable-unverified'; }
  } else if (pathState === 'unknown' || signature === 'unknown' || wrapper) {
    status = 'unknown';
    if (pathState === 'unknown') reason = dllEnvironment ? 'system-variable' : startupReason(row.targetReason, target ? 'path-unavailable' : 'target-unresolved');
    else if (wrapper) reason = 'indirect-target';
    else reason = startupReason(row.signatureReason, 'signature-unavailable');
    message = startupUnknownMessage(reason, evidence);
  } else if (uncertainImage) {
    status = 'unknown'; reason = 'launcher-identity-unavailable'; message = STARTUP_UNKNOWN[reason];
  } else if (signature === 'unsigned') {
    status = 'warn'; message = '서명으로 게시자를 확인할 수 없어요. 아는 앱인지 등록 위치에서 살펴보세요.';
  } else if (row.targetReason === 'com-handler') {
    status = 'ok'; message = '현재 계정에서 확인할 수 있는 등록 구성 요소 파일의 서명을 확인했습니다.';
  } else if (dllAction) {
    if (verifiedEntry && row.targetReason === 'dll-entrypoint-verified') {
      status = 'ok'; message = DLL_ENTRY_VERIFIED;
    } else {
      reason = dllEnvironment ? (verifiedEntry ? 'dll-environment-cache' : 'dll-environment-unchecked') : 'dll-entrypoint-unchecked';
      status = 'unknown'; message = STARTUP_UNKNOWN[reason];
    }
  } else if (enabled === false || row.onDemand === true) {
    status = 'ok'; message = '항상 시작하도록 등록된 항목은 아니에요. 필요한 때에 쓰는 앱인지 살펴보세요.';
  } else if (impact === 'high') {
    status = 'ok'; message = '로그인할 때 시간이 더 걸릴 수 있어요. 매번 필요한 앱인지 살펴보세요.';
  } else {
    status = 'ok'; message = '서명이 확인된 항목이에요. 앱의 용도를 알고 있을 때만 시작 설정을 바꾸세요.';
  }
  let signatureScope;
  if (acrossViews) signatureScope = 'registered-views';
  else if (row.targetReason === 'system-variable' && pathState === 'present') signatureScope = 'current-environment-file';
  else if (dllAction && pathState === 'present') signatureScope = 'registered-library';
  else if (wrapper && pathState === 'present') signatureScope = 'launcher';
  if (scriptExecutable) message = scriptExecutableMessage(scriptExecutable, status, signature, null) || message;
  return {
    id, source, name: redaction ? '시작 프로그램' : cleanText(row.name) || '이름을 알 수 없는 항목',
    target: redaction ? null : target || null, pathState, signature, publisher: redaction ? null : publisher || null,
    enabled, protected: protectedItem, impact, status, reason, ...(evidence && { evidence }),
    ...(signatureScope && { signatureScope }), ...(verifiedEntry && { entryPoint: 'verified' }),
    ...(scriptExecutable && { scriptExecutable }),
    ...(history && { history }), location: locations[source], message,
  };
}

// Windows PowerShell 5의 Add-Type은 임시 DLL을 쓴다. 기존 WinVerifyTrust 함수를 메모리에만 선언한다.
// 0x1010은 인증서 URL을 로컬 캐시에서만 읽고 폐기 목록을 갱신하지 않도록 한다.
const WINDOWS_PATH = String.raw`
function LocalPathState([string]$p, [ref]$reason) {
  if ($p -notmatch '^[A-Za-z]:\\' -or $p.Substring(2) -match '[:%"*?<>|\x00-\x1f]|[. ](\\|$)|(^|\\)(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|\\|$)') {
    if ($null -ne $reason) { $reason.Value = 'unsafe-path' }
    return 'unknown'
  }
  try {
    $root = $p.Substring(0,3)
    if ([IO.DriveInfo]::new($root).DriveType -ne 'Fixed') {
      if ($null -ne $reason) { $reason.Value = 'nonlocal-path' }
      return 'unknown'
    }
    $walk = $root
    $a = [IO.File]::GetAttributes($walk)
    foreach ($part in $p.Substring(3).Split('\', [StringSplitOptions]::RemoveEmptyEntries)) {
      if ($a -band [IO.FileAttributes]::ReparsePoint) {
        if ($null -ne $reason) { $reason.Value = 'linked-path' }
        return 'unknown'
      }
      $walk = [IO.Path]::Combine($walk,$part)
      $a = [IO.File]::GetAttributes($walk)
    }
    if ($a -band [IO.FileAttributes]::ReparsePoint) {
      if ($null -ne $reason) { $reason.Value = 'linked-path' }
      return 'unknown'
    }
    if ($a -band [IO.FileAttributes]::Directory) { return 'directory' }
    return 'present'
  } catch {
    $err = $_.Exception.GetBaseException()
    if ($err -is [IO.FileNotFoundException] -or $err -is [IO.DirectoryNotFoundException]) { return 'missing' }
    if ($null -ne $reason) {
      $reason.Value = if ($err -is [UnauthorizedAccessException]) { 'path-access' } else { 'path-unavailable' }
    }
    return 'unknown'
  }
}
`;
const WINDOWS_SIGNATURES = WINDOWS_PATH + String.raw`
$items = [Collections.Generic.List[object]]::new()
$entryLimit = 512
$partial = $false
# 다른 파일이나 명령을 실행하는 도구의 원래 파일 이름. 이 서명을 실제로 시작할 프로그램에 돌리지 않는다.
$launcherPattern = '${LAUNCHER.source}'
$cache = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
function LocalTrustType {
  $asm = [AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('SolioLocalTrust'), 'Run')
  $module = $asm.DefineDynamicModule('Local')
  $t = $module.DefineType('LocalTrust','Public, Abstract, Sealed')
  $import = [Runtime.InteropServices.DllImportAttribute]
  $fields = [Reflection.FieldInfo[]]@($import.GetField('ExactSpelling'), $import.GetField('SetLastError'))
  $attribute = [Reflection.Emit.CustomAttributeBuilder]::new($import.GetConstructor([Type[]]@([string])),
    [object[]]@('wintrust.dll'), $fields, [object[]]@($true,$true))
  $methods = @{
    WinVerifyTrust = @([int],[IntPtr],[IntPtr],[IntPtr])
    WTHelperProvDataFromStateData = @([IntPtr],[IntPtr])
    WTHelperGetProvSignerFromChain = @([IntPtr],[IntPtr],[uint32],[int],[uint32])
    WTHelperGetProvCertFromChain = @([IntPtr],[IntPtr],[uint32])
    CryptCATAdminAcquireContext2 = @([int],[IntPtr],[IntPtr],[IntPtr],[IntPtr],[uint32])
    CryptCATAdminCalcHashFromFileHandle2 = @([int],[IntPtr],[IntPtr],[IntPtr],[IntPtr],[uint32])
    CryptCATAdminEnumCatalogFromHash = @([IntPtr],[IntPtr],[IntPtr],[uint32],[uint32],[IntPtr])
    CryptCATCatalogInfoFromContext = @([int],[IntPtr],[IntPtr],[uint32])
    CryptCATAdminReleaseCatalogContext = @([int],[IntPtr],[IntPtr],[uint32])
    CryptCATAdminReleaseContext = @([int],[IntPtr],[uint32])
  }
  foreach ($method in $methods.GetEnumerator()) {
    $types = $method.Value
    $definition = $t.DefineMethod($method.Key,'Public, Static, PinvokeImpl',$types[0],
      [Type[]]($types[1..($types.Count-1)]))
    $definition.SetCustomAttribute($attribute)
    $definition.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
  }
  return $t.CreateType()
}

function SignatureResult($signature, $reason=$null, $publisher=$null) {
  return @{signature=$signature;publisher=$publisher;reason=$reason}
}
function SignatureFailure([int]$code) {
  if ($code -in 5,0x80070005) { return 'signature-access' }
  if ($code -in 32,33,0x80070020,0x80070021) { return 'signature-busy' }
  if ($code -in 11,193,0x8007000B,0x800700C1,0x800B0003,0x80092002,0x80092009) { return 'signature-format' }
  if ($code -in 0x800B0004,0x800B0101,0x800B0109,0x800B010A,0x800B010C,0x800B0110,0x800B0111,
    0x80092013,0x80092026,0x80096004,0x80096005) { return 'signature-trust' }
  return 'signature-unavailable'
}
function TrustBuffer([int]$size, [Collections.Generic.List[IntPtr]]$allocated) {
  $marshal = [Runtime.InteropServices.Marshal]
  $buffer = $marshal::AllocHGlobal($size)
  $allocated.Add($buffer)
  $marshal::Copy([byte[]]::new($size),0,$buffer,$size)
  return $buffer
}

function VerifyLocalSignature([IntPtr]$guid, [int]$choice, [IntPtr]$subject) {
  $marshal = [Runtime.InteropServices.Marshal]
  $allocated = [Collections.Generic.List[IntPtr]]::new()
  # WINTRUST_DATA: union pointer, state action/handle and provider flags have native alignment.
  if ([IntPtr]::Size -eq 8) { $size=88; $ui=24; $kind=32; $payload=40; $action=48; $state=56; $flags=72 }
  else { $size=52; $ui=12; $kind=20; $payload=24; $action=28; $state=32; $flags=40 }
  $data = [IntPtr]::Zero
  $called = $false
  try {
    $data = TrustBuffer $size $allocated
    $marshal::WriteInt32($data,0,$size)
    $marshal::WriteInt32($data,$ui,2)
    $marshal::WriteInt32($data,$kind,$choice)
    $marshal::WriteIntPtr($data,$payload,$subject)
    $marshal::WriteInt32($data,$action,1) # WTD_STATEACTION_VERIFY
    $marshal::WriteInt32($data,$flags,0x1010)
    $called = $true
    $trust = $script:trustType::WinVerifyTrust([IntPtr]::new(-1),$guid,$data)
    $nativeError = $marshal::GetLastWin32Error()
    if ($trust -eq 0x80096010) { return (SignatureResult 'invalid') } # TRUST_E_BAD_DIGEST
    if ($trust -ne 0) {
      if ($choice -eq 1 -and $trust -eq 0x800B0100) { # TRUST_E_NOSIGNATURE
        $reason = if ($nativeError -eq $trust) { 'no-embedded-signature' } else { SignatureFailure $nativeError }
        $finding = SignatureResult 'unknown' $reason
        $finding.checkCatalog = $true
        return $finding
      }
      return (SignatureResult 'unknown' (SignatureFailure $trust))
    }

    # 검증 결과에서 고른 서명자의 잎 인증서만 게시자 판정에 쓴다.
    $stateHandle = $marshal::ReadIntPtr($data,$state)
    if ($stateHandle -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $provider = $script:trustType::WTHelperProvDataFromStateData($stateHandle)
    if ($provider -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $signer = $script:trustType::WTHelperGetProvSignerFromChain($provider,0,0,0)
    if ($signer -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $certInfo = $script:trustType::WTHelperGetProvCertFromChain($signer,0)
    if ($certInfo -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $context = $marshal::ReadIntPtr($certInfo,[IntPtr]::Size) # CRYPT_PROVIDER_CERT.pCert
    if ($context -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($context)
    try {
      $publisher=$cert.GetNameInfo('SimpleName',$false)
      $sha=[Security.Cryptography.SHA256]::Create()
      try { $certificate=[Convert]::ToBase64String($sha.ComputeHash($cert.RawData)) } finally { $sha.Dispose() }
    } finally { $cert.Dispose() }
    if ([string]::IsNullOrWhiteSpace($publisher)) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $result=SignatureResult 'verified' $null $publisher
    $result.certificate=$certificate # 같은 서명 인증서인지 프로세스 안에서만 비교한다.
    return $result
  } finally {
    if ($called) {
      $marshal::WriteInt32($data,$action,2) # WTD_STATEACTION_CLOSE
      try { [void]$script:trustType::WinVerifyTrust([IntPtr]::new(-1),$guid,$data) } catch {}
    }
    foreach ($ptr in $allocated) { $marshal::FreeHGlobal($ptr) }
  }
}

function CatalogSignature([IO.FileStream]$stream, [IntPtr]$memberPath, [IntPtr]$guid, [string]$algorithm) {
  $marshal = [Runtime.InteropServices.Marshal]
  $allocated = [Collections.Generic.List[IntPtr]]::new()
  $admin = $catalog = [IntPtr]::Zero
  try {
    $outAdmin = TrustBuffer ([IntPtr]::Size) $allocated
    $algoName = $marshal::StringToHGlobalUni($algorithm); $allocated.Add($algoName)
    if (!$script:trustType::CryptCATAdminAcquireContext2($outAdmin,[IntPtr]::Zero,$algoName,[IntPtr]::Zero,0)) {
      return (SignatureResult 'unknown' (SignatureFailure ($marshal::GetLastWin32Error())))
    }
    $admin = $marshal::ReadIntPtr($outAdmin)
    if ($admin -eq [IntPtr]::Zero) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $fileHandle = $stream.SafeFileHandle.DangerousGetHandle()
    $hashSize = TrustBuffer 4 $allocated
    $stream.Position = 0
    if (!$script:trustType::CryptCATAdminCalcHashFromFileHandle2($admin,$fileHandle,$hashSize,[IntPtr]::Zero,0)) {
      return (SignatureResult 'unknown' (SignatureFailure ($marshal::GetLastWin32Error())))
    }
    $length = $marshal::ReadInt32($hashSize)
    if ($length -le 0 -or $length -gt 64) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $hash = TrustBuffer $length $allocated
    $stream.Position = 0
    if (!$script:trustType::CryptCATAdminCalcHashFromFileHandle2($admin,$fileHandle,$hashSize,$hash,0)) {
      return (SignatureResult 'unknown' (SignatureFailure ($marshal::GetLastWin32Error())))
    }
    if ($marshal::ReadInt32($hashSize) -ne $length) { return (SignatureResult 'unknown' 'signature-unavailable') }
    $hashBytes = [byte[]]::new($length)
    $marshal::Copy($hash,$hashBytes,0,$length)
    $tag = $marshal::StringToHGlobalUni([BitConverter]::ToString($hashBytes).Replace('-','')); $allocated.Add($tag)

    $previous = TrustBuffer ([IntPtr]::Size) $allocated
    $catalogInfo = TrustBuffer 524 $allocated # CATALOG_INFO: DWORD and WCHAR[MAX_PATH]
    # WINTRUST_CATALOG_INFO: catalog path, tag and the original member handle and digest.
    if ([IntPtr]::Size -eq 8) { $size=72; $lengthOffset=48; $adminOffset=64 }
    else { $size=40; $lengthOffset=28; $adminOffset=36 }
    $subject = TrustBuffer $size $allocated
    $marshal::WriteInt32($subject,0,$size)
    $marshal::WriteIntPtr($subject,(8+[IntPtr]::Size),$tag)
    $marshal::WriteIntPtr($subject,(8+2*[IntPtr]::Size),$memberPath)
    $marshal::WriteIntPtr($subject,(8+3*[IntPtr]::Size),$fileHandle)
    $marshal::WriteIntPtr($subject,(8+4*[IntPtr]::Size),$hash)
    $marshal::WriteInt32($subject,$lengthOffset,$length)
    $marshal::WriteIntPtr($subject,$adminOffset,$admin)
    $failure = $null
    for ($i=0; $i -lt 8 -and $script:catalogClock.ElapsedMilliseconds -lt 3000; $i++) {
      # 열거 API가 이전 HCATINFO를 인계받는다. 중간에 끝나면 마지막 핸들만 닫는다.
      $marshal::WriteIntPtr($previous,$catalog)
      $prior = if ($i -eq 0) { [IntPtr]::Zero } else { $previous }
      $catalog = $script:trustType::CryptCATAdminEnumCatalogFromHash($admin,$hash,$length,0,$prior)
      $nativeError = $marshal::GetLastWin32Error()
      if ($catalog -eq [IntPtr]::Zero) {
        if ($failure) { return $failure }
        if ($nativeError -in 1168,259) { return (SignatureResult 'absent') } # ERROR_NOT_FOUND / ERROR_NO_MORE_ITEMS
        return (SignatureResult 'unknown' (SignatureFailure $nativeError))
      }
      $marshal::WriteInt32($catalogInfo,0,524)
      if (!$script:trustType::CryptCATCatalogInfoFromContext($catalog,$catalogInfo,0)) {
        $reason = SignatureFailure ($marshal::GetLastWin32Error())
        if (!$failure -or $failure.reason -eq 'signature-unavailable') { $failure = SignatureResult 'unknown' $reason }
        continue
      }
      $catalogPath = $marshal::PtrToStringUni([IntPtr]::Add($catalogInfo,4),260).Split([char]0)[0]
      if ((LocalPathState $catalogPath) -ne 'present') {
        if (!$failure -or $failure.reason -eq 'signature-unavailable') { $failure = SignatureResult 'unknown' 'signature-access' }
        continue
      }
      $pathPtr = $marshal::StringToHGlobalUni($catalogPath); $allocated.Add($pathPtr)
      $marshal::WriteIntPtr($subject,8,$pathPtr)
      $stream.Position = 0
      $attempt = VerifyLocalSignature $guid 2 $subject # WTD_CHOICE_CATALOG
      if ($attempt.signature -eq 'verified') { return $attempt }
      # 카탈로그 후보 하나의 실패로 실행 파일의 내장 서명이 손상됐다고 판단하지 않는다.
      if ($attempt.signature -eq 'invalid') { $attempt = SignatureResult 'unknown' 'signature-trust' }
      if (!$failure -or $failure.reason -eq 'signature-unavailable') { $failure = $attempt }
    }
    if ($failure) { return $failure }
    return (SignatureResult 'unknown' 'signature-budget')
  } finally {
    if ($catalog -ne [IntPtr]::Zero) { [void]$script:trustType::CryptCATAdminReleaseCatalogContext($admin,$catalog,0) }
    if ($admin -ne [IntPtr]::Zero) { [void]$script:trustType::CryptCATAdminReleaseContext($admin,0) }
    foreach ($ptr in $allocated) { $marshal::FreeHGlobal($ptr) }
  }
}

function PeCertificateTable([IO.Stream]$stream) {
  # WinTrust가 NOSIGNATURE를 돌려줘도 PE에 인증서 테이블이 남아 있으면 미서명으로 분류하지 않는다.
  $stream.Position = 0
  $reader = [IO.BinaryReader]::new($stream,[Text.Encoding]::UTF8,$true)
  try {
    if ($stream.Length -lt 64 -or $reader.ReadUInt16() -ne 0x5a4d) { return 'unknown' }
    $stream.Position = 60 # DOS header e_lfanew
    $pe = $reader.ReadUInt32()
    if ($pe -lt 64 -or $pe -gt $stream.Length - 24) { return 'unknown' }
    $stream.Position = $pe
    if ($reader.ReadUInt32() -ne 0x00004550) { return 'unknown' }
    $stream.Position = $pe + 20
    $optionalSize = $reader.ReadUInt16()
    $optional = $pe + 24
    if ($optionalSize -lt 2 -or $optional + $optionalSize -gt $stream.Length) { return 'unknown' }
    $stream.Position = $optional
    $directory = switch ($reader.ReadUInt16()) { 0x10b { 96 } 0x20b { 112 } default { 0 } }
    if (!$directory -or $optionalSize -lt $directory) { return 'unknown' }
    $stream.Position = $optional + $directory - 4
    $count = $reader.ReadUInt32() # OptionalHeader.NumberOfRvaAndSizes
    if ($count * 8 -gt $optionalSize - $directory) { return 'unknown' }
    if ($count -lt 5) { return 'absent' }
    $stream.Position = $optional + $directory + 4 * 8 # IMAGE_DIRECTORY_ENTRY_SECURITY
    $offset = $reader.ReadUInt32()
    $size = $reader.ReadUInt32()
    if ($offset -eq 0 -and $size -eq 0) { return 'absent' }
    if ($offset -eq 0 -or $size -lt 8 -or [long]$offset + $size -gt $stream.Length) { return 'unknown' }
    return 'present'
  } finally { $reader.Dispose() }
}

# VS_VERSIONINFO의 한 블록. 길이와 UTF-16 키의 끝을 부모 경계 안에서 검증한다.
function VersionBlock([byte[]]$data,$pos,$limit) {
  if ($pos+6 -gt $limit) { throw 'version' }
  $end=$pos+[BitConverter]::ToUInt16($data,$pos)
  $units=[BitConverter]::ToUInt16($data,$pos+2)
  $type=[BitConverter]::ToUInt16($data,$pos+4)
  if ($end -le $pos+6 -or $end -gt $limit -or $type -gt 1) { throw 'version' }
  $keyAt=$pos+6; $p=$keyAt
  while ($p+2 -le $end -and $p-$keyAt -lt 256 -and [BitConverter]::ToUInt16($data,$p)) { $p+=2 }
  if ($p+2 -gt $end -or [BitConverter]::ToUInt16($data,$p)) { throw 'version' }
  $key=[Text.Encoding]::Unicode.GetString($data,$keyAt,$p-$keyAt)
  $value=($p+5) -band -4
  $bytes=$units*(1+$type)
  if ($bytes -and $value+$bytes -gt $end) { throw 'version' }
  return @{key=$key;end=$end;value=$value;bytes=$bytes;type=$type;children=(($value+$bytes+3) -band -4)}
}

# 큰 아이콘이나 언어 자료를 통째로 읽지 않고 RT_VERSION의 디렉터리와 값만 읽는다.
function ImageResourceBytes($reader,[long]$base,[long]$size,[long]$offset,[int]$count) {
  if ($offset -lt 0 -or $count -lt 0 -or $offset+$count -gt $size -or
      $script:imageResourceBytes+$count -gt 8MB) { throw 'resource' }
  $script:imageResourceBytes+=$count
  $reader.BaseStream.Position=$base+$offset
  $data=$reader.ReadBytes($count)
  if ($data.Length -ne $count) { throw 'resource' }
  return ,$data
}

function EmbeddedImageIdentity([IO.Stream]$stream,[ref]$application) {
  # 검증한 파일 핸들에서 PE 종류와 RT_VERSION의 OriginalFilename 하나만 읽는다.
  $r=[IO.BinaryReader]::new($stream,[Text.Encoding]::UTF8,$true)
  try {
    $stream.Position=0
    if ($r.ReadUInt16() -ne 0x5a4d) { return $null }
    $stream.Position=60; $pe=[long]$r.ReadUInt32()
    if ($pe -lt 64 -or $pe+24 -gt $stream.Length) { return $null }
    $stream.Position=$pe
    if ($r.ReadUInt32() -ne 0x4550) { return $null }
    $stream.Position=$pe+6; $sections=$r.ReadUInt16()
    $stream.Position=$pe+20; $optionalSize=$r.ReadUInt16(); $flags=$r.ReadUInt16(); $optional=$pe+24
    $dir=switch ($r.ReadUInt16()) { 0x10b {96} 0x20b {112} default {0} }
    if (!($flags -band 2) -or !$dir -or $sections -lt 1 -or $sections -gt 96 -or $optionalSize -lt $dir -or
        $optional+$optionalSize+40*$sections -gt $stream.Length) { return $null }
    if ($flags -band 0x2000) { return @{library=$true} }
    if ($null -ne $application) {
      $stream.Position=$pe+4; $machine=$r.ReadUInt16()
      if (($dir -eq 96 -and $machine -ne 0x14c) -or ($dir -eq 112 -and $machine -notin 0x8664,0xaa64)) { return $null }
      $stream.Position=$optional+68
      if ($r.ReadUInt16() -notin 2,3) { return $null }
      $stream.Position=$optional+16; $entry=[long]$r.ReadUInt32()
      $found=$false
      for ($i=0;$i -lt $sections;$i++) {
        $section=$optional+$optionalSize+40*$i
        $stream.Position=$section+8
        $virtual=[long]$r.ReadUInt32(); $va=[long]$r.ReadUInt32(); $raw=[long]$r.ReadUInt32(); $offset=[long]$r.ReadUInt32()
        if ($raw -and ($offset -lt $optional+$optionalSize+40*$sections -or $offset+$raw -gt $stream.Length)) { return $null }
        $stream.Position=$section+36
        if (($r.ReadUInt32() -band 0x20000000) -and $entry -ge $va -and $entry-$va -lt [Math]::Min($raw,$virtual)) { $found=$true }
      }
      if (!$found) { return $null }
      $application.Value=$true
    }
    $stream.Position=$optional+$dir-4; $directories=$r.ReadUInt32()
    if ($directories -lt 3 -or [long]$directories*8 -gt $optionalSize-$dir) { return $null }
    $stream.Position=$optional+$dir+16; $rva=$r.ReadUInt32(); $size=$r.ReadUInt32()
    if (!$rva -or $size -lt 16) { return $null }
    $base=$null
    for ($i=0;$i -lt $sections;$i++) {
      $stream.Position=$optional+$optionalSize+40*$i+12
      $va=$r.ReadUInt32(); $rawSize=$r.ReadUInt32(); $offset=$r.ReadUInt32(); $delta=[long]$rva-$va
      if ($delta -ge 0 -and $delta+$size -le $rawSize) {
        if ($null -ne $base) { return $null }
        $base=[long]$offset+$delta
      }
    }
    if ($null -eq $base -or $base+$size -gt $stream.Length) { return $null }
    $node=0
    foreach ($id in 16,1,-1) {
      $header=ImageResourceBytes $r $base $size $node 16
      $named=[BitConverter]::ToUInt16($header,12); $ids=[BitConverter]::ToUInt16($header,14)
      if ($ids+$named -gt 256 -or ($id -ne 16 -and ($named -or $ids -ne 1))) { return $null }
      $entries=ImageResourceBytes $r $base $size ($node+16+8*$named) ($ids*8)
      $next=$null
      for ($n=0;$n -lt $ids;$n++) {
        $at=8*$n; $name=[BitConverter]::ToUInt32($entries,$at)
        if ($id -ge 0 -and $name -ne $id) { continue }
        if ($id -lt 0 -and $name -gt 65535) { return $null }
        $ptr=[BitConverter]::ToInt32($entries,$at+4)
        if ($null -ne $next -or ($ptr -lt 0) -ne ($id -ge 0)) { return $null }
        $next=$ptr -band 0x7fffffff
      }
      if ($null -eq $next) { return $null }
      $node=$next
    }
    $leaf=ImageResourceBytes $r $base $size $node 16
    $at=[long][BitConverter]::ToUInt32($leaf,0)-$rva; $len=[BitConverter]::ToUInt32($leaf,4)
    if (($at -band 3) -or $len -lt 6 -or $len -gt 65535) { return $null }
    $data=ImageResourceBytes $r $base $size $at $len
    $block=VersionBlock $data 0 $len
    if ($block.key -cne 'VS_VERSION_INFO' -or $block.type -ne 0 -or $block.bytes -ne 52 -or
        [BitConverter]::ToInt32($data,$block.value) -ne 0xFEEF04BD) { return $null }
    foreach ($pattern in '^StringFileInfo$','^[0-9A-Fa-f]{8}$','^OriginalFilename$') {
      $found=$null
      for ($pos=$block.children;$pos -lt $block.end;$pos=($child.end+3) -band -4) {
        $child=VersionBlock $data $pos $block.end
        if ($child.key -cnotmatch $pattern) { continue }
        if ($found -or $child.type -ne 1 -or ($pattern -ne '^OriginalFilename$' -and $child.bytes)) { return $null }
        $found=$child
      }
      if (!$found) { return $null }
      $block=$found
    }
    $value=[Text.Encoding]::Unicode.GetString($data,$block.value,$block.bytes)
    if ($value -notmatch '\A([a-z0-9][a-z0-9_ .+-]{0,240}\.(?:exe|com|scr))\x00\z') { return $null }
    return @{original=$Matches[1]}
  } catch { return $null } finally { $r.Dispose() }
}

function SignatureIdentity($sig,$stream,[string]$entry,[int]$machine) {
  if ($sig.signature -ne 'verified') { return $sig }
  $image=EmbeddedImageIdentity $stream
  $sig.isLibrary=$image.library -eq $true
  if ($entry -and $sig.isLibrary) { $sig.registeredExport=TestRegisteredExport $stream $entry $machine }
  $sig.identityUncertain=!$sig.isLibrary -and !$image.original
  if ($image.original) {
    $sig.isDllLauncher=$image.original -ieq 'rundll32.exe'
    $sig.isLauncher=$image.original -match $launcherPattern
    $sig.pythonHost=$sig.publisher -ieq 'Python Software Foundation' -and $image.original -in 'python.exe','pythonw.exe'
  }
  return $sig
}

function FileSignature([string]$p,[string]$entry,[int]$machine,[IO.FileStream]$openedStream) {
  $marshal = [Runtime.InteropServices.Marshal]
  $allocated = [Collections.Generic.List[IntPtr]]::new()
  $stream = $openedStream
  try {
    if (!$stream) { $stream = [IO.File]::Open($p,'Open','Read','Read') }
    if (!$script:trustType) { $script:trustType = LocalTrustType }
    $guid = TrustBuffer 16 $allocated
    $marshal::Copy(([Guid]'00aac56b-cd44-11d0-8cc2-00c04fc295ee').ToByteArray(),0,$guid,16)
    $name = $marshal::StringToHGlobalUni($p); $allocated.Add($name)
    $fileSize = 4 * [IntPtr]::Size # WINTRUST_FILE_INFO
    $file = TrustBuffer $fileSize $allocated
    $marshal::WriteInt32($file,0,$fileSize)
    $marshal::WriteIntPtr($file,[IntPtr]::Size,$name)
    $marshal::WriteIntPtr($file,(2*[IntPtr]::Size),$stream.SafeFileHandle.DangerousGetHandle())
    $embedded = VerifyLocalSignature $guid 1 $file
    if (!$embedded.checkCatalog -or $p -notmatch '\.(exe|dll|sys|com|scr)$') { return (SignatureIdentity $embedded $stream $entry $machine) }

    # 시작 항목 하나가 전체 원천의 결과를 막지 않도록 카탈로그 후보만 제한한다.
    if (!$script:catalogClock) { $script:catalogClock = [Diagnostics.Stopwatch]::new(); $script:catalogBytes = 0L }
    if ($stream.Length -gt 256MB) { return (SignatureResult 'unknown' 'signature-budget') }
    $script:catalogClock.Start()
    try {
      $failure = $null
      foreach ($algorithm in 'SHA256','SHA1') {
        if ($script:catalogClock.ElapsedMilliseconds -ge 3000 -or $script:catalogBytes + $stream.Length -gt 512MB) {
          if ($failure) { return $failure }
          return (SignatureResult 'unknown' 'signature-budget')
        }
        $script:catalogBytes += $stream.Length
        $result = CatalogSignature $stream $name $guid $algorithm
        if ($result.signature -in 'verified','invalid') { return (SignatureIdentity $result $stream $entry $machine) }
        if ($result.signature -ne 'absent' -and (!$failure -or $failure.reason -eq 'signature-unavailable')) { $failure = $result }
      }
      if ($failure) { return $failure }
      $table = PeCertificateTable $stream
      if ($table -eq 'present') { return (SignatureResult 'unknown' 'signature-trust') }
      if ($table -ne 'absent') { return (SignatureResult 'unknown' 'signature-format') }
      # 별도 등록된 카탈로그까지 없다고 단정할 수 없다. 기본 Windows 카탈로그 조회 범위를 보존한다.
      if ($embedded.reason -eq 'no-embedded-signature') { return (SignatureResult 'unknown' 'no-system-catalog-signature') }
      return $embedded
    } finally { $script:catalogClock.Stop() }
  } catch {
    return (SignatureResult 'unknown' (SignatureFailure ($_.Exception.GetBaseException().HResult)))
  } finally {
    foreach ($ptr in $allocated) { $marshal::FreeHGlobal($ptr) }
    if ($stream -and !$openedStream) { $stream.Dispose() }
  }
}
`;
const WINDOWS_READ = WINDOWS_SIGNATURES + String.raw`
function AddEntry($key,$name,$target,$enabled,$targetReason,$evidence,[string]$arguments,[switch]$heldArguments,[switch]$startupVbs) {
  $p = ([string]$target).Trim().Trim('"').Replace('/','\')
  $state='unknown'; $sig=@{signature='unknown';publisher=$null}
  $vbs=$null
  $systemPath=$false; $driverPath=$false; $windowsPath=$false
  # 인수 원문은 보고서에 넣지 않는다. 인수가 있는지와 다른 코드를 불러오는 옵션인지만 남긴다.
  $hasArguments=$heldArguments -or $arguments.Trim().Length -gt 0
  $untrustedArguments=$heldArguments -or $arguments -match '${CODE_FLAGS.source}'
  if ($p -match '^[A-Za-z]:\\' -and !$p.Contains('%') -and $p.Length -lt 32768) {
    $pathReason=$null
    $state=LocalPathState $p ([ref]$pathReason)
    if ($pathReason) { $targetReason=$pathReason }
    if ($state -ne 'present' -and $targetReason -in 'dll-environment-cache','dll-environment-unchecked') {
      $state='unknown'; $targetReason='system-variable'
    }
    if ($state -eq 'directory' -or ($state -eq 'missing' -and $targetReason -in 'system-variable','com-handler')) { $state='unknown' }
    if ($state -eq 'present' -and $targetReason -eq 'python-script') {
      $sig.reason='script-publisher-unverified'
    } elseif ($state -eq 'present') {
      $owner=$null
      if ($startupVbs) {
        $vbs=@{}
        $proof=ReadStartupVbs $p $vbs ([ref]$owner)
        if ($proof) { $vbs.scriptExecutable=$proof }
      }
      # 고정 VBS의 서명은 구문을 읽은 핸들에서 얻었다. 경로 캐시와 섞지 않는다.
      if ($owner) { $sig=$owner } else {
        if (!$cache.ContainsKey($p)) { $cache[$p]=FileSignature $p }
        $sig=$cache[$p]
      }
      $systemPath=$p.StartsWith(($env:SystemRoot+'\System32\'),[StringComparison]::OrdinalIgnoreCase)
      $windowsPath=$p.StartsWith(($env:SystemRoot+'\'),[StringComparison]::OrdinalIgnoreCase)
      $driverPath=($systemPath -and $p -match '\\DriverStore\\FileRepository\\') -or
        ($env:ProgramFiles -and $p.StartsWith(($env:ProgramFiles+'\'),[StringComparison]::OrdinalIgnoreCase) -and
          $p.Substring($env:ProgramFiles.Length) -match '^\\(?:Realtek|NVIDIA Corporation|Intel)\\')
    }
  } else {
    if ($p.StartsWith('\\')) { $targetReason='nonlocal-path' }
    $p=$null
  }
  $row=@{key=[string]$key;name=[string]$name;target=$p;enabled=$enabled;pathState=$state;
    targetReason=$targetReason;signatureReason=$sig.reason;signature=$sig.signature;publisher=$sig.publisher;isLauncher=[bool]$sig.isLauncher;isLibrary=[bool]$sig.isLibrary;identityUncertain=[bool]$sig.identityUncertain;systemPath=$systemPath;driverPath=$driverPath;windowsPath=$windowsPath;
    hasArguments=$hasArguments;untrustedArguments=$untrustedArguments;evidence=$evidence}
  if ($vbs.Count) { $row+=$vbs }
  $items.Add($row)
}
# 실행 파일 뒤의 인수도 함께 돌려준다. 인수는 판정에만 쓰고 보고서에는 넣지 않는다.
function RunTarget([string]$command) {
  if ($command -match '^\s*"([^"]+)"(?:\s([\s\S]*))?$') { return @{path=$Matches[1];arguments=[string]$Matches[2]} }
  if ($command -match '^\s*([^\s"]+?\.(?:exe|com|cmd|bat|vbs|ps1))(?:\s([\s\S]*))?$') { return @{path=$Matches[1];arguments=[string]$Matches[2]} }
  return $null
}
# 작업 관리자의 시작 앱 켜기·끄기. 첫 바이트의 마지막 비트가 0이면 켜짐, 1이면 꺼짐이다. 값이 없으면 기존처럼 모른다고 둔다.
function StartupApprovedState($data) {
  if ($data -is [byte[]] -and $data.Length -gt 0) { return ($data[0] -band 1) -eq 0 }
  return $null
}
function StartupApproval([string]$hive,[string]$list,[string]$name) {
  $base=$key=$null
  try {
    $view=if ([Environment]::Is64BitOperatingSystem) { 'Registry64' } else { 'Registry32' }
    $base=[Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,$view)
    $key=$base.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\'+$list,$false)
    if (!$key -or !$name -or $key.GetValueNames() -notcontains $name -or $key.GetValueKind($name) -ne 'Binary') { return $null }
    return (StartupApprovedState $key.GetValue($name,$null))
  } catch { return $null } finally { if ($key) { $key.Dispose() }; if ($base) { $base.Dispose() } }
}
`;

function registryScript(machine) {
  const hive = machine ? 'LocalMachine' : 'CurrentUser';
  const views = machine ? "if ([Environment]::Is64BitOperatingSystem) { 'Registry64','Registry32' } else { 'Registry32' }" : "'Default'";
  return String.raw`
$views = PLACEHOLDER_VIEWS
foreach ($view in $views) {
  $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey('PLACEHOLDER_HIVE',$view)
  # 64비트 Windows의 32비트 등록은 작업 관리자가 Run32에 켜짐 여부를 따로 적는다.
  $approved = if ($view -eq 'Registry32' -and [Environment]::Is64BitOperatingSystem) { 'Run32' } else { 'Run' }
  try {
    $run = $base.OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\Run',$false)
    if ($run) {
      try {
        foreach ($n in $run.GetValueNames()) {
          if ($items.Count -ge $entryLimit) { $partial=$true; break }
          if (!$n) { continue }
          $value = $run.GetValue($n,$null,'DoNotExpandEnvironmentNames')
          # HKLM Run도 현재 사용자가 로그인하는 경우의 경로만 본다.
          # 확장 후 공백이 생긴 명령줄은 따옴표가 있는 경우에만 실행 파일을 식별한다.
          $target = if ($value -is [string]) { RunTarget ([Environment]::ExpandEnvironmentVariables($value)) }
          AddEntry ($view+':'+$n) $n $target.path (StartupApproval 'PLACEHOLDER_HIVE' $approved $n) -arguments $target.arguments
        }
      } finally { $run.Dispose() }
    }
  } finally { $base.Dispose() }
}`.replace('PLACEHOLDER_VIEWS', views).replaceAll('PLACEHOLDER_HIVE', hive);
}

// lnk는 파일의 바이트만 읽는다. Shell의 바로가기 해석은 이동한 파일이나 네트워크를 검색하거나 다른 구성 요소를 불러올 수 있다.
// 대상 목록(IDList)과 LinkInfo가 같은 로컬 파일을 가리킬 때만 그 경로를 쓴다. 실제 대상이나 동작을 바꾸는 표시가 있으면 보류한다.
const SHORTCUT = String.raw`
# 파일 항목 끝의 확장 블록(0xBEEF0004)에 담긴 긴 이름. 판마다 이름 위치가 정해져 있고 블록 안에도 같은 위치가 적혀 있다.
function ShortcutLongName([byte[]]$b,[int]$p,[int]$size) {
  $ext=$p+[BitConverter]::ToUInt16($b,$p+$size-2)
  if ($ext -lt $p+4 -or $ext+20 -gt $p+$size) { return $null }
  $len=[BitConverter]::ToUInt16($b,$ext)
  $at=switch ([BitConverter]::ToUInt16($b,$ext+2)) { 3 {20} 7 {38} 8 {42} 9 {46} default {0} }
  if (!$at -or $ext+$len -gt $p+$size -or [BitConverter]::ToInt32($b,$ext+4) -ne 0xBEEF0004 -or
      [BitConverter]::ToUInt16($b,$ext+16) -ne $at) { return $null }
  $a=$ext+$at; $z=$a; $limit=$ext+$len-2
  while ($z+2 -le $limit -and ($b[$z] -or $b[$z+1])) { $z+=2 }
  if ($z -eq $a -or $z+2 -gt $limit) { return $null }
  return [Text.Encoding]::Unicode.GetString($b,$a,$z-$a)
}

# 이 PC의 드라이브나 내 사용자 폴더에서 시작하는 파일 항목만 경로로 읽는다. 다른 이름 공간은 Shell 구성 요소가 해석한다.
function ShortcutIdList([byte[]]$b,[int]$start,[int]$end) {
  $items=[Collections.Generic.List[int]]::new()
  $at=$start
  while ($at+2 -le $end) {
    $size=[BitConverter]::ToUInt16($b,$at)
    if (!$size) { break }
    if ($size -lt 4 -or $at+$size -gt $end -or $items.Count -ge 64) { return $null }
    $items.Add($at); $at+=$size
  }
  if ($at+2 -ne $end -or $items.Count -lt 2) { return $null }
  $r=$items[0]
  if ($b[$r+2] -ne 0x1f -or $items[1]-$r -lt 20) { return $null }
  $root=[Guid]::new([byte[]]$b[($r+4)..($r+19)])
  $first=1
  if ($root -eq [Guid]'20d04fe0-3aea-1069-a2d8-08002b30309d') {
    $d=$items[1]
    if (($b[$d+2] -band 0xf0) -ne 0x20 -or $items.Count -lt 3 -or $items[2]-$d -lt 6) { return $null }
    $path=[Text.Encoding]::ASCII.GetString($b,$d+3,3); $first=2
  } elseif ($root -eq [Guid]'59031a47-3f72-44a7-89c5-5595fe6b30ee') {
    $path=[Environment]::GetFolderPath('UserProfile')
  } else { return $null }
  if ($path -notmatch '^[A-Za-z]:\\') { return $null }
  $prefix=@{}
  for ($k=$first; $k -lt $items.Count; $k++) {
    $p=$items[$k]
    $size=$(if ($k+1 -lt $items.Count) { $items[$k+1] } else { $at })-$p
    $prefix[$p-$start]=$path
    $type=$b[$p+2]
    if ($type -eq 0x74) {
      # 사용자 폴더의 위임 항목은 파일 시스템 표지와 정해진 두 CLSID가 있어야 한다.
      $sub=$p+6+[BitConverter]::ToUInt16($b,$p+4)
      if ($size -lt 44 -or [Text.Encoding]::ASCII.GetString($b,$p+6,4) -cne 'CFSF' -or $sub+32 -gt $p+$size -or
          [Guid]::new([byte[]]$b[$sub..($sub+15)]) -ne [Guid]'5e591a74-df96-48d3-8d67-1733bcee28ba' -or
          [Guid]::new([byte[]]$b[($sub+16)..($sub+31)]) -ne [Guid]'dffacdc5-679f-4156-8947-c5c76bc0b67f') { return $null }
      $type=$b[$p+12]
    }
    $last=$k -eq $items.Count-1
    if (($type -band 0x70) -ne 0x30 -or ($last -and !($type -band 2)) -or (!$last -and !($type -band 1))) { return $null }
    $name=ShortcutLongName $b $p $size
    if (!$name -or $name -match '[\\/:*?"<>|\x00-\x1f]|^\.\.?$|[. ]$') { return $null }
    $path=if ($path.EndsWith('\')) { $path+$name } else { $path+'\'+$name }
  }
  $prefix[$at-$start]=$path
  return @{path=$path;prefix=$prefix}
}

function ShortcutKnownFolder([byte[]]$id) {
  if (!$script:knownFolders) {
    $asm=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('SolioShortcut'),'Run')
    $type=$asm.DefineDynamicModule('Shortcut').DefineType('ShortcutFolder','Public, Abstract, Sealed')
    $method=$type.DefinePInvokeMethod('SHGetKnownFolderPath','shell32.dll','SHGetKnownFolderPath','Public, Static, PinvokeImpl','Standard',
      [int],[Type[]]@([IntPtr],[uint32],[IntPtr],[IntPtr]),'Winapi','Unicode')
    $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
    $script:knownFolders=$type.CreateType()
  }
  $m=[Runtime.InteropServices.Marshal]
  $guid=$m::AllocHGlobal(16); $out=$m::AllocHGlobal([IntPtr]::Size)
  try {
    $m::Copy($id,0,$guid,16); $m::WriteIntPtr($out,[IntPtr]::Zero)
    # KF_FLAG_DONT_VERIFY: 폴더를 만들거나 확인하러 가지 않고 등록된 위치만 읽는다.
    $hr=$script:knownFolders::SHGetKnownFolderPath($guid,0x4000,[IntPtr]::Zero,$out)
    $text=$m::ReadIntPtr($out)
    try { if ($hr -eq 0 -and $text -ne [IntPtr]::Zero) { return $m::PtrToStringUni($text) } }
    finally { if ($text -ne [IntPtr]::Zero) { $m::FreeCoTaskMem($text) } }
    return $null
  } finally { $m::FreeHGlobal($guid); $m::FreeHGlobal($out) }
}

# 특수 폴더 블록이 가리키는 대상 목록 앞부분은 Shell이 지금의 폴더 위치로 바꿔 끼운다. 바꿔도 같은 경로일 때만 받는다.
function ShortcutFolderMatches([byte[]]$b,[int]$j,[int]$sig,$list) {
  if ($sig -eq 0xA0000005) {
    $csidl=[BitConverter]::ToInt32($b,$j+8); $offset=[BitConverter]::ToInt32($b,$j+12)
    if ($csidl -eq -1) { return $true }
    try { $folder=[Environment]::GetFolderPath([Environment+SpecialFolder]$csidl,'DoNotVerify') } catch { return $false }
  } else {
    $offset=[BitConverter]::ToInt32($b,$j+24)
    $id=[byte[]]$b[($j+8)..($j+23)]
    $known=[Guid]::new($id).ToString()
    # 사용자 파일(UsersFiles)은 경로 없는 가상 폴더이고 내 사용자 폴더를 그대로 보여 준다.
    # 그 밖에는 Windows 기본 폴더만 묻는다. 앱이 등록한 폴더 정의는 다른 구성 요소를 거칠 수 있어 보류한다.
    if ($known -eq 'f3ce0f7c-4901-4acc-8648-d5d44b04ef8f') { $folder=[Environment]::GetFolderPath('UserProfile') }
    elseif ($known -in '905e63b6-c1bf-494e-b29c-65b732d3d21a','7c5a40ef-a0fb-4bfc-874a-c0f2e0b9fa8e','6d809377-6af0-444b-8957-a3773f02200e',
        'f7f1ed05-9f6d-47a2-aaae-29d317c6f066','de974d24-d9c6-4d3e-bf91-f4455120b917','1ac14e77-02e7-4e5d-b744-2eb1ae5198b7',
        'd65231b0-b2f1-4857-a4ce-a8e7c6ea7d27','f38bf404-1d43-42f2-9305-67de0b28fc23','f1b32785-6fba-4fcf-9d55-7b8e7f157091',
        '3eb685db-65f9-4cf6-a03a-e3ef65729f3d','62ab5d82-fdc1-4dc3-a9dd-070d1d495d97','5e6c858f-0e22-4760-9afe-ea3317b67173',
        '5cd7aee2-2219-4a67-b85d-6c9ce15660cb','b4bfcc3a-db2c-424c-b029-7fe99a87c641','fdd39ad0-238f-46af-adb4-6c85480369c7',
        '374de290-123f-4565-9164-39c4925e467b','b97d20bb-f46a-4c97-ba10-5e3608430854','82a5ea35-d9cd-47c5-9629-e15d2f714e6e',
        'a77f5d77-2e2b-44c3-a6a2-aba601054a51','0139d44e-6afe-49f2-8690-3dafcae6ffb8') { $folder=ShortcutKnownFolder $id }
    else { return $false }
  }
  if (!$folder -or !$list.prefix.ContainsKey($offset)) { return $false }
  return [string]::Equals($folder.TrimEnd('\'),$list.prefix[$offset].TrimEnd('\'),[StringComparison]::OrdinalIgnoreCase)
}

function ShortcutTarget([string]$file) {
  $s=$null; $reader=$null
  try {
    $s=[IO.File]::Open($file,'Open','Read','ReadWrite')
    if ($s.Length -lt 80 -or $s.Length -gt 1048576) { return $null }
    $reader=[IO.BinaryReader]::new($s)
    $b=$reader.ReadBytes([int]$s.Length)
    if ($b.Length -ne $s.Length -or [BitConverter]::ToUInt32($b,0) -ne 76 -or [Guid]::new([byte[]]$b[4..19]) -ne [Guid]'00021401-0000-0000-c000-000000000046') { return $null }
    $flags=[BitConverter]::ToUInt32($b,20)
    if (!($flags -band 2)) { return $null }
    # LinkInfo 무시(0x100), 환경 변수 경로(0x200), 설치 관리자 경로(0x1000), 환경 경로 우선(0x2000000)은 실제 대상을 바꾼다.
    if ($flags -band 0x2001300) { return @{reason='indirect-target'} }
    $i=76; $list=$null
    if ($flags -band 1) {
      $i=78+[BitConverter]::ToUInt16($b,76)
      if ($i -gt $b.Length) { return $null }
      $list=ShortcutIdList $b 78 $i
      if (!$list) { return @{reason='indirect-target'} }
    }
    $end=$i+[BitConverter]::ToUInt32($b,$i)
    $head=[BitConverter]::ToUInt32($b,$i+4)
    if ($end -gt $b.Length -or $head -lt 28 -or $i+$head -gt $end -or !([BitConverter]::ToUInt32($b,$i+8) -band 1)) { return $null }
    # 로컬 경로의 공통 끝부분은 별도 필드다. 두 문자열 모두 범위 안에서 끝나야 한다.
    $unicode=$head -ge 36 -and [BitConverter]::ToUInt32($b,$i+28) -ne 0 -and [BitConverter]::ToUInt32($b,$i+32) -ne 0
    if ($unicode) { $indices=28,32; $encoding=[Text.Encoding]::Unicode; $step=2 }
    else { $indices=16,24; $encoding=[Text.Encoding]::Default; $step=1 }
    $parts=@(foreach ($index in $indices) {
      $offset=[BitConverter]::ToUInt32($b,$i+$index)
      if ($offset -lt $head -or $i+$offset -ge $end) { return $null }
      $a=$i+$offset; $z=$a
      while ($z+$step -le $end -and ($b[$z] -ne 0 -or ($step -eq 2 -and $b[$z+1] -ne 0))) { $z+=$step }
      if ($z+$step -gt $end) { return $null }
      $encoding.GetString($b,$a,$z-$a)
    })
    if ($parts.Count -ne 2 -or !$parts[0]) { return $null }
    $target=if (!$parts[1]) { $parts[0] } else { [IO.Path]::Combine($parts[0],$parts[1].TrimStart('\')) }
    # Shell은 대상 목록을 먼저 쓰고 그 파일이 없을 때 LinkInfo를 쓴다. 두 경로가 다르면 어느 쪽도 실행 대상으로 믿지 않는다.
    if ($list -and ![string]::Equals($list.path,$target,[StringComparison]::OrdinalIgnoreCase)) { return @{reason='indirect-target'} }
    # 문자열 영역을 건너뛰고 추가 블록에서 대체 대상 목록, 환경 변수 경로, 설치 관리자 경로, 특수 폴더 변환을 확인한다.
    $j=$end
    foreach ($bit in 4,8,0x10,0x20,0x40) {
      if ($flags -band $bit) {
        if ($j+2 -gt $b.Length) { return $null }
        $j+=2+[BitConverter]::ToUInt16($b,$j)*$(if ($flags -band 0x80) { 2 } else { 1 })
      }
    }
    while ($true) {
      if ($j+4 -gt $b.Length) { return $null }
      $size=[BitConverter]::ToUInt32($b,$j)
      if ($size -lt 4) { break }
      if ($size -lt 8 -or $j+$size -gt $b.Length) { return $null }
      $sig=[BitConverter]::ToInt32($b,$j+4)
      if ($sig -in 0xA0000001,0xA0000006,0xA000000C) { return @{reason='indirect-target'} }
      if ($sig -in 0xA0000005,0xA000000B) {
        $expected=if ($sig -eq 0xA0000005) { 16 } else { 28 }
        if ($size -ne $expected -or !$list -or !(ShortcutFolderMatches $b $j $sig $list)) { return @{reason='indirect-target'} }
      }
      $j+=$size
    }
    # 인수(0x20)가 있으면 대상은 확인하되 실행 동작은 보류한다.
    return @{path=$target;arguments=[bool]($flags -band 0x20)}
  } catch { return $null } finally { if ($reader) { $reader.Dispose() } elseif ($s) { $s.Dispose() } }
}
`;

// 시작 폴더의 VBS에서 인수 없는 고정 .exe 하나를 여는 형태만 읽는다.
const VBS_STARTUP = String.raw`
function LiteralVbsExecutable([byte[]]$bytes) {
  if (!$bytes -or $bytes.Length -gt 64KB) { return $null }
  $wide=$false
  if ($bytes.Length -ge 2 -and $bytes[0] -eq 255 -and $bytes[1] -eq 254) {
    $wide=$true
    try { $text=[Text.UnicodeEncoding]::new($false,$true,$true).GetString($bytes,2,$bytes.Length-2) } catch { return $null }
  } else {
    foreach ($b in $bytes) { if ($b -gt 127) { return $null } }
    $text=[Text.Encoding]::ASCII.GetString($bytes)
  }
  if ($text -match '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ufeff]') { return $null }
  # WSH 서명 블록은 파일 끝에 붙는다. 본문 해석에서만 제외하고 원본 해시와 WinVerifyTrust에는 전체 파일을 넘긴다.
  $nl='(?:\r\n|\n|\r)'
  $trailer=[regex]::Match($text,$nl+"'' SIG '' Begin signature block"+$nl+"(?:'' SIG '' (?<b>[A-Za-z0-9+/]{1,128}={0,2})"+$nl+")+'' SIG '' End signature block(?:"+$nl+")?\z")
  if ($trailer.Success) {
    try { $null=[Convert]::FromBase64String(($trailer.Groups['b'].Captures.Value -join '')) } catch { return $null }
    $text=$text.Substring(0,$trailer.Index)
  }
  if ($text.Length -gt 8192 -or ($wide -and $text.Length -gt 4095)) { return $null }
  $line=$null
  foreach ($part in ($text -split '\r\n|\n|\r')) {
    $part=$part.Trim([char[]]" 	")
    if (!$part -or $part -match "^'[ \t]+[\p{L}\p{Nd}][\p{L}\p{Nd} .,()-]*$") { continue }
    if ($line) { return $null }
    $line=$part
  }
  # VBScript 문자열 안의 이중 따옴표는 실행 경로 자체를 감싼다. 인수나 식이 붙으면 해석하지 않는다.
  $literal='(?:"""(?<quoted>[^"]+)"""|"(?<plain>[^"\s]+)")'
  if ($line -notmatch ('\ACreateObject[ \t]*\([ \t]*"WScript\.Shell"[ \t]*\)[ \t]*\.[ \t]*Run[ \t]+'+$literal+'(?:[ \t]*,[ \t]*(?:[0-9]|10)(?:[ \t]*,[ \t]*(?:True|False))?)?\z')) { return $null }
  $p=$Matches.quoted+$Matches.plain
  if ($p -notmatch '\A[A-Za-z]:\\(?:[^\\]+\\)*[^\\]+\.exe\z' -or $p.Substring(2) -match '[:%/"*?<>|~\x00-\x1f]|[. ](\\|$)|\\(?:CON|CONIN\$|CONOUT\$|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|\\|$)') { return $null }
  if ([Environment]::Is64BitOperatingSystem -and $p -match '\\(?:System32|Sysnative)\\') { return $null }
  return $p
}
function ReadStartupVbs([string]$file,$row,[ref]$ownerSignature) {
  $scriptFile=$null; $image=$null
  try {
    if (!$script:vbsNative) { $script:vbsNative=ReferenceNativeType }
    $native=$script:vbsNative
    $scriptFile=ReferenceFile $file
    if (!$scriptFile -or $scriptFile.Length -gt 64KB) { return $null }
    $reader=[IO.BinaryReader]::new($scriptFile,[Text.Encoding]::UTF8,$true)
    try { $bytes=$reader.ReadBytes([int]$scriptFile.Length) } finally { $reader.Dispose() }
    $exe=LiteralVbsExecutable $bytes
    if (!$exe) { return $null }
    $row.scriptExecutablePath=$exe
    # 같은 스크립트에서 읽은 코드와 서명만 결합한다. 해시는 원본 재확인에만 쓰고 보고서에는 넣지 않는다.
    $sha=[Security.Cryptography.SHA256]::Create()
    try { $row.scriptDigest=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
    $scriptFile.Position=0
    $ownerSignature.Value=FileSignature $file $null 0 $scriptFile
    $missing=$false
    $image=ReferenceFile $exe ([ref]$missing)
    if (!$image) {
      # NT 경로의 대소문자와 Windows 기본 경로 해석에서도 모두 없는 경우만 잔여 항목이다.
      if ($missing -and (LocalPathState $exe) -eq 'missing') { return 'missing' }
      return 'unavailable'
    }
    if ($image.Length -gt 16MB -or $script:vbsSignatureBytes+$image.Length -gt 64MB) { return 'present' }
    $script:vbsSignatureBytes+=$image.Length
    $sig=FileSignature $exe $null 0 $image
    if ($sig.signature -eq 'invalid') { return 'invalid-signature' }
    $leaf=[IO.Path]::GetFileName($exe)
    if ($sig.signature -eq 'verified' -and ([string]$sig.publisher).Trim() -and
        $sig.isLibrary -eq $false -and $sig.isLauncher -eq $false -and $sig.identityUncertain -eq $false -and
        $leaf -notmatch '${LAUNCHER.source}') { return 'verified-signature' }
    return 'present'
  } catch { if ($row.scriptExecutablePath) { return 'unavailable' }; return $null } finally {
    if ($image) { $image.Dispose() }
    if ($scriptFile) { $scriptFile.Dispose() }
  }
}
`;

function folderScript(common) {
  return String.raw`
$folder=[Environment]::GetFolderPath('FOLDER_NAME','DoNotVerify')
$state=LocalPathState $folder
if ($state -eq 'directory') {
  foreach ($file in [IO.Directory]::EnumerateFiles($folder)) {
    if ($items.Count -ge $entryLimit) { $partial=$true; break }
    $n=[IO.Path]::GetFileName($file)
    if ($n -ieq 'desktop.ini') { continue }
    $ext=[IO.Path]::GetExtension($file)
    $target=$null; $why=$null; $held=$false
    if ($ext -ieq '.lnk') {
      if ((LocalPathState $file) -eq 'present') {
        $shortcut=ShortcutTarget $file
        $target=$shortcut.path; $why=$shortcut.reason; $held=[bool]$shortcut.arguments
      }
    } elseif ($ext -in '.exe','.com','.bat','.cmd','.vbs','.ps1') { $target=$file }
    AddEntry $n $n $target (StartupApproval 'FOLDER_HIVE' 'StartupFolder' $n) $why -heldArguments:$held -startupVbs:($ext -ieq '.vbs')
  }
} elseif ($state -ne 'missing') { $partial=$true }
`.replace('FOLDER_NAME', common ? 'CommonStartup' : 'Startup').replace('FOLDER_HIVE', common ? 'LocalMachine' : 'CurrentUser');
}

const LOGON_TASKS = String.raw`
function TaskFilePath([string]$rawPath,[string]$windowsFolder) {
  $p=$rawPath.Trim().Replace('/','\')
  if ($p -match '^"([^"]+)"$') { $p=$Matches[1] }
  if ($p -match '^%(SystemRoot|windir)%\\(.+)$') {
    $tail=$Matches[2]
    if (!$windowsFolder) { return $null }
    $p=$windowsFolder.TrimEnd('\')+'\'+$tail
  }
  if ($p -notmatch '^[A-Za-z]:\\' -or $p.Length -ge 32768) { return $null }
  if ($p.Substring(2) -match '[%:*?"<>|\x00-\x1f]|\\\\|[. ](\\|$)|(^|\\)(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|\\|$)') { return $null }
  return $p
}

# 기본값이 직접 DLL 하나인 등록만 읽는다. 사용자별 덮어쓰기, TreatAs·AppID,
# 관리 코드/설치 프로그램의 간접 등록 등은 실제 DLL을 이름만 보고 결정하지 않는다.
function ReadRegisteredTaskDll($sid,$currentSid,$classKey,$view) {
  $handles=[Collections.Generic.List[IDisposable]]::new()
  try {
    if ($sid -eq $currentSid) {
      $user=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser',$view); $handles.Add($user)
      $userClasses=$user.OpenSubKey('Software\Classes')
      # 현재 계정의 HKCU는 열린 프로필이다. Classes 자체가 없으면 사용자 등록도 없다.
    } else {
      $users=[Microsoft.Win32.RegistryKey]::OpenBaseKey('Users',$view); $handles.Add($users)
      $userClasses=$users.OpenSubKey($sid+'\Software\Classes')
      if (!$userClasses) { return $null } # 서비스 계정의 클래스 저장소가 보일 때만
    }
    if ($userClasses) {
      $handles.Add($userClasses)
      $override=$userClasses.OpenSubKey('CLSID\'+$classKey)
      if ($override) { $handles.Add($override); return $null }
    }
    $machine=[Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine',$view); $handles.Add($machine)
    $class=$machine.OpenSubKey('SOFTWARE\Classes\CLSID\'+$classKey)
    if (!$class) { return @{absent=$true} }
    $handles.Add($class)
    $names=$class.GetValueNames()
    if (@($names | Where-Object { $_ -notin '','AppID' }).Count) { return $null }
    $delegated='AppID' -in $names
    $ordinary='InprocServer32','ProgID','VersionIndependentProgID','TypeLib','Version','Implemented Categories'
    if (@($class.GetSubKeyNames() | Where-Object { $_ -notin $ordinary }).Count) { return $null }
    $server=$class.OpenSubKey('InprocServer32')
    if (!$server) {
      if ($delegated) { return @{delegated=$true} }
      return $null
    }
    $handles.Add($server)
    if ($server.SubKeyCount -or @($server.GetValueNames() | Where-Object { $_ -notin '','ThreadingModel' }).Count) { return $null }
    $kind=$server.GetValueKind('')
    if ($kind -notin 'String','ExpandString') { return $null }
    return @{value=$server.GetValue('',$null,'DoNotExpandEnvironmentNames');expandable=$kind -eq 'ExpandString';delegated=$delegated}
  } finally { foreach ($handle in $handles) { $handle.Dispose() } }
}

function TaskSid([string]$userId,$currentSid) {
  switch ($userId) {
    { $_ -in 'S-1-5-18','NT AUTHORITY\SYSTEM','SYSTEM' } { 'S-1-5-18'; break }
    { $_ -in 'S-1-5-19','NT AUTHORITY\LOCAL SERVICE' } { 'S-1-5-19'; break }
    { $_ -in 'S-1-5-20','NT AUTHORITY\NETWORK SERVICE' } { 'S-1-5-20'; break }
    default { if ($userId -and $userId -eq $currentSid) { $currentSid } }
  }
}

function EnvKeyMatches($key,$win) {
  foreach ($name in 'SystemRoot','windir') {
    $v=$key.GetValue($name,[DBNull]::Value,'DoNotExpandEnvironmentNames')
    if ($v -is [DBNull]) { continue }
    if ($v -isnot [string]) { return $false }
    if ($name -eq 'windir' -and $v -ieq '%SystemRoot%') { continue }
    if ($v.TrimEnd('\') -ine $win) { return $false }
  }
  return $true
}

# 현재 등록된 환경만 확인한다. 서비스는 이미 로드된 자기 프로필만 읽고 열리지 않으면 멈춘다.
function RegisteredTaskEnvironment($sid,$currentSid,[string]$win) {
  if (!$sid -or !$win) { return $false }
  # SID와 Windows 폴더는 한 수집 안에서 고정이다. 같은 계정의 레지스트리를 작업마다 다시 열지 않는다.
  if (!$script:taskEnvironments) { $script:taskEnvironments=@{} }
  if (!$script:taskEnvironments.ContainsKey($sid)) { $script:taskEnvironments[$sid]=ReadTaskEnvironment $sid $currentSid $win }
  return $script:taskEnvironments[$sid]
}

function ReadTaskEnvironment($sid,$currentSid,$win) {
  $open=[Collections.Generic.List[IDisposable]]::new()
  try {
    $win=$win.TrimEnd('\')
    if ($sid -eq $currentSid) {
      $user=[Microsoft.Win32.Registry]::CurrentUser
      if ($env:windir -ine $win -or $env:SystemRoot -ine $win) { return $false }
    } elseif ($sid -in 'S-1-5-18','S-1-5-19','S-1-5-20') {
      $user=[Microsoft.Win32.Registry]::Users.OpenSubKey($sid)
      if (!$user) { return $false }
      $open.Add($user)
    } else { return $false }
    $machine=[Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\CurrentControlSet\Control\Session Manager\Environment')
    if (!$machine) { return $false }
    $open.Add($machine)
    if (!(EnvKeyMatches $machine $win)) { return $false }
    foreach ($name in 'Environment','Volatile Environment') {
      $key=$user.OpenSubKey($name)
      if (!$key) { continue }
      $open.Add($key)
      if (!(EnvKeyMatches $key $win)) { return $false }
      if ($name -eq 'Volatile Environment') {
        if ($key.SubKeyCount -gt 32) { return $false }
        foreach ($session in $key.GetSubKeyNames()) {
          $child=$key.OpenSubKey($session)
          if (!$child) { return $false }
          $open.Add($child)
          if ($child.SubKeyCount -or !(EnvKeyMatches $child $win)) { return $false }
        }
      }
    }
    return $true
  } catch { return $false } finally { foreach ($h in $open) { $h.Dispose() } }
}

function CheckedViewFiles($files) {
  $verified=@()
  $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach ($file in $files) {
    if (!$seen.Add($file) -or (LocalPathState $file) -ne 'present') { continue }
    if (!$cache.ContainsKey($file)) { $cache[$file]=FileSignature $file }
    if ($cache[$file].signature -eq 'verified' -and $cache[$file].isLibrary -eq $true) { $verified+=@($cache[$file]) }
  }
  if (!$verified.Count) { return $null }
  $same=$null
  if ($verified.Count -eq 2 -and $verified[0].certificate -and
      $verified[0].certificate -ceq $verified[1].certificate) { $same=$true }
  return @{registeredViews=$files.Count;verifiedViews=$verified.Count;samePublisher=$same}
}

function TaskComDll($classId,[string]$userId,$windowsFolder,$currentSid,$why=@{}) {
  $guid=[Guid]::Empty
  if (![Guid]::TryParse([string]$classId,[ref]$guid) -or $guid -eq [Guid]::Empty) { return $null }
  $sid=TaskSid $userId $currentSid
  if (!$sid -or !$windowsFolder) { $why.reason='com-context'; return $null }
  try {
    # ARM의 x86/ARM 호스트별 등록까지 이 두 view만으로 구별할 수 없다.
    if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -notin 'X86','X64') { $why.reason='com-view'; return $null }
    $views=if ([Environment]::Is64BitOperatingSystem) { 'Registry64','Registry32' } else { 'Registry32' }
    $selected=$null; $unreadView=$false; $absentViews=0; $split=$false; $variable=$false; $delegated=$false; $files=@()
    foreach ($view in $views) {
      try { $registration=ReadRegisteredTaskDll $sid $currentSid $guid.ToString('B') $view } catch { $registration=$null }
      if ($registration.absent) { $absentViews++ }
      if ($registration.delegated) { $delegated=$true }
      $raw=$registration.value
      if (!$raw) { $unreadView=$true; continue }
      $usesVariable=$raw.Contains('%')
      if ($usesVariable) {
        $variable=$true; $why.reason='com-context'
        if (!$registration.expandable -or $raw.Trim('"') -notmatch '^%(windir|systemroot)%\\[^%"]+$' -or
            !(RegisteredTaskEnvironment $sid $currentSid $windowsFolder)) { $unreadView=$true; continue }
      }
      $dll=TaskFilePath $raw $windowsFolder
      if (!$dll -or [IO.Path]::GetExtension($dll) -ine '.dll' -or
          (!$usesVariable -and $raw -cne $dll -and $raw -cne ('"'+$dll+'"'))) { $unreadView=$true; continue }
      # 시스템 전체나 스크립트의 호스트 서명을 개별 COM 작업의 서명으로 돌리지 않는다.
      $leaf=[IO.Path]::GetFileName($dll)
      if ($leaf -match '^(mscoree|scrobj|combase|ole32|mshtml|jscript|vbscript|(.+\.)?comhost)\.dll$') { $unreadView=$true; continue }
      $physical=$dll
      if ([Environment]::Is64BitOperatingSystem -and $dll -match '\\(system32|sysnative)\\|~\d') {
        $split=$true; $physical=$null
        # x64의 Windows\System32 바로 아래 파일만 리디렉션 위치가 명확하다.
        if ([IO.Path]::GetDirectoryName($dll) -ieq ($windowsFolder+'\System32') -and $leaf -notmatch '~\d') {
          $physical=if ($view -eq 'Registry32') { $windowsFolder+'\SysWOW64\'+$leaf } else { $dll }
        }
      }
      if ($physical) { $files+=@($physical) }
      if ($selected -and ![string]::Equals($selected,$dll,[StringComparison]::Ordinal)) { $split=$true }
      $selected=$dll
    }
    # AppID가 실행 방식을 중개할 수 있다. 명시된 DLL은 후보로만 확인한다.
    if ($delegated) { $why.reason='com-delegated' }
    if ($selected -and ($split -or $unreadView -or $variable -or $delegated)) {
      $why.reason=if ($delegated) { 'com-delegated' } elseif ($variable) { 'com-context' } else { 'com-view' }
      if ([Environment]::Is64BitProcess) {
        $why.evidence=CheckedViewFiles $files
        # 양쪽의 직접 등록을 모두 읽은 경우에만 두 파일 전체의 서명을 판정한다.
        # 인증서가 다르면 실제 게시자를 하나로 특정하지 않는다.
        if (!$delegated -and !$variable -and !$unreadView -and $why.evidence.verifiedViews -eq 2) {
          $why.reason=if ($why.evidence.samePublisher) { 'com-views-verified' } else { 'com-views-signed' }
        } elseif (!$delegated -and !$variable -and $absentViews -eq 1 -and $files.Count -eq 1 -and $why.evidence.verifiedViews -eq 1) {
          $why.reason='com-single-view'
        }
      }
      return $null
    }
    return $selected
  } catch { return $null }
}

# 그룹 작업은 현재 표준 사용자에게 적용되는 등록을 볼 수 있는 경우만 다룬다.
# 이름은 Windows에 미리 정해진 여섯 SID에서 얻는다. 짧은 이름은 독립 PC에서만 왕복 확인한다.
function TaskGroupSid([string]$group) {
  $sidType=[Security.Principal.SecurityIdentifier]; $accountType=[Security.Principal.NTAccount]
  if ($group -match '^S-1-[0-9]+(-[0-9]+)+$') { return $sidType::new($group) }
  if (!$script:knownGroups) {
    $script:knownGroups=@{}
    foreach ($id in 'S-1-5-32-545','S-1-5-4','S-1-5-11','S-1-1-0','S-1-5-32-544','S-1-2-0') {
      try { $script:knownGroups[$id]=$sidType::new($id).Translate($accountType).Value } catch {}
    }
  }
  $short=!$group.Contains('\') -and !$group.Contains('@')
  $hits=@(foreach ($id in $script:knownGroups.Keys) {
    $full=$script:knownGroups[$id]
    if ($full.Equals($group,[StringComparison]::OrdinalIgnoreCase) -or
        ($short -and $full.Split('\')[-1].Equals($group,[StringComparison]::OrdinalIgnoreCase))) { $id }
  })
  if ($hits.Count -ne 1) { return $null }
  if ($short) {
    if ($script:knownGroups.Count -ne 6) { return $null }
    if ($null -eq $script:workgroup) {
      $script:workgroup=$false
      $joined=(Get-CimInstance Win32_ComputerSystem -Property PartOfDomain).PartOfDomain
      $script:workgroup=$joined -is [bool] -and !$joined
    }
    if (!$script:workgroup -or $accountType::new($group).Translate($sidType).Value -ne $hits[0]) { return $null }
  }
  return $sidType::new($hits[0])
}

function CurrentTaskGroup($task,$auditPrincipal,$applies) {
  $taskPrincipal=$task.Principal
  $level=[string]$taskPrincipal.RunLevel
  if (!$auditPrincipal -or !$taskPrincipal.GroupId -or $taskPrincipal.UserId -or
      $level -notin 'Limited','LeastPrivilege','0','Highest','HighestAvailable','1') { return $null }
  $state=[string]$task.State
  if ($state -notin 'Disabled','1','Ready','Running','Queued','2','3','4') { return $null }
  if (!$applies) { return $null }
  try {
    # 수집 중인 한 토큰의 그룹 소속만 기억한다. 작업마다 달라질 수 있는 실행 조건은 위에서 따로 확인한다.
    if (!$script:taskMembership) { $script:taskMembership=[Collections.Generic.Dictionary[string,bool]]::new([StringComparer]::OrdinalIgnoreCase) }
    $name=[string]$taskPrincipal.GroupId
    if (!$script:taskMembership.ContainsKey($name)) {
      if ($auditPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { return $null }
      $group=TaskGroupSid $name
      $script:taskMembership[$name]=$null -ne $group -and $auditPrincipal.IsInRole($group)
    }
    if ($script:taskMembership[$name]) {
      if ($level -in 'Highest','HighestAvailable','1') { return 'candidate' }
      return 'current'
    }
  } catch { return $null }
}

# CPython 서명은 실행기 확인에만 쓴다. 등록된 스크립트는 파일의 존재 여부만 확인한다.
function PythonScriptTarget([string]$hostPath,[string]$argumentText) {
  if (!$argumentText -or $argumentText.Length -gt 32767) { return $null }
  # -m, -c, 런처, 상대 경로 및 알 수 없는 옵션은 해석하지 않는다. 스크립트 뒤의 값은 이 파일의 인수다.
  $flags='(?:(?:-(?:B|I|E|s|S|u|O|OO|P)|-X[ \t]+utf8(?:=[01])?)[ \t]+){0,16}'
  $file='(?:"(?<q>[A-Za-z]:[\\/][^"\x00-\x1f]*?(?i:\.pyw?))"|(?<b>[A-Za-z]:[\\/][^\s"]*?(?i:\.pyw?)))'
  if ($argumentText -cnotmatch ('\A[ \t]*'+$flags+$file+'(?=[ \t]|\z)')) { return $null }
  $target=TaskFilePath ($Matches.q+$Matches.b) $null
  if (!$target) { return $null }
  # 32비트 Python과 64비트 수집기가 같은 문자 경로로 서로 다른 파일을 열 수 있다.
  if ([Environment]::Is64BitOperatingSystem -and (@($hostPath,$target) -match '\\(system32|sysnative)\\|~\d')) { return $null }
  try {
    if (!$script:pythonHosts) { $script:pythonHosts=[Collections.Generic.Dictionary[string,bool]]::new([StringComparer]::Ordinal) }
    if (!$script:pythonHosts.ContainsKey($hostPath)) {
      $script:pythonHosts[$hostPath]=$false
      if ((LocalPathState $hostPath) -ne 'present') { return $null }
      if (!$cache.ContainsKey($hostPath)) { $cache[$hostPath]=FileSignature $hostPath }
      $sig=$cache[$hostPath]
      if ($sig.signature -ne 'verified' -or $sig.publisher -ine 'Python Software Foundation') { return $null }
      $script:pythonHosts[$hostPath]=$sig.pythonHost -eq $true
    }
    if ($script:pythonHosts[$hostPath]) { return $target }
  } catch { return $null }
}

# 같은 서명 검증 핸들에서 지정된 이름만 대조한다. 다른 모듈에 전달하는 항목과 데이터 내보내기는 제외한다.
function TestRegisteredExport([IO.Stream]$stream,[string]$entry,[int]$machine) {
  if ($entry -cnotmatch '\A[A-Za-z_][A-Za-z0-9_]{0,127}\z' -or $machine -notin 0x14c,0x8664) { return $false }
  if (!$script:exportClock) { $script:exportClock=[Diagnostics.Stopwatch]::new() }
  if ($script:exportClock.ElapsedMilliseconds -ge 500) { return $false }
  $r=[IO.BinaryReader]::new($stream,[Text.Encoding]::UTF8,$true)
  $script:exportClock.Start()
  try {
    $stream.Position=0
    if ($r.ReadUInt16() -ne 0x5a4d) { return $false }
    $stream.Position=60; $pe=[long]$r.ReadUInt32()
    if ($pe -lt 64 -or $pe+24 -gt $stream.Length) { return $false }
    $stream.Position=$pe
    if ($r.ReadUInt32() -ne 0x4550 -or $r.ReadUInt16() -ne $machine) { return $false }
    $sections=$r.ReadUInt16()
    $stream.Position=$pe+20; $optSize=$r.ReadUInt16(); $flags=$r.ReadUInt16()
    $opt=$pe+24; $magic=$r.ReadUInt16()
    $dir=if ($machine -eq 0x14c -and $magic -eq 0x10b) { 96 } elseif ($machine -eq 0x8664 -and $magic -eq 0x20b) { 112 } else { return $false }
    $tableEnd=$opt+$optSize+40*$sections
    if (($flags -band 0x2002) -ne 0x2002 -or $sections -lt 1 -or $sections -gt 96 -or $optSize -lt $dir+8 -or $tableEnd -gt $stream.Length) { return $false }
    $stream.Position=$opt+56; $imageSize=[long]$r.ReadUInt32(); $headers=[long]$r.ReadUInt32()
    if ($headers -lt $tableEnd -or $headers -gt $stream.Length -or $headers -ge $imageSize) { return $false }
    $stream.Position=$opt+$dir-4; $count=$r.ReadUInt32()
    if (!$count -or [long]$count*8 -gt $optSize-$dir) { return $false }
    $base=[long]$r.ReadUInt32(); $size=[long]$r.ReadUInt32()
    if ($base -lt $headers -or $base+$size -gt $imageSize -or $size -lt 40 -or $size -gt 256KB -or $script:exportBytes+$size -gt 2MB) { return $false }
    # 인증서 저장 영역은 파일 서명이 보증하는 PE 섹션 내용에 포함되지 않는다.
    $certificate=0L; $certificateSize=0L
    if ($count -ge 5) {
      $stream.Position=$opt+$dir+32
      $certificate=[long]$r.ReadUInt32(); $certificateSize=[long]$r.ReadUInt32()
      if ($certificate -or $certificateSize) {
        if ($certificate -lt $headers -or $certificateSize -lt 8 -or ($certificate -band 7) -or $certificate+$certificateSize -gt $stream.Length) { return $false }
      }
    }
    $fileOffset=$null; $ranges=@()
    for ($i=0;$i -lt $sections;$i++) {
      $stream.Position=$opt+$optSize+40*$i+8
      $virtual=[long]$r.ReadUInt32(); $start=[long]$r.ReadUInt32()
      $rawSize=[long]$r.ReadUInt32(); $raw=[long]$r.ReadUInt32()
      $stream.Position+=12; $flags=$r.ReadUInt32()
      $used=[Math]::Min($virtual,$rawSize)
      if ($virtual -and ($start -lt $headers -or $start+$virtual -gt $imageSize)) { return $false }
      if ($rawSize -and ($raw -lt $headers -or $raw+$rawSize -gt $stream.Length)) { return $false }
      if ($certificateSize -and $rawSize -and $raw -lt $certificate+$certificateSize -and $raw+$rawSize -gt $certificate) { return $false }
      if ($i -and $start -lt $previousEnd) { return $false }
      $previousEnd=$start+[Math]::Max($rawSize,$virtual)
      if ($base -ge $start -and $base+$size -le $start+$used) { $fileOffset=$raw+$base-$start }
      if (($flags -band 0x20000020) -eq 0x20000020 -and $used) { $ranges+=@(@{start=$start;end=$start+$used}) }
    }
    if ($null -eq $fileOffset) { return $false }
    $script:exportBytes+=$size
    $stream.Position=$fileOffset; $data=$r.ReadBytes($size)
    if ($data.Length -ne $size -or [BitConverter]::ToUInt32($data,0) -ne 0) { return $false }
    $functions=[BitConverter]::ToUInt32($data,20); $names=[BitConverter]::ToUInt32($data,24)
    if (!$functions -or !$names -or $functions -gt 4096 -or $names -gt 4096) { return $false }
    $addresses=[long][BitConverter]::ToUInt32($data,28)-$base
    $nameTable=[long][BitConverter]::ToUInt32($data,32)-$base
    $ordinals=[long][BitConverter]::ToUInt32($data,36)-$base
    if ($addresses -lt 40 -or $addresses+4*$functions -gt $size -or $nameTable -lt 40 -or $nameTable+4*$names -gt $size -or
        $ordinals -lt 40 -or $ordinals+2*$names -gt $size) { return $false }
    $address=$null; $previous=$null
    for ($i=0;$i -lt $names;$i++) {
      if ($i % 64 -eq 0 -and $script:exportClock.ElapsedMilliseconds -ge 500) { return $false }
      $at=[long][BitConverter]::ToUInt32($data,$nameTable+4*$i)-$base
      if ($at -lt 40 -or $at -ge $size) { return $false }
      $end=[Array]::IndexOf($data,[byte]0,[int]$at,[int][Math]::Min(513L,$size-$at))
      if ($end -le $at) { return $false }
      $name=[Text.Encoding]::ASCII.GetString($data,$at,$end-$at)
      if ($null -ne $previous -and [string]::CompareOrdinal($previous,$name) -ge 0) { return $false }
      $previous=$name
      # A/W 접미사를 붙인 다른 함수가 있으면 어느 쪽이 선택되는지 단정하지 않는다.
      if ($name -cin ($entry+'A'),($entry+'W')) { return $false }
      if ($name -cne $entry) { continue }
      $ordinal=[BitConverter]::ToUInt16($data,$ordinals+2*$i)
      if ($ordinal -ge $functions) { return $false }
      $address=[long][BitConverter]::ToUInt32($data,$addresses+4*$ordinal)
    }
    if (!$address -or ($address -ge $base -and $address -lt $base+$size)) { return $false }
    foreach ($range in $ranges) { if ($address -ge $range.start -and $address -lt $range.end) { return $true } }
    return $false
  } catch { return $false } finally { $script:exportClock.Stop(); $r.Dispose() }
}

# rundll32에 직접 등록한 DLL만 식별한다. 함수나 DLL을 로드하지 않는다.
# 64비트 Windows에서는 같은 System32 경로로 32비트 파일을 사용할 수 있으므로
# 각 환경의 실행 도구와 DLL 서명을 확인한다. DLL 인증서가 다르면 한 게시자로 표시하지 않는다.
function TaskDllEntrypoint([string]$hostPath,[string]$argumentText,[string]$windowsFolder) {
  if (!$windowsFolder -or !$argumentText -or $argumentText.Length -gt 32767) { return $null }
  $system=$windowsFolder.TrimEnd('\')+'\System32'
  if ($hostPath -ine ($system+'\rundll32.exe')) { return $null }
  if ($argumentText -notmatch '\A(?<file>"[^",\r\n]+"|[^",\r\n]+),(?<entry>[A-Za-z_][A-Za-z0-9_]{0,127})\z') { return $null }
  $entry=$Matches['entry']; $dll=TaskFilePath $Matches['file'] $windowsFolder
  if (!$dll -or [IO.Path]::GetDirectoryName($dll) -ine $system) { return $null }
  $leaf=[IO.Path]::GetFileName($dll)
  if ($leaf -notmatch '^[a-z0-9][a-z0-9_.-]{0,126}\.dll$') { return $null }
  try {
    $arch=[Runtime.InteropServices.RuntimeInformation]::OSArchitecture
    if ($arch -notin 'X86','X64' -or ($arch -eq 'X64' -and ![Environment]::Is64BitProcess)) { return $null }
    $hosts=@($hostPath); $modules=@($dll)
    if ($arch -eq 'X64') {
      $wow=$windowsFolder.TrimEnd('\')+'\SysWOW64'
      $hosts+=($wow+'\rundll32.exe'); $modules+=($wow+'\'+$leaf)
    }
    if ($null -eq $script:dllExports) { $script:dllExports=[Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal) }
    $certificate=$null; $differentPublisher=$false; $entryVerified=$true; $knownHosts=$true
    for ($i=0; $i -lt $hosts.Count; $i++) {
      foreach ($file in @($hosts[$i],$modules[$i])) {
        if ((LocalPathState $file) -ne 'present') { return $null }
        if ($file -ceq $modules[$i]) {
          $machine=if ($i -eq 0 -and $arch -eq 'X64') { 0x8664 } else { 0x14c }
          $key=[string]$machine+[char]0+$file+[char]0+$entry
          if (!$script:dllExports.ContainsKey($key) -and $script:dllExports.Count -lt 32) {
            $script:dllExports[$key]=FileSignature $file $entry $machine
          }
          if ($script:dllExports.ContainsKey($key)) {
            # AddEntry에도 해당 함수를 확인한 핸들의 서명 결과를 그대로 넘긴다.
            $cache[$file]=$script:dllExports[$key]
            if (!$cache[$file].registeredExport) { $entryVerified=$false }
          } else { $entryVerified=$false }
        }
        if (!$cache.ContainsKey($file)) { $cache[$file]=FileSignature $file }
        if ($cache[$file].signature -ne 'verified' -or !([string]$cache[$file].publisher).Trim()) { return $null }
      }
      $hostSig=$cache[$hosts[$i]]; $dllSig=$cache[$modules[$i]]
      if ($hostSig.publisher -notin 'Microsoft Windows','Microsoft Windows Publisher','Microsoft Corporation' -or
          !$hostSig.certificate -or !$dllSig.certificate -or !$dllSig.isLibrary) { return $null }
      if ($i -gt 0 -and $dllSig.certificate -cne $certificate) { $differentPublisher=$true }
      $certificate=$dllSig.certificate
      if (!$hostSig.isDllLauncher) { $knownHosts=$false }
    }
    return @{path=$dll;entryVerified=$entryVerified;knownHosts=$knownHosts;differentPublisher=$differentPublisher}
  } catch { return $null }
}

function TaskTarget($task,$action,$windowsFolder,$currentSid,$auditPrincipal,$applies) {
  $kind=$action.CimClass.CimClassName
  $userId=$task.Principal.UserId
  $context=$null
  if ($task.Principal.GroupId) {
    $usesAccount=$kind -eq 'MSFT_TaskComHandlerAction' -or
      ([string]$action.Execute).Contains('%') -or ([string]$action.Arguments).Contains('%')
    if ($usesAccount) { $context=CurrentTaskGroup $task $auditPrincipal $applies }
    $userId=if ($context) { $currentSid }
  }
  if ($kind -eq 'MSFT_TaskComHandlerAction') {
    $why=@{path=$null;reason='com-registration'}
    $why.path=TaskComDll $action.ClassId $userId $windowsFolder $currentSid $why
    if ($context -eq 'candidate') {
      # 일반 권한으로 본 등록은 높은 권한을 사용하는 작업의 실행 경로로 확정하지 않는다.
      if ($why.path) { $why.evidence=CheckedViewFiles @($why.path) }
      $why.path=$null; $why.reason='com-context'
    } elseif ($why.path) { $why.reason='com-handler' }
    return $why
  }
  if ($kind -ne 'MSFT_TaskExecAction') { return @{path=$null;reason='unsupported-action'} }
  $raw=([string]$action.Execute).Trim()
  $p=TaskFilePath $raw $windowsFolder
  $reason=$null
  if ($raw -match '^"?%(SystemRoot|windir)%[\\/][^%]+$') {
    $reason='system-variable'
    if (!(RegisteredTaskEnvironment (TaskSid $userId $currentSid) $currentSid $windowsFolder)) { $p=$null }
  }
  elseif ($raw.Contains('%')) { $reason='other-variable' }
  elseif (!$p) {
    $s=$raw.Trim('"').Replace('/','\')
    if ($s -match '^\\\\\?\\UNC\\|^\\\\(?![?.]\\)' -or $raw.Trim('"') -match '^[a-z][a-z0-9+.-]*://') { $reason='nonlocal-path' }
    elseif (!$s -or $s -match '^[A-Za-z]:\\|^\\') { $reason='unsafe-path' }
    else { $reason='relative-target' }
  }
  if ($p -and ($p -match '\.(exe|com|cmd|bat)\s+\S' -or
      [IO.Path]::GetExtension($p) -notin '.exe','.com','.bat','.cmd','.vbs','.ps1','.js','.wsf')) {
    $p=$null; if (!$reason) { $reason='unsupported-action' }
  }
  if ($p -and [Environment]::Is64BitOperatingSystem -and ![Environment]::Is64BitProcess -and
      $p -match '\\(system32|sysnative)\\|~\d') { $p=$null; if (!$reason) { $reason='unsafe-path' } }
  if ($p -and !$reason -and $action.Arguments -and [IO.Path]::GetExtension($p) -in '.exe','.com') {
    $scriptFile=PythonScriptTarget $p $action.Arguments
    if ($scriptFile) { return @{path=$scriptFile;reason='python-script'} }
  }
  if ($p -and $context -ne 'candidate' -and [IO.Path]::GetFileName($p) -ieq 'rundll32.exe') {
    $allow=$action.Arguments -notlike '*%*' -or (RegisteredTaskEnvironment (TaskSid $userId $currentSid) $currentSid $windowsFolder)
    $dll=if ($allow) { TaskDllEntrypoint $p $action.Arguments $windowsFolder }
    if ($dll) {
      $usesVariable=[bool]$reason -or ([string]$action.Arguments).Contains('%')
      $why=if ($usesVariable) { 'dll-environment-unchecked' } else { 'dll-entrypoint' }
      if ($dll.entryVerified -and $dll.knownHosts) {
        if ($usesVariable) { $why='dll-environment-cache' }
        else { $why='dll-entrypoint-verified' }
      }
      return @{path=$dll.path;reason=$why;differentPublisher=$dll.differentPublisher}
    }
  }
  # 실행 파일에 붙은 인수는 판정에만 넘긴다. 운영체제 실행 파일이나 코드를 불러오는 옵션이면 보류한다.
  return @{path=$p;reason=$reason;arguments=[string]$action.Arguments}
}

# 현재 단일 실행 동작이 있고 파일이 불분명한 작업만 대상으로 한다. 이벤트에 적힌 경로는 열지 않는다.
function TaskHistoryCandidate($task,$action,$target,$row,$windowsFolder) {
  if (@($task.Actions).Count -ne 1 -or $action.CimClass.CimClassName -ne 'MSFT_TaskExecAction') { return $null }
  $raw=([string]$action.Execute).Trim().Replace('/','\')
  if ($raw -match '^"([^"]+)"$') { $raw=$Matches[1] }
  $leaf=$raw.Split('\')[-1]
  if ($leaf -notmatch '^[^\\/:*?"<>|%\x00-\x1f]{1,240}\.exe$') { return $null }
  $launcher=$leaf -in 'cmd.exe','rundll32.exe','powershell.exe','pwsh.exe','wscript.exe','cscript.exe','msiexec.exe'
  $uncertainPath=$target.reason -in 'relative-target','system-variable','other-variable','dll-entrypoint','dll-environment-cache','dll-environment-unchecked'
  if (!$uncertainPath -and ($target.reason -or !$launcher)) { return $null }
  $path=TaskFilePath $raw $null
  if (!$path -and $target.reason -eq 'system-variable') { $path=$target.path }
  # DLL을 여는 동작의 기록에는 DLL 자체가 아니라 실행기의 경로가 담긴다.
  if (!$path -and $target.reason -in 'dll-entrypoint','dll-environment-cache','dll-environment-unchecked') { $path=TaskFilePath $raw $windowsFolder }
  return @{row=$row;leaf=$leaf;path=$path;launcher=$launcher}
}

function MatchTaskHistory($candidate,$recorded) {
  # 이벤트에 URI나 인수만 담겼다면 절대 실행 경로를 관측했다고 할 수 없다.
  $path=TaskFilePath $recorded $null
  if (!$path -or ![string]::Equals([IO.Path]::GetFileName($path),$candidate.leaf,[StringComparison]::Ordinal)) { return }
  $exact=[string]::Equals($path,$candidate.path,[StringComparison]::Ordinal)
  $candidate.row.history=if ($candidate.launcher) {
    if ($exact) { 'launcher-path' } else { 'launcher-name' }
  } else {
    if ($exact) { 'registered-path' } else { 'executable-name' }
  }
}

function ReadTaskHistory($candidates) {
  if (!$candidates.Count) { return }
  $channel='Microsoft-Windows-TaskScheduler/Operational'
  $selector=$null
  try {
    $info=[Diagnostics.Eventing.Reader.EventLogSession]::GlobalSession.GetLogInformation($channel,'LogName')
    if ($null -ne $info.RecordCount -and $info.RecordCount -eq 0) { return }
    $fields=[string[]]@("Event/EventData/Data[@Name='TaskName']","Event/EventData/Data[@Name='Path']","Event/EventData/Data[@Name='ProcessID']")
    $selector=[Diagnostics.Eventing.Reader.EventLogPropertySelector]::new($fields)
    $names=@($candidates.Keys | Sort-Object { if ($candidates[$_].row.enabled -eq $true) { 0 } elseif ($null -eq $candidates[$_].row.enabled) { 1 } else { 2 } } | Select-Object -First 32)
    $clock=[Diagnostics.Stopwatch]::StartNew(); $left=64
    for ($i=0; $i -lt $names.Count -and $left -gt 0 -and $clock.ElapsedMilliseconds -lt 350; $i+=4) {
      $parts=@(foreach ($name in $names[$i..([Math]::Min($i+3,$names.Count-1))]) {
        # 이벤트 XPath에서 escape할 필요가 없는 한 종류의 따옴표로만 감싼다.
        $q=if (!$name.Contains("'")) { "'" } elseif (!$name.Contains('"')) { '"' }
        if ($q) { "Data[@Name='TaskName']="+$q+$name+$q }
      })
      if (!$parts.Count) { continue }
      $filter="*[System[Provider[@Name='Microsoft-Windows-TaskScheduler'] and EventID=129 and Version=0 and TimeCreated[timediff(@SystemTime) <= 2592000000]] and EventData["+($parts -join ' or ')+"]]"
      $reader=$null
      try {
        $query=[Diagnostics.Eventing.Reader.EventLogQuery]::new($channel,'LogName',$filter)
        $query.ReverseDirection=$true
        $reader=[Diagnostics.Eventing.Reader.EventLogReader]::new($query)
        $reader.BatchSize=8
        $batchLeft=8
        while ($batchLeft -gt 0 -and $left -gt 0 -and $clock.ElapsedMilliseconds -lt 350) {
          $event=$reader.ReadEvent([TimeSpan]::FromMilliseconds(50))
          if (!$event) { break }
          try {
            $left--; $batchLeft--
            $values=$event.GetPropertyValues($selector)
            if ($values.Count -ne 3 -or $values[0] -isnot [string] -or $values[1] -isnot [string] -or
                $values[2] -isnot [uint32] -or !$values[2]) { continue }
            $candidate=$candidates[$values[0]]
            if ($candidate -and !$candidate.row.history) { MatchTaskHistory $candidate $values[1] }
          } finally { $event.Dispose() }
        }
      } catch {} finally { if ($reader) { $reader.Dispose() } }
    }
  } catch {} finally { if ($selector) { $selector.Dispose() } }
}

$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
$currentSid=$principal.Identity.User.Value
$windowsFolder=[Environment]::GetFolderPath('Windows','DoNotVerify')
# 표준 사용자에게는 읽기 권한이 없는 작업이 목록에서 조용히 빠질 수 있다.
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { $taskVisibility=$true }
# 예약 작업 모듈이 쓰는 로컬 CIM 공급자에서 필요한 속성만 요청한다.
# 쿼리나 클래스가 지원되지 않는 환경에서는 원래 조회 명령을 한 번 사용한다.
try {
  $scheduled=Get-CimInstance -Namespace 'root/Microsoft/Windows/TaskScheduler' -ClassName MSFT_ScheduledTask -Property TaskPath,TaskName,State,Triggers,Actions,Principal
} catch [Microsoft.Management.Infrastructure.CimException] {
  if ([string]$_.Exception.NativeErrorCode -notin 'InvalidClass','InvalidNamespace','InvalidQuery','InvalidParameter','NotSupported','NoSuchProperty','QueryLanguageNotSupported') { throw }
  $scheduled=Get-ScheduledTask
}
$historyCandidates=@{}
:tasks foreach ($t in $scheduled) {
  # 작업마다 트리거를 한 번만 읽고 모든 동작에 같은 로그인 조건을 적용한다.
  $hasLogon=$canStart=$knownStart=$matchesAccount=$matchesEnabled=$false
  foreach ($trigger in $t.Triggers) {
    if ($trigger.CimClass.CimClassName -ne 'MSFT_TaskLogonTrigger') { continue }
    $hasLogon=$true
    $matches=!$trigger.UserId -or $trigger.UserId -eq $currentSid
    if ($matches) { $matchesAccount=$true }
    if ($trigger.Enabled -ne $false) { $canStart=$true }
    if ($trigger.Enabled -eq $true) { $knownStart=$true; if ($matches) { $matchesEnabled=$true } }
  }
  if (!$hasLogon) { continue }
  $enabled=if ([string]$t.State -in 'Disabled','1' -or !$canStart) { $false }
    elseif ([string]$t.State -in 'Ready','Running','Queued','2','3','4' -and $knownStart) { $true }
  $applies=if ($enabled -eq $false) { $matchesAccount } else { $matchesEnabled }
  $i=0
  foreach ($action in $t.Actions) {
    if ($items.Count -ge $entryLimit) { $partial=$true; break tasks }
    $key=$t.TaskPath+$t.TaskName+'#'+$i; $i++
    $target=TaskTarget $t $action $windowsFolder $currentSid $principal $applies
    AddEntry $key $t.TaskName $target.path $enabled $target.reason $target.evidence -arguments $target.arguments
    if ($target.differentPublisher) { $items[$items.Count-1].publisher=$null }
    $candidate=TaskHistoryCandidate $t $action $target $items[$items.Count-1] $windowsFolder
    $name=$t.TaskPath+$t.TaskName
    if ($candidate -and $name.Length -le 512 -and $name -notmatch '[\x00-\x1f]') { $historyCandidates[$name]=$candidate }
  }
}
ReadTaskHistory $historyCandidates`;
const windowsScripts = {
  'run-user': registryScript(false), 'run-machine': registryScript(true),
  'folder-user': folderScript(false), 'folder-common': folderScript(true),
  'logon-tasks': LOGON_TASKS,
};
const groupedIds = ['run-user', 'run-machine', 'folder-user', 'folder-common'];
const folderGroupedIds = ['folder-user', 'folder-common'];

// 고정 스크립트의 전행 주석과 들여쓰기만 빼서 Windows 명령줄 길이 안에 담는다.
function compactScript(body) {
  return body.replace(/^[ \t]*#[^\n]*\n/gm, '').replace(/^[ \t]+/gm, '');
}

function windowsResult(data) {
  if (!Array.isArray(data?.items) || typeof data.partial !== 'boolean') throw new Error('invalid-output');
  if (data.reason != null && !['permission', 'unavailable'].includes(data.reason)) throw new Error('invalid-output');
  return { rows: data.items, reason: data.partial ? 'partial' : data.reason || (data.limitedVisibility === true ? 'visibility' : null) };
}

async function collectWindowsSource(options, id) {
  const folder = id.startsWith('folder-');
  const helpers = folder ? WINDOWS_READ + SHORTCUT + WINDOWS_REFERENCE_FILE + VBS_STARTUP : WINDOWS_READ;
  const body = helpers + windowsScripts[id] + '\n[ordered]@{items=$items.ToArray();partial=$partial;limitedVisibility=[bool]$taskVisibility} | ConvertTo-Json -Depth 4 -Compress';
  // 고정 수집기는 모두 표준 입력으로 보낸다. Windows 명령줄 한도(32,767자)와 관계없이 검사 규칙을 늘릴 수 있다.
  const output = await readCommand(options, powershellCommand(id, body, { viaStdin: true }));
  return output.ok ? windowsResult(JSON.parse(output.stdout)) : { rows: [], reason: output.reason };
}

// 네 등록 위치의 파일 서명 검증기는 한 프로세스에만 만든다. 위치별 목록과 검사 한도는 따로 둔다.
function buildWindowsGroupScript(sourceIds) {
  return compactScript(WINDOWS_READ + SHORTCUT + `
$groups=@{}
function ReadStartupLocation($id,$read) {
  $items=[Collections.Generic.List[object]]::new()
  $partial=$false; $reason=$null
  $script:catalogClock=$null
  # 다른 원천을 읽는 사이 같은 경로의 파일이 교체될 수 있다.
  $cache.Clear()
  try { . $read } catch {
    $err=$_.Exception.GetBaseException()
    $reason=if ($_.CategoryInfo.Category -in 'PermissionDenied','SecurityError' -or
      $err -is [UnauthorizedAccessException] -or $err.HResult -in -2147024891,-2147217405) { 'permission' } else { 'unavailable' }
    $partial=$items.Count -gt 0
  }
  $groups[$id]=@{items=$items.ToArray();partial=$partial;reason=$reason}
}
` + sourceIds.map(id => `ReadStartupLocation '${id}' {\n${windowsScripts[id]}\n}`).join('\n')
  + '\n$groups | ConvertTo-Json -Depth 6 -Compress');
}
const WINDOWS_GROUP = buildWindowsGroupScript(groupedIds);
const WINDOWS_FOLDER_GROUP = buildWindowsGroupScript(folderGroupedIds);

async function collectWindowsGroup(options, sourceIds = groupedIds) {
  const script = sourceIds === folderGroupedIds ? WINDOWS_FOLDER_GROUP : WINDOWS_GROUP;
  const output = await readCommand(options, powershellCommand('startup-locations', WINDOWS_REFERENCE_FILE + VBS_STARTUP + script, { viaStdin: true }));
  if (!output.ok) {
    // 한 위치에서 망가진 출력이나 합산 한도 때문에 나머지 결과까지 잃지 않게 한 번만 나눠 읽는다.
    if (['timeout', 'output-limit', 'invalid-output'].includes(output.reason)) return null;
    return Object.fromEntries(sourceIds.map(id => [id, { rows: [], reason: output.reason }]));
  }
  let data;
  try { data = JSON.parse(output.stdout); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return Object.fromEntries(sourceIds.map(id => {
    try { return [id, windowsResult(data?.[id])]; }
    catch { return [id, { rows: [], reason: 'invalid-output' }]; }
  }));
}

async function collectNativeStartupRun(options) {
  const data = await readStartupRunKeysAsync({ timeoutMs: options.timeoutMs || 20000 });
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  try {
    return {
      'run-user': windowsResult(data['run-user']),
      'run-machine': windowsResult(data['run-machine']),
    };
  } catch {
    return null;
  }
}

// 현재 볼륨이 로컬인지 먼저 본다. URL, 네트워크 마운트, 심볼릭 링크를 따라가지 않는다.
// errno가 파일 없음인 경우만 missing이다. 읽기 거부와 다른 오류는 unknown이다.
const MAC_PATH_GUARD = `
export LC_ALL=C
p=$1
case "$p" in ''|*'//'*|*/../*|*/./*|*/..|*/.|/net/*|/Network/*|/Volumes/*|/automount/*|/home/*) exit 2;; /*) ;; *) exit 2;; esac
/sbin/mount | /usr/bin/awk -v p="$p" '
  { line=$0; sub(/^.* on /,"",line); m=line; sub(/ \\([^)]*\\)$/,"",m)
    if ((p==m || m=="/" || index(p,m "/")==1) && length(m)>best) {
      best=length(m); ok=(line ~ /[(,] *local[,)]/ && line !~ /\\(autofs[,)]/)
    }
  } END { exit !(best && ok) }' || exit 2
prefix=""
rest=\${p#/}
while [ -n "$rest" ]; do
  part=\${rest%%/*}
  prefix="$prefix/$part"
  [ ! -L "$prefix" ] || exit 2
  [ "$rest" != "$part" ] || break
  rest=\${rest#*/}
done
kind=$(/usr/bin/stat -f '%HT' "$p" 2>&1) || {
  case "$kind" in *': No such file or directory') exit 4;; *) exit 2;; esac
}
`;
function macCommand(id, script, file, acceptExitCodes = [0]) {
  return { id, file: '/bin/sh', args: ['-c', script, 'solio', file], acceptExitCodes };
}
const MAC_LIST = MAC_PATH_GUARD + `
[ "$kind" = Directory ] || exit 2
exec /usr/bin/find "$p" -mindepth 1 -maxdepth 1 -name '*.plist' -exec /bin/sh -c 'for f do printf "%s\\0" "\${f##*/}"; done' solio {} +`;
const MAC_PLIST = MAC_PATH_GUARD + String.raw`
[ "$kind" = 'Regular File' ] || exit 2
size=$(/usr/bin/stat -f '%z' "$p") || exit 2
[ "$size" -le 1048576 ] || exit 2
exec /usr/bin/plutil -convert json -o - -- "$p"`;
const MAC_FILE = MAC_PATH_GUARD + '\nif [ "$kind" = "Regular File" ]; then echo present; else echo unknown; fi';
const emptyRow = file => ({ key: file, name: file, target: null, pathState: 'unknown', signature: 'unknown' });
function macAbsolute(file) {
  return typeof file === 'string' && file.length <= 4096 && file.startsWith('/') &&
    !/[\u0000-\u001f\u007f]/.test(file) && !/\/\/|(?:^|\/)\.{1,2}(?:\/|$)|^\/(?:Volumes|Network|net|automount|home)(?:\/|$)/.test(file);
}

// Security.framework의 kSecCSNoNetworkAccess(1<<29)로 로컬 자료만 검증한다.
// 경로는 osascript의 분리된 argv다. plist에 적힌 코드나 앱을 실행하지 않는다.
const MAC_VERIFY = `
ObjC.import('Foundation');
ObjC.import('CoreFoundation');
ObjC.import('Security');
function run(args) {
  const code = Ref(), rule = Ref(), info = Ref();
  let status = $.SecStaticCodeCreateWithPath($.NSURL.fileURLWithPath(args[0]), 0, code);
  if (status === 0) status = $.SecRequirementCreateWithString($('anchor apple generic'), 0, rule);
  if (status === 0) status = $.SecStaticCodeCheckValidity(code[0], 1 << 29, rule[0]);
  let publisher = null;
  if (status === 0 && $.SecCodeCopySigningInformation(code[0], 1 << 1, info) === 0) {
    // Security.framework의 출력은 CF 참조다. NSDictionary나 NSString으로 자동 변환된다고 가정하지 않는다.
    const certificates = $.CFDictionaryGetValue(info[0], $.kSecCodeInfoCertificates);
    if (certificates && $.CFArrayGetCount(certificates) > 0) {
      const leaf = $.CFArrayGetValueAtIndex(certificates, 0);
      const summary = $.SecCertificateCopySubjectSummary(leaf);
      if (summary) {
        const length = Math.min($.CFStringGetLength(summary), 1024);
        publisher = '';
        for (let i = 0; i < length; i++) publisher += String.fromCharCode($.CFStringGetCharacterAtIndex(summary, i));
      }
    }
  }
  return JSON.stringify({ trust: status, publisher });
}`;

async function readMacEntry(run, file, plist) {
  const row = emptyRow(file);
  const metadata = await run(macCommand('plist', MAC_PLIST, plist));
  if (!metadata.ok) return { row, partial: true };
  let data;
  try { data = JSON.parse(metadata.stdout); } catch { return { row, partial: true }; }
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.Label !== 'string' || !data.Label.trim()) {
    return { row, partial: true };
  }
  row.name = data.Label;
  // Disabled는 launchctl의 실제 상태가 아닌 plist의 기본값이다.
  row.enabled = null;
  row.onDemand = data.Disabled === true || (data.RunAtLoad !== true && !data.KeepAlive);
  const target = Object.hasOwn(data, 'Program') ? data.Program : Array.isArray(data.ProgramArguments) && data.ProgramArguments[0];
  // 인수와 실행 환경은 판정에만 쓴다. Program이 있으면 ProgramArguments의 첫 값도 실행 파일에 넘기는 이름이다.
  const args = Array.isArray(data.ProgramArguments) ? data.ProgramArguments : [];
  row.hasArguments = args.length > 1 || (Object.hasOwn(data, 'Program') && args.length > 0 && args[0] !== data.Program);
  row.untrustedArguments = args.slice(1).some(arg => typeof arg !== 'string' || CODE_FLAGS.test(arg));
  const env = data.EnvironmentVariables;
  row.untrustedEnvironment = Object.hasOwn(data, 'RootDirectory') || (Object.hasOwn(data, 'EnvironmentVariables')
    && (!env || typeof env !== 'object' || Array.isArray(env) || !Object.keys(env).every(name => SAFE_LAUNCH_ENV.test(name))));
  if (!macAbsolute(target)) return { row };
  row.target = target;
  const kind = await run(macCommand('mac-path', MAC_FILE, target, [0, 2, 4]));
  if (!kind.ok) return { row };
  const state = kind.code === 4 ? 'missing' : kind.code === 0 ? kind.stdout.trim() : 'unknown';
  row.pathState = PATH_STATES.includes(state) ? state : 'unknown';
  if (row.pathState !== 'present') return { row };

  // anchor apple generic는 ad-hoc 서명을 확인된 게시자로 인정하지 않는다. 파일만 검증하며 실행하지 않는다.
  const verify = await run({ id: 'mac-verify', file: '/usr/bin/osascript',
    args: ['-l', 'JavaScript', '-e', MAC_VERIFY, target] });
  if (!verify.ok) return { row };
  let result;
  try { result = JSON.parse(verify.stdout); } catch { return { row }; }
  if (result?.trust === 0 && cleanText(result.publisher)) {
    row.signature = 'verified'; row.publisher = result.publisher;
  } else if (result?.trust === -67062) {
    row.signature = 'unsigned';
  } else if ([-67061, -67055, -67054].includes(result?.trust)) {
    row.signature = 'invalid';
  }
  return { row };
}

const MAC_FILE_LIMIT = 128;
const MAC_SOURCE_MS = 20000;
async function collectMacSource(options, id, folder) {
  if (!macAbsolute(folder)) return { rows: [], reason: 'unavailable' };
  const end = Date.now() + MAC_SOURCE_MS;
  const run = cmd => {
    const left = end - Date.now();
    if (left <= 0) return Promise.resolve({ ok: false, reason: 'timeout' });
    return readCommand({ ...options, timeoutMs: Math.min(options.timeoutMs || MAC_SOURCE_MS, left) }, cmd);
  };
  const list = await run(macCommand(id, MAC_LIST, folder, [0, 4]));
  if (!list.ok) return { rows: [], reason: list.reason };
  if (list.code === 4) return { rows: [], reason: null };
  const names = list.stdout ? list.stdout.split('\0') : [];
  if (names.length && names.pop() !== '') throw new Error('invalid-output');
  const rows = [];
  let partial = names.length > MAC_FILE_LIMIT;
  for (const file of names.slice(0, MAC_FILE_LIMIT).sort()) {
    if (Date.now() >= end) { partial = true; break; }
    if (!file.endsWith('.plist') || file.includes('/') || /[\u0000-\u001f\u007f]/.test(file)) { partial = true; continue; }
    const entry = await readMacEntry(run, file, path.posix.join(folder, file));
    rows.push(entry.row);
    if (entry.partial) partial = true;
  }
  return { rows, reason: partial ? 'partial' : null };
}

const SOURCE_MESSAGES = {
  permission: '확인 불가(관리자 권한 필요)',
  timeout: '확인 시간이 지나 이 위치를 모두 읽지 못했어요.',
  'output-limit': '자료가 많아서 이 위치를 모두 읽지 못했어요.',
  'invalid-output': '이 위치의 정보를 읽을 수 없었어요.',
  partial: '이 위치에서 일부 정보를 읽지 못했어요.',
  visibility: '현재 계정에서 볼 수 있는 작업만 확인했어요. 다른 작업은 관리자 권한이 필요할 수 있어요.',
  unavailable: '이 위치를 확인할 수 없었어요.',
};

// 호출자가 별도로 신뢰한 원본만 사용한다. 진단한 PC의 파일로 기준값을 자동 생성하지 않는다.
// 경로는 PowerShell 코드나 실행 인수가 아닌 JSON 표준 입력으로만 전달한다.
const REFERENCE_REASONS = new Set(['script-publisher-unverified', 'no-system-catalog-signature', 'no-embedded-signature']);
const REFERENCE_LIMIT = 64;
const WINDOWS_REFERENCE_FILE = String.raw`
# QueryDosDevice는 DOS 드라이브 문자 매핑만 읽는다. 네트워크·SUBST 경로는 NT 파일 열기 전에 제외한다.
function ReferenceNativeType {
  $asm=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('SolioReference'),'Run')
  $type=$asm.DefineDynamicModule('Reference').DefineType('LocalReference','Public, Abstract, Sealed')
  $apis=@(
    @('kernel32.dll','QueryDosDeviceW',[uint32],[IntPtr],[IntPtr],[uint32]),
    @('kernel32.dll','GetDriveTypeW',[uint32],[IntPtr]),
    @('kernel32.dll','GetFileType',[uint32],[IntPtr]),
    @('kernel32.dll','GetFileInformationByHandleEx',[int],[IntPtr],[int],[IntPtr],[uint32]),
    @('kernel32.dll','GetFinalPathNameByHandleW',[uint32],[IntPtr],[IntPtr],[uint32],[uint32]),
    @('ntdll.dll','NtOpenFile',[int],[IntPtr],[uint32],[IntPtr],[IntPtr],[uint32],[uint32])
  )
  foreach ($api in $apis) {
    $method=$type.DefinePInvokeMethod($api[1],$api[0],$api[1],'Public, Static, PinvokeImpl','Standard',
      $api[2],[Type[]]$api[3..($api.Length-1)],'Winapi','None')
    $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
  }
  return $type.CreateType()
}

function ReferenceFile([string]$p,[ref]$missing) {
  $m=[Runtime.InteropServices.Marshal]
  $memory=[Collections.Generic.List[IntPtr]]::new()
  $safe=$null
  function Buffer([int]$size) {
    $buf=$m::AllocHGlobal($size); $memory.Add($buf)
    $m::Copy([byte[]]::new($size),0,$buf,$size)
    return $buf
  }
  function TextPointer([string]$text) {
    $ptr=$m::StringToHGlobalUni($text); $memory.Add($ptr)
    return $ptr
  }
  try {
    $drive=TextPointer $p.Substring(0,2)
    $device=Buffer 1024
    if (!$native::QueryDosDeviceW($drive,$device,512)) { return $null }
    $volume=$m::PtrToStringUni($device)
    if ($volume -notmatch '^\\Device\\HarddiskVolume[0-9]+$') { return $null }
    $volumePath=TextPointer ('\\?\GLOBALROOT'+$volume+'\')
    if ($native::GetDriveTypeW($volumePath) -ne 3) { return $null }
    $ntPath=$volume+$p.Substring(2)
    if ($ntPath.Length -ge 32767) { return $null }

    # UNICODE_STRING과 OBJECT_ATTRIBUTES의 포인터 필드는 현재 프로세스 비트 수에 맞춘다.
    $ptrSize=[IntPtr]::Size
    $name=Buffer (2*$ptrSize)
    $length=[BitConverter]::GetBytes([uint16](2*$ntPath.Length))
    $m::Copy([byte[]]($length+$length),0,$name,4)
    $m::WriteIntPtr($name,$ptrSize,(TextPointer $ntPath))
    $attrs=Buffer (6*$ptrSize)
    $m::WriteInt32($attrs,0,6*$ptrSize)
    $m::WriteIntPtr($attrs,2*$ptrSize,$name)
    $m::WriteInt32($attrs,3*$ptrSize,0x1000) # OBJ_DONT_REPARSE. 대소문자 무시를 강제하지 않는다.
    $out=Buffer $ptrSize
    $ioStatus=Buffer (2*$ptrSize)
    # 기존 파일만 읽기/속성/동기화로 열고 쓰기·삭제 공유를 허용하지 않는다. 경로 중 재분석을 거부한다.
    # FILE_OPEN_NO_RECALL | FILE_OPEN_REPARSE_POINT | FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT
    $status=$native::NtOpenFile($out,0x100081,$attrs,$ioStatus,1,0x600060)
    if ($status -ne 0) {
      if ($null -ne $missing) { $missing.Value=$status -in -1073741772,-1073741766,-1073741809 }
      return $null
    }
    $handle=$m::ReadIntPtr($out)
    $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$true)
    if ($safe.IsInvalid -or $native::GetFileType($handle) -ne 1) { return $null }
    $flags=Buffer 8 # FileAttributeTagInfo
    if (!$native::GetFileInformationByHandleEx($handle,9,$flags,8)) { return $null }
    if ($m::ReadInt32($flags) -band 0x441410) { return $null } # 디렉터리, 재분석, 오프라인, 열거나 읽을 때 회수
    $final=Buffer (2*($ntPath.Length+1))
    $chars=$native::GetFinalPathNameByHandleW($handle,$final,$ntPath.Length+1,2) # VOLUME_NAME_NT
    # Windows가 반환하는 정규 이름 표기는 대소문자가 다를 수 있다. 다른 경로로 끝나면 해시하지 않는다.
    if ($chars -ne $ntPath.Length -or ![string]::Equals($m::PtrToStringUni($final),$ntPath,[StringComparison]::OrdinalIgnoreCase)) { return $null }
    $stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read)
    $safe=$null # 이제부터 FileStream이 핸들을 소유한다.
    return $stream
  } finally {
    if ($safe) { $safe.Dispose() }
    foreach ($ptr in $memory) { $m::FreeHGlobal($ptr) }
  }
}
`;
const WINDOWS_REFERENCES = WINDOWS_REFERENCE_FILE + String.raw`
function CompareReferenceStream($file,[string]$expected,$clock,[ref]$remaining,[byte[]]$buffer) {
  $size=[long]$file.Length
  if ($size -gt 256MB -or $size -gt $remaining.Value -or $file.Position -ne 0 -or $clock.ElapsedMilliseconds -ge 3000) { return 'unavailable' }
  $hash=[Security.Cryptography.SHA256]::Create()
  try {
    $left=$size
    while ($left -gt 0) {
      if ($clock.ElapsedMilliseconds -ge 3000) { return 'unavailable' }
      $take=[int][Math]::Min([long]$buffer.Length,$left)
      # 읽기 예외가 나면 시도한 양을 예산에서 차감한다. 짧게 읽은 경우에는 실제 바이트만 센다.
      $remaining.Value-=$take
      $count=$file.Read($buffer,0,$take)
      $remaining.Value+=$take-$count
      if ($count -eq 0) { return 'unavailable' }
      $null=$hash.TransformBlock($buffer,0,$count,$null,0)
      $left-=$count
    }
    if ($file.Position -ne $size -or $file.Length -ne $size) { return 'unavailable' }
    $null=$hash.TransformFinalBlock($buffer,0,0)
    if ($clock.ElapsedMilliseconds -ge 3000) { return 'unavailable' }
    $hex=[BitConverter]::ToString($hash.Hash).Replace('-','')
    if ($hex -ieq $expected) { return 'match' }
    return 'different'
  } finally { $hash.Dispose() }
}
# 같은 핸들의 해시와 실행 파일 종류를 확인한다. 알려진 실행기에는 하위 앱의 판정을 붙이지 않는다.
function CompareScriptExecutable($ref,$clock,[ref]$remaining,$buffer) {
  $image=$null
  try {
    $image=ReferenceFile $ref.path
    if (!$image) { return 'unavailable' }
    $state=CompareReferenceStream $image $ref.sha256 $clock $remaining $buffer
    if ($state -ne 'match') { return $state }
    $application=$false
    $identity=EmbeddedImageIdentity $image ([ref]$application)
    $leaf=[IO.Path]::GetFileName($ref.path)
    # 쌍 비교는 서명 검사기와 함께 보내므로 실행기 이름 규칙($launcherPattern)도 같은 스크립트에 있다.
    foreach ($name in @($leaf,$identity.original)) {
      if ($name -match $launcherPattern) { return 'unavailable' }
    }
    if (!$application -or $identity.library -or $clock.ElapsedMilliseconds -ge 3000) { return 'unavailable' }
    $image.Position=0
    $sig=FileSignature $ref.path $null 0 $image
    if ($sig.signature -eq 'invalid') { return 'invalid-signature' }
    if ($clock.ElapsedMilliseconds -ge 3000 -or ($sig.signature -ne 'verified' -and $sig.reason -notin 'no-system-catalog-signature','no-embedded-signature')) { return 'unavailable' }
    return 'match'
  } catch { return 'unavailable' } finally { if ($image) { $image.Dispose() } }
}
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
$requests=ConvertFrom-Json ([Console]::In.ReadToEnd())
if ($requests.Count -gt 64) { throw 'limit' }
$results=[Collections.Generic.List[object]]::new()
$native=ReferenceNativeType
$clock=[Diagnostics.Stopwatch]::StartNew()
$remaining=256MB
$buffer=[byte[]]::new(256KB)
$locked=@{}
# 먼저 모든 등록 파일을 확인한다. 자식 파일도 전체 64개와 같은 시간·바이트 한도에 포함한다.
foreach ($request in $requests) {
  $state='unavailable'; $file=$null
  try {
    if ($clock.ElapsedMilliseconds -lt 3000) {
      $file=ReferenceFile $request.path
      if ($file) {
        $state=CompareReferenceStream $file $request.sha256 $clock ([ref]$remaining) $buffer
        if ($request.scriptExecutable -and $state -eq 'match') {
          $locked[$results.Count]=$file; $file=$null
        }
      }
    }
  } catch { $state='unavailable' } finally {
    if ($file) { $file.Dispose() }
  }
  if ($request.scriptExecutable) { $results.Add(@($state,'unavailable')) } else { $results.Add($state) }
}
$slots=64-$requests.Count
try {
  for ($i=0;$i -lt $results.Count -and $slots -gt 0 -and $clock.ElapsedMilliseconds -lt 3000;$i++) {
    if (!$locked.ContainsKey($i)) { continue }
    $slots--
    $results[$i][1]=CompareScriptExecutable $requests[$i].scriptExecutable $clock ([ref]$remaining) $buffer
  }
} finally {
  foreach ($parent in $locked.Values) { $parent.Dispose() }
}
ConvertTo-Json -InputObject $results.ToArray() -Compress`;

function cleanFileReference(ref) {
  if (!ref || typeof ref.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(ref.sha256)
      || typeof ref.path !== 'string' || ref.path.length > 32767 || !/^[a-z]:\\/i.test(ref.path)
      || /[:%/"*?<>|\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(ref.path.slice(2))
      || !ref.path.slice(3).split('\\').every(part => part && !/[. ]$/.test(part)
        && !/^(?:CON|CONIN\$|CONOUT\$|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(part))) return null;
  return { path: ref.path, sha256: ref.sha256.toLowerCase() };
}

function referenceIndex(entries) {
  const map = new Map();
  if (!Array.isArray(entries) || entries.length > REFERENCE_LIMIT) return map;
  for (const ref of entries) {
    if (typeof ref?.id !== 'string' || !/^[a-f0-9]{64}$/.test(ref.id)) continue;
    let clean = cleanFileReference(ref);
    if (clean && Object.hasOwn(ref, 'scriptExecutable')) {
      const child = cleanFileReference(ref.scriptExecutable);
      if (child && /\.vbs$/i.test(clean.path) && /\.exe$/i.test(child.path)) clean.scriptExecutable = child;
      else clean = null;
    }
    // 같은 등록에 기준을 둘 이상 주면 어떤 값을 신뢰할지 추정하지 않는다.
    map.set(ref.id, map.has(ref.id) ? null : clean);
  }
  return map;
}

async function compareReferences(options, pending) {
  if (!pending.length) return;
  const groups = new Map();
  for (const entry of pending) {
    const { ref } = entry;
    const key = JSON.stringify(ref);
    if (!groups.has(key)) groups.set(key, { ref, items: [] });
    groups.get(key).items.push(entry);
  }
  const list = [...groups.values()];
  const paired = list.some(group => group.ref.scriptExecutable);
  const body = paired ? compactScript(WINDOWS_SIGNATURES + WINDOWS_REFERENCES) : WINDOWS_REFERENCES;
  const descriptor = powershellCommand('startup-references', body);
  descriptor.input = JSON.stringify(list.map(group => group.ref));
  const timeLimit = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0 ? Math.min(options.timeoutMs, 5000) : 5000;
  const output = await readCommand({ ...options, timeoutMs: timeLimit }, descriptor);
  let states;
  if (output.ok) {
    try { states = JSON.parse(output.stdout); } catch { /* keep the original findings */ }
  }
  const validState = s => ['match', 'different', 'unavailable'].includes(s);
  const validResult = (result, i) => list[i].ref.scriptExecutable
    ? Array.isArray(result) && result.length === 2 && validState(result[0])
      && (result[0] === 'match' ? validState(result[1]) || result[1] === 'invalid-signature' : result[1] === 'unavailable')
    : validState(result);
  if (!Array.isArray(states) || states.length !== list.length || !states.every(validResult)) states = [];
  for (const [index, group] of list.entries()) {
    const [reference, child] = group.ref.scriptExecutable ? states[index] ?? ['unavailable', 'unavailable'] : [states[index] ?? 'unavailable', null];
    for (const { item, startupVbs, sameScript, childBound, requestedPair } of group.items) {
      item.reference = reference;
      if (child) item.scriptExecutableReference = child === 'invalid-signature' ? 'unavailable' : child;
      // 이전에 읽은 바이트와 이번 대조가 양립할 수 없으면 이전 파일의 서명도 함께 버린다.
      if (startupVbs && ((reference === 'match' && !sameScript) || reference === 'different')) {
        delete item.scriptExecutable;
        delete item.scriptExecutableReference;
        item.signature = 'unknown'; item.publisher = null;
        delete item.signatureScope;
        if (reference === 'match') {
          item.reference = 'unavailable';
          item.status = 'unknown'; item.reason = 'target-unresolved';
          item.message = STARTUP_UNKNOWN[item.reason];
          continue;
        }
      }
      if (reference === 'unavailable') {
        if (startupVbs && item.status === 'ok') {
          item.status = 'unknown'; item.reason = 'reference-unavailable';
          item.message = STARTUP_UNKNOWN[item.reason];
        }
        continue;
      }
      if (child === 'invalid-signature') {
        item.scriptExecutable = 'invalid-signature'; item.reason = null; item.status = 'risk';
      } else if (reference === 'different' || child === 'different') {
        item.reason = null; item.status = 'warn';
      } else if (item.scriptExecutable === 'missing') {
        item.reason = null; item.status = 'warn';
      } else if (requestedPair && !childBound) {
        item.status = 'unknown'; item.reason = 'script-reference-target-unresolved';
        item.message = STARTUP_UNKNOWN[item.reason];
        continue;
      } else if (startupVbs && (!item.scriptExecutable || item.scriptExecutable === 'unavailable')) {
        item.status = 'unknown'; item.reason = 'script-executable-unavailable';
        item.message = STARTUP_UNKNOWN[item.reason];
        continue;
      } else if (item.scriptExecutable === 'verified-signature' && child !== 'match'
          && (requestedPair || item.signature !== 'verified')) {
        item.status = 'unknown'; item.reason = 'script-executable-reference-unavailable';
      } else if (item.scriptExecutable === 'present' && child !== 'match') {
        item.reason = 'script-executable-unverified';
        item.status = 'unknown';
      } else { item.reason = null; item.status = 'ok'; }
      item.message = scriptExecutableMessage(item.scriptExecutable, item.status, item.signature, reference, item.scriptExecutableReference)
        || (reference === 'match' ? REFERENCE_MATCH : REFERENCE_DIFFERENT);
    }
  }
}

// trustedReferences에는 호출자가 출처를 확인한 {id, path, sha256}를 최대 64개 전달한다.
// 고정 VBS가 여는 프로그램에는 같은 형식의 scriptExecutable: {path, sha256}를 추가할 수 있다.
// 등록 ID와 현재 절대 경로가 정확히 일치하는 Windows 일반 파일만 비교한다.
// 원천별 status가 ok인 경우에만 이전 스냅숏에서 보이지 않은 항목을 새 등록으로 판단한다.
async function collectStartupAudit(options = {}) {
  const requested = options.platform ?? process.platform;
  const platform = ['win32', 'darwin'].includes(requested) ? requested : 'unsupported';
  const home = options.home ?? os.homedir();
  const macFolders = {
    'agent-user': path.posix.join(home, 'Library', 'LaunchAgents'),
    'agent-system': '/Library/LaunchAgents', 'daemon-system': '/Library/LaunchDaemons',
  };
  const ids = platform === 'win32' ? Object.keys(windowsScripts) : platform === 'darwin' ? Object.keys(macFolders) : [];
  const references = referenceIndex(platform === 'win32' ? options.trustedReferences : null);
  // 기존 주입 runner는 원천별 명령을 그대로 받는다. 묶음 경로도 명시해서 외부 셸 없이 시험할 수 있다.
  const nativeRunPromise = platform === 'win32' && !options.runner ? collectNativeStartupRun(options) : null;
  const group = platform === 'win32' && (options.batchWindowsSources ?? !options.runner)
    ? (nativeRunPromise
      ? nativeRunPromise.then(nativeRun => collectWindowsGroup(options, nativeRun ? folderGroupedIds : groupedIds))
      : collectWindowsGroup(options, groupedIds))
    : null;
  const results = await Promise.all(ids.map(async id => {
    let rows = [], reason;
    try {
      const nativeRun = nativeRunPromise && (id === 'run-user' || id === 'run-machine') ? await nativeRunPromise : null;
      const nativeResult = nativeRun?.[id] ?? null;
      const grouped = !nativeResult && group && id !== 'logon-tasks' ? await group : null;
      const result = nativeResult ?? grouped?.[id] ?? (platform === 'win32'
        ? await collectWindowsSource(options, id)
        : await collectMacSource(options, id, macFolders[id]));
      rows = result.rows; reason = result.reason;
    } catch { reason = 'invalid-output'; }
    const items = [], pending = [], seen = new Set();
    for (const row of rows) {
      const item = classifyStartupItem(platform, id, row, options);
      if (!item || seen.has(item.id)) { reason = 'partial'; continue; }
      seen.add(item.id);
      items.push(item);
      const ref = references.get(item.id);
      if (ref && ref.path === row.target && item.pathState === 'present' && !item.signatureScope) {
        const startupVbs = ['folder-user', 'folder-common'].includes(id) && /\.vbs$/i.test(row.target);
        if (startupVbs) {
          if (item.status === 'risk') continue;
          const sameScript = row.scriptDigest === ref.sha256;
          const requestedPair = !!ref.scriptExecutable;
          const childBound = requestedPair && sameScript && ['present', 'verified-signature'].includes(item.scriptExecutable)
            && ref.scriptExecutable.path === row.scriptExecutablePath;
          // 자식 경로가 달라도 등록된 스크립트 자체의 원본은 대조한다.
          pending.push({ item, ref: childBound ? ref : { path: ref.path, sha256: ref.sha256 },
            startupVbs, sameScript, requestedPair, childBound });
        } else if (!ref.scriptExecutable && item.status === 'unknown' && REFERENCE_REASONS.has(item.reason)) pending.push({ item, ref });
      }
    }
    const message = reason ? SOURCE_MESSAGES[reason] || SOURCE_MESSAGES.unavailable : '이 위치의 등록 항목을 확인했어요.';
    return { source: { id, status: reason ? 'unknown' : 'ok', reason: reason || null, location: locations[id], message }, items, pending };
  }));
  const items = results.flatMap(result => result.items);
  await compareReferences(options, results.flatMap(result => result.pending));
  return { platform, scope: startupScope(platform), sources: results.map(result => result.source), items, unknownReasons: startupUnknownCounts(items) };
}

module.exports = { collectStartupAudit, classifyStartupItem };
