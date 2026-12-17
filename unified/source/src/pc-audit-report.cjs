'use strict';
// 두 수집기가 공통으로 쓰는 읽기 경계. OS에서 읽은 원문과 오류 문구는 보고서에 싣지 않는다.
const { spawn } = require('node:child_process');
const { win32 } = require('node:path');

const DEFAULT_TIMEOUT = 20000;
const DEFAULT_BYTES = 1024 * 1024;
const failure = reason => ({ ok: false, reason });
const denied = /access (?:is )?denied|permission denied|operation not permitted|unauthorizedaccess|requires? (?:administrator|elevation|root)|0x80070005|액세스가 거부|권한이 없/iu;

// 사용자 폴더나 바뀐 환경 변수의 모듈이 같은 이름의 Windows 명령을 가리지 않도록 이 PowerShell의 기본 모듈 폴더만 쓴다.
// Windows PowerShell 5.1은 시작할 때 사용자 모듈 폴더를 다시 붙이므로 스크립트 첫 줄에서도 한 번 더 고정한다.
const SYSTEM_MODULES = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'Modules');
const MODULE_PATH_LINE = "$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')";

// body는 수집기 소스에 정의된 고정 스크립트다. 등록된 프로그램의 이름이나 명령줄을 여기에 끼워 넣지 않는다.
function powershellCommand(id, body, { viaStdin = false } = {}) {
  const script = [
    MODULE_PATH_LINE,
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
    'try {', body, '} catch {',
    '  $e = $_.Exception',
    "  if ($_.CategoryInfo.Category -in 'PermissionDenied','SecurityError') { exit 5 }",
    '  while ($e) {',
    '    if ($e -is [UnauthorizedAccessException] -or $e.HResult -in -2147024891,-2147217405) { exit 5 }',
    '    $e = $e.InnerException',
    '  }',
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\n');
  return {
    id, file: win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    // 긴 고정 수집기는 UTF-8 파이프로 보낸다. 진단 대상에서 읽은 값은 이 입력에 추가하지 않는다.
    args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', viaStdin
      ? '[Console]::InputEncoding = [Text.UTF8Encoding]::new($false); & ([ScriptBlock]::Create([Console]::In.ReadToEnd()))'
      : script],
    env: { PSModulePath: SYSTEM_MODULES },
    ...(viaStdin && { input: script }),
  };
}

// Windows 환경 변수 이름은 대소문자를 가리지 않는다. 바꿀 이름의 기존 값은 표기와 관계없이 지운다.
function commandEnvironment(overrides = {}) {
  const env = { ...process.env, LC_ALL: 'C', LANG: 'C' };
  for (const [name, value] of Object.entries(overrides)) {
    for (const key of Object.keys(env)) if (key.toUpperCase() === name.toUpperCase()) delete env[key];
    env[name] = value;
  }
  return env;
}

function runLocalCommand({ file, args, input, env }, { maxOutputBytes, signal }) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      shell: false, windowsHide: true, signal, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      env: commandEnvironment(env),
    });
    const stdout = [], stderr = [];
    let bytes = 0;
    function collect(buffer, chunks) {
      if (bytes > maxOutputBytes) return;
      bytes += buffer.length;
      if (bytes > maxOutputBytes) {
        child.kill();
        reject(Object.assign(new Error('output-limit'), { code: 'ENOBUFS' }));
      } else {
        chunks.push(buffer);
      }
    }
    child.stdout.on('data', buffer => collect(buffer, stdout));
    child.stderr.on('data', buffer => collect(buffer, stderr));
    child.once('error', reject);
    child.once('close', code => resolve({ code, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) }));
    if (child.stdin) {
      child.stdin.on('error', error => {
        // 프로세스가 먼저 끝나면 종료 코드 또는 시간 초과를 호출자에게 전달한다.
        if (error.code !== 'EPIPE') { child.kill(); reject(error); }
      });
      child.stdin.end(input, 'utf8');
    }
  });
}

function decode(value) {
  if (typeof value === 'string') {
    if (value.includes('\uFFFD') || !value.isWellFormed()) throw new Error('invalid-output');
    return value.replace(/^\uFEFF/, '');
  }
  const utf16 = value[0] === 255 && value[1] === 254 ? 'utf-16le'
    : value[0] === 254 && value[1] === 255 ? 'utf-16be' : 'utf-8';
  return new TextDecoder(utf16, { fatal: true }).decode(value);
}

function bounded(value, fallback, max) {
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, max) : fallback;
}

/** @internal runner({id,file,args,input?}, {timeoutMs,maxOutputBytes,signal}) returns {code,stdout,stderr}.
 * Time and the combined byte limit also apply to an injected runner. */
