// 솔리오 「내 가게」 판(renderer/solio-shop-view.mjs). docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-2절 판 2. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { buildShop, createShopView, allShopStrings, SHOP_INFO, SHOP_GROUPS, SHOP_TEXT } from '../renderer/solio-shop-view.mjs';
import { canonFieldPaths, emptyCanon } from '../renderer/solio-design-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { planSection } from '../renderer/solio-plan-model.mjs';

/* 시각 글(clockWords)은 앱이 도는 PC의 시간대로 쓴다. 시험도 그 시간대의 벽시계로 기준을 잡아, UTC인 일꾼 서버에서도 같은 글이 나온다 */
const NOW = new Date(2026, 11, 15, 10, 0).getTime();
const canonOf = over => { const c = emptyCanon(); for (const [p, v] of Object.entries(over)) { const [s, k] = p.split('.'); c[s][k] = v; } return { state: 'ready', snap: { ok: true, canon: c, expectedVersion: 3 } }; };
const FILLED = canonOf({ 'identity.brandName': '달빛 공방', 'identity.oneLiner': '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다', 'identity.stage': 'early', 'audience.targetCustomers': '집에서 밥을 해 먹는 1인 가구', 'essence.pricing': '[확인 필요]', 'taste.visualKeywords': ['흙색', '여백'] });
const sec = (s, key) => s.secs.find(x => x.key === key);

test('정본의 칸은 네 묶음 가운데 꼭 하나에 한 번씩 든다', () => {
  const all = SHOP_INFO.flatMap(s => s.fields);
  assert.deepEqual([...all].sort(), [...canonFieldPaths()].sort());
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(SHOP_GROUPS.flatMap(g => g.keys), ['order', 'money', 'biz', ...SHOP_INFO.map(s => s.key), 'found', 'bots', 'calls', 'plan', 'hand', 'review']);
});

test('적힌 칸은 이름과 글로 서고, 빈 칸은 한 줄로 모으며, 고치기는 첫 빈 칸을 연다', () => {
  const s = buildShop({ canon: FILLED, now: NOW });
  assert.equal(s.state, 'ready');
  const work = sec(s, 'work');
  assert.deepEqual(work.rows.map(r => [r.label, r.text]), [['브랜드 이름', '달빛 공방'], ['한 줄 소개', '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다'], ['현재 단계', '초기 준비']]);
  assert.deepEqual(work.left, { label: '아직 적지 않은 칸', text: '업종, 해결하는 문제, 해법' });
  assert.deepEqual(work.act, { label: '고치기', arg: 'field:identity.industry', name: '하는 일 고치기' });
  const price = sec(s, 'price');
  assert.equal(price.say, '아직 적지 않았습니다.', '「확인 필요」 표시만 있는 칸은 적은 것으로 치지 않는다');
  assert.equal(price.left, null, '하나도 적지 않은 묶음은 빈 칸을 줄줄이 늘어놓지 않는다');
  assert.deepEqual(price.act, { label: '적기', arg: 'field:essence.products', name: '상품과 가격 적기' });
  assert.equal(sec(s, 'brand').rows[0].text, '흙색, 여백');
});

test('아무것도 적지 않은 가게의 「현재 단계」는 적은 것으로 치지 않는다', () => {
  const work = sec(buildShop({ canon: canonOf({}), now: NOW }), 'work');
  assert.deepEqual([work.say, work.rows, work.left, work.act.label, work.act.arg], ['아직 적지 않았습니다.', [], null, '적기', 'field:identity.brandName']);
  assert.deepEqual(sec(buildShop({ canon: canonOf({ 'taste.voiceTone': '짧고 정중하게' }), now: NOW }), 'work').rows.map(r => r.label), ['현재 단계'], '다른 칸을 적었으면 보인다');
});

test('다 채운 묶음의 고치기는 첫 칸을 연다', () => {
  const full = canonOf(Object.fromEntries(SHOP_INFO.find(x => x.key === 'guest').fields.map(p => [p, '적은 글'])));
  const g = sec(buildShop({ canon: full, now: NOW }), 'guest');
  assert.equal(g.left, null);
  assert.equal(g.act.arg, 'field:audience.targetCustomers');
});

test('정본을 읽는 중이거나 읽지 못하면 그 사실을 말하고, 칸을 비었다고 하지 않는다', () => {
  const wait = buildShop({ canon: { state: 'loading', snap: null }, now: NOW });
  assert.equal(wait.say, SHOP_TEXT.loading);
  assert.equal(wait.secs.some(x => SHOP_INFO.some(i => i.key === x.key)), false);
  const lost = buildShop({ canon: { state: 'failed', snap: null }, now: NOW });
  assert.equal(lost.say, SHOP_TEXT.failed);
  assert.deepEqual(lost.retry, { label: '다시 불러오기', arg: 'retry' });
  // 앞에 읽은 판이 있으면 다시 읽다 실패해도 그 판을 보인다
  assert.equal(buildShop({ canon: { ...FILLED, state: 'failed' }, now: NOW }).state, 'ready');
});

test('모은 자료는 종류마다 수를 말하고, 꺼져 있으면 켜는 길을 말한다', () => {
  const at = NOW - 2 * 36e5;
  const on = buildShop({ canon: FILLED, now: NOW, collect: { state: 'ready', snap: { ok: true, on: true, engines: [{ feature: 'contests', state: 'idle', lastDoneAt: at }, { feature: 'market-demand', state: 'blocked', reason: 'NO_COUNTRY' }] },
    feeds: { oss: { ok: true, read: { id: 'r1', fit: [{ id: 'gh:a/b', name: '도구' }, { id: 'gh:c/d', name: '도구 둘' }] } } } } });
  const f = sec(on, 'found');
  assert.deepEqual(f.rows.map(r => [r.label, r.count ?? r.text]), [['지원사업과 공모전', '아직 없음'], ['경쟁사 소식', '아직 없음'], ['시장 수요', '쉬는 중'], ['쓸 만한 오픈소스', 2]]);
  assert.equal(f.note, '오늘 오전 8:00');
  assert.deepEqual([f.act.label, f.act.arg], ['보기', 'collect']);
  const off = sec(buildShop({ canon: FILLED, now: NOW, collect: { state: 'ready', snap: { ok: true, on: false, engines: [] }, feeds: {} } }), 'found');
  assert.equal(off.say, SHOP_TEXT.foundOff);
  assert.equal(off.act.label, '열기');
  assert.equal(off.act.name, '모은 자료 열기', '보이는 글과 읽어 주는 이름이 같다(카본 판 2 C1)');
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, collect: { state: 'ready', snap: { ok: false, code: 'NOT_AVAILABLE' } } }), 'found'), undefined, '수집이 없는 판에서는 서지 않는다');
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, collect: { state: 'none' } }), 'found'), undefined);
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, collect: { state: 'failed', snap: null } }), 'found').say, SHOP_TEXT.foundFail);
});

test('가게 업무는 진행 중인 주문의 수와 업무 폴더 연결을 말하고, 열기와 새 견적을 나란히 둔다. 적은 주문이 없으면 무엇을 하는 곳인지 한 줄로 말한다', () => {
  const at = (data, state = 'ready') => sec(buildShop({ canon: FILLED, now: NOW, ops: { state, data } }), 'order');
  const busy = at({ source: '업무', orders: 3, recipes: [{ id: 'r', name: '공방 하루 마감', kinds: ['lead'] }] });
  assert.deepEqual([busy.say, busy.rows.map(r => [r.label, r.text])], ['', [['진행 중인 주문', '3건'], ['업무 폴더', '연결됨']]]);
  assert.deepEqual([busy.act.arg, busy.also.arg, busy.also.label], ['work', 'work:new', '새 견적']);
  for (const orders of [0, null, undefined, -1, 1.5, '3']) {
    const none = at({ source: '', orders, recipes: [] });
    assert.deepEqual([none.say, none.rows.map(r => r.text)], [SHOP_TEXT.orderNone, ['아직 연결하지 않음']], String(orders));
  }
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'none' } }), 'order'), undefined);
  assert.equal(at(null, 'failed').say, SHOP_TEXT.orderFail);
  // 메일로 온 문의는 견적 비서가 맡는다. 그 창을 열 수 있는 PC에서만 줄이 선다
  const mail = sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'ready', data: { source: '', orders: 2 }, mail: true } }), 'order').rows.find(r => r.k === 'mail');
  assert.deepEqual([mail.label, mail.go.arg, mail.go.name, busy.rows.some(r => r.k === 'mail')], ['메일로 온 문의', 'estimate', '견적 비서 열기', false]);
  for (const state of ['loading', 'failed']) assert.deepEqual(sec(buildShop({ canon: FILLED, now: NOW, ops: { state, data: null, mail: true } }), 'order').rows.map(r => r.go?.arg), ['estimate'], '가게 업무를 읽지 못한 날에도 견적 비서는 열 수 있다');
  // 날마다 하는 일이라 내 가게의 맨 위에 선다
  assert.equal(buildShop({ canon: FILLED, now: NOW, ops: { state: 'ready', data: { source: '', orders: 0 } } }).secs[0].key, 'order');
});

