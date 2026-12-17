'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { compare } = require('../tools/공개화면대조.js');

function sample(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-compare-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const prior = path.join(root, 'prior'), dir = path.join(root, 'site-check-shots');
  function put(folder, name, data) {
    const dest = path.join(folder, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, typeof data === 'string' ? data : JSON.stringify(data));
  }
  function pair(folder, page, version) {
    return Object.fromEntries(['desktop', 'mobile'].map(device => {
      const file = device + '/' + page + '.jpg';
      const data = file + (device === 'desktop' ? version : '');
      put(folder, file, data);
      return [device, { file, sha256: createHash('sha256').update(data).digest('hex'), cssHeight: 700 }];
    }));
  }
  const old = { run: 123, commit: 'a'.repeat(40), env: { os: 'ubuntu24' }, shots: { '/': pair(prior, 'home', '1') } };
  const m = { ...old, run: 124, commit: 'b'.repeat(40), shots: { '/': pair(dir, 'home', '2'), '/new/': pair(dir, 'new', '1') } };
  const v = { checked: 4, run: 124, baseline: { run: 123, commit: old.commit }, same: 2, changed: [], tiny: [],
    missing: ['desktop', 'mobile'].map(device => ({ device, route: '/new/' })),
    layout: [], near: [], removed: [], unstable: [], errors: [] };
  const report = { status: 'passed', visual: v, problems: [], a11y: { checked: 4, fresh: [], errors: [] } };
  put(prior, 'manifest.json', old);
  put(prior, 'axe.json', {});
  put(dir, 'baseline-axe-before.json', {});
  return { v, old, m, report, run(previous) {
    put(dir, 'baseline-before.json', old);
    put(dir, 'manifest.json', m);
    put(root, 'site-check-result/result.json', report);
    return compare(root, prior, previous);
  } };
}

test('자동 비교를 통과한 파일 차이와 신규 양쪽 기기를 빠짐없이 보인다', t => {
  const f = sample(t), first = f.run();
  assert.deepEqual(first.counts, { exact: 1, within: 1, tiny: 0, changed: 0, missing: 2 });
  assert.deepEqual(first.inspect, ['/|desktop', '/new/|desktop', '/new/|mobile']);
  f.v.same--;
  f.v.changed.push({ route: '/', device: 'desktop' });
  f.v.near.push({ route: '/', device: 'desktop' });
  const next = f.run(first);
  assert.deepEqual(next.inspect, first.inspect);
  assert.ok(!next.rows[0].repeated && next.rows[0].near && next.rows[0].kind === 'changed');
  assert.equal(f.run(next).rows[0].repeated, true);
  next.rows[0].before = 'c'.repeat(64);
  assert.equal(f.run(next).rows[0].repeated, false);
});

for (const [name, change] of [
  ['실패한 회차', f => { f.report.status = 'failed'; }],
  ['다른 회차', f => f.v.run++],
  ['기준 교체', f => f.old.run++],
  ['촬영 환경 교체', f => { f.m.env = { os: 'other' }; }],
  ['한쪽 기기 누락', f => { delete f.m.shots['/'].mobile; }],
  ['검사 수 불일치', f => f.report.a11y.checked--],
  ['파일 위변조', f => { f.m.shots['/'].desktop.sha256 = 'd'.repeat(64); }],
  ['폴더 이탈', f => { f.m.shots['/'].desktop.file = 'desktop/../desktop/home.jpg'; }],
  ['파일 중복', f => { f.m.shots['/new/'].mobile = f.m.shots['/'].mobile; }],
  ['신규 목록 누락', f => f.v.missing.pop()],
  ['접근성 위반', f => f.report.a11y.fresh.push('contrast')],
  ['불안정한 촬영', f => f.v.unstable.push('/')]
]) test(name + ' 때는 대조를 멈춘다', t => {
  const f = sample(t);
  change(f);
  assert.throws(() => f.run(), { code: 'ERR_ASSERTION' });
});
