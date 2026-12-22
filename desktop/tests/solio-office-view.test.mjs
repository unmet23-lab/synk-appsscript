// 솔리오 사무실의 그리기(renderer/solio-office-view.mjs). 설계 7절의 출시판 가림과 4절의 누름, 키, 메뉴.
// 기능 목록은 이 시험에서 지어낸 가짜다. 모든 가짜 글에 「비밀목록」을 넣어 화면 어디에 새는지 찾는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createOfficeView } from '../renderer/solio-office-view.mjs';
import { officeScene, BOT_ORDER, BOTS, OFFICE_TEXT, allOfficeStrings } from '../renderer/solio-office-model.mjs';

const NOW = Date.parse('2026-12-17T21:00:00+09:00');
const HOUR = 36e5;
const MARK = '비밀목록';
const GUARD = { on: true, time: '23:00', lv: 0, next: NOW + 2 * HOUR, last: NOW - 22 * HOUR };
const GRANT = { ok: true, known: true, open: true, on: true, level: 2, top: 2, lastAt: new Date(NOW - 60e3).toISOString(), next: new Date(NOW + HOUR).toISOString() };
const tally = () => ({ bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { listed: 1, fine: 2 }, failedSrc: [] });
const DEV = { bots: Object.fromEntries(BOT_ORDER.map(b => [b, {
  job: `${MARK} ${b} 봇의 자세한 소개`, reads: [`${MARK} 읽는 칸`], sees: `${MARK} 보는 곳`, lv: [`${MARK} 하에서 하는 일`, `${MARK} 중에서 하는 일`, `${MARK} 상에서 하는 일`],
  caps: [{ name: `${MARK}기능 ${b}`, when: [`${MARK} 하 때`, `${MARK} 중 때`, `${MARK} 상 때`], where: `${MARK} 자리` }, { name: `${MARK}기능 둘 ${b}`, when: `${MARK} 늘 때`, where: '' }],
}])) };
const scene = (ui = {}, dev = DEV) => officeScene({ tally: tally(), guard: GUARD, grant: GRANT, dev, ui, now: NOW, tz: -540 });

function mount() {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 });
  const host = document.createElement('section');
  host.className = 'room room-more';
  document.body.append(host);
  const sent = [];
  const view = createOfficeView(host, m => sent.push(m), document, { reduced: () => true });
  return { window, document, host, view, sent };
}
/* 화면에 보이거나 읽히는 글 전부: 글자와 읽기 도우미가 읽는 속성 */
function allText(node) {
  const out = [node.textContent || ''];
  const walk = n => {
    for (const a of ['aria-label', 'aria-description', 'title', 'alt', 'placeholder', 'data-tip']) { const v = n.getAttribute?.(a); if (v) out.push(v); }
    for (const c of n.children || []) walk(c);
  };
  walk(node);
  return out.join('\n');
}

test('출시판(「출시판으로 보기」와 목록이 없는 판)은 가짜 기능 목록의 글이 장면에도 화면에도 없고, 봇마다 넓은 소개만 보인다', () => {
  for (const [ui, dev] of [[{ release: true }, DEV], [{}, null]]) {
    for (const b of BOT_ORDER) {
      const sc = scene({ ...ui, sel: b }, dev);
      assert.equal(JSON.stringify(sc).includes(MARK), false, `${b} 장면에 목록 글이 없다`);
      const m = mount();
      m.view.render(sc);
      const text = allText(m.host);
      assert.equal(text.includes(MARK), false, `${b} 화면에 목록 글이 없다`);
      assert.ok(text.includes(BOTS[b].pub), `${b}의 넓은 소개가 보인다`);
      assert.equal(m.host.querySelector('.j-cap'), null, '지원하는 기능 칸이 없다');
      assert.equal(text.includes(OFFICE_TEXT.caps), false);
      assert.equal(text.includes(OFFICE_TEXT.sees), false);
    }
  }
  // 목록이 없는 판에는 개발판 표시와 바꾸기 단추도 없다
  const m = mount();
  m.view.render(scene({}, null));
  assert.equal(m.host.querySelector('[data-c="release"]'), null);
  assert.equal(allText(m.host).includes(OFFICE_TEXT.dev), false);
});

