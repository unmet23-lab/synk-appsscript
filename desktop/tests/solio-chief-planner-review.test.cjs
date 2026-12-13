'use strict';
/* 솔리오 치프 계획기 검수 회귀 시험. 3회차(백엔드 묶음 c: 아르곤 B1~B6 · GPT GB1~GB10)와 5회차(묶음 e) 기획 판단을 함께 고정한다.
   5회차 기획 판단(12-13): 계획 AI가 없을 때의 낱말 규칙 계획, 목표 글 속 부서 이름 짐작, 결제 · 게시 정규식 선거름, 경로 끝 짐작을 걷었다.
   그 자리의 시험은 「짐작하지 않고 정직하게 멈춘다」를 고정한다. 계획기만 부른다(호스트 · 실행기 시험은 solio-chief-host.test.cjs). */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/solio-chief-planner.cjs');

const step = (id, capability, action = null, extra = {}) => ({stepId: id, capability, method: action ? 'act' : 'snapshot', action, ...extra});

/* ── B1: 가장 강한 거절이 모양 오류보다 먼저, 회수 없음 ── */
test('3회차 B1 · 5회차: 앞 단계의 모양 오류 · 여섯 단계 이상이 뒤 단계의 명시적 차단을 가리지 않고, 다른 계획으로 새지 않는다', async () => {
  const depts = [{id: 'dmkt01', name: '마케팅부', prohibitions: ['메일 발송 금지']}, {id: 'dops01', name: '운영부'}, {id: 'ddev01', name: '개발부'}];
  const bad = {stepId: 's1', capability: 'homepage', method: 'act', action: 'revise', args: {instruction: ''}};
  const filler = i => ({stepId: 'f' + i, capability: 'competitors', method: 'snapshot', action: null});
  const cases = [
    [[bad, {stepId: 's2', capability: 'auto-reply', method: 'act', action: 'draft-send', departmentId: 'dmkt01'}], {code: 'CHIEF_DEPARTMENT_PROHIBITED'}],
    [[bad, {stepId: 's2', capability: 'auto-reply', method: 'act', action: 'sns-post'}], {code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1'}],
    [[bad, {stepId: 's2', capability: 'competitors', method: 'act', action: 'delete-all'}], {code: 'CHIEF_ACTION_NOT_ALLOWED'}],
    [[bad, {stepId: 's2', capability: 'homepage', method: 'act', action: 'revise', args: {instruction: 'sk-ant-api03-' + 'a'.repeat(40)}}], {code: 'SECRET_IN_GOAL'}],
    [[bad, {stepId: 's2', capability: 'contests', method: 'snapshot', action: null, departmentId: 'dops01'}], {code: 'CHIEF_PLAN_INVALID', reason: 'NOT_ATTACHED'}],
    [[...Array.from({length: 5}, (_, i) => filler(i)), {stepId: 's9', capability: 'payment', method: 'act', action: 'checkout'}], {code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1'}],
    [[...Array.from({length: 6}, (_, i) => filler(i)), {stepId: 's9', capability: 'competitors', method: 'snapshot', action: null, departmentId: 'nope'}], {code: 'CHIEF_PLAN_INVALID', explicitDepartmentMismatch: true}],
    // 여러 거절이 함께면 가장 강한 것(비밀 > 범위 밖 > 표에 없는 행동 > 금지 부서)
    [[{stepId: 'a', capability: 'auto-reply', method: 'act', action: 'draft-send', departmentId: 'dmkt01'}, {stepId: 'b', capability: 'competitors', method: 'act', action: 'nope'}, {stepId: 'c', capability: 'ads', method: 'act', action: 'run'}], {code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1'}],
  ];
  for (const [steps, want] of cases) {
    assert.throws(() => P.buildPlan(steps, {departments: depts}), want, JSON.stringify(steps).slice(0, 120));
    await assert.rejects(P.makePlan({goal: '문의 답장 보내 줘', departments: depts, plannerTurn: async () => ({steps})}), want, JSON.stringify(steps).slice(0, 120));
  }
  // 모양 오류만 있어도 다른 계획(낱말 규칙)으로 회수하지 않고 그 거절로 멈춘다(5회차)
  await assert.rejects(P.makePlan({goal: '경쟁사 조사', departments: depts, plannerTurn: async () => ({steps: [bad]})}), {code: 'CHIEF_PLAN_INVALID'});
  // 빈 값 · 객체가 아닌 단계 · 이모지 인자는 강한 거절이 아니다
  assert.equal(P.strongestRejection([null, 1, 'x', {}, {capability: '😀', method: 'act', action: '😀'}], {departments: depts}).code, 'CHIEF_ACTION_NOT_ALLOWED');
  assert.equal(P.strongestRejection([], {departments: depts}), null);
});

/* ── 5회차: 계획 AI가 없거나 실패하면 정직하게 멈춘다 ── */
test('5회차 기획 판단: 자유 목표 글은 계획 AI가 있을 때만 계획하고, 없거나 실패하면 낱말 규칙으로 회수하지 않는다', async () => {
  const depts = [{id: 'dmkt01', name: '마케팅부'}, {id: 'dpl01', name: '기획부'}];
  // 계획 AI가 없다(본체가 넣지 않음 · CLI 없음 · 권한 없음)
  await assert.rejects(P.makePlan({goal: '경쟁사 조사해 줘', departments: depts}), {code: 'CHIEF_PLANNER_UNAVAILABLE'});
  for (const code of ['NO_CLI', 'NOT_ALLOWED']) {
    await assert.rejects(P.makePlan({goal: '경쟁사 조사해 줘', departments: depts, plannerTurn: async () => { throw Object.assign(new Error(code), {code}); }}), {code: 'CHIEF_PLANNER_UNAVAILABLE'}, code);
  }
  // 계획 AI가 실패했다(시간 초과 · 저장 오류 · 모양 오류 · 빈 답)
  for (const thrown of [new Error('down'), Object.assign(new Error('x'), {code: 'FOLDER'}), Object.assign(new Error('x'), {code: 'STORAGE'}), Object.assign(new Error('x'), {code: 'PLAN'})]) {
    await assert.rejects(P.makePlan({goal: '경쟁사 조사해 줘', departments: depts, plannerTurn: async () => { throw thrown; }}), {code: 'CHIEF_PLAN_INVALID', reason: 'PLANNER_FAILED'}, String(thrown.code));
  }
  for (const res of [null, {}, {steps: null}, {steps: []}, {steps: 'x'}]) {
    await assert.rejects(P.makePlan({goal: '경쟁사 조사해 줘', departments: depts, plannerTurn: async () => res}), {code: 'CHIEF_PLAN_INVALID', reason: 'NO_STEPS'}, JSON.stringify(res));
  }
  // 로그인이 바뀌었거나 고위험으로 막힌 답은 그대로 올린다
  for (const code of ['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK']) {
    await assert.rejects(P.makePlan({goal: '경쟁사 조사해 줘', departments: depts, plannerTurn: async () => { throw Object.assign(new Error(code), {code}); }}), {code}, code);
  }
  // 빠른 시작은 계획 AI 없이 고정 단계로 만든다
  const quick = await P.makePlan({goal: '', template: 'ch-research-brief', departments: depts});
  assert.deepEqual([quick.source, quick.steps.map(s => s.capability)], ['template', ['competitors', 'contests', 'market-demand']]);
  // 걷은 낱말 규칙 이름은 더 이상 내보내지 않는다
  for (const gone of ['ruleSteps', 'ruleCandidates', 'namedDepartments', 'assignNamedDepts', 'outOfScopeGoal', 'absolutePathsIn']) assert.equal(P[gone], undefined, gone);
});

/* ── 5회차: 결제 · 게시 목표는 계획 AI의 outOfScope 답으로 멈춘다 ── */
test('5회차 GB9 · GB10: 결제 · 충전 · 게시 목표는 목표 글을 정규식으로 가르지 않고 계획 AI의 outOfScope 답으로 수동 안내를 낸다', async () => {
  const depts = [{id: 'dmkt01', name: '마케팅부'}];
  const seen = [];
  const outOf = P.makePlan({goal: '인스타에 로고 올려 줘', departments: depts, plannerTurn: async x => { seen.push(x); return {steps: [], outOfScope: true}; }});
  await assert.rejects(outOf, e => e.code === 'CAPABILITY_OUT_OF_SCOPE_PHASE1' && e.manual === P.MANUAL_GUIDE);
  // 계획 AI에 그 규칙을 함께 건넨다
  assert.match(seen[0].limits, /outOfScope/);
  assert.ok(seen[0].limits.includes(P.PLAN_RULES));
  // 결제를 말하지만 시키지 않는 목표는 계획 AI가 단계를 세우면 그대로 돈다(정규식이 먼저 막지 않는다)
  const ok = await P.makePlan({goal: '결제하지 말고 경쟁사만 확인해 줘', departments: depts, plannerTurn: async () => ({steps: [step('s1', 'competitors')], outOfScope: false})});
  assert.deepEqual(ok.steps.map(s => s.capability), ['competitors']);
  // 단계 자체가 결제 · 게시면 코드 고정 표가 막는다
  await assert.rejects(P.makePlan({goal: '경쟁사 확인', departments: depts, plannerTurn: async () => ({steps: [step('s1', 'auto-reply', 'sns-post')]})}), {code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1'});
});

/* ── B2 · B3 · GB11: 글 속 경로 ── */
test('3회차 B2 · B3 · 5회차 GB11: 글 속 경로는 끝을 짐작하지 않고 경로처럼 보이는 조각이 있는지만 본다', () => {
  for (const g of ['C:/Users/q1212/AppData/x.json 봐 줘', 'C:\\Users\\alice\\My Project (1)\\a.txt 봐 줘', '"C:/AllowedWork/a.txt 참고"', '\\\\server\\share\\a 봐', 'file:///C%3A/AllowedWork/evil-link',
    'FILE:///etc/passwd', ' /etc/hosts 봐', '폴더/etc/hosts를 봐', '설정/Users/a/.ssh 봐', '경로=/opt/x', '~/Documents 정리', '“/srv/ok/a.txt 와 /etc/shadow”', '(/var/log) 확인', '「/home」', 'd:/x'])
    assert.equal(P.mentionsPath(g), true, g);
  for (const g of ['경쟁사/공모전 조사해 줘', '1분기/2분기 경쟁사 조사해 줘', 'A/B 시험', '50/50 나눠', 'https://example.com/about 참고', 'http://a.b/c', '매출/비용 정리', '/', ' / ', '',
    '가/나/다', '한글/😀 섞인 말', 'profile: 확인', 'C: 드라이브 용량', '3:2 비율'])
    assert.equal(P.mentionsPath(g), false, g);
  // 6회차 카본 A2: 한영 병기(「메일/SNS」)는 경로가 아니다. 한글 바로 뒤 빗금은 알려진 뿌리 폴더일 때만 경로다
  for (const g of ['마케팅/SNS 문의', '메일/SNS 문의 답장 초안 만들어 줘', '모바일/PC 홈페이지 초안', '경쟁사/AI 시장 조사', '국내/OSS 조사', '메일/SNS/블로그 점검'])
    assert.equal(P.mentionsPath(g), false, g);
  // ~/ 와 역슬래시 뒤에 한글 · 숫자 이름이 와도 경로다. 지나친 막힘은 받아들인다: 공백 뒤 「/about」은 경로로 본다
  for (const g of ['~/문서/비밀.txt', '~/2026/보고서.pdf', '\\문서\\비밀.txt', '\\2026\\매출.xlsx', '폴더\\문서 봐', '폴더/Users/a', '설정/etc/hosts', ' /2026/x', '홈페이지 /about 문구'])
    assert.equal(P.mentionsPath(g), true, g);
  // 6회차 카본 A3: 역슬래시 하나로 시작하는 값도 경로로 돌려 경계 가드가 보고, 글자를 푼 뒤 줄바꿈이 생기면 경로 하나가 아니다
  assert.equal(P.pathValueOf('\\Windows\\System32'), '\\Windows\\System32');
  assert.equal(P.pathValueOf('file:///C:/a%0ab'), null);
  assert.equal(P.mentionsPath('file:///C:/a%0ab'), true, '돌리지 못한 file 주소는 글 속 경로로 막힌다');
  // 값 전체가 경로 하나인 칸(구조 인자)은 그 경로를 경계 가드에 넘긴다. 글 속에 섞인 경로는 null이다
  for (const [v, want] of [['C:/a/b.txt', 'C:/a/b.txt'], ['/etc/hosts', '/etc/hosts'], ['\\\\srv\\share', '\\\\srv\\share'], ['file:///C%3A/a', 'C:/a'], ['file:///C:/a%20b.txt', 'C:/a b.txt'],
    ['file://host/share/a', '\\\\host\\share\\a'], ['file://localhost/Users/a', '/Users/a']]) assert.equal(P.pathValueOf(v), want, v);
  for (const v of ['참고 C:/a', 'C:/a\n둘째 줄', '경쟁사', '', null, 5, 'https://a.com/x']) assert.equal(P.pathValueOf(v), null, String(v));
  assert.doesNotThrow(() => P.pathValueOf('file:///C:/%E0%A4%A 깨진 글자'));
  // 긴 글에서도 느려지지 않는다
  const t0 = Date.now();
  P.mentionsPath('가/나 '.repeat(20000));
  assert.ok(Date.now() - t0 < 2000);
});

/* ── B6: 메일 보내기 인자 ── */
test('3회차 B6: 메일 보내기의 빈 인자(null · 빈 글)는 없는 인자와 같거나 거절되고, 다른 필수 인자는 표의 required 하나로 검사한다', () => {
  const depts = [{id: 'dops01', name: '운영부'}];
  const send = args => P.buildPlan([{stepId: 's1', capability: 'auto-reply', method: 'act', action: 'draft-send', args}], {departments: depts})[0];
  const base = send({});
  for (const a of [{draftId: null, to: null}, {draftId: null}, {to: null}]) assert.deepEqual([send(a).args, send(a).argsDigest], [{}, base.argsDigest], JSON.stringify(a));
  for (const a of [{draftId: ''}, {draftId: '   '}, {draftId: 5}]) assert.throws(() => send(a), {code: 'CHIEF_PLAN_INVALID'}, JSON.stringify(a));
  assert.deepEqual(send({draftId: 'd-1'}).args, {draftId: 'd-1'});
  // 계획 AI에 초안 번호를 필수로 알리지 않는다(번호를 지어내게 만드는 원인)
  assert.deepEqual(P.CHIEF_ACTION_TABLE['auto-reply'].act['draft-send'].required, []);
  // 다른 필수 인자는 null로 두면 거절
  for (const s of [{capability: 'homepage', action: 'revise', args: {instruction: null}}, {capability: 'branding', action: 'select', args: {readId: 'r', optionId: null}},
    {capability: 'auto-reply', action: 'draft-create', args: {channel: 'mail', incomingText: '   '}}]) {
    assert.throws(() => P.buildPlan([{stepId: 's1', method: 'act', ...s}], {departments: [{id: 'd1', name: '기획부'}, {id: 'd2', name: '운영부'}]}), {code: 'CHIEF_PLAN_INVALID'}, s.action);
  }
});

/* ── GB1: 공백 섞인 연락처 ── */
test('3회차 GB1 · 5회차 GB1: 숫자 사이에 공백 · 하이픈이 섞인 전화번호 · 계좌도 계획 AI에 넘기기 전에 가린다', async () => {
  for (const p of ['010 - 1234 - 5678', '010 -1234- 5678', '010  1234  5678', '02 - 123 - 4567', '+82 - 10 - 1234 - 5678', '(02) - 1234 - 5678', '010 . 1234 . 5678'])
    assert.equal(P.maskGoal('연락 ' + p + ' 문의'), '연락 [전화번호] 문의', p);
  for (const a of ['110 - 123 - 456789', '110 -123- 456789', '123 456789 01 234', '1234.5678.9012', '9876-543-21098']) assert.equal(P.maskGoal('계좌 ' + a), '계좌 [계좌]', a);
  for (const keep of ['2026 12 13 회의', '1분기 2분기 30 40', '3 - 4 - 5', '12345678']) assert.equal(P.maskGoal(keep), keep, keep);
  const seen = [];
  await P.makePlan({goal: '고객 연락처 010 - 1234 - 5678 문의 답장 초안', departments: [{id: 'dops01', name: '운영부'}],
    plannerTurn: async x => { seen.push(x.taskSummary); return {steps: [{stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null}]}; }});
  assert.doesNotMatch(seen[0], /1234|5678/);
});

/* ── GB6 · GB7 · GB8: 부서를 짐작하지 않는다 ── */
test('3회차 GB9 · 5회차 GB6 · GB7 · GB8: 목표 글의 부서 이름을 짐작하지 않고, 부서를 비운 단계는 맡을 부서가 하나뿐일 때만 정한다', async () => {
  const depts = [{id: 'dsal01', name: '영업부'}, {id: 'dmkt01', name: '마케팅부'}];
  // 계획 AI가 고른 부서는 그대로 쓴다
  const ai = await P.makePlan({goal: '영업부 메일 확인하고 마케팅부 경쟁사 조사해 줘', departments: depts,
    plannerTurn: async () => ({steps: [step('s1', 'auto-reply', null, {departmentId: 'dsal01'}), step('s2', 'competitors', null, {departmentId: 'dmkt01'})]})});
  assert.deepEqual(ai.steps.map(s => s.departmentId), ['dsal01', 'dmkt01']);
  // 비운 단계: 그 기능이 붙은 부서가 둘이면 목표 글에 부서 이름이 있어도 고르지 않는다
  await assert.rejects(P.makePlan({goal: '영업부 메일 확인', departments: depts, plannerTurn: async () => ({steps: [step('s1', 'auto-reply')]})}),
    {code: 'CHIEF_PLAN_INVALID', reason: 'DEPARTMENT_AMBIGUOUS'});
  // 하나만 붙었으면 그 부서
  assert.deepEqual((await P.makePlan({goal: '경쟁사 조사', departments: depts, plannerTurn: async () => ({steps: [step('s1', 'competitors')]})})).steps.map(s => s.departmentId), ['dmkt01']);
  // 금지에 걸린 부서는 후보에서 빠진다(남은 하나가 맡는다)
  const ban = [{id: 'dsal01', name: '영업부', prohibitions: ['금지: auto-reply']}, {id: 'dmkt01', name: '마케팅부'}];
  assert.deepEqual(P.pickDept(ban, 'auto-reply', null, null).id, 'dmkt01');
  // 모두 금지면 금지 거절, 붙은 부서가 없으면 붙지 않음 거절
  assert.throws(() => P.pickDept([{id: 'a', name: '영업부', prohibitions: ['금지: auto-reply']}], 'auto-reply', null, null), {code: 'CHIEF_DEPARTMENT_PROHIBITED'});
  assert.throws(() => P.pickDept([{id: 'x', name: '총무부'}], 'auto-reply', null, null), {code: 'CHIEF_PLAN_INVALID'});
  // 「운영부담」 같은 낱말이 부서 고르기에 끼어들 길이 없다(목표 글을 읽지 않는다)
  const ops = [{id: 'dops01', name: '운영부'}, {id: 'dpl01', name: '기획부'}];
  const r = await P.makePlan({goal: '운영부담 줄일 지원사업 공모전 찾아줘', departments: ops, plannerTurn: async () => ({steps: [step('s1', 'contests')]})});
  assert.deepEqual(r.steps.map(s => s.departmentId), ['dpl01']);
});

/* ── 5회차: 큐 단계는 맡기기까지만 ── */
test('5회차 기획 판단: 큐 단계(오래 걸리는 작업)에 기대는 단계는 계획에서 거절하고, 계획 AI에 맡기기 행동을 알린다', async () => {
  const depts = [{id: 'dpl01', name: '기획부'}];
  for (const [cap, action, args] of [['branding', 'generate', {}], ['homepage', 'generate', {}], ['homepage', 'revise', {instruction: '첫 화면 문구 다듬기'}], ['contests', 'scan', {}]]) {
    const q = step('s1', cap, action, {args});
    assert.throws(() => P.buildPlan([q, step('s2', 'bizplan', null, {dependsOn: ['s1']})], {departments: depts}), {code: 'CHIEF_PLAN_INVALID', reason: 'DEPENDS_ON_HANDOFF'}, cap + ':' + action);
    // 기대지 않으면 함께 세울 수 있다
    assert.equal(P.buildPlan([q, step('s2', 'bizplan')], {departments: depts}).length, 2, cap + ':' + action);
  }
  // 읽기 · 초안 단계에 기대는 것은 그대로다
  assert.equal(P.buildPlan([step('s1', 'branding', 'about-save', {args: {}}), step('s2', 'branding', null, {dependsOn: ['s1']})], {departments: depts}).length, 2);
  const seen = [];
  await P.makePlan({goal: '공모전 찾아 줘', departments: depts, plannerTurn: async x => { seen.push(x); return {steps: [step('s1', 'contests')]}; }});
  const contests = seen[0].capabilities.find(c => c.capability === 'contests');
  assert.deepEqual(contests.handoffActions, ['scan']);
  assert.match(seen[0].limits, /handoffActions/);
});

/* ── 5회차: 빠른 시작의 부서 ── */
test('5회차 기획 판단 · 7회차 A4 · GA9: 빠른 시작은 기능마다 그 기능의 모든 행동이 금지되지 않은 부서 하나에 맡기고, 그런 부서가 여럿이면 사람이 고른다', async () => {
  // 문의 답장 초안: 앞 부서가 새 문의 읽기(check-now)를 금지했으면 두 단계 모두 다음 부서로
  const depts = [{id: 'dmkt01', name: '마케팅부', prohibitions: ['금지: auto-reply/check-now']}, {id: 'dops01', name: '운영부'}];
  const r = await P.makePlan({goal: '', template: 'ch-inquiry-draft', departments: depts});
  assert.deepEqual(r.steps.map(s => [s.capability, s.departmentId]), [['auto-reply', 'dops01'], ['auto-reply', 'dops01']]);
  // 금지가 없어 맡을 부서가 둘이면 첫 부서로 짐작하지 않고 고를 부서를 돌려주며, 고른 부서에 두 단계를 모두 맡긴다(유호님 「고르는 칸 만들기」)
  const two = [{id: 'dmkt01', name: '마케팅부'}, {id: 'dops01', name: '운영부'}];
  await assert.rejects(P.makePlan({goal: '', template: 'ch-inquiry-draft', departments: two}),
    {code: 'CHIEF_DEPARTMENT_CHOICE', choices: [{capability: 'auto-reply', name: '자동 답장 비서', departments: [{id: 'dmkt01', name: '마케팅부'}, {id: 'dops01', name: '운영부'}]}]});
  const free = await P.makePlan({goal: '', template: 'ch-inquiry-draft', departments: two, pick: {'auto-reply': 'dops01'}});
  assert.ok(free.steps.every(s => s.departmentId === 'dops01'));
  // 붙은 부서가 모두 금지면 금지 거절
  await assert.rejects(P.makePlan({goal: '', template: 'ch-inquiry-draft', departments: [{id: 'dmkt01', name: '마케팅부', prohibitions: ['금지: auto-reply']}]}), {code: 'CHIEF_DEPARTMENT_PROHIBITED'});
  // 붙은 부서가 없는 기능은 빠지고, 빠진 만큼 빠른 시작 실적으로 치지 않는다
  const part = await P.makePlan({goal: '', template: 'ch-research-brief', departments: [{id: 'dmkt01', name: '마케팅부'}]});
  assert.deepEqual([part.steps.map(s => s.capability), part.templateComplete], [['competitors'], false]);
});

/* ── GB14: 개인화 읽기 ── */
test('5회차 GB14: 개인화 읽기는 로그인 바뀜과 고위험 차단을 「개인화 없음」으로 바꾸지 않고 올린다', async () => {
  for (const code of ['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK']) {
    await assert.rejects(P.readMotif(async () => { throw Object.assign(new Error(code), {code}); }, {compartment: 'company', taskSummary: 'x'}), {code}, 'throw ' + code);
    await assert.rejects(P.readMotif(async () => ({ok: false, code}), {compartment: 'company', taskSummary: 'x'}), {code}, 'ok:false ' + code);
  }
  // 그 밖의 오류는 개인화 없이 잇는다
  const none = await P.readMotif(async () => { throw new Error('down'); }, {compartment: 'company', taskSummary: 'x'});
  assert.deepEqual([none.blocked, none.degraded, none.items], [false, true, []]);
  const slow = await P.readMotif(() => new Promise(() => {}), {compartment: 'company', taskSummary: 'x', timeoutMs: 20});
  assert.equal(slow.timedOut, true);
});

/* ── 5회차 카본 지적(B7 · B8 · B10 · B11 · A2) ── */
test('5회차 카본 B7 · B8 · B10 · B11 · A2: 섞인 빗금 경로, file 주소 풀기, 유니코드 하이픈 가림, 한 사슬 한 부서, 계획 AI 울타리', async () => {
  // B7: 섞인 빗금으로 시작하는 공유 경로도 경로다. 웹 주소는 여전히 아니다
  for (const g of ['"\\/server/share/x" 확인', '/\\server\\x 봐', '\\/?/C:/Origin/a 읽어']) assert.equal(P.mentionsPath(g), true, g);
  for (const g of ['https://example.com/a 참고', 'http://a.b/c']) assert.equal(P.mentionsPath(g), false, g);
  // B8: 빗금 둘 뒤 드라이브 글자는 드라이브, 잘못된 %가 섞여도 바른 묶음은 푼다
  assert.equal(P.pathValueOf('file://C:/Allowed/doc.md'), 'C:/Allowed/doc.md');
  assert.equal(P.fileUrlPath('file:///C%3A%2FOrigin%2Fdocs%'), 'C:/Origin/docs%');
  assert.equal(P.fileUrlPath('file://host/share/a'), '\\\\host\\share\\a');
  // B10: 유니코드 하이픈 · 두 묶음 계좌 · 공백 네 묶음 계좌도 가린다
  for (const a of ['010\u20111234\u20115678', '010\u20131234\u20135678', '12345678-01', '110-123456789', '012 123456 01 012'])
    assert.doesNotMatch(P.maskGoal('번호 ' + a + ' 문의'), /\d{4}/, a);
  // B11: 같은 기능의 앞 단계에 기대는 단계는 같은 부서여야 한다
  const depts = [{id: 'dmkt01', name: '마케팅부', prohibitions: ['메일 발송 금지']}, {id: 'dcs01', name: '고객지원부'}];
  const read = {stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null};
  const draft = {stepId: 's2', capability: 'auto-reply', method: 'act', action: 'draft-create', args: {channel: 'mail', incomingText: '가격 문의'}, dependsOn: ['s1']};
  assert.throws(() => P.buildPlan([{...read, departmentId: 'dmkt01'}, {...draft, departmentId: 'dcs01'}], {departments: depts}), {code: 'CHIEF_PLAN_INVALID', reason: 'DEPARTMENT_AMBIGUOUS'});
  assert.deepEqual(P.buildPlan([{...read, departmentId: 'dcs01'}, {...draft, departmentId: 'dcs01'}], {departments: depts}).map(s => s.departmentId), ['dcs01', 'dcs01']);
  // 다른 기능끼리는 부서가 달라도 된다
  assert.equal(P.buildPlan([{stepId: 'a', capability: 'competitors', method: 'snapshot', action: null, departmentId: 'dmkt01'},
    {...read, stepId: 'b', departmentId: 'dcs01', dependsOn: ['a']}], {departments: depts}).length, 2);
  // A2: 계획 AI 차례에 울타리(alive)를 그대로 건넨다
  let got = null;
  const alive = () => true;
  await P.makePlan({goal: '경쟁사 조사', departments: depts, alive, plannerTurn: async x => { got = x.alive; return {steps: [step('s1', 'competitors')]}; }});
  assert.equal(got, alive);
});

/* ── 6회차(검수 f) GA3 · GA4 ── */
test('6회차 GA3 · GA4: 날짜와 시각은 계좌로 가리지 않고, 웹 주소 속 한글 경로는 파일 경로로 보지 않는다', () => {
  // 날짜 뒤에 시각 숫자가 이어져도 날짜는 남는다. 날짜처럼 보여도 숫자 묶음이 더 붙으면 계좌로 가린다
  for (const keep of ['홈페이지에 2026.12.13 14시 마감이라고 적어 줘', '2026-12-13 15시 회의', '2026/12/13 마감', '2026 12 13 14시'])
    assert.equal(P.maskGoal(keep), keep, keep);
  for (const a of ['2012-11-22-3333', '110-2026-12-13', '2026-12-13 123456', '2026.13.45 1234']) assert.match(P.maskGoal('계좌 ' + a), /\[계좌\]/, a);
  assert.equal(P.maskGoal('2026.12.13 계좌 110-123-456789'), '2026.12.13 계좌 [계좌]');
  // 날짜를 잠깐 맡겨 두는 표식은 원문에 섞인 같은 글자로 흉내 낼 수 없다
  assert.equal(P.maskGoal('a\u0000k\u0000b 2026.12.13'), 'akb 2026.12.13');
  // 웹 주소는 한글 경로가 들어 있어도 경로가 아니다. 주소 밖의 경로는 그대로 잡는다
  for (const g of ['https://shop.example/상품/detail 경쟁사 가격 조사', 'http://가게.예시/메뉴/A 참고', '(https://a.com/x/y) 봐 줘'])
    assert.equal(P.mentionsPath(g), false, g);
  for (const g of ['https://a.com/x 와 C:/a', 'https://a.com 그리고 ~/Documents']) assert.equal(P.mentionsPath(g), true, g);
});

test('7회차 GA1 · 카본 A1: 날짜 뒤에 숫자 묶음이 하나라도 더 이어지면 통째로 가리고, 날짜 범위와 단위 붙은 수는 남긴다', () => {
  // 날짜처럼 시작하는 계좌번호는 뒤 묶음 자릿수와 상관없이 숫자가 하나도 남지 않게 가린다
  for (const a of ['2026-12-13-45', '2024-05-12-09-123456', '2026-11-20-05', '2026-12-13 123456', '2026 12 13 45', '2026.12.13 – 45'])
    assert.equal(P.maskGoal('계좌 ' + a + ' 입금'), '계좌 [계좌] 입금', a);
  // 날짜 범위 · 단위가 붙은 수 · 시각은 날짜로 남긴다
  for (const keep of ['홈페이지에 2026.12.01 - 2026.12.15 행사 안내 적어 줘', '2026-12-01~2026-12-15 휴무', '홈페이지에 2026.12.13 100명 모집 적어 줘', '2026.12.13 1500원 할인', '2026 12 13 14시'])
    assert.equal(P.maskGoal(keep), keep, keep);
  // 전화번호는 긴 숫자 덩이보다 먼저 전화번호로 가린다
  assert.equal(P.maskGoal('연락 010-1234-5678 문의'), '연락 [전화번호] 문의');
});

test('7회차 GA2 · GA3 · 카본 A2 · Q3 · Q9: 웹 주소 뒤에 붙은 경로를 지우지 않고, 뿌리 폴더 뒤 따옴표와 하위 파일 경로를 잡으며, file 주소의 드라이브 꼴을 모두 푼다', () => {
  // 웹 주소에 없는 꼴(드라이브 · 공유 · ~/ · file: · 역슬래시 이름)은 웹 주소 바로 뒤에 붙어도 경로다
  for (const g of ['https://shop.example,C:\\고객\\명단.xlsx 비교', 'https://shop.example/가격,C:/고객/견적.pdf 비교해 줘', 'https://a.com;\\\\srv\\share\\원장.xlsx',
    'https://a.com,~/문서/비밀.txt', 'https://a.com,file:///etc/passwd', 'https://a.com\\..\\Windows\\System32', '「폴더/Users」 정리해 줘', '폴더/Downloads/견적.pdf 정리', '폴더/Downloads 정리'])
    assert.equal(P.mentionsPath(g), true, g);
  // 괄호가 든 웹 주소와 괄호로 감싼 웹 주소, 빗금 병기는 경로가 아니다
  for (const g of ['https://shop.example/(ko)/상품/media/1 참고', '(https://a.com/x) 참고', 'https://a.com/~user/page', '메일/SNS/블로그 점검', '보고서/요약 정리'])
    assert.equal(P.mentionsPath(g), false, g);
  for (const [v, want] of [['file:/C:/Users/a', 'C:/Users/a'], ['file:C:/Users/a', 'C:/Users/a'], ['file://C:\\Users\\a', 'C:\\Users\\a'], ['file://localhost/C:/a', 'C:/a'],
    ['file://host/share/a', '\\\\host\\share\\a'], ['file://localhost/Users/a', '/Users/a']]) assert.equal(P.pathValueOf(v), want, v);
  // 집 폴더(~/)는 경로 값으로 돌리지 않는다(경계 가드가 ~를 집 폴더로 풀지 않는다). 글 속 경로로 막힌다
  // 집 폴더(~)로 시작하는 값도 경로로 알아본다. 실행기는 이런 경로를 받지 않는다(8회차 GA8)
  assert.equal(P.pathValueOf('~/문서'), '~/문서');
  assert.equal(P.mentionsPath('~/문서'), true);
  // 하위 파일 경로 규칙은 조각에 상한을 두어 아주 긴 글에서도 멈추지 않는다
  const t0 = Date.now();
  for (const s of ['가/'.repeat(100000), '가/a'.repeat(60000), '\\a'.repeat(60000)]) P.mentionsPath(s);
  assert.ok(Date.now() - t0 < 2000, '긴 글 경로 판정 ' + (Date.now() - t0) + 'ms');
});

test('7회차 A4 · GA9: 빠른 시작은 기능마다 맡을 부서가 하나면 그 부서, 여럿이면 고를 부서를 돌려주고 고른 부서만 쓴다', async () => {
  const depts = [{id: 'dmkt01', name: '마케팅부'}, {id: 'dplan01', name: '기획부'}, {id: 'ddev01', name: '개발부'}, {id: 'pdes01', name: '디자인부', compartment: 'personal'}];
  await assert.rejects(P.makePlan({goal: '', template: 'ch-brand-homepage', departments: depts}), err => {
    assert.equal(err.code, 'CHIEF_DEPARTMENT_CHOICE');
    assert.deepEqual(err.choices, [
      {capability: 'branding', name: '브랜딩 시안', departments: [{id: 'dmkt01', name: '마케팅부'}, {id: 'dplan01', name: '기획부'}]},
      {capability: 'homepage', name: '홈페이지 제작', departments: [{id: 'dplan01', name: '기획부'}, {id: 'ddev01', name: '개발부'}]},
    ], '다른 공간의 부서는 고를 부서에 넣지 않는다');
    return true;
  });
  const made = await P.makePlan({goal: '', template: 'ch-brand-homepage', departments: depts, pick: {branding: 'dmkt01', homepage: 'dplan01', oss: 'ddev01'}});
  assert.deepEqual(made.steps.map(s => [s.capability, s.departmentId]), [['branding', 'dmkt01'], ['homepage', 'dplan01']]);
  // 고른 부서가 그 기능을 맡을 수 없으면 그 기능만 다시 묻는다
  assert.throws(() => P.templatePick('ch-brand-homepage', {departments: depts, pick: {branding: 'ddev01', homepage: 'dplan01'}}),
    err => err.code === 'CHIEF_DEPARTMENT_CHOICE' && err.choices.map(c => c.capability).join() === 'branding');
  // 맡을 부서가 하나뿐인 기능은 묻지 않는다(1단계 빠른 시작 셋)
  for (const t of ['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief']) assert.ok(P.templatePick(t, {departments: depts}).steps.every(s => typeof s.departmentId === 'string'), t);
  // 고를 부서가 여럿이어도 금지에 걸린 부서는 빼고, 남은 부서가 하나면 그 부서다
  const fenced = depts.map(d => (d.id === 'dplan01' ? {...d, prohibitions: ['금지: branding', '금지: homepage']} : d));
  assert.deepEqual(P.templatePick('ch-brand-homepage', {departments: fenced}).steps.map(s => s.departmentId), ['dmkt01', 'ddev01']);
  // 고른 부서가 금지에 걸려 남은 부서가 하나뿐이어도 그 부서로 바꾸지 않고 다시 묻는다(8회차 GA6)
  assert.throws(() => P.templatePick('ch-brand-homepage', {departments: fenced, pick: {branding: 'dplan01', homepage: 'ddev01'}}),
    err => err.code === 'CHIEF_DEPARTMENT_CHOICE' && JSON.stringify(err.choices) === JSON.stringify([{capability: 'branding', name: '브랜딩 시안', departments: [{id: 'dmkt01', name: '마케팅부'}]}]));
  // 다시 물어 그 하나를 고르면 그 부서다
  assert.deepEqual(P.templatePick('ch-brand-homepage', {departments: fenced, pick: {branding: 'dmkt01', homepage: 'ddev01'}}).steps.map(s => s.departmentId), ['dmkt01', 'ddev01']);
  // 고른 부서가 금지에 걸리면 쓰지 않고 다시 묻는다
  assert.throws(() => P.templatePick('ch-brand-homepage', {departments: [...fenced, {id: 'ddes01', name: '디자인부'}], pick: {branding: 'dplan01', homepage: 'ddev01'}}),
    err => err.code === 'CHIEF_DEPARTMENT_CHOICE' && err.choices.map(c => c.capability).join() === 'branding');
});
