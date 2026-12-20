'use strict';
// push 앞 관련 시험의 이 PC 몫 차례(12-19). 12-18 저녁 이 PC 몫 40파일 가운데 37번째로 시작한 tests/클로드예약.test.js가 15분 한도에 걸렸다.
// 이제 부모(tools/관련시험.js)는 받은 차례로는 앞 묶음(꼭 볼 파일과 서버가 깨뜨린 파일)이 한도 안에 못 끝날 것으로 보일 때만 그 안의 차례를 다시
// 세워 일 파일의 앞차례로 싣고(차례정하기), 몰이(tools/lib/관련시험몰이.cjs)는 그 차례로 띄운다. 차례를 바꾼 판이 한도에 끊기면 무엇이 끊겼든
// 멈춘다. 걸리지 않은 판은 바탕과 같은 길이고, 한도 · 동시 수 · 꼭남음 · 못뒤집음 셈은 그대로다(Fable 설계 검토 12-19).
// 시간을 재는 두 시험은 이 PC가 이미 바쁘면 맨 먼저 띄우되 혼자 두지 않는다(선행함께) — 바쁜 PC에서는 어차피 시간 목표를 판정하지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const cp = require('node:child_process');

// 부르는 쪽이 동시 수나 솔리오 차례를 정해 둔 환경에서도 같은 조건으로 본다(시험 파일마다 제 프로세스라 다른 시험에 새지 않는다)
for (const 이름 of ['SYNK_LOCAL_TEST_CONCURRENCY', 'SYNK_SOLIO_PC_ORDER']) delete process.env[이름];

// 관련시험.js가 띄우는 몰이(spawnSync)만 가로채 일 파일을 본다. 관련시험.js는 불러올 때 spawnSync를 쥐므로 그 전에 바꿔 둔다.
// 몰이가 아닌 부름(git 따위)과 가로채기를 켜지 않은 때는 진짜로 보낸다.
const 진짜spawnSync = cp.spawnSync;
let 몰이받기 = null;
cp.spawnSync = function 몰이만가로챔(command, args, options) {
  if (몰이받기 && String(args?.[0] || '').endsWith('관련시험몰이.cjs')) return 몰이받기(JSON.parse(fs.readFileSync(args[1], 'utf8')), options);
  return 진짜spawnSync.call(this, command, args, options);
};
const 관련 = require('../tools/관련시험.js');
const { 몰기, 선행함께할까, 차례정하기, 흉내끝, 시간읽기, 시간남기기 } = require('../tools/lib/관련시험몰이.cjs');

