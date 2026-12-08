'use strict';
// 사업계획서 정본(SolioCanon, 설계 2.1): 저장 · 버전 충돌 · 완성도 · 비밀값 차단 · 계획서 가져오기 · AI 제안 숫자 가드 · 되돌리기 · 소비자 계약 호환.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const Canon = require('../src/solio-canon.cjs');
const {memberSubjectHash, loginOf, sessionStampOf} = require('../src/solio-design-common.cjs');
const {createFeatureStore} = require('../src/office-features.cjs');
const marketHost = require('../src/office-feature-market-demand-host.cjs');

const A = {synk_user_id: 'member-aaaaaaaa'};
const B = {synk_user_id: 'member-bbbbbbbb'};
const PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '경쟁사: 배움상점 https://rival.example.com/shop'];

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-canon-'));
  t.after(() => fsp.rm(dir, {recursive: true, force: true, maxRetries: 3, retryDelay: 50}));
  return dir;
}
function login(account = A, generation = 1) {
  const state = {value: {signedIn: true, sessionGeneration: generation, account}};
  return {get: () => state.value, as(a, g = 1) { state.value = a ? {signedIn: true, sessionGeneration: g, account: a} : {signedIn: false, sessionGeneration: 0, account: null}; }};
}
/* 사업계획서 기능이 남기는 꼴: 고른 계획서(list.json)와 읽은 기록(reads/) */
function seedPlan(root, member, deptId, {lines = PLAN, at = 1} = {}) {
  const store = createFeatureStore(root);
  const dir = store.dir(member, 'bizplan', deptId);
  const reads = path.join(dir, 'reads');
  fs.mkdirSync(reads, {recursive: true});
  const planFile = path.join(root, 'plan-' + deptId + '.md');
  fs.writeFileSync(planFile, lines.join('\n'));
  const stat = fs.statSync(planFile);
  fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({plan: {path: planFile, outline: []}, data: [], criteria: {mode: 'default', text: ''}}));
  const id = '20261203T000000Z-00000000-0000-4000-8000-00000000000' + (at % 10);
  fs.writeFileSync(path.join(reads, id + '.json'), JSON.stringify({id, at, status: 'ok', provider: 'claude',
    plan: {name: 'plan.md', kind: 'md', path: planFile, stat: {size: stat.size, mtimeMs: Math.round(stat.mtimeMs)}}, data: [],
    paragraphs: lines.map(text => ({text, level: null, toc: false, inTable: false})), sections: [], items: [], notes: []}));
}
function make(t, opts = {}) {
  const userData = opts.userData || temp(t);
  const auth = opts.auth || login();
  let clock = Date.parse('2026-12-08T01:00:00Z');
  const rawCanon = Canon.createSolioCanon({userData, getAuthState: auth.get, now: () => (clock += 1000), ...opts});
  const stamp = () => { const who = loginOf(auth.get); return who ? sessionStampOf(who) : undefined; };
  const withStamp = fn => (args = {}) => fn(args && Object.hasOwn(args, 'sessionStamp') ? args : {...args, sessionStamp: stamp()});
  const canon = {...rawCanon, save: withStamp(rawCanon.save), importBizplan: withStamp(rawCanon.importBizplan),
    guideDraft: withStamp(rawCanon.guideDraft), strengthen: withStamp(rawCanon.strengthen),
    revert: withStamp(rawCanon.revert), sendToBizplan: withStamp(rawCanon.sendToBizplan)};
  return {userData, auth, canon, rawCanon};
}

test('저장 · 버전 충돌 · 이력 · 되돌리기, 회원마다 따로 둔다', async t => {
  const {userData, auth, canon} = make(t);
  const empty = await canon.snapshot();
  assert.equal(empty.ok, true);
  assert.equal(empty.expectedVersion, 0);
  assert.equal(empty.readiness.percent, 0);

  const one = await canon.save({canon: {identity: {brandName: '달빛', stage: 'idea'}}, expectedVersion: 0});
  assert.equal(one.ok, true);
  assert.equal(one.canon.version, 1);
  assert.equal(one.readiness.percent, 11, '브랜드 이름 7 + 단계 4');
  const stale = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 0});
  assert.equal(stale.code, 'VERSION_CONFLICT');
  assert.equal(stale.canon.identity.brandName, '달빛', '충돌 때 지금 정본을 돌려준다');

  const two = await canon.save({canon: {essence: {problem: '동네에 천연 발효빵이 없다'}}, expectedVersion: 1});
  assert.equal(two.canon.version, 2);
  assert.equal(two.canon.identity.brandName, '달빛', '보내지 않은 칸은 그대로');
  const snap = await canon.snapshot();
  assert.equal(snap.history.length, 1);
  assert.equal(snap.history[0].version, 1);
  const back = await canon.revert({historyId: snap.history[0].id, expectedVersion: 2});
  assert.equal(back.ok, true);
  assert.equal(back.canon.version, 3);
  assert.equal(back.canon.essence.problem, '');
  assert.equal((await canon.revert({historyId: '../../x', expectedVersion: 3})).code, 'VALUE');

  // 파일은 회원 해시 칸 아래 0o600
  const file = path.join(userData, 'SolioCanon', memberSubjectHash(A.synk_user_id), 'canon.json');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  // 다른 회원은 보지 못한다
  auth.as(B);
  assert.equal((await canon.snapshot()).canon.identity.brandName, '');
  auth.as(null);
  assert.equal((await canon.snapshot()).code, 'SIGN_IN_REQUIRED');
});

test('비밀값은 막고 개인 식별자는 가리며, 칸 꼴이 틀리면 거절한다', async t => {
  const {canon} = make(t);
  assert.equal((await canon.save({canon: {essence: {proof: '키는 sk-ant-api03-' + 'a'.repeat(40)}}, expectedVersion: 0})).code, 'SECRET_DETECTED');
  assert.equal((await canon.save({canon: {identity: {stage: 'unicorn'}}, expectedVersion: 0})).code, 'VALUE');
  assert.equal((await canon.save({canon: {competitors: [{name: 'x', url: 'http://plain.example'}]}, expectedVersion: 0})).code, 'URL');
  assert.equal((await canon.save({canon: 'text', expectedVersion: 0})).code, 'VALUE');
  const ok = await canon.save({canon: {audience: {channels: '문의 010-1234-5678 로 연락'}, taste: {visualKeywords: ['따뜻함', '따뜻함', '나무']}}, expectedVersion: 0});
  assert.equal(ok.ok, true);
  assert.doesNotMatch(ok.canon.audience.channels, /1234-5678/);
  assert.deepEqual(ok.canon.taste.visualKeywords, ['따뜻함', '나무']);
});

test('완성도: 가중치, 4자 기준, [확인 필요] 무시', () => {
  const c = Canon.emptyCanon();
  c.identity.brandName = 'A';
  c.identity.oneLiner = '세글자';
  c.essence.problem = Canon.CHECK + ' 확인';
  c.audience.targetCustomers = '동네 직장인';
  c.taste.visualKeywords = ['나무'];
  const r = Canon.computeCanonReadiness(c);
  assert.equal(r.axes.identity.score, 7, '브랜드 이름은 한 글자도 채운 것, 한 줄 소개는 4자 미만');
  assert.equal(r.axes.essence.score, 0, '[확인 필요]를 빼면 4자 미만');
  assert.equal(r.axes.audience.score, 8);
  assert.ok(r.axes.taste.score > 0);
  assert.equal(r.percent, 7 + 8 + r.axes.taste.score);
  assert.equal(Object.values(r.axes).reduce((n, a) => n + a.max, 0), 100);
  assert.ok(r.missingFields.some(m => m.field === 'oneLiner'));
});

test('사업계획서 가져오기: 빈 칸만 채우기와 덮어쓰기', async t => {
  const {userData, canon} = make(t);
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick');
  assert.equal((await canon.importBizplan({mode: 'merge', expectedVersion: 0})).code, 'VALUE');
  await canon.save({canon: {identity: {industry: '제과 제빵업'}}, expectedVersion: 0});
  const fill = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 1});
  assert.equal(fill.ok, true, JSON.stringify(fill));
  assert.equal(fill.canon.identity.industry, '제과 제빵업', '채운 칸은 그대로');
  assert.equal(fill.canon.audience.targetCustomers, '직장인');
  assert.equal(fill.imported.source, 'oneclick');
  assert.equal(fill.canon.source.kind, 'imported');
  assert.ok(Array.isArray(fill.weakCriteria));
  const over = await canon.importBizplan({mode: 'overwrite', expectedVersion: 2});
  assert.equal(over.canon.identity.industry, '교육 서비스');
  assert.equal(over.canon.competitors[0].url, 'https://rival.example.com/shop');
  const {canon: noPlan} = make(t);
  assert.equal((await noPlan.importBizplan({expectedVersion: 0})).code, 'NO_PLAN');
});

test('AI 초안 · 보강: 원문에 없는 숫자는 [확인 필요], 채운 칸은 초안에서 뺀다, 로그인이 바뀌면 멈춘다', async t => {
  const prompts = [];
  let flip = null;
  const llm = {
    describe: () => ({mode: 'cli'}),
    async runJson({prompt, schema, isCurrent}) {
      prompts.push({prompt, schema});
      if (flip) flip();
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: true, provider: 'claude', mode: 'cli', value: {fields: {'identity.brandName': '다른 이름', 'essence.proof': '누적 고객 3200명, 재구매율 70%', 'essence.problem': '새벽 빵을 살 곳이 없다',
        'taste.visualKeywords': ['따뜻함']}, questions: ['가장 많이 팔리는 빵은 무엇인가요?']}};
    },
  };
  const {canon, auth} = make(t, {llm});
  await canon.save({canon: {identity: {brandName: '달빛'}, essence: {pricing: '식빵 5000원'}}, expectedVersion: 0});
  const draft = await canon.guideDraft({expectedVersion: 1});
  assert.equal(draft.ok, true);
  assert.equal(draft.proposal.identity, undefined, '채운 브랜드 이름은 제안하지 않는다');
  assert.equal(draft.proposal.essence.proof, '누적 고객 [확인 필요] 재구매율 [확인 필요]'.replace(' 재', ', 재'));
  assert.equal(draft.proposal.essence.problem, '새벽 빵을 살 곳이 없다');
  assert.ok(draft.questions.length >= 2 && draft.questions.length <= 3);
  assert.match(prompts[0].prompt, /지어내지 않습니다/);
  assert.ok(Object.keys(prompts[0].schema.properties.fields.properties).includes('essence.problem'));
  assert.equal(Canon.guardNumbers('식빵 5000원, 매출 3억', '식빵 5000원'), '식빵 5000원, 매출 [확인 필요]');

  const strong = await canon.strengthen({section: 'essence', expectedVersion: 1});
  assert.equal(strong.ok, true);
  assert.deepEqual(Object.keys(strong.proposal), ['essence']);
  assert.equal((await canon.strengthen({section: 'essence', expectedVersion: 0})).code, 'VERSION_CONFLICT');
  assert.equal((await canon.strengthen({section: 'money', expectedVersion: 1})).code, 'VALUE');
  // AI가 돌아오는 사이 계정이 바뀌면 결과를 버린다
  flip = () => auth.as(B);
  assert.equal((await canon.guideDraft({expectedVersion: 1})).code, 'AUTH_CHANGED');
  const {canon: noAi} = make(t);
  assert.equal((await noAi.guideDraft({expectedVersion: 0})).code, 'NO_AI');
});

test('마크다운 내보내기는 저장 창으로만, 사업계획서 보내기는 정본 칸의 임시 파일을 넘기고 경로를 돌려주지 않는다', async t => {
  const dir = temp(t);
  const target = path.join(dir, 'out.md');
  const placed = [];
  const {canon, userData} = make(t, {saveFile: async ({defaultName, filters}) => { assert.match(defaultName, /달빛_정본\.md$/); assert.deepEqual(filters[0].extensions, ['md']); return target; },
    bizplanPlace: async (account, paths) => { placed.push({account, paths}); return {ok: true, path: paths[0], code: null, extra: 'x'}; }});
  assert.equal((await canon.sendToBizplan()).code, 'EMPTY');
  await canon.save({canon: {identity: {brandName: '달빛', oneLiner: '새벽에 구운 천연 발효빵'}}, expectedVersion: 0});
  const saved = await canon.exportMarkdown();
  assert.deepEqual(saved, {ok: true, fileName: 'out.md'});
  const md = fs.readFileSync(target, 'utf8');
  assert.match(md, /^# 달빛\n\n새벽에 구운 천연 발효빵/);
  assert.match(md, /\[확인 필요\]/);
  const sent = await canon.sendToBizplan();
  assert.deepEqual(sent, {ok: true, code: null});
  assert.equal(placed[0].account.synk_user_id, A.synk_user_id);
  assert.ok(placed[0].paths[0].startsWith(path.join(userData, 'SolioCanon')));
  assert.ok(placed[0].paths[0].endsWith('.md'));
});

test('소비자 계약: 정본이 없으면 부서 결과 그대로, 있으면 칸 단위 보충에 꼴은 같다', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  seedPlan(userData, member, 'plan01');
  const store = createFeatureStore(userData);
  const ctx = {store, member, io: fs.promises, dept: {id: 'plan01', name: '기획부'}, departments: async () => [{id: 'plan01', name: '기획부'}]};
  const before = await marketHost.latestPlanSnapshot(ctx);
  assert.deepEqual(Object.keys(before).sort(), ['at', 'departmentId', 'profile', 'snap']);
  assert.equal(before.departmentId, 'plan01');
  const industryOf = s => s.profile.fields.industry.filter(f => f.status === 'known').map(f => f.value);
  assert.deepEqual(industryOf(before), ['교육 서비스']);

  const {canon} = make(t, {userData});
  await canon.save({canon: {identity: {industry: '성인 교육, 온라인 강의'}, essence: {products: '주말 실무 과정'}}, expectedVersion: 0});
  const after = await marketHost.latestPlanSnapshot(ctx);
  assert.deepEqual(Object.keys(after).sort(), ['at', 'departmentId', 'profile', 'snap']);
  assert.equal(after.profile.version, 1);
  assert.deepEqual(industryOf(after), ['성인 교육', '온라인 강의'], '정본 칸이 우선');
  assert.deepEqual(after.profile.fields.targetCustomers.filter(f => f.status === 'known').map(f => f.value), ['직장인'], '정본에 없는 칸은 부서 계획서로 보충');
  assert.equal(after.departmentId, 'plan01');
  assert.ok(after.snap?.read, '출처 대조용 snap은 실제로 읽은 계획서의 것');

  const brief = await Canon.canonicalDesignBrief({userData, member});
  assert.deepEqual(brief.industry, ['성인 교육', '온라인 강의']);
  assert.deepEqual(brief.targetCustomers, ['직장인']);
  assert.equal(brief.canonReady, true);
  assert.deepEqual(brief.sources, {canon: true, oneclick: false, department: true});
  for (const k of ['title', 'industry', 'targetCustomers', 'differentiators', 'products', 'brandMood', 'avoidColors', 'competitors']) assert.ok(k in brief, k);
});

test('canonFieldList: 나누기 · 제어 글자 · 비밀값 · 중복 · 6개 상한', () => {
  assert.deepEqual(Canon.canonFieldList('가, 나;다\n가\n라,마,바,사,아'), ['가', '나', '다', '라', '마', '바']);
  assert.deepEqual(Canon.canonFieldList(['a\u0007b', 'ghp_' + 'x'.repeat(36), Canon.CHECK]), ['a b']);
});

// ───────────── R2 검수 지적 회귀 시험(GB1~GB11, GB21, GC1~GC4, GC20, GE5~GE10, GE13) ─────────────

