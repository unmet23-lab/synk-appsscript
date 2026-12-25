// 솔리오 표준의 기능 하나를 방에서 보이는 판(renderer/solio-std-face-view.mjs). 진짜 한 길(src/standard)에 「내 사이트」 카드를 태우고 화면을 누른다.
// 그래서 본체의 답이 바뀌면 여기서 먼저 걸린다. 파일은 임시 폴더에 쓰고, 바깥으로 나가는 연결은 하나도 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createMiniWindow, MiniEvent, MiniMouseEvent } from './fixtures/mini-dom.mjs';
import { mountStdFace, siteAddress, SITE_FACE } from '../renderer/solio-std-face-view.mjs';

const require = createRequire(import.meta.url);
const { A, HOUR, home, sweep, world, cut, wait, until, gate } = require('./standard/세상.cjs');
const { memberFile } = require('../src/solio-member-file.cjs'), loadCards = require('../src/cards/index.cjs'), path = require('node:path');
test.after(sweep);

const OK = { status: 'ok', reason: null, http: 200, certUntil: '2027-03-24' }, DOWN = { status: 'error', reason: 'HTTP_STATUS', http: 503, certUntil: '2027-03-24' };
const SHOP = 'https://shop.example.com/', BLOG = 'https://blog.example.com/', BANNED = /[·—–]|undefined|null|NaN/;

