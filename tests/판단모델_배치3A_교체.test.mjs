// 트랙 3A: 공용 판단모델 브리지와 L0 · L1 교체 4곳(수집 판정 · 공모 자격 · 메일 훑기 · 팁 트리아지).
//   node --test tests/판단모델_배치3A_교체.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 연결 = require('../tools/lib/판단모델연결.js');
const 자격 = require('../tools/lib/contest-eligibility.cjs');
const 팁 = require('../tools/크레딧작업/팁적용안.js');
const 판정 = await import(pathToFileURL(path.join(REPO, 'tools', '수집서버', 'lib', '판정.mjs')).href);
const 메일 = await import(pathToFileURL(path.join(REPO, 'tools', '자동화서버', 'bin', '메일훑기.mjs')).href);

const 없는파일 = path.join(os.tmpdir(), 'synk-3a-없는-키.txt');
// 무료 Gemini만 켜진 환경(민감 자료를 보낼 곳이 없어야 한다). 무료 snap 프로모션 키도 함께 둔다.
const 무료만 = Object.freeze({ SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini', SUBQ_API_KEY: 'test-key-subq', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2099-12-31', GEMINI_KEY_PATH_FREE: 없는파일 });
const 제미나이만 = Object.freeze({ SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini', SYNK_GEMINI_FREE_EXPIRES_KST: '2099-01-01', GEMINI_KEY_PATH_FREE: 없는파일 });
const 유료비학습 = Object.freeze({ SYNK_SNAP_PAID_API_KEY: 'test-key-paid', SYNK_SNAP_NO_TRAINING_VERIFIED: '1', SYNK_SNAP_PAID_VERIFIED: '1', GEMINI_KEY_PATH_FREE: 없는파일 });
const 빈환경 = Object.freeze({ GEMINI_KEY_PATH_FREE: 없는파일 });

function 기록하는판단(답들) {
  const 부름 = [];
  const fn = async (input) => { 부름.push(input); return typeof 답들 === 'function' ? 답들(input) : { ok: true, answers: 답들 }; };
  return { fn, 부름 };
}

function 환경바꿔(t, 바꿀) {
  const 옛 = Object.fromEntries(Object.keys(바꿀).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(바꿀)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
}

const 포집 = require('../tools/lib/고유학습포집.js');
function 임시포집(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-l0-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const spoolDir = path.join(dir, 'spool');
  환경바꿔(t, { SYNK_LEARNING_SPOOL_DIR: spoolDir, SYNK_SPOOL_IN_TEST: '1',
    SYNK_AGENT_LOOP_V1: 'on', SYNK_TIER4_TRACE_V1: 'on' });
  return { dir, spoolDir, async read() {
    await 포집.flushLearningCaptures();
    const rows = fs.readdirSync(spoolDir).filter(f => /^seg-.*\.jsonl$/.test(f)).flatMap(f =>
      fs.readFileSync(path.join(spoolDir, f), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
    const { recordToRpcCalls } = await import('../tools/원장드레인.mjs');
    const { classifyRecord } = await import('../tools/고유엔진주간증류.mjs');
    for (const row of rows) {
      assert.match(row.seed, /^[a-f0-9]{64}$/);
      assert.equal(row.executionLayer, 'L0_CODE');
      assert.equal(row.recordKind, 'decision_trace');
      assert.equal(classifyRecord(row).signature, row.taskSignature);
      const [{ args }] = recordToRpcCalls(row);
      assert.equal(args.p_model_provider_id, row.provider);
      assert.equal(args.p_execution_layer, 'L0_CODE');
      assert.deepEqual(args.p_chosen_action, row.chosenAction);
    }
    assert.doesNotMatch(JSON.stringify(rows), /private|비공개|강릉|@|https?:|github|google|국민|재학생|세 이상|결제|로그인/i);
    return rows;
  } };
}

// ---------------------------------------------------------------- 1. 브리지

test('브리지 라우팅: public_non_pii는 snap(프로모션 키 먼저) · gemini-decision으로, 명시 공급자를 따른다', () => {
  const g = 연결.resolveDecisionRoute({ env: { ...제미나이만, SYNK_GEMINI_FREE_EXPIRES_KST: undefined }, nowMs: Date.parse('2026-12-14T00:00:00+09:00') });
  assert.deepEqual([g.available, g.provider, g.apiKey, g.providerMeta.무료프로모션, g.providerMeta.만료일], [true, 'gemini-decision', 'test-key-gemini', true, '2027-12-31']);
  const s = 연결.resolveDecisionRoute({ env: 무료만 });
  assert.deepEqual([s.provider, s.apiKey, s.providerMeta.무료프로모션], ['snap', 'test-key-subq', true]);
  assert.equal(연결.resolveDecisionRoute({ provider: 'gemini-decision', env: 무료만 }).provider, 'gemini-decision');
  assert.equal(연결.resolveDecisionRoute({ env: { ...무료만, SYNK_DECISION_PROVIDER: 'gemini-decision' } }).provider, 'gemini-decision');
  assert.equal(연결.resolveDecisionRoute({ env: { ...제미나이만, SYNK_GEMINI_FREE_EXPIRES_KST: '2027-06-30' } }).providerMeta.만료일, '2027-06-30');
  const 유료 = 연결.resolveDecisionRoute({ env: 유료비학습 });
  assert.deepEqual([유료.provider, 유료.providerMeta.paid], ['snap', true]);
  assert.deepEqual(연결.resolveDecisionRoute({ env: 빈환경 }), { available: false, reason: 'no_provider_configured' });
  assert.equal(연결.resolveDecisionRoute({ env: { GEMINI_API_KEY: 'k', GEMINI_KEY_PATH_FREE: 없는파일 } }).available, false, 'Gemini 판단은 켜는 스위치가 있어야 한다');
});

test('브리지 라우팅: user_or_sensitive는 무료 티어를 절대 고르지 않고, 유료 · 비학습 확인 snap만 고른다', () => {
  for (const env of [무료만, 제미나이만, { ...무료만, SYNK_SNAP_PAID_API_KEY: 'test-key-paid' }]) {
    assert.deepEqual(연결.resolveDecisionRoute({ dataClass: 'user_or_sensitive', env }), { available: false, reason: 'sensitive_requires_paid_no_training' });
  }
  assert.equal(연결.resolveDecisionRoute({ dataClass: 'user_or_sensitive', provider: 'gemini-decision', env: { ...유료비학습, ...제미나이만 } }).available, false);
  // 유료 · 비학습이어도 부르는 쪽이 국외처리 동의를 입증(consentVerified: true)하지 않으면 닫는다.
  for (const consentVerified of [undefined, false, 'true', 1]) {
    assert.deepEqual(연결.resolveDecisionRoute({ dataClass: 'user_or_sensitive', consentVerified, env: { ...무료만, ...유료비학습 } }), { available: false, reason: 'sensitive_requires_explicit_consent' }, String(consentVerified));
  }
  const r = 연결.resolveDecisionRoute({ dataClass: 'user_or_sensitive', consentVerified: true, env: { ...무료만, ...유료비학습 } });
  assert.deepEqual(r, { available: true, provider: 'snap', apiKey: 'test-key-paid', providerMeta: { paid: true, 비학습약관확인: true } });
  // 알 수 없는 dataClass는 민감으로 본다.
  assert.equal(연결.resolveDecisionRoute({ dataClass: '모름', env: 무료만 }).available, false);
});

test('브리지 이중 차단: public으로 들어와도 이메일 · 전화 · 건강 · 비밀키 꼴이 있으면 무료 티어로 보내지 않는다', async () => {
  const 민감글 = ['담당자 메일 kim.minsu@example.com 으로 회신', '연락처 010-1234-5678', '암 진단 후 치료 중인 사연', 'API 키를 붙여 넣었다', '-----BEGIN RSA PRIVATE KEY-----'];
  for (const state of 민감글) {
    const 판 = 기록하는판단({ decision: { choice: 'a' } });
    const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', state, question: '고르기', choices: ['a', 'b'], decisionFn: 판.fn, env: 무료만 });
    assert.equal(판.부름.length, 0, state);
    assert.deepEqual([r.ok, r.fallback, r.reason, r.dataClass], [false, true, 'sensitive_requires_paid_no_training', 'user_or_sensitive'], state);
  }
  // 질문 쪽에 든 개인정보도 본다.
  const 판 = 기록하는판단({});
  const r = await 연결.tryDecideYesNoBatch({ dataClass: 'public_non_pii', state: '공개 글', questions: [{ id: 'q', instructions: '010-9876-5432에 전화해도 되나' }], decisionFn: 판.fn, env: 제미나이만 });
  assert.deepEqual([판.부름.length, r.fallback], [0, true]);
  // 민감으로 승격돼도 유료 · 비학습 snap이 있으면 그리로만 간다.
  const 판2 = 기록하는판단({ decision: { choice: 'a' } });
  const r2 = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', consentVerified: true, state: '연락처 010-1234-5678', question: '고르기', choices: ['a', 'b'], decisionFn: 판2.fn, env: { ...무료만, ...유료비학습 } });
  assert.deepEqual([r2.ok, r2.provider, r2.dataClass, 판2.부름[0].provider, 판2.부름[0].dataClass, 판2.부름[0].providerMeta.paid], [true, 'snap', 'user_or_sensitive', 'snap', 'user_or_sensitive', true]);
});

test('브리지 Fail-Open: 스위치 꺼짐 · 공급자 없음 · 오류 · 실패 답이면 던지지 않고 fallback을 돌려준다', async (t) => {
  const 판 = 기록하는판단({ decision: { choice: 'a' } });
  const 입력 = { dataClass: 'public_non_pii', state: '공개 공고 글', question: '고르기', choices: ['a', 'b'], decisionFn: 판.fn };
  assert.deepEqual(await 연결.tryDecideChoice({ ...입력, env: { ...제미나이만, SYNK_AGENT_LOOP_V1: 'off' } }), { ok: false, fallback: true, reason: 'switch_off', dataClass: 'public_non_pii' });
  assert.equal((await 연결.tryDecideChoice({ ...입력, env: { ...제미나이만, SYNK_DECISION_MODEL: 'off' } })).reason, 'switch_off');
  assert.equal((await 연결.tryDecideChoice({ ...입력, env: 빈환경 })).reason, 'no_provider_configured');
  assert.equal(판.부름.length, 0);
  const 던짐 = await 연결.tryDecideChoice({ ...입력, env: 제미나이만, decisionFn: async () => { throw Object.assign(new Error('test-key-gemini 가 든 오류'), { code: 'DECISION_HTTP_500' }); } });
  assert.deepEqual([던짐.ok, 던짐.fallback, 던짐.reason], [false, true, 'DECISION_HTTP_500']);
  assert.ok(!JSON.stringify(던짐).includes('test-key'), '키 원문은 돌려주지 않는다');
  const 실패답 = await 연결.tryDecideChoice({ ...입력, env: 제미나이만, decisionFn: async () => ({ ok: false, code: 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK' }) });
  assert.equal(실패답.reason, 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK');
  const 됨 = await 연결.tryDecideChoice({ ...입력, env: 제미나이만 });
  assert.deepEqual([됨.ok, 됨.fallback, 됨.provider, 판.부름[0].provider, 판.부름[0].dataClass], [true, false, 'gemini-decision', 'gemini-decision', 'public_non_pii']);
  assert.ok(!('env' in 판.부름[0]) && !('decisionFn' in 판.부름[0]));
  // process.env 스위치(판단모델.js의 decisionModelEnabled)도 따른다.
  환경바꿔(t, { SYNK_DECISION_MODEL: 'off' });
  assert.deepEqual(연결.resolveDecisionRoute({ env: 제미나이만 }), { available: false, reason: 'switch_off' });
  assert.equal((await 연결.tryDecideScore({ ...입력, env: 제미나이만 })).reason, 'switch_off');
});

test('브리지 + 실제 판단모델.js: 네트워크 없이 막히면(Gemini 스위치 꺼진 process.env) fallback으로 끝난다', async (t) => {
  환경바꿔(t, { SYNK_ENABLE_GEMINI_DECISION: undefined, SYNK_DECISION_MODEL: undefined, SYNK_AGENT_LOOP_V1: undefined });
  const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', state: '공개 공고 글', question: '고르기', choices: ['a', 'b'], env: 제미나이만,
    fetchImpl: async () => { throw new Error('부르면 안 된다'); } });
  assert.deepEqual([r.ok, r.fallback, r.reason], [false, true, 'GEMINI_DECISION_DISABLED']);
});

test('브리지 날짜풀어쓰기: 공고 마감일(YYYY-MM-DD)만 풀어 써서 판단모델 감지에 걸리지 않게 하고, 계좌 · 전화 꼴은 그대로 걸린다', () => {
  const 판단모델 = require('../tools/lib/판단모델.js');
  assert.equal(판단모델.containsSensitiveOrPii('접수 마감 2026-12-30'), true, '감지 규칙 자체는 그대로다');
  assert.deepEqual(연결.날짜풀어쓰기({ a: ['마감 2026-12-30', '2026-1-5'], b: 3, c: null }), { a: ['마감 2026년 12월 30일', '2026년 1월 5일'], b: 3, c: null });
  assert.equal(판단모델.containsSensitiveOrPii(JSON.stringify(연결.날짜풀어쓰기({ deadline: '2026-12-30', quote: '접수 마감: 2026-12-30' }))), false);
  for (const 그대로 of ['110-123-456789', '2026-13-01', '1234-12-12-5', '010-1234-5678']) assert.equal(연결.날짜풀어쓰기(그대로), 그대로);
  assert.equal(판단모델.containsSensitiveOrPii(연결.날짜풀어쓰기('계좌 110-123-456789')), true);
});

test('loadGeminiFreeKey(r3 GB5): 무료 전용 환경 키 → 키 파일 순으로 읽고, 일반 GEMINI_API_KEY는 무료 확인을 밝힌 때만 쓴다', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3a-key-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const f = path.join(d, '키.txt');
  fs.writeFileSync(f, '# 무료 키\nkey = AIzaSyTEST_0123456789abcdefghij\n');
  assert.equal(연결.loadGeminiFreeKey({ SYNK_GEMINI_FREE_API_KEY: 'direct-key-123', GEMINI_KEY_PATH_FREE: f }), 'direct-key-123');
  // 일반 키보다 무료 키 파일이 먼저다(결제 연결 키 오사용 차단).
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_API_KEY: 'paid-maybe-key', GEMINI_KEY_PATH_FREE: f }), 'AIzaSyTEST_0123456789abcdefghij');
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_KEY_PATH_FREE: f }), 'AIzaSyTEST_0123456789abcdefghij');
  fs.writeFileSync(f, 'AQ.Ab8RN6TESTTESTTESTTESTTEST');
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_KEY_PATH_FREE: f }), 'AQ.Ab8RN6TESTTESTTESTTESTTEST');
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_KEY_PATH_FREE: 없는파일 }), null);
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_API_KEY: 'paid-maybe-key', GEMINI_KEY_PATH_FREE: 없는파일 }), null, '무료 확인 없는 일반 키는 쓰지 않는다');
  assert.equal(연결.loadGeminiFreeKey({ GEMINI_API_KEY: 'free-verified', SYNK_GEMINI_FREE_VERIFIED: '1', GEMINI_KEY_PATH_FREE: 없는파일 }), 'free-verified');
  assert.equal(연결.resolveDecisionRoute({ env: { SYNK_ENABLE_GEMINI_DECISION: '1', GEMINI_API_KEY: 'paid-maybe-key', GEMINI_KEY_PATH_FREE: 없는파일 } }).available, false);
});

