'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 구독 = require('../tools/lib/제미나이구독호출.js');


test('Google AI Pro 구독 모델은 정책 픽과 정확히 대응하고 자동 하향하지 않는다', () => {
  // 12-01 옛 모델 이름 정리로 3.1 Pro 구독 통로는 뺐다. 최상은 카본이다(tools/모델정책.js).
  assert.throws(() => 구독.구독모델('gemini-3.1-pro-preview', 'high'), /지원하지 않는 픽/);
  // 12-03 agy에서 gemini-3.8-flash가 빠졌다 — 같은 수준의 gemini-4-hydrogen으로 올린다(아래 시험)
  assert.equal(구독.구독모델('gemini-3.8-flash', 'medium'), 'gemini-4-hydrogen-medium');
  // 있는 모델이라도 받지 않는 수준이면 다른 수준이나 모델로 내리지 않고 멈춘다(카본은 high까지).
  assert.throws(() => 구독.구독모델('gemini-4-carbon', 'xhigh'), /자동 대체하지 않는다/);
  assert.throws(() => 구독.구독모델('없는-model', 'high'), /지원하지 않는 픽/);
  // 11-11 「전부 카본」 — 아르곤은 이름 · slug · 수준과 상관없이 카본 가장 높은 단계로 올라간다.
  for (const [m, t] of [['gemini-4-argon', 'high'], ['gemini-4-argon', 'low'], ['gemini-4-argon-medium', 'high'], ['gemini-4-argon-high', 'medium']]) {
    assert.equal(구독.구독모델(m, t), 'gemini-4-carbon-high', `${m}/${t}`);
  }
  assert.equal(구독.카본올림('gemini-4-argon', 'low').올림, 'gemini-4-argon/low');
  assert.equal(구독.카본올림('gemini-4-carbon', 'medium').올림, null);
  assert.equal(구독.구독모델('gemini-4-carbon', 'medium'), 'gemini-4-carbon-medium');
  assert.equal(구독.경로표['gemini-4-argon'], undefined, '아르곤으로 가는 길이 남아 있지 않다');
});

test('gemini-4-hydrogen은 low · medium · high · xhigh를 그대로 고른다', () => {
  for (const t of ['low', 'medium', 'high', 'xhigh']) {
    assert.equal(구독.구독모델('gemini-4-hydrogen', t), `gemini-4-hydrogen-${t}`, t);
  }
  assert.equal(구독.구독모델('gemini-4-hydrogen'), 'gemini-4-hydrogen-high', '수준을 안 주면 high');
  assert.throws(() => 구독.구독모델('gemini-4-hydrogen', 'max'), /지원하지 않는 픽 gemini-4-hydrogen\/max .*자동 대체하지 않는다/);
  assert.equal(구독.하이드로젠올림('gemini-4-hydrogen', 'low').올림, null, '처음부터 hydrogen이면 올림이 아니다');
});

