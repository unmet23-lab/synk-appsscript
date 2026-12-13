'use strict';
/* 솔리오 치프 계획기 3회차 검수(백엔드 묶음 c: 아르곤 B1~B6 · GPT GB1~GB10) 회귀 시험.
   계획기만 부른다(호스트 · 실행기 시험은 solio-chief-host.test.cjs). 임시 파일은 작업 폴더의 .tmp/scratch-* 아래에 둔다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const P = require('../src/solio-chief-planner.cjs');

const ROOT = path.join(__dirname, '..', '..');
const scratch = t => {
  const dir = path.join(ROOT, '.tmp', 'scratch-planner-' + crypto.randomUUID().slice(0, 8));
  fs.mkdirSync(dir, {recursive: true});
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
};
const caps = (g, usable) => P.ruleSteps(g, usable).map(s => s.capability + ':' + (s.action || 'snapshot'));

/* ── B1: 가장 강한 거절이 모양 오류보다 먼저 ── */
test('3회차 B1: 앞 단계의 모양 오류 · 여섯 단계 이상이 뒤 단계의 명시적 차단을 가리지 않고, 낱말 규칙으로 새지 않는다', async () => {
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
    // 계획 AI 길에서도 같은 거절이고 낱말 규칙 계획으로 바꾸지 않는다
    await assert.rejects(P.makePlan({goal: '문의 답장 보내 줘', departments: depts, plannerTurn: async () => ({steps})}), want, JSON.stringify(steps).slice(0, 120));
  }
  // 모양 오류만 있으면 예전처럼 낱말 규칙으로 회수한다
  const back = await P.makePlan({goal: '경쟁사 조사', departments: depts, plannerTurn: async () => ({steps: [bad]})});
  assert.deepEqual([back.source, back.steps.map(s => s.capability)], ['rules', ['competitors']]);
  // 빈 값 · 객체가 아닌 단계 · 이모지 인자는 강한 거절이 아니다
  assert.equal(P.strongestRejection([null, 1, 'x', {}, {capability: '😀', method: 'act', action: '😀'}], {departments: depts}).code, 'CHIEF_ACTION_NOT_ALLOWED');
  assert.equal(P.strongestRejection([], {departments: depts}), null);
});

/* ── B2: 경로 추출 구멍 ── */
test('3회차 B2: 따옴표 안의 다른 경로 · file 주소의 % 글자 · 공백 든 링크 이름도 경계 가드 후보로 넘긴다', t => {
  const forbidden = 'C:/Users/q1212/AppData/Roaming/Solio/userData/SolioChief/m-other/company/runs/r1.json';
  for (const q of ['"', '`', "'"]) {
    const got = P.absolutePathsIn(`${q}C:/AllowedWork/a.txt 참고 후 ${forbidden} 읽기${q}`);
    assert.ok(got.includes(forbidden), q + ': ' + JSON.stringify(got));
  }
  assert.ok(P.absolutePathsIn('“/srv/ok/a.txt 와 /etc/shadow”').includes('/etc/shadow'));
  // 단일 경로 따옴표는 예전처럼 하나다
  assert.deepEqual(P.absolutePathsIn('이 파일 "C:\\Users\\alice\\My Project (1)\\a.txt" 봐 줘'), ['C:\\Users\\alice\\My Project (1)\\a.txt']);
  // file 주소는 글자 풀기를 먼저 한다
  for (const [u, want] of [['file:///C%3A/AllowedWork/evil-link', 'C:/AllowedWork/evil-link'], ['file:///C:%2FAllowedWork%2Fevil-link', 'C:/AllowedWork/evil-link'],
    ['file:///c%3a%5CWork%5Cx', 'c:\\Work\\x'], ['file:///C:/a%20b.txt', 'C:/a b.txt'], ['file:///C:/%E2%9C%93/%ED%95%9C.txt', 'C:/✓/한.txt']]) {
    assert.ok(P.absolutePathsIn(' ' + u + ' 봐 줘').includes(want), u + ' → ' + JSON.stringify(P.absolutePathsIn(' ' + u)));
    assert.ok(P.absolutePathsIn(`"${u}"`).includes(want), '따옴표 ' + u);
  }
  assert.doesNotThrow(() => P.absolutePathsIn('file:///C:/%E0%A4%A 깨진 글자'));
  // 따옴표 없는 공백 든 링크 · 폴더: 실제로 있는 이름이면 후보로 넘긴다
  const dir = scratch(t);
  const link = path.join(dir, 'origin link');
  fs.symlinkSync(path.join(dir), link);
  fs.mkdirSync(path.join(dir, 'ssh key dir'));
  for (const [text, want] of [[link + ' 확인해 줘', link], [link + '를 정리해 줘', link], [`"${link} 참고"`, link], [path.join(dir, 'ssh key dir') + ' 안 파일', path.join(dir, 'ssh key dir')]]) {
    assert.ok(P.absolutePathsIn(' ' + text).includes(want), text.replace(dir, 'D') + ' → ' + JSON.stringify(P.absolutePathsIn(' ' + text)).replaceAll(dir, 'D'));
  }
  // 없는 이름은 잇지 않는다(「폴더 확인해」가 조상 폴더로 풀려 정상 목표를 막지 않게)
  assert.deepEqual(P.absolutePathsIn(' ' + dir + ' 확인해 줘'), [dir]);
  assert.deepEqual(P.absolutePathsIn(' ' + path.join(dir, 'nothing here') + ' 봐'), [path.join(dir, 'nothing')]);
});

