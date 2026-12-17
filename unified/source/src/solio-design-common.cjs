'use strict';
/*
 * 솔리오 디자인실과 사업계획서 정본이 함께 쓰는 회원 식별 · 경로 경계 · 글 정리 도우미(설계 2.0, 2026-12-08).
 * - memberSubjectHash 하나로 SolioCanon/<hash>, SolioDesign/<hash>, tokens.json, mcp-log.jsonl의 이름이 늘 같다.
 * - 파일 쓰기는 solio-motif-lock.cjs의 락 · 원자 쓰기(0o600, 링크 거부, rootBoundary)를 그대로 쓴다.
 * - 저장과 AI 전송 전 글은 hasSecret으로 막고, 개인 식별자(주민번호 · 계좌 · 전화 · 사설 경로)는 가린다.
 */
const path = require('node:path');
const fsSync = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const guard = require('./write-guard.cjs');
require('./solio-motif-lock.cjs').useFs(guard); // 잠금과 원자 쓰기도 같은 쓰기 확인을 지난다
const {createHash, randomBytes} = require('node:crypto');
const {atomicWriteFile, ensureDirSafe, readJsonSafe: rawReadJsonSafe, withFileLock, assertNotSymlink, sha256Hex} = require('./solio-motif-lock.cjs');
const {hasSecret: baseHasSecret, CONTROL} = require('./solio-member-file.cjs');
const {maskSensitive} = require('./bizplan-profile-schema.cjs');
// r5 GA2 · r7 GE1: 마크다운 밑줄(_AQ...._) 안의 Google AI Studio AQ. 키도 금고와 같은 경계((?<![A-Za-z0-9]))로 탐지 · 가린다
const GEMINI_AQ_RE = /(?<![A-Za-z0-9])AQ\.[A-Za-z0-9._-]{20,}/g;
const hasSecret = text => typeof text === 'string' && (baseHasSecret(text) || /(?<![A-Za-z0-9])AQ\.[A-Za-z0-9._-]{20,}/.test(text));

const SUBJECT = /^[0-9a-f]{32}$/;
const fail = (code, extra = {}) => Object.assign(new Error(code), {code, ...extra});

function memberSubjectHash(synkUserId) {
  if (typeof synkUserId !== 'string' || !synkUserId) throw fail('ACCOUNT');
  return createHash('sha256').update('synk-solio-member:' + synkUserId).digest('hex').slice(0, 32);
}
const userDataTag = userData => createHash('sha256').update(path.resolve(String(userData))).digest('hex').slice(0, 16);

/* 지금 로그인한 회원. getAuthState는 main의 accountStatus 꼴({signedIn, account:{synk_user_id}, sessionGeneration})이다 */
function loginOf(getAuthState) {
  let s;
  try { s = getAuthState(); } catch { return null; }
  const id = s?.signedIn === true ? s.account?.synk_user_id : null;
  if (typeof id !== 'string' || !id) return null;
  // GC10: 세대 값이 없거나 정수가 아닌 인증 상태는 유효 세대로 치지 않는다(재로그인과 섞이지 않게)
  if (!Number.isSafeInteger(s.sessionGeneration) || s.sessionGeneration < 0) return null;
  return {id, subjectHash: memberSubjectHash(id), generation: s.sessionGeneration};
}
const sameLogin = (getAuthState, held) => { const cur = loginOf(getAuthState); return !!held && !!cur && cur.id === held.id && cur.generation === held.generation; };
const sessionStampOf = who => (who && SUBJECT.test(who.subjectHash) && Number.isSafeInteger(who.generation) && who.generation >= 0
  ? sha256Hex(`synk-solio-session:${who.subjectHash}:${who.generation}`).slice(0, 32) : null);

