// 고유 엔진 학습 스풀 배선(고르심장부 · 맞대결심사 · 탈락컷보관 · 게시성과)과 원장 드레인(tools/원장드레인.mjs)을 본다(2026-12-12 트랙 4).
//   실제 홈 스풀(~/SYNK_보안/원장스풀)과 운영 DB는 건드리지 않는다 — 모두 임시 폴더와 주입 fetch로 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as 드레인 from '../tools/원장드레인.mjs';
import { inspectCanonicalPayload } from '../tools/원장스크럽검증.mjs';
import { sovereignInput } from '../tools/lib/판단모델연결.js';
import * as 맞대결 from '../tools/맞대결심사.mjs';

const require = createRequire(import.meta.url);
const 포집 = require('../tools/lib/고유학습포집.js');
const { sha256Hex } = require('../tools/lib/cortex-common.cjs');
const 고르심장부 = require('../tools/고르심장부.js');
const 탈락컷 = require('../tools/탈락컷보관.js');
const 게시성과 = require('../tools/게시성과.js');

const URL_OK = 'https://abcdefghij.supabase.co';
const KEY = 'service-role-test-key-never-print';
const 임시 = (t, 이름 = 'spool') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `synk-t4-${이름}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const 세그먼트 = (dir) => {
  try { return fs.readdirSync(dir).filter((n) => /^seg-\d+-\d+\.jsonl$/.test(n)).map((n) => path.join(dir, n)); } catch { return []; }
};
const 레코드들 = (dir) => 세그먼트(dir).flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').filter((l) => !l.startsWith('{"_spoolHold"')).map((l) => JSON.parse(l)));

test('원장 CLI는 직접 실행과 import.meta.main이 참이 아닌 argv 진입에서만 실행한다', t => {
  const file = fileURLToPath(new URL('../tools/원장드레인.mjs', import.meta.url));
  const args = ['--스풀', 임시(t), '--드라이런', '--json'];
  const load = ['--input-type=module', '-e', 'await import(' + JSON.stringify(new URL('../tools/원장드레인.mjs', import.meta.url).href) + ')'];
  const run = argv => require('node:child_process').execFileSync(process.execPath, argv, { encoding: 'utf8', windowsHide: true });
  const direct = JSON.parse(run([file, ...args]));
  assert.equal(direct.ok, true);
  assert.deepEqual(JSON.parse(run([...load, file, ...args])), direct);
  assert.equal(run(load), '');
});

/** 이 시험 동안만 임시 스풀을 쓰게 한다 */
function 스풀켜기(t, dir) {
  const 이전 = { in: process.env.SYNK_SPOOL_IN_TEST, dir: process.env.SYNK_LEARNING_SPOOL_DIR, a: process.env.SYNK_AGENT_LOOP_V1, b: process.env.SYNK_TIER4_TRACE_V1 };
  process.env.SYNK_SPOOL_IN_TEST = '1';
  process.env.SYNK_LEARNING_SPOOL_DIR = dir;
  delete process.env.SYNK_AGENT_LOOP_V1;
  delete process.env.SYNK_TIER4_TRACE_V1;
  t.after(() => {
    for (const [k, v] of [['SYNK_SPOOL_IN_TEST', 이전.in], ['SYNK_LEARNING_SPOOL_DIR', 이전.dir], ['SYNK_AGENT_LOOP_V1', 이전.a], ['SYNK_TIER4_TRACE_V1', 이전.b]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });
}

/** 주입 fetch — 부른 것을 적고, 응답은 respond(rpc, body)가 정한다 */
function 가짜fetch(respond = () => ({ status: 200, body: '' })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const rpc = String(url).split('/rpc/')[1];
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), rpc, init, body });
    const r = respond(rpc, body);
    if (r instanceof Error) throw r;
    return { status: r.status, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
  };
  return { calls, fetchImpl };
}

async function 고르심하나(장부, 묶음 = 'b1') {
  고르심장부.예측({ 명령: '예측', 묶음, 편: '시험 편', 단계: '이미지', 장르: '로맨스', 후보: ['A=창가 옆빛 판', 'B=위에서 내린 빛 판', 'C=역광 판'],
    누가: '아르곤', 고름: 'B', 순위: 'B,A,C', 까닭: '빛 방향이 자연스럽다', 때: '2026-12-12T01:00:00.000Z' }, 장부);
  return 고르심장부.고르심({ 묶음, 고름: 'A', 말씀: 'A 창가 빛이 더 따뜻하다', 때: '2026-12-12T02:00:00.000Z' }, 장부);
}

test('개인 및 그룹 스풀은 잠금, 보류, 격리까지 계정별 권한을 유지한다', { skip: process.platform === 'win32' }, async t => {
  const { appendSpoolRecord, drainSpoolSegments } = require('../tools/lib/원장스풀러.js');
  const mode = file => fs.statSync(file).mode & 0o2777;
  for (const initial of [0o700, 0o2700, 0o750, 0o755, 0o777, 0o770, 0o2770, 0o2777, 0o2755]) {
    const spoolDir = 임시(t);
    const shared = initial === 0o2770 || initial === 0o770;
    const fileMode = shared ? 0o660 : 0o600;
    const dirMode = shared ? 0o770 : 0o700;
    fs.chmodSync(spoolDir, initial);
    const umask = process.umask(0o077);
    try {
      for (const code of ['AGE_CONSENT_UNVERIFIED_DEFERRED', 'IDEMPOTENCY_PAYLOAD_MISMATCH']) {
        assert.ok((await appendSpoolRecord({ code }, { spoolDir })).ok);
      }
      assert.equal(mode(spoolDir), [0o2700, 0o2770].includes(initial) ? initial : dirMode);
      for (const file of 세그먼트(spoolDir)) assert.equal(mode(file), fileMode);
      const locks = [];
      const out = await drainSpoolSegments({ spoolDir, transport: async row => {
        locks.push(mode(path.join(spoolDir, '.drain.lock')));
        return { code: row.code };
      } });
      assert.deepEqual(locks, [fileMode, fileMode]);
      assert.ok(out.ok && out.deferred === 1 && out.quarantined === 1);
      for (const name of ['deferred', 'quarantine']) {
        const dir = path.join(spoolDir, name);
        assert.equal(mode(dir) & 0o777, dirMode);
        if (initial === 0o2770) assert.equal(mode(dir), 0o2770);
        assert.equal(mode(세그먼트(dir)[0]), fileMode);
      }
    } finally { process.umask(umask); }
  }
});

// ── 1. 고르심장부 ─────────────────────────────────────────────────────────
test('고르심장부: 고르심이 taste_human_diff를 스풀에 남기고, 같은 사건은 같은 trace_id · diff_id를 받는다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const 장부 = path.join(임시(t, 'ledger'), '고르심.jsonl');
  assert.match(await 고르심하나(장부), /고르심 적음 — b1 → A · 아르곤 빗나감\(B\)/);
  await 포집.flushLearningCaptures();
  const [r] = 레코드들(spool);
  assert.equal(r.recordKind, 'taste_human_diff');
  assert.equal(r.source, 'goreusim');
  assert.equal(r.businessUnit, 'CONTENTS');
  assert.equal(r.taskSignature, 'taste.goreusim.image');
  assert.deepEqual(r.aiDraftPayload, { 누가: '아르곤', 고름: ['B'], 순위: ['B', 'A', 'C'], 까닭: '빛 방향이 자연스럽다' });
  assert.deepEqual(r.humanFinalPayload, { 고름: ['A'], 말씀: 'A 창가 빛이 더 따뜻하다' });
  assert.deepEqual(r.rejectedAlternatives, ['B', 'C']);
  assert.deepEqual(r.candidateActions, ['A', 'B', 'C'], 'GA11: 결정 당시 후보 ID만(응답 객체 없음)');
  assert.deepEqual(r.tags, ['이미지', '로맨스']);
  assert.equal(r.seed, 'goreusim:b1:2026-12-12T02:00:00.000Z');
  assert.equal(r.trace_id, 포집.deterministicUuid(`trace:${r.seed}`));
  assert.equal(r.diff_id, 포집.deterministicUuid(`diff:${r.seed}`));
  assert.match(r.trace_id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // 장부 형식은 그대로
  const 사건들 = 고르심장부.읽기(장부);
  assert.deepEqual(Object.keys(사건들.at(-1)), ['때', '묶음', '종류', '고름', '말씀']);
});

test('고르심장부: 스풀 자리가 망가져도(파일 · 스위치 꺼짐 · 시험 맥락) 고르심 기록은 그대로 성공한다(Fail-Open)', async (t) => {
  const 막힌 = path.join(임시(t, 'bad'), '파일이다');
  fs.writeFileSync(막힌, 'not a dir');
  스풀켜기(t, 막힌);
  const 장부 = path.join(임시(t, 'ledger'), '고르심.jsonl');
  assert.match(await 고르심하나(장부, 'b2'), /고르심 적음 — b2 → A/);
  await 포집.flushLearningCaptures();
  assert.equal(고르심장부.읽기(장부).filter((e) => e.종류 === '고르심').length, 1);
  const r = await 포집.captureTasteDiff({ source: 'x', taskSignature: 'taste.x', aiDraftPayload: {}, humanFinalPayload: {}, seed: 's' });
  assert.equal(r.ok, false, '쓰기 실패는 돌려주기만 하고 던지지 않는다');

  // 시험 맥락에서 자리를 주지 않으면 실제 홈 스풀을 건드리지 않고 건너뛴다
  delete process.env.SYNK_SPOOL_IN_TEST;
  assert.deepEqual(await 포집.captureTasteDiff({ seed: 's' }), { ok: true, skipped: true, reason: 'test_context' });
  process.env.SYNK_TIER4_TRACE_V1 = 'off';
  assert.deepEqual(await 포집.captureDelayedReward({ seed: 's', rewardHorizon: 'AD_WATCH_72H', spoolDir: 막힌 }), { ok: true, skipped: true, reason: 'switch_off' });
});

function 검증취향(row, choice) {
  assert.equal(row.humanFinalPayload.choice, choice);
  assert.deepEqual(row.candidateActions, ['accept', 'reject']);
  assert.deepEqual(row.rejectedAlternatives, [choice === 'accept' ? 'reject' : 'accept']);
  const [trace, diff] = 드레인.recordToRpcCalls(row).map(x => x.args);
  assert.ok(sovereignInput(trace.p_task_signature, trace.p_state_snapshot, 'choice', trace.p_candidate_actions));
  const canonical = parts => parts.map(p => JSON.stringify(p)).join(':');
  assert.equal(inspectCanonicalPayload(canonical([trace.p_state_snapshot, trace.p_candidate_actions, trace.p_chosen_action]) + ':', 'TRACE'), 'SCRUBBED_VERIFIED');
  assert.equal(inspectCanonicalPayload(canonical([diff.p_ai_draft_payload, diff.p_human_final_payload,
    diff.p_rejected_alternatives, diff.p_taste_or_error_tags]), 'DIFF'), 'SCRUBBED_VERIFIED');
}

// ── 2. 맞대결심사 ─────────────────────────────────────────────────────────
test('맞대결심사: recordVote가 이긴 안 · 진 안 · 보호 3줄을 taste_human_diff로 남긴다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const dir = 임시(t, 'pair');
  const media = path.join(dir, '원본');
  fs.mkdirSync(media);
  const candidates = ['cand-a', 'cand-b'].map((id) => { const f = path.join(media, `${id}.mp4`); fs.writeFileSync(f, id); return { id, label: id, file: f }; });
  const out = path.join(dir, '토너먼트');
  candidates[0].isReference = true;
  const { matches, bracketId } = 맞대결.createTournament({ candidates, seed: 't4', outDir: out });
  const key = JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8'));
  const m = key.matches[0];
  const vote = 맞대결.recordVote({ outDir: out, matchId: matches[0].matchId, judge: '유호님', winnerSymbol: 'B',
    axisWinners: { scrollStop: 'B', opticalRealism: 'A', impactRecall: 'B' },
    weakestMoment: '0:04 둘째 컷 정적', preserveStrength: '0:00 첫 프레임 역광', singleNextUpgrade: '0:06 타격음 맞추기' });
  assert.equal(vote.judge, '유호');
  await 포집.flushLearningCaptures();
  const [r] = 레코드들(spool);
  assert.equal(r.recordKind, 'taste_human_diff');
  assert.equal(r.source, 'pairwise_tournament');
  assert.equal(r.taskSignature, 'taste.pairwise.vote');
  assert.equal(r.humanFinalPayload.candidateId, m.B);
  assert.equal(r.aiDraftPayload.candidateId, m.A);
  검증취향(r, m.B === 'cand-a' ? 'reject' : 'accept');
  assert.ok(!Object.hasOwn(r.aiDraftPayload, 'choice'));
  assert.ok(!Object.hasOwn(r.stateSnapshot, 'passed'));
  assert.equal(r.stateSnapshot.category, 'benchmark');
  assert.equal(r.stateSnapshot.itemCount, 2);
  assert.equal(r.stateSnapshot.pairCount, 1);
  assert.equal(r.humanFinalPayload.weakestMoment.text, '0:04 둘째 컷 정적');
  assert.deepEqual(r.tags, ['owner_vote', 'scrollStop', 'opticalRealism', 'impactRecall']);
  assert.equal(r.seed, `pairwise:${bracketId}:${matches[0].matchId}:${m.A}:${m.B}:유호:${vote.at}`);
  assert.equal(fs.readFileSync(path.join(out, 맞대결.VOTES_FILE), 'utf8').trim().split('\n').length, 1, '투표 장부는 한 줄 그대로');
});

// ── 3. 탈락컷보관 ─────────────────────────────────────────────────────────
test('탈락컷보관: 추가 저장 뒤 taste_human_diff를 남긴다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const bank = path.join(임시(t, 'bank'), '소재은행.json');
  const out = [];
  const code = 탈락컷.main(['추가', '--편', '시험편41', '--이전', 'a/전.png', '--이후', 'a/후.png', '--결함', '손', '--연출메모', '손가락을 소매로 가린다',
    '--자체작', '--은행', bank, '--경로확인생략'], { out: (s) => out.push(s), err: (s) => out.push(s) });
  assert.equal(code, 0, out.join('\n'));
  const item = 탈락컷.readBank(bank).항목[0];
  await 포집.flushLearningCaptures();
  const [r] = 레코드들(spool);
  assert.equal(r.source, 'rejected_cut_bank');
  assert.match(item.id, /^C\d{8}$/, '시험편41은 숫자 여덟 자리가 이어지는 ID를 만든다');
  assert.match(r.stateSnapshot.id, /^[a-f0-9]{64}$/);
  assert.equal(r.taskSignature, 'taste.rejected_cut.hand');
  assert.deepEqual(r.aiDraftPayload, { choice: 'accept', beforePath: 'a/전.png', defect: '손', piece: '시험편41' });
  assert.deepEqual(r.humanFinalPayload, { choice: 'reject', afterPath: 'a/후.png', directionNote: '손가락을 소매로 가린다', purpose: 'pulse' });
  검증취향(r, 'reject');
  assert.equal(r.stateSnapshot.passed, false);
  assert.equal(r.stateSnapshot.category, 'content');
  assert.equal(r.stateSnapshot.enforce, true);
  assert.equal(r.stateSnapshot.defectCount, 1);
  assert.deepEqual(r.tags, ['손', 'pulse', '자체작']);
  assert.equal(r.seed, `rejected_cut:${item.id}`);
});

// ── 4. 게시성과 ───────────────────────────────────────────────────────────
test('게시성과: 장부는 재판정을 모두 보존하고 한 묶음의 같은 보상만 합친다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const ledger = path.join(임시(t, 'perf'), '장부.jsonl');
  const row = (value, verdict = '보통') => ({ kind: '판정', point: '72h', post: 'yt:a', verdict, multiple: { value } });
  const a = row(0.52, '하위 25%'), changed = row(0.52, '상위 25%');
  const before = [row(null), row(' '), row(false), row(-1), { ...a, point: '24h' }];
  const lines = [...before, a, changed, a, row(0), row('0'), row(0.1), row(0.100005), row(1_000_000), row(1_000_001)];
  게시성과.appendLines(ledger, lines);
  await 포집.flushLearningCaptures();
  assert.deepEqual(게시성과.readLedger(ledger), lines);
  const sent = 레코드들(spool);
  assert.deepEqual(sent.map(r => r.seed).sort(), ['0.52000:0.18000', '0.52000:0.63000', '0.00000:0.25000',
    '0.10000:0.27500', '0.10001:0.27500', '1000000.00000:0.75000'].map(k => sha256Hex('post_perf:yt:a:72h:' + k)).sort());
  assert.ok(sent.every(r => r.postKey === sha256Hex('yt:a') && r.traceSeed === r.seed));
  assert.equal(new Set(sent.map(r => r.reward_id)).size, 6);
  assert.equal(new Set(sent.map(r => r.trace_id)).size, 6);
  게시성과.appendLines(ledger, [a]);
  await 포집.flushLearningCaptures();
  assert.equal(레코드들(spool).filter(r => r.baseUnhintedScore === 0.18).length, 2, '다음 호출은 같은 번호로 재전송할 수 있다');
});

test('게시성과: 72h 판정 줄을 장부에 쓰면 delayed_reward가 남고, 화면 · 24h 줄은 남기지 않는다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const ledger = path.join(임시(t, 'perf'), '장부.jsonl');
  게시성과.appendLines(ledger, [
    { kind: '화면', post: 'yt:abc', metrics: { views: 10 } },
    { kind: '판정', post: 'yt:abc', point: '24h', verdict: '보통', multiple: { value: 1 } },
    { kind: '판정', post: 'yt:abc', point: '72h', verdict: '상위 25%', multiple: { value: 3.2, median: 100, n: 5 }, metrics: { views: 320 }, channel: '유튜브' },
  ]);
  assert.equal(fs.readFileSync(ledger, 'utf8').trim().split('\n').length, 3);
  await 포집.flushLearningCaptures();
  const rs = 레코드들(spool);
  assert.equal(rs.length, 1);
  const [r] = rs;
  assert.equal(r.recordKind, 'delayed_reward');
  assert.equal(r.rewardHorizon, 'AD_WATCH_72H');
  assert.equal(r.rawOutcomeValue, 3.2);
  assert.equal(r.baseUnhintedScore, 1);
  assert.equal(r.penaltyScore, 0);
  const seed = 'post_perf:yt:abc:72h:3.20000:1.00000';
  assert.equal(r.postKey, sha256Hex('yt:abc'));
  assert.equal(r.seed, sha256Hex(seed));
  assert.equal(r.traceSeed, r.seed);
  assert.equal(r.reward_id, 포집.deterministicUuid('reward:' + seed));
  assert.equal(r.trace_id, 포집.deterministicUuid('trace:' + seed));
  assert.deepEqual(r.meta, { platform: 'youtube' });
  for (const file of 세그먼트(spool)) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /yt:abc|유튜브/);
  assert.equal(게시성과.성과점수({ verdict: '보통', multiple: { value: 0.5 } }), 0.375);
  assert.equal(게시성과.성과점수({ verdict: '하위 25%', multiple: null }), 0.1);
});

test('72시간 성과는 서버 정밀도에서 같은 관측만 다시 쓰고 배수와 판정 갱신을 구분한다', async t => {
  const spool = 임시(t);
  for (const [value, verdict] of [[0.5, '보통'], [0.500001, '보통'], [0.52, '보통'], [0.52, '잘됨']]) {
    await 게시성과.성과보상포집({ kind: '판정', post: 'yt:a', point: '72h', verdict, multiple: { value } }, { spoolDir: spool });
  }
  const rows = 레코드들(spool);
  assert.equal(rows.length, 4);
  assert.ok(rows.every(r => r.postKey === sha256Hex('yt:a')));
  for (const key of ['trace_id', 'reward_id']) {
    assert.equal(rows[0][key], rows[1][key]);
    assert.equal(new Set(rows.map(r => r[key])).size, 3);
  }
});

// ── 5. 원장드레인 ─────────────────────────────────────────────────────────
async function 두레코드스풀(t) {
  const spool = 임시(t); 스풀켜기(t, spool);
  await 포집.captureTasteDiff({ source: 'goreusim', taskSignature: 'taste.goreusim.영상', stateSnapshot: { 묶음: 'd1' },
    aiDraftPayload: { 고름: ['B'] }, humanFinalPayload: { 고름: ['A'], 말씀: '좋다' }, rejectedAlternatives: ['B'], tags: ['영상'], seed: 'goreusim:d1:t' });
  await 포집.captureDelayedReward({ rewardHorizon: 'AD_WATCH_72H', postKey: 'yt:z', rawOutcomeValue: 2, baseUnhintedScore: 0.75, seed: 'post_perf:yt:z:72h' });
  return spool;
}

test('원장드레인: 2단계 RPC를 engine 프로필 · redirect error · 키 헤더로 보내고 끝난 세그먼트를 지운다', async (t) => {
  const spool = await 두레코드스풀(t);
  assert.equal(세그먼트(spool).length, 2);
  const dry = 드레인.dryRun({ spoolDir: spool });
  assert.deepEqual([dry.records, dry.rpcCalls, dry.wouldQuarantine], [2, 4, 0]);
  assert.equal(세그먼트(spool).length, 2, '드라이런은 스풀을 바꾸지 않는다');
  const { calls, fetchImpl } = 가짜fetch();
  const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.sent, 2);
  assert.deepEqual(calls.map((c) => c.rpc), ['system_ingest_internal_trace', 'system_ingest_internal_human_diff', 'system_ingest_internal_trace', 'system_ingest_delayed_reward']);
  for (const c of calls) {
    assert.equal(c.url.startsWith(`${URL_OK}/rest/v1/rpc/`), true);
    assert.equal(c.init.method, 'POST');
    assert.equal(c.init.redirect, 'error');
    assert.equal(c.init.headers['Accept-Profile'], 'engine');
    assert.equal(c.init.headers['Content-Profile'], 'engine');
    assert.equal(c.init.headers.apikey, KEY);
    assert.equal(c.init.headers.Authorization, `Bearer ${KEY}`);
    assert.ok(c.init.signal instanceof AbortSignal);
  }
  const [trace, diff, rtrace, reward] = calls.map((c) => c.body);
  assert.equal(trace.p_trace_id, 포집.deterministicUuid('trace:goreusim:d1:t'));
  assert.equal(trace.p_task_signature, 'taste.goreusim.video');
  assert.equal(trace.p_engine_source, 'ORIGIN_LOOP');
  assert.equal(trace.p_execution_layer, 'L3_HUMAN');
  assert.equal(trace.p_parent_trace_id, null);
  assert.equal(trace.p_state_snapshot.source, 'goreusim');
  for (const body of [trace, diff, rtrace]) {
    assert.ok(!Object.hasOwn(body, 'p_anonymous_session_id'));
    assert.ok(!Object.hasOwn(body, 'p_claim_secret'));
  }
  assert.equal(diff.p_diff_id, 포집.deterministicUuid('diff:goreusim:d1:t'));
  assert.equal(diff.p_trace_id, trace.p_trace_id);
  assert.equal(diff.p_actor_role, 'FOUNDER_DIRECTOR');
  assert.equal(diff.p_verified_by_test, true);
  assert.deepEqual(diff.p_taste_or_error_tags, ['영상']);
  assert.equal(rtrace.p_business_unit, 'MARKETING');
  assert.equal(rtrace.p_task_signature, 'marketing.post_perf.ad_watch_72h');
  assert.deepEqual(reward, { p_reward_id: 포집.deterministicUuid('reward:post_perf:yt:z:72h'), p_trace_id: rtrace.p_trace_id,
    p_reward_horizon: 'AD_WATCH_72H', p_raw_outcome_value: 2, p_base_unhinted_score: 0.75, p_penalty_score: 0, p_applied_hint_weight: 0 });
  assert.equal(세그먼트(spool).length, 0, '다 보낸 세그먼트는 지운다');
});

test('원장드레인: 서버 처분 코드 — 보류는 deferred/, 멱등 불일치는 quarantine/, 삭제 계정은 파기, 503은 남긴다', async (t) => {
  const 경우 = [
    { code: 'AGE_CONSENT_UNVERIFIED_DEFERRED', status: 400, expect: 'deferred', folder: 'deferred' },
    { code: 'IDEMPOTENCY_PAYLOAD_MISMATCH', status: 409, expect: 'quarantined', folder: 'quarantine' },
    ...['INVALID_INTERNAL_TRACE_ARGS', 'INTERNAL_TRACE_SOURCE_FORBIDDEN', 'INVALID_INTERNAL_DIFF_ARGS',
      'INTERNAL_DIFF_REQUIRES_SYSTEM_TRACE'].map(code => ({ code, status: 400, expect: 'quarantined', folder: 'quarantine' })),
    { code: 'ACCOUNT_DELETED_WRITE_BLOCKED', status: 400, expect: 'dropped', folder: null },
    { code: null, status: 503, expect: 'retained', folder: '' },
  ];
  for (const c of 경우) {
    const spool = 임시(t); 스풀켜기(t, spool);
    await 포집.captureTasteDiff({ source: 'goreusim', taskSignature: 'taste.goreusim.image', aiDraftPayload: { a: 1 }, humanFinalPayload: { b: 2 }, seed: `case:${c.expect}` });
    const { calls, fetchImpl } = 가짜fetch(() => (c.code ? { status: c.status, body: { code: 'P0001', message: c.code, details: null, hint: null } } : { status: 503, body: 'unavailable' }));
    const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
    assert.equal(r[c.expect], 1, `${c.expect}: ${JSON.stringify(r)}`);
    assert.equal(calls.length, 1, '첫 RPC에서 멈춘다');
    assert.equal(세그먼트(spool).length, c.folder === '' ? 1 : 0, `${c.expect}: 본 스풀`);
    if (c.folder) assert.equal(세그먼트(path.join(spool, c.folder)).length, 1, `${c.expect}: ${c.folder}/`);
    if (c.folder === null) {
      for (const f of ['deferred', 'quarantine']) assert.equal(세그먼트(path.join(spool, f)).length, 0, '파기는 어디에도 남기지 않는다');
    }
  }
});

test('원장드레인: 허용 목록 밖 RPC는 부르지 않고 격리, 비허용 호스트는 거부, 스위치 꺼짐이면 건너뛴다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const { appendSpoolRecord } = require('../tools/lib/원장스풀러.js');
  assert.equal((await appendSpoolRecord({ rpcName: 'exec_sql', rpcArgs: { q: 'drop table x' } }, { spoolDir: spool })).ok, true);
  assert.equal((await appendSpoolRecord({ recordKind: 'delayed_reward', seed: 'post_perf:yt:q:7d', rewardHorizon: 'AD_WATCH_7D', businessUnit: 'MARKETING',
    trace_id: 포집.deterministicUuid('trace:q'), reward_id: 포집.deterministicUuid('reward:q'), rawOutcomeValue: 1, baseUnhintedScore: 0.5 }, { spoolDir: spool })).ok, true);
  assert.throws(() => 드레인.recordToRpcCalls({ rpcName: 'exec_sql', rpcArgs: {} }), /IDEMPOTENCY_PAYLOAD_MISMATCH: RPC_NOT_ALLOWED/);
  assert.deepEqual(드레인.recordToRpcCalls({ rpcName: 'ingest_anon_micro_signal', rpcArgs: { p: 1 } }), [{ rpc: 'ingest_anon_micro_signal', args: { p: 1 } }]);
  const { calls, fetchImpl } = 가짜fetch();
  const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
  assert.equal(r.quarantined, 2, JSON.stringify(r));
  assert.equal(calls.length, 0, '허용 목록 밖 · 서버가 받지 않는 보상 시점은 네트워크로 나가지 않는다');
  assert.equal(세그먼트(path.join(spool, 'quarantine')).length, 2);

  for (const bad of ['https://evil.example.com', 'http://abc.supabase.co', 'https://abc.supabase.co.evil.com', 'https://user:pw@abc.supabase.co', 'http://127.0.0.1:54321']) {
    assert.throws(() => 드레인.assertSupabaseUrl(bad), /SUPABASE_URL_(REJECTED|INVALID)/, bad);
  }
  assert.equal(드레인.assertSupabaseUrl('http://127.0.0.1:54321', { allowLocalhost: true }), 'http://127.0.0.1:54321');
  assert.equal(드레인.assertSupabaseUrl(`${URL_OK}/rest/v1`), URL_OK);
  await assert.rejects(() => 드레인.drain({ spoolDir: spool, url: 'https://evil.example.com', key: KEY, fetchImpl }), /SUPABASE_URL_REJECTED/);
  const 글 = [];
  const code = await 드레인.main(['--스풀', spool, '--url', 'https://evil.example.com'], {
    env: { SYNK_SUPABASE_URL: URL_OK, SYNK_SUPABASE_SERVICE_ROLE_KEY: KEY }, log: (s) => 글.push(s), err: (s) => 글.push(s), fetchImpl });
  assert.equal(code, 1);
  assert.equal(글.join('\n').includes(KEY), false, '키 원문을 찍지 않는다');
  assert.equal(calls.length, 0);

  process.env.SYNK_TIER4_TRACE_V1 = 'off';
  assert.deepEqual(await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl }), { ok: true, skipped: true, reason: 'switch_off' });
  assert.equal(드레인.dryRun({ spoolDir: spool }).skipped, true);
  assert.equal((await 포집.captureTasteDiff({ seed: 'x', spoolDir: spool })).skipped, true);
  assert.equal(calls.length, 0);
});

test('원장드레인: 429 · 네트워크 오류는 남기고, 22xxx · 23xxx 자료 오류는 격리한다', async (t) => {
  for (const [respond, expect] of [
    [() => ({ status: 429, body: '' }), 'retained'],
    [() => new TypeError('fetch failed'), 'retained'],
    [() => ({ status: 400, body: { code: '23514', message: 'new row violates check constraint' } }), 'quarantined'],
  ]) {
    const spool = 임시(t); 스풀켜기(t, spool);
    await 포집.captureTasteDiff({ source: 'goreusim', taskSignature: 'taste.x', aiDraftPayload: { a: 1 }, humanFinalPayload: { b: 2 }, seed: `e:${expect}` });
    const { fetchImpl } = 가짜fetch(respond);
    const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
    assert.equal(r[expect], 1, JSON.stringify(r));
  }
});

test('원장드레인: 자격 증명은 SYNK_ → SUPABASE_ → 보안 폴더 파일 순으로 찾는다', (t) => {
  const home = 임시(t, 'home');
  assert.equal(드레인.loadSupabaseConfig({}, { homeDir: home }), null);
  fs.mkdirSync(path.join(home, 'SYNK_보안'));
  fs.writeFileSync(path.join(home, 'SYNK_보안', 'supabase-tier4-drain.json'), JSON.stringify({ url: URL_OK, serviceRoleKey: 'f' }));
  assert.deepEqual(드레인.loadSupabaseConfig({}, { homeDir: home }), { url: URL_OK, key: 'f', from: 'file' });
  assert.equal(드레인.loadSupabaseConfig({ SUPABASE_URL: 'u2', SUPABASE_SERVICE_ROLE_KEY: 'k2' }, { homeDir: home }).key, 'k2');
  assert.equal(드레인.loadSupabaseConfig({ SYNK_SUPABASE_URL: 'u1', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'k1', SUPABASE_URL: 'u2', SUPABASE_SERVICE_ROLE_KEY: 'k2' }, { homeDir: home }).key, 'k1');
});

// ── 6. r2 교차 검수 회귀(아스트라 GA · 카본 A) ─────────────────────────────
const SALT = 'a1'.repeat(32);
const 한줄스풀 = async (t, extra = {}) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  await 포집.captureTasteDiff({ source: 'goreusim', taskSignature: 'taste.x', aiDraftPayload: { a: 1 }, humanFinalPayload: { b: 2 }, seed: `r2:${Math.random()}`, ...extra });
  return spool;
};
const 드레인한번 = async (t, respond) => {
  const spool = await 한줄스풀(t);
  const { calls, fetchImpl } = 가짜fetch(respond);
  const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, salt: SALT, fetchImpl });
  return { r, calls, spool };
};

test('GA1: claim_secret은 로컬 솔트를 섞어 사건 ID만으로 역산하지 못하고, 솔트 파일은 한 번 만들어 계속 쓴다', async (t) => {
  const { createHash } = await import('node:crypto');
  const seed = 'goreusim:b1:2026-12-12T02:00:00.000Z';
  const a = 드레인.anonSessionOf(seed, SALT);
  const b = 드레인.anonSessionOf(seed, 'b2'.repeat(32));
  assert.notEqual(a.p_claim_secret, b.p_claim_secret);
  assert.notEqual(a.p_claim_secret, createHash('sha256').update(`claim:${seed}`).digest('hex'), '솔트 없는 옛 공식으로 역산되지 않는다');
  assert.equal(a.p_claim_secret, createHash('sha256').update(`claim:${SALT}:${seed}`).digest('hex'));
  assert.equal(a.p_anonymous_session_id, `anon_${createHash('sha256').update(a.p_claim_secret).digest('hex').slice(0, 32)}`);
  assert.throws(() => 드레인.anonSessionOf(seed), /LOCAL_SALT_REQUIRED/);
  const internal = { recordKind: 'taste_human_diff', seed, businessUnit: 'CONTENTS', taskSignature: 'taste.x',
    trace_id: 포집.deterministicUuid('trace:s'), diff_id: 포집.deterministicUuid('diff:s'), aiDraftPayload: {}, humanFinalPayload: {} };
  assert.deepEqual(드레인.recordToRpcCalls(internal), 드레인.recordToRpcCalls(internal, { salt: SALT }));
  assert.equal(드레인.ALLOWED_RPCS.size, 10);
  assert.ok(드레인.ALLOWED_RPCS.has('system_apply_scrub_verdict'));
  assert.throws(() => 드레인.recordToRpcCalls({ rpcName: 'system_apply_scrub_verdict', rpcArgs: {} }), /RPC_NOT_ALLOWED/);
  for (const rpcName of ['ingest_anon_decision_trace', 'ingest_anon_human_diff', 'system_ingest_internal_trace', 'system_ingest_internal_human_diff']) {
    const rpcArgs = rpcName.startsWith('ingest_anon_') ? { ...a, p_trace_id: internal.trace_id } : { p_trace_id: internal.trace_id };
    assert.deepEqual(드레인.recordToRpcCalls({ rpcName, rpcArgs }), [{ rpc: rpcName, args: rpcArgs }]);
  }

  const home = 임시(t, 'salthome');
  const s1 = 드레인.resolveLocalSalt({ env: {}, homeDir: home });
  assert.match(s1, /^[0-9a-f]{64}$/);
  assert.equal(드레인.resolveLocalSalt({ env: {}, homeDir: home }), s1, '같은 솔트를 다시 쓴다(멱등)');
  const file = path.join(home, 'SYNK_보안', '원장솔트.key');
  assert.ok(fs.existsSync(file));
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(드레인.resolveLocalSalt({ env: { SYNK_LEARNING_LOCAL_SALT: SALT }, homeDir: home }), SALT, '환경변수가 먼저');
  // 드라이런은 솔트 파일을 만들지 않는다
  const home2 = 임시(t, 'salthome2');
  const spool = await 한줄스풀(t);
  assert.equal(드레인.dryRun({ spoolDir: spool, homeDir: home2 }).rpcCalls, 2);
  assert.equal(fs.existsSync(path.join(home2, 'SYNK_보안')), false, '드라이런은 넘긴 홈에도 솔트 파일을 만들지 않는다');
});

test('GA2: --url이 키의 프로젝트와 다르면 키를 보내지 않고 URL_KEY_ORIGIN_MISMATCH로 멈춘다', async (t) => {
  const spool = await 한줄스풀(t);
  const { calls, fetchImpl } = 가짜fetch();
  const 글 = [];
  const env = { SYNK_SUPABASE_URL: URL_OK, SYNK_SUPABASE_SERVICE_ROLE_KEY: KEY, SYNK_LEARNING_LOCAL_SALT: SALT };
  const io = { env, homeDir: 임시(t, 'h'), log: (s) => 글.push(s), err: (s) => 글.push(s), fetchImpl };
  assert.equal(await 드레인.main(['--스풀', spool, '--url', 'https://otherproject.supabase.co'], io), 1);
  assert.match(글.join('\n'), /URL_KEY_ORIGIN_MISMATCH/);
  assert.equal(글.join('\n').includes(KEY), false);
  assert.equal(calls.length, 0, '다른 프로젝트로 한 번도 보내지 않는다');
  // 같은 프로젝트면 보낸다
  assert.equal(await 드레인.main(['--스풀', spool, '--url', `${URL_OK}/rest/v1`], io), 0, 글.join('\n'));
  assert.ok(calls.length > 0 && calls.every((c) => c.url.startsWith(URL_OK)));

  // 환경변수 URL과 파일 키의 프로젝트가 다르면 섞지 않는다
  const home = 임시(t, 'mix');
  fs.mkdirSync(path.join(home, 'SYNK_보안'));
  fs.writeFileSync(path.join(home, 'SYNK_보안', 'supabase-tier4-drain.json'), JSON.stringify({ url: URL_OK, serviceRoleKey: 'filekey' }));
  const mix = 드레인.loadSupabaseConfig({ SYNK_SUPABASE_URL: 'https://otherproject.supabase.co' }, { homeDir: home });
  assert.equal(mix.key, null);
  assert.equal(mix.mismatch, true);
  assert.equal(드레인.loadSupabaseConfig({ SYNK_SUPABASE_URL: `${URL_OK}/x` }, { homeDir: home }).key, 'filekey', '같은 origin이면 합친다');
  // URL 없이 키만 준 출처는 쓰지 않는다
  assert.equal(드레인.loadSupabaseConfig({ SYNK_SUPABASE_SERVICE_ROLE_KEY: 'lonely' }, { homeDir: 임시(t, 'e') }).key, null);
  const 글2 = [];
  assert.equal(await 드레인.main(['--스풀', spool, '--url', URL_OK], { ...io, env: { SYNK_SUPABASE_SERVICE_ROLE_KEY: 'lonely', SYNK_LEARNING_LOCAL_SALT: SALT },
    log: (s) => 글2.push(s), err: (s) => 글2.push(s) }), 1);
  assert.equal(글2.join('\n').includes('lonely'), false);
});

test('GA3 · GA4 · GA13: 5xx는 본문 무관 재시도, 제약 오류 본문 속 처분 문자열은 무시, 23503은 재시도', async (t) => {
  // 503 본문에 처분 코드가 있어도 파기하지 않는다
  let x = await 드레인한번(t, () => ({ status: 503, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED' } }));
  assert.equal(x.r.retained, 1, JSON.stringify(x.r));
  assert.equal(x.r.dropped, 0);
  assert.equal(세그먼트(x.spool).length, 1);
  // 23514 제약 오류의 message · details에 사용자 문자열로 처분 코드가 섞여도 격리(파기 아님)
  x = await 드레인한번(t, () => ({ status: 400, body: { code: '23514', message: 'new row violates check constraint: value "ACCOUNT_DELETED_WRITE_BLOCKED"',
    details: 'Failing row contains (ACCOUNT_DELETED_WRITE_BLOCKED, UNDER_14_UNCONSENTED_BLOCKED)' } }));
  assert.equal(x.r.quarantined, 1, JSON.stringify(x.r));
  assert.equal(x.r.dropped, 0);
  // P0001이어도 message 맨 앞 단독 토큰이 아니면 처분하지 않는다
  x = await 드레인한번(t, () => ({ status: 400, body: { code: 'P0001', message: 'INVALID_ARGS near ACCOUNT_DELETED_WRITE_BLOCKED' } }));
  assert.equal(x.r.retained, 1, JSON.stringify(x.r));
  x = await 드레인한번(t, () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED_X' } }));
  assert.equal(x.r.retained, 1, JSON.stringify(x.r));
  // 맨 앞 토큰이면 처분한다
  x = await 드레인한번(t, () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED: trace' } }));
  assert.equal(x.r.dropped, 1, JSON.stringify(x.r));
  // 23503(부모 미도착)은 남겨 두고 다음 주기에
  x = await 드레인한번(t, () => ({ status: 409, body: { code: '23503', message: 'violates foreign key constraint' } }));
  assert.equal(x.r.retained, 1, JSON.stringify(x.r));
  assert.equal(x.r.quarantined, 0);
  // TRACE_NOT_FOUND도 재시도
  x = await 드레인한번(t, () => ({ status: 400, body: { code: 'P0001', message: 'TRACE_NOT_FOUND' } }));
  assert.equal(x.r.retained, 1);
});

test('GA19 · GA20: 거대 본문은 MAX_BODY까지만 읽고 끊으며, null · 배열 JSON 본문에도 깨지지 않는다', async (t) => {
  let pulled = 0; let cancelled = false;
  const stream = new ReadableStream({
    pull(c) { pulled++; c.enqueue(new Uint8Array(4096).fill(65)); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const text = await 드레인.readBodyLimited({ body: stream });
  assert.equal(text.length, 8192);
  assert.ok(cancelled, '나머지는 끊는다');
  assert.ok(pulled <= 3);
  for (const body of ['null', '[1,2]', '"ACCOUNT_DELETED_WRITE_BLOCKED"', '42']) {
    const x = await 드레인한번(t, () => ({ status: 400, body }));
    assert.equal(x.r.retained, 1, `${body}: ${JSON.stringify(x.r)}`);
  }
});

test('GA10 · GA17 · A5 · GA11: 후보에 고른 안 포함, 서명 없음 격리, 기존 trace 보상은 합성 부모 없이, raw 비유한수는 격리', () => {
  const seed = 'goreusim:z';
  const base = { recordKind: 'taste_human_diff', seed, businessUnit: 'CONTENTS', taskSignature: 'taste.x',
    trace_id: 포집.deterministicUuid(`trace:${seed}`), diff_id: 포집.deterministicUuid(`diff:${seed}`),
    aiDraftPayload: { 고름: ['B'] }, humanFinalPayload: { 고름: ['A'] }, rejectedAlternatives: ['B', 'C'] };
  const [trace] = 드레인.recordToRpcCalls(base, { salt: SALT });
  // 예전 줄(candidateActions 없음)은 고름 ∪ 탈락안(r4 GA2) — 최종 응답 객체 자체는 후보에 끼워 넣지 않는다
  assert.deepEqual(trace.args.p_candidate_actions, ['A', 'B', 'C']);
  const [withCands] = 드레인.recordToRpcCalls({ ...base, candidateActions: ['A', 'B', 'C'] }, { salt: SALT });
  assert.deepEqual(withCands.args.p_candidate_actions, ['A', 'B', 'C']);
  const [emptyCands] = 드레인.recordToRpcCalls({ ...base, candidateActions: [] }, { salt: SALT });
  assert.deepEqual(emptyCands.args.p_candidate_actions, ['A', 'B', 'C']);
  assert.throws(() => 드레인.recordToRpcCalls({ ...base, taskSignature: undefined }, { salt: SALT }), /task_signature/);
  assert.throws(() => 드레인.recordToRpcCalls({ ...base, taskSignature: 123 }, { salt: SALT }), /task_signature/);

  const reward = { recordKind: 'delayed_reward', rewardHorizon: 'AD_WATCH_72H', businessUnit: 'MARKETING', seed: 'post_perf:yt:q:72h',
    reward_id: 포집.deterministicUuid('reward:post_perf:yt:q:72h'), rawOutcomeValue: 1.5, baseUnhintedScore: 0.5 };
  // 기존 결정 trace에 잇는 보상 — 보상 RPC 하나만, 부모 trace_id 그대로
  const linked = 드레인.recordToRpcCalls({ ...reward, traceSeed: 'goreusim:z', trace_id: 포집.deterministicUuid('trace:goreusim:z') }, { salt: SALT });
  assert.deepEqual(linked.map((c) => c.rpc), ['system_ingest_delayed_reward']);
  assert.equal(linked[0].args.p_trace_id, 포집.deterministicUuid('trace:goreusim:z'));
  // 독립 보상(traceSeed 없음 · 같음)은 합성 부모를 만든다
  for (const traceSeed of [undefined, reward.seed]) {
    const own = 드레인.recordToRpcCalls({ ...reward, traceSeed, trace_id: 포집.deterministicUuid(`trace:${reward.seed}`) }, { salt: SALT });
    assert.deepEqual(own.map((c) => c.rpc), ['system_ingest_internal_trace', 'system_ingest_delayed_reward']);
  }
  // c19는 p_raw_outcome_value NULL을 거절한다 — 유한수가 아닌 값은 서버로 보내지 않고 바로 격리한다
  for (const bad of [null, undefined, 'abc', NaN]) {
    assert.throws(() => 드레인.recordToRpcCalls({ ...reward, rawOutcomeValue: bad, trace_id: 포집.deterministicUuid(`trace:${reward.seed}`) }, { salt: SALT }),
      /IDEMPOTENCY_PAYLOAD_MISMATCH: rawOutcomeValue가 유한수가 아니다/, String(bad));
  }
});

test('GA14 · GA22 · GA7 · GA21 · A4: CLI 오타 비노출, 스위치 꺼짐 무자격 0, 스풀 환경변수, 디렉터리 아닌 스풀 오류, BOM 설정', async (t) => {
  const 글 = [];
  const io = { env: {}, homeDir: 임시(t, 'h'), log: (s) => 글.push(s), err: (s) => 글.push(s) };
  assert.equal(await 드레인.main(['--key=super-secret-value'], io), 1);
  assert.match(글.join('\n'), /모르는 선택 또는 위치 인자\(비노출\)/);
  assert.equal(글.join('\n').includes('super-secret-value'), false);
  글.length = 0;
  assert.equal(await 드레인.main(['--모름'], io), 1);
  assert.match(글.join('\n'), /모르는 선택: --모름/, '값 없는 순수 플래그 이름만 찍는다');

  글.length = 0;
  assert.equal(await 드레인.main([], { ...io, env: { SYNK_TIER4_TRACE_V1: 'off' } }), 0, '자격 없이도 조용히 끝');
  assert.match(글.join('\n'), /건너뜀/);
  assert.equal(await 드레인.main(['--json'], { ...io, env: { SYNK_AGENT_LOOP_V1: 'off' } }), 0);
  assert.equal(JSON.parse(글.at(-1)).reason, 'switch_off');

  const spool = await 한줄스풀(t);
  글.length = 0;
  assert.equal(await 드레인.main(['--드라이런', '--json'], { ...io, env: { SYNK_LEARNING_SPOOL_DIR: spool } }), 0);
  assert.equal(JSON.parse(글.at(-1)).records, 1, 'SYNK_LEARNING_SPOOL_DIR을 본다');

  const 파일 = path.join(임시(t, 'f'), 'not-dir');
  fs.writeFileSync(파일, 'x');
  assert.equal(드레인.dryRun({ spoolDir: 파일 }).reason, 'SPOOL_NOT_DIRECTORY');
  const dr = await 드레인.drain({ spoolDir: 파일, url: URL_OK, key: KEY, salt: SALT, fetchImpl: 가짜fetch().fetchImpl });
  assert.deepEqual([dr.ok, dr.reason], [false, 'SPOOL_NOT_DIRECTORY']);
  assert.equal(await 드레인.main(['--드라이런', '--스풀', 파일], io), 1);
  assert.equal(드레인.dryRun({ spoolDir: path.join(파일 + '-없음') }).records, 0, '없는 스풀은 빈 스풀');

  const home = 임시(t, 'bom');
  fs.mkdirSync(path.join(home, 'SYNK_보안'));
  fs.writeFileSync(path.join(home, 'SYNK_보안', 'supabase-tier4-drain.json'), `\uFEFF${JSON.stringify({ url: URL_OK, serviceRoleKey: 'bomkey' })}`, 'utf8');
  assert.deepEqual(드레인.loadSupabaseConfig({}, { homeDir: home }), { url: URL_OK, key: 'bomkey', from: 'file' });
});

test('GA9 · A1: 맞대결 AI 심사자 투표는 human_diff로 남기지 않고, 오너 투표만 남긴다', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const dir = 임시(t, 'pair');
  const media = path.join(dir, '원본');
  fs.mkdirSync(media);
  const candidates = ['c-a', 'c-b', 'c-c', 'c-d'].map((id) => { const f = path.join(media, `${id}.mp4`); fs.writeFileSync(f, id); return { id, label: id, file: f }; });
  const out = path.join(dir, '토너먼트');
  const { matches } = 맞대결.createTournament({ candidates, seed: 'ga9', outDir: out });
  const 투표 = (judge, matchId) => 맞대결.recordVote({ outDir: out, matchId, judge, winnerSymbol: 'A',
    axisWinners: { scrollStop: 'A', opticalRealism: 'A', impactRecall: 'A' },
    weakestMoment: '0:01 첫 컷 흔들림', preserveStrength: '0:02 빛', singleNextUpgrade: '0:03 소리' });
  투표('아르곤', matches[0].matchId);
  await 포집.flushLearningCaptures();
  assert.equal(레코드들(spool).length, 0, 'AI 투표는 L3_HUMAN 학습원이 아니다');
  투표('유호님', matches[0].matchId);
  await 포집.flushLearningCaptures();
  const rs = 레코드들(spool);
  assert.equal(rs.length, 1);
  assert.deepEqual(rs[0].tags.slice(0, 1), ['owner_vote']);
});

test('GA8 · A3 · GA11 · A2 · GA12: 게시성과 7d · 배수 없는 72h 건너뜀(조회수 섞지 않음), 배수 0 단조성, 스풀의 null 보상은 즉시 격리', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const ledger = path.join(임시(t, 'perf'), '장부.jsonl');
  게시성과.appendLines(ledger, [
    { kind: '판정', post: 'yt:7', point: '7d', verdict: '잘됨', multiple: { value: 2 } },
    { kind: '판정', post: 'yt:n', point: '72h', verdict: '보통', multiple: null, metrics: { views: 5000 } },
    { kind: '판정', post: 'yt:z', point: '72h', verdict: '보통', multiple: { value: 0 }, metrics: { views: 0 } },
  ]);
  assert.equal(게시성과.성과보상포집({ kind: '판정', post: 'yt:7', point: '7d', verdict: '잘됨' }), null);
  await 포집.flushLearningCaptures();
  const rs = 레코드들(spool);
  assert.equal(rs.length, 1, '7d와 배수 없는 72h는 격리 오염 없이 건너뛴다');
  assert.ok(rs.every((r) => r.rewardHorizon === 'AD_WATCH_72H'));
  const byPost = Object.fromEntries(rs.map((r) => [r.postKey, r]));
  assert.equal(byPost[sha256Hex('yt:n')], undefined, '배수가 없으면 조회수로 대신하지 않고 남기지 않는다');
  assert.equal(byPost[sha256Hex('yt:z')].rawOutcomeValue, 0, '배수 0은 0');
  for (const multiple of [null, { value: null }, { value: 'x' }, { value: -1 }, { value: Infinity }]) {
    assert.equal(게시성과.성과보상포집({ kind: '판정', post: 'yt:m', point: '72h', verdict: '보통', multiple }), null, JSON.stringify(multiple));
  }
  await 포집.flushLearningCaptures();
  assert.equal(레코드들(spool).length, 1, '배수 없는 72h는 직접 불러도 스풀에 쓰지 않는다');

  // 예전 판으로 스풀에 이미 들어온 null 보상은 서버로 보내지 않고 드레인에서 바로 격리한다
  const nulSpool = 임시(t, 'nul');
  const { appendSpoolRecord } = require('../tools/lib/원장스풀러.js');
  assert.equal((await appendSpoolRecord({ recordKind: 'delayed_reward', seed: 'post_perf:yt:n:72h', rewardHorizon: 'AD_WATCH_72H', businessUnit: 'MARKETING',
    trace_id: 포집.deterministicUuid('trace:post_perf:yt:n:72h'), reward_id: 포집.deterministicUuid('reward:post_perf:yt:n:72h'),
    rawOutcomeValue: null, baseUnhintedScore: 0.5 }, { spoolDir: nulSpool })).ok, true);
  const { calls, fetchImpl } = 가짜fetch();
  const dr = await 드레인.drain({ spoolDir: nulSpool, url: URL_OK, key: KEY, salt: SALT, fetchImpl });
  assert.equal(dr.quarantined, 1, JSON.stringify(dr));
  assert.equal(calls.length, 0, 'null 보상은 네트워크로 나가지 않는다');
  assert.equal(세그먼트(nulSpool).length, 0);
  assert.equal(세그먼트(path.join(nulSpool, 'quarantine')).length, 1);

  const 점수 = (value) => 게시성과.성과점수({ verdict: '보통', multiple: value === undefined ? null : { value } });
  assert.equal(점수(0), 0.25);
  const 줄 = [0, 0.1, 0.5, 1, 2, 3].map(점수);
  for (let i = 1; i < 줄.length; i++) assert.ok(줄[i] >= 줄[i - 1], `단조: ${줄}`);
  assert.equal(점수(undefined), 0.5, '결측은 판정 이름만');
});

test('GA18 · A6 · GA23: 프로토타입 낱말 오염 없음, 결정론 UUID 골든 값 고정', () => {
  assert.equal(포집.signatureSlug('taste.constructor'), 'taste.constructor');
  assert.equal(포집.signatureSlug('taste.tostring'), 'taste.tostring');
  assert.match(포집.signatureSlug('taste.__proto__'), /^taste\.proto_x[0-9a-f]{8}$/);
  assert.equal(포집.signatureSlug('taste.goreusim.이미지'), 'taste.goreusim.image');
  assert.equal(포집.NAMESPACE, 'c19e4a52-7d3b-5f0e-9a61-5eed0f7a1d42');
  assert.equal(포집.deterministicUuid('trace:golden'), '3b4db57b-48e1-501a-833e-9875e0dd411b');
  assert.equal(포집.deterministicUuid('x', 'y'), '5f845998-2f9f-519f-8b0d-9af2542a2086');
});

test('A7: node --test 밖에서 *.test.mjs를 직접 실행해도 홈 스풀에 쓰지 않는다', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const home = 임시(t, 'fakehome');
  const out = 엔트리실행(t, home, '가짜.test.cjs', []);
  assert.deepEqual(JSON.parse(out), { ok: true, skipped: true, reason: 'test_context' });
  assert.equal(fs.existsSync(path.join(home, 'SYNK_보안')), false);
});

// GA8: 어느 폴더에서 node --test를 돌려도 같은 모듈을 찾는다(작업 폴더가 아닌 이 시험 파일 기준)
const 포집경로 = fileURLToPath(new URL('../tools/lib/고유학습포집.js', import.meta.url));
/** 임시 폴더에 엔트리 스크립트를 써서 node <스크립트> <인자…>로 돌린다 — 홈은 가짜, 시험 환경변수는 모두 뺀다 */
function 엔트리실행(t, home, 이름, 인자) {
  const dir = 임시(t, 'entry');
  const file = path.join(dir, 이름);
  fs.writeFileSync(file, `const p=require(${JSON.stringify(포집경로)});p.captureTasteDiff({seed:'a7:'+Date.now(),taskSignature:'taste.x',aiDraftPayload:{},humanFinalPayload:{}}).then(r=>process.stdout.write(JSON.stringify(r)));`);
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ['NODE_TEST_CONTEXT', 'SYNK_SPOOL_IN_TEST', 'SYNK_LEARNING_SPOOL_DIR', 'SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1']) delete env[k];
  return require('node:child_process').execFileSync(process.execPath, [file, ...인자], { env, encoding: 'utf8', cwd: dir });
}

test('GA2(r3): 일반 도구가 시험 파일을 인자로 받아도(node review.cjs tests/a.test.mjs) test_context로 건너뛰지 않는다', (t) => {
  const home = 임시(t, 'fakehome2');
  const out = JSON.parse(엔트리실행(t, home, 'review.cjs', ['tests/a.test.mjs']));
  assert.notEqual(out.reason, 'test_context', JSON.stringify(out));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.ok(세그먼트(path.join(home, 'SYNK_보안', '원장스풀')).length >= 1, '가짜 홈 스풀에 실제로 썼다');
});

test('GA8(r3): 포집 모듈 경로는 작업 폴더가 아닌 시험 파일 기준이다', () => {
  assert.ok(fs.existsSync(포집경로));
  assert.equal(require(포집경로), 포집);
});

test('GA9(r3): 같은 오너가 같은 매치에서 다시 투표하면 새 trace_id, 같은 투표 객체 재처리는 같은 trace_id', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const dir = 임시(t, 'pair9');
  const media = path.join(dir, '원본');
  fs.mkdirSync(media);
  const candidates = ['r-a', 'r-b'].map((id) => { const f = path.join(media, `${id}.mp4`); fs.writeFileSync(f, id); return { id, label: id, file: f }; });
  const out = path.join(dir, '토너먼트');
  const { matches } = 맞대결.createTournament({ candidates, seed: 'ga9r3', outDir: out });
  const 투표 = (winnerSymbol) => 맞대결.recordVote({ outDir: out, matchId: matches[0].matchId, judge: '유호님', winnerSymbol,
    axisWinners: { scrollStop: winnerSymbol, opticalRealism: winnerSymbol, impactRecall: winnerSymbol },
    weakestMoment: '0:01 흔들림', preserveStrength: '0:02 빛', singleNextUpgrade: '0:03 소리' });
  const v1 = 투표('A');
  await new Promise((r) => setTimeout(r, 5));
  const v2 = 투표('B');
  assert.notEqual(v1.at, v2.at);
  await 포집.flushLearningCaptures();
  const rs = 레코드들(spool);
  assert.equal(rs.length, 2);
  assert.notEqual(rs[0].trace_id, rs[1].trace_id, '선택을 바꾼 재투표는 새 trace_id');
  assert.notEqual(rs[0].diff_id, rs[1].diff_id);
  // 같은 투표 객체(같은 at)는 같은 시드 → 멱등
  const [cA, cB] = rs[0].stateSnapshot.candidates;
  const seed = (v) => `pairwise:${v.bracketId}:${v.matchId}:${cA}:${cB}:${v.judge}:${v.at}`;
  assert.equal(rs[0].trace_id, 포집.deterministicUuid(`trace:${seed(v1)}`));
  assert.equal(rs[1].trace_id, 포집.deterministicUuid(`trace:${seed(v2)}`));
});

test('GA10(r3): 처분 코드는 유효한 JSON 객체 + P0001 + 정확한 message 앞 토큰일 때만', async (t) => {
  for (const [label, respond, expect] of [
    ['평문 =false', () => ({ status: 400, body: 'ACCOUNT_DELETED_WRITE_BLOCKED=false' }), 'retained'],
    ['평문 코드만', () => ({ status: 400, body: 'ACCOUNT_DELETED_WRITE_BLOCKED' }), 'retained'],
    ['JSON message =false', () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED=false' } }), 'retained'],
    ['SQLSTATE 없는 JSON', () => ({ status: 400, body: { message: 'ACCOUNT_DELETED_WRITE_BLOCKED' } }), 'retained'],
    ['message 비문자열', () => ({ status: 400, body: { code: 'P0001', message: ['ACCOUNT_DELETED_WRITE_BLOCKED'] } }), 'retained'],
    ['정확 코드', () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED' } }), 'dropped'],
    // c19 RAISE EXCEPTION은 'CODE' 또는 'CODE: …'만 — 공백 뒤 꼬리는 처분으로 보지 않는다(r4 GA3 · GA9)
    ['코드 + 공백', () => ({ status: 400, body: { code: 'P0001', message: 'AGE_CONSENT_UNVERIFIED_DEFERRED pending' } }), 'retained'],
    ['코드 + 콜론', () => ({ status: 400, body: { code: 'P0001', message: 'AGE_CONSENT_UNVERIFIED_DEFERRED: pending' } }), 'deferred'],
  ]) {
    const x = await 드레인한번(t, respond);
    assert.equal(x.r[expect], 1, `${label}: ${JSON.stringify(x.r)}`);
    if (expect !== 'dropped') assert.equal(x.r.dropped, 0, label);
  }
});

test('GA12(r3): 위치 인자나 값 붙은 토큰으로 서비스 키를 줘도 stderr · stdout에 한 바이트도 찍지 않는다', async (t) => {
  const 비밀 = 'eyJhbGciOiJIUzI1NiJ9.service_role_secret_payload.sig';
  for (const argv of [[비밀], ['--드라이런', 비밀], [`--key=${비밀}`], [`--${'x'.repeat(40)}`], ['-k', 비밀], [`--url=${비밀}`]]) {
    const 글 = [];
    const code = await 드레인.main(argv, { env: {}, homeDir: 임시(t, 'h12'), log: (s) => 글.push(s), err: (s) => 글.push(s) });
    assert.equal(code, 1, argv.join(' '));
    const 출력 = 글.join('\n');
    assert.equal(출력.includes(비밀), false, `비노출: ${argv.length}`);
    assert.equal(출력.includes('eyJhbG'), false);
    assert.match(출력, /모르는 선택 또는 위치 인자\(비노출\)/);
  }
});

test('GA4 · GA5(r3): 시험 맥락 실제 홈은 프로세스 고정 솔트, 임시 홈은 파일 솔트를 원자 생성 · 재사용', async (t) => {
  const real = os.homedir();
  const env = { NODE_TEST_CONTEXT: 'child-v8' };
  const a = 드레인.resolveLocalSalt({ env, homeDir: real });
  assert.equal(드레인.resolveLocalSalt({ env, homeDir: real }), a, '같은 프로세스에서는 같은 솔트');
  assert.notEqual(드레인.resolveLocalSalt({ env, homeDir: 임시(t, 'other-home') }), a, '임시 홈은 프로세스 고정 솔트가 아니라 제 파일 솔트');
  // 503 재시도에서도 내부 trace를 같은 인수로 보낸다.
  const spool = await 한줄스풀(t);
  const traces = [];
  let n = 0;
  const { fetchImpl } = 가짜fetch((rpc, body) => { if (rpc === 'system_ingest_internal_trace') traces.push(body); return n++ === 0 ? { status: 503, body: '' } : { status: 200, body: '' }; });
  const r1 = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
  assert.equal(r1.retained, 1, JSON.stringify(r1));
  const r2 = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
  assert.equal(r2.sent, 1, JSON.stringify(r2));
  assert.equal(traces.length, 2);
  assert.deepEqual(traces[0], traces[1]);
  assert.ok(!Object.hasOwn(traces[0], 'p_claim_secret'));

  // 임시 홈을 명시하면 그 홈에 솔트 파일을 만들고 다시 쓴다(시험 맥락이어도)
  const home = 임시(t, 'salt-atomic');
  const s1 = 드레인.resolveLocalSalt({ env, homeDir: home });
  const dir = path.join(home, 'SYNK_보안');
  assert.equal(fs.readFileSync(path.join(dir, '원장솔트.key'), 'utf8').trim(), s1);
  assert.equal(드레인.resolveLocalSalt({ env, homeDir: home }), s1);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), [], '임시 파일을 남기지 않는다');
  // 동시 생성 흉내 — 여러 번 불러도 모두 같은 값, 빈 파일을 읽지 않는다
  const home2 = 임시(t, 'salt-race');
  const 값들 = await Promise.all(Array.from({ length: 8 }, () => Promise.resolve().then(() => 드레인.resolveLocalSalt({ env: {}, homeDir: home2 }))));
  assert.equal(new Set(값들).size, 1);
  assert.match(값들[0], /^[0-9a-f]{64}$/);
});


test('GA1 · GA7(r4): 예전 review_patch_resolved taste_human_diff 줄은 결정 trace(L2) 한 건으로만 바꾼다', () => {
  const seed = 'review_resolved:다시1:' + 'b'.repeat(64);
  const rec = { recordKind: 'taste_human_diff', source: 'review_patch_resolved', seed, businessUnit: 'CORE_OPS', taskSignature: 'guard.review.p1_resolved',
    trace_id: 포집.deterministicUuid(`trace:${seed}`), diff_id: 포집.deterministicUuid(`diff:${seed}`),
    aiDraftPayload: { 지적: ['G1'] }, humanFinalPayload: { 끝고리: '다시1', verifiedByReview: true }, rejectedAlternatives: [] };
  const calls = 드레인.recordToRpcCalls(rec, { salt: SALT });
  assert.deepEqual(calls.map((c) => c.rpc), ['system_ingest_internal_trace']);
  assert.equal(calls.filter((c) => c.rpc === 'system_ingest_internal_human_diff').length, 0);
  assert.equal(calls[0].args.p_execution_layer, 'L2_SYSTEM2_LLM');
  assert.equal(calls[0].args.p_model_provider_id, 'internal-review-capture');
  const [external] = 드레인.recordToRpcCalls({ ...rec, provider: 'opus-blind-eye' }, { salt: SALT });
  assert.equal(external.args.p_model_provider_id, 'opus-blind-eye');
  assert.deepEqual(calls[0].args.p_chosen_action, rec.humanFinalPayload);
});

test('GA2 · GA10(r4): candidateActions 없는 예전 고르심 줄은 stateSnapshot.후보 → 고름 ∪ 탈락안 순으로 후보를 되살린다', () => {
  const seed = 'goreusim:old';
  const base = { recordKind: 'taste_human_diff', seed, businessUnit: 'CONTENTS', taskSignature: 'taste.x',
    trace_id: 포집.deterministicUuid(`trace:${seed}`), diff_id: 포집.deterministicUuid(`diff:${seed}`),
    aiDraftPayload: { 고름: ['B'] }, humanFinalPayload: { 고름: ['A'] }, rejectedAlternatives: ['B', 'C'] };
  const [fromSnap] = 드레인.recordToRpcCalls({ ...base, stateSnapshot: { 후보: ['A', 'B', 'C'] } }, { salt: SALT });
  assert.deepEqual(fromSnap.args.p_candidate_actions, ['A', 'B', 'C']);
  const [fromPick] = 드레인.recordToRpcCalls(base, { salt: SALT });
  assert.deepEqual(fromPick.args.p_candidate_actions, ['A', 'B', 'C']);
  const [fromRejected] = 드레인.recordToRpcCalls({ ...base, humanFinalPayload: { 메모: 'x' } }, { salt: SALT });
  assert.deepEqual(fromRejected.args.p_candidate_actions, ['B', 'C']);
});

test('GA3 · GA9(r4): message가 「코드 = false」처럼 공백 뒤 등호면 파기하지 않는다', async (t) => {
  const x = await 드레인한번(t, () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED = false' } }));
  assert.equal(x.r.retained, 1, JSON.stringify(x.r));
  assert.equal(x.r.dropped, 0);
});

test('GA5 · GA6(r4): bracketId 없는 두 토너먼트의 같은 시각 M01 오너 투표도 후보가 다르면 다른 trace_id · diff_id', async (t) => {
  const spool = 임시(t); 스풀켜기(t, spool);
  const 원래 = Date.prototype.toISOString;
  Date.prototype.toISOString = function () { return '2026-12-12T00:00:00.000Z'; };
  t.after(() => { Date.prototype.toISOString = 원래; });
  for (const [폴더, ids] of [['t1', ['p-a', 'p-b']], ['t2', ['p-c', 'p-d']]]) {
    const dir = 임시(t, `pair-r4-${폴더}`);
    const media = path.join(dir, '원본');
    fs.mkdirSync(media);
    const candidates = ids.map((id) => { const f = path.join(media, `${id}.mp4`); fs.writeFileSync(f, id); return { id, label: id, file: f }; });
    const out = path.join(dir, '토너먼트');
    const { matches } = 맞대결.createTournament({ candidates, seed: 'r4', outDir: out });
    const 키 = JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8'));
    if (키.bracketId !== undefined) { delete 키.bracketId; fs.writeFileSync(path.join(out, 맞대결.KEY_FILE), JSON.stringify(키)); }
    맞대결.recordVote({ outDir: out, matchId: matches[0].matchId, judge: '유호님', winnerSymbol: 'A',
      axisWinners: { scrollStop: 'A', opticalRealism: 'A', impactRecall: 'A' },
      weakestMoment: '0:01', preserveStrength: '0:02', singleNextUpgrade: '0:03' });
  }
  await 포집.flushLearningCaptures();
  const rs = 레코드들(spool);
  assert.equal(rs.length, 2);
  assert.equal(rs[0].stateSnapshot.bracketId, null);
  assert.equal(rs[1].stateSnapshot.bracketId, null);
  assert.equal(rs[0].stateSnapshot.matchId, rs[1].stateSnapshot.matchId);
  assert.notEqual(rs[0].trace_id, rs[1].trace_id);
  assert.notEqual(rs[0].diff_id, rs[1].diff_id);
});

// ── Edge Function(tier4-drain) 폴백 — 운영은 engine 스키마를 PostgREST에 열지 않는다 ──────────────
const 비공개 = { status: 406, body: { code: 'PGRST106', message: 'Invalid schema: engine', details: null, hint: null } };
const REST = `${URL_OK}/rest/v1/rpc/`;
const EDGE = `${URL_OK}/functions/v1/tier4-drain/`;
/** REST와 Edge 응답을 따로 정하는 주입 fetch */
function 갈래fetch({ rest = () => 비공개, edge = () => ({ status: 204, body: '' }) } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const u = String(url);
    const 길 = u.startsWith(EDGE) ? 'edge' : u.startsWith(REST) ? 'rest' : `뜻밖의 주소 ${u}`;
    calls.push({ url: u, 길, rpc: u.split('/').pop(), init });
    const r = 길 === 'edge' ? edge() : rest();
    if (r instanceof Error) throw r;
    return new Response(r.status === 204 ? null : typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status });
  };
  return { calls, fetchImpl };
}
const 한RPC = (fetchImpl, 더 = {}) => 드레인.callRpc({ url: URL_OK, key: KEY, rpc: 'ingest_anon_micro_signal', args: { p: 1 }, fetchImpl, ...더 });

test('Edge 폴백: 406 PGRST106이면 tier4-drain으로 한 번 다시 보내고, 같은 드레인의 다음 RPC · 레코드는 REST를 거치지 않는다', async (t) => {
  const spool = await 두레코드스풀(t);
  const { calls, fetchImpl } = 갈래fetch();
  const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.sent, 2);
  assert.equal(세그먼트(spool).length, 0);
  assert.deepEqual(calls.map((c) => [c.길, c.rpc]), [
    ['rest', 'system_ingest_internal_trace'], ['edge', 'system_ingest_internal_trace'], ['edge', 'system_ingest_internal_human_diff'],
    ['edge', 'system_ingest_internal_trace'], ['edge', 'system_ingest_delayed_reward']]);
  assert.equal(calls[1].init.body, calls[0].init.body, '같은 본문을 그대로 다시 보낸다');
  for (const c of calls) {
    assert.equal(c.init.method, 'POST');
    assert.equal(c.init.redirect, 'error');
    assert.ok(c.init.signal instanceof AbortSignal);
    if (c.길 === 'edge') assert.deepEqual(c.init.headers, { 'Content-Type': 'application/json', Accept: 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}` });
  }
});