const 리눅스 = { platform: 'linux', env: {} }; // 동시 수 상한이 없고 선행도 없다 — 일의 동시 수 그대로다
const 시간재는시험 = 'tests/cortex-wave3c-wal-and-memory.test.mjs';
const 바쁨 = { cpu: 98, fsync: 3 }, 한가 = { cpu: 12, fsync: 1 }; // 부하를 한 번 잰 값(tests/_부하판정.cjs machineLoad의 꼴)
const 새폴더 = (t, 이름) => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 이름));
  t.after(() => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return p;
};
const 장부 = (폴더) => fs.readFileSync(path.join(폴더, '장부.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const 하루ms = 24 * 3600e3;
const 때 = (전ms = 0) => new Date(Date.now() - 전ms).toISOString();
const 이름들 = (수) => Array.from({ length: 수 }, (_, i) => `tests/t${String(i + 1).padStart(2, '0')}.test.js`);
/** 시간장부 파일 — 시험표를 주면 그 내용으로 만든다. */
const 시간장부파일 = (t, 시험표, 판 = 1) => {
  const p = path.join(새폴더(t, 'synk-이PC시간-'), '이PC시간.json');
  if (시험표) fs.writeFileSync(p, JSON.stringify({ 판, 시험: 시험표 }));
  return p;
};
/** 시간장부의 시험 칸 — 숫자는 이 PC에서 끝까지 잰 초, 표는 그 줄(때 · 끊김때가 없으면 지금), null은 줄 없음 */
const 장부표 = (시험, 값들) => Object.fromEntries(시험.flatMap((p, i) => {
  const v = 값들[i];
  if (v === null || v === undefined) return [];
  if (typeof v === 'number') return [[p, { 초: v, 때: 때() }]];
  return [[p, { ...v, ...(v.초 !== undefined && !v.때 ? { 때: 때() } : {}), ...(v.끊김초 !== undefined && !v.끊김때 ? { 끊김때: 때() } : {}) }]];
}));
/** 몰이를 가상 시계로 돈다 — 가짜 실행기는 초[번호]만큼 가상 시간이 흐른 뒤 닫힌다(먼저 끝나는 것부터, 같으면 먼저 띄운 것부터). 몰기가 닫힘을 받는
 *  그 자리에서 다음 파일을 띄우므로 띄운 때가 곧 가상 시각이다. 한도는 없다. 띄운 차례와 번호별 시작 · 끝 초를 돌려준다. */
async function 가상몰기(t, 일, 초, { platform = 'linux' } = {}) {
  const 폴더 = 새폴더(t, 'synk-예상순-'), 도는 = [], 차례 = [], 시작 = {}, 끝 = {};
  let 지금 = 0;
  const 끝남 = 몰기({ 고정: ['--test'], ...일, 한도ms: 0, 폴더 }, { platform, 띄우기: (_, args) => {
    const 번호 = 일.시험.indexOf(args.at(-1)), c = new EventEmitter();
    도는.push({ 번호, c, 끝: 지금 + 초[번호], 순: 차례.length });
    차례.push(번호);
    시작[번호] = 지금;
    return c;
  } });
  while (도는.length) {
    도는.sort((a, b) => a.끝 - b.끝 || a.순 - b.순);
    const 다음 = 도는.shift();
    지금 = 다음.끝;
    끝[다음.번호] = 지금;
    다음.c.emit('close', 0, null);
  }
  await 끝남;
  assert.deepEqual(장부(폴더).filter((x) => x.시작).map((x) => x.번호), 차례, '장부는 띄운 차례대로 원래 번호를 쓴다');
  return { 차례, 시작, 끝 };
}
const 가장늦은 = (번호들, 끝) => Math.max(...번호들.map((i) => 끝[i]));

test('흉내끝 — 빈자리마다 다음 파일을 바로 띄운다고 보고(모든 자리는 시작초에 빈다) 마지막 파일이 끝나는 초를 낸다', () => {
  const B1 = [300, 200, 200, 300, 200];
  assert.equal(흉내끝([0, 1, 2, 3, 4], (i) => B1[i], 2), 600, '반례 B-1의 받은 차례는 600초에 끝난다');
  assert.equal(흉내끝([0, 3, 1, 2, 4], (i) => B1[i], 2), 700, '긴 것부터 세우면 700초 — 긴 것부터가 늘 빠르지는 않다');
  const C1 = [300, 300, 700];
  assert.deepEqual([흉내끝([0, 1, 2], (i) => C1[i], 2), 흉내끝([2, 0, 1], (i) => C1[i], 2)], [1000, 700], '반례 C-1의 앞 묶음');
  assert.equal(흉내끝([0, 1], () => 10, 4, 25), 35);
  assert.equal(흉내끝([], () => 10, 2, 7), 7);
  assert.equal(흉내끝([0, 1], () => 10, 0), 20, '동시 수가 1보다 작으면 1로 본다');
});

test('차례정하기 — 한도가 없거나, 앞 묶음이 없거나(일꾼 없이 다 도는 판) 하나뿐이거나, 서버 판(크기순)이거나, 장부를 못 읽었거나, 받은 차례로도 한도 안이면 받은 차례(null)다 · 서버 초만으로는 걸지 않는다', () => {
  const 시험 = 이름들(4), 무거운 = 장부표(시험, [10, 10, 2000, 10]);
  const 바탕 = { 시험, 동시: 2, 한도ms: 900e3, 앞수: 3 };
  assert.deepEqual(차례정하기(바탕, 무거운, 리눅스), { 앞차례: [2, 0, 1], 까닭: '흉내', 받은끝초: 2010, 바꾼끝초: 2000 }, '이 바탕은 걸린다');
  for (const 덧 of [{ 한도ms: 0 }, { 한도ms: undefined }, { 앞수: 0 }, { 앞수: undefined }, { 앞수: 1.5 }, { 앞수: '3' }, { 앞수: -3 }, { 앞수: 1 }, { 크기순: true }])
    assert.equal(차례정하기({ ...바탕, ...덧 }, 무거운, 리눅스), null, JSON.stringify(덧));
  assert.equal(차례정하기(바탕, {}, 리눅스), null, '장부를 못 읽으면(빈 표) 모두 0초라 걸리지 않는다');
  assert.equal(차례정하기(바탕, null, 리눅스), null);
  assert.equal(차례정하기(바탕, 장부표(시험, [100, 100, 600, 100]), 리눅스), null, '받은 차례로 700초 — 한도 안이면 그대로다');
  assert.equal(차례정하기({ ...바탕, 서버초: { 0: 1, 1: 1, 2: 5000 } }, {}, 리눅스), null, '서버 초는 리눅스에서 건너뛴 시험이 있어 걸 때 쓰지 않는다');
  assert.equal(차례정하기({ ...바탕, 무늬: { 2: ['/^하나$/'] } }, 무거운, 리눅스), null, '이름으로 좁혀 도는 파일은 흉내에서 0초다');
});

test('차례정하기 — 이 PC에서 잰 초로 받은 차례를 몰이처럼 흉내 내 앞 묶음이 한도를 넘을 때만 다시 세우고, 세운 차례가 더 일찍 끝나지 않으면 그대로다(반례 C-1 · B-1)', () => {
  const C1 = { 시험: 이름들(4), 동시: 2, 한도ms: 900e3, 앞수: 3 };
  assert.deepEqual(차례정하기(C1, 장부표(C1.시험, [300, 300, 700, 400]), 리눅스), { 앞차례: [2, 0, 1], 까닭: '흉내', 받은끝초: 1000, 바꾼끝초: 700 });
  const B1 = { 시험: 이름들(5), 동시: 2, 한도ms: 650e3, 앞수: 5 }, B1장부 = 장부표(B1.시험, [300, 200, 200, 300, 200]);
  assert.equal(차례정하기(B1, B1장부, 리눅스), null, '받은 차례가 600초에 끝나 한도 650초 안이다');
  assert.equal(차례정하기({ ...B1, 한도ms: 550e3 }, B1장부, 리눅스), null, '한도를 넘어도 긴 것부터(700초)가 받은 차례(600초)보다 늦으면 그대로다');
  // 끊김만 있는 파일은 흉내에서 끊긴 초다 — 끝까지 잰 초가 있으면 그것이다
  const 끊김만 = 장부표(C1.시험, [300, 300, { 끊김초: 700 }, 400]);
  assert.deepEqual(차례정하기(C1, 끊김만, 리눅스)?.앞차례, [2, 0, 1]);
  assert.deepEqual(차례정하기({ ...C1, 서버초: { 2: 1 } }, 끊김만, 리눅스)?.앞차례, [2, 0, 1], '서버에서 1초였어도 이 PC에서 700초 돌다 끊겼으면 적어도 700초다(카본 A2)');
  assert.equal(차례정하기(C1, 장부표(C1.시험, [300, 300, { 초: 10, 끊김초: 700 }, 400]), 리눅스), null, '끝까지 잰 10초가 끊긴 초보다 먼저다(앞끊김이 아니면)');
});

test('차례정하기 — 세운 차례: 앞끊김(끊긴 초가 긴 것부터) → 이 PC 초도 서버 초도 없는 파일(받은 차례) → 이 PC 초, 없으면 서버 초가 긴 것부터(같으면 받은 차례) → 이름으로 좁혀 도는 파일, 뒤 묶음은 손대지 않는다', () => {
  const 시험 = 이름들(9); // 앞 묶음 0~7, 뒤 묶음 8
  const 시간표 = 장부표(시험, [
    50, // 0: 서버 9999초보다 이 PC 50초가 먼저다
    { 끊김초: 300, 앞끊김: true }, // 1
    null, // 2: 장부도 서버 초도 없다 — 모르는 파일
    900, // 3: 무늬로 좁혀 돈다 — 맨 뒤
    { 초: 5, 끊김초: 400, 앞끊김: true }, // 4: 끝까지 잰 5초가 있어도 앞끊김이 먼저다
    null, // 5: 서버 600초
    600, // 6: 이 PC 600초 — 5와 같아 받은 차례
    { 끊김초: 700 }, // 7: 앞 묶음에서 끊긴 것이 아니고 서버 초도 없다 — 모르는 파일
    { 초: 9999, 끊김초: 9999, 앞끊김: true }, // 8: 뒤 묶음 — 걸지도 않고 넣지도 않는다
  ]);
  const 일 = { 시험, 동시: 2, 한도ms: 900e3, 앞수: 8, 무늬: { 3: ['/^하나$/'] }, 서버초: { 0: 9999, 5: 600 } };
  const r = 차례정하기(일, 시간표, 리눅스);
  assert.deepEqual([r.까닭, r.앞차례], ['앞끊김', [4, 1, 2, 7, 5, 6, 0, 3]]);
  // 앞끊김이 이름으로 좁혀 도는 파일이나 뒤 묶음에만 있으면 걸지 않는다(흉내도 한도 안이다)
  const 좁힌만 = 장부표(시험, [null, null, null, { 끊김초: 400, 앞끊김: true }, null, null, null, null, { 끊김초: 400, 앞끊김: true }]);
  assert.equal(차례정하기(일, 좁힌만, 리눅스), null);
  // 세운 차례가 받은 차례와 같으면 바꾸지 않는다(앞끊김 파일이 이미 맨 앞이고 나머지는 모른다)
  assert.equal(차례정하기({ 시험, 동시: 2, 한도ms: 900e3, 앞수: 3 }, 장부표(시험, [{ 끊김초: 50, 앞끊김: true }]), 리눅스), null);
});

test('12-18 꼴 — 40개 가운데 37번째가 638초인 앞 묶음은 이 PC 초로 흉내 내도, 지난번 끊김 표시 하나만 있어도 걸려 그 파일을 맨 먼저 띄우고 한도 안에 다 끝난다', async (t) => {
  const 시험 = 이름들(40), 실제 = 시험.map((_, i) => (i === 36 ? 638 : 50 + (i % 7)));
  const 일 = { 시험, 동시: 4, 한도ms: 900e3, 앞수: 40 };
  const 받은 = await 가상몰기(t, 일, 실제);
  assert.deepEqual([받은.시작[36], 받은.끝[36]], [469, 1107], '받은 차례로는 8분쯤 뒤에 시작해 한도를 넘는다');
  const 흉내 = 차례정하기(일, 장부표(시험, 실제), 리눅스);
  const 끊김만 = 차례정하기(일, 장부표(시험, 시험.map((_, i) => (i === 36 ? { 끊김초: 444, 앞끊김: true } : null))), 리눅스);
  assert.deepEqual([흉내.까닭, 흉내.앞차례[0], 흉내.받은끝초, 흉내.바꾼끝초], ['흉내', 36, 1107, 688]);
  assert.deepEqual([끊김만.까닭, 끊김만.받은끝초], ['앞끊김', 444], '모르는 파일은 0초라 흉내로는 한도 안이지만 끊김 표시로 걸린다');
  assert.deepEqual(끊김만.앞차례, [36, ...시험.map((_, i) => i).filter((i) => i !== 36)], '나머지는 모르는 파일이라 받은 차례다');
  for (const r of [흉내, 끊김만]) {
    const 돈 = await 가상몰기(t, { ...일, 앞차례: r.앞차례 }, 실제);
    assert.deepEqual(돈.차례, r.앞차례, '몰이는 앞차례대로 띄운다');
    assert.ok(가장늦은(r.앞차례, 돈.끝) <= 900, `${r.까닭}: ${가장늦은(r.앞차례, 돈.끝)}초 — 모두 한도 안에 끝난다`);
  }
});

test('흉내 — 차례정하기가 센 끝 초는 몰기가 실제로 띄운 때와 같다(선행 둘은 하나씩 먼저, 그다음 동시 수 상한까지 빈자리 채우기)', async (t) => {
  const 옛 = process.env.SYNK_LOCAL_TEST_CONCURRENCY;
  process.env.SYNK_LOCAL_TEST_CONCURRENCY = '4';
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_LOCAL_TEST_CONCURRENCY; else process.env.SYNK_LOCAL_TEST_CONCURRENCY = 옛; });
  // 선행 둘이 앞 묶음 가운데와 뒤 묶음에 하나씩 섞여 있다 — 몰이는 둘 다 맨 먼저 하나씩 돌리고, 앞차례에는 넣지 않는다
  const 시험 = ['tests/a.test.js', 'tests/cortex-wave3c-wal-and-memory.test.mjs', 'tests/b.test.js', 'tests/c.test.js', 'tests/d.test.js', 'tests/e.test.js',
    'tests/cortex-wave8b-warmpool.test.mjs', 'tests/f.test.js'];
  const 실제 = [120, 40, 90, 300, 60, 200, 30, 80], 앞일반 = [0, 2, 3, 4, 5];
  const 바꿈 = [];
  for (const 동시 of [2, 3, 6]) { // 6은 상한 4로 준다
    const 일 = { 시험, 동시, 한도ms: 200e3, 앞수: 6 }, 자리 = Math.min(4, 동시);
    const 정함 = 차례정하기(일, 장부표(시험, 실제), { platform: 'win32' });
    바꿈.push(Boolean(정함));
    const 받은 = await 가상몰기(t, 일, 실제, { platform: 'win32' });
    assert.deepEqual([받은.차례.slice(0, 2), 받은.시작[6], Math.min(...[0, 2, 3, 4, 5, 7].map((i) => 받은.시작[i]))], [[1, 6], 40, 70], `동시 ${동시}: 선행이 하나씩 먼저`);
    assert.equal(흉내끝(앞일반, (i) => 실제[i], 자리, 70), 가장늦은(앞일반, 받은.끝), `동시 ${동시}: 받은 차례`);
    if (!정함) continue;
    assert.equal(정함.받은끝초, 가장늦은(앞일반, 받은.끝));
    const 돈 = await 가상몰기(t, { ...일, 앞차례: 정함.앞차례 }, 실제, { platform: 'win32' });
    assert.deepEqual(돈.차례, [1, 6, ...정함.앞차례, 7], '선행 다음에 앞차례, 그다음 뒤 묶음');
    assert.equal(정함.바꾼끝초, 가장늦은(정함.앞차례, 돈.끝), `동시 ${동시}: 세운 차례`);
  }
  assert.deepEqual(바꿈, [false, true, false], '동시 2 · 4는 긴 것부터가 더 일찍 끝나지 않아 그대로고, 동시 3만 다시 세운다');
});