/* ── B3: 낱말 사이 빗금 ── */
test('3회차 B3: 「메일/SNS」 「1분기/2분기」 「/about」 같은 낱말 빗금은 경로가 아니고, 루트 경로는 그대로 찾는다', () => {
  for (const g of ['메일/SNS 문의 답장 확인해 줘', '1분기/2분기 경쟁사 조사해 줘', '온라인/B2B 시장 수요 조사', 'A안/B안 브랜딩 시안 확인', '홈페이지 /about, /pricing 문구 다듬어 줘',
    '메일/SNS/블로그 문의', '한글/😀 섞인 말', '가/나/다', '매출/비용 정리', '/', ' / ', '']) assert.deepEqual(P.absolutePathsIn(' ' + g), [], g);
  for (const [g, want] of [['폴더/etc/hosts를 봐', ['/etc/hosts']], ['폴더/etc 봐', ['/etc']], [' /srv 봐', ['/srv']], [' /about/team 문구', ['/about/team']], [' /var/log에서', ['/var/log']],
    ['설정/Users/a/.ssh 봐', ['/Users/a/.ssh']], [' /home', ['/home']], [' /custom', ['/custom']], ['경로=/opt/x', ['/opt/x']]]) assert.deepEqual(P.absolutePathsIn(' ' + g), want, g);
  // 글 전체가 경로 하나면(실행 인자 값) 최상위 이름이 낯설어도 경로다
  assert.deepEqual(P.absolutePathsIn(' /anything'), ['/anything']);
  const t0 = Date.now();
  P.absolutePathsIn('가/나 '.repeat(20000));
  assert.ok(Date.now() - t0 < 2000);
});

