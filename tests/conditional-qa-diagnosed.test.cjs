'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const github = require('../tools/conditional-qa/github.cjs');
const { failureText, republishFailures } = require('../tools/conditional-qa/worker.cjs');
const localStatus = require('../tools/conditional-qa/local-status.cjs');
const { 실패읽기 } = require('../tools/ci빨간불.js');
const { readManifest } = require('../tools/conditional-qa/contract.cjs');

const root = path.resolve(__dirname, '..');
const manifest = readManifest(root), manifestCases = new Map(manifest.cases.map(row => [row.id, row]));
const INCOMPLETE = 'Local verification incomplete; inspect the private worker receipt';
const NOW = Date.parse('2026-11-05T00:00:00Z'), createdAt = '2026-11-04T23:00:00Z';
const sha = letter => letter.repeat(40);
const row = (letter, state, description) => ({ commit: sha(letter), committedAt: '2026-11-04T22:00:00Z', manifest: { count: 79, digest: 'x' }, status: state ? { state, description, createdAt } : null });
const receipt = (t, values) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-qa-diagnosed-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'result.json'), JSON.stringify(values)); return folder;
};
const failedReceipt = { expected: 3, passed: 2, sourceUnchanged: true, inputsUnchanged: true, rows: [{ id: 'S001', status: 'pass' }, { id: 'S070', status: 'fail' }, { id: 'S002', status: 'pass' }] };
const range = { cases: ['S070'], from: sha('c'), fixedBy: sha('a'), cause: 'the test waits for a card the app replaced' };

test('the public failure line names case ids, fits a status and never reads as a pass', () => {
  assert.equal(github.failureDescription(78, 79, ['S070']), 'FAIL 78/79: S070');
  assert.deepEqual(github.failedCases('FAIL 76/79: S001 S087 S098'), { ids: ['S001', 'S087', 'S098'], complete: true });
  assert.equal(github.failedCases(INCOMPLETE), null);
  assert.equal(github.accepted({ state: 'failure', description: 'FAIL 78/79: S070' }, 79, 'x'.repeat(16)), false);
  const many = Array.from({ length: 79 }, (_, index) => `S${String(index + 1).padStart(3, '0')}`), long = github.failureDescription(0, 79, many);
  assert.ok(long.length <= 140); assert.doesNotThrow(() => github.publish(sha('a'), 'failure', long, () => ({})));
  const read = github.failedCases(long);
  assert.equal(read.complete, false, 'a shortened list says so'); assert.deepEqual(read.ids, many.slice(0, read.ids.length));
});

test('the worker names cases only when the tests themselves failed on unchanged source and inputs', t => {
  assert.equal(failureText(receipt(t, failedReceipt)), 'FAIL 2/3: S070');
  for (const changed of [{ sourceUnchanged: false }, { inputsUnchanged: false }, { rows: failedReceipt.rows.slice(0, 2) }, { rows: failedReceipt.rows.map(item => ({ ...item, status: 'pass' })) }, { rows: [{ id: '../private', status: 'fail' }, ...failedReceipt.rows.slice(1)] }])
    assert.equal(failureText(receipt(t, { ...failedReceipt, ...changed })), INCOMPLETE, JSON.stringify(changed));
  assert.equal(failureText(path.join(os.tmpdir(), 'synk-qa-no-such-receipt')), INCOMPLETE);
  assert.equal(failureText(undefined), INCOMPLETE);
});

test('a failure published late carries the same case names', t => {
  const output = receipt(t, failedReceipt), sent = [], queue = { items: [{ commit: sha('a'), status: 'failed', publicationError: true, output }, { commit: sha('b'), status: 'failed', publicationError: true }] };
  republishFailures(queue, (commit, state, text) => sent.push([commit, state, text]));
  assert.deepEqual(sent, [[sha('a'), 'failure', 'FAIL 2/3: S070'], [sha('b'), 'failure', INCOMPLETE]]);
});

test('an undiagnosed failure alerts with its test, file and receipt', () => {
  const result = localStatus.judge([row('a', 'failure', 'FAIL 78/79: S070')], { now: NOW, manifestCases });
  assert.equal(result.ok, false);
  const text = localStatus.report(result), log = text.split('\n').map(line => `status\tread\t2026-11-05T00:00:00.0000000Z ${line}`).join('\n'), read = 실패읽기(log);
  assert.equal(read.시험.length, 1);
  assert.equal(read.시험[0].위치, 'experiences/synk-world-app/qa/account-browser.test.mjs');
  assert.match(read.시험[0].이름, /^local verification failed at a{40}: S070 actual Chromium/);
  assert.match(read.시험[0].안내[0], /SYNK-conditional-qa\/runs\/a{40}-\*\/result\.json/);
});