const Brand = require('../src/solio-design-brand.cjs');
const BrandOffice = require('../src/office-feature-branding.cjs');
const Refs = require('../src/solio-design-refs.cjs');
const DC = require('../src/solio-design-common.cjs');

const FULL_PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '가격: 월 3만원 구독', '말투: 다정한 존댓말', '사업 개요: 퇴근 뒤 한 시간 코칭', '경쟁사: 배움상점 https://rival.example.com/shop'];
const canonFile = (userData, member = A.synk_user_id) => path.join(userData, 'SolioCanon', memberSubjectHash(member), 'canon.json');
function proposalLlm(fields, prompts = []) {
  return {describe: () => ({mode: 'cli'}), async runJson({prompt, isCurrent}) {
    prompts.push(prompt);
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    return {ok: true, provider: 'claude', value: {fields, questions: ['하나는?', '둘은?']}};
  }};
}

test('GB1: brief는 세션 확인 함수를 받고, 세션이 바뀌면 자료 없음이 아니라 AUTH_CHANGED로 멈춘다', async t => {
  const {canon} = make(t);
  const ok = await canon.brief({isCurrent: () => true});
  assert.equal(ok.canonReady, false, '자료가 없으면 빈 브리프(오류 아님)');
  await assert.rejects(canon.brief({isCurrent: () => false}), {code: 'AUTH_CHANGED'});
  let n = 0;
  await assert.rejects(canon.brief({isCurrent: () => ++n < 3}), {code: 'AUTH_CHANGED'}, '도중에 바뀌어도 멈춘다');
  const userData = temp(t);
  await assert.rejects(Canon.resolveMergedPlan({userData, member: A.synk_user_id, current: () => false}), {code: 'AUTH_CHANGED'});
  assert.equal(await Canon.resolveMergedPlan({userData, member: A.synk_user_id, current: () => true}), null, '자료 없음은 null');
});

test('GB2: 망가진 canon.json은 CORRUPT로 멈추고 저장 · 가져오기 · 되돌리기가 덮어쓰지 않는다', async t => {
  const {userData, canon} = make(t);
  await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  const hist = (await canon.snapshot()).history[0].id;
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick');
  const file = canonFile(userData);
  fs.writeFileSync(file, '{"v": 1, "version": "망가짐"');
  const broken = fs.readFileSync(file, 'utf8');
  assert.equal((await canon.snapshot()).code, 'CORRUPT');
  assert.equal((await canon.save({canon: {identity: {brandName: '새 이름'}}, expectedVersion: 0})).code, 'CORRUPT');
  assert.equal((await canon.importBizplan({mode: 'overwrite', expectedVersion: 0})).code, 'CORRUPT');
  assert.equal((await canon.revert({historyId: hist, expectedVersion: 0})).code, 'CORRUPT');
  assert.equal(fs.readFileSync(file, 'utf8'), broken, '기존 파일을 그대로 둔다');
  fs.writeFileSync(file, JSON.stringify({v: 2, version: 3}));
  assert.equal((await canon.save({canon: {}, expectedVersion: 0})).code, 'CORRUPT', '판 검증 실패도 CORRUPT');
  fs.rmSync(file);
  assert.equal((await canon.snapshot()).expectedVersion, 0, 'ENOENT일 때만 버전 0');
});

test('GB3: 빈 칸 채우기와 초안은 실제 공란만 보고, 저장 안 한 draft를 메모리에서만 반영한다', async t => {
  const prompts = [];
  const llm = proposalLlm({'essence.pricing': '월 9만원', 'identity.oneLiner': '다른 소개', 'essence.problem': '퇴근 뒤 배울 곳이 없다'}, prompts);
  const {userData, canon} = make(t, {llm});
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick', {lines: FULL_PLAN});
  await canon.save({canon: {identity: {industry: '교육'}, essence: {pricing: '무료'}}, expectedVersion: 0});
  const fill = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 1});
  assert.equal(fill.ok, true, JSON.stringify(fill));
  assert.equal(fill.canon.identity.industry, '교육', '두 글자도 회원 값');
  assert.equal(fill.canon.essence.pricing, '무료', '짧은 값을 덮지 않는다');
  assert.equal(fill.canon.audience.targetCustomers, '직장인');
  const before = fs.readFileSync(canonFile(userData), 'utf8');
  const draft = await canon.guideDraft({expectedVersion: 2, draft: {identity: {oneLiner: '퇴근 뒤 한 시간 코칭 교실'}}});
  assert.equal(draft.ok, true, JSON.stringify(draft));
  assert.equal(draft.proposal.essence?.pricing, undefined, '무료를 교체 제안하지 않는다');
  assert.equal(draft.proposal.identity?.oneLiner, undefined, '방금 쓴 한 줄 소개도 채운 칸');
  assert.equal(draft.proposal.essence.problem, '퇴근 뒤 배울 곳이 없다');
  assert.match(prompts.at(-1), /퇴근 뒤 한 시간 코칭 교실/, '미저장 입력이 지시문에 들어간다');
  assert.equal(fs.readFileSync(canonFile(userData), 'utf8'), before, 'canon.json은 쓰지 않는다');
  assert.equal((await canon.guideDraft({expectedVersion: 2, draft: 'x'})).code, 'VALUE');
  // 4자 기준은 완성도에만 쓴다
  assert.equal(Canon.hasAnyValue('무료'), true);
  assert.equal(Canon.hasAnyValue('  '), false);
  assert.equal(Canon.hasAnyValue([]), false);
});

test('GB4 · GB7 · GB8: 정본은 칸 단위로 우선, 보충한 칸은 원래 근거를 지키고, snap은 채택한 출처의 것', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  seedPlan(userData, member, 'plan01', {lines: ['업종: 제조업', '가격: 월 1만원'], at: 1});
  seedPlan(path.join(userData, 'Solio'), member, 'oneclick', {lines: FULL_PLAN, at: 5});
  const {canon} = make(t, {userData});
  await canon.save({canon: {identity: {industry: '교육'}}, expectedVersion: 0});
  const merged = await Canon.resolveMergedPlan({userData, member});
  assert.equal(merged.sources.canon, true, '완성도 0%라도 쓴 칸이 있으면 정본');
  assert.deepEqual(merged.fields.industry, ['교육']);
  const target = merged.profile.fields.targetCustomers[0];
  assert.equal(target.value, '직장인');
  assert.equal(target.sourceSnippet, '대상 고객: 직장인', '원래 근거 문장을 그대로');
  assert.equal(merged.profile.fields.industry[0].sourceSnippet, '교육', '정본 칸만 새 사실');
  assert.equal(merged.departmentId, 'oneclick', '더 최신이고 채택된 원클릭');
  assert.equal(merged.snap.read.paragraphs[0].text, FULL_PLAN[0], 'snap도 같은 출처');
});

test('GB5: 바뀐 칸이 없는 가져오기는 판 · 출처 · 이력을 건드리지 않는다', async t => {
  const {userData, canon} = make(t);
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick');
  const first = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 0});
  assert.equal(first.ok, true);
  const before = fs.readFileSync(canonFile(userData), 'utf8');
  const histBefore = (await canon.snapshot()).history.length;
  const again = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 1});
  assert.equal(again.ok, true);
  assert.deepEqual(again.changed, []);
  assert.equal(again.canon.version, 1);
  assert.equal(fs.readFileSync(canonFile(userData), 'utf8'), before);
  assert.equal((await canon.snapshot()).history.length, histBefore);
  const over = await canon.importBizplan({mode: 'overwrite', expectedVersion: 1});
  assert.deepEqual(over.changed, [], '덮어써도 같은 값이면 바뀐 것이 아니다');
  assert.equal(over.canon.version, 1);
});

test('GB6: 숫자 가드는 회원이 쓴 글 칸에서만, 지표 + 숫자 + 단위가 맞을 때만 남긴다', async t => {
  const c = Canon.emptyCanon();
  c.version = 1; c.updatedAt = 1;
  c.audience.targetCustomers = '단골 고객 30명';
  const src = Canon.canonUserText(c);
  assert.doesNotMatch(src, /"v"|version/);
  assert.equal(Canon.guardNumbers('후기 1건', src), `후기 ${Canon.CHECK}`, 'v: 1로 통과하지 않는다');
  assert.equal(Canon.guardNumbers('매출 30억원', src), `매출 ${Canon.CHECK}`, '고객 30명으로 매출 30억원이 통과하지 않는다');
  assert.equal(Canon.guardNumbers('매출 30명', src), `매출 ${Canon.CHECK}`, '지표가 달라도 막는다');
  assert.equal(Canon.guardNumbers('고객 30명과 함께', src), '고객 30명과 함께');
  const {canon} = make(t, {llm: proposalLlm({'essence.proof': '후기 1건, 매출 30억원, 고객 30명'})});
  await canon.save({canon: {audience: {targetCustomers: '단골 고객 30명'}}, expectedVersion: 0});
  const strong = await canon.strengthen({section: 'essence', expectedVersion: 1});
  assert.equal(strong.proposal.essence.proof, `후기 ${Canon.CHECK}, 매출 ${Canon.CHECK}, 고객 30명`);
});

test('GB9: 브리프는 정본이 비면 하위 계획서의 가격 · 말투 · 소개 · 경쟁사로 보충한다', async t => {
  const userData = temp(t);
  seedPlan(userData, A.synk_user_id, 'plan01', {lines: FULL_PLAN});
  const {canon} = make(t, {userData});
  await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  const b = await canon.brief();
  assert.equal(b.pricing, '월 3만원 구독');
  assert.equal(b.voiceTone, '다정한 존댓말');
  assert.deepEqual(b.tone, ['다정한 존댓말']);
  assert.equal(b.oneLiner, '퇴근 뒤 한 시간 코칭');
  assert.deepEqual(b.competitors, [{name: '배움상점', url: 'https://rival.example.com/shop', note: ''}]);
  await canon.save({canon: {essence: {pricing: '무료 체험'}}, expectedVersion: 1});
  assert.equal((await canon.brief()).pricing, '무료 체험', '정본 값이 우선');
});

test('GB10: 이력 정리는 링크된 history를 거절하고, 이력을 쓰지 않은 첫 저장에서는 건너뛴다', async t => {
  const {userData, canon} = make(t);
  const member = path.dirname(canonFile(userData));
  const hist = path.join(member, 'history');
  fs.mkdirSync(hist, {recursive: true});
  const names = Array.from({length: 25}, (_, i) => `20261201T0000${String(i).padStart(2, '0')}Z-00000000-0000-4000-8000-000000000000.json`);
  for (const n of names) fs.writeFileSync(path.join(hist, n), '{}');
  await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  assert.equal(fs.readdirSync(hist).length, 25, '첫 저장은 정리하지 않는다');
  // 링크된 history: 바깥 파일을 지우지 않는다
  const outside = temp(t);
  for (const n of names) fs.writeFileSync(path.join(outside, n), '{}');
  fs.rmSync(hist, {recursive: true});
  fs.symlinkSync(outside, hist, 'junction');
  await assert.rejects(Canon.pruneHistoryDir(path.join(userData, 'SolioCanon'), member), e => ['SYMLINK_FORBIDDEN', 'UNSAFE_PATH'].includes(e.code));
  assert.equal(fs.readdirSync(outside).length, 25);
  await assert.rejects(Canon.assertHistoryBoundary(path.join(userData, 'SolioCanon'), outside), {code: 'UNSAFE_PATH'}, '경계 밖은 거절');
});

test('GB11: 심사 보내기는 요청마다 고유 임시 파일을 넘기고 다음 전송 · 계정 전환 · 실패 시 지운다', async t => {
  const placed = [];
  const {canon} = make(t, {bizplanPlace: async (account, paths) => { placed.push({path: paths[0], existed: fs.existsSync(paths[0])}); return {ok: true}; }});
  await canon.save({canon: {identity: {brandName: '달빛', oneLiner: '새벽 빵'}}, expectedVersion: 0});
  await canon.sendToBizplan();
  assert.equal(fs.existsSync(placed[0].path), true, '비동기 심사기가 읽을 수 있게 성공 직후 유지한다');
  await canon.sendToBizplan();
  assert.equal(placed.length, 2);
  for (const p of placed) {
    assert.match(path.basename(p.path), /^export-for-review-[0-9a-f-]{36}\.md$/);
    assert.equal(p.existed, true, '심사기가 받을 때는 있다');
  }
  assert.equal(fs.existsSync(placed[0].path), false, '다음 전송 뒤 이전 임시 파일을 지운다');
  assert.equal(fs.existsSync(placed[1].path), true);
  assert.notEqual(placed[0].path, placed[1].path);
  canon.accountChanged();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(fs.existsSync(placed[1].path), false, '계정 전환 시 지운다');
  const {canon: failing} = make(t, {bizplanPlace: async (a, paths) => { placed.push({path: paths[0]}); throw new Error('boom'); }});
  await failing.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  assert.equal((await failing.sendToBizplan()).ok, false);
  assert.equal(fs.existsSync(placed.at(-1).path), false, '실패해도 즉시 지운다');
});

test('GB21: 초안 · 보강의 suggestions는 proposal이다', async t => {
  const {canon} = make(t, {llm: proposalLlm({'essence.problem': '새벽 빵을 살 곳이 없다'})});
  const d = await canon.guideDraft({expectedVersion: 0});
  assert.deepEqual(d.suggestions, d.proposal);
  assert.equal(d.suggestions.essence.problem, '새벽 빵을 살 곳이 없다');
  const s = await canon.strengthen({section: 'essence', expectedVersion: 0});
  assert.deepEqual(s.suggestions, s.proposal);
});

// ───── 브랜드 키트 ─────
const brandOption = code => ({code, name: {A: '차분한 장인 공방', B: '선명한 모던 데일리', C: '깊은 프리미엄 에디토리얼'}[code], summary: '방향을 설명합니다.', tagline: '하루 한 걸음', voice: '다정한 존댓말로 말합니다.', keywords: ['차분함', '꾸준함', '신뢰'],
  palette: {...BrandOffice.FALLBACK[code]}, typography: {heading: 'SUIT', body: 'Pretendard', numeral: 'Inter Tight', note: '제목은 가늘게 씁니다.'},
  doList: ['여백을 넉넉히', '사진은 한 장만'], dontList: ['형광색 금지', '느낌표 남발 금지'], heroCopy: {headline: '퇴근 뒤 한 시간', subline: '나에게 맞춘 수업', cta: '수업 보기'}});
const brandAnswer = {options: ['A', 'B', 'C'].map(brandOption)};
const WHO = {id: A.synk_user_id, subjectHash: memberSubjectHash(A.synk_user_id), generation: 1};
function brandLlm({gate = null, prompts = []} = {}) {
  return {prompts, async runJson({prompt}) { prompts.push(prompt); if (gate) await gate; return {ok: true, provider: 'claude', value: structuredClone(brandAnswer)}; }};
}
const brandDir = root => path.join(DC.memberRoot(root, WHO.subjectHash), 'brand');