test('개발판은 자세한 소개, 보는 곳, 읽는 정보, 지금 칸의 하는 일과 기능을 보이고, 출시판으로 보기 단추를 둔다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'guard' }));
  const text = allText(m.host);
  for (const t of [`${MARK} guard 봇의 자세한 소개`, `${MARK} 보는 곳`, `${MARK} 읽는 칸`, `${MARK} 하에서 하는 일`, `${MARK}기능 guard`, `${MARK} 하 때`, `${MARK} 자리`, `${MARK} 늘 때`, OFFICE_TEXT.capsSub]) assert.ok(text.includes(t), `「${t}」가 보인다`);
  assert.equal(text.includes(`${MARK} 상 때`), false, '때가 강도마다 다르면 지금 칸의 때만 보인다');
  const rel = m.host.querySelector('[data-c="release"]');
  assert.equal(rel.textContent, OFFICE_TEXT.toRelease);
  rel.click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'release' });
  m.view.render(scene({ sel: 'guard', release: true }));
  assert.equal(m.host.querySelector('[data-c="release"]').textContent, OFFICE_TEXT.toDev, '출시판으로 보는 동안에는 개발판으로 돌아가는 단추');
  assert.equal(allText(m.host).includes(MARK), false);
});

test('누름과 키: 줄은 봇을, 강도 칸은 칸을 보내고, J와 K, 위아래는 고른 봇을 옮기며, Ctrl Z는 되돌리기, 오른쪽 클릭과 Shift F10은 그 줄의 메뉴다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'guard' }));
  m.host.querySelector('[data-c="bot:money"]').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'bot:money' });
  m.host.querySelector('[data-c="lv:guard:2"]').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'lv:guard:2' });
  const key = (target, k, mods = {}) => target.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));
  key(m.document.body, 'j');
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'down' });
  key(m.document.body, 'K');
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'up' });
  key(m.document.body, 'z', { ctrlKey: true });
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'undo' });
  const row = m.host.querySelector('[data-c="bot:grant"]');
  row.dispatchEvent(new m.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'menu', id: 'grant' });
  row.focus();
  key(row, 'F10', { shiftKey: true });
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'menu', id: 'grant' });
  // 강도 칸 위의 오른쪽, 왼쪽 화살표는 고른 칸을 옮긴다. 끝이면 보내지 않는다
  const radio = m.host.querySelector('[data-c="lv:guard:0"]');
  radio.focus();
  const before = m.sent.length;
  key(radio, 'ArrowLeft');
  assert.equal(m.sent.length, before, '맨 앞에서 왼쪽은 보내지 않는다');
  key(radio, 'ArrowRight');
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'lv:guard:1' });
  // 조정기가 그 칸을 고른 장면을 그리면 초점도 고른 칸으로 간다(라디오 묶음). 기획 봇처럼 본체를 기다리는 동안에는 그대로 둔다
  m.view.render(officeScene({ tally: tally(), guard: { ...GUARD, lv: 1 }, grant: GRANT, dev: DEV, ui: { sel: 'guard' }, now: NOW, tz: -540 }));
  assert.equal(m.document.activeElement?.dataset?.c, 'lv:guard:1', '초점은 새로 고른 칸으로 옮겨 간다');
  assert.equal(m.document.activeElement.getAttribute('aria-checked'), 'true');
  m.view.render(scene({ sel: 'grant' }));
  const g1 = m.host.querySelector('[data-c="lv:grant:1"]');
  g1.focus();
  key(g1, 'ArrowLeft');
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'lv:grant:0' });
  m.view.render(scene({ sel: 'grant' }));
  assert.equal(m.document.activeElement?.dataset?.c, 'lv:grant:1', '본체가 적기 전에는 초점이 옮겨 가지 않는다');
  m.view.render(officeScene({ tally: tally(), guard: GUARD, grant: { ...GRANT, level: 1 }, dev: DEV, ui: { sel: 'grant' }, now: NOW, tz: -540 }));
  assert.equal(m.document.activeElement?.dataset?.c, 'lv:grant:0', '본체가 적은 장면이 오면 그 칸으로 간다');
  // 실제로는 본체가 적은 바로 뒤 서버의 답을 기다리는 동안 칸이 잠긴다(확인하는 중). 그 잠금에도 초점은 고른 칸을 따라간다
  m.view.render(scene({ sel: 'grant' }));
  const g2 = m.host.querySelector('[data-c="lv:grant:1"]');
  g2.focus();
  key(g2, 'ArrowLeft');
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'lv:grant:0' });
  m.view.render(officeScene({ tally: tally(), guard: GUARD, grant: { ...GRANT, known: false, want: 1 }, dev: DEV, ui: { sel: 'grant' }, now: NOW, tz: -540 }));
  assert.equal(m.document.activeElement?.dataset?.c, 'lv:grant:0', '확인하는 중 잠금에도 초점은 고른 칸으로 간다');
  m.view.render(officeScene({ tally: tally(), guard: GUARD, grant: { ...GRANT, level: 1, want: 1 }, dev: DEV, ui: { sel: 'grant' }, now: NOW, tz: -540 }));
  assert.equal(m.document.activeElement?.dataset?.c, 'lv:grant:0', '서버가 답한 뒤에도 그 칸에 머문다');
  // 적는 칸에서는 J와 Ctrl Z를 가로채지 않는다
  const input = m.document.createElement('input');
  m.host.append(input);
  input.focus();
  const n = m.sent.length;
  key(input, 'j'); key(input, 'z', { ctrlKey: true });
  assert.equal(m.sent.length, n);
});