/* 방 하나. 본체의 다리처럼 부르는 꼴을 맞추고, 바뀌었다는 알림도 그대로 온다 */
async function room(t, { sites = {}, urls = [], calm = 0 } = {}) {
  const w = world(), u = home('face'), hears = new Set(), opens = [], said = [], hold = {};
  const raw = w.wire(u, loadCards({ probe: async url => { await hold.gate?.wait; return sites[url] ?? OK; }, open: async url => { w.opened.push(url); } }), { onChanged: id => { for (const hear of [...hears]) hear({ ids: [id] }); } }).raw;
  let going = 0;
  const refuse = {}, door = (verb, call) => async (...a) => { going++; try { return refuse[verb] || refuse.all || await call(...a); } finally { going--; } };
  const bridge = {
    look: door('look', async id => { const f = await raw.look(id); if (hold.slow) await wait(hold.slow); return f; }), turn: door('turn', id => raw.turn(id)), press: door('press', (id, seen) => raw.press(id, { seen })), undo: door('undo', (id, seen) => raw.undo(id, { seen })),
    edit: door('edit', async (id, name, input, seen) => { await hold.edit?.wait; const f = await raw.edit(id, name, input, { seen }); hold.after?.(); return f; }), answer: door('answer', (id, what, seen) => { said.push(what); return raw.answer(id, what, { seen }); }),
    onChanged: hear => { hears.add(hear); return () => hears.delete(hear); },
  };
  for (const [n, url] of urls.entries()) await raw.edit('site-watch', 'add', { url, label: ['내 가게', '블로그', '예약'][n] }, { seen: (await raw.look('site-watch')).rev });
  const { document, window } = createMiniWindow(), host = document.createElement('section');
  document.body.append(host);
  const panel = mountStdFace(host, bridge, { ...SITE_FACE, calm, doc: document, now: w.now, onOpen: run => opens.push(run) });
  t.after(async () => { panel.dispose(); hold.gate?.open(); await raw.idle(); assert.deepEqual(window.__errors || [], []); assert.equal(hears.size, 0, '닫으면 알림도 놓는다'); });
  const $ = s => host.querySelector(s), all = s => [...host.querySelectorAll(s)], text = s => $(s).textContent;
  const seen = n => !n.hidden, press = async label => { const b = all('button').find(x => x.textContent === label && seen(x) && !x.closest('[hidden]')); assert.ok(b, `「${label}」 단추`); b.focus(); b.click(); await still(); return b; };
  // 시키신 일이 다 끝나고 화면까지 따라올 때까지
  const still = async () => { for (let quiet = 0; quiet < 3; quiet = going ? 0 : quiet + 1) { await wait(3); if (!hold.gate) await raw.idle(); } };
  const field = key => $(`[data-field="${key}"] input`), focused = () => document.activeElement.closest('[data-field]')?.dataset.field || (document.activeElement.classList.contains('sfv-row') ? '줄: ' + document.activeElement.querySelector('.sfv-name').textContent : '') || document.activeElement.getAttribute('aria-label') || document.activeElement.textContent;
  const send = async (url, label = '') => { field('url').value = url; field('label').value = label; $('.sfv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true })); await still(); };
  const buttons = () => all('button').filter(b => seen(b) && !b.closest('[hidden]')).map(b => b.textContent), full = () => all('.oss-pill').filter(b => seen(b) && !b.closest('[hidden]')).map(b => b.textContent);
  const rows = () => all('.sfv-row').map(r => ({ tone: r.dataset.tone, name: r.querySelector('.sfv-name').textContent, sub: r.querySelector('.sfv-sub')?.textContent, word: r.querySelector('.sfv-word').textContent, facts: [...r.querySelectorAll('.sfv-fact')].map(n => n.textContent), text: [...r.querySelectorAll('.sfv-text')].map(n => n.textContent), acts: [...r.querySelectorAll('.sfv-acts button')].map(n => n.textContent) }));
  const file = tail => memberFile(path.join(u, 'SolioSiteProbe'), A, tail);
  return { w, raw, u, sites, hold, refuse, hears, opens, said, document, host, panel, $, all, text, press, still, field, focused, send, buttons, full, rows, file };
}

test('적으신 주소는 앞뒤 빈칸만 지워 보낸다. 방식을 붙일지는 본체가 정한다', () => {
  for (const [raw, want] of [['  synk.im  ', 'synk.im'], ['http://old.example.com', 'http://old.example.com'], ['', ''], [null, '']]) assert.equal(siteAddress(raw), want, String(raw));
});

test('처음 여시면 적는 칸이 주인공이고, 더하시면 바로 그 줄이 서며, 확인한 뒤에는 말과 사실이 함께 선다', async t => {
  const r = await room(t); await r.panel.show('a'); await r.still();
  assert.equal(r.host.hidden, false); assert.deepEqual([r.text('.sfv-title'), r.$('.sfv-bar').hidden, r.full()], ['내 사이트', true, ['주소 추가']], '아직 점검하지 않았고 적으신 것도 없다');
  await r.raw.turn('site-watch'); await r.still(); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-then')], ['아직 내 사이트 주소가 없습니다.', SITE_FACE.empty]);
  await r.send('shop.example.com', '내 가게');
  assert.deepEqual(r.rows(), [{ tone: 'idle', name: '내 가게', sub: 'shop.example.com', word: '확인 전', facts: [], text: [], acts: [] }], '적으신 대로 보인다');
  assert.deepEqual([r.text('.sfv-live'), r.field('url').value, r.field('label').value, r.text('.sfv-count')], ['주소를 더했습니다. 바로 확인해 드립니다.', '', '', '등록 1/10']);
  assert.deepEqual(r.full(), ['지금 모두 점검'], '적으신 것이 있으면 점검이 주 단추다');
  await r.raw.tick('edit'); await r.raw.idle(); await r.still();
  assert.deepEqual(r.rows(), [{ tone: 'ok', name: '내 가게', sub: 'shop.example.com', word: '괜찮음', facts: ['서버의 답 200', '보안 인증서 2027-03-24까지'], text: [], acts: [] }]);
  assert.equal(r.text('.sfv-say'), '괜찮습니다.'); assert.match(r.text('.sfv-then'), /^오늘 오후 3:00에 확인했습니다\. 다음은 .+입니다\.$/);
  // 이름을 적지 않으시면 도메인이 이름이다. 이미 있는 주소는 잘못이 아니지만 더했다고 하지도 않는다
  await r.send('blog.example.com'); assert.deepEqual([r.rows()[1].name, r.rows()[1].sub], ['blog.example.com', undefined], '이름과 같은 주소를 두 번 적지 않는다');
  await r.send('https://shop.example.com/'); assert.deepEqual([r.rows().length, r.text('.sfv-live')], [2, '이미 적어 두신 주소입니다.']);
  assert.doesNotMatch(r.host.textContent, BANNED);
});

test('받지 않는 주소: 까닭을 말하고, 적으시던 글과 초점은 그대로 둔다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still();
  await r.send('   '); assert.deepEqual([r.text('.sfv-live'), r.focused()], ['확인할 주소를 적어 주세요.', 'url']);
  for (const [url, label, why] of [['https://shop.example.com/?token=abcdef123456', '', /비밀번호나 열쇠가 든 주소/], ['http://127.0.0.1/', '', /공개되지 않은 주소/], ['C:\\site', '', /주소/], ['localhost', '', /주소/], ['https://a.example.com/', 'password=hunter2secret', /이름/]]) {
    await r.send(url, label); assert.match(r.text('.sfv-live'), why, url); assert.doesNotMatch(r.text('.sfv-live'), BANNED);
    assert.deepEqual([r.field('url').value, r.rows().length, r.focused()], [url, 1, 'url'], url);
  }
  // 다른 창에서 먼저 고친 뒤라 본 판이 달라졌으면 하지 않고, 새 판으로 바꿔 두어 다시 누르시면 된다
  const late = r.raw.edit('site-watch', 'add', { url: BLOG, label: '블로그' }, { seen: (await r.raw.look('site-watch')).rev }); r.hears.clear(); await late;
  await r.send('c.example.com'); assert.match(r.text('.sfv-live'), /바뀌/); assert.equal(r.field('url').value, 'c.example.com'); await r.send('c.example.com'); assert.equal(r.rows().length, 3);
  for (let n = 3; n < 10; n++) await r.send(`s${n}.example.com`); assert.deepEqual([r.text('.sfv-count'), r.field('url').disabled, r.$('.sfv-go').disabled], ['등록 10/10. 하나를 지우시면 새로 더하실 수 있습니다.', true, true], '열 곳이 차면 더 받지 않고, 적는 칸이 흐려진 까닭을 말한다');
});

test('열 번째 주소를 더하시면 적는 칸이 흐려지고, 초점은 시작 단추로 간다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still(); for (let n = 1; n < 9; n++) await r.send(`s${n}.example.com`);
  r.field('url').focus(); await r.send('last.example.com'); assert.deepEqual([r.rows().length, r.field('url').disabled, r.focused()], [10, true, '지금 모두 점검']);
});

test('긴 주소를 붙여 넣으셔도 말없이 자르지 않는다. 온전히 받거나, 너무 길면 까닭을 말한다', async t => {
  const r = await room(t, { urls: [SHOP] }), post = 'https://kimshop.example.com/entry/' + encodeURIComponent('가'.repeat(200)), stored = async () => (await r.raw.peek('site-watch')).data.items.map(i => i.url); await r.panel.show('a'); await r.still();
  const paste = url => r.send(url.slice(0, Number(r.field('url').maxLength))); await paste(post); assert.deepEqual(await stored(), [SHOP, post]);
  await paste('https://shop.example.com/' + 'a'.repeat(3000)); assert.match(r.text('.sfv-live'), /너무 긴 주소/); assert.equal((await stored()).length, 2);
});

