// 기업 팀 반나절 공감과 소통 체험(experiences/exp-team-talk) 자동 시험.
// 실행: node --test tests/exp-team-talk.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  computeRosterPlan,
  SCHEDULE_BLOCKS,
  TOTAL_MINUTES,
  createMissionEngine,
  EMOTION_CARDS,
  FORBIDDEN_KEYS,
  VR_SCENES,
} from '../experiences/exp-team-talk/src/mission-engine.mjs';
import { createTeamTalkServer, isSameModulePath, POST_BODY_KEYS } from '../experiences/exp-team-talk/server.mjs';

// ───────────── 도우미 ─────────────

async function withServer(fn, options = {}) {
  const server = createTeamTalkServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn({ server, port, base: `http://127.0.0.1:${port}` });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

/** 질문지 응답마다 새로 만드는 익명 1회용 번호. */
const sid = () => randomUUID();

function rawRequest(port, { method = 'GET', path = '/', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 정적 파일 */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function post(port, path, payload) {
  const body = JSON.stringify(payload);
  return rawRequest(port, {
    method: 'POST', path, body,
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  });
}

/** SSE 연결을 열고 원하는 이벤트가 올 때까지 기다린다. */
function openSse(port) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/events' }, (res) => {
      let buffer = '';
      const waiters = [];
      const events = [];
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk;
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const event = /^event: (.+)$/m.exec(frame)?.[1];
          const data = /^data: (.+)$/m.exec(frame)?.[1];
          if (!event) continue;
          const parsed = { event, data: data ? JSON.parse(data) : null };
          events.push(parsed);
          for (const w of [...waiters]) {
            if (w.name === parsed.event && (!w.match || w.match(parsed.data))) { waiters.splice(waiters.indexOf(w), 1); w.resolve(parsed); }
          }
        }
      });
      resolve({
        status: res.statusCode,
        headers: res.headers,
        events,
        waitFor(name, ms = 2000) {
          const found = events.find((e) => e.event === name && !e.used);
          if (found) { found.used = true; return Promise.resolve(found); }
          return new Promise((res2, rej2) => {
            const timer = setTimeout(() => rej2(new Error(`SSE ${name} 이벤트가 오지 않았습니다`)), ms);
            waiters.push({ name, resolve: (e) => { clearTimeout(timer); e.used = true; res2(e); } });
          });
        },
        /** 조건에 맞는 이벤트가 (이미 왔거나) 올 때까지 기다린다. */
        waitUntil(name, match, ms = 2000) {
          const found = events.find((e) => e.event === name && match(e.data));
          if (found) return Promise.resolve(found);
          return new Promise((res2, rej2) => {
            const timer = setTimeout(() => rej2(new Error(`조건에 맞는 SSE ${name} 이벤트가 오지 않았습니다`)), ms);
            waiters.push({ name, match, resolve: (e) => { clearTimeout(timer); res2(e); } });
          });
        },
        close() { req.destroy(); },
      });
    });
    req.on('error', reject);
  });
}

function solveStages12(engine, t = 0) {
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1'], t).correct, true);
  assert.equal(engine.submitMrStage2({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, t + 60000).correct, true);
}

// ───────────── 1. 편성과 시간표 ─────────────

test('12~30명 세 조 편성과 헤드셋·보조 계산', () => {
  const expected = {
    12: [4, 4, 4], 13: [5, 4, 4], 14: [5, 5, 4], 15: [5, 5, 5], 20: [7, 7, 6], 30: [10, 10, 10],
  };
  for (const [n, groups] of Object.entries(expected)) {
    assert.deepEqual(computeRosterPlan(Number(n)).groups, groups, `${n}명`);
  }
  const table = {
    12: { perZoneHeadsets: 2, activeHeadsets: 4, spareHeadsets: 1, rentalHeadsets: 5 },
    13: { perZoneHeadsets: 3, activeHeadsets: 6, spareHeadsets: 1, rentalHeadsets: 7 },
    14: { perZoneHeadsets: 3, activeHeadsets: 6, spareHeadsets: 1, rentalHeadsets: 7 },
    15: { perZoneHeadsets: 3, activeHeadsets: 6, spareHeadsets: 1, rentalHeadsets: 7 },
    20: { perZoneHeadsets: 4, activeHeadsets: 8, spareHeadsets: 1, rentalHeadsets: 9 },
    25: { perZoneHeadsets: 5, activeHeadsets: 10, spareHeadsets: 2, rentalHeadsets: 12 },
    30: { perZoneHeadsets: 5, activeHeadsets: 10, spareHeadsets: 2, rentalHeadsets: 12 },
  };
  for (const [n, want] of Object.entries(table)) {
    const plan = computeRosterPlan(Number(n));
    for (const [k, v] of Object.entries(want)) assert.equal(plan[k], v, `${n}명 ${k}`);
    assert.equal(plan.assistants, 2);
  }
  for (let n = 12; n <= 30; n += 1) {
    const plan = computeRosterPlan(n);
    assert.equal(plan.groups.reduce((a, b) => a + b, 0), n);
    assert.ok(Math.max(...plan.groups) - Math.min(...plan.groups) <= 1);
    assert.equal(plan.rentalHeadsets, plan.activeHeadsets + plan.spareHeadsets);
  }
  for (const bad of [11, 31, 12.5, '20', NaN, undefined]) {
    assert.throws(() => computeRosterPlan(bad), Error, String(bad));
  }
});

test('180분 6구간 시간표와 회전 배정', () => {
  assert.equal(SCHEDULE_BLOCKS.length, 6);
  assert.deepEqual(SCHEDULE_BLOCKS.map((b) => b.minutes), [15, 40, 10, 40, 40, 35]);
  assert.equal(SCHEDULE_BLOCKS.reduce((s, b) => s + b.minutes, 0), 180);
  assert.equal(TOTAL_MINUTES, 180);
  assert.deepEqual({ ...SCHEDULE_BLOCKS[1].assignments }, { A: 1, B: 2, C: 3 });
  assert.deepEqual({ ...SCHEDULE_BLOCKS[3].assignments }, { C: 1, A: 2, B: 3 });
  assert.deepEqual({ ...SCHEDULE_BLOCKS[4].assignments }, { B: 1, C: 2, A: 3 });
  assert.equal(SCHEDULE_BLOCKS[1].zone3Mode, 'baseline');
  assert.equal(SCHEDULE_BLOCKS[3].zone3Mode, 'afterVr');
  assert.equal(SCHEDULE_BLOCKS[4].zone3Mode, 'mrVr');
  // 세 회전 동안 모든 조가 세 구역을 한 번씩 돈다
  for (const g of ['A', 'B', 'C']) {
    const zones = [1, 3, 4].map((i) => SCHEDULE_BLOCKS[i].assignments[g]).sort();
    assert.deepEqual(zones, [1, 2, 3], `${g}조`);
  }
});

// ───────────── 2. MR 비대칭 ─────────────

test('MR 착용자 화면과 안내자 지침서가 서로의 정보를 갖지 않는다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  const wearer = engine.getMrWearerView();
  const guide = engine.getMrGuideView();

  assert.equal(wearer.stage1.cards.length, 6);
  const c = Object.fromEntries(wearer.stage1.cards.map((x) => [x.id, x]));
  assert.deepEqual([c.C1.border, c.C1.symbol, c.C1.urgent], ['red', '■', false]);
  assert.deepEqual([c.C2.border, c.C2.symbol, c.C2.urgent], ['gray', '▲', true]);
  assert.deepEqual([c.C3.border, c.C3.symbol, c.C3.urgent], ['red', '▲', true]);
  assert.deepEqual([c.C4.border, c.C4.symbol, c.C4.urgent], ['blue', '●', true]);
  assert.deepEqual([c.C5.border, c.C5.symbol, c.C5.urgent], ['red', '●', false]);
  assert.deepEqual([c.C6.border, c.C6.symbol, c.C6.urgent], ['gray', '■', false]);
  assert.deepEqual(wearer.stage2.numbers, ['104', '209', '315', '422']);
  assert.equal(wearer.stage3.timer.phase, 'idle');
  // 3단계를 시작하기 전에는 새 요청과 작업 목록을 미리 보여 주지 않는다
  assert.equal(wearer.stage3Cards, null);
  const wearerBefore = JSON.stringify(wearer);
  for (const early of ['R1', 'T1', 'T2', 'T3', '고객사 긴급 시연', '주간 보고서', '결제 오류', '내일 발표']) {
    assert.ok(!wearerBefore.includes(early), `3단계 시작 전 착용자 화면에 ${early} 노출`);
  }

  assert.equal(guide.stage1.rule, '긴급 표시가 있어도 빨간 테두리가 아니면 보류한다. 빨간 테두리 카드 3장만 골라 기호 순서 `▲ → ● → ■`대로 배치한다.');
  assert.equal(guide.stage2.rule, '숫자 첫째 자리(1→긴급배포, 2→고객답변, 3→일정조정, 4→재고확인)로 한글 코드명을 합의해 연결한다.');
  assert.equal(guide.stage3.rule, null, '3단계 진입 전에는 3단계 기준을 보여 주지 않는다');

  // 1·2단계를 정상으로 마치고 3단계를 시작하면 그때 공개한다
  solveStages12(engine);
  const guide3 = engine.getMrGuideView();
  assert.equal(guide3.stage3.rule, '새 요청이 들어오면 30초 안에 오늘 마감 영향이 가장 작은 작업 1가지를 버리기로 합의해 도장을 찍는다. 30초 초과 시 경고음과 함께 비상 연장 15초가 1회 주어진다.');
  assert.equal(engine.getMrWearerView().stage3Cards, null, '3단계 진입만으로는 아직 공개하지 않는다');
  engine.startMrStage3();
  const wearer3 = engine.getMrWearerView();
  assert.equal(wearer3.stage3Cards.request.id, 'R1');
  assert.equal(wearer3.stage3Cards.request.title, '고객사 긴급 시연 자료 수정');
  assert.deepEqual(wearer3.stage3Cards.tasks.map((t) => [t.id, t.title]), [
    ['T1', '주간 보고서 꾸미기'], ['T2', '결제 오류 수정'], ['T3', '내일 발표 핵심 슬라이드'],
  ]);

  for (const view of [wearer, wearer3]) {
    const wearerText = JSON.stringify(view);
    for (const secret of ['긴급배포', '고객답변', '일정조정', '재고확인', '보류한다', '▲ → ● → ■', '버리기로', 'answer', 'rule', 'codebook']) {
      assert.ok(!wearerText.includes(secret), `착용자 화면에 ${secret} 노출`);
    }
  }
  for (const view of [guide, engine.getMrGuideView()]) {
    const guideText = JSON.stringify(view);
    for (const secret of ['C1', 'C3', 'C5', 'T1', 'T2', 'R1', '104', '209', '315', '422', 'border', 'symbol', 'cards', 'tasks', 'numbers', '"red"', '주간 보고서', '결제 오류', '내일 발표']) {
      assert.ok(!guideText.includes(secret), `안내자 지침서에 ${secret} 노출`);
    }
  }
});

