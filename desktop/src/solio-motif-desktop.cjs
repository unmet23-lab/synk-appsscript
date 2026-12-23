'use strict';
// 솔리오 「내 모티프」 본체 호스트(desktop/src/main.cjs만 부른다).
// GPT + Claude 교차 검수(GB1 P0, GB3~GB14, CB1~CB2, CB6~CB9, GC13) 전량 반영.
// 2단계(설계서 2-3 · 3 · 4절): 칸별 AES-256-GCM 암호화 저장(2단계 키링 · 1차 평문 즉시 승격 · 토큰 래핑 DEK),
// 서버 정본 동기화(pull → 병합/원격 파기/E2E 확인 → push, CAS 3회 재시도), 선택형 종단간 동기화, 웹 원격 MCP 열쇠 관리.

const fs = require('./write-guard.cjs').fs;
const guard = require('./write-guard.cjs');
require('./solio-motif-lock.cjs').useFs(guard); // 잠금과 원자 쓰기도 같은 쓰기 확인을 지난다
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const motifCrypto = require('./solio-motif-crypto.cjs');
const { createMotifSyncClient, DEFAULT_BASE_URL: DEFAULT_SYNC_BASE_URL } = require('./solio-motif-sync-client.cjs');
const { createStorage, subjectHashOf } = require('./solio-motif-desktop/storage.cjs');
const { createSyncGuards, createSession } = require('./solio-motif-desktop/session.cjs');
const { createTokenStore, createMcpActions } = require('./solio-motif-desktop/mcp-tokens.cjs');
const { createWipeOperations } = require('./solio-motif-desktop/wipe.cjs');
const {
  createRemoteSync, createRemoteMcpActions, REMOTE_DEST_RE,
} = require('./solio-motif-desktop/remote.cjs');
const { createSync } = require('./solio-motif-desktop/sync.cjs');
const { createSnapshotStore } = require('./solio-motif-desktop/snapshot.cjs');
const { createDomainActions } = require('./solio-motif-desktop/domains.cjs');
const { createPrivacyActions } = require('./solio-motif-desktop/privacy.cjs');
const { createCatalystActions } = require('./solio-motif-desktop/catalyst.cjs');
const { createSyncSettings } = require('./solio-motif-desktop/sync-settings.cjs');

let motifModulePromise = null;
function loadMotifCore() {
  if (!motifModulePromise) {
    const candidates = [
      path.resolve(__dirname, '..', '..', 'packages', 'motif', 'src', 'index.mjs'),
      path.resolve(__dirname, 'motif-core', 'index.mjs'),
    ];
    const corePath = candidates.find(p => fs.existsSync(p)) || candidates[0];
    motifModulePromise = import(pathToFileURL(corePath).href);
  }
  return motifModulePromise;
}

const DEFAULT_WIPE_GRACE_MS = 30_000;

