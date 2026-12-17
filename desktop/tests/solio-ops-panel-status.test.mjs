// 사업 점검 창(renderer/solio-ops-panel.mjs)의 상태줄과 초점 돌려놓기(2026-12-17).
// 예전에는 단추를 누르면 「진행 중」, 끝나면 「확인 필요」(새로고침 단추가 붙어 더 높다)나 「처리 결과」 줄이 몸통 위에 그때그때 새로 서서
// 몸통이 통째로 41~55px 내려갔다 올라왔고, 잠긴 단추에서 빠진 초점은 창에 남아 Tab을 처음부터 다시 눌러야 했다.
// 이제 상태줄은 창 맨 아래에 늘 같은 자리에 서고, 일이 끝나면 초점이 누른 단추로 돌아온다. 실제 화면 높이는 desktop/tools/ops-panel-native-qa.cjs가 잰다.
// 상태줄은 뜻을 전하는 색 점(문제는 빨강, 확인할 것은 호박, 끝남은 초록)을 갖고, 진행과 결과는 창 밖의 숨은 줄 하나(role=status)가 글만 바꿔
// 보조 기기에 읽어 준다(12-17 사업 점검 창 검수 Fable F1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow, MiniEvent } from './fixtures/mini-dom.mjs';
import { mountOpsPanelForTest } from '../renderer/solio-ops-panel.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
const DATA = {
  revision: 'r1', source: '연습 업무 폴더', month: '2026-12', asOf: '2026-12-17 09:00', notices: ['12월 정산은 12월 31일까지 마칩니다.'],
  cards: [
    { id: 'c1', kind: 'lead', title: '답장하지 못한 문의', canExport: true, draft: '안내 문장', choices: [{ id: 'now', label: '오늘 답장하기' }, { id: 'later', label: '다음 주로 미루기' }] },
    { id: 'c2', kind: 'tax', title: '영수증 대조', blocked: true },
  ],
  recipes: [{ id: 'rc1', name: '월말 정리', kinds: ['lead', 'tax'] }],
  suggestion: ['lead'],
};

// 본체 답을 붙잡아 두었다가 시험이 놓는 가짜 다리
function mount(t) {
  const { document: doc } = createMiniWindow();
  const held = [];
  const api = {
    snapshot: () => new Promise(resolve => held.push({ kind: 'snapshot', resolve })),
    run: input => new Promise(resolve => held.push({ kind: input.action, input, resolve })),
  };
  const panel = mountOpsPanelForTest({ data: DATA, api }, doc.body);
  t.after(() => panel.destroy());
  const $ = sel => panel.root.querySelector(sel);
  // 창은 누른 그 자리에서 「진행 중」으로 다시 그리고, 본체 부르기는 바로 다음 차례(microtask)에 한다
  const release = async reply => { await tick(); const h = held.shift(); assert.ok(h, '붙잡은 답이 있다'); h.resolve(reply); await tick(); await tick(); return h.kind; };
  const order = () => [...$('.sops-window').children].map(n => n.className.split(' ')[0]);
  return { doc, panel, held, $, release, order };
}