test('메뉴와 알림: 메뉴는 그 봇의 강도 칸을 보이고 고를 수 없는 칸은 막으며 Esc로 닫고, 되돌릴 수 있는 알림에는 되돌리기 단추가 있다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'guard', menu: 'grant' }));
  const items = [...m.host.querySelectorAll('.of-menu [role="menuitemradio"]')];
  assert.deepEqual(items.map(b => [b.dataset.c, b.disabled, b.getAttribute('aria-checked')]), [['lv:grant:0', false, 'false'], ['lv:grant:1', false, 'true'], ['lv:grant:2', true, 'false']]);
  assert.equal(m.document.activeElement, items[1], '메뉴가 열리면 지금 칸에 초점');
  items[1].dispatchEvent(new m.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'esc' });
  // 잠긴 봇의 메뉴는 칸마다 같은 까닭을 되풀이하지 않고 아래에 한 번만 둔다(읽기 도우미에는 칸마다 설명으로)
  m.view.render(scene({ sel: 'guest', menu: 'guest' }));
  const locked = [...m.host.querySelectorAll('.of-menu [role="menuitemradio"]')];
  assert.equal(locked.length, 3);
  assert.ok(locked.every(b => b.disabled && !b.querySelector('small') && b.getAttribute('aria-description') === '정해진 때에 알아서 일합니다. 업무 강도는 아직 고르실 수 없습니다.'));
  const notes = [...m.host.querySelectorAll('.of-menu .of-mn')];
  assert.deepEqual(notes.map(n => [n.textContent, n.getAttribute('aria-hidden')]), [['정해진 때에 알아서 일합니다. 업무 강도는 아직 고르실 수 없습니다.', 'true']]);
  // 잠긴 봇의 강도 칸도 칸마다 까닭을 되풀이하지 않고, 까닭은 칸 아래 한 줄로만 말한다
  assert.deepEqual([...m.host.querySelectorAll('.lv [role="radio"] small')].map(s => s.textContent), ['', '', '']);
  assert.equal(m.host.querySelector('.lv-lock')?.textContent, '정해진 때에 알아서 일합니다. 업무 강도는 아직 고르실 수 없습니다.');
  m.view.render(scene({ sel: 'guard', menu: 'grant' }));
  assert.equal(m.host.querySelectorAll('.of-menu .of-mn').length, 0, '고를 수 있는 봇의 메뉴에는 아래 안내가 없다');
  m.view.render(scene({ sel: 'guard', toast: { text: '업무 강도를 하에서 중으로 올렸습니다.', undo: true } }));
  const undo = m.host.querySelector('[data-c="undo"]');
  assert.equal(undo.textContent, OFFICE_TEXT.undo);
  undo.click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'undo' });
  // 잠긴 봇의 칸은 누를 수 없다고 읽히고, 까닭 한 줄과 켜는 곳 단추가 선다
  m.view.render(officeScene({ tally: tally(), guard: { on: false }, grant: GRANT, dev: null, ui: { sel: 'guard' }, now: NOW, tz: -540 }));
  assert.equal(m.host.querySelector('[data-c="lv:guard:1"]').getAttribute('aria-disabled'), 'true');
  m.host.querySelector('[data-c="lvgo:settings"]').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'lvgo:settings' });
});