test('MR 1~2단계 판정, 3회 오답 잠금과 진행자 리셋', () => {
  let now = 0;
  const engine = createMissionEngine({ now: () => now });
  assert.equal(engine.submitMrStage1(['C3', 'C2', 'C1']).correct, false); // 긴급 표시 함정
  assert.equal(engine.submitMrStage1(['C1', 'C5', 'C3']).correct, false);
  assert.equal(engine.getMrWearerView().locked, false);
  const third = engine.submitMrStage1(['C4', 'C5', 'C1']);
  assert.equal(third.correct, false);
  assert.equal(third.locked, true);
  assert.equal(engine.getMrWearerView().locked, true);
  assert.equal(engine.getMrGuideView().locked, true);
  assert.throws(() => engine.submitMrStage1(['C3', 'C5', 'C1']), (e) => e.code === 'mr_locked' && e.status === 423);
  assert.throws(() => engine.startMrStage3(), (e) => e.code === 'mr_locked');
  assert.equal(engine.getObservation().mrLockCount, 1);

  engine.resetMr();
  const fresh = engine.getMrWearerView();
  assert.equal(fresh.locked, false);
  assert.equal(fresh.errors, 0);
  assert.equal(fresh.stage, 1);

  // 1단계 정답 뒤 2단계 오답도 같은 누적 오답에 쌓인다
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1']).correct, true);
  assert.equal(engine.submitMrStage1 && engine.getMrWearerView().stage, 2);
  assert.equal(engine.submitMrStage2({ 104: '고객답변', 209: '긴급배포', 315: '일정조정', 422: '재고확인' }).correct, false);
  assert.equal(engine.submitMrStage2({ 104: '긴급배포' }).correct, false);
  assert.equal(engine.submitMrStage2({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고' }).locked, true);
  engine.resetMr();
  now = 1000;
  engine.submitMrStage1(['C3', 'C5', 'C1']);
  now = 1000 + 3 * 60000;
  const ok = engine.submitMrStage2({ 104: '긴급 배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' });
  assert.equal(ok.correct, true);
  assert.equal(ok.stage, 3);
  assert.deepEqual(engine.getObservation().mrTermAgreementMinutes, [3]);
});

test('MR 3단계: 30초 안 완료, 15초 비상 연장 완료, 46초 미완료', () => {
  // 30초 안
  {
    const engine = createMissionEngine();
    solveStages12(engine);
    engine.startMrStage3(100000);
    const r = engine.submitMrStage3('T1', 100000 + 30000);
    assert.equal(r.correct, true);
    assert.equal(r.phase, 'completed');
    assert.equal(r.result, 'within30s');
    assert.equal(r.extensionUsed, false);
    assert.throws(() => engine.submitMrStage3('T1', 100000 + 31000), (e) => e.code === 'stage3_closed');
    assert.equal(engine.getObservation().mrStage3Within30s, 1);
  }
  // 오답은 시간 안에서 다시 고를 수 있다, 비상 연장 안 완료
  {
    const engine = createMissionEngine();
    solveStages12(engine);
    engine.startMrStage3(0);
    assert.equal(engine.submitMrStage3('T2', 10000).correct, false);
    const ext = engine.getMrStage3State(30001);
    assert.equal(ext.phase, 'extension');
    assert.equal(ext.warningAlarm, true);
    assert.equal(ext.extensionUsed, true);
    assert.equal(ext.message, '30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.');
    const guide = engine.getMrGuideView(31000);
    assert.equal(guide.stage3.timer.phase, 'extension');
    const r = engine.submitMrStage3('T1', 45000);
    assert.equal(r.correct, true);
    assert.equal(r.result, 'withinExtension');
    assert.equal(r.phase, 'completed');
    assert.equal(engine.getObservation().mrStage3WithinExtension, 1);
    assert.equal(engine.getObservation().mrExtensionUsedCount, 1);
  }
  // 상태 조회 없이 바로 연장 구간에서 제출해도 연장 처리된다
  {
    const engine = createMissionEngine();
    solveStages12(engine);
    engine.startMrStage3(0);
    const r = engine.submitMrStage3('T1', 40000);
    assert.equal(r.result, 'withinExtension');
    assert.equal(r.extensionUsed, true);
    assert.equal(r.warningAlarm, true);
  }
  // 46초 미완료와 제출 차단
  {
    const engine = createMissionEngine();
    solveStages12(engine);
    engine.startMrStage3(0);
    const state = engine.getMrStage3State(46000);
    assert.equal(state.phase, 'incomplete');
    assert.equal(state.result, 'incomplete');
    assert.equal(state.message, '비상 연장 15초까지 합의하지 못해 미완료로 마쳤습니다. 잠시 뒤 정리 시간에 왜 합의가 멈췄는지 함께 돌아봅니다.');
    assert.throws(() => engine.submitMrStage3('T1', 46001), (e) => e.code === 'stage3_closed' && e.status === 409);
    assert.equal(engine.getObservation().mrStage3Incomplete, 1);
    assert.equal(state.elapsedMs, 45000, '미완료 경과 시간은 처음 조회한 46초가 아니라 한도 45초로 고정한다');
    assert.equal(engine.getMrStage3State(99000).elapsedMs, 45000);
    engine.resetMr();
    assert.equal(engine.getMrStage3State(50000).phase, 'idle');
  }
  // 조회 없이 46초에 바로 제출해도 막힌다
  {
    const engine = createMissionEngine();
    solveStages12(engine);
    engine.startMrStage3(0);
    assert.throws(() => engine.submitMrStage3('T1', 46000), (e) => e.code === 'stage3_closed');
  }
});

test('비상정지 중에는 3단계 시계가 멈추고 재개하면 남은 시간부터 잇는다', () => {
  const engine = createMissionEngine();
  solveStages12(engine);
  engine.startMrStage3(0);
  engine.emergencyStop(20000);
  assert.throws(() => engine.submitMrStage3('T1', 25000), (e) => e.code === 'emergency_stopped' && e.status === 423);
  assert.equal(engine.getMrStage3State(90000).phase, 'running');
  engine.resume(100000);
  assert.equal(engine.getMrStage3State(105000).phase, 'running'); // 실제 경과 25초
  assert.equal(engine.submitMrStage3('T1', 109000).result, 'within30s');
});

// ───────────── 3. HTTP: MR 분리, VR, 비상정지, 질문지, 본문 제한, 경로 ─────────────

test('HTTP: MR 착용자·안내자 주소가 따로 응답하고 잠금·리셋이 동작한다', async () => {
  await withServer(async ({ port }) => {
    const wearer = (await rawRequest(port, { path: '/api/mr/wearer' })).json;
    const guide = (await rawRequest(port, { path: '/api/mr/guide' })).json;
    assert.equal(wearer.role, 'wearer');
    assert.equal(guide.role, 'guide');
    assert.ok(!JSON.stringify(wearer).includes('긴급배포'));
    assert.ok(!JSON.stringify(guide).includes('C3'));
    for (let i = 0; i < 3; i += 1) assert.equal((await post(port, '/api/mr/stage1', { order: ['C2', 'C4', 'C6'], resetVersion: 0 })).json.correct, false);
    const locked = await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 });
    assert.equal(locked.status, 423);
    assert.equal(locked.json.error, 'mr_locked');
    assert.equal(locked.json.message, '오답이 3회 쌓여 보드가 잠겼습니다. 혼자 추측하지 말고 안내자와 조건을 맞춘 뒤 진행자에게 리셋을 요청하세요.');
    assert.equal((await post(port, '/api/mr/reset', {})).status, 200);
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 1 })).json.correct, true);
    const s2 = await post(port, '/api/mr/stage2', { mapping: { 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, resetVersion: 1 });
    assert.equal(s2.json.correct, true);
    const start = await post(port, '/api/mr/stage3/start', { resetVersion: 1 });
    assert.equal(start.json.phase, 'running');
    const done = await post(port, '/api/mr/stage3/submit', { taskId: 'T1', resetVersion: 1 });
    assert.equal(done.json.result, 'within30s');
  });
});

test('HTTP: VR 보고는 음성·식별자·자유 글·허용 밖 감정을 400으로 거부하고 삭제·재시도만 센다', async () => {
  await withServer(async ({ port, server }) => {
    const scenes = (await rawRequest(port, { path: '/api/vr/scenes' })).json;
    assert.deepEqual(scenes.emotions, ['방어적이었다', '압박감을 느꼈다', '설명할 틈이 없었다', '핵심은 이해됐다', '존중받는 느낌이었다']);
    assert.equal(scenes.scenes.length, 2);
    for (const s of scenes.scenes) assert.equal(s.sampleLines.length, 3);
    assert.equal(VR_SCENES.scene2.notifications.length, 4);

    for (const key of FORBIDDEN_KEYS) {
      const r = await post(port, '/api/vr/event', { scene: 'scene1', localAudioPurged: true, [key]: 'x' });
      assert.equal(r.status, 400, `${key} 거부`);
      assert.equal(r.json.error, 'forbidden_field');
    }
    const nested = await post(port, '/api/vr/event', { scene: 'scene1', emotion: '방어적이었다', perspective: 'listener', extra: { audioData: 'AAAA' } });
    assert.equal(nested.status, 400);
    const badEmotion = await post(port, '/api/vr/event', { scene: 'scene1', emotion: '화가 났다' });
    assert.equal(badEmotion.status, 400);
    assert.equal(badEmotion.json.error, 'invalid_emotion');
    assert.equal((await post(port, '/api/vr/event', { scene: 'scene9', localAudioPurged: true })).status, 400);
    assert.equal((await post(port, '/api/vr/event', { scene: 'scene1', localAudioPurged: 'yes' })).status, 400);
    assert.equal(server.engine.getObservation().vrPurgeCheckedCount, 0, '거부된 요청은 세지 않는다');

    assert.equal((await post(port, '/api/vr/event', { scene: 'scene1', localAudioPurged: true, consentMode: 'voice' })).status, 200);
    assert.equal((await post(port, '/api/vr/event', { scene: 'scene2', localAudioPurged: true })).status, 200);
    assert.equal((await post(port, '/api/vr/event', { scene: 'scene2', retryCompleted: true })).status, 200);
    for (const emotion of EMOTION_CARDS) assert.equal((await post(port, '/api/vr/event', { scene: 'scene1', emotion })).status, 200);
    const obs = (await rawRequest(port, { path: '/api/observation' })).json;
    assert.equal(obs.vrPurgeCheckedCount, 2);
    assert.equal(obs.vrRetryCompletedCount, 1);
    assert.equal(obs.vrEmotionCounts['핵심은 이해됐다'], 1);
  });
});

test('HTTP: 즉시 중단은 모든 구역 조작을 막고 SSE로 바로 알리며 다시 열 수 있다', async () => {
  await withServer(async ({ port }) => {
    const sse = await openSse(port);
    assert.equal(sse.status, 200);
    assert.match(sse.headers['content-type'], /text\/event-stream/);
    await sse.waitFor('state');

    const stop = await post(port, '/api/session/emergency-stop', {});
    assert.equal(stop.status, 200);
    assert.equal(stop.json.stopped, true);
    const ev = await sse.waitFor('emergency');
    assert.equal(ev.data.stopped, true);
    assert.equal(ev.data.safetyStopCount, 1);
    // 연속 클릭: 두 번째 누름은 횟수도 알림도 더하지 않는다
    const again = await post(port, '/api/session/emergency-stop', {});
    assert.equal(again.status, 200);
    assert.equal(again.json.safetyStopCount, 1);
    assert.equal(again.json.alreadyStopped, true);

    const blocked = {
      'mr/stage1': await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 }),
      'mr/stage2': await post(port, '/api/mr/stage2', { mapping: { 104: '긴급배포' }, resetVersion: 0 }),
      'mr/stage3/start': await post(port, '/api/mr/stage3/start', { resetVersion: 0 }),
      'mr/stage3/submit': await post(port, '/api/mr/stage3/submit', { taskId: 'T1', resetVersion: 0 }),
      'mr/reset': await post(port, '/api/mr/reset', {}),
      'vr emotion': await post(port, '/api/vr/event', { scene: 'scene1', emotion: '방어적이었다' }),
      'vr retry': await post(port, '/api/vr/event', { scene: 'scene1', retryCompleted: true }),
      'vr purge+emotion': await post(port, '/api/vr/event', { scene: 'scene1', localAudioPurged: true, emotion: '방어적이었다' }),
      'session/start': await post(port, '/api/session/start', {}),
      'session/pause': await post(port, '/api/session/pause', {}),
      'session/reset': await post(port, '/api/session/reset', {}),
      'session/block': await post(port, '/api/session/block', { index: 2 }),
      'session/roster': await post(port, '/api/session/roster', { headcount: 20 }),
      'observation/log': await post(port, '/api/observation/log', { hygieneSwapMinutes: 4 }),
      'survey/immediate': await post(port, '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: sid() }),
      'survey/day7': await post(port, '/api/survey/day7', { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little', submissionId: sid() }),
    };
    for (const [name, r] of Object.entries(blocked)) {
      assert.equal(r.status, 423, `${name} 차단`);
      assert.equal(r.json.error, 'emergency_stopped', name);
    }
    const during = (await rawRequest(port, { path: '/api/state' })).json;
    assert.equal(during.roster.headcount, 12, '멈춘 동안 편성이 바뀌지 않는다');
    assert.equal(during.session.blockIndex, 0);
    assert.equal(during.surveys.immediate.totalReceived, 0);
    assert.equal(during.observation.hygieneSwapMinutes.length, 0);
    assert.equal(during.observation.vrEmotionCounts['방어적이었다'], 0);
    assert.equal(sse.events.filter((e) => e.event === 'emergency').length, 1, '비상정지 알림은 한 번만 방송한다');
    // 멈춤과 함께 녹음을 지운 보고는 받는다
    assert.equal((await post(port, '/api/vr/event', { scene: 'scene1', localAudioPurged: true })).status, 200);
    const state = (await rawRequest(port, { path: '/api/state' })).json;
    assert.equal(state.stopped, true);
    assert.equal(state.observation.safetyStopCount, 1);

    assert.equal((await post(port, '/api/session/resume', {})).status, 200);
    await sse.waitFor('resume');
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 })).json.correct, true);
    sse.close();
  });
});

test('HTTP: 두 익명 질문지의 중복 제외, 5명·30% 최소치, 식별자 거부', async () => {
  await withServer(async ({ port }) => {
    assert.equal((await post(port, '/api/session/roster', { headcount: 20 })).json.headcount, 20);
    const immediate = { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none' };

    for (const key of FORBIDDEN_KEYS) {
      const r = await post(port, '/api/survey/immediate', { ...immediate, [key]: '홍길동' });
      assert.equal(r.status, 400, `${key} 거부`);
    }
    for (const bad of [{ ...immediate, worthCost: 6 }, { ...immediate, worthCost: '5' }, { ...immediate, discomfort: 'ok' }, { worthCost: 5, discomfort: 'none' }, { ...immediate, note: 'x' }]) {
      assert.equal((await post(port, '/api/survey/immediate', { ...bad, submissionId: sid() })).status, 400);
    }
    assert.equal((await post(port, '/api/survey/day7', { answeredWithin60d: 'no', applied: '3', lessMisaligned: 'much', submissionId: sid() })).status, 400);

    // 20명 기준: 유효 5명은 25%라 미달, 6명(30%)부터 충족
    for (let i = 0; i < 5; i += 1) assert.equal((await post(port, '/api/survey/immediate', { ...immediate, submissionId: sid() })).status, 200);
    const dup = await post(port, '/api/survey/immediate', { answeredWithin60d: 'yes', worthCost: 1, discomfort: 'mild', submissionId: sid() });
    assert.equal(dup.json.duplicateExcluded, true);
    let summary = (await rawRequest(port, { path: '/api/survey/summary' })).json.immediate;
    assert.equal(summary.totalReceived, 6);
    assert.equal(summary.duplicateExcluded, 1);
    assert.equal(summary.validCount, 5);
    assert.equal(summary.meetsMinimum, false);
    assert.equal(summary.percentages.worthCost, null);
    assert.equal(summary.percentages.discomfort, null);
    assert.match(summary.notice, /표본이 부족/);

    await post(port, '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 3, discomfort: 'mild', submissionId: sid() });
    summary = (await rawRequest(port, { path: '/api/survey/summary' })).json.immediate;
    assert.equal(summary.validCount, 6);
    assert.equal(summary.meetsMinimum, true);
    assert.equal(summary.percentages.worthCost['5'], 83.3);
    assert.equal(summary.percentages.worthCost['3'], 16.7);
    assert.equal(summary.percentages.worthCost['1'], 0, '중복 응답은 비율에 넣지 않는다');
    assert.equal(summary.notice, null);

    // 응답이 들어온 뒤에는 편성을 바꿀 수 없다(범위 밖 인원은 그보다 먼저 400)
    const lockedRoster = await post(port, '/api/session/roster', { headcount: 12 });
    assert.equal(lockedRoster.status, 409);
    assert.equal(lockedRoster.json.error, 'roster_locked_after_survey');
    assert.equal((await post(port, '/api/session/roster', { headcount: 31 })).status, 400);
    assert.equal((await post(port, '/api/session/roster', { headcount: 11 })).status, 400);
  });
  await withServer(async ({ port }) => {
    // 12명 기준(기본 편성): 유효 4명(33%)은 5명 미만이라 미달, 5명이면 충족
    assert.equal((await rawRequest(port, { path: '/api/roster' })).json.headcount, 12);
    const day7 = { answeredWithin60d: 'no', applied: '2plus', lessMisaligned: 'much' };
    for (let i = 0; i < 4; i += 1) await post(port, '/api/survey/day7', { ...day7, submissionId: sid() });
    await post(port, '/api/survey/day7', { answeredWithin60d: 'yes', applied: 'none', lessMisaligned: 'na', submissionId: sid() });
    let d7 = (await rawRequest(port, { path: '/api/survey/summary' })).json.day7;
    assert.equal(d7.validCount, 4);
    assert.equal(d7.duplicateExcluded, 1);
    assert.equal(d7.meetsMinimum, false);
    assert.equal(d7.percentages.applied, null);
    await post(port, '/api/survey/day7', { answeredWithin60d: 'no', applied: 'tried', lessMisaligned: 'na', submissionId: sid() });
    d7 = (await rawRequest(port, { path: '/api/survey/summary' })).json.day7;
    assert.equal(d7.meetsMinimum, true);
    assert.equal(d7.percentages.applied['2plus'], 80);
    assert.equal(d7.percentages.applied.tried, 20);
    assert.equal(d7.percentages.applied.none, 0);
  });
});

test('질문지 최소치는 엔진에서도 5명 이상이면서 30% 이상일 때만 충족한다', () => {
  const engine = createMissionEngine({ headcount: 30 });
  const ok = { answeredWithin60d: 'no', worthCost: 4, discomfort: 'none' };
  for (let i = 0; i < 8; i += 1) engine.submitSurvey('immediate', { ...ok, submissionId: sid() });
  assert.equal(engine.getSurveySummary('immediate').meetsMinimum, false); // 8/30 = 26.7%
  engine.submitSurvey('immediate', { ...ok, submissionId: sid() });
  assert.equal(engine.getSurveySummary('immediate').meetsMinimum, true); // 9/30 = 30%
  const severe = engine.submitSurvey('immediate', { answeredWithin60d: 'no', worthCost: 2, discomfort: 'severe', submissionId: sid() });
  assert.equal(severe.accepted, true);
  assert.equal(engine.getObservation().severeDiscomfortReports, 1);
});

test('HTTP: 64KB 넘는 본문은 413, 깨진 JSON은 400', async () => {
  await withServer(async ({ port, server }) => {
    const big = JSON.stringify({ scene: 'scene1', localAudioPurged: true, pad: 'x'.repeat(70 * 1024) });
    const r = await rawRequest(port, {
      method: 'POST', path: '/api/vr/event', body: big,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(big) },
    });
    assert.equal(r.status, 413);
    assert.equal(r.json.error, 'body_too_large');
    // 길이 머리 없이 나눠 보내도 막는다
    const chunked = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/survey/immediate', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      for (let i = 0; i < 20; i += 1) req.write('x'.repeat(4096));
      req.end();
    });
    assert.equal(chunked, 413);
    assert.equal(server.engine.getObservation().vrPurgeCheckedCount, 0);
    const exact = JSON.stringify({ scene: 'scene1', localAudioPurged: true });
    assert.equal((await post(port, '/api/vr/event', JSON.parse(exact))).status, 200);
    const broken = await rawRequest(port, { method: 'POST', path: '/api/survey/day7', body: '{"answeredWithin60d":', headers: { 'Content-Type': 'application/json' } });
    assert.equal(broken.status, 400);
    assert.equal((await post(port, '/api/survey/day7', ['no'])).status, 400);
  });
});

