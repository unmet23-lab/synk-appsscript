// 사무실 기능 화면이 함께 쓰는 그리기 도구(renderer/office-feature-kit.mjs)의 초점 지킴. DOM은 작은 시험 DOM(fixtures/mini-dom.mjs)이다.
// 일을 시키는 단추(저장, 조사 시작)는 일하는 동안 잠긴다. 잠긴 단추는 초점을 받지 못해, 다시 그릴 때 초점이 맨 위 제목으로 가며 화면이 맨 위로 튀고
// 일이 끝나도 누른 단추로 돌아오지 않던 흠(12-17)을 막는다. 시험 DOM은 화면을 굴리지 않으니, 화면 코드가 초점을 줄 때 굴리지 말라(preventScroll)고 했는지로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createFeatureKit } from '../renderer/office-feature-kit.mjs';

/* 초점 자리를 짧은 이름으로: 단추는 「동작:값」(위 줄의 단추는 앞에 「위 줄 」), 칸은 「칸:이름」, 제목은 「제목」, 대화 칸의 제목은 「칸 제목」 */
const who = n => (!n?.dataset ? String(n) : n.dataset.fxHead != null ? '제목' : n.dataset.fxF ? '칸:' + n.dataset.fxF
  : n.dataset.fxAct ? (n.closest?.('.oss-top') ? '위 줄 ' : '') + n.dataset.fxAct + ':' + (n.dataset.fxArg || '') : n.localName === 'h3' ? '칸 제목' : n.localName);

/* 틀 하나를 띄운다. 장면: rows(목록 줄), cur(지금 줄), busy(저장이 잠김), running(일하는 동안 저장 단추를 그리지 않음), gone(저장 단추가 없음), then(제목 둘째 줄),
   label(저장 단추의 글. 켜짐과 꺼짐처럼 일이 끝나며 글이 바뀌는 단추를 흉내 낸다),
   again(위 줄에 같은 열쇠의 「다시 저장」을 둔다. 몸통의 「초안 2개 만들기」와 위 줄의 「초안 2개 다시 만들기」처럼 같은 일을 보내는 다른 자리의 단추다),
   stage(run이면 조사하는 중. 그리는 모양은 바꾸지 않고 틀이 일하는 중으로만 읽는다),
   modal(대화 칸: busy면 「보내기」가 잠김, note는 칸 글). 대화 칸이 열리면 커뮤니티 방처럼 틀이 그린 뒤 칸 밖의 형제를 inert로 잠근다 */
function kit(t) {
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const sent = [], K = createFeatureKit(host, p => sent.push(p), document);
  const { el, btn, say, liveSpot, top } = K;
  const build = sc => {
    const nav = el('nav', 'oss-list');
    for (const k of sc.rows || []) { const b = btn(k, 'pick', k, 'oss-item'); b.dataset.fxCurrent = String(k === sc.cur); nav.append(b); }
    const note = el('input', 'fx-in'); note.dataset.fxF = 'note';
    const parts = [sc.again ? top('leave', '경쟁사', '', [btn('다시 저장', 'save', '', 'oss-ghost', !!sc.busy)]) : null, say(['경쟁사', sc.then || '']), liveSpot(), nav, note];
    if (sc.running) parts.push(el('p', 'fx-wait', '하는 중입니다.'));
    else if (!sc.gone) parts.push(btn(sc.label || '저장', 'save', '', 'oss-ghost fx-save', !!sc.busy));
    if (sc.modal) {
      const m = el('div', 'fx-modal'), h = el('h3', '', '신고하기');
      m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); h.tabIndex = -1;
      m.append(h, el('p', '', sc.modal.note || ''), btn('보내기', 'send', '', 'oss-pill', !!sc.modal.busy), btn('닫기', 'close'));
      parts.push(m);
    }
    return parts;
  };
  // 화면 코드가 초점을 줄 때 굴리지 말라고 했는지 적는다. 시험이 직접 준 초점은 적기 전에 비운다
  const proto = Object.getPrototypeOf(host), focus = proto.focus, calls = [];
  proto.focus = function (opts) { calls.push({ at: who(this), calm: opts?.preventScroll === true }); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const draw = sc => {
    K.render(sc, build, 'fx');
    for (const n of host.firstElementChild?.children || []) n.inert = !!sc?.modal && !n.matches('[aria-modal="true"]');
  };
  return { host, calls, q: s => host.querySelector(s), draw,
    press(sel) { host.querySelector(sel).focus(); calls.length = 0; },
    focus(sel) { host.querySelector(sel).focus(); calls.length = 0; },
    // 굴린 초점(preventScroll 없이 준 초점)의 자리들
    rolled: () => calls.filter(c => !c.calm).map(c => c.at),
    get at() { return who(document.activeElement); } };
}
const SAVE = '[data-fx-act="save"]', ROW = k => `[data-fx-act="pick"][data-fx-arg="${k}"]`;

