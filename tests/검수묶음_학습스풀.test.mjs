// 검수묶음 확인의 학습 스풀(트랙 4B · SYNK-Guard-1 학습원)을 본다(2026-12-12).
//   실제 홈 스풀(~/SYNK_보안/원장스풀)은 건드리지 않는다 — 모두 임시 spoolDir로 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { 스풀기록_통과패치, 통과패치포집거리, 경로줄이기 } from '../tools/검수묶음.mjs';

const require = createRequire(import.meta.url);
const 포집 = require('../tools/lib/고유학습포집.js');
const { sovereignInput, sovereignFeatureKeys } = require('../tools/lib/판단모델연결.js');
import { inspectCanonicalPayload } from '../tools/원장스크럽검증.mjs';
const 풀린P1 = [{ 아이디: 'G1', 번호: 'A-1', 출처: 'GPT', 등급: 'P1', 풀림: true }];
/** 결정론 리허설이 읽는 모양 — 닫힌 특징 · 표준 선택지 · verdict 라벨 */
function 리허설모양(rec, { findingCount = 1, truncated = false } = {}) {
  assert.deepEqual(rec.candidateActions, ['resolved', 'unresolved']);
  assert.equal(rec.chosenAction.verdict, 'resolved');
  assert.equal(rec.stateSnapshot.category, 'safety');
  assert.equal(rec.stateSnapshot.enforce, true);
  assert.equal(rec.stateSnapshot.findingCount, findingCount);
  assert.equal(rec.stateSnapshot.truncated, truncated);
  assert.equal(rec.stateSnapshot.truncated, rec.chosenAction.잘림);
  assert.equal(rec.stateSnapshot.passed, true);
  assert.ok(['category', 'enforce', 'findingCount', 'truncated', 'passed'].every(k => sovereignFeatureKeys.includes(k)));
  const 키 = sovereignInput(rec.taskSignature, rec.stateSnapshot, 'choice', rec.candidateActions);
  assert.ok(키, 'SYNK-Guard-1 입력 키가 나온다');
  assert.equal(키.engine, 'SYNK-Guard-1');
  assert.equal(키.questionType, 'choice');
  assert.ok(키.choices.includes(rec.chosenAction.verdict));
  const 특징 = JSON.parse(키.featureKey);
  assert.deepEqual({ ...특징, findingCount: undefined }, { category: 'safety', enforce: true, truncated, passed: true, findingCount: undefined });
  assert.ok(Number.isInteger(특징.findingCount) && 특징.findingCount >= 1, '풀린 지적 수가 구간 특징으로 들어간다');
  assert.ok(Buffer.byteLength(JSON.stringify(rec.chosenAction)) <= 16_384, '서버 chosen_action 한도 안');
}