test('AI 심사는 마지막 심사의 때와 남은 일의 수를 말하고, 심사하지 않았으면 무엇을 하는 곳인지 말한다', () => {
  const r = over => sec(buildShop({ canon: FILLED, now: NOW, bizplan: over }), 'review');
  assert.equal(r(null).say, SHOP_TEXT.reviewWait);
  assert.equal(r({ ok: true }).say, SHOP_TEXT.reviewNone);
  assert.equal(r({ ok: true, busy: { stage: 'read' } }).say, SHOP_TEXT.reviewBusy);
  const done = r({ ok: true, view: { read: { status: 'ok', id: 'p1', at: NOW - 36e5 }, scores: { at: NOW - 36e5, judges: [{ id: 'opus', status: 'ok', scores: [] }] } } });
  assert.equal(done.say, SHOP_TEXT.reviewClean);
  assert.equal(done.note, '오늘 오전 9:00');
  assert.equal(r({ ok: true, notice: { code: 'JUDGES_FAILED' } }).say, SHOP_TEXT.reviewFail);
  assert.equal(r({ ok: false, code: 'STORAGE' }).say, SHOP_TEXT.reviewLost, '읽지 못한 것을 「계획서를 넣으면」이라고 하지 않는다');
  assert.equal(r({ ok: true, view: { read: { status: 'ok', id: 'p1' } } }).say, SHOP_TEXT.reviewRead);
});

test('더 손보기에는 브랜드 키트, 참고 디자인, 외부 도구가 늘 서고 두 창은 열 수 있을 때만 선다', () => {
  assert.deepEqual(buildShop({ canon: FILLED, now: NOW }).more.rows.map(r => r.key), ['design-brand', 'design-refs', 'design-mcp']);
  assert.deepEqual(buildShop({ canon: FILLED, now: NOW, can: { motif: true, export: true } }).more.rows.map(r => r.label), ['브랜드 키트', '참고 디자인', '외부 도구 연결', '내 모티프', '설정 내보내기']);
});

test('화면 글에는 가운뎃점, 줄표, 「Claude Code」가 없다', () => {
  for (const t of allShopStrings()) assert.doesNotMatch(t, /[\u00B7\u2014]|Claude\s*Code/, t);
});

/* ── 그리기 ── */
const mount = () => {
  const win = createMiniWindow(), doc = win.document, host = doc.createElement('div'), sent = [];
  doc.body.append(host);
  return { win, doc, host, sent, view: createShopView(host, a => sent.push(a), doc, { reduced: () => true }) };
};
const full = () => buildShop({ canon: FILLED, now: NOW, can: { motif: true }, ops: { state: 'ready', data: { source: '', recipes: [] } }, bizplan: { ok: true } });

test('단추는 모두 장면의 열쇠로만 서고, 누르면 그 열쇠를 보낸다', () => {
  const { host, sent, view } = mount(), s = full();
  view.render(s);
  const want = [...s.secs.flatMap(x => [x.also, x.act].filter(Boolean).map(a => a.arg)), ...s.more.rows.map(r => 'room:' + r.key)];
  const btns = [...host.querySelectorAll('[data-sh]')];
  assert.deepEqual(btns.map(b => b.dataset.sh), want);
  for (const b of btns) b.click();
  assert.deepEqual(sent, want);
  assert.deepEqual([...host.querySelectorAll('[data-sh-nav]')].map(b => b.textContent), ['가게 업무', '하는 일', '손님', '상품과 가격', '브랜드', 'AI 심사']);
});

test('같은 장면이면 다시 그리지 않고, 바뀌면 초점을 그 단추로 되돌린다', () => {
  const { doc, host, view } = mount(), s = full();
  view.render(s);
  const first = host.querySelector('[data-sec]');
  view.render(full());
  assert.ok(host.querySelector('[data-sec]') === first);
  const ops = [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'work');
  ops.focus();
  // 다른 구역만 바뀌면 이 구역은 그대로 서 있고 초점도 움직이지 않는다
  view.render({ ...s, secs: s.secs.map(x => (x.key === 'review' ? { ...x, say: '바뀜' } : x)) });
  assert.ok(doc.activeElement === ops);
  // 이 구역이 바뀌면 새로 지은 같은 단추로 되돌린다
  view.render({ ...s, secs: s.secs.map(x => (x.key === 'order' ? { ...x, say: '바뀜' } : x)) });
  assert.ok(doc.activeElement !== ops);
  assert.equal(doc.activeElement.dataset.sh, 'work');
});

test('같은 단추가 두 구역에 서도 초점은 있던 구역으로 돌아오고, 누른 단추가 바뀌면 그 구역의 첫 칸이나 단추로 간다(카본 A5)', () => {
  const { doc, host, view } = mount();
  const BOT = { ok: true, open: true, on: true, ready: true, consent: 1, place: { sido: '경기', sigungu: '수원시' }, level: 1, rows: [], lastAt: '' };
  const scene = bots => buildShop({ canon: FILLED, bots, now: NOW, can: { motif: true }, ops: { state: 'ready', data: { source: '', recipes: [] } }, bizplan: { ok: true } });
  const botsSec = () => [...host.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === 'bots');
  const btnIn = (node, arg) => [...node.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  // 가게 정보가 비면 맨 위 구역과 이 구역이 같은 「적기」를 세운다. 이 구역의 단추에 둔 초점은 이 구역으로 돌아온다
  const write = { label: '적기', arg: 'field:identity.oneLiner' };
  const twin = scene({ snap: BOT });
  twin.secs = twin.secs.map((x, i) => (i === 0 || x.key === 'bots' ? { ...x, act: write } : x));
  view.render(twin);
  btnIn(botsSec(), write.arg).focus();
  view.render({ ...twin, secs: twin.secs.map(x => (x.key === 'bots' ? { ...x, say: '바뀜' } : x)) });
  assert.ok(botsSec().contains(doc.activeElement) && doc.activeElement.dataset.sh === write.arg, '앞 구역의 같은 단추로 초점을 뺏기지 않는다');
  // 바꾸기를 누르면 그 자리에 칸이 열린다. 초점은 열린 칸의 첫 칸으로 간다
  view.render(scene({ snap: BOT }));
  btnIn(botsSec(), 'bot:open').focus();
  view.render(scene({ snap: BOT, form: { open: true } }));
  assert.equal(doc.activeElement.dataset.shField, 'bot.sido');
  // 닫기를 누르면 칸이 닫히고, 초점은 그 구역의 바꾸기로 간다
  btnIn(botsSec(), 'bot:close').focus();
  view.render(scene({ snap: BOT }));
  assert.equal(doc.activeElement.dataset.sh, 'bot:open');
  assert.ok(botsSec().contains(doc.activeElement));
});

test('봇 구역에서 저장하기, 끄기, 이대로 켜기를 눌러 하는 중이 되어도 초점은 누른 단추에 남고, 거절되면 그 단추에, 끝나 칸이 닫히면 그 구역의 첫 단추로 간다(1단계 화면 검수 F2)', () => {
  const { doc, host, sent, view } = mount();
  const BOT = { ok: true, open: true, on: true, ready: true, consent: 1, place: { sido: '경기', sigungu: '수원시' }, level: 1, rows: [], lastAt: '' }, OFF = { ...BOT, on: false };
  const scene = (snap, form = null) => buildShop({ canon: FILLED, bots: { snap, form }, now: NOW, can: { motif: true }, ops: { state: 'ready', data: { source: '', recipes: [] } }, bizplan: { ok: true } });
  const botsSec = () => [...host.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === 'bots');
  const btn = arg => [...botsSec().querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  // [누르기 전 판, 누를 단추, 끝난 뒤 판]: 저장하기는 켜 둔 채로, 끄기는 꺼진 판으로, 이대로 켜기는 켜진 판으로 끝난다
  for (const [before, arg, after] of [[BOT, 'bot:place', BOT], [BOT, 'bot:off', OFF], [OFF, 'bot:on', BOT]]) {
    view.render(scene(before, { open: true }));
    btn(arg).focus();
    view.render(scene(before, { open: true, busy: true }));
    assert.equal(doc.activeElement, btn(arg), `${arg}: 하는 중에도 누른 단추에 초점이 남는다`);
    assert.equal(btn(arg).disabled, false);
    assert.equal(btn(arg).getAttribute('aria-disabled'), 'true', `${arg}: 하는 중인 단추는 쉬는 단추로 읽힌다`);
    const n = sent.length;
    btn(arg).click();
    assert.equal(sent.length, n, `${arg}: 하는 중에는 다시 보내지 않는다`);
    // 거절되면 칸과 단추가 그대로 서고, 초점도 그 단추에 남는다
    view.render(scene(before, { open: true, fail: true, note: '잠시 뒤에 다시 해 주세요.' }));
    assert.equal(doc.activeElement, btn(arg), `${arg}: 거절 글이 서도 초점은 누른 단추에`);
    assert.equal(btn(arg).hasAttribute('aria-disabled'), false);
    btn(arg).click();
    assert.equal(sent.length, n + 1, `${arg}: 다시 누르면 보낸다`);
    // 다시 하는 중을 거쳐 끝나 칸이 닫히면 그 구역의 첫 단추(바꾸기나 켜기)로 간다
    view.render(scene(before, { open: true, busy: true }));
    view.render(scene(after));
    assert.equal(doc.activeElement.dataset.sh, 'bot:open', `${arg}: 끝나면 그 구역의 첫 단추로`);
    assert.ok(botsSec().contains(doc.activeElement));
  }
});

test('여기서 연 방에서 돌아올 단추: 눌렀던 단추이고, 칸을 채워 열쇠가 바뀌었으면 같은 묶음의 단추다', () => {
  const { view } = mount();
  view.render(full());
  assert.equal(view.target('room:design-refs').dataset.sh, 'room:design-refs');
  assert.equal(view.target('field:essence.proof').dataset.sh, 'field:essence.products');
  assert.equal(view.target('room:nope'), null);
  assert.equal(view.target(''), null);
});

test('계정이 바뀌면 앞 계정의 글이 하나도 남지 않고, 같은 장면이어도 다시 그린다', () => {
  const { host, view } = mount();
  view.render(full());
  assert.match(host.textContent, /달빛 공방/);
  view.clear();
  assert.doesNotMatch(host.textContent, /달빛 공방|고치기|열기/);
  view.render(full());
  assert.match(host.textContent, /달빛 공방/);
});

test('차례를 누르면 그 차례가 지금 자리가 된다', () => {
  const { host, sent, view } = mount();
  view.render(full());
  const on = () => [...host.querySelectorAll('[data-sh-nav][aria-current="true"]')].map(b => b.dataset.shNav);
  assert.deepEqual(on(), ['order']);
  [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'review').click();
  assert.deepEqual(on(), ['review']);
  assert.deepEqual(sent, []);
});

test('가게 업무 칸은 읽는 중과 못 읽음도 같은 이름으로 말하고, 내 가게 CSS는 상태 글 위 여백과 움직임 줄이기를 지킨다(카본 판 2 C2, C3, C4)', () => {
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'loading' } }), 'order').say, '가게 업무를 읽는 중입니다.');
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'failed' } }), 'order').say, '가게 업무를 읽지 못했습니다.');
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .sh :where(h1,h2,p,dl,dd,ul){margin:0}'), '판 안의 여백 지우기가 상태 글의 위 여백을 이기지 않는다');
  assert.ok(css.includes('#portal-entry .sh-state+.sh-act{margin-top:16px}'));
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[^}]*#portal-entry :is\(\.room-more,\.room-shop\) \.mo-row\{transition:none\}\}/);
});