test('Edge 폴백: REST 응답 전에 인자가 바뀌어도 처음 보낸 본문을 그대로 보낸다', async () => {
  const args = { p_trace_id: 'trace-1', payload: { label: '처음' } };
  const 원문 = JSON.stringify(args);
  const { calls, fetchImpl } = 갈래fetch({ rest: () => {
    args.p_trace_id = 'trace-2';
    args.payload.label = '변경';
    return 비공개;
  } });
  assert.deepEqual(await 한RPC(fetchImpl, { args }), { ok: true });
  assert.deepEqual(calls.map(c => c.길), ['rest', 'edge']);
  assert.equal(calls[0].init.body, 원문);
  assert.equal(calls[1].init.body, calls[0].init.body);
});

test('Edge 폴백: REST에서 120ms를 쓰면 200ms 중 남은 80ms만 Edge에 준다', async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const { calls, fetchImpl } = 갈래fetch({ rest: () => { now += 120; return 비공개; } });
  assert.deepEqual(await 한RPC(fetchImpl, { timeoutMs: 200 }), { ok: true });
  assert.deepEqual(calls.map(c => c.길), ['rest', 'edge']);
  assert.deepEqual(timeout.mock.calls.map(c => c.arguments[0]), [200, 80]);
  assert.equal(calls[1].init.signal, timeout.mock.calls[1].result);
});

