#!/usr/bin/env node
'use strict';
// gh run download <회차> -R unmet23-lab/synk-policy --dir <폴더> 로 받은 자료만 읽는다.
// node tools/공개화면대조.js <폴더> <당시 .github/site-check/baseline 폴더> [직전 대조 JSON]
// 기준 변경이나 자동 승인은 하지 않는다. previous는 새로 볼 곳의 순서만 정한다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const devices = ['desktop', 'mobile'];
const key = ({ route, device }) => route + '|' + device;
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8').replace(/^\uFEFF/, ''));

function checkFile(dir, device, shot, seen) {
  const { file, sha256, cssHeight } = shot;
  assert.ok(typeof file === 'string' && /^(desktop|mobile)\/[a-z0-9~_.-]+\.jpg$/i.test(file)
    && file.startsWith(device + '/'), '사진 경로 오류 ' + file);
  assert.ok(!seen.has(file.toLowerCase()), '사진 경로 중복 ' + file);
  seen.add(file.toLowerCase());
  assert.ok(Number.isSafeInteger(cssHeight) && cssHeight > 0, '화면 높이 오류 ' + file);
  const full = path.join(dir, file);
  assert.equal(path.relative(fs.realpathSync(dir), fs.realpathSync(full)), path.normalize(file), '사진 경로 이탈 ' + file);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex'), sha256, '사진 불일치 ' + file);
}

function compare(root, baseline, previous) {
  const dir = path.join(root, 'site-check-shots');
  const m = read(dir, 'manifest.json'), old = read(dir, 'baseline-before.json');
  const result = read(root, 'site-check-result/result.json'), v = result.visual;
  assert.ok(['passed', 'transient-recovered'].includes(result.status), '완료된 검사만 대조한다');
  assert.deepEqual(old, read(baseline, 'manifest.json'), '촬영 이후 기준이 바뀌었다');
  assert.deepEqual(read(dir, 'baseline-axe-before.json'), read(baseline, 'axe.json'), '접근성 기준이 바뀌었다');
  assert.deepEqual(m.env, old.env, '촬영 환경이 다르다');
  assert.ok(Number.isSafeInteger(m.run) && m.run > 0 && /^[0-9a-f]{40}$/.test(m.commit));
  assert.equal(v.run, m.run, '다른 회차의 결과');
  assert.equal(v.baseline.run, old.run);
  assert.equal(v.baseline.commit, old.commit);
  assert.ok(!v.envChanged && Object.keys(old.shots).length > 0, '환경 변경 또는 빈 기준');
  for (const list of [result.problems, result.a11y.errors, result.a11y.fresh, v.layout, v.unstable, v.removed, v.errors]) {
    assert.deepEqual(list, [], '해결할 검사 항목이 남았다');
  }
  const rows = [], seen = new Set(), prior = new Set(), labels = new Map();
  for (const name of ['changed', 'missing', 'tiny']) for (const x of v[name]) {
    assert.ok(!labels.has(key(x)), '중복 판정 ' + key(x));
    labels.set(key(x), name);
  }
  const near = new Set(v.near.map(key));
  const earlier = new Map((previous?.rows || []).map(row => [key(row), row]));
  for (const route of Object.keys(old.shots)) {
    assert.ok(Object.hasOwn(m.shots, route), '기존 주소 누락 ' + route);
    assert.deepEqual(Object.keys(old.shots[route]).sort(), devices);
  }
  for (const [route, pair] of Object.entries(m.shots)) {
    assert.deepEqual(Object.keys(pair).sort(), devices, '기기 누락 ' + route);
    for (const device of devices) {
      const shot = pair[device], before = old.shots[route]?.[device], id = key({ route, device });
      checkFile(dir, device, shot, seen);
      if (before) checkFile(baseline, device, before, prior);
      assert.equal(labels.get(id) === 'missing', !before, '신규 판정 불일치 ' + id);
      const same = before?.sha256 === shot.sha256;
      if (same) assert.ok(!labels.has(id), '파일 판정 불일치 ' + id);
      const kind = same ? 'exact' : labels.get(id) || 'within';
      const last = earlier.get(id);
      const repeated = Boolean(last && last.before === (before?.sha256 ?? null) && last.sha256 === shot.sha256
        && last.cssHeight === shot.cssHeight && last.kind === kind && last.near === near.has(id));
      rows.push({ route, device, file: shot.file, kind, near: near.has(id), before: before?.sha256 ?? null,
        sha256: shot.sha256, cssHeight: shot.cssHeight, repeated });
      labels.delete(id);
      near.delete(id);
    }
  }
  assert.equal(labels.size + near.size, 0, '사진에 없는 판정');
  assert.equal(rows.length, v.checked);
  assert.equal(rows.length, result.a11y.checked);
  assert.equal(rows.length, v.same + v.changed.length + v.missing.length);
  const counts = Object.fromEntries(['exact', 'within', 'tiny', 'changed', 'missing']
    .map(kind => [kind, rows.filter(r => r.kind === kind).length]));
  const inspect = rows.filter(r => r.kind !== 'exact').sort((a, b) => Number(a.repeated) - Number(b.repeated));
  return { run: m.run, commit: m.commit, baseline: old.run, counts, inspect: inspect.map(key), rows };
}

if (require.main === module) {
  const [root, baseline, previous] = process.argv.slice(2);
  if (!root || !baseline) throw Error('사용법: node tools/공개화면대조.js <검사 폴더> <기준 폴더> [직전 대조 JSON]');
  const report = compare(root, baseline, previous && read(path.dirname(previous), path.basename(previous)));
  console.log(JSON.stringify(report, null, 1));
}
module.exports = { compare };
