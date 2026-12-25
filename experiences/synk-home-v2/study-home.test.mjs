// 유학 안내 홈(/study-abroad/, /en/study-abroad/)의 과정 자료 셈, 구운 표, 앱 열기 행동.
// node --test experiences/synk-home-v2/study-home.test.mjs
// 날짜 셈은 PATH 앱(experiences/path-app/study-data.mjs)의 applyWindow, staleItems와 같은 답을 내야 한다(설계 옮기기_설계.md 7절과 9절).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeFeed, FEED_VERSION as APP_FEED_VERSION } from '../path-app/home-feed.mjs';
import { PROGRAMS, RULES, programsFor, applyWindow, staleItems } from '../path-app/study-data.mjs';
import { PAGES, ASSETS, TBODY, loadStudyHome, tokenOf, bake, noonKst } from './study-home-bake.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = await loadStudyHome();
const SHOWN = programsFor(PROGRAMS, true);
const FEED = homeFeed(SHOWN);
const ACTIONS = JSON.parse(fs.readFileSync(path.join(HERE, '../../tools/사이트방문/핵심행동목록.json'), 'utf8'));
const page = (lang) => fs.readFileSync(PAGES[lang], 'utf8');
const kst = (s) => new Date(s + '+09:00');
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

test('판 번호와 90일은 앱과 같다', () => {
  assert.equal(H.FEED_VERSION, APP_FEED_VERSION);
  assert.equal(H.STALE_DAYS, 90);
  assert.equal(H.FEED_URL, '/path/app/home-feed.json');
});

test('접수 상태 셈이 앱의 applyWindow와 같다: 실제 과정을 2026년 8월부터 2027년 3월까지 여섯 시간마다, 한국 자정 앞뒤까지', () => {
  assert.ok(SHOWN.length >= 1);
  let n = 0;
  const at = (t) => {
    for (const [i, p] of SHOWN.entries()) {
      n++;
      assert.deepEqual(H.windowOf(FEED.programs[i].rounds, new Date(t)), applyWindow(p, new Date(t)), `${p.id} ${new Date(t).toISOString()}`);
    }
  };
  for (let t = Date.parse('2026-08-01T00:00:00+09:00'); t <= Date.parse('2027-04-01T00:00:00+09:00'); t += 6 * 3600000) { at(t); at(t - 1); }
  assert.ok(n > 4000);
});

test('접수 상태 셈이 앱과 같다: 차수 하나, 여는 날만, 닫는 날만, 날짜 없음, 사흘 붙은 두 차수', () => {
  const cases = [
    { applyOpens: '2026-12-20', applyCloses: '2026-12-24' },
    { applyOpens: '2026-12-20', applyCloses: null },
    { applyOpens: null, applyCloses: '2026-12-24' },
    { applyOpens: null, applyCloses: null },
    { applyRounds: [['2026-12-10', '2026-12-18'], ['2026-12-21', '2027-01-05']] },
    { applyRounds: [[null, '2026-12-18'], ['2027-01-04', null]] },
  ];
  const days = Array.from({ length: 40 }, (_, i) => addDays('2026-12-05', i));
  for (const p of cases) {
    const rounds = Array.isArray(p.applyRounds) ? p.applyRounds : (p.applyOpens || p.applyCloses ? [[p.applyOpens, p.applyCloses]] : []);
    for (const d of days) for (const hh of ['00:00:00', '23:59:59']) {
      const now = kst(`${d}T${hh}`);
      assert.deepEqual(H.windowOf(rounds, now), applyWindow(p, now), `${JSON.stringify(p)} ${d} ${hh}`);
    }
  }
});

