'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const load = name => import(pathToFileURL(path.join(__dirname, '..', 'ui', name)).href);

async function render(ai, overrides = {}, vt = {}) {
  const { STATES, NOW } = await load('engine-fixtures.js');
  const { renderScreen, drawer } = await load('screen-view.js');
  const { homeModel } = await load('screen-model.js');
  const state = { ...STATES.home, mode: 'backup', configured: true, profile: 'b2',
    automatic: true, intervalMinutes: 60, job: null, aiWork: { scope: 'A', ...ai }, ...overrides };
  const ctx = { state, now: NOW, model: homeModel(state, { now: NOW }), vt };
  return {
    body: renderScreen('ai-work', ctx).html,
    home: renderScreen('home', ctx).html,
    drawer: drawer(state),
  };
}

test('partial is the result of the overall run, counts refer only to a previous complete AI copy', async () => {
  const partial = { enabled: true, issue: 'partial' };
  const last = { count: 132, excluded: 8, at: '2026-03-10T00:00:00Z' };
  const { body, home, drawer } = await render({ ...partial, last });
  for (const label of [home, drawer]) assert.match(label, /AI 사본 확인 필요/);
  assert.match(body, /일부만 저장/);
  assert.match(body, /이번 AI 사본/);
  assert.match(body, /마지막으로 완료한 AI 사본/);
  assert.match(body, /132개/);
  assert.match(body, /정책상 제외/);
  for (const html of [body, (await render(partial)).body]) {
    assert.doesNotMatch(html, /AI 작업 파일을 일부만 담았|최신 사본은|나머지만 백업했습니다/);
  }
});

test('restore-only view does not infer saved AI files or the new machine schedule from ordinary backups', async () => {
  for (const readOnly of [true, false]) {
    const { body } = await render({ enabled: false, scope: null }, { mode: 'restore', readOnly });
    assert.doesNotMatch(body, /자동 백업이 켜져|AI 작업 백업이 꺼져|data-act="ai-(ask|off|accept|now)"/);
    assert.match(body, /먼저 읽기/);
    assert.match(body, /오래|이전 시점/);
    if (!readOnly) assert.doesNotMatch(body, /읽기 전용/);
  }
});

test('consent is bound to the current destination and busy jobs disable changes', async () => {
  const disabled = { enabled: false };
  const ask = { aiConsent: 'A' };
  const consent = await render(disabled, { profile: 'local' }, ask);
  assert.match(consent.body, /분실/);
  assert.match(consent.body, /민감/);
  assert.match(consent.body, /data-act="ai-accept"/);
  assert.doesNotMatch((await render({ ...disabled, scope: 'B' }, {}, ask)).body, /data-act="ai-accept"/);
  const busy = { job: { type: 'backup', stage: 'saving' } };
  for (const [config, vt, actions] of [
    [disabled, {}, ['ask']], [disabled, ask, ['accept']], [{ enabled: true }, {}, ['off', 'now']],
  ]) {
    const { body } = await render(config, busy, vt);
    for (const action of actions) {
      const button = body.match(new RegExp('<button[^>]*data-act="ai-' + action + '"[^>]*>'));
      assert.ok(button, action);
      assert.match(button[0], /disabled/);
    }
  }
});
