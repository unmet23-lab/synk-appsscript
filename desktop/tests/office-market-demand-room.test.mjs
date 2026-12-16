// 기획부 「시장 수요 조사관」 작업 화면의 줄 자료와 방(office-market-demand-model.mjs · office-market-demand-room.mjs). DOM 없이 본다.
// 숫자는 본체가 받아들인 값만 보이고, 읽지 못한 페이지는 「미확인」과 까닭만 보인다(거짓 숫자 0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKET_COUNTRIES, marketGroups, marketPicked, marketDelta, marketStage, marketReason, marketDiffLine, marketTitle, MARKET_CODE_SAY, MARKET_SOURCE_GONE } from '../renderer/office-market-demand-model.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { createMarketDemandRoom } from '../renderer/office-market-demand-room.mjs';
import { officeRoom } from '../renderer/office-room.mjs';

const ev = (o = {}) => ({ status: 'accepted', kind: 'marketSize', access: 'public', sourceUrl: 'https://stat.example/kr', year: 2025, value: 1200000000000, unit: 'KRW', label: '원문', reason: null, calculation: null, ...o });
const ROWS = [
  { country: 'KR', seriesId: 'kr-size', metricId: 'm1', operation: null, inputs: [], evidence: ev() },
  { country: 'KR', seriesId: 'kr-growth', metricId: null, operation: 'growth', inputs: ['a', 'b'], evidence: ev({ kind: 'growthRate', value: 12.5, unit: '%', label: '추정',
    calculation: { operation: 'growth', formula: '(1200 KRW − 1066 KRW) / 1066 KRW × 100 = 12.5 %', operands: [{ year: 2024, value: 1066, unit: 'KRW', sourceUrl: 'https://stat.example/2024' }, { year: 2025, value: 1200, unit: 'KRW', sourceUrl: 'https://stat.example/2025' }] } }) },
  { country: 'JP', seriesId: 'unread-abc', metricId: null, operation: null, inputs: [], evidence: { status: 'unverified', kind: null, access: 'paywall', sourceUrl: 'https://report.example/jp', year: null, value: null, unit: null, label: null, reason: 'paywall', calculation: null } },
  { country: 'JP', seriesId: 'jp-demand', metricId: null, operation: null, inputs: [], evidence: { status: 'held', kind: 'demand', access: 'public', sourceUrl: 'https://jp.example', year: 2025, value: null, unit: null, label: null, reason: 'invalid_unit', calculation: null } },
];
const LATEST = { snapshot: { version: 1, member: 'm', revision: 3, researchedAt: '2026-12-03T01:00:00.000Z', plan: { countries: ['KR', 'JP'], industries: ['꽃 배달'], targets: ['직장인'], queries: [] }, rows: ROWS },
  diff: { baseline: 2, status: 'compared', changes: [{ country: 'KR', seriesId: 'kr-growth', type: 'changed', delta: { label: '추정', value: 2.5, unit: 'pp' } }] } };
const SNAP = (patch = {}) => ({ ok: true, feature: 'market-demand', departmentId: 'dplan', progress: null, countries: ['한국', '일본'],
  plan: { ready: true, industries: ['꽃 배달'], targets: ['직장인'] }, latest: LATEST, broken: false, readerReady: true, running: false, ...patch });

function harness(answers = {}, first = SNAP()) {
  const calls = [];
  let snap = first;
  const api = {
    featureSnapshot: () => Promise.resolve(snap),
    featureAction: (f, d, action, args) => { calls.push([action, args]); const a = answers[action]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); },
  };
  const room = createMarketDemandRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  return { room, calls, set: s => { snap = s; } };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('나라 고르기: 열두 나라, 저장된 한국어 이름을 코드로 읽는다', () => {
  assert.deepEqual(MARKET_COUNTRIES.map(c => c[0]), ['한국', '미국', '일본', '중국', '베트남', '몽골', '영국', '독일', '프랑스', '캐나다', '호주', '인도']);
  assert.deepEqual(marketPicked(['한국', '일본', '없는나라', 'US']), ['KR', 'JP', 'US']);
  assert.deepEqual(marketPicked(null), []);
});