test('잠긴 단추: 누른 단추가 일하는 동안 잠기면 초점은 화면 안 제목에 맡기되 화면을 굴리지 않고, 일이 끝나 풀리는 그리기에서 그 단추로 돌아온다', t => {
  const k = kit(t);
  k.draw({ rows: [] });
  k.press(SAVE);
  k.draw({ rows: [], busy: 'save' });
  assert.equal(k.q(SAVE).disabled, true, '일하는 동안 저장 단추가 잠긴다');
  assert.equal(k.at, '제목', '초점은 화면 밖으로 빠지지 않고 제목에 맡긴다(J, K 같은 글쇠가 계속 듣는다)');
  // 진행 글만 바뀌는 그리기가 거듭 와도 계속 기다린다
  k.draw({ rows: [], busy: 'save', then: '1/3' });
  k.draw({ rows: [], busy: 'save', then: '2/3' });
  assert.equal(k.at, '제목');
  k.draw({ rows: [], then: '저장했습니다.' });
  assert.equal(k.at, 'save:', '일이 끝나면 누른 단추로 돌아온다');
  assert.ok(k.calls.length >= 2, '맡기고 돌려놓는 초점을 주었다');
  assert.deepEqual(k.rolled(), [], '맡기고 돌려놓는 동안 한 번도 화면을 굴리지 않는다');
});