test('더하는 사이 이어서 적으신 다음 주소도 더하고, 같은 것을 두 번 누르신 것은 한 번으로 친다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still(); const enter = () => r.$('.sfv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true })), type = (url, label) => { r.field('url').value = url; r.field('label').value = label; };
  r.hold.edit = gate(); type('one.example.com', '하나'); enter(); assert.deepEqual([r.field('url').value, r.field('label').value], ['', ''], '누르신 순간 비어야 다음 글이 앞의 글 뒤에 붙지 않는다'); type('two.example.com', '둘'); enter(); assert.equal(r.rows().length, 1); r.hold.edit.open(); await until(() => r.rows().length === 3); await r.still();
  assert.deepEqual([r.rows().map(x => x.name), r.field('url').value, r.field('label').value], [['내 가게', '하나', '둘'], '', '']);
  // 같은 주소를 잇달아 두 번 누르셨다. 적으실 것이 없다고 나무라지 않는다
  type('three.example.com', '셋'); enter(); enter(); await until(() => r.rows().length === 4); await r.still(); await wait(10); assert.deepEqual([r.rows().length, r.text('.sfv-live')], [4, '주소를 더했습니다. 바로 확인해 드립니다.']);
  // 이어서 적기만 하시고 누르지 않으셨으면 칸에 그대로 둔다. 앞의 것이 안 됐으면 이어서 하지 않고 까닭을 보인다
  type('four.example.com', '넷'); enter(); r.field('url').value = 'five.example.com'; await until(() => r.rows().length === 5); await r.still(); assert.deepEqual([r.field('url').value, r.field('label').value], ['five.example.com', '']);
  type('localhost', '여섯'); enter(); await until(() => /다시 확인해 주세요/.test(r.text('.sfv-live'))); await r.still(); assert.deepEqual([r.field('url').value, r.field('label').value, r.focused()], ['localhost', '여섯', 'url'], '안 됐으면 적으신 글을 돌려드린다');
  type('localhost', ''); enter(); type('six.example.com', ''); enter(); await until(() => /다시 확인해 주세요/.test(r.text('.sfv-live'))); await r.still(); await wait(10); assert.deepEqual([r.rows().length, r.field('url').value], [5, 'six.example.com']); assert.match(r.text('.sfv-live'), /다시 확인해 주세요/);
  // 저장하는 사이 다른 분이 로그인하셨으면 앞 분이 적으신 글을 돌려드리지 않는다
  r.hold.edit = gate(); type('localhost', '앞 분의 이름'); enter(); await r.panel.show('b'); r.hold.edit.open(); await r.still(); await wait(10); assert.deepEqual([r.field('url').value, r.field('label').value], ['', '']);
});

