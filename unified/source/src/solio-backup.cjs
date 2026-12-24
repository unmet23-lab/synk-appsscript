'use strict';
// 솔리오 「백업·복구」(2026-11-20): 업무 백업 엔진의 입구다. 본체 프로세스에서만 돈다.
// 계약: experiences/solo-backup-rust/STAGE1_DESIGN.md 4.13 「솔리오에 잇기」, 꼴과 견본: experiences/solo-backup-rust/contract/solio/.
// 하는 일은 다섯이다.
//   1. 엔진이 있는지 본다. HKLM 제거 등록과 그 설치 폴더의 WorkBackupRun.exe가 둘 다 있어야 있음이다.
//   2. 엔진이 남긴 상태 파일 %APPDATA%\SynkWorkBackup\solio\status.json을 읽기만 한다. 아는 칸만 옮기고 나머지는 버린다.
//   3. 엔진이 없으면 엔진 피드를 직접 HTTPS로 받고, 설치 파일을 받아 쓰기·지우기를 막는 핸들을 쥔 채 크기·SHA-256·자체 서명을
//      확인한다. 그다음 setup 요청을 쓰고, 핸들을 쥔 채로 설치기를 관리자 권한으로 띄운다. 설치기가 끝날 때까지 핸들을 놓지 않는다.
//   4. 엔진이 있는데 이 사용자가 보호를 시작하지 않았으면 setup 요청만 쓰고 엔진 창을 연다.
//   5. 엔진 창은 열기 주소 synk-workbackup:open?topic=<낱말>로만 연다(고정 아홉 낱말).
//   6. 원클릭(11-23): run-now 요청을 쓰고 엔진의 요청 작업을 깨운다. 요청이 어디까지 갔는지와 결과를 방에 넘긴다(solio-oneclick.cjs).
// 넣지 않는 것: 공간 보고서(space.json)는 후보의 경로가 들어 있어 합계(드라이브 하나의 숫자와 묶음별 크기 · 개수)만 읽는다(solio-oneclick.cjs
// readSpace). 화면에 넘기는 값과 오류에는 경로, 파일 이름, 계정 주소를 넣지 않는다(4.13 「화면 쪽에 넘길 것」). 시험: desktop/tests/solio-backup.test.cjs.
// 실제 입구는 유호님 계정에만 보인다. 계정 번호 자체는 공개 저장소에 두지 않고 소금 친 SHA-256만 둔다.
// 모두에게 여는 날(2단계 노트북 시험 시작일)에 PREVIEW_ACCOUNTS 대신 열림으로 바꾼다.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
// Electron(BoringSSL)에는 BLAKE2b가 없다. minisign이 서명하는 BLAKE2b-512는 직접 셈한다(11-23 T30 실패의 원인)
const { createBlake2b512 } = require('./blake2b.cjs');
// 원클릭(11-23): run-now 요청 · 요청 작업 깨우기 · 결과 읽기 · 공간 보고서 합계(docs/디자인/솔리오_원클릭_20261123/PC앱_옮기기.md)
const oneclickFiles = require('./solio-oneclick.cjs');
// 한 몸(11-26, experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md): HOST_MIN 이상 엔진은 호스트를 띄워 방 안에 엔진 화면을 연다(door).
// 그 아래 판은 지금의 열기 주소 길과 setup 요청 · 취소 표식 길을 그대로 쓴다(4장 「넘어오는 길」)
const { hostCapable, compareVersion, runUpdateInstall, openEmergencyWindow, HOST_MIN } = require('./solio-backup-host.cjs');
const { readUninstallKeyAsync, nativeSession } = require('./pc-audit-native.cjs');

const FORMAT = 1;
const STATUS_MAX = 64 * 1024;
const FEED_MAX = 64 * 1024;
const SETUP_MAX = 512 * 1024 * 1024;
const FEED_URL = 'https://synk.im/desktop/releases/workbackup.json';
const FEED_AGE = 10 * 60 * 1000;
const CHECKING_AFTER = 2 * 60 * 60 * 1000;
const DOWNLOAD_FOR = 30 * 60 * 1000;
const STATES = Object.freeze(['safe', 'starting', 'attention', 'paused', 'off', 'not-set-up', 'moved', 'restore-only']);
const ATTENTION = Object.freeze(['status', 'folders', 'changes', 'devices', 'restore', 'space', 'signin', 'update']);
const OPEN_TOPICS = Object.freeze([...ATTENTION, 'move']);
/* 방 안의 엔진 화면에 넘기는 낱말: 엔진의 아홉 낱말과 방이 여는 화면 둘(설정 · 보호 시작). 옛 엔진에는 가까운 화면 낱말로 바꿔 연다 */
const VIEW_TOPICS = Object.freeze([...OPEN_TOPICS, 'settings', 'start']);
const OLD_TOPIC = Object.freeze({ settings: 'folders', start: 'status' });
const UPDATE_MAX = 16 * 1024;
const UPDATE_WAIT = 10 * 60000;
/* 「백업 창 따로 열기」가 방 안의 호스트가 창 잠금을 놓기를 기다리는 횟수와 사이(약 12초) */
const WINDOW_TRIES = 8, WINDOW_AGAIN = 1500;
const PROOF_RESULTS = Object.freeze(['passed', 'failed', 'incomplete', 'skipped']);
const STAGES = Object.freeze(['backup', 'check', 'proof', 'restore', 'move', 'setup', 'free', 'other']);
/* 공간 비우기 2판(계약 상태 파일 spaceFree): 엔진이 열지 않았거나 칸이 없는 엔진(0.7.0)은 unavailable이다 */
const SPACE_FREE = Object.freeze(['unavailable', 'off', 'on']);
const MODES = Object.freeze(['protect', 'move']);
const UNINSTALL_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SYNK 업무 백업';
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const HEX64 = /^[a-f0-9]{64}$/;
const REQUEST_NAME = /^[0-9]{13}-[a-z0-9]{8,32}\.json$/;
/* 요청 · 임시 파일 이름에 넣는 실행 표(8자). 실행마다 새로 만든다. 프로세스 번호는 Windows가 금방 다시 써서 쓰지 않는다(Opus 대체 설계 검토, 11-20) */
const runTag = () => crypto.randomBytes(4).toString('hex');
const SETUP_AGE = 30 * 60000;
/* 취소 표식(계약 README 「취소 표식」). 요청 이름에 .cancel을 붙인 것이고, 그 요청이 만료된 뒤 이름이 requests와 claimed에 없을 때만 지운다.
   요청이 사라진 뒤에는 종류를 알 수 없으므로 모든 표식에 긴 쪽 기한(다른 종류의 24시간 5분)을 쓴다(GPT 취소 표식 검수 GA4) */
const MARK_NAME = /^([0-9]{13})-[a-z0-9]{8,32}\.json\.cancel$/;
const MARK_AGE = 24 * 3600000 + 5 * 60000;
/* 남과 나누지 않고 여는 깃발(libuv UV_FS_O_EXLOCK). 쥔 동안 다른 실행은 그 파일을 지우지 못한다 */
const EXLOCK = process.platform === 'win32' ? (fs.constants.UV_FS_O_EXLOCK ?? 0x10000000) : 0;

// 엔진에 박힌 업데이트 공개 열쇠 둘(엔진 src-tauri/tauri.conf.json의 plugins.updater.pubkey · plugins.synkUpdate.recoveryPubkey).
// 시험이 엔진 설정과 같은지 본다.
const ENGINE_KEYS = Object.freeze([
  Object.freeze({ role: 'operating', pub: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEU0NTBEQzE4NkVENzA2QTkKUldTcEJ0ZHVHTnhRNU1TSjllZTBJZFRyNlZIVE1IR1l2YiswcFdFdEFNSXMvc3luaEJPZVpnb3MK' }),
  Object.freeze({ role: 'recovery', pub: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDREOUZENUU0RDhGREZCNkEKUldScSsvM1k1TldmVGRhdkk3QWJ2eHhKT3VlbFlJczZhOHN4bFBSUXY5ZmFjb2svQnkwUE9rcmcK' }),
]);

// sha256(PREVIEW_SALT + synk_user_id). 이 PC의 방문자 분석 볼 계정(viewers.json)에 있는 유호님 SYNK 계정이다(11-20).
const PREVIEW_SALT = 'SYNK-SOLIO-BACKUP-PREVIEW-v1:';
const PREVIEW_ACCOUNTS = Object.freeze(['1c9b96c34bc629877b01afa944a64ece23b5cd5d965ec84af4ca46c69d8bc424']);
// 포장된 판(설치본)에서 이 방을 여는가. PC 0.5.2는 GPT 검수의 P1(로그인이 바뀐 뒤 앞 로그인의 요청 · 엔진 계약의 취소 표식 대기)이
// 남아 꺼 두었다. 그 P1은 사슬 solio-backup-be-20261121 ~ -r3(5575c1275)에서 닫혀 다음 PC 판부터 켠다(11-21 검정 구 4단계 세션).
// 끄면 방이 보이지 않고(available:false) 누르기 · 열기는 NOT_AVAILABLE이다. 소스 실행은 늘 열린다. 끄고 켜는 것은 이 한 줄이다
const IN_RELEASE = true;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fault = code => Object.assign(new Error(code), { backupCode: code });
const iso = value => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function previewAllowed(account, list = PREVIEW_ACCOUNTS) {
  const id = account?.synk_user_id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) return false;
  return list.includes(crypto.createHash('sha256').update(PREVIEW_SALT + id).digest('hex'));
}

function statusPaths(env = process.env) {
  if (!env.APPDATA || !path.isAbsolute(env.APPDATA)) return null;
  const root = path.join(env.APPDATA, 'SynkWorkBackup'), solio = path.join(root, 'solio');
  return { root, solio, status: path.join(solio, 'status.json'), requests: path.join(solio, 'requests') };
}

/* 상태 파일 한 장을 아는 칸만으로 옮긴다. 모르는 칸은 버린다(4.13 「꼴 번호」). 꼴 번호가 크면 newer다 */
function normalizeStatus(value) {
  if (!isObject(value) || !Number.isSafeInteger(value.v) || value.v < 1) return { format: 'invalid' };
  if (value.v > FORMAT) return { format: 'newer' };
  const proof = isObject(value.proof) && iso(value.proof.at) && PROOF_RESULTS.includes(value.proof.result) ? { at: iso(value.proof.at), result: value.proof.result } : null;
  const job = isObject(value.job) && STAGES.includes(value.job.stage)
    ? { stage: value.job.stage, percent: Number.isFinite(value.job.percent) ? Math.max(0, Math.min(100, Math.round(value.job.percent))) : null } : null;
  const attention = Array.isArray(value.attention) ? ATTENTION.filter(word => value.attention.includes(word)) : [];
  return {
    format: 'ok',
    status: {
      engine: typeof value.engine === 'string' && VERSION.test(value.engine) ? value.engine : null,
      state: STATES.includes(value.state) ? value.state : 'unknown',
      lastBackupAt: iso(value.lastBackupAt),
      proof,
      attention,
      job,
      folders: count(value.folders),
      bytes: count(value.bytes),
      writer: value.writer === true,
      nextRunAt: iso(value.nextRunAt),
      spaceFree: SPACE_FREE.includes(value.spaceFree) ? value.spaceFree : 'unavailable',
      writtenAt: iso(value.writtenAt),
    },
  };
}

/* 읽기 전용으로 연다. 없으면 missing, 연결점 · 큰 파일 · 깨진 파일은 invalid다 */
async function readStatus(file, fsImpl = fsp) {
  if (!file) return { format: 'missing' };
  let stat;
  try { stat = await fsImpl.lstat(file); } catch (error) { return { format: error?.code === 'ENOENT' || error?.code === 'ENOTDIR' ? 'missing' : 'invalid' }; }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > STATUS_MAX) return { format: 'invalid' };
  let handle = null;
  try {
    // 담은 폴더(solio, SynkWorkBackup)가 연결점이면 읽지 않는다. 실제 경로가 같은지로 한 번에 본다(GPT 검수 GA5)
    const real = await fsImpl.realpath(file);
    if (path.resolve(real).toLowerCase() !== path.resolve(file).toLowerCase()) return { format: 'invalid' };
    // 확인한 뒤 바뀐 파일을 읽지 않게 연 핸들로 크기를 다시 보고, 상한 하나를 넘겨 읽지 않는다
    handle = await fsImpl.open(file, 'r');
    const opened = await handle.stat();
    if (!opened.isFile() || opened.size > STATUS_MAX) return { format: 'invalid' };
    const buffer = Buffer.alloc(STATUS_MAX + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > STATUS_MAX) return { format: 'invalid' };
    return normalizeStatus(JSON.parse(buffer.subarray(0, bytesRead).toString('utf8').replace(/^﻿/, '')));
  } catch { return { format: 'invalid' }; }
  finally { await handle?.close().catch(() => {}); }
}

/* 화면이 그릴 갈래 하나. 순서는 4.13 「엔진이 있는지」 → 「꼴 번호」 → 「솔리오의 판단」이다 */
function decideView({ platform = process.platform, engine, read, now = Date.now() }) {
  if (platform !== 'win32') return 'windows-only';
  const has = read?.format === 'ok' || read?.format === 'newer' || read?.format === 'invalid';
  // 엔진 확인 자체가 실패했으면(PowerShell 오류) 「없음」으로 치지 않는다. 깔린 엔진 위에 다시 받지 않게 한다
  if (engine?.error && !engine?.installed) return 'engine-unknown';
  if (!engine?.installed) return has ? 'engine-removed' : 'no-engine';
  if (read?.format === 'newer') return 'engine-newer';
  // 상태 파일이 있는데 읽지 못하면(깨짐 · 연결점 · 잠깐 잠김) 보호 시작이 아니다. 엔진 창에서 본다
  if (read?.format === 'invalid') return 'status-unreadable';
  if (read?.format !== 'ok') return 'needs-setup';
  const status = read.status;
  if (status.state === 'not-set-up' || status.state === 'restore-only') return 'needs-setup';
  const next = Date.parse(status.nextRunAt || '');
  if (Number.isFinite(next) && now - next > CHECKING_AFTER) return 'checking';
  return 'status';
}

/* ── 엔진 설치 확인: 64비트 HKLM의 제거 등록을 PowerShell로 읽는다. 키 이름은 환경 변수로 넘겨 명령 줄에 한글을 두지 않는다 ── */
const ENGINE_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
  "$k=[Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine','Registry64').OpenSubKey($env:SWB_UNINSTALL_KEY)",
  "if($k -eq $null){'{}';exit 0}",
  "@{loc=[string]$k.GetValue('InstallLocation');ver=[string]$k.GetValue('DisplayVersion')}|ConvertTo-Json -Compress",
].join(';');

function runPowerShell(script, { env = {}, timeout = 15000 } = {}) {
  return new Promise(resolve => {
    let child, out = '', done = false;
    const finish = value => { if (!done) { done = true; clearTimeout(timer); resolve(value); } };
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, ...env }, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { resolve(null); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch {} finish(null); }, timeout);
    child.stdout.on('data', chunk => { if (out.length < 65536) out += chunk; });
    child.once('error', () => finish(null));
    child.once('close', code => finish(code === 0 ? out : null));
  });
}