/* 한 줄 글: 제어 글자와 겹친 빈칸을 한 칸으로, 글자 수 상한 */
const clean = (v, n) => [...(typeof v === 'string' ? v : '').toWellFormed().replace(new RegExp(CONTROL.source, 'g'), ' ').replace(/\s+/g, ' ').trim()].slice(0, n).join('').trim();
/* 여러 줄 글: 줄바꿈만 남기고 나머지 제어 글자는 지운다 */
const cleanMulti = (v, n) => [...(typeof v === 'string' ? v : '').toWellFormed().replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()].slice(0, n).join('').trim();
/* 개인 식별자를 가린 글. 원문과 다르면 가림 표시([가림])가 들어간다 */
const scrub = text => (typeof text === 'string' && text ? maskSensitive(text.replace(GEMINI_AQ_RE, '[가림]')) : '');
/* 비밀값 꼴이면 SECRET_DETECTED (GD7: JSON 이스케이프로 줄바꿈 경계가 깨지지 않게 문자열 원문을 재귀 검사) */
function assertNoSecret(value) {
  const seen = new Set();
  const walk = v => {
    if (v === null || v === undefined) return;
    if (typeof v === 'string') { if (hasSecret(v)) throw fail('SECRET_DETECTED'); return; }
    if (typeof v !== 'object') return;
    if (seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) { for (const item of v) walk(item); return; }
    for (const [k, item] of Object.entries(v)) {
      if (hasSecret(k)) throw fail('SECRET_DETECTED');
      walk(item);
    }
  };
  walk(value);
}
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeId = v => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{5,79}$/.test(v);
/* 한국 날짜 열쇠(일일 상한) */
const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/* 저장소 한 칸: <root>/<subjectHash>/ 아래만 읽고 쓴다 */
function memberRoot(root, subjectHash) {
  if (!SUBJECT.test(subjectHash)) throw fail('ACCOUNT');
  return path.join(path.resolve(root), subjectHash);
}
async function readJsonSafe(targetPath, fallback = null, opts = {}) {
  if (opts?.checkParentsUpTo) {
    try { await assertNotSymlink(targetPath, {checkParentsUpTo: opts.checkParentsUpTo}); }
    catch (err) {
      if (err?.code === 'ENOENT') return fallback;
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      if (opts?.strict) throw err;
      return fallback;
    }
  }
  return rawReadJsonSafe(targetPath, fallback, opts);
}
/* GD2 · GB4 · GF2: checkpoint가 주어지면 임시 파일 동기화 뒤 renameSync 직전과 매 재시도마다 같은 턴에서 세션을 확인한다 */
async function writeJson(target, value, rootBoundary, opts = {}) {
  const text = JSON.stringify(value, null, 2) + '\n';
  const checkpoint = typeof opts?.checkpoint === 'function' ? opts.checkpoint : null;
  if (!checkpoint) {
    await atomicWriteFile(target, text, {mode: 0o600, rootBoundary});
    return;
  }
  const dir = path.dirname(target);
  await ensureDirSafe(dir, rootBoundary);
  await assertNotSymlink(target, {checkParentsUpTo: rootBoundary});
  if (!checkpoint()) throw fail('AUTH_CHANGED');
  const tmpPath = path.join(dir, `.${path.basename(target)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    const fh = await fsp.open(tmpPath, 'wx', 0o600);
    try {
      await fh.writeFile(Buffer.from(text, 'utf8'));
      await fh.sync();
    } finally {
      await fh.close();
    }
    if (process.platform !== 'win32') {
      try { await fsp.chmod(tmpPath, 0o600); } catch { /* best-effort */ }
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!checkpoint()) throw fail('AUTH_CHANGED');
      try {
        fsSync.renameSync(tmpPath, target);
        return;
      } catch (err) {
        if ((err?.code === 'EPERM' || err?.code === 'EBUSY') && attempt < 3) {
          await new Promise(r => setTimeout(r, 25 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    try { await fsp.unlink(tmpPath); } catch { /* best-effort */ }
    throw err;
  }
}

module.exports = {memberSubjectHash, userDataTag, loginOf, sameLogin, sessionStampOf, clean, cleanMulti, scrub, assertNoSecret, hasSecret, plainObject, safeId, kstDay,
  memberRoot, writeJson, fail, SUBJECT, atomicWriteFile, ensureDirSafe, readJsonSafe, withFileLock, assertNotSymlink, sha256Hex};