async function readCommand(options, descriptor) {
  const timeoutMs = bounded(options.timeoutMs, DEFAULT_TIMEOUT, 120000);
  const maxOutputBytes = bounded(options.maxOutputBytes, DEFAULT_BYTES, 8 * DEFAULT_BYTES);
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
        controller.abort();
      }, timeoutMs);
    });
    const run = options.runner || runLocalCommand;
    const result = await Promise.race([timeout, run(descriptor, { timeoutMs, maxOutputBytes, signal: controller.signal })]);
    if (!result || !Number.isInteger(result.code)) return failure('unavailable');
    const stdout = result.stdout ?? '', stderr = result.stderr ?? '';
    if (![stdout, stderr].every(x => typeof x === 'string' || x instanceof Uint8Array)) return failure('invalid-output');
    if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > maxOutputBytes) return failure('output-limit');
    // 5 is Windows ERROR_ACCESS_DENIED. Other utilities can assign that number a different meaning.
    if (result.code === 5 && win32.basename(descriptor.file).toLowerCase() === 'powershell.exe') return failure('permission');
    let out, err;
    try { out = decode(stdout); err = decode(stderr); } catch { return failure('invalid-output'); }
    if (!(descriptor.acceptExitCodes || [0]).includes(result.code)) {
      return failure(denied.test(err) || denied.test(out) ? 'permission' : 'unavailable');
    }
    return { ok: true, code: result.code, stdout: out, stderr: err };
  } catch (error) {
    if (controller.signal.aborted || error?.code === 'ETIMEDOUT') return failure('timeout');
    if (error?.code === 'ENOBUFS' || error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return failure('output-limit');
    if (['EACCES', 'EPERM'].includes(error?.code) || denied.test(error?.message || '')) return failure('permission');
    return failure('unavailable');
  } finally { clearTimeout(timer); }
}

const CHECKS = {
  firewall: ['방화벽', 'Windows 보안의 방화벽 및 네트워크 보호', '시스템 설정의 네트워크 > 방화벽', '자주 쓰는 네트워크에서 방화벽이 켜져 있는지 확인해 주세요.'],
  encryption: ['디스크 암호화', '설정의 개인정보 및 보안 > 장치 암호화 또는 BitLocker 관리', '시스템 설정의 개인정보 보호 및 보안 > FileVault', 'PC를 잃어버려도 다른 사람이 파일을 열 수 없도록 디스크 보호 상태를 확인해 주세요.'],
  updates: ['보안 업데이트', '설정의 Windows 업데이트', '시스템 설정의 일반 > 소프트웨어 업데이트', '기다리는 업데이트와 다시 시작해야 하는 항목이 있는지 확인해 주세요.'],
  ports: ['연결을 기다리는 프로그램', '리소스 모니터의 네트워크 > 수신 대기 포트', '시스템 설정의 일반 > 공유', '목록에 있는 프로그램이 다른 기기와 연결되어야 하는지 확인해 주세요.'],
  screenLock: ['화면 잠금', '설정의 계정 > 로그인 옵션과 화면 보호기 설정', '시스템 설정의 잠금 화면', '자리를 비운 뒤 다시 사용할 때 암호를 묻는지 확인해 주세요.'],
  sleep: ['자동 절전', '설정의 시스템 > 전원', '시스템 설정의 배터리 또는 에너지', '사용하지 않는 동안 언제 절전 상태가 되는지 확인해 주세요.'],
};
const SOURCES = {
  'run-user': 'Windows 시작 앱', 'run-machine': 'Windows 시작 앱',
  'folder-user': '내 시작프로그램 폴더', 'folder-common': '공용 시작프로그램 폴더',
  'logon-tasks': '작업 스케줄러의 로그온 작업',
  'agent-user': '내 계정의 LaunchAgents 폴더', 'agent-system': '공용 LaunchAgents 폴더',
  'daemon-system': '공용 LaunchDaemons 폴더',
};
const STATUSES = ['ok', 'warn', 'risk', 'unknown'];
const COUNT_KEY = { ok: 'safe', warn: 'caution', risk: 'needsAttention', unknown: 'unknown' };
const PRIORITY = { risk: 1, warn: 2, unknown: 3 };
const asStatus = value => STATUSES.includes(value) ? value : 'unknown';
const knownCheck = row => row && Object.hasOwn(CHECKS, row.id);
const knownSource = row => row && Object.hasOwn(SOURCES, row.id);
const endpoint = p => p?.protocol === 'tcp' && ['0.0.0.0', '::'].includes(p.address)
  && Number.isInteger(p.port) && p.port > 0 && p.port <= 65535;
const registration = x => typeof x?.id === 'string' && /^[a-f0-9]{64}$/.test(x.id) && Object.hasOwn(SOURCES, x.source);
const place = (id, platform) => CHECKS[id][platform === 'darwin' ? 2 : 1];

function summarize(checks, sources, items) {
  const counts = { safe: 0, caution: 0, needsAttention: 0, unknown: 0 };
  // 보안 설정과 시작 항목을 각각 한 건으로 센다. 읽지 못한 시작 위치는 따로 한 건으로 반영한다.
  for (const row of [...checks, ...items, ...sources.filter(s => s.status !== 'ok')]) {
    counts[COUNT_KEY[asStatus(row.status)]]++;
  }
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  let conclusion;
  if (counts.needsAttention) conclusion = `먼저 살펴볼 항목이 ${counts.needsAttention}건 있습니다.`;
  else if (counts.caution) conclusion = `설정을 한 번 확인하면 좋을 항목이 ${counts.caution}건 있습니다.`;
  else if (counts.unknown || !total) conclusion = '확인을 마치지 못해 이 PC의 상태를 모두 판단하기 어렵습니다.';
  else conclusion = '이번에 확인한 항목은 모두 양호합니다.';
  return { ...counts, total, conclusion };
}

