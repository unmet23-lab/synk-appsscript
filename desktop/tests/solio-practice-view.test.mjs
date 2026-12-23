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

test('C1: 계정과 버전이 같아도 무료 견적 단계가 바뀌면 결제 안내를 다시 그린다', async () => {
  const { createTrialDesk } = await loadTrialDesk();
  const { document: doc } = createMiniWindow();
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const state = { active: true, stamp: 'user', version: 1, phase: 'offer' };
  const desk = createTrialDesk({ doc, api: { run: async () => ({ ok: true }) }, get: () => state });
  const button = () => host.querySelector('[data-desk="payment-guard-btn"]');
  desk.mount(host);
  assert.equal(button(), null);
  state.phase = 'closed';
  desk.sync();
  const closed = button();
  assert.ok(closed);
  desk.sync();
  assert.equal(button(), closed);
  state.phase = 'offer';
  desk.mount(host);
  assert.equal(button(), null);
  assert.equal(host.children.length, 1);
  desk.dispose();
});
