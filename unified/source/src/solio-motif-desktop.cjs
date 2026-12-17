'use strict';
// 솔리오 「내 모티프」 본체 호스트(desktop/src/main.cjs만 부른다).
// GPT + Claude 교차 검수(GB1 P0, GB3~GB14, CB1~CB2, CB6~CB9, GC13) 전량 반영.
// 2단계(설계서 2-3 · 3 · 4절): 칸별 AES-256-GCM 암호화 저장(2단계 키링 · 1차 평문 즉시 승격 · 토큰 래핑 DEK),
// 서버 정본 동기화(pull → 병합/원격 파기/E2E 확인 → push, CAS 3회 재시도), 선택형 종단간 동기화, 웹 원격 MCP 열쇠 관리.

const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const guard = require('./write-guard.cjs');
require('./solio-motif-lock.cjs').useFs(guard); // 잠금과 원자 쓰기도 같은 쓰기 확인을 지난다
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const {
  atomicWriteFile,
  ensureDirSafe,
  readJsonSafe,
  sha256Hex,
  withFileLock,
} = require('./solio-motif-lock.cjs');
const binder = require('./solio-motif-binder.cjs');
const motifCrypto = require('./solio-motif-crypto.cjs');
const { createMotifSyncClient, DEFAULT_BASE_URL: DEFAULT_SYNC_BASE_URL } = require('./solio-motif-sync-client.cjs');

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

const VALID_COMPARTMENTS = new Set(['personal', 'company']);
// P1-3: 파기(새 키로 갈아 끼움)와 키 회전 자체가 일으킨 폐기는 다시 회전하지 않는다
const NO_REKEY_REASONS = new Set(['WIPED', 'KEY_ROTATED']);
const REKEY_SIDECAR = 'rekey-due.json';
const DEFAULT_WIPE_GRACE_MS = 30_000;
const ENC_FILE_NAMES = Object.freeze({ ledger: 'ledger.jsonl', state: 'state.json', packets: 'packets.json' });
// 기기 안에서만 의미가 있는 유예 삭제 사건(요청 · 취소)은 서버로 올리지 않는다(CA1: 다른 PC의 wipe_epoch를 올리지 않음)
const LOCAL_ONLY_SYNC_KINDS = new Set(['wipe_requested', 'wipe_cancelled']);
const WIPE_HEADER_KINDS = new Set(['wipe_header', 'wipe_finalized']);
const CAS_RETRY_CODES = new Set(['SYNC_CONFLICT', 'CONFIRM_SEQ_STALE', 'CONFIRM_SEQ_CONFLICT', 'WIPE_EPOCH_STALE', 'E2E_MODE_LOCKED']);
const MAX_SYNC_ATTEMPTS = 4; // 첫 시도 + CAS 재시도 3회
const CASCADE_QUEUE_MAX = 4000; // GB4 · GB7: 개인 → 회사 연쇄 삭제 미전송 대기열 상한(서버 deletedSourceIdsMax와 같다, 넘치면 SYNC_REQUIRED)
const CASCADE_CHUNK = 200; // GB4: /sync 한 번에 보내는 연쇄 삭제 ID 수
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i; // 서버 개인 파기 표식 ID 형식(C1)
const MAX_SYNC_ROUNDS = 25;
const REMOTE_WIPE_RETRY_MS = 15_000;

// GB5 · CB6: 파기된 칸(에포크 > 0)의 비파기 사건 중 에포크가 비어 있으면 지금 에포크를 채운다
function stampWipeEpoch(events, epoch) {
  let changed = false;
  const out = (events || []).map(ev => {
    if (!ev || typeof ev !== 'object' || WIPE_HEADER_KINDS.has(ev.kind)) return ev;
    if (ev.wipe_epoch === undefined || ev.wipe_epoch === null) { changed = true; return { ...ev, wipe_epoch: epoch }; }
    return ev;
  });
  return changed ? out : events;
}

// 서버는 파기 머리글 앞의 비파기 사건을 파기 전 사건으로 본다. 머리글을 맨 앞으로(그 밖의 순서는 그대로) 옮긴다.
function wipeHeadersFirst(events) {
  const heads = [];
  const rest = [];
  for (const ev of events || []) (ev && WIPE_HEADER_KINDS.has(ev.kind) ? heads : rest).push(ev);
  return [...heads, ...rest];
}
const REMOTE_DEST_RE = /^remote_mcp:(?:gemini_web|claude_web|mobile_web|custom:[A-Za-z0-9_-]{4,64})$/;
const REMOTE_LABELS = Object.freeze(['gemini_web', 'claude_web', 'mobile_web', 'custom']);

function codedError(code) {
  return Object.assign(new Error(code), { code });
}

function parseLedgerText(raw) {
  const out = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* ignore malformed trailing line */ }
  }
  return out;
}

function ledgerText(events) {
  return events.map(e => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '');
}

function finalizedEpochOf(events) {
  let epoch = 0;
  for (const ev of events || []) {
    if (ev && WIPE_HEADER_KINDS.has(ev.kind)) epoch = Math.max(epoch, Number(ev.wipe_epoch) || 0);
  }
  return epoch;
}

// Pick r3 축 1: 이 기기에서 실제 파기가 확정(finalizeWipeLocked)된 횟수. 단일 진실원은 meta.local_wipe_seq이고,
// 원장 events는 보지 않는다(새 PC 첫 동기화의 realign이 파기 머리글을 만들어도 오르지 않는다). 유예 요청 · 취소 · 에포크 재조정으로는 오르지 않는다
// Pick wiring GA3: meta.json 읽기 실패(EBUSY 등 I/O 오류)를 ENOENT와 구별하는 내부 심볼(JSON 직렬화되지 않는다)
const META_READ_FAILED = Symbol('motif_meta_read_failed');
function wipeFinalizedEpochOf(meta) {
  const stored = Number(meta?.local_wipe_seq);
  return Number.isSafeInteger(stored) && stored >= 0 ? stored : 0;
}

function eventSignature(events) {
  return (events || [])
    .filter(ev => ev && typeof ev.id === 'string')
    .map(ev => `${ev.id}|${ev.purged === true ? 'p' : ''}|${ev.payload_stripped_t1 === true ? 's' : ''}|${sha256Hex(JSON.stringify(ev.payload ?? null))}`)
    .sort()
    .join('\n');
}

function defaultSyncDoc() {
  return {
    v: 1,
    enabled: false,
    revision: 0,
    last_wipe_id: null,
    mode: 'server_encrypted',
    e2e_salt: null,
    pending_mode_change: null,
    pending_remote_wipe: null,
    sync_attempted: false,
    pending_cascade_ids: [],
    personal_cascade_wipe_ids: [],
    remote_tokens: [],
    status: 'off',
    last_error: null,
    last_synced_at: null,
    last_synced_memory_version: null,
  };
}

function subjectHashOf(userId) {
  return sha256Hex(`synk-motif-subject:${userId}`).slice(0, 32);
}

