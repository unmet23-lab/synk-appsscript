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
    tone: renderScreen('ai-work', ctx).tone,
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
  assert.match(body, /제외한 항목 8개/);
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

test('a restored folder never hides a failed backup and old drill alerts stop when protection is off', async () => {
  const ready = { context: 'backup', ready: { id: 'restore' } };
  for (const [issue, label] of [['failed', /백업 실패/], ['cleanup', /임시 파일 정리/]]) {
    const { home, drawer, body } = await render({ ...ready, enabled: true, issue });
    for (const html of [home, drawer]) assert.match(html, label);
    assert.match(body, /data-act="ai-preview"/);
  }
  for (const result of ['failed', 'unavailable']) {
    const drill = { result };
    assert.match((await render({ enabled: true, drill })).home, /재점검 필요/);
    assert.doesNotMatch((await render({ enabled: false, drill })).home, /재점검 필요/);
  }
  assert.match((await render({ ...ready, enabled: false })).home, /적용 준비됨/);
});

test('AI resume offers point-in-time recovery even in a fresh profile, never auto-enables backup', async () => {
  const ready={id:'ready-one',at:'2026-12-16T00:30:02Z'};
  const ai={context:'old',enabled:false,scope:null,ready};
  const vt={aiResume:{context:'old',readyId:ready.id,preview:{token:'secret-ticket',tools:['Codex'],available:1,conflicts:3,manual:2}}};
  const fresh={mode:'restore',readOnly:true};
  const {body}=await render(ai,fresh,vt);
  assert.match(body,/data-act="ai-apply"/);
  assert.match(body,/data-act="ai-history"/);
  assert.doesNotMatch(body,/secret-ticket|data-act="ai-(accept|ask|drill|now)"/);
  assert.match(body,/10분 안에 한 번/);
  assert.match(body,/계획 파일/);
  const applied=await render(ai,fresh,{aiApplied:{context:'old',readyId:ready.id,added:1,failed:0}});
  assert.match(applied.body,/결과 닫기/);
  assert.doesNotMatch(applied.body,/data-act="ai-apply"/);
  assert.match(applied.body,/AI 자료를 이 PC에 넣었습니다/);
  // 결과의 수와 큰 문장이 같은 사실을 말한다
  const outcome=async(added,failed)=>(await render(ai,fresh,{aiApplied:{context:'old',readyId:ready.id,added,failed}})).body;
  const none=await outcome(0,3), part=await outcome(5,2), same=await outcome(0,0);
  assert.match(none,/AI 자료를 넣지 못했습니다/);
  assert.match(part,/AI 자료 2개를 넣지 못했습니다/);
  assert.match(part,/5개는 넣었고/);
  for(const html of [none,part])assert.doesNotMatch(html,/넣기 끝남|이 PC에 넣었습니다/);
  assert.match(same,/새로 넣은 AI 자료가 없습니다/);
  const older=await render({...ai,context:'different'},fresh,vt);
  assert.doesNotMatch(older.body,/data-act="ai-apply"/);
  assert.match(older.body,/data-act="ai-preview"/);
  const zero=structuredClone(vt);
  zero.aiResume.preview.available=0;
  assert.doesNotMatch((await render(ai,fresh,zero)).body,/data-act="ai-apply"/);
});

test('discovery text is escaped and history requires a separate, in-context confirmation',async()=>{
  const at='2026-12-16T00:30:02Z';
  const ai={enabled:true,context:'home',last:{at,count:3,discovery:{tools:['Gemini CLI'],newTools:[],outside:1,folders:['<img src=x>'],excerpts:2}},
    drill:{result:'unavailable',at,files:0}};
  const item={id:'id-of-point',at,ai:false};
  const vt={aiHistory:{context:'home',readyId:null,items:[item],more:true,offset:0}};
  const {body}=await render(ai,{},vt);
  assert.doesNotMatch(body,/<img src=x>|data-act="ai-restore"/);
  assert.match(body,/업무 인계\.txt/);
  assert.match(body,/검사 불가/);
  for (const action of ['ai-history-next','ai-point-0','ai-drill']) assert.ok(body.includes('data-act="'+action+'"'));
  vt.aiHistory.selected=item;
  const confirm=(await render(ai,{},vt)).body;
  assert.match(confirm,/data-act="ai-restore"/);
  assert.match(confirm,/이후 자료는 제외/);
  assert.doesNotMatch((await render({...ai,context:'different'},{},vt)).body,/data-act="ai-restore"/);
});

test('switched-off AI work is neutral, not the green of a healthy backup', async () => {
  const last = { count: 132, excluded: 8, at: '2026-03-10T00:00:00Z' };
  assert.equal((await render({ enabled: false })).tone, 'off');
  assert.equal((await render({ enabled: false, last })).tone, 'off');
  assert.equal((await render({ enabled: true, last })).tone, 'ok');
  assert.equal((await render({ enabled: false }, {}, { aiConsent: 'A' })).tone, 'warn');
  assert.equal((await render({ enabled: false, issue: 'failed' })).tone, 'bad');
});
