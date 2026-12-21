'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const 관련 = require('../tools/관련시험.js');

const 온전한 = { 시험: { 'tests/a.test.js': { 읽음: [], 폴더: [], 무늬: [] } } };
const 빈 = { 시험: {} };
const 지금ms = Date.parse('2026-12-20T12:00:00Z');

function 저장소(t, 지도, 받은때 = 지금ms) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-지도-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const g = (...a) => execFileSync('git', a, { cwd: root, stdio: 'pipe' });
  g('init', '-q', '-b', 'master');
  g('remote', 'add', 'origin', 'https://github.com/o/r.git');
  const 자리 = path.join(root, '.git', 'synk-관련시험');
  const 파일 = path.join(자리, '지도.json');
  if (지도) {
    fs.mkdirSync(자리);
    fs.writeFileSync(파일, JSON.stringify({ ...지도, run: 1, 받은때: new Date(받은때).toISOString() }, null, 2));
  }
  return { root, 파일, 쉼파일: path.join(자리, '받기실패.txt') };
}

function 가짜gh(지도들, 내려받기ms = []) {
  const 실행들 = 지도들.map((_, i) => ({
    databaseId: 100 - i, headSha: 'sha' + (100 - i), createdAt: new Date(지금ms - i * 60e3).toISOString(),
  }));
  const 부름 = [];
  const 제한들 = [];
  let 시각 = 지금ms;
  const gh = (args, timeout) => {
    부름.push(args);
    if (args[1] === 'list') return JSON.stringify(실행들);
    if (args[1] !== 'download') return null;
    시각 += 내려받기ms[제한들.length] ?? 0;
    제한들.push(timeout);
    const 지도 = 지도들[100 - Number(args[2])];
    if (!지도) return null;
    fs.writeFileSync(path.join(args[args.indexOf('--dir') + 1], 'test-read-map.json'), JSON.stringify(지도));
    return '';
  };
  return { gh, 부름, 제한들, 시계: () => 시각 };
}

test('쓸지도인가 — 시험이 하나 이상 든 일반 객체만 쓴다', () => {
  for (const 지도 of [null, {}, 빈, { 시험: [] }, { 시험: [1] }, { 시험: null }, { 시험: 'a' }]) {
    assert.equal(관련.쓸지도인가(지도), false, JSON.stringify(지도));
  }
  assert.equal(관련.쓸지도인가(온전한), true);
});

test('지도받기 — 첫 지도가 비면 둘째를 받아 저장한다', (t) => {
  const { root, 파일 } = 저장소(t);
  const { gh, 부름 } = 가짜gh([빈, 온전한, 온전한]);
  const 받은 = 관련.지도받기(root, { gh });
  assert.equal(부름[0][부름[0].indexOf('--limit') + 1], '10');
  assert.deepEqual(부름.slice(1).map((a) => a[2]), ['100', '99']);
  assert.equal(받은.run, 99);
  assert.deepEqual(받은.시험, 온전한.시험);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')), 받은);
});

test('지도받기 — 열 번 다 못 쓰면 기존 파일을 그대로 둔다', (t) => {
  const { root, 파일 } = 저장소(t, 온전한);
  const 전 = fs.readFileSync(파일);
  const 다섯 = [빈, {}, { 시험: [] }, { 시험: null }, null];
  const { gh, 부름 } = 가짜gh([...다섯, ...다섯]);
  assert.equal(관련.지도받기(root, { gh }), null);
  assert.equal(부름.filter((a) => a[1] === 'download').length, 10);
  assert.deepEqual(fs.readFileSync(파일), 전);
});

test('지도받기 — 120초를 넘기면 내려받기를 멈추고 기존 파일을 그대로 둔다', (t) => {
  const { root, 파일 } = 저장소(t, 온전한);
  const 전 = fs.readFileSync(파일);
  const { gh, 시계, 제한들 } = 가짜gh(Array(10).fill(빈), Array(10).fill(50e3));
  assert.equal(관련.지도받기(root, { gh, 시계 }), null);
  assert.deepEqual(제한들, [60000, 60000, 20000]);
  assert.deepEqual(fs.readFileSync(파일), 전);
});

test('지도받기 — 120초 안에 셋째 지도가 온전하면 저장해 돌려준다', (t) => {
  const { root, 파일 } = 저장소(t);
  const { gh, 시계, 제한들 } = 가짜gh([빈, 빈, 온전한], [50e3, 50e3, 10e3]);
  const 받은 = 관련.지도받기(root, { gh, 시계 });
  assert.deepEqual(제한들, [60000, 60000, 20000]);
  assert.equal(받은.run, 98);
  assert.deepEqual(받은.시험, 온전한.시험);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')), 받은);
});

test('지도읽기 — 방금 받은 빈 지도도 다시 받는다', (t) => {
  const { root, 파일 } = 저장소(t, 빈);
  const { gh, 부름 } = 가짜gh([온전한, 온전한]);
  const 받은 = 관련.지도읽기(root, { gh, 지금ms });
  assert.equal(받은.run, 100);
  assert.deepEqual(받은.시험, 온전한.시험);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')), 받은);
  assert.deepEqual(부름.map((a) => a[1]), ['list', 'download']);
});

test('지도읽기 — 빈 지도 갱신에 실패하면 30분 동안 쉰다', (t) => {
  const { root, 쉼파일 } = 저장소(t, 빈);
  const { gh, 부름 } = 가짜gh([null]);
  assert.equal(관련.지도읽기(root, { gh, 지금ms }), null);
  assert.equal(fs.readFileSync(쉼파일, 'utf8'), new Date(지금ms).toISOString());
  assert.equal(관련.지도읽기(root, { gh, 지금ms: 지금ms + 29 * 60e3 }), null);
  assert.deepEqual(부름.map((a) => a[1]), ['list', 'download']);
});

test('지도읽기 — 받기를 끄면 빈 지도를 버리고 gh를 부르지 않는다', (t) => {
  const { root } = 저장소(t, 빈);
  const { gh, 부름 } = 가짜gh([온전한]);
  assert.equal(관련.지도읽기(root, { gh, 지금ms, 받기: false }), null);
  assert.deepEqual(부름, []);
});

test('지도읽기 — 6시간이 지나도 빈 지도뿐이면 옛 지도를 쓴다', (t) => {
  const { root, 파일 } = 저장소(t, 온전한, 지금ms - 6 * 3600e3 - 1);
  const 옛지도 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  const { gh, 부름 } = 가짜gh([빈, 빈]);
  assert.deepEqual(관련.지도읽기(root, { gh, 지금ms }), 옛지도);
  assert.deepEqual(부름.map((a) => a[1]), ['list', 'download', 'download']);
});

test('지도 명령 — 시험이 없으면 파일을 만들거나 덮지 않는다', (t) => {
  const { root } = 저장소(t);
  const trace = path.join(root, '기록'), out = path.join(root, '지도.json');
  fs.mkdirSync(trace);
  const 실행 = () => {
    const r = spawnSync(process.execPath, [require.resolve('../tools/관련시험.js'), '지도',
      '--trace', trace, '--out', out, '--root', root], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout.trim(), /^지도: 시험 0개 .*빈 지도는 쓰지 않는다$/);
  };
  실행();
  assert.equal(fs.existsSync(out), false);
  fs.writeFileSync(out, JSON.stringify(온전한));
  실행();
  assert.equal(fs.readFileSync(out, 'utf8'), JSON.stringify(온전한));
});