// 붙박이 글에 기능 이름이 들지 않았는지는 개발 PC의 비공개 목록과 대조하는 desktop/tools/solio-office-leak.cjs가 본다. 여기서는 글자 꼴만 본다
test('지우기: 앞 계정의 줄, 자세히, 알림, 메뉴를 모두 비우고 다음 장면은 처음부터 다시 짓는다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'guard', menu: 'grant', toast: { text: '업무 강도를 하에서 중으로 올렸습니다.', undo: true } }));
  assert.equal(m.host.querySelectorAll('.o-item').length, 6);
  assert.ok(m.host.querySelector('.of-detail').childElementCount > 0);
  m.view.clear();
  assert.equal(m.host.querySelectorAll('.o-item').length, 0);
  assert.equal(m.host.querySelector('.of-detail').childElementCount, 0);
  assert.equal(m.host.querySelector('.of-toast').hidden, true);
  assert.equal(m.host.querySelector('.of-menu').hidden, true);
  assert.equal(m.host.querySelector('.of-head').textContent, '');
  assert.equal(/비밀목록|업무 강도를 하에서/.test(m.host.textContent), false, '앞 장면의 글이 숨은 채 남지 않는다');
  m.view.render(scene({ sel: 'money' }));
  assert.equal(m.host.querySelectorAll('.o-item').length, 6, '다음 장면은 줄을 다시 짓는다');
  assert.equal(m.host.querySelector('.o-item.sel')?.dataset.bot, 'money');
  assert.ok(m.host.querySelector('.of-detail').childElementCount > 0);
});

test('사무실의 붙박이 글에는 가운뎃점과 줄표가 없다(비슷한 꼴의 다른 글자까지)', () => {
  for (const s of allOfficeStrings()) assert.equal(/[·ㆍ•‧∙—―–‒]/.test(s), false, `「${s}」에 가운뎃점이나 줄표가 없다`);
});

test('줄에서 Enter를 누르면 그 봇을 고르고 초점이 자세히의 지금 업무 강도 칸으로 간다. 오른쪽 클릭 메뉴는 그 봇이 오늘 목록에 올린 일이 있을 때만 맨 위에 「오늘 목록에서 보기」를 둔다(설계 4-1)', () => {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 });
  const host = document.createElement('section');
  host.className = 'room room-more';
  document.body.append(host);
  const sent = [];
  let view = null;
  // 조정기처럼: 줄을 받으면 그 봇을 고른 장면을 그 자리에서 그린다
  view = createOfficeView(host, msg => { sent.push(msg); const k = /^bot:([a-z]+)$/.exec(msg.id || ''); if (k) view.render(scene({ sel: k[1] })); }, document, { reduced: () => true });
  view.render(scene({ sel: 'guest' }));
  const enter = c => { const b = host.querySelector(`[data-c="${c}"]`); b.focus(); b.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
  const inDetail = () => { const a = document.activeElement; return host.querySelector('.of-detail').contains(a) ? a.dataset.c : null; };
  enter('bot:grant');
  assert.deepEqual(sent.at(-1), { act: 'c', id: 'bot:grant' });
  assert.equal(inDetail(), 'lv:grant:1', '초점이 자세히의 지금 강도 칸으로 간다');
  enter('bot:grant');
  assert.equal(inDetail(), 'lv:grant:1', '이미 고른 줄에서도 Enter는 자세히로 들어간다');
  // 메뉴: 올린 일이 없으면 강도 칸만, 있으면 맨 위에 「오늘 목록에서 보기」가 서고 누르면 그 첫 줄로 간다
  view.render(scene({ sel: 'grant', menu: 'grant' }));
  assert.equal(host.querySelectorAll('.of-menu [role="menuitem"]').length, 0);
  const t2 = tally();
  t2.bots.grant = { m: 2, k: 0, miss: 0, failed: 0, ids: [{ id: 'row-7', title: '공고 하나' }, { id: 'row-8', title: '공고 둘' }] };
  view.render(officeScene({ tally: t2, guard: GUARD, grant: GRANT, dev: DEV, ui: { sel: 'grant', menu: 'grant' }, now: NOW, tz: -540 }));
  const menu = host.querySelector('.of-menu');
  const go = menu.querySelector('[role="menuitem"]');
  assert.deepEqual([go?.textContent, go?.dataset.c], ['오늘 목록에서 보기', 'torow:row-7']);
  assert.ok(menu.querySelector('button') === go, '맨 위에 선다');
  assert.equal(menu.querySelectorAll('[role="menuitemradio"]').length, 3);
  assert.ok(menu.contains(document.activeElement) && document.activeElement.dataset.c === 'lv:grant:1', '메뉴를 열면 초점은 그대로 지금 강도 칸');
  go.click();
  assert.deepEqual(sent.at(-1), { act: 'c', id: 'torow:row-7' });
  view.dispose();
});

