'use strict';

// Complete the existing, approved publication handoff. This module never posts
// content, changes approval, or implements a second DM sender.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const publisher = require('./sns-publisher.js');
const stable = value => Array.isArray(value) ? '[' + value.map(stable).join(',') + ']'
  : value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
    : JSON.stringify(value);
const hash = value => crypto.createHash('sha256').update(stable(value)).digest('hex');
// retry_later(12-14): Talk가 아무것도 쓰지 않았거나 결과를 아직 모른다 — 같은 승인으로 다시 불러도 등록 파일이 둘 생기지 않는다
const pending = new Set(['awaiting_sync', 'pending_catchup', 'needs_reconciliation', 'retry_later']);
const SAFE_REASON = /^[a-z][a-z0-9_]{2,59}$/;
const need = (ok, message) => { if (!ok) throw new Error(message); };

/**
 * 12-14 재설계 — 결과를 모르는 지난 쓰기(끊긴 업로드 · 죽은 실행 · 시간 초과)를 여기서 「등록 행이 이미 있을 때만 잇기」로 막지 않는다.
 * Talk 등록 도구가 자료 폴더를 직접 읽어 판정한다: 우리가 승인한 등록 파일이면 이어서 등록하고, 폴더가 확실히 비었으면(10분 뒤) 다시 올리고,
 * 다른 등록 파일이면 사람(manifest_conflict)에게 넘긴다. 업로더도 등록 파일이 하나라도 있으면 쓰지 않아 두 번째 파일은 생기지 않는다.
 * 이 함수는 승인 · 게시물 지문이 처음 시도와 같은지만 지키고, 끝나지 않은 결과는 정형 상태와 사유만 남겨 다음 회차가 다시 부르게 둔다.
 */
function createRegistration({ readHandoff, invoke, loadStatus, saveStatus, clock = () => new Date().toISOString() }) {
  return { async run() {
    const handoff = readHandoff(), fingerprint = hash(handoff);
    const previous = loadStatus();
    need(!previous || previous.fingerprint === fingerprint, 'DM 등록 기록과 현재 승인·게시물이 다릅니다.');
    if (previous?.state === 'registered') return { ok: true, state: 'registered', routing_code: previous.routing_code, catchup_verified: true, reused: true };
    const save = result => {
      // Only fixed states, a safe reason code and a routing code leave the private Talk journal.
      const value = { fingerprint, state: result.state, updatedAt: clock() };
      if (result.state === 'registered') value.routing_code = result.routing_code;
      if (SAFE_REASON.test(result.reason || '')) value.reason = result.reason;
      saveStatus(value);
      return { ...result, ...(value.reason ? { reason: value.reason } : {}), automatic_retry: false };
    };
    need(hash(readHandoff()) === fingerprint, 'DM 등록을 준비하는 동안 승인·게시물이 바뀌었습니다.');
    saveStatus({ fingerprint, state: 'registering', updatedAt: clock() });
    let result;
    // 시간 초과 · 비정상 종료 — Talk 쪽 잠금 표시와 기록이 남아 다음 호출이 폴더로 판정한다
    try { result = await invoke({ apply: true }); }
    catch { return save({ ok: false, state: 'retry_later', reason: 'talk_unconfirmed' }); }
    if (result?.ok === true && result.state === 'registered' && result.catchup_verified === true && /^D\d{4,}$/.test(result.routing_code || '')) {
      return save({ ok: true, state: 'registered', routing_code: result.routing_code, catchup_verified: true });
    }
    const reason = SAFE_REASON.test(result?.reason || '') ? result.reason : undefined;
    return save({ ok: false, state: pending.has(result?.state) ? result.state : 'needs_reconciliation', ...(reason ? { reason } : {}) });
  } };
}

/**
 * 12-14 — 등록 파일을 올릴 Drive 열쇠. 메신저 연결(공용 clasp 앱 — 전 세계 clasp 사용자와 Drive 호출 한도를 나눠 한도에 자주 걸렸다) 대신
 * SYNK 전용 앱의 Drive 열쇠(~/.synk-drive-unmet23/drive-oauth.json, SYNK_REELS_DM_UPLOAD_OAUTH로 바꿈)를 Talk에 비공개 임시 연결 파일로 준다.
 * 서버도 같은 전용 앱의 읽기 전용 열쇠라 어느 앱이 만든 등록 파일이든 읽는다. 열쇠 파일이 없거나 Drive 전체 권한이 아니면 null(메신저 연결을 쓴다).
 */