test('「주소 추가」를 두 번 누르시거나 Enter가 한 번 더 눌려도, 방금 한 말이 그대로 남는다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still();
  // 브라우저처럼 막지 않은 누름만 칸을 제출한다. 키보드로 누르신 것은 detail이 0이다
  const tap = async detail => { const e = new MiniMouseEvent('click', { bubbles: true, cancelable: true, detail }); r.$('.sfv-go').dispatchEvent(e); if (!e.defaultPrevented) r.$('.sfv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true })); await r.still(); return r.text('.sfv-live'); };
  for (const [url, words] of [['one.example.com', SITE_FACE.add.said], ['one.example.com', SITE_FACE.add.same]]) { r.field('url').value = url; assert.deepEqual([await tap(1), await tap(2), await tap(0), await tap(0)], [words, words, words, words]); }
  assert.equal(r.rows().length, 2); let sent = 0; r.hold.after = () => { sent++; }; r.field('url').value = 'localhost'; assert.match(await tap(1), /다시 확인해 주세요/); assert.match(await tap(2), /다시 확인해 주세요/); assert.deepEqual([sent, r.field('url').value], [1, 'localhost'], '안 된 것을 또 보내지 않는다');
  r.field('url').value = ''; assert.equal(await tap(1), SITE_FACE.add.none, '새로 누르셨는데 비어 있으면 적어 달라고 한다');
});

test('지우거나 더하는 사이 다른 칸으로 옮겨 적고 계시면 초점을 빼앗지 않는다', async t => {
  const r = await room(t, { urls: [SHOP, BLOG, 'https://book.example.com/'] }); await r.panel.show('a'); await r.still();
  const outer = r.document.createElement('input'), during = async (start, move) => { r.hold.edit = gate(); start(); await wait(5); move(); r.hold.edit.open(); await r.still(); r.hold.edit = null; return r.focused(); }, del = () => { const b = r.all('.sfv-del')[0]; b.focus(); b.click(); }; r.document.body.append(outer);
  for (const key of ['url', 'label']) { assert.equal(await during(del, () => { r.field(key).focus(); r.field(key).value = 'new.exa'; }), key); assert.equal(r.field(key).value, 'new.exa'); r.field(key).value = ''; }
  assert.equal(r.rows().length, 1); await during(del, () => outer.focus()); assert.ok(r.document.activeElement === outer, '이 판 바깥에서 적고 계셔도 마찬가지다'); assert.equal(r.rows().length, 0);
  const submit = () => r.$('.sfv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true })), bad = from => () => { r.field('url').value = 'localhost'; r.field('label').value = '가게'; r.field(from).focus(); submit(); };
  assert.equal(await during(bad('label'), () => {}), 'url', '가만히 계셨으면 고치실 칸으로 옮겨 드린다'); assert.equal(await during(bad('url'), () => r.field('label').focus()), 'label'); assert.deepEqual([r.field('url').value, r.field('label').value], ['localhost', '가게'], '적으신 글은 돌려드린다');
  assert.equal(await during(bad('label'), () => { r.field('label').value = '다음 가게'; }), 'label', '이어서 적고 계셨다'); assert.deepEqual([r.field('url').value, r.field('label').value], ['', '다음 가게']);
  r.field('label').value = ''; assert.equal(await during(() => { r.field('url').value = 'next.example.com'; r.field('url').focus(); submit(); submit(); }, () => r.field('label').focus()), 'label', '두 번 누르신 뒤 옮기셨어도 마찬가지다'); assert.deepEqual([r.rows().length, r.text('.sfv-live')], [1, SITE_FACE.add.said]);
});

test('주소에 응답 번호와 같은 숫자가 들어 있어도 서버의 답은 그 줄에 선다. 보안 연결이 없는 가게는 없다고 말한다', async t => {
  const urls = ['https://shop.example.com/products/10200567', 'https://studio200.example.com/', 'http://plain200.example.com/'], r = await room(t, { urls, sites: { [urls[2]]: { ...OK, certUntil: null } } }); await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  assert.deepEqual(r.rows().map(x => x.facts), [['서버의 답 200', '보안 인증서 2027-03-24까지'], ['서버의 답 200', '보안 인증서 2027-03-24까지'], ['서버의 답 200', '보안 연결 없음']]);
});

test('문제가 난 곳: 무엇이 문제인지와 누르실 것이 그 줄에 서고, 열기와 넘기기와 다시 알리기가 된다', async t => {
  const r = await room(t, { urls: [SHOP, BLOG], sites: { [SHOP]: DOWN } }); await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  const [shop, blog] = r.rows();
  assert.deepEqual([shop.tone, shop.word, shop.acts, blog.tone], ['bad', '지금 봐 주세요', ['사이트 열기', '이 문제는 넘기기'], 'ok']); assert.match(shop.text[0], /^서버가 오류로 답합니다\. /, '한 곳뿐이면 무엇이 문제인지는 큰 말이 한다');
  assert.equal(r.text('.sfv-say'), '내 가게가 열리지 않습니다.');
  await r.press('사이트 열기'); assert.deepEqual([r.w.opened, r.text('.sfv-live')], [[SHOP], '열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.']);
  await r.press('이 문제는 넘기기'); assert.deepEqual([r.rows()[0].tone, r.rows()[0].word, r.rows()[0].acts, r.text('.sfv-say')], ['idle', '넘겨 두심', ['다시 알리기'], '넘겨 두신 1곳 말고는 모두 괜찮습니다.']);
  assert.equal(r.focused(), '다시 알리기', '누르신 단추가 사라지면 그 줄의 다른 단추로 간다');
  await r.press('다시 알리기'); assert.deepEqual([r.rows()[0].tone, r.text('.sfv-live')], ['bad', '다시 알려 드립니다.']);
  // 인터넷이 끊기면 판의 머리가 말하고, 같은 말을 두 번 하지 않는다. 앞서 찾은 문제는 그대로 서 있다
  r.w.net = 'off'; await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); assert.deepEqual([r.rows()[0].tone, r.text('.sfv-live')], ['bad', '']); assert.match(r.text('.sfv-then'), /^인터넷이 끊겨 /);
  r.w.net = 'ok'; delete r.sites[SHOP]; await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); assert.deepEqual([r.text('.sfv-say'), r.rows().map(x => x.tone)], ['2곳 모두 괜찮습니다.', ['ok', 'ok']]);
});

test('도는 동안: 시작 단추만 쉬고, 적으시던 글은 그대로이며, 한 곳이 끝날 때마다 말이 따라온다', async t => {
  const r = await room(t, { urls: [SHOP, BLOG] }); await r.panel.show('a'); await r.still();
  r.field('url').value = '적던 주소'; r.hold.gate = gate();
  const start = r.all('button').find(b => b.textContent === '지금 모두 점검'); start.focus(); start.click(); await wait(20);
  assert.deepEqual([start.textContent, start.getAttribute('aria-disabled'), start.disabled, r.document.activeElement === start], ['확인하는 중', 'true', false, true], '껐다 켜지 않으므로 초점이 그대로다');
  assert.deepEqual(r.rows().map(x => x.word), ['확인하는 중', '확인하는 중']); assert.match(r.text('.sfv-say'), /^지금 확인하고 있습니다\.$|^2곳 가운데 0곳을 확인했습니다\.$/);
  start.click(); r.hold.gate.open(); r.hold.gate = null; await r.raw.idle(); await r.still();
  assert.deepEqual([r.text('.sfv-say'), start.textContent, start.getAttribute('aria-disabled'), r.field('url').value], ['2곳 모두 괜찮습니다.', '지금 모두 점검', null, '적던 주소']);
});

test('지우기와 되돌리기: 초점이 다음 줄로 가고, 지운 것은 언제든 되돌리며, 다 지우셔도 되돌릴 단추가 선다', async t => {
  const r = await room(t, { urls: [SHOP, BLOG, 'https://book.example.com/'] }); await r.panel.show('a'); await r.still();
  const del = n => r.all('.sfv-del')[n], names = () => r.rows().map(x => x.name);
  del(0).focus(); del(0).click(); await r.still(); assert.deepEqual([names(), r.focused(), r.text('.sfv-live')], [['블로그', '예약'], '줄: 블로그', '주소를 지웠습니다.'], '초점은 다음 줄에 두되 지우기 단추에는 두지 않는다. Enter를 또 누르시면 그 주소까지 지워진다');
  assert.ok(r.buttons().includes('지운 주소 되돌리기')); await r.press('지운 주소 되돌리기'); assert.deepEqual([names(), r.text('.sfv-live'), r.buttons().includes('지운 주소 되돌리기')], [['내 가게', '블로그', '예약'], '지운 주소를 되돌렸습니다.', false]); assert.equal(r.focused(), '지금 모두 점검', '누르신 단추가 사라져도 초점을 잃지 않는다');
  del(2).focus(); del(2).click(); await r.still(); assert.equal(r.focused(), '줄: 블로그', '끝 줄을 지우셨으면 앞 줄이다');
  del(0).click(); await r.still(); del(0).click(); await r.still(); assert.deepEqual([names(), r.focused(), r.full(), r.buttons()], [[], 'url', ['주소 추가'], ['주소 추가', '지운 주소 되돌리기']]);
  await r.press('지운 주소 되돌리기'); assert.deepEqual(names(), ['블로그']);
});