test('결과 표: 원문과 추정을 나누고, 추정은 산식과 피연산자 원문을, 미확인 · 보류는 까닭만 보인다', () => {
  const [kr, jp] = marketGroups(SNAP());
  assert.equal(kr.name, '한국');
  assert.deepEqual([kr.rows[0].tag, kr.rows[0].value, kr.rows[0].unit, kr.rows[0].year], ['원문', '1,200,000,000,000', '원', 2025]);
  assert.equal(kr.rows[1].tag, '추정');
  assert.equal(kr.rows[1].formula, '(1200 KRW − 1066 KRW) / 1066 KRW × 100 = 12.5 %');
  assert.deepEqual(kr.rows[1].operands.map(o => o.url), ['https://stat.example/2024', 'https://stat.example/2025']);
  assert.equal(kr.rows[1].delta, '+2.5%포인트');
  assert.deepEqual(kr.rows[1].slot, { country: 'KR', seriesId: 'kr-growth', kind: 'growthRate', year: 2025, value: 12.5, unit: '%', label: '추정', startYear: 2024 });
  assert.equal(jp.rows[0].tag, '미확인');
  assert.equal(jp.rows[0].reason, '유료 구독 페이지라 읽지 않았습니다');
  assert.equal('value' in jp.rows[0], false, '미확인 줄에는 숫자가 없다');
  assert.equal(jp.rows[1].tag, '보류');
  assert.equal(jp.rows[1].reason, '단위가 맞지 않았습니다');
  assert.equal(marketReason({ status: 'unverified', reason: 'operand_login' }), '산식에 쓴 페이지가 로그인이 필요한 페이지라 읽지 않았습니다');
  assert.equal(marketDelta({ value: -3, unit: 'KRW' }), '−3 원');
  assert.equal(marketDiffLine(SNAP()), '지난 조사와 비교해 바뀐 값이 1개입니다.');
  assert.equal(marketDiffLine(SNAP({ latest: { ...LATEST, diff: { status: 'first', changes: [] } } })), '첫 조사입니다. 다음 조사부터 바뀐 값을 비교합니다.');
});

test('단계: 읽는 중 · 오류 · 조사 중 · 손상 · 시작 · 결과', () => {
  assert.equal(marketStage(null), 'loading');
  assert.equal(marketStage({ ok: false }), 'error');
  assert.equal(marketStage(SNAP({ running: true })), 'run');
  assert.equal(marketStage(SNAP({ broken: true, latest: null })), 'broken');
  assert.equal(marketStage(SNAP({ latest: null })), 'start');
  assert.equal(marketStage(SNAP()), 'result');
});

test('부서 줄: 기획부에 「시장 수요」 기능 줄이 선다', () => {
  const v = officeRoom({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'dplan', name: '기획부', folder: 'C:\\p' }], tasking: { tasks: [] } }, {}, Date.now());
  assert.ok(v.rows[0].more.some(m => m[6] === 'feature' && m[1] === '시장 수요' && m[4] === 'market-demand'));
});

test('방: 고른 나라가 저장과 다르면 set-countries를 먼저 보내고 run, 다섯 나라를 넘기지 않는다', async () => {
  const h = harness({ run: { ok: true, revision: 4, rows: 7, status: 'compared', changes: 1 } });
  h.room.open('dplan'); await flush();
  let sc = h.room.scene(null, { deptName: '기획부' });
  assert.equal(sc.stage, 'result');
  assert.equal(sc.picked, 2);
  assert.deepEqual(sc.say, ['2개 나라를 조사해 한국 1곳에서 숫자 2개를 확인했습니다.', '읽지 못했거나 보류한 자료 2개는 이유와 함께 남겼습니다.']);
  await h.room.handle({ act: 'mkt-run' });
  assert.deepEqual(h.calls.map(c => c[0]), ['run'], '같은 나라면 저장하지 않고 바로 조사한다');
  for (const c of ['US', 'CN', 'VN']) await h.room.handle({ act: 'mkt-country', arg: c });
  await h.room.handle({ act: 'mkt-country', arg: 'DE' });
  sc = h.room.scene(null, {});
  assert.equal(sc.picked, 5);
  assert.equal(sc.live, '한 번에 다섯 나라까지 고를 수 있습니다.');
  await h.room.handle({ act: 'mkt-run' });
  assert.deepEqual(h.calls.slice(1).map(c => c[0]), ['set-countries', 'run']);
  assert.deepEqual(h.calls[1][1], { countries: ['한국', '일본', '미국', '중국', '베트남'] });
  assert.deepEqual(h.calls[2][1], {});
  assert.equal(h.room.scene(null, {}).live, '조사를 마쳤습니다. 자료 7줄을 모았습니다.');
});

test('방: 조사 연결이 없으면(NOT_CONFIGURED) 단추를 막고 차분히 안내한다, 계획서가 없으면 계획서를 먼저', async () => {
  const h = harness({ run: { ok: false, code: 'NOT_CONFIGURED' } }, SNAP({ readerReady: false, latest: null }));
  h.room.open('dplan'); await flush();
  const sc = h.room.scene(null, {});
  assert.equal(sc.stage, 'start');
  assert.equal(sc.ready, false);
  assert.equal(sc.canRun, false);
  await h.room.handle({ act: 'mkt-run' });
  assert.equal(h.room.scene(null, {}).live, MARKET_CODE_SAY.NOT_CONFIGURED);
  const np = harness({}, SNAP({ plan: { ready: false, industries: [], targets: [] }, latest: null }));
  np.room.open('dplan'); await flush();
  const s2 = np.room.scene(null, {});
  assert.equal(s2.canRun, false);
  assert.equal(s2.say[0], '사업계획서에서 업종과 목표 고객을 먼저 읽습니다.');
});