test('현재 단계만 바꾼 정보도 적은 것으로 보이고, 목록 칸의 「확인 필요」 표시는 보이지 않으며, 긴 순서 이름은 칸 안에서 줄을 바꾼다(GPT 판 2 GC1, GC2, GC4, GC7)', () => {
  const work = sec(buildShop({ canon: canonOf({ 'identity.stage': 'early' }), now: NOW }), 'work');
  assert.ok(work.rows.some(r => r.k === 'identity.stage'), '단계만 바꿔도 하는 일에 선다');
  assert.equal(sec(buildShop({ canon: canonOf({}), now: NOW }), 'work').rows.length, 0, '처음 그대로면 적지 않은 것이다');
  const brand = sec(buildShop({ canon: canonOf({ 'taste.visualKeywords': ['[확인 필요]', ' 흙빛 '] }), now: NOW }), 'brand');
  assert.deepEqual(brand.rows.filter(r => r.k === 'taste.visualKeywords').map(r => r.text), ['흙빛']);
  assert.equal(sec(buildShop({ canon: canonOf({ 'taste.visualKeywords': ['[확인 필요]'] }), now: NOW }), 'brand').rows.length, 0, '표시만 있는 칸은 적은 것이 아니다');
  assert.equal(SHOP_TEXT.reviewClean, '더 고칠 곳이 없습니다.');
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-sec="order"\]\) \.sh-dl dt\{overflow-wrap:anywhere;/);
});

test('내 가게에 들어갈 때 모은 자료의 네 엔진 판은 수집기 판이 답한 뒤 한 번만 읽는다(GPT 판 2 GB2)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = src.indexOf('function shopRead() {'), body = src.slice(at, src.indexOf('\n  }\n', at));
  assert.equal(body.includes('shopFeedRead()'), false);
  assert.match(src, /if \(key === 'collect' && prog === SHOP\) shopFeedRead\(\);/);
});

test('제목과 시각은 빈칸 하나로 떨어져 읽히고, 탭을 오가 맨 위로 돌아온 판은 같은 장면이어도 차례를 다시 센다(카본 판 2 후속 C2, C3)', () => {
  const { host, view } = mount();
  const scene = { visible: true, head: { l1: '달빛 공방', l2: '가게 요약' }, nav: [{ title: '가게', items: [{ key: 'found', label: '모은 자료' }, { key: 'review', label: 'AI 심사' }] }],
    secs: [{ key: 'found', title: '모은 자료', note: '방금', rows: [], say: '', act: { label: '열기', arg: 'collect', name: '모은 자료 열기' } },
      { key: 'review', title: 'AI 심사', note: '', rows: [], say: '', act: { label: '열기', arg: 'review', name: 'AI 심사 열기' } }],
    more: { title: '더 손보기', rows: [] } };
  view.render(scene);
  assert.deepEqual([...host.querySelectorAll('h2')].map(h => h.textContent), ['모은 자료 방금', 'AI 심사'], '읽어 주는 이름이 「모은 자료방금」으로 붙지 않는다');
  const on = () => [...host.querySelectorAll('[data-sh-nav][aria-current="true"]')].map(b => b.dataset.shNav);
  [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'review').click();
  assert.deepEqual(on(), ['review']);
  // 오늘에 갔다 내 가게로 돌아오면 방이 다시 서며 스크롤이 맨 위다. 맨 위 구역이 창의 위쪽 3분의 1 안에 있다
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 600 });
  Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => 2400 });
  host.scrollTop = 0;
  host.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 600, width: 0, height: 600 });
  const tops = { found: 40, review: 900 };
  for (const s of host.querySelectorAll('[data-sec]')) s.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: tops[s.dataset.sec], right: 0, bottom: 0, width: 0, height: 0 });
  view.render(JSON.parse(JSON.stringify(scene)));
  assert.deepEqual(on(), ['found'], '같은 장면이라 다시 그리지 않아도 차례는 지금 보이는 구역이다');
  assert.equal(host.querySelectorAll('h2').length, 2, '같은 장면은 다시 그리지 않는다');
});

test('가게 업무 줄은 오른쪽 글이 길어도 이름 칸이 남고, 좁은 창에서는 그 글을 이름 아래로 내린다(판 2 최종 검수 후속 F1)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(css.includes('#portal-entry .sh-sec:is([data-sec="found"],[data-sec="order"]) .sh-dl>div{grid-template-columns:minmax(min(50%,12em),1fr) minmax(0,auto)}'), '오른쪽 칸이 글 폭까지 먼저 자라 이름 칸을 0으로 만들지 않는다');
  const narrow = css.slice(css.indexOf('@media (max-width:700px){'), css.indexOf('\n}\n', css.indexOf('@media (max-width:700px){')));
  assert.ok(narrow.includes('#portal-entry .sh-sec[data-sec="order"] .sh-dl>div{grid-template-columns:minmax(0,1fr);gap:2px}'));
  assert.ok(narrow.includes('#portal-entry .sh-sec[data-sec="order"] .sh-dl dd{text-align:left}'));
  assert.ok(css.includes('#portal-entry .sh-h small{margin-left:6px;'), '빈칸이 더해진 만큼 여백을 줄여 제목과 시각 사이가 전과 같다');
});