test('상태줄은 쉴 때도 창 맨 아래에 「준비」로 서고, 일하는 동안과 실패, 처리 결과도 같은 자리에서 알린다(몸통 위에는 새 줄이 서지 않는다)', async t => {
  const { panel, held, $, release, order } = mount(t);
  const ROWS = ['sops-header', 'sops-subbar', 'sops-notices', 'sops-body', 'sops-status'];
  assert.deepEqual(order(), ROWS);
  assert.equal($('.sops-status').dataset.opsStatus, 'idle');
  assert.equal($('.sops-status').textContent, '준비');
  // 진행과 결과는 다시 지어지는 창 밖, 대화 칸 뿌리의 숨은 줄 하나가 글만 바꿔 읽어 준다. 쉴 때는 비어 있다
  const live = panel.root.querySelector('.sops-live');
  assert.equal(live.getAttribute('role'), 'status');
  assert.equal(live.getAttribute('aria-live'), 'polite');
  assert.ok(!live.closest('.sops-window'), '다시 지어지는 창 밖에 있다');
  assert.equal(live.textContent, '');

  $('[data-ops-action="choose"][data-choice-id="later"]').click();
  await tick();
  assert.deepEqual(held.map(h => h.kind), ['choose']);
  assert.deepEqual(order(), ROWS);
  assert.equal($('.sops-status').dataset.opsStatus, 'loading');
  assert.match($('.sops-status').textContent, /^진행 중선택한 기준을 반영하고 있습니다\.$/);
  assert.equal(panel.root.querySelector('.sops-live'), live, '다시 그려도 같은 숨은 줄이다');
  assert.equal(live.textContent, '진행 중 선택한 기준을 반영하고 있습니다.');

  await release({ ok: false, code: 'ERROR', message: '고른 방향을 반영하지 못했습니다.' });
  assert.deepEqual(order(), ROWS);
  assert.equal($('.sops-status').dataset.opsStatus, 'error');
  assert.match($('.sops-status').textContent, /확인 필요고른 방향을 반영하지 못했습니다\./);
  assert.match(live.textContent, /^확인 필요 고른 방향을 반영하지 못했습니다\./);
  // 새로고침 단추는 상태줄 안에 서고, 누르면 다시 읽는다
  const retry = $('.sops-status [data-ops-action="retry"]');
  assert.ok(retry && retry.textContent === '새로고침');
  retry.click();
  await tick();
  assert.deepEqual(held.map(h => h.kind), ['snapshot']);
  await release({ ok: true, data: { ...DATA, revision: 'r2', message: '최신 자료를 불러왔습니다.' } });
  assert.deepEqual(order(), ROWS);
  assert.equal($('.sops-status').dataset.opsStatus, 'message');
  assert.match($('.sops-status').textContent, /^처리 결과최신 자료를 불러왔습니다\.$/);
  assert.equal($('.sops-window').querySelectorAll('[data-ops-banner], .sops-banner').length, 0);
  assert.equal(panel.root.querySelector('.sops-live'), live);
  assert.equal(live.textContent, '처리 결과 최신 자료를 불러왔습니다.');
  assert.equal(panel.root.querySelectorAll('.sops-window').length, 1, '창은 갈아 끼워 하나만 남는다');
});

test('누른 단추가 일하는 동안 잠기면 초점을 창에 맡겼다가, 일이 끝나면 성공이든 실패든 그 단추로 돌려놓는다', async t => {
  const { doc, panel, $, release } = mount(t);
  const exportBtn = () => $('[data-ops-action="export"][data-card-id="c1"]');
  exportBtn().focus();
  exportBtn().click();
  assert.equal(exportBtn().disabled, true);
  assert.equal(doc.activeElement, panel.root, '잠긴 동안은 창에 맡긴다');
  // 저장이 끝나 「저장 가능」이 바뀌어 단추의 겉(class)이 달라져도 같은 단추로 돌아온다
  await release({ ok: true, data: { ...DATA, revision: 'r2' } });
  assert.equal(doc.activeElement, exportBtn());

  const later = () => $('[data-ops-action="choose"][data-choice-id="later"]');
  later().focus();
  later().click();
  assert.equal(doc.activeElement, panel.root);
  await release({ ok: false, code: 'STALE', message: '다른 곳에서 바뀌었습니다.' });
  assert.equal(doc.activeElement, later());

  // 「새로고침 필요」의 강조된 새로고침을 눌렀는데 다른 까닭으로 또 막히면 단추의 겉(class)이 바뀐다. 그래도 같은 새로고침 단추로 돌아온다
  const retry = () => $('.sops-status [data-ops-action="retry"]');
  assert.equal(retry().className, 'sops-btn sops-btn-accent');
  retry().focus();
  retry().click();
  assert.equal(retry(), null, '다시 읽는 동안 상태줄은 진행 중을 알린다');
  await release({ ok: false, code: 'ERROR', message: '자료를 다시 읽지 못했습니다.' });
  assert.equal(retry().className, 'sops-btn');
  assert.equal(doc.activeElement, retry());

  // 달 칸도 같다. 고른 달을 읽는 동안 잠겼다가 끝나면 달 칸으로 돌아온다
  const month = () => $('.sops-month-input');
  month().focus();
  month().value = '2026-11';
  month().dispatchEvent(new MiniEvent('change', { bubbles: true }));
  assert.equal(month().disabled, true);
  await release({ ok: true, data: { ...DATA, revision: 'r3', month: '2026-11' } });
  assert.equal(doc.activeElement, month());
  assert.equal(month().value, '2026-11');
});