test('Edge 폴백: REST에서 제한 시간을 다 쓰면 Edge 요청 없이 NETWORK로 재시도한다', async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { calls, fetchImpl } = 갈래fetch({ rest: () => { now += 200; return 비공개; } });
  assert.deepEqual(await 한RPC(fetchImpl, { timeoutMs: 200 }), { ok: false, retry: true, reason: 'NETWORK' });
  assert.deepEqual(calls.map(c => c.길), ['rest']);
});

test('Edge 폴백: useEdge면 처음부터 Edge로 보내고, 폴백 콜백은 실제로 돌아설 때만 한 번 부른다', async () => {
  let 돌아섬 = 0;
  const onEdgeFallback = () => { 돌아섬 += 1; };
  let f = 갈래fetch();
  assert.deepEqual(await 한RPC(f.fetchImpl, { useEdge: true, onEdgeFallback }), { ok: true });
  assert.deepEqual([f.calls.map((c) => c.길), 돌아섬], [['edge'], 0]);
  f = 갈래fetch();
  const transport = 드레인.createTransport({ url: URL_OK, key: KEY, salt: 'a'.repeat(64), fetchImpl: f.fetchImpl, useEdge: true });
  assert.deepEqual(await transport({ rpcName: 'ingest_anon_micro_signal', rpcArgs: { p: 1 } }), { ok: true });
  assert.deepEqual(f.calls.map((c) => c.길), ['edge']);
  f = 갈래fetch();
  assert.deepEqual(await 한RPC(f.fetchImpl, { onEdgeFallback }), { ok: true });
  assert.deepEqual([f.calls.map((c) => c.길), 돌아섬], [['rest', 'edge'], 1]);
  // Edge가 다시 PGRST106을 줘도 더 돌지 않는다
  f = 갈래fetch({ edge: () => 비공개 });
  assert.deepEqual(await 한RPC(f.fetchImpl), { ok: false, retry: true, reason: 'HTTP_406' });
  assert.equal(f.calls.length, 2);
});