const DRIVE_FULL_SCOPE = 'https://www.googleapis.com/auth/drive';
const defaultUploadKeyFile = (env = process.env) => env.SYNK_REELS_DM_UPLOAD_OAUTH || path.join(os.homedir(), '.synk-drive-unmet23', 'drive-oauth.json');
function uploadRegistryFrom(keyFile, registryFile) {
  if (!keyFile || !fs.existsSync(keyFile)) return null;
  let key;
  try { key = JSON.parse(fs.readFileSync(keyFile, 'utf8').replace(/^﻿/, '')); } catch { return null; }
  const raw = key?.tokens?.default || key;
  const credentials = { client_id: raw?.client_id, client_secret: raw?.client_secret, refresh_token: raw?.refresh_token };
  if (!Object.values(credentials).every(v => typeof v === 'string' && v.length > 0 && v.length <= 8192)) return null;
  const email = String(key?.email || '').trim().toLowerCase();
  if (!email.includes('@') || !String(key?.scope || '').split(/\s+/).includes(DRIVE_FULL_SCOPE)) return null;
  writeJson(registryFile, { version: 1, source: 'dedicated-drive-key', connections: [{ id: 'dm-upload', email, credentials }] });
  return registryFile;
}

function readJson(file, max = 32768) {
  const data = fs.readFileSync(file);
  need(data.length <= max, 'DM 등록 기록이 허용 크기를 넘었습니다.');
  return JSON.parse(data);
}
function writeJson(file, value) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  try { fs.renameSync(temp, file); } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function acquireLock(file) {
  let recovered=false;
  for(let attempt=0;attempt<2;attempt++){
    try{
      const fd=fs.openSync(file,'wx',0o600),owner={pid:process.pid,startedAt:new Date().toISOString(),token:crypto.randomUUID()};
      fs.writeFileSync(fd,JSON.stringify(owner));return {fd,recovered,token:owner.token};
    }catch(error){
      if(error.code!=='EEXIST')throw error;
      // Missing/malformed/legacy owner metadata is not proof that a process
      // died. EPERM and a reused live PID also remain locked.
      try{
        const before=fs.statSync(file),bytes=fs.readFileSync(file);
        if(bytes.length>1024)return null;
        const owner=JSON.parse(bytes);
        if(!Number.isSafeInteger(owner.pid)||owner.pid<=0)return null;
        try{process.kill(owner.pid,0);return null;}catch(probe){if(probe.code!=='ESRCH')return null;}
        const after=fs.statSync(file);
        if(before.ino!==after.ino||before.birthtimeMs!==after.birthtimeMs||before.mtimeMs!==after.mtimeMs||!bytes.equals(fs.readFileSync(file)))return null;
        fs.unlinkSync(file);recovered=true;
      }catch{return null;}
    }
  }
  return null;
}
function releaseLock(file,lock){
  fs.closeSync(lock.fd);
  try{if(readJson(file,1024).token===lock.token)fs.unlinkSync(file);}catch{/* Never remove another process's lock. */}
}
/** Talk 자식에게 넘길 환경 — 데이터 저장소(SYNK_SNS_PUBLISHER_ROOT)와 git 밖 미디어 보조 저장소(SYNK_SNS_MEDIA_FALLBACK_ROOT) */
// GA3 — Windows 환경변수는 대소문자를 가리지 않는다. 지정 · 격리(null)할 때는 대소문자만 다른 상속 키까지 모두 지운다.
function dropEnvKey(env, name) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(env)) if (key.toLowerCase() === lower) delete env[key];
}
function talkEnv(repoRoot, mediaFallbackRoot, base = process.env) {
  const env = { ...base };
  if (repoRoot) { dropEnvKey(env, 'SYNK_SNS_PUBLISHER_ROOT'); env.SYNK_SNS_PUBLISHER_ROOT = path.resolve(repoRoot); }
  if (mediaFallbackRoot) { dropEnvKey(env, 'SYNK_SNS_MEDIA_FALLBACK_ROOT'); env.SYNK_SNS_MEDIA_FALLBACK_ROOT = path.resolve(mediaFallbackRoot); }
  else if (mediaFallbackRoot === null) dropEnvKey(env, 'SYNK_SNS_MEDIA_FALLBACK_ROOT');
  return env;
}