test('HTTP: 정적 파일과 공용 글꼴을 주고 경로 탈출은 막는다', async () => {
  await withServer(async ({ port }) => {
    const index = await rawRequest(port, { path: '/' });
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /text\/html/);
    assert.match(index.headers['content-security-policy'], /default-src 'self'/);
    for (const text of ['말로 맞추고 자리 바꿔 듣는 팀 소통', '기업 반나절 180분 체험 프로그램', '즉시 중단', '모든 체험을 멈췄습니다', '체험 다시 열기', '구역 1 MR 보드', '구역 2 VR 면담', '진행자 제어판', '익명 질문지']) {
      assert.ok(index.text.includes(text), `index.html에 ${text}`);
    }
    for (const file of ['/styles.css', '/app.mjs', '/mr-stage.mjs', '/vr-stage.mjs']) {
      const r = await rawRequest(port, { path: file });
      assert.equal(r.status, 200, file);
    }
    const font = await rawRequest(port, { path: '/shared-fonts/SUIT.woff2' });
    assert.equal(font.status, 200);
    assert.equal(font.headers['content-type'], 'font/woff2');
    assert.equal((await rawRequest(port, { path: '/shared-fonts/InterTight.woff2' })).status, 200);
    assert.equal((await rawRequest(port, { path: '/shared-fonts/SYNKLatin-Bold.woff2' })).status, 200);

    const escapes = [
      '/../server.mjs',
      '/%2e%2e/server.mjs',
      '/%2E%2E%2Fserver.mjs',
      '/..%2f..%2fpackage.json',
      '/shared-fonts/../../../../package.json',
      '/shared-fonts/..%2f..%2f..%2fSUIT-OFL.txt',
      '/shared-fonts/%252e%252e%252fSUIT.woff2',
      '/src/mission-engine.mjs',
      '/%00index.html',
      '/shared-fonts/SUIT-OFL.txt',
      '/..\\server.mjs',
    ];
    for (const path of escapes) {
      const r = await rawRequest(port, { path });
      assert.ok([403, 404].includes(r.status), `${path} → ${r.status}`);
      assert.ok(!r.text.includes('createTeamTalkServer'), `${path} 서버 코드 노출`);
      assert.ok(!r.text.includes('MR_STAGE1_ANSWER'), `${path} 엔진 정답 노출`);
    }
    assert.equal((await rawRequest(port, { path: '/api/nothing' })).status, 404);
    assert.equal((await rawRequest(port, { method: 'DELETE', path: '/api/state' })).status, 405);
  });
});

// ───────────── 4. 1차 교차 검수 회귀 시험 ─────────────

test('3단계는 1·2단계를 마쳐야 시작하고, 3단계 오답도 누적 3회 잠금에 쌓인다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  assert.throws(() => engine.startMrStage3(0), (e) => e.code === 'wrong_stage' && e.status === 409);
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1'], 0).correct, true);
  assert.throws(() => engine.startMrStage3(0), (e) => e.code === 'wrong_stage' && e.status === 409, '2단계 미완료');
  assert.equal(engine.getMrStage3State(0).phase, 'idle');
  assert.equal(engine.submitMrStage2({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, 1000).correct, true);
  engine.startMrStage3(2000);
  assert.throws(() => engine.startMrStage3(2500), (e) => e.code === 'stage3_started' && e.status === 409);

  assert.equal(engine.submitMrStage3('T2', 3000).errors, 1);
  assert.equal(engine.submitMrStage3('T3', 4000).errors, 2);
  const third = engine.submitMrStage3('T2', 5000);
  assert.equal(third.correct, false);
  assert.equal(engine.getMrWearerView(5000).locked, true);
  assert.equal(engine.getObservation().mrLockCount, 1);
  assert.throws(() => engine.submitMrStage3('T1', 6000), (e) => e.code === 'mr_locked' && e.status === 423);
});

test('2단계 코드명에 정해진 숫자 밖의 항목을 넣으면 오답으로 세지 않고 400으로 거부한다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  engine.submitMrStage1(['C3', 'C5', 'C1']);
  assert.throws(() => engine.submitMrStage2({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인', note: 'x' }),
    (e) => e.code === 'unknown_field' && e.status === 400);
  assert.equal(engine.getMrWearerView().errors, 0);
});

test('비상정지: 연속 클릭은 한 번만 세고, 멈춘 동안 재개와 녹음 삭제 보고 말고는 모두 423으로 막는다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  const events = [];
  engine.subscribe((type) => events.push(type));
  const first = engine.emergencyStop(1000);
  const second = engine.emergencyStop(2000);
  assert.equal(first.safetyStopCount, 1);
  assert.equal(second.safetyStopCount, 1);
  assert.equal(second.alreadyStopped, true);
  assert.equal(events.filter((t) => t === 'emergency').length, 1);
  assert.equal(engine.getObservation().safetyStopCount, 1);

  const blocked = {
    resetMr: () => engine.resetMr(),
    selectBlock: () => engine.selectBlock(1),
    startBlock: () => engine.startBlock(),
    pauseBlock: () => engine.pauseBlock(),
    resetBlock: () => engine.resetBlock(),
    setHeadcount: () => engine.setHeadcount(20),
    logObservation: () => engine.logObservation({ hygieneSwapMinutes: 3 }),
    submitSurvey: () => engine.submitSurvey('immediate', { answeredWithin60d: 'no', worthCost: 4, discomfort: 'none', submissionId: sid() }),
    submitMrStage1: () => engine.submitMrStage1(['C3', 'C5', 'C1']),
    recordVrEmotion: () => engine.recordVrEvent({ scene: 'scene1', emotion: '방어적이었다' }),
  };
  for (const [name, fn] of Object.entries(blocked)) {
    assert.throws(fn, (e) => e.code === 'emergency_stopped' && e.status === 423, name);
  }
  assert.equal(engine.getRoster().headcount, 12);
  assert.equal(engine.recordVrEvent({ scene: 'scene1', localAudioPurged: true }).accepted, true);
  engine.resume(3000);
  assert.equal(engine.isStopped(), false);
  assert.equal(engine.selectBlock(1).blockIndex, 1);
});

test('재개하면 2단계 시작 시각도 멈춘 시간만큼 밀어 용어 합의 시간이 부풀지 않는다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  engine.submitMrStage1(['C3', 'C5', 'C1'], 0);
  engine.emergencyStop(60000);
  engine.resume(600000); // 9분 멈춤
  engine.submitMrStage2({ 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, 660000);
  assert.deepEqual(engine.getObservation().mrTermAgreementMinutes, [2]);
});

test('관찰지는 모두 검사한 뒤 한꺼번에 반영하고, 5분 이내는 반올림 전 값으로 센다', () => {
  const engine = createMissionEngine();
  assert.throws(() => engine.logObservation({ hygieneSwapMinutes: 4, prepPersonHours: 999 }), (e) => e.code === 'invalid_number');
  let o = engine.getObservation();
  assert.equal(o.hygieneSwapMinutes.length, 0, '앞 항목만 저장되지 않는다');
  assert.equal(o.prepPersonHours, null);
  assert.throws(() => engine.logObservation({}), (e) => e.code === 'empty_event' && e.status === 400);

  engine.logObservation({ hygieneSwapMinutes: 5.04 });
  o = engine.getObservation();
  assert.deepEqual(o.hygieneSwapMinutes, [5]);
  assert.equal(o.hygieneWithin5Count, 0, '5.04분은 5분 이내가 아니다');
  engine.logObservation({ hygieneSwapMinutes: 5, prepPersonHours: 9.46 });
  o = engine.getObservation();
  assert.equal(o.hygieneWithin5Count, 1);
  assert.equal(o.prepPersonHours, 9.5);
});

test('질문지: 표본 미달이면 응답률도 숨기고, 같은 submissionId 재전송은 한 번만 센다', () => {
  const engine = createMissionEngine({ headcount: 12 });
  const ok = { answeredWithin60d: 'no', worthCost: 4, discomfort: 'none' };
  const id = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
  assert.equal(engine.submitSurvey('immediate', { ...ok, submissionId: id }).accepted, true);
  assert.throws(() => engine.submitSurvey('immediate', { ...ok, submissionId: id }), (e) => e.code === 'duplicate_submission' && e.status === 409);
  assert.throws(() => engine.submitSurvey('immediate', { ...ok, submissionId: id.toUpperCase() }), (e) => e.code === 'duplicate_submission');
  assert.throws(() => engine.submitSurvey('immediate', { ...ok, submissionId: 'abc' }), (e) => e.code === 'invalid_submission_id' && e.status === 400);
  assert.throws(() => engine.submitSurvey('immediate', { ...ok, submissionId: 12 }), (e) => e.code === 'invalid_submission_id');

  let summary = engine.getSurveySummary('immediate');
  assert.equal(summary.totalReceived, 1);
  assert.equal(summary.meetsMinimum, false);
  assert.equal(summary.responseRatio, null, '최소치 미달이면 응답률도 비공개');
  assert.equal(summary.percentages.worthCost, null);
  assert.equal(summary.validCount, 1);
  assert.equal(summary.minNeeded, 5);
  assert.ok(!JSON.stringify(engine.getState()).includes(id), '제출 번호는 응답 저장소와 집계에 남지 않는다');

  for (let i = 0; i < 4; i += 1) engine.submitSurvey('immediate', { ...ok, submissionId: sid() });
  summary = engine.getSurveySummary('immediate');
  assert.equal(summary.meetsMinimum, true);
  assert.equal(summary.responseRatio, 0.417);
});