// ---------------------------------------------------------------- 2. 수집 판정(#3)

const 지금 = Date.parse('2026-12-12T03:00:00Z'); // 12:00 KST
const 마감카드 = (id, deadline, 더 = {}) => ({ id, title: `카드 ${id} 공모`, url: `https://ex.kr/${id}`, deadline,
  facts: [{ name: '마감', value: deadline, confirmed: true, official: true, quote: `접수 마감: ${deadline}` }], ...더 });

test('팁 장부 실포집에서 리허설과 발행을 거쳐 같은 프로세스에서 판정하고 홀드아웃 확신도를 돌려준다', async t => {
  const { rehearseMultiEngine, publishSovereignArtifacts } = await import('../tools/결정론리허설.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-l1-tip-'));
  const spoolDir = path.join(dir, 'spool');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  환경바꿔(t, { LOCALAPPDATA: dir, SYNK_TIP_CACHE: dir, SYNK_TIP_NO_COMMIT: '1', SYNK_TIP_EXPORT_BEFORE_REVIEW: undefined });
  const file = require.resolve('../tools/크레딧작업/팁적용안.js');
  const cached = require.cache[file];
  delete require.cache[file];
  t.after(() => { require.cache[file] = cached; });
  const tip = require(file);

  const 줄 = Array.from({ length: 275 }, (_, i) => ({
    row: i + 1, 게시물ID: 'testTip' + i, 제목: i < 250 ? '디자인 포스터 레이아웃 사례 모음' : '휴머노이드 로봇의 새로운 활용 방법',
  }));
  const 재료 = 줄.slice(250).map(({ row }) => ({ row, 받아쓰기: '공개된 활용 사례입니다. '.repeat(14) }));
  fs.writeFileSync(path.join(dir, 'sample.md'), '참고 카드');
  const 결과 = 줄.map(({ row, 게시물ID }, i) => ({ row, 게시물ID, 종류: '기타',
    ...(i === 200 || i >= 250 ? { 판단: '기각' } : { 판단: '기록', 카드: 'sample.md' }) }));
  const saved = await tip.사후({ 글: JSON.stringify({ 줄: 결과 }) }, { 줄, 재료 }, {
    루트: dir, spoolDir, 알림() {}, 실행: () => ({ code: 0, stdout: '[]' }),
  });
  assert.equal(saved.기록, 줄.length);
  assert.deepEqual(saved.문제, []);
  const traces = fs.readdirSync(spoolDir).filter(f => f.endsWith('.jsonl')).sort()
    .flatMap(f => fs.readFileSync(path.join(spoolDir, f), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
  assert.equal(new Set(traces.map(row => row.trace_id)).size, 줄.length);
  // 원장 조회에서만 얻는 시간 순서와 사람 검증 여부를 모사한다. 외부 모델의 단독 판단은 승격하지 않는다.
  const rows = traces.map((row, i) => ({ task: row.taskSignature, stateSnapshot: row.stateSnapshot,
    candidateActions: row.candidateActions, chosenAction: row.chosenAction, provider: row.provider, epoch: i + 1 }));
  assert.equal(rehearseMultiEngine(rows).eligible, 0);
  assert.equal(rehearseMultiEngine(rows.map(row => ({ ...row, has_human_diff: true }))).eligible, 0);
  const rehearsal = rehearseMultiEngine(rows.map(row => ({ ...row, has_human_diff: true, verified_by_test: true, human_final_payload: row.chosenAction })));
  const { pack, manifest } = publishSovereignArtifacts(rehearsal, {
    manifestPath: path.join(dir, 'manifest'), packPath: path.join(dir, 'pack'),
  });
  assert.equal(pack.rules.length, 2);
  const run = 연결.tryDecideChoice;
  let provider;
  t.mock.method(연결, 'tryDecideChoice', async input => {
    const result = await run({ ...input, sovereignManifest: manifest, sovereignPack: pack });
    provider = result.provider;
    return result;
  });
  const result = await tip.L1팁트리아지([줄[0], 줄[250]], 재료, { env: 빈환경 });
  assert.equal(provider, 'synk-sovereign');
  assert.deepEqual([result.기록, result.기각], [[1], [251]]);
  assert.deepEqual(result.힌트[1].L1, { 판단: '기록', 확신: 0.98 });
  assert.deepEqual(result.힌트[251].L1, { 판단: '기각', 확신: 1 });
});

test('공모, 문법, 수집, 메일, 댓글은 원문을 판단기에 보내고 구조 신호만으로 판정하지 않는다', async t => {
  const { L1문법선필터 } = require('../tools/lib/현지어선검사.js');
  const { generateReply } = require('../tools/sns댓글소통/lib/생성.js');
  const inputs = [];
  for (const method of ['tryDecideChoice', 'tryDecideScore', 'tryDecideYesNoBatch']) {
    const run = 연결[method];
    t.mock.method(연결, method, input => { inputs.push(input); return run(input); });
  }
  const env = 제미나이만;
  const text = '전국 대학 재학생 한정';
  const slots = await 자격.L1자격보조판정({ text }, { env,
    decide: 기록하는판단({ slot_0: { noul: 0 }, slot_1: { noul: 1 } }).fn });
  assert.deepEqual(slots.확정, { 누구나: false, 학생만: true });
  assert.equal(inputs[0].state, text);
  const sentence = 'He go school yesterday';
  const locale = await L1문법선필터([sentence], { 언어코드: 'en', env,
    decide: 기록하는판단({ l0: { score: 1 } }).fn });
  assert.deepEqual([locale.확신, locale.System2], [[], [sentence]]);
  assert.ok(inputs[1].questions.l0.instructions.includes(sentence));
  const batch = await 판정.판정모델로판정({ section: 'contest', criteria: '영상만 허용', cards: [
    { id: 'a', title: '도시 건축', url: 'https://one.example/a', facts: ['인쇄 포스터만 접수'] },
  ] }, { env, 지금, decide: 기록하는판단({ c0: { choice: 'filtered', confidence: 1 } }).fn });
  assert.deepEqual(batch.results.map(r => [r.verdict, r.by]), [['filtered', 'L1']]);
  assert.equal(inputs[2].state.조건표, '영상만 허용');
  assert.match(inputs[2].questions.c0.instructions, /도시 건축.*인쇄 포스터만 접수/);
  await 메일.L1메일선분류([{ 제목: '겨울 행사', 앞글: '참가 확인', consentVerified: true }],
    { env: 유료비학습, decide: 기록하는판단({ m0: { choice: '일상', confidence: 1 } }).fn });
  assert.match(inputs[3].questions.m0.instructions, /겨울 행사.*참가 확인/);
  const comment = await generateReply({ comment: { text: '협업 소개 자료 부탁드려요' }, config: { 국외처리동의: ['snap'] },
    system1TriageImpl: input => { inputs.push(input); return { ok: true, answers: { business_inquiry: { noul: 1 } } }; },
    callClaudeImpl: () => { throw Error('unexpected'); } });
  assert.equal(comment.category, 'business_inquiry');
  assert.equal(inputs[4].state.text, '협업 소개 자료 부탁드려요');
  assert.deepEqual(inputs.slice(3).map(i => [i.dataClass, i.consentVerified]), Array(2).fill(['user_or_sensitive', true]));
  for (const input of inputs) {
    assert.deepEqual(Object.keys(input).filter(k => k.startsWith('sovereign')), []);
    assert.equal(input.state?.task, undefined);
  }
});

test('새 프로세스에서 첫 포집의 비동기 연령 검사와 첫 판단모델 로드가 겹쳐도 L1이 살아 있다', t => {
  const { spoolDir } = 임시포집(t);
  const child = spawnSync(process.execPath, ['-e', `
    const capture = require('./tools/lib/고유학습포집.js');
    const bridge = require('./tools/lib/판단모델연결.js');
    const pending = capture.capturePrivateDecision(() => ({
      source: 'mail_l0_triage', taskSignature: 'motif.mail_triage.verdict',
      provider: 'internal-mail-l0', executionLayer: 'L0_CODE', seed: 'mail_l0:test',
      stateSnapshot: { category: 'info', urgent: false, structured: true },
      candidateActions: ['skip', 'review'], chosenAction: { verdict: 'skip' },
    }));
    const decision = bridge.tryDecideChoice({ dataClass: bridge.PUBLIC, env: ${JSON.stringify(제미나이만)},
      choices: ['pass', 'filtered'], instructions: 'check', decisionFn: () => ({ ok: true, choice: 'pass' }) });
    Promise.all([pending, decision]).then(([trace, answer]) => {
      if (!trace.ok || trace.skipped || answer.choice !== 'pass') throw Error(answer.reason || 'capture failed');
    });
  `], { cwd: REPO, encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_LEARNING_SPOOL_DIR: spoolDir } });
  assert.equal(child.status, 0, child.stderr);
});

test('운영선판정은 마감과 완전 중복을 filtered로, L0 잔여 카드는 L1 결과와 무관하게 review로 포집한다', async t => {
  const { read, spoolDir } = 임시포집(t);
  const original = { id: 'private-base', title: '비공개 공고', url: 'https://private.example/notice/7' };
  const cards = [{ ...original, id: 'private-dup' }, { ...original, title: '다른 공고', id: 'private-similar' }];
  const batch = { section: 'info', cards, live: [original] };
  delete process.env.SYNK_SPOOL_IN_TEST;
  const expected = await 판정.운영선판정(batch, { 지금 });
  await 포집.flushLearningCaptures();
  assert.equal(fs.existsSync(spoolDir), false);
  process.env.SYNK_SPOOL_IN_TEST = '1';
  assert.deepEqual(await 판정.운영선판정(batch, { 지금 }), expected);
  assert.deepEqual(expected.remaining, [cards[1]]);
  await 판정.운영선판정({ section: 'lecturer', cards: [마감카드('private-old', '2026-11-01')] }, { 지금 });
  const l1 = await 판정.운영선판정({ section: 'info', cards: [original] }, { 지금, env: 제미나이만,
    decide: 기록하는판단({ c0: { type: 'choice', choice: 'filtered', confidence: 1 } }).fn });
  assert.equal(l1.results[0].by, 'L1');
  const rows = await read();
  assert.equal(rows.length, 3);
  assert.doesNotMatch(JSON.stringify(rows), /private|비공개|다른 공고/);
  for (const row of rows) {
    assert.deepEqual([row.source, row.businessUnit, row.taskSignature, row.provider],
      ['collect_l0_judge', 'SHIFT', 'motif.collect_judge.verdict', 'internal-collect-l0']);
    assert.deepEqual(row.candidateActions, ['filtered', 'review']);
    const { urgent, structured } = row.stateSnapshot;
    assert.deepEqual(row.chosenAction, { verdict: urgent || structured ? 'filtered' : 'review' });
  }
  assert.deepEqual(rows.find(r => r.stateSnapshot.urgent).stateSnapshot, { category: 'contest', urgent: true, structured: false });
  assert.deepEqual(rows.find(r => r.stateSnapshot.structured).stateSnapshot, { category: 'info', urgent: false, structured: true });
  assert.deepEqual(rows.find(r => r.chosenAction.verdict === 'review').stateSnapshot, { category: 'info', urgent: false, structured: false });
  t.mock.method(포집, 'capturePrivateDecision', async () => { throw Error('spool offline'); });
  assert.deepEqual(await 판정.운영선판정(batch, { 지금 }), expected);
});

test('수집 L0: 공식 원문에서 확인한 마감이 지난 카드만 거르고, 비공식 · 모호한 마감은 남긴다', () => {
  const batch = { live: [], cards: [
    마감카드('a', '2026-11-01'),
    마감카드('b', '2026-11-01', { facts: [{ name: '마감', value: '2026-11-01', official: false, quote: '접수 마감: 2026-11-01' }] }),
    마감카드('c', '2026-11'),
    마감카드('d', '2026-12-11'), // 어제 마감은 다른 나라 시각으로 아직 열려 있을 수 있다
    마감카드('e', '2026-11-02', { facts: [{ name: '마감', value: '2026-11-02', official: true, quote: '시상식 2026-11-02' }] }),
    마감카드('f', '2026-12-30'),
  ] };
  const r = 판정.L0사전판정(batch, 지금);
  assert.deepEqual(r.resolved, [{ id: 'a', verdict: 'filtered', reason: 'L0: 접수 마감일이 지남', dupOf: null, by: 'L0' }]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['b', 'c', 'd', 'e', 'f']);
});