function actionsFor(platform, checks, sources, items) {
  const actions = [];
  function add(id, status, title, instruction, location, count = 1) {
    actions.push({ id, priority: PRIORITY[status], status, title, instruction, location, count });
  }
  for (const { id, status } of checks) {
    if (platform !== 'unsupported' && status !== 'ok') {
      add(id, status, CHECKS[id][0] + ' 확인하기', CHECKS[id][3], place(id, platform));
    }
  }
  for (const source of sources) {
    if (source.status !== 'ok') {
      add('source-' + source.id, source.status, '시작 프로그램 목록 다시 확인하기', '이 위치의 항목을 모두 읽지 못했습니다. 직접 열어 등록된 항목을 확인해 주세요.', source.location);
    }
  }
  // 시작 항목이 수십 개여도 한 위치에서 같은 일을 여러 번 안내하지 않는다.
  const groups = new Map();
  for (const row of items) {
    const disabledProtection = row.protected && row.enabled === false && row.status === 'warn';
    if (!disabledProtection && (row.status === 'ok' || row.protected || row.impact === 'protected' || row.enabled === false)) continue;
    let topic = disabledProtection ? 'protected-disabled' : row.status === 'warn' && (row.pathState === 'missing' || row.scriptExecutable === 'missing') ? 'missing' : 'review';
    if (topic === 'review') {
      if (row.reference === 'different' || row.scriptExecutableReference === 'different') topic = 'version';
      else if (row.signature === 'invalid' || row.scriptExecutable === 'invalid-signature' || ['script-publisher-unverified','script-executable-unverified',
        'script-executable-reference-unavailable','script-executable-unavailable','script-reference-target-unresolved',
        'reference-unavailable','no-system-catalog-signature','no-embedded-signature'].includes(row.reason)) topic = 'original';
      else if (row.source === 'logon-tasks' && startupReason(row.reason).startsWith('com-')) topic = 'component';
      else if (row.source === 'logon-tasks' && ['relative-target','system-variable','task-environment-cache','indirect-target','launcher-identity-unavailable','dll-entrypoint-unchecked','dll-environment-cache','dll-environment-unchecked'].includes(row.reason)) topic = 'execution';
    }
    const key = [row.source, row.status, topic].join('-');
    const card = groups.get(key);
    if (card) card.count++;
    else groups.set(key, { row, topic, count: 1 });
  }
  for (const [key, { row, topic, count }] of groups) {
    const [title, instruction] = STARTUP_ACTIONS[topic];
    add('startup-' + key, row.status, title, instruction, row.location, count);
  }
  actions.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id, 'en'));
  actions.push({ id: 'account-security', priority: 4, status: 'info', title: '계정 보안 설정',
    instruction: '비밀번호 변경과 2단계 인증 설정은 사용하는 서비스의 계정 보안 화면에서 직접 해 주세요.',
    location: '사용하는 서비스의 계정 보안 설정', count: 0 });
  return actions;
}

const STARTUP_ACTIONS = {
  'protected-disabled': ['보호 프로그램의 시작 설정 확인하기', '로그인할 때 시작하지 않도록 설정되어 있습니다. 보호 프로그램에서 의도한 설정인지 확인해 주세요.'],
  missing: ['실행 파일이 사라진 시작 항목 확인하기', '앱을 지운 뒤 등록 정보만 남았을 수 있습니다. 이 항목이 어느 앱의 것인지 확인해 주세요.'],
  version: ['원본과 다른 파일의 버전 확인하기', '앱이 업데이트됐는지 살펴보고, 설치한 버전의 공식 원본과 대조해 주세요.'],
  original: ['시작 파일의 원본 확인하기', '직접 만든 파일은 보관한 원본과, 앱이 설치한 파일은 제작자가 배포한 같은 버전과 대조해 주세요.'],
  component: ['예약 작업의 구성 요소 확인하기', '작업을 실행하는 계정과 등록된 구성 요소를 확인해 주세요. 용도를 모르는 작업은 그대로 두세요.'],
  execution: ['예약 작업의 실행 경로 확인하기', '작업의 동작 탭에서 프로그램과 시작 위치를 살펴보세요. 기존 실행 기록이 있다면 실제로 사용한 경로와 대조해 주세요.'],
  review: ['시작 프로그램 확인하기', '어느 앱의 항목인지 확인해 주세요. 용도를 모르는 항목과 보안 프로그램은 그대로 두세요.'],
};