/* ── B4 · GB6 · GB7 · GB8: 결제 · 게시 판정 ── */
test('3회차 B4 · GB6 · GB7 · GB8: 결제 · 게시 지시는 꾸밈 · 부정 · 게시 대상 명사에 흔들리지 않는다', () => {
  for (const g of ['사업계획서 요약해서 블로그에 포스팅해 줘', '행사 일정 인스타에 올려 줘', '구독 내역 확인해서 크레딧 충전해 줘', '인스타에 브랜드 로고 올려줘', '유튜브에 광고 올려 줘',
    '홈페이지 이용료 결제를 진행해 줘', '인스타에 공모전 일정을 올려줘', '인스타에 사업 계획 올려 줘', '판매 기록 블로그에 올려 줘', '결제를 해 줘', '쿠폰을 구매해 줘', '😀 인스타에 로고 올려줘 😀',
    '결제하지 말고 경쟁사만 확인하고, 카드로 결제해 줘']) assert.equal(P.outOfScopeGoal(g), true, g);
  for (const g of ['홈페이지에 구매하기 버튼 문구 다듬어 줘', '온라인 결제하는 고객 시장 수요 조사해 줘', '결제하지 말고 사업계획서 확인해 줘', '결제하지 말고 경쟁사만 확인해 줘', '결제는 하지 말고 경쟁사 조사',
    '충전 금지, 공모전만 찾아 줘', '결제 해지 문의에 답장 초안 써 줘', '크레딧 충전 오류 문의에 답장 초안 써 줘', '결제해 주신 고객 문의에 답장 초안 써 줘', '참고 자료 확인하고 브랜딩 시안 보여 줘',
    '광고 경쟁사 조사', '로고 시안 확인', '결제를 진행하지 말고 경쟁사 확인해 줘', '충전 처리하지 마. 공모전 찾아 줘', '결제해 주지 마 경쟁사 조사', '결제 진행하면 안 돼 경쟁사 확인']) assert.equal(P.outOfScopeGoal(g), false, g);
  assert.throws(() => P.ruleSteps('인스타에 브랜드 로고 올려줘'), {code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1'});
  assert.deepEqual(caps('결제하지 말고 경쟁사만 확인해 줘'), ['competitors:snapshot']);
});

/* ── B5: 부서 이름 경계 ── */
test('3회차 B5: 「운영부담」 「개발부족」 「영업부진」 「해외영업부」는 부서 이름으로 읽지 않는다', async () => {
  const depts = [{id: 'dops01', name: '운영부'}, {id: 'ddev01', name: '개발부'}, {id: 'dsal01', name: '영업부'}, {id: 'dpl01', name: '기획부'}];
  for (const g of ['운영부담 줄일 지원사업 공모전 찾아줘', '개발부족 해결할 공모전 조사해 줘', '영업부진 원인 시장 수요 조사해 줘', '해외영업부 문의 확인', '기획부분 확인', '영업부터 챙기게'])
    assert.deepEqual(P.namedDepartments(g, depts).map(d => d.id), [], g);
  for (const [g, want] of [['영업부 문의 확인', ['dsal01']], ['영업부의 문의', ['dsal01']], ['영업부에서 문의', ['dsal01']], ['(영업부) 문의', ['dsal01']], ['영업부, 운영부 문의', ['dops01', 'dsal01']],
    ['영업부랑 문의', ['dsal01']], ['문의는 영업부', ['dsal01']]]) assert.deepEqual(P.namedDepartments(g, depts).map(d => d.id).sort(), want, g);
  // 계획까지: 기획부에 붙은 공모전 · 시장 수요가 거절되지 않는다
  for (const g of ['운영부담 줄일 지원사업 공모전 찾아줘', '영업부진 원인 시장 수요 조사해 줘']) {
    const r = await P.makePlan({goal: g, departments: depts});
    assert.ok(r.steps.every(s => s.departmentId === 'dpl01'), g);
  }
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
test('3회차 GB1: 숫자 사이에 공백 · 하이픈이 섞인 전화번호 · 계좌도 계획 AI에 넘기기 전에 가린다', async () => {
  for (const p of ['010 - 1234 - 5678', '010 -1234- 5678', '010  1234  5678', '02 - 123 - 4567', '+82 - 10 - 1234 - 5678', '(02) - 1234 - 5678', '010 . 1234 . 5678'])
    assert.equal(P.maskGoal('연락 ' + p + ' 문의'), '연락 [전화번호] 문의', p);
  for (const a of ['110 - 123 - 456789', '110 -123- 456789']) assert.equal(P.maskGoal('계좌 ' + a), '계좌 [계좌]', a);
  for (const keep of ['2026 12 13 회의', '1분기 2분기 30 40', '3 - 4 - 5']) assert.equal(P.maskGoal(keep), keep, keep);
  const seen = [];
  await P.makePlan({goal: '고객 연락처 010 - 1234 - 5678 문의 답장 초안', departments: [{id: 'dops01', name: '운영부'}],
    plannerTurn: async x => { seen.push(x.taskSummary); return {steps: [{stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null}]}; }});
  assert.doesNotMatch(seen[0], /1234|5678/);
});

/* ── GB2 · GB3 · GB4 · GB5: 낱말 규칙의 실행 지시 ── */
test('3회차 GB2 · GB3 · GB4 · GB5: 인용한 손님 말 · SNS 문의 · 초안 금지 · 패치 조회는 발송 · 초안 · 정리 단계를 만들지 않는다', () => {
  for (const g of ['고객 문의 “견적서 보내주세요”에 답장 초안만 작성해 줘', '고객 문의 "견적서 보내 주세요"에 답장 초안 써 줘', "문의 '보내 줘'에 답장 초안", '문의 「메일 보내세요」 답장 초안', '문의 『보내 줘』 답장'])
    assert.ok(!caps(g).includes('auto-reply:draft-send'), g);
  assert.ok(caps('문의 "견적서" 확인하고 답장 보내 줘').includes('auto-reply:draft-send'), '인용 밖의 직접 지시는 그대로');
  // GB3: SNS 문의 답장은 메일 발송으로 바꾸지 않는다
  for (const g of ['인스타 문의에 답장 보내줘', '유튜브 댓글 문의 답장 보내 줘', '카카오톡 문의 답장 보내 줘']) {
    const steps = P.ruleSteps(g);
    assert.ok(!steps.some(s => s.action === 'draft-send'), g);
    assert.equal(steps.find(s => s.action === 'check-now')?.args.channel, 'sns', g);
  }
  assert.ok(caps('인스타 문의는 메일로 답장 보내 줘').includes('auto-reply:draft-send'), '메일을 적으면 메일 발송');
  // GB4: 초안 금지 · 메일만 확인은 읽기만
  for (const g of ['초안은 만들지 말고 받은 메일만 확인해 줘', '답장 초안 쓰지 말고 문의만 보여 줘', '초안 없이 메일 확인', '답장은 작성하지 마 메일 확인해', '메일만 확인'])
    assert.deepEqual(caps(g), ['auto-reply:snapshot'], g);
  assert.deepEqual(caps('문의 답장 초안 써 줘'), ['auto-reply:check-now', 'auto-reply:snapshot']);
  // GB5: 패치 조회는 정리 실행이 아니다
  for (const g of ['파일 정리 패치 목록만 보여줘', '코드 정리 패치 보여 줘', '파일 정리 패치 리스트', '안 쓰는 코드 정리 후보 보여 줘', '파일 정리 패치'])
    assert.deepEqual(caps(g), ['harness-clean:snapshot'], g);
  for (const g of ['안 쓰는 코드 정리해 줘', '파일 정리해 줘', '코드 정리 패치 만들어 줘', '파일 정리 패치를 저장해 줘']) assert.ok(caps(g).includes('harness-clean:save-patch'), g);
});

/* ── GB9: 여러 부서 ── */
test('3회차 GB9: 여러 부서를 적으면 업무 낱말에 붙은 부서가 맡고, 가릴 수 없으면 임의로 고르지 않는다', async () => {
  const depts = [{id: 'dsal01', name: '영업부'}, {id: 'dmkt01', name: '마케팅부'}];
  const r = await P.makePlan({goal: '영업부 메일 확인하고 마케팅부 경쟁사 조사해 줘', departments: depts});
  assert.deepEqual(r.steps.map(s => [s.capability, s.departmentId]), [['auto-reply', 'dsal01'], ['auto-reply', 'dsal01'], ['competitors', 'dmkt01']]);
  const r2 = await P.makePlan({goal: '마케팅부 경쟁사 조사하고 영업부 메일 확인해 줘', departments: depts});
  assert.ok(r2.steps.filter(s => s.capability === 'auto-reply').every(s => s.departmentId === 'dsal01'));
  // AI가 부서를 비운 단계도 같다
  const ai = await P.makePlan({goal: '영업부 메일 확인하고 마케팅부 경쟁사 조사해 줘', departments: depts,
    plannerTurn: async () => ({steps: [{stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null}, {stepId: 's2', capability: 'competitors', method: 'snapshot', action: null}]})});
  assert.deepEqual(ai.steps.map(s => s.departmentId), ['dsal01', 'dmkt01']);
  // 기능 낱말이 목표에 없으면(AI가 다른 기능을 세움) 여러 부서 가운데 고르지 않는다
  await assert.rejects(P.makePlan({goal: '영업부와 마케팅부 일 좀 봐 줘', departments: depts,
    plannerTurn: async () => ({steps: [{stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null}]})}), {code: 'CHIEF_PLAN_INVALID', reason: 'DEPARTMENT_AMBIGUOUS'});
  // 하나만 붙었으면 그대로 그 부서
  assert.deepEqual((await P.makePlan({goal: '영업부와 마케팅부 경쟁사 조사', departments: depts})).steps.map(s => s.departmentId), ['dmkt01']);
});

/* ── GB10: 다섯 단계 제한은 쓸 수 있는 후보에 ── */
test('3회차 GB10: 붙은 부서가 없는 기능이 다섯 자리를 먼저 차지해 실행 가능한 요청을 NO_STEPS로 끝내지 않는다', async () => {
  const depts = [{id: 'ddev01', name: '개발부'}];
  const r = await P.makePlan({goal: '메일 답장 초안을 만들고 경쟁사, 공모전, 브랜딩, 홈페이지를 확인해 줘', departments: depts});
  assert.deepEqual(r.steps.map(s => s.capability), ['homepage']);
  // 여섯 개 넘게 쓸 수 있어도 다섯 단계까지
  const all = [{id: 'dmkt01', name: '마케팅부'}, {id: 'dpl01', name: '기획부'}, {id: 'ddev01', name: '개발부'}];
  const many = await P.makePlan({goal: '메일 답장 초안, 경쟁사, 공모전, 브랜딩, 홈페이지, 오픈소스, 시장 수요 확인', departments: all});
  assert.equal(many.steps.length, 5);
  assert.ok(many.steps.every(s => s.dependsOn.every(d => many.steps.some(x => x.stepId === d))));
  // 아무 기능도 붙지 않았으면 예전처럼 NO_STEPS
  await assert.rejects(P.makePlan({goal: '경쟁사 확인', departments: [{id: 'dx', name: '총무부'}]}), {code: 'CHIEF_PLAN_INVALID', reason: 'NO_STEPS'});
  assert.equal(P.ruleSteps('경쟁사 공모전 브랜딩 홈페이지 오픈소스 시장 수요 사업계획서').length, 5);
});