test('잠긴 단추: 목록이 있는 화면에서도 잠긴 동안은 Enter로 눌리는 지금 줄이 아니라 제목에 맡긴다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  k.press(SAVE);
  k.draw({ rows: ['a', 'b'], cur: 'b', busy: 'save' });
  assert.equal(k.at, '제목', '잠긴 동안 제목에 맡긴다');
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  assert.equal(k.at, 'save:');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 그사이 손님이 다른 칸으로 초점을 옮겼으면 일이 끝나도 그 칸에 둔다', t => {
  const k = kit(t);
  k.draw({ rows: [] });
  k.press(SAVE);
  k.draw({ rows: [], busy: 'save' });
  k.focus('[data-fx-f="note"]');
  k.draw({ rows: [], busy: 'save', then: '1/3' });
  assert.equal(k.at, '칸:note', '잠긴 동안 옮긴 칸에 그대로 둔다');
  k.draw({ rows: [] });
  assert.equal(k.at, '칸:note', '일이 끝나도 손님이 옮긴 칸에 둔다');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 일하는 동안 그리지 않은 단추도 일이 끝나 다시 서면 그 단추로 돌아온다', t => {
  const k = kit(t);
  k.draw({ rows: [] });
  k.press(SAVE);
  k.draw({ rows: [], running: true });
  assert.equal(k.q(SAVE), null);
  assert.equal(k.at, '제목', '단추가 없는 동안은 제목에 맡긴다');
  k.draw({ rows: [], running: true, then: '2/3' });
  k.draw({ rows: [] });
  assert.equal(k.at, 'save:', '다시 선 단추로 돌아온다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

test('잠긴 단추: 단추가 끝내 사라지면 지금 줄에 맡기고 화면을 굴리지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  k.press(SAVE);
  k.draw({ rows: ['a', 'b'], cur: 'b', gone: true });
  assert.equal(k.at, 'pick:b', '지금 줄에 맡긴다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

test('잠긴 단추: 단추가 끝내 사라지고 목록도 없으면 제목에 맡기고 화면을 굴리지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: [] });
  k.press(SAVE);
  k.draw({ rows: [], gone: true });
  assert.equal(k.at, '제목', '목록이 없으면 제목에 맡긴다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

test('잠긴 단추: 일이 끝났는데 누른 단추가 없으면 기다리지 않는다. 한참 뒤 같은 단추가 다시 서도 맡긴 자리의 초점을 끌어오지 않는다(카본 A2)', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  k.press(SAVE);
  k.draw({ rows: ['a', 'b'], cur: 'b', busy: 'save' });
  assert.equal(k.at, '제목');
  // 일이 끝났고 이 단계에는 저장 단추가 없다
  k.draw({ rows: ['a', 'b'], cur: 'b', gone: true });
  assert.equal(k.at, 'pick:b', '일이 끝나 단추가 없으면 지금 줄에 맡긴다');
  // 새로 읽은 판에서 같은 단추가 다시 선다. 손님은 그사이 초점을 옮기지 않았다
  k.draw({ rows: ['a', 'b'], cur: 'b', then: '새로 읽었습니다.' });
  assert.equal(k.at, 'pick:b', '다시 선 단추로 초점을 끌어오지 않는다');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 일하는 동안 단추가 화면에서 빠져도 Enter로 눌리는 지금 줄이 아니라 제목에 맡긴다(카본 A2)', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  k.press(SAVE);
  k.draw({ rows: ['a', 'b'], cur: 'b', running: true });
  assert.equal(k.q(SAVE), null);
  assert.equal(k.at, '제목', '일하는 동안은 지금 줄을 건너뛴다');
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  assert.equal(k.at, 'save:', '일이 끝나 다시 선 단추로 돌아온다');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 시장 수요의 「지금 조사」처럼 busy 없이 조사 단계(run)만 알리는 동안에도 단추를 기다린다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  k.press(SAVE);
  // 누르는 즉시 조사 단계가 되고, 저장과 조사 사이나 조사를 마친 뒤 기록을 다시 읽는 동안에는 busy가 비는 그리기도 온다
  k.draw({ rows: ['a', 'b'], cur: 'b', gone: true, stage: 'run' });
  assert.equal(k.at, '제목');
  k.draw({ rows: ['a', 'b'], cur: 'b', gone: true, stage: 'run', busy: 'run' });
  k.draw({ rows: ['a', 'b'], cur: 'b', gone: true, stage: 'run', then: '정리하는 중입니다.' });
  assert.equal(k.at, '제목', '조사 단계인 동안 계속 기다린다');
  k.draw({ rows: ['a', 'b'], cur: 'b', stage: 'result' });
  assert.equal(k.at, 'save:', '조사가 끝나 다시 선 단추로 돌아온다');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 화면이 일부러 다음 줄로 옮기는 자리(focusCurrent)는 그 줄이 보이게 옮기고, 기다리던 단추로 돌아가지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a' });
  k.press(SAVE);
  k.draw({ rows: ['a', 'b'], cur: 'a', busy: 'save' });
  assert.equal(k.at, '제목');
  k.calls.length = 0;
  k.draw({ rows: ['a', 'b'], cur: 'b', busy: 'save', focusCurrent: true });
  assert.equal(k.at, 'pick:b', '옮긴 줄에 초점이 간다');
  assert.deepEqual(k.rolled(), ['pick:b'], '옮긴 줄은 화면에 보이게 굴린다');
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  assert.equal(k.at, 'pick:b', '일이 끝나도 옮긴 줄에 둔다');
});

test('잠긴 단추: 켜고 끄는 토글처럼 일이 끝나며 단추 글이 바뀌어도, 같은 열쇠로 풀리면 그 단추로 돌아온다(Fable 다시 검수 FA1)', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a', label: '꺼짐' });
  k.press(SAVE);
  // 일하는 동안 잠긴 단추의 글이 바뀌어도 아직 풀리지 않았으니 기다린다
  k.draw({ rows: ['a', 'b'], cur: 'a', busy: 'save', label: '바꾸는 중' });
  assert.equal(k.at, '제목');
  // 자동 답장의 페이지 켜고 끄기, 「다시 검증하기」가 되는 검증 단추처럼 같은 일이 끝나 글만 바뀌었다.
  // 다른 자리의 다른 일(홈페이지의 처음 만들기와 다시 만들기)은 화면이 열쇠를 나눠 막는다
  k.draw({ rows: ['a', 'b'], cur: 'a', label: '켜짐' });
  assert.equal(k.at, 'save:', '누른 토글로 돌아온다');
  assert.deepEqual(k.rolled(), [], '화면을 굴리지 않는다');
});

test('위 줄과 몸통: 몸통의 첫 단추를 기다린 끝에 같은 열쇠의 단추가 위 줄에만 서면(처음 만들기 뒤의 다시 만들기) 그리로 가지 않고 지금 줄에 맡긴다(Fable F1)', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a' });
  k.press('.fx-save');
  // 브랜딩처럼 일하는 동안 위 줄에 잠긴 「만드는 중」이 서고 몸통의 단추는 빠진다
  k.draw({ rows: ['a', 'b'], cur: 'a', gone: true, again: true, busy: 'save' });
  assert.equal(k.at, '제목');
  k.draw({ rows: ['a', 'b'], cur: 'a', gone: true, again: true });
  assert.notEqual(k.at, '위 줄 save:', 'Enter 한 번에 같은 일이 또 나가지 않게 위 줄의 다시 하기로 초점을 옮기지 않는다');
  assert.equal(k.at, 'pick:a', '누른 단추가 없을 때처럼 지금 줄에 맡긴다');
  assert.deepEqual(k.rolled(), [], '화면을 굴리지 않는다');
});

test('위 줄과 몸통: 같은 열쇠의 단추가 위 줄과 몸통에 함께 있으면 누른 자리의 단추로 돌아온다', t => {
  const k = kit(t);
  // 위 줄의 다시 하기를 누르고 기다리면 일이 끝난 뒤 그 단추로 돌아온다
  k.draw({ rows: ['a', 'b'], cur: 'a', again: true });
  k.press('.oss-top [data-fx-act="save"]');
  k.draw({ rows: ['a', 'b'], cur: 'a', again: true, busy: 'save' });
  assert.equal(k.at, '제목');
  k.draw({ rows: ['a', 'b'], cur: 'a', again: true });
  assert.equal(k.at, '위 줄 save:');
  // 몸통의 단추에 초점이 있는 채 다시 그려져도 화면 차례로 먼저 오는 위 줄의 단추로 옮기지 않는다
  k.focus('.fx-save');
  k.draw({ rows: ['a', 'b'], cur: 'a', again: true, then: '다시 읽었습니다.' });
  assert.equal(k.at, 'save:', '누른 몸통 단추에 초점이 남는다');
  assert.deepEqual(k.rolled(), []);
});

test('잠긴 단추: 화면을 닫았다 다시 열면 앞에서 기다리던 단추를 잊는다', t => {
  const k = kit(t);
  k.draw({ rows: [] });
  k.press(SAVE);
  k.draw({ rows: [], busy: 'save' });
  k.draw(null);
  k.draw({ rows: [], then: '다시 열었습니다.' });
  assert.notEqual(k.at, 'save:', '다시 연 화면에서 저장 단추로 초점을 옮기지 않는다');
});

test('대화 칸: 칸 안의 단추가 잠긴 동안 초점은 잠긴 뒤 화면이 아니라 그 칸의 제목에 맡기고, 실패해 풀리면 그 단추로 돌아온다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: {} });
  k.press('[data-fx-act="send"]');
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: { busy: true } });
  assert.equal(k.at, '칸 제목', '뒤 화면은 잠겨 있으니 칸의 제목에 맡긴다. 초점이 칸 밖으로 빠지지 않는다');
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: { note: '보내지 못했습니다.' } });
  assert.equal(k.at, 'send:', '실패해 풀리면 누른 단추로 돌아온다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

test('대화 칸: 일이 끝나 칸이 닫히면 지금 줄에 맡기고 화면을 굴리지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: {} });
  k.press('[data-fx-act="send"]');
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: { busy: true } });
  k.draw({ rows: ['a', 'b'], cur: 'a' });
  assert.equal(k.at, 'pick:a', '칸이 닫히면 지금 줄에 맡긴다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

test('대화 칸: 칸의 제목에 초점이 있을 때 다시 그려도 초점이 칸 밖으로 빠지지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: {} });
  k.focus('.fx-modal h3');
  k.draw({ rows: ['a', 'b'], cur: 'a', modal: { note: '사유를 골랐습니다.' } });
  assert.equal(k.at, '칸 제목', '다시 지은 칸의 제목에 둔다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

/* 보던 높이: 시험 DOM은 배치를 하지 않으니, 줄마다 내용 안 높이(data-y)를 주고 화면 높이 = data-y - 칸의 스크롤 자리로 흉내 낸다.
   칸(host)만 스크롤 칸(overflow-y: auto, 내용 3000 · 보이는 600)이다. 장면: rows(위의 줄), gone(넣기 단추 없음), busy(넣기가 잠김), stage(run이면 조사하는 중),
   modal(넣기를 대화 칸 안에). track을 주면 넣기 단추를 세로로 1px 넘치는 젤리 줄 안에 둔다(trackOf) */
/* 젤리 줄(track): 누른 단추를 가로로 넘기는 줄(.fx-track) 안에 둔다. overflow-x가 auto인 줄은 세로도 auto로 계산되고, 글꼴 반올림 등으로
   세로가 1px 넘치면(내용 41 · 보이는 40) 그 줄이 단추에서 가장 가까운 스크롤 칸이 된다. 줄의 스크롤 자리는 브라우저처럼 0~1에 묶인다 */
function trackOf(K, b) {
  const tr = K.el('div', 'fx-track');
  Object.defineProperty(tr, 'scrollHeight', { value: 41, configurable: true });
  Object.defineProperty(tr, 'clientHeight', { value: 40, configurable: true });
  let s = 0;
  Object.defineProperty(tr, 'scrollTop', { get: () => s, set: v => { s = Math.max(0, Math.min(1, Number(v) || 0)); }, configurable: true });
  tr.append(b);
  return tr;
}
const inTrack = n => n.closest?.('.fx-track')?.scrollTop || 0;

function laidOut(t, { track = false } = {}) {
  const { window, document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  Object.defineProperty(host, 'scrollHeight', { value: 3000, configurable: true });
  Object.defineProperty(host, 'clientHeight', { value: 600, configurable: true });
  window.getComputedStyle = n => ({ overflowY: n === host || n.classList?.contains('fx-track') ? 'auto' : 'visible' });
  const proto = Object.getPrototypeOf(host), rect = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () { const top = Number(this.dataset?.y ?? 0) - host.scrollTop - inTrack(this); return { x: 0, y: top, left: 0, top, right: 0, bottom: top, width: 0, height: 0 }; };
  t.after(() => { proto.getBoundingClientRect = rect; });
  const K = createFeatureKit(host, () => {}, document);
  const build = sc => {
    const parts = [K.say(['참고 사이트', ''])];
    sc.rows.forEach((r, i) => { const p = K.el('p', '', r); p.dataset.y = String(100 + i * 56); parts.push(p); });
    if (!sc.gone) {
      const b = K.btn('넣기', 'add', '', 'oss-ghost', !!sc.busy); b.dataset.y = String(100 + sc.rows.length * 56);
      const at = track ? trackOf(K, b) : b;
      if (sc.modal) { const m = K.el('div', 'fx-modal'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.append(at); parts.push(m); } else parts.push(at);
    }
    return parts;
  };
  const ADD = '[data-fx-act="add"]';
  return { host, draw: sc => K.render(sc, build, 'fx'), press: () => host.querySelector(ADD).focus(), top: () => host.querySelector(ADD).getBoundingClientRect().top,
    track: () => host.querySelector('.fx-track'), get focused() { return document.activeElement === host.querySelector(ADD); } };
}
const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

test('보던 높이: 일이 끝나 위에 줄이 새로 서도 누른 단추는 보던 높이에 남는다(칸을 그만큼 굴린다)', t => {
  const k = laidOut(t);
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.press();
  const seen = k.top();
  k.draw({ rows: ROWS, busy: true });
  assert.equal(k.top(), seen, '잠긴 동안 그대로다');
  k.draw({ rows: [...ROWS, '새 사이트'] });
  assert.equal(k.focused, true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(), seen, '위에 줄이 하나 늘어도 단추는 보던 높이다');
  assert.equal(k.host.scrollTop, 356, '늘어난 줄 높이(56)만큼 칸을 굴렸다');
});

test('보던 높이: 일하는 동안 단추가 빠졌다가 다시 서면 누를 때의 높이로 돌아온다', t => {
  const k = laidOut(t);
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.press();
  const seen = k.top();
  k.draw({ rows: ['조사 중'], gone: true, stage: 'run' });
  k.draw({ rows: [...ROWS, '결과 1', '결과 2'] });
  assert.equal(k.focused, true);
  assert.equal(k.top(), seen, '누를 때의 높이로 돌아온다');
});

test('보던 높이: 일하는 동안 손님이 칸을 굴렸으면 일이 끝나도 누를 때의 높이로 되감지 않고 굴린 자리를 지킨다', t => {
  const k = laidOut(t);
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.press();
  k.draw({ rows: ROWS, busy: true });
  k.host.scrollTop = 500;
  const seen = k.top();
  k.draw({ rows: [...ROWS, '새 사이트'] });
  assert.equal(k.focused, true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(), seen, '손님이 굴려 둔 자리에서 단추가 그대로다');
  assert.equal(k.host.scrollTop, 556, '굴린 자리(500)에 늘어난 줄 높이(56)만 더했다');
});

test('보던 높이: 일이 끝났는데 단추가 없으면 잊는다. 한참 뒤 같은 단추가 다시 서도 칸을 누를 때의 높이로 되감지 않는다(카본 A2)', t => {
  const k = laidOut(t);
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.press();
  k.draw({ rows: ROWS, busy: true });
  // 일이 끝났고 단추는 없다. 손님은 초점을 그대로 둔 채 휠로 맨 위까지 굴렸다
  k.draw({ rows: ROWS, gone: true });
  k.host.scrollTop = 0;
  k.draw({ rows: [...ROWS, '새 사이트'] });
  assert.equal(k.focused, false, '다시 선 단추로 초점을 끌어오지 않는다');
  assert.equal(k.host.scrollTop, 0, '손님이 굴린 자리 그대로다');
});

test('보던 높이: 대화 칸 안의 단추는 칸이 화면에 붙박여 있으니 뒤 칸을 굴리지 않는다', t => {
  const k = laidOut(t);
  k.draw({ rows: ROWS, modal: true });
  k.host.scrollTop = 300;
  k.press();
  k.draw({ rows: [...ROWS, '실패 안내'], modal: true });
  assert.equal(k.focused, true);
  assert.equal(k.host.scrollTop, 300, '뒤 칸의 스크롤 자리는 그대로다');
});

test('잠기지 않는 단추: 누른 뒤 다시 그려도 그 단추에 초점이 남고, 돌려놓을 때 화면을 굴리지 않는다', t => {
  const k = kit(t);
  k.draw({ rows: ['a', 'b'], cur: 'a' });
  k.press(ROW('b'));
  k.draw({ rows: ['a', 'b'], cur: 'b' });
  assert.equal(k.at, 'pick:b');
  assert.ok(k.calls.length >= 1, '다시 지은 단추에 초점을 돌려놓았다');
  assert.deepEqual(k.rolled(), [], '굴리지 않는다');
});

/* 대화 칸 안의 스크롤 칸(12-17 Fable F1). 공유 칸처럼 내용이 길어 칸 안에서 내려 보는 대화 칸은 다시 지을 때마다 맨 위로 돌아가,
   아래에서 누른 단추와 그 바로 위의 실패 글이 칸 밖으로 밀려났다. 시험 DOM은 배치를 하지 않으니, 칸(.fx-card) 안 줄의 화면 높이는
   칸 위 끝(80) + data-y - 칸의 스크롤 자리로, 뒤 칸의 줄은 data-y - 뒤 칸의 스크롤 자리로 흉내 낸다. 뒤 칸(host, 내용 3000 · 보이는 600)과
   대화 칸 안의 카드(내용 1200 · 보이는 500)만 스크롤 칸이다. 장면: busy(공유하기가 잠김), error(단추 바로 위의 실패 글), agree(동의 확인란).
   track을 주면 공유하기 단추를 세로로 1px 넘치는 젤리 줄 안에 둔다(trackOf) */
function modalLaidOut(t, { track = false } = {}) {
  const { window, document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  Object.defineProperty(host, 'scrollHeight', { value: 3000, configurable: true });
  Object.defineProperty(host, 'clientHeight', { value: 600, configurable: true });
  window.getComputedStyle = n => ({ overflowY: n === host || n.classList?.contains('fx-card') || n.classList?.contains('fx-track') ? 'auto' : 'visible' });
  const proto = Object.getPrototypeOf(host), rect = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () {
    const card = this.closest?.('.fx-card'), y = Number(this.dataset?.y ?? 0);
    const top = card ? 80 + y - card.scrollTop - inTrack(this) : y - host.scrollTop;
    return { x: 0, y: top, left: 0, top, right: 0, bottom: top, width: 0, height: 0 };
  };
  t.after(() => { proto.getBoundingClientRect = rect; });
  const K = createFeatureKit(host, () => {}, document);
  const build = sc => {
    const m = K.el('div', 'fx-modal'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    const card = K.el('div', 'fx-card');
    Object.defineProperty(card, 'scrollHeight', { value: 1200, configurable: true });
    Object.defineProperty(card, 'clientHeight', { value: 500, configurable: true });
    const h = K.el('h3', '', '커뮤니티에 공유하기'); h.tabIndex = -1; card.append(h);
    for (let i = 0; i < 16; i++) { const p = K.el('p', '', '미리 보기 ' + i); p.dataset.y = String(40 + i * 56); card.append(p); }
    const agree = K.el('input'); agree.type = 'checkbox'; agree.dataset.fxAct = 'agree'; agree.dataset.fxArg = ''; agree.checked = !!sc.agree; agree.dataset.y = '960'; card.append(agree);
    const slot = K.el('p', 'fx-err', sc.error || ''); slot.dataset.y = '1010'; card.append(slot);
    const b = K.btn('커뮤니티에 공유하기', 'send', '', 'oss-pill', !!sc.busy || !sc.agree); b.dataset.y = '1060'; card.append(track ? trackOf(K, b) : b);
    m.append(card);
    const back = K.el('p', '', '뒤 화면'); back.dataset.y = '900';
    return [K.say(['글', '']), back, m];
  };
  const card = () => host.querySelector('.fx-card');
  return { host, card, track: () => host.querySelector('.fx-track'), draw: sc => K.render(sc, build, 'fx'), press: sel => host.querySelector(sel).focus(),
    top: sel => host.querySelector(sel).getBoundingClientRect().top, focusedOn: sel => document.activeElement === host.querySelector(sel) };
}
const SEND = '[data-fx-act="send"]', AGREE = '[data-fx-act="agree"]';

test('보던 높이: 대화 칸 안의 스크롤 칸은 다시 지어 맨 위로 돌아가도, 누른 단추와 그 위의 실패 글이 보이게 그 칸만 굴린다(12-17 Fable F1)', t => {
  const k = modalLaidOut(t);
  k.draw({ agree: true });
  k.host.scrollTop = 300;
  k.card().scrollTop = 700; // 손님이 칸 안을 맨 아래 단추까지 내렸다
  k.press(SEND);
  const seen = k.top(SEND);
  k.draw({ agree: true, busy: true });
  assert.equal(k.top(SEND), seen, '잠긴 동안에도 단추가 보던 높이다');
  assert.equal(k.card().scrollTop, 700, '다시 지은 칸을 누를 때의 자리로 굴렸다');
  k.draw({ agree: true, error: '인터넷 연결을 확인하지 못했습니다.' });
  assert.equal(k.focusedOn(SEND), true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(SEND), seen, '실패해도 단추가 보던 높이다');
  assert.ok(k.top('.fx-err') >= 80 && k.top('.fx-err') <= 80 + 500, '단추 바로 위의 실패 글이 칸 안에 보인다');
  assert.equal(k.host.scrollTop, 300, '뒤 칸은 굴리지 않는다');
});

test('보던 높이: 대화 칸 안의 동의 확인란을 눌러 칸을 다시 지어도 칸이 맨 위로 튀지 않는다(12-17 Fable F1)', t => {
  const k = modalLaidOut(t);
  k.draw({ agree: false });
  k.card().scrollTop = 640;
  k.press(AGREE);
  const seen = k.top(AGREE);
  k.draw({ agree: true });
  assert.equal(k.focusedOn(AGREE), true);
  assert.equal(k.top(AGREE), seen, '확인란이 보던 높이에 남는다');
  assert.equal(k.card().scrollTop, 640);
  assert.equal(k.host.scrollTop, 0, '뒤 칸은 굴리지 않는다');
});

/* 세로로 1px 넘치는 젤리 줄(12-17 Fable 다시 검수 F1). 내 부서에 넣기 칸의 넣을 자리, 넣는 방법처럼 단추가 가로로 넘기는 줄 안에 있으면
   그 줄이 가장 가까운 스크롤 칸이다. 세로로 2px 이하만 넘치는 줄은 굴릴 칸이 아니니 건드리지 않고, 바깥 칸(대화 칸 안의 카드,
   대화 칸 밖이면 기능 칸)을 굴려야 한다 */
test('보던 높이: 대화 칸 안의 단추가 세로로 1px 넘치는 젤리 줄 안에 있어도, 줄 대신 카드가 굴러 단추가 보던 높이에 남는다(12-17 Fable 다시 F1)', t => {
  const k = modalLaidOut(t, { track: true });
  k.draw({ agree: true });
  k.host.scrollTop = 300;
  k.card().scrollTop = 700;
  k.press(SEND);
  const seen = k.top(SEND);
  k.draw({ agree: true, busy: true });
  assert.equal(k.top(SEND), seen, '잠긴 동안에도 단추가 보던 높이다');
  assert.equal(k.track().scrollTop, 0, '1px밖에 못 구르는 줄은 건드리지 않는다');
  assert.equal(k.card().scrollTop, 700, '줄 대신 카드가 굴렸다');
  k.draw({ agree: true, error: '인터넷 연결을 확인하지 못했습니다.' });
  assert.equal(k.focusedOn(SEND), true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(SEND), seen, '실패해도 단추가 보던 높이다');
  assert.equal(k.host.scrollTop, 300, '대화 칸 밖의 뒤 칸은 굴리지 않는다');
});

test('보던 높이: 대화 칸 밖에서도 누른 단추가 세로로 1px 넘치는 젤리 줄 안에 있으면, 위에 줄이 새로 선 만큼을 줄 대신 기능 칸이 굴린다(12-17 Fable 다시 F1)', t => {
  const k = laidOut(t, { track: true });
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.press();
  const seen = k.top();
  k.draw({ rows: ROWS, busy: true });
  assert.equal(k.top(), seen, '잠긴 동안 그대로다');
  k.draw({ rows: [...ROWS, '새 사이트'] });
  assert.equal(k.focused, true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(), seen, '위에 줄이 하나 늘어도 단추는 보던 높이다');
  assert.equal(k.track().scrollTop, 0, '다시 지은 줄은 맨 위다');
  assert.equal(k.host.scrollTop, 356, '늘어난 줄 높이(56)만큼 기능 칸을 굴렸다');
});

/* 겹친 스크롤 칸(12-17 사업 점검 창 검수 Fable F3). 기능 칸(host, 내용 3000 · 보이는 600) 안에 진짜로 굴러가는 안쪽 목록(.fx-list,
   내용 600 · 보이는 300)이 있고, 누른 단추는 목록 맨 아래에 있다. 다시 지으면 목록은 맨 위로 돌아가고 장면에 따라 목록 위에 줄이 새로 선다.
   목록 안 줄의 화면 높이는 data-y - 기능 칸의 스크롤 자리 - 목록의 스크롤 자리로 흉내 내고, 목록의 스크롤 자리는 브라우저처럼 0~300에 묶인다 */
function nestedLaidOut(t) {
  const { window, document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  Object.defineProperty(host, 'scrollHeight', { value: 3000, configurable: true });
  Object.defineProperty(host, 'clientHeight', { value: 600, configurable: true });
  window.getComputedStyle = n => ({ overflowY: n === host || n.classList?.contains('fx-list') ? 'auto' : 'visible' });
  const proto = Object.getPrototypeOf(host), rect = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () {
    const list = this.closest?.('.fx-list'), inner = list && list !== this ? list.scrollTop : 0;
    const top = Number(this.dataset?.y ?? 0) - host.scrollTop - inner;
    return { x: 0, y: top, left: 0, top, right: 0, bottom: top, width: 0, height: 0 };
  };
  t.after(() => { proto.getBoundingClientRect = rect; });
  const K = createFeatureKit(host, () => {}, document);
  const build = sc => {
    const parts = [K.say(['참고 사이트', ''])];
    sc.rows.forEach((r, i) => { const p = K.el('p', '', r); p.dataset.y = String(100 + i * 56); parts.push(p); });
    const at = 100 + sc.rows.length * 56, list = K.el('div', 'fx-list');
    list.dataset.y = String(at);
    Object.defineProperty(list, 'scrollHeight', { value: 600, configurable: true });
    Object.defineProperty(list, 'clientHeight', { value: 300, configurable: true });
    let s = 0;
    Object.defineProperty(list, 'scrollTop', { get: () => s, set: v => { s = Math.max(0, Math.min(300, Number(v) || 0)); }, configurable: true });
    const b = K.btn('넣기', 'add', '', 'oss-ghost', !!sc.busy); b.dataset.y = String(at + 560);
    list.append(b);
    parts.push(list);
    return parts;
  };
  const ADD = '[data-fx-act="add"]';
  return { host, list: () => host.querySelector('.fx-list'), draw: sc => K.render(sc, build, 'fx'), press: () => host.querySelector(ADD).focus(),
    top: () => host.querySelector(ADD).getBoundingClientRect().top, get focused() { return document.activeElement === host.querySelector(ADD); } };
}

test('보던 높이: 누른 단추가 진짜로 굴러가는 안쪽 목록 안에 있으면 목록부터 굴리고, 목록이 끝에 닿아 못 되돌린 만큼만 바깥 칸이 잇는다(12-17 사업 점검 창 검수 Fable F3)', t => {
  const k = nestedLaidOut(t);
  k.draw({ rows: ROWS });
  k.host.scrollTop = 300;
  k.list().scrollTop = 300; // 손님이 목록을 맨 아래 단추까지 내렸다
  k.press();
  const seen = k.top();
  k.draw({ rows: ROWS, busy: true });
  assert.equal(k.top(), seen, '잠긴 동안 그대로다');
  assert.equal(k.list().scrollTop, 300, '맨 위로 돌아간 목록을 누를 때의 자리로 굴렸다');
  assert.equal(k.host.scrollTop, 300, '목록이 혼자 다 되돌렸으니 바깥 칸은 그대로다');
  k.draw({ rows: [...ROWS, '새 사이트'] });
  assert.equal(k.focused, true, '일이 끝나면 그 단추로 돌아온다');
  assert.equal(k.top(), seen, '목록 위에 줄이 하나 늘어도 단추는 보던 높이다');
  assert.equal(k.list().scrollTop, 300, '목록은 손님이 내려 둔 맨 아래 자리를 지킨다');
  assert.equal(k.host.scrollTop, 356, '목록이 끝에 닿아 못 되돌린 줄 높이(56)만 바깥 칸이 굴렸다');
});
