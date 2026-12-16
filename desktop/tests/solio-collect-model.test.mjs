// 솔리오 「모은 자료」 구역(renderer/solio-collect-model.mjs, renderer/solio-design-view.mjs의 정본 방 아래).
// docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 3-2, 3-7, 3-8절. 본체 수집기 판과 엔진 판은 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECT_ROWS, COLLECT_TEXT, SENT_DEFAULT, aheadWords, collectItems, collectScene, collectSeenArgs, collectWord, sentLabels, collectHidden,
  collectSourceArgs, collectSourceSay, collectOpenArgs,
} from '../renderer/solio-collect-model.mjs';
import { CMP_CODE_SAY } from '../renderer/office-competitors-model.mjs';
import { MARKET_CODE_SAY } from '../renderer/office-market-demand-model.mjs';
import { OSS_CODE_SAY } from '../renderer/office-oss-model.mjs';
import { emptyCanon } from '../renderer/solio-design-model.mjs';

const D = 864e5;
// 시험 시각은 파일을 읽을 때 잡은 하루에서 달력 날짜를 옮겨 그 날의 시각으로 맞춘다. 일광 절약 시각을 쓰는 곳이나 자정을 넘겨 돌아도 같은 날 같은 시각이다(카본 화면 검수 G1)
const BASE = new Date();
const at = (h, m = 0, day = 0) => { const d = new Date(BASE); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d.getTime(); };
const NOW = at(10);
const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !['url', 'key', 'feature', 'act', 'code'].includes(k)).flatMap(([, x]) => strings(x)) : []);
const BANNED = /[·—]|Claude Code/;

/* 합성 엔진 판 */
/* 공모전 판의 회차와 공고 번호는 본체가 짓는 꼴과 같다(원문 열기는 이 꼴의 번호만 다리를 건넌다) */
const RC = '20261215T010000Z-00000000-0000-4000-8000-0000000000c1', PID = i => 'aaaaaaaaaaaaaaa' + i;
/* 경쟁사 읽기 번호와 오픈소스 결과 번호도 본체가 짓는 꼴이다(원문 열기는 이 꼴의 번호만 다리를 건넌다) */
const RM = '20261215T010000Z-00000000-0000-4000-8000-0000000000d1', RO = '20261215T020000Z-00000000-0000-4000-8000-0000000000e1', RO2 = '20261215T030000Z-00000000-0000-4000-8000-0000000000e2';
const contests = (n = 4) => ({ ok: true, unseen: true, read: { id: RC, picks: [
  ...Array.from({ length: n }, (_, i) => ({ id: PID(i), title: `예비창업 지원 ${i + 1}`, url: `https://www.k-startup.go.kr/p${i}`, fit: 90 - i, deadline: ymd(NOW + (i + 2) * D), organizer: '중소벤처기업부' })),
  { id: 'old', title: '지난 공고', url: 'https://www.k-startup.go.kr/old', fit: 99, deadline: ymd(NOW - 3 * D), organizer: '창업진흥원' },
  { id: 'http', title: '주소가 http인 공고', url: 'http://plain.example/x', fit: 70, deadline: ymd(NOW + 30 * D), organizer: '' },
] } });
const competitors = () => ({ ok: true, departmentId: 'solio', reads: [RM], state: { unseen: [RM] },
  list: { rivals: [{ id: 'r1', name: '라이벌 공방', pages: [{ id: 'p1', label: '가격표', url: 'https://rival.example/price' }] }] },
  read: { readAt: new Date(NOW - 3600e3).toISOString(), changes: [{ owner: 'r1', page: 'p1', field: 'price', was: 30000, now: 25000 }], pages: [{ owner: 'r1', page: 'p1', finalUrl: 'https://rival.example/price', status: 'ok' }] } });
const market = () => ({ ok: true, latest: { snapshot: { revision: 3, plan: { countries: ['KR'] }, rows: [
  { country: 'KR', seriesId: 's1', evidence: { status: 'accepted', kind: 'marketSize', value: 123, unit: 'USD', year: 2024, sourceUrl: 'https://data.worldbank.org/kr' } },
  { country: 'KR', seriesId: 's2', evidence: { status: 'unverified', kind: 'demand', year: 2024 } },
] }, diff: { status: 'first' } } });
const oss = () => ({ ok: true, unseen: true, list: { hidden: ['gh:x/hidden'] }, read: { id: RO, fit: [
  { id: 'gh:owner/booking', name: 'booking', url: 'https://github.com/owner/booking', where: '예약 관리에 바로 씁니다' },
  { id: 'gh:x/hidden', name: 'hidden', url: 'https://github.com/x/hidden', where: '접은 것' },
] } });
const feeds = () => ({ contests: contests(), competitors: competitors(), 'market-demand': market(), oss: oss() });
const engines = over => COLLECT_ROWS.map(r => ({ feature: r.feature, state: 'idle', reason: null, lastDoneAt: NOW - 3600e3, nextAt: NOW + 3 * D, note: '', ...(over?.[r.feature] || {}) }));
const snap = (over = {}) => ({ ok: true, on: true, consent: { needed: false, fields: [] }, provider: { last: 'claude', reason: null }, engines: engines(over.engines), ...over, ...(over.engines ? { engines: engines(over.engines) } : {}) });

test('구역은 수집 IPC가 없는 판에서는 서지 않고, 불러오는 중과 못 불러옴을 말한다', () => {
  assert.equal(collectScene({ snap: { ok: false, code: 'NOT_AVAILABLE' } }).visible, false);
  assert.equal(collectHidden({ ok: false, code: 'NOT_ALLOWED' }), true);
  const loading = collectScene({ snap: null });
  assert.deepEqual([loading.visible, loading.state, loading.line], [true, 'loading', COLLECT_TEXT.loading]);
  const failed = collectScene({ snap: { ok: false, code: 'FAILED' } });
  assert.deepEqual([failed.state, failed.line, failed.retry], ['error', COLLECT_TEXT.failed, COLLECT_TEXT.retry]);
});

test('꺼져 있고 모은 것이 없으면 줄 없이 켜기만 서고, 켜기를 누르면 보내는 내용을 모두 보인다(설계 3-2)', () => {
  const off = snap({ on: false, engines: Object.fromEntries(COLLECT_ROWS.map(r => [r.feature, { state: 'off', reason: 'OFF' }])) });
  const sc = collectScene({ snap: off, feeds: {}, now: NOW });
  assert.deepEqual([sc.on, sc.rows.length, sc.toggle, sc.consent], [false, 0, { label: '켜기', act: 'collect-on' }, null]);
  assert.equal(sc.line, COLLECT_TEXT.offLine);
  const open = collectScene({ snap: off, feeds: {}, ui: { consentOpen: true }, now: NOW });
  assert.equal(open.toggle, null, '안내가 펼쳐진 동안 켜기 단추는 확인 단추 하나로 모인다');
  assert.deepEqual(open.consent.list, [...SENT_DEFAULT]);
  assert.equal(open.consent.head, COLLECT_TEXT.consentHead);
  assert.equal(open.consent.market, '시장 수요는 나라 이름만 세계은행 공개 통계에 묻습니다.');
  assert.deepEqual([open.consent.confirm, open.consent.cancel], ['이대로 켜기', '닫기']);
  // 꺼져 있어도 전에 모은 것이 있으면 그 줄은 남는다(상태 한 마디는 되풀이하지 않는다)
  const kept = collectScene({ snap: off, feeds: { oss: oss() }, now: NOW });
  assert.deepEqual(kept.rows.map(r => [r.feature, r.word, r.items.length]), [['oss', '', 1]]);
});