test('선행함께할까 — 시간을 재는 시험이 든 윈도우 판에서 부하를 세 번 이어 재어 모두 바쁠 때만 참이다 · 한 번이라도 한가하거나 못 재면 전처럼 혼자 먼저고, 그런 시험이 없는 판은 재지도 않는다', () => {
  const 일 = { 시험: ['tests/a.test.js', 시간재는시험], 동시: 4 }, 윈도우 = { platform: 'win32', env: {} };
  const 보기 = (일, 옵션, 값들) => {
    let 번 = 0;
    const 답 = 선행함께할까(일, { ...옵션, 재기: () => { const v = 값들[번++]; if (v instanceof Error) throw v; return v; } });
    return [답, 번];
  };
  assert.deepEqual(보기(일, 윈도우, [바쁨, 바쁨, 바쁨]), [true, 3]);
  assert.deepEqual(보기(일, 윈도우, [{ cpu: 10, fsync: 31 }, 바쁨, { cpu: null, fsync: 25 }]), [true, 3], '두 시험의 잣대처럼 CPU나 디스크 하나만 밀려도 바쁘다');
  assert.deepEqual(보기(일, 윈도우, [바쁨, 바쁨, 한가]), [false, 3], '잠깐 튄 부하로는 바꾸지 않는다');
  assert.deepEqual(보기(일, 윈도우, [한가]), [false, 1], '한가한 PC에서는 한 번만 잰다');
  assert.deepEqual(보기(일, 윈도우, [{ cpu: null, fsync: null }]), [false, 1], '못 잰 값은 바쁨이 아니다');
  assert.deepEqual(보기(일, 윈도우, [바쁨, new Error('못 잼')]), [false, 2]);
  for (const [무엇, 판, 옵션] of [['리눅스', 일, 리눅스], ['동시 1', { ...일, 동시: 1 }, 윈도우],
    ['이 PC 상한 1', 일, { platform: 'win32', env: { SYNK_LOCAL_TEST_CONCURRENCY: '1' } }], ['시간을 재는 시험이 없다', { ...일, 시험: ['tests/a.test.js', 'tests/b.test.js'] }, 윈도우]])
    assert.deepEqual(보기(판, 옵션, []), [false, 0], 무엇);
});

test('몰기 — 선행함께면 시간을 재는 두 시험을 맨 먼저 띄우고 남은 자리에 나머지도 바로 띄운다: 앞 묶음의 차례는 혼자 먼저 돌 때와 똑같이 정하고, 같은 차례에서 늦게 시작하는 파일이 없다', async (t) => {
  const 옛 = process.env.SYNK_LOCAL_TEST_CONCURRENCY;
  process.env.SYNK_LOCAL_TEST_CONCURRENCY = '4';
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_LOCAL_TEST_CONCURRENCY; else process.env.SYNK_LOCAL_TEST_CONCURRENCY = 옛; });
  const 시험 = ['tests/a.test.js', 시간재는시험, 'tests/b.test.js', 'tests/c.test.js', 'tests/d.test.js', 'tests/e.test.js',
    'tests/cortex-wave8b-warmpool.test.mjs', 'tests/f.test.js'];
  const 실제 = [120, 450, 90, 60, 80, 700, 385, 80], 앞일반 = [0, 2, 3, 4, 5], 윈도우 = { platform: 'win32' };
  const 본 = [];
  for (const 동시 of [2, 3, 6]) { // 6은 상한 4로 준다
    const 일 = { 시험, 동시, 한도ms: 700e3, 앞수: 6 }, 함께일 = { ...일, 선행함께: true };
    const 정함 = 차례정하기(일, 장부표(시험, 실제), 윈도우);
    assert.deepEqual(차례정하기(함께일, 장부표(시험, 실제), 윈도우), 정함, `동시 ${동시}: 함께 띄운다고 차례를 다르게 정하지 않는다`);
    본.push([정함.앞차례, 정함.받은끝초, 정함.바꾼끝초]);
    for (const 앞차례 of [undefined, 정함.앞차례]) { // 받은 차례와 세운 차례 둘 다
      const 혼자 = await 가상몰기(t, { ...일, 앞차례 }, 실제, 윈도우), 함께 = await 가상몰기(t, { ...함께일, 앞차례 }, 실제, 윈도우);
      assert.deepEqual([혼자.시작[1], 혼자.시작[6], Math.min(...[...앞일반, 7].map((i) => 혼자.시작[i]))], [0, 450, 835], `동시 ${동시}: 실리지 않으면 하나씩 혼자 먼저다`);
      assert.deepEqual([함께.차례, 함께.시작[1], 함께.시작[6]], [[1, 6, ...(앞차례 || 앞일반), 7], 0, 0], `동시 ${동시}: 둘이 맨 먼저, 나머지는 정해진 차례`);
      for (const i of 시험.keys()) assert.ok(함께.시작[i] <= 혼자.시작[i], `동시 ${동시}: ${시험[i]}이 ${혼자.시작[i]}초보다 늦은 ${함께.시작[i]}초에 시작한다`);
    }
  }
  assert.deepEqual(본, [[[5, 0, 2, 4, 3], 1685, 1535], [[5, 0, 2, 4, 3], 1625, 1535], [[5, 0, 2, 4, 3], 1595, 1535]]);
  const 틀린 = await 가상몰기(t, { 시험, 동시: 4, 선행함께: 'true' }, 실제, 윈도우);
  assert.equal(틀린.시작[6], 450, '참이 아닌 값이면 전처럼 혼자 먼저다');
});

test('함께 GA1 — 함께 띄우는 판의 흉내를 짧게 잡아 차례를 안 바꾸면, 바꿨을 때 한도 안에 잡던 뒤 묶음의 실패가 끊김 주의로 넘어간다: 그래서 차례는 똑같이 바꾼다', async (t) => {
  // 선행 하나(100초), 앞 일반 여섯, 뒤 셋. 받은 차례의 앞 묶음은 혼자 먼저면 950초, 함께면 850초에 끝난다 — 짧은 쪽으로 보면 한도 900초에 걸리지 않는다
  const 실제 = [100, 350, 400, 350, 100, 450, 500, 300, 250, 275], 시험 = 실제.map((_, i) => (i ? `tests/t${i}.test.js` : 시간재는시험));
  const 일 = { 시험, 동시: 4, 한도ms: 900e3, 앞수: 7 }, 함께일 = { ...일, 선행함께: true }, 윈도우 = { platform: 'win32' }, 앞 = [0, 1, 2, 3, 4, 5, 6];
  const 정함 = 차례정하기(함께일, 장부표(시험, 실제), 윈도우);
  assert.deepEqual([정함?.까닭, 정함?.앞차례, 정함?.받은끝초, 정함?.바꾼끝초], ['흉내', [6, 5, 2, 1, 3, 4], 950, 800]);
  const 받은 = await 가상몰기(t, 함께일, 실제, 윈도우);
  assert.deepEqual([가장늦은(앞, 받은.끝), 받은.끝[9]], [850, 925], '차례를 안 바꾸면 앞 묶음은 다 보고 마지막 파일만 끊겨 주의로 넘어간다');
  const 혼자 = await 가상몰기(t, { ...일, 앞차례: 정함.앞차례 }, 실제, 윈도우), 함께 = await 가상몰기(t, { ...함께일, 앞차례: 정함.앞차례 }, 실제, 윈도우);
  assert.deepEqual([혼자.끝[9], 함께.끝[9], 가장늦은(앞, 함께.끝)], [875, 825, 750], '바꾼 판은 마지막 파일까지 한도 안에 다 본다');
});