async function readEngine({ run = runPowerShell, fsImpl = fsp } = {}) {
  let out = null;
  if (run === runPowerShell && process.platform === 'win32') {
    const native = await readUninstallKeyAsync(UNINSTALL_KEY, { timeoutMs: 15000 });
    if (native && typeof native === 'object' && !Array.isArray(native)) out = JSON.stringify(native);
  }
  if (out == null) out = await run(ENGINE_SCRIPT, { env: { SWB_UNINSTALL_KEY: UNINSTALL_KEY } });
  if (out == null) return { installed: false, version: null, error: true };
  let value;
  try { value = JSON.parse(String(out).trim() || '{}'); } catch { return { installed: false, version: null, error: true }; }
  const loc = typeof value?.loc === 'string' ? value.loc.trim().replace(/^"(.*)"$/, '$1') : '';
  if (!loc || !path.win32.isAbsolute(loc)) return { installed: false, version: null };
  try {
    const stat = await fsImpl.stat(path.win32.join(loc, 'WorkBackupRun.exe'));
    if (!stat.isFile()) return { installed: false, version: null };
  } catch { return { installed: false, version: null }; }
  // 설치 폴더는 본체 안에서만 쓴다(호스트 · 업데이트 · 비상 창을 띄울 실행 파일). 방에 넘기는 값에는 넣지 않는다
  return { installed: true, version: typeof value.ver === 'string' && VERSION.test(value.ver) ? value.ver : null, location: loc };
}

/* 엔진 업데이터의 기록(%APPDATA%\SynkWorkBackup\update.json)에서 새 판 하나만 읽는다(엔진 update.rs 「update.json」).
   없거나 깨졌으면 null이다. 다른 칸은 읽지 않는다 */
async function readUpdateRecord(paths, fsImpl = fsp) {
  if (!paths?.root) return null;
  const file = path.join(paths.root, 'update.json');
  try {
    const stat = await fsImpl.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > UPDATE_MAX) return null;
    const value = JSON.parse(String(await fsImpl.readFile(file, 'utf8')).replace(/^﻿/, ''));
    return isObject(value) && typeof value.available === 'string' && VERSION.test(value.available) ? value.available : null;
  } catch { return null; }
}

/* ── minisign(Tauri 업데이터 서명) ── */
/* 공개 열쇠 글을 열쇠 번호(8바이트)와 Ed25519 열쇠(32바이트)로 나눈다. 꼴이 틀리면 던진다 */
function keyParts(pub) {
  const line = Buffer.from(pub, 'base64').toString('utf8').split('\n').map(l => l.trim()).find(l => l && !l.startsWith('untrusted comment:'));
  const raw = Buffer.from(line || '', 'base64');
  if (raw.length !== 42 || raw.toString('latin1', 0, 2) !== 'Ed') throw Error('not a minisign public key');
  return { id: raw.subarray(2, 10), raw: raw.subarray(10) };
}
const importKey = raw => crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
function publicKey(pub) {
  const { id, raw } = keyParts(pub);
  return { id, key: importKey(raw) };
}
/* 서명 글(base64)을 나눈다. 미리 해시하는 「ED」만 받는다(Tauri signer가 만드는 꼴). 아니면 null */
function parseSignature(signature) {
  if (typeof signature !== 'string' || signature.length > 4096 || !/^[A-Za-z0-9+/=]+$/.test(signature)) return null;
  const lines = Buffer.from(signature, 'base64').toString('utf8').split('\n').map(l => l.replace(/\r$/, ''));
  const commentAt = lines.findIndex(l => l.startsWith('trusted comment: '));
  if (commentAt < 2 || !lines[0].startsWith('untrusted comment:')) return null;
  const raw = Buffer.from(lines[1] || '', 'base64'), global = Buffer.from(lines[commentAt + 1] || '', 'base64');
  if (raw.length !== 74 || raw.toString('latin1', 0, 2) !== 'ED' || global.length !== 64) return null;
  const comment = lines[commentAt].slice('trusted comment: '.length);
  const fields = Object.fromEntries(comment.split('\t').map(f => { const i = f.indexOf(':'); return i > 0 ? [f.slice(0, i), f.slice(i + 1)] : [f, '']; }));
  return { keyId: raw.subarray(2, 10), value: raw.subarray(10), comment, fields, global };
}
/* 받은 파일의 BLAKE2b-512와 서명을 견준다. 맞는 열쇠의 역할(operating · recovery)이나 null.
   열쇠 번호가 맞는데 열쇠를 들이거나 서명을 견주는 일 자체가 던지면 VERIFY_ERROR다. 이 실행 환경이 그 셈을 못 하는 것이지
   파일이 틀린 것이 아니므로 「파일이 다르다」(null → VERIFY_FAILED)로 보이지 않게 한다(11-23 T30) */
function verifySignature(blake, parsed, keys = ENGINE_KEYS) {
  if (!parsed || !Buffer.isBuffer(blake)) return null;
  for (const entry of keys) {
    let parts;
    try { parts = keyParts(entry.pub); } catch { continue; }
    if (!parts.id.equals(parsed.keyId)) continue;
    let ok;
    try {
      const key = importKey(parts.raw);
      ok = crypto.verify(null, blake, key, parsed.value) && crypto.verify(null, Buffer.concat([parsed.value, Buffer.from(parsed.comment, 'utf8')]), key, parsed.global);
    } catch { throw fault('VERIFY_ERROR'); }
    if (ok) return entry.role;
  }
  return null;
}

/* ── 엔진 피드: Tauri 업데이터의 정적 JSON에 size · sha256 두 칸을 더한 꼴(설치 세션과 맞춤, 11-20) ── */
const setupName = version => `SynkWorkBackup-${version}-setup.exe`;
function validateFeed(value) {
  if (!isObject(value) || typeof value.version !== 'string' || !VERSION.test(value.version) || !isObject(value.platforms)) throw fault('FEED_INVALID');
  const version = value.version, entry = value.platforms['windows-x86_64-nsis'] || value.platforms['windows-x86_64'];
  if (!isObject(entry)) throw fault('FEED_INVALID');
  const url = `https://github.com/unmet23-lab/synk-policy/releases/download/workbackup-${version}/${setupName(version)}`;
  if (entry.url !== url) throw fault('FEED_INVALID');
  if (!Number.isSafeInteger(entry.size) || entry.size <= 0 || entry.size > SETUP_MAX || typeof entry.sha256 !== 'string' || !HEX64.test(entry.sha256)) throw fault('FEED_INVALID');
  const signature = parseSignature(entry.signature);
  if (!signature || signature.fields.version !== version || signature.fields.file !== setupName(version)) throw fault('FEED_INVALID');
  return { version, url, size: entry.size, sha256: entry.sha256, signature: entry.signature };
}

function requestHttps(url, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { signal, headers: { Accept: 'application/octet-stream, application/json', 'Accept-Encoding': 'identity', 'User-Agent': 'SYNK-Platform-Solio-Backup' } },
      response => resolve({ status: response.statusCode, headers: response.headers, body: response }));
    request.setTimeout(30000, () => request.destroy(fault('NETWORK')));
    request.on('error', reject);
  });
}
const discard = response => { try { response?.body?.destroy?.(); } catch {} };
/* 부호가 없는 오류에 부호를 붙인다. 네트워크(NETWORK)와 디스크(STORAGE)는 오류가 난 그 자리에서만 붙인다.
   그래서 나중에 부호 없이 올라온 오류는 네트워크 문제가 아니다(11-23 T30: 확인 단계의 오류가 「받지 못했습니다」로 보였다) */
const coded = (error, code) => (error?.backupCode ? error : Object.assign(fault(code), { cause: error }));
/* 피드는 넘겨주기를 따라가지 않는다. 설치 파일은 GitHub Releases가 주는 release-assets 한 곳만 따라간다 */
async function responseFor(url, { request, signal, artifact = false }) {
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (signal?.aborted) throw fault('CANCELLED');
    let response;
    try { response = await request(url, { signal }); } catch (error) { throw coded(error, 'NETWORK'); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers?.location; discard(response);
      if (!artifact || redirects === 3 || typeof location !== 'string') throw fault('UNTRUSTED_REDIRECT');
      let next; try { next = new URL(location, url); } catch { throw fault('UNTRUSTED_REDIRECT'); }
      if (next.protocol !== 'https:' || next.username || next.password || next.port || next.hostname !== 'release-assets.githubusercontent.com' || !next.pathname.startsWith('/github-production-release-asset/')) throw fault('UNTRUSTED_REDIRECT');
      url = next.href; continue;
    }
    if (response.status === 404 && !artifact) { discard(response); throw fault('FEED_MISSING'); }
    if (response.status !== 200) { discard(response); throw fault('NETWORK'); }
    const encoding = response.headers?.['content-encoding'];
    if (encoding && encoding !== 'identity') { discard(response); throw fault('NETWORK'); }
    return response;
  }
  throw fault('UNTRUSTED_REDIRECT');
}
async function fetchFeed({ request = requestHttps, signal } = {}) {
  const response = await responseFor(FEED_URL, { request, signal });
  const pieces = []; let size = 0;
  try { for await (const piece of response.body) { const chunk = Buffer.from(piece); size += chunk.length; if (size > FEED_MAX) throw fault('FEED_INVALID'); pieces.push(chunk); } }
  catch (error) { throw coded(error, 'NETWORK'); }
  finally { discard(response); }
  let value; try { value = JSON.parse(Buffer.concat(pieces).toString('utf8')); } catch { throw fault('FEED_INVALID'); }
  return validateFeed(value);
}

