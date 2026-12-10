// 솔리오 「시스템 건강」의 Esc(GA3, 2026-12-02): 실제 화면(renderer/orb-face-view.mjs)과 실제 컨트롤러(renderer/orb-face.mjs)를
// 제품과 같은 mountOrbFace로 붙이고, 시험용 작은 DOM(fixtures/mini-dom.mjs)에 진짜 keydown 이벤트를 보내 onKeyDown 길을 그대로 지난다.
// 본 것: 「되돌리기」를 한 번 눌러 확인 단계가 된 채 Esc로 펼친 줄을 접으면 그 확인도 거둔다. 8초 안에 같은 줄을 다시 열고 한 번 눌러도
// 본체의 되돌리기를 부르지 않고 다시 확인 단계로 들어간다. 줄이 닫힌 채 누른 Esc도 확인을 거둔다(컨트롤러 escape 길).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';
import { RSI_ARM_MS } from '../renderer/rsi-health-model.mjs';

const ACCOUNT = '20000000-0000-4000-8000-000000000002';
const UP = '1'.repeat(40), KEPT = '2'.repeat(40);
const at = (m, d, h = 0, min = 0) => new Date(2026, m - 1, d, h, min).toISOString();

const SUMMARY = () => ({
  version: 1, readAt: new Date().toISOString(), status: 'ok', paused: false, off: false, offAt: null, pauseInfo: null, running: false,
  latest: {
    day: '2026-12-02', from: 'daily', at: new Date(Date.now() - 3600e3).toISOString(), 원격미확인: false,
    지침: { 비만문서: [], 낡은곳: { 상태: '측정됨', 물러남수: 4, 사라짐수: 1, 계획표수: 0 }, 만료수: 0, 누적수: 0, 깨진길수: 0, 중복수: 0, 사람차례수: 0 },
    완성도: { 상태: '측정됨', 평균첫판통과율: 81, 전체넘김: 2, 막기뒤넘김: 0, 올릴차례: [] },
    고르심: { 상태: '측정됨', 전체적중률: 70, 기다림수: 2 },
    수집: { 상태: '측정됨', 켜진수: 3, 문제수: 0, 문제: [] },
    속도: { 관문대조: { 상태: '측정됨', 전체편수: 10, 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '측정됨', 사슬2회이상: 1, 목록: [] }, 크레딧작업: { 상태: '측정됨', 실패수: 0, 실패목록: [] } },
    자동고침: [], 재설계: [],
  },
  snapshotProblem: null, trend: [],
  runs: [
    { id: '202612012340-abcdef', 종류: 'doc-diet', 상태: '올림', 시작: at(12, 1, 23, 40), 커밋: UP, 경로들: ['docs/현장노트/배포_공개.md'], 무엇: '배포 노트 정리', 제안들: [] },
    { id: '202611250340-abcdee', 종류: 'doc-diet', 상태: '유지', 시작: at(11, 25, 3, 40), 커밋: KEPT, 경로들: ['docs/현장노트/AI_CLI.md'], 무엇: '', 제안들: [] },
  ],
  lessons: [], proposals: [], decisions: {},
});

const tick = () => new Promise(resolve => setImmediate(resolve));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); await new Promise(r => setTimeout(r, 2)); } }
async function until(check, what, tries = 1000) {
  for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await settle(1); }
  assert.fail(`기다린 모습이 오지 않았습니다: ${what}`);
}

/** 사람이 누를 수 없는 요소: 붙어 있지 않거나, 숨은(hidden) 조상이나 inert 조상 안에 있다 */
function blocked(el) {
  if (!el?.isConnected) return true;
  for (let n = el; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.inert) return true;
  return false;
}
/** 사람의 누름: 누를 수 있는 요소만 누른다(inert인 층이나 접힌 줄 안의 단추를 시험이 몰래 누르지 않는다) */
function userClick(el) {
  assert.ok(el, 'the element to press is there');
  assert.equal(blocked(el), false, `a person can press it: ${el.localName}.${el.className} 「${el.textContent}」`);
  el.click();
}
/** 자판 초점을 옮긴다. 받을 수 없는 요소면 시험이 멈춘다 */
function userFocus(el) {
  el.focus();
  assert.equal(el.ownerDocument.activeElement, el, `the focus moved to ${el.localName}.${el.className}`);
}