const 임시 = (t, 이름 = 'spool') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `synk-t4b-${이름}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const 세그먼트 = dir => {
  try { return fs.readdirSync(dir).filter(n => /^seg-\d+-\d+\.jsonl$/.test(n)).map(n => path.join(dir, n)); } catch { return []; }
};
const 레코드들 = dir => 세그먼트(dir).flatMap(f => fs.readFileSync(f, 'utf8').trim().split('\n').filter(l => !l.startsWith('{"_spoolHold"')).map(l => JSON.parse(l)));

/** 스위치와 시험용 스풀 환경을 비운다 — 바깥에서 SYNK_SPOOL_IN_TEST · SYNK_LEARNING_SPOOL_DIR을 줘도 홈 스풀에 쓰지 않게 */
const 격리키 = ['SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1', 'SYNK_SPOOL_IN_TEST', 'SYNK_LEARNING_SPOOL_DIR'];
function 스위치비우기(t) {
  const 이전 = Object.fromEntries(격리키.map(k => [k, process.env[k]]));
  for (const k of 격리키) delete process.env[k];
  t.after(() => {
    for (const [k, v] of Object.entries(이전)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });
}

const 바깥환경 = { SYNK_SPOOL_IN_TEST: process.env.SYNK_SPOOL_IN_TEST, SYNK_LEARNING_SPOOL_DIR: process.env.SYNK_LEARNING_SPOOL_DIR };
const 비밀원문 = 'SECRET_SOURCE_BODY_never_in_spool';
function 통과결과({ 통과 = true, 대상 = null } = {}) {
  const 증명 = {
    판: 2, 정책: { 종류: '백엔드', 등급: '핵심', 판: 11 }, 검토입력해시: 'b'.repeat(64),
    최종파일: [{ 경로: 'tools/검수묶음.mjs', sha256: 'c'.repeat(64), 모드: '100644', 역할: '소스', 내용: 비밀원문 }],
    사슬: ['처음검수', '다시1'],
  };
  const 결과 = {
    통과, 사유: 통과 ? [] : ['막힘'], 증명,
    다시: [{ 이름: '다시1', 앞: '처음검수', 검수자들: ['GPT'], 대상: 대상 ?? [
      { 아이디: 'G1', 번호: 'A-1', 출처: 'GPT', 등급: 'P1', 풀림: true, 메모: '경계 검사를 더해 고침', 누구: 'GPT' },
      { 아이디: 'G2', 번호: 'A-2', 출처: 'GPT', 등급: 'P2', 풀림: true, 메모: '이름 정리', 누구: 'GPT' },
      { 아이디: 'G3', 번호: 'A-3', 출처: 'Claude', 등급: 'P0', 풀림: false, 메모: '아직', 누구: 'Claude' },
    ] }],
  };
  const 고리들 = [{ 이름: '처음검수', 최종: { 검토입력해시: 'a'.repeat(64) } }, { 이름: '다시1', 최종: { 검토입력해시: 'b'.repeat(64) } }];
  return { 결과, 고리들 };
}

test('통과 + P1 풀림 사슬은 결정론 trace_id의 decision_trace(L2)로 스풀에 쌓이고, 다시 불러도 같은 키다', async t => {
  스위치비우기(t);
  const spool = 임시(t);
  const { 결과, 고리들 } = 통과결과();
  const 전 = JSON.stringify(결과);
  const r1 = await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool });
  const r2 = await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool });
  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });
  assert.equal(JSON.stringify(결과), 전, '판정 결과 객체를 바꾸지 않는다');
  const 쌓임 = 레코드들(spool);
  assert.equal(쌓임.length, 2);
  const seed = `review_resolved:다시1:${'b'.repeat(64)}`;
  for (const rec of 쌓임) {
    assert.equal(rec.recordKind, 'decision_trace', 'AI 검수 통과는 사람 선택이 아니다 — human_diff가 아니다');
    assert.equal(rec.executionLayer, 'L2_LLM');
    assert.equal(rec.provider, 'internal-review-capture');
    assert.equal(rec.diff_id, undefined);
    assert.equal(rec.humanFinalPayload, undefined);
    assert.equal(rec.source, 'review_patch_resolved');
    assert.equal(rec.businessUnit, 'CORE_OPS');
    assert.equal(rec.taskSignature, 'guard.review.p1_resolved');
    assert.equal(rec.seed, seed);
    assert.equal(rec.trace_id, 포집.deterministicUuid(`trace:${seed}`));
    assert.deepEqual(rec.tags, ['백엔드', '핵심', 'P1']);
    // 풀린 P0·P1만 — P2와 안 풀린 P0는 싣지 않는다
    // 자유 글 메모는 싣지 않는다 — 구조 정보만
    assert.deepEqual(rec.chosenAction.풀린지적, 풀린P1);
    리허설모양(rec);
    assert.deepEqual(rec.stateSnapshot.앞고리들, [{ 이름: '처음검수', 검토입력해시: 'a'.repeat(64) }]);
    assert.equal(rec.chosenAction.끝고리, '다시1');
    assert.equal(rec.chosenAction.검토입력해시, 'b'.repeat(64));
    assert.equal(rec.chosenAction.verifiedByReview, true);
    assert.deepEqual(rec.chosenAction.최종파일, [{ 경로: 'tools/검수묶음.mjs', sha256: 'c'.repeat(64), 역할: '소스' }]);
    assert.equal(rec.chosenAction.총파일수, 1);
    assert.equal(rec.chosenAction.잘림, false);
  }
  assert.equal(쌓임[0].trace_id, 쌓임[1].trace_id);
  assert.ok(!세그먼트(spool).some(f => fs.readFileSync(f, 'utf8').includes(비밀원문)), '파일 원문은 싣지 않는다');
  assert.ok(!세그먼트(spool).some(f => fs.readFileSync(f, 'utf8').includes('경계 검사를 더해 고침')), '메모 원문은 싣지 않는다');
});

test('GA5 · GA15 · GA16: 메모 원문 없음 · 200파일도 chosen_action 16KiB 안 · P0가 풀렸으면 p0_resolved', async t => {
  스위치비우기(t);
  const spool = 임시(t);
  const { 결과, 고리들 } = 통과결과({ 대상: [
    { 아이디: 'G9', 번호: 'B-1', 출처: 'Claude', 등급: 'P0', 풀림: true, 메모: 'const secret = readFileSync(...) 인용' },
    { 아이디: 'G8', 번호: 'B-2', 출처: 'GPT', 등급: 'P1', 풀림: true, 메모: '소스 인용' },
  ] });
  결과.증명.최종파일 = Array.from({ length: 200 }, (_, i) => ({
    경로: `experiences/아주긴한국어폴더이름/하위폴더/${'가'.repeat(150)}_${i}.js`, sha256: 'd'.repeat(64), 역할: '소스', 내용: 비밀원문,
  }));
  const 거리 = 통과패치포집거리(결과, 고리들);
  assert.equal(거리.taskSignature, 'guard.review.p0_resolved');
  assert.ok(!JSON.stringify(거리).includes('인용'), '메모 원문이 없다');
  assert.ok(거리.chosenAction.풀린지적.every(x => !('메모' in x) && x.풀림 === true));
  assert.deepEqual(거리.chosenAction.풀린지적.map(x => x.아이디), ['G9', 'G8'], '풀린 P0 · P1을 모두 그대로 싣는다');
  리허설모양(거리, { findingCount: 2, truncated: true });
  assert.equal(거리.chosenAction.총파일수, 200);
  assert.equal(거리.chosenAction.잘림, true);
  assert.ok(거리.chosenAction.최종파일.length <= 40);
  assert.ok(Buffer.byteLength(JSON.stringify(거리.chosenAction)) <= 16_384, '서버 chosen_action 한도 안');
  assert.deepEqual(await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool }), { ok: true });
  const [rec] = 레코드들(spool);
  assert.equal(rec.taskSignature, 'guard.review.p0_resolved');
  // 드레인 변환도 격리하지 않는다
  const 드레인 = await import('../tools/원장드레인.mjs');
  const 호출 = 드레인.recordToRpcCalls(rec, { salt: 'f'.repeat(64) });
  assert.deepEqual(호출.map(c => c.rpc), ['system_ingest_internal_trace']);
  assert.equal(호출[0].args.p_execution_layer, 'L2_SYSTEM2_LLM', 'DDL 검사 제약 이름으로 보낸다');
  const p1만 = 통과결과();
  assert.equal(통과패치포집거리(p1만.결과, p1만.고리들).taskSignature, 'guard.review.p1_resolved');
});

test('GA6: 바깥 환경이 SYNK_SPOOL_IN_TEST · SYNK_LEARNING_SPOOL_DIR을 줘도 spoolDir 없으면 홈 스풀 대신 건너뛴다', async t => {
  // 원래 환경을 한 번만 잡아 두고 끝나면 그 값으로만 되돌린다 — 바깥 흉내값이 t.after 뒤 프로세스에 남지 않는다
  const 원래 = Object.fromEntries(격리키.map(k => [k, process.env[k]]));
  t.after(() => {
    for (const [k, v] of Object.entries(원래)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });
  const 바깥 = 임시(t, 'outer');
  process.env.SYNK_SPOOL_IN_TEST = '1';            // 바깥 환경이 준 값 흉내
  process.env.SYNK_LEARNING_SPOOL_DIR = 바깥;
  for (const k of 격리키) delete process.env[k];   // 시험은 바깥 값을 비우고 돈다(스위치비우기와 같은 일, 되돌림은 위 한 곳만)
  const { 결과, 고리들 } = 통과결과();
  assert.equal((await 스풀기록_통과패치(결과, 고리들)).reason, 'test_context');
  assert.deepEqual(세그먼트(바깥), []);
});

test('GA6(r3): 앞 시험이 끝난 뒤 시험용 스풀 환경이 프로세스에 남지 않는다', () => {
  for (const k of ['SYNK_SPOOL_IN_TEST', 'SYNK_LEARNING_SPOOL_DIR']) assert.equal(process.env[k], 바깥환경[k], k);
});

test('통과 false · 풀린 P0/P1 0건 · 고리 하나면 스풀에 쓰지 않는다', async t => {
  스위치비우기(t);
  const spool = 임시(t);
  const 막힘 = 통과결과({ 통과: false });
  assert.equal((await 스풀기록_통과패치(막힘.결과, 막힘.고리들, { spoolDir: spool })).reason, 'not_eligible');
  const 안풀림 = 통과결과({ 대상: [
    { 아이디: 'G1', 번호: 'A-1', 출처: 'GPT', 등급: 'P1', 풀림: false, 메모: '' },
    { 아이디: 'G2', 번호: 'A-2', 출처: 'GPT', 등급: 'P2', 풀림: true, 메모: '' },
    { 아이디: 'G3', 번호: 'A-3', 출처: 'GPT', 등급: 'P0', 풀림: null, 메모: '' },
  ] });
  assert.equal((await 스풀기록_통과패치(안풀림.결과, 안풀림.고리들, { spoolDir: spool })).reason, 'not_eligible');
  const 하나 = 통과결과();
  assert.equal((await 스풀기록_통과패치(하나.결과, 하나.고리들.slice(-1), { spoolDir: spool })).reason, 'not_eligible');
  assert.equal(통과패치포집거리({ 통과: true, 증명: null, 다시: [] }, 하나.고리들), null);
  assert.equal(통과패치포집거리(null, null), null);
  assert.deepEqual(세그먼트(spool), []);
});

test('꺼짐 스위치 · 시험 맥락 · 잘못된 스풀 자리 · 던지는 포집기에서도 예외 없이 지나간다(Fail-Open)', async t => {
  스위치비우기(t);
  const spool = 임시(t);
  const { 결과, 고리들 } = 통과결과();

  process.env.SYNK_TIER4_TRACE_V1 = 'off';
  assert.deepEqual(await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool }), { ok: true, skipped: true, reason: 'switch_off' });
  delete process.env.SYNK_TIER4_TRACE_V1;
  process.env.SYNK_AGENT_LOOP_V1 = 'off';
  assert.deepEqual(await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool }), { ok: true, skipped: true, reason: 'switch_off' });
  delete process.env.SYNK_AGENT_LOOP_V1;
  assert.deepEqual(세그먼트(spool), []);

  // spoolDir 없이 시험 안에서 부르면 실제 홈 스풀 대신 건너뛴다
  assert.equal((await 스풀기록_통과패치(결과, 고리들)).reason, 'test_context');

  // 심볼릭 링크 스풀 자리 — 링크를 못 만드는 환경(Windows 권한)이면 파일 자리로 대신 본다
  const 진짜 = 임시(t, 'real');
  const 링크 = path.join(임시(t, 'link'), 'spool-link');
  let 링크됨 = true;
  try { fs.symlinkSync(진짜, 링크, 'junction'); } catch { 링크됨 = false; }
  if (링크됨) {
    const r = await 스풀기록_통과패치(결과, 고리들, { spoolDir: 링크 });
    assert.equal(r.ok, false);
    assert.deepEqual(세그먼트(진짜), []);
  }
  const 파일자리 = path.join(임시(t, 'file'), 'not-a-dir');
  fs.writeFileSync(파일자리, 'x');
  const r파일 = await 스풀기록_통과패치(결과, 고리들, { spoolDir: 파일자리 });
  assert.equal(r파일.ok, false);

  // 포집기가 동기로 던지거나 거부해도 풀린다
  const 던짐 = await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool, 포집: { captureDecisionTrace() { throw Object.assign(new Error('x'), { code: 'BOOM' }); } } });
  assert.deepEqual(던짐, { ok: false, reason: 'BOOM' });
  const 거부 = await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool, 포집: { captureDecisionTrace: async () => { throw new Error('disk'); } } });
  assert.deepEqual(거부, { ok: false, reason: 'CAPTURE_FAILED' });
  assert.deepEqual(세그먼트(spool), []);
});

test('GA1(r3): 통과 패치 드레인은 system_ingest_internal_trace 1건만 부르고 system_ingest_internal_human_diff는 0건이다', async t => {
  스위치비우기(t);
  const spool = 임시(t);
  const { 결과, 고리들 } = 통과결과();
  assert.deepEqual(await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool }), { ok: true });
  const 드레인 = await import('../tools/원장드레인.mjs');
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ rpc: String(url).split('/rpc/')[1], body: JSON.parse(init.body) }); return { status: 200, text: async () => '' }; };
  const r = await 드레인.drain({ spoolDir: spool, url: 'https://abcdefghij.supabase.co', key: 'k', salt: 'e'.repeat(64), fetchImpl });
  assert.equal(r.sent, 1, JSON.stringify(r));
  assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_internal_trace']);
  assert.equal(calls.filter(c => c.rpc === 'system_ingest_internal_human_diff').length, 0);
  assert.equal(calls[0].body.p_execution_layer, 'L2_SYSTEM2_LLM');
  assert.equal(calls[0].body.p_model_provider_id, 'internal-review-capture');
  assert.notEqual(calls[0].body.p_execution_layer, 'L3_HUMAN');
  assert.deepEqual(calls[0].body.p_candidate_actions, ['resolved', 'unresolved']);
  assert.equal(calls[0].body.p_chosen_action.verdict, 'resolved');
  assert.deepEqual(calls[0].body.p_chosen_action.풀린지적, 풀린P1);
  assert.equal(calls[0].body.p_chosen_action.verifiedByReview, true);
  assert.equal(calls[0].body.p_state_snapshot.category, 'safety');
});

test('GA3(r3): 300자를 넘고 끝 파일명만 다른 두 경로는 줄여도 겹치지 않고, 앞 · 해시 · 끝 파일명이 남는다', async t => {
  const 앞 = `experiences/${'아주긴폴더/'.repeat(60)}`;
  const a = `${앞}첫째_파일.js`;
  const b = `${앞}둘째_파일.js`;
  assert.ok(Array.from(a).length > 300);
  const [ra, rb] = [경로줄이기(a), 경로줄이기(b)];
  assert.notEqual(ra, rb);
  assert.ok(ra.endsWith('첫째_파일.js') && rb.endsWith('둘째_파일.js'), '끝 파일명이 남는다');
  assert.ok(ra.startsWith('experiences/아주긴폴더/'), '앞 경로가 남는다');
  assert.match(ra, /…#[0-9a-f]{12}…/);
  assert.ok(Array.from(ra).length <= 300);
  assert.equal(경로줄이기('tools/짧은.js'), 'tools/짧은.js', '짧은 경로는 그대로');
  // 끝 130자까지 같아도 해시가 달라 겹치지 않는다
  const 꼬리 = 'z'.repeat(200);
  assert.notEqual(경로줄이기(`x/${'a'.repeat(200)}/${꼬리}`), 경로줄이기(`x/${'b'.repeat(200)}/${꼬리}`));
  // 스풀 기록에도 줄인 서로 다른 경로가 그대로 실린다
  스위치비우기(t);
  const { 결과, 고리들 } = 통과결과();
  결과.증명.최종파일 = [a, b].map(경로 => ({ 경로, sha256: 'd'.repeat(64), 역할: '소스' }));
  const 거리 = 통과패치포집거리(결과, 고리들);
  const 경로들 = 거리.chosenAction.최종파일.map(f => f.경로);
  assert.equal(new Set(경로들).size, 2);
});

test('GA4 · GA8(r4): 12KB 예산 안의 350자 경로는 줄이지 않고 원본 그대로 싣고 잘림: false', t => {
  스위치비우기(t);
  const { 결과, 고리들 } = 통과결과();
  const 긴경로 = `experiences/${'가'.repeat(320)}/${'b'.repeat(16)}끝.js`.slice(0, 350);
  assert.equal(Array.from(긴경로).length, 350);
  결과.증명.최종파일 = [{ 경로: 긴경로, sha256: 'd'.repeat(64), 역할: '소스' }];
  const 거리 = 통과패치포집거리(결과, 고리들);
  assert.equal(거리.chosenAction.최종파일[0].경로, 긴경로, '원본 그대로');
  assert.equal(거리.chosenAction.잘림, false);
  // 한 항목이 예산 전체를 넘으면 줄여 싣고 잘림: true
  결과.증명.최종파일 = [{ 경로: 'x/'.repeat(7000), sha256: 'd'.repeat(64), 역할: '소스' }];
  const 큰 = 통과패치포집거리(결과, 고리들);
  assert.equal(큰.chosenAction.최종파일.length, 1);
  assert.match(큰.chosenAction.최종파일[0].경로, /…#[0-9a-f]{12}…/);
  assert.equal(큰.chosenAction.잘림, true);
});

test('리허설 정합: TRACE 정규화 문자열은 스크럽 검증을 통과하고, 풀린지적이 많아도 chosen_action 16KiB 안이다', async t => {
  스위치비우기(t);
  const { 결과, 고리들 } = 통과결과();
  const spool = 임시(t);
  assert.deepEqual(await 스풀기록_통과패치(결과, 고리들, { spoolDir: spool }), { ok: true });
  const [rec] = 레코드들(spool);
  const 드레인 = await import('../tools/원장드레인.mjs');
  const [호출] = 드레인.recordToRpcCalls(rec);
  const a = 호출.args;
  const 정규화 = `${JSON.stringify(a.p_state_snapshot)}:${JSON.stringify(a.p_candidate_actions)}:${JSON.stringify(a.p_chosen_action)}:`;
  assert.equal(inspectCanonicalPayload(정규화, 'TRACE'), 'SCRUBBED_VERIFIED');
  assert.ok(sovereignInput(rec.taskSignature, a.p_state_snapshot, 'choice', a.p_candidate_actions));

  // 풀린 P1 500건 + 긴 파일 40개 — 풀린지적이 파일 예산을 먼저 차지해도 한도를 넘지 않는다
  const 많은 = 통과결과({ 대상: Array.from({ length: 500 }, (_, i) => ({ 아이디: `G${i}`, 번호: `A-${i}`, 출처: 'GPT', 등급: 'P1', 풀림: true })) });
  많은.결과.증명.최종파일 = Array.from({ length: 40 }, (_, i) => ({ 경로: `experiences/${'가'.repeat(120)}_${i}.js`, sha256: 'd'.repeat(64), 역할: '소스' }));
  const 큰 = 통과패치포집거리(많은.결과, 많은.고리들);
  assert.ok(Buffer.byteLength(JSON.stringify(큰.chosenAction)) <= 16_384);
  assert.equal(큰.stateSnapshot.findingCount, 500);
  assert.ok(큰.chosenAction.풀린지적.length > 0);
  assert.equal(큰.chosenAction.잘림, true);
  assert.equal(큰.stateSnapshot.truncated, true);

  // 비정상적으로 긴 지적 아이디도 한도 안으로 덜어 내고, 하나도 못 실으면 스풀에 쓰지 않는다
  const 긴 = 통과결과({ 대상: [{ 아이디: 'x'.repeat(20_000), 번호: 'A-1', 출처: 'GPT', 등급: 'P1', 풀림: true }] });
  assert.equal(통과패치포집거리(긴.결과, 긴.고리들), null);

  // 일반 등급 정책이면 quality · enforce false
  const 일반 = 통과결과();
  일반.결과.증명.정책.등급 = '일반';
  const r일반 = 통과패치포집거리(일반.결과, 일반.고리들);
  assert.equal(r일반.stateSnapshot.category, 'quality');
  assert.equal(r일반.stateSnapshot.enforce, false);
  assert.ok(sovereignInput(r일반.taskSignature, r일반.stateSnapshot, 'choice', r일반.candidateActions));
});