test('질문지: submissionId는 필수이고, 중복 검사는 질문지마다 따로 한다', () => {
  const engine = createMissionEngine({ headcount: 12 });
  const immediate = { answeredWithin60d: 'no', worthCost: 4, discomfort: 'none' };
  const day7 = { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little' };
  for (const [kind, body] of [['immediate', immediate], ['day7', day7]]) {
    assert.throws(() => engine.submitSurvey(kind, body), (e) => e.code === 'missing_submission_id' && e.status === 400, kind);
    assert.throws(() => engine.submitSurvey(kind, { ...body, submissionId: null }), (e) => e.code === 'missing_submission_id', kind);
    assert.throws(() => engine.submitSurvey(kind, { ...body, submissionId: '' }), (e) => e.code === 'invalid_submission_id', kind);
  }
  assert.equal(engine.getSurveySummary('immediate').totalReceived, 0, '번호 없는 응답은 세지 않는다');
  assert.equal(engine.getSurveySummary('day7').totalReceived, 0);

  const shared = '7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  assert.equal(engine.submitSurvey('immediate', { ...immediate, submissionId: shared }).accepted, true);
  assert.equal(engine.submitSurvey('day7', { ...day7, submissionId: shared }).accepted, true, '다른 질문지의 같은 번호는 막지 않는다');
  assert.throws(() => engine.submitSurvey('day7', { ...day7, submissionId: shared.toUpperCase() }), (e) => e.code === 'duplicate_submission');
  assert.equal(engine.getSurveySummary('immediate').totalReceived, 1);
  assert.equal(engine.getSurveySummary('day7').totalReceived, 1);
});

test('HTTP: submissionId 없는 질문지는 400 missing_submission_id', async () => {
  await withServer(async ({ port }) => {
    const r = await post(port, '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none' });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'missing_submission_id');
    const d = await post(port, '/api/survey/day7', { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little' });
    assert.equal(d.status, 400);
    assert.equal(d.json.error, 'missing_submission_id');
    const bad = await post(port, '/api/survey/day7', { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little', submissionId: 'not-a-uuid' });
    assert.equal(bad.json.error, 'invalid_submission_id');
    assert.equal((await rawRequest(port, { path: '/api/survey/summary' })).json.immediate.totalReceived, 0);
  });
});

test('MR 3단계: 안내자 화면도 30초 안 완료 결과를 받아 같은 문구를 띄운다(정답 작업은 비공개)', () => {
  const engine = createMissionEngine({ now: () => 0 });
  solveStages12(engine);
  engine.startMrStage3(0);
  assert.equal(engine.getMrGuideView(1000).stage3.timer.result, null);
  engine.submitMrStage3('T1', 20000);
  const guide = engine.getMrGuideView(21000);
  assert.equal(guide.stage3.timer.phase, 'completed');
  assert.equal(guide.stage3.timer.result, 'within30s');
  assert.equal(guide.stage3.timer.result, engine.getMrWearerView(21000).stage3.timer.result);
  assert.ok(!JSON.stringify(guide).includes('T1'), '안내자 화면에 고른 작업 번호를 보내지 않는다');
  // 화면 문구: 안내자·착용자가 같은 stage3Notices를 쓰고, within30s면 30초 문구를 고른다.
  const mrStage = readFileSync(new URL('../experiences/exp-team-talk/public/mr-stage.mjs', import.meta.url), 'utf8');
  assert.match(mrStage, /result === 'within30s' \? '30초 안에 버릴 작업을 합의해 도장을 찍었습니다/);
  assert.match(mrStage, /function guideBody[\s\S]*\.\.\.stage3Notices\(\)/);
});

test('MR 3단계: 초기화와 관찰지 조회가 주기 타이머보다 먼저 와도 45초 미완료를 잃지 않는다', () => {
  {
    const engine = createMissionEngine({ now: () => 0 });
    solveStages12(engine);
    engine.startMrStage3(0);
    engine.resetMr(46000); // 아무 조회 없이 바로 초기화
    const o = engine.getObservation(46000);
    assert.equal(o.mrStage3Incomplete, 1);
    assert.equal(o.mrExtensionUsedCount, 1);
  }
  {
    let now = 0;
    const engine = createMissionEngine({ now: () => now });
    solveStages12(engine);
    engine.startMrStage3(0);
    now = 31000;
    assert.equal(engine.getObservation().mrExtensionUsedCount, 1, '조회만으로 연장 사용이 바로 잡힌다');
    now = 46000;
    assert.equal(engine.getObservation().mrStage3Incomplete, 1);
    assert.equal(engine.getObservation().mrStage3Incomplete, 1, '여러 번 조회해도 한 번만 센다');
  }
});

test('HTTP: 모든 POST 주소는 허용 키 밖의 항목을 예외 없이 400으로 거부한다', async () => {
  await withServer(async ({ port, server }) => {
    const valid = {
      '/api/session/roster': { headcount: 20 },
      '/api/session/block': { index: 1 },
      '/api/session/start': {},
      '/api/session/pause': {},
      '/api/session/reset': {},
      '/api/session/emergency-stop': {},
      '/api/session/resume': {},
      '/api/mr/stage1': { order: ['C3', 'C5', 'C1'], resetVersion: 0 },
      '/api/mr/stage2': { mapping: { 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, resetVersion: 0 },
      '/api/mr/stage3/start': { resetVersion: 0 },
      '/api/mr/stage3/submit': { taskId: 'T1', resetVersion: 0 },
      '/api/mr/reset': {},
      '/api/vr/event': { scene: 'scene1', localAudioPurged: true },
      '/api/survey/immediate': { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: sid() },
      '/api/survey/day7': { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little', submissionId: sid() },
      '/api/observation/log': { hygieneSwapMinutes: 4 },
    };
    for (const [path, body] of Object.entries(valid)) {
      const unknown = await post(port, path, { ...body, note: 'x' });
      assert.equal(unknown.status, 400, `${path} note`);
      assert.equal(unknown.json.error, 'unknown_field', path);
      for (const key of ['name', 'audio', 'email']) {
        const r = await post(port, path, { ...body, [key]: 'x' });
        assert.equal(r.status, 400, `${path} ${key}`);
        assert.equal(r.json.error, 'forbidden_field', `${path} ${key}`);
      }
    }
    const state = server.engine.getState();
    assert.equal(state.stopped, false, '거부된 비상정지는 반영되지 않는다');
    assert.equal(state.roster.headcount, 12);
    assert.equal(state.session.blockIndex, 0);
    assert.equal(state.mr.stage, 1);
    assert.equal(state.observation.vrPurgeCheckedCount, 0);
    assert.equal(state.observation.hygieneSwapMinutes.length, 0);
    assert.equal(state.surveys.immediate.totalReceived, 0);

    // 장면 값은 글자여야 한다(배열 ['scene1'] 차단)
    const arrayScene = await post(port, '/api/vr/event', { scene: ['scene1'], localAudioPurged: true });
    assert.equal(arrayScene.status, 400);
    assert.equal(arrayScene.json.error, 'invalid_scene');
    // 2단계 코드명에 숫자 밖 항목이 섞이면 오답으로 세지 않고 거부한다
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 })).json.correct, true);
    const extra = await post(port, '/api/mr/stage2', { mapping: { 104: '긴급배포', email: 'a@b.c' }, resetVersion: 0 });
    assert.equal(extra.status, 400);
    assert.equal(server.engine.getMrWearerView().errors, 0);

    // 질문지 1회용 번호: 재전송은 409, 집계는 1건
    const id = '0c9e7b5a-3d1f-4a2b-9c8d-7e6f5a4b3c2d';
    const body = { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: id };
    assert.equal((await post(port, '/api/survey/immediate', body)).status, 200);
    const dup = await post(port, '/api/survey/immediate', body);
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error, 'duplicate_submission');
    const summary = (await rawRequest(port, { path: '/api/survey/summary' })).json.immediate;
    assert.equal(summary.totalReceived, 1);
    assert.equal(summary.responseRatio, null);
  });
});

test('HTTP: 3단계 30초 연장과 45초 미완료는 조회 없이도 서버 시계로 바로 방송한다', async () => {
  let now = 1_000_000;
  await withServer(async ({ port, server }) => {
    const sse = await openSse(port);
    await sse.waitFor('state');
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 })).json.correct, true);
    assert.equal((await post(port, '/api/mr/stage2', { mapping: { 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' }, resetVersion: 0 })).json.correct, true);
    assert.equal((await post(port, '/api/mr/stage3/start', { resetVersion: 0 })).json.phase, 'running');

    now += 30001; // 어떤 API도 부르지 않고 시계만 흐른다
    const ext = await sse.waitUntil('state', (d) => d?.mr?.stage3?.phase === 'extension');
    assert.equal(ext.data.mr.stage3.warningAlarm, true);
    assert.equal(ext.data.observation.mrExtensionUsedCount, 1);

    now += 15000;
    const done = await sse.waitUntil('state', (d) => d?.mr?.stage3?.phase === 'incomplete');
    assert.equal(done.data.mr.stage3.elapsedMs, 45000);
    assert.equal(done.data.observation.mrStage3Incomplete, 1);
    assert.equal(server.engine.getObservation().mrExtensionUsedCount, 1, '연장 사용은 한 번만 센다');
    sse.close();
  }, { now: () => now, tickMs: 20 });
});

test('HTTP: 본문은 정확히 65536바이트까지 받고 65537바이트부터 413, 1MiB 넘으면 413을 보낸 뒤 끊는다', async () => {
  await withServer(async ({ port, server }) => {
    const base = JSON.stringify({ scene: 'scene1', localAudioPurged: true });
    const send = (body) => rawRequest(port, {
      method: 'POST', path: '/api/vr/event', body,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    });
    const exact = base + ' '.repeat(65536 - Buffer.byteLength(base));
    assert.equal(Buffer.byteLength(exact), 65536);
    const okRes = await send(exact);
    assert.equal(okRes.status, 200);
    const over = exact + ' ';
    assert.equal(Buffer.byteLength(over), 65537);
    const overRes = await send(over);
    assert.equal(overRes.status, 413);
    assert.equal(overRes.json.error, 'body_too_large');
    assert.equal(server.engine.getObservation().vrPurgeCheckedCount, 1);

    // 길이 머리 없이 1MiB를 넘겨 보내도 413 JSON을 끝까지 받는다
    const huge = await new Promise((resolve, reject) => {
      let done = false;
      let gotResponse = false;
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/survey/immediate', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => {
        gotResponse = true;
        // 응답이 오면 더 쓰지 않고 본문을 닫는다.
        if (!done) { done = true; req.end(); }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
        res.on('error', reject);
      });
      // 413을 받은 뒤 끊기는 것은 괜찮지만, 응답을 받기 전에 끊기면 조용히 삼키지 않고 실패로 본다.
      req.on('error', (err) => { if (!gotResponse) reject(err); });
      // 64KB × 18 = 1.125MiB로 DRAIN_LIMIT_BYTES(1MiB)를 확실히 넘긴 뒤 본문을 끝낸다.
      const piece = 'x'.repeat(64 * 1024);
      let sent = 0;
      const pump = () => {
        while (!done && sent < 18) {
          sent += 1;
          if (!req.write(piece)) { req.once('drain', pump); return; }
        }
        if (!done) { done = true; req.end(); }
      };
      pump();
    });
    assert.equal(huge.status, 413);
    assert.equal(huge.json.error, 'body_too_large');
    assert.equal(huge.headers.connection, 'close');
  });
});

test('HTTP: 스킴 상대 주소와 잘못된 요청 주소는 400으로 거부한다', async () => {
  await withServer(async ({ port }) => {
    for (const path of ['//evil.example/api/state', '//127.0.0.1/api/state', '/\\evil.example/api/state', 'http://evil.example/api/state', '*']) {
      const r = await rawRequest(port, { path });
      assert.equal(r.status, 400, `${path} → ${r.status}`);
      assert.equal(r.json?.error, 'invalid_url', path);
    }
    assert.equal((await rawRequest(port, { path: '/api/state' })).status, 200);
  });
});

