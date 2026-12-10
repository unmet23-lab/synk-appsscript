'use strict';
/*
 * 가게 숏폼 1단계 본체 호스트(main.cjs 전용). IPC 11개와 진행 알림, 범위를 좁힌 로컬 미디어 읽기 통로만 공개한다.
 *   synk:solio-shortform-{snapshot, save-asset, delete-asset, plan, render, revise-text, confirm-platform-ai-disclosure,
 *                         export-video, export-benchmark-draft, cancel, wipe}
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

const CHANNELS = Object.freeze(['snapshot', 'saveAsset', 'deleteAsset', 'plan', 'render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel', 'wipe']);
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
  'SHORTFORM_NOT_CANCELLABLE', 'STALE_VERSION', 'SHORTFORM_MANIFEST_STALE', 'EXPORT_LOCK_UNSUPPORTED', 'SHORTFORM_EXPORT_BUSY', 'FORBIDDEN_EXPORT_DESTINATION', 'EXPORT_TARGET_EXISTS',
  'EXPORT_IO_ERROR', 'EXPORT_INCOMPLETE', 'EXPORT_COMMITTED_METRICS_PENDING', 'SHORTFORM_EXPORT_CANCELLED', 'SHORTFORM_FONT_MISSING']);
const REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;
const ID = S.ID;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const bad = () => ({ok: false, code: 'VALUE'});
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
  winlock = null, appRoot = null, repoRoot = null, now = Date.now, onProgress = () => {}, limits = {}, hooks = {}, io = undefined} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState is required');
  const store = S.createShortformStore({userData, getAuthState, now, appRoot, repoRoot, limits, hooks, ...(io ? {io} : {})});
  const ff = ffmpeg && typeof ffmpeg.ffmpeg === 'function' ? ffmpeg : R.createFfmpeg(ffmpeg || {});
  const lock = winlock || createWinLock();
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
  const storeOf = (held, storeId) => held.stores.find(s => s.storeId === storeId) || null;
  function errorOf(e) {
    const code = ERROR_CODES.includes(e?.code) ? e.code : e?.code === 'BROKEN' || e?.code === 'ENOSPC' ? 'STORAGE' : 'NOT_AVAILABLE';
    return {ok: false, code};
  }

  /* 멱등 답: 다시 부른 쪽이 화면을 이어 그릴 핵심 칸을 남긴다(JSON으로 옮길 수 있는 값만) */
  const REPLAY_KEYS = ['code', 'runId', 'assetId', 'version', 'cancelled', 'run', 'aiCopyAdopted', 'kind', 'sourceHadC2pa', 'cancelledRuns', 'preserved', 'manualToggleState',
    'c2paAiLabelCompliant', 'exportPath', 'manifestPath', 'draftPath', 'mp4Sha256', 'disclosure'];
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
    const guard = guardOf(ctx);
    const release = store.beginMutation(held.hash, storeId, 'snapshot');
    let idx, targets;
    try {
      ({idx, targets} = await store.line(held.hash, async () => {
        guard();
        let cur = await store.readIndex(held.hash, storeId);
        const exists = !!(await store.existingDir(store.storeSegs(held.hash, storeId)));
        let dirty = false;
        if (exists) {
          let reread = false;
          // 이전 부팅에서 멈춘 내보내기 저널을 복구한다(살아 있는 내보내기는 건드리지 않는다). 복구는 원장을 스스로 쓰므로 다시 읽기만 한다
          for (const runId of await store.listRunDirs(held.hash, storeId)) {
            if (ops.lockedRunsOf(ctx).has(runId)) continue;
            await softly(async () => {
              try { const r = await store.recoverJournalLocked(held.hash, storeId, runId, {guard, skipLive: j => ops.liveJournal(ctx)(runId, j)}); if (r.state !== 'none' && r.state !== 'live') reread = true; }
              catch (e) { if (e?.code !== 'EXPORT_COMMITTED_METRICS_PENDING') throw e; }
            }).then(ok => { if (!ok) reread = true; });
            // 고아 스테이지 회수는 원장을 바꾸지 않는다
            await softly(() => store.reclaimOrphanStages(held.hash, storeId, runId, guard));
          }
          // 강제 종료로 남은 반입 임시 폴더(work-import-*)와 지우다 만 자산 파일을 쓸어 낸다
          if (typeof store.sweepOrphanAssets === 'function') {
            await softly(async () => { const r = await store.sweepOrphanAssets(held.hash, storeId, {guard, selfCount: 1}); if (r?.changed) reread = true; });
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
    const guard = guardOf(ctx);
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
        checkCounts(await store.readIndex(held.hash, value.storeId), value.kind, declaration);
        const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), liveJournal: ops.liveJournal(ctx), neededBytes: bytes.length});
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
        checkCounts(await store.readIndex(held.hash, value.storeId), value.kind, declaration);
        const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), liveJournal: ops.liveJournal(ctx), neededBytes: outBytes.length});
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
          const lim = await store.enforceLimits(held.hash, value.storeId, {guard, lockedRuns: ops.lockedRunsOf(ctx), liveJournal: ops.liveJournal(ctx)});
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
  /* Windows의 일시 잠금(EBUSY · EPERM)은 한 번만 짧게 다시 해 본다 */
  async function removeTreeRetry(segs) {
    try { await store.removeTree(segs); return true; } catch (e) {
      if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e?.code)) return false;
      await new Promise(r => setTimeout(r, 150));
      try { await store.removeTree(segs); return true; } catch { return false; }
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
        const out = [];
        const plans = [];
        // 4-1. 수집(일시 IO 오류면 아무것도 지우지 않은 채 멈춘다)
        try {
          const stores = scope === 'store' ? [storeId] : await store.listStores(held.hash);
          for (const s of stores) {
            const idx = await store.readIndex(held.hash, s);
            out.push(...idx.unfinishedExportNotices.map(n => ({path: n.path, created: n.created, stat: n.stat})));
            const committed = [];
            for (const runId of await store.listRunDirs(held.hash, s)) {
              const j = await store.readJournal(held.hash, s, runId);
              if (j?.broken) unreadable = true;
              if (!j || j.broken) continue;
              if (j.phase === 'committed') committed.push(runId); else out.push(...store.journalCandidates(j));
            }
            plans.push({s, committed});
          }
          // 잠금 때문에 저널에 적지 못한 식별값까지 더한다. 지우기가 끝날 때까지 메모리에서 놓지 않는다(거절되면 다음 지우기가 다시 알린다)
          out.push(...ops.takeExports(held.hash, storeId, {keep: true}));
        } catch { out.push(...ops.takeExports(held.hash, storeId, {keep: true})); return {out, failed: true}; }
        // 4-2. 진행 중이던 저장이 새 판본을 확정했으면 열쇠는 더 이상 이 자료를 가리키지 않는다
        let sig1;
        try { sig1 = await revSigOf(held.hash, scope, storeId); } catch { return {out, failed: true}; }
        if (sig1 !== sig0) return {out, invalid: true};
        if (!sameLogin(held)) return {out, auth: false};
        // 4-3. 가게 범위는 그 부서 권한이 아직 있는지 다시 읽는다
        if (ctx && !(await ctx.recheckStore())) return sameLogin(held) ? {out, notAllowed: true} : {out, auth: false};
        let removed = 0;
        for (const {s, committed} of plans) {
          for (const runId of committed) {
            try { await store.recoverJournalLocked(held.hash, s, runId, {}); } catch { /* 공간 부족이 이어져도 원장은 곧 지운다 */ }
          }
          await hooks.wipeBeforeDelete?.({hash: held.hash, storeId: s});
          // 기다리는 사이 로그아웃 · 계정 전환이 있었으면 지우지 않는다(이미 모은 보존 후보는 돌려준다)
          if (!sameLogin(held)) return {out, auth: false, removed};
          if (!(await removeTreeRetry(store.storeSegs(held.hash, s)))) return {out, failed: true, removed};
          removed += 1;
        }
        if (scope === 'member') {
          if (!sameLogin(held)) return {out, auth: false, removed};
          if (!(await removeTreeRetry(store.memberSegs(held.hash)))) return {out, failed: true, removed};
        }
        out.push(...ops.takeExports(held.hash, storeId));
        return {out, removed};
      });
      // 5. 응답 바로 앞에서 고객 폴더 후보를 다시 대조한다(일부를 못 지웠어도 모은 후보는 돌려준다)
      const preserved = await store.classifyCandidates(done.out);
      if (done.invalid) return {ok: false, code: 'SHORTFORM_CONFIRM_TOKEN_INVALID'};
      if (done.notAllowed) return {ok: false, code: 'NOT_ALLOWED'};
      if (done.auth === false) return {ok: false, code: 'AUTH_CHANGED', preserved};
      if (done.failed) return {ok: false, code: 'STORAGE', preserved};
      return {ok: true, scope, ...(storeId ? {storeId} : {}), preserved, exportedFilesKept: true, ...(unreadable ? {unreadable: true} : {}), [RAW]: done.out};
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
      case 'media': return media(held, value, tok);
      default: return bad();
    }
  }
  /* 보낼 답에서 안쪽 표식(지우기 원 후보)을 뗀다 */
  const outward = r => { if (!isObj(r) || !(RAW in r)) return r; const {[RAW]: _raw, ...rest} = r; return rest; };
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
    // 로그인이 바뀌었으면 AUTH_CHANGED. 지우기가 이미 모은 보존 후보는 함께 돌려준다
    const final = r => (!sameLogin(held) ? {ok: false, code: 'AUTH_CHANGED', ...(channel === 'wipe' && Array.isArray(r?.preserved) ? {preserved: r.preserved} : {})} : r);
    if (channel === 'snapshot' || channel === 'media' || !value.requestId) return final(await run());
    const epoch = channel === 'wipe' ? 'w' : tok.value;
    const key = [held.hash, held.generation, epoch, storeId || 'all', channel, value.scope || '', value.requestId].join('/');
    if (inflight.has(key)) return inflight.get(key);
    if (answers.has(key)) {
      const cached = answers.get(key);
      // 지우기 답은 옛 보존 판정을 그대로 내지 않고 지금 디스크로 다시 대조한다
      if (channel === 'wipe' && Array.isArray(cached[RAW])) {
        let preserved;
        try { preserved = await store.classifyCandidates(cached[RAW]); } catch (e) { return errorOf(e); }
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
  const within = (ms, work) => {
    let timer = null;
    return Promise.race([Promise.resolve().then(work), new Promise(resolve => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
  };
  const clearing = new Map(); // 회원 해시 → {ends, out}. 앱의 삭제 차례가 비우기와 저장 지우기 사이에 들고 있는 것
  const ours = scope => typeof scope?.member === 'string' && !!scope.member && (scope.compartment == null || scope.compartment === 'company') && (scope.product == null || scope.product === 'shortform');
  /* 앱의 삭제 차례 3번: 그 회원의 새 진입을 막고, 합성과 저장을 물러나게 한 뒤, 고객 폴더에 남긴 파일의 안내를 메모리로 옮긴다.
     안내를 든 원장과 저널은 다음 차례에 지워진다. 막은 것은 저장된 것까지 지운 뒤 wipeStored가 푼다 */
  async function wipeVolatile(scope, {stopMs = 3500, readMs = 10_000} = {}) {
    if (!ours(scope)) return;
    const hash = S.memberHashOf(scope.member), row = clearing.get(hash) || {ends: [], out: []};
    row.ends.push(store.bumpEpoch(hash, 'member'));
    clearing.set(hash, row);
    for (const k of [...answers.keys()]) if (k.startsWith(hash + '/')) answers.delete(k);
    await within(stopMs, async () => { await ops.killScope(hash); await store.drainMutations(hash); }).catch(() => {});
    // 깨져서 읽을 수 없는 기록은 다시 읽어도 같으므로 건너뛰고 그랬다고 알린다. 그 밖에 다 읽지 못하면 원장을 지우지 않게 알린다. 원장이 사라지면 고객 폴더에 남은 파일의 자리를 다시 알 길이 없다
    const broken = error => { if (error?.code === 'BROKEN') { row.unreadable = true; return null; } throw error; };
    let read = false;
    await within(readMs, async () => {
      for (const s of await store.listStores(hash)) {
        const idx = await store.readIndex(hash, s).catch(broken);
        if (idx) row.out.push(...idx.unfinishedExportNotices.map(n => ({path: n.path, created: n.created, stat: n.stat})));
        for (const runId of await store.listRunDirs(hash, s)) {
          const j = await store.readJournal(hash, s, runId).catch(broken);
          if (j?.broken) row.unreadable = true;
          else if (j && j.phase !== 'committed') row.out.push(...store.journalCandidates(j));
        }
      }
      read = true;
    }).catch(() => {});
    if (!read) throw Object.assign(Error('NOTICES_UNREAD'), {code: 'NOTICES_UNREAD'});
  }
  /* 삭제 차례 4번 뒤: 막은 것을 풀고, 남긴 파일을 지금 디스크와 다시 대조해 돌려준다 */
  async function wipeStored(scope, {checkMs = 8000} = {}) {
    if (!ours(scope)) return {preserved: []};
    const hash = S.memberHashOf(scope.member), row = clearing.get(hash);
    if (!row) return {preserved: []};
    clearing.delete(hash);
    for (const end of row.ends) end();
    const left = [...row.out, ...ops.takeExports(hash)];
    // 기록은 이미 지워졌으니, 느린 디스크라 제때 대조하지 못해도 자리만은 「확인하지 못함」으로 돌려준다
    let preserved = null;
    await within(checkMs, async () => { preserved = await store.classifyCandidates(left); }).catch(() => {});
    preserved ??= [...new Map(left.map(c => [c.path, {path: c.path, classification: 'ownership_unconfirmed'}])).values()];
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
      await lock.dispose?.();
    }};
}

module.exports = {createSolioShortformHost, CHANNELS, IPC_BY_CHANNEL, IPC_CHANNELS, PROGRESS_CHANNEL, MEDIA_CHANNEL, ERROR_CODES, checkInput};