test('방: 손상된 기록은 「새로 시작」(recover)과 「손상 기록 두고 다시 조사」(run recoverCorrupt)', async () => {
  const h = harness({ recover: { ok: true, recovered: true } }, SNAP({ broken: true, latest: null }));
  h.room.open('dplan'); await flush();
  assert.equal(h.room.scene(null, {}).stage, 'broken');
  await h.room.handle({ act: 'mkt-recover' });
  assert.deepEqual(h.calls[0], ['recover', {}]);
  assert.equal(h.room.scene(null, {}).live, '손상된 기록을 옮겨 두었습니다. 새로 조사할 수 있습니다.');
  await h.room.handle({ act: 'mkt-run-recover' });
  assert.deepEqual(h.calls.at(-1), ['run', { recoverCorrupt: true }]);
});

test('방: 추정 줄을 펼치고, 계획서 출처 칸 연결 확인(gap-check)은 preload의 칸 꼴로만 보낸다', async () => {
  const GAPS = { ready: true, industries: ['꽃 배달'], targets: ['직장인'], gaps: [{ field: 'body.2', n: 4, text: '성장률 [출처]' }] };
  const h = harness({ 'gap-check': { ok: true, revision: 3, attachment: { cite: { quote: '2024년부터 2025년까지 KR 성장률 12.5% (추정)', src: '시장 조사 자료로 계산한 추정치 …' } } } }, SNAP({ plan: GAPS }));
  h.room.open('dplan'); await flush();
  await h.room.handle({ act: 'mkt-open', arg: 'KR/kr-growth' });
  let row = h.room.scene(null, {}).groups[0].rows[1];
  assert.equal(row.open, true);
  assert.equal('slot' in row, false, '장면에는 칸 꼴을 싣지 않는다');
  await h.room.handle({ act: 'mkt-gap', arg: 'KR/kr-growth' });
  const [, args] = h.calls.find(c => c[0] === 'gap-check');
  assert.deepEqual(Object.keys(args), ['slot']);
  // 하드코딩한 body.0이 아니라 그 줄의 실제 값과 계획서의 실제 빈 칸을 보낸다(B2-P1-7)
  assert.deepEqual(args.slot, { placeholder: '[출처]', field: 'body.2', n: 4, country: 'KR', seriesId: 'kr-growth', kind: 'growthRate', year: 2025, value: 12.5, unit: '%', label: '추정', startYear: 2024 });
  row = h.room.scene(null, {}).groups[0].rows[1];
  assert.equal(row.gap.ok, true);
  assert.match(row.gap.quote, /12\.5%/);
  await h.room.handle({ act: 'mkt-gap', arg: 'JP/unread-abc' });
  assert.equal(h.calls.filter(c => c[0] === 'gap-check').length, 1, '미확인 줄은 보내지 않는다');
});

test('B2-P1-7: 계획서에 빈 출처 칸이 없으면 대조를 보내지 않고 그 상태를 말한다', async () => {
  const h = harness({}, SNAP());
  h.room.open('dplan'); await flush();
  assert.equal(h.room.scene(null, {}).gapsReady, false);
  await h.room.handle({ act: 'mkt-gap', arg: 'KR/kr-size' });
  assert.equal(h.calls.filter(c => c[0] === 'gap-check').length, 0);
  assert.deepEqual(h.room.scene(null, {}).groups[0].rows[0].gap, { ok: false, none: true });
});

test('P1-2: 조사 연결이 준비되지 않았으면 준비 중이라고 정직하게 말하고 조사 단추를 세우지 않는다', async () => {
  const h = harness({}, SNAP({ readerReady: false, latest: null }));
  h.room.open('dplan'); await flush();
  const sc = h.room.scene(null, {});
  assert.deepEqual([sc.ready, sc.canRun], [false, false]);
  assert.equal(sc.say[0], '숫자를 가져올 공개 통계 연결을 준비하고 있습니다.');
  assert.match(MARKET_CODE_SAY.NOT_CONFIGURED, /공개 통계 연결을 준비/);
});

test('B2-P1-8: 손상 단계에서는 어느 조사 단추로 와도 recoverCorrupt:true로 보낸다', async () => {
  const h = harness({}, SNAP({ broken: true, latest: null }));
  h.room.open('dplan'); await flush();
  await h.room.handle({ act: 'mkt-run' });
  assert.deepEqual(h.calls.at(-1), ['run', { recoverCorrupt: true }]);
});

test('B2-P2-1 · B2-P2-2: 누르면 곧바로 조사 중으로 보이고, 저장 중에 더 고른 나라는 저장 답이 덮지 않는다', async () => {
  let release, room;
  const h = harness({ 'set-countries': () => new Promise(r => { release = r; }), run: { ok: true, rows: 1 } });
  room = h.room;
  room.open('dplan'); await flush();
  await room.handle({ act: 'mkt-country', arg: 'US' });
  const going = room.handle({ act: 'mkt-run' });
  await flush();
  assert.equal(room.scene(null, {}).stage, 'run', '답을 기다리는 동안 조사 중이다');
  await room.handle({ act: 'mkt-country', arg: 'CN' });
  release({ ok: true });
  await going;
  assert.deepEqual(room.scene(null, {}).countries.filter(c => c.on).map(c => c.code), ['KR', 'US', 'JP', 'CN']);
  assert.notEqual(room.scene(null, {}).stage, 'run');
});