/* ── setup 요청 파일: 임시 이름에 쓰고 꼴이 맞는 이름으로 바꿔 넣는다(엔진은 꼴이 맞는 보통 파일만 읽는다) ── */
async function realDirectory(dir, fsImpl) {
  const stat = await fsImpl.lstat(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw fault('STORAGE');
}
async function writeSetupRequest({ paths, mode, hint = null, now = Date.now(), random = () => crypto.randomBytes(8).toString('hex'), owner = runTag(), fsImpl = fsp, fsSync = fs, stillCurrent = () => true, onPlaced = () => {} }) {
  if (!paths || !MODES.includes(mode)) throw fault('INVALID');
  await fsImpl.mkdir(paths.requests, { recursive: true });
  for (const dir of [paths.root, paths.solio, paths.requests]) await realDirectory(dir, fsImpl);
  const body = { v: FORMAT, kind: 'setup', mode };
  // 엔진은 254자 이하 · @ 하나인 주소 꼴만 받는다. 다른 값은 넣지 않는다
  if (typeof hint === 'string' && hint.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint)) body.hint = hint;
  // 이름에 실행 표(8자)를 넣는다. 같은 요청 폴더를 쓰는 다른 실행(설치본과 소스 실행)의 치우기가 살아 있는 실행의 요청을 지우지 않게 한다(GPT 열째 GA1)
  const name = `${String(Math.trunc(now)).padStart(13, '0')}-${owner}${random()}.json`;
  if (!REQUEST_NAME.test(name)) throw fault('INVALID');
  const temp = path.join(paths.requests, `.${owner}${random()}.tmp`), file = path.join(paths.requests, name);
  // 임시 이름에 쓰고, 로그인 확인과 엔진이 읽는 이름으로 바꾸기를 한 번에 동기로 한다. 본체의 로그인 상태는 같은 스레드에서만 바뀌므로
  // 그 사이에 로그인이 바뀔 수 없다(GPT 다섯째 · 여섯째 · 일곱째 검수의 로그인 바뀜). 임시 이름(점으로 시작)은 엔진이 읽지 않는다
  try {
    // 비동기 폴더 확인과 쓰기 사이에 연결점으로 바뀌지 않았는지 같은 동기 구간에서 한 번 더 본다(Opus 대체 설계 검토 P3)
    for (const dir of [paths.root, paths.solio, paths.requests]) { const stat = fsSync.lstatSync(dir); if (!stat.isDirectory() || stat.isSymbolicLink()) throw fault('STORAGE'); }
    fsSync.writeFileSync(temp, JSON.stringify(body), { flag: 'wx' });
    if (!stillCurrent()) throw fault('ACCOUNT_CHANGED');
    fsSync.renameSync(temp, file);
    onPlaced(file);
  } catch (error) { try { fsSync.unlinkSync(temp); } catch {} throw error?.backupCode ? error : fault('STORAGE'); }
  return name;
}

/* ── 받은 설치 파일을 쥐고 띄우는 PowerShell 하나. 읽기 공유만 남긴 핸들(CreateFileW의 FILE_SHARE_READ)이라
     다른 프로그램은 그동안 이 파일을 쓰거나 이름을 바꾸거나 지우지 못한다. 읽기는 되므로 본체가 같은 바이트를 확인하고,
     셸도 같은 파일로 설치기를 띄운다. 공유 0이면 셸이 열지 못해 띄울 수 없다(엔진 업데이터와 같은 공유, 4.10) ── */
const HOLDER_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  // 경로에 한글이 있어도 깨지지 않게 UTF-8로 내보낸다(GPT 다시 검수 GA1). 본체도 UTF-8로 읽는다
  '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
  "try{$h=[IO.File]::Open($env:SWB_SETUP,'Open','Read','Read')}catch{[Console]::Out.WriteLine('LOCKFAIL');exit 3}",
  // 쥔 핸들이 실제로 가리키는 파일의 경로(GetFinalPathNameByHandleW)를 알린다. 본체가 받은 경로와 같을 때만 확인을 잇는다(GPT 검수 GA1).
  // C# 선언은 따옴표가 들어 있어 명령 줄 대신 환경 변수로 넘긴다
  "try{$t=Add-Type -MemberDefinition $env:SWB_FINAL_SIG -Name SwbFinal -Namespace SynkSolio -PassThru;$b=New-Object System.Text.StringBuilder 1024;$n=$t::GetFinalPathNameByHandleW($h.SafeFileHandle,$b,1024,0)}catch{$n=0}",
  "if($n -eq 0 -or $n -ge 1024){[Console]::Out.WriteLine('LOCKFAIL');$h.Dispose();exit 3}",
  // 쥔 핸들로 직접 SHA-256을 셈해 함께 알린다. 본체는 이 값 · 자기가 읽은 값 · 피드 값이 모두 같을 때만 잇는다.
  // 그래서 서명을 확인한 바이트가 쥔 바이트라는 것이 경로 글자와 상관없이 선다(Fable 설계 재검토 11-20)
  "try{$sha=[Security.Cryptography.SHA256]::Create();$hex=([BitConverter]::ToString($sha.ComputeHash($h))).Replace('-','').ToLower()}catch{[Console]::Out.WriteLine('LOCKFAIL');$h.Dispose();exit 3}",
  "[Console]::Out.WriteLine('LOCKED '+$hex+' '+$b.ToString())",
  '$c=[Console]::In.ReadLine()',
  "if($c -ne 'RUN' -and $c -ne 'RUNOLD'){$h.Dispose();exit 0}",
  // RUN: 설치 창 없이 깐다(/S). 끝나도 창을 열지 않는다. 호스트가 있는 엔진은 솔리오가 방 안에 첫 시작 화면을 연다(SOLIO_ONE_CLIENT.md 3.1).
  // RUNOLD: 피드가 아직 호스트 없는 판(HOST_MIN 미만)이면 예전처럼 /P /R로 깔고, 끝나면 엔진 창이 setup 요청을 받는다(GPT workbackup-solio-one-be-20261127 A4)
  "if($c -eq 'RUN'){$a=@('/S')}else{$a=@('/P','/R')}",
  "try{$p=Start-Process -FilePath $env:SWB_SETUP -ArgumentList $a -Verb RunAs -PassThru}catch{[Console]::Out.WriteLine('DECLINED');$h.Dispose();exit 4}",
  "[Console]::Out.WriteLine('STARTED')",
  '$p.WaitForExit()',
  "[Console]::Out.WriteLine('EXIT '+$p.ExitCode)",
  '$h.Dispose()',
].join(';');

const FINAL_SIG = '[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern uint GetFinalPathNameByHandleW(Microsoft.Win32.SafeHandles.SafeFileHandle h, System.Text.StringBuilder b, uint n, uint f);';
/* \\?\C:\a\b 꼴만 걷고 글자 그대로 견준다. 대소문자를 가리는 폴더에서 다른 폴더가 같다고 나오지 않게 대소문자는 접지 않는다.
   두 쪽 모두 GetFinalPathNameByHandleW(libuv의 realpath도 같다)가 낸 디스크의 글자라 같은 파일이면 글자도 같다(GPT 다시 검수 GA2). 드라이브 글자만 접는다 */
const samePath = (a, b) => {
  const norm = value => path.resolve(String(value || '').replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '')).replace(/^[a-z]:/, d => d.toUpperCase());
  return !!a && !!b && norm(a) === norm(b);
};

async function holdNativeSetup(session, file, timeout) {
  let held;
  try {
    held = await session.callAsync({cmd: 'winlock_acquire', kind: 'setup', path: path.resolve(file)}, {timeoutMs: timeout});
  } catch (error) {
    if (session.required) throw error;
    throw fault('LOCK_FAILED');
  }
  if (!held.ok) throw fault('LOCK_FAILED');
  const {token, sha256, finalPath} = held;
  let released = false, running = null;
  function close() {
    if (!released) {
      session.call({cmd: 'winlock_release', token});
      released = true;
    }
  }
  async function launch(onStarted, quiet) {
    try {
      if (!samePath(file, finalPath)) return {outcome: 'gone'};
      const start = await session.callAsync({cmd: 'winlock_setup_start', token, path: finalPath, quiet});
      if (start.outcome === 'declined') return {outcome: 'declined'};
      if (start.outcome !== 'started') return {outcome: 'gone'};
      try { onStarted(); } catch {}
      const end = await session.callAsync({cmd: 'winlock_setup_wait', token});
      return end.ok ? {outcome: 'exited', code: end.code} : {outcome: 'gone'};
    } catch (error) {
      if (session.required) throw error;
      return {outcome: 'gone'};
    } finally { close(); }
  }
  return {
    sha256, finalPath,
    async release() {
      close();
      if (running) await running;
    },
    async run(onStarted = () => {}, {quiet = true} = {}) {
      if (released || running) return {outcome: 'gone'};
      running = launch(onStarted, quiet);
      return running;
    },
  };
}

async function holdSetup(file, { spawnImpl = spawn, timeout = 30000 } = {}) {
  const session = spawnImpl === spawn && nativeSession();
  if (session) return holdNativeSetup(session, file, timeout);
  return new Promise((resolve, reject) => {
    let child, buffer = '', locked = false, settled = false;
    const waiters = [], lines = [];
    const deliver = () => { while (waiters.length && lines.length) waiters.shift()(lines.shift()); };
    const fail = code => { if (!settled) { settled = true; clearTimeout(timer); reject(fault(code)); } };
    try {
      child = spawnImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', HOLDER_SCRIPT], { env: { ...process.env, SWB_SETUP: file, SWB_FINAL_SIG: FINAL_SIG }, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch { reject(fault('LOCK_FAILED')); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch {} fail('LOCK_FAILED'); }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
        if (!locked) {
          const got = /^LOCKED ([a-f0-9]{64}) (.+)$/.exec(line);
          if (got) { holder.sha256 = got[1]; holder.finalPath = got[2]; locked = true; settled = true; clearTimeout(timer); resolve(holder); }
          else if (line === 'LOCKFAIL') fail('LOCK_FAILED');
          continue;
        }
        lines.push(line); deliver();
      }
    });
    child.once('error', () => { fail('LOCK_FAILED'); lines.push('GONE'); deliver(); });
    child.once('close', () => { fail('LOCK_FAILED'); lines.push('GONE'); deliver(); });
    const next = () => new Promise(ok => { waiters.push(ok); deliver(); });
    const holder = {
      /* 놓으라고 알리고, PowerShell이 끝나 핸들이 닫힐 때까지 기다린다(5초까지) */
      release() {
        try { child.stdin.end('QUIT\n'); } catch {}
        return new Promise(ok => {
          if (child.exitCode !== null || child.signalCode !== null) { ok(); return; }
          const t = setTimeout(ok, 5000);
          child.once('close', () => { clearTimeout(t); ok(); });
        });
      },
      /* 띄우고 끝날 때까지 기다린다. declined · started 뒤 exit, 또는 gone. quiet가 false면 예전 판의 /P /R로 띄운다 */
      async run(onStarted = () => {}, { quiet = true } = {}) {
        try { child.stdin.write(quiet === false ? 'RUNOLD\n' : 'RUN\n'); } catch { return { outcome: 'gone' }; }
        const first = await next();
        if (first === 'DECLINED') return { outcome: 'declined' };
        if (first !== 'STARTED') return { outcome: 'gone' };
        try { onStarted(); } catch {}
        const last = await next();
        const match = /^EXIT\s*(-?\d*)$/.exec(last || '');
        return match ? { outcome: 'exited', code: match[1] === '' ? null : Number(match[1]) } : { outcome: 'gone' };
      },
    };
  });
}

/* 쥔 파일을 읽어 크기 · SHA-256 · BLAKE2b-512를 낸다(본체의 읽기는 쥔 핸들의 읽기 공유 안에서 열린다) */
async function digestFile(file, limit, fsImpl = fs) {
  const stat = await fsImpl.promises.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw fault('VERIFY_FAILED');
  const sha = crypto.createHash('sha256'), blake = createBlake2b512();
  let size = 0;
  for await (const chunk of fsImpl.createReadStream(file)) { size += chunk.length; if (size > limit) throw fault('VERIFY_FAILED'); sha.update(chunk); blake.update(chunk); }
  return { size, sha256: sha.digest('hex'), blake: blake.digest() };
}