test('「지우기」를 두 번 누르셔도 그 주소 하나만 지워진다', async t => {
  const open = async calm => { const r = await room(t, { urls: [SHOP, BLOG, 'https://book.example.com/'], calm }); await r.panel.show('a'); await r.still(); return r; };
  const hit = async (r, detail) => { r.all('.sfv-del')[0].dispatchEvent(new MiniMouseEvent('click', { bubbles: true, cancelable: true, detail })); await r.still(); return r.rows().map(x => x.name); };
  const long = await open(1e6);
  assert.deepEqual(await hit(long, 1), ['블로그', '예약'], '방을 막 여신 뒤의 첫 누름은 받는다'); assert.deepEqual(await hit(long, 1), ['블로그', '예약'], '다음 줄이 손 밑으로 올라온 직후의 누름은 받지 않는다');
  assert.deepEqual(await hit(long, 0), ['예약'], '키보드로 누르신 것은 기다리게 하지 않는다');
  const text = await open(1e6); await text.raw.turn('site-watch'); await text.still(); assert.equal(text.rows()[0].word, '괜찮음');
  assert.equal((await hit(text, 2)).length, 3, '같은 자리를 이어 누르신 것이다'); assert.deepEqual(await hit(text, 1), ['블로그', '예약'], '줄의 글만 바뀐 직후에 새로 누르신 것은 받는다');
  const short = await open(20); await hit(short, 1); await wait(60); assert.deepEqual(await hit(short, 1), ['예약'], '조금 뒤에 새로 누르신 것은 받는다');
});

test('저장 파일이 두 벌 다 깨졌을 때: 빈 목록이라 하지 않고, 새로 시작은 한 번 여쭌 뒤에 한다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.raw.turn('site-watch'); await r.raw.idle(); cut(r.file('.json')); cut(r.file('.copy.json')); await r.panel.show('a'); await until(() => r.full().length === 1);
  assert.match(r.text('.sfv-say'), /깨졌/); assert.deepEqual([r.full(), r.field('url').disabled, r.$('.sfv-go').disabled, r.rows()], [['새로 시작'], true, true, []]); assert.doesNotMatch(r.host.textContent, /주소가 없습니다/);
  await r.press('새로 시작'); assert.equal(r.$('.sfv-ask').hidden, false); assert.match(r.$('.sfv-ask').textContent, /빈 채로 시작합니다\..*따로 둡니다\./); assert.deepEqual([r.buttons().filter(b => b === '새로 시작').length, r.focused()], [1, '새로 시작']);
  await r.press('그만두기'); assert.equal(r.$('.sfv-ask').hidden, true); await r.press('새로 시작'); await r.press('새로 시작');
  assert.deepEqual([r.text('.sfv-live'), r.$('.sfv-ask').hidden, r.field('url').disabled, r.full()], ['빈 채로 새로 시작했습니다.', true, false, ['주소 추가']]); await r.send('shop.example.com'); assert.equal(r.rows().length, 1);
});

test('누르신 단추와 시작 단추가 함께 사라져도 초점은 지금 누르실 단추로 간다', async t => {
  const r = await room(t, { urls: [SHOP], sites: { [SHOP]: DOWN } }); await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  cut(r.file('.json')); cut(r.file('.copy.json')); await r.press('사이트 열기'); await until(() => r.full().join() === '새로 시작');
  assert.deepEqual([r.rows(), r.focused()], [[], '새로 시작']);
});

test('더하신 뒤에 본체의 알림이 겹쳐 와도, 다 읽은 뒤에 됐는지 말한다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still();
  r.hold.slow = 25; r.hold.after = () => setTimeout(() => { for (const hear of r.hears) hear({ ids: ['site-watch'] }); }, 8);
  await r.send('blog.example.com'); await until(() => r.text('.sfv-live')); await wait(60);
  assert.deepEqual([r.rows().length, r.text('.sfv-live')], [2, '주소를 더했습니다. 바로 확인해 드립니다.']);
  r.all('.sfv-del')[0].focus(); r.all('.sfv-del')[0].click(); await until(() => r.rows().length === 1); await wait(80); assert.equal(r.focused(), '줄: blog.example.com', '지운 줄이 아니라 남은 줄로 간다'); await r.raw.turn('site-watch'); await r.still(); assert.equal(r.focused(), '줄: blog.example.com', '줄이 새로 서도 그대로다');
});