function invokeTalk({ script, publisherRoot, repoRoot, mediaFallbackRoot, planFile, itemId, registry, journal, live, node = process.execPath, spawnImpl = spawn, timeoutMs = 420000 }, { apply }) {
  const args = [script, '--publisher-root', publisherRoot, '--plan', planFile, '--item', itemId, '--registry', registry, '--journal', journal];
  if (live) args.push('--운영');
  if (apply) args.push('--apply');
  return new Promise((resolve, reject) => {
    // Talk CLI는 publisherRoot의 최신 코드를 불러오고, 계획 속 상대 경로는 데이터 저장소(repoRoot) 기준으로 푼다.
    const env = talkEnv(repoRoot, mediaFallbackRoot);
    const child = spawnImpl(node, args, { env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', oversized = false, timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.stdout.on('data', data => {
      if (Buffer.byteLength(output) + data.length > 65536) { oversized = true; child.kill(); }
      else output += data.toString('utf8');
    });
    // The CLI may mention a project ID on stderr. Consume it without echoing
    // raw provider errors or credentials to the caller.
    child.stderr.on('data', () => {});
    child.once('error', () => { clearTimeout(timer); reject(new Error('DM 등록 도구를 실행하지 못했습니다.')); });
    child.once('close', code => {
      clearTimeout(timer);
      if (timedOut || oversized) return reject(new Error('DM 등록 결과를 확인해야 합니다.'));
      const lines = output.trim().split(/\r?\n/);
      let result;
      try { result = JSON.parse(lines.at(-1)); } catch { return reject(new Error('DM 등록 결과를 확인해야 합니다.')); }
      if (![0, 2].includes(code) || !result || typeof result !== 'object') return reject(new Error('DM 등록 결과를 확인해야 합니다.'));
      resolve(result);
    });
  });
}

async function registerPublication(planFile, itemId, options = {}) {
  need(path.isAbsolute(planFile), '게시 계획은 절대 경로로 지정해 주세요.');
  const publisherRoot = publisher.CODE_ROOT;
  const repoRoot = options.repoRoot || publisher.REPO_ROOT;
  const mediaFallbackRoot = options.mediaFallbackRoot === undefined ? publisher.MEDIA_FALLBACK_ROOT : options.mediaFallbackRoot;
  const talkRoot = options.talkRoot || process.env.SYNK_TALK_ROOT || path.join(os.homedir(), 'Documents', 'SYNK-talk');
  // git 밖 비공개 연결 파일 — 데이터 저장소 → 미디어 보조 저장소(공용 작업본) → 코드 위치 순으로 찾는다
  const registryAt = root => path.join(root, 'tools', 'company-messenger', 'data', 'drive-storage.json');
  const registryCandidates = [repoRoot, mediaFallbackRoot, publisherRoot].filter(Boolean).map(root => registryAt(root));
  // Runtime receipts never belong in a public repository or the content bundle.
  const stateRoot = options.stateRoot || path.join(os.homedir(), 'SYNK_보안', 'sns-dm-publications');
  // 전용 열쇠는 실제 운영 호출에만 쓴다 — registry를 따로 주거나 시험(invoke · live:false)이면 이 PC의 열쇠가 끼어들지 않는다
  const uploadKeyFile = options.uploadKeyFile !== undefined ? options.uploadKeyFile
    : (options.registry || options.invoke || options.live === false) ? null : defaultUploadKeyFile();
  for (const value of [talkRoot, stateRoot]) need(path.isAbsolute(value), 'DM 연결 경로는 절대 경로로 지정해 주세요.');
  const script = path.join(talkRoot, 'tools', 'synkbrief-publication.js');
  const readHandoff = options.readHandoff || (() => publisher.dmPublicationHandoff(planFile, itemId, { ...options, repoRoot, mediaFallbackRoot }));
  const handoff = readHandoff(); // Verify approval and exact source bytes before creating any state.
  const key = hash({ planFile: path.resolve(planFile), itemId });
  fs.mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
  const journal = path.join(stateRoot, key + '.journal.json'), status = path.join(stateRoot, key + '.status.json');
  const lock = path.join(stateRoot, key + '.lock');
  const ownedLock=acquireLock(lock);
  if(!ownedLock)return {ok:false,state:'registration_locked',automatic_retry:false,lockPath:lock};
  const uploadRegistry = path.join(stateRoot, key + '.registry.json');
  try {
    const registry = options.registry || uploadRegistryFrom(uploadKeyFile, uploadRegistry)
      || registryCandidates.find(file => fs.existsSync(file)) || registryAt(publisherRoot);
    need(path.isAbsolute(registry), 'DM 연결 경로는 절대 경로로 지정해 주세요.');
    if (!options.invoke) {
      for (const file of [script, registry]) need(fs.existsSync(file) && fs.statSync(file).isFile(), '기존 Talk 등록 도구와 비공개 Google 연결을 확인해 주세요.');
    }
    const run = createRegistration({
      readHandoff: () => {
        const current = readHandoff();
        need(hash(current) === hash(handoff), 'DM 승인·게시물이 바뀌었습니다.');
        return current;
      },
      invoke: options.invoke || (input => invokeTalk({ script, publisherRoot, repoRoot, mediaFallbackRoot, planFile, itemId, registry, journal, live: options.live !== false }, input)),
      loadStatus: () => fs.existsSync(status) ? readJson(status) : null,
      saveStatus: value => writeJson(status, value),
    });
    return await run.run();
  } finally {
    // 열쇠 사본은 실행하는 동안에만 둔다
    try { fs.rmSync(uploadRegistry, { force: true }); } catch { /* 다음 실행이 덮어쓴다 */ }
    releaseLock(lock,ownedLock);
  }
}