test('GC1 · GC2: 직접 입력과 정본 값 모두 개인 식별자를 가리고, 목록에는 직접 지정한 칸만 남긴다', async t => {
  const root = temp(t);
  const llm = brandLlm();
  const brand = Brand.createDesignBrand({root, llm});
  const canonBrief = {targetCustomers: ['직장인 hong@example.com'], industry: ['교육'], brandMood: '차분함 010-9876-5432'};
  const res = await brand.generate(WHO, {about: {work: '빵집 문의 010-1234-5678'}, canonBrief});
  assert.equal(res.ok, true, JSON.stringify(res));
  for (const leak of [/1234-5678/, /9876-5432/, /hong@example\.com/]) {
    assert.doesNotMatch(llm.prompts[0], leak);
    for (const f of fs.readdirSync(path.join(brandDir(root), 'kits'))) assert.doesNotMatch(fs.readFileSync(path.join(brandDir(root), 'kits', f), 'utf8'), leak);
    assert.doesNotMatch(fs.readFileSync(path.join(brandDir(root), 'list.json'), 'utf8'), leak);
  }
  const list = JSON.parse(fs.readFileSync(path.join(brandDir(root), 'list.json'), 'utf8'));
  assert.match(list.about.work, /빵집/);
  assert.equal(list.about.target, '', '정본에서 온 칸은 목록에 두지 않는다');
  assert.match(res.run.about.target, /직장인/, '생성 이력에는 당시 full');
  const snap = await brand.snapshot(WHO, {canonBrief: {targetCustomers: ['대학생']}});
  assert.equal(snap.suggested.target, '대학생', '정본이 바뀌면 빈 칸은 새 정본을 따른다');
});

test('GC3: 부서 폴더만 있고 확정 키트가 없으면 hasOfficeBrand는 거짓이다', async t => {
  const userData = temp(t);
  fs.mkdirSync(path.join(userData, 'Office', WHO.id, 'features', 'branding', 'plan01'), {recursive: true});
  const brand = Brand.createDesignBrand({root: temp(t), llm: brandLlm(), userData});
  assert.equal((await brand.snapshot(WHO)).hasOfficeBrand, false);
  assert.equal((await brand.importOffice(WHO)).code, 'NO_OFFICE_KIT');
});

test('GC4: 같은 회원의 동시 생성은 BUSY, snapshot은 실제 진행 상태를 보인다', async t => {
  let open;
  const gate = new Promise(r => { open = r; });
  const brand = Brand.createDesignBrand({root: temp(t), llm: brandLlm({gate})});
  const first = brand.generate(WHO, {about: {work: '빵집'}});
  await new Promise(r => setImmediate(r));
  assert.equal((await brand.snapshot(WHO)).running, true);
  assert.deepEqual(await brand.generate(WHO, {about: {work: '빵집'}}), {ok: false, code: 'BUSY'});
  open();
  assert.equal((await first).ok, true);
  assert.equal((await brand.snapshot(WHO)).running, false, 'finally에서 푼다');
  assert.equal((await brand.generate(WHO, {about: {work: '빵집'}})).ok, true);
});