test('B2-P2-3 · 미학: 새 지표만 있으면 그렇게 말하고, 제목은 조사한 나라와 확인한 나라를 나눈다', () => {
  const only = SNAP({ latest: { ...LATEST, diff: { status: 'compared', changes: [{ country: 'KR', seriesId: 'x', type: 'added' }, { country: 'KR', seriesId: 'y', type: 'added' }] } } });
  assert.equal(marketDiffLine(only), '새 지표 2건을 찾았습니다.');
  assert.equal(marketDelta({ value: 2.5, unit: 'pp' }), '+2.5%포인트');
  const groups = marketGroups(SNAP());
  assert.equal(marketTitle(groups), '2개 나라를 조사해 한국 1곳에서 숫자 2개를 확인했습니다.');
  assert.equal(marketTitle(groups.slice(0, 1)), '1개 나라를 조사해 모두에서 숫자 2개를 확인했습니다.');
});

test('본체: 최신 사업계획서의 지은 판에서 빈 [출처] 칸만 {field, n}으로 모은다', () => {
  const { planGaps } = require('../src/office-feature-market-demand-host.cjs');
  assert.deepEqual(planGaps(null), []);
  const gaps = planGaps({ compose: { refs: [{}, {}], pages: [{ title: '시장', lead: '규모는 1조 원입니다 [출처]', body: ['첫 문단', { text: '성장률 12% [출처]' }] }, { head: '[출처] 없음 아님 [출처]' }] } });
  assert.deepEqual(gaps.map(g => [g.field, g.n]), [['lead', 3], ['body.1', 4], ['head', 5]]);
});