test('다른 자리를 잠깐 다녀오셔도 적으시던 글은 그대로이고, 그사이 바뀐 것은 돌아오실 때 읽는다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still();
  r.field('url').value = '적던 주소'; r.field('label').value = '적던 이름';
  await r.panel.show('a', false); assert.equal(r.host.hidden, true);
  await r.raw.edit('site-watch', 'add', { url: BLOG, label: '블로그' }, { seen: (await r.raw.look('site-watch')).rev }); await r.still(); assert.equal(r.host.hidden, true, '알림이 와도 닫힌 판은 서지 않는다');
  await r.panel.show('a'); await r.still(); assert.deepEqual([r.host.hidden, r.field('url').value, r.field('label').value, r.rows().length], [false, '적던 주소', '적던 이름', 2]);
  // 시키신 일이 끝나기 전에 자리를 옮기셨으면 다른 자리를 갑자기 열지 않는다. 회원이 바뀌면 닫힌 채로도 비운다
  await r.panel.show('a', false); await r.panel.show('b', false); assert.equal(r.field('url').value, ''); await r.panel.show('b'); await r.still(); assert.equal(r.field('url').value, '');
});

test('옛 판에서 비밀값이 든 채 저장된 주소: 값은 화면에 없고, 고치기를 누르시면 이 방에서 하실 일을 말한다', async t => {
  const r = await room(t); fs.mkdirSync(path.dirname(r.file('.json')), { recursive: true });
  fs.writeFileSync(r.file('.json'), JSON.stringify({ version: 1, seedRemoved: false, items: [{ id: 'u00000001', url: 'https://old.example.com/?token=supersecretvalue1', label: '옛 가게', addedAt: 1 }] }));
  await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); assert.doesNotMatch(r.host.textContent, /supersecret/); assert.deepEqual(r.rows()[0].acts, ['주소 고치기', '이 문제는 넘기기']);
  await r.press('주소 고치기'); assert.deepEqual([r.opens, r.text('.sfv-live'), r.focused()], [[], SITE_FACE.fix, 'url']);
  // 누르신 일이 끝나기 전에 다른 자리로 가셨으면, 끝난 뒤에 화면을 갑자기 바꾸지 않는다
  r.all('button').find(b => b.textContent === '주소 고치기').click(); await r.panel.show('a', false); await r.still(); assert.deepEqual([r.host.hidden, r.text('.sfv-live')], [true, '']);
});

test('열 곳이 찬 채로 주소를 고치시면, 하실 수 있는 차례로 말한다', async t => {
  const r = await room(t); fs.mkdirSync(path.dirname(r.file('.json')), { recursive: true });
  const items = [{ id: 'u00000001', url: 'https://old.example.com/?token=supersecretvalue1', label: '옛 가게', addedAt: 1 }, ...Array.from({ length: 9 }, (_, n) => ({ id: `u0000001${n}`, url: `https://s${n}.example.com/`, label: `가게 ${n}`, addedAt: 1 }))];
  fs.writeFileSync(r.file('.json'), JSON.stringify({ version: 1, seedRemoved: false, items })); await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  await r.press('주소 고치기'); assert.deepEqual([r.field('url').disabled, r.text('.sfv-live'), r.focused()], [true, SITE_FACE.fixFull, '주소 고치기'], '초점은 지우기로 옮기지 않는다. Enter를 또 누르시면 지워진다');
});

test('로그인을 다시 확인하는 동안 누르신 점검은 하는 중이라고 하지 않고, 다시 누르실 수 있게 둔다', async t => {
  const r = await room(t, { urls: [SHOP] }); await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  const start = r.all('button').find(b => b.textContent === '지금 모두 점검'), before = [r.text('.sfv-say'), r.text('.sfv-then')];
  for (const code of ['SIGN_IN_REQUIRED', 'AUTH_CHANGED', 'DATA_DELETING']) {
    r.refuse.all = { ok: false, code }; await r.press('지금 모두 점검'); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-then'), start.textContent, start.getAttribute('aria-disabled')], [...before, '지금 모두 점검', null], code); assert.match(r.text('.sfv-live'), /하지 않았습니다/, code);
  }
  r.refuse.all = null; r.w.t += HOUR; await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); assert.deepEqual([r.text('.sfv-live'), /오후 4:00에 확인했습니다/.test(r.text('.sfv-then'))], ['', true]);
});