test('mixed or truncated failures stay red without pointing only at the first backup test', () => {
  const check = description => {
    const result = localStatus.judge([row('a', 'failure', description)], { now: NOW, manifestCases });
    assert.equal(result.ok, false);
    assert.equal(result.problems.length, 1);
    const report = localStatus.report(result);
    assert.match(report, /not ok 1 - local verification failed at a{40}: S030/);
    assert.match(report, /phases\[\]\.unexpectedFailures/);
    return report;
  };
  for (const description of ['FAIL 76/79: S030 S031 S035', 'FAIL 75/79: S030 S031 +2', 'FAIL 77/79: S030 S9999'])
    assert.doesNotMatch(check(description), /location:/);
  assert.match(check('FAIL 77/79: S030 S031'), /location: 'tests\/large-backup-receipt\.test\.cjs'/);
});

test('a plain line still alerts in the old form', () => {
  const result = localStatus.judge([row('a', 'failure', INCOMPLETE)], { now: NOW, manifestCases });
  assert.deepEqual(result.problems, [`local verification failed at ${sha('a')}`]);
});

test('a reviewed trace leaves the failure on its commit and requires the original status or an exact worker diagnosis', () => {
  const manifest = { count: 85, digest: 'f'.repeat(64) }, statusId = 'SC_reviewed';
  const trace = { ...range, kind: 'trace', cases: ['S122'], reviewedStatuses: [
    { commit: sha('b'), statusId, manifest: manifest.digest, receiptSha256: 'd'.repeat(64) },
  ] };
  const stamped = github.traceDescription(manifest.count, manifest.digest, 'S122');
  function judge(description, { id = statusId, commit = 'b', state = 'failure', inventory = manifest } = {}) {
    const item = row(commit, state, description);
    item.status.id = id; item.manifest = inventory;
    const rows = [row('a', null), row('b', null), row('c', null), row('d', null)];
    rows[rows.findIndex(r => r.commit === item.commit)] = item;
    return localStatus.judge(rows, { now: NOW, diagnosed: [trace] });
  }
  for (const result of [judge(INCOMPLETE), judge(stamped, { id: 'SC_new' })]) {
    assert.deepEqual(result.failed, [sha('b')]);
    assert.equal(result.passed, 0);
    assert.deepEqual(result.explained.map(r => r.commit), [sha('b')]);
  }
  for (const [description, options] of [
    [INCOMPLETE, { id: 'SC_new' }], [INCOMPLETE, { commit: 'c' }], [INCOMPLETE, { state: 'error' }],
    [INCOMPLETE, { inventory: { ...manifest, digest: 'a'.repeat(64) } }],
    [stamped, { commit: 'a' }], [stamped, { commit: 'd' }], [stamped, { state: 'error' }],
    [stamped, { inventory: { ...manifest, count: 84 } }], [stamped + ' S123', {}],
    ['FAIL 84/85: S122', {}], [stamped.replace('S122', 'S120'), {}],
  ]) {
    const result = judge(description, options);
    assert.equal(result.explained.length, 0);
    assert.ok(result.problems.some(p => p.includes('local verification failed')));
  }
});

test('the ledger stops the alert only for its cases inside its range, and the failure stays listed', () => {
  const line = [row('a', 'success', 'x'), row('b', 'failure', 'FAIL 78/79: S070'), row('c', 'failure', 'FAIL 78/79: S070'), row('d', 'failure', 'FAIL 78/79: S070')];
  // Newest first: a is the fix, b and c hold the bad test, d is older than the range.
  const result = localStatus.judge(line, { now: NOW, diagnosed: [range], manifestCases });
  assert.deepEqual(result.explained.map(item => item.commit), [sha('b'), sha('c')]);
  assert.deepEqual(result.problems.filter(text => text.includes('verification failed')), [`local verification failed at ${sha('d')}: S070 ${manifestCases.get('S070').name}`]);
  assert.deepEqual(result.failed, [sha('b'), sha('c'), sha('d')], 'still a failure on the commit');
  const text = localStatus.report(result);
  assert.match(text, new RegExp(`failed, kept until a retry passes: ${sha('b')} S070`));
  assert.match(text, new RegExp(`diagnosed, no alert: ${sha('b')} S070 — the test waits for a card the app replaced \\(fixed by a{12}\\)`));
  assert.equal(result.passed, 0, 'never counted as passed');
});

