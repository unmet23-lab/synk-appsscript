'use strict';

const fs = require('../write-guard.cjs').fs;
const fsp = require('../write-guard.cjs').fsp;
const path = require('node:path');
const motifCrypto = require('../solio-motif-crypto.cjs');
const { setTimeout: delay } = require('node:timers/promises');
const {
  atomicWriteFile, ensureDirSafe, readJsonSafe, sha256Hex, withFileLock,
} = require('../solio-motif-lock.cjs');

const VALID_COMPARTMENTS = new Set(['personal', 'company']);

const ENC_FILE_NAMES = Object.freeze({ ledger: 'ledger.jsonl', state: 'state.json', packets: 'packets.json' });

// 기기 안에서만 의미가 있는 유예 삭제 사건(요청 · 취소)은 서버로 올리지 않는다(CA1: 다른 PC의 wipe_epoch를 올리지 않음)
const LOCAL_ONLY_SYNC_KINDS = new Set(['wipe_requested', 'wipe_cancelled']);
const WIPE_HEADER_KINDS = new Set(['wipe_header', 'wipe_finalized']);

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

function createStorage(host) {
  const { now, storeDir, protector, encryptionOn } = host;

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

  return {
    cDirOf, cLockOf, encCtx, readRawFile, keyringFor, encryptionUpgradeDone, writePlain, readEvents,
    writeEvents, readDoc, readSync, writeSync, updateSyncLocked, updateSync, syncEverUsed,
    realSubjectId, resolveSubjectIdFor, compartmentLooksEncrypted, loadE2eKeyDoc, saveE2eKeyDoc,
    dropE2ePreviousKey, readMeta, persistDerivedState, rotateCompartmentKeyLocked,
  };
}

module.exports = {
  createStorage, VALID_COMPARTMENTS, ENC_FILE_NAMES, codedError, subjectHashOf, unlinkIfExists,
  finalizedEpochOf, wipeFinalizedEpochOf, WIPE_HEADER_KINDS, wipeHeadersFirst, eventSignature,
  LOCAL_ONLY_SYNC_KINDS, stampWipeEpoch, META_READ_FAILED,
};