test('GC20: 목록 저장 실패 · 세션 변경이면 이번 키트 파일을 거두고, 고아 파일도 정리한다', async t => {
  const root = temp(t);
  const brand = Brand.createDesignBrand({root, llm: brandLlm()});
  const kits = path.join(brandDir(root), 'kits');
  let n = 0;
  assert.deepEqual(await brand.generate(WHO, {about: {work: '빵집'}, isCurrent: () => ++n < 4}), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(fs.existsSync(kits) ? fs.readdirSync(kits).filter(f => f.endsWith('.json')) : [], [], '세션이 바뀌면 거둔다');
  fs.rmSync(path.join(brandDir(root), 'list.json'), {force: true});
  fs.mkdirSync(path.join(brandDir(root), 'list.json'), {recursive: true});
  await assert.rejects(brand.generate(WHO, {about: {work: '빵집'}}));
  assert.deepEqual(fs.existsSync(kits) ? fs.readdirSync(kits).filter(f => f.endsWith('.json')) : [], [], '목록 저장이 실패해도 거둔다');
  fs.rmSync(path.join(brandDir(root), 'list.json'), {recursive: true});
  fs.writeFileSync(path.join(brandDir(root), 'list.json'), JSON.stringify({v: 1, about: {}, runs: [], activeKit: null}));
  fs.mkdirSync(kits, {recursive: true});
  fs.writeFileSync(path.join(kits, 'kit-orphan-12345678.json'), '{}');
  const ok = await brand.generate(WHO, {about: {work: '빵집'}});
  assert.deepEqual(fs.readdirSync(kits).filter(f => f.endsWith('.json')), [ok.run.id + '.json'], '목록 밖 고아 파일 정리');
});

test('R3 연동: activeKit은 fonts를 싣는다', async t => {
  const brand = Brand.createDesignBrand({root: temp(t), llm: brandLlm()});
  const res = await brand.generate(WHO, {about: {work: '빵집'}});
  const opt = res.run.options[0];
  assert.equal((await brand.confirm(WHO, {readId: res.run.id, optionId: opt.id})).ok, true);
  const kit = await brand.activeKit(WHO);
  assert.deepEqual(kit.fonts, opt.typography);
  assert.equal(await Brand.createDesignBrand({root: temp(t), llm: brandLlm()}).activeKit(WHO), null);
});

// ───── 참고 디자인 ─────
function seedTrend(archive, day, rows, measured = []) {
  fs.mkdirSync(path.join(archive, day), {recursive: true});
  fs.writeFileSync(path.join(archive, day, '판.json'), JSON.stringify(rows));
  fs.writeFileSync(path.join(archive, day, '실측.json'), JSON.stringify(measured));
}
function makeRefs(t, opts = {}) {
  const base = temp(t);
  const archiveDir = path.join(base, 'archive');
  const fetched = [];
  const root = temp(t);
  const refs = Refs.createDesignRefs({root, archiveDir, archiveBaseDir: base, fetchSignals: async href => { fetched.push(href); return {title: '참고', background: 'light', colors: ['#112233']}; }, ...opts});
  const savedList = () => JSON.parse(fs.readFileSync(path.join(DC.memberRoot(root, WHO.subjectHash), 'refs', 'list.json'), 'utf8'));
  return {refs, fetched, archiveDir, base, savedList};
}

test('GE5: 비밀 꼴 쿼리는 거절하고, 안전한 쿼리는 조회 · 저장 · 중복 판정에 남기며 #조각만 지운다', async t => {
  const {refs, fetched} = makeRefs(t);
  const one = await refs.add(WHO, {url: 'https://example.com/view?id=1#top'});
  const two = await refs.add(WHO, {url: 'https://example.com/view?id=2'});
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.equal(two.ok, true);
  assert.notEqual(one.id, two.id);
  assert.deepEqual(fetched, ['https://example.com/view?id=1', 'https://example.com/view?id=2']);
  const snap = await refs.snapshot(WHO);
  assert.deepEqual(snap.urls.map(u => u.url).sort(), ['https://example.com/view?id=1', 'https://example.com/view?id=2']);
  for (const bad of ['token=abc', 'api_key=abc', 'code=xyz', 'Session=1', 'x_access_token=1', 'credential=1', 'sig=1', 'cookie=1'])
    assert.equal((await refs.add(WHO, {url: 'https://example.com/a?' + bad})).code, 'SECRET_DETECTED', bad);
  assert.equal(fetched.length, 2, '거절한 주소는 읽지 않는다');
});

test('GE13: 중복 · 상한은 바깥 주소를 읽기 전에 거절한다', async t => {
  const {refs, fetched} = makeRefs(t);
  for (let i = 0; i < Refs.MAX_URLS; i++) assert.equal((await refs.add(WHO, {url: `https://example.com/p${i}`})).ok, true);
  const count = fetched.length;
  assert.equal((await refs.add(WHO, {url: 'https://example.com/p0'})).code, 'DUPLICATE');
  assert.equal((await refs.add(WHO, {url: 'https://example.com/new'})).code, 'LIMIT');
  assert.equal(fetched.length, count, '조기 거절');
});

test('GE7: 선택 검증은 락 안의 최신 목록으로 한다(동시 삭제와 겨뤄도 사라진 주소를 고르지 않는다)', async t => {
  const {refs, savedList} = makeRefs(t, {fetchSignals: null});
  for (let round = 0; round < 5; round++) {
    const {id} = await refs.add(WHO, {url: `https://example.com/r${round}`});
    const [removed, selected] = await Promise.all([refs.remove(WHO, {id}), refs.select(WHO, {ids: [id, 'dark_tech']})]);
    assert.equal(removed.ok, true);
    const saved = savedList();
    assert.equal(saved.selected.includes(id), false, '저장된 선택에도 사라진 주소가 없다');
    assert.ok(saved.selected.every(x => Refs.PRESET_IDS.includes(x) || saved.urls.some(u => u.id === x)));
    const snap = await refs.snapshot(WHO);
    assert.equal(snap.urls.some(u => u.id === id), false);
    assert.equal(snap.selected.includes(id), false);
    const signals = await refs.selectedSignals(WHO);
    assert.equal(signals.some(s => s.id === id), false);
    if (selected.ok === false) assert.equal(selected.code, 'NOT_FOUND');
  }
});

test('GE6: 고른 트렌드는 다음 날 새 수집본이 와도 선택과 시그널이 남고, 해제하면 함께 지운다', async t => {
  const {refs, archiveDir} = makeRefs(t);
  seedTrend(archiveDir, '2026-12-06', [{id: 'old-1', title: '어두운 제품 랜딩', url: 'https://trend.example.com/a', take: {how: '큰 제품 사진'}, source: 'awwwards'}], [{id: 'old-1', 바탕: '#101010'}]);
  const snap1 = await refs.snapshot(WHO);
  const trendId = snap1.trends[0].id;
  assert.equal((await refs.select(WHO, {ids: [trendId]})).ok, true);
  seedTrend(archiveDir, '2026-12-07', [{id: 'new-1', title: '밝은 에디토리얼', url: 'https://trend.example.com/b', take: {how: '큰 제목'}, source: 'site'}]);
  const snap2 = await refs.snapshot(WHO);
  assert.deepEqual(snap2.selected, [trendId], '최신 날 폴더에 없어도 선택 유지');
  const sig = await refs.selectedSignals(WHO);
  assert.equal(sig[0].id, trendId);
  assert.equal(sig[0].label, '어두운 제품 랜딩');
  assert.equal(sig[0].background, 'dark');
  assert.ok(snap2.trends.some(x => x.id === trendId && x.pinned && x.date === '2026-12-06'));
  assert.equal((await refs.select(WHO, {ids: []})).ok, true);
  assert.deepEqual((await refs.snapshot(WHO)).selected, []);
  assert.equal((await refs.snapshot(WHO)).trends.some(x => x.id === trendId), false, '해제하면 스냅샷도 지운다');
});

test('GE8: 트렌드 출처의 비밀값은 막고, selectedSignals의 모든 글은 검사 · 가림을 거친다', async t => {
  const {refs, archiveDir} = makeRefs(t);
  seedTrend(archiveDir, '2026-12-07', [{id: 'a', title: '평범한 판', url: 'https://trend.example.com/a', take: {how: '여백'}, source: 'ghp_' + 'x'.repeat(36)},
    {id: 'b', title: '좋은 판', url: 'https://trend.example.com/b', take: {how: '여백'}, source: 'site'}]);
  const snap = await refs.snapshot(WHO);
  assert.deepEqual(snap.trends.map(x => x.label), ['좋은 판'], '출처에 비밀값이 있으면 뺀다');
  const added = await refs.add(WHO, {url: 'https://example.com/shop', label: '문의 010-1234-5678'});
  assert.equal((await refs.select(WHO, {ids: [added.id]})).ok, true);
  const sig = await refs.selectedSignals(WHO);
  assert.doesNotMatch(JSON.stringify(sig), /1234-5678/);
});

test('GE9: 기준 디렉터리부터 보관함 · 날짜 폴더 · 파일까지 링크와 실제 경로 경계를 모두 본다', async t => {
  const base = temp(t);
  const real = temp(t);
  seedTrend(path.join(real, 'archive'), '2026-12-07', [{id: 'a', title: '바깥 판', url: 'https://trend.example.com/a'}]);
  fs.symlinkSync(real, path.join(base, 'link'), 'junction');
  assert.deepEqual(await Refs.readTrendArchive(path.join(base, 'link', 'archive'), {baseDir: base}), [], '중간 조각이 링크면 거절');
  const archive = path.join(base, 'archive');
  fs.mkdirSync(archive);
  fs.symlinkSync(path.join(real, 'archive', '2026-12-07'), path.join(archive, '2026-12-07'), 'junction');
  assert.deepEqual(await Refs.readTrendArchive(archive, {baseDir: base}), [], '날짜 폴더가 링크면 거절');
  fs.rmSync(path.join(archive, '2026-12-07'));
  fs.mkdirSync(path.join(archive, '2026-12-07'));
  fs.symlinkSync(path.join(real, 'archive', '2026-12-07', '판.json'), path.join(archive, '2026-12-07', '판.json'));
  assert.deepEqual(await Refs.readTrendArchive(archive, {baseDir: base}), [], '파일이 링크면 거절');
  assert.deepEqual(await Refs.readTrendArchive(path.join(real, 'archive'), {baseDir: base}), [], '기준 밖이면 거절');
  assert.equal((await Refs.readTrendArchive(path.join(real, 'archive'), {baseDir: real})).length, 1, '정상 경로는 읽는다');
});

test('GE10: 피할 색 HEX와 후보 팔레트를 소문자 6자리로 견줘 감점하고 경고한다', () => {
  const plain = Refs.recommendReferencesForCanon({}, Refs.PRESETS).find(r => r.id === 'modern_studio');
  const avoid = Refs.recommendReferencesForCanon({avoidColors: '주황 #FF5A1F 은 피하고 싶어요, #abc'}, Refs.PRESETS).find(r => r.id === 'modern_studio');
  assert.ok(avoid.score < plain.score);
  assert.match(avoid.warnings[0], /#ff5a1f/);
  assert.match(avoid.reasons[0], /#ff5a1f/);
  assert.deepEqual(Refs.hexesIn('#FFF 와 1A2B3C, facade'), ['#ffffff', '#1a2b3c']);
  const other = Refs.recommendReferencesForCanon({avoidColors: '#FF5A1F'}, Refs.PRESETS).find(r => r.id === 'dark_tech');
  assert.deepEqual(other.warnings, []);
});

// ───────────── GPT 6.2 Astra xhigh r2 지적 회귀 시험(GB5~GB17) ─────────────

const {makeFact, missingFact, FIELD_NAMES} = require('../src/bizplan-profile-schema.cjs');

function makeStructuredProfile(valuesByField = {}, competitors = []) {
  const fields = {};
  for (const name of FIELD_NAMES) {
    const vals = valuesByField[name] || [];
    fields[name] = vals.length ? vals.map(v => makeFact(v, v)) : [missingFact()];
  }
  return {version: 1, fields, competitors};
}

test('R2-GB5: 이미 구조화된 하위 계획서 사실은 쉼표로 쪼개지 않고 정리 · 중복 제거 · 6개 상한만 적용한다', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  seedPlan(path.join(userData, 'Solio'), member, 'oneclick', {
    lines: ['업종: 교육, 컨설팅 서비스', '상품: 월 19,900원 이용권', '가격: 월 19,900원 이용권', '대상 고객: 직장인'],
    at: 10,
  });
  const {canon} = make(t, {userData});
  await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  const merged = await Canon.resolveMergedPlan({userData, member});
  assert.deepEqual(merged.fields.products, ['월 19,900원 이용권']);
  assert.deepEqual(merged.fields.industry, ['교육, 컨설팅 서비스']);
  const brief = await Canon.canonicalDesignBrief({userData, member});
  assert.deepEqual(brief.products, ['월 19,900원 이용권']);
  assert.deepEqual(brief.industry, ['교육, 컨설팅 서비스']);
  assert.equal(brief.pricing, '월 19,900원 이용권');

  // departmentBest 직접 주입: 쉼표 포함 구조화 사실 · 중복 · 비밀값 · 6개 상한
  const deptBest = {
    at: 50,
    departmentId: 'plan01',
    snap: {read: {id: 'r1', at: 50, paragraphs: [{text: 'x'}]}},
    profile: makeStructuredProfile({
      products: ['월 19,900원 이용권', '월 19,900원 이용권', 'A, B 통합 패키지', 'ghp_' + 'x'.repeat(36), '세 번째, 묶음', '네 번째', '다섯 번째', '여섯 번째', '일곱 번째'],
      industry: ['교육, 코칭'],
    }),
  };
  const mergedDept = await Canon.resolveMergedPlan({userData: temp(t), member, departmentBest: deptBest});
  assert.deepEqual(mergedDept.fields.products, ['월 19,900원 이용권', 'A, B 통합 패키지', '세 번째, 묶음', '네 번째', '다섯 번째', '여섯 번째']);
  assert.deepEqual(mergedDept.fields.industry, ['교육, 코칭']);
  // 정본의 원시 글 칸은 여전히 canonFieldList로 나눈다(천 단위 쉼표는 유지)
  assert.deepEqual(Canon.canonFieldList('성인 교육, 온라인 강의'), ['성인 교육', '온라인 강의']);
  assert.deepEqual(Canon.canonFieldList('월 19,900원 이용권, 연 190,000원 이용권'), ['월 19,900원 이용권', '연 190,000원 이용권']);
});

test('R2-GB6: guardNumbers는 같은 절 안에서만 지표 + 숫자 + 단위를 매칭해 교차 승인을 막는다', () => {
  const srcComma = '유료 주문 2건, 무료 상담 30건';
  assert.equal(Canon.guardNumbers('유료 주문 30건', srcComma), `유료 주문 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('무료 상담 2건', srcComma), `무료 상담 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('유료 주문, 30건', srcComma), `유료 주문, ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('유료 주문 2건, 무료 상담 30건', srcComma), '유료 주문 2건, 무료 상담 30건');
  assert.equal(Canon.guardNumbers('무료 상담 30건', srcComma), '무료 상담 30건');
  // 세미콜론 · 마침표 · 줄바꿈 · 구분자 없는 연속 숫자 모두 경계를 넘지 않는다
  for (const src of ['유료 주문 2건; 무료 상담 30건', '유료 주문 2건. 무료 상담 30건', '유료 주문 2건\n무료 상담 30건', '유료 주문 2건 무료 상담 30건']) {
    assert.equal(Canon.guardNumbers('유료 주문 30건', src), `유료 주문 ${Canon.CHECK}`, src);
  }
  // 같은 명사('주문')라도 다른 청구의 수식어('유료')를 섞어 승인하지 않는다
  assert.equal(Canon.guardNumbers('유료 주문 30건', '유료 주문 2건, 무료 주문 30건'), `유료 주문 ${Canon.CHECK}`);
});

test('R2-GB7: [확인 필요]가 든 문장은 벗겨서 확정 사실로 만들지 않고 known 사실에서 제외한다', async t => {
  assert.deepEqual(Canon.canonFieldList('교육 서비스, 월 매출 [확인 필요]'), ['교육 서비스']);
  assert.deepEqual(Canon.canonFieldList('[확인 필요] 온라인 강의'), []);
  const userData = temp(t);
  const member = A.synk_user_id;
  const {canon} = make(t, {userData});
  await canon.save({
    canon: {
      identity: {industry: '교육 서비스, 매출 [확인 필요]', oneLiner: '누적 매출 [확인 필요]'},
      essence: {products: '누적 판매 [확인 필요]'},
      competitors: [{name: '추정 경쟁사 [확인 필요]', url: '', note: ''}],
    },
    expectedVersion: 0,
  });
  const merged = await Canon.resolveMergedPlan({userData, member});
  assert.deepEqual(merged.fields.industry, ['교육 서비스']);
  assert.deepEqual(merged.fields.products, []);
  assert.equal(merged.profile.fields.products[0].status, 'unknown');
  assert.deepEqual(merged.profile.competitors, []);
  const brief = await Canon.canonicalDesignBrief({userData, member});
  assert.deepEqual(brief.industry, ['교육 서비스']);
  assert.deepEqual(brief.products, []);
  assert.deepEqual(brief.overview, []);
  assert.deepEqual(brief.competitors, []);
});

test('R2-GB8: [확인 필요]만 있는 값은 hasAnyValue에서 미입력으로 보고 가져오기 · 초안 · 브리프가 보충한다', async t => {
  assert.equal(Canon.hasAnyValue(Canon.CHECK), false);
  assert.equal(Canon.hasAnyValue(`  ${Canon.CHECK}  ${Canon.CHECK}  `), false);
  assert.equal(Canon.hasAnyValue([Canon.CHECK, '   ']), false);
  assert.equal(Canon.hasAnyValue('무료'), true);
  assert.equal(Canon.hasAnyValue([Canon.CHECK, '따뜻함']), true);

  const userData = temp(t);
  const llm = proposalLlm({'identity.industry': '성인 교육', 'essence.pricing': '월 구독형 이용권'});
  const {canon} = make(t, {userData, llm});
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick', {lines: FULL_PLAN});
  await canon.save({
    canon: {
      identity: {brandName: '달빛', oneLiner: Canon.CHECK, industry: ` ${Canon.CHECK} `},
      essence: {pricing: Canon.CHECK},
      taste: {voiceTone: Canon.CHECK, visualKeywords: [Canon.CHECK]},
    },
    expectedVersion: 0,
  });
  // 브리프 보충
  const brief = await canon.brief();
  assert.deepEqual(brief.industry, ['교육 서비스']);
  assert.equal(brief.oneLiner, '퇴근 뒤 한 시간 코칭');
  assert.equal(brief.pricing, '월 3만원 구독');
  assert.equal(brief.voiceTone, '다정한 존댓말');
  // 초안 제안
  const draft = await canon.guideDraft({expectedVersion: 1});
  assert.equal(draft.ok, true);
  assert.equal(draft.proposal.identity?.industry, '성인 교육');
  assert.equal(draft.proposal.essence?.pricing, '월 구독형 이용권');
  // 빈 칸 채우기 가져오기
  const filled = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 1});
  assert.equal(filled.ok, true, JSON.stringify(filled));
  assert.equal(filled.canon.identity.brandName, '달빛', '채운 칸은 그대로');
  assert.equal(filled.canon.identity.industry, '교육 서비스');
  assert.equal(filled.canon.identity.oneLiner, '퇴근 뒤 한 시간 코칭');
  assert.equal(filled.canon.essence.pricing, '월 3만원 구독');
  assert.equal(filled.canon.taste.voiceTone, '다정한 존댓말');
});

test('R2-GB9: 내용과 명시 출처가 같은 반복 save는 unchanged: true로 판과 이력을 소모하지 않는다', async t => {
  let changedEvents = 0;
  const {userData, canon} = make(t, {onChanged: () => { changedEvents++; }});
  const first = await canon.save({canon: {identity: {brandName: '달빛', stage: 'idea'}}, expectedVersion: 0});
  assert.equal(first.ok, true);
  assert.equal(first.canon.version, 1);
  assert.equal(changedEvents, 1);
  const rawAfterFirst = fs.readFileSync(canonFile(userData), 'utf8');

  for (let i = 0; i < 25; i++) {
    const same = await canon.save({canon: {identity: {brandName: '달빛', stage: 'idea'}}, expectedVersion: 1});
    assert.equal(same.ok, true);
    assert.equal(same.unchanged, true);
    assert.equal(same.canon.version, 1);
  }
  assert.equal(changedEvents, 1, '바뀐 것이 없으면 알림도 보내지 않는다');
  assert.equal(fs.readFileSync(canonFile(userData), 'utf8'), rawAfterFirst);
  assert.equal((await canon.snapshot()).history.length, 0);

  const edited = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  assert.equal(edited.canon.version, 2);
  assert.equal((await canon.snapshot()).history.length, 1);
  const repeatEdited = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 2});
  assert.equal(repeatEdited.unchanged, true);
  assert.equal(repeatEdited.canon.version, 2);
  assert.equal((await canon.snapshot()).history.length, 1);
});

test('R2-GB10: mutate는 listHistory 직후 세션을 다시 확인하고, 실패 · 재시도 시 이력을 중복 저장하지 않는다', async t => {
  // 1) listHistory 도중 세션이 바뀌면 이력 파일을 쓰지 않고 AUTH_CHANGED로 멈춘다
  const {userData, auth, canon} = make(t);
  await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  const histDir = path.join(path.dirname(canonFile(userData)), 'history');
  const realReaddir = fsp.readdir;
  let flipped = false;
  fsp.readdir = async function patchedReaddir(p, ...rest) {
    const res = await realReaddir.call(this, p, ...rest);
    if (!flipped && path.resolve(String(p)) === path.resolve(histDir)) {
      flipped = true;
      auth.as(B, 2);
    }
    return res;
  };
  t.after(() => { fsp.readdir = realReaddir; });
  fs.mkdirSync(histDir, {recursive: true});
  const aborted = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  fsp.readdir = realReaddir;
  assert.equal(aborted.code, 'AUTH_CHANGED');
  assert.deepEqual(fs.readdirSync(histDir), [], '세션이 바뀌었으면 이력 파일도 쓰지 않는다');

  // 2) canon.json 교체 실패 시 방금 쓴 이력을 정리해 재시도해도 중복 이력이 남지 않는다
  auth.as(A, 3);
  const realRenameSync = fs.renameSync;
  let failedOnce = false;
  fs.renameSync = function patchedRenameSync(from, to) {
    if (!failedOnce && path.resolve(String(to)) === path.resolve(canonFile(userData))) {
      failedOnce = true;
      throw Object.assign(new Error('disk error'), {code: 'EIO'});
    }
    return realRenameSync.call(this, from, to);
  };
  t.after(() => { fs.renameSync = realRenameSync; });
  const failed = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  fs.renameSync = realRenameSync;
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'STORAGE');
  assert.deepEqual(fs.readdirSync(histDir), [], '교체 실패 시 임시 이력 정리');

  const retried = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  assert.equal(retried.ok, true);
  assert.equal(retried.canon.version, 2);
  assert.equal((await canon.snapshot()).history.length, 1);

  // 3) 비정상 종료 등으로 최신 이력에 이미 current.version 동일 스냅샷이 남아 있어도 재시도 시 중복 쓰지 않는다
  const curV2 = JSON.parse(fs.readFileSync(canonFile(userData), 'utf8'));
  const preId = '20261209T000000Z-00000000-0000-4000-8000-000000000099';
  fs.writeFileSync(path.join(histDir, preId + '.json'), JSON.stringify({v: 1, at: Date.now(), canon: curV2}));
  const v3 = await canon.save({canon: {identity: {brandName: '별빛'}}, expectedVersion: 2});
  assert.equal(v3.ok, true);
  assert.equal(v3.canon.version, 3);
  const v2Entries = (await canon.snapshot()).history.filter(h => h.version === 2);
  assert.equal(v2Entries.length, 1, '같은 판 동일 내용 이력을 중복 생성하지 않는다');
});

test('R2-GB11: save는 sourceKind를 검증하고 guided 출처를 기록한다', async t => {
  const {userData, canon} = make(t);
  for (const bad of ['ai', '', null, 123, {}]) {
    assert.equal((await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0, sourceKind: bad})).code, 'VALUE', String(bad));
  }
  const g1 = await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0, sourceKind: 'guided'});
  assert.equal(g1.ok, true);
  assert.equal(g1.canon.source.kind, 'guided');
  // 내용도 같고 sourceKind 미지정이면 unchanged: true로 guided 유지
  const noop = await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 1});
  assert.equal(noop.unchanged, true);
  assert.equal(noop.canon.source.kind, 'guided');
  // 내용 수정 시 sourceKind 미지정이면 manual
  const m2 = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  assert.equal(m2.canon.version, 2);
  assert.equal(m2.canon.source.kind, 'manual');
  // 같은 내용이라도 sourceKind를 명시적으로 바꾸면 반영한다
  const g3 = await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 2, sourceKind: 'guided'});
  assert.equal(g3.canon.version, 3);
  assert.equal(g3.canon.source.kind, 'guided');
  assert.notEqual(g3.unchanged, true);
  // imported 이후 sourceKind 미지정 수동 수정은 imported 유지
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick');
  const imp = await canon.importBizplan({mode: 'overwrite', expectedVersion: 3});
  assert.equal(imp.canon.source.kind, 'imported');
  const kept = await canon.save({canon: {identity: {brandName: '별빛'}}, expectedVersion: imp.canon.version});
  assert.equal(kept.canon.source.kind, 'imported');
});

test('R2-GB12: sendToBizplan과 canonicalDesignBrief.canonReady는 완성도 0%라도 canonHasAny로 판정한다', async t => {
  // 1) 업종 두 글자(완성도 0%)
  const placed = [];
  const {userData, canon} = make(t, {bizplanPlace: async (account, paths) => { placed.push(paths[0]); return {ok: true}; }});
  await canon.save({canon: {identity: {industry: '교육'}}, expectedVersion: 0});
  assert.equal(Canon.computeCanonReadiness((await canon.snapshot()).canon).percent, 0);
  const b1 = await Canon.canonicalDesignBrief({userData, member: A.synk_user_id});
  assert.equal(b1.canonReady, true);
  assert.equal(b1.ready, true);
  assert.equal((await canon.sendToBizplan()).ok, true);
  assert.equal(placed.length, 1);

  // 2) 경쟁사만 있는 정본(완성도 0%)
  const {userData: ud2, canon: c2} = make(t, {bizplanPlace: async () => ({ok: true})});
  await c2.save({canon: {competitors: [{name: '배움상점', url: '', note: ''}]}, expectedVersion: 0});
  assert.equal(Canon.computeCanonReadiness((await c2.snapshot()).canon).percent, 0);
  const b2 = await Canon.canonicalDesignBrief({userData: ud2, member: A.synk_user_id});
  assert.equal(b2.canonReady, true);
  assert.equal((await c2.sendToBizplan()).ok, true);

  // 3) [확인 필요]만 있는 정본은 빈 정본
  const {userData: ud3, canon: c3} = make(t, {bizplanPlace: async () => ({ok: true})});
  await c3.save({canon: {identity: {industry: Canon.CHECK}}, expectedVersion: 0});
  const b3 = await Canon.canonicalDesignBrief({userData: ud3, member: A.synk_user_id});
  assert.equal(b3.canonReady, false);
  assert.equal((await c3.sendToBizplan()).code, 'EMPTY');
});

test('R2-GB13: departmentPlan은 41번째 이상 부서 폴더의 최신 계획서도 빠뜨리지 않는다', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  for (let i = 1; i <= 45; i++) {
    const id = 'dept' + String(i).padStart(2, '0');
    const isLatest = i === 45;
    seedPlan(userData, member, id, {
      lines: isLatest ? ['업종: 마흔다섯째 최신 업종', '대상 고객: 최신 고객'] : [`업종: 옛 업종 ${i}`, '대상 고객: 옛 고객'],
      at: isLatest ? 999 : i,
    });
  }
  const merged = await Canon.resolveMergedPlan({userData, member});
  assert.equal(merged.departmentId, 'dept45');
  assert.deepEqual(merged.fields.industry, ['마흔다섯째 최신 업종']);

  const {canon} = make(t, {userData});
  const imp = await canon.importBizplan({mode: 'fill-empty', expectedVersion: 0});
  assert.equal(imp.ok, true);
  assert.equal(imp.canon.identity.industry, '마흔다섯째 최신 업종');
});

test('R2-GB14: resolveMergedPlan의 at는 실제로 채택한 출처의 시각만 반영한다', async t => {
  const member = A.synk_user_id;
  // 1) canon(1000) + oneclick(500, targetCustomers 채택) + deptBest(9999, 미채택)
  const ud1 = temp(t);
  seedPlan(path.join(ud1, 'Solio'), member, 'oneclick', {lines: ['대상 고객: 직장인'], at: 500});
  seedPlan(ud1, member, 'plan01', {lines: ['업종: 제조업'], at: 9999});
  const {canon: c1} = make(t, {userData: ud1, now: () => 1000});
  await c1.save({canon: {identity: {industry: '교육 서비스'}}, expectedVersion: 0});
  const m1 = await Canon.resolveMergedPlan({userData: ud1, member});
  assert.equal(m1.departmentId, 'oneclick');
  assert.equal(m1.at, 1000, '채택하지 않은 deptBest(9999) 시각을 섞지 않는다');

  // 2) canon(1000)이 모든 칸 채움 + oneclick(9999, 미채택) + deptBest(2000, snap용 base로 채택)
  const ud2 = temp(t);
  seedPlan(path.join(ud2, 'Solio'), member, 'oneclick', {lines: ['업종: 원클릭'], at: 9999});
  seedPlan(ud2, member, 'plan01', {lines: ['업종: 부서'], at: 2000});
  const {canon: c2} = make(t, {userData: ud2, now: () => 1000});
  await c2.save({
    canon: {
      identity: {brandName: '달빛', oneLiner: '천연 발효빵 공방', industry: '제과 제빵'},
      essence: {products: '식빵', pricing: '5000원', differentiators: '천연 발효'},
      audience: {targetCustomers: '동네 주민'},
      taste: {voiceTone: '다정한 존댓말'},
      competitors: [{name: '이웃빵집', url: 'https://bread.example.com', note: '일반 빵'}],
    },
    expectedVersion: 0,
  });
  const m2 = await Canon.resolveMergedPlan({userData: ud2, member});
  assert.equal(m2.departmentId, 'plan01');
  assert.equal(m2.at, 2000, '채택하지 않은 oneclick(9999) 시각을 섞지 않는다');

  // 3) canon 없음 + oneclick(500)이 deptBest(9999)의 모든 칸을 덮음
  const ud3 = temp(t);
  seedPlan(path.join(ud3, 'Solio'), member, 'oneclick', {lines: FULL_PLAN, at: 500});
  seedPlan(ud3, member, 'plan01', {lines: ['업종: 제조업', '대상 고객: 공장'], at: 9999});
  const m3 = await Canon.resolveMergedPlan({userData: ud3, member});
  assert.equal(m3.departmentId, 'oneclick');
  assert.equal(m3.at, 500, '채택하지 않은 deptBest(9999) 시각을 섞지 않는다');
});

test('R2-GB15: pruneHistory는 삭제 직전 history 링크와 디렉터리 dev/ino를 재검증해 교체되면 즉시 중단한다', async t => {
  const names = Array.from({length: 23}, (_, i) => `20261201T0000${String(i).padStart(2, '0')}Z-00000000-0000-4000-8000-000000000000.json`);

  // 1) 삭제 루프 도중 history가 바깥 폴더 링크(junction)로 바뀌면 즉시 SYMLINK_FORBIDDEN으로 중단
  const ud1 = temp(t);
  const root1 = path.join(ud1, 'SolioCanon');
  const member1 = path.join(root1, memberSubjectHash(A.synk_user_id));
  const hist1 = path.join(member1, 'history');
  const backup1 = path.join(ud1, 'moved-history-1');
  const outside1 = temp(t);
  fs.mkdirSync(hist1, {recursive: true});
  for (const n of names) {
    fs.writeFileSync(path.join(hist1, n), '{}');
    fs.writeFileSync(path.join(outside1, n), '{}');
  }
  const realUnlink = fsp.unlink;
  let swapped1 = false;
  fsp.unlink = async function patchedUnlink(p) {
    const res = await realUnlink.call(this, p);
    if (!swapped1 && path.dirname(path.resolve(String(p))) === path.resolve(hist1)) {
      swapped1 = true;
      fs.renameSync(hist1, backup1);
      fs.symlinkSync(outside1, hist1, 'junction');
    }
    return res;
  };
  t.after(() => { fsp.unlink = realUnlink; });
  await assert.rejects(Canon.pruneHistoryDir(root1, member1), {code: 'SYMLINK_FORBIDDEN'});
  fsp.unlink = realUnlink;
  assert.equal(fs.readdirSync(outside1).length, 23, '링크 교체 뒤 바깥 파일은 하나도 지우지 않는다');

  // 2) 삭제 루프 도중 history가 새 실제 디렉터리(다른 dev/ino)로 바뀌면 즉시 UNSAFE_PATH로 중단
  const ud2 = temp(t);
  const root2 = path.join(ud2, 'SolioCanon');
  const member2 = path.join(root2, memberSubjectHash(A.synk_user_id));
  const hist2 = path.join(member2, 'history');
  const backup2 = path.join(ud2, 'moved-history-2');
  fs.mkdirSync(hist2, {recursive: true});
  for (const n of names) fs.writeFileSync(path.join(hist2, n), '{}');
  let swapped2 = false;
  fsp.unlink = async function patchedUnlink2(p) {
    const res = await realUnlink.call(this, p);
    if (!swapped2 && path.dirname(path.resolve(String(p))) === path.resolve(hist2)) {
      swapped2 = true;
      fs.renameSync(hist2, backup2);
      fs.mkdirSync(hist2, {recursive: true});
      for (const n of names) fs.writeFileSync(path.join(hist2, n), '{"fresh":true}');
    }
    return res;
  };
  await assert.rejects(Canon.pruneHistoryDir(root2, member2), {code: 'UNSAFE_PATH'});
  fsp.unlink = realUnlink;
  assert.equal(fs.readdirSync(hist2).length, 23, '디렉터리 정체가 바뀌면 새 폴더의 파일은 하나도 지우지 않는다');
});

test('R2-GB16: readCanonFile은 ENOENT만 null이고 손상 · 링크 · 읽기 오류를 전파하며 market-demand canonError와 맞물린다', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  seedPlan(userData, member, 'plan01');
  const store = createFeatureStore(userData);
  const ctx = {store, userData, member, io: fsp, dept: {id: 'plan01', name: '기획부'}, departments: async () => [{id: 'plan01', name: '기획부'}], current: () => true};

  // ENOENT: null 반환, canonError 없음
  assert.equal(await Canon.readCanonFile(userData, member), null);
  const normal = await marketHost.latestPlanSnapshot(ctx);
  assert.equal(normal.canonError, undefined);

  // 손상 JSON: CORRUPT 전파 + market-demand에서 canonError: true · CANON_ERROR
  const file = canonFile(userData, member);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, '{"v": 1, broken');
  await assert.rejects(Canon.readCanonFile(userData, member), {code: 'CORRUPT'});
  await assert.rejects(Canon.resolveMergedPlan({userData, member}), {code: 'CORRUPT'});
  await assert.rejects(Canon.canonicalDesignBrief({userData, member}), {code: 'CORRUPT'});
  const {canon} = make(t, {userData});
  await assert.rejects(canon.brief(), {code: 'CORRUPT'});
  const brokenPlan = await marketHost.latestPlanSnapshot(ctx);
  assert.equal(brokenPlan.canonError, true);
  await marketHost.act({...ctx, action: 'set-countries', args: {countries: ['KR']}});
  const snap = await marketHost.snapshot({...ctx, readCountry: async () => ({})});
  assert.equal(snap.plan.canonError, true);
  await assert.rejects(marketHost.act({...ctx, readCountry: async () => ({}), action: 'run', args: {}}), {code: 'CANON_ERROR'});

  // 링크된 canon.json: SYMLINK_FORBIDDEN 전파
  const outside = path.join(temp(t), 'ext.json');
  fs.writeFileSync(outside, JSON.stringify(Canon.emptyCanon()));
  fs.rmSync(file);
  fs.symlinkSync(outside, file);
  await assert.rejects(Canon.readCanonFile(userData, member), {code: 'SYMLINK_FORBIDDEN'});

  // 읽기 권한 오류(EACCES): STORAGE 전파
  fs.rmSync(file);
  fs.writeFileSync(file, JSON.stringify(Canon.emptyCanon()));
  const realOpen = fsp.open;
  fsp.open = async function patchedOpen(p, ...rest) {
    if (path.resolve(String(p)) === path.resolve(file)) throw Object.assign(new Error('denied'), {code: 'EACCES'});
    return realOpen.call(this, p, ...rest);
  };
  t.after(() => { fsp.open = realOpen; });
  await assert.rejects(Canon.readCanonFile(userData, member), {code: 'STORAGE'});
  fsp.open = realOpen;
});

test('R2-GB17: readCanonFile과 readCanon은 fs.readFile 없이 CANON_MAX_BYTES+1 상한 읽기로 TOO_LARGE를 막는다', async t => {
  const {userData, canon} = make(t);
  const file = canonFile(userData, A.synk_user_id);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, ' '.repeat(Canon.CANON_MAX_BYTES + 2048));

  const realReadFile = fsp.readFile;
  fsp.readFile = async function guardedReadFile(p, ...rest) {
    if (path.resolve(String(p)) === path.resolve(file)) assert.fail('canon.json must not use unbounded fs.readFile');
    return realReadFile.call(this, p, ...rest);
  };
  t.after(() => { fsp.readFile = realReadFile; });

  await assert.rejects(Canon.readCanonFile(userData, A.synk_user_id), {code: 'TOO_LARGE'});
  assert.equal((await canon.snapshot()).code, 'TOO_LARGE');
  assert.equal((await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0})).code, 'TOO_LARGE');

  // fh.stat().size가 0으로 거짓 보고해도 fh.read 루프가 CANON_MAX_BYTES + 1 바이트까지만 읽고 TOO_LARGE로 멈춘다
  fs.writeFileSync(file, 'a'.repeat(Canon.CANON_MAX_BYTES + 128 * 1024));
  const realOpen = fsp.open;
  let totalRead = 0;
  fsp.open = async function patchedOpen(p, ...rest) {
    const fh = await realOpen.call(this, p, ...rest);
    if (path.resolve(String(p)) !== path.resolve(file)) return fh;
    const realStat = fh.stat.bind(fh);
    const realRead = fh.read.bind(fh);
    fh.stat = async () => Object.assign(await realStat(), {size: 0});
    fh.read = async (...args) => {
      const r = await realRead(...args);
      totalRead += r.bytesRead;
      return r;
    };
    return fh;
  };
  t.after(() => { fsp.open = realOpen; });
  await assert.rejects(Canon.readCanonFile(userData, A.synk_user_id), {code: 'TOO_LARGE'});
  fsp.open = realOpen;
  fsp.readFile = realReadFile;
  assert.ok(totalRead <= Canon.CANON_MAX_BYTES + 1, `read ${totalRead} bytes (limit ${Canon.CANON_MAX_BYTES + 1})`);
});

// ───────────── GPT 6.2 Astra xhigh r3 지적 회귀 시험(GC1~GC11) ─────────────

test('R3-GC1: reviveCanon은 4개 섹션 · competitors가 빠진 부분 스냅샷을 거절해 revert가 정본을 지우지 못한다', async t => {
  assert.equal(Canon.reviveCanon({v: 1, version: 1}), null);
  assert.equal(Canon.reviveCanon({v: 1, version: 1, identity: {}, essence: {}, audience: {}}), null, 'taste 누락');
  assert.equal(Canon.reviveCanon({v: 1, version: 1, identity: {}, essence: {}, audience: {}, taste: {}}), null, 'competitors 누락');
  assert.equal(Canon.reviveCanon({v: 1, version: 1, identity: {}, essence: {}, audience: {}, taste: {}, competitors: 'bad'}), null);
  assert.ok(Canon.reviveCanon(Canon.emptyCanon()));

  const {userData, canon} = make(t);
  await canon.save({canon: {identity: {brandName: '달빛', oneLiner: '천연 발효빵 공방'}}, expectedVersion: 0});
  const histDir = path.join(path.dirname(canonFile(userData)), 'history');
  fs.mkdirSync(histDir, {recursive: true});
  const badId = '20261208T010000Z-00000000-0000-4000-8000-000000000001';
  fs.writeFileSync(path.join(histDir, badId + '.json'), JSON.stringify({v: 1, at: Date.now(), canon: {v: 1, version: 1}}));
  assert.equal((await canon.revert({historyId: badId, expectedVersion: 1})).code, 'NOT_FOUND');
  assert.equal((await canon.snapshot()).canon.identity.brandName, '달빛', '부분 이력으로 정본이 비워지지 않는다');

  fs.writeFileSync(canonFile(userData), JSON.stringify({v: 1, version: 1}));
  assert.equal((await canon.snapshot()).code, 'CORRUPT');
});

test('R3-GC2: 계획서 읽기 EACCES는 옛 부서 계획서로 폴백하지 않고 STORAGE를 반환하며 snapshot은 planError로 버틴다', async t => {
  const userData = temp(t);
  seedPlan(userData, A.synk_user_id, 'plan01', {lines: ['업종: 오래된 부서 업종', '대상 고객: 옛 고객'], at: 10});
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['업종: 최신 원클릭 업종', '대상 고객: 새 고객'], at: 99});
  const oneReads = path.resolve(path.join(userData, 'Solio', 'Office', A.synk_user_id, 'features', 'bizplan', 'oneclick', 'reads'));

  // 1) readdir EACCES on oneclick/reads
  const ioReaddirDeny = Object.assign(Object.create(fsp), {
    async readdir(p, ...rest) {
      if (path.resolve(String(p)) === oneReads) throw Object.assign(new Error('denied'), {code: 'EACCES'});
      return fsp.readdir(p, ...rest);
    },
  });
  const {canon: c1} = make(t, {userData, io: ioReaddirDeny});
  await c1.save({canon: {identity: {industry: '기존 정본 업종'}}, expectedVersion: 0});
  const snap1 = await c1.snapshot();
  assert.equal(snap1.ok, true);
  assert.equal(snap1.bizplanAvailable, false);
  assert.equal(snap1.planError, true);
  const imp1 = await c1.importBizplan({mode: 'overwrite', expectedVersion: 1});
  assert.equal(imp1.ok, false);
  assert.equal(imp1.code, 'STORAGE');
  assert.equal((await c1.snapshot()).canon.identity.industry, '기존 정본 업종', '오래된 부서 계획서로 덮어쓰지 않는다');

  // 2) readFile EACCES on oneclick/reads/<id>.json
  const ioFileDeny = Object.assign(Object.create(fsp), {
    async readFile(p, ...rest) {
      if (path.dirname(path.resolve(String(p))) === oneReads) throw Object.assign(new Error('denied'), {code: 'EACCES'});
      return fsp.readFile(p, ...rest);
    },
  });
  const {canon: c2} = make(t, {userData, io: ioFileDeny});
  assert.equal((await c2.importBizplan({mode: 'overwrite', expectedVersion: 1})).code, 'STORAGE');
  assert.equal((await c2.snapshot()).planError, true);
});

test('R3-GC3: guideDraft는 stage를 뺀 모든 편집 칸이 채워지면 AI를 호출하지 않고 즉시 빈 제안을 돌려준다', async t => {
  let calls = 0;
  const llm = {describe: () => ({mode: 'cli'}), async runJson() { calls++; return {ok: true, value: {fields: {'essence.problem': '보강안'}, questions: ['질문 1?', '질문 2?']}}; }};
  const {canon} = make(t, {llm});
  const fullExceptStage = {
    identity: {brandName: '달빛', oneLiner: '새벽 천연 발효빵', industry: '제과 제빵업', stage: ''},
    essence: {problem: '동네 발효빵 부족', solution: '새벽 직송 발효빵', products: '천연 발효 식빵', pricing: '식빵 5000원', differentiators: '무첨가 장기 발효', proof: '단골 고객 30명'},
    audience: {targetCustomers: '동네 직장인', customerPain: '아침 식사 고민', conversionGoal: '정기 구독 신청', channels: '네이버 지도와 인스타그램'},
    taste: {brandMood: '따뜻하고 차분한 공방', voiceTone: '다정한 존댓말', visualKeywords: ['나무', '여백'], avoidStyle: '과한 네온', avoidColors: '형광 핑크', referenceNotes: '종이 질감 선호'},
  };
  await canon.save({canon: fullExceptStage, expectedVersion: 0});
  const res = await canon.guideDraft({expectedVersion: 1});
  assert.equal(res.ok, true);
  assert.equal(calls, 0, 'stage만 비었을 때는 유료 AI 호출을 하지 않는다');
  assert.deepEqual(res.suggestions, []);
  assert.deepEqual(res.fields, {});
  assert.deepEqual(res.questions, []);
  assert.deepEqual(res.notes, []);
  assert.equal(res.count, 0);
  // strengthen은 이미 채워져 있어도 다듬기 위해 AI를 부른다
  assert.equal((await canon.strengthen({section: 'essence', expectedVersion: 1})).ok, true);
  assert.equal(calls, 1);
});

test('R3-GC4: normalizeCanon과 저장 · 브리프는 메모만 있는 경쟁사 줄을 지우지 않는다', async t => {
  const {userData, canon} = make(t);
  const s1 = await canon.save({canon: {competitors: [{name: '', url: '', note: '새벽 배송 강점'}]}, expectedVersion: 0});
  assert.equal(s1.ok, true);
  assert.deepEqual(s1.canon.competitors, [{name: '', url: '', note: '새벽 배송 강점'}]);
  assert.equal(Canon.canonHasAny(s1.canon), true);
  const brief = await Canon.canonicalDesignBrief({userData, member: A.synk_user_id});
  assert.deepEqual(brief.competitors, [{name: '', url: '', note: '새벽 배송 강점'}]);
  // 이름을 지우고 메모만 남겨도 줄이 유지된다
  const s2 = await canon.save({canon: {competitors: [{name: '이웃빵집', url: '', note: '가격 저렴'}]}, expectedVersion: 1});
  const s3 = await canon.save({canon: {competitors: [{name: '', url: '', note: '가격 저렴'}]}, expectedVersion: s2.canon.version});
  assert.deepEqual(s3.canon.competitors, [{name: '', url: '', note: '가격 저렴'}]);
});

test('R3-GC5: 하위 계획서 사실의 sourceSnippet 비밀값과 경쟁사 비밀값 · 비HTTPS 주소를 모두 차단한다', async t => {
  const secret = 'sk-ant-api03-' + 'a'.repeat(40);
  const deptBest = {
    at: 50,
    departmentId: 'plan01',
    snap: {read: {id: 'r1', at: 50, paragraphs: [{text: 'x'}]}},
    profile: {
      version: 1,
      fields: Object.fromEntries(FIELD_NAMES.map(name => [name, [missingFact()]])),
      competitors: [
        {name: makeFact('비밀경쟁사', '비밀경쟁사'), url: makeFact('https://a.example.com', 'https://a.example.com'), comparison: {status: 'known', value: '키 ' + secret, sourceSnippet: '키 ' + secret, confidence: 'high', editable: true}},
        {name: makeFact('비보안경쟁사', '비보안경쟁사'), url: {status: 'known', value: 'http://plain.example.com', sourceSnippet: 'http://plain.example.com', confidence: 'high', editable: true}, comparison: missingFact()},
        {name: makeFact('정상경쟁사', '정상경쟁사'), url: makeFact('https://good.example.com', 'https://good.example.com'), comparison: makeFact('가격 높음', '가격 높음')},
      ],
    },
  };
  deptBest.profile.fields.products = [
    {status: 'known', value: '정상 상품', sourceSnippet: '원문 ' + secret + ' 정상 상품', confidence: 'high', editable: true},
    makeFact('안전 상품', '안전 상품'),
  ];
  const merged = await Canon.resolveMergedPlan({userData: temp(t), member: A.synk_user_id, departmentBest: deptBest});
  assert.deepEqual(merged.fields.products, ['안전 상품']);
  assert.deepEqual(merged.profile.fields.products.map(f => f.value), ['안전 상품']);
  assert.deepEqual(merged.profile.competitors.map(c => c.name.value), ['정상경쟁사']);
});

test('R3-GC6: guardNumbers는 단일 원문 청구에서도 후보의 미확인 시점 · 상태 수식어를 거절한다', () => {
  assert.equal(Canon.guardNumbers('올해 매출 30억원', '작년 매출 30억원'), `올해 매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('누적 매출 30억원', '작년 매출 30억원'), `누적 매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('작년 매출 30억원', '작년 매출 30억원'), '작년 매출 30억원');
  assert.equal(Canon.guardNumbers('매출 30억원', '작년 매출 30억원'), '매출 30억원');
  assert.equal(Canon.guardNumbers('달성 매출 10억원', '목표 매출 10억원'), `달성 매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('예상 매출 10억원', '목표 매출 10억원'), `예상 매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('유료 주문 30건', '무료 주문 30건'), `유료 주문 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('월 매출 30억원', '연 매출 30억원'), `월 매출 ${Canon.CHECK}`);
});

test('R3-GC7: readProposal은 taste.visualKeywords 항목에도 guardNumbers를 적용한다', async t => {
  const {canon} = make(t, {llm: proposalLlm({'taste.visualKeywords': ['따뜻함', '수상 7회 배지', '고객 30명']})});
  await canon.save({canon: {audience: {targetCustomers: '단골 고객 30명'}}, expectedVersion: 0});
  const res = await canon.guideDraft({expectedVersion: 1});
  assert.equal(res.ok, true);
  assert.deepEqual(res.proposal.taste.visualKeywords, ['따뜻함', `수상 ${Canon.CHECK} 배지`, '고객 30명']);
});

test('R3-GC8: canonicalDesignBrief는 [확인 필요]가 섞인 정본 칸을 확정 값으로 쓰지 않고 하위 계획서로 보충한다', async t => {
  const userData = temp(t);
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick', {lines: FULL_PLAN});
  const {canon} = make(t, {userData});
  await canon.save({
    canon: {
      identity: {brandName: '달빛', oneLiner: '누적 매출 [확인 필요]'},
      essence: {pricing: '월 구독료 [확인 필요]'},
      taste: {voiceTone: '말투 [확인 필요]', brandMood: '차분한 분위기\n수상 [확인 필요]회', avoidStyle: '과장 [확인 필요]', avoidColors: '색상 [확인 필요]', referenceNotes: '참고 [확인 필요]'},
    },
    expectedVersion: 0,
  });
  const brief = await Canon.canonicalDesignBrief({userData, member: A.synk_user_id});
  assert.equal(brief.pricing, '월 3만원 구독');
  assert.equal(brief.oneLiner, '퇴근 뒤 한 시간 코칭');
  assert.equal(brief.voiceTone, '다정한 존댓말');
  assert.equal(brief.brandMood, '차분한 분위기');
  assert.equal(brief.avoidStyle, '');
  assert.equal(brief.avoidColors, '');
  assert.equal(brief.referenceNotes, '');
});

test('R3-GC9: importBizplan과 구조화 정본 칸은 항목 안의 쉼표를 쪼개지 않고 그대로 보존한다', async t => {
  const userData = temp(t);
  seedPlan(path.join(userData, 'Solio'), A.synk_user_id, 'oneclick', {
    lines: ['업종: 교육, 컨설팅 서비스', '업종: B2B 코칭', '상품: 교육, 컨설팅 통합 패키지', '상품: 월 19,900원 이용권', '차별점: 빠른 납기, 1:1 전담 관리'],
    at: 20,
  });
  const {canon} = make(t, {userData});
  const imp = await canon.importBizplan({mode: 'overwrite', expectedVersion: 0});
  assert.equal(imp.ok, true, JSON.stringify(imp));
  const brief = await Canon.canonicalDesignBrief({userData, member: A.synk_user_id});
  assert.deepEqual(brief.industry, ['교육, 컨설팅 서비스', 'B2B 코칭']);
  assert.deepEqual(brief.products, ['교육, 컨설팅 통합 패키지', '월 19,900원 이용권']);
  assert.deepEqual(brief.differentiators, ['빠른 납기, 1:1 전담 관리']);
});

test('R3-GC10: canonicalDesignBrief는 canon.json을 한 번만 읽어 원자 스냅샷을 유지한다', async t => {
  const userData = temp(t);
  const member = A.synk_user_id;
  const file = canonFile(userData, member);
  const {canon} = make(t, {userData});
  let canonOpens = 0;
  const realOpen = fsp.open;
  fsp.open = async function countedOpen(p, ...rest) {
    if (path.resolve(String(p)) === path.resolve(file)) canonOpens++;
    return realOpen.call(this, p, ...rest);
  };
  t.after(() => { fsp.open = realOpen; });

  // 1) canon.json이 없는 상태(merged === null)에서 도중에 v1이 써져도 재읽기하지 않는다
  const v1Doc = {...Canon.emptyCanon(), version: 1, updatedAt: 1000};
  v1Doc.identity.brandName = '별빛';
  v1Doc.essence.products = '바게트';
  let wrote = false;
  const racingIo1 = Object.assign(Object.create(fsp), {
    async readdir(p, ...rest) {
      if (!wrote) {
        wrote = true;
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, JSON.stringify(v1Doc));
      }
      return fsp.readdir(p, ...rest);
    },
  });
  const b0 = await Canon.canonicalDesignBrief({userData, member, io: racingIo1});
  assert.equal(canonOpens, 1, 'ENOENT 경로에서도 canon.json은 한 번만 읽어야 한다');
  assert.equal(b0.version, 0);
  assert.equal(b0.canonReady, false);
  assert.equal(b0.brandName, '');
  assert.deepEqual(b0.products, []);

  // 2) v1을 읽은 뒤 도중에 v2로 덮여도 v1 스냅샷으로 일관되게 반환한다
  canonOpens = 0;
  const v2Doc = structuredClone(v1Doc);
  v2Doc.version = 2;
  v2Doc.identity.brandName = '달빛';
  v2Doc.essence.products = '식빵';
  let swapped = false;
  const racingIo2 = Object.assign(Object.create(fsp), {
    async readdir(p, ...rest) {
      if (!swapped) {
        swapped = true;
        fs.writeFileSync(file, JSON.stringify(v2Doc));
      }
      return fsp.readdir(p, ...rest);
    },
  });
  const b1 = await Canon.canonicalDesignBrief({userData, member, io: racingIo2});
  fsp.open = realOpen;
  assert.equal(canonOpens, 1, 'canon.json은 한 번만 읽어야 한다');
  assert.equal(b1.version, 1);
  assert.equal(b1.brandName, '별빛');
  assert.deepEqual(b1.products, ['바게트']);
  assert.ok(canon);
});

test('R3-GC11: snapshot은 회원별 실시간 running과 lastError를 보고하고, 다음 동작 · 성공 · 로그아웃 · 계정 전환에 비운다', async t => {
  let release;
  const gate = new Promise(r => { release = r; });
  let mode = 'hang';
  const llm = {
    describe: () => ({mode: 'cli'}),
    async runJson() {
      if (mode === 'hang') { await gate; return {ok: false, code: 'AI'}; }
      return {ok: true, value: {fields: {'essence.problem': '새벽 빵 부족'}, questions: ['하나는?', '둘은?']}};
    },
  };
  const {auth, canon} = make(t, {llm});
  const pending = canon.guideDraft({expectedVersion: 0});
  await new Promise(r => setImmediate(r));
  assert.equal((await canon.snapshot()).running, true);
  // 다른 회원은 A의 running 상태를 보지 않는다
  auth.as(B, 1);
  assert.equal((await canon.snapshot()).running, false);
  auth.as(A, 1);
  assert.equal((await canon.snapshot()).running, true);
  release();
  assert.equal((await pending).code, 'AI');
  const afterFail = await canon.snapshot();
  assert.equal(afterFail.running, false);
  assert.equal(afterFail.lastError, 'AI');

  // 성공 동작이면 lastError 비움
  mode = 'ok';
  assert.equal((await canon.guideDraft({expectedVersion: 0})).ok, true);
  assert.equal((await canon.snapshot()).lastError, null);

  // 오류 기록 후 accountChanged · 로그아웃 · 계정 전환에서도 비움
  const {auth: auth2, canon: c2} = make(t); // no llm -> NO_AI
  assert.equal((await c2.guideDraft({expectedVersion: 0})).code, 'NO_AI');
  assert.equal((await c2.snapshot()).lastError, 'NO_AI');
  c2.accountChanged();
  assert.equal((await c2.snapshot()).lastError, null);
  assert.equal((await c2.guideDraft({expectedVersion: 0})).code, 'NO_AI');
  assert.equal((await c2.snapshot()).lastError, 'NO_AI');
  auth2.as(B, 2);
  assert.equal((await c2.snapshot()).lastError, null);
  auth2.as(A, 1);
  assert.equal((await c2.snapshot()).lastError, null);
});

// ───────────── R4 검수 지적 회귀 시험(GA1, GB1~GB13, Carbon-B1~B2) ─────────────

const {validateProfile} = require('../src/bizplan-profile-schema.cjs');
const {createEstimateDraft} = require('../src/bizplan-room-adapters.cjs');

test('R4-1 (GA1, GB1~GB4, GB12): 세션 도장 · 동의 대기 임시 파일 · history 경계 · 기준 마스킹 · 교체 직전 체크포인트 · 긴 URL 제외', async t => {
  // GA1: sessionStamp 발급과 변이 액션 검증
  const {userData, auth, canon} = make(t, {llm: proposalLlm({'essence.problem': '문제'})});
  const s0 = await canon.snapshot();
  assert.equal(s0.sessionStamp, DC.sessionStampOf({subjectHash: memberSubjectHash(A.synk_user_id), generation: 1}));
  for (const call of [
    () => canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0, sessionStamp: 'stale'}),
    () => canon.importBizplan({expectedVersion: 0, sessionStamp: 'stale'}),
    () => canon.guideDraft({expectedVersion: 0, sessionStamp: 'stale'}),
    () => canon.strengthen({section: 'essence', expectedVersion: 0, sessionStamp: 'stale'}),
    () => canon.revert({historyId: '20261208T010000Z-00000000-0000-4000-8000-000000000001', expectedVersion: 0, sessionStamp: 'stale'}),
  ]) assert.equal((await call()).code, 'AUTH_CHANGED');
  assert.equal((await canon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0, sessionStamp: s0.sessionStamp})).ok, true);

  // GB1: ask:'consent'면 임시 파일을 살려 두고, 다음 호출이나 계정 전환 때 정리
  const consentPaths = [];
  let askConsent = true;
  const {canon: cConsent} = make(t, {bizplanPlace: async (_a, paths) => { consentPaths.push(paths[0]); return askConsent ? {ok: true, ask: 'consent'} : {ok: true}; }});
  await cConsent.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  assert.deepEqual(await cConsent.sendToBizplan(), {ok: true, ask: 'consent'});
  assert.equal(fs.existsSync(consentPaths[0]), true, '동의 대기 중에는 임시 파일을 유지한다');
  askConsent = false;
  assert.equal((await cConsent.sendToBizplan()).ok, true);
  assert.equal(fs.existsSync(consentPaths[0]), false, '다음 전송 뒤 이전 대기 파일 정리');
  assert.equal(fs.existsSync(consentPaths[1]), true, '비동기 심사 시작 반환 뒤에도 최신 파일 유지');
  askConsent = true;
  await cConsent.sendToBizplan();
  assert.equal(fs.existsSync(consentPaths[1]), false);
  assert.equal(fs.existsSync(consentPaths[2]), true);
  cConsent.accountChanged();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(fs.existsSync(consentPaths[2]), false, 'accountChanged 때 대기 파일 정리');

  // GB2: history 디렉터리가 다른 회원 이력 정션이면 snapshot · revert 모두 SYMLINK_FORBIDDEN
  await canon.save({canon: {identity: {brandName: '햇빛'}}, expectedVersion: 1});
  const aHistId = (await canon.snapshot()).history[0].id;
  const aHistDir = path.join(path.dirname(canonFile(userData, A.synk_user_id)), 'history');
  const bMemberDir = path.dirname(canonFile(userData, B.synk_user_id));
  fs.mkdirSync(bMemberDir, {recursive: true});
  fs.symlinkSync(aHistDir, path.join(bMemberDir, 'history'), 'junction');
  auth.as(B, 2);
  assert.equal((await canon.snapshot()).code, 'SYMLINK_FORBIDDEN');
  assert.equal((await canon.revert({historyId: aHistId, expectedVersion: 0})).code, 'SYMLINK_FORBIDDEN');
  assert.equal(fs.existsSync(canonFile(userData, B.synk_user_id)), false);

  // GB3: 심사 기준의 전화번호 마스킹 후 strengthen 프롬프트 전송
  const ud3 = temp(t), prompts = [];
  seedPlan(path.join(ud3, 'Solio'), A.synk_user_id, 'oneclick', {at: 10});
  const oneDir = createFeatureStore(path.join(ud3, 'Solio')).dir(A.synk_user_id, 'bizplan', 'oneclick');
  const readId = fs.readdirSync(path.join(oneDir, 'reads'))[0].slice(0, -5);
  fs.mkdirSync(path.join(oneDir, 'scores'), {recursive: true});
  const scId = '20261208T010000Z-00000000-0000-4000-8000-000000000010';
  fs.writeFileSync(path.join(oneDir, 'scores', scId + '.json'), JSON.stringify({id: scId, readId, at: 11, kind: 'first', status: 'ok', scale: 'mark3-rubric',
    criteria: ['담당자 010-1234-5678 연락 확인'], rubric: [{crit: '담당자 010-1234-5678 연락 확인'}],
    judges: [{id: 'j1', name: '심사위원', provider: 'claude', status: 'ok', scores: [{crit: '담당자 010-1234-5678 연락 확인', score: 1}]}]}));
  const {canon: c3} = make(t, {userData: ud3, llm: proposalLlm({'essence.problem': '문제 정리'}, prompts)});
  const st3 = await c3.strengthen({section: 'essence', expectedVersion: 0});
  assert.equal(st3.ok, true);
  assert.doesNotMatch(prompts[0], /010-1234-5678/);
  assert.match(prompts[0], /\[가림\]/);

  // GB4: 임시 파일 sync 뒤 renameSync 직전 로그아웃하면 canon.json 미반영 + AUTH_CHANGED
  const {userData: ud4, auth: auth4, canon: c4} = make(t);
  await c4.save({canon: {identity: {brandName: '원본'}}, expectedVersion: 0});
  const realOpen = fsp.open;
  fsp.open = async function patchedOpen(p, ...rest) {
    const fh = await realOpen.call(this, p, ...rest);
    if (String(p).includes('.canon.json.') && String(p).endsWith('.tmp')) {
      const realSync = fh.sync.bind(fh);
      fh.sync = async () => { await realSync(); auth4.as(null); };
    }
    return fh;
  };
  t.after(() => { fsp.open = realOpen; });
  const r4 = await c4.save({canon: {identity: {brandName: '로그아웃뒤수정'}}, expectedVersion: 1});
  fsp.open = realOpen;
  assert.equal(r4.code, 'AUTH_CHANGED');
  auth4.as(A, 2);
  assert.equal((await c4.snapshot()).canon.identity.brandName, '원본');
  assert.equal(fs.readdirSync(path.dirname(canonFile(ud4))).some(n => n.endsWith('.tmp')), false);

  // GB12: 520자 유효 HTTPS 경쟁사 주소는 제외 안내만 남기고 나머지 필드는 정상 가져오기
  const ud12 = temp(t);
  const longUrl = 'https://rival.example.com/' + 'a'.repeat(500);
  assert.ok(longUrl.length > 512);
  seedPlan(path.join(ud12, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['상품: 정기 배송', `경쟁사: 배움상점 ${longUrl}`], at: 20});
  const {canon: c12} = make(t, {userData: ud12});
  const imp12 = await c12.importBizplan({mode: 'overwrite', expectedVersion: 0});
  assert.equal(imp12.ok, true, JSON.stringify(imp12));
  assert.equal(imp12.canon.essence.products, '정기 배송');
  assert.deepEqual(imp12.canon.competitors, [{name: '배움상점', url: '', note: ''}]);
  assert.match(imp12.warnings?.[0] || '', /512자/);
});