/* ── 카본 검수 E: 메뉴의 초점과 자리, 막힌 칸의 튕김, 끌기 취소, 다시 그릴 때의 초점과 스크롤 ── */
const keyOn = (m, target, k, mods = {}) => target.dispatchEvent(new m.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));
// 작은 DOM의 요소 꼴에 잠깐 끼어든다. 돌려받은 함수로 되돌린다
function patchProto(el, name, make) {
  let p = Object.getPrototypeOf(el);
  while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p);
  const was = Object.getOwnPropertyDescriptor(p, name);
  Object.defineProperty(p, name, { ...make(was), configurable: true });
  return () => Object.defineProperty(p, name, was);
}

test('메뉴 초점: 고른 봇의 메뉴도 자세히의 같은 칸이 아니라 메뉴의 칸에 초점이 가고, 좁은 판에서도 그렇다. 고를 칸이 없는 잠긴 봇은 메뉴가 초점을 받고, 메뉴가 열린 채 다시 그려도 초점을 빼앗기지 않는다(카본 검수 E1)', () => {
  const m = mount();
  const menu = m.host.querySelector('.of-menu');
  const inMenu = () => { const a = m.document.activeElement; return menu.contains(a) ? (a === menu ? 'menu' : a.dataset.c) : null; };
  m.view.render(scene({ sel: 'grant', menu: 'grant' }));
  assert.equal(inMenu(), 'lv:grant:1', '고른 봇의 메뉴를 열면 메뉴의 지금 칸에 초점이 간다');
  keyOn(m, m.document.activeElement, 'ArrowUp');
  assert.equal(inMenu(), 'lv:grant:0', '화살표가 메뉴 안에서 돈다');
  m.view.render(scene({ sel: 'grant', menu: 'grant', toast: { text: '업무 강도를 하에서 중으로 올렸습니다.', undo: false } }));
  assert.equal(inMenu(), 'lv:grant:0', '메뉴가 열린 채 다시 그려도 초점은 메뉴에 남는다');
  keyOn(m, m.document.activeElement, 'Escape');
  assert.deepEqual(m.sent.at(-1), { act: 'key', key: 'esc' });
  // 좁은 판: 자세히가 숨어 있어도 메뉴의 칸으로 간다
  m.view.render(scene({ sel: 'grant', narrow: true }));
  m.host.querySelector('[data-c="bot:grant"]').focus();
  m.view.render(scene({ sel: 'grant', narrow: true, menu: 'grant' }));
  assert.equal(inMenu(), 'lv:grant:1', '좁은 판에서도 메뉴의 칸에 초점이 간다');
  // 잠긴 봇: 고를 칸이 없으니 메뉴가 초점을 받고, Tab으로 닫힌다
  m.view.render(scene({ sel: 'guest' }));
  m.host.querySelector('[data-c="bot:guest"]').focus();
  m.view.render(scene({ sel: 'guest', menu: 'guest' }));
  assert.equal(inMenu(), 'menu', '잠긴 봇의 메뉴는 메뉴가 초점을 받는다');
  const n = m.sent.length;
  keyOn(m, m.document.activeElement, 'Tab');
  assert.deepEqual(m.sent.slice(n), [{ act: 'key', key: 'esc' }], 'Tab으로 메뉴를 닫는다');
});