/* ── 요금제와 크레딧 구역(2단계 설계 10장). 장면은 solio-plan-model.mjs가 짓고, 이 화면은 자리와 초점만 맡는다 ── */
const PLAN_NOW = Date.parse('2026-12-17T10:00:00+09:00');
const PLAN_WORK = { open: true, plan: 'basic', top: 2, level: 1, use: { pct: 17 } };
const planState = () => ({
  sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: '2027-01-17', pay: 'so-' + 'd'.repeat(32) + '-1-1', nextTag: 'f'.repeat(16),
  overdue: '', next: null, late: null, busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: 'e'.repeat(16) }, forget: true, refunding: 0, checking: 0,
  credits: { left: 130, held: 0, frozen: 0, soon: { n: 100, until: '2027-01-17' }, soonBought: null, bought: [] },
  quote: { up: { won: 99000, seats: 3 }, down: null, quit: { pay: 'so-' + 'd'.repeat(32) + '-1-1', back: 12300, check: false, held: false } },
  plans: [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }],
  packs: [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 })), terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
});
/* 조종기(solio-plan-ctl.mjs)가 화면에 건네는 꼴: 장면에 돌아갈 단추(back)를 붙인 것 */
const planScene = (ui = {}, back = '') => { const s = planSection(planState(), PLAN_WORK, ui, PLAN_NOW); if (s?.card) s.card.back = back; return s; };
const ORDER = { state: 'ready', data: { source: '', recipes: [] } };

test('요금제 구역은 솔리오가 쓰는 것 묶음에서 AI 심사 앞에 서고, 다른 열쇠의 장면은 받지 않으며, 보이기는 선 구역에만 싣는다', () => {
  const s = buildShop({ canon: FILLED, now: NOW, ops: ORDER, plan: planScene(), reveal: { key: 'plan', seq: 1, at: 5 } });
  const keys = s.secs.map(x => x.key);
  assert.ok(keys.includes('plan') && keys.indexOf('plan') < keys.indexOf('review'), keys.join());
  assert.deepEqual(s.nav.find(g => g.title === '솔리오가 쓰는 것').items.map(i => i.key).slice(0, 2), ['plan', 'review']);
  assert.deepEqual(s.reveal, { key: 'plan', seq: 1 }, '시각 같은 조종기의 칸은 싣지 않는다');
  const other = buildShop({ canon: FILLED, now: NOW, plan: { ...planScene(), key: 'bots' }, reveal: { key: 'plan', seq: 2 } });
  assert.equal(other.secs.some(x => x.title === planScene().title), false);
  assert.equal(other.reveal, null, '서지 않은 구역은 올려 보일 수 없다');
  assert.equal(buildShop({ canon: FILLED, now: NOW, plan: planScene(), reveal: { key: 'plan', seq: 1.5 } }).reveal, null);
});

test('요금제 카드는 그 구역 안에 서고, 카드의 단추도 이 화면의 누름 길로 열쇠를 보낸다', () => {
  const { host, sent, view } = mount();
  view.render(buildShop({ canon: FILLED, now: NOW, plan: planScene({ open: true }) }));
  const own = [...host.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === 'plan');
  assert.ok(own?.querySelector('.sh-plan'), '카드는 요금제 구역 안');
  assert.equal(host.querySelectorAll('.sh-plan').length, 1);
  const args = [...own.querySelectorAll('[data-sh]')].map(b => b.dataset.sh);
  assert.ok(args.includes('plan:fold') && args.includes('plan:up') && args.includes('plan:terms'), args.join());
  [...own.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'plan:up').click();
  assert.deepEqual(sent, ['plan:up']);
});

test('요금제 구역의 초점: 누른 단추가 사라지면 묻는 글로, 확인 단추가 쉬면 묻는 글에 머물고, 묻기를 거두면 불렀던 단추로 돌아간다', () => {
  const { doc, host, view } = mount();
  const shop = (ui, back) => buildShop({ canon: FILLED, now: NOW, plan: planScene({ open: true, ...ui }, back) });
  const btn = arg => [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  view.render(shop({}, ''));
  btn('plan:up').focus();
  view.render(shop({ ask: 'plan:up' }, 'plan:up'));
  assert.equal(doc.activeElement?.id, 'orb-shop-plan-ask');
  btn('plan:confirm').focus();
  view.render(shop({ ask: 'plan:up', busy: true }, 'plan:up'));
  assert.equal(btn('plan:confirm').disabled, true);
  assert.equal(doc.activeElement?.id, 'orb-shop-plan-ask', '쉬는 단추에 초점을 두지 않는다');
  view.render(shop({}, 'plan:up'));
  assert.equal(doc.activeElement?.dataset?.sh, 'plan:up');
  // 차례에 있던 초점은 요금제 구역이 정한 자리를 따라가지 않고 차례의 같은 줄에 남는다(차례는 그릴 때마다 새로 선다)
  const key = host.querySelector('[data-sh-nav]').dataset.shNav;
  host.querySelector('[data-sh-nav]').focus();
  view.render(shop({ fail: '잠시 뒤에 다시 해 주세요.' }, 'plan:up'));
  assert.equal(doc.activeElement?.dataset?.shNav, key);
  // [1218 화면 GA13 카본 A4] 누른 단추가 그대로 서 있어도 새로 선 실패 알림이 초점을 받는다(약관을 열지 못함, 예약 취소가 거절됨)
  btn('plan:up').focus();
  view.render(shop({ fail: '결제사가 답하지 않았습니다.' }, 'plan:up'));
  assert.equal(doc.activeElement?.getAttribute('role'), 'alert');
  // 앞서 서 있던 알림이 그대로면 단추에 둔 초점을 그대로 둔다
  btn('plan:up').focus();
  view.render(shop({ fail: '결제사가 답하지 않았습니다.' }, 'plan:up'));
  assert.equal(doc.activeElement?.dataset?.sh, 'plan:up');
  assert.ok([...host.querySelectorAll('p')].some(p => p.getAttribute('role') === 'alert'));
  // 묻는 글에서 확인한 일이 실패해 묻기가 거두어지면 실패 글로 간다
  view.render(shop({ ask: 'plan:up' }, 'plan:up'));
  assert.equal(doc.activeElement?.id, 'orb-shop-plan-ask');
  view.render(shop({ fail: '결제사가 답하지 않았습니다. 잠시 뒤에 다시 해 주세요.' }, 'plan:up'));
  assert.equal(doc.activeElement?.getAttribute('role'), 'alert');
});

test('다른 자리에서 「내 가게에서 보기」로 오면 그 구역을 한 번만 맨 위로 올리고 차례를 그 구역에 둔다', () => {
  const { host, view } = mount();
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pi = own('scrollIntoView'), pr = own('getBoundingClientRect'), into = pi.scrollIntoView, rect = pr.getBoundingClientRect, hits = [], pushed = [];
  // scrollIntoView는 방을 감싼 바깥 틀까지 굴려 제목줄을 밀어 올린다. 쓰지 않고 방 하나만 그 구역의 자리로 옮긴다
  pi.scrollIntoView = function () { pushed.push(this.dataset?.sec || this.localName); };
  pr.getBoundingClientRect = function () { const top = this.dataset?.sec === 'plan' ? 640 : 0; return { x: 0, y: top, left: 0, top, right: 0, bottom: top, width: 0, height: 0 }; };
  host.scrollTo = o => { hits.push([o?.top, o?.behavior]); };
  try {
    view.render(buildShop({ canon: FILLED, now: NOW, ops: ORDER, plan: planScene({ open: true }), reveal: { key: 'plan', seq: 1 } }));
    assert.deepEqual(hits, [[640, 'auto']]);
    assert.deepEqual(pushed, []);
    assert.equal(host.querySelector('[aria-current]')?.dataset.shNav, 'plan');
    view.render(buildShop({ canon: FILLED, now: NOW, ops: ORDER, plan: planScene({ open: true }, 'plan:up'), reveal: { key: 'plan', seq: 1 } }));
    assert.equal(hits.length, 1, '같은 회차는 다시 올리지 않는다');
    view.render(buildShop({ canon: FILLED, now: NOW, ops: ORDER, plan: planScene({ open: true }), reveal: { key: 'plan', seq: 2 } }));
    assert.equal(hits.length, 2);
  } finally { pi.scrollIntoView = into; pr.getBoundingClientRect = rect; delete host.scrollTo; }
});

test('지원사업 찾기 구역의 줄 끝 단추: 찾는 때는 사무실 기획 봇으로, 켜 둔 채 가게 정보가 비면 적는 칸으로 가고, 바꾸기 단추도 함께 선다(사무실 설계 6-2절, 1단계 화면 검수 F4)', () => {
  const { host, sent, view } = mount();
  const BOT = { ok: true, open: true, on: true, ready: true, consent: 1, place: { sido: '경기', sigungu: '수원시' }, level: 1, rows: [], lastAt: '' };
  const scene = snap => buildShop({ canon: FILLED, bots: { snap }, now: NOW, can: { motif: true }, ops: { state: 'ready', data: { source: '', recipes: [] } }, bizplan: { ok: true } });
  const botsSec = () => [...host.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === 'bots');
  view.render(scene(BOT));
  let links = [...botsSec().querySelectorAll('.sh-lnk')];
  assert.deepEqual(links.map(b => [b.dataset.sh, b.textContent, b.getAttribute('aria-label')]), [['office:grant', '사무실에서 바꾸기', '찾는 때를 사무실에서 바꾸기']]);
  links[0].click();
  assert.equal(sent.at(-1), 'office:grant');
  view.render(scene({ ...BOT, ready: false }));
  links = [...botsSec().querySelectorAll('.sh-lnk')];
  assert.deepEqual(links.map(b => [b.dataset.sh, b.textContent]), [['field:identity.oneLiner', '적기']]);
  assert.equal(botsSec().querySelector('.sh-act').dataset.sh, 'bot:open', '끄려면 바꾸기 칸을 연다');
  links[0].click();
  assert.equal(sent.at(-1), 'field:identity.oneLiner');
});

test('[1218 화면 GA12 카본 A1] 요금제 구역에 접기 단추가 없으면(판매가 닫힌 독자 특전) 그 구역의 제목이 초점을 받는다', () => {
  const { doc, view } = mount();
  const reader = planSection({ sell: false, bought: false, plan: 'basic', from: 'reader', readerUntil: '2026-12-19' }, null, { open: true }, PLAN_NOW);
  assert.equal(reader.act, null, '접기가 없는 구역');
  view.render(buildShop({ canon: FILLED, now: NOW, plan: reader }));
  const t = view.target('plan:fold');
  assert.equal(t?.id, 'orb-shop-plan');
  assert.equal(t.tabIndex, -1);
  t.focus();
  assert.equal(doc.activeElement, t);
  assert.equal(view.target('room:nope'), null);
});

test('[1218 화면 Fable F2] 초점을 옮긴 실패 글이나 묻는 글이 방 밖이면 방 하나만 굴려 보이게 하고, 이미 보이면 굴리지 않는다', () => {
  const { doc, host, view } = mount();
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pr = own('getBoundingClientRect'), rect = pr.getBoundingClientRect, hits = [];
  // 방의 높이 400. 묻는 글은 방 안의 100에 120 높이로, 실패 글은 600에 40 높이로 선다(낮은 창에서 카드 맨 아래가 가려진 꼴)
  const at = el => (el === host ? [0, 400] : el.id === 'orb-shop-plan-ask' ? [100 - host.scrollTop, 120] : el.getAttribute?.('role') === 'alert' ? [600 - host.scrollTop, 40] : [0, 0]);
  pr.getBoundingClientRect = function () { const [top, height] = at(this); return { x: 0, y: top, left: 0, top, right: 0, bottom: top + height, width: 0, height }; };
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 400 });
  host.scrollTo = o => { hits.push([o?.top, o?.behavior]); host.scrollTop = o.top; };
  const shop = (ui, back) => buildShop({ canon: FILLED, now: NOW, plan: planScene({ open: true, ...ui }, back) });
  const btn = arg => [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  try {
    view.render(shop({}, ''));
    btn('plan:up').focus();
    view.render(shop({ fail: '결제사가 답하지 않았습니다.' }, 'plan:up'));
    assert.equal(doc.activeElement?.getAttribute('role'), 'alert');
    assert.deepEqual(hits, [[256, 'auto']], '실패 글의 아래가 방의 아래 여백 안으로 들어온다');
    btn('plan:up').focus();
    view.render(shop({ ask: 'plan:up' }, 'plan:up'));
    assert.equal(doc.activeElement?.id, 'orb-shop-plan-ask');
    assert.deepEqual(hits.at(-1), [84, 'auto'], '위로 벗어난 묻는 글은 그 위가 보이게 올린다');
    btn('plan:confirm').focus();
    view.render(shop({ ask: 'plan:up', busy: true }, 'plan:up'));
    assert.equal(doc.activeElement?.id, 'orb-shop-plan-ask');
    assert.equal(hits.length, 2, '이미 보이는 칸으로 초점이 가면 굴리지 않는다');
  } finally { pr.getBoundingClientRect = rect; delete host.scrollTo; }
});