test('R4-2 (GB5~GB11, GB13, Carbon-B1~B2): 가격 연결 보존 · 실패/변경 읽기 건너뛰기 · 숫자 가드 · 필드별 출처 · 절 단위 미확정 정리', async t => {
  // GB5: 동일 단가라도 appliesTo · rowTerms가 다르면 구조화 프로필에 모두 보존
  const p1 = {...makeFact('30,000원', '상담 | 30,000원'), appliesTo: makeFact('상담', '상담 | 30,000원')};
  const p2 = {...makeFact('30,000원', '교재 | 30,000원'), appliesTo: makeFact('교재', '교재 | 30,000원')};
  const dept5 = {at: 10, departmentId: 'plan01', snap: {read: {id: 'r1', at: 10, paragraphs: [{text: 'x'}]}},
    profile: {version: 1, fields: {...Object.fromEntries(FIELD_NAMES.map(n => [n, [missingFact()]])), pricing: [p1, p2], products: [makeFact('상담', '상담'), makeFact('교재', '교재')]}, competitors: []}};
  const m5 = await Canon.resolveMergedPlan({userData: temp(t), member: A.synk_user_id, departmentBest: dept5});
  assert.equal(m5.profile.fields.pricing.length, 2);
  assert.deepEqual(m5.profile.fields.pricing.map(f => f.appliesTo?.value), ['상담', '교재']);
  assert.equal(validateProfile(m5.profile), true);

  // GB6: 가격 가져오기 시 상품명 · 조건 보존 및 병합 프로필 appliesTo · rowTerms 복원
  const ud6 = temp(t);
  seedPlan(path.join(ud6, 'Solio'), A.synk_user_id, 'oneclick', {
    lines: ['| 상품 | 가격 | 조건 |', '| --- | --- | --- |', '| 교재 | 1만원 | 배송비 별도 |', '| 강의 | 3만원 | 녹화본 제공 |'], at: 20,
  });
  const {canon: c6} = make(t, {userData: ud6});
  const imp6 = await c6.importBizplan({mode: 'overwrite', expectedVersion: 0});
  assert.equal(imp6.ok, true, JSON.stringify(imp6));
  assert.match(imp6.canon.essence.pricing, /교재: 1만원 \(배송비 별도\)/);
  assert.match(imp6.canon.essence.pricing, /강의: 3만원 \(녹화본 제공\)/);
  const m6 = await Canon.resolveMergedPlan({userData: ud6, member: A.synk_user_id});
  assert.equal(validateProfile(m6.profile), true);
  assert.deepEqual(m6.profile.fields.pricing.map(f => [f.appliesTo?.value, f.value, f.rowTerms?.value]), [['교재', '1만원', '배송비 별도'], ['강의', '3만원', '녹화본 제공']]);
  assert.equal(createEstimateDraft(m6.profile, {current: {products: '강의'}}).defaults.pricing, '3만원');

  // GB7: 실패 기록이 최신이어도 같은 폴더의 이전 성공 기록을 선택(원클릭 · 부서 모두)
  const ud7 = temp(t);
  seedPlan(path.join(ud7, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['업종: 원클릭 교육'], at: 1});
  const oneReads7 = path.join(createFeatureStore(path.join(ud7, 'Solio')).dir(A.synk_user_id, 'bizplan', 'oneclick'), 'reads');
  fs.writeFileSync(path.join(oneReads7, '20261204T000000Z-00000000-0000-4000-8000-000000000099.json'),
    JSON.stringify({id: '20261204T000000Z-00000000-0000-4000-8000-000000000099', at: 99, status: 'failed', paragraphs: [], notes: []}));
  assert.deepEqual((await Canon.resolveMergedPlan({userData: ud7, member: A.synk_user_id})).fields.industry, ['원클릭 교육']);
  const ud7b = temp(t);
  seedPlan(ud7b, A.synk_user_id, 'plan01', {lines: ['업종: 부서 디자인'], at: 1});
  const depReads7 = path.join(createFeatureStore(ud7b).dir(A.synk_user_id, 'bizplan', 'plan01'), 'reads');
  fs.writeFileSync(path.join(depReads7, '20261204T000000Z-00000000-0000-4000-8000-000000000098.json'),
    JSON.stringify({id: '20261204T000000Z-00000000-0000-4000-8000-000000000098', at: 98, status: 'failed', paragraphs: [], notes: []}));
  assert.deepEqual((await Canon.resolveMergedPlan({userData: ud7b, member: A.synk_user_id})).fields.industry, ['부서 디자인']);

  // GB8: 원본이 바뀐 최신 원클릭 심사본을 건너뛰고 유효한 부서 심사본을 가져온다
  const ud8 = temp(t);
  seedPlan(path.join(ud8, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['상품: 옛 원클릭'], at: 9});
  fs.writeFileSync(path.join(ud8, 'Solio', 'plan-oneclick.md'), '변경된 원본 내용\n');
  seedPlan(ud8, A.synk_user_id, 'plan01', {lines: ['상품: 정기 배송'], at: 2});
  const {canon: c8} = make(t, {userData: ud8});
  const imp8 = await c8.importBizplan({mode: 'fill-empty', expectedVersion: 0});
  assert.equal(imp8.ok, true);
  assert.equal(imp8.canon.essence.products, '정기 배송');
  assert.equal(imp8.imported.source, 'department');

  // GB9 · GB10 · Carbon-B1: 숫자 가드(부호 · 목표/달성 · 한글 수사/전각 · 약어/식별자 경계 · 앞뒤 인접 지표)
  assert.equal(Canon.guardNumbers('매출 500만원 달성', '목표 매출 500만원'), `매출 ${Canon.CHECK} 달성`);
  assert.equal(Canon.guardNumbers('매출 500만원', '목표 매출 500만원'), `매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('연간 영업이익 500만원', '연간 영업이익 -500만원'), `연간 영업이익 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('연간 영업이익 -500만원', '연간 영업이익 -500만원'), '연간 영업이익 -500만원');
  assert.equal(Canon.guardNumbers('지난해 매출 삼천만원, 연 매출 백억원, 가입자 오십만명, 매출 ５００만원', ''),
    `지난해 매출 ${Canon.CHECK}, 연 매출 ${Canon.CHECK}, 가입자 ${Canon.CHECK}, 매출 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('중소기업을 위한 B2B SaaS, Web3, HTML5, 3D, 클래스101입니다', '업종: B2B SaaS'),
    '중소기업을 위한 B2B SaaS, Web3, HTML5, 3D, 클래스101입니다');
  assert.equal(Canon.guardNumbers('중소기업을 위한 클라우드 365입니다', '클라우드 365'), '중소기업을 위한 클라우드 365입니다');
  assert.equal(Canon.guardNumbers('기본 요금제는 월 구독료 29,000원입니다', '월 구독료 29,000원'), '기본 요금제는 월 구독료 29,000원입니다');
  assert.equal(Canon.guardNumbers('유료 고객 30명을 확보했습니다', '30명의 유료 고객'), '유료 고객 30명을 확보했습니다');
  assert.equal(Canon.guardNumbers('30명 규모의 전담 팀', '30명의 유료 고객'), `${Canon.CHECK} 규모의 전담 팀`);
  assert.equal(Canon.guardNumbers('가격 구조와 조건을 정리했습니다', ''), '가격 구조와 조건을 정리했습니다');

  // GB11: 수동 입력과 가져온 사실의 쉼표 분리 경계를 필드별로 유지
  const ud11 = temp(t);
  seedPlan(path.join(ud11, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['가격: 월 3만원'], at: 5});
  const {canon: c11} = make(t, {userData: ud11});
  await c11.save({canon: {identity: {industry: '교육, 디자인'}, essence: {products: '무료 체험, 유료 구독'}}, expectedVersion: 0});
  assert.deepEqual((await Canon.canonicalDesignBrief({userData: ud11, member: A.synk_user_id})).products, ['무료 체험', '유료 구독']);
  assert.equal((await c11.importBizplan({mode: 'fill-empty', expectedVersion: 1})).ok, true);
  const b11 = await Canon.canonicalDesignBrief({userData: ud11, member: A.synk_user_id});
  assert.deepEqual(b11.industry, ['교육', '디자인'], '다른 칸을 가져와도 수동 업종 분리가 바뀌지 않는다');
  assert.deepEqual(b11.products, ['무료 체험', '유료 구독']);

  // GB13 · Carbon-B2: [확인 필요]만 든 절은 미완성 · 초안 대상, 같은 줄의 확정 문장 · 절은 보존
  const ud13 = temp(t);
  seedPlan(path.join(ud13, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['상품: 옛 원클릭 상품', '가격: 옛 가격 9만원'], at: 5});
  const {canon: c13} = make(t, {userData: ud13, llm: proposalLlm({'essence.proof': '단골 고객 확보'})});
  await c13.save({canon: {essence: {
    proof: `고객 수 ${Canon.CHECK}명입니다.`,
    products: `소상공인 세무 자동화 SaaS입니다. 부가 옵션은 ${Canon.CHECK}입니다.`,
    pricing: `기본 무료, 유료 단가는 월 ${Canon.CHECK}`,
  }}, expectedVersion: 0});
  const snap13 = await c13.snapshot();
  assert.ok(snap13.readiness.missingFields.some(m => m.field === 'proof'), '미확정 절만 있으면 미완성');
  assert.equal(Canon.hasAnyValue(`고객 수 ${Canon.CHECK}명입니다.`), false);
  assert.equal((await c13.guideDraft({expectedVersion: 1})).proposal.essence?.proof, '단골 고객 확보');
  const b13 = await Canon.canonicalDesignBrief({userData: ud13, member: A.synk_user_id});
  assert.deepEqual(b13.products, ['소상공인 세무 자동화 SaaS입니다.'], '같은 줄의 확정 문장 보존(옛 심사본으로 덮이지 않음)');
  assert.equal(b13.pricing, '기본 무료');
  assert.equal(b13.proof, '');
});

// ───────────── R5 델타 검수 지적 회귀 시험(11건: Q1/GA18, Q2/GA19, Q4/Q51, Q24/GA27, Q29/GA28, Q31/GA29, Q32/GA30, Q33/GA31+GA7, Q34/GA32, GA9, GA8) ─────────────

test('R5 (11 P1s): 다중 숫자 절 · 공백 없는 마침표 · 절단 전 마스킹 · 비동기 임시 파일 만료 정리 · 중첩 괄호 · stat 누락 · 한글 부호 · 한글 수사 경계 · 레거시 imported · 목표+달성 · 반의어', async t => {
  // Q1/GA18, Q32/GA30, Q33/GA31+GA7, GA9, GA8 (guardNumbers)
  assert.equal(Canon.guardNumbers('유료 고객 30명을 확보했습니다', '30명의 유료 고객 중 5명이 재구매했다'), '유료 고객 30명을 확보했습니다');
  assert.equal(Canon.guardNumbers('연간 영업이익 500만원', '연간 영업이익-500만원'), `연간 영업이익 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('전담 상담사 세 명입니다', ''), `전담 상담사 ${Canon.CHECK}입니다`);
  assert.equal(Canon.guardNumbers('지난해 매출 삼억을 달성했다', ''), `지난해 매출 ${Canon.CHECK}을 달성했다`);
  assert.equal(Canon.guardNumbers('지난해 매출 오천만을 기록했다', ''), `지난해 매출 ${Canon.CHECK}을 기록했다`);
  assert.equal(Canon.guardNumbers('만년필을 판매합니다', ''), '만년필을 판매합니다');
  assert.equal(Canon.guardNumbers('백화점 천국 천재 일상 이유 삼촌 사건 오후 육성 칠판 팔다리 구름 십자가', ''), '백화점 천국 천재 일상 이유 삼촌 사건 오후 육성 칠판 팔다리 구름 십자가');
  assert.equal(Canon.guardNumbers('목표 매출 500만원 달성', '목표 매출 500만원 달성'), '목표 매출 500만원 달성');
  assert.equal(Canon.guardNumbers('월간 활성 고객 30명', '월간 비활성 고객 30명'), `월간 활성 고객 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('월간 고객 30명', '월간 비활성 고객 30명'), `월간 고객 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('매출 20% 증가', '매출 20% 감소'), `매출 ${Canon.CHECK} 증가`);
  assert.equal(Canon.guardNumbers('신규 고객 30명', '기존 고객 30명'), `신규 고객 ${Canon.CHECK}`);
  assert.equal(Canon.guardNumbers('순이익 500만원', '순손실 500만원'), `순이익 ${Canon.CHECK}`);

  // Q2/GA19: 공백 없는 마침표 문장 분리(소수점 · 도메인 · URL은 보존)
  assert.deepEqual(Canon.canonFieldList('교육 과정입니다.가격은 [확인 필요]입니다.', {splitComma: false}), ['교육 과정입니다.']);
  assert.deepEqual(Canon.canonFieldList('가격은 1.5만원입니다.옵션은 [확인 필요].', {splitComma: false}), ['가격은 1.5만원입니다.']);
  assert.deepEqual(Canon.canonFieldList('Node.js와 https://a.example.com/x?q=1 입니다.옵션은 [확인 필요].', {splitComma: false}), ['Node.js와 https://a.example.com/x?q=1 입니다.']);

  // Q4/Q51: 길이 상한 경계를 넘는 전화번호 · 이메일은 자르기 전에 마스킹
  const nPhone = Canon.normalizeCanon({identity: {brandName: '가'.repeat(70) + ' 010-1234-5678'}});
  assert.doesNotMatch(nPhone.identity.brandName, /010|1234/);
  const nEmail = Canon.normalizeCanon({identity: {brandName: '가'.repeat(70) + ' hong.gildong@company.example.com'}});
  assert.doesNotMatch(nEmail.identity.brandName, /hong|gildong/);
  const nEdge = Canon.normalizeCanon({identity: {brandName: '가'.repeat(78) + ' 010-1234-5678'}});
  assert.doesNotMatch(nEdge.identity.brandName, /010|\[(?:가림?)?$/);

  // Q24/GA27: 성공 반환({ok:true})에도 임시 파일 유지 + 재시작 뒤 10분 지난 오래된 임시 파일 만료 정리
  const placed = [];
  const {userData: ud24, canon: c24} = make(t, {bizplanPlace: async (_a, paths) => { placed.push(paths[0]); return {ok: true}; }});
  await c24.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0});
  const staleExport = path.join(path.dirname(canonFile(ud24)), 'export-for-review-00000000-0000-4000-8000-0000000000aa.md');
  fs.writeFileSync(staleExport, '# old\n');
  const oldTime = new Date(Date.now() - 15 * 60_000);
  fs.utimesSync(staleExport, oldTime, oldTime);
  assert.equal((await c24.sendToBizplan()).ok, true);
  assert.equal(fs.existsSync(placed[0]), true, '비동기 심사 중 최신 파일 유지');
  assert.equal(fs.existsSync(staleExport), false, '10분 초과 만료 임시 파일 자동 정리');

  // Q29/GA28: 가격 조건 중첩 괄호 보존 및 appliesTo · rowTerms 복원
  const ud29 = temp(t);
  const {canon: c29} = make(t, {userData: ud29});
  await c29.save({canon: {essence: {products: '교재', pricing: '교재: 1만원 (배송비 별도(제주 제외))'}}, expectedVersion: 0});
  const m29 = await Canon.resolveMergedPlan({userData: ud29, member: A.synk_user_id});
  assert.equal(validateProfile(m29.profile), true);
  assert.equal(m29.profile.fields.pricing[0].value, '1만원');
  assert.equal(m29.profile.fields.pricing[0].appliesTo?.value, '교재');
  assert.equal(m29.profile.fields.pricing[0].rowTerms?.value, '배송비 별도(제주 제외)');

  // Q31/GA29: 이전 읽기 후보에 rec.plan.stat이 없거나 원본 파일이 없으면 유효 후보로 삼지 않는다
  const ud31 = temp(t);
  seedPlan(path.join(ud31, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['상품: 옛 원클릭'], at: 1});
  const oneReads31 = path.join(createFeatureStore(path.join(ud31, 'Solio')).dir(A.synk_user_id, 'bizplan', 'oneclick'), 'reads');
  const oldRecPath = path.join(oneReads31, fs.readdirSync(oneReads31)[0]);
  const oldRec = JSON.parse(fs.readFileSync(oldRecPath, 'utf8'));
  delete oldRec.plan.stat;
  fs.writeFileSync(oldRecPath, JSON.stringify(oldRec));
  fs.rmSync(path.join(ud31, 'Solio', 'plan-oneclick.md'));
  fs.writeFileSync(path.join(oneReads31, '20261204T000000Z-00000000-0000-4000-8000-000000000099.json'),
    JSON.stringify({id: '20261204T000000Z-00000000-0000-4000-8000-000000000099', at: 99, status: 'failed', paragraphs: [], notes: []}));
  seedPlan(ud31, A.synk_user_id, 'plan01', {lines: ['상품: 유효 부서 상품'], at: 2});
  const {canon: c31} = make(t, {userData: ud31});
  const imp31 = await c31.importBizplan({mode: 'fill-empty', expectedVersion: 0});
  assert.equal(imp31.ok, true);
  assert.equal(imp31.canon.essence.products, '유효 부서 상품');
  assert.equal(imp31.imported.source, 'department');

  // Q34/GA32: importedFields 없는 기존 v1 imported 정본에서도 수동 업종 '교육, 디자인'을 두 항목으로 분리
  const legacy = Canon.reviveCanon({...Canon.emptyCanon(), version: 2, source: {kind: 'imported', bizplanReadId: 'r1', importedAt: 100},
    identity: {...Canon.emptyCanon().identity, industry: '교육, 디자인'}});
  assert.deepEqual(legacy.source.importedFields, []);
  assert.deepEqual(Canon.canonPlanFields(legacy).industry, ['교육', '디자인']);
});