test('확인한 지 90일 셈이 앱의 staleItems와 같다: 90일째까지는 그대로, 91일째부터 날짜를 보이지 않는다', () => {
  for (const checkedAt of ['2026-09-01', '2026-12-15', '2027-02-28']) {
    for (let k = 85; k <= 95; k++) {
      for (const hh of ['00:00:00', '12:00:00', '23:59:59']) {
        const now = kst(`${addDays(checkedAt, k)}T${hh}`);
        const app = staleItems([], [{ id: 'x', checkedAt }], now).some((s) => s.type === 'program');
        assert.equal(H.isStale(checkedAt, now), app, `${checkedAt} +${k} ${hh}`);
        assert.equal(app, k > 90);
      }
    }
  }
  assert.equal(H.isStale('2026-1-5', new Date()), false, '꼴이 아니면 앱처럼 낡지 않은 것으로 본다');
  const stale = staleItems(RULES.slice(0, 0), SHOWN.map((p) => ({ ...p, checkedAt: '2026-01-01' })), kst('2026-12-16T12:00:00'));
  assert.equal(stale.filter((s) => s.type === 'program').length, SHOWN.length);
  assert.ok(FEED.programs.every((p) => H.isStale(p.checkedAt, kst('2026-12-16T12:00:00')) === staleItems([], [SHOWN.find((s) => s.id === p.id)], kst('2026-12-16T12:00:00')).some((s) => s.type === 'program')));
});

test('마감 줄: 닫는 날이 오늘이거나 그 뒤이고 90일이 지나지 않은 접수를 가까운 차례로 셋까지', () => {
  const ps = FEED.programs.map((r) => H.resolve(r, 'ko'));
  const at = (d) => H.pickDues(ps, kst(`${d}T12:00:00`)).map((p) => p.id);
  // 12월 16일: 전북대 어학당 2차(25일), 원광대 한국문화교육센터(28일), 원광대 학부 2차(31일, 28일 시작)
  assert.deepEqual(at('2026-12-16'), ['jbnu-lang', 'wku-lang', 'wku-ug']);
  const d16 = H.pickDues(ps, kst('2026-12-16T12:00:00'));
  assert.deepEqual(d16.map((p) => [p.due.state, p.due.round, p.due.toClose, p.due.toOpen]),
    [['open', 2, 9, null], ['open', null, 12, null], ['before', 2, 15, 12]]);
  // 닫는 날 당일은 남은 날 0으로 남고, 다음 날 빠진다
  assert.ok(at('2026-12-25').includes('jbnu-lang'));
  assert.ok(!at('2026-12-26').includes('jbnu-lang'));
  // 모든 접수가 지나면 빈 목록(쪽은 「지금 열린 접수가 없습니다」와 표로 가는 길을 보인다)
  assert.deepEqual(at('2027-02-01'), []);
  // 확인한 지 91일이 지난 과정은 마감 줄에서 빠진다
  const old = ps.map((p) => (p.id === 'jbnu-lang' ? { ...p, checkedAt: '2026-09-15' } : p));
  assert.deepEqual(H.pickDues(old, kst('2026-12-16T12:00:00')).map((p) => p.id), ['wku-lang', 'wku-ug', 'jj-ug']);
  assert.deepEqual(H.pickDues(ps, kst('2026-12-16T12:00:00'), 1).map((p) => p.id), ['jbnu-lang']);
});

test('표의 차례: 닫는 날이 가까운 접수부터, 지난 접수와 다시 확인하는 과정은 맨 아래', () => {
  const ps = FEED.programs.map((r) => H.resolve(r, 'ko'));
  const at = (d, list = ps) => H.sortRows(list, kst(`${d}T12:00:00`)).map((p) => p.id);
  assert.deepEqual(at('2026-12-16'), ['jbnu-lang', 'wku-lang', 'wku-ug', 'jj-ug', 'jbnu-ug']);
  // 전북대 어학당이 닫힌 다음 날에는 그 줄이 아래로 내려간다(지난 것끼리는 자료 차례)
  assert.deepEqual(at('2026-12-26'), ['wku-lang', 'wku-ug', 'jj-ug', 'jbnu-ug', 'jbnu-lang']);
  // 확인한 지 91일이 지난 과정도 아래로
  const old = ps.map((p) => (p.id === 'wku-lang' ? { ...p, checkedAt: '2026-09-15' } : p));
  assert.deepEqual(at('2026-12-16', old), ['jbnu-lang', 'wku-ug', 'jj-ug', 'jbnu-ug', 'wku-lang']);
  assert.deepEqual(at('2027-02-01'), ps.map((p) => p.id), '모두 지나면 자료 차례 그대로');
});