test('a second failed case, a partial list or a plain line is not explained by a range', () => {
  const line = description => [row('a', 'success', 'x'), row('b', 'failure', description), row('c', null)];
  for (const description of ['FAIL 77/79: S070 S072', 'FAIL 0/79: S070 +40', INCOMPLETE]) {
    const result = localStatus.judge(line(description), { now: NOW, diagnosed: [range], manifestCases });
    assert.deepEqual(result.explained, [], description); assert.match(result.problems.join(), /local verification failed at b{40}/, description);
  }
  assert.ok(localStatus.judge(line('FAIL 78/79: S070'), { now: NOW, diagnosed: [range], manifestCases }).explained.length);
});

test('a diagnosed group can require every named case on the same failed run', () => {
  const known = { ...range, cases: ['S070', 'S072', 'S074', 'S095'], exactCases: true };
  const judge = (message, commit = 'b') => localStatus.judge(
    [row('a', commit === 'a' ? 'failure' : null, message), row('b', commit === 'b' ? 'failure' : null, message), row('c', null)],
    { now: NOW, diagnosed: [known], manifestCases });
  const exact = 'FAIL 75/79: S095 S070 S074 S072';
  assert.deepEqual(judge(exact).explained.map(x => x.commit), [sha('b')]);
  assert.ok(judge(exact).failed.includes(sha('b')));
  for (const [line, commit] of [
    ['FAIL 78/79: S070', 'b'], ['FAIL 74/79: S095 S070 S074 S072 S001', 'b'],
    ['FAIL 75/79: S070 S070 S070 S070', 'b'],
    ['FAIL 70/79: S095 S070 S074 S072', 'b'],
    ['FAIL 74/79: S095 S070 S074 S072 +1', 'b'], [exact, 'a'],
  ]) {
    const result = judge(line, commit);
    assert.deepEqual(result.explained, []);
    assert.ok(result.problems.some(text => text.includes('local verification failed')));
  }
});
test('S410의 격리 건수 기대값이 틀린 구간에서도 단독 실패만 설명한다', () => {
  const from = '9ddf8a991f6ffe6bab03efa2ff8bb0eb546b0438', fixedBy = 'c5237f6f77b375a2a3c8adb427e8b31f6ccecbaa';
  const old = '49f4939a13442e111b151e53c109db01620d5e70';
  const diagnosed = localStatus.readDiagnosed().filter(span => span.from === from);
  assert.equal(diagnosed.length, 1);
  assert.equal(diagnosed[0].evidence, 'tools/conditional-qa/README.md#s410-spool-count');
  const check = (target, message) => localStatus.judge(
    [sha('b'), fixedBy, old, from, sha('e')].map(commit => ({
      ...row('a', commit === target ? 'failure' : null, message), commit, manifest: { count: 191, digest: 'x' },
    })), { now: NOW, diagnosed, manifestCases });
  const one = 'FAIL 190/191: S410';
  const prev = 'b3b5bba05955dd158d25557a65038c566f40b01f';
  const start = '22b57e0a2ae448f9517eeb7726bbbde572b4acd3';
  const both = localStatus.readDiagnosed().filter(span => [start, from].includes(span.from));
  assert.equal(both.length, 2);
  const together = (target, message) => localStatus.judge(
    [fixedBy, old, from, prev, start].map(commit => ({
      ...row('a', commit === target ? 'failure' : null, message), commit, manifest: { count: 191, digest: 'x' },
    })), { now: NOW, diagnosed: both, manifestCases });
  for (const [target, code] of [[prev, 'S101'], [from, 'S410']]) {
    assert.equal(together(target, 'FAIL 190/191: '+code).ok, true);
    assert.equal(together(target, 'FAIL 189/191: S410 S101').ok, false);
  }
  assert.equal(together(prev, one).ok, false);
  assert.equal(together(from, 'FAIL 190/191: S101').ok, false);
  assert.equal(together(fixedBy, one).ok, false);
  for (const target of [from, old]) {
    const result = check(target, one);
    assert.equal(result.ok, true);
    assert.deepEqual(result.failed, [target]);
    assert.deepEqual(result.explained.map(entry => entry.commit), [target]);
    assert.equal(result.passed, 0);
  }
  for (const [target, message] of [
    [sha('e'), one], [fixedBy, one], [sha('b'), one], [old, INCOMPLETE],
    [old, 'FAIL 189/191: S390 S410'], [old, 'FAIL 189/191: S410 S101'],
    [old, 'FAIL 189/191: S410'], [old, 'FAIL 190/191: S390'], [old, 'FAIL 190/191: S410 +1'],
  ]) {
    const result = check(target, message);
    assert.equal(result.ok, false);
    assert.deepEqual(result.explained, []);
  }
});

