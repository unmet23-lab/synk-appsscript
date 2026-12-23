import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

// 분리 중인 작업본에 공통 모듈이 아직 없을 때만 기존 화면의 같은 도우미를 연결한다.
async function loadTrialDesk() {
  const trial = new URL('../renderer/solio-practice-view/trial-desk.mjs', import.meta.url);
  if (existsSync(new URL('common.mjs', trial))) return import(trial);
  const view = new URL('../solio-practice-view.mjs', trial);
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      if (ctx.parentURL === trial.href && ['./common.mjs', './controls.mjs'].includes(name)) {
        return { url: view.href, shortCircuit: true };
      }
      return next(name, ctx);
    },
    load(url, ctx, next) {
      if (url !== view.href) return next(url, ctx);
      const source = readFileSync(view, 'utf8') + '\nexport { ensurePracticeStyle, el, clearNode, checkNameInput, checkUnitInput, parseStrictInt, setInvalid, cleanServerLine, fmtWon, MISSING, stripBrokenSurrogates, detachNode, getApiRunner, makeSelect, makeTextInput, callDesk, isFatalDeskCode, mapDeskError };';
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try { return await import(trial); } finally { hooks.deregister(); }
}

test('C1: 무료 견적은 판매 여부가 바뀌어도 하나만 남고 결제와 가맹 이야기를 붙이지 않는다', async () => {
  const { createTrialDesk } = await loadTrialDesk();
  const { document: doc } = createMiniWindow();
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const state = { active: true, stamp: 'user', version: 1, phase: 'offer' };
  const desk = createTrialDesk({ doc, api: { run: async () => ({ ok: true }) }, get: () => state });
  desk.mount(host);
  for (const phase of ['offer', 'closed', 'offer']) {
    state.phase = phase;
    desk.sync();
    assert.equal(host.children.length, 1);
    assert.ok(host.querySelector('[data-desk="free-quote-run"]'));
    assert.doesNotMatch(host.textContent, /49만|490,000|가맹|결제와 환불/);
  }
  desk.dispose();
});

test('결제를 받지 않는 동안 내 가게 정보에는 홈페이지와 같은 맞춤 설정 상담 한 줄만 접혀 보인다', async () => {
  const { createStarter } = await import('../renderer/solio-starter-view.mjs');
  const { document: doc } = createMiniWindow();
  const asked = [], state = { phase: 'closed', opens: true, intent: 'purchase', stamp: 'user', version: 0 };
  const starter = createStarter({
    doc,
    api: { run: async (req) => { asked.push(req.action); if (req.action === 'state') return state.down ? { ok: false, code: 'UNAVAILABLE' } : { ok: true, phase: state.phase, test: false, days: [] }; if (req.action === 'help') return { ok: true, intent: state.intent }; return { ok: state.opens, code: 'FAILED' }; } },
    get: () => ({ active: true, stamp: state.stamp, version: state.version }),
  });
  const settle = () => new Promise((done) => setTimeout(done, 20));
  const root = starter.render();
  doc.body.appendChild(root);
  await settle();
  assert.equal(Boolean(root.open), false);
  assert.equal(root.querySelector('summary').textContent, '유료 맞춤 설정상담 접수 중');
  const text = root.textContent;
  assert.equal(text.split('49만 원').length - 1, 1);
  assert.match(text, /지금은 결제 없이 상담만 받습니다/);
  assert.doesNotMatch(text, /가맹|판매 준비|정식 판매|구매 전|구매 뒤|490,000|AI 업무 환경 세팅/);
  const press = async () => { root.querySelector('[data-starter="consult"]').click(); await settle(); };
  await press();
  assert.equal(asked.at(-1), 'consult');
  assert.match(root.textContent, /아직 아무것도 전송되지 않았으니/);
  state.opens = false;
  await press();
  assert.match(root.textContent, /브라우저가 열리지 않았으니 잠시 뒤 다시 눌러 주세요/);
  assert.equal(root.querySelector('[data-care-context]').getAttribute('data-care-context'), 'closed');
  const answer = async (box) => {
    box.querySelector('[data-care-question]').value = '맞춤 설정은 얼마인가요';
    box.querySelector('[data-care-ask]').click();
    await settle();
    return box.querySelector('[data-care-answer]').textContent;
  };
  assert.match(await answer(root), /1회 49만 원이며, 지금은 결제 없이 상담만 받습니다/);
  state.intent = 'payment'; // 이미 빠져나간 돈을 묻는 말은 상담으로 넘기지 않는다
  assert.match(await answer(root), /중복으로 다시 주문하지 말고/);
  state.intent = 'purchase';
  root.querySelector('[data-care-why]').click();
  await settle();
  assert.equal(root.querySelector('[data-care-question]').value, '유료 맞춤 설정은 무엇을 도와주고 어떻게 신청하나요');
  assert.match(root.querySelector('[data-care-answer]').textContent, /지금은 결제 없이 상담만 받습니다/);

  // 가게 정보를 저장한 뒤의 조회가 실패해도 결제 이야기를 꺼내지 않는다
  Object.assign(state, { down: true, version: 1 });
  starter.sync();
  await settle();
  assert.equal(asked.at(-1), 'state');
  assert.equal(root.querySelector('summary').textContent, '유료 맞춤 설정상담 접수 중');
  assert.equal(root.querySelector('[data-care-context]').getAttribute('data-care-context'), 'closed');
  assert.doesNotMatch(root.textContent, /중복 결제|재조회 단추로 현재/);
  state.down = false;
  starter.reset();

  state.phase = 'offer';
  const sale = starter.render();
  doc.body.appendChild(sale);
  await settle();
  assert.equal(Boolean(sale.open), true);
  assert.match(sale.querySelector('summary').textContent, /신청 가능 490,000원/);
  assert.equal(sale.querySelector('[data-starter="consult"]'), null);
  assert.match(await answer(sale), /1회 490,000원 기준 구성/);

  Object.assign(state, { phase: 'closed', stamp: 'other' });
  starter.sync();
  await settle();
  assert.equal(Boolean(sale.open), false);
  assert.equal(sale.querySelector('summary').textContent, '유료 맞춤 설정상담 접수 중');

  Object.assign(state, { down: true, stamp: 'third' });
  starter.sync();
  await settle();
  assert.equal(Boolean(sale.open), false);
  assert.equal(sale.querySelector('summary').textContent, '유료 맞춤 설정조회 필요');
  assert.ok(sale.querySelector('[data-starter="state"]'));
  assert.ok(sale.querySelector('[data-starter="consult"]'));
  assert.doesNotMatch(sale.textContent, /구매 전|구매 뒤|49만|490,000/);
  assert.match(await answer(sale), /1회 49만 원이며, 지금은 결제 없이 상담만 받습니다/);
  starter.dispose();
});