// GA4 · CA1 — 등록 전 확인 실패 근거는 이 모듈과 발행 도구가 직접 던지는 고정 검증 문구만 그대로 돌려준다.
// fs · JSON 원시 예외(비공개 경로 · 원고 조각이 들어갈 수 있다)와 그 밖의 글은 고정 문구로 바꾼다.
const SAFE_REGISTRATION_ERRORS = new Set([
  '게시 계획은 절대 경로로 지정해 주세요.',
  'DM 연결 경로는 절대 경로로 지정해 주세요.',
  '기존 Talk 등록 도구와 비공개 Google 연결을 확인해 주세요.',
  'DM 등록 기록과 현재 승인·게시물이 다릅니다.',
  'DM 등록을 준비하는 동안 승인·게시물이 바뀌었습니다.',
  'DM 승인·게시물이 바뀌었습니다.',
  'DM 등록 기록이 허용 크기를 넘었습니다.',
  'DM 등록 도구를 실행하지 못했습니다.',
  'DM 등록 결과를 확인해야 합니다.',
  '승인된 Instagram DM 항목이 필요합니다.',
  '현재 승인과 일치하는 게시 확인 기록이 필요합니다.',
]);
const GENERIC_REGISTRATION_ERROR = '등록 전 확인에 실패했어요.';
function safeRegistrationError(error) {
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  return SAFE_REGISTRATION_ERRORS.has(message) ? message : GENERIC_REGISTRATION_ERROR;
}

async function recordAndRegister(planFile, itemId, url, note, options = {}) {
  const repoRoot = options.repoRoot || publisher.REPO_ROOT;
  const receipt = publisher.recordInstagramPublication(planFile, itemId, url, note, { ...options, repoRoot });
  // 실패 근거(비밀값 없는 고정 문구)를 호출부가 대조용으로 남길 수 있게 돌려준다(CB4)
  // A registration failure must not turn a successful post into a failed post,
  // nor cause the publication command to create the post again.
  let registration;
  try { registration = await registerPublication(planFile, itemId, { ...options, repoRoot }); }
  catch (error) { registration = { ok: false, state: 'registration_blocked', automatic_retry: false, error: safeRegistrationError(error) }; }
  return { recorded: true, resultFile: receipt.resultFile, state: receipt.item.state, dm: registration };
}

module.exports = { createRegistration, invokeTalk, talkEnv, registerPublication, recordAndRegister, safeRegistrationError, GENERIC_REGISTRATION_ERROR, uploadRegistryFrom, defaultUploadKeyFile };