test('S101 과제 첨삭의 옛 회사 화면 경로 오류만 설명하고 원래 실패 판정을 남긴다', () => {
  const from = '22b57e0a2ae448f9517eeb7726bbbde572b4acd3';
  const old = 'ccb183e5cf6a1a02f31ffd821153f571dda6d980';
  const fixedBy = '9ddf8a991f6ffe6bab03efa2ff8bb0eb546b0438';
  const diagnosed = localStatus.readDiagnosed().filter(span => span.from === from);
  assert.equal(diagnosed.length, 1);
  assert.equal(diagnosed[0].exactCases, true);
  const check = (target, message) => localStatus.judge(
    [sha('b'), fixedBy, old, from, sha('e')].map(commit => ({
      ...row('a', commit === target ? 'failure' : null, message), commit, manifest: { count: 188, digest: 'x' },
    })), { now: NOW, diagnosed, manifestCases });
  for (const target of [from, old]) {
    const result = check(target, 'FAIL 187/188: S101');
    assert.deepEqual(result.explained.map(entry => entry.commit), [target]);
    assert.deepEqual(result.failed, [target]);
    assert.equal(result.passed, 0);
    assert.equal(result.ok, true);
  }
  for (const [target, message] of [
    [sha('e'), 'FAIL 187/188: S101'], [fixedBy, 'FAIL 187/188: S101'], [sha('b'), 'FAIL 187/188: S101'],
    [old, 'FAIL 186/188: S101 S390'], [old, 'FAIL 187/188: S390'], [old, 'FAIL 186/188: S101'],
    [old, 'FAIL 185/186: S101'], [old, 'FAIL 186/188: S101 +1'],
  ]) {
    const result = check(target, message);
    assert.deepEqual(result.explained, []);
    assert.equal(result.ok, false);
  }
});

test('S410 이름이 달랐던 구간에서 그 번호만 빠진 옛 실패를 설명하고 실패 기록은 보존한다', () => {
  const from = 'aeebd47cb759c7535ecee32b668bc596dd1256df';
  const fixedBy = '8394a765e4f1983b9ff1057ef775508ddc60de26';
  const old = '0c28a5fe0791fdf2446c69b0c2abd1fb8eb4653a';
  const diagnosed = localStatus.readDiagnosed().filter(x => x.from === from);
  const check = (description, target = old) => localStatus.judge(
    [fixedBy, old, from, sha('f')].map(commit => ({
      ...row('a', commit === target ? 'failure' : null, description), commit,
      manifest: { count: commit === from ? 186 : 188, digest: 'x' },
    })), { now: NOW, diagnosed, manifestCases });
  for (const [message, commit] of [['FAIL 187/188: S410', old], ['FAIL 185/186: S410', from]]) {
    const r = check(message, commit);
    assert.deepEqual(r.explained.map(x => x.commit), [commit]);
    assert.deepEqual(r.failed, [commit]);
    assert.equal(r.passed, 0);
    assert.equal(r.ok, true);
  }
  for (const [message, commit] of [
    ['FAIL 187/188: S410', fixedBy], ['FAIL 187/188: S410', sha('f')],
    ['FAIL 186/188: S390 S410', old], ['FAIL 186/188: S410 S451', old],
    ['FAIL 187/188: S390', old], ['FAIL 186/188: S410', old],
  ]) {
    const r = check(message, commit);
    assert.deepEqual(r.explained, []);
    assert.ok(r.problems.some(x => x.includes('local verification failed')));
  }
});

test('a range that is not on the master line turns red instead of hiding anything', () => {
  const result = localStatus.judge([row('a', 'success', 'x'), row('b', 'failure', 'FAIL 78/79: S070')], { now: NOW, diagnosed: [range], manifestCases });
  assert.match(result.problems.join('\n'), /diagnosed range c{40} to a{40} is not on the master line/);
  assert.match(result.problems.join('\n'), /local verification failed at b{40}: S070/);
  const reversed = { ...range, from: sha('a'), fixedBy: sha('c') };
  assert.match(localStatus.judge([row('a', 'success', 'x'), row('c', 'failure', 'FAIL 78/79: S070')], { now: NOW, diagnosed: [reversed], manifestCases }).problems.join(), /not on the master line/);
});