// 공유할 자료는 허용한 값만 새로 담는다. 수집기가 새 필드를 추가해도 앱 이름, 경로, 원문이 섞이지 않는다.
function sharedCheck(row) {
  const status = asStatus(row.status);
  const d = row.details || {}, details = {};
  const numeric = v => v === null || (Number.isSafeInteger(v) && v >= 0);
  for (const k of ['pending', 'ageDays', 'count', 'seconds']) {
    if (Object.hasOwn(d, k) && numeric(d[k])) details[k] = d[k];
  }
  if (typeof d.processMappingComplete === 'boolean') details.processMappingComplete = d.processMappingComplete;
  if (d.profiles && typeof d.profiles === 'object') {
    details.profiles = {};
    for (const key of ['Domain', 'Private', 'Public']) {
      if (typeof d.profiles[key] === 'boolean' || d.profiles[key] === null) details.profiles[key] = d.profiles[key];
    }
  }
  if (d.seconds && typeof d.seconds === 'object') {
    details.seconds = {};
    for (const key of ['ac', 'battery', 'ups']) if (numeric(d.seconds[key])) details.seconds[key] = d.seconds[key];
  }
  const reason = ['permission', 'timeout', 'output-limit', 'invalid-output', 'unavailable'].includes(row.reason) ? row.reason : null;
  const messages = { ok: '확인한 설정은 양호합니다.', warn: '설정을 한 번 확인해 주세요.', risk: '우선 확인이 필요합니다.', unknown: '설정을 확인하지 못했습니다.' };
  return { id: row.id, title: CHECKS[row.id][0], status, details, ...(reason && { reason }),
    message: reason === 'permission' ? '확인 불가(관리자 권한 필요)' : messages[status] };
}

// 진단 원문에서 온 경로, 명령줄, 오류 메시지가 공유용 건수의 키로 들어가지 않도록 한다.
const STARTUP_UNKNOWN = Object.freeze({
  'com-handler': '예약 작업이 사용할 구성 요소 파일을 확정하기 어렵습니다.',
  'com-context': '이 작업이 실행될 계정에서 어떤 구성 요소를 사용할지 확인하지 못했습니다.',
  'com-registration': '등록된 구성 요소가 가리키는 파일을 한 곳으로 확인하지 못했습니다.',
  'com-view': '32비트와 64비트 실행 환경에서 같은 구성 요소를 사용할지 확인하지 못했습니다.',
  'com-single-view': '두 실행 환경 중 한쪽에만 구성 요소가 등록되어 있습니다. 그 파일의 서명은 확인했습니다.',
  'com-delegated': '이 구성 요소에는 앱별 실행 설정이 등록돼 있습니다. 실제로 사용할 파일은 확인하지 못했습니다.',
  'system-variable': '예약 작업의 Windows 폴더를 기준으로 실행 파일을 확인하지 못했습니다.',
  'task-environment-cache': '현재 설정의 파일은 찾았지만 작업이 시작될 때도 같은 폴더를 사용하는지는 확인하지 못했습니다.',
  'other-variable': '이 작업을 실행하는 계정에서 사용할 경로를 확인하지 못했습니다.',
  'relative-target': '시작 위치에 따라 실행 파일의 경로가 달라질 수 있습니다.',
  'unsupported-action': '이 예약 작업에서 확인할 수 있는 실행 파일을 찾지 못했습니다.',
  'target-unresolved': '등록 정보만으로 실행 파일을 식별하지 못했습니다.',
  'path-unavailable': '이 위치에서 실행 파일의 상태를 확인하지 못했습니다.',
  'unsafe-path': '이 경로가 일반 로컬 파일 한 곳을 가리키는지 확인하지 못했습니다.',
  'nonlocal-path': '이 PC의 고정 디스크 밖에 있는 경로는 확인하지 않았습니다.',
  'path-access': '경로의 파일 정보를 읽을 권한이 없습니다.',
  'linked-path': '다른 위치로 연결되는 경로여서 대상 파일을 확인하지 않았습니다.',
  'indirect-target': '다른 파일이나 명령을 실행하는 항목이라 실제로 시작할 앱을 확인하지 못했습니다.',
  'launcher-identity-unavailable': '파일의 서명은 확인했지만, 이 파일이 다른 앱을 실행하는 도구인지는 알 수 없습니다. 등록 위치에서 어떤 앱이 시작되는지 살펴보세요.',
  'script-publisher-unverified': '로그인할 때 실행할 스크립트 파일은 찾았습니다. 이 파일의 게시자는 확인하지 못했습니다.',
  'script-executable-unverified': '스크립트가 지정한 실행 파일은 찾았습니다. 그 파일의 출처는 따로 확인해야 합니다.',
  'script-executable-unavailable': '스크립트가 열도록 지정한 프로그램의 파일 상태를 확인할 수 없습니다.',
  'script-executable-reference-unavailable': '실행 파일의 서명은 확인했지만 지정한 원본과 같은 파일인지는 대조하지 못했습니다.',
  'script-reference-target-unresolved': '시작 스크립트는 원본과 일치하지만 지정한 실행 파일과 연결되는지 확인하지 못했습니다.',
  'reference-unavailable': '지정한 원본과 이 파일을 대조하지 못했습니다.',
  'dll-entrypoint-unchecked': 'Windows 실행기와 등록된 구성 요소 파일의 서명은 확인했지만 지정된 함수가 있는지는 확인하지 못했습니다.',
  'dll-environment-cache': '현재 설정이 가리키는 파일에서 서명과 지정된 기능을 확인했습니다. 작업이 시작될 때도 같은 경로를 쓰는지는 확인하지 못했습니다.',
  'dll-environment-unchecked': '현재 설정이 가리키는 파일의 서명은 확인했습니다. 로그인할 때 사용할 경로와 그 파일에서 실행할 기능은 확인하지 못했습니다.',
  'no-embedded-signature': '파일 안에서 서명 인증서를 찾지 못했고 다른 서명 방식도 확인하지 못했습니다.',
  'no-system-catalog-signature': '파일과 Windows 기본 서명 목록에서 게시자를 확인하지 못했습니다.',
  'signature-trust': '이 PC의 인증서 정보로 서명을 신뢰할 수 있는지 확인하지 못했습니다.',
  'signature-access': '파일의 서명 정보를 읽을 권한이 없습니다.',
  'signature-busy': '다른 프로그램이 파일을 사용하고 있어 서명 정보를 읽지 못했습니다.',
  'signature-format': '이 파일 형식의 서명 여부를 확인하지 못했습니다.',
  'signature-budget': '파일 크기나 검사 시간의 한도에 도달해 서명 확인을 마치지 못했습니다.',
  'signature-unavailable': '파일의 서명 정보를 확인하지 못했습니다.',
  unspecified: '이 항목을 확인하지 못한 이유가 기록되지 않았습니다.',
});
function startupReason(reason, fallback = 'unspecified') {
  return typeof reason === 'string' && Object.hasOwn(STARTUP_UNKNOWN, reason) ? reason : fallback;
}