test('수집 L0: 정규화 주소 · 제목 자카드(≥ 0.85, 낱말 셋 이상) 중복은 dupOf로 거르고, 회차가 다른 공고는 남긴다', () => {
  const batch = {
    live: [{ id: 'L1', title: '제5회 대한민국 AI 영상 공모전', organizer: 'x', deadline: '2026-12-30', url: 'https://other.kr/live' }],
    cards: [
      { id: 'a', title: '첫 카드 공고 안내', url: 'https://www.Ex.kr/notice/1/?utm_source=x&fbclid=y' },
      { id: 'b', title: '전혀 다른 제목 하나', url: 'https://ex.kr/notice/1' },
      { id: 'c', title: '제5회 대한민국 AI 영상 공모전!', url: 'https://other.kr/c' },
      { id: 'd', title: '제6회 대한민국 AI 영상 공모전', url: 'https://other.kr/d' },
      { id: 'e', title: 'AI 공모', url: 'https://other.kr/e' },
      { id: 'f', title: 'AI 공모', url: 'https://other.kr/f' },
    ],
  };
  const r = 판정.L0사전판정(batch, 지금);
  assert.deepEqual(r.resolved.map((x) => [x.id, x.dupOf, x.by]), [['b', 'a', 'L0'], ['c', 'L1', 'L0']]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['a', 'd', 'e', 'f'], '낱말 둘인 짧은 제목은 같아도 거르지 않는다');
  // 판정답맞추기가 받는 꼴과 같다(dupOf는 live나 묶음 카드).
  assert.deepEqual(판정.판정답맞추기({ results: r.resolved }, batch).map((x) => x.dupOf), ['a', 'L1']);
});

test('수집 판정모델로판정: L0 확정분을 빼고 남은 카드를 한 번에 묻는다 · 다 L0이면 묻지 않는다 · 실패하면 GPT로 넘긴다', async () => {
  const batch = { section: 'contest', criteria: '# 조건표\n- AI 영상 공모', cases: [], live: [],
    cards: [마감카드('old', '2026-11-01'), 마감카드('p', '2026-12-30'), 마감카드('q', '2026-12-31'), 마감카드('r', '2026-12-29')] };
  const 판 = 기록하는판단({ c0: { type: 'choice', choice: 'pass', confidence: 0.9 }, c1: { type: 'choice', choice: 'filtered', confidence: 0.8 }, c2: { type: 'choice', choice: 'pass', confidence: 0.3 } });
  const r = await 판정.판정모델로판정(batch, { 지금, decide: 판.fn, env: 제미나이만 });
  assert.equal(판.부름.length, 1, '한 번의 배치 호출');
  assert.deepEqual(Object.keys(판.부름[0].questions), ['c0', 'c1', 'c2']);
  assert.deepEqual(Object.values(판.부름[0].questions)[0].criteria, { pass: '조건표에 맞고 유익함', filtered: '조건표에 맞지 않거나 무관함' });
  assert.equal(판.부름[0].dataClass, 'public_non_pii');
  assert.deepEqual([r.ok, r.l0Count, r.l1Count, r.fallbackNeeded], [true, 1, 2, true]);
  assert.deepEqual(r.results.map((x) => [x.id, x.verdict, x.by]), [['old', 'filtered', 'L0'], ['p', 'pass', 'L1'], ['q', 'filtered', 'L1']]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['r'], '확신이 낮은 답은 GPT 판정에 남긴다');

  const 판2 = 기록하는판단({});
  const 다L0 = await 판정.판정모델로판정({ ...batch, cards: [마감카드('old', '2026-11-01')] }, { 지금, decide: 판2.fn, env: 제미나이만 });
  assert.deepEqual([다L0.ok, 다L0.l0Count, 다L0.l1Count, 다L0.fallbackNeeded, 판2.부름.length], [true, 1, 0, false, 0]);

  const 실패 = await 판정.판정모델로판정(batch, { 지금, decide: async () => { throw new Error('x'); }, env: 제미나이만 });
  assert.deepEqual([실패.ok, 실패.fallbackNeeded, 실패.reason, 실패.results.map((x) => x.id), 실패.remaining.map((c) => c.id)], [false, true, 'decision_error', ['old'], ['p', 'q', 'r']]);
  const 없음 = await 판정.판정모델로판정(batch, { 지금, decide: 판2.fn, env: 빈환경 });
  assert.deepEqual([없음.fallbackNeeded, 없음.reason, 판2.부름.length], [true, 'no_provider_configured', 0]);
  // 카드에 개인정보 꼴이 있으면 무료 티어로 보내지 않고 GPT로 넘긴다.
  const pii = await 판정.판정모델로판정({ ...batch, cards: [{ ...마감카드('m', '2026-12-30'), summary: '문의 contest@ex.kr' }] }, { 지금, decide: 판2.fn, env: 무료만 });
  assert.deepEqual([pii.fallbackNeeded, pii.reason, 판2.부름.length], [true, 'sensitive_requires_paid_no_training', 0]);
});

// ---------------------------------------------------------------- 3. 공모 자격(#4)

test('공모 L0자격선추출: 누구나 · 연령 구간 · 학생 한정만 확신하고, 예외 단서나 복합 조건은 보류한다', () => {
  const 확 = (t) => 자격.L0자격선추출(t);
  const 누 = 확('응모자격: 대한민국 국민 누구나 응모할 수 있습니다.');
  assert.deepEqual([누.확신, 누.제한.누구나, 누.quote], [true, true, '응모자격: 대한민국 국민 누구나 응모할 수 있습니다']);
  assert.equal(확('참가자격: 연령·지역 제한 없음').제한.누구나, true);
  assert.equal(확('전 국민 누구나 참여').확신, true);
  const 나 = 확('지원자격: 만 19세 이상 34세 이하');
  assert.deepEqual([나.확신, 나.제한.최소나이, 나.제한.최대나이, 나.제한.누구나], [true, 19, 34, false]);
  assert.deepEqual([확('만 18세~39세').제한.최소나이, 확('만 18세~39세').제한.최대나이], [18, 39]);
  // 학교급이 정해진 학생 제한(초 · 중 · 고, 대학(원)생)은 학생만 하나로 뭉뚱그리지 않고 카본에 넘긴다(GA4).
  assert.deepEqual(확('참가대상: 초·중·고등학생'), { 확신: false });
  assert.deepEqual(확('대학(원)생 대상 공모'), { 확신: false });
  assert.equal(확('재학생 한정').제한.학생만, true);
  for (const t of ['응모자격: 대한민국 국민 누구나. 단, 수상 경력자 제외', '만 14세 이상 제천시민 누구나', '서울 거주 대학생 누구나', '만 19세 이상 34세 이하 서울시 거주자',
    '초·중·고등학생 및 일반인', '만 19세 이상 30세 미만', '만 18세~39세 초과', '한국대학교 재학생 한정', '작품 수 제한 없음', '응모자격: 디자인 전공자. 작품 수 제한 없음', '누구나(가산점 별도)', '', null]) {
    assert.deepEqual(확(t), { 확신: false }, String(t));
  }
});

test('공모 L1자격보조판정: 슬롯 확률 0.85 이상 · 0.15 이하만 확정하고, 미가용이면 fallback', async () => {
  const 판 = 기록하는판단({ slot_0: { type: 'noul', noul: 0.95 }, slot_1: { type: 'noul', noul: 0.05 }, slot_2: { type: 'noul', noul: 0.5 }, slot_3: { type: 'noul', noul: 0.1 }, slot_4: { type: 'noul', noul: 0.2 } });
  const r = await 자격.L1자격보조판정({ text: '응모 대상은 개인 또는 팀이며 국적과 상관없다' }, { decide: 판.fn, env: 제미나이만 });
  assert.deepEqual(r.확정, { 누구나: true, 학생만: false, 단체만: false });
  assert.deepEqual(r.불확실, ['직장인만', '유료툴필수']);
  assert.equal(판.부름[0].dataClass, 'public_non_pii');
  assert.deepEqual(판.부름[0].questions.map((q) => q.id), ['slot_0', 'slot_1', 'slot_2', 'slot_3', 'slot_4']);
  assert.deepEqual(await 자격.L1자격보조판정({ text: '공고' }, { decide: 판.fn, env: 빈환경 }), { ok: false, fallback: true, reason: 'no_provider_configured' });
  const pii = await 자격.L1자격보조판정({ text: '문의 010-1234-5678' }, { decide: 판.fn, env: 무료만 });
  assert.deepEqual([pii.ok, pii.reason, 판.부름.length], [false, 'sensitive_requires_paid_no_training', 1]);
});

test('공모 자격확인: L0으로 확정한 공고는 카본을 부르지 않고 L0규칙으로 적고, 애매한 공고만 카본에 묻는다 · 카본 mock 주입 시 기본은 꺼짐', async (t) => {
  const 폴더 = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3a-elig-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['춘천'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: [] }));
    return dir;
  };
  const 글 = { 'https://a.example.kr/n': '<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다.</p>', 'https://b.example.kr/n': '<p>응모자격: 만 14세 이상 제천시민</p>',
    'https://c.example.kr/n': '<p>참가대상: 재학생 한정</p>' };
  const fetchPage = async (url) => ({ 됨: true, 글: 글[url] || '' });
  const 첨부읽기 = async () => ({ 글: '', 본: [] });
  const 묻은 = [];
  const carbon = async ({ prompt }) => {
    묻은.push(prompt);
    const id = 자격.열쇠('제천 공모');
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id, quote: '만 14세 이상 제천시민', 누구나: false, 지역: ['제천'], 학생만: false, 직장인만: false, 단체만: false, 최소나이: 14, 최대나이: -1, 현장지역: [] }] }) };
  };
  const 후보 = [{ 제목: '누구나 공모', 주소: 'https://a.example.kr/n' }, { 제목: '제천 공모', 주소: 'https://b.example.kr/n' }, { 제목: '학생 공모', 주소: 'https://c.example.kr/n' }];
  const dir = 폴더();
  const 보조 = 기록하는판단({ slot_0: { noul: 0.95 }, slot_4: { noul: 0.02 } });
  const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, 첨부읽기, useDecisionLayer: true, budgetMs: 600000,
    decide: 보조.fn, env: 제미나이만 });
  assert.deepEqual(r.l1, { 보조: 1, 불일치: 1, 미사용: 0 });
  assert.equal(보조.부름.length, 1);
  assert.match(보조.부름[0].state, /제천시민/);
  assert.doesNotMatch(JSON.stringify(보조.부름[0]), /춘천|신청자조건/);
  assert.deepEqual([r.checked, r.asked, r.l0], [3, 1, 2]);
  assert.equal(묻은.length, 1);
  assert.ok(!/누구나 응모할|재학생 한정/.test(묻은[0]), 'L0 확정 공고는 카본에 가지 않는다');
  const 판 = 자격.판정읽기(dir);
  const 누구나 = 자격.판정찾기(판, '누구나 공모');
  assert.deepEqual([누구나.status, 누구나.by, 누구나.제한.누구나, 누구나.공고.L0], ['됨', 'L0규칙', true, true]);
  assert.equal(누구나.quote, '응모자격: 대한민국 국민 누구나 응모할 수 있습니다');
  const 학생 = 자격.판정찾기(판, '학생 공모');
  assert.deepEqual([학생.status, 학생.by, 학생.reason], ['안 됨', 'L0규칙', '학생만 응모할 수 있다']);
  assert.deepEqual([자격.판정찾기(판, '제천 공모').status, 자격.판정찾기(판, '제천 공모').by], ['안 됨', '카본']);
  // L0 판정도 다시판정(신청자 조건이 바뀌었을 때)에서 같은 규칙으로 맞댄다.
  assert.equal(자격.다시판정(판, { 만나이: 17, 사는곳: ['춘천'], 학생: true, 가지않는곳: [] }), 1, '학생 공모만 바뀌고 제천 공모는 지역으로 그대로 안 됨');
  assert.equal(판.items[자격.열쇠('학생 공모')].status, '됨');

  // 카본 mock을 주입한 옛 부르는 쪽은 L0이 꺼진 채 모두 카본에 묻는다.
  const dir2 = 폴더();
  묻은.length = 0;
  const r2 = await 자격.자격확인(dir2, 후보, { fetchPage, carbon, 첨부읽기, budgetMs: 600000 });
  assert.equal(r2.l0, undefined);
  assert.ok(묻은.join('\n').includes('누구나 응모할'));
});

// ---------------------------------------------------------------- 4. 메일 훑기(#5)