test('[1218 화면 Fable 판 2 F2 후속] 초점을 둔 채 방을 굴려 다른 구역을 읽는 동안 그 구역이 다시 지어지면 읽던 자리를 지키고, 새로 선 실패 글만 보이게 한다', () => {
  const { doc, host, view } = mount();
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pr = own('getBoundingClientRect'), rect = pr.getBoundingClientRect, hits = [];
  // 방의 높이 400. 방 안의 자리로 「올리기」 단추는 100에, 실패 글은 160에 선다. 차례는 방에 붙어 서되 낮은 창이라 아래 칸이 방 밖(500)에 걸린다
  const at = el => (el === host ? [0, 400] : el.dataset?.shNav ? [500, 34] : el.getAttribute?.('role') === 'alert' ? [160 - host.scrollTop, 40] : el.dataset?.sh === 'plan:up' ? [100 - host.scrollTop, 36] : [0, 0]);
  pr.getBoundingClientRect = function () { const [top, height] = at(this); return { x: 0, y: top, left: 0, top, right: 0, bottom: top + height, width: 0, height }; };
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 400 });
  host.scrollTo = o => { hits.push([o?.top, o?.behavior]); host.scrollTop = o.top; };
  // 남은 크레딧이 바뀌어 요금제 구역만 다시 지어지는 장면(봇이 크레딧을 쓰거나 상태를 다시 읽은 때)
  const shop = (left, ui = {}) => { const st = planState(); st.credits.left = left; return buildShop({ canon: FILLED, now: NOW, plan: planSection(st, PLAN_WORK, { open: true, ...ui }, PLAN_NOW) }); };
  const btn = arg => [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  const sec = () => [...host.querySelectorAll('[data-sec]')].find(s => s.dataset.sec === 'plan');
  const fail = '결제사가 답하지 않았습니다.';
  try {
    view.render(shop(130));
    btn('plan:up').focus();
    host.scrollTop = 800;
    const before = sec();
    view.render(shop(120));
    assert.notEqual(sec(), before, '요금제 구역이 다시 지어졌다');
    assert.equal(doc.activeElement?.dataset.sh, 'plan:up', '초점은 다시 지은 같은 단추로 돌아간다');
    assert.deepEqual(hits, [], '읽던 자리를 단추 쪽으로 끌고 가지 않는다');
    assert.equal(host.scrollTop, 800);
    view.render(shop(120, { fail }));
    assert.equal(doc.activeElement?.getAttribute('role'), 'alert');
    assert.deepEqual(hits, [[144, 'auto']], '새로 선 실패 글은 보던 자리가 아니어도 보이게 한다');
    host.scrollTop = 800;
    view.render(shop(115, { fail }));
    assert.equal(doc.activeElement?.getAttribute('role'), 'alert', '앞서 선 실패 글로 초점이 돌아간다');
    assert.equal(hits.length, 1, '앞서 서 있던 실패 글로는 방을 다시 끌고 가지 않는다');
    [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'plan').focus();
    host.scrollTop = 300;
    view.render(shop(110));
    assert.equal(doc.activeElement?.dataset.shNav, 'plan', '초점은 차례의 같은 칸으로 돌아간다');
    assert.equal(hits.length, 1, '방 밖에 걸린 차례 칸에 둔 초점으로는 방을 굴리지 않는다');
  } finally { pr.getBoundingClientRect = rect; delete host.scrollTo; }
});