test('막힌 칸을 누르면 조정기가 까닭을 띄우며 다시 그린 뒤의 손잡이가 튕긴다. 같은 칸을 또 눌러 다시 그리지 않으면 지금 손잡이가 튕긴다(카본 검수 E2)', () => {
  const { document } = createMiniWindow({ width: 1440, height: 940 });
  const host = document.createElement('section');
  host.className = 'room room-more';
  document.body.append(host);
  let view = null, redraw = true;
  // 조정기처럼: 막힌 칸을 받으면 까닭을 띄우며 그 자리에서 다시 그린다
  view = createOfficeView(host, msg => { if (redraw && msg.id === 'lv:grant:2') view.render(scene({ sel: 'grant', bump: { b: 'grant', v: 2 } })); }, document, { reduced: () => false });
  view.render(scene({ sel: 'grant' }));
  const knob = () => host.querySelector('.lv-knob');
  const moves = [];
  const undoW = patchProto(knob(), 'offsetWidth', () => ({ get() { return this.classList?.contains('lv-knob') ? 100 : 0; } }));
  const undoA = patchProto(knob(), 'animate', was => ({ value(...a) { moves.push(this); return was.value.apply(this, a); }, writable: true }));
  try {
    host.querySelector('.lv [data-c="lv:grant:2"]').click();
    assert.equal(host.querySelector('.lv-lock')?.getAttribute('role'), 'status', '조정기가 까닭을 띄우며 다시 그렸다');
    assert.equal(moves.length, 1, '한 번 튕긴다');
    // 요소끼리 견주는 단언은 틀렸을 때 DOM 전체를 펼쳐 보이느라 멈춘다. 같은가만 본다
    assert.ok(moves[0] === knob(), '튕김은 지금 화면에 있는 손잡이에서 한다');
    redraw = false;
    host.querySelector('.lv [data-c="lv:grant:2"]').click();
    assert.equal(moves.length, 2);
    assert.ok(moves[1] === knob(), '다시 그리지 않아도 지금 손잡이가 튕긴다');
  } finally { undoA(); undoW(); }
  view.dispose();
});

test('자리 폭: 860px을 넘나들 때만 알리고, 사무실이 가려졌다 다시 서면 그때의 폭을 한 번 더 알린다(Fable 검수 F5)', () => {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 });
  let seen = null;
  window.ResizeObserver = class { constructor(cb) { seen = cb; } observe() {} unobserve() {} disconnect() {} };
  const host = document.createElement('section');
  host.className = 'room room-more';
  document.body.append(host);
  let w = 1440;
  Object.defineProperty(host, 'clientWidth', { get: () => w, configurable: true });
  const sent = [];
  const view = createOfficeView(host, m => sent.push(m), document, { reduced: () => true });
  const sizes = () => sent.filter(x => x.act === 'size').map(x => x.narrow);
  view.render(scene({ sel: 'grant' }));
  assert.deepEqual(sizes(), [false]);
  view.render(scene({ sel: 'grant' }));
  seen([]);
  assert.deepEqual(sizes(), [false], '폭이 그대로면 다시 알리지 않는다');
  w = 390; seen([]);
  assert.deepEqual(sizes(), [false, true]);
  // 다른 자리로 가서 사무실이 가려지면 잰 폭을 잊고, 다시 서면 같은 폭이라도 한 번 알린다
  w = 0; seen([]);
  assert.deepEqual(sizes(), [false, true]);
  w = 390; view.render(scene({ sel: 'grant' }));
  assert.deepEqual(sizes(), [false, true, true]);
  view.render(scene({ sel: 'grant' }));
  assert.deepEqual(sizes(), [false, true, true]);
  view.dispose();
});

