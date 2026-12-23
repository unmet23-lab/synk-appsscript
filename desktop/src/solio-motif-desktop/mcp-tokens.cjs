'use strict';

const fs = require('../write-guard.cjs').fs;
const path = require('node:path');
const binder = require('../solio-motif-binder.cjs');
const motifCrypto = require('../solio-motif-crypto.cjs');
const { randomBytes, randomUUID } = require('node:crypto');
const { atomicWriteFile, readJsonSafe, sha256Hex, withFileLock } = require('../solio-motif-lock.cjs');
const { VALID_COMPARTMENTS, codedError, unlinkIfExists } = require('./storage.cjs');

// P1-3: 파기(새 키로 갈아 끼움)와 키 회전 자체가 일으킨 폐기는 다시 회전하지 않는다
const NO_REKEY_REASONS = new Set(['WIPED', 'KEY_ROTATED']);
const REKEY_SIDECAR = 'rekey-due.json';

function createTokenStore({ host, store }) {
  const { now, storeDir, globalLockPath, tokensPath, encryptionOn, cryptoReady } = host;
  const { cDirOf, cLockOf, rotateCompartmentKeyLocked } = store;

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

  return { revokeTokens, readRekeyDueLocked, setRekeyDueLocked, completePendingRekeyLocked, stageHostToken };
}

function createMcpActions({ host, store, tokens, ledger, session }) {
  const {
    nodeExecutable, packaged, serverScriptPath, now, classifier, resourcesPath, motifNodeSha256,
    storeDir, envOpts, encryptionOn, sameLogin,
  } = host;
  const { cLockOf, keyringFor, readEvents, readDoc, readMeta } = store;
  const { revokeTokens, completePendingRekeyLocked, stageHostToken } = tokens;
  const { maybeAutoFinalizeAllCompartments, buildSnapshotFor } = ledger;
  const { runAuthorized } = session;

  const hostBindQueues = new Map(); // GB4: 호스트별 연결/재발급/해제 직렬화 큐

  function enqueueHostOp(hostId, fn) {
    const prev = hostBindQueues.get(hostId) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    hostBindQueues.set(hostId, next);
    next.finally(() => { if (hostBindQueues.get(hostId) === next) hostBindQueues.delete(hostId); });
    return next;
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

  return { previewBrief, bindMcp, unbindMcp };
}

module.exports = { createTokenStore, createMcpActions, REKEY_SIDECAR };
