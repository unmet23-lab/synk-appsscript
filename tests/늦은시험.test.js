'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 늦은시험 } = require('./lib/늦은시험.cjs');
const { loadWatch } = require('./_부하판정.cjs');

const 부하 = (cpu) => () => loadWatch({ sample: () => ({ cpu, fsync: 1 }), meter: () => () => ({ cpu, fsync: null }) });
const 바쁨 = 부하(97), 한가 = 부하(5);
const 가짜t = () => { const 건너뜀 = []; return { 건너뜀, skip: (글) => { 건너뜀.push(글); }, diagnostic() {} }; };

test('시한에 걸렸고 PC가 바빴으면 건너뛰고, 그 파일의 남은 시험은 시작에서 건너뛴다', () => {
  const 시작 = 늦은시험({ ci: false, 부하재기: 바쁨 });
  const 첫 = 가짜t(), 다음 = 가짜t();
  const 늦음 = 시작(첫);
  assert.throws(() => 늦음('대본 120초'), /대본 120초/);
  assert.match(첫.건너뜀.join(), /^대본 120초 not judged in a loaded run: loaded, .*during cpu 97%/);
  assert.throws(() => 시작(다음), /대본 120초/);
  assert.match(다음.건너뜀.join(), /대본 120초.* not judged in a loaded run: loaded, /);
});

test('한가한 PC와 GitHub에서는 건너뛰지 않고 돌아와, 부른 쪽이 실패시킨다', () => {
  for (const 설정 of [{ ci: false, 부하재기: 한가 }, { ci: true, 부하재기: 바쁨 }]) {
    const 시작 = 늦은시험(설정), 첫 = 가짜t(), 다음 = 가짜t();
    시작(첫)('대본 120초');
    시작(다음);
    assert.deepEqual([첫.건너뜀, 다음.건너뜀], [[], []]);
  }
});

test('시한에 걸리지 않은 시험은 바빠도 건너뛰지 않고, 앞 시험이 뒤늦게 낸 늦음도 다음 시험을 건너뛰지 않는다', () => {
  const 시작 = 늦은시험({ ci: false, 부하재기: 바쁨 });
  const 앞 = 가짜t(), 다음 = 가짜t();
  const 앞늦음 = 시작(앞);
  시작(다음);
  assert.throws(() => 앞늦음('무대의 마감'), /무대의 마감/);
  assert.equal(앞.건너뜀.length, 1);
  assert.deepEqual(다음.건너뜀, []);
});
