'use strict';
// 솔리오 「내 모티프」 본체 호스트 · 교차 프로세스 락 · 원클릭 바인더 · 실프로세스 stdio MCP E2E 시험.
// Fable 5.2 설계 검토 CA1~CA12 전체 계약을 임시 디렉터리에서만 격리 검증한다(실제 PC 홈 디렉터리 미접촉).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { createDesktopSolioMotif, subjectHashOf } = require('../src/solio-motif-desktop.cjs');
const binder = require('../src/solio-motif-binder.cjs');

async function makeTempEnv() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'synk-motif-test-'));
  const userData = path.join(root, 'userData');
  const homeDir = path.join(root, 'home');
  const appDataDir = path.join(root, 'appData');
  await fsp.mkdir(userData, { recursive: true });
  await fsp.mkdir(homeDir, { recursive: true });
  await fsp.mkdir(appDataDir, { recursive: true });
  return {
    root,
    userData,
    homeDir,
    appDataDir,
    cleanup: () => fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  };
}

// 지우기 유예 시계는 진짜 시간으로 돈다. 기계가 붐비면 다음 줄을 보기도 전에 유예가 끝나 시험이 깨진다(12-24 GitHub).
// 시험이 그 시계를 쥐고 있다가 돌려받은 함수를 불러 울린다. 시계가 안 걸렸으면 null이다.
async function holdWipeTimer(graceMs, run) {
  const real = globalThis.setTimeout;
  let fire = null;
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (!(ms >= graceMs && ms <= graceMs + 1000)) return real(fn, ms, ...rest);
    fire = fn;
    return { unref() {} };
  };
  try { await run(); } finally { globalThis.setTimeout = real; }
  return fire;
}

/**
 * 바인더가 설정 파일에 써 넣은 command / args / env 그대로 자식 프로세스를 스폰해 JSON-RPC 2.0 왕복 수행(CA9).
 */