test('화면 글: 가운뎃점 · 줄표와 %p를 쓰지 않는다', async () => {
  const fs = await import('node:fs');
  for (const f of ['office-market-demand-view.mjs', 'office-market-demand-model.mjs', 'office-market-demand-room.mjs']) {
    const strings = fs.readFileSync(new URL('../renderer/' + f, import.meta.url), 'utf8').split(/\r?\n/).filter(l => !/^\s*(\/\*|\/\/|\*)/.test(l) && !/^\s{3}/.test(l))
      .flatMap(l => l.replace(/\/\/.*$/, '').match(/'[^']*'|`[^`]*`/g) || []);
    for (const t of strings) { assert.doesNotMatch(t, /[·—]/, f + ' ' + t); assert.doesNotMatch(t, /%p\b/, f + ' ' + t); }
  }
});

test('R2B2-P1-6: 빈 출처 칸이 여럿이면 맞는 칸이 나올 때까지 차례로 대조해 두 번째 칸에 붙인다', async () => {
  const GAPS = { ready: true, industries: ['꽃 배달'], targets: ['직장인'], gaps: [{ field: 'lead', n: 2, text: '규모 [출처]' }, { field: 'body.2', n: 4, text: '성장률 [출처]' }] };
  const h = harness({ 'gap-check': args => (args.slot.field === 'body.2' ? { ok: true, revision: 3, attachment: { cite: { quote: 'KR 성장률 12.5%', src: '추정' } } } : { ok: true, revision: 3, attachment: null }) }, SNAP({ plan: GAPS }));
  h.room.open('dplan'); await flush();
  await h.room.handle({ act: 'mkt-gap', arg: 'KR/kr-growth' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'gap-check').map(c => [c[1].slot.field, c[1].slot.n]), [['lead', 2], ['body.2', 4]]);
  const gap = h.room.scene(null, {}).groups[0].rows[1].gap;
  assert.deepEqual([gap.ok, gap.field, gap.n], [true, 'body.2', 4]);
  // 어느 칸에도 맞지 않으면 붙일 수 없다고 말한다
  const none = harness({ 'gap-check': { ok: true, revision: 3, attachment: null } }, SNAP({ plan: GAPS }));
  none.room.open('dplan'); await flush();
  await none.room.handle({ act: 'mkt-gap', arg: 'KR/kr-size' });
  assert.equal(none.calls.filter(c => c[0] === 'gap-check').length, 2);
  assert.deepEqual(none.room.scene(null, {}).groups[0].rows[0].gap, { ok: false });
});

test('R2B2-P1-7: 대조 답이 오는 사이 조사 판이 바뀌었으면 늦은 인용 답은 버린다', async () => {
  const GAPS = { ready: true, industries: ['꽃 배달'], targets: ['직장인'], gaps: [{ field: 'body.2', n: 4, text: '성장률 [출처]' }] };
  let h;
  h = harness({ 'gap-check': () => { h.set(SNAP({ plan: GAPS, latest: { ...LATEST, snapshot: { ...LATEST.snapshot, revision: 4 } } })); return { ok: true, revision: 3, attachment: { cite: { quote: '옛 조사 인용', src: '' } } }; } }, SNAP({ plan: GAPS }));
  h.room.open('dplan'); await flush();
  await h.room.handle({ act: 'mkt-gap', arg: 'KR/kr-growth' });
  const sc = h.room.scene(null, {});
  assert.equal(sc.revision, 4);
  assert.equal(sc.groups[0].rows[1].gap, null, '이전 조사의 인용은 새 판에 붙지 않는다');
  assert.doesNotMatch(JSON.stringify(sc), /옛 조사 인용/);
});

test('R2B2-P1-8: 통계 연결 준비 중에 고른 나라는 바로 저장되고, 닫았다 열어도 남는다', async () => {
  let saved = ['한국'];
  const calls = [];
  const api = {
    featureSnapshot: () => Promise.resolve(SNAP({ readerReady: false, latest: null, countries: [...saved] })),
    featureAction: (_f, _d, action, args) => { calls.push([action, args]); if (action === 'set-countries') saved = [...args.countries]; return Promise.resolve({ ok: true }); },
  };
  const room = createMarketDemandRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dplan'); await flush();
  await room.handle({ act: 'mkt-country', arg: 'VN' });
  assert.deepEqual(calls, [['set-countries', { countries: ['한국', '베트남'] }]]);
  room.close();
  room.open('dplan'); await flush();
  assert.deepEqual(room.scene(null, {}).countries.filter(c => c.on).map(c => c.code), ['KR', 'VN']);
  // 연결이 준비된 판에서는 고르기만으로 저장하지 않는다(조사할 때 저장)
  const ready = harness();
  ready.room.open('dplan'); await flush();
  await ready.room.handle({ act: 'mkt-country', arg: 'VN' });
  assert.equal(ready.calls.length, 0);
});

test('R2B2-P2-1 · 미학: 손상 화면에서 저장된 나라가 없어도 나라를 고를 수 있고, 새로 시작은 막히지 않는다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createMarketDemandView } = await import('../renderer/office-market-demand-view.mjs');
  const fs = await import('node:fs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const h = harness({ recover: { ok: true, recovered: true } }, SNAP({ broken: true, latest: null, countries: [] }));
  h.room.open('dplan'); await flush();
  const view = createMarketDemandView(host, () => {}, document);
  view.render(h.room.scene(null, {}));
  assert.equal(host.querySelectorAll('[data-fx-act="mkt-country"]').length, 12, '손상 화면에도 나라 고르기가 있다');
  assert.equal(host.querySelector('[data-fx-act="mkt-recover"]').disabled, false);
  await h.room.handle({ act: 'mkt-country', arg: 'KR' });
  assert.equal(h.room.scene(null, {}).canRun, true, '나라를 고르면 손상 기록 두고 다시 조사를 누를 수 있다');
  // 결과 화면의 출처는 「출처 페이지 열기」 단추다(오른쪽 「원문」 배지와 겹치지 않는다). 바깥 링크(a)는 두지 않는다.
  // 단추는 본체가 여는 세계은행 지표 페이지에만 선다(12-16 원문 열기)
  const WB = 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD?locations=';
  const wb = r => ({ ...r, evidence: { ...r.evidence, sourceUrl: WB + r.country,
    calculation: r.evidence.calculation && { ...r.evidence.calculation, operands: r.evidence.calculation.operands.map(o => ({ ...o, sourceUrl: WB + r.country + '&year=' + o.year })) } } });
  const done = harness({}, SNAP({ latest: { ...LATEST, snapshot: { ...LATEST.snapshot, rows: ROWS.map(wb) } } }));
  done.room.open('dplan'); await flush();
  view.render(done.room.scene(null, {}));
  assert.equal(host.querySelectorAll('a').length, 0, '앱 창이 열지 않는 바깥 링크는 없다');
  const links = [...host.querySelectorAll('[data-fx-act="mkt-src"]')].map(a => a.textContent);
  assert.ok(links.length && links.every(t => t === '출처 페이지 열기›'), links.join('|'));
  // 세계은행이 아닌 주소에는 눌러도 열리지 않을 단추를 세우지 않는다
  const other = harness();
  other.room.open('dplan'); await flush();
  view.render(other.room.scene(null, {}));
  assert.equal(host.querySelectorAll('[data-fx-act="mkt-src"]').length, 0);
  const css = fs.readFileSync(new URL('../renderer/office-market-demand.css', import.meta.url), 'utf8');
  assert.match(css, /\.mkt-pick \.oss-track button\[aria-pressed="true"\]\{color:var\(--paper\);background:rgba\(243,241,236,\.18\);border-color:rgba\(243,241,236,\.55\)/);
});

test('3차 P1-7: 사업계획서 빈 칸 지문이 바뀌면 조사 판이 같아도 캐시된 대조 결과를 비우고, 대조에는 본 지문을 함께 보낸다', async () => {
  const PRINT_A = 'a'.repeat(16), PRINT_B = 'b'.repeat(16);
  const plan = (print, gaps) => ({ ready: true, industries: ['꽃 배달'], targets: ['직장인'], gaps, planFingerprint: print });
  const GAPS = [{ field: 'body.2', n: 4, text: '성장률 [출처]' }];
  const h = harness({ 'gap-check': { ok: true, revision: 3, attachment: { cite: { quote: 'KR 성장률 12.5%', src: '추정' } } } }, SNAP({ plan: plan(PRINT_A, GAPS) }));
  h.room.open('dplan'); await flush();
  await h.room.handle({ act: 'mkt-gap', arg: 'KR/kr-growth' });
  const [, args] = h.calls.find(c => c[0] === 'gap-check');
  assert.equal(args.planFingerprint, PRINT_A, '화면이 본 계획서 지문을 함께 보낸다');
  assert.equal(h.room.scene(null, {}).groups[0].rows[1].gap.ok, true);
  // 같은 조사 판(revision 3)에서 계획서 빈 칸만 바뀌었다
  h.set(SNAP({ plan: plan(PRINT_B, [{ field: 'lead', n: 1, text: '새 문장 [출처]' }]) }));
  await h.room.reload();
  assert.equal(h.room.scene(null, {}).revision, 3);
  assert.equal(h.room.scene(null, {}).groups[0].rows[1].gap, null, '바뀐 계획서에는 옛 대조 결과가 남지 않는다');
  // 본체가 PLAN_CHANGED로 거절하면 그렇게 말하고 붙이지 않는다
  const refused = harness({ 'gap-check': { ok: false, code: 'PLAN_CHANGED' } }, SNAP({ plan: plan(PRINT_A, GAPS) }));
  refused.room.open('dplan'); await flush();
  await refused.room.handle({ act: 'mkt-gap', arg: 'KR/kr-growth' });
  assert.equal(refused.room.scene(null, {}).groups[0].rows[1].gap, null);
  assert.equal(refused.room.scene(null, {}).live, MARKET_CODE_SAY.PLAN_CHANGED);
});

test('3차 P1-8: 마지막 나라를 빼 0개가 되어도 저장하고, 닫았다 열어도 0개로 남는다', async () => {
  let saved = ['한국'];
  const calls = [];
  const api = {
    featureSnapshot: () => Promise.resolve(SNAP({ readerReady: false, latest: null, countries: [...saved] })),
    featureAction: (_f, _d, action, args) => { calls.push([action, args]); if (action === 'set-countries') saved = [...args.countries]; return Promise.resolve({ ok: true }); },
  };
  const room = createMarketDemandRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dplan'); await flush();
  await room.handle({ act: 'mkt-country', arg: 'KR' });
  assert.deepEqual(calls, [['set-countries', { countries: [] }]]);
  room.close();
  room.open('dplan'); await flush();
  const scene = room.scene(null, {});
  assert.equal(scene.picked, 0);
  assert.deepEqual(scene.countries.filter(c => c.on), []);
});

/* ── 12-16 출처 페이지 열기(카본 A4): 번호만 보낸다. 그사이 다시 조사해 회차가 바뀌었으면 까닭을 말하고, 새 조사를 다시 읽어 새 결과에서 다시 누를 수 있다 ── */
test('출처 페이지 열기: 회차와 나라, 지표 번호만 보내고, NOT_FOUND 뒤에는 새 조사를 다시 읽어 다음 누름이 새 회차로 간다', async () => {
  const WB = 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=';
  const at = revision => SNAP({ latest: { ...LATEST, snapshot: { ...LATEST.snapshot, revision, rows: ROWS.map(r => ({ ...r, evidence: { ...r.evidence, sourceUrl: WB + r.country } })) } } });
  let n = 0;
  const h = harness({ open: () => (++n === 1 ? { ok: false, code: 'NOT_FOUND' } : { ok: true }) }, at(3));
  h.room.open('dplan'); await flush();
  h.set(at(4)); // 그사이 뒤에서 다시 조사해 회차가 4가 됐다
  await h.room.handle({ act: 'mkt-src', arg: 'KR/kr-size' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'open'), [['open', { revision: 3, country: 'KR', seriesId: 'kr-size' }]], '주소는 보내지 않는다');
  assert.equal(h.room.scene(null, {}).live, MARKET_SOURCE_GONE);
  await h.room.handle({ act: 'mkt-src', arg: 'KR/kr-size' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'open').at(-1), ['open', { revision: 4, country: 'KR', seriesId: 'kr-size' }], 'act가 실패 뒤에도 최신 조사를 다시 읽어 새 회차로 간다');
  assert.equal(h.room.scene(null, {}).live, '출처 페이지를 브라우저에서 열었습니다.');
  // 꼴이 아닌 값은 보내지 않고, 세계은행 페이지가 아닌 줄(기본 줄의 stat.example)에도 보내지 않는다
  await h.room.handle({ act: 'mkt-src', arg: 'KR/kr-size#x' });
  await h.room.handle({ act: 'mkt-src', arg: '../x' });
  assert.equal(h.calls.filter(c => c[0] === 'open').length, 2);
  const other = harness();
  other.room.open('dplan'); await flush();
  await other.room.handle({ act: 'mkt-src', arg: 'KR/kr-size' });
  assert.equal(other.calls.filter(c => c[0] === 'open').length, 0);
});

test('출처 페이지 열기(Opus 대체 검수 F1, Fable 다시 검수 FA1 · FA2): 여는 동안 화면을 잠그지 않아 누른 단추에 초점이 남고, 결과는 그 지표 줄 안에 다른 화면과 같은 글로 보인다. 여는 중에 누른 다른 출처는 보내지 않고 그 줄에 기다려 달라고 알린다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createMarketDemandView } = await import('../renderer/office-market-demand-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const WB = 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=';
  const snap = SNAP({ latest: { ...LATEST, snapshot: { ...LATEST.snapshot, revision: 3, rows: ROWS.map(r => ({ ...r, evidence: { ...r.evidence, sourceUrl: WB + r.country } })) } } });
  const calls = [], waits = [];
  let view = null, room = null, mid = null;
  const scene = () => room.scene(null, {});
  const api = { featureSnapshot: () => Promise.resolve(snap), featureAction: (f, d, action, args) => {
    calls.push([action, args]);
    if (action !== 'open') return Promise.resolve({ ok: true });
    const b = document.activeElement;
    mid = { busy: scene().busy, canRun: scene().canRun, focus: b?.getAttribute?.('data-fx-arg') || null, off: !!b?.disabled };
    return new Promise(r => waits.push(r));
  } };
  room = createMarketDemandRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
  view = createMarketDemandView(host, p => room.handle(p), document);
  room.open('dplan'); await flush();
  const sel = '[data-fx-act="mkt-src"][data-fx-arg="KR/kr-size"]', b = host.querySelector(sel);
  const before = scene().canRun;
  b.focus(); b.click(); await flush();
  assert.deepEqual(mid, { busy: null, canRun: before, focus: 'KR/kr-size', off: false }, '여는 동안 장면이 그대로다');
  b.click(); await flush();
  assert.equal(calls.filter(c => c[0] === 'open').length, 1, '거듭 누르면 앞의 답을 기다린다');
  // 여는 중에 다른 지표의 출처를 누르면 보내지 않고 그 지표 줄 안에 기다려 달라는 글을 둔다(Fable 다시 검수 FA1)
  const { LINK_WAIT_SAY } = await import('../renderer/source-link-model.mjs');
  const other = [...host.querySelectorAll('[data-fx-act="mkt-src"]')].find(x => { const a = x.getAttribute('data-fx-arg'); return !a.startsWith('KR/kr-size') && !a.includes('#'); });
  assert.ok(other, '다른 지표의 출처 단추가 있다');
  const sel2 = `[data-fx-act="mkt-src"][data-fx-arg="${other.getAttribute('data-fx-arg')}"]`;
  other.focus(); other.click(); await flush();
  assert.equal(calls.filter(c => c[0] === 'open').length, 1, '다른 출처는 앞의 답 전에는 보내지 않는다');
  const hold = host.querySelector('[data-fx-live="near"]');
  assert.equal(hold?.textContent, LINK_WAIT_SAY);
  assert.equal(hold.parentElement, host.querySelector(sel2).closest('.mkt-row'), '누른 지표 줄 안이다');
  assert.equal(document.activeElement, host.querySelector(sel2));
  host.querySelector(sel).focus();
  waits.shift()({ ok: false, code: 'OPEN_FAILED' }); await flush(); await flush();
  const near = host.querySelector('[data-fx-live="near"]');
  assert.ok(near && !near.hidden);
  assert.equal(near.textContent, MARKET_CODE_SAY.OPEN_FAILED);
  assert.equal(near.parentElement, host.querySelector(sel).closest('.mkt-row'), '누른 지표 줄 안이다');
  // 글 모양은 다른 화면의 결과 글과 같고, 자리는 줄 전체 폭이다(Fable 다시 검수 FA2)
  assert.ok(near.classList.contains('oss-tell') && !near.classList.contains('mkt-gapline'), '흐린 보조 안내 글 모양이 아니다');
  assert.equal(near.style.getPropertyValue('grid-column'), '1 / -1', '줄 전체 폭 자리');
  assert.equal([...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden).length, 1);
  assert.equal(document.activeElement, host.querySelector(sel), '답이 온 뒤에도 누른 단추에 초점이 남는다');
});

test('일을 시키는 단추(공용 틀 초점 지킴, 12-17): 「지금 조사」는 조사하는 동안 화면에서 빠지고 그동안 초점은 제목에 맡기되 보던 자리를 굴리지 않으며, 조사가 끝나 다시 서면 그 단추로 돌아온다', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createMarketDemandView } = await import('../renderer/office-market-demand-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  // 초점 자리는 짧은 이름으로 견주고, 화면 코드가 굴리지 말라(preventScroll) 하지 않고 준 초점을 적는다
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct || n?.dataset?.fxF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let view = null, room = null;
  const scene = () => room.scene(null, {});
  const api = { featureSnapshot: () => Promise.resolve(SNAP()), featureAction: (f, d, action) => (action === 'run' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createMarketDemandRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
  view = createMarketDemandView(host, p => room.handle(p), document);
  room.open('dplan'); await flush();
  const RUN = '[data-fx-act="mkt-run"]', at = () => name(document.activeElement);
  const run = host.querySelector(RUN);
  assert.equal(run?.disabled, false, '조사할 수 있다');
  run.focus(); rolled.length = 0; run.click(); await flush();
  assert.equal(waits.length, 1, '조사를 맡겼다');
  assert.equal(scene().stage, 'run');
  assert.equal(host.querySelector(RUN), null, '조사하는 동안 단추가 화면에서 빠진다');
  assert.equal(at(), '제목', '그동안 초점은 화면 밖으로 빠지지 않고 제목에 맡긴다');
  waits.shift()({ ok: true, rows: 4 }); await flush(); await flush();
  assert.equal(scene().stage, 'result');
  assert.equal(at(), 'mkt-run', '조사가 끝나 다시 선 단추로 돌아온다');
  assert.deepEqual(rolled, [], '맡기고 돌려놓는 동안 한 번도 보던 자리를 굴리지 않는다');
  // 끝났다는 글은 맨 위가 아니라 누른 단추 바로 아래 한 자리에만 보인다. 맨 위에 서면 그 한 줄만큼 단추가 밀린다
  const shown = [...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].dataset.fxLive, 'near');
  assert.equal(shown[0].textContent, '조사를 마쳤습니다. 자료 4줄을 모았습니다.');
  assert.equal(shown[0].previousElementSibling?.querySelector(RUN) != null, true, '「지금 조사」 줄 바로 다음이다');
});

test('일을 시키는 단추(12-17): 손상 화면의 「손상 기록 두고 다시 조사」가 실패하면 그 까닭은 누른 단추 바로 아래에만 서고, 초점도 그 단추로 돌아온다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createMarketDemandView } = await import('../renderer/office-market-demand-view.mjs');
  const { marketCodeSay } = await import('../renderer/office-market-demand-model.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct || n?.localName);
  const waits = [];
  let view = null, room = null;
  const api = { featureSnapshot: () => Promise.resolve(SNAP({ broken: true, latest: null, countries: ['한국'] })),
    featureAction: (f, d, action) => (action === 'run' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createMarketDemandRoom({ api, changed: () => view?.render(room.scene(null, {})), setTimer: () => 0, clearTimer: () => {} });
  view = createMarketDemandView(host, p => room.handle(p), document);
  room.open('dplan'); await flush();
  assert.equal(room.scene(null, {}).stage, 'broken');
  const REC = '[data-fx-act="mkt-run-recover"]', b = host.querySelector(REC);
  assert.equal(b?.disabled, false, '다시 조사할 수 있다');
  b.focus(); b.click(); await flush();
  assert.equal(waits.length, 1, '조사를 맡겼다');
  assert.equal(name(document.activeElement), '제목', '조사하는 동안 초점은 제목에 맡긴다');
  waits.shift()({ ok: false, code: 'QA_FAIL' }); await flush(); await flush();
  assert.equal(room.scene(null, {}).stage, 'broken', '실패해 손상 화면이 그대로다');
  assert.equal(name(document.activeElement), 'mkt-run-recover', '누른 단추로 돌아온다');
  const shown = [...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].dataset.fxLive, 'near');
  assert.equal(shown[0].textContent, marketCodeSay('QA_FAIL'));
  assert.equal(shown[0].previousElementSibling?.querySelector(REC) != null, true, '다시 조사 단추 줄 바로 다음이다');
});

test('일을 시키는 단추(Fable F4): 「손상 기록 두고 다시 조사」가 성공해 손상 화면이 걷히면, 끝났다는 글은 맨 위가 아니라 같은 조사 단추인 「지금 조사」 바로 아래에 선다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createMarketDemandView } = await import('../renderer/office-market-demand-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const waits = [];
  let snap = SNAP({ broken: true, latest: null, countries: ['한국'] }), view = null, room = null;
  const api = { featureSnapshot: () => Promise.resolve(snap),
    featureAction: (f, d, action) => (action === 'run' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createMarketDemandRoom({ api, changed: () => view?.render(room.scene(null, {})), setTimer: () => 0, clearTimer: () => {} });
  view = createMarketDemandView(host, p => room.handle(p), document);
  room.open('dplan'); await flush();
  assert.equal(room.scene(null, {}).stage, 'broken');
  const REC = '[data-fx-act="mkt-run-recover"]', RUN = '[data-fx-act="mkt-run"]';
  host.querySelector(REC).focus(); host.querySelector(REC).click(); await flush();
  assert.equal(waits.length, 1, '조사를 맡겼다');
  snap = SNAP();
  waits.shift()({ ok: true, rows: 4 }); await flush(); await flush();
  assert.equal(room.scene(null, {}).stage, 'result', '손상 화면이 걷혔다');
  assert.equal(host.querySelector(REC), null, '누른 다시 조사 단추는 이제 없다');
  const shown = [...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].dataset.fxLive, 'near', '맨 위 글자리가 아니다');
  assert.equal(shown[0].textContent, '조사를 마쳤습니다. 자료 4줄을 모았습니다.');
  assert.equal(shown[0].previousElementSibling?.querySelector(RUN) != null, true, '「지금 조사」 줄 바로 다음이다');
  assert.ok(host.contains(document.activeElement), '초점은 화면 밖으로 빠지지 않는다');
});