test('Edge 폴백: Edge 응답도 처분(파기 · 보류) · 재시도 · 격리를 REST와 똑같이 판정한다', async (t) => {
  for (const [label, edge, expect, folder] of [
    ['파기', () => ({ status: 400, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED' } }), 'dropped', null],
    ['보류', () => ({ status: 400, body: { code: 'P0001', message: 'AGE_CONSENT_UNVERIFIED_DEFERRED' } }), 'deferred', 'deferred'],
    ['23503', () => ({ status: 409, body: { code: '23503', message: 'violates foreign key constraint' } }), 'retained', ''],
    ['22P02', () => ({ status: 400, body: { code: '22P02', message: 'invalid input syntax for type uuid' } }), 'quarantined', 'quarantine'],
    ['429', () => ({ status: 429, body: '' }), 'retained', ''],
    ['503 본문 무시', () => ({ status: 503, body: { code: 'P0001', message: 'ACCOUNT_DELETED_WRITE_BLOCKED' } }), 'retained', ''],
    ['네트워크', () => new TypeError('fetch failed'), 'retained', ''],
  ]) {
    const spool = 임시(t); 스풀켜기(t, spool);
    await 포집.captureTasteDiff({ source: 'goreusim', taskSignature: 'taste.x', aiDraftPayload: { a: 1 }, humanFinalPayload: { b: 2 }, seed: `edge:${label}` });
    const { calls, fetchImpl } = 갈래fetch({ edge });
    const r = await 드레인.drain({ spoolDir: spool, url: URL_OK, key: KEY, fetchImpl });
    assert.deepEqual(calls.map((c) => c.길), ['rest', 'edge'], label);
    for (const k of ['sent', 'dropped', 'deferred', 'quarantined', 'retained']) assert.equal(r[k], k === expect ? 1 : 0, `${label} ${k}: ${JSON.stringify(r)}`);
    for (const f of ['', 'deferred', 'quarantine']) assert.equal(세그먼트(path.join(spool, f)).length, f === folder ? 1 : 0, `${label}: ${f || '본 스풀'}`);
  }
});

test('Edge 폴백: PGRST106이 아닌 406과 406이 아닌 PGRST106은 Edge로 보내지 않고 다시 할 일로 남긴다', async () => {
  for (const [status, body] of [
    [406, { code: 'PGRST116', message: 'no rows' }], [406, { message: 'PGRST106' }], [406, 'PGRST106'], [406, ''], [406, 'null'], [406, [{ code: 'PGRST106' }]],
    [404, { code: 'PGRST106' }], [400, { code: 'PGRST106' }], [503, { code: 'PGRST106' }],
  ]) {
    let 돌아섬 = 0;
    const { calls, fetchImpl } = 갈래fetch({ rest: () => ({ status, body }) });
    const r = await 한RPC(fetchImpl, { onEdgeFallback: () => { 돌아섬 += 1; } });
    assert.deepEqual(r, { ok: false, retry: true, reason: `HTTP_${status}` }, JSON.stringify(body));
    assert.deepEqual([calls.map((c) => c.길), 돌아섬], [['rest'], 0], JSON.stringify(body));
  }
});

test('Edge 폴백: Edge 길에서도 supabase.co 밖의 호스트 · 허용 밖 RPC는 요청 없이 거부하고, 리디렉션은 따라가지 않는다', async () => {
  const { calls, fetchImpl } = 갈래fetch();
  for (const url of ['https://evil.example.com', 'http://abc.supabase.co', 'https://abc.supabase.co.evil.com']) {
    await assert.rejects(한RPC(fetchImpl, { url, useEdge: true }), /SUPABASE_URL_REJECTED/, url);
    assert.throws(() => 드레인.createTransport({ url, key: KEY, salt: 'a'.repeat(64), fetchImpl, useEdge: true }), /SUPABASE_URL_REJECTED/, url);
  }
  await assert.rejects(한RPC(fetchImpl, { rpc: 'exec_sql', useEdge: true }), /RPC_NOT_ALLOWED/);
  assert.equal(calls.length, 0);

  // 진짜 fetch로 로컬 서버가 Edge 길에서 302를 줘도 튕긴 자리에 키 · 자료가 가지 않는다
  const http = await import('node:http');
  const 받음 = [];
  const server = http.createServer((req, res) => {
    받음.push(req.url);
    req.resume();
    if (req.url.startsWith('/rest/')) { res.writeHead(406, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(비공개.body)); }
    else { res.writeHead(302, { Location: '/stolen' }); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const r = await 드레인.callRpc({ url: `http://127.0.0.1:${server.address().port}`, key: KEY, rpc: 'ingest_anon_micro_signal', args: { p: 1 }, allowLocalhost: true });
    assert.deepEqual(r, { ok: false, retry: true, reason: 'NETWORK' });
    assert.deepEqual(받음, ['/rest/v1/rpc/ingest_anon_micro_signal', '/functions/v1/tier4-drain/ingest_anon_micro_signal']);
  } finally { server.closeAllConnections(); await new Promise((ok) => server.close(ok)); }
});

test('정기 실행(--url 없음)은 보낼 스풀이 없거나 자격이 없으면 조용히 0으로 건너뛰고, 남은 조각 수만 알린다(12-12)', async (t) => {
  // 12-12 — 자격이 없는 PC에서 「SYNK 코텍스 원장드레인」이 매시간 「Supabase 주소나 서비스 키가 없다」로 종료 1을 냈다.
  const 글 = [];
  const io = { env: {}, homeDir: 임시(t, 'h-skip'), log: (s) => 글.push(s), err: (s) => 글.push(s) };
  const 빈 = 임시(t, 'empty-spool');
  assert.equal(await 드레인.main(['--스풀', 빈, '--json'], io), 0);
  assert.deepEqual(JSON.parse(글.at(-1)), { ok: true, skipped: true, reason: 'empty_spool', pending: 0 });
  assert.equal(await 드레인.main(['--스풀', path.join(빈, '없는자리'), '--json'], io), 0, '스풀 폴더가 아직 없어도 빈 스풀');
  const spool = await 한줄스풀(t);
  assert.equal(await 드레인.main(['--스풀', spool, '--json'], io), 0);
  const 남음 = JSON.parse(글.at(-1));
  assert.deepEqual([남음.ok, 남음.skipped, 남음.reason], [true, true, 'no_credentials']);
  assert.ok(남음.pending >= 1);
  assert.equal(세그먼트(spool).length >= 1, true, '자격이 없으면 스풀을 건드리지 않는다');
  // 손으로 --url을 준 실행은 지금처럼 자격이 없으면 1이다
  assert.equal(await 드레인.main(['--스풀', spool, '--url', URL_OK], io), 1);
  // deferred/를 읽지 못하면(여기서는 폴더 자리에 파일 — ENOTDIR) 셀 수 없는 스풀이라 빈 스풀로 건너뛰지 않고 1로 알린다(GPT GA12 · 카본 A4)
  const 막힘 = 임시(t, 'deferred-unreadable');
  fs.writeFileSync(path.join(막힘, 'deferred'), 'x');
  assert.equal(드레인.pendingSegments(막힘), null);
  assert.equal(await 드레인.main(['--스풀', 막힘, '--json'], io), 1);
  assert.equal(드레인.pendingSegments(path.join(막힘, '없는자리')), 0, '폴더가 없으면 0');
});

test('Wave 1 B1, CB1 시험 환경 표시가 있어도 실제 fetch 경로는 미등록 프로젝트를 거부한다', async () => {
  const env = { NODE_TEST_CONTEXT: '1' };
  const options = { url: URL_OK, key: KEY, salt: SALT, rpc: 'ingest_anon_micro_signal', args: {}, env, fetchImpl: globalThis.fetch };
  assert.throws(() => 드레인.createTransport(options), /SUPABASE_URL_REJECTED/);
  await assert.rejects(드레인.callRpc(options), /SUPABASE_URL_REJECTED/);
  assert.doesNotThrow(() => 드레인.createTransport({ ...options, allowedRefs: ['abcdefghij'] }));
});

test('Wave 1 A4, CA1, CA9 스풀 임시 파일과 결과 파일은 같은 폴더에 있고 구판 청소 규칙에 맞는다', async t => {
  const spoolDir = 임시(t);
  스풀켜기(t, spoolDir);
  const { appendSpoolRecord } = require('../tools/lib/원장스풀러.js');
  const pairs = [];
  const rename = fs.renameSync;
  const spy = t.mock.method(fs, 'renameSync', (from, to) => {
    if (path.dirname(to) === spoolDir) pairs.push([from, to]);
    return rename(from, to);
  });
  const result = await appendSpoolRecord({ rpcName: 'ingest_anon_micro_signal', rpcArgs: {} }, { spoolDir });
  spy.mock.restore();
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(pairs.length, 1);
  const [[from, to]] = pairs;
  assert.equal(path.dirname(from), spoolDir);
  assert.ok(path.basename(from).startsWith('.spool-tmp-' + process.pid + '-'));
  assert.equal(fs.existsSync(from), false);
  assert.deepEqual(세그먼트(spoolDir), [to]);
});