/** 작은 DOM 창에 제품과 같은 길(mountOrbFace)로 검정 구 얼굴을 붙이고, 볼 계정으로 들어와 시스템 건강 방을 연다 */
async function openRsiRoom(t) {
  const { window, document } = createMiniWindow();
  // 화면 모듈이 뿌리의 문서를 못 찾을 때 보는 전역(무대가 canvas 문서를 찾는 길)
  globalThis.document = document;
  globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  const calls = [];
  const answer = () => ({ ok: true, available: true, summary: SUMMARY() });
  const rsiHealth = {
    snapshot: async () => { calls.push(['snapshot']); return answer(); },
    refresh: async () => { calls.push(['refresh']); return { ok: true, snapshot: answer() }; },
    setPaused: async paused => { calls.push(['setPaused', paused]); return { ok: true, snapshot: answer() }; },
    decide: async input => { calls.push(['decide', input]); return { ok: true, snapshot: answer() }; },
    revert: async input => { calls.push(['revert', input?.commit]); return { ok: true, outcome: { 결과: '되돌림' }, snapshot: answer() }; },
  };
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    rsiHealth, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  // 들어온 뒤의 층(app)이 서야 사람이 누를 수 있다. 그 전에는 층이 inert다
  const appLayer = root.querySelector('[data-layer="app"]');
  await until(() => face.clientMode() === 'app' && root.querySelector('.orb-stage').dataset.ui === 'app' && !appLayer.inert, 'the signed-in app layer');
  // 사람이 누르는 길: 「SOLIO ⌄」 이름을 눌러 펼침을 열고, 「사무실」을 누른다(12-06). 펼침의 사무실은 머리 탭과 같이 마지막으로 본 하위 탭(처음은 일감 확인)으로 가고
  // (GPT 2차 검수 GA6), 시스템 건강은 사무실 하위 탭 줄의 「현황」에서 고른다. 열린 칸이 시스템 건강뿐이면 현황이 바로 그 칸을 연다
  userClick(root.querySelector('.here-name'));
  const go = await until(() => { const b = root.querySelector('.fan-room[data-orb-arg="office-axis"]'); return b && !blocked(b) ? b : null; }, 'the 사무실 axis in the open SOLIO fan');
  assert.match(go.textContent, /^사무실/);
  userClick(go);
  const tab = await until(() => { const b = root.querySelector('[data-office-subnav] [data-orb-arg="status"]'); return b && !blocked(b) ? b : null; }, 'the 현황 tab in the office subnav');
  userClick(tab);
  const room = await until(() => { const r = root.querySelector('[data-room="solio-rsi"]'); const row = r?.querySelector('button.row[data-vis="runs"]'); return row && !blocked(row) ? r : null; }, 'the open 시스템 건강 room with its runs row');
  // 방에 들어오면 화면이 초점을 방의 제목으로 옮긴다. 그 뒤에 누르기 시작한다(사람도 방이 선 뒤에 누른다)
  await until(() => document.activeElement?.matches?.('[data-orb-heading]'), 'the focus moved to the room heading');
  await settle();
  const reverts = () => calls.filter(c => c[0] === 'revert');
  const runsRow = () => room.querySelector('button.row[data-vis="runs"]');
  const more = () => runsRow().nextElementSibling;
  const revertButton = commit => more().querySelector(`[data-orb-act="rsi-revert"][data-orb-arg="${commit}"]`);
  /** 지금 초점을 가진 요소에서 실제 keydown(꾹 누르면 repeat) · keyup 이벤트를 올린다(브라우저처럼 잡기 단계부터 문서까지 지난다) */
  const keydown = (key, init = {}) => {
    const event = new MiniKeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.activeElement.dispatchEvent(event);
    return event;
  };
  const keyup = key => document.activeElement.dispatchEvent(new MiniKeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
  const press = key => { const event = keydown(key); keyup(key); return event; };
  return { window, document, root, room, face, calls, reverts, runsRow, more, revertButton, press, keydown, keyup };
}

test('Esc that folds the open runs row also takes back an armed 되돌리기: reopening within 8 seconds and pressing once only asks again', async t => {
  const r = await openRsiRoom(t);
  const started = Date.now();
  // 줄을 눌러 고정해 연다
  userClick(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), true, 'the runs row is open');
  assert.equal(r.runsRow().classList.contains('pin'), true);
  // 「되돌리기」를 한 번 누른다(자판 사용자처럼 그 단추에 초점을 두고 누른다)
  userFocus(r.revertButton(UP));
  userClick(r.revertButton(UP));
  await settle();
  assert.deepEqual(r.reverts(), [], 'the first press does not revert');
  assert.equal(r.revertButton(UP).textContent, '한 번 더 누르면 되돌립니다');
  assert.equal(r.revertButton(UP).classList.contains('warn'), true, 'the button asks for a second press');
  assert.equal(r.more().contains(r.document.activeElement), true, 'the keyboard focus is inside the open row');

  // 실제 Esc 키: 화면의 onKeyDown이 펼친 줄을 접고, 컨트롤러에 rsi-disarm을 알린다
  const esc = r.press('Escape');
  assert.equal(esc.defaultPrevented, true, 'Esc was taken by the screen');
  await settle();
  assert.equal(r.more().classList.contains('open'), false, 'the row is folded');
  assert.equal(r.runsRow().getAttribute('aria-expanded'), 'false');
  assert.equal(r.document.activeElement, r.runsRow(), 'the focus goes back to the row it was in');
  assert.equal(r.revertButton(UP).textContent, '되돌리기', 'the question is taken back with the fold');
  assert.equal(r.revertButton(UP).classList.contains('warn'), false);

  // 8초 안에 같은 줄을 다시 열고 「되돌리기」를 한 번 누른다
  userClick(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), true, 'the same row is open again');
  userClick(r.revertButton(UP));
  await settle();
  assert.ok(Date.now() - started < RSI_ARM_MS, 'all of this happened inside the 8-second window');
  assert.deepEqual(r.reverts(), [], 'one press after Esc does not run the revert');
  assert.equal(r.revertButton(UP).textContent, '한 번 더 누르면 되돌립니다', 'it is back at the confirming step');
  assert.equal(r.revertButton(UP).classList.contains('warn'), true);

  // 새로 짝지은 두 번째 누름만 본체를 부른다
  userClick(r.revertButton(UP));
  await until(() => r.reverts().length === 1, 'the service revert call');
  assert.deepEqual(r.reverts(), [['revert', UP]]);
  assert.deepEqual(r.window.__errors, [], 'no listener threw');
});