function createDesktopSolioMotif({
  userData,
  getAuthState,
  onChanged = () => {},
  homeDir,
  appDataDir,
  platform = process.platform,
  nodeExecutable,
  packaged = false,
  serverScriptPath = path.join(__dirname, 'solio-motif-mcp-server.cjs'),
  wipeGraceMs = DEFAULT_WIPE_GRACE_MS,
  now = () => new Date().toISOString(),
  classifier = null,
  safeStorage = null,
  keyProtector = null,
  encryptionPolicy = 'auto',
  getAccessToken = null,
  fetcher = null,
  syncBaseUrl = DEFAULT_SYNC_BASE_URL,
  resourcesPath = null,
  motifNodeSha256 = null,
  // 시험용 관찰 지점: 칸 동기화 큐에 일이 들어간 직후 칸 이름으로 부른다(실제 sleep 없이 큐 대기 경합을 재현한다)
  onSyncEnqueued = null,
} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('Invalid motif host options: getAuthState required');
  if (!userData || typeof userData !== 'string') throw new TypeError('Invalid motif host options: userData required');

  const storeDir = path.join(path.resolve(userData), 'motif');
  const globalLockPath = path.join(storeDir, '.global.lock');
  const tokensPath = path.join(storeDir, 'tokens.json');
  const activeSessionPath = path.join(storeDir, 'active-session.json');
  const envOpts = { ...(homeDir ? { homeDir } : {}), ...(appDataDir ? { appDataDir } : {}), platform };
  // CA9 · GA3 · GA12: OS 보호기(safeStorage, 시험에서는 keyProtector)가 있으면 칸별 DEK로 암호화한다.
  // auto 정책에서 보호기가 없으면 1차와 같은 로컬 기본 보호(평문)로 남고, strict 정책이면 아무것도 읽고 쓰지 않는다.
  const protector = motifCrypto.createKeyProtector({ safeStorage, keyProtector, platform, encryptionPolicy });
  const encryptionOn = protector.available === true;
  const syncClient = createMotifSyncClient({ getAccessToken, fetcher, sameLogin: held => sameLogin(held), baseUrl: syncBaseUrl });
  const cryptoReady = new Set();
  const plainCompartmentsChecked = new Set(); // B1
  const syncingNow = new Set();
  const remoteWipeRetryAt = new Map();
  const wipeTimers = new Map();

  function login() {
    const auth = getAuthState();
    const account = auth?.signedIn === true ? auth.account : null;
    if (typeof account?.synk_user_id !== 'string' || !account.synk_user_id) return null;
    // GB6/CB11: 연령 검증 메타(is_adult_verified === true)가 명시된 경우에만 Day 1 'adult', 미명시는 'unknown'
    const initialAgeStatus = account.is_minor === true
      ? 'minor_14_18'
      : (account.is_adult_verified === true ? 'adult' : 'unknown');
    return {
      id: account.synk_user_id,
      subjectHash: subjectHashOf(account.synk_user_id),
      generation: auth.sessionGeneration,
      initialAgeStatus,
    };
  }

  function sameLogin(held) {
    const cur = login();
    return !!cur && cur.id === held.id && cur.generation === held.generation;
  }

  // 호스트마다 저장소와 잠금 상태를 한 번만 만들고, 앞에서 준비한 기능만 다음 단계에 넘긴다.
  const host = {
    onChanged, platform, nodeExecutable, packaged, serverScriptPath, wipeGraceMs, now, classifier,
    resourcesPath, motifNodeSha256, onSyncEnqueued, storeDir, globalLockPath, tokensPath,
    activeSessionPath, envOpts, protector, encryptionOn, syncClient, cryptoReady,
    plainCompartmentsChecked, syncingNow, remoteWipeRetryAt, wipeTimers, login, sameLogin,
    loadMotifCore,
  };

  const store = createStorage(host);
  const guards = createSyncGuards();
  const tokens = createTokenStore({ host, store });
  const wipe = createWipeOperations({ host, store, guards, tokens });
  const remote = createRemoteSync({ host, store, guards, wipe });
  const sync = createSync({ host, store, guards, wipe, remote });
  const ledger = createSnapshotStore({ host, store, wipe, remote, sync });
  const session = createSession({ host, store, guards, tokens, wipe, sync, ledger });

  const {
    accountChanged, bootSweepDone, flushSession, snapshot, setCompartment, setCompanySync,
    setCloudSync, wipeVolatile, dispose,
  } = session;
  const {
    selectCategory, applyDirectText, cancelCategorySwitch, declareCore, upsertOverlay, deleteOverlay,
    updatePersonaAxis, feedbackTone, setHonorific, confirmWeeklyCard, rollbackWeeklyCard,
    answerExplore, resolveQuarantine,
  } = createDomainActions({ host, wipe, ledger, session });
  const {
    deleteEvent, unblockTopic, updateConsent, confirmUnder14, dismissUnder14, requestWipe, cancelWipe,
    finalizeWipe,
  } = createPrivacyActions({ host, store, tokens, wipe, remote, sync, ledger, session });
  const { previewBrief, bindMcp, unbindMcp } = createMcpActions({ host, store, tokens, ledger, session });
  const {
    recordCopiedCard, generateCatalyst, acceptCatalyst, editCatalystDraft, markCatalystUsed,
    dismissCatalyst,
  } = createCatalystActions({ host, store, ledger, session });
  const {
    syncNow, rotateEncryptionKey, enableE2eSync, disableE2eSync, unlockE2eSync,
  } = createSyncSettings({ host, store, guards, tokens, remote, sync, ledger, session });
  const { manageRemoteMcp } = createRemoteMcpActions({ host, store, guards, remote, ledger, session });

  return {
    storeDir,
    whenBootSweepDone: () => bootSweepDone,
    accountChanged,
    flushSession,
    wipeVolatile,
    dispose,
    snapshot,
    setCompartment,
    selectCategory,
    applyDirectText,
    cancelCategorySwitch,
    declareCore,
    upsertOverlay,
    deleteOverlay,
    updatePersonaAxis,
    feedbackTone,
    setHonorific,
    confirmWeeklyCard,
    rollbackWeeklyCard,
    answerExplore,
    approveQuarantine: input => resolveQuarantine(input, true),
    rejectQuarantine: input => resolveQuarantine(input, false),
    deleteEvent,
    unblockTopic,
    updateConsent,
    confirmUnder14,
    dismissUnder14,
    requestWipe,
    cancelWipe,
    finalizeWipe,
    setCompanySync,
    previewBrief,
    bindMcp,
    unbindMcp,
    rotateToken: bindMcp,
    recordCopiedCard,
    generateCatalyst,
    acceptCatalyst,
    editCatalystDraft,
    markCatalystUsed,
    dismissCatalyst,
    setCloudSync,
    syncNow,
    rotateEncryptionKey,
    enableE2eSync,
    disableE2eSync,
    unlockE2eSync,
    manageRemoteMcp,
  };
}

module.exports = {
  createDesktopSolioMotif,
  subjectHashOf,
  REMOTE_DEST_RE,
};