test('공모 L0는 고유 규칙이 틀려도 판정과 학습값을 보존하고 성공한 대조 횟수만 반환한다', async t => {
  const { dir, read } = 임시포집(t);
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['강릉'], 학생: false }));
  const 글 = ['응모자격: 대한민국 국민 누구나 응모할 수 있습니다.', '참가대상: 재학생 한정', '응모자격: 만 19세 이상 34세 이하'];
  const 후보 = 글.map((_, i) => ({ 제목: '비공개대회' + i, 주소: 'https://private.example.kr/' + i }));
  const task = 'motif.contest_elig.verdict', choices = ['eligible', 'ineligible', 'needs_review'];
  const { rehearseMultiEngine, publishSovereignArtifacts } = await import('../tools/결정론리허설.mjs');
  const features = ['anyone', 'student_only', 'other'].map(category => ({ category, urgent: false, enforce: category === 'other' }));
  const rehearsal = rehearseMultiEngine(features.slice(0, 2).flatMap(state => Array.from({ length: 50 }, (_, i) => ({
    epoch: i + 1, provider: 'internal-contest-l0', execution_layer: 'L0_CODE', task, choices, features: state, label: 'eligible',
  }))));
  const { manifest, pack } = publishSovereignArtifacts(rehearsal, { manifestPath: path.join(dir, 'manifest'), packPath: path.join(dir, 'pack') });
  const request = 연결.tryDecideChoice;
  const calls = [];
  t.mock.method(연결, 'tryDecideChoice', async input => {
    calls.push(input);
    return request({ ...input, sovereignManifest: manifest, sovereignPack: pack });
  });
  const network = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected network'); });
  const options = { useDecisionLayer: true, env: {}, 첨부읽기: async () => ({ 글: '', 본: [] }),
    carbon: async () => { throw Error('unexpected carbon'); },
    fetchPage: async url => ({ 됨: true, 글: '<p>' + 글[Number(url.at(-1))] + '</p>' }) };
  const result = await 자격.자격확인(dir, 후보, options);
  assert.equal(result.l0, 3);
  assert.deepEqual(result.shadow, { matched: 1, mismatched: 1 });
  assert.equal(network.mock.callCount(), 0);
  assert.deepEqual(calls.map(c => c.sovereignState), features.map(f => ({ task, ...f })));
  assert.ok(calls.every(c => c.provider === 'synk-sovereign' && c.allowPaid === false));
  assert.doesNotMatch(JSON.stringify(calls), /비공개|private|강릉|나이|재학생|국민/);
  const 판 = 자격.판정읽기(dir);
  assert.deepEqual(후보.map(c => 판.items[자격.열쇠(c.제목)].status), ['됨', '안 됨', '안 됨']);
  const rows = await read();
  assert.equal(rows.length, 3);
  for (const state of features) {
    const row = rows.find(r => r.stateSnapshot.category === state.category);
    assert.deepEqual([row.source, row.businessUnit, row.taskSignature, row.provider],
      ['contest_l0_eligibility', 'CONTENTS', task, 'internal-contest-l0']);
    assert.deepEqual(row.stateSnapshot, state);
    assert.deepEqual(row.candidateActions, choices);
    assert.deepEqual(row.chosenAction, { verdict: state.category === 'anyone' ? 'eligible' : 'ineligible' });
  }
  연결.tryDecideChoice.mock.mockImplementation(async () => { throw Error('pack offline'); });
  const retry = await 자격.자격확인(dir, [{ ...후보[0], 제목: '비공개추가' }], options);
  assert.equal(retry.l0, 1);
  assert.equal(retry.shadow, undefined);
  연결.tryDecideChoice.mock.mockImplementation(() => new Promise(() => {}));
  assert.equal((await 자격.자격확인(dir, [{ ...후보[0], 제목: '비공개무응답' }], options)).l0, 1);
  t.mock.method(포집, 'capturePrivateDecision', () => { throw Error('spool offline'); });
  assert.equal((await 자격.자격확인(dir, [{ ...후보[0], 제목: '비공개추가둘' }], options)).l0, 1);
});

test('메일 L0메일선분류: 노리플라이 · 뉴스레터의 평범한 알림만 일상이고, 보안 경고 · 결제 실패 · 문의 · 결과 메일은 절대 일상으로 떨어지지 않는다', () => {
  const 일상들 = [
    { 보낸곳: 'GitHub <notifications@github.com>', 제목: '[synk] PR #12 merged', 앞글: 'Merged into master' },
    { 보낸곳: '소식 <newsletter@media.com>', 제목: '주간 소식', 앞글: '이번 주 이야기' },
    { 보낸곳: 'Weekly <digest@substack.com>', 제목: 'This week digest', 앞글: '이번 주 글 모음' },
  ];
  const 검토들 = [
    // 사람 주소에서 온 「digest」는 자동 발신이 아니므로 일상이 아니다(r3 GB6).
    { 보낸곳: 'Weekly <hello@substack.com>', 제목: 'This week digest', 앞글: '이번 주 글 모음' },
    // no-reply 발신만으로는 일상이 아니다(r2 B2 · GB2).
    { 보낸곳: 'Vercel <noreply@vercel.com>', 제목: 'Deployment ready', 앞글: 'Your deployment is live' },
    { 보낸곳: 'Cloudflare <noreply@cloudflare.com>', 제목: 'Weekly analytics', 앞글: '이번 주 방문 통계' },
    { 보낸곳: '서비스 <no-reply@service.co.kr>', 제목: '12월 영수증', 앞글: '이용해 주셔서 감사합니다' },
    { 보낸곳: 'x <donotreply@x.com>', 제목: '공지', 앞글: '점검 안내' },
    { 보낸곳: 'Google <no-reply@accounts.google.com>', 제목: '보안 알림', 앞글: '새 기기에서 로그인' },
    { 보낸곳: 'Google <no-reply@accounts.google.com>', 제목: 'Security alert', 앞글: 'New sign-in' },
    { 보낸곳: 'Stripe <noreply@stripe.com>', 제목: 'Payment failed for invoice', 앞글: '' },
    { 보낸곳: 'Vercel <noreply@vercel.com>', 제목: 'Action required: your plan', 앞글: '' },
    { 보낸곳: 'AWS <no-reply@aws.com>', 제목: 'Account suspended', 앞글: '' },
    { 보낸곳: 'Cloudflare <noreply@cloudflare.com>', 제목: '도메인 만료 예정', 앞글: '' },
    { 보낸곳: '공모 <noreply@contest.kr>', 제목: '공모전 결과 발표', 앞글: '수상을 축하드립니다' },
    { 보낸곳: 'x <no-reply@x.com>', 제목: '문의하신 내용에 대한 답장', 앞글: '' },
    { 보낸곳: 'x <newsletter@x.com>', 제목: '협업 제안 드립니다', 앞글: '미팅 가능하실까요' },
    { 보낸곳: '김 <kim@company.com>', 제목: '안녕하세요', 앞글: '자료 보내드려요' },
    { 보낸곳: 'Billing <billing@service.com>', 제목: '12월 청구서', 앞글: '' },
    { 보낸곳: 'noreply 흉내 <noreply-team@x.com>', 제목: 'Invoice overdue', 앞글: '' },
    { 보낸곳: '', 제목: '', 앞글: '' },
  ];
  const r = 메일.L0메일선분류([...일상들, ...검토들]);
  assert.deepEqual(r.routine, 일상들);
  assert.deepEqual(r.needsReview, 검토들);
});

const 응답 = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
function 가짜메일(편지) {
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') return 응답(200, { access_token: `AT-${new URLSearchParams(o.body.toString()).get('refresh_token')}` });
    const 함 = 편지[o.headers.authorization.replace('Bearer AT-', '')] || [];
    if (u.pathname.endsWith('/messages')) {
      const after = Number(/after:(\d+)/.exec(u.searchParams.get('q'))[1]);
      return 응답(200, { messages: 함.filter((m) => m.t >= after).sort((a, b) => b.t - a.t).map((m) => ({ id: m.id })) });
    }
    const m = 함.find((x) => x.id === u.pathname.split('/').pop());
    return 응답(200, { id: m.id, internalDate: String(m.t * 1000), snippet: m.snippet, payload: { headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }] } });
  };
  return { fetch };
}
async function 메일세상(t, 편지목록, 계정더 = {}) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3a-mail-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 공 = await import(pathToFileURL(path.join(REPO, 'tools', '자동화서버', 'lib', '공통.mjs')).href);
  const p = 공.경로({ SYNK_AUTO_ROOT: path.join(d, 'srv'), SYNK_AUTO_ETC: path.join(d, 'etc'), CREDENTIALS_DIRECTORY: path.join(d, 'cred') });
  for (const x of [p.runs, p.exports, p.data, p.etc, p.cred]) fs.mkdirSync(x, { recursive: true });
  fs.writeFileSync(path.join(p.cred, 'mail-accounts.json'), JSON.stringify({ schema: 'synk-auto-mail-accounts/v1', client: { id: 'cid', secret: 's' }, accounts: [{ email: 'a@x.com', refreshToken: 'rt-a@x.com', ...계정더 }] }));
  return { p, g: 가짜메일({ 'rt-a@x.com': 편지목록 }) };
}
const 메일지금ms = Date.parse('2026-12-05T01:00:00Z');
const n = Math.floor(메일지금ms / 1000);

test('메일은 순수 분류가 끝난 운영 경로에서만 L0 결과를 남기고 L1이 바꾼 답을 섞지 않는다', async t => {
  const { read, spoolDir } = 임시포집(t);
  const message = { 보낸곳: 'notifications@github.com', 제목: '비공개 PR' };
  assert.deepEqual(메일.L0메일선분류([message]), { routine: [message], needsReview: [] });
  await 포집.flushLearningCaptures();
  assert.equal(fs.existsSync(spoolDir), false);
  const items = [
    { id: 'private-notify', t: n - 400, from: message.보낸곳, subject: message.제목, snippet: 'merged' },
    { id: 'private-alert', t: n - 300, from: 'no-reply@accounts.google.com', subject: '알림', snippet: '비공개' },
    { id: 'private-user', t: n - 200, from: 'owner@private.example', subject: '행사 소식', snippet: '할인' },
    { id: 'private-login', t: n - 100, from: 'sender@private.example', subject: '안내', snippet: '로그인 실패' },
  ];
  const w = await 메일세상(t, items, { 국외처리동의: ['Anthropic', 'snap'] });
  const 판 = 기록하는판단({ m1: { type: 'choice', choice: '일상', confidence: 1 } });
  const run = w => 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, L0분류: true,
    요약: async () => '{"요약":["확인"],"중요":[]}', 판단: 판.fn, 판단env: 유료비학습 });
  const result = await run(w);
  assert.deepEqual([result.status, result.detail.l0Routine, result.detail.l1Routine], ['ok', 1, 1]);
  const rows = await read();
  assert.equal(rows.length, 4);
  for (const [urgent, structured, verdict] of [[false, true, 'skip'], [true, true, 'review'], [false, false, 'review'], [true, false, 'review']]) {
    const row = rows.find(r => r.stateSnapshot.urgent === urgent && r.stateSnapshot.structured === structured);
    assert.deepEqual([row.source, row.businessUnit, row.taskSignature, row.provider],
      ['mail_l0_triage', 'CORE_OPS', 'motif.mail_triage.verdict', 'internal-mail-l0']);
    assert.deepEqual(row.stateSnapshot, { category: urgent ? 'policy' : 'info', urgent, structured,
      hasUnsubscribe: false, autoSubmitted: false, isBulk: false });
    assert.deepEqual(row.candidateActions, ['skip', 'review']);
    assert.deepEqual(row.chosenAction, { verdict });
  }
  t.mock.method(포집, 'capturePrivateDecision', () => { throw Error('spool offline'); });
  const other = await run(await 메일세상(t, items.slice(0, 1)));
  assert.deepEqual([other.status, other.detail.l0Routine], ['ok', 1]);
});

test('메일 훑기: 전부 일상 자동 알림이면 Claude 요약을 0회 부르고 결정론 요약 줄로 마감하며 커서는 올린다', async (t) => {
  const w = await 메일세상(t, [
    { id: 'm1', t: n - 300, from: 'GitHub <notifications@github.com>', subject: '[synk] PR merged', snippet: 'merged' },
    { id: 'm2', t: n - 200, from: 'News <newsletter@media.com>', subject: '주간 소식', snippet: '이번 주' },
  ]);
  let 부름 = 0;
  const 요약 = async () => { 부름 += 1; return '{"요약":["x"],"중요":[]}'; };
  const r = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, 요약, L0분류: true, 판단env: 빈환경 });
  assert.equal(r.status, 'ok');
  assert.equal(부름, 0, 'Claude API 호출 0회');
  assert.deepEqual([r.detail.l0Routine, r.detail.modelSkipped, r.detail.summarized], [2, true, 2]);
  const 글 = fs.readFileSync(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), 'utf8');
  assert.match(글, /자동 알림·뉴스레터 2통만 도착해 일상 처리했어요\./);
  // 같은 편지를 다음 회차에 다시 읽지 않는다(커서가 올라갔다).
  const r2 = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms + 300e3, 요약, L0분류: true, 판단env: 빈환경 });
  assert.deepEqual([r2.detail.messages, 부름], [0, 0]);
});

test('메일 훑기: 검토 필요 메일만 Claude에 보내고, 답장필요 번호는 보낸 목록 기준으로 맞춘다 · 민감 메일은 무료 티어 판단모델로 가지 않는다', async (t) => {
  const w = await 메일세상(t, [
    { id: 'm1', t: n - 400, from: 'GitHub <notifications@github.com>', subject: '[synk] PR merged', snippet: 'merged' },
    { id: 'm2', t: n - 300, from: 'Google <no-reply@accounts.google.com>', subject: '보안 알림', snippet: '새 기기 로그인' },
    { id: 'm3', t: n - 200, from: '김 <kim@company.com>', subject: '제안서 회신 부탁드려요', snippet: '검토 부탁' },
  ]);
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return JSON.stringify({ 요약: ['보안 알림과 제안 회신'], 중요: [], 답장필요: [2] }); };
  let 초안입력 = null;
  const 초안생성 = async (x) => { 초안입력 = JSON.parse(x); return JSON.stringify({ 초안: [] }); };
  const 판 = 기록하는판단({});
  const r = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, 요약, 초안생성, L0분류: true, 판단: 판.fn, 판단env: 무료만 });
  assert.equal(r.status, 'ok');
  assert.equal(판.부름.length, 0, '민감 메일은 무료 티어(Gemini · snap 프로모션)로 보내지 않는다');
  assert.deepEqual(받은[0].map((x) => x.제목), ['보안 알림', '제안서 회신 부탁드려요']);
  assert.deepEqual([r.detail.l0Routine, r.detail.summarized], [1, 3]);
  assert.match(fs.readFileSync(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), 'utf8'), /자동 알림·뉴스레터 1통은 일상 처리했어요/);
  assert.equal(초안입력?.[0]?.제목, '제안서 회신 부탁드려요', '답장필요 2번은 모델에 보낸 목록의 2번째다');
});

