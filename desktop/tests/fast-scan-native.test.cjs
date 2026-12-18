'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const nativeAudit = require('../src/pc-audit-native.cjs');
const { createOfficeRecords } = require('../src/office-records.cjs');

const IS_WIN_X64 = process.platform === 'win32' && process.arch === 'x64';
const UUID_A = '550e8400-e29b-41d4-a716-446655440001';
const UUID_B = '550e8400-e29b-41d4-a716-446655440002';
const UUID_C = '550e8400-e29b-41d4-a716-446655440003';
const UUID_D = '550e8400-e29b-41d4-a716-446655440004';

function mkTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeJsonl(filePath, lines) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lines.map(l => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n', 'utf8');
}

function linkDir(target, linkPath) {
  fs.symlinkSync(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

/* ---------- Cross-platform fallback, security & cancellation hook tests (run on all OS/arch) ---------- */
describe('fast_scan cross-platform fallback, security & cancellation hooks', () => {
  it('office-records falls back on null/throw, rejects top/ancestor junctions on JS path, and preserves sessions on truncated native scan (GA3/GA4/CA2)', async () => {
    const tmp = mkTempDir('synk-fast-scan-fallback-');
    const outside = mkTempDir('synk-fast-scan-fb-outside-');
    try {
      const claudeRoot = path.join(tmp, 'claude');
      let clock = Date.parse('2026-12-09T09:00:00Z');
      const fA = path.join(claudeRoot, 'projects', 'p1', `${UUID_A}.jsonl`);
      const fB = path.join(claudeRoot, 'projects', 'p1', `${UUID_B}.jsonl`);
      writeJsonl(fA, [
        { type: 'user', cwd: tmp, timestamp: new Date(clock - 2000).toISOString(), message: { content: 'hi-a' } },
      ]);
      writeJsonl(fB, [
        { type: 'user', cwd: tmp, timestamp: new Date(clock - 1500).toISOString(), message: { content: 'hi-b' } },
      ]);
      // The two scans finish file stats independently. Give changedAt a strict order
      // even when both writes land in the same filesystem clock tick.
      const timeA = new Date(clock - 2000), timeB = new Date(clock);
      fs.utimesSync(fA, timeA, timeA);
      fs.utimesSync(fB, timeB, timeB);
      const recNull = createOfficeRecords({
        roots: () => ({ claude: [claudeRoot], codex: [] }),
        now: () => clock,
        nativeScan: async () => null,
      });
      const recThrow = createOfficeRecords({
        roots: () => ({ claude: [claudeRoot], codex: [] }),
        now: () => clock,
        nativeScan: async () => { throw new Error('simulated-native-crash'); },
      });
      const [a, b] = await Promise.all([recNull.scan({ full: true }), recThrow.scan({ full: true })]);
      assert.deepEqual(a.map(row => row.sessionId), [UUID_B, UUID_A]);
      assert.deepEqual(a, b);

      // Truncated native scan after >15s (so fullList actually executes!) must merge & preserve existing sessions (GPT A4/A11, Carbon A3, Claude CA2)
      let call = 0;
      const recTrunc = createOfficeRecords({
        roots: () => ({ claude: [claudeRoot], codex: [] }),
        now: () => clock,
        nativeScan: async () => {
          call++;
          if (call === 1) return null; // initial JS discovery populates both sessions
          return { dirs: [], sessions: [], missingKnown: [fB], codexFiles: [], truncated: true };
        },
      });
      const first = await recTrunc.scan({ full: true });
      assert.equal(call, 1);
      assert.equal(first.length, 2);
      clock += 20_000; // exceed RECORD_TIMES.tick (15s) so fullList really invokes nativeScan #2
      const afterTrunc = await recTrunc.scan({ full: true });
      assert.equal(call, 2, 'second full scan after 20s must invoke nativeScan');
      assert.equal(afterTrunc.length, 2, 'truncated native scan must preserve previously known sessions');

      // JS fallback must ALSO reject top-level junction and ancestor .claude junction (GPT A3/B5)
      const outsideProj = path.join(outside, 'projects', 'p-out');
      writeJsonl(path.join(outsideProj, `${UUID_C}.jsonl`), [
        { type: 'user', cwd: outside, timestamp: new Date(clock - 1000).toISOString(), message: { content: 'escape' } },
      ]);
      const juncClaude = path.join(tmp, 'junc-claude');
      linkDir(outside, juncClaude);
      const recJsJunc = createOfficeRecords({ roots: () => ({ claude: [juncClaude], codex: [] }), now: () => clock, nativeScan: false });
      assert.deepEqual(await recJsJunc.scan({ full: true }), [], 'JS walk must reject junctioned ancestor claude root');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('pc-audit-native enforces timeoutMs=0 without invoking addon and prevents params.cmd override (GPT A15/A16)', async () => {
    let called = 0;
    const mockAddon = {
      run: encoded => { called++; return JSON.stringify({ ok: true, data: JSON.parse(encoded) }); },
      runAsync: async encoded => { called++; return JSON.stringify({ ok: true, data: JSON.parse(encoded) }); },
    };
    const r0 = await nativeAudit.scanOfficeJsonlAsync({ tool: 'claude', top: os.tmpdir() }, { platform: 'win32', addon: mockAddon, timeoutMs: 0 });
    assert.equal(r0, null);
    assert.equal(called, 0, 'timeoutMs=0 must short-circuit without calling addon');

    const echoed = await nativeAudit.scanOfficeJsonlAsync(
      { tool: 'claude', top: os.tmpdir(), cmd: 'profile_light' },
      { platform: 'win32', addon: mockAddon },
    );
    assert.equal(echoed.cmd, 'office_scan_jsonl', 'fixed cmd must not be overridden by params.cmd');
    const echoedSync = nativeAudit.scanOfficeJsonl(
      { tool: 'claude', top: os.tmpdir(), cmd: 'profile_light' },
      { platform: 'win32', addon: mockAddon },
    );
    assert.equal(echoedSync.cmd, 'office_scan_jsonl');
  });
});

/* ---------- Windows x64 live Rust N-API addon tests ---------- */
describe('Rust N-API fast_scan (win32-x64 live addon)', { skip: !IS_WIN_X64 }, () => {
  it('office_scan_jsonl matches JS walk (full + tick), blocks top & ancestor junctions, handles Unicode case-insensitive knownFiles, maxFiles truncation, and keeps newest subagents under cap', async () => {
    const tmp = mkTempDir('synk-fast-scan-office-');
    const outside = mkTempDir('synk-fast-scan-outside-');
    try {
      const claudeRoot = path.join(tmp, 'claude');
      const projDir = path.join(claudeRoot, 'projects', 'Équipe-a');
      const now = Date.now();
      const recentFile = path.join(projDir, `${UUID_A}.jsonl`);
      const oldFile = path.join(projDir, `${UUID_B}.jsonl`);
      const subFile = path.join(projDir, UUID_A, 'subagents', 'agent-1.jsonl');
      const outsideProj = path.join(outside, 'outside-proj');
      const outsideFile = path.join(outsideProj, `${UUID_C}.jsonl`);

      writeJsonl(recentFile, [
        { type: 'user', cwd: tmp, timestamp: new Date(now - 2000).toISOString(), message: { content: 'hi' } },
        { type: 'assistant', timestamp: new Date(now - 1000).toISOString(), message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] } },
      ]);
      writeJsonl(subFile, [{ type: 'assistant', timestamp: new Date(now - 500).toISOString() }]);
      writeJsonl(oldFile, [{ type: 'user', cwd: tmp, timestamp: new Date(now - 10 * 3600e3).toISOString() }]);
      const oldDate = new Date(now - 10 * 3600e3);
      fs.utimesSync(oldFile, oldDate, oldDate);

      writeJsonl(outsideFile, [
        { type: 'user', cwd: outside, timestamp: new Date(now - 1000).toISOString(), message: { content: 'escape' } },
      ]);
      linkDir(outsideProj, path.join(claudeRoot, 'projects', 'linked-escape'));

      // Non-ASCII Unicode case difference (`Équipe-a` vs `équipe-a`) + opposite drive letter + forward slashes (GPT B7)
      const altUnicodeRecent = recentFile
        .replace('Équipe-a', 'équipe-a')
        .replace(/^([A-Za-z]):/, (_, d) => (d === d.toLowerCase() ? d.toUpperCase() : d.toLowerCase()) + ':')
        .replace(/\\/g, '/');
      const deletedKnown = path.join(projDir, `${UUID_D}.jsonl`);
      const nativeRes = await nativeAudit.scanOfficeJsonlAsync({
        tool: 'claude',
        top: path.join(claudeRoot, 'projects'),
        nowMs: now,
        watchMs: 2 * 3600e3,
        subagentsMs: 12 * 3600e3,
        knownFiles: [altUnicodeRecent, oldFile, deletedKnown],
      });
      assert.ok(nativeRes, 'native office_scan_jsonl returned null');
      assert.equal(nativeRes.truncated, false);
      assert.equal(nativeRes.sessions.length, 1);
      assert.equal(nativeRes.sessions[0].id, UUID_A);
      assert.deepEqual(nativeRes.missingKnown, [deletedKnown], 'Unicode case-variant existing path must not appear in missingKnown');
      assert.ok(!nativeRes.sessions.some(s => s.id === UUID_C));
      assert.ok(!nativeRes.dirs.some(d => d.dir.includes('linked-escape')));

      // Top directory itself is a junction — returns empty + topReparse=true so caller clears stale sessions (GB1 / GA3)
      const topJunction = path.join(tmp, 'top-junction');
      linkDir(path.join(claudeRoot, 'projects'), topJunction);
      const juncRes = await nativeAudit.scanOfficeJsonlAsync({
        tool: 'claude',
        top: topJunction,
        nowMs: now,
        watchMs: 2 * 3600e3,
        knownFiles: [recentFile],
      });
      assert.ok(juncRes);
      assert.deepEqual(juncRes.dirs, []);
      assert.deepEqual(juncRes.sessions, []);
      assert.deepEqual(juncRes.missingKnown, []);
      assert.equal(juncRes.topReparse, true);
      assert.equal(juncRes.truncated, false);

      // Ancestor directory above `top` is a junction (`.claude` is a junction, `projects` is regular dir inside it) (GPT B5 / GA3)
      const ancJunction = path.join(tmp, 'anc-claude-junc');
      linkDir(claudeRoot, ancJunction);
      const ancRes = await nativeAudit.scanOfficeJsonlAsync({
        tool: 'claude',
        top: path.join(ancJunction, 'projects'),
        nowMs: now,
        watchMs: 2 * 3600e3,
      });
      assert.ok(ancRes);
      assert.deepEqual(ancRes.sessions, []);
      assert.equal(ancRes.topReparse, true);
      assert.equal(ancRes.truncated, false);

      // Budget exhaustion (maxFiles=1 with 2 existing files): truncated=true and missingKnown=[]
      const truncRes = await nativeAudit.scanOfficeJsonlAsync({
        tool: 'claude',
        top: path.join(claudeRoot, 'projects'),
        nowMs: now,
        watchMs: 2 * 3600e3,
        maxFiles: 1,
        knownFiles: [recentFile, oldFile],
      });
      assert.ok(truncRes);
      assert.equal(truncRes.truncated, true);
      assert.deepEqual(truncRes.missingKnown, []);

      // Subagent cap=1 keeps the NEWEST subagent log so createOfficeRecords sees fresh changedAt end-to-end (GPT A13/GB8)
      const oldParent = path.join(projDir, `${UUID_D}.jsonl`);
      writeJsonl(oldParent, [{ type: 'user', cwd: tmp, timestamp: new Date(now - 3 * 3600e3).toISOString() }]);
      const threeHoursAgo = new Date(now - 3 * 3600e3);
      fs.utimesSync(oldParent, threeHoursAgo, threeHoursAgo);
      const sub1 = path.join(projDir, UUID_D, 'subagents', 'agent-1.jsonl');
      const sub2 = path.join(projDir, UUID_D, 'subagents', 'agent-2.jsonl');
      writeJsonl(sub1, [{ type: 'assistant', timestamp: threeHoursAgo.toISOString() }]);
      fs.utimesSync(sub1, threeHoursAgo, threeHoursAgo);
      writeJsonl(sub2, [{ type: 'assistant', timestamp: new Date(now - 500).toISOString() }]);
      let cap1NativeSucceeded = 0, cap1SubCount = -1;
      const recCap1 = createOfficeRecords({
        roots: () => ({ claude: [claudeRoot], codex: [] }),
        now: () => now,
        nativeScan: async params => {
          const res = await nativeAudit.scanOfficeJsonlAsync({ ...params, maxSubagentFiles: 1 });
          if (res && Array.isArray(res.sessions)) {
            cap1NativeSucceeded++;
            const dSess = res.sessions.find(s => s.id === UUID_D);
            if (dSess && Array.isArray(dSess.subFiles)) cap1SubCount = dSess.subFiles.length;
          }
          return res;
        },
      });
      const cap1Obs = await recCap1.scan({ full: true });
      assert.ok(cap1NativeSucceeded >= 1, 'native scan must succeed in maxSubagentFiles=1 test (CB3/GB12)');
      assert.equal(cap1SubCount, 1, 'Rust must cap returned subFiles to exactly 1 newest entry');
      const parentObs = cap1Obs.find(o => o.sessionId === UUID_D);
      assert.ok(parentObs, 'parent session with fresh 2nd subagent must remain visible in createOfficeRecords under maxSubagentFiles=1');
      assert.ok(now - parentObs.changedAt < 10_000);

      // End-to-end parity (full + tick) with native success asserted OUTSIDE hook (GPT A12 / CA2)
      let nativeSucceeded = 0;
      const recNative = createOfficeRecords({
        roots: () => ({ claude: [claudeRoot], codex: [] }),
        now: () => now,
        nativeScan: async params => {
          const res = await nativeAudit.scanOfficeJsonlAsync(params);
          if (res && Array.isArray(res.sessions)) nativeSucceeded++;
          return res;
        },
      });
      const recJs = createOfficeRecords({ roots: () => ({ claude: [claudeRoot], codex: [] }), now: () => now, nativeScan: false });
      const byId = list => [...list].sort((a, b) => String(a.sessionId).localeCompare(String(b.sessionId)));
      const [obsNative, obsJs] = await Promise.all([recNative.scan({ full: true }), recJs.scan({ full: true })]);
      assert.ok(nativeSucceeded >= 1, 'native office_scan_jsonl must actually succeed');
      assert.deepEqual(byId(obsNative), byId(obsJs));
      const [tickNative, tickJs] = await Promise.all([recNative.scan(), recJs.scan()]);
      assert.deepEqual(byId(tickNative), byId(tickJs));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('office_scan_jsonl matches JS walk for Codex YYYY/MM/DD rollout layout (full + tick) with verified native success', async () => {
    const tmp = mkTempDir('synk-fast-scan-codex-');
    try {
      const codexRoot = path.join(tmp, 'sessions');
      const now = Date.now();
      const dayDir = path.join(codexRoot, '2026', '12', '09');
      const rollout = path.join(dayDir, `rollout-2026-12-09T09-00-00-${UUID_A}.jsonl`);
      writeJsonl(rollout, [
        { type: 'session_meta', timestamp: new Date(now - 5000).toISOString(), payload: { cwd: tmp } },
        { type: 'event_msg', timestamp: new Date(now - 2000).toISOString(), payload: { type: 'task_started' } },
      ]);

      let nativeSucceeded = 0;
      const recNative = createOfficeRecords({
        roots: () => ({ claude: [], codex: [codexRoot] }),
        now: () => now,
        nativeScan: async params => {
          const res = await nativeAudit.scanOfficeJsonlAsync(params);
          if (res && Array.isArray(res.sessions)) nativeSucceeded++;
          return res;
        },
      });
      const recJs = createOfficeRecords({ roots: () => ({ claude: [], codex: [codexRoot] }), now: () => now, nativeScan: false });
      const [obsNative, obsJs] = await Promise.all([recNative.scan({ full: true }), recJs.scan({ full: true })]);
      assert.ok(nativeSucceeded >= 1);
      assert.equal(obsNative.length, 1, 'Codex scan must find UUID_A session (GB15)');
      assert.equal(obsNative[0].sessionId, UUID_A);
      assert.deepEqual(obsNative, obsJs);
      fs.appendFileSync(rollout, JSON.stringify({ type: 'event_msg', timestamp: new Date(now + 1000).toISOString(), payload: { type: 'task_complete' } }) + '\n', 'utf8');
      const [tickNative, tickJs] = await Promise.all([recNative.scan(), recJs.scan()]);
      assert.equal(tickNative.length, 1);
      assert.deepEqual(tickNative, tickJs);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 모델별 토큰은 12-18에 걷어냈다. 실린 모듈을 다시 지어 그 명령이 남지 않았는지 본다
  it('the shipped addon no longer knows token_scan_jsonl (removed 12-18)', () => {
    const addon = nativeAudit.verifyAndLoadNative();
    assert.deepEqual(JSON.parse(addon.run(JSON.stringify({ cmd: 'token_scan_jsonl', jobs: [] }))), { ok: false, error: 'unknown-command' });
    assert.notEqual(JSON.parse(addon.run(JSON.stringify({ cmd: 'office_scan_jsonl' }))).error, 'unknown-command', 'the office scanner that shares the file stays');
  });
});