test('일하는 동안 손님이 초점을 다른 곳으로 옮겼으면 끝난 뒤 누른 단추로 끌어오지 않고, 단추가 사라졌으면 창에 둔다', async t => {
  const { doc, panel, $, release } = mount(t);
  $('[data-ops-action="runRecipe"][data-recipe-id="rc1"]').focus();
  $('[data-ops-action="runRecipe"][data-recipe-id="rc1"]').click();
  assert.equal(doc.activeElement, panel.root);
  // 일하는 동안에도 잠기지 않는 머리 줄의 「닫기」로 옮긴다
  const close = $('[data-ops-action="close"]');
  assert.equal(close.disabled, false);
  close.focus();
  await release({ ok: true, data: { ...DATA, revision: 'r2', message: '월말 정리 결과를 저장했습니다.' } });
  assert.equal(doc.activeElement, $('[data-ops-action="close"]'));

  // 전용 버튼을 지우면 그 줄의 단추가 사라지니 돌아갈 단추가 없다. 창에 두고, 그다음 일은 평소처럼 누른 단추로 돌아온다
  $('[data-ops-action="removeRecipe"][data-recipe-id="rc1"]').focus();
  $('[data-ops-action="removeRecipe"][data-recipe-id="rc1"]').click();
  await release({ ok: true, data: { ...DATA, revision: 'r3', recipes: [] } });
  assert.equal($('[data-recipe-id="rc1"]'), null);
  assert.equal(doc.activeElement, panel.root);
  $('[data-ops-action="refresh"]').focus();
  $('[data-ops-action="refresh"]').click();
  await release({ ok: true, data: { ...DATA, revision: 'r4' } });
  assert.equal(doc.activeElement, $('[data-ops-action="refresh"]'));
});

test('일하는 동안 잠기지 않는 카드 줄을 눌러 창을 다시 그렸으면, 일이 끝난 뒤 초점은 그 줄에 남고 누른 저장 단추로 끌려가지 않는다(12-17 사업 점검 창 검수 Fable F2)', async t => {
  const { doc, panel, $, release } = mount(t);
  const exportBtn = () => $('[data-ops-action="export"][data-card-id="c1"]');
  const row = id => $(`.sops-card-row[data-card-id="${id}"]`);
  exportBtn().focus();
  exportBtn().click();
  assert.equal(doc.activeElement, panel.root);
  // 카드 줄은 일하는 동안에도 잠기지 않는다. 다른 카드(c2)를 고르면 창을 다시 그리고, 초점은 누른 줄에 남는다
  assert.ok(!row('c2').disabled);
  row('c2').focus();
  row('c2').click();
  assert.equal($('.sops-detail-pane').dataset.cardId, 'c2');
  assert.equal(doc.activeElement, row('c2'));
  // 저장하던 카드(c1)로 돌아오면 자세히의 저장 단추는 아직 잠겨 있고, 초점은 누른 줄에 있다
  row('c1').focus();
  row('c1').click();
  assert.equal(exportBtn().disabled, true);
  assert.equal(doc.activeElement, row('c1'));
  await release({ ok: true, data: { ...DATA, revision: 'r2' } });
  assert.equal(exportBtn().disabled, false, '일이 끝나 저장 단추가 다시 풀렸다');
  assert.equal(doc.activeElement, row('c1'), '초점은 그 줄에 남고 저장 단추로 끌려가지 않는다');
});