test('Esc with the runs row already folded still takes back an armed 되돌리기 (the controller’s own Esc)', async t => {
  const r = await openRsiRoom(t);
  userClick(r.runsRow());
  await settle();
  userClick(r.revertButton(KEPT));
  await settle();
  assert.equal(r.revertButton(KEPT).classList.contains('warn'), true);
  // 줄 머리를 다시 눌러 접는다. 확인 단계는 그대로 남아 있다
  userFocus(r.runsRow());
  userClick(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), false);
  assert.equal(r.revertButton(KEPT).classList.contains('warn'), true, 'folding by a click keeps the question for its 8 seconds');
  // 펼친 줄이 없을 때의 Esc는 컨트롤러가 받아 확인을 거둔다
  const esc = r.press('Escape');
  assert.equal(esc.defaultPrevented, true);
  await settle();
  assert.equal(r.revertButton(KEPT).classList.contains('warn'), false, 'the question is taken back');
  userClick(r.runsRow());
  await settle();
  userClick(r.revertButton(KEPT));
  await settle();
  assert.deepEqual(r.reverts(), [], 'one press after Esc only asks again');
  assert.equal(r.revertButton(KEPT).classList.contains('warn'), true);
  assert.deepEqual(r.window.__errors, []);
});

test('holding Enter on 되돌리기 never turns the first press into a revert: auto-repeated keydowns are ignored, only a fresh Enter reverts (GA5)', async t => {
  const r = await openRsiRoom(t);
  userClick(r.runsRow());
  await settle();
  userFocus(r.revertButton(UP));
  // 첫 Enter: 브라우저처럼 막지 않은 Enter keydown이 단추를 누른다. 단추가 확인 단계로 바뀐다
  const first = r.keydown('Enter');
  assert.equal(first.defaultPrevented, false, 'a fresh Enter is the button’s own press');
  await settle();
  assert.deepEqual(r.reverts(), []);
  assert.equal(r.revertButton(UP).textContent, '한 번 더 누르면 되돌립니다');
  assert.equal(r.document.activeElement, r.revertButton(UP), 'the focus stays on the confirming button');
  // 키를 놓지 않아 생긴 자동 반복: 화면이 막아 누름이 되지 않는다
  for (let i = 0; i < 3; i++) {
    const again = r.keydown('Enter', { repeat: true });
    assert.equal(again.defaultPrevented, true, `repeat ${i + 1} is swallowed`);
    await settle(2);
  }
  // Space의 자동 반복도 같다
  assert.equal(r.keydown(' ', { repeat: true }).defaultPrevented, true);
  r.keyup(' ');
  await settle();
  assert.deepEqual(r.reverts(), [], 'holding the key never reverts');
  assert.equal(r.revertButton(UP).textContent, '한 번 더 누르면 되돌립니다', 'it is still asking');
  r.keyup('Enter');
  // 손을 뗀 뒤 새로 누른 Enter만 두 번째 누름이다
  assert.equal(r.keydown('Enter', { repeat: false }).defaultPrevented, false);
  r.keyup('Enter');
  await until(() => r.reverts().length === 1, 'the service revert call');
  assert.deepEqual(r.reverts(), [['revert', UP]]);
  assert.deepEqual(r.window.__errors, []);
});

