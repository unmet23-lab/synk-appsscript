import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { once } from 'node:events';
import { createSyntheticPhase0Study, evaluatePhase0Study } from '../packages/motif/src/eval-phase0.mjs';
import { L1문법선필터, 포집현지어판정 } from '../tools/lib/현지어선검사.js';
import { 대조하기 } from '../tools/현지어대조.js';
import { tier4Reader } from '../tools/lib/tier4-read.mjs';
import { example, extractionSql, multiEngineExtractionSql, rehearseMultiEngine } from '../tools/결정론리허설.mjs';
import { 적재 } from '../tools/SHIFT적재분류.js';
import { main as autonomy } from '../tools/오리진자율엔진.mjs';
import capture from '../tools/lib/고유학습포집.js';
import { sovereignInput } from '../tools/lib/판단모델연결.js';
import { 포집올리기전검사판정 } from '../tools/올리기전검사.js';
import { FIX, LOOK } from '../tools/lib/게시글규칙.js';
import { 포집최종확인판정 } from '../tools/최종확인.js';
import { 포집미학맹검판정 } from '../tools/미학맹검.js';
import comments from '../tools/sns댓글소통/실행.js';
import { inspectBoardCard } from '../tools/lib/이해도연결.js';
import { inspectTestWeakening } from '../tools/lib/시험약화점검.js';
import { getNativeUsageStats, verifyPinnedBinary } from '../tools/lib/cortex-native-bridge.mjs';
import { ALLOWED_RPCS, recordToRpcCalls } from '../tools/원장드레인.mjs';
import * as weekly from '../tools/고유엔진주간증류.mjs';
import { inspectCanonicalPayload, inspectCanonicalRows, inspectRawTextFragment, runScrubVerification, main as scrub } from '../tools/원장스크럽검증.mjs';

function cargoEnv(env = process.env) {
  // wide-tests의 cargo build와 cargo run이 같은 target 디렉터리를 쓰도록 한다.
  if (env.GITHUB_ACTIONS === 'true' || env.CARGO_TARGET_DIR) return { ...env };
  return { ...env, CARGO_TARGET_DIR: path.join(os.tmpdir(), 'synk-cortex-w1-target') };
}

test('원장 대조는 GitHub의 선행 빌드 경로와 명시한 Cargo 경로를 유지하고 로컬 기본 경로만 공유한다', () => {
  const ci = { GITHUB_ACTIONS: 'true', PATH: 'test-path' };
  assert.deepEqual(cargoEnv(ci), ci);
  assert.deepEqual(cargoEnv({}), { CARGO_TARGET_DIR: path.join(os.tmpdir(), 'synk-cortex-w1-target') });
  for (const env of [ci, {}]) {
    const custom = { ...env, CARGO_TARGET_DIR: 'custom-target' };
    assert.deepEqual(cargoEnv(custom), custom);
  }
});

const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
function privateTraceId(seed, row) {
  const payload = { t: row.taskSignature, l: row.executionLayer, p: row.provider,
    s: row.stateSnapshot, c: row.candidateActions, a: row.chosenAction };
  return capture.deterministicUuid('trace:' + seed + ':p=' + sha(JSON.stringify(payload)).slice(0, 16));
}
const day = '2026-12-12';
const scoreTool = fileURLToPath(new URL('../tools/모티프선검증포집.mjs', import.meta.url));
const segment = /^seg-\d+-\d+\.jsonl$/;
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-capture-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const spoolDir = path.join(dir, 'spool');
  const read = () => fs.readdirSync(spoolDir).filter(n => segment.test(n))
    .map(n => fs.readFileSync(path.join(spoolDir, n), 'utf8')).join('');
  return { dir, spoolDir, read, records: () => read().trim().split('\n').filter(Boolean).map(s => JSON.parse(s)) };
}

test('수집과 합성 노트의 두 판정이 원문 없이 스풀과 원장 검증을 거쳐 서로 다른 규칙으로 남는다', async t => {
  const { 운영선판정 } = await import('../tools/수집서버/lib/판정.mjs');
  const { L0L1채점보조 } = await import('../tools/대표노트채점.mjs');
  const { spoolDir, read, records } = fixture(t);
  for (const [key, value] of Object.entries({ SYNK_SPOOL_IN_TEST: '1', SYNK_LEARNING_SPOOL_DIR: spoolDir,
    SYNK_TIER4_TRACE_V1: 'on', SYNK_AGENT_LOOP_V1: 'on' })) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  const card = { id: 'private-a', title: '비공개 공고', url: 'https://private.example/notice/7' };
  await 운영선판정({ section: 'info', cards: [card, { ...card, id: 'private-b' }] }, { skipL1: true });
  for (const sure of [true, false]) {
    await L0L1채점보조({ 받아적은글: '비공개 대사' + sure, 초: 2 }, { id: 'private-spec', line: '비공개' }, {}, {
      코치결과: { sure }, 메타: { 출처: '합성' }, env: { SYNK_DECISION_MODEL: 'off' },
    });
  }
  await capture.flushLearningCaptures();
  const rows = records();
  assert.equal(rows.length, 4);
  assert.doesNotMatch(read(), /비공개|private/);
  for (const row of rows) {
    const [{ args }] = recordToRpcCalls(row);
    const canonical = [args.p_state_snapshot, args.p_candidate_actions, args.p_chosen_action].map(v => JSON.stringify(v)).join(':') + ':';
    assert.equal(inspectCanonicalPayload(canonical, 'TRACE'), 'SCRUBBED_VERIFIED');
  }
  for (const [source, menu] of [['collect_l0_judge', ['filtered', 'review']], ['coach_note_l0', ['pass', 'needs_fix']]]) {
    const pair = rows.filter(row => row.source === source);
    assert.equal(pair.length, 2);
    const inputs = pair.map(row => {
      assert.deepEqual(row.candidateActions, menu);
      return sovereignInput(row.taskSignature, row.stateSnapshot, 'choice', row.candidateActions);
    });
    assert.notEqual(inputs[0].featureKey, inputs[1].featureKey);
    assert.deepEqual(new Set(pair.map(row => row.chosenAction.verdict)), new Set(menu));
  }
});

function score(dir, spoolDir, study, filename = 'study.json') {
  const input = path.join(dir, filename);
  fs.writeFileSync(input, JSON.stringify(study, null, 2) + '\n');
  const files = ['stdout', 'stderr'].map(name => path.join(dir, name));
  const fds = files.map(file => fs.openSync(file, 'w'));
  const result = evaluatePhase0Study(study);
  try {
    const child = spawnSync(process.execPath, [scoreTool, '--채점', input], {
      env: { ...process.env, SYNK_MOTIF_EVAL_SPOOL_DIR: spoolDir }, stdio: ['ignore', ...fds],
    });
    assert.ifError(child.error);
    assert.equal(child.status, result.pass ? 0 : 1);
  } finally { fds.forEach(fd => fs.closeSync(fd)); }
  assert.equal(fs.readFileSync(files[0], 'utf8'), JSON.stringify(result, null, 2) + '\n');
  assert.equal(fs.readFileSync(files[1], 'utf8'), result.pass ? '6대 관문 모두 합격\n' : '불합격 관문: ' + result.failed.join(', ') + '\n');
}

test('팁 장부는 성공한 행만 포집하고 제목, 사유, 외부 ID와 메모는 스풀에 쓰지 않는다', async t => {
  const { dir, spoolDir, read, records } = fixture(t);
  const require = createRequire(import.meta.url);
  const file = require.resolve('../tools/크레딧작업/팁적용안.js');
  const old = process.env.SYNK_TIP_CACHE;
  const cached = require.cache[file];
  process.env.SYNK_TIP_CACHE = dir;
  delete require.cache[file];
  t.after(() => {
    if (old === undefined) delete process.env.SYNK_TIP_CACHE;
    else process.env.SYNK_TIP_CACHE = old;
    if (cached) require.cache[file] = cached;
    else delete require.cache[file];
  });
  const tip = require(file);
  const 줄 = ['시안', '기록', '기각', '기각', '잘못된 값'].map((판단, i) => ({
    row: i + 1, 게시물ID: 'privatePost' + i, 판단, 종류: ['디자인 참고', 'AI 작업 팁', '도구·서비스'][i] || '기타',
    제목: i === 2 ? '비공개 로봇 자료' : '비공개 제목', 메모: '비공개 메모', 사유: '비공개 이유', 링크: 'https://private.invalid/',
  }));
  for (const item of 줄) fs.mkdirSync(path.join(dir, item.게시물ID));
  // 답의 종류, 제목과 다른 원래 행으로 측정한다. 공백 정리와 구분자까지 합쳐 각각 39, 40, 160자다.
  const 원본 = 줄.map(({ row, 게시물ID, 제목 }) => ({ row, 게시물ID, 제목 }));
  원본[0].링크 = 'https://github.com/private';
  원본[0].제목 = 원본[0].제목.padEnd(39, '글');
  원본[1].링크 = 'https://figma.com/private';
  const 재료 = [
    { row: 3, 본문: '본문', 받아쓰기: '글'.repeat(160 - 원본[2].제목.length - 8) },
    { row: '2', 본문: '글'.repeat(40 - 원본[1].제목.length - 3) },
  ];
  const { 힌트 } = await tip.L1팁트리아지(원본, 재료, { env: {} });
  const result = await tip.사후({ 글: JSON.stringify({ 줄 }) }, { 줄: 원본, 재료, 트리아지힌트: 힌트 }, {
    루트: dir, spoolDir, 알림() {},
    실행: (_, args) => ({ code: args[1] === 'review' && args[2].includes('privatePost3') ? 1 : 0, stdout: '[]' }),
  });
  assert.equal(result.기록, 3);
  const rows = records();
  assert.deepEqual(rows.map(r => r.chosenAction.choice), ['draft', 'record', 'reject']);
  assert.deepEqual(rows.map(r => r.stateSnapshot), [
    { category: 'tool', enforce: false, bucket: 'short' },
    { category: 'design', enforce: false, bucket: 'medium' },
    { category: 'frozen', enforce: true, bucket: 'long' },
  ]);
  for (const [i, row] of rows.entries()) {
    assert.deepEqual([row.source, row.businessUnit, row.taskSignature, row.executionLayer, row.provider],
      ['tip_triage', 'SHIFT', 'motif.tip_triage.verdict',
        ...(i === 2 ? ['L0_CODE', 'shift-deterministic-triage'] : ['L2_SYSTEM2_LLM', 'claude-tip-judge'])]);
    assert.deepEqual(row.candidateActions, ['draft', 'record', 'reject']);
    assert.equal(row.trace_id, privateTraceId('tip_triage:' + 줄[i].게시물ID, row));
    assert.equal(recordToRpcCalls(row).length, 1);
  }
  assert.doesNotMatch(read(), /private|비공개|로봇|사유|메모|링크/i);
  const rehearsal = rehearseMultiEngine(rows.map((r, i) => ({
    task: r.taskSignature, provider: r.provider, execution_layer: r.executionLayer, epoch: i+1,
    features: r.stateSnapshot, choices: r.candidateActions, label: r.chosenAction.choice,
  })));
  assert.equal(rehearsal.eligible, 1, '동결 규칙으로 기각한 한 건만 자체 정답');
  assert.equal(rehearsal.skipped, 2, '사람이 확정하지 않은 Claude 출력은 제외');
  assert.equal(힌트[3].L0.결정판단, '기각');
  assert.equal(힌트[1].L0.결정판단, null);
  힌트[3].L0.결정판단 = null;
  await tip.사후({ 글: JSON.stringify({ 줄: [줄[2]] }) }, { 줄: [원본[2]], 재료, 트리아지힌트: 힌트 }, {
    루트: dir, spoolDir, 알림() {}, 실행: () => ({ code: 0, stdout: '[]' }),
  });
  assert.equal(records().length, 4);
  assert.equal(records().at(-1).executionLayer, 'L2_SYSTEM2_LLM');
});

test('구형 사내 검수만 닫힌 항목으로 복원하고 새 판정과 특징을 우선한다', () => {
  const row = { task_signature: 'guard.review.p1_resolved', model_provider_id: 'internal-review-capture',
    execution_layer: 'L2_SYSTEM2_LLM', state_snapshot: { note: '비공개 원문' },
    candidate_actions: [{ text: '비공개 지적' }], chosen_action: { verifiedByReview: true, 잘림: true } };
  const fresh = { ...row, state_snapshot: { category: 'test' }, candidate_actions: ['resolved', 'unresolved'],
    chosen_action: { verdict: 'unresolved', verifiedByReview: true } };
  const result = rehearseMultiEngine([
    ...[row, fresh].flatMap(r => Array.from({ length: 25 }, (_, i) => ({ ...r, epoch: i+1 }))),
    { ...row, epoch: 26, model_provider_id: 'claude-tip-judge' },
    { ...row, epoch: 27, candidate_actions: [{}, 'resolved'] },
  ]);
  assert.equal(result.eligible, 50);
  assert.equal(result.skipped, 2);
  assert.equal(result.canary.length, 2);
  assert.deepEqual(JSON.parse(result.canary.find(r => r.label === 'resolved').featureKey),
    { category: 'quality', findingCount: 1, truncated: true });
  assert.deepEqual(JSON.parse(result.canary.find(r => r.label === 'unresolved').featureKey), { category: 'test' });
  assert.doesNotMatch(JSON.stringify(result), /비공개/);
  assert.match(multiEngineExtractionSql, /old_review and closed_features = '\{\}'::jsonb/);
  assert.match(multiEngineExtractionSql, /old_review and not has_human and not \(action \? 'verdict'\)/);
});

test('빈 발의도 한국 시각 오전과 오후가 서로 다른 원장 행으로 남는다', async t => {
  const { dir, spoolDir, records } = fixture(t);
  const env = { SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(dir, 'ledger.json') };
  for (const hour of ['06', '18']) {
    assert.equal(await autonomy(['돌리기', '--json'], {
      repo: dir, spoolDir, env, now: Date.parse(day + 'T' + hour + ':00:00+09:00'), log() {},
    }), 0);
  }
  const rows = records();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(r => r.seed).sort(), ['am', 'pm'].map(slot => `motif:origin_autonomy:${day}:${slot}:${sha('[]')}`));
  assert.ok(rows.every(r => r.chosenAction.route === 'idle_no_proposal'));
  assert.equal(new Set(rows.map(r => recordToRpcCalls(r)[0].args.p_trace_id)).size, 2);
});