test('몰기 — 앞차례가 앞 묶음 번호를 꼭 한 번씩 담았을 때만 그 차례로 띄우고(뒤 묶음은 받은 차례), 아니면 받은 차례다 · 시간장부는 읽지 않는다', async (t) => {
  const 시험 = 이름들(6), 초 = [10, 10, 10, 10, 10, 10], 받은 = [0, 1, 2, 3, 4, 5];
  const 일 = { 시험, 동시: 1, 앞수: 4 };
  assert.deepEqual((await 가상몰기(t, { ...일, 앞차례: [3, 0, 2, 1] }, 초)).차례, [3, 0, 2, 1, 4, 5]);
  for (const 틀린 of [[3, 0, 2], [3, 0, 2, 1, 4], [3, 3, 2, 1], [3, 0, 2, 9], ['3', 0, 2, 1], [3, 0, 2, 1.5], '3021', null, {}])
    assert.deepEqual((await 가상몰기(t, { ...일, 앞차례: 틀린 }, 초)).차례, 받은, `앞차례 ${JSON.stringify(틀린)}`);
  assert.deepEqual((await 가상몰기(t, { 시험, 동시: 1, 앞차례: [3, 0, 2, 1] }, 초)).차례, 받은, '앞수가 없으면 쓰지 않는다');
  assert.deepEqual((await 가상몰기(t, { ...일, 크기순: true, 앞차례: [3, 0, 2, 1] }, 초)).차례, 받은, '서버 판(크기순)은 쓰지 않는다');
  // 장부에 끊김 표시와 아주 긴 시간이 있어도 앞차례 없이는 받은 차례다 — 차례는 부모가 정한다
  const 시간장부 = 시간장부파일(t, 장부표(시험, [1, 1, 1, { 초: 9999, 끊김초: 9999, 앞끊김: true }, 1, 1]));
  assert.deepEqual((await 가상몰기(t, { 시험, 동시: 1, 앞수: 6, 시간장부, 서버초: { 5: 9999 } }, 초)).차례, 받은);
});

test('반례 C-1 · C-2 · D-1 — 차례를 바꾸면 받은 차례였다면 한도 안에 잡았을 뒤 묶음의 실패가 한도 뒤로 밀린다(그래서 차례를 바꾼 판은 끊기면 멈춘다) · B-1은 걸리지 않아 바탕과 같다', async (t) => {
  // 뒤 묶음 마지막 파일이 시작하고 실패초 뒤에 실패를 찍는다
  const 경우 = [
    { 이름: 'C-1', 동시: 2, 앞수: 3, 실제: [300, 300, 700, 400], 장부: [300, 300, 700, 400], 실패초: 350, 앞차례: [2, 0, 1], 까닭: '흉내' },
    { 이름: 'C-2', 동시: 4, 앞수: 5, 실제: [200, 200, 600, 600, 600, 200, 400], 장부: [200, 200, 600, 600, { 끊김초: 950, 앞끊김: true }, 200, 400],
      실패초: 400, 앞차례: [4, 2, 3, 0, 1], 까닭: '앞끊김' },
    { 이름: 'D-1', 동시: 2, 앞수: 3, 실제: [300, 300, 500, 500], 장부: [300, 300, { 끊김초: 950, 앞끊김: true }, 500], 실패초: 450, 앞차례: [2, 0, 1], 까닭: '앞끊김' },
  ];
  for (const 판 of 경우) {
    const 시험 = 이름들(판.실제.length), 마지막 = 시험.length - 1;
    const 일 = { 시험, 동시: 판.동시, 한도ms: 900e3, 앞수: 판.앞수 };
    const 정함 = 차례정하기(일, 장부표(시험, 판.장부), 리눅스);
    assert.deepEqual([정함?.까닭, 정함?.앞차례], [판.까닭, 판.앞차례], 판.이름);
    const 받은 = await 가상몰기(t, 일, 판.실제), 바꾼 = await 가상몰기(t, { ...일, 앞차례: 정함.앞차례 }, 판.실제);
    assert.ok(받은.시작[마지막] + 판.실패초 < 900, `${판.이름}: 받은 차례는 ${받은.시작[마지막] + 판.실패초}초에 실패를 잡는다`);
    assert.ok(바꾼.시작[마지막] + 판.실패초 > 900, `${판.이름}: 세운 차례는 실패가 ${바꾼.시작[마지막] + 판.실패초}초라 한도에 끊긴다`);
    assert.ok(가장늦은(판.앞차례, 바꾼.끝) <= 900, `${판.이름}: 세운 차례는 앞 묶음을 한도 안에 다 본다`);
  }
  const B1 = { 시험: 이름들(5), 동시: 2, 한도ms: 650e3, 앞수: 5 }, B1실제 = [300, 200, 200, 300, 200];
  assert.equal(차례정하기(B1, 장부표(B1.시험, B1실제), 리눅스), null);
  const 받은 = await 가상몰기(t, B1, B1실제);
  assert.deepEqual([받은.차례, 가장늦은(받은.차례, 받은.끝)], [[0, 1, 2, 3, 4], 600], 'B-1은 받은 차례로 600초에 다 끝난다');
});

test('몰이 — 끝까지 돈 파일은 초를 새로 쓰고 끊김 칸을 지우며, 한도에 끊긴 파일은 초를 두고 끊김초 · 끊김때를 늘 쓴다(앞 묶음이면 앞끊김도) · 이름으로 좁힌 판은 남기지 않는다 · 다음 판은 그 장부로 차례를 정한다', async (t) => {
  const 시험 = ['tests/가.test.js', 'tests/나.test.js', 'tests/다.test.js', 'tests/라.test.js', 'tests/마.test.js', 'tests/바.test.js'];
  const 시간장부 = 시간장부파일(t, {
    'tests/나.test.js': { 초: 7, 때: 때(하루ms), 끊김초: 500, 끊김때: 때(하루ms), 앞끊김: true }, // 끝까지 돌면 끊김 칸을 지운다
    'tests/라.test.js': { 초: 999, 때: 때(하루ms) }, // 앞 묶음에서 끊긴다 — 999초는 그대로 두고 끊김초 · 앞끊김을 단다
    'tests/마.test.js': { 끊김초: 9999, 끊김때: 때(하루ms) }, // 뒤 묶음에서 끊긴다 — 더 긴 옛 끊김초를 지키고 앞끊김은 달지 않는다
    'tests/바.test.js': { 끊김초: 1, 끊김때: 때(하루ms), 앞끊김: true }, // 뒤 묶음에서 끊긴다 — 있던 앞끊김은 그대로 둔다
    'tests/남은.test.js': { 초: 12, 때: 때(하루ms) }, // 이번 판에 없던 파일은 그대로 둔다
    'tests/지운.test.js': { 초: 40, 때: 때(40 * 하루ms) }, // 30일 넘게 다시 재지 않은 줄은 치운다
    'tests/반쯤.test.js': { 초: 40, 때: 때(40 * 하루ms), 끊김초: 3, 끊김때: 때(하루ms) }, // 초 칸만 30일이 지났다 — 끊김 칸만 남긴다
  });
  const 폴더 = 새폴더(t, 'synk-예상순-');
  // 앞 묶음 가 · 나 · 다 · 라(앞수 4), 뒤 묶음 마 · 바. 다는 이름 하나만 도는 판이다(그 이름이 나온 온전한 TAP으로 끝나 파일 전체로 넘어가지 않는다).
  const 일 = { 시험, 동시: 6, 한도ms: 1500, 앞수: 4, 폴더, 고정: ['--test'], 무늬: { 2: ['/^하나$/'] }, 시간장부 };
  const 닫힘 = { 0: 1000, 1: 0, 2: 0 }; // 라 · 마 · 바는 스스로 닫히지 않는다(한도에 끊긴다)
  await 몰기(일, { platform: 'linux', 끝기다림ms: 1000, 띄우기: (_, args) => {
    const 번호 = 시험.indexOf(args.at(-1)), 자리 = args.find((x) => x.startsWith('--test-reporter-destination=')).slice('--test-reporter-destination='.length);
    if (번호 === 2) fs.writeFileSync(자리, 'TAP version 13\nok 1 - 하나\n1..1\n# tests 1\n# suites 0\n');
    const c = new EventEmitter();
    c.kill = () => { setImmediate(() => c.emit('close', 1, null)); return true; };
    if (Object.hasOwn(닫힘, 번호)) setTimeout(() => c.emit('close', 0, null), 닫힘[번호]);
    return c;
  } });
  const 줄 = 장부(폴더).filter((x) => x.번호 !== undefined && !x.시작);
  assert.deepEqual(줄, [{ 번호: 1, 종료: 0, 신호: null }, { 번호: 2, 종료: 0, 신호: null, 이름만: true }, { 번호: 0, 종료: 0, 신호: null }],
    '장부 줄의 꼴은 그대로다(시간을 싣지 않는다)');
  const 표 = 시간읽기(시간장부), 칸 = (이름) => 표[`tests/${이름}.test.js`];
  assert.deepEqual(Object.keys(표).sort(), ['가', '나', '라', '마', '바', '남은', '반쯤'].map((x) => `tests/${x}.test.js`).sort());
  assert.deepEqual(Object.keys(칸('가')).sort(), ['때', '초'].sort());
  assert.ok(칸('가').초 >= 0.9 && Date.now() - Date.parse(칸('가').때) < 하루ms, JSON.stringify(칸('가')));
  assert.deepEqual(Object.keys(칸('나')).sort(), ['때', '초'].sort(), '끝까지 돌아 끊김 칸(앞끊김까지)을 지웠다');
  assert.ok(칸('나').초 < 칸('가').초);
  // 끊긴 판이 돈 시간은 부하에 따라 한도(1.5초) 앞뒤로 흔들린다 — 1초는 넘는다
  assert.equal(칸('라').초, 999, '끊긴 시간으로 끝까지 잰 시간을 덮지 않는다');
  assert.ok(칸('라').끊김초 > 1 && 칸('라').앞끊김 === true && Date.now() - Date.parse(칸('라').끊김때) < 하루ms, JSON.stringify(칸('라')));
  assert.deepEqual([칸('마').끊김초, 칸('마').앞끊김, Object.hasOwn(칸('마'), '초')], [9999, undefined, false], '뒤 묶음 끊김은 앞끊김을 달지 않는다');
  assert.ok(Date.now() - Date.parse(칸('마').끊김때) < 하루ms, '끊김때는 늘 새로 쓴다');
  assert.ok(칸('바').끊김초 > 1 && 칸('바').앞끊김 === true, `있던 앞끊김은 그대로다 ${JSON.stringify(칸('바'))}`);
  assert.equal(칸('남은').초, 12);
  assert.deepEqual(Object.keys(칸('반쯤')).sort(), ['끊김때', '끊김초'].sort());
  // 다음 판(가 · 나 · 다 · 라 앞 묶음): 라는 앞끊김이라 맨 앞, 다(잰 적 없음)는 모르는 파일, 그다음 가(1초 남짓) · 나(0초 남짓) 차례다
  assert.deepEqual(차례정하기({ 시험, 동시: 1, 한도ms: 900e3, 앞수: 4 }, 표, 리눅스)?.앞차례, [3, 2, 0, 1]);
});