test('Esc after moving to a button with Tab folds the row and it stays folded: the focus sent back to the row does not reopen it (GA8)', async t => {
  const r = await openRsiRoom(t);
  userClick(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), true);
  // 자판 사용자처럼 Tab으로 줄 안의 단추를 오간다(Tab이 자판 초점이라고 화면에 알린다)
  userFocus(r.revertButton(UP));
  r.press('Tab');
  userFocus(r.revertButton(KEPT));
  await settle();
  assert.equal(r.more().contains(r.document.activeElement), true, 'the keyboard focus is inside the open row');
  const esc = r.press('Escape');
  assert.equal(esc.defaultPrevented, true);
  assert.equal(r.document.activeElement, r.runsRow(), 'the focus goes back to the row');
  await settle();
  assert.equal(r.more().classList.contains('open'), false, 'the row stays folded after the focus came back to it');
  assert.equal(r.runsRow().getAttribute('aria-expanded'), 'false');
  await settle(20);
  assert.equal(r.more().classList.contains('open'), false, 'and still folded a moment later');
  // 12-03 유호님 「마우스오버하면 계속 자동으로 목록이 내려가져서」: 자판 초점이 줄에 새로 와도 저절로 펼치지 않는다. Enter, Space(누름)로만 연다
  userFocus(r.room.querySelector('button.row[data-vis]:not([data-vis="runs"])'));
  userFocus(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), false, 'a keyboard focus alone does not open the row');
  userClick(r.runsRow());
  await settle();
  assert.equal(r.more().classList.contains('open'), true, 'pressing the row opens it');
  assert.deepEqual(r.window.__errors, []);
});

test('the small DOM: symbol keys on dataset never throw or leave a data- attribute, and a focused element that is removed or stops taking focus is blurred at once (B2 · B3)', () => {
  const { window, document } = createMiniWindow();
  const box = document.createElement('div');
  box.dataset.rhKey = 'a';
  assert.equal(Object.prototype.toString.call(box.dataset), '[object Object]');
  assert.equal(Symbol.toStringTag in box.dataset, false);
  assert.equal(Object.getOwnPropertyDescriptor(box.dataset, Symbol.toStringTag), undefined);
  assert.doesNotThrow(() => { box.dataset[Symbol.toStringTag] = 'x'; delete box.dataset[Symbol.toStringTag]; });
  assert.deepEqual(box.getAttributeNames(), ['data-rh-key']);
  assert.deepEqual({ ...box.dataset }, { rhKey: 'a' });
  const wrap = document.createElement('div'), button = document.createElement('button'), link = document.createElement('a');
  button.id = 'b'; box.id = 'd'; box.setAttribute('tabindex', '0'); link.id = 'a'; link.setAttribute('href', '#x');
  wrap.append(button, box, link);
  document.body.append(wrap);
  for (const [el, lose, restore] of [
    [button, () => { button.disabled = true; }, () => { button.disabled = false; }],
    [button, () => { wrap.hidden = true; }, () => { wrap.hidden = false; }],
    [button, () => { wrap.inert = true; }, () => { wrap.inert = false; }],
    [box, () => box.removeAttribute('tabindex'), () => box.setAttribute('tabindex', '0')],
    [link, () => link.removeAttribute('href'), () => link.setAttribute('href', '#x')],
    [button, () => button.remove(), () => wrap.prepend(button)],
    [box, () => wrap.remove(), () => document.body.append(wrap)],
  ]) {
    el.focus();
    assert.equal(document.activeElement, el, el.id);
    const got = [];
    const note = e => got.push(e.type);
    el.addEventListener('blur', note); el.addEventListener('focusout', note);
    lose();
    assert.deepEqual([got, document.active, document.activeElement], [['blur', 'focusout'], null, document.body], `${el.id}: blurred at once`);
    el.removeEventListener('blur', note); el.removeEventListener('focusout', note);
    restore();
    assert.equal(document.activeElement, document.body, `${el.id}: the focus does not come back by itself`);
  }
  assert.deepEqual(window.__errors, []);
});