test('메뉴는 사무실의 오른쪽과 아래로 넘치지 않는다. 아래가 모자라면 줄이나 누른 자리의 위로 연다(카본 검수 E3)', () => {
  const m = mount();
  m.view.render(scene({ sel: 'grant' }));
  const of = m.host.querySelector('.of'), menu = m.host.querySelector('.of-menu');
  const own = (el, k, v) => Object.defineProperty(el, k, { value: v, configurable: true });
  own(of, 'clientWidth', 390); own(of, 'clientHeight', 700);
  own(menu, 'offsetWidth', 240); own(menu, 'offsetHeight', 180);
  const row = m.host.querySelector('[data-c="bot:guard"]');
  row.getBoundingClientRect = () => ({ x: 0, y: 620, left: 0, top: 620, right: 390, bottom: 690, width: 390, height: 70 });
  const at = () => [parseFloat(menu.style.left), parseFloat(menu.style.top)];
  const right = (x, y) => row.dispatchEvent(new m.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  // 맨 아래 줄에서 키로 열면 줄 위로 연다
  m.view.render(scene({ sel: 'grant', menu: 'guard' }));
  assert.deepEqual(at(), [64, 620 - 180]);
  // 오른쪽 끝을 오른쪽 클릭하면 안으로 당긴다
  m.view.render(scene({ sel: 'grant' }));
  right(380, 300);
  m.view.render(scene({ sel: 'grant', menu: 'guard' }));
  assert.deepEqual(at(), [390 - 240 - 8, 300]);
  // 아래 끝을 오른쪽 클릭하면 누른 자리 위로 연다
  m.view.render(scene({ sel: 'grant' }));
  right(100, 650);
  m.view.render(scene({ sel: 'grant', menu: 'guard' }));
  assert.deepEqual(at(), [100, 650 - 180]);
});

test('손잡이를 끌다가 취소되면(세로 스크롤로 넘어감) 아무것도 보내지 않고 내려놓는다. 놓으면 가까운 칸을 보낸다(카본 검수 E4)', () => {
  const m = mount();
  m.view.render(scene({ sel: 'grant' }));
  const kn = m.host.querySelector('.lv-knob');
  const undoW = patchProto(kn, 'offsetWidth', () => ({ get() { return this.classList?.contains('lv-knob') ? 100 : this.classList?.contains('lv') ? 310 : 0; } }));
  const undoR = patchProto(kn, 'getBoundingClientRect', was => ({ value() { return this.classList?.contains('lv') ? { x: 0, y: 0, left: 0, top: 0, right: 310, bottom: 68, width: 310, height: 68 } : was.value.call(this); }, writable: true }));
  const P = (type, x) => new m.window.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0, pointerType: 'touch' });
  const drag = end => {
    m.host.querySelector('.lv-knob').dispatchEvent(P('pointerdown', 155));
    m.window.dispatchEvent(P('pointermove', 60));
    m.window.dispatchEvent(P(end, 60));
  };
  try {
    const n = m.sent.length;
    drag('pointercancel');
    assert.deepEqual(m.sent.slice(n), [], '취소된 끌기는 강도를 바꾸지 않는다');
    assert.equal(m.host.querySelector('.lv').classList.contains('hold'), false, '든 손잡이를 내려놓는다');
    drag('pointerup');
    assert.deepEqual(m.sent.slice(n), [{ act: 'c', id: 'lv:grant:0' }], '놓으면 가까운 칸을 보낸다');
  } finally { undoR(); undoW(); }
});

test('다시 그릴 때: 제자리의 목록 줄은 떼었다 붙이지 않아 초점이 풀리지 않고, 제자리에 되살리는 초점은 스크롤을 옮기지 않으며, 키로 옮긴 줄만 보이게 한다(카본 검수 E5)', () => {
  const m = mount();
  m.view.render(scene({ sel: 'guest' }));
  const row = m.host.querySelector('[data-c="bot:guest"]');
  row.focus();
  let blurs = 0;
  row.addEventListener('blur', () => blurs++);
  m.view.render(officeScene({ tally: { ...tally(), total: { listed: 3, fine: 2 } }, guard: GUARD, grant: GRANT, dev: DEV, ui: { sel: 'guest' }, now: NOW, tz: -540 }));
  assert.equal(blurs, 0, '목록이 바뀌어도 제자리 줄의 초점은 풀리지 않는다');
  assert.ok(m.document.activeElement === row, '초점이 그 줄에 그대로 있다');
  const calls = [];
  const undo = patchProto(row, 'focus', was => ({ value(o) { calls.push([this.dataset?.c, o?.preventScroll]); return was.value.call(this, o); }, writable: true }));
  try {
    m.view.render(scene({ sel: 'grant' }));
    m.host.querySelector('[data-c="lv:grant:1"]').focus();
    calls.length = 0;
    m.view.render(scene({ sel: 'grant', say: { b: 'grant', v: 1, at: NOW } }));
    assert.deepEqual(calls, [['lv:grant:1', true]], '자세히를 다시 그려 제자리에 되살리는 초점은 스크롤하지 않는다');
    m.host.querySelector('[data-c="bot:grant"]').focus();
    calls.length = 0;
    keyOn(m, m.document.activeElement, 'j');
    const next = BOT_ORDER[BOT_ORDER.indexOf('grant') + 1];
    m.view.render(scene({ sel: next }));
    assert.deepEqual(calls, [[`bot:${next}`, false]], 'J로 옮긴 줄은 보이게 한다');
  } finally { undo(); }
});