test('공모 판정과 수동 제외는 닫힌 범주와 결과만 남기고 제목에서 만든 시드도 감춘다', async t => {
  const { dir, spoolDir, records, read } = fixture(t);
  const { 자격확인, 수동제외, 열쇠, 판정읽기 } = createRequire(import.meta.url)('../tools/lib/contest-eligibility.cjs');
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1',
    만나이: 40, 사는곳: ['춘천'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: [] }));
  const 후보 = ['일반', '학생', '지역'].map((kind, i) => ({ 제목: '비공개' + kind, 주소: 'https://private.example.kr/' + i }));
  const 글 = ['응모자격: 대한민국 국민 누구나 응모할 수 있습니다.', '참가대상: 재학생 한정', '응모자격: 만 14세 이상 제천시민'];
  const result = await 자격확인(dir, 후보, { spoolDir, useDecisionLayer: true, env: {},
    fetchPage: async url => ({ 됨: true, 글: '<p>' + 글[Number(url.at(-1))] + '</p>' }),
    첨부읽기: async () => ({ 글: '', 본: [] }),
    carbon: async () => ({ text: JSON.stringify({ cases: [{ id: 열쇠(후보[2].제목), quote: '만 14세 이상 제천시민',
      누구나: false, 지역: ['제천'], 학생만: false, 직장인만: false, 단체만: false, 최소나이: 14, 최대나이: -1, 현장지역: [] }] }) }),
  });
  assert.deepEqual([result.checked, result.l0], [3, 2]);
  const 추가 = ['읽기실패', '카본실패', '조기마감'].map((kind, i) => ({ 제목: '비공개' + kind, 주소: 'https://private.example.kr/' + i }));
  const 조기마감quote = '신규 참가 신청은 조기 마감되었습니다';
  await 자격확인(dir, 추가, { spoolDir, batchSize: 1, useDecisionLayer: false, env: {},
    fetchPage: async url => url.endsWith('/0') ? { 됨: false }
      : { 됨: true, 글: '<p>응모자격: 별도 문의. ' + (url.endsWith('/2') ? 조기마감quote : '') + '</p>' },
    첨부읽기: async () => ({ 글: '', 본: [] }),
    carbon: async ({ prompt }) => {
      if (!prompt.includes(조기마감quote)) throw Error('카본 호출 실패');
      return { text: JSON.stringify({ cases: [{ id: 열쇠(추가[2].제목), quote: '', 조기마감: true, 조기마감quote }] }) };
    },
  });
  const 판정 = 추가.map(c => 판정읽기(dir).items[열쇠(c.제목)]);
  assert.deepEqual(판정.map(p => p.status), ['확인 필요', '확인 필요', '안 됨']);
  assert.match(판정[0].reason, /읽지 못했다/);
  assert.match(판정[1].reason, /카본 확인 실패/);
  assert.equal(판정[2].공고.조기마감, true);
  const k = '비공개수동';
  assert.equal(수동제외(dir, k, '개인 사정', new Date(), { spoolDir }).by, '수동');
  await capture.flushLearningCaptures();
  const rows = records();
  assert.equal(rows.length, 5);
  for (const row of rows) {
    assert.deepEqual([row.businessUnit, row.taskSignature], ['CONTENTS', 'motif.contest_elig.verdict']);
    assert.deepEqual(row.candidateActions, ['eligible', 'ineligible', 'needs_review']);
    assert.match(row.seed, /^[a-f0-9]{64}$/);
  }
  const traces = rows.filter(r => r.recordKind === 'decision_trace');
  assert.equal(traces.length, 4);
  const closed = traces.find(r => r.stateSnapshot.enforce);
  assert.deepEqual(closed.stateSnapshot, { category: 'other', enforce: true });
  assert.deepEqual(closed.chosenAction, { verdict: 'ineligible' });
  assert.equal(closed.trace_id, privateTraceId('contest_elig:' + 열쇠(추가[2].제목), closed));
  for (const [i, category] of ['anyone', 'student_only', 'other'].entries()) {
    const row = traces.find(r => !r.stateSnapshot.enforce && r.stateSnapshot.category === category);
    assert.deepEqual(row.stateSnapshot, { category, enforce: false, ...(i < 2 && { urgent: false }) });
    assert.equal(row.source, i < 2 ? 'contest_l0_eligibility' : 'contest_eligibility');
    assert.equal(row.trace_id, privateTraceId((i < 2 ? 'contest_l0:' : 'contest_elig:') + 열쇠(후보[i].제목), row));
    assert.deepEqual(row.chosenAction, { verdict: i === 0 ? 'eligible' : 'ineligible' });
    assert.deepEqual([row.executionLayer, row.provider], i < 2 ? ['L0_CODE', 'internal-contest-l0'] : ['L2_SYSTEM2_LLM', 'carbon-contest-elig']);
  }
  const diff = rows.find(r => r.source === 'contest_manual_exclude');
  assert.equal(diff.diff_id, capture.deterministicUuid('diff:contest_manual:' + k));
  assert.deepEqual(diff.stateSnapshot, { category: 'other', enforce: true });
  const [, { args }] = recordToRpcCalls(diff);
  assert.deepEqual([args.p_actor_role, args.p_verified_by_test, args.p_ai_draft_payload, args.p_human_final_payload],
    ['FOUNDER_DIRECTOR', true, { choice: 'needs_review' }, { choice: 'ineligible' }]);
  assert.doesNotMatch(read(), /비공개|개인 사정|춘천|제천|private|재학생|국민|나이|신청자/);
  t.mock.method(capture, 'captureTasteDiff', () => { throw Error('spool offline'); });
  assert.equal(수동제외(dir, k, '새 사유').status, '안 됨');
});