test('[1218 화면 Fable F3] 「내 가게에서 보기」로 올리거나 차례를 눌러 올린 짧은 구역은 맨 위까지 오르지 못해도, 방을 굴리기 전까지 차례에 남는다', () => {
  const { win, host, view } = mount();
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pr = own('getBoundingClientRect'), rect = pr.getBoundingClientRect;
  // 구역마다 높이 200, 방의 높이 900. 위의 칸이 more만큼 자라면 모든 구역이 그만큼 내려간다
  let more = 0;
  const secs = () => [...host.querySelectorAll('[data-sec]')];
  pr.getBoundingClientRect = function () {
    const i = secs().indexOf(this), top = i < 0 ? 0 : more + i * 200 - host.scrollTop, height = i < 0 ? 900 : 200;
    return { x: 0, y: top, left: 0, top, right: 0, bottom: top + height, width: 0, height };
  };
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 900 });
  Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => more + secs().length * 200 });
  host.scrollTo = o => { host.scrollTop = Math.max(0, Math.min(o.top, host.scrollHeight - host.clientHeight)); };
  const on = () => [...host.querySelectorAll('[data-sh-nav][aria-current="true"]')].map(b => b.dataset.shNav);
  const scroll = () => host.dispatchEvent(new win.window.Event('scroll'));
  const shop = reveal => buildShop({ canon: FILLED, now: NOW, ops: ORDER, bizplan: { ok: true }, plan: planScene({}), reveal });
  try {
    view.render(shop(null));
    const keys = secs().map(s => s.dataset.sec), n = keys.length, p = keys.indexOf('plan');
    assert.ok(n >= 5 && p * 200 > n * 200 - 900, '요금제 구역은 방의 끝 가까이에 있어 맨 위까지 오르지 못한다');
    view.render(shop({ key: 'plan', seq: 1 }));
    assert.equal(host.scrollTop, n * 200 - 900, '방은 끝에서 멈춘다');
    assert.deepEqual(on(), ['plan'], '끝까지 내려갔다고 마지막 차례로 넘어가지 않는다');
    scroll();
    assert.deepEqual(on(), ['plan'], '방이 그 자리에 있는 동안은 다시 세도 그대로다');
    // 사람이 방을 굴리면 다시 센다
    host.scrollTop = 0;
    scroll();
    assert.deepEqual(on(), [keys[1]]);
    // 차례를 눌러 올려도 같다(줄인 움직임이라 기다리는 시간이 없다)
    [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'plan').click();
    scroll();
    assert.deepEqual(on(), ['plan']);
    // 방은 그대로인데 위의 칸이 자라 구역이 내려갔으면 지금 보이는 구역으로 다시 센다(GPT 판 2 GC5)
    more = 400;
    view.render(shop({ key: 'plan', seq: 1 }));
    assert.deepEqual(on(), [keys[n - 5]]);
  } finally { pr.getBoundingClientRect = rect; delete host.scrollTo; }
});

test('[1218 화면 Fable F3] 계정이 바뀌어 비우면 붙잡은 차례도 놓는다(방이 굴러가지 않는 짧은 판이어도)', () => {
  const { win, host, view } = mount();
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pr = own('getBoundingClientRect'), rect = pr.getBoundingClientRect;
  // 구역마다 높이 200. 방은 모든 구역이 들어갈 만큼 높아 굴러가지 않는다
  let room = 0;
  const secs = () => [...host.querySelectorAll('[data-sec]')];
  pr.getBoundingClientRect = function () {
    const i = secs().indexOf(this), top = i < 0 ? 0 : i * 200 - host.scrollTop, height = i < 0 ? room : 200;
    return { x: 0, y: top, left: 0, top, right: 0, bottom: top + height, width: 0, height };
  };
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => room });
  Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => secs().length * 200 });
  host.scrollTo = o => { host.scrollTop = Math.max(0, Math.min(o.top, host.scrollHeight - host.clientHeight)); };
  const on = () => [...host.querySelectorAll('[data-sh-nav][aria-current="true"]')].map(b => b.dataset.shNav);
  const scroll = () => host.dispatchEvent(new win.window.Event('scroll'));
  const shop = () => buildShop({ canon: FILLED, now: NOW, ops: ORDER, bizplan: { ok: true }, plan: planScene({}), reveal: null });
  try {
    view.render(shop());
    room = secs().length * 200 + 100;
    scroll();
    const counted = on()[0];
    assert.ok(counted && counted !== 'plan', '셈으로는 요금제가 아닌 구역이 굵다');
    [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'plan').click();
    scroll();
    assert.deepEqual(on(), ['plan'], '방이 굴러가지 않아도 누른 차례가 남는다');
    view.clear();
    view.render(shop());
    assert.deepEqual(on(), [counted], '다른 계정의 판에는 앞에서 붙잡은 차례가 남지 않는다');
  } finally { pr.getBoundingClientRect = rect; delete host.scrollTo; }
});

test('[1218 화면 Fable F3] 차례를 눌러 부드럽게 구르는 동안은 정해 둔 시간이 지나도 다시 세지 않고, 굴림이 끝났다는 알림(scrollend)에 한 번 센다', () => {
  const win = createMiniWindow(), doc = win.document, host = doc.createElement('div');
  doc.body.append(host);
  // 실제 창처럼 굴림의 끝을 알려 주는 방이다
  host.onscrollend = null;
  const view = createShopView(host, () => {}, doc, { reduced: () => false });
  const own = name => { let p = host; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p); return p; };
  const pr = own('getBoundingClientRect'), rect = pr.getBoundingClientRect;
  // 구역마다 높이 200, 방의 높이 900
  const secs = () => [...host.querySelectorAll('[data-sec]')];
  pr.getBoundingClientRect = function () {
    const i = secs().indexOf(this), top = i < 0 ? 0 : i * 200 - host.scrollTop, height = i < 0 ? 900 : 200;
    return { x: 0, y: top, left: 0, top, right: 0, bottom: top + height, width: 0, height };
  };
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => 900 });
  Object.defineProperty(host, 'scrollHeight', { configurable: true, get: () => secs().length * 200 });
  // 부드러운 굴림은 바로 옮기지 않는다. 받은 목표만 적어 두고, 시험이 방을 조금씩 옮긴다
  const goals = [];
  host.scrollTo = o => { goals.push(o); };
  const on = () => [...host.querySelectorAll('[data-sh-nav][aria-current="true"]')].map(b => b.dataset.shNav);
  const scroll = () => host.dispatchEvent(new win.window.Event('scroll'));
  const ended = () => host.dispatchEvent(new win.window.Event('scrollend'));
  const press = key => [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === key).click();
  // 정해 둔 시간에 다시 세는 시계는 시험이 손으로 돌린다
  const timers = [];
  doc.defaultView.setTimeout = (fn, ms) => timers.push({ fn, ms, off: false });
  doc.defaultView.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].off = true; };
  const real = Date.now;
  let later = 0;
  Date.now = () => real() + later;
  try {
    view.render(buildShop({ canon: FILLED, now: NOW, ops: ORDER, bizplan: { ok: true }, plan: planScene({}), reveal: null }));
    const keys = secs().map(s => s.dataset.sec), n = keys.length, stop = n * 200 - 900;
    assert.ok(n >= 6, '구역이 여섯 이상이라 방을 200 내려도 끝에 닿지 않는다');
    press('plan');
    assert.equal(goals.at(-1)?.behavior, 'smooth');
    assert.deepEqual(on(), ['plan']);
    // 누르기 전에 시작한 굴림의 끝 알림이 누른 뒤에 늦게 와도(방은 아직 움직이지 않았다) 이번 굴림의 끝으로 치지 않는다
    scroll();
    ended();
    assert.deepEqual(on(), ['plan'], '누르기 전 굴림의 늦은 끝 알림은 넘긴다');
    // 굴림이 반쯤 왔을 때 정해 둔 시간(0.7초)이 지나도, 아직 구르는 중이면 다시 세지 않는다
    host.scrollTop = Math.round(stop / 2);
    later = 1000;
    scroll();
    assert.deepEqual(on(), ['plan'], '구르는 중에는 그대로다');
    // 다 굴러 방의 끝에서 멈췄다는 알림이 오면 한 번 센다. 짧은 구역이라 맨 위까지 오르지 못했어도 누른 차례가 남는다
    host.scrollTop = stop;
    scroll();
    ended();
    assert.deepEqual(on(), ['plan'], '끝까지 내려가도 누른 차례가 남는다');
    // 그 뒤 사람이 굴리면 다시 센다
    host.scrollTop = 0;
    scroll();
    assert.deepEqual(on(), [keys[1]]);
    // 구르는 사이 사람이 다른 자리로 옮겼으면 굴림이 끝날 때 그 자리로 센다(GPT 판 2 GC6)
    press('plan');
    later = 1200;
    host.scrollTop = 50;
    scroll();
    assert.deepEqual(on(), ['plan'], '구르는 동안은 세지 않는다');
    ended();
    assert.deepEqual(on(), [keys[1]], '끝나면 지금 자리로 센다');
    // 누른 뒤 방이 실제로 구르다가 사람이 누른 자리로 되돌려 놓고 멈추면, 그때 온 끝 알림은 이번 굴림의 끝이다.
    // 늦은 알림으로 넘기면 맨 위를 보는데 정해 둔 시간(3초)까지 요금제가 굵게 남는다(화면 GPT 판 3 GA1)
    host.scrollTop = 0;
    scroll();
    assert.deepEqual(on(), [keys[1]]);
    press('plan');
    assert.deepEqual(on(), ['plan']);
    host.scrollTop = 200;
    scroll();
    assert.deepEqual(on(), ['plan'], '구르는 동안은 세지 않는다');
    host.scrollTop = 0;
    scroll();
    ended();
    assert.deepEqual(on(), [keys[1]], '누른 자리로 돌아와 멈추면 정해 둔 시간을 기다리지 않고 지금 자리로 센다');
    // 구르는 사이 다른 차례를 누르면 새 누름은 처음부터 잰다. 새 누름 뒤 방이 움직이기 전에 온 앞 굴림의 끝 알림은 넘긴다
    press('plan');
    host.scrollTop = 200;
    scroll();
    press(keys[3]);
    const third = Math.min(goals.at(-1).top, stop);
    assert.deepEqual(on(), [keys[3]]);
    scroll();
    ended();
    assert.deepEqual(on(), [keys[3]], '새 누름에서는 앞 누름의 움직임을 이어 세지 않는다');
    host.scrollTop = third;
    scroll();
    ended();
    assert.deepEqual(on(), [keys[3]], '누른 구역까지 굴러 멈추면 누른 차례가 남는다');
    // 이미 그 자리에 있는 구역을 누르면 구를 일이 없으니 기다리지 않는다. 곧바로 굴리면 바로 다시 센다
    host.scrollTop = 0;
    scroll();
    press(keys[0]);
    assert.deepEqual(on(), [keys[0]]);
    host.scrollTop = 200;
    scroll();
    assert.deepEqual(on(), [keys[2]], '구를 일이 없던 누름은 다음 굴림을 막지 않는다');
    // 굴림이 끝내 움직이지 않으면(끊겼다) 정해 둔 시간 뒤에 지금 자리로 센다. 늦은 알림을 넘기는 잣대는 이때 쓰지 않는다
    host.scrollTop = 0;
    scroll();
    press('plan');
    assert.deepEqual(on(), ['plan']);
    const t = timers.filter(x => !x.off).at(-1);
    assert.ok(t && t.ms >= 700, '정해 둔 시간에 다시 세는 시계가 있다');
    later = 60000;
    t.fn();
    assert.deepEqual(on(), [keys[1]], '움직이지 않은 채 시간이 지나면 지금 자리로 센다');
  } finally { Date.now = real; view.dispose(); pr.getBoundingClientRect = rect; }
});