test('표의 마감 칸: 지난 접수, 90일 지남, 날짜 모름은 날짜 대신 까닭을 흐리게 보이고, 구운 글에는 남은 날을 넣지 않는다', () => {
  const ps = FEED.programs.map((r) => H.resolve(r, 'ko'));
  const now = kst('2026-12-16T12:00:00');
  const by = Object.fromEntries(ps.map((p) => [p.id, p]));
  assert.deepEqual(H.cellHtml(by['jbnu-ug'], 'ko', now), { cls: 'd gone', html: '이번 접수가 끝났습니다' });
  assert.deepEqual(H.cellHtml({ ...by['jbnu-lang'], checkedAt: '2026-09-01' }, 'ko', now), { cls: 'd gone', html: '다시 확인하고 있습니다' });
  assert.deepEqual(H.cellHtml({ ...by['jbnu-lang'], rounds: [] }, 'en', now), { cls: 'd gone', html: 'Checking again' });
  assert.deepEqual(H.cellHtml(by['jbnu-lang'], 'ko', now), { cls: 'd', html: '<b>2차 2026년&nbsp;12월&nbsp;25일 마감</b>' });
  assert.deepEqual(H.cellHtml(by['jbnu-lang'], 'ko', now, true), { cls: 'd now', html: '<b>2차 2026년&nbsp;12월&nbsp;25일 마감</b><small>마감까지 9일</small>' });
  assert.deepEqual(H.cellHtml(by['wku-ug'], 'ko', now, true), { cls: 'd', html: '<b>2차 2026년&nbsp;12월&nbsp;31일 마감</b><small>2026년&nbsp;12월&nbsp;28일 접수 시작</small>' });
  assert.deepEqual(H.cellHtml(by['jbnu-lang'], 'ko', kst('2026-12-25T09:00:00'), true).html, '<b>2차 2026년&nbsp;12월&nbsp;25일 마감</b><small>오늘</small>');
  const en = FEED.programs.map((r) => H.resolve(r, 'en')).find((p) => p.id === 'wku-lang');
  assert.deepEqual(H.cellHtml(en, 'en', now, true), { cls: 'd now', html: '<b>Closes Dec&nbsp;28,&nbsp;2026</b><small>Closes in 12 days</small>' });
  // 14일 밖의 접수는 굵게 하지 않는다
  assert.equal(H.cellHtml(by['wku-lang'], 'ko', kst('2026-12-01T12:00:00'), true).cls, 'd');
});

test('날짜와 금액과 남은 날의 꼴: 해까지 적은 날짜, 앱과 같은 금액, 영어 단수와 복수', async (t) => {
  const NB = ' ';
  assert.equal(H.dayText('2026-12-25', 'ko'), `2026년${NB}12월${NB}25일`);
  assert.equal(H.dayText('2027-01-04', 'en'), `Jan${NB}4,${NB}2027`);
  assert.equal(H.dayText('2026-12-15', 'en', true), `December${NB}15,${NB}2026`);
  assert.equal(H.dayText('2026-02-30', 'ko'), '', '없는 날짜');
  assert.equal(H.daysText(0, 'ko'), '오늘');
  assert.equal(H.daysText(9, 'ko'), '9일');
  assert.equal(H.daysText(1, 'en'), '1 day');
  assert.equal(H.daysText(2, 'en'), '2 days');
  assert.equal(H.levelText(2, 'ko'), 'TOPIK 2급 이상');
  assert.equal(H.levelText(0, 'en'), 'Not required');
  assert.equal(H.feeText(null, 'ko'), '');
  assert.equal(H.feeText(1400000, 'ko'), '140만 원');
  assert.equal(H.feeText(2016000, 'ko'), '201만 6,000원');
  assert.equal(H.feeText(1400000, 'en'), '\u20a91,400,000');
  // 앱 화면의 금액 꼴(study-ui.mjs의 won)과 같은지 견준다. 앱 모듈을 못 읽거나 함수가 없으면 시험이 실패한다(건너뛰면 꼴이 갈라져도 모른다)
  const ui = await import('../path-app/study-ui.mjs');
  assert.equal(typeof ui.studyCtx, 'function', '앱의 금액 꼴 함수(studyCtx)가 있어야 한다');
  for (const lang of ['ko', 'en']) {
    const app = ui.studyCtx({ lang }).won;
    for (const n of [0, 9000, 10000, 1100000, 1400000, 2016000, 3248000, 3665000, 12345678]) assert.equal(H.feeText(n, lang), app(n), `${lang} ${n}`);
  }
});