test('몰이 — 깨져 끝난 판의 시간은 남기지 않는다: 불러오다 곧바로 깨진 판이 지난번에 잰 시간과 앞끊김을 지우지 않는다(카본 A1)', async (t) => {
  const 시험 = ['tests/깨짐.test.js', 'tests/됨.test.js'], 전 = { 초: 638, 때: 때(하루ms), 끊김초: 484, 끊김때: 때(하루ms), 앞끊김: true };
  const 시간장부 = 시간장부파일(t, { [시험[0]]: 전 });
  await 몰기({ 시험, 동시: 2, 한도ms: 0, 앞수: 2, 폴더: 새폴더(t, 'synk-예상순-'), 고정: ['--test'], 시간장부 }, { platform: 'linux', 띄우기: (_, args) => {
    const c = new EventEmitter();
    setImmediate(() => c.emit('close', args.at(-1) === 시험[0] ? 1 : 0, null));
    return c;
  } });
  const 표 = 시간읽기(시간장부);
  assert.deepEqual(표[시험[0]], 전);
  assert.deepEqual(Object.keys(표[시험[1]] || {}).sort(), ['때', '초'].sort(), '통과로 끝난 파일은 남긴다');
});

test('시간남기기 — 쓰기 바로 앞에 장부를 다시 읽어 다른 몰이가 쓴 줄을 지우지 않고, 잰 것이 없으면 쓰지 않으며, 못 쓰면 거짓을 돌려주고 던지지 않는다', (t) => {
  const 시간장부 = 시간장부파일(t, { 'tests/남.test.js': { 초: 3, 때: 때() } });
  assert.equal(시간남기기(시간장부, ['tests/나.test.js'], new Map([[0, { ms: 1234 }]])), true);
  assert.deepEqual(Object.fromEntries(Object.entries(시간읽기(시간장부)).map(([k, v]) => [k, v.초])), { 'tests/나.test.js': 1.2, 'tests/남.test.js': 3 });
  assert.equal(시간남기기(시간장부, ['tests\\뒤.test.js'], new Map([[0, { ms: 50 }]])), true);
  assert.equal(시간읽기(시간장부)['tests/뒤.test.js'].초, 0.1, '경로는 / 로 맞춘다');
  const 없음 = path.join(path.dirname(시간장부), '새', '이PC시간.json');
  assert.equal(시간남기기(없음, ['tests/나.test.js'], new Map()), false, '잰 것이 없으면 만들지도 않는다');
  assert.equal(fs.existsSync(없음), false);
  assert.equal(시간남기기(없음, ['tests/나.test.js'], new Map([[0, { ms: 10 }]])), true, '폴더가 없으면 만든다');
  const 막힌 = path.join(path.dirname(시간장부), '파일이다');
  fs.writeFileSync(막힌, 'x');
  assert.equal(시간남기기(path.join(막힌, '이PC시간.json'), ['tests/나.test.js'], new Map([[0, { ms: 10 }]])), false, '못 쓰면 거짓이다');
  assert.equal(시간남기기(null, ['tests/나.test.js'], new Map([[0, { ms: 10 }]])), false);
  // 임시 파일까지 쓴 뒤 옮기기가 막히면 짧게 두 번 더 해 보고, 끝내 못 옮기면 임시 파일을 지우고 거짓이다(장부는 그대로다, GPT GA3)
  const 앞글 = fs.readFileSync(시간장부, 'utf8'), 임시들 = () => fs.readdirSync(path.dirname(시간장부)).filter((x) => x.endsWith('.tmp'));
  let 부름 = 0, 본임시 = null;
  const 늘막힘 = (임시) => { 부름++; 본임시 = fs.existsSync(임시); throw Object.assign(new Error('막힘'), { code: 'EPERM' }); };
  assert.equal(시간남기기(시간장부, ['tests/나.test.js'], new Map([[0, { ms: 9999 }]]), Date.now(), { 옮기기: 늘막힘 }), false);
  assert.equal(부름, 3, '처음 한 번과 두 번 더');
  assert.equal(본임시, true, '임시 파일을 쓴 뒤에 옮기려 했다');
  assert.equal(fs.readFileSync(시간장부, 'utf8'), 앞글, '장부는 그대로다');
  assert.deepEqual(임시들(), [], '임시 파일을 남기지 않는다');
  let 막힘 = 2;
  const 두번막힘 = (a, b) => { if (막힘-- > 0) throw Object.assign(new Error('막힘'), { code: 'EBUSY' }); fs.renameSync(a, b); };
  assert.equal(시간남기기(시간장부, ['tests/나.test.js'], new Map([[0, { ms: 9999 }]]), Date.now(), { 옮기기: 두번막힘 }), true, '두 번 막혔다가 풀리면 쓴다');
  assert.equal(시간읽기(시간장부)['tests/나.test.js'].초, 10);
  assert.deepEqual(임시들(), []);
});

test('시간남기기 — 끊김은 늘 남긴다: 끝까지 잰 초보다 짧아도 끊김초를 쓰고, 살아 있는 더 긴 끊김초는 지키며, 30일 지난 칸은 막지도 남지도 않는다', (t) => {
  const 끊김 = (ms, 앞 = false) => ({ ms, 끊김: true, ...(앞 ? { 앞: true } : {}) });
  const 가때 = 때(29 * 하루ms);
  const 장부자리 = 시간장부파일(t, {
    'tests/가.test.js': { 초: 600, 때: 가때 }, // 살아 있는 600초 — 그대로 두고 400초 끊김을 더한다
    'tests/나.test.js': { 초: 600, 때: 때(31 * 하루ms) }, // 30일 지난 600초 — 치우고 끊김만 남긴다
    'tests/다.test.js': { 끊김초: 500, 끊김때: 때(하루ms) }, // 살아 있는 더 긴 끊김초 — 지킨다
    'tests/라.test.js': { 끊김초: 900, 끊김때: 때(31 * 하루ms), 앞끊김: true }, // 30일 지난 끊김 — 막지 않고 앞끊김도 사라진다
  });
  const 시험 = ['tests/가.test.js', 'tests/나.test.js', 'tests/다.test.js', 'tests/라.test.js', 'tests/마.test.js'];
  assert.equal(시간남기기(장부자리, 시험, new Map([[0, 끊김(400e3)], [1, 끊김(400e3)], [2, 끊김(400e3)], [3, 끊김(400e3)], [4, 끊김(20e3, true)]])), true);
  const 표 = 시간읽기(장부자리), 뺌 = (v) => { const { 때: _때, 끊김때: _끊김때, ...남은 } = v; return 남은; };
  assert.deepEqual(뺌(표['tests/가.test.js']), { 초: 600, 끊김초: 400 });
  assert.deepEqual(뺌(표['tests/나.test.js']), { 끊김초: 400 });
  assert.deepEqual(뺌(표['tests/다.test.js']), { 끊김초: 500 });
  assert.deepEqual(뺌(표['tests/라.test.js']), { 끊김초: 400 });
  assert.deepEqual(뺌(표['tests/마.test.js']), { 끊김초: 20, 앞끊김: true }, '이 PC 몫의 앞 묶음에서 끊겼다');
  assert.equal(표['tests/가.test.js'].때, 가때, '끝까지 잰 때는 그대로다');
  // 시간읽기도 30일 지난 칸을 없는 것으로 본다
  const 낡은 = 시간장부파일(t, { 'tests/가.test.js': { 초: 5, 때: 때(31 * 하루ms), 끊김초: 7, 끊김때: 때(31 * 하루ms), 앞끊김: true }, 'tests/나.test.js': { 초: '5', 때: 때() } });
  assert.deepEqual(시간읽기(낡은), {}, '30일 지난 줄과 꼴이 틀린 줄은 읽지 않는다');
});