function startupUnknownMessage(reason, evidence, signedCurrentFile = false) {
  if (reason === 'task-environment-cache' && signedCurrentFile) {
    return '현재 설정이 가리키는 파일의 서명을 확인했습니다. 로그인할 때도 같은 경로를 쓸지는 확인할 수 없습니다.';
  }
  const message = STARTUP_UNKNOWN[reason];
  if (evidence && ['com-context', 'com-delegated', 'com-registration', 'com-view'].includes(reason)) {
    return `현재 등록에서 찾은 파일 ${evidence.verifiedViews}개의 서명을 확인했습니다. ${message}`;
  }
  return message;
}

// 등록 보기별로 확인한 파일 수만 공유한다. 인증서와 등록 정보는 보고서에 싣지 않는다.
function startupViewEvidence(source, reason, value) {
  if (source !== 'logon-tasks' || !['com-view', 'com-context', 'com-registration', 'com-single-view', 'com-delegated', 'com-views-signed', 'com-views-verified'].includes(reason) || !value) return null;
  const { registeredViews, verifiedViews } = value;
  if (![1, 2].includes(registeredViews) || ![1, 2].includes(verifiedViews) || verifiedViews > registeredViews) return null;
  const samePublisher = verifiedViews === 2 && value.samePublisher === true ? true : null;
  if (reason === 'com-views-verified' && !samePublisher) return null;
  if (reason === 'com-views-signed' && (verifiedViews !== 2 || value.samePublisher !== null)) return null;
  if (reason === 'com-single-view' && (registeredViews !== 1 || verifiedViews !== 1)) return null;
  return { registeredViews, verifiedViews, samePublisher };
}

// 이력은 같은 이름의 과거 작업과의 일치 정도만 나타낸다. 경로, 시간, 프로세스 번호는 담지 않는다.
function startupHistory(source, value) {
  return source === 'logon-tasks' && ['registered-path', 'executable-name', 'launcher-path', 'launcher-name'].includes(value) ? value : null;
}

const FILE_SIGNATURE_SCOPES = ['launcher', 'registered-library', 'current-environment-file'];

function scriptExecutableMessage(state, status, signature, reference, childReference) {
  if (!state) return null;
  if (status === 'risk' && signature === 'invalid') return '시작 스크립트의 서명이 맞지 않습니다. 실행하기 전에 원본을 확인해 주세요.';
  if (status === 'risk' && state === 'invalid-signature') return '시작 스크립트가 여는 프로그램의 서명이 맞지 않습니다. 실행하기 전에 배포 원본을 확인해 주세요.';
  if (status === 'warn' && state === 'missing') return '시작 스크립트는 있지만 그 안에 지정된 실행 파일을 찾지 못했습니다.';
  if (status === 'unknown' && state === 'unavailable') return STARTUP_UNKNOWN['script-executable-unavailable'];
  if (reference === 'different') return REFERENCE_DIFFERENT;
  if (reference === 'match' && childReference === 'different' && status === 'warn') {
    return '시작 스크립트는 원본과 일치하지만 그 스크립트가 여는 프로그램은 원본과 다릅니다. 설치한 버전을 확인해 주세요.';
  }
  if (reference === 'match' && childReference === 'match' && status === 'ok') {
    return '시작 스크립트와 그 안에 지정된 실행 파일이 각각 신뢰하는 원본과 일치합니다.';
  }
  if (state === 'verified-signature') {
    if (status === 'unknown' && reference === 'match' && childReference !== 'match') {
      return STARTUP_UNKNOWN['script-executable-reference-unavailable'];
    }
    if (status === 'ok' && reference === 'match') return '시작 스크립트는 신뢰하는 원본과 일치하고, 스크립트가 여는 프로그램의 서명도 확인했습니다.';
    if (status === 'ok' && signature === 'verified') return '시작 스크립트와 그 스크립트가 여는 프로그램의 서명을 모두 확인했습니다.';
    if (status === 'unknown') return '스크립트가 여는 프로그램의 서명은 확인했습니다. 시작 스크립트의 출처는 따로 확인해야 합니다.';
  }
  if (status === 'unknown' && state === 'present') {
    if (reference === 'match') return '시작 스크립트는 신뢰하는 원본과 일치합니다. 스크립트가 여는 프로그램의 출처는 따로 확인해야 합니다.';
    if (signature === 'verified') return STARTUP_UNKNOWN['script-executable-unverified'];
    return '시작 스크립트와 그 안에 지정된 실행 파일을 찾았습니다. 두 파일의 출처를 확인해 주세요.';
  }
  return null;
}