/* 누름이 실패했을 때 화면에 넘길 부호. 부호가 있으면 그대로다. 없으면 실패한 일(step)로 가른다.
   네트워크 오류는 받는 자리에서 NETWORK가 붙어 오므로, 여기서 부호 없는 오류를 NETWORK로 접지 않는다(11-23 T30).
   디스크 오류는 Node가 붙이는 syscall · code로 안다 */
function failureCode(error, step) {
  if (typeof error?.backupCode === 'string') return error.backupCode;
  const disk = typeof error?.syscall === 'string' && typeof error?.code === 'string';
  switch (step) {
    case 'prepare': case 'download': return disk ? 'STORAGE' : 'UNEXPECTED';
    case 'hold': return 'LOCK_FAILED';
    // 받은 파일을 읽지 못함(백신이 쥠 따위)과 확인하는 셈 자체가 실패함(이 실행 환경에 없는 셈 따위)을 가른다
    case 'verify': return disk ? 'READ_FAILED' : 'VERIFY_ERROR';
    case 'request': return 'REQUEST_FAILED';
    case 'install-request': return 'INSTALL_REQUEST_FAILED';
    default: return 'UNEXPECTED';
  }
}

async function download({ feed, file, request, signal, onProgress }) {
  const response = await responseFor(feed.url, { request, signal, artifact: true });
  const length = Number(response.headers?.['content-length']);
  if (Number.isFinite(length) && length !== feed.size) { discard(response); throw fault('VERIFY_FAILED'); }
  const out = fs.createWriteStream(file, { flags: 'wx' });
  // 쓰기 스트림의 오류와 닫힘을 만들 때부터 적는다. 받기가 끝나기 전에 이미 오류로 닫혔어도 아래 기다림이 놓치지 않는다(GPT -c GA1)
  let outError = null;
  out.on('error', error => { outError = outError || error; });
  const outClosed = new Promise(resolve => out.once('close', resolve));
  let size = 0, shown = -1;
  try {
    await new Promise((resolve, reject) => {
      out.once('error', error => reject(coded(error, 'STORAGE')));
      response.body.once('error', error => reject(coded(error, 'NETWORK')));
      response.body.on('data', chunk => {
        size += chunk.length;
        if (size > feed.size) { reject(fault('VERIFY_FAILED')); return; }
        if (!out.write(chunk)) { response.body.pause(); out.once('drain', () => response.body.resume()); }
        const percent = Math.floor(size * 100 / feed.size);
        if (percent !== shown) { shown = percent; onProgress(percent); }
      });
      response.body.once('end', resolve);
    });
  } catch (error) {
    discard(response);
    out.destroy();
    throw error;
  }
  discard(response);
  // 마지막 쓰기의 오류(디스크 가득 참 따위)를 놓치지 않는다(GPT 검수 GA6)
  // 파일을 닫을 때의 오류까지 기다린다. end의 콜백은 닫기 전(finish)에 불려 닫기 실패를 놓친다(GPT GA3)
  if (!out.destroyed) out.end();
  await outClosed;
  if (outError) throw coded(outError, 'STORAGE');
  if (size !== feed.size) throw fault('VERIFY_FAILED');
}