test('누르신 뒤의 한 줄은 그 일이 지나가면 내려가고, 안 된 까닭은 다시 누르실 때까지 둔다', async t => {
  const r = await room(t, { urls: [SHOP], sites: { [SHOP]: DOWN } }), OPENED = '열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.', round = async (cause, after = 24 * HOUR) => { r.w.t += after; await r.raw.tick(cause); await r.raw.idle(); await r.still(); };
  await r.panel.show('a'); await r.still(); await r.press('지금 모두 점검'); await r.raw.idle(); await r.still();
  await r.press('사이트 열기'); assert.equal(r.text('.sfv-live'), OPENED); for (const hear of r.hears) hear({ ids: ['site-watch'] }); await r.still(); assert.equal(r.text('.sfv-live'), OPENED, '달라진 것이 없으면 그대로 둔다');
  await round('back', 4e4); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-live')], ['내 가게가 열리지 않습니다.', ''], '돌아오셔서 다시 보았으면 바로 지나간 말이다');
  await r.press('이 문제는 넘기기'); assert.match(r.text('.sfv-live'), /^넘겼습니다/); delete r.sites[SHOP]; await round('clock'); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-live')], ['괜찮습니다.', '']);
  // 더하신 뒤에는 바로 확인하는 동안까지 서 있다
  r.hold.gate = gate(); await r.send('blog.example.com'); const run = r.raw.tick('edit'); await until(() => /확인하는 중/.test(r.host.textContent)); assert.equal(r.text('.sfv-live'), '주소를 더했습니다. 바로 확인해 드립니다.'); r.hold.gate.open(); r.hold.gate = null; await run; await r.raw.idle(); await r.still(); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-live')], ['2곳 모두 괜찮습니다.', '']);
  // 지우신 뒤에는 남은 것을 곧 다시 본다. 그 바람에 방금 한 말이 사라지지 않고, 한참 뒤에 다시 보면 내려간다
  r.sites[SHOP] = DOWN; await round('clock'); await r.send('gone.example.com'); await round('edit', 2e3); const seen = async () => (await r.raw.look('site-watch')).items.find(i => i.state === 'ready').at, before = await seen();
  r.all('.sfv-del').at(-1).click(); await r.still(); await round('edit', 2e3); assert.ok(await seen() > before, '남은 것을 다시 보았다'); assert.equal(r.text('.sfv-live'), '주소를 지웠습니다.'); await round('clock'); assert.equal(r.text('.sfv-live'), '');
  await r.press('지운 주소 되돌리기'); assert.equal(r.text('.sfv-live'), '지운 주소를 되돌렸습니다.'); delete r.sites[SHOP]; await round('edit', 2e3); assert.deepEqual([r.rows().map(x => x.tone), r.text('.sfv-live')], [['ok', 'ok', 'ok'], ''], '보이는 것이 달라졌으면 바로 내린다'); r.all('.sfv-del').at(-1).click(); await r.still();
  await r.send('localhost'); const no = r.text('.sfv-live'); assert.match(no, /주소/); await round('clock'); r.sites[BLOG] = DOWN; await round('clock'); assert.equal(r.text('.sfv-live'), no, '안 된 까닭은 저절로 사라지지 않는다');
  // 답이 오기 전에 다른 자리로 가셨으면 적어 두지 않는다. 다음에 여셨을 때 방금 일처럼 서지 않는다
  r.field('url').value = 'late.example.com'; r.$('.sfv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true })); await r.panel.show('a', false); await r.still(); r.w.t += 24 * HOUR; await r.panel.show('a'); await r.still(); assert.deepEqual([r.rows().length, r.text('.sfv-live')], [3, '']);
});

test('하나도 보지 못한 회차 뒤에는 확인했다고 하지 않고, 쉬는 중에 누르신 것도 결과를 말한다', async t => {
  const LATE = { status: 'unknown', reason: 'TIMEOUT', http: null, certUntil: null }, r = await room(t, { urls: [SHOP], sites: { [SHOP]: LATE } }), look = async () => { await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); return [r.text('.sfv-say'), r.text('.sfv-then')]; };
  await r.panel.show('a'); await r.still(); let [say, then] = await look(); assert.equal(say, '이번에는 확인하지 못했습니다.'); assert.match(then, /^다음은 오늘 오후 3시 5분입니다\.$/, '정말 다시 볼 때를 말한다');
  delete r.sites[SHOP]; r.w.t += HOUR; [, then] = await look(); assert.match(then, /^오늘 오후 4:00에 확인했습니다\./); r.sites[SHOP] = LATE; r.w.t += HOUR; [, then] = await look(); assert.match(then, /^오늘 오후 4:00에 마지막으로 확인했습니다\./);
  r.w.lv = 0; assert.deepEqual(await look(), ['지금은 쉬고 있습니다. 누르시면 바로 한 번 봅니다.', '오늘 오후 4:00에 마지막으로 확인했습니다. 이번에는 확인하지 못했습니다.']);
});

test('회원이 바뀌면 바로 비우고, 앞 회원의 늦은 답은 버린다. 열쇠가 아직 없으면 기다린다', async t => {
  const r = await room(t, { urls: [SHOP] }); r.refuse.all = { ok: false, code: 'SIGN_IN_REQUIRED' }; await r.panel.show('a'); await r.still();
  assert.deepEqual([r.text('.sfv-title'), r.text('.sfv-say'), r.buttons(), r.field('url').disabled], ['내 사이트', '불러오는 중입니다.', ['주소 추가'], true], '읽기 전에도 무엇의 판인지 이름이 선다');
  r.refuse.all = null; for (const hear of r.hears) hear({ ids: [] }); await r.still(); assert.equal(r.rows().length, 1, '열쇠가 오면 저절로 읽는다');
  // 토큰을 새로 받는 동안의 거절은 판을 지우지 않는다. 다른 기능의 알림에는 읽지 않는다
  r.refuse.look = { ok: false, code: 'AUTH_CHANGED' }; for (const hear of r.hears) hear({ ids: ['site-watch'] }); await r.still(); assert.equal(r.rows().length, 1);
  r.refuse.press = r.refuse.edit = { ok: false, code: 'SIGN_IN_REQUIRED' }; await r.send('new.example.com'); assert.deepEqual([r.text('.sfv-live'), r.field('url').value], ['로그인을 확인하는 중이라 아직 하지 않았습니다. 잠시 뒤 다시 눌러 주세요.', 'new.example.com']);
  await r.panel.show(null); assert.deepEqual([r.host.hidden, r.rows(), r.field('url').value, r.hears.size], [true, [], '', 0]);
  r.refuse.look = { ok: false, code: 'NOT_AVAILABLE' }; await r.panel.show('b'); assert.equal(r.text('.sfv-say'), '지금은 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.');
  delete r.refuse.look; const late = r.panel.show('c'); await r.panel.show(null); await late; assert.deepEqual([r.host.hidden, r.rows()], [true, []]);
  // 다리가 없는 앱에서는 아무 일도 없다
  const bare = mountStdFace(r.document.createElement('section'), null, { ...SITE_FACE, doc: r.document }); await bare.show('a'); bare.dispose();
});