test('가게 돈: 매출 관리를 열 수 있는 계정에서만 서고, 눌러서 바로 그 창을 연다', () => {
  const of = revenue => sec(buildShop({ canon: FILLED, now: NOW, can: { revenue } }), 'money');
  assert.equal(of(false), undefined);
  const m = of(true);
  assert.deepEqual([m.title, m.act.arg, m.act.label, m.act.name, m.also], ['가게 돈', 'revenue', '열기', '매출 관리 열기', undefined]);
  // 날마다 하는 일이라 가게 업무 바로 다음, 내 가게 정보보다 앞에 선다
  assert.deepEqual(buildShop({ canon: FILLED, now: NOW, can: { revenue: true }, ops: { state: 'ready', data: { source: '', recipes: [] } } }).secs.slice(0, 3).map(x => x.key), ['order', 'money', SHOP_INFO[0].key]);
});

test('가게 돈: 장부가 서면 그 구역에 매출 관리를 나란히 두고, 하나만 있는 계정에서는 그것만 선다', () => {
  const tax = [{ key: 'money', title: '가게 돈', rows: [{ k: 'left', label: '남은 돈', text: '1원' }], say: '', act: { label: '장부 열기', arg: 'room:ledger', name: '장부 열기' } }, { key: 'biz', title: '사업자', rows: [], say: '', act: null }];
  const at = (t, revenue) => { const s = buildShop({ canon: FILLED, now: NOW, tax: t, can: { revenue } }), m = sec(s, 'money'); return [m ? [m.act.arg, m.also?.arg || '', m.rows.length] : null, !!sec(s, 'biz')]; };
  assert.deepEqual(at(tax, true), [['room:ledger', 'revenue', 1], true]);
  assert.deepEqual(at(tax, false), [['room:ledger', '', 1], true]);
  assert.deepEqual(at(null, true), [['revenue', '', 0], false]);
  assert.deepEqual(at(null, false), [null, false]);
  assert.deepEqual(buildShop({ canon: FILLED, now: NOW, tax, can: { revenue: true } }).secs.filter(s => s.key === 'money').length, 1, '같은 이름의 구역이 둘 서지 않는다');
});

/* 가게 돈의 첫 두 줄. 주문 쪽 값은 본체 purse(tests/solio-daily-step.test.cjs)가, 매출 쪽 값은 revenue-today.cjs의 due가 낸 꼴이다 */
const purse = (owed = {}, cash = null, orders = 3) => ({ state: 'ready', data: { asOf: '2026-12-15', source: '자료', money: { owed: { count: 0, sum: 0, blank: 0, id: '', ...owed }, cash, orders } } });
const dueOf = (over = {}) => ({ ref: 'A1', currency: 'KRW', amount: '450000', due: '2026-12-15', late: false, days: 0, ...over });
const rev = (snap, state = 'ready') => ({ state, snap });
const TAX = { key: 'money', title: '가게 돈', rows: [{ k: 'left', label: '남은 돈', text: '1원' }], say: '', act: { label: '장부 열기', arg: 'room:ledger', name: '장부 열기' } };
const moneyOf = o => sec(buildShop({ canon: FILLED, now: NOW, tax: [TAX], can: { revenue: true }, ...o }), 'money');
const textOf = (o, k = 'owed') => moneyOf(o).rows.find(r => r.k === k)?.text;

test('가게 돈: 지금 받을 돈은 주문과 매출 관리를 더하지 않고 나눠 말하고, 받을 날이 된 것만 센다', () => {
  const m = moneyOf({ ops: purse({ count: 2, sum: 72000, id: 'o7' }), money: rev({ ok: true, due: [dueOf(), dueOf({ ref: 'A2', amount: '50000', late: true, days: 3 }), dueOf({ ref: 'A3', days: -2 })], dueMore: 0 }) });
  assert.deepEqual(m.rows.map(r => [r.k, r.label, r.text]), [['owed', '지금 받을 돈', '주문 2건 72,000원, 매출 관리 2건 500,000원'], ['cash', '예상 잔액', SHOP_TEXT.cashNone], ['left', '남은 돈', '1원']]);
  assert.deepEqual(m.rows[0].go, { label: '주문 보기', arg: 'work:owed', name: '지금 받을 돈 주문 보기' });
  assert.deepEqual([m.act.arg, m.also.arg], ['room:ledger', 'revenue'], '장부와 매출 관리를 여는 단추는 그대로다');
  // 매출 관리에만 있으면 구역 머리의 단추가 그 창을 여니 줄에는 단추를 또 두지 않는다
  const only = moneyOf({ ops: { state: 'none' }, money: rev({ ok: true, due: [dueOf()], dueMore: 0 }) });
  assert.deepEqual([only.rows[0].text, only.rows[0].go, only.rows.some(r => r.k === 'cash')], ['매출 관리 1건 450,000원', undefined, false]);
  // 외화가 섞였거나 먼저 확인할 거래가 있거나 판에 다 싣지 못했으면 금액을 말하지 않는다
  for (const [due, more, say] of [[[dueOf(), dueOf({ currency: 'USD', amount: '30' })], 0, '매출 관리 2건'], [[dueOf({ doubt: 'twin' })], 0, '매출 관리 1건'], [[dueOf({ late: true, days: 1 })], 4, '매출 관리 1건 이상'], [[dueOf({ late: true, days: 1 }), dueOf({ days: -1 })], 4, '매출 관리 1건 450,000원']])
    assert.equal(textOf({ ops: { state: 'none' }, money: rev({ ok: true, due, dueMore: more }) }), say);
  assert.equal(textOf({ ops: purse({ count: 1, sum: 30000, blank: 2, id: 'o1' }), money: rev(null, 'none') }), '주문 1건 30,000원, 받은 돈을 적지 않은 주문 2건');
  // 받을 것이 없으면 없다고 하고, 적은 주문도 없으면 줄을 세우지 않는다
  const none = moneyOf({ ops: purse(), money: rev({ ok: true, due: [], dueMore: 0 }) }).rows[0];
  assert.deepEqual([none.text, none.dim, none.go], ['없음', true, undefined]);
  assert.deepEqual(moneyOf({ ops: purse({}, null, 0), money: rev({ ok: true, due: [], dueMore: 0 }) }).rows.map(r => r.k), ['left']);
  for (const ops of [undefined, { state: 'none' }, { state: 'loading', data: null }, { state: 'failed', data: null }, { state: 'ready', data: { source: '' } }]) for (const money of [rev(null, 'none'), rev(null, 'loading'), null]) assert.deepEqual(moneyOf({ ops, money }).rows.map(r => r.k), ['left'], '읽지 못한 판의 값을 지어내지 않는다');
});