test('처음 켜는 사람은 본체가 consent.needed를 참으로 주어도 「다시」라 하지 않고, 안내는 누를 때만 펼친다(본체 실제 꼴)', () => {
  // solio-collect.cjs snapshot: 한 번도 켜지 않은 계정은 on false, consent.needed true, 네 엔진 모두 off와 OFF다
  const fresh = snap({ on: false, consent: { needed: true, fields: ['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소'] },
    engines: Object.fromEntries(COLLECT_ROWS.map(r => [r.feature, { state: 'off', reason: 'OFF' }])) });
  const sc = collectScene({ snap: fresh, now: NOW });
  assert.equal(sc.needed, false);
  assert.equal(sc.line, COLLECT_TEXT.offLine);
  assert.equal(sc.consent, null, '누르기 전에는 안내를 펼치지 않는다');
  const open = collectScene({ snap: fresh, ui: { consentOpen: true }, now: NOW });
  assert.deepEqual([open.consent.list, open.consent.cancel], [['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소'], '닫기']);
});

test('보내는 칸 목록이 동의 때와 달라졌으면 다시 켜야 한다고 말하고, 닫기 없이 안내를 펼친다', () => {
  const sc = collectScene({ snap: snap({ on: false, consent: { needed: true, fields: ['identity.oneLiner', 'identity.industry', 'audience.targetCustomers', 'essence.products', 'essence.differentiators', 'competitors', 'newField'] },
    engines: Object.fromEntries(COLLECT_ROWS.map(r => [r.feature, { state: 'off', reason: 'CONSENT_CHANGED' }])) }), now: NOW });
  assert.equal(sc.needed, true);
  assert.equal(sc.line, '보내는 내용이 바뀌어 다시 켜야 합니다.');
  assert.deepEqual(sc.consent.list, ['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '경쟁사 이름과 주소', 'newField'], '모르는 칸도 숨기지 않는다');
  assert.equal(sc.consent.cancel, null);
});

test('켜져 있으면 네 줄이 설계 차례로 서고, 줄마다 상태 한 마디가 3-7 표대로다', () => {
  const sc = collectScene({ snap: snap({ engines: {
    contests: { state: 'idle', lastDoneAt: at(9, 10) },
    competitors: { state: 'blocked', reason: 'NO_COMPETITOR_URL' },
    'market-demand': { state: 'blocked', reason: 'NO_COUNTRY' },
    oss: { state: 'waiting', reason: 'LOW_QUOTA', nextAt: at(15) },
  } }), feeds: {}, now: NOW });
  assert.deepEqual(sc.rows.map(r => r.name), ['지원사업과 공모전', '경쟁사 소식', '시장 수요', '쓸 만한 오픈소스']);
  assert.deepEqual(sc.rows.map(r => r.word), [
    '3일마다 모읍니다. 마지막 오늘 오전 9:10', '내 가게 정보에 경쟁사 주소가 없어 쉽니다.', '살펴볼 나라를 고르면 모읍니다.', '구독 남은 양이 적어 오후 3시에 다시 봅니다.']);
  assert.deepEqual(sc.toggle, { label: '끄기', act: 'collect-off' });
  assert.equal(sc.line, COLLECT_TEXT.onLine);
  const country = sc.rows[2].country;
  assert.equal(country.label, '살펴볼 나라');
  assert.ok(country.options.some(o => o.code === 'KR' && o.name === '한국'));
  assert.equal(sc.rows[0].country, null);
});

test('상태 한 마디: 기다림, 실패 뒤 다음 때, 멈춤 까닭, 세 번 멈춤', () => {
  const row = COLLECT_ROWS[0];
  const w = (e, now = NOW) => collectWord({ feature: 'contests', ...e }, row, now);
  assert.equal(w({ state: 'running' }), '모으는 중입니다.');
  assert.equal(w({ state: 'queued' }), '곧 모읍니다.');
  assert.equal(w({ state: 'idle' }), '3일마다 모읍니다.');
  assert.equal(w({ state: 'waiting', reason: 'SETTLING', nextAt: at(10, 10) }), '고친 내 가게 정보로 오전 10:10에 모읍니다.');
  assert.equal(w({ state: 'waiting', reason: 'UNKNOWN' }), '구독 남은 양을 확인하면 모읍니다.');
  assert.equal(w({ state: 'waiting', reason: 'LOGIN' }), 'AI 구독 도구에 로그인하면 모읍니다.');
  assert.equal(w({ state: 'waiting', reason: 'BUSY' }), '차례가 오면 모읍니다.');
  assert.equal(w({ state: 'waiting', reason: 'BUSY', nextAt: at(10, 10) }), '오전 10:10에 다시 봅니다.', '다시 볼 때를 알면 그때를 말한다(GPT 화면 검수 GC4)');
  assert.equal(w({ state: 'waiting', reason: 'SETTLING', nextAt: at(0, 0, 1) }), '고친 내 가게 정보로 내일 모읍니다.', '자정은 시각 없이 그날로 말한다(GPT 화면 검수 GC2)');
  const d2 = new Date(at(0, 0, 2));
  assert.equal(w({ state: 'waiting', reason: 'SETTLING', nextAt: d2.getTime() }), `고친 내 가게 정보로 ${d2.getMonth() + 1}월 ${d2.getDate()}일에 모읍니다.`);
  assert.equal(w({ state: 'failed', reason: 'PROVIDER', nextAt: at(11) }), '모으지 못해 오전 11시에 다시 해 봅니다.');
  assert.equal(w({ state: 'failed', reason: 'LIMIT', nextAt: at(9, 0, 1) }), '구독 사용량이 다 차서 내일 오전 9시에 다시 해 봅니다.');
  assert.equal(w({ state: 'failed', reason: 'LOGIN', nextAt: at(16, 30) }), 'AI 구독 도구에 로그인되어 있지 않아 오후 4:30에 다시 해 봅니다.');
  // 도구가 없는 PC는 로그인이 아니라 도구를 찾지 못했다고 말한다(카본 화면 검수 C2)
  assert.equal(w({ state: 'failed', reason: 'NO_CLI', nextAt: at(16, 30) }), '이 PC에서 AI 구독 도구를 찾지 못해 오후 4:30에 다시 해 봅니다.');
  assert.equal(w({ state: 'failed', reason: 'STORAGE_FULL' }), '저장 공간이 가득 차 멈췄습니다.');
  assert.equal(w({ state: 'failed', reason: 'CANCELLED' }), '세 번 실패해 멈췄습니다. 오늘 점검을 누르면 한 번 더 해 봅니다.');
  assert.equal(w({ state: 'off', reason: 'CONSENT_CHANGED' }), '보내는 내용이 바뀌어 다시 켜야 합니다.');
  // 다음 때가 이미 지났으면 「곧」이다
  assert.equal(w({ state: 'waiting', reason: 'LOW_QUOTA', nextAt: NOW - 1 }), '구독 남은 양이 적어 곧 다시 봅니다.');
});

test('앞으로 올 때: 오늘은 시각만, 내일, 그 뒤는 날짜, 정각은 「시」', () => {
  assert.equal(aheadWords(at(15), NOW), '오후 3시에');
  assert.equal(aheadWords(at(15, 5), NOW), '오후 3:05에');
  assert.equal(aheadWords(at(0, 30, 1), NOW), '내일 오전 12:30에');
  const later = at(9, 0, 3), d = new Date(later);
  assert.equal(aheadWords(later, NOW), `${d.getMonth() + 1}월 ${d.getDate()}일 오전 9시에`);
  assert.equal(aheadWords(null, NOW), '곧');
});

test('의미 있는 것 세 개: 공모전은 지난 마감을 빼고 맞는 차례, 펼치면 모두, http 주소는 열지 않는다', () => {
  const sc = collectScene({ snap: snap(), feeds: feeds(), now: NOW });
  const c = sc.rows.find(r => r.feature === 'contests');
  assert.deepEqual(c.items.map(i => i.title), ['예비창업 지원 1', '예비창업 지원 2', '예비창업 지원 3']);
  assert.match(c.items[0].line, /^중소벤처기업부, \d+월 \d+일 마감, 2일 남음$/);
  assert.equal(c.items[0].url, 'https://www.k-startup.go.kr/p0');
  assert.equal(c.items[0].source, PID(0), '원문은 공고 번호로 연다');
  assert.deepEqual(c.more, { label: '더 보기', open: false });
  const opened = collectScene({ snap: snap(), feeds: feeds(), ui: { open: { contests: true } }, now: NOW }).rows.find(r => r.feature === 'contests');
  assert.deepEqual(opened.items.map(i => i.title), ['예비창업 지원 1', '예비창업 지원 2', '예비창업 지원 3', '예비창업 지원 4', '주소가 http인 공고']);
  assert.ok(!opened.items.some(i => i.title === '지난 공고'), '마감이 지난 공고는 빠진다');
  assert.equal(opened.items.at(-1).url, '', 'https가 아닌 원문은 열기 단추를 세우지 않는다');
  assert.equal(opened.items.at(-1).source, '');
  assert.deepEqual(opened.more, { label: '접기', open: true });
});

test('경쟁사, 시장 수요, 오픈소스의 항목과 아직 모은 것이 없는 줄', () => {
  const sc = collectScene({ snap: snap(), feeds: feeds(), now: NOW });
  const row = f => sc.rows.find(r => r.feature === f);
  assert.equal(row('competitors').items.length, 1);
  assert.match(row('competitors').items[0].title, /^라이벌 공방 가격표$/);
  assert.ok(row('competitors').items[0].line.length > 0);
  assert.equal(row('competitors').items[0].url, 'https://rival.example/price');
  assert.deepEqual(row('market-demand').items.map(i => [i.title, i.url]), [['한국', 'https://data.worldbank.org/kr']], '숫자를 확인한 나라만 선다');
  assert.match(row('market-demand').items[0].line, /시장 규모 .+\(2024년\)/);
  assert.deepEqual(row('oss').items.map(i => [i.title, i.line]), [['booking', '예약 관리에 바로 씁니다']], '접은 후보는 빠진다');
  const empty = collectScene({ snap: snap(), feeds: {}, now: NOW });
  assert.ok(empty.rows.every(r => r.empty === COLLECT_TEXT.empty));
  // 판을 읽지 못한 것은 정말 빈 결과와 다르게 말한다(GPT 화면 검수 GC6)
  const unread = collectScene({ snap: snap(), feeds: { contests: { ok: false, code: 'FAILED' } }, now: NOW });
  assert.equal(unread.rows.find(r => r.feature === 'contests').empty, COLLECT_TEXT.feedFailed);
  assert.equal(unread.rows.find(r => r.feature === 'oss').empty, COLLECT_TEXT.empty);
  const blocked = collectScene({ snap: snap({ engines: { competitors: { state: 'blocked', reason: 'NO_COMPETITOR_URL' } } }), feeds: {}, now: NOW });
  assert.equal(blocked.rows.find(r => r.feature === 'competitors').empty, '', '쉬는 까닭이 있으면 빈 줄 글을 더하지 않는다');
});

test('펼칠 때 보낼 본 표시: 공모전과 오픈소스는 읽은 번호, 경쟁사는 빈 인자, 시장 수요와 이미 본 판은 없음', () => {
  assert.deepEqual(collectSeenArgs('contests', contests()), { readId: RC });
  assert.deepEqual(collectSeenArgs('oss', oss()), { id: RO });
  assert.deepEqual(collectSeenArgs('competitors', competitors()), {});
  assert.equal(collectSeenArgs('market-demand', market()), null);
  assert.equal(collectSeenArgs('contests', { ...contests(), unseen: false }), null);
  assert.equal(collectSeenArgs('competitors', { ...competitors(), state: { unseen: [] } }), null);
  assert.equal(collectSeenArgs('oss', { ok: false }), null);
});

test('보내는 칸 이름: 앞머리를 떼고, 겹치면 한 번, 목록이 없으면 설계 3-2의 목록', () => {
  assert.deepEqual(sentLabels(['identity.oneLiner', 'oneLiner', 'tools', 'work']), ['한 줄 소개', '쓰는 도구', '하는 일']);
  assert.deepEqual(sentLabels(null), [...SENT_DEFAULT]);
});

test('보이는 글에 가운뎃점, 줄표, 옛 도구 이름이 없다', () => {
  const scenes = [
    collectScene({ snap: snap(), feeds: feeds(), now: NOW }),
    collectScene({ snap: snap({ on: false }), feeds: feeds(), ui: { consentOpen: true }, now: NOW }),
    ...['SETTLING', 'LOW_QUOTA', 'UNKNOWN', 'LOGIN', 'NO_CLI', 'PROXY', 'BUSY'].map(reason => collectScene({ snap: snap({ engines: { contests: { state: 'waiting', reason, nextAt: at(15) } } }), now: NOW })),
    ...['WRITE', 'STORAGE', 'STORAGE_FULL', 'BROKEN', 'FEATURE_EXTRA_USAGE', 'LIMIT', 'CANCELLED'].map(reason => collectScene({ snap: snap({ engines: { oss: { state: 'failed', reason } } }), now: NOW })),
  ];
  for (const s of [...scenes.flatMap(strings), ...Object.values(COLLECT_TEXT)]) assert.ok(!BANNED.test(s), s);
});

/* ── 정본 방 아래 구역(시험용 작은 DOM) ── */
const tick = () => new Promise(resolve => setImmediate(resolve));
async function settle(n = 12) { for (let i = 0; i < n; i++) await tick(); }
function canonSnap() {
  const canon = { ...emptyCanon(), version: 3, identity: { brandName: '달빛 공방', oneLiner: '생활 도자기 구독', industry: '도자기', stage: 'early' } };
  // 실제 본체의 정본 판(solio-canon.cjs snapshot)처럼 계정 열쇠가 없다. 계정은 화면을 세울 때 넘겨받는다(Fable 화면 검수 F5)
  return { ok: true, canon, readiness: { score: 46, axes: [], missingFields: [] }, history: [], bizplanAvailable: true, weakCriteria: [], running: false, lastError: null };
}
async function mounted(t, { collect = snap(), feed = feeds(), office = true, accountKey = 'acct-1', answer = () => ({ ok: true }) } = {}) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const calls = [];
  let cs = collect;
  const canonApi = { snapshot: async () => canonSnap(), onChanged: () => () => {} };
  const designApi = { snapshot: async () => ({ ok: true, studio: {}, brand: {}, refs: {}, mcp: {} }), onChanged: () => () => {} };
  let changed = null;
  const collectApi = office ? {
    collectSnapshot: async () => { calls.push(['collectSnapshot']); return JSON.parse(JSON.stringify(cs)); },
    collectAct: async (action, args) => { calls.push(['collectAct', action, args]); if (action === 'on') cs = { ...cs, on: true }; if (action === 'off') cs = { ...cs, on: false }; return { ok: true }; },
    featureSnapshot: async (feature, dept) => { calls.push(['featureSnapshot', feature, dept]); return JSON.parse(JSON.stringify(feed[feature] || { ok: true })); },
    featureAction: async (feature, dept, action, args) => { calls.push(['featureAction', feature, dept, action, args]); return answer(feature, dept, action, args); },
    onChanged: cb => { changed = cb; return () => { changed = null; }; },
  } : null;
  const view = mountSolioDesign(host, { canonApi, designApi, collectApi, doc: document, accountKey });
  t.after(() => view.dispose());
  const q = s => host.querySelector(s), qa = s => [...host.querySelectorAll(s)];
  const click = el => { assert.ok(el, 'button exists'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
  return { host, view, window, document, q, qa, click, calls, set: next => { cs = next; }, fire: () => changed?.() };
}
const text = el => (el ? el.textContent : '');

test('정본 방 아래 「모은 자료」가 서고, 네 엔진의 solio 자리 판을 읽어 줄마다 세 개까지 보인다', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle();
  const sec = m.q('[data-collect]');
  assert.ok(sec, '구역이 선다');
  assert.equal(text(m.q('[data-collect-title]')), '모은 자료');
  assert.deepEqual(m.calls.filter(c => c[0] === 'featureSnapshot').map(c => c.slice(1)), [['contests', 'solio'], ['competitors', 'solio'], ['market-demand', 'solio'], ['oss', 'solio']]);
  assert.deepEqual(m.qa('.sdz-col-row').map(r => r.dataset.feature), ['contests', 'competitors', 'market-demand', 'oss']);
  assert.equal(m.qa('.sdz-col-row[data-feature="contests"] .sdz-col-items li').length, 3);
  // 원문은 링크가 아니라 단추다(앱 창은 SYNK 주소만 연다). 공고도 다른 줄도 줄의 번호만 단다
  const open = m.q('.sdz-col-row[data-feature="contests"] .sdz-col-open');
  assert.deepEqual([open.tagName.toLowerCase(), open.dataset.act, open.dataset.arg, open.getAttribute('href'), text(open)], ['button', 'collect-source', PID(0), null, '원문 열기']);
  const others = ['competitors', 'market-demand', 'oss'].map(f => m.q(`.sdz-col-row[data-feature="${f}"] .sdz-col-open`));
  assert.deepEqual(others.map(b => [b.tagName.toLowerCase(), b.dataset.act, b.dataset.arg, b.getAttribute('href'), b.getAttribute('target'), text(b)]),
    [['button', 'collect-source', collectItems('competitors', competitors()).items[0].source, null, null, '원문 열기'],
      ['button', 'collect-source', 'd:KR/s1', null, null, '원문 열기'], ['button', 'collect-source', 'o:gh:owner/booking', null, null, '원문 열기']]);
  assert.equal(m.qa('[data-collect] a').length, 0, '모은 자료에는 바깥 링크가 없다');
  assert.equal(text(m.q('[data-act="collect-off"]')), '끄기');
});

test('수집 다리가 없거나 개발판이 아니면 구역을 세우지 않는다', async t => {
  const none = await mounted(t, { office: false });
  none.view.show('design-canon');
  await settle();
  assert.equal(none.q('[data-collect]'), null);
  const na = await mounted(t, { collect: { ok: false, code: 'NOT_AVAILABLE' } });
  na.view.show('design-canon');
  await settle();
  assert.equal(na.q('[data-collect]'), null);
  assert.ok(na.q('.sdz-sec'), '정본 칸은 그대로 선다');
});

test('켜기는 보내는 내용을 펼치고, 「이대로 켜기」가 화면이 본 계정 열쇠와 함께 켠 뒤 판을 다시 읽는다', async t => {
  const m = await mounted(t, { collect: snap({ on: false, engines: Object.fromEntries(COLLECT_ROWS.map(r => [r.feature, { state: 'off', reason: 'OFF' }])) }), feed: {} });
  m.view.show('design-canon');
  await settle();
  assert.equal(m.qa('.sdz-col-row').length, 0, '꺼져 있고 모은 것이 없으면 줄이 없다');
  m.click(m.q('[data-act="collect-on"]'));
  await settle();
  assert.ok(text(m.q('.sdz-col-consent')).includes('사용량도 그 구독에서 나갑니다.'));
  assert.deepEqual(m.qa('.sdz-col-sent li').map(text), [...SENT_DEFAULT]);
  const before = m.calls.filter(c => c[0] === 'collectSnapshot').length;
  m.click(m.q('[data-act="collect-confirm"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'collectAct'), ['collectAct', 'on', { accountKey: 'acct-1' }]);
  assert.ok(m.calls.filter(c => c[0] === 'collectSnapshot').length > before, '켠 뒤 판을 다시 읽는다');
  assert.equal(m.q('.sdz-col-consent'), null);
  assert.ok(m.qa('.sdz-note').some(n => text(n) === COLLECT_TEXT.turnedOn));
  assert.doesNotMatch(COLLECT_TEXT.turnedOn + COLLECT_TEXT.turnedOnToday, /곧/, '켠 뒤에 바로 시작한다고 약속하지 않는다(GPT 화면 검수 GC5)');
  assert.equal(text(m.q('[data-act="collect-off"]')), '끄기');
});

test('더 보기는 그 자리에서 펼치고 본 표시를 한 번만 보낸다', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle();
  m.click(m.q('[data-act="collect-more"][data-arg="contests"]'));
  await settle();
  assert.equal(m.qa('.sdz-col-row[data-feature="contests"] .sdz-col-items li').length, 5);
  assert.equal(m.q('[data-act="collect-more"][data-arg="contests"]').getAttribute('aria-expanded'), 'true');
  m.click(m.q('[data-act="collect-more"][data-arg="contests"]'));
  await settle();
  m.click(m.q('[data-act="collect-more"][data-arg="contests"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'featureAction'), [['featureAction', 'contests', 'solio', 'seen', { readId: RC }]], '같은 결과는 한 번만');
});

test('시장 수요의 더 보기는 펼치기만 하고 본 표시를 보내지 않는다(GPT 화면 검수 GG3)', async t => {
  const codes = ['KR', 'JP', 'US', 'VN', 'MN'];
  const market5 = { ok: true, latest: { snapshot: { plan: { countries: codes }, rows: codes.map((c, i) => ({ country: c, seriesId: 's' + i,
    evidence: { status: 'accepted', kind: 'marketSize', value: 100 + i, unit: 'USD', year: 2024, sourceUrl: `https://data.worldbank.org/${c.toLowerCase()}` } })) }, diff: { status: 'first' } } };
  const m = await mounted(t, { feed: { ...feeds(), 'market-demand': market5 } });
  m.view.show('design-canon');
  await settle();
  const more = () => m.q('[data-act="collect-more"][data-arg="market-demand"]');
  assert.ok(more(), '네 나라 넘게 모이면 더 보기가 선다');
  assert.equal(m.qa('.sdz-col-row[data-feature="market-demand"] .sdz-col-items li').length, 3);
  m.click(more());
  await settle();
  assert.equal(m.qa('.sdz-col-row[data-feature="market-demand"] .sdz-col-items li').length, 5);
  assert.equal(more().getAttribute('aria-expanded'), 'true');
  assert.ok(!m.calls.some(c => c[0] === 'featureAction' && c[1] === 'market-demand'), '시장 수요는 본 표시를 보내지 않는다');
});

test('나라를 고르면 그 코드로 본체에 넣고, 오늘 화면이 연 표가 오면 구역 제목으로 초점을 옮긴다', async t => {
  const m = await mounted(t, { collect: snap({ engines: { 'market-demand': { state: 'blocked', reason: 'NO_COUNTRY' } } }) });
  m.view.show('design-canon');
  await settle();
  const sel = m.q('[data-field="collect-country"]');
  assert.ok(sel);
  const save = () => m.q('[data-act="collect-country-save"]');
  assert.equal(save().disabled, true, '고르기 전에는 넣기를 누를 수 없다');
  sel.value = 'KR';
  sel.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  await settle();
  assert.equal(m.calls.find(c => c[0] === 'collectAct'), undefined, '고르기만으로는 넣지 않는다(GPT 화면 검수 GD2)');
  assert.equal(m.q('[data-field="collect-country"]').value, 'KR', '다시 그려도 고른 나라가 남는다');
  assert.equal(save().disabled, false);
  m.click(save());
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'collectAct'), ['collectAct', 'country', { accountKey: 'acct-1', code: 'KR' }]);
  m.view.show('design-canon', { focus: 'collect:1' });
  await settle();
  assert.equal(m.document.activeElement, m.q('[data-collect-title]'));
  // 같은 표로 다시 그려도 초점을 다시 빼앗지 않는다
  m.q('[data-act="collect-off"]').focus();
  m.view.show('design-canon', { focus: 'collect:1' });
  await settle();
  assert.equal(m.document.activeElement, m.q('[data-act="collect-off"]'));
});

test('AI 직원 판이 바뀌었다는 알림이 오면 정본 방에서 모은 자료를 다시 읽는다', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle();
  const before = m.calls.filter(c => c[0] === 'collectSnapshot').length;
  m.fire();
  await settle();
  assert.ok(m.calls.filter(c => c[0] === 'collectSnapshot').length > before);
});

/* 계정이 바뀌는 사이의 답(카본 화면 검수 D1). 본체는 부른 때의 계정으로 답하고, 엔진 판 답은 문을 열 때까지 붙잡아 둘 수 있다 */
async function raceMount(t) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const who = { account: 'acct-1' };
  const data = { 'acct-1': { cs: snap(), feed: feeds() }, 'acct-2': { cs: snap(), feed: {} } };
  let gate = null, actGate = null, canonChanged = null, collectChanged = null;
  const calls = [];
  const mine = () => (who.account ? data[who.account] : null);
  const copy = v => JSON.parse(JSON.stringify(v));
  const canonApi = { snapshot: async () => (who.account ? { ...canonSnap(), accountKey: who.account } : { ok: false, code: 'SIGNED_OUT' }), onChanged: cb => { canonChanged = cb; return () => {}; } };
  const designApi = { snapshot: async () => ({ ok: true, studio: {}, brand: {}, refs: {}, mcp: {} }), onChanged: () => () => {} };
  const collectApi = {
    collectSnapshot: async () => { const d = mine(); return d ? copy(d.cs) : { ok: false, code: 'SIGNED_OUT' }; },
    collectAct: async () => ({ ok: true }),
    featureSnapshot: feature => {
      const d = mine(), out = d?.feed[feature] ? copy(d.feed[feature]) : { ok: false, code: d ? 'FAILED' : 'SIGNED_OUT' };
      return gate ? gate.then(() => out) : Promise.resolve(out);
    },
    featureAction: async (...a) => { calls.push(a); if (actGate) await actGate; return { ok: true }; },
    onChanged: cb => { collectChanged = cb; return () => {}; },
  };
  const view = mountSolioDesign(host, { canonApi, designApi, collectApi, doc: document });
  t.after(() => view.dispose());
  const hold = () => { let open; gate = new Promise(resolve => { open = resolve; }); return () => { gate = null; open(); }; };
  // 엔진 동작(원문 열기 따위)의 답을 문을 열 때까지 붙잡는다
  const holdAct = () => { let open; actGate = new Promise(resolve => { open = resolve; }); return () => { actGate = null; open(); }; };
  const click = el => { assert.ok(el, 'button exists'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
  return { host, view, who, data, hold, holdAct, click, calls, fireCanon: () => canonChanged?.(), fireCollect: () => collectChanged?.() };
}
test('오늘이 연 모은 자료의 본 표시는 그 방문에서만 보낸다. 판이 오기 전에 다른 방으로 옮기거나 접었으면 뒤의 그냥 열기에서 보내지 않는다(카본 화면 검수 C3)', async t => {
  const seenOf = m => m.calls.filter(a => a[2] === 'seen').map(a => a[0]).sort();
  // 엔진 판이 오기 전에 다른 방으로 옮긴다
  const moved = await raceMount(t);
  let open = moved.hold();
  moved.view.show('design-canon', { focus: 'collect:1' });
  await settle(30);
  moved.view.show('design-studio');
  open();
  await settle(30);
  moved.view.show('design-canon');
  await settle(30);
  assert.deepEqual(seenOf(moved), []);
  // 엔진 판이 오기 전에 접는다
  const hidden = await raceMount(t);
  open = hidden.hold();
  hidden.view.show('design-canon', { focus: 'collect:1' });
  await settle(30);
  hidden.view.hide();
  open();
  await settle(30);
  hidden.view.show('design-canon');
  await settle(30);
  assert.deepEqual(seenOf(hidden), []);
  // 판이 온 뒤 오늘이 다시 열면 그때 보낸다
  hidden.view.show('design-canon', { focus: 'collect:2' });
  await settle(30);
  assert.deepEqual(seenOf(hidden), ['competitors', 'oss']);
});
test('세 개 이하라 「더 보기」가 없는 줄도 오늘이 연 모은 자료에서는 다 보이므로 본 표시를 한 번 보내고, 원문 열기를 눌러도 그 줄을 보낸다(카본 화면 검수 C3)', async t => {
  const m = await mounted(t);
  const seen = h => h.calls.filter(c => c[0] === 'featureAction' && c[3] === 'seen').map(c => c[1]);
  m.view.show('design-canon', { focus: 'collect:1' });
  await settle(30);
  // 경쟁사 변동 하나와 오픈소스 후보 하나는 다 보인다. 공모전은 넷이라 펼쳐야 다 보이고, 시장 수요는 본 표시가 없다
  assert.deepEqual(seen(m).sort(), ['competitors', 'oss']);
  m.view.show('design-canon', { focus: 'collect:1' });
  await settle(30);
  assert.equal(seen(m).length, 2, '같은 표로는 다시 보내지 않는다');
  // 초점 없이 연 방에서는 보내지 않고, 원문 열기를 누르면 그 줄만 보낸다
  const plain = await mounted(t);
  plain.view.show('design-canon');
  await settle(30);
  assert.deepEqual(seen(plain), []);
  plain.click(plain.q('.sdz-col-row[data-feature="competitors"] .sdz-col-open'));
  await settle();
  assert.deepEqual(seen(plain), ['competitors']);
});

const contestOnly = title => ({ ok: true, unseen: true, read: { id: 'r-b', picks: [{ id: 'b0', title, url: 'https://www.k-startup.go.kr/b0', fit: 80, deadline: ymd(NOW + 5 * D), organizer: '창업진흥원' }] } });

test('엔진 판을 읽는 사이 다른 계정으로 바뀌면 앞 계정의 모은 자료를 그리지 않는다(카본 화면 검수 D1)', async t => {
  const m = await raceMount(t);
  m.view.show('design-canon');
  await settle(30);
  assert.ok(m.host.textContent.includes('예비창업 지원 1'), '처음 계정의 자료가 선다');
  const open = m.hold();
  m.fireCollect();
  await settle(30);
  // 앞 계정의 엔진 판 답이 붙잡혀 있는 사이 본체가 다른 계정으로 바뀌었다. 그 계정은 엔진 판을 읽지 못한다
  m.who.account = 'acct-2';
  m.fireCanon();
  await settle(30);
  open();
  await settle(40);
  assert.ok(!m.host.textContent.includes('예비창업 지원'), '앞 계정의 공모전이 남지 않는다');
  assert.ok(!m.host.textContent.includes('라이벌 공방'), '앞 계정의 경쟁사가 남지 않는다');
});

test('엔진 판을 읽는 사이 로그인이 풀렸다가 다른 계정이 들어오면 앞 계정의 자료를 버리고 새 계정의 판을 읽는다(카본 화면 검수 D1)', async t => {
  const m = await raceMount(t);
  m.view.show('design-canon');
  await settle(30);
  const open = m.hold();
  m.fireCollect();
  await settle(30);
  m.who.account = null;
  m.fireCanon();
  await settle(30);
  open();
  await settle(40);
  // 다른 계정이 들어왔다. 그 계정은 공모전 하나만 모았다
  m.data['acct-2'].feed = { contests: contestOnly('청년 창업 바우처') };
  m.who.account = 'acct-2';
  m.fireCanon();
  await settle(40);
  assert.ok(!m.host.textContent.includes('예비창업 지원'), '앞 계정의 공모전이 남지 않는다');
  assert.ok(m.host.textContent.includes('청년 창업 바우처'), '들어온 계정의 판을 다시 읽어 그린다');
});

test('모은 자료에서 공고 원문을 여는 사이 다른 계정으로 바뀌면 앞 계정의 결과 문구와 본 표시를 남기지 않는다(Opus 대체 최종 검수 F1)', async t => {
  const m = await raceMount(t);
  m.data['acct-2'].feed = { contests: contestOnly('청년 창업 바우처') };
  m.view.show('design-canon');
  await settle(30);
  const open = m.holdAct();
  m.click(m.host.querySelector('.sdz-col-row[data-feature="contests"] .sdz-col-open'));
  await settle(30);
  // 원문을 여는 답이 붙잡혀 있는 사이 본체가 다른 계정으로 바뀌었고, 바뀐 계정의 판까지 읽었다
  m.who.account = 'acct-2';
  m.fireCanon();
  await settle(40);
  assert.ok(m.host.textContent.includes('청년 창업 바우처'), '바뀐 계정의 판이 선다');
  open();
  await settle(40);
  assert.deepEqual(m.calls.filter(a => a[2] === 'open').length, 1);
  assert.deepEqual(m.calls.filter(a => a[2] === 'seen'), [], '앞 계정의 답으로 바뀐 계정의 공고에 본 표시를 보내지 않는다');
  assert.ok(!m.host.textContent.includes(COLLECT_TEXT.sourceOpened), '앞 계정의 결과 문구가 남지 않는다');
});

// Fable 화면 검수 F1, F5: 실제 본체의 정본 판에는 계정 열쇠가 없다. 넘겨받은 계정으로 켜고 끄고 나라를 넣는다
test('정본 판에 계정 열쇠가 없어도 화면을 세울 때 넘겨받은 계정으로 끄고 다시 켠다(Fable 화면 검수 F1)', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle();
  assert.equal(text(m.q('[data-act="collect-off"]')), '끄기');
  m.click(m.q('[data-act="collect-off"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'collectAct'), ['collectAct', 'off', { accountKey: 'acct-1' }]);
  assert.ok(m.qa('.sdz-note').some(n => text(n) === COLLECT_TEXT.turnedOff), '끈 뒤 결과 한 줄');
  assert.ok(!m.qa('.sdz-note').some(n => text(n) === COLLECT_TEXT.actFailed));
  m.click(m.q('[data-act="collect-on"]'));
  await settle();
  m.click(m.q('[data-act="collect-confirm"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'collectAct').map(c => c[2].accountKey), ['acct-1', 'acct-1']);
  assert.equal(text(m.q('[data-act="collect-off"]')), '끄기');
});

// Fable 화면 검수 F2: 이 세션에서 한 번 연 방을 오늘이 다시 열면, 다시 읽은 새 판으로 본 표시를 보낸다
test('한 번 열었다 접은 정본 방을 오늘이 다시 열면 옛 판이 아니라 새로 읽은 판으로 본 표시를 보낸다(Fable 화면 검수 F2)', async t => {
  const fd = feeds();
  const m = await mounted(t, { feed: fd });
  const seenOss = () => m.calls.filter(c => c[0] === 'featureAction' && c[1] === 'oss' && c[3] === 'seen').map(c => c[4]);
  m.view.show('design-canon');
  await settle(30);
  m.view.hide();
  fd.oss = { ...oss(), read: { ...oss().read, id: RO2 } };
  m.fire();
  m.view.show('design-canon', { focus: 'collect:1' });
  await settle(30);
  assert.deepEqual(seenOss(), [{ id: RO2 }]);
});

/* 공고 원문 열기(12-16, desktop/src/notice-link.cjs): 번호 둘만 보내고, 본체가 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다 */
test('공고 원문 열기 인자: 본체가 짓는 꼴의 회차와 기록에 있는 https 공고의 번호만 낸다', () => {
  assert.deepEqual(collectSourceArgs(contests(), PID(0)), { readId: RC, contestId: PID(0) });
  assert.equal(collectSourceArgs(contests(), 'ffffffffffffffff'), null, '기록에 없는 번호');
  assert.equal(collectSourceArgs(contests(), 'old'), null, '꼴이 다른 번호');
  assert.equal(collectSourceArgs({ ...contests(), read: { ...contests().read, id: 'r-contest' } }, PID(0)), null, '꼴이 다른 회차');
  assert.equal(collectSourceArgs({ ok: true, read: { id: RC, picks: [{ id: PID(9), url: 'http://plain.example/x' }] } }, PID(9)), null, 'https가 아닌 공고');
  assert.equal(collectSourceArgs({ ok: false, code: 'FAILED' }, PID(0)), null);
  assert.equal(collectSourceArgs(null, PID(0)), null);
  assert.equal(collectSourceSay({ ok: true }), COLLECT_TEXT.sourceOpened);
  assert.equal(collectSourceSay({ ok: false, code: 'OFF_SOURCE' }), COLLECT_TEXT.sourceOff);
  assert.equal(collectSourceSay({ ok: false, code: 'NOT_FOUND' }), COLLECT_TEXT.sourceGone);
  assert.equal(collectSourceSay({ ok: false, code: 'AUTH_CHANGED' }), COLLECT_TEXT.accountChanged);
  for (const r of [{ ok: false, code: 'OPEN_FAILED' }, { ok: false, code: 'NOT_ALLOWED' }, null, 'x']) assert.equal(collectSourceSay(r), COLLECT_TEXT.sourceFailed, JSON.stringify(r));
  for (const v of [COLLECT_TEXT.sourceOpened, COLLECT_TEXT.sourceOff, COLLECT_TEXT.sourceGone, COLLECT_TEXT.sourceFailed]) assert.ok(!/[·—]/.test(v), v);
});

test('모은 자료의 공고 원문 열기는 번호 둘을 솔리오 자리로 보내고, 열었으면 결과 한 줄과 본 표시를, 막혔으면 까닭만 남긴다', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle(30);
  m.click(m.q('.sdz-col-row[data-feature="contests"] .sdz-col-open'));
  await settle(30);
  const acts = m.calls.filter(c => c[0] === 'featureAction');
  assert.deepEqual(acts, [['featureAction', 'contests', 'solio', 'open', { readId: RC, contestId: PID(0) }], ['featureAction', 'contests', 'solio', 'seen', { readId: RC }]]);
  assert.ok(m.qa('.sdz-note').some(n => text(n) === COLLECT_TEXT.sourceOpened), '연 뒤 결과 한 줄');

  const off = await mounted(t, { answer: (f, d, action) => (action === 'open' ? { ok: false, code: 'OFF_SOURCE' } : { ok: true }) });
  off.view.show('design-canon');
  await settle(30);
  off.click(off.q('.sdz-col-row[data-feature="contests"] .sdz-col-open'));
  await settle(30);
  assert.deepEqual(off.calls.filter(c => c[0] === 'featureAction').map(c => c[3]), ['open'], '열지 못했으면 본 표시를 보내지 않는다');
  assert.ok(off.qa('.sdz-note').some(n => text(n) === COLLECT_TEXT.sourceOff));
});

test('경쟁사, 시장 수요, 오픈소스 줄의 원문 열기는 그 기능의 open에 번호만 보내고, 본체가 열지 않을 주소에는 단추를 달지 않는다', () => {
  const fd = feeds(), src = f => collectItems(f, fd[f]).items.map(i => i.source);
  const cm = collectItems('competitors', fd.competitors).items[0];
  assert.ok(cm.source.startsWith('m:'));
  assert.deepEqual(collectOpenArgs(fd, cm.source), { feature: 'competitors', args: { ref: RM, index: 0 } });
  assert.deepEqual(collectOpenArgs(fd, 'd:KR/s1'), { feature: 'market-demand', args: { revision: 3, country: 'KR', seriesId: 's1' } });
  assert.deepEqual(collectOpenArgs(fd, 'o:gh:owner/booking'), { feature: 'oss', args: { id: RO, repo: 'gh:owner/booking' } });
  assert.deepEqual(collectOpenArgs(fd, PID(0)), { feature: 'contests', args: { readId: RC, contestId: PID(0) } });
  // 주소는 어느 인자에도 없다
  for (const s of [cm.source, 'd:KR/s1', 'o:gh:owner/booking', PID(0)]) assert.ok(!/https?:/.test(JSON.stringify(collectOpenArgs(fd, s))), s);
  // 모르는 번호, 꼴이 다른 번호, 접은 카드는 보내지 않는다
  for (const s of ['', 'm:', 'm:nope', 'd:KR/s2', 'd:JP/s1', 'o:gh:x/hidden', 'o:gh:nobody/x', 'x:1', 'ffffffffffffffff', null, 7]) assert.equal(collectOpenArgs(fd, s), null, String(s));
  assert.equal(collectOpenArgs({}, cm.source), null, '판이 없으면');
  // 경쟁사: 읽기 번호의 꼴이 다르거나 등록한 페이지가 http면 단추가 없다
  assert.deepEqual(src('competitors'), [cm.source]);
  const badRef = { ...fd.competitors, reads: ['ref-1'] };
  assert.deepEqual(collectItems('competitors', badRef).items.map(i => i.source), ['']);
  const http = competitors(); http.list.rivals[0].pages[0].url = 'http://rival.example/price'; http.read.pages[0].finalUrl = 'http://rival.example/price';
  assert.deepEqual(collectItems('competitors', http).items.map(i => i.source), ['']);
  // 시장 수요: 세계은행이 아닌 출처나 판 번호가 없으면 단추가 없다
  const other = market(); other.latest.snapshot.rows[0].evidence.sourceUrl = 'https://stat.example/kr';
  assert.deepEqual(collectItems('market-demand', other).items.map(i => i.source), ['']);
  const noRev = market(); delete noRev.latest.snapshot.revision;
  assert.deepEqual(collectItems('market-demand', noRev).items.map(i => i.source), ['']);
  // 오픈소스: GitHub와 허깅페이스의 https 주소가 아니거나 결과 번호의 꼴이 다르면 단추가 없다
  for (const url of ['https://gitlab.com/owner/booking', 'http://github.com/owner/booking', 'https://github.com.evil.example/x', 'javascript:alert(1)']) {
    const o = oss(); o.read.fit[0].url = url;
    assert.deepEqual(collectItems('oss', o).items.map(i => i.source), [''], url);
  }
  assert.deepEqual(collectItems('oss', { ...oss(), read: { ...oss().read, id: 'r-oss' } }).items.map(i => i.source), ['']);
});

test('경쟁사, 시장 수요, 오픈소스 원문 열기의 답은 그 기능 화면과 같은 까닭을 한 줄로 말하고, 공고의 글은 그대로다', () => {
  for (const f of ['competitors', 'market-demand', 'oss']) {
    assert.equal(collectSourceSay({ ok: true }, f), COLLECT_TEXT.openOpened);
    assert.equal(collectSourceSay({ ok: false, code: 'NOT_FOUND' }, f), COLLECT_TEXT.openGone);
    assert.equal(collectSourceSay({ ok: false, code: 'AUTH_CHANGED' }, f), COLLECT_TEXT.accountChanged);
    for (const r of [{ ok: false, code: 'OPEN_FAILED' }, { ok: false, code: 'NOT_ALLOWED' }, null, 'x']) assert.equal(collectSourceSay(r, f), COLLECT_TEXT.openFailed, f + JSON.stringify(r));
  }
  assert.equal(collectSourceSay({ ok: false, code: 'OFF_SOURCE' }, 'competitors'), CMP_CODE_SAY.OFF_SOURCE);
  assert.equal(collectSourceSay({ ok: false, code: 'OFF_SOURCE' }, 'market-demand'), MARKET_CODE_SAY.OFF_SOURCE);
  assert.equal(collectSourceSay({ ok: false, code: 'OFF_SOURCE' }, 'oss'), OSS_CODE_SAY.OFF_SOURCE);
  assert.equal(collectSourceSay({ ok: false, code: 'OFF_SOURCE' }), COLLECT_TEXT.sourceOff, '공고는 공고 글');
  for (const v of [COLLECT_TEXT.openOpened, COLLECT_TEXT.openGone, COLLECT_TEXT.openFailed, CMP_CODE_SAY.OFF_SOURCE, MARKET_CODE_SAY.OFF_SOURCE, OSS_CODE_SAY.OFF_SOURCE]) assert.ok(!/[·—]/.test(v), v);
});

test('모은 자료의 경쟁사, 시장 수요, 오픈소스 원문 열기는 번호만 솔리오 자리로 보내고, 결과를 그 줄 아래에 두며 열었을 때만 본 표시를 보낸다', async t => {
  const m = await mounted(t);
  m.view.show('design-canon');
  await settle(30);
  const press = async f => { m.calls.length = 0; m.click(m.q(`.sdz-col-row[data-feature="${f}"] .sdz-col-open`)); await settle(30); return m.calls.filter(c => c[0] === 'featureAction').map(c => c.slice(1)); };
  const cm = collectItems('competitors', competitors()).items[0];
  assert.deepEqual(await press('competitors'), [['competitors', 'solio', 'open', { ref: RM, index: 0 }], ['competitors', 'solio', 'seen', {}]]);
  assert.equal(text(m.q(`[data-act="collect-source"][data-arg="${cm.source}"]`).closest('li').querySelector('.sdz-col-say')), COLLECT_TEXT.openOpened, '연 줄 아래에 결과 한 줄');
  // 시장 수요는 본 표시가 없다
  assert.deepEqual(await press('market-demand'), [['market-demand', 'solio', 'open', { revision: 3, country: 'KR', seriesId: 's1' }]]);
  assert.equal(text(m.q('[data-act="collect-source"][data-arg="d:KR/s1"]').closest('li').querySelector('.sdz-col-say')), COLLECT_TEXT.openOpened);
  assert.deepEqual(await press('oss'), [['oss', 'solio', 'open', { id: RO, repo: 'gh:owner/booking' }], ['oss', 'solio', 'seen', { id: RO }]]);
  // 막혔으면 그 기능의 까닭을 줄 아래에 두고 본 표시는 보내지 않는다
  const off = await mounted(t, { answer: (f, d, action) => (action === 'open' ? { ok: false, code: 'OFF_SOURCE' } : { ok: true }) });
  off.view.show('design-canon');
  await settle(30);
  off.click(off.q('.sdz-col-row[data-feature="oss"] .sdz-col-open'));
  await settle(30);
  assert.deepEqual(off.calls.filter(c => c[0] === 'featureAction').map(c => [c[1], c[3]]), [['oss', 'open']], '열지 못했으면 본 표시를 보내지 않는다');
  assert.equal(text(off.q('[data-act="collect-source"][data-arg="o:gh:owner/booking"]').closest('li').querySelector('.sdz-col-say')), OSS_CODE_SAY.OFF_SOURCE);
});

test('원문 열기의 결과 글은 누른 공고 줄 아래(say)에 서고, 그 줄이 보이지 않으면 구역 위(note)에 선다(판 2 최종 검수 F2)', () => {
  const at = (noteAt, ui = {}) => collectScene({ snap: snap(), feeds: feeds(), ui: { note: COLLECT_TEXT.sourceOff, noteAt, ...ui }, now: NOW });
  const c = sc => sc.rows.find(r => r.feature === 'contests');
  const under = at(PID(1));
  assert.equal(under.note, '', '줄 아래에 서면 구역 위에는 서지 않는다');
  assert.deepEqual(c(under).items.map(i => [i.source, i.say || '']), [[PID(0), ''], [PID(1), COLLECT_TEXT.sourceOff], [PID(2), '']]);
  // 접힌 넷째 공고의 결과는 줄이 보이지 않으니 구역 위에 둔다. 펼치면 그 줄 아래로 간다
  const folded = at(PID(3));
  assert.equal(folded.note, COLLECT_TEXT.sourceOff);
  assert.ok(c(folded).items.every(i => !i.say));
  const unfolded = at(PID(3), { open: { contests: true } });
  assert.equal(unfolded.note, '');
  assert.equal(c(unfolded).items.find(i => i.source === PID(3)).say, COLLECT_TEXT.sourceOff);
  // 다른 동작의 결과(붙일 공고 없음)는 전처럼 구역 위에 선다
  const top = at('');
  assert.equal(top.note, COLLECT_TEXT.sourceOff);
  assert.ok(c(top).items.every(i => !i.say));
});

test('모은 자료의 공고 원문 열기는 결과 글을 누른 공고 줄 아래에 두고, 답이 오면 초점을 누른 단추로 돌려준다(판 2 최종 검수 F2)', async t => {
  let release = null;
  const m = await mounted(t, { answer: (f, d, action) => (action === 'open' ? new Promise(resolve => { release = () => resolve({ ok: false, code: 'OFF_SOURCE' }); }) : { ok: true }) });
  m.view.show('design-canon');
  await settle(30);
  const proto = Object.getPrototypeOf(m.q('.sdz-sub'));
  const scrolled = [], keep = proto.scrollIntoView;
  proto.scrollIntoView = function (o) { scrolled.push([this.className, o?.block]); };
  t.after(() => { proto.scrollIntoView = keep; });
  const third = () => m.q(`[data-act="collect-source"][data-arg="${PID(2)}"]`);
  third().focus();
  m.click(third());
  await settle(30);
  assert.equal(third().disabled, true, '기다리는 동안 단추가 잠긴다');
  assert.equal(m.document.activeElement, m.q('.sdz-title'), '잠긴 단추 대신 방 제목이 초점을 맡는다');
  release();
  await settle(30);
  assert.equal(m.document.activeElement, third(), '답이 오면 초점이 누른 단추로 돌아온다');
  const said = m.qa('.sdz-col-say');
  assert.equal(said.length, 1);
  assert.equal(text(said[0]), COLLECT_TEXT.sourceOff);
  assert.equal(said[0].closest('li').dataset.k, 'c:' + PID(2), '결과 글은 누른 공고 줄 아래에 선다');
  assert.ok(!m.qa('.sdz-note').some(n => !n.closest('li') && text(n) === COLLECT_TEXT.sourceOff), '구역 위에는 서지 않는다');
  assert.deepEqual(scrolled.filter(s => /sdz-col-say/.test(s[0])), [['sdz-note sdz-col-say', 'nearest']], '줄 아래 결과 글이 보이게 한다');

  // 기다리는 사이 다른 칸으로 초점을 옮겼으면 빼앗지 않는다
  const first = () => m.q(`[data-act="collect-source"][data-arg="${PID(0)}"]`);
  first().focus();
  m.click(first());
  await settle(30);
  // 위쪽 정본 칸으로 옮겨 글을 쓰는 사람처럼 구역 제목으로 초점을 옮긴다
  m.q('[data-collect-title]').focus();
  release();
  await settle(30);
  assert.equal(m.document.activeElement, m.q('[data-collect-title]'), '사람이 옮긴 초점은 그대로 둔다');
  assert.equal(m.q('.sdz-col-say').closest('li').dataset.k, 'c:' + PID(0), '결과 글은 새로 누른 줄로 옮겨 간다');
  assert.equal(scrolled.filter(s => /sdz-col-say/.test(s[0])).length, 1, '사람이 다른 칸에 있으면 화면도 공고 줄로 끌어내리지 않는다(다시 검수 F1)');

  // 다른 동작의 결과는 구역 위에 서고, 줄 아래 글은 지운다
  m.click(m.q('[data-act="collect-off"]'));
  await settle(30);
  assert.equal(m.qa('.sdz-col-say').length, 0);
  assert.ok(m.qa('.sdz-note').some(n => !n.closest('li') && text(n) === COLLECT_TEXT.turnedOff));
});

test('모은 자료에서 연 공고를 찾지 못해 다시 읽은 판에 그 줄이 없으면, 초점을 「모은 자료」 제목에 두고 구역 위 결과 글이 보이게 한다(다시 검수 F2)', async t => {
  const fd = feeds();
  const m = await mounted(t, { feed: fd, answer: (f, d, action, args) => {
    if (action !== 'open') return { ok: true };
    fd.contests = { ...fd.contests, read: { ...fd.contests.read, picks: fd.contests.read.picks.filter(p => p.id !== args.contestId) } };
    return { ok: false, code: 'NOT_FOUND' };
  } });
  m.view.show('design-canon');
  await settle(30);
  const proto = Object.getPrototypeOf(m.q('.sdz-sub'));
  const scrolled = [], keep = proto.scrollIntoView;
  proto.scrollIntoView = function (o) { scrolled.push([this.dataset?.k || this.className, o?.block]); };
  t.after(() => { proto.scrollIntoView = keep; });
  const third = () => m.q(`[data-act="collect-source"][data-arg="${PID(2)}"]`);
  third().focus();
  m.click(third());
  await settle(60);
  assert.equal(third(), null, '다시 읽은 판에는 그 공고 줄이 없다');
  assert.equal(m.document.activeElement, m.q('[data-collect-title]'), '초점은 방 제목이 아니라 「모은 자료」 제목에 선다');
  assert.equal(m.qa('.sdz-col-say').length, 0);
  assert.ok(m.qa('.sdz-note').some(n => !n.closest('li') && text(n) === COLLECT_TEXT.sourceGone), '까닭은 구역 위에 남는다');
  assert.deepEqual(scrolled.filter(s => s[0] === 'collect-title'), [['collect-title', 'nearest']], '구역 위 결과 글이 보이게 제목으로 올린다');
});