test('자료 한 장 읽기: 판 번호가 다르거나 꼴이 어긋나면 null이라 구운 글이 남는다', () => {
  assert.equal(H.readFeed(FEED), FEED);
  const one = FEED.programs[0];
  const bad = [
    null, {}, { ...FEED, version: APP_FEED_VERSION + 1 }, { ...FEED, programs: [] },
    { ...FEED, programs: [{ ...one, id: 'Bad id' }] },
    { ...FEED, programs: [{ ...one, rounds: [['2026-13-01', null]] }] },
    { ...FEED, programs: [{ ...one, rounds: [['2026-12-01']] }] },
    { ...FEED, programs: [{ ...one, korean: 7 }] },
    { ...FEED, programs: [{ ...one, fee: -1 }] },
    { ...FEED, programs: [{ ...one, checkedAt: '어제' }] },
    { ...FEED, programs: [{ ...one, source: { ...one.source, url: 'http://example.com/' } }] },
    { ...FEED, programs: [{ ...one, uni: { ko: '대학' } }] },
  ];
  for (const b of bad) assert.equal(H.readFeed(b), null, JSON.stringify(b)?.slice(0, 80));
  assert.ok(H.readFeed({ ...FEED, programs: [{ ...one, fee: null, term: null, rounds: [] }] }));
});

test('쪽이 열리면 자료 한 장을 캐시 확인 요청(no-cache)으로 한 번 받고, 못 받거나 판 번호가 다르면 구운 글을 둔다', async () => {
  const doc = { documentElement: { lang: 'en' }, getElementById: () => null };
  const calls = [];
  const fetchOf = (res) => async (url, init) => { calls.push([url, init]); if (res instanceof Error) throw res; return res; };
  assert.equal(await H.start({ doc, fetchFn: fetchOf({ ok: true, json: async () => FEED }) }), 'feed');
  assert.deepEqual(calls[0], ['/path/app/home-feed.json', { cache: 'no-cache', credentials: 'omit' }]);
  assert.equal(await H.start({ doc, fetchFn: fetchOf({ ok: false, status: 404, json: async () => ({}) }) }), 'none');
  assert.equal(await H.start({ doc, fetchFn: fetchOf(new Error('끊김')) }), 'none');
  assert.equal(await H.start({ doc, fetchFn: fetchOf({ ok: true, json: async () => ({ ...FEED, version: FEED.version + 1 }) }) }), 'none');
  assert.equal(await H.start({ doc, fetchFn: fetchOf({ ok: true, json: async () => { throw new SyntaxError('JSON 아님'); } }) }), 'none');
  assert.equal(calls.length, 5);
});