test('되살린 소식: 방을 여시면 한 번 보이고, 보고 계신 동안에는 그대로 있으며, 다음에 여실 때는 나오지 않는다', async t => {
  const r = await room(t, { urls: [SHOP, BLOG] }), BACK = /짝 파일로 되살렸습니다\. 적어 두신 것은 그대로입니다\./; cut(r.file('.json'));
  const early = r.panel.show('a'); await r.panel.show('a', false); await early; await r.still(); assert.deepEqual(r.said, [], '읽기도 전에 나가셨으면 보신 것이 아니다');
  await r.panel.show('a'); await r.still(); assert.match(r.text('.sfv-then'), BACK); assert.deepEqual([r.rows().length, r.said], [2, ['seen']]);
  await r.send('new.example.com', '새 가게'); assert.equal(r.text('.sfv-live'), '주소를 더했습니다. 바로 확인해 드립니다.', '더하신 답 자리에 옛 소식이 나오지 않는다'); assert.match(r.text('.sfv-then'), BACK);
  r.all('.sfv-del').at(-1).click(); await r.still(); assert.equal(r.text('.sfv-live'), '주소를 지웠습니다.'); assert.deepEqual(r.said, ['seen'], '한 번만 알린다');
  // 보고 계신 동안 같은 일이 또 났다. 말은 그대로 서 있고, 보셨다고 한 번 더 알린다. 그래야 다음에 여실 때 나오지 않는다
  cut(r.file('.json')); await r.raw.tick('edit'); await r.raw.idle(); for (const hear of r.hears) hear({ ids: ['site-watch'] }); await r.still(); assert.match(r.text('.sfv-then'), BACK); assert.deepEqual(r.said, ['seen', 'seen']);
  await r.panel.show('a', false); await r.panel.show('a'); await r.still(); assert.doesNotMatch(r.text('.sfv-then'), /되살/); assert.deepEqual(r.said, ['seen', 'seen']);
  // 아직 적으신 것이 없어도 소식은 보인다. 새 소식이 오면 그것을 보인다
  const one = await room(t, { urls: [SHOP] }); await one.panel.show('a'); await one.still(); one.all('.sfv-del')[0].click(); await one.still(); cut(one.file('.json')); await one.raw.tick('edit'); await one.raw.idle(); await one.still();
  assert.match(one.text('.sfv-then'), BACK); assert.ok(one.text('.sfv-then').startsWith(SITE_FACE.empty)); assert.deepEqual(one.said, ['seen']);
});

test('쉬는 중인데 적어 두신 주소가 없으면, 누르실 수 없는 것을 누르시라고 하지 않는다', async t => {
  const r = await room(t); r.w.lv = 0; await r.panel.show('a'); await r.still();
  assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-then'), r.buttons()], ['지금은 쉬고 있습니다.', SITE_FACE.empty, ['주소 추가']]);
  await r.raw.turn('site-watch'); await r.still(); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-then')], ['아직 내 사이트 주소가 없습니다.', SITE_FACE.empty]);
  await r.send('shop.example.com'); assert.deepEqual([r.text('.sfv-say'), r.full()], ['지금은 쉬고 있습니다. 누르시면 바로 한 번 봅니다.', ['지금 모두 점검']]);
  // 저장 파일을 읽지 못했으면 적으신 것이 없는 것이 아니다. 까닭을 말한다
  const f = await r.raw.look('site-watch'), say = '다른 프로그램이 잠시 쓰고 있습니다. 곧 다시 봅니다.'; r.refuse.look = { ...f, mine: null, items: [], ok: false, state: 'stopped', why: { key: 'LOCKED', turn: 'wait', say, button: '다시 하기', does: 'retry', door: null, waits: true } };
  for (const hear of r.hears) hear({ ids: ['site-watch'] }); await r.still(); assert.deepEqual([r.text('.sfv-say'), r.text('.sfv-then')], ['지금은 쉬고 있습니다.', say]);
});

test('쉬는 중과 다음 때: 봇이 쉬고 있어도 누르시면 한 번 본다', async t => {
  const r = await room(t, { urls: [SHOP] }); r.w.lv = 0; await r.panel.show('a'); await r.still(); assert.equal(r.text('.sfv-say'), '지금은 쉬고 있습니다. 누르시면 바로 한 번 봅니다.');
  await r.press('지금 모두 점검'); await r.raw.idle(); await r.still(); assert.equal(r.rows()[0].tone, 'ok'); r.w.t += HOUR; await r.panel.show('a'); assert.equal(r.rows().length, 1);
});

test('글과 꾸밈: 화면 글에 가운뎃점과 줄표가 없고, 모든 규칙은 #portal-entry 아래이며, index.html이 부른다', () => {
  const read = f => fs.readFileSync(new URL('../renderer/' + f, import.meta.url), 'utf8'), src = read('solio-std-face-view.mjs').replace(/\/\*[\s\S]*?\*\//g, ''), css = read('solio-std-face.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML/); const says = [...src.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|`([^`\n]*[가-힣][^`\n]*)`/g)].map(m => m[1] || m[2]); assert.ok(says.length > 20); for (const s of says) assert.doesNotMatch(s, /[·—–]/, s);
  for (const block of css.split('}')) { const sel = block.split('{').at(-2)?.trim(); if (sel && !sel.startsWith('@media')) for (const one of sel.split(',')) assert.match(one, /#portal-entry/, one); }
  assert.doesNotMatch(css, /border-radius:(?!0|50%)|box-shadow:0 0 \d|filter:blur/); assert.match(css, /\[data-tone="ok"\]::before\{background:var\(--sf-good\)\}/); assert.match(css, /\[data-tone="bad"\] \.sfv-word\{color:var\(--sf-bad\)\}/); assert.match(css, /prefers-reduced-motion:reduce/);
  assert.ok(read('index.html').includes('<link rel="stylesheet" href="./solio-std-face.css">'));
});