function spawnMcpClient(entry, { framing = 'ndjson' } = {}) {
  const child = spawn(entry.command, entry.args, {
    env: { ...process.env, ...entry.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let stdoutBuf = Buffer.alloc(0);
  let stderrText = '';
  const pending = new Map();

  child.stderr.on('data', chunk => { stderrText += chunk.toString('utf8'); });

  function dispatchJson(text) {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  }

  child.stdout.on('data', chunk => {
    stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
    while (stdoutBuf.length > 0) {
      if (framing === 'content-length') {
        const idx = stdoutBuf.indexOf('\r\n\r\n');
        if (idx < 0) break;
        const head = stdoutBuf.subarray(0, idx).toString('ascii');
        const m = head.match(/content-length:\s*(\d+)/i);
        if (!m) break;
        const len = Number(m[1]);
        if (stdoutBuf.length < idx + 4 + len) break;
        const body = stdoutBuf.subarray(idx + 4, idx + 4 + len).toString('utf8');
        stdoutBuf = stdoutBuf.subarray(idx + 4 + len);
        dispatchJson(body);
      } else {
        const nl = stdoutBuf.indexOf('\n');
        if (nl < 0) break;
        const line = stdoutBuf.subarray(0, nl).toString('utf8').trim();
        stdoutBuf = stdoutBuf.subarray(nl + 1);
        if (line) dispatchJson(line);
      }
    }
  });

  let nextId = 1;
  function request(method, params = undefined) {
    const id = nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP timeout waiting for ${method} (stderr=${stderrText})`));
      }, 8000);
      pending.set(id, {
        resolve: msg => { clearTimeout(timer); resolve(msg); },
      });
      if (framing === 'content-length') {
        child.stdin.write(`Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`);
      } else {
        child.stdin.write(`${payload}\n`);
      }
    });
  }

  async function close() {
    child.stdin.end();
    await new Promise(resolve => {
      const t = setTimeout(() => { try { child.kill(); } catch {} resolve(); }, 1500);
      child.once('exit', () => { clearTimeout(t); resolve(); });
    });
  }

  return { request, close, getStderr: () => stderrText };
}

test('CA9 binder->real MCP child process E2E (ndjson & Content-Length) + CA2 destination consent + CA1 account switch blocks stale token', async () => {
  const env = await makeTempEnv();
  try {
    let auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-A', is_adult_verified: true } };
    let clockMs = Date.now();
    const motif = createDesktopSolioMotif({
      userData: env.userData,
      homeDir: env.homeDir,
      appDataDir: env.appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
      now: () => new Date(clockMs).toISOString(),
    });

    // 1) Setup category, 1st-layer core, 2nd-layer overlay, adult relation consent
    let snap = await motif.selectCategory({ categoryId: 'work_chief' });
    assert.equal(snap.ok, true);
    assert.equal(snap.active_category_id, 'work_chief');

    await motif.declareCore({ slotKey: 'answer_length', value: '결론 3줄 요약 중심' });
    await motif.declareCore({ slotKey: 'forbid_list', value: '이혼 얘기 금지' });
    await motif.upsertOverlay({ guideDomain: 'work_finance', slotKey: 'industry', value: 'B2B AI 교육 회사' });
    await motif.updateConsent({ sensitiveDerivedConsent: true });
    await motif.upsertOverlay({ guideDomain: 'relation_values', slotKey: 'conflict_pace', value: '하루 식히고 차분히 대화' });

    // Pre-populate existing foreign MCP server in ~/.claude.json and ~/.codex/config.toml to verify preservation (CA8)
    const claudeCfgPath = binder.resolveHostConfigPath('claude_cli', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    await fsp.writeFile(claudeCfgPath, JSON.stringify({ theme: 'dark', mcpServers: { other_tool: { command: 'echo', args: ['hi'] } } }, null, 2));
    const codexCfgPath = binder.resolveHostConfigPath('codex', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    await fsp.mkdir(path.dirname(codexCfgPath), { recursive: true });
    await fsp.writeFile(codexCfgPath, 'model = "gpt-6"\n\n[mcp_servers.other_srv]\ncommand = "echo"\nargs = ["ok"]\n');

    // 2) One-click bind claude_cli & codex
    const bindClaude = await motif.bindMcp({ hostId: 'claude_cli' });
    assert.equal(bindClaude.ok, true);
    assert.equal(bindClaude.hosts.find(h => h.id === 'claude_cli').status, 'connected');
    assert.equal(fs.existsSync(`${claudeCfgPath}.synk-motif.bak`), true, 'CA8 backup created');

    const bindCodex = await motif.bindMcp({ hostId: 'codex' });
    assert.equal(bindCodex.ok, true);
    assert.equal(bindCodex.hosts.find(h => h.id === 'codex').status, 'connected');

    // Verify existing foreign entries untouched
    const claudeJson = JSON.parse(await fsp.readFile(claudeCfgPath, 'utf8'));
    assert.equal(claudeJson.theme, 'dark');
    assert.deepEqual(claudeJson.mcpServers.other_tool, { command: 'echo', args: ['hi'] });
    const claudeEntry = claudeJson.mcpServers.synk_motif;
    assert.equal(claudeEntry.env.SYNK_MOTIF_TOKEN?.length > 10, true, 'CA9 token written');
    assert.equal(claudeEntry.env.ELECTRON_RUN_AS_NODE, undefined, 'CB12 real node runner omits ELECTRON_RUN_AS_NODE');

    const codexBound = await binder.readBoundEntry('codex', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    assert.equal(codexBound.exists, true);
    assert.equal(codexBound.entry.env.SYNK_MOTIF_TOKEN?.length > 10, true);
    const codexRaw = await fsp.readFile(codexCfgPath, 'utf8');
    assert.match(codexRaw, /\[mcp_servers\.other_srv\]/, 'other codex MCP server preserved');

    // 3) Spawn REAL MCP child process from the exact entry written to ~/.claude.json (ndjson)
    const clientA = spawnMcpClient(claudeEntry, { framing: 'ndjson' });
    try {
      const init = await clientA.request('initialize', {});
      assert.equal(init.result.serverInfo.name, 'synk-motif');

      const tools = await clientA.request('tools/list');
      assert.deepEqual(tools.result.tools.map(t => t.name), ['get_motif_brief', 'propose_memory_update', 'record_motif_outcome']);

      const briefRes = await clientA.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'work_biz', task_summary: '고객 견적서 초안 작성' },
      });
      assert.equal(briefRes.result.isError, false);
      const brief = briefRes.result.structuredContent;
      assert.equal(brief.ok, true);
      assert.ok(brief.items.some(i => /결론 3줄/.test(i.text)));
      assert.ok(brief.items.some(i => /B2B AI 교육/.test(i.text)));
      assert.ok(brief.items.every(i => !/이혼/.test(i.text)), 'L2 raw forbid excluded');

      // Status becomes delivered ("최근 작업에 전달됨") after real brief call within 15m window!
      const snapAfterCall = await motif.snapshot();
      const claudeHostAfterCall = snapAfterCall.hosts.find(h => h.id === 'claude_cli');
      assert.equal(claudeHostAfterCall.status, 'delivered');
      assert.equal(claudeHostAfterCall.statusLabel, '최근 작업에 전달됨');

      // GA8/CA9: After 20 minutes without a new delivery, status honestly falls back to 'connected'
      clockMs += 20 * 60 * 1000;
      const snapLater = await motif.snapshot();
      assert.equal(snapLater.hosts.find(h => h.id === 'claude_cli').status, 'connected');
      assert.equal(snapLater.hosts.find(h => h.id === 'claude_cli').statusLabel, '연결됨');

      // CA2: relation_philosophy blocked before per-destination consent
      const relBlocked = await clientA.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'relation_philosophy', task_summary: '관계 대화' },
      });
      assert.equal(relBlocked.result.structuredContent.blocked_consent, true);

      // Grant consent ONLY to claude_cli
      await motif.updateConsent({ destinationId: 'claude_cli', destinationConsented: true });
      const relAllowed = await clientA.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'relation_philosophy', task_summary: '관계 대화' },
      });
      assert.equal(relAllowed.result.structuredContent.blocked_consent, undefined);
      assert.ok(relAllowed.result.structuredContent.items.some(i => /차분히 대화/.test(i.text)));

      // Propose memory update -> lands in quarantine, NOT auto-confirmed!
      const propRes = await clientA.request('tools/call', {
        name: 'propose_memory_update',
        arguments: { slot_key: 'deliverable_style', claim: '표로 비교 정리 선호', evidence: '최근 견적서 수정' },
      });
      assert.equal(propRes.result.isError, false);
      assert.equal(propRes.result.structuredContent.quarantined, true);

      const snapWithQ = await motif.snapshot();
      assert.equal(snapWithQ.quarantine.length, 1);
      assert.equal(snapWithQ.quarantine[0].claim, '표로 비교 정리 선호');

      // Idempotent record_motif_outcome
      const out1 = await clientA.request('tools/call', {
        name: 'record_motif_outcome',
        arguments: { proposal_id: 'run-1', adopted: true, edit_count: 1 },
      });
      assert.equal(out1.result.structuredContent.idempotent_duplicate, false);
      const out2 = await clientA.request('tools/call', {
        name: 'record_motif_outcome',
        arguments: { proposal_id: 'run-1', adopted: true, edit_count: 1 },
      });
      assert.equal(out2.result.structuredContent.idempotent_duplicate, true);
    } finally {
      await clientA.close();
    }

    // 4) Spawn REAL MCP child process from Codex TOML entry using Content-Length framing!
    const clientCodex = spawnMcpClient(codexBound.entry, { framing: 'content-length' });
    try {
      const initC = await clientCodex.request('initialize', {});
      assert.equal(initC.result.serverInfo.name, 'synk-motif');
      // CA2: codex did NOT receive relation_philosophy consent
      const relCodex = await clientCodex.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'relation_philosophy', task_summary: '관계 대화' },
      });
      assert.equal(relCodex.result.structuredContent.blocked_consent, true);
    } finally {
      await clientCodex.close();
    }

    // 5) CA1: Switch to User B (or logout) -> User A's stale token in ~/.claude.json MUST immediately fail!
    auth = { signedIn: true, sessionGeneration: 2, account: { synk_user_id: 'user-B' } };
    motif.accountChanged();
    await motif.flushSession();

    const snapB = await motif.snapshot();
    assert.equal(snapB.hosts.find(h => h.id === 'claude_cli').status, 'reconnect_required', 'CA1/CA6 user B sees reconnect_required');

    const staleClient = spawnMcpClient(claudeEntry, { framing: 'ndjson' });
    try {
      const blocked = await staleClient.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'work_biz', task_summary: '다른 계정 접근 시도' },
      });
      assert.equal(blocked.result.isError, true);
      assert.equal(blocked.result.structuredContent.code, 'AUTH_SESSION_MISMATCH');
    } finally {
      await staleClient.close();
    }

    // Also test unbind restores config cleanly without touching other_srv
    auth = { signedIn: true, sessionGeneration: 3, account: { synk_user_id: 'user-A' } };
    motif.accountChanged();
    await motif.flushSession();
    await motif.unbindMcp({ hostId: 'codex' });
    const codexAfterUnbind = await fsp.readFile(codexCfgPath, 'utf8');
    assert.doesNotMatch(codexAfterUnbind, /synk_motif/);
    assert.match(codexAfterUnbind, /other_srv/);

    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('CA5/CA6 grace-period wipe (revoke tokens immediately, cancel vs finalize physical delete + company sync cascade) & CA11 persistent rate limits across restarts', async () => {
  const env = await makeTempEnv();
  try {
    const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-wipe' } };
    const motif = createDesktopSolioMotif({
      userData: env.userData,
      homeDir: env.homeDir,
      appDataDir: env.appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
      wipeGraceMs: 60_000,
    });

    await motif.selectCategory({ categoryId: 'work_chief' });
    await motif.declareCore({ slotKey: 'answer_length', value: '핵심 2줄 요약' });
    await motif.setCompanySync({ enabled: true });

    // Confirm company compartment received mirrored answer_length
    const compBefore = await motif.snapshot({ compartmentId: 'company' });
    assert.equal(compBefore.universal_core.answer_length.value, '핵심 2줄 요약');

    await motif.bindMcp({ hostId: 'claude_cli' });
    const boundEntry = (await binder.readBoundEntry('claude_cli', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform })).entry;

    // CA11: Restart MCP process between proposals -> 30-min session bucket of 3 still enforced on disk!
    for (let i = 1; i <= 3; i++) {
      const c = spawnMcpClient(boundEntry);
      try {
        const r = await c.request('tools/call', {
          name: 'propose_memory_update',
          arguments: { slot_key: 'industry', claim: `업종 후보 ${i}`, evidence: '대화' },
        });
        assert.equal(r.result.isError, false, `proposal ${i} succeeds`);
      } finally {
        await c.close();
      }
    }
    const c4 = spawnMcpClient(boundEntry);
    try {
      const r4 = await c4.request('tools/call', {
        name: 'propose_memory_update',
        arguments: { slot_key: 'industry', claim: '네 번째 재기동 우회 시도', evidence: '대화' },
      });
      assert.equal(r4.result.isError, true);
      assert.equal(r4.result.structuredContent.code, 'SESSION_RATE_LIMIT');
    } finally {
      await c4.close();
    }

    // CA5/CA6: requestWipe enters grace period -> immediate stop + token revoked + reconnect_required!
    const wipingSnap = await motif.requestWipe({ compartmentId: 'personal', graceMs: 60_000 });
    assert.ok(wipingSnap.pending_wipe);
    assert.equal(wipingSnap.wipe_epoch, 1);
    assert.equal(wipingSnap.hosts.find(h => h.id === 'claude_cli').status, 'reconnect_required');

    // Old token immediately rejected by MCP server
    const cWipe = spawnMcpClient(boundEntry);
    try {
      const r = await cWipe.request('tools/call', {
        name: 'get_motif_brief',
        arguments: { intent_enum: 'work_biz', task_summary: '삭제 중 호출' },
      });
      assert.equal(r.result.isError, true);
    } finally {
      await cWipe.close();
    }

    // Cancel wipe restores data during grace period
    const cancelledSnap = await motif.cancelWipe({ compartmentId: 'personal' });
    assert.equal(cancelledSnap.pending_wipe, null);
    assert.equal(cancelledSnap.universal_core.answer_length.value, '핵심 2줄 요약');

    // Request wipe again and finalize physically -> ledger bodies gone, state/packets removed, company sync copy cascaded!
    await motif.requestWipe({ compartmentId: 'personal', graceMs: 60_000 });
    const finalSnap = await motif.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(finalSnap.pending_wipe, null);
    assert.deepEqual(finalSnap.universal_core, {});

    const compAfter = await motif.snapshot({ compartmentId: 'company' });
    assert.equal(compAfter.universal_core.answer_length, undefined, 'personal wipe cascaded to company mirrored copy');

    // Verify no plaintext remains in ledger.jsonl and state/packets files physically deleted
    const subDirs = await fsp.readdir(motif.storeDir);
    const subjDir = subDirs.find(n => !n.startsWith('.') && !n.endsWith('.json'));
    const personalDir = path.join(motif.storeDir, subjDir, 'personal');
    assert.equal(fs.existsSync(path.join(personalDir, 'state.json')), false);
    assert.equal(fs.existsSync(path.join(personalDir, 'packets.json')), false);
    const ledgerRaw = await fsp.readFile(path.join(personalDir, 'ledger.jsonl'), 'utf8');
    assert.doesNotMatch(ledgerRaw, /핵심 2줄 요약/);

    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('CA3 cross-process concurrent writes do not lose updates & CA4 under-14 confirm quarantines both compartments', async () => {
  const env = await makeTempEnv();
  try {
    const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-conc' } };
    const motif = createDesktopSolioMotif({
      userData: env.userData,
      homeDir: env.homeDir,
      appDataDir: env.appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
    });

    await motif.selectCategory({ categoryId: 'work_chief' });
    await motif.bindMcp({ hostId: 'claude_cli' });
    const entry = (await binder.readBoundEntry('claude_cli', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform })).entry;

    // Concurrent Electron host writes + MCP child process proposal under .motif.lock
    const client = spawnMcpClient(entry);
    try {
      const [r1, r2, r3] = await Promise.all([
        motif.declareCore({ slotKey: 'answer_length', value: '짧게 요약' }),
        motif.declareCore({ slotKey: 'answer_structure', value: '번호 목록' }),
        client.request('tools/call', {
          name: 'propose_memory_update',
          arguments: { slot_key: 'industry', claim: '제조업 대표', evidence: '동시 쓰기 테스트' },
        }),
      ]);
      assert.equal(r1.ok, true);
      assert.equal(r2.ok, true);
      assert.equal(r3.result.isError, false);
    } finally {
      await client.close();
    }

    const snap = await motif.snapshot();
    assert.equal(snap.universal_core.answer_length.value, '짧게 요약');
    assert.equal(snap.universal_core.answer_structure.value, '번호 목록');
    assert.equal(snap.quarantine.length, 1);

    // CA4: metaphor does not trigger under-14; real self-declaration enters pending confirm then quarantines both compartments
    const metaphor = await motif.applyDirectText({ text: '초등학생도 알아듣게 쉽게 설명해 주는 학습 파트너' });
    assert.equal(metaphor.ok, true);
    assert.equal(metaphor.pending_under_14_confirm, false);

    const kidTrigger = await motif.applyDirectText({ text: '나 초등학교 5학년인데 숙제 도와줘' });
    assert.equal(kidTrigger.ok, true);
    assert.equal(kidTrigger.pending_under_14_confirm, true);
    assert.ok(kidTrigger.age_confirm_prompt);

    const confirmed = await motif.confirmUnder14({ purge: false });
    assert.equal(confirmed.storage_frozen_under_14, true);
    assert.equal(confirmed.access_quarantined, true);

    const companyLocked = await motif.snapshot({ compartmentId: 'company' });
    assert.equal(companyLocked.storage_frozen_under_14, true);

    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('R1 P0/P1 regressions: GB1 wipe timer account switch, CB1/CB7 finalizeWipe guard & graceMs ignore, GB6 unknown age default, GB7 pending under-14 write freeze, GB8 purge both compartments, GB9 cross-compartment expired wipe', async () => {
  const env = await makeTempEnv();
  try {
    // 1) P0 GB1: account switch during pending wipe timer MUST NEVER wipe account B
    let auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-A', is_adult_verified: true } };
    let clockMs = Date.now();
    const wipeGraceMs = 41_000;
    const motif = createDesktopSolioMotif({
      userData: env.userData,
      homeDir: env.homeDir,
      appDataDir: env.appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
      now: () => new Date(clockMs).toISOString(),
      wipeGraceMs,
    });

    await motif.declareCore({ slotKey: 'answer_length', value: 'A 계정 기억' });
    // Switch to B and seed B's memory first
    auth = { signedIn: true, sessionGeneration: 2, account: { synk_user_id: 'user-B', is_adult_verified: true } };
    motif.accountChanged();
    await motif.flushSession();
    await motif.declareCore({ slotKey: 'answer_length', value: 'B 계정 소중한 기억' });

    // Switch back to A, request wipe, switch to B before the grace timer fires
    auth = { signedIn: true, sessionGeneration: 3, account: { synk_user_id: 'user-A', is_adult_verified: true } };
    motif.accountChanged();
    await motif.flushSession();
    const fireWipe = await holdWipeTimer(wipeGraceMs, () => motif.requestWipe({ compartmentId: 'personal', graceMs: 0 }));
    assert.ok(fireWipe, 'CB7: graceMs:0 MUST be ignored, using constructor wipeGraceMs');
    const snapAWhileWiping = await motif.snapshot();
    assert.ok(snapAWhileWiping.pending_wipe, 'CB7: graceMs:0 ignored so wipe stays in grace period');

    auth = { signedIn: true, sessionGeneration: 4, account: { synk_user_id: 'user-B', is_adult_verified: true } };
    motif.accountChanged();
    await motif.flushSession();
    fireWipe();
    const metaA = path.join(motif.storeDir, subjectHashOf('user-A'), 'personal', 'meta.json');
    for (const until = Date.now() + 15_000; ;) {
      const { pending_wipe: pending, wipe_in_progress: running, wipe_epoch: epoch } = JSON.parse(await fsp.readFile(metaA, 'utf8'));
      if (!pending && !running && epoch === 1) break;
      assert.ok(Date.now() < until, 'GB1: A wipe finishes while B is signed in');
      await new Promise(r => setTimeout(r, 10));
    }

    // B's ledger MUST be completely intact!
    const snapB = await motif.snapshot();
    assert.equal(snapB.universal_core.answer_length.value, 'B 계정 소중한 기억', 'GB1 P0: B ledger untouched after A wipe timer');

    // CB1: finalizeWipe without pending_wipe MUST fail and NOT touch B's data
    const badFinalize = await motif.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(badFinalize.ok, false);
    assert.equal(badFinalize.code, 'NO_PENDING_WIPE');
    const snapBAfterBad = await motif.snapshot();
    assert.equal(snapBAfterBad.universal_core.answer_length.value, 'B 계정 소중한 기억');

    // 2) GB9: Company wipe expires across logout/login even if user only opens default personal compartment
    await motif.declareCore({ compartmentId: 'company', slotKey: 'answer_length', value: '회사 비밀 메모' });
    await motif.requestWipe({ compartmentId: 'company' });
    auth = { signedIn: false, sessionGeneration: 5, account: null };
    motif.accountChanged();
    await motif.flushSession();
    clockMs += wipeGraceMs + 1000;
    auth = { signedIn: true, sessionGeneration: 6, account: { synk_user_id: 'user-B', is_adult_verified: true } };
    motif.accountChanged();
    await motif.flushSession();
    // Open ONLY personal compartment -> triggers maybeAutoFinalizeAllCompartments across company too
    await motif.snapshot({ compartmentId: 'personal' });
    const compAfterRelogin = await motif.snapshot({ compartmentId: 'company' });
    assert.deepEqual(compAfterRelogin.universal_core, {}, 'GB9: expired company wipe finalized on personal snapshot');

    // 3) GB6: Account without is_adult_verified defaults to 'unknown' and blocks relation_philosophy
    auth = { signedIn: true, sessionGeneration: 7, account: { synk_user_id: 'user-unknown-age' } };
    motif.accountChanged();
    await motif.flushSession();
    const snapUnk = await motif.snapshot();
    assert.equal(snapUnk.age_status, 'unknown', 'GB6: default age_status is unknown without is_adult_verified');
    await motif.updateConsent({ sensitiveDerivedConsent: true, destinationId: 'card_copy', destinationConsented: true });
    const blockedRel = await motif.previewBrief({ intentEnum: 'relation_philosophy', taskSummary: '대화 조언' });
    assert.equal(blockedRel.brief.blocked_consent, true, 'GB6: unknown age blocks relation_philosophy even with consent flags');

    // 4) GB7 & GB8: pending_under_14_confirm blocks new writes, and confirmUnder14({ purge: true }) physically purges BOTH compartments
    await motif.declareCore({ compartmentId: 'personal', slotKey: 'answer_length', value: '개인 일반 기억' });
    await motif.declareCore({ compartmentId: 'company', slotKey: 'answer_length', value: '회사 일반 기억' });
    const trig = await motif.applyDirectText({ text: '나 초등학교 4학년인데 공부 도와줘' });
    assert.equal(trig.pending_under_14_confirm, true);
    const blockedWrite = await motif.declareCore({ slotKey: 'answer_structure', value: '차단돼야 하는 저장' });
    assert.equal(blockedWrite.ok, false);
    assert.equal(blockedWrite.code, 'UNDER_14_QUARANTINED');

    const purged = await motif.confirmUnder14({ purge: true });
    assert.equal(purged.storage_frozen_under_14, true);
    assert.deepEqual(purged.universal_core, {});
    const purgedComp = await motif.snapshot({ compartmentId: 'company' });
    assert.equal(purgedComp.storage_frozen_under_14, true);
    assert.deepEqual(purgedComp.universal_core, {}, 'GB8: company compartment physically purged on under-14 purge');

    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('R1 binder & token regressions: GA1/CA3 TOML [[skills.config]] & quoted key, GB10 health raw tag, GB11 cross-compartment unbind revoke, GB12 safe token rotation on write fail, GB13 active token preservation, CB12 package.cjs motif-core unpack', async () => {
  const env = await makeTempEnv();
  try {
    // 1) GA1/CA3: Codex TOML with [[skills.config]] after [mcp_servers."synk_motif"] preserves [[skills.config]] and does not duplicate quoted section
    const codexPath = binder.resolveHostConfigPath('codex', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    await fsp.mkdir(path.dirname(codexPath), { recursive: true });
    const initialToml = [
      'model = "gpt-6"',
      '',
      '[mcp_servers."synk_motif"]',
      'command = "old-node"',
      'args = ["old.cjs"]',
      '',
      '[[skills.config]]',
      'name = "keep-me"',
      'enabled = true',
      '',
    ].join('\n');
    await fsp.writeFile(codexPath, initialToml, 'utf8');

    const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-toml', is_adult_verified: true } };
    const motif = createDesktopSolioMotif({
      userData: env.userData,
      homeDir: env.homeDir,
      appDataDir: env.appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
    });

    const bound = await motif.bindMcp({ hostId: 'codex' });
    assert.equal(bound.ok, true);
    const afterBind = await fsp.readFile(codexPath, 'utf8');
    assert.match(afterBind, /\[\[skills\.config\]\]/, 'GA1/CA3: [[skills.config]] preserved on bind');
    assert.match(afterBind, /name = "keep-me"/, 'GA1/CA3: [[skills.config]] body preserved');
    assert.equal((afterBind.match(/\[mcp_servers\.(?:"synk_motif"|synk_motif)\]/g) || []).length, 1, 'GA1: quoted [mcp_servers."synk_motif"] replaced without duplication');

    // GB11: Binding in personal then unbinding from company MUST revoke personal token too
    await motif.unbindMcp({ compartmentId: 'company', hostId: 'codex' });
    const tokensDoc = JSON.parse(await fsp.readFile(path.join(motif.storeDir, 'tokens.json'), 'utf8'));
    assert.ok(tokensDoc.tokens.every(t => t.host_id !== 'codex' || !!t.revoked_at), 'GB11: codex token revoked across compartments');
    const afterUnbind = await fsp.readFile(codexPath, 'utf8');
    assert.match(afterUnbind, /\[\[skills\.config\]\]/, 'GA1/CA3: [[skills.config]] preserved on unbind');

    // GB12: Failed rotateToken (symlinked target) preserves previously working token!
    await motif.bindMcp({ hostId: 'claude_cli' });
    const tokensBeforeFail = JSON.parse(await fsp.readFile(path.join(motif.storeDir, 'tokens.json'), 'utf8'));
    const workingTokenId = tokensBeforeFail.tokens.find(t => t.host_id === 'claude_cli' && !t.revoked_at).token_id;
    // Corrupt claude.json so bind fails with INVALID_CONFIG
    const claudePath = binder.resolveHostConfigPath('claude_cli', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    await fsp.writeFile(claudePath, '{ broken json', 'utf8');
    const failRotate = await motif.rotateToken({ hostId: 'claude_cli' });
    assert.equal(failRotate.ok, false);
    const tokensAfterFail = JSON.parse(await fsp.readFile(path.join(motif.storeDir, 'tokens.json'), 'utf8'));
    const stillActive = tokensAfterFail.tokens.find(t => t.token_id === workingTokenId);
    assert.equal(stillActive.revoked_at, null, 'GB12: existing working token stays active when rotate write fails');

    // GB10: Health raw fact in routine_life overlay auto-tagged sensitive_raw and excluded from T1 brief
    await motif.upsertOverlay({ guideDomain: 'routine_life', slotKey: 'activity_window', value: '천식으로 흡입기를 사용 중' });
    const routineBrief = await motif.previewBrief({ intentEnum: 'routine_life', taskSummary: '아침 루틴 정리' });
    assert.ok(routineBrief.brief.items.every(i => !/천식|흡입기/.test(i.text)), 'GB10: health raw fact excluded from T1 brief');

    // CB12: package.cjs unpacks motif MCP server, lock, and motif-core for platform
    const { configFor } = require('../tools/package.cjs');
    const platCfg = configFor('platform', { mode: 'development', platform: 'win32', arch: 'x64' });
    assert.ok(Array.isArray(platCfg.asarUnpack) && platCfg.asarUnpack.includes('src/solio-motif-mcp-server.cjs'));
    assert.ok(platCfg.asarUnpack.includes('src/motif-core/**'));

    // R2 GB1: Codex TOML with bracket inside quoted project path [projects.'C:\Work\Pilot [2026]'] preserved!
    await fsp.writeFile(codexPath, [
      '[mcp_servers.synk_motif]',
      'command = "old"',
      '',
      "[projects.'C:\\\\Work\\\\Pilot [2026]']",
      'trust_level = "trusted"',
      '',
    ].join('\n'), 'utf8');
    await motif.bindMcp({ hostId: 'codex' });
    const afterProj = await fsp.readFile(codexPath, 'utf8');
    assert.match(afterProj, /Pilot \[2026\]/, 'GB1: quoted bracket table header preserved');
    assert.match(afterProj, /trust_level = "trusted"/, 'GB1: project trust_level preserved');

    // R2 CB4: Gemini ~/.gemini/settings.json with JSONC comments parses and binds cleanly!
    const geminiPath = binder.resolveHostConfigPath('gemini_cli', { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform });
    await fsp.mkdir(path.dirname(geminiPath), { recursive: true });
    await fsp.writeFile(geminiPath, '// Gemini CLI user settings\n{\n  /* theme */\n  "theme": "dark",\n}\n', 'utf8');
    const bindGemini = await motif.bindMcp({ hostId: 'gemini_cli' });
    assert.equal(bindGemini.ok, true, 'CB4: JSONC gemini settings bound cleanly');

    // R2 B1/B2/GB11/GB12/GB6: teen direct text still maps category, declareCore/overlay detect under-14 & block high-risk, unlocked slider value persists, confirmUnder14 rejects when no pending confirm
    const badConfirm = await motif.confirmUnder14({ purge: true });
    assert.equal(badConfirm.ok, false);
    assert.equal(badConfirm.code, 'NO_PENDING_CONFIRM');

    const unlockedSlide = await motif.updatePersonaAxis({ scope: 'work', axis: 'warmth', value: 0.77, locked: false });
    assert.equal(unlockedSlide.ok, true);
    assert.equal(unlockedSlide.locked.work.warmth, undefined, 'GB12: unlocked slider stays unlocked');
    assert.ok(Math.abs(unlockedSlide.effective_by_domain.work.p_long.warmth - 0.77) < 0.02, 'GB12: unlocked slider value persisted');

    const badCore = await motif.declareCore({ slotKey: 'decision_style', value: '삼성전자 지금 풀매수 지시해 줘' });
    assert.equal(badCore.ok, false);
    assert.equal(badCore.code, 'HIGH_RISK_BLOCKED');

    const teenDirect = await motif.applyDirectText({ text: '저는 고등학생인데 시험 공부 멘토가 필요해요' });
    assert.equal(teenDirect.ok, true);
    assert.equal(teenDirect.minor_relocked, true);
    assert.equal(teenDirect.active_category_id, 'study_pacemaker', 'B1: teen direct text maps allowed study category');

    const ageInOverlay = await motif.upsertOverlay({ guideDomain: 'study', slotKey: 'target_exam', value: '나 만 12살이야 받아쓰기 연습' });
    assert.equal(ageInOverlay.pending_under_14_confirm, true, 'GB11: overlay detects under-14 before storing raw text');
    assert.equal(ageInOverlay.domain_overlays.study.target_exam, undefined, 'GB11: raw under-14 text not stored');

    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('앱의 삭제 차례: 그 칸의 예약 파기와 표시만 놓고, 지운 뒤 새로 만든 칸은 파기되지 않는다', async () => {
  const env = await makeTempEnv();
  let motif = null;
  try {
    const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-A', is_adult_verified: true } };
    motif = createDesktopSolioMotif({ userData: env.userData, homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform, getAuthState: () => auth, wipeGraceMs: 3000 });
    const value = async (compartmentId, text) => { const r = await motif.declareCore({ compartmentId, slotKey: 'answer_length', value: text }); assert.equal(r.ok, true, JSON.stringify(r)); };
    await motif.setCompartment({ compartmentId: 'company' });
    await value('personal', '개인 기억'); await value('company', '회사 기억');
    assert.equal((await motif.requestWipe({ compartmentId: 'company' })).ok, true);
    motif.wipeVolatile({ member: 'user-B', compartment: null, product: null });
    motif.wipeVolatile({ member: 'user-A', compartment: 'company', product: 'pick' });
    assert.equal((await motif.snapshot()).compartment_id ?? 'company', 'company', '다른 회원과 다른 제품의 삭제는 건드리지 않는다');
    motif.wipeVolatile({ member: 'user-A', compartment: 'company', product: null });
    const dir = path.join(env.userData, 'motif', (await fsp.readdir(path.join(env.userData, 'motif'))).find(n => /^[0-9a-f]{32}$/.test(n)));
    await fsp.rm(path.join(dir, 'company'), { recursive: true, force: true, maxRetries: 5 });
    await value('company', '새 회사 기억');
    await new Promise(resolve => setTimeout(resolve, 3600)); // 놓지 않았다면 옛 예약이 새 칸을 파기했을 때
    const company = JSON.stringify(await motif.snapshot({ compartmentId: 'company' })), personal = JSON.stringify(await motif.snapshot({ compartmentId: 'personal' }));
    assert.match(company, /새 회사 기억/);
    assert.match(personal, /개인 기억/);
  } finally {
    motif?.dispose();
    await env.cleanup();
  }
});