test('메일 훑기: 유료 · 비학습 snap이 있을 때만 L1이 민감 메일을 1차 분류하고, 주의 낱말이 있으면 일상으로 내리지 않는다 · 기존 요약 주입 호출은 L0이 꺼진 그대로다', async (t) => {
  const w = await 메일세상(t, [
    { id: 'm1', t: n - 300, from: 'Shop <hello@shop.com>', subject: '겨울 할인 소식', snippet: '최대 50%' },
    { id: 'm2', t: n - 200, from: 'Shop <hello@shop.com>', subject: '결제 실패 안내', snippet: '' },
  ], { 국외처리동의: ['Anthropic', 'snap'] });
  const 판 = 기록하는판단(() => ({ ok: true, answers: { m0: { type: 'choice', choice: '일상', confidence: 0.95 }, m1: { type: 'choice', choice: '일상', confidence: 0.95 } } }));
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return '{"요약":["결제 실패"],"중요":[]}'; };
  const r = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, 요약, L0분류: true, 판단: 판.fn, 판단env: { ...무료만, ...유료비학습 } });
  assert.equal(r.status, 'ok');
  assert.deepEqual([판.부름.length, 판.부름[0].provider, 판.부름[0].dataClass, 판.부름[0].providerMeta.paid], [1, 'snap', 'user_or_sensitive', true]);
  assert.equal(r.detail.l1Routine, 1);
  assert.deepEqual(받은[0].map((x) => x.제목), ['결제 실패 안내']);

  const w2 = await 메일세상(t, [{ id: 'm1', t: n - 300, from: 'GitHub <notifications@github.com>', subject: '[synk] PR merged', snippet: 'merged' }]);
  let 부름 = 0;
  const r2 = await 메일.메일훑기({ p: w2.p, fetch: w2.g.fetch, now: 메일지금ms, 요약: async () => { 부름 += 1; return '{"요약":["x"],"중요":[]}'; } });
  assert.deepEqual([r2.status, 부름, r2.detail.l0Routine], ['ok', 1, undefined]);
});

// ---------------------------------------------------------------- 5. 팁 트리아지(#6)

test('팁 L0팁분류: 호스트 · 낱말로 종류를 1차 추론하고 장기 하드웨어는 동결 영역 기각 후보로 표시한다', () => {
  assert.equal(팁.L0팁분류({ row: 1, 링크: 'https://dribbble.com/shots/1', 제목: '카드 모음' }).종류, '디자인 참고');
  assert.equal(팁.L0팁분류({ row: 2, 제목: '클로드 에이전트 프롬프트 정리' }).종류, 'AI 작업 팁');
  assert.equal(팁.L0팁분류({ row: 3, 링크: 'https://github.com/x/y', 제목: '깃허브 저장소' }).종류, '도구·서비스');
  assert.equal(팁.L0팁분류({ row: 4, 제목: '오늘의 일기' }).종류, '기타');
  assert.equal(팁.L0팁분류({ row: 5 }, { 본문: '랜딩 페이지 레이아웃 참고' }).종류, '디자인 참고');
  const 동결 = 팁.L0팁분류({ row: 6, 게시물ID: 'p6', 제목: '휴머노이드 로봇 만들기' });
  assert.deepEqual([동결.동결, 동결.표시, 동결.게시물ID], [true, '기각 후보(동결 영역)', 'p6']);
  assert.equal(팁.L0팁분류({ row: 7 }, { 받아쓰기: '전용 기기를 만들어 파는 법' }).동결, true);
});

test('팁 L1팁트리아지: 높은 확신의 기록 · 기각만 확정하고 나머지는 Opus 시안 후보로 · 미가용이면 전부 Opus · 지시문에 힌트를 붙인다', async () => {
  const 줄들 = [{ row: 7, 게시물ID: 'a', 제목: '모션 디자인 참고' }, { row: 8, 게시물ID: 'b', 제목: '휴머노이드 로봇 직접 만들기 강좌' }, { row: 9, 게시물ID: 'c', 제목: '프롬프트 작성 팁 열 가지 정리' }, { row: 10, 게시물ID: 'd', 제목: '새로 나온 앱 소개 영상 모음' }];
  const 재료 = [{ row: 7, 본문: '랜딩 모션' }];
  const 판 = 기록하는판단({ t0: { type: 'choice', choice: '기록', confidence: 0.9 }, t1: { type: 'choice', choice: '기각', confidence: 0.97 }, t2: { type: 'choice', choice: '시안', confidence: 0.99 }, t3: { type: 'choice', choice: '기각', confidence: 0.5 } });
  const r = await 팁.L1팁트리아지(줄들, 재료, { decide: 판.fn, env: 제미나이만 });
  assert.deepEqual([r.ok, r.기록, r.기각, r.시안후보], [true, [7], [8], [9, 10]]);
  assert.equal(판.부름.length, 1);
  assert.equal(판.부름[0].dataClass, 'public_non_pii');
  assert.deepEqual(Object.values(판.부름[0].questions)[0].criteria, { 시안: '확실히 좋아 시안까지 만들 만함', 기록: '적당히 좋아 카드로만 남길 만함', 기각: 'SYNK에 맞지 않거나 이미 더 나은 방식이 있음' });
  assert.deepEqual([r.힌트['8'].L0.표시, r.힌트['8'].L1.판단], ['기각 후보(동결 영역)', '기각']);

  const 없음 = await 팁.L1팁트리아지(줄들, 재료, { decide: 판.fn, env: 빈환경 });
  assert.deepEqual([없음.ok, 없음.fallback, 없음.시안후보, 없음.기록, 없음.기각], [false, true, [7, 8, 9, 10], [], []]);
  assert.equal(없음.힌트['8'].L0.동결, true, 'L1이 없어도 L0 힌트는 남는다');
  const 던짐 = await 팁.L1팁트리아지(줄들, 재료, { decide: async () => { throw new Error('x'); }, env: 제미나이만 });
  assert.deepEqual([던짐.ok, 던짐.시안후보.length], [false, 4]);
  const pii = await 팁.L1팁트리아지([{ row: 1, 제목: '연락처 010-1234-5678' }], [], { decide: 판.fn, env: 무료만 });
  assert.deepEqual([pii.ok, pii.reason, 판.부름.length], [false, 'sensitive_requires_paid_no_training', 1]);

  const 지시 = 팁.지시문({ 줄: 줄들, 재료, 트리아지힌트: r.힌트, 판단문서: '판단', 카드형식: '형식' });
  assert.match(지시, /사전 분류 힌트\(규칙 · 1차 판단모델 추정이다\. 최종 판단은 직접 한다\):/);
  assert.match(지시, /- 8행 · 종류 추정 기타 · 기각 후보\(동결 영역\) · 1차 판단모델 기각\(확신 0\.97\)/);
  assert.ok(!팁.지시문({ 줄: 줄들, 재료, 판단문서: '판단' }).includes('사전 분류 힌트'), '힌트가 없으면 지시문은 그대로다');
});

// ---------------------------------------------------------------- r2 회귀(아스트라 · 카본 교차 검수 지적)

test('r2 A1 · GA2 브리지: question · choices · criteria · rubric 같은 모든 글 입력의 개인정보도 무료 티어로 보내지 않는다', async () => {
  const 판 = 기록하는판단({ decision: { choice: 'a' } });
  const 입력들 = [
    { state: '공개', question: 'kim@example.com으로 회신할까?', choices: ['a', 'b'] },
    { state: '공개', question: '고르기', choices: ['010-1234-5678로 연락', 'b'] },
    { state: '공개', questions: { q: { instructions: '고르기', criteria: { a: 'kim@example.com 담당', b: 'x' } } } },
    { state: '공개', question: '점수', rubric: ['연락처 010-2222-3333', '보통'] },
    { state: '공개', question: '고르기', choices: ['a', 'b'], instructions: '담당자 lee@example.org' },
  ];
  for (const 입력 of 입력들) {
    const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', ...입력, decisionFn: 판.fn, env: 무료만 });
    assert.deepEqual([r.ok, r.fallback, r.dataClass], [false, true, 'user_or_sensitive'], JSON.stringify(입력));
  }
  assert.equal(판.부름.length, 0);
  // 깨끗한 공개 입력은 그대로 무료 티어로 간다(과차단 없음).
  const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', state: '공개 공고', question: '고르기', choices: ['a', 'b'], decisionFn: 판.fn, env: 제미나이만 });
  assert.deepEqual([r.ok, r.provider, 판.부름.length], [true, 'gemini-decision', 1]);
});

test('r2 GA1 브리지: user_or_sensitive는 consentVerified: true를 넘긴 호출만 유료 snap으로 가고, 아니면 sensitive_requires_explicit_consent', async () => {
  const 판 = 기록하는판단({ decision: { choice: 'a' } });
  const 막힘 = await 연결.tryDecideChoice({ dataClass: 'user_or_sensitive', state: '메일', question: '고르기', choices: ['a', 'b'], decisionFn: 판.fn, env: 유료비학습 });
  assert.deepEqual([막힘.ok, 막힘.reason, 판.부름.length], [false, 'sensitive_requires_explicit_consent', 0]);
  const 감 = await 연결.tryDecideChoice({ dataClass: 'user_or_sensitive', consentVerified: true, state: '메일', question: '고르기', choices: ['a', 'b'], decisionFn: 판.fn, env: 유료비학습 });
  assert.deepEqual([감.ok, 감.provider, 판.부름.length, 판.부름[0].providerMeta.paid], [true, 'snap', 1, true]);
});

test('r2 GA18 날짜풀어쓰기: 달력에 없는 날(2026-02-31 · 2025-02-29)은 풀지 않아 감지기가 본다, 윤일은 푼다', () => {
  assert.equal(연결.날짜풀어쓰기('마감 2026-02-31'), '마감 2026-02-31');
  assert.equal(연결.날짜풀어쓰기('2025-02-29 · 2026-04-31'), '2025-02-29 · 2026-04-31');
  assert.equal(연결.날짜풀어쓰기('2028-02-29 · 2026-12-31'), '2028년 2월 29일 · 2026년 12월 31일');
});

test('r2 B1 · GB6 수집 주소정규: 추적 꼬리표만 지우고 공고 식별 쿼리는 키 이름순으로 남기며, 첫 화면 · 목록 주소는 주소 단독 중복이 아니다', () => {
  assert.equal(판정.주소정규('https://www.Bizinfo.go.kr/view.do?pbancSn=123&utm_source=x&fbclid=y&gclid=z&ref=a'), 'bizinfo.go.kr/view.do?pbancSn=123');
  assert.equal(판정.주소정규('https://a.kr/board/view?seq=2&id=10&from=t&source=s'), 'a.kr/board/view?id=10&seq=2');
  assert.notEqual(판정.주소정규('https://a.kr/view.do?pbancSn=1'), 판정.주소정규('https://a.kr/view.do?pbancSn=2'));
  for (const u of ['https://a.kr/', 'https://a.kr', 'https://a.kr/list', 'https://a.kr/board/', 'https://a.kr/notice', 'https://a.kr/index.html', 'https://a.kr/?utm_source=x']) {
    assert.equal(판정.목록주소인가(판정.주소정규(u)), true, u);
  }
  assert.equal(판정.목록주소인가(판정.주소정규('https://a.kr/list?no=3')), false);
  const batch = { live: [{ id: 'L', title: '가 공고', url: 'https://a.kr/view.do?pbancSn=1' }, { id: 'R', title: '나 공고', url: 'https://a.kr/' }], cards: [
    { id: 'p2', title: '다른 공고 하나', url: 'https://a.kr/view.do?pbancSn=2' },
    { id: 'p1', title: '같은 공고 추적만 다름', url: 'https://a.kr/view.do?utm_medium=m&pbancSn=1' },
    { id: 'root', title: '첫 화면 주소 카드', url: 'https://a.kr/?utm_source=x' },
    { id: 'list', title: '목록 주소 카드', url: 'https://a.kr/list' },
    { id: 'list2', title: '목록 주소 카드 둘', url: 'https://a.kr/list' },
  ] };
  const r = 판정.L0사전판정(batch, 지금);
  assert.deepEqual(r.resolved.map((x) => [x.id, x.dupOf]), [['p1', 'L']]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['p2', 'root', 'list', 'list2']);
});

test('r2 GB7 수집: 제목 자카드 중복은 같은 호스트끼리만 본다(다른 기관의 같은 이름 공고는 남긴다)', () => {
  const batch = { live: [{ id: 'L', title: '2026 청년 창업 지원사업 공고', url: 'https://seoul.go.kr/n/1' }], cards: [
    { id: 'other', title: '2026 청년 창업 지원사업 공고', url: 'https://busan.go.kr/n/9' },
    { id: 'same', title: '2026 청년 창업 지원사업 공고', url: 'https://seoul.go.kr/n/2' },
    { id: 'none', title: '2026 청년 창업 지원사업 공고' },
  ] };
  const r = 판정.L0사전판정(batch, 지금);
  assert.deepEqual(r.resolved.map((x) => [x.id, x.dupOf]), [['same', 'L']]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['other', 'none']);
});

test('r2 B4 · GB8 수집: 달력에 없는 마감(2026-13-01 · 9999-99-99)도 RangeError 없이 남긴다', () => {
  const 카드들 = ['2026-13-01', '9999-99-99', '2026-02-30', '0000-00-00'].map((d, i) => 마감카드(`x${i}`, d));
  let r;
  assert.doesNotThrow(() => { r = 판정.L0사전판정({ live: [], cards: 카드들 }, 지금); });
  assert.deepEqual([r.resolved.length, r.remaining.length], [0, 4]);
});

