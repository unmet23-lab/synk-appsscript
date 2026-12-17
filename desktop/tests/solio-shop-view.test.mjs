// 솔리오 「내 가게」 판(renderer/solio-shop-view.mjs). docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-2절 판 2. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildShop, createShopView, allShopStrings, SHOP_INFO, SHOP_GROUPS, SHOP_TEXT } from '../renderer/solio-shop-view.mjs';
import { canonFieldPaths, emptyCanon } from '../renderer/solio-design-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

/* 시각 글(clockWords)은 앱이 도는 PC의 시간대로 쓴다. 시험도 그 시간대의 벽시계로 기준을 잡아, UTC인 일꾼 서버에서도 같은 글이 나온다 */
const NOW = new Date(2026, 11, 15, 10, 0).getTime();
const canonOf = over => { const c = emptyCanon(); for (const [p, v] of Object.entries(over)) { const [s, k] = p.split('.'); c[s][k] = v; } return { state: 'ready', snap: { ok: true, canon: c, expectedVersion: 3 } }; };
const FILLED = canonOf({ 'identity.brandName': '달빛 공방', 'identity.oneLiner': '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다', 'identity.stage': 'early', 'audience.targetCustomers': '집에서 밥을 해 먹는 1인 가구', 'essence.pricing': '[확인 필요]', 'taste.visualKeywords': ['흙색', '여백'] });
const sec = (s, key) => s.secs.find(x => x.key === key);

test('정본의 칸은 네 묶음 가운데 꼭 하나에 한 번씩 든다', () => {
  const all = SHOP_INFO.flatMap(s => s.fields);
  assert.deepEqual([...all].sort(), [...canonFieldPaths()].sort());
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(SHOP_GROUPS.flatMap(g => g.keys), [...SHOP_INFO.map(s => s.key), 'found', 'bots', 'order', 'review']);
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

test('일하는 순서는 저장한 순서의 이름과 업무 폴더 연결을 말한다', () => {
  const ready = sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'ready', data: { source: 'C:/업무', recipes: [{ id: 'r', name: '공방 하루 마감', kinds: ['lead', 'tax', 'zzz'] }] } } }), 'order');
  assert.deepEqual(ready.rows.map(r => [r.label, r.text]), [['공방 하루 마감', '놓친 매출, 정산'], ['업무 폴더', '연결됨']]);
  assert.equal(ready.act.arg, 'ops');
  const none = sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'ready', data: { source: '', recipes: [] } } }), 'order');
  assert.equal(none.say, SHOP_TEXT.orderNone);
  assert.deepEqual(none.rows.map(r => r.text), ['아직 연결하지 않음']);
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'none' } }), 'order'), undefined);
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'failed', data: null } }), 'order').say, SHOP_TEXT.orderFail);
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
  const want = [...s.secs.map(x => x.act.arg), ...s.more.rows.map(r => 'room:' + r.key)];
  const btns = [...host.querySelectorAll('[data-sh]')];
  assert.deepEqual(btns.map(b => b.dataset.sh), want);
  for (const b of btns) b.click();
  assert.deepEqual(sent, want);
  assert.deepEqual([...host.querySelectorAll('[data-sh-nav]')].map(b => b.textContent), ['하는 일', '손님', '상품과 가격', '브랜드', '일하는 순서', 'AI 심사']);
});

test('같은 장면이면 다시 그리지 않고, 바뀌면 초점을 그 단추로 되돌린다', () => {
  const { doc, host, view } = mount(), s = full();
  view.render(s);
  const first = host.querySelector('[data-sec]');
  view.render(full());
  assert.ok(host.querySelector('[data-sec]') === first);
  const ops = [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'ops');
  ops.focus();
  // 다른 구역만 바뀌면 이 구역은 그대로 서 있고 초점도 움직이지 않는다
  view.render({ ...s, secs: s.secs.map(x => (x.key === 'review' ? { ...x, say: '바뀜' } : x)) });
  assert.ok(doc.activeElement === ops);
  // 이 구역이 바뀌면 새로 지은 같은 단추로 되돌린다
  view.render({ ...s, secs: s.secs.map(x => (x.key === 'order' ? { ...x, say: '바뀜' } : x)) });
  assert.ok(doc.activeElement !== ops);
  assert.equal(doc.activeElement.dataset.sh, 'ops');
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
  assert.deepEqual(on(), ['work']);
  [...host.querySelectorAll('[data-sh-nav]')].find(b => b.dataset.shNav === 'review').click();
  assert.deepEqual(on(), ['review']);
  assert.deepEqual(sent, []);
});

test('일하는 순서 칸은 읽는 중과 못 읽음도 같은 이름으로 말하고, 내 가게 CSS는 상태 글 위 여백과 움직임 줄이기를 지킨다(카본 판 2 C2, C3, C4)', () => {
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'loading' } }), 'order').say, '일하는 순서를 읽는 중입니다.');
  assert.equal(sec(buildShop({ canon: FILLED, now: NOW, ops: { state: 'failed' } }), 'order').say, '일하는 순서를 읽지 못했습니다.');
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

test('일하는 순서 줄은 업무 종류가 길어도 이름 칸이 남고, 좁은 창에서는 종류를 이름 아래로 내린다(판 2 최종 검수 후속 F1)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(css.includes('#portal-entry .sh-sec:is([data-sec="found"],[data-sec="order"]) .sh-dl>div{grid-template-columns:minmax(min(50%,12em),1fr) minmax(0,auto)}'), '오른쪽 칸이 글 폭까지 먼저 자라 이름 칸을 0으로 만들지 않는다');
  const narrow = css.slice(css.indexOf('@media (max-width:700px){'), css.indexOf('\n}\n', css.indexOf('@media (max-width:700px){')));
  assert.ok(narrow.includes('#portal-entry .sh-sec[data-sec="order"] .sh-dl>div{grid-template-columns:minmax(0,1fr);gap:2px}'));
  assert.ok(narrow.includes('#portal-entry .sh-sec[data-sec="order"] .sh-dl dd{text-align:left}'));
  assert.ok(css.includes('#portal-entry .sh-h small{margin-left:6px;'), '빈칸이 더해진 만큼 여백을 줄여 제목과 시각 사이가 전과 같다');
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
