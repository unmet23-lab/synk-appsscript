'use strict';

const fs = require('../write-guard.cjs').fs;
const fsp = require('../write-guard.cjs').fsp;
const guard = require('../write-guard.cjs');
const path = require('node:path');
const motifCrypto = require('../solio-motif-crypto.cjs');
const { setTimeout: delay } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const { atomicWriteFile, readJsonSafe, withFileLock } = require('../solio-motif-lock.cjs');
const { VALID_COMPARTMENTS, ENC_FILE_NAMES, codedError, subjectHashOf } = require('./storage.cjs');

function createSyncGuards() {
  // GC3 · GD2: 칸별 메모리 동기 상태. 파기 · 삭제 · 끄기 · 동의 변경 진입 첫 줄(await 전)에 동기적으로 올려
  // 전송 직전 syncGuard가 같은 틱에서 확인하게 한다(queueMicrotask 끼어들기까지 차단)
  const syncGuards = new Map();
  // GC7: 칸별 원격 열쇠 목록 변경 순번(늦게 온 목록 응답이 발급 · 폐기 결과를 덮어쓰지 않게)
  const remoteTokenSeq = new Map();
  const remoteRevokeSeq = new Map();

  function syncGuardOf(subjectHash, compartmentId) {
    const key = `${subjectHash}:${compartmentId}`;
    let g = syncGuards.get(key);
    if (!g) {
      g = { mutationSeq: 0, wipePending: 0, syncDisabled: 0, quarantined: 0, busy: 0, syncDisableSeq: 0 };
      syncGuards.set(key, g);
    }
    return g;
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

  return { remoteTokenSeq, remoteRevokeSeq, syncGuardOf, bumpRemoteRevokeSeq, bumpRemoteTokenSeq };
}

function createSession({ host, store, guards, tokens, wipe, sync, ledger }) {
  const {
    onChanged, now, storeDir, globalLockPath, activeSessionPath, protector, encryptionOn, cryptoReady,
    plainCompartmentsChecked, remoteWipeRetryAt, wipeTimers, login, sameLogin, loadMotifCore,
  } = host;
  const {
    cDirOf, cLockOf, encCtx, readRawFile, keyringFor, encryptionUpgradeDone, writePlain, updateSync,
    realSubjectId, resolveSubjectIdFor, readMeta,
  } = store;
  const { syncGuardOf, bumpRemoteRevokeSeq, bumpRemoteTokenSeq } = guards;
  const { revokeTokens, completePendingRekeyLocked } = tokens;
  const { finalizeWipeLocked, syncCompanyFromPersonalLocked, reconcileUncommittedCascadeIdsLocked } = wipe;
  const { kickPendingRemoteWipes } = sync;
  const {
    resumePendingCompanyCascade, maybeAutoFinalizePendingWipe, maybeAutoFinalizeAllCompartments, buildSnapshotFor,
    appendEventsLocked,
  } = ledger;

  let activeCompartment = 'personal';
  let sessionSyncChain = Promise.resolve();
  let sessionSyncDirty = false;
  let retrySessionTimer = null;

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

  // GA12 · 카본 A7 · CA9: 첫 조회 때 1차 평문을 즉시 SYNK-MOTIF-ENC-1로 승격하고, 멈춘 키 회전(previous 남음)을 끝까지 마친다.
  async function ensureCompartmentCrypto(who, compartmentId) {
    await ensureCompartmentCryptoInner(who, compartmentId);
    // GB5: 개인 · 회사 칸 준비가 끝난 뒤 남은 회사 사본 정리 표식을 마저 처리한다
    if (who && compartmentId === 'company') {
      const meta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      if (meta.wipe_in_progress || Date.parse(meta.pending_wipe?.finalize_at) <= (Date.parse(now()) || Date.now())) {
        await maybeAutoFinalizePendingWipe(await loadMotifCore(), who, 'personal');
      }
      await resumePendingCompanyCascade(who);
    }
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
      const guard = syncGuardOf(sh, comp);
      guard.mutationSeq += 1;
      guard.syncDisableSeq += 1;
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
    beginGuardedMutation, accountChanged, bootSweepDone, flushSession, runAuthorized, snapshot,
    setCompartment, setCompanySync, setCloudSync, wipeVolatile, dispose,
  };
}

module.exports = { createSyncGuards, createSession };