// 11-08 the status read stops at the alert horizon, so a range written days ago leaves the rows; that alone must not turn red.
test('when the read ends at the horizon, a range older than the rows is skipped and one that starts before them still explains', () => {
  const rows = [row('a', 'success', 'x'), row('b', 'failure', 'FAIL 78/79: S070')];
  const older = { ...range, from: sha('e'), fixedBy: sha('d') };
  assert.match(localStatus.judge(rows, { now: NOW, diagnosed: [older], manifestCases }).problems.join(), /not on the master line/, 'a full read still refuses it');
  const skipped = localStatus.judge(rows, { now: NOW, truncated: true, diagnosed: [older], manifestCases });
  assert.doesNotMatch(skipped.problems.join(), /not on the master line/); assert.match(skipped.problems.join(), /failed at b{40}: S070/);
  const starts = localStatus.judge(rows, { now: NOW, truncated: true, diagnosed: [{ ...range, from: sha('e') }], manifestCases });
  assert.deepEqual(starts.explained.map(x => x.commit), [sha('b')]); assert.doesNotMatch(starts.problems.join(), /failed at b|not on the master line/);
  const noEnd = localStatus.judge(rows, { now: NOW, truncated: true, diagnosed: [{ ...range, from: sha('b'), fixedBy: sha('z') }], manifestCases });
  assert.match(noEnd.problems.join(), /not on the master line/, 'a fixedBy that is not read while its from is still is broken');
});

// 11-08 acd9aba92: reads end on page boundaries and one ended exactly on a fixedBy, so three runs turned red and the next push was green.
test('a read that ends exactly on fixedBy holds nothing of the range and is not a broken range, but the failure of fixedBy itself still alerts', () => {
  const rows = [row('a', 'success', 'x'), row('b', 'failure', 'FAIL 78/79: S070')];
  const endsOnFix = { ...range, from: sha('e'), fixedBy: sha('b') };
  const result = localStatus.judge(rows, { now: NOW, truncated: true, diagnosed: [endsOnFix], manifestCases });
  assert.doesNotMatch(result.problems.join(), /not on the master line/);
  assert.deepEqual(result.explained, []);
  assert.match(result.problems.join(), /failed at b{40}: S070/);
  assert.match(localStatus.judge(rows, { now: NOW, diagnosed: [endsOnFix], manifestCases }).problems.join(), /not on the master line/, 'a full read still refuses it');
  const reversed = localStatus.judge(rows, { now: NOW, truncated: true, diagnosed: [{ ...range, from: sha('b'), fixedBy: sha('a') }, { ...range, from: sha('a'), fixedBy: sha('b') }], manifestCases });
  assert.equal(reversed.problems.filter(text => /not on the master line/.test(text)).length, 1, 'both ends read and the wrong way round stays broken');
});

test('the ledger on master is well formed and every entry names a local case', t => {
  const ranges = localStatus.readDiagnosed();
  assert.ok(ranges.length >= 1);
  for (const item of ranges) { assert.notEqual(item.from, item.fixedBy); for (const id of item.cases) assert.equal(manifestCases.get(id).route, 'local'); }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-qa-diagnosed-')), file = path.join(folder, 'bad.json');
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const bad = change => { fs.writeFileSync(file, JSON.stringify({ version: 1, ranges: [{ ...range, ...change }] })); return () => localStatus.readDiagnosed(file, manifest); };
  assert.doesNotThrow(bad({}));
  const reviewed = { commit: sha('b'), statusId: 'SC_x', manifest: 'a'.repeat(64), receiptSha256: 'c'.repeat(64) };
  assert.throws(bad({ reviewedStatuses: [reviewed] }), /trace range/);
  for (const entry of [{ ...reviewed, receiptSha256: '' }, { ...reviewed, statusId: '' }, { ...reviewed, manifest: 'unknown' }]) {
    assert.throws(bad({ kind: 'trace', reviewedStatuses: [entry] }), /reviewed trace receipt/);
  }
  assert.throws(bad({ kind: 'trace', reviewedStatuses: [reviewed, reviewed] }), /reviewed trace receipt/);
  assert.throws(bad({ exactCases: 'yes' }), /Invalid diagnosed range/);
  assert.throws(bad({ exactCases: true, cases: ['S070', 'S070'] }), /Invalid diagnosed range/);
  for (const change of [{ cases: [] }, { cases: ['S999'] }, { cases: [manifest.cases.find(item => item.route !== 'local').id] }, { from: 'abc' }, { fixedBy: range.from }, { cause: ' ' }]) assert.throws(bad(change), /Invalid diagnosed range/, JSON.stringify(change));
});