function createSolioBackup({
  platform = process.platform, env = process.env, cacheRoot, now = Date.now,
  run = runPowerShell, request = requestHttps, hold = holdSetup, openExternal = async () => {},
  fsImpl = fs, keys = ENGINE_KEYS, previewAccounts = PREVIEW_ACCOUNTS, packaged = false, inRelease = IN_RELEASE, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
  tag = runTag(), appUpdate = null, pcDrives = () => null, door = null, launch = spawn, updateWaitMs = 3000, windowSettleMs = 1500,
} = {}) {
  const paths = statusPaths(env);
  // 엔진이 있는지는 어디에도 기억해 두지 않는다. 방의 표시 · 누르기 · 열기 · 설치기 띄우기가 모두 그때마다 새로 확인하고 제 답만 쓴다.
  // 그래서 확인들이 끝나는 차례가 어떻든 옛 답이 보이거나 쓰이는 일이 없다(GPT 셋째 ~ 여덟째 검수의 캐시 경합을 설계로 없앰, 11-20).
  // 확인이 실패하면 방은 「확인하지 못함」을 보이고, 누르기 · 열기는 아무것도 띄우지 않는다
  let feedState = { state: 'unknown', version: null, at: 0, code: null }, feedLoading = null;
  let install = { phase: 'idle', progress: 0, code: null, mode: null };
  let busy = null, mode = null, swept = false;
  /* 지금 누름이 하는 일(feed · prepare · download · hold · verify · request · install). 부호 없는 오류를 이 일로 가른다(failureCode) */
  let step = null;

  const allowed = account => (!packaged || inRelease === true) && previewAllowed(account, previewAccounts);
  /* 지금 엔진 확인 하나. 실패하면 error를 그대로 돌려줘 「깔려 있지 않음」과 가른다(GPT 다시 검수 GA5) */
  async function engineFresh() {
    if (platform !== 'win32') return { installed: false, version: null };
    return readEngine({ run, fsImpl: fsImpl.promises });
  }
  function refreshFeed(force = false) {
    if (feedLoading || (!force && feedState.state !== 'unknown' && now() - feedState.at < FEED_AGE)) return feedLoading;
    const signal = AbortSignal.timeout(30000);
    feedLoading = fetchFeed({ request, signal })
      .then(feed => { feedState = { state: 'available', version: feed.version, at: now(), code: null }; return feed; })
      .catch(error => {
        // 받기의 부호(NETWORK · UNTRUSTED_REDIRECT · FEED_*)를 그대로 둔다. 기한 초과로 끊겼으면 NETWORK다(설계 검토 H5)
        const code = signal.aborted && (!error?.backupCode || error.backupCode === 'CANCELLED') ? 'NETWORK' : (error?.backupCode || 'UNEXPECTED');
        feedState = { state: code === 'FEED_MISSING' ? 'missing' : code === 'FEED_INVALID' ? 'invalid' : 'error', version: null, at: now(), code };
        return null;
      })
      .finally(() => { feedLoading = null; });
    return feedLoading;
  }

  async function state(given = null) {
    const [eng, read] = await Promise.all([given ? Promise.resolve(given) : engineFresh(), platform === 'win32' ? readStatus(paths?.status, fsImpl.promises) : Promise.resolve({ format: 'missing' })]);
    return { engine: eng, read, view: decideView({ platform, engine: eng, read, now: now() }) };
  }

  /* options.forceFeed: 설정 방의 「지금 확인」. 10분 쉼을 건너뛰고 피드를 새로 읽은 뒤 그 판으로 답한다(2026-12-06) */
  async function snapshot(account, options = {}) {
    if (!allowed(account)) return { ok: true, available: false };
    sweepRequests();
    // 강제 확인은 네트워크 응답 뒤에 상태 파일을 읽어야, 기다리는 사이 다른 스냅숏이 감지한 실행 중 백업(lastJob)을 덮어쓰지 않는다(GA5).
    // 설치 실행 중(busy)이 아니면 opened · done · error가 남은 뒤에도 피드를 다시 읽는다(GA3)
    if (options?.forceFeed === true && !busy && platform === 'win32') await refreshFeed(true);
    const { engine: eng, read, view } = await state();
    // 엔진이 있어도 피드를 10분마다 본다. 업데이트 카드는 엔진 기록(update.json)이 없으면 피드의 판을 쓴다(SOLIO_ONE_CLIENT.md 3.2)
    if (options?.forceFeed !== true && !busy && view !== 'windows-only') void refreshFeed();
    const status = read.format === 'ok' ? read.status : null;
    lastJob = !!status?.job;
    const ready = oneClickReady(view, status);
    const host = !!eng?.installed && hostCapable(eng?.version);
    // 엔진이 없어졌거나 호스트가 없는 판으로 바뀌었으면 방 안의 화면을 닫는다
    if (door && !host && !eng?.error) { try { if (door.state().open || door.state().host !== 'idle') door.reset(); } catch {} }
    const updateInfo = await updateCard(eng);
    return {
      ok: true, available: true, view, now: new Date(now()).toISOString(),
      engine: { installed: !!eng?.installed, version: eng?.version || null, host },
      status,
      // checking: 백그라운드 피드 조회가 돌고 있음을 알린다(만료된 캐시에서 설정을 열어도 새 피드 도착까지 폴링할 수 있다, r2 GA2)
      feed: { state: feedState.state, version: feedState.version, checking: Boolean(feedLoading) },
      install: { ...install },
      // 방 안의 엔진 화면(호스트 · 화면 파일)과 업데이트 카드. 경로는 넣지 않는다
      room: door && host ? roomWords() : null,
      update: updateInfo,
      // 원클릭 판의 값. 보호 중일 때만 공간 보고서를 읽는다. 앞 누름은 누른 계정에만 보인다
      oneclick: await oneClickSnapshot(account),
      space: ready ? await readSpaceSummary() : null,
      app: ready ? appUpdateWords() : null,
    };
  }

  /* ── 원클릭(11-23). 보호 중(상태 파일이 safe · starting · attention이고 이 PC가 백업을 쓰는 기기)일 때만 누를 수 있다.
     엔진은 멈춤(paused) · 꺼짐 · 옮겨 감 상태의 run-now를 거절하므로 그때는 단추를 두지 않는다 ── */
  const ONECLICK_STATES = Object.freeze(['safe', 'starting', 'attention']);
  function oneClickReady(view, status) {
    return (view === 'status' || view === 'checking') && !!status && ONECLICK_STATES.includes(status.state) && status.writer === true;
  }
  /* 이 실행이 마지막으로 쓴 run-now 요청 하나. 앱을 다시 켜면 잊는다(요청은 엔진이 처리한다). account는 누른 계정이다 */
  let oneclick = null, pressing = false;
  /* 엔진은 setup 밖의 요청을 24시간이 지나면 거절한다. 그때까지 답이 없으면 기다리기를 그만둔다(Fable 설계 검토 1) */
  const ONECLICK_WAIT = 24 * 3600000 + 5 * 60000;
  const ONECLICK_OPEN = ['sent', 'claimed', 'unseen'];
  /* 요청이 어디까지 갔는지 본다. 엔진은 requests → claimed(옮긴 뒤 원래 이름을 지움) → 결과 쓰기 → claimed 지우기 차례로 움직이므로,
     같은 차례(requests → claimed → results)로 봐야 처리 중인 요청을 「사라짐」으로 잘못 보지 않는다. 사라짐은 두 번 잇달아 볼 때만 세운다(Fable 설계 검토 2) */
  async function followOneClick(c) {
    await followRequest(c, c);
    // 같은 누름의 pick free(2판). 엔진은 run-now 다음에 처리하므로 같은 길로 따라간다. 수명은 엔진 쪽 10분이지만 답이 없으면 같은 하루를 기다린다
    if (c.free && oneclick === c) await followRequest(c, c.free);
  }
  async function followRequest(c, r) {
    if (r.result || !paths || !ONECLICK_OPEN.includes(r.stage)) return;
    const stage = await oneclickFiles.requestStage({ paths, name: r.name, fsImpl: fsImpl.promises });
    if (oneclick !== c) return;
    if (stage === 'sent' || stage === 'claimed') { r.stage = stage; r.missing = 0; }
    else if (stage === 'gone') {
      const answer = await oneclickFiles.takeResult({ paths, name: r.name, fsImpl: fsImpl.promises });
      // 겹친 읽기 가운데 다른 쪽이 먼저 결과 파일을 가져가 답을 적었으면 덮지 않는다(카본 끝판 A3)
      if (oneclick !== c || r.result) return;
      if (answer) Object.assign(r, { result: answer.result, reason: answer.reason, answeredAt: now(), stage: 'answered', missing: 0, ...(answer.free ? { numbers: answer.free } : {}) });
      // 사라짐 · 만료를 정한 때를 answeredAt에 적는다. 화면은 그때부터 30분 뒤 이 누름을 판에서 내린다(Fable F1)
      else { r.missing = (r.missing || 0) + 1; if (r.missing >= 2) { r.stage = 'gone'; r.answeredAt = now(); } else r.stage = 'unseen'; }
    }
    if (!r.result && ONECLICK_OPEN.includes(r.stage) && now() - c.at >= ONECLICK_WAIT) { r.stage = 'expired'; r.answeredAt = now(); }
  }
  async function oneClickSnapshot(account) {
    const c = oneclick;
    if (!c || c.account !== account?.synk_user_id) return null;
    await followOneClick(c);
    if (oneclick !== c) return oneClickSnapshot(account);
    const at = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);
    // unseen(한 번 못 봄)은 밖으로는 claimed와 같다. 다음 읽기에서 답이나 사라짐으로 정해진다
    const f = c.free;
    // 2판: 비우기 요청의 단계와 답, 그리고 수 다섯(경로 · 이름 · 번호는 없다)
    const free = f ? { stage: f.stage === 'unseen' ? 'claimed' : f.stage, result: f.result, reason: f.reason, answeredAt: at(f.answeredAt), ...(f.numbers ? { numbers: { ...f.numbers } } : {}) } : null;
    return { at: at(c.at), wokeAt: at(c.wokeAt), woke: c.woke, stage: c.stage === 'unseen' ? 'claimed' : c.stage, result: c.result, reason: c.reason, answeredAt: at(c.answeredAt), free };
  }
  const spaceCache = { key: null, read: null };
  async function readSpaceSummary() {
    if (platform !== 'win32' || !paths) return null;
    const read = await oneclickFiles.readSpace({ paths, fsImpl: fsImpl.promises, cache: spaceCache });
    if (read.format === 'ok') return read.space;
    // 엔진이 첫 공간 훑기를 마치기 전에는 PC 앱 진단(pc-profile.cjs)이 잰 드라이브를 싣는다. 정한 선과 예측은 없다(PC 진단 설계 5.1)
    let pc = null;
    if (read.format === 'missing') { try { pc = pcDrives() || null; } catch { pc = null; } }
    return { missing: read.format === 'missing', invalid: read.format === 'invalid', ...(pc ? { pc } : {}) };
  }
  function wake(c) {
    c.woke = 'waking';
    c.wokeAt = now();
    oneclickFiles.wakeRequestTask({ run }).then(word => { if (oneclick === c) c.woke = word; }, () => { if (oneclick === c) c.woke = 'failed'; });
  }
  /* PC 앱 업데이터의 지금 상태를 낱말과 판 번호로만 옮긴다 */
  function appUpdateWords() {
    let s = null;
    try { s = appUpdate?.snapshot?.() || null; } catch { s = null; }
    if (!s || typeof s !== 'object') return null;
    const ver = v => (typeof v === 'string' && VERSION.test(v) ? v : null);
    return { state: typeof s.state === 'string' && /^[a-z-]{1,24}$/.test(s.state) ? s.state : 'unknown', current: ver(s.currentVersion), latest: ver(s.latestVersion) };
  }
  async function oneClick(account) {
    if (!allowed(account)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (platform !== 'win32' || !paths) return { ok: false, code: 'NOT_AVAILABLE' };
    sweepRequests();
    if (busy || pressing) return { ok: false, code: 'BUSY' };
    // 앞 요청을 확인하는 동안에도 누름을 잠근다. 확인(파일 읽기)을 기다리는 사이 겹친 누름이 함께 새 요청을 쓰지 않게(PC 0.5.10 공개 후보 카본 K2)
    pressing = true;
    try {
      // 앞 누름의 요청이 아직 답을 받지 않았으면 새로 쓰지 않는다. 엔진이 가져가기 전이면 요청 작업만 다시 깨운다(Fable 설계 검토 1).
      // 엔진이 이미 가져가 처리 중이면 할 일이 없다. 2판의 비우기 요청도 같다: 백업이 먼저 답해도 비우기가 아직 열려 있으면
      // 새 요청이 그 결과(비운 양)를 덮지 않는다(PC 0.5.10 공개 후보 카본 K1)
      const prev = oneclick && oneclick.account === account.synk_user_id ? oneclick : null;
      if (prev) await followOneClick(prev);
      const open = r => !!r && !r.result && ONECLICK_OPEN.includes(r.stage);
      if (prev && oneclick === prev && (open(prev) || open(prev.free))) {
        if ([prev, prev.free].some(r => open(r) && r.stage !== 'sent')) return { ok: false, code: 'BUSY' };
        if (prev.woke !== 'waking') wake(prev);
        return { ok: true, again: true };
      }
      if (busy) return { ok: false, code: 'BUSY' };
      const fresh = await engineFresh();
      if (fresh.error) return { ok: false, code: 'ENGINE_UNKNOWN' };
      if (!fresh.installed) return { ok: false, code: 'NO_ENGINE' };
      const { view, read } = await state(fresh);
      if (!oneClickReady(view, read.format === 'ok' ? read.status : null)) return { ok: false, code: 'NOT_NEEDED' };
      let name;
      const pressedAt = now();
      // 공간 비우기 2판: 엔진이 열어 둔 PC(spaceFree off · on)에서만 run-now 다음 이름으로 pick free를 쓴다. 비울 번호가 없거나 쓰지 못해도
      // 백업 누름은 그대로 간다(비우기는 덤이다). 보고서는 run-now를 쓰기 전에 읽는다: 두 요청 사이에 기다림이 끼면 이미 돌던 회차가
      // run-now만 가져가고 pick free는 다음 매시 회차로 밀린다(카본 끝판 A2)
      const pick = ['off', 'on'].includes(read.status.spaceFree) ? await oneclickFiles.readFreePick({ paths, now: pressedAt, fsImpl: fsImpl.promises }).catch(() => null) : null;
      try { name = oneclickFiles.writeRunNow({ paths, now: pressedAt, owner: me, fsSync: fsImpl }); }
      catch { return { ok: false, code: 'REQUEST_FAILED' }; }
      // run-now는 setup 요청의 수명(written · live · .owner 표)에 넣지 않는다. 넣으면 치우기가 취소 표식을 세워 엔진이 cancelled로 거절한다(Fable 설계 검토 7)
      const c = { name, account: account.synk_user_id, at: pressedAt, wokeAt: null, woke: 'waking', stage: 'sent', missing: 0, result: null, reason: null, answeredAt: null, free: null };
      if (pick) {
        try { c.free = { name: oneclickFiles.writePickFree({ paths, now: pressedAt + 1, owner: me, fsSync: fsImpl, pick }), stage: 'sent', missing: 0, result: null, reason: null, answeredAt: null }; }
        catch { c.free = null; }
      }
      oneclick = c;
      // 깨우기와 두 업데이트 확인은 기다리지 않는다. 방은 다시 읽어 단계를 보인다. 업데이터가 다른 일 중이라 거절해도 답을 삼킨다
      wake(c);
      try { Promise.resolve(appUpdate?.checkForUpdate?.()).catch(() => {}); } catch {}
      void refreshFeed(true);
      return { ok: true };
    } finally { pressing = false; }
  }

  /* host: 받는 판에 호스트가 있는지(HOST_MIN 이상). 방은 끝난 뒤의 할 일을 이것으로 고른다(방 안에서 이어 가기 · 백업 창 열기) */
  let installHost = false;
  function setInstall(phase, extra = {}) { install = { phase, progress: extra.progress ?? 0, code: extra.code ?? null, mode, host: installHost }; }

  /* ── 한 몸(11-26): 방 안의 엔진 화면 · 업데이트 카드 · 비상 창 ── */
  let lastJob = false, pressAccount = null;
  let update = { phase: 'idle', code: null, version: null, at: 0 }, updating = false;
  const ROOM_PHASES = ['idle', 'starting', 'ready', 'busy', 'newer', 'refused', 'failed'];
  const UI_STATES = ['none', 'loading', 'ok', 'missing', 'invalid', 'version', 'installing', 'load-failed'];
  function roomWords() {
    let d;
    try { d = door.state(); } catch { return null; }
    return {
      open: d.open === true, topic: VIEW_TOPICS.includes(d.topic) ? d.topic : null,
      host: ROOM_PHASES.includes(d.host) ? d.host : 'failed', code: typeof d.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(d.code) ? d.code : null,
      ui: UI_STATES.includes(d.ui) ? d.ui : 'invalid', ready: d.ready === true,
    };
  }
  /* 누른 계정 · 로그인 세대가 아직 그대로인가. 확인 함수가 던지면 아니다 */
  const still = isCurrent => { try { return isCurrent() === true; } catch { return false; } };
  /* 방 안에 엔진 화면을 연다. HOST_MIN 이상 엔진만 */
  function openDoor(who, eng, topic) {
    if (!door || !eng?.installed || !hostCapable(eng.version) || !eng.location || typeof who !== 'string') return null;
    return door.open({ account: who, location: eng.location, topic });
  }
  /* 업데이트 카드: 깔린 판(제거 등록 DisplayVersion)보다 새 판을 엔진 기록의 available(없으면 피드)에서 본다 */
  async function updateCard(eng) {
    if (platform !== 'win32' || !eng?.installed || !eng.version) return null;
    if (update.phase === 'installing' && (compareVersion(eng.version, update.version) ?? -1) >= 0) update = { phase: 'done', code: null, version: eng.version, at: now() };
    // 판이 오르지 않은 채 10분이 지나면 카드로 돌아간다. 「올렸습니다」 한 줄도 30분 뒤 내린다
    if (update.phase === 'installing' && now() - update.at > UPDATE_WAIT) update = { phase: 'idle', code: null, version: null, at: now() };
    if (update.phase === 'done' && now() - update.at > 3 * UPDATE_WAIT) update = { phase: 'idle', code: null, version: null, at: now() };
    // 깔린 판보다 새 판을 엔진 기록과 피드에서 따로 구해 둘 가운데 새것을 쓴다(설계 8.1, GPT workbackup-solio-one-be-20261127 A9)
    const newer = v => (v && (compareVersion(v, eng.version) ?? 0) > 0 ? v : null);
    const fromRecord = newer(await readUpdateRecord(paths, fsImpl.promises)), fromFeed = newer(feedState.state === 'available' ? feedState.version : null);
    const available = fromRecord && fromFeed ? ((compareVersion(fromFeed, fromRecord) ?? 0) > 0 ? fromFeed : fromRecord) : fromRecord || fromFeed;
    return { available, current: eng.version, phase: update.phase, code: update.code, quiet: hostCapable(eng.version) };
  }
  /* 「업데이트」: 호스트에 bye → WorkBackup.exe --update-install --quiet(HOST_MIN 미만은 --update-install). 관리자 권한 없이 띄운다.
     엔진의 설치기가 관리자 확인을 부른다. 기다리지 않고 바로 답하고, 방은 다시 읽어 단계를 보인다 */
  async function updateEngine(account) {
    if (!allowed(account)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (platform !== 'win32') return { ok: false, code: 'NOT_AVAILABLE' };
    if (updating || busy) return { ok: false, code: 'BUSY' };
    // 엔진 확인을 기다리기 전에 잡는다. 겹쳐 누른 둘째가 확인 사이에 들어와 업데이터를 두 번 띄우지 않게 한다(GPT workbackup-solio-one-be-20261127 A5)
    updating = true;
    let eng;
    try { eng = await engineFresh(); } catch { eng = { error: true }; }
    if (eng.error) { updating = false; return { ok: false, code: 'ENGINE_UNKNOWN' }; }
    if (!eng.installed || !eng.location) { updating = false; return { ok: false, code: 'NO_ENGINE' }; }
    update = { phase: 'running', code: null, version: null, at: now() };
    try { door?.reset(); } catch { /* 호스트가 없다 */ }
    const executable = path.win32.join(eng.location, 'WorkBackup.exe'), before = eng.version;
    void (async () => {
      const result = await runUpdateInstall({ spawn: launch, executable, quiet: hostCapable(before) }).catch(() => ({ outcome: 'error', code: 'UPDATE_FAILED' }));
      if (result.outcome === 'run-active') update = { phase: 'error', code: 'RUN_ACTIVE', version: null, at: now() };
      else if (result.outcome === 'declined') update = { phase: 'error', code: 'UPDATE_START', version: null, at: now() };
      else if (result.outcome === 'up-to-date') update = { phase: 'done', code: null, version: before, at: now() };
      else if (result.outcome === 'installing' || result.outcome === 'done') {
        update = { phase: 'installing', code: null, version: result.version || null, at: now() };
        // 설치기가 넘겨받아 조용히 깐다. 판이 바뀔 때까지 몇 번 다시 본다(판이 오르면 카드가 내려간다)
        for (let i = 0; i < 20 && update.phase === 'installing'; i++) {
          await wait(updateWaitMs);
          const seen = await engineFresh();
          if (seen.installed && seen.version && (update.version ? (compareVersion(seen.version, update.version) ?? -1) >= 0 : (compareVersion(seen.version, before) ?? 0) > 0)) update = { phase: 'done', code: null, version: seen.version, at: now() };
        }
      } else update = { phase: 'error', code: typeof result.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(result.code) ? result.code : 'UPDATE_FAILED', version: null, at: now() };
    })().finally(() => { updating = false; });
    return { ok: true };
  }
  /* 「백업 창 따로 열기」: HOST_MIN 이상은 비상 창(--window), 옛 엔진은 지금 열기 주소. anyone이면 로그인 전에도(synk-solio 낱말을 받았을 때만, main.cjs) */
  async function openWindow(account, { anyone = false } = {}) {
    if (!anyone && !allowed(account)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (platform !== 'win32') return { ok: false, code: 'NOT_AVAILABLE' };
    const eng = await engineFresh();
    if (eng.error) return { ok: false, code: 'ENGINE_UNKNOWN' };
    if (!eng.installed || !eng.location) return { ok: false, code: 'NO_ENGINE' };
    if (hostCapable(eng.version)) {
      // 설치기가 도는 동안(설치 폴더의 30분 안 `.installing`)은 창이 띄우자마자 0으로 끝나 깨운 창과 갈리지 않으므로 띄우지 않는다
      if (await installMarked(eng.location)) return { ok: false, code: 'BUSY' };
      // 방 안의 호스트가 창 잠금(ui.lock)을 쥐고 있으면 창은 곧바로 75로 끝난다. 호스트에 bye를 보내고, 잠금이 풀릴 때까지 몇 번 다시 띄운다.
      // 호스트가 되살리기 같은 일을 마치는 중이면 그 일이 끝날 때까지 잠금이 남아 BUSY다(GPT workbackup-solio-one-be-20261127 A6).
      // 이 솔리오가 모르는 호스트(앞서 끈 솔리오의 호스트)가 쥔 것도 75라 다시 띄운다(GPT -r2 GA2). 떠 있던 창을 깨웠으면 0이라
      // 곧바로 성공이다(GPT -r3 GA1)
      const room = roomWords();
      if (room && ['ready', 'starting'].includes(room.host)) { try { door.reset(); } catch { /* 자리가 없다 */ } }
      const executable = path.win32.join(eng.location, 'WorkBackup.exe');
      // 표식은 띄울 때마다 본다. 기다리는 사이 설치가 시작되면 창도 0(INSTALLING)으로 끝나므로, 0 뒤에 표식이 생겼으면 깨움으로 치지 않는다(GPT -r4 GA4)
      for (let i = 0; i < WINDOW_TRIES; i++) {
        if (i) { await wait(WINDOW_AGAIN); if (await installMarked(eng.location)) return { ok: false, code: 'BUSY' }; }
        const got = await openEmergencyWindow({ spawn: launch, executable, settleMs: windowSettleMs });
        if (got === 'failed') return { ok: false, code: 'OPEN_FAILED' };
        if (got === 'woke' && await installMarked(eng.location)) return { ok: false, code: 'BUSY' };
        if (got === 'open' || got === 'woke') return { ok: true };
      }
      return { ok: false, code: 'BUSY' };
    }
    try { await openExternal('synk-workbackup:open?topic=status'); return { ok: true }; } catch { return { ok: false, code: 'OPEN_FAILED' }; }
  }
  /* 설치기가 설치 폴더에 둔 표식이 30분 안의 것인가(엔진 platform.rs INSTALLING · INSTALLING_FOR). 시계가 뒤로 가 미래 시각이 된 표식은 엔진처럼 버린다(GPT -r4 GA7).
     방금 쓴 표식의 시각은 밀리초 아래 자리 때문에 Date.now()보다 조금 앞설 수 있어 2초까지는 지금으로 본다 */
  async function installMarked(location) {
    try { const stat = await fsImpl.promises.stat(path.win32.join(location, '.installing')); const age = now() - stat.mtimeMs; return age > -2000 && age < 30 * 60000; } catch { return false; }
  }
  /* 방의 「← 원클릭」과 자리 알림 */
  function closeView(account) { if (!allowed(account) || !door) return { ok: false, code: 'NOT_AVAILABLE' }; return door.close(); }
  function placeView(account, input) { if (!door) return { ok: false, code: 'NOT_AVAILABLE' }; if (!allowed(account)) { door.place({ shown: false, top: 0 }); return { ok: false, code: 'NOT_AVAILABLE' }; } return door.place(input); }

  /* 받은 폴더를 지운다. 쥔 PowerShell이 핸들을 놓을 때까지 잠깐 걸릴 수 있어 몇 번 다시 해 본다 */
  const removeDir = dir => fsImpl.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => {});
  /* 앞에서 끊긴 설치(앱이 꺼짐 따위)가 남긴 setup-* 폴더를 처음 받을 때 한 번 치운다 */
  async function sweep() {
    if (swept) return;
    swept = true;
    let names = [];
    try { names = await fsImpl.promises.readdir(cacheRoot); } catch { return; }
    for (const name of names) if (/^setup-[A-Za-z0-9]{6}$/.test(name)) await removeDir(path.join(cacheRoot, name));
  }
  /* 쥔 파일의 실제 경로가 받은 경로와 같아야 한다. 조상에 연결점(정션 · 링크)이 있으면 쥔 뒤에도 그 연결점을 바꿔
     다른 파일을 같은 경로로 보이게 할 수 있다. 쥔 동안 실제 조상 폴더는 바꿀 수 없으므로 이 확인 한 번이면 닫힌다(설계 검토 P1, 11-20) */
  async function sameRealPath(file) {
    let real;
    // 실제 경로를 읽지 못한 것은 「다른 파일」이 아니라 읽기 실패다(GPT solio-backup-blake2b-20261123-b GA2)
    try { real = await fsImpl.promises.realpath(file); } catch (error) { throw coded(error, 'READ_FAILED'); }
    return samePath(real, file);
  }
  /* 막 받은 파일을 백신이 잠깐 쥐면 읽기 공유 핸들이 열리지 않는다. 세 번까지 다시 쥐어 본다 */
  async function holdWithRetry(file) {
    for (let i = 0; ; i++) {
      try { return await hold(file); } catch (error) { if (i >= 2 || error?.backupCode !== 'LOCK_FAILED') throw error; await wait(1000); }
    }
  }
  /* 설치 뒤 엔진이 보이는지. 확인이 끝까지 실패했으면(error) 「없음」과 갈라 unknown으로 돌려준다(Fable 설계 재검토 11-20) */
  async function engineAppeared() {
    let unknown = true;
    for (let i = 0; i < 6; i++) {
      const value = await engineFresh();
      if (value.installed) return 'yes';
      if (!value.error) unknown = false;
      await wait(2000);
    }
    return unknown ? 'unknown' : 'no';
  }

  /* ── setup 요청 파일의 수명(GPT 여덟째 GA8 · 아홉째 GA3 · GA4를 설계로 닫음, 11-20) ──
     정본은 디스크다. 메모리에는 「지금 누름이 쓴, 그 누름의 로그인이 아직 가진 요청」 하나(live)만 둔다.
     치우기(sweepRequests)는 requests 폴더를 그때마다 읽어, live가 아닌 setup 요청과 남은 임시 파일을 모두 지운다.
     지우기가 실패해도 기억할 것이 없다. 다음 치우기가 폴더를 다시 읽어 같은 파일을 또 찾는다.
     치우는 때: 로그인 알림마다(main publishAuthState, 동기) · 방 표시 · 누르기 · 열기 · 누름이 끝날 때, 지우지 못한 파일이 있으면 1초 뒤 다시.
     그래서 앱을 다시 켠 뒤의 첫 표시도 앞 실행이 남긴 요청을 치운다. setup 요청은 솔리오만 쓰므로(계약 README) 다른 종류의 요청은 건드리지 않는다.
     거두는 요청에는 지우기 전에 취소 표식을 만든다. 지우지 못해도, 엔진이 먼저 claimed로 옮겼어도 엔진이 처리 전에 보고 거절한다(계약 「취소 표식」) */
  let live = null, retrying = null, failures = 0;
  /* 이 실행이 쓴 요청 이름과 표식을 세웠는지. 이름은 이 실행만 아는 사실이라 폴더를 읽지 못해도 표식을 만들 수 있다.
     표식을 세우고 그 이름이 requests와 claimed에서 사라지면 잊는다(GPT 취소 표식 다시 검수 GA1 · GA3) */
  const written = new Map();
  const me = tag;
  let ownerFd = null;
  const ownerFile = t => path.join(paths.requests, `.owner-${t}`);
  /* 이 실행이 살아 있다는 표. 요청을 처음 쓸 때 열어 앱이 끝날 때까지 남과 나누지 않고 쥔다. 실행이 끝나면 운영체제가 놓는다 */
  function holdOwner() {
    if (ownerFd !== null) return true;
    try { ownerFd = fsImpl.openSync(ownerFile(me), fs.constants.O_CREAT | fs.constants.O_RDWR | EXLOCK); } catch { ownerFd = null; }
    return ownerFd !== null;
  }
  const TEMP_NAME = /^\.([0-9a-z]{8})?[0-9a-f]{16}\.tmp$/;
  /* 'yes' · 'no' · 'unknown'. 백신 따위가 쥐어 읽지 못하면 「모름」이다. 「아님」으로 넘기면 다시 보지 않게 된다(Fable 요청 수명 확인 P1) */
  function setupKind(file) {
    let text;
    try {
      const stat = fsImpl.lstatSync(file);
      if (!stat.isFile() || stat.size > 4096) return 'no';
      text = fsImpl.readFileSync(file, 'utf8');
    } catch (error) { return error?.code === 'ENOENT' ? 'no' : 'unknown'; }
    try { return JSON.parse(text)?.kind === 'setup' ? 'yes' : 'no'; } catch { return 'no'; }
  }
  /* 요청 폴더와 두 조상이 연결점(정션 · 링크)이 아닌 진짜 폴더인가. 아니면 치우지 않는다. 연결점을 따라가 다른 폴더의 파일을 지우지 않게 한다(GPT 열째 GA2).
     쓰기(writeSetupRequest)도 같은 셋을 본다 */
  function realFolders() { return folderState() === 'real'; }
  /* 'real' · 'none'(아직 없음) · 'link'(연결점이나 폴더가 아님) · 'unknown'(확인하지 못함) */
  function folderState() {
    for (const dir of [paths.root, paths.solio, paths.requests]) {
      let stat;
      try { stat = fsImpl.lstatSync(dir); } catch (error) { return error?.code === 'ENOENT' ? 'none' : 'unknown'; }
      if (!stat.isDirectory() || stat.isSymbolicLink()) return 'link';
    }
    return 'real';
  }
  /* 이름의 실행 표로 다른 실행이 아직 쓰고 있는 요청인지 본다. 'yes' · 'no' · 'unknown'.
     그 실행의 표 파일을 지워 본다. 지워지면(또는 없으면) 끝난 실행이고, 쥐고 있어 못 지우면 살아 있다.
     표가 없는 옛 이름과 30분이 지난 것(엔진도 거절한다)은 'no'다 */
  function othersLive(name) {
    const tag = name.startsWith('.') ? name.slice(1).match(/^([0-9a-z]{8})[0-9a-f]{16}\.tmp$/)?.[1] : name.match(/^([0-9]{13})-([0-9a-z]{8})[0-9a-f]{16}\.json$/)?.[2];
    if (!tag || tag === me) return 'no';
    const at = name.startsWith('.') ? null : Number(name.slice(0, 13));
    if (at !== null && !(now() - at < SETUP_AGE)) return 'no';
    try { fsImpl.unlinkSync(ownerFile(tag)); return 'no'; }
    catch (error) { return error?.code === 'ENOENT' ? 'no' : ['EBUSY', 'EPERM', 'EACCES'].includes(error?.code) ? 'yes' : 'unknown'; }
  }
  /* 요청 이름의 취소 표식을 만든다. 이미 있으면 된 것이다. 엔진은 그 이름에 무엇이든 있으면 거둔 요청으로 본다 */
  function markCancel(name) {
    try { fsImpl.writeFileSync(path.join(paths.requests, `${name}.cancel`), '', { flag: 'wx' }); return true; }
    catch (error) { return error?.code === 'EEXIST'; }
  }
  const claimedDir = () => path.join(paths.requests, 'claimed');
  /* 'dir' · 'none'(없음) · 'link'(연결점이나 폴더가 아님) · 'unknown'(확인하지 못함) */
  function claimedState() {
    try { const stat = fsImpl.lstatSync(claimedDir()); return stat.isDirectory() && !stat.isSymbolicLink() ? 'dir' : 'link'; }
    catch (error) { return error?.code === 'ENOENT' ? 'none' : 'unknown'; }
  }
  /* 거둘 setup 요청인가: live가 아니고, 살아 있는 다른 실행의 것이 아니고, setup인 요청. 'yes' · 'no' · 'unknown' */
  function toWithdraw(dir, name) {
    const file = path.join(dir, name);
    if (live && path.basename(live.file) === name) return 'no';
    // 이 실행이 쓴 이름이면 본문을 읽지 않고 거둔다. 표만 같은 남의 요청은 본문으로 가린다(GPT 취소 표식 검수 GA1, 다시 검수 GA1)
    if (written.has(name)) return 'yes';
    const others = othersLive(name);
    if (others !== 'no') return others === 'yes' ? 'no' : 'unknown';
    return setupKind(file);
  }
  function sweepRequests() {
    if (platform !== 'win32' || !paths) return;
    let names, failed = false, listed = true;
    if (live) { let keep = false; try { keep = live.same() === true; } catch { keep = false; } if (!keep) live = null; }
    // 이 실행이 쓴 요청 가운데 live가 아닌 것에는 표식부터 만든다. 폴더를 읽거나 본문을 읽지 못해도, 앞 시도가 실패했어도
    // 이름을 잊지 않으므로 다음 치우기가 다시 만든다(GPT 취소 표식 검수 GA1, 다시 검수 GA3)
    for (const [name, marked] of written) {
      if (marked || (live && path.basename(live.file) === name)) continue;
      if (realFolders() && markCancel(name)) written.set(name, true); else failed = true;
    }
    try { names = fsImpl.readdirSync(paths.requests); } catch (error) { names = []; listed = false; if (error?.code !== 'ENOENT') failed = true; }
    if (names.length && !realFolders()) { names = []; listed = false; }
    const marks = [];
    for (const name of names) {
      const file = path.join(paths.requests, name);
      if (live && samePath(file, live.file)) continue;
      if (MARK_NAME.test(name)) { marks.push(name); continue; }
      const owner = name.match(/^\.owner-([0-9a-z]{8})$/)?.[1];
      if (owner) { if (owner !== me) { try { fsImpl.unlinkSync(file); } catch {} } continue; }
      if (!TEMP_NAME.test(name)) {
        if (!REQUEST_NAME.test(name)) continue;
        const withdraw = toWithdraw(paths.requests, name);
        if (withdraw === 'unknown') { failed = true; continue; }
        if (withdraw === 'no') continue;
        // 표식을 먼저 만들고 지운다(계약 「취소 표식」 1). 지우기에 성공해도 표식은 둔다. 엔진이 그 사이 이미 claimed로 옮겼어도
        // 처리 전에 표식을 보고 거절한다. 표식을 만들지 못해도 지우기는 하고 곧 다시 본다. 그때는 claimed 쪽에서 다시 만든다
        if (!markCancel(name)) failed = true;
      } else { const others = othersLive(name); if (others === 'unknown') { failed = true; continue; } if (others === 'yes') continue; }
      try { fsImpl.unlinkSync(file); } catch (error) { if (error?.code !== 'ENOENT') failed = true; }
    }
    // 엔진이 이미 claimed로 옮겼지만 아직 처리하지 않은 요청에도 표식을 둔다. requests를 먼저 읽었으므로, 그 사이 옮겨진 요청은
    // 앞에서 이름으로 표식을 받았거나 여기서 보인다. claimed의 파일은 엔진의 것이어서 지우지 않는다
    let claimed = [];
    // requests 목록을 읽지 못했어도 claimed는 따로 본다(GPT solio-backup-be-20261121 GA2). 폴더가 없거나 연결점이면 보지 않는다
    // 폴더 확인이 그 순간 실패하면 claimed를 읽은 것으로 치지 않는다(GPT solio-backup-be-20261121-r2 GA1)
    const folders = folderState();
    const where = folders === 'real' ? claimedState() : folders;
    if (where === 'link') listed = false;
    // 확인하지 못했으면 곧 다시 본다(GPT 취소 표식 다시 검수 GA2). 연결점은 바뀌지 않으므로 다시 서두르지 않는다
    if (where === 'unknown') { listed = false; failed = true; }
    if (where === 'dir') {
      try { claimed = fsImpl.readdirSync(claimedDir()); } catch (error) { if (error?.code !== 'ENOENT') { failed = true; listed = false; } }
    }
    for (const name of claimed) {
      if (!REQUEST_NAME.test(name)) continue;
      const withdraw = toWithdraw(claimedDir(), name);
      if (withdraw === 'unknown') { failed = true; continue; }
      if (withdraw === 'yes' && !markCancel(name)) failed = true;
    }
    // 표식은 그 요청이 만료되고(위 MARK_AGE) requests와 claimed에 그 이름이 더는 없을 때만 지운다(계약 4). 두 폴더를 모두 읽었을 때만
    // 「없다」고 본다(GPT 취소 표식 검수 GA3). 시계가 거꾸로 가 요청 시각이 앞이면 만료가 아니다. 보통 파일만 지우고, 지우지 못해도
    // 다시 서두르지 않는다(급한 것은 만들기 쪽이다)
    const present = new Set([...names, ...claimed]);
    // 두 폴더를 모두 읽어 그 이름이 어디에도 없으면 잊는다. 요청이 사라진 뒤에는 엔진이 가져갈 것이 없으므로 표식을 세우지 못했어도
    // 다시 시도하지 않는다(GPT 취소 표식 r3 GA1). 요청은 requests → claimed로만 옮겨지고, 앞을 먼저 읽으므로 옮기는 중에도 놓치지 않는다
    if (listed) for (const name of written.keys()) if (!present.has(name) && !(live && path.basename(live.file) === name)) written.delete(name);
    for (const mark of listed ? marks : []) {
      const request = mark.slice(0, -'.cancel'.length);
      if (present.has(request) || !(now() - Number(mark.slice(0, 13)) >= MARK_AGE)) continue;
      try { if (fsImpl.lstatSync(path.join(paths.requests, mark)).isFile()) fsImpl.unlinkSync(path.join(paths.requests, mark)); } catch {}
    }
    // 지우거나 읽지 못한 파일이 있으면 곧 다시 치운다. 엔진 창은 2초마다 요청을 보므로, 처음 5초는 0.1초 간격으로 다시 본다.
    // 그 뒤로는 1초마다(GPT 열째 GA7). 잠금이 풀린 뒤 엔진보다 먼저 지울 가능성을 높인다
    failures = failed ? failures + 1 : 0;
    if (failed && !retrying) { retrying = setTimeout(() => { retrying = null; sweepRequests(); }, failures <= 50 ? 100 : 1000); retrying.unref?.(); }
  }
  const accountChanged = sweepRequests;
  /* 요청을 쓰는 같은 동기 구간에서 live로 적는다. 이름 바꾸기와 live 사이에 치우기가 끼지 못한다 */
  async function writeRequest(mode) {
    const same = sameLogin;
    try { await fsImpl.promises.mkdir(paths.requests, { recursive: true }); } catch {}
    // 폴더가 연결점이 아닌지 먼저 보고 표 파일을 연다(GPT 열한째 GA1). 표 파일을 쥐지 못하면 요청을 쓰지 않는다.
    // 쥐지 않은 요청은 다른 실행이 끝난 실행의 것으로 보고 지운다(GPT 열한째 GA4)
    if (!realFolders() || !holdOwner()) throw fault('STORAGE');
    return writeSetupRequest({ paths, mode, now: now(), owner: me, fsImpl: fsImpl.promises, fsSync: fsImpl, stillCurrent, onPlaced: file => { written.set(path.basename(file), false); live = { file, same }; } });
  }
  /* 이번 요청을 내려놓고 그 자리에서 치운다 */
  function dropRequest(name) {
    if (live && samePath(live.file, path.join(paths.requests, name))) live = null;
    sweepRequests();
  }

  /* 엔진이 이미 있는 길. 호스트가 있는 엔진은 방 안에 첫 시작 화면(start · move)을 연다. setup 요청과 취소 표식을 쓰지 않는다.
     옛 엔진은 setup 요청만 쓰고 엔진 창을 연다(지금 길) */
  async function openSetup(mode, eng = null) {
    if (door && hostCapable(eng?.version) && eng?.location) {
      if (!stillCurrent()) throw fault('ACCOUNT_CHANGED');
      const opened = openDoor(pressAccount, eng, mode === 'move' ? 'move' : 'start');
      if (!opened?.ok) throw fault('OPEN_FAILED');
      setInstall('idle');
      return;
    }
    setInstall('opening');
    step = 'request';
    let name;
    if (!stillCurrent()) throw fault('ACCOUNT_CHANGED');
    try { name = await writeRequest(mode); } catch (error) { throw error?.backupCode === 'ACCOUNT_CHANGED' ? error : fault('REQUEST_FAILED'); }
    if (!stillCurrent()) { dropRequest(name); throw fault('ACCOUNT_CHANGED'); }
    try { await openExternal(`synk-workbackup:open?topic=${mode === 'move' ? 'move' : 'status'}`); }
    catch {
      // 열지 못했으면 요청을 남기지 않는다. 나중에 따로 연 엔진이 실패한 시도의 요청을 읽지 않게 한다(GPT 검수 GA7)
      dropRequest(name);
      throw fault('OPEN_FAILED');
    }
    setInstall('opened');
  }

  /* 엔진이 이미 있으면 그 자리에서 갈래를 다시 정해 엔진 창을 연다. 엔진이 없거나 확인이 실패하면 false.
     받기 전 · 받다 실패한 뒤 · 설치기를 띄우기 직전에 같은 함수를 쓴다(GPT 여섯째 · 일곱째 검수 GA1 · GA3) */
  async function openIfInstalled(mode, beforeOpen = async () => {}) {
    const fresh = await engineFresh();
    if (fresh.error) throw fault('ENGINE_UNKNOWN');
    if (!fresh.installed) return false;
    // 엔진이 생겼어도 보호 시작 갈래일 때만 요청을 쓴다(꼴 번호가 큰 상태 파일 따위면 멈춘다)
    const { view } = await state(fresh);
    if (view !== 'needs-setup') throw fault('NOT_NEEDED');
    await beforeOpen();
    await openSetup(mode, fresh);
    return true;
  }

  async function installEngine(mode) {
    installHost = false;
    setInstall('feed');
    step = 'feed';
    const feed = await refreshFeed(true);
    // 피드를 받지 못했어도 그사이 엔진이 깔렸으면 엔진 창을 연다(GPT 여섯째 검수 GA2)
    if (!feed && await openIfInstalled(mode)) return;
    if (!feed) throw fault(feedState.code || 'NETWORK');
    installHost = !!door && hostCapable(feed.version);
    step = 'prepare';
    if (typeof cacheRoot !== 'string' || !path.isAbsolute(cacheRoot)) throw fault('STORAGE');
    await fsImpl.promises.mkdir(cacheRoot, { recursive: true });
    await sweep();
    // 실제 경로(짧은 이름 · 연결점을 푼 것) 아래에 만든다. 쥔 뒤의 실제 경로 확인이 이 이름과 견준다
    const base = await fsImpl.promises.realpath(cacheRoot);
    const dir = await fsImpl.promises.mkdtemp(path.join(base, 'setup-'));
    const file = path.join(dir, setupName(feed.version));
    let holder = null, requestName = null, keepRequest = false;
    const releaseHolder = async () => { if (holder) { await holder.release(); holder = null; } };
    try {
      try {
        setInstall('download');
        step = 'download';
        // 받기 전체에 30분 기한을 둔다. 조금씩 이어지는 느린 응답이 누름을 끝없이 붙잡지 않게 한다(GPT 검수 GA8)
        const signal = AbortSignal.timeout(DOWNLOAD_FOR);
        try { await download({ feed, file, request, signal, onProgress: progress => { install = { ...install, progress }; } }); }
        // 기한이 지나 끊긴 받기만 NETWORK로 바꾼다. 이미 부호가 붙은 실패(디스크 쓰기의 STORAGE 따위)는 기한이 함께 지났어도 그대로 둔다(GPT GA1)
        catch (error) { throw signal.aborted && (!error?.backupCode || error.backupCode === 'CANCELLED') ? fault('NETWORK') : error; }
        setInstall('verify');
        step = 'hold';
        holder = await holdWithRetry(file);
        step = 'verify';
        // 쥔 핸들이 가리키는 실제 파일이 받은 경로의 그 파일이어야 한다. 연결점을 거쳐 다른 파일을 쥐었거나, 쥔 뒤 경로가 다른 곳을
        // 가리키게 바뀌었으면 여기서 멈춘다(설계 검토 P1, GPT 검수 GA1)
        if (!samePath(holder.finalPath, file) || !(await sameRealPath(file))) throw fault('VERIFY_FAILED');
        const digest = await digestFile(file, feed.size, fsImpl);
        if (digest.size !== feed.size || digest.sha256 !== feed.sha256 || holder.sha256 !== feed.sha256) throw fault('VERIFY_FAILED');
        const parsed = parseSignature(feed.signature);
        if (!verifySignature(digest.blake, parsed, keys)) throw fault('VERIFY_FAILED');
      } catch (error) {
        // 받기 · 확인이 실패했어도 그사이 다른 길로 엔진이 깔렸으면 오류 대신 엔진 창을 연다(GPT 일곱째 검수 GA3).
        // 로그인이 바뀌었거나 엔진 확인이 실패하면 처음 오류를 그대로 낸다.
        // 처음 오류의 부호는 그 오류가 난 단계로 먼저 정해 둔다. 아래 엔진 다시 확인은 받기 · 확인이 아니므로 step을 바꾼다(Fable pc-0507-publish F2)
        const first = coded(error, failureCode(error, step));
        step = 'engine';
        if (first.backupCode !== 'ACCOUNT_CHANGED' && stillCurrent()) {
          let opened = false;
          try { opened = await openIfInstalled(mode, releaseHolder); } catch (other) { if (other?.backupCode !== 'ENGINE_UNKNOWN') throw other; }
          if (opened) return;
        }
        throw first;
      }
      // 확인은 끝났다. 엔진 다시 확인에서 난 부호 없는 오류가 「확인 기능 오류」로 보이지 않게 한다(Fable pc-0507-publish F2)
      step = 'engine';
      // 받는 동안 로그인이 바뀌었으면(다른 계정이나 같은 계정의 새 로그인) 요청을 쓰지 않고 멈춘다(GPT 다시 검수 GA3 · 셋째 검수 GA4)
      if (!stillCurrent()) throw fault('ACCOUNT_CHANGED');
      // 받는 동안 다른 길로 엔진이 깔렸으면 설치기를 다시 띄우지 않고 엔진 창을 연다(GPT 검수 GA4).
      // 엔진 확인은 요청을 쓰기 전에 한다. 요청이 놓인 뒤에는 기다리는 일 없이 바로 설치기를 띄운다(GPT 일곱째 검수 GA5).
      // 지금 확인이 실패하면 깔렸는지 모르므로 띄우지 않는다(GPT 다시 검수 GA5)
      if (await openIfInstalled(mode, releaseHolder)) return;
      // 호스트가 있는 판(HOST_MIN 이상)은 setup 요청과 취소 표식을 쓰지 않는다. 깐 뒤 방 안에 첫 시작 화면을 연다(SOLIO_ONE_CLIENT.md 3.1)
      const hostFeed = installHost;
      // 요청 쓰기는 로그인 확인과 함께 동기로 한다. 쓴 뒤 로그인이 바뀌면 치우기(sweepRequests)가 그 자리에서 지운다.
      // 쓰지 못하면 INSTALL_REQUEST_FAILED다. 설치 파일 저장 실패(STORAGE)로도, 다시 누르면 요청만 다시 쓰는 엔진이 있는 길의
      // REQUEST_FAILED로도 보이지 않게 한다. 이 길은 다시 누르면 설치 파일을 새로 받는다(카본 pc-0507-publish A1)
      step = 'install-request';
      if (!hostFeed) { try { requestName = await writeRequest(mode); } catch (error) { throw error?.backupCode === 'ACCOUNT_CHANGED' ? error : fault('INSTALL_REQUEST_FAILED'); } }
      if (!stillCurrent()) throw fault('ACCOUNT_CHANGED');
      setInstall('admin');
      step = 'install';
      let started = false;
      const ran = await holder.run(() => { started = true; setInstall('install'); }, { quiet: !!hostFeed });
      holder = null;
      if (ran.outcome === 'declined') throw fault('DECLINED');
      if (!started) throw fault('INSTALL_STOPPED');
      // 설치기가 실패를 알렸으면(종료 코드 0이 아님) 엔진이 남아 있어도 끝난 것으로 보지 않는다(GPT 검수 GA3)
      if (ran.outcome === 'exited' && ran.code !== 0 && ran.code !== null) throw fault('INSTALL_STOPPED');
      // 쥔 PowerShell이 설치 도중 끝났거나 종료 코드를 받지 못했으면, 설치기는 아직 돌 수 있다. 요청은 남기되 끝났다고 하지 않는다.
      // 엔진이 보이면 「끝났는지 확인하지 못함 — 엔진 창에서 이어서」로 둔다(Fable 설계 검토 P2 · GPT 다시 검수 GA4)
      keepRequest = true;
      const confirmed = ran.outcome === 'exited' && ran.code === 0;
      const seen = await engineAppeared();
      if (seen !== 'yes') throw fault(confirmed && seen === 'no' ? 'INSTALL_STOPPED' : 'INSTALL_UNCONFIRMED');
      if (!confirmed) throw fault('INSTALL_UNCONFIRMED');
      setInstall('done');
      // 깐 엔진에 호스트가 있으면 방 안에 첫 시작 화면을 연다. 로그인이 바뀌었으면 열지 않는다(방은 「깔았습니다」를 보인다)
      if (hostFeed && stillCurrent()) { const fresh = await engineFresh(); if (stillCurrent()) openDoor(pressAccount, fresh, mode === 'move' ? 'move' : 'start'); }
    } finally {
      await releaseHolder();
      if (requestName && paths && !keepRequest) dropRequest(requestName);
      await removeDir(dir);
    }
  }

  /* 「보호 시작」 · 「이 PC로 옮겨 오기」 · 「다시 깔기」. 엔진이 있으면 setup만 쓰고 엔진 창을 연다.
     누름이 겹치지 않게 첫 await 전에 busy를 세운다(설계 검토 P1, 11-20) */
  let stillCurrent = () => true, sameLogin = () => true;
  /* isCurrent: 누른 계정 · 로그인 세대로 지금 로그인되어 있는가(쓰기 · 띄우기 직전에 본다).
     isSameLogin: 누른 때와 같은 로그인인가. 같은 세대의 토큰 갱신 중이면 참이다(남은 요청을 지울지 볼 때 쓴다) */
  async function start(account, asked, { isCurrent = () => true, isSameLogin = isCurrent } = {}) {
    if (!allowed(account)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (!MODES.includes(asked)) return { ok: false, code: 'INVALID' };
    sweepRequests();
    if (busy) return { ok: false, code: 'BUSY' };
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    busy = gate;
    let view = null, fresh = null;
    // 누를 때는 엔진 확인을 새로 한다. 15초 전의 「없음」으로 깔린 엔진 위에 다시 받지 않게 한다(GPT 검수 GA4).
    // 지금 확인이 실패하면 아무것도 하지 않는다(GPT 다시 검수 GA5)
    // 갈래는 캐시가 아니라 이 순간의 확인 값으로 정한다. 다른 확인이 캐시를 어떤 차례로 바꿔도 이 판단은 흔들리지 않는다(GPT 넷째 검수 GA1)
    try { fresh = await engineFresh(); if (!fresh.error) ({ view } = await state(fresh)); } catch { view = null; }
    if (fresh?.error) { busy = null; release(); return { ok: false, code: 'ENGINE_UNKNOWN' }; }
    if (!['no-engine', 'engine-removed', 'needs-setup'].includes(view)) { busy = null; release(); return { ok: false, code: 'NOT_NEEDED' }; }
    mode = asked;
    step = null;
    pressAccount = account.synk_user_id;
    stillCurrent = () => { try { return isCurrent() === true; } catch { return false; } };
    sameLogin = () => isSameLogin() === true;
    busy = (async () => {
      // 요청에 Google 주소(hint)를 넣지 않는다. 엔진이 표식을 본 뒤 창에 넘기는 사이나 창이 30분 들고 있는 동안 로그인이 바뀌면
      // 앞 로그인의 주소가 남는다. 앱 쪽 고침으로 닫히지 않는 틈이라 주소 자체를 보내지 않는다(GPT solio-backup-be-20261121 GA1, 11-21)
      if (view === 'needs-setup') { await openSetup(mode, fresh); return; }
      await installEngine(mode);
    })().catch(error => { setInstall('error', { code: failureCode(error, step) }); })
      .finally(() => { busy = null; step = null; release(); sweepRequests(); });
    return { ok: true };
  }

  async function open(account, topic, { isCurrent = () => true } = {}) {
    if (!allowed(account)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (!VIEW_TOPICS.includes(topic)) return { ok: false, code: 'INVALID' };
    sweepRequests();
    // 여는 순간의 새 확인으로만 정한다(GPT 여섯째 검수 GA3). 확인이 실패하면 「없음」이 아니라 「확인하지 못함」이다(여덟째 GA5)
    const eng = await engineFresh();
    // 엔진을 확인하는 사이 로그아웃하거나 계정이 바뀌었으면 앞 계정으로 열지 않는다(GPT workbackup-solio-one-be-20261127 A3)
    if (!still(isCurrent)) return { ok: false, code: 'NOT_AVAILABLE' };
    if (eng.error) return { ok: false, code: 'ENGINE_UNKNOWN' };
    if (!eng.installed) return { ok: false, code: 'NO_ENGINE' };
    // 호스트가 있는 엔진은 방 안에 그 화면을 연다(SOLIO_ONE_CLIENT.md 2.2)
    const inRoom = openDoor(account.synk_user_id, eng, topic);
    if (inRoom) return inRoom.ok ? { ok: true, view: true } : { ok: false, code: inRoom.code || 'OPEN_FAILED' };
    // 옛 엔진은 지금처럼 엔진 창을 연다. 방이 여는 두 낱말은 엔진의 가까운 화면으로 바꾼다(4장 1)
    const word = OLD_TOPIC[topic] || topic;
    try { await openExternal(`synk-workbackup:open?topic=${word}`); return { ok: true }; } catch { return { ok: false, code: 'OPEN_FAILED' }; }
  }

  /* 끝난 설치 결과(오류 · 완료)를 지우고 처음 화면으로 */
  function dismiss(account) { if (allowed(account) && !busy) setInstall('idle'); if (allowed(account) && !updating && ['done', 'error'].includes(update.phase)) update = { phase: 'idle', code: null, version: null, at: now() }; return { ok: true }; }

  /* 로그인 알림마다: 남은 setup 요청을 치우고, 방 안의 화면이 다른 계정의 것이면 닫는다(bye) */
  function accountChangedTo(who = undefined) {
    accountChanged();
    if (who !== undefined) { try { door?.accountChanged(typeof who === 'string' ? who : null); } catch { /* 자리가 없다 */ } }
  }

  return { snapshot, start, open, dismiss, oneClick, accountChanged: accountChangedTo, closeView, placeView, openWindow, updateEngine, jobRunning: () => lastJob, whenIdle: () => busy || Promise.resolve(), whenUpdated: async () => { while (updating) await wait(10); } };
}

module.exports = {
  createSolioBackup, previewAllowed, statusPaths, normalizeStatus, readStatus, decideView, readEngine, parseSignature, verifySignature,
  validateFeed, fetchFeed, writeSetupRequest, holdSetup, digestFile, publicKey, failureCode, readUpdateRecord,
  FORMAT, FEED_URL, STATES, ATTENTION, OPEN_TOPICS, VIEW_TOPICS, HOST_MIN, ENGINE_KEYS, PREVIEW_SALT, PREVIEW_ACCOUNTS, UNINSTALL_KEY, CHECKING_AFTER, HOLDER_SCRIPT, ENGINE_SCRIPT,
};