test('시간남기기 — 판이 다른 장부와 지금 읽지 못하는 자리는 덮지 않고, 끝까지 읽었는데 깨진 장부만 빈 표에서 다시 쌓는다(GPT GA2)', (t) => {
  const 잰 = () => new Map([[0, { ms: 10 }]]);
  const 판2 = 시간장부파일(t, { 'tests/가.test.js': { 초: 9, 때: 때() } }, 2), 판2글 = fs.readFileSync(판2, 'utf8');
  assert.equal(시간남기기(판2, ['tests/나.test.js'], 잰()), false, '다른 판의 장부는 덮지 않는다');
  assert.equal(fs.readFileSync(판2, 'utf8'), 판2글);
  assert.deepEqual(시간읽기(판2), {}, '다른 판의 장부는 읽지도 않는다');
  const 폴더자리 = path.join(path.dirname(판2), '폴더다');
  fs.mkdirSync(폴더자리);
  assert.equal(시간남기기(폴더자리, ['tests/나.test.js'], 잰()), false, '읽지 못하는 자리(폴더)는 쓰지 않는다');
  assert.equal(fs.statSync(폴더자리).isDirectory(), true);
  for (const [이름, 글] of [['깨짐.json', '{'], ['판없음.json', '{"시험":{"tests/가.test.js":{"초":9}}}'], ['시험이상함.json', '{"판":1,"시험":[1]}'], ['배열.json', '[]']]) {
    const 자리 = path.join(path.dirname(판2), 이름);
    fs.writeFileSync(자리, 글);
    assert.deepEqual(시간읽기(자리), {}, `${이름}: 못 읽는 장부는 빈 표다`);
    assert.equal(시간남기기(자리, ['tests/나.test.js'], 잰()), true, `${이름}: 이미 잃은 장부는 다시 쌓는다`);
    assert.deepEqual(Object.keys(시간읽기(자리)), ['tests/나.test.js'], 이름);
  }
  assert.deepEqual(fs.readdirSync(path.dirname(판2)).filter((x) => x.endsWith('.tmp')), []);
});

/** 시험용 git 저장소 — 파일을 쓰고 한 번 커밋한다. */
function 저장소(t, 파일) {
  const 폴더 = 새폴더(t, 'synk-예상순저장소-');
  for (const [p, v] of Object.entries(파일)) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), v);
  }
  const g = (...a) => cp.execFileSync('git', a, { cwd: 폴더, stdio: 'pipe', encoding: 'utf8' });
  g('init', '-q', '-b', 'master');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'add', '-A');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', '바탕');
  return 폴더;
}
const 통과TAP = 'TAP version 13\nok 1 - 됨\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n';
const 희소읽기끔 = (t) => {
  const 앞 = process.env.SYNK_희소읽기;
  process.env.SYNK_희소읽기 = '끔';
  t.after(() => { 몰이받기 = null; if (앞 === undefined) delete process.env.SYNK_희소읽기; else process.env.SYNK_희소읽기 = 앞; });
};

test('관련시험 — 일꾼이 돈 판의 이 PC 몫은 일 파일에 앞 묶음 크기(이PC몫 앞수), 번호별 서버초(끝내지 못한 파일은 뺌), 공용 git 폴더의 시간장부 자리를 싣고, 걸리지 않으면 앞차례는 싣지 않는다', (t) => {
  희소읽기끔(t);
  const root = 저장소(t, {
    'tests/가.test.js': "require('node:test')('됨', () => {});\n",
    'tests/나.test.js': "require('node:test')('됨', () => {});\n",
  });
  const 시험 = ['tests/가.test.js', 'tests/나.test.js'];
  const 받은 = [];
  몰이받기 = (일, { env }) => {
    assert.equal(env.SYNK_CORTEX_TELEMETRY_DIR, process.env.SYNK_CORTEX_TELEMETRY_DIR || path.join(일.폴더, 'wal-telemetry'));
    받은.push(일);
    const 줄 = [{ 몰이판: 1, 수: 일.시험.length }, ...일.시험.flatMap((_, 번호) => [{ 번호, 시작: true }, { 번호, 종료: 0, 신호: null }]), { 끝: true }];
    fs.writeFileSync(path.join(일.폴더, '장부.jsonl'), 줄.map((x) => `${JSON.stringify(x)}\n`).join(''));
    일.시험.forEach((_, 번호) => fs.writeFileSync(path.join(일.폴더, `${번호}.tap`), 통과TAP));
    return { status: 0, signal: null, stdout: '', stderr: '' };
  };
  // 서버: 가는 30초 만에 깨졌고(이 PC가 다시 돌 앞 묶음), 나는 서버 한도에 끊겨 끝내지 못했다(뒤 묶음 · 서버초 없음)
  const 서버장부 = [{ 몰이판: 1, 수: 2 }, { 번호: 0, 시작: true }, { 번호: 0, 종료: 1, 신호: null }, { 번호: 1, 시작: true }, { 끊김: true }, { 끝: true }];
  const 일꾼 = { 실행: () => ({ 몰이: { status: 0, signal: null }, 장부글: 서버장부.map((x) => `${JSON.stringify(x)}\n`).join(''), 환경: [], 초: 40,
    taps: { 0: 'TAP version 13\nnot ok 1 - 서버 깨짐\n1..1\n# tests 1\n# suites 0\n# pass 0\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 30000\n',
      1: 'TAP version 13\nok 1 - 반쯤\n' } }) };
  const r = 관련.돌리기({ root, 시험, 자리: false, 일꾼 });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.equal(받은.length, 1);
  const [일] = 받은;
  assert.deepEqual(일.시험, 시험);
  assert.equal(일.앞수, 1, '서버가 깨뜨린 가가 앞 묶음이다');
  assert.deepEqual(일.서버초, { 0: 30 }, '서버가 끝내지 못한 나(Infinity)는 서버초에서 빠져 모르는 파일로 남는다');
  assert.match(String(일.시간장부).replace(/\\/g, '/'), /\/\.git\/synk-관련시험\/이PC시간\.json$/);
  assert.equal(Object.hasOwn(일, '앞차례'), false, '앞 묶음이 하나뿐이라 걸리지 않는다');
  assert.equal(Object.hasOwn(r.일꾼.이PC, '차례바꿈'), false);
  // 일꾼 없이 이 PC가 다 도는 판은 묶음 · 서버초 없이 시간장부만 싣고, 시간장부: null이면 그것도 없다
  받은.length = 0;
  assert.equal(관련.돌리기({ root, 시험, 자리: false }).통과함, true);
  assert.deepEqual([받은[0].앞수, 받은[0].서버초, typeof 받은[0].시간장부, 받은[0].앞차례], [undefined, undefined, 'string', undefined]);
  받은.length = 0;
  assert.equal(관련.돌리기({ root, 시험, 자리: false, 시간장부: null }).통과함, true);
  assert.equal(Object.hasOwn(받은[0], '시간장부'), false);
});