/* ── 계정 관리 방의 줄 끝 「지우기」(Fable solio-subs-fix-20261203 F2 · F3): 실제 화면과 컨트롤러를 작은 DOM에 붙여 본다 ── */
const subRow = (id, service) => ({ id, service, source: 'auto', label: service, kind: 'weekly', state: 'ok', plan: 'pro', email: id + '@example.com', folder: true, live: { readAt: Date.now() - 60e3, weekly: { usedPercent: 20, resetsAt: Date.now() + 3 * 864e5 } } });
async function openManageRoom(t) {
  const { window, document } = createMiniWindow();
  globalThis.document = document;
  globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  let snap = { ok: true, seq: 1, rows: [subRow('c', 'claude'), subRow('g', 'gpt')], check: { at: Date.now() - 60e3 }, usage: { accounts: {} }, settings: {}, tools: {}, login: null };
  const saved = [];
  const subscriptions = {
    snapshot: async () => snap,
    check: async () => ({ ...snap, seq: snap.seq + 1 }),
    onChanged: () => () => {},
    save: async patch => { saved.push(patch); snap = { ...snap, seq: snap.seq + 1, rows: patch.remove ? snap.rows.filter(r => r.id !== patch.remove) : snap.rows }; return snap; },
  };
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    subscriptions, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const appLayer = root.querySelector('[data-layer="app"]');
  await until(() => face.clientMode() === 'app' && !appLayer.inert, 'the signed-in app layer');
  await settle(20);
  face.handle('subs-manage');
  const room = await until(() => { const r = root.querySelector('[data-room="manage"]'); const b = r?.querySelector('button.row[data-key="a:g"]'); return b && !blocked(b) ? r : null; }, 'the account management room with the gpt row');
  await settle();
  const row = key => room.querySelector(`button.row[data-key="${key}"]`);
  const del = key => room.querySelector(`.row-del[data-row-key="${key}"]`);
  const warnLine = key => del(key)?.nextElementSibling;
  return { window, document, root, room, face, saved, row, del, warnLine };
}

test('an ordinary note under a row does not light its row-end 「지우기」 as if it asked (Fable F2)', async t => {
  const r = await openManageRoom(t);
  assert.equal(r.del('a:g').classList.contains('warn'), false);
  // 공식 화면 확인을 알 수 없는 값으로 부르면 그 줄에 일반 알림이 선다(지우기를 묻지 않았다)
  r.face.handle('room', { room: 'manage', key: 'a:g', act: 'read-credit-api', arg: '', fields: {} });
  await until(() => r.warnLine('a:g')?.textContent, 'the note line under the row');
  assert.equal(r.del('a:g').classList.contains('warn'), false, 'the button is not lit for a plain note');
  // 실제로 물으면 그때만 밝힌다
  userClick(r.del('a:g'));
  await until(() => r.del('a:g').classList.contains('warn'), 'the armed row-end button');
  assert.match(r.warnLine('a:g').textContent, /한 번 더 누르면 지웁니다\.$/);
  assert.deepEqual(r.window.__errors, []);
});

test('a quick double press on the row-end 「지우기」 keeps the question instead of taking it back (Fable F3)', async t => {
  const r = await openManageRoom(t);
  userClick(r.del('a:g'));
  await until(() => r.del('a:g').classList.contains('warn'), 'the armed row-end button');
  // 0.6초 안의 두 번째 누름: 컨트롤러는 받지 않고, 화면이 접힌 자기 줄을 접다가 물음을 거두어서도 안 된다
  userClick(r.del('a:g'));
  await settle(20);
  assert.deepEqual(r.saved, [], 'nothing was removed');
  assert.equal(r.del('a:g').classList.contains('warn'), true, 'the question is still up');
  assert.match(r.warnLine('a:g').textContent, /한 번 더 누르면 지웁니다\.$/);
  assert.deepEqual(r.window.__errors, []);
});