function sharedItem(row) {
  const impact = ['high', 'medium', 'low', 'protected'].includes(row.impact) ? row.impact : 'low';
  const pathState = ['present', 'missing'].includes(row.pathState) ? row.pathState : 'unknown';
  const protectedItem = row.protected === true || impact === 'protected';
  let reason = row.status === 'unknown' ? startupReason(row.reason) : null;
  const acrossViews = row.status === 'ok' && row.signature === 'verified' && row.signatureScope === 'registered-views';
  const viewReason = row.evidence?.samePublisher === true ? 'com-views-verified' : 'com-views-signed';
  const evidence = startupViewEvidence(row.source, acrossViews ? viewReason : reason, row.evidence);
  const history = startupHistory(row.source, row.history);
  const reference = ['match', 'different', 'unavailable'].includes(row.reference) ? row.reference : null;
  if (reason === 'script-reference-target-unresolved' && (reference !== 'match' || !['folder-user', 'folder-common'].includes(row.source))) {
    reason = 'target-unresolved';
  }
  const signedLibrary = row.source === 'logon-tasks' && pathState === 'present'
    && row.signatureScope === 'registered-library' && row.signature === 'verified';
  const entryVerified = signedLibrary && row.entryPoint === 'verified'
    && (row.status === 'ok' || reason === 'dll-environment-cache');
  if ((reason === 'dll-environment-cache' && !entryVerified) || (reason === 'dll-environment-unchecked' && !signedLibrary)) {
    reason = 'target-unresolved';
  }
  if (reason === 'com-single-view' && !evidence) reason = 'com-view';
  if (reason === 'task-environment-cache' && pathState !== 'present') reason = 'system-variable';
  const signedCurrentFile = row.source === 'logon-tasks' && pathState === 'present'
    && row.signatureScope === 'current-environment-file' && row.signature === 'verified';
  const scriptExecutable = pathState === 'present' && ['folder-user', 'folder-common'].includes(row.source)
    && (row.target == null || (typeof row.target === 'string' && /\.vbs$/i.test(row.target)))
    && ['present', 'missing', 'invalid-signature', 'verified-signature', 'unavailable'].includes(row.scriptExecutable) ? row.scriptExecutable : null;
  if (reason === 'script-executable-unavailable' && scriptExecutable !== 'unavailable'
      && !(pathState === 'present' && ['folder-user', 'folder-common'].includes(row.source) && reference === 'match' && !scriptExecutable)) reason = 'target-unresolved';
  if (reason === 'script-executable-unverified' && (scriptExecutable !== 'present' || (reference !== 'match' && row.signature !== 'verified'))) {
    reason = 'target-unresolved';
  }
  const childResultFitsStatus = (row.scriptExecutableReference === 'match' && row.status === 'ok')
    || (row.scriptExecutableReference === 'different' && row.status === 'warn')
    || (row.scriptExecutableReference === 'unavailable' && row.status === 'unknown');
  const childReference = childResultFitsStatus && ['present', 'verified-signature'].includes(scriptExecutable)
    && row.signature !== 'invalid' && reference === 'match' ? row.scriptExecutableReference : null;
  if (reason === 'script-executable-reference-unavailable' && (scriptExecutable !== 'verified-signature' || reference !== 'match' || childReference === 'match')) {
    reason = 'target-unresolved';
  }
  const sourceMessage = ['reference-unavailable', 'script-executable-unavailable'].includes(reason) || (reason === 'script-reference-target-unresolved' && reference === 'match')
    ? STARTUP_UNKNOWN[reason] : null;
  const scriptMessage = sourceMessage ?? scriptExecutableMessage(scriptExecutable, row.status, row.signature, reference, childReference);
  const message = scriptMessage ?? (reference === 'match' ? REFERENCE_MATCH : reference === 'different' ? REFERENCE_DIFFERENT
    : acrossViews && evidence ? verifiedViewsMessage(evidence) : reason ? startupUnknownMessage(reason, evidence, signedCurrentFile)
    : entryVerified ? DLL_ENTRY_VERIFIED
    : protectedItem && row.enabled === false ? '로그인할 때 시작하지 않도록 설정되어 있습니다. 보호 프로그램에서 현재 설정을 확인하세요.'
    : protectedItem ? '시스템 보호에 쓰이는 항목이므로 그대로 두세요.'
    : pathState === 'missing' ? '등록된 실행 파일을 찾지 못했습니다.' : '이 위치에서 시작 항목을 확인할 수 있습니다.');
  const scope = acrossViews && evidence ? 'registered-views'
    : FILE_SIGNATURE_SCOPES.includes(row.signatureScope) ? row.signatureScope : null;
  return { id: row.id, source: row.source, name: '시작 프로그램', target: null, publisher: null,
    status: asStatus(row.status), reason, ...(evidence && { evidence }), ...(history && { history }), ...(reference && { reference }),
    ...(scriptExecutable && scriptMessage && { scriptExecutable }), ...(childReference && { scriptExecutableReference: childReference }),
    ...(scope && { signatureScope: scope }), ...(entryVerified && { entryPoint: 'verified' }), impact, pathState, protected: protectedItem,
    signature: ['verified', 'unsigned', 'invalid'].includes(row.signature) ? row.signature : 'unknown',
    enabled: typeof row.enabled === 'boolean' ? row.enabled : null, location: SOURCES[row.source], message };
}

