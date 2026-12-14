'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const nativeAudit = require('../src/pc-audit-native.cjs');
const { createOfficeRecords } = require('../src/office-records.cjs');
const { createTokenUsage, idHash } = require('../src/ai-tokens.cjs');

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

function makeLargeClaudeLines(count = 40, padLen = 2000, model = 'claude-opus-5-5', idPrefix = 'msg_e2e_') {
  const pad = 'A'.repeat(padLen);
  const lines = [];
  for (let i = 0; i < count; i++) {
    lines.push(JSON.stringify({
      message: {
        model,
        id: `${idPrefix}${i}`,
        content: [{ type: 'text', text: pad }],
        usage: { input_tokens: 100 + i, output_tokens: 20 + i, cache_read_input_tokens: 10, cache_creation_input_tokens: 5 },
      },
      type: 'assistant',
      uuid: `u-${idPrefix}${i}`,
      timestamp: '2026-12-09T01:00:00.000Z',
    }));
    lines.push(JSON.stringify({
      message: {
        model,
        id: `${idPrefix}${i}`,
        content: [{ type: 'text', text: pad }],
        usage: { input_tokens: 100 + i, output_tokens: 50 + i, cache_read_input_tokens: 10, cache_creation_input_tokens: 5 },
      },
      type: 'assistant',
      uuid: `u-${idPrefix}${i}-b`,
      timestamp: '2026-12-09T01:00:01.000Z',
    }));
  }
  return lines;
}