test('가게 돈: 매출 관리나 주문을 덜 읽었으면 받을 돈이 없다고 하지 않고, 덜 읽은 곳의 이름을 댄다', () => {
  const files = rev({ ok: true, today: '2026-12-15', broken: false, unread: ['견적.xlsx', '입금.xlsx'], unreadCount: 2, due: [], dueMore: 0 }), late = rev({ ok: true, due: [dueOf()], dueMore: 0 }), one = purse({ count: 1, sum: 30000, id: 'o1' });
  for (const [ops, money, text, dim] of [
    [purse(), rev(null, 'loading'), '주문에는 없음. 매출 관리는 읽는 중입니다.', true], [purse(), rev(null, 'failed'), '주문에는 없음. 매출 관리는 읽지 못했습니다.', false], [purse(), files, '주문에는 없음. 매출 관리에 읽지 못한 파일이 2개 있습니다.', false],
    [one, rev(null, 'loading'), '주문 1건 30,000원. 매출 관리는 읽는 중입니다.', false], [one, rev(null, 'failed'), '주문 1건 30,000원. 매출 관리는 읽지 못했습니다.', false], [one, files, '주문 1건 30,000원. 매출 관리에 읽지 못한 파일이 2개 있습니다.', false],
    [{ state: 'failed', data: null }, late, '매출 관리 1건 450,000원. 주문은 읽지 못했습니다.', false], [{ state: 'ready', data: { source: '', money: null } }, late, '매출 관리 1건 450,000원. 주문은 읽지 못했습니다.', false], [{ state: 'loading', data: null }, late, '매출 관리 1건 450,000원. 주문은 읽는 중입니다.', false],
    [{ state: 'none' }, rev(null, 'failed'), '매출 관리는 읽지 못했습니다.', false], [purse(), rev(null, 'none'), '없음', true], [purse(), rev({ ok: true, broken: true, due: [], dueMore: 0 }, 'partial'), '없음', true], [purse(), rev({ ok: true, broken: true, due: [dueOf()], dueMore: 0 }, 'partial'), '매출 관리 1건 450,000원', false],
  ]) { const r = moneyOf({ ops, money }).rows[0]; assert.deepEqual([r.k, r.text, !!r.dim], ['owed', text, dim], text); }
});

test('가게 돈: 받을 돈을 다 받고 돌아와 「주문 보기」가 사라졌으면 초점은 그 구역의 제목으로 간다', () => {
  const { doc, view } = mount();
  view.render(buildShop({ canon: FILLED, now: NOW, tax: [TAX], ops: purse({ count: 1, sum: 30000, id: 'o1' }) }));
  assert.equal(view.target('work:owed')?.dataset.sh, 'work:owed');
  view.render(buildShop({ canon: FILLED, now: NOW, tax: [TAX], ops: purse() }));
  const h = view.target('work:owed');
  assert.deepEqual([h?.id, h?.textContent, h?.tabIndex], ['orb-shop-money', '가게 돈', -1]);
  h.focus();
  assert.ok(doc.activeElement === h);
  assert.equal(view.target('work:cash')?.dataset.sh, 'work:cash', '남아 있는 단추면 그 단추다');
});

test('가게 돈: 예상 잔액은 모자라는 날을 먼저, 그다음 적을 지난 일정을, 아니면 마지막 날의 잔액을 말한다', () => {
  const cash = (over = {}) => textOf({ ops: purse({}, { date: '2027-01-03', balance: 1250000, ahead: true, short: null, overdue: 0, ...over }) }, 'cash');
  assert.equal(cash(), '1,250,000원 (2027년 1월 3일까지 모자라는 날 없음)');
  assert.equal(cash({ date: '2026-12-28' }), '1,250,000원 (12월 28일까지 모자라는 날 없음)');
  assert.equal(cash({ ahead: false }), '1,250,000원 (모자라는 날 없음)');
  assert.equal(cash({ overdue: 2 }), '처리했는지 적을 지난 일정 2건');
  assert.equal(cash({ overdue: 2, short: { date: '2026-12-28', balance: -120000 } }), '12월 28일 120,000원 모자람');
  const [, row] = moneyOf({ ops: purse({}, { date: '2026-12-28', balance: 1, ahead: true, short: null, overdue: 0 }) }).rows, [, ask] = moneyOf({ ops: purse() }).rows;
  assert.deepEqual([row.go, row.dim, ask.go, ask.dim], [{ label: '보기', arg: 'work:cash', name: '예상 잔액 보기' }, undefined, { label: '적기', arg: 'work:cash', name: '예상 잔액 적기' }, true]);
});

test('가게 돈: 장부가 통장 파일로 센 앞일이 있으면 그것을 말하고, 손으로 적으신 일정에서만 모자라면 그쪽을 말한다', () => {
  const go = page => ({ label: '보기', arg: 'tax:page:' + page, name: '보기' }), cash = (short = false) => ({ k: 'cash', label: '', text: short ? '1월 5일 무렵 30만 원쯤 모자람' : '3월 10일에 210만 원쯤, 모자라는 날 없음', dim: false, go: go('year'), ...(short ? { short: true } : {}) });
  const with_ = (rows, ops = { state: 'none' }) => moneyOf({ tax: [{ ...TAX, rows: [...TAX.rows, ...rows] }], ops }), hand = short => purse({}, { date: '2026-12-28', balance: 1, ahead: true, short: short ? { date: '2026-12-28', balance: -120000 } : null, overdue: 0 });
  const only = with_([cash()]); assert.deepEqual(only.rows.map(r => [r.k, r.label, r.text]), [['cash', '예상 잔액', '3월 10일에 210만 원쯤, 모자라는 날 없음'], ['left', '남은 돈', '1원']]); assert.deepEqual(only.rows[0].go, { label: '보기', arg: 'tax:page:year', name: '예상 잔액 보기' });
  const say = (book, mine) => with_([cash(book)], hand(mine)).rows.find(r => r.k === 'cash'); assert.deepEqual([say(false, false), say(true, false), say(true, true), say(false, true)].map(r => r.go.arg), ['tax:page:year', 'tax:page:year', 'tax:page:year', 'work:cash'], '모자란다고 하는 쪽을 놓치지 않는다');
  // 못 받은 세금계산서는 지금 받을 돈에 함께 말한다. 주문이 있으면 단추는 주문을 연다
  const owed = { k: 'owed', label: '', text: '세금계산서 2건 3,300,000원', dim: false, go: go('bill') }, a = with_([owed]).rows, b = with_([owed], purse({ count: 1, sum: 30000, id: 'o1' })).rows;
  assert.deepEqual([a[0], a.length], [{ k: 'owed', label: '지금 받을 돈', text: '세금계산서 2건 3,300,000원', dim: false, go: { label: '보기', arg: 'tax:page:bill', name: '지금 받을 돈 보기' } }, 2]); assert.deepEqual([b[0].text, b[0].go.arg], ['주문 1건 30,000원, 세금계산서 2건 3,300,000원', 'work:owed']);
});

test('가게 돈: 빈 장부의 안내는 다른 줄이 서면 장부 줄로 내려가고, 장부가 없는 계정에서도 두 줄이 선다', () => {
  const empty = { ...TAX, rows: [], say: '아직 적은 거래가 없습니다.' }, some = purse({ count: 1, sum: 30000, id: 'o1' });
  const full = moneyOf({ tax: [empty], ops: some }), bare = moneyOf({ tax: [empty] });
  assert.deepEqual([full.say, full.rows.map(r => r.k), full.rows.at(-1)], ['', ['owed', 'cash', 'book'], { k: 'book', label: '장부', text: '아직 적은 거래가 없습니다.', dim: true }]);
  assert.deepEqual([bare.say, bare.rows], ['아직 적은 거래가 없습니다.', []]);
  const only = moneyOf({ tax: null, ops: some });
  assert.deepEqual([only.say, only.rows.map(r => r.k), only.act], ['', ['owed', 'cash'], { label: '매출 관리', arg: 'revenue', name: '매출 관리 열기' }]);
  assert.deepEqual([moneyOf({ tax: null, ops: some, can: {} }).act, moneyOf({ tax: null, can: {} })], [null, undefined]);
});