test('상태줄은 새로고침 단추가 붙어도 높이가 그대로인 한 줄 자리이고, 옛 알림 줄 규칙은 남지 않는다', t => {
  const { doc } = mount(t);
  const css = doc.head.querySelector('style[data-solio-ops-style]')?.textContent || '';
  const rule = sel => { const at = css.indexOf(`${sel} {`); assert.ok(at >= 0, `${sel} 규칙이 있다`); return css.slice(at, css.indexOf('}', at)); };
  const status = rule('.sops-status');
  assert.match(status, /min-height: 38px;/);
  assert.match(status, /padding: 5px var\(--sops-gut\);/);
  assert.match(status, /border-top: 1px solid var\(--sops-line\);/);
  assert.match(status, /flex-shrink: 0;/);
  // 38px = 위아래 5px + 위 선 1px + 단추 26px 이상의 안쪽 칸(27px)
  assert.match(rule('.sops-status .sops-btn'), /height: 26px;/);
  assert.doesNotMatch(css, /\.sops-banner/);
  assert.match(css, /\.sops-header, \.sops-subbar, \.sops-status, \.sops-notices \{/);
});

test('상태줄 이름표는 뜻을 전하는 색 점을 늘 달고(문제는 빨강 점과 글, 확인할 것은 호박, 끝남은 초록 점에 회색 글), 숨은 읽기 줄은 자리를 차지하지 않는다', t => {
  const { doc } = mount(t);
  const css = doc.head.querySelector('style[data-solio-ops-style]')?.textContent || '';
  const rule = sel => { const at = css.indexOf(`${sel} {`); assert.ok(at >= 0, `${sel} 규칙이 있다`); return css.slice(at, css.indexOf('}', at)); };
  // 밤과 종이 두 벌 토큰(워크스페이스 시안 README 「색 되살림」의 값)
  const night = rule('.sops-backdrop'), paper = rule('body:has(.orb-stage[data-lobby-theme="light"]) .sops-backdrop');
  for (const [name, a, b] of [['bad', '#ff5d4f', '#b53426'], ['warn', '#d29922', '#bf8700'], ['ok', '#3fb950', '#1a7f37']]) {
    assert.match(night, new RegExp(`--sops-${name}: ${a};`));
    assert.match(paper, new RegExp(`--sops-${name}: ${b};`));
  }
  const dot = rule('.sops-status-label::before');
  for (const want of [/width: 7px;/, /height: 7px;/, /border-radius: 50%;/, /background: var\(--sops-fg-subtle\);/]) assert.match(dot, want);
  assert.match(css, /\.sops-status\[data-ops-status="error"\] \.sops-status-label,\s*\.sops-status\[data-ops-status="save-error"\] \.sops-status-label \{\s*color: var\(--sops-bad\);/);
  assert.match(css, /\.sops-status\[data-ops-status="error"\] \.sops-status-label::before,\s*\.sops-status\[data-ops-status="save-error"\] \.sops-status-label::before \{\s*background: var\(--sops-bad\);/);
  assert.match(rule('.sops-status[data-ops-status="stale"] .sops-status-label::before'), /background: var\(--sops-warn\);/);
  assert.match(rule('.sops-status[data-ops-status="message"] .sops-status-label::before'), /background: var\(--sops-ok\);/);
  assert.match(rule('.sops-status[data-ops-status="message"] .sops-status-label'), /color: var\(--sops-fg-muted\);/);
  const live = rule('.sops-live');
  for (const want of [/position: absolute;/, /width: 1px;/, /height: 1px;/, /overflow: hidden;/, /clip-path: inset\(50%\);/]) assert.match(live, want);
});