test('agy에서 빠진 gemini-3.8-flash는 같은 사고 수준의 gemini-4-hydrogen으로 올라가고, 없던 수준은 멈춘다', () => {
  assert.equal(구독.경로표['gemini-3.8-flash'], undefined, 'agy에서 빠진 3.8-flash로 가는 길이 남아 있지 않다');
  for (const t of ['low', 'medium', 'high']) {
    assert.equal(구독.구독모델('gemini-3.8-flash', t), `gemini-4-hydrogen-${t}`, t);
  }
  assert.equal(구독.구독모델('gemini-3.8-flash'), 'gemini-4-hydrogen-high', '수준을 안 주면 high');
  // 이름에 수준이 붙었으면 그 수준을 쓴다(agy 관례 — slug가 수준을 고른다)
  assert.equal(구독.구독모델('gemini-3.8-flash-low', 'high'), 'gemini-4-hydrogen-low');
  assert.equal(구독.구독모델('gemini-3.8-flash-medium'), 'gemini-4-hydrogen-medium');
  assert.deepEqual(구독.하이드로젠올림('gemini-3.8-flash', 'medium'), { model: 'gemini-4-hydrogen', thinking: 'medium', 올림: 'gemini-3.8-flash/medium' });
  assert.deepEqual(구독.하이드로젠올림('gemini-3.8-flash-low', 'high'), { model: 'gemini-4-hydrogen', thinking: 'low', 올림: 'gemini-3.8-flash-low' });
  assert.equal(구독.하이드로젠올림('gemini-4-carbon', 'high').올림, null);
  // 3.8-flash에 없던 수준은 hydrogen에 있더라도 올리지 않고 멈춘다 — 다른 수준으로 내리거나 조용히 바꾸지 않는다
  for (const t of ['xhigh', 'bogus', 'minimal']) {
    assert.equal(구독.하이드로젠올림('gemini-3.8-flash', t).올림, null, t);
    assert.throws(() => 구독.구독모델('gemini-3.8-flash', t), /지원하지 않는 픽 gemini-3\.8-flash\/.*low · medium · high만 gemini-4-hydrogen으로 올린다.*자동 대체하지 않는다/, t);
  }
  assert.throws(() => 구독.구독모델('gemini-3.8-flash-xhigh', 'high'), /지원하지 않는 픽/);
  assert.throws(() => 구독.구독모델('gemini-3.8-flash-lite', 'high'), /지원하지 않는 픽/);
  // 카본 올림은 그대로다(시그니처 · 돌려주는 꼴)
  assert.deepEqual(구독.카본올림('gemini-4-argon', 'low'), { model: 'gemini-4-carbon', thinking: 'high', 올림: 'gemini-4-argon/low' });
});
test('agy 스트림은 정확히 한 완료 결과만 받고 모델·구조 응답을 보존한다', () => {
  const raw = [
    JSON.stringify({ event: 'init', init: { model: 'gemini-3.1-pro-high', cwd: 'temp' } }),
    JSON.stringify({ event: 'step_update', step_update: { state: 'DONE' } }),
    JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '{"지적":[]}', structured_output: { 지적: [] }, usage: { total_tokens: 12 } } }),
  ].join('\n');
  const r = 구독.결과읽기(raw);
  assert.equal(r.init.model, 'gemini-3.1-pro-high');
  assert.deepEqual(r.result.structured_output, { 지적: [] });
  assert.throws(() => 구독.결과읽기('{"event":"init","init":{}}\n'), /하나가 아니다/);
});

test('구독 자식에는 API 비밀값과 유료 API 허용 변수를 넘기지 않는다', () => {
  const env = 구독.비밀환경걷기({ PATH: 'ok', OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'y', GEMINI_API_KEY: 'z', GOOGLE_GEMINI_BASE_URL: 'https://paid.example', SYNK_ALLOW_PAID_API: '1' });
  assert.deepEqual(env, { PATH: 'ok' });
});

test('agy 백그라운드 업데이터가 임시방을 잡고 있어도 받은 답을 버리지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-review-'));
  try {
    const 잠김 = Object.assign(new Error('Permission denied'), { code: 'EPERM' });
    assert.equal(구독.임시방지우기(방, () => { throw 잠김; }), false);
    assert.equal(fs.existsSync(방), true);
    assert.equal(구독.임시방지우기(방), true);
    assert.equal(fs.existsSync(방), false);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
  assert.throws(() => 구독.임시방지우기(path.join(os.tmpdir(), '다른-방')), /경계 밖/);
});

test('Antigravity는 구독 기본 몫만 허용하고 크레딧·API 키 제공자 설정을 거절한다', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-settings-'));
  const p = path.join(d, 'settings.json');
  try {
    fs.writeFileSync(p, '{}');
    assert.deepEqual(구독.구독설정확인(p), { useG1Credits: false, sparseDefault: true });
    fs.writeFileSync(p, '{"useG1Credits":false}');
    assert.deepEqual(구독.구독설정확인(p), { useG1Credits: false, sparseDefault: false });
    fs.writeFileSync(p, '{"useG1Credits":true}');
    assert.throws(() => 구독.구독설정확인(p), /Use G1 Credits/);
    fs.writeFileSync(p, '{"modelProvider":"gemini"}');
    assert.throws(() => 구독.구독설정확인(p), /구독 통로가 아니다/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