function makeLargeCodexLines(count = 40, padLen = 2000) {
  const pad = 'A'.repeat(padLen);
  const lines = [
    JSON.stringify({ timestamp: '2026-12-09T01:00:00Z', type: 'turn_context', payload: { model: 'gpt-6.2-sol' } }),
  ];
  for (let i = 0; i < count; i++) {
    lines.push(JSON.stringify({ timestamp: '2026-12-09T01:00:01Z', type: 'response_item', payload: { text: pad } }));
    lines.push(JSON.stringify({
      timestamp: '2026-12-09T01:00:02Z',
      type: 'token_usage_record',
      payload: { usage: { input_tokens: 200 + i, cached_input_tokens: 40, output_tokens: 30 + i, reasoning_output_tokens: 5 } },
    }));
  }
  return lines;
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

  it('ai-tokens JS parser matches Rust on spaced JSON, nested fake rejection, and Codex null total_tokens; handles fallback, reparse refusal, and truncated-eof (GPT A5/A6/A7/A8)', async () => {
    const tmp = mkTempDir('synk-fast-scan-tok-hook-');
    try {
      const home = path.join(tmp, 'home');
      const claudeFile = path.join(home, '.claude', 'projects', 'p1', `${UUID_A}.jsonl`);
      writeJsonl(claudeFile, makeLargeClaudeLines(25, 2000));
      const fixedNow = () => Date.parse('2026-12-09T09:00:00Z');

      const tuJs = createTokenUsage({ root: path.join(tmp, 'r-js'), home, env: {}, now: fixedNow, nativeScanFiles: false });
      await tuJs.setEnabled(true);
      const sJs = await tuJs.scan({ force: true });
      assert.equal(sJs.cells.length, 1);
      assert.ok(sJs.cells[0][4] > 0);

      for (const [label, hook] of [
        ['null', async () => null],
        ['ok-false', async () => [{ ok: false, error: 'too-many-events' }]],
        ['invalid-offset-neg', async () => [{ ok: true, offset: -5, events: [] }]],
        ['invalid-offset-past-eof', async () => [{ ok: true, offset: 999_999_999, events: [] }]],
        ['throw', async () => { throw new Error('native-boom'); }],
      ]) {
        const tu = createTokenUsage({ root: path.join(tmp, 'r-' + label), home, env: {}, now: fixedNow, nativeScanFiles: hook });
        await tu.setEnabled(true);
        const st = await tu.scan({ force: true });
        assert.deepEqual(st.cells, sJs.cells, `fallback ${label} cells mismatch`);
        assert.deepEqual(st.sinceBy, sJs.sinceBy, `fallback ${label} sinceBy mismatch`);
        tu.dispose();
      }

      // Security: reparse-path from native scanner MUST NOT fall back to JS readLines
      let seenRoot = null;
      const tuReparse = createTokenUsage({
        root: path.join(tmp, 'r-reparse'),
        home,
        env: {},
        now: fixedNow,
        nativeScanFiles: async jobs => {
          seenRoot = jobs[0]?.root || null;
          return [{ ok: false, error: 'reparse-path' }];
        },
      });
      await tuReparse.setEnabled(true);
      const sReparse = await tuReparse.scan({ force: true });
      assert.equal(seenRoot, path.join(home, '.claude', 'projects'));
      assert.deepEqual(sReparse.cells, [], 'reparse-path rejection must not fall back to JS readLines');
      tuReparse.dispose();

      // truncated-eof must NOT commit a stale offset past EOF (GPT A8 / GB14)
      let failOnceTrunc = true;
      const tuTruncEof = createTokenUsage({
        root: path.join(tmp, 'r-trunceof'),
        home,
        env: {},
        now: fixedNow,
        nativeScanFiles: async () => (failOnceTrunc ? (failOnceTrunc = false, [{ ok: false, error: 'truncated-eof' }]) : null),
      });
      await tuTruncEof.setEnabled(true);
      const sTrunc = await tuTruncEof.scan({ force: true });
      assert.deepEqual(sTrunc.cells, [], 'truncated-eof must abort the file commit cleanly');
      assert.equal(sTrunc.failed, 1);
      // Next scan after recovery must still read from offset 0 (no stale offset committed)
      const sTruncRecovered = await tuTruncEof.scan({ force: true });
      assert.deepEqual(sTruncRecovered.cells, sJs.cells, 'file recovered after truncated-eof must count full tokens from offset 0');
      tuTruncEof.dispose();

      // Small (<64KB) JS-only path parity: spaced JSON + nested fake rejection + Codex null total_tokens (GPT A5/A6/A7/GB16)
      const smallHome = path.join(tmp, 'small-home');
      writeJsonl(path.join(smallHome, '.claude', 'projects', 'p1', `${UUID_B}.jsonl`), [
        '{ "type" : "assistant" , "timestamp" : "2026-12-09T09:00:00+0900" , "message" : { "model" : "claude-fable-5-2" , "id" : "msg_sp_1" , "usage" : { "input_tokens" : 10 , "output_tokens" : 50 } } }',
        '{ "type" : "assistant" , "timestamp" : "2026-12-09T09:00:00+0900" , "message" : { "model" : "claude-fable-5-2" , "id" : "msg_sp_1" , "usage" : { "input_tokens" : 10 , "output_tokens" : 120 } } }',
        JSON.stringify({
          type: 'user',
          timestamp: '2026-12-09T01:02:05Z',
          payload: { message: { model: 'claude-opus-5-5', id: 'msg_fake', usage: { input_tokens: 999, output_tokens: 999 } }, type: 'assistant', uuid: 'u-f', timestamp: '2026-12-09T01:02:05Z' },
        }),
      ]);
      writeJsonl(path.join(smallHome, '.codex', 'sessions', '2026', '12', '09', `rollout-2026-12-09T09-00-00-${UUID_C}.jsonl`), [
        '{ "timestamp" : "2026-12-09T00:00:00Z" , "type" : "turn_context" , "payload" : { "model" : "gpt-6.2-sol" } }',
        JSON.stringify({ timestamp: '2026-12-09T00:00:01Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: null, input_tokens: 100, cached_input_tokens: 20, output_tokens: 40 } } } }),
        JSON.stringify({ timestamp: '2026-12-09T00:00:02Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: null, input_tokens: 150, cached_input_tokens: 30, output_tokens: 65 } } } }),
      ]);
      const tuSmall = createTokenUsage({ root: path.join(tmp, 'r-small'), home: smallHome, env: {}, now: fixedNow, nativeScanFiles: false });
      await tuSmall.setEnabled(true);
      const sSmall = await tuSmall.scan({ force: true });
      const claudeSmallCells = sSmall.cells.filter(c => c[1] === 'claude');
      const gSmall = sSmall.cells.find(c => c[1] === 'gpt');
      assert.equal(claudeSmallCells.length, 1, 'no leaked cell from nested user fake model');
      assert.ok(gSmall);
      assert.equal(claudeSmallCells[0][4], 120, 'JS path must count spaced Claude JSON and reject nested user fake');
      assert.equal(gSmall[3], 120, 'JS Codex path must emit both deltas when total_tokens is null: (100-20)+(50-10)=120');
      assert.equal(gSmall[4], 65);
      tuSmall.dispose();
      tuJs.dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ai-tokens setEnabled(false) immediately aborts in-flight nativeScanFiles and never re-creates token-usage.json after delete (GA4 / Carbon A1)', async () => {
    const tmp = mkTempDir('synk-fast-scan-abort-');
    try {
      const home = path.join(tmp, 'home');
      const root = path.join(tmp, 'root');
      writeJsonl(path.join(home, '.claude', 'projects', 'p1', `${UUID_A}.jsonl`), makeLargeClaudeLines(25, 2000));

      let capturedSignal = null;
      let startedResolve;
      const started = new Promise(r => { startedResolve = r; });
      const tu = createTokenUsage({
        root,
        home,
        env: {},
        nativeScanFiles: (_jobs, opts) => {
          capturedSignal = opts?.signal || null;
          startedResolve();
          return new Promise(() => {});
        },
      });
      await tu.setEnabled(true);
      await started;
      assert.ok(capturedSignal && !capturedSignal.aborted);

      const t0 = Date.now();
      const disabledState = await tu.setEnabled(false);
      const elapsed = Date.now() - t0;
      assert.equal(capturedSignal.aborted, true);
      assert.equal(disabledState.enabled, false);
      assert.ok(elapsed < 2000, `setEnabled(false) should cancel immediately, took ${elapsed}ms`);
      await new Promise(r => setTimeout(r, 50));
      assert.equal(fs.existsSync(path.join(root, 'token-usage.json')), false, 'token-usage.json must stay deleted after setEnabled(false)');
      tu.dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('pc-audit-native enforces timeoutMs=0 without invoking addon and prevents params.cmd override (GPT A15/A16)', async () => {
    let called = 0;
    const mockAddon = {
      run: encoded => { called++; return JSON.stringify({ ok: true, data: JSON.parse(encoded) }); },
      runAsync: async encoded => { called++; return JSON.stringify({ ok: true, data: JSON.parse(encoded) }); },
    };
    const r0 = await nativeAudit.scanOfficeJsonlAsync({ tool: 'claude', top: os.tmpdir() }, { platform: 'win32', addon: mockAddon, timeoutMs: 0 });
    const r1 = await nativeAudit.scanTokenJsonlAsync([], { platform: 'win32', addon: mockAddon, timeoutMs: 0 });
    assert.equal(r0, null);
    assert.equal(r1, null);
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

  it('token_scan_jsonl handles fast/slow Claude, spaced JSON, +0900 dedup, Codex null total_tokens, nested fake rejection, early EOF, ancestor/intermediate junctions, and live cancel', async () => {
    const tmp = mkTempDir('synk-fast-scan-tokens-');
    const outside = mkTempDir('synk-fast-scan-tok-outside-');
    try {
      const claudeFile = path.join(tmp, 'claude.jsonl');
      const codexFile = path.join(tmp, 'codex.jsonl');
      const bigPad = 'x'.repeat(2500);
      const claudeLine1 = JSON.stringify({
        message: {
          model: 'claude-opus-5-5',
          id: 'msg_01ABC123',
          content: [{ type: 'text', text: bigPad }],
          usage: { input_tokens: 120, output_tokens: 45, cache_read_input_tokens: 30, cache_creation_input_tokens: 15, output_tokens_details: { thinking_tokens: 8 } },
        },
        type: 'assistant',
        uuid: 'u-1',
        timestamp: '2026-12-09T01:02:03.456Z',
      });
      const spacedLineA = '{ "type" : "assistant" , "timestamp" : "2026-12-09T09:00:00+0900" , "message" : { "model" : "claude-fable-5-2" , "id" : "msg_spaced_1" , "usage" : { "input_tokens" : 10 , "output_tokens" : 50 } } }';
      const spacedLineB = '{ "type" : "assistant" , "timestamp" : "2026-12-09T09:00:00+0900" , "message" : { "model" : "claude-fable-5-2" , "id" : "msg_spaced_1" , "usage" : { "input_tokens" : 10 , "output_tokens" : 120 } } }';
      const claudeLineEmoji = JSON.stringify({
        type: 'assistant',
        timestamp: '2026-12-09T10:02:03+09:00',
        requestId: 'req_한글_😀',
        message: { model: 'claude-fable-5-2', usage: { input_tokens: 10, output_tokens: 20 } },
      });
      const nestedFake = JSON.stringify({
        type: 'user',
        timestamp: '2026-12-09T01:02:05Z',
        payload: { message: { model: 'claude-opus-5-5', id: 'msg_fake', usage: { input_tokens: 999, output_tokens: 999 } }, type: 'assistant', uuid: 'u-fake', timestamp: '2026-12-09T01:02:05Z' },
      });
      const partialTail = '{"type":"assistant","partial":true';
      const claudeContent = [claudeLine1, '{"type":"user","text":"skip"}', spacedLineA, spacedLineB, claudeLineEmoji, nestedFake, partialTail].join('\n');
      fs.writeFileSync(claudeFile, claudeContent, 'utf8');
      const expectedOffset = Buffer.byteLength(claudeContent, 'utf8') - Buffer.byteLength(partialTail, 'utf8');

      writeJsonl(codexFile, [
        '{ "timestamp" : "2026-12-09T00:00:00Z" , "type" : "turn_context" , "payload" : { "model" : "gpt-6.2-sol" } }',
        { timestamp: '', type: 'token_usage_record', payload: { usage: { input_tokens: 1, output_tokens: 1 } } },
        { timestamp: '2026-12-09T00:00:01Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: null, input_tokens: 100, cached_input_tokens: 20, output_tokens: 40, reasoning_output_tokens: 5 } } } },
        { timestamp: '2026-12-09T00:00:02Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: null, input_tokens: 150, cached_input_tokens: 30, output_tokens: 65, reasoning_output_tokens: 9 } } } },
        { timestamp: '2026-12-09T00:00:03Z', type: 'token_usage_record', payload: { usage: { input_tokens: 50, cached_input_tokens: 10, output_tokens: 25, cache_write_input_tokens: 3, reasoning_output_tokens: 4 } } },
      ]);

      // Intermediate junction + ancestor-above-root junction (GPT B5)
      const outsideDir = path.join(outside, 'secret');
      const outsideProjects = path.join(outsideDir, 'projects');
      const outsideFile = path.join(outsideProjects, 'leak.jsonl');
      writeJsonl(outsideFile, [claudeLine1]);
      const juncDir = path.join(tmp, 'linked-sub');
      linkDir(outsideDir, juncDir);
      const viaAncestorJunc = path.join(juncDir, 'projects', 'leak.jsonl');
      const ancestorRoot = path.join(juncDir, 'projects'); // regular dir inside a junctioned parent!

      const stClaude = fs.statSync(claudeFile);
      const stCodex = fs.statSync(codexFile);
      const stOutside = fs.statSync(outsideFile);
      const res = await nativeAudit.scanTokenJsonlAsync([
        { path: claudeFile, root: tmp, service: 'claude', offset: 0, size: stClaude.size },
        { path: codexFile, root: tmp, service: 'gpt', offset: 0, size: stCodex.size },
        { path: claudeFile, root: tmp, service: 'claude', offset: 0, size: stClaude.size + 100 },
        { path: viaAncestorJunc, root: ancestorRoot, service: 'claude', offset: 0, size: stOutside.size },
        { path: viaAncestorJunc, service: 'claude', offset: 0, size: stOutside.size },
      ]);
      assert.ok(Array.isArray(res) && res.length === 5);
      assert.equal(res[0].ok, true);
      assert.equal(res[0].offset, expectedOffset);
      assert.equal(res[0].events.length, 3);
      assert.equal(res[0].events[1].out, 120);

      assert.equal(res[1].ok, true);
      assert.equal(res[1].events.length, 3, 'empty-ts usage_record must not suppress token_count; null total_tokens must not dedup');
      assert.equal(res[1].events[1].in, 40);
      assert.equal(res[1].state.rec, true);

      assert.equal(res[2].ok, false);
      assert.equal(res[2].error, 'truncated-eof');
      assert.equal(res[3].ok, false);
      assert.equal(res[3].error, 'reparse-path', 'junction above root must be rejected');
      assert.equal(res[4].ok, false);
      assert.equal(res[4].error, 'reparse-path');

      // Live Rust `cancel` command & in-flight AbortSignal check (GPT A9 / CB4 / GB11)
      const cancelUnknown = nativeAudit.runNativeCommand({ cmd: 'cancel', cancelId: 'nonexistent-id' });
      assert.deepEqual(cancelUnknown, { cancelled: false });
      const bigFile = path.join(tmp, 'big-cancel.jsonl');
      writeJsonl(bigFile, makeLargeClaudeLines(2500, 1500));
      const stBig = fs.statSync(bigFile);
      const acLive = new AbortController();
      const t0 = Date.now();
      const livePromise = nativeAudit.scanTokenJsonlAsync(
        Array.from({ length: 12 }, () => ({ path: bigFile, root: tmp, service: 'claude', offset: 0, size: stBig.size })),
        { signal: acLive.signal, timeoutMs: 30000 },
      );
      setTimeout(() => acLive.abort(), 5);
      const liveRes = await livePromise;
      assert.equal(liveRes, null, 'in-flight native scan must cancel immediately on AbortSignal');
      assert.ok(Date.now() - t0 < 5000, 'in-flight cancel must resolve promptly without waiting for full timeout');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('createTokenUsage E2E parity: >64KB native initial scan + <64KB JS incremental append match pure JS (A1/GA5/CA1/CA4/GPT A14)', async () => {
    const tmp = mkTempDir('synk-fast-scan-e2e-tok-');
    const outside = mkTempDir('synk-fast-scan-e2e-outside-');
    try {
      const home = path.join(tmp, 'home');
      const rootNative = path.join(tmp, 'root-native');
      const rootJs = path.join(tmp, 'root-js');
      const claudeFile = path.join(home, '.claude', 'projects', 'p1', `${UUID_A}.jsonl`);
      const codexFile = path.join(home, '.codex', 'sessions', '2026', '12', '09', `rollout-2026-12-09T09-00-00-${UUID_B}.jsonl`);
      writeJsonl(claudeFile, makeLargeClaudeLines(40, 2000));
      writeJsonl(codexFile, makeLargeCodexLines(40, 2000));

      // Outside junctioned project with DISTINCT model & unique message IDs (GPT A14)
      const outsideProj = path.join(outside, 'leak-proj');
      writeJsonl(path.join(outsideProj, `${UUID_C}.jsonl`), makeLargeClaudeLines(5, 2000, 'claude-leaked-model', 'msg_leak_'));
      linkDir(outsideProj, path.join(home, '.claude', 'projects', 'linked-escape'));

      const fixedNow = () => Date.parse('2026-12-09T09:00:00Z');
      let nativeSucceeded = 0;
      const tuNative = createTokenUsage({
        root: rootNative,
        home,
        env: {},
        now: fixedNow,
        nativeScanFiles: async (jobs, opts) => {
          const res = await nativeAudit.scanTokenJsonlAsync(jobs, opts);
          if (Array.isArray(res)) nativeSucceeded += res.filter(r => r && r.ok === true).length;
          return res;
        },
      });
      const tuJs = createTokenUsage({ root: rootJs, home, env: {}, now: fixedNow, nativeScanFiles: false });
      await tuNative.setEnabled(true);
      await tuJs.setEnabled(true);
      const [sNative, sJs] = await Promise.all([tuNative.scan({ force: true }), tuJs.scan({ force: true })]);

      assert.ok(nativeSucceeded >= 2);
      assert.equal(sNative.tools.claude, 1, 'junctioned outside file must not be discovered');
      assert.equal(sNative.cells.length, 2);
      assert.ok(sNative.cells.every(c => c[2] !== 'claude-leaked-model'));
      assert.deepEqual(sNative.cells, sJs.cells);
      assert.deepEqual(sNative.sinceBy, sJs.sinceBy);

      // Phase 2 (CA4): Append <64KB incremental lines to both Claude (streaming upgrade of last id + new id)
      // and Codex (token_usage_record inheriting st.model & st.rec from native scan), then verify JS resume parity!
      fs.appendFileSync(claudeFile, [
        JSON.stringify({ message: { model: 'claude-opus-5-5', id: 'msg_e2e_39', usage: { input_tokens: 139, output_tokens: 150, cache_read_input_tokens: 10, cache_creation_input_tokens: 5 } }, type: 'assistant', uuid: 'u-inc-1', timestamp: '2026-12-09T02:00:00.000Z' }),
        JSON.stringify({ message: { model: 'claude-opus-5-5', id: 'msg_e2e_40', usage: { input_tokens: 20, output_tokens: 30, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, type: 'assistant', uuid: 'u-inc-2', timestamp: '2026-12-09T02:01:00.000Z' }),
      ].join('\n') + '\n', 'utf8');
      fs.appendFileSync(codexFile, [
        JSON.stringify({ timestamp: '2026-12-09T02:00:00Z', type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 999, output_tokens: 999 } } } }),
        JSON.stringify({ timestamp: '2026-12-09T02:00:01Z', type: 'token_usage_record', payload: { usage: { input_tokens: 70, cached_input_tokens: 10, output_tokens: 15, reasoning_output_tokens: 2 } } }),
      ].join('\n') + '\n', 'utf8');

      const nativeBeforePhase2 = nativeSucceeded;
      const [sNative2, sJs2] = await Promise.all([tuNative.scan({ force: true }), tuJs.scan({ force: true })]);
      assert.equal(nativeSucceeded, nativeBeforePhase2, 'Phase 2 (<64KB delta) must resume via JS path inheriting native state (GB13)');
      assert.deepEqual(sNative2.cells, sJs2.cells, 'native initial + JS incremental append must match pure JS');
      const gptCell2 = sNative2.cells.find(c => c[1] === 'gpt');
      assert.equal(gptCell2[2], 'gpt-6.2-sol', 'resumed Codex must inherit model from native state');
      assert.equal(gptCell2[8], 41, 'resumed Codex must ignore token_count after native rec=true and count only token_usage_record');

      tuNative.dispose();
      tuJs.dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