test('화면 파일이 네온 확정 문구를 그대로 쓴다', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../experiences/exp-team-talk/public/', import.meta.url);
  const all = (await Promise.all(['index.html', 'app.mjs', 'mr-stage.mjs', 'vr-stage.mjs'].map((f) => readFile(new URL(f, root), 'utf8')))).join('\n');
  const phrases = [
    '구역 1 · 끊긴 인수인계', '착용자 보드', '안내자 지침서', 'MR 패스스루로 열기',
    '눈앞에 보이는 카드 색과 기호를 말로 전해 주고, 안내자와 합의한 순서대로 배치하세요.',
    '착용자 화면은 보이지 않습니다. 조건표를 보고 필요한 정보만 질문해서 순서를 함께 맞추세요.',
    '1단계 · 우선순위 복구', '순서 확정하기', '2단계 · 오해 풀기', '용어 합의 제출', '3단계 · 마감 직전 변수',
    '30초 마감 상황 시작', '버릴 작업 도장 찍기',
    '30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.',
    '비상 연장 15초까지 합의하지 못해 미완료로 마쳤습니다. 잠시 뒤 정리 시간에 왜 합의가 멈췄는지 함께 돌아봅니다.',
    '구역 2 · 자리 바꿔 듣는 면담', 'VR 면담 방으로 들어가기',
    '내 목소리 듣기 동의 확인',
    '동의하시면 방금 하신 말을 이 기기 안에서만 바로 듣고, 교대 전에 자동으로 지웁니다. 외부 서버로 보내지 않습니다.',
    '동의하고 내 목소리로 체험', '동의 없이 기본 샘플 대사로 체험',
    '말하기 녹음 시작', '녹음 멈추기', '상대 자리로 옮겨 듣기', '다시 말하기 단계로', '교대 완료 및 녹음 즉시 삭제',
    '서버 전송 없음 · 교대 전 기기 메모리에서 자동 삭제',
    '상대 자리에 앉아 들었을 때 가장 먼저 떠오른 느낌 하나를 골라 주세요.',
    '기기 안의 임시 녹음을 완전히 지웠습니다. 다음 참가자와 교대해 주세요.',
    '진행자 제어판', '참가 인원 (12~30명)', '조 편성 적용', '구간 시작', '일시정지', '구간 초기화',
    '현장 관찰지 (개인 이름과 자유 발화 미기재)',
    '이 프로그램은 팀 소통 연습 과정이며, 심리 상담이나 의학적 치료, 개인 평가에 쓰지 않습니다.',
    '체험 직후 질문지', '7일 뒤 적용 질문지', '익명 응답 보내기',
    '동의하신 분만 참여하며 이름과 연락처를 받지 않습니다. 중복 응답을 뺀 유효 응답이 5명 이상이면서 참가자의 30% 이상일 때만 비율을 집계합니다.',
    '어지럽거나 불편한 분은 헤드셋을 천천히 벗고 자리에 앉아 쉬어 주세요. 진행자가 바로 곁으로 갑니다.',
  ];
  for (const p of phrases) assert.ok(all.includes(p), `문구 누락: ${p}`);
  // 음성 바이트를 서버로 보내는 코드가 없어야 한다
  const vr = await readFile(new URL('vr-stage.mjs', root), 'utf8');
  assert.ok(!/fetch\(/.test(vr), 'VR 무대는 api 도우미로 상태만 보낸다');
  assert.ok(!/FormData|sendBeacon|WebSocket/.test(vr));
  assert.ok(/URL\.revokeObjectURL/.test(vr));
  const apiCalls = [...vr.matchAll(/report\(\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(apiCalls.length >= 3);
  const allowed = new Set(['scene', 'emotion', 'localAudioPurged', 'retryCompleted', 'consentMode', 'perspective']);
  for (const call of apiCalls) {
    const keys = call.split(',').map((part) => part.split(':')[0].trim()).filter(Boolean);
    for (const key of keys) assert.ok(allowed.has(key), `보고에 허용 밖 항목: ${key}`);
    assert.ok(!/st\.(blob|url|chunks|audio)/.test(call), `보고에 음성 값: ${call}`);
  }
});

test('화면 파일에 1차 검수 지적(비상정지 잠금, 역할 스침, 녹음 레이스, 헤드셋 안 표시) 반영이 남아 있다', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../experiences/exp-team-talk/public/', import.meta.url);
  const read = (f) => readFile(new URL(f, root), 'utf8');
  const [app, mrStage, vr, html, css] = await Promise.all(['app.mjs', 'mr-stage.mjs', 'vr-stage.mjs', 'index.html', 'styles.css'].map(read));

  // 비상정지 중 뒤 화면 잠금과 단축키 차단, 실패 메시지는 멈춤 화면 안에
  assert.match(app, /\$\('#app'\)\.inert = true/);
  assert.match(app, /if \(haltOpen\(\)\) \{[\s\S]{0,300}preventDefault/);
  assert.match(html, /id="halt-error"/);
  assert.match(app, /setHaltError\(/);
  // #mr:guide로 들어오면 첫 불러오기 전에 역할을 정하고, 늦게 온 다른 역할 응답은 버린다
  const boot = app.slice(app.indexOf('async function boot()'));
  assert.ok(boot.indexOf('mr.initRole(') !== -1 && boot.indexOf('mr.initRole(') < boot.indexOf('mr.load()'), 'initRole이 load보다 먼저');
  assert.match(mrStage, /if \(st\.role !== reqRole \|\| st\.reqSeq !== reqSeq/);
  assert.match(app, /onRole: \(role\) => go\(`mr:\$\{role\}`\)/);
  // 3단계 카드는 서버가 시작 뒤에만 준다, 리셋 번호로 화면 비우기, 연장 경고음
  assert.match(mrStage, /data\.stage3Cards/);
  assert.ok(!/data\.stage3\.(request|tasks)/.test(mrStage), '옛 stage3.request/tasks를 쓰지 않는다');
  assert.match(mrStage, /data\.resetVersion !== st\.resetVersion/);
  assert.match(mrStage, /prevPhase === 'running'[\s\S]{0,80}beep\(/);
  // 헤드셋(AR) 안 배치 자리, 2단계 조작, 잠금·연장 상태줄
  assert.match(mrStage, /slot-\$\{i\}/);
  assert.match(mrStage, /type: 'submit2'/);
  assert.match(mrStage, /type: 'to2d'/);
  assert.match(mrStage, /function hudState/);
  // VR: 마이크 허용 대기 레이스, 녹음 시작 즉시 자동 삭제 시계, 다른 탭 이동 시 중지
  assert.match(vr, /if \(myGen !== recGen \|\| !st\.recording\) \{[\s\S]{0,200}track\.stop\(\)/);
  const startRec = vr.slice(vr.indexOf('async function startRecording()'), vr.indexOf('async function stopRecording()'));
  assert.ok(startRec.indexOf('armAutoPurge()') !== -1 && startRec.indexOf('armAutoPurge()') < startRec.indexOf('getUserMedia({'), '자동 삭제 시계는 마이크를 열기 전에 켠다');
  assert.match(vr, /if \(!active && wasActive\)/);
  assert.match(vr, /다시 듣기/);
  // VR 헤드셋 안: 샘플 대사판, 방해 알림은 상대 자리에서만
  const vrScene = vr.slice(vr.indexOf('function buildVrScene'), vr.indexOf('async function enterXr'));
  assert.match(vrScene, /st\.consent === 'sample'[\s\S]{0,200}sampleLines/);
  assert.match(vrScene, /if \(st\.camT > 0\.5\) sc\.notifications\.forEach/);
  // 질문지 1회용 번호, 상태줄 문구, 명령창 접근성, 경고색
  assert.match(app, /submissionId: app\.surveyPendingId\[kind\]/);
  // 새 제출마다 번호를 만들고(재전송은 같은 번호), 성공하면 비워 다음 응답은 새 번호를 쓴다.
  assert.match(app, /app\.surveyPendingId\[kind\] \?\?= randomId\(\)/);
  assert.match(app, /const done = \(\) => \{[\s\S]{0,120}app\.surveyPendingId\[kind\] = null/);
  // 「심했다」 알림 문구는 진행자 화면에서만 띄우고, 다른 화면이면 배지로 쌓는다(FA1 시험에서 자세히 본다).
  assert.match(app, /addEventListener\('alert', onSevereAlert\)/);
  // 헤드셋 안 동의 단계에도 고지와 자동 삭제 배지를 띄우고, 샘플 대사판은 넷째 알림 위로 올린다.
  assert.match(vrScene, /if \(st\.step === 'consent'\) \{[\s\S]{0,400}TEXT\.consentBody[\s\S]{0,600}TEXT\.badge/);
  assert.match(vrScene, /translation\(0\.62, floorY \+ 1\.48, -0\.72\)/);
  assert.match(html, /VR 음성: 서버 전송 없음 · 교대 전 기기 메모리에서 자동 삭제/);
  assert.match(vr, /badge: '서버 전송 없음 · 교대 전 기기 메모리에서 자동 삭제'/, '구역 2 배지 원문 유지');
  assert.match(html, /aria-label="바로 가기 할 일 찾기"/);
  assert.match(app, /aria-activedescendant/);
  assert.match(app, /scrollIntoView\(\{ block: 'nearest' \}\)/);
  assert.match(app, /\.workspace'\)/);
  assert.match(css, /\.kv\.alert b\{color:var\(--stop\)\}/);
});

test('질문지 문항은 설계서 4절 원문과 같다', async () => {
  const { SURVEY_TEXT } = await import('../experiences/exp-team-talk/src/mission-engine.mjs');
  const { readFile } = await import('node:fs/promises');
  const doc = await readFile(new URL('../docs/오리진/EXPERIENCE/기업_반나절_공감소통_설계_20261215.md', import.meta.url), 'utf8');
  for (const kind of ['immediate', 'day7']) {
    for (const q of SURVEY_TEXT[kind].questions) {
      assert.ok(doc.includes(q.text), `문항 원문 불일치: ${q.text}`);
      assert.ok(doc.includes(`[${q.options.map(([, l]) => l).join(' / ')}]`), `보기 원문 불일치: ${q.key}`);
    }
  }
});

// ───────────── 최종 검수 잔여 지적(GA1~GA8, FA1, A3, A4) ─────────────

const STAGE2_OK = { 104: '긴급배포', 209: '고객답변', 315: '일정조정', 422: '재고확인' };
const surveyOk = (extra = {}) => ({ answeredWithin60d: 'no', worthCost: 4, discomfort: 'none', submissionId: sid(), ...extra });

test('GA1: 3단계 오답으로 잠긴 보드는 30초 연장이나 45초 미완료로 세지 않는다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  solveStages12(engine);
  engine.startMrStage3(0);
  engine.submitMrStage3('T2', 1000);
  engine.submitMrStage3('T3', 2000);
  const third = engine.submitMrStage3('T2', 3000);
  assert.equal(third.locked, true);
  assert.equal(engine.tick(31000), false, '잠긴 뒤 30초가 지나도 연장으로 넘어가지 않는다');
  assert.equal(engine.tick(60000), false, '잠긴 뒤 45초가 지나도 미완료로 넘어가지 않는다');
  let o = engine.getObservation(60000);
  assert.equal(o.mrExtensionUsedCount, 0);
  assert.equal(o.mrStage3Incomplete, 0);
  assert.equal(o.mrLockCount, 1);
  engine.resetMr(60000);
  o = engine.getObservation(60000);
  assert.equal(o.mrExtensionUsedCount, 0, '리셋 직전 시계 굴림도 잠긴 보드에는 적용하지 않는다');
  assert.equal(o.mrStage3Incomplete, 0);
});

test('GA2: 보드 번호가 다른 MR 제출은 409 stale_board로 거부해 새 보드에 반영하지 않는다(엔진)', () => {
  const engine = createMissionEngine({ now: () => 0 });
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1'], 0, { resetVersion: 0 }).correct, true);
  engine.resetMr(0);
  const stale = (fn) => assert.throws(fn, (e) => e.code === 'stale_board' && e.status === 409
    && e.message === '보드가 이미 초기화되었습니다. 새 보드 상태를 확인해 주세요.');
  stale(() => engine.submitMrStage1(['C1', 'C2', 'C4'], 0, { resetVersion: 0 }));
  stale(() => engine.submitMrStage1(['C3', 'C5', 'C1'], 0, { resetVersion: '1' }));
  stale(() => engine.submitMrStage1(['C3', 'C5', 'C1'], 0, { resetVersion: 1.5 }));
  assert.equal(engine.getMrPublic(0).errors, 0, '늦게 온 이전 조 오답이 새 보드에 쌓이지 않는다');
  assert.equal(engine.getMrPublic(0).stage, 1);
  // 맞는 번호나 번호 없는 호출은 그대로 받는다.
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1'], 0, { resetVersion: 1 }).correct, true);
  stale(() => engine.submitMrStage2(STAGE2_OK, 1000, { resetVersion: 0 }));
  assert.equal(engine.submitMrStage2(STAGE2_OK, 1000, { resetVersion: 1 }).correct, true);
  stale(() => engine.startMrStage3(2000, { resetVersion: 0 }));
  engine.startMrStage3(2000, { resetVersion: 1 });
  stale(() => engine.submitMrStage3('T1', 3000, { resetVersion: 0 }));
  assert.equal(engine.submitMrStage3('T1', 3000, { resetVersion: 1 }).correct, true);
});

test('GA2: HTTP MR 제출 네 주소가 resetVersion을 받고, 초기화 뒤 늦게 온 요청은 409로 막는다', async () => {
  for (const p of ['/api/mr/stage1', '/api/mr/stage2', '/api/mr/stage3/start', '/api/mr/stage3/submit']) {
    assert.ok(POST_BODY_KEYS[p].includes('resetVersion'), p);
  }
  await withServer(async ({ port, server }) => {
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 })).status, 200);
    assert.equal((await post(port, '/api/mr/reset', {})).status, 200);
    for (const [path, body] of [
      ['/api/mr/stage1', { order: ['C1', 'C2', 'C4'], resetVersion: 0 }],
      ['/api/mr/stage2', { mapping: STAGE2_OK, resetVersion: 0 }],
      ['/api/mr/stage3/start', { resetVersion: 0 }],
      ['/api/mr/stage3/submit', { taskId: 'T2', resetVersion: 0 }],
      ['/api/mr/stage1', { order: ['C1', 'C2', 'C4'], resetVersion: 'x' }],
    ]) {
      const r = await post(port, path, body);
      assert.equal(r.status, 409, path);
      assert.equal(r.json.error, 'stale_board', path);
    }
    const mr = server.engine.getMrPublic();
    assert.equal(mr.errors, 0);
    assert.equal(mr.stage, 1);
    assert.equal(mr.resetVersion, 1);
    assert.equal((await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 1 })).json.correct, true);
  });
  const mrStage = readFileSync(new URL('../experiences/exp-team-talk/public/mr-stage.mjs', import.meta.url), 'utf8');
  const act = mrStage.slice(mrStage.indexOf('async function act('), mrStage.indexOf('function placeCard('));
  assert.match(act, /body: \{ \.\.\.body, resetVersion: st\.data\?\.resetVersion \}/, '모든 MR 제출이 지금 보드 번호를 함께 보낸다');
  for (const p of ['/api/mr/stage1', '/api/mr/stage2', '/api/mr/stage3/start', '/api/mr/stage3/submit']) {
    assert.match(mrStage, new RegExp(`act\\('${p.replace(/\//g, '\\/')}'`), `${p}는 act()로 보낸다`);
  }
});

test('GA3: 질문지 분모는 첫 응답 때 인원으로 고정하고, 응답이 없을 때만 지금 편성 인원을 쓴다', () => {
  const engine = createMissionEngine({ headcount: 12 });
  for (let i = 0; i < 4; i += 1) engine.submitSurvey('immediate', surveyOk());
  // r2: 응답이 들어온 뒤에는 편성 변경 자체를 막아 분모가 흔들리지 않는다
  assert.throws(() => engine.setHeadcount(30), (e) => e.code === 'roster_locked_after_survey' && e.status === 409);
  engine.submitSurvey('immediate', surveyOk());
  const s = engine.getSurveySummary('immediate');
  assert.equal(s.headcount, 12, '이미 응답을 받은 질문지 분모는 12명');
  assert.equal(s.validCount, 5);
  assert.equal(s.meetsMinimum, true);
  assert.equal(s.minNeeded, 5);
  assert.equal(s.responseRatio, Math.round((5 / 12) * 1000) / 1000);
  const fresh = createMissionEngine({ headcount: 12 });
  fresh.setHeadcount(30);
  const d7 = fresh.getSurveySummary('day7');
  assert.equal(d7.headcount, 30, '응답이 없는 질문지는 지금 편성 인원을 쓴다');
  assert.equal(d7.minNeeded, 9);
});

test('GA4: 용어 합의 시간은 원래 값으로 쌓고 평균만 한 번 반올림한다(60초와 64초 → 1.0분)', () => {
  const engine = createMissionEngine({ now: () => 0 });
  engine.submitMrStage1(['C3', 'C5', 'C1'], 0);
  engine.submitMrStage2(STAGE2_OK, 60000);
  engine.resetMr(60000);
  engine.submitMrStage1(['C3', 'C5', 'C1'], 100000);
  engine.submitMrStage2(STAGE2_OK, 164000);
  const o = engine.getObservation(170000);
  assert.equal(o.mrTermAgreementAvgMinutes, 1.0);
  assert.deepEqual(o.mrTermAgreementMinutes, [1, 1.1], '밖으로 보이는 목록은 반올림 사본');
});

test('GA5: 2단계 코드명이 글자가 아니면 오답 없이 400 invalid_mapping', async () => {
  const engine = createMissionEngine({ now: () => 0 });
  engine.submitMrStage1(['C3', 'C5', 'C1'], 0);
  for (const bad of [{ ...STAGE2_OK, 104: 1 }, { ...STAGE2_OK, 209: null }, { ...STAGE2_OK, 315: ['일정조정'] }, { 104: { x: 1 } }]) {
    assert.throws(() => engine.submitMrStage2(bad, 1000), (e) => e.code === 'invalid_mapping' && e.status === 400);
  }
  assert.equal(engine.getMrPublic(0).errors, 0);
  await withServer(async ({ port, server }) => {
    await post(port, '/api/mr/stage1', { order: ['C3', 'C5', 'C1'], resetVersion: 0 });
    const r = await post(port, '/api/mr/stage2', { mapping: { ...STAGE2_OK, 422: 422 }, resetVersion: 0 });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'invalid_mapping');
    assert.equal(server.engine.getMrPublic().errors, 0);
  });
});

test('GA6: 비상 연장을 쓴 뒤 시계가 뒤로 가도 결과는 withinExtension으로 확정한다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  solveStages12(engine);
  engine.startMrStage3(0);
  assert.equal(engine.tick(31000), true);
  assert.equal(engine.getMrStage3State(31000).extensionUsed, true);
  const r = engine.submitMrStage3('T1', 10000); // 시계가 10초로 되돌아간 경우
  assert.equal(r.correct, true);
  assert.equal(r.result, 'withinExtension');
  const o = engine.getObservation(10000);
  assert.equal(o.mrStage3Within30s, 0);
  assert.equal(o.mrStage3WithinExtension, 1);
});

test('GA7: 1단계 1오답 + 2단계 1오답 + 3단계 1오답이 단계를 넘어 누적 3회 잠금이 된다', () => {
  const engine = createMissionEngine({ now: () => 0 });
  assert.equal(engine.submitMrStage1(['C2', 'C5', 'C1'], 0).errors, 1);
  assert.equal(engine.submitMrStage1(['C3', 'C5', 'C1'], 0).correct, true);
  const s2 = engine.submitMrStage2({ ...STAGE2_OK, 422: '재고' }, 1000);
  assert.equal(s2.errors, 2);
  assert.equal(s2.locked, false);
  assert.equal(engine.submitMrStage2(STAGE2_OK, 2000).correct, true);
  engine.startMrStage3(3000);
  const s3 = engine.submitMrStage3('T3', 4000);
  assert.equal(s3.correct, false);
  assert.equal(s3.errors, 3);
  assert.equal(s3.locked, true);
  assert.throws(() => engine.submitMrStage3('T1', 5000), (e) => e.code === 'mr_locked' && e.status === 423);
  assert.equal(engine.getObservation(5000).mrLockCount, 1);
});

test('GA8: 안내자 화면 본문(guideBody) 안에서 3단계 문구를 쓴다', () => {
  const mrStage = readFileSync(new URL('../experiences/exp-team-talk/public/mr-stage.mjs', import.meta.url), 'utf8');
  const start = mrStage.indexOf('function guideBody(');
  assert.notEqual(start, -1);
  const rest = mrStage.slice(start + 1);
  const nextFn = rest.search(/\n {2}(async )?function \w+\(/);
  const body = nextFn === -1 ? rest : rest.slice(0, nextFn);
  assert.match(body, /\.\.\.stage3Notices\(\)/, 'guideBody 함수 본문 안에 stage3Notices가 있어야 한다');
});

test('A3: 1단계 형식 오류(빈 값, 같은 카드, 목록 밖 카드)는 오답 없이 400 invalid_order', () => {
  const engine = createMissionEngine({ now: () => 0 });
  for (const bad of [['', 'C5', 'C1'], ['C3', 'C3', 'C5'], ['C3', 'C5', 'C9'], ['C3', 'C5'], ['c3', 'C5', 'C1'], null]) {
    assert.throws(() => engine.submitMrStage1(bad, 0), (e) => e.code === 'invalid_order' && e.status === 400, JSON.stringify(bad));
  }
  assert.equal(engine.getMrPublic(0).errors, 0);
  assert.equal(engine.getMrPublic(0).locked, false);
});

test('A4: 직접 실행 판정은 실제 경로와 Windows 대소문자 차이를 풀어 비교한다', async () => {
  const { mkdtempSync, writeFileSync, symlinkSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-'));
  try {
    const real = pathMod.join(dir, 'server.mjs');
    writeFileSync(real, '');
    const link = pathMod.join(dir, 'link.mjs');
    let linked = true;
    try { symlinkSync(real, link); } catch { linked = false; }
    assert.equal(isSameModulePath(real, real), true);
    if (linked) assert.equal(isSameModulePath(link, real), true, '심볼릭 링크로 실행해도 같은 모듈로 본다');
    assert.equal(isSameModulePath(pathMod.join(dir, 'other.mjs'), real), false);
    assert.equal(isSameModulePath(undefined, real), false);
    assert.equal(isSameModulePath('C:\\Work\\SYNK\\server.mjs', 'c:\\work\\synk\\server.mjs', 'win32'), true);
    assert.equal(isSameModulePath('/a/B.mjs', '/a/b.mjs', 'linux'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('FA1: 진행자가 다른 화면에 있을 때 「심했다」 알림을 배지로 쌓고, 제어판을 열면 알린 뒤 비운다', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../experiences/exp-team-talk/public/', import.meta.url);
  const [app, css] = await Promise.all(['app.mjs', 'styles.css'].map((f) => readFile(new URL(f, root), 'utf8')));
  assert.match(app, /unreadSevereAlerts: 0/);
  assert.match(app, /addEventListener\('alert', onSevereAlert\)/);
  const onAlert = app.slice(app.indexOf('function onSevereAlert()'), app.indexOf('function flushSevereAlerts()'));
  assert.match(onAlert, /if \(app\.view === 'host'\) \{\s*toast\(SEVERE_ALERT_TEXT\);\s*return;\s*\}/, '제어판에 있으면 바로 토스트');
  assert.match(onAlert, /app\.unreadSevereAlerts \+= 1;\s*renderAlertBadges\(\);/, '다른 화면이면 숫자를 쌓고 배지를 바로 그린다');
  assert.ok(!/toast\(/.test(onAlert.slice(onAlert.indexOf('return;'))), '다른 화면에서는 토스트를 띄우지 않는다(참가자 응답 시점 노출 방지)');
  const badges = app.slice(app.indexOf('function renderAlertBadges()'), app.indexOf('function onSevereAlert()'));
  assert.match(badges, /\$\('#tab-host'\)/, '상단 진행자 제어판 탭');
  assert.match(badges, /\.role-btn\[data-go="host"\]/, '사이드바 진행자 제어판 항목');
  assert.match(badges, /class: 'alert-dot'/);
  const flush = app.slice(app.indexOf('function flushSevereAlerts()'), app.indexOf('// ── 무대 ──'));
  assert.match(flush, /app\.unreadSevereAlerts = 0;\s*renderAlertBadges\(\);\s*toast\(/, '제어판을 열면 비우고 알린다');
  const goFn = app.slice(app.indexOf('function go(target)'), app.indexOf('function updateRoleButtons()'));
  assert.match(goFn, /if \(view === 'host'\) \{\s*renderHost\(\);\s*flushSevereAlerts\(\);/);
  assert.match(css, /\.alert-dot\{[^}]*background:var\(--stop\)/);
});

test('r2 GA1: 질문지 응답이 접수된 뒤에는 편성 인원을 바꿀 수 없다(엔진과 HTTP 모두 409)', async () => {
  const engine = createMissionEngine({ now: () => 0, headcount: 12 });
  engine.setHeadcount(15);
  engine.submitSurvey('day7', { answeredWithin60d: 'yes', applied: '1', lessMisaligned: 'little', submissionId: sid() });
  assert.throws(() => engine.setHeadcount(20), (e) => e.code === 'roster_locked_after_survey' && e.status === 409
    && e.message === '질문지 응답이 접수된 뒤에는 참가 인원을 바꿀 수 없습니다.');
  assert.equal(engine.getRoster().headcount, 15);
  await withServer(async ({ port, server }) => {
    assert.equal((await post(port, '/api/survey/immediate', { answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: sid() })).status, 200);
    const r = await post(port, '/api/session/roster', { headcount: 20 });
    assert.equal(r.status, 409);
    assert.equal(r.json.error, 'roster_locked_after_survey');
    assert.equal(server.engine.getRoster().headcount, 12);
  });
});

test('r2 GA4: 참가 인원을 넘는 유효 응답은 409로 막고 응답률은 100%를 넘지 않는다', () => {
  const engine = createMissionEngine({ now: () => 0, headcount: 12 });
  const ok = () => ({ answeredWithin60d: 'no', worthCost: 5, discomfort: 'none', submissionId: sid() });
  for (let i = 0; i < 12; i += 1) engine.submitSurvey('immediate', ok());
  const lastId = sid();
  assert.throws(() => engine.submitSurvey('immediate', { ...ok(), submissionId: lastId }),
    (e) => e.code === 'survey_quota_exceeded' && e.status === 409 && e.message === '참가 인원 수를 넘는 유효 응답은 받을 수 없습니다.');
  // 거부된 제출 번호는 소모되지 않는다(중복 판정으로 바뀌지 않는다)
  assert.throws(() => engine.submitSurvey('immediate', { ...ok(), submissionId: lastId }), (e) => e.code === 'survey_quota_exceeded');
  // 60일 안 중복 응답(집계 제외)은 계속 받는다
  assert.equal(engine.submitSurvey('immediate', { answeredWithin60d: 'yes', worthCost: 5, discomfort: 'none', submissionId: sid() }).duplicateExcluded, true);
  const s = engine.getSurveySummary('immediate');
  assert.equal(s.validCount, 12);
  assert.equal(s.responseRatio, 1);
  // 다른 질문지는 따로 센다
  assert.equal(engine.submitSurvey('day7', { answeredWithin60d: 'no', applied: '1', lessMisaligned: 'little', submissionId: sid() }).accepted, true);
});

test('r2 GA2: 용어 합의 시간은 정수 밀리초로 쌓고 정수 반올림한다(21초×3 → 0.4분, 60초·64초 → 1.0분)', () => {
  const run = (durations) => {
    const engine = createMissionEngine({ now: () => 0 });
    let t = 0;
    for (const d of durations) {
      engine.resetMr(t);
      engine.submitMrStage1(['C3', 'C5', 'C1'], t);
      engine.submitMrStage2(STAGE2_OK, t + d);
      t += d + 1000;
    }
    return engine.getObservation(t);
  };
  const a = run([21000, 21000, 21000]);
  assert.equal(a.mrTermAgreementAvgMinutes, 0.4);
  assert.deepEqual(a.mrTermAgreementMinutes, [0.4, 0.4, 0.4]);
  const b = run([60000, 64000]);
  assert.equal(b.mrTermAgreementAvgMinutes, 1.0);
  assert.deepEqual(b.mrTermAgreementMinutes, [1, 1.1]);
  // 소수 밀리초 시계도 정수 밀리초로 저장한다(평균이 부동소수점 오차로 흔들리지 않는다)
  const c = run([20999.6, 21000.4, 21000]);
  assert.equal(c.mrTermAgreementAvgMinutes, 0.4);
});

test('r2 GA3: HTTP MR 제출 네 주소는 resetVersion이 없으면 400 missing_reset_version, 다르면 409 stale_board', async () => {
  await withServer(async ({ port, server }) => {
    const cases = [
      ['/api/mr/stage1', { order: ['C3', 'C5', 'C1'] }],
      ['/api/mr/stage2', { mapping: STAGE2_OK }],
      ['/api/mr/stage3/start', {}],
      ['/api/mr/stage3/submit', { taskId: 'T1' }],
    ];
    for (const [path, body] of cases) {
      const missing = await post(port, path, body);
      assert.equal(missing.status, 400, path);
      assert.equal(missing.json.error, 'missing_reset_version', path);
      const stale = await post(port, path, { ...body, resetVersion: 7 });
      assert.equal(stale.status, 409, path);
      assert.equal(stale.json.error, 'stale_board', path);
    }
    assert.equal(server.engine.getMrPublic().errors, 0, '거부된 요청은 오답으로 세지 않는다');
    assert.equal(server.engine.getMrPublic().stage, 1);
    for (const [path, body] of cases) {
      const r = await post(port, path, { ...body, resetVersion: 0 });
      assert.equal(r.status, 200, path);
    }
  });
});

test('HTTP: 실사 배경 5장과 배경음 고정 주소를 주고, 배경음은 Range 206과 경로 탈출 404를 지킨다', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const bgm = '/shared-bgm/workshop-ambient.wav';
  const defaultBgmPath = new URL('../docs/홍보물/BGM/따뜻_118.wav', import.meta.url);
  await withServer(async ({ port }) => {
    for (const path of [
      '/assets/mr-meeting-room.webp',
      '/assets/vr-meeting-1on1.webp', '/assets/vr-meeting-1on1-counter.webp',
      '/assets/vr-request-desk.webp', '/assets/vr-request-desk-counter.webp',
    ]) {
      const r = await rawRequest(port, { path });
      assert.equal(r.status, 200, path);
      assert.equal(r.headers['content-type'], 'image/webp', path);
      assert.ok(Number(r.headers['content-length']) > 1024, path);
    }
    if (existsSync(defaultBgmPath)) {
      // 실제 보유곡
      const head = await rawRequest(port, { method: 'HEAD', path: bgm });
      assert.equal(head.status, 200);
      assert.equal(head.headers['content-type'], 'audio/wav');
      assert.equal(head.headers['accept-ranges'], 'bytes');
      assert.equal(head.text, '');
      const size = Number(head.headers['content-length']);
      assert.ok(size > 1024 * 1024);
      const part = await rawRequest(port, { path: bgm, headers: { Range: 'bytes=0-3' } });
      assert.equal(part.status, 206);
      assert.equal(part.headers['content-type'], 'audio/wav');
      assert.equal(part.headers['content-range'], `bytes 0-3/${size}`);
      assert.equal(part.text, 'RIFF');
    } else {
      // 가벼운 사본에는 docs/홍보물/이 없으므로 보유곡이 없다는 404만 본다
      assert.equal((await rawRequest(port, { method: 'HEAD', path: bgm })).status, 404, '보유곡이 없는 사본은 404');
    }
    // 경로 탈출과 다른 이름은 모두 404
    for (const path of [
      '/shared-bgm/../server.mjs', '/shared-bgm/..%2f..%2fpackage.json', '/shared-bgm/%252e%252e%252fserver.mjs',
      '/shared-bgm/../shared-bgm/workshop-ambient.wav', '/shared-bgm/', '/shared-bgm/other.wav', '/shared-bgm/workshop-ambient.wav/x',
    ]) {
      const r = await rawRequest(port, { path });
      assert.equal(r.status, 404, path);
      assert.ok(!r.text.includes('createTeamTalkServer'), path);
    }
    assert.equal((await rawRequest(port, { method: 'DELETE', path: bgm })).status, 405);
  });

  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-bgm-'));
  try {
    const bgmFile = pathMod.join(dir, 'tone.wav');
    writeFileSync(bgmFile, '0123456789');
    await withServer(async ({ port }) => {
      const get = (range) => rawRequest(port, { path: bgm, headers: range ? { Range: range } : {} });
      const full = await get();
      assert.deepEqual([full.status, full.text, full.headers['content-type']], [200, '0123456789', 'audio/wav']);
      for (const [range, text, contentRange] of [
        ['bytes=2-4', '234', 'bytes 2-4/10'], ['bytes=7-', '789', 'bytes 7-9/10'],
        ['bytes=-2', '89', 'bytes 8-9/10'], ['bytes=8-99', '89', 'bytes 8-9/10'],
      ]) {
        const r = await get(range);
        assert.deepEqual([r.status, r.text, r.headers['content-range']], [206, text, contentRange], range);
      }
      const beyond = await get('bytes=10-');
      assert.deepEqual([beyond.status, beyond.headers['content-range']], [416, 'bytes */10']);
      for (const ignored of ['bytes=5-2', 'bytes=abc', 'bytes=0-1,3-4']) assert.equal((await get(ignored)).status, 200, ignored);
    }, { bgmFile });
    await withServer(async ({ port }) => {
      assert.equal((await rawRequest(port, { path: bgm })).status, 404, '파일이 없으면 404');
    }, { bgmFile: pathMod.join(dir, 'missing.wav') });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('화면 파일에 실사 배경 5장과 자리 바꿈, 안내자 화면 격리, 배경음 자동 일시 정지 배선이 들어 있다', () => {
  const read = (f) => readFileSync(new URL(`../experiences/exp-team-talk/public/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const [app, mrStage, vr, html, css] = ['app.mjs', 'mr-stage.mjs', 'vr-stage.mjs', 'index.html', 'styles.css'].map(read);
  const between = (text, from, to) => {
    const start = text.indexOf(from);
    const end = text.indexOf(to, start + 1);
    assert.ok(start !== -1 && end !== -1, `${from} ~ ${to}`);
    return text.slice(start, end);
  };

  // 실사 배경과 전환(기본값 실사 배경)
  assert.match(mrStage, /'\/assets\/mr-meeting-room\.webp'/);
  assert.match(vr, /scene1: \{ self: '\/assets\/vr-meeting-1on1\.webp', counter: '\/assets\/vr-meeting-1on1-counter\.webp' \}/);
  assert.match(vr, /scene2: \{ self: '\/assets\/vr-request-desk-counter\.webp', counter: '\/assets\/vr-request-desk\.webp' \}/);
  for (const text of [mrStage, vr]) assert.match(text, /backdrop: 'photo', /);
  assert.match(mrStage, /'실사 배경'[\s\S]{0,60}'도형 보기'/);
  assert.match(vr, /backdropToggle\(root, st\.backdrop/);

  // 자리 바꿈: 앉은 자리 사진을 보이고, 다시 그려도 방을 떼지 않아 전환 효과가 이어진다
  const vrRender = between(vr, '  function render()', 'function vrButtons()');
  assert.match(vr, /get seat\(\) \{ return this\.camGoal > 0\.5 \? 'counter' : 'self'; \}/);
  assert.match(vrRender, /showPhoto\(scenePhotos\[st\.seat\]\)/);
  assert.match(vrRender, /mount\(parts\)/);
  assert.match(css, /\.scene-photo\.leaving\{opacity:0;[^}]*transition:opacity \.6s/);
  assert.match(vr, /const PHOTO_FADE_MS = 600;/);
  // 상태 칩은 실사 배경에서만 띄운다
  const chip = between(vr, 'function voiceChip()', 'function mount(');
  for (const text of ['녹음 중', '상대 자리에서 재생 중', '샘플 대사 재생 중']) assert.ok(chip.includes(`'${text}'`), text);
  assert.ok(!/room-chip|voiceChip/.test(between(vrRender, "canvas = h('canvas'", 'const parts = [')), '도형 보기에는 칩이 없다');
  assert.match(css, /\.room-chip\{position:absolute/);
  // 헤드셋 안: 자리마다 마주 보는 벽 사진, 이름표는 어두운 바탕을 먼저 칠하고 흰 글자
  assert.match(vr, /wall\('self', mat4\.translation\(0, 1\.5, 2\.95\)/);
  assert.match(vr, /wall\('counter', mat4\.translation\(0, 1\.5, -2\.95\)/);
  assert.match(between(vr, 'const personTex =', 'if (st.camT > 0.5) quads.push'), /'rgba\(10, 10, 10, 0\.78\)'; ctx\.fillRect\([\s\S]*ctx\.fillText\(label/);

  // 안내자 화면에는 회의실 사진도 보드 무대도 전환 버튼도 없다
  assert.match(mrStage, /st\.role === 'wearer' \? wearerBody\(data\) : guideBody\(data\)/);
  const guide = between(mrStage, 'function guideBody(', '\n  function render(');
  assert.ok(!/deskScene|scenePhoto|roomPhoto|ROOM_PHOTO|backdropToggle|desk-scene/.test(guide), '안내자 화면에 착용자 보드 요소');
  assert.match(between(mrStage, 'function wearerBody(', 'function stage3Notices('), /backdropToggle\(/);
  assert.equal(mrStage.match(/scenePhoto\(ROOM_PHOTO\)/g).length, 1);
  assert.match(between(mrStage, 'function deskScene(', 'function wearerBody('), /scenePhoto\(ROOM_PHOTO\)/);
  assert.ok(!/mr-meeting-room/.test(app + html + read('styles.css')), '회의실 사진은 착용자 보드에서만 부른다');

  // 배경음 버튼, 바로 가기, 음량
  assert.match(html, /<button class="bgm-btn" id="bgm-btn" type="button" aria-label="배경음 꺼짐, 눌러서 켜기">배경음 켜기<\/button>/);
  const setWanted = between(app, 'function setBgmWanted(', 'function failBgm(');
  assert.match(setWanted, /'aria-label', wanted \? '배경음 켜짐, 눌러서 끄기' : '배경음 꺼짐, 눌러서 켜기'/);
  assert.ok(!/aria-pressed/.test(setWanted) && !/\.bgm-btn\[aria-pressed/.test(css), '배경음 버튼은 aria-pressed를 쓰지 않는다');
  assert.match(html, /<audio [^>]*src="\/shared-bgm\/workshop-ambient\.wav" loop preload="none">/);
  assert.match(app, /const BGM_VOLUME = 0\.22;/);
  assert.match(app, /label: '배경음 켜고 끄기', run: toggleBgm/);

  // 바깥 일시 정지와 재생 실패를 실제 코드로 돌려 본다
  const block = between(app, 'const BGM_VOLUME', 'const toggleBgm');
  const make = () => {
    const calls = { play: 0, toasts: [], reject: null };
    const audio = {
      paused: true, error: null, load() {}, pause() { this.paused = true; },
      play() { calls.play += 1; this.paused = false; return { catch(fn) { calls.reject = fn; } }; },
    };
    const btn = { dataset: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    const $ = (sel) => (sel === '#bgm-audio' ? audio : btn);
    const fns = new Function('$', 'toast', `${block}; return { bgm, setBgmWanted, holdBgm, failBgm, onBgmPause, onBgmPlay };`)($, (m) => calls.toasts.push(m));
    return { calls, audio, btn, ...fns };
  };
  {
    const t = make();
    t.setBgmWanted(true);
    assert.deepEqual([t.calls.play, t.btn.textContent, t.btn.attrs['aria-label']], [1, '배경음 끄기', '배경음 켜짐, 눌러서 끄기']);
    t.holdBgm('voice', true);
    t.onBgmPause();
    assert.equal(t.bgm.wanted, true, '녹음 때문에 멈춘 것은 끄지 않는다');
    t.holdBgm('voice', false);
    t.onBgmPause();
    assert.deepEqual([t.bgm.wanted, t.calls.play], [true, 2], '다시 튼 뒤 늦게 온 pause는 넘긴다');
    t.audio.paused = true;
    t.holdBgm('stopped', false);
    assert.equal(t.calls.play, 2, '바뀐 사유가 없으면 다시 틀지 않는다');
    t.onBgmPause();
    assert.deepEqual([t.bgm.wanted, t.btn.attrs['aria-label']], [false, '배경음 꺼짐, 눌러서 켜기']);
    t.holdBgm('voice', true);
    t.holdBgm('voice', false);
    assert.deepEqual([t.calls.play, t.calls.toasts], [2, []], '바깥에서 멈춘 뒤에는 되살아나지 않는다');
  }
  {
    const t = make();
    t.failBgm();
    assert.deepEqual(t.calls.toasts, [], '꺼져 있을 때의 error는 알리지 않는다');
    t.setBgmWanted(true);
    t.calls.reject();
    t.failBgm();
    assert.deepEqual([t.bgm.wanted, t.calls.toasts], [false, ['배경음을 재생하지 못했습니다.']]);
  }
  {
    const t = make();
    t.onBgmPlay();
    assert.equal(t.bgm.wanted, false, '이미 멈춘 뒤 늦게 온 play는 넘긴다');
    t.audio.paused = false;
    t.onBgmPlay();
    assert.deepEqual([t.bgm.wanted, t.btn.textContent, t.audio.paused, t.calls.play], [true, '배경음 끄기', false, 0], '바깥에서 다시 틀면 버튼도 켠다');
    for (const reason of ['voice', 'stopped']) {
      for (const wanted of [true, false]) {
        const u = make();
        u.setBgmWanted(wanted);
        u.holdBgm(reason, true);
        u.audio.paused = false;
        u.onBgmPlay();
        assert.deepEqual([u.audio.paused, u.bgm.wanted], [true, wanted], `${reason} 중에는 바깥에서 틀어도 바로 멈춘다`);
        u.holdBgm(reason, false);
        assert.equal(u.audio.paused, !wanted, '까닭이 풀리면 켜 둔 사람에게만 이어서 들려준다');
      }
    }
  }
  assert.match(app, /\$\('#bgm-audio'\)\.addEventListener\('error', failBgm\)/);
  assert.match(app, /\$\('#bgm-audio'\)\.addEventListener\('pause', onBgmPause\)/);
  assert.match(app, /\$\('#bgm-audio'\)\.addEventListener\('play', onBgmPlay\)/);

  // 자동 일시 정지: 즉시 중단, VR 녹음과 재생
  assert.match(between(app, 'function syncBgm()', 'function holdBgm('), /!bgm\.wanted \|\| bgm\.holds\.size > 0[\s\S]{0,160}audio\.pause\(\)/);
  assert.match(between(app, 'function showHalt(', 'async function emergencyStop('), /holdBgm\('stopped', stopped === true\)/);
  assert.match(app, /onVoice: \(active\) => holdBgm\('voice', active\)/);
  assert.match(vr, /const active = st\.recording \|\| st\.playing;/);
  const startRec = between(vr, 'async function startRecording()', 'async function stopRecording()');
  assert.ok(startRec.indexOf('syncVoice()') !== -1 && startRec.indexOf('syncVoice()') < startRec.indexOf('getUserMedia({'), '마이크를 열기 전에 배경음을 멈춘다');
  for (const [from, to] of [['function playVoice()', 'function playSample()'], ['function playSample()', 'async function purge('], ['  function render()', 'function vrButtons()']]) {
    assert.match(between(vr, from, to), /syncVoice\(\)/, from);
  }
  assert.match(between(vr, 'function selectScene(id)', 'function nextParticipant()'), /purge\('scene'\);\s*stopPlayback\(\);/, '샘플 재생 중에 장면을 바꿔도 재생을 멈춘다');
});

// ───────────── 현장 LAN HTTPS 리허설 ─────────────
// 리허설 도구는 궤도 04의 TLS 도우미를 빌려 쓰므로 필요한 시험에서만 불러온다.

const TEAM_TALK_SERVER = fileURLToPath(new URL('../experiences/exp-team-talk/server.mjs', import.meta.url));
const TEAM_TALK_REHEARSAL = fileURLToPath(new URL('../experiences/exp-team-talk/lan-rehearsal.mjs', import.meta.url));

function runNode(args, { timeout = 60_000 } = {}) {
  return import('node:child_process').then(({ execFile }) => new Promise((resolve) => {
    execFile(process.execPath, args, { timeout }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }));
  }));
}

test('LAN: 서버 인자는 --port·--host·--tls-key·--tls-cert를 읽고, TLS 파일을 하나만 주면 종료 코드 2로 멈춘다', async () => {
  const { parseArgs } = await import('../experiences/exp-team-talk/server.mjs');
  assert.deepEqual(parseArgs([]), { port: 4173, host: '127.0.0.1', tlsKey: null, tlsCert: null });
  assert.deepEqual(parseArgs(['--port', '0', '--host', '0.0.0.0', '--tls-key', 'k.pem', '--tls-cert', 'c.pem']),
    { port: 0, host: '0.0.0.0', tlsKey: 'k.pem', tlsCert: 'c.pem' });
  assert.throws(() => parseArgs(['--tls-key', 'k.pem']), /함께/);
  assert.throws(() => parseArgs(['--port', '99999']), /포트/);
  for (const args of [['--tls-key', 'k.pem'], ['--tls-cert', 'c.pem']]) {
    const r = await runNode([TEAM_TALK_SERVER, '--port', '0', ...args]);
    assert.equal(r.code, 2, `${args[0]}만 주면 종료 코드 2`);
    assert.match(r.stderr, /--tls-key와 --tls-cert는 함께/);
  }
});

test('LAN: TLS를 주면 HTTPS로 열고, 직접 실행도 https 주소를 알린다', async () => {
  const { generateLanCert, httpsJson } = await import('../experiences/exp-orbit04/lan-rehearsal.mjs');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const { spawn } = await import('node:child_process');
  const tls = generateLanCert({ ips: [] });
  const server = createTeamTalkServer({ tls });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const r = await httpsJson('GET', `https://127.0.0.1:${server.address().port}/api/state`, null, tls.cert);
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-tls-'));
  try {
    writeFileSync(pathMod.join(dir, 'key.pem'), tls.key);
    writeFileSync(pathMod.join(dir, 'cert.pem'), tls.cert);
    const child = spawn(process.execPath, [TEAM_TALK_SERVER, '--port', '0', '--tls-key', pathMod.join(dir, 'key.pem'), '--tls-cert', pathMod.join(dir, 'cert.pem')]);
    try {
      const line = await new Promise((resolve, reject) => {
        let text = '';
        const timer = setTimeout(() => reject(new Error('서버가 주소를 알리지 않았습니다')), 10_000);
        child.stdout.on('data', (c) => {
          text += c;
          if (text.includes('\n')) { clearTimeout(timer); resolve(text); }
        });
        child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`서버가 종료 코드 ${code}로 멈췄습니다`)); });
      });
      const m = /https:\/\/127\.0\.0\.1:(\d+)\//.exec(line);
      assert.ok(m, line);
      const r = await httpsJson('GET', `https://127.0.0.1:${m[1]}/api/state`, null, tls.cert);
      assert.equal(r.status, 200);
    } finally {
      child.kill();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LAN 리허설: 12명 3조 + 진행자 13개 HTTPS SSE로 MR·VR·즉시 중단 200ms·익명 질문지를 통과한다', async () => {
  const { runTeamTalkLanRehearsal, EMERGENCY_LIMIT_MS } = await import('../experiences/exp-team-talk/lan-rehearsal.mjs');
  const r = await runTeamTalkLanRehearsal({ host: '127.0.0.1', ips: ['10.0.1.7'] });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.product, 'exp-team-talk');
  assert.equal(r.simulationOk, true, JSON.stringify(r.checks));
  assert.equal(r.ok, true);
  assert.equal(r.hardwareGatePassed, false);
  assert.equal(r.deviceVerified, false);
  assert.equal(r.connections, 13);
  assert.deepEqual(r.groups, [4, 4, 4]);
  assert.equal(EMERGENCY_LIMIT_MS, 200);
  assert.ok(r.maxStopLatencyMs <= 200, `즉시 중단 최대 ${r.maxStopLatencyMs}ms`);
  assert.equal(r.checks.emergencyStop.reached, 13);
  assert.equal(r.checks.emergencyStop.blockedWhileStopped, 423);
  assert.deepEqual(r.checks.mrCooperation.steps.map((s) => [s.step, s.reached]), [['stage1', 13], ['stage2', 13], ['stage3Start', 13], ['stage3Submit', 13]]);
  assert.deepEqual(r.checks.vrSwapPurge.rejects.map((x) => [x.key, x.status, x.error]),
    [['audio', 400, 'forbidden_field'], ['name', 400, 'forbidden_field'], ['phone', 400, 'forbidden_field']]);
  assert.ok(r.checks.resumeAndSurvey.rejects.every((x) => x.status === 400 && x.error === 'forbidden_field'));
  assert.ok(r.sanIps.includes('127.0.0.1') && r.sanIps.includes('10.0.1.7'));
  assert.equal(r.checks.untrustedRejected.ok, true);
  assert.equal(r.measurementScope, 'single_host_loopback');
});

test('LAN 리허설: --require-hardware면 시뮬레이션이 통과해도 실기 12대 증빙이 없어 ok: false, 종료 코드 1', async () => {
  const { runTeamTalkLanRehearsal } = await import('../experiences/exp-team-talk/lan-rehearsal.mjs');
  const r = await runTeamTalkLanRehearsal({ requireHardware: true, ips: [] });
  assert.equal(r.simulationOk, true, JSON.stringify(r.checks));
  assert.equal(r.ok, false);
  assert.equal(r.hardwareGatePassed, false);
  assert.equal(r.blockedReason, 'hardware_evidence_missing');
  assert.match(r.hardwareGateNote, /12대/);

  const { mkdtempSync, readFileSync: readFile2, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-lan-'));
  try {
    const out = pathMod.join(dir, 'r.json');
    const cli = await runNode([TEAM_TALK_REHEARSAL, '--require-hardware', '--json-out', out, '--ips', '10.0.1.7']);
    assert.equal(cli.code, 1);
    const saved = JSON.parse(readFile2(out, 'utf8'));
    assert.deepEqual([saved.product, saved.simulationOk, saved.ok, saved.hardwareGatePassed, saved.deviceVerified], ['exp-team-talk', true, false, false, false]);
    const plain = await runNode([TEAM_TALK_REHEARSAL, '--ips', '10.0.1.7']);
    assert.equal(plain.code, 0, '실기 관문을 요구하지 않으면 시뮬레이션 통과로 종료 코드 0');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ───────────── 아스트라 지적 GA2~GA6 회귀 ─────────────

test('GA3: 서버와 리허설 인자에 빈 문자열이나 공백만 있는 값을 주면 거부하고 종료 코드 2로 멈춘다', async () => {
  const { parseArgs } = await import('../experiences/exp-team-talk/server.mjs');
  const { parseRehearsalArgs } = await import('../experiences/exp-team-talk/lan-rehearsal.mjs');
  for (const argv of [['--host', ''], ['--host', '   '], ['--tls-key', '', '--tls-cert', ''], ['--host', '0.0.0.0', '--tls-key', '', '--tls-cert', '']]) {
    assert.throws(() => parseArgs(argv), /비어 있습니다/, JSON.stringify(argv));
  }
  for (const argv of [['--host', ''], ['--json-out', ''], ['--ips', ''], ['--ips', ' , ']]) {
    assert.throws(() => parseRehearsalArgs(argv), /비어 있습니다/, JSON.stringify(argv));
  }
  for (const args of [['--host', ''], ['--tls-key', '', '--tls-cert', ''], ['--host', '0.0.0.0', '--tls-key', '', '--tls-cert', '']]) {
    const r = await runNode([TEAM_TALK_SERVER, '--port', '0', ...args], { timeout: 15_000 });
    assert.equal(r.code, 2, `서버 ${JSON.stringify(args)}는 종료 코드 2`);
    assert.doesNotMatch(r.stdout, /http:\/\//, '평문 HTTP를 열지 않는다');
  }
  for (const args of [['--host', ''], ['--json-out', ''], ['--ips', '']]) {
    const r = await runNode([TEAM_TALK_REHEARSAL, ...args], { timeout: 15_000 });
    assert.equal(r.code, 2, `리허설 ${JSON.stringify(args)}는 종료 코드 2`);
  }
});

test('GA1: 루프백이 아닌 --host는 TLS 없이 거부하고, 직접 실행도 평문 HTTP를 열지 않고 종료 코드 2로 멈춘다', async () => {
  const { parseArgs } = await import('../experiences/exp-team-talk/server.mjs');
  for (const host of ['0.0.0.0', '192.168.0.10', '::', '127.0.0.256', '127.0.0.1.example.com']) {
    assert.throws(() => parseArgs(['--host', host]), /루프백 외 주소.*필수/, host);
    assert.equal(parseArgs(['--host', host, '--tls-key', 'k.pem', '--tls-cert', 'c.pem']).host, host);
  }
  for (const host of ['127.0.0.1', 'localhost', '::1', '127.10.20.255']) {
    assert.deepEqual(parseArgs(['--host', host]), { port: 4173, host, tlsKey: null, tlsCert: null });
  }
  const r = await runNode([TEAM_TALK_SERVER, '--port', '0', '--host', '0.0.0.0'], { timeout: 15_000 });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /루프백 외 주소.*필수/);
  assert.doesNotMatch(r.stdout, /http:\/\//, '평문 HTTP를 열지 않는다');
});

test('GA6: 깨진 PEM이나 서로 맞지 않는 키·인증서는 스택 없이 안내하고 종료 코드 2로 멈춘다', async () => {
  const { generateLanCert } = await import('../experiences/exp-orbit04/lan-rehearsal.mjs');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const a = generateLanCert({ ips: [] });
  const b = generateLanCert({ ips: [] });
  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-pem-'));
  try {
    const keyFile = pathMod.join(dir, 'key.pem');
    const certFile = pathMod.join(dir, 'cert.pem');
    const broken = '-----BEGIN BROKEN-----\nnot a pem\n';
    for (const [label, key, cert] of [['둘 다 깨짐', broken, broken], ['키만 깨짐', broken, a.cert], ['인증서만 깨짐', a.key, broken], ['짝이 다름', a.key, b.cert]]) {
      writeFileSync(keyFile, key);
      writeFileSync(certFile, cert);
      const r = await runNode([TEAM_TALK_SERVER, '--port', '0', '--tls-key', keyFile, '--tls-cert', certFile], { timeout: 15_000 });
      assert.equal(r.code, 2, `${label}: ${r.stderr}`);
      assert.match(r.stderr, /팀 소통 체험 서버를 열지 못했습니다/, label);
      assert.doesNotMatch(r.stderr, /\n\s+at /, `${label}: 스택을 쏟지 않는다`);
      assert.doesNotMatch(r.stdout, /https?:\/\//, `${label}: 서버를 열지 않는다`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA4: 즉시 중단 200ms 상한은 반올림 전 원시값으로 판정하고, 표시는 올림이라 200.04ms가 200.0으로 보이지 않는다', async () => {
  const { isWithinStopLimit, ceil1 } = await import('../experiences/exp-team-talk/lan-rehearsal.mjs');
  assert.equal(isWithinStopLimit(200.04), false);
  assert.equal(isWithinStopLimit(200), true);
  assert.equal(isWithinStopLimit(12.3), true);
  assert.equal(isWithinStopLimit(null), false);
  assert.equal(isWithinStopLimit(Number.NaN), false);
  assert.equal(ceil1(200.04), 200.1);
  assert.equal(ceil1(200), 200);
});

test('GA2: 리허설 직접 실행 판정은 심볼릭 링크와 원본을 같게 보고, 링크로 실행해도 --require-hardware 관문이 종료 코드 1로 막는다', async () => {
  const { isSameModulePath } = await import('../experiences/exp-team-talk/lan-rehearsal.mjs');
  const { mkdtempSync, symlinkSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  assert.equal(isSameModulePath(TEAM_TALK_REHEARSAL, TEAM_TALK_REHEARSAL), true);
  assert.equal(isSameModulePath(pathMod.join(pathMod.dirname(TEAM_TALK_REHEARSAL), '.', 'lan-rehearsal.mjs'), TEAM_TALK_REHEARSAL), true);
  assert.equal(isSameModulePath(TEAM_TALK_SERVER, TEAM_TALK_REHEARSAL), false);
  const dir = mkdtempSync(pathMod.join(os.tmpdir(), 'ttk-ln-'));
  try {
    const link = pathMod.join(dir, 'rehearsal-link.mjs');
    let linked = true;
    try { symlinkSync(TEAM_TALK_REHEARSAL, link); } catch { linked = false; }
    if (linked) {
      assert.equal(isSameModulePath(link, TEAM_TALK_REHEARSAL), true, '심볼릭 링크도 같은 모듈');
      const r = await runNode([link, '--require-hardware', '--ips', '10.0.1.7']);
      assert.equal(r.code, 1, '링크로 실행해도 실기 관문이 막는다');
      assert.equal(JSON.parse(r.stdout).blockedReason, 'hardware_evidence_missing');
      const bad = await runNode([link, '--host', ''], { timeout: 15_000 });
      assert.equal(bad.code, 2);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ───────────── 직접 실행: IPv6 주소 표시와 포트 충돌 종료 ─────────────

test('CLI: IPv6 주소는 대괄호로 감싼 URL로 알리고, IPv4 · 이미 감싼 주소는 그대로 둔다', async () => {
  const { formatServerUrl } = await import('../experiences/exp-team-talk/server.mjs');
  assert.equal(formatServerUrl('http', '::1', 4173), 'http://[::1]:4173/');
  assert.equal(formatServerUrl('https', 'fe80::1', 8443), 'https://[fe80::1]:8443/');
  assert.equal(formatServerUrl('https', '[::1]', 8443), 'https://[::1]:8443/', '이미 대괄호가 있으면 두 번 감싸지 않는다');
  assert.equal(formatServerUrl('http', '127.0.0.1', 4173), 'http://127.0.0.1:4173/');
  assert.equal(formatServerUrl('http', 'localhost', 0), 'http://localhost:0/');
  const SRC = readFileSync(TEAM_TALK_SERVER, 'utf8');
  assert.match(SRC, /console\.log\(`팀 소통 체험 서버: \$\{formatServerUrl\(tls \? 'https' : 'http', args\.host, address\.port\)\}`\)/);
});

test('CLI: 포트 충돌(EADDRINUSE)은 스택 없이 한 줄 안내와 종료 코드 2로 끝난다', async () => {
  const { listenErrorMessage } = await import('../experiences/exp-team-talk/server.mjs');
  assert.match(listenErrorMessage({ code: 'EADDRINUSE' }, '::1', 4173), /\[::1\]:4173 포트를 이미 다른 프로그램이 쓰고 있습니다/);
  assert.match(listenErrorMessage({ code: 'EADDRNOTAVAIL' }, '127.0.0.2', 4173), /주소를 이 PC에서 쓸 수 없습니다/);
  // 오류 처리기는 listen보다 먼저 붙는다
  const SRC = readFileSync(TEAM_TALK_SERVER, 'utf8').replace(/\r\n/g, '\n');
  const onError = SRC.indexOf("server.on('error', (error) => {");
  const listen = SRC.indexOf('server.listen(args.port, args.host');
  assert.ok(onError > 0 && listen > onError, "server.on('error')가 server.listen보다 앞에 있다");

  const net = await import('node:net');
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const { port } = blocker.address();
  try {
    const r = await runNode([TEAM_TALK_SERVER, '--port', String(port), '--host', '127.0.0.1'], { timeout: 15_000 });
    assert.equal(r.code, 2, '포트 충돌은 종료 코드 2');
    assert.match(r.stderr, new RegExp(`127\\.0\\.0\\.1:${port} 포트를 이미 다른 프로그램이 쓰고 있습니다`));
    assert.doesNotMatch(r.stderr, /\n\s+at /, '스택 트레이스를 찍지 않는다');
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('CLI: ::1로 직접 실행하면 http://[::1]:<포트>/ 주소를 알린다(IPv6 루프백이 없는 PC는 건너뜀)', async (t) => {
  // 빈 포트를 미리 열었다 닫아 재사용하면 그 사이 다른 프로그램이 가져갈 수 있다(TOCTOU).
  // --port 0으로 자식 서버가 직접 빈 포트를 받게 하고, 알린 주소에서 포트를 읽는다.
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [TEAM_TALK_SERVER, '--port', '0', '--host', '::1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const result = await new Promise((resolve, reject) => {
      let out = '';
      let err = '';
      const timer = setTimeout(() => reject(new Error(`시작 줄이 오지 않았습니다: ${out}${err}`)), 15_000);
      child.stderr.on('data', (chunk) => { err += chunk; });
      child.stdout.on('data', (chunk) => {
        out += chunk;
        if (out.includes('\n')) { clearTimeout(timer); resolve({ line: out.split('\n')[0].trim() }); }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        if (/EADDRNOTAVAIL|EAFNOSUPPORT|쓸 수 없습니다/.test(err)) resolve({ noIpv6: true });
        else reject(new Error(`서버가 먼저 끝났습니다(코드 ${code}): ${err}`));
      });
    });
    if (result.noIpv6) { t.skip('이 PC에 IPv6 루프백이 없습니다'); return; }
    const m = /^팀 소통 체험 서버: http:\/\/\[::1\]:(\d+)\/$/.exec(result.line);
    assert.ok(m, `알린 주소 형식: ${result.line}`);
    const port = Number(m[1]);
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, '운영체제가 정한 실제 포트를 알린다');
  } finally {
    child.kill();
  }
});