function sharedSource(row) {
  const status = asStatus(row.status);
  const reason = ['permission', 'visibility', 'timeout', 'output-limit', 'invalid-output', 'partial', 'unavailable'].includes(row.reason) ? row.reason : null;
  let message = status === 'ok' ? '시작 항목을 확인했습니다.' : '일부 또는 전체 목록을 확인하지 못했습니다.';
  if (reason === 'visibility') message = '현재 계정에서 볼 수 있는 작업만 확인했습니다.';
  if (reason === 'permission') message = '확인 불가(관리자 권한 필요)';
  return { id: row.id, status, location: SOURCES[row.id], message, ...(reason && { reason }) };
}

function startupScope(platform) {
  if (platform === 'darwin') return '내 계정과 공용 폴더의 LaunchAgents, 공용 LaunchDaemons를 확인합니다. 다른 로그인 항목은 시스템 설정의 일반에서 확인해 주세요.';
  if (platform === 'win32') return '시작 앱 등록, 시작프로그램 폴더, 로그온할 때 실행되는 예약 작업을 확인합니다.';
  return '이 운영체제에서는 확인할 수 없습니다.';
}

/** Build v1 from the two collector results. The caller owns snapshot storage; redaction is a share-time option. */
function buildAuditReport(security, startup, options = {}) {
  if (!security || !startup || security.platform !== startup.platform ||
      !['win32', 'darwin', 'unsupported'].includes(security.platform) ||
      ![security.checks, security.ports, startup.sources, startup.items].every(Array.isArray)) {
    throw new TypeError('같은 운영체제에서 수집한 보안 진단과 시작 프로그램 진단이 필요합니다.');
  }
  const platform = security.platform, redacted = options.redaction === true;
  const checks = security.checks.filter(knownCheck).map(row => redacted ? sharedCheck(row) : { ...row, status: asStatus(row.status) });
  const ports = [], sharedEndpoints = new Set();
  for (const row of security.ports.filter(endpoint)) {
    const key = row.address + '/' + row.port;
    if (redacted && sharedEndpoints.has(key)) continue;
    if (redacted) sharedEndpoints.add(key);
    ports.push(redacted
      ? { address: row.address, port: row.port, protocol: 'tcp', pid: null, process: null, risk: row.risk === true } : { ...row });
  }
  const sources = startup.sources.filter(knownSource).map(row => redacted ? sharedSource(row) : { ...row, status: asStatus(row.status) });
  const items = startup.items.filter(registration).map(row => {
    // 이전 v1 수집기는 스크립트의 원본과 다른 프로그램의 서명만으로 양호 판정을 내리기도 했다.
    if (row.status === 'ok' && ['folder-user', 'folder-common'].includes(row.source) && row.reference === 'match'
        && row.pathState === 'present' && row.scriptExecutable === 'verified-signature' && row.signature !== 'verified'
        && row.scriptExecutableReference !== 'match') {
      row = { ...row, status: 'unknown', reason: 'script-executable-reference-unavailable',
        message: STARTUP_UNKNOWN['script-executable-reference-unavailable'] };
    }
    const item = redacted ? sharedItem(row) : { ...row, status: asStatus(row.status) };
    // 예전 수집 결과에도 파일이 사라지기 전의 서명 범위가 남아 있을 수 있다.
    if (item.pathState !== 'present' && FILE_SIGNATURE_SCOPES.includes(item.signatureScope)) delete item.signatureScope;
    return item;
  });
  return {
    version: 1, platform, redacted, checkedAt: new Date((options.now || Date.now)()).toISOString(),
    summary: summarize(checks, sources, items), actions: actionsFor(platform, checks, sources, items),
    security: { checks, ports, portsComplete: security.portsComplete === true },
    startup: { scope: startupScope(platform), sources, items, unknownReasons: startupUnknownCounts(items),
      unknownByLoginSetting: unknownByLoginSetting(items) },
  };
}