test('r2 B5 · GB9 수집 L1: confidence가 없거나 null · NaN · 문자열이면 확정하지 않고 GPT로 넘긴다', async () => {
  const batch = { section: 'contest', criteria: '조건', cases: [], live: [], cards: ['a', 'b', 'c', 'd', 'e'].map((id) => 마감카드(id, '2026-12-30')) };
  const 판 = 기록하는판단({ c0: { choice: 'pass' }, c1: { choice: 'pass', confidence: null }, c2: { choice: 'filtered', confidence: NaN }, c3: { choice: 'pass', confidence: '0.9' }, c4: { choice: 'filtered', confidence: 0.9 } });
  const r = await 판정.판정모델로판정(batch, { 지금, decide: 판.fn, env: 제미나이만 });
  assert.deepEqual(r.results.map((x) => [x.id, x.verdict]), [['e', 'filtered']]);
  assert.deepEqual(r.remaining.map((c) => c.id), ['a', 'b', 'c', 'd']);
  assert.equal(r.fallbackNeeded, true);
});

test('r2 A2 · GA3 · GA4 공모 L0: 복수 부문 · 학교급 · 투표 맥락의 누구나 · 특정군 한정은 확정하지 않고 카본에 넘긴다', () => {
  for (const t of ['응모부문: 일반부 / 초·중·고등학생부', '청년부(만 19세~34세) 및 일반부', '만 19세~34세 또는 일반인', '참가대상: 초등학생', '대학생 대상 공모 · 재학생 한정',
    '부문: 학생 재학생 한정', '온라인 투표는 누구나 가능', '관람은 누구나 할 수 있습니다', '응모자격: 소방관 한정, 누구나 1인 1편', '임직원 전용 · 누구나', '응모자격: 대상자만 누구나']) {
    assert.deepEqual(자격.L0자격선추출(t), { 확신: false }, t);
  }
  // 긴 문장의 인용은 맞은 자격 문구를 반드시 품는다(GA13).
  const 긴 = `${'가'.repeat(300)} 응모자격: 대한민국 국민 누구나 ${'나'.repeat(300)}`;
  const q = 자격.L0자격선추출(긴);
  assert.equal(q.확신, true);
  assert.ok(q.quote.includes('대한민국 국민 누구나'), q.quote.slice(0, 40));
  assert.ok(q.quote.length <= 200 * 2 + 20);
});

test('r2 GA5 공모 자격확인: 확인 전화 · 서명 · 마감 · 문의 같은 운영 메타 단서가 있으면 L0 단독으로 적지 않고 카본에 묻는다', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3a-elig2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['춘천'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: [] }));
  const 글 = {
    'https://a.example.kr/n': '<p>응모자격: 대한민국 국민 누구나. 수상자는 확인전화를 받아야 합니다</p>',
    'https://b.example.kr/n': '<p>응모자격: 대한민국 국민 누구나. 접수 마감 12월 30일</p>',
    'https://c.example.kr/n': '<p>응모자격: 대한민국 국민 누구나. 문의는 메일로</p>',
    'https://d.example.kr/n': '<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다</p>',
  };
  const 후보 = Object.keys(글).map((주소, i) => ({ 제목: `메타 공모 ${i}`, 주소 }));
  const 묻은 = [];
  const carbon = async ({ prompt }) => { 묻은.push(prompt); return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [] }) }; };
  const r = await 자격.자격확인(dir, 후보, { fetchPage: async (url) => ({ 됨: true, 글: 글[url] }), carbon, 첨부읽기: async () => ({ 글: '', 본: [] }), useDecisionLayer: true, budgetMs: 600000 });
  assert.equal(r.l0, 1, '운영 메타 단서가 없는 공고만 L0');
  const 보낸 = 묻은.join('\n');
  for (const 낱말 of ['확인전화', '접수 마감', '문의는']) assert.ok(보낸.includes(낱말), 낱말);
  assert.ok(!보낸.includes('응모할 수 있습니다'));
});

test('r2 B2 · GB2 메일 L0: no-reply 송금 승인 · 앱 심사 반려 · 포털 · 관공서 · 금융 메일과 깃허브 보안 알림은 일상이 아니다', () => {
  const 검토 = [
    { 보낸곳: 'Bank <no-reply@service.com>', 제목: '해외 송금 승인 요청', 앞글: '' },
    { 보낸곳: 'App Store Connect <no-reply@apple.com>', 제목: 'Your submission was rejected', 앞글: '' },
    { 보낸곳: 'Apple <newsletter@apple.com>', 제목: 'Apple 뉴스레터', 앞글: '새 소식' },
    { 보낸곳: 'Google <newsletter@google.com>', 제목: 'Google digest', 앞글: '' },
    { 보낸곳: '네이버 <newsletter@naver.com>', 제목: '주간 소식', 앞글: '' },
    { 보낸곳: '국세청 <newsletter@nts.go.kr>', 제목: '주간 소식', 앞글: '' },
    { 보낸곳: 'Toss <newsletter@toss.im>', 제목: '주간 소식', 앞글: '' },
    { 보낸곳: 'KB <digest@kbstar.com>', 제목: 'Weekly digest', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: '주간 소식: 결제 정책 변경', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: 'Weekly digest', 앞글: 'wire transfer received' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: 'Weekly digest', 앞글: 'There is an issue with your account' },
    { 보낸곳: 'GitHub <notifications@github.com>', 제목: '[synk] Dependabot alert: lodash', 앞글: '' },
    { 보낸곳: 'GitHub <notifications@github.com>', 제목: '[synk] secret scanning token found', 앞글: '' },
    { 보낸곳: 'x <no-reply@x.com>', 제목: '알림', 앞글: '평범한 알림' },
  ];
  const r = 메일.L0메일선분류(검토);
  assert.deepEqual([r.routine.length, r.needsReview.length], [0, 검토.length]);
});

test('r2 GB3 메일 L1: 국외처리 동의가 없는 계정의 메일은 L1에 싣지 않고, 동의 계정 메일만 consentVerified: true로 보낸다', async () => {
  const 판 = 기록하는판단(() => ({ ok: true, answers: { m0: { choice: '일상', confidence: 0.95 } } }));
  const 목록 = [{ 계정: 'no@x.com', 보낸곳: 'Shop <hello@shop.com>', 제목: '할인', 앞글: '' }, { 계정: 'yes@x.com', 보낸곳: 'Shop <hello@shop.com>', 제목: '겨울 할인', 앞글: '' }];
  const 없음 = await 메일.L1메일선분류(목록, { decide: 판.fn, env: 유료비학습 });
  assert.deepEqual([없음.ok, 없음.reason, 판.부름.length], [false, 'consent_not_verified', 0]);
  const r = await 메일.L1메일선분류(목록, { decide: 판.fn, env: 유료비학습, 동의함: (m) => m.계정 === 'yes@x.com', timeoutMs: 15000 });
  assert.equal(판.부름.length, 1);
  assert.deepEqual(Object.keys(판.부름[0].questions), ['m0']);
  assert.ok(판.부름[0].questions.m0.instructions.includes('겨울 할인'));
  assert.ok(판.부름[0].timeoutMs <= 10000, '판단모델 상한 안에서 부른다');
  assert.deepEqual(r.일상.map((m) => m.계정), ['yes@x.com']);
  // GB12: 남은 요약 예산이 없으면 L1을 부르지 않는다.
  const 예산없음 = await 메일.L1메일선분류(목록, { decide: 판.fn, env: 유료비학습, 동의함: () => true, timeoutMs: 0 });
  assert.deepEqual([예산없음.ok, 예산없음.reason, 판.부름.length], [false, 'summary_budget_low', 1]);
  assert.equal(메일.계정국외처리동의({ 국외처리동의: ['Anthropic', 'snap'] }), true);
  // r3 GB1: 공급자를 밝히지 않는 consentVerified: true만으로는 동의로 보지 않는다.
  assert.equal(메일.계정국외처리동의({ consentVerified: true }), false);
  assert.equal(메일.계정국외처리동의({ consentVerified: true, 국외처리동의: ['snap'] }), true);
  assert.equal(메일.계정국외처리동의({ 국외처리동의: ['snap'] }), true);
  assert.equal(메일.계정국외처리동의({ 국외처리동의: 'snap' }), false);
  assert.equal(메일.계정국외처리동의(null), false);
  assert.equal(메일.계정국외처리동의({ 국외처리동의: ['Anthropic'] }), false);
  assert.equal(메일.계정국외처리동의({}), false);
});

test('r2 GB3 메일 훑기: 유료 · 비학습 snap이 있어도 국외처리 동의가 없는 계정이면 L1을 부르지 않고 Claude 요약으로 간다', async (t) => {
  const w = await 메일세상(t, [{ id: 'm1', t: n - 300, from: 'Shop <hello@shop.com>', subject: '겨울 할인 소식', snippet: '최대 50%' }]);
  const 판 = 기록하는판단(() => ({ ok: true, answers: { m0: { choice: '일상', confidence: 0.99 } } }));
  const 받은 = [];
  const r = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, 요약: async (x) => { 받은.push(JSON.parse(x)); return '{"요약":["할인"],"중요":[]}'; }, L0분류: true, 판단: 판.fn, 판단env: 유료비학습 });
  assert.equal(r.status, 'ok');
  assert.equal(판.부름.length, 0);
  assert.deepEqual(받은[0].map((x) => x.제목), ['겨울 할인 소식']);
});