test('관련시험 — 차례를 바꿔 돈 이 PC 몫이 한도에 끊기면 앞 묶음을 다 봤어도 시간 넘김 주의로 넘기지 않고 멈춘다(면제없음) · 바꾸지 않은 판은 전처럼 주의다 · 다 끝나면 통과다', (t) => {
  희소읽기끔(t);
  const 시험 = ['tests/가.test.js', 'tests/나.test.js', 'tests/다.test.js', 'tests/라.test.js'];
  const root = 저장소(t, Object.fromEntries(시험.map((p) => [p, "require('node:test')('됨', () => {});\n"])));
  // 서버: 가 · 나 · 다는 깨졌고(앞 묶음 — 이 PC가 파일째 다시 본다) 라는 서버 한도에 끊겼다(뒤 묶음)
  const 깨진TAP = 'TAP version 13\nnot ok 1 - 서버 깨짐\n1..1\n# tests 1\n# suites 0\n# pass 0\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 30000\n';
  const 서버장부 = [{ 몰이판: 1, 수: 4 }, ...[0, 1, 2].flatMap((번호) => [{ 번호, 시작: true }, { 번호, 종료: 1, 신호: null }]), { 번호: 3, 시작: true }, { 끊김: true }, { 끝: true }];
  const 일꾼 = { 실행: () => ({ 몰이: { status: 0, signal: null }, 장부글: 서버장부.map((x) => `${JSON.stringify(x)}\n`).join(''), 환경: [], 초: 40,
    taps: { 0: 깨진TAP, 1: 깨진TAP, 2: 깨진TAP, 3: 'TAP version 13\nok 1 - 반쯤\n' } }) };
  // 가짜 몰이: 받은 일의 차례(앞차례가 있으면 그것, 뒤 묶음은 받은 차례)대로 띄우고, 끊을 번호는 한도에 끊긴 것으로 적는다
  let 끊을 = new Set();
  const 받은 = [];
  몰이받기 = (일) => {
    받은.push(일);
    const 모두 = 일.시험.map((_, i) => i), 차례 = 일.앞차례 ? [...일.앞차례, ...모두.filter((i) => i >= 일.앞수)] : 모두;
    const 줄 = [{ 몰이판: 1, 수: 일.시험.length }, ...차례.flatMap((번호) => [{ 번호, 시작: true }, ...(끊을.has(번호) ? [] : [{ 번호, 종료: 0, 신호: null }])]),
      ...(끊을.size ? [{ 끊김: true }] : []), { 끝: true }];
    fs.writeFileSync(path.join(일.폴더, '장부.jsonl'), 줄.map((x) => `${JSON.stringify(x)}\n`).join(''));
    for (const 번호 of 차례) fs.writeFileSync(path.join(일.폴더, `${번호}.tap`), 끊을.has(번호) ? 'TAP version 13\nok 1 - 반쯤\n' : 통과TAP);
    return { status: 0, signal: null, stdout: '', stderr: '' };
  };
  // 이 PC 장부: 다는 지난번 이 PC 몫의 앞 묶음에서 돌다 끊겼다 — 이번 판은 다를 맨 먼저 띄운다
  const 끊긴장부 = () => 시간장부파일(t, { 'tests/다.test.js': { 끊김초: 800, 끊김때: 때(), 앞끊김: true } });
  const 돌리기 = (시간장부) => { 받은.length = 0; return 관련.돌리기({ root, 시험, 자리: false, 일꾼, 시간장부 }); };

  끊을 = new Set([3]); // 앞 묶음은 다 끝나고 뒤 묶음 라만 한도에 끊긴다
  const 바꾼끊김 = 돌리기(끊긴장부());
  assert.deepEqual([받은[0].앞수, 받은[0].앞차례], [3, [2, 0, 1]]);
  assert.deepEqual([바꾼끊김.통과함, 바꾼끊김.시간넘김, 바꾼끊김.실패수, 바꾼끊김.면제없음], [false, true, 0, true], JSON.stringify(바꾼끊김));
  assert.match(바꾼끊김.이유, /먼저 볼 파일의 차례를 바꿔 띄운 판이 한도 안에 다 끝나지 않았다/);
  assert.equal(바꾼끊김.일꾼.이PC.차례바꿈.까닭, '앞끊김');
  assert.equal(바꾼끊김.일꾼.이PC.결과, '시간 넘김(지난번 한도에 끊긴 파일부터 띄움: tests/다.test.js)');
  // 차례를 바꾸지 않은 판(장부 없음)은 같은 끊김이 전처럼 시간 넘김 주의다
  const 그대로끊김 = 돌리기(null);
  assert.equal(Object.hasOwn(받은[0], '앞차례'), false);
  assert.deepEqual([그대로끊김.면제없음, 관련.시간만넘김(그대로끊김), Object.hasOwn(그대로끊김.일꾼.이PC, '차례바꿈')], [undefined, true, false], JSON.stringify(그대로끊김));
  assert.doesNotMatch(그대로끊김.이유, /차례를 바꿔/);
  // 차례를 바꾼 판도 다 끝나면 통과다
  끊을 = new Set();
  const 바꾼통과 = 돌리기(끊긴장부());
  assert.deepEqual([바꾼통과.통과함, 바꾼통과.면제없음], [true, undefined], JSON.stringify(바꾼통과));
  assert.equal(바꾼통과.일꾼.이PC.결과, '통과(지난번 한도에 끊긴 파일부터 띄움: tests/다.test.js)');
  // 솔리오 자동 갱신이 제 차례를 준 판(SYNK_SOLIO_PC_ORDER)은 같은 장부여도 다시 세우지 않는다 — 그 차례 그대로 돌고, 갱신이 글자까지 맞춰 읽는
  // 멈춤 이유(tools/lib/solio-index-refresh.cjs refusal)에 차례를 바꿨다는 글이 끼지 않는다
  const 앞순서 = process.env.SYNK_SOLIO_PC_ORDER;
  t.after(() => { if (앞순서 === undefined) delete process.env.SYNK_SOLIO_PC_ORDER; else process.env.SYNK_SOLIO_PC_ORDER = 앞순서; });
  끊을 = new Set([3]);
  for (const 준차례 of [[], ['tests/나.test.js']]) { // 첫 실행은 빈 목록을, 다시 도는 판은 못 끝낸 파일을 준다
    process.env.SYNK_SOLIO_PC_ORDER = JSON.stringify(준차례);
    const 솔리오판 = 돌리기(끊긴장부());
    assert.deepEqual([받은[0].시험, 받은[0].앞수, 받은[0].서버초, 받은[0].앞차례], [시험, undefined, undefined, undefined]);
    assert.deepEqual([솔리오판.시간넘김, 솔리오판.면제없음, Object.hasOwn(솔리오판.일꾼.이PC, '차례바꿈')], [true, undefined, false], JSON.stringify(솔리오판));
    assert.equal(솔리오판.일꾼.이PC.결과, '시간 넘김');
    assert.doesNotMatch(솔리오판.이유, /차례를 바꿔/);
  }
});

