'use strict';
// SYNK 모티프 공식 stdio JSON-RPC 2.0 MCP 서버.
// Claude 터미널, Claude 데스크톱, Codex, Gemini 터미널이 stdio 프로세스로 실행한다.
// - CA1: 매 호출마다 tokens.json 해시 검증 + active-session.json 현재 솔리오 로그인 계정 일치 대조
// - CA2: relation_philosophy 성인·민감·목적지별 1회 동의 게이트 통과 필수
// - CA3: .motif.lock 교차 프로세스 락 아래 Read-Modify-Write + wipe_epoch 재확인
// - CA11: 공유 rate-limits.json으로 30분 버킷 3건 · KST 일일 10건 통합 레이트 리밋 강제
// - stderr에 사용자 기억 평문 절대 출력 금지(오류 코드만)

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const {
  atomicWriteFile,
  readJsonSafe,
  sha256Hex,
  withFileLock,
} = require('./solio-motif-lock.cjs');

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

function kstDateKey(isoNow) {
  const ms = Date.parse(isoNow) || Date.now();
  const kst = new Date(ms + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function sessionBucketKey(hostId, isoNow, windowMs = 30 * 60 * 1000) {
  const ms = Date.parse(isoNow) || Date.now();
  const bucket = Math.floor(ms / windowMs);
  return `${hostId || 'external'}:${bucket}`;
}

async function readLedgerEvents(ledgerPath) {
  try {
    const raw = await fsp.readFile(ledgerPath, 'utf8');
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* ignore malformed trailing line */ }
    }
    return out;
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeLedgerEvents(ledgerPath, events, rootBoundary) {
  const body = events.map(e => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '');
  await atomicWriteFile(ledgerPath, body, { mode: 0o600, rootBoundary });
}

function createDiskStoreAdapter({ storeDir, rawToken, now = () => new Date().toISOString() }) {
  const rootDir = path.resolve(storeDir);
  const globalLockPath = path.join(rootDir, '.global.lock');
  const tokensPath = path.join(rootDir, 'tokens.json');
  const activeSessionPath = path.join(rootDir, 'active-session.json');

  function compartmentDir(subjectHash, compartmentId) {
    return path.join(rootDir, subjectHash, compartmentId);
  }

  async function authorize() {
    if (!rawToken || typeof rawToken !== 'string') {
      return { ok: false, code: 'MISSING_TOKEN', message: '연결 토큰이 설정되지 않았습니다.' };
    }
    const tokenHash = sha256Hex(rawToken);
    const [tokensDoc, sessionDoc] = await withFileLock(globalLockPath, async () => {
      const t = await readJsonSafe(tokensPath, { tokens: [] }, { strict: true });
      const s = await readJsonSafe(activeSessionPath, null, { strict: true });
      return [t, s];
    }, { rootBoundary: rootDir });

    const matched = (tokensDoc?.tokens || []).find(t => t && !t.revoked_at && t.token_sha256 === tokenHash);
    if (!matched) {
      return { ok: false, code: 'INVALID_OR_REVOKED_TOKEN', message: '유효하지 않거나 폐기된 모티프 연결 토큰입니다. 솔리오에서 다시 연결해 주세요.' };
    }

    // CA1: 현재 활성 솔리오 로그인 계정 대조(로그아웃 또는 다른 계정 로그인 시 즉시 차단!)
    if (!sessionDoc || !sessionDoc.active_subject_hash || sessionDoc.active_subject_hash !== matched.subject_hash) {
      return {
        ok: false,
        code: 'AUTH_SESSION_MISMATCH',
        message: '솔리오에 해당 계정으로 로그인되어 있지 않아 연결을 잠시 멈췄습니다. 로그인 후 다시 이용해 주세요.',
      };
    }

    const cDir = compartmentDir(matched.subject_hash, matched.compartment_id);
    const meta = await readJsonSafe(path.join(cDir, 'meta.json'), null);
    const currentWipeEpoch = Number(meta?.wipe_epoch ?? 0);
    if (currentWipeEpoch !== Number(matched.wipe_epoch)) {
      return { ok: false, code: 'WIPE_EPOCH_MISMATCH', message: '기억이 초기화되어 기존 연결이 만료되었습니다. 솔리오에서 다시 연결해 주세요.' };
    }
    if (meta?.pending_wipe) {
      return { ok: false, code: 'WIPE_PENDING', message: '통째 삭제가 진행 중이라 개인화 정보를 전달하지 않습니다.' };
    }
    if (meta?.access_quarantined || meta?.storage_frozen_under_14 || meta?.pending_under_14_confirm) {
      return { ok: false, code: 'UNDER_14_QUARANTINED', message: '연령 보호 확인 또는 격리 상태라 접근이 제한됩니다.' };
    }

    return {
      ok: true,
      auth: {
        subjectId: matched.subject_id,
        subjectHash: matched.subject_hash,
        compartmentId: matched.compartment_id,
        hostId: matched.host_id,
        wipeEpoch: currentWipeEpoch,
        trialTier: meta?.trial_tier || 'T1',
      },
    };
  }

  async function readState(auth) {
    const core = await loadMotifCore();
    const cDir = compartmentDir(auth.subjectHash, auth.compartmentId);
    const meta = await readJsonSafe(path.join(cDir, 'meta.json'), {});
    const events = await readLedgerEvents(path.join(cDir, 'ledger.jsonl'));
    const state = core.foldLedger(events, {
      subjectId: auth.subjectId,
      compartmentId: auth.compartmentId,
      initialAgeStatus: meta?.age_status || 'unknown',
      trialTier: meta?.trial_tier || 'T1',
      now: now(),
    });
    // meta.json의 최신 불변 통제 상태 동기화
    if (meta?.pending_wipe) state.pending_wipe = meta.pending_wipe;
    if (meta?.storage_frozen_under_14) state.storage_frozen_under_14 = true;
    if (meta?.access_quarantined) state.access_quarantined = true;
    const compiledPackets = await readJsonSafe(path.join(cDir, 'packets.json'), null);
    return { state, compiledPackets };
  }

  async function recordBriefDelivery(auth, info) {
    const cDir = compartmentDir(auth.subjectHash, auth.compartmentId);
    const lockPath = path.join(cDir, '.motif.lock');
    await withFileLock(lockPath, async () => {
      const metaPath = path.join(cDir, 'meta.json');
      const meta = (await readJsonSafe(metaPath, {})) || {};
      if (Number(meta.wipe_epoch ?? 0) !== Number(auth.wipeEpoch) || meta.pending_wipe) return;
      if (!meta.last_delivery_by_host || typeof meta.last_delivery_by_host !== 'object') meta.last_delivery_by_host = {};
      meta.last_delivery_by_host[auth.hostId] = { at: info.at, wipe_epoch: auth.wipeEpoch, intent_enum: info.intent_enum };
      await atomicWriteFile(metaPath, JSON.stringify(meta, null, 2) + '\n', { mode: 0o600, rootBoundary: rootDir });
    }, { rootBoundary: rootDir });
  }

  async function reverifyTokenAndSession(auth) {
    // GB5: 칸 락 획득 직후, 디스크 쓰기 전에 로그인 주체와 토큰 미폐기 상태를 재확인한다!
    const recheck = await authorize();
    if (!recheck.ok || !recheck.auth) return recheck;
    if (recheck.auth.subjectHash !== auth.subjectHash || recheck.auth.compartmentId !== auth.compartmentId || recheck.auth.wipeEpoch !== auth.wipeEpoch) {
      return { ok: false, code: 'AUTH_SESSION_MISMATCH', message: '인증 상태가 변경되어 저장을 중단했습니다.' };
    }
    return { ok: true };
  }

  async function submitQuarantineProposal(auth, { slot_key, claim, evidence, now: ts }) {
    const core = await loadMotifCore();
    const cDir = compartmentDir(auth.subjectHash, auth.compartmentId);
    const lockPath = path.join(cDir, '.motif.lock');

    return withFileLock(lockPath, async () => {
      const stillValid = await reverifyTokenAndSession(auth);
      if (!stillValid.ok) return stillValid;

      const metaPath = path.join(cDir, 'meta.json');
      const meta = (await readJsonSafe(metaPath, {})) || {};
      // CA3/GB7: 락 획득 뒤 wipe_epoch, 유예 상태, 만 14세 미만 확인 대기 모두 재확인!
      if (Number(meta.wipe_epoch ?? 0) !== Number(auth.wipeEpoch) || meta.pending_wipe) {
        return { ok: false, code: 'WIPE_IN_PROGRESS', message: '기억이 삭제 중이거나 초기화되어 제안을 저장할 수 없습니다.' };
      }
      if (meta.storage_frozen_under_14 || meta.access_quarantined || meta.pending_under_14_confirm) {
        return { ok: false, code: 'UNDER_14_QUARANTINED', message: '연령 보호 상태라 제안을 저장할 수 없습니다.' };
      }

      // CA11: 공유 영속 rate-limits.json 검사(30분 버킷 3건 · KST 일일 10건)
      const rlPath = path.join(cDir, 'rate-limits.json');
      const rl = (await readJsonSafe(rlPath, { daily: {}, windows: {}, outcome_ids: [] })) || { daily: {}, windows: {}, outcome_ids: [] };
      const dayKey = kstDateKey(ts);
      const winKey = sessionBucketKey(auth.hostId, ts, core.MCP_RATE_LIMITS.windowMs);
      const usedWin = Number(rl.windows?.[winKey] || 0);
      const usedDay = Number(rl.daily?.[dayKey] || 0);

      if (usedWin >= core.MCP_RATE_LIMITS.perSessionWindow) {
        return { ok: false, code: 'SESSION_RATE_LIMIT', message: '같은 AI에서는 30분 동안 최대 3건까지만 검역소에 제안할 수 있습니다. 잠시 후 다시 시도해 주세요.' };
      }
      if (usedDay >= core.MCP_RATE_LIMITS.perDayKst) {
        return { ok: false, code: 'DAILY_RATE_LIMIT', message: '하루 최대 10건까지만 검역소에 제안할 수 있습니다.' };
      }

      const proposalId = `mcp-prop-${randomUUID().slice(0, 12)}`;
      const ledgerPath = path.join(cDir, 'ledger.jsonl');
      const events = await readLedgerEvents(ledgerPath);
      const ev = core.createEvent({
        id: `ev-${randomUUID().slice(0, 12)}`,
        ts,
        kind: 'quarantine_proposed',
        subject_id: auth.subjectId,
        compartment_id: auth.compartmentId,
        sensitivity_tag: auth.compartmentId === 'company' ? 'work_strength' : 'daily_taste',
        memory_version: Number(meta.memory_version || 0),
        wipe_epoch: auth.wipeEpoch,
        payload: {
          proposal_id: proposalId,
          slot_key,
          claim,
          evidence,
          host_id: auth.hostId,
        },
      });
      events.push(ev);
      await writeLedgerEvents(ledgerPath, events, rootDir);

      rl.windows = rl.windows || {};
      rl.daily = rl.daily || {};
      rl.windows[winKey] = usedWin + 1;
      rl.daily[dayKey] = usedDay + 1;
      await atomicWriteFile(rlPath, JSON.stringify(rl, null, 2) + '\n', { mode: 0o600, rootBoundary: rootDir });

      return {
        ok: true,
        proposal_id: proposalId,
        remaining_session: core.MCP_RATE_LIMITS.perSessionWindow - rl.windows[winKey],
        remaining_day: core.MCP_RATE_LIMITS.perDayKst - rl.daily[dayKey],
      };
    }, { rootBoundary: rootDir });
  }

  async function recordOutcome(auth, { proposal_id, adopted, edit_count, now: ts }) {
    const core = await loadMotifCore();
    const cDir = compartmentDir(auth.subjectHash, auth.compartmentId);
    const lockPath = path.join(cDir, '.motif.lock');

    return withFileLock(lockPath, async () => {
      const stillValid = await reverifyTokenAndSession(auth);
      if (!stillValid.ok) return stillValid;

      const meta = (await readJsonSafe(path.join(cDir, 'meta.json'), {})) || {};
      if (Number(meta.wipe_epoch ?? 0) !== Number(auth.wipeEpoch) || meta.pending_wipe) {
        return { ok: false, code: 'WIPE_IN_PROGRESS', message: '기억이 삭제 중이거나 초기화되었습니다.' };
      }

      const rlPath = path.join(cDir, 'rate-limits.json');
      const rl = (await readJsonSafe(rlPath, { daily: {}, windows: {}, outcome_ids: [] })) || { daily: {}, windows: {}, outcome_ids: [] };
      rl.outcome_ids = Array.isArray(rl.outcome_ids) ? rl.outcome_ids : [];
      if (rl.outcome_ids.includes(proposal_id)) {
        return { ok: true, duplicate: true, recorded_at: ts };
      }

      const ledgerPath = path.join(cDir, 'ledger.jsonl');
      const events = await readLedgerEvents(ledgerPath);
      // GB21: 500건 캐시 밖의 오래된 proposal_id도 원장에서 재확인해 영구 멱등성 보장!
      if (events.some(e => e && e.kind === 'outcome_recorded' && e.payload?.proposal_id === proposal_id)) {
        return { ok: true, duplicate: true, recorded_at: ts };
      }
      events.push(core.createEvent({
        id: `ev-${randomUUID().slice(0, 12)}`,
        ts,
        kind: 'outcome_recorded',
        subject_id: auth.subjectId,
        compartment_id: auth.compartmentId,
        sensitivity_tag: 'work_strength',
        memory_version: Number(meta.memory_version || 0),
        wipe_epoch: auth.wipeEpoch,
        payload: { proposal_id, adopted, edit_count },
      }));
      await writeLedgerEvents(ledgerPath, events, rootDir);

      rl.outcome_ids.push(proposal_id);
      if (rl.outcome_ids.length > 500) rl.outcome_ids = rl.outcome_ids.slice(-500);
      await atomicWriteFile(rlPath, JSON.stringify(rl, null, 2) + '\n', { mode: 0o600, rootBoundary: rootDir });

      return { ok: true, duplicate: false, recorded_at: ts };
    }, { rootBoundary: rootDir });
  }

  return { authorize, reauthorize: authorize, readState, recordBriefDelivery, submitQuarantineProposal, recordOutcome };
}

/**
 * stdio JSON-RPC 2.0 서버 실행(Content-Length 헤더 프레이밍과 newline-delimited JSON 양쪽 자동 지원).
 */
async function startStdioServer({
  storeDir = process.env.SYNK_MOTIF_STORE_DIR,
  rawToken = process.env.SYNK_MOTIF_TOKEN,
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  const core = await loadMotifCore();
  const storeAdapter = createDiskStoreAdapter({ storeDir: storeDir || '', rawToken: rawToken || '' });
  const handler = core.createMotifMcpHandler({ storeAdapter });

  let buffer = Buffer.alloc(0);
  let framingMode = 'auto'; // 'auto' | 'content-length' | 'ndjson'
  let chain = Promise.resolve();

  function sendResponse(obj, useContentLength) {
    if (!obj) return;
    const body = JSON.stringify(obj);
    if (useContentLength) {
      const len = Buffer.byteLength(body, 'utf8');
      stdout.write(`Content-Length: ${len}\r\n\r\n${body}`);
    } else {
      stdout.write(`${body}\n`);
    }
  }

  function enqueueMessage(rawStr, useContentLength) {
    chain = chain.then(async () => {
      let parsed;
      try {
        parsed = JSON.parse(rawStr);
      } catch {
        sendResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, useContentLength);
        return;
      }
      try {
        const res = await handler.handleMessage(parsed);
        if (res) sendResponse(res, useContentLength);
      } catch (err) {
        // 평문 기억을 절대 로그에 찍지 않고 오류 코드만 stderr에 출력
        stderr.write(`[synk-motif-mcp] INTERNAL_ERROR ${err?.code || 'UNKNOWN'}\n`);
        if (parsed?.id !== undefined) {
          sendResponse({ jsonrpc: '2.0', id: parsed.id, error: { code: -32603, message: 'Internal error' } }, useContentLength);
        }
      }
    });
  }

  function pumpBuffer() {
    while (buffer.length > 0) {
      // 선행 공백/빈 줄 제거
      let start = 0;
      while (start < buffer.length && (buffer[start] === 0x0d || buffer[start] === 0x0a || buffer[start] === 0x20 || buffer[start] === 0x09)) {
        start++;
      }
      if (start > 0) buffer = buffer.subarray(start);
      if (buffer.length === 0) break;

      const looksHeader = buffer.slice(0, 15).toString('ascii').toLowerCase().startsWith('content-length:');
      if (framingMode === 'content-length' || (framingMode === 'auto' && looksHeader)) {
        const sepIdx = buffer.indexOf('\r\n\r\n');
        const altSepIdx = sepIdx >= 0 ? sepIdx : buffer.indexOf('\n\n');
        const sepLen = sepIdx >= 0 ? 4 : 2;
        if (altSepIdx < 0) break;

        const headerText = buffer.subarray(0, altSepIdx).toString('ascii');
        const match = headerText.match(/content-length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(altSepIdx + sepLen);
          continue;
        }
        const contentLen = Number(match[1]);
        const bodyStart = altSepIdx + sepLen;
        if (buffer.length < bodyStart + contentLen) break;

        framingMode = 'content-length';
        const bodyStr = buffer.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buffer = buffer.subarray(bodyStart + contentLen);
        enqueueMessage(bodyStr, true);
      } else {
        const nlIdx = buffer.indexOf('\n');
        if (nlIdx < 0) break;
        const lineStr = buffer.subarray(0, nlIdx).toString('utf8').trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (lineStr) {
          framingMode = 'ndjson';
          enqueueMessage(lineStr, false);
        }
      }
    }
  }

  stdin.on('data', chunk => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')]);
    pumpBuffer();
  });

  stdin.on('end', () => {
    // 마지막 줄에 개행이 없는 ndjson 잔여 처리
    const rem = buffer.toString('utf8').trim();
    if (rem && !rem.toLowerCase().startsWith('content-length:')) {
      enqueueMessage(rem, false);
    }
  });
}

if (require.main === module) {
  startStdioServer().catch(err => {
    process.stderr.write(`[synk-motif-mcp] BOOT_ERROR ${err?.code || 'UNKNOWN'}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  createDiskStoreAdapter,
  startStdioServer,
};