test('r2 B6 · GB11 · B7 · GB10 메일 훑기: 축소 재시도로 고른이 줄면 일상 수를 다시 세고, 형식 오류 열쇠는 모델에 보낸 목록으로 센다', async (t) => {
  const 편지 = [];
  for (let i = 0; i < 24; i += 1) {
    편지.push(i % 2 === 0
      ? { id: `r${i}`, t: n - 1000 + i, from: 'GitHub <notifications@github.com>', subject: `[synk] PR #${i} merged`, snippet: 'merged' }
      : { id: `v${i}`, t: n - 1000 + i, from: `김 <kim${i}@company.com>`, subject: `자료 ${i}`, snippet: '보내드려요' });
  }
  const w = await 메일세상(t, 편지);
  const 받은 = [];
  const 요약 = async (x) => { const 목록 = JSON.parse(x); 받은.push(목록.length); return 목록.length > 6 ? 'not json' : '{"요약":["자료"],"중요":[]}'; };
  const r = await 메일.메일훑기({ p: w.p, fetch: w.g.fetch, now: 메일지금ms, 요약, L0분류: true, 판단env: 빈환경 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(받은, [12, 6]);
  // 앞 여섯 검토 메일(v1 … v11)까지가 이번 회차다: 그 앞의 일상 메일은 r0 … r10 여섯 통이다.
  assert.deepEqual([r.detail.summarized, r.detail.l0Routine, r.detail.l1Routine], [12, 6, undefined]);
  assert.match(fs.readFileSync(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'), 'utf8'), /자동 알림·뉴스레터 6통은 일상 처리했어요/);

  // 다 실패하면 형식 오류 횟수를 모델에 보낸 목록(일상 메일 제외)의 열쇠로 남긴다.
  const w2 = await 메일세상(t, 편지);
  await 메일.메일훑기({ p: w2.p, fetch: w2.g.fetch, now: 메일지금ms, 요약: async () => 'not json', L0분류: true, 판단env: 빈환경 }).catch(() => null);
  const 열쇠 = (ids) => crypto.createHash('sha256').update(ids.map((id) => `a@x.com:${id}`).sort().join('\n')).digest('hex').slice(0, 16);
  const 실패 = JSON.parse(fs.readFileSync(path.join(w2.p.state, 'mail', 'summary-failures.json'), 'utf8')).counts;
  assert.deepEqual(Object.keys(실패), [열쇠(편지.filter((m) => m.id.startsWith('v')).map((m) => m.id))]);
});

test('r2 GB5 · B10 · GB18 팁: L1에 장부 메모를 보내지 않고, 도구 호스트를 디자인 낱말보다 먼저 보며 build · guide · quick은 UI가 아니다', async () => {
  const 판 = 기록하는판단({ t0: { choice: '기록', confidence: 0.9 } });
  await 팁.L1팁트리아지([{ row: 1, 제목: '공개 팁 글', 메모: '학생 김민수 상담 내용 비밀' }], [{ row: 1, 본문: '공개 본문', 받아쓰기: '공개 받아쓰기' }], { decide: 판.fn, env: 제미나이만 });
  assert.equal(판.부름.length, 1);
  const 보낸 = JSON.stringify(판.부름[0]);
  assert.ok(!보낸.includes('김민수') && !보낸.includes('상담'), '메모는 무료 티어로 가지 않는다');
  assert.ok(보낸.includes('공개 본문') && 보낸.includes('공개 받아쓰기') && 보낸.includes('공개 팁 글'));
  // Opus 지시문에는 메모가 그대로 간다.
  assert.ok(팁.지시문({ 줄: [{ row: 1, 제목: '공개 팁 글', 메모: '학생 김민수 상담 내용 비밀' }], 재료: [], 판단문서: '판단' }).includes('김민수'));
  assert.equal(팁.L0팁분류({ row: 1, 링크: 'https://github.com/x/y', 제목: 'design system build tool' }).종류, '도구·서비스');
  assert.equal(팁.L0팁분류({ row: 2, 링크: 'https://npmjs.com/package/z', 제목: 'layout helper' }).종류, '도구·서비스');
  for (const 제목 of ['quick build guide', 'Build a quick CLI guide']) assert.notEqual(팁.L0팁분류({ row: 3, 제목 }).종류, '디자인 참고', 제목);
  assert.equal(팁.L0팁분류({ row: 4, 제목: '모바일 UI 참고' }).종류, '디자인 참고');
  assert.equal(팁.L0팁분류({ row: 5, 제목: 'UX patterns' }).종류, '디자인 참고');
});

// ---------------------------------------------------------------- 서버 묶음

test('서버 묶음: 수집과 자동화 모두 판단기와 예산, 민감도 검사를 독립 실행하고 정본 둘만 tools 밖에서 읽는다', async t => {
  const 수집 = await import(pathToFileURL(path.join(REPO, 'tools', '수집서버', '설치.mjs')).href);
  const 자동 = await import(pathToFileURL(path.join(REPO, 'tools', '자동화서버', '설치.mjs')).href);
  const a = 수집.collectFiles(), b = 자동.collectFiles();
  환경바꿔(t, { SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_DECISION_MODEL: undefined, SYNK_AGENT_LOOP_V1: undefined });
  for (const files of [a, b]) {
    for (const f of ['tools/lib/판단모델연결.js', 'tools/lib/판단모델.js', 'tools/판단예산발급.mjs',
      'tools/lib/cortex-common.cjs', 'tools/lib/cortex-common.mjs']) assert.ok(files.includes(f), f);
    assert.deepEqual(files.filter(f => !f.startsWith('tools/')), ['packages/motif/src/constants.mjs', 'packages/motif/src/gate.mjs']);
    const installer = files === a ? 수집 : 자동;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'decision-bundle-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const root = path.join(tmp, 'app'), stateDir = path.join(tmp, 'budget');
    const 준비 = fs.readFileSync(path.join(REPO, 'tools', installer === 수집 ? '수집서버' : '자동화서버', '서버준비.sh'), 'utf8');
    const 풀기 = [...준비.matchAll(/--input-type=module -e '([^']+)'/g)].find(m => m[1].includes('BUNDLE_SHAPE'))?.[1];
    assert.ok(풀기);
    const bundle = path.join(tmp, 'bundle.json');
    fs.writeFileSync(bundle, installer.buildBundle(files));
    const unpacked = spawnSync(process.execPath, ['--input-type=module', '-e', 풀기, bundle, root], { encoding: 'utf8', windowsHide: true });
    assert.equal(unpacked.status, 0, unpacked.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'MANIFEST.json'))).files.map(f => f.path), files);
    const bridge = require(path.join(root, 'tools/lib/판단모델연결.js'));
    const budget = await import(pathToFileURL(path.join(root, 'tools/판단예산발급.mjs')).href);
    const nowMs = Date.parse('2026-12-14T01:00:00+09:00');
    let sends = 0;
    const env = { ...제미나이만, SYNK_GEMINI_FREE_EXPIRES_KST: '2099-01-01', SUBQ_API_KEY: 'test-key-expired', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2026-12-13' };
    const input = { env, nowMs, stateDir, dataClass: bridge.PUBLIC, state: '공개 자료', questions: {
      c0: { instructions: '유익한가?', criteria: { pass: '맞음', filtered: '아님' } },
    }, fetchImpl: async (url,opts) => {
      sends++;
      assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/decisions');
      assert.equal(JSON.parse(opts.body).model,'gemini-decision-2');
      return Response.json({ answers: { q0: { type:'choice', choice:'v0', confidence:0.9, probabilities:{v0:0.9,v1:0.1} } },
        usage: { total_input_tokens: 100 } });
    } };
    const noLease = await bridge.tryDecideChoice(input);
    assert.deepEqual([noLease.fallback, noLease.reason, sends], [true, 'DECISION_UNREGISTERED_HOST', 0]);
    budget.registerHostLease({ nowMs, stateDir, hostCapUsd: 0.10 });
    const r = await bridge.tryDecideChoice(input);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual([r.provider, r.answers.c0.choice], ['gemini-decision', 'pass']);
    assert.equal((await bridge.tryDecideChoice({ ...input, state: 'test@example.invalid' })).dataClass, bridge.SENSITIVE);
    assert.equal((await bridge.tryDecideChoice({ ...input, env: 빈환경 })).reason, 'no_provider_configured');
    assert.equal((await bridge.tryDecideChoice({ ...input, env: { ...env, SYNK_DECISION_MODEL: 'off' } })).reason, 'switch_off');
    assert.equal(sends, 1);
    const audit = fs.readFileSync(path.join(stateDir, '판단장부-2026-12.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(audit.filter(x => x.type === 'settle').length, 1);
    const { 판단묶음확인 } = await import('../tools/lib/판단모델묶음.mjs');
    const 연결경로 = path.join(root, 'tools/lib/판단모델연결.js');
    const 이전판 = path.join(tmp, 'older-bridge.js');
    fs.copyFileSync(연결경로, 이전판);
    let invoked = false;
    const previous = await require(이전판).tryDecideChoice({ ...input, decisionFn: () => { invoked = true; } });
    assert.deepEqual([previous.fallback, previous.reason, invoked], [true, 'decision_module_unavailable', false]);
    fs.renameSync(연결경로, path.join(tmp, 'bridge-missing.js'));
    assert.throws(() => installer.collectFiles(root), /판단모델연결\.js/);
    fs.renameSync(path.join(tmp, 'bridge-missing.js'), 연결경로);
    assert.throws(() => 판단묶음확인(root, files.filter(f => !f.endsWith('/gate.mjs'))), /판단모델 필수 파일이 빠졌다: packages\/motif\/src\/gate.mjs/);
    const src = path.join(root, 'packages/motif/src'), relocated = path.join(tmp, 'moved');
    fs.renameSync(src, relocated);
    fs.symlinkSync(relocated, src, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => 판단묶음확인(root, files), /실제 위치가 다르다/);
    fs.unlinkSync(src);
    fs.renameSync(relocated, src);
    fs.renameSync(path.join(root, 'packages/motif/src/gate.mjs'), path.join(root, 'gate-missing.mjs'));
    assert.throws(() => installer.collectFiles(root), /gate\.mjs/);
  }
  assert.ok(a.includes('tools/수집서버/lib/판정.mjs') && b.includes('tools/자동화서버/bin/메일훑기.mjs'));
  for (const files of [a, b]) {
    assert.ok(files.includes('tools/lib/고유학습포집.js') && files.includes('tools/lib/원장스풀러.js'));
  }
  assert.ok(!fs.readFileSync(path.join(REPO, 'tools', '자동화서버', 'bin', '메일훑기.mjs'), 'utf8').includes('\r'), '메일훑기.mjs는 LF');
});

// ---------------------------------------------------------------- r3 브리지 보강

test('r3 GB2 브리지: JSON으로는 안 보이는 실제 줄바꿈 민감 문자열(medical\\nrecord)도 원문마다 검사해 민감으로 올린다', async () => {
  const 판단모델 = require('../tools/lib/판단모델.js');
  assert.equal(판단모델.containsSensitiveOrPii(JSON.stringify({ s: 'medical\nrecord' })), false, 'JSON 한 덩이만 보면 놓친다(이 시험의 전제)');
  for (const 입력 of [
    { state: 'medical\nrecord 정리' },
    { state: '공개', question: '고르기 medical\nrecord' },
    { state: '공개', questions: [{ id: 'q', instructions: '확인', 메모: ['medical\nrecord'] }] },
    { state: '공개', criteria: { a: 'medical\nrecord', b: '그 밖' } },
    { state: '공개', rubric: ['낮음', 'medical\nrecord'] },
    { state: '공개', instructions: 'medical\nrecord' },
  ]) {
    const 판 = 기록하는판단({ decision: { choice: 'a' } });
    const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', question: '고르기', choices: ['a', 'b'], ...입력, decisionFn: 판.fn, env: 무료만 });
    assert.equal(판.부름.length, 0, JSON.stringify(입력));
    assert.deepEqual([r.fallback, r.dataClass], [true, 'user_or_sensitive'], JSON.stringify(입력));
  }
  // 승격된 뒤 유료 snap으로 간 응답도 실제 분류(user_or_sensitive)를 유지한다.
  const 판 = 기록하는판단({ decision: { choice: 'a' } });
  const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', consentVerified: true, state: 'medical\nrecord', question: '고르기', choices: ['a', 'b'], decisionFn: async (i) => { 판.부름.push(i); return { ok: true, dataClass: 'public_non_pii', answers: {} }; }, env: { ...무료만, ...유료비학습 } });
  assert.deepEqual([r.ok, r.dataClass, 판.부름[0].dataClass], [true, 'user_or_sensitive', 'user_or_sensitive']);
  assert.equal(연결.입력민감한가({ state: '공개 공고 2026년 1월 5일 마감' }), false);
});

test('r3 B4 브리지: 무료 snap 프로모션은 만료일(기본 2026-12-13, KST) 당일부터 건너뛰고 유료 키나 gemini-decision으로 넘어간다', () => {
  const 전날 = Date.parse('2026-12-12T14:59:00Z'); // 2026-12-12 23:59 KST
  const 당일 = Date.parse('2026-12-12T15:00:00Z'); // 2026-12-13 00:00 KST
  const env = { SUBQ_API_KEY: 'test-key-subq', GEMINI_KEY_PATH_FREE: 없는파일 };
  const 살아 = 연결.resolveDecisionRoute({ env, nowMs: 전날 });
  assert.deepEqual([살아.provider, 살아.apiKey, 살아.providerMeta.만료일], ['snap', 'test-key-subq', '2026-12-13']);
  assert.deepEqual(연결.resolveDecisionRoute({ env, nowMs: 당일 }), { available: false, reason: 'no_provider_configured' });
  const 유료로 = 연결.resolveDecisionRoute({ env: { ...env, ...유료비학습 }, nowMs: 당일 });
  assert.deepEqual([유료로.apiKey, 유료로.providerMeta.paid], ['test-key-paid', true]);
  const 승인없음 = { ...env, ...유료비학습, SYNK_SNAP_PAID_VERIFIED: undefined };
  assert.equal(연결.resolveDecisionRoute({ env: 승인없음, nowMs: 당일 }).available, false);
  const 함께 = { ...env, ...유료비학습, ...제미나이만 };
  assert.equal(연결.resolveDecisionRoute({ env: 함께, nowMs: 당일 }).provider, 'gemini-decision');
  assert.equal(연결.resolveDecisionRoute({ env: { ...함께, SYNK_GEMINI_FREE_EXPIRES_KST: '2026-12-13' }, nowMs: 당일, allowPaid: false }).available, false);
  const 제미나이로 = 연결.resolveDecisionRoute({ env: { ...env, ...제미나이만 }, nowMs: 당일 });
  assert.equal(제미나이로.provider, 'gemini-decision');
  // 환경으로 연장한 만료일을 따른다. 날짜 꼴이 아니면 닫힌 쪽(만료)으로 본다.
  assert.equal(연결.resolveDecisionRoute({ env: { ...env, SYNK_SNAP_PROMOTION_EXPIRES_KST: '2027-01-31' }, nowMs: 당일 }).apiKey, 'test-key-subq');
  assert.equal(연결.resolveDecisionRoute({ env: { ...env, SYNK_SNAP_PROMOTION_EXPIRES_KST: '언젠가' }, nowMs: 전날 }).available, false);
  assert.equal(연결.KST날짜(당일), '2026-12-13');
});

test('r3 GB4 브리지: allowPaid: false면 공개 · 민감 어느 쪽이든 유료 키(SYNK_SNAP_PAID_API_KEY)를 고르지 않는다', async () => {
  const 유료만 = { ...유료비학습 };
  assert.equal(연결.resolveDecisionRoute({ env: 유료만 }).apiKey, 'test-key-paid');
  assert.deepEqual(연결.resolveDecisionRoute({ env: 유료만, allowPaid: false }), { available: false, reason: 'no_provider_configured' });
  assert.equal(연결.resolveDecisionRoute({ env: { ...유료만, ...제미나이만 }, allowPaid: false }).provider, 'gemini-decision');
  assert.deepEqual(연결.resolveDecisionRoute({ dataClass: 'user_or_sensitive', consentVerified: true, env: 유료만, allowPaid: false }), { available: false, reason: 'paid_not_allowed' });
  const 판 = 기록하는판단({ decision: { choice: 'a' } });
  const r = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', state: '공개 글', question: '고르기', choices: ['a', 'b'], allowPaid: false, decisionFn: 판.fn, env: 유료만 });
  assert.deepEqual([r.fallback, r.reason, 판.부름.length], [true, 'no_provider_configured', 0]);
  const r2 = await 연결.tryDecideChoice({ dataClass: 'public_non_pii', state: '공개 글', question: '고르기', choices: ['a', 'b'], allowPaid: false, decisionFn: 판.fn, env: { ...유료만, ...제미나이만 } });
  assert.deepEqual([r2.ok, r2.provider, 판.부름[0].apiKey], [true, 'gemini-decision', 'test-key-gemini']);
  assert.ok(!('allowPaid' in 판.부름[0]), '부르는 옵션은 판단모델로 싣지 않는다');
});

test('r3 GB3 브리지 날짜풀어쓰기: 생년월일 · 출생 · 주민 · birth · dob 문맥의 날짜는 풀지 않아 감지기에 걸린다', () => {
  const 판단모델 = require('../tools/lib/판단모델.js');
  for (const 글 of ['학생 김가람 생년월일 2010-03-09', '출생 2010-03-09', '2010-03-09 출생', 'DOB: 2010-03-09', 'birth date 2010-03-09', '주민번호 앞자리 대신 2010-03-09']) {
    assert.equal(연결.날짜풀어쓰기(글), 글, 글);
    assert.equal(판단모델.containsSensitiveOrPii(연결.날짜풀어쓰기(글)), true, 글);
  }
  assert.equal(연결.날짜풀어쓰기('접수 마감 2026-12-30'), '접수 마감 2026년 12월 30일');
  assert.equal(연결.날짜풀어쓰기('생년월일 칸이 있는 신청서를 낸다. 마감은 아주 나중인 2026-12-30'), '생년월일 칸이 있는 신청서를 낸다. 마감은 아주 나중인 2026년 12월 30일', '16자 밖 문맥은 보지 않는다');
});

test('r3 GB6 메일 L0: 구독 갈래는 자동 발신 주소에서 온 회신 · 전달이 아닌 제목만 일상이다', () => {
  const 일상 = [
    { 보낸곳: 'News <newsletter@media.com>', 제목: '주간 소식', 앞글: '' },
    { 보낸곳: 'News <no-reply@media.com>', 제목: 'Weekly digest', 앞글: '' },
    { 보낸곳: 'News <mailer@media.com>', 제목: '뉴스레터 12월호', 앞글: '' },
  ];
  const 검토 = [
    { 보낸곳: '편집자 <editor@media.com>', 제목: 'Re: 뉴스레터 원고', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: 'Re: 뉴스레터 원고', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: 'Fwd: Weekly digest', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: 'FW: 주간 소식', 앞글: '' },
    { 보낸곳: 'News <newsletter@media.com>', 제목: '전달: 주간 소식', 앞글: '' },
    { 보낸곳: '김 <kim@company.com>', 제목: '주간 소식 정리했습니다', 앞글: '' },
    { 보낸곳: 'Digest 팀 <team@media.com>', 제목: 'digest', 앞글: '' },
  ];
  const r = 메일.L0메일선분류([...일상, ...검토]);
  assert.deepEqual(r.routine, 일상);
  assert.deepEqual(r.needsReview, 검토);
});

test('r3 GB7 메일 L1: L1이 일상(확신 0.99)이라 해도 금융 · 관공서 · 포털 도메인이나 권한 · 보안 · 주의 낱말이 있으면 내리지 않는다', async () => {
  const 목록 = [
    { 보낸곳: 'Shop <hello@shop.com>', 제목: '겨울 할인', 앞글: '' },
    { 보낸곳: 'KB <news@kbstar.com>', 제목: '이번 달 혜택', 앞글: '' },
    { 보낸곳: '국세청 <info@nts.go.kr>', 제목: '안내', 앞글: '' },
    { 보낸곳: 'Naver <info@naver.com>', 제목: '새 소식', 앞글: '' },
    { 보낸곳: 'Drive <drive@share.com>', 제목: 'You were given permission to edit', 앞글: '' },
    { 보낸곳: 'Team <team@saas.com>', 제목: '팀 권한이 바뀌었습니다', 앞글: '' },
    { 보낸곳: 'Team <team@saas.com>', 제목: '보안 점검 안내', 앞글: '' },
    { 보낸곳: 'Team <team@saas.com>', 제목: 'Security notice', 앞글: '' },
    { 보낸곳: 'Team <team@saas.com>', 제목: 'Usage alert', 앞글: '' },
    { 보낸곳: '', 제목: '할인', 앞글: '' },
  ];
  const answers = Object.fromEntries(목록.map((_, i) => [`m${i}`, { choice: '일상', confidence: 0.99 }]));
  const 판 = 기록하는판단(() => ({ ok: true, answers }));
  const r = await 메일.L1메일선분류(목록, { decide: 판.fn, env: 유료비학습, 동의함: () => true });
  assert.equal(r.ok, true);
  assert.deepEqual(r.일상.map((m) => m.제목), ['겨울 할인']);
});

test('r3 B3 팁 L1팁트리아지: 공백을 뺀 글이 10자 미만인 팁은 L1에 묻지 않고 곧바로 Opus 시안 후보로 둔다', async () => {
  const 줄들 = [{ row: 1, 제목: '' }, { row: 2, 제목: '앱 소개' }, { row: 3, 제목: '프롬프트 작성 팁 열 가지 정리' }, { row: 4 }];
  const 판 = 기록하는판단({ t2: { type: 'choice', choice: '기각', confidence: 0.99 } });
  const r = await 팁.L1팁트리아지(줄들, [{ row: 4, 받아쓰기: '   \n  ' }], { decide: 판.fn, env: 제미나이만 });
  assert.equal(판.부름.length, 1);
  assert.deepEqual(Object.keys(판.부름[0].questions), ['t2'], '빈 입력 팁은 질문을 만들지 않는다');
  assert.deepEqual([r.ok, r.기각, r.시안후보.sort()], [true, [3], [1, 2, 4]]);
  // 모두 빈 입력이면 판단모델을 부르지 않고 전부 Opus로 간다.
  const 판2 = 기록하는판단({});
  const 전부 = await 팁.L1팁트리아지([{ row: 1, 제목: '짧은글' }, { row: 2 }], [], { decide: 판2.fn, env: 제미나이만 });
  assert.deepEqual([전부.fallback, 전부.reason, 전부.시안후보, 판2.부름.length], [true, 'empty_text', [1, 2], 0]);
});

test('r3 GB3 팁 L1팁트리아지: 「학생 김가람 생년월일 2010-03-09」는 날짜를 풀지 않아 PII 감지에 걸리고 무료 티어로 보내지 않는다', async () => {
  const 판 = 기록하는판단({ t0: { type: 'choice', choice: '기록', confidence: 0.99 } });
  const r = await 팁.L1팁트리아지([{ row: 5, 제목: '학생 김가람 생년월일 2010-03-09 상담 팁' }], [], { decide: 판.fn, env: 무료만 });
  assert.equal(판.부름.length, 0, '무료 티어로 보내지 않는다');
  assert.deepEqual([r.ok, r.fallback, r.reason, r.시안후보], [false, true, 'sensitive_requires_paid_no_training', [5]]);
  // 생년월일 문맥이 없는 공개 날짜는 여전히 풀어 써서 보낸다.
  const 판2 = 기록하는판단({ t0: { type: 'choice', choice: '기록', confidence: 0.99 } });
  const r2 = await 팁.L1팁트리아지([{ row: 6, 제목: '공모전 마감 2026-12-30 정리 팁' }], [], { decide: 판2.fn, env: 무료만 });
  assert.deepEqual([r2.ok, r2.기록], [true, [6]]);
  assert.ok(판2.부름[0].questions.t0.instructions.includes('2026년 12월 30일'));
});

test('r3 GB14 · B2 · GB13 수집 주소정규 · 목록주소인가: 경로 대소문자는 지키고, 쿼리가 있어도 게시글 식별 쿼리 없는 게시판 목록은 목록 주소다', () => {
  assert.equal(판정.주소정규('https://WWW.Example.KR/apply/AbC'), 'example.kr/apply/AbC');
  assert.notEqual(판정.주소정규('https://a.kr/apply/AbC'), 판정.주소정규('https://a.kr/apply/aBc'));
  for (const u of ['https://a.kr/bbs/board.php?bo_table=notice', 'https://a.kr/bbs/board.php?bo_table=notice&page=2', 'https://a.kr/cop/bbs/selectBoardList.do?bbsId=B1',
    'https://a.kr/notice/list?category=3', 'https://a.kr/contest?page=4', 'https://a.kr/bbs/board?utm_source=x&page=1']) {
    assert.equal(판정.목록주소인가(판정.주소정규(u)), true, u);
  }
  for (const u of ['https://a.kr/bbs/board.php?bo_table=notice&wr_id=12', 'https://a.kr/cop/bbs/selectBoardList.do?bbsId=B1&nttId=77', 'https://a.kr/notice/list?articleId=5',
    'https://a.kr/contest?page=4&seq=9', 'https://a.kr/bbs/board?boardSeq=3', 'https://a.kr/view.do?pbancSn=1', 'https://a.kr/notice/list?ix=2&page=1', 'https://a.kr/bbs/board?id=1&page=1',
    'https://a.kr/bbs/board?no=3', 'https://a.kr/view?category=3']) {
    assert.equal(판정.목록주소인가(판정.주소정규(u)), false, u);
  }
  // 게시판 목록 주소가 같은 두 카드는 주소만으로 중복으로 거르지 않는다.
  const batch = { live: [{ id: 'L', title: '가 공고 첫째', url: 'https://a.kr/bbs/board.php?bo_table=contest&page=1' }], cards: [
    { id: 'c', title: '전혀 다른 나 공고', url: 'https://a.kr/bbs/board.php?bo_table=contest&page=1' },
  ] };
  const r = 판정.L0사전판정(batch, 지금);
  assert.deepEqual(r.resolved, []);
});

// ---------------------------------------------------------------- r3 공모 자격

test('r3 A1 · GA3 공모 L0: 단독 「누구나」는 확정하지 않고, 전 국민 · 무제한이 명시된 표현만 확정한다', () => {
  for (const t of ['서울 청년 누구나', '여성 누구나 응모 가능', '소상공인 누구나', '현역 장병 누구나', '누구나 참여 가능', '응모자격: 누구나', '대상: 제한 없음', '자격 제한 없음']) {
    assert.deepEqual(자격.L0자격선추출(t), { 확신: false }, t);
  }
  for (const t of ['응모자격: 대한민국 국민 누구나', '전 국민 누구나 참여', '국민 누구나 응모', '참가자격: 연령·지역 제한 없음', '응모자격: 제한 없이 누구나', '응모자격: 성별·연령·국적 제한 없음']) {
    const r = 자격.L0자격선추출(t);
    assert.deepEqual([r.확신, r.제한?.누구나], [true, true], t);
  }
  // 명시 표현이 있어도 다른 특정군 낱말이 붙으면 보류한다.
  assert.deepEqual(자격.L0자격선추출('서울 거주 국민 누구나'), { 확신: false });
});

test('r3 GA4 공모 L0: 나이 구간 앞뒤 20자에 독자 · 권장 · 관람 · 시청 · 이용 · 특별상 · 등급이 있으면 신청자 나이가 아니라 보류한다', () => {
  for (const t of ['권장 독자: 만 7세~12세', '만 12세~15세 관람가 작품', '시청 등급 만 15세~19세', '특별상: 만 10세~13세 부문', '이용 연령 만 14세~19세']) {
    assert.deepEqual(자격.L0자격선추출(t), { 확신: false }, t);
  }
  assert.equal(자격.L0자격선추출('지원자격: 만 19세 이상 34세 이하').확신, true);
});

async function r3자격돌리기(t, 글, { 앞판정 = null, 꾸밈 = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3a-elig3-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['춘천'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: [] }));
  if (앞판정) fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify(앞판정));
  const 후보 = Object.keys(글).map((주소, i) => ({ 제목: `r3 공모 ${i}`, 주소 }));
  const 묻은 = [];
  const carbon = async ({ prompt }) => { 묻은.push(prompt); return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [] }) }; };
  const r = await 자격.자격확인(dir, 후보, { fetchPage: async (url) => ({ 됨: true, 글: 글[url] }), carbon, 첨부읽기: async () => ({ 글: '', 본: [] }), useDecisionLayer: true, budgetMs: 600000, ...(꾸밈 || {}) });
  return { r, 묻은, dir, 후보 };
}