async function unlinkIfExists(filePath) {
  try { await fsp.unlink(filePath); } catch (err) { if (err?.code !== 'ENOENT') throw err; }
}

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
  const syncChains = new Map();
  const syncingNow = new Set();
  const remoteWipeRetryAt = new Map();
  // GC3 · GD2: 칸별 메모리 동기 상태. 파기 · 삭제 · 끄기 · 동의 변경 진입 첫 줄(await 전)에 동기적으로 올려
  // 전송 직전 syncGuard가 같은 틱에서 확인하게 한다(queueMicrotask 끼어들기까지 차단)
  const syncGuards = new Map();
  // GC7: 칸별 원격 열쇠 목록 변경 순번(늦게 온 목록 응답이 발급 · 폐기 결과를 덮어쓰지 않게)
  const remoteTokenSeq = new Map();
  const remoteRevokeSeq = new Map();

  let activeCompartment = 'personal';
  let sessionSyncChain = Promise.resolve();
  let sessionSyncDirty = false;
  let retrySessionTimer = null;
  const wipeTimers = new Map();
  const hostBindQueues = new Map(); // GB4: 호스트별 연결/재발급/해제 직렬화 큐

  function enqueueHostOp(hostId, fn) {
    const prev = hostBindQueues.get(hostId) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    hostBindQueues.set(hostId, next);
    next.finally(() => { if (hostBindQueues.get(hostId) === next) hostBindQueues.delete(hostId); });
    return next;
  }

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

  function cDirOf(subjectHash, compartmentId) {
    return path.join(storeDir, subjectHash, compartmentId);
  }

  function cLockOf(subjectHash, compartmentId) {
    return path.join(cDirOf(subjectHash, compartmentId), '.motif.lock');
  }

  // ── 2단계 암호화 저장 계층(ledger.jsonl · state.json · packets.json) ─────────────────
  function encCtx(subjectHash, compartmentId, fileKind) {
    return { subjectHash, compartmentId, fileKind };
  }

  async function readRawFile(filePath) {
    try { return await fsp.readFile(filePath, 'utf8'); } catch (err) { if (err?.code === 'ENOENT') return null; throw err; }
  }

  async function keyringFor(subjectHash, compartmentId, { create = true } = {}) {
    if (!encryptionOn) return null;
    const dir = cDirOf(subjectHash, compartmentId);
    if (!create) return motifCrypto.readKeyring(dir, protector);
    await ensureDirSafe(dir, storeDir);
    return motifCrypto.loadOrCreateKeyring(dir, protector, storeDir);
  }

  // GB3: 칸 키링(dek.enc)이 있고 첫 평문 승격이 끝났다고 meta.json에 적힌 칸(encryption_upgraded)이면
  // 원장 · 상태 · 패킷은 반드시 암호문이어야 한다. 평문이 보이면 바꿔치기로 보고 읽거나 재암호화하지 않는다.
  // (dek.enc가 아직 없거나 승격 도중 멈춘 칸만 1차 평문을 받아 승격한다)
  async function encryptionUpgradeDone(subjectHash, compartmentId) {
    const dir = cDirOf(subjectHash, compartmentId);
    if (!fs.existsSync(path.join(dir, motifCrypto.KEYRING_FILE))) return false;
    const meta = await readJsonSafe(path.join(dir, 'meta.json'), null).catch(() => null);
    return meta?.encryption_upgraded === true;
  }

  // 잠금 없이 읽는 화면 조회가 키 회전 커밋과 겹치면 한 번 더 읽는다
  async function readPlain(subjectHash, compartmentId, fileKind) {
    const filePath = path.join(cDirOf(subjectHash, compartmentId), ENC_FILE_NAMES[fileKind]);
    for (let attempt = 0; ; attempt++) {
      const raw = await readRawFile(filePath);
      if (raw === null) return null;
      if (!motifCrypto.isEncryptedContent(raw)) {
        if (await encryptionUpgradeDone(subjectHash, compartmentId)) throw codedError('DECRYPT_FAILED');
        return raw;
      }
      if (!encryptionOn) throw codedError('SECURE_STORAGE_UNAVAILABLE');
      try {
        const ring = await keyringFor(subjectHash, compartmentId, { create: false });
        if (!ring) throw codedError('DECRYPT_FAILED');
        return motifCrypto.decryptMotifContent(raw, ring, encCtx(subjectHash, compartmentId, fileKind)).plaintext;
      } catch (err) {
        if (attempt >= 1) throw err;
        await delay(15);
      }
    }
  }

  async function writePlain(subjectHash, compartmentId, fileKind, text, ring = null, { beforeRename = null } = {}) {
    const filePath = path.join(cDirOf(subjectHash, compartmentId), ENC_FILE_NAMES[fileKind]);
    let data = text;
    if (encryptionOn) {
      const keyring = ring || await keyringFor(subjectHash, compartmentId);
      data = motifCrypto.encryptMotifContent(text, keyring.current, encCtx(subjectHash, compartmentId, fileKind));
    }
    await atomicWriteFile(filePath, data, { mode: 0o600, rootBoundary: storeDir, beforeRename });
  }

  async function readEvents(subjectHash, compartmentId) {
    const raw = await readPlain(subjectHash, compartmentId, 'ledger');
    return raw === null ? [] : parseLedgerText(raw);
  }

  async function writeEvents(subjectHash, compartmentId, events, ring = null, opts = {}) {
    await writePlain(subjectHash, compartmentId, 'ledger', ledgerText(events), ring, opts);
  }

  async function readDoc(subjectHash, compartmentId, fileKind, fallback = null) {
    const raw = await readPlain(subjectHash, compartmentId, fileKind);
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  }

  async function writeDoc(subjectHash, compartmentId, fileKind, value, ring = null) {
    await writePlain(subjectHash, compartmentId, fileKind, JSON.stringify(value, null, 2) + '\n', ring);
  }

  // ── 동기화 상태(sync.json: 판 번호 · 파기 ID · 모드 같은 메타만, 기억 본문은 없다) ─────
  async function readSync(subjectHash, compartmentId) {
    // GB6: 파일이 없을 때(ENOENT)만 기본값이다. EBUSY · 권한 오류 · 손상 JSON은 그대로 던져
    // 기존 동기화 이력(판 번호 · 파기 ID)이 기본값(revision: 0)으로 덮어써지지 않게 한다
    const doc = await readJsonSafe(path.join(cDirOf(subjectHash, compartmentId), 'sync.json'), null, { strict: true });
    if (doc !== null && (typeof doc !== 'object' || Array.isArray(doc))) throw codedError('SYNC_STATE_UNREADABLE');
    return { ...defaultSyncDoc(), ...(doc || {}) };
  }

  async function writeSync(subjectHash, compartmentId, doc) {
    await ensureDirSafe(cDirOf(subjectHash, compartmentId), storeDir);
    await atomicWriteFile(path.join(cDirOf(subjectHash, compartmentId), 'sync.json'), JSON.stringify(doc, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
  }

  // 칸 잠금 안에서 sync.json을 읽고-고쳐-쓴다
  async function updateSyncLocked(subjectHash, compartmentId, mutate) {
    const doc = await readSync(subjectHash, compartmentId);
    const next = (await mutate(doc)) || doc;
    await writeSync(subjectHash, compartmentId, next);
    return next;
  }

  function updateSync(subjectHash, compartmentId, mutate) {
    return withFileLock(cLockOf(subjectHash, compartmentId), () => updateSyncLocked(subjectHash, compartmentId, mutate), { rootBoundary: storeDir });
  }

  function syncEverUsed(doc) {
    return !!doc && (doc.enabled === true || Number(doc.revision) > 0 || doc.sync_attempted === true);
  }

  function syncGuardOf(subjectHash, compartmentId) {
    const key = `${subjectHash}:${compartmentId}`;
    let g = syncGuards.get(key);
    if (!g) {
      g = { mutationSeq: 0, wipePending: 0, syncDisabled: 0, quarantined: 0, busy: 0, syncDisableSeq: 0 };
      syncGuards.set(key, g);
    }
    return g;
  }

  // 진입 첫 줄에서 동기적으로 부른다. 돌려준 release()는 정확히 한 번 플래그를 내린다(mutationSeq는 내리지 않는다)
  function beginGuardedMutation(input, flag, { alsoCompany = false } = {}) {
    const who = login();
    if (!who) return () => {};
    const comp = input?.compartmentId && VALID_COMPARTMENTS.has(input.compartmentId) ? input.compartmentId : activeCompartment;
    const comps = alsoCompany && comp === 'personal' ? ['personal', 'company'] : [comp];
    const touched = comps.map(c => syncGuardOf(who.subjectHash, c));
    for (const g of touched) {
      g.mutationSeq += 1;
      if (flag) g[flag] += 1;
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (flag) for (const g of touched) g[flag] = Math.max(0, g[flag] - 1);
    };
  }

  // GC7 · GC8 · C4: 원격 열쇠 폐기 · 파기 · 봉인 전환이 일어날 때마다 올려, 그 전에 시작된 발급 결과를 기록하지 않게 한다
  function bumpRemoteRevokeSeq(subjectHash, compartmentId) {
    const key = `${subjectHash}:${compartmentId}`;
    remoteRevokeSeq.set(key, (remoteRevokeSeq.get(key) || 0) + 1);
  }

  function bumpRemoteTokenSeq(subjectHash, compartmentId) {
    const key = `${subjectHash}:${compartmentId}`;
    remoteTokenSeq.set(key, (remoteTokenSeq.get(key) || 0) + 1);
  }

  // GB7: who.id가 진짜 계정 ID인지(기동 스텁처럼 subjectHash를 대신 넣은 값이 아닌지)
  function realSubjectId(who) {
    return !!who && typeof who.id === 'string' && who.id.length > 0 && who.id !== who.subjectHash && subjectHashOf(who.id) === who.subjectHash;
  }

  // GB7: 로그아웃 상태에서 기동 파기를 확정할 때 meta.subject_id 또는 원장 사건의 subject_id로 진짜 계정 ID를 찾는다(해시가 맞는 값만)
  async function resolveSubjectIdFor(subjectHash) {
    const ok = id => (typeof id === 'string' && id && subjectHashOf(id) === subjectHash ? id : null);
    for (const comp of VALID_COMPARTMENTS) {
      const meta = await readJsonSafe(path.join(cDirOf(subjectHash, comp), 'meta.json'), null).catch(() => null);
      if (ok(meta?.subject_id)) return meta.subject_id;
    }
    // GB4: OS 보호기가 없는 strict 모드에서는 평문 원장을 읽고 파싱하지 않는다
    if (protector.blocked) return null;
    for (const comp of VALID_COMPARTMENTS) {
      let events = [];
      try { events = await readEvents(subjectHash, comp); } catch { events = []; }
      for (const ev of events) if (ok(ev?.subject_id)) return ev.subject_id;
    }
    return null;
  }

  // GB5: 칸 폴더에 암호화 흔적(키링 · E2E 캐시 · 암호 봉투 파일)이 있는지(던지지 않는 판정)
  async function compartmentLooksEncrypted(subjectHash, compartmentId) {
    const dir = cDirOf(subjectHash, compartmentId);
    if (!fs.existsSync(dir)) return false;
    if (fs.existsSync(path.join(dir, motifCrypto.KEYRING_FILE)) || fs.existsSync(path.join(dir, motifCrypto.E2E_KEY_FILE))) return true;
    for (const fileKind of Object.keys(ENC_FILE_NAMES)) {
      const raw = await readRawFile(path.join(dir, ENC_FILE_NAMES[fileKind])).catch(() => null);
      if (raw !== null && motifCrypto.looksLikeEnvelope(raw)) return true;
    }
    return false;
  }

  // GB5 · B2: 개인 칸 파기 뒤 회사 사본 정리가 끝나기 전에 꺼졌으면(personal/meta.json의 pending_company_wipe_cascade) 마저 지운다.
  // 보호기가 막혔거나(strict) 보호기 없이 암호화된 회사 칸을 만나면 표식을 보존해 보호기가 돌아온 뒤 마저 지운다.
  async function resumePendingCompanyCascade(who) {
    if (!who) return false;
    const pMeta = await readJsonSafe(path.join(cDirOf(who.subjectHash, 'personal'), 'meta.json'), null).catch(() => null);
    if (pMeta?.pending_company_wipe_cascade !== true || pMeta.wipe_in_progress) return false;
    if (protector.blocked) return false;
    if (!encryptionOn && await compartmentLooksEncrypted(who.subjectHash, 'company')) return false;
    try {
      const core = await loadMotifCore();
      // GB5: 잠금 밖에서 읽은 표식은 믿지 않는다. personal → company 잠금 안에서 표식이 아직 있을 때만 회사 사본을 지운다
      const done = await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true, onlyIfPendingCascade: true });
      // GB1: 회사 칸 동기화는 네트워크를 타므로 기다리지 않는다(실패하면 pending_company_resync가 남는다)
      if (done) void kickCompanyResyncAfterPersonalWipe(core, who).catch(() => {});
      return done;
    } catch {
      return false;
    }
  }

  // GB1: 개인 칸은 서버에 올린 적이 없어 /wipe를 예약하지 않았지만 회사 칸은 동기화 중이면,
  // 로컬 회사 사본을 정리한 뒤 회사 칸 동기화를 곧바로 돌려 서버의 회사 사본도 지운다.
  // 실패하면 company/sync.json의 pending_company_resync가 남아 다음 진입 때 다시 돈다.
  async function kickCompanyResyncAfterPersonalWipe(core, who) {
    if (!who || !sameLogin(who)) return { ok: false, skipped: true };
    const cdoc = await readSync(who.subjectHash, 'company').catch(() => null);
    if (!cdoc?.pending_company_resync) return { ok: true, skipped: true };
    if (cdoc.enabled !== true) return { ok: true, skipped: true };
    const res = await enqueueSync(who, 'company', () => runSync(core, who, 'company')).catch(() => null);
    if (res?.ok) {
      await updateSync(who.subjectHash, 'company', d => { delete d.pending_company_resync; return d; }).catch(() => {});
    }
    return res || { ok: false, code: 'NETWORK' };
  }

  // P1-4: E2E 키 캐시(e2e-sync.key.enc)는 복구 암호를 바꾸는 동안 옛 키를 previous로 함께 봉인해 둔다.
  // 메모리에만 두면 앱이 서버 반영 전에 꺼질 때 원격 봉인본을 다시 열 수 없으므로, 서버 푸시가 확정된 뒤에만 previous를 지운다.
  async function loadE2eKeyDoc(subjectHash, compartmentId) {
    if (!encryptionOn) return null;
    const dir = cDirOf(subjectHash, compartmentId);
    const cur = await motifCrypto.loadE2eKeyCache(dir, protector);
    if (!cur) return null;
    let previous = null;
    try {
      const buf = await fsp.readFile(path.join(dir, motifCrypto.E2E_KEY_FILE));
      const doc = JSON.parse(protector.unseal(buf));
      const p = doc?.previous;
      if (p && typeof p.key === 'string' && typeof p.salt === 'string') {
        const k = Buffer.from(p.key, 'base64');
        if (k.length === 32) previous = { key: k, salt: p.salt, kid: motifCrypto.e2eKeyId(k) };
      }
    } catch { previous = null; }
    return { ...cur, previous };
  }

  async function saveE2eKeyDoc(dir, { key, salt, previous = null }) {
    if (!previous) return motifCrypto.saveE2eKeyCache(dir, protector, { key, salt }, storeDir);
    if (!Buffer.isBuffer(key) || key.length !== 32 || typeof salt !== 'string') throw codedError('E2E_KEY_INVALID');
    if (!Buffer.isBuffer(previous.key) || previous.key.length !== 32 || typeof previous.salt !== 'string') throw codedError('E2E_KEY_INVALID');
    const body = JSON.stringify({
      v: 1,
      salt,
      key: key.toString('base64'),
      kid: motifCrypto.e2eKeyId(key),
      previous: { salt: previous.salt, key: previous.key.toString('base64'), kid: motifCrypto.e2eKeyId(previous.key) },
    });
    await atomicWriteFile(path.join(dir, motifCrypto.E2E_KEY_FILE), protector.seal(body), { mode: 0o600, rootBoundary: storeDir });
  }

  // 서버 반영이 끝난 뒤에만 부른다. 그사이 다른 변경으로 current가 바뀌었으면 건드리지 않는다.
  async function dropE2ePreviousKey(subjectHash, compartmentId, expectedKid) {
    await withFileLock(cLockOf(subjectHash, compartmentId), async () => {
      const cur = await loadE2eKeyDoc(subjectHash, compartmentId);
      if (!cur?.previous || cur.kid !== expectedKid) return;
      await motifCrypto.saveE2eKeyCache(cDirOf(subjectHash, compartmentId), protector, { key: cur.key, salt: cur.salt }, storeDir);
    }, { rootBoundary: storeDir });
  }

  // GA12 · 카본 A7 · CA9: 첫 조회 때 1차 평문을 즉시 SYNK-MOTIF-ENC-1로 승격하고, 멈춘 키 회전(previous 남음)을 끝까지 마친다.
  async function ensureCompartmentCrypto(who, compartmentId) {
    await ensureCompartmentCryptoInner(who, compartmentId);
    // GB5: 개인 · 회사 칸 준비가 끝난 뒤 남은 회사 사본 정리 표식을 마저 처리한다
    if (who && compartmentId === 'company') await resumePendingCompanyCascade(who);
  }

  async function ensureCompartmentCryptoInner(who, compartmentId) {
    if (!who) return;
    // P2: 암호화가 꺼진 환경에서도 확정 파기 도중 멈춘 칸(wipe_in_progress)은 다른 일보다 먼저 마저 끝낸다
    if (!encryptionOn) {
      await resumeWipeInProgressAndCascade(who, compartmentId);
      // B1: 보호기가 일시적으로 없는데 이 칸이 이미 암호화돼 있으면(dek.enc 또는 암호 봉투 원장) 평문으로 덮어쓰지 않고 닫는다
      await assertNoEncryptedLeftovers(who.subjectHash, compartmentId);
      // A10 · GA15: 강제 종료로 남은 미확정 연쇄 삭제 ID를 재기동 직후 정리한다
      if (compartmentId === 'personal' && fs.existsSync(cDirOf(who.subjectHash, compartmentId))) {
        const core = await loadMotifCore();
        await withFileLock(cLockOf(who.subjectHash, compartmentId), () => reconcileUncommittedCascadeIdsLocked(core, who), { rootBoundary: storeDir });
      }
      return;
    }
    const memoKey = `${who.subjectHash}:${compartmentId}`;
    if (cryptoReady.has(memoKey)) return;
    const dir = cDirOf(who.subjectHash, compartmentId);
    if (!fs.existsSync(dir)) {
      // Carbon B1: 빈 칸이어도 래핑 DEK가 없는 미폐기 1차 토큰은 즉시 폐기한다(재연결 필요로 정직하게 표시)
      await revokeTokens(
        t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId && !t.wrapped_dek,
        { reason: 'ENCRYPTION_UPGRADE_REBIND' },
      );
      cryptoReady.add(memoKey);
      return;
    }
    let resumedWipe = false;
    await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      // GB1 · CB5: 확정 파기 도중 멈춘 칸은 남은 파기부터 마저 끝낸다(옛 키 파일을 다시 살리지 않는다)
      const metaNow = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (metaNow.wipe_in_progress) {
        const core = await loadMotifCore();
        const r = await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, resume: metaNow.wipe_in_progress });
        resumedWipe = r.ok === true && compartmentId === 'personal';
      }
      // GB3: 키링을 만들기 전에 승격 완료 여부를 본다(이미 끝난 칸의 평문은 받지 않는다)
      const upgradeDone = await encryptionUpgradeDone(who.subjectHash, compartmentId);
      const ring = await keyringFor(who.subjectHash, compartmentId);
      let rotated = false;
      for (const fileKind of Object.keys(ENC_FILE_NAMES)) {
        const raw = await readRawFile(path.join(dir, ENC_FILE_NAMES[fileKind]));
        if (raw === null) continue;
        const encrypted = motifCrypto.isEncryptedContent(raw);
        if (!encrypted && upgradeDone) throw codedError('DECRYPT_FAILED');
        if (encrypted && motifCrypto.envelopeKid(raw) === ring.current.kid) continue;
        const plain = encrypted
          ? motifCrypto.decryptMotifContent(raw, ring, encCtx(who.subjectHash, compartmentId, fileKind)).plaintext
          : raw;
        await writePlain(who.subjectHash, compartmentId, fileKind, plain, ring);
        if (encrypted) rotated = true;
      }
      const needCommit = !!ring.previous;
      if (needCommit) rotated = true;
      const heldKey = `${who.subjectHash}:${compartmentId}`;
      const curKid = ring.current.kid;
      // B4 · GB9: 옛 키를 파기(commit)하기 전에 토큰부터 폐기한다(사이에 꺼져도 옛 DEK를 래핑한 토큰이 살아 남지 않는다).
      // 지금 키(current.kid)와 다른 키를 래핑한 토큰은 previous가 없어도 늘 폐기한다.
      // 열쇠가 래핑되지 않은 1차 토큰은 암호화 원장을 읽을 수 없으니 정직하게 '재연결 필요'로 돌린다
      await revokeTokens(
        t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId && !t.wrapped_dek,
        { reason: 'ENCRYPTION_UPGRADE_REBIND', heldLock: heldKey },
      );
      await revokeTokens(
        t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId && !!t.wrapped_dek && (rotated || t.wrapped_dek?.kid !== curKid),
        { reason: 'KEY_ROTATED', heldLock: heldKey },
      );
      if (needCommit) await motifCrypto.commitKeyRotation(dir, protector, storeDir);
      // GA2: 미완료 회전이 아니어도 앞선 중단으로 남은 옛 키 · 원장 임시 파일을 칸 잠금 안에서 청소한다
      else await motifCrypto.purgeStaleKeyTempFiles(dir, storeDir).catch(() => {});
      // GB3: 세 파일이 모두 암호문이 된 뒤에만 승격 완료 표식을 남긴다(meta.json이 아직 없는 칸은 기본 메타를 굳히지 않는다)
      // GB6: 로그아웃 기동 파기가 평문 원장을 읽지 않고도 계정 ID를 찾도록 진짜 계정 ID를 meta.json에 함께 남긴다
      {
        const metaPath = path.join(dir, 'meta.json');
        const curMeta = await readJsonSafe(metaPath, null, { strict: true });
        if (curMeta && typeof curMeta === 'object' && !Array.isArray(curMeta)) {
          const addUpgrade = !upgradeDone && curMeta.encryption_upgraded !== true;
          const addSubject = realSubjectId(who) && !curMeta.subject_id;
          if (addUpgrade || addSubject) {
            const nextMeta = { ...curMeta, ...(addUpgrade ? { encryption_upgraded: true } : {}), ...(addSubject ? { subject_id: who.id } : {}) };
            await atomicWriteFile(metaPath, JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
          }
        }
      }
      // P1-3: 마지막 로컬 AI 위임이 풀린 뒤 멈춘 DEK 회전(rekey_due)을 칸 잠금 안에서 마저 끝낸다(실패는 삼키지 않는다)
      await completePendingRekeyLocked(who.subjectHash, compartmentId);
      // A10 · GA15: 강제 종료로 남은 미확정 연쇄 삭제 ID를 재기동 직후 칸 잠금 안에서 정리한다
      if (compartmentId === 'personal') await reconcileUncommittedCascadeIdsLocked(await loadMotifCore(), who);
    }, { rootBoundary: storeDir });
    if (resumedWipe) {
      const core = await loadMotifCore();
      await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true }).catch(() => {});
    }
    cryptoReady.add(memoKey);
  }

  // B1: 암호화가 꺼진 환경에서 이미 암호화된 칸을 만나면 SECURE_STORAGE_UNAVAILABLE로 fail-closed(runAuthorized가 코드로 돌려준다).
  // 이 프로세스에서는 보호기가 꺼져 있어 새 암호문이 생기지 않으므로 한 번 통과한 칸은 기억해 둔다(plainCompartmentsChecked).
  async function assertNoEncryptedLeftovers(subjectHash, compartmentId) {
    const memoKey = `${subjectHash}:${compartmentId}`;
    if (plainCompartmentsChecked.has(memoKey)) return;
    const dir = cDirOf(subjectHash, compartmentId);
    if (fs.existsSync(dir)) {
      if (fs.existsSync(path.join(dir, motifCrypto.KEYRING_FILE))) throw codedError('SECURE_STORAGE_UNAVAILABLE');
      // GA9: E2E 키 캐시와 원장 · 상태 · 패킷 파일 전부를 본다(하나라도 암호문이면 평문으로 덮어쓰지 않는다)
      if (fs.existsSync(path.join(dir, motifCrypto.E2E_KEY_FILE))) throw codedError('SECURE_STORAGE_UNAVAILABLE');
      for (const fileKind of Object.keys(ENC_FILE_NAMES)) {
        const raw = await readRawFile(path.join(dir, ENC_FILE_NAMES[fileKind]));
        if (raw !== null && motifCrypto.looksLikeEnvelope(raw)) throw codedError('SECURE_STORAGE_UNAVAILABLE');
      }
    }
    plainCompartmentsChecked.add(memoKey);
  }

  // P2: 암호화 꺼짐 환경의 공용 칸 진입점 파기 재개(칸 잠금 안에서 다시 확인한 뒤에만 마무리)
  async function resumeWipeInProgress(who, compartmentId) {
    const dir = cDirOf(who.subjectHash, compartmentId);
    if (!fs.existsSync(dir)) return false;
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (!meta?.wipe_in_progress) return false;
    let resumed = false;
    await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      const fresh = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (!fresh?.wipe_in_progress) return;
      const core = await loadMotifCore();
      const r = await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, resume: fresh.wipe_in_progress });
      resumed = r.ok === true;
    }, { rootBoundary: storeDir });
    // GB7: 회사 칸 정리는 보호기 정책(엄격 · 보호기 부재 시 암호화 회사 칸)을 지키는 resumePendingCompanyCascade로만 한다
    if (resumed && compartmentId === 'personal') await resumePendingCompanyCascade(who);
    return resumed;
  }

  async function resumeWipeInProgressAndCascade(who, compartmentId) {
    const resumed = await resumeWipeInProgress(who, compartmentId);
    // GB5: 파기는 끝났는데 회사 사본 정리가 남은 개인 칸이면 마저 지운다
    if (!resumed && compartmentId === 'personal') await resumePendingCompanyCascade(who);
    return resumed;
  }

  async function ensureCryptoForLogin(who) {
    if (!who) return;
    for (const comp of VALID_COMPARTMENTS) await ensureCompartmentCrypto(who, comp);
  }

  // GB4/CB9: active-session.json 쓰기 실패를 조용히 삼키지 않고 지수 백오프 3회 재시도 + dirty 재예약!
  async function writeActiveSessionWithRetry(who) {
    const payload = {
      active_subject_hash: who ? who.subjectHash : null,
      session_generation: who ? (who.generation ?? 0) : 0,
      updated_at: now(),
    };
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await withFileLock(globalLockPath, async () => {
          await atomicWriteFile(activeSessionPath, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
        }, { rootBoundary: storeDir });
        sessionSyncDirty = false;
        return true;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await delay(40 * (attempt + 1));
      }
    }
    sessionSyncDirty = true;
    if (!retrySessionTimer) {
      retrySessionTimer = guard.outside(() => setTimeout(() => {
        retrySessionTimer = null;
        if (sessionSyncDirty) writeActiveSession(login());
      }, 1500));
      if (typeof retrySessionTimer.unref === 'function') retrySessionTimer.unref();
    }
    if (lastErr) return false;
    return false;
  }

  function writeActiveSession(who) {
    sessionSyncChain = sessionSyncChain.then(() => writeActiveSessionWithRetry(who));
    return sessionSyncChain;
  }

  function clearWipeTimers() {
    for (const t of wipeTimers.values()) clearTimeout(t);
    wipeTimers.clear();
  }

  function accountChanged() {
    // CB1/GB7: 이미 예약된 타 계정(heldWho)의 통째 삭제 타이머는 지우지 않고 자기 subjectHash만 안전 파기하도록 유지!
    activeCompartment = 'personal';
    const who = login();
    writeActiveSession(who);
    void ensureCryptoForLogin(who).catch(() => {}).then(() => kickPendingRemoteWipes(who));
  }

  // B4: 생성 직후 현재 로그인 상태를 active-session.json에 동기화하고, 이전 세션의 만료 유예 삭제도 자동 정리(GB7)
  writeActiveSession(login());
  async function scanExpiredWipesOnBoot() {
    try {
      const entries = await fsp.readdir(storeDir, { withFileTypes: true }).catch(() => []);
      const core = await loadMotifCore();
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
        const subjectHash = ent.name;
        const curLogin = login();
        let stubWho = curLogin && curLogin.subjectHash === subjectHash ? curLogin : null;
        if (!stubWho) {
          // GB4: 로그아웃된 계정은 meta.json만 가볍게 보고, 기동 때 처리할 파기 · 연쇄 작업이 없으면 원장을 읽지 않고 건너뛴다
          const nowMs = Date.parse(now()) || Date.now();
          let hasBootWork = false;
          for (const comp of ['personal', 'company']) {
            const m = await readJsonSafe(path.join(cDirOf(subjectHash, comp), 'meta.json'), null).catch(() => null);
            if (!m || typeof m !== 'object') continue;
            const finalizeAt = m.pending_wipe ? Date.parse(m.pending_wipe.finalize_at) : NaN;
            if (m.wipe_in_progress || m.pending_company_wipe_cascade || (m.pending_wipe && Number.isFinite(finalizeAt) && finalizeAt <= nowMs)) {
              hasBootWork = true;
              break;
            }
          }
          if (!hasBootWork) continue;
          // GB7: 로그아웃 상태여도 파기 머리글에는 진짜 subject_id를 쓴다(subjectHash를 대신 넣으면 foldLedger가 머리글을 건너뛴다)
          const realId = await resolveSubjectIdFor(subjectHash).catch(() => null);
          if (!realId) continue;
          stubWho = { id: realId, subjectHash, initialAgeStatus: 'unknown', generation: -1 };
        }
        try { await maybeAutoFinalizeAllCompartments(core, stubWho); } catch { /* 다음 진입에서 다시 */ }
        // GB5: 개인 파기 뒤 회사 사본 정리가 남은 칸을 마저 지운다(보호기 부재 · 차단이면 표식 보존)
        // GB2: 회사 칸 오류가 나도 아래 개인 칸 원격 파기 전송을 건너뛰지 않는다
        try { await resumePendingCompanyCascade(stubWho); } catch { /* 표식이 남아 다음 진입에서 다시 */ }
      }
    } catch { /* ignore best-effort boot sweep */ }
    try { await ensureCryptoForLogin(login()); } catch { /* 회사 칸 복호화 · IO 오류여도 원격 파기는 보낸다 */ }
    try { kickPendingRemoteWipes(login()); } catch { /* ignore */ }
  }
  // 시험 · 종료 처리가 실제 sleep 없이 기동 정리가 끝났음을 기다릴 수 있게 완료 약속을 둔다(dispose로 취소되면 곧바로 풀린다)
  let bootSweepStarted = false;
  let resolveBootSweep = () => {};
  const bootSweepDone = new Promise(resolve => { resolveBootSweep = resolve; });
  const bootSweepTimer = guard.outside(() => setTimeout(() => {
    bootSweepStarted = true;
    guard.tick({ product: 'motif' }, scanExpiredWipesOnBoot).catch(() => {}).finally(() => resolveBootSweep());
  }, 20));
  if (typeof bootSweepTimer.unref === 'function') bootSweepTimer.unref();

  async function flushSession() {
    await sessionSyncChain;
  }

  async function ensureActiveSessionSynced(who) {
    await writeActiveSession(who);
  }

  async function readMeta(subjectHash, compartmentId, initialAgeStatus = 'unknown') {
    const metaPath = path.join(cDirOf(subjectHash, compartmentId), 'meta.json');
    let existing = null;
    let readFailed = false;
    try {
      existing = await readJsonSafe(metaPath, null, { strict: true });
    } catch (err) {
      // Pick wiring r2 GA2: 심볼릭 링크 거절은 기본 메타로 덮지 않고 그대로 전파해 조회·쓰기를 중단한다
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      readFailed = true;
    }
    if (existing && typeof existing === 'object') return existing;
    const fallback = {
      wipe_epoch: 0,
      memory_version: 0,
      pending_wipe: null,
      age_status: initialAgeStatus,
      storage_frozen_under_14: false,
      access_quarantined: false,
      pending_under_14_confirm: false,
      sensitive_derived_consent: false,
      destination_sensitive_consents: {},
      trial_tier: 'T1',
      tombstones: [],
      last_delivery_by_host: {},
    };
    if (readFailed) fallback[META_READ_FAILED] = true;
    return fallback;
  }

  // B2 · GB4: meta.json에 이미 적힌 보호 · 진행 표식은 원장 접기 결과로 조용히 덮어쓰지 않는다.
  // 단조 보호 표식(연령 동결 · 격리 · 미성년 재잠금 · 연령 확인 대기)과 파기 유예 · 파기 진행 · 회사 연쇄 표식은 기본으로 보존하고,
  // 파기 취소 · 연령 확인 · 본인인증처럼 그 표식을 내려야 하는 동작만 명시 옵션으로 지운다.
  // 그래서 회사 칸 사본 정리 도중 meta.json 저장 직후 꺼져도 pending_wipe가 사라지지 않는다.
  async function persistDerivedState(core, who, compartmentId, events, existingMeta, {
    allowClearPendingWipe = false,
    allowClearUnder14Confirm = false,
    allowClearMinorRelock = false,
    allowClearWipeInProgress = false,
    onLedgerCommitted = null,
    // Pick r3 축 3: 원장 rename 직전 동기 검사(meta · state · packets 파생 쓰기에는 걸지 않는다)
    beforeLedgerRename = null,
  } = {}) {
    const dir = cDirOf(who.subjectHash, compartmentId);
    await ensureDirSafe(dir, storeDir);
    const ts = now();
    const state = core.foldLedger(events, {
      subjectId: who.id,
      compartmentId,
      initialAgeStatus: existingMeta?.age_status || who.initialAgeStatus,
      trialTier: existingMeta?.trial_tier || 'T1',
      now: ts,
    });
    // A5 · GA10: 원장 접기 결과에 빠진 단조 보호 표식을 컴파일 전에 합친다(state.json · packets.json에도 보호 상태가 그대로 남는다)
    if (!state.pending_wipe && !allowClearPendingWipe && existingMeta?.pending_wipe) state.pending_wipe = existingMeta.pending_wipe;
    if (existingMeta?.storage_frozen_under_14) state.storage_frozen_under_14 = true;
    if (existingMeta?.access_quarantined) state.access_quarantined = true;
    if (!allowClearUnder14Confirm && existingMeta?.pending_under_14_confirm) state.pending_under_14_confirm = true;
    if (!allowClearMinorRelock && (existingMeta?.minor_relocked || existingMeta?.age_status === 'minor_14_18')) state.minor_relocked = true;
    const compiled = core.compileMicroPackets(state, {
      now: ts,
      trialTier: state.trial_tier,
      allowSensitiveRaw30m: false,
    });

    const nextMeta = {
      ...existingMeta,
      // GB7: 로그아웃 상태 기동 파기가 머리글에 진짜 subject_id를 쓰도록 meta에도 남긴다(해시를 대신 쓰지 않는다)
      ...(realSubjectId(who) ? { subject_id: who.id } : {}),
      wipe_epoch: state.wipe_epoch,
      memory_version: state.memory_version,
      pending_wipe: state.pending_wipe || (allowClearPendingWipe ? null : (existingMeta?.pending_wipe || null)),
      age_status: state.age_status,
      storage_frozen_under_14: !!(state.storage_frozen_under_14 || existingMeta?.storage_frozen_under_14),
      access_quarantined: !!(state.access_quarantined || existingMeta?.access_quarantined),
      pending_under_14_confirm: !!(state.pending_under_14_confirm || (!allowClearUnder14Confirm && existingMeta?.pending_under_14_confirm)),
      ...((state.minor_relocked || existingMeta?.minor_relocked !== undefined)
        ? { minor_relocked: !!(state.minor_relocked || (!allowClearMinorRelock && existingMeta?.minor_relocked)) }
        : {}),
      sensitive_derived_consent: state.sensitive_derived_consent,
      destination_sensitive_consents: state.destination_sensitive_consents,
      trial_tier: state.trial_tier,
      tombstones: state.tombstones,
      last_delivery_by_host: existingMeta?.last_delivery_by_host || {},
      // GB3: 암호화가 켜진 쓰기는 세 파일을 모두 암호문으로 쓰므로 승격이 끝난 칸으로 표시한다
      ...(encryptionOn ? { encryption_upgraded: true } : {}),
    };

    // GB5 · CB6: 한 번이라도 파기된 칸에 새로 쓰는 비파기 사건은 모두 지금 파기 에포크를 표기한다
    const epochNow = Number(state.wipe_epoch) || 0;
    const stamped = epochNow > 0 ? stampWipeEpoch(events, epochNow) : events;
    if (allowClearWipeInProgress) delete nextMeta.wipe_in_progress;
    const ring = encryptionOn ? await keyringFor(who.subjectHash, compartmentId) : null;
    await writeEvents(who.subjectHash, compartmentId, stamped, ring, { beforeRename: beforeLedgerRename });
    // GA1: 원장 교체가 확정된 시점을 호출자에게 알린다(이후 meta · state · packets 실패는 원장 확정을 되돌리지 않는다)
    if (typeof onLedgerCommitted === 'function') onLedgerCommitted();
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    await writeDoc(who.subjectHash, compartmentId, 'state', state, ring);
    await writeDoc(who.subjectHash, compartmentId, 'packets', compiled, ring);

    return { state, compiled, meta: nextMeta };
  }

  // GB13/GB14: strict 읽기로 I/O 오류 덮어쓰기 차단 + 활성(미폐기) 토큰은 200개 상한 정리에서 영구 보호!
  function pruneTokensSafely(tokens) {
    const active = [];
    const revoked = [];
    for (const t of tokens || []) {
      if (!t) continue;
      if (t.revoked_at) revoked.push(t);
      else active.push(t);
    }
    return [...revoked.slice(-200), ...active];
  }

  // GA11: 폐기와 함께 래핑된 DEK(wrapped_dek)도 즉시 지운다(폐기 토큰으로는 다시 열 수 없다)
  // P1-3 공통 불변식: 살아 있던 위임 토큰(wrapped_dek)을 폐기해 그 칸의 위임 토큰이 0개가 되면(파기 · 회전 자체가 아닐 때)
  // 칸 meta.json에 rekey_due를 남기고 칸 잠금 안에서 DEK 회전을 마친다. 회전 실패는 삼키지 않으며 rekey_due가 남아 다음 진입 때 다시 돈다.
  // heldLock('subjectHash:compartmentId')은 호출자가 이미 그 칸 잠금을 쥐고 있을 때 넘긴다(잠금 재진입 금지).
  // GB2 크래시 안전 순서: ① 마지막 위임 토큰이 풀릴 칸을 미리 계산해 rekey_due 표식을 먼저 디스크에 남기고(complete: false)
  // ② tokens.json에 폐기를 기록한 뒤 ③ DEK 회전을 마치고 표식을 지운다. ①과 ② 사이에 꺼져도 다음 진입 때 회전이 다시 돈다.
  function orphanedPairsAfter(tokens, filterFn) {
    const touched = new Map();
    for (const t of tokens || []) {
      if (!t || t.revoked_at || !filterFn(t)) continue;
      if (t.wrapped_dek && typeof t.subject_hash === 'string' && VALID_COMPARTMENTS.has(t.compartment_id)) {
        touched.set(`${t.subject_hash}:${t.compartment_id}`, { subjectHash: t.subject_hash, compartmentId: t.compartment_id });
      }
    }
    const out = [];
    for (const pair of touched.values()) {
      const alive = (tokens || []).some(t => t && !t.revoked_at && t.wrapped_dek && !filterFn(t) && t.subject_hash === pair.subjectHash && t.compartment_id === pair.compartmentId);
      if (!alive) out.push(pair);
    }
    return out;
  }

  // GA19: 잠금 순서 불변식 cLockOf(사전순, heldLock은 재획득 생략) → globalLockPath를 지키며
  // 대상 칸 잠금을 모두 쥔 채 rekey_due 표식 → tokens.json 저장 → (전역 잠금을 푼 뒤) 회전 완료를 한 흐름으로 직렬화한다.
  // 두 호스트가 동시에 마지막 위임을 풀어도 표식과 회전이 누락되지 않는다.
  function touchedPairsOf(tokens, filterFn) {
    const touched = new Map();
    for (const t of tokens || []) {
      if (!t || t.revoked_at || !filterFn(t)) continue;
      if (t.wrapped_dek && typeof t.subject_hash === 'string' && VALID_COMPARTMENTS.has(t.compartment_id)) {
        touched.set(`${t.subject_hash}:${t.compartment_id}`, { subjectHash: t.subject_hash, compartmentId: t.compartment_id });
      }
    }
    return touched;
  }

  // B3: syncCompanyFromPersonalLocked와 같은 순서(subjectHash마다 personal 먼저, company 나중)로 잡아 AB-BA 교착을 없앤다
  function compartmentLockOrder(a, b, pairs) {
    const pa = pairs.get(a);
    const pb = pairs.get(b);
    if (pa.subjectHash !== pb.subjectHash) return pa.subjectHash < pb.subjectHash ? -1 : 1;
    const rank = c => (c === 'personal' ? 0 : 1);
    return rank(pa.compartmentId) - rank(pb.compartmentId);
  }

  async function withCompartmentLocks(keys, pairs, fn) {
    const ordered = [...keys].sort((a, b) => compartmentLockOrder(a, b, pairs));
    const step = async (i) => {
      if (i >= ordered.length) return fn();
      const pair = pairs.get(ordered[i]);
      return withFileLock(cLockOf(pair.subjectHash, pair.compartmentId), () => step(i + 1), { rootBoundary: storeDir });
    };
    return step(0);
  }

  // GC2: precondition(doc)은 전역 잠금 안에서 방금 읽은 tokens.json으로 판정한다. false면 아무것도 바꾸지 않고 { aborted: true }를 돌려준다
  async function revokeTokens(filterFn, { reason = null, heldLock = null, completeRekey = true, precondition = null } = {}) {
    const rekeyOn = encryptionOn && !NO_REKEY_REASONS.has(reason);
    const lockPairs = new Map();
    const lockKeys = () => new Set([...lockPairs.keys()].filter(k => k !== heldLock && fs.existsSync(cDirOf(lockPairs.get(k).subjectHash, lockPairs.get(k).compartmentId))));
    if (rekeyOn) {
      const preview = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
      for (const [k, pair] of touchedPairsOf(preview?.tokens, filterFn)) lockPairs.set(k, pair);
    }
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const held = rekeyOn ? lockKeys() : new Set();
      const outcome = await withCompartmentLocks(held, lockPairs, async () => {
        const orphaned = [];
        const done = await withFileLock(globalLockPath, async () => {
          const doc = (await readJsonSafe(tokensPath, { tokens: [] }, { strict: true })) || { tokens: [] };
          if (typeof precondition === 'function' && !precondition(doc)) return 'ABORT';
          if (rekeyOn) {
            const fresh = touchedPairsOf(doc.tokens, filterFn);
            let grew = false;
            for (const [k, pair] of fresh) {
              if (!lockPairs.has(k)) { lockPairs.set(k, pair); grew = true; }
            }
            // 잠그지 않은 새 칸이 생겼으면 아무것도 쓰지 않고 그 칸까지 잠가 다시 돈다
            if (grew && [...lockKeys()].some(k => !held.has(k))) return false;
            // ① 마지막 위임 토큰이 풀릴 칸에 rekey_due를 tokens.json보다 먼저 영속화(칸 잠금은 이미 쥐고 있다)
            for (const pair of orphanedPairsAfter(doc.tokens, filterFn)) {
              // GB6: tokens.json 저장 전에 꺼지면 토큰이 살아 남으므로 '이 칸 위임 토큰 전부 폐기' 표식을 함께 남긴다
              await markRekeyDue(pair.subjectHash, pair.compartmentId, { heldLock: 'ALL', complete: false, revokeAll: true });
              orphaned.push(pair);
            }
          }
          const ts = now();
          let changed = false;
          for (const t of doc.tokens) {
            if (!t) continue;
            if (t.revoked_at) {
              if (t.wrapped_dek) { delete t.wrapped_dek; changed = true; }
              continue;
            }
            if (filterFn(t)) {
              t.revoked_at = ts;
              if (reason) t.revoke_reason = reason;
              delete t.wrapped_dek;
              changed = true;
            }
          }
          // ② tokens.json 원자 저장
          if (changed) {
            doc.tokens = pruneTokensSafely(doc.tokens);
            await atomicWriteFile(tokensPath, JSON.stringify(doc, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
          }
          return true;
        }, { rootBoundary: storeDir });
        if (!done) return null;
        if (done === 'ABORT') return { orphaned: [], aborted: true };
        // GB6: tokens.json에 폐기가 확정됐으니 '전부 폐기' 표식은 내린다(rekey_due는 회전이 끝날 때까지 남긴다).
        // 회전이 실패한 뒤 새로 연결한 토큰을 재시작 때 잘못 폐기하지 않게 한다
        for (const pair of orphaned) {
          if (!fs.existsSync(cDirOf(pair.subjectHash, pair.compartmentId))) continue;
          await setRekeyDueLocked(pair.subjectHash, pair.compartmentId, true, { clearRevokeAll: true });
        }
        // ③ 전역 잠금을 푼 뒤, 칸 잠금을 쥔 채로 회전을 마친다
        if (completeRekey) {
          for (const pair of orphaned) {
            if (!fs.existsSync(cDirOf(pair.subjectHash, pair.compartmentId))) continue;
            await completePendingRekeyLocked(pair.subjectHash, pair.compartmentId);
          }
        }
        return { orphaned };
      });
      if (outcome) return outcome;
    }
    throw codedError('LOCK_TIMEOUT');
  }

  async function countDelegatedTokens(subjectHash, compartmentId) {
    const doc = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
    return (doc?.tokens || []).filter(t => t && !t.revoked_at && t.wrapped_dek && t.subject_hash === subjectHash && t.compartment_id === compartmentId).length;
  }

  // rekey_due는 meta.json에 남긴다. meta.json이 아직 없는 칸(토큰만 발급된 빈 칸)은 기본 meta(연령 미확인)를 굳히지 않도록 작은 표식 파일을 쓴다.
  async function readRekeyDueLocked(subjectHash, compartmentId) {
    const dir = cDirOf(subjectHash, compartmentId);
    const meta = await readJsonSafe(path.join(dir, 'meta.json'), null);
    if (meta && typeof meta === 'object' && meta.rekey_due === true) return true;
    const side = await readJsonSafe(path.join(dir, REKEY_SIDECAR), null);
    return side?.rekey_due === true;
  }

  async function setRekeyDueLocked(subjectHash, compartmentId, value, { revokeAll = false, clearRevokeAll = false } = {}) {
    const dir = cDirOf(subjectHash, compartmentId);
    const metaPath = path.join(dir, 'meta.json');
    const meta = await readJsonSafe(metaPath, null);
    if (meta && typeof meta === 'object') {
      const next = { ...meta, rekey_due: value };
      if (value && revokeAll) next.pending_token_revoke_all = true;
      if (!value || clearRevokeAll) delete next.pending_token_revoke_all;
      if (meta.rekey_due !== value || !!meta.pending_token_revoke_all !== !!next.pending_token_revoke_all) {
        await atomicWriteFile(metaPath, JSON.stringify(next, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
      }
      if (!value) await unlinkIfExists(path.join(dir, REKEY_SIDECAR));
      return;
    }
    if (value) {
      const side = await readJsonSafe(path.join(dir, REKEY_SIDECAR), null);
      const keepRevokeAll = revokeAll || (!clearRevokeAll && side?.pending_token_revoke_all === true);
      await atomicWriteFile(path.join(dir, REKEY_SIDECAR), JSON.stringify({ rekey_due: true, ...(keepRevokeAll ? { pending_token_revoke_all: true } : {}) }) + '\n', { mode: 0o600, rootBoundary: storeDir });
    } else {
      await unlinkIfExists(path.join(dir, REKEY_SIDECAR));
    }
  }

  async function readPendingRevokeAllLocked(subjectHash, compartmentId) {
    const dir = cDirOf(subjectHash, compartmentId);
    const meta = await readJsonSafe(path.join(dir, 'meta.json'), null);
    if (meta && typeof meta === 'object' && meta.pending_token_revoke_all === true) return true;
    const side = await readJsonSafe(path.join(dir, REKEY_SIDECAR), null);
    return side?.pending_token_revoke_all === true;
  }

  // 칸 잠금 안에서 rekey_due 표식을 영속화한 뒤(크래시 안전) 곧바로 회전을 마친다
  async function markRekeyDue(subjectHash, compartmentId, { heldLock = null, complete = true, revokeAll = false } = {}) {
    if (!encryptionOn || !fs.existsSync(cDirOf(subjectHash, compartmentId))) return;
    const run = async () => {
      await setRekeyDueLocked(subjectHash, compartmentId, true, { revokeAll });
      cryptoReady.delete(`${subjectHash}:${compartmentId}`);
      if (complete) await completePendingRekeyLocked(subjectHash, compartmentId);
    };
    // GA19: 'ALL'은 호출자가 이미 대상 칸 잠금을 모두 쥐고 있다는 뜻이다
    if (heldLock === 'ALL' || heldLock === `${subjectHash}:${compartmentId}`) return run();
    return withFileLock(cLockOf(subjectHash, compartmentId), run, { rootBoundary: storeDir });
  }

  // P1-3: 반드시 칸 잠금(cLockOf) 안에서 부른다. 살아 있는 위임 토큰이 여전히 0개면 새 DEK로 재암호화 · 커밋한 뒤에만 rekey_due를 내린다.
  // 중간에 실패하면 오류를 그대로 던지고 rekey_due: true가 남아 다음 ensureCompartmentCrypto · runAuthorized 진입 때 다시 돈다.
  async function completePendingRekeyLocked(subjectHash, compartmentId) {
    if (!fs.existsSync(cDirOf(subjectHash, compartmentId))) return { ok: true, rotated: false };
    if (!(await readRekeyDueLocked(subjectHash, compartmentId))) return { ok: true, rotated: false };
    const meta = await readJsonSafe(path.join(cDirOf(subjectHash, compartmentId), 'meta.json'), null);
    if (meta?.wipe_in_progress) return { ok: true, rotated: false, deferred: true }; // 파기 재개가 새 키로 갈아 끼운다
    let rotated = false;
    // GB6: 마지막 위임 토큰 폐기가 tokens.json에 닿기 전에 꺼졌으면, 살아 남은 그 칸 위임 토큰부터 마저 폐기한 뒤 회전한다
    // (살아 있는 토큰을 이유로 rekey_due를 지워 회전이 영영 빠지지 않게 한다)
    if (encryptionOn && (await readPendingRevokeAllLocked(subjectHash, compartmentId))
      && (await countDelegatedTokens(subjectHash, compartmentId)) > 0) {
      await revokeTokens(
        t => t.subject_hash === subjectHash && t.compartment_id === compartmentId && !!t.wrapped_dek,
        { reason: 'KEY_ROTATED', heldLock: `${subjectHash}:${compartmentId}`, completeRekey: false },
      );
    }
    if (encryptionOn && (await countDelegatedTokens(subjectHash, compartmentId)) === 0) {
      await rotateCompartmentKeyLocked(subjectHash, compartmentId);
      rotated = true;
    }
    await setRekeyDueLocked(subjectHash, compartmentId, false);
    return { ok: true, rotated };
  }

  // GB12/CB6: 새 토큰을 추가할 때 기존 토큰을 먼저 폐기하지 않는다(바인더 쓰기 성공 뒤에만 이전 토큰 폐기!).
  async function stageHostToken(who, compartmentId, hostId, wipeEpoch, keyEntry = null) {
    const rawToken = `smtf_${randomBytes(24).toString('hex')}`;
    const tokenId = `tok-${randomUUID().slice(0, 12)}`;
    const tokenHash = sha256Hex(rawToken);
    const ts = now();
    // CA8 · GA11: 이 토큰으로만 풀 수 있게 칸 DEK를 HKDF(rawToken)로 래핑한다(원시 DEK · 원문 토큰은 저장하지 않는다)
    const wrapped = keyEntry
      ? motifCrypto.wrapDekForToken({ rawToken, tokenId, subjectHash: who.subjectHash, compartmentId, keyEntry })
      : null;

    await withFileLock(globalLockPath, async () => {
      const doc = (await readJsonSafe(tokensPath, { tokens: [] }, { strict: true })) || { tokens: [] };
      doc.tokens.push({
        token_id: tokenId,
        token_sha256: tokenHash,
        subject_id: who.id,
        subject_hash: who.subjectHash,
        compartment_id: compartmentId,
        host_id: hostId,
        wipe_epoch: Number(wipeEpoch) || 0,
        created_at: ts,
        revoked_at: null,
        ...(wrapped ? { wrapped_dek: wrapped } : {}),
      });
      doc.tokens = pruneTokensSafely(doc.tokens);
      await atomicWriteFile(tokensPath, JSON.stringify(doc, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    }, { rootBoundary: storeDir });

    return { rawToken, tokenId };
  }

  // CB1/GB8: requirePending=true일 때는 pending_wipe가 실제 존재할 때만 물리 파기!
  // 2단계: fromRemote({ wipeId, targetEpoch })는 다른 기기의 확정 파기를 이 기기에 적용할 때다(원격으로 다시 보내지 않는다).
  // GB1 · CB5 순서: ① meta.wipe_in_progress 표식 → ② 원격 파기 예약(sync.json) 영속화 → ③ 새 키를 current로 둔 키링 원자 저장 →
  // ④ 새 키로 무덤 원장 원자 교체 · state/packets 삭제 → ⑤ 옛 키 파기(commit) → ⑥ 최종 meta. 어디서 멈춰도 표식으로 마저 끝낸다.
  // GB1 · GB2: 개인 칸 로컬 전용 파기를 회사 sync.json에 반영한다(회사 사본 재동기화 표식 + 연쇄 파기 ID + 개인 파기 에포크)
  function markCompanyResyncDoc(cdoc, wipeId, targetEpoch) {
    if (syncEverUsed(cdoc)) {
      cdoc.pending_company_resync = true;
      const prev = Array.isArray(cdoc.personal_cascade_wipe_ids) ? cdoc.personal_cascade_wipe_ids : [];
      if (wipeId && !prev.includes(wipeId)) cdoc.personal_cascade_wipe_ids = [...prev, wipeId];
      cdoc.personal_wipe_epoch = Math.max(Number(cdoc.personal_wipe_epoch || 0), Number(targetEpoch) || 0);
      if (cdoc.enabled === true && cdoc.status !== 'error') cdoc.status = 'dirty';
    }
    return cdoc;
  }

  async function finalizeWipeLocked(core, who, compartmentId, { requirePending = true, forceBumpEpoch = false, storageFrozenUnder14 = null, fromRemote = null, resume = null } = {}) {
    const sh = who.subjectHash;
    const dir = cDirOf(sh, compartmentId);
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    if (requirePending && !meta.pending_wipe && !resume) {
      return { ok: false, code: 'NO_PENDING_WIPE' };
    }
    // B2: 파기에 들어가는 즉시 이 칸의 '암호화 준비됨' 기억을 지운다(다음 진입 때 새 키 상태를 다시 확인)
    cryptoReady.delete(`${sh}:${compartmentId}`);
    plainCompartmentsChecked.delete(`${sh}:${compartmentId}`);
    const baseEpoch = Number(meta.wipe_epoch || 0);
    const remoteSrc = fromRemote || (resume?.from_remote && typeof resume.from_remote === 'object' ? resume.from_remote : null);
    let targetEpoch;
    if (resume && Number.isSafeInteger(Number(resume.target_wipe_epoch)) && Number(resume.target_wipe_epoch) > 0) {
      targetEpoch = Number(resume.target_wipe_epoch);
    } else if (fromRemote) {
      targetEpoch = Math.max(Number(fromRemote.targetEpoch) || 0, finalizedEpochOf(await readEvents(sh, compartmentId).catch(() => [])));
    } else if (forceBumpEpoch) {
      targetEpoch = baseEpoch + 1;
    } else {
      targetEpoch = Math.max(baseEpoch, Number(meta.pending_wipe?.target_wipe_epoch || baseEpoch));
    }
    const frozen = resume
      ? !!resume.storage_frozen_under_14
      : (storageFrozenUnder14 !== null ? !!storageFrozenUnder14 : !!meta.storage_frozen_under_14);
    const wipeId = remoteSrc ? null : (typeof resume?.wipe_id === 'string' ? resume.wipe_id : randomUUID());
    const wipedAt = now();
    const wipedEvents = core.purgeForWipe({
      subjectId: who.id,
      compartmentId,
      wipeEpoch: targetEpoch,
      wipedAt,
      storageFrozenUnder14: frozen,
    });

    // ① 진행 표식(평문 meta.json, 기억 본문 없음)
    await ensureDirSafe(dir, storeDir);
    const marker = {
      target_wipe_epoch: targetEpoch,
      storage_frozen_under_14: frozen,
      wipe_id: wipeId,
      from_remote: remoteSrc ? { wipeId: remoteSrc.wipeId ?? null, targetEpoch } : null,
      started_at: resume?.started_at || wipedAt,
    };
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, wipe_in_progress: marker }, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });

    // ② 원격 파기 예약을 파일 교체보다 먼저 영속화한다(GB3: 회사 칸만 동기화한 적이 있어도 개인 칸 파기는 연쇄 예약)
    let needCompanyResync = false;
    await updateSyncLocked(sh, compartmentId, doc => {
      // D3: 원격 파기를 적용할 때는 이 기기가 예약한 모드 전환(켜기 · 끄기)을 지우지 않고 다음 회차에 확정 전송한다
      if (!remoteSrc) doc.pending_mode_change = doc.pending_mode_change === 'disable_e2e' ? doc.pending_mode_change : null;
      doc.pending_cascade_ids = [];
      doc.remote_tokens = [];
      if (remoteSrc) {
        doc.last_wipe_id = remoteSrc.wipeId ?? null;
        doc.pending_remote_wipe = null;
      } else if (doc.pending_remote_wipe?.wipeId === wipeId || doc.last_wipe_id === wipeId) {
        // 재개: 이미 예약했거나 이미 서버에 보낸 같은 파기다
      } else if (syncEverUsed(doc)) {
        // GB1: 개인 칸이 한 번도 동기화된 적 없으면 회사 칸 이력만으로 개인 칸 원격 파기를 예약하지 않는다
        // (다른 PC의 개인 정본을 지우지 않는다. 회사 사본은 로컬 정리 뒤 회사 칸 동기화로 맞춘다)
        doc.pending_remote_wipe = { wipeId, targetWipeEpoch: targetEpoch, cascadeCompanyFromPersonal: compartmentId === 'personal' };
        doc.last_wipe_id = wipeId;
      } else if (compartmentId === 'personal') {
        // GB1: 개인 서버 /wipe는 예약하지 않고 last_wipe_id도 건드리지 않되(GC2 초기 정렬 유지),
        // 이후 새로 만드는 회사 사본이 이번 파기 뒤에 생겼음을 구분하도록 local_last_wipe_id만 기록한다
        doc.local_last_wipe_id = wipeId;
        needCompanyResync = true;
      }
      return doc;
    });
    // GB1: 개인 서버 /wipe는 보내지 않지만 회사 칸이 동기화 중이면 회사 사본 정리 뒤 회사 칸 동기화가 필요하다는 표식과
    // 연쇄 파기 ID를 남겨 서버의 회사 사본이 병합에서 되살아나지 않게 한다(personal → company 잠금 순서를 지킨다)
    // GB2: 회사 sync.json이 깨졌거나 IO 오류여도 개인 칸 원장 파기와 옛 키 폐기(③ ~ ⑤)는 멈추지 않는다.
    // 실패하면 개인 meta.json에 연쇄 파기 ID · 에포크를 남겨 회사 칸 정리(syncCompanyFromPersonalLocked) 때 다시 반영한다
    let companySyncPendingRetry = false;
    if (needCompanyResync && fs.existsSync(cDirOf(sh, 'company'))) {
      try {
        await withFileLock(cLockOf(sh, 'company'), () => updateSyncLocked(sh, 'company', cdoc => markCompanyResyncDoc(cdoc, wipeId, targetEpoch)), { rootBoundary: storeDir });
      } catch {
        companySyncPendingRetry = true;
      }
    }

    // ③ ~ ⑤ 새 키로 먼저 원자 교체한 뒤 마지막에 옛 키를 파기한다(크립토 슈레딩)
    const ring = encryptionOn ? await motifCrypto.beginWipeRotation(dir, protector, storeDir) : null;
    await writeEvents(sh, compartmentId, wipedEvents, ring);
    await unlinkIfExists(path.join(dir, 'state.json'));
    await unlinkIfExists(path.join(dir, 'packets.json'));
    await unlinkIfExists(path.join(dir, 'rate-limits.json'));
    if (encryptionOn) {
      await motifCrypto.commitKeyRotation(dir, protector, storeDir);
      await unlinkIfExists(path.join(dir, REKEY_SIDECAR)); // 파기가 새 키로 갈아 끼웠으니 밀린 회전도 끝난 셈이다
    } else {
      // GB3: 보호기가 일시적으로 없을 때 만료된 파기라도 옛 키 파일은 반드시 지운다(보호기가 돌아와도 옛 암호문을 다시 열 수 없게)
      await unlinkIfExists(path.join(dir, motifCrypto.KEYRING_FILE));
      await unlinkIfExists(path.join(dir, motifCrypto.E2E_KEY_FILE));
    }
    // GB4: 로컬 MCP 토큰 폐기(wrapped_dek 정리)를 wipe_in_progress 표식을 지우기 전에 끝낸다(중간 종료 시 재개 때 다시 폐기)
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId, { reason: 'WIPED' });
    // GC7: 파기 중에 시작된 원격 열쇠 발급은 결과를 기록하지 않게 한다
    bumpRemoteRevokeSeq(sh, compartmentId);

    // GB5 · B4: 보호기 없이 평문 무덤 원장을 쓰고 dek.enc를 지웠으면 승격 완료 표식도 지워,
    // 보호기가 돌아왔을 때 평문을 다시 승격하다 DECRYPT_FAILED로 잠기지 않게 한다
    const { wipe_in_progress: _done, rekey_due: _rekeyDue, encryption_upgraded: _encUpgraded, ...metaRest } = meta;
    const nextMeta = {
      ...metaRest,
      ...(encryptionOn ? {} : (_rekeyDue !== undefined ? { rekey_due: _rekeyDue } : {})),
      ...(encryptionOn && _encUpgraded !== undefined ? { encryption_upgraded: _encUpgraded } : {}),
      wipe_epoch: targetEpoch,
      // Pick r3 축 1: 실제 파기 확정 순번은 여기서만 하나씩 오른다(재시작 뒤에도 meta에 남는다)
      local_wipe_seq: wipeFinalizedEpochOf(meta) + 1,
      memory_version: 0,
      pending_wipe: null,
      storage_frozen_under_14: frozen,
      access_quarantined: frozen ? true : !!meta.access_quarantined,
      pending_under_14_confirm: frozen ? false : !!meta.pending_under_14_confirm,
      tombstones: [],
      last_delivery_by_host: {},
      ...(realSubjectId(who) ? { subject_id: who.id } : {}),
      // GB5 · B2: 회사 칸 사본 정리가 실제로 끝날 때까지 남겨 두는 크래시 복구 표식
      ...(compartmentId === 'personal' ? { pending_company_wipe_cascade: true } : {}),
      ...(companySyncPendingRetry ? { pending_company_cascade_wipe_id: wipeId, pending_company_cascade_wipe_epoch: targetEpoch } : {}),
    };
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    return { ok: true, meta: nextMeta, events: wipedEvents };
  }

  // CB2: 원격이 그사이 더 높은 에포크로 다시 활성화돼 있으면 로컬 파기 에포크를 올려 다시 보낸다(칸 잠금 안에서 호출)
  async function bumpLocalWipeEpochLocked(core, who, compartmentId, fromEpoch, toEpoch) {
    const sh = who.subjectHash;
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const events = await readEvents(sh, compartmentId);
    const next = events.map(ev => {
      if (!ev || typeof ev !== 'object') return ev;
      if (WIPE_HEADER_KINDS.has(ev.kind)) {
        if (Number(ev.wipe_epoch) !== fromEpoch) return ev;
        return { ...ev, id: ev.id === `wipe-header-${fromEpoch}` ? `wipe-header-${toEpoch}` : ev.id, wipe_epoch: toEpoch };
      }
      if (ev.wipe_epoch === undefined || ev.wipe_epoch === null || Number(ev.wipe_epoch) === fromEpoch) return { ...ev, wipe_epoch: toEpoch };
      return ev;
    });
    await persistDerivedState(core, who, compartmentId, wipeHeadersFirst(next), meta);
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId && Number(t.wipe_epoch) !== toEpoch, { reason: 'WIPE_EPOCH_REALIGNED', heldLock: `${sh}:${compartmentId}` });
  }

  // CB7: 동기화를 켜기 전에 이 기기에서만 파기했던 칸은 서버(다른 PC의 기억)를 지우지 않고 로컬 에포크를 서버에 맞춘다
  async function realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remoteLastWipeId) {
    const sh = who.subjectHash;
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const events = await readEvents(sh, compartmentId);
    const kept = events
      .filter(ev => !(ev && WIPE_HEADER_KINDS.has(ev.kind)))
      .map(ev => (ev && typeof ev === 'object' && (ev.wipe_epoch === undefined || ev.wipe_epoch === null || Number(ev.wipe_epoch) !== remoteEpoch)
        ? { ...ev, wipe_epoch: remoteEpoch }
        : ev));
    const next = remoteEpoch > 0
      ? [{ ...core.purgeForWipe({ subjectId: who.id, compartmentId, wipeEpoch: remoteEpoch, wipedAt: now(), storageFrozenUnder14: !!meta.storage_frozen_under_14 })[0] }, ...kept]
      : kept;
    await persistDerivedState(core, who, compartmentId, next, { ...meta, wipe_epoch: remoteEpoch });
    await updateSyncLocked(sh, compartmentId, d => { d.last_wipe_id = remoteLastWipeId ?? null; return d; });
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId && Number(t.wipe_epoch) !== remoteEpoch, { reason: 'WIPE_EPOCH_REALIGNED', heldLock: `${sh}:${compartmentId}` });
  }

  // GB3: 항상 personal -> company 고정 중첩 락 안에서 최신 personal 원장을 직접 읽어 동기화(삭제된 본문 부활 0건!)
  // GA1: 개인 원본 삭제로 회사 칸 미러 사본이 지워질 때, 그 사본을 근거로 회사 칸에 생긴 촉매 파생 사건 전이 폐포를
  //      payload 물리 제거 + event_deleted 톰스톤으로 함께 파기한다(이미 톰스톤이 있는 사건은 다시 남기지 않는다)
  function purgeCompanyCatalystCascade(core, who, cEvents, removedMirrorIds, cMeta) {
    const seeds = Array.isArray(removedMirrorIds) ? removedMirrorIds.filter(id => typeof id === 'string') : [];
    if (!seeds.length) return cEvents;
    const ids = core.collectCascadeCatalystEventIds(cEvents, seeds);
    if (!ids.length) return cEvents;
    const tombstoned = new Set(cEvents
      .filter(ev => ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string')
      .map(ev => ev.payload.target_event_id));
    const stripped = core.stripDeletedPayloads(cEvents, ids);
    const epoch = Math.max(Number(cMeta?.wipe_epoch) || 0, finalizedEpochOf(cEvents));
    for (const targetId of ids) {
      if (tombstoned.has(targetId)) continue;
      stripped.push(core.createEvent({
        id: `ev-${randomUUID().slice(0, 12)}`,
        ts: now(),
        kind: 'event_deleted',
        subject_id: who.id,
        compartment_id: 'company',
        wipe_epoch: epoch,
        payload: { target_event_id: targetId },
      }));
    }
    return stripped;
  }

  async function syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds = [], wipeAllPersonal = false, onlyIfPendingCascade = false } = {}) {
    return withFileLock(cLockOf(who.subjectHash, 'personal'), async () => {
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      // GB5: 복구 경로는 잠금 안에서 표식을 다시 본다. 다른 복구가 이미 끝냈으면 파기 뒤 새 사본을 지우지 않는다
      if (onlyIfPendingCascade && (pMeta.pending_company_wipe_cascade !== true || pMeta.wipe_in_progress)) return false;
      const pEvents = await readEvents(who.subjectHash, 'personal');
      const freshPersonal = core.foldLedger(pEvents, {
        subjectId: who.id,
        compartmentId: 'personal',
        initialAgeStatus: pMeta.age_status || who.initialAgeStatus,
        trialTier: pMeta.trial_tier || 'T1',
        now: now(),
      });
      if (pMeta.pending_wipe) freshPersonal.pending_wipe = pMeta.pending_wipe;
      if (pMeta.storage_frozen_under_14) freshPersonal.storage_frozen_under_14 = true;
      // B1: 격리 중이거나 만 14세 미만 확인 대기 중인 개인 기억은 회사 칸으로 연동하지 않는다
      if (pMeta.access_quarantined) freshPersonal.access_quarantined = true;
      if (pMeta.pending_under_14_confirm) freshPersonal.pending_under_14_confirm = true;
      // B2: 개인 칸이 확정 파기 도중이면 남은 개인 원장으로 사본을 다시 만들지 않는다(회사 칸 사본은 비우기만 한다)
      const personalWiping = !!pMeta.wipe_in_progress;
      const cascadeOnly = wipeAllPersonal || personalWiping || deletedPersonalEventIds.length > 0;
      let cascadeDone = false;

      // B3: 지우기만 하는 연쇄인데 회사 칸 폴더가 아직 없으면 지울 사본도 없다. 폴더와 '연령 미확인' 메타를 새로 만들지 않는다
      const companyMissing = cascadeOnly && !fs.existsSync(cDirOf(who.subjectHash, 'company'));
      // GB2: 개인 파기 때 회사 sync.json에 못 남긴 재동기화 표식 · 연쇄 파기 ID를 회사 사본 정리 때 다시 반영한다(best-effort)
      const retryCascadeId = wipeAllPersonal && typeof pMeta.pending_company_cascade_wipe_id === 'string' ? pMeta.pending_company_cascade_wipe_id : null;
      let cascadeResyncOk = retryCascadeId === null || companyMissing;
      if (companyMissing) cascadeDone = true;
      else await withFileLock(cLockOf(who.subjectHash, 'company'), async () => {
        if (retryCascadeId !== null) {
          try {
            await updateSyncLocked(who.subjectHash, 'company', cdoc => markCompanyResyncDoc(cdoc, retryCascadeId, pMeta.pending_company_cascade_wipe_epoch));
            cascadeResyncOk = true;
          } catch { /* 표식을 남겨 다음 정리에서 다시 */ }
        }
        const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
        // B2: 회사 칸이 확정 파기 도중이면 파기 재개가 칸 전체를 지우므로 여기서 쓰지 않는다
        if (cMeta.wipe_in_progress) return;
        // GB10: 회사 칸이 삭제 유예 중이거나 연령 보호 격리 상태이면 개인 연동 쓰기를 건너뛴다!
        // GB5: 단 개인 원본 삭제 · 파기 전파는 회사 칸이 유예(pending_wipe) 중이어도 건너뛰지 않고 사본을 지운다
        //      (나중에 회사 칸 삭제를 취소해도 지운 개인 원본 사본이 되살아나지 않게). 이때 새 사본은 만들지 않는다.
        // GB4 · B1: 회사 칸이 연령 확인 대기 · 격리 중이어도 개인 개별 삭제 · 파기 연쇄(cascadeOnly)는 사본만 즉시 지운다(새 사본은 만들지 않는다)
        const companyGuarded = cMeta.access_quarantined || cMeta.storage_frozen_under_14 || cMeta.pending_under_14_confirm;
        if (companyGuarded || cMeta.pending_wipe) {
          if (!cascadeOnly) return;
          const cur = await readEvents(who.subjectHash, 'company');
          const cut = core.cascadePersonalDeletionToCompany(cur, {
            deletedPersonalEventIds,
            wipeAllPersonal: wipeAllPersonal || personalWiping,
          });
          // GA1: 지운 개인 사본에서 파생된 회사 칸 촉매 사건(제안 · 수락 · 초안 · 수정 · 사용 · 기각)도 함께 물리 파기 + 톰스톤
          const pruned = purgeCompanyCatalystCascade(core, who, cut.events, cut.purgedIds, cMeta);
          if (eventSignature(pruned) !== eventSignature(cur)) {
            const persisted = await persistDerivedState(core, who, 'company', pruned, cMeta);
            // 보호 상태 표식(meta에만 있는 연령 보호 · 격리 · 유예)은 사본 정리로 내려가지 않게 그대로 둔다
            const kept = { ...persisted.meta };
            let fix = false;
            for (const flag of ['access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']) {
              if (cMeta[flag] && !kept[flag]) { kept[flag] = true; fix = true; }
            }
            if (cMeta.pending_wipe && !kept.pending_wipe) { kept.pending_wipe = cMeta.pending_wipe; fix = true; }
            if (fix) await atomicWriteFile(path.join(cDirOf(who.subjectHash, 'company'), 'meta.json'), JSON.stringify(kept, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
          }
          cascadeDone = true;
          return;
        }
        let cEvents = await readEvents(who.subjectHash, 'company');

        if (wipeAllPersonal || personalWiping || deletedPersonalEventIds.length) {
          const cut = core.cascadePersonalDeletionToCompany(cEvents, { deletedPersonalEventIds, wipeAllPersonal: wipeAllPersonal || personalWiping });
          // GA1: 지운 개인 사본에서 파생된 회사 칸 촉매 사건까지 같은 쓰기에서 물리 파기 + 톰스톤
          cEvents = purgeCompanyCatalystCascade(core, who, cut.events, cut.purgedIds, cMeta);
        }
        // 기존 개인 미러 사본을 비우고 최신 personal 상태 기준으로 재계산
        cEvents = core.cascadePersonalDeletionToCompany(cEvents, { wipeAllPersonal: true }).events;
        if (!wipeAllPersonal && !personalWiping && freshPersonal.company_sync_enabled && !freshPersonal.pending_wipe && !freshPersonal.storage_frozen_under_14
          && !freshPersonal.access_quarantined && !freshPersonal.pending_under_14_confirm) {
          const mirrors = core.extractCompanySyncEvents(freshPersonal, {
            now: now(),
            idGen: slot => `sync-${slot}-${randomUUID().slice(0, 8)}`,
          });
          // GB4 정합: 개인 칸 통째 파기 이후 만든 사본임을 표기하고, 회사 칸의 지금 에포크를 단다
          const pSync = await readSync(who.subjectHash, 'personal');
          const cEpoch = Math.max(Number(cMeta.wipe_epoch) || 0, finalizedEpochOf(cEvents));
          const pWipeId = pSync.last_wipe_id || pSync.local_last_wipe_id || null;
          cEvents.push(...mirrors.map(ev => ({
            ...ev,
            wipe_epoch: cEpoch > 0 ? cEpoch : ev.wipe_epoch,
            source_personal_wipe_epoch: Number(pMeta.wipe_epoch || 0),
            ...(pWipeId ? { source_personal_wipe_id: pWipeId } : {}),
          })));
        }
        await persistDerivedState(core, who, 'company', cEvents, cMeta);
        cascadeDone = true;
      }, { rootBoundary: storeDir });
      // GB5: 회사 사본 정리가 실제로 끝난 뒤에만 개인 칸 표식을 지운다(개인 칸 잠금을 쥔 채)
      if (cascadeDone && cascadeResyncOk && wipeAllPersonal && !personalWiping) {
        const pMetaPath = path.join(cDirOf(who.subjectHash, 'personal'), 'meta.json');
        const latest = await readJsonSafe(pMetaPath, null, { strict: true });
        if (latest && typeof latest === 'object' && latest.pending_company_wipe_cascade === true && !latest.wipe_in_progress) {
          const {
            pending_company_wipe_cascade: _cleared,
            pending_company_cascade_wipe_id: _clearedId,
            pending_company_cascade_wipe_epoch: _clearedEpoch,
            ...rest
          } = latest;
          await atomicWriteFile(pMetaPath, JSON.stringify(rest, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
        }
      }
      return cascadeDone;
    }, { rootBoundary: storeDir });
  }

  // GB9: 개인·회사 양 칸 모두 만료된 pending_wipe가 있으면 빠짐없이 자동 물리 파기!
  async function maybeAutoFinalizePendingWipe(core, who, compartmentId) {
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (meta?.wipe_in_progress) {
      let resumed = false;
      await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        const fresh = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
        if (fresh?.wipe_in_progress) resumed = (await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, resume: fresh.wipe_in_progress })).ok === true;
      }, { rootBoundary: storeDir });
      // GB2 · GB7: 회사 칸 정리 실패가 이어지는 개인 칸 원격 파기 전송을 막지 않는다
      if (resumed && compartmentId === 'personal') {
        try { await resumePendingCompanyCascade(who); } catch { /* 표식이 남아 다음 진입에서 다시 */ }
      }
      return resumed;
    }
    if (!meta?.pending_wipe?.finalize_at) return false;
    const nowMs = Date.parse(now()) || Date.now();
    const finMs = Date.parse(meta.pending_wipe.finalize_at);
    if (!Number.isFinite(finMs) || nowMs < finMs) return false;

    let wiped = false;
    await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      const fresh = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (fresh?.pending_wipe?.finalize_at && (Date.parse(now()) || Date.now()) >= Date.parse(fresh.pending_wipe.finalize_at)) {
        const r = await finalizeWipeLocked(core, who, compartmentId, { requirePending: true });
        wiped = r.ok === true;
      }
    }, { rootBoundary: storeDir });
    if (wiped && compartmentId === 'personal') {
      try { await resumePendingCompanyCascade(who); } catch { /* 표식이 남아 다음 진입에서 다시 */ }
    }
    return wiped;
  }

  async function maybeAutoFinalizeAllCompartments(core, who) {
    await maybeAutoFinalizePendingWipe(core, who, 'personal');
    await maybeAutoFinalizePendingWipe(core, who, 'company');
  }

  // GB1(P0) + CB1/GB7/GB8: 타이머는 발급 당시 heldWho.subjectHash에만 고정되어 작동하므로 로그아웃/타 계정 전환 뒤에도
  // B 계정을 건드리지 않으면서 A 계정의 만료 삭제와 회사 연동 사본 정리를 끝까지 완수한다!
  async function finalizeWipeForHeldAccount(heldWho, compartmentId) {
    const core = await loadMotifCore();
    const res = await withFileLock(cLockOf(heldWho.subjectHash, compartmentId), async () => {
      return finalizeWipeLocked(core, heldWho, compartmentId, { requirePending: true });
    }, { rootBoundary: storeDir });
    if (res.ok && compartmentId === 'personal') {
      try { await resumePendingCompanyCascade(heldWho); } catch { /* GB2: 원격 파기 전송은 이어간다 */ }
    }
    if (res.ok && sameLogin(heldWho)) {
      // 같은 로그인일 때만 그 계정 토큰으로 원격 파기를 보낸다(전환 뒤에는 다음 로그인 동기화가 먼저 보낸다)
      await pushPendingRemoteWipe(heldWho, compartmentId).catch(() => {});
      try { onChanged(); } catch { /* ignore */ }
    }
    return res;
  }

  // 2단계 스냅샷 덧붙임: 암호화 잠금 상태 · 실행 환경 · 서버 동기화 · 웹 원격 MCP(경로 · 열쇠 · 본문은 싣지 않는다)
  async function snapshotExtras(who, compartmentId, base) {
    const tokensDoc = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
    const delegated = [...new Set((tokensDoc?.tokens || [])
      .filter(t => t && !t.revoked_at && t.wrapped_dek && t.subject_hash === who.subjectHash && t.compartment_id === compartmentId)
      .map(t => t.host_id))];
    const sync = await readSync(who.subjectHash, compartmentId);
    let kid = null;
    if (encryptionOn) {
      try { kid = (await keyringFor(who.subjectHash, compartmentId, { create: false }))?.current?.kid || null; } catch { kid = null; }
    }
    const e2eEnabled = sync.mode === 'client_sealed';
    const e2eLocked = sync.status === 'e2e_passphrase_required';
    const status = !encryptionOn ? 'basic' : delegated.length ? 'os_delegated' : e2eEnabled ? 'e2e' : 'os_solo';
    const key = `${who.subjectHash}:${compartmentId}`;
    let syncStatus;
    if (!sync.enabled) syncStatus = 'off';
    else if (syncingNow.has(key)) syncStatus = 'syncing';
    else if (base?.pending_wipe) syncStatus = 'paused';
    else if (['error', 'e2e_passphrase_required'].includes(sync.status)) syncStatus = sync.status;
    // GB8 · B6: 회사 사본 재동기화 · 모드 전환 · 개별 삭제 연쇄가 남아 있으면 버전이 같아도 '올릴 것 있음'이다
    else if (sync.pending_remote_wipe || sync.pending_company_resync || sync.pending_mode_change
      || (Array.isArray(sync.pending_cascade_ids) && sync.pending_cascade_ids.length > 0)
      || sync.last_synced_memory_version === null || Number(base?.memory_version) !== Number(sync.last_synced_memory_version)) syncStatus = 'dirty';
    else syncStatus = 'synced';
    // Fable F5: 삭제 유예 · 연령 보호 격리 · 동결 · 원격 파기 대기 중에는 원격 연결을 잠근다
    const lockMeta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    // A4 · GA9: 파기 진행 · 연령 확인 대기도 원격 연결을 잠근다
    const remoteLocked = !!(lockMeta.pending_wipe || lockMeta.wipe_in_progress || lockMeta.access_quarantined || lockMeta.storage_frozen_under_14 || lockMeta.pending_under_14_confirm || sync.pending_remote_wipe);
    const remoteBlocked = remoteLocked ? 'locked' : e2eEnabled ? 'e2e' : (!sync.enabled || !(Number(sync.revision) > 0)) ? 'sync_required' : null;
    return {
      encryption: {
        status,
        policy: protector.policy,
        local_delegated_hosts: delegated,
        kid,
        e2e_enabled: e2eEnabled,
        e2e_locked: e2eLocked,
      },
      runtime_status: binder.inspectRuntimeStatus({ nodeExecutable, resourcesPath, motifNodeSha256, platform, packaged }),
      sync_state: {
        enabled: sync.enabled === true,
        status: syncStatus,
        revision: Number(sync.revision) || 0,
        mode: sync.mode,
        last_synced_at: sync.last_synced_at || null,
        last_error: sync.last_error || null,
        pending_remote_wipe: !!sync.pending_remote_wipe,
      },
      remote_mcp: {
        available: remoteBlocked === null,
        blocked_reason: remoteBlocked,
        items: Array.isArray(sync.remote_tokens) ? sync.remote_tokens : [],
      },
    };
  }

  async function buildSnapshotFor(core, who, compartmentId) {
    const base = await buildBaseSnapshot(core, who, compartmentId);
    if (!base || base.ok === false) return base;
    return { ...base, ...(await snapshotExtras(who, compartmentId, base)) };
  }

  async function buildBaseSnapshot(core, who, compartmentId) {
    await maybeAutoFinalizeAllCompartments(core, who);
    const dir = cDirOf(who.subjectHash, compartmentId);
    // GA10: meta 읽기 · 보호 가드 · 원장 읽기를 한 칸 잠금 안에서 원자적으로 한다(가드 확인 직후 시작된 파기의 교체 전 원장을 읽지 않는다)
    // B1: 만 14세 미만 확인 대기 중에도 원장 본문을 읽지 않고 보호 스냅샷만 돌려준다
    const guardedOf = m => !!(m.pending_wipe || m.wipe_in_progress || m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm);
    const readGuarded = async (locked = false) => {
      const m = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (guardedOf(m)) return { meta: m, events: null };
      // A10 · GA15: 잠금 안에서 미확정 연쇄 삭제 ID 잔재를 정리한다
      if (locked && compartmentId === 'personal') await reconcileUncommittedCascadeIdsLocked(core, who);
      return { meta: m, events: await readEvents(who.subjectHash, compartmentId) };
    };
    const { meta, events: lockedEvents } = fs.existsSync(dir)
      ? await withFileLock(cLockOf(who.subjectHash, compartmentId), () => readGuarded(true), { rootBoundary: storeDir })
      : await readGuarded();
    const ts = now();
    const tokensDoc = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
    const hosts = await binder.inspectHostStatuses({
      tokens: tokensDoc?.tokens || [],
      subjectHash: who.subjectHash,
      compartmentId,
      wipeEpoch: Number(meta.wipe_epoch || 0),
      lastDeliveryByHost: meta.last_delivery_by_host || {},
      nowMs: Date.parse(ts) || Date.now(),
      envOpts,
      runnerOpts: { nodeExecutable, packaged, resourcesPath, motifNodeSha256 },
    });

    // GB9: 통째 삭제 유예 중이거나 만 14세 미만 격리 상태에서는 원장 본문(ledger.jsonl)을 아예 읽지 않고 보호 스냅샷만 반환!
    const metaSeqKnown = !meta?.[META_READ_FAILED];
    if (guardedOf(meta)) {
      const emptyPersona = core.createInitialPersonaState({
        subjectId: who.id,
        compartmentId,
        wipeEpoch: Number(meta.wipe_epoch || 0),
        now: ts,
      });
      const effectiveByDomain = {};
      for (const d of core.PERSONA_DOMAINS) {
        effectiveByDomain[d] = core.computeEffectivePersona(emptyPersona, { domainId: d });
      }
      return {
        ok: true,
        compartment_id: compartmentId,
        memory_version: Number(meta.memory_version || 0),
        wipe_epoch: Number(meta.wipe_epoch || 0),
        local_wipe_seq: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
        wipe_finalized_epoch: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
        // Pick r3 구멍 1: 원장을 읽지 않은 보호 스냅샷(domain_overlays가 비어 있어도 실제 슬롯이 빈 것이 아니다)
        guarded: true,
        pending_wipe: meta.pending_wipe || null,
        age_status: meta.age_status || who.initialAgeStatus,
        minor_relocked: Boolean(meta.minor_relocked || meta.age_status === 'minor_14_18'),
        pending_under_14_confirm: Boolean(meta.pending_under_14_confirm),
        storage_frozen_under_14: Boolean(meta.storage_frozen_under_14),
        access_quarantined: Boolean(meta.access_quarantined),
        sensitive_derived_consent: false,
        destination_sensitive_consents: {},
        company_sync_enabled: false,
        active_category_id: emptyPersona.active_chat_category_id,
        category_chosen: false,
        honorific: 'polite',
        confirm_seq: 0,
        card_checkpoint_id: emptyPersona.card_checkpoint_id,
        sycophancy_frozen: false,
        locked: emptyPersona.locked,
        effective_by_domain: effectiveByDomain,
        weekly_drift: { needed: false, drifts: [], summary: null },
        can_cancel_switch: false,
        pre_switch: null,
        universal_core: {},
        domain_overlays: Object.fromEntries(core.GUIDE_DOMAINS.map(gd => [gd, {}])),
        forbidden_count: 0,
        safe_boundaries: [],
        blocked_topics: [],
        quarantine: [],
        recent_receipts: [],
        next_explore: null,
        hosts,
        allowed_intents: [...core.allowedIntentsForCompartment(compartmentId)],
        packet_summary: {},
        // 3단계: 보호 상태에서는 원장을 읽지 않으므로 촉매도 빈 상태로만 돌려준다
        catalyst: core.createEmptyCatalystState(),
      };
    }

    const events = lockedEvents;
    const state = core.foldLedger(events, {
      subjectId: who.id,
      compartmentId,
      initialAgeStatus: meta.age_status || who.initialAgeStatus,
      trialTier: meta.trial_tier || 'T1',
      now: ts,
    });
    if (meta.pending_wipe) state.pending_wipe = meta.pending_wipe;
    if (meta.storage_frozen_under_14) state.storage_frozen_under_14 = true;
    if (meta.access_quarantined) state.access_quarantined = true;
    if (meta.pending_under_14_confirm) state.pending_under_14_confirm = true;
    state.last_delivery_by_host = meta.last_delivery_by_host || {};

    const effectiveByDomain = {};
    for (const d of core.PERSONA_DOMAINS) {
      effectiveByDomain[d] = core.computeEffectivePersona(state.persona, { domainId: d });
    }
    const weeklyDrift = core.checkWeeklyDriftCard(state.persona);
    const nextExplore = core.selectNextExploration({ state, recentTurns: [], now: ts }).selected;

    const compiled = core.compileMicroPackets(state, { now: ts, trialTier: state.trial_tier });
    const preSwitch = state.persona.pre_switch_checkpoint;
    const canCancelSwitch = !!(
      preSwitch &&
      preSwitch.valid === true &&
      (Date.parse(ts) || Date.now()) <= (Date.parse(preSwitch.expires_at) || 0)
    );

    return {
      ok: true,
      compartment_id: compartmentId,
      memory_version: state.memory_version,
      wipe_epoch: state.wipe_epoch,
      local_wipe_seq: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
      wipe_finalized_epoch: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
      guarded: !metaSeqKnown,
      pending_wipe: state.pending_wipe,
      age_status: state.age_status,
      // GA14: 병합으로 받은 미성년 재잠금도 스냅샷에 반영한다
      minor_relocked: Boolean(meta.minor_relocked || state.minor_relocked || meta.age_status === 'minor_14_18'),
      pending_under_14_confirm: Boolean(meta.pending_under_14_confirm || state.pending_under_14_confirm),
      storage_frozen_under_14: state.storage_frozen_under_14,
      access_quarantined: state.access_quarantined,
      sensitive_derived_consent: state.sensitive_derived_consent,
      destination_sensitive_consents: state.destination_sensitive_consents,
      company_sync_enabled: state.company_sync_enabled,
      active_category_id: state.persona.active_chat_category_id,
      category_chosen: state.persona.category_chosen,
      honorific: state.persona.honorific,
      confirm_seq: state.persona.confirm_seq,
      card_checkpoint_id: state.persona.card_checkpoint_id,
      sycophancy_frozen: state.persona.sycophancy_frozen,
      locked: state.persona.locked,
      effective_by_domain: effectiveByDomain,
      weekly_drift: weeklyDrift,
      can_cancel_switch: canCancelSwitch,
      pre_switch: canCancelSwitch ? {
        switch_id: preSwitch.switch_id,
        previous_category_id: preSwitch.previous_category_id,
        expires_at: preSwitch.expires_at,
        confirm_seq: preSwitch.confirm_seq,
        wipe_epoch: preSwitch.wipe_epoch,
      } : null,
      universal_core: state.universal_core,
      domain_overlays: state.domain_overlays,
      forbidden_count: state.forbidden_lines.length,
      safe_boundaries: state.safe_boundaries,
      blocked_topics: Object.values(state.blocked_topics),
      quarantine: state.quarantine.filter(q => q.status === 'pending'),
      recent_receipts: state.recent_receipts.slice(-15).reverse(),
      card_copied_at: state.card_copied_at,
      next_explore: nextExplore,
      hosts,
      allowed_intents: [...core.allowedIntentsForCompartment(compartmentId)],
      packet_summary: Object.fromEntries(
        Object.entries(compiled.packets).map(([k, p]) => [k, { total_tokens: p.total_tokens, count: p.items.length }]),
      ),
      // 3단계 Pillar 1: 제안 · 초안 · 4단계 퍼널 · L4 강점(GA18: 금지선 · 차단 주제와 충돌하는 제안 · 초안은 활성 표시에서 제외)
      catalyst: (() => {
        const rawCat = state.catalyst && typeof state.catalyst === 'object' ? state.catalyst : core.createEmptyCatalystState();
        const blockedIds = new Set(
          (rawCat.proposals || []).filter(p => core.isProposalBlockedByForbid(p, state)).map(p => p.proposal_id),
        );
        if (!blockedIds.size) return rawCat;
        return {
          ...rawCat,
          proposals: (rawCat.proposals || []).filter(p => !blockedIds.has(p.proposal_id)),
          active_drafts: (rawCat.active_drafts || []).filter(d => !blockedIds.has(d.proposal_id)),
        };
      })(),
    };
  }

  async function runAuthorized(fn, { compartmentId = null, mutate = false, bothCompartments = null } = {}) {
    const who = login();
    if (!who) {
      // B4: 비로그인 호출 시에도 active-session.json이 이전 계정 해시를 남기지 않도록 null로 동기화!
      await ensureActiveSessionSynced(null);
      return { ok: false, code: 'SIGNED_OUT' };
    }
    // strict 정책에서 OS 보호기가 없으면 기억을 읽지도 쓰지도 않는다(fail-closed, 원장 커밋 전)
    if (protector.blocked) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE', pre_commit: true };
    await ensureActiveSessionSynced(who);
    const targetComp = compartmentId && VALID_COMPARTMENTS.has(compartmentId) ? compartmentId : activeCompartment;
    // GB8: 요청한 칸만 준비한다. 개인 칸 쓰기(회사 사본 연동)처럼 두 칸이 모두 필요한 동작만 두 칸을 준비한다
    // (회사 칸만 암호화한 사용자가 보호기를 잠시 못 써도 평문 개인 칸 조회는 막히지 않는다)
    const needBoth = bothCompartments === null ? (mutate && targetComp === 'personal') : bothCompartments === true;
    try {
      if (needBoth) await ensureCryptoForLogin(who);
      else await ensureCompartmentCrypto(who, targetComp);
    } catch (err) {
      if (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED') return { ok: false, code: err.code, pre_commit: true };
      return { ok: false, code: 'ENCRYPTION_UNAVAILABLE' };
    }
    const core = await loadMotifCore();
    let result;
    try {
      result = await fn({ core, who, compartmentId: targetComp });
    } catch (err) {
      // Carbon Q1: 보호기 부재 · 복호화 실패는 미처리 예외가 아니라 코드로 돌려준다(원장 커밋 뒤 스냅샷 단계일 수 있어 pre_commit을 붙이지 않는다)
      if (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED') return { ok: false, code: err.code };
      throw err;
    }
    if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
    if (mutate && result?.ok !== false) {
      try { onChanged(); } catch { /* ignore */ }
    }
    return result;
  }

  // GB7/CB2: 공통 쓰기 게이트 — pending_wipe / pending_under_14_confirm / storage_frozen_under_14 / access_quarantined 원천 차단!
  // GA1 · A3: onBeforeLedgerFail은 원장 교체(writeEvents)가 성공하기 전에 실패했을 때만 같은 칸 잠금 안에서 부른다
  // GA6: requireSameLogin(기본은 보호 상태 예외 경로가 아닌 일반 쓰기)이면 원장을 읽고 사건을 만든 뒤 디스크에 쓰기 직전에 계정을 다시 본다.
  //      그사이 계정이 바뀌었으면 앞 계정의 쓰기를 확정하지 않는다
  async function appendEventsLocked(core, who, compartmentId, buildEventsFn, { allowDuringGuard = false, persistOpts = {}, onBeforeLedgerFail = null, markSyncDirty = false, requireSameLogin = !allowDuringGuard } = {}) {
    return withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      // B2: 확정 파기가 도중에 멈춘 칸(wipe_in_progress)은 어떤 쓰기도 받지 않는다(표식이 지워져 파기가 반쯤 남지 않게)
      if (meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
      if (!allowDuringGuard) {
        if (meta.pending_wipe) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.pending_under_14_confirm || meta.storage_frozen_under_14 || meta.access_quarantined) {
          return { ok: false, code: 'UNDER_14_QUARANTINED' };
        }
      }
      let events;
      try {
        events = await readEvents(who.subjectHash, compartmentId);
      } catch (err) {
        if (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED') return { ok: false, code: err.code, pre_commit: true };
        throw err;
      }
      const curState = core.foldLedger(events, {
        subjectId: who.id,
        compartmentId,
        initialAgeStatus: meta.age_status || who.initialAgeStatus,
        trialTier: meta.trial_tier || 'T1',
        now: now(),
      });
      if (meta.pending_wipe) curState.pending_wipe = meta.pending_wipe;
      if (meta.pending_under_14_confirm) curState.pending_under_14_confirm = true;
      if (meta.storage_frozen_under_14) curState.storage_frozen_under_14 = true;
      if (meta.access_quarantined) curState.access_quarantined = true;

      let ledgerCommitted = false;
      const failBeforeCommit = async () => {
        if (ledgerCommitted || typeof onBeforeLedgerFail !== 'function') return;
        await onBeforeLedgerFail().catch(() => {});
      };
      // Pick r3 축 3: 암호화 · fsync · close를 기다리는 동안 계정이 바뀌어도 원장 rename 바로 앞에서 다시 보고 막는다.
      // 이 고유 오류 객체만 AUTH_CHANGED로 바꾸고(객체 동일성), 그 밖의 오류는 그대로 올린다
      const authAbort = requireSameLogin ? Object.assign(new Error('AUTH_CHANGED'), { code: 'AUTH_CHANGED' }) : null;
      try {
        const built = await buildEventsFn({ events, curState, meta });
        if (built?.error) { await failBeforeCommit(); return built.error; }
        // Pick wiring r2 GA3: CAS 검증(WIPE_EPOCH_STALE 등 커밋 전 거절 코드)을 먼저 마친 뒤에도 meta.json 읽기 실패가 남으면 원장 쓰기를 막는다
        if (meta?.[META_READ_FAILED]) { await failBeforeCommit(); return { ok: false, code: 'NOT_AVAILABLE' }; }
        const nextEvents = built.nextEvents || [...events, ...(built.append || [])];
        if (requireSameLogin && !sameLogin(who)) { await failBeforeCommit(); return { ok: false, code: 'AUTH_CHANGED' }; }
        const userCommitted = persistOpts?.onLedgerCommitted;
        const persisted = await persistDerivedState(core, who, compartmentId, nextEvents, meta, {
          ...persistOpts,
          ...(authAbort ? { beforeLedgerRename: () => { if (!sameLogin(who)) throw authAbort; } } : {}),
          onLedgerCommitted: () => {
            ledgerCommitted = true;
            if (typeof userCommitted === 'function') userCommitted();
          },
        });
        // CA8 · GA8: 촉매 변경은 같은 칸 잠금 안에서 동기화 상태를 '올릴 것 있음'으로 바꾸되,
        // 원장 저장이 이미 끝난 뒤 sync.json 일시 오류(EBUSY 등)가 성공 응답을 예외로 뒤집지 않게 한다
        if (markSyncDirty) {
          try { await markCatalystSyncDirtyLocked(who, compartmentId); } catch { /* memory_version 차이로 다음 조회에 자동 dirty 판정 */ }
        }
        return { ok: true, ...persisted, extra: built.extra || {} };
      } catch (err) {
        await failBeforeCommit();
        if (authAbort && err === authAbort) return { ok: false, code: 'AUTH_CHANGED' };
        // 원장 교체 전에 발생한 보호기 부재 · 복호화 실패는 커밋 전 거절로 표시한다(원장 커밋 뒤 실패는 runAuthorized가 pre_commit 없이 반환)
        if (!ledgerCommitted && (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED')) {
          return { ok: false, code: err.code, pre_commit: true };
        }
        throw err;
      }
    }, { rootBoundary: storeDir });
  }

  // ── 공개 서비스 API ──────────────────────────────────────────────────────────
  async function snapshot(input = {}) {
    const comp = input?.compartmentId && VALID_COMPARTMENTS.has(input.compartmentId) ? input.compartmentId : activeCompartment;
    return runAuthorized(async ({ core, who }) => {
      const snap = await buildSnapshotFor(core, who, comp);
      kickPendingRemoteWipes(who);
      return snap;
    }, { compartmentId: comp });
  }

  async function setCompartment(input = {}) {
    const comp = input?.compartmentId;
    if (!VALID_COMPARTMENTS.has(comp)) return { ok: false, code: 'VALUE' };
    return runAuthorized(({ core, who }) => {
      activeCompartment = comp;
      return buildSnapshotFor(core, who, comp);
    }, { compartmentId: comp, mutate: true });
  }

  async function selectCategory(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const catId = input?.categoryId;
      if (!core.allowedCategoriesForCompartment(compartmentId).includes(catId)) {
        return { ok: false, code: 'CATEGORY_NOT_ALLOWED' };
      }
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: catId }
          : { next_category_id: catId, mode: input?.mode === 'B' ? 'B' : 'A' };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind,
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload,
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function applyDirectText(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const rawText = typeof input?.text === 'string' ? input.text : '';
      const ageSignal = core.detectAgeSignal(rawText);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        // B1: 14~18세 미성년 단서 감지 시 minor_relocked를 기록하되, 허용된 학습·루틴 등 카테고리 매핑은 이어서 정상 적용!
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'direct_text_minor_signal' },
            }));
          }
        }
        const mapped = core.mapDirectCategoryInput({
          rawText,
          compartmentId,
          ageStatus: effectiveAge,
        });
        if (!mapped.ok) {
          if (append.length) {
            return { append, extra: { mapped: null, blockedError: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } } };
          }
          return { error: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } };
        }
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: mapped.base_category_id, seed_override: mapped.seed_override }
          : { next_category_id: mapped.base_category_id, mode: input?.mode === 'B' ? 'B' : 'A', seed_override: mapped.seed_override };
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind,
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload,
        }));
        return { append, extra: { mapped } };
      });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return { ...snap, direct_result: res.extra?.mapped || null, age_confirm_prompt: res.extra?.ageConfirmPrompt || null };
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function cancelCategorySwitch(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.cancelCategorySwitch(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          switchId: input?.switchId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'category_switch_cancelled',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              switch_id: input?.switchId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function declareCore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.CORE_SLOT_META[slotKey] || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        // GB11/B2: 1층 공통 필수 입력도 실제 연령 상태 기반 안전 게이트 + 연령 단서 감지기 전량 통과 필수!
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'core_declared_minor_signal' },
            }));
          }
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk && slotKey !== 'forbid_list') {
          return { error: { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice } };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
        } else {
          // GB10: 건강 원사실 자동 sensitive_raw 격리!
          const sensTag = (slotKey === 'forbid_list' || isHealthRaw)
            ? 'sensitive_raw'
            : (compartmentId === 'company' ? 'work_strength' : 'daily_taste');
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'core_declared',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: sensTag,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              slot_key: slotKey,
              value,
              explicit_user_request: slotKey === 'honorific' && value === 'casual',
            },
          }));
        }
        return { append };
      });
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state.company_sync_enabled && core.COMPANY_SYNC_WHITELIST.includes(slotKey)) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // Pick CAS(선택): expectedWipeEpoch · expectedLocalWipeSeq · expectedValue를 넘긴 호출만 잠금 안에서 지금 값과 대조한다. 넘기지 않는 기존 호출은 그대로다
  function overlayCasError(input, curState, meta, gd, slotKey) {
    if (typeof input?.expectedWipeEpoch === 'number' && Number.isFinite(input.expectedWipeEpoch) && (meta?.[META_READ_FAILED] || (Number(curState.wipe_epoch) || 0) !== input.expectedWipeEpoch)) return { ok: false, code: 'WIPE_EPOCH_STALE' };
    if (typeof input?.expectedLocalWipeSeq === 'number' && Number.isFinite(input.expectedLocalWipeSeq) && (meta?.[META_READ_FAILED] || wipeFinalizedEpochOf(meta) !== input.expectedLocalWipeSeq)) return { ok: false, code: 'WIPE_EPOCH_STALE' };
    if ((typeof input?.expectedValue === 'string' || input?.expectedValue === null) && (curState.domain_overlays?.[gd]?.[slotKey]?.value ?? null) !== input.expectedValue) return { ok: false, code: 'OVERLAY_CONFLICT' };
    return null;
  }

  async function upsertOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey || slotKey.length > 60 || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(gd)) {
        return { ok: false, code: 'COMPARTMENT_FORBIDDEN' };
      }
      // GB10/GB11/B2: 건강 원사실 자동 sensitive_raw 격리 + 1길 안전 게이트 + 연령 단서 감지 전량 통과!
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        const cas = overlayCasError(input, curState, meta, gd, slotKey);
        if (cas) return { error: cas };
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'overlay_minor_signal' },
            }));
          }
        }
        if (gd === 'relation_values' && (effectiveAge !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
          if (append.length) return { append, extra: { blockedError: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } } };
          return { error: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } };
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk) {
          return { error: { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice } };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
          return { append };
        }
        const bucket = curState.domain_overlays?.[gd] || {};
        if (!Object.prototype.hasOwnProperty.call(bucket, slotKey) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
          return { error: { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' } };
        }
        const sensTag = isHealthRaw
          ? 'sensitive_raw'
          : (gd === 'relation_values' ? 'sensitive_derived' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste'));
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_upserted',
          subject_id: who.id,
          compartment_id: compartmentId,
          sensitivity_tag: sensTag,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey, value },
        }));
        return { append };
      }, { requireSameLogin: true });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function deleteOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => (cas => (cas ? { error: cas } : {
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_deleted',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey },
        })],
      }))(overlayCasError(input, curState, meta, gd, slotKey)), { requireSameLogin: true });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function updatePersonaAxis(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const scope = input?.scope || 'global';
      const axis = input?.axis;
      const locked = input?.locked !== false;
      const hasValue = input?.value !== undefined && input?.value !== null;
      const value = hasValue ? Number(input.value) : null;
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      if (scope !== 'global' && !core.PERSONA_DOMAINS.includes(scope)) return { ok: false, code: 'VALUE' };
      if ((locked || hasValue) && (!Number.isFinite(value) || value < 0 || value > 1)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_locked',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          // GB12: locked:false + value 지정 시 비잠금 슬라이더 조절값도 그대로 전달해 즉시 P_long에 반영!
          payload: { scope, axis, value: hasValue ? value : null, locked },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function feedbackTone(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const axis = input?.axis;
      const direction = input?.direction === 'down' ? 'down' : 'up';
      const scope = input?.scope || 'global';
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_feedback',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { axis, direction, scope },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function setHonorific(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const mode = input?.mode === 'casual' ? 'casual' : 'polite';
      const explicitUserRequest = input?.explicitUserRequest === true;
      if (mode === 'casual' && !explicitUserRequest) return { ok: false, code: 'EXPLICIT_REQUEST_REQUIRED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'honorific_set',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { mode, explicit_user_request: explicitUserRequest },
        })],
      }));
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function confirmWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.confirmWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_confirmed',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function rollbackWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.rollbackWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_rolled_back',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function answerExplore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const q = core.QUESTION_BANK.find(item => item.id === input?.questionId);
      if (!q) return { ok: false, code: 'VALUE' };
      const framingKey = core.ALL_CATEGORY_IDS.includes(input?.framingKey) ? input.framingKey : 'neutral_default';
      const framing = q.framing_map[framingKey] || q.framing_map.neutral_default;
      const action = input?.action;

      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const ts = now();
        const append = [];
        if (input?.predictedOption) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_predicted',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, predicted_option: input.predictedOption },
          }));
        }
        if (action === 'block') {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_blocked',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, reason: 'user_strong_reject' },
          }));
        } else if (action === 'skip') {
          const until = new Date((Date.parse(ts) || Date.now()) + 14 * 86400 * 1000).toISOString();
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_cooldown',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, until, reason: 'light_skip' },
          }));
        } else if (action === 'optionA' || action === 'optionB') {
          const picked = action === 'optionA' ? framing.optionA : framing.optionB;
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_answered',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, choice: picked.id },
          }));
          if (q.layer === 'universal_core' && q.core_slot_key) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'core_declared',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { slot_key: q.core_slot_key, value: picked.value, source: 'explore_choice' },
            }));
          } else if (q.guide_domain && q.overlay_slot_key) {
            // CB8: 회사 칸 개인 도메인 금지 및 relation_values 성인·민감 동의 검사!
            if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(q.guide_domain)) {
              return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
            }
            if (q.guide_domain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
              return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
            }
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'overlay_upserted',
              subject_id: who.id,
              compartment_id: compartmentId,
              sensitivity_tag: q.sensitivity_tag,
              wipe_epoch: curState.wipe_epoch,
              payload: { guide_domain: q.guide_domain, slot_key: q.overlay_slot_key, value: picked.value, topic_path: framing.topic_path },
            }));
          }
        } else {
          return { error: { ok: false, code: 'VALUE' } };
        }
        return { append };
      });
      if (!res.ok) return res;
      // B5: 탐색 질문이 개인 칸의 1층 공통 필수 5종을 갱신했으면 회사 칸 연동에도 즉시 반영!
      if (
        compartmentId === 'personal' &&
        res.state.company_sync_enabled &&
        q.layer === 'universal_core' &&
        q.core_slot_key &&
        core.COMPANY_SYNC_WHITELIST.includes(q.core_slot_key)
      ) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function resolveQuarantine(input = {}, approve = true) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId.trim() : '';
      if (!proposalId) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const pending = curState.quarantine.find(q => q.id === proposalId && q.status === 'pending');
        if (!pending) return { error: { ok: false, code: 'VALUE' } };
        // GC13/CB8/D2: 회사 칸 개인 도메인 금지 + 성인·민감 동의 확인 + 도메인 6슬롯 상한 검사!
        if (approve && input?.guideDomain && core.GUIDE_DOMAINS.includes(input.guideDomain)) {
          if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(input.guideDomain)) {
            return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
          }
          if (input.guideDomain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
            return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
          }
          const bucket = curState.domain_overlays?.[input.guideDomain] || {};
          if (!Object.prototype.hasOwnProperty.call(bucket, pending.slot_key) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
            return { error: { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' } };
          }
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: approve ? 'quarantine_approved' : 'quarantine_rejected',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { proposal_id: proposalId, ...(input?.guideDomain ? { guide_domain: input.guideDomain } : {}) },
          })],
        };
      });
      if (!res.ok) return res;
      if (approve && compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function deleteEvent(input = {}) {
    const release = beginGuardedMutation(input, 'busy', { alsoCompany: true });
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const eventId = typeof input?.eventId === 'string' ? input.eventId.trim() : '';
      if (!eventId) return { ok: false, code: 'VALUE' };
      // GB7 · GA1 · A3: 이번 호출이 대기열에 새로 넣은 경우에만, 원장 교체가 성공하기 전에 실패하면 같은 칸 잠금 안에서 되돌린다.
      // 원장 교체 뒤 meta · state · packets 쓰기가 실패하면 event_deleted가 이미 확정됐으므로 대기열을 되돌리지 않는다
      let queuedByThisCall = [];
      // GA4 · CA6: 원본 기억에서 파생된 촉매 사건(제안 · 수락 · 초안 · 수정 · 사용 · 기각) 전이 폐포를 함께 물리 파기한다
      let deletedIds = [eventId];
      const rollbackQueuedLocked = async () => {
        if (!queuedByThisCall.length) return;
        const undo = new Set(queuedByThisCall);
        queuedByThisCall = [];
        await updateSyncLocked(who.subjectHash, 'personal', doc => {
          if (Array.isArray(doc.pending_cascade_ids)) doc.pending_cascade_ids = doc.pending_cascade_ids.filter(id => !undo.has(id));
          return doc;
        });
      };
      const res = await appendEventsLocked(core, who, compartmentId, async ({ events, curState }) => {
        const cascadeIds = core.collectCascadeCatalystEventIds(events, [eventId]).filter(id => id !== eventId);
        deletedIds = [eventId, ...cascadeIds];
        if (compartmentId === 'personal') {
          // GB6: 서버 회사 칸 연쇄 삭제 ID를 개인 원장 저장보다 먼저 sync.json에 남긴다(중간에 꺼져도 서버 삭제 ID 유실 0건).
          // GA4 · GB3: 개인 칸 또는 회사 칸 어느 쪽이든 동기화한 적이 있으면 예약한다.
          // GB7: 미전송 대기열을 조용히 자르지 않는다. 상한(서버 deletedSourceIdsMax=4000)에 닿으면 새 삭제를 SYNC_REQUIRED로 거절한다.
          const companyDoc = await readSync(who.subjectHash, 'company');
          const pdoc = await readSync(who.subjectHash, 'personal');
          if (syncEverUsed(pdoc) || syncEverUsed(companyDoc)) {
            const queue = Array.isArray(pdoc.pending_cascade_ids) ? pdoc.pending_cascade_ids : [];
            const fresh = deletedIds.filter(id => !queue.includes(id));
            if (fresh.length) {
              if (queue.length + fresh.length > CASCADE_QUEUE_MAX) return { error: { ok: false, code: 'SYNC_REQUIRED' } };
              await updateSyncLocked(who.subjectHash, 'personal', doc => {
                doc.pending_cascade_ids = [...new Set([...(doc.pending_cascade_ids || []), ...fresh])];
                return doc;
              });
              queuedByThisCall = fresh;
            }
          }
        }
        const stripped = core.stripDeletedPayloads(events, deletedIds);
        // 파생 촉매 사건마다 event_deleted 톰스톤을 남겨 동기화 · 압축 뒤에도 초안이 부활하지 않게 한다
        for (const targetId of deletedIds) {
          stripped.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'event_deleted',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { target_event_id: targetId },
          }));
        }
        return { nextEvents: stripped };
      }, { onBeforeLedgerFail: rollbackQueuedLocked });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        await syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds: deletedIds });
        release();
        // GB8: 동기화가 켜져 있으면 곧바로 최선 노력으로 개인 칸을 올려 서버 회사 칸 사본 · 원격 브리프에서도 즉시 지운다.
        // 오프라인 · 네트워크 실패여도 로컬 삭제와 pending_cascade_ids는 그대로 남아 다음 동기화가 보낸다
        const pdoc = await readSync(who.subjectHash, 'personal').catch(() => null);
        if (pdoc?.enabled === true && sameLogin(who)) {
          await enqueueSync(who, 'personal', () => runSync(core, who, 'personal')).catch(() => null);
        }
      } else {
        release();
      }
      // C1 · GC1: 회사 동기화가 켜져 있으면(개인 동기화가 꺼져 있어도) 곧바로 회사 칸을 올려 서버 회사 사본에서도 지운다
      const cdoc = await readSync(who.subjectHash, 'company').catch(() => null);
      if (cdoc?.enabled === true && sameLogin(who)) {
        await enqueueSync(who, 'company', () => runSync(core, who, 'company')).catch(() => null);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }).finally(release);
  }

  async function unblockTopic(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const topicPath = typeof input?.topicPath === 'string' ? input.topicPath.trim() : '';
      if (!topicPath || topicPath.length > 120) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'topic_unblocked',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { topic_path: topicPath },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function updateConsent(input = {}) {
    const release = beginGuardedMutation(input, 'busy');
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const payload = {};
      if (typeof input?.sensitiveDerivedConsent === 'boolean') payload.sensitive_derived_consent = input.sensitiveDerivedConsent;
      if (typeof input?.destinationId === 'string' && typeof input?.destinationConsented === 'boolean') {
        // CA4 · GA8: 로컬 호스트 · 카드 복사 · 원격 목적지 키(remote_mcp:<label> 또는 remote_mcp:custom:<tokenId>)만 받는다
        const destOk = binder.MCP_HOSTS.some(h => h.id === input.destinationId) || input.destinationId === 'card_copy' || REMOTE_DEST_RE.test(input.destinationId);
        if (!destOk) return { ok: false, code: 'VALUE' };
        payload.destination_id = input.destinationId;
        payload.destination_consented = input.destinationConsented;
      }
      if (core.AGE_STATUSES.includes(input?.ageStatus)) payload.age_status = input.ageStatus;
      if (!Object.keys(payload).length) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        // CB7 · GB2: 사후 미성년 재잠금 상태에서는 일반 동의 토글로 성인 자가 승격 · 원격 목적지 동의를 켤 수 없다.
        // 파기로 원장이 비어도 영속 meta(minor_relocked · age_status)로 판정한다
        const minorLocked = !!(curState.minor_relocked || meta?.minor_relocked || meta?.age_status === 'minor_14_18');
        const remoteOn = typeof payload.destination_id === 'string' && REMOTE_DEST_RE.test(payload.destination_id) && payload.destination_consented === true;
        if (minorLocked && (payload.age_status === 'adult' || remoteOn)) {
          return { error: { ok: false, code: 'ADULT_VERIFICATION_REQUIRED', message: '미성년 보호 재잠금 상태는 본인 인증 소명 전까지 성인으로 변경하거나 원격 연결에 동의할 수 없습니다.' } };
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'consent_updated',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload,
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }).finally(release);
  }

  // GB6/GB8: 실제 pending_under_14_confirm 대기 상태일 때만 실행 + purge===true 시 양 칸 모두 물리 파기!
  async function confirmUnder14(input = {}) {
    const releaseP = beginGuardedMutation({ compartmentId: 'personal' }, 'quarantined');
    const releaseC = beginGuardedMutation({ compartmentId: 'company' }, 'quarantined');
    const release = () => { releaseP(); releaseC(); };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
      if (pMeta?.[META_READ_FAILED] || cMeta?.[META_READ_FAILED]) {
        return { ok: false, code: 'NOT_AVAILABLE' };
      }
      if (!pMeta.pending_under_14_confirm && !cMeta.pending_under_14_confirm) {
        return { ok: false, code: 'NO_PENDING_CONFIRM', message: '진행 중인 연령 보호 확인 요청이 없습니다.' };
      }
      const purge = input?.purge === true;
      // GB1: 확인 표식이 없는 칸을 먼저, 표식이 있는 칸을 나중에 처리한다(두 칸 사이에 앱이 닫혀도 표식이 남은 칸에서 다시 시도할 수 있다)
      const comps = pMeta.pending_under_14_confirm && !cMeta.pending_under_14_confirm ? ['company', 'personal'] : ['personal', 'company'];
      // GA3: 로컬 처리를 마친 칸은 다음 칸 저장이 실패해도 서버 원격 MCP 열쇠를 반드시 폐기한다
      const locallyHandled = [];
      try {
      for (const comp of comps) {
        if (purge) {
          await withFileLock(cLockOf(who.subjectHash, comp), async () => {
            await finalizeWipeLocked(core, who, comp, { requirePending: false, forceBumpEpoch: true, storageFrozenUnder14: true });
          }, { rootBoundary: storeDir });
        } else {
          // Pick wiring r3 GA1: 칸별 저장 실패를 무시하지 않고 즉시 중단해 남은 칸의 확인 표식을 유지한다
          const step = await appendEventsLocked(core, who, comp, ({ curState }) => ({
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_confirmed',
              subject_id: who.id,
              compartment_id: comp,
              wipe_epoch: curState.wipe_epoch,
              payload: { purge: false },
            })],
          }), { allowDuringGuard: true, persistOpts: { allowClearUnder14Confirm: true } });
          if (!step?.ok) return step;
          await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === comp);
        }
        locallyHandled.push(comp);
      }
      } finally {
        // CB4 · GB1: 두 칸의 로컬 처리를 마친 뒤에 서버 원격 MCP 열쇠를 최선 노력으로 끈다
        // (첫 칸의 원격 폐기를 기다리다 앱이 닫혀도 두 번째 칸의 로컬 처리가 빠지지 않는다)
        for (const comp of locallyHandled) await revokeRemoteTokensBestEffort(who, comp).catch(() => {});
      }
      if (purge) {
        await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true }).catch(() => {});
        for (const comp of ['personal', 'company']) await pushPendingRemoteWipe(who, comp).catch(() => {});
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: true }).finally(release);
  }

  async function dismissUnder14(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'under_14_dismissed',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: {},
        })],
      }), { allowDuringGuard: true, persistOpts: { allowClearUnder14Confirm: true } });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // GB1(P0) / CB7(P2): 생성자 wipeGraceMs만 사용(외부 graceMs 무시) + 타이머 등록 전 sameLogin 재확인 + heldWho 고정 콜백!
  async function requestWipe(input = {}) {
    const release = beginGuardedMutation(input, 'wipePending', { alsoCompany: true });
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const ts = now();
      const grace = Math.max(0, Number(wipeGraceMs) || 0);
      const finalizeAt = new Date((Date.parse(ts) || Date.now()) + grace).toISOString();

      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (curState.pending_wipe) return { error: { ok: false, code: 'WIPE_PENDING' } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'wipe_requested',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch + 1,
            payload: { target_wipe_epoch: curState.wipe_epoch + 1, finalize_at: finalizeAt },
          })],
        };
      }, { allowDuringGuard: true });
      if (!res.ok) return res;

      await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId);
      // B3: 개인 칸 통째 삭제 유예 진입 즉시 회사 칸 연동 사본도 비워 30초 유예 중 회사 칸 발신을 원천 차단!
      if (compartmentId === 'personal') {
        // GB3: 회사 칸만 암호화돼 있고 보호기가 잠시 없어도 평문 개인 칸의 삭제 요청은 실패하지 않는다(회사 사본은 다음 진입에서 정리)
        await syncCompanyFromPersonalLocked(core, who).catch(() => {});
      }

      // GB1(P0) + CB1/GB7: 타이머는 발급 당시 heldWho에 고정해 등록하며, 로그아웃/전환 뒤에도 heldWho 본인 칸만 안전 파기한다
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) clearTimeout(wipeTimers.get(timerKey));
      if (grace > 0) {
        const heldWho = { ...who };
        // 유예가 끝나 도는 파기는 요청한 호출과 따로 선다. 그 순간의 삭제 세대를 새로 잡는다
        const t = guard.outside(() => setTimeout(() => {
          wipeTimers.delete(timerKey);
          void guard.tick({ member: heldWho.id, product: 'motif', compartment: compartmentId }, () => finalizeWipeForHeldAccount(heldWho, compartmentId)).catch(() => {});
        }, grace + 50));
        if (typeof t.unref === 'function') t.unref();
        wipeTimers.set(timerKey, t);
      }

      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      return buildSnapshotFor(core, who, compartmentId);
      // GB3: 삭제 요청은 대상 칸만 암호화 준비를 한다(다른 칸의 보호기 부재가 이 칸의 삭제를 막지 않게)
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: false }).finally(release);
  }

  async function cancelWipe(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) { clearTimeout(wipeTimers.get(timerKey)); wipeTimers.delete(timerKey); }
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (!curState.pending_wipe) return { error: { ok: false, code: 'NO_PENDING_WIPE' } };
        const finMs = Date.parse(curState.pending_wipe.finalize_at);
        if (Number.isFinite(finMs) && (Date.parse(now()) || Date.now()) >= finMs) {
          return { error: { ok: false, code: 'GRACE_EXPIRED' } };
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'wipe_cancelled',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {},
          })],
        };
      }, { allowDuringGuard: true, persistOpts: { allowClearPendingWipe: true } });
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state?.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // CB1: pending_wipe가 실제 있을 때만 물리 파기!
  async function finalizeWipe(input = {}) {
    const release = beginGuardedMutation(input, 'wipePending', { alsoCompany: true });
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) { clearTimeout(wipeTimers.get(timerKey)); wipeTimers.delete(timerKey); }
      const res = await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        return finalizeWipeLocked(core, who, compartmentId, { requirePending: true });
      }, { rootBoundary: storeDir });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        // GB2: 회사 칸 정리 오류가 개인 칸 원격 파기 전송을 막지 않는다(표식이 남아 다음 진입에서 다시 정리)
        try { await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true }); } catch { /* 다음 진입에서 다시 */ }
      }
      // CA1 · GA1: 확정 파기는 곧바로 원격 /wipe로 전파한다(실패하면 남겨 두고 다음 동기화에서 먼저 보낸다)
      const remoteWipe = await pushPendingRemoteWipe(who, compartmentId);
      // GB1: 로컬 파기와 회사 사본 정리가 끝났으므로 wipePending 가드를 먼저 내린 뒤 회사 칸 동기화로 서버 회사 사본을 곧바로 지운다
      release();
      if (compartmentId === 'personal') await kickCompanyResyncAfterPersonalWipe(core, who).catch(() => null);
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return snap?.ok === false ? snap : { ...snap, remote_wipe: remoteWipe };
      // GB3: 확정 파기도 대상 칸만 암호화 준비를 한다
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: false }).finally(release);
  }

  async function setCompanySync(input = {}) {
    const enabled = input?.enabled === true;
    return runAuthorized(async ({ core, who }) => {
      const res = await appendEventsLocked(core, who, 'personal', ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'company_sync_toggled',
          subject_id: who.id,
          compartment_id: 'personal',
          wipe_epoch: curState.wipe_epoch,
          payload: { enabled },
        })],
      }));
      if (!res.ok) return res;
      await syncCompanyFromPersonalLocked(core, who);
      return buildSnapshotFor(core, who, activeCompartment);
    }, { compartmentId: 'personal', mutate: true });
  }

  async function previewBrief(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const intentEnum = input?.intentEnum;
      const taskSummary = typeof input?.taskSummary === 'string' ? input.taskSummary.slice(0, 600) : '';
      const destinationId = typeof input?.destinationId === 'string' ? input.destinationId : 'card_copy';
      if (!core.PACKET_INTENTS.includes(intentEnum)) return { ok: false, code: 'INVALID_INTENT' };

      await maybeAutoFinalizeAllCompartments(core, who);
      // GB3 · B6: meta · 원장 · 패킷을 한 칸 잠금 안에서 읽고, 삭제 유예 · 파기 진행 · 연령 보호 격리면 본문을 읽지 않고 빈 보호 응답을 준다
      const read = await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        const m = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
        if (m.wipe_in_progress || m.pending_wipe || m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm) return { meta: m, guarded: true };
        return {
          meta: m,
          guarded: false,
          events: await readEvents(who.subjectHash, compartmentId),
          packets: await readDoc(who.subjectHash, compartmentId, 'packets', null),
        };
      }, { rootBoundary: storeDir });
      if (read.guarded) {
        const wiping = !!(read.meta.wipe_in_progress || read.meta.pending_wipe);
        const blocked = wiping
          ? { ok: true, blocked_wiped: true, caution_mode: false, items: [], message: '통째 삭제가 진행 중이라 개인화 정보를 전달하지 않습니다.' }
          : { ok: true, blocked_quarantined: true, caution_mode: false, items: [], message: '연령 보호 격리 상태라 개인화 정보를 전달하지 않습니다.' };
        return { ok: true, brief: blocked, card_text: core.formatBriefCard(blocked) };
      }
      const meta = read.meta;
      const events = read.events;
      const ts = now();
      const state = core.foldLedger(events, {
        subjectId: who.id,
        compartmentId,
        initialAgeStatus: meta.age_status || who.initialAgeStatus,
        trialTier: meta.trial_tier || 'T1',
        now: ts,
      });
      if (meta.pending_wipe) state.pending_wipe = meta.pending_wipe;
      if (meta.storage_frozen_under_14) state.storage_frozen_under_14 = true;
      if (meta.access_quarantined) state.access_quarantined = true;
      // B2: 연령 확인 대기 · 미성년 재잠금도 브리프 판정에 그대로 넘긴다
      if (meta.pending_under_14_confirm) state.pending_under_14_confirm = true;
      if (meta.minor_relocked || meta.age_status === 'minor_14_18') state.minor_relocked = true;
      const compiledPackets = read.packets;

      const brief = await core.egressBrief({
        state,
        compiledPackets,
        intentEnum,
        taskSummary,
        channel: 'mcp',
        destinationId,
        trialTier: state.trial_tier,
        allowSensitiveRaw30m: false,
        classifier,
        now: ts,
      });
      return { ok: true, brief, card_text: core.formatBriefCard(brief) };
    }, { compartmentId: input?.compartmentId });
  }

  // GB12/CB6/GB4: 호스트별 직렬화 큐로 동시 연결·재발급 경합 차단 + 새 토큰 선스테이징 후 성공 뒤에만 이전 토큰 폐기!
  // GB11: 설정 파일을 쓴 뒤 그사이 키 회전 등으로 새 토큰이 폐기됐으면 다시 발급해 쓰고, 끝내 안 되면 죽은 토큰으로 성공을 돌려주지 않는다.
  async function bindMcp(input = {}) {
    const hostId = input?.hostId;
    if (!binder.MCP_HOSTS.some(h => h.id === hostId)) return { ok: false, code: 'UNKNOWN_HOST' };
    return enqueueHostOp(hostId, () => runAuthorized(async ({ core, who, compartmentId }) => {
      let bound = null;
      let tokenId = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
        if (meta.pending_wipe || meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) {
          return { ok: false, code: 'UNDER_14_QUARANTINED' };
        }

        // 칸 잠금 아래에서 지금 키링의 current 키로 래핑해, 키 회전과 겹쳐도 옛 키가 토큰에 실리지 않게 한다
        const staged = await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
          // GB1: 잠금을 잡은 뒤 meta를 다시 읽는다. 바깥 확인과 잠금 사이에 삭제 요청 · 파기 · 연령 보호가 켜졌으면 토큰을 만들지 않는다
          const lockedMeta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
          if (lockedMeta.pending_wipe || lockedMeta.wipe_in_progress) return { blocked: { ok: false, code: 'WIPE_PENDING' } };
          if (lockedMeta.access_quarantined || lockedMeta.storage_frozen_under_14 || lockedMeta.pending_under_14_confirm) {
            return { blocked: { ok: false, code: 'UNDER_14_QUARANTINED' } };
          }
          // GA18: 잠금을 기다리는 사이 계정이 바뀌었으면 이전 계정 토큰을 만들지 않는다
          if (!sameLogin(who)) return { blocked: { ok: false, code: 'AUTH_CHANGED' } };
          // P1-3: 밀린 DEK 회전(rekey_due)을 먼저 마쳐 새 토큰이 옛 키를 래핑하는 경합을 원천 차단한다
          if (encryptionOn) await completePendingRekeyLocked(who.subjectHash, compartmentId);
          const ring = encryptionOn ? await keyringFor(who.subjectHash, compartmentId) : null;
          return stageHostToken(who, compartmentId, hostId, lockedMeta.wipe_epoch, ring ? ring.current : null);
        }, { rootBoundary: storeDir });
        if (staged.blocked) return staged.blocked;
        tokenId = staged.tokenId;
        try {
          bound = await binder.bindMcpHost({
            hostId,
            nodeExecutable,
            packaged,
            serverScriptPath,
            storeDir,
            token: staged.rawToken,
            envOpts,
            resourcesPath,
            motifNodeSha256,
          });
        } catch (err) {
          await revokeTokens(t => t.token_id === tokenId);
          return { ok: false, code: err?.code || 'BIND_FAILED', message: '외부 AI 연결 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
        }
        if (!bound?.ok) {
          await revokeTokens(t => t.token_id === tokenId);
          return bound || { ok: false, code: 'BIND_FAILED' };
        }
        if (!sameLogin(who)) {
          await revokeTokens(t => t.token_id === tokenId);
          return { ok: false, code: 'AUTH_CHANGED' };
        }
        // GC2: 새 토큰이 아직 살아 있는지 확인과 이전 토큰 폐기를 같은 전역 잠금 안에서 한 번에 한다.
        // 설정을 쓰는 사이 rotateEncryptionKey가 새 토큰을 폐기했으면 이전 토큰을 건드리지 않고 다시 발급한다
        const liveId = tokenId;
        const committed = await revokeTokens(
          t => t.subject_hash === who.subjectHash && t.host_id === hostId && t.token_id !== liveId,
          { reason: 'ROTATED', precondition: doc => (doc.tokens || []).some(t => t && t.token_id === liveId && !t.revoked_at) },
        );
        if (!committed?.aborted) break;
        bound = null;
      }
      if (!bound) return { ok: false, code: 'CONCURRENT_MODIFICATION', message: '연결하는 동안 암호화 키가 바뀌었습니다. 다시 연결해 주세요.' };
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return { ...snap, bound_host: hostId, bound_file: bound.fileLabel };
    }, { compartmentId: input?.compartmentId, mutate: true }));
  }

  // GB11/GB4: 호스트별 직렬화 큐 안에서 해당 호스트의 모든 칸 토큰 일괄 폐기!
  // GB12: 마지막 로컬 AI 연결이 풀린 칸은 DEK를 자동으로 새로 발급해, 연결 중 DEK를 읽은 외부 프로세스가 이후 기억을 열 수 없게 한다.
  async function unbindMcp(input = {}) {
    const hostId = input?.hostId;
    if (!binder.MCP_HOSTS.some(h => h.id === hostId)) return { ok: false, code: 'UNKNOWN_HOST' };
    return enqueueHostOp(hostId, () => runAuthorized(async ({ core, who, compartmentId }) => {
      // P1-3: 폐기는 rekey_due 표식만 남기고, 설정 파일을 먼저 정리한 뒤 칸 잠금 안에서 회전을 마친다(실패는 그대로 올린다)
      const { orphaned } = await revokeTokens(t => t.subject_hash === who.subjectHash && t.host_id === hostId, { reason: 'UNBOUND', completeRekey: false });
      const unbound = await binder.unbindMcpHost({ hostId, envOpts });
      for (const pair of orphaned) {
        await withFileLock(cLockOf(pair.subjectHash, pair.compartmentId), () => completePendingRekeyLocked(pair.subjectHash, pair.compartmentId), { rootBoundary: storeDir });
      }
      if (!unbound.ok) return unbound;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }));
  }

  async function recordCopiedCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'card_copied',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: {},
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // ── 3단계 Pillar 1: 5단계 선제적 촉매(설계서 2절 · 5-1절) ──────────────────────
  // 모든 촉매 쓰기는 appendEventsLocked(칸 잠금 + 계정 일치 + 보호 가드) 안에서만 원장을 바꾼다.
  const CATALYST_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
  const CATALYST_BRANCH_RE = /^[A-Za-z0-9._:-]{1,40}$/;
  const CATALYST_EDIT_KEEP = 10; // 한 초안당 본문을 그대로 남기는 최근 수정 사건 수
  const CATALYST_GUARD_CODES = new Set(['WIPE_PENDING', 'UNDER_14_QUARANTINED']);
  const catalystActive = p => !!p && (p.status === 'proposed' || p.status === 'accepted' || p.status === 'drafted');
  const catalystGuardedMeta = m => !!(m && (m.pending_wipe || m.wipe_in_progress || m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm));

  // 보호 상태 거절은 촉매 화면에서 한 코드(MOTIF_LOCKED)로 보여 준다
  function catalystLockedCode(res) {
    return res && res.ok === false && CATALYST_GUARD_CODES.has(res.code) ? { ok: false, code: 'MOTIF_LOCKED' } : res;
  }

  // 클라우드 동기화가 켜져 있으면 촉매 사건도 '올릴 것 있음'으로 표시한다.
  // CA8: appendEventsLocked의 칸 잠금 안에서만 부른다(잠금을 다시 잡지 않고, 실패를 삼키지 않는다)
  async function markCatalystSyncDirtyLocked(who, compartmentId) {
    const sdoc = await readSync(who.subjectHash, compartmentId);
    if (sdoc?.enabled !== true) return;
    await updateSyncLocked(who.subjectHash, compartmentId, d => {
      if (d.enabled === true) {
        d.last_synced_memory_version = null;
        if (d.status === 'synced' || d.status === 'off') d.status = 'dirty';
      }
      return d;
    });
  }

  function catalystEvent(core, who, compartmentId, curState, kind, payload) {
    return core.createEvent({
      id: `ev-${randomUUID().slice(0, 12)}`,
      ts: now(),
      kind,
      subject_id: who.id,
      compartment_id: compartmentId,
      sensitivity_tag: compartmentId === 'company' ? 'work_strength' : 'daily_taste',
      wipe_epoch: curState.wipe_epoch,
      // A7 · GA2: payload가 지워져도 연쇄 파기를 따라가는 불투명 ID 메타(사용자 글 0바이트)
      ref_proposal_id: typeof payload?.proposal_id === 'string' ? payload.proposal_id : null,
      ref_draft_id: typeof payload?.draft_id === 'string' ? payload.draft_id : null,
      payload,
    });
  }

  async function finishCatalyst(core, who, compartmentId, res, extra = null) {
    if (!res.ok) return catalystLockedCode(res);
    const snap = await buildSnapshotFor(core, who, compartmentId);
    return extra && snap?.ok !== false ? { ...snap, catalyst_result: extra } : snap;
  }

  async function isCatalystE2eLocked(who, compartmentId) {
    const sdoc = await readSync(who.subjectHash, compartmentId).catch(() => null);
    return sdoc?.status === 'e2e_passphrase_required';
  }

  async function generateCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const maxCount = input?.maxCount === 1 || input?.maxCount === 2 ? input.maxCount : core.CATALYST_WEEKLY_CAP;
      // E2E 잠금(복구 암호 입력 대기) 칸은 촉매 변경을 모두 막는다(fail-closed)
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const gen = core.generateCatalystProposals({
          state: curState,
          now: now(),
          maxCount,
          idGen: () => `cat-${randomUUID().slice(0, 18)}`,
        });
        if (gen.blocked_reason === 'guarded') return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        outcome = {
          generated: gen.proposals.length,
          blocked_reason: gen.blocked_reason || null,
          weekly_cap_reached: gen.weekly_cap_reached === true,
          remaining_slots: gen.remaining_slots,
        };
        if (!gen.proposals.length) return { error: { ok: true, noop: true } };
        return {
          append: gen.proposals.map(p => catalystEvent(core, who, compartmentId, curState, 'catalyst_proposed', {
            proposal_id: p.proposal_id,
            template_id: p.template_id,
            intent_enum: p.intent_enum,
            title: p.title,
            reason_line: p.reason_line,
            source_event_ids: [...p.source_event_ids],
            branches: p.branches,
            estimated_time_min: p.estimated_time_min,
            estimated_cost_note: p.estimated_cost_note,
            done_criteria: p.done_criteria,
          })),
        };
      }, { markSyncDirty: true });
      // 새 제안 0건(상한 · 근거 없음)은 원장을 바꾸지 않고 현재 화면과 사유만 돌려준다
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      return finishCatalyst(core, who, compartmentId, res, outcome);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function acceptCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const branchId = typeof input?.branchId === 'string' ? input.branchId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_BRANCH_RE.test(branchId)) return { ok: false, code: 'VALUE' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ events, curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        if (!catalystActive(proposal)) return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (!Array.isArray(proposal.branches) || !proposal.branches.some(b => b?.branch_id === branchId)) {
          return { error: { ok: false, code: 'BRANCH_NOT_FOUND' } };
        }
        // 같은 갈래 초안이 이미 있으면 다시 만들지 않는다(두 번 눌러도 퍼널이 부풀지 않게)
        // GA18: 금지선이 나중에 추가된 제안은 기존 초안이 있어도 reused: true로 재사용하지 않고 차단한다
        const existing = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId && d.branch_id === branchId);
        if (existing) {
          if (core.isProposalBlockedByForbid(proposal, curState)) {
            return { error: { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' } };
          }
          outcome = { accepted: true, draft_generated: true, draft_id: existing.draft_id, reused: true };
          return { error: { ok: true, noop: true } };
        }
        // A10: 같은 (proposal_id, branch_id) 수락이 이미 원장에 있으면(초안 생성 실패 뒤 재시도) 수락을 다시 붙이지 않는다
        const alreadyAccepted = events.some(ev => ev && ev.kind === 'catalyst_accepted' && ev.purged !== true && ev.payload
          && ev.payload.proposal_id === proposalId && ev.payload.branch_id === branchId);
        const accepted = alreadyAccepted ? null : catalystEvent(core, who, compartmentId, curState, 'catalyst_accepted', {
          proposal_id: proposal.proposal_id,
          template_id: proposal.template_id,
          branch_id: branchId,
        });
        const draft = core.buildPrebuiltDraft({
          proposal,
          branchId,
          state: curState,
          now: now(),
          idGen: () => `draft-${randomUUID().slice(0, 18)}`,
        });
        // 수락은 기록하되 초안 생성이 실패하면 draft_generated를 남기지 않는다(퍼널에서 수락과 초안 생성을 따로 센다)
        if (!draft || draft.ok !== true) {
          outcome = { accepted: true, draft_generated: false, code: draft?.code || 'DRAFT_GENERATION_FAILED' };
          return accepted ? { append: [accepted] } : { error: { ok: true, noop: true } };
        }
        outcome = { accepted: true, draft_generated: true, draft_id: draft.draft_id, ...(alreadyAccepted ? { accept_reused: true } : {}) };
        return {
          append: [...(accepted ? [accepted] : []), catalystEvent(core, who, compartmentId, curState, 'catalyst_draft_generated', {
            proposal_id: proposal.proposal_id,
            branch_id: branchId,
            draft_id: draft.draft_id,
            draft_title: draft.title,
            draft_text: draft.body_text,
          })],
        };
      }, { markSyncDirty: true });
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        if (snap?.ok !== false && outcome && outcome.draft_generated === false) {
          return { ...snap, catalyst_result: outcome, ok: false, code: 'DRAFT_GENERATION_FAILED' };
        }
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      const out = await finishCatalyst(core, who, compartmentId, res, outcome);
      if (out?.ok !== false && outcome && outcome.draft_generated === false) {
        return { ...out, ok: false, code: 'DRAFT_GENERATION_FAILED' };
      }
      return out;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function editCatalystDraft(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const draftId = typeof input?.draftId === 'string' ? input.draftId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_ID_RE.test(draftId) || typeof input?.editedText !== 'string') return { ok: false, code: 'VALUE' };
      if ([...input.editedText].length > core.CATALYST_DRAFT_MAX_CHARS) return { ok: false, code: 'DRAFT_TOO_LONG' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      let outcome = null;
      const res = await appendEventsLocked(core, who, compartmentId, ({ events, curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        // GA3: 두 기기 동시 초안 병합 시 보조 ID(alias_draft_ids)로 들어온 요청도 정본 초안으로 이어 준다
        const draft = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId
          && (d.draft_id === draftId || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(draftId))));
        if (!draft || !proposal || proposal.status === 'dismissed') return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (draft.used) return { error: { ok: false, code: 'DRAFT_ALREADY_USED' } };
        const canonicalDraftId = draft.draft_id;
        const knownDraftIds = new Set([canonicalDraftId, ...(Array.isArray(draft.alias_draft_ids) ? draft.alias_draft_ids : [])]);
        const valid = core.validateCatalystDraftEdit({
          editedText: input.editedText,
          trialTier: meta.trial_tier || curState.trial_tier || 'T1',
          ageStatus: curState.age_status,
        });
        if (!valid.ok) return { error: { ok: false, code: valid.code } };
        if (valid.text === draft.text) {
          outcome = { edited: false, unchanged: true };
          return { error: { ok: true, noop: true } };
        }
        const metrics = core.computeDraftEditMetrics(draft.original_text, valid.text);
        outcome = { edited: true, edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio };
        const edited = catalystEvent(core, who, compartmentId, curState, 'catalyst_draft_edited', {
          proposal_id: proposalId,
          draft_id: canonicalDraftId,
          edited_text: valid.text,
          edit_distance: metrics.edit_distance,
          edit_ratio: metrics.edit_ratio,
        });
        // 같은 초안의 수정 사건이 10건을 넘으면 오래된 중간 본문은 메타와 비율만 남기고 압축한다
        const prior = events.filter(ev => ev && ev.kind === 'catalyst_draft_edited' && ev.purged !== true
          && ev.payload && knownDraftIds.has(ev.payload.draft_id) && typeof ev.payload.edited_text === 'string');
        const overflow = prior.length + 1 - CATALYST_EDIT_KEEP;
        if (overflow <= 0) return { append: [edited] };
        const compressIds = new Set(prior.slice(0, overflow).map(ev => ev.id));
        const nextEvents = events.map(ev => {
          if (!ev || !compressIds.has(ev.id)) return ev;
          const p = ev.payload;
          return {
            ...ev,
            payload: {
              proposal_id: p.proposal_id,
              draft_id: p.draft_id,
              edit_distance: p.edit_distance,
              edit_ratio: p.edit_ratio,
              compressed: true,
            },
          };
        });
        nextEvents.push(edited);
        return { nextEvents };
      }, { markSyncDirty: true });
      if (res?.ok === true && res.noop === true) {
        const snap = await buildSnapshotFor(core, who, compartmentId);
        return snap?.ok === false ? snap : { ...snap, catalyst_result: outcome };
      }
      return finishCatalyst(core, who, compartmentId, res, outcome);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function markCatalystUsed(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      const draftId = typeof input?.draftId === 'string' ? input.draftId : '';
      if (!CATALYST_ID_RE.test(proposalId) || !CATALYST_ID_RE.test(draftId)) return { ok: false, code: 'VALUE' };
      // 사람이 직접 확인했다는 명시 표시 없이는 실제 사용을 기록하지 않는다
      if (input?.humanConfirmed !== true) return { ok: false, code: 'HUMAN_CONFIRM_REQUIRED' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        // GA3: 보조 ID(alias_draft_ids)도 정본 초안으로 찾아 기록한다
        const draft = curState.catalyst.active_drafts.find(d => d.proposal_id === proposalId
          && (d.draft_id === draftId || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(draftId))));
        if (!draft || !proposal || proposal.status === 'dismissed') return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        if (draft.used || proposal.status === 'used') return { error: { ok: false, code: 'DRAFT_ALREADY_USED' } };
        return {
          append: [catalystEvent(core, who, compartmentId, curState, 'catalyst_used', {
            proposal_id: proposalId,
            draft_id: draft.draft_id,
            human_confirmed: true,
          })],
        };
      }, { markSyncDirty: true });
      return finishCatalyst(core, who, compartmentId, res, { used: true });
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function dismissCatalyst(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId : '';
      if (!CATALYST_ID_RE.test(proposalId)) return { ok: false, code: 'VALUE' };
      if (input?.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 160)) return { ok: false, code: 'VALUE' };
      const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
      if ([...reason].length > 160) return { ok: false, code: 'VALUE' };
      if (await isCatalystE2eLocked(who, compartmentId)) return { ok: false, code: 'E2E_MODE_LOCKED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        if (catalystGuardedMeta(meta) || core.isCatalystGuarded(curState)) return { error: { ok: false, code: 'MOTIF_LOCKED' } };
        const trialTier = meta.trial_tier || curState.trial_tier || 'T1';
        if (reason && trialTier !== 'T2' && core.HEALTH_SENSITIVE_RAW_RE.test(reason)) {
          return { error: { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' } };
        }
        const proposal = curState.catalyst.proposals.find(p => p.proposal_id === proposalId);
        if (!catalystActive(proposal)) return { error: { ok: false, code: 'PROPOSAL_NOT_FOUND' } };
        return {
          append: [catalystEvent(core, who, compartmentId, curState, 'catalyst_dismissed', {
            proposal_id: proposalId,
            template_id: proposal.template_id,
            reason,
          })],
        };
      }, { markSyncDirty: true });
      return finishCatalyst(core, who, compartmentId, res, { dismissed: true });
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // ── 2단계: 서버 정본 동기화(설계서 2-3절) ─────────────────────────────────────
  const SAFE_REMOTE_ID = /^[A-Za-z0-9._:@-]{1,160}$/;

  function enqueueSync(who, compartmentId, fn) {
    const key = `${who.subjectHash}:${compartmentId}`;
    const prev = syncChains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(async () => {
      syncingNow.add(key);
      try { return await fn(); } finally { syncingNow.delete(key); }
    });
    syncChains.set(key, next);
    next.catch(() => {}).finally(() => { if (syncChains.get(key) === next) syncChains.delete(key); });
    if (typeof onSyncEnqueued === 'function') { try { onSyncEnqueued(compartmentId); } catch { /* ignore */ } }
    return next;
  }

  async function failSync(who, compartmentId, code) {
    const safe = typeof code === 'string' && code ? code : 'NETWORK';
    if (!['AUTH_CHANGED', 'ACCOUNT_CHANGED', 'WIPE_PENDING', 'SYNC_DISABLED'].includes(safe)) {
      await updateSync(who.subjectHash, compartmentId, doc => {
        // C2: 꺼진 칸(원격 파기만 보내는 중)은 'off'와 last_error=null을 그대로 둔다
        if (doc.enabled === true) {
          doc.status = safe === 'E2E_PASSPHRASE_REQUIRED' ? 'e2e_passphrase_required' : 'error';
          doc.last_error = safe;
        }
        if (safe === 'E2E_PASSPHRASE_REQUIRED') {
          // Carbon B6: 원격이 종단간 봉인이면 이 기기도 봉인 모드로 표시하고 원격 MCP 목록을 비운다
          doc.mode = 'client_sealed';
          doc.remote_tokens = [];
        }
        return doc;
      }).catch(() => {});
    }
    return { ok: false, code: safe };
  }

  // CB1: 원격 파기 예약이 남아 있으면 동기화 꺼짐 여부와 무관하게 백그라운드로 다시 보낸다(짧은 간격 반복은 막는다)
  function kickPendingRemoteWipes(who) {
    if (!who) return;
    // GB1: 앞서 실패한 개인 칸 로컬 파기 뒤 회사 칸 재동기화도 함께 다시 시도한다
    void loadMotifCore().then(core => kickCompanyResyncAfterPersonalWipe(core, who)).catch(() => {});
    for (const comp of VALID_COMPARTMENTS) {
      const key = `${who.subjectHash}:${comp}`;
      const nowMs = Date.now();
      if (syncingNow.has(key) || (remoteWipeRetryAt.get(key) || 0) > nowMs) continue;
      void (async () => {
        const doc = await readSync(who.subjectHash, comp);
        if (!doc.pending_remote_wipe) return;
        remoteWipeRetryAt.set(key, nowMs + REMOTE_WIPE_RETRY_MS);
        const r = await enqueueSync(who, comp, async () => {
          const meta = await readMeta(who.subjectHash, comp, who.initialAgeStatus);
          if (meta.pending_wipe || meta.wipe_in_progress || !sameLogin(who)) return { ok: true, skipped: true };
          return pushPendingRemoteWipe(who, comp);
        });
        if (r?.ok && !r.skipped && sameLogin(who)) { try { onChanged(); } catch { /* ignore */ } }
      })().catch(() => {});
    }
  }

  // CB4: 서버 원격 MCP 열쇠 일괄 폐기(최선 노력). 동기화한 적이 없으면 서버에 열쇠가 있을 수 없다.
  async function revokeRemoteTokensBestEffort(who, compartmentId) {
    try {
      const doc = await readSync(who.subjectHash, compartmentId);
      // GC8: 일괄 폐기가 시작되면 진행 중인 발급 결과를 기록하지 않는다
      bumpRemoteRevokeSeq(who.subjectHash, compartmentId);
      if (!syncEverUsed(doc)) return { ok: true, skipped: true };
      bumpRemoteTokenSeq(who.subjectHash, compartmentId);
      const res = await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, all: true });
      bumpRemoteTokenSeq(who.subjectHash, compartmentId);
      bumpRemoteRevokeSeq(who.subjectHash, compartmentId);
      if (res.ok) await updateSync(who.subjectHash, compartmentId, d => { d.remote_tokens = []; return d; });
      return res.ok ? { ok: true } : { ok: false, code: res.code };
    } catch {
      return { ok: false, code: 'NETWORK' };
    }
  }

  // Fable F1: 서버 정본 원격 MCP 목록으로 sync.json의 remote_tokens를 맞춘다(다른 기기의 발급 · 폐기 반영)
  async function refreshRemoteTokensFromServer(who, compartmentId) {
    const doc = await readSync(who.subjectHash, compartmentId);
    if (doc.mode !== 'server_encrypted') return { ok: true, skipped: true };
    const seqKey = `${who.subjectHash}:${compartmentId}`;
    const startSeq = remoteTokenSeq.get(seqKey) || 0;
    const res = await syncClient.manageRemoteMcpToken(who, { action: 'list', compartmentId });
    if (!res.ok) return { ok: false, code: res.code };
    // GC7: 목록을 받는 사이 발급 · 폐기가 있었으면 늦게 온 목록으로 덮어쓰지 않는다
    if ((remoteTokenSeq.get(seqKey) || 0) !== startSeq) return { ok: true, skipped: true, stale: true };
    await updateSync(who.subjectHash, compartmentId, d => {
      if ((remoteTokenSeq.get(seqKey) || 0) !== startSeq) return d;
      if (d.mode === 'server_encrypted') {
        d.remote_tokens = (Array.isArray(res.result?.items) ? res.result.items : []).map(publicRemoteItem).filter(Boolean).slice(0, 5);
      }
      return d;
    });
    return { ok: true };
  }

  // CA1 · GA1: finalizeWipe가 남긴 파기 ID를 /wipe로 보낸다(멱등 · 판 번호 경합은 현재 판으로 다시 시도)
  // CB2 · Carbon B2: 원격이 그사이 더 높은 에포크로 다시 활성화돼 있으면 보류 파기를 버리지 않고 에포크를 올려 다시 보낸다.
  async function pushPendingRemoteWipe(who, compartmentId) {
    const sh = who.subjectHash;
    const doc = await readSync(sh, compartmentId);
    let pending = doc.pending_remote_wipe;
    if (!pending) return { ok: true, skipped: true };
    let expectedRevision = Number(doc.revision) || 0;
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS + 2; attempt++) {
      const res = await syncClient.wipeCompartment(who, {
        compartmentId,
        expectedRevision,
        targetWipeEpoch: Number(pending.targetWipeEpoch) || 1,
        wipeId: pending.wipeId,
        ...(compartmentId === 'personal' ? { cascadeCompanyFromPersonal: pending.cascadeCompanyFromPersonal !== false } : {}),
      });
      if (res.ok && res.result?.superseded === true) {
        // GC1 · GG1: 이 파기 ID는 이미 반영됐고 그 뒤 칸이 다시 쓰였다. 지금 서버 판 · 파기 ID를 그대로 받고 다음 pull이 최신 세대를 받는다
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          d.last_wipe_id = res.result?.lastWipeId ?? d.last_wipe_id;
          d.revision = Number(res.result?.revision) || d.revision;
          if (d.status === 'error') d.status = d.enabled === true ? 'dirty' : 'off';
          d.last_error = null;
          return d;
        });
        return { ok: true, superseded: true };
      }
      if (res.ok) {
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          d.revision = Number(res.result?.revision) || d.revision;
          d.last_wipe_id = pending.wipeId;
          d.personal_cascade_wipe_ids = Array.isArray(res.result?.personalCascadeWipeIds) ? res.result.personalCascadeWipeIds : d.personal_cascade_wipe_ids;
          if (d.status === 'error') d.status = d.enabled === true ? 'dirty' : 'off';
          d.last_error = null;
          return d;
        });
        // 파기 뒤 새 사건이 머리글 뒤에 오도록 로컬 원장 순서를 맞춘다
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          const events = await readEvents(sh, compartmentId);
          const ordered = wipeHeadersFirst(events);
          if (ordered.some((ev, i) => ev !== events[i])) {
            const core = await loadMotifCore();
            await persistDerivedState(core, who, compartmentId, ordered, await readMeta(sh, compartmentId, who.initialAgeStatus));
          }
        }, { rootBoundary: storeDir }).catch(() => {});
        return { ok: true };
      }
      const cur = res.current;
      if (res.code === 'SYNC_CONFLICT' && cur) { expectedRevision = Number(cur.revision) || 0; continue; }
      if (res.code === 'WIPE_EPOCH_STALE' && cur) {
        // GC2: 서버가 알려 준 지금 상태가 온전하지 않으면 보류 파기를 절대 지우지 않고 다음에 다시 보낸다
        const curEpoch = Number.isSafeInteger(cur.wipeEpoch) && cur.wipeEpoch >= 0 ? cur.wipeEpoch : null;
        const curStatusOk = cur.status === 'empty' || cur.status === 'active' || cur.status === 'wiped';
        // GA17: 판 번호와 파기 ID 계약도 온전해야 보류 파기를 정리한다
        const curRevisionOk = Number.isSafeInteger(cur.revision) && cur.revision >= 0;
        const curWipeIdOk = (cur.status === 'empty' || (curEpoch === 0 && cur.status === 'active'))
          ? true
          : (typeof cur.lastWipeId === 'string' && cur.lastWipeId.length > 0);
        if (curEpoch === null || !curStatusOk || !curRevisionOk || !curWipeIdOk) return failSync(who, compartmentId, 'NETWORK');
        // GC1 · CC1: 같은 파기가 이미 서버에 들어갔으면 그 뒤 다른 기기의 새 기억으로 active가 됐어도 다시 파기하지 않는다
        const same = cur.lastWipeId === pending.wipeId && curEpoch >= Number(pending.targetWipeEpoch || 0);
        // GC1 · GG1: 서버가 이미 같거나 더 높은 세대에서 파기를 마쳤다면(다른 기기가 파기 뒤 새 기억을 올린 상태)
        // 세대를 더 올려 그 새 기억을 지우지 않는다. 보류 파기를 정리하고 다음 pull이 최신 세대를 받게 한다
        const supersededByRemote = curEpoch >= Number(pending.targetWipeEpoch || 0);
        // GC2: 서버 파기가 확인되지 않았는데 활성 칸도 아니면 보류 파기를 지우지 않고 돌려보낸다
        if (!same && !supersededByRemote && cur.status !== 'active') return failSync(who, compartmentId, 'NETWORK');
        if (!same && !supersededByRemote) {
          const fromEpoch = Number(pending.targetWipeEpoch) || 0;
          const nextTarget = Math.max(curEpoch + 1, fromEpoch + 1);
          const core = await loadMotifCore();
          let updated = null;
          await withFileLock(cLockOf(sh, compartmentId), async () => {
            const d = await readSync(sh, compartmentId);
            if (d.pending_remote_wipe?.wipeId !== pending.wipeId) return;
            const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
            if (Number(meta.wipe_epoch) === fromEpoch) await bumpLocalWipeEpochLocked(core, who, compartmentId, fromEpoch, nextTarget);
            // 회사 서버 6회차 정합: 더 높은 에포크로 다시 보낼 때는 같은 wipeId를 재사용하지 않고 새로 발급한다
            const nextWipeId = randomUUID();
            d.pending_remote_wipe = { ...d.pending_remote_wipe, wipeId: nextWipeId, targetWipeEpoch: nextTarget };
            d.last_wipe_id = nextWipeId;
            await writeSync(sh, compartmentId, d);
            updated = d.pending_remote_wipe;
          }, { rootBoundary: storeDir });
          if (!updated) return { ok: true, superseded: true };
          pending = updated;
          expectedRevision = Number(cur.revision) || 0;
          continue;
        }
        // 같은 파기가 이미 들어갔거나 더 새 원격 파기가 있다. 다음 pull이 원격 파기를 이 기기에 적용한다
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          if (same) { d.revision = Number(cur.revision) || d.revision; d.last_wipe_id = pending.wipeId; }
          return d;
        });
        return { ok: true, superseded: !same };
      }
      return failSync(who, compartmentId, res.code);
    }
    return failSync(who, compartmentId, 'SYNC_CONFLICT');
  }

  // GB4: 연쇄 삭제 대기열을 200건씩 나눠 보내야 하면 여러 번 이어서 돌린다. 끝나면 서버 원격 MCP 목록을 받아 온다(Fable F1).
  async function runSync(core, who, compartmentId) {
    let result = null;
    let modeConfirmed = false;
    for (let round = 0; round < MAX_SYNC_ROUNDS; round++) {
      result = await runSyncOnce(core, who, compartmentId);
      if (result?.ok && result.confirmedModeChange === true) modeConfirmed = true;
      if (!result?.ok || !result.moreCascade) break;
    }
    if (result?.ok) {
      delete result.moreCascade;
      await refreshRemoteTokensFromServer(who, compartmentId).catch(() => {});
    }
    // GC4: 앞 회차에서 모드 전환이 서버에 확정됐으면 뒤 회차가 실패해도 그 사실을 함께 돌려줘 오롤백을 막는다
    if (modeConfirmed && result) result = { ...result, modeConfirmed: true };
    return result;
  }

  // pull → (원격 파기 | E2E 확인 | 병합) → push. 충돌(CAS)은 최대 3회 다시 받아 합친다.
  // GA20 · GA2: 원장에 아직 살아 있는(삭제되지 않은) 사건 ID 집합
  function liveLedgerIdsOf(events, tombstones) {
    const tombSet = new Set(tombstones || []);
    const live = new Set();
    for (const e of events || []) {
      if (e && typeof e === 'object' && typeof e.id === 'string' && e.purged !== true && e.payload !== null && !tombSet.has(e.id)) live.add(e.id);
    }
    return live;
  }

  // A10 · GA15: sync.json에 연쇄 삭제 ID를 먼저 적은 직후 원장 교체 전에 강제 종료됐으면, 원장에 아직 살아 있는 ID를 대기열에서 뺀다.
  // 호출자가 개인 칸 잠금을 쥐고 있어야 한다(deleteEvent의 선기록과 같은 잠금이라 경합하지 않는다)
  async function reconcileUncommittedCascadeIdsLocked(core, who) {
    const sh = who.subjectHash;
    const sdoc = await readSync(sh, 'personal');
    const queue = Array.isArray(sdoc.pending_cascade_ids) ? sdoc.pending_cascade_ids : [];
    if (!queue.length) return 0;
    const meta = await readMeta(sh, 'personal', who.initialAgeStatus);
    if (meta.wipe_in_progress) return 0;
    const events = await readEvents(sh, 'personal');
    const view = core.foldLedger(events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind)), {
      subjectId: who.id,
      compartmentId: 'personal',
      initialAgeStatus: meta.age_status || who.initialAgeStatus,
      trialTier: meta.trial_tier || 'T1',
      now: now(),
    });
    const live = liveLedgerIdsOf(events, view.tombstones);
    const uncommitted = queue.filter(id => live.has(id));
    if (!uncommitted.length) return 0;
    await updateSyncLocked(sh, 'personal', d => {
      d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !uncommitted.includes(id));
      return d;
    });
    return uncommitted.length;
  }

  async function runSyncOnce(core, who, compartmentId) {
    const sh = who.subjectHash;
    const meta0 = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const first = await readSync(sh, compartmentId);
    // CA1: 30초 유예 중에는 아무것도 보내지 않는다(원격 파기도, 원장도)
    if (meta0.pending_wipe) return { ok: false, code: first.enabled ? 'WIPE_PENDING' : 'SYNC_DISABLED' };
    // CB1: 확정 파기 예약은 동기화 꺼짐 검사보다 먼저 보낸다
    if (first.pending_remote_wipe) {
      const w = await pushPendingRemoteWipe(who, compartmentId);
      if (!w.ok) return w;
    }
    if (!first.enabled) return { ok: false, code: 'SYNC_DISABLED' };
    if (meta0.storage_frozen_under_14 || meta0.access_quarantined || meta0.pending_under_14_confirm) {
      return { ok: false, code: 'UNDER_14_QUARANTINED' };
    }
    let lastCode = 'SYNC_CONFLICT';
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
      const pulled = await syncClient.pullCompartment(who, compartmentId);
      if (!pulled.ok) return failSync(who, compartmentId, pulled.code);
      const remote = pulled.remote;
      const e2e = encryptionOn ? await loadE2eKeyDoc(sh, compartmentId) : null;
      const remoteEpoch = Number(remote.wipeEpoch) || 0;
      // GC3: 이 회차가 읽기 시작한 시점의 메모리 변경 순번(이후 파기 · 삭제 · 끄기 · 동의 변경이 끼면 보내지 않는다)
      const startMutSeq = syncGuardOf(sh, compartmentId).mutationSeq;

      const step = await withFileLock(cLockOf(sh, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        if (meta.pending_wipe || meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
        // D4 · GD5: GET을 기다리는 사이 연령 격리 · 동결 · 확인 대기가 걸렸으면 원격 병합 · 저장 · 업로드를 하지 않는다
        if (meta.storage_frozen_under_14 || meta.access_quarantined || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        const sdoc = await readSync(sh, compartmentId);
        // GC3: GET /sync를 받는 동안 사용자가 동기화를 껐으면 원격 파기 적용 · 병합을 하지 않고 멈춘다
        if (!sdoc.enabled) return { ok: false, code: 'SYNC_DISABLED' };
        let events = await readEvents(sh, compartmentId);
        const localEpoch = finalizedEpochOf(events);
        const localLastWipeId = sdoc.last_wipe_id ?? null;
        // GB6: 이 회차가 시작된 파기 상태(늦게 온 응답이 새 /wipe를 덮어쓰지 않게)
        const startSig = { pendingWipeId: sdoc.pending_remote_wipe?.wipeId ?? null, lastWipeId: localLastWipeId, wipeEpoch: Number(meta.wipe_epoch) || 0 };
        // GC6: 원격 모드를 기록해 둔다(오프라인 E2E 끄기가 서버 봉인본 가능성을 판단할 때 쓴다)
        if (typeof remote.mode === 'string' && remote.status !== 'empty' && sdoc.remote_mode_seen !== remote.mode) {
          await updateSyncLocked(sh, compartmentId, d => { d.remote_mode_seen = remote.mode; return d; });
          sdoc.remote_mode_seen = remote.mode;
        }

        // C4: 서버와 한 번도 맞춘 적 없는 새 기기에 로컬 기억이 있고 서버가 과거 파기 뒤 활성 칸이면,
        // 원격의 과거 파기로 새 기기의 로컬 기억을 지우지 않고 로컬을 원격 세대 · 파기 ID에 맞춰 합친다
        const neverSynced = !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0 && !sdoc.pending_remote_wipe && !sdoc.sync_attempted;
        const hasLocalMemory = events.some(ev => ev && typeof ev === 'object' && !WIPE_HEADER_KINDS.has(ev.kind) && !LOCAL_ONLY_SYNC_KINDS.has(ev.kind) && ev.purged !== true);
        // D1 · GD1: 원격이 파기 톰스톤(wiped)이거나 로컬과 같은 세대(에포크)여도 파기 ID가 다르면 똑같이 로컬을 원격 세대에 맞춘다
        if (neverSynced && hasLocalMemory && (remote.status === 'active' || remote.status === 'wiped') && remoteEpoch >= 1 &&
          (localEpoch < remoteEpoch || (localEpoch === remoteEpoch && remote.lastWipeId && localLastWipeId !== remote.lastWipeId))) {
          await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
          return { ok: true, action: 'realigned' };
        }

        // GC2: 서버와 한 번도 맞춘 적 없는 칸이 이 기기에서만 파기돼 로컬 에포크가 더 높으면(예: 로컬 2회 파기 뒤 새 기억, 서버는 에포크 1 active)
        // 옛 원격 파기 ID가 다르다는 이유로 원격 파기를 적용하지 않는다. 먼저 로컬 에포크를 서버에 맞춰 새 기억을 지킨다
        const isPreSyncLocalEpoch = !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0 && !sdoc.pending_remote_wipe && localEpoch > remoteEpoch;
        if (isPreSyncLocalEpoch) {
          await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
          return { ok: true, action: 'realigned' };
        }

        // GB2 · CA2: 원격 확정 파기(더 높은 에포크 또는 다른 wipeId)는 E2E 복호화보다 먼저 이 기기에 적용한다(오프라인 사본 부활 0건)
        // GA21: 원격 에포크가 로컬보다 낮으면 wipeId가 달라도 절대 원격 파기를 적용하지 않는다
        if (remote.status !== 'empty' && (remoteEpoch > localEpoch ||
          (remoteEpoch === localEpoch && remoteEpoch > 0 && remote.lastWipeId && localLastWipeId !== remote.lastWipeId))) {
          await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, fromRemote: { wipeId: remote.lastWipeId ?? null, targetEpoch: remoteEpoch } });
          await updateSyncLocked(sh, compartmentId, d => {
            // C1: 파기된 원격 칸의 모드(E2E 봉인)를 보존한다
            d.mode = remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted';
            if (typeof remote.mode === 'string') d.remote_mode_seen = remote.mode;
            d.revision = Number(remote.revision) || 0;
            d.last_wipe_id = remote.lastWipeId ?? null;
            const remoteCascade = Array.isArray(remote.personalCascadeWipeIds) ? remote.personalCascadeWipeIds : [];
            // A1: 원격이 이미 파기된 회사 칸은 서버가 모르는 새 개인 파기 표식이 없을 때만 회사 재동기화 표식을 정리한다
            const localOnlyCascade = (Array.isArray(d.personal_cascade_wipe_ids) ? d.personal_cascade_wipe_ids : []).filter(id => !remoteCascade.includes(id));
            if (compartmentId === 'company' && remote.status === 'wiped' && d.pending_company_resync && localOnlyCascade.length === 0) delete d.pending_company_resync;
            d.personal_cascade_wipe_ids = remoteCascade;
            d.status = 'synced';
            d.last_error = null;
            d.last_synced_at = now();
            d.last_synced_memory_version = 0;
            return d;
          });
          return { ok: true, action: 'remote_wiped' };
        }
        // CB7: 로컬 에포크가 더 높을 때
        if (localEpoch > remoteEpoch) {
          if (!sdoc.pending_remote_wipe && !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0) {
            // 동기화를 켜기 전에 이 기기에서만 파기했다. 서버(다른 PC의 기억)를 지우지 않고 로컬 에포크를 서버에 맞춘다
            await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
            return { ok: true, action: 'realigned' };
          }
          if (!sdoc.pending_remote_wipe) {
            // 서버에 올린 적이 있는 칸의 로컬 확정 파기가 원격에 아직 없다. 로컬 파기를 /wipe로 밀어 올린다
            const wipeId = randomUUID();
            await updateSyncLocked(sh, compartmentId, d => {
              d.pending_remote_wipe = { wipeId, targetWipeEpoch: localEpoch, cascadeCompanyFromPersonal: compartmentId === 'personal' };
              d.last_wipe_id = wipeId;
              return d;
            });
          }
          return { ok: true, action: 'push_local_wipe' };
        }

        // CA12 · GA10: 원격이 종단간 봉인인데 이 PC에 복구 키가 없으면 병합 · 덮어쓰기를 멈춘다
        let remoteBundle = remote.status === 'active' && remote.bundle && typeof remote.bundle === 'object' ? remote.bundle : null;
        let openedWithPrevious = false;
        if (remote.status === 'active' && remote.mode === 'client_sealed') {
          if (typeof remote.clientCiphertext !== 'string') return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          // P1-4: current 키가 안 맞으면 봉인 저장된 previous 키로 열고, 아래에서 current 키로 다시 봉인해 올린다
          const keys = [
            { key: e2e?.key, previous: false },
            { key: e2e?.previous?.key, previous: true },
          ].filter(k => Buffer.isBuffer(k.key));
          if (!keys.length) return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          let opened = false;
          let lastErr = null;
          for (const k of keys) {
            try {
              remoteBundle = motifCrypto.openE2eSyncPayload(remote.clientCiphertext, k.key, { subjectHash: sh, compartmentId, wipeEpoch: remoteEpoch });
              opened = true;
              openedWithPrevious = k.previous;
              break;
            } catch (err) { lastErr = err; }
          }
          if (!opened) return { ok: false, code: lastErr?.code === 'E2E_ENVELOPE_INVALID' ? 'E2E_ENVELOPE_INVALID' : 'E2E_PASSPHRASE_REQUIRED' };
          if (!remoteBundle || typeof remoteBundle !== 'object') remoteBundle = null;
        }

        // GB5(E2E 회사 칸 정합): 서버가 알려 준 개인 칸 삭제 원본의 로컬 회사 칸 사본을 지운다
        // GC5 · C1: 로컬 원장뿐 아니라 받은(복호화한) 원격 꾸러미와 병합 결과에도 적용한다(새 PC가 봉인본을 처음 받을 때도 즉시 제거)
        const deletedSourceIds = compartmentId === 'company' && Array.isArray(remote.personalDeletedSourceEventIds)
          ? remote.personalDeletedSourceEventIds.filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id))
          : [];
        // GA11 · GA23 · GA13: 정리 전 원격 원장을 보존해 두고(재봉인 판단용), 걷어낸 사본 ID와 파생 회사 촉매 사건까지 톰스톤으로 남긴다
        const rawRemoteEvents = Array.isArray(remoteBundle?.events) ? remoteBundle.events : [];
        const cascadePurgedIds = new Set();
        if (deletedSourceIds.length) {
          const localCascade = core.cascadePersonalDeletionToCompany(events, { deletedPersonalEventIds: deletedSourceIds });
          events = localCascade.events;
          for (const id of localCascade.purgedIds || []) cascadePurgedIds.add(id);
          // GA13: 지워진 회사 미러 사본에서 파생된 회사 칸 촉매 사건도 함께 물리 파기 + 톰스톤
          if (localCascade.purgedIds?.length) {
            const localCat = core.collectCascadeCatalystEventIds(events, localCascade.purgedIds);
            if (localCat.length) {
              events = core.stripDeletedPayloads(events, localCat);
              for (const id of localCat) cascadePurgedIds.add(id);
            }
          }
          if (remoteBundle && Array.isArray(remoteBundle.events)) {
            const remoteCascade = core.cascadePersonalDeletionToCompany(remoteBundle.events, { deletedPersonalEventIds: deletedSourceIds });
            for (const id of remoteCascade.purgedIds || []) cascadePurgedIds.add(id);
            let nextRemoteEv = remoteCascade.events;
            if (remoteCascade.purgedIds?.length) {
              const remoteCat = core.collectCascadeCatalystEventIds(nextRemoteEv, remoteCascade.purgedIds);
              if (remoteCat.length) {
                nextRemoteEv = core.stripDeletedPayloads(nextRemoteEv, remoteCat);
                for (const id of remoteCat) cascadePurgedIds.add(id);
              }
            }
            remoteBundle = { ...remoteBundle, events: nextRemoteEv };
          }
        }

        const foldOpts = (ageStatus, ts) => ({ subjectId: who.id, compartmentId, initialAgeStatus: ageStatus || who.initialAgeStatus, trialTier: meta.trial_tier || 'T1', now: ts });
        const localView = core.foldLedger(events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind)), foldOpts(meta.age_status, now()));
        const local = {
          status: 'active',
          compartmentId,
          wipeEpoch: localEpoch,
          lastWipeId: localLastWipeId,
          events,
          meta: {
            subject_id: who.id,
            compartment_id: compartmentId,
            tombstones: localView.tombstones || [],
            age_status: meta.age_status || localView.age_status,
            storage_frozen_under_14: !!meta.storage_frozen_under_14,
            access_quarantined: !!meta.access_quarantined,
            confirm_seq: localView.persona.confirm_seq,
            card_checkpoint_id: localView.persona.card_checkpoint_id,
          },
          personalCascadeWipeIds: Array.isArray(sdoc.personal_cascade_wipe_ids) ? sdoc.personal_cascade_wipe_ids : [],
          ...(Array.isArray(sdoc.personal_cascade_wipe_ids) && sdoc.personal_cascade_wipe_ids.length
            ? { latestCascadeId: sdoc.personal_cascade_wipe_ids.at(-1), latestPersonalCascadeWipeId: sdoc.personal_cascade_wipe_ids.at(-1) }
            : {}),
          ...(Number(sdoc.personal_wipe_epoch) > 0 ? { personalWipeEpoch: Number(sdoc.personal_wipe_epoch) } : {}),
        };
        const remoteBundleCascade = Array.isArray(remoteBundle?.meta?.personal_cascade_wipe_ids) ? remoteBundle.meta.personal_cascade_wipe_ids : [];
        const remoteServerCascade = Array.isArray(remote.personalCascadeWipeIds) ? remote.personalCascadeWipeIds : [];
        const remoteCascadeIds = [...new Set([...remoteBundleCascade, ...remoteServerCascade])];
        const latestRemoteCascadeId = remoteCascadeIds.length ? remoteCascadeIds.at(-1) : null;
        const rawRemoteMeta = remoteBundle?.meta && typeof remoteBundle.meta === 'object' ? remoteBundle.meta : {};
        const serverSafety = remote.safetyFlags && typeof remote.safetyFlags === 'object' ? remote.safetyFlags : null;
        const AGE_RANK_LOCAL = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
        const rankAge = v => (Object.prototype.hasOwnProperty.call(AGE_RANK_LOCAL, v) ? AGE_RANK_LOCAL[v] : -1);
        const mergedRemoteAge = rankAge(serverSafety?.age_status) > rankAge(rawRemoteMeta.age_status)
          ? serverSafety.age_status
          : rawRemoteMeta.age_status;
        const mergedRemoteMeta = serverSafety
          ? {
            ...rawRemoteMeta,
            ...(mergedRemoteAge !== undefined ? { age_status: mergedRemoteAge } : {}),
            ...(rawRemoteMeta.minor_relocked || serverSafety.minor_relocked ? { minor_relocked: true } : {}),
            ...(rawRemoteMeta.storage_frozen_under_14 || serverSafety.storage_frozen_under_14 ? { storage_frozen_under_14: true } : {}),
            ...(rawRemoteMeta.access_quarantined || serverSafety.access_quarantined ? { access_quarantined: true } : {}),
          }
          : rawRemoteMeta;
        const remoteSide = {
          status: remote.status,
          compartmentId,
          wipeEpoch: remoteEpoch,
          lastWipeId: remote.lastWipeId ?? null,
          events: Array.isArray(remoteBundle?.events) ? remoteBundle.events : [],
          meta: mergedRemoteMeta,
          personalCascadeWipeIds: remoteCascadeIds,
          // GA3 · CA6: 개인 칸 파기 에포크와 가장 최근 연쇄 파기 ID를 넘겨 그 뒤에 만든 회사 사본만 보호한다
          personalWipeEpoch: Math.max(Number(remote.personalWipeEpoch) || 0, Number(remoteBundle?.meta?.personal_wipe_epoch) || 0),
          latestCascadeId: latestRemoteCascadeId,
          latestPersonalCascadeWipeId: latestRemoteCascadeId,
          remoteQuarantine: remote.status === 'active' && Array.isArray(remote.remoteQuarantine) ? remote.remoteQuarantine : [],
          confirmSeq: Number(remote.confirmSeq) || 0,
          cardCheckpointId: remote.cardCheckpointId ?? null,
        };
        const m = core.mergeMotifCompartments({ local, remote: remoteSide, now: now() });
        if (m.action === 'apply_remote_wipe') {
          await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, fromRemote: { wipeId: m.wipeId ?? null, targetEpoch: m.targetWipeEpoch } });
          await updateSyncLocked(sh, compartmentId, d => {
            // C1: 파기된 원격 칸의 모드(E2E 봉인)를 보존한다
            d.mode = remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted';
            if (typeof remote.mode === 'string') d.remote_mode_seen = remote.mode;
            d.revision = Number(remote.revision) || 0;
            d.last_wipe_id = m.wipeId ?? null;
            d.personal_cascade_wipe_ids = remoteSide.personalCascadeWipeIds;
            d.status = 'synced';
            d.last_error = null;
            d.last_synced_at = now();
            d.last_synced_memory_version = 0;
            return d;
          });
          return { ok: true, action: 'remote_wiped' };
        }
        if (m.action !== 'merged') return { ok: false, code: 'SYNC_CONFLICT' };
        if (deletedSourceIds.length) {
          const mergedCascade = core.cascadePersonalDeletionToCompany(m.events, { deletedPersonalEventIds: deletedSourceIds });
          m.events = mergedCascade.events;
          for (const id of mergedCascade.purgedIds || []) cascadePurgedIds.add(id);
        }
        if (cascadePurgedIds.size) m.tombstones = [...new Set([...(m.tombstones || []), ...cascadePurgedIds])];

        // GA13 · GA14: 병합 직후 로컬 원장 저장 · 업로드 꾸러미 생성 전에 파생 촉매 사건과 고아 촉매 사건을 즉시 물리 파기한다
        {
          const deadSeed = new Set([...(m.tombstones || []), ...(m.cascade_purged_event_ids || [])]);
          for (const ev of m.events) {
            if (ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string') deadSeed.add(ev.payload.target_event_id);
          }
          const catPurge = new Set(core.collectCascadeCatalystEventIds(m.events, deadSeed));
          // 현재 에포크(마지막 파기 헤더 이후)에 tombstoned/missing 제안이 있으면 활성 catalyst_proposed가 없는 고아 촉매 사건도 정화한다
          let lastWipePos = -1;
          for (let i = 0; i < m.events.length; i++) {
            if (m.events[i] && WIPE_HEADER_KINDS.has(m.events[i].kind)) lastWipePos = i;
          }
          const curEpochEvents = m.events.slice(lastWipePos + 1);
          const presentIds = new Set(curEpochEvents.filter(e => e && typeof e.id === 'string').map(e => e.id));
          const hasDeadProposalOrMissingTombstone = curEpochEvents.some(e => e && e.kind === 'catalyst_proposed' && (e.purged === true || e.payload === null || deadSeed.has(e.id)))
            || [...deadSeed].some(id => !presentIds.has(id));
          if (hasDeadProposalOrMissingTombstone) {
            const liveProposalIds = new Set();
            for (const ev of curEpochEvents) {
              if (!ev || ev.kind !== 'catalyst_proposed' || ev.purged === true || ev.payload === null || deadSeed.has(ev.id) || catPurge.has(ev.id)) continue;
              const pid = ev.payload?.proposal_id || ev.ref_proposal_id;
              if (pid) liveProposalIds.add(pid);
            }
            const childCatKinds = new Set(['catalyst_accepted', 'catalyst_draft_generated', 'catalyst_draft_edited', 'catalyst_used', 'catalyst_dismissed']);
            for (const ev of curEpochEvents) {
              if (!ev || !childCatKinds.has(ev.kind) || ev.purged === true || ev.payload === null) continue;
              const pid = ev.payload?.proposal_id || ev.ref_proposal_id;
              if (pid && !liveProposalIds.has(pid)) catPurge.add(ev.id);
            }
          }
          if (catPurge.size > 0) {
            const purgeArr = [...catPurge];
            m.events = core.stripDeletedPayloads(m.events, purgeArr);
            m.tombstones = [...new Set([...(m.tombstones || []), ...purgeArr])];
            const existingDeletes = new Set(m.events
              .filter(ev => ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string')
              .map(ev => ev.payload.target_event_id));
            const curEpochNum = Math.max(Number(meta?.wipe_epoch) || 0, finalizedEpochOf(m.events));
            for (const tid of purgeArr) {
              if (existingDeletes.has(tid)) continue;
              m.events.push(core.createEvent({
                id: `ev-${randomUUID().slice(0, 12)}`,
                ts: now(),
                kind: 'event_deleted',
                subject_id: who.id,
                compartment_id: compartmentId,
                wipe_epoch: curEpochNum,
                payload: { target_event_id: tid },
              }));
            }
          }
        }

        const nextAge = rankAge(mergedRemoteMeta.age_status) > rankAge(m.age_status || meta.age_status)
          ? mergedRemoteMeta.age_status
          : (m.age_status || meta.age_status);
        const nextMeta = {
          ...meta,
          age_status: nextAge,
          storage_frozen_under_14: !!(meta.storage_frozen_under_14 || m.storage_frozen_under_14 || mergedRemoteMeta.storage_frozen_under_14),
          access_quarantined: !!(meta.access_quarantined || m.access_quarantined || mergedRemoteMeta.access_quarantined),
          // GA14 · sync6 GG1: 병합 결과 및 서버 행 평문 safetyFlags(E2E 봉인 칸 포함)의 미성년 재잠금을 영속화한다
          minor_relocked: !!(meta.minor_relocked || m.minor_relocked || m.meta?.minor_relocked || mergedRemoteMeta.minor_relocked),
        };
        const newlyQuarantined = !meta.access_quarantined && !meta.storage_frozen_under_14 && (nextMeta.access_quarantined || nextMeta.storage_frozen_under_14);
        const persisted = await persistDerivedState(core, who, compartmentId, m.events, nextMeta);
        const wipeEpoch = Math.max(localEpoch, remoteEpoch);

        // 올릴 꾸러미: 기기 안 유예 사건을 뺀 원장 + T1 민감 원사실 스트립(E2E 봉인 전에도 같음 — CA10)
        // GB5 · CB6: 파기된 칸은 비파기 사건에 지금 에포크를 채우고, 파기 머리글을 새 사건보다 앞에 둔다
        let pushEvents = m.events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind));
        if (wipeEpoch > 0) pushEvents = wipeHeadersFirst(stampWipeEpoch(pushEvents, wipeEpoch));
        const ts = now();
        const pushState = core.foldLedger(pushEvents, foldOpts(persisted.meta.age_status, ts));
        const pushPackets = core.compileMicroPackets(pushState, { now: ts, trialTier: pushState.trial_tier, allowSensitiveRaw30m: false });
        const tier = ['T0', 'T1', 'T2'].includes(remote.serverTrialTier) ? remote.serverTrialTier : 'T1';
        const prepared = core.prepareSyncPayload({
          state: pushState,
          events: pushEvents,
          meta: { tombstones: m.tombstones, personal_cascade_wipe_ids: m.personalCascadeWipeIds, minor_relocked: !!persisted.meta.minor_relocked },
          packets: pushPackets,
          effectiveTrialTier: tier,
        });

        // 모드는 이 기기가 명시적으로 바꾸는 중이 아니면 서버 정본을 따른다(다른 기기의 켜기 · 끄기를 조용히 되돌리지 않음 — GA10)
        const wantMode = sdoc.pending_mode_change === 'disable_e2e'
          ? 'server_encrypted'
          : sdoc.pending_mode_change === 'enable_e2e'
            ? 'client_sealed'
            : (remote.status === 'active' || remote.status === 'wiped')
              ? (remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted')
              : (sdoc.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted');
        const acks = remoteSide.remoteQuarantine.map(q => q?.id).filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id)).slice(0, 100);
        // GB4: 대기열 전체를 보관하고 보낼 때만 200건씩 나눈다
        // GA20 · GA2: sync.json에는 적었지만 원장 삭제가 끝나지 않은(아직 살아 있는) 사건은 보내지 않고 대기열에서 뺀다
        const liveLocalIds = compartmentId === 'personal' ? liveLedgerIdsOf(events, localView.tombstones) : new Set();
        const uncommittedCascade = compartmentId === 'personal' ? (sdoc.pending_cascade_ids || []).filter(id => liveLocalIds.has(id)) : [];
        if (uncommittedCascade.length) {
          await updateSyncLocked(sh, compartmentId, d => {
            d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !uncommittedCascade.includes(id));
            return d;
          });
        }
        const cascadeAll = compartmentId === 'personal' ? (sdoc.pending_cascade_ids || []).filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id) && !liveLocalIds.has(id)) : [];
        const cascadeIds = cascadeAll.slice(0, CASCADE_CHUNK);
        const moreCascade = cascadeAll.length > CASCADE_CHUNK;
        const contentEvents = prepared.bundle.events.some(e => !WIPE_HEADER_KINDS.has(e.kind));
        let needsPush;
        if (remote.status === 'active') {
          const tombA = JSON.stringify([...(remoteSide.meta.tombstones || [])].sort());
          const tombB = JSON.stringify([...(prepared.meta.tombstones || [])].sort());
          // GA23: 걷어내기 전 원격 원장과 비교해, 삭제 사본을 지운 것만으로도 서버 봉인본을 다시 올린다
          needsPush = eventSignature(rawRemoteEvents) !== eventSignature(prepared.bundle.events) ||
            tombA !== tombB || remote.mode !== wantMode || acks.length > 0 || cascadeIds.length > 0 || !!sdoc.pending_mode_change ||
            (openedWithPrevious && wantMode === 'client_sealed');
        } else {
          // C3: 파기된 봉인 칸에 끄기 예약이 남아 있으면 내용이 없어도 서버에 disable_e2e를 확정 전송한다
          const wipedSealedDisable = remote.status === 'wiped' && remote.mode === 'client_sealed' && sdoc.pending_mode_change === 'disable_e2e';
          // C2: 빈 칸 · 파기 직후 칸에서도 E2E 켜기 예약은 서버에 client_sealed 전환을 확정 푸시한다
          // C1: 파기된 봉인 칸(본문 없음)에서도 새 솔트 · 키로 봉인 업로드를 확정해 켜기 예약을 정리한다
          const wipedEnableE2e = sdoc.pending_mode_change === 'enable_e2e' &&
            (remote.mode !== 'client_sealed' || (remote.status === 'wiped' && typeof remote.clientCiphertext !== 'string'));
          needsPush = contentEvents || cascadeIds.length > 0 || wipedSealedDisable || wipedEnableE2e;
        }
        const base = {
          ok: true,
          action: 'merged',
          memoryVersion: persisted.state.memory_version,
          // Carbon B5: 병합 전이든 병합 뒤든 회사 연동이 켜져 있었으면 회사 칸 사본을 다시 맞춘다(다른 기기가 끈 경우 즉시 비움)
          companySyncEnabled: compartmentId === 'personal' && (localView.company_sync_enabled === true || persisted.state.company_sync_enabled === true),
          remoteRevision: Number(remote.revision) || 0,
          remoteLastWipeId: remote.lastWipeId ?? null,
          remoteStatus: remote.status,
          remoteMode: remote.mode ?? null,
          cascadeWipeIds: m.personalCascadeWipeIds,
          // GA2 · A1: 이 회차가 시작될 때의 개인 파기 표식 · 회사 재동기화 표식(동기화 도중 새로 생긴 것과 구분한다)
          startCascadeWipeIds: Array.isArray(sdoc.personal_cascade_wipe_ids) ? [...sdoc.personal_cascade_wipe_ids] : [],
          startPendingCompanyResync: sdoc.pending_company_resync === true,
          wantMode,
          previousMode: sdoc.mode,
          pendingModeChange: sdoc.pending_mode_change || null,
          quarantineAdded: m.quarantine_added_ids.length,
          casDropped: m.conflicted_cas_dropped === true,
          startSig: { ...startSig, eventSig: eventSignature(m.events) },
          newlyQuarantined,
          moreCascade,
          openedWithPrevious,
        };
        if (!needsPush) return { ...base, body: null, cascadeIds: [] };

        // CA18 · GA14: 원격 확인 순번보다 낮게 올리지 않고, 같은 순번이면 이미 합친 원격 체크포인트를 그대로 잇는다
        // GB11: 같은 순번에서 이 기기의 개별 삭제 · 유예 취소로 체크포인트가 재발급됐으면 재발급 출처를 함께 밝힌다
        let confirmSeq = Number(pushState.persona.confirm_seq) || 0;
        let cardCheckpointId = pushState.persona.card_checkpoint_id || null;
        let checkpointReissuedFrom = null;
        if (remote.status === 'active' && confirmSeq <= remoteSide.confirmSeq) {
          const remoteCp = remoteSide.cardCheckpointId ?? null;
          const remoteIds = new Set(remoteSide.events.filter(e => e && typeof e === 'object').map(e => e.id));
          const reissued = confirmSeq === remoteSide.confirmSeq && remoteCp && cardCheckpointId && cardCheckpointId !== remoteCp &&
            m.events.some(e => e && (e.kind === 'event_deleted' || e.kind === 'wipe_cancelled') && !remoteIds.has(e.id));
          if (reissued && SAFE_REMOTE_ID.test(String(remoteCp))) {
            checkpointReissuedFrom = remoteCp;
          } else {
            confirmSeq = remoteSide.confirmSeq;
            cardCheckpointId = remoteCp ?? cardCheckpointId;
          }
        }
        if (cardCheckpointId !== null && !SAFE_REMOTE_ID.test(String(cardCheckpointId))) cardCheckpointId = null;
        const body = {
          compartmentId,
          expectedRevision: Number(remote.revision) || 0,
          wipeEpoch,
          basedOnWipeId: remote.lastWipeId ?? null,
          confirmSeq,
          cardCheckpointId,
          ...(checkpointReissuedFrom && cardCheckpointId ? { checkpointReissuedFrom } : {}),
          memoryVersion: Number(pushState.memory_version) || 0,
          mode: wantMode,
          ...(acks.length ? { ackedRemoteQuarantineIds: acks } : {}),
          ...(cascadeIds.length ? { cascadeDeleteSourceEventIds: cascadeIds } : {}),
        };
        // C1: 회사 칸은 어느 모드든(특히 client_sealed) 반영한 개인 파기 표식을 함께 보내 서버의 연쇄 파기 검증(A2 · GA8)과 맞춘다
        if (compartmentId === 'company') {
          const cascadeWipeIds = (Array.isArray(m.personalCascadeWipeIds) ? m.personalCascadeWipeIds : [])
            .filter(id => typeof id === 'string' && UUID_RE.test(id)).slice(-CASCADE_CHUNK);
          if (cascadeWipeIds.length) body.basedOnPersonalCascadeWipeIds = cascadeWipeIds;
        }
        if (sdoc.pending_mode_change && ((sdoc.pending_mode_change === 'enable_e2e') === (wantMode === 'client_sealed'))) {
          body.explicitModeChange = sdoc.pending_mode_change;
        }
        if (wantMode === 'client_sealed') {
          if (!e2e) return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          body.clientCiphertext = motifCrypto.sealE2eSyncPayload(prepared.bundle, e2e.key, e2e.salt, { subjectHash: sh, compartmentId, wipeEpoch });
        } else {
          body.bundle = prepared.bundle;
        }
        return { ...base, body, cascadeIds };
      }, { rootBoundary: storeDir });

      if (!step.ok) return failSync(who, compartmentId, step.code);
      if (step.action === 'remote_wiped') {
        // CA5: 개인 칸 원격 파기는 이 기기 회사 칸 연동 사본까지 personal → company 순서로 즉시 지운다
        if (compartmentId === 'personal') await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true });
        // D3 · GD6: 모드 전환(E2E 켜기 · 끄기) 예약이 남아 있으면 여기서 끝내지 않고 다음 회차에서 서버에 확정 전송한다
        const afterWipe = await readSync(sh, compartmentId);
        if (remote.status === 'wiped' && !afterWipe.pending_mode_change) return { ok: true, action: 'remote_wiped' };
        continue; // 파기 뒤 새 원장으로 다시 활성화된 원격은 다음 회차에 합친다(E2E면 그때 복구 암호를 확인한다)
      }
      if (step.action === 'realigned') continue;
      if (step.action === 'push_local_wipe') {
        const w = await pushPendingRemoteWipe(who, compartmentId);
        if (!w.ok) return w;
        continue;
      }
      if (step.companySyncEnabled) await syncCompanyFromPersonalLocked(core, who);
      if (step.newlyQuarantined) await revokeRemoteTokensBestEffort(who, compartmentId);

      let pushedRevision = step.remoteRevision;
      if (step.body) {
        // GB8: 받아 합치는 동안 사용자가 동기화를 껐으면 올리지 않는다
        const live = await readSync(sh, compartmentId);
        if (!live.enabled) return { ok: false, code: 'SYNC_DISABLED' };
        // GC4: POST 직전에도 칸 상태를 다시 본다(삭제 유예 · 파기 진행 · 연령 보호가 그사이 켜졌으면 올리지 않는다)
        const liveMeta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        if (liveMeta.pending_wipe || liveMeta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
        if (liveMeta.access_quarantined || liveMeta.storage_frozen_under_14 || liveMeta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        // GA22 · CA9: 토큰을 기다리는 사이 상태가 바뀔 수 있으니 HTTP 전송 바로 직전에 칸 잠금 안에서 다시 확인한다
        // GA25: 통과하면 sync_attempted를 먼저 영속화한다(첫 업로드 응답이 유실돼도 동기화 이력이 남는다)
        const beforeSend = () => withFileLock(cLockOf(sh, compartmentId), async () => {
          if (!sameLogin(who)) return { ok: false, code: 'ACCOUNT_CHANGED' };
          const gateSync = await readSync(sh, compartmentId);
          if (!gateSync.enabled) return { ok: false, code: 'SYNC_DISABLED' };
          const gateMeta = await readMeta(sh, compartmentId, who.initialAgeStatus);
          if (gateMeta.pending_wipe || gateMeta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
          if (gateMeta.access_quarantined || gateMeta.storage_frozen_under_14 || gateMeta.pending_under_14_confirm) {
            return { ok: false, code: 'UNDER_14_QUARANTINED' };
          }
          // GC3: 꾸러미를 만든 뒤 원장이 바뀌었으면(개별 삭제 등) 삭제된 사건이 서버에 올라가지 않게 멈추고 다시 받는다
          if (eventSignature(await readEvents(sh, compartmentId)) !== step.startSig.eventSig) {
            return { ok: false, code: 'SYNC_CONFLICT', retryable: true };
          }
          if (gateSync.sync_attempted !== true) {
            gateSync.sync_attempted = true;
            await writeSync(sh, compartmentId, gateSync);
          }
          return { ok: true };
        }, { rootBoundary: storeDir });
        // GD2 · GC3: beforeSend가 끝난 직후 fetcher 호출과 같은 동기 틱에서 메모리 플래그를 본다(await 0회)
        const syncGuard = () => {
          const g = syncGuardOf(sh, compartmentId);
          if (g.wipePending > 0) return { ok: false, code: 'WIPE_PENDING' };
          if (g.syncDisabled > 0) return { ok: false, code: 'SYNC_DISABLED' };
          if (g.quarantined > 0) return { ok: false, code: 'UNDER_14_QUARANTINED' };
          if (g.mutationSeq !== startMutSeq || g.busy > 0) return { ok: false, code: 'SYNC_CONFLICT', retryable: true };
          return { ok: true };
        };
        const pushed = await syncClient.pushCompartment(who, step.body, { beforeSend, syncGuard });
        if (!pushed.ok) {
          lastCode = pushed.code;
          if (CAS_RETRY_CODES.has(pushed.code) && attempt < MAX_SYNC_ATTEMPTS - 1) continue;
          const failed = await failSync(who, compartmentId, pushed.code);
          return { ...failed, dispatched: pushed.dispatched === true };
        }
        pushedRevision = Number(pushed.result?.revision) || pushedRevision;
      }
      // GB9: 보낸 것이 없으면 모드 전환 예약을 지우지 않는다(빈 원격에서 E2E 끄기만 예외 — 서버에 봉인본이 없다)
      // A6 · GA11: 이미 server_encrypted로 파기된 원격 칸에 남은 끄기 예약도 정리한다(봉인본이 없다)
      const sentModeChange = step.body?.explicitModeChange ||
        (!step.body && step.pendingModeChange === 'disable_e2e' &&
          (step.remoteStatus === 'empty' || (step.remoteStatus === 'wiped' && step.remoteMode !== 'client_sealed')) ? 'disable_e2e' : null);
      let stale = false;
      await updateSync(sh, compartmentId, async d => {
        // GB6: 그사이 새 /wipe가 생겼으면 늦게 온 이전 /sync 응답으로 덮어쓰지 않는다
        const metaNow = await readMeta(sh, compartmentId, who.initialAgeStatus);
        if ((d.pending_remote_wipe?.wipeId ?? null) !== step.startSig.pendingWipeId ||
          (d.last_wipe_id ?? null) !== step.startSig.lastWipeId ||
          (Number(metaNow.wipe_epoch) || 0) !== step.startSig.wipeEpoch) {
          stale = true;
          return d;
        }
        d.revision = pushedRevision;
        d.last_wipe_id = step.remoteLastWipeId ?? d.last_wipe_id;
        // GA2: 동기화 도중 새로 생긴 개인 파기 표식은 덮어쓰지 않고 합쳐 둔다
        const startCascadeSet = new Set(step.startCascadeWipeIds || []);
        const currentCascade = Array.isArray(d.personal_cascade_wipe_ids) ? d.personal_cascade_wipe_ids : [];
        const addedDuringSync = currentCascade.filter(id => !startCascadeSet.has(id));
        d.personal_cascade_wipe_ids = [...new Set([...(Array.isArray(step.cascadeWipeIds) ? step.cascadeWipeIds : []), ...addedDuringSync])];
        d.mode = step.wantMode;
        d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !step.cascadeIds.includes(id));
        if (sentModeChange && d.pending_mode_change === sentModeChange) d.pending_mode_change = null;
        if (step.wantMode === 'client_sealed') d.remote_tokens = [];
        // B6: 수동 syncNow로 회사 칸이 올라가도 회사 사본 재동기화 표식을 정리한다
        // GA2 · A1: 동기화 도중 개인 파기가 새 표식 · 재동기화를 넣었으면 지우지 않는다(다음 재동기화가 반드시 돈다)
        if (compartmentId === 'company' && d.pending_company_resync && addedDuringSync.length === 0 &&
          (step.startPendingCompanyResync || !d.pending_company_resync)) delete d.pending_company_resync;
        // GD8: 응답을 기다리는 사이 사용자가 동기화를 껐으면 '동기화됨'으로 되돌리지 않는다
        d.status = d.enabled === true ? 'synced' : 'off';
        d.last_error = null;
        d.last_synced_at = now();
        d.last_synced_memory_version = step.memoryVersion;
        return d;
      });
      if (stale) continue;
      // P1-4: 새 키로 다시 봉인한 본이 서버에 확정됐거나(또는 원격이 이미 새 키였으면) 그때서야 previous를 지운다
      // A6 · GA11: 실제 푸시했거나 활성 원격 봉인본을 새 키로 연 것을 확인했을 때만 previous를 지운다
      if (e2e?.previous && step.wantMode === 'client_sealed' &&
        (step.body || (step.remoteStatus === 'active' && step.remoteMode === 'client_sealed' && !step.openedWithPrevious))) {
        await dropE2ePreviousKey(sh, compartmentId, e2e.kid);
      }
      if (sentModeChange === 'disable_e2e' || (step.previousMode === 'client_sealed' && step.wantMode === 'server_encrypted')) {
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          // GC5: 그사이 다시 켜기를 예약했거나 봉인 모드로 돌아갔으면 키 캐시를 지우지 않는다
          const latest = await readSync(sh, compartmentId);
          if (latest.mode === 'client_sealed' || latest.pending_mode_change === 'enable_e2e') return;
          await motifCrypto.deleteE2eKeyCache(cDirOf(sh, compartmentId), storeDir);
        }, { rootBoundary: storeDir });
      }
      return {
        ok: true,
        confirmedModeChange: !!sentModeChange,
        action: step.body ? 'pushed' : 'up_to_date',
        revision: pushedRevision,
        mode: step.wantMode,
        quarantine_received: step.quarantineAdded,
        cas_dropped: step.casDropped,
        moreCascade: step.moreCascade && step.cascadeIds.length > 0,
      };
    }
    return failSync(who, compartmentId, lastCode);
  }

  function withSyncResult(snap, result) {
    if (!snap || snap.ok === false) return snap;
    if (!result) return snap;
    return result.ok ? { ...snap, sync_result: result } : { ...snap, ok: false, code: result.code, sync_result: result };
  }

  async function setCloudSync(input = {}) {
    if (typeof input?.enabled !== 'boolean') return { ok: false, code: 'VALUE' };
    const release = input.enabled ? () => {} : beginGuardedMutation(input, 'syncDisabled');
    // GC5: 끄기는 진입 즉시(await 전) 끄기 순번을 올려, 진행 중인 E2E 잠금 해제 · 원격 열쇠 발급이 enabled를 되살리지 못하게 한다
    if (!input.enabled) {
      const who0 = login();
      if (who0) {
        const comp0 = input?.compartmentId && VALID_COMPARTMENTS.has(input.compartmentId) ? input.compartmentId : activeCompartment;
        syncGuardOf(who0.subjectHash, comp0).syncDisableSeq += 1;
      }
    }
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!input.enabled) syncGuardOf(who.subjectHash, compartmentId).syncDisableSeq += 1;
      await updateSync(who.subjectHash, compartmentId, d => {
        d.enabled = input.enabled;
        d.status = input.enabled ? (d.status === 'off' ? 'dirty' : d.status) : 'off';
        if (!input.enabled) d.last_error = null;
        return d;
      });
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }).finally(release);
  }

  async function syncNow(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const result = await enqueueSync(who, compartmentId, () => runSync(core, who, compartmentId));
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), result);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function reencryptWithRingLocked(sh, compartmentId, ring) {
    const dir = cDirOf(sh, compartmentId);
    for (const fileKind of Object.keys(ENC_FILE_NAMES)) {
      const raw = await readRawFile(path.join(dir, ENC_FILE_NAMES[fileKind]));
      if (raw === null) continue;
      const plain = motifCrypto.isEncryptedContent(raw)
        ? motifCrypto.decryptMotifContent(raw, ring, encCtx(sh, compartmentId, fileKind)).plaintext
        : raw;
      await writePlain(sh, compartmentId, fileKind, plain, ring);
    }
  }

  // GA1: 앞선 회전이 커밋 전에 멈춰 있으면 그 회전부터 마저 끝낸 뒤 새 키로 다시 회전한다(칸 잠금 안에서 호출)
  async function rotateCompartmentKeyLocked(sh, compartmentId) {
    const dir = cDirOf(sh, compartmentId);
    let ring = await motifCrypto.beginKeyRotation(dir, protector, storeDir);
    if (ring.resumed) {
      await reencryptWithRingLocked(sh, compartmentId, ring);
      await motifCrypto.commitKeyRotation(dir, protector, storeDir);
      ring = await motifCrypto.beginKeyRotation(dir, protector, storeDir);
    }
    await reencryptWithRingLocked(sh, compartmentId, ring);
    return motifCrypto.commitKeyRotation(dir, protector, storeDir);
  }

  // CA9 · GA3: 새 키를 current로 먼저 저장 → 세 파일 재암호화 → 옛 키 파기. 기존 로컬 MCP 토큰은 먼저 폐기한다.
  async function rotateEncryptionKey(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      const sh = who.subjectHash;
      const res = await withFileLock(cLockOf(sh, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId, { reason: 'KEY_ROTATED', heldLock: `${sh}:${compartmentId}` });
        const done = await rotateCompartmentKeyLocked(sh, compartmentId);
        if (await readRekeyDueLocked(sh, compartmentId)) await setRekeyDueLocked(sh, compartmentId, false);
        return { ok: true, kid: done.current.kid };
      }, { rootBoundary: storeDir });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  function passphraseOk(passphrase) {
    return motifCrypto.checkE2ePassphrase(passphrase) === null;
  }

  // CA10 · CA12: 복구 암호로 유도한 키로만 봉인해 올린다. 서버는 client_sealed 전환 때 원격 MCP 열쇠를 모두 폐기한다.
  // GB10 · CB3 · Fable F2: 동기화 이력이 있으면 서버 전환(또는 원격 열쇠 폐기)이 성공한 뒤에만 확정하고, 실패하면 전부 되돌린다.
  // Carbon B3: 원격이 이미 봉인돼 있으면 같은 암호인지 확인하거나, 옛 키로 열어 새 키 · 솔트로 다시 봉인한다.
  async function enableE2eSync(input = {}) {
    const bad = motifCrypto.checkE2ePassphrase(input?.passphrase);
    if (bad) return { ok: false, code: bad };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      // GC5: 키 캐시 저장 · 예약 · runSync · 롤백을 같은 칸의 동기화 큐 안에서 직렬화한다(끄기 · 다른 동기화와 겹치지 않게)
      const outcome = await enqueueSync(who, compartmentId, () => enableE2eQueued(core, who, compartmentId, input.passphrase));
      if (outcome?.early) return outcome.early;
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), outcome?.result ?? null);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // A7 · GA12: 파기 유예 · 파기 진행 · 연령 보호 격리 · 계정 전환 중에는 E2E 키를 저장하거나 원격을 조회하지 않는다
  async function e2eBlockedNow(who, compartmentId) {
    if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (meta.pending_wipe || meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
    // C3: 연령 보호 격리 · 동결 · 확인 대기 중에는 키를 저장하거나 동기화를 켜지 않는다
    if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
    return null;
  }

  async function enableE2eQueued(core, who, compartmentId, passphrase) {
    const early = res => ({ early: res });
    const sh = who.subjectHash;
    const dir = cDirOf(sh, compartmentId);
    const pre = await e2eBlockedNow(who, compartmentId);
    if (pre) return early(pre);
    const sdoc = await readSync(sh, compartmentId);
    // GD2: 서버 동기화가 켜져 있으면(이 기기 판 번호가 0이어도) 다른 기기가 올려 둔 활성 기억이 있을 수 있으니
    // 반드시 enable_e2e로 runSync를 돌려 서버 본문을 봉인 전환하고 기존 원격 MCP 자격을 폐기한다
    const hasHistory = sdoc.enabled === true || syncEverUsed(sdoc) || (Array.isArray(sdoc.remote_tokens) && sdoc.remote_tokens.length > 0);
    // GC7 · FA1: 서버 동기화 이력(또는 원격 열쇠)이 있는데 동기화가 꺼져 있으면 서버 본문(server_encrypted)을 그대로 둔 채
    // 로컬만 봉인 성공으로 확정하지 않는다(로컬 · 서버 불일치 0건). 동기화를 먼저 켜야 한다
    if (hasHistory && !sdoc.enabled) {
      return early({ ok: false, code: 'SYNC_REQUIRED', message: '먼저 서버 동기화를 켠 뒤 종단간 암호화를 켜 주세요.' });
    }
    const prevCache = await loadE2eKeyDoc(sh, compartmentId).catch(() => null);
    const backup = {
      mode: sdoc.mode,
      e2e_salt: sdoc.e2e_salt ?? null,
      pending_mode_change: sdoc.pending_mode_change ?? null,
      remote_tokens: Array.isArray(sdoc.remote_tokens) ? sdoc.remote_tokens : [],
      status: sdoc.status,
    };

    let salt = motifCrypto.newE2eSalt();
    let key = null;
    let rekeyFrom = null;
    if (hasHistory) {
      const pulled = await syncClient.pullCompartment(who, compartmentId);
      if (!pulled.ok) return early({ ok: false, code: pulled.code });
      const remote = pulled.remote;
      if (remote.status === 'active' && remote.mode === 'client_sealed' && typeof remote.clientCiphertext === 'string') {
        let env;
        try { env = motifCrypto.readE2eEnvelope(remote.clientCiphertext); } catch { return early({ ok: false, code: 'E2E_ENVELOPE_INVALID' }); }
        const ctx = { subjectHash: sh, compartmentId, wipeEpoch: Number(remote.wipeEpoch) || 0 };
        let same = null;
        try {
          const k = await motifCrypto.deriveE2eSyncKey(passphrase, env.kdf.salt);
          motifCrypto.openE2eSyncPayload(remote.clientCiphertext, k, ctx);
          same = k;
        } catch { same = null; }
        if (same) {
          key = same;
          salt = env.kdf.salt;
        } else if (prevCache?.key) {
          // 앞선 변경이 아직 서버에 안 올라갔으면 원격은 그 previous 키로 봉인돼 있을 수 있다
          const candidates = [prevCache, prevCache.previous].filter(c => c && Buffer.isBuffer(c.key));
          for (const c of candidates) {
            try { motifCrypto.openE2eSyncPayload(remote.clientCiphertext, c.key, ctx); rekeyFrom = { key: c.key, salt: c.salt }; break; } catch { /* next */ }
          }
          if (!rekeyFrom) return early({ ok: false, code: 'E2E_PASSPHRASE_REQUIRED' });
        } else {
          return early({ ok: false, code: 'E2E_PASSPHRASE_REQUIRED' });
        }
      }
    }
    if (!key) {
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
    }

    // GC8 · C2: 동기화 이력이 있고 기존 키 캐시가 있으면(끄기 예약 disable_e2e 중이어도) 옛 키를 반드시 previous로 함께 봉인한다.
    // 서버에 아직 옛 키 봉인본이 남아 있을 수 있으므로 새 키로 덮어써 잃지 않는다
    let keepPrevious = rekeyFrom;
    if (!keepPrevious && hasHistory && prevCache?.key && Buffer.isBuffer(prevCache.key) && !prevCache.key.equals(key)) {
      keepPrevious = { key: prevCache.key, salt: prevCache.salt };
    }
    const savedKey = await withFileLock(cLockOf(sh, compartmentId), async () => {
      // A7 · GA12: 키 유도 · 원격 조회를 기다리는 사이 파기 · 격리 · 계정 전환이 시작됐으면 키를 저장하지 않는다
      const blocked = await e2eBlockedNow(who, compartmentId);
      if (blocked) return blocked;
      // P1-4: 옛 키를 메모리가 아니라 같은 봉인 파일의 previous로 함께 저장한다(크래시 뒤 재기동해도 원격을 열고 다시 봉인)
      await saveE2eKeyDoc(dir, { key, salt, previous: keepPrevious });
      await updateSyncLocked(sh, compartmentId, d => {
        // Carbon P1: 서버 이력이 있으면 POST /sync가 성공하기 전에는 mode를 미리 바꾸지 않는다(확정은 runSyncOnce가 한다)
        if (hasHistory) {
          d.mode = backup.mode;
        } else {
          d.mode = 'client_sealed';
        }
        // GC2 · C3: 첫 동기화 전에 켜도 enable_e2e 예약을 유지한다. 첫 동기화 때 서버에 이미 server_encrypted 본문이 있어도
        // 이 기기 기억이 평문 bundle로 올라가지 않고 client_sealed 전환으로 확정 푸시된다
        d.pending_mode_change = 'enable_e2e';
        d.e2e_salt = salt;
        if (d.status === 'e2e_passphrase_required') d.status = 'dirty';
        return d;
      });
      // C4: 봉인 전환이 예약되면 진행 중인 원격 열쇠 발급 결과를 기록하지 않는다(서버도 전환 때 열쇠를 모두 폐기한다)
      bumpRemoteRevokeSeq(sh, compartmentId);
      return { ok: true };
    }, { rootBoundary: storeDir });
    if (!savedKey.ok) return early(savedKey);

    const rollback = () => withFileLock(cLockOf(sh, compartmentId), async () => {
      if (prevCache?.key) await saveE2eKeyDoc(dir, { key: prevCache.key, salt: prevCache.salt, previous: prevCache.previous || null });
      else await motifCrypto.deleteE2eKeyCache(dir, storeDir);
      await updateSyncLocked(sh, compartmentId, d => {
        d.mode = backup.mode;
        d.e2e_salt = backup.e2e_salt;
        d.pending_mode_change = backup.pending_mode_change;
        d.remote_tokens = backup.remote_tokens;
        if (d.status === 'e2e_passphrase_required' && backup.status !== 'e2e_passphrase_required') d.status = backup.status === 'off' ? 'off' : 'error';
        return d;
      });
    }, { rootBoundary: storeDir });

    if (!hasHistory) {
      await updateSync(sh, compartmentId, d => { d.remote_tokens = []; return d; });
      return { result: null };
    }
    // 이미 이 칸의 동기화 큐 안이므로 runSync를 직접 부른다(같은 큐에 다시 넣으면 스스로를 기다린다)
    const result = await runSync(core, who, compartmentId);
    if (!result?.ok) {
      const failure = result || { ok: false, code: 'NETWORK' };
      // GC6 · GA24: 요청이 실제로 나간 뒤(dispatched) 응답이 유실됐거나 계정이 바뀐 경우만 서버가 새 키 봉인본을 받았을 수 있다.
      // 그때는 새 키 · previous(옛 키) · pending_mode_change('enable_e2e')를 남겨 다음 동기화가 수렴하게 한다(mode는 아직 그대로라 거짓 '켜짐' 표시 없음).
      // GC4: 앞 회차에서 전환이 이미 서버에 확정됐으면(modeConfirmed) 뒤 회차 실패로 되돌리지 않는다.
      // 전송 전 실패나 서버의 명시적 거절은 전면 롤백한다
      const uncertain = failure.dispatched === true && (failure.code === 'NETWORK' || failure.code === 'ACCOUNT_CHANGED');
      if (!uncertain && failure.modeConfirmed !== true) await rollback();
      return { result: failure };
    }
    bumpRemoteRevokeSeq(sh, compartmentId);
    return { result };
  }

  // GC6 · C5: 서버에 봉인본이 있을 수 있는 칸(판 번호 · 전송 시도 · 복구 암호 요구 · 원격 봉인 확인 이력)
  function maybeSealedOnServer(d) {
    return Number(d.revision) > 0 || d.sync_attempted === true || d.status === 'e2e_passphrase_required' || d.remote_mode_seen === 'client_sealed';
  }

  async function disableE2eSync(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const sh = who.subjectHash;
      // GC5: 예약 · runSync · 키 캐시 삭제를 같은 칸의 동기화 큐 안에서 직렬화한다
      const result = await enqueueSync(who, compartmentId, async () => {
        const sdoc = await readSync(sh, compartmentId);
        if (sdoc.mode !== 'client_sealed' && sdoc.pending_mode_change !== 'disable_e2e' && sdoc.pending_mode_change !== 'enable_e2e') return null;
        if (!sdoc.enabled) {
          await withFileLock(cLockOf(sh, compartmentId), async () => {
            const d = await readSync(sh, compartmentId);
            if (maybeSealedOnServer(d)) {
              // GB10 · Carbon B4 · GC6: 서버에 봉인본이 있을 수 있으니 키 캐시와 client_sealed 표시를 그대로 두고 끄기 예약만 남긴다
              // (다음 동기화가 서버에 반영한 뒤 지운다. 서버 반영 전에는 mode를 미리 server_encrypted로 바꾸지 않는다)
              d.pending_mode_change = 'disable_e2e';
              await writeSync(sh, compartmentId, d);
              return;
            }
            // 서버에 봉인본이 있을 수 없다. 예약을 먼저 남긴 뒤 같은 잠금 안에서 다시 확인하고 키 캐시를 지운다
            d.pending_mode_change = 'disable_e2e';
            await writeSync(sh, compartmentId, d);
            const recheck = await readSync(sh, compartmentId);
            if (recheck.pending_mode_change !== 'disable_e2e') return;
            await motifCrypto.deleteE2eKeyCache(cDirOf(sh, compartmentId), storeDir);
            recheck.mode = 'server_encrypted';
            recheck.pending_mode_change = null;
            await writeSync(sh, compartmentId, recheck);
          }, { rootBoundary: storeDir });
          return null;
        }
        // C3: runSync가 서버 반영을 확정하기 전에는 mode를 바꾸지 않고 끄기 예약만 세운다(확정 뒤 runSync가 mode · 키 캐시를 정리)
        // GC4: 덮기 전 예약을 기억해 두고, 실패하면 켜기 예약(enable_e2e)을 되살린다
        const prevPending = sdoc.pending_mode_change || null;
        await updateSync(sh, compartmentId, d => { d.pending_mode_change = 'disable_e2e'; return d; });
        const r = await runSync(core, who, compartmentId);
        if (!r?.ok && r?.modeConfirmed !== true) {
          // 서버에 끄기를 알리지 못했으면 예약을 거둔다(mode는 처음부터 바꾸지 않았으므로 화면이 거짓으로 '꺼짐'을 보이지 않는다)
          await updateSync(sh, compartmentId, d => {
            if (d.pending_mode_change === 'disable_e2e') d.pending_mode_change = prevPending === 'enable_e2e' ? 'enable_e2e' : null;
            return d;
          });
        }
        return r || { ok: false, code: 'NETWORK' };
      });
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), result);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // 새 기기: 원격 봉투의 솔트로 복구 암호를 검증한 뒤에만 키를 저장하고 곧바로 받아 온다(GA10)
  async function unlockE2eSync(input = {}) {
    if (!passphraseOk(input?.passphrase)) return { ok: false, code: 'E2E_PASSPHRASE_TOO_SHORT' };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      // GA19: 큐에서 기다리는 사이 끝난 동기화 끄기도 놓치지 않도록 끄기 순번을 큐에 넣기 전에 잡는다
      const disableSeqAtStart = syncGuardOf(who.subjectHash, compartmentId).syncDisableSeq;
      // D5 · GD4: 원격 조회 · 키 유도 · 키 캐시 저장 · sync.json 갱신 · runSync를 같은 칸의 동기화 큐 안에서 직렬화한다
      const outcome = await enqueueSync(who, compartmentId, () => unlockE2eQueued(core, who, compartmentId, input.passphrase, disableSeqAtStart));
      if (outcome?.early) return outcome.early;
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), outcome?.result ?? null);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function unlockE2eQueued(core, who, compartmentId, passphrase, disableSeqAtEnqueue) {
    const early = res => ({ early: res });
    const sh = who.subjectHash;
    // GC5 · GA19: 잠금 해제 도중(큐 대기 포함) 동기화가 꺼지면 키를 저장하거나 enabled를 되살리지 않는다
    const disableSeqAtStart = Number.isSafeInteger(disableSeqAtEnqueue) ? disableSeqAtEnqueue : syncGuardOf(sh, compartmentId).syncDisableSeq;
    if (syncGuardOf(sh, compartmentId).syncDisableSeq !== disableSeqAtStart) return early({ ok: false, code: 'SYNC_DISABLED' });
    const blockedNow = () => e2eBlockedNow(who, compartmentId);
    const pre = await blockedNow();
    if (pre) return early(pre);
    const pulled = await syncClient.pullCompartment(who, compartmentId);
    if (!pulled.ok) return early({ ok: false, code: pulled.code });
    const remote = pulled.remote;
    // D2 · GD7: 서버에 봉인본이 없는 파기된 봉인 칸이면 입력한 복구 암호로 새 솔트 · 새 동기화 키를 만들어
    // enable_e2e로 다시 봉인 업로드한다(열 봉인본이 없다고 E2E_NOT_ENABLED로 막지 않는다)
    const wipedSealed = remote.status === 'wiped' && remote.mode === 'client_sealed' && typeof remote.clientCiphertext !== 'string';
    let key;
    let salt;
    if (wipedSealed) {
      salt = motifCrypto.newE2eSalt();
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
    } else {
      if (remote.status !== 'active' || remote.mode !== 'client_sealed' || typeof remote.clientCiphertext !== 'string') {
        return early({ ok: false, code: 'E2E_NOT_ENABLED' });
      }
      let env;
      try { env = motifCrypto.readE2eEnvelope(remote.clientCiphertext); } catch { return early({ ok: false, code: 'E2E_ENVELOPE_INVALID' }); }
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, env.kdf.salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
      try {
        motifCrypto.openE2eSyncPayload(remote.clientCiphertext, key, { subjectHash: sh, compartmentId, wipeEpoch: Number(remote.wipeEpoch) || 0 });
      } catch {
        return early({ ok: false, code: 'E2E_PASSPHRASE_INVALID' });
      }
      salt = env.kdf.salt;
    }
    const saved = await withFileLock(cLockOf(sh, compartmentId), async () => {
      // GD4 · D5: 키 유도를 기다리는 사이 계정 전환 · 삭제 유예 · 확정 파기가 시작됐으면 키를 저장하지 않는다
      const blocked = await blockedNow();
      if (blocked) return blocked;
      if (syncGuardOf(sh, compartmentId).syncDisableSeq !== disableSeqAtStart) return { ok: false, code: 'SYNC_DISABLED' };
      await motifCrypto.saveE2eKeyCache(cDirOf(sh, compartmentId), protector, { key, salt }, storeDir);
      await updateSyncLocked(sh, compartmentId, d => {
        d.enabled = true;
        d.mode = 'client_sealed';
        // GC6: 원격이 봉인 칸임을 기록해 오프라인 E2E 끄기가 서버 봉인본 가능성을 놓치지 않게 한다
        d.remote_mode_seen = 'client_sealed';
        d.e2e_salt = salt;
        d.pending_mode_change = wipedSealed ? 'enable_e2e' : null;
        d.remote_tokens = [];
        if (d.status === 'e2e_passphrase_required' || d.status === 'off') d.status = 'dirty';
        d.last_error = null;
        return d;
      });
      return { ok: true };
    }, { rootBoundary: storeDir });
    if (!saved.ok) return early(saved);
    // 이미 이 칸의 동기화 큐 안이므로 runSync를 직접 부른다(같은 큐에 다시 넣으면 스스로를 기다린다)
    return { result: await runSync(core, who, compartmentId) };
  }

  function publicRemoteItem(item) {
    if (!item || typeof item !== 'object' || typeof item.tokenId !== 'string') return null;
    return {
      tokenId: item.tokenId,
      clientId: typeof item.clientId === 'string' ? item.clientId : null,
      label: REMOTE_LABELS.includes(item.label) ? item.label : 'custom',
      destinationKey: typeof item.destinationKey === 'string' && REMOTE_DEST_RE.test(item.destinationKey) ? item.destinationKey : null,
      createdAt: item.createdAt || null,
      lastUsedAt: item.lastUsedAt || null,
    };
  }

  // CA6 · GA16: 웹 원격 MCP의 OAuth 클라이언트 정보 발급 · 목록 · 끄기(시크릿은 발급 응답에서 한 번만 돌려주고 저장하지 않는다)
  async function manageRemoteMcp(input = {}) {
    const action = input?.action;
    if (!['list', 'issue', 'revoke'].includes(action)) return { ok: false, code: 'VALUE' };
    if (action === 'issue' && !REMOTE_LABELS.includes(input?.label)) return { ok: false, code: 'VALUE' };
    if (action === 'revoke' && input?.all !== true && !(typeof input?.tokenId === 'string' && SAFE_REMOTE_ID.test(input.tokenId))) return { ok: false, code: 'VALUE' };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const sh = who.subjectHash;
      const seqKey = `${sh}:${compartmentId}`;
      const sdoc = await readSync(sh, compartmentId);
      let checkIssueStillAllowedLocked = null;
      let issueSyncGuard = null;
      if (action === 'issue') {
        // A8 · GA13: 봉인 전환(enable_e2e) 예약 중에도 발급하지 않는다
        if (sdoc.mode === 'client_sealed' || sdoc.pending_mode_change === 'enable_e2e') return { ok: false, code: 'E2E_SEALED_LOCAL_ONLY' };
        if (!sdoc.enabled || !(Number(sdoc.revision) > 0)) return { ok: false, code: 'SYNC_REQUIRED' };
        const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        // GB7: 로컬 유예뿐 아니라 아직 서버에 못 보낸 확정 파기가 남아 있어도 발급하지 않는다
        if (meta.pending_wipe || sdoc.pending_remote_wipe) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        // GC7 · GC8 · C4: 발급을 시작한 시점의 파기 세대 · 파기 ID · 폐기 순번 · 끄기 순번을 기억해 두고,
        // 전송 직전과 결과 기록 직전에 그사이 끄기 · 파기 · 격리 · 일괄 폐기 · 봉인 전환이 있었는지 다시 본다
        const startWipeEpoch = Number(meta.wipe_epoch || 0);
        const startLastWipeId = sdoc.last_wipe_id ?? null;
        const revokeSeqAtStart = remoteRevokeSeq.get(seqKey) || 0;
        const disableSeqAtStart = syncGuardOf(sh, compartmentId).syncDisableSeq;
        checkIssueStillAllowedLocked = async () => {
          if (!sameLogin(who)) return 'AUTH_CHANGED';
          const m = await readMeta(sh, compartmentId, who.initialAgeStatus);
          const d = await readSync(sh, compartmentId);
          if (m.pending_wipe || m.wipe_in_progress || d.pending_remote_wipe ||
            Number(m.wipe_epoch || 0) !== startWipeEpoch || (d.last_wipe_id ?? null) !== startLastWipeId) return 'WIPE_PENDING';
          if (m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm) return 'UNDER_14_QUARANTINED';
          if (d.mode === 'client_sealed' || d.pending_mode_change === 'enable_e2e') return 'E2E_SEALED_LOCAL_ONLY';
          if (!d.enabled || syncGuardOf(sh, compartmentId).syncDisableSeq !== disableSeqAtStart) return 'SYNC_REQUIRED';
          if ((remoteRevokeSeq.get(seqKey) || 0) !== revokeSeqAtStart) return 'TOKEN_REVOKED';
          return null;
        };
        issueSyncGuard = () => {
          const g = syncGuardOf(sh, compartmentId);
          if (g.wipePending > 0) return { ok: false, code: 'WIPE_PENDING' };
          if (g.syncDisabled > 0 || g.syncDisableSeq !== disableSeqAtStart) return { ok: false, code: 'SYNC_REQUIRED' };
          if (g.quarantined > 0) return { ok: false, code: 'UNDER_14_QUARANTINED' };
          if ((remoteRevokeSeq.get(seqKey) || 0) !== revokeSeqAtStart) return { ok: false, code: 'TOKEN_REVOKED' };
          return { ok: true };
        };
      }
      const body = action === 'list'
        ? { action, compartmentId }
        : action === 'issue'
          ? { action, compartmentId, label: input.label }
          : { action, compartmentId, ...(input.all === true ? { all: true } : { tokenId: input.tokenId }) };
      if (action !== 'list') bumpRemoteTokenSeq(sh, compartmentId);
      // GA4: 진행 중인 발급을 깨뜨리는 폐기 순번은 일괄 폐기일 때만 올린다(열쇠 하나 폐기는 새 발급과 공존한다)
      if (action === 'revoke' && input.all === true) bumpRemoteRevokeSeq(sh, compartmentId);
      const listSeq = remoteTokenSeq.get(seqKey) || 0;
      const sendOpts = action === 'issue'
        ? {
          // 액세스 토큰을 기다리는 동안 상태가 바뀌었으면 HTTP 전송 자체를 막는다
          beforeSend: () => withFileLock(cLockOf(sh, compartmentId), async () => {
            const code = await checkIssueStillAllowedLocked();
            return code ? { ok: false, code } : { ok: true };
          }, { rootBoundary: storeDir }),
          syncGuard: issueSyncGuard,
        }
        : {};
      const res = await syncClient.manageRemoteMcpToken(who, body, sendOpts);
      if (action !== 'list') bumpRemoteTokenSeq(sh, compartmentId);
      if (action === 'revoke' && input.all === true) bumpRemoteRevokeSeq(sh, compartmentId);
      if (!res.ok) return { ok: false, code: res.code };
      let issued = null;
      let issueBlockedCode = null;
      const recordLocked = async () => {
        // GC7 · GC8 · C4: 결과를 기록하는 같은 칸 잠금 안에서 발급이 아직 유효한지 다시 확인한다
        if (action === 'issue') {
          issueBlockedCode = await checkIssueStillAllowedLocked();
          if (issueBlockedCode) return;
        }
        await updateSyncLocked(sh, compartmentId, d => {
          const items = Array.isArray(d.remote_tokens) ? d.remote_tokens : [];
          if (action === 'list') {
            // GC7 · A8 · GA13: 목록이 발급 · 폐기와 겹쳤는지와 봉인 여부를 기록하는 칸 잠금 안에서 판정한다
            const staleNow = (remoteTokenSeq.get(seqKey) || 0) !== listSeq;
            if (!staleNow && d.mode === 'server_encrypted') d.remote_tokens = (Array.isArray(res.result?.items) ? res.result.items : []).map(publicRemoteItem).filter(Boolean).slice(0, 5);
          } else if (action === 'issue') {
            const tok = res.result?.token;
            const pub = publicRemoteItem(tok);
            if (pub) {
              d.remote_tokens = [...items.filter(i => i.tokenId !== pub.tokenId), pub].slice(-5);
              issued = {
                ...pub,
                clientSecret: typeof tok.clientSecret === 'string' ? tok.clientSecret : null,
                mcpUrl: typeof tok.mcpUrl === 'string' ? tok.mcpUrl : null,
                tokenEndpoint: typeof tok.tokenEndpoint === 'string' ? tok.tokenEndpoint : null,
                resourceMetadataUrl: typeof tok.resourceMetadataUrl === 'string' ? tok.resourceMetadataUrl : null,
              };
            }
          } else {
            const gone = new Set(Array.isArray(res.result?.revoked) ? res.result.revoked : []);
            d.remote_tokens = input.all === true ? [] : items.filter(i => !gone.has(i.tokenId));
          }
          return d;
        });
      };
      await withFileLock(cLockOf(sh, compartmentId), recordLocked, { rootBoundary: storeDir });
      if (issueBlockedCode) {
        // 방금 받은 열쇠는 기록하지 않고 시크릿도 돌려주지 않으며, 서버에서 곧바로 끈다
        const issuedId = res.result?.token?.tokenId;
        if (typeof issuedId === 'string' && SAFE_REMOTE_ID.test(issuedId)) {
          bumpRemoteTokenSeq(sh, compartmentId);
          await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, tokenId: issuedId }).catch(() => null);
          bumpRemoteTokenSeq(sh, compartmentId);
        } else {
          await revokeRemoteTokensBestEffort(who, compartmentId);
        }
        return { ok: false, code: issueBlockedCode };
      }
      const snap = await buildSnapshotFor(core, who, compartmentId);
      // GA20 · GA21: 스냅샷을 만드는 사이 끄기 · 일괄 폐기 · 파기 · 격리 · 봉인 전환이 있었으면 시크릿을 돌려주지 않고 서버에서 끈다
      if (issued) {
        let lateBlockedCode = null;
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          lateBlockedCode = await checkIssueStillAllowedLocked();
          if (!lateBlockedCode) return;
          await updateSyncLocked(sh, compartmentId, d => {
            if (Array.isArray(d.remote_tokens)) d.remote_tokens = d.remote_tokens.filter(i => i?.tokenId !== issued.tokenId);
            return d;
          });
        }, { rootBoundary: storeDir });
        if (lateBlockedCode) {
          bumpRemoteTokenSeq(sh, compartmentId);
          await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, tokenId: issued.tokenId }).catch(() => null);
          bumpRemoteTokenSeq(sh, compartmentId);
          return { ok: false, code: lateBlockedCode };
        }
      }
      if (!snap || snap.ok === false) return snap;
      return issued ? { ...snap, remote_issued: issued } : snap;
    }, { compartmentId: input?.compartmentId, mutate: action !== 'list' });
  }

  /* 앱의 삭제 차례(data-wipe.cjs)가 부른다. 그 회원과 칸의 예약 파기와 기억만 놓고 다른 칸의 동기화는 이어진다.
     기억의 원문과 칸 열쇠는 부를 때마다 파일에서 읽으므로 들고 있는 것은 아래의 표시들뿐이다 */
  function wipeVolatile(scope = {}) {
    if (typeof scope.member !== 'string' || !scope.member || (scope.product != null && scope.product !== 'motif')) return;
    const sh = subjectHashOf(scope.member);
    for (const comp of scope.compartment ? [scope.compartment] : VALID_COMPARTMENTS) {
      const key = `${sh}:${comp}`;
      // 예약된 파기는 그 자리가 통째로 사라지므로 할 일이 없다. 남겨 두면 새로 만든 칸을 파기한다
      if (wipeTimers.has(key)) { clearTimeout(wipeTimers.get(key)); wipeTimers.delete(key); }
      cryptoReady.delete(key); // 새 칸은 새 열쇠를 다시 준비한다
      plainCompartmentsChecked.delete(key);
      remoteWipeRetryAt.delete(key);
      // 진행 중이던 동기화 전송과 원격 열쇠 발급은 지운 칸의 것이므로 결과를 쓰지 않게 순번을 올린다(순번은 줄이지 않는다)
      syncGuardOf(sh, comp).mutationSeq += 1;
      bumpRemoteRevokeSeq(sh, comp);
      bumpRemoteTokenSeq(sh, comp);
      if (activeCompartment === comp && login()?.id === scope.member) activeCompartment = 'personal';
    }
  }

  function dispose() {
    clearWipeTimers();
    clearTimeout(bootSweepTimer);
    if (!bootSweepStarted) resolveBootSweep();
    if (retrySessionTimer) { clearTimeout(retrySessionTimer); retrySessionTimer = null; }
  }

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