test('관련시험 — 이 PC가 이어서 바쁘면 시간을 재는 시험도 함께 띄우라고 일 파일에 싣고 결과에 남긴다 · 한가하면 전과 같다 · 솔리오 갱신 판은 결과 글이 그대로다 · 한도에 끊긴 판의 판정은 전과 같다', (t) => {
  희소읽기끔(t);
  const 윈도우 = process.platform === 'win32'; // 혼자 먼저 도는 규칙이 윈도우에만 있다 — 리눅스에서는 바빠도 싣지 않는다
  const 옛 = { 상한: process.env.SYNK_LOCAL_TEST_CONCURRENCY, 순서: process.env.SYNK_SOLIO_PC_ORDER };
  t.after(() => { for (const [k, v] of [['SYNK_LOCAL_TEST_CONCURRENCY', 옛.상한], ['SYNK_SOLIO_PC_ORDER', 옛.순서]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  process.env.SYNK_LOCAL_TEST_CONCURRENCY = '4';
  delete process.env.SYNK_SOLIO_PC_ORDER;
  const 시험 = ['tests/가.test.js', 'tests/나.test.js', 시간재는시험].sort();
  const root = 저장소(t, Object.fromEntries(시험.map((p) => [p, "require('node:test')('됨', () => {});\n"])));
  // 서버: 나만 한도에 끊겼고(뒤 묶음) 가와 시간을 재는 시험은 깨졌다(앞 묶음 — 이 PC가 다시 본다)
  const 나 = 시험.indexOf('tests/나.test.js');
  const 깨진TAP = 'TAP version 13\nnot ok 1 - 서버 깨짐\n1..1\n# tests 1\n# suites 0\n# pass 0\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 30000\n';
  const 서버장부 = [{ 몰이판: 1, 수: 3 }, ...[0, 1, 2].flatMap((번호) => [{ 번호, 시작: true }, ...(번호 === 나 ? [] : [{ 번호, 종료: 1, 신호: null }])]), { 끊김: true }, { 끝: true }];
  const 일꾼 = { 실행: () => ({ 몰이: { status: 0, signal: null }, 장부글: 서버장부.map((x) => `${JSON.stringify(x)}\n`).join(''), 환경: [], 초: 40,
    taps: Object.fromEntries([0, 1, 2].map((번호) => [번호, 번호 === 나 ? 'TAP version 13\nok 1 - 반쯤\n' : 깨진TAP])) }) };
  let 끊을 = null;
  const 받은 = [];
  몰이받기 = (일) => {
    받은.push(일);
    const 끊긴 = (번호) => 일.시험[번호] === 끊을;
    const 줄 = [{ 몰이판: 1, 수: 일.시험.length }, ...일.시험.flatMap((_, 번호) => [{ 번호, 시작: true }, ...(끊긴(번호) ? [] : [{ 번호, 종료: 0, 신호: null }])]),
      ...(끊을 ? [{ 끊김: true }] : []), { 끝: true }];
    fs.writeFileSync(path.join(일.폴더, '장부.jsonl'), 줄.map((x) => `${JSON.stringify(x)}\n`).join(''));
    일.시험.forEach((_, 번호) => fs.writeFileSync(path.join(일.폴더, `${번호}.tap`), 끊긴(번호) ? 'TAP version 13\nok 1 - 반쯤\n' : 통과TAP));
    return { status: 0, signal: null, stdout: '', stderr: '' };
  };
  let 잰 = 0;
  const 돌리기 = (부하, 덧 = { 일꾼 }) => { 받은.length = 0; 잰 = 0; return 관련.돌리기({ root, 시험, 자리: false, 시간장부: null, 부하재기: () => { 잰++; return 부하; }, ...덧 }); };
  const 함께 = 윈도우 ? true : undefined, 글 = 윈도우 ? '(PC가 바빠 시간을 재는 시험도 다른 시험과 함께 띄움)' : '';

  const 바쁜판 = 돌리기(바쁨);
  assert.deepEqual([바쁜판.통과함, 받은[0].시험.includes(시간재는시험), 받은[0].선행함께, 잰], [true, true, 함께, 윈도우 ? 3 : 0], JSON.stringify(바쁜판));
  assert.deepEqual([바쁜판.일꾼.이PC.결과, 바쁜판.일꾼.이PC.선행함께], [`통과${글}`, 함께]);
  const 한가한판 = 돌리기(한가);
  assert.deepEqual([한가한판.통과함, Object.hasOwn(받은[0], '선행함께'), 잰], [true, false, 윈도우 ? 1 : 0]);
  assert.deepEqual([한가한판.일꾼.이PC.결과, Object.hasOwn(한가한판.일꾼.이PC, '선행함께')], ['통과', false]);
  // 일꾼 없이 이 PC가 다 도는 판도 같다
  assert.deepEqual([돌리기(바쁨, {}).선행함께, 받은[0].선행함께], [함께, 함께]);
  // 솔리오 자동 갱신은 결과 글을 글자까지 맞춰 읽는다(tools/lib/solio-index-refresh.cjs refusal) — 띄우는 길은 같고 글은 늘 그대로다
  process.env.SYNK_SOLIO_PC_ORDER = JSON.stringify(['tests/가.test.js']);
  const 솔리오판 = 돌리기(바쁨);
  assert.deepEqual([받은[0].선행함께, 솔리오판.일꾼.이PC.결과, 솔리오판.일꾼.이PC.선행함께], [함께, '통과', 함께]);
  delete process.env.SYNK_SOLIO_PC_ORDER;
  // 함께 띄운 판은 늦게 시작하는 파일이 없으니 판정을 더하거나 덜지 않는다 — 뒤 묶음만 끊기면 한가한 판과 똑같이 시간 넘김 주의다
  끊을 = 'tests/나.test.js';
  const 추림 = (r) => [r.통과함, r.시간넘김, r.실패수, r.면제없음, 관련.시간만넘김(r), r.이유];
  const 바쁜끊김 = 돌리기(바쁨), 한가한끊김 = 돌리기(한가);
  assert.deepEqual(추림(바쁜끊김), 추림(한가한끊김));
  assert.deepEqual([바쁜끊김.시간넘김, 바쁜끊김.면제없음, 바쁜끊김.일꾼.이PC.결과], [true, undefined, `시간 넘김${글}`]);
});

test('이PC몫 — 앞수는 차례 앞쪽의 꼭 볼 것과 서버가 깨뜨린 것의 수다', (t) => {
  const 시험 = ['tests/가.test.js', 'tests/나.test.js', 'tests/다.test.js'];
  // 시험 글을 읽을 수 있어야 한다 — 못 읽는 파일은 이 PC 환경에 기댄다고 보아 모두 꼭 볼 것이 된다
  const root = 저장소(t, Object.fromEntries(시험.map((p) => [p, "require('node:test')('됨', () => {});\n"])));
  // 가 · 다는 서버가 끝내지 못했고(깨끗하지 않다) 나는 서버가 깨뜨렸다 — 차례는 나(앞 묶음), 가 · 다(뒤 묶음)다
  const 원격 = { 실패: [{ 이름: '서버 깨짐', 파일: 'tests/나.test.js' }], 서버환경: [] };
  const 서버봄 = { 깨끗: new Set(), 건너뜀: {}, 못본: null, 초: {}, 읽음: null, 돈: {} };
  const 몫 = 관련.이PC몫(root, 시험, 원격, 서버봄, null);
  assert.deepEqual([몫.차례, 몫.앞수], [['tests/나.test.js', 'tests/가.test.js', 'tests/다.test.js'], 1]);
  const 다깨끗 = 관련.이PC몫(root, 시험, { 실패: [], 서버환경: [] }, { ...서버봄, 깨끗: new Set(시험) }, null);
  assert.deepEqual([다깨끗.차례, 다깨끗.앞수], [[], 0], '볼 파일이 없으면 0이다');
  // 꼭 볼 파일(이 PC 전용)도 앞 묶음이다 — 이름이 뒤쪽인 라가 서버가 깨뜨린 나 다음, 서버가 끝내지 못한 가 · 다 앞에 선다(GPT 핵심 GA5)
  const 넷 = [...시험, 'tests/라.test.js'];
  const root4 = 저장소(t, Object.fromEntries(넷.map((p) => [p, "require('node:test')('됨', () => {});\n"])));
  const 꼭몫 = 관련.이PC몫(root4, 넷, { ...원격, 이PC전용: ['tests/라.test.js'] }, 서버봄, null);
  assert.equal(꼭몫.꼭.has('tests/라.test.js') && !꼭몫.꼭.has('tests/가.test.js'), true);
  assert.deepEqual([꼭몫.차례, 꼭몫.앞수], [['tests/나.test.js', 'tests/라.test.js', 'tests/가.test.js', 'tests/다.test.js'], 2]);
});

test('단독 몰이는 기존 WAL 폴더를 허용하고 정리가 막혀도 정상 완료한다', async t => {
  const name = 'SYNK_CORTEX_TELEMETRY_DIR', old = process.env[name];
  t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
  delete process.env[name];
  const 폴더 = 새폴더(t, 'synk-wal-busy-'), dir = path.join(폴더, 'wal-telemetry');
  fs.mkdirSync(dir);
  const remove = fs.rmSync;
  let attempts = 0;
  t.mock.method(fs, 'rmSync', (target, options) => {
    if (target !== dir) return remove(target, options);
    attempts++;
    throw Object.assign(Error('busy'), { code: 'EBUSY' });
  });
  const paths = [];
  await 몰기({ 폴더, 시험: ['tests/wal.test.js'], 고정: ['--test'], 동시: 1, 한도ms: 0 }, {
    띄우기(_, args, { env }) {
      paths.push(env[name]);
      const child = new EventEmitter();
      setImmediate(() => child.emit('close', 0, null));
      return child;
    },
  });
  assert.deepEqual(paths, [dir]);
  assert.equal(attempts, 1);
  assert.deepEqual(장부(폴더).at(-1), { 끝: true });
});

test('관련 시험과 단독 몰이는 직접 지정하지 않은 WAL 경로만 격리하고 종료 뒤 지운다', async t => {
  희소읽기끔(t);
  const name = 'SYNK_CORTEX_TELEMETRY_DIR', old = process.env[name];
  t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
  delete process.env[name];
  const root = 새폴더(t, 'synk-wal-run-'), 시험 = ['tests/wal.test.js'];
  fs.mkdirSync(path.join(root, 'tests'));
  fs.writeFileSync(path.join(root, 시험[0]), `
    require('node:test')('WAL', () => {
      delete process.env.NODE_TEST_CONTEXT;
      process.env.SYNK_CORTEX_NATIVE = 'off';
      const fs = require('node:fs'), path = require('node:path');
      const assert = require('node:assert/strict');
      const wal = require(${JSON.stringify(require.resolve('../tools/worker-loop/wal-telemetry.cjs'))});
      const dir = process.env.SYNK_CORTEX_TELEMETRY_DIR;
      assert.ok(dir && path.isAbsolute(dir));
      assert.equal(wal.telemetryDir(), dir);
      wal.recordWalUsage('fallback');
      const usage = fs.readdirSync(dir).find(name => name.startsWith('wal-usage-') && name.endsWith('.json'));
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, usage))).fallback, 1);
      fs.writeFileSync('where.txt', dir);
    });
  `);
  const custom = path.join(root, 'custom');
  for (const explicit of [false, true]) {
    const result = 관련.돌리기({ root, 시험, 자리: false, 시간장부: null, 추가환경: explicit ? { [name]: custom } : {} });
    assert.equal(result.통과함, true, JSON.stringify(result));
    const dir = fs.readFileSync(path.join(root, 'where.txt'), 'utf8');
    if (explicit) assert.equal(dir, custom);
    else assert.equal(path.basename(dir), 'wal-telemetry');
    assert.equal(fs.existsSync(dir), explicit);
    assert.equal(process.env[name], undefined);
  }
  for (const explicit of [false, true]) {
    if (explicit) process.env[name] = custom;
    const 폴더 = 새폴더(t, 'synk-wal-direct-'), paths = [];
    await 몰기({ 폴더, 시험, 고정: ['--test'], 동시: 1, 한도ms: 0, 빼고: { 0: { 뺄: 'skip' } } }, {
      띄우기(_, args, { env }) {
        paths.push([env[name], Boolean(env.SYNK_HOOK_WATCH)]);
        const child = new EventEmitter();
        setImmediate(() => child.emit('close', 1, null)); // 찾기 실패 후 파일 전체 재시도
        return child;
      },
    });
    const dir = explicit ? custom : path.join(폴더, 'wal-telemetry');
    assert.deepEqual(paths, [[dir, true], [dir, false]]);
    assert.equal(fs.existsSync(dir), explicit);
  }
});