test('r3 GA1 · GA5 공모 자격확인: 취소 · 중단 · 연기 · 보류 · 조기 종료 · 폐지와 접수 기간 · 상금 · 작품 · 1인 N편 · 시상 단서가 있으면 L0 단독으로 적지 않는다', async (t) => {
  const 끝말 = ['공모가 취소되었습니다', '운영 중단', '일정 연기', '심사 보류', '조기 종료', '사업 폐지', '접수 기간 12월', '상금 500만', '작품 1편', '1인 2편까지', '시상은 1월'];
  const 글 = Object.fromEntries(끝말.map((x, i) => [`https://r3-${i}.example.kr/n`, `<p>응모자격: 대한민국 국민 누구나. ${x}</p>`]));
  글['https://r3-ok.example.kr/n'] = '<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다</p>';
  const { r, 묻은 } = await r3자격돌리기(t, 글);
  assert.equal(r.l0, 1, '단서가 없는 공고만 L0');
  const 보낸 = 묻은.join('\n');
  for (const x of 끝말) assert.ok(보낸.includes(x), x);
});

test('r3 GA5 공모 자격확인: 카본 · 사람이 이미 확인한 공고 메타가 있으면 L0이 빈 메타로 덮지 않고 카본에 다시 맡긴다', async (t) => {
  const 주소 = 'https://r3-keep.example.kr/n';
  const 키 = 자격.열쇠('r3 공모 0');
  const 앞 = { schema: 'synk-contest-eligibility-v1', items: { [키]: { title: 'r3 공모 0', status: '확인 필요', reason: '옛 판정', by: '카본', checkedAt: '2026-01-01T00:00:00.000Z',
    공고: { 마감: '2026-12-30', 현장참석: true, 확인전화: false, 서명날인: false, 작품수상한: 2, 상금합계만원: 300, 주최종류: '공공' } } } };
  const { r, 묻은, dir } = await r3자격돌리기(t, { [주소]: '<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다</p>' }, { 앞판정: 앞 });
  assert.equal(r.l0, undefined, 'L0으로 덮지 않는다');
  assert.equal(묻은.length, 1, '카본에 다시 묻는다');
  const 판 = 자격.판정읽기(dir);
  assert.notEqual(판.items[키]?.by, 'L0규칙');
});

test('r3 GA2 공모 자격확인: 잘린 발췌본은 원문 전체에서 단서를 보고, 원문 전체가 없으면 L0 단독 확정을 포기한다', async (t) => {
  // 자격 문장은 앞에 있고, 아주 긴 본문 끝(발췌 밖)에 「공모 취소」가 있다.
  const 긴글 = `<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다.</p><p>${'안내 글 '.repeat(2000)}</p><p>이 공모는 취소되었습니다</p>`;
  const { r, 묻은 } = await r3자격돌리기(t, { 'https://r3-long.example.kr/n': 긴글 });
  assert.equal(r.l0, undefined, '원문 끝의 취소 단서를 보고 카본에 넘긴다');
  assert.equal(묻은.length, 1);
});