/** Run both local, read-only collectors. A runner, clock and OS can be injected without invoking system tools. */
async function collectAuditReport(options = {}) {
  // 두 수집기 모두 이 파일의 명령 실행 경계를 쓰므로 실제 호출 때 불러온다.
  const { collectSecurityAudit } = require('./pc-security-audit.cjs');
  const { collectStartupAudit } = require('./pc-startup-audit.cjs');
  const [security, startup] = await Promise.all([collectSecurityAudit(options), collectStartupAudit(options)]);
  return buildAuditReport(security, startup, options);
}

/** Compare snapshots from the same PC and login. For limitedSources, "added" means first seen by this account. */
function diff(previousReport, currentReport) {
  const output = { comparable: false, startup: { comparedSources: [], limitedSources: [], skippedSources: [], added: [] },
    ports: { comparable: false, added: [] } };
  const valid = r => r?.version === 1 && ['win32', 'darwin'].includes(r.platform) && Array.isArray(r.startup?.sources)
    && Array.isArray(r.startup?.items) && Array.isArray(r.security?.ports);
  if (!valid(previousReport) || !valid(currentReport) || previousReport.platform !== currentReport.platform) return output;
  const before = previousReport.startup, after = currentReport.startup;
  const oldSources = new Map(before.sources.filter(knownSource).map(row => [row.id, row]));
  const registrationsIntact = before.items.every(registration) && after.items.every(registration);
  for (const source of after.sources.filter(knownSource)) {
    const old = oldSources.get(source.id);
    const limited = source.id === 'logon-tasks' && old?.status === 'unknown' && source.status === 'unknown'
      && old.reason === 'visibility' && source.reason === 'visibility';
    const ready = registrationsIntact && (limited || (old?.status === 'ok' && source.status === 'ok'));
    if (ready && limited) output.startup.limitedSources.push(source.id);
    (ready ? output.startup.comparedSources : output.startup.skippedSources).push(source.id);
  }
  const known = new Set(before.items.filter(registration).map(row => row.source + ':' + row.id));
  for (const row of after.items.filter(registration)) {
    const key = row.source + ':' + row.id;
    if (output.startup.comparedSources.includes(row.source) && !known.has(key)) {
      known.add(key);
      output.startup.added.push(row);
    }
  }
  output.ports.comparable = [previousReport, currentReport].every(r => r.security.portsComplete === true && r.security.ports.every(endpoint));
  if (output.ports.comparable) {
    const key = p => p.address + '/' + p.port;
    const seen = new Set(previousReport.security.ports.filter(endpoint).map(key));
    for (const p of currentReport.security.ports.filter(endpoint)) {
      if (!seen.has(key(p))) { seen.add(key(p)); output.ports.added.push(p); }
    }
  }
  output.comparable = output.ports.comparable || output.startup.comparedSources.length > 0;
  return output;
}

// 항목 하나를 가장 먼저 판정을 막은 원인 한 곳에만 센다. 원천 전체의 권한 제한은 sources에 따로 남는다.
function startupUnknownCounts(items) {
  const counts = {};
  for (const item of items) {
    if (item.status !== 'unknown') continue;
    const reason = startupReason(item.reason);
    counts[reason] = (counts[reason] || 0) + 1;
  }
  return counts;
}

// 등록된 로그인 조건의 켜짐과 꺼짐을 센다. 실제로 어느 사용자에게 적용되는지는 추정하지 않는다.
function unknownByLoginSetting(items) {
  const counts = { enabled: 0, disabled: 0, unconfirmed: 0 };
  for (const item of items) {
    if (item.status === 'unknown') counts[item.enabled === true ? 'enabled' : item.enabled === false ? 'disabled' : 'unconfirmed']++;
  }
  return counts;
}

const VERIFIED_VIEWS_MESSAGE = '32비트와 64비트 중 어느 쪽에서 시작해도 등록된 파일의 서명이 유효하고 게시자가 같습니다.';
function verifiedViewsMessage(evidence) {
  return evidence.samePublisher === true ? VERIFIED_VIEWS_MESSAGE :
    '두 실행 환경에 등록된 파일의 서명은 모두 유효합니다. 어느 게시자의 파일이 실행될지는 확인되지 않았습니다.';
}
const REFERENCE_MATCH = '등록된 파일이 신뢰하는 원본과 일치합니다.';
const REFERENCE_DIFFERENT = '등록된 파일이 신뢰하는 원본과 다릅니다. 업데이트된 버전인지 확인하세요.';
const DLL_ENTRY_VERIFIED = '등록된 실행기와 구성 요소 파일의 서명을 확인했고, 파일 안에서 작업에 지정된 기능을 찾았습니다.';

module.exports = { collectAuditReport, buildAuditReport, diff, readCommand, powershellCommand, commandEnvironment, startupScope,
  STARTUP_UNKNOWN, startupReason, startupUnknownMessage, startupUnknownCounts, startupViewEvidence, VERIFIED_VIEWS_MESSAGE,
  startupHistory, verifiedViewsMessage, scriptExecutableMessage, REFERENCE_MATCH, REFERENCE_DIFFERENT, DLL_ENTRY_VERIFIED };