// ───────────── R6 Wave2 핵심 P1 회귀 시험(C1, C2, C3, GC1, GC5, GC6, GC7, GC9, GC10) ─────────────

test('R6-Wave2 (C1~C3, GC1, GC5~GC7, GC9~GC10): 숫자문맥/다중점, 브랜드 폴백, 경쟁사 URL 검증, 필수 sessionStamp, [가림] 공란, 가격표시/조건, 질문메모 가드, 메모경쟁사 폴백', async t => {
  // C1: 칸 라벨 문맥, 후행 단위/명사 + 선행 수식어, 다중 점 토큰, 부동소수점 배율
  const c1Doc = Canon.emptyCanon();
  c1Doc.essence.pricing = '29,000원\n월 29,000원';
  c1Doc.audience.targetCustomers = '30대 직장인';
  c1Doc.essence.solution = '하루 5분 만에 완료';
  c1Doc.essence.proof = '출시일 2026.03.15, 버전 2.0.1, 매출 1.1억원';
  const c1Src = Canon.canonUserText(c1Doc);
  assert.equal(Canon.guardNumbers('기본 가격은 29,000원입니다', c1Src), '기본 가격은 29,000원입니다');
  assert.equal(Canon.guardNumbers('월 구독료 29,000원입니다', c1Src), '월 구독료 29,000원입니다');
  assert.equal(Canon.guardNumbers('매출 29,000원입니다', c1Src), `매출 ${Canon.CHECK}입니다`);
  assert.equal(Canon.guardNumbers('바쁜 30대 직장인', c1Src), '바쁜 30대 직장인');
  assert.equal(Canon.guardNumbers('단 5분 만에 완료', c1Src), '단 5분 만에 완료');
  assert.equal(Canon.guardNumbers('출시일 2026.03.15, 버전 2.0.1, 매출 11,000만원', c1Src), '출시일 2026.03.15, 버전 2.0.1, 매출 11,000만원');
  assert.equal(Canon.guardNumbers('출시일 2026.04.01', c1Src), `출시일 ${Canon.CHECK}`);

  // C2: brandName이 비고 oneLiner나 brandMood만 있을 때 하위 심사본 title로 브랜드 이름 보충
  const ud2 = temp(t);
  seedPlan(path.join(ud2, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['제목: 솔리오 커피', '업종: 카페'], at: 10});
  const {canon: c2} = make(t, {userData: ud2});
  await c2.save({canon: {identity: {oneLiner: '새벽 로스팅 원두'}}, expectedVersion: 0});
  const m2 = await Canon.resolveMergedPlan({userData: ud2, member: A.synk_user_id});
  assert.deepEqual(m2.fields.title, ['솔리오 커피', '새벽 로스팅 원두']);
  const b2 = await Canon.canonicalDesignBrief({userData: ud2, member: A.synk_user_id});
  assert.equal(b2.brandName, '솔리오 커피');
  assert.equal(b2.oneLiner, '새벽 로스팅 원두');

  // C3: 경쟁사 URL 공백 허용, PII 및 비밀값 URL 차단(저장 · 브리프 · 마크다운)
  const {canon: c3} = make(t);
  assert.equal((await c3.save({canon: {competitors: [{name: '이웃상점', url: '   ', note: ''}]}, expectedVersion: 0})).ok, true);
  assert.equal((await c3.save({canon: {competitors: [{name: 'x', url: 'https://rival.example.com/shop/010-1234-5678'}]}, expectedVersion: 1})).code, 'URL');
  assert.equal((await c3.save({canon: {competitors: [{name: 'x', url: 'https://rival.example.com/shop?k=sk-ant-api03-' + 'a'.repeat(40)}]}, expectedVersion: 1})).code, 'SECRET_DETECTED');
  assert.doesNotMatch(Canon.canonToMarkdown({...Canon.emptyCanon(), competitors: [{name: 'x', url: 'https://rival.example.com/shop?k=sk-ant-api03-' + 'a'.repeat(40), note: ''}]}), /sk-ant/);

  // GC1: sessionStamp 생략 시 모든 변경 · 실행 동작은 AUTH_CHANGED 거절
  const {rawCanon} = make(t, {llm: proposalLlm({'essence.problem': '문제'}), bizplanPlace: async () => ({ok: true})});
  for (const call of [
    () => rawCanon.save({canon: {identity: {brandName: '달빛'}}, expectedVersion: 0}),
    () => rawCanon.importBizplan({expectedVersion: 0}),
    () => rawCanon.guideDraft({expectedVersion: 0}),
    () => rawCanon.strengthen({section: 'essence', expectedVersion: 0}),
    () => rawCanon.revert({historyId: '20261208T010000Z-00000000-0000-4000-8000-000000000001', expectedVersion: 0}),
    () => rawCanon.sendToBizplan(),
  ]) assert.equal((await call()).code, 'AUTH_CHANGED');

  // GC5: 전화번호만 입력해 [가림]만 남은 칸은 완성도 0점 처리 및 하위 심사본으로 보충
  const ud5 = temp(t);
  seedPlan(ud5, A.synk_user_id, 'plan01', {lines: ['대상 고객: 초기 창업자'], at: 10});
  const {canon: c5} = make(t, {userData: ud5});
  const s5 = await c5.save({canon: {audience: {targetCustomers: '010-1234-5678'}}, expectedVersion: 0});
  assert.equal(s5.readiness.axes.audience.score, 0);
  const m5 = await Canon.resolveMergedPlan({userData: ud5, member: A.synk_user_id});
  assert.deepEqual(m5.fields.targetCustomers, ['초기 창업자']);
  assert.equal(m5.profile.fields.targetCustomers[0].value, '초기 창업자');

  // GC6 · GC7: 브리프 가격에 상품명/조건 보존 + 상품명 없는 공통 요금의 조건 보존
  const ud6 = temp(t);
  seedPlan(path.join(ud6, 'Solio'), A.synk_user_id, 'oneclick', {
    lines: ['| 상품 | 가격 | 조건 |', '| --- | --- | --- |', '| 기본반 | 5만원 | 월 |', '| 체험반 | 5만원 | 회당 |'], at: 20,
  });
  const b6 = await Canon.canonicalDesignBrief({userData: ud6, member: A.synk_user_id});
  assert.match(b6.pricing, /기본반: 5만원 \(월\)/);
  assert.match(b6.pricing, /체험반: 5만원 \(회당\)/);
  const ud7 = temp(t);
  seedPlan(path.join(ud7, 'Solio'), A.synk_user_id, 'oneclick', {
    lines: ['| 가격 | 조건 |', '| --- | --- |', '| 5만원 | 월 단위 |', '| 5만원 | 회당 |'], at: 20,
  });
  const {canon: c7} = make(t, {userData: ud7});
  const imp7 = await c7.importBizplan({mode: 'overwrite', expectedVersion: 0});
  assert.equal(imp7.ok, true, JSON.stringify(imp7));
  assert.equal(imp7.canon.essence.pricing, '5만원 (월 단위)\n5만원 (회당)');

  // GC9: readProposal 질문과 메모에도 개인정보 가림 및 숫자 검증 적용
  const {canon: c9} = make(t, {llm: {describe: () => ({mode: 'cli'}), async runJson() {
    return {ok: true, provider: 'claude', value: {fields: {'essence.problem': '문제 정리'},
      questions: ['담당자 010-1234-5678 연락과 올해 매출 8억원이 맞나요?', '주력 상품은 무엇인가요?'],
      notes: ['올해 매출은 8억원입니다.']}};
  }}});
  const d9 = await c9.guideDraft({expectedVersion: 0});
  assert.equal(d9.ok, true);
  assert.doesNotMatch(d9.questions.join(' '), /010-1234-5678|8억원/);
  assert.match(d9.questions[0], /\[가림\]/);
  assert.match(d9.questions[0], /\[확인 필요\]/);
  assert.equal(d9.notes[0], `올해 매출은 ${Canon.CHECK}입니다.`);

  // GC10: 정본에 메모만 있는 경쟁사가 있어도 디자인 브리프는 심사본의 확인된 경쟁사를 가리지 않는다
  const ud10 = temp(t);
  seedPlan(path.join(ud10, 'Solio'), A.synk_user_id, 'oneclick', {lines: ['경쟁사: 배움상점 https://rival.example.com/shop'], at: 10});
  const {canon: c10} = make(t, {userData: ud10});
  await c10.save({canon: {competitors: [{name: '', url: '', note: '오프라인 조사 예정'}]}, expectedVersion: 0});
  const b10 = await Canon.canonicalDesignBrief({userData: ud10, member: A.synk_user_id});
  assert.deepEqual(b10.competitors, [{name: '배움상점', url: 'https://rival.example.com/shop', note: ''}]);
});
