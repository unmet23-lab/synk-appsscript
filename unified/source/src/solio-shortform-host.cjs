'use strict';
/*
 * 가게 숏폼 1단계 본체 호스트(main.cjs 전용). IPC 12개와 진행 알림, 범위를 좁힌 로컬 미디어 읽기 통로만 공개한다.
 *   synk:solio-shortform-{snapshot, save-asset, delete-asset, plan, render, revise-text, confirm-platform-ai-disclosure,
 *                         export-video, export-benchmark-draft, cancel, wipe, dismiss-notice}
 *   synk:solio-shortform-progress(알림) · synk:solio-shortform-media(읽기)
 * - 화면이 넘긴 파일 경로는 어떤 채널에서도 받지 않는다. 원장에 등록된 assetId · runId(^[a-z0-9]{8,32}$)와 가게 번호(storeId)만 받는다.
 *   반입은 본체의 네이티브 열기 대화상자, 저장은 네이티브 저장 대화상자에서만 경로를 얻는다.
 * - 회원은 getAuthState()의 로그인에서만 읽고, 가게는 회원이 허용받은 회사 부서를 SHA-256 앞 16자로 바꾼 storeId로만 찾는다.
 * - requestId 멱등: 같은 채널 · 같은 requestId는 같은 답을 돌려준다(진행 중이면 같은 약속, 끝났으면 기억한 답).
 */
const path = require('node:path');
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const S = require('./solio-shortform-store.cjs');
const P = require('./solio-shortform-planner.cjs');
const R = require('./solio-shortform-render.cjs');
const {createWinLock} = require('./solio-shortform-winlock.cjs');
const {createMacLock} = require('./solio-shortform-maclock.cjs');

const CHANNELS = Object.freeze(['snapshot', 'saveAsset', 'deleteAsset', 'plan', 'render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel', 'wipe', 'dismissNotice']);
const IPC_BY_CHANNEL = Object.freeze({
  snapshot: 'synk:solio-shortform-snapshot',
  saveAsset: 'synk:solio-shortform-save-asset',
  deleteAsset: 'synk:solio-shortform-delete-asset',
  plan: 'synk:solio-shortform-plan',
  render: 'synk:solio-shortform-render',
  reviseText: 'synk:solio-shortform-revise-text',
  confirmPlatformAiDisclosure: 'synk:solio-shortform-confirm-platform-ai-disclosure',
  exportVideo: 'synk:solio-shortform-export-video',
  exportBenchmarkDraft: 'synk:solio-shortform-export-benchmark-draft',
  cancel: 'synk:solio-shortform-cancel',
  wipe: 'synk:solio-shortform-wipe',
  dismissNotice: 'synk:solio-shortform-dismiss-notice',
});
const IPC_CHANNELS = Object.freeze(CHANNELS.map(c => IPC_BY_CHANNEL[c]));
const PROGRESS_CHANNEL = 'synk:solio-shortform-progress';
const MEDIA_CHANNEL = 'synk:solio-shortform-media';
const ERROR_CODES = Object.freeze(['AUTH_CHANGED', 'VALUE', 'NOT_FOUND', 'NOT_ALLOWED', 'STORAGE', 'SHORTFORM_WIPED', 'SHORTFORM_BUSY', 'SHORTFORM_STORAGE_FULL', 'FORBIDDEN_ASSET_SOURCE',
  'SHORTFORM_FILE_TYPE', 'SHORTFORM_IMAGE_TOO_LARGE', 'SHORTFORM_IMAGE_TOO_SMALL', 'SHORTFORM_IMAGE_ANIMATED', 'SHORTFORM_AUDIO_TOO_LARGE', 'SHORTFORM_AUDIO_TOO_LONG',
  'SHORTFORM_DECLARATION_CONFLICT', 'SHORTFORM_RIGHTS_REQUIRED', 'SHORTFORM_ASSET_LIMIT', 'SHORTFORM_IMPORT_CANCELLED', 'SHORTFORM_CONFIRM_TOKEN_INVALID', 'SHORTFORM_ASSET_DELETED',
  'SHORTFORM_ASSET_CHANGED', 'INSUFFICIENT_STORE_ASSETS', 'SHORTFORM_MASCOT_REQUIRED', 'SHORTFORM_BRAND_REQUIRED', 'SHORTFORM_DUPLICATE_STORYBOARD', 'SHORTFORM_UNVERIFIED_FACT',
  'SHORTFORM_SUBTITLE_OVERFLOW', 'SHORTFORM_STATIC_FREEZE', 'SHORTFORM_PLAN_INVALID', 'SHORTFORM_PLAN_IMPOSSIBLE', 'SHORTFORM_COST_LIMIT', 'ADAPTER_DISABLED', 'SECRET_IN_BRIEF',
  'SHORTFORM_FFMPEG_MISSING', 'RESOURCE_LIMIT', 'RENDER_TIMEOUT', 'RENDER_FAILED', 'RENDER_VERIFY_FAILED', 'RENDER_LOUDNESS', 'SHORTFORM_CANCELLED', 'SHORTFORM_NOT_READY',
  'SHORTFORM_NOT_CANCELLABLE', 'STALE_VERSION', 'SHORTFORM_MANIFEST_STALE', 'EXPORT_LOCK_UNSUPPORTED', 'EXPORT_VOLUME_UNSUPPORTED', 'SHORTFORM_EXPORT_BUSY', 'FORBIDDEN_EXPORT_DESTINATION', 'EXPORT_TARGET_EXISTS',
  'EXPORT_IO_ERROR', 'EXPORT_INCOMPLETE', 'EXPORT_COMMITTED_METRICS_PENDING', 'SHORTFORM_EXPORT_CANCELLED', 'SHORTFORM_FONT_MISSING']);
const REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;
/* 안내 한 줄의 바깥 번호(경로가 아니다): 16자 소문자 16진수 */
const NOTICE_ID = /^[a-f0-9]{16}$/;
const ID = S.ID;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const bad = () => ({ok: false, code: 'VALUE'});
/* 완성본 잠금 기록에 남길 식별값(멱등 재생 때 지금 디스크와 다시 대조한다). dev · ino 가운데 하나라도 없으면 null(모르는 값을 글자로 만들지 않는다) */
const lockIdOf = st => (st?.dev != null && st?.ino != null ? {dev: String(st.dev), ino: String(st.ino),
  ...(st.parentDev != null && String(st.parentDev) !== '' ? {parentDev: String(st.parentDev)} : {}),
  ...(st.parentIno != null && String(st.parentIno) !== '' ? {parentIno: String(st.parentIno)} : {})} : null);
const fail = S.fail;