test('네 포집기의 원문 비노출, 드레인 변환, 네 엔진의 정식 시그니처와 적격 건수', async t => {
  if (process.env.SYNK_CORTEX_NATIVE === 'require') {
    const pin = verifyPinnedBinary();
    assert.ok(pin.available, pin.reason);
  }
  const { dir, spoolDir, read, records } = fixture(t);
  const line = { id: 'private-line', 원문: '개인 문장 예시', 번역: 'Private translation' };
  const options = { spoolDir, 언어코드: 'en-US', 연결: { tryDecideScore: async () => ({
    ok: true, provider: 'fixture', answers: { l0: { score: 3 } },
  }) } };
  await L1문법선필터([line, { 원문: '다른 문장', 글: '' }], options);
  const signal = { 종류: '신호', 유형: '숏폼 정책', 공식: true, 플랫폼: '유튜브 쇼츠', 제목: '비공개 제목', 작성자: '비공개 작성자',
    원천id: 'private-source', url: 'https://private.example/policy' };
  const shift = { 상태폴더: path.join(dir, 'shift'), 날짜: day, spoolDir };
  await 적재([signal], { ...shift, 마른: true });
  await 적재([], shift);
  await 적재([signal, { 종류: '신호', 제목: 'AI 작업 책상' }], shift);

  const study = createSyntheticPhase0Study();
  study.participants[0].note = 'private-participant';
  score(dir, spoolDir, study);
  const input = path.join(dir, 'cards.json');
  fs.writeFileSync(input, JSON.stringify({ cards: [{ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', size: '큼', title: '비공개 제안' }] }));
  const env = { SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(dir, 'ledger.json') };
  const args = ['돌리기', '--입력', input, '--json'];
  let cycle;
  const opts = { spoolDir, repo: dir, env, now: Date.parse(day + 'T03:00:00Z'), log: s => { cycle = JSON.parse(s); } };
  await autonomy([...args, '--드라이런'], opts);
  await autonomy(args, { ...opts, env: { ...env, SYNK_ORIGIN_AUTONOMY_V3: 'off' } });
  assert.equal(await autonomy(args, opts), 0);
  await capture.flushLearningCaptures();
  const rows = records();
  assert.equal(rows.length, 4);
  const text = read();
  for (const raw of [line.id, line.원문, line.번역, '다른 문장', signal.제목, signal.작성자, signal.원천id, signal.url,
    'AI 작업 책상', 'private-participant', study.participants[0].participant_id, '비공개 제안', dir]) assert.ok(!text.includes(raw));
  const bySource = Object.fromEntries(rows.map(r => [r.source, r]));
  const local = bySource.locale_grammar_prefilter, triage = bySource.shift_signal_triage;
  assert.deepEqual(local.stateSnapshot, { lang: 'en', totalLines: 2, l0FailedCount: 1 });
  assert.deepEqual(local.chosenAction, { route: 'mixed_route', confidentCount: 1, system2Count: 1 });
  assert.deepEqual([local.provider, local.executionLayer], ['fixture', 'L1_EXTERNAL_DECISION']);
  assert.match(local.seed, /^fluency:prefilter:[0-9a-f]{64}$/);
  assert.deepEqual(triage.stateSnapshot, { totalInputs: 2, newSignals: 1, newBottlenecks: 0, newOpportunities: 0 });
  assert.deepEqual(triage.chosenAction, { route: 'mixed_batch', frozenCount: 1, policyAlertCount: 1, fastTrackCount: 0, rejectedCount: 0 });
  assert.match(triage.seed, /^motif:shift_triage:2026-12-12:[0-9a-f]{64}$/);
  assert.deepEqual(bySource.motif_phase0_eval.chosenAction, { verdict: 'pass_all_gates', failedGateCount: 0 });
  const inputSha256 = sha(fs.readFileSync(path.join(dir, 'study.json'), 'utf8'));
  assert.equal(bySource.motif_phase0_eval.seed, 'motif:phase0_eval:' + sha(JSON.stringify({ inputSha256, pass: true, failed: [] })));
  assert.deepEqual(bySource.origin_autonomy_v3.chosenAction, { route: 'require_owner_approval', admittedCount: 0, approvalRequiredCount: 1 });
  assert.equal(bySource.origin_autonomy_v3.seed, 'motif:origin_autonomy:' + day + ':pm:' + sha(JSON.stringify(
    cycle.decisions.map(d => [d.cycle, d.status, d.ledger_key || '']))));
  function checkTrace(args, row) {
    assert.equal(args.p_task_signature, row.taskSignature);
    const payload = [
      JSON.stringify(args.p_state_snapshot), JSON.stringify(args.p_candidate_actions),
      JSON.stringify(args.p_chosen_action), args.p_escalated_reason ?? '',
    ].join(':');
    assert.equal(inspectCanonicalPayload(payload, 'TRACE'), 'SCRUBBED_VERIFIED', row.source);
  }
  await t.test('네 포집기의 실제 스풀을 드레인 인수로 변환해 c20 TRACE로 조립하면 모두 통과한다', () => {
    for (const row of rows) {
      const calls = recordToRpcCalls(row, { salt: 'a'.repeat(64) });
      assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_internal_trace']);
      assert.ok(row.candidateActions.includes(row.chosenAction.route ?? row.chosenAction.verdict));
      checkTrace(calls[0].args, row);
    }
  });

  await capture.captureTasteDiff({ spoolDir, seed: 'vote', source: 'pairwise', taskSignature: 'taste.pairwise.vote',
    aiDraftPayload: { choice: 1 }, humanFinalPayload: { choice: 2 }, tags: ['vote'] });
  await capture.captureTasteDiff({ spoolDir, seed: 'pick', source: 'goreusim', taskSignature: 'taste.goreusim.image',
    stateSnapshot: { 후보: ['a', 'b'] }, aiDraftPayload: { 고름: ['b'] }, humanFinalPayload: { 고름: ['a'] },
    rejectedAlternatives: ['b'] });
  await capture.captureDecisionTrace({ spoolDir, seed: 'review', source: 'review_patch_resolved',
    taskSignature: 'guard.review.p1_resolved', chosenAction: { resolved: true } });
  const captured = Object.fromEntries(records().map(row => [row.seed, row]));
  for (const seed of ['vote', 'pick', 'review']) {
    const row = captured[seed];
    assert.ok(row, seed);
    const calls = recordToRpcCalls(row, { salt: 'a'.repeat(64) });
    const expected = ['system_ingest_internal_trace'];
    if (seed !== 'review') expected.push('system_ingest_internal_human_diff');
    assert.deepEqual(calls.map(c => c.rpc), expected, seed);
    checkTrace(calls[0].args, row);
    assert.deepEqual(calls[0].args.p_candidate_actions, seed === 'pick' ? ['a', 'b'] : []);
    if (seed === 'review') continue;
    const { args } = calls[1];
    const payload = [args.p_ai_draft_payload, args.p_human_final_payload,
      args.p_rejected_alternatives, args.p_taste_or_error_tags].map(value => JSON.stringify(value)).join(':');
    assert.equal(inspectCanonicalPayload(payload, 'DIFF'), 'SCRUBBED_VERIFIED', row.source);
  }
  const scan = weekly.scanSpool(spoolDir);
  if (process.env.SYNK_CORTEX_NATIVE === 'require') assert.equal(scan.engine, 'rust');
  assert.equal(scan.records.active, 7);
  assert.equal(scan.unreadableLines, 0);
  for (const [engine, signatures] of Object.entries({
    'SYNK-Taste-1': ['taste.pairwise.vote', 'taste.goreusim.image'],
    'SYNK-Fluency-1': ['fluency.locale_prefilter.verdict'],
    'SYNK-Motif-Policy-1': ['motif.shift_triage.verdict', 'motif.phase0_eval.verdict', 'motif.origin_autonomy.cycle'],
    'SYNK-Guard-1': ['guard.review.p1_resolved'],
  })) {
    const e = scan.engines[engine];
    assert.deepEqual(e.taskSignatures, Object.fromEntries(signatures.map(s => [s, 1])));
    assert.deepEqual([e.eligibleSamples, e.wouldQuarantine, e.taskSignatures.unregistered ?? 0], [signatures.length, 0, 0]);
  }
});

test('실전 판정 여섯 종류는 스풀에 원문 없이 남고 모두 내부 TRACE 스크럽과 엔진 배정을 통과한다', async t => {
  const { dir, spoolDir, records, read } = fixture(t);
  const externalId = '9123456789012345678', phone = '010-1234-5678';
  const secret = '비공개메모', mediaPath = path.join(dir, '비공개영상.mp4');
  const bundle = { name: mediaPath, prep: { 브랜드: 'synkbrief' } };
  const result = { 결과: '작은 흠', 메모: secret, 갈래: [secret], 독립검수: secret, 파일: [{ 경로: mediaPath, 해시: sha('video') }] };
  const blind = { 이름: secret, 화면들: [{ 파일: mediaPath, 지문: sha('frame') }, { 본보기: true, 지문: secret }],
    모음: { 낱장: ['기각', '고쳐서 냄', '그대로 냄'].map(판정 => ({ 판정, 약점: secret })), 쌍: [{}] }, 반복약점: [secret] };
  const eye = { 눈: 'opus', 편: mediaPath, 의도: secret, 참고: [secret] };
  await 포집최종확인판정(bundle, result, { spoolDir });
  await 포집미학맹검판정(eye, blind, { spoolDir });
  await 포집미학맹검판정({ ...eye, 적중시험: dir }, blind, { spoolDir });
  await 포집미학맹검판정(eye, { ...blind, 모음: { 낱장: [] } }, { spoolDir });

  const cardId = 'private-card-' + externalId;
  const board = path.join(dir, 'docs', '오리진', '판');
  fs.mkdirSync(board, { recursive: true });
  fs.mkdirSync(path.join(dir, 'tools'));
  fs.writeFileSync(path.join(dir, 'tools', '이해도검문.mjs'), '');
  fs.writeFileSync(path.join(board, cardId + '.md'), secret);
  const gate = inspectBoardCard({ mainRepo: dir, cardId, spoolDir, enforce: true,
    spawnSyncImpl: () => ({ status: 2, stdout: JSON.stringify({ pass: false, comprehension_preflight_score: 0.4326,
      blocked: [secret], parts: { existence: 1.2, verification: 0.5, clarity: -1 } }) }) });
  assert.ok(gate.ran && gate.hardBlocked);
  assert.equal(inspectBoardCard({ mainRepo: dir, cardId: 'missing', spoolDir }).ran, false);
  const diff = "diff --git a/tests/private.js b/tests/private.js\n--- a/tests/private.js\n+++ b/tests/private.js\n@@ -0,0 +1 @@\n+test.skip('" + secret + "', fn);\n";
  const guard = inspectTestWeakening({ workDir: dir, spoolDir,
    spawnSyncImpl: (_, args) => ({ status: 0, stdout: args.includes('diff') ? diff : '' }) });
  assert.ok(guard.ran && guard.weakened);
  assert.equal(inspectTestWeakening({ workDir: dir, spoolDir, spawnSyncImpl: () => ({ status: 1 }) }).ran, false);
  await capture.flushLearningCaptures();
  assert.equal(records().length, 4);

  const now = Date.parse(day + 'T03:00:00Z');
  const inbox = [externalId, '8234567890123456789'].map((id, i) => ({
    id: 'private-inbox-' + i, channelId: 'channel', sourceAccountId: 'private-account', source: 'api:instagram',
    externalId: id, revision: 3, status: 'open', kind: 'comment', isOwnComment: i === 0, author: 'private-author',
    text: '저작권 침해로 신고하겠습니다 ' + phone + secret, remoteCreatedAt: new Date(now - 60000).toISOString(),
  }));
  const workspace = { inbox, channels: [{ id: 'channel', name: 'yuhobuilds', platform: 'instagram', url: 'https://www.instagram.com/yuhobuilds/' }],
    inboxProvider: { channels: [{ channelId: 'channel', enabled: true }] } };
  const deps = { stateDir: path.join(dir, 'state'), learningSpoolDir: spoolDir, now,
    client: { getWorkspace: async () => workspace, updateInbox: async () => ({}) },
    config: { maxGenerationsPerRun: 0 }, env: { NODE_TEST_CONTEXT: 'child-v8' },
    notifyImpl: async () => ({ ok: true }), dmIndex: { posts: new Map(), keywordsByAccount: new Map() } };
  const run = mode => comments.run({ mode, hours: 72 }, deps);
  assert.equal((await run('dry')).code, 0);
  assert.equal(records().length, 4);
  const live = await run('run');
  assert.equal(live.code, 0);
  assert.equal(records().length, 6, JSON.stringify(live.report.counts));
  assert.equal((await run('run')).report.counts.already_processed, 2);
  const rows = records();
  assert.equal(rows.length, 6);
  const raw = read();
  for (const text of [secret, '비공개영상', '저작권 침해', phone, ...inbox.map(x => x.externalId),
    'private-account', 'private-inbox', 'private-author', 'private-card', 'tests/private.js', dir, sha('video'), sha('frame')]) {
    assert.ok(!raw.includes(text), '스풀 원문 노출');
  }

  const byTask = Object.fromEntries(rows.map(row => [row.taskSignature, row]));
  const final = byTask['taste.final_check.verdict'];
  assert.deepEqual(final.stateSnapshot, { brand: 'synkbrief', bundleDigest: sha(mediaPath), videoCount: 1, mediaDigest: sha(sha('video')) });
  assert.deepEqual(final.chosenAction, { verdict: 'minor_defect', defectCount: 1, hasIndependentReview: true });
  assert.equal(final.trace_id, privateTraceId('final_check:' + mediaPath + ':' + sha('video') + ':작은 흠', final));
  const aesthetic = byTask['taste.blind_aesthetic.verdict'];
  assert.equal(aesthetic.provider, 'opus-blind-eye');
  assert.deepEqual(aesthetic.chosenAction, { verdict: 'reject', shipAsIsCount: 1, fixThenShipCount: 1, rejectCount: 1 });
  assert.deepEqual(aesthetic.stateSnapshot, { targetDigest: sha(mediaPath), eye: 'opus', itemCount: 3, pairCount: 1, repeatedWeaknessCount: 1 });
  assert.equal(aesthetic.trace_id, privateTraceId('blind_aesthetic:opus:' + mediaPath + ':' + sha('frame'), aesthetic));
  const preflight = byTask['guard.comprehension.preflight'];
  assert.deepEqual(preflight.stateSnapshot, { cardDigest: sha(cardId), structured: false, enforce: true,
    existenceMilli: 1000, verificationMilli: 500, clarityMilli: 0, forbiddenCount: 1 });
  assert.deepEqual(preflight.chosenAction, { verdict: 'hard_block', scoreMilli: 433, reasonCode: 'forbidden' });
  const weakening = byTask['guard.test_weakening.verdict'];
  assert.deepEqual(weakening.stateSnapshot, { diffDigest: sha(diff), findingCount: 1, truncated: false });
  assert.deepEqual(weakening.chosenAction, { verdict: 'weakened', kinds: ['skip_added'] });
  const triage = byTask['fluency.sns_comment.triage'], safety = byTask['guard.sns_comment.safety'];
  assert.deepEqual(triage.chosenAction, { verdict: 'ignore', reasonCode: 'self_comment' });
  assert.equal(safety.chosenAction.verdict, 'escalated');
  for (const [i, row] of [triage, safety].entries()) {
    const key = 'instagram:private-account:' + inbox[i].externalId;
    assert.deepEqual(row.stateSnapshot, { commentDigest: sha(key), platform: 'instagram', persona: 'yuhobuilds', isChildReply: false });
    assert.equal(row.provider, 'internal-comment-rule');
    assert.equal(row.trace_id, privateTraceId('sns_comment:' + key + (i ? ':escalated:3' : ':ignored:3'), row));
  }
  for (const row of rows) {
    assert.match(row.seed, /^[0-9a-f]{64}$/);
    assert.ok(weekly.ALLOWED_TASK_SIGNATURES.has(row.taskSignature));
    assert.ok(row.candidateActions.includes(row.chosenAction.verdict));
    const calls = recordToRpcCalls(row);
    assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_internal_trace']);
    const { args } = calls[0];
    assert.equal(args.p_engine_source, 'ORIGIN_LOOP');
    assert.equal(args.p_execution_layer, row.taskSignature.startsWith('taste.') ? 'L2_SYSTEM2_LLM' : 'L0_CODE');
    const canonical = [args.p_state_snapshot, args.p_candidate_actions, args.p_chosen_action].map(v => JSON.stringify(v)).join(':') + ':';
    assert.equal(inspectCanonicalPayload(canonical, 'TRACE'), 'SCRUBBED_VERIFIED', row.taskSignature);
  }
  const scan = weekly.scanSpool(spoolDir);
  assert.equal(scan.records.active, 6);
  assert.equal(scan.unreadableLines, 0);
  for (const [engine, tasks] of Object.entries({
    'SYNK-Taste-1': ['taste.final_check.verdict', 'taste.blind_aesthetic.verdict'],
    'SYNK-Fluency-1': ['fluency.sns_comment.triage'],
    'SYNK-Guard-1': ['guard.sns_comment.safety', 'guard.comprehension.preflight', 'guard.test_weakening.verdict'],
  })) {
    const e = scan.engines[engine];
    assert.deepEqual(e.taskSignatures, Object.fromEntries(tasks.map(s => [s, 1])));
    assert.deepEqual([e.eligibleSamples, e.wouldQuarantine, e.taskSignatures.unregistered ?? 0], [tasks.length, 0, 0]);
  }
});

test('같은 판정의 재전송과 상태나 결과가 바뀐 재평가를 구분한다', async t => {
  const { spoolDir, records } = fixture(t);
  const trace = { seed: 'private-case', taskSignature: 'guard.test_weakening.verdict',
    stateSnapshot: { findingCount: 1 }, candidateActions: ['clean', 'weakened'], chosenAction: { verdict: 'clean' } };
  for (const change of [{}, { candidateActions: ['clean', null, 'clean', 'weakened'] },
    { stateSnapshot: { findingCount: 2 } }, { chosenAction: { verdict: 'weakened' } }, { strictIdentitySeed: true }]) {
    await capture.capturePrivateDecision(() => ({ ...trace, ...change }), spoolDir);
  }
  const ids = records().map(r => r.trace_id);
  assert.equal(ids[0], ids[1]);
  assert.equal(new Set(ids).size, 4);
  assert.equal(ids[4], capture.deterministicUuid('trace:private-case'));
});

test('미추적 시험의 경로 없이 약화 종류와 개수를 지문에 반영하고 댓글 자유 코드를 버린다', async t => {
  const { dir, spoolDir, records, read } = fixture(t);
  fs.mkdirSync(path.join(dir, 'tests'));
  for (const [name, mark] of [['hiddenA', 'skip'], ['hiddenB', 'skip'], ['hiddenB', 'only']]) {
    const file = 'tests/' + name + '.js';
    fs.writeFileSync(path.join(dir, file), `test.${mark}('hiddenTest', () => {})`);
    const r = inspectTestWeakening({ workDir: dir, spoolDir,
      spawnSyncImpl: (_, args) => ({ status: 0, stdout: args.includes('ls-files') ? file + '\0' : '' }) });
    assert.equal(r.findings.length, 1);
    await capture.flushLearningCaptures();
  }
  const [a, b, c] = records().map(r => r.stateSnapshot.diffDigest);
  assert.equal(a, b);
  assert.notEqual(b, c);
  for (const status of ['escalated', 'hold']) {
    await comments.포집댓글판정('test', {}, {}, { status, category: 'hiddenCategory', reason: 'hiddenReason' }, {}, spoolDir);
  }
  assert.equal(records()[3].chosenAction.category, 'other');
  assert.equal(records()[4].chosenAction.reasonCode, 'other');
  assert.doesNotMatch(read(), /hidden/);
});

test('게시 전 검사는 결정론 항목만 집계하고 불완전한 통과와 저장 안 함은 포집하지 않는다', async t => {
  const bundle = { name: '비공개편이름', dir: '/private/숨긴경로' };
  const record = { 파일: [{ 경로: bundle.dir + '/원본영상.mp4', sha256: sha('video') }] };
  const finding = (code, level) => ({ code, level, where: bundle.dir, message: '내부검사메시지' });
  const fix = finding('white', FIX), look = finding('layout', LOOK);
  const external = ['audio-audit', 'aesthetic'].flatMap(prefix =>
    [finding(prefix + '-error', FIX), finding(prefix + '-warning', LOOK)]);
  const keys = new Map();
  for (const [findings, opts, verdict, defectCount, findingCount] of [
    [[], {}, 'pass', 0, 0],
    [[look], {}, 'minor_defect', 0, 1],
    [[fix, look], {}, 'needs_fix', 1, 1],
    [external, {}, 'pass', 0, 0],
    [[look, ...external], {}, 'minor_defect', 0, 1],
    [[fix, ...external], {}, 'needs_fix', 1, 0],
    [[...Array(1001).fill(fix), ...Array(1002).fill(look)], {}, 'needs_fix', 1001, 1002],
    [[fix], { noSave: true }, null],
    [[], { skipOcr: true }, null],
    [[look, ...external], { skipOcr: true }, null],
    [[fix, ...external], { skipOcr: true }, 'needs_fix', 1, 0],
    [[], { skipAudioAudit: true }, 'pass', 0, 0],
  ]) {
    const { spoolDir, read, records } = fixture(t);
    const result = await 포집올리기전검사판정(bundle, record, findings, { ...opts, spoolDir });
    await capture.flushLearningCaptures();
    const rows = fs.existsSync(spoolDir) ? records() : [];
    if (verdict === null) {
      assert.ok(result.ok && result.skipped);
      assert.deepEqual(rows, []);
      continue;
    }
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal(row.source, 'pre_publish_gate');
    assert.equal(row.executionLayer, 'L0_CODE');
    assert.deepEqual(row.stateSnapshot, { category: 'quality', videoCount: 1, passed: verdict === 'pass',
      defectCount: Math.min(999, defectCount), findingCount: Math.min(999, findingCount),
      bundleDigest: sha(bundle.name), mediaDigest: sha(record.파일[0].sha256) });
    assert.deepEqual(row.candidateActions, ['pass', 'minor_defect', 'needs_fix']);
    assert.deepEqual(row.chosenAction, { verdict, defectCount: Math.min(99, defectCount), findingCount: Math.min(99, findingCount) });
    const seed = ['pre_publish_gate', bundle.name, record.파일[0].sha256, verdict, defectCount, findingCount].join(':');
    assert.equal(row.trace_id, privateTraceId(seed, row));
    const { featureKey } = sovereignInput(row.taskSignature, row.stateSnapshot, 'choice', row.candidateActions);
    if (keys.has(featureKey)) assert.equal(keys.get(featureKey), verdict);
    keys.set(featureKey, verdict);
    assert.doesNotMatch(read(), /[가-힣]|private|\.mp4|audio-audit|aesthetic/);
    const calls = recordToRpcCalls(row);
    assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_internal_trace']);
    const [{ args }] = calls;
    assert.equal(args.p_execution_layer, 'L0_CODE');
    const canonical = [args.p_state_snapshot, args.p_candidate_actions, args.p_chosen_action].map(v => JSON.stringify(v)).join(':') + ':';
    assert.equal(inspectCanonicalPayload(canonical, 'TRACE'), 'SCRUBBED_VERIFIED');
  }
  assert.deepEqual(new Set(keys.values()), new Set(['pass', 'minor_defect', 'needs_fix']));
});

test('게시 보상은 원래 시드로 원장 ID를 유지하고 지문과 허용된 특징만 스풀에 남긴다', async t => {
  const { spoolDir, records, read } = fixture(t);
  const postKey = 'yt:abc', seed = 'private-reward', traceSeed = 'private-parent';
  const reward = { postKey, seed, rewardHorizon: 'AD_WATCH_72H', rawOutcomeValue: 1, baseUnhintedScore: 0.4,
    meta: { platform: ' Instagram ', format: ' 쇼츠 ', hook: 'private-hook', brand: 'private-brand',
      channel: 'private-channel', folder: 'private-folder' }, spoolDir };
  await capture.captureDelayedReward(reward);
  await capture.captureDelayedReward({ ...reward, traceSeed, postKey: null, meta: { format: 'private-format' } });
  const rows = records();
  assert.equal(rows.length, 2);
  assert.doesNotMatch(read(), /yt:abc|private|쇼츠/);
  const own = rows.find(r => r.traceSeed === r.seed);
  const linked = rows.find(r => r.traceSeed !== r.seed);
  for (const row of rows) {
    assert.equal(row.seed, sha(seed));
    assert.equal(row.reward_id, capture.deterministicUuid('reward:' + seed));
  }
  assert.equal(own.postKey, sha(postKey));
  assert.equal(own.trace_id, capture.deterministicUuid('trace:' + seed));
  assert.deepEqual(own.meta, { platform: 'instagram', category: 'content' });
  const [trace, outcome] = recordToRpcCalls(own);
  const identity = { postKey: sha(postKey), horizon: reward.rewardHorizon };
  assert.deepEqual(trace.args.p_state_snapshot, { source: 'post_perf', ...identity, platform: 'instagram', category: 'content' });
  assert.deepEqual(trace.args.p_candidate_actions, ['poor', 'fair', 'good']);
  assert.deepEqual(trace.args.p_chosen_action, { ...identity, verdict: 'fair' });
  assert.equal(outcome.args.p_trace_id, own.trace_id);
  assert.equal(linked.postKey, null);
  assert.deepEqual(linked.meta, {});
  assert.equal(linked.traceSeed, sha(traceSeed));
  assert.equal(linked.trace_id, capture.deterministicUuid('trace:' + traceSeed));
  const calls = recordToRpcCalls(linked);
  assert.deepEqual(calls.map(c => c.rpc), ['system_ingest_delayed_reward']);
  assert.equal(calls[0].args.p_trace_id, linked.trace_id);
});

test('c22 내부 변환의 역할과 태그 한도, JS와 Rust가 보내는 RPC 경로와 본문 바이트가 일치한다', async t => {
  const { spoolDir } = fixture(t);
  const uuid = capture.deterministicUuid;
  const trace = { recordKind: 'decision_trace', trace_id: uuid('trace:a'), seed: 'a', source: 'final_check',
    taskSignature: 'taste.final_check.verdict', businessUnit: 'CONTENTS', executionLayer: 'L2_LLM', provider: 'internal-final-check',
    stateSnapshot: { brand: 'synkbrief', videoCount: 2 }, candidateActions: ['pass', 'needs_fix'], chosenAction: { verdict: 'pass' } };
  const diff = { recordKind: 'taste_human_diff', trace_id: uuid('trace:b'), diff_id: uuid('diff:b'), seed: 'b',
    source: 'goreusim', taskSignature: 'taste.goreusim.image', businessUnit: 'CONTENTS',
    aiDraftPayload: { 고름: ['B'] }, humanFinalPayload: { 고름: ['A'] }, rejectedAlternatives: ['B'], tags: ['이미지'] };
  const reward = { recordKind: 'delayed_reward', trace_id: uuid('trace:c'), reward_id: uuid('reward:c'), seed: 'c',
    rewardHorizon: 'AD_WATCH_72H', postKey: 'mock', rawOutcomeValue: 3.2, baseUnhintedScore: 1 };
  const good = [trace, reward, { ...reward, traceSeed: 'a', trace_id: trace.trace_id },
    { ...diff, source: 'review_patch_resolved' },
    { ...reward, source: 'custom', postKey: sha('ig:abc'), traceSeed: reward.seed, baseUnhintedScore: 0.4,
      meta: { platform: 'instagram', format: 'content' } },
    { ...reward, postKey: 'yt:abc', baseUnhintedScore: 0.75, meta: { format: ' 팁 ', hook: 'private' } },
    { ...reward, rawOutcomeValue: 0.000001, baseUnhintedScore: 0.20537862668430762, penaltyScore: 1e-7 }];
  assert.deepEqual(recordToRpcCalls(reward).map(c => c.rpc), ['system_ingest_internal_trace', 'system_ingest_delayed_reward']);
  assert.deepEqual(recordToRpcCalls(good[2]).map(c => c.rpc), ['system_ingest_delayed_reward']);
  assert.deepEqual(recordToRpcCalls(good[3]).map(c => c.rpc), ['system_ingest_internal_trace']);
  for (const [patch, role] of [
    [{}, 'FOUNDER_DIRECTOR'], [{ tags: ['ai_judge_vote'] }, 'REDTEAM_CRITIC'],
    [{ tags: ['ai_judge_vote', 'owner_vote'], verifiedByTest: false }, 'FOUNDER_DIRECTOR'],
    [{ tags: ['가'.repeat(1365), ''], verifiedByTest: 'false' }, 'FOUNDER_DIRECTOR'],
    [{ tags: Array(32).fill('x') }, 'FOUNDER_DIRECTOR'],
    ...['FOUNDER_DIRECTOR', 'INSTRUCTOR', 'MENTOR', 'COUNSELOR', 'REDTEAM_CRITIC'].map(actorRole =>
      [{ actorRole, tags: ['ai_judge_vote'] }, actorRole]),
  ]) {
    const row = { ...diff, ...patch };
    good.push(row);
    const [parent, child] = recordToRpcCalls(row);
    assert.equal(parent.rpc, 'system_ingest_internal_trace');
    assert.equal(parent.args.p_execution_layer, 'L3_HUMAN');
    assert.deepEqual(child, { rpc: 'system_ingest_internal_human_diff', args: {
      p_diff_id: diff.diff_id, p_trace_id: parent.args.p_trace_id, p_actor_role: role,
      p_ai_draft_payload: diff.aiDraftPayload, p_human_final_payload: diff.humanFinalPayload,
      p_rejected_alternatives: ['B'], p_taste_or_error_tags: row.tags, p_verified_by_test: row.verifiedByTest !== false,
    } });
  }
  for (const rpcName of ALLOWED_RPCS) {
    const rpcArgs = { p_trace_id: trace.trace_id, value: ['직접', 1] };
    const row = { rpcName, rpcArgs };
    if (rpcName === 'system_apply_scrub_verdict') {
      assert.throws(() => recordToRpcCalls(row), /RPC_NOT_ALLOWED/);
      continue;
    }
    assert.deepEqual(recordToRpcCalls(row), [{ rpc: rpcName, args: rpcArgs }]);
    good.push(row);
  }
  const bad = [null, false, 'USER_SELF', '', ['MENTOR']].map(actorRole => ({ ...diff, actorRole }));
  bad.push({ ...diff, tags: Array(33).fill('x') }, { ...diff, tags: ['가'.repeat(1365), 'x'] });
  for (const row of bad) assert.throws(() => recordToRpcCalls(row), 'actorRole' in row ? /actorRole 형식/ : /tags 한도/);
  const expected = good.flatMap(row => recordToRpcCalls(row)).map(({ rpc, args }) =>
    ({ path: '/rest/v1/rpc/' + rpc, body: Buffer.from(JSON.stringify(args)) }));

  // 실제 Rust 드레인이 보내는 순서와 원래 바이트를 받는다. 운영 서비스와 홈 스풀은 쓰지 않는다.
  const actual = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    actual.push({ path: req.url, body: Buffer.concat(chunks) });
    res.writeHead(204).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const nowMs = Date.now();
  fs.mkdirSync(spoolDir);
  fs.writeFileSync(path.join(spoolDir, 'seg-' + nowMs + '-1.jsonl'), [...good, ...bad].map(x => JSON.stringify(x)).join('\n') + '\n');
  const request = { requestId: 'c22-parity', cmd: 'ledger-drain', workspaceRoot: spoolDir, timeoutMs: 30000,
    payload: { nowMs, key: 'local-test', allowLocalhost: true, url: 'http://127.0.0.1:' + server.address().port } };
  const repo = fileURLToPath(new URL('../', import.meta.url));
  const args = ['ledger-drain', '--stdio-json'];
  // 핀이 갱신되기 전에도 현재 작업본을 대조한다. require 모드만 봉인된 실행 파일을 고집한다.
  const required = process.env.SYNK_CORTEX_NATIVE === 'require';
  const pin = verifyPinnedBinary();
  if (required) assert.ok(pin.available, pin.reason);
  const hasCargoWorkspace = fs.existsSync(path.join(repo, 'tools', 'Cargo.toml')) &&
    fs.existsSync(path.join(repo, 'tools', 'cortex-native', 'crates', 'cortex-cli', 'Cargo.toml'));
  const cargoMissing = !hasCargoWorkspace || spawnSync('cargo', ['--version'], { env: cargoEnv(), windowsHide: true }).error?.code === 'ENOENT';
  const pinned = required || (pin.available && cargoMissing);
  if (!pinned && cargoMissing) return t.skip('희소 사본 또는 cargo 미설치 환경에 봉인 실행 파일이 없음');
  const child = spawn(pinned ? pin.binPath : 'cargo', pinned ? args :
    ['run', '--locked', '--quiet', '--release', '--manifest-path', 'tools/Cargo.toml', '--bin', 'synk-cortex', '--', ...args],
    { cwd: repo, env: cargoEnv(), windowsHide: true, timeout: 300000 });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  let spawnError, inputError;
  child.once('error', e => { spawnError = e; });
  child.stdin.once('error', e => { inputError = e; });
  const closed = new Promise(resolve => child.once('close', resolve));
  child.stdin.end(JSON.stringify(request) + '\n');
  const code = await closed;
  if (!required && !pin.available && spawnError?.code === 'ENOENT') return t.skip('cargo와 설치된 실행 파일이 없음');
  assert.ifError(spawnError);
  assert.ifError(inputError);
  assert.equal(code, 0, stderr || stdout);
  const response = JSON.parse(stdout);
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.sent, good.length);
  assert.equal(response.result.quarantined, bad.length);
  assert.equal(actual.length, expected.length);
  for (const [index, call] of expected.entries()) assert.deepEqual(actual[index], call, 'RPC ' + index);
  assert.match(extractionSql, /t\.execution_layer in \('L2_SYSTEM2_LLM', 'L3_HUMAN'\)/);
  assert.match(extractionSql, /h\.actor_role='FOUNDER_DIRECTOR'/);
});

function checkLocaleTrace(row) {
  assert.equal(row.source, 'locale_check_verdict');
  assert.equal(row.taskSignature, 'fluency.locale_prefilter.verdict');
  assert.equal(row.businessUnit, 'CONTENTS');
  assert.match(row.seed, /^fluency:verdict:[0-9a-f]{64}$/);
  assert.deepEqual(row.candidateActions, ['all_pass', 'needs_review', 'mixed_verdict']);
  const [{ args }] = recordToRpcCalls(row, { salt: 'a'.repeat(64) });
  const text = [args.p_state_snapshot, args.p_candidate_actions, args.p_chosen_action].map(x => JSON.stringify(x)).join(':') + ':';
  assert.equal(inspectCanonicalPayload(text, 'TRACE'), 'SCRUBBED_VERIFIED');
}

test('기본 현지어 대조는 새로 본 줄만 한 번 포집하며 이은 줄과 L1은 중복하지 않는다', async t => {
  const { dir, spoolDir, records, read } = fixture(t);
  const 줄들 = ['used', 'first', 'second'].map(id => ({ id, 원문: '비공개 원문 ' + id, 글: 'private translation ' + id, 대조: '직역' }));
  const opts = {
    줄들, 문법만: true, 선필터: false, 문법모델: 'fixture', 언어이름: '영어', L1옵션: { spoolDir },
    이전결과: new Map([['used', { id: 'used', 판정: '거름망 통과', 문법: '정상', 번역: 줄들[0].글 }]]),
    부름: async () => JSON.stringify({ 줄: [{ id: 'first', 판정: '정상' }, { id: 'second', 판정: '어색', 문제: 'private-reason' }] }),
  };
  const result = await 대조하기(opts);
  assert.deepEqual(result.줄.map(z => z.판정), ['거름망 통과', '거름망 통과', '검수 필요']);
  assert.equal(records().length, 1);
  const [row] = records();
  checkLocaleTrace(row);
  assert.deepEqual(row.stateSnapshot, { lang: 'en', totalLines: 2, l0FailedCount: 0 });
  assert.deepEqual(row.chosenAction, { route: 'mixed_verdict', passCount: 1, reviewCount: 1 });
  assert.deepEqual([row.provider, row.executionLayer], ['fixture', 'L2_SYSTEM2_LLM']);
  const 항목지문 = 줄들.slice(1).map(z => sha(z.원문 + '\0' + z.글));
  await 포집현지어판정({ 언어코드: 'en', 총줄수: 2, 통과수: 1, 불합격수: 1, 항목지문, spoolDir });
  assert.equal(records()[1].trace_id, row.trace_id);
  await 대조하기({ ...opts, 이전결과: new Map(result.줄.map(z => [z.id, z])) });
  assert.equal(records().length, 2);
  await 대조하기({ ...opts, 선필터: true, L1옵션: { spoolDir, 연결: { tryDecideScore: async () => ({ ok: false }) } } });
  assert.deepEqual(records().slice(2).map(r => r.source), ['locale_grammar_prefilter']);
  for (const 총줄수 of [0, -1, 0.5, '1', NaN]) assert.equal(await 포집현지어판정({ 총줄수, spoolDir }), null);
  await 포집현지어판정({ 언어코드: dir, 총줄수: 1, 통과수: 1, 불합격수: 0, provider: dir, spoolDir });
  const pass = records().at(-1);
  checkLocaleTrace(pass);
  assert.deepEqual([pass.stateSnapshot.lang, pass.chosenAction.route], ['other', 'all_pass']);
  for (const raw of ['비공개 원문', 'private translation', 'private-reason', ...항목지문, dir]) assert.ok(!read().includes(raw));
});

test('몽골어 대조의 기본 판정과 L0 조기 종료는 출력과 종료 코드를 바꾸지 않고 한 번씩 포집한다', t => {
  const { dir, spoolDir, records, read } = fixture(t);
  const tool = fileURLToPath(new URL('../tools/몽골어대조.js', import.meta.url));
  const stub = `
    const local = require('node:module').createRequire(process.argv[1]);
    const stub = (id, exports) => { require.cache[local.resolve(id)] = { loaded: true, exports }; };
    stub('./lib/몽골어맞춤법.js', { 맞춤법검사: async () => ({ 의심: [], 허용: [] }) });
    stub('./lib/제미나이구독호출.js', { 부르기: async ({ model, schema }) =>
      ({ model, text: schema ? JSON.stringify({ 판정: '정상', 이유: '' }) : '인사' }) });
    require('node:module').runMain();`;
  for (const enabled of ['0', '1']) {
    const run = mode => {
      const output = path.join(dir, 'log');
      const fd = fs.openSync(output, 'w');
      try {
        const r = spawnSync(process.execPath, ['-e', stub, tool, '비공개 인사', 'Сайн байна уу' + (enabled === '1' ? ' {{name}}' : ''), '--구독'], {
          stdio: ['ignore', fd, fd], env: { ...process.env, SYNK_MN_LEDGER: path.join(dir, 'mn.jsonl'), GEMINI_GRAMMAR_MODEL: 'fixture',
            SYNK_ENABLE_L1_LOCALCHECK: enabled, SYNK_SPOOL_IN_TEST: '1', SYNK_LEARNING_SPOOL_DIR: spoolDir, SYNK_TIER4_TRACE_V1: mode },
        });
        assert.equal(r.status, 2, fs.readFileSync(output, 'utf8'));
      } finally { fs.closeSync(fd); }
      return fs.readFileSync(output, 'utf8');
    };
    assert.equal(run('off'), run('on'));
  }
  const all = records();
  assert.equal(all.length, 2);
  assert.deepEqual(all.map(r => [r.executionLayer, r.provider, r.stateSnapshot.l0FailedCount]),
    [['L2_SYSTEM2_LLM', 'fixture', 0], ['L0_CODE', 'l0-locale-rule', 1]]);
  for (const row of all) {
    checkLocaleTrace(row);
    assert.equal(row.stateSnapshot.lang, 'mn');
    assert.deepEqual(row.chosenAction, { route: 'needs_review', passCount: 0, reviewCount: 1 });
  }
  for (const text of ['비공개 인사', 'Сайн байна уу', '{{name}}', dir]) assert.ok(!read().includes(text));
});

test('문법 세 반환 경로, 같은 입력의 고정 ID, 빈 입력과 모티프 불합격', async t => {
  const { dir, spoolDir, records } = fixture(t);
  const opts = { spoolDir, 언어코드: '영어', 연결: { tryDecideScore: async () => ({ ok: false, reason: 'private-reason' }) } };
  await L1문법선필터([], opts);
  await L1문법선필터([''], opts);
  await L1문법선필터(['Example'], opts);
  await L1문법선필터(['Example'], opts);
  await L1문법선필터(['Example'], { ...opts, 연결: { tryDecideScore: async () => ({ ok: true, answers: { l0: { score: 3 } } }) } });
  score(dir, spoolDir, { participants: [{ participant_id: 'private-member' }] });
  const all = records();
  assert.equal(all.length, 5);
  const l0 = all.find(r => r.provider === 'l0-locale-rule');
  assert.equal(l0.executionLayer, 'L0_CODE');
  const fallback = all.filter(r => r.executionLayer === 'L2_SYSTEM2_LLM');
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].trace_id, fallback[1].trace_id);
  assert.equal(fallback[0].provider, 'system2-fallback');
  assert.equal(fallback[0].chosenAction.route, 'all_system2');
  const confident = all.find(r => r.executionLayer === 'L1_EXTERNAL_DECISION');
  assert.equal(confident.chosenAction.route, 'all_confident');
  assert.notEqual(confident.trace_id, fallback[0].trace_id);
  assert.equal(all.find(r => r.source === 'motif_phase0_eval').chosenAction.verdict, 'hold_failed_gate');
  assert.doesNotMatch(JSON.stringify(all), /private-member|private-reason|Example/);
});

test('모티프 합격 연구 두 건은 참가자 원문을 남기지 않고 서로 다른 ID로 기록된다', t => {
  const { dir, spoolDir, read, records } = fixture(t);
  const study = createSyntheticPhase0Study();
  for (const name of ['first', 'second']) {
    study.participants[0].note = 'private-note-' + name;
    score(dir, spoolDir, study, name + '.json');
  }
  const traces = records();
  assert.equal(traces.length, 2);
  assert.ok(traces.every(r => r.chosenAction.verdict === 'pass_all_gates'));
  assert.notEqual(traces[0].trace_id, traces[1].trace_id);
  assert.ok(!read().includes('private-note-') && !read().includes(study.participants[0].participant_id));
});

test('SHIFT는 빈 입력, 같은 파일과 이미 적재한 신호의 재처리를 포집하지 않는다', async t => {
  const { dir, spoolDir, records } = fixture(t);
  const opts = { 상태폴더: path.join(dir, 'shift'), 날짜: day, spoolDir };
  for (const input of [null, undefined, []]) {
    const result = await 적재(input, opts);
    assert.equal(result.요약.입력, 0);
  }
  const signal = { 종류: '신호', 유형: '숏폼 정책', 제목: '영상 정책 변경', 원천id: 'test-source' };
  const ingest = suffix => 적재([signal], {
    ...opts, 파일기록: { file_key: 'signals.jsonl', sha256: sha(JSON.stringify(signal) + suffix) },
  });
  assert.equal((await ingest('')).요약.신호새로, 1);
  assert.equal((await ingest('')).건너뜀, true);
  assert.equal((await ingest('\n')).요약.기적재건너뜀, 1);
  await capture.flushLearningCaptures();
  assert.deepEqual(records().map(r => r.chosenAction.route), ['admit_active']);
});

test('스풀이 막혀도 문법 판정, SHIFT 적재, 채점 출력, 오리진 결정 로그는 유지된다', async t => {
  const { dir, spoolDir } = fixture(t);
  fs.writeFileSync(spoolDir, 'occupied');
  const grammar = await L1문법선필터([''], { spoolDir });
  assert.equal(grammar.System2.length, 1);
  const result = await 적재([{ 종류: '신호', 제목: 'AI 작업 책상' }], { 상태폴더: path.join(dir, 'shift'), 날짜: day, spoolDir });
  assert.equal(result.요약.동결, 1);
  score(dir, spoolDir, {});
  const code = await autonomy(['돌리기', '--json'], {
    env: { SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(dir, 'ledger.json') },
    spoolDir, repo: dir, now: Date.parse(day + 'T03:00:00Z'), log: () => {},
  });
  assert.equal(code, 0);
  assert.ok(fs.existsSync(path.join(dir, '.tmp', '오리진', '자율엔진', day + '.jsonl')));
  assert.equal(fs.readFileSync(spoolDir, 'utf8'), 'occupied');
});

const nowMs = Date.parse('2026-12-14T00:00:00Z');
const excluded = 'EXCLUDED_SENSITIVE';
const verified = 'SCRUBBED_VERIFIED';
const uuid = 'a1b2c3d4-0212-3456-7890-123456789012';
const tokenPart = 'a'.repeat(32);
const sensitive = [
  'test+unit@example.invalid', '010-2345-6789', '010 2345 6789', '010.2345.6789', '0111234567',
  '+82 10-2345-6789', '+821023456789', '+821012345678', '82-10-2345-6789', '82-010-2345-6789',
  '01012345678', '02-1234-5678', '031-234-5678', '(02) 1234-5678',
  '010 - 2345 - 6789', '010. 2345. 6789', '010.2345-6789', '010. 2345 6789', '0102345.6789',
  '010.23456789', '010·2345·6789', '010_2345_6789', '010~2345~6789', '010-12345678', '0101234-5678',
  '0212345678', '0312345678', '070-1234-5678', '0507-1234-5678', '821012345678', '+82 (0)10-2345-6789',
  'Tel.010-2345-6789', 'tel-010-2345-6789', '1.010-2345-6789', '1.01012345678', 'call01012345678',
  'call010-2345-6789', '０１０－２３４５－６７８９', '010–2345–6789', '010\u200B1234\u200B5678',
  '010\u20601234\u20605678', '010\uFE0F1234\uFE0F5678', '010ㆍ2345ㆍ6789', '900101ㆍ1234567',
  '010・2345・6789', '010･2345･6789', '010ㅡ2345ㅡ6789', '0️⃣1️⃣0️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣',
  '010\u03012345\u00006789', '02.12345678', '070.12345678', '+82.1012345678',
  '080-123-4567', '1588-1234', '16441234', '1800 1234',
  '+976 9911 2233', '+97699112233', '00976-9911-2233', '+1 415-555-2671', '+1 (415) 555-2671',
  '+44 20 7946 0958', '+81-90-1234-5678', '415-555-2671', '(415) 555-2671', '415 555 2671',
  '415.555.2671', '4155552671', '1-415-555-2671', '9911 2233', '9911-2233', '99112233', '8811.2233',
  '2345-6789', '090-1234-5678', '138-0013-8000', '06 12 34 56 78', '020-79460958', '(03) 1234-5678',
  '91234-5678', '11 91234-5678', '(11) 98765-4321', '11-98765-4321', '98765-4321', '98765-43210',
  '347-1234567', '333-1234567', '07911-123456', '01223-123456', 'tel-20261213',
  '010-2025-2026', '02-2025-2026', '+82 10-2024-2025', '+852 2025-2028', '(010) 2024-2025', '+2025-2026',
  '010-20261213', '010-20261214', '02-20251231', '82-10-20261213', '+852-20261214',
  '+49 30 2026.12.14', '08-2026-12-14', '010-2026-12-14', '010-2026-12-14 12:34:56', '+1 415.555267100',
  '연락처010-20261213', 'p010-20261213', 'p02-20261213', 'a8210-20261213', 'c010-20261213', 'c02-20261213',
  'user_phone_20261213', 'contact-tel-20261213', 'memo-20261213 5678', '전화: 2025-2026', '전화번호 2026-12-14',
  '12345678', '123456789012345', '12345678-90123456', '2025-2031', '2026.12.14 (12)',
  '0 1 0 1 2 3 4 5 6 7 8', '0-1-0-1-2-3-4-5-6-7-8', '9.9.1.1.2.2.3.3',
  '9 0 0 1 0 1 - 1 0 0 0 0 0 0', '+ 9 7 6 9 9 1 1 2 2 3 3', '4 1 5 5 5 5 2 6 7 1',
  '90-01-01-1234567', '90.01.01-1000000', '1990-01-01-1234567',
  '10.01012345678', '123.0212345678', '1.9001011234567', '10.9001011234567',
  '001212-4000000', '950101-5000000', '900101 1234567', '951231-8000000', 'ID.950101-5000000',
  '951301-5000000', '950132-1000000', '950101 9000000',
  '900101 - 1234567', '900101.-1234567', '900101 . 1234567', 'No.3.900101-1234567',
  '９００１０１－１２３４５６７', '9001011234567', '900101.1234567', '180115.1234567', '951231.8000000',
  'sk-' + tokenPart, 'AIza' + tokenPart, 'sb_secret_' + tokenPart, 'sbp_' + tokenPart,
  'sbp_v0_' + 'a'.repeat(24), 'sbp_oauth_' + 'a-b_'.repeat(5),
  'Bearer ' + tokenPart, 'Bearer abc+def/ghi~jkl=1234567890', 'eyJ' + tokenPart + '.eyJ' + tokenPart + '.signature',
  uuid + '@example.invalid', 'sk-' + uuid, 'Bearer ' + uuid, uuid + ' 010-2345-6789',
  '900101 ' + uuid + ' 1234567', '+ (' + uuid + ')',
  '2026-12-14T12:34:56.9001011234567Z',
];
const safeFragments = [
  '82.1012345678', '0.501012345678', '0.0101234567', uuid,
  '00000000-0000-4000-8000-000000000000', 'a1b2c3d4-0102-3456-7890-123456789012',
  'ABCDEF02-1234-5678-ABCD-123456789012', 'anon_a01012345678f9c20011223344556677',
  'fluency:prefilter:A01012345678F9C200112233445566778899AABBCCDDEEFF0011223344556677',
  '2026-12-14T12:34:56.789Z', '2026-12-14T12:34:56+09:00', '2026-12-14 12:34:56', '2026-12-14T12:34:56',
  '2026.12.14', '2025-2026', '2025-2030', '1234567', 'facebook:1234567890123456',
  '900101, ' + uuid + ' 1234567',
  'all-astra63-batch1-be-20261213', 'all-astra63-batch1-be-r1-20261213', 'sep-talk-phase2r-c20-20261213',
  'docs/SHIFT/솔리오_매출관리_20261214.md', 'supabase/migrations/20261213184500_synk_phase2r.sql', '2026-12-14',
  '(2026-12-14)', '2026-12-14 ~ 2026-12-20', '2026-12-14 12:34:56 +0900', 'exit 1\n2026-12-14T12:34:56Z',
  '2026-12-14T12:34:56+09:00 3건', '0.12345 0.67891', 'inquiry-reply-core01-20261214', 'facebook:1234567890123456. ',
];

function checkCases(cases) {
  for (const [kind, payload, expected] of cases) {
    assert.equal(inspectCanonicalPayload(payload, kind, { nowMs }), expected, kind + ' ' + JSON.stringify(payload));
  }
}

function fragmentCases(text, expected) {
  return [
    ['TRACE', '{}:[]:{}:' + text, expected],
    ['SIGNAL', 'SPEECH:' + JSON.stringify({ value: text }), expected],
    ['DIFF', '{}:{}:[]:' + JSON.stringify([text]), expected],
  ];
}

test('평문과 JSON 문자열에서 식별자보다 이메일과 토큰을 먼저 검사하고 혼합 구분자 번호를 찾는다', () => {
  for (const [fragments, expected] of [[sensitive, excluded], [safeFragments, verified]]) {
    for (const text of fragments) {
      assert.equal(inspectRawTextFragment(text), expected, text);
      checkCases(fragmentCases(text, expected));
    }
  }
});

test('전화번호 앞뒤에 안전 토큰을 붙이거나 뒷자리를 날짜나 연도 범위로 바꿔도 격리한다', () => {
  const phones = ['010-2345-6789', '+82 10-1234-5678', '+976 9911 2233', '415-555-2671', '07911-123456'];
  const dates = ['2026-12-14', '2025-2026', '20261213'];
  const tokens = [...dates, '82.1012345678', '2026-12-14T12:34:56Z'];
  function assertExcluded(text) {
    assert.equal(inspectRawTextFragment(text), excluded, text);
    checkCases(fragmentCases(text, excluded));
  }
  for (const phone of phones) {
    assertExcluded(phone);
    // 마지막 한 묶음과 가입자 번호 전체를 각각 바꾼다.
    const prefixes = new Set([phone.replace(/[- ]\d+$/, ''), phone.replace(/[- ]\d{3,}(?:[- ]\d+)?$/, '')]);
    for (const sep of ['-', ' ', '.', '_']) {
      for (const token of tokens) {
        assertExcluded(token + sep + phone);
        assertExcluded(phone + sep + token);
      }
      for (const prefix of prefixes) {
        for (const date of dates) assertExcluded(prefix + sep + date);
      }
    }
  }
});

test('JSON 키, 중복 키, 이스케이프와 수치 표기를 검사하고 시각 키의 직계 정수만 면제한다', () => {
  const blocked = [
    '{"value":"9001011234567"}', '{"rrn":9001011234567}', '{"rrn":9001011234567.0}',
    '{"rrn":9001011234567e0}', '{"rrn":9001011234567.5}', '{"rrn":-9001011234567.5}',
    '{"rrn":90010112345.675e2}', '{"rrn":0.90010112345675e13}', '{"rrn":900101.1234567}',
    '{"rrn":-900101.1234567}', '{"m":"010\\n2345\\n6789"}', '{"m":"900101\\t1234567"}',
    '{"phone":821012345678}', '{"phone":821012345678.0}', '{"phone":8.21012345678e11}',
    '{"phone":1012345678}', '{"phone":1797000000}', '{"01012345678":1}', '{"a":"01012345678","a":1}',
    '{"email":"u\\u0040example.com"}', '{"u\\u0040example.com":false}', '{"ts":{"v":1801151234567}}',
    '{"ts":[[1801151234567]]}', '{"ts":[{"v":1801151234567}]}', '{"ts":"1801151234567"}',
    '{"ts":-1801151234567}', '{"ts":1601151234567}', '{"ts":1901151234567}', '{"ts":1801151234567.5}',
    '{"ts":1012345678}', '{"created_at":1012345678}', '{"call_time":1023456789}', '{"iat":-1797000000}',
    '{"ts":212345678}', '{"ts":1797000000.0}', '{"iat":1.797E9}', '{"ts":1801151234567e0}',
    '{"rrn":951231.8000000}', '{"rrn":-951231.8000000}', '{"rrn":900101.1000000}',
    '{"rrn":95123.18000000e1}', '{"rrn":9512318000000e-7}', '{"rrn":9.512318e5}',
    '{"rrn":6.00101109382e5}', '{"rrn":600101.109382}', '{"rrn":600101.10938200}',
    '{"rrn":50315.3123456}', '{"rrn":-50315.3123456}', '{"rrn":1212.4000000}', '{"rrn":101.3000000}',
    '{"rrn":5.03153123456e4}', '{"rrn":1.2124e3}',
    '{"tel":21234567}', '{"tel":212345678}', '{"tel":312345678}', '{"tel":7012345678}', '{"tel":50712345678}',
    '{"tel":99112233}', '{"tel":97699112233}', '{"tel":4155552671}', '{"tel":14155552671}',
    '{"v":123456789012345}', '{"v":-12345678.5}',
    '{"at":"2026-12-14T12:34:56.9001011234567Z"}',
  ];
  const allowed = [
    '{"iat":1797000000}', '{"\\u0069at":1797000000}', '{"iat":1700000000}',
    '{"ts": 1712151234567}', '{"ts":1801151234567}', '{"ts":1770101234567}', '{"createdAt":1801151234567}',
    '{"created_at_ms":1801151234567}', '{"ts":[1801151234567]}', '{"\\u0074s":1801151234567}',
    '{"v":{"ts":1801151234567}}', '{"pitch":82.1012345678}', '{"pitch":0.501012345678}', '{"pitch":0.0101234567}',
    '{"v":951231}', '{"v":1234567}', '{"v":1000000000000000}',
  ];
  checkCases([
    ...blocked.map(json => ['SIGNAL', 'SPEECH:' + json, excluded]),
    ...allowed.map(json => ['SIGNAL', 'SPEECH:' + json, verified]),
    ['TRACE', '{}:[]:{}:[9001011234567]', excluded],
    ['TRACE', '{}:[]:{}:{본인: 9001011234567}', excluded],
    ['TRACE', '{}:[]:{}:{본인: 통과}:[]:끝', verified],
    ['TRACE', '{}:[]:{}:{"ts":1801151234567}', excluded],
    ['TRACE', '{}:[900101, 1234567]:{}:', verified],
    ['TRACE', '{"ts":1801151234567}:[1801151234567]:{}:', excluded],
    ['TRACE', '{}:[]:{"email":"u\\u0040example.com"}:', excluded],
    ['DIFF', '{"ts":1801151234567}:{"v":1801151234567}:[]:[]', excluded],
    ['DIFF', '{}:{}:["900101","1234567"]:[]', verified],
    ['DIFF', '{}:{}:[{"phone":1012345678}]:[]', excluded],
    ['SIGNAL', 'call01012345678:{}', excluded],
  ]);
  const cutoff = 1801151234567 - 400 * 86_400_000;
  const payload = 'TEXT:{"ts":1801151234567}';
  assert.equal(inspectCanonicalPayload(payload, 'SIGNAL', { nowMs: cutoff }), verified);
  assert.equal(inspectCanonicalPayload(payload, 'SIGNAL', { nowMs: cutoff - 1 }), excluded);
});

test('원문 길이와 JSON 수치가 검사 가능한 상한을 넘으면 격리한다', () => {
  const payload = 'TEXT:{}'.padEnd(262_144);
  assert.equal(inspectCanonicalPayload(payload, 'SIGNAL'), verified);
  assert.equal(inspectCanonicalPayload(payload + ' ', 'SIGNAL'), excluded);
  checkCases([
    ['SIGNAL', 'TEXT:{"v":9007199254740991}', verified],
    ['SIGNAL', 'TEXT:{"v":9007199254740992}', excluded],
    ['SIGNAL', 'TEXT:{"v":-9007199254740992}', excluded],
  ]);
});

test('c20 슬롯은 정규화 전에 분리하고 RFC 8259 문법, 루트 타입, 깊이 64와 끝 위치를 검사한다', () => {
  const nested = depth => 'TEXT:{"v":' + '['.repeat(depth - 1) + 'null' + ']'.repeat(depth - 1) + '}';
  const badValues = [
    'NaN', 'Infinity', '-Infinity', '1e309', '01', '-01', '+1', '.1', '1.', '1e+', '0x10', 'TRUE',
    'true false', '/*comment*/null', 'undefined', '"a\nb"', '"\\q"', '"\\u12xz"', '"unterminated',
    '[1,]', '[,1]', '[1 2]', '{a:1}', '{"a" 1}', '{"a":1,}', '\u00a01', '\u000b1', '＂value＂',
  ];
  checkCases([
    ...badValues.map(value => ['SIGNAL', 'TEXT:{"v":' + value + '}', excluded]),
    ...['SPEECH', 'TEXT', 'TOUCH_UI', 'OFFLINE_CLASS', 'COUNSELING_AUDIO', 'audio']
      .map(modality => ['SIGNAL', modality + ':\t { "": [true,false,null,-0.12E+2,"a\\\"b\\\\c"] }\r\n', verified]),
    ['SIGNAL', nested(64), verified], ['SIGNAL', nested(65), excluded],
    ['SIGNAL', 'SPEECH', excluded], ['SIGNAL', ':{}', excluded], ['SIGNAL', '  :{}', excluded],
    ['SIGNAL', 'TEXT：{}', excluded], ['SIGNAL', 'TEXT:[]', excluded], ['SIGNAL', 'TEXT:{}s', excluded],
    ['SIGNAL', 'TEXT:{}:{}', excluded], ['SIGNAL', 'TEXT:{"key：＂":"x:y"}', verified],
    ['TRACE', '{"a":1,}:[]:{}:', excluded], ['TRACE', '{}:[]', excluded], ['TRACE', '{}:[]:{}', excluded],
    ['TRACE', '[]:[]:{}:', excluded], ['TRACE', '{}:{}:{}:', excluded], ['TRACE', '{}:[]:[]:', excluded],
    ['TRACE', '{}：[]:{}:', excluded], ['TRACE', ' {} :\t[] : {"x": "a:b"} :a:b', verified],
    ['DIFF', '{}:{}:[]:[]x', excluded], ['DIFF', '{}:{}:[]:{}', excluded], ['DIFF', '{}:{}:{}:[]', excluded],
    ['DIFF', '{}:[]:[]:[]', excluded], ['DIFF', '[]:{}:[]:[]', excluded], ['DIFF', '{}:{}:[]:[]\r\n', verified],
  ]);
});

test('종류 누락과 오타는 예외로 실패하고 잘못된 슬롯만 격리 판정으로 보낸다', async () => {
  const badKind = { name: 'RangeError', message: 'INVALID_KIND' };
  assert.throws(() => inspectCanonicalPayload('{}'), badKind);
  for (const kind of [undefined, 'trace', 'RAW', 'TRACE ']) {
    assert.throws(() => inspectCanonicalPayload('{}', kind), badKind);
  }
  assert.throws(() => inspectCanonicalPayload(null, 'TRACE'), { name: 'TypeError', message: 'INVALID_PAYLOAD' });
  const writes = [];
  const result = await runScrubVerification({
    queryRows: () => [undefined, 'trace', 'RAW', 'TRACE'].map(kind => ({ kind, id: 'id', canonical_payload: '{}' })),
    callEdgeRpc: (_, args) => { writes.push(args.p_scrub_status); },
  });
  assert.deepEqual(result, { ok: false, dryRun: false, scanned: 4, verified: 0, excluded: 1, failed: 3 });
  assert.deepEqual(writes, [excluded]);
});

const clean = '{"state":1}:[]:{"act":1}:reason';
const rowCases = [
  ['TRACE', clean, verified],
  ...sensitive.map((text, i) => fragmentCases(text, excluded)[i % 3]),
  ['SIGNAL', 'SPEECH:{"pitch":1}', verified],
  ['DIFF', '{}:{}:[]:[]', verified],
];
const rows = rowCases.map(([kind, canonical_payload], i) => ({
  kind, id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), canonical_payload,
}));

test('auto는 단건을 JS에서 검사하고 스크럽 500행과 시험 변경 묶음마다 한 번만 브리지를 호출한다', async t => {
  const previous = process.env.SYNK_CORTEX_NATIVE;
  t.after(() => {
    if (previous == null) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  });
  process.env.SYNK_CORTEX_NATIVE = 'auto';
  const { analyzeDiff, analyzeNewFile } = createRequire(import.meta.url)('../tools/lib/시험약화점검.js');
  const count = () => {
    const { native, fallback } = getNativeUsageStats();
    return native + fallback;
  };
  const diff = 'diff --git a/t.js b/t.js\n--- a/t.js\n+++ b/t.js\n@@ -0,0 +1 @@\n+it.only("title", fn);';
  const before = count();
  assert.equal(inspectCanonicalPayload('{}:[]:{}:', 'TRACE'), verified);
  assert.equal(inspectRawTextFragment('test@example.invalid'), excluded);
  assert.equal(analyzeDiff(diff)[0].kind, 'only_added');
  assert.equal(analyzeNewFile('t.js', 'it.skip("title", fn);')[0].kind, 'skip_added');
  assert.equal(count(), before);
  const rows = Array.from({ length: 501 }, (_, id) => ({ kind: 'TRACE', id: String(id), canonical_payload: '{}:[]:{}:' }));
  const summary = await runScrubVerification({ queryRows: () => rows, dryRun: true, limit: 500 });
  assert.deepEqual(summary, { ok: true, dryRun: true, scanned: 500, verified: 500, excluded: 0, failed: 0 });
  assert.equal(count(), before + 1);
  const inspection = inspectTestWeakening({
    workDir: process.cwd(), spawnSyncImpl: (_, args) => ({ status: 0, stdout: args.includes('diff') ? diff : '' }),
  });
  assert.equal(inspection.findings[0].kind, 'only_added');
  assert.equal(count(), before + 2);
});

function zeroContextChanges(t) {
  const { dir, spoolDir } = fixture(t);
  const env = { ...process.env, SYNK_CORTEX_NATIVE: 'off' };
  const git = (...args) => {
    const r = spawnSync('git', ['-C', dir, '-c', 'core.autocrlf=false', ...args], { env, encoding: 'utf8', windowsHide: true });
    assert.ifError(r.error);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const source = "test('x', () => {\n  assert.equal(a, 1);\n});\n";
  const old = "it.only('existing', fn);\n", hidden = "it.only('recovered', fn);\n";
  const long = "const s = '" + 'x'.repeat(205) + "'; it.only('current', fn);";
  const pairs = [
    { rel: 'tests/a 감싸기.js', before: source, after: '/*\n' + source + '*/\n' },
    { rel: 'tests/b.ts', before: old + '/*\n' + hidden + '*/\n', after: old + hidden },
    { rel: 'tests/c.mjs', before: "it.skip('a', fn);\nit('b', fn);\n", after: "it('a', fn);\nit.skip('b', fn);\n" },
    { rel: 'tests/d.tsx', before: old + '/*\nexample\n*/\n', after: old + '/*\n' + hidden + '*/\n' },
    { rel: 'tests/e.jsx', before: long + '\n', after: long + " it.only('more', fn);\n" },
  ];
  git('init', '-q');
  fs.mkdirSync(path.join(dir, 'tests'));
  for (const { rel, before } of pairs) fs.writeFileSync(path.join(dir, rel), before);
  git('add', '--', 'tests');
  const baseRef = git('write-tree');
  for (const { rel, after } of pairs) fs.writeFileSync(path.join(dir, rel), after);
  let diffText;
  const shown = [];
  const result = inspectTestWeakening({ workDir: dir, baseRef, env, spoolDir, spawnSyncImpl(cmd, args, opts) {
    const r = spawnSync(cmd, args, opts);
    if (args.includes('--unified=0')) diffText = r.stdout;
    if (args.includes('show')) shown.push(args.at(-1));
    return r;
  } });
  assert.equal(result.ran, true);
  assert.equal(result.truncated, false);
  assert.deepEqual(shown, pairs.map(p => baseRef + ':' + p.rel));
  assert.match(diffText, /\+\/\*\r?\n@@ [^\n]+\n\+\*\//);
  assert.match(diffText, /-\/\*\r?\n@@ [^\n]+\n-\*\//);
  assert.deepEqual(result.findings.map(r => [r.file, r.kind]), [
    [pairs[0].rel, 'assert_decreased'], [pairs[0].rel, 'test_case_removed'],
    [pairs[1].rel, 'only_added'], [pairs[2].rel, 'skip_added'],
    [pairs[4].rel, 'only_added'],
  ]);
  assert.equal(result.findings[2].detail, hidden.trim());
  return { diffText, pairs, findings: result.findings };
}

test('실제 Git 문맥 0줄에서 떨어진 두 주석 기호의 추가와 삭제를 파일 전체로 판정한다', async t => {
  zeroContextChanges(t);
  await capture.flushLearningCaptures();
});

test('128KB 초과, 읽기 실패, 링크는 해당 파일만 헝크로 검사하고 나머지 두 판은 계속 비교한다', async t => {
  const { dir, spoolDir } = fixture(t);
  const tests = path.join(dir, 'tests');
  fs.mkdirSync(tests);
  fs.mkdirSync(path.join(dir, 'elsewhere'));
  fs.symlinkSync(path.join(dir, 'elsewhere'), path.join(tests, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  const large = 'x'.repeat(128 * 1024 + 1);
  const files = ['big.js', 'old.jsx', 'error.tsx', 'link/a.ts', 'good.cjs'].map(s => 'tests/' + s);
  for (const rel of files) fs.writeFileSync(path.join(dir, rel), rel === files[0] ? large : '');
  const shown = [];
  const r = inspectTestWeakening({ workDir: dir, baseRef: 'base', spoolDir, env: { SYNK_CORTEX_NATIVE: 'off' },
    spawnSyncImpl(_, args) {
      if (args.includes('ls-files')) return { status: 0, stdout: '' };
      if (args.includes('--name-status')) return { status: 0, stdout: files.map(f => 'M\0' + f + '\0').join('') };
      if (args.includes('show')) {
        shown.push(args.at(-1));
        if (args.at(-1).endsWith('error.tsx')) return { status: 1 };
        return { status: 0, stdout: args.at(-1).endsWith('old.jsx') ? large : "it('active', fn);" };
      }
      return { status: 0, stdout: files.map(f =>
        `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@\n-assert.ok(true);\n`).join('') };
    } });
  assert.equal(r.truncated, true);
  assert.deepEqual(shown, ['base:tests/old.jsx', 'base:tests/error.tsx', 'base:tests/good.cjs']);
  assert.deepEqual(r.findings.map(f => f.kind), [...Array(4).fill('assert_decreased'), 'test_case_removed']);
  await capture.flushLearningCaptures();
});

test('수정된 코드 시험 50개까지는 128KB 두 판도 받고 나머지는 헝크로 판정한다', async t => {
  const { dir, spoolDir } = fixture(t);
  fs.mkdirSync(path.join(dir, 'tests'));
  const limit = ' '.repeat(128 * 1024);
  const names = Array.from({ length: 51 }, (_, i) => 'tests/test' + i + '.js');
  for (const [i, rel] of names.entries()) fs.writeFileSync(path.join(dir, rel), i === 0 ? limit : '');
  const calls = [];
  const r = inspectTestWeakening({ workDir: dir, baseRef: 'base', spoolDir, env: { SYNK_CORTEX_NATIVE: 'off' },
    spawnSyncImpl(_, args) {
      if (args.includes('ls-files')) return { status: 0, stdout: '' };
      if (args.includes('--name-status')) return { status: 0,
        stdout: 'A\0tests/new.js\0D\0tests/gone.js\0M\0tests/readme.md\0' + names.map(f => 'M\0' + f + '\0').join('') };
      if (args.includes('show')) {
        calls.push(args.at(-1));
        return { status: 0, stdout: calls.length === 1 ? limit : '' };
      }
      return { status: 0, stdout: names.map(f =>
        `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@\n-assert.ok(true);\n`).join('') };
    } });
  assert.deepEqual(calls, names.slice(0, 50).map(f => 'base:' + f));
  assert.equal(r.truncated, true);
  assert.deepEqual(r.findings.map(f => [f.file, f.kind]), [[names[50], 'assert_decreased']]);
  await capture.flushLearningCaptures();
});

test('현재 작업본의 Rust가 스크럽 500건의 순서, 판정, 원문 해시와 시험 diff를 그대로 반환한다', async t => {
  const repo = fileURLToPath(new URL('../', import.meta.url));
  if (!fs.existsSync(path.join(repo, 'tools/cortex-native/crates/cortex-cli/Cargo.toml')) ||
      spawnSync('cargo', ['--version'], { env: cargoEnv(), windowsHide: true }).error?.code === 'ENOENT') return t.skip('Rust 작업본과 cargo 필요');
  const run = (cmd, payload) => {
    const child = spawnSync('cargo', ['run', '--locked', '--quiet', '--release', '--manifest-path', 'tools/Cargo.toml',
      '--bin', 'synk-cortex', '--', cmd, '--stdio-json'], {
      cwd: repo, env: cargoEnv(), windowsHide: true, timeout: 300000, encoding: 'utf8',
      input: JSON.stringify({ requestId: 'parity', cmd, workspaceRoot: repo, timeoutMs: 30000, payload }) + '\n',
    });
    assert.ifError(child.error);
    assert.equal(child.status, 0, child.stderr || child.stdout);
    const response = JSON.parse(child.stdout);
    assert.equal(response.meta.engine, 'rust');
    assert.equal(response.ok, true, response.error);
    return response.result;
  };
  const samples = [...sensitive, ...safeFragments];
  const batch = Array.from({ length: 500 }, (_, i) => {
    const [kind, canonical_payload] = fragmentCases(samples[i % samples.length])[i % 3];
    return { kind, id: String(i), canonical_payload };
  });
  batch[0].canonical_payload = '{"a":"01012345678","a":"ok"}:[]:{}:';
  batch[1].canonical_payload = 'TEXT:{"ts":[1801151234567]}';
  const diffText = ['diff --git a/x.ts b/x.ts', '--- a/x.ts', '+++ b/x.ts', '@@ -1 +1 @@',
    "-test.skip('a', fn); assert.ok(1);", "+test('a', fn);", '@@ -20 +20 @@', "-test('b', fn);", "+test.skip('b', fn);"].join('\n');
  const newFiles = [{ rel: 'tests/new.ts', text: '/*\ntest.skip("no", fn);\n*/\nit.only("yes", fn);' }];
  const { analyzeDiff, analyzeNewFile } = createRequire(import.meta.url)('../tools/lib/시험약화점검.js');
  const previous = process.env.SYNK_CORTEX_NATIVE;
  try {
    process.env.SYNK_CORTEX_NATIVE = 'off';
    const baseline = inspectCanonicalRows(batch, { nowMs });
    assert.equal(baseline[0].verdict, excluded);
    assert.equal(baseline[1].verdict, verified);
    assert.deepEqual(run('ledger-scrub', { rows: batch, nowMs }).rows, baseline);
    for (const rawText of ['０１０ー２３４５ㆍ６７８９', '상태 확인 2026-12-14T12:34:56Z']) {
      assert.equal(run('ledger-scrub', { rawText }).verdict, inspectRawTextFragment(rawText));
    }
    assert.deepEqual(run('diff-test-weakening', { diffText, newFiles }).findings,
      [...analyzeDiff(diffText), ...analyzeNewFile(newFiles[0].rel, newFiles[0].text)]);
    const patches = [], expected = [];
    for (const [body, kinds] of [
      ["+const fixture = `\n+  rm -f \"$dir\"/*\n+`;\n+it.only('x', fn);\n+/** ok */", ['only_added']],
      ["-  rm -f \"$dir\"/*\n-  assert.equal(a, 1);", ['assert_decreased']],
      ["+/*\n+it.skip('x', fn);\n+/** ok */", ['skip_added']],
      ["+const cmd = `\n+  ls build/*\n+`;\n+it.only('x', fn);\n+assert.match(out, /done.*/);", ['only_added']],
      ["+const cmd = `\n+  ls build/*\n+`;\n+it.only('x', fn);\n+const pattern = '**/*.js';", ['only_added']],
      ["+/*\n+it.only('x', fn);\n+assert.match(out, /done.*/);", ['only_added']],
      ["+/*\n+it.only('x', fn);\n+const pattern = '**/*.js';", ['only_added']],
      ["+/*\n+// glob: dist/*\n+it.only('x', fn)\n+*/", []],
      ["+/*\n+// /*\n+it.only('x', fn)\n+*/", []],
      ["+/*\n test('x', () => {\n   assert.equal(a, 1);\n });\n+*/", ['assert_decreased', 'test_case_removed']],
      ["-it.only('b', fn);\n+it('b', fn);\n@@\n-/*\n it.only('x', fn);\n-*/", ['only_added']],
      ["-it.only('old', fn);\n-/*\n it.only('new', fn);\n-*/", ['only_added']],
      ["-test('x', fn);\n-assert.ok(1);\n+/**\n+test('x', fn);\n+assert.ok(1);\n+**/", ['assert_decreased', 'test_case_removed']],
      ["+/*\n assert.ok(1);\n+*/ // TODO", ['assert_decreased']],
      ["+const r = 1; /*\n it('x', fn);\n+*/", ['test_case_removed']],
    ]) {
      const file = 'x' + patches.length + '.ts';
      const diff = `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@\n${body}\n`;
      const findings = analyzeDiff(diff);
      assert.deepEqual(findings.map(r => r.kind), kinds, body);
      patches.push(diff);
      expected.push(...findings);
    }
    assert.deepEqual(run('diff-test-weakening', { diffText: patches.join(''), newFiles: [] }).findings, expected);
    const actual = zeroContextChanges(t);
    assert.deepEqual(run('diff-test-weakening', { diffText: actual.diffText, pairs: actual.pairs }).findings, actual.findings);
    await capture.flushLearningCaptures();
  } finally {
    if (previous == null) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  }
});

test('c20 원문 UTF-8 해시와 판정만 RPC에 보내고 세 원장을 순번별로 조회한다', async () => {
  assert.doesNotMatch(runScrubVerification.toString(), /\binspectRawTextFragment\b/);
  const queries = [], calls = [];
  const result = await runScrubVerification({
    queryRows: sql => { queries.push(sql); return rows; },
    callEdgeRpc: (rpc, args) => { calls.push({ rpc, args }); },
  });
  assert.equal(queries.length, 1);
  const sql = queries[0].replace(/\s+/g, ' ');
  assert.match(sql, /^WITH candidates AS \(/);
  const branches = sql.split('), ranked AS (')[0].split(' UNION ALL ');
  assert.equal(branches.length, 3);
  for (const [i, kind] of [[0, 'TRACE'], [2, 'DIFF']]) {
    const id = kind.toLowerCase() + '_id';
    assert.ok(branches[i].includes(`SELECT '${kind}' AS kind, ${id}::text AS id, created_at,`));
    assert.ok(branches[i].trimEnd().endsWith(`ORDER BY created_at ASC, ${id} ASC LIMIT 200)`));
  }
  assert.match(branches[1], /SELECT 'SIGNAL' AS kind, signal_id::text AS id, recorded_at AS created_at, .* FROM engine\.synk_micro_signals WHERE privacy_scrub_status = 'UNSCRUBBED' ORDER BY recorded_at ASC, signal_id ASC LIMIT 200\)$/);
  assert.match(sql, /ranked AS \( SELECT kind, id, canonical_payload, row_number\(\) OVER \(PARTITION BY kind ORDER BY created_at ASC, id ASC\) AS rn, created_at FROM candidates \)/);
  assert.match(sql, /SELECT kind, id, canonical_payload FROM ranked ORDER BY rn ASC, created_at ASC, kind ASC, id ASC LIMIT 200$/);
  assert.equal(sql.match(/privacy_scrub_status = 'UNSCRUBBED'/g).length, 3);
  assert.match(sql, /state_snapshot::text \|\| ':' \|\| candidate_actions::text \|\| ':' \|\| chosen_action::text \|\| ':' \|\| coalesce\(escalated_reason, ''\)/);
  assert.match(sql, /modality \|\| ':' \|\| paralinguistic_features::text/);
  assert.match(sql, /ai_draft_payload::text \|\| ':' \|\| human_final_payload::text \|\| ':' \|\| rejected_alternatives::text \|\| ':' \|\| to_jsonb\(taste_or_error_tags\)::text/);
  assert.deepEqual(result, { ok: true, dryRun: false, scanned: rows.length, verified: 3, excluded: sensitive.length, failed: 0 });
  assert.deepEqual(calls, rows.map(({ kind, id, canonical_payload }, i) => ({
    rpc: 'system_apply_scrub_verdict', args: {
      p_target_kind: kind, p_target_id: id, p_expected_payload_sha256: '\\x' + sha(canonical_payload),
      p_scrub_status: rowCases[i][2],
    },
  })));
});

test('드라이런은 읽기만 하며 한도를 지키고, 잘못된 행이나 RPC 실패 뒤에도 다음 행을 검사한다', async () => {
  let calls = 0;
  const params = { queryRows: () => rows, callEdgeRpc: () => { calls++; throw new Error(sensitive[0]); } };
  const dry = await runScrubVerification({ ...params, limit: 2, dryRun: true });
  assert.deepEqual(dry, { ok: true, dryRun: true, scanned: 2, verified: 1, excluded: 1, failed: 0 });
  assert.equal(calls, 0);
  for (const limit of [0, 501, 1.5, '1;']) await assert.rejects(runScrubVerification({ ...params, limit }), /INVALID_LIMIT/);
  const result = await runScrubVerification({
    queryRows: () => [{ ...rows[0], canonical_payload: null }, ...rows.slice(0, 3)],
    callEdgeRpc: () => { calls++; if (calls === 1) throw new Error(sensitive[0]); return { ok: calls > 2 }; },
  });
  assert.equal(calls, 3);
  assert.deepEqual(result, { ok: false, dryRun: false, scanned: 4, verified: 0, excluded: 1, failed: 3 });
});

test('스크럽 RPC는 동시 실행 상한을 지키며 실패한 행도 한 번만 처리한다', async () => {
  const batch = Array.from({ length: 40 }, (_, i) => ({ ...rows[0], id: String(i) }));
  for (const [concurrency, expected] of [[undefined, 8], [3, 3], [99, 16], [0, 1], [2.5, 8]]) {
    let active = 0, max = 0;
    const seen = [];
    const result = await runScrubVerification({ queryRows: () => batch, concurrency, limit: 35,
      async callEdgeRpc(_, { p_target_id: id }) {
        seen.push(id);
        max = Math.max(max, ++active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
        if (id === '3') throw Error('fixture');
        return id !== '15';
      } });
    assert.equal(max, expected);
    assert.deepEqual(seen, batch.slice(0, 35).map(r => r.id));
    assert.deepEqual(result, { ok: false, dryRun: false, scanned: 35, verified: 33, excluded: 0, failed: 2 });
  }
});

test('서버 동기화는 실전 발행 뒤에만 실행하며 실패나 시간 초과로 스크럽 결과를 바꾸지 않는다', t => {
  const { dir } = fixture(t);
  const env = { ...process.env, TEST_LEDGER_DIR: dir };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { syncBuiltinESMExports } from 'node:module';
    import cp from 'node:child_process';
    import fs from 'node:fs';
    import path from 'node:path';
    const root = process.env.TEST_LEDGER_DIR;
    const manifestPath = path.join(root, 'manifest'), packPath = path.join(root, 'pack');
    const calls = [], logs = [], codes = [];
    cp.spawnSync = (cmd, args, opts) => {
      calls.push([cmd === process.execPath, path.basename(args[0]), args[1], opts.timeout, opts.stdio, opts.windowsHide,
        fs.existsSync(manifestPath) && fs.existsSync(packPath), opts.encoding, opts.maxBuffer]);
      if (calls.length === 5) throw Error('unexpected failure /private/path secret-value');
      return [
        { status: 0, stderr: 'SOVEREIGN_SECRET /private/path' },
        { status: 1, stderr: 'Error: SOVEREIGN_SECRET /private/path secret-value' },
        { status: 1, stderr: 'UNEXPECTED SOVEREIGN_SECRET_SUFFIX /private/path secret-value' },
        { status: null, error: { code: 'ETIMEDOUT' } },
      ][calls.length - 1];
    };
    syncBuiltinESMExports();
    const { main } = await import('./tools/원장스크럽검증.mjs');
    for (const mode of ['flag', 'env', 'unknown', 'timeout', 'exception', 'unpublished', 'dry', 'testing', 'off']) {
      const env = { SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'private-service', SUPABASE_ACCESS_TOKEN: 'private-access' };
      if (mode === 'env') env.SYNK_AUTO_SOVEREIGN_SYNC = '1';
      if (mode === 'testing') env.NODE_TEST_CONTEXT = 'test';
      let n = 0;
      const args = ['--json'];
      if (mode !== 'env' && mode !== 'off') args.push('--서버동기화');
      if (mode === 'dry') args.push('--드라이런');
      codes.push(await main(args, { env, root, homeDir: root, manifestPath: mode === 'unpublished' ? packPath : manifestPath,
        packPath, log: json => logs.push(JSON.parse(json)),
        fetchImpl: async () => Response.json(++n <= 2 ? [] : [{ observations: [] }]) }));
    }
    console.log(JSON.stringify({ calls, codes, logs }));
  `], { env, cwd: new URL('../', import.meta.url), encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  const { calls, codes, logs } = JSON.parse(child.stdout);
  assert.deepEqual(calls, Array(5).fill([true, '설치.mjs', '--고유엔진동기화', 30000,
    ['ignore', 'ignore', 'pipe'], true, true, 'utf8', 16 * 1024]));
  assert.deepEqual(codes, Array(9).fill(0));
  assert.ok(logs.every(r => r.ok));
  assert.deepEqual(logs.map(r => r.ledger?.serverSynced), [true, false, false, false, false, false, undefined, undefined, undefined]);
  assert.deepEqual(logs.map(r => r.ledger?.serverSyncError), [
    undefined, 'SOVEREIGN_SECRET', 'SYNC_FAILED', 'SYNC_FAILED', 'SYNC_FAILED', undefined, undefined, undefined, undefined,
  ]);
  assert.doesNotMatch(child.stdout + child.stderr, /private|secret-value|SOVEREIGN_SECRET_SUFFIX|UNEXPECTED|ETIMEDOUT/);
  const ps = fs.readFileSync(new URL('../tools/코텍스원장예약설치.ps1', import.meta.url), 'utf8');
  assert.equal(ps.charCodeAt(0), 0xfeff);
  assert.ok(ps.includes("if ($t.Name -eq 'SYNK 코텍스 원장스크럽') { $arguments += ' --서버동기화' }"));
});

test('실전 스크럽 뒤 같은 읽기 전용 API로 정본 시그니처와 리허설만 집계하고 읽기 실패를 격리한다', async t => {
  const { dir } = fixture(t);
  const env = { SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'private-service', SUPABASE_ACCESS_TOKEN: 'private-access' };
  for (const failure of [0, 2, 3, 4]) {
    const logs = [], queries = [];
    let applied = false;
    const manifestPath = path.join(dir, 'manifest-' + failure), packPath = path.join(dir, 'pack-' + failure);
    const code = await scrub(['--json'], { root: dir, homeDir: dir, env, manifestPath, packPath, log: x => logs.push(x),
      fetchImpl: async (url, init) => {
        if (!url.startsWith('https://api.supabase.com/')) {
          await new Promise(resolve => setImmediate(resolve));
          applied = true;
          return Response.json({ ok: true });
        }
        const body = JSON.parse(init.body);
        queries.push([body.query, body.read_only, init.headers.Authorization, applied]);
        if (queries.length === failure) throw Error(sensitive[0]);
        if (queries.length === 1) return Response.json([rows[0]]);
        if (queries.length === 2) return Response.json([
          ['taste.goreusim.image', 20], ['taste.pairwise.vote', 81], ['fluency.locale_prefilter.verdict', 17],
          ['motif.origin_autonomy.cycle', 2], ['guard.review.p0_resolved', 3],
          ['taste.unknown', 200], ['ops.weekly_refinery', 300], [sensitive[0], 400],
        ].map(([task_signature, verified_count]) => ({ task_signature, verified_count })));
        if (queries.length === 4) return Response.json([{ observations: Array.from({ length: 100 }, (_, i) => ({ ...example()[0], epoch: i + 1 })) }]);
        return Response.json([{ observations: [...example(), { raw: sensitive[0] }], scrubbed: '123', human: 12 }]);
      } });
    assert.equal(code, 0);
    assert.equal(queries.length, failure || 4);
    for (const [i, [, readonly, auth, after]] of queries.entries()) assert.deepEqual([readonly, auth, after], [true, 'Bearer private-access', i > 0]);
    assert.match(queries[1][0], /privacy_scrub_status = 'SCRUBBED_VERIFIED' AND actor_scope = 'SYSTEM_INTERNAL' AND synk_user_id IS NULL\s+GROUP BY task_signature/);
    assert.match(queries[1][0], /model_provider_id is distinct from 'synk-sovereign'/i, 'NULL 공급자도 누적 집계에 포함');
    if (queries.length >= 3) assert.equal(queries[2][0], extractionSql);
    if (queries.length === 4) assert.equal(queries[3][0], multiEngineExtractionSql);
    assert.equal(fs.existsSync(manifestPath), !failure);
    if (!failure) assert.equal(JSON.parse(fs.readFileSync(packPath)).rules.length, 1);
    const result = JSON.parse(logs[0]);
    assert.equal(result.verified, 1);
    assert.deepEqual(result.ledger, failure === 2 || failure === 3 ? undefined : {
      verifiedByEngine: { 'SYNK-Taste-1': 101, 'SYNK-Fluency-1': 17, 'SYNK-Motif-Policy-1': 2, 'SYNK-Guard-1': 3 },
      rehearsal: { status: 'REHEARSAL_ONLY', eligible: failure ? 12 : 100, skipped: failure ? 1 : 0, candidateRules: 1, canaryCount: 1, scrubbedTraces: 123, humanDiffs: 12,
        ...(!failure ? { graduatedRules: 1, activeEngines: 1 } : {}) },
    });
    for (const text of [dir, sensitive[0], 'photo', 'private-access', 'private-service']) assert.ok(!logs[0].includes(text));
  }
});

test('관리 API 조회와 Edge 반영은 같은 허용 프로젝트에서 자격을 나누고 결과 건수만 출력한다', async t => {
  const { dir } = fixture(t);
  const ref = 'qiwxeddwwnzkwalpsuty';
  const origin = 'https://' + ref + '.supabase.co';
  const env = { SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: 'private-service', SUPABASE_ACCESS_TOKEN: 'private-access' };
  const logs = [], requests = [];
  const opts = { env, root: dir, homeDir: dir, log: s => logs.push(s), fetchImpl: async (url, init) => {
    requests.push({ url, ...init, body: JSON.parse(init.body) });
    if (url.startsWith('https://api.supabase.com/')) return Response.json(rows);
    if (requests.length === 2) throw new Error('private-service ' + sensitive[0]);
    return new Response(null, { status: 204 });
  } };
  assert.equal(await scrub(['--json', '--url', origin, '--한도', '500'], opts), 1);
  assert.equal(requests.length, 1 + rows.length);
  const [query, ...writes] = requests;
  assert.equal(query.url, 'https://api.supabase.com/v1/projects/' + ref + '/database/query');
  assert.equal(query.headers.Authorization, 'Bearer private-access');
  assert.ok(!query.headers.apikey);
  assert.equal(query.body.read_only, true);
  assert.match(query.body.query, /LIMIT 500$/);
  for (const request of requests) {
    assert.equal(request.method, 'POST');
    assert.equal(request.redirect, 'error');
    assert.ok(request.signal instanceof AbortSignal);
  }
  for (const w of writes) {
    assert.equal(w.url, origin + '/functions/v1/tier4-drain/system_apply_scrub_verdict');
    assert.equal(w.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(w.headers.Authorization, 'Bearer private-service');
    assert.match(w.body.p_expected_payload_sha256, /^\\x[0-9a-f]{64}$/);
  }
  assert.deepEqual(JSON.parse(logs[0]), { ok: false, dryRun: false, scanned: rows.length, verified: 2, excluded: sensitive.length, failed: 1 });
  requests.length = 0;
  assert.equal(await scrub(['--드라이런', '--json'], { ...opts, env: { SUPABASE_ACCESS_TOKEN: 'private-access' } }), 0);
  assert.equal(requests.length, 1);
  assert.equal(await scrub(['--json', '--url', 'https://another.supabase.co'], {
    ...opts, env: { ...env, SYNK_SUPABASE_ALLOWED_REFS: ref + ',another' },
  }), 1);
  assert.equal(await scrub(['--json', '--url', 'https://unapproved.supabase.co', '--드라이런'], opts), 1);
  assert.equal(await scrub(['--한도', '501'], opts), 2);
  assert.equal(requests.length, 1);
  for (const text of [clean, ...sensitive, dir, origin, env.SUPABASE_ACCESS_TOKEN, env.SUPABASE_SERVICE_ROLE_KEY]) {
    assert.ok(!logs.join('').includes(text));
  }
});

test('관리 API 오류는 판정을 전송하지 않고 원문 노출 없이 종료 코드 1로 끝난다', async t => {
  const { dir } = fixture(t);
  const logs = [];
  let requests = 0;
  const code = await scrub(['--json'], {
    root: dir, homeDir: dir, log: line => logs.push(JSON.parse(line)),
    env: { SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'private-service', SUPABASE_ACCESS_TOKEN: 'private-access' },
    fetchImpl: async () => { requests++; return new Response(sensitive[0], { status: 500 }); },
  });
  assert.equal(code, 1);
  assert.equal(requests, 1);
  assert.deepEqual(logs, [{ ok: false, scanned: 0, verified: 0, excluded: 0, failed: 1 }]);
});

test('환경과 키 파일의 프로젝트가 다르면 드라이런과 실전 모두 조회 전에 실패한다', async t => {
  const { dir } = fixture(t);
  const configDir = path.join(dir, 'SYNK_보안');
  fs.mkdirSync(configDir);
  fs.writeFileSync(path.join(configDir, 'supabase-tier4-drain.json'), JSON.stringify({
    url: 'https://different.supabase.co', serviceRoleKey: 'private-service',
  }));
  const env = { SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co', SUPABASE_ACCESS_TOKEN: 'private-access' };
  let requests = 0;
  for (const flags of [[], ['--드라이런']]) {
    const logs = [];
    const code = await scrub(['--json', ...flags], {
      root: dir, homeDir: dir, env, log: s => logs.push(s),
      fetchImpl: async () => { requests++; return Response.json([]); },
    });
    assert.equal(code, 1);
    assert.deepEqual(JSON.parse(logs[0]), { ok: false, scanned: 0, verified: 0, excluded: 0, failed: 1 });
  }
  assert.equal(requests, 0);
});

test('허용된 두 프로젝트라도 --url과 환경 주소 또는 프로젝트 ID가 다르면 토큰을 읽기 전에 차단한다', async t => {
  const { dir } = fixture(t);
  const origin = 'https://first.supabase.co';
  for (const source of [
    { SUPABASE_URL: origin }, { SYNK_SUPABASE_URL: origin },
    { SUPABASE_PROJECT_REF: ' first ' }, { DRAMA_PILOT_PROJECT_REF: ' first ' },
    { SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: 'private-service' },
  ]) {
    let tokenReads = 0, requests = 0;
    const env = { ...source, SYNK_SUPABASE_ALLOWED_REFS: 'first,second',
      get SUPABASE_ACCESS_TOKEN() { tokenReads++; return 'private-access'; } };
    for (const flags of [['--드라이런'], []]) {
      const code = await scrub(['--json', '--url', 'https://second.supabase.co', ...flags], {
        root: dir, homeDir: dir, env, log: () => {},
        fetchImpl: async () => { requests++; return Response.json([]); },
      });
      assert.deepEqual({ code, tokenReads, requests }, { code: 1, tokenReads: 0, requests: 0 }, Object.keys(source).join(','));
    }
  }
});

test('키 없는 파일 주소도 드라이런의 --url과 대조하고 환경에 키가 있어도 생략하지 않는다', async t => {
  const { dir } = fixture(t);
  const configDir = path.join(dir, 'SYNK_보안');
  fs.mkdirSync(configDir);
  const url = 'https://second.supabase.co';
  const env = { SYNK_SUPABASE_ALLOWED_REFS: 'first,second', SUPABASE_ACCESS_TOKEN: 'private-access' };
  let requests = 0;
  for (const field of ['url', 'supabaseUrl', 'SUPABASE_URL']) {
    fs.writeFileSync(path.join(configDir, 'supabase-tier4-drain.json'), JSON.stringify({ [field]: 'https://first.supabase.co' }));
    for (const source of [env, { ...env, SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'private-service' }]) {
      const code = await scrub(['--json', '--드라이런', '--url', url], {
        root: dir, homeDir: dir, env: source, log: () => {},
        fetchImpl: async () => { requests++; return Response.json([]); },
      });
      assert.deepEqual({ code, requests }, { code: 1, requests: 0 }, field);
    }
  }
});

test('키 없이 지정한 같은 프로젝트 주소는 하나로 합쳐 드라이런에서만 조회한다', async t => {
  const { dir } = fixture(t);
  const requests = [];
  const opts = {
    root: dir, homeDir: dir, log: () => {},
    env: { SYNK_SUPABASE_ALLOWED_REFS: 'first', SUPABASE_ACCESS_TOKEN: 'private-access',
      SUPABASE_URL: 'https://FIRST.supabase.co/', DRAMA_PILOT_PROJECT_REF: ' first ' },
    fetchImpl: async url => { requests.push(url); return Response.json([]); },
  };
  assert.equal(await scrub(['--json', '--드라이런'], opts), 0);
  assert.equal(await scrub(['--json'], opts), 1);
  assert.deepEqual(requests, ['https://api.supabase.com/v1/projects/first/database/query']);
});

test('Edge의 200 오류 본문은 실패로 집계하고 빈 204와 명시적 성공은 반영한다', async t => {
  const { dir } = fixture(t);
  const env = { SUPABASE_URL: 'https://qiwxeddwwnzkwalpsuty.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'private-service', SUPABASE_ACCESS_TOKEN: 'private-access' };
  const replies = [
    Response.json({ ok: false }), Response.json({ error: 'private-error' }), Response.json(false),
    new Response('invalid'), new Response(null, { status: 500 }),
    new Response(null, { status: 204 }), Response.json({ ok: true }),
  ];
  const batch = rows.slice(0, replies.length);
  const logs = [];
  const code = await scrub(['--json'], {
    root: dir, homeDir: dir, env, log: s => logs.push(s),
    fetchImpl: async url => url.startsWith('https://api.supabase.com/') ? Response.json(batch) : replies.shift(),
  });
  assert.equal(code, 1);
  assert.equal(replies.length, 0);
  assert.deepEqual(JSON.parse(logs[0]), { ok: false, dryRun: false, scanned: 7, verified: 0, excluded: 2, failed: 5 });
});

test('관리 토큰이 없으면 건너뛰고 작업본, 공용 작업본, 환경 변수의 우선순위를 지킨다', async t => {
  const { dir } = fixture(t);
  const root = path.join(dir, 'worktrees', 'current');
  const common = path.join(dir, 'main', 'repo', '.git');
  const gitDir = path.join(common, 'worktrees', 'current');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(gitDir, { recursive: true });
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: ' + gitDir + '\n');
  fs.writeFileSync(path.join(gitDir, 'commondir'), '../..\n');
  const logs = [], auth = [];
  const readerAuth = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    readerAuth.push(init.headers.authorization);
    return Response.json([]);
  });
  assert.throws(() => tier4Reader({ env: {}, root }), /TIER4_LIVE_READER_UNAVAILABLE/);
  const opts = { env: {}, root, homeDir: dir, log: s => logs.push(JSON.parse(s)), fetchImpl: async (_, init) => {
    auth.push(init.headers.Authorization);
    return Response.json([]);
  } };
  assert.equal(await scrub(['--json'], opts), 0);
  assert.deepEqual(logs[0], { ok: true, skipped: true, reason: 'no_management_token', scanned: 0, verified: 0, excluded: 0 });
  for (const name of ['main', 'worktrees']) {
    const talk = path.join(dir, name, 'SYNK-talk');
    fs.mkdirSync(talk);
    fs.writeFileSync(path.join(talk, '.env'), 'SUPABASE_ACCESS_TOKEN="' + name + '"\n');
    assert.equal(await scrub(['--json', '--드라이런'], opts), 0);
    await tier4Reader({ env: {}, root }).query('select 1');
  }
  assert.equal(await scrub(['--json', '--드라이런'], { ...opts, env: { SUPABASE_ACCESS_TOKEN: 'env' } }), 0);
  assert.deepEqual(auth, ['Bearer main', 'Bearer worktrees', 'Bearer env']);
  await tier4Reader({ env: { SUPABASE_ACCESS_TOKEN: 'env' }, root }).query('select 1');
  assert.deepEqual(readerAuth, auth);
  const localEnv = path.join(dir, 'worktrees', 'SYNK-talk', '.env');
  fs.unlinkSync(localEnv);
  fs.mkdirSync(localEnv);
  assert.throws(() => tier4Reader({ env: {}, root }), /TIER4_CONFIG_UNREADABLE/);
});

test('주간증류는 실전 드레인 직후만 검증하고 자식 실패나 민감한 응답을 본 결과에 전파하지 않는다', t => {
  const { buildReport, DRAIN_TOOL, SCRUB_TOOL, DISTILL_TOOL } = weekly;
  assert.equal(SCRUB_TOOL, fileURLToPath(new URL('../tools/원장스크럽검증.mjs', import.meta.url)));
  const { dir, spoolDir } = fixture(t);
  function report(reply, dryRun = false) {
    const calls = [];
    const value = buildReport({ spoolDir, homeDir: dir, bundleDir: dir, env: {}, nowMs: Date.now(), hasCredentials: true, dryRun,
      run(tool, args, options) {
        calls.push([tool, args, options]);
        if (tool === SCRUB_TOOL) return reply();
        return { code: 0, json: { ok: true, removed: [] } };
      } });
    assert.deepEqual(calls.map(([tool]) => tool), dryRun ? [DRAIN_TOOL] : [DRAIN_TOOL, SCRUB_TOOL, DISTILL_TOOL]);
    if (!dryRun) {
      assert.deepEqual(calls[1][1], ['--json']);
      assert.equal(calls[1][2].timeoutMs, 240_000);
    }
    assert.ok(value.ok && value.steps.drain.ok && value.steps.purge.ok);
    assert.ok(!JSON.stringify(value).includes(sensitive[0]));
    return value.scrubVerification;
  }
  assert.equal(report(null, true).skippedReason, 'dry_run');
  assert.deepEqual(report(() => ({ code: 0, json: { ok: true, verified: 3, excluded: 1, raw: sensitive[0] } })),
    { ran: true, ok: true, verified: 3, excluded: 1, skippedReason: null });
  assert.deepEqual(report(() => ({ code: 0, json: { ok: true, skipped: true, reason: 'no_management_token' } })),
    { ran: false, ok: true, verified: 0, excluded: 0, skippedReason: 'no_management_token' });
  assert.equal(report(() => ({ code: 1, json: { ok: false, reason: sensitive[0], verified: sensitive[0] } })).ok, false);
  assert.equal(report(() => { throw new Error(sensitive[0]); }).ok, false);
});

test('이해도 포집이 예외를 던져도 금지선 차단을 그대로 돌려준다', t => {
  const { dir, spoolDir } = fixture(t);
  const cardId = 'test-card';
  const board = path.join(dir, 'docs', '오리진', '판');
  fs.mkdirSync(board, { recursive: true });
  fs.mkdirSync(path.join(dir, 'tools'));
  fs.writeFileSync(path.join(dir, 'tools', '이해도검문.mjs'), '');
  fs.writeFileSync(path.join(board, cardId + '.md'), 'card');
  const require = createRequire(import.meta.url);
  const id = require.resolve('../tools/lib/이해도연결.js');
  const cached = require.cache[id];
  const fail = t.mock.method(capture, 'capturePrivateDecision', () => { throw Error('capture failed'); });
  delete require.cache[id];
  try {
    const result = require(id).inspectBoardCard({ mainRepo: dir, cardId, spoolDir, enforce: true,
      spawnSyncImpl: () => ({ status: 2, stdout: JSON.stringify({ pass: false,
        comprehension_preflight_score: 0.3, blocked: ['forbidden'] }) }) });
    assert.equal(fail.mock.callCount(), 1);
    assert.ok(result.ran && result.hardBlocked);
    assert.deepEqual(result.forbiddenHits, ['forbidden']);
  } finally { require.cache[id] = cached; }
});

test('기준안이 하나일 때만 채택과 기각을 기록하고 순수 대결에는 승패 ID만 남긴다', async t => {
  const { dir } = fixture(t);
  const { recordVote, KEY_FILE } = await import('../tools/맞대결심사.mjs');
  const seen = [];
  t.mock.method(capture, 'captureTasteDiff', row => seen.push(row));
  for (const [a, b, winnerSymbol, choice] of [[true, false, 'A', 'reject'], [false, true, 'A', 'accept'],
    [false, true, 'B', 'reject'], [false, false, 'A'], [true, true, 'B']]) {
    const match = { matchId: 'M01', A: 'left', B: 'right' };
    fs.writeFileSync(path.join(dir, KEY_FILE), JSON.stringify({ matches: [match],
      candidates: [{ id: 'left', isReference: a }, { id: 'right', isReference: b }] }));
    recordVote({ outDir: dir, matchId: 'M01', judge: '유호님', winnerSymbol,
      axisWinners: { scrollStop: 'B', opticalRealism: 'A', impactRecall: 'B' },
      weakestMoment: '0:04 둘째 컷 정적', preserveStrength: '0:00 첫 프레임 역광', singleNextUpgrade: '0:06 타격음 맞추기' });
    const r = seen.pop();
    assert.ok(!Object.hasOwn(r.stateSnapshot, 'passed') && !Object.hasOwn(r.aiDraftPayload, 'choice'));
    assert.equal(r.humanFinalPayload.choice, choice);
    assert.equal(r.humanFinalPayload.candidateId, match[winnerSymbol]);
    if (choice) {
      assert.deepEqual(r.candidateActions, ['accept', 'reject']);
      assert.deepEqual(r.rejectedAlternatives, [choice === 'accept' ? 'reject' : 'accept']);
    } else {
      assert.ok(!Object.hasOwn(r.humanFinalPayload, 'choice'));
      assert.deepEqual(r.candidateActions, ['left', 'right']);
    }
  }
});