test('그리기는 자료 글을 거르고 대학 원문은 https만 링크한다', () => {
  const p = { ...H.resolve(FEED.programs[0], 'ko'), uni: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)' };
  const html = H.rowHtml(p, 'ko', kst('2026-12-16T12:00:00'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(H.resolve({ ...FEED.programs[0], name: { ko: '학부 \u00b7 신입학', en: 'a \u00b7 b' } }, 'ko').name, '학부, 신입학');
});

test('앱 열기 행동: 쪽마다 하나의 이름이 핵심 행동 목록과 같고, 판과 쪽과 행동 세 칸만 익명으로 한 번 보낸다', async () => {
  assert.deepEqual(Object.fromEntries(Object.entries(H.APP_ACTIONS).map(([k, v]) => [k, [v]])),
    { '/study-abroad/': ACTIONS['/study-abroad/'], '/en/study-abroad/': ACTIONS['/en/study-abroad/'] });
  assert.deepEqual(H.buildAppOpenPayload('/en/study-abroad/'), { 판: 'action-v1', 쪽: '/en/study-abroad/', 행동: 'path_app_en_open' });
  assert.equal(H.buildAppOpenPayload('/study-abroad/check/'), null);
  assert.equal(H.actionForPage('constructor'), null);
  const sent = [];
  const kit = (href, counted = true, prerendering = false) => ({
    win: { location: { href } }, doc: { prerendering },
    load: async () => ({ FORM: { action: 'https://example.invalid/form', record: 'entry.test' }, counting: () => counted, pageOf: (h) => new URL(h).pathname }),
    send: async (url, init) => { sent.push([url, init]); },
  });
  assert.equal(await H.sendAppOpen(kit('https://synk.im/study-abroad/?from=x')), true);
  const [url, init] = sent[0];
  assert.equal(url, 'https://example.invalid/form');
  assert.deepEqual({ ...init, body: undefined }, { method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', body: undefined });
  assert.deepEqual([...init.body.keys()], ['entry.test']);
  assert.deepEqual(JSON.parse(init.body.get('entry.test')), { 판: 'action-v1', 쪽: '/study-abroad/', 행동: 'path_app_open' });
  assert.equal(await H.sendAppOpen(kit('https://synk.im/study-abroad/', false)), false, '세지 않는 방문');
  assert.equal(await H.sendAppOpen(kit('https://synk.im/study-abroad/', true, true)), false, '미리 그리는 중');
  assert.equal(await H.sendAppOpen(kit('https://synk.im/job/')), false, '목록에 없는 쪽');
  assert.equal(await H.sendAppOpen({ ...kit('https://synk.im/study-abroad/'), load: async () => { throw new Error('막힘'); } }), false);
  assert.equal(sent.length, 1);
});

test('앱으로 가는 링크만 앱 열기로 센다', () => {
  const el = (href) => ({ closest: (s) => (s === 'a[href]' && href !== null ? { getAttribute: () => href } : null) });
  for (const href of ['/path/app/', '/path/app/?lang=en', '/path/app/#arrival72', '/path/app/?lang=en#arrival72', 'https://synk.im/path/app/']) assert.equal(H.isAppLink(el(href)), true, href);
  for (const href of ['/path/app/home-feed.json', '/path/interview/study/', '/path/', '#proof', 'https://example.com/path/app/x']) assert.equal(H.isAppLink(el(href)), false, href);
  assert.equal(H.isAppLink(el(null)), false);
  assert.equal(H.isAppLink(null), false);
});

for (const lang of ['ko', 'en']) {
  test(`${lang} 쪽: 본문 파일을 한 번씩 싣고, 인라인 꾸밈 없이 시안 짜임(첫 화면, 다섯 단계, 표, 연습, 알아 둘 것)을 갖는다`, () => {
    const html = page(lang);
    const body = html.slice(html.indexOf('<body'));
    assert.equal(html.split('/assets/v13/study-home.js?v=').length - 1, 1);
    assert.ok(html.includes(`<script type="module" src="/assets/v13/study-home.js?v=${tokenOf(ASSETS.js)}"></script>`), 'study-home.js 꼬리표가 지금 파일과 같다(node experiences/synk-home-v2/study-home-bake.mjs)');
    assert.ok(html.includes(`<link rel="stylesheet" href="/assets/v13/study-home.css?v=${tokenOf(ASSETS.css)}">`), 'study-home.css 꼬리표가 지금 파일과 같다(node experiences/synk-home-v2/study-home-bake.mjs)');
    assert.ok(!html.includes('arrival.css'));
    assert.ok(!/\sstyle="/.test(body) && !/<style/.test(body), '본문에 인라인 꾸밈이 없다');
    assert.equal((body.match(/<h1[\s>]/g) || []).length, 1);
    for (const id of ['sh-hero-t', 'sh-due', 'sh-dues', 'sh-dues-t', 'sh-checked', 'sh-due-list', 'walk', 'proof', 'sh-rows', 'sh-fail', 'sh-asof', 'practice', 'know']) assert.ok(body.includes(`id="${id}"`), id);
    assert.match(body, /<a class="sh-due" id="sh-due" href="[^"]+" hidden><\/a>/);
    // 마감 칸은 첫 화면 구역 안에 있다. aside로 두면 화면 읽기 프로그램이 쪽 바깥의 곁 구역으로 안내한다(axe landmark-complementary-is-top-level, 12-16 공개 뒤 점검)
    assert.match(body, /<section class="sh-dues" id="sh-dues" aria-labelledby="sh-dues-t" hidden>/);
    assert.ok(!/<aside[\s>]/.test(body), '본문 구역 안에 aside를 두지 않는다');
    assert.equal((body.match(/<li><a href="[^"]+"><span class="ph"><img class="p\d"/g) || []).length, 5);
    // 연습: 장면 여덟이 무대 사진, 장면 글, 장면 줄에 같은 차례로 있고 모두 새 창으로 연다
    const scenes = [...body.matchAll(/<a(?: class="on")? href="([^"]+)" target="_blank" rel="noopener" data-sh-scene="(\d)">/g)];
    assert.deepEqual(scenes.map((m) => Number(m[2])), [0, 1, 2, 3, 4, 5, 6, 7]);
    const stage = body.match(/<a class="sh-stage" href="([^"]+)" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">([\s\S]*?)<\/a>/);
    assert.ok(stage);
    assert.equal((stage[2].match(/<img /g) || []).length, 8);
    assert.equal(stage[1], scenes[0][1]);
    const panes = [...body.matchAll(/<div class="sh-scene"( hidden)?><h3>[^<]+<\/h3><p>[^<]+<\/p><a class="sh-go w" href="([^"]+)" target="_blank" rel="noopener">/g)];
    assert.deepEqual(panes.map((m) => [Boolean(m[1]), m[2]]), scenes.map((m, i) => [i > 0, m[1]]));
    // 구운 글에는 남은 날과 「곧」, 「다가오는」이 없다(쪽이 열린 뒤 스크립트가 센다)
    const text = body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, lang === 'ko' ? /다가오는|곧 열리는|(?:마감|시작)까지\s*\d|D-\d/ : /Upcoming|Opening soon|Closes in|Opens in|D-\d/);
    // 스크립트를 막아도 구운 표가 보이므로 「표는 앱에 있다」는 안내를 두지 않는다(검수 path-c-move-1216b 카본 F2)
    assert.doesNotMatch(body, /<noscript>/);
  });

  test(`${lang} 쪽: 구운 표가 제 값(접수 날짜와 확인일)으로 같은 함수를 거친 글이다`, (t) => {
    const html = page(lang);
    const m = html.match(TBODY);
    assert.ok(m && m[1], '<tbody id="sh-rows" data-asof="날짜">');
    const asof = m[1];
    const rows = [...m[0].matchAll(/<tr data-id="([^"]+)" data-rounds="([^"]*)" data-checked="([^"]+)">([\s\S]*?)<\/tr>/g)];
    assert.ok(rows.length >= 1);
    const un = (s) => s.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const baked = rows.map(([whole, id, rounds, checkedAt, inner]) => {
      const get = (re) => (inner.match(re) || [, ''])[1];
      const p = {
        id, rounds: H.parseRounds(rounds), checkedAt, uni: un(get(/<b class="sh-uni">([^<]*)<\/b>/)), name: un(get(/<span class="sh-prog">([^<]*)<\/span>/)),
        term: un(get(/<\/a><small>([^<]*)<\/small>/)), url: un(get(/<a href="([^"]+)" target="_blank"/)),
        korean: (() => { const lv = un(get(/<td class="lv">([^<]*)<\/td>/)); const k = lv.match(/\d/); return k ? Number(k[0]) : 0; })(),
        fee: null, feeText: un(get(/<td class="r">([^<]*)<\/td>/)),
      };
      // 줄 전체가 rowHtml(구울 때, 남은 날 없음)과 같아야 한다. 금액 글은 자료 값을 모르니 그 칸만 견준 뒤 바꿔 넣는다
      const again = H.rowHtml(p, lang, noonKst(asof), false).replace('<td class="r"></td>', `<td class="r">${H.esc(p.feeText)}</td>`);
      assert.equal(whole, again, `${id}: 손으로 고친 줄이 아니라 굽기 도구가 지은 줄이어야 한다`);
      assert.equal(H.roundsAttr(p.rounds), rounds);
      return p;
    });
    // 구운 날의 차례(닫는 날이 가까운 접수부터, 지난 접수는 아래)다
    assert.deepEqual(baked.map((p) => p.id), H.sortRows(baked, noonKst(asof)).map((p) => p.id));
    // 지금 저장소 자료와 다르면 알린다(자료 회차가 홈을 다시 굽지 않아도 쪽이 열리면 home-feed.json으로 바뀐다)
    const stable = (p, fee) => [p.id, p.uni, p.name, p.term, p.korean, H.roundsAttr(p.rounds), p.url, p.checkedAt, fee].join('|');
    const now = FEED.programs.map((r) => H.resolve(r, lang)).map((p) => stable(p, H.feeText(p.fee, lang))).sort();
    if (now.join('\n') !== baked.map((p) => stable(p, p.feeText)).sort().join('\n')) {
      t.diagnostic('구운 표가 지금 과정 자료와 다릅니다. node experiences/synk-home-v2/study-home-bake.mjs로 다시 구우세요.');
    }
    // 확인일 줄은 가장 이른 확인일의 꼴이다
    const asofLine = html.match(/<p class="sh-tnote" id="sh-asof">([^<]*)<\/p>/)[1];
    const oldest = H.oldestOf(baked);
    assert.equal(asofLine, H.esc(H.fill(H.TEXT[lang].date, { date: H.dayText(oldest, lang, true) })));
  });
}

test('굽기 도구: 다시 구워도 같은 글이고, 표와 확인일 줄 말고는 건드리지 않으며 줄 끝을 지킨다', () => {
  for (const lang of ['ko', 'en']) {
    const html = page(lang);
    const once = bake(html, H, FEED, lang, '2026-12-16');
    assert.equal(bake(once, H, FEED, lang, '2026-12-16'), once);
    const outside = (s) => s.replace(TBODY, '').replace(/<p class="sh-tnote" id="sh-asof">[^<]*<\/p>/, '');
    assert.equal(outside(once), outside(html));
    assert.equal(once.includes('\r\n'), html.includes('\r\n'));
    assert.match(once, /<tbody id="sh-rows" data-asof="2026-12-16">/);
    assert.equal((once.match(/<tr data-id=/g) || []).length, FEED.programs.length);
    // 등록금 칸은 자료의 금액에서 바로 셈한 글이다(구운 표에서 읽은 값을 기대값으로 쓰지 않는다)
    for (const r of FEED.programs) {
      const p = H.resolve(r, lang), row = once.match(new RegExp(`<tr data-id="${p.id}"[^>]*>[\\s\\S]*?</tr>`))?.[0] || '';
      assert.ok(row.includes(`<td class="r">${H.esc(H.feeText(p.fee, lang))}</td>`), `${lang} ${p.id} 등록금`);
    }
  }
  assert.throws(() => bake('<p>표 없음</p>', H, FEED, 'ko', '2026-12-16'), /구울 자리/);
  assert.throws(() => bake(page('ko'), H, FEED, 'ko', '12월 16일'), /날짜/);
  assert.throws(() => bake(page('ko'), H, FEED, 'ko', '2026-12-32'), /날짜/, '없는 날짜는 굽기 전에 거른다');
});

test('마감 당일의 접수 줄은 앞말 없이 「오늘」만 쓴다', () => {
  const p = { uni: '전북대학교', name: '한국어학당', due: { state: 'open', round: 2, opens: '2026-12-12', closes: '2026-12-25', toOpen: null, toClose: 0 } };
  for (const lang of ['ko', 'en']) {
    const T = H.TEXT[lang];
    for (const html of [H.duesHtml([p], lang, '/path/app/'), H.dueHtml(p, lang)]) {
      assert.ok(html.includes(`<span class="n">${H.esc(T.today)}</span>`), html);
      assert.ok(!html.includes(`<small>${H.esc(T.toClose)}</small>`), html);
    }
  }
});

test('탭을 열어 둔 채 한국 날짜가 바뀌면 돌아왔을 때 접수 줄을 지금 날짜로 다시 그린다', async () => {
  const on = {}, one = { dataset: {}, hidden: true, innerHTML: '', getAttribute: () => '/path/app/', setAttribute() {} };
  const doc = { documentElement: { lang: 'ko' }, visibilityState: 'visible', getElementById: (id) => (id === 'sh-due' ? one : null), addEventListener: (k, f) => { on[k] = f; } };
  const base = FEED.programs[0];
  const feed = { ...FEED, programs: [{ ...base, id: 'a', rounds: [['2026-12-01', '2026-12-25']], checkedAt: '2026-12-15' }, { ...base, id: 'b', rounds: [['2026-12-01', '2026-12-31']], checkedAt: '2026-12-15' }] };
  let at = Date.parse('2026-12-25T12:00:00+09:00');
  assert.equal(await H.start({ doc, win: null, now: () => new Date(at), fetchFn: async () => ({ ok: true, json: async () => feed }) }), 'feed');
  const first = one.innerHTML;
  on.visibilitychange();
  assert.equal(one.innerHTML, first, '같은 날에는 그대로다');
  at = Date.parse('2026-12-26T09:00:00+09:00');
  on.visibilitychange();
  const want = H.dueHtml(H.pickDues(feed.programs.map((r) => H.resolve(r, 'ko')), new Date(at))[0], 'ko');
  assert.notEqual(one.innerHTML, first);
  assert.equal(one.innerHTML, want);
});

// 2026-12-25까지 이 네 쪽은 만들지 않은 기능을 2027년 2월에 연다고 적었고, 몽골어 짝은 접은 옛 신청 화면(/ub/)이었다.
// 기능을 실제로 만들어 연 뒤에만 아래 낱말을 함께 고친다.
test('유학 안내와 라이프 소개는 없는 출결, 면담, 만료 알림을 약속하지 않고, 몽골어 짝은 열려 있는 유학 안내다', () => {
  const read = (rel) => fs.readFileSync(path.join(HERE, 'public', rel, 'index.html'), 'utf8');
  const missing = /출결|멘토 면담|만료[^<.]{0,14}알림|attendance|mentor session|expir[^<.]{0,20}(?:alert|reminder)|alerts? \d+ days before/i;
  for (const rel of ['study-abroad', 'en/study-abroad', 'entertainment/life', 'en/entertainment/life']) assert.doesNotMatch(read(rel), missing, rel);
  for (const rel of ['study-abroad', 'en/study-abroad']) assert.match(read(rel), /<link rel="alternate" hreflang="mn" href="https:\/\/synk\.im\/study-abroad\/mn\/">/, rel);
  assert.match(read('study-abroad/mn'), /<html lang="mn">/);
});