/* 채널마다 받는 칸. 이 밖의 칸(경로 · 파일 이름 등)이 하나라도 있으면 VALUE */
const SHAPES = Object.freeze({
  snapshot: ['storeId', 'reason', 'roomSessionId', 'requestId'],
  saveAsset: ['storeId', 'kind', 'declaration', 'requestId'],
  deleteAsset: ['storeId', 'kind', 'assetId', 'expectedVersion', 'confirmToken', 'requestId'],
  plan: ['storeId', 'preset', 'brief', 'facts', 'brand', 'useAiCopy', 'bgmAssetId', 'adapter', 'requestId'],
  render: ['storeId', 'runId', 'requestId'],
  reviseText: ['storeId', 'runId', 'baseVersion', 'edits', 'activeEditSeconds', 'requestId'],
  confirmPlatformAiDisclosure: ['storeId', 'runId', 'version', 'mp4Sha256', 'requestId'],
  exportVideo: ['storeId', 'runId', 'version', 'requestId'],
  exportBenchmarkDraft: ['storeId', 'runId', 'requestId'],
  cancel: ['storeId', 'runId', 'requestId'],
  wipe: ['storeId', 'scope', 'confirmToken', 'requestId'],
  dismissNotice: ['storeId', 'noticeId', 'requestId'],
  media: ['storeId', 'runId', 'kind', 'assetId'],
});
const str = (v, max) => typeof v === 'string' && v.length <= max;
const given = v => v !== undefined && v !== null;
/* 고르기 칸(null 허용): 가게 번호(snapshot · 회원 통째 삭제 · 미디어 외 필수), 배경음 · 만드는 방식 · 가게 색 · 실행 · 자료 번호(선택일 때) */
function checkInput(channel, input) {
  if (!isObj(input) || !SHAPES[channel] || !Object.keys(input).every(k => SHAPES[channel].includes(k))) return null;
  for (const k of ['storeId', 'runId', 'assetId', 'requestId', 'roomSessionId', 'confirmToken', 'kind', 'scope', 'reason', 'preset', 'adapter', 'mp4Sha256', 'bgmAssetId']) {
    if (given(input[k]) && typeof input[k] !== 'string') return null;
  }
  if (given(input.storeId) && !S.STORE_ID.test(input.storeId)) return null;
  if (channel !== 'snapshot' && channel !== 'wipe' && channel !== 'media' && !S.STORE_ID.test(input.storeId || '')) return null;
  if (channel !== 'snapshot' && channel !== 'media' && !REQUEST_ID.test(input.requestId || '')) return null;
  if (channel === 'snapshot' && given(input.requestId) && !REQUEST_ID.test(input.requestId)) return null;
  for (const k of ['runId', 'assetId', 'bgmAssetId']) if (given(input[k]) && !ID.test(input[k])) return null;
  if (['render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel'].includes(channel) && !ID.test(input.runId || '')) return null;
  switch (channel) {
    case 'snapshot':
      if (given(input.reason) && !['enter_room', 'poll', 'refresh'].includes(input.reason)) return null;
      if (input.reason === 'enter_room' && !/^[A-Za-z0-9_-]{8,80}$/.test(input.roomSessionId || '')) return null;
      break;
    case 'saveAsset': if (!S.KINDS.includes(input.kind) || !isObj(input.declaration)) return null; break;
    case 'deleteAsset':
      if (!S.KINDS.includes(input.kind) || !ID.test(input.assetId || '') || !Number.isSafeInteger(input.expectedVersion) || !str(input.confirmToken, 2000)) return null; break;
    case 'plan':
      if (!P.PRESET_IDS.includes(input.preset) || !str(input.brief, 1200) || !isObj(input.facts)) return null;
      if (given(input.brand) && !isObj(input.brand)) return null;
      if (given(input.useAiCopy) && typeof input.useAiCopy !== 'boolean') return null;
      if (given(input.adapter) && !Object.hasOwn(P.ADAPTERS, input.adapter)) return null;
      break;
    case 'reviseText':
      if (!Number.isSafeInteger(input.baseVersion) || !isObj(input.edits)) return null;
      if (given(input.activeEditSeconds) && (typeof input.activeEditSeconds !== 'number' || !Number.isFinite(input.activeEditSeconds) || input.activeEditSeconds < 0)) return null;
      break;
    case 'confirmPlatformAiDisclosure': if (!Number.isSafeInteger(input.version) || !S.SHA.test(input.mp4Sha256 || '')) return null; break;
    case 'exportVideo': if (!Number.isSafeInteger(input.version)) return null; break;
    case 'wipe':
      if (!['store', 'member'].includes(input.scope) || !str(input.confirmToken, 2000)) return null;
      if (input.scope === 'store' && !S.STORE_ID.test(input.storeId || '')) return null;
      break;
    case 'dismissNotice': if (typeof input.noticeId !== 'string' || !NOTICE_ID.test(input.noticeId)) return null; break;
    case 'media':
      if (!S.STORE_ID.test(input.storeId || '') || !['video', 'strip', 'asset'].includes(input.kind)) return null;
      if (input.kind === 'asset' ? !ID.test(input.assetId || '') : !ID.test(input.runId || '')) return null;
      break;
    default: break;
  }
  return input;
}
const IMAGE_FILTERS = [{name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp']}];
const AUDIO_FILTERS = [{name: '음원', extensions: ['wav', 'mp3', 'm4a']}];

function createSolioShortformHost({userData, getAuthState, departments = async () => [], brandSnapshot = null, aiCopy = null, dialog = null, ffmpeg = null,
  winlock = null, maclock = null, appRoot = null, repoRoot = null, now = Date.now, onProgress = () => {}, limits = {}, hooks = {}, io = undefined} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState is required');
  // 내보내기 잠금: 주입한 잠금이 없으면 macOS는 동봉 도우미의 UF_IMMUTABLE 잠금(maclock: 도우미 경로 · 봉인 SHA-256),
  // Windows는 커널 배타 핸들 잠금, 그 밖의 OS는 늘 EXPORT_LOCK_UNSUPPORTED다
  const lock = winlock || (process.platform === 'darwin' ? createMacLock(maclock || {}) : process.platform === 'win32' ? createWinLock() : createWinLock({platform: process.platform}));
  // 크래시로 남은 macOS 불변 플래그는 저널 복구가 (dev, ino, ctimeSec, ctimeNsec)가 모두 같은 고객 파일에서만 푼다(Windows 잠금은 핸들이 닫히면 끝나 필요 없다)
  const clearImmutable = typeof lock.clearImmutableByIdentity === 'function' ? (p, st) => lock.clearImmutableByIdentity(p, st) : null;
  // 잠금 안내 배너의 자동 해제: (dev, ino)가 같은 고객 파일에 불변 플래그가 아직 남았는지 읽기 전용으로만 다시 본다(macOS 도우미가 있을 때만)
  const isImmutable = typeof lock.isImmutableByIdentity === 'function' ? (p, st) => lock.isImmutableByIdentity(p, st) : null;
  const store = S.createShortformStore({userData, getAuthState, now, appRoot, repoRoot, limits, hooks, clearImmutable, isImmutable, ...(io ? {io} : {})});
  const ff = ffmpeg && typeof ffmpeg.ffmpeg === 'function' ? ffmpeg : R.createFfmpeg(ffmpeg || {});
  const progress = p => { try { onProgress(p); } catch { /* 무시 */ } };
  const ops = R.createRenderOps({store, ff, winlock: lock, dialog, now, hooks, onProgress: progress});
  const inflight = new Map();
  const answers = new Map();
  const running = new Set(); // 끝나기를 기다릴 모든 호출(dispose가 본다)
  let disposed = false;
  /* 통째 삭제가 시작된 횟수(회원 '*' · 가게별). 가게를 아직 모르는 호출이 부서 조회를 기다리는 사이 지워졌는지 본다 */
  const wipeCounts = new Map();
  const wipeCountOf = (hash, key) => wipeCounts.get(hash + '/' + key) || 0;
  function wipeMark(hash) {
    const before = new Map([...wipeCounts].filter(([k]) => k.startsWith(hash + '/')));
    return sid => ['*', sid || '*'].some(k => wipeCountOf(hash, k) !== (before.get(hash + '/' + k) || 0));
  }
  /* 계정 바뀜 판단 열쇠: 로그인 여부 · 회원 · 세션 세대 */
  const authKeyOf = st => [st?.signedIn === true, st?.signedIn === true ? (st?.account?.synk_user_id ?? null) : null, st?.signedIn === true ? (st?.sessionGeneration ?? null) : null].join('|');
  let lastAuthKey = null;
  try { lastAuthKey = authKeyOf(getAuthState()); } catch { lastAuthKey = null; }

  /* 회원이 허용받은 회사 부서 → 가게 */
  const storesOf = depts => (Array.isArray(depts) ? depts : []).filter(d => isObj(d) && typeof d.id === 'string' && d.id && d.compartment !== 'personal')
    .map(d => ({storeId: S.storeIdOf(d.id), departmentId: d.id, name: typeof d.name === 'string' ? P.clean(d.name).slice(0, 40) : ''}));
  async function holdOf() {
    const login = store.login.login();
    if (!login) return null;
    let auth = null;
    try { auth = getAuthState(); } catch { auth = null; }
    const account = {...(auth?.account || {}), synk_user_id: login.id, sessionGeneration: login.generation};
    let depts = [];
    try { depts = await departments(account); } catch { depts = []; }
    if (!store.login.same({id: login.id, generation: login.generation})) return null;
    return {id: login.id, generation: login.generation, account, hash: S.memberHashOf(login.id), stores: storesOf(depts)};
  }
  const sameLogin = held => store.login.same({id: held.id, generation: held.generation});
  /* 지금 화면 앞의 사람이 그 회원(A)이라고 확인되면 그 로그인 상태를, 아니면 null을 돌려준다. null이면 A의 고객 폴더 경로(보존 목록)를
     한 줄도 돌려주지 않는다: 다른 회원(B)의 로그인, 로그아웃(누가 답을 받는지 알 수 없다), 읽기 실패 · 불분명한 모양 모두 null이다(fail-closed).
     같은 회원의 세션 세대 갱신은 확인된 것으로 본다 */
  const sameMemberState = held => {
    let st;
    try { st = getAuthState(); if (!isObj(st) || st.signedIn !== true) return null; const uid = st.account?.synk_user_id; return uid !== undefined && uid !== null && String(uid) !== '' && String(uid) === String(held.id) ? st : null; } catch { return null; }
  };
  const memberUnconfirmed = held => sameMemberState(held) === null;
  /* 로그인이 그대로일 때, 지금 다시 읽은 부서 권한에 그 가게가 있는지(읽기 실패 · 로그인 바뀜이면 false) */
  async function storeAllowedNow(held, sid) {
    if (!sameLogin(held)) return false;
    let depts = null;
    try { depts = await departments(held.account); } catch { return false; }
    return sameLogin(held) && storesOf(depts).some(x => x.storeId === sid);
  }
  /* 고객 경로를 답에 싣기 바로 앞: 확인된 그 회원이 지금 권한을 가진 가게의 항목만 남긴다(세션 세대가 갱신됐으면 새 세션으로 읽는다) */
  async function visibleRows(held, rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return [];
    const ids = await allowedStoreIds(held);
    return ids ? list.filter(r => ids.has(r.storeId)) : [];
  }
  /* 확인된 그 회원이 지금 권한을 가진 가게 번호 집합. 로그인이 바뀌었거나 부서를 읽지 못하면 null(아무것도 싣지 않는다) */
  async function allowedStoreIds(held) {
    const st = sameMemberState(held);
    if (!st) return null;
    let depts = null;
    try { depts = await departments({...st.account, synk_user_id: held.id, sessionGeneration: st.sessionGeneration}); } catch { return null; }
    if (memberUnconfirmed(held)) return null;
    return new Set(storesOf(depts).map(x => x.storeId));
  }
  const storeOf = (held, storeId) => held.stores.find(s => s.storeId === storeId) || null;
  function errorOf(e) {
    const code = ERROR_CODES.includes(e?.code) ? e.code : e?.code === 'BROKEN' || e?.code === 'ENOSPC' ? 'STORAGE' : 'NOT_AVAILABLE';
    return {ok: false, code};
  }

  /* 멱등 답: 다시 부른 쪽이 화면을 이어 그릴 핵심 칸을 남긴다(JSON으로 옮길 수 있는 값만) */
  const REPLAY_KEYS = ['code', 'runId', 'assetId', 'version', 'cancelled', 'run', 'aiCopyAdopted', 'kind', 'sourceHadC2pa', 'cancelledRuns', 'preserved', 'manualToggleState',
    'c2paAiLabelCompliant', 'exportPath', 'manifestPath', 'draftPath', 'mp4Sha256', 'disclosure', 'unlockPending', 'dismissed', 'reason'];
  function replayOf(r) {
    const out = {ok: r?.ok === true};
    if (!isObj(r)) return out;
    for (const k of REPLAY_KEYS) {
      if (r[k] === undefined || typeof r[k] === 'function') continue;
      try { out[k] = JSON.parse(JSON.stringify(r[k])); } catch { /* 옮길 수 없는 값은 뺀다 */ }
    }
    return out;
  }
  /* 권한 · 로그인 · 지우기로 끝난 답은 기억하지 않는다(권한이 돌아오면 새로 해야 한다) */
  /* 잠깐의 실패(바쁨 · 취소 · 저장 오류 · 열쇠 만료)도 기억하지 않는다. 같은 requestId로 다시 하면 새로 해 본다 */
  const NO_RECORD = new Set(['AUTH_CHANGED', 'NOT_ALLOWED', 'SHORTFORM_WIPED', 'VALUE', 'SHORTFORM_BUSY', 'SHORTFORM_IMPORT_CANCELLED', 'SHORTFORM_EXPORT_CANCELLED',
    'SHORTFORM_EXPORT_BUSY', 'STORAGE', 'NOT_AVAILABLE', 'SHORTFORM_CONFIRM_TOKEN_INVALID']);
  const recordable = r => !(r?.ok === false && NO_RECORD.has(r.code));

  /* 작업 맥락: alive()는 로그인과 (이번 호출이 아는) 부서 권한, recheckStore()는 부서를 다시 읽어 확인한다 */
  function ctxOf(held, storeId, tok, reqKey = null) {
    let lost = false;
    return {hash: held.hash, storeId, tok, account: held.account, reqKey,
      alive: () => !lost && sameLogin(held) && !!storeOf(held, storeId),
      loggedIn: () => sameLogin(held),
      /* 같은 회원의 다른 가게(용량 정리 대상)의 부서 권한을 지금 다시 읽어 본다(실패 · 로그인 바뀜이면 false) */
      canAccessStore: sid => storeAllowedNow(held, sid),
      async recheckStore() {
        if (lost || !sameLogin(held)) return false;
        let depts = null;
        try { depts = await departments(held.account); } catch { return false; }
        if (!sameLogin(held)) return false;
        if (!storesOf(depts).some(x => x.storeId === storeId)) { lost = true; return false; }
        return !lost;
      },
      remember: reqKey ? (idx, r) => { if (recordable(r)) store.requestPut(idx, reqKey, replayOf(r)); } : null};
  }
  /* 저널 복구 · 잠금 해제 직전: 호출을 시작한 때의 부서 목록(held.stores)이 아니라 지금 로그인과 부서 권한을 다시 읽어, 없으면 던진다 */
  const authorizeOf = ctx => async () => { if (!(await ctx.recheckStore())) throw fail(ctx.loggedIn() ? 'NOT_ALLOWED' : 'AUTH_CHANGED'); };
  const guardOf = ctx => () => { if (!ctx.alive()) throw fail('AUTH_CHANGED'); store.checkEpoch(ctx.tok); };

  /* ── snapshot ── */
  const LIVE_LIMIT = 200;
  function runView(r) {
    const cuts = r.plan?.cuts || [];
    return {runId: r.runId, status: r.status, version: r.version || 0, preset: r.preset, createdAt: r.createdAt, error: r.error || null, mp4Sha256: r.mp4Sha256 || null,
      exported: store.exportedNow(r), editCount: r.editCount || 0, aiCopyAdopted: r.plan?.aiCopyAdopted === true,
      captions: cuts.map(c => ({index: c.index, kind: c.kind, text: c.caption?.text || '', lines: c.caption?.lines || [], frames: c.frames, source: c.caption?.source || 'local'})),
      accent: r.plan?.accent || null, accentChoices: r.plan?.accentChoices || [], lastPhrase: r.plan?.lastPhrase || '', brandName: r.plan?.brand?.brandName || '',
      disclosure: r.disclosure || null};
  }
  async function memberHasData(hash) {
    if ((await store.listStores(hash)).length) return true;
    return !!(await store.existingDir(store.memberSegs(hash)));
  }
  /* 방 열기의 부수 쓰기(방문 기록 · 멈춘 합성 되돌리기 · 저널 복구)는 디스크가 차도 방 조회를 막지 않는다 */
  const SOFT_WRITE = new Set(['ENOSPC', 'EDQUOT', 'STORAGE', 'EBUSY', 'EPERM', 'EACCES', 'EIO', 'RESOURCE_LIMIT']);
  async function softly(work) {
    try { await work(); return true; } catch (e) { if (SOFT_WRITE.has(e?.code)) return false; throw e; }
  }
  async function snapshot(held, value, storeId, tok) {
    const base = {ok: true, stores: held.stores.map(s => ({storeId: s.storeId, name: s.name})), storeId, canExport: lock.supported === true, presets: P.PRESET_IDS.map(id => ({id, label: P.PRESETS[id].label}))};
    if (!storeId) {
      // 허용 부서가 없어도 디스크에 남은 회원 자료는 통째로 지울 수 있어야 한다
      const member = (await memberHasData(held.hash)) ? store.issueWipeToken(held.hash, 'member', null, await store.wipeTargetVersion(held.hash, 'member', null)) : null;
      return {...base, assets: [], runs: [], aggregates: {visits14: 0, exported14: 0}, notices: [], wipeTokens: {member, store: null}, brand: null};
    }
    const st = storeOf(held, storeId);
    if (!st) return {ok: false, code: 'NOT_ALLOWED'};
    const ctx = ctxOf(held, storeId, tok);
    const guard = guardOf(ctx), authorize = authorizeOf(ctx);
    const release = store.beginMutation(held.hash, storeId, 'snapshot');
    let idx, targets;
    try {
      ({idx, targets} = await store.line(held.hash, async () => {
        guard();
        await authorize();
        let cur = await store.readIndex(held.hash, storeId);
        const exists = !!(await store.existingDir(store.storeSegs(held.hash, storeId)));
        let dirty = false;
        if (exists) {
          let reread = false;
          // 이전 부팅에서 멈춘 내보내기 저널을 복구한다(살아 있는 내보내기는 건드리지 않는다). 복구는 원장을 스스로 쓰므로 다시 읽기만 한다
          for (const runId of await store.listRunDirs(held.hash, storeId)) {
            if (ops.lockedRunsOf(ctx).has(runId)) continue;
            await softly(async () => {
              try { const r = await store.recoverJournalLocked(held.hash, storeId, runId, {guard, authorize, skipLive: j => ops.liveJournal(ctx)(runId, j), clearImmutable}); if (r.state !== 'none' && r.state !== 'live') reread = true; }
              catch (e) { if (e?.code !== 'EXPORT_COMMITTED_METRICS_PENDING') throw e; }
            }).then(ok => { if (!ok) reread = true; });
            // 성능 측정 초안 저널(draft-export-journal.json)도 같은 방식으로 복구한다(남은 UF_IMMUTABLE 해제 · 미완성 초안 안내)
            await softly(async () => {
              const r = await store.recoverDraftJournalLocked(held.hash, storeId, runId, {guard, authorize, skipLive: j => ops.liveJournal(ctx)(runId, j), clearImmutable});
              if (r.state !== 'none' && r.state !== 'live') reread = true;
            }).then(ok => { if (!ok) reread = true; });
            // 고아 스테이지 회수는 원장을 바꾸지 않는다
            await softly(() => store.reclaimOrphanStages(held.hash, storeId, runId, guard));
          }
          // 강제 종료로 남은 반입 임시 폴더(work-import-*)와 지우다 만 자산 파일을 쓸어 낸다
          if (typeof store.sweepOrphanAssets === 'function') {
            await softly(async () => { const r = await store.sweepOrphanAssets(held.hash, storeId, {guard, selfCount: 1}); if (r?.changed) reread = true; });
          }
          // 앞선 저장이 풀지 못하고 원장에 남긴 잠금(pendingUnlocks)은 드라이브가 다시 연결되거나 권한이 돌아왔으면 여기서 푼다
          if (clearImmutable && typeof store.drainPendingUnlocks === 'function') {
            await softly(async () => { const r = await store.drainPendingUnlocks(held.hash, storeId, {clearImmutable, guard, authorize}); if (r?.changed) reread = true; }).then(ok => { if (!ok) reread = true; });
          }
          // 잠금이 남았을 수 있다는 안내는 사용자가 Finder에서 풀었거나 파일을 치웠으면 여기서 내린다(읽기 전용 재조회, 모르면 그대로 둔다)
          if (isImmutable && typeof store.reconcileLockNotices === 'function') {
            await softly(async () => { const r = await store.reconcileLockNotices(held.hash, storeId, {isImmutable, guard, authorize}); if (r?.changed) reread = true; }).then(ok => { if (!ok) reread = true; });
          }
          if (reread) cur = await store.readIndex(held.hash, storeId);
          // 앱이 꺼져 멈춘 'rendering'은 다시 시도할 수 있게 되돌린다
          if (typeof ops.recoverStaleRuns === 'function') {
            let stale = false;
            const ok = await softly(async () => { stale = await ops.recoverStaleRuns(ctx, cur); });
            if (stale) dirty = true;
            if (!ok) cur = await store.readIndex(held.hash, storeId);
          }
        }
        store.rollIndex(cur);
        if (value.reason === 'enter_room' && store.recordOpened(cur, {roomSessionId: value.roomSessionId})) dirty = true;
        if (dirty) {
          await hooks.beforeSnapshotWrite?.({hash: held.hash, storeId});
          guard();
          // 쓰기가 실패해도(디스크 가득 등) 디스크에 있는 최신 원장으로 방을 연다
          if (!(await softly(() => store.writeIndex(held.hash, storeId, cur, guard)))) cur = await store.readIndex(held.hash, storeId);
        }
        // 화면에 내려 줄 판본과 같은 때의 지우기 열쇠 대상
        const t = {store: await store.wipeTargetVersion(held.hash, 'store', storeId), member: await store.wipeTargetVersion(held.hash, 'member', null)};
        return {idx: cur, targets: t};
      }));
    } finally { release(); }
    const rev = idx.rev;
    const assets = idx.assets.map(a => ({assetId: a.assetId, kind: a.kind, mascotName: a.declaration?.mascotName || null, width: a.width || null, height: a.height || null,
      durationSec: a.durationSec || null, aiGenerated: a.declaration?.aiGenerated, assetStyle: a.declaration?.assetStyle || null, createdAt: a.createdAt,
      deleteToken: store.issueDeleteToken(held.hash, storeId, {kind: a.kind, assetId: a.assetId, expectedVersion: rev})}));
    const runs = [...idx.runs].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, LIVE_LIMIT).map(runView);
    const wipeTokens = {store: store.issueWipeToken(held.hash, 'store', storeId, targets.store), member: store.issueWipeToken(held.hash, 'member', null, targets.member)};
    const brand = await P.readBrandKit(brandSnapshot, held.account, st.departmentId);
    // 배너는 돌려주기 바로 앞에 다시 대조한다
    const notices = await store.classifyCandidates(idx.unfinishedExportNotices);
    // 기다리는 사이 지우기가 시작 · 완료됐으면 옛 자산 목록을 내려 주지 않는다
    if (!store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
    if (!(await ctx.recheckStore())) return {ok: false, code: sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED'};
    return {...base, rev, assets, runs, aggregates: store.rolling(idx), notices, wipeTokens,
      brand: brand ? {source: brand.source, brandName: brand.brandName, primary: brand.primary, secondary: brand.secondary} : null, busy: ops.isBusy()};
  }

  /* ── 자산 반입 ── */
  /* 고른 파일을 한 번만 열어, 열린 것이 검증한 그 정규 파일인지(dev · ino) 본 뒤 같은 손잡이로 읽는다 */
  async function readPicked(real, limit, tooLarge) {
    // 열기 전에 경로가 가리키는 것을 먼저 적어 두고, 연 손잡이가 그 파일인지 대조한다(열고 난 뒤 바꿔치기를 잡는다)
    const ls = await fsp.lstat(real, {bigint: true});
    if (!ls.isFile()) throw fail('FORBIDDEN_ASSET_SOURCE');
    if (ls.size > BigInt(limit)) throw fail(tooLarge);
    const fd = await fsp.open(real, fs.constants.O_RDONLY);
    try {
      const st = await fd.stat({bigint: true});
      if (!st.isFile() || ls.dev !== st.dev || ls.ino !== st.ino) throw fail('FORBIDDEN_ASSET_SOURCE');
      if (st.size > BigInt(limit)) throw fail(tooLarge);
      const bytes = await fd.readFile();
      if (bytes.length > limit) throw fail(tooLarge);
      return bytes;
    } finally { await fd.close().catch(() => {}); }
  }
  /* 개수 한도(마스코트 10종 · 각 4컷, 매장 사진, 음원) */
  function checkCounts(idx, kind, declaration) {
    if (kind === 'mascot') {
      const names = new Set(idx.assets.filter(a => a.kind === 'mascot').map(a => a.declaration.mascotName));
      if (!names.has(declaration.mascotName) && names.size >= store.limits.mascots) throw fail('SHORTFORM_ASSET_LIMIT');
      if (idx.assets.filter(a => a.kind === 'mascot' && a.declaration.mascotName === declaration.mascotName).length >= store.limits.mascotCuts) throw fail('SHORTFORM_ASSET_LIMIT');
    } else if (idx.assets.filter(a => a.kind === kind).length >= (kind === 'bgm' ? store.limits.audio : store.limits.photos)) throw fail('SHORTFORM_ASSET_LIMIT');
  }
  async function saveAsset(held, value, tok, reqKey) {
    const declaration = S.checkDeclaration(value.kind, value.declaration, now());
    const ctx = ctxOf(held, value.storeId, tok, reqKey);
    const guard = guardOf(ctx), authorize = authorizeOf(ctx);
    // 네이티브 열기 대화상자(대기 중에는 활성 변이로 등록하지 않는다)
    const picked = dialog ? await dialog.open({kind: value.kind, filters: value.kind === 'bgm' ? AUDIO_FILTERS : IMAGE_FILTERS}) : null;
    if (!store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
    if (!sameLogin(held)) return {ok: false, code: 'AUTH_CHANGED'};
    if (!picked) return {ok: false, code: 'SHORTFORM_IMPORT_CANCELLED'};
    // 대화상자를 여는 동안 부서 권한이 회수됐을 수 있다
    if (!(await ctx.recheckStore())) return {ok: false, code: sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED'};
    const release = store.beginMutation(held.hash, value.storeId, 'saveAsset');
    let work = null;
    try {
      guard();
      const real = store.checkSourcePath(picked);
      const tooLarge = value.kind === 'bgm' ? 'SHORTFORM_AUDIO_TOO_LARGE' : 'SHORTFORM_IMAGE_TOO_LARGE';
      const bytes = await readPicked(real, value.kind === 'bgm' ? store.limits.audioBytes : store.limits.imageBytes, tooLarge);
      let info, ext, outBytes, extra = {};
      if (value.kind === 'bgm') info = S.inspectAudio(bytes, store.limits); else info = S.checkImage(bytes, store.limits);
      // 개수 한도와 저장 공간(새 가게도 회원 전체 2GB를 본다)
      await store.line(held.hash, async () => {
        guard();
        await authorize();
        checkCounts(await store.readIndex(held.hash, value.storeId), value.kind, declaration);
        const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), lockedRunsOf: sid => ops.lockedRunsOf(ctx, sid), liveJournal: ops.liveJournal(ctx), canAccessStore: sid => ctx.canAccessStore(sid), neededBytes: bytes.length});
        if (lim.full) throw fail('SHORTFORM_STORAGE_FULL');
        guard();
        work = await store.ensureDir(store.storeSegs(held.hash, value.storeId, 'work-import-' + S.newId()));
      });
      guard();
      if (value.kind === 'bgm') {
        ext = info.format;
        await fsp.writeFile(path.join(work, 'src.' + ext), bytes);
        guard();
        const d = await R.probeDuration(ff, work, 'src.' + ext, ext, {scope: held.hash + '/' + value.storeId});
        if (d > store.limits.audioSeconds) throw fail('SHORTFORM_AUDIO_TOO_LONG');
        outBytes = bytes;
        extra = {durationSec: Math.round(d * 100) / 100};
      } else {
        ext = R.EXT[value.kind];
        await fsp.writeFile(path.join(work, 'src.' + info.format), bytes);
        guard();
        // 변환은 이 가게 범위로 묶여 지우기가 시작되면 killScope로 끊긴다
        const out = await R.reencodeImage(ff, work, 'src.' + info.format, value.kind, {scope: held.hash + '/' + value.storeId});
        guard();
        outBytes = await fsp.readFile(out);
        const clean = S.inspectImage(outBytes);
        if (clean.hadExif || clean.animated) throw fail('SHORTFORM_FILE_TYPE');
        extra = {width: clean.width, height: clean.height};
      }
      const assetId = S.newId();
      const row = {assetId, kind: value.kind, ext, sha256: S.sha256(outBytes), bytes: outBytes.length, ...extra, declaration, sourceHadC2pa: info.hadC2pa === true,
        sensitivity: S.SENSITIVITY_DEFAULT, createdAt: now()};
      await hooks.beforeAssetWrite?.({hash: held.hash, storeId: value.storeId});
      // 디스크 확정 직전 부서 권한을 다시 읽는다
      if (!(await ctx.recheckStore())) throw fail(sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED');
      const result = {ok: true, assetId, kind: value.kind, sourceHadC2pa: row.sourceHadC2pa};
      await store.line(held.hash, async () => {
        guard();
        await authorize();
        checkCounts(await store.readIndex(held.hash, value.storeId), value.kind, declaration);
        const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), lockedRunsOf: sid => ops.lockedRunsOf(ctx, sid), liveJournal: ops.liveJournal(ctx), canAccessStore: sid => ctx.canAccessStore(sid), neededBytes: outBytes.length});
        if (lim.full) throw fail('SHORTFORM_STORAGE_FULL');
        guard();
        // 정리가 원장을 바꿨을 수 있어 다시 읽고 다시 센다
        const idx = await store.readIndex(held.hash, value.storeId);
        checkCounts(idx, value.kind, declaration);
        const folder = store.storeSegs(held.hash, value.storeId, S.KIND_DIR[value.kind]);
        await store.writeAtomic(folder, assetId + '.' + ext, outBytes, guard);
        idx.assets.push(row);
        idx.rev += 1;
        ctx.remember?.(idx, result);
        try { await store.writeIndex(held.hash, value.storeId, idx, guard); } catch (e) {
          // 원장에 못 올린 새 자산 파일은 바로 되돌린다
          await store.removeFile(folder, assetId + '.' + ext).catch(() => {});
          throw e;
        }
      });
      return result;
    } finally {
      if (work) await fsp.rm(work, {recursive: true, force: true}).catch(() => {});
      release();
    }
  }

  /* ── 자산 하나 삭제 ── */
  /* 원장에서 뺀 뒤 지우지 못한 파일(EBUSY 등)은 한 번 더 해 보고, 그래도 안 되면 원장의 orphanFiles에 적어 다음 정리 때 반드시 지운다 */
  async function removeAssetFile(held, storeId, idx, a, guard) {
    const folder = store.storeSegs(held.hash, storeId, S.KIND_DIR[a.kind]);
    const name = a.assetId + '.' + a.ext;
    for (let i = 0; i < 2; i += 1) {
      try { await store.removeFile(folder, name); return true; } catch (e) {
        if (e?.code === 'ENOENT') return true;
        if (i === 0) await new Promise(r => setTimeout(r, 150));
      }
    }
    const rel = S.KIND_DIR[a.kind] + '/' + name;
    idx.orphanFiles = [...new Set([...(Array.isArray(idx.orphanFiles) ? idx.orphanFiles : []), rel])];
    try { await store.writeIndex(held.hash, storeId, idx, guard); } catch { /* 적지 못해도 원장에 없는 자산 파일은 정리 때 고아로 회수된다 */ }
    return false;
  }
  async function deleteAsset(held, value, tok, reqKey) {
    const ctx = ctxOf(held, value.storeId, tok, reqKey);
    const guard = guardOf(ctx);
    const tokenOk = () => store.verifyDeleteToken(value.confirmToken, {hash: held.hash, storeId: value.storeId, kind: value.kind, assetId: value.assetId, expectedVersion: value.expectedVersion}, now());
    const invalid = {ok: false, code: 'SHORTFORM_CONFIRM_TOKEN_INVALID'};
    const usedByLive = () => [...ops.controllers.entries()].some(([k, c]) => k.startsWith(held.hash + '/' + value.storeId + '/') && Array.isArray(c?.assetIds) && c.assetIds.includes(value.assetId));
    /* 같은 차례 안에서: 열쇠 · 판본을 다시 보고 원장을 먼저 확정한 뒤 파일을 지운다 */
    const commit = async (idx, a, stopped) => {
      idx.assets = idx.assets.filter(x => x.assetId !== a.assetId);
      for (const r of idx.runs) if (stopped.includes(r.runId) && ['rendering', 'planned'].includes(r.status)) { r.status = 'cancelled'; r.error = 'SHORTFORM_ASSET_DELETED'; }
      idx.rev += 1;
      const result = {ok: true, assetId: a.assetId, cancelledRuns: stopped};
      ctx.remember?.(idx, result);
      await store.writeIndex(held.hash, value.storeId, idx, guard);
      await removeAssetFile(held, value.storeId, idx, a, guard);
      return result;
    };
    const release = store.beginMutation(held.hash, value.storeId, 'deleteAsset');
    try {
      if (!tokenOk()) return invalid;
      // 1. 열쇠(서명 · 만료) · 판본을 차례 안에서 보고, 이 자산을 쓰는 합성이 없으면 그 자리에서 바로 지운다
      const first = await store.line(held.hash, async () => {
        guard();
        const idx = await store.readIndex(held.hash, value.storeId);
        const a = idx.assets.find(x => x.assetId === value.assetId && x.kind === value.kind);
        if (!a || idx.rev !== value.expectedVersion || !tokenOk()) return {result: invalid};
        if (usedByLive()) return {cancel: true};
        return {result: await commit(idx, a, [])};
      });
      if (first.result) return first.result;
      // 2. 쓰는 합성이 있을 때만 그것을 끊고, 다시 차례 안에서 판본을 확인한 뒤 지운다
      guard();
      const stopped = await ops.cancelByAsset(ctx, value.assetId);
      return await store.line(held.hash, async () => {
        guard();
        const idx = await store.readIndex(held.hash, value.storeId);
        const a = idx.assets.find(x => x.assetId === value.assetId && x.kind === value.kind);
        if (!a || idx.rev !== value.expectedVersion || !tokenOk()) return invalid;
        return commit(idx, a, stopped);
      });
    } finally { release(); }
  }

  /* ── 계획 ── */
  async function plan(held, value, tok, reqKey) {
    const st = storeOf(held, value.storeId);
    const adapter = value.adapter || 'local-ffmpeg';
    P.assertAdapter(adapter);
    const ctx = ctxOf(held, value.storeId, tok, reqKey);
    const guard = guardOf(ctx);
    const planStartedAt = now();
    // 외부 응답(브랜드 키트 · AI 문구)을 기다리는 동안에는 활성 변이로 잡지 않는다
    const brand = (await P.readBrandKit(brandSnapshot, held.account, st.departmentId)) || P.brandFromManual(value.brand);
    if (!brand) return {ok: false, code: 'SHORTFORM_BRAND_REQUIRED'};
    if (!sameLogin(held)) return {ok: false, code: 'AUTH_CHANGED'};
    if (!store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
    const idx0 = await store.readIndex(held.hash, value.storeId);
    const brief = P.checkBrief(value.brief);
    const facts = P.checkFacts(value.facts);
    let bgmAssetId = null;
    if (value.bgmAssetId) { if (!idx0.assets.some(a => a.assetId === value.bgmAssetId && a.kind === 'bgm')) return {ok: false, code: 'NOT_FOUND'}; bgmAssetId = value.bgmAssetId; }
    let aiCaptions = null, aiCalled = false;
    const lostStore = async () => (await ctx.recheckStore()) ? null : {ok: false, code: sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED'};
    if (value.useAiCopy === true && typeof aiCopy === 'function') {
      // 회수된 부서의 브리프 · 가게 이름을 글쓴이에게 보내지 않는다
      const lost0 = await lostStore();
      if (lost0) return lost0;
      let got = null;
      try { aiCalled = true; got = await aiCopy(held.account, {brief, brandName: brand.brandName, facts, preset: value.preset, count: P.PRESETS[value.preset].cuts - 1}); } catch { got = null; }
      if (!sameLogin(held)) return {ok: false, code: 'AUTH_CHANGED'};
      if (Array.isArray(got) && got.length) aiCaptions = P.verifyAiCaptions(got, [brief, brand.brandName, ...Object.values(facts)]);
    }
    const made = P.buildPlan({preset: value.preset, brief, facts, brand, assets: idx0.assets, aiCaptions, totalCents: 0, adapter});
    P.assertNotDuplicate(made.storyboardKey, idx0.runs);
    const totalCents = P.addCost(0, P.ADAPTERS[adapter].cents);
    // 저장 직전에도 부서 권한을 다시 읽는다
    const lost1 = await lostStore();
    if (lost1) return lost1;
    // 디스크 확정 직전에만 활성 변이로 등록하고 세대를 다시 본다
    const release = store.beginMutation(held.hash, value.storeId, 'plan');
    try {
      if (!store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
      return await store.line(held.hash, async () => {
        guard();
        if (!(await ctx.recheckStore())) throw fail(sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED');
        guard();
        if (await store.existingDir(store.storeSegs(held.hash, value.storeId))) {
          const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), lockedRunsOf: sid => ops.lockedRunsOf(ctx, sid), liveJournal: ops.liveJournal(ctx), canAccessStore: sid => ctx.canAccessStore(sid)});
          if (lim.full) throw fail('SHORTFORM_STORAGE_FULL');
        }
        const idx = await store.readIndex(held.hash, value.storeId);
        // 기다리는 사이 지워진 자료를 쓰는 계획은 받지 않는다
        const alive = new Set(idx.assets.map(a => a.assetId));
        const refs = [bgmAssetId, ...(made.cuts || []).flatMap(c => [c.kind === 'endcard' ? null : c.primaryVisualId, c.sticker])].filter(Boolean);
        if (refs.some(id => !alive.has(id))) throw fail('SHORTFORM_ASSET_DELETED');
        P.assertNotDuplicate(made.storyboardKey, idx.runs);
        const runId = S.newId();
        const run = {runId, status: 'planned', version: 0, preset: value.preset, plan: made, storyboardKey: made.storyboardKey, createdAt: now(), planStartedAt,
          totalCents, adapter, bgmAssetId, zeroEdit: true, editCount: 0, humanEditSec: 0, aiCalled};
        idx.runs.push(run);
        idx.rev += 1;
        const result = {ok: true, runId, run: runView(run), aiCopyAdopted: made.aiCopyAdopted};
        ctx.remember?.(idx, result);
        await store.writeIndex(held.hash, value.storeId, idx, guard);
        return result;
      });
    } finally { release(); }
  }

  /* ── 실행 단위 작업 ── */
  async function withRun(held, value, tok, reqKey, work, {register = true} = {}) {
    const ctx = ctxOf(held, value.storeId, tok, reqKey);
    const release = register ? store.beginMutation(held.hash, value.storeId, 'run') : () => {};
    try { return await work(ctx); } finally { release(); }
  }

  /* ── 통째 삭제 ── */
  /* Windows의 일시 잠금(EBUSY · EPERM)은 한 번만 짧게 다시 해 본다. 지우기를 시도할 때마다 바로 앞에서 recheck()로 로그인 · 권한을 다시 보고,
     기다리는 사이 사라졌으면 더 지우지 않는다. 'removed' · 'failed' · 'stopped'(재확인 실패)를 돌려준다 */
  async function removeTreeRetry(segs, recheck) {
    for (let attempt = 0; ; attempt += 1) {
      if (!(await recheck())) return 'stopped';
      try { await store.removeTree(segs); return 'removed'; } catch (e) {
        if (attempt > 0 || !['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e?.code)) return 'failed';
      }
      await new Promise(r => setTimeout(r, 150));
    }
  }
  /* 지우기 대상 가게들의 원장 판본(세대 제외). 열쇠를 확인한 때와 실제로 지우기 직전이 같아야 한다 */
  async function revSigOf(hash, scope, storeId) {
    const stores = scope === 'store' ? [storeId] : (await store.listStores(hash)).sort();
    const parts = [];
    for (const s of stores) parts.push(s + '=' + (await store.readIndex(hash, s)).rev);
    return parts.join(',');
  }
  const RAW = Symbol('rawCandidates');
  const LOCKS = Symbol('unresolvedLocks');
  const DONE_LOCKS = Symbol('completedLocks');
  /* 보존 목록: 미완성 후보를 지금 디스크로 대조하고, 풀지 못한 잠금(lockMayRemain)을 단다.
     확정까지 끝난 완성본(committed 영상 · draftCommitted 초안 · committed pendingUnlocks)의 잠금을 풀지 못했으면
     미완성(confirmed_incomplete_artifact)으로 오분류하지 않고 exported_completed_lock_pending으로 따로 알린다 */
  /* 잠금을 풀지 못한 완성본이 지금도 그 파일인지 디스크로만 다시 본다(기억한 { dev, ino, parentDev?, parentIno? }와 대조. 잠금 상태 재조회는 하지 않는다:
     그것은 응답 한 번에 하나뿐인 판정표가 맡는다).
     같은 파일이 그대로 있으면 true, 파일이 없는데 부모 폴더가 없거나 다른 볼륨 · 다른 폴더(볼륨 분리)면 true(아직 확인할 수 없다),
     같은 볼륨 같은 폴더에서 사라졌거나, 같은 볼륨(dev 같음)에서 다른 ino의 새 파일로 바뀌었으면 false(더 알리지 않는다).
     파일은 있는데 dev가 다르면 외장 디스크를 다시 연결해 번호만 바뀐 것일 수 있으니 true(안내 유지). 식별값이 없는 옛 기록 · 조회 오류는 true */
  async function lockStillPendingDisk(c) {
    const st = isObj(c.stat) && c.stat.dev != null && c.stat.ino != null ? c.stat : null;
    if (!st) return true;
    let l;
    try { l = await fsp.lstat(c.path, {bigint: true}); } catch (e) {
      if (e?.code !== 'ENOENT') return true;
      let pst;
      try { pst = await fsp.lstat(path.dirname(c.path), {bigint: true}); } catch (e2) { return true; }
      const wantDev = st.parentDev ?? st.dev;
      if (String(pst.dev) !== String(wantDev)) return true;
      if (st.parentIno != null && String(pst.ino) !== String(st.parentIno)) return true;
      return false;
    }
    if (st.parentIno != null) {
      let pst;
      try { pst = await fsp.lstat(path.dirname(c.path), {bigint: true}); } catch { return true; }
      if (String(pst.dev) !== String(st.parentDev ?? st.dev) || String(pst.ino) !== String(st.parentIno)) return true;
    }
    if (S.devKey(l.dev) !== S.devKey(st.dev)) return true;
    return S.devKey(l.ino) === S.devKey(st.ino);
  }
  const lockPathKey = p => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  const absPath = p => typeof p === 'string' && path.isAbsolute(p);
  const validId = st => isObj(st) && S.devKey(st.dev) !== '' && S.devKey(st.ino) !== '';
  /* 잠금 대상 한 건의 열쇠: 정규화한 경로 + (dev:ino | no-stat) */
  const lockEntryKey = (file, st) => lockPathKey(file) + '\u0000' + (validId(st) ? S.devKey(st.dev) + ':' + S.devKey(st.ino) : 'no-stat');
  /* 응답 한 번의 잠금 상태 판정표. 같은 (경로, dev, ino)는 isImmutable을 한 번만 부르고 그 약속을 나눠 쓴다(시간 초과로 버려진 호출도 같은 약속).
     unlocked가 확정된 것만 'unlocked', 예외 · 오류 · locked · mismatch · missing은 모두 'keep'으로 정착한다 */
  function createProbeCollector(probeFn) {
    const promises = new Map(), settled = new Map();
    const probe = (filePath, st) => {
      if (typeof probeFn !== 'function' || !absPath(filePath) || !validId(st)) return Promise.resolve('keep');
      const k = lockEntryKey(filePath, st);
      if (promises.has(k)) return promises.get(k);
      const pr = Promise.resolve().then(() => probeFn(filePath, st))
        .then(r => (r?.ok === true && r.state === 'unlocked' ? 'unlocked' : 'keep'), () => 'keep')
        .then(v => { settled.set(k, v); return v; });
      promises.set(k, pr);
      return pr;
    };
    return {probe, settled};
  }
  const isPendingRow = row => isObj(row) && (row.lockMayRemain === true || row.classification === 'exported_completed_lock_pending');
  /* 디스크 대조가 시간 안에 끝나지 않았을 때의 보존 목록: 식별값 단위로 묶되(store.groupCandidates: 서로 다른 (dev, ino)는 합치지 않는다)
     created · lockMayRemain · completed 표시는 잃지 않는다. 완성본은 exported_completed_lock_pending, 그 밖은 ownership_unconfirmed(잠금 표시가 있으면 lockMayRemain)로 알린다.
     행마다 원본 후보를 rowSources에 묶는다 */
  function fallbackPreserved(list, rowSources) {
    const reason = c => (typeof c.lockCode === 'string' && c.lockCode ? {unlockPendingReason: c.lockCode} : {});
    const out = [];
    for (const c of store.groupCandidates(list)) {
      const r = c.completed === true
        ? {path: c.path, classification: 'exported_completed_lock_pending', lockMayRemain: true, ...reason(c)}
        : {path: c.path, classification: 'ownership_unconfirmed', ...(c.lockMayRemain === true ? {lockMayRemain: true, ...reason(c)} : {})};
      if (rowSources instanceof WeakMap) rowSources.set(r, c);
      out.push(r);
    }
    return out;
  }
  /* 보존 목록 공용 파이프라인(지우기 응답 · 멱등 재생 · 앱 전체 지우기).
     1. 보존 후보(out) · 방금 풀지 못한 미완성 잠금(unresolved) · 풀지 못한 완성본 잠금(done)을 가게별로 나눠, 가게마다 따로 디스크와 대조한다
        (가게끼리 분류 · 병합 단계에서 섞이지 않는다: 한 가게의 잠금 표시 · 안내 번호가 다른 가게 행에 묻지 않는다).
     2. 잠금 상태 재조회는 응답 한 번에 하나의 판정표로 모아 (경로, dev, ino)마다 한 번만 하고, 끝난 순간(또는 checkMs) 판정표를 고정해
        세 목록에 동기로 한꺼번에 적용한다(같은 파일은 세 목록이 늘 같은 판정을 받는다).
     3. 돌려주는 값: 가게별 결과 행(groups)과 행 → 원본 후보(outSources), 처음 나온 경로 순서(pathOrder).
     checkMs를 주면(앱 전체 지우기) 대조 · 재조회 · 디스크 확인을 그 시간 안에서만 하고, 넘으면 대체 목록 · 「아직 잠김」으로 둔다 */
  async function resolvePreservedPerStore(out, unresolved, done, {checkMs = null} = {}) {
    const groups = new Map(), pathOrder = new Map();
    const take = (kind, list) => {
      for (const x of Array.isArray(list) ? list : []) {
        if (!isObj(x)) continue;
        const sid = typeof x.storeId === 'string' && x.storeId ? x.storeId : '__none__';
        if (!groups.has(sid)) groups.set(sid, {storeId: x.storeId, out: [], unresolved: [], done: []});
        groups.get(sid)[kind].push(x);
        if (absPath(x.path) && !pathOrder.has(lockPathKey(x.path))) pathOrder.set(lockPathKey(x.path), pathOrder.size);
      }
    };
    take('out', out); take('unresolved', unresolved); take('done', done);
    const bounded = checkMs != null;
    // 1. 가게마다 따로 분류한다(앱 전체 지우기는 상한 시간 안에서만. 넘으면 식별값 단위 대체 목록)
    const rowSources = new WeakMap();
    const classifyAll = async () => {
      const m = new Map();
      for (const [sid, g] of groups) m.set(sid, await store.classifyCandidates(g.out, {rowSources}));
      return m;
    };
    let classified;
    if (!bounded) classified = await classifyAll();
    else {
      const r = await within(checkMs, classifyAll).catch(() => TIMED_OUT);
      if (r === TIMED_OUT || !(r instanceof Map)) {
        classified = new Map();
        for (const [sid, g] of groups) classified.set(sid, fallbackPreserved(g.out, rowSources));
      } else classified = r;
    }
    // 2. 관찰: 조회가 필요한 고유 (경로, dev, ino)를 모두 모아 한 번씩만 묻는다
    const collector = createProbeCollector(isImmutable);
    const targets = [];
    for (const [sid, g] of groups) {
      for (const row of classified.get(sid) || []) if (isPendingRow(row) && absPath(row.path)) targets.push([row.path, rowSources.get(row)?.stat]);
      for (const u of g.unresolved) targets.push([u.path, u.stat]);
      for (const c of g.done) targets.push([c.path, c.stat]);
    }
    const observe = () => Promise.all(targets.map(([p, st]) => collector.probe(p, st)));
    if (isImmutable && targets.length) {
      if (bounded) await within(checkMs, observe).catch(() => TIMED_OUT);
      else await observe();
    }
    // 3. 판정표 고정: 이 뒤에 늦게 끝나는 조회는 결과를 바꾸지 못한다
    const frozen = new Map(collector.settled);
    const unlocked = (p, st) => absPath(p) && validId(st) && frozen.get(lockEntryKey(p, st)) === 'unlocked';
    // 4. 세 목록에 같은 판정표를 동기로 적용한다. 완성본 잠금은 풀림 판정이 디스크 확인보다 먼저다
    const staged = [];
    for (const [sid, g] of groups) {
      const checked = [];
      for (const row of classified.get(sid) || []) {
        const src = rowSources.get(row);
        if (isPendingRow(row) && unlocked(row.path, src?.stat)) {
          if (row.classification === 'exported_completed_lock_pending') continue;
          const {lockMayRemain, unlockPendingReason, ...rest} = row;
          rowSources.set(rest, src);
          checked.push(rest);
          continue;
        }
        checked.push(row);
      }
      const pendingLocks = g.unresolved.filter(u => !unlocked(u.path, u.stat));
      const doneLeft = g.done.filter(c => absPath(c.path) && !unlocked(c.path, c.stat));
      staged.push({sid, storeId: g.storeId, checked, pendingLocks, doneLeft});
    }
    // 5. 남은 완성본 잠금만 디스크로 존재 · 볼륨을 다시 본다(잠금 상태는 다시 묻지 않는다)
    const diskOf = c => (bounded ? within(checkMs, () => lockStillPendingDisk(c)).then(r => (r === TIMED_OUT ? true : r), () => true) : lockStillPendingDisk(c));
    const outSources = new WeakMap(), result = [];
    for (const st of staged) {
      const keepDone = [];
      for (const c of st.doneLeft) if (await diskOf(c)) keepDone.push(c);
      const rows = store.markLockMayRemain(st.checked, st.pendingLocks, {
        rowSources, outSources,
        isUnlocked: (_row, src) => !!src && unlocked(src.path, src.stat),
      });
      for (const c of keepDone) {
        const k = lockEntryKey(c.path, c.stat);
        const dup = validId(c.stat)
          ? rows.some(r => absPath(r.path) && lockEntryKey(r.path, outSources.get(r)?.stat) === k)
          : rows.some(r => absPath(r.path) && lockPathKey(r.path) === lockPathKey(c.path));
        if (dup) continue;
        const doneRow = {path: c.path, classification: 'exported_completed_lock_pending', lockMayRemain: true, ...(typeof c.code === 'string' && c.code ? {unlockPendingReason: c.code} : {})};
        outSources.set(doneRow, c);
        rows.push(doneRow);
      }
      result.push({sid: st.sid, storeId: st.storeId, rows});
    }
    return {groups: result, outSources, pathOrder};
  }
  /* 허용된 가게의 결과 행만 모아 처음 나온 경로 순서로 놓는다. 서로 다른 두 가게가 같은 경로 · 같은 유효 (dev, ino) · 같은 분류를 가리킬 때만
     한 줄로 합치고(잠금 표시는 어느 쪽이든 남긴다), 식별값이 다르거나 모르면 합치지 않는다 */
  function finishPreserved({groups, outSources, pathOrder}, allow) {
    const all = [];
    for (const g of groups) if (allow(g.storeId)) for (const r of g.rows) all.push({sid: g.sid, r});
    const rank = x => (absPath(x.r.path) ? pathOrder.get(lockPathKey(x.r.path)) ?? Infinity : Infinity);
    all.sort((a, b) => rank(a) - rank(b));
    const out = [], seen = new Map();
    for (const {sid, r} of all) {
      const st = outSources.get(r)?.stat;
      if (absPath(r.path) && validId(st)) {
        const k = lockEntryKey(r.path, st) + '\u0000' + r.classification;
        const had = seen.get(k);
        if (had && had.sid !== sid) {
          if (r.lockMayRemain === true) {
            had.row.lockMayRemain = true;
            if (!had.row.unlockPendingReason && typeof r.unlockPendingReason === 'string') had.row.unlockPendingReason = r.unlockPendingReason;
          }
          continue;
        }
        if (!had) seen.set(k, {sid, row: r});
      }
      out.push(r);
    }
    return out;
  }
  async function preservedOf(held, rawOut, rawUnresolved, rawCompleted) {
    // 처음에 한 번 걸러 권한 없는 가게의 고객 경로는 디스크 조회조차 하지 않는다(부서 목록을 한 번만 읽는다)
    const tagged = [['out', rawOut], ['locks', rawUnresolved], ['done', rawCompleted]].flatMap(([kind, rows]) => (Array.isArray(rows) ? rows : []).map(row => ({kind, row, storeId: row?.storeId})));
    const shown = await visibleRows(held, tagged);
    const of = kind => shown.filter(x => x.kind === kind).map(x => x.row);
    const res = await resolvePreservedPerStore(of('out'), of('locks'), of('done'));
    // 마지막 권한 확인: 모든 디스크 · 잠금 조회가 끝난 뒤 지금 허용된 가게를 한 번 읽고, 회수된 가게의 묶음은 통째로 버린다
    const ids = await allowedStoreIds(held);
    if (!ids) return [];
    return finishPreserved(res, sid => ids.has(sid));
  }
  async function wipe(held, value) {
    const scope = value.scope;
    const storeId = scope === 'store' ? value.storeId : null;
    // 열쇠 대상 판본과 원장 판본을 읽는다. 차례(line)를 기다리지 않는다: 진행 중인 쓰기 뒤에 줄을 서면 세대를 늦게 올려 새 진입을 막지 못한다.
    // 둘 사이에 원장이 바뀌면 열쇠 확인이나 아래 판본 재확인이 실패해 지우지 않는 쪽으로 끝난다
    let target, sig0;
    try { sig0 = await revSigOf(held.hash, scope, storeId); target = await store.wipeTargetVersion(held.hash, scope, storeId); } catch (e) { return errorOf(e); }
    if (!store.verifyWipeToken(value.confirmToken, {hash: held.hash, scope, storeId, targetVersion: target}, now())) return {ok: false, code: 'SHORTFORM_CONFIRM_TOKEN_INVALID'};
    const ctx = storeId ? ctxOf(held, storeId, null) : null;
    // 1. 세대를 먼저 올려 새 진입을 막는다
    const endWipe = store.bumpEpoch(held.hash, scope, storeId);
    let unreadable = false; // 깨진 저널이 있어 남긴 파일의 자리를 다 모르는가
    const ck = held.hash + '/' + (storeId || '*');
    wipeCounts.set(ck, (wipeCounts.get(ck) || 0) + 1);
    try {
      // 2. 대상 범위의 FFmpeg 트리를 끝내고 기다린다
      await ops.killScope(held.hash, storeId);
      // 3. 이미 디스크 단계에 들어간 활성 변이(내보내기 ③ · ④~⑤ 포함)가 모두 끝나길 기다린다
      await hooks.wipeBeforeDrain?.({hash: held.hash, scope, storeId});
      await store.drainMutations(held.hash, storeId);
      // 4. 같은 차례 안에서 모든 대상 가게의 원장 · 저널을 먼저 다 모은다 → 판본 · 권한 재확인 → 저널 처리 → 앱 자료 삭제
      const done = await store.line(held.hash, async () => {
        // 가게마다 모은 것: cands(고객 폴더의 미완성 후보), unlocks(풀 잠금), committed(확정 저널). denied면 부서 권한이 없는 가게라
        // 앱 자료만 지우고 고객 파일의 잠금 · 경로는 건드리지도 싣지도 않는다(회원 자신의 앱 자료를 지우는 권한은 외부 고객 파일까지 미치지 않는다)
        const plans = [];
        // 풀지 못했거나(또는 아직 시도하지 못한 채 멈춘) 잠금: 미완성 쪽(unresolved)과 완성본 쪽(completed)으로 나눠
        // 조기 반환에서도 빠짐없이 돌려준다(같은 회원의 세션 갱신 · 일시 IO 오류면 보존 목록에 lockMayRemain으로 실린다)
        const unresolved = new Map(), completed = new Map(), settled = new Set();
        // 열쇠는 가게 + (경로, dev:ino): 같은 경로에 서로 다른 가게 · 볼륨의 잠금 대상이 있어도 서로 덮지 않는다
        const note = (p, t, code) => {
          const bucket = t.committed === true ? completed : unresolved;
          const id = lockIdOf(t.stat);
          const k = p.s + '\u0000' + lockEntryKey(t.file, t.stat);
          if (!bucket.has(k)) bucket.set(k, {path: t.file, code, storeId: p.s, ...(id ? {stat: id} : {})});
        };
        const deny = p => { p.denied = true; for (const m of [unresolved, completed]) for (const [k, v] of m) if (v.storeId === p.s) m.delete(k); };
        const visible = () => plans.filter(p => !p.denied);
        const leaveRest = code => { if (clearImmutable) for (const p of visible()) for (const t of p.unlocks) if (!settled.has(t)) { settled.add(t); note(p, t, code); } };
        // 같은 파일이 미완성 쪽에도 있으면 미완성 안내를 따른다
        // 저장 중에 지우기가 끼어들어 저널에 적지 못한 고객 파일 후보(메모리에 들고 있던 것)
        const taken = [];
        const found = () => ({out: [...visible().flatMap(p => p.cands), ...taken.filter(c => !plans.some(p => p.denied && p.s === c.storeId))], unresolvedPaths: [...unresolved.values()], lockedCompleted: [...completed.values()].filter(c => !unresolved.has(c.storeId + '\u0000' + lockEntryKey(c.path, c.stat)))});
        const stop = (extra, code = 'AUTH_CHANGED') => { leaveRest(code); return {...extra, ...found()}; };
        /* 고객 파일에 손대기 직전마다 지금 로그인과 그 가게의 부서 권한을 다시 읽는다: 'ok' · 'auth'(로그인 바뀜) · 'revoked'(권한 회수) */
        const gate = async p => {
          const ok = ctx ? await ctx.recheckStore() : await storeAllowedNow(held, p.s);
          return !sameLogin(held) ? 'auth' : ok ? 'ok' : 'revoked';
        };
        const halt = (why, extra = {}) => (why === 'auth' ? stop({...extra, auth: false}) : stop({...extra, notAllowed: true}, 'NOT_ALLOWED'));
        // 4-1. 수집만 한다(읽기 전용: 여기서는 불변 플래그도 풀지 않는다). 일시 IO 오류면 아무것도 바꾸지 않은 채 멈추고, 그때까지 모은 것은 알린다
        try {
          const stores = scope === 'store' ? [storeId] : await store.listStores(held.hash);
          for (const s of stores) {
            const p = {s, denied: false, cands: [], committed: [], unlocks: []};
            plans.push(p);
            const allowed = ctx || storesOf(await departments(held.account)).some(x => x.storeId === s);
            const add = list => p.cands.push(...list.map(c => ({...c, storeId: s})));
            const idx = await store.readIndex(held.hash, s);
            add(idx.unfinishedExportNotices.map(n => ({path: n.path, created: n.created, stat: n.stat, ...(n.lockMayRemain === true ? {lockMayRemain: true, lockCode: n.lockCode} : {}), ...(n.completed === true ? {completed: true} : {})})));
            // 앞선 저장이 풀지 못하고 원장에 남긴 잠금(pendingUnlocks)도 보존 후보이자 해제 대상이다
            // 완성본(committed: true)에서 옮긴 항목은 미완성 후보가 아니다(잠금만 푼다)
            for (const it of idx.pendingUnlocks || []) {
              const done = it.committed === true;
              if (!done) add([{path: it.path, created: true, stat: {dev: it.stat.dev, ino: it.stat.ino}}]);
              p.unlocks.push({file: it.path, stat: it.stat, key: 'pendingUnlock', committed: done});
            }
            for (const runId of await store.listRunDirs(held.hash, s)) {
              const j = await store.readJournal(held.hash, s, runId);
              if (j?.broken) unreadable = true;
              if (j && !j.broken) {
                if (j.phase === 'committed') p.committed.push(runId);
                else add(store.journalCandidates(j));
                // 저널이 잠갔다고 적은 고객 파일(*Locked === true가 명시된 것)만 해제 대상으로 모은다
                p.unlocks.push(...S.lockTargetsOf(j).map(t => ({...t, committed: j.phase === 'committed'})));
              }
              const d = await store.readDraftJournal(held.hash, s, runId);
              if (d?.broken) unreadable = true;
              if (d && !d.broken) {
                // 닫기까지 끝난 초안(draftCommitted)은 정상 저장본이다: 미완성으로 안내하지 않고 잠금만 푼다
                const done = d.draftCommitted === true;
                if (!done) add(store.journalCandidates({draftPath: d.draftPath, draftCreated: d.draftCreated, draftStat: d.draftStat}));
                p.unlocks.push(...S.lockTargetsOf(d).map(t => ({...t, committed: done})));
              }
            }
            if (!allowed) p.denied = true;
          }
          // 잠금 때문에 저널에 적지 못한 식별값까지 더한다. 지우기가 끝날 때까지 메모리에서 놓지 않는다(거절되면 다음 지우기가 다시 알린다)
          taken.push(...ops.takeExports(held.hash, storeId, {keep: true}));
        } catch { taken.push(...ops.takeExports(held.hash, storeId, {keep: true})); return stop({failed: true}, 'EIO'); }
        // 4-2. 진행 중이던 저장이 새 판본을 확정했으면 열쇠는 더 이상 이 자료를 가리키지 않는다
        let sig1;
        try { sig1 = await revSigOf(held.hash, scope, storeId); } catch { return stop({failed: true}, 'EIO'); }
        if (sig1 !== sig0) return {out: [], invalid: true};
        if (!sameLogin(held)) return stop({auth: false});
        // 4-3. 가게 범위는 그 부서 권한이 아직 있는지 다시 읽는다
        if (ctx && !(await ctx.recheckStore())) return halt(sameLogin(held) ? 'revoked' : 'auth');
        let removed = 0, kept = false;
        // 4-4. 판본 · 로그인 · 권한을 모두 다시 확인한 뒤에만 남은 불변 플래그를 푼다(파일은 그대로 둔다).
        // 풀었는지 확정하지 못한 파일(외장 볼륨 분리 · 권한 오류 등)이 있어도 앱 자료 삭제는 막지 않는다(회원 자료를 지울 수 있어야 한다).
        // 그 경로는 응답 보존 목록에 lockMayRemain으로 알린다
        // 파일 하나를 풀 때마다 직전에 로그인과 그 가게의 부서 권한을 다시 본다(도중 로그아웃이면 멈추고, 권한 회수면 가게 범위는 멈추고
        // 회원 전체 범위는 그 가게의 남은 고객 파일 · 경로를 통째로 뺀다)
        if (clearImmutable) {
          for (const p of visible()) {
            for (const t of p.unlocks) {
              const why = await gate(p);
              if (why === 'revoked' && !ctx) { deny(p); break; }
              if (why !== 'ok') return halt(why, {removed});
              settled.add(t);
              const u = await S.tryUnlockFile(clearImmutable, t.file, t.stat);
              if (u.resolved) { if (u.skippedMissingCtime) note(p, t, 'LOCK_CTIME_MISSING'); continue; }
              note(p, t, u.code || 'EIO');
            }
          }
        }
        const authGuard = () => { if (!sameLogin(held)) throw fail('AUTH_CHANGED'); };
        for (const p of plans) {
          const s = p.s;
          for (const runId of p.denied ? [] : p.committed) {
            // 확정 저널마다, 그리고 복구가 파일 하나를 풀기 직전마다 지금 로그인 · 부서 권한을 다시 읽는다
            const authorize = async () => { const why = await gate(p); if (why !== 'ok') throw fail(why === 'auth' ? 'AUTH_CHANGED' : 'NOT_ALLOWED'); };
            try { await authorize(); await store.recoverJournalLocked(held.hash, s, runId, {clearImmutable, guard: authGuard, authorize}); } catch (e) {
              if (e?.code === 'AUTH_CHANGED' || !sameLogin(held)) return stop({auth: false, removed});
              if (e?.code === 'NOT_ALLOWED') { if (ctx) return halt('revoked', {removed}); deny(p); break; }
              /* 공간 부족이 이어져도 원장은 곧 지운다 */
            }
          }
          if (p.denied && (p.committed.length || (clearImmutable && p.unlocks.length))) { kept = true; continue; }
          await hooks.wipeBeforeDelete?.({hash: held.hash, storeId: s});
          // 기다리는 사이 로그아웃 · 계정 전환 · 부서 권한 회수가 있었으면 지우지 않는다(이미 모은 보존 후보는 돌려준다)
          if (!sameLogin(held)) return stop({auth: false, removed});
          if (ctx && !(await ctx.recheckStore())) return halt(sameLogin(held) ? 'revoked' : 'auth', {removed});
          const r = await removeTreeRetry(store.storeSegs(held.hash, s), async () => sameLogin(held) && (!ctx || await ctx.recheckStore()) && sameLogin(held));
          if (r === 'stopped') return sameLogin(held) ? halt('revoked', {removed}) : stop({auth: false, bare: true, removed});
          if (r !== 'removed') return stop({failed: true, removed}, 'EIO');
          removed += 1;
        }
        if (scope === 'member' && !kept) {
          const r = await removeTreeRetry(store.memberSegs(held.hash), async () => sameLogin(held));
          if (r === 'stopped') return stop({auth: false, bare: true, removed});
          if (r !== 'removed') return stop({failed: true, removed}, 'EIO');
        }
        taken.push(...ops.takeExports(held.hash, storeId));
        return {removed, kept, ...found()};
      });
      if (done.invalid) return {ok: false, code: 'SHORTFORM_CONFIRM_TOKEN_INVALID'};
      if (done.notAllowed) return {ok: false, code: 'NOT_ALLOWED'};
      // 다른 회원(B)으로 바뀌었거나 로그아웃했으면 회원 A의 고객 폴더 경로를 대조 · 반환하지 않는다(0건)
      if (done.auth === false && (done.bare || memberUnconfirmed(held))) return {ok: false, code: 'AUTH_CHANGED'};
      // 5. 응답 바로 앞에서 지금 권한을 가진 가게의 고객 폴더 후보만 다시 대조한다(일부를 못 지웠어도 모은 후보는 돌려준다)
      const preserved = await preservedOf(held, done.out, done.unresolvedPaths, done.lockedCompleted);
      if (done.auth === false) return memberUnconfirmed(held) ? {ok: false, code: 'AUTH_CHANGED'} : {ok: false, code: 'AUTH_CHANGED', preserved};
      if (done.failed) return {ok: false, code: 'STORAGE', preserved};
      if (done.kept) return {ok: false, code: 'NOT_ALLOWED', preserved};
      return {ok: true, scope, ...(storeId ? {storeId} : {}), preserved, exportedFilesKept: true, ...(unreadable ? {unreadable: true} : {}), [RAW]: done.out, [LOCKS]: done.unresolvedPaths || [], [DONE_LOCKS]: done.lockedCompleted || []};
    } finally { endWipe(); }
  }

  /* ── 미디어 읽기(경로를 돌려주지 않고 바이트만) ── */
  const MEDIA_MAX = 64 * 1024 * 1024;
  async function media(held, value, tok) {
    const ctx = ctxOf(held, value.storeId, tok);
    const idx = await store.readIndex(held.hash, value.storeId);
    let segs, name, mime;
    if (value.kind === 'asset') {
      const a = idx.assets.find(x => x.assetId === value.assetId);
      if (!a || a.kind === 'bgm') return {ok: false, code: 'NOT_FOUND'};
      segs = store.storeSegs(held.hash, value.storeId, S.KIND_DIR[a.kind]); name = a.assetId + '.' + a.ext; mime = a.ext === 'png' ? 'image/png' : 'image/jpeg';
    } else {
      const r = idx.runs.find(x => x.runId === value.runId);
      if (!r || r.status !== 'completed') return {ok: false, code: 'NOT_FOUND'};
      segs = store.runSegs(held.hash, value.storeId, r.runId);
      [name, mime] = value.kind === 'video' ? ['output.mp4', 'video/mp4'] : ['preview-strip.jpg', 'image/jpeg'];
    }
    const bytes = await store.readBytes(segs, name, MEDIA_MAX);
    if (!bytes) return {ok: false, code: 'NOT_FOUND'};
    // 읽는 사이 로그아웃 · 부서 회수 · 지우기가 있었으면 바이트를 내주지 않는다
    if (!sameLogin(held)) return {ok: false, code: 'AUTH_CHANGED'};
    if (!(await ctx.recheckStore())) return {ok: false, code: sameLogin(held) ? 'NOT_ALLOWED' : 'AUTH_CHANGED'};
    if (!store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
    return {ok: true, mime, bytes: new Uint8Array(bytes)};
  }

  /* ── 안내 닫기 ── */
  /* 사용자가 배너의 안내 한 줄을 닫는다. 경로가 아니라 바깥 번호(noticeId)로만 고른다.
     잠금 해제 대기(pendingUnlocks)와 판본(rev)은 건드리지 않는다. 가게 폴더가 없으면 만들지 않는다 */
  async function dismissNotice(held, value, tok, reqKey) {
    const ctx = ctxOf(held, value.storeId, tok, reqKey);
    const guard = guardOf(ctx), authorize = authorizeOf(ctx);
    const release = store.beginMutation(held.hash, value.storeId, 'dismissNotice');
    try {
      return await store.line(held.hash, () => store.dismissNoticeLocked(held.hash, value.storeId, value.noticeId, {guard, authorize, remember: ctx.remember}));
    } finally { release(); }
  }

  /* ── 채널 공통 ── */
  async function dispatch(channel, held, value, storeId, tok, reqKey) {
    switch (channel) {
      case 'snapshot': return snapshot(held, value, storeId, tok);
      case 'saveAsset': return saveAsset(held, value, tok, reqKey);
      case 'deleteAsset': return deleteAsset(held, value, tok, reqKey);
      case 'plan': return plan(held, value, tok, reqKey);
      case 'render': return withRun(held, value, tok, reqKey, ctx => ops.render(ctx, {runId: value.runId}));
      case 'reviseText': return withRun(held, value, tok, reqKey, ctx => ops.reviseText(ctx, {runId: value.runId, baseVersion: value.baseVersion, edits: value.edits, activeEditSeconds: value.activeEditSeconds || 0}));
      case 'confirmPlatformAiDisclosure': return withRun(held, value, tok, reqKey, ctx => ops.confirmPlatformAiDisclosure(ctx, {runId: value.runId, version: value.version, mp4Sha256: value.mp4Sha256}));
      case 'cancel': return withRun(held, value, tok, reqKey, ctx => ops.cancel(ctx, {runId: value.runId}));
      case 'exportVideo': return withRun(held, value, tok, reqKey, ctx => ops.exportVideo(ctx, {runId: value.runId, version: value.version}), {register: false});
      case 'exportBenchmarkDraft': return withRun(held, value, tok, reqKey, ctx => ops.exportBenchmarkDraft(ctx, {runId: value.runId}), {register: false});
      case 'wipe': return wipe(held, value);
      case 'dismissNotice': return dismissNotice(held, value, tok, reqKey);
      case 'media': return media(held, value, tok);
      default: return bad();
    }
  }
  /* 보낼 답에서 안쪽 표식(지우기 원 후보)을 뗀다 */
  const outward = r => { if (!isObj(r) || !(RAW in r)) return r; const {[RAW]: _raw, [LOCKS]: _locks, [DONE_LOCKS]: _done, ...rest} = r; return rest; };
  async function call(channel, input) {
    if (disposed) return {ok: false, code: 'NOT_AVAILABLE'};
    let p;
    const track = new Promise(r => { p = r; });
    running.add(track);
    try { return outward(await callInner(channel, input)); } finally { running.delete(track); p(); }
  }
  async function callInner(channel, input) {
    const value = checkInput(channel, input);
    if (!value) return bad();
    // 0. 부서 조회(비동기)를 기다리기 전에 지금 로그인으로 지우기 세대부터 잡는다
    const pre = store.login.login();
    if (!pre) return {ok: false, code: 'AUTH_CHANGED'};
    const preHash = S.memberHashOf(pre.id);
    const memberWide = channel === 'wipe' && value.scope === 'member';
    let tok = null;
    if (!memberWide && channel !== 'wipe' && value.storeId) { try { tok = store.startWipeEpoch(preHash, value.storeId); } catch (e) { return errorOf(e); } }
    const wipedSince = wipeMark(preHash);
    let held;
    try { held = await holdOf(); } catch (e) { return errorOf(e); }
    if (!held || held.hash !== preHash || held.id !== pre.id || held.generation !== pre.generation) return {ok: false, code: 'AUTH_CHANGED'};
    // 1. 부서 권한을 멱등 기억 · 원장 읽기보다 먼저 본다(회원 통째 삭제와 가게를 고르지 않은 snapshot만 가게가 없다)
    const storeId = memberWide ? null : (value.storeId ?? (channel === 'snapshot' ? held.stores[0]?.storeId ?? null : null));
    if (storeId && !storeOf(held, storeId)) return {ok: false, code: 'NOT_ALLOWED'};
    // 2. 가게를 부서 조회 뒤에 정한 경우(snapshot 기본 가게)는 그 사이 지우기가 있었는지 보고 세대를 잡는다
    if (storeId && channel !== 'wipe' && !tok) {
      if (wipedSince(storeId)) return {ok: false, code: 'SHORTFORM_WIPED'};
      try { tok = store.startWipeEpoch(held.hash, storeId); } catch (e) { return errorOf(e); }
    }
    const reqKey = channel !== 'snapshot' && channel !== 'media' && channel !== 'wipe' && value.requestId ? channel + '/' + value.requestId : null;
    const run = async () => {
      if (tok && !store.epochCurrent(tok)) return {ok: false, code: 'SHORTFORM_WIPED'};
      try { return await dispatch(channel, held, value, storeId, tok, reqKey); } catch (e) { return errorOf(e); }
    };
    // 로그인이 바뀌었으면 AUTH_CHANGED. 같은 회원이면 지우기가 이미 모은 보존 후보는 함께 돌려주고, 다른 회원(B)이 로그인했거나 로그아웃했으면 경로를 한 건도 싣지 않는다
    const final = r => (!sameLogin(held) ? {ok: false, code: 'AUTH_CHANGED',
      ...(channel === 'wipe' && Array.isArray(r?.preserved) && !memberUnconfirmed(held) ? {preserved: r.preserved} : {})} : r);
    if (channel === 'snapshot' || channel === 'media' || !value.requestId) return final(await run());
    const epoch = channel === 'wipe' ? 'w' : tok.value;
    const key = [held.hash, held.generation, epoch, storeId || 'all', channel, value.scope || '', value.requestId].join('/');
    if (inflight.has(key)) return inflight.get(key);
    if (answers.has(key)) {
      const cached = answers.get(key);
      // 지우기 답은 옛 보존 판정을 그대로 내지 않고 지금 디스크로 다시 대조한다
      if (channel === 'wipe' && Array.isArray(cached[RAW])) {
        let preserved;
        try { preserved = await preservedOf(held, cached[RAW], cached[LOCKS], cached[DONE_LOCKS]); } catch (e) { return errorOf(e); }
        return final({...outward(cached), preserved, replayed: true});
      }
      return {...outward(cached), replayed: true};
    }
    const p = (async () => {
      if (reqKey) {
        const idx = await store.readIndex(held.hash, storeId).catch(() => null);
        const saved = idx ? store.requestGet(idx, reqKey) : null;
        if (saved && store.epochCurrent(tok)) return final({...saved.result, replayed: true});
      }
      const r = await run();
      if (sameLogin(held) && recordable(r)) answers.set(key, r);
      while (answers.size > 200) answers.delete(answers.keys().next().value);
      // 업무가 원장에 함께 쓰지 못한 답만 뒤에서 남긴다(같은 세대 토큰일 때만)
      if (reqKey && recordable(r) && sameLogin(held) && store.epochCurrent(tok)) {
        const release = store.beginMutation(held.hash, storeId, 'request');
        try {
          await store.line(held.hash, async () => {
            if (!(await store.existingDir(store.storeSegs(held.hash, storeId)))) return;
            const g = () => { if (!sameLogin(held)) throw fail('AUTH_CHANGED'); store.checkEpoch(tok); };
            g();
            const idx = store.rollIndex(await store.readIndex(held.hash, storeId));
            if (store.requestGet(idx, reqKey)) return;
            store.requestPut(idx, reqKey, replayOf(r));
            await store.writeIndex(held.hash, storeId, idx, g);
          });
        } catch { /* 기억하지 못해도 답은 그대로다 */ } finally { release(); }
      }
      return final(r);
    })();
    inflight.set(key, p);
    try { return await p; } finally { inflight.delete(key); }
  }

  /* 확인 열쇠가 지금 맞는가(회원 통째 지우기만). 읽기만 하고 지우지 않는다 */
  async function wipeReady(input) {
    const value = checkInput('wipe', input), held = value && await holdOf();
    if (!held || value.scope !== 'member') return false;
    return store.verifyWipeToken(value.confirmToken, {hash: held.hash, scope: 'member', storeId: null, targetVersion: await store.wipeTargetVersion(held.hash, 'member', null)}, now());
  }
  /* 상한 시간 안의 결과만 받는다: 시간이 넘으면 TIMED_OUT을 돌려준다. 콜백 안에서 바깥 변수를 바꾸지 않고, 부른 쪽이 반환값으로만 채택한다
     (늦게 끝난 작업이 뒤 단계의 결과를 덮어쓰지 못하게) */
  const TIMED_OUT = Symbol('timedOut');
  const within = (ms, work) => {
    let timer = null;
    return Promise.race([Promise.resolve().then(work), new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), ms); })]).finally(() => clearTimeout(timer));
  };
  const clearing = new Map(); // 회원 해시 → {ends, out}. 앱의 삭제 차례가 비우기와 저장 지우기 사이에 들고 있는 것
  const ours = scope => typeof scope?.member === 'string' && !!scope.member && (scope.compartment == null || scope.compartment === 'company') && (scope.product == null || scope.product === 'shortform');
  /* 앱의 삭제 차례 3번: 그 회원의 새 진입을 막고, 합성과 저장을 물러나게 한 뒤, 고객 폴더에 남긴 파일의 안내를 메모리로 옮긴다.
     안내를 든 원장과 저널은 다음 차례에 지워진다. 막은 것은 저장된 것까지 지운 뒤 wipeStored가 푼다 */
  async function wipeVolatile(scope, {stopMs = 3500, readMs = 10_000} = {}) {
    if (!ours(scope)) return;
    const hash = S.memberHashOf(scope.member), row = clearing.get(hash) || {ends: [], out: [], locks: [], doneLocks: []};
    row.ends.push(store.bumpEpoch(hash, 'member'));
    clearing.set(hash, row);
    for (const k of [...answers.keys()]) if (k.startsWith(hash + '/')) answers.delete(k);
    await within(stopMs, async () => { await ops.killScope(hash); await store.drainMutations(hash); }).catch(() => {});
    // 깨져서 읽을 수 없는 기록은 다시 읽어도 같으므로 건너뛰고 그랬다고 알린다. 그 밖에 다 읽지 못하면 원장을 지우지 않게 알린다. 원장이 사라지면 고객 폴더에 남은 파일의 자리를 다시 알 길이 없다
    // 읽은 것은 콜백 안의 지역 모음(got)에만 담고, 시간 안에 다 읽었을 때만 row에 옮긴다(늦게 끝난 읽기가 row를 바꾸지 못하게)
    const read = await within(readMs, async () => {
      const got = {out: [], locks: [], doneLocks: [], unreadable: false};
      const broken = error => { if (error?.code === 'BROKEN') { got.unreadable = true; return null; } throw error; };
      // macOS 잠금(UF_IMMUTABLE)이 남았을 수 있는 고객 파일. 앱 자료를 지우는 권한은 고객 파일까지 미치지 않으므로 여기서는 풀지 않고,
      // 지운 뒤 돌려주는 보존 목록에 lockMayRemain으로 알린다(미완성 쪽은 locks, 확정까지 끝난 완성본 쪽은 doneLocks)
      const lockRows = (targets, done, s) => { for (const t of targets) (done ? got.doneLocks : got.locks).push({path: t.file, storeId: s, ...(lockIdOf(t.stat) ? {stat: lockIdOf(t.stat)} : {})}); };
      for (const s of await store.listStores(hash)) {
        const idx = await store.readIndex(hash, s).catch(broken);
        if (idx) {
          got.out.push(...idx.unfinishedExportNotices.map(n => ({path: n.path, created: n.created, stat: n.stat, storeId: s, ...(n.lockMayRemain === true ? {lockMayRemain: true, lockCode: n.lockCode} : {}), ...(n.completed === true ? {completed: true} : {})})));
          // 앞선 저장이 풀지 못하고 원장에 남긴 잠금(pendingUnlocks)도 알린다. 완성본에서 옮긴 것은 미완성 후보가 아니다
          for (const it of idx.pendingUnlocks || []) {
            const done = it.committed === true;
            if (!done) got.out.push({path: it.path, created: true, stat: {dev: it.stat?.dev, ino: it.stat?.ino}, storeId: s});
            lockRows([{file: it.path, stat: it.stat}], done, s);
          }
        }
        for (const runId of await store.listRunDirs(hash, s)) {
          const j = await store.readJournal(hash, s, runId).catch(broken);
          if (j?.broken) got.unreadable = true;
          else if (j) {
            if (j.phase !== 'committed') got.out.push(...store.journalCandidates(j).map(c => ({...c, storeId: s})));
            lockRows(S.lockTargetsOf(j), j.phase === 'committed', s);
          }
          // 초안 저장의 저널(draft-export-journal.json)도 같은 자리에서 읽는다
          const d = await store.readDraftJournal(hash, s, runId).catch(broken);
          if (d?.broken) got.unreadable = true;
          else if (d) {
            const done = d.draftCommitted === true;
            if (!done) got.out.push(...store.journalCandidates({draftPath: d.draftPath, draftCreated: d.draftCreated, draftStat: d.draftStat}).map(c => ({...c, storeId: s})));
            lockRows(S.lockTargetsOf(d), done, s);
          }
        }
      }
      return got;
    }).catch(() => TIMED_OUT);
    if (read === TIMED_OUT || !isObj(read)) throw Object.assign(Error('NOTICES_UNREAD'), {code: 'NOTICES_UNREAD'});
    row.out.push(...read.out);
    row.locks.push(...read.locks);
    row.doneLocks.push(...read.doneLocks);
    if (read.unreadable) row.unreadable = true;
  }
  /* 삭제 차례 4번 뒤: 막은 것을 풀고, 남긴 파일을 지금 디스크와 다시 대조해 돌려준다(지우기 응답과 같은 공용 파이프라인을 checkMs 안에서) */
  async function wipeStored(scope, {checkMs = 8000} = {}) {
    if (!ours(scope)) return {preserved: []};
    const hash = S.memberHashOf(scope.member), row = clearing.get(hash);
    if (!row) return {preserved: []};
    clearing.delete(hash);
    for (const end of row.ends) end();
    const left = [...row.out, ...ops.takeExports(hash)];
    // 기록은 이미 지워졌으니, 느린 디스크라 제때 대조하지 못해도 자리만은 「확인하지 못함」으로 돌려준다(완성본 · 잠금 표시는 잃지 않는다)
    const res = await resolvePreservedPerStore(left, row.locks, row.doneLocks, {checkMs});
    const preserved = finishPreserved(res, () => true);
    return {preserved, ...(row.unreadable ? {unreadable: true} : {})};
  }

  const api = Object.fromEntries(CHANNELS.map(c => [c, input => call(c, input)]));
  return {...api, media: input => call('media', input), call, channels: IPC_CHANNELS, channelByMethod: IPC_BY_CHANNEL, progressChannel: PROGRESS_CHANNEL, mediaChannel: MEDIA_CHANNEL,
    store, ops, ff, winlock: lock, replayOf, wipeReady, wipeVolatile, wipeStored,
    /* 계정 알림. nextState를 주면 (로그인 · 회원 · 세션 세대)가 실제로 바뀌었을 때만 작업을 끊는다(같은 로그인 재발행은 {changed:false}).
       돌려주는 값은 약속이면서 changed 칸을 바로 읽을 수 있다(인자 없이 부르면 늘 바뀐 것으로 본다) */
    accountChanged(nextState) {
      if (nextState !== undefined) {
        const key = authKeyOf(nextState);
        if (key === lastAuthKey) { const same = Promise.resolve({changed: false}); same.changed = false; return same; }
        lastAuthKey = key;
      } else {
        try { lastAuthKey = authKeyOf(getAuthState()); } catch { lastAuthKey = null; }
      }
      answers.clear();
      for (const [, c] of ops.controllers) c.ac.abort(fail('AUTH_CHANGED'));
      const done = Promise.resolve().then(() => ff.killAll()).then(() => ({changed: true}));
      done.catch(() => {});
      done.changed = true;
      return done;
    },
    /* 끝내기: 진행 중 합성 · 반입을 멈추고 FFmpeg 트리, 활성 디스크 변이, 진행 중 요청, 합성 정리까지 기다린 뒤 잠금 워커를 닫는다(상한 시간 안에서) */
    async dispose({timeoutMs = 10000} = {}) {
      disposed = true;
      for (const [, c] of ops.controllers) { try { c.ac.abort(fail('SHORTFORM_CANCELLED')); } catch { /* 무시 */ } }
      let timer = null;
      const limit = new Promise(r => { timer = setTimeout(r, timeoutMs); timer.unref?.(); });
      const settle = async () => {
        await Promise.allSettled([Promise.resolve().then(() => ff.killAll())]);
        const waits = [...running, ...inflight.values(), ...[...ops.controllers.values()].map(c => c?.done).filter(x => x && typeof x.then === 'function')];
        waits.push(typeof store.drainAllMutations === 'function' ? Promise.resolve().then(() => store.drainAllMutations()) : Promise.resolve());
        await Promise.allSettled(waits);
      };
      try { await Promise.race([settle(), limit]); } finally { clearTimeout(timer); }
      // 풀리지 않았을 수 있는 잠금은 디스크의 저널이 영속 기록을 가지고 다음 시작의 복구가 이어받으므로, 여기서는 닫기 결과를 쓰지 않는다
      await lock.dispose?.();
    }};
}

module.exports = {createSolioShortformHost, CHANNELS, IPC_BY_CHANNEL, IPC_CHANNELS, PROGRESS_CHANNEL, MEDIA_CHANNEL, ERROR_CODES, checkInput};
